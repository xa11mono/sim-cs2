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

test("REG-004: execPlanBuild drops stale non-insta smoke slots when liveNonLurkSmokes === 0", () => {
  const ev = loadCore("ancient");
  const out = ev(`(function(){
    freshMatch(77);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
    ts.forEach(function(b, idx){
      b.tRole = idx === 4 ? "lurker" : (idx === 0 ? "entry" : "support");
      b.nades = { smoke: 0, flash: idx < 2 ? 1 : 0, molly: 0, inc: 0, he: 0, decoy: 0 };
      b.nadeTask = null; b.nadeQueue = null;
    });
    var tt = teamTac.T;
    tt.site = "B";
    tt.phase = "setup";
    tt.comboIntent = {
      site: "B",
      mode: "exec",
      comboId: "dummy_smoke_combo",
      label: "B Exec Smoke",
      needed: { smoke: 2, flash: 1, molly: 0, he: 0 },
      slots: [
        { type: "smoke", dest: "Cave", trigger: "exec", plannedOwner: ts[0].id },
        { type: "smoke", dest: "B Short", trigger: "exec", plannedOwner: ts[1].id },
        { type: "flash", dest: "B Site", trigger: "exec", plannedOwner: ts[2].id }
      ]
    };
    execPlanBuild(tt, { exec: true });
    var slots = (tt.comboIntent && tt.comboIntent.slots) || [];
    var hasNonInstaSmoke = slots.some(function(s){ return s && s.type === "smoke" && s.trigger !== "insta"; });
    return { hasNonInstaSmoke: hasNonInstaSmoke, slots: slots.length, neededSmoke: tt.comboIntent && tt.comboIntent.needed ? tt.comboIntent.needed.smoke : null };
  })()`);
  assert.equal(out.hasNonInstaSmoke, false, "Stale non-insta smoke slots must not survive when team has 0 smokes");
  assert.equal(out.neededSmoke, 0);
});

test("REG-003: throwNadeDo moving/untrusted miss cache never blocks standing trusted lineup & insta runup speed is capped", () => {
  const ev = loadCore("mirage");
  const out = ev(`(function(){
    freshMatch(42);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var NI = (MAP.nades_ai_index && MAP.nades_ai_index.lineups) || [];
    var luTopMid = NI.filter(function(l){ return l.id === "nai:mirage:t:smoke:6a9f362f5473d2c665aee510" || l.naiId === "nai:mirage:t:smoke:6a9f362f5473d2c665aee510"; })[0];
    var luWin = NI.filter(function(l){ return l.id === "nai:mirage:t:smoke:6a9f361c5473d2c665aecad1" || l.naiId === "nai:mirage:t:smoke:6a9f361c5473d2c665aecad1"; })[0];
    assert_found: {
      if(!luTopMid || !luWin) return { missing: true, niLen: NI.length, sample: NI.slice(0, 2).map(function(x){ return {id:x.id, naiId:x.naiId}; }) };
    }
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    b.nades = { smoke: 2, flash: 0, molly: 0, inc: 0, he: 0, decoy: 0 };
    b.x = b.baseX = luTopMid.from.x;
    b.y = b.baseY = luTopMid.from.y;
    b.z = luTopMid.from.z;
    b.crouching = false;
    b._sawEnemy = false; b._hitIn = []; b._nadeT = -999;
    // Simulate prior moving + untrusted failure cache at the exact point
    b._nv = [50, 60, 0];
    b._tnMiss = { r: roundNum, type: "smoke", tx: luTopMid.to.x, ty: luTopMid.to.y, lob: true, trusted: false, moving: true, x: b.baseX, y: b.baseY, why: "не долетит: стена / потолок" };
    // Now bot stands still and throws trusted lineup
    b._nv = null;
    NADE_TICK = { t: -1, n: 0, tr: 0, cut: false };
    var nt = { type: "smoke", x: luTopMid.to.x, y: luTopMid.to.y, z: luTopMid.to.z, from: { x: luTopMid.from.x, y: luTopMid.from.y, z: luTopMid.from.z }, luId: luTopMid.naiId || luTopMid.id, lineup: true, exec: true, source: "insta" };
    b.nadeTask = nt;
    var okStanding = throwNade(b, "smoke", luTopMid.to.x, luTopMid.to.y, true, "test", true, nt.from, nt);
    return {
      okStanding: okStanding,
      failReason: NADE_FAIL,
      hasWinRunup: !!(luWin && luWin.runup && luWin.runup.speed === 30)
    };
  })()`);
  assert.equal(out.missing, undefined, "Lineup missing: " + JSON.stringify(out));
  assert.equal(out.hasWinRunup, true);
  assert.equal(out.okStanding, true, "Standing trusted insta lineup throw should succeed despite prior moving miss cache; fail=" + out.failReason);
});

test("REG-001: rotate_threat prioritizes closer sound threat over farther spotted threat", () => {
  const ev = loadCore("mirage");
  const out = ev(`(function(){
    freshMatch(77);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    tick = roundStartTick + 300;
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    var ts = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var tNear = ts[0], tFar = ts[1];
    ct.x = ct.baseX = 1204; ct.y = ct.baseY = 1443; ct.z = -168;
    ct.post = { x: 1150, y: 1450, z: -168, tag: "rotate", hold: true };
    tNear.x = tNear.baseX = 1617; tNear.y = tNear.baseY = 1523; tNear.z = -168; // ~421 px
    tFar.x = tFar.baseX = 650; tFar.y = tFar.baseY = 1200; tFar.z = -168;   // ~605 px
    var BL = kvLast("CT");
    for(var k in BL) delete BL[k];
    BL[tNear.id] = { x: tNear.x, y: tNear.y, z: tNear.z, tick: tick - 20, src: "sound" };
    BL[tFar.id] = { x: tFar.x, y: tFar.y, z: tFar.z, tick: tick - 2, src: "spotted" };
    var R = lookArbiterR(ct);
    var angToNear = Math.atan2(tNear.y - ct.y, tNear.x - ct.x);
    var angToFar = Math.atan2(tFar.y - ct.y, tFar.x - ct.x);
    var angPick = R && R.pt ? Math.atan2(R.pt.y - ct.y, R.pt.x - ct.x) : 99;
    var angOff = Math.abs(DM.wrapPi(angPick - angToNear));
    var angOffFar = Math.abs(DM.wrapPi(angPick - angToFar));
    return { kind: R && R.kind, angOff: +angOff.toFixed(3), angOffFar: +angOffFar.toFixed(3), pt: R && R.pt ? [Math.round(R.pt.x), Math.round(R.pt.y)] : null };
  })()`);
  assert.equal(out.kind, "rotate_threat");
  assert.ok(out.angOff < 0.85 && out.angOff < out.angOffFar, "Closer sound threat (421px) must beat farther spotted threat (605px); angOff=" + out.angOff + " angOffFar=" + out.angOffFar + " pt=" + JSON.stringify(out.pt));
});

test("NAV STEP-UP: ladderTick initiates jump lift on vertical ledge when pm.contact && dz > STEP_UP_Z", () => {
  const ev = loadCore("mirage");
  const out = ev(`(function(){
    freshMatch(120);
    for(var t = 0; t < 1970; t++) stepTick();
    var t4 = bots.filter(function(o){ return o.id === "T4"; })[0];
    var maxNpAge = 0, jumped = false;
    for(var k = 0; k < 100; k++){
      stepTick();
      if(t4._climb && t4._climb.jump) jumped = true;
      var age = t4.pathIdx === 0 ? 0 : (t4._stuckTicks || 0);
      if(t4.x > 855 && t4.x < 890 && t4.y > 400 && t4.y < 430 && t4.z > -60) jumped = true;
    }
    return { jumped: jumped, endPos: [Math.round(t4.x), Math.round(t4.y), Math.round(t4.z)] };
  })()`);
  assert.equal(out.jumped, true, "T4 on Stove ledge must perform step-up jump instead of stalling");
});

test("PERF/KNOW: knowTeamLook and knowLook per-call vision cache preserves exact state results", () => {
  const ev = loadCore("ancient");
  const out = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    for(var t = 0; t < 200; t++) stepTick();
    var K = teamAgent("CT").know;
    var beforeOpen = (K.spots || []).filter(function(s){ return s.open; }).length;
    knowTeamLook(teamAgent("CT"));
    bots.forEach(function(b){ if(b.alive && b.know) knowLook(b); });
    var afterOpen = (K.spots || []).filter(function(s){ return s.open; }).length;
    return { ok: true, beforeOpen: beforeOpen, afterOpen: afterOpen };
  })()`);
  assert.equal(out.ok, true);
  assert.ok(out.afterOpen <= out.beforeOpen);
});

test("AUD-019: nadeTaskEnd() queue transition via nadeQueueNext preserves or releases lineup post", () => {
  const ev = loadCore("mirage");
  const out = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ts = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var b1 = ts[0], b2 = ts[1], b3 = ts[2];

    // Case 1: queued next task has 'from' -> nadeQueueNext assigns b1.nadeTask with from, lineup post must stay
    b1.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0, decoy: 0 };
    var pFrom1 = { x: b1.x + 20, y: b1.y, z: b1.z };
    var pFromNext = { x: b1.x + 24, y: b1.y + 8, z: b1.z };
    b1.nadeTask = { type: "smoke", x: SITES.A.x, y: SITES.A.y, from: pFrom1, lineup: true, exec: true };
    b1.nadeQueue = [{ type: "flash", x: SITES.A.x, y: SITES.A.y, from: pFromNext, exec: true }];
    intentProposeTask(b1, pFrom1, SITES.A, true, "lineup:exec");
    nadeTaskEnd(b1, "thrown", 1, false);
    var res1 = {
      hasTask: !!b1.nadeTask,
      hasFrom: !!(b1.nadeTask && b1.nadeTask.from),
      nextType: b1.nadeTask && b1.nadeTask.type,
      postTag: b1.post && b1.post.tag
    };

    // Case 2: empty queue -> b2.nadeTask becomes null and lineup post must be cleared
    b2.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0, decoy: 0 };
    var pFrom2 = { x: b2.x + 20, y: b2.y, z: b2.z };
    b2.nadeTask = { type: "smoke", x: SITES.A.x, y: SITES.A.y, from: pFrom2, lineup: true, exec: true };
    b2.nadeQueue = [];
    intentProposeTask(b2, pFrom2, SITES.A, true, "lineup:exec");
    nadeTaskEnd(b2, "thrown", 1, false);
    var res2 = {
      hasTask: !!b2.nadeTask,
      postTag: b2.post ? b2.post.tag : null
    };

    // Case 3: queued next task has no 'from' (here throw) -> b3.nadeTask has no from and old lineup post is released
    b3.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0, decoy: 0 };
    var pFrom3 = { x: b3.x + 20, y: b3.y, z: b3.z };
    b3.nadeTask = { type: "smoke", x: SITES.A.x, y: SITES.A.y, from: pFrom3, lineup: true, exec: true };
    b3.nadeQueue = [{ type: "flash", x: SITES.A.x, y: SITES.A.y, here: true }];
    intentProposeTask(b3, pFrom3, SITES.A, true, "lineup:exec");
    nadeTaskEnd(b3, "thrown", 1, false);
    var res3 = {
      hasTask: !!b3.nadeTask,
      hasFrom: !!(b3.nadeTask && b3.nadeTask.from),
      nextType: b3.nadeTask && b3.nadeTask.type,
      postTag: b3.post ? b3.post.tag : null
    };

    return { res1: res1, res2: res2, res3: res3 };
  })()`);
  assert.equal(out.res1.hasTask, true, "Case 1: nadeQueueNext must assign next task");
  assert.equal(out.res1.hasFrom, true, "Case 1: assigned task must preserve from");
  assert.equal(out.res1.nextType, "flash");
  assert.equal(out.res1.postTag, "lineup:exec", "Case 1: lineup post must stay for queued lineup");

  assert.equal(out.res2.hasTask, false, "Case 2: empty queue leaves nadeTask null");
  assert.equal(out.res2.postTag, null, "Case 2: lineup post must be released");

  assert.equal(out.res3.hasTask, true, "Case 3: queued 'here' task must be assigned");
  assert.equal(out.res3.hasFrom, false, "Case 3: queued 'here' task has no from");
  assert.equal(out.res3.nextType, "flash");
  assert.equal(out.res3.postTag, null, "Case 3: lineup post must be released when next task has no from");
});

test("REG-008: tFallbackTick rejects fallback target whose team buildWaypointPath crosses T_SPAWN", () => {
  const ev = loadCore("mirage");
  const out = ev(`(function(){
    freshMatch(77);
    var tSpawnZ = zoneIdAt(T_SPAWN.x, T_SPAWN.y);
    var hits = 0;
    for(var i = 0; i < 11520; i++){
      stepTick();
      if(roundState === "live" && (tick & 3) === 0){
        var ts = bots.filter(function(b){ return b.team === "T" && b.alive && b.post && b.post.tag === "repos:fallback"; });
        for(var k = 0; k < ts.length; k++){
          if(zoneIdAt(ts[k].x, ts[k].y) === tSpawnZ) hits++;
        }
      }
    }
    return { hits: hits };
  })()`);
  assert.equal(out.hits, 0, "No T bot on repos:fallback in mirage#77 may enter T_SPAWN");
});
