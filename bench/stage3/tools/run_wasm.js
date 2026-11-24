#!/usr/bin/env node
// Этап 3 — запуск Rust WASM (wasm32-unknown-unknown) в Node: те же ядра, тот же bundle.bin.
// Запуск: node bench/stage3/tools/run_wasm.js <карта> [повторов]
// Мерим: загрузку модуля, передачу данных в память wasm, ядра, стоимость одного вызова через границу.
'use strict';
const fs = require('fs');
const path = require('path');
const { performance } = require('perf_hooks');
const K = require('../jsopt/kernels.js');

const MAP = (process.argv[2] || 'ancient').toLowerCase();
const REP = parseInt(process.argv[3] || '3', 10);
const DIR = path.resolve(__dirname, '../data', MAP);
const OUT = path.resolve(__dirname, '../results');
const WASM = path.resolve(__dirname, '../rust/target/wasm32-unknown-unknown/release/stage3.wasm');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const bytes = fs.readFileSync(WASM);
  const bundle = fs.readFileSync(path.join(DIR, 'bundle.bin'));
  const t0 = performance.now();
  const mod = await WebAssembly.instantiate(bytes, {});
  const tInst = performance.now() - t0;
  const ex = mod.instance.exports;
  const mem = ex.memory;
  console.log('wasm exports', Object.keys(ex).filter((k) => k.startsWith('s3_') || k === 'memory').join(','));

  // передача входных данных в память wasm
  const t1 = performance.now();
  const ptr = ex.s3_alloc(bundle.length);
  new Uint8Array(mem.buffer, ptr, bundle.length).set(bundle);
  const tCopy = performance.now() - t1;
  const t2 = performance.now();
  const ok = ex.s3_load(ptr, bundle.length);
  const tLoad = performance.now() - t2;
  if (!ok) throw new Error('s3_load failed');

  // пакет лучей в памяти wasm — для замера стоимости одного вызова против пакета
  const S = K.readBundle(DIR);
  const rays = S.sightRays;
  const raysPtr = ex.s3_alloc(rays.byteLength);
  new Float64Array(mem.buffer, raysPtr, rays.length).set(rays);

  function timeIt(fn, rep) {
    fn();
    const ts = [];
    for (let i = 0; i < rep; i++) { const a = performance.now(); fn(); ts.push(performance.now() - a); }
    ts.sort((a, b) => a - b);
    return { median_ms: +ts[ts.length >> 1].toFixed(3), min_ms: +ts[0].toFixed(3) };
  }

  const nSight = rays.length / 6;
  const nNade = S.nadeRays.length / 7;
  const sums = {
    sight: ex.s3_sight(nSight),
    sightHits: Number(ex.s3_sight_hits(nSight)),
    nadeTrace: ex.s3_nade(nNade),
    throwFlight: ex.s3_throws(),
    nav: ex.s3_nav()
  };

  const kernels = {
    sight: timeIt(() => ex.s3_sight(nSight), REP),
    nadeTrace: timeIt(() => ex.s3_nade(nNade), REP),
    throwFlight: timeIt(() => ex.s3_throws(), REP),
    nav: timeIt(() => ex.s3_nav(), REP),
    sightBatch: timeIt(() => ex.s3_sight_batch(raysPtr, nSight), REP)
  };

  // стоимость одного вызова через границу: 1000 лучей по одному
  const r0 = rays;
  const oneMs = timeIt(() => {
    for (let i = 0; i < 1000; i++) {
      const o = (i % nSight) * 6;
      ex.s3_sight_one(r0[o], r0[o + 1], r0[o + 2], r0[o + 3], r0[o + 4], r0[o + 5]);
    }
  }, REP);

  const res = {
    impl: 'rust_wasm', map: MAP, node: process.version, when: new Date().toISOString(),
    wasm_bytes: bytes.length,
    instantiate_ms: +tInst.toFixed(2),
    copy_in_ms: +tCopy.toFixed(2),
    load_ms: +tLoad.toFixed(1),
    wasm_memory_mb: +(mem.buffer.byteLength / 1048576).toFixed(1),
    rss_mb: +(process.memoryUsage().rss / 1048576).toFixed(1),
    counts: { sight: nSight, nade: nNade, throws: S.throwRec.length / 11, nav: S.navPairs.length / 2 },
    kernels, one_call_1000_ms: oneMs,
    sums
  };
  fs.writeFileSync(path.join(OUT, `rust_wasm_${MAP}.json`), JSON.stringify(res, null, 2) + '\n');
  console.log('wasm', MAP, 'instantiate', res.instantiate_ms, 'ms copy', res.copy_in_ms, 'ms load', res.load_ms, 'ms mem', res.wasm_memory_mb, 'MB rss', res.rss_mb);
  for (const k in kernels) console.log(' ', k, kernels[k].median_ms, 'ms');
  console.log(' 1000 одиночных вызовов:', oneMs.median_ms, 'ms');
  console.log(' sums', JSON.stringify(sums));
})();
