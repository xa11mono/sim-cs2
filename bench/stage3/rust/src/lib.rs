// Этап 3 — ядра на Rust: взгляд (m3Cast), ход кубика гранаты (m3NadeTrace), полёт гранаты,
// маршруты по графу навмеша. Один и тот же код собирается как native (тест/замер) и как wasm32.
pub mod bundle;
pub mod geom;
pub mod nade;
pub mod nav;

use bundle::Sections;
use geom::{Cache, M3, Tracer};

pub struct Env {
    pub m3: M3,
    pub cache: Cache,
    pub nav: nav::Nav,
    pub throw_rec: Vec<f64>,
    pub throw_type: Vec<u8>,
}

pub fn fnv1a(bytes: &[u8]) -> u32 {
    let mut h: u32 = 0x811c9dc5;
    for b in bytes {
        h ^= *b as u32;
        h = h.wrapping_mul(0x01000193);
    }
    h
}

pub fn q6(v: f64) -> i32 { (v * 1e4 + 0.5).floor() as i32 }
pub fn q5(v: f64) -> i32 { (v * 1e4 + 0.5).floor() as i32 }

fn put(buf: &mut Vec<u8>, v: i32) { buf.extend_from_slice(&v.to_le_bytes()); }

impl Env {
    pub fn open(path: &str) -> Env {
        Env::from_sections(Sections::open(path))
    }
    pub fn from_bytes(bytes: Vec<u8>) -> Env {
        Env::from_sections(Sections::from_bytes(bytes))
    }
    fn from_sections(sec: Sections) -> Env {
        let m3 = geom::load(&sec);
        let cache = Cache::new(&m3);
        let nav = nav::load(&sec);
        let throw_rec = sec.f64("throwrec");
        let throw_type = sec.u8("throwtype");
        Env { m3, cache, nav, throw_rec, throw_type }
    }

    pub fn sight(&mut self, n: usize) -> (u32, i64) {
        let rays = &self.m3.sight_rays;
        let count = (rays.len() / 6).min(n);
        let mut buf = Vec::with_capacity(count * 4);
        let mut hits = 0i64;
        for i in 0..count {
            let o = i * 6;
            let r = geom::cast_sight(&self.m3, &mut self.cache, rays[o], rays[o + 1], rays[o + 2], rays[o + 3], rays[o + 4], rays[o + 5]);
            hits += r as i64;
            put(&mut buf, r);
        }
        (fnv1a(&buf), hits)
    }

    pub fn nade_trace(&mut self, n: usize) -> u32 {
        let rays = self.m3.nade_rays.clone();
        let count = (rays.len() / 7).min(n);
        let mut buf = Vec::with_capacity(count * 24);
        for i in 0..count {
            let o = i * 7;
            let mut tr = Tracer::new(&self.m3, &mut self.cache);
            let h = tr.trace(rays[o], rays[o + 1], rays[o + 2], rays[o + 3], rays[o + 4], rays[o + 5], rays[o + 6]);
            match h {
                Some(h) => {
                    put(&mut buf, q6(h.f)); put(&mut buf, q5(h.nx)); put(&mut buf, q5(h.ny)); put(&mut buf, q5(h.nz));
                    put(&mut buf, h.mat as i32); put(&mut buf, h.prim + 1);
                }
                None => {
                    put(&mut buf, 0); put(&mut buf, 0); put(&mut buf, 0); put(&mut buf, 0); put(&mut buf, 0); put(&mut buf, -1);
                }
            }
        }
        fnv1a(&buf)
    }

    pub fn throws(&mut self) -> u32 {
        let rec = self.throw_rec.clone();
        let typ = self.throw_type.clone();
        let n = rec.len() / 11;
        let mut buf = Vec::with_capacity(n * 24);
        for i in 0..n {
            let mut tr = Tracer::new(&self.m3, &mut self.cache);
            let fl = nade::flight(&mut tr, &rec[i * 11..i * 11 + 11], typ[i]);
            put(&mut buf, q6(fl.det[0])); put(&mut buf, q6(fl.det[1])); put(&mut buf, q6(fl.det[2]));
            put(&mut buf, q6(fl.t)); put(&mut buf, fl.nb as i32);
            put(&mut buf, if fl.how == "none" { 0 } else { fl.how.chars().next().unwrap() as i32 });
        }
        fnv1a(&buf)
    }

    pub fn navsum(&mut self) -> (u32, i64) {
        let np = self.nav.pairs.len() / 2;
        let mut buf = Vec::with_capacity(np * 66 * 4);
        let mut unreachable = 0i64;
        for i in 0..np {
            let a = self.nav.pairs[i * 2];
            let b = self.nav.pairs[i * 2 + 1];
            let (d, prev) = nav::route(&self.nav, a, b);
            let dd = if d.is_finite() { d } else { -1.0 };
            if dd < 0.0 { unreachable += 1; }
            // как в JS: ровно 66 значений на пару (0 — расстояние, 1..65 — путь), недописанные — нули
            let mut vals = [0i32; 66];
            vals[0] = q6(dd);
            let mut cur: i32 = b as i32;
            let mut q = 1usize;
            while q < 66 {
                vals[q] = cur;
                if cur as u32 == a || cur < 0 { break; }
                let p = prev.get(cur as usize).copied().unwrap_or(-1);
                if p < 0 { break; }
                cur = p;
                q += 1;
            }
            for v in vals.iter() { put(&mut buf, *v); }
        }
        (fnv1a(&buf), unreachable)
    }
}

// ---------- сборка под wasm32: данные карты копируются в память wasm вызывающим JS ----------
#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    use std::cell::RefCell;

    thread_local! {
        static ENV: RefCell<Option<Env>> = RefCell::new(None);
    }

    #[no_mangle]
    pub extern "C" fn s3_alloc(n: usize) -> *mut u8 {
        let mut v: Vec<u8> = Vec::with_capacity(n);
        let p = v.as_mut_ptr();
        std::mem::forget(v);
        p
    }

    /// Загрузить bundle из памяти wasm: (ptr, len) → 1 при успехе.
    #[no_mangle]
    pub extern "C" fn s3_load(ptr: *const u8, len: usize) -> i32 {
        let bytes = unsafe { std::slice::from_raw_parts(ptr, len) }.to_vec();
        match std::panic::catch_unwind(|| Env::from_bytes(bytes)) {
            Ok(env) => { ENV.with(|e| *e.borrow_mut() = Some(env)); 1 }
            Err(_) => 0,
        }
    }

    #[no_mangle]
    pub extern "C" fn s3_sight(n: usize) -> u32 {
        ENV.with(|e| e.borrow_mut().as_mut().unwrap().sight(n).0)
    }

    #[no_mangle]
    pub extern "C" fn s3_sight_hits(n: usize) -> i64 {
        ENV.with(|e| e.borrow_mut().as_mut().unwrap().sight(n).1)
    }

    #[no_mangle]
    pub extern "C" fn s3_nade(n: usize) -> u32 {
        ENV.with(|e| e.borrow_mut().as_mut().unwrap().nade_trace(n))
    }

    #[no_mangle]
    pub extern "C" fn s3_throws() -> u32 {
        ENV.with(|e| e.borrow_mut().as_mut().unwrap().throws())
    }

    #[no_mangle]
    pub extern "C" fn s3_nav() -> u32 {
        ENV.with(|e| e.borrow_mut().as_mut().unwrap().navsum().0)
    }

    /// Один луч через границу JS↔WASM: 6 аргументов f64 — стоимость одного вызова.
    #[no_mangle]
    pub extern "C" fn s3_sight_one(ax: f64, ay: f64, az: f64, bx: f64, by: f64, bz: f64) -> i32 {
        ENV.with(|e| {
            let mut b = e.borrow_mut();
            let env = b.as_mut().unwrap();
            geom::cast_sight(&env.m3, &mut env.cache, ax, ay, az, bx, by, bz)
        })
    }

    /// Пакет лучей из памяти wasm: (ptr на f64[x6], count) → контрольная сумма и число попаданий.
    #[no_mangle]
    pub extern "C" fn s3_sight_batch(ptr: *const f64, count: usize) -> u32 {
        let rays = unsafe { std::slice::from_raw_parts(ptr, count * 6) };
        ENV.with(|e| {
            let mut b = e.borrow_mut();
            let env = b.as_mut().unwrap();
            let mut buf = Vec::with_capacity(count * 4);
            for i in 0..count {
                let o = i * 6;
                let r = geom::cast_sight(&env.m3, &mut env.cache, rays[o], rays[o + 1], rays[o + 2], rays[o + 3], rays[o + 4], rays[o + 5]);
                buf.extend_from_slice(&r.to_le_bytes());
            }
            fnv1a(&buf)
        })
    }
}
