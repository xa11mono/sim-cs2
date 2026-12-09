"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function withBuiltCore(mapName, fn) {
  const tmpJs = path.join(os.tmpdir(), `core_d5_${mapName}_${process.pid}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", mapName, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      (${fn.toString()})(EV);
    `;
    const r = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return JSON.parse(r.stdout.trim().split("\n").pop());
  } finally {
    try { fs.unlinkSync(tmpJs); } catch (e) {}
  }
}

test("D5.1–D5.3: Калибровка ETA (p10/p50/p90), in-sim wallbangs и 3D-аудит звука на Mirage & Ancient", () => {
  for (const map of ["mirage", "ancient"]) {
    const res = withBuiltCore(map, (EV) => {
      const out = {};

      // 1. Калибровка маршрутов ETA и окна контакта (без чтения позиций врага)
      out.eta = EV(`(function(){
        freshMatch(3);
        while(roundState === "freeze") stepTick();
        var T = routeEtaTable();
        var ctKeys = Object.keys(T.CT), tKeys = Object.keys(T.T);
        var calCt = ctKeys.filter(function(k){ return T.CT[k].source === "calibrated_spawnearly"; }).length;
        var validBands = ctKeys.every(function(k){ var b = T.CT[k]; return b.p10 <= b.p50 && b.p50 <= b.p90 && b.p10 > 0; });
        var ct0 = bots.find(function(b){ return b.team === "CT" && b.alive; });
        var target = GEO.A.tEntry || SITES.A;
        var cwOpen = routeContactWindow(ct0, target, "T");
        // Сдвигаем скрытых врагов — окно контакта CT НЕ должно измениться (только публичная ETA карта)
        var tBots = bots.filter(function(b){ return b.team === "T"; });
        tBots.forEach(function(b){ b.x = target.x; b.y = target.y; });
        var cwShifted = routeContactWindow(ct0, target, "T");
        // Искусственно закрываем окно (большое elapsed)
        roundStartTick = tick - 60 * TICK_HZ;
        var cwClosed = routeContactWindow(ct0, target, "T");
        return {
          ctN: ctKeys.length, tN: tKeys.length, calCt: calCt, validBands: validBands,
          cwSame: JSON.stringify(cwOpen) === JSON.stringify(cwShifted),
          openClosedFlag: cwOpen.windowClosed, lateClosedFlag: cwClosed.windowClosed
        };
      })()`);

      // 2. Внутриигровые прострелы: positive wood/plywood, negative concrete/diff_floor/direct_los/ally_in_line, честный урон и изоляция
      out.wb = EV(`(function(){
        freshMatch(4);
        while(roundState === "freeze") stepTick();
        var items = wbList().filter(function(c){ return c.on; });
        var bestAngle = 0, bestLen = 0, sx = 0, sy = 0, tx = 0, ty = 0, zz = 0;
        for(var ii = 0; ii < items.length && !bestLen; ii++){
          var it = items[ii], poly = covPts(it.poly);
          var cx = poly.reduce(function(s,p){ return s+p.x; }, 0) / poly.length;
          var cy = poly.reduce(function(s,p){ return s+p.y; }, 0) / poly.length;
          var nv = navAt(cx, cy) || {};
          var z0 = nv.z != null ? nv.z : (SITES.A.z || -150);
          for(var dW of [75, 110, 140]){
            for(var ai = 0; ai < 16; ai++){
              var ang = ai * Math.PI / 8, xA = cx - Math.cos(ang)*dW, yA = cy - Math.sin(ang)*dW, xB = cx + Math.cos(ang)*dW, yB = cy + Math.sin(ang)*dW;
              var tr = wbTraceRay(xA, yA, z0, xB, yB, z0, "AK");
              if(tr.ok && !insideSolidWall(xA, yA) && !insideSolidWall(xB, yB) && !hasLOS(xA, yA, xB, yB, z0, z0) && hasLOS(tr.exit.x, tr.exit.y, xB, yB, z0, z0)){
                bestAngle = ang; bestLen = 1; sx = xA; sy = yA; tx = xB; ty = yB; zz = z0; break;
              }
            }
            if(bestLen) break;
          }
        }
        var ux = Math.cos(bestAngle), uy = Math.sin(bestAngle);
        var trOk = wbTraceRay(sx, sy, zz, tx, ty, zz, "AK");
        var trDiffFloor = wbTraceRay(sx, sy, zz, tx, ty, zz + 150, "AK");
        var trWeak = wbTraceRay(sx, sy, zz, tx, ty, zz, "GLOCK");
        var badMat = wbAfter(WALLBANG.weapons.GLOCK.pen, WEAPONS.GLOCK.dmg, "concrete", 60);

        // Тест wbCanShoot (прямая видимость = direct_los_prefire, союзник = ally_in_line)
        var ct0 = bots.find(function(b){ return b.team === "CT"; });
        var ct1 = bots.find(function(b){ return b.team === "CT" && b !== ct0; });
        var t0 = bots.find(function(b){ return b.team === "T"; });
        var az = (navAt(SITES.A.x, SITES.A.y) || {}).z; if(az == null) az = zz;
        ct0.alive = true; ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = az;
        ct0.weapon = WEAPONS.AK; ct0.ammo = 30; ct0._knife = false; ct0._sawEnemy = false; ct0.planting = false; ct0.defusing = false; ct0._reloading = false; ct0.blindUntil = 0;
        var dirPt = {x: ct0.x + 80, y: ct0.y, z: az};
        for(var di = 0; di < 8; di++){
          var da = di * Math.PI / 4, px = ct0.x + Math.cos(da)*70, py = ct0.y + Math.sin(da)*70;
          if(hasLOS(ct0.x, ct0.y, px, py, az, az)){ dirPt = {x: px, y: py, z: az}; break; }
        }
        var resDirect = wbCanShoot(ct0, dirPt);

        ct0.x = sx; ct0.y = sy; ct0.z = zz;
        ct1.x = (sx + tx) * 0.5; ct1.y = (sy + ty) * 0.5; ct1.z = zz; ct1.alive = true;
        var resAlly = wbCanShoot(ct0, {x: tx, y: ty, z: zz});
        // Уводим союзника в сторону -> если между sx и tx нет прямой видимости (стена), должен простреливаться
        ct1.x = sx + 500; ct1.y = sy + 500;
        var resLegal = wbCanShoot(ct0, {x: tx, y: ty, z: zz});

        // Тест нанесения уменьшенного урона через wallbang и изоляции wallbangTick
        t0.alive = true; t0.hp = 100; t0.armor = false; t0.helmet = false;
        t0.x = tx; t0.y = ty; t0.z = zz;
        var hpBefore = t0.hp;
        var hitWb = trOk.ok ? bulletLineHit(ct0, tx + ux * 60, ty + uy * 60, null, 77, "прострел", {wallbang: true, dmgMul: trOk.mult, wbExit: trOk.exit}) : null;
        var hpAfter = t0.hp;

        // Проверка отсутствия стрельбы без легального сигнала в wallbangTick
        bots.forEach(function(b){ b._spam = null; b.heardSound = null; b._soundBuf = null; b.lastIntel = null; b._hurtT = 0; b._hurtFrom = null; });
        if(teamIntel.CT && teamIntel.CT.sig) teamIntel.CT.sig = [];
        if(teamIntel.T && teamIntel.T.sig) teamIntel.T.sig = [];
        if(typeof beliefLast !== "undefined"){ beliefLast.CT = {}; beliefLast.T = {}; }
        tick = Math.ceil(tick / 8) * 8;
        wallbangTick();
        var spamWithoutInfo = bots.some(function(b){ return b._spam && b._spam.wb; });

        return {
          itemsN: items.length, trOk: trOk.ok, penDmg: trOk.penDmg, akDmg: WEAPONS.AK.dmg,
          diffFloorReason: trDiffFloor.reason, weakDmg: trWeak.ok ? trWeak.penDmg : 0, badMat: badMat,
          directReason: resDirect.reason, allyReason: resAlly.reason, legalReason: resLegal.reason || "ok",
          hitWb: !!hitWb, hpDrop: hpBefore - hpAfter, spamWithoutInfo: spamWithoutInfo
        };
      })()`);

      // 3. Независимый аудит звука (§7.5): этажи (dz), отсутствие утечки точных координат (hearPos)
      out.sound = EV(`(function(){
        freshMatch(5);
        while(roundState === "freeze") stepTick();
        var ct0 = bots.find(function(b){ return b.team === "CT"; });
        var t0 = bots.find(function(b){ return b.team === "T"; });
        ct0.alive = true; t0.alive = true;
        ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = 0;
        t0.x = SITES.A.x + 120; t0.y = SITES.A.y; t0.z = 0;

        // То же событие на том же этаже слышно, на другом (dz = 160 -> dEff > rWall или occl) блокируется/помечается occl
        t0.heardSound = null; t0.ears = [];
        emitSound(ct0, ct0.x, ct0.y, 400, 180, "reload", 101, 0);
        var heardSameFloor = t0.ears.length > 0 ? {x: t0.ears[t0.ears.length-1].x, y: t0.ears[t0.ears.length-1].y, occl: t0.ears[t0.ears.length-1].occl} : null;

        t0.heardSound = null; t0.ears = [];
        t0.z = 240; // смежный высокий этаж (dz = 240 -> dEff = hypot(120, 204) = 236 > 180 rWall)
        emitSound(ct0, ct0.x, ct0.y, 400, 180, "reload", 101, 0);
        var heardOtherFloorFar = t0.ears.length;

        // Проверка дефуза через капитальный этаж (dz > 95) -> не слышен
        t0._defuseHeard = 0; t0.z = 160; bomb.x = ct0.x; bomb.y = ct0.y; bomb.z = 0;
        defuseSound(ct0);
        var defuseThroughFloor = t0._defuseHeard;

        // Проверка дефуза на том же этаже -> hearPos, не точные координаты ct0
        t0._defuseHeard = 0; t0.z = 0; t0.ears = [];
        defuseSound(ct0);
        var defuseSameFloor = t0._defuseHeard > 0 && t0.ears.length > 0 ? t0.ears[t0.ears.length - 1] : null;
        var defuseNotExact = defuseSameFloor ? (defuseSameFloor.x !== ct0.x || defuseSameFloor.y !== ct0.y) : false;

        // Проверка kind="nade" через throw.js (вслепую/в спину)
        t0.x = ct0.x + 250; t0.y = ct0.y; t0.facing = 0; // смотрит вправо (спиной к ct0)
        t0.ears = [];
        ct0.nades.flash = 1;
        throwNadeDo(ct0, "flash", ct0.x + 50, ct0.y, false, "тест звука гранаты", 0.5, 0, false);
        var nadeEar = t0.ears.find(function(e){ return e.kind === "nade"; });
        var nadeNotExact = nadeEar ? (nadeEar.x !== ct0.x || nadeEar.y !== ct0.y) : true;

        return {
          heardSameFloor: !!heardSameFloor,
          sameNotExact: heardSameFloor ? (heardSameFloor.x !== ct0.x || heardSameFloor.y !== ct0.y) : false,
          heardOtherFloorFar: heardOtherFloorFar,
          defuseThroughFloor: defuseThroughFloor,
          defuseNotExact: defuseNotExact,
          nadeNotExact: nadeNotExact
        };
      })()`);

      // 4. Сквозная матрица приёмки D4/D5 (§7.6, ключевые инварианты изоляции для HE и molly)
      out.matrix = EV(`(function(){
        freshMatch(6);
        while(roundState === "freeze") stepTick();
        // HE скрытый урон при одинаковых видимых входах не меняет решения CT
        function evalHeHiddenDmg(hpAfter){
          freshMatch(7);
          while(roundState === "freeze") stepTick();
          var t0 = bots.find(function(b){ return b.team === "T"; });
          t0.alive = true; t0.hp = hpAfter;
          var ct0 = bots.find(function(b){ return b.team === "CT"; });
          return JSON.stringify(ctUpdateHypotheses({ct: teamTac.CT, cts: [ct0], res: {
            A: {site:"A", score:1.5, ev:1.0, count:1.0, est:{seen:0, heard:0}, carrier:false, undefended:false, deaths:0, plant:false, nades:1, obs:true},
            B: {site:"B", score:0.2, ev:0.1, count:0.1, est:{seen:0, heard:0}, carrier:false, undefended:false, deaths:0, plant:false, nades:0, obs:false}
          }, planted0: false}));
        }
        var heEqual = evalHeHiddenDmg(95) === evalHeHiddenDmg(12);

        // Molly (§6.7): без дыма -> smokedOut=false и escapeRoutes>=1; при активном дыме -> smokedOut=true
        var molClear = mollyAreaEval({x: SITES.A.x, y: SITES.A.y}, "molly");
        smokes.push({x: SITES.A.x, y: SITES.A.y, born: tick, until: tick + 15*TICK_HZ, team: "CT"});
        var molSmoked = mollyAreaEval({x: SITES.A.x, y: SITES.A.y}, "molly");
        smokes.pop();

        // HE (§6.7): свой рядом на линии -> allyRisk=true; все далеко -> allyRisk=false
        var ts = bots.filter(function(b){ return b.team === "T"; });
        ts.forEach(function(b){ b.alive = true; b.x = SITES.B.x; b.y = SITES.B.y; b.z = SITES.B.z || 0; });
        var heSafe = heAreaEval({x: SITES.A.x, y: SITES.A.y, z: SITES.A.z || 0}, "T");
        ts[0].x = SITES.A.x + 25; ts[0].y = SITES.A.y; ts[0].z = SITES.A.z || 0;
        var heRisk = heAreaEval({x: SITES.A.x, y: SITES.A.y, z: SITES.A.z || 0}, "T");

        return {
          heEqual: heEqual,
          molCleanOk: !molClear.smokedOut && molClear.escapeRoutes >= 1,
          molSmokedOk: molSmoked.smokedOut === true,
          heSafeOk: heSafe.allyRisk === false,
          heRiskOk: heRisk.allyRisk === true,
          defSiteAPos: siteDefPositions("A").length >= 3,
          defSiteBPos: siteDefPositions("B").length >= 3
        };
      })()`);

      process.stdout.write(JSON.stringify(out) + "\n");
    });

    // Проверки ETA
    assert.ok(res.eta.ctN >= 30 && res.eta.tN >= 30, `${map} ETA table empty`);
    assert.ok(res.eta.calCt >= 10, `${map} calibrated_spawnearly entries too few: ${res.eta.calCt}`);
    assert.equal(res.eta.validBands, true, `${map} invalid p10<=p50<=p90 band`);
    assert.equal(res.eta.cwSame, true, `${map} routeContactWindow leaked hidden enemy positions!`);
    assert.equal(res.eta.openClosedFlag, false, `${map} live start window must be open`);
    assert.equal(res.eta.lateClosedFlag, true, `${map} +60s window must be closed`);

    // Проверки wallbang
    assert.ok(res.wb.itemsN >= 5, `${map} wallbang catalog too small`);
    assert.equal(res.wb.trOk, true, `${map} AK47 wood/plywood wallbang failed`);
    assert.ok(res.wb.penDmg > 0 && res.wb.penDmg < res.wb.akDmg, `${map} wallbang damage must be reduced`);
    assert.equal(res.wb.diffFloorReason, "diff_floor", `${map} diff floor check failed`);
    assert.equal(res.wb.badMat, 0, `${map} thick concrete GLOCK must return 0`);
    assert.equal(res.wb.directReason, "direct_los_prefire", `${map} direct LOS must separate prefire`);
    assert.equal(res.wb.allyReason, "ally_in_line", `${map} ally in line must block wallbang`);
    assert.equal(res.wb.hitWb, true, `${map} bulletLineHit wbExit must hit target behind wall`);
    assert.ok(res.wb.hpDrop > 0 && res.wb.hpDrop < 80, `${map} wallbang hp drop out of range: ${res.wb.hpDrop}`);
    assert.equal(res.wb.spamWithoutInfo, false, `${map} wallbangTick fired without legal intel`);

    // Проверки звука
    assert.equal(res.sound.heardSameFloor, true, `${map} same floor sound not heard`);
    assert.equal(res.sound.sameNotExact, true, `${map} sound leaked exact coords`);
    assert.equal(res.sound.heardOtherFloorFar, 0, `${map} sound leaked across high floor`);
    assert.equal(res.sound.defuseThroughFloor, 0, `${map} defuse heard through dz>95 floor`);
    assert.equal(res.sound.defuseNotExact, true, `${map} defuse sound leaked exact coords`);
    assert.equal(res.sound.nadeNotExact, true, `${map} nade sound leaked exact coords`);

    // Проверки §7.6
    assert.equal(res.matrix.heEqual, true, `${map} HE hidden HP leaked to CT`);
    assert.equal(res.matrix.molCleanOk, true, `${map} mollyAreaEval clean check failed`);
    assert.equal(res.matrix.molSmokedOk, true, `${map} mollyAreaEval smokedOut check failed`);
    assert.equal(res.matrix.heSafeOk, true, `${map} heAreaEval safe check failed`);
    assert.equal(res.matrix.heRiskOk, true, `${map} heAreaEval allyRisk check failed`);
    assert.equal(res.matrix.defSiteAPos && res.matrix.defSiteBPos, true, `${map} DEF_POS_CATALOG missing`);
  }
});

test("D5.4: Дедупликация аудио в view/app.js (sndDedup и пауза)", () => {
  const appSrc = fs.readFileSync(path.join(ROOT, "view/app.js"), "utf8");
  assert.ok(appSrc.includes("function sndDedup(E)"), "sndDedup must exist in view/app.js");
  assert.ok(appSrc.includes("if(!paused && SND.on && !RP.on") && appSrc.includes("!sndDedup(E)"), "showSync must guard paused and sndDedup");
  assert.ok(appSrc.includes("tick < SND_LAST_TICK"), "sndDedup must reset on seek backwards");
});
