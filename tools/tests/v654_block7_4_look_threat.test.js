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

test("Блок 7.4 (REG-016C / AUD-005 ч.1): _ld* сбрасываются при переходе к freeze R2 (Mirage & Ancient)", () => {
  for (const [name, ev, seed] of [["mirage", evMirage, 100], ["ancient", evAncient, 120]]) {
    const res = ev(`(function(){
      freshMatch(${seed});
      LOOKDBG.on = true;
      var reachedR2 = false, checked = 0, leaks = [];
      for (var i = 0; i < 14000; i++) {
        stepTick();
        if (roundState === "freeze" && roundNum >= 2) {
          reachedR2 = true;
          for (var bi = 0; bi < bots.length; bi++) {
            var b = bots[bi];
            checked++;
            if (b._ld != null || b._ldArb !== null || b._ldPlan !== null || b._ldZones !== null) {
              leaks.push({ tick: tick, id: b.id, ld: b._ld != null, arb: b._ldArb !== null, plan: b._ldPlan !== null, zones: b._ldZones !== null });
            }
          }
          break;
        }
      }
      return { reachedR2, checked, leaks };
    })()`);
    assert.ok(res.reachedR2, `${name}: за 14000 тиков не достигнут freeze 2-го раунда`);
    assert.equal(res.checked, 10, `${name}: должны быть проверены все 10 ботов`);
    assert.equal(res.leaks.length, 0, `${name}: утечка _ld* на старте 2-го раунда: ${JSON.stringify(res.leaks)}`);
  }
});

test("Блок 7.4 (REG-016D): 0 нулевых final при lookReason=='look', wall-fallback для weakPlan и проверка planActive", () => {
  for (const [name, ev, seed] of [["mirage", evMirage, 100], ["ancient", evAncient, 120]]) {
    const res = ev(`(function(){
      freshMatch(${seed});
      LOOKDBG.on = true;
      var bad = [];
      for (var i = 0; i < 4500; i++) {
        stepTick();
        if (roundState !== "live") continue;
        for (var bi = 0; bi < bots.length; bi++) {
          var b = bots[bi];
          if (!b.alive) continue;
          if (b._ld && b._ld.final === null && b._ld.reasonFinal === "look") {
            bad.push({ tick: tick, id: b.id });
          }
        }
      }
      return { badCount: bad.length, sample: bad.slice(0, 5) };
    })()`);
    assert.equal(res.badCount, 0, `${name}: обнаружены тики с _ld.final === null при reasonFinal === 'look': ${JSON.stringify(res.sample)}`);
  }

  // Синтетический тест weakPlan у стены (smoothLookFilter не бросает взгляд в стену с null)
  const wallFallback = evMirage(`(function(){
    freshMatch(100);
    LOOKDBG.on = true;
    for (var i = 0; i < 200; i++) stepTick();
    var target = null, testFace = 0;
    for (var bi = 0; bi < bots.length && !target; bi++) {
      var b = bots[bi];
      if (!b.alive) continue;
      for (var ai = 0; ai < 16; ai++) {
        var ang = -Math.PI + (ai * 2 * Math.PI / 16);
        var ahead = { x: b.x + DM.cos(ang) * 120, y: b.y + DM.sin(ang) * 120 };
        if (lookWallClose(b, ahead) && typeof openDirNear === "function") {
          var op = lookControlPoint(b, openDirNear(b, ang));
          if (op) { target = b; testFace = ang; break; }
        }
      }
    }
    if (!target) return { foundWallBot: false };
    target.curSpeed = 0;
    target.post = { id: "wall_test_post", x: target.x, y: target.y, hold: true };
    target.atPost = true;
    target.facing = testFace;
    target._sl = null;
    target._sawEnemy = false;
    target._lookLvl = LOOK_LEVEL.angle;
    lookReasonSet(target, "look");
    target._lkPick = { j: 99, sc: LOOK.claimMin * 0.4 };
    var wideOpp = testFace + Math.PI;
    var wantLook = { x: target.x + DM.cos(wideOpp) * 320, y: target.y + DM.sin(wideOpp) * 320, z: target.z };
    var out = smoothLookFilter(target, wantLook, 0, null);
    return {
      foundWallBot: true,
      outNotNull: out !== null && out.x != null && out.y != null,
      outReason: target.lookReason,
      turnedAwayFromWall: out ? _angOff(DM.atan2(out.y - target.y, out.x - target.x), testFace) > 0.25 : false
    };
  })()`);
  assert.ok(wallFallback.foundWallBot, "должен найтись бот рядом со стеной для проверки weakPlan");
  assert.ok(wallFallback.outNotNull, "weakPlan у стены должен вернуть точку openDirNear, а не null");
  assert.equal(wallFallback.outReason, "open", "reason должен переключиться на 'open'");
  assert.ok(wallFallback.turnedAwayFromWall, "точка openDirNear должна отводить взгляд от стены");

  // Статическая проверка look-debug.js (planActive требует L && L.final)
  const dbgSrc = fs.readFileSync(path.join(ROOT, "view", "debug", "look-debug.js"), "utf8");
  const planLineMatch = dbgSrc.match(/var\s+planActive\s*=\s*[^;]+;/);
  assert.ok(planLineMatch, "planActive должен присутствовать в view/debug/look-debug.js");
  assert.ok(/L\s*&&\s*L\.final/.test(planLineMatch[0]), `planActive должен проверять L && L.final: ${planLineMatch[0]}`);
});

test("Блок 7.4 (REG-016G): 3D Worker и основной кадр используют единый facing (b._visFacing ?? b.facing)", () => {
  const frameSrc = fs.readFileSync(path.join(ROOT, "view", "view3d-frame.js"), "utf8");
  const idx = frameSrc.indexOf("var d3BotPos = function");
  assert.ok(idx >= 0, "d3BotPos должен присутствовать в view/view3d-frame.js");
  const endIdx = frameSrc.indexOf("d3WorkerPose(", idx);
  assert.ok(endIdx > idx, "d3BotPos должен вызывать d3WorkerPose");
  const body = frameSrc.slice(idx, endIdx + 80);
  assert.ok(/\(b\._visFacing\s*!=\s*null\)\s*\?\s*b\._visFacing\s*:\s*\(b\.facing\s*\|\|\s*0\)/.test(body),
    "d3BotPos должен использовать единую формулу (b._visFacing != null) ? b._visFacing : (b.facing || 0)");
  assert.ok(!/workerPose\s*\?/.test(body), "в d3BotPos не должно быть ветвления по workerPose для facing");
});

test("Блок 7.4 (Уточнения 1-5): nbrThreatInfo без двойного счёта, ETA-предел, direct-сосед, 3D bzWalk, closeK и ноль хардкода имён зон", () => {
  for (const [name, ev] of [["mirage", evMirage], ["ancient", evAncient]]) {
    const res = ev(`(function(){
      freshMatch(100);
      stepTick();
      var W = bzWalk();
      // 1) Проверяем учёт 3D-перепада dz > 40 в bzWalk(): на карте с перепадами напрямую, иначе синтетическим сдвигом ZONE_Z
      var dz3dFound = false;
      for (var a = 0; a < BZ.ids.length && !dz3dFound; a++) {
        for (var bi = 0; bi < BZ.nbr[a].length; bi++) {
          var bIdx = BZ.nbr[a][bi];
          var za = ZONE_Z[BZ.ids[a]] || 0, zb = ZONE_Z[BZ.ids[bIdx]] || 0;
          if (Math.abs(za - zb) > 40) {
            var d2 = DM.hypot(BZ.cent[a].x - BZ.cent[bIdx].x, BZ.cent[a].y - BZ.cent[bIdx].y);
            if (W[a][bIdx] > d2 + 1) dz3dFound = true;
          }
        }
      }
      if (!dz3dFound && BZ.ids.length >= 2 && BZ.nbr[0].length > 0) {
        var sa = 0, sb = BZ.nbr[0][0], idA = BZ.ids[sa];
        var oldW = W[sa][sb], oldZa = ZONE_Z[idA];
        ZONE_Z[idA] = (ZONE_Z[BZ.ids[sb]] || 0) + 120;
        bzPortalReset();
        var W2 = bzWalk();
        dz3dFound = W2[sa][sb] > oldW + 40;
        if (oldZa === undefined) delete ZONE_Z[idA]; else ZONE_Z[idA] = oldZa;
        bzPortalReset();
        W = bzWalk();
      }

      // 2) Ищем зону j с >=2 соседями (n1, n2), через оба из которых короче путь из k (W[k][n1] < W[k][j] && W[k][n2] < W[k][j])
      var pair = null;
      for (var j = 0; j < BZ.ids.length && !pair; j++) {
        if (BZ.nbr[j].length < 2) continue;
        for (var i1 = 0; i1 < BZ.nbr[j].length && !pair; i1++) {
          for (var i2 = i1 + 1; i2 < BZ.nbr[j].length && !pair; i2++) {
            var n1 = BZ.nbr[j][i1], n2 = BZ.nbr[j][i2];
            for (var ki = 0; ki < BZ.nbr[n1].length; ki++) {
              var k = BZ.nbr[n1][ki];
              if (k !== j && k !== n1 && k !== n2 && BZ.nbr[n2].indexOf(k) >= 0 && W[k][n1] < W[k][j] && W[k][n2] < W[k][j]) {
                pair = { j: j, n1: n1, n2: n2, k: k };
                break;
              }
            }
          }
        }
      }
      if (!pair) return { dz3dFound, pairFound: false };

      // Сохраняем и мокаем REACH/belief для чистой проверки nbrThreatInfo (belief[team][eid] — Float32Array)
      var R = REACH.CT;
      var savedR = R.slice();
      var savedBel = belief.CT;
      var savedMates = bots.filter(function(o){ return o.team === "CT" && o.alive; }).map(function(o){ return { b: o, x: o.x, y: o.y, z: o.z }; });
      // Уводим остальных тиммейтов из n1/n2 в j, чтобы не сработало mateThere/watchedNbr обнуление
      for (var mi = 0; mi < savedMates.length; mi++) {
        savedMates[mi].b.x = BZ.cent[pair.j].x;
        savedMates[mi].b.y = BZ.cent[pair.j].y;
        savedMates[mi].b.z = ZONE_Z[BZ.ids[pair.j]] || savedMates[mi].z;
      }
      var bk = 0.8;
      var belArr = new Float32Array(BZ.ids.length);
      belArr[pair.k] = bk;
      belief.CT = { T_TEST: belArr };
      for (var ri = 0; ri < R.length; ri++) R[ri] = tick - 10;

      var twoPortalInfo = nbrThreatInfo("CT", pair.j, -1, null);

      // Недостижимая цель: eta > emergeLeadSec => total === 0
      R[pair.j] = tick + Math.round((LOOK.emergeLeadSec + 3) * TICK_HZ);
      R[pair.n1] = tick + Math.round((LOOK.emergeLeadSec + 3) * TICK_HZ);
      R[pair.n2] = tick + Math.round((LOOK.emergeLeadSec + 3) * TICK_HZ);
      var unreachInfo = nbrThreatInfo("CT", pair.j, -1, null);

      // Прямой сосед k == n1 при reachNow: direct > 0
      R[pair.j] = tick - 10;
      R[pair.n1] = tick - 10;
      R[pair.n2] = tick - 10;
      belArr[pair.k] = 0;
      belArr[pair.n1] = 0.7;
      var directInfo = nbrThreatInfo("CT", pair.j, -1, null);

      // Проверяем отсутствие closeK=2.0 в lookCands при bel==0 && directNbr==0 && !fresh
      belArr[pair.n1] = 0;
      belArr[pair.k] = 0.6;
      var closeBot = savedMates[0].b;
      var origLD = LOOKDBG.on;
      LOOKDBG.on = true;
      var cands = lookCands(closeBot, portalWatched("CT"));
      var closeHasK2 = cands.some(function(c){
        return (c.j === pair.j || c.j === 1000 + pair.j) && !c.fresh && c.f && c.f.some(function(it){ return it[0] === "близко" && it[1] === LOOK.closeK; });
      });

      // Откат временных изменений
      for (var mj = 0; mj < savedMates.length; mj++) {
        savedMates[mj].b.x = savedMates[mj].x;
        savedMates[mj].b.y = savedMates[mj].y;
        savedMates[mj].b.z = savedMates[mj].z;
      }
      LOOKDBG.on = origLD;
      for (var rj = 0; rj < R.length; rj++) R[rj] = savedR[rj];
      belief.CT = savedBel;

      return {
        dz3dFound,
        pairFound: true,
        maxExpected: +(LOOK.nbrW * bk).toFixed(6),
        twoPortalTotal: +twoPortalInfo.total.toFixed(6),
        unreachTotal: unreachInfo.total,
        directVal: +directInfo.direct.toFixed(6),
        closeHasK2
      };
    })()`);
    assert.ok(res.dz3dFound, `${name}: bzWalk должен учитывать 3D-перепад dz > 40`);
    assert.ok(res.pairFound, `${name}: должна существовать топология (j, n1, n2 -> k)`);
    assert.ok(res.twoPortalTotal > 0 && res.twoPortalTotal <= res.maxExpected + 1e-6,
      `${name}: одна гипотеза k через два портала не должна считаться дважды (${res.twoPortalTotal} <= ${res.maxExpected})`);
    assert.equal(res.unreachTotal, 0, `${name}: при eta > emergeLeadSec nbrThreatInfo должен возвращать 0`);
    assert.ok(res.directVal > 0, `${name}: при прямом соседе n1 должна сохраняться прямая компонента (превентивный контроль)`);
    assert.equal(res.closeHasK2, false, `${name}: при bel===0 && directNbr===0 && !fresh не должно быть усиления 'близко' ×${2}`);
  }

  // Статическая проверка на отсутствие захардкоженных имён зон в коде (без комментариев)
  for (const rel of ["engine/bot/look.js", "engine/bot/look-threat.js"]) {
    const raw = fs.readFileSync(path.join(ROOT, rel), "utf8");
    const stripped = raw.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    const hit = stripped.match(/["'`](T Spawn|Side Alley|Top Mid|Palace|A Ramp|Cave|Donut)["'`]/i);
    assert.equal(hit, null, `${rel} содержит захардкоженное имя зоны: ${hit && hit[0]}`);
  }
});

test("Блок 7.4 (Уточнение 6): LOOK.claim распределяет разные угрозы и сохраняет совместный контроль при одной цели", () => {
  const res = evMirage(`(function(){
    freshMatch(100);
    for (var t = 0; t < 200; t++) stepTick();
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var b1 = ct[0], b2 = ct[1];
    // Подбираем две видимые точки из разных зон рядом с b1 (в радиусе <= 600 px между b1 и b2)
    b2.x = b1.x + 24; b2.y = b1.y; b2.z = b1.z;
    for (var i = 2; i < ct.length; i++) ct[i].alive = false;
    b1._sawEnemy = false; b2._sawEnemy = false;
    b1._lookLvl = 0; b2._lookLvl = 0;
    b1.post = null; b2.post = null;
    b1._lkZ = null; b2._lkZ = null;

    var candPts = [];
    for (var j = 0; j < BZ.ids.length && candPts.length < 2; j++) {
      var cp1 = lookResolvePt(b1, BZ.cent[j]);
      var cp2 = lookResolvePt(b2, BZ.cent[j]);
      if (cp1 && cp2 && !candPts.some(function(x){ return x.j === j; })) {
        candPts.push({ j: j, pt: BZ.cent[j] });
      }
    }
    if (candPts.length < 2) return { enoughZones: false };
    var z1 = candPts[0], z2 = candPts[1];
    var lpSt = _lpState();
    var rk = lpSt.rk;
    var mkC = function(zp, sc){
      return { j: zp.j, pt: { x: zp.pt.x, y: zp.pt.y, z: ZONE_Z[BZ.ids[zp.j]] || b1.z }, sc: sc, a: DM.atan2(zp.pt.y - b1.y, zp.pt.x - b1.x), f: [] };
    };

    // Сценарий А: оба видят Z1 (0.5) и Z2 (0.15 >= LOOK.claimMin) -> должны разделиться на z1 и z2
    lpSt.raw[b1.id] = { t: tick, rk: rk, raw: [mkC(z1, 0.50), mkC(z2, 0.15)] };
    lpSt.raw[b2.id] = { t: tick, rk: rk, raw: [mkC(z1, 0.45), mkC(z2, 0.15)] };
    lookPlan("CT");
    var splitPicks = [b1._lkPick && b1._lkPick.j, b2._lkPick && b2._lkPick.j];

    // Сценарий Б: при одной общей угрозе Z1 и отсутствии иных угроз (>= 0.04) оба держат z1 (совместный контроль)
    b1._lkZ = null; b2._lkZ = null;
    lpSt.raw[b1.id] = { t: tick, rk: rk, raw: [mkC(z1, 0.50), { j: "post" + b1.id, pt: { x: b1.x + 120, y: b1.y, z: b1.z }, sc: 0.004, a: 0, f: [] }] };
    lpSt.raw[b2.id] = { t: tick, rk: rk, raw: [mkC(z1, 0.45), { j: "post" + b2.id, pt: { x: b2.x + 120, y: b2.y, z: b2.z }, sc: 0.004, a: 0, f: [] }] };
    lookPlan("CT");
    var jointPicks = [b1._lkPick && b1._lkPick.j, b2._lkPick && b2._lkPick.j];

    return {
      enoughZones: true,
      z1: z1.j, z2: z2.j,
      splitDifferent: splitPicks[0] !== splitPicks[1] && splitPicks[0] != null && splitPicks[1] != null,
      splitPicks,
      jointBothOnZ1: jointPicks[0] === z1.j && jointPicks[1] === z1.j,
      jointPicks
    };
  })()`);
  assert.ok(res.enoughZones, "должны найтись >=2 видимые зоны для теста дележа");
  assert.ok(res.splitDifferent, `тиммейты должны разойтись на разные зоны z1=${res.z1} и z2=${res.z2}, получено: ${JSON.stringify(res.splitPicks)}`);
  assert.ok(res.jointBothOnZ1, `при отсутствии альтернатив оба должны держать общую угрозу z1=${res.z1}, получено: ${JSON.stringify(res.jointPicks)}`);
});

test("Блок 7.4.1 (Уточнение 2-3): freshThreatNear не пробивает стены/чужие зоны и не даёт closeK на пустой недостижимой зоне", () => {
  for (const [name, ev] of [["mirage", evMirage], ["ancient", evAncient]]) {
    const res = ev(`(function(){
      freshMatch(100);
      for (var t = 0; t < 200; t++) stepTick();
      var foe = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
      var mate = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
      // Находим пару несмежных зон (zA, zB), где центры ближе 380 px, но без LOS или разные зоны
      var pair = null;
      for (var a = 0; a < BZ.ids.length && !pair; a++) {
        var ca = BZ.cent[a]; if (!ca) continue;
        var za = ZONE_Z[BZ.ids[a]] != null ? ZONE_Z[BZ.ids[a]] : visFloorAt(ca.x, ca.y);
        for (var b = 0; b < BZ.ids.length && !pair; b++) {
          if (b === a || (BZ.nbr[a] && BZ.nbr[a].indexOf(b) >= 0)) continue;
          var cb = BZ.cent[b]; if (!cb) continue;
          var zb = ZONE_Z[BZ.ids[b]] != null ? ZONE_Z[BZ.ids[b]] : visFloorAt(cb.x, cb.y, za);
          if (typeof navSameFloorZ === "function" && za != null && zb != null && !navSameFloorZ(za, zb, FLOOR_TIER_Z)) continue;
          var d = DM.hypot(ca.x - cb.x, ca.y - cb.y);
          if (d < 380 && bzOf(cb.x, cb.y, true, zb) === b && !hasLOS(cb.x, cb.y, ca.x, ca.y, zb, za)) {
            pair = { a: a, b: b, ca: { x: ca.x, y: ca.y, z: za }, cb: { x: cb.x, y: cb.y, z: zb } };
          }
        }
      }
      if (!pair) return { pairFound: false };

      var BL = kvLast("CT");
      var savedFoe = BL[foe.id];
      BL[foe.id] = { x: pair.cb.x, y: pair.cb.y, z: pair.cb.z, tick: tick };
      var wallFresh = freshThreatNear("CT", pair.ca, pair.a);

      BL[foe.id] = { x: pair.ca.x, y: pair.ca.y, z: pair.ca.z, tick: tick };
      var sameZoneFresh = freshThreatNear("CT", pair.ca, pair.a);

      // Проверка closeK на пустой недостижимой зоне даже при видимом close-враге:
      // пусть враг свеж у смежной зоны c direct=0 и bel=0, reach=false
      var savedR = REACH.CT.slice(), savedBel = belief.CT;
      var belEmpty = new Float32Array(BZ.ids.length);
      belief.CT = {}; belief.CT[foe.id] = belEmpty;
      REACH.CT[pair.a] = tick + Math.round(0.4 * TICK_HZ);
      // Ставим свежий след рядом с центром a (внутри a), но bel=0 и reachNow=false
      var origX = mate.x, origY = mate.y, origZ = mate.z, origLD = LOOKDBG.on;
      mate.x = pair.ca.x + 80; mate.y = pair.ca.y; mate.z = pair.ca.z;
      LOOKDBG.on = true;
      var cands = lookCands(mate, portalWatched("CT"));
      var unreachHasCloseK = cands.some(function(c){
        return (c.j === pair.a || c.j === 1000 + pair.a) && c.f && c.f.some(function(it){ return it[0] === "близко"; });
      });

      mate.x = origX; mate.y = origY; mate.z = origZ; LOOKDBG.on = origLD;
      for (var ri = 0; ri < REACH.CT.length; ri++) REACH.CT[ri] = savedR[ri];
      belief.CT = savedBel;
      if (savedFoe) BL[foe.id] = savedFoe; else delete BL[foe.id];
      return { pairFound: true, wallFresh, sameZoneFresh, unreachHasCloseK };
    })()`);
    assert.ok(res.pairFound, `${name}: должна найтись пара близких несмежных зон без LOS`);
    assert.equal(res.wallFresh, false, `${name}: враг за стеной в несмежной зоне не должен давать freshThreatNear для зоны A`);
    assert.equal(res.sameZoneFresh, true, `${name}: враг в самой зоне A должен давать freshThreatNear`);
    assert.equal(res.unreachHasCloseK, false, `${name}: пустая недостижимая зона (bel=0, reachNow=false, direct=0) не должна получать closeK=2.0`);
  }
});

test("Блок 7.4.1 (Дальний перелив): farNbrMax ограничивает дальний перелив, прямая угроза сильнее при reachNow и !reachNow", () => {
  for (const [name, ev] of [["mirage", evMirage], ["ancient", evAncient]]) {
    const res = ev(`(function(){
      freshMatch(100);
      stepTick();
      var targetJ = -1;
      for (var j = 0; j < BZ.ids.length; j++) {
        if (BZ.nbr[j] && BZ.nbr[j].length >= 1) { targetJ = j; break; }
      }
      if (targetJ < 0) return { ok: false };
      var nnSet = new Set(BZ.nbr[targetJ]); nnSet.add(targetJ);
      var farZones = [];
      for (var k = 0; k < BZ.ids.length; k++) {
        if (!nnSet.has(k)) farZones.push(k);
        if (farZones.length >= 6) break;
      }
      var R = REACH.CT, savedR = R.slice(), savedBel = belief.CT;
      for (var r = 0; r < R.length; r++) R[r] = tick - 10;
      var savedMates = bots.filter(function(o){ return o.team === "CT" && o.alive; }).map(function(o){ return { b: o, x: o.x, y: o.y, z: o.z }; });
      for (var mi = 0; mi < savedMates.length; mi++) {
        savedMates[mi].b.x = BZ.cent[targetJ].x;
        savedMates[mi].b.y = BZ.cent[targetJ].y;
        savedMates[mi].b.z = ZONE_Z[BZ.ids[targetJ]] || savedMates[mi].z;
      }

      // 1) Сценарий 6 дальних зон с bel=1.0 каждой при пустом прямом соседе (reachNow = true)
      var bel = {};
      for (var fi = 0; fi < farZones.length; fi++) {
        var arr = new Float32Array(BZ.ids.length);
        arr[farZones[fi]] = 1.0;
        bel["T_FAR_" + fi] = arr;
      }
      belief.CT = bel;
      var farReachInfo = nbrThreatInfo("CT", targetJ, -1, null);

      // 2) Та же конфигурация при !reachNow (eta = 1.25c, u = 0.5)
      R[targetJ] = tick + Math.round(1.25 * TICK_HZ);
      var farUnreachInfo = nbrThreatInfo("CT", targetJ, -1, null);

      // 3) Один прямой сосед при !reachNow (eta = 1.25c) и при reachNow
      var directArr = new Float32Array(BZ.ids.length);
      directArr[BZ.nbr[targetJ][0]] = 1.0;
      belief.CT = { T_DIR: directArr };
      var dirUnreachInfo = nbrThreatInfo("CT", targetJ, -1, null);
      R[targetJ] = tick - 10;
      var dirReachInfo = nbrThreatInfo("CT", targetJ, -1, null);

      for (var mj = 0; mj < savedMates.length; mj++) {
        savedMates[mj].b.x = savedMates[mj].x;
        savedMates[mj].b.y = savedMates[mj].y;
        savedMates[mj].b.z = savedMates[mj].z;
      }
      for (var ri = 0; ri < R.length; ri++) R[ri] = savedR[ri];
      belief.CT = savedBel;

      return {
        ok: true,
        farCap: LOOK.farNbrMax,
        farReachTotal: +farReachInfo.total.toFixed(6),
        farReachFar: +farReachInfo.far.toFixed(6),
        farReachDirect: +farReachInfo.direct.toFixed(6),
        farUnreachTotal: +farUnreachInfo.total.toFixed(6),
        dirUnreachTotal: +dirUnreachInfo.total.toFixed(6),
        dirReachTotal: +dirReachInfo.total.toFixed(6),
        nbrW: LOOK.nbrW
      };
    })()`);
    assert.ok(res.ok, `${name}: должна найтись топология для теста дальнего перелива`);
    assert.equal(res.farReachDirect, 0, `${name}: прямой вклад должен быть 0 без врага у прямого соседа`);
    assert.ok(res.farReachTotal > 0 && res.farReachTotal <= res.farCap + 1e-6,
      `${name}: дальний перелив должен ограничиваться farNbrMax=${res.farCap}, получено ${res.farReachTotal}`);
    assert.ok(res.farUnreachTotal < res.farReachTotal * 0.20,
      `${name}: при !reachNow (eta=1.25с) дальний перелив должен сильно гаситься (${res.farUnreachTotal} vs ${res.farReachTotal})`);
    assert.ok(res.dirUnreachTotal > res.farUnreachTotal,
      `${name}: прямой сосед при !reachNow (${res.dirUnreachTotal}) должен превосходить дальний перелив (${res.farUnreachTotal})`);
    assert.ok(res.dirReachTotal >= res.nbrW * 0.99 || res.dirReachTotal > res.farCap,
      `${name}: прямой сосед при reachNow сохраняет полную силу (${res.dirReachTotal})`);
  }
});
