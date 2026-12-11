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
