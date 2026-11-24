use stage3::geom::{Cache, Tracer};
use stage3::nade;

fn main() {
    let map = std::env::args().nth(1).unwrap_or_else(|| "ancient".to_string());
    let idx: usize = std::env::args().nth(2).and_then(|s| s.parse().ok()).unwrap_or(0);
    let path = format!("{}/../data/{}/bundle.bin", env!("CARGO_MANIFEST_DIR"), map);
    let env = stage3::Env::open(&path);
    let rec = env.throw_rec[idx * 11..idx * 11 + 11].to_vec();
    let typ = env.throw_type[idx];
    let m = &env.m3;
    let mut cache = Cache::new(m);
    let mut tr = Tracer::new(m, &mut cache);
    let (p, v) = nade::dbg_launch(&mut tr, &rec);
    println!("L {:.12},{:.12},{:.12} | {:.12},{:.12},{:.12}", p[0], p[1], p[2], v[0], v[1], v[2]);
    let mut st = nade::dbg_state(typ, p, v);
    for k in 0..400 {
        let done = nade::step(&mut tr, &mut st);
        println!("{} t={:.12} p={:.12},{:.12},{:.12} v={:.12},{:.12},{:.12} rest={} nb={} {}", k, st.t, st.p[0], st.p[1], st.p[2], st.v[0], st.v[1], st.v[2], st.rest, st.bounces, st.how);
        if done { break; }
    }
}
