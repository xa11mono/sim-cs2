use stage3::geom::{Cache, Tracer};

fn main() {
    let path = format!("{}/../data/ancient/bundle.bin", env!("CARGO_MANIFEST_DIR"));
    let env = stage3::Env::open(&path);
    let m = &env.m3;
    let mut cache = Cache::new(m);
    let mut tr = Tracer::new(m, &mut cache);
    let p = [510.927899f64, 415.904436, 89.819819];
    let v = [33.410288f64, -36.313007, -180.072719];
    let dt = 1.0 / 64.0;
    let vz1 = v[2] - 320.0 * dt;
    let mv = [v[0] * dt, v[1] * dt, (v[2] + vz1) / 2.0 * dt];
    let b = [p[0] + mv[0], p[1] + mv[1], p[2] + mv[2]];
    println!("B {:.9},{:.9},{:.9}", b[0], b[1], b[2]);
    match tr.trace(p[0], p[1], p[2], b[0], b[1], b[2], 2.0) {
        Some(h) => println!("hit f={:.12} n=({:.12},{:.12},{:.12}) mat={} prim={}", h.f, h.nx, h.ny, h.nz, h.mat, h.prim),
        None => println!("hit none"),
    }
}
