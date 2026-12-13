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

test("Блок 7.6 (AUD-014): navAt выбирает полигон по реальной высоте z и computePortal возвращает dz (Mirage & Ancient)", () => {
  for (const [name, ev] of [["mirage", evMirage], ["ancient", evAncient]]) {
    const r = ev(`(function(){
      freshMatch(100);
      if(!NAV_GRID) navGridBuild();
      var overlapCase = null;
      for(var i = 0; i < NAVAREAS.length && !overlapCase; i++){
        var a = NAVAREAS[i];
        if(NAV_BLOCKED[a.id]) continue;
        var c = zoneCentroid(a);
        var L = NAV_GRID[Math.floor(c.x/NAV_GRID_C)+","+Math.floor(c.y/NAV_GRID_C)] || [];
        for(var j = 0; j < L.length; j++){
          var b = NAVAREAS[L[j]];
          if(b === a || NAV_BLOCKED[b.id] || !pointInPoly(c.x, c.y, b.points)) continue;
          var za = navFloorZ(a, c.x, c.y), zb = navFloorZ(b, c.x, c.y);
          var dz = Math.abs(za - zb);
          if(dz > 20 && dz <= NAV_JUMP_UP){
            var hitA = navAt(c.x, c.y, za), hitB = navAt(c.x, c.y, zb);
            overlapCase = { dz: +dz.toFixed(1), idA: a.id, idB: b.id, hitA: hitA && hitA.id, hitB: hitB && hitB.id };
            break;
          }
        }
      }
      var syntheticPortal = computePortal(
        { z: 0, points: [{x:0,y:0},{x:20,y:0},{x:20,y:20},{x:0,y:20}] },
        { z: 14, points: [{x:20,y:0},{x:40,y:0},{x:40,y:20},{x:20,y:20}] }
      );
      var edgeDz = null;
      for(var k in zoneGraph){
        var E = zoneGraph[k];
        for(var ei = 0; ei < E.length; ei++){
          if(!E[ei].drop && !E[ei].gap && E[ei].z != null){
            var toA = zonesById[E[ei].to];
            if(toA && toA.points && toA.points.some(function(p){ return p.z != null; })){
              var fz = navFloorZ(toA, E[ei].mid.x, E[ei].mid.y);
              if(Math.abs(fz - E[ei].z) < 0.5 && Math.abs(toA.z - fz) > 2){
                edgeDz = { zEdge: +E[ei].z.toFixed(1), fz: +fz.toFixed(1), centerZ: +toA.z.toFixed(1) };
                break;
              }
            }
          }
        }
        if(edgeDz) break;
      }
      return { overlapCase, portalDz: syntheticPortal ? syntheticPortal.dz : null, edgeDz };
    })()`);
    assert.equal(r.portalDz, 14, `${name}: computePortal должен возвращать dz`);
    if (r.overlapCase) {
      assert.equal(r.overlapCase.hitA, r.overlapCase.idA, `${name}: navAt на высоте za должен выбрать полигон A`);
      assert.equal(r.overlapCase.hitB, r.overlapCase.idB, `${name}: navAt на высоте zb должен выбрать полигон B (даже при dz <= NAV_JUMP_UP)`);
    }
    if (r.edgeDz) {
      assert.ok(Math.abs(r.edgeDz.zEdge - r.edgeDz.fz) < 0.5, `${name}: edge.z должен соответствовать высоте портала, а не центру`);
    }
  }
});

test("Блок 7.6: playerMotionTick не ставит ложный contact на ступеньках, а canWalkStepUp отличает ступени от уступов", () => {
  const rM = evMirage(`(function(){
    freshMatch(100);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var geom = m3(), trace = nadeTraceFn();
    // Синтетический шаг на ступеньку высотой 12u (без вертикальной стены выше ступеньки)
    var stepTr = function(a, b, r, surf){
      if(surf === -1) return null;
      if(a[2] < 12 + 18 && b[2] <= 12 + 16 && a[0] < 50 && b[0] >= 50) return { f: 0.25, n: [-1, 0, 0] };
      if(surf === 1 && b[0] >= 50){
        var legTop = b[2] - 16;
        if(a[2] - 16 >= 12 && legTop <= 12) return { f: (a[2] - 16 - 12) / Math.max(1e-6, a[2] - b[2]), n: [0, 0, 1] };
      }
      return null;
    };
    var pOut = playerMotionTick({x: 49, y: 0, z: 0, vx: 200, vy: 0, vz: 0, onGround: true, crouch: false}, {x: 1, y: 0, speed: 220, crouch: false, jump: false}, stepTr, NADE_P);
    var b = bots.filter(function(o){ return o.alive && o.team === "T"; })[0];
    var fT = visFloorAt(1646, 433, -240);
    moveSetX(b, 1646); moveSetY(b, 433); b.baseX = 1646; b.baseY = 433; navSetZ(b, fT);
    moveSetPhysicalMotion(b, null);
    var stairsWalk = canWalkStepUp(b, 1617, 434, -187);

    // Проверка у реального уступа (Mid -> Window / высокий ящик > 40u за один шаг)
    var boxBase = { x: 1085, y: 1475, z: -168 };
    var boxTopZ = m3Floors(geom, 1085, 1445).find(function(z){ return z > -145 && z < -90; });
    var ledgeWalk = false;
    if(boxTopZ != null){
      moveSetX(b, boxBase.x); moveSetY(b, boxBase.y); b.baseX = boxBase.x; b.baseY = boxBase.y; navSetZ(b, m3FloorNearNav(geom, boxBase.x, boxBase.y, -168));
      moveSetPhysicalMotion(b, null);
      ledgeWalk = canWalkStepUp(b, 1085, 1445, boxTopZ);
    }
    return { synStepContact: pOut.contact, synStepZ: +pOut.z.toFixed(1), stairsWalk, boxTopZ, ledgeWalk };
  })()`);
  assert.equal(rM.synStepContact, false, "Успешное перешагивание ступеньки <= 18u не должно выставлять contact:true");
  assert.ok(rM.synStepZ >= 11 && rM.synStepZ <= 13, `Ожидался подъём на ступеньку ~12u, получено ${rM.synStepZ}`);
  assert.equal(rM.stairsWalk, true, "Ступени Mirage T Apps должны распознаваться как проходимые пешком");
  if (rM.boxTopZ != null) assert.equal(rM.ledgeWalk, false, "Высокий ящик не должен считаться проходимым пешком");

  const rA = evAncient(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.alive && o.team === "CT"; })[0];
    var f0 = visFloorAt(948.9, 293.9, 23);
    moveSetX(b, 948.9); moveSetY(b, 293.9); b.baseX = 948.9; b.baseY = 293.9; navSetZ(b, f0);
    moveSetPhysicalMotion(b, null);
    return { ancientStairsWalk: canWalkStepUp(b, 951.7, 333.6, 31.7) };
  })()`);
  assert.equal(rA.ancientStairsWalk, true, "Ступени Ancient должны распознаваться как проходимые пешком");
});

test("Блок 7.6 (EP-06): floorCover сохраняет перекрытие на Balcony над Shadow и исключает ложный over на одиночном ящике", () => {
  const r = evMirage(`(function(){
    freshMatch(100);
    var overBalcony = floorCover(1295, 1535, -38);
    var M = m3();
    var soloPoint = null;
    for(var i = 0; i < NAVAREAS.length && !soloPoint; i++){
      var a = NAVAREAS[i];
      if(NAV_BLOCKED[a.id]) continue;
      var c = zoneCentroid(a);
      var fC = m3Floors(M, c.x, c.y);
      if(fC.length === 1){
        for(var d = 0; d < 8; d++){
          var ang = d * Math.PI / 4;
          var nx = c.x + Math.cos(ang) * BODY_HALF, ny = c.y + Math.sin(ang) * BODY_HALF;
          var fN = m3Floors(M, nx, ny);
          if(fN.length === 1 && fN[0] < fC[0] - FLOOR_HEAD){
            soloPoint = { x: c.x, y: c.y, z: fC[0], fc: floorCover(c.x, c.y, fC[0]) };
            break;
          }
        }
      }
    }
    return { overBalcony, soloPoint };
  })()`);
  assert.ok(r.overBalcony.over >= 0.8, `Над Shadow на Balcony ожидался over >= 0.8, получено ${r.overBalcony.over}`);
  if (r.soloPoint) {
    assert.equal(r.soloPoint.fc.over, 0, "Край одиночного ящика/уступа без нижнего этажа в одном столбике не должен давать over > 0");
  }
});

test("Блок 7.6 (REG-016H): обнуление паразитных прыжков на ступенях и стабильность движения на Mirage и Ancient", () => {
  function runCheck(ev, mapName, seed, ticks) {
    return ev(`(function(){
      freshMatch(${seed});
      var flatClimbs = 0, gapClimbs = 0, realClimbs = 0, endingNewClimbs = 0, staleJumpOnStairs = 0;
      var maxAirStuck = 0, airStuck20 = 0, stairsJumps = 0, lastSt = {};
      var prevC = {};
      for(var t = 0; t < ${ticks}; t++){
        stepTick();
        for(var i = 0; i < bots.length; i++){
          var b = bots[i]; if(!b.alive) continue;
          if(b.onStairs && (b._jump || (b._climb && b._climb.jump))){
            if(!lastSt[b.id] || tick - lastSt[b.id] > 32){
              stairsJumps++; lastSt[b.id] = tick;
              if(b._jump && tick - b._jump.t > 40 && !(b._climb && b._climb.jump)) staleJumpOnStairs++;
            }
          }
          var hasC = !!b._climb;
          if(hasC && !prevC[b.id]){
            if(roundState === "ending") endingNewClimbs++;
            if(b._climb.jump){
              var dz = b._climb.to && b._climb.from ? (b._climb.to.z - b._climb.from.z) : 0;
              if(b._climb.gap) gapClimbs++;
              else if(dz <= STEP_UP_Z) flatClimbs++;
              else realClimbs++;
            }
          }
          prevC[b.id] = hasC;
          var as = b._pmotion && !b._pmotion.onGround ? (b._pmotion.airStuck || 0) : 0;
          if(as > maxAirStuck) maxAirStuck = as;
          if(as === 20) airStuck20++;
        }
      }
      return {
        map: "${mapName}", flatClimbs, gapClimbs, realClimbs, endingNewClimbs,
        staleJumpOnStairs, stairsJumps, maxAirStuck, airStuck20,
        stalls: typeof PROB !== "undefined" ? PROB.n.stall : 0
      };
    })()`);
  }

  const m = runCheck(evMirage, "mirage", 100, 6000);
  const a = runCheck(evAncient, "ancient", 120, 4000);
  for (const r of [m, a]) {
    assert.equal(r.flatClimbs, 0, `${r.map}: ожидалось 0 плоских/ступенчатых прыжков _climb (не gap, dz <= STEP_UP_Z), получено ${r.flatClimbs}`);
    assert.equal(r.staleJumpOnStairs, 0, `${r.map}: протухший b._jump не должен давать срабатывания на лестницах (${r.staleJumpOnStairs})`);
    assert.equal(r.endingNewClimbs, 0, `${r.map}: в ending не должны начинаться новые подъёмы (${r.endingNewClimbs})`);
    assert.equal(r.airStuck20, 0, `${r.map}: airStuck20 должен быть 0 (max=${r.maxAirStuck})`);
  }
  assert.ok(m.realClimbs > 0, `Mirage: реальные залазы (dz > STEP_UP_Z) должны сохраниться, получено ${m.realClimbs}`);
  assert.ok(m.gapClimbs > 0, `Mirage: легитимные прыжки через щель (gap) должны сохраниться, получено ${m.gapClimbs}`);
  assert.ok(m.stairsJumps <= 8, `REG-016H: паразитные прыжки на лестницах Mirage за 6000 тиков должны упасть в разы, получено ${m.stairsJumps}`);
});
