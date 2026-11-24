use stage3::Env;

fn main() {
    let path = format!("{}/../data/ancient/bundle.bin", env!("CARGO_MANIFEST_DIR"));
    let mut env = Env::open(&path);
    let s = env.navsum();
    println!("sum {}", s.0);
    // тот же буфер, что считает navsum — восстановим для побайтового сравнения
    let np = env.nav.pairs.len() / 2;
    let mut out: Vec<u8> = Vec::with_capacity(np * 66 * 4);
    for i in 0..np {
        let a = env.nav.pairs[i * 2];
        let b = env.nav.pairs[i * 2 + 1];
        let (d, prev) = stage3::nav::route(&env.nav, a, b);
        let dd = if d.is_finite() { d } else { -1.0 };
        let mut vals = [0i32; 66];
        vals[0] = stage3::q6(dd);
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
        for v in vals.iter() { out.extend_from_slice(&v.to_le_bytes()); }
    }
    std::fs::write("/tmp_nav_rs.bin", &out).ok();
    std::fs::write("nav_rs.bin", &out).ok();
    println!("rs bytes {}", out.len());
}
