#!/usr/bin/env node
/**
 * Блок 0 — Профилировщик производительности ядра Node (baseline DONE-009 и регресс-контроль).
 * Измеряет avgMs, 1% (p1AvgMs / p1Low), P95, P99, P99.9, maxMs, пороги >16.67/25/33/50/100/200 мс,
 * периодические пики (%4, %8, %16, %32, %64, %640), стоимость подсистем, mkSnapshot/mkCheckpoint/frameMake,
 * вызовы pathPts/buildWaypointPath/hasLOS/hasVision, память (heap/rss) и airStuck20/stuck64/errs.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const out = {
    maps: ["mirage", "ancient"],
    seed: 120,
    ticks: 18000,
    diag: "both", // normal | diag | both
    out: path.join(ROOT, "rebuild", "v654-audit", "PERF_BASELINE_DONE009.json"),
    includeCheckpoint: true,
    withPeriodicSnapshot: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--map" && argv[i + 1]) {
      const m = argv[++i];
      out.maps = m === "both" ? ["mirage", "ancient"] : [m];
    } else if (a === "--seed" && argv[i + 1]) out.seed = +argv[++i] || 120;
    else if (a === "--ticks" && argv[i + 1]) out.ticks = +argv[++i] || 18000;
    else if (a === "--diag" && argv[i + 1]) out.diag = argv[++i];
    else if (a === "--out" && argv[i + 1]) out.out = path.resolve(ROOT, argv[++i]);
    else if (a === "--no-cp") out.includeCheckpoint = false;
    else if (a === "--with-periodic-snapshot") out.withPeriodicSnapshot = true;
  }
  return out;
}

function pct(sorted, q) {
  if (!sorted.length) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * q)));
  return +sorted[idx].toFixed(3);
}

function round3(v) {
  return +Number(v || 0).toFixed(3);
}

function runCoreProfile(mapName, seed, ticks, diagOn, includeCheckpoint, withPeriodicSnapshot) {
  const corePath = path.join(ROOT, "dist", `core-${mapName}.js`);
  // Чистый VM-контекст через isolate или свежую загрузку: сбрасываем возможные прошлые хвосты
  globalThis.__perfNow = () => performance.now();
  const ev = load(corePath);

  const memStart = process.memoryUsage();
  const setupRes = ev(`(function(){
    var nowFn = globalThis.__perfNow;
    if(typeof LOOKDBG !== "undefined" && LOOKDBG) LOOKDBG.on = ${diagOn ? "true" : "false"};
    if(typeof DEC_TRACE !== "undefined" && DEC_TRACE) DEC_TRACE.on = ${diagOn ? "true" : "false"};
    freshMatch(${seed});
    if(typeof LOOKDBG !== "undefined" && LOOKDBG) LOOKDBG.on = ${diagOn ? "true" : "false"};
    if(typeof DEC_TRACE !== "undefined" && DEC_TRACE) DEC_TRACE.on = ${diagOn ? "true" : "false"};
    if(${diagOn ? "true" : "false"}){
      var b0 = bots && bots[0];
      if(b0) globalThis.plSelected = b0.id;
    }

    var P = {
      sub: { beliefMs: 0, lookMs: 0, tBrainMs: 0, ctBrainMs: 0, stepBotMs: 0, cpMs: 0, snapMs: 0, frameMs: 0 },
      calls: { pathPts: 0, buildWaypointPath: 0, hasLOS: 0, hasVision: 0, mkCheckpoint: 0, mkSnapshot: 0, frameMake: 0 },
      cur: { beliefMs: 0, lookMs: 0, tBrainMs: 0, ctBrainMs: 0, stepBotMs: 0, cpMs: 0, pathPts: 0, buildWaypointPath: 0, hasLOS: 0, hasVision: 0 }
    };
    globalThis.__PERF_NODE = P;

    function wrapT(name, bucket, countOnly) {
      var orig;
      try { orig = eval(name); } catch (e) { return; }
      if(typeof orig !== "function") return;
      var wrapped = function() {
        P.calls[name] = (P.calls[name] || 0) + 1;
        if(countOnly) {
          P.cur[name] = (P.cur[name] || 0) + 1;
          return orig.apply(this, arguments);
        }
        var t0 = nowFn();
        try { return orig.apply(this, arguments); }
        finally {
          var dt = nowFn() - t0;
          P.sub[bucket] = (P.sub[bucket] || 0) + dt;
          P.cur[bucket] = (P.cur[bucket] || 0) + dt;
        }
      };
      eval(name + " = wrapped");
    }

    wrapT("beliefTick", "beliefMs", false);
    wrapT("lookPlan", "lookMs", false);
    wrapT("tBrain", "tBrainMs", false);
    wrapT("ctBrain", "ctBrainMs", false);
    wrapT("stepBot", "stepBotMs", false);
    wrapT("mkCheckpoint", "cpMs", false);
    wrapT("mkSnapshot", "snapMs", false);
    wrapT("frameMake", "frameMs", false);
    wrapT("pathPts", "pathPts", true);
    wrapT("buildWaypointPath", "buildWaypointPath", true);
    wrapT("hasLOS", "hasLOS", true);
    wrapT("hasVision", "hasVision", true);
    return true;
  })()`);
  if (!setupRes) throw new Error(`Failed setup for ${mapName}`);

  const dts = new Float64Array(ticks);
  const topHeavy = [];
  const buckets = {
    mod4: { n: 0, sum: 0, max: 0 },
    mod8: { n: 0, sum: 0, max: 0 },
    mod16: { n: 0, sum: 0, max: 0 },
    mod32: { n: 0, sum: 0, max: 0 },
    mod64: { n: 0, sum: 0, max: 0 },
    mod640: { n: 0, sum: 0, max: 0 },
    other: { n: 0, sum: 0, max: 0 }
  };
  let over16 = 0, over25 = 0, over33 = 0, over50 = 0, over100 = 0, over200 = 0;
  let airStuck20 = 0, stuck64 = 0;
  let heapMidMB = 0;
  let totalStepMs = 0;

  // Прогоняем батчами по 640 тиков (или по 1 тику для точных замеров topHeavy) внутри VM без переключения границ eval на каждом тике:
  // запуск через chunked runner сохраняет точность per-tick performance.now() внутри VM
  const CHUNK = 640;
  for (let off = 0; off < ticks; off += CHUNK) {
    const nRun = Math.min(CHUNK, ticks - off);
    const res = ev(`(function(){
      var nowFn = globalThis.__perfNow;
      var P = globalThis.__PERF_NODE;
      var arr = [], heavies = [], as20 = 0, st64 = 0;
      for(var i = 0; i < ${nRun}; i++){
        P.cur.beliefMs = 0; P.cur.lookMs = 0; P.cur.tBrainMs = 0; P.cur.ctBrainMs = 0; P.cur.stepBotMs = 0; P.cur.cpMs = 0;
        P.cur.pathPts = 0; P.cur.buildWaypointPath = 0; P.cur.hasLOS = 0; P.cur.hasVision = 0;
        var tkBefore = tick;
        var t0 = nowFn();
        stepTick();
        if(${includeCheckpoint ? "true" : "false"} && typeof mkAfterTicks === "function") mkAfterTicks();
        if(${withPeriodicSnapshot ? "true" : "false"} && tkBefore % 640 === 0 && typeof mkSnapshot === "function") mkSnapshot();
        var dt = nowFn() - t0;
        arr.push(dt);
        for(var bi = 0; bi < bots.length; bi++){
          var b = bots[bi];
          if(!b.alive) continue;
          if(b._pmotion && (b._pmotion.airStuck || 0) >= 20) as20++;
          if((b.stuckTicks || 0) >= 64) st64++;
        }
        if(dt >= 12 || topCheckMin(dt)){
          heavies.push({
            tick: tkBefore, round: roundNum, state: roundState, dtMs: +dt.toFixed(3),
            mod4: tkBefore % 4 === 0, mod8: tkBefore % 8 === 0, mod16: tkBefore % 16 === 0,
            mod32: tkBefore % 32 === 0, mod64: tkBefore % 64 === 0, mod640: tkBefore % 640 === 0,
            sub: {
              beliefMs: +P.cur.beliefMs.toFixed(3),
              lookMs: +P.cur.lookMs.toFixed(3),
              tBrainMs: +P.cur.tBrainMs.toFixed(3),
              ctBrainMs: +P.cur.ctBrainMs.toFixed(3),
              stepBotMs: +P.cur.stepBotMs.toFixed(3),
              cpMs: +P.cur.cpMs.toFixed(3)
            },
            counts: {
              pathPts: P.cur.pathPts, buildWaypointPath: P.cur.buildWaypointPath,
              hasLOS: P.cur.hasLOS, hasVision: P.cur.hasVision
            }
          });
        }
      }
      function topCheckMin(dt){ return dt >= 8; }
      return { arr: arr, heavies: heavies, as20: as20, st64: st64 };
    })()`);

    for (let i = 0; i < res.arr.length; i++) {
      const idx = off + i;
      const dt = res.arr[i];
      dts[idx] = dt;
      totalStepMs += dt;
      if (dt > 16.67) over16++;
      if (dt > 25) over25++;
      if (dt > 33.33) over33++;
      if (dt > 50) over50++;
      if (dt > 100) over100++;
      if (dt > 200) over200++;

      const addB = (bk) => { bk.n++; bk.sum += dt; if (dt > bk.max) bk.max = dt; };
      if (idx % 640 === 0) addB(buckets.mod640);
      if (idx % 64 === 0) addB(buckets.mod64);
      if (idx % 32 === 0) addB(buckets.mod32);
      if (idx % 16 === 0) addB(buckets.mod16);
      if (idx % 8 === 0) addB(buckets.mod8);
      if (idx % 4 === 0) addB(buckets.mod4);
      if (idx % 4 !== 0) addB(buckets.other);
    }
    airStuck20 += res.as20;
    stuck64 += res.st64;
    for (const h of res.heavies) topHeavy.push(h);
    if (off + CHUNK >= ticks / 2 && !heapMidMB) {
      heapMidMB = +(process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(2);
    }
  }

  // Также замеряем frameMake x64 и mkSnapshot x8 на живом состоянии как эталон упаковки кадра (отдельно от цикла тиков)
  const extraStats = ev(`(function(){
    var nowFn = globalThis.__perfNow;
    var P = globalThis.__PERF_NODE;
    var inLoopCalls = Object.assign({}, P.calls);
    var inLoopSubMs = Object.assign({}, P.sub);
    var fMs = 0, sMs = 0, benchFrame = 0, benchSnap = 0;
    if(typeof frameMake === "function"){
      var t0 = nowFn();
      for(var i = 0; i < 64; i++){ frameMake(); benchFrame++; }
      fMs = (nowFn() - t0) / 64;
    }
    if(typeof mkSnapshot === "function"){
      var t1 = nowFn();
      for(var j = 0; j < 8; j++){ mkSnapshot(); benchSnap++; }
      sMs = (nowFn() - t1) / 8;
    }
    return {
      frameMakeAvgMs: +fMs.toFixed(3),
      mkSnapshotAvgMs: +sMs.toFixed(3),
      inLoopFrameMake: inLoopCalls.frameMake || 0,
      inLoopMkSnapshot: inLoopCalls.mkSnapshot || 0,
      benchFrameMake: benchFrame,
      benchMkSnapshot: benchSnap,
      subTotalsMs: {
        beliefMs: +inLoopSubMs.beliefMs.toFixed(2),
        lookMs: +inLoopSubMs.lookMs.toFixed(2),
        tBrainMs: +inLoopSubMs.tBrainMs.toFixed(2),
        ctBrainMs: +inLoopSubMs.ctBrainMs.toFixed(2),
        stepBotMs: +inLoopSubMs.stepBotMs.toFixed(2),
        cpMs: +inLoopSubMs.cpMs.toFixed(2),
        snapInLoopMs: +inLoopSubMs.snapMs.toFixed(2),
        snapBenchTotalMs: +((P.sub.snapMs || 0) - (inLoopSubMs.snapMs || 0)).toFixed(2)
      },
      calls: inLoopCalls,
      benchCalls: { frameMake: benchFrame, mkSnapshot: benchSnap },
      errs: (typeof simEvIn !== "undefined" && simEvIn.errs) ? simEvIn.errs.slice() : []
    };
  })()`);

  const memEnd = process.memoryUsage();
  const sorted = Array.from(dts).sort((a, b) => a - b);
  const top1PctCount = Math.max(1, Math.floor(sorted.length * 0.01));
  let top1Sum = 0;
  for (let i = sorted.length - top1PctCount; i < sorted.length; i++) top1Sum += sorted[i];

  topHeavy.sort((a, b) => b.dtMs - a.dtMs);
  const modSummary = {};
  for (const [k, b] of Object.entries(buckets)) {
    modSummary[k] = { count: b.n, avgMs: b.n ? round3(b.sum / b.n) : 0, maxMs: round3(b.max) };
  }

  return {
    map: mapName,
    seed,
    ticks,
    mode: diagOn ? "diag" : "normal",
    includeCheckpoint,
    avgMs: round3(totalStepMs / ticks),
    p1Ms: round3(top1Sum / top1PctCount),
    p95Ms: pct(sorted, 0.95),
    p99Ms: pct(sorted, 0.99),
    p999Ms: pct(sorted, 0.999),
    maxMs: round3(sorted[sorted.length - 1]),
    thresholds: { over16, over25, over33, over50, over100, over200 },
    modBuckets: modSummary,
    subTotalsMs: extraStats.subTotalsMs,
    calls: extraStats.calls,
    benchCalls: extraStats.benchCalls,
    serializationBench: {
      frameMakeAvgMs: extraStats.frameMakeAvgMs,
      mkSnapshotAvgMs: extraStats.mkSnapshotAvgMs,
      inLoopFrameMake: extraStats.inLoopFrameMake,
      inLoopMkSnapshot: extraStats.inLoopMkSnapshot,
      benchFrameMake: extraStats.benchFrameMake,
      benchMkSnapshot: extraStats.benchMkSnapshot
    },
    memoryMB: {
      heapStart: +(memStart.heapUsed / (1024 * 1024)).toFixed(2),
      heapMid: heapMidMB,
      heapEnd: +(memEnd.heapUsed / (1024 * 1024)).toFixed(2),
      heapGrowth: +((memEnd.heapUsed - memStart.heapUsed) / (1024 * 1024)).toFixed(2),
      rssEnd: +(memEnd.rss / (1024 * 1024)).toFixed(2)
    },
    stability: { airStuck20, stuck64, errs: extraStats.errs.length, errList: extraStats.errs.slice(0, 10) },
    top15HeavyTicks: topHeavy.slice(0, 15)
  };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const modes = args.diag === "both" ? [false, true] : [args.diag === "diag"];
  const results = [];
  for (const mapName of args.maps) {
    for (const diagOn of modes) {
      results.push(runCoreProfile(mapName, args.seed, args.ticks, diagOn, args.includeCheckpoint, args.withPeriodicSnapshot));
    }
  }
  const report = {
    schema: "v654-node-perf-v1",
    generatedAt: new Date().toISOString(),
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
    args,
    results
  };
  fs.mkdirSync(path.dirname(args.out), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + "\n", "utf8");
  const summary = results.map((r) => ({
    map: r.map,
    mode: r.mode,
    avgMs: r.avgMs,
    p1Ms: r.p1Ms,
    p95Ms: r.p95Ms,
    p99Ms: r.p99Ms,
    p999Ms: r.p999Ms,
    maxMs: r.maxMs,
    ...r.thresholds,
    airStuck20: r.stability.airStuck20,
    stuck64: r.stability.stuck64,
    errs: r.stability.errs,
    heapGrowthMB: r.memoryMB.heapGrowth
  }));
  console.log(JSON.stringify({ out: path.relative(ROOT, args.out), summary }, null, 2));
}

main();
