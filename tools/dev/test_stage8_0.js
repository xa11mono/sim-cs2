#!/usr/bin/env node
"use strict";
/**
 * Автотесты Этапа 8.0.0+:
 *  1) Контракты и отрицательные тесты IntentProposal (intentMake, intentCompat, constraints, порядок)
 *  2) Тест snapshot/restore при активных _pendingExec и _fastGo + проверка сериализуемости INTENT_STATE
 *  3) Тест обработки отказа fetchCover на Mirage и Ancient (brain-t.js:567) + аудит 37 мест unread_classified
 */
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

function assertContractTests(mapName) {
  const ev = load(path.join(ROOT, "dist", `core-${mapName}.js`));
  const res = JSON.parse(ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 64; i++) stepTick();

    var badCases = [
      ["bad_channel", intentMake({ channel: "unknown", botId: "T0", source: "igl", kind: "k", priority: 5 })],
      ["no_botId", intentMake({ channel: "task", source: "igl", kind: "k", priority: 5 })],
      ["no_kind", intentMake({ channel: "task", botId: "T0", source: "igl", priority: 5 })],
      ["bad_prio", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: NaN })],
      ["closure_payload", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, payload: { cb: function(){} } })],
      ["closure_evidence", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, evidence: { f: function(){} } })],
      ["closure_reject", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, rejectAction: { kind: "x", fn: function(){} } })],
      ["expired_ttl", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, ttl: 0 })],
      ["expired_tick", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, expiresTick: tick - 1 })],
      ["stale_round", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, round: roundNum + 1 })],
      ["stale_epoch", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, epoch: (teamTac.T.planEpoch || 1) + 99 })],
      ["bad_constraint", intentMake({ channel: "task", botId: "T0", source: "igl", kind: "k", priority: 5, constraints: ["nonexistent_lock"] })]
    ];
    for(var bi = 0; bi < badCases.length; bi++){
      if(badCases[bi][1].ok) return JSON.stringify({ ok: false, step: badCases[bi][0], got: badCases[bi][1] });
    }

    // Совместимость каналов и ограничений
    var pTask = intentMake({ id: "t1", channel: "task", botId: "T0", source: "bomb", kind: "fetch", priority: 8, constraints: ["noNadeTask"] }).proposal;
    var pNade = intentMake({ id: "n1", channel: "nade", botId: "T0", source: "exu", kind: "exec_smoke", priority: 8 }).proposal;
    var pMove = intentMake({ id: "m1", channel: "move", botId: "T0", source: "nav", kind: "run", priority: 3 }).proposal;
    var pOther = intentMake({ id: "t2", channel: "task", botId: "T1", source: "bomb", kind: "fetchCover", priority: 5 }).proposal;
    if(intentCompat(pTask, pNade).ok) return JSON.stringify({ ok: false, step: "noNadeTask_must_block" });
    if(!intentCompat(pTask, pMove).ok) return JSON.stringify({ ok: false, step: "task_move_must_compat" });
    if(!intentCompat(pTask, pOther).ok) return JSON.stringify({ ok: false, step: "diff_bots_must_compat" });
    if(intentCompat(pTask, intentMake({ id: "t1b", channel: "task", botId: "T0", source: "assist", kind: "ambush", priority: 6 }).proposal).ok){
      return JSON.stringify({ ok: false, step: "same_channel_must_conflict" });
    }

    // Инвариантность порядка поступления (все 6 перестановок 3 предложений)
    var a = intentMake({ id: "p_igl", channel: "task", botId: "T0", source: "igl", kind: "stage", priority: 8, subScore: 0.4 }).proposal;
    var b = intentMake({ id: "p_exu", channel: "task", botId: "T0", source: "exu", kind: "lineup:exec", priority: 8, subScore: 0.4 }).proposal;
    var c = intentMake({ id: "p_low", channel: "task", botId: "T0", source: "assist", kind: "ambush", priority: 6, subScore: 0.9 }).proposal;
    var perms = [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]];
    var winners = [];
    for(var pi = 0; pi < perms.length; pi++){
      var r = intentResolveChannel("T0", "task", { proposals: perms[pi] });
      if(!r.ok || !r.winner) return JSON.stringify({ ok: false, step: "resolve_perm_" + pi });
      winners.push(r.winner.id);
    }
    if(winners.some(function(id){ return id !== "p_igl"; })){
      return JSON.stringify({ ok: false, step: "order_invariance", winners: winners });
    }

    // Ограничения (будущая замена _locks)
    var addC = intentConstraintAdd("T0", "avoidPeek", tick + 32, { site: "A" });
    if(!addC.ok || !intentConstraintHas("T0", "avoidPeek", tick)) return JSON.stringify({ ok: false, step: "constraint_add_has" });
    if(intentConstraintHas("T0", "avoidPeek", tick + 32)) return JSON.stringify({ ok: false, step: "constraint_expire" });
    var ser = JSON.stringify(intentDiagnostics());
    if(!ser || typeof ser !== "string") return JSON.stringify({ ok: false, step: "diag_serialize" });

    return JSON.stringify({ ok: true, checkedBad: badCases.length, winners: winners });
  })()`));
  assert.strictEqual(res.ok, true, `${mapName} contract test failed: ${JSON.stringify(res)}`);
  return res;
}

function assertSnapshotPendingExecTest(mapName) {
  const corePath = path.join(ROOT, "dist", `core-${mapName}.js`);
  const evA = load(corePath);
  const packed = evA(`(function(){
    freshMatch(120);
    for(var i = 0; i < 400; i++) stepTick();
    if(typeof intentConstraintAdd === "function") intentConstraintAdd("T0", "reposHold", tick + 120, { test: 1 });
    var res = intentProposeTeamPlan("T", "execute", {
      tt: teamTac.T,
      why: "stage8_test",
      opts: {
        fast: true,
        epoch: teamTac.T.planEpoch || 1,
        action: { kind: "execGo", waitLog: true }
      }
    });
    // Принудительно проверяем сохранность serializable _pendingExec/_fastGo даже если exuGate был открыт
    if(!teamTac.T._pendingExec){
      teamTac.T._pendingExec = { r: roundNum, epoch: teamTac.T.planEpoch || 1, site: teamTac.T.site, why: "stage8_test", until: tick + 40, untilMax: tick + 100, fast: true, action: { kind: "execGo", waitLog: true } };
      teamTac.T._fastGo = { r: roundNum, until: tick + 40 };
    }
    if(typeof _intentHasFunction === "function" && _intentHasFunction(INTENT_STATE, 0)){
      throw new Error("INTENT_STATE contains function");
    }
    return mkPack(mkSnapshot());
  })()`);

  const evB = load(corePath);
  evB(`globalThis.__SNAP_IN = ${JSON.stringify(packed)};`);
  const restored = JSON.parse(evB(`(function(){
    var s = mkUnpack(globalThis.__SNAP_IN);
    mkRestore(s);
    var hasPending = !!(teamTac.T && teamTac.T._pendingExec && teamTac.T._pendingExec.action && teamTac.T._pendingExec.action.kind === "execGo");
    var hasFastGo = !!(teamTac.T && teamTac.T._fastGo);
    var hasC = typeof intentConstraintHas === "function" && intentConstraintHas("T0", "reposHold", tick);
    for(var i = 0; i < 80; i++) stepTick();
    return JSON.stringify({
      ok: hasPending && hasFastGo && hasC,
      hasPending: hasPending,
      hasFastGo: hasFastGo,
      hasC: hasC,
      phaseAfter: teamTac.T ? teamTac.T.phase : null,
      tickAfter: tick
    });
  })()`));
  assert.strictEqual(restored.ok, true, `${mapName} snapshot _pendingExec/_fastGo test failed: ${JSON.stringify(restored)}`);
  return restored;
}

function assertFetchCoverRejectTest(mapName) {
  const ev = load(path.join(ROOT, "dist", `core-${mapName}.js`));
  const res = JSON.parse(ev(`(function(){
    freshMatch(77);
    for(var i = 0; i < 1500; i++) stepTick();
    // Сценарий 2v2 (без сейва): бомба упала в живом раунде (не tacticalDrop), 2 живых T рядом (T0 сборщик, T1 прикрывающий), но T1 занят задачей уровня >= 6 (contact:hold)
    bots.forEach(function(b){
      if((b.team === "T" && b.id !== "T0" && b.id !== "T1") || (b.team === "CT" && b.id !== "CT0" && b.id !== "CT1")){
        damageSetAlive(b, false); damageSetHp(b, 0);
      }
    });
    var fetcher = teamBot("T0"), cov = teamBot("T1");
    if(teamTac.T) teamTac.T.saving = 0;
    intentDropRoute(fetcher, true); intentDropRoute(cov, true); intentReleaseTask(fetcher); intentReleaseTask(cov);
    // Выбираем позицию бомбы на полу в 100..250 px от T0 и дальше 60 px от T1, чтобы никто не поднял её в 1 тике itemPickupTick
    var pToSite = pathPts(fetcher.baseX, fetcher.baseY, SITES.A.x, SITES.A.y, fetcher.z) || [];
    var bPt = pToSite.find(function(q){
      var df = DM.hypot(q[0]-fetcher.baseX, q[1]-fetcher.baseY);
      var dc = DM.hypot(q[0]-cov.baseX, q[1]-cov.baseY);
      return df >= 80 && df <= 320 && dc >= 60;
    }) || [(fetcher.baseX + cov.baseX)/2, (fetcher.baseY + cov.baseY)/2, fetcher.z];
    if(bomb.carrier){ bomb.carrier = null; }
    bomb.state = "dropped"; bomb.tacticalDrop = null;
    bomb.x = bPt[0]; bomb.y = bPt[1]; bomb.z = bPt[2] != null ? bPt[2] : fetcher.z;
    // Перемещаем T1 на 180..320 px от бомбы если он слишком далеко (>450px) или на самой бомбе (<60px)
    if(DM.hypot(cov.baseX - fetcher.baseX, cov.baseY - fetcher.baseY) > 400 || DM.hypot(cov.baseX - bomb.x, cov.baseY - bomb.y) < 60){
      cov.x = fetcher.baseX; cov.y = fetcher.baseY; cov.baseX = cov.x; cov.baseY = cov.y; cov.z = fetcher.z;
    }
    cov._contact = { x: bomb.x, y: bomb.y, id: "CT0", until: tick + 128, lock: true };
    var rBusy = intentProposeTask(cov, { x: cov.baseX, y: cov.baseY, z: cov.z }, { x: bomb.x, y: bomb.y }, true, "contact:hold");
    if(!rBusy.ok) return JSON.stringify({ ok: false, step: "setup_cov_busy", why: rBusy.why });
    var rDeny = intentProposeTask(cov, { x: bomb.x, y: bomb.y, z: bomb.z }, { x: bomb.x, y: bomb.y }, true, "fetchCover");
    if(rDeny.ok) return JSON.stringify({ ok: false, step: "expected_fetchCover_deny" });
    teamTac.T.fetchId = fetcher.id;
    teamTac.T.fetchCover = { round: roundNum, fid: fetcher.id, bx: bomb.x, by: bomb.y, id: cov.id, waitSince: tick - 300, retryAt: 0, pt: { x: fetcher.baseX, y: fetcher.baseY, z: fetcher.z } };
    stepTick();
    var fcAfter = teamTac.T.fetchCover;
    var covReset = !fcAfter || !fcAfter.id || fcAfter.retryAt > tick;
    var fetcherPost = fetcher.post ? fetcher.post.tag : null;
    var covPost = cov.post ? cov.post.tag : null;
    return JSON.stringify({
      ok: bomb.state === "dropped" && !!covReset && fetcherPost === "fetch" && covPost === "contact:hold",
      bombState: bomb.state,
      covReset: covReset,
      fcAfterId: fcAfter ? fcAfter.id : null,
      fcRetryAt: fcAfter ? fcAfter.retryAt : null,
      fetcherPost: fetcherPost,
      covPost: covPost,
      saving: !!(teamTac.T && teamTac.T.saving)
    });
  })()`));
  assert.strictEqual(res.ok, true, `${mapName} fetchCover reject test failed: ${JSON.stringify(res)}`);
  return res;
}

function summarizeUnreadPotentialErrors() {
  const uc = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild", "unread_classified.json"), "utf8"));
  const pot = Object.entries(uc.places || {})
    .filter(([, v]) => v.category === "потенциально ошибочное")
    .map(([place, v]) => ({ place, key: v.key, tag: v.tag, once: v.once, after: v.after }));
  const conf = Object.entries(uc.places || {})
    .filter(([, v]) => v.category === "подтверждённая ошибка")
    .map(([place, v]) => ({ place, key: v.key, tag: v.tag, why: v.why }));
  return { confirmedCount: conf.length, confirmed: conf, potentialCount: pot.length, sampleHighPriority: pot.filter(x => /bombEscort|rlcover|assistPeek|contactTick/.test(x.key + " " + x.tag)) };
}

function assertActiveTaskModeTest(mapName) {
  const corePath = path.join(ROOT, "dist", `core-${mapName}.js`);
  const ev = load(corePath);
  const res = JSON.parse(ev(`(function(){
    if(typeof intentDiagnostics !== "function" || intentDiagnostics().mode !== "active"){
      return JSON.stringify({ ok: false, step: "not_active_mode", diag: typeof intentDiagnostics === "function" ? intentDiagnostics() : null });
    }
    freshMatch(120);
    for(var i = 0; i < 6000; i++) stepTick();
    var d = intentDiagnostics();
    var as = d.activeStats;
    if(!as || !(as.committed > 0) || !(as.coalescedReleases > 0)){
      return JSON.stringify({ ok: false, step: "active_stats", activeStats: as });
    }

    // Проверка stale_epoch отказа через intentProposeTask
    var b0 = teamBot("T0");
    var rStale = intentProposeTask(b0, { x: b0.baseX, y: b0.baseY, z: b0.z }, SITES.A, true, "anchor", { epoch: (teamTac.T.planEpoch || 1) + 99 });
    if(rStale.ok || rStale.why !== "stale_epoch"){
      return JSON.stringify({ ok: false, step: "stale_epoch_not_rejected", rStale: rStale });
    }

    // Проверка схлопывания intentReleaseTask + intentProposeTask без MULTI_TASK_WRITE_IN_TICK
    intentProposeTask(b0, { x: b0.baseX, y: b0.baseY, z: b0.z }, SITES.A, true, "contact:hold");
    DLOG.dec.on = true; DLOG.decReset();
    intentReleaseTask(b0, "stage8_0_2_test");
    var rCoal = intentProposeTask(b0, SITES.A, SITES.B, true, "anchor");
    var multiViols = DLOG.dec.violations.filter(function(v){ return v.type === "MULTI_TASK_WRITE_IN_TICK"; }).length;
    if(!rCoal.ok || multiViols !== 0){
      return JSON.stringify({ ok: false, step: "coalesce_failed", rCoal: rCoal, multiViols: multiViols });
    }

    // Проверка 5 ограничений (вместо удалённых _locks) + serializable snapshot
    intentConstraintSet(b0, "reposHold", tick + 120, { why: "test" });
    intentConstraintSet(b0, "tradeHold", tick + 120, { alert: true });
    intentConstraintSet(b0, "avoidPeek", tick + 120, { at: { x: b0.x, y: b0.y } });
    intentConstraintSet(b0, "prePeekWait", tick + 120, { why: "test" });
    intentConstraintSet(b0, "roamSoundLock", tick + 120, { test: 1 });
    var hasAll5 = ["reposHold","tradeHold","avoidPeek","prePeekWait","roamSoundLock"].every(function(k){
      return intentConstraintHas(b0, k, tick);
    });
    if(!hasAll5 || _intentHasFunction(INTENT_STATE, 0)){
      return JSON.stringify({ ok: false, step: "constraints_5", hasAll5: hasAll5 });
    }

    return JSON.stringify({ ok: true, mode: d.mode, activeStats: as, multiViols: multiViols, snapBytes: mkPack(mkSnapshot()).length });
  })()`));
  assert.strictEqual(res.ok, true, `${mapName} active task mode test failed: ${JSON.stringify(res)}`);
  return res;
}

function assertStage803ChannelsTest(mapName) {
  const ownersJson = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild", "owners.json"), "utf8"));
  assert.strictEqual(Object.keys(ownersJson._locks || {}).length, 0, "owners.json _locks must be empty in 8.0.3");
  const corePath = path.join(ROOT, "dist", `core-${mapName}.js`);
  const ev = load(corePath);
  const res = JSON.parse(ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 6000; i++) stepTick();
    var d = intentDiagnostics();
    var as = d.activeStats || {};
    if(!(as.nadeProposed > 0) || !(as.moveProposed > 0) || !(as.fightProposed >= 0)){
      return JSON.stringify({ ok: false, step: "missing_803_stats", as: as });
    }
    var b0 = teamBot("T0");
    // Проверка контракта nade (stale_epoch и non_serializable)
    var rBadEp = intentProposeNade(b0, "smoke", SITES.A, "test_ep", { planEpoch: (teamTac.T.planEpoch || 1) + 99 });
    if(rBadEp.ok || rBadEp.why !== "stale_epoch") return JSON.stringify({ ok: false, step: "nade_stale_epoch", r: rBadEp });
    var rFn = intentProposeNade(b0, "smoke", function(){}, "test_fn", {});
    if(rFn.ok || rFn.why !== "non_serializable_function") return JSON.stringify({ ok: false, step: "nade_fn_reject", r: rFn });

    // Проверка всех 10 constraints (вместо всех удалённых 10 _locks) + move/fight API
    intentConstraintSet(b0, "reposHold", tick + 120, { why: "test" });
    intentConstraintSet(b0, "tradeHold", tick + 120, { alert: true });
    intentConstraintSet(b0, "avoidPeek", tick + 120, { at: { x: b0.x, y: b0.y } });
    intentConstraintSet(b0, "prePeekWait", tick + 120, { why: "test" });
    intentConstraintSet(b0, "roamSoundLock", tick + 120, { test: 1 });
    intentConstraintSet(b0, "waitPop", tick + 120, { key: "pop:test" });
    intentConstraintSet(b0, "noPlant", tick + 120, { why: "test" });
    intentConstraintSet(b0, "stopPlant", tick + 120, { test: 1 });
    intentConstraintSet(b0, "weaponDraw", tick + 120, { test: 1 });
    intentConstraintSet(b0, "exposed", tick + 120, { target: "CT0" });
    var hasAll10 = [
      "reposHold","tradeHold","avoidPeek","prePeekWait","roamSoundLock",
      "waitPop","noPlant","stopPlant","weaponDraw","exposed"
    ].every(function(k){ return intentConstraintHas(b0, k, tick); });
    intentProposeFight(b0, "hold", "stage803_test");
    var sAfter = b0.state;
    intentReleaseFight(b0, "reset");
    if(!hasAll10 || sAfter !== "hold" || b0.state !== "patrol" || _intentHasFunction(INTENT_STATE, 0)){
      return JSON.stringify({ ok: false, step: "locks_or_fight", hasAll10: hasAll10, sAfter: sAfter, bState: b0.state });
    }
    return JSON.stringify({ ok: true, as: as, hasAll10: hasAll10 });
  })()`));
  assert.strictEqual(res.ok, true, `${mapName} stage 8.0.3 channels test failed: ${JSON.stringify(res)}`);
  return res;
}

function assertStage804PlanAndNoClosures(mapName) {
  const corePath = path.join(ROOT, "dist", `core-${mapName}.js`);
  const ev = load(corePath);
  const res = JSON.parse(ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 6000; i++) stepTick();
    if(typeof tRequestExecute === "function" && tRequestExecute._cbs !== undefined){
      return JSON.stringify({ ok: false, step: "cbs_present" });
    }
    var fnFound = [];
    function scanFn(val, p, seen){
      if(typeof val === "function"){ fnFound.push(p); return; }
      if(!val || typeof val !== "object" || fnFound.length >= 5) return;
      if(seen.indexOf(val) >= 0) return;
      seen.push(val);
      if(Array.isArray(val)){
        for(var j = 0; j < val.length; j++) scanFn(val[j], p + "[" + j + "]", seen);
      } else {
        for(var k in val){
          if(Object.prototype.hasOwnProperty.call(val, k)) scanFn(val[k], p + "." + k, seen);
        }
      }
    }
    var S = mkSnapshot();
    scanFn(S, "S", []);
    scanFn(teamTac, "teamTac", []);
    scanFn(bots, "bots", []);
    scanFn(typeof EXU !== "undefined" ? EXU : null, "EXU", []);
    scanFn(INTENT_STATE, "INTENT_STATE", []);
    if(fnFound.length){
      return JSON.stringify({ ok: false, step: "closure_found", fnFound: fnFound });
    }

    var d = intentDiagnostics();
    var as = d.activeStats || {};
    if(!(as.planProposed > 0) || !(as.planCommitted > 0)){
      return JSON.stringify({ ok: false, step: "missing_plan_stats", as: as });
    }

    // Отказ на передачу замыкания в tFastGo / intentProposeTeamPlan и устаревший epoch
    var rBadFast = tFastGo(teamTac.T, function(){});
    if(rBadFast.ok || rBadFast.why !== "non_serializable_action") return JSON.stringify({ ok: false, step: "bad_fastgo", r: rBadFast });
    var rBadExec = intentProposeTeamPlan("T", "execute", { tt: teamTac.T, why: "bad", opts: { onExecute: function(){} } });
    if(rBadExec.ok || rBadExec.why !== "non_serializable_action") return JSON.stringify({ ok: false, step: "bad_exec_cb", r: rBadExec });
    var rStale = intentProposeTeamPlan("T", "execute", { tt: teamTac.T, why: "stale", opts: { epoch: (teamTac.T.planEpoch || 1) + 99, action: { kind: "execGo" } } });
    if(rStale.ok || rStale.why !== "stale_epoch") return JSON.stringify({ ok: false, step: "bad_stale", r: rStale });

    // Проверка канала плана CT + planEpoch + snapshot/restore
    var prevEp = teamTac.CT.planEpoch || 1;
    var rCall = intentProposeTeamPlan("CT", "call", { ct: teamTac.CT, call: { site: "A", count: 2, tick: tick, evTick: tick, since: tick, sinceSite: "A" } });
    var ep2 = teamBumpEpoch("CT", "test_ct_plan_804");
    var rPr = intentProposeTeamPlan("CT", "playRetake", { ct: teamTac.CT, value: { site: "A", tick: tick } }, { epoch: ep2 });
    var rSv = intentProposeTeamPlan("CT", "save", { ct: teamTac.CT, saving: true, preSave: false, econDamage: false }, { epoch: ep2 });
    var cCT = INTENT_STATE.committed["TEAM:CT"] && INTENT_STATE.committed["TEAM:CT"].plan;
    var okCT = rCall.ok && rPr.ok && rSv.ok && ep2 === prevEp + 1 && !!cCT && cCT.saving === true && cCT.epoch === ep2 && cCT.site === "A";
    var packed = mkPack(mkSnapshot());
    freshMatch(77);
    mkRestore(mkUnpack(packed));
    var cCTRestored = INTENT_STATE.committed["TEAM:CT"] && INTENT_STATE.committed["TEAM:CT"].plan;
    var okRestore = !!(cCTRestored && cCTRestored.saving === true && cCTRestored.epoch === ep2 && teamTac.CT.planEpoch === ep2);
    if(!okCT || !okRestore){
      return JSON.stringify({ ok: false, step: "ct_plan_or_restore", okCT: okCT, okRestore: okRestore, cCT: cCT, cCTRestored: cCTRestored });
    }
    return JSON.stringify({ ok: true, planProposed: as.planProposed, planCommitted: as.planCommitted, ctEpoch: ep2, fnCount: 0 });
  })()`));
  assert.strictEqual(res.ok, true, `${mapName} stage 8.0.4 plan/closure test failed: ${JSON.stringify(res)}`);
  return res;
}

function assertStage805NoLegacyFacadesTest(mapName) {
  const ownersJson = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild", "owners.json"), "utf8"));
  assert.strictEqual(Object.keys(ownersJson._locks || {}).length, 0, "owners.json _locks must stay empty in 8.0.5");
  const corePath = path.join(ROOT, "dist", `core-${mapName}.js`);
  const ev = load(corePath);
  const res = JSON.parse(ev(`(function(){
    var removed = [
      "setPost","clearPost","setPostRenew","taskYieldAndSet","startRoute","routeDrop",
      "assignNade","nadeCancel","movePath","fightState","fightHoldOff","fightReset",
      "tPhaseSet","tSetSite","tRequestExecute",
      "INTENT_SHADOW_POOL","intentShadowRecord","intentShadowResolveTick"
    ];
    var present = removed.filter(function(name){
      try { return eval("typeof " + name) !== "undefined"; } catch(e) { return false; }
    });
    var d = intentDiagnostics();
    return JSON.stringify({
      ok: present.length === 0 && d.mode === "active" && d.shadowStats === undefined,
      present: present,
      mode: d.mode
    });
  })()`));
  assert.strictEqual(res.ok, true, `${mapName} stage 8.0.5 no-legacy-facades test failed: ${JSON.stringify(res)}`);
  return res;
}

function main() {
  const report = {
    contracts: {
      mirage: assertContractTests("mirage"),
      ancient: assertContractTests("ancient")
    },
    snapshotPendingExec: {
      mirage: assertSnapshotPendingExecTest("mirage"),
      ancient: assertSnapshotPendingExecTest("ancient")
    },
    fetchCoverReject: {
      mirage: assertFetchCoverRejectTest("mirage"),
      ancient: assertFetchCoverRejectTest("ancient")
    },
    activeTaskMode: {
      mirage: assertActiveTaskModeTest("mirage"),
      ancient: assertActiveTaskModeTest("ancient")
    },
    stage803Channels: {
      mirage: assertStage803ChannelsTest("mirage"),
      ancient: assertStage803ChannelsTest("ancient")
    },
    stage804PlanAndNoClosures: {
      mirage: assertStage804PlanAndNoClosures("mirage"),
      ancient: assertStage804PlanAndNoClosures("ancient")
    },
    stage805NoLegacyFacades: {
      mirage: assertStage805NoLegacyFacadesTest("mirage"),
      ancient: assertStage805NoLegacyFacadesTest("ancient")
    },
    unreadAudit: summarizeUnreadPotentialErrors()
  };
  console.log(JSON.stringify(report, null, 2));
}

main();
