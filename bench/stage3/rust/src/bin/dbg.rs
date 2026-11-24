use stage3::geom::{Cache, Tracer};
use stage3::nade;

fn main() {
    let map = std::env::args().nth(1).unwrap_or_else(|| "ancient".to_string());
    let path = format!("{}/../data/{}/bundle.bin", env!("CARGO_MANIFEST_DIR"), map);
    let env = stage3::Env::open(&path);
    let rec = &env.throw_rec;
    let typ = &env.throw_type;
    let m = &env.m3;
    let mut cache = Cache::new(m);
    let n = (rec.len() / 11).min(4);
    for i in 0..n {
        let mut tr = Tracer::new(m, &mut cache);
        let fl = nade::flight(&mut tr, &rec[i * 11..i * 11 + 11], typ[i]);
        println!("{} type={} det=({:.6},{:.6},{:.6}) t={:.6} how={} nb={}", i, typ[i], fl.det[0], fl.det[1], fl.det[2], fl.t, fl.how, fl.nb);
    }
}
