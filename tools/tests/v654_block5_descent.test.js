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

test("Блок 5 (REG-013B): Mirage Balcony -> A Site (T0) — приземление на нижний пол пропускает верхнюю кромку без splice назад", () => {
  const r = evMirage(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var land = { x: 1264, y: 1517, z: -168 };
    moveSetX(b, land.x); moveSetY(b, land.y); b.baseX = land.x; b.baseY = land.y;
    navSetZ(b, land.z);
    var la = navAt(land.x, land.y, land.z);
    if(la) navSetArea(b, la.id);
    moveSetPhysicalMotion(b, { x: 0, y: 0, z: land.z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false });
    var wpA = [1331, 1464, -36];
    var wpB = [1236, 1534, -164];
    var dst = walk({ x: 1020, y: 1677 });
    intentProposeTask(b, dst, GEO.A.ctEntry, true, "coverplant");
    intentProposeMove(b, [wpA, wpB, [dst.x, dst.y, dst.z != null ? dst.z : -165]], "test-balcony", 0);
    b.curSpeed = 120;
    var actBefore = navLandedDescentAction(b);
    stepTick();
    var curWp = b.path && b.pathIdx < b.path.length ? b.path[b.pathIdx] : null;
    return {
      skipTo: actBefore ? actBefore.skipTo : null,
      pathIdx: b.pathIdx,
      climb: !!b._climb,
      curWpZ: curWp ? Math.round(curWp[2]) : null,
      pathLen: b.path ? b.path.length : 0,
      botZ: Math.round(b.z)
    };
  })()`);
  assert.equal(r.skipTo, 1);
  assert.ok(r.pathIdx >= 1 || r.pathLen === 0, `Ожидалось продвижение мимо верхнего уступа, pathIdx=${r.pathIdx}`);
  assert.equal(r.climb, false, "Не должен начинаться подъём назад на балкон");
  if (r.curWpZ != null) assert.ok(r.curWpZ <= r.botZ + 32, `Следующая точка должна быть на нижнем полу, curWpZ=${r.curWpZ}, botZ=${r.botZ}`);
});

test("Блок 5 (REG-013B): Mirage Van (CT3) — падение ниже верхнего пути без подъёма вызывает repath на нижнем полу", () => {
  const r = evMirage(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    var land = { x: 408, y: 378, z: -128 };
    moveSetX(b, land.x); moveSetY(b, land.y); b.baseX = land.x; b.baseY = land.y;
    navSetZ(b, land.z);
    var la = navAt(land.x, land.y, land.z);
    if(la) navSetArea(b, la.id);
    moveSetPhysicalMotion(b, { x: 0, y: 0, z: land.z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false, landDropZ: 89, landDropTick: tick });
    var upper1 = [398, 395, -36], upper2 = [463, 391, -41];
    intentProposeTask(b, { x: 418, y: 450, z: -151 }, GEO.B.tEntry, true, "repos:hurt");
    intentProposeMove(b, [upper1, upper2], "test-van-drop", 0);
    b.curSpeed = 120;
    var actBefore = navLandedDescentAction(b);
    stepTick();
    var wp0 = b.path && b.path.length ? b.path[b.pathIdx] : null;
    return {
      repath: !!(actBefore && actBefore.repath),
      moveWhy: b._moveWhy,
      wp0Z: wp0 && wp0[2] != null ? Math.round(wp0[2]) : null,
      botZ: Math.round(b.z)
    };
  })()`);
  assert.equal(r.repath, true);
  assert.notEqual(r.moveWhy, "test-van-drop", "Путь с верхнего ящика должен быть перестроен после падения");
  if (r.wp0Z != null) assert.ok(r.wp0Z <= r.botZ + 68, `Новая первая точка должна быть достижима с нижнего пола, wp0Z=${r.wp0Z}, botZ=${r.botZ}`);
});

test("Блок 5 (REG-013B): легитимный подъём CLIMB_AT и пологий переход не подавляются navLandedDescentAction", () => {
  const r = evMirage(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    // 1) Берём реальный подъём CLIMB_AT (dz > JUMP_UP или <= JUMP_UP) с низа к верху
    var climbKey = Object.keys(CLIMB_AT)[0];
    var cu = climbKey ? CLIMB_AT[climbKey] : null;
    var climbAct = "no-climb";
    if(cu){
      moveSetX(b, cu.lo.x); moveSetY(b, cu.lo.y); b.baseX = cu.lo.x; b.baseY = cu.lo.y;
      navSetZ(b, cu.lo.z);
      var aLo = navAt(cu.lo.x, cu.lo.y, cu.lo.z);
      if(aLo) navSetArea(b, aLo.id);
      moveSetPhysicalMotion(b, { x: 0, y: 0, z: cu.lo.z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false });
      intentProposeMove(b, [[cu.hi.x, cu.hi.y, cu.hi.z], [cu.hi.x + 10, cu.hi.y, cu.hi.z]], "test-climb", 0);
      climbAct = navLandedDescentAction(b);
    }
    // 2) Пологий подъём (wpA.z <= bot.z + JUMP_UP, например +45u) на нижнем этаже
    var gentlePos = { x: b.x, y: b.y, z: b.z };
    intentProposeMove(b, [[b.x + 30, b.y, b.z + 45], [b.x + 60, b.y, b.z + 60]], "test-gentle", 0);
    var gentleAct = navLandedDescentAction(b);
    return { hasClimb: !!cu, climbAct, gentleAct };
  })()`);
  assert.equal(r.hasClimb, true);
  assert.equal(r.climbAct, null, "Законный подъём CLIMB_AT не должен сбрасываться navLandedDescentAction");
  assert.equal(r.gentleAct, null, "Пологий подъём <= JUMP_UP не должен вызывать repath/skip");
});

test("Блок 5 (REG-013B): Ancient — приземление со спуска > JUMP_UP корректно пропускает верхний край пути", () => {
  const r = evAncient(`(function(){
    freshMatch(77);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    var dropEdge = null, upperA = null;
    for(var ai = 0; ai < NAVAREAS.length && !dropEdge; ai++){
      var a = NAVAREAS[ai], g = zoneGraph[a.id] || [];
      for(var gi = 0; gi < g.length; gi++){
        var toA = navArea(g[gi].to), ek = a.id + ">" + g[gi].to;
        if(!g[gi].gap && !CLIMB_BY_EDGE[ek] && !NAV_LAD[ek] && toA && a.z - toA.z > JUMP_UP){ dropEdge = g[gi]; upperA = a; break; }
      }
    }
    if(!dropEdge) return { found: false };
    var lowerA = navArea(dropEdge.to);
    var wpA = [dropEdge.mid.x, dropEdge.mid.y, upperA.z];
    var cLow = zoneCentroid(lowerA);
    var ang = DM.atan2(cLow.y - wpA[1], cLow.x - wpA[0]);
    var lx = wpA[0] + DM.cos(ang) * 32, ly = wpA[1] + DM.sin(ang) * 32;
    var wpB = [cLow.x, cLow.y, lowerA.z];
    moveSetX(b, lx); moveSetY(b, ly); b.baseX = lx; b.baseY = ly;
    navSetZ(b, lowerA.z); navSetArea(b, lowerA.id);
    moveSetPhysicalMotion(b, { x: 0, y: 0, z: lowerA.z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false });
    intentProposeMove(b, [wpA, wpB], "test-ancient-drop", 0);
    b.curSpeed = 160;
    var act = navLandedDescentAction(b);
    stepTick();
    return {
      found: true,
      dz: Math.round(upperA.z - lowerA.z),
      skipTo: act ? act.skipTo : null,
      pathIdx: b.pathIdx,
      climb: !!b._climb
    };
  })()`);
  assert.equal(r.found, true, "В навмеше Ancient должен присутствовать спуск > JUMP_UP");
  assert.equal(r.skipTo, 1);
  assert.ok(r.pathIdx >= 1, `На Ancient ожидался переход pathIdx >= 1, получено ${r.pathIdx}`);
  assert.equal(r.climb, false);
});

test("Блок 6 (REG-013B): Mirage Mid (T1) — падение при оставшемся верхнем вейпоинте за пределами прямого CLIMB/GAP вызывает repath", () => {
  const r = evMirage(`(function(){
    freshMatch(77);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var lx = 1368.7, ly = 932.4, lz = -163.3;
    var ca = navAt(lx, ly, lz);
    moveSetX(b, lx); moveSetY(b, ly); b.baseX = lx; b.baseY = ly;
    navSetZ(b, ca ? navFloorZ(ca, lx, ly) : lz);
    if(ca) navSetArea(b, ca.id);
    moveSetPhysicalMotion(b, { x: 0, y: 0, z: b.z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false, landDropZ: 81.2, landDropTick: tick });
    intentProposeMove(b, [[1382.8, 924.1, -112], [1409.05, 937.6, -97.9]], "test-mid-parapet-drop", 1);
    var act = navLandedDescentAction(b);
    return {
      areaFound: !!ca,
      repath: !!(act && act.repath),
      skipTo: act && act.skipTo != null ? act.skipTo : null
    };
  })()`);
  assert.equal(r.areaFound, true);
  assert.equal(r.repath, true, "При падении мимо ступенек подъёма к последнему верхнему вейпоинту требуется repath");
  assert.equal(r.skipTo, null);
});
