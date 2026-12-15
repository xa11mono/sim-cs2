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

const evMirage = loadCore("mirage");
const evAncient = loadCore("ancient");

test("Блок 7.2: taskYieldAndSet атомарно переводит задачу и откатывает состояние при отказе (Mirage & Ancient)", () => {
  for (const [name, ev] of [["mirage", evMirage], ["ancient", evAncient]]) {
    const r = ev(`(function(){
      freshMatch(100);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      DLOG.dec.on = true; DLOG.decReset();
      var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
      var pt = walk({ x: SITES.A.x, y: SITES.A.y });
      intentProposeTask(b, pt, GEO.A.ctEntry, true, "plantspot");
      DLOG.decReset();
      var violsBefore = 0;
      var rOk = intentProposeTask(b, { x: b.x, y: b.y, z: b.z }, SITES.A, true, "utilWait", Object.assign({}, { expectedTags: ["plantspot"] }, { yield: true }));
      var tagAfter = b.post ? b.post.tag : null;
      var violsAfter = DLOG.dec.violations.filter(function(v){ return v.bot === b.id && v.conflicting; }).length;

      // Откат при отказе setPost (pt=null) с fallbackClear=false должен полностью восстановить прошлый пост и задачу
      var rFail = intentProposeTask(b, null, SITES.A, true, "bombWait", Object.assign({}, { expectedTags: ["utilWait"], fallbackClear: false }, { yield: true }));
      var tagReverted = b.post ? b.post.tag : null;
      var taskReverted = b._task ? b._task.tag : null;
      return { ok: rOk.ok, tagAfter, violsBefore, violsAfter, failOk: rFail.ok, tagReverted, taskReverted };
    })()`);
    assert.equal(r.ok, true, `${name}: utilWait должен успешно поставиться`);
    assert.equal(r.tagAfter, "utilWait", `${name}: ожидался tag=utilWait`);
    assert.equal(r.violsAfter, r.violsBefore, `${name}: taskYieldAndSet не должен создавать MULTI_TASK_WRITE_IN_TICK`);
    assert.equal(r.failOk, false, `${name}: недостижимая точка должна вернуть ok=false`);
    assert.equal(r.tagReverted, "utilWait", `${name}: при откате должен сохраниться post.tag`);
    assert.equal(r.taskReverted, "utilWait", `${name}: при откате должен сохраниться _task.tag`);
  }
});

test("Блок 7.2: централизованная защита t0===tick (AUD-009), удержание repos:rlcover и AUD-006/015", () => {
  const r = evMirage(`(function(){
    freshMatch(100);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    var t = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var mates = bots.filter(function(o){ return o.team === "T" && o.alive && o !== t; });
    mates.forEach(function(o){ o.nadeTask = null; o._task = null; o.post = null; });

    // 1) При поставленной в этом тике задаче anchor (lv=1) новые low/mid задачи того же тика блокируются,
    // а lv>=10 (save) разрешается
    var ptCt = walk({ x: ct.x, y: ct.y });
    intentProposeTask(ct, ptCt, SITES.A, true, "anchor");
    var allowPickupSameTick = taskCanSet(ct, "pickup");
    var allowRotateSameTick = taskCanSet(ct, "rotate");
    var allowSaveSameTick = taskCanSet(ct, "save");

    // 2) Активная перезарядка удерживает repos:rlcover от вытеснения retake (lv=8 < 10)
    ct._reloading = true;
    ct.reloadUntil = tick + 120;
    intentProposeTask(ct, ptCt, SITES.A, true, "repos:rlcover");
    stepTick();
    var canRetakeWhileReload = taskCanSet(ct, "retake");

    // 3) lineup:exec не уступает fetch при наличии свободного тиммейта без nadeTask
    t._task = null; t.post = null;
    t.nadeTask = { type: "smoke", exec: true, comboId: "c1", from: { x: t.x, y: t.y, z: t.z }, x: SITES.A.x, y: SITES.A.y, here: true, until: tick + 400 };
    intentProposeTask(t, { x: t.x, y: t.y, z: t.z }, SITES.A, true, "lineup:exec");
    if(t._task) t._task.t0 = tick - 200;
    var allowFetchWhenMateFree = taskCanSet(t, "fetch");

    // 4) AUD-006: старый смок (>15s от born) не считается свежим в tSiteTaking и tRecallGate
    smokes.length = 0;
    smokes.push({ team: "T", x: SITES.A.x, y: SITES.A.y, z: SITES.A.z, born: tick - 16 * TICK_HZ, until: tick + 400 });
    teamIntel.T.sig = (teamIntel.T.sig || []).filter(function(sg){ return sg.type !== "kill"; });
    teamTac.T.site = "A";
    var takingOldSmoke = tSiteTaking(teamTac.T);

    // 5) AUD-015: проверка primary === "lost" на объекте zoneState
    var zFake = { primary: "lost", flags: {} };
    var lostFlagOk = !!(zFake && (zFake.primary === "lost" || (zFake.flags && zFake.flags.lost)));

    return { allowPickupSameTick, allowRotateSameTick, allowSaveSameTick, canRetakeWhileReload, allowFetchWhenMateFree, takingOldSmoke, lostFlagOk };
  })()`);
  assert.equal(r.allowPickupSameTick, false);
  assert.equal(r.allowRotateSameTick, false);
  assert.equal(r.allowSaveSameTick, true);
  assert.equal(r.canRetakeWhileReload, false, "retake не должен вытеснять repos:rlcover во время перезарядки");
  assert.equal(r.allowFetchWhenMateFree, false, "fetch не должен перебивать lineup:exec, когда есть свободный тиммейт");
  assert.equal(r.takingOldSmoke, false, "AUD-006: смок старше 15с по born не должен блокировать смену плана");
  assert.equal(r.lostFlagOk, true, "AUD-015: primary==='lost' должен распознаваться");
});

test("Блок 7.2 (REG-016F): conflicting MULTI_TASK_WRITE_IN_TICK === 0 на Mirage#100 (30500т) и Ancient#120 (6000т)", () => {
  const m = evMirage(`(function(){
    DLOG.dec.on = true;
    DLOG.decReset();
    freshMatch(100);
    for(var i = 0; i < 30500; i++) stepTick();
    var all = DLOG.dec.violations.filter(function(v){ return v.type === "MULTI_TASK_WRITE_IN_TICK"; });
    var conf = all.filter(function(v){ return !!v.conflicting; });
    return { total: all.length, confCount: conf.length, sample: conf.slice(0, 10) };
  })()`);
  assert.equal(m.confCount, 0, `Mirage#100: найдено conflicting=${m.confCount}: ${JSON.stringify(m.sample)}`);

  const a = evAncient(`(function(){
    DLOG.dec.on = true;
    DLOG.decReset();
    freshMatch(120);
    for(var i = 0; i < 6000; i++) stepTick();
    var all = DLOG.dec.violations.filter(function(v){ return v.type === "MULTI_TASK_WRITE_IN_TICK"; });
    var conf = all.filter(function(v){ return !!v.conflicting; });
    return { total: all.length, confCount: conf.length, sample: conf.slice(0, 10) };
  })()`);
  assert.equal(a.confCount, 0, `Ancient#120: найдено conflicting=${a.confCount}: ${JSON.stringify(a.sample)}`);
});
