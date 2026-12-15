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

test("Пакет 1: данные якорей Mirage/Ancient, теги CT/AWP и геометрия m3InsideSolid", () => {
  const mirTac = JSON.parse(fs.readFileSync(path.join(ROOT, "data/maps/mirage/tactics.json"), "utf8"));
  const posB = mirTac.pos && mirTac.pos.B ? mirTac.pos.B : {};
  for (const key of ["ctHold", "ctSecond", "tClear"]) {
    assert.ok(!Array.isArray(posB[key]) || !posB[key].includes("Underpath"), `В pos.B.${key} остался Underpath`);
  }

  const ancZones = JSON.parse(fs.readFileSync(path.join(ROOT, "data/maps/ancient/zoneprops.json"), "utf8"));
  const z57 = (ancZones.zones && ancZones.zones.zone57) || ancZones.zone57;
  assert.ok(z57, "zone57 не найдена в data/maps/ancient/zoneprops.json");
  assert.equal(z57.side, "B", `Ожидалась side='B' для zone57, получено ${z57.side}`);

  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(121);
    for(var i = 0; i < 600 && roundState === "freeze"; i++) stepTick();
    for(var k = 0; k < 20; k++) stepTick();
    var badMidTags = [];
    bots.filter(function(b){ return b.team === "CT" && b.alive && b.post; }).forEach(function(b){
      var s = ctSideOf(b.post.x, b.post.y);
      if(b.post.tag === "mid" && s !== "M") badMidTags.push({id: b.id, side: s, tag: b.post.tag});
    });
    var spawnSolid = m3InsideSolid(T_SPAWN.x, T_SPAWN.y, T_SPAWN.z);
    return {
      badMidTags: badMidTags,
      hasM3InsideSolid: typeof m3InsideSolid === "function",
      hasM3InsideHull: typeof m3InsideHull === "function",
      spawnSolid: spawnSolid,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.deepEqual(res.badMidTags, [], `Тег mid поставлен вне мида: ${JSON.stringify(res.badMidTags)}`);
  assert.equal(res.hasM3InsideSolid, true);
  assert.equal(res.hasM3InsideHull, true);
  assert.equal(res.spawnSolid, false, "Спавн T не должен определяться внутри солида");
  assert.deepEqual(res.errs, []);
});

test("Пакет 2: приоритеты взгляда при прыжке и фильтр недостижимых зон (knowSpotReach / calcZoneTh)", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(121);
    for(var i = 0; i < 600 && roundState === "freeze"; i++) stepTick();
    for(var k = 0; k < 40; k++) stepTick();
    var farZid = BZ && BZ.ids ? BZ.ids.length - 1 : -1;
    var farZName = farZid >= 0 ? BZ.ids[farZid] : null;
    var spotObj = {zone: farZName, run: 0};
    var savedReach = REACH && REACH.CT ? REACH.CT.slice() : null;
    if(REACH && REACH.CT){
      for(var zi = 0; zi < REACH.CT.length; zi++) REACH.CT[zi] = 999999;
    }
    var reachResFalse = typeof knowSpotReach === "function" ? knowSpotReach(spotObj, "CT") : null;
    if(savedReach && REACH) REACH.CT = savedReach;
    return {
      jumpLv: LOOK_LEVEL.jump,
      angleLv: LOOK_LEVEL.angle,
      reachResFalse: reachResFalse,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.ok(res.jumpLv < res.angleLv, `LOOK_LEVEL.jump (${res.jumpLv}) должен быть ниже LOOK_LEVEL.angle (${res.angleLv})`);
  assert.equal(res.reachResFalse, false, "knowSpotReach должен возвращать false для недостижимой зоны");
  assert.deepEqual(res.errs, []);
});

test("Пакет 3: локальная регистрация EXU в exuThrown и сохранение комбо при переколе tSetSite", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(121);
    for(var i = 0; i < 600 && roundState === "freeze"; i++) stepTick();
    var tBot = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var tTask = {
      type: "smoke", x: SITES.A.x, y: SITES.A.y, z: SITES.A.z || 0,
      from: {x: T_SPAWN.x, y: T_SPAWN.y, z: T_SPAWN.z || 0},
      luId: "test_lu_121", comboId: "combo_test_121", exec: true, exu: null, why: "смок комбо"
    };
    tBot.nadeTask = tTask;
    var fakeNd = {type: "smoke", etaDet: tick + 80, owner: tBot.id};
    exuThrown(tBot, fakeNd);
    var exuAssigned = tTask.exu != null && !!(EXU && EXU.items && EXU.items[tTask.exu]);
    var itemState = exuAssigned ? EXU.items[tTask.exu].state : null;

    var prevSite = teamTac.T ? teamTac.T.site : "A";
    var nextSite = prevSite === "A" ? "B" : "A";
    if(teamTac.T) intentProposeTeamPlan("T", "site", { tt: teamTac.T, site: nextSite });
    return {
      exuAssigned: exuAssigned,
      ndExu: fakeNd.exu,
      itemState: itemState,
      siteAfter: teamTac.T ? teamTac.T.site : null,
      nextSite: nextSite,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.equal(res.exuAssigned, true, "exuThrown должен локально регистрировать EXU-запись без exuScan");
  assert.ok(res.ndExu != null);
  assert.equal(res.itemState, "flying");
  assert.equal(res.siteAfter, res.nextSite);
  assert.deepEqual(res.errs, []);
});

test("Пакет 4: защита lineup от assist/assignNade, порог перезарядки 0.48, неперезарядка на виду и MP9-споты", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(121);
    for(var i = 0; i < 600 && roundState === "freeze"; i++) stepTick();
    var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
    var b0 = ts[0], b1 = ts[1];
    b0.nades.flash = 1;
    b0.nadeTask = {type: "flash", exec: true, comboId: "c1", x: SITES.A.x, y: SITES.A.y};
    intentProposeTask(b0, {x: b0.x, y: b0.y, z: b0.z}, SITES.A, true, "lineup:exec");
    b1._sawEnemy = true; b1.contactStreak = 30;
    var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    b1._nearestEnemyBot = ct;
    var peekBlocked = assistPeek(b0);
    var flankBlocked = flankAssist(b0);
    var nadeBlocked = intentProposeNade(b0, "flash", SITES.A, "экстренная", {now: true});

    // Проверка rlFracOf и отсутствия тактической перезарядки под видимым врагом
    var frac = rlFracOf();
    var ct2 = bots.filter(function(b){ return b.team === "CT" && b.alive; })[1];
    ct2._sawEnemy = false;
    ct2.weapon = WEAPONS.AK;
    ct2.ammo = 10;
    ct2._ammoFor = "AK";
    ct2._reloading = false;
    ct2.lastShotTick = tick - 200;
    // Засвечиваем врага вbeliefLast на прямой видимости рядом с ct2
    if(!beliefLast.CT) beliefLast.CT = {};
    beliefLast.CT[ts[2].id] = {x: ct2.x + 25, y: ct2.y, z: ct2.z, tick: tick, id: ts[2].id, src: "spotted"};
    var prevRel = ct2._reloading;
    updateReload(ct2);
    var reloadedExposed = ct2._reloading && !prevRel;

    return {
      frac: frac,
      peekBlocked: peekBlocked,
      flankBlocked: flankBlocked,
      nadeOk: nadeBlocked.ok,
      nadeWhy: nadeBlocked.why,
      reloadedExposed: reloadedExposed,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.equal(res.frac, 0.48);
  assert.equal(res.peekBlocked, false, "assistPeek не должен перебивать lineup:exec");
  assert.equal(res.flankBlocked, false, "flankAssist не должен перебивать lineup:exec");
  assert.equal(res.nadeOk, false, "assignNade должен отказывать срочному не-exec броску поверх командного лайнапа");
  assert.equal(res.reloadedExposed, false, "Бот с патронами не должен начинать тактическую перезарядку на открытом месте под известной угрозой");
  assert.deepEqual(res.errs, []);
});

test("Пакет 5: фраза смерти «меня снял», тишина войса в 1vN/0vN при сохранении знания и knowSetupRead при <5 CT", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(121);
    for(var i = 0; i < 2000 && roundState === "freeze"; i++) stepTick();
    var capturedVoice = [];
    if(typeof simEvOn === "function") simEvOn("voiceFeed", function(phase, args){ if(phase === "in") capturedVoice.push({team: args[0], who: args[1], text: args[2], kind: args[3]}); });

    var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
    var cts = bots.filter(function(b){ return b.team === "CT" && b.alive; });

    // Проверка «меня снял» при >1 живом игроке и отсутствия «минус, снял»
    ts[0]._visible = [cts[0]];
    damageSetAlive(ts[0], false);
    intelDeath(ts[0], cts[0], "A");
    var linesAfterKill = capturedVoice.map(function(v){ return v.text; });

    // Проверка подавления voiceFeed в 1vN с сохранением обновления teamAgent/teamIntel
    for(var ti = 1; ti < ts.length - 1; ti++) damageSetAlive(ts[ti], false);
    var before1vN = capturedVoice.length;
    voiceLog("T", "test1vn", ts[ts.length - 1].id, "проверка 1vN тишины");
    teamChannel(teamOf("T"));
    // Проверим также teamHeardToIntel при 1 живом T
    var prevSigLen = teamIntel.T && teamIntel.T.sig ? teamIntel.T.sig.length : 0;
    teamHeardToIntel("T", {kind: "hear", zone: BZ.ids[0], by: ts[ts.length - 1].id, sound: "steps", count: 1});
    var afterSigLen = teamIntel.T && teamIntel.T.sig ? teamIntel.T.sig.length : 0;
    var lines1vNAdded = capturedVoice.length - before1vN;

    // Проверка knowSetupRead при <5 живых CT (один CT убит)
    for(var tj = 0; tj < ts.length; tj++) damageSetAlive(ts[tj], true);
    damageSetAlive(cts[0], false);
    if(teamIntel.T && teamIntel.T.sig){
      teamIntel.T.sig.push({type: "kill", x: SITES.B.x, y: SITES.B.y, id: cts[0].id, role: "anchorB", by: ts[0].id, conf: 1, tick: tick});
    }
    if(!beliefLast.T) beliefLast.T = {};
    beliefLast.T[cts[1].id] = {x: SITES.A.x, y: SITES.A.y, z: SITES.A.z || 0, id: cts[1].id, tick: tick, src: "spotted"};
    var sr = knowSetupRead("T");

    return {
      roundState: roundState,
      linesAfterKill: linesAfterKill,
      lines1vNAdded: lines1vNAdded,
      intelUpdatedIn1vN: afterSigLen > prevSigLen,
      srNotNull: sr !== null,
      srN: sr ? sr.n : 0,
      srDeadB: sr && sr.dead ? sr.dead.B : 0,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.ok(res.linesAfterKill.some((t) => t.includes("меня снял")), `Ожидалась фраза «меня снял», получено: ${JSON.stringify(res.linesAfterKill)}`);
  assert.ok(!res.linesAfterKill.some((t) => t.includes("минус, снял")), `Не должно быть «минус, снял»: ${JSON.stringify(res.linesAfterKill)}`);
  assert.equal(res.lines1vNAdded, 0, "В 1vN войс-лента voiceLines не должна пополняться");
  assert.equal(res.intelUpdatedIn1vN, true, "teamIntel должен обновляться даже в 1vN");
  assert.equal(res.srNotNull, true, "knowSetupRead('T') должен работать даже когда живых CT меньше 5");
  assert.ok(res.srN >= 2, `Ожидалось n >= 2 в knowSetupRead, получено ${res.srN}`);
  assert.equal(res.srDeadB, 1, "Убитый CT должен учитываться в dead.B");
  assert.deepEqual(res.errs, []);
});
