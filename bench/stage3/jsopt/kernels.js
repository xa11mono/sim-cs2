'use strict';
// Этап 3 — «оптимизированный JS»: те же алгоритмы, что у движка (035_map3d, 385_nades_flight),
// но на плоских типизированных массивах, без объектов на луч и без замыканий в горячем цикле.
// Числа — те же (f64), порядок операций сохранён. Отличие от движка: Math.hypot заменён на sqrt
// (нужно для совпадения с Rust до последнего разряда), это отмечено в отчёте.
// Все реализации (JS-opt, Rust native, Rust wasm) читают один bundle.bin.

const fs = require('fs');
const path = require('path');

const M3_SKIN = 0.25;
const NADE = {
  TICK: 64, GRAV: 320, SPEED: 675, STR_MIN: 0.3, PVEL: 1.25, JUMP_V: 301.993, JUMP_Z: 272,
  AIR_VZ: 60, EYE: 64.06, EYE_DUCK: 46.04, SRC_DZ: 12, SRC_FWD: 22, SRC_BACK: 6, PITCH_LIFT: 10,
  ELAST: 0.45, STOP_V: 30, FLOOR_NZ: 0.7, FUSE_FLASH: 1.627, FUSE_HE: 1.627, MOLLY_NZ: 0.866,
  MOLLY_MAX: 2.0, R: 2, PUSH: 0.05, MAXT: 25
};
const D2R = Math.PI / 180;
const TYPE = ['smoke', 'flash', 'he', 'molly'];

function readBundle(dir) {
  const buf = fs.readFileSync(path.join(dir, 'bundle.bin'));
  if (buf.toString('ascii', 0, 4) !== 'BND3') throw new Error('bad bundle');
  let o = 4;
  const n = buf.readUInt32LE(o); o += 4;
  const sec = {};
  const meta = [];
  for (let i = 0; i < n; i++) {
    const nl = buf.readUInt32LE(o); o += 4;
    const name = buf.toString('ascii', o, o + nl); o += nl;
    const len = Number(buf.readBigUInt64LE(o)); o += 8;
    meta.push({ name, len });
  }
  let off = o;
  meta.forEach((m) => { sec[m.name] = buf.subarray(off, off + m.len); off += m.len; });
  const f32 = (b) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const f64 = (b) => new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const u32 = (b) => new Uint32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const i16 = (b) => new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  const geo = f64(sec.geo);
  const M = {
    W: geo[0], cell: geo[1], unit: geo[2], X0: geo[3], Y0: geo[4], nFill: geo[5], nMats: geo[6],
    tri: f32(sec.tri), triz: f32(sec.triz), triflag: sec.triflag, trimat: sec.trimat,
    hullp: f32(sec.hullp), hulloff: u32(sec.hulloff), hullbox: i16(sec.hullbox), hullflag: sec.hullflag, hullmat: sec.hullmat,
    st: u32(sec.sight_st), lo: i16(sec.sight_lo), hi: i16(sec.sight_hi),
    fillof: u32(sec.fillof), fillpl: f64(sec.fillpl), fillbox: f64(sec.fillbox),
    sightRays: f64(sec.sightrays), nadeRays: f64(sec.naderays),
    navZones: f32(sec.navzones), navEdges: f32(sec.navedges), navPairs: u32(sec.navpairs),
    throwRec: f64(sec.throwrec), throwType: sec.throwtype
  };
  M.nt = M.triflag.length;
  M.nh = M.hullflag.length;
  M.B = 4;
  M.BN = Math.ceil(M.W / M.B);
  M.bSeen = new Uint32Array(M.BN * M.BN);
  M.bStamp = 0;
  return M;
}

// ---- корзины 4x4 клеток (как m3Load): списки в порядке возрастания номера ----
function initBuckets(M) {
  const B = M.B, BN = M.BN, tri = M.tri;
  const cellOf = (x, y) => [(x - M.X0) / M.unit, (M.Y0 - y) / M.unit];
  const counts = new Uint32Array(BN * BN + 1);
  const putRange = (x0, y0, x1, y1, cb) => {
    const a0 = cellOf(x0, y1), a1 = cellOf(x1, y0);
    const i0 = Math.max(0, Math.floor(a0[0] / B)), i1 = Math.min(BN - 1, Math.floor(a1[0] / B));
    const j0 = Math.max(0, Math.floor(a0[1] / B)), j1 = Math.min(BN - 1, Math.floor(a1[1] / B));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cb(j * BN + i);
  };
  for (let k = 0; k < M.nt; k++) {
    const o = k * 9;
    const x0 = Math.min(tri[o], tri[o + 3], tri[o + 6]), x1 = Math.max(tri[o], tri[o + 3], tri[o + 6]);
    const y0 = Math.min(tri[o + 1], tri[o + 4], tri[o + 7]), y1 = Math.max(tri[o + 1], tri[o + 4], tri[o + 7]);
    putRange(x0, y0, x1, y1, (b) => counts[b]++);
  }
  const tOff = new Uint32Array(BN * BN + 1);
  for (let b = 0; b < BN * BN; b++) tOff[b + 1] = tOff[b] + counts[b];
  const tIdx = new Uint32Array(tOff[BN * BN]);
  const fillPos = tOff.slice(0, BN * BN);
  for (let k = 0; k < M.nt; k++) {
    const o = k * 9;
    const x0 = Math.min(tri[o], tri[o + 3], tri[o + 6]), x1 = Math.max(tri[o], tri[o + 3], tri[o + 6]);
    const y0 = Math.min(tri[o + 1], tri[o + 4], tri[o + 7]), y1 = Math.max(tri[o + 1], tri[o + 4], tri[o + 7]);
    putRange(x0, y0, x1, y1, (b) => { tIdx[fillPos[b]++] = k; });
  }
  const hb = M.hullbox;
  const hcounts = new Uint32Array(BN * BN + 1);
  for (let h = 0; h < M.nh; h++) putRange(hb[h * 6], hb[h * 6 + 1], hb[h * 6 + 3], hb[h * 6 + 4], (b) => hcounts[b]++);
  const hOff = new Uint32Array(BN * BN + 1);
  for (let b = 0; b < BN * BN; b++) hOff[b + 1] = hOff[b] + hcounts[b];
  const hIdx = new Uint32Array(hOff[BN * BN]);
  const hFill = hOff.slice(0, BN * BN);
  for (let h = 0; h < M.nh; h++) putRange(hb[h * 6], hb[h * 6 + 1], hb[h * 6 + 3], hb[h * 6 + 4], (b) => { hIdx[hFill[b]++] = h; });
  M.tOff = tOff; M.tIdx = tIdx; M.hOff = hOff; M.hIdx = hIdx;
  // XY-охват треугольника — как M.nTriXY (для nadeTrace)
  const XY = new Float32Array(M.nt * 4);
  for (let k = 0; k < M.nt; k++) {
    const o = k * 9;
    XY[k * 4] = Math.min(tri[o], tri[o + 3], tri[o + 6]); XY[k * 4 + 1] = Math.max(tri[o], tri[o + 3], tri[o + 6]);
    XY[k * 4 + 2] = Math.min(tri[o + 1], tri[o + 4], tri[o + 7]); XY[k * 4 + 3] = Math.max(tri[o + 1], tri[o + 4], tri[o + 7]);
  }
  M.nTriXY = XY;
}

// ---- m3SegTri (Мёллер — Трумбор), как 035_map3d.js:179 ----
function segTri(M, k, ax, ay, az, dx, dy, dz) {
  const T = M.tri, o = k * 9;
  const e1x = T[o + 3] - T[o], e1y = T[o + 4] - T[o + 1], e1z = T[o + 5] - T[o + 2];
  const e2x = T[o + 6] - T[o], e2y = T[o + 7] - T[o + 1], e2z = T[o + 8] - T[o + 2];
  const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
  const det = e1x * px + e1y * py + e1z * pz;
  if (det > -1e-9 && det < 1e-9) return -1;
  const inv = 1 / det, sx = ax - T[o], sy = ay - T[o + 1], sz = az - T[o + 2];
  const u = (sx * px + sy * py + sz * pz) * inv;
  if (u < 0 || u > 1) return -1;
  const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x;
  const v = (dx * qx + dy * qy + dz * qz) * inv;
  if (v < 0 || u + v > 1) return -1;
  const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
  return (t >= 0 && t <= 1) ? t : -1;
}

function segHull(M, h, ax, ay, az, dx, dy, dz) {
  const P = M.hullp;
  let t0 = 0, t1 = 1;
  for (let q = M.hulloff[h]; q < M.hulloff[h + 1]; q++) {
    const nx = P[q * 4], ny = P[q * 4 + 1], nz = P[q * 4 + 2], d = P[q * 4 + 3];
    const s = nx * ax + ny * ay + nz * az - d, v = nx * dx + ny * dy + nz * dz;
    if (v === 0) { if (s > 0) return -1; continue; }
    const t = -s / v;
    if (v < 0) { if (t > t0) t0 = t; } else if (t < t1) t1 = t;
    if (t0 > t1) return -1;
  }
  return t0;
}

// ---- m3Cast: sight, «есть ли преграда» (first=false) -> 0/1 ----
function castSight(M, ax, ay, az, bx, by, bz) {
  const st = M.st, LO = M.lo, HI = M.hi, W = M.W;
  const cx = ax / M.cell, cy = ay / M.cell, ex = bx / M.cell, ey = by / M.cell;
  const k2 = M.unit / M.cell;
  const wax = M.X0 + ax * k2, way = M.Y0 - ay * k2, wdx = (bx - ax) * k2, wdy = -(by - ay) * k2, wdz = bz - az;
  const dx = ex - cx, dy = ey - cy, dz = bz - az;
  let i = Math.floor(cx), j = Math.floor(cy);
  const ei = Math.floor(ex), ej = Math.floor(ey);
  const sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(1 / dx) : Infinity, tdy = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  let tmx = dx !== 0 ? ((dx > 0 ? i + 1 - cx : cx - i) * tdx) : Infinity;
  let tmy = dy !== 0 ? ((dy > 0 ? j + 1 - cy : cy - j) * tdy) : Infinity;
  let t0 = 0;
  let stamp = ++M.bStamp;
  const rzl = Math.min(az, bz) - 0.5, rzh = Math.max(az, bz) + 0.5;
  if (stamp > 4e9) { M.bSeen.fill(0); M.bStamp = 1; stamp = 1; }
  const seen = M.bSeen, BN = M.BN, B = M.B, tOff = M.tOff, tIdx = M.tIdx, hOff = M.hOff, hIdx = M.hIdx;
  for (let guard = 0; guard < 4 * W; guard++) {
    const t1 = Math.min(tmx, tmy, 1);
    if (i >= 0 && j >= 0 && i < W && j < W) {
      const za = az + dz * t0, zb = az + dz * t1;
      const zl = za < zb ? za : zb, zh = za < zb ? zb : za;
      const c = j * W + i;
      for (let q = st[c]; q < st[c + 1]; q++) {
        if (LO[q] > zh || HI[q] < zl) continue;
        const b = ((j / B) | 0) * BN + ((i / B) | 0);
        if (seen[b] === stamp) break;
        seen[b] = stamp;
        for (let n = tOff[b]; n < tOff[b + 1]; n++) {
          const k = tIdx[n];
          if (!(M.triflag[k] & 1) || M.triz[k * 2] > rzh || M.triz[k * 2 + 1] < rzl) continue;
          if (segTri(M, k, wax, way, az, wdx, wdy, wdz) >= 0) return 1;
        }
        for (let n = hOff[b]; n < hOff[b + 1]; n++) {
          const h = hIdx[n];
          if (!(M.hullflag[h] & 1)) continue;
          if (segHull(M, h, wax, way, az, wdx, wdy, wdz) >= 0) return 1;
        }
        break;
      }
    }
    if ((i === ei && j === ej) || t1 >= 1) break;
    if (tmx < tmy) { t0 = tmx; tmx += tdx; i += sx; } else { t0 = tmy; tmy += tdy; j += sy; }
  }
  const nF = M.fillof.length - 1;
  if (nF) {
    const FB = M.fillbox, FP = M.fillpl, FO = M.fillof;
    const mnx = Math.min(wax, wax + wdx), mxx = Math.max(wax, wax + wdx);
    const mny = Math.min(way, way + wdy), mxy = Math.max(way, way + wdy);
    for (let f = 0; f < nF; f++) {
      const bx0 = FB[f * 6], by0 = FB[f * 6 + 1], bz0 = FB[f * 6 + 2], bx1 = FB[f * 6 + 3], by1 = FB[f * 6 + 4], bz1 = FB[f * 6 + 5];
      if (mxx < bx0 || mnx > bx1 || mxy < by0 || mny > by1 || rzh < bz0 || rzl > bz1) continue;
      let t0f = 0, t1f = 1, hit = true;
      for (let q = FO[f]; q < FO[f + 1]; q += 4) {
        const nx = FP[q], ny = FP[q + 1], nz = FP[q + 2], d = FP[q + 3];
        const s = nx * wax + ny * way + nz * az - d, v = nx * wdx + ny * wdy + nz * wdz;
        if (v === 0) { if (s > 0) { hit = false; break; } continue; }
        const t = -s / v;
        if (v < 0) { if (t > t0f) t0f = t; } else if (t < t1f) t1f = t;
        if (t0f > t1f) { hit = false; break; }
      }
      if (hit) return 1;
    }
  }
  return 0;
}

// ---- m3TriPlanes / m3BoxPlanes для nadeTrace ----
function triPlanes(M, k, cache) {
  if (cache.has(k)) return cache.get(k);
  const T = M.tri, o = k * 9;
  const px = T[o], py = T[o + 1], pz = T[o + 2], qx = T[o + 3], qy = T[o + 4], qz = T[o + 5], wx = T[o + 6], wy = T[o + 7], wz = T[o + 8];
  const e1x = qx - px, e1y = qy - py, e1z = qz - pz, e2x = wx - px, e2y = wy - py, e2z = wz - pz;
  let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
  const L = Math.sqrt(nx * nx + ny * ny + nz * nz);
  if (L < 1e-6) { cache.set(k, null); return null; }
  nx /= L; ny /= L; nz /= L;
  const d = nx * px + ny * py + nz * pz;
  const pl = [nx, ny, nz, d, -nx, -ny, -nz, -d];
  const V = [px, py, pz, qx, qy, qz, wx, wy, wz];
  for (let a = 0; a < 3; a++) {
    const b = (a + 1) % 3, c = (a + 2) % 3;
    const ex = V[b * 3] - V[a * 3], ey = V[b * 3 + 1] - V[a * 3 + 1], ez = V[b * 3 + 2] - V[a * 3 + 2];
    let mx = ey * nz - ez * ny, my = ez * nx - ex * nz, mz = ex * ny - ey * nx;
    const ml = Math.sqrt(mx * mx + my * my + mz * mz);
    if (ml < 1e-9) { cache.set(k, null); return null; }
    mx /= ml; my /= ml; mz /= ml;
    if (mx * (V[c * 3] - V[a * 3]) + my * (V[c * 3 + 1] - V[a * 3 + 1]) + mz * (V[c * 3 + 2] - V[a * 3 + 2]) > 0) { mx = -mx; my = -my; mz = -mz; }
    pl.push(mx, my, mz, mx * V[a * 3] + my * V[a * 3 + 1] + mz * V[a * 3 + 2]);
  }
  bevelPush(pl, Math.min(px, qx, wx), Math.min(py, qy, wy), Math.min(pz, qz, wz), Math.max(px, qx, wx), Math.max(py, qy, wy), Math.max(pz, qz, wz));
  cache.set(k, pl);
  return pl;
}
function bevelPush(pl, x0, y0, z0, x1, y1, z1) {
  pl.push(1, 0, 0, x1, -1, 0, 0, -x0, 0, 1, 0, y1, 0, -1, 0, -y0, 0, 0, 1, z1, 0, 0, -1, -z0);
}
function boxPlanes(pl, ax, ay, az, dx, dy, dz, r) {
  let t0 = -Infinity, t1 = Infinity, e = -1, sE = 0;
  for (let q = 0; q < pl.length; q += 4) {
    const nx = pl[q], ny = pl[q + 1], nz = pl[q + 2], d = pl[q + 3] + r * (Math.abs(nx) + Math.abs(ny) + Math.abs(nz));
    const s = nx * ax + ny * ay + nz * az - d, v = nx * dx + ny * dy + nz * dz;
    if (v === 0) { if (s > 0) return null; continue; }
    const t = -s / v;
    if (v < 0) { if (t > t0) { t0 = t; e = q; sE = s; } } else if (t < t1) t1 = t;
    if (t0 > t1) return null;
  }
  if (e < 0 || t0 > 1 || t1 < 0) return null;
  if (t0 < 0) { if (sE < -M3_SKIN) return null; t0 = 0; }
  return [t0, pl[e], pl[e + 1], pl[e + 2]];
}

function initNade(M) {
  M.nTriSeen = new Uint32Array(M.nt);
  M.nHullSeen = new Uint32Array(M.nh);
  M.nStamp = 0;
  M.plTri = new Map();
  M.plHull = new Array(M.nh).fill(null);
  M.plFill = new Array(M.fillof.length - 1).fill(null);
}

// ---- m3NadeTrace: ход кубика +-r, первое касание ----
function nadeTrace(M, ax, ay, az, bx, by, bz, r) {
  const stamp = ++M.nStamp;
  if (stamp > 4e9) { M.nTriSeen.fill(0); M.nHullSeen.fill(0); M.nStamp = 1; }
  const x0 = Math.min(ax, bx) - r, x1 = Math.max(ax, bx) + r, y0 = Math.min(ay, by) - r, y1 = Math.max(ay, by) + r;
  const z0 = Math.min(az, bz) - r, z1 = Math.max(az, bz) + r;
  const BU = M.unit * M.B, BN = M.BN;
  const i0 = Math.max(0, Math.floor((x0 - M.X0) / BU)), i1 = Math.min(BN - 1, Math.floor((x1 - M.X0) / BU));
  const j0 = Math.max(0, Math.floor((M.Y0 - y1) / BU)), j1 = Math.min(BN - 1, Math.floor((M.Y0 - y0) / BU));
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  let best = null;
  const XY = M.nTriXY, seenT = M.nTriSeen, seenH = M.nHullSeen;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const b = j * BN + i;
    for (let n = M.tOff[b]; n < M.tOff[b + 1]; n++) {
      const k = M.tIdx[n];
      if (seenT[k] === stamp) continue;
      seenT[k] = stamp;
      if (!(M.triflag[k] & 2) || M.triz[k * 2] > z1 || M.triz[k * 2 + 1] < z0) continue;
      const k4 = k * 4;
      if (XY[k4] > x1 || XY[k4 + 1] < x0 || XY[k4 + 2] > y1 || XY[k4 + 3] < y0) continue;
      const tp = triPlanes(M, k, M.plTri);
      const h = tp ? boxPlanes(tp, ax, ay, az, dx, dy, dz, r) : null;
      if (h && (!best || h[0] < best.f)) best = { f: h[0], nx: h[1], ny: h[2], nz: h[3], mat: M.trimat[k], prim: 0 };
    }
    for (let n = M.hOff[b]; n < M.hOff[b + 1]; n++) {
      const hh = M.hIdx[n];
      if (seenH[hh] === stamp) continue;
      seenH[hh] = stamp;
      if (!(M.hullflag[hh] & 2)) continue;
      const q6 = hh * 6;
      if (M.hullbox[q6] > x1 || M.hullbox[q6 + 3] < x0 || M.hullbox[q6 + 1] > y1 || M.hullbox[q6 + 4] < y0 || M.hullbox[q6 + 2] > z1 || M.hullbox[q6 + 5] < z0) continue;
      let pl = M.plHull[hh];
      if (!pl) {
        pl = [];
        for (let q = M.hulloff[hh]; q < M.hulloff[hh + 1]; q++) pl.push(M.hullp[q * 4], M.hullp[q * 4 + 1], M.hullp[q * 4 + 2], M.hullp[q * 4 + 3]);
        bevelPush(pl, M.hullbox[q6], M.hullbox[q6 + 1], M.hullbox[q6 + 2], M.hullbox[q6 + 3], M.hullbox[q6 + 4], M.hullbox[q6 + 5]);
        M.plHull[hh] = pl;
      }
      const h2 = boxPlanes(pl, ax, ay, az, dx, dy, dz, r);
      if (h2 && (!best || h2[0] < best.f)) best = { f: h2[0], nx: h2[1], ny: h2[2], nz: h2[3], mat: M.hullmat[hh], prim: 1 };
    }
  }
  const nF = M.fillof.length - 1;
  for (let fi = 0; fi < nF; fi++) {
    const bx0 = M.fillbox[fi * 6], by0 = M.fillbox[fi * 6 + 1], bz0 = M.fillbox[fi * 6 + 2];
    const bx1 = M.fillbox[fi * 6 + 3], by1 = M.fillbox[fi * 6 + 4], bz1 = M.fillbox[fi * 6 + 5];
    if (bx0 > x1 || bx1 < x0 || by0 > y1 || by1 < y0 || bz0 > z1 || bz1 < z0) continue;
    let pf = M.plFill[fi];
    if (!pf) {
      pf = [];
      for (let q = M.fillof[fi]; q < M.fillof[fi + 1]; q++) pf.push(M.fillpl[q * 4], M.fillpl[q * 4 + 1], M.fillpl[q * 4 + 2], M.fillpl[q * 4 + 3]);
      bevelPush(pf, bx0, by0, bz0, bx1, by1, bz1);
      M.plFill[fi] = pf;
    }
    const h3 = boxPlanes(pf, ax, ay, az, dx, dy, dz, r);
    if (h3 && (!best || h3[0] < best.f)) best = { f: h3[0], nx: h3[1], ny: h3[2], nz: h3[3], mat: 0, prim: 2 };
  }
  return best;
}

// ---- полёт гранаты: nadeLaunch + nadeStep (385_nades_flight.js) ----
const TRACE_LOG = [];
const traceM = (M, A, B, r) => {
  const h = nadeTrace(M, A[0], A[1], A[2], B[0], B[1], B[2], r || 0);
  if (globalThis.__TRACE_LOG__) TRACE_LOG.push([A[0], A[1], A[2], B[0], B[1], B[2], r || 0, h ? h.f : -1, h ? h.nx : 0, h ? h.ny : 0, h ? h.nz : 0, h ? h.prim : -1]);
  return h ? { f: h.f, n: [h.nx, h.ny, h.nz], sky: false } : null;
};

function nadeLaunch(o) {
  const s = Math.max(0, Math.min(1, o.strength));
  let pit = o.pitch;
  if (pit > 90) pit -= 360; else if (pit < -90) pit += 360;
  pit -= (90 - Math.abs(pit)) * NADE.PITCH_LIFT / 90;
  const cp = Math.cos(pit * D2R), yw = o.yaw * D2R;
  const f = [cp * Math.cos(yw), cp * Math.sin(yw), -Math.sin(pit * D2R)];
  const eye = [o.pos[0], o.pos[1], o.pos[2] + (o.duck ? NADE.EYE_DUCK : NADE.EYE) + NADE.SRC_DZ * (s - 1)];
  const end = [eye[0] + f[0] * NADE.SRC_FWD, eye[1] + f[1] * NADE.SRC_FWD, eye[2] + f[2] * NADE.SRC_FWD];
  const h = o.trace ? o.trace(eye, end, NADE.R) : null;
  let k = h ? NADE.SRC_FWD * h.f : NADE.SRC_FWD;
  k -= NADE.SRC_BACK;
  const p = [eye[0] + f[0] * k, eye[1] + f[1] * k, eye[2] + f[2] * k];
  const sp = NADE.SPEED * (NADE.STR_MIN + (1 - NADE.STR_MIN) * s);
  const pv = o.vel || [0, 0, 0];
  const vzp = o.jump ? NADE.JUMP_V : pv[2] > NADE.AIR_VZ ? NADE.JUMP_Z : 0;
  return { p, v: [f[0] * sp + pv[0] * NADE.PVEL, f[1] * sp + pv[1] * NADE.PVEL, f[2] * sp + vzp] };
}

function nadeStep(st, trace) {
  const dt = 1 / NADE.TICK;
  const fuse = (st.type === 'flash' || st.type === 'he') ? NADE.FUSE_FLASH : undefined;
  let p = st.p;
  const v = st.v;
  if (fuse !== undefined && st.t >= fuse - 1e-9) return (st.how = 'fuse');
  if (st.molly && st.t >= NADE.MOLLY_MAX - 1e-9) {
    const hd = trace(p, [p[0], p[1], p[2] - 2000], NADE.R);
    if (hd) p = [p[0], p[1], p[2] - 2000 * hd.f];
    st.p = p;
    return (st.how = 'air');
  }
  if (st.type === 'smoke' && st.rest) return (st.how = 'stop');
  if (st.rest) { st.t += dt; return st.t >= NADE.MAXT ? (st.how = 'maxt') : null; }
  const vz1 = v[2] - NADE.GRAV * dt;
  let mv = [v[0] * dt, v[1] * dt, (v[2] + vz1) / 2 * dt];
  v[2] = vz1;
  let frac = 1, guard = 0;
  while (frac > 1e-6 && guard++ < 4) {
    const B = [p[0] + mv[0] * frac, p[1] + mv[1] * frac, p[2] + mv[2] * frac];
    const h = trace(p, B, NADE.R);
    if (!h) { p = B; break; }
    const f = Math.max(0, h.f);
    p = [p[0] + (B[0] - p[0]) * f + h.n[0] * NADE.PUSH, p[1] + (B[1] - p[1]) * f + h.n[1] * NADE.PUSH, p[2] + (B[2] - p[2]) * f + h.n[2] * NADE.PUSH];
    const floor = h.n[2] > NADE.FLOOR_NZ;
    st.bounces.push(1);
    if (st.molly && !h.sky && h.n[2] >= NADE.MOLLY_NZ) { st.p = p; st.v = v; st.t += dt * (1 - frac + frac * f); return (st.how = 'floor'); }
    const dn = v[0] * h.n[0] + v[1] * h.n[1] + v[2] * h.n[2];
    v[0] = (v[0] - 2 * dn * h.n[0]) * NADE.ELAST;
    v[1] = (v[1] - 2 * dn * h.n[1]) * NADE.ELAST;
    v[2] = (v[2] - 2 * dn * h.n[2]) * NADE.ELAST;
    const sp2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
    if (sp2 < NADE.STOP_V * NADE.STOP_V) {
      v[0] = 0; v[1] = 0; v[2] = 0;
      if (floor) { st.rest = true; break; }
    }
    if (!floor) break;
    frac = frac * (1 - f);
    mv = [v[0] * dt, v[1] * dt, v[2] * dt];
  }
  st.p = p;
  st.v = v;
  st.t += dt;
  if (p[2] < -20000) return (st.how = 'lost');
  if (st.t >= NADE.MAXT) return (st.how = 'maxt');
  return null;
}

// rec: [x,y,z, yaw, pitch, strength, duck, velx, vely, velz, jump]; typeIdx — код типа
function throwFlight(M, rec, typeIdx) {
  const type = TYPE[typeIdx];
  const trace = (A, B, r) => traceM(M, A, B, r);
  const L = nadeLaunch({ pos: [rec[0], rec[1], rec[2]], yaw: rec[3], pitch: rec[4], strength: rec[5], duck: rec[6] === 1,
    vel: [rec[7], rec[8], rec[9]], jump: rec[10] === 1, trace });
  const st = { type, molly: type === 'molly', p: L.p.slice(), v: L.v.slice(), t: 0, rest: false, bounces: [], how: null };
  let guard = 0;
  while (!nadeStep(st, trace) && guard++ < 4000) ;
  return { det: st.p, t: st.t, how: st.how, nb: st.bounces.length };
}

// ---- Дейкстра по графу навмеша (relax из 050:436-461), без знания/огня ----
function heapPush(hd, hi, id, d) {
  let i = hd.length; hd.push(d); hi.push(id);
  while (i > 0) {
    const p = (i - 1) >> 1;
    if (!(hd[i] < hd[p])) break;
    const td = hd[p]; hd[p] = hd[i]; hd[i] = td;
    const ti = hi[p]; hi[p] = hi[i]; hi[i] = ti;
    i = p;
  }
}
function heapPop(hd, hi) {
  const n = hd.length; if (!n) return -1;
  const topId = hi[0];
  const lastD = hd.pop(), lastI = hi.pop();
  if (hd.length) {
    hd[0] = lastD; hi[0] = lastI;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = 2 * i + 2; let s = i;
      if (l < hd.length && hd[l] < hd[s]) s = l;
      if (r < hd.length && hd[r] < hd[s]) s = r;
      if (s === i) break;
      const td = hd[s]; hd[s] = hd[i]; hd[i] = td;
      const ti = hi[s]; hi[s] = hi[i]; hi[i] = ti;
      i = s;
    }
  }
  return topId;
}

function initNav(M) {
  const ne = M.navEdges.length / 5, nz = M.navZones.length / 3;
  const deg = new Uint32Array(nz + 1);
  for (let e = 0; e < ne; e++) { deg[M.navEdges[e * 5] | 0]++; deg[M.navEdges[e * 5 + 1] | 0]++; }
  const off = new Uint32Array(nz + 1);
  for (let i = 0; i < nz; i++) off[i + 1] = off[i] + deg[i];
  const to = new Uint32Array(off[nz]), mx = new Float32Array(off[nz]), my = new Float32Array(off[nz]);
  const pos = off.slice(0, nz);
  for (let e = 0; e < ne; e++) {
    const a = M.navEdges[e * 5] | 0, b = M.navEdges[e * 5 + 1] | 0, ex = M.navEdges[e * 5 + 2], ey = M.navEdges[e * 5 + 3];
    let p = pos[a]++; to[p] = b; mx[p] = ex; my[p] = ey;
    p = pos[b]++; to[p] = a; mx[p] = ex; my[p] = ey;
  }
  M.nvOff = off; M.nvTo = to; M.nvMx = mx; M.nvMy = my;
}

function navRoute(M, from, to) {
  const nz = M.navZones.length / 3, off = M.nvOff, toA = M.nvTo, mxA = M.nvMx, myA = M.nvMy, Z = M.navZones;
  const dist = new Float64Array(nz).fill(Infinity);
  const prev = new Int32Array(nz).fill(-1);
  const entryX = new Float64Array(nz), entryY = new Float64Array(nz);
  const visited = new Uint8Array(nz);
  const hd = [], hi = [];
  dist[from] = 0; entryX[from] = Z[from * 3]; entryY[from] = Z[from * 3 + 1];
  heapPush(hd, hi, from, 0);
  while (hd.length) {
    const u = heapPop(hd, hi);
    if (u < 0 || visited[u]) continue;
    visited[u] = 1;
    if (u === to) break;
    const fx = entryX[u], fy = entryY[u];
    for (let q = off[u]; q < off[u + 1]; q++) {
      const v = toA[q];
      if (visited[v]) continue;
      const dx = mxA[q] - fx, dy = myA[q] - fy;
      const w = Math.sqrt(dx * dx + dy * dy);
      const alt = dist[u] + w;
      if (alt < dist[v]) { dist[v] = alt; prev[v] = u; entryX[v] = mxA[q]; entryY[v] = myA[q]; heapPush(hd, hi, v, alt); }
    }
  }
  return { d: dist[to], prev };
}

function runNav(M) {
  const np = M.navPairs.length / 2;
  const out = new Float64Array(np);
  for (let i = 0; i < np; i++) {
    const a = M.navPairs[i * 2], b = M.navPairs[i * 2 + 1];
    const r = navRoute(M, a, b);
    out[i] = isFinite(r.d) ? r.d : -1;
  }
  return { out };
}

// ---- контрольная сумма результатов (одинакова во всех реализациях) ----
function fnv1a(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) { h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0; }
  return h >>> 0;
}
function q6(v) { return Math.floor(v * 1e4 + 0.5); }   // 1e-4: точность совпадения JS/Rust (см. README)
function q5(v) { return Math.floor(v * 1e4 + 0.5); }

module.exports = {
  readBundle, initBuckets, initNade, initNav, castSight, nadeTrace, throwFlight, navRoute, runNav,
  nadeLaunch, nadeStep, traceM, TRACE_LOG, fnv1a, q6, q5, NADE, TYPE
};
