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
  const tmpJs = path.join(os.tmpdir(), `core_w2_${mapName}_${process.pid}.js`);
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

test("Wave 2: VPK 3D-прострелы, 3D-дымы, флешки, 3D-слух и киллфид на Mirage & Ancient", () => {
  for (const map of ["mirage", "ancient"]) {
    const res = withBuiltCore(map, (EV) => {
      const out = EV(`(function(){
        freshMatch(7);
        while(roundState === "freeze") stepTick();
        var M = m3();
        // 1. VPK 3D-прострелы & материалы
        var eliteWb = wbWeaponData("ELITE");
        var mats = (M && M.mats) ? M.mats : [];
        var allMatsValid = mats.length > 0 && mats.every(function(m){ return !!WB_MAT[wbVpkMat(m)]; });
        var vpkHit = null;
        var items = wbList().filter(function(c){ return c.on; });
        for(var ii = 0; ii < items.length && !vpkHit; ii++){
          var poly = covPts(items[ii].poly);
          var cx = poly.reduce(function(s,p){ return s+p.x; }, 0)/poly.length;
          var cy = poly.reduce(function(s,p){ return s+p.y; }, 0)/poly.length;
          var nv = navAt(cx, cy) || {};
          var z0 = nv.z != null ? nv.z : (SITES.A.z || 0);
          for(var ai = 0; ai < 16 && !vpkHit; ai++){
            var a = ai * Math.PI / 8;
            var tr = wbTraceRay(cx - Math.cos(a)*110, cy - Math.sin(a)*110, z0, cx + Math.cos(a)*110, cy + Math.sin(a)*110, z0, "AK");
            if(tr && tr.ok && tr.source === "vpk3d") vpkHit = tr;
          }
        }
        // Толстый бетон (прострел сквозь массивную стену за картой) -> ok: false
        var thickBlocked = wbTraceRay(100, 100, 0, 1800, 1800, 0, "AK");

        // bulletLineHit -> wall: true; feedKill принимает wall и wallbang
        var ct0 = bots.find(function(b){ return b.team === "CT"; });
        var t0 = bots.find(function(b){ return b.team === "T"; });
        var t1 = bots.find(function(b){ return b.team === "T" && b !== t0; });
        var az = (navAt(SITES.A.x, SITES.A.y) || {}).z || 0;
        ct0.alive = true; ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = az;
        ct0.weapon = WEAPONS.AK; ct0.ammo = 30; ct0._knife = false;
        var openAng = 0;
        for(var oa = 0; oa < 16; oa++){
          var angO = oa * Math.PI / 8, pxO = SITES.A.x + Math.cos(angO)*90, pyO = SITES.A.y + Math.sin(angO)*90;
          var oz = (navAt(pxO, pyO) || {}).z;
          if(oz != null && Math.abs(oz - az) < 30 && hasLOS(ct0.x, ct0.y, pxO, pyO, az, oz)){ openAng = angO; break; }
        }
        t0.alive = true; t0.hp = 5; t0.armor = false; t0.helmet = false;
        t0.x = SITES.A.x + Math.cos(openAng)*70; t0.y = SITES.A.y + Math.sin(openAng)*70; t0.z = (navAt(t0.x, t0.y) || {}).z ?? az;
        killfeed.length = 0;
        bulletLineHit(ct0, t0.x + Math.cos(openAng)*40, t0.y + Math.sin(openAng)*40, null, 11, "тест стены", {wallbang: true, dmgMul: 0.5});
        var kfWallOk = killfeed[0] && killfeed[0].wall === true;
        feedKill(ct0, t1, "AK", true, {wall: true, smoke: true, noscope: true, blind: true, inair: true});
        var kfFullOk = killfeed[0] && killfeed[0].wall === true && killfeed[0].smoke === true && killfeed[0].noscope === true && killfeed[0].blind === true && killfeed[0].inair === true && killfeed[0].hs === true;

        // 2. 3D-дымы и дырки от пуль
        smokes.length = 0;
        var sm0 = {x: SITES.A.x, y: SITES.A.y, z: az, born: tick - 60, until: tick + 600, team: "T"};
        smokes.push(sm0);
        var blkMid = smokeBlocks(SITES.A.x - 100, SITES.A.y, SITES.A.x + 100, SITES.A.y, az + 40, az + 40);
        var blkHigh = smokeBlocks(SITES.A.x - 100, SITES.A.y, SITES.A.x + 100, SITES.A.y, az + 200, az + 200);
        var blkLow = smokeBlocks(SITES.A.x - 100, SITES.A.y, SITES.A.x + 100, SITES.A.y, az - 60, az - 60);
        // Дырка позади стрелка не должна пропускать луч к дыму (clamp отрезка!)
        sm0.bholes = [{x1: SITES.A.x - 250, y1: SITES.A.y, z1: az + 50, x2: SITES.A.x - 150, y2: SITES.A.y, z2: az + 50, until: tick + 40}];
        var holeBehindBlocked = !smokeHolePass(sm0, smokeRadiusNow(sm0), SITES.A.x - 100, SITES.A.y, az + 50, SITES.A.x + 100, SITES.A.y, az + 50);
        sm0.bholes = [{x1: SITES.A.x - 110, y1: SITES.A.y, z1: az + 50, x2: SITES.A.x + 110, y2: SITES.A.y, z2: az + 50, until: tick + 40}];
        var holeThroughOk = smokeHolePass(sm0, smokeRadiusNow(sm0), SITES.A.x - 100, SITES.A.y, az + 50, SITES.A.x + 100, SITES.A.y, az + 50);
        // Симметрия oneWaySees: в упор внутри дыма видят оба; на 25% глубины не видно
        var vB = {x: SITES.A.x, y: SITES.A.y, z: az, crouching: false};
        var tClose = {x: SITES.A.x + 12, y: SITES.A.y, z: az, crouching: false};
        var owClose = oneWaySees(vB, tClose) && oneWaySees(tClose, vB);
        var vDepth = {x: SITES.A.x - 52, y: SITES.A.y, z: az, crouching: false}; // 0.25 от r=70 -> глубже 14%
        var tOut = {x: SITES.A.x - 120, y: SITES.A.y, z: az, crouching: false};
        var owNoExploit = !oneWaySees(vDepth, tOut);
        smokes.length = 0;

        // 3. Флешки: flashMax, _aimPitch, dodge поворот, _blind.face, частичное ослепление
        var flashMaxVal = BAL.flashMax;
        ct0.alive = true; ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = az;
        lookReset(ct0, 0);
        var flNode = {x: SITES.A.x + 90, y: SITES.A.y, z: az + VIS_EYE.stand, type: "flash"};
        ct0._aimPitch = 0;
        var fkStraight = flashDirK(ct0, flNode);
        ct0._aimPitch = 80;
        var fkDown = flashDirK(ct0, flNode);
        ct0._aimPitch = 0;

        // Тест b._blind.face -> lookKnowCands (на месте, !moving)
        ct0.curSpeed = 0; ct0.path = [];
        ct0.blindUntil = tick + 120;
        ct0._blind = {until: tick + 120, back: null, face: {x: SITES.A.x + 50, y: SITES.A.y + 30}};
        ct0._sawEnemy = false;
        var blindCands = lookKnowCands(ct0).filter(function(c){ return c.kind === "blind"; });

        // Тест частичного ослепления (<= 48 тиков) + awpNoscope SSG
        var ssgDummy = {weapon: WEAPONS.SSG, _heldAim: false, crouching: false, x: SITES.A.x, y: SITES.A.y, px: SITES.A.x, py: SITES.A.y, skill: 1.0};
        var tgtDummy = {x: SITES.A.x + 50, y: SITES.A.y, px: SITES.A.x + 50, py: SITES.A.y};
        var ssgNoscopeClose = awpNoscope(ssgDummy, tgtDummy, 50);

        t1.alive = true; t1.hp = 100; t1.armor = false; t1.helmet = false;
        t1.x = SITES.A.x + Math.cos(openAng)*80; t1.y = SITES.A.y + Math.sin(openAng)*80; t1.z = (navAt(t1.x, t1.y) || {}).z ?? az;
        ct0.blindUntil = tick + 24;
        ct0.throwUntil = 0; ct0.planting = false; ct0.defusing = false; ct0._reloading = false; ct0.holding = false;
        ct0.nextShotTick = 0; ct0.lastShotTick = -100; ct0.reactionTicks = 4; ct0._ts = {}; ct0._ts[t1.id] = 20;
        lookReset(ct0, openAng); ct0._aimPitch = 0;
        var blindShotOk = false;
        for(var st = 0; st < 10; st++){
          tryShoot(ct0, t1, 80);
          if(ct0.lastShotTick === tick){ blindShotOk = true; break; }
          tick++;
        }
        ct0.blindUntil = 0;

        // 4. 3D-слух: радиусы, KNOW.soundL, bounce/he/C4-бип
        var gunVsRun = GUN_HEAR_OPEN > SOUND_RADIUS_RUN;
        var soundKeys = ["zoom", "drop", "hurt"].every(function(k){ return KNOW.soundL[k] > 0 && !!KNOW_SAY[k]; }) && !("bounce" in KNOW.soundL) && !("he" in KNOW.soundL) && !!KNOW_SAY.bounce && !!KNOW_SAY.he;
        t1.ears = []; t1.heardSound = null; t1.x = SITES.A.x + 80; t1.y = SITES.A.y; t1.z = az;
        nadeBounceHear({x: SITES.A.x, y: SITES.A.y, z: az, team: "CT", thrower: ct0});
        var heardBounce = t1.ears.some(function(e){ return e.kind === "bounce" && e.z === az; });
        t1.ears = [];
        detonate({type: "he", x: SITES.A.x, y: SITES.A.y, z: az + 10, team: "CT", thrower: ct0, born: tick});
        var heardHe = t1.ears.some(function(e){ return e.kind === "he" && e.z === az + 10; });

        // Писк бомбы для CT (скрыта дымом — CT слышит C4 сквозь смок)
        var bz = (navAt(SITES.B.x, SITES.B.y) || {}).z || 0;
        ct0.alive = true; ct0.ears = []; ct0._bombBeep = null; ct0.x = SITES.B.x + 80; ct0.y = SITES.B.y; ct0.z = bz;
        bomb.state = "planted"; bomb.x = SITES.B.x; bomb.y = SITES.B.y; bomb.z = bz;
        bomb.plantTick = tick - 10; bomb.explodeTick = tick + 40*TICK_HZ;
        smokes.push({x: SITES.B.x + 40, y: SITES.B.y, z: bz, born: tick - 60, until: tick + 600, team: "T"});
        tick = Math.ceil(tick / 64) * 64;
        bombTick();
        smokes.pop();
        var heardC4Beep = !!(ct0._bombBeep && ct0._bombBeep.z === bomb.z && !ct0.ears.some(function(e){ return e.kind === "plant"; }));

        // 5. Разделение suicide и tk в applyDamage
        var fSubj = bots.find(function(b){ return b.team === "T"; });
        fSubj.alive = true; fSubj.hp = 10; fSubj.x = SITES.A.x; fSubj.y = SITES.A.y; fSubj.z = az;
        applyDamage(fSubj, fSubj, 50, "HE", {wkey: "HE"});
        var suicideOk = killfeed[0] && killfeed[0].suicide === true && killfeed[0].tk === false && killfeed[0].att === null;

        return {
          eliteOk: !!(eliteWb && eliteWb.pen > 0),
          allMatsValid: allMatsValid,
          matsCount: mats.length,
          vpkHit: !!(vpkHit && vpkHit.ok && vpkHit.source === "vpk3d"),
          thickBlocked: !thickBlocked.ok,
          kfWallOk: kfWallOk,
          kfFullOk: kfFullOk,
          blkMid: blkMid,
          blkHigh: blkHigh,
          blkLow: blkLow,
          holeBehindBlocked: holeBehindBlocked,
          holeThroughOk: holeThroughOk,
          owClose: owClose,
          owNoExploit: owNoExploit,
          flashMaxVal: flashMaxVal,
          pitchReducesFlash: fkStraight > 0.5 && fkDown < fkStraight,
          blindFaceCand: blindCands.length > 0,
          ssgNoscopeClose: ssgNoscopeClose,
          blindShotOk: blindShotOk,
          gunVsRun: gunVsRun,
          soundKeys: soundKeys,
          heardBounce: heardBounce,
          heardHe: heardHe,
          heardC4Beep: heardC4Beep,
          suicideOk: suicideOk
        };
      })()`);
      process.stdout.write(JSON.stringify(out) + "\n");
    });

    assert.equal(res.eliteOk, true, `${map}: ELITE wallbang data missing`);
    assert.equal(res.allMatsValid, true, `${map}: invalid wbVpkMat mapping`);
    assert.equal(res.vpkHit, true, `${map}: no vpk3d penetration found across wbList`);
    assert.equal(res.thickBlocked, true, `${map}: thick solid should not be penetrable`);
    assert.equal(res.kfWallOk, true, `${map}: mods.wallbang did not set killfeed.wall`);
    assert.equal(res.kfFullOk, true, `${map}: feedKill full flags mismatch`);
    assert.equal(res.blkMid, true, `${map}: smokeBlocks should block at chest height`);
    assert.equal(res.blkHigh, false, `${map}: smokeBlocks should not block high above smoke`);
    assert.equal(res.blkLow, false, `${map}: smokeBlocks should not block below smoke`);
    assert.equal(res.holeBehindBlocked, true, `${map}: smokeHolePass must clamp hole behind shooter`);
    assert.equal(res.holeThroughOk, true, `${map}: smokeHolePass failed along bullet hole`);
    assert.equal(res.owClose, true, `${map}: symmetric close inside-smoke visibility failed`);
    assert.equal(res.owNoExploit, true, `${map}: one-way smoke edge exploit still active`);
    assert.equal(res.flashMaxVal, 4.2, `${map}: BAL.flashMax should be 4.2`);
    assert.equal(res.pitchReducesFlash, true, `${map}: 3D pitch did not reduce flash effect`);
    assert.equal(res.blindFaceCand, true, `${map}: b._blind.face missing in lookKnowCands`);
    assert.equal(res.ssgNoscopeClose, true, `${map}: SSG should support awpNoscope`);
    assert.equal(res.blindShotOk, true, `${map}: partial blind shot failed`);
    assert.equal(res.gunVsRun, true, `${map}: GUN_HEAR_OPEN must exceed SOUND_RADIUS_RUN`);
    assert.equal(res.soundKeys, true, `${map}: new KNOW.soundL / KNOW_SAY keys missing`);
    assert.equal(res.heardBounce, true, `${map}: nadeBounceHear failed`);
    assert.equal(res.heardHe, true, `${map}: HE detonation sound failed`);
    assert.equal(res.heardC4Beep, true, `${map}: C4 beep hearing failed`);
    assert.equal(res.suicideOk, true, `${map}: suicide vs tk split failed`);
  }

  // Проверка порядка иконок CS2 в HUD и реплее
  const kfSrc = fs.readFileSync(path.join(ROOT, "view/hud/killfeed.js"), "utf8");
  const rpSrc = fs.readFileSync(path.join(ROOT, "view/replay-play.js"), "utf8");
  assert.ok(kfSrc.includes('if(k.blind) h += kfSvg("blind"') && kfSrc.indexOf('if(k.blind)') < kfSrc.indexOf('kfSvg(wkey, "wp"'), "HUD: blind icon must precede weapon icon");
  assert.ok(kfSrc.includes('["inair","noscope","smoke","wall","hs"]'), "HUD: CS2 modifier order mismatch");
  assert.ok(rpSrc.includes('if(k.blind && typeof kfSvg === "function") h += kfSvg("blind"') && rpSrc.indexOf('k.blind') < rpSrc.indexOf('kfSvg(wkey, "wp"'), "Replay: blind icon must precede weapon icon");
  assert.ok(rpSrc.includes('["inair","noscope","smoke","wall","hs"]'), "Replay: CS2 modifier order mismatch");
});
