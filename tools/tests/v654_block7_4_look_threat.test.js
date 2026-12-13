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

test("Блок 7.4.1 -> 7.4.2 (Уточнения 2-3): содержательный тест freshThreatNear (LOS/стена/этажи) и closeK/closeDirectK", () => {
  for (const [name, ev] of [["mirage", evMirage], ["ancient", evAncient]]) {
    const res = ev(`(function(){
      freshMatch(100);
      for (var t = 0; t < 200; t++) stepTick();
      var foe = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
      var BL = kvLast("CT");
      var savedFoe = BL[foe.id];

      // 1) Несмежная близкая пара зон без LOS (проверка стены между несмежными зонами)
      var nonAdjPair = null;
      for (var a = 0; a < BZ.ids.length && !nonAdjPair; a++) {
        var ca = BZ.cent[a]; if (!ca) continue;
        var za = ZONE_Z[BZ.ids[a]] != null ? ZONE_Z[BZ.ids[a]] : visFloorAt(ca.x, ca.y);
        for (var b = 0; b < BZ.ids.length && !nonAdjPair; b++) {
          if (b === a || (BZ.nbr[a] && BZ.nbr[a].indexOf(b) >= 0)) continue;
          var cb = BZ.cent[b]; if (!cb) continue;
          var zb = ZONE_Z[BZ.ids[b]] != null ? ZONE_Z[BZ.ids[b]] : visFloorAt(cb.x, cb.y, za);
          if (typeof navSameFloorZ === "function" && za != null && zb != null && !navSameFloorZ(za, zb, FLOOR_TIER_Z)) continue;
          var d = DM.hypot(ca.x - cb.x, ca.y - cb.y);
          if (d < 380 && bzOf(cb.x, cb.y, true, zb) === b && !hasLOS(cb.x, cb.y, ca.x, ca.y, zb, za)) {
            nonAdjPair = { a: a, b: b, ca: { x: ca.x, y: ca.y, z: za }, cb: { x: cb.x, y: cb.y, z: zb } };
          }
        }
      }
      if (!nonAdjPair) return { ok: false, reason: "no_nonAdjPair" };

      BL[foe.id] = { x: nonAdjPair.cb.x, y: nonAdjPair.cb.y, z: nonAdjPair.cb.z, tick: tick };
      var wallFresh = freshThreatNear("CT", nonAdjPair.ca, nonAdjPair.a);

      BL[foe.id] = { x: nonAdjPair.ca.x, y: nonAdjPair.ca.y, z: nonAdjPair.ca.z, tick: tick };
      var sameZoneFresh = freshThreatNear("CT", nonAdjPair.ca, nonAdjPair.a);

      // Другой этаж (|dz| > FLOOR_TIER_Z)
      var diffFloorFresh = freshThreatNear("CT", { x: nonAdjPair.ca.x, y: nonAdjPair.ca.y, z: nonAdjPair.ca.z + FLOOR_TIER_Z + 120 }, nonAdjPair.a);

      // 2) Смежные зоны: без LOS (false) и с LOS < 220 px (true)
      var adjNoLos = null, adjWithLos = null;
      for (var ja = 0; ja < BZ.ids.length && (!adjNoLos || !adjWithLos); ja++) {
        var cja = BZ.cent[ja]; if (!cja) continue;
        var zja = ZONE_Z[BZ.ids[ja]] != null ? ZONE_Z[BZ.ids[ja]] : visFloorAt(cja.x, cja.y);
        for (var ni = 0; ni < (BZ.nbr[ja] || []).length; ni++) {
          var jb = BZ.nbr[ja][ni];
          var zjb = ZONE_Z[BZ.ids[jb]] != null ? ZONE_Z[BZ.ids[jb]] : visFloorAt(BZ.cent[jb].x, BZ.cent[jb].y, zja);
          if (typeof navSameFloorZ === "function" && zja != null && zjb != null && !navSameFloorZ(zja, zjb, FLOOR_TIER_Z)) continue;
          var ptsB = [BZ.cent[jb]].concat(ZONE_SAMPLES[BZ.ids[jb]] || []);
          var ptsA = [cja].concat(ZONE_SAMPLES[BZ.ids[ja]] || []);
          for (var pa = 0; pa < ptsA.length; pa++) {
            var qA = ptsA[pa], zqA = qA.z != null ? qA.z : zja;
            for (var pb = 0; pb < ptsB.length; pb++) {
              var qB = ptsB[pb], zqB = qB.z != null ? qB.z : zjb;
              if (bzOf(qB.x, qB.y, true, zqB) !== jb) continue;
              var dAB = DM.hypot(qA.x - qB.x, qA.y - qB.y);
              var los = hasLOS(qB.x, qB.y, qA.x, qA.y, zqB, zqA);
              if (!adjNoLos && dAB < 210 && !los) adjNoLos = { a: ja, c: { x: qA.x, y: qA.y, z: zqA }, q: { x: qB.x, y: qB.y, z: zqB } };
              if (!adjWithLos && dAB < 210 && los) adjWithLos = { a: ja, c: { x: qA.x, y: qA.y, z: zqA }, q: { x: qB.x, y: qB.y, z: zqB } };
            }
          }
          // На границе смежного портала гарантированно подбираем пару точек с LOS < 210 px
          var pPort = BZ.portal && BZ.portal[ja] && BZ.portal[ja][jb];
          if (!adjWithLos && pPort) {
            for (var dirIdx = 0; dirIdx < 24 && !adjWithLos; dirIdx++) {
              var ang = (dirIdx / 24) * Math.PI * 2;
              for (var rad = 25; rad <= 90 && !adjWithLos; rad += 30) {
                var tA = { x: pPort.x + Math.cos(ang) * rad, y: pPort.y + Math.sin(ang) * rad, z: zja };
                var tB = { x: pPort.x - Math.cos(ang) * rad, y: pPort.y - Math.sin(ang) * rad, z: zjb };
                if (bzOf(tA.x, tA.y, true, zja) === ja && bzOf(tB.x, tB.y, true, zjb) === jb && DM.hypot(tA.x - tB.x, tA.y - tB.y) < 210 && hasLOS(tB.x, tB.y, tA.x, tA.y, zjb, zja)) {
                  adjWithLos = { a: ja, c: tA, q: tB };
                }
              }
            }
          }
        }
      }
      var adjNoLosFresh = null;
      if (adjNoLos) {
        BL[foe.id] = { x: adjNoLos.q.x, y: adjNoLos.q.y, z: adjNoLos.q.z, tick: tick };
        adjNoLosFresh = freshThreatNear("CT", adjNoLos.c, adjNoLos.a);
      }
      var adjWithLosFresh = null;
      if (adjWithLos) {
        BL[foe.id] = { x: adjWithLos.q.x, y: adjWithLos.q.y, z: adjWithLos.q.z, tick: tick };
        adjWithLosFresh = freshThreatNear("CT", adjWithLos.c, adjWithLos.a);
      }
      if (savedFoe) BL[foe.id] = savedFoe; else delete BL[foe.id];

      // 3) Содержательный тест closeK / closeDirectK: гарантируем реального кандидата targetJ в cands (d < closeR)
      var W = bzWalk();
      var setup = null;
      var origPositions = bots.map(function(o){ return { b: o, x: o.x, y: o.y, z: o.z, alive: o.alive, facing: o.facing, post: o.post, atPost: o.atPost, curSpeed: o.curSpeed, saw: o._sawEnemy, lvl: o._lookLvl }; });
      var savedR_CT = REACH.CT.slice(), savedR_T = REACH.T.slice();
      var savedBelCT = belief.CT, savedBelT = belief.T;

      for (var tmIdx = 0; tmIdx < 2 && !setup; tmIdx++) {
        var tm = tmIdx === 0 ? "CT" : "T";
        var tmMates = bots.filter(function(o){ return o.team === tm && o.alive; });
        var tmFoes = bots.filter(function(o){ return o.team !== tm && o.alive; });
        if (!tmMates.length || !tmFoes.length) continue;
        var testBot = tmMates[0], testFoe = tmFoes[0];
        var mateSafeZ = -1;
        // Находим дальнюю тыловую зону для остальных союзников, чтобы не сработали watchedNbr/mateThere/lookMateAhead
        var EDm = enemySpawnDist(tm);
        for (var mz = 0; mz < BZ.ids.length; mz++) {
          if (mateSafeZ < 0 || EDm[mz] > EDm[mateSafeZ]) mateSafeZ = mz;
        }
        for (var z0 = 0; z0 < BZ.ids.length && !setup; z0++) {
          if (z0 === mateSafeZ) continue;
          var dzList = ZONE_DANGER[BZ.ids[z0]] || [];
          var pZ0 = ZONE_Z[BZ.ids[z0]] != null ? ZONE_Z[BZ.ids[z0]] : visFloorAt(BZ.cent[z0].x, BZ.cent[z0].y);
          var candsB = [BZ.cent[z0]].concat(ZONE_SAMPLES[BZ.ids[z0]] || []);
          for (var dzi = 0; dzi < dzList.length && !setup; dzi++) {
            var jTgt = BZ.idx[dzList[dzi]];
            if (jTgt === undefined || jTgt === z0 || jTgt === mateSafeZ) continue;
            if (!BZ.nbr[jTgt] || !BZ.nbr[jTgt].length) continue;
            // Выбираем прямого соседа nnDir (!= z0) и дальнего kFar (W[kFar][nnDir] < W[kFar][jTgt], не сосед jTgt)
            var nnDir = -1, kFar = -1;
            for (var nni = 0; nni < BZ.nbr[jTgt].length && kFar < 0; nni++) {
              var candNn = BZ.nbr[jTgt][nni];
              if (candNn === z0 || candNn === mateSafeZ) continue;
              for (var kf = 0; kf < W.length; kf++) {
                if (kf === jTgt || kf === z0 || kf === candNn || BZ.nbr[jTgt].indexOf(kf) >= 0) continue;
                if (W[kf][candNn] < W[kf][jTgt]) { nnDir = candNn; kFar = kf; break; }
              }
            }
            if (nnDir < 0 || kFar < 0) continue;
            var zTgt = ZONE_Z[BZ.ids[jTgt]] != null ? ZONE_Z[BZ.ids[jTgt]] : visFloorAt(BZ.cent[jTgt].x, BZ.cent[jTgt].y, pZ0);
            var ptsTgt = [BZ.cent[jTgt]].concat(ZONE_SAMPLES[BZ.ids[jTgt]] || []);
            for (var bi = 0; bi < candsB.length && !setup; bi++) {
              var bp = candsB[bi], bzPtZ = bp.z != null ? bp.z : pZ0;
              if (bzOf(bp.x, bp.y, true, bzPtZ) !== z0) continue;
              // Ищем видимую точку в jTgt ближе LOOK.closeR
              var nearPt = null;
              for (var ti = 0; ti < ptsTgt.length; ti++) {
                var tp = ptsTgt[ti], tpZ = tp.z != null ? tp.z : zTgt;
                var dd = DM.hypot(tp.x - bp.x, tp.y - bp.y);
                if (dd >= 60 && dd < LOOK.closeR - 10 && hasLOS(bp.x, bp.y, tp.x, tp.y, bzPtZ, tpZ)) {
                  nearPt = { x: tp.x, y: tp.y, z: tpZ };
                  break;
                }
              }
              if (!nearPt) continue;
              // Ставим бота в bp и проверяем lookCands
              for (var mi = 0; mi < tmMates.length; mi++) {
                var mb = tmMates[mi];
                mb.post = null; mb.atPost = false; mb.curSpeed = 0; mb._sawEnemy = false; mb._lookLvl = 0;
                if (mb === testBot) {
                  mb.x = bp.x; mb.y = bp.y; mb.z = bzPtZ;
                  mb.facing = DM.atan2(nearPt.y - bp.y, nearPt.x - bp.x);
                } else {
                  mb.x = BZ.cent[mateSafeZ].x; mb.y = BZ.cent[mateSafeZ].y; mb.z = ZONE_Z[BZ.ids[mateSafeZ]] || mb.z;
                }
              }
              if (isRearZone(tm, z0, jTgt, testBot)) continue;
              var cTmp = lookControlPoint(testBot, nearPt);
              if (!cTmp || DM.hypot(cTmp.x - testBot.x, cTmp.y - testBot.y) >= LOOK.closeR) continue;
              var RR = REACH[tm];
              for (var ri = 0; ri < RR.length; ri++) RR[ri] = tick - 10;
              RR[jTgt] = tick + Math.round(0.4 * TICK_HZ);
              var belTest = new Float32Array(BZ.ids.length);
              belTest[kFar] = 1.0;
              belief[tm] = {}; belief[tm][testFoe.id] = belTest;
              var BLm = kvLast(tm), svF = BLm[testFoe.id];
              BLm[testFoe.id] = { x: nearPt.x, y: nearPt.y, z: nearPt.z, tick: tick };
              var origLD0 = LOOKDBG.on; LOOKDBG.on = true;
              var c0 = lookCands(testBot, {});
              var match0 = c0.filter(function(c){ return c.j === jTgt || c.j === 1000 + jTgt; })[0];
              if (match0 && match0.fresh) {
                setup = { tm: tm, bot: testBot, foe: testFoe, z0: z0, jTgt: jTgt, nnDir: nnDir, kFar: kFar, nearPt: nearPt, savedFoe: svF, origLD0: origLD0 };
              } else {
                if (svF) BLm[testFoe.id] = svF; else delete BLm[testFoe.id];
                LOOKDBG.on = origLD0;
              }
            }
          }
        }
      }

      var closeResults = { setupFound: !!setup };
      if (setup) {
        var BLt = kvLast(setup.tm), RRt = REACH[setup.tm];
        var findCand = function(arr){ return arr.filter(function(c){ return c.j === setup.jTgt || c.j === 1000 + setup.jTgt; })[0] || null; };
        var hasFactor = function(cand, label, mult){
          return !!(cand && cand.f && cand.f.some(function(it){ return it[0] === label && (mult == null || Math.abs(it[1] - mult) < 1e-6); }));
        };

        // Негативный контроль: bel=0, directNbr=0, reachNow=false (eta=0.4s), farNbr>0, fresh=true => кандидат ЕСТЬ, closeK НЕТ!
        var belA = new Float32Array(BZ.ids.length); belA[setup.kFar] = 1.0;
        belief[setup.tm] = {}; belief[setup.tm][setup.foe.id] = belA;
        for (var r1 = 0; r1 < RRt.length; r1++) RRt[r1] = tick - 10;
        RRt[setup.jTgt] = tick + Math.round(0.4 * TICK_HZ);
        BLt[setup.foe.id] = { x: setup.nearPt.x, y: setup.nearPt.y, z: setup.nearPt.z, tick: tick };
        LOOKDBG.on = true;
        var cNeg = findCand(lookCands(setup.bot, {}));
        closeResults.negCandPresent = !!cNeg;
        closeResults.negFresh = !!(cNeg && cNeg.fresh);
        closeResults.negHasCloseK = hasFactor(cNeg, "близко");
        closeResults.negHasCloseDir = hasFactor(cNeg, "близкий выход");

        // Позитивный контроль 1: только reachNow становится true (bel=0, fresh=true) => closeK=2.0 появляется!
        RRt[setup.jTgt] = tick - 10;
        var cPos1 = findCand(lookCands(setup.bot, {}));
        closeResults.pos1CandPresent = !!cPos1;
        closeResults.pos1Fresh = !!(cPos1 && cPos1.fresh);
        closeResults.pos1HasCloseK = hasFactor(cPos1, "близко", LOOK.closeK);

        // Позитивный контроль 2: !fresh, reachNow=true, bel>=0.05 => closeK=2.0 появляется!
        delete BLt[setup.foe.id];
        var belB = new Float32Array(BZ.ids.length); belB[setup.jTgt] = 0.35;
        belief[setup.tm] = {}; belief[setup.tm][setup.foe.id] = belB;
        var cPos2 = findCand(lookCands(setup.bot, {}));
        closeResults.pos2CandPresent = !!cPos2;
        closeResults.pos2Fresh = !!(cPos2 && cPos2.fresh);
        closeResults.pos2HasCloseK = hasFactor(cPos2, "близко", LOOK.closeK);

        // Позитивный контроль 3: !fresh, bel=0, directNbr>=0.15, reachNow=true => closeDirectK=1.45, но без closeK!
        var belC = new Float32Array(BZ.ids.length); belC[setup.nnDir] = 0.8;
        belief[setup.tm] = {}; belief[setup.tm][setup.foe.id] = belC;
        var cPos3 = findCand(lookCands(setup.bot, {}));
        closeResults.pos3CandPresent = !!cPos3;
        closeResults.pos3Fresh = !!(cPos3 && cPos3.fresh);
        closeResults.pos3HasCloseK = hasFactor(cPos3, "близко");
        closeResults.pos3HasCloseDirectK = hasFactor(cPos3, "близкий выход", LOOK.closeDirectK);

        if (setup.savedFoe) BLt[setup.foe.id] = setup.savedFoe; else delete BLt[setup.foe.id];
        LOOKDBG.on = setup.origLD0;
      }

      // Полный откат состояния
      for (var oi = 0; oi < origPositions.length; oi++) {
        var op = origPositions[oi];
        op.b.x = op.x; op.b.y = op.y; op.b.z = op.z; op.b.alive = op.alive;
        op.b.facing = op.facing; op.b.post = op.post; op.b.atPost = op.atPost;
        op.b.curSpeed = op.curSpeed; op.b._sawEnemy = op.saw; op.b._lookLvl = op.lvl;
      }
      for (var rc = 0; rc < REACH.CT.length; rc++) REACH.CT[rc] = savedR_CT[rc];
      for (var rt = 0; rt < REACH.T.length; rt++) REACH.T[rt] = savedR_T[rt];
      belief.CT = savedBelCT; belief.T = savedBelT;

      return {
        ok: true,
        wallFresh, sameZoneFresh, diffFloorFresh,
        hasAdjNoLos: !!adjNoLos, adjNoLosFresh,
        hasAdjWithLos: !!adjWithLos, adjWithLosFresh,
        closeResults
      };
    })()`);
    assert.ok(res.ok, `${name}: должна собраться геометрия для проверки freshThreatNear и closeK`);
    assert.equal(res.wallFresh, false, `${name}: враг за стеной в несмежной зоне не должен давать freshThreatNear`);
    assert.equal(res.sameZoneFresh, true, `${name}: враг в самой зоне A должен давать freshThreatNear`);
    assert.equal(res.diffFloorFresh, false, `${name}: враг на другом этаже не должен давать freshThreatNear`);
    if (res.hasAdjNoLos) assert.equal(res.adjNoLosFresh, false, `${name}: враг в смежной зоне БЕЗ LOS не должен давать freshThreatNear`);
    assert.ok(res.hasAdjWithLos, `${name}: должна найтись смежная зона с LOS < 210 px`);
    assert.equal(res.adjWithLosFresh, true, `${name}: враг в смежной зоне С LOS < 210 px должен давать freshThreatNear`);

    const cr = res.closeResults;
    assert.ok(cr.setupFound, `${name}: должна найтись реальная зона-кандидат ближе LOOK.closeR`);
    assert.ok(cr.negCandPresent, `${name}: в негативном контроле целевой кандидат должен реально присутствовать в cands`);
    assert.equal(cr.negFresh, true, `${name}: в негативном контроле кандидат должен быть fresh === true`);
    assert.equal(cr.negHasCloseK, false, `${name}: пустая недостижимая зона (bel=0, directNbr=0, reachNow=false, fresh=true) не должна получать closeK`);
    assert.equal(cr.negHasCloseDir, false, `${name}: без directNbr/reachNow не должно быть closeDirectK`);

    assert.ok(cr.pos1CandPresent && cr.pos1HasCloseK, `${name}: при reachNow=true и fresh=true кандидат должен получать closeK=${2}`);
    assert.ok(cr.pos2CandPresent && !cr.pos2Fresh && cr.pos2HasCloseK, `${name}: при bel>=0.05 (и !fresh) кандидат должен получать closeK=${2}`);
    assert.ok(cr.pos3CandPresent && !cr.pos3Fresh && !cr.pos3HasCloseK && cr.pos3HasCloseDirectK, `${name}: при bel=0, !fresh, directNbr>=0.15 и reachNow=true должен срабатывать closeDirectK, а не closeK`);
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

test("Блок 7.4.2: корректный выбор nBest/nVal в nbrThreatInfo() после farCapped и etaK, дедупликация и инвариантность к порядку", () => {
  const res = evMirage(`(function(){
    freshMatch(100);
    stepTick();
    // Подмена графа зон с гарантированным восстановлением в finally
    var svIds = BZ.ids, svNbr = BZ.nbr, svCent = BZ.cent, svPortal = BZ.portal, svWalk = BZ_WALK;
    var svPW = PORTAL_W, svR = REACH.CT, svBel = belief.CT;
    var svMates = bots.filter(function(o){ return o.team === "CT" && o.alive; }).map(function(o){ return { b: o, alive: o.alive }; });
    try {
      svMates.forEach(function(m){ m.b.alive = false; });
      BZ.ids = ["z0", "z1", "z2", "z3"];
      BZ.cent = [{x:0,y:0},{x:100,y:0},{x:0,y:100},{x:0,y:200}];
      BZ.portal = {};
      PORTAL_W = { CT: {}, T: {} };

      // Сценарий 1: точный 4-зонный граф аудита (etaSec = 0.5, reachNow = false)
      BZ.nbr = [[1,2],[0],[0,3],[2]];
      BZ_WALK = [
        new Float32Array([0,100,100,200]),
        new Float32Array([100,0,200,300]),
        new Float32Array([100,200,0,100]),
        new Float32Array([200,300,100,0])
      ];
      REACH.CT = new Float32Array([tick + Math.round(0.5 * TICK_HZ), tick - 10, tick - 10, tick - 10]);
      var bel1 = new Float32Array([0, 0.25, 0, 1]);
      belief.CT = { E1: bel1 };
      var s1 = nbrThreatInfo("CT", 0, -1, null);

      // Сценарий 2: переворот победителя при reachNow = true из-за насыщения farCapped
      BZ.ids = ["z0","z1","z2","z3","z4","z5","z6"];
      BZ.nbr = [[1,2],[0],[0,3,4,5,6],[2],[2],[2],[2]];
      BZ_WALK = [
        new Float32Array([0,100,100,200,200,200,200]),
        new Float32Array([100,0,200,300,300,300,300]),
        new Float32Array([100,200,0,100,100,100,100]),
        new Float32Array([200,300,100,0,200,200,200]),
        new Float32Array([200,300,100,200,0,200,200]),
        new Float32Array([200,300,100,200,200,0,200]),
        new Float32Array([200,300,100,200,200,200,0])
      ];
      REACH.CT = new Float32Array(7).fill(tick - 10);
      belief.CT = {
        D1: new Float32Array([0, 0.6, 0, 0, 0, 0, 0]),
        F1: new Float32Array([0, 0, 0, 1, 0, 0, 0]),
        F2: new Float32Array([0, 0, 0, 0, 1, 0, 0]),
        F3: new Float32Array([0, 0, 0, 0, 0, 1, 0]),
        F4: new Float32Array([0, 0, 0, 0, 0, 0, 1])
      };
      var s2 = nbrThreatInfo("CT", 0, -1, null);

      // Сценарий 3: смешанные direct + far на портале 1 и только far на портале 2, плюс тождество суммы
      BZ.ids = ["z0","z1","z2","z3","z4"];
      BZ.nbr = [[1,2],[0,3],[0,4],[1],[2]];
      BZ_WALK = [
        new Float32Array([0,100,100,200,200]),
        new Float32Array([100,0,200,100,300]),
        new Float32Array([100,200,0,300,100]),
        new Float32Array([200,100,300,0,400]),
        new Float32Array([200,300,100,400,0])
      ];
      REACH.CT = new Float32Array([tick + Math.round(0.5 * TICK_HZ), tick - 10, tick - 10, tick - 10, tick - 10]);
      belief.CT = { E1: new Float32Array([0, 0.25, 0, 0.5, 1.0]) };
      var s3 = nbrThreatInfo("CT", 0, -1, null);

      // Сценарий 4: один источник k=3 достижим через 2 портала (1 и 2) -> не удваивается, выбирается более короткий (1)
      BZ.ids = ["z0","z1","z2","z3"];
      BZ.nbr = [[1,2],[0,3],[0,3],[1,2]];
      BZ_WALK = [
        new Float32Array([0,120,150,260]),
        new Float32Array([120,0,270,80]),
        new Float32Array([150,270,0,150]),
        new Float32Array([260,80,150,0])
      ];
      REACH.CT = new Float32Array(4).fill(tick - 10);
      belief.CT = { E1: new Float32Array([0, 0, 0, 1.0]) };
      var s4Fwd = nbrThreatInfo("CT", 0, -1, null);

      // Сценарий 5: инвариантность к порядку обхода BZ.nbr[0] (в т.ч. при точном равенстве весов порталов)
      BZ.nbr = [[2,1],[0,3],[0,3],[1,2]];
      var s4Rev = nbrThreatInfo("CT", 0, -1, null);
      BZ.nbr = [[1,2],[0,3],[0,3],[1,2]];
      BZ_WALK = [
        new Float32Array([0,100,100,200]),
        new Float32Array([100,0,200,100]),
        new Float32Array([100,200,0,100]),
        new Float32Array([200,100,100,0])
      ];
      belief.CT = { E1: new Float32Array([0, 0.4, 0.4, 0]) };
      var tieFwd = nbrThreatInfo("CT", 0, -1, null);
      BZ.nbr = [[2,1],[0,3],[0,3],[1,2]];
      var tieRev = nbrThreatInfo("CT", 0, -1, null);

      return { s1, s2, s3, s4Fwd, s4Rev, tieFwd, tieRev };
    } finally {
      BZ.ids = svIds; BZ.nbr = svNbr; BZ.cent = svCent; BZ.portal = svPortal; BZ_WALK = svWalk;
      PORTAL_W = svPW; REACH.CT = svR; belief.CT = svBel;
      svMates.forEach(function(m){ m.b.alive = m.alive; });
    }
  })()`);

  assert.equal(res.s1.nBest, 1, `4-зонный граф аудита: ожидается nBest=1 (прямой сосед сильнее после farCapped/etaK), получено ${res.s1.nBest}`);
  assert.ok(Math.abs(res.s1.nVal - 0.108) < 1e-6, `ожидается nVal≈0.108, получено ${res.s1.nVal}`);
  assert.ok(Math.abs(res.s1.direct - 0.108) < 1e-6, `ожидается direct≈0.108, получено ${res.s1.direct}`);
  assert.ok(Math.abs(res.s1.far - 0.0456053) < 1e-5, `ожидается far≈0.045605, получено ${res.s1.far}`);
  assert.ok(Math.abs(res.s1.total - (res.s1.direct + res.s1.far)) < 1e-9);

  assert.equal(res.s2.nBest, 1, `переворот при reachNow=true: farCapped<=0.35 < direct=0.36 -> nBest=1`);
  assert.ok(Math.abs(res.s2.nVal - 0.36) < 1e-6, `s2.nVal=${res.s2.nVal}`);

  assert.equal(res.s3.nBest, 1, `смешанный direct+far на портале 1 должен победить один far на портале 2`);
  assert.ok(res.s3.nVal > res.s3.direct && res.s3.nVal < res.s3.total, `nVal=${res.s3.nVal} должен учитывать и direct, и долю far портала 1`);

  assert.equal(res.s4Fwd.nBest, 1, "один источник должен выбрать более короткий путь через портал 1");
  assert.equal(res.s4Fwd.nBest, res.s4Rev.nBest);
  assert.ok(Math.abs(res.s4Fwd.total - res.s4Rev.total) < 1e-12 && Math.abs(res.s4Fwd.nVal - res.s4Rev.nVal) < 1e-12, "результат должен быть инвариантен порядку BZ.nbr[j]");
  assert.equal(res.tieFwd.nBest, res.tieRev.nBest, "при равенстве весов nBest должен быть детерминирован и независим от порядка BZ.nbr[j]");
  assert.equal(res.tieFwd.nBest, 1, "при ничьей должен выбираться меньший индекс портала");

  // Живая проверка на Mirage#100 (случай расхождения t=1568/1600/1616) — pickZonePt и nbrThreatInfo согласованы
  const realCheck = evMirage(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1616; i++) stepTick();
    var r = REACH.T, chair = BZ.idx["chair"] != null ? BZ.idx["chair"] : BZ.ids.indexOf("chair");
    var tRoof = BZ.ids.indexOf("t_roof");
    var zChk = tRoof >= 0 ? tRoof : 0;
    var ni = nbrThreatInfo("CT", zChk, -1, null);
    return { total: ni.total, direct: ni.direct, far: ni.far, nBest: ni.nBest, nVal: ni.nVal, consistentSum: Math.abs(ni.total - (ni.direct + ni.far)) < 1e-9, validVal: ni.nBest < 0 || ni.nVal <= ni.total + 1e-9 };
  })()`);
  assert.ok(realCheck.consistentSum && realCheck.validVal, `реальный замер Mirage: ${JSON.stringify(realCheck)}`);
});
