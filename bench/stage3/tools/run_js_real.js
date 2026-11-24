#!/usr/bin/env node
// Этап 3 — базовый замер РЕАЛЬНОГО кода движка (без переписывания): 035_map3d (лучи взгляда и ход
// кубика гранаты) и 385_nades_flight (полёт). Карта читается из data/maps/<карта>/map3d.json тем же
// путём, что в игре (m3Load + zInflate). Пакеты лучей/бросков — из bundle.bin (общие для всех реализаций).
// Запуск: node bench/stage3/tools/run_js_real.js <карта> [повторов]
'use strict';
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');

const ROOT = path.resolve(__dirname, '../../..');
const MAP = (process.argv[2] || 'ancient').toLowerCase();
const REP = parseInt(process.argv[3] || '5', 10);
const DATA = path.resolve(__dirname, '../data', MAP);
const OUT = path.resolve(__dirname, '../results');
fs.mkdirSync(OUT, { recursive: true });

const M3LIB = require(path.join(ROOT, 'src/game/035_map3d.js'));
const NADE = require(path.join(ROOT, 'src/game/385_nades_flight.js'));
const K = require('../jsopt/kernels.js');

// --- пакеты (те же, что у остальных реализаций) ---
const S = K.readBundle(DATA);

// --- геометрия карты путём игры ---
const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', MAP, 'map3d.json'), 'utf8'));
const tLoad = performance.now();
const M = M3LIB.m3Load(J, M3LIB.zInflate);
// m3SolidFill (как m3() в 035): сплошные укрытия по MAP.sightSolid
const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', MAP, 'map.json'), 'utf8'));
M.fill = [];
(function fill() {
  const ids = mj.sightSolid;
  if (!ids) return;
  const cov = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', MAP, 'cover.json'), 'utf8'));
  const k2 = M.unit / M.cell, P = M.hullP, hb = M.hullBox, out = [];
  const pin = (x, y, poly) => { let c = false; for (let i = 0, n = poly.length, j = n - 1; i < n; j = i++) { const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y; if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c; } return c; };
  (cov.items || []).forEach((it) => {
    if (!ids[it.id] || !it.poly) return;
    const poly = it.poly.map((p) => ({ x: M.X0 + p[0] * k2, y: M.Y0 - p[1] * k2 }));
    const G = {};
    for (let h = 0; h < M.hullFlag.length; h++) {
      if (!(M.hullFlag[h] & 1)) continue;
      const cx = (hb[h * 6] + hb[h * 6 + 3]) / 2, cy = (hb[h * 6 + 1] + hb[h * 6 + 4]) / 2;
      if (!pin(cx, cy, poly)) continue;
      const side = [];
      for (let q = M.hullOff[h]; q < M.hullOff[h + 1]; q++) if (Math.abs(P[q * 4 + 2]) < 0.1) side.push([P[q * 4], P[q * 4 + 1], P[q * 4 + 2], P[q * 4 + 3]]);
      if (side.length < 3) continue;
      const key = side.map((s) => Math.round(s[0] * 50) + ',' + Math.round(s[1] * 50) + ',' + Math.round(s[3] / 2)).sort().join(';');
      const g = G[key] || (G[key] = { side, z0: Infinity, z1: -Infinity, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: 0 });
      g.n++; g.z0 = Math.min(g.z0, hb[h * 6 + 2]); g.z1 = Math.max(g.z1, hb[h * 6 + 5]);
      g.x0 = Math.min(g.x0, hb[h * 6]); g.y0 = Math.min(g.y0, hb[h * 6 + 1]); g.x1 = Math.max(g.x1, hb[h * 6 + 3]); g.y1 = Math.max(g.y1, hb[h * 6 + 4]);
    }
    for (const k in G) { const g = G[k]; if (g.n < 2) continue; out.push({ p: g.side.concat([[0, 0, 1, g.z1], [0, 0, -1, -g.z0]]), box: [g.x0, g.y0, g.z0, g.x1, g.y1, g.z1] }); }
  });
  M.fill = out;
})();
const loadGameMs = performance.now() - tLoad;

const trace = (A, B, r) => M3LIB.m3NadeTrace(M, A, B, r || 0);

// --- контрольные суммы (та же схема, что у остальных): считаются один раз ---
function sums() {
  const out = {};
  const R1 = S.sightRays, n1 = R1.length / 6;
  const b1 = new Int32Array(n1);
  for (let i = 0; i < n1; i++) { const o = i * 6; b1[i] = M3LIB.m3Line(M, R1[o], R1[o + 1], R1[o + 2], R1[o + 3], R1[o + 4], R1[o + 5], 'sight') ? 0 : 1; }
  out.sight = { n: n1, sum: K.fnv1a(new Uint8Array(b1.buffer)), hits: b1.reduce((a, b) => a + b, 0) };
  const R2 = S.nadeRays, n2 = R2.length / 7;
  const b2 = new Int32Array(n2 * 6);
  for (let i = 0; i < n2; i++) {
    const o = i * 7;
    const h = M3LIB.m3NadeTrace(M, [R2[o], R2[o + 1], R2[o + 2]], [R2[o + 3], R2[o + 4], R2[o + 5]], R2[o + 6]);
    if (h) { b2[i * 6] = K.q6(h.f); b2[i * 6 + 1] = K.q5(h.n[0]); b2[i * 6 + 2] = K.q5(h.n[1]); b2[i * 6 + 3] = K.q5(h.n[2]); b2[i * 6 + 4] = Math.max(0, M.mats.indexOf(h.mat)); b2[i * 6 + 5] = (h.prim === 'tri' ? 1 : h.prim === 'hull' ? 2 : 3); }
    else b2[i * 6 + 5] = -1;
  }
  out.nadeTrace = { n: n2, sum: K.fnv1a(new Uint8Array(b2.buffer)) };
  const n3 = S.throwRec.length / 11;
  const b3 = new Int32Array(n3 * 6);
  const dets = [];
  for (let i = 0; i < n3; i++) {
    const rec = S.throwRec.subarray(i * 11, i * 11 + 11);
    const type = K.TYPE[S.throwType[i / 11]];
    const L = NADE.nadeLaunch({ type, pos: [rec[0], rec[1], rec[2]], yaw: rec[3], pitch: rec[4], strength: rec[5], duck: rec[6] === 1, vel: [rec[7], rec[8], rec[9]], jump: rec[10] === 1, spawn: 0 }, trace);
    const fly = NADE.nadeFly(type, L.p, L.v, trace);
    b3[i * 6] = K.q6(fly.det[0]); b3[i * 6 + 1] = K.q6(fly.det[1]); b3[i * 6 + 2] = K.q6(fly.det[2]);
    b3[i * 6 + 3] = K.q6(fly.t); b3[i * 6 + 4] = fly.bounces.length; b3[i * 6 + 5] = fly.how ? fly.how.charCodeAt(0) : 0;
    dets.push(fly.det.map((v) => +v.toFixed(6)));
  }
  out.throwFlight = { n: n3, sum: K.fnv1a(new Uint8Array(b3.buffer)), dets };
  return out;
}

function timeIt(fn, rep) {
  fn();
  const ts = [];
  for (let i = 0; i < rep; i++) { const t0 = performance.now(); fn(); ts.push(performance.now() - t0); }
  ts.sort((a, b) => a - b);
  return { median_ms: +ts[ts.length >> 1].toFixed(3), min_ms: +ts[0].toFixed(3), all_ms: ts.map((v) => +v.toFixed(3)) };
}

const S0 = sums();
const R1 = S.sightRays, R2 = S.nadeRays;
const res = {
  impl: 'js_real', map: MAP, node: process.version, when: new Date().toISOString(),
  load_ms: +loadGameMs.toFixed(1), rss_mb: +(process.memoryUsage().rss / 1048576).toFixed(1),
  counts: { sight: R1.length / 6, nade: R2.length / 7, throws: S.throwRec.length / 11 },
  kernels: {
    sight: timeIt(() => { for (let i = 0; i < R1.length; i += 6) M3LIB.m3Line(M, R1[i], R1[i + 1], R1[i + 2], R1[i + 3], R1[i + 4], R1[i + 5], 'sight'); }, REP),
    nadeTrace: timeIt(() => { for (let i = 0; i < R2.length; i += 7) M3LIB.m3NadeTrace(M, [R2[i], R2[i + 1], R2[i + 2]], [R2[i + 3], R2[i + 4], R2[i + 5]], R2[i + 6]); }, REP),
    throwFlight: timeIt(() => {
      for (let i = 0; i < S.throwRec.length; i += 11) {
        const rec = S.throwRec.subarray(i, i + 11);
        const type = K.TYPE[S.throwType[i / 11]];
        const L = NADE.nadeLaunch({ type, pos: [rec[0], rec[1], rec[2]], yaw: rec[3], pitch: rec[4], strength: rec[5], duck: rec[6] === 1, vel: [rec[7], rec[8], rec[9]], jump: rec[10] === 1, spawn: 0 }, trace);
        NADE.nadeFly(type, L.p, L.v, trace);
      }
    }, REP)
  },
  sums: { sight: { sum: S0.sight.sum, hits: S0.sight.hits }, nadeTrace: S0.nadeTrace, throwFlight: { sum: S0.throwFlight.sum }, dets: S0.throwFlight.dets }
};
fs.writeFileSync(path.join(OUT, `js_real_${MAP}.json`), JSON.stringify(res, null, 2) + '\n');
console.log('js_real', MAP, 'load', res.load_ms, 'ms rss', res.rss_mb, 'MB');
for (const k in res.kernels) console.log(' ', k, res.kernels[k].median_ms, 'ms');
console.log(' sums', JSON.stringify({ sight: S0.sight.sum, nadeTrace: S0.nadeTrace.sum, throwFlight: S0.throwFlight.sum }));
