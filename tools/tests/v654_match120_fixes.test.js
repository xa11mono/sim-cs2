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

test("Пакет A (match 120): физика падения без сброса vz, спасение airStuck >= 6, m3InsideSolid ±16u и navSnap", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(x){ return x.team === "T" && x.alive; })[0];
    b._pmotion = { ticks: 10, airStuck: 7, vz: -120, onGround: false };
    var recAttempt = recoverPhysicalRoute(b);
    var vzBefore = -95;
    var w = m3Game(M3, b.baseX, b.baseY);
    b._pmotion = { x: w[0], y: w[1], z: b.z, ticks: 4, airStuck: 2, vz: vzBefore, onGround: false };
    var startPm = physicalMotionStart(b, M3, function(){ return null; });
    var vzPreserved = !!(startPm && startPm.vz === vzBefore);
    var spawnSolid = m3InsideSolid(M3, b.x, b.y, b.z, false);
    var deepSolid = false;
    if(M3 && M3.hullBox && M3.hullFlag){
      for(var hi = 0; hi < M3.hullFlag.length; hi++){
        if(!(M3.hullFlag[hi] & 2)) continue;
        var q6 = hi * 6;
        if((M3.hullBox[q6+3] - M3.hullBox[q6]) > 32 && (M3.hullBox[q6+4] - M3.hullBox[q6+1]) > 32 && (M3.hullBox[q6+5] - M3.hullBox[q6+2]) > 40){
          deepSolid = m3InsideSolid(M3, (M3.hullBox[q6]+M3.hullBox[q6+3])*0.5, (M3.hullBox[q6+1]+M3.hullBox[q6+4])*0.5, (M3.hullBox[q6+2]+M3.hullBox[q6+5])*0.5 - 40, false);
          if(deepSolid) break;
        }
      }
    }
    return {
      recType: typeof recAttempt,
      vzPreserved: vzPreserved,
      spawnSolid: spawnSolid,
      deepSolid: deepSolid,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.equal(res.recType, "boolean");
  assert.equal(res.vzPreserved, true, "physicalMotionStart не должен обнулять vz у бота в воздухе");
  assert.equal(res.spawnSolid, false, "Спавн T не должен определяться как солид");
  assert.equal(res.deepSolid, true, "Центр коробки геометрии должен определяться как солид");
  assert.deepEqual(res.errs, []);
});

test("Пакет B (match 120): инста-смоки по спавну, from/to в слотах, exuGate и очистка post при nadeCancel", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tBots = bots.filter(function(b){ return b.team === "T" && b.alive; });
    tBots.forEach(function(b){ b.money = 16000; b.nades.smoke = 1; b.nades.flash = 2; b.nades.molly = 1; });
    var combosT = typeof naiCombosBy === "function" ? naiCombosBy("T", "A") : [];
    var instaCombo = combosT.find(function(c){
      return c && c.slots && c.slots.some(function(s){ return s.trigger === "insta"; });
    }) || combosT[0];
    if(teamTac.T){
      teamTac.T.site = "A";
      teamTac.T.phase = "setup";
      if(instaCombo) teamTac.T.combo = instaCombo.id;
    }
    var plan = teamNadePlan("T", "full");
    var ep = execPlanBuild(teamTac.T, tBots[0], "T", { force: true });
    var epSlots = (ep && ep.slots) ? ep.slots : [];
    var slotsWithFromTo = epSlots.filter(function(s){ return s && s.from && s.to; });
    // Проверяем очистку post = 1 в nadeCancel
    var nb = tBots[0];
    intentProposeTask(nb, {x: nb.x, y: nb.y, z: nb.z}, SITES.A, true, "lineup");
    nb.nadeTask = { type: "smoke", x: SITES.A.x, y: SITES.A.y, from: {x: nb.x, y: nb.y, z: nb.z}, exec: true };
    intentCancelNade(nb, "test_cancel");
    var postCleared = !nb.post || nb.post.tag !== "lineup";
    return {
      instaCombo: instaCombo ? instaCombo.id : null,
      planBots: Object.keys(plan || {}).length,
      slotCount: epSlots.length,
      fromToCount: slotsWithFromTo.length,
      postCleared: postCleared,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.ok(res.planBots > 0, "teamNadePlan должен распределить гранаты между игроками");
  assert.ok(res.slotCount > 0, "execPlanBuild должен сформировать слоты комбинации");
  assert.ok(res.fromToCount > 0, "Слоты _execPlan должны содержать координаты from и to для радара экономики");
  assert.equal(res.postCleared, true, "nadeCancel должен сбрасывать висящий пост лайнапа");
  assert.deepEqual(res.errs, []);

  // Проверяем UI экономики и слоёв
  const kf = fs.readFileSync(path.join(ROOT, "view", "hud", "killfeed.js"), "utf8");
  const dl = fs.readFileSync(path.join(ROOT, "view", "draw-layers.js"), "utf8");
  assert.ok(kf.includes("econSelNade") && kf.includes("_econLastSlots"), "В killfeed.js должно быть состояние выбранной гранаты экономики");
  assert.ok(dl.includes("econSelNade"), "В draw-layers.js должна быть отрисовка from->to для выбранной гранаты экономики");
});

test("Пакет C (match 120): отсутствие петли Palace-Pillars-Palace, защита tRecallGate и прострелы без plaster", () => {
  const tac = JSON.parse(fs.readFileSync(path.join(ROOT, "data/maps/mirage/tactics.json"), "utf8"));
  const jsonStr = JSON.stringify(tac);
  assert.equal(/"Palace"\s*,\s*"Pillars"\s*,\s*"Palace"/.test(jsonStr), false, "Петля Palace->Pillars->Palace должна быть удалена");
  const g3d = fs.readFileSync(path.join(ROOT, "engine/map/geometry3d.js"), "utf8");
  const mThin = g3d.match(/function isThinTriMat\([^)]*\)\{[\s\S]*?\n\}/);
  assert.ok(mThin && !mThin[0].includes("plaster"), "plaster должен быть исключён из isThinTriMat");

  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var wbWood = wbChest("AK", "wood", 10);
    var wbConcrete = wbChest("AK", "concrete", 40);
    var tt = teamTac.T;
    var gateBlocked = false;
    if(tt){
      tt.site = "A";
      tt._execCommitted = tick;
      smokes.push({ team: "T", x: SITES.A.x, y: SITES.A.y, tick: tick });
      EXU = { k: matchNum + ":" + roundNum, n: 1, items: { 1: { id: 1, type: "smoke", state: "ready", crit: true } }, ev: [] };
      var rg = tRecallGate(tt, "B", "siteAssess", "test", tick, 2.5, {});
      gateBlocked = (rg === false);
    }
    // Проверяем немедленный выход из killMoveCover при клатче CT (бомба поставлена, 0 живых T)
    bomb.state = "planted";
    bomb.site = "A";
    bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = SITES.A.z || 0;
    bots.filter(function(b){ return b.team === "T"; }).forEach(function(b){ damageSetAlive(b, false); });
    var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var coverRes = killMoveCover(ct, {x: SITES.A.x, y: SITES.A.y, z: SITES.A.z || 0});
    return {
      wbWoodOk: Array.isArray(wbWood) && wbWood[0] > 0,
      wbConcreteBlocked: Array.isArray(wbConcrete) && wbConcrete[0] <= 0,
      gateBlocked: gateBlocked,
      coverWhenNoT: !!coverRes,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.equal(res.wbWoodOk, true, "Тонкое дерево должно простреливаться");
  assert.equal(res.wbConcreteBlocked, true, "Толстый бетон (40u) не должен простреливаться с AK");
  assert.equal(res.gateBlocked, true, "tRecallGate должен блокировать ложный перекол при готовой раскидке exec");
  assert.equal(res.coverWhenNoT, false, "killMoveCover не должен уводить CT в укрытие, когда все T мертвы");
  assert.deepEqual(res.errs, []);

  // Проверяем частицы прострела и wbMat в коде
  const fx = fs.readFileSync(path.join(ROOT, "view", "draw-fx.js"), "utf8");
  const v3 = fs.readFileSync(path.join(ROOT, "view", "view3d-frame.js"), "utf8");
  assert.ok(fx.includes("wbMat") && v3.includes("wbMat"), "Частицы прострела по материалу должны присутствовать в 2D и 3D");
});

test("Пакет D (match 120): ограничение веера openLook/openDirNear ±60° и наклон головы 3D (-b._aimPitch)", () => {
  const v3 = fs.readFileSync(path.join(ROOT, "view", "view3d-frame.js"), "utf8");
  assert.ok(v3.includes("-b._aimPitch") || v3.includes("- b._aimPitch"), "В 3D-рендере головы должен использоваться знак -b._aimPitch");

  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(x){ return x.team === "CT" && x.alive; })[0];
    b.facing = 0;
    var pNear = openDirNear(b, 0);
    var offNear = pNear ? Math.abs(DM.wrapPi(DM.atan2(pNear.y - b.y, pNear.x - b.x) - 0)) : 0;
    var pOpen = openLook(b, { x: b.x + 150, y: b.y, z: b.z });
    var offOpen = pOpen ? Math.abs(DM.wrapPi(DM.atan2(pOpen.y - b.y, pOpen.x - b.x) - 0)) : 0;
    return {
      offNear: offNear,
      offOpen: offOpen,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.ok(res.offNear <= 1.2, `openDirNear не должен разворачивать взгляд далеко от сектора (получено ${res.offNear})`);
  assert.ok(res.offOpen <= 1.25, `openLook не должен разворачивать взгляд в тыл (получено ${res.offOpen})`);
  assert.deepEqual(res.errs, []);
});

test("Пакет E (match 120): beliefKnowQ знаменатель WT, отсутствие процентов темпа и быстрый дефуз при 0 T", () => {
  const kf = fs.readFileSync(path.join(ROOT, "view", "hud", "killfeed.js"), "utf8");
  assert.equal(/TMp\[g\]\)\s*\+\s*["']%["']/.test(kf), false, "Проценты темпа должны быть удалены из killfeed.js");

  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ctEnemy = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var mT = typeof teamAgent === "function" ? teamAgent("T") : { know: { enemies: {}, spots: [] } };
    var q = beliefKnowQ("T", mT, ctEnemy.id, ctEnemy, BZ.ids.length);
    var qSum = 0;
    for(var qi = 0; qi < q.length; qi++) qSum += q[qi];
    // Сценарий: бомба поставлена в live-раунде и известна CT через know.bombPt, затем все T убиты — CT сразу переходят к дефузу
    bomb.state = "planted";
    bomb.site = "A";
    bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = SITES.A.z || 0;
    bomb.plantTick = tick;
    bomb.explodeTick = tick + 40 * 64;
    bomb.carrier = null;
    if(typeof teamAgent === "function" && teamAgent("CT") && teamAgent("CT").know){
      teamAgent("CT").know.bombPt = { x: bomb.x, y: bomb.y, z: bomb.z, site: "A", state: "planted", gone: false };
    }
    stepTick();
    bots.filter(function(b){ return b.team === "T"; }).forEach(function(b){ damageSetAlive(b, false); });
    for(var t = 0; t < 20; t++) stepTick();
    var ctDefusingOrHeading = bots.some(function(b){
      return b.team === "CT" && b.alive && (b.defusing || b.retakeRole === "defuser" || (b.post && (b.post.tag === "defuse" || b.post.tag === "retake")));
    });
    return {
      qValid: q instanceof Float32Array && q.length === BZ.ids.length && isFinite(qSum) && qSum >= 0 && qSum <= 1.001,
      ctDefusingOrHeading: ctDefusingOrHeading,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.equal(res.qValid, true, "beliefKnowQ должен возвращать корректную долю в диапазоне [0, 1]");
  assert.equal(res.ctDefusingOrHeading, true, "При 0 живых T команда CT должна немедленно двигаться к дефузу");
  assert.deepEqual(res.errs, []);
});

test("Пакет F (match 120): кэш floorCover, FIFO m3TriPl и стресс-тест Worker 1% FPS на Mirage и Ancient", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      freshMatch(120);
      var fc1 = floorCover(SITES.A.x, SITES.A.y, SITES.A.z || 0);
      var tFc0 = performance.now();
      var fcSame = true;
      for(var fi = 0; fi < 500; fi++){
        if(floorCover(SITES.A.x, SITES.A.y, SITES.A.z || 0) !== fc1) fcSame = false;
      }
      var fcMs = performance.now() - tFc0;

      // Проверяем FIFO-вытеснение в m3TriPl при > 8200 записях (без обнуляющего clear())
      var prevSz = M3 && M3.nTriPl ? M3.nTriPl.size : 0;
      if(M3 && M3.nTriPl){
        for(var k = 0; k < 8250; k++) m3TriPl(M3, "test_fifo_" + k);
      }
      var afterSz = M3 && M3.nTriPl ? M3.nTriPl.size : 0;
      if(M3 && M3.nTriPl){
        for(var k2 = 0; k2 < 8250; k2++) M3.nTriPl.delete("test_fifo_" + k2);
      }

      // Выходим из freeze в live и проверяем прогрев _POSL.__lp.raw + 1200 рабочих тиков
      for(var fi = 0; fi < 1200 && roundState === "freeze"; fi++) stepTick();
      var lpRawCount = 0;
      if(typeof lookWarmSlot === "function"){
        for(var wi = 0; wi < LOOK.planTicks; wi++){
          stepTick();
        }
        lpRawCount = (_POSL && _POSL.__lp && _POSL.__lp.raw) ? Object.keys(_POSL.__lp.raw).length : 0;
      }

      // Прогон 1200 рабочих тиков и контроль отсутствия деградации и ошибок
      var timesWarm = [];
      for(var i = 0; i < 1200; i++){
        var t0 = performance.now();
        stepTick();
        timesWarm.push(performance.now() - t0);
      }
      timesWarm.sort(function(a, b){ return b - a; });
      var k1 = Math.max(1, Math.round(timesWarm.length * 0.01));
      var p1Warm = timesWarm.slice(0, k1).reduce(function(s, v){ return s + v; }, 0) / k1;
      var maxMs = timesWarm[0] || 0;
      return {
        fcSame: fcSame,
        fcMs: fcMs,
        afterSz: afterSz,
        lpRawCount: lpRawCount,
        p1Warm: +p1Warm.toFixed(2),
        maxMs: +maxMs.toFixed(2),
        errs: simEvIn.errs || []
      };
    })()`);
    assert.equal(res.fcSame, true, `${mapName}: повторный вызов floorCover должен возвращать эквивалентный результат из кэша`);
    assert.ok(res.fcMs < 15, `${mapName}: 500 кэшированных вызовов floorCover должны выполняться < 15мс (было ${res.fcMs.toFixed(2)})`);
    assert.ok(res.afterSz > 4000, `${mapName}: m3TriPl должен вытеснять FIFO, а не очищать всё в 0 (после 8250: ${res.afterSz})`);
    assert.ok(res.lpRawCount >= 8, `${mapName}: lookWarmSlot должен заполнять кэш _POSL.__lp.raw для ботов (${res.lpRawCount})`);
    assert.ok(res.p1Warm < 180, `${mapName}: 1% тиков в JS VM не должен деградировать (получено ${res.p1Warm} мс, max=${res.maxMs} мс)`);
    assert.deepEqual(res.errs, []);
  }
});
