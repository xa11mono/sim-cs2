use stage3::geom::{Cache, Tracer};
use stage3::nade;

fn main() {
    let idx: usize = std::env::args().nth(1).and_then(|s| s.parse().ok()).unwrap_or(0);
    let path = format!("{}/../data/ancient/bundle.bin", env!("CARGO_MANIFEST_DIR"));
    let env = stage3::Env::open(&path);
    let m = &env.m3;
    let mut cache = Cache::new(m);
    let mut tr = Tracer::new(m, &mut cache);
    tr.log = Some(Vec::new());
    let _fl = nade::flight(&mut tr, &env.throw_rec[idx * 11..idx * 11 + 11], env.throw_type[idx]);
    let log = tr.log.take().unwrap();
    println!("{}", log.len());
    for r in log {
        let parts: Vec<String> = r.iter().map(|v| format!("{:.17}", v)).collect();
        println!("{}", parts.join(","));
    }
}
