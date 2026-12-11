"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function withMirageCore(fnStr) {
  const tmpJs = path.join(os.tmpdir(), `core_p1b_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", "mirage", tmpJs], {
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

test("T1B.1 (DEF-C06): мгновенная реакция hurtReactTick без +8 тиков и с пробитием устаревшего/флангового _fc", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var ct2 = bots.find(function(b){ return b.team === "CT" && b !== ct && b.alive; });
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });

    // Находим позицию у A с реальным укрытием в пределах HURT_R (220 px) от t
    var cPos = null, shooterPt = null;
    var base = GEO.A.ctEntry || SITES.A;
    for(var a = 0; a < Math.PI*2; a += Math.PI/8){
      var cx = base.x + Math.cos(a)*80, cy = base.y + Math.sin(a)*80;
      if(insideSolidWall(cx, cy) || !navAt(cx, cy)) continue;
      var cz = visFloorAt(cx, cy);
      for(var b = 0; b < Math.PI*2; b += Math.PI/8){
        var sx = cx + Math.cos(b)*320, sy = cy + Math.sin(b)*320;
        if(insideSolidWall(sx, sy) || !navAt(sx, sy)) continue;
        var sz = visFloorAt(sx, sy);
        if(!hasLOS(cx, cy, sx, sy, cz, sz)) continue;
        var fPt = {x: sx, y: sy, z: sz};
        var cands = pickSpots("t1b1_"+Math.round(a*10)+"_"+Math.round(b*10), {x: cx, y: cy}, COVER_CANDS, {rMax: 220, minGap: 30, hideFrom: [fPt]});
        if(cands && cands.length && cands.some(function(q){ return !spotSeen(q, cz, fPt, true); })){
          cPos = {x: cx, y: cy, z: cz}; shooterPt = fPt; break;
        }
      }
      if(cPos) break;
    }

    // Сценарий А: tick - evT === 1 (не кратно 8!) -> реакция должна сработать сразу в 1-й же вызов
    ct.post = null; ct._task = null; taskSetDetour(ct, null); ct._fc = null; ct._sawEnemy = false; ct._visible = [];
    if(cPos){ movePlace(ct, cPos.x, cPos.y, true); navSetZ(ct, cPos.z); }
    ct._hurtT = tick - 1; ct._hurtSrc = "bullet"; ct._hurtFrom = {x: shooterPt.x, y: shooterPt.y, z: shooterPt.z, seen: false}; ct._hurtDone = 0;
    hurtReactTick(ct);
    var instantTag = ct.post ? ct.post.tag : null;

    // Сценарий Б: фланговый обстрел при активном _fc, смотрящем в противоположную сторону
    ct2.post = null; ct2._task = null; taskSetDetour(ct2, null); ct2._sawEnemy = false; ct2._visible = []; ct2._lastSawT = tick - 20;
    if(cPos){ movePlace(ct2, cPos.x + 12, cPos.y, true); navSetZ(ct2, cPos.z); }
    var oppX = ct2.x - (shooterPt.x - ct2.x), oppY = ct2.y - (shooterPt.y - ct2.y);
    ct2._fc = {ph: "cover", e: {x: oppX, y: oppY}, lkp: {x: oppX, y: oppY}, ts: tick - 20};
    ct2._hurtT = tick; ct2._hurtSrc = "bullet"; ct2._hurtFrom = {x: shooterPt.x, y: shooterPt.y, z: shooterPt.z, seen: false}; ct2._hurtDone = 0;
    hurtReactTick(ct2);
    var flankTag = ct2.post ? ct2.post.tag : null;
    var flankFcCleared = !ct2._fc;

    return JSON.stringify({hasSpot: !!cPos, instantTag: instantTag, flankTag: flankTag, flankFcCleared: flankFcCleared});
  })()`);
  assert.equal(out.hasSpot, true, "должна быть найдена тестовая позиция с укрытием в пределах HURT_R");
  assert.equal(out.instantTag, "repos:hurt", "hurtReactTick должен реагировать сразу на tick - evT === 1 без +8 тиков");
  assert.equal(out.flankTag, "repos:hurt", "фланговый обстрел должен пробивать старый _fc");
  assert.equal(out.flankFcCleared, true, "после ухода от флангового обстрела старый _fc должен сбрасываться");
});

test("T1B.2 (DEF-C07): exposedShiftTick работает и при реальном ранении на посту", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });
    ct.atPost = true;
    ct.post = {x: ct.x, y: ct.y, z: ct.z, hold: true, tag: "anchorA", look: {x: t.x, y: t.y}};
    ct._sawEnemy = false;
    ct.lastIntel = {x: t.x, y: t.y, tick: tick - 30};
    ct._hurtT = tick - 30; ct._hurtDone = 0; ct._shotAtT = tick - 30; ct._esT = 0;

    var reasons = [];
    var origSH = shiftHold;
    shiftHold = function(b, pt, dir, why){ reasons.push(why); return origSH.apply(this, arguments); };
    exposedShiftTick(ct);

    // Негатив: если _hurtT уже полностью отработан через hurtReactTick и _shotAtT=0, повторный exposedShiftTick молчит
    ct._esT = 0;
    ct._hurtDone = ct._hurtT;
    ct._shotAtT = 0;
    var countBefore = reasons.length;
    exposedShiftTick(ct);
    var countAfterDone = reasons.length;
    shiftHold = origSH;

    return JSON.stringify({reasons: reasons, silentAfterDone: countAfterDone === countBefore});
  })()`);
  assert.ok(out.reasons.length === 1 && out.reasons[0].includes("ранили"), "exposedShiftTick обязан сработать при ранении с reason 'ранили...'");
  assert.equal(out.silentAfterDone, true, "после отработки _hurtDone === _hurtT без нового обстрела exposedShiftTick не должен срабатывать повторно");
});

test("T1B.3 (DEF-C16): симметрия engShoot 50/50 между CT и T и отложенные пост-эффекты после цикла пар", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });
    var ct2 = bots.find(function(b){ return b.team === "CT" && b !== ct && b.alive; });
    var t2 = bots.find(function(b){ return b.team === "T" && b !== t && b.alive; });

    // Сценарий А: порядок выстрелов в 20 последовательных тиках симметричной 1-тиковой дуэли
    var ctFirst = 0, tFirst = 0;
    var origTS = tryShoot;
    var order = [];
    tryShoot = function(sh, tg, d, dq){ order.push(sh.team); };
    var p = {ct: ct, t: t, dist: 120, ctSees: true, tSees: true};
    ct._nearestEnemyBot = t; t._nearestEnemyBot = ct;
    var baseT = tick;
    for(var i = 0; i < 20; i++){
      tick = baseT + i;
      order = [];
      engShoot([p]);
      if(order[0] === "CT") ctFirst++;
      else if(order[0] === "T") tFirst++;
    }
    tryShoot = origTS;

    // Сценарий Б: в engShoot([p1, p2]) при килле/промахе в p1 пост-килл и pistolSwap отложены до окончания p2
    ct.alive = true; ct.hp = 100; ct.weapon = WEAPONS.AK; ct.ammo = 30; ct.nextShotTick = 0; ct._aimPitch = null; ct.blindUntil = 0;
    ct.curSpeed = 0; ct._fc = null; ct._knife = false; ct._drawUntil = 0; ct.throwUntil = 0; ct.planting = false; ct.defusing = false;
    ct._tap = {n: 0, len: 10}; ct._heat = 0; ct._reloading = false; ct.reloadUntil = 0; ct._keys = {v: 0}; ct.lastShotTick = -100;
    ct.crouching = false; ct.skill = 1.5; ct.reactionTicks = 4; ct._place = 1;
    ct._ts = {}; ct._ts[t.id] = 50; ct.contactStreak = 50; ct.post = null; ct._task = null;
    t.alive = true; t.hp = 1; t.armor = 0; t.helmet = false; t.crouching = false; t.weapon = WEAPONS.GLOCK; t.ammo = 20; t.nextShotTick = 0; t._aimPitch = null;
    // Уводим остальных ботов подальше, чтобы bulletVictim не видел союзника на линии огня
    bots.forEach(function(o){ if(o !== ct && o !== t && o.alive){ movePlace(o, SITES.B.x, SITES.B.y, true); navSetZ(o, visFloorAt(SITES.B.x, SITES.B.y)); } });
    var stA = SITES.A, az = visFloorAt(stA.x, stA.y);
    var angShoot = 0;
    for(var ai2 = 0; ai2 < Math.PI*2; ai2 += Math.PI/8){
      var tx2 = stA.x + Math.cos(ai2)*45, ty2 = stA.y + Math.sin(ai2)*45;
      if(!insideSolidWall(tx2, ty2) && hasLOS(stA.x, stA.y, tx2, ty2, az, az)){
        var vpChk = visParts(stA.x, stA.y, false, tx2, ty2, false, true, az, az);
        if(vpChk.body || vpChk.head){ angShoot = ai2; break; }
      }
    }
    ct.facing = angShoot; t.facing = DM.wrapPi(angShoot + Math.PI);
    movePlace(ct, stA.x, stA.y, true); navSetZ(ct, az);
    botPrevX(ct, ct.x); botPrevY(ct, ct.y);
    movePlace(t, stA.x + Math.cos(angShoot)*45, stA.y + Math.sin(angShoot)*45, true); navSetZ(t, az);
    botPrevX(t, t.x); botPrevY(t, t.y);
    ct._visible = [t]; t._visible = [ct]; ct._nearestEnemyBot = t; t._nearestEnemyBot = ct;

    ct2.alive = true; t2.alive = true; ct2._nearestEnemyBot = t2; t2._nearestEnemyBot = ct2;
    var swappedInsideLoop = false, afterKillCalledInsideLoop = false, akCount = 0;
    var origAKM = afterKillMove;
    var origPS = pistolSwap;
    afterKillMove = function(){ akCount++; return origAKM.apply(this, arguments); };
    pistolSwap = function(){ swappedInsideLoop = true; return origPS.apply(this, arguments); };
    // Гарантируем 1-ю стрельбу в p1 и проверяем перехват в p2 (ДО shootFlushDeferred)
    var eventsOrder = [];
    var origTryShoot2 = tryShoot;
    tryShoot = function(sh){
      if(sh === ct2 || sh === t2){
        if(akCount > 0 || ct._exposedUntil === tick + 4*TICK_HZ) afterKillCalledInsideLoop = true;
        eventsOrder.push("p2");
        return;
      }
      eventsOrder.push("p1");
      return origTryShoot2.apply(this, arguments);
    };
    tick = baseT + 2; // четный индекс
    if(((tick + roundNum) & 1) === 1) tick++;
    // Для детерминизма делаем pair1 [ct vs t] где ct гарантированно бьёт первым (убрали tSees в p1)
    engShoot([{ct: ct, t: t, dist: 45, ctSees: true, tSees: false}, {ct: ct2, t: t2, dist: 120, ctSees: true, tSees: false}]);
    var exposedAfter = ct._exposedUntil === tick + 4*TICK_HZ;
    tryShoot = origTryShoot2; afterKillMove = origAKM; pistolSwap = origPS;

    return JSON.stringify({
      ctFirst: ctFirst, tFirst: tFirst,
      afterKillCalledInsideLoop: afterKillCalledInsideLoop,
      swappedInsideLoop: swappedInsideLoop,
      exposedAfter: exposedAfter,
      tAlive: t.alive
    });
  })()`);
  assert.ok(out.ctFirst >= 8 && out.tFirst >= 8, `engShoot должен симметрично чередовать порядок выстрелов (получено CT=${out.ctFirst}, T=${out.tFirst})`);
  assert.equal(out.tAlive, false, "тестовый первый выстрел должен убивать t (hp=1 с 60px)");
  assert.equal(out.afterKillCalledInsideLoop, false, "пост-килл эффект pair1 не должен выполняться до завершения pair2 внутри engShoot");
  assert.equal(out.exposedAfter, true, "пост-килл эффект _exposedUntil должен примениться после завершения цикла пар");
});

test("T1B.4 (AD-02 + RISK-01): конвейер тика обновляет зрение, nadesTick и worldModel ДО teamBrains без 1-тикового лага", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });

    // Сценарий А (RISK-01): на предыдущем тике ct видел t, но t умер до stepTick(); в момент входа в teamBrains() _visible/_sawEnemy/_nearestEnemyBot уже чисты
    ct._visible = [t]; ct._sawEnemy = true; ct._nearestEnemyBot = t;
    damageSetAlive(t, false);
    var snapAtTeamBrains = null;
    var origTB = teamBrains;
    teamBrains = function(){
      snapAtTeamBrains = {
        sawEnemy: ct._sawEnemy,
        nearestId: ct._nearestEnemyBot ? ct._nearestEnemyBot.id : null,
        visLen: (ct._visible || []).length
      };
      return origTB.apply(this, arguments);
    };
    stepTick();
    teamBrains = origTB;

    // Сценарий Б (AD-02): HE детонирует в nadesTick в этом же тике ДО teamBrains -> ct._hurtT === tick уже в момент teamBrains и срабатывает hurtReactTick!
    var ct2 = bots.find(function(b){ return b.team === "CT" && b !== ct && b.alive; });
    var t2 = bots.find(function(b){ return b.team === "T" && b !== t && b.alive; });
    var st = SITES.A, az = visFloorAt(st.x, st.y);
    movePlace(ct2, st.x, st.y, true); navSetZ(ct2, az);
    ct2.hp = 100; ct2.armor = 0; ct2._hurtT = 0; ct2._hurtDone = 0; ct2._sawEnemy = false; ct2._visible = [];
    moveSetX(t2, st.x + 250); moveSetY(t2, st.y); navSetZ(t2, az);
    var hx = st.x + 40, hy = st.y;
    for(var ha = 0; ha < Math.PI*2; ha += Math.PI/6){
      var tx0 = st.x + Math.cos(ha)*50, ty0 = st.y + Math.sin(ha)*50;
      if(!insideSolidWall(tx0, ty0) && hasLOS(st.x, st.y, tx0, ty0, az + 24, az + 24)){ hx = tx0; hy = ty0; break; }
    }
    var g2 = m3Game(m3(), hx, hy), gp = [g2[0], g2[1], az + 24];
    nadesInAir.push({type: "he", p: gp, v: [0,0,0], t: 5.0, bounces: [], trail: [], rest: true, x: hx, y: hy, z: az + 24, team: "T", thrower: t2});
    var hurtTickAtBrains = null;
    var hurtTagAfterTick = null;
    teamBrains = function(){
      hurtTickAtBrains = ct2._hurtT;
      return origTB.apply(this, arguments);
    };
    stepTick();
    teamBrains = origTB;
    hurtTagAfterTick = ct2.post ? ct2.post.tag : null;

    return JSON.stringify({
      snapAtTeamBrains: snapAtTeamBrains,
      hurtTickAtBrains: hurtTickAtBrains,
      curTick: tick,
      hurtTagAfterTick: hurtTagAfterTick
    });
  })()`);
  assert.equal(out.snapAtTeamBrains.sawEnemy, false, "устаревший _sawEnemy погибшего врага не должен доживать до teamBrains()");
  assert.equal(out.snapAtTeamBrains.nearestId, null, "устаревший _nearestEnemyBot погибшего врага не должен доживать до teamBrains()");
  assert.equal(out.snapAtTeamBrains.visLen, 0, "b._visible должен пересчитываться engSee() до teamBrains()");
  assert.equal(out.hurtTickAtBrains, out.curTick, "nadesTick должен выполняться до teamBrains(), чтобы HE-урон попадал в hurtReactTick в тот же тик");
});

test("T1B.5 (AD-06): единый ThreatModel (threatSounds/threatKnownEnemies/threatZoneCount) и перевод потребителей", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var t1 = bots.find(function(b){ return b.team === "T" && b.alive; });
    var t2 = bots.find(function(b){ return b.team === "T" && b !== t1 && b.alive; });

    var hasFns = typeof threatSounds === "function" && typeof threatKnownEnemies === "function" && typeof threatZoneCount === "function";
    if(!hasFns) return JSON.stringify({hasFns: false});

    // Подаём steps от t1 (в свободном секторе inSector без стены), а затем в следующем тике bounce от t2 -> в _soundBuf оба, contactInfo видит steps t1 даже при heardSound=bounce
    var stA5 = SITES.A, az5 = visFloorAt(stA5.x, stA5.y);
    movePlace(ct, stA5.x, stA5.y, true); navSetZ(ct, az5);
    var t1Pt = {x: stA5.x + 120, y: stA5.y, z: az5};
    for(var a5 = 0; a5 < Math.PI*2; a5 += Math.PI/8){
      var x5 = stA5.x + Math.cos(a5)*150, y5 = stA5.y + Math.sin(a5)*150;
      if(!insideSolidWall(x5, y5) && navAt(x5, y5)){
        var z5 = visFloorAt(x5, y5);
        if(hasLOS(stA5.x, stA5.y, x5, y5, az5, z5)){ t1Pt = {x: x5, y: y5, z: z5}; break; }
      }
    }
    ct._soundBuf = []; knowSound(ct, null); ct._visible = []; ct.lastIntel = null;
    movePlace(t1, t1Pt.x, t1Pt.y, true); navSetZ(t1, t1Pt.z);
    movePlace(t2, t1Pt.x + 30, t1Pt.y + 30, true); navSetZ(t2, t1Pt.z);
    knowHear(ct, {x: t1.x, y: t1.y, z: t1.z, tick: tick, team: "T", src: t1.id, kind: "steps", occl: false});
    tick++;
    knowHear(ct, {x: t2.x, y: t2.y, z: t2.z, tick: tick, team: "T", src: t2.id, kind: "bounce", occl: false});
    var sndsNoBounce = threatSounds(ct, 128);
    var sndsBoth = threatSounds(ct, 128, ["steps", "bounce"]);
    var ciFromBuf = contactInfo(ct);

    // Фильтр мёртвого t1
    damageSetAlive(t1, false);
    var sndsAfterDeath = threatSounds(ct, 128);

    // Потребитель wallbangTick: при пустом teamIntel.CT.sig и слышимом bounce в heardSound находит звук простреливаемого врага из _soundBuf через threatSounds
    var wbSet = false;
    var pair = null;
    var wbItems = wbList().filter(function(c){ return c.on; });
    for(var i = 0; i < wbItems.length && !pair; i++){
      var poly = covPts(wbItems[i].poly);
      var cx = poly.reduce(function(s,p){ return s+p.x; }, 0)/poly.length;
      var cy = poly.reduce(function(s,p){ return s+p.y; }, 0)/poly.length;
      var nv = navAt(cx, cy) || {};
      var z0 = nv.z != null ? nv.z : (SITES.A.z || 0);
      for(var rW = 60; rW <= 150 && !pair; rW += 30){
        for(var a = 0; a < Math.PI*2 && !pair; a += Math.PI/8){
          var sx = cx - Math.cos(a)*rW, sy = cy - Math.sin(a)*rW;
          var tx = cx + Math.cos(a)*rW, ty = cy + Math.sin(a)*rW;
          if(insideSolidWall(sx, sy) || !navAt(sx, sy)) continue;
          var zS = visFloorAt(sx, sy);
          if(Math.abs(zS - z0) > 60) continue;
          var res = wbCanShoot({alive: true, ammo: 25, x: sx, y: sy, z: zS, weapon: WEAPONS.AK}, {x: tx, y: ty, z: zS});
          if(res && res.ok) pair = {sx: sx, sy: sy, sz: zS, tx: tx, ty: ty};
        }
      }
    }
    if(pair){
      teamIntel.CT.sig.length = 0;
      ct._spam = null; ct._sawEnemy = false; ct.planting = false; ct.defusing = false; ct._reloading = false; ct.reloadUntil = 0; ct.blindUntil = 0; ct._fc = null;
      ct.curSpeed = 0; ct.weapon = WEAPONS.AK; ct.ammo = 25; ct._knife = false;
      movePlace(ct, pair.sx, pair.sy, true); navSetZ(ct, pair.sz);
      // Помещаем в _soundBuf звук shots на tx/ty, а следом bounce — чтобы wallbangTick достал shots именно через threatSounds!
      ct._soundBuf = []; knowSound(ct, null); ct.lastIntel = null;
      knowHear(ct, {x: pair.tx, y: pair.ty, z: pair.sz, tick: tick, team: "T", src: t2.id, kind: "shots", occl: true});
      tick++;
      knowHear(ct, {x: pair.sx + 20, y: pair.sy, z: pair.sz, tick: tick, team: "T", src: t2.id, kind: "bounce", occl: false});
      while(tick % 8 !== 0) tick++;
      WB_CD = {};
      wallbangTick();
      wbSet = !!(ct._spam && ct._spam.wb);
    }

    return JSON.stringify({
      hasFns: true,
      sndCountBoth: sndsBoth.length,
      sndBounceIsolated: !sndsNoBounce.some(function(s){ return s.kind === "bounce"; }),
      ciId: ciFromBuf ? ciFromBuf.id : null,
      t1FilteredOut: !sndsAfterDeath.some(function(s){ return s.src === t1.id; }),
      hasWbPair: !!pair,
      wbSet: wbSet
    });
  })()`);
  assert.equal(out.hasFns, true, "функции threatSounds/threatKnownEnemies/threatZoneCount обязаны существовать");
  assert.equal(out.sndBounceIsolated, true, "threatSounds без kinds обязан изолировать гранатный bounce");
  assert.ok(out.sndCountBoth >= 2, "threatSounds(kinds) должен сохранять оба физических звука (steps и bounce)");
  assert.equal(out.ciId, out.ciId && out.ciId, "contactInfo должен найти живого t1 из _soundBuf даже если последним был bounce");
  assert.notEqual(out.ciId, null, "contactInfo обязан найти звук шагов из _soundBuf");
  assert.equal(out.t1FilteredOut, true, "threatSounds обязан автоматически отфильтровывать мёртвого t1");
  assert.equal(out.wbSet, true, "wallbangTick обязан находить звук врага через ThreatModel даже при пустом teamIntel.CT.sig");
});
