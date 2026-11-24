#!/usr/bin/env node
// Этап 3 — запуск «оптимизированного JS»: четыре ядра на одном bundle.bin.
// Запуск: node bench/stage3/tools/run_jsopt.js <карта> [повторов]
// Пишет bench/stage3/results/jsopt_<карта>.json (время, контрольные суммы, память, загрузка).
'use strict';
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const K = require('../jsopt/kernels.js');

const MAP = (process.argv[2] || 'ancient').toLowerCase();
const REP = parseInt(process.argv[3] || '5', 10);
const DIR = path.resolve(__dirname, '../data', MAP);
const OUT = path.resolve(__dirname, '../results');
fs.mkdirSync(OUT, { recursive: true });

function checksums(M) {
  const out = {};
  // K1 — лучи взгляда
  {
    const n = M.sightRays.length / 6;
    const buf = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      const o = i * 6;
      buf[i] = K.castSight(M, M.sightRays[o], M.sightRays[o + 1], M.sightRays[o + 2], M.sightRays[o + 3], M.sightRays[o + 4], M.sightRays[o + 5]);
    }
    out.sight = { n, sum: K.fnv1a(new Uint8Array(buf.buffer)), hits: buf.reduce((a, b) => a + b, 0) };
  }
  // K2 — ход кубика гранаты
  {
    const n = M.nadeRays.length / 7;
    const buf = new Int32Array(n * 6);
    for (let i = 0; i < n; i++) {
      const o = i * 7;
      const h = K.nadeTrace(M, M.nadeRays[o], M.nadeRays[o + 1], M.nadeRays[o + 2], M.nadeRays[o + 3], M.nadeRays[o + 4], M.nadeRays[o + 5], M.nadeRays[o + 6]);
      if (h) { buf[i * 6] = K.q6(h.f); buf[i * 6 + 1] = K.q5(h.nx); buf[i * 6 + 2] = K.q5(h.ny); buf[i * 6 + 3] = K.q5(h.nz); buf[i * 6 + 4] = h.mat; buf[i * 6 + 5] = h.prim + 1; }
      else buf[i * 6 + 5] = -1;
    }
    out.nadeTrace = { n, sum: K.fnv1a(new Uint8Array(buf.buffer)) };
  }
  // K3 — полёт гранаты
  {
    const n = M.throwRec.length / 11;
    const buf = new Int32Array(n * 6);
    const hows = [];
    for (let i = 0; i < n; i++) {
      const r = K.throwFlight(M, M.throwRec.subarray(i * 11, i * 11 + 11), M.throwType[i]);
      buf[i * 6] = K.q6(r.det[0]); buf[i * 6 + 1] = K.q6(r.det[1]); buf[i * 6 + 2] = K.q6(r.det[2]); buf[i * 6 + 3] = K.q6(r.t); buf[i * 6 + 4] = r.nb; buf[i * 6 + 5] = r.how ? r.how.charCodeAt(0) : 0;
      hows.push(r.how);
    }
    out.throwFlight = { n, sum: K.fnv1a(new Uint8Array(buf.buffer)), hows };
  }
  // K4 — маршруты
  {
    const np = M.navPairs.length / 2;
    const buf = new Int32Array(np * 66);
    let unreachable = 0;
    for (let i = 0; i < np; i++) {
      const r = K.navRoute(M, M.navPairs[i * 2], M.navPairs[i * 2 + 1]);
      const d = isFinite(r.d) ? r.d : -1;
      if (d < 0) unreachable++;
      buf[i * 66] = K.q6(d);
      let cur = M.navPairs[i * 2 + 1];
      for (let q = 1; q < 66; q++) { buf[i * 66 + q] = cur; if (cur === M.navPairs[i * 2] || cur < 0) break; cur = r.prev[cur]; if (cur < 0) break; }
    }
    out.nav = { n: np, sum: K.fnv1a(new Uint8Array(buf.buffer)), unreachable };
  }
  return out;
}

function timeIt(label, fn, rep) {
  fn();  // прогрев
  const ts = [];
  for (let i = 0; i < rep; i++) { const t0 = performance.now(); fn(); ts.push(performance.now() - t0); }
  ts.sort((a, b) => a - b);
  return { median_ms: +ts[ts.length >> 1].toFixed(3), min_ms: +ts[0].toFixed(3), all_ms: ts.map((v) => +v.toFixed(3)) };
}

const t0 = performance.now();
const M = K.readBundle(DIR);
const loadMs = performance.now() - t0;
const t1 = performance.now();
K.initBuckets(M); K.initNade(M); K.initNav(M);
const initMs = performance.now() - t1;

const sums = checksums(M);

const res = {
  impl: 'jsopt', map: MAP, node: process.version, when: new Date().toISOString(),
  load_ms: +loadMs.toFixed(1), init_ms: +initMs.toFixed(1),
  rss_mb: +(process.memoryUsage().rss / 1048576).toFixed(1),
  counts: { sight: M.sightRays.length / 6, nade: M.nadeRays.length / 7, throws: M.throwRec.length / 11, nav: M.navPairs.length / 2 },
  kernels: {
    sight: timeIt('sight', () => { const R = M.sightRays; for (let i = 0; i < R.length; i += 6) K.castSight(M, R[i], R[i + 1], R[i + 2], R[i + 3], R[i + 4], R[i + 5]); }, REP),
    nadeTrace: timeIt('nade', () => { const R = M.nadeRays; for (let i = 0; i < R.length; i += 7) K.nadeTrace(M, R[i], R[i + 1], R[i + 2], R[i + 3], R[i + 4], R[i + 5], R[i + 6]); }, REP),
    throwFlight: timeIt('throw', () => { for (let i = 0; i < M.throwRec.length; i += 11) K.throwFlight(M, M.throwRec.subarray(i, i + 11), M.throwType[i / 11]); }, REP),
    nav: timeIt('nav', () => { K.runNav(M); }, REP)
  },
  sums
};
fs.writeFileSync(path.join(OUT, `jsopt_${MAP}.json`), JSON.stringify(res, null, 2) + '\n');
console.log('jsopt', MAP, 'load', res.load_ms, 'ms init', res.init_ms, 'ms rss', res.rss_mb, 'MB');
for (const k in res.kernels) console.log(' ', k, res.kernels[k].median_ms, 'ms', 'min', res.kernels[k].min_ms);
console.log(' sums', JSON.stringify({ sight: sums.sight.sum, nadeTrace: sums.nadeTrace.sum, throwFlight: sums.throwFlight.sum, nav: sums.nav.sum }));
