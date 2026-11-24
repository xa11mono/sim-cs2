#!/usr/bin/env node
// Этап 3 — сверка «движок против переноса»: один и тот же вход, движок (035_map3d, 385_nades_flight)
// и оптимизированный JS (он же эталон для Rust/WASM). Сравниваем не сумму, а каждый элемент:
// сколько лучей/бросков совпало, максимальное расхождение по f / координатам / времени.
// Запуск: node bench/stage3/tools/verify_engine_vs_opt.js <карта>
'use strict';
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const M3 = require(path.join(ROOT, 'src/game/035_map3d.js'));
const NP = require(path.join(ROOT, 'src/game/385_nades_flight.js'));
const K = require('../jsopt/kernels.js');

const MAP = (process.argv[2] || 'ancient').toLowerCase();
const DIR = path.resolve(__dirname, '../data', MAP);
const OUT = path.resolve(__dirname, '../results');
fs.mkdirSync(OUT, { recursive: true });

const S = K.readBundle(DIR);
K.initBuckets(S); K.initNade(S);
const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', MAP, 'map3d.json'), 'utf8'));
const M = M3.m3Load(J, M3.zInflate);
// сплошные укрытия (m3SolidFill, 035:25-47): в bundle они уже посчитаны генератором — берём оттуда,
// чтобы движок и перенос работали с одинаковым набором блоков
M.fill = [];
for (let f = 0; f + 1 < S.fillof.length; f++) {
  const p = [];
  for (let q = S.fillof[f]; q < S.fillof[f + 1]; q++) p.push([S.fillpl[q * 4], S.fillpl[q * 4 + 1], S.fillpl[q * 4 + 2], S.fillpl[q * 4 + 3]]);
  const box = [S.fillbox[f * 6], S.fillbox[f * 6 + 1], S.fillbox[f * 6 + 2], S.fillbox[f * 6 + 3], S.fillbox[f * 6 + 4], S.fillbox[f * 6 + 5]];
  M.fill.push({ p, box });
}
const traceFn = (A, B, r) => M3.m3NadeTrace(M, A, B, r || 0);

const out = { map: MAP, when: new Date().toISOString(), sight: {}, nade: {}, throws: {} };

// 1) лучи взгляда
{
  const R = S.sightRays; let same = 0, diff = 0;
  for (let i = 0; i < R.length; i += 6) {
    const e = M3.m3Line(M, R[i], R[i + 1], R[i + 2], R[i + 3], R[i + 4], R[i + 5], 'sight') ? 0 : 1;
    const o = K.castSight(S, R[i], R[i + 1], R[i + 2], R[i + 3], R[i + 4], R[i + 5]);
    if (e === o) same++; else diff++;
  }
  out.sight = { rays: R.length / 6, same, diff };
}

// 2) ход кубика гранаты
{
  const R = S.nadeRays; let same = 0, diff = 0, maxF = 0, nulls = 0;
  for (let i = 0; i < R.length; i += 7) {
    const a = M3.m3NadeTrace(M, [R[i], R[i + 1], R[i + 2]], [R[i + 3], R[i + 4], R[i + 5]], R[i + 6]);
    const b = K.nadeTrace(S, R[i], R[i + 1], R[i + 2], R[i + 3], R[i + 4], R[i + 5], R[i + 6]);
    if (!a && !b) { same++; nulls++; continue; }
    if (!!a !== !!b) { diff++; continue; }
    const d = Math.abs(a.f - b.f);
    if (d > maxF) maxF = d;
    if (d < 1e-9) same++; else diff++;
  }
  out.nade = { rays: R.length / 7, same, diff, max_abs_f: +maxF.toExponential(3), both_null: nulls };
}

// 3) полёт гранаты
{
  const n = S.throwRec.length / 11; let same = 0, diff = 0, maxPos = 0, maxT = 0, howDiff = 0;
  for (let i = 0; i < n; i++) {
    const rec = S.throwRec.subarray(i * 11, i * 11 + 11);
    const type = K.TYPE[S.throwType[i]];
    const L = NP.nadeLaunch({ type, pos: [rec[0], rec[1], rec[2]], yaw: rec[3], pitch: rec[4], strength: rec[5], duck: rec[6] === 1, vel: [rec[7], rec[8], rec[9]], jump: rec[10] === 1, spawn: 0 }, traceFn);
    const fly = NP.nadeFly(type, L.p, L.v, traceFn);
    const mine = K.throwFlight(S, rec, S.throwType[i]);
    const dp = Math.hypot(fly.det[0] - mine.det[0], fly.det[1] - mine.det[1], fly.det[2] - mine.det[2]);
    maxPos = Math.max(maxPos, dp); maxT = Math.max(maxT, Math.abs(fly.t - mine.t));
    if (fly.how !== mine.how) howDiff++;
    if (dp < 1e-6 && Math.abs(fly.t - mine.t) < 1e-6 && fly.bounces.length === mine.nb) same++; else diff++;
  }
  out.throws = { total: n, same, diff, max_abs_pos: +maxPos.toExponential(3), max_abs_t: +maxT.toExponential(3), how_diff: howDiff };
}

fs.writeFileSync(path.join(OUT, `verify_engine_${MAP}.json`), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out));
