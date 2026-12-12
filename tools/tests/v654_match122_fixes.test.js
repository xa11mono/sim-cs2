"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

function loadCore(mapName) {
  return load(path.join(ROOT, "dist", `core-${mapName}.js`));
}

test("Волна A: Mirage seed=122 без фризов 1% FPS, packed autosave и лимиты nadeSolve", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(122);
    var maxTick = 0, sum = 0, cnt = 0, over250 = 0;
    for(var i = 0; i < 6500; i++){
      var t0 = performance.now();
      stepTick();
      var dt = performance.now() - t0;
      if(tick > 150){
        sum += dt; cnt++;
        if(dt > maxTick) maxTick = dt;
        if(dt >= 250) over250++;
      }
    }
    var r = coreCmd({cmd: "autosave"});
    return {
      meanMs: +(sum / Math.max(1, cnt)).toFixed(2),
      maxTick: +maxTick.toFixed(1),
      over250: over250,
      hasPacked: !!(r && r.autosave && r.packed),
      hasNadeSolve: typeof nadeSolve === "function",
      errs: simEvIn.errs || []
    };
  })()`);
  assert.ok(res.meanMs < 15, `Среднее время тика слишком большое: ${res.meanMs} мс`);
  assert.ok(res.maxTick < 320, `Максимальный тик слишком большой: ${res.maxTick} мс`);
  assert.ok(res.over250 <= 1, `Слишком много тиков >= 250 мс на seed=122: ${res.over250}`);
  assert.equal(res.hasPacked, true, "autosave в Worker должен возвращать packed");
  assert.equal(res.hasNadeSolve, true);
  assert.deepEqual(res.errs, []);
});

test("Волна B и C: баланс флешек CS2 (flashMax=4.5), отсутствие слепого доджа, уровни задач и лайнапов", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(122);
    return {
      flashMax: BAL.flashMax,
      lineupLook: LOOK_LEVEL.lineup,
      nadeStillV: NADE_STILL_V,
      rlCoverLv: taskLevel("repos:rlcover"),
      flashAwareOk: (function(){
        var b = bots[0]; b._sawEnemy = false;
        return typeof nadeDodgeP === "function" ? nadeDodgeP(b, false) : -1;
      })(),
      errs: simEvIn.errs || []
    };
  })()`);
  assert.equal(res.flashMax, 4.5);
  assert.equal(res.lineupLook, 10.5);
  assert.equal(res.nadeStillV, 12);
  assert.ok(res.rlCoverLv >= 10, `repos:rlcover уровень ${res.rlCoverLv} < 10`);
  assert.ok(res.flashAwareOk === -1 || res.flashAwareOk === 0, `Слепой додж не должен работать без осведомлённости: ${res.flashAwareOk}`);
  assert.deepEqual(res.errs, []);
});

test("Волна B и D: клатч-дефуз при 0 живых T, eco-классификация tier-4 и защита b._flee", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(122);
    for(var i = 0; i < 40 && roundState === "freeze"; i++) stepTick();
    // Проверяем классификацию half/force при наличии tier-4 оружия (MAC10 + MP7)
    ecoKnowReset(2400);
    var tAll = bots.filter(function(b){ return b.team === "T"; });
    var r0 = ecoKnowRow("CT", tAll[0].id); r0.m = 2400; r0.gun = "MAC10";
    var r1 = ecoKnowRow("CT", tAll[1].id); r1.m = 2400; r1.gun = "MP7";
    var g = enemyEcoGuess("CT");

    // Проверяем bombMarkFleeBad и сохранение объекта _flee
    var tb = bots.filter(function(b){ return b.team === "T"; })[0];
    bombMarkFleeBad(tb, {x: 500, y: 500});
    bombSetFleeActive(tb, "flee:test");
    var fleeOk = !!(tb._flee && typeof tb._flee === "object" && tb._flee.active === "flee:test" && tb._flee.bad && tb._flee.bad.length === 1);

    // Проверка сброса fakeUntil при 0 живых T в клатче
    bots.forEach(function(b){ if(b.team === "T") damageSetAlive(b, false); });
    var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var sp = SITES.A.plant || SITES.A;
    bomb = {state: "planted", site: "A", x: sp.x, y: sp.y, z: sp.z || 0, plantTick: tick - 200, explodeTick: tick + 2000, fakeDone: false};
    moveSetX(ct, sp.x); ct.baseX = sp.x; moveSetY(ct, sp.y); ct.baseY = sp.y; navSetZ(ct, sp.z || 0);
    ct.fakeUntil = tick + 200; ct.fakeHoldUntil = tick + 300; ct.defuseCooldownUntil = tick + 200;
    bombTick();

    return {
      guessType: g.type,
      fleeOk: fleeOk,
      fakeReset: ct.fakeUntil === 0 && ct.fakeHoldUntil === 0 && ct.defuseCooldownUntil === 0,
      ctDefusing: !!ct.defusing,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.notEqual(res.guessType, "eco", "При 2 врагах с tier-4 и средних $2400 не должно быть pure eco");
  assert.equal(res.fleeOk, true, "bombMarkFleeBad и bombSetFleeActive должны сохранять единый объект b._flee");
  assert.equal(res.fakeReset, true, "При 0 живых T таймеры фейка должны сбрасываться мгновенно");
  assert.equal(res.ctDefusing, true, "При 0 живых T CT должен сразу садиться дефузить");
  assert.deepEqual(res.errs, []);
});

test("Волна D и E: tryTacticalAirRetreat, teamInitiativeTick, физический дроп во фризе с финализацией и звуки/стиль победы", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      freshMatch(122);
      var ct0 = bots.filter(function(b){ return b.team === "CT" && b.money != null; })[0];
      var ct1 = bots.filter(function(b){ return b.team === "CT" && b !== ct0; })[0];
      equipmentSetPrimary(ct1, null);
      FREEZE_FX = [];
      freezeQueueDrop("CT", ct0, ct1, "M4", "скиньте M4A4", "скидываю M4A4");
      var inFlight = !!(FREEZE_FX.length === 1 && FREEZE_FX[0].delivered === false && ct1.primary === null);
      freezeFxReset();
      var afterReset = !!(ct1.primary === "M4");

      // Проверяем вызов инициатив без ошибок
      for(var i = 0; i < 60 && roundState === "freeze"; i++) stepTick();
      teamInitiativeTick("CT");
      teamInitiativeTick("T");

      return {
        inFlight: inFlight,
        afterReset: afterReset,
        hasAirRetreat: typeof tryTacticalAirRetreat === "function",
        hasInitState: !!(teamTac.CT && teamTac.CT._init && teamTac.CT._init.round === roundNum),
        errs: simEvIn.errs || []
      };
    })()`);
    assert.equal(res.inFlight, true, `${mapName}: во фризтайме дроп должен лететь, а не телепортироваться мгновенно`);
    assert.equal(res.afterReset, true, `${mapName}: freezeFxReset при скипе/конце фриза должен гарантированно доставить оружие`);
    assert.equal(res.hasAirRetreat, true, `${mapName}: должна существовать функция tryTacticalAirRetreat`);
    assert.equal(res.hasInitState, true, `${mapName}: teamInitiativeTick должен инициализировать teamTac.CT._init`);
    assert.deepEqual(res.errs, []);

    const html = fs.readFileSync(path.join(ROOT, `${mapName}-radar.html`), "utf8");
    assert.match(html, /#roundCard\.t \.rc-title\{color:#ffd57a;\}/, `${mapName}-radar.html: отсутствует оранжево-жёлтый заголовок #roundCard.t`);
    assert.match(html, /sndRoundWin/, `${mapName}-radar.html: отсутствует sndRoundWin`);
    assert.match(html, /round_ctwin/, `${mapName}-radar.html: отсутствует звук round_ctwin`);
    assert.match(html, /round_twin/, `${mapName}-radar.html: отсутствует звук round_twin`);
  }
});
