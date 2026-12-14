#!/usr/bin/env node
"use strict";
/**
 * Read-only аудит 4518 ppSmokeDeclined (Блок 7.7):
 * Измеряет число вызовов и CPU-стоимость tPostplantImprovSmoke / postplantSmokeFeasible / nadeSolve,
 * разделяет уникальные ситуации и точные повторы неизменившихся условий,
 * проверяет срабатывания NADE_TICK.cut и влияние на бюджет других подсистем гранат.
 */
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const out = {
    maps: [
      { map: "mirage", seed: 100, ticks: 120000 },
      { map: "ancient", seed: 120, ticks: 120000 }
    ],
    outPath: path.join(ROOT, "rebuild", "v654-audit", "match100", "BLOCK7_7_BASE491_PPSMOKE.json")
  };
  for (const a of argv) {
    if (a.startsWith("--ticks=")) {
      const t = Math.max(1000, parseInt(a.slice(8), 10) || 120000);
      out.maps.forEach(m => { m.ticks = t; });
    } else if (a.startsWith("--out=")) {
      out.outPath = path.resolve(ROOT, a.slice(6));
    }
  }
  return out;
}

function runMapPpAudit(mapName, seed, maxTicks) {
  const corePath = path.join(ROOT, "dist", `core-${mapName}.js`);
  globalThis.__perfNow = () => performance.now();
  const ev = load(corePath);
  const tStart = Date.now();
  const res = JSON.parse(ev(`(function(){
    var nowFn = globalThis.__perfNow;
    freshMatch(${seed});
    var S = {
      tBrainCalls: 0, tBrainMs: 0,
      ppImprovCalls: 0, ppImprovMs: 0,
      ppFeasCalls: 0, ppFeasMs: 0, ppFeasTrue: 0, ppFeasFalse: 0, ppFeasCutExit: 0,
      ppSolveCalls: 0, ppSolveMs: 0,
      nadeCutTicks: 0, nadeCutInPpTick: 0,
      otherNadeBlockedByPpCut: 0,
      uniqueCoarse: 0, exactRepeatCalls: 0,
      uniqueDeclinedCoarse: 0, exactRepeatDeclinedCalls: 0,
      declinedTotal: 0,
      sampleExactRepeats: []
    };
    var seenCoarse = new Set(), seenExact = new Set();
    var seenDeclCoarse = new Set(), seenDeclExact = new Set();
    var inPpFeas = 0;
    var ppCutThisTick = false;

    function wrap(name, beforeFn, afterFn){
      var orig = eval(name);
      if (typeof orig !== "function") return;
      eval(name + " = function(){ var t0 = nowFn(); if(beforeFn) beforeFn.apply(this, arguments); var r = orig.apply(this, arguments); if(afterFn) afterFn.call(this, r, nowFn() - t0, arguments); return r; };");
    }

    function smokesSig(){
      if (typeof smokes === "undefined" || !Array.isArray(smokes)) return "0";
      return smokes.length + ":" + smokes.map(function(s){ return s ? (Math.round(s.x) + "," + Math.round(s.y)) : ""; }).join(";");
    }

    wrap("tBrain", function(){ S.tBrainCalls++; }, function(r, dt){ S.tBrainMs += dt; });
    wrap("tPostplantImprovSmoke", function(){ S.ppImprovCalls++; ppCutThisTick = false; }, function(r, dt){
      S.ppImprovMs += dt;
      if (typeof NADE_TICK !== "undefined" && NADE_TICK && NADE_TICK.cut) ppCutThisTick = true;
    });
    wrap("nadeSolve", function(){ if (inPpFeas > 0) S.ppSolveCalls++; }, function(r, dt){ if (inPpFeas > 0) S.ppSolveMs += dt; });
    wrap("postplantSmokeFeasible", function(smb, ptSm){
      inPpFeas++;
      S.ppFeasCalls++;
    }, function(resVal, dt, args){
      inPpFeas--;
      S.ppFeasMs += dt;
      var cutNow = !!(typeof NADE_TICK !== "undefined" && NADE_TICK && NADE_TICK.cut);
      if (cutNow && !resVal) S.ppFeasCutExit++;
      if (resVal) S.ppFeasTrue++; else S.ppFeasFalse++;

      var smb = args && args[0], ptSm = args && args[1];
      if (smb && ptSm) {
        var zB = smb.z != null ? smb.z : 0;
        var spd = Math.hypot(smb.vx || 0, smb.vy || 0);
        var smSig = smokesSig();
        var cKey = roundNum + ":" + smb.id + ":" + Math.round(smb.x / 16) + "," + Math.round(smb.y / 16) + "," + Math.round(zB / 16) + ":" + (!!smb.crouching) + ":" + (spd > 5 ? 1 : 0) + ":" + Math.round(ptSm.x) + "," + Math.round(ptSm.y) + ":sm" + (Array.isArray(smokes) ? smokes.length : 0);
        var eKey = roundNum + ":" + smb.id + ":" + smb.x.toFixed(1) + "," + smb.y.toFixed(1) + "," + zB.toFixed(1) + ":" + (smb.vx || 0).toFixed(1) + "," + (smb.vy || 0).toFixed(1) + ":" + (!!smb.crouching) + ":" + Math.round(ptSm.x) + "," + Math.round(ptSm.y) + "," + Math.round(ptSm.z || 0) + ":sm" + smSig;
        if (!seenCoarse.has(cKey)) { seenCoarse.add(cKey); S.uniqueCoarse++; }
        if (seenExact.has(eKey)) {
          S.exactRepeatCalls++;
          if (S.sampleExactRepeats.length < 10) S.sampleExactRepeats.push({ tick: tick, round: roundNum, bot: smb.id, res: !!resVal, cut: cutNow });
        } else {
          seenExact.add(eKey);
        }
        if (!resVal && !cutNow) {
          if (!seenDeclCoarse.has(cKey)) { seenDeclCoarse.add(cKey); S.uniqueDeclinedCoarse++; }
          if (seenDeclExact.has(eKey)) S.exactRepeatDeclinedCalls++;
          else seenDeclExact.add(eKey);
        }
      }
    });

    if (typeof ctNadeBrains === "function") {
      wrap("ctNadeBrains", null, function(){
        if (ppCutThisTick && typeof NADE_TICK !== "undefined" && NADE_TICK && NADE_TICK.cut) S.otherNadeBlockedByPpCut++;
      });
    }

    var accDecl = 0;
    if (typeof simEvOn === "function") {
      simEvOn("resetNades", function(ph, A){
        if (ph === "in" && A && A[0]) accDecl += (A[0].ppSmokeDeclined || 0);
      });
    }

    var executedTicks = 0;
    for (var i = 0; i < ${maxTicks}; i++) {
      stepTick();
      executedTicks++;
      if (typeof NADE_TICK !== "undefined" && NADE_TICK && NADE_TICK.cut) {
        S.nadeCutTicks++;
        if (ppCutThisTick) S.nadeCutInPpTick++;
      }
      ppCutThisTick = false;
      if (roundState === "matchover" || matchNum !== ${seed}) break;
    }
    var curDecl = (typeof nadeFlags !== "undefined" && nadeFlags && nadeFlags.ppSmokeDeclined) ? nadeFlags.ppSmokeDeclined : 0;
    S.declinedTotal = accDecl + curDecl;
    return JSON.stringify({
      map: "${mapName}", seed: ${seed}, maxTicks: ${maxTicks}, executedTicks: executedTicks, rounds: roundNum,
      tBrainCalls: S.tBrainCalls,
      tBrainMs: +S.tBrainMs.toFixed(2),
      ppImprovCalls: S.ppImprovCalls,
      ppImprovMs: +S.ppImprovMs.toFixed(2),
      ppFeasCalls: S.ppFeasCalls,
      ppFeasMs: +S.ppFeasMs.toFixed(2),
      ppFeasShareOfTBrainPct: S.tBrainMs > 0 ? +(100 * S.ppFeasMs / S.tBrainMs).toFixed(3) : 0,
      ppFeasTrue: S.ppFeasTrue,
      ppFeasFalse: S.ppFeasFalse,
      ppFeasCutExit: S.ppFeasCutExit,
      ppSolveCalls: S.ppSolveCalls,
      ppSolveMs: +S.ppSolveMs.toFixed(2),
      declinedTotal: S.declinedTotal,
      uniqueCoarse: S.uniqueCoarse,
      exactRepeatCalls: S.exactRepeatCalls,
      exactRepeatSharePct: S.ppFeasCalls > 0 ? +(100 * S.exactRepeatCalls / S.ppFeasCalls).toFixed(2) : 0,
      uniqueDeclinedCoarse: S.uniqueDeclCoarse,
      exactRepeatDeclinedCalls: S.exactRepeatDeclinedCalls,
      exactRepeatDeclinedSharePct: S.ppFeasFalse > 0 ? +(100 * S.exactRepeatDeclinedCalls / S.ppFeasFalse).toFixed(2) : 0,
      nadeCutTicks: S.nadeCutTicks,
      nadeCutInPpTick: S.nadeCutInPpTick,
      otherNadeBlockedByPpCut: S.otherNadeBlockedByPpCut,
      sampleExactRepeats: S.sampleExactRepeats
    });
  })()`));
  res.wallMs = Date.now() - tStart;
  return res;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const runs = args.maps.map(m => runMapPpAudit(m.map, m.seed, m.ticks));
  const out = {
    schema: "v654-ppsmoke-audit-v1",
    generatedAt: new Date().toISOString(),
    runs
  };
  fs.mkdirSync(path.dirname(args.outPath), { recursive: true });
  fs.writeFileSync(args.outPath, JSON.stringify(out, null, 2) + "\n", "utf8");
  console.log("WROTE:", path.relative(ROOT, args.outPath));
  console.log(JSON.stringify(runs.map(r => ({
    map: r.map, seed: r.seed, rounds: r.rounds, ticks: r.executedTicks,
    tBrainMs: r.tBrainMs, ppFeasCalls: r.ppFeasCalls, ppFeasMs: r.ppFeasMs, sharePct: r.ppFeasShareOfTBrainPct,
    ppSolveCalls: r.ppSolveCalls, ppSolveMs: r.ppSolveMs,
    declinedTotal: r.declinedTotal, uniqueCoarse: r.uniqueCoarse,
    exactRepeatCalls: r.exactRepeatCalls, exactRepeatSharePct: r.exactRepeatSharePct,
    uniqueDeclinedCoarse: r.uniqueDeclinedCoarse, exactRepeatDeclinedCalls: r.exactRepeatDeclinedCalls,
    nadeCutInPpTick: r.nadeCutInPpTick, otherNadeBlockedByPpCut: r.otherNadeBlockedByPpCut
  })), null, 2));
}

main();
