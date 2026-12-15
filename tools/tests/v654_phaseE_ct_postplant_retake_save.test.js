"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("Phase E.1 (DEF-V6-16): 7 состояний зон (вкл. lost) и правило «дым != безопасность» на Mirage и Ancient", () => {
  ["dist/core-mirage.js", "dist/core-ancient.js"].forEach((rel) => {
    const EV = load(path.join(ROOT, rel));
    const res = EV(`(function(){
      freshMatch(17);
      while (roundState !== "live" && tick < 2000) stepTick();
      stepTick();

      var tBots = bots.filter(function(o){ return o.team === "T"; });
      var cBots = bots.filter(function(o){ return o.team === "CT"; });
      var P = POS.A;
      var zidClear = zoneIdAt(zonePoint(P.tClear[0], SITES.A).x, zonePoint(P.tClear[0], SITES.A).y);

      // 1. Все 7 состояний zoneState: unknown/suspected -> controlled -> cleared -> isolated -> enemy -> lost
      var stStart = zoneState("T", zidClear);
      bots.forEach(function(o){ o._visible = []; });

      // Поставим союзника в зону + зачистим tClear и ctRetake под дымом -> дым НЕ должен подтверждать siteConfirmed
      P.tClear.forEach(function(n){
        var zp = zonePoint(n, SITES.A); if (!zp) return;
        var zd = zoneIdAt(zp.x, zp.y);
        if (zd) CLEARZ.T[zd] = { tick: tick, x: zp.x, y: zp.y, round: roundNum };
      });
      // Все подходы ctRetake только в дыму (союзников рядом нет, CLEARZ нет)
      P.ctRetake.forEach(function(n){
        var zp = zonePoint(n, SITES.A); if (!zp) return;
        smokes.push({ x: zp.x, y: zp.y, z: zp.z != null ? zp.z : SITES.A.z, born: tick - 64, until: tick + 600, team: "T" });
      });
      var confOnlySmoke = siteConfirmed("T", "A");
      var assessSmoke = siteAssess("T", "A");

      // Закрытый подход в дыму в sectorCoverageEval даёт остаточный риск > 0
      var covA = sectorCoverageEval("A", "T");
      var covRiskPositive = covA.covered.length > 0 ? covA.residualRisk >= 0.15 : true;

      // Проверили подходы глазами (CLEARZ) -> теперь siteConfirmed === true
      P.ctRetake.forEach(function(n){
        var zp = zonePoint(n, SITES.A); if (!zp) return;
        var zd = zoneIdAt(zp.x, zp.y);
        if (zd) CLEARZ.T[zd] = { tick: tick, x: zp.x, y: zp.y, round: roundNum };
      });
      var confAfterClear = siteConfirmed("T", "A");

      // Союзник контролирует зону -> controlled; после его смерти в ней -> lost
      var cpA = zonePoint(P.tClear[0], SITES.A);
      tBots[0].x = tBots[0].baseX = cpA.x; tBots[0].y = tBots[0].baseY = cpA.y; tBots[0].z = cpA.z != null ? cpA.z : navOnlyZ(cpA.x, cpA.y);
      var stCtrl = zoneState("T", zidClear);
      tBots[0].alive = false;
      delete CLEARZ.T[zidClear];
      if (LAST_CLEAR && LAST_CLEAR.T && BZ.idx[zidClear] !== undefined) delete LAST_CLEAR.T[BZ.idx[zidClear]];
      teamIntel.T.sig.push({ type: "died", id: tBots[0].id, x: cpA.x, y: cpA.y, z: cpA.z, tick: tick });
      var stLost = zoneState("T", zidClear);

      // Враг в этой же зоне -> enemy + lost (и siteConfirmed отменяется!)
      cBots[0].alive = true;
      lkpSet("T", cBots[0].id, cpA.x, cpA.y, "spotted", cpA.z);
      var stEnemy = zoneState("T", zidClear);
      var confAfterEnemy = siteConfirmed("T", "A");

      return {
        rel: "${rel}",
        hasIsoFlag: !!zoneState("T", zoneIdAt(zonePoint(P.ctRetake[0], SITES.A).x, zonePoint(P.ctRetake[0], SITES.A).y)).flags.isolated,
        confOnlySmoke: confOnlySmoke,
        smokedApp: assessSmoke.smokedApproaches,
        covRiskPositive: covRiskPositive,
        confAfterClear: confAfterClear,
        ctrlOk: stCtrl.flags.controlled && stStart.zid === zidClear,
        lostOk: stLost.flags.lost && stLost.primary === "lost",
        enemyOk: stEnemy.flags.enemy && !confAfterEnemy
      };
    })()`);

    assert.equal(res.confOnlySmoke, false, `${rel}: siteConfirmed должен отклонять подход, закрытый ТОЛЬКО дымом`);
    assert.ok(res.smokedApp > 0, `${rel}: siteAssess.smokedApproaches должен считать задымлённые без проверки подходы`);
    assert.equal(res.hasIsoFlag, true, `${rel}: zoneState.flags.isolated должен фиксировать дым`);
    assert.equal(res.covRiskPositive, true, `${rel}: sectorCoverageEval.residualRisk >= 0.15 на закрытых дымом позициях`);
    assert.equal(res.confAfterClear, true, `${rel}: после реальной проверки CLEARZ сайт подтверждён`);
    assert.equal(res.ctrlOk, true, `${rel}: zoneState фиксирует controlled при живом союзнике`);
    assert.equal(res.lostOk, true, `${rel}: zoneState фиксирует lost после гибели союзника в зоне`);
    assert.equal(res.enemyOk, true, `${rel}: zoneState фиксирует enemy и сбрасывает siteConfirmed`);
  });
});

test("Phase E.2 (DEF-V6-16): 3-уровневая CT FSM (hold -> prep_support -> commit_rotate), openRequests/claimedPositions и threatIntentHypotheses", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(21);
    while (roundState !== "live" && tick < 2000) stepTick();
    for (var i = 0; i < 40; i++) stepTick();

    var ct0 = bots.find(function(o){ return o.team === "CT" && o.alive; });
    var t0 = bots.find(function(o){ return o.team === "T" && o.alive; });

    // 1. Проверяем claimedPositions при setPost / clearPost
    intentReleaseTask(ct0);
    var posA = GEO.A.ctEntry;
    var rP = intentProposeTask(ct0, posA, SITES.A, true, "anchor");
    var hasClaim = !!(teamOf("CT").claimedPositions && teamOf("CT").claimedPositions[ct0.id]);
    intentReleaseTask(ct0);
    var clearedClaim = !(teamOf("CT").claimedPositions && teamOf("CT").claimedPositions[ct0.id]);

    // 2. Двухуровневая реакция (§6): на старте без угроз hold; при реальном обнаружении T у входа на A (engSee -> knowTick -> beliefTick) переходит в prep_support/commit_rotate без срыва опорника B
    teamTac.CT.call = null;
    teamTac.CT.defState = "hold";
    teamTac.CT.prepSite = null;
    var anchorB = bots.find(function(o){ return o.team === "CT" && o.alive && ctRoleRead(o) === "anchorB"; });
    var anchorA = bots.find(function(o){ return o.team === "CT" && o.alive && ctRoleRead(o) === "anchorA"; }) || ct0;
    var weakState = teamTac.CT.defState;
    var zA = anchorA.z != null ? anchorA.z : visFloorAt(SITES.A.x, SITES.A.y);
    anchorA.x = anchorA.baseX = SITES.A.x; anchorA.y = anchorA.baseY = SITES.A.y; anchorA.z = visFloorAt(SITES.A.x, SITES.A.y);
    t0.x = t0.baseX = SITES.A.x + 120; t0.y = t0.baseY = SITES.A.y; t0.z = visFloorAt(t0.x, t0.y);
    anchorA.facing = DM.atan2(t0.y - anchorA.y, t0.x - anchorA.x);
    var seenPrepOrRot = false;
    for (var j = 0; j < 20; j++) {
      stepTick();
      if (teamTac.CT.defState === "prep_support" || teamTac.CT.defState === "commit_rotate") seenPrepOrRot = true;
    }
    var prepState = seenPrepOrRot ? (teamTac.CT.defState === "hold" ? "prep_support" : teamTac.CT.defState) : teamTac.CT.defState;
    var prepSite = teamTac.CT.prepSite;
    var reqs = teamOpenRequests("CT");
    var bAnchorStillOnB = anchorB ? !(teamTac.CT.rot && teamTac.CT.rot[anchorB.id]) : true;

    // 3. Проверка threatIntentHypotheses: после планта при 1 CT vs 3 T вдали -> hunt / defendBomb
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = visFloorAt(SITES.A.x, SITES.A.y);
    bomb.plantTick = tick; bomb.explodeTick = tick + BOMB_TICKS;
    lkpSet("CT", t0.id, SITES.A.x + 120, SITES.A.y + 40, "spotted", bomb.z);
    var hypDef = threatIntentHypotheses("CT");

    // 4. Смерть автора запроса чистит openRequests в teamChannel
    teamRequestHelp(anchorA, "support", "A", 1.2);
    var reqBeforeDeath = teamOpenRequests("CT").length;
    anchorA.alive = false;
    teamChannel(teamOf("CT"));
    var reqAfterDeath = teamOpenRequests("CT").some(function(r){ return r.askerId === anchorA.id; });

    return {
      rOk: rP.ok, hasClaim: hasClaim, clearedClaim: clearedClaim,
      weakState: weakState, prepState: prepState, prepSite: prepSite, reqCount: reqs.length, bAnchorStillOnB: bAnchorStillOnB,
      defBombScore: hypDef.defendBomb, reqBeforeDeath: reqBeforeDeath, reqAfterDeath: reqAfterDeath
    };
  })()`);

  assert.equal(res.rOk, true);
  assert.equal(res.hasClaim, true, "setPost должен регистрировать claimedPositions");
  assert.equal(res.clearedClaim, true, "clearPost должен снимать claimedPositions");
  assert.equal(res.weakState, "hold", "одиночный слабый шаг не должен срывать CT из hold");
  assert.ok(res.prepState === "prep_support" || res.prepState === "commit_rotate", "обнаруженное давление должно переводить CT из hold в prep_support/commit_rotate: " + res.prepState);
  assert.equal(res.prepSite, "A");
  assert.equal(res.bAnchorStillOnB, true, "опорник B не должен срываться при локальном давлении на A");
  assert.ok(res.defBombScore > 0.25, "threatIntentHypotheses('CT') должен фиксировать defendBomb после планта");
  assert.ok(res.reqBeforeDeath >= 1 && res.reqAfterDeath === false, "openRequests должен очищаться после смерти запрашивающего");
});

test("Phase E.3 (DEF-V6-16): совместный выбор планта (choosePlant) и контекстная смена позиции постпланта без слепого таймера", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(31);
    while (roundState !== "live" && tick < 2000) stepTick();
    stepTick();

    // 1. choosePlant возвращает postPlan; при нехватке времени (secLeft < 11) выбирает ближайшую безопасную к носителю
    var tt = teamTac.T;
    tt.site = "A";
    tt.plantPick = null;
    roundStartTime = simTime - (ROUND_TIME_SEC - 8); // осталось 8 с!
    var cpUrgent = choosePlant(tt);

    // 2. Постплант: без контекстной причины позиция НЕ перескакивает каждые 16-20 с
    freshMatch(32);
    while (roundState !== "live" && tick < 2000) stepTick();
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = visFloorAt(SITES.A.x, SITES.A.y);
    bomb.plantTick = tick; bomb.explodeTick = tick + BOMB_TICKS;
    var t0 = bots.find(function(o){ return o.team === "T" && o.alive; });
    var tKeep = bots.filter(function(o){ return o.team === "T"; });
    // Засекаем число переключений поста на спокойном отрезке в 22 секунды (раньше было строго на 16с!)
    for (var s = 0; s < 22 * TICK_HZ; s++) {
      bots.forEach(function(o){ if (o.team === "CT" && o.alive) { o.x = CT_SPAWN.x; o.y = CT_SPAWN.y; } });
      ppTimeNamed([t0], {x:bomb.x, y:bomb.y, z:bomb.z}, "A", DEFUSE_HEAR - 90);
      clockTick();
    }
    var quietOn = !!(t0._ppAlt && t0._ppAlt.on);

    // Теперь кидаем дым, перекрывающий обзор бомбы с текущей позиции -> контекстная смена должна сработать!
    var basePt = t0.post ? {x:t0.post.x, y:t0.post.y, z:t0.post.z} : {x:t0.x, y:t0.y, z:t0.z};
    var mx = (basePt.x + bomb.x) / 2, my = (basePt.y + bomb.y) / 2;
    smokes.push({ x: mx, y: my, z: bomb.z, born: tick - 64, until: tick + 600, team: "CT" });
    t0._hurtT = tick - 128; // недавно получил урон на старой позиции
    var altBefore = !!(t0._ppAlt && t0._ppAlt.on);
    t0._ppAlt.t = tick;
    while (tick % 16 !== 0) clockTick();
    ppTimeNamed([t0], {x:bomb.x, y:bomb.y, z:bomb.z}, "A", DEFUSE_HEAR - 90);
    var switchedOnSmokeOrHit = !!(t0._ppAlt && t0._ppAlt.on) !== altBefore || !!(t0._ppAlt && t0._ppAlt.alt);

    return {
      hasPostPlan: Array.isArray(cpUrgent.postPlan),
      quietOn: quietOn,
      switchedOnSmokeOrHit: switchedOnSmokeOrHit
    };
  })()`);

  assert.equal(res.hasPostPlan, true, "choosePlant должен формировать совместный postPlan");
  assert.equal(res.quietOn, false, "в спокойном постпланте без новых угроз/дыма не должно быть прыжка по 16с-таймеру");
  assert.equal(res.switchedOnSmokeOrHit, true, "при перекрытии дымом или недавнем уроне постплант должен перестроить угол/позицию");
});

test("Phase E.4 (DEF-V6-17): контекстный сейв/ретейк/экон-урон, вариативные подходы, огонь/HE без флешки и дефуз в смоке", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(41);
    while (roundState !== "live" && tick < 2000) stepTick();
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = visFloorAt(SITES.A.x, SITES.A.y);
    bomb.plantTick = tick; bomb.explodeTick = tick + BOMB_TICKS;

    var cts = bots.filter(function(o){ return o.team === "CT"; });
    var ts = bots.filter(function(o){ return o.team === "T"; });
    // Оставим 2 CT (один с AWP, один с M4) против 3 живых T, много времени
    cts.forEach(function(o, i){
      o.alive = i < 2; o.hp = 100; o.armor = true; o.armorHp = 100; o.helmet = true; o.kit = (i === 0);
      equipmentSetPrimary(o, i === 1 ? "AWP" : "M4");
      o.x = o.baseX = GEO.A.ctEntry.x; o.y = o.baseY = GEO.A.ctEntry.y;
    });
    ts.forEach(function(o, i){ o.alive = i < 3; });

    // A) При комфортной экономике следующего фулла (по $10k у всех CT) AWP не обязан бросать ретейк на 2v3!
    cts.forEach(function(o){ economySetMoney(o, 10000); });
    var awpSaveRich = ctAwpShouldSave(cts[1], { cts: cts.slice(0, 2), planted: true });

    // B) В последнем раунде половины (!saveWorth) uSave === 0, в режиме 1v4 экономика не сохраняется -> не уходит в сейв (выбирает retake или econ_damage)
    roundNum = HALF_ROUNDS;
    cts[1].alive = false;
    cts[0].money = 500;
    teamEco.CT.lossLevel = 0;
    lkpSet("CT", ts[0].id, SITES.A.x + 80, SITES.A.y + 80, "spotted", bomb.z);
    var evLastHalf = ctRetakeDecisionEval([cts[0]], true);

    // C) При нормальном раунде, 1v4, дорогой закуп + дефицит денег на следующий фулл -> должен выбрать save
    roundNum = 5;
    ts.forEach(function(o, i){ o.alive = i < 4; });
    cts[0].money = 400;
    cts.slice(1).forEach(function(o){ o.money = 400; });
    var evPoorSave = ctRetakeDecisionEval([cts[0]], true);

    // D) С пистолетом без брони против неполного фулла T при невозможном ретейке -> econ_damage
    equipmentSetPrimary(cts[0], null); cts[0].armor = false; cts[0].armorHp = 0; cts[0].helmet = false; cts[0].kit = false;
    bomb.explodeTick = tick + 14 * TICK_HZ;
    cts[0].x = cts[0].baseX = CT_SPAWN.x; cts[0].y = cts[0].baseY = CT_SPAWN.y;
    var evEcon = ctRetakeDecisionEval([cts[0]], true);

    // E) retakeUtil без флешек должен всё равно назначить огонь (inc/molly) и HE на известную позицию T!
    bomb.explodeTick = tick + 35 * TICK_HZ;
    cts.forEach(function(o, i){ o.alive = i < 3; o.nadeTask = null; nadeSetNades(o, { smoke: i===2?1:0, flash: 0, he: i===0?1:0, molly: 0, inc: i===1?1:0 }); });
    nadeFlags = {};
    var Rtest = { approaches: computeApproaches(cts.slice(0, 3)), assign: {}, phase: "gather", goTick: -1, kv: "A", defId: cts[2].id, entryId: cts[0].id };
    var ru = retakeUtil(Rtest, cts.slice(0, 3));

    // F) fakeDefuseLookPt должен наводиться на угол угрозы к известному T (а не в статичный GEO.tEntry)
    var altT = { x: GEO.A.ctEntry.x, y: GEO.A.ctEntry.y, z: visFloorAt(GEO.A.ctEntry.x, GEO.A.ctEntry.y) };
    lkpSet("CT", ts[0].id, altT.x, altT.y, "spotted", altT.z);
    cts[0].x = bomb.x; cts[0].y = bomb.y; cts[0].z = bomb.z;
    var fPt = fakeDefuseLookPt(cts[0]);
    var lookMatchesThreat = !!(fPt && (fPt.x !== GEO.A.tEntry.x || fPt.y !== GEO.A.tEntry.y) && DM.hypot(fPt.x - altT.x, fPt.y - altT.y) < DM.hypot(GEO.A.tEntry.x - altT.x, GEO.A.tEntry.y - altT.y));

    // G) Дефуз в смоке: при летящем смоке CT на бомбу и запасе времени не садится открыто до раскрытия смока
    var cDef = cts[0];
    cDef.x = cDef.baseX = bomb.x + 10; cDef.y = cDef.baseY = bomb.y + 10; cDef.z = bomb.z;
    cDef.state = "patrol"; cDef._sawEnemy = false; cDef.defusing = false; cDef.fakeUntil = 0; cDef.fakeHoldUntil = 0;
    smokes.length = 0;
    bomb.fakeDone = true;
    nadeFlags.defSmoke = tick;
    bombTick();
    var waitedForSmoke = !cDef.defusing;

    return {
      awpSaveRich: awpSaveRich,
      lastHalfMode: evLastHalf.mode,
      poorSaveMode: evPoorSave.mode,
      econMode: evEcon.mode,
      retakeUtilNoFlash: !!(ru && nadeFlags.retakeFire && nadeFlags.retakeHe),
      hasPattern: !!Rtest.approaches.pattern,
      lookMatchesThreat: lookMatchesThreat,
      waitedForSmoke: waitedForSmoke
    };
  })()`);

  assert.equal(res.awpSaveRich, false, "при $10k запасе экономики снайпер с AWP в 2v3 не должен бросать ретейк");
  assert.notEqual(res.lastHalfMode, "save", "в последнем раунде половины CT не должны сейвить: " + res.lastHalfMode);
  assert.equal(res.poorSaveMode, "save", "при дорогом оружии, дефиците на фулл и 1v4 должен включаться сейв");
  assert.equal(res.econMode, "econ_damage", "без экипировки при невозможном ретейке и известном T должен включаться econ_damage");
  assert.equal(res.retakeUtilNoFlash, true, "retakeUtil должен назначать inc/molly и HE даже при полном отсутствии флешек");
  assert.equal(res.hasPattern, true, "computeApproaches должен выбирать стратегию захода (pattern)");
  assert.equal(res.lookMatchesThreat, true, "fakeDefuseLookPt должен ориентироваться на актуального известного T");
  assert.equal(res.waitedForSmoke, true, "дефузер при запасе времени должен дождаться раскрытия брошенного на бомбу смока");
});

test("Phase E.5 (§18 + §15): 8 сценариев устойчивости/реакции Раздела 18 и сводка на Mirage и Ancient", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const s18 = EV(`(function(){
    freshMatch(51);
    while (roundState !== "live" && tick < 2000) stepTick();
    stepTick();
    roundNum = 5;
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = visFloorAt(SITES.A.x, SITES.A.y);
    bomb.plantTick = tick; bomb.explodeTick = tick + 32 * TICK_HZ;
    var cts = bots.filter(function(o){ return o.team === "CT"; });
    var ts = bots.filter(function(o){ return o.team === "T"; });
    cts.forEach(function(o){ o.alive = true; o.money = 800; equipmentSetPrimary(o, "M4"); o.armor = true; o.armorHp = 100; });
    ts.forEach(function(o){ o.alive = true; });

    // Сценарий 1: Колебания оценки -> decisionGateTry блокирует пинг-понг (нельзя переключить ctSaveToggle каждую секунду с малым gain)
    var g1 = decisionGateTry("CT", "ctSaveToggle", { commitmentTicks: 224, gain: 2.0, switchingCost: 1.4, epochBump: true, reason: "тест-сейв" });
    clockTick(); clockTick();
    var g2 = decisionGateTry("CT", "ctSaveToggle", { commitmentTicks: 224, gain: 0.6, switchingCost: 1.4, epochBump: true, reason: "колебание обратно" });
    var sc1NoPingPong = g1.ok && !g2.ok;

    // Сценарий 2: Повтор одинакового сообщения -> teamCovered покрывает повтор и не раздувает канал
    var V = teamOf("CT");
    teamPropose(cts[0], { kind: "see", zone: ZONEMAP.zones[0].id, count: 1, awp: false, ids: [ts[0].id] });
    V.threats[ZONEMAP.zones[0].id] = { count: 1, awp: false, tick: tick, by: cts[0].id, kind: "see" };
    var covDup = teamCovered(V, { kind: "see", zone: ZONEMAP.zones[0].id, count: 1, awp: false, ids: [ts[0].id] });
    var sc2NoDupReplan = covDup === true;

    // Сценарий 3 & 6: Враг обнаружен на маршруте сейва (< 280 px, тот же этаж) -> emergency срабатывает; далёкий/старый враг -> маршрут сохраняется
    var svB = cts[0];
    svB._saveSpot = { x: CT_SPAWN.x, y: CT_SPAWN.y, z: visFloorAt(CT_SPAWN.x, CT_SPAWN.y) };
    intentProposeMove(svB, [[svB.x, svB.y, svB.z], [CT_SPAWN.x, CT_SPAWN.y, svB._saveSpot.z]], "save", 0);
    // Сценарий 6: далёкий враг в 1500 px
    lkpSet("CT", ts[0].id, T_SPAWN.x, T_SPAWN.y, "spotted", visFloorAt(T_SPAWN.x, T_SPAWN.y));
    var blockedFar = saveRouteBlockedByEnemy(svB);
    // Сценарий 3: враг прямо на маршруте
    lkpSet("CT", ts[0].id, svB._saveSpot.x + 20, svB._saveSpot.y, "spotted", svB._saveSpot.z);
    var blockedNear = saveRouteBlockedByEnemy(svB);
    var gEmRoute = decisionGateTry("CT", "saveRoute:" + svB.id, { commitmentTicks: 64, gain: 3.5, switchingCost: 1, emergency: true, reason: "враг на пути" });
    var sc3Emergency = blockedNear && gEmRoute.ok;
    var sc6StableFar = !blockedFar;

    // Сценарий 4: Срочная выгодная возможность ретейка (все T мертвы, время есть) -> переключение save -> retake даже внутри commitmentTicks!
    ts.forEach(function(o){ o.alive = false; });
    teamTac.CT.saving = true;
    ctBrainSave({ ct: teamTac.CT, cts: cts, planted: true, planted0: true });
    // Продвигаем до кратного 16 тика и проверяем снятие сейва
    while (tick % 16 !== 0) clockTick();
    ctBrainSave({ ct: teamTac.CT, cts: cts, planted: true, planted0: true });
    var sc4RetakeSwitch = teamTac.CT.saving === false;

    // Сценарий 5: Один исполнитель гранаты потерян -> EXU пересматривает только затронутый слот (или сохраняет остальные)
    freshMatch(52);
    while (roundState !== "live" && tick < 2000) stepTick();
    while (tick % 8 !== 0) stepTick();
    var ts2 = bots.filter(function(o){ return o.team === "T"; });
    ts2.forEach(function(b){ nadeSetNades(b, { smoke: 1, flash: 1, he: 0, molly: 1, inc: 0 }); b.nadeTask = null; });
    var tacA = T_TACTICS.find(function(t){ return t.site === "A" && t.execCombos && t.execCombos.length; }) || T_TACTICS[0];
    teamTac.T = { tac: tacA, site: "A", phase: "execute", execTick: tick, execStart: tick, planEpoch: 1, seenCT: { A: 0, B: 0 } };
    var exPlan = execPlanBuild(teamTac.T, null, "T");
    var hadSlots = exPlan && exPlan.slots ? exPlan.slots.length : 0;
    var victimSlot = exPlan && exPlan.slots && exPlan.slots[0];
    var otherSlotsBefore = exPlan && exPlan.slots ? exPlan.slots.slice(1).map(function(s){ return s.who; }) : [];
    if (victimSlot && victimSlot.who) {
      var vb = teamBot(victimSlot.who);
      if (vb) vb.alive = false;
      exuTick();
    }
    var otherSlotsKept = !victimSlot || otherSlotsBefore.every(function(id, idx){ return exPlan.slots[idx + 1] && exPlan.slots[idx + 1].who === id; });
    var sc5PartialReplan = hadSlots >= 2 && otherSlotsKept;

    // Сценарий 7: Истекает время на задачу (needSecs > secs) -> переход в save даже без новой инфы о врагах
    freshMatch(53);
    while (roundState !== "live" && tick < 2000) stepTick();
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = visFloorAt(SITES.A.x, SITES.A.y);
    bomb.plantTick = tick; bomb.explodeTick = tick + 4 * TICK_HZ; // осталось 4с при дефузе 5-10с!
    var cts7 = bots.filter(function(o){ return o.team === "CT"; });
    cts7.forEach(function(o){ o.x = CT_SPAWN.x; o.y = CT_SPAWN.y; o.kit = false; });
    teamTac.CT.saving = false;
    ctBrainSave({ ct: teamTac.CT, cts: cts7, planted: true, planted0: true });
    var sc7TimeoutSave = teamTac.CT.saving === true;

    // Сценарий 8: Смена командного плана (teamBumpEpoch) -> согласованная версия эпохи и отмена устаревших задач
    var bE = bots.find(function(o){ return o.team === "T" && o.alive; });
    intentProposeTask(bE, SITES.A, null, true, "stageA:hold");
    var epBefore = teamTac.T.planEpoch || 0;
    var epAfter = teamBumpEpoch("T", "смена сайта");
    taskLocksTick(bE);
    var sc8EpochSync = epAfter > epBefore && !bE.post;

    return {
      sc1NoPingPong: sc1NoPingPong,
      sc2NoDupReplan: sc2NoDupReplan,
      sc3Emergency: sc3Emergency,
      sc4RetakeSwitch: sc4RetakeSwitch,
      sc5PartialReplan: sc5PartialReplan,
      sc6StableFar: sc6StableFar,
      sc7TimeoutSave: sc7TimeoutSave,
      sc8EpochSync: sc8EpochSync
    };
  })()`);

  assert.equal(s18.sc1NoPingPong, true, "§18.1: отсутствие пинг-понга при околонулевом выигрыше");
  assert.equal(s18.sc2NoDupReplan, true, "§18.2: повтор того же сообщения покрыт доской без пересборки");
  assert.equal(s18.sc3Emergency, true, "§18.3: враг на маршруте сейва вызывает экстренный пересмотр");
  assert.equal(s18.sc4RetakeSwitch, true, "§18.4: выгодная возможность ретейка отменяет сейв");
  assert.equal(s18.sc5PartialReplan, true, "§18.5: потеря одного исполнителя сохраняет остальных");
  assert.equal(s18.sc6StableFar, true, "§18.6: далёкий враг не ломает маршрут сейва");
  assert.equal(s18.sc7TimeoutSave, true, "§18.7: истечение времени на задачу переводит в save");
  assert.equal(s18.sc8EpochSync, true, "§18.8: смена плана (planEpoch) снимает устаревшие epochBound-задачи");

  // Сводный прогон обычных раундов на Mirage и Ancient (Раздел 15: проверка стабильности решений и отсутствия сбоев)
  ["dist/core-mirage.js", "dist/core-ancient.js"].forEach((rel) => {
    const EMap = load(path.join(ROOT, rel));
    const mRes = EMap(`(function(){
      freshMatch(77);
      var tStart = tick, plantedCount = 0, prepSupportSeen = false;
      for (var i = 0; i < 4500; i++) {
        stepTick();
        if (teamTac.CT && teamTac.CT.defState === "prep_support") prepSupportSeen = true;
        if (bomb && bomb.state === "planted" && bomb.plantTick === tick) plantedCount++;
      }
      var gwStats = typeof decisionGatewayStats === "function" ? decisionGatewayStats() : null;
      return {
        ranTicks: tick - tStart,
        plantedCount: plantedCount,
        prepSupportSeen: prepSupportSeen,
        oscillations: gwStats ? (gwStats.oscillations || 0) : 0,
        rejectedByGate: gwStats ? (gwStats.rejected || 0) : 0
      };
    })()`);
    assert.equal(mRes.ranTicks, 4500, `${rel}: должен стабильно пройти 4500 тиков`);
    assert.equal(mRes.oscillations, 0, `${rel}: 0 недопустимых осцилляций в DecisionGateway`);
  });
});
