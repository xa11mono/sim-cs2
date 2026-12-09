"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const url = require("node:url");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const MIRAGE_SIM = path.resolve(process.env.SIM_MIRAGE || path.join(ROOT, "dist", "sim-mirage.html"));

async function openSim(br, simPath) {
  const pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
  await pg.route(/^https?:/, (r) => r.abort());
  await pg.goto(url.pathToFileURL(simPath).href, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 60000 });
  return pg;
}

test("Фаза 3: единая система взгляда, кэши 3D, H.gap/throwHold, flash-dodge, отметки 4/5/10", async (t) => {
  const br = await chromium.launch({ viewport: { width: 1280, height: 720 } });
  const pg = await openSim(br, MIRAGE_SIM);
  try {
    await t.test("T3.1 (DEF-C01 + DEF-C02): 3D-кэш lookVisible и живой анти-стеновой фильтр lookFilter", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(1);
        while(tick < 1100) stepTick();
        var b = bots.find(function(o){ return o.alive && o.team === "CT"; });
        // 1) Тест DEF-C02: B Short (z=-48) vs Underpass прямо под ним (z=-168) или точка на другом этаже с тем же (x,y)
        b.x = 760; b.y = 500; b.z = -48; b._lvc = null;
        var ptHi = {x: 780, y: 740, z: -48};
        var ptLo = {x: 780, y: 740, z: -200};
        var losHi = hasLOS(b.x, b.y, ptHi.x, ptHi.y, b.z, ptHi.z);
        var losLo = hasLOS(b.x, b.y, ptLo.x, ptLo.y, b.z, ptLo.z);
        var v1 = lookVisible(b, ptHi);
        var v2 = lookVisible(b, ptLo);
        // Смена VIS_GEN должна сбрасывать _lvc
        var prevVg = typeof VIS_GEN !== "undefined" ? VIS_GEN : 0;
        if(typeof VIS_GEN !== "undefined") VIS_GEN = prevVg + 1;
        b._lvc = {x: b.x, y: b.y, bz: b.z, lx: ptHi.x, ly: ptHi.y, pz: ptHi.z, vg: prevVg, r: !losHi};
        var vAfterVg = lookVisible(b, ptHi);
        if(typeof VIS_GEN !== "undefined") VIS_GEN = prevVg;

        // 2) Тест DEF-C01: находим точку за стеной (в пределах 250 px, но !hasLOS) с уже заполненным z
        b.x = 1005; b.y = 1226; b.z = -168; b.curSpeed = 0; b.atPost = false; b._sl = null; b._sawEnemy = false;
        b._lookLvl = LOOK_LEVEL.angle; b.lookReason = "look"; b._lvc = null;
        var wallPt = null;
        for(var a = 0; a < Math.PI*2; a += Math.PI/16){
          var wx = b.x + Math.cos(a)*260, wy = b.y + Math.sin(a)*260;
          var wnv = navAt(wx, wy, b.z);
          var wz = wnv ? navFloorZ(wnv, wx, wy) : b.z;
          if(!hasLOS(b.x, b.y, wx, wy, b.z, wz)){
            wallPt = {x: wx, y: wy, z: wz};
            break;
          }
        }
        var LD = {tick: tick, reason: "look", raw: wallPt, steps: []};
        var lf = wallPt ? lookFilter(b, wallPt, LD) : null;
        var outPt = lf ? lf.look : null;
        var outDiffers = !!(outPt && wallPt && (Math.hypot(outPt.x - wallPt.x, outPt.y - wallPt.y) > 25));
        var outHasLos = !!(outPt && hasLOS(b.x, b.y, outPt.x, outPt.y, b.z, outPt.z));
        return {losHi, losLo, v1, v2, vAfterVg, hasWallPt: !!wallPt, outPt, outDiffers, outHasLos, steps: LD.steps};
      })()`));
      assert.equal(res.v1, res.losHi, "lookVisible на том же Z должен совпадать с hasLOS");
      assert.equal(res.v2, res.losLo, `lookVisible должен инвалидироваться при смене p.z (${JSON.stringify(res)})`);
      assert.equal(res.vAfterVg, res.losHi, "lookVisible должен инвалидироваться при смене VIS_GEN");
      assert.ok(res.hasWallPt, "Должна найтись точка за стеной на Mirage");
      assert.ok(res.outPt === null || (res.outDiffers && res.outHasLos), `lookFilter не должен оставлять обычный взгляд в невидимой точке с заполненным z: ${JSON.stringify(res)}`);
    });

    await t.test("T3.2 (DEF-C03): короткое прерываемое удержание взгляда после приземления landLook", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(1);
        while(tick < 1100) stepTick();
        var b = bots.find(function(o){ return o.alive && o.team === "T"; });
        var foe = bots.find(function(o){ return o.alive && o.team === "CT"; });
        b._sawEnemy = false; b._climb = null; b._jumpPrep = null; b.path = []; b.pathIdx = 0;
        b._hurtT = 0; b.heardSound = null; b._lkPick = null; b.facing = 0.5;
        landLook(b);
        var holdH = b._land ? b._land.h : null;
        var jCand = jumpLook(b);
        b.lookReason = jCand ? jCand.kind : null;
        b._lookLvl = jCand ? jCand.lvl : 0;
        var urgLand = lookUrgent(b);
        // Появление свежего звука сбрасывает _land и не даёт ему перекрыть угрозу
        knowSound(b, {x: b.x + 150, y: b.y, z: b.z, tick: tick, team: "CT", src: foe.id, kind: "steps", occl: false}, "test");
        var jAfterSound = jumpLook(b);
        var clearedBySound = b._land === null && jAfterSound === null;
        lookReset(b);
        return {holdH, jKind: jCand ? jCand.kind : null, jLvl: jCand ? jCand.lvl : null, urgLand, clearedBySound, afterReset: b._land};
      })()`));
      assert.ok(res.holdH !== null && res.holdH <= 36, `Срок _land должен быть <= 36 тиков, получено ${res.holdH}`);
      assert.ok(res.jLvl !== null && res.jLvl < 7, `Уровень приземления должен быть < angle(7), получено ${res.jLvl} (${res.jKind})`);
      assert.equal(res.urgLand, 0, "После приземления lookUrgent не должен быть 2");
      assert.equal(res.clearedBySound, true, "Свежий звук должен немедленно снимать _land");
      assert.equal(res.afterReset, null, "lookReset должен сбрасывать _land");
    });

    await t.test("T3.3 (DEF-C04): реакция на смерть тиммейта действует 3 секунды (192 тика), а не 1 секунду", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(1);
        while(tick < 1100) stepTick();
        var aliveCT = bots.filter(function(o){ return o.alive && o.team === "CT"; });
        var b = aliveCT[0], mate = aliveCT[1];
        var foe = bots.find(function(o){ return o.alive && o.team === "T"; });
        b.x = 980; b.y = 1230; b.z = -168; b.curSpeed = 0; b._sawEnemy = false;
        b._contact = null; b.heardSound = null; b._hurtT = 0; b._blind = null; b._coverDir = null; b._spam = null;
        teamIntel.CT.sig = [{type: "died", id: mate.id, x: 830, y: 1230, z: -168, kx: 700, ky: 1230, kz: -168, tick: tick - 110}];
        var cands = lookKnowCands(b);
        var deathCand = cands.find(function(c){ return c.kind === "death"; });
        return {count: cands.length, hasDeath: !!deathCand, lvl: deathCand ? deathCand.lvl : null, sc: deathCand ? deathCand.sc : 0};
      })()`));
      assert.equal(res.hasDeath, true, `Через 110 тиков (<3с) кандидат death обязан присутствовать: ${JSON.stringify(res)}`);
      assert.ok(res.sc > 0, "Вес кандидата death должен быть > 0");
    });

    await t.test("T3.4 (DEF-C05): throwHold сбрасывает _hand, а slUrg=2 мгновенно прерывает паузу H.gap", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(1);
        while(tick < 1100) stepTick();
        var b = bots.find(function(o){ return o.alive && o.team === "CT"; });
        var foe = bots.find(function(o){ return o.alive && o.team === "T"; });
        // (a) throwHold с активным _hand
        b.facing = 0.0; b._sawEnemy = false; b._nearestEnemyBot = null; b._hurtT = 0; b.heardSound = null; b._contact = null;
        b.blindUntil = 0; b._blind = null; b._coverDir = null; b._spam = null; b._flashDodge = null;
        b.planting = false; b.defusing = false;
        b._hand = {t0: tick - 1, T: 6, segs: [{t0: tick - 1, T: 6, A: 1.4, s: 0.1}], end: 0, gap: 5};
        b.throwUntil = tick + 15;
        var fBeforeThrow = b.facing;
        tick++;
        lookTick();
        var handAfterThrow = b._hand;
        var faceAfterThrow = b.facing;

        // (b) активная пауза H.gap при появлении видимого врага под 90°
        b.throwUntil = 0; b.facing = 0.0; b._aimFix = true;
        b.x = 980; b.y = 1230; b.z = -168;
        foe.alive = true; foe.x = 980; foe.y = 1430; foe.z = -168;
        b._sawEnemy = true; b._nearestEnemyBot = foe;
        b._hand = {t0: tick - 10, T: 10, segs: [{t0: tick - 10, T: 10, A: 0.2, s: 1}], end: tick, gap: 25, f: false};
        var fBeforeEnemy = b.facing;
        tick++;
        lookTick();
        var faceAfterEnemy = b.facing;
        var turnDelta = Math.abs(DM.wrapPi(faceAfterEnemy - fBeforeEnemy));
        return {
          handAfterThrow,
          movedDuringThrow: Math.abs(DM.wrapPi(faceAfterThrow - fBeforeThrow)),
          turnDelta,
          handNewT0: b._hand ? b._hand.t0 : null,
          tick
        };
      })()`));
      assert.equal(res.handAfterThrow, null, "Во время throwHold старый рывок _hand обязан сбрасываться");
      assert.ok(res.movedDuringThrow < 0.001, `Старый рывок не должен крутить facing во время throwHold: ${res.movedDuringThrow}`);
      assert.ok(res.turnDelta > 0.01, `При slUrg=2 (видимый враг) пауза H.gap должна прерываться мгновенно, turnDelta=${res.turnDelta}`);
    });

    await t.test("T3.5 (DEF-C15 + AD-05): flash-dodge через арбитр и сохранение b._blind.face в движении", async () => {
      const damageSrc = fs.readFileSync(path.join(ROOT, "engine/match/damage.js"), "utf8");
      const noDirectLookFace = !/lookFace\s*\([^)]*["']flash-dodge["']/.test(damageSrc);
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(1);
        while(tick < 1100) stepTick();
        var ct = bots.find(function(o){ return o.alive && o.team === "CT"; });
        var tr = bots.find(function(o){ return o.alive && o.team === "T"; });
        // (a) Предупреждённый союзник (warned && b !== n.thrower && dirK > 0.35) гарантированно вызывает ветку flash-dodge без RNG
        ct.x = 980; ct.y = 1230; ct.z = -168; ct.facing = Math.PI; ct._sawEnemy = false;
        ct._hand = null; ct.blindUntil = 0;
        var mate = bots.find(function(o){ return o !== ct && o.alive && o.team === "CT"; });
        var nade = {
          type: "flash", x: 820, y: 1230, z: -168, thrower: mate, team: "CT",
          warned: {}, aware: {}
        };
        nade.warned[ct.id] = tick - 10;
        nadesInAir = [nade];
        // Упрощаем detonate чтобы вызов пошёл прямо по ветке flash
        detonate(nade);
        var hasFlashDodge = !!(ct._flashDodge && ct._flashDodge.pt);
        var whyImmediate = ct._faceWhy;
        var arb = lookArbiterR(ct);
        var arbHasDodge = !!(arb && arb.kind === "flash-dodge");
        // (b) Движущийся ослеплённый бот сохраняет кандидата blind
        ct._flashDodge = null; ct._sawEnemy = false; ct.curSpeed = 180; ct.heading = 0; ct.atPost = false;
        ct._blind = {until: tick + 60, face: {x: 800, y: 1230, z: -168}, back: true};
        var candsBlind = lookKnowCands(ct);
        var blindInMove = candsBlind.some(function(c){ return c.kind === "blind" && c.lvl === LOOK_LEVEL.fight; });
        return {hasFlashDodge, whyImmediate, arbHasDodge, blindInMove};
      })()`));
      assert.equal(noDirectLookFace, true, "damage.js не должен вызывать lookFace для flash-dodge напрямую");
      assert.equal(res.hasFlashDodge, true, "Должна регистрироваться заявка b._flashDodge");
      assert.notEqual(res.whyImmediate, "flash-dodge", "damage.js не должен телепортировать facing напрямую");
      assert.equal(res.arbHasDodge, true, "lookArbiterR должен выбирать flash-dodge как кандидата уровня fight");
      assert.equal(res.blindInMove, true, "Ослеплённый бот в движении не должен терять кандидата blind");
    });

    await t.test("T3.6 (AD-05 единый коммит + Отметки 4, 5, 10)", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(1);
        while(tick < 1100) stepTick();
        var ct4 = bots.find(function(o){ return o.id === "CT4" && o.alive; });
        var ct0 = bots.find(function(o){ return o.id === "CT0" && o.alive; });
        var t0 = bots.find(function(o){ return o.team === "T" && o.alive; });

        // (a) Отметка 5/10 (t3290): слабый старый план (0.189) с большим hold (296) должен уступить более важному (0.463 > 2x)
        ct4.x = 1002; ct4.y = 1208; ct4.z = -168; ct4.curSpeed = 0; ct4.atPost = true;
        ct4._sawEnemy = false; ct4._hurtT = 0; ct4.heardSound = null; ct4._contact = null; ct4._flashDodge = null;
        var pOld = {x: 796, y: 1278, z: -157, aimHeight: 62};
        var pNew = {x: 1175, y: 1504, z: -157, aimHeight: 62};
        ct4._lkC = [{j: 37, pt: pOld, sc: 0.189, fresh: false}, {j: 56, pt: pNew, sc: 0.463, fresh: false}];
        ct4._lkPick = {j: 56, pt: pNew, sc: 0.463, fresh: false};
        ct4._lkZ = 56; ct4._lkPt = pNew;
        ct4.lookReason = "look"; ct4._lookLvl = LOOK_LEVEL.angle;
        ct4._slAtPrev = true;
        ct4._sl = {pt: pOld, since: tick - 20, key: 37, plan: true, val: 0.189, lvl: 7, post: ct4.post ? ct4.post.id : null, hold: 296};
        var smOut = smoothLookFilter(ct4, pNew, 0, null);
        var switchOnStrong = !!(smOut && Math.hypot(smOut.x - pNew.x, smOut.y - pNew.y) < 30);
        // Также проверяем потолок slHold для stand
        var maxHold = 0;
        for(var u = 0; u < 12; u++){
          tick++;
          var ts = {hold: null};
          var h = slHold(ct4, ts, false, false);
          if(h > maxHold) maxHold = h;
        }

        // (b) Единый коммит DLOG + heldOld при удержании старой точки (когда новая < 2x)
        DLOG.on = true; LOOKDBG.on = true;
        dlogBot(ct4).lkPrev = null;
        var cntBefore = dlogOf(ct4, "*").filter(function(e){ return e[1] === "взгляд"; }).length;
        ct4._lkC = [{j: 37, pt: pOld, sc: 0.30, fresh: false}, {j: 56, pt: pNew, sc: 0.40, fresh: false}];
        ct4._lkPick = {j: 56, pt: pNew, sc: 0.40, fresh: false};
        ct4._lkZ = 56; ct4._lkPt = pNew;
        ct4._sl = {pt: pOld, since: tick - 5, key: 37, plan: true, val: 0.30, lvl: 7, post: ct4.post ? ct4.post.id : null, hold: 120};
        ct4.throwUntil = 0; ct4._sawEnemy = false;
        tick++;
        while(tick % LOOK.planTicks === 0) tick++;
        bots.forEach(function(o){ if(o !== ct4 && o.alive) { o._sawEnemy = false; } });
        // Вызываем lookTick на тике, когда lookPlan НЕ перетирает искусственный _lkC
        lookTick();
        var dlRows = dlogOf(ct4, "*").filter(function(e){ return e[1] === "взгляд" && e[0] === tick; });
        var singleDlogCommit = dlRows.length <= 1;
        var ldHeldOld = !!(ct4._ld && ct4._ld.heldOld);

        // (c) Отметка 4 (t2954): CT0 контролирует Mid, врага недавно видели в T Ramp, Jungle пуст (bel=0) ->
        // поток угрозы в пустой Jungle через Mid ослабляется живым CT0 в Mid, и пустой Jungle не раздувается closeK=2.0
        var findZone = function(nm){
          if(BZ.idx[nm] >= 0) return BZ.idx[nm];
          for(var zi = 0; zi < BZ.ids.length; zi++){
            if(ZONE_NAMES[BZ.ids[zi]] === nm) return zi;
          }
          return -1;
        };
        var zJungle = findZone("Jungle"), zMid = findZone("Mid"), zTRamp = findZone("T Ramp"), zARamp = findZone("Ramp");
        var mark4Ok = false, scJungle = 0, scJungleWithoutMate = 0;
        if(zJungle >= 0 && zMid >= 0 && zTRamp >= 0){
          ct4.x = 1005; ct4.y = 1226; ct4.z = -168; ct4.curSpeed = 0; ct4.atPost = true;
          ct4.post = {id: "anchorA", x: 1005, y: 1226, z: -168, look: {x: 1050, y: 1550, z: -168}, hold: true, tag: "anchor"};
          if(REACH.CT){
            REACH.CT[zJungle] = tick - 100;
            REACH.CT[zMid] = tick - 100;
            BZ.nbr[zJungle].forEach(function(n){ REACH.CT[n] = tick - 100; });
          }
          var cMid = BZ.cent[zMid], cTR = BZ.cent[zTRamp];
          // 1) Без CT0 в Mid: Jungle получает большой поток из Mid
          bots.forEach(function(o){ if(o !== ct4 && o.team === "CT") { o.x = 200; o.y = 1400; o.z = -168; } });
          for(var eid in belief.CT){
            belief.CT[eid].fill(0);
            belief.CT[eid][zMid] = 0.25;
            belief.CT[eid][zTRamp] = 0.85;
            if(zARamp >= 0) belief.CT[eid][zARamp] = 0.35;
          }
          beliefLast.CT[t0.id] = {x: cTR.x, y: cTR.y, z: cTR.z != null ? cTR.z : -168, tick: tick - 280, src: "spotted"};
          var csNoMate = lookCands(ct4, portalWatched("CT"));
          csNoMate.forEach(function(c){ if(c.j === zJungle || c.j === 1000 + zJungle) scJungleWithoutMate = Math.max(scJungleWithoutMate, c.sc); });

          // 2) CT0 стоит в Mid и смотрит туда -> поток через Mid в пустой Jungle должен упасть кратно
          ct0.alive = true; ct0.x = cMid.x; ct0.y = cMid.y; ct0.z = -168; ct0.facing = -1.6; ct0.curSpeed = 0;
          var csWithMate = lookCands(ct4, portalWatched("CT"));
          csWithMate.forEach(function(c){ if(c.j === zJungle || c.j === 1000 + zJungle) scJungle = Math.max(scJungle, c.sc); });
          mark4Ok = scJungleWithoutMate > 0 && scJungle <= scJungleWithoutMate * 0.45;
        }
        return {switchOnStrong, maxHold, singleDlogCommit, dlRowsLen: dlRows.length, ldHeldOld, mark4Ok, zJungle, zMid, zTRamp, scJungle, scJungleWithoutMate};
      })()`));
      assert.equal(res.switchOnStrong, true, `Более опасная (2.45x) альтернатива должна пробивать удержание: ${JSON.stringify(res)}`);
      assert.ok(res.maxHold <= 180, `slHold для stand не должен превышать 180 тиков, получено ${res.maxHold}`);
      assert.equal(res.singleDlogCommit, true, `DLOG должен писаться не более 1 раза за тик: ${res.dlRowsLen}`);
      assert.equal(res.ldHeldOld, true, "При удержании старой точки b._ld.heldOld обязан быть true");
      assert.equal(res.mark4Ok, true, `Пустой Jungle (при CT0 на Mid и контакте на T Ramp) должен кратно ослабляться: withMate=${res.scJungle}, withoutMate=${res.scJungleWithoutMate}`);
    });
  } finally {
    await pg.close();
    await br.close();
  }
});
