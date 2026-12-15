"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function loadCore(mapName = "mirage") {
  const src = fs.readFileSync(path.join(ROOT, "dist", `core-${mapName}.js`), "utf8");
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
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.__SIM_NO_STORE = true;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return ctx.__ev;
}

test("7.8.1-1 (негативный): assignNade запрещает выдачу при активных fetch / plantspot / planting даже с !from / allowQueue / preempt / skipTaskCheck, но не блокирует fetchCover", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 64; i++) stepTick();
    roundState = "live";
    var b = bots.find(function(o){ return o.team === "T" && o.alive; });
    b.nades = { smoke: 1, flash: 2, he: 1, molly: 1, inc: 0 };
    var target = { x: SITES.A.x, y: SITES.A.y, z: SITES.A.z || 0 };

    // 1. На задаче fetch (!from + bkey + skipTaskCheck + allowQueue + preempt)
    intentProposeTask(b, target, null, false, "fetch");
    var rFetch = intentProposeNade(b, "smoke", target, "кросс", { bkey: "T.exec.cross.A", exec: true, skipTaskCheck: true, allowQueue: true, preempt: true });

    // 2. На задаче plantspot
    intentProposeTask(b, target, null, false, "plantspot");
    var rPlant = intentProposeNade(b, "flash", target, "под пик", { lineup: true, from: { x: b.x, y: b.y, z: b.z }, exec: true, skipTaskCheck: true });

    // 3. Во время b.planting = true
    intentReleaseTask(b);
    b.planting = true;
    var rPlanting = intentProposeNade(b, "smoke", target, "смок", { bkey: "T.exec.smoke.A", exec: true });
    b.planting = false;

    // 4. Задача fetchCover НЕ должна ошибочно попадать под noNadeTask
    var hasNoNadeFetch = taskProp("fetch", "noNadeTask");
    var hasNoNadePlant = taskProp("plantspot", "noNadeTask");
    var hasNoNadeCover = taskProp("fetchCover", "noNadeTask");

    return {
      rFetchOk: rFetch.ok, rFetchWhy: rFetch.why,
      rPlantOk: rPlant.ok, rPlantWhy: rPlant.why,
      rPlantingOk: rPlanting.ok, rPlantingWhy: rPlanting.why,
      taskFree: !b.nadeTask && !(b.nadeQueue && b.nadeQueue.length),
      hasNoNadeFetch, hasNoNadePlant, hasNoNadeCover
    };
  })()`);
  assert.equal(res.rFetchOk, false);
  assert.equal(res.rPlantOk, false);
  assert.equal(res.rPlantingOk, false);
  assert.equal(res.taskFree, true);
  assert.equal(res.hasNoNadeFetch, true);
  assert.equal(res.hasNoNadePlant, true);
  assert.equal(res.hasNoNadeCover, false);
});

test("7.8.1-2 (негативный): setPost(fetch/plantspot) синхронно снимает nadeTask и всю nadeQueue без задержки и 1-тикового ре-попа", () => {
  const ev = loadCore("ancient");
  const res = ev(`(function(){
    freshMatch(120);
    for (var i = 0; i < 64; i++) stepTick();
    roundState = "live";
    var b = bots.find(function(o){ return o.team === "T" && o.alive; });
    b.nades = { smoke: 1, flash: 2, he: 0, molly: 1, inc: 0 };
    var fromPt = { x: b.x, y: b.y, z: b.z };
    var tgt1 = { x: SITES.B.x, y: SITES.B.y, z: SITES.B.z || 0 };
    var tgt2 = { x: SITES.B.x + 40, y: SITES.B.y, z: SITES.B.z || 0 };

    // Ставим первую гранату и вторую в очередь
    var r1 = intentProposeNade(b, "molly", tgt1, "тест очереди 1", { lineup: true, from: fromPt, exec: true, skipSelfWhy: true, skipRouteCheck: true });
    var r2 = intentProposeNade(b, "flash", tgt2, "тест очереди 2", { lineup: true, from: fromPt, exec: true, allowQueue: true, skipSelfWhy: true, skipRouteCheck: true });
    var hadTaskAndQ = !!(b.nadeTask && b.nadeQueue && b.nadeQueue.length === 1);

    // Переводим бота на plantspot даже когда он стоит точно в fromPt (ранее R22 держал конфликт 24 тика!)
    var sp = intentProposeTask(b, tgt1, null, false, "plantspot");
    var syncCleared = !b.nadeTask && (!b.nadeQueue || b.nadeQueue.length === 0) && b.post && b.post.tag === "plantspot";

    // Следующие 5 тиков проверяем, что из очереди ничего не выскочило
    var repop = false;
    updateNadeTasks();
    if (b.nadeTask || (b.nadeQueue && b.nadeQueue.length)) repop = true;
    for (var k = 0; k < 5; k++) {
      stepTick();
      if (b.post && b.post.tag === "plantspot" && (b.nadeTask || (b.nadeQueue && b.nadeQueue.length))) repop = true;
    }

    return { r1Ok: r1.ok, r2Ok: r2.ok, hadTaskAndQ, spOk: sp.ok, syncCleared, repop };
  })()`);
  assert.equal(res.r1Ok, true);
  assert.equal(res.r2Ok, true);
  assert.equal(res.hadTaskAndQ, true);
  assert.equal(res.spOk, true);
  assert.equal(res.syncCleared, true);
  assert.equal(res.repop, false);
});

test("7.8.1-3 (позитивный handoff): отмена nadeTask+nadeQueue при plantspot передаёт EXU-слот живому тиммейту без потери раскидки", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 64; i++) stepTick();
    roundState = "live";
    var tt = teamTac.T;
    var site = tt.site || "A";
    var gS = GEO[site] || GEO.A, sPt = SITES[site] || SITES.A;
    var ts = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var car = ts[0], mate = ts.find(function(o){ return o !== car && o.tRole !== "lurker"; }) || ts[1];
    car.nades = { smoke: 1, flash: 1, he: 0, molly: 0, inc: 0 };
    mate.nades = { smoke: 1, flash: 1, he: 0, molly: 0, inc: 0 };
    car.tRole = "support";
    mate.tRole = "support";
    tt.phase = "setup";
    tt.execTick = tick + 128;

    // Позиционируем носителя и тиммейта на безопасном подходе к сайту, чтобы assignNade и exuReassign прошли по реальным правилам
    var fromPt = { x: gS.tEntry.x, y: gS.tEntry.y, z: gS.tEntry.z || (typeof navOnlyZ === "function" ? navOnlyZ(gS.tEntry.x, gS.tEntry.y) : 0) };
    moveSetX(car, fromPt.x); moveSetY(car, fromPt.y); if (fromPt.z != null) navSetZ(car, fromPt.z);
    moveSetX(mate, fromPt.x - 16); moveSetY(mate, fromPt.y); if (fromPt.z != null) navSetZ(mate, fromPt.z);
    car._nplan = null; mate._nplan = null;
    intentReleaseTask(car); intentReleaseTask(mate);
    var tgtSm = { x: gS.ctEntry.x, y: gS.ctEntry.y, z: gS.ctEntry.z || 0 };
    var tgtFl = { x: sPt.x, y: sPt.y, z: sPt.z || 0 };
    var rMain = intentProposeNade(car, "smoke", tgtSm, "тест handoff смока", {
      lineup: true, from: fromPt, range: 4000, now: true, exec: true, npm: "exec", site: site,
      skipSelfWhy: true, skipRouteCheck: true
    });
    var rQueued = intentProposeNade(car, "flash", tgtFl, "тест handoff очереди флешки", {
      lineup: true, from: fromPt, range: 4000, now: true, exec: true, comboId: "test_handoff_combo",
      npm: "exec", site: site, allowQueue: true, skipSelfWhy: true, skipRouteCheck: true
    });
    exuTick(tt);
    var itemsArr = Object.values(exuCur().items);
    var itBefore1 = itemsArr.find(function(x){ return x && x.owner === car.id && x.type === "smoke"; });
    var itBefore2 = itemsArr.find(function(x){ return x && x.owner === car.id && x.type === "flash"; });
    var idBefore = itBefore1 ? itBefore1.id : null;
    var idBefore2 = itBefore2 ? itBefore2.id : null;

    // Носитель получает plantspot -> nadeTask и nadeQueue синхронно отменяются, EXU получает goneWhy, exuTick переназначает оба слота!
    intentProposeTask(car, sPt, null, false, "plantspot");
    var clearedCar = !car.nadeTask && (!car.nadeQueue || car.nadeQueue.length === 0);
    exuTick(tt);
    var itAfter = idBefore != null ? exuCur().items[idBefore] : null;
    var itAfter2 = idBefore2 != null ? exuCur().items[idBefore2] : null;
    return {
      rMainOk: rMain.ok, rQueuedOk: rQueued.ok,
      idBefore: idBefore, idBefore2: idBefore2,
      clearedCar: clearedCar,
      afterState: itAfter ? itAfter.state : null,
      afterOwner: itAfter ? itAfter.owner : null,
      afterRe: itAfter ? itAfter.re : null,
      after2State: itAfter2 ? itAfter2.state : null,
      after2Owner: itAfter2 ? itAfter2.owner : null,
      after2Re: itAfter2 ? itAfter2.re : null
    };
  })()`);
  assert.equal(res.rMainOk, true);
  assert.equal(res.rQueuedOk, true);
  assert.ok(res.idBefore != null && res.idBefore2 != null, "Оба EXU-слота (текущий и из очереди) должны существовать");
  assert.equal(res.clearedCar, true);
  assert.equal(res.afterState, "assigned", "Критичный смок должен передаться тиммейту без потери");
  assert.equal(res.after2State, "assigned", "Комбо-слот из nadeQueue также должен передаться тиммейту без потери");
  assert.ok(res.afterOwner && res.afterRe >= 1, "EXU слот 1 должен перейти к тиммейту");
  assert.ok(res.after2Owner && res.after2Re >= 1, "EXU слот 2 (из очереди) должен перейти к тиммейту");
});

test("7.8.2-1: execReconcileSameSiteTactic сохраняет EXU/очередь/HUD без сиротских слотов при смене тактики на том же сайте", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 64; i++) stepTick();
    roundState = "live";
    var tt = teamTac.T;
    var site = "A";
    var aTacs = (typeof T_TACTICS !== "undefined" ? T_TACTICS : []).filter(function(t){ return t && t.site === site; });
    var oldTac = aTacs[0] || tt.tac;
    var newTac = aTacs[1] || aTacs[0] || tt.tac;
    tt.tac = oldTac; tt.site = site; tt.phase = "setup"; tt.execTick = tick + 128; tt.planEpoch = 1;
    var gS = GEO[site] || GEO.A, sPt = SITES[site] || SITES.A;
    var ts = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var fromPt = { x: gS.tEntry.x, y: gS.tEntry.y, z: gS.tEntry.z || (typeof navOnlyZ === "function" ? navOnlyZ(gS.tEntry.x, gS.tEntry.y) : 0) };
    ts[0].nades = { smoke: 1, flash: 1, he: 0, molly: 1, inc: 0 };
    ts[1].nades = { smoke: 1, flash: 1, he: 0, molly: 1, inc: 0 };
    moveSetX(ts[0], fromPt.x); moveSetY(ts[0], fromPt.y); if (fromPt.z != null) navSetZ(ts[0], fromPt.z);
    moveSetX(ts[1], fromPt.x - 16); moveSetY(ts[1], fromPt.y); if (fromPt.z != null) navSetZ(ts[1], fromPt.z);
    intentReleaseTask(ts[0]); intentReleaseTask(ts[1]);
    var r1 = intentProposeNade(ts[0], "smoke", { x: gS.ctEntry.x, y: gS.ctEntry.y, z: gS.ctEntry.z || 0 }, "тест same-site 1", {
      lineup: true, from: fromPt, range: 4000, now: true, exec: true, npm: "exec", site: site, comboId: "ss_c1", skipSelfWhy: true, skipRouteCheck: true
    });
    var r2 = intentProposeNade(ts[1], "molly", { x: sPt.x, y: sPt.y, z: sPt.z || 0 }, "тест same-site 2", {
      lineup: true, from: fromPt, range: 4000, now: true, exec: true, npm: "exec", site: site, comboId: "ss_c1", skipSelfWhy: true, skipRouteCheck: true
    });
    exuTick(tt);
    if (typeof exuBuildHudSnapshot === "function") exuBuildHudSnapshot(tt);
    var beforeIds = Object.keys(exuCur().items).map(Number);

    tt.tac = newTac;
    if (typeof execReconcileSameSiteTactic === "function") execReconcileSameSiteTactic(tt, oldTac, newTac, "тест same-site", "T");
    if (typeof exuBuildHudSnapshot === "function") exuBuildHudSnapshot(tt);
    var E = exuCur();
    var orphans = [];
    for (var id in E.items) {
      var it = E.items[id];
      if (!it || it.voided || it.state !== "assigned") continue;
      var ow = bots.find(function(o){ return o.id === it.owner; });
      var hasTask = ow && ow.nadeTask && ow.nadeTask.exu === it.id;
      var hasQ = ow && Array.isArray(ow.nadeQueue) && ow.nadeQueue.some(function(q){ return q && q.exu === it.id; });
      if (!hasTask && !hasQ) orphans.push(it.id);
    }
    var hud = tt._execHud && Array.isArray(tt._execHud.slots) ? tt._execHud.slots : [];
    var hudMismatch = hud.filter(function(s){ return s.exuId != null && !E.items[s.exuId]; }).length;
    return {
      r1Ok: r1.ok, r2Ok: r2.ok,
      beforeN: beforeIds.length,
      preservedN: beforeIds.filter(function(id){ return !!E.items[id]; }).length,
      orphansN: orphans.length,
      hudMismatch: hudMismatch,
      epTacId: tt._execPlan ? tt._execPlan.tacId : null,
      newTacId: newTac ? newTac.id : null
    };
  })()`);
  assert.equal(res.r1Ok, true);
  assert.equal(res.r2Ok, true);
  assert.ok(res.beforeN >= 2);
  assert.equal(res.preservedN, res.beforeN, "Существующие EXU-элементы должны сохраниться при same-site смене");
  assert.equal(res.orphansN, 0, "Не должно быть сиротских assigned-слотов без nadeTask/nadeQueue");
  assert.equal(res.hudMismatch, 0, "HUD не должен ссылаться на несуществующие EXU ID");
});

test("7.8.3a-1 (AUD-005 / REG-014): повторный freshMatch(sameSeed) в чистом Node с MK_LOAD и при MK_LOAD=null совпадает бит в бит и хранит SERIES/OPP при keepProfile=true", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      function runFingerprint(seed, ticks){
        freshMatch(seed, false);
        for (var i = 0; i < ticks; i++) {
          stepTick();
          if (roundState === "matchover") break;
        }
        return JSON.stringify({
          tick: tick, roundNum: roundNum, score: score,
          eventsN: events.length,
          bots: bots.map(function(b){
            return [b.id, b.team, b.alive, b.hp, b.money, Math.round(b.x*1000), Math.round(b.y*1000), Math.round((b.z||0)*1000), b.primary, b.weapon, b.post ? b.post.tag : null, b.nadeTask ? b.nadeTask.type : null];
          })
        });
      }
      // Загрязняем состояние другим матчем и кешами
      freshMatch(77, false);
      for (var j = 0; j < 2000; j++) stepTick();

      // Эталонный запуск с MK_LOAD
      var fpWithMk = runFingerprint(100, 1200);

      // Отключаем MK_LOAD — работает только явный coreMatchReset()
      MK_LOAD = null;
      var fpNoMk = runFingerprint(100, 1200);

      // Проверка keepProfile = true для SERIES и OPP
      SERIES = { bo: 3, maps: { 1: "sp" } };
      OPP = { by: { sp: { matches: 2, tacMem: {}, ctSetupMem: {}, habit: {}, aggr: {} } } };
      freshMatch(101, true);
      var keptSeries = !!(SERIES && SERIES.maps && SERIES.maps[1] === "sp");
      var keptOpp = !!(OPP && OPP.by && OPP.by.sp && OPP.by.sp.matches === 2);
      freshMatch(102, false);
      var clearedOpp = (OPP === null);

      return { same: fpWithMk === fpNoMk, fpWithMk: fpWithMk, fpNoMk: fpNoMk, keptSeries: keptSeries, keptOpp: keptOpp, clearedOpp: clearedOpp };
    })()`);
    assert.equal(res.same, true, `${mapName}: coreMatchReset при MK_LOAD=null должен дать идентичный результат с MK_LOAD`);
    assert.equal(res.keptSeries, true, `${mapName}: keepProfile=true должен сохранять SERIES`);
    assert.equal(res.keptOpp, true, `${mapName}: keepProfile=true должен сохранять OPP`);
    assert.equal(res.clearedOpp, true, `${mapName}: keepProfile=false должен очищать OPP`);
  }
});

test("7.8.3a-2 (AUD-017): 3-уровневый контракт памяти и перенос PLAYER_MEM через MEM_BOX при swapSides", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 64; i++) stepTick();
    roundState = "live"; roundStartTick = tick;
    var c = matchMemoryContract();
    var tBot = bots.find(function(o){ return o.team === "T"; });
    var half1TTeam = SIDE_TEAM.T;
    pmNote("CT", tBot, { x: SITES.A.x, y: SITES.A.y, tick: tick });
    oppMemObserve("CT", "site_A", true, { site: "A" });
    var pmBeforeKeys = Object.keys(PLAYER_MEM.by).length;
    var oppBefore = oppMemRate("CT", "site_A");

    // Первая смена сторон: старый PLAYER_MEM уходит в MEM_BOX[half1TTeam], для новой половины PLAYER_MEM чист
    swapSides();
    var pmAfterSwap1Keys = Object.keys(PLAYER_MEM.by).length;
    var oppAfterSwap1 = oppMemRate("CT", "site_A");

    // Повторная смена сторон (возврат расклада первой половины в овертайме): память восстанавливается из MEM_BOX
    swapSides();
    var pmAfterSwap2Keys = Object.keys(PLAYER_MEM.by).length;
    var oppAfterSwap2 = oppMemRate("CT", "site_A");

    return {
      has3Tiers: !!(c && Array.isArray(c.round) && Array.isArray(c.matchOpponentModel) && Array.isArray(c.series)),
      hasPmInContract: !!(c && c.matchOpponentModel.indexOf("PLAYER_MEM") >= 0),
      half1TTeam: half1TTeam,
      pmBeforeKeys: pmBeforeKeys, pmAfterSwap1Keys: pmAfterSwap1Keys, pmAfterSwap2Keys: pmAfterSwap2Keys,
      oppBeforeTrials: oppBefore.trials, oppAfterSwap1Trials: oppAfterSwap1.trials, oppAfterSwap2Trials: oppAfterSwap2.trials
    };
  })()`);
  assert.equal(res.has3Tiers, true);
  assert.equal(res.hasPmInContract, true);
  assert.equal(res.pmBeforeKeys, 1);
  assert.equal(res.pmAfterSwap1Keys, 0, "После смены сторон PLAYER_MEM для нового расклада должен быть пуст");
  assert.equal(res.pmAfterSwap2Keys, 1, "При возврате расклада в овертайме PLAYER_MEM должен восстановиться из MEM_BOX");
  assert.equal(res.oppBeforeTrials, 1);
  assert.equal(res.oppAfterSwap1Trials, 0);
  assert.equal(res.oppAfterSwap2Trials, 1);
});

test("7.8.3a-3 (AUD-020): mapSiteKeys возвращает актуальные ключи плентов и согласован с pmRegion", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      freshMatch(100);
      var ks = mapSiteKeys();
      return {
        ks: ks,
        sKeys: Object.keys(SITES),
        regA: pmRegion(SITES.A),
        regB: pmRegion(SITES.B),
        regM: pmRegion({ x: -9999, y: -9999 })
      };
    })()`);
    assert.deepEqual(res.ks, res.sKeys);
    assert.deepEqual(res.ks, ["A", "B"]);
    assert.equal(res.regA, "A");
    assert.equal(res.regB, "B");
    assert.equal(res.regM, "M");
  }
});

test("7.8.3a-4 (AUD-022): метаморфический тест FoW — ecoKnowQuery/enemyEcoGuess инвариантны к скрытым деньгам и оружию невидимых врагов", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 64; i++) stepTick();
    roundState = "live";
    // Гарантируем отсутствие контакта
    bots.forEach(function(o){ o._visible = []; });
    var q0 = ecoKnowQuery("T");
    var g0 = enemyEcoGuess("T");

    // Меняем скрытую истину невидимых CT (деньги, AWP, броня, гранаты)
    var cts = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    cts.forEach(function(c){
      economySetMoney(c, 16000);
      equipmentSetPrimary(c, "AWP");
      damageSetArmor(c, true);
      nadeSetNades(c, { smoke: 1, flash: 2, he: 1, molly: 0, inc: 1 });
    });
    var q1 = ecoKnowQuery("T");
    var g1 = enemyEcoGuess("T");
    var invQuery = JSON.stringify(q0) === JSON.stringify(q1);
    var invGuess = JSON.stringify(g0) === JSON.stringify(g1);

    // Мутация возвращённой копии ecoKnowTeamView не должна менять внутреннее состояние ECO_KNOW
    var firstCtId = cts[0].id;
    q1.rows[firstCtId].m = 99999;
    var q1Check = ecoKnowQuery("T");
    var copyIsolated = q1Check.rows[firstCtId].m !== 99999;

    // После реального визуального контакта с AWP фасад обновляется законно
    var t0 = bots.find(function(o){ return o.team === "T" && o.alive; });
    cts[0].weapon = WEAPONS.AWP;
    t0._visible = [cts[0]];
    ecoKnowSeeTick();
    var q2 = ecoKnowQuery("T");

    return {
      invQuery: invQuery,
      invGuess: invGuess,
      copyIsolated: copyIsolated,
      sawAwp: q2.rows[firstCtId].gun === "AWP"
    };
  })()`);
  assert.equal(res.invQuery, true, "ecoKnowQuery не должен читать скрытые деньги/оружие невидимых врагов");
  assert.equal(res.invGuess, true, "enemyEcoGuess не должен реагировать на невидимые изменения врага");
  assert.equal(res.copyIsolated, true, "ecoKnowTeamView должен возвращать копию, а не ссылку на ECO_KNOW");
  assert.equal(res.sawAwp, true, "После легального визуального контакта ecoKnowQuery должен отразить замеченную AWP");
});
