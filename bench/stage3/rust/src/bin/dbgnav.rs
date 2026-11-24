use stage3::Env;

fn main() {
    let path = format!("{}/../data/ancient/bundle.bin", env!("CARGO_MANIFEST_DIR"));
    let env = Env::open(&path);
    let nav = &env.nav;
    let a = nav.pairs[0]; let b = nav.pairs[1];
    let (_d, prev) = stage3::nav::route(nav, a, b);
    let mut cur: i32 = b as i32;
    let mut out: Vec<i32> = Vec::new();
    for _ in 0..40 {
        out.push(cur);
        if cur as u32 == a { break; }
        cur = prev[cur as usize];
        if cur < 0 { break; }
    }
    let s: Vec<String> = out.iter().map(|v| v.to_string()).collect();
    println!("{}", s.join(","));
}
