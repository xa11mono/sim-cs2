"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

require(path.join(ROOT, "tools/dmath/global.js"));
const G = require(path.join(ROOT, "engine/map/geometry3d.js"));
const { playerMotionTick, NADE_P } = require(path.join(ROOT, "engine/nades/flight.js"));

function withCore(mapName, fnStr) {
  const tmpJs = path.join(os.tmpdir(), `core_p2a_${mapName}_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", mapName, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      const res = EV(${JSON.stringify(fnStr)});
      process.stdout.write(String(res));
    `;
    const run = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, (run.stderr || "") + "\n" + (run.stdout || ""));
    return JSON.parse(run.stdout);
  } finally {
    fs.rmSync(tmpJs, { force: true });
  }
}

function makeBoxWorld(boxes) {
  const M = { X0: -4096, Y0: 4096, unit: 5, cell: 2, B: 4, mats: ["concrete"] };
  M.BN = Math.ceil(8192 / (M.unit * M.B));
  M.tri = new Float32Array(0);
  M.triFlag = new Uint8Array(0);
  M.triMat = new Uint8Array(0);
  M.triZ = new Float32Array(0);
  const hp = [], hoff = [0], hb = [];
  for (const [x0, y0, z0, x1, y1, z1] of boxes) {
    hp.push(1,0,0,x1, -1,0,0,-x0, 0,1,0,y1, 0,-1,0,-y0, 0,0,1,z1, 0,0,-1,-z0);
    hoff.push(hoff[hoff.length - 1] + 6);
    hb.push(x0, y0, z0, x1, y1, z1);
  }
  M.hullP = new Float32Array(hp);
  M.hullOff = new Uint32Array(hoff);
  M.hullBox = new Int16Array(hb.map(Math.round));
  M.hullFlag = new Uint8Array(boxes.length).fill(3);
  M.hullMat = new Uint8Array(boxes.length);
  M.bTri = [];
  M.bHull = [];
  for (let g = 0; g < M.BN * M.BN; g++) { M.bTri.push([]); M.bHull.push([]); }
  const BU = M.unit * M.B;
  boxes.forEach((b, h) => {
    const i0 = Math.max(0, Math.floor((b[0] - M.X0) / BU)), i1 = Math.min(M.BN - 1, Math.floor((b[3] - M.X0) / BU));
    const j0 = Math.max(0, Math.floor((M.Y0 - b[4]) / BU)), j1 = Math.min(M.BN - 1, Math.floor((M.Y0 - b[1]) / BU));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) M.bHull[j * M.BN + i].push(h);
  });
  return (a, b, r, surface) => G.m3NadeTrace(M, a, b, r, surface);
}

test("T2A.1 (DEF-E01): duckAir из приседа, потолок на step-up и перекрытые тела в playerBodyCollision", () => {
  // 1) duckAir из приседа на открытом полу vs под низким потолком (z=64)
  const trOpen = makeBoxWorld([[-500, -500, -20, 500, 500, 0]]);
  const crouchJumpOpen = playerMotionTick(
    { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true, crouch: true },
    { x: 0, y: 0, speed: 215, crouch: true, jump: true },
    trOpen, NADE_P
  );
  assert.equal(crouchJumpOpen.duckAir, true, "прыжок из приседа должен активировать duckAir на открытом пространстве");
  assert.ok(crouchJumpOpen.z > 18, `z после duckAir из приседа должен быть > 18, получено ${crouchJumpOpen.z}`);

  const trLowCeil = makeBoxWorld([[-500, -500, -20, 500, 500, 0], [-500, -500, 64, 500, 500, 90]]);
  const crouchJumpCeil = playerMotionTick(
    { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true, crouch: true },
    { x: 0, y: 0, speed: 215, crouch: true, jump: true },
    trLowCeil, NADE_P
  );
  assert.notEqual(crouchJumpCeil.duckAir, true, "под потолком 64u duckAir не должен поднимать капсулу в потолок");

  // 2) step-up потолок: ступенька 14u под потолком 76u (72 + 14 = 86 > 76) не должна поднимать стоящего игрока
  const trStepCeil = makeBoxWorld([
    [-500, -500, -20, 500, 500, 0],
    [20, -500, 0, 200, 500, 14],
    [-500, -500, 76, 500, 500, 100]
  ]);
  let stStep = { x: 2, y: 0, z: 0, vx: 215, vy: 0, vz: 0, onGround: true, crouch: false };
  for (let i = 0; i < 6; i++) {
    stStep = playerMotionTick(stStep, { x: 1, y: 0, speed: 215, crouch: false, jump: false }, trStepCeil, NADE_P);
  }
  assert.ok(stStep.z < 5, `step-up не должен вталкивать стоящего игрока под потолок 76u, z=${stStep.z}`);

  // 3) playerBodyCollision при уже перекрытых телах
  const body = [20, 0, 0, 72];
  const inward = playerMotionTick(
    { x: 0, y: 0, z: 0, vx: 200, vy: 0, vz: 0, onGround: true, crouch: false },
    { x: 1, y: 0, speed: 215, crouch: false, bodies: [body] },
    trOpen, NADE_P
  );
  assert.ok(inward.x <= 0.1, `движение вглубь перекрытого тела должно блокироваться, x=${inward.x}`);

  const outward = playerMotionTick(
    { x: 0, y: 0, z: 0, vx: -200, vy: 0, vz: 0, onGround: true, crouch: false },
    { x: -1, y: 0, speed: 215, crouch: false, bodies: [body] },
    trOpen, NADE_P
  );
  assert.ok(outward.x < -1, `движение наружу из перекрытия должно освобождать игрока, x=${outward.x}`);
});

test("T2A.2 (DEF-E02): калибровка подъёмов Mirage и Ancient, без дублей, без _pmotion-лага, без торможения и без бана от союзников", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const out = withCore(mapName, `(function(){
      freshMatch(1);
      if (!LADDERS) laddersBuild();
      var M3 = m3(), tr = nadeTraceFn();
      var probe = { walking: false, crouching: false, weapon: WEAPONS.AK };
      var up = LADDERS.filter(function(L){ return L.up; });
      var dupes = [];
      for (var i = 0; i < up.length; i++) {
        for (var j = i + 1; j < up.length; j++) {
          if (up[i].lo.area === up[j].lo.area && up[i].hi.area === up[j].hi.area &&
              DM.hypot(up[i].lo.x - up[j].lo.x, up[i].lo.y - up[j].lo.y) < 15 &&
              DM.hypot(up[i].hi.x - up[j].hi.x, up[i].hi.y - up[j].hi.y) < 15 &&
              Math.abs(up[i].hi.z - up[j].hi.z) < 20) {
            dupes.push(up[i].lo.area + ">" + up[i].hi.area);
          }
        }
      }
      var jumpFails = [];
      up.forEach(function(L){
        var gLo = m3Game(M3, L.lo.x, L.lo.y);
        var fLo = m3FloorNearNav(M3, L.lo.x, L.lo.y, L.lo.z);
        var st = { x: gLo[0], y: gLo[1], z: fLo, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false };
        if (L.mid) {
          var pair = planTwoLegJump(probe, st, L.mid, L.hi, M3, tr);
          if (!pair) jumpFails.push(L.lo.area + ">" + L.hi.area);
        } else {
          var l1 = planPhysicalJump(probe, st, L.hi, M3, tr);
          if (!l1) jumpFails.push(L.lo.area + ">" + L.hi.area);
        }
      });
      var hasEdge = function(ek){ return up.some(function(L){ return (L.lo.area + ">" + L.hi.area) === ek; }); };
      var graphHas = function(a, b){ return (zoneGraph[a] || []).some(function(e){ return e.to === b; }); };

      // 2) Завершение линейной лестницы очищает _pmotion
      var bLin = bots.find(function(b){ return b.team === "T"; });
      var lin = LADDERS.find(function(L){ return !L.up; });
      var pmotionCleared = true;
      if (lin) {
        movePlace(bLin, lin.lo.x, lin.lo.y, true);
        navSetZ(bLin, lin.lo.z);
        moveSetPhysicalMotion(bLin, { x: 1, y: 2, z: lin.lo.z, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false });
        var cT0 = tick - 10, cDur = 10, prevP = Math.max(0, Math.min(1, (tick - 1 - cT0) / cDur));
        navSetClimb(bLin, { t0: cT0, dur: cDur, from: { x: lin.lo.x, y: lin.lo.y, z: lin.lo.z }, to: { x: lin.hi.x, y: lin.hi.y, z: lin.hi.z, area: lin.hi.area }, jump: false });
        movePlace(bLin, lin.lo.x + (lin.hi.x - lin.lo.x)*prevP, lin.lo.y + (lin.hi.y - lin.lo.y)*prevP, true);
        navSetZ(bLin, lin.lo.z + (lin.hi.z - lin.lo.z)*prevP);
        ladderTick(bLin);
        pmotionCleared = bLin._pmotion === null;
      }

      // 3) moveSpeedTick не тормозит перед промежуточной точкой пути или другим этажом
      var bSpd = bots.find(function(b){ return b.team === "CT"; });
      while (roundState === "freeze") stepTick();
      bSpd.holding = false; bSpd.walking = false; bSpd._climb = null; bSpd.nadeTask = null;
      movePlace(bSpd, SITES.A.x, SITES.A.y, true);
      navSetZ(bSpd, SITES.A.z || 0);
      movePath(bSpd, [[bSpd.baseX + 20, bSpd.baseY, (bSpd.z || 0) + 90]], "test-roof", 0);
      moveSpeedTick(bSpd, SPEED, 90, 20);
      var noBrakeDiffFloor = !MOVE.brake;

      movePath(bSpd, [[bSpd.baseX + 120, bSpd.baseY, bSpd.z || 0], [bSpd.baseX + 40, bSpd.baseY, bSpd.z || 0]], "test-midseg", 0);
      moveSpeedTick(bSpd, SPEED, 90, 20);
      var noBrakeMidSeg = !MOVE.brake;

      var z0 = bSpd.z || 0;
      movePath(bSpd, [[bSpd.baseX + 30, bSpd.baseY, z0 + 12], [bSpd.baseX + 60, bSpd.baseY, z0 + 24]], "test-slope", 0);
      moveSpeedTick(bSpd, SPEED, 90, 20);
      var brakeGentleSlope = !!MOVE.brake;

      movePath(bSpd, [[bSpd.baseX + 30, bSpd.baseY, z0 + 28], [bSpd.baseX + 60, bSpd.baseY, z0 + 28]], "test-step", 0);
      moveSpeedTick(bSpd, SPEED, 90, 20);
      var noBrakeJumpStep = !MOVE.brake;

      // 4) Блокировка подъёма союзником даёт _climbWait без мгновенного бана _badClimbs
      var climbTest = up[0];
      var blockedByMateNoBan = true;
      if (climbTest) {
        var bJ = bots.find(function(b){ return b.team === "T"; });
        var mate = bots.find(function(b){ return b.team === "T" && b !== bJ; });
        movePlace(bJ, climbTest.lo.x, climbTest.lo.y, true);
        navSetZ(bJ, climbTest.lo.z);
        moveSetPhysicalMotion(bJ, null);
        navSetBadClimbs(bJ, null);
        var blkPt = climbTest.mid || climbTest.hi;
        movePlace(mate, blkPt.x, blkPt.y, true);
        navSetZ(mate, blkPt.z);
        var cObj = { t0: tick, dur: 30, from: { x: bJ.baseX, y: bJ.baseY, z: bJ.z }, to: climbTest.hi, mid: climbTest.mid || null, jump: true, a0: bJ.facing };
        navStartJumpLink(bJ, cObj, climbTest.lo);
        blockedByMateNoBan = !bJ._climb && !bJ._badClimbs && (bJ._climbWait || 0) > 0;
      }

      return JSON.stringify({
        upCount: up.length,
        dupes: dupes,
        jumpFails: jumpFails,
        has306: hasEdge("306>283"),
        has2070: hasEdge("2070>1940"),
        has2111: hasEdge("2111>1960"),
        has2485: hasEdge("2485>2484"),
        has2060: hasEdge("2060>1911"),
        graphHas2060: graphHas(2060, 1911),
        pmotionCleared: pmotionCleared,
        noBrakeDiffFloor: noBrakeDiffFloor,
        noBrakeMidSeg: noBrakeMidSeg,
        brakeGentleSlope: brakeGentleSlope,
        noBrakeJumpStep: noBrakeJumpStep,
        blockedByMateNoBan: blockedByMateNoBan
      });
    })()`);

    assert.equal(out.dupes.length, 0, `${mapName}: дубли подъёмов: ${out.dupes.join(",")}`);
    assert.deepEqual(out.jumpFails, [], `${mapName}: непроходимые подъёмы: ${out.jumpFails.join(",")}`);
    if (mapName === "mirage") {
      assert.equal(out.has306, true, "Mirage: подъём Mid Boxes 306>283 должен проходить");
      assert.equal(out.has2070, true, "Mirage: подъём Van->B Plat 2070>1940 должен проходить");
      assert.equal(out.has2111, true, "Mirage: подъём Van->B Plat 2111>1960 должен проходить");
      assert.equal(out.has2485, true, "Mirage: подъём CT->Ticket 2485>2484 должен проходить");
      assert.equal(out.has2060, false, "Mirage: фантомная стена 2060>1911 должна быть отсеяна");
      assert.equal(out.graphHas2060, false, "Mirage: связь 2060>1911 должна отсутствовать в zoneGraph");
    }
    assert.equal(out.pmotionCleared, true, `${mapName}: _pmotion должен сбрасываться после линейной лестницы`);
    assert.equal(out.noBrakeDiffFloor, true, `${mapName}: moveSpeedTick не должен тормозить при нахождении на другом этаже (T Roof)`);
    assert.equal(out.noBrakeMidSeg, true, `${mapName}: moveSpeedTick не должен тормозить на промежуточном сегменте пути`);
    assert.equal(out.brakeGentleSlope, true, `${mapName}: moveSpeedTick должен тормозить на коротком пологом склоне (remLen < BRAKE_RADIUS, шаг <= STEP_UP_Z)`);
    assert.equal(out.noBrakeJumpStep, true, `${mapName}: moveSpeedTick не должен тормозить перед ступенькой > STEP_UP_Z`);
    assert.equal(out.blockedByMateNoBan, true, `${mapName}: временная блокировка тиммейтом должна ждать (_climbWait), не вешая _badClimbs`);
  }
});

test("T2A.3 (DEF-E03): 3D-высота постов, отсутствие ложного atPost на другом этаже и честный гистерезис", () => {
  const out = withCore("mirage", `(function(){
    freshMatch(2);
    while (roundState === "freeze") stepTick();
    var spots = pickSpots("t2a_z_check", SITES.A, 2, { team: "CT", rMax: 180 });
    var allHaveZ = spots.length === 2 && spots.every(function(s){ return typeof s.z === "number" && isFinite(s.z); });

    var b = bots.find(function(x){ return x.team === "CT" && x.alive; });
    b.state = "patrol"; b.weapon = WEAPONS.AK;
    var pSpot = spots[0];
    setPost(b, { x: pSpot.x, y: pSpot.y, z: pSpot.z + 110 }, { x: SITES.B.x, y: SITES.B.y, z: SITES.B.z }, true, "lineup");
    movePlace(b, pSpot.x + 2, pSpot.y, true);
    navSetZ(b, pSpot.z);
    for (var i = 0; i < 95; i++) { tick++; updatePost(b); }
    var falseLineupAtPost = !!b.atPost;

    clearPost(b);
    setPost(b, { x: pSpot.x, y: pSpot.y, z: pSpot.z }, { x: SITES.B.x, y: SITES.B.y, z: SITES.B.z }, true, "hold");
    movePlace(b, b.post.x + 1, b.post.y, true);
    navSetZ(b, pSpot.z);
    tick++; updatePost(b);
    var arrivedSameFloor = !!b.atPost;

    movePlace(b, b.post.x + 48, b.post.y, true);
    tick++; updatePost(b);
    var droppedAt48 = !b.atPost;

    return JSON.stringify({ allHaveZ, falseLineupAtPost, arrivedSameFloor, droppedAt48 });
  })()`);
  assert.equal(out.allHaveZ, true, "pickSpots должен возвращать z у всех точек");
  assert.equal(out.falseLineupAtPost, false, "updatePost не должен ставить atPost при разнице этажей > FLOOR_TIER_Z даже через 95 тиков");
  assert.equal(out.arrivedSameFloor, true, "updatePost должен фиксировать прибытие на том же этаже");
  assert.equal(out.droppedAt48, true, "updatePost должен сбрасывать atPost при уходе > 40 px");

  const ancOut = withCore("ancient", `(function(){
    clockPause(true); paused = true;
    var shiftedMismatch = 0, badSamples = [];
    var origSet = setPostDo;
    setPostDo = function(b, pt, look, hold, tag, spreadIdx){
      var r = origSet.apply(this, arguments);
      if (r && r.ok && b.post && r.why === "поставлен" && b.post.z != null && b.post.tag !== "lineup") {
        var p = b.post;
        var na = navAt(p.x, p.y, p.z);
        if (na) {
          var fz = navFloorZ(na, p.x, p.y);
          if (Math.abs(p.z - fz) > 12) {
            shiftedMismatch++;
            if (badSamples.length < 5) badSamples.push({ tag: p.tag, pz: p.z, fz: fz });
          }
        }
      }
      return r;
    };
    freshMatch(1);
    for (var i = 0; i < 2500; i++) stepTick();
    return JSON.stringify({ shiftedMismatch: shiftedMismatch, badSamples: badSamples });
  })()`);
  assert.equal(ancOut.shiftedMismatch, 0, `Ancient setPostDo не должен оставлять посты с расхождением z > 12 u: ${JSON.stringify(ancOut.badSamples)}`);
});

test("T2A.4 (DEF-D12): spotCache в pickSpots не смешивает вызовы с разными hideFrom/see/rMax", () => {
  const out = withCore("mirage", `(function(){
    freshMatch(3);
    while (roundState === "freeze") stepTick();
    var p1 = pickSpots("t2a_same_key", SITES.A, 2, { team: "CT", rMax: 160, hideFrom: [GEO.A.ctEntry] });
    var p2 = pickSpots("t2a_same_key", SITES.A, 2, { team: "CT", rMax: 160, hideFrom: [GEO.A.tEntry] });
    var diff = p1.some(function(a, i){ return Math.hypot(a.x - p2[i].x, a.y - p2[i].y) > 4; });
    return JSON.stringify({ diff, p1, p2 });
  })()`);
  assert.equal(out.diff, true, "spotCache не должен возвращать кэш для других hideFrom/see при том же key");
});

test("T2A.5 (RISK-02 + DEF-E04): pathLenTo чувствителен к огню/walking, beliefBuild сбрасывает BZ.portal, bzOf 3D", () => {
  const out = withCore("mirage", `(function(){
    freshMatch(4);
    while (roundState === "freeze") stepTick();
    var t = bots.find(function(x){ return x.team === "T" && x.alive; });
    var pth = buildWaypointPath(t.baseX, t.baseY, t.z, SITES.A.x, SITES.A.y, SITES.A.z || 0, "T", botLane(t));
    var lenBefore = pathLenTo(t, SITES.A.x, SITES.A.y, SITES.A.z);
    var midWp = pth && pth.length > 2 ? pth[Math.floor(pth.length / 2)] : [SITES.A.x, SITES.A.y, SITES.A.z || 0];
    fires.push({ x: midWp[0], y: midWp[1], z: midWp[2], type: "molly", born: tick, until: tick + 400 });
    var lenWithFire = pathLenTo(t, SITES.A.x, SITES.A.y, SITES.A.z);
    fires.pop();

    bzPortals(); bzWalk();
    var hadPortal = !!BZ.portal && !!BZ_WALK;
    beliefBuild();
    var clearedPortal = BZ.portal === null && BZ_WALK === null;

    // 3D bzOf: зона20 (-168) и зона71 (-368) перекрываются в (878, 737)
    var iLow = bzOf(878, 737, true, -368);
    var iHigh = bzOf(878, 737, true, -168);
    var zLowId = iLow >= 0 ? BZ.ids[iLow] : null;
    var zHighId = iHigh >= 0 ? BZ.ids[iHigh] : null;

    var eta = routeEtaTable();
    var etaKeys = Object.keys(eta.T || {});
    var hasNoHardcodedAliases = typeof SP_ALIASES === "undefined";

    return JSON.stringify({ lenBefore, lenWithFire, hadPortal, clearedPortal, zLowId, zHighId, etaCount: etaKeys.length, hasNoHardcodedAliases });
  })()`);
  assert.ok(Math.abs(out.lenWithFire - out.lenBefore) > 1 || out.lenWithFire > out.lenBefore,
    `pathLenTo должен реагировать на появление огня в том же тике (до=${out.lenBefore}, с огнём=${out.lenWithFire})`);
  assert.equal(out.hadPortal, true, "bzPortals/bzWalk должны заполняться");
  assert.equal(out.clearedPortal, true, "beliefBuild должен сбрасывать BZ.portal и BZ_WALK");
  assert.notEqual(out.zLowId, out.zHighId, `bzOf(878,737,true,z) должен различать перекрывающиеся этажи: -368->${out.zLowId}, -168->${out.zHighId}`);
  assert.ok(out.etaCount > 10, "routeEtaTable должен заполнять зоны");
  assert.equal(out.hasNoHardcodedAliases, true, "SP_ALIASES Mirage не должен быть захардкожен в reach.js");
});

test("T2A.6 (RISK-06): дефуз и подбор C4 проверяют 3D-высоту (FLOOR_TIER_Z)", () => {
  const out = withCore("mirage", `(function(){
    freshMatch(5);
    while (roundState === "freeze") stepTick();
    var ct = bots.find(function(x){ return x.team === "CT" && x.alive; });
    var bz = visFloorAt(SITES.A.x, SITES.A.y);
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = bz;
    bomb.plantTick = tick - 10; bomb.explodeTick = tick + 40 * TICK_HZ; bomb.fakeDone = true;
    ct.state = "patrol"; ct.defusing = false; ct.fakeUntil = 0; ct.fakeHoldUntil = 0; ct.defuseCooldownUntil = 0;
    ct._sawEnemy = false; ct.crouching = false;

    // Ставим CT выше бомбы на > FLOOR_TIER_Z (в воздухе/на высоком ящике в прямой видимости по visMarch)
    movePlace(ct, bomb.x + 8, bomb.y, true);
    navSetZ(ct, bz + 58);
    bombTick();
    var defusedWrongFloor = !!ct.defusing;

    // Теперь ставим CT на тот же этаж
    navSetZ(ct, bz);
    bombTick();
    var defusedSameFloor = !!ct.defusing;

    // Проверка подбора dropped C4 с другого этажа (берём support-роли чтобы правило entry не мешало)
    var t = bots.find(function(x){ return x.team === "T" && x.alive && x.tRole === "support"; }) || bots.find(function(x){ return x.team === "T" && x.alive; });
    t.tRole = "support";
    bomb.state = "dropped"; bomb.carrier = null; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = bz;
    movePlace(t, bomb.x + 5, bomb.y, true);
    navSetZ(t, bz - 110);
    bombTick();
    var pickedWrongFloor = bomb.state === "carried";

    return JSON.stringify({ defusedWrongFloor, defusedSameFloor, pickedWrongFloor });
  })()`);
  assert.equal(out.defusedWrongFloor, false, "CT на другом этаже не должен начинать дефуз");
  assert.equal(out.defusedSameFloor, true, "CT на том же этаже должен начинать дефуз");
  assert.equal(out.pickedWrongFloor, false, "T на другом этаже не должен подбирать упавшую C4");
});
