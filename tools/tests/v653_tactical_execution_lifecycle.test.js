"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("T1: Mirage splitA_tetris seed=19 full-buy — комбо-раскидка, EXU и позиция носителя C4", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    labSet({ tTac: "splitA_tetris", strict: true });
    freshMatch(19);
    var found = null;
    for(var rn = 1; rn <= 8 && !found; rn++){
      while(roundNum < rn && tick < 80000) stepTick();
      while(roundState !== "live" && roundNum === rn && tick < 85000) stepTick();
      if(roundNum !== rn) break;
      if(teamEco.T.roundType !== "full" && rn < 4) continue;
      if(teamEco.T.roundType !== "full") continue;
      var throwsT = [], detsT = [], prevTags = {}, routeChanges = {}, carLeadViol = 0;
      var bestPlan = null, comboExecItems = [];
      simEvOn("throwNade", function(ph, A, r){
        if(roundNum === rn && ph === "out" && r === true && A[0] && A[0].team === "T"){
          throwsT.push({ tick: tick, bot: A[0].id, type: A[1], why: A[5] || "" });
        }
      });
      simEvOn("detonate", function(ph, A){
        if(roundNum === rn && ph === "in" && A[0] && A[0].team === "T"){
          detsT.push({ tick: tick, bot: A[0].thrower && A[0].thrower.id, type: A[0].type, why: A[0].why || "" });
        }
      });
      for(var i = 0; i < 6500 && roundNum === rn; i++){
        stepTick();
        var tt = teamTac.T;
        if(tt && tt._execPlan && (!bestPlan || tt._execPlan.slotsAssigned > bestPlan.slotsAssigned)){
          bestPlan = JSON.parse(JSON.stringify(tt._execPlan));
        }
        bots.forEach(function(o){
          var tg = o.post ? o.post.tag : "";
          if(prevTags[o.id] !== undefined && prevTags[o.id] !== tg){
            routeChanges[o.id] = (routeChanges[o.id] || 0) + 1;
          }
          prevTags[o.id] = tg;
        });
        var car = bomb && bomb.state === "carried" ? bomb.carrier : null;
        var siteEmp = typeof siteAssess === "function" ? siteAssess("T", tt.site).level === "empty" : false;
        if(car && car.alive && !car.planting && tt && SITES[tt.site] && !siteEmp && !tt.w1Contact && !(car.post && car.post.tag === "bombWait")){
          var s = SITES[tt.site];
          var dCar = Math.hypot(car.x - s.x, car.y - s.y);
          var ent = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole === "entry" && o !== car; })[0];
          var isEndh = bots.some(function(o){ return o.team === "T" && o.alive && o.post && o.post.tag === "endhunt"; });
          if(ent && !isEndh && !(ent.post && ent.post.tag === "coverplant") && dCar < 420 && dCar + 80 < Math.hypot(ent.x - s.x, ent.y - s.y)){
            carLeadViol++;
          }
        }
      }
      if(typeof EXU !== "undefined" && EXU && EXU.items){
        comboExecItems = Object.keys(EXU.items).map(function(k){ return EXU.items[k]; });
      }
      found = {
        round: rn, bestPlan: bestPlan, throwsT: throwsT, detsT: detsT,
        carLeadViol: carLeadViol, routeCT4: routeChanges.CT4 || 0,
        exu: comboExecItems
      };
    }
    return found;
  })()`);

  assert.ok(res, "T1: не найден full-buy раунд в seed=19");
  assert.ok(res.bestPlan && res.bestPlan.slotsAssigned >= 2, `T1: ожидалось slotsAssigned >= 2, получено ${JSON.stringify(res.bestPlan)}`);
  assert.ok(res.exu.length >= res.bestPlan.slotsAssigned, `T1: EXU потерял слоты комбо (exu=${res.exu.length}, slotsAssigned=${res.bestPlan.slotsAssigned})`);
  assert.ok(res.throwsT.length >= 1 && res.detsT.length >= 1, `T1: нет реальных бросков/детонаций T (throws=${res.throwsT.length}, dets=${res.detsT.length})`);
  const activeOrUsed = res.exu.filter(x => (x.stage === "effect_active" || x.stage === "effect_used") && x.stages && x.stages.thrown != null && x.stages.detonated != null);
  assert.ok(activeOrUsed.length >= 1, `T1: в EXU ни одна реально брошенная и сдетонировавшая граната не дошла до effect_active/effect_used: ${JSON.stringify(res.exu)}`);
  assert.equal(res.carLeadViol, 0, `T1: носитель C4 вышел к сайту впереди живого entry (${res.carLeadViol} тиков)`);
  assert.ok(res.routeCT4 <= 15, `T1: избыточные смены маршрута у CT4: ${res.routeCT4}`);
});

test("T2: 8-этапный жизненный цикл EXU + срыв критичного смока (reassign / drop+компенсация)", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    labSet({ tTac: "splitA_tetris", strict: true });
    freshMatch(19);
    var stageHit = { planned:0, bought:0, assigned:0, ready_to_throw:0, thrown:0, detonated:0, effect_active:0, effect_used:0 };
    var fullCycleItems = 0;
    var reassignEv = 0, dropEv = 0, compFlash = 0, gateUnlockedAfterDrop = false;
    // Часть А: фиксируем прохождение всех 8 стадий EXU на одном реальном броске в натуральных/лаб раундах
    for(var r = 1; r <= 6; r++){
      while(roundNum < r && tick < 90000) stepTick();
      while(roundState !== "live" && roundNum === r && tick < 95000) stepTick();
      if(roundNum !== r) break;
      for(var i = 0; i < 6000 && roundNum === r; i++){
        stepTick();
        if(typeof EXU !== "undefined" && EXU && EXU.items){
          Object.keys(EXU.items).forEach(function(k){
            var st = EXU.items[k].stages || {};
            var keys8 = Object.keys(stageHit);
            keys8.forEach(function(sKey){ if(st[sKey] != null) stageHit[sKey]++; });
            if(keys8.every(function(sKey){ return st[sKey] != null; })) fullCycleItems++;
          });
        }
      }
      if(fullCycleItems > 0) break;
    }

    // Часть Б: принудительный срыв критичного смока у исполнителя и проверка адаптации EXU
    labSet({});
    freshMatch(3);
    while(roundState !== "live") stepTick();
    for(var k = 0; k < 200; k++) stepTick();
    bots.forEach(function(b){ if(b.team === "T"){ b.alive = true; nadeChangeStock(b.nades, "smoke", 1); nadeChangeStock(b.nades, "flash", 1); } });
    var tt = teamTac.T;
    tt.site = "A";
    var tOwn = bots.filter(function(b){ return b.team === "T" && b.tRole === "support"; })[0] || bots.filter(function(b){ return b.team === "T"; })[0];
    if (tOwn.nadeTask) nadeCancel(tOwn, "test-reset");
    if (tOwn.nadeQueue) nadeSetNadeQueue(tOwn, []);
    var sA = SITES.A, gA = GEO.A;
    var tgt = { x: (gA.tEntry.x + sA.x)/2, y: (gA.tEntry.y + sA.y)/2 };
    var ar = assignNade(tOwn, "smoke", tgt, "тест критичного смока A", {
      lineup: true, from: {x: tOwn.x, y: tOwn.y, z: tOwn.z},
      until: tick + 256, now: true, exec: true, npm: "exec",
      comboId: "test_combo", site: "A", planEpoch: tt.planEpoch, skipRouteCheck: true, skipTaskCheck: true, source: "combo"
    });
    stepTick();
    var exuBefore = EXU && Object.keys(EXU.items).length ? Object.keys(EXU.items).map(function(id){ return EXU.items[id]; }) : [];
    // Срыв №1: отбираем задачу и смок у исполнителя (как при гибели/сбое) — должен сработать reassign
    if(tOwn.nadeTask){
      tOwn.nades.smoke = 0;
      nadeTaskEnd(tOwn, "тест срыва", 1, true);
    }
    simEvOn("exuEv", function(ph, A){
      if(ph !== "in") return;
      if(A[0] === "reassign") reassignEv++;
      if(A[0] === "drop") dropEv++;
    });
    for(var m = 0; m < 120; m++){
      stepTick();
      if(bots.some(function(b){ return b.team === "T" && b.nadeTask && b.nadeTask.source === "reassign" && b.nadeTask.type === "flash"; })) compFlash++;
    }
    // Срыв №2: лишаем смоков всю команду, гарантируем свободного с флешкой — обязан сработать drop + exuGate + compFlash
    var carNow = bomb && bomb.state === "carried" ? bomb.carrier : null;
    bots.forEach(function(b){
      if(b.team === "T"){
        b.nades.smoke = 0;
        if(b.nadeTask && b.nadeTask.type === "smoke") nadeTaskEnd(b, "нет смоков", 1, true);
        if(b.tRole === "support" && b !== carNow){ b.nadeTask = null; nadeChangeStock(b.nades, "flash", 1); }
      }
    });
    for(var m2 = 0; m2 < 90; m2++){
      stepTick();
      if(bots.some(function(b){ return b.team === "T" && b.nadeTask && b.nadeTask.source === "reassign" && b.nadeTask.type === "flash"; })) compFlash++;
    }
    gateUnlockedAfterDrop = !!exuGate(tt).go;
    return {
      stageHit: stageHit, fullCycleItems: fullCycleItems, assignOk: ar.ok, exuBeforeCount: exuBefore.length,
      reassignEv: reassignEv, dropEv: dropEv, compFlash: compFlash, gateUnlockedAfterDrop: gateUnlockedAfterDrop
    };
  })()`);

  for (const st of ["planned", "bought", "assigned", "ready_to_throw", "thrown", "detonated", "effect_active", "effect_used"]) {
    assert.ok(res.stageHit[st] > 0, `T2: стадия EXU "${st}" не зафиксирована (${JSON.stringify(res.stageHit)})`);
  }
  assert.ok(res.fullCycleItems >= 1, `T2: ни один одиночный объект EXU не прошёл все 8 стадий (${JSON.stringify(res.stageHit)})`);
  assert.equal(res.assignOk, true, "T2: assignNade для критичного смока отказал");
  assert.ok(res.reassignEv >= 1, `T2: не сработал reassign при срыве №1 (reassign=${res.reassignEv})`);
  assert.ok(res.dropEv >= 1, `T2: не сработал drop при срыве №2 (drop=${res.dropEv})`);
  assert.ok(res.compFlash >= 1, `T2: не выдана компенсирующая флешка после drop (compFlash=${res.compFlash})`);
  assert.equal(res.gateUnlockedAfterDrop, true, "T2: exuGate завис после drop без смоков");
});

test("T3: Различие замыслов Pop, Exec, Take, Split, Fake в планировании и exuGate", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(7);
    while(roundState !== "live") stepTick();
    var mPop = comboModeOf({ label: "A Pop: Jungle smoke" }, { style: "exec" });
    var mExec = comboModeOf({ label: "Full A Exec" }, { style: "exec" });
    var mTake = comboModeOf({ label: "Mid Take control" }, { style: "exec" });
    var mSplit = comboModeOf({ label: "A Split: Stairs" }, { style: "split" });
    var mFake = comboModeOf({ label: "B Fake pressure" }, { style: "fake" });

    var tt = teamTac.T; tt.site = "A";
    var cur = exuCur();
    // Проверка pop vs exec поведения exuGate с летящей флешкой (до взрыва > 18 тиков)
    cur.items = {
      1: { id: 1, type: "flash", site: "A", crit: true, state: "flying", owner: "T2", why: "поп", eta: tick + 40, done: false }
    };
    tt._execPlan = { mode: "pop", site: "A" };
    var gPopFar = exuGate(tt);
    cur.items[1].eta = tick + 12;
    var gPopNear = exuGate(tt);

    cur.items = {
      2: { id: 2, type: "smoke", site: "A", crit: true, state: "forming", owner: "T2", why: "смок", useAt: tick + 30, done: false }
    };
    tt._execPlan = { mode: "exec", site: "A" };
    var gExecForming = exuGate(tt);
    cur.items[2].state = "ready";
    var gExecReady = exuGate(tt);

    return {
      modes: { mPop: mPop, mExec: mExec, mTake: mTake, mSplit: mSplit, mFake: mFake },
      gPopFarGo: gPopFar.go, gPopNearGo: gPopNear.go,
      gExecFormingGo: gExecForming.go, gExecReadyGo: gExecReady.go
    };
  })()`);

  assert.deepEqual(res.modes, { mPop: "pop", mExec: "exec", mTake: "take", mSplit: "split", mFake: "fake" });
  assert.equal(res.gPopFarGo, false, "T3: pop должен ждать пока до взрыва флешки > 18 тиков");
  assert.equal(res.gPopNearGo, true, "T3: pop должен открывать выход за <= 18 тиков до хлопка флешки");
  assert.equal(res.gExecFormingGo, false, "T3: exec должен ждать раскрытия критичного смока");
  assert.equal(res.gExecReadyGo, true, "T3: exec должен открываться когда смок раскрыт");
});

test("T4: Экономический резерв postplant и адаптация комбо к бюджету", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(11);
    while(roundState !== "live") stepTick();
    var npFull = teamNadePlan("T", "full");
    var hasReserveOrFull = Object.keys(npFull).some(function(id){ return (npFull[id] || []).length >= 2; });
    // Симулируем eco/force бюджет: забираем смоки/дорогую утилиту и оставляем 2 флешки / 1 смок
    var tt = teamTac.T; tt.site = "A"; tt.phase = "setup"; tt._execPlan = null;
    teamEco.T.roundType = "eco";
    bots.forEach(function(b){
      if(b.team !== "T") return;
      b.nadeTask = null; b.nadeQueue = null; b._sawEnemy = false;
      b.nades = { smoke: 0, flash: b.tRole === "support" ? 2 : 0, he: 0, molly: b.tRole === "igl" ? 1 : 0, inc: 0 };
    });
    var ecoPlan = execPlanBuild(tt, bomb && bomb.carrier, "T", { fast: true });
    // И проверяем что при 0 гранат не залипает и выдаёт честный fallback/none
    bots.forEach(function(b){ if(b.team === "T") b.nades = { smoke:0, flash:0, he:0, molly:0, inc:0 }; });
    tt._execPlan = null;
    var emptyPlan = execPlanBuild(tt, bomb && bomb.carrier, "T", {});
    return {
      hasReserveOrFull: hasReserveOrFull,
      ecoMode: ecoPlan && ecoPlan.mode,
      ecoSlots: ecoPlan ? ecoPlan.slotsAssigned : 0,
      ecoVar: ecoPlan ? ecoPlan.variant : null,
      ecoCrit: ecoPlan ? ecoPlan.critCount : -1,
      ecoLabel: ecoPlan ? ecoPlan.label : "",
      emptyVar: emptyPlan && emptyPlan.variant
    };
  })()`);

  assert.equal(res.hasReserveOrFull, true, "T4: teamNadePlan(full) должен планировать >= 2 гранат на ключевые роли (вкл. резерв)");
  assert.ok(["pop", "exec", "take", "split", "fake"].includes(res.ecoMode), `T4: некорректный режим ecoPlan (${res.ecoMode})`);
  assert.equal(res.ecoCrit, 0, `T4: при eco без смоков не должно быть критичных смок-слотов (crit=${res.ecoCrit}, label=${res.ecoLabel})`);
  assert.ok(!/smoke/i.test(res.ecoLabel || ""), `T4: при eco без смоков не должно выбираться смоковое комбо (${res.ecoLabel})`);
  assert.ok(res.ecoSlots >= 1 || res.ecoVar === "partial" || res.ecoVar === "fallback", `T4: некорректная адаптация комбо к бюджету (slots=${res.ecoSlots}, var=${res.ecoVar})`);
  assert.ok(res.emptyVar === "fallback" || res.emptyVar === "none", `T4: при 0 гранат ожидался fallback/none, получено ${res.emptyVar}`);
});

test("T5: Натуральные матчи Mirage и Ancient без labSet (по 3 сида)", () => {
  for (const map of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${map}.js`));
    const res = EV(`(function(){
      var seeds = [5, 12, 21];
      var fullRounds = 0, fullWithNades = 0, carLeadViol = 0, ctUncovered = 0;
      for(var si = 0; si < seeds.length; si++){
        freshMatch(seeds[si]);
        var lastR = -1, rThrows = 0, sawFull = false, seedFull = 0, w1Entered = false, uncovStreak = 0;
        for(var t = 0; t < 35000 && roundState !== "matchover" && seedFull < 1; t++){
          stepTick();
          var isFullT = teamEco.T.roundType === "full" || teamEco.T.roundType === "buy";
          if(roundNum !== lastR){
            if(sawFull){
              fullRounds++; seedFull++;
              if(rThrows > 0) fullWithNades++;
            }
            lastR = roundNum; rThrows = 0; w1Entered = false; uncovStreak = 0;
            sawFull = (roundState === "live" || roundState === "freeze") && isFullT;
          }
          if(!sawFull && roundState === "live" && isFullT) sawFull = true;
          if(roundState === "live" && teamTac.T){
            if(nadesInAir.some(function(n){ return n.team === "T"; })) rThrows++;
            var tt = teamTac.T, s = SITES[tt.site];
            var car = bomb && bomb.state === "carried" ? bomb.carrier : null;
            if(!w1Entered && s && bots.some(function(o){ return o.team === "T" && o.alive && o !== car && (o.tRole === "entry" || o.tRole === "support" || o.tRole === "awp") && (onSite(s, o.x, o.y) || Math.hypot(o.x - s.x, o.y - s.y) < 450); })){
              w1Entered = true;
            }
            var emp = typeof siteAssess === "function" && siteAssess("T", tt.site).level === "empty";
            if(!w1Entered && car && car.alive && !car.planting && s && tt.tac && tt.tac.style !== "fake" && !emp && !tt.w1Contact && !(car.post && car.post.tag === "bombWait")){
              var ent = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole === "entry" && o !== car; })[0];
              var isEndh = bots.some(function(o){ return o.team === "T" && o.alive && o.post && o.post.tag === "endhunt"; });
              if(ent && !isEndh && !(ent.post && ent.post.tag === "coverplant") && Math.hypot(car.x - s.x, car.y - s.y) < 380 && Math.hypot(car.x - s.x, car.y - s.y) + 90 < Math.hypot(ent.x - s.x, ent.y - s.y)){
                carLeadViol++;
              }
            }
            if(t % 16 === 0 && bomb.state === "carried" && teamTac.CT && !teamTac.CT.saving && !(teamTac.CT.call && (teamTac.CT.call.bombSeen || teamTac.CT.call.undefended || teamTac.CT.call.count >= 3)) && !teamTac.CT.bombDown){
              var cts = bots.filter(function(o){ return o.team === "CT" && o.alive; });
              if(cts.length >= 3 && (tick - roundStartTick) > 640){
                var cA = cts.some(function(o){ return Math.hypot(o.x - SITES.A.x, o.y - SITES.A.y) < 750 || (o.post && Math.hypot(o.post.x - SITES.A.x, o.post.y - SITES.A.y) < 750); });
                var cB = cts.some(function(o){ return Math.hypot(o.x - SITES.B.x, o.y - SITES.B.y) < 750 || (o.post && Math.hypot(o.post.x - SITES.B.x, o.post.y - SITES.B.y) < 750); });
                if(!cA || !cB){
                  uncovStreak++;
                  if(uncovStreak === 8) ctUncovered++;
                } else {
                  uncovStreak = 0;
                }
              }
            }
          }
        }
      }
      return { map: ${JSON.stringify(map)}, fullRounds: fullRounds, fullWithNades: fullWithNades, carLeadViol: carLeadViol, ctUncovered: ctUncovered };
    })()`);
    assert.ok(res.fullRounds >= 1, `T5 (${map}): нет full-buy раундов`);
    assert.ok(res.fullWithNades >= 1, `T5 (${map}): на full-buy раундах не зафиксированы гранаты T (${res.fullWithNades}/${res.fullRounds})`);
    assert.equal(res.carLeadViol, 0, `T5 (${map}): носитель C4 вышел впереди entry (${res.carLeadViol})`);
    assert.equal(res.ctUncovered, 0, `T5 (${map}): CT оголили второй сайт без кола (${res.ctUncovered})`);
  }
});
