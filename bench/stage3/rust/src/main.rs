// Native-замер ядер этапа 3 (Windows): время, контрольные суммы, память, потоки.
// Запуск: bench/stage3/rust/target/release/stage3_bench <карта> [повторов]
use std::fs;
use std::path::PathBuf;
use std::time::Instant;

use stage3::{geom, Env};

fn env_path(map: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../data").join(map).join("bundle.bin")
}

fn results_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../results")
}

fn median_ms(mut v: Vec<f64>) -> (f64, f64) {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    (v[v.len() / 2], v[0])
}

fn time_it<F: FnMut()>(rep: usize, mut f: F) -> (Vec<f64>, f64) {
    f();
    let mut ts = Vec::with_capacity(rep);
    for _ in 0..rep {
        let t = Instant::now();
        f();
        ts.push(t.elapsed().as_secs_f64() * 1000.0);
    }
    let med = median_ms(ts.clone()).0;
    (ts, med)
}

#[cfg(windows)]
mod mem {
    #[repr(C)]
    pub struct Pmc {
        pub cb: u32, pub page_faults: u32, pub peak_ws: usize, pub ws: usize,
        pub quota_peak_paged: usize, pub quota_paged: usize, pub quota_peak_nonpaged: usize,
        pub quota_nonpaged: usize, pub pagefile: usize, pub peak_pagefile: usize,
    }
    extern "system" {
        fn GetCurrentProcess() -> isize;
        fn K32GetProcessMemoryInfo(h: isize, p: *mut Pmc, cb: u32) -> i32;
    }
    pub fn peak_mb() -> f64 {
        unsafe {
            let mut p: Pmc = std::mem::zeroed();
            p.cb = std::mem::size_of::<Pmc>() as u32;
            let ok = K32GetProcessMemoryInfo(GetCurrentProcess(), &mut p as *mut Pmc, p.cb);
            if ok == 0 { 0.0 } else { p.peak_ws as f64 / 1048576.0 }
        }
    }
    pub fn rss_mb() -> f64 {
        unsafe {
            let mut p: Pmc = std::mem::zeroed();
            p.cb = std::mem::size_of::<Pmc>() as u32;
            let ok = K32GetProcessMemoryInfo(GetCurrentProcess(), &mut p as *mut Pmc, p.cb);
            if ok == 0 { 0.0 } else { p.ws as f64 / 1048576.0 }
        }
    }
}

#[cfg(not(windows))]
mod mem {
    pub fn peak_mb() -> f64 { 0.0 }
    pub fn rss_mb() -> f64 { 0.0 }
}

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let map = args.get(1).cloned().unwrap_or_else(|| "ancient".to_string());
    let rep: usize = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(5);
    let path = env_path(&map);
    let path_s = path.to_string_lossy().to_string();

    let t0 = Instant::now();
    let mut env = Env::open(&path_s);
    let load_ms = t0.elapsed().as_secs_f64() * 1000.0;

    let n_sight = env.m3.sight_rays.len() / 6;
    let n_nade = env.m3.nade_rays.len() / 7;
    let n_throw = env.throw_rec.len() / 11;
    let n_nav = env.nav.pairs.len() / 2;

    // контрольные суммы (один прогон)
    let (s_sight, hits) = env.sight(n_sight);
    let s_nade = env.nade_trace(n_nade);
    let s_throw = env.throws();
    let (s_nav, unreach) = env.navsum();

    // время
    let (_t, ms_sight) = time_it(rep, || { env.sight(n_sight); });
    let (_t, ms_nade) = time_it(rep, || { env.nade_trace(n_nade); });
    let (_t, ms_throw) = time_it(rep, || { env.throws(); });
    let (_t, ms_nav) = time_it(rep, || { env.navsum(); });

    // потоки: лучи взгляда, 1 / 2 / 4 / 8
    let mut threads = Vec::new();
    let mut cpus = std::thread::available_parallelism().map(|v| v.get()).unwrap_or(0);
    if cpus == 0 { cpus = 1; }
    for &nt in &[1usize, 2, 4, 8] {
        if nt > cpus * 2 { continue; }
        let m = &env.m3;
        let rays = m.sight_rays.clone();
        let t = Instant::now();
        let mut handles = Vec::new();
        let total = rays.len() / 6;
        for k in 0..nt {
            let rays = rays.clone();
            let m = unsafe { &*(m as *const geom::M3) };
            handles.push(std::thread::spawn(move || {
                let mut cache = geom::Cache::new(m);
                let from = total * k / nt;
                let to = total * (k + 1) / nt;
                let mut h: u32 = 0x811c9dc5;
                let mut hits = 0i64;
                for i in from..to {
                    let o = i * 6;
                    let r = geom::cast_sight(m, &mut cache, rays[o], rays[o + 1], rays[o + 2], rays[o + 3], rays[o + 4], rays[o + 5]);
                    hits += r as i64;
                    for b in r.to_le_bytes() { h ^= b as u32; h = h.wrapping_mul(0x01000193); }
                }
                (h, hits)
            }));
        }
        let mut hits = 0i64;
        for hd in handles { hits += hd.join().unwrap().1; }
        threads.push((nt, (t.elapsed().as_secs_f64() * 1000.0 * 1000.0).round() / 1000.0, hits));
    }

    let load_ms = (load_ms * 10.0).round() / 10.0;
    let json = format!(
        "{{\n  \"impl\": \"rust_native\",\n  \"map\": \"{}\",\n  \"when\": \"{}\",\n  \"load_ms\": {},\n  \"rss_mb\": {:.1},\n  \"peak_mb\": {:.1},\n  \"cpus\": {},\n  \"counts\": {{\"sight\": {}, \"nade\": {}, \"throws\": {}, \"nav\": {}}},\n  \"kernels\": {{\n    \"sight\": {{\"median_ms\": {:.3}, \"checksum\": {}, \"hits\": {}}},\n    \"nadeTrace\": {{\"median_ms\": {:.3}, \"checksum\": {}}},\n    \"throwFlight\": {{\"median_ms\": {:.3}, \"checksum\": {}}},\n    \"nav\": {{\"median_ms\": {:.3}, \"checksum\": {}, \"unreachable\": {}}}\n  }},\n  \"threads_sight\": [{}]\n}}\n",
        map,
        chrono_like_now(),
        load_ms,
        mem::rss_mb(),
        mem::peak_mb(),
        cpus,
        n_sight, n_nade, n_throw, n_nav,
        ms_sight, s_sight, hits,
        ms_nade, s_nade,
        ms_throw, s_throw,
        ms_nav, s_nav, unreach,
        threads.iter().map(|(n, ms, h)| format!("{{\"threads\": {}, \"ms\": {:.3}, \"hits\": {}}}", n, ms, h)).collect::<Vec<_>>().join(", ")
    );
    let out = results_dir();
    fs::create_dir_all(&out).ok();
    let f = out.join(format!("rust_native_{}.json", map));
    fs::write(&f, json).unwrap();
    println!("rust_native {} load {:.1} ms rss {:.1} MB peak {:.1} MB", map, load_ms, mem::rss_mb(), mem::peak_mb());
    println!("  sight {:.3} ms  nade {:.3} ms  throws {:.3} ms  nav {:.3} ms", ms_sight, ms_nade, ms_throw, ms_nav);
    println!("  sums sight {} nade {} throws {} nav {} (hits {}, unreachable {})", s_sight, s_nade, s_throw, s_nav, hits, unreach);
    println!("  threads: {:?}", threads);
    let _ = fs::metadata(&f);
}

fn chrono_like_now() -> String {
    // без внешних крейтов: секунды от UNIX-эпохи достаточно для метки прогона
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    format!("unix:{}", secs)
}
