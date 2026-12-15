"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("Phase D.1 (DEF-V6-14): закрытие 4 FoW-утечек и разделение наблюдателя ctHabit/aggrObs", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    stepTick(); // инициализирует b.know у всех ботов на первом живом тике

    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var t = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var t0 = t[0], t1 = t[1], c0 = ct[0], c1 = ct[1];

    // 1. knowKill: не должен стирать heardSound/lastIntel рядом с местом смерти врага, если команда его не знала
    bots.forEach(function(o){ o._visible = []; });
    c0.alive = true; t0.alive = true;
    t0.x = t0.baseX = 200; t0.y = t0.baseY = 200; t0.z = -100;
    knowSound(c0, { x: t0.x + 40, y: t0.y, z: t0.z, tick: tick, team: "T", kind: "step" });
    knowIntel(c0, { x: t0.x + 50, y: t0.y, z: t0.z, tick: tick, src: "sound" });
    var taCT = teamAgent("CT");
    if (taCT && taCT.know && taCT.know.enemies) delete taCT.know.enemies[t0.id];
    knowKill(null, t0); // никто из CT не видел и B0.last === null
    var keptSoundUnknown = !!c0.heardSound;
    var keptIntelUnknown = !!c0.lastIntel;

    // Теперь команда знает место убийства t1 (убил c1) -> heardSound у c0 рядом с известной позицией должен стереться
    t1.x = t1.baseX = 240; t1.y = t1.baseY = 240; t1.z = -100;
    knowSound(c0, { x: t1.x + 40, y: t1.y, z: t1.z, tick: tick, team: "T", kind: "step" });
    knowIntel(c0, { x: t1.x + 50, y: t1.y, z: t1.z, tick: tick, src: "sound" });
    c1._visible = [t1]; // c1 видел t1 при убийстве (AUD-002)
    knowKill(c1, t1);
    var clearedSoundKnown = !c0.heardSound;
    var clearedIntelKnown = !c0.lastIntel;

    // 2. intelDeath + commSend: без живого свидетеля (!liveSaw && saw) координаты убийцы приходят с задержкой 24 тика
    var c2 = ct[2], t2 = t[2];
    bots.forEach(function(o){ o._visible = []; if (o._seenAt) o._seenAt = {}; });
    delete beliefLast.CT[t2.id];
    c2._visible = [t2]; // убитый видел убийцу
    t2._visible = [];   // убийца НЕ видел убитого -> Проверка 3 (habitAdd сквозь дым/спину)!
    t2.px = t2.x; t2.py = t2.y; c2.px = c2.x; c2.py = c2.y;
    var habBeforeNoVis = habitTop(c2.id, 1, "T");
    intelDeath(c2, t2, "rifle");
    var habAfterNoVis = habitTop(c2.id, 1, "T");
    var habBlockedWhenUnseen = !habBeforeNoVis && !habAfterNoVis;

    var diedSigNow = teamIntel.CT.sig[teamIntel.CT.sig.length - 1];
    var diedKxNull = diedSigNow && diedSigNow.type === "died" && diedSigNow.kx === null;
    var instantLeak = !!beliefLast.CT[t2.id];
    var pendCountNow = (teamIntel.CT.pend || []).length;

    // Продвигаем тик на 24 вперёд и вызываем teamInfoTick
    for (var s = 0; s < 24; s++){ clockTick(); }
    bots.forEach(function(o){ o._visible = []; });
    teamInfoTick();
    var arrivedAfterDelay = !!beliefLast.CT[t2.id];

    // 3b. Если убийца ВИДЕЛ жертву (kSawVic), habitAdd записывает ТОЛЬКО для obsTeam = killer.team
    var c3 = ct[3], t3 = t[3];
    c3.x = c3.baseX = 650; c3.y = c3.baseY = 650; c3.px = 650; c3.py = 650;
    t3._visible = [c3];
    intelDeath(c3, t3, "rifle");
    var habForT = habitTop(c3.id, 1, "T");
    var habForCT = habitTop(c3.id, 1, "CT");

    // 3c. Изоляция aggrNote / aggrRate по obsTeam
    aggrObs["T:" + c3.id] = { e: 9, r: 5 };
    aggrObs["CT:" + c3.id] = { e: 0, r: 5 };
    aggrObs["T:peer"] = { e: 1, r: 5 };
    aggrObs["CT:peer"] = { e: 3, r: 5 };
    var agT = aggrRate(c3.id, "T");
    var agCT = aggrRate(c3.id, "CT");

    // 4. items.js:287: _pickGo не сбрасывается без FOV / в дыму / при ослеплении
    var c4 = ct[4];
    c4.alive = true; c4.state = "patrol"; c4._sawEnemy = false;
    c4.x = c4.baseX = 300; c4.y = c4.baseY = 300; c4.z = 0;
    c4.facing = 0; // смотрит +X
    c4._pickGo = { x: 100, y: 300, round: roundNum }; // оружие за спиной (-X, вне FOV)
    groundWeapons.length = 0;
    weaponPickupTick();
    var pickKeptOutOfFov = !!c4._pickGo;

    // Теперь смотрим прямо в точку оружия, но ослеплены -> тоже не сбрасывается
    c4.facing = Math.PI;
    c4.blindUntil = tick + 50;
    weaponPickupTick();
    var pickKeptBlind = !!c4._pickGo;

    // Прозрели и смотрим на пустое место без дыма/стены рядом -> сбрасывается
    c4.blindUntil = 0;
    c4.x = c4.baseX = 260; c4.y = c4.baseY = 300;
    c4._pickGo = { x: 240, y: 300, round: roundNum };
    weaponPickupTick();
    var pickClearedWhenVisible = !c4._pickGo;

    return JSON.stringify({
      keptSoundUnknown: keptSoundUnknown,
      keptIntelUnknown: keptIntelUnknown,
      clearedSoundKnown: clearedSoundKnown,
      clearedIntelKnown: clearedIntelKnown,
      habBlockedWhenUnseen: habBlockedWhenUnseen,
      diedKxNull: diedKxNull,
      instantLeak: instantLeak,
      pendCountNow: pendCountNow,
      arrivedAfterDelay: arrivedAfterDelay,
      habForT: !!habForT,
      habForCT: !!habForCT,
      agT: agT,
      agCT: agCT,
      pickKeptOutOfFov: pickKeptOutOfFov,
      pickKeptBlind: pickKeptBlind,
      pickClearedWhenVisible: pickClearedWhenVisible
    });
  })()`);

  const p = JSON.parse(res);
  assert.equal(p.keptSoundUnknown, true);
  assert.equal(p.keptIntelUnknown, true);
  assert.equal(p.clearedSoundKnown, true);
  assert.equal(p.clearedIntelKnown, true);
  assert.equal(p.habBlockedWhenUnseen, true);
  assert.equal(p.diedKxNull, true);
  assert.equal(p.instantLeak, false);
  assert.ok(p.pendCountNow >= 1);
  assert.equal(p.arrivedAfterDelay, true);
  assert.equal(p.habForT, true);
  assert.equal(p.habForCT, false);
  assert.ok(p.agT > 1.3);
  assert.equal(p.agCT, 0);
  assert.equal(p.pickKeptOutOfFov, true);
  assert.equal(p.pickKeptBlind, true);
  assert.equal(p.pickClearedWhenVisible, true);
});

test("Phase D.2 (DEF-V6-15): паритет engSee._c, инвалидация кэшей и память за 15000 тиков", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const t0 = Date.now();
  const res = EV(`(function(){
    freshMatch(11);
    var mismatches = 0, compared = 0;
    var snapSee = function(pairs){
      return {
        pairs: pairs.map(function(p){ return p.ct.id + ":" + p.t.id + ":" + (p.ctSees?1:0) + ":" + (p.tSees?1:0); }).join("|"),
        vis: bots.map(function(b){ return b.id + "=" + (b._visible || []).map(function(e){ return e.id; }).join(",") + "@" + (b._nearestEnemyBot ? b._nearestEnemyBot.id : "-"); }).join(";")
      };
    };

    var maxSpotN = 0, maxWpmN = 0, maxProbAll = 0, maxProbRR = 0;
    for (var i = 0; i < 15000; i++){
      stepTick();
      if (spotCache && (spotCache.__n || 0) > maxSpotN) maxSpotN = spotCache.__n;
      if (typeof WPM !== "undefined" && WPM.n > maxWpmN) maxWpmN = WPM.n;
      if (typeof PROB !== "undefined"){
        if (PROB.all && PROB.all.length > maxProbAll) maxProbAll = PROB.all.length;
        if (PROB.routeResets && PROB.routeResets.length > maxProbRR) maxProbRR = PROB.routeResets.length;
      }
      if (roundState === "live" && tick % 23 === 0 && compared < 220){
        engSee._bypass = false;
        var a = snapSee(engSee());
        engSee._bypass = true;
        var b = snapSee(engSee());
        engSee._bypass = false;
        compared++;
        if (a.pairs !== b.pairs || a.vis !== b.vis) mismatches++;
      }
    }

    // Проверяем инвалидацию WPM/ZDJ при navGraphBump и сброс при resetRound / matchBegin
    buildWaypointPath(bots[0].x, bots[0].y, bots[0].z, SITES.A.x, SITES.A.y, SITES.A.z || 0);
    var wpmBeforeBump = WPM.n;
    navGraphBump();
    buildWaypointPath(bots[0].x, bots[0].y, bots[0].z, SITES.A.x, SITES.A.y, SITES.A.z || 0);
    var wpmAfterBumpGv = WPM.gv === NAV_GRAPH_VER;

    nadeGuessStore("test_runtime_key", { yaw: 1, pitch: 2, str: 1 });
    var hasRtBefore = !!nadeGuessStore("test_runtime_key");
    matchBegin(matchNum + 1, false, true);
    var hasRtAfterMatch = !!nadeGuessStore("test_runtime_key");

    return JSON.stringify({
      compared: compared,
      mismatches: mismatches,
      maxSpotN: maxSpotN,
      maxWpmN: maxWpmN,
      maxProbAll: maxProbAll,
      maxProbRR: maxProbRR,
      wpmBeforeBump: wpmBeforeBump,
      wpmAfterBumpGv: wpmAfterBumpGv,
      hasRtBefore: hasRtBefore,
      hasRtAfterMatch: hasRtAfterMatch
    });
  })()`);
  const elapsedMs = Date.now() - t0;
  try {
    const v8 = require("node:v8");
    const vm = require("node:vm");
    v8.setFlagsFromString("--expose_gc");
    vm.runInNewContext("gc")();
  } catch (_) {}
  const heapMb = Math.round(process.memoryUsage().heapUsed / (1024 * 1024));
  const p = JSON.parse(res);

  assert.ok(p.compared >= 180, "должно быть >= 180 живых сравнений engSee, было " + p.compared);
  assert.equal(p.mismatches, 0, "engSee._c должен быть бит-в-бит идентичен engSee._bypass");
  assert.ok(p.maxSpotN <= 2048);
  assert.ok(p.maxWpmN <= 8000);
  assert.ok(p.maxProbAll <= 2500);
  assert.ok(p.maxProbRR <= 2500);
  assert.equal(p.wpmAfterBumpGv, true);
  assert.equal(p.hasRtBefore, true);
  assert.equal(p.hasRtAfterMatch, false);
  assert.ok(heapMb < 280, "живой heap после GC и 15k тиков не должен расти как в baseline 706-778 MB, получено: " + heapMb + " MB");
  console.log("Phase D.2 15k ticks:", { elapsedMs, heapMb, compared: p.compared, maxSpotN: p.maxSpotN, maxWpmN: p.maxWpmN });
});

test("Phase D.3 (DEF-V6-13): epochBound CT, POST_DWELL emergency, retreat emergency, ctSaveToggle и пересмотр пути сейва", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    stepTick(); // инициализирует b.know у всех ботов на первом живом тике

    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var t = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var c0 = ct[0];

    // 1. taskAlive epochBound для CT
    intentReleaseTask(c0);
    var rSetEp = intentProposeTask(c0, { x: c0.x, y: c0.y, z: c0.z }, SITES.A, true, "hold:mid");
    var epBefore = teamTac.CT.planEpoch;
    var aliveBefore = rSetEp.ok && taskAlive(c0);
    teamBumpEpoch("CT", "проверка epochBound CT");
    var aliveAfterManual = c0._task ? taskAlive(c0) : false; // teamBumpEpoch ещё и сносит epochBound пост сразу

    // Проверяем также напрямую несовпадение epoch у T и CT
    c0._task = { tag: "hold:mid", tb: "hold:mid", lv: taskLevel("hold:mid"), t0: tick, t: tick, round: roundNum, epoch: epBefore };
    var ctStaleEpochBlocked = !taskAlive(c0);

    // 2. taskCanSet POST_DWELL + emergencyOverride
    c0._task = { tag: "hold:mid", tb: "hold:mid", lv: 4, t0: tick - 1, t: tick - 1, round: roundNum, epoch: teamTac.CT.planEpoch };
    var lvOther = Object.keys(TASK_LEVEL).length ? "rebalA" : "hold:A";
    // Возьмём пару тегов ровно того же уровня (hold:A и hold:B -> lv одинаковый)
    c0._task = { tag: "repos:assist", tb: "repos:assist", lv: taskLevel("repos:assist"), t0: tick - 1, t: tick - 1, round: roundNum, epoch: teamTac.CT.planEpoch };
    c0._sawEnemy = false; c0._hurtT = -999;
    var blockedSameLvEarly = taskCanSet(c0, "repos:hurt"); // lv равны -> блокируется POST_DWELL
    c0._sawEnemy = true;
    var allowedSameLvEmergency = taskCanSet(c0, "repos:hurt");
    c0._sawEnemy = false;

    // 3. engagements.js: снятие 160-тикового замка retreat при близком враге (<160)
    bots.forEach(function(o){ o._visible = []; });
    c0.state = "retreat"; c0.stateSince = tick;
    c0.hp = 100; c0._sawEnemy = true; c0._visible = [t[0]]; c0._nearestEnemyBot = t[0];
    c0._nearestEnemyDist = 110; // в упор (< 160)
    c0.decisionTick = -999; c0.planting = false; c0.defusing = false;
    engDecide();
    var leftRetreatClose = c0.state !== "retreat";

    // 4. ctSaveToggle заменяет вечный _noResave: сейв -> ретейк -> повторный сейв разрешён
    while (roundState === "live" && tick < roundStartTick + 10) stepTick();
    teamTac.CT.saving = false;
    teamTac.CT.ct = teamTac.CT;
    if (teamTac.CT._dg) teamTac.CT._dg = { r: roundNum, m: {} };
    // Имитация: ставим бомбу, оставляем 1 CT против 4 T с винтовкой
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = SITES.A.z || 0;
    bomb.plantTick = tick; bomb.explodeTick = tick + 38 * TICK_HZ;
    c0.x = c0.baseX = CT_SPAWN.x; c0.y = c0.baseY = CT_SPAWN.y;
    c0.primary = "M4"; c0.armor = true; c0.kit = false;
    teamTac.CT.planted = true; teamTac.CT.plantSite = "A";
    for (var ci = 1; ci < ct.length; ci++) ct[ci].alive = false;
    bots.forEach(function(o){ if (o.team === "T") o.alive = true; });
    ctBrainSave({ cts: [c0], ct: teamTac.CT, planted: true });
    var save1 = teamTac.CT.saving;

    // Теперь 3 T мертвы, CT 1v1 успевает -> после окончания commitmentTicks (224) переход в ретейк разрешён и нет вечного _noResave
    for (var ti = 1; ti < t.length; ti++) t[ti].alive = false;
    for (var k = 0; k < 230; k++) clockTick();
    if (tick % 16 !== 0) for (var k2 = 0; k2 < 16 - (tick % 16); k2++) clockTick();
    ctBrainSave({ cts: [c0], ct: teamTac.CT, planted: true });
    var toRetake = !teamTac.CT.saving;
    var hasForeverBlock = !!teamTac.CT._noResave;

    // Снова T живы (4v1) и до взрыва 5с -> повторный сейв НЕ заблокирован вечным _noResave!
    bots.forEach(function(o){ if (o.team === "T") o.alive = true; });
    bomb.explodeTick = tick + 5 * TICK_HZ;
    ctBrainSave({ cts: [c0], ct: teamTac.CT, planted: true });
    var resaveAllowed = teamTac.CT.saving;

    // 5. Пересмотр пути сейва при свежем известном враге на пути
    c0.alive = true; c0._saveSpot = { x: 1200, y: 1200, z: 0 };
    c0.path = [[c0.baseX, c0.baseY, 0], [800, 800, 0], [1200, 1200, 0]];
    c0.pathIdx = 1;
    lkpSet("CT", t[0].id, 810, 810, "spotted", 0);
    var blockedRouteDetected = saveRouteBlockedByEnemy(c0);

    return JSON.stringify({
      aliveBefore: aliveBefore,
      aliveAfterManual: aliveAfterManual,
      ctStaleEpochBlocked: ctStaleEpochBlocked,
      blockedSameLvEarly: blockedSameLvEarly,
      allowedSameLvEmergency: allowedSameLvEmergency,
      leftRetreatClose: leftRetreatClose,
      save1: save1,
      toRetake: toRetake,
      hasForeverBlock: hasForeverBlock,
      resaveAllowed: resaveAllowed,
      blockedRouteDetected: blockedRouteDetected
    });
  })()`);

  const p = JSON.parse(res);
  assert.equal(p.aliveBefore, true);
  assert.equal(p.aliveAfterManual, false);
  assert.equal(p.ctStaleEpochBlocked, true);
  assert.equal(p.blockedSameLvEarly, false);
  assert.equal(p.allowedSameLvEmergency, true);
  assert.equal(p.leftRetreatClose, true);
  assert.equal(p.save1, true);
  assert.equal(p.toRetake, true);
  assert.equal(p.hasForeverBlock, false);
  assert.equal(p.resaveAllowed, true);
  assert.equal(p.blockedRouteDetected, true);
});
