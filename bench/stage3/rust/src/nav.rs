// Маршруты по графу навмеша: перенос цикла relax из 050_nav_rebuild_paths.js:436–461
// (без штрафов знания, огня и стороны карты — они не влияют на стоимость ядра).
use crate::bundle::Sections;

pub struct Nav {
    pub nz: usize,
    pub zx: Vec<f32>,
    pub zy: Vec<f32>,
    pub off: Vec<u32>,
    pub to: Vec<u32>,
    pub mx: Vec<f32>,
    pub my: Vec<f32>,
    pub pairs: Vec<u32>,
}

pub fn load(sec: &Sections) -> Nav {
    let z = sec.f32("navzones");
    let e = sec.f32("navedges");
    let pairs = sec.u32("navpairs");
    let nz = z.len() / 3;
    let ne = e.len() / 5;
    let mut deg = vec![0u32; nz + 1];
    for i in 0..ne {
        let a = e[i * 5] as usize; let b = e[i * 5 + 1] as usize;
        deg[a] += 1; deg[b] += 1;
    }
    let mut off = vec![0u32; nz + 1];
    for i in 0..nz { off[i + 1] = off[i] + deg[i]; }
    let mut to = vec![0u32; off[nz] as usize];
    let mut mx = vec![0f32; off[nz] as usize];
    let mut my = vec![0f32; off[nz] as usize];
    let mut pos = off[..nz].to_vec();
    for i in 0..ne {
        let a = e[i * 5] as usize; let b = e[i * 5 + 1] as usize;
        let ex = e[i * 5 + 2]; let ey = e[i * 5 + 3];
        let p = pos[a] as usize; to[p] = b as u32; mx[p] = ex; my[p] = ey; pos[a] += 1;
        let p = pos[b] as usize; to[p] = a as u32; mx[p] = ex; my[p] = ey; pos[b] += 1;
    }
    let mut zx = vec![0f32; nz];
    let mut zy = vec![0f32; nz];
    for i in 0..nz { zx[i] = z[i * 3]; zy[i] = z[i * 3 + 1]; }
    Nav { nz, zx, zy, off, to, mx, my, pairs }
}

fn push(hd: &mut Vec<f64>, hi: &mut Vec<u32>, id: u32, d: f64) {
    let mut i = hd.len();
    hd.push(d); hi.push(id);
    while i > 0 {
        let p = (i - 1) >> 1;
        if !(hd[i] < hd[p]) { break; }
        hd.swap(i, p); hi.swap(i, p);
        i = p;
    }
}

fn pop(hd: &mut Vec<f64>, hi: &mut Vec<u32>) -> i64 {
    let n = hd.len();
    if n == 0 { return -1; }
    let top = hi[0];
    let last_d = hd.pop().unwrap();
    let last_i = hi.pop().unwrap();
    if !hd.is_empty() {
        hd[0] = last_d; hi[0] = last_i;
        let mut i = 0usize;
        loop {
            let l = 2 * i + 1; let r = 2 * i + 2; let mut s = i;
            if l < hd.len() && hd[l] < hd[s] { s = l; }
            if r < hd.len() && hd[r] < hd[s] { s = r; }
            if s == i { break; }
            hd.swap(s, i); hi.swap(s, i);
            i = s;
        }
    }
    top as i64
}

/// Маршрут: (расстояние, предки, достижима ли цель). Порядок релаксаций тот же, что в движке.
pub fn route(nav: &Nav, from: u32, to: u32) -> (f64, Vec<i32>) {
    let nz = nav.nz;
    let mut dist = vec![f64::INFINITY; nz];
    let mut prev = vec![-1i32; nz];
    let mut entry_x = vec![0f64; nz];
    let mut entry_y = vec![0f64; nz];
    let mut visited = vec![0u8; nz];
    let mut hd: Vec<f64> = Vec::with_capacity(4096);
    let mut hi: Vec<u32> = Vec::with_capacity(4096);
    let from = from as usize; let to = to as usize;
    dist[from] = 0.0;
    entry_x[from] = nav.zx[from] as f64;
    entry_y[from] = nav.zy[from] as f64;
    push(&mut hd, &mut hi, from as u32, 0.0);
    while !hd.is_empty() {
        let u = pop(&mut hd, &mut hi);
        if u < 0 { break; }
        let u = u as usize;
        if visited[u] != 0 { continue; }
        visited[u] = 1;
        if u == to { break; }
        let fx = entry_x[u];
        let fy = entry_y[u];
        let mut q = nav.off[u] as usize;
        while q < nav.off[u + 1] as usize {
            let v = nav.to[q] as usize;
            if visited[v] != 0 { q += 1; continue; }
            let dx = nav.mx[q] as f64 - fx;
            let dy = nav.my[q] as f64 - fy;
            let w = (dx * dx + dy * dy).sqrt();
            let alt = dist[u] + w;
            if alt < dist[v] {
                dist[v] = alt; prev[v] = u as i32;
                entry_x[v] = nav.mx[q] as f64; entry_y[v] = nav.my[q] as f64;
                push(&mut hd, &mut hi, v as u32, alt);
            }
            q += 1;
        }
    }
    (dist[to], prev)
}
