"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("Phase C.1 (DEF-V6-13): DecisionGateway и teamBumpEpoch для T и CT", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();

    var g1 = decisionGateTry("T", "execCombo", { commitmentTicks: 96, gain: 6, switchingCost: 2, reason: "шаг 1" });
    var g2 = decisionGateTry("T", "execCombo", { commitmentTicks: 96, gain: 6, switchingCost: 2, reason: "шаг 2" });
    var gHys = decisionGateTry("CT", "ctPlayRetake", { commitmentTicks: 0, gain: 0.4, switchingCost: 1.0, hysteresis: 0.2, reason: "гистерезис" });
    var gEm = decisionGateTry("T", "execCombo", { commitmentTicks: 96, emergency: true, epochBump: true, reason: "экстренно" });

    var ctEp0 = teamTac.CT.planEpoch || 1;
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    intentProposeTask(ct, { x: ct.x, y: ct.y, z: ct.z }, SITES.A, true, "hold:mid");
    var epCt1 = teamBumpEpoch("CT", "тест CT эпохи");

    var t0 = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    t0.nades = { smoke: 1, flash: 2, molly: 1, inc: 0, he: 0, dec: 0 };
    t0.nadeTask = null; t0.nadeQueue = [];
    intentProposeNade(t0, "smoke", SITES.A, "очередь1", { lineup: true, from: { x: t0.x, y: t0.y, z: t0.z }, planEpoch: teamTac.T.planEpoch, exec: true, skipSelfWhy: true, skipTaskCheck: true, skipDupCheck: true });
    intentProposeNade(t0, "flash", SITES.A, "очередь2", { lineup: true, from: { x: t0.x, y: t0.y, z: t0.z }, planEpoch: teamTac.T.planEpoch, exec: true, allowQueue: true, skipSelfWhy: true, skipTaskCheck: true, skipDupCheck: true });
    var qBefore = (t0.nadeQueue || []).length;
    teamBumpEpoch("T", "тест сброса очереди");
    var qAfter = (t0.nadeQueue || []).length;
    var tAfter = !t0.nadeTask;

    return JSON.stringify({
      g1Ok: g1.ok, g2Why: g2.why, g2Ok: g2.ok,
      gHysOk: gHys.ok, gHysWhy: gHys.why,
      gEmOk: gEm.ok, ctEp0: ctEp0, epCt1: epCt1,
      qBefore: qBefore, qAfter: qAfter, tAfter: tAfter
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.g1Ok, true);
  assert.equal(parsed.g2Ok, false);
  assert.equal(parsed.g2Why, "commitment");
  assert.equal(parsed.gHysOk, false);
  assert.equal(parsed.gHysWhy, "hysteresis");
  assert.equal(parsed.gEmOk, true);
  assert.equal(parsed.epCt1, parsed.ctEp0 + 1);
  assert.equal(parsed.qBefore, 1);
  assert.equal(parsed.qAfter, 0);
  assert.equal(parsed.tAfter, true);
});

test("Phase C.2 (DEF-V6-09): сквозной execPickInitialCombo и согласованность teamNadePlan", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    // Проверяем full-buy и eco режим выбора комбо
    var aSplit = T_TACTICS.find(function(t){ return t.site === "A" && t.style === "split"; }) || T_TACTICS[0];
    bots.forEach(function(b){ if (b.team === "T") { economySetMoney(b, 6000); equipmentSetPrimary(b, "AK47"); damageSetArmor(b, true); } });
    var fullIntent = execPickInitialCombo(aSplit, "T", "full");
    var ecoIntent = execPickInitialCombo(aSplit, "T", "eco");

    teamTac.T.tac = aSplit; teamTac.T.site = aSplit.site; teamTac.T.comboIntent = fullIntent;
    teamEco.T._tnp = null;
    var npPlan = teamNadePlan("T", "full");
    var planCnt = { smoke: 0, flash: 0, molly: 0, he: 0 };
    Object.keys(npPlan).forEach(function(bid){
      (npPlan[bid] || []).forEach(function(tp){
        var k = isFireNade(tp) ? "molly" : tp;
        planCnt[k] = (planCnt[k] || 0) + 1;
      });
    });

    return JSON.stringify({
      hasFullCombo: !!fullIntent.comboId,
      fullMode: fullIntent.mode,
      fullNeedSm: fullIntent.needed.smoke,
      ecoNeedSm: ecoIntent.needed.smoke,
      planSmoke: planCnt.smoke,
      planFlash: planCnt.flash
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.hasFullCombo, true, "на full-buy должен подбираться comboId");
  assert.ok(parsed.fullNeedSm >= 1, "comboIntent.needed должен отражать нужные смоки");
  assert.equal(parsed.ecoNeedSm, 0, "в eco режиме не должен планироваться дорогой смок-экзек");
  assert.ok(parsed.planSmoke >= parsed.fullNeedSm, "teamNadePlan должен закрывать smoke-потребность комбо");
});

test("Phase C.3 (DEF-V6-10): снятие лимитов (carrier back-throw и 3+ гранат на игрока без EXEC_QUEUE_N)", () => {
  const planSrc = fs.readFileSync(path.join(ROOT, "engine/nades/plan.js"), "utf8");
  assert.equal(/\!\(carrier\s*&&\s*carrier\s*===\s*b\)/.test(planSrc), false, "жёсткий бан carrier===b должен быть удалён из plan.js");
  assert.equal(/\(\s*b\.nadeQueue\s*\|\|\s*\[\]\s*\)\.length\s*>=\s*EXEC_QUEUE_N/.test(planSrc), false, "искусственный потолок EXEC_QUEUE_N должен быть удалён из plan.js");

  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    var ts = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker"; });
    var combo = (naiCombosBy("T", "A") || []).find(function(cb){ return cb.slots && cb.slots.length >= 3; });
    if (!combo) return JSON.stringify({ hasCombo: false });

    // Даём все нужные гранаты одному тыловому игроку (остальным — 0), чтобы проверить снятие потолка 2 гранаты
    var solo = ts.find(function(b){ return b !== bomb.carrier && b.tRole !== "entry"; }) || ts[0];
    ts.forEach(function(b){
      b.nadeTask = null; b.nadeQueue = []; b._nplan = []; b._task = null; intentReleaseTask(b);
      b.nades = (b === solo) ? { smoke: 2, flash: 2, molly: 1, inc: 0, he: 1, dec: 0 } : { smoke: 0, flash: 0, molly: 0, inc: 0, he: 0, dec: 0 };
      b.baseX = moveSetX(b, combo.slots[0].from.x);
      b.baseY = moveSetY(b, combo.slots[0].from.y);
      navSetZ(b, combo.slots[0].from.z != null ? combo.slots[0].from.z : visFloorAt(b.x, b.y));
    });
    teamTac.T.site = "A"; teamTac.T.phase = "setup"; teamTac.T.execTick = tick + 600;
    teamTac.T._execPlan = null;
    teamTac.T.comboIntent = { mode: "exec", comboId: combo.id, label: combo.label };
    var ep = execPlanBuild(teamTac.T, bomb.carrier, "T");

    var soloCount = (solo.nadeTask ? 1 : 0) + (solo.nadeQueue || []).length;
    var throwTicks = ep && ep.slots ? ep.slots.filter(function(s){ return s.owner === solo.id; }).map(function(s){ return s.syncThrowTick; }) : [];
    var monotonic = true;
    for (var i = 1; i < throwTicks.length; i++) {
      if (throwTicks[i] < throwTicks[i - 1] + NADE_GAP) monotonic = false;
    }

    return JSON.stringify({
      hasCombo: true,
      assigned: ep ? ep.slotsAssigned : 0,
      soloCount: soloCount,
      throwTicks: throwTicks,
      monotonic: monotonic
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.hasCombo, true, "должно быть комбо с >= 3 слотами на Mirage A");
  assert.ok(parsed.soloCount >= 3, `один игрок должен принимать 3+ слота без лимита EXEC_QUEUE_N (получено ${parsed.soloCount})`);
  assert.equal(parsed.monotonic, true, `цепочка бросков одного игрока должна идти последовательно с >= NADE_GAP (${parsed.throwTicks})`);
});

test("Phase C.4 (DEF-V6-11): 3D naiSafeAltLineup (без дублей/других этажей) и переназначение molly/flash в EXU", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    var ts = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker"; });
    var b0 = ts[0], b1 = ts[1];
    b0.nades = { smoke: 1, flash: 2, molly: 1, inc: 0, he: 0, dec: 0 };
    b1.nades = { smoke: 1, flash: 2, molly: 1, inc: 0, he: 0, dec: 0 };
    b0._nplan = []; b1._nplan = [];

    // Проверка usedIds для naiSafeAltLineup
    var cand = (naiLineupsBy("T", "A", "exec", "flash") || [])[0];
    var alt1 = cand ? naiSafeAltLineup(b0, "T", "A", "exec", "flash", cand.to, {}) : null;
    var used = {}; if (alt1 && (alt1.naiId || alt1.id)) used[alt1.naiId || alt1.id] = 1;
    var alt2 = cand ? naiSafeAltLineup(b0, "T", "A", "exec", "flash", cand.to, used) : null;
    var noDupAlt = !alt1 || !alt2 || (alt1.naiId || alt1.id) !== (alt2.naiId || alt2.id);

    // Проверка переназначения molly в exuReassign (на реальном лайнапе комбо)
    var molLu = (naiLineupsBy("T", "A", "exec", "molly") || [])[0] || cand;
    var it = {
      id: 99, grenade_instance_id: "G-19-1-99", type: molLu ? nadeCanonType(molLu.type) : "molly",
      x: molLu ? molLu.to.x : SITES.A.x, y: molLu ? molLu.to.y : SITES.A.y, ez: molLu ? molLu.to.z : SITES.A.z,
      from: molLu ? { x: molLu.from.x, y: molLu.from.y, z: molLu.from.z } : null,
      luId: molLu ? (molLu.naiId || molLu.id) : null,
      why: "тест молотов комбо", site: "A", owner: b0.id, crit: false, mode: "exec",
      state: "failed", stage: "failed", comboId: "test_combo", re: 0, done: false
    };
    if (molLu && molLu.from) {
      b1.baseX = moveSetX(b1, molLu.from.x); b1.baseY = moveSetY(b1, molLu.from.y);
      navSetZ(b1, molLu.from.z != null ? molLu.from.z : visFloorAt(molLu.from.x, molLu.from.y));
    }
    b0.baseX = moveSetX(b0, SITES.B.x); b0.baseY = moveSetY(b0, SITES.B.y);
    b1.nadeTask = null; b1.nadeQueue = [];
    var okRe = exuReassign(it, teamTac.T);

    return JSON.stringify({
      noDupAlt: noDupAlt,
      okRe: okRe,
      newOwner: it.owner
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.noDupAlt, true, "naiSafeAltLineup обязан исключать уже занятые usedIds");
  assert.equal(parsed.okRe, true, "exuReassign должен поддерживать переназначение molly/flash, а не только smoke");
  assert.ok(parsed.newOwner && parsed.newOwner !== "EX", "новый владелец должен быть назначен");
});

test("Phase C.5 (DEF-V6-12): честный EXU impact, lost_on_death и точный учёт бросков в round.js:322", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    var E = exuCur();
    var t0 = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];

    // 1) Скрытая флешка без атакующих и flashAff=0 не должна давать effect_used
    var fakeFlash = { id: 77, type: "flash", x: -9999, y: -9999, ez: 0, thrownAt: tick - 20, detAt: tick - 2, flashAff: 0 };
    teamTac.T.phase = "execute";
    var usedFakeFlash = exuImpactUsed(fakeFlash, teamTac.T);

    // 2) Гибель бота с гранатами: 1 дропнутая фиксируется dropped_on_death (E.dropped), остальные — lost_on_death (E.loss) без двойного учёта
    t0.nades = { smoke: 1, flash: 2, molly: 1, inc: 0, he: 0, dec: 0 };
    var lossBefore = (E.loss && E.loss.T) || 0;
    var dropBefore = (E.dropped && E.dropped.T) || 0;
    applyDamage(null, t0, 999, "world", {});
    var lossAfter = (E.loss && E.loss.T) || 0;
    var dropAfter = (E.dropped && E.dropped.T) || 0;
    var hasLossEv = E.ev.some(function(e){ return e.kind === "lost_on_death" && e.bot === t0.id && e.total === 3; });
    var hasDropEv = E.ev.some(function(e){ return e.kind === "dropped_on_death" && e.bot === t0.id; });

    // 3) Не-комбо бросок не перехватывает зарезервированную гранату активного комбо
    var t1 = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker"; })[0];
    var stoleBlocked = false;
    if (t1) {
      t1.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0, dec: 0 };
      t1.nadeTask = null; t1.nadeQueue = [];
      teamTac.T.phase = "setup";
      teamTac.T.comboIntent = {
        mode: "exec", comboId: "test_c_reserve", label: "Test Reserve",
        needed: { smoke: 1, flash: 1, molly: 0, he: 0 },
        slots: [{ type: "smoke", dest: "CT", plannedOwner: t1.id, status: "planned" }]
      };
      var rSteal = intentProposeNade(t1, "smoke", { x: SITES.A.x, y: SITES.A.y, z: SITES.A.z }, "тест кражи", { now: true, source: "tactical" });
      stoleBlocked = !!(rSteal && !rSteal.ok);
    }

    return JSON.stringify({
      usedFakeFlash: usedFakeFlash,
      lossDelta: lossAfter - lossBefore,
      dropDelta: dropAfter - dropBefore,
      hasLossEv: hasLossEv,
      hasDropEv: hasDropEv,
      stoleBlocked: stoleBlocked
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.usedFakeFlash, false, "флешка с flashAff=0 вдали/за стеной не может помечаться effect_used");
  assert.equal(parsed.lossDelta, 3, "при смерти с 4 гранатами 1 дропается, остальные 3 уходят в E.loss");
  assert.equal(parsed.dropDelta, 1, "1 дропнутая граната должна учитываться в E.dropped");
  assert.equal(parsed.hasLossEv, true, "должно эмититься событие lost_on_death на оставшиеся 3 гранаты");
  assert.equal(parsed.hasDropEv, true, "должно эмититься событие dropped_on_death на 1 дропнутую гранату");
  assert.equal(parsed.stoleBlocked, true, "не-комбо assignNade не должен забирать комбо-резерв");

  const roundSrc = fs.readFileSync(path.join(ROOT, "engine/match/round.js"), "utf8");
  assert.match(roundSrc, /simEvOn\("throwNade",\s*function\(ph,\s*A,\s*res\)\{\s*if\(ph === "out" && res/, "round.js:322 должен записывать бросок только на ph === 'out' && res");
});

test("Phase C.6 (C+): runupStart 3D z + notBefore ожидание, boughtAt из _nplan и синхронные смоки комбо", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    labSet({ tTac: "splitA_tetris", strict: true });
    freshMatch(19);
    while ((roundNum < 5 || roundState !== "live") && tick < 50000) stepTick();

    // 1. Тест assignNade подтягивает boughtAt из b._nplan даже если opts.boughtAt не задан
    var tBot = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    tBot.nades.flash = Math.max(tBot.nades.flash || 0, 1);
    tBot._nplan = [{ t: "flash", m: "now", boughtAt: 12345 }];
    tBot.nadeTask = null; tBot.nadeQueue = []; tBot._sawEnemy = false;
    var ePt = GEO.A && GEO.A.tEntry ? GEO.A.tEntry : SITES.A;
    tBot.baseX = moveSetX(tBot, ePt.x); tBot.baseY = moveSetY(tBot, ePt.y);
    navSetZ(tBot, ePt.z != null ? ePt.z : visFloorAt(ePt.x, ePt.y));
    var rAssign = intentProposeNade(tBot, "flash", { x: SITES.A.x, y: SITES.A.y, z: SITES.A.z }, "тест под пик", {
      now: true, npm: "now", skipSelfWhy: true, source: "tactical"
    });
    var pickedBoughtAt = tBot.nadeTask ? tBot.nadeTask.boughtAt : null;
    if (tBot.nadeTask) nadeTaskEnd(tBot, "cleanup test", 0);

    // 2. Тест runupStart возвращает 3D z, а runupTick ждёт до notBefore - leadTicks
    var origWeapon = tBot.weapon;
    if (WEAPONS.USP) tBot.weapon = WEAPONS.USP;
    var luList = (naiIndex().lineups || []).filter(function(l){
      return l && !l.q && l.runup && l.from && l.from.z != null;
    });
    var luWalk = null, st0 = null, tRun = null;
    for (var li = 0; li < luList.length; li++) {
      var candLu = luList[li];
      tBot.baseX = moveSetX(tBot, candLu.from.x); tBot.baseY = moveSetY(tBot, candLu.from.y);
      navSetZ(tBot, candLu.from.z);
      var probeRun = {
        type: nadeCanonType(candLu.type),
        x: candLu.to.x, y: candLu.to.y, z: candLu.to.z,
        from: { x: candLu.from.x, y: candLu.from.y, z: candLu.from.z },
        luZ: candLu.from.z,
        until: tick + 400,
        notBefore: tick + 200,
        naiRunup: candLu.runup,
        tag: "lineup:exec",
        exec: true,
        comboId: "test_cplus"
      };
      var probeSt = runupStart(tBot, probeRun, candLu.runup);
      if (probeSt) { luWalk = candLu; st0 = probeSt; tRun = probeRun; break; }
    }
    var runZOk = !!(st0 && st0.z != null && Math.abs(st0.z - luWalk.from.z) < 60);
    var runWaits = false, runEndZOk = false;
    if (st0 && tRun) {
      tRun.runStart = st0; tRun.runPh = "to";
      tBot.baseX = moveSetX(tBot, st0.x); tBot.baseY = moveSetY(tBot, st0.y);
      navSetZ(tBot, st0.z);
      tBot._nv = [0, 0]; tBot.curSpeed = 0;
      tBot.post = null; tBot.state = "patrol";
      runupTick(tBot, tRun);
      runWaits = (tRun.runPh === "to");
      tRun.notBefore = tick; // разрешаем старт разбега
      runupTick(tBot, tRun);
      runEndZOk = !!(tRun.runEnd && tRun.runEnd.z != null);
    }
    tBot.weapon = origWeapon;

    // 3. Проверка Mirage splitA_tetris r=1..6: чистый старт (без мутаций проверки 1-2 на tBot), хотя бы в одном раунде комбо с >=1 крит-смоком и >=2 слотами, и без bought=null у комбо EXU
    labSet({ tTac: "splitA_tetris", strict: true });
    freshMatch(19);
    var maxSlots = 0, maxCrit = 0, usedCritSmokes = 0, comboNullBought = 0;
    var checkedR = {};
    while (roundNum <= 6 && roundState !== "matchover" && tick < 80000) {
      stepTick();
      if (roundState === "live" && teamTac.T && teamTac.T._execPlan) {
        var ep = teamTac.T._execPlan;
        if ((ep.slotsAssigned || 0) > maxSlots) maxSlots = ep.slotsAssigned;
        if ((ep.critCount || 0) > maxCrit) maxCrit = ep.critCount;
      }
      if (EXU && EXU.items) {
        Object.keys(EXU.items).forEach(function(k){
          var x = EXU.items[k];
          var uk = roundNum + ":" + x.id;
          if (x.comboId && x.stages && x.stages.bought == null && !checkedR["nb:" + uk]) {
            checkedR["nb:" + uk] = 1;
            comboNullBought++;
          }
          if (x.type === "smoke" && x.crit && (x.stage === "effect_used" || x.stage === "effect_active") && !checkedR["sm:" + uk]) {
            checkedR["sm:" + uk] = 1;
            usedCritSmokes++;
          }
        });
      }
    }

    return JSON.stringify({
      rAssignOk: !!(rAssign && rAssign.ok),
      pickedBoughtAt: pickedBoughtAt,
      hasLuWalk: !!luWalk,
      runZOk: runZOk,
      runWaits: runWaits,
      runEndZOk: runEndZOk,
      maxSlots: maxSlots,
      maxCrit: maxCrit,
      usedCritSmokes: usedCritSmokes,
      comboNullBought: comboNullBought
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.rAssignOk, true);
  assert.equal(parsed.pickedBoughtAt, 12345, "assignNade обязан подтягивать boughtAt из b._nplan при отсутствии opts.boughtAt");
  assert.equal(parsed.hasLuWalk, true);
  assert.equal(parsed.runZOk, true, "runupStart обязан возвращать координату z");
  assert.equal(parsed.runWaits, true, "runupTick в фазе 'to' обязан ждать notBefore - leadTicks");
  assert.equal(parsed.runEndZOk, true, "runupTick обязан заполнять 3D z в runEnd");
  assert.ok(parsed.maxCrit >= 1 && parsed.maxSlots >= 2, `на раундах 1..6 splitA_tetris должен быть комбо-выход с crit>=1 и slots>=2 (было crit=${parsed.maxCrit}, slots=${parsed.maxSlots})`);
  assert.ok(parsed.usedCritSmokes >= 1, `критический смок комбо должен дойти до effect_used/effect_active (было ${parsed.usedCritSmokes})`);
  assert.equal(parsed.comboNullBought, 0, "у комбо-гранат не должно быть bought=null");
});
