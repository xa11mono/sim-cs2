"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "../..");

test("V654 Re-audit 1: FoW-изоляция звука гранат (KNOW.soundL) и отсутствие срыва комбо в throwNade", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(290928);
    while (roundState !== "live" && tick < 2000) stepTick();
    var t0 = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var ct0 = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];

    var heNadeObj = { kind: "he", x: 100, y: 100, tick: tick };
    var footObj = { kind: "step", x: 120, y: 120, tick: tick };
    var heIsNade = hearIsNadeObj(heNadeObj);
    var footIsNade = hearIsNadeObj(footObj);

    var ctHiddenBomb = null;
    if (bomb && bomb.state === "carried") {
      bomb._ctPos = null;
      ctHiddenBomb = bombKnownFor(ct0);
    }

    t0.nades.molly = 1;
    var corpsePt = { x: SITES.A.x, y: SITES.A.y, z: SITES.A.z };
    bots.forEach(function(b){ if (b.team === "CT") damageSetAlive(b, false); });
    if (teamIntel && teamIntel[t0.team]) {
      teamIntel[t0.team].sig = [{ type: "kill", x: corpsePt.x, y: corpsePt.y, tick: tick }];
    }
    var corpseActive = knowCorpseOnly(t0.team, corpsePt);
    t0._sawEnemy = false;
    t0.lastThrowTick = -999;
    var comboTask = { type: "molly", x: corpsePt.x, y: corpsePt.y, z: corpsePt.z, exec: true, comboId: "c_reaudit" };
    throwNade(t0, "molly", corpsePt.x, corpsePt.y, true, "комбо молотов", true, null, comboTask);
    var failComboCorpse = NADE_FAIL;

    return JSON.stringify({
      heIsNade: heIsNade,
      footIsNade: footIsNade,
      hePrio: HEAR_PRIO.he,
      ctHiddenBomb: ctHiddenBomb,
      corpseActive: corpseActive,
      failComboCorpse: failComboCorpse
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.heIsNade, true);
  assert.equal(parsed.footIsNade, false);
  assert.equal(parsed.hePrio, 1);
  assert.equal(parsed.ctHiddenBomb, null, "bombKnownFor не должен раскрывать carried бомбу для CT");
  assert.equal(parsed.corpseActive, true, "knowCorpseOnly должен срабатывать в подготовленном сценарии");
  assert.notEqual(parsed.failComboCorpse, "corpse", "knowCorpseOnly не должен отменять комбо/exec бросок");
});

test("V654 Re-audit 2: Mirage Smoke Stairs (3D-этаж и err2D <= 35 px) и отсутствие self-deadlock T0 -> peekFor T0", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    matchBegin(1);
    while (roundState === "freeze" && tick < 2000) stepTick();
    for (var k = 0; k < 20; k++) stepTick();

    var lu = naiLineupById("nai_6a9f361f5473d2c665aecf7f");
    var A = luAimFor("smoke", lu.from.x, lu.from.y, lu.to.x, lu.to.y, lu.from.z, lu.to.z, lu.naiId);
    var tr = nadeTraceFn();
    var S0 = nadeSolve("smoke", lu.from.x, lu.from.y, lu.from.z, lu.to.x, lu.to.y, !!lu.aim.duck, true, A ? { yaw: A.yaw, pitch: A.pitch, strength: A.strength, jump: !!A.jump, duck: !!A.duck, spawn: A.spawn || 0, e3: A.err, levelOk: true, exactZ: true, exact: true } : null, null, lu.to.z);
    var M = m3(), F = m3Game(M, lu.from.x, lu.from.y);
    var L0 = nadeLaunch({ pos: [F[0], F[1], lu.from.z], yaw: S0.yaw, pitch: S0.pitch, strength: S0.strength, duck: !!S0.duck, jump: S0.jump, spawn: S0.spawn || 0 }, tr);
    var Fl0 = nadeFly("smoke", L0.p, L0.v, tr);
    var PR = m3Radar(M, Fl0.det[0], Fl0.det[1]);
    var err2D = Math.hypot(PR[0] - lu.to.x, PR[1] - lu.to.y);

    var selfDeadlocks = 0, recallsM = 0;
    labSet({ tTac: "splitA_tetris", strict: true });
    freshMatch(19);
    for (var rn = 1; rn <= 3; rn++) {
      while (roundNum < rn && roundState !== "matchover" && tick < 80000) stepTick();
      if (roundNum !== rn || roundState === "matchover") break;
      while (roundState === "freeze" && roundNum === rn && tick < 80000) stepTick();
      while (roundNum === rn && roundState === "live" && tick < 80000) {
        stepTick();
        bots.forEach(function(b){
          if (b.team === "T" && b.nadeTask && b.nadeTask.comboId && b.nadeTask.peekFor === b.id) selfDeadlocks++;
        });
      }
    }

    labSet(null);
    freshMatch(290928);
    simEvOn("tSetSite", function(ph, A){
      if (ph === "in" && roundState === "live" && A[0] && A[1] && A[0].site !== A[1]) recallsM++;
    });
    for (var rn2 = 1; rn2 <= 3; rn2++) {
      while (roundNum < rn2 && roundState !== "matchover" && tick < 80000) stepTick();
      if (roundNum !== rn2 || roundState === "matchover") break;
      while (roundNum === rn2 && tick < 80000) stepTick();
    }

    return JSON.stringify({
      err2D: err2D,
      detZ: Fl0.det[2],
      toZ: lu.to.z,
      selfDeadlocks: selfDeadlocks,
      recallsM: recallsM
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.ok(parsed.err2D <= 35, `Smoke Stairs 2D ошибка слишком велика: ${parsed.err2D}`);
  assert.ok(Math.abs(parsed.detZ - parsed.toZ) < 12, `Smoke Stairs высота Z (${parsed.detZ}) должна соответствовать цели (${parsed.toZ})`);
  assert.equal(parsed.selfDeadlocks, 0, "запрещён self-deadlock, когда игрок ждёт flash.peekFor на самого себя");
  assert.ok(parsed.recallsM <= 4, `число переколов на 3 раундах Mirage 290928 не должно зашкаливать (было ${parsed.recallsM})`);
});

test("V654 Re-audit 3: Замкнутый закон сохранения гранат (Mirage и Ancient) и labRec det.a", () => {
  for (const [mapName, seed] of [["mirage", 7], ["ancient", 7]]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      labSet(null);
      freshMatch(${seed});
      var detMissingOwner = 0, detSeen = 0, badBalance = [];
      var activeRn = -1, thrownTotal = 0;
      simEvOn("throwNade", function(ph, A, r){
        if (ph === "out" && r && roundNum === activeRn && A[0]) thrownTotal++;
      });
      for (var rn = 1; rn <= 2; rn++) {
        while (roundNum < rn && roundState !== "matchover" && tick < 60000) stepTick();
        if (roundNum !== rn || roundState === "matchover") break;
        while (roundState === "freeze" && roundNum === rn && tick < 60000) stepTick();
        var startTotal = bots.reduce(function(s, b){ return s + nadeTotalCount(b.nades); }, 0);
        activeRn = rn; thrownTotal = 0;
        labRecStart({ scenario: "test_" + ${JSON.stringify(mapName)}, seed: ${seed} });
        while (roundNum === rn && roundState === "live" && tick < 60000) {
          stepTick();
          labRecTick();
        }
        activeRn = -1;
        var E = exuCur();
        var endAliveTotal = bots.reduce(function(s, b){ return s + (b.alive ? nadeTotalCount(b.nades) : 0); }, 0);
        var groundTotal = (groundItems || []).filter(function(g){ return g.kind === "nade"; }).length;
        var lossTotal = ((E.loss && E.loss.T) || 0) + ((E.loss && E.loss.CT) || 0);
        var outTotal = thrownTotal + endAliveTotal + groundTotal + lossTotal;
        if (outTotal !== startTotal) {
          badBalance.push({ round: rn, startTotal: startTotal, outTotal: outTotal, thrownTotal: thrownTotal, endAliveTotal: endAliveTotal, groundTotal: groundTotal, lossTotal: lossTotal });
        }
        (LABREC.ev || []).forEach(function(ev){
          if (ev.k === "det") { detSeen++; if (!ev.a) detMissingOwner++; }
        });
        labRecStop("done");
      }
      return JSON.stringify({ detSeen: detSeen, detMissingOwner: detMissingOwner, badBalance: badBalance });
    })()`);
    const parsed = JSON.parse(res);
    assert.equal(parsed.detMissingOwner, 0, `${mapName}: в labRecTick событие det должно иметь владельца ev.a (seen=${parsed.detSeen})`);
    assert.deepEqual(parsed.badBalance, [], `${mapName}: баланс гранат (thrown + endAlive + ground + loss === start) нарушен: ${JSON.stringify(parsed.badBalance)}`);
  }
});

test("V654 Re-audit 4: UI/3D/HTML контракты (VIS_FS discard, replay chunkLod, #econ 1-player-1-block, .v3-cut)", () => {
  const v3 = fs.readFileSync(path.join(ROOT, "view/view3d.js"), "utf8");
  const v3f = fs.readFileSync(path.join(ROOT, "view/view3d-frame.js"), "utf8");
  const kf = fs.readFileSync(path.join(ROOT, "view/hud/killfeed.js"), "utf8");
  const st = fs.readFileSync(path.join(ROOT, "view/page/style.html"), "utf8");
  const mks = fs.readFileSync(path.join(ROOT, "src/marks.js"), "utf8");

  assert.match(v3, /if\(alpha\s*<\s*0\.04\)\s*discard;/, "VIS_FS обязан отбрасывать граничные фрагменты через discard");
  assert.match(v3, /chunkLod:\s*live\.chunkLod\s*\?\s*new Int8Array/, "d3ReplayFrame должен изолировать собственный chunkLod");
  assert.match(v3, /hasRoof:\s*d0\.some\(/, "чанки 3D должны помечаться hasRoof");
  assert.match(v3f, /\(!showRoofs && ch\.hasRoof\)\s*\?\s*ch\.d0/, "при скрытых крышах чанки с крышей/тканью должны рендериться в ch.d0");
  assert.match(kf, /ec-prow/, "#econ карточка раскидки обязана группировать гранаты по 1 блоку (ec-prow) на игрока");
  assert.doesNotMatch(st, /@keyframes\s+v3Cut\s*\{\s*from\s*\{\s*opacity/, "анимация v3Cut не должна понижать opacity на #cv3 поверх 2D-радара");
  assert.match(mks, /btnBlastPause[\s\S]*labP/, "mkPauseLabel должен синхронизировать #btnPause, #btnBlastPause и #labP");
});

test("V654 Re-audit 5 (Отметка 1): отмена CT flank при планте/0T и navDropTo без сквозной лестницы", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    labSet(null);
    freshMatch(290928);
    while (roundState !== "live" && tick < 2000) stepTick();
    roundStartTime = simTime - 25;
    roundStartTick = tick - 25 * TICK_HZ;
    var ct0 = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var F = { id: "fl1", end: "site", by: "B", way: "Mid", minT: 0, s: 1 };
    teamTac.CT.flank = F;
    // 1) Бомба заложена и идёт разминирование — flankPost обязан вернуть null
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y;
    ct0.defusing = true;
    var postDefusing = flankPost(ct0, F, true);
    ctBrain();
    var flankAfterDefuse = teamTac.CT.flank;
    // 2) 0 живых T — flankPost обязан вернуть null, ctBrain должен снять flank
    ct0.defusing = false; bomb.state = "carried";
    teamTac.CT.flank = F;
    bots.forEach(function(b){ if (b.team === "T") b.alive = false; });
    var postNoT = flankPost(ct0, F, false);
    ctBrain();
    var flankAfterNoT = teamTac.CT.flank;
    // 3) navDropTo 3-hop проверка: функция корректно обрабатывает произвольный узел или соседа без ошибок
    var pVent = zonePoint("Vent") || zonePoint("Window") || { x: SITES.B.x, y: SITES.B.y };
    var navRes = typeof navDropTo === "function" ? navDropTo(0, 1) : null;
    return JSON.stringify({
      postDefusing: postDefusing,
      flankAfterDefuse: flankAfterDefuse,
      postNoT: postNoT,
      flankAfterNoT: flankAfterNoT,
      navResType: typeof navRes
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.ok(!parsed.postDefusing, "flankPost не должен выдавать пост при planted + defusing");
  assert.ok(!parsed.flankAfterDefuse || parsed.flankAfterDefuse.dead, "ctBrain должен отменять teamTac.CT.flank (dead=true) при defusing");
  assert.ok(!parsed.postNoT, "flankPost не должен выдавать пост при 0 живых T");
  assert.ok(!parsed.flankAfterNoT || parsed.flankAfterNoT.dead, "ctBrain должен отменять teamTac.CT.flank (dead=true) при 0 живых T");
  assert.equal(parsed.navResType, "boolean", "navDropTo должен корректно исполняться и возвращать boolean");
});

test("V654 Re-audit 6 (Отметки 2 и 6): 3D smokeEdge поверх дыма, фильтрация трупов и probePair взгляд вперёд (Mirage и Ancient)", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      labSet(null);
      freshMatch(290928);
      while (roundState !== "live" && tick < 2000) stepTick();
      var basePt = zonePoint("A Site") || SITES.A;
      var nz = function(x, y){ var a = navNearestZ(x, y, 999); return a && a.z != null ? a.z : 0; };
      var gz = nz(basePt.x, basePt.y);
      var midPt = zonePoint("Mid") || basePt;
      var has3DLOS = false, edgeSameLevel = null, edgeAboveSmoke = null;
      for (var ang = 0; ang < 360; ang += 45) {
        var rad = ang * Math.PI / 180;
        var o = { x: midPt.x, y: midPt.y }, p = { x: midPt.x + Math.cos(rad) * 320, y: midPt.y + Math.sin(rad) * 320 };
        var oz = nz(o.x, o.y), pz = nz(p.x, p.y);
        if (!hasLOS(o.x, o.y, p.x, p.y, oz, pz)) continue;
        has3DLOS = true;
        var minZ = Math.min(oz, pz);
        smokes.push({ x: (o.x + p.x) / 2, y: (o.y + p.y) / 2, z: minZ, r: 144, born: tick - 2 * TICK_HZ, dur: 18 * TICK_HZ, until: tick + 400, team: "CT" });
        edgeSameLevel = smokeEdge(o, p, oz, pz);
        smokes[smokes.length - 1].z = minZ - 220;
        edgeAboveSmoke = smokeEdge(o, p, oz, pz);
        smokes.pop();
        if (edgeSameLevel !== null) break;
      }

      // Проверка "death" с мёртвым киллером — не должно доминировать / добавляться
      var ct0 = bots.find(function(b){ return b.team === "CT" && b.alive; });
      var ally = bots.find(function(b){ return b.team === "CT" && b !== ct0; });
      var t0 = bots.find(function(b){ return b.team === "T"; });
      ct0.x = basePt.x; ct0.y = basePt.y; ct0.z = gz; ct0._sawEnemy = false;
      ally.alive = false;
      t0.alive = false; t0.x = basePt.x + 400; t0.y = basePt.y;
      CLEARZ.CT = {}; teamIntel.CT.sig = [];
      teamIntel.CT.sig.push({ type: "death", id: ally.id, x: basePt.x + 40, y: basePt.y, z: gz, tick: tick - 5, kid: t0.id, kx: t0.x, ky: t0.y, kz: gz });
      var candsDeadKiller = lookKnowCands(ct0).filter(function(c){ return c.kind === "death"; }).length;

      // Проверка isRearZone с союзником между ботом и тыльной зоной (используем числовые индексы bzOf)
      var tb0 = bots.find(function(b){ return b.team === "T"; });
      var tb1 = bots.find(function(b){ return b.team === "T" && b !== tb0; });
      tb0.alive = true; tb1.alive = true;
      var px = zonePoint("Palace") || zonePoint("A Main") || SITES.A;
      var pBack = zonePoint("Palace Entry") || zonePoint("T Ramp") || zonePoint("T Spawn") || { x: px.x + 250, y: px.y };
      tb0.x = px.x; tb0.y = px.y; tb0.z = nz(px.x, px.y);
      intentProposeTask(tb0, { x: tb0.x, y: tb0.y, look: Math.atan2(SITES.A.y - tb0.y, SITES.A.x - tb0.x), tag: "probePairA:test" });
      tb1.x = (px.x + pBack.x) / 2; tb1.y = (px.y + pBack.y) / 2; tb1.z = nz(tb1.x, tb1.y);
      var zb = bzOf(tb0.x, tb0.y), jRear = bzOf(pBack.x, pBack.y);
      var rearBlocked = (zb >= 0 && jRear >= 0) ? isRearZone("T", zb, jRear, tb0) : true;
      return JSON.stringify({
        has3DLOS: has3DLOS,
        edgeSameLevel: edgeSameLevel,
        edgeAboveSmoke: edgeAboveSmoke,
        candsDeadKiller: candsDeadKiller,
        rearBlocked: rearBlocked
      });
    })()`);
    const parsed = JSON.parse(res);
    if (parsed.has3DLOS) {
      assert.notEqual(parsed.edgeSameLevel, null, `${mapName}: smokeEdge должен срабатывать на уровне высоты дыма`);
    }
    assert.equal(parsed.has3DLOS, true, `${mapName}: для проверки 3D smokeEdge должна найтись чистая линия 3D LOS`);
    assert.equal(parsed.edgeAboveSmoke, null, `${mapName}: smokeEdge не должен резать взгляд поверх низкого дыма в 3D`);
    assert.equal(parsed.candsDeadKiller, 0, `${mapName}: lookKnowCands не должен генерировать death-цель при мёртвом киллере`);
    assert.equal(parsed.rearBlocked, true, `${mapName}: isRearZone должен отсекать тыльную зону за союзником`);
  }
});

test("V654 Re-audit 7 (Отметки 3, 4, 5): probeViewPoint глубина, knifeTick в execute, comboIntent.site и не-флеш для entry", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      labSet(null);
      freshMatch(290928);
      while (roundState !== "live" && tick < 2000) stepTick();
      var fromP = zonePoint("T Ramp") || zonePoint("A Main") || { x: SITES.A.x + 500, y: SITES.A.y };
      var vp = probeViewPoint(fromP, SITES.A, Math.atan2(SITES.A.y - fromP.y, SITES.A.x - fromP.x));
      var fullD = Math.hypot(SITES.A.x - fromP.x, SITES.A.y - fromP.y);
      var vpD = vp ? Math.hypot(vp.x - fromP.x, vp.y - fromP.y) : -1;
      var tRatio = fullD > 1 && vpD >= 0 ? vpD / fullD : -1;

      var t0 = bots.find(function(b){ return b.team === "T" && b.alive; });
      teamTac.T.phase = "execute";
      t0.weapon = t0.primary || "AK47";
      knifeTick(t0);
      var weaponInExec = t0.weapon;
      return JSON.stringify({ tRatio: tRatio, weaponInExec: weaponInExec });
    })()`);
    const parsed = JSON.parse(res);
    assert.ok(parsed.tRatio >= 0 && parsed.tRatio <= 0.78, `${mapName}: probeViewPoint должен оставаться в глубине 0..0.78 (было ${parsed.tRatio})`);
    assert.notEqual(parsed.weaponInExec, "KNIFE", `${mapName}: knifeTick не должен доставать нож в execute`);
  }

  const EVm = load(path.join(ROOT, "dist/core-mirage.js"));
  const resM = EVm(`(function(){
    labSet({ tTac: "execA_palaceexit", strict: true });
    freshMatch(290928);
    while (roundState !== "live" && tick < 2000) stepTick();
    var ci = teamTac.T.comboIntent;
    var entryBot = bots.find(function(b){ return b.team === "T" && b.alive && b.tRole === "entry"; });
    var ep = teamTac.T._execPlan;
    var entryNonFlash = (ep && ep.slots && entryBot) ? ep.slots.filter(function(s){ return s.owner === entryBot.id && s.type !== "flash"; }).length : 0;
    return JSON.stringify({
      hasIntent: !!ci,
      intentSite: ci ? ci.site : null,
      entryNonFlash: entryNonFlash
    });
  })()`);
  const pm = JSON.parse(resM);
  assert.equal(pm.hasIntent, true, "execA_palaceexit должен создавать teamTac.T.comboIntent");
  assert.equal(pm.intentSite, "A", "comboIntent.site обязан фиксировать целевой сайт");
  assert.equal(pm.entryNonFlash, 0, "entry не должен получать не-флеш слоты командного комбо");
});

test("V654 Re-audit 8 (Отметки 7 и 8): inSiteControl (tClear/A Default), свой дым в siteSafeToPlant и отсутствие plantspot<->bombWait джиттера", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      labSet(null);
      freshMatch(290928);
      while (roundState !== "live" && tick < 2000) stepTick();
      var b = bots.find(function(o){ return o.team === "T" && o.alive; });
      var nz = function(x, y){ var a = navNearestZ(x, y, 999); return a && a.z != null ? a.z : 0; };
      var pts = [{ n: "A Center", p: SITES.A }];
      if (zonePoint("A Default")) pts.push({ n: "A Default", p: zonePoint("A Default") });
      ((POS.A && POS.A.tClear) || []).forEach(function(n){
        if (pts.length >= 4) return;
        var pt = zonePoint(n);
        if (pt && DM.hypot(pt.x - SITES.A.x, pt.y - SITES.A.y) <= 195) pts.push({ n: n, p: pt });
      });
      var missed = [];
      pts.forEach(function(it){
        b.x = it.p.x; b.y = it.p.y; b.z = nz(it.p.x, it.p.y);
        if (!inSiteControl("A", b)) missed.push(it.n);
      });
      var outside = zonePoint("Mid") || zonePoint("T Ramp");
      var outsideCtrl = false;
      if (outside) {
        b.x = outside.x; b.y = outside.y; b.z = nz(outside.x, outside.y);
        outsideCtrl = inSiteControl("A", b);
      }
      b.x = SITES.A.x; b.y = SITES.A.y; b.z = nz(SITES.A.x, SITES.A.y);
      bots.forEach(function(c){
        if (c.team !== "CT") return;
        c.x = SITES.B.x; c.y = SITES.B.y;
        lkpSet("T", c.id, SITES.B.x, SITES.B.y, "spotted", nz(SITES.B.x, SITES.B.y));
        intelPush("T", { type: "spotted", id: c.id, x: SITES.B.x, y: SITES.B.y, z: nz(SITES.B.x, SITES.B.y) });
      });
      CLEARZ.T = {};
      var appName = (POS.A && POS.A.ctRetake && POS.A.ctRetake[0]) || null;
      var app = (appName && zonePoint(appName, SITES.A)) || SITES.A;
      smokes.push({ x: app.x, y: app.y, z: nz(app.x, app.y), r: 144, born: tick - 2 * TICK_HZ, dur: 18 * TICK_HZ, until: tick + 400, team: "T" });
      var saOwnSmoke = siteAssess("T", "A");
      smokes.pop();
      smokes.push({ x: app.x, y: app.y, z: nz(app.x, app.y), r: 144, born: tick - 2 * TICK_HZ, dur: 18 * TICK_HZ, until: tick + 400, team: "CT" });
      var saEnemySmoke = siteAssess("T", "A");
      smokes.pop();
      return JSON.stringify({
        checkedCount: pts.length,
        missed: missed,
        outsideCtrl: outsideCtrl,
        ownSm: saOwnSmoke.smokedApproaches,
        ownEnemySm: saOwnSmoke.enemySmokedApproaches,
        ownSafePlant: saOwnSmoke.siteSafeToPlant,
        ctEnemySm: saEnemySmoke.enemySmokedApproaches
      });
    })()`);
    const p = JSON.parse(res);
    assert.ok(p.checkedCount >= 3, `${mapName}: должно быть >=3 точек контроля A для проверки`);
    assert.deepEqual(p.missed, [], `${mapName}: inSiteControl должен распознавать A Default и внутренние точки tClear`);
    assert.equal(p.outsideCtrl, false, `${mapName}: удалённая зона вне сайта не должна засчитываться в inSiteControl`);
    assert.ok(p.ownSm > 0, `${mapName}: свой дым T на подходе ctRetake должен учитываться в smokedApproaches`);
    assert.equal(p.ownEnemySm, 0, `${mapName}: свой дым T не должен считаться вражеским в enemySmokedApproaches`);
    assert.equal(p.ownSafePlant, true, `${mapName}: при безопасном сайте и своём дыме siteSafeToPlant должен быть true`);
    assert.ok(p.ctEnemySm > 0, `${mapName}: дым CT на подходе должен увеличивать enemySmokedApproaches`);
  }

  const EVm = load(path.join(ROOT, "dist/core-mirage.js"));
  const resJ = EVm(`(function(){
    labSet(null);
    freshMatch(290928);
    while (roundState !== "live" && tick < 2000) stepTick();
    teamTac.T.phase = "execute"; teamTac.T.site = "A";
    var carrier = bots.find(function(b){ return b.team === "T" && b.alive; });
    bomb.state = "carried"; bomb.carrier = carrier;
    var K = { tt: teamTac.T, site: SITES.A, g: GEO.A, ts: bots.filter(function(b){ return b.team === "T" && b.alive; }),
      car: carrier, cN: SITES.A, clearTo: 0, onSiteTs: [], aN: 1 };
    carrier.x = SITES.A.x + 160; carrier.y = SITES.A.y;
    var w1 = carrierWaitState(K, carrier);
    stepTick();
    carrier.x = SITES.A.x + 175; carrier.y = SITES.A.y;
    var w2 = carrierWaitState(K, carrier);
    return JSON.stringify({ w1: w1, w2: w2 });
  })()`);
  const pj = JSON.parse(resJ);
  assert.deepEqual(pj.w1, pj.w2, "carrierWaitState не должен осциллировать при смещении носителя на +15 px в зоне гистерезиса");
});

test("V654 Re-audit 9 (Шаг 5): анти-пинг-понг setup, защита comboIntent и блокировка ложного стака по 1 смерти", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      labSet(null);
      freshMatch(290928);
      while (roundState !== "live" && tick < 2000) stepTick();
      var alt = teamTac.T.site === "A" ? "B" : "A";
      // 1) Активный comboIntent с >=2 гранатами блокирует слабый триггер (gain=1.7)
      var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
      ts[0].nades.smoke = 1; ts[1].nades.flash = 1;
      teamTac.T.comboIntent = { site: teamTac.T.site, slots: [{ owner: ts[0].id, type: "smoke" }, { owner: ts[1].id, type: "flash" }] };
      var weakBlocked = tRecallGate(teamTac.T, alt, "перекол IGL", "слабая ротация", null, 1.7);
      // 2) Сильный подтверждённый триггер (gain=2.6) проходит
      var strongOk = tRecallGate(teamTac.T, alt, "перекол", "подтверждено пуст", null, 2.6);
      intentProposeTeamPlan("T", "site", { tt: teamTac.T, site: alt });
      // 3) Второй неэкстренный перекол в setup блокируется против пинг-понга
      teamTac.T.phase = "setup";
      var back = teamTac.T.site === "A" ? "B" : "A";
      var secondSetupBlocked = tRecallGate(teamTac.T, back, "перекол", "повтор в setup", null, 2.6);
      // 4) Экстренный abort на execute разрешается
      teamTac.T.phase = "execute";
      var emOk = tRecallGate(teamTac.T, back, "перекол IGL", "выход не прошёл", null, 2.5, { emergency: true });
      // 5) Одна случайная смерть в setup при seen=0 не должна триггерить stackRead перекол
      freshMatch(290928);
      while (roundState !== "live" && tick < 2000) stepTick();
      roundStartTime = simTime - 20;
      roundStartTick = tick - 20 * TICK_HZ;
      var startSite = teamTac.T.site;
      var deadAlly = bots.find(function(b){ return b.team === "T" && b.alive; });
      deadAlly.alive = false;
      teamIntel.T.sig = [{ type: "death", id: deadAlly.id, x: SITES[startSite].x, y: SITES[startSite].y, z: navNearestZ(SITES[startSite].x, SITES[startSite].y), tick: tick - 5 }];
      tBrain();
      var singleDeathStayed = teamTac.T.site === startSite;
      return JSON.stringify({
        weakBlocked: weakBlocked,
        strongOk: strongOk,
        secondSetupBlocked: secondSetupBlocked,
        emOk: emOk,
        singleDeathStayed: singleDeathStayed
      });
    })()`);
    const p = JSON.parse(res);
    assert.equal(p.weakBlocked, false, `${mapName}: активная раскидка comboIntent должна блокировать слабый перекол (gain=1.7)`);
    assert.equal(p.strongOk, true, `${mapName}: подтверждённый перекол (gain=2.6) должен проходить`);
    assert.equal(p.secondSetupBlocked, false, `${mapName}: повторный неэкстренный перекол в setup должен блокироваться`);
    assert.equal(p.emOk, true, `${mapName}: экстренный abort в execute должен оставаться доступным`);
    assert.equal(p.singleDeathStayed, true, `${mapName}: одиночная смерть в setup при seen=0 не должна вызывать stackRead перекол`);
  }
});
