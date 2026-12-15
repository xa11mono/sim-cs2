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
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.document = undefined;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return ctx.__ev;
}

const ev = loadCore("mirage");

test("Блок 3.1: detourStart сохраняет уровень исходной задачи фазы при повторном repos:hurt", () => {
  const r = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var pt = walk({ x: SITES.A.x, y: SITES.A.y });
    intentProposeTask(b, pt, GEO.A.ctEntry, true, "postplant:pro");
    var lvBefore = b._task ? b._task.lv : 0;

    detourStart(b, "hurt", "repos:hurt", 3.5);
    var detLv1 = b._detour ? b._detour.lv : 0;
    intentProposeTask(b, pt, GEO.A.ctEntry, true, "repos:hurt");
    var taskLvAfterFirst = b._task ? b._task.lv : 0;

    // Повторное срабатывание отклонения, пока активна repos:hurt (уровень 6)
    detourStart(b, "hurt", "repos:hurt", 3.5);
    var detLv2 = b._detour ? b._detour.lv : 0;
    var canOverridePostplant = taskCanSet(b, "postplant:pro");
    var canOverrideClutch = taskCanSet(b, "clutch:A");
    return { lvBefore, detLv1, taskLvAfterFirst, detLv2, canOverridePostplant, canOverrideClutch };
  })()`);
  assert.equal(r.lvBefore, 8);
  assert.equal(r.detLv1, 8);
  assert.equal(r.taskLvAfterFirst, 6);
  assert.equal(r.detLv2, 8, "Повторный detourStart не должен сбрасывать lv с 8 на 6");
  assert.equal(r.canOverridePostplant, false, "postplant:pro не должен перебивать активный repos:hurt");
  assert.equal(r.canOverrideClutch, false, "clutch:A не должен перебивать активный repos:hurt");
});

test("Блок 3.1: waitsAhead сохраняет гистерезис AHEAD_GAP в split-сборе (stageA:ahead не прыгает в stageA:T Ramp)", () => {
  const r = ev(`(function(){
    freshMatch(42);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var car = bomb && bomb.carrier ? bomb.carrier : null;
    var b = bots.filter(function(o){ return o.team === "T" && o.alive && o !== car; })[0];
    b.tRole = "entry"; b.nadeTask = null; b._route = null; b._sawEnemy = false;
    teamTac.T.site = "A";
    teamTac.T.phase = "setup";
    teamTac.T.defUntil = 0;
    teamTac.T.execTick = tick + 600;
    teamTac.T.comboIntent = null;
    teamTac.T.tac = { id: "test_split_a", name: "Test Split A", site: "A", style: "split", setupEnd: 40, groups: [{ roles: ["entry"], stage: "T Ramp", via: ["T Ramp"] }] };
    var S = SITES.A, sp = zonePoint("T Ramp", GEO.A.tStage) || GEO.A.tStage;
    var dSpSite = pathLenTo({ baseX: sp.x, baseY: sp.y, z: sp.z }, S.x, S.y);
    var gapA = typeof AHEAD_GAP === "number" ? AHEAD_GAP : 120;
    // Находим точку на пути к сайту A в полосе гистерезиса: (dSpSite - gapA, dSpSite - gapA + 70]
    var wp = pathPts(sp.x, sp.y, S.x, S.y, sp.z);
    var tgtPt = null;
    for(var wi = 0; wi < wp.length; wi++){
      var q = { x: wp[wi][0], y: wp[wi][1], z: wp[wi][2] };
      var dQ = pathLenTo({ baseX: q.x, baseY: q.y, z: q.z }, S.x, S.y);
      if(dQ > dSpSite - gapA && dQ <= dSpSite - gapA + 70){ tgtPt = q; break; }
    }
    if(!tgtPt) tgtPt = walk({ x: sp.x * 0.45 + S.x * 0.55, y: sp.y * 0.45 + S.y * 0.55 });
    moveSetX(b, tgtPt.x); moveSetY(b, tgtPt.y); if(tgtPt.z != null) navSetZ(b, tgtPt.z);
    b.baseX = tgtPt.x; b.baseY = tgtPt.y;
    intentProposeTask(b, { x: b.x, y: b.y, z: b.z }, GEO.A.tEntry, true, "stageA:ahead");
    var beforeTag = b.post ? b.post.tag : null;
    tBrain();
    var afterTag = b.post ? b.post.tag : null;
    return { beforeTag, afterTag, dSpSite: Math.round(dSpSite), dB: Math.round(pathLenTo(b, S.x, S.y)) };
  })()`);
  assert.equal(r.beforeTag, "stageA:ahead");
  assert.equal(r.afterTag, "stageA:ahead", `Ожидалось удержание stageA:ahead в полосе гистерезиса, получено ${r.afterTag} (dB=${r.dB}, dSpSite=${r.dSpSite})`);
});

test("Блок 3.1: tSetSite очищает небоевые repos:*, tradeR и contact на старом сайте и усыновляет живой бой (0 staleEpochTasks)", () => {
  const r = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    teamTac.T.site = "A"; teamTac.T.planEpoch = 1;
    var ts = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var b1 = ts[0], b2 = ts[1], b3 = ts[2], b4 = ts[3];
    b1._sawEnemy = false; b1._fc = null;
    b2._sawEnemy = false; b2._fc = null;
    b3._sawEnemy = false; b3._fc = null;
    b4._sawEnemy = true;  b4._fc = { ph: "engage" };
    intentProposeTask(b1, { x: b1.x, y: b1.y, z: b1.z }, SITES.A, true, "repos:assist");
    taskKeep(b1, tick + 300, "assist");
    intentProposeTask(b2, { x: SITES.A.x, y: SITES.A.y, z: visFloorAt(SITES.A.x, SITES.A.y) }, SITES.A, true, "tradeR");
    intentProposeTask(b3, { x: SITES.A.x, y: SITES.A.y, z: visFloorAt(SITES.A.x, SITES.A.y) }, SITES.A, true, "contact:swing");
    contactSetContact(b3, { x: SITES.A.x, y: SITES.A.y, id: "CT0", until: tick + 240, lock: true, born: tick, viaSmoke: true });
    intentProposeTask(b4, { x: SITES.A.x, y: SITES.A.y, z: visFloorAt(SITES.A.x, SITES.A.y) }, SITES.A, true, "contact:swing");
    intentProposeTeamPlan("T", "site", { tt: teamTac.T, site: "B" });
    return {
      epoch: teamTac.T.planEpoch,
      b1Task: b1._task, b1Post: b1.post, b1Keep: taskKeepUntil(b1, "repos"),
      b2Task: b2._task, b2Post: b2.post,
      b3Task: b3._task, b3Post: b3.post, b3Lock: b3._contact ? b3._contact.lock : null,
      b4Tag: b4.post ? b4.post.tag : null, b4Epoch: b4._task ? b4._task.epoch : null
    };
  })()`);
  assert.equal(r.epoch, 2);
  assert.equal(r.b1Task, null, "repos:assist со старой эпохи без боя должен быть снят при переколе");
  assert.equal(r.b1Post, null);
  assert.equal(r.b1Keep, 0);
  assert.equal(r.b2Task, null, "tradeR на старом сайте без боя должен быть снят при переколе");
  assert.equal(r.b2Post, null);
  assert.equal(r.b3Task, null, "contact:swing на старом сайте без визуального боя должен быть снят при переколе");
  assert.equal(r.b3Post, null);
  assert.equal(r.b3Lock, false, "_contact.lock должен быть сброшен в false при сохранении взгляда");
  assert.equal(r.b4Tag, "contact:swing", "активный визуальный бой должен сохраняться при переколе");
  assert.equal(r.b4Epoch, 2, "активный визуальный бой должен обновлять epoch под новый план");
});

test("Блок 3.1: защита nadeTask с from и порядок hurtReactTick -> contactTick без конфликта в одном тике", () => {
  const r = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var t = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];

    // 1) При активном nadeTask с точкой броска low-lv задачи и stageA:lu отклоняются, а lineup:exec разрешён
    t.nadeTask = { type: "smoke", from: { x: t.x + 80, y: t.y, z: t.z }, x: SITES.A.x, y: SITES.A.y, exec: true, comboId: "cb1", here: false, until: tick + 400 };
    var allowStageLu = taskCanSet(t, "stageA:lu");
    var allowBombWait = taskCanSet(t, "bombWait");
    var allowRoute = taskCanSet(t, "route:T Ramp");
    var allowLineupExec = taskCanSet(t, "lineup:exec");

    // 2) hurtReactTick перед contactTick при одновременном обстреле и слышимом контакте даёт 1 запись (repos:hurt) и 0 MULTI_TASK_WRITE_IN_TICK
    DLOG.dec.on = true; DLOG.decReset();
    var mid = zonePoint("Mid") || { x: 1000, y: 1000 };
    var p1 = walk({ x: mid.x - 160, y: mid.y }), p2 = walk({ x: mid.x + 160, y: mid.y });
    moveSetX(ct, p1.x); moveSetY(ct, p1.y); navSetZ(ct, visFloorAt(p1.x, p1.y)); ct.baseX = p1.x; ct.baseY = p1.y;
    moveSetX(t, p2.x); moveSetY(t, p2.y); navSetZ(t, visFloorAt(p2.x, p2.y)); t.baseX = p2.x; t.baseY = p2.y;
    ct._sawEnemy = false; ct._fc = null; ct._contact = null; ct.post = null; ct._task = null;
    knowHear(ct, { x: t.x, y: t.y, z: t.z, tick: tick, team: "T", src: t.id, kind: "steps" });
    ct._hurtT = tick; ct._hurtFrom = { x: t.x, y: t.y, z: t.z }; ct._hurtSrc = "AK-47";
    hurtReactTick(ct);
    contactTick(ct);
    var viols = DLOG.dec.violations.filter(function(v){ return v.bot === ct.id && v.type === "MULTI_TASK_WRITE_IN_TICK"; });
    return {
      allowStageLu, allowBombWait, allowRoute, allowLineupExec,
      ctPost: ct.post ? ct.post.tag : null,
      violCount: viols.length
    };
  })()`);
  assert.equal(r.allowStageLu, false);
  assert.equal(r.allowBombWait, false);
  assert.equal(r.allowRoute, false);
  assert.equal(r.allowLineupExec, true);
  assert.equal(r.ctPost, "repos:hurt", "После hurtReactTick и contactTick должен сохраниться уход за укрытие repos:hurt");
  assert.equal(r.violCount, 0, "Не должно быть двойной записи задачи в одном тике");
});

test("Блок 3.1: перебивание pickup detour задачей rotate (lv=8) сбрасывает _detour и исключает цикл", () => {
  const r = ev(`(function(){
    freshMatch(77);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    ct._sawEnemy = false; ct.primary = null; ct.weapon = WEAPONS[ct.secondary] || ct.weapon;
    var gunPt = walk({ x: ct.x + 80, y: ct.y });
    groundWeapons.push({ key: "AK", x: gunPt.x, y: gunPt.y, z: ct.z, t: tick, from: "T0", ammo: 30 });
    teamIntel.CT.seenItems = teamIntel.CT.seenItems || [];
    intentProposeTask(ct, { x: ct.x, y: ct.y, z: ct.z }, SITES.A, true, "fill");
    detourStart(ct, "pickup", "pickup", 3);
    intentProposeTask(ct, gunPt, null, true, "pickup");
    ct._pickGo = { x: gunPt.x, y: gunPt.y, round: roundNum };
    // Задача более высокого уровня rotate (lv=8) перебивает pickup detour (lv=5)
    var rotRes = intentProposeTask(ct, SITES.A, SITES.A, true, "rotate");
    var detourAfterRotate = ct._detour;
    var canPickWithoutDetour = taskCanSet(ct, "pickup");

    // На следующем тике weaponPickupTick (после ctBrain) оформляет pickup как detour lv=8 без конфликта
    stepTick();
    DLOG.dec.on = true; DLOG.decReset();
    ctBrain();
    weaponPickupTick();
    var detourAfterCycle = ct._detour ? { kind: ct._detour.kind, lv: ct._detour.lv } : null;
    // И при повторном вызове ctBrain после weaponPickupTick на следующем тике rotate не перебивает pickup (8 <= 8)
    stepTick();
    intentProposeTask(ct, SITES.A, SITES.A, true, "rotate");
    var viols = DLOG.dec.violations.filter(function(v){ return v.bot === ct.id && v.type === "MULTI_TASK_WRITE_IN_TICK"; });
    return {
      rotOk: rotRes.ok,
      detourAfterRotate: detourAfterRotate,
      canPickWithoutDetour: canPickWithoutDetour,
      detourAfterCycle: detourAfterCycle,
      postFinal: ct.post ? ct.post.tag : null,
      violCount: viols.length
    };
  })()`);
  assert.equal(r.rotOk, true);
  assert.equal(r.detourAfterRotate, null, "Перебитый задачей уровня 8 _detour должен немедленно очищаться");
  assert.equal(r.canPickWithoutDetour, false);
  if (r.detourAfterCycle) assert.equal(r.detourAfterCycle.lv, 8, "Новый pickup detour поверх rotate должен фиксировать lv=8");
  assert.equal(r.violCount, 0, "После перебивания pickup -> rotate не должно быть циклов записи в тике");
});
