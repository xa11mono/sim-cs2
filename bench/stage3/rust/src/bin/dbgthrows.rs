use stage3::geom::{Cache, Tracer};
use stage3::nade;

fn main() {
    let map = std::env::args().nth(1).unwrap_or_else(|| "ancient".to_string());
    let path = format!("{}/../data/{}/bundle.bin", env!("CARGO_MANIFEST_DIR"), map);
    let env = stage3::Env::open(&path);
    let m = &env.m3;
    let mut cache = Cache::new(m);
    let n = env.throw_rec.len() / 11;
    for i in 0..n {
        let mut tr = Tracer::new(m, &mut cache);
        let fl = nade::flight(&mut tr, &env.throw_rec[i * 11..i * 11 + 11], env.throw_type[i]);
        println!("{} {:.6},{:.6},{:.6} {:.6} {} {}", i, fl.det[0], fl.det[1], fl.det[2], fl.t, fl.nb, if fl.how == "none" { "0".to_string() } else { fl.how.to_string() });
    }
}
