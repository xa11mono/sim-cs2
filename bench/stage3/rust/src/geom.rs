// Геометрия карты: перенос 035_map3d.js (m3Cast для взгляда, m3NadeTrace для кубика гранаты)
// на плоские массивы. Числа и порядок операций — как в JS-opt (см. bench/stage3/README.md:
// Math.hypot заменён на sqrt во всех четырёх прототипах).
use std::collections::HashMap;

use crate::bundle::Sections;

pub const M3_SKIN: f64 = 0.25;
pub const B: usize = 4;

pub struct M3 {
    pub w: i32,
    pub cell: f64,
    pub unit: f64,
    pub x0: f64,
    pub y0: f64,
    pub tri: Vec<f32>,
    pub triz: Vec<f32>,
    pub triflag: Vec<u8>,
    pub trimat: Vec<u8>,
    pub hullp: Vec<f32>,
    pub hulloff: Vec<u32>,
    pub hullbox: Vec<i16>,
    pub hullflag: Vec<u8>,
    pub hullmat: Vec<u8>,
    pub st: Vec<u32>,
    pub lo: Vec<i16>,
    pub hi: Vec<i16>,
    pub fillof: Vec<u32>,
    pub fillpl: Vec<f64>,
    pub fillbox: Vec<f64>,
    pub nt: usize,
    pub nh: usize,
    pub bn: usize,
    pub toff: Vec<u32>,
    pub tidx: Vec<u32>,
    pub hoff: Vec<u32>,
    pub hidx: Vec<u32>,
    pub tri_xy: Vec<f32>,
    pub sight_rays: Vec<f64>,
    pub nade_rays: Vec<f64>,
}

pub fn load(sec: &Sections) -> M3 {
    let geo = sec.f64("geo");
    let m = M3 {
        w: geo[0] as i32, cell: geo[1], unit: geo[2], x0: geo[3], y0: geo[4],
        tri: sec.f32("tri"), triz: sec.f32("triz"), triflag: sec.u8("triflag"), trimat: sec.u8("trimat"),
        hullp: sec.f32("hullp"), hulloff: sec.u32("hulloff"), hullbox: sec.i16("hullbox"),
        hullflag: sec.u8("hullflag"), hullmat: sec.u8("hullmat"),
        st: sec.u32("sight_st"), lo: sec.i16("sight_lo"), hi: sec.i16("sight_hi"),
        fillof: sec.u32("fillof"), fillpl: sec.f64("fillpl"), fillbox: sec.f64("fillbox"),
        nt: sec.u8("triflag").len(), nh: sec.u8("hullflag").len(),
        bn: 0, toff: vec![], tidx: vec![], hoff: vec![], hidx: vec![],
        tri_xy: vec![], sight_rays: sec.f64("sightrays"), nade_rays: sec.f64("naderays"),
    };
    let mut m = m;
    m.bn = ((m.w as usize) + B - 1) / B;
    build_buckets(&mut m);
    m
}

fn put_range(x0: f64, y0: f64, x1: f64, y1: f64, engine: &M3, mut cb: impl FnMut(usize)) {
    let ax0 = (x0 - engine.x0) / engine.unit;
    let ay0 = (engine.y0 - y1) / engine.unit;
    let ax1 = (x1 - engine.x0) / engine.unit;
    let ay1 = (engine.y0 - y0) / engine.unit;
    let bn = engine.bn as i64;
    let i0 = ((ax0 / B as f64).floor() as i64).max(0);
    let i1 = ((ax1 / B as f64).floor() as i64).min(bn - 1);
    let j0 = ((ay0 / B as f64).floor() as i64).max(0);
    let j1 = ((ay1 / B as f64).floor() as i64).min(bn - 1);
    let mut j = j0;
    while j <= j1 {
        let mut i = i0;
        while i <= i1 { cb((j * bn + i) as usize); i += 1; }
        j += 1;
    }
}

fn build_buckets(m: &mut M3) {
    let total = m.bn * m.bn;
    let mut counts = vec![0u32; total + 1];
    for k in 0..m.nt {
        let o = k * 9;
        let x0 = m.tri[o].min(m.tri[o + 3]).min(m.tri[o + 6]) as f64;
        let x1 = m.tri[o].max(m.tri[o + 3]).max(m.tri[o + 6]) as f64;
        let y0 = m.tri[o + 1].min(m.tri[o + 4]).min(m.tri[o + 7]) as f64;
        let y1 = m.tri[o + 1].max(m.tri[o + 4]).max(m.tri[o + 7]) as f64;
        put_range(x0, y0, x1, y1, m, |b| counts[b] += 1);
    }
    let mut toff = vec![0u32; total + 1];
    for b in 0..total { toff[b + 1] = toff[b] + counts[b]; }
    let mut tidx = vec![0u32; toff[total] as usize];
    let mut pos: Vec<u32> = toff[..total].to_vec();
    for k in 0..m.nt {
        let o = k * 9;
        let x0 = m.tri[o].min(m.tri[o + 3]).min(m.tri[o + 6]) as f64;
        let x1 = m.tri[o].max(m.tri[o + 3]).max(m.tri[o + 6]) as f64;
        let y0 = m.tri[o + 1].min(m.tri[o + 4]).min(m.tri[o + 7]) as f64;
        let y1 = m.tri[o + 1].max(m.tri[o + 4]).max(m.tri[o + 7]) as f64;
        put_range(x0, y0, x1, y1, m, |b| { let p = pos[b] as usize; tidx[p] = k as u32; pos[b] += 1; });
    }
    let mut hcounts = vec![0u32; total + 1];
    for h in 0..m.nh {
        let q6 = h * 6;
        put_range(m.hullbox[q6] as f64, m.hullbox[q6 + 1] as f64, m.hullbox[q6 + 3] as f64, m.hullbox[q6 + 4] as f64, m,
            |b| hcounts[b] += 1);
    }
    let mut hoff = vec![0u32; total + 1];
    for b in 0..total { hoff[b + 1] = hoff[b] + hcounts[b]; }
    let mut hidx = vec![0u32; hoff[total] as usize];
    let mut hpos: Vec<u32> = hoff[..total].to_vec();
    for h in 0..m.nh {
        let q6 = h * 6;
        put_range(m.hullbox[q6] as f64, m.hullbox[q6 + 1] as f64, m.hullbox[q6 + 3] as f64, m.hullbox[q6 + 4] as f64, m,
            |b| { let p = hpos[b] as usize; hidx[p] = h as u32; hpos[b] += 1; });
    }
    let mut xy = vec![0f32; m.nt * 4];
    for k in 0..m.nt {
        let o = k * 9;
        xy[k * 4] = m.tri[o].min(m.tri[o + 3]).min(m.tri[o + 6]);
        xy[k * 4 + 1] = m.tri[o].max(m.tri[o + 3]).max(m.tri[o + 6]);
        xy[k * 4 + 2] = m.tri[o + 1].min(m.tri[o + 4]).min(m.tri[o + 7]);
        xy[k * 4 + 3] = m.tri[o + 1].max(m.tri[o + 4]).max(m.tri[o + 7]);
    }
    m.toff = toff; m.tidx = tidx; m.hoff = hoff; m.hidx = hidx; m.tri_xy = xy;
}

#[inline]
fn seg_tri(m: &M3, k: usize, ax: f64, ay: f64, az: f64, dx: f64, dy: f64, dz: f64) -> f64 {
    let t = &m.tri;
    let o = k * 9;
    let (p0x, p0y, p0z) = (t[o] as f64, t[o + 1] as f64, t[o + 2] as f64);
    let e1x = t[o + 3] as f64 - p0x; let e1y = t[o + 4] as f64 - p0y; let e1z = t[o + 5] as f64 - p0z;
    let e2x = t[o + 6] as f64 - p0x; let e2y = t[o + 7] as f64 - p0y; let e2z = t[o + 8] as f64 - p0z;
    let px = dy * e2z - dz * e2y; let py = dz * e2x - dx * e2z; let pz = dx * e2y - dy * e2x;
    let det = e1x * px + e1y * py + e1z * pz;
    if det > -1e-9 && det < 1e-9 { return -1.0; }
    let inv = 1.0 / det;
    let sx = ax - p0x; let sy = ay - p0y; let sz = az - p0z;
    let u = (sx * px + sy * py + sz * pz) * inv;
    if !(0.0..=1.0).contains(&u) { return -1.0; }
    let qx = sy * e1z - sz * e1y; let qy = sz * e1x - sx * e1z; let qz = sx * e1y - sy * e1x;
    let v = (dx * qx + dy * qy + dz * qz) * inv;
    if v < 0.0 || u + v > 1.0 { return -1.0; }
    let tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if tt >= 0.0 && tt <= 1.0 { tt } else { -1.0 }
}

#[inline]
fn seg_hull(m: &M3, h: usize, ax: f64, ay: f64, az: f64, dx: f64, dy: f64, dz: f64) -> f64 {
    let p = &m.hullp;
    let mut t0 = 0.0f64; let mut t1 = 1.0f64;
    let mut q = m.hulloff[h] as usize;
    let q1 = m.hulloff[h + 1] as usize;
    while q < q1 {
        let nx = p[q * 4] as f64; let ny = p[q * 4 + 1] as f64; let nz = p[q * 4 + 2] as f64; let d = p[q * 4 + 3] as f64;
        let s = nx * ax + ny * ay + nz * az - d;
        let v = nx * dx + ny * dy + nz * dz;
        if v == 0.0 { if s > 0.0 { return -1.0; } } else {
            let t = -s / v;
            if v < 0.0 { if t > t0 { t0 = t; } } else if t < t1 { t1 = t; }
            if t0 > t1 { return -1.0; }
        }
        q += 1;
    }
    t0
}

/// Луч взгляда: 1 — преграда есть (m3Cast, kind="sight", first=false).
pub fn cast_sight(m: &M3, cache: &mut Cache, ax: f64, ay: f64, az: f64, bx: f64, by: f64, bz: f64) -> i32 {
    let _w = m.w as f64;
    let cx = ax / m.cell; let cy = ay / m.cell; let ex = bx / m.cell; let ey = by / m.cell;
    let k2 = m.unit / m.cell;
    let wax = m.x0 + ax * k2; let way = m.y0 - ay * k2;
    let wdx = (bx - ax) * k2; let wdy = -(by - ay) * k2;
    let dx = ex - cx; let dy = ey - cy; let dz = bz - az;
    let mut i = cx.floor() as i64; let mut j = cy.floor() as i64;
    let ei = ex.floor() as i64; let ej = ey.floor() as i64;
    let sx = if dx > 0.0 { 1 } else { -1 };
    let sy = if dy > 0.0 { 1 } else { -1 };
    let tdx = if dx != 0.0 { (1.0 / dx).abs() } else { f64::INFINITY };
    let tdy = if dy != 0.0 { (1.0 / dy).abs() } else { f64::INFINITY };
    let mut tmx = if dx != 0.0 { (if dx > 0.0 { i as f64 + 1.0 - cx } else { cx - i as f64 }) * tdx } else { f64::INFINITY };
    let mut tmy = if dy != 0.0 { (if dy > 0.0 { j as f64 + 1.0 - cy } else { cy - j as f64 }) * tdy } else { f64::INFINITY };
    let mut t0 = 0.0f64;
    cache.stamp_sight += 1;
    let mut st = cache.stamp_sight;
    if st > 4_000_000_000 { cache.seen_sight.fill(0); cache.stamp_sight = 1; st = 1; }
    let seen = &mut cache.seen_sight;
    let rzl = az.min(bz) - 0.5; let rzh = az.max(bz) + 0.5;
    let wse = m.w as usize;
    let bn = m.bn; let b = B;
    let mut guard = 0i64;
    while guard < 4 * m.w as i64 {
        guard += 1;
        let t1 = tmx.min(tmy).min(1.0);
        if i >= 0 && j >= 0 && (i as usize) < wse && (j as usize) < wse {
            let za = az + dz * t0; let zb = az + dz * t1;
            let zl = za.min(zb); let zh = za.max(zb);
            let c = (j as usize) * wse + i as usize;
            let q0 = m.st[c] as usize; let q1 = m.st[c + 1] as usize;
            let mut q = q0;
            while q < q1 {
                if m.lo[q] as f64 > zh || (m.hi[q] as f64) < zl { q += 1; continue; }
                let bb = (j as usize / b) * bn + (i as usize / b);
                if seen[bb] == st { break; }
                seen[bb] = st;
                let mut n = m.toff[bb] as usize;
                let n1 = m.toff[bb + 1] as usize;
                while n < n1 {
                    let k = m.tidx[n] as usize;
                    if m.triflag[k] & 1 != 0 && m.triz[k * 2] as f64 <= rzh && (m.triz[k * 2 + 1] as f64) >= rzl
                        && seg_tri(m, k, wax, way, az, wdx, wdy, dz) >= 0.0 { return 1; }
                    n += 1;
                }
                let mut n = m.hoff[bb] as usize;
                let n1 = m.hoff[bb + 1] as usize;
                while n < n1 {
                    let h = m.hidx[n] as usize;
                    if m.hullflag[h] & 1 != 0 && seg_hull(m, h, wax, way, az, wdx, wdy, dz) >= 0.0 { return 1; }
                    n += 1;
                }
                break;
            }
        }
        if (i == ei && j == ej) || t1 >= 1.0 { break; }
        if tmx < tmy { t0 = tmx; tmx += tdx; i += sx; } else { t0 = tmy; tmy += tdy; j += sy; }
    }
    let nf = m.fillof.len().saturating_sub(1);
    if nf > 0 {
        let mnx = wax.min(wax + wdx); let mxx = wax.max(wax + wdx);
        let mny = way.min(way + wdy); let mxy = way.max(way + wdy);
        for f in 0..nf {
            let bx0 = m.fillbox[f * 6]; let by0 = m.fillbox[f * 6 + 1]; let bz0 = m.fillbox[f * 6 + 2];
            let bx1 = m.fillbox[f * 6 + 3]; let by1 = m.fillbox[f * 6 + 4]; let bz1 = m.fillbox[f * 6 + 5];
            if mxx < bx0 || mnx > bx1 || mxy < by0 || mny > by1 || rzh < bz0 || rzl > bz1 { continue; }
            let mut t0f = 0.0f64; let mut t1f = 1.0f64; let mut hit = true;
            let mut q = m.fillof[f] as usize;
            let q1 = m.fillof[f + 1] as usize;
            while q < q1 {
                let nx = m.fillpl[q] as f64; let ny = m.fillpl[q + 1] as f64; let nz = m.fillpl[q + 2] as f64; let d = m.fillpl[q + 3] as f64;
                let s = nx * wax + ny * way + nz * az - d;
                let v = nx * wdx + ny * wdy + nz * dz;
                if v == 0.0 { if s > 0.0 { hit = false; break; } } else {
                    let t = -s / v;
                    if v < 0.0 { if t > t0f { t0f = t; } } else if t < t1f { t1f = t; }
                    if t0f > t1f { hit = false; break; }
                }
                q += 4;
            }
            if hit { return 1; }
        }
    }
    0
}

// ---------- m3NadeTrace ----------
pub struct Hit { pub f: f64, pub nx: f64, pub ny: f64, pub nz: f64, pub mat: u8, pub prim: i32 }

/// Кэши одного потока: отметки и плоскости. Геометрия общая и неизменная.
pub struct Cache {
    pub seen_t: Vec<u32>,
    pub seen_h: Vec<u32>,
    pub stamp: u32,
    pub seen_sight: Vec<u32>,
    pub stamp_sight: u32,
    pub tri_pl: HashMap<u32, Option<Vec<f64>>>,
    pub hull_pl: Vec<Option<Vec<f64>>>,
    pub fill_pl: Vec<Option<Vec<f64>>>,
}

impl Cache {
    pub fn new(m: &M3) -> Cache {
        let nh = m.nh;
        let nf = m.fillof.len().saturating_sub(1);
        Cache {
            seen_t: vec![0; m.nt], seen_h: vec![0; nh], stamp: 0,
            seen_sight: vec![0; m.bn * m.bn], stamp_sight: 0,
            tri_pl: HashMap::new(), hull_pl: vec![None; nh], fill_pl: vec![None; nf],
        }
    }
}

pub struct Tracer<'a> {
    pub m: &'a M3,
    pub c: &'a mut Cache,
    pub log: Option<Vec<[f64; 12]>>,
}

impl<'a> Tracer<'a> {
    pub fn new(m: &'a M3, c: &'a mut Cache) -> Tracer<'a> { Tracer { m, c, log: None } }

}

impl Cache {
    fn tri_planes(&mut self, m: &M3, k: usize) -> Option<Vec<f64>> {
        if let Some(v) = self.tri_pl.get(&(k as u32)) { return v.clone(); }
        let t = &m.tri;
        let o = k * 9;
        let (px, py, pz) = (t[o] as f64, t[o + 1] as f64, t[o + 2] as f64);
        let (qx, qy, qz) = (t[o + 3] as f64, t[o + 4] as f64, t[o + 5] as f64);
        let (wx, wy, wz) = (t[o + 6] as f64, t[o + 7] as f64, t[o + 8] as f64);
        let e1x = qx - px; let e1y = qy - py; let e1z = qz - pz;
        let e2x = wx - px; let e2y = wy - py; let e2z = wz - pz;
        let mut nx = e1y * e2z - e1z * e2y; let mut ny = e1z * e2x - e1x * e2z; let mut nz = e1x * e2y - e1y * e2x;
        let l = (nx * nx + ny * ny + nz * nz).sqrt();
        if l < 1e-6 { self.tri_pl.insert(k as u32, None); return None; }
        nx /= l; ny /= l; nz /= l;
        let d = nx * px + ny * py + nz * pz;
        let mut pl: Vec<f64> = vec![nx, ny, nz, d, -nx, -ny, -nz, -d];
        let v = [px, py, pz, qx, qy, qz, wx, wy, wz];
        for a in 0..3 {
            let b = (a + 1) % 3; let c = (a + 2) % 3;
            let ex = v[b * 3] - v[a * 3]; let ey = v[b * 3 + 1] - v[a * 3 + 1]; let ez = v[b * 3 + 2] - v[a * 3 + 2];
            let mut mx = ey * nz - ez * ny; let mut my = ez * nx - ex * nz; let mut mz = ex * ny - ey * nx;
            let ml = (mx * mx + my * my + mz * mz).sqrt();
            if ml < 1e-9 { self.tri_pl.insert(k as u32, None); return None; }
            mx /= ml; my /= ml; mz /= ml;
            if mx * (v[c * 3] - v[a * 3]) + my * (v[c * 3 + 1] - v[a * 3 + 1]) + mz * (v[c * 3 + 2] - v[a * 3 + 2]) > 0.0 { mx = -mx; my = -my; mz = -mz; }
            pl.push(mx); pl.push(my); pl.push(mz);
            pl.push(mx * v[a * 3] + my * v[a * 3 + 1] + mz * v[a * 3 + 2]);
        }
        bevel_push(&mut pl, px.min(qx).min(wx), py.min(qy).min(wy), pz.min(qz).min(wz), px.max(qx).max(wx), py.max(qy).max(wy), pz.max(qz).max(wz));
        self.tri_pl.insert(k as u32, Some(pl.clone()));
        Some(pl)
    }
}

impl<'a> Tracer<'a> {
    pub fn trace(&mut self, ax: f64, ay: f64, az: f64, bx: f64, by: f64, bz: f64, r: f64) -> Option<Hit> {
        self.c.stamp += 1;
        let mut st = self.c.stamp;
        if st > 4_000_000_000 { self.c.seen_t.fill(0); self.c.seen_h.fill(0); self.c.stamp = 1; st = 1; }
        let x0 = ax.min(bx) - r; let x1 = ax.max(bx) + r;
        let y0 = ay.min(by) - r; let y1 = ay.max(by) + r;
        let z0 = az.min(bz) - r; let z1 = az.max(bz) + r;
        let m = self.m;
        let bu = m.unit * B as f64;
        let bn = m.bn as i64;
        let i0 = (((x0 - m.x0) / bu).floor() as i64).max(0);
        let i1 = (((x1 - m.x0) / bu).floor() as i64).min(bn - 1);
        let j0 = (((m.y0 - y1) / bu).floor() as i64).max(0);
        let j1 = (((m.y0 - y0) / bu).floor() as i64).min(bn - 1);
        let dx = bx - ax; let dy = by - ay; let dz = bz - az;
        let mut best: Option<Hit> = None;
        let mut j = j0;
        while j <= j1 {
            let mut i = i0;
            while i <= i1 {
                let b = (j * bn + i) as usize;
                let mut n = m.toff[b] as usize;
                let n1 = m.toff[b + 1] as usize;
                while n < n1 {
                    let k = m.tidx[n] as usize;
                    n += 1;
                    if self.c.seen_t[k] == st { continue; }
                    self.c.seen_t[k] = st;
                    if m.triflag[k] & 2 == 0 || m.triz[k * 2] as f64 > z1 || (m.triz[k * 2 + 1] as f64) < z0 { continue; }
                    let k4 = k * 4;
                    if m.tri_xy[k4] as f64 > x1 || (m.tri_xy[k4 + 1] as f64) < x0 || (m.tri_xy[k4 + 2] as f64) > y1 || (m.tri_xy[k4 + 3] as f64) < y0 { continue; }
                    if let Some(tp) = self.c.tri_planes(m, k) {
                        if let Some(h) = box_planes(&tp, ax, ay, az, dx, dy, dz, r) {
                            if best.as_ref().map_or(true, |bb| h.0 < bb.f) {
                                best = Some(Hit { f: h.0, nx: h.1, ny: h.2, nz: h.3, mat: m.trimat[k], prim: 0 });
                            }
                        }
                    }
                }
                let mut n = m.hoff[b] as usize;
                let n1 = m.hoff[b + 1] as usize;
                while n < n1 {
                    let hh = m.hidx[n] as usize;
                    n += 1;
                    if self.c.seen_h[hh] == st { continue; }
                    self.c.seen_h[hh] = st;
                    if m.hullflag[hh] & 2 == 0 { continue; }
                    let q6 = hh * 6;
                    if (m.hullbox[q6] as f64) > x1 || (m.hullbox[q6 + 3] as f64) < x0
                        || (m.hullbox[q6 + 1] as f64) > y1 || (m.hullbox[q6 + 4] as f64) < y0
                        || (m.hullbox[q6 + 2] as f64) > z1 || (m.hullbox[q6 + 5] as f64) < z0 { continue; }
                    if self.c.hull_pl[hh].is_none() {
                        let mut pl: Vec<f64> = Vec::new();
                        let mut q = m.hulloff[hh] as usize;
                        while q < m.hulloff[hh + 1] as usize {
                            pl.push(m.hullp[q * 4] as f64); pl.push(m.hullp[q * 4 + 1] as f64); pl.push(m.hullp[q * 4 + 2] as f64); pl.push(m.hullp[q * 4 + 3] as f64);
                            q += 1;
                        }
                        bevel_push(&mut pl, m.hullbox[q6] as f64, m.hullbox[q6 + 1] as f64, m.hullbox[q6 + 2] as f64,
                            m.hullbox[q6 + 3] as f64, m.hullbox[q6 + 4] as f64, m.hullbox[q6 + 5] as f64);
                        self.c.hull_pl[hh] = Some(pl);
                    }
                    let pl = self.c.hull_pl[hh].as_ref().unwrap();
                    if let Some(h) = box_planes(pl, ax, ay, az, dx, dy, dz, r) {
                        if best.as_ref().map_or(true, |bb| h.0 < bb.f) {
                            best = Some(Hit { f: h.0, nx: h.1, ny: h.2, nz: h.3, mat: m.hullmat[hh], prim: 1 });
                        }
                    }
                }
                i += 1;
            }
            j += 1;
        }
        let nf = m.fillof.len().saturating_sub(1);
        for fi in 0..nf {
            let bx0 = m.fillbox[fi * 6]; let by0 = m.fillbox[fi * 6 + 1]; let bz0 = m.fillbox[fi * 6 + 2];
            let bx1 = m.fillbox[fi * 6 + 3]; let by1 = m.fillbox[fi * 6 + 4]; let bz1 = m.fillbox[fi * 6 + 5];
            if bx0 > x1 || bx1 < x0 || by0 > y1 || by1 < y0 || bz0 > z1 || bz1 < z0 { continue; }
            if self.c.fill_pl[fi].is_none() {
                let mut pl: Vec<f64> = Vec::new();
                let mut q = m.fillof[fi] as usize;
                while q < m.fillof[fi + 1] as usize {
                    pl.push(m.fillpl[q * 4]); pl.push(m.fillpl[q * 4 + 1]); pl.push(m.fillpl[q * 4 + 2]); pl.push(m.fillpl[q * 4 + 3]);
                    q += 1;
                }
                bevel_push(&mut pl, bx0, by0, bz0, bx1, by1, bz1);
                self.c.fill_pl[fi] = Some(pl);
            }
            let pl = self.c.fill_pl[fi].as_ref().unwrap();
            if let Some(h) = box_planes(pl, ax, ay, az, dx, dy, dz, r) {
                if best.as_ref().map_or(true, |bb| h.0 < bb.f) {
                    best = Some(Hit { f: h.0, nx: h.1, ny: h.2, nz: h.3, mat: 0, prim: 2 });
                }
            }
        }
        if self.log.is_some() {
            let b = best.as_ref();
            let rec = [ax, ay, az, bx, by, bz, r, b.map_or(-1.0, |h| h.f), b.map_or(0.0, |h| h.nx), b.map_or(0.0, |h| h.ny), b.map_or(0.0, |h| h.nz), b.map_or(-1.0, |h| h.prim as f64)];
            self.log.as_mut().unwrap().push(rec);
        }
        best
    }
}

fn bevel_push(pl: &mut Vec<f64>, x0: f64, y0: f64, z0: f64, x1: f64, y1: f64, z1: f64) {
    let add = [
        1.0, 0.0, 0.0, x1, -1.0, 0.0, 0.0, -x0,
        0.0, 1.0, 0.0, y1, 0.0, -1.0, 0.0, -y0,
        0.0, 0.0, 1.0, z1, 0.0, 0.0, -1.0, -z0,
    ];
    for v in add { pl.push(v); }
}

fn box_planes(pl: &[f64], ax: f64, ay: f64, az: f64, dx: f64, dy: f64, dz: f64, r: f64) -> Option<(f64, f64, f64, f64)> {
    let mut t0 = f64::NEG_INFINITY; let mut t1 = f64::INFINITY;
    let mut e: i64 = -1; let mut se = 0.0f64;
    let mut q = 0usize;
    while q < pl.len() {
        let nx = pl[q]; let ny = pl[q + 1]; let nz = pl[q + 2];
        let d = pl[q + 3] + r * (nx.abs() + ny.abs() + nz.abs());
        let s = nx * ax + ny * ay + nz * az - d;
        let v = nx * dx + ny * dy + nz * dz;
        if v == 0.0 {
            if s > 0.0 { return None; }
        } else {
            let t = -s / v;
            if v < 0.0 { if t > t0 { t0 = t; e = q as i64; se = s; } } else if t < t1 { t1 = t; }
            if t0 > t1 { return None; }
        }
        q += 4;
    }
    if e < 0 || t0 > 1.0 || t1 < 0.0 { return None; }
    if t0 < 0.0 { if se < -M3_SKIN { return None; } t0 = 0.0; }
    Some((t0, pl[e as usize], pl[e as usize + 1], pl[e as usize + 2]))
}
