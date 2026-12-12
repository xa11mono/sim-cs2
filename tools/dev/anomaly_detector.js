#!/usr/bin/env node
/**
 * Уровень 5 — Автодетектор аномалий движка:
 * ищет осцилляции A -> B -> A, частые смены взгляда без контакта,
 * бесконечное удержание contact:hold (v < 10), отсутствие прогресса маршрута,
 * устаревшие задачи после смены planEpoch и конфликты владельцев из DLOG.dec.violations.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

const SCRIPT_CACHE = {};
function createIsoCore(mapName, coreDir) {
  const baseDir = coreDir ? path.resolve(coreDir) : path.join(ROOT, "dist");
  const cacheKey = baseDir + "::" + mapName;
  if (!SCRIPT_CACHE[cacheKey]) {
    const src = fs.readFileSync(path.join(baseDir, `core-${mapName}.js`), "utf8");
    SCRIPT_CACHE[cacheKey] = new vm.Script(src, { filename: `core-${mapName}.js` });
  }
  const ctx = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
    Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
    structuredClone, TextEncoder, TextDecoder, URL, WebAssembly,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    performance: { now: () => 100 },
    setTimeout: () => 0, clearTimeout: () => {}
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.document = undefined;
  vm.createContext(ctx);
  SCRIPT_CACHE[cacheKey].runInContext(ctx);
  return ctx.__ev;
}

function scanMatchAnomalies(mapName, seed, ticks, existingEv) {
  const ev = existingEv || createIsoCore(mapName);
  return ev(`(function(){
    if(typeof DLOG !== "undefined" && DLOG.dec){ DLOG.dec.on = true; DLOG.decReset(); }
    freshMatch(${seed});
    var stats = {
      map: ${JSON.stringify(mapName)},
      seed: ${seed},
      ticks: ${ticks},
      taskOscABA: 0,
      gazeRapidFlips: 0,
      routeStall64: 0,
      contactHoldFreeze192: 0,
      staleEpochTasks: 0,
      unexplainedTaskDrop: 0,
      violations: { LOOK_OWNER_CONFLICT: 0, MULTI_FACING_WRITE_IN_TICK: 0, MULTI_TASK_WRITE_IN_TICK: 0 },
      samples: { aba: [], gaze: [], contactFreeze: [], staleEpoch: [], ownerConflict: [] }
    };

    var tr = {};
    var prevEpochT = teamTac.T ? teamTac.T.planEpoch : 1;
    var epochSwitchTick = -999;

    for(var i = 0; i < ${ticks}; i++){
      stepTick();
      if(roundState !== "live") continue;
      var curEpochT = teamTac.T ? teamTac.T.planEpoch : 1;
      if(curEpochT !== prevEpochT){ prevEpochT = curEpochT; epochSwitchTick = tick; }

      for(var bi = 0; bi < bots.length; bi++){
        var b = bots[bi];
        var st = tr[b.id] || (tr[b.id] = {
          tagHist: [], lookHist: [], holdRun: 0, stallAnchor: {x:b.x, y:b.y, t:tick},
          prevTag: null, prevAlive: true, prevRound: roundNum, epochFlagged: -1
        });
        if(st.prevRound !== roundNum){
          st.tagHist = []; st.lookHist = []; st.holdRun = 0;
          st.stallAnchor = {x:b.x, y:b.y, t:tick}; st.prevTag = null; st.prevRound = roundNum;
        }
        if(!b.alive){ st.prevAlive = false; st.prevTag = null; st.holdRun = 0; continue; }
        st.prevAlive = true;

        var tag = b.post && b.post.tag ? String(b.post.tag) : null;
        // 1. A -> B -> A task oscillation within 48 ticks
        if(tag !== st.prevTag){
          if(st.prevTag && !tag && b.state === "patrol"){
            // Проверяем, не пропала ли задача молча без clearPost в DLOG.dec.buf
          }
          if(tag){
            st.tagHist.push({tag: tag, t: tick});
            if(st.tagHist.length > 8) st.tagHist.shift();
            if(st.tagHist.length >= 3){
              var n = st.tagHist.length;
              var a0 = st.tagHist[n-3], b0 = st.tagHist[n-2], a1 = st.tagHist[n-1];
              if(a0.tag === a1.tag && a0.tag !== b0.tag && a1.t - a0.t <= 48){
                stats.taskOscABA++;
                if(stats.samples.aba.length < 15) stats.samples.aba.push({tick:tick, round:roundNum, bot:b.id, a:a0.tag, b:b0.tag, span:a1.t-a0.t});
              }
            }
          }
          st.prevTag = tag;
        }

        // 2. Rapid gaze flips without enemy in sight (>= 6 distinct selections in 48 ticks)
        var lr = (b.lookReason || "") + "|" + (b.lookTarget ? (Math.round(b.lookTarget.x/80)+","+Math.round(b.lookTarget.y/80)) : "null");
        if(!b._sawEnemy){
          var lh = st.lookHist;
          if(!lh.length || lh[lh.length-1].k !== lr){
            lh.push({k: lr, t: tick});
            while(lh.length && tick - lh[0].t > 48) lh.shift();
            if(lh.length >= 6){
              stats.gazeRapidFlips++;
              if(stats.samples.gaze.length < 10) stats.samples.gaze.push({tick:tick, round:roundNum, bot:b.id, flips:lh.length, cur:lr});
              lh.length = 0;
            }
          }
        } else st.lookHist.length = 0;

        // 3. Endless contact:hold freeze (v < 10 px/s for >= 192 ticks / 3s)
        if(tag === "contact:hold" && (b.curSpeed || 0) < 10 && !b._sawEnemy){
          st.holdRun++;
          if(st.holdRun === 192){
            stats.contactHoldFreeze192++;
            if(stats.samples.contactFreeze.length < 10) stats.samples.contactFreeze.push({tick:tick, round:roundNum, bot:b.id, x:Math.round(b.x), y:Math.round(b.y)});
          }
        } else st.holdRun = 0;

        // 4. Stale route no-progress (>64 ticks without moving 12px while having active non-holding path)
        if(!b.atPost && b.path && b.path.length && b.pathIdx < b.path.length && !b.holding){
          if(DM.hypot(b.x - st.stallAnchor.x, b.y - st.stallAnchor.y) >= 12){
            st.stallAnchor = {x:b.x, y:b.y, t:tick};
          } else if(tick - st.stallAnchor.t === 64){
            stats.routeStall64++;
          }
        } else st.stallAnchor = {x:b.x, y:b.y, t:tick};

        // 5. Stale epochBound task lingering >= 24 ticks after planEpoch change
        if(b.team === "T" && tick - epochSwitchTick >= 24 && tick - epochSwitchTick <= 48 && b._task && b._task.epoch != null && b._task.epoch !== curEpochT && st.epochFlagged !== curEpochT){
          st.epochFlagged = curEpochT;
          stats.staleEpochTasks++;
          if(stats.samples.staleEpoch.length < 10) stats.samples.staleEpoch.push({tick:tick, round:roundNum, bot:b.id, taskEpoch:b._task.epoch, teamEpoch:curEpochT, tag:b._task.tag});
        }
      }
    }

    var viols = (typeof DLOG !== "undefined" && DLOG.dec) ? DLOG.dec.violations : [];
    for(var vi = 0; vi < viols.length; vi++){
      var v = viols[vi];
      stats.violations[v.type] = (stats.violations[v.type] || 0) + 1;
      if(v.type === "LOOK_OWNER_CONFLICT" && stats.samples.ownerConflict.length < 10) stats.samples.ownerConflict.push(v);
    }
    return stats;
  })()`);
}

module.exports = { scanMatchAnomalies, createIsoCore };

if (require.main === module) {
  const args = process.argv.slice(2);
  let map = "mirage", seed = 120, ticks = 12000;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--map" && args[i + 1]) map = args[++i];
    else if (args[i] === "--seed" && args[i + 1]) seed = +args[++i] || 120;
    else if (args[i] === "--ticks" && args[i + 1]) ticks = +args[++i] || 12000;
  }
  console.log(JSON.stringify(scanMatchAnomalies(map, seed, ticks), null, 2));
}
