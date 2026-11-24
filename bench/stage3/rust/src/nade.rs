// Полёт гранаты: перенос 385_nades_flight.js (nadeLaunch, nadeState/nadeStep/nadeFly)
// на Rust. Луч — m3NadeTrace (geom.rs).
use crate::geom::Tracer;

pub const TICK: f64 = 64.0;
pub const GRAV: f64 = 320.0;
pub const SPEED: f64 = 675.0;
pub const STR_MIN: f64 = 0.3;
pub const PVEL: f64 = 1.25;
pub const JUMP_V: f64 = 301.993;
pub const JUMP_Z: f64 = 272.0;
pub const AIR_VZ: f64 = 60.0;
pub const EYE: f64 = 64.06;
pub const EYE_DUCK: f64 = 46.04;
pub const SRC_DZ: f64 = 12.0;
pub const SRC_FWD: f64 = 22.0;
pub const SRC_BACK: f64 = 6.0;
pub const PITCH_LIFT: f64 = 10.0;
pub const ELAST: f64 = 0.45;
pub const STOP_V: f64 = 30.0;
pub const FLOOR_NZ: f64 = 0.7;
pub const FUSE: f64 = 1.627;
pub const MOLLY_NZ: f64 = 0.866;
pub const MOLLY_MAX: f64 = 2.0;
pub const R: f64 = 2.0;
pub const PUSH: f64 = 0.05;
pub const MAXT: f64 = 25.0;
const D2R: f64 = std::f64::consts::PI / 180.0;

pub struct St {
    pub smoke: bool,
    pub molly: bool,
    pub fuse: bool,
    pub p: [f64; 3],
    pub v: [f64; 3],
    pub t: f64,
    pub rest: bool,
    pub bounces: u32,
    pub how: &'static str,
}

pub struct Flight { pub det: [f64; 3], pub t: f64, pub how: &'static str, pub nb: u32 }

pub fn dbg_launch(tr: &mut Tracer, rec: &[f64]) -> ([f64; 3], [f64; 3]) {
    // rec: x,y,z, yaw, pitch, strength, duck, velx, vely, velz, jump
    let strength = rec[5].clamp(0.0, 1.0);
    let mut pit = rec[4];
    if pit > 90.0 { pit -= 360.0; } else if pit < -90.0 { pit += 360.0; }
    pit -= (90.0 - pit.abs()) * PITCH_LIFT / 90.0;
    let cp = (pit * D2R).cos();
    let yw = rec[3] * D2R;
    let f = [cp * yw.cos(), cp * yw.sin(), -(pit * D2R).sin()];
    let eye = [rec[0], rec[1], rec[2] + if rec[6] == 1.0 { EYE_DUCK } else { EYE } + SRC_DZ * (strength - 1.0)];
    let end = [eye[0] + f[0] * SRC_FWD, eye[1] + f[1] * SRC_FWD, eye[2] + f[2] * SRC_FWD];
    let h = tr.trace(eye[0], eye[1], eye[2], end[0], end[1], end[2], R);
    let mut k = if let Some(hh) = h { SRC_FWD * hh.f } else { SRC_FWD };
    k -= SRC_BACK;
    let p = [eye[0] + f[0] * k, eye[1] + f[1] * k, eye[2] + f[2] * k];
    let sp = SPEED * (STR_MIN + (1.0 - STR_MIN) * strength);
    let pvz = rec[9];
    let vzp = if rec[10] == 1.0 { JUMP_V } else if pvz > AIR_VZ { JUMP_Z } else { 0.0 };
    let v = [f[0] * sp + rec[7] * PVEL, f[1] * sp + rec[8] * PVEL, f[2] * sp + vzp];
    (p, v)
}

pub fn step(tr: &mut Tracer, st: &mut St) -> bool {
    let dt = 1.0 / TICK;
    if st.fuse && st.t >= FUSE - 1e-9 { st.how = "fuse"; return true; }
    if st.molly && st.t >= MOLLY_MAX - 1e-9 {
        let p = st.p;
        if let Some(hd) = tr.trace(p[0], p[1], p[2], p[0], p[1], p[2] - 2000.0, R) {
            st.p = [p[0], p[1], p[2] - 2000.0 * hd.f];
        }
        st.how = "air";
        return true;
    }
    if st.smoke && st.rest { st.how = "stop"; return true; }
    if st.rest { st.t += dt; if st.t >= MAXT { st.how = "maxt"; return true; } return false; }
    let mut v = st.v;
    let mut p = st.p;
    let vz1 = v[2] - GRAV * dt;
    let mut mv = [v[0] * dt, v[1] * dt, (v[2] + vz1) / 2.0 * dt];
    v[2] = vz1;
    let mut frac = 1.0f64;
    let mut guard = 0;
    while frac > 1e-6 && guard < 4 {
        guard += 1;
        let b = [p[0] + mv[0] * frac, p[1] + mv[1] * frac, p[2] + mv[2] * frac];
        let h = tr.trace(p[0], p[1], p[2], b[0], b[1], b[2], R);
        let h = match h { None => { p = b; break; } Some(h) => h };
        let f = h.f.max(0.0);
        p = [p[0] + (b[0] - p[0]) * f + h.nx * PUSH, p[1] + (b[1] - p[1]) * f + h.ny * PUSH, p[2] + (b[2] - p[2]) * f + h.nz * PUSH];
        let floor = h.nz > FLOOR_NZ;
        st.bounces += 1;
        if st.molly && h.nz >= MOLLY_NZ { st.p = p; st.v = v; st.t += dt * (1.0 - frac + frac * f); st.how = "floor"; return true; }
        let dn = v[0] * h.nx + v[1] * h.ny + v[2] * h.nz;
        v = [(v[0] - 2.0 * dn * h.nx) * ELAST, (v[1] - 2.0 * dn * h.ny) * ELAST, (v[2] - 2.0 * dn * h.nz) * ELAST];
        let sp2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
        if sp2 < STOP_V * STOP_V {
            v = [0.0, 0.0, 0.0];
            if floor { st.rest = true; break; }
        }
        if !floor { break; }
        frac = frac * (1.0 - f);
        mv = [v[0] * dt, v[1] * dt, v[2] * dt];
    }
    st.p = p; st.v = v;
    st.t += dt;
    if p[2] < -20000.0 { st.how = "lost"; return true; }
    if st.t >= MAXT { st.how = "maxt"; return true; }
    false
}

pub fn flight(tr: &mut Tracer, rec: &[f64], type_idx: u8) -> Flight {
    let (p, v) = dbg_launch(tr, rec);
    let mut st = St {
        smoke: type_idx == 0, molly: type_idx == 3,
        fuse: type_idx == 1 || type_idx == 2,
        p, v, t: 0.0, rest: false, bounces: 0, how: "",
    };
    let mut guard = 0;
    while !step(tr, &mut st) && guard < 4000 { guard += 1; }
    Flight { det: st.p, t: st.t, how: if st.how.is_empty() { "none" } else { st.how }, nb: st.bounces }
}

pub fn dbg_state(type_idx: u8, p: [f64; 3], v: [f64; 3]) -> St {
    St { smoke: type_idx == 0, molly: type_idx == 3, fuse: type_idx == 1 || type_idx == 2, p, v, t: 0.0, rest: false, bounces: 0, how: "" }
}