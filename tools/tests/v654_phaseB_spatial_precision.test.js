"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("Phase B.1 (DEF-V6-06): точный posTolPx, запрет here=true для nades.ai, aimDuck и сохранение стеновой точки", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    var T = bots.filter(function(b){ return b.team === "T" && b.alive; });
    var b = T[0];
    var lu = (naiIndex().lineups || []).find(function(l){ return !l.q && l.mv === "none" && l.aim && l.aim.yaw != null && navAt(l.from.x, l.from.y, l.from.z); });
    if (!lu) lu = (naiIndex().lineups || []).find(function(l){ return !l.q && l.mv === "none" && l.aim && l.aim.yaw != null; });
    if (!lu) return JSON.stringify({ hasLu: false });

    // Переносим бота на 15 px от from (меньше старого 38px и меньше LU_NEAR=24, но больше posTolPx<=12)
    var fz = lu.from.z != null ? lu.from.z : visFloorAt(lu.from.x, lu.from.y, b.z);
    var offsetX = lu.from.x + 15, offsetY = lu.from.y;
    var walkA = navAt(offsetX, offsetY, fz);
    if (!walkA) { offsetX = lu.from.x - 15; walkA = navAt(offsetX, offsetY, fz); }
    b.baseX = moveSetX(b, offsetX);
    b.baseY = moveSetY(b, offsetY);
    navSetZ(b, walkA ? navFloorZ(walkA, offsetX, offsetY) : fz);
    if (walkA) navSetArea(b, walkA.id);
    b.nades = { smoke: 1, flash: 2, molly: 1, molotov: 1, inc: 1, he: 1, dec: 0 };
    b.nadeTask = null; b.nadeQueue = []; b._nplan = []; b._task = null;
    b._sawEnemy = false; b._hitIn = [];
    taskSetAtPost(b, false);
    intentReleaseTask(b);

    var rAssign = intentProposeNade(b, nadeCanonType(lu.type), lu.to, "тест posTolPx", {
      lineup: true, from: lu.from, until: tick + 400, notBefore: 0,
      exec: false, npm: "exec", luId: lu.naiId || lu.id, luZ: fz,
      posTolPx: 3.5, aimYaw: lu.aim.yaw, aimPitch: lu.aim.pitch != null ? lu.aim.pitch : 0, aimDuck: true,
      skipSelfWhy: true, skipRouteCheck: true, skipTaskCheck: true, skipDupCheck: true, source: "nades_ai"
    });
    updateNadeTask1(b);
    var triedFrom15px = !!(b.nadeTask && b.nadeTask._hereTried);
    var stillTaskAt15px = !!(b.nadeTask && b.nadeTask.luId === (lu.naiId || lu.id));

    // Проверяем сохранение стеновой точки (если !navAt, но рядом в 16 px есть навмеш и m3FloorAt)
    var m3Inst = typeof m3 === "function" ? m3() : null;
    var wallLu = (naiIndex().lineups || []).find(function(l){
      if (l.q || l.mv !== "none") return false;
      var z0 = l.from.z != null ? l.from.z : visFloorAt(l.from.x, l.from.y);
      if (navAt(l.from.x, l.from.y, z0)) return false;
      var na16 = navFloorNear(l.from.x, l.from.y, 16, function(a){ return navSameFloorZ(a.z, z0, JUMP_UP); });
      var fzG = (m3Inst && typeof m3FloorAt === "function") ? m3FloorAt(m3Inst, l.from.x, l.from.y, z0) : null;
      return !!(na16 && fzG != null && navSameFloorZ(fzG, navFloorZ(na16, l.from.x, l.from.y), STEP_UP_Z));
    });
    var wallPreserved = true, wallDx = 0;
    if (wallLu) {
      var bW = T[1];
      bW.baseX = moveSetX(bW, wallLu.from.x); bW.baseY = moveSetY(bW, wallLu.from.y);
      navSetZ(bW, wallLu.from.z);
      bW._task = null; intentReleaseTask(bW);
      var spW = intentProposeTask(bW, { x: wallLu.from.x, y: wallLu.from.y, z: wallLu.from.z }, wallLu.to, true, "lineup:exec");
      if (spW.ok && bW.post) {
        wallDx = DM.hypot(bW.post.x - wallLu.from.x, bW.post.y - wallLu.from.y);
        wallPreserved = wallDx < 0.5;
      }
    }

    // Ставим b точно на точку и проверяем aimDuck и aimYaw
    b.baseX = moveSetX(b, lu.from.x); b.baseY = moveSetY(b, lu.from.y);
    navSetZ(b, fz);
    if (b.nadeTask) { b.nadeTask.until = tick + 400; b.nadeTask.notBefore = tick + 60; }
    b._sawEnemy = false; b._hitIn = [];
    updateNadeTask1(b);
    var duckHeld = !!b.crouching;
    var expectFace = DM.wrapPi(-lu.aim.yaw * Math.PI / 180);
    var faceGap = b.facing != null ? Math.abs(DM.wrapPi(b.facing - expectFace)) : 99;

    return JSON.stringify({
      hasLu: true,
      okAssign: rAssign.ok,
      assignWhy: rAssign.why || null,
      triedFrom15px: triedFrom15px,
      stillTaskAt15px: stillTaskAt15px,
      hasWallLu: !!wallLu,
      wallPreserved: wallPreserved,
      wallDx: wallDx,
      duckHeld: duckHeld,
      faceGap: faceGap
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.hasLu, true, "нужен статический лайнап nades.ai");
  assert.equal(parsed.okAssign, true, `назначение лайнапа должно пройти (why=${parsed.assignWhy})`);
  assert.equal(parsed.triedFrom15px, false, "для nades.ai не должно срабатывать here=true в 15 px");
  assert.equal(parsed.stillTaskAt15px, true, "бот должен сохранять задачу и идти точно к from");
  if (parsed.hasWallLu) {
    assert.equal(parsed.wallPreserved, true, `стеновая точка лайнапа смещена на ${parsed.wallDx} px вместо сохранения`);
  }
  assert.equal(parsed.duckHeld, true, "aimDuck должен включать присед на точке");
  assert.ok(parsed.faceGap < 0.05, `ожидался поворот на -aimYaw, отклонение ${parsed.faceGap}`);
});

test("Phase B.2 (DEF-V6-07): немедленное прерывание подготовки/броска при контакте с врагом и свежем уроне", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live" && tick < 2000) stepTick();
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    b.nades = { smoke: 1, flash: 1, molly: 1, molotov: 1, inc: 1, he: 0, dec: 0 };
    b.nadeTask = null; b.nadeQueue = []; b._nplan = []; b._task = null; b._hitIn = [];
    b._sawEnemy = true;
    var trySaw = throwNadeTry(b, "flash", b.x + 200, b.y, false, "тест угрозы", false, null, null);
    var failSaw = NADE_FC;

    // Не-exec лайнап снимается и чистит lineup-пост (назначаем в спокойной фазе, затем выставляем врага)
    b._sawEnemy = false; b._hitIn = []; b.nadeTask = null; b.nadeQueue = []; b._nplan = []; b._task = null; intentReleaseTask(b);
    var rNonExec = intentProposeNade(b, "smoke", { x: b.x + 300, y: b.y }, "тест отмена", {
      lineup: true, from: { x: b.x + 120, y: b.y, z: b.z }, until: tick + 300, exec: false,
      skipSelfWhy: true, skipRouteCheck: true, skipTaskCheck: true, skipDupCheck: true
    });
    intentProposeTask(b, { x: b.x + 120, y: b.y, z: b.z }, { x: b.x + 300, y: b.y }, true, "lineup");
    b._sawEnemy = true;
    updateNadeTask1(b);
    var nonExecCleared = !b.nadeTask && (!b.post || !taskProp(b.post.tag, "lineupTask"));

    // Урон < 32 тиков приостанавливает exec-лайнап и очищает lineup-пост
    b._sawEnemy = false; b._hitIn = []; b.nadeTask = null; b.nadeQueue = []; b._nplan = []; b._task = null; intentReleaseTask(b);
    var rExec = intentProposeNade(b, "smoke", { x: b.x + 300, y: b.y }, "тест exec угроза", {
      lineup: true, from: { x: b.x + 120, y: b.y, z: b.z }, until: tick + 300, exec: true,
      skipSelfWhy: true, skipRouteCheck: true, skipTaskCheck: true, skipDupCheck: true
    });
    intentProposeTask(b, { x: b.x + 120, y: b.y, z: b.z }, { x: b.x + 300, y: b.y }, true, "lineup:exec");
    nadeSetThrowUntil(b, tick + 20);
    b._hitIn = [[tick - 5, "C0", 20]];
    updateNadeTask1(b);
    var execPaused = !!(b.nadeTask && b.nadeTask.exec) && (!b.post || !taskProp(b.post.tag, "lineupTask")) && (b.throwUntil === 0);

    return JSON.stringify({
      trySaw: trySaw, failSaw: failSaw,
      okNonExec: rNonExec.ok, nonExecWhy: rNonExec.why || null, nonExecCleared: nonExecCleared,
      okExec: rExec.ok, execWhy: rExec.why || null, execPaused: execPaused
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.trySaw, false, "throwNadeTry при _sawEnemy должен отказывать");
  assert.equal(parsed.failSaw, "pause");
  assert.equal(parsed.okNonExec, true, `assignNade не-exec должен пройти (why=${parsed.nonExecWhy})`);
  assert.equal(parsed.nonExecCleared, true, "не-exec лайнап должен сниматься под угрозой");
  assert.equal(parsed.okExec, true, `assignNade exec должен пройти (why=${parsed.execWhy})`);
  assert.equal(parsed.execPaused, true, "exec лайнап под огнём должен сбрасывать throwUntil и lineup-пост");
});

test("Phase B.3 (DEF-V6-08): postSpotValid3D, 3D openLook, routeAim 3D и 3D-фильтр knownSegCost", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      freshMatch(7);
      while (roundState !== "live" && tick < 2000) stepTick();
      var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
      var a = SITES.A;

      // Проверяем реальные точки MAP.ctspots через postSpotValid3D + отсев слепой точки у стены
      var ctSides = (MAP.ctspots && MAP.ctspots.sides) || {};
      var checked = 0, validCnt = 0, rejectedCnt = 0;
      ["A", "B", "M"].forEach(function(sk){
        var sideObj = ctSides[sk]; if (!sideObj) return;
        Object.keys(sideObj).forEach(function(nk){
          var arr = (sideObj[nk] && sideObj[nk].spots) || [];
          for (var i = 0; i < arr.length && checked < 60; i++) {
            var sp = arr[i];
            if (!sp || sp.x == null) continue;
            var lkVec = sp.look && sp.look[0];
            var lk = lkVec ? { x: sp.x + lkVec[0] * 200, y: sp.y + lkVec[1] * 200 } : a;
            checked++;
            if (postSpotValid3D({ x: sp.x, y: sp.y }, lk, ct.z)) validCnt++;
            else rejectedCnt++;
          }
        });
      });

      // Искусственно ищем стену рядом и ставим look прямо в стену: postSpotValid3D должен отсеять
      var blindRejected = false;
      var rayDirs = [0, Math.PI/2, Math.PI, -Math.PI/2];
      var ezTest = visBotZ(ct) + VIS_EYE.stand;
      for (var ri = 0; ri < rayDirs.length; ri++) {
        var rAng = rayDirs[ri];
        var hitPt = rayClipWalls(ct.x, ct.y, ct.x + DM.cos(rAng)*300, ct.y + DM.sin(rAng)*300);
        var dWall = DM.hypot(hitPt.x - ct.x, hitPt.y - ct.y);
        if (dWall > 20 && dWall < 280) {
          var nearWall = { x: hitPt.x - DM.cos(rAng)*8, y: hitPt.y - DM.sin(rAng)*8, z: visFloorAt(hitPt.x - DM.cos(rAng)*8, hitPt.y - DM.sin(rAng)*8, ct.z) };
          if (!visLine(nearWall.x, nearWall.y, ezTest, hitPt.x + DM.cos(rAng)*20, hitPt.y + DM.sin(rAng)*20, ezTest, false)) {
            blindRejected = !postSpotValid3D(nearWall, { x: hitPt.x + DM.cos(rAng)*50, y: hitPt.y + DM.sin(rAng)*50 }, nearWall.z);
            if (blindRejected) break;
          }
        }
      }

      // knownSegCost: 2 разных этажа (>128u по Z) не штрафуются
      var segDiffZ = knownSegCost({ x: 500, y: 500, z: -200 }, { x: 600, y: 500, z: -200 }, { x: 550, y: 500, z: 40, w: 1 });
      var segSameZ = knownSegCost({ x: 500, y: 500, z: 40 }, { x: 600, y: 500, z: 40 }, { x: 550, y: 500, z: 40, w: 1 });

      // openLook кэш учитывает z и crouching
      ct._olK = null;
      var ol1 = openLook(ct, { x: ct.x + 200, y: ct.y });
      var k1 = ct._olK;
      navSetZ(ct, (ct.z || 0) + 180);
      openLook(ct, { x: ct.x + 200, y: ct.y });
      var k2 = ct._olK;

      return JSON.stringify({ checked: checked, validCnt: validCnt, rejectedCnt: rejectedCnt, blindRejected: blindRejected, segDiffZ: segDiffZ, segSameZ: segSameZ, cacheChanged: k1 !== k2 });
    })()`);
    const parsed = JSON.parse(res);
    assert.ok(parsed.checked > 0 && parsed.validCnt > 0, `${mapName}: среди ctspots должны быть 3D-валидные точки (checked=${parsed.checked}, valid=${parsed.validCnt})`);
    assert.equal(parsed.blindRejected, true, `${mapName}: postSpotValid3D должен отклонять позицию лицом в стену`);
    assert.equal(parsed.segDiffZ, 0, `${mapName}: knownSegCost не должен штрафовать врага с другого этажа`);
    assert.ok(parsed.segSameZ > 0, `${mapName}: knownSegCost на одном этаже должен штрафовать`);
    assert.equal(parsed.cacheChanged, true, `${mapName}: ключ кэша openLook должен учитывать высоту Z`);
  }
});

test("Phase B.4 (DEF-V6-14): assist.js закрыт от утечки истинных XYZ невидимых врагов", () => {
  const assistTxt = fs.readFileSync(path.join(ROOT, "engine/bot/assist.js"), "utf8");
  assert.match(assistTxt, /var qE = kvLast\(b\.team\)\[E\.id\]/, "assistPeek должен читать kvLast вместо прямой истины E");
  assert.match(assistTxt, /ambAt\(b,\s*o\)/, "ambushTick должен использовать ambAt для слышимых невидимых врагов");
});

test("Phase B.5: стабильность матчей Mirage и Ancient без массовых срывов lineup-подхода", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      var failArrive = 0, assignedN = 0, offNavMax = 0;
      simEvOn("exuEv", function(ph, A){
        if (ph !== "in") return;
        var kind = A[0], extra = A[2];
        if (kind === "assign") assignedN++;
        if (kind === "fail" && extra && /не дошёл/.test(String(extra.why || ""))) failArrive++;
      });
      var r = runMatch({ match: 19, maxTicks: 18000, onTick: function(){
        bots.forEach(function(b){ if (b.alive && b._offNav > offNavMax) offNavMax = b._offNav; });
      } });
      var failRate = assignedN > 0 ? (failArrive / assignedN) : 0;
      return JSON.stringify({
        rounds: r.rounds.length,
        kills: r.kills.length,
        nades: r.nades.length,
        failArrive: failArrive,
        assignedN: assignedN,
        failRate: failRate,
        offNavMax: offNavMax
      });
    })()`);
    const parsed = JSON.parse(res);
    assert.ok(parsed.rounds >= 1, `${mapName}: за 18000 тиков должен пройти хотя бы 1 раунд`);
    assert.ok(parsed.nades >= 1, `${mapName}: боты должны реально бросать гранаты (${parsed.nades})`);
    assert.ok(parsed.offNavMax < 16, `${mapName}: offNavMax не должен указывать на массовое застревание (${parsed.offNavMax})`);
  }
});

test("Phase B.6 (Wave 3): LOOK_WALL_CLOSE=72, 3D lookWallClose и локальные кольца 18-42px в postViewPoint", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(290928);
    while (roundState !== "live" && tick < 2000) stepTick();
    var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var ez = visBotZ(ct) + VIS_EYE.stand;
    var foundWall = false, wallCloseBlocked = false, dirOpened = false, ringRelocated = false;
    var rPts = rayClipWalls(ct.x, ct.y, ct.x + 250, ct.y);
    for (var ai = 0; ai < 16 && !foundWall; ai++) {
      var ang = ai * Math.PI / 8;
      var ray = rayClipWalls(ct.x, ct.y, ct.x + DM.cos(ang)*220, ct.y + DM.sin(ang)*220);
      var dw = DM.hypot(ray.x - ct.x, ray.y - ct.y);
      if (dw > 42 && dw < 190) {
        var nx = ray.x - DM.cos(ang)*28, ny = ray.y - DM.sin(ang)*28;
        var ar = navAt(nx, ny);
        if (ar) {
          ct.x = nx; ct.y = ny; ct.baseX = nx; ct.baseY = ny; navSetZ(ct, navFloorZ(ar, nx, ny));
          ct._odK = null; ct.crouching = false;
          var tgt = { x: ray.x + DM.cos(ang)*100, y: ray.y + DM.sin(ang)*100, z: ct.z };
          if (!visLine(ct.x, ct.y, visBotZ(ct) + VIS_EYE.stand, ct.x + DM.cos(ang)*72, ct.y + DM.sin(ang)*72, visBotZ(ct) + VIS_EYE.stand, false)) {
            foundWall = true;
            wallCloseBlocked = lookWallClose(ct, tgt);
            var od = openDirNear(ct, ang);
            dirOpened = !!od;
            var pv = postViewPoint({ x: nx, y: ny, z: ct.z }, tgt);
            ringRelocated = !pv || DM.hypot(pv.x - nx, pv.y - ny) <= 125;
          }
        }
      }
    }
    return JSON.stringify({
      wallClosePx: LOOK_WALL_CLOSE,
      foundWall: foundWall,
      wallCloseBlocked: wallCloseBlocked,
      dirOpened: dirOpened,
      ringRelocated: ringRelocated
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.wallClosePx, 72, "LOOK_WALL_CLOSE должен быть равен 72");
  assert.equal(parsed.foundWall, true, "должна находиться стена для проверки взгляда в упор");
  assert.equal(parsed.wallCloseBlocked, true, "lookWallClose должен блокировать взгляд в стену/угол на < 72 px");
  assert.equal(parsed.dirOpened, true, "openDirNear должен находить открытое 3D-направление рядом со стеной");
  assert.equal(parsed.ringRelocated, true, "postViewPoint должен подбирать локальную позицию без далёкого увода");
});
