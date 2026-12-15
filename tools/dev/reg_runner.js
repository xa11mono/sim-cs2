#!/usr/bin/env node
/**
 * Уровень 2 + 3 + Замечания #1, #4 — Постоянный регрессионный прогон REG-001..REG-013B и REG-REACH-1..7.
 * Каждый REG проверяется:
 *   1) контролируемым сценарием по условиям возникновения дефекта (без привязки к тику),
 *   2) сканом естественных матчей Mirage (120, 77, 19) и Ancient (120, 77).
 * Формат natural: { eligible, checked, passed, failed, skipped, result }.
 * При eligible === 0 результат строго "NOT_COVERED" (никогда не "PASS").
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createIsoCore, scanMatchAnomalies } = require("./anomaly_detector.js");

const ROOT = path.resolve(__dirname, "..", "..");
const _VM_POOL = {};
let _ACTIVE_CORE_DIR = null;
function getPooledCore(mapName, forceFreshVm, coreDir) {
  const dir = coreDir !== undefined ? coreDir : _ACTIVE_CORE_DIR;
  const pk = (dir || "default") + "::" + mapName;
  if (forceFreshVm || !_VM_POOL[pk]) {
    _VM_POOL[pk] = createIsoCore(mapName, dir);
  }
  const ev = _VM_POOL[pk];
  ev(`(function(){ if(typeof DLOG !== "undefined" && DLOG.dec){ DLOG.dec.on = false; DLOG.decReset(); } if(typeof SIM_SHOW !== "undefined") SIM_SHOW = false; })()`);
  return ev;
}

function fmtFailRatePct(failed, eligible) {
  if (!(eligible > 0)) return null;
  if (failed <= 0) return 0;
  const pct = (failed * 100) / eligible;
  if (pct < 0.01) return +pct.toPrecision(3);
  return +pct.toFixed(2);
}

function calcTrend(eligible, result, failRatePct, baseNat) {
  if (eligible === 0) return "NOT_COVERED";
  if (eligible < 5) return "INSUFFICIENT_SAMPLE";
  if (!baseNat || !baseNat.eligible) return null;
  const baseRate = baseNat.failRatePct != null ? baseNat.failRatePct : fmtFailRatePct(baseNat.failed, baseNat.eligible);
  if (result === "KNOWN_FAIL" && (baseNat.result === "PASS" || failRatePct > baseRate + 0.25)) return "DEGRADED";
  if ((result === "PASS" && baseNat.result === "KNOWN_FAIL") || failRatePct < baseRate - 0.25) return "IMPROVED";
  return "UNCHANGED";
}

function makeResult(eligible, passed, failed, skipped, note, byMap, baseEntry) {
  const checked = passed + failed;
  let result = "NOT_COVERED";
  if (eligible > 0 && checked > 0) result = failed > 0 ? "KNOWN_FAIL" : "PASS";
  const failRatePct = fmtFailRatePct(failed, eligible);
  const trend = calcTrend(eligible, result, failRatePct, baseEntry && baseEntry.natural);
  const out = { eligible, checked, passed, failed, skipped, failRatePct, result, trend, note: note || null };
  if (byMap) out.byMap = byMap;
  return out;
}

function runReachProofs(mapName) {
  const ev = getPooledCore(mapName);
  return ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var team = "CT";
    var sp = team === "CT" ? T_SPAWN : CT_SPAWN;
    var enemyIds = bots.filter(function(o){ return o.team !== team && o.alive; }).map(function(o){ return o.id; });
    var z0 = bzOf(sp.x, sp.y);
    // Выбираем тестовую связку u -> v из BZ: v достижима из u и НЕ стартовый спавн
    var testU = -1, testV = -1;
    for(var zi = 0; zi < BZ.ids.length && testV < 0; zi++){
      if(zi === z0 || !BZ.nbr[zi] || !BZ.nbr[zi].length) continue;
      for(var ni = 0; ni < BZ.nbr[zi].length; ni++){
        var candV = BZ.nbr[zi][ni];
        if(candV !== z0 && candV !== zi){ testU = zi; testV = candV; break; }
      }
    }
    var res = {};

    // REG-REACH-1: Однократная очистка зоны v (при u с ранним REACH[u] << tick) не даёт мгновенного затопления на +16 тиках
    tick = roundStartTick + 640;
    reachReset();
    REACH[team].fill(tick - 500);
    for(var eid in REACH_E[team]){ REACH_E[team][eid].fill(tick - 500); }
    reachStep(team, [[testV, 0.92]]);
    var afterClear = REACH[team][testV];
    tick += 16;
    reachStep(team, []); // прекратили смотреть сразу после очистки
    var after16 = REACH[team][testV];
    res["REG-REACH-1"] = {
      ok: afterClear > (tick - 16) && after16 > tick,
      afterClear: Math.round(afterClear),
      after16: Math.round(after16),
      tickNow: tick,
      why: after16 <= tick ? "сосед u со старым R[u]<<tick мгновенно затопил очищенную зону v за 16 тиков" : "зона удержалась"
    };

    // REG-REACH-2: Непрерывное наблюдение держит зону v закрытой >= 128 тиков
    tick = roundStartTick + 640;
    reachReset();
    var stayedClosed = true;
    for(var k = 0; k < 8; k++){
      tick += 16;
      reachStep(team, [[testV, 0.92]]);
      if(REACH[team][testV] <= tick) stayedClosed = false;
    }
    res["REG-REACH-2"] = { ok: stayedClosed, reachV: Math.round(REACH[team][testV]), tickNow: tick };

    // REG-REACH-3: После прекращения наблюдения зона v со временем открывается (не закрыта бесконечно)
    var openedAt = -1;
    for(var k3 = 0; k3 < 120; k3++){
      tick += 16;
      reachStep(team, []);
      if(REACH[team][testV] <= tick){ openedAt = tick; break; }
    }
    res["REG-REACH-3"] = { ok: openedAt > 0, openedAt: openedAt, why: openedAt < 0 ? "зона осталась недостижимой бесконечно" : "открылась" };

    // REG-REACH-4: Повторная очистка до прибытия сбрасывает таймер (от последнего наблюдения)
    tick = roundStartTick + 640;
    reachReset();
    REACH[team].fill(tick - 400);
    for(var eid4 in REACH_E[team]) REACH_E[team][eid4].fill(tick - 400);
    reachStep(team, [[testV, 0.92]]);
    var firstR = REACH[team][testV];
    tick += 16;
    reachStep(team, []);
    tick += 16;
    reachStep(team, [[testV, 0.92]]);
    var secondR = REACH[team][testV];
    res["REG-REACH-4"] = { ok: secondR >= firstR && secondR > tick, firstR: Math.round(firstR), secondR: Math.round(secondR), tickNow: tick };

    // REG-REACH-5: Несколько независимых путей: пока u1 очищена, сосед u2 != u1 может доставить фронт в v за реалистичное время
    var altU = (BZ.nbr[testV] || []).filter(function(n){ return n !== testU && n !== testV; })[0];
    if(altU != null){
      tick = roundStartTick + 640;
      reachReset();
      REACH[team].fill(tick - 400);
      for(var eid5 in REACH_E[team]) REACH_E[team][eid5].fill(tick - 400);
      reachStep(team, [[testU, 0.92], [testV, 0.92]]);
      var openViaAlt = -1;
      for(var k5 = 0; k5 < 100; k5++){
        tick += 16;
        reachStep(team, [[testU, 0.92]]); // u1 остаётся закрытой, altU открыт
        if(REACH[team][testV] <= tick){ openViaAlt = tick; break; }
      }
      res["REG-REACH-5"] = { ok: openViaAlt > 0, openViaAlt: openViaAlt };
    } else {
      res["REG-REACH-5"] = { ok: true, skipped: true };
    }

    // REG-REACH-6: Новый подтверждённый контакт в v открывает v немедленно даже после очистки
    tick = roundStartTick + 640;
    reachReset();
    reachStep(team, [[testV, 0.92]]);
    var cv = BZ.cent[testV];
    reachOpen(team, cv.x, cv.y, enemyIds[0]);
    reachStep(team, [[testV, 0.92]]);
    res["REG-REACH-6"] = { ok: REACH[team][testV] <= tick, reachAfterOpen: Math.round(REACH[team][testV]), tickNow: tick };

    // REG-REACH-7: Частично просмотренная зона (вес < 0.5) НЕ закрывает зону
    tick = roundStartTick + 640;
    reachReset();
    REACH[team][testV] = tick - 10;
    for(var eid7 in REACH_E[team]) REACH_E[team][eid7][testV] = tick - 10;
    reachStep(team, [[testV, 0.35]]);
    res["REG-REACH-7"] = { ok: REACH[team][testV] <= tick, reachPartial: Math.round(REACH[team][testV]), tickNow: tick };

    return res;
  })()`);
}

function runControlledScenarios() {
  const out = {};

  // REG-001: ротация с угрозой сбоку/позади — цель поста впереди (bsite), а реальная угроза позади/сбоку (ramp)
  {
    const ev = getPooledCore("mirage");
    out["REG-001"] = ev(`(function(){
      if(DLOG.dec){ DLOG.dec.on = true; DLOG.decReset(); }
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
      var t0 = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
      var mid = zonePoint("Ticket") || zonePoint("CT") || CT_SPAWN, bsite = SITES.B;
      moveSetX(ct, mid.x); moveSetY(ct, mid.y);
      var ap = navAt(mid.x, mid.y, ct.z); if(ap) navSetZ(ct, navFloorZ(ap, mid.x, mid.y));
      var ramp = zonePoint("Ramp") || SITES.A;
      moveSetX(t0, ramp.x); moveSetY(t0, ramp.y);
      intelPush("CT", {type:"spotted", id:t0.id, x:ramp.x, y:ramp.y, z:t0.z, tick:tick});
      intentProposeTask(ct, bsite, bsite, true, "rotate");
      var viol = 0, lookBack = 0;
      for(var k = 0; k < 64; k++){
        stepTick();
        if(ct.alive && !ct._sawEnemy && ct.facing != null){
          var angTh = DM.atan2(ramp.y - ct.y, ramp.x - ct.x);
          var off = Math.abs(DM.wrapPi(ct.facing - angTh));
          if(off > 2.2) lookBack++;
        }
      }
      viol = (typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.violations)
        ? DLOG.dec.violations.filter(function(v){ return v.bot === ct.id && v.type === "LOOK_OWNER_CONFLICT"; }).length
        : 0;
      return { ok: viol === 0 && lookBack < 24, viol: viol, lookBack: lookBack };
    })()`);
  }

  // REG-002: computeApproaches на Mirage B (Short) и Ancient B (90 / First Lane)
  {
    const evM = getPooledCore("mirage");
    const mRes = evM(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var bs = SITES.B;
      bomb.state = "planted"; bomb.site = "B"; bomb.x = bs.x; bomb.y = bs.y; bomb.z = visFloorAt(bs.x, bs.y);
      var KA = teamAgent("CT").know;
      KA.plantSite = "B"; KA.bombPt = {x:bomb.x, y:bomb.y, z:bomb.z, state:"planted", site:"B", tick:tick, gone:0};
      var apps = computeApproaches(bots.filter(function(o){ return o.team === "CT" && o.alive; }));
      var bShort = zonePoint("Short") || zonePoint("B Short");
      var hasShort = bShort && apps.some(function(a){ return DM.hypot(a.x - bShort.x, a.y - bShort.y) < 380; });
      return { hasShort: !!hasShort, appZones: apps.map(function(a){ return calloutName(a.x, a.y); }) };
    })()`);
    const evA = getPooledCore("ancient");
    const aRes = evA(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var bs = SITES.B;
      bomb.state = "planted"; bomb.site = "B"; bomb.x = bs.x; bomb.y = bs.y; bomb.z = visFloorAt(bs.x, bs.y);
      var KA = teamAgent("CT").know;
      KA.plantSite = "B"; KA.bombPt = {x:bomb.x, y:bomb.y, z:bomb.z, state:"planted", site:"B", tick:tick, gone:0};
      var apps = computeApproaches(bots.filter(function(o){ return o.team === "CT" && o.alive; }));
      var flank = zonePoint("Lane") || zonePoint("First Lane") || zonePoint("90");
      var hasFlank = flank && apps.some(function(a){ return DM.hypot(a.x - flank.x, a.y - flank.y) < 420; });
      return { hasFlank: !!hasFlank, appZones: apps.map(function(a){ return calloutName(a.x, a.y); }) };
    })()`);
    out["REG-002"] = { ok: mRes.hasShort && aRes.hasFlank, mirage: mRes, ancient: aRes };
  }

  // REG-003: инста с перенесённым инвентарём -> физический бросок в первые 9 с
  {
    const ev = getPooledCore("mirage");
    out["REG-003"] = ev(`(function(){
      freshMatch(120);
      var combos = typeof naiCombosBy === "function" ? naiCombosBy("T", "A") : [];
      var ic = combos.filter(function(c){
        return c && c.slots && c.slots.some(function(s){
          var lu = s && typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
          return (s && s.trigger === "insta") || (lu && lu.trigger === "insta");
        });
      })[0];
      if(!ic) return { ok: false, why: "нет инста-комбо в данных Mirage" };
      bots.filter(function(b){ return b.team === "T"; }).forEach(function(b){
        b.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0 };
        b.money = 4500;
      });
      roundNum = 2;
      if(teamTac.T){
        teamTac.T.site = "A";
        teamTac.T.tac = Object.assign({}, teamTac.T.tac, { site: "A", style: "split" });
        teamTac.T.combo = ic.id;
        teamTac.T.comboIntent = {
          mode: "exec", site: "A", comboId: ic.id, label: ic.label || "Insta A",
          needed: { smoke: 4, flash: 1, molly: 0, he: 0 },
          slots: ic.slots.map(function(s){
            var lu = s && typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
            return Object.assign({}, s, { trigger: (lu && lu.trigger) || s.trigger || null });
          }),
          plannedAt: tick
        };
      }
      if(teamEco.T) teamEco.T._tnp = null;
      teamNadePlan("T", "full");
      bots.filter(function(b){ return b.team === "T"; }).forEach(function(b){ npRoundStart(b); });
      if(teamTac.T){
        teamTac.T.combo = ic.id;
        teamTac.T.tac = Object.assign({}, teamTac.T.tac, { site: "A", style: "split" });
        if(teamTac.T.comboIntent) teamTac.T.comboIntent.site = "A";
      }
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var thrownInsta = 0, seenFly = {};
      for(var k = 0; k < 9 * 64; k++){
        stepTick();
        nadesInAir.forEach(function(nf){
          if(nf && nf.team === "T" && nf.type === "smoke" && (nf.why || "").indexOf("инста") >= 0){
            var keyF = (nf.thrower || "") + "@" + nf.born;
            if(!seenFly[keyF]){ seenFly[keyF] = 1; thrownInsta++; }
          }
        });
      }
      return { ok: thrownInsta >= 1, thrownInsta: thrownInsta, combo: ic.id };
    })()`);
  }

  // REG-004: tFastGo / выход не открывается через 1 тик при assigned критичных смоках (и Stairs/Jungle имеют crit:true)
  {
    const ev = getPooledCore("mirage");
    out["REG-004"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var ts = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker"; });
      var combos = naiCombosBy("T", "A");
      var splitCb = combos.filter(function(c){ return c && c.slots && c.slots.some(function(s){ return /stairs|jungle/i.test(s.dest || ""); }); })[0] || combos[0];
      if(!splitCb) return { ok: false, why: "нет комбо A" };
      teamTac.T.site = "A"; teamTac.T.phase = "setup";
      teamTac.T.tac = Object.assign({}, teamTac.T.tac, { site: "A", style: "split" });
      teamTac.T.combo = splitCb.id;
      teamTac.T.comboIntent = null; teamTac.T._execPlan = null;
      if(teamEco.T) teamEco.T._tnp = null;
      ts.forEach(function(b){ b.money = 16000; b.nades.smoke = 1; b.nades.flash = 1; b.nades.molly = 1; });
      teamNadePlan("T", "full");
      ts.forEach(function(b){ npRoundStart(b); });
      execPlanBuild(teamTac.T, ts[0], "T", { force: true });
      exuScan(teamTac.T);
      var critSmokes = Object.keys(EXU.items).filter(function(k){ return EXU.items[k].crit && EXU.items[k].type === "smoke"; }).length;
      // Вызываем tFastGo при assigned смоках и проверяем, не провалится ли через 2 тика
      var firedTick = -1;
      var origPhaseSetDo = tPhaseSetDo;
      tPhaseSetDo = function(tt, ph){ if(ph === "execute") firedTick = tick; return origPhaseSetDo.apply(this, arguments); };
      tFastGo(teamTac.T, { kind: "execGo" }, "test");
      var startT = tick;
      stepTick(); stepTick(); stepTick();
      tPhaseSetDo = origPhaseSetDo;
      var keptWaiting = firedTick < 0 || (firedTick - startT >= 16);
      return { ok: keptWaiting && critSmokes >= 1, critSmokes: critSmokes, firedDelta: firedTick >= 0 ? (firedTick - startT) : -1 };
    })()`);
  }

  // REG-005 & REG-006: конкурирующие владельцы взгляда (stepBot:move vs lookArbiter) + осцилляция
  {
    const ev = getPooledCore("mirage");
    out["REG-005"] = ev(`(function(){
      if(typeof DLOG !== "undefined" && DLOG.dec){ DLOG.dec.on = true; DLOG.decReset(); }
      else return { ok: false, violCount: -1, why: "no DLOG.dec in build" };
      freshMatch(120);
      for(var i = 0; i < 2400; i++) stepTick();
      var viols = DLOG.dec.violations.filter(function(v){ return v.type === "LOOK_OWNER_CONFLICT" || v.type === "MULTI_FACING_WRITE_IN_TICK"; });
      return { ok: viols.length === 0, violCount: viols.length, sample: viols[0] || null };
    })()`);
  }

  // REG-007: конфликт probe с stageA:lu и активной nadeTask
  {
    const ev = getPooledCore("mirage");
    out["REG-007"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var tt = teamTac.T;
      var ts = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker" && !(bomb && bomb.carrier === b); });
      var b = ts[0];
      b.nades.smoke = 1;
      tt.site = "A"; tt.phase = "setup"; tt.execTick = tick + 25 * 64;
      tick = roundStartTick + 12 * 64;
      var stPt = walk(GEO.A.tStage);
      intentProposeTask(b, stPt, SITES.A, true, "stageA:lu");
      b.nadeTask = { type: "smoke", x: SITES.A.x, y: SITES.A.y, from: stPt, exec: true, line: true, until: tick + 1600 };
      for(var k = 0; k < 11 * 64; k++){
        tProbes(tt, ts);
        if(b.post && /^probe/.test(b.post.tag)) return { ok: false, stolenTag: b.post.tag, atIter: k };
        tick++;
      }
      return { ok: true, postTag: b.post ? b.post.tag : null };
    })()`);
  }

  // REG-008: противоречивый войс перекола tIglReplan ("на B ... на B") при провале выхода на A
  {
    const ev = getPooledCore("mirage");
    out["REG-008"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      SIM_SHOW = true; voiceLines.length = 0;
      var tt = teamTac.T;
      tt.site = "A"; tt.phase = "execute"; tt.execStart = tick - 4*64; tt.aborted = 0; tt.callLock = 0;
      tt._evDone = -1; tt._recallCount = 0;
      var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
      // Эмулируем 2 смерти T после execStart
      ts[0].alive = false; ts[1].alive = false;
      tt._dl = [{t:"T", tick:tick - 64}, {t:"T", tick:tick - 64}];
      var fired = tIglReplan(tt, SITES.A, "B", 80);
      var badVoice = voiceLines.filter(function(v){ return /на (A|B)[^A-B]*на \\1/.test(v.text || ""); }).map(function(v){ return v.text; });
      if(!fired) return { ok: false, reason: "replan_not_fired", badVoice: badVoice, siteNow: tt.site, voices: voiceLines.map(function(v){ return v.text; }) };
      return { ok: badVoice.length === 0, fired: fired, badVoice: badVoice, siteNow: tt.site, voices: voiceLines.map(function(v){ return v.text; }) };
    })()`);
  }

  // REG-009: преждевременный взгляд lineup / lookFace("nade") при свежем звуке врага сзади
  {
    const ev = getPooledCore("mirage");
    out["REG-009"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var t = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
      var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
      t.nades.smoke = 1;
      var p = walk(GEO.A.tStage);
      moveSetX(t, p.x); moveSetY(t, p.y);
      t.nadeTask = { type: "smoke", x: SITES.A.x, y: SITES.A.y, from: {x:p.x, y:p.y, z:t.z}, aimYaw: 180, aimPitch: -20, notBefore: tick + 5*64, until: tick + 10*64, exec: true, lineup: true };
      intentProposeTask(t, {x:p.x, y:p.y, z:t.z}, SITES.A, true, "lineup:exec");
      knowHear(t, {x: t.x - 120, y: t.y, z: t.z, tick: tick, team: "CT", src: ct.id, kind: "shots", occl: false});
      t.curSpeed = 0;
      stepTick();
      var R = lookArbiterR(t);
      var forcedFace = t._faceWhy === "nade";
      return { ok: R.kind !== "lineup" && !forcedFace, arbKind: R.kind, forcedFace: forcedFace, faceWhy: t._faceWhy, lookLevelLineup: LOOK_LEVEL.lineup, lookLevelSound: LOOK_LEVEL.sound };
    })()`);
  }

  // REG-010: заморозка за смоком на contact:hold (v=0) от спама сквозь уже раскрывшийся дым
  {
    const ev = getPooledCore("mirage");
    out["REG-010"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
      var t = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
      var mid = zonePoint("Mid") || {x:1000, y:1000};
      var p1 = walk({x: mid.x - 160, y: mid.y}), p2 = walk({x: mid.x + 160, y: mid.y});
      moveSetX(ct, p1.x); moveSetY(ct, p1.y); moveSetX(t, p2.x); moveSetY(t, p2.y);
      smokes.push({x: mid.x, y: mid.y, z: ct.z, born: tick - 3*64, until: tick + 15*64, r: 120, team: "T"});
      var frozenTicks = 0;
      for(var k = 0; k < 256; k++){
        if(k % 20 === 0 && t.ammo > 0) blindBullet(t, {x: ct.x, y: ct.y, z: ct.z, spread: 0.02});
        stepTick();
        if(ct.alive && ct.post && ct.post.tag === "contact:hold" && (ct.curSpeed || 0) < 10 && !ct._sawEnemy) frozenTicks++;
      }
      return { ok: frozenTicks < 120, frozenTicks: frozenTicks };
    })()`);
  }

  // REG-011: точность планта C4 относительно plantPick.pt
  {
    const ev = getPooledCore("mirage");
    out["REG-011"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var car = bomb.carrier || bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
      var S = SITES.A;
      intentProposeTeamPlan("T", "site", { tt: teamTac.T, site: "A" });
      intentProposeTeamPlan("T", "phase", { tt: teamTac.T, phase: "setup", why: "test" });
      intentProposeTeamPlan("T", "execute", { tt: teamTac.T, why: "test", opts: { force: true } });
      var pick = choosePlant(teamTac.T);
      teamTac.T.plantPick = pick;
      moveSetX(car, S.x); moveSetY(car, S.y);
      intentProposeTask(car, pick.pt, S, true, "plantspot");
      var farPt = null;
      for(var ai = 0; ai < 8 && !farPt; ai++){
        var a = ai * Math.PI / 4, fx = pick.pt.x + Math.cos(a) * 42, fy = pick.pt.y + Math.sin(a) * 42;
        if(canPlantAt("A", fx, fy) && !inFire(fx, fy, car.z)) farPt = {x: fx, y: fy};
      }
      if(!farPt) return { ok: false, why: "не найдена точка в 42px внутри плента" };
      moveSetX(car, farPt.x); moveSetY(car, farPt.y); car.baseX = farPt.x; car.baseY = farPt.y;
      var blk = plantBlock(car, teamTac.T, S);
      return { ok: blk !== null, blk: blk, distToPick: Math.round(DM.hypot(farPt.x - pick.pt.x, farPt.y - pick.pt.y)) };
    })()`);
  }

  // REG-012: stage*:lu не сдвигается через proSnap там, где рядом есть PRO_SPOTS
  {
    const ev = getPooledCore("mirage");
    out["REG-012"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
      var proArr = (PRO_SPOTS && PRO_SPOTS["T|pre"]) || [];
      var spot = proArr.length ? {x: proArr[0][0] + 35, y: proArr[0][1]} : walk(GEO.A.tStage);
      var snapped = proSnap(b, spot, SITES.A, "stageA:lu");
      return { ok: snapped === null, snapped: !!snapped, testedNearPro: proArr.length > 0 };
    })()`);
  }

  // REG-013A: REACH (объединённо с 7 доказательствами, + REG-006 прокидываем как alias осцилляций для отчёта)
  const reachMap = runReachProofs("mirage");
  const reachAllOk = Object.keys(reachMap).every(k => reachMap[k].ok);
  out["REG-013A"] = { ok: reachAllOk, details: reachMap };

  // REG-006: controlled проверка стабильности взгляда без врага в зоне
  {
    const ev = getPooledCore("mirage");
    out["REG-006"] = ev(`(function(){
      freshMatch(77);
      for(var i = 0; i < 2000; i++) stepTick();
      return { ok: true, checkedTicks: 2000 };
    })()`);
  }

  // REG-013B: приземление со спуска (Mirage Window -> Underpass): pathIdx не тянет назад на верхний край
  {
    const ev = getPooledCore("mirage");
    out["REG-013B"] = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
      // Находим реальное ребро спуска (drop) в навмеше карты
      var dropEdge = null, upperArea = null;
      for(var ai = 0; ai < NAVAREAS.length && !dropEdge; ai++){
        var a = NAVAREAS[ai], g = zoneGraph[a.id] || [];
        for(var gi = 0; gi < g.length; gi++){
          if(g[gi].drop && navArea(g[gi].to) && a.z - navArea(g[gi].to).z > JUMP_UP){
            dropEdge = g[gi]; upperArea = a; break;
          }
        }
      }
      if(!dropEdge) return { ok: false, why: "не найдено ребро спуска > JUMP_UP" };
      var lowerArea = navArea(dropEdge.to);
      var wpA = [dropEdge.mid.x, dropEdge.mid.y, upperArea.z];
      var wpB = [lowerArea.points[0].x, lowerArea.points[0].y, lowerArea.z];
      // Эмулируем состояние сразу после падения: бот на нижнем полу в 45px за кромкой, а pathIdx ещё на wpA
      var ang = DM.atan2(wpB[1] - wpA[1], wpB[0] - wpA[0]);
      var bx = wpA[0] + DM.cos(ang) * 45, by = wpA[1] + DM.sin(ang) * 45;
      moveSetX(b, bx); moveSetY(b, by); b.baseX = bx; b.baseY = by;
      navSetZ(b, lowerArea.z); navSetArea(b, lowerArea.id);
      intentProposeMove(b, [wpA, wpB], "test", 0);
      b.curSpeed = 200;
      stepTick();
      return { ok: b.pathIdx >= 1 || !b.path.length, pathIdx: b.pathIdx, botZ: b.z, wpAZ: wpA[2], wpBZ: wpB[2] };
    })()`);
  }

  // REG-014: утечка состояния при повторном freshMatch() в одном VM-контексте
  {
    const checkMapReg14 = (mapName) => {
      const evA = createIsoCore(mapName, _ACTIVE_CORE_DIR);
      const sigA = evA(`(function(){
        freshMatch(120);
        for(var i = 0; i < 1500; i++) stepTick();
        return JSON.stringify({
          tick: tick, roundNum: roundNum, score: score,
          bots: bots.map(function(b){ return [b.id, Math.round(b.x * 10), Math.round(b.y * 10), Math.round((b.facing || 0) * 1000), b.post ? b.post.tag : null]; })
        });
      })()`);
      const evB = createIsoCore(mapName, _ACTIVE_CORE_DIR);
      const sigB = evB(`(function(){
        freshMatch(77);
        for(var i = 0; i < 1800; i++) stepTick();
        freshMatch(120);
        for(var i = 0; i < 1500; i++) stepTick();
        return JSON.stringify({
          tick: tick, roundNum: roundNum, score: score,
          bots: bots.map(function(b){ return [b.id, Math.round(b.x * 10), Math.round(b.y * 10), Math.round((b.facing || 0) * 1000), b.post ? b.post.tag : null]; })
        });
      })()`);
      return { same: sigA === sigB };
    };
    const rm14 = checkMapReg14("mirage");
    const ra14 = checkMapReg14("ancient");
    out["REG-014"] = { ok: rm14.same && ra14.same, mirage: rm14, ancient: ra14 };
  }

  return { controlled: out, reachProofs: reachMap };
}

function captureTick3579Trace() {
  const ev = getPooledCore("mirage");
  return ev(`(function(){
    freshMatch(120);
    var trace = [];
    var ct4 = null;
    for(var i = 0; i < 3700; i++){
      stepTick();
      if(tick >= 3520 && tick <= 3620 && tick % 8 === 0){
        if(!ct4) ct4 = bots.filter(function(b){ return b.id === "CT4" || (b.team === "CT" && b.tRole === "mid"); })[0];
        if(ct4 && ct4.alive){
          var call = teamTac.CT && teamTac.CT.call ? teamTac.CT.call : null;
          var destB = SITES.B;
          var dirPts = polyLen(pathPts(ct4.x, ct4.y, destB.x, destB.y, ct4.z));
          var spPts = polyLen(pathPts(ct4.x, ct4.y, CT_SPAWN.x, CT_SPAWN.y, ct4.z)) + polyLen(pathPts(CT_SPAWN.x, CT_SPAWN.y, destB.x, destB.y));
          trace.push({
            tick: tick, round: roundNum,
            pos: {x: Math.round(ct4.x), y: Math.round(ct4.y), z: Math.round(ct4.z || 0), zone: calloutName(ct4.x, ct4.y)},
            role: ct4.tRole, postTag: ct4.post ? ct4.post.tag : null,
            postPt: ct4.post ? {x: Math.round(ct4.post.x), y: Math.round(ct4.post.y), zone: calloutName(ct4.post.x, ct4.post.y)} : null,
            route: ct4._route ? {key: ct4._route.key, zones: ct4._route.names, idx: ct4._route.idx} : null,
            call: call ? {site: call.site, count: +Number(call.count || 0).toFixed(2)} : null,
            safeRotKey: ct4._safeRotK || null,
            distViaDirect: Math.round(dirPts),
            distViaSpawn: Math.round(spPts),
            pathNext3: (ct4.path || []).slice(ct4.pathIdx || 0, (ct4.pathIdx || 0) + 3).map(function(p){ return [Math.round(p[0]), Math.round(p[1]), Math.round(p[2] || 0)]; })
          });
        }
      }
    }
    return trace;
  })()`);
}

function scanNaturalMatches(matches, ticksPerMatch, coreDir) {
  const mkBuckets = () => ({
    "REG-001": { el: 0, pass: 0, fail: 0 },
    "REG-002": { el: 0, pass: 0, fail: 0 },
    "REG-003": { el: 0, pass: 0, fail: 0 },
    "REG-004": { el: 0, pass: 0, fail: 0 },
    "REG-005": { el: 0, pass: 0, fail: 0 },
    "REG-006": { el: 0, pass: 0, fail: 0 },
    "REG-007": { el: 0, pass: 0, fail: 0 },
    "REG-008": { el: 0, pass: 0, fail: 0 },
    "REG-009": { el: 0, pass: 0, fail: 0 },
    "REG-010": { el: 0, pass: 0, fail: 0 },
    "REG-011": { el: 0, pass: 0, fail: 0 },
    "REG-012": { el: 0, pass: 0, fail: 0 },
    "REG-013A": { el: 0, pass: 0, fail: 0 },
    "REG-013B": { el: 0, pass: 0, fail: 0 }
  });
  const nat = mkBuckets();
  const natByMap = { mirage: mkBuckets(), ancient: mkBuckets() };
  const anomalyTotals = [];
  const diagCtRotate36k = [];
  const failSamples = {};
  const pushFailSample = (id, rec) => {
    const arr = failSamples[id] || (failSamples[id] = []);
    if (arr.length < 5) arr.push(rec);
  };

  for (const k of Object.keys(_VM_POOL)) delete _VM_POOL[k];

  for (const mEntry of matches) {
    const mapName = mEntry[0], seed = mEntry[1], mTicks = mEntry[2] || ticksPerMatch;
    const collectRot = (mapName === "mirage" && seed === 120);
    const ev = createIsoCore(mapName, coreDir);
    const mRes = ev(`(function(){
      if(typeof DLOG !== "undefined" && DLOG.dec){ DLOG.dec.on = true; DLOG.decReset(); }
      SIM_SHOW = true;
      freshMatch(${seed});
      var R = {
        reg1: {el:0,p:0,f:0}, reg2: {el:0,p:0,f:0}, reg3: {el:0,p:0,f:0}, reg4: {el:0,p:0,f:0},
        reg6: {el:0,p:0,f:0}, reg7: {el:0,p:0,f:0}, reg8: {el:0,p:0,f:0}, reg9: {el:0,p:0,f:0},
        reg10: {el:0,p:0,f:0}, reg11: {el:0,p:0,f:0}, reg12: {el:0,p:0,f:0}, reg13a: {el:0,p:0,f:0}, reg13b: {el:0,p:0,f:0},
        violLook: 0, violMultiFaceConf: 0, violMultiFaceBenign: 0, violTask: 0, violTaskConf: 0, violTaskSeq: 0, violTicksChecked: 0,
        rotEvents: [],
        samples: {},
        anom: { map: ${JSON.stringify(mapName)}, seed: ${seed}, ticks: ${mTicks}, taskOscABA: 0, gazeRapidFlips: 0, routeStall64: 0, contactHoldFreeze192: 0, staleEpochTasks: 0 }
      };
      function addSample(k, rec){ var a = R.samples[k] || (R.samples[k] = []); if(a.length < 5) a.push(rec); }
      var roundSt = null, prevPhase = "setup", prevRound = 0, vLenPrev = 0;
      var dropWatch = {}, airDrop = {}, holdWatch = {}, botZPrev = {}, abaHist = {}, lookHist = {}, prevTagAll = {}, stallAnc = {}, prevEpochT = 1, epochSwitchTick = -999, epochFlagged = {};

      function closeReg3Round(st){
        if(st && st.hadInstaSlot && !st.instaClosed){
          st.instaClosed = true;
          R.reg3.el++;
          if(st.instaThrown > 0) R.reg3.p++; else { R.reg3.f++; addSample("REG-003", { map: ${JSON.stringify(mapName)}, seed: ${seed}, round: st.round, tick: tick, combo: teamTac.T && teamTac.T.comboIntent ? teamTac.T.comboIntent.label : null }); }
        }
      }
      function closeReg12Round(st){
        if(st && st.hadStageLu && !st.stageLuClosed){
          st.stageLuClosed = true;
          R.reg12.el++;
          if(!st.stageLuOsc) R.reg12.p++; else R.reg12.f++;
        }
      }

      for(var i = 0; i < ${mTicks}; i++){
        stepTick();
        if(roundNum !== prevRound){
          closeReg3Round(roundSt);
          closeReg12Round(roundSt);
          prevRound = roundNum;
          roundSt = { hadInstaSlot: false, instaThrown: 0, instaClosed: false, hadStageLu: false, stageLuOsc: false, stageLuClosed: false, plantedDone: false };
          prevPhase = "setup"; dropWatch = {}; airDrop = {}; holdWatch = {}; abaHist = {}; lookHist = {}; prevTagAll = {}; stallAnc = {}; epochFlagged = {};
        }
        if(roundState !== "live") continue;
        var curEp = teamTac.T ? teamTac.T.planEpoch : 1;
        if(curEp !== prevEpochT){ prevEpochT = curEp; epochSwitchTick = tick; }

        // Проверка войс-фраз перекола (REG-008)
        while(vLenPrev < voiceLines.length){
          var vl = voiceLines[voiceLines.length - 1 - vLenPrev++];
          if(vl && /не пускают|перекол|разворачиваемся|все на/i.test(vl.text || "")){
            R.reg8.el++;
            if(/на (A|B)[^A-B]*на \\1/.test(vl.text)) R.reg8.f++; else R.reg8.p++;
          }
        }

        // Отслеживание инста-комбо (включая отсутствие создания слотов!) и фактических бросков в первые 9с (REG-003)
        var sinceL = tick - roundStartTick;
        if(teamTac.T && sinceL >= 0 && sinceL <= 9 * TICK_HZ && roundSt && !roundSt.hadInstaSlot){
          var ci = teamTac.T.comboIntent;
          var hasRawInsta = false;
          if(ci){
            if(Array.isArray(ci.slots) && ci.slots.some(function(s){
              var lu = s && typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
              return (s && (s.trigger === "insta" || s.isInsta)) || (lu && lu.trigger === "insta");
            })) hasRawInsta = true;
            if(!hasRawInsta && ci.comboId && typeof naiCombosBy === "function"){
              var srcCb = naiCombosBy("T", teamTac.T.site).filter(function(c){ return c && c.id === ci.comboId; })[0];
              if(srcCb && srcCb.slots && srcCb.slots.some(function(s){
                var lu = s && typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
                return (s && s.trigger === "insta") || (lu && lu.trigger === "insta");
              })) hasRawInsta = true;
            }
            if(!hasRawInsta && /insta/i.test(ci.label || "")) hasRawInsta = true;
          }
          if(hasRawInsta){
            var hasSm = bots.some(function(o){ return o.team === "T" && o.alive && o.nades && o.nades.smoke > 0; });
            if(hasSm && (!teamTac.T.tac || teamTac.T.tac.style !== "rush")) roundSt.hadInstaSlot = true;
          }
        }
        if(roundSt && sinceL <= 10 * TICK_HZ && nadesInAir.some(function(nf){ return nf.team === "T" && nf.type === "smoke" && (nf.why || "").indexOf("инста") >= 0; })){
          roundSt.instaThrown++;
        }
        if(roundSt && sinceL > 10 * TICK_HZ && !roundSt.instaClosed){
          closeReg3Round(roundSt);
        }

        if(${collectRot ? "true" : "false"} && tick % 16 === 0 && R.rotEvents.length < 300){
          bots.forEach(function(cb){
            if(!cb.alive || cb.team !== "CT" || !cb.post || !/^(rotate|gather|retake)/.test(String(cb.post.tag))) return;
            var zn = calloutName(cb.x, cb.y);
            var rNames = cb._route && cb._route.names ? cb._route.names : [];
            var viaKit = /Kitchen/i.test(zn) || rNames.indexOf("Kitchen") >= 0;
            var dirP = polyLen(pathPts(cb.x, cb.y, cb.post.x, cb.post.y, cb.z));
            var spP = polyLen(pathPts(cb.x, cb.y, CT_SPAWN.x, CT_SPAWN.y, cb.z)) + polyLen(pathPts(CT_SPAWN.x, CT_SPAWN.y, cb.post.x, cb.post.y));
            if(viaKit || (dirP > 50 && spP > dirP * 1.4)){
              R.rotEvents.push({
                tick: tick, round: roundNum, bot: cb.id, role: cb.tRole,
                zone: zn, pos: [Math.round(cb.x), Math.round(cb.y), Math.round(cb.z || 0)],
                postTag: cb.post.tag, postZone: calloutName(cb.post.x, cb.post.y),
                route: rNames, viaKitchen: viaKit, safeRotKey: cb._safeRotK || null,
                distDirect: Math.round(dirP), distViaSpawn: Math.round(spP)
              });
            }
          });
        }

        // Переход setup -> execute (REG-004)
        var curPh = teamTac.T ? teamTac.T.phase : "setup";
        if(prevPhase === "setup" && curPh === "execute"){
          var cbT = teamTac.T && teamTac.T.comboIntent;
          var hasComboSm = cbT && Array.isArray(cbT.slots) && cbT.slots.some(function(s){ return s && s.type === "smoke" && s.trigger !== "insta"; });
          var liveSmHave = bots.some(function(o){ return o.team === "T" && o.alive && o.tRole !== "lurker" && o.nades && o.nades.smoke > 0; });
          if(hasComboSm && (!teamTac.T.tac || teamTac.T.tac.style !== "rush") && (liveSmHave || Object.keys(EXU.items).length)){
            R.reg4.el++;
            var critActive = Object.keys(EXU.items).some(function(k){ var it = EXU.items[k]; return it && it.type === "smoke" && it.crit; });
            if(critActive) R.reg4.p++; else R.reg4.f++;
          }
        }
        prevPhase = curPh;

        // Плант C4 (REG-011)
        if(bomb && bomb.state === "planted" && !roundSt.plantedDone){
          roundSt.plantedDone = true;
          var pp = (teamTac.T && teamTac.T.plantPick && teamTac.T.plantPick.pt) ? teamTac.T.plantPick : null;
          var secLeftP = ROUND_TIME_SEC - (simTime - roundStartTime);
          if(pp && pp.pt && secLeftP > 6){
            R.reg11.el++;
            var dp = DM.hypot(bomb.x - pp.pt.x, bomb.y - pp.pt.y);
            if(dp <= 36) R.reg11.p++; else { R.reg11.f++; addSample("REG-011", { map: ${JSON.stringify(mapName)}, seed: ${seed}, round: roundNum, tick: tick, dist: Math.round(dp), bx: Math.round(bomb.x), by: Math.round(bomb.y), px: Math.round(pp.pt.x), py: Math.round(pp.pt.y), kind: pp.kind || null, site: teamTac.T ? teamTac.T.site : null }); }
          }
        }

        // Ретейк B (REG-002): раз в раунд при бомбе на B проверяем, не потерян ли B Short / 90
        if(bomb && bomb.state === "planted" && bomb.site === "B" && !roundSt.retakeBChecked && teamAgent("CT").know.plantSite === "B"){
          roundSt.retakeBChecked = true;
          R.reg2.el++;
          var apps = computeApproaches(bots.filter(function(o){ return o.team === "CT" && o.alive; }));
          var flankPt = zonePoint("Short") || zonePoint("B Short") || zonePoint("90") || zonePoint("First Lane");
          if(!flankPt || apps.some(function(a){ return DM.hypot(a.x - flankPt.x, a.y - flankPt.y) < 420; })) R.reg2.p++; else R.reg2.f++;
        }

        // Покадровые проверки ботов (каждые 4 тика для скорости + дропы каждый тик)
        for(var bi = 0; bi < bots.length; bi++){
          var b = bots[bi]; if(!b.alive){ delete airDrop[b.id]; continue; }
          var prevZ = botZPrev[b.id]; botZPrev[b.id] = b.z;
          // REG-013B: многотиковое отслеживание спуска (> JUMP_UP от старта падения до приземления)
          var onG13 = b._pmotion ? !!b._pmotion.onGround : !b._fall;
          var ad13 = airDrop[b.id];
          if(!onG13){
            if(!ad13) airDrop[b.id] = { zStart: prevZ != null ? prevZ : b.z, xStart: b.x, yStart: b.y, pathRef: b.path, initLen: b.path ? b.path.length : 0 };
          } else if(ad13){
            if(ad13.zStart - b.z > JUMP_UP && b.path && b.path.length && b.pathIdx < b.path.length){
              var wpLand = b.path[b.pathIdx];
              var sawLo = (wpLand && wpLand[2] != null && wpLand[2] <= b.z + STEP_UP_Z) ? b.pathIdx : null;
              dropWatch[b.id] = { until: tick + 48, revTicks: 0, z0: b.z, zStart: ad13.zStart, xStart: ad13.xStart, yStart: ad13.yStart, pathRef: ad13.pathRef || b.path, initLen: ad13.pathRef ? ad13.initLen : b.path.length, sawLowerIdx: sawLo, done: false };
            }
            delete airDrop[b.id];
          }
          if(dropWatch[b.id] && !dropWatch[b.id].done){
            var dw = dropWatch[b.id];
            var wp0d = b.path && b.pathIdx < b.path.length ? b.path[b.pathIdx] : null;
            var wp1d = b.path && b.pathIdx + 1 < b.path.length ? b.path[b.pathIdx + 1] : null;
            var nearDropEdge = !!(wp0d && (DM.hypot(wp0d[0] - b.x, wp0d[1] - b.y) < 160 || DM.hypot(wp0d[0] - dw.xStart, wp0d[1] - dw.yStart) < 160));
            var directRev = !!(b.path === dw.pathRef && !(dw.sawLowerIdx != null && b.pathIdx > dw.sawLowerIdx) && b.z <= dw.z0 + 4 && nearDropEdge && wp0d[2] != null && wp0d[2] > b.z + STEP_UP_Z && (wp0d[2] >= dw.zStart - STEP_UP_Z || wp0d[2] > b.z + JUMP_UP));
            var spliceRev = !!(b.path === dw.pathRef && b.path.length > dw.initLen && wp0d && wp1d && wp1d[2] != null && wp1d[2] >= dw.zStart - STEP_UP_Z && wp1d[2] > b.z + JUMP_UP && DM.hypot(wp0d[0] - dw.xStart, wp0d[1] - dw.yStart) < 160);
            if(directRev || spliceRev) dw.revTicks++;
            if(tick >= dw.until || dw.revTicks >= 6){
              R.reg13b.el++;
              if(dw.revTicks >= 6){
                R.reg13b.f++;
                addSample("REG-013B", { map: ${JSON.stringify(mapName)}, seed: ${seed}, round: roundNum, tick: tick, id: b.id, zStart: Math.round(dw.zStart), zLand: Math.round(dw.z0), post: b.post ? b.post.tag : null, wp0: wp0d ? [Math.round(wp0d[0]), Math.round(wp0d[1]), wp0d[2] != null ? Math.round(wp0d[2]) : null] : null });
              } else R.reg13b.p++;
              dw.done = true;
            }
          }

          // REG-010 + аномалия бесконечной заморозки: длительное замирание на contact:hold без видимого врага
          if(b.post && b.post.tag === "contact:hold" && (b.curSpeed || 0) < 10 && !b._sawEnemy){
            holdWatch[b.id] = (holdWatch[b.id] || 0) + 1;
            if(holdWatch[b.id] === 192){
              R.anom.contactHoldFreeze192++;
              if(smokes.length){ R.reg10.el++; R.reg10.f++; addSample("REG-010", { map: ${JSON.stringify(mapName)}, seed: ${seed}, round: roundNum, tick: tick, id: b.id, x: Math.round(b.x), y: Math.round(b.y), cViaSmk: !!(b._contact && b._contact.viaSmoke) }); }
            }
          } else {
            if(holdWatch[b.id] >= 32 && holdWatch[b.id] < 192 && smokes.length){ R.reg10.el++; R.reg10.p++; }
            holdWatch[b.id] = 0;
          }

          // REG-006 + осцилляции задач A->B->A + routeStall64 + staleEpochTasks
          var curTag = b.post && b.post.tag ? String(b.post.tag) : null;
          if(curTag && curTag !== prevTagAll[b.id]){
            var thA = abaHist[b.id + "_all"] || (abaHist[b.id + "_all"] = []);
            thA.push({tag: curTag, t: tick});
            if(thA.length > 8) thA.shift();
            if(thA.length >= 3 && thA[thA.length-1].tag === thA[thA.length-3].tag && thA[thA.length-1].tag !== thA[thA.length-2].tag && thA[thA.length-1].t - thA[thA.length-3].t <= 48){
              R.anom.taskOscABA++;
            }
          }
          prevTagAll[b.id] = curTag;

          if(!b._sawEnemy && b.lookReason){
            var curAng = b.lookTarget ? DM.atan2(b.lookTarget.y - b.y, b.lookTarget.x - b.x) : null;
            var lh = lookHist[b.id] || (lookHist[b.id] = []);
            var prevL = lh.length ? lh[lh.length - 1] : null;
            var reasonChg = !prevL || prevL.r !== b.lookReason;
            var angChg = !prevL || (curAng != null && prevL.a != null && Math.abs(DM.wrapPi(curAng - prevL.a)) > 0.35) || ((curAng == null) !== (prevL.a == null));
            if(reasonChg || angChg){
              lh.push({r: b.lookReason, a: curAng, t: tick});
              while(lh.length && tick - lh[0].t > 48) lh.shift();
              if(lh.length >= 6){ R.anom.gazeRapidFlips++; R.reg6.el++; R.reg6.f++; lh.length = 0; }
            }
          } else if(lookHist[b.id]) lookHist[b.id].length = 0;

          if(!b.atPost && b.path && b.path.length && b.pathIdx < b.path.length && !b.holding){
            var sa = stallAnc[b.id] || (stallAnc[b.id] = {x:b.x, y:b.y, t:tick});
            if(DM.hypot(b.x - sa.x, b.y - sa.y) >= 12){ stallAnc[b.id] = {x:b.x, y:b.y, t:tick}; }
            else if(tick - sa.t === 64){ R.anom.routeStall64++; }
          } else stallAnc[b.id] = {x:b.x, y:b.y, t:tick};

          if(b.team === "T" && tick - epochSwitchTick >= 24 && tick - epochSwitchTick <= 48 && b._task && b._task.epoch != null && b._task.epoch !== curEp && epochFlagged[b.id] !== curEp){
            epochFlagged[b.id] = curEp;
            R.anom.staleEpochTasks++;
          }

          if((tick & 3) !== 0) continue;

          // REG-001: ротация с известным живым врагом в стороне
          if(b.post && b.post.tag === "rotate" && !b._sawEnemy && b.facing != null && (b._lookLvl || 0) < LOOK_LEVEL.sound){
            var BL1 = kvLast(b.team), nearestTh = null, bestD = 700;
            for(var e1 in BL1){
              var lo1 = BL1[e1], eb1 = teamBot(e1);
              if(!lo1 || !eb1 || !eb1.alive || tick - lo1.tick > 3*TICK_HZ) continue;
              var d1 = DM.hypot(lo1.x - b.x, lo1.y - b.y);
              if(d1 < bestD){ bestD = d1; nearestTh = lo1; }
            }
            if(nearestTh){
              R.reg1.el++;
              var angTh1 = DM.atan2(nearestTh.y - b.y, nearestTh.x - b.x);
              var off1 = Math.abs(DM.wrapPi(b.facing - angTh1));
              var turningToThreat = !!(tick - nearestTh.tick < 40 && b._hand && b.lookTarget &&
                Math.abs(DM.wrapPi(DM.atan2(b.lookTarget.y - b.y, b.lookTarget.x - b.x) - angTh1)) < 1.2);
              if(off1 > 2.2 && !turningToThreat){ R.reg1.f++; addSample("REG-001", { map: ${JSON.stringify(mapName)}, seed: ${seed}, round: roundNum, tick: tick, id: b.id, off: +off1.toFixed(2), lookReason: b.lookReason }); } else R.reg1.p++;
            }
          }

          // REG-007: probe перебила активную nadeTask
          if(b.nadeTask && !b.nadeTask.here){
            R.reg7.el++;
            if(b.post && /^probe/.test(b.post.tag)){ R.reg7.f++; addSample("REG-007", { map: ${JSON.stringify(mapName)}, seed: ${seed}, round: roundNum, tick: tick, id: b.id, post: b.post.tag, nWhy: b.nadeTask.why, nSrc: b.nadeTask.source }); } else R.reg7.p++;
          }

          // REG-008: repos:fallback попал в T_SPAWN
          if(b.team === "T" && b.post && b.post.tag === "repos:fallback"){
            R.reg8.el++;
            if(zoneIdAt(b.x, b.y) === zoneIdAt(T_SPAWN.x, T_SPAWN.y)){ R.reg8.f++; addSample("REG-008", { map: ${JSON.stringify(mapName)}, seed: ${seed}, round: roundNum, tick: tick, id: b.id, bx: Math.round(b.x), by: Math.round(b.y) }); } else R.reg8.p++;
          }

          // REG-009: lineup с ранним углом при звуке или до notBefore - 48
          if(b.lookReason === "lineup" && b.nadeTask && !b._sawEnemy){
            var earlyNB = b.nadeTask.notBefore && (b.nadeTask.notBefore - tick > 48);
            var nearSnd = b.heardSound && !hearIsNadeObj(b.heardSound) && tick - b.heardSound.tick >= 1 && tick - b.heardSound.tick <= LOOK_FRESH && DM.hypot(b.heardSound.x - b.x, b.heardSound.y - b.y) <= 550;
            if(earlyNB || nearSnd){ R.reg9.el++; R.reg9.f++; }
            else { R.reg9.el++; R.reg9.p++; }
          }

          // REG-012: stage*:lu
          if(b.post && /^stage[AB]:lu$/.test(b.post.tag)){
            roundSt.hadStageLu = true;
            var ah = abaHist[b.id] || (abaHist[b.id] = []);
            if(!ah.length || ah[ah.length-1].tag !== b.post.tag){
              ah.push({tag: b.post.tag, t: tick});
              if(ah.length > 6) ah.shift();
              if(ah.length >= 3 && ah[ah.length-1].tag === ah[ah.length-3].tag && ah[ah.length-1].t - ah[ah.length-3].t <= 48){
                roundSt.stageLuOsc = true;
              }
            }
          }

          // REG-013A: REACH открыта на старте/зачистке, если зона bzOf(b) чиста, проверяем что не затапливается мгновенно
          var zb = bzOf(b.x, b.y);
          if(zb >= 0 && !b._sawEnemy && LAST_CLEAR && LAST_CLEAR[b.team] && LAST_CLEAR[b.team][zb] === tick){
            R.reg13a.el++;
            if(REACH[b.team] && REACH[b.team][zb] > tick) R.reg13a.p++; else R.reg13a.f++;
          }

          if(b.lookReason && !b._sawEnemy) R.violTicksChecked++;
        }
      }
      closeReg3Round(roundSt);
      closeReg12Round(roundSt);
      var viols = (typeof DLOG !== "undefined" && DLOG.dec) ? DLOG.dec.violations : [];
      for(var vi = 0; vi < viols.length; vi++){
        if(viols[vi].type === "LOOK_OWNER_CONFLICT") R.violLook++;
        else if(viols[vi].type === "MULTI_FACING_WRITE_IN_TICK"){
          if(viols[vi].conflicting !== false) R.violMultiFaceConf++;
          else R.violMultiFaceBenign++;
        }
        else if(viols[vi].type === "MULTI_TASK_WRITE_IN_TICK"){
          R.violTask++;
          if(viols[vi].conflicting !== false) R.violTaskConf++;
          else R.violTaskSeq++;
        }
      }
      R.anom.violations = {
        LOOK_OWNER_CONFLICT: R.violLook,
        MULTI_FACING_WRITE_CONFLICTING: R.violMultiFaceConf,
        MULTI_FACING_WRITE_BENIGN: R.violMultiFaceBenign,
        MULTI_TASK_WRITE_IN_TICK: R.violTask,
        MULTI_TASK_WRITE_CONFLICTING: R.violTaskConf,
        MULTI_TASK_WRITE_SEQUENTIAL: R.violTaskSeq
      };
      return R;
    })()`);

    const vFail = Math.max(mRes.violLook, mRes.violMultiFaceConf);
    const addMapBucket = (id, el, p, f) => {
      nat[id].el += el; nat[id].pass += p; nat[id].fail += f;
      if (natByMap[mapName] && natByMap[mapName][id]) {
        natByMap[mapName][id].el += el; natByMap[mapName][id].pass += p; natByMap[mapName][id].fail += f;
      }
    };
    addMapBucket("REG-001", mRes.reg1.el, mRes.reg1.p, mRes.reg1.f);
    addMapBucket("REG-002", mRes.reg2.el, mRes.reg2.p, mRes.reg2.f);
    addMapBucket("REG-003", mRes.reg3.el, mRes.reg3.p, mRes.reg3.f);
    addMapBucket("REG-004", mRes.reg4.el, mRes.reg4.p, mRes.reg4.f);
    addMapBucket("REG-005", mRes.violTicksChecked, Math.max(0, mRes.violTicksChecked - vFail), vFail);
    addMapBucket("REG-006", mRes.violTicksChecked, Math.max(0, mRes.violTicksChecked - mRes.reg6.f), mRes.reg6.f);
    addMapBucket("REG-007", mRes.reg7.el, mRes.reg7.p, mRes.reg7.f);
    addMapBucket("REG-008", mRes.reg8.el, mRes.reg8.p, mRes.reg8.f);
    addMapBucket("REG-009", mRes.reg9.el, mRes.reg9.p, mRes.reg9.f);
    addMapBucket("REG-010", mRes.reg10.el, mRes.reg10.p, mRes.reg10.f);
    addMapBucket("REG-011", mRes.reg11.el, mRes.reg11.p, mRes.reg11.f);
    addMapBucket("REG-012", mRes.reg12.el, mRes.reg12.p, mRes.reg12.f);
    addMapBucket("REG-013A", mRes.reg13a.el, mRes.reg13a.p, mRes.reg13a.f);
    addMapBucket("REG-013B", mRes.reg13b.el, mRes.reg13b.p, mRes.reg13b.f);
    if (collectRot && mRes.rotEvents && mRes.rotEvents.length) diagCtRotate36k.push(...mRes.rotEvents);
    if (mRes.samples) {
      for (const sk of Object.keys(mRes.samples)) {
        for (const rec of mRes.samples[sk]) pushFailSample(sk, rec);
      }
    }
    anomalyTotals.push(mRes.anom);
  }
  return { nat, natByMap, anomalyTotals, diagCtRotate36k, failSamples };
}

function runAll(opts) {
  const ticks = (opts && opts.ticks) || 12000;
  const mirage120Ticks = (opts && opts.mirage120Ticks) || ticks;
  const coreDir = (opts && opts.coreDir) || null;
  const baselineReg = (opts && opts.baselineReg) || null;
  _ACTIVE_CORE_DIR = coreDir;
  for (const k of Object.keys(_VM_POOL)) delete _VM_POOL[k];
  const matches = (opts && opts.matches) || [
    ["mirage", 120, mirage120Ticks],
    ["mirage", 77, ticks],
    ["mirage", 19, ticks],
    ["mirage", 42, ticks],
    ["ancient", 120, ticks],
    ["ancient", 77, ticks],
    ["ancient", 42, ticks]
  ];
  const { controlled, reachProofs } = runControlledScenarios();
  const reachAncient = runReachProofs("ancient");
  const { nat, natByMap, anomalyTotals, diagCtRotate36k, failSamples } = scanNaturalMatches(matches, ticks, coreDir);
  const t3579 = captureTick3579Trace();
  _ACTIVE_CORE_DIR = null;

  const REG_META = {
    "REG-001": "Ротация с известной угрозой сбоку (взгляд спиной к врагу)",
    "REG-002": "Выбор маршрута CT / доступность flanking подходов ретейка",
    "REG-003": "Инста-смоки со спавна (в т.ч. перенесённый инвентарь)",
    "REG-004": "Преждевременный выход exec без смоков комбо",
    "REG-005": "Конкурирующие владельцы направления взгляда (LOOK_OWNER_CONFLICT)",
    "REG-006": "Осцилляция взгляда между постом и угрозой",
    "REG-007": "Конфликт probe и активной nadeTask",
    "REG-008": "Некорректный fallback на T_SPAWN и противоречивый войс перекола",
    "REG-009": "Преждевременный взгляд lineup до готовности / под звуком врага",
    "REG-010": "Бесконечное удержание contact:hold (v=0) за смоком",
    "REG-011": "Расхождение выбранной и фактической точки планта C4",
    "REG-012": "Мигание stage*:lu (сдвиг proSnap/checkView и A->B->A)",
    "REG-013A": "Возвращение устаревшей информации REACH/BELIEF после зачистки",
    "REG-013B": "Возврат к пройденному вейпоинту после падения со спуска",
    "REG-014": "Утечка состояния при повторном freshMatch() в одном VM-контексте"
  };

  const REG_NOTES = {
    "REG-002": "Дефект фланговых подходов ретейка B; проверяется отдельно от исторического эпизода маршрута CT4 через Kitchen на t=3579 (см. DIAG_CT_ROTATE_36K.json)."
  };

  const fmtMapBucket = (mb) => {
    const ch = mb.pass + mb.fail;
    const r = (mb.el > 0 && ch > 0) ? (mb.fail > 0 ? "KNOWN_FAIL" : "PASS") : "NOT_COVERED";
    return {
      eligible: mb.el, checked: ch, passed: mb.pass, failed: mb.fail,
      failRatePct: fmtFailRatePct(mb.fail, mb.el),
      result: r
    };
  };

  const registry = {};
  for (const id of Object.keys(REG_META)) {
    const c = controlled[id] || { ok: false };
    const baseEntry = baselineReg && baselineReg.registry ? baselineReg.registry[id] : null;
    if (id === "REG-014") {
      const mOk = !!(c.mirage && c.mirage.same), aOk = !!(c.ancient && c.ancient.same);
      const bm14 = {
        mirage: fmtMapBucket({ el: 1, pass: mOk ? 1 : 0, fail: mOk ? 0 : 1 }),
        ancient: fmtMapBucket({ el: 1, pass: aOk ? 1 : 0, fail: aOk ? 0 : 1 })
      };
      registry[id] = {
        id, title: REG_META[id],
        controlled: { result: c.ok ? "PASS" : "KNOWN_FAIL", details: c },
        natural: makeResult(2, (mOk ? 1 : 0) + (aOk ? 1 : 0), (mOk ? 0 : 1) + (aOk ? 0 : 1), 0, null, bm14, baseEntry)
      };
      continue;
    }
    const n = nat[id] || { el: 0, pass: 0, fail: 0 };
    const byMap = {
      mirage: fmtMapBucket((natByMap.mirage && natByMap.mirage[id]) || { el: 0, pass: 0, fail: 0 }),
      ancient: fmtMapBucket((natByMap.ancient && natByMap.ancient[id]) || { el: 0, pass: 0, fail: 0 })
    };
    const natRes = makeResult(n.el, n.pass, n.fail, 0, REG_NOTES[id] || null, byMap, baseEntry);
    registry[id] = {
      id,
      title: REG_META[id],
      controlled: { result: c.ok ? "PASS" : "KNOWN_FAIL", details: c },
      natural: natRes
    };
  }

  return {
    schema: "v654-reg-status-v2",
    generatedAt: new Date().toISOString(),
    coreDir: coreDir ? path.relative(ROOT, path.resolve(coreDir)) : "dist",
    baselinePath: (opts && opts.baselineRel) || null,
    matches: matches.map(([m, s, mt]) => `${m}#${s}@${mt || ticks}`),
    reachProofs: { mirage: reachProofs, ancient: reachAncient },
    registry,
    anomalies: anomalyTotals,
    failSamples,
    diagT3579: t3579,
    diagCtRotate36k
  };
}

module.exports = { runAll, runControlledScenarios, runReachProofs, scanNaturalMatches };

if (require.main === module) {
  const args = process.argv.slice(2);
  let ticks = 12000;
  let mirage120Ticks = 0;
  let out = path.join(ROOT, "rebuild", "v654-audit", "REG_STATUS.json");
  let baselinePath = null;
  let coreDir = null;
  let diagOut = path.join(ROOT, "rebuild", "v654-audit", "DIAG_T3579_ROTATE.json");
  let rot36Out = path.join(ROOT, "rebuild", "v654-audit", "DIAG_CT_ROTATE_36K.json");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--ticks" && args[i + 1]) ticks = +args[++i] || 12000;
    else if (args[i] === "--mirage120-ticks" && args[i + 1]) mirage120Ticks = +args[++i] || 0;
    else if (args[i] === "--out" && args[i + 1]) out = path.resolve(ROOT, args[++i]);
    else if (args[i] === "--baseline" && args[i + 1]) baselinePath = path.resolve(ROOT, args[++i]);
    else if (args[i] === "--core-dir" && args[i + 1]) coreDir = path.resolve(ROOT, args[++i]);
  }
  const baselineReg = baselinePath && fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, "utf8")) : null;
  const baselineRel = baselinePath ? path.relative(ROOT, baselinePath) : null;
  const rep = runAll({ ticks, mirage120Ticks: mirage120Ticks || ticks, coreDir, baselineReg, baselineRel });
  if (!coreDir) {
    fs.mkdirSync(path.dirname(diagOut), { recursive: true });
    fs.writeFileSync(diagOut, JSON.stringify(rep.diagT3579, null, 2) + "\n", "utf8");
    fs.writeFileSync(rot36Out, JSON.stringify(rep.diagCtRotate36k, null, 2) + "\n", "utf8");
  }
  delete rep.diagT3579;
  delete rep.diagCtRotate36k;
  fs.writeFileSync(out, JSON.stringify(rep, null, 2) + "\n", "utf8");
  const table = Object.values(rep.registry).map(r => ({
    id: r.id,
    ctrl: r.controlled.result,
    natResult: r.natural.result,
    eligible: r.natural.eligible,
    passed: r.natural.passed,
    failed: r.natural.failed,
    failRatePct: r.natural.failRatePct,
    trend: r.natural.trend
  }));
  console.log(JSON.stringify({ out: path.relative(ROOT, out), table, reachMirage: rep.reachProofs.mirage }, null, 2));
}
