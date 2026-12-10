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
  const tmpJs = path.join(os.tmpdir(), `core_p5_${mapName}_${process.pid}_${Math.random().toString(36).slice(2, 7)}.js`);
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

test("Фаза 5: Единая гранатная система (UtilityCoordinator), 3D лайнапы/экзек и согласованная экономика", async (t) => {
  await t.test("T5.1 (DEF-D11, отметки 2 и 15): enemyEcoGuess.force, awpSwap=isSniper, потолки утилиты, T exec-резерв и дроп на force", async () => {
    const res = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        var ts = bots.filter(function(b){ return b.team === "T"; });
        var cts = bots.filter(function(b){ return b.team === "CT"; });

        // 1. enemyEcoGuess.force
        ts.forEach(function(b){ var r = ecoKnowRow("CT", b.id); r.m = 3000; r.gun = null; r.carry = null; });
        ecoKnowRow("CT", ts[0].id).carry = "AK";
        var egForce = enemyEcoGuess("CT");
        ts.forEach(function(b){ var r = ecoKnowRow("CT", b.id); r.m = 1200; r.carry = null; });
        var egEco = enemyEcoGuess("CT");

        // 2. awpSwap согласован с isSniper(b)
        var ctSn = cts.filter(isSniper)[0] || cts[1];
        var ctNonSn = cts.filter(function(b){ return !isSniper(b); })[0];
        cts.forEach(function(b){ equipmentSetPrimary(b, "M4"); });
        equipmentSetPrimary(ctSn, "AWP");
        ctSn.tRole = "anchorA"; ctNonSn.tRole = "mid";
        awpSwap("CT");
        var snKeptAwp = ctSn.primary === "AWP";
        equipmentSetPrimary(ctSn, "M4");
        equipmentSetPrimary(ctNonSn, "AWP");
        awpSwap("CT");
        var swappedToSn = ctSn.primary === "AWP" && ctNonSn.primary === "M4";

        // 3. NADE_WISH_PRO.awp >= 4 + снятие потолка на full(awp), force, half(bonus)
        var awpWishLen = (NADE_WISH_PRO.awp || []).length;
        var tAwper = ts.filter(function(b){ return b.tRole === "awp"; })[0] || ts[0];
        equipmentSetPrimary(tAwper, "AWP");
        damageSetArmor(tAwper, true); damageSetArmorHp(tAwper, 100); damageSetHelmet(tAwper, true);
        economySetMoney(tAwper, 7000); nadeSetNades(tAwper, emptyNades()); tAwper._nplan = [];
        buyFullKit(tAwper, 0);
        var awpFullNades = nadeTotalCount(tAwper.nades);

        var tForceB = ts[1];
        equipmentSetPrimary(tForceB, "AK");
        damageSetArmor(tForceB, true); damageSetArmorHp(tForceB, 100);
        economySetMoney(tForceB, 5000); nadeSetNades(tForceB, emptyNades()); tForceB._nplan = [];
        buyNades(tForceB, "force");
        var forceNades = nadeTotalCount(tForceB.nades);

        teamEco.T.bonus = true;
        var tHalfB = ts[2];
        equipmentSetPrimary(tHalfB, "MAC10");
        damageSetArmor(tHalfB, true); damageSetArmorHp(tHalfB, 100);
        economySetMoney(tHalfB, 4000); nadeSetNades(tHalfB, emptyNades()); tHalfB._nplan = [];
        buyNades(tHalfB, "half");
        var halfNades = nadeTotalCount(tHalfB.nades);
        teamEco.T.bonus = false;

        // 4. Mirage full splitA_tetris: покупка смоков и сохранение exec-резерва (не всё в m:"now")
        var allTacs = (MAP.tactics && MAP.tactics.list) || (typeof TACTICS !== "undefined" ? TACTICS : []);
        var splitA = allTacs.filter(function(x){ return x.site === "A" && x.style === "split"; })[0];
        roundNum = 4;
        ts.forEach(function(b, idx){
          equipmentSetPrimary(b, null); damageSetArmor(b, false); damageSetArmorHp(b, 0); damageSetHelmet(b, false);
          nadeSetNades(b, emptyNades());
          economySetMoney(b, [4200, 4800, 5200, 4500, 6000][idx % 5]);
        });
        cts.forEach(function(b){
          equipmentSetPrimary(b, null); damageSetArmor(b, false); damageSetArmorHp(b, 0);
          nadeSetNades(b, emptyNades()); economySetMoney(b, 4800);
        });
        buyPhase();
        if(splitA) chooseTactic(splitA);
        teamEco.T._tnp = null;
        ts.forEach(function(b, idx){
          equipmentSetPrimary(b, null); damageSetArmor(b, false); damageSetArmorHp(b, 0); damageSetHelmet(b, false);
          nadeSetNades(b, emptyNades());
          economySetMoney(b, [4200, 4800, 5200, 4500, 6000][idx % 5]);
          npRoundStart(b);
        });
        ts.forEach(function(b, idx){ buyForPlayer(b, "full", idx); });
        if(typeof teamNadeTopUp === "function") teamNadeTopUp("T", "full");
        var totalTSmokes = ts.reduce(function(s, b){ return s + (b.nades.smoke || 0); }, 0);
        var execSmokePlans = 0;
        ts.forEach(function(b){
          if(b.tRole === "lurker") return;
          (b._nplan || []).forEach(function(it){ if(it.t === "smoke" && it.m === "exec") execSmokePlans++; });
        });

        // 5. teamDrops("T", "force")
        var richT = ts[0], poorT = ts[1];
        equipmentSetPrimary(richT, "AK"); economySetMoney(richT, 5500);
        equipmentSetPrimary(poorT, null); economySetMoney(poorT, 900);
        teamDrops("T", "force");
        var forceDropOk = !!(poorT.primary && WEAPONS[poorT.primary] && WEAPONS[poorT.primary].tier >= 3);

        return {
          egForce: egForce,
          egEco: egEco,
          snKeptAwp: snKeptAwp,
          swappedToSn: swappedToSn,
          awpWishLen: awpWishLen,
          awpFullNades: awpFullNades,
          forceNades: forceNades,
          halfNades: halfNades,
          totalTSmokes: totalTSmokes,
          execSmokePlans: execSmokePlans,
          forceDropOk: forceDropOk
        };
      })()`);
      console.log(JSON.stringify(out));
    });
    assert.equal(res.egForce.force, true, "enemyEcoGuess при avg=3000, guns=1 должен возвращать force: true");
    assert.equal(res.egForce.full, false);
    assert.equal(res.egForce.eco, false);
    assert.equal(res.egEco.force, false, "enemyEcoGuess при eco должен возвращать force: false");
    assert.equal(res.snKeptAwp, true, "awpSwap не должен забирать AWP у isSniper-игрока");
    assert.equal(res.swappedToSn, true, "awpSwap должен отдавать AWP игроку isSniper");
    assert.ok(res.awpWishLen >= 4, `NADE_WISH_PRO.awp должен содержать >=4 гранат, сейчас ${res.awpWishLen}`);
    assert.ok(res.awpFullNades >= 3, `AWP с $7000 на full должен покупать >=3 гранат, сейчас ${res.awpFullNades}`);
    assert.ok(res.forceNades >= 3, `На force с $5000 должен покупать >=3 гранат, сейчас ${res.forceNades}`);
    assert.ok(res.halfNades >= 3, `На bonus half с $4000 должен покупать >=3 гранат, сейчас ${res.halfNades}`);
    assert.ok(res.totalTSmokes >= 3, `На Mirage full у T должно быть >=3 смоков, сейчас ${res.totalTSmokes}`);
    assert.ok(res.execSmokePlans >= 2, `В плане T должно быть >=2 exec-смоков у атакующих, сейчас ${res.execSmokePlans}`);
    assert.equal(res.forceDropOk, true, "teamDrops на force должен дропать оружие бедному тиммейту");
  });

  await t.test("T5.2 (AD-08, DEF-D09): UtilityCoordinator, npCanUse в naiPickAndAssign, дедупликация utilGoalDup, свободные исполнители tExec и planEpoch", async () => {
    const res = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        stepTick();
        var ts = bots.filter(function(b){ return b.team === "T"; });
        var cts = bots.filter(function(b){ return b.team === "CT"; });
        ts.forEach(function(b){ b.alive = true; nadeTaskEnd(b, "test-clean", 1, true); clearPost(b); b._sawEnemy = false; });
        cts.forEach(function(b){ b.alive = true; nadeTaskEnd(b, "test-clean", 1, true); clearPost(b); b._sawEnemy = false; });

        // 1. naiPickAndAssign не тратит зарезервированный exec-смок на setup/insta ("now")
        var t0 = ts[0];
        teamTac.T.phase = "setup";
        nadeSetNades(t0, {smoke: 1, flash: 0, he: 0, molly: 0, inc: 0});
        t0._nplan = [{t:"smoke", m:"exec", z:teamTac.T.site}];
        var instaLu = naiLineupsBy("T", "mid", "insta", "smoke")[0] || naiLineupsBy("T", "A", "exec", "smoke")[0];
        t0.x = instaLu.from.x; t0.y = instaLu.from.y; t0.z = navOnlyZ(t0.x, t0.y);
        var instaPick = naiPickAndAssign("T", [t0], instaLu, "nades.ai инста", false, "now", npZoneAt(instaLu.to.x, instaLu.to.y));
        var reserveIntact = (instaPick === null && !t0.nadeTask);

        // 2. Дедупликация целей через assignNade (CT0 уже кидает смок в точку P -> CT1 отказ)
        var ct0 = cts[0], ct1 = cts[1];
        nadeSetNades(ct0, {smoke: 1, flash: 0, he: 0, molly: 0, inc: 0});
        nadeSetNades(ct1, {smoke: 1, flash: 0, he: 0, molly: 0, inc: 0});
        ct0._nplan = [{t:"smoke", m:"now", z:null}];
        ct1._nplan = [{t:"smoke", m:"now", z:null}];
        var tgtP = {x: GEO.A.tEntry.x, y: GEO.A.tEntry.y};
        ct0.x = GEO.A.ctEntry.x; ct0.y = GEO.A.ctEntry.y; ct0.z = navOnlyZ(ct0.x, ct0.y);
        ct1.x = GEO.A.ctEntry.x + 20; ct1.y = GEO.A.ctEntry.y; ct1.z = navOnlyZ(ct1.x, ct1.y);
        var rCt0 = assignNade(ct0, "smoke", tgtP, "тест-дедуп-1", {now:true, lineup:true, from:{x:ct0.x, y:ct0.y}, skipSelfWhy:true, source:"nades_ai", goal:"block_los"});
        var rCt1 = assignNade(ct1, "smoke", {x:tgtP.x + 30, y:tgtP.y + 30}, "тест-дедуп-2", {now:true, lineup:true, from:{x:ct1.x, y:ct1.y}, skipSelfWhy:true, source:"nades_ai", goal:"block_los"});
        var dupRejected = (rCt0.ok === true && rCt1.ok === false);

        // 3. tExec в nadeBrains не упирается в занятого [0] support/molly, а находит свободных игроков
        ts.forEach(function(b){ nadeTaskEnd(b, "clean", 1, true); nadeSetNades(b, emptyNades()); b._nplan = []; });
        var tSup = ts.filter(function(b){ return b.tRole === "support"; })[0] || ts[1];
        var tAwp = ts.filter(function(b){ return b.tRole === "awp"; })[0] || ts[2];
        var tIgl = ts.filter(function(b){ return b.tRole === "igl"; })[0] || ts[3];
        var tEnt = ts.filter(function(b){ return b.tRole === "entry"; })[0] || ts[0];
        tEnt.x = GEO.A.tStage.x; tEnt.y = GEO.A.tStage.y; tEnt.z = navOnlyZ(tEnt.x, tEnt.y);
        tSup.x = GEO.A.tStage.x + 20; tSup.y = GEO.A.tStage.y; tSup.z = navOnlyZ(tSup.x, tSup.y);
        tAwp.x = GEO.A.tStage.x - 20; tAwp.y = GEO.A.tStage.y; tAwp.z = navOnlyZ(tAwp.x, tAwp.y);
        tIgl.x = GEO.A.tStage.x; tIgl.y = GEO.A.tStage.y + 20; tIgl.z = navOnlyZ(tIgl.x, tIgl.y);
        // support уже занят смоком, но у него есть флеш и молотов; запасная флешка у awp, молотов у igl
        nadeSetNades(tSup, {smoke:1, flash:1, he:0, molly:1, inc:0});
        tSup.nadeTask = {type:"smoke", x:GEO.A.ctEntry.x, y:GEO.A.ctEntry.y, until:tick+300, why:"busy-combo", start:tick, exec:true, npm:"exec", site:"A"};
        nadeSetNades(tAwp, {smoke:0, flash:1, he:0, molly:0, inc:0});
        nadeSetNades(tIgl, {smoke:0, flash:0, he:0, molly:1, inc:0});
        tAwp._nplan = [{t:"flash", m:"exec", z:"A"}];
        tIgl._nplan = [{t:"molly", m:"exec", z:"A"}];
        teamTac.T.site = "A"; tPhaseSet(teamTac.T, "execute", "test-exec"); teamTac.T.execStart = tick;
        nadeFlags.tExec = false; nadeFlags.tExecSm = true;
        // Обновим знание о враге на A, чтобы nadeSelfWhyNot не отверг
        var ctA = cts[0]; ctA.x = SITES.A.x; ctA.y = SITES.A.y; ctA.z = SITES.A.z;
        lkpSet("T", ctA.id, SITES.A.x, SITES.A.y, "spotted", SITES.A.z);
        nadeBrains();
        var awpGotFlash = !!(tAwp.nadeTask && tAwp.nadeTask.type === "flash");
        var iglGotMolly = !!(tIgl.nadeTask && isFireNade(tIgl.nadeTask.type));

        // 4. Метаданные goal/source/planEpoch + сброс при смене planEpoch через utilityCoordTick
        var hasMeta = !!(tIgl.nadeTask && tIgl.nadeTask.goal && tIgl.nadeTask.source && tIgl.nadeTask.planEpoch === teamTac.T.planEpoch);
        var oldEpoch = tIgl.nadeTask && tIgl.nadeTask.planEpoch;
        var oldBkey = tIgl.nadeTask && tIgl.nadeTask.bkey;
        teamTac.T.planEpoch = (teamTac.T.planEpoch || 1) + 1;
        if(typeof utilityCoordTick === "function") utilityCoordTick(teamTac.T, teamTac.CT);
        var oldReplacedOrCleared = !tIgl.nadeTask || (tIgl.nadeTask.planEpoch === teamTac.T.planEpoch && tIgl.nadeTask.bkey !== oldBkey);
        tPhaseSet(teamTac.T, "setup", "test-epoch-clear");
        teamTac.T.planEpoch = (teamTac.T.planEpoch || 1) + 1;
        if(typeof utilityCoordTick === "function") utilityCoordTick(teamTac.T, teamTac.CT);
        var epochCleared = oldReplacedOrCleared && !tIgl.nadeTask;

        return {
          reserveIntact: reserveIntact,
          dupRejected: dupRejected,
          awpGotFlash: awpGotFlash,
          iglGotMolly: iglGotMolly,
          hasMeta: hasMeta,
          epochCleared: epochCleared
        };
      })()`);
      console.log(JSON.stringify(out));
    });
    assert.equal(res.reserveIntact, true, "naiPickAndAssign не должен сжигать exec-смок в момент setup/insta");
    assert.equal(res.dupRejected, true, "assignNade должен отклонять дублирующуюся цель другого союзника (utilGoalDup)");
    assert.equal(res.awpGotFlash, true, "nadeBrains tExec должен назначить флешку свободному игроку (awp), минуя занятого support");
    assert.equal(res.iglGotMolly, true, "nadeBrains tExec должен назначить молотов свободному игроку (igl), минуя занятого support");
    assert.equal(res.hasMeta, true, "assignNade должен заполнять goal, source и planEpoch");
    assert.equal(res.epochCleared, true, "utilityCoordTick должен отменять exec-задание при смене planEpoch");
  });

  await t.test("T5.3 (DEF-D09, отметка 9): 3D luPathUnsafe (учёт этажа дыма и врага) и 3D luBehind", async () => {
    const res = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        stepTick();
        var t0 = bots.find(function(b){ return b.team === "T"; });
        var ct0 = bots.find(function(b){ return b.team === "CT"; });
        var bz = navOnlyZ(SITES.A.x, SITES.A.y);
        t0.alive = true; t0.x = SITES.A.x; t0.y = SITES.A.y; t0.z = bz;
        var pFrom = null;
        for(var ai = 0; ai < 16; ai++){
          var a = ai * Math.PI / 8, x = t0.x + Math.cos(a)*240, y = t0.y + Math.sin(a)*240;
          var nv = navAt(x, y, bz);
          if(nv && Math.abs(nv.z - bz) < 30 && hasLOS(t0.x, t0.y, x, y, bz, nv.z)){
            pFrom = {x: x, y: y, z: nv.z}; break;
          }
        }
        if(!pFrom) pFrom = {x: t0.x + 220, y: t0.y, z: bz};
        var BL_T = kvLast("T");
        for(var k in BL_T) delete BL_T[k];
        smokes.length = 0; fires.length = 0;

        // 1. Вражеский смок на ДРУГОМ этаже (+160u) не должен блокировать проход, а на том же этаже должен
        smokes.push({x: (t0.x + pFrom.x)*0.5, y: (t0.y + pFrom.y)*0.5, z: bz + 160, r: 120, team: "CT", born: tick - 50, dur: 18*TICK_HZ, until: tick + 600});
        var smokeOtherFloor = luPathUnsafe(t0, pFrom);
        smokes[0].z = bz;
        var smokeSameFloor = luPathUnsafe(t0, pFrom);
        smokes.length = 0;

        // 2. Враг на другом этаже (без 3D LOS на реальном 2-этажном перепаде) не даёт ложного luPathUnsafe; на одном этаже с LOS — даёт
        var pFoeSame = null;
        var dists = [180, 240, 300, 140];
        for(var di = 0; di < dists.length && !pFoeSame; di++){
          for(var aj = 0; aj < 16; aj++){
            var a2 = aj * Math.PI / 8, fx = pFrom.x + Math.cos(a2)*dists[di], fy = pFrom.y + Math.sin(a2)*dists[di];
            var fnv = navAt(fx, fy, pFrom.z);
            if(fnv && Math.abs(fnv.z - pFrom.z) < 60 && hasLOS(fx, fy, pFrom.x, pFrom.y, fnv.z, pFrom.z)){
              pFoeSame = {x: fx, y: fy, z: fnv.z}; break;
            }
          }
        }
        var foeSameFloor = false;
        if(pFoeSame){
          BL_T[ct0.id] = {x: pFoeSame.x, y: pFoeSame.y, z: pFoeSame.z, tick: tick};
          foeSameFloor = luPathUnsafe(t0, pFrom);
          delete BL_T[ct0.id];
        }
        // Реальный 2-этажный тест: Underpass (z ~ -168) vs верхний этаж над ним (z ~ -48 / +), где 3D hasLOS == false
        var upLo = {x: 1005, y: 1226, z: navOnlyZ(1005, 1226, -168)};
        var pHi = null;
        for(var dHi = 60; dHi <= 260 && !pHi; dHi += 50){
          for(var ak = 0; ak < 16; ak++){
            var ax = upLo.x + Math.cos(ak*Math.PI/8)*dHi, ay = upLo.y + Math.sin(ak*Math.PI/8)*dHi;
            var nzUp = visFloorAt(ax, ay);
            if(nzUp - upLo.z > 100 && !hasLOS(ax, ay, upLo.x, upLo.y, nzUp, upLo.z)){
              pHi = {x: ax, y: ay, z: nzUp}; break;
            }
          }
        }
        var foeOtherFloor = false;
        if(pHi){
          var tSave = {x: t0.x, y: t0.y, z: t0.z};
          t0.x = upLo.x; t0.y = upLo.y; t0.z = upLo.z;
          var upDest = {x: upLo.x + 80, y: upLo.y, z: navOnlyZ(upLo.x + 80, upLo.y, upLo.z)};
          BL_T[ct0.id] = {x: pHi.x, y: pHi.y, z: pHi.z, tick: tick};
          foeOtherFloor = luPathUnsafe(t0, upDest);
          delete BL_T[ct0.id];
          t0.x = tSave.x; t0.y = tSave.y; t0.z = tSave.z;
        }

        // 3. 3D luBehind на многоуровневой зоне Mirage
        routeDrop(t0, "test"); clearPost(t0);
        var midPt3 = GEO.ctMid || {x: t0.x + 150, y: t0.y};
        var mz = navOnlyZ(midPt3.x, midPt3.y);
        var bzSite = navOnlyZ(SITES.B.x, SITES.B.y);
        t0.x = t0.baseX = midPt3.x; t0.y = t0.baseY = midPt3.y; t0.z = mz;
        setPost(t0, {x: SITES.B.x, y: SITES.B.y, z: bzSite}, SITES.B, false, "testpost");
        t0.atPost = false;
        var wpFwd = buildWaypointPath(t0.x, t0.y, mz, SITES.B.x, SITES.B.y, bzSite, t0.team);
        var fSame = (wpFwd && wpFwd.length) ? {x: wpFwd[0][0], y: wpFwd[0][1], z: wpFwd[0][2] != null ? wpFwd[0][2] : navOnlyZ(wpFwd[0][0], wpFwd[0][1], mz)} : {x: SITES.B.x, y: SITES.B.y, z: bzSite};
        var fBack = {x: T_SPAWN.x, y: T_SPAWN.y, z: navOnlyZ(T_SPAWN.x, T_SPAWN.y)};
        var behindForward = luBehind(t0, fSame);
        var behindSpawn = luBehind(t0, fBack);

        return {
          smokeOtherFloor: smokeOtherFloor,
          smokeSameFloor: smokeSameFloor,
          foeOtherFloor: foeOtherFloor,
          foeSameFloor: foeSameFloor,
          behindForward: behindForward,
          behindSpawn: behindSpawn
        };
      })()`);
      console.log(JSON.stringify(out));
    });
    assert.equal(res.smokeOtherFloor, false, "Вражеский смок на другом этаже (+160u) не должен делать путь к лайнапу опасным");
    assert.equal(res.smokeSameFloor, true, "Вражеский смок на том же этаже должен делать путь опасным");
    assert.equal(res.foeOtherFloor, false, "Враг на другом этаже без 3D LOS не должен триггерить luPathUnsafe");
    assert.equal(res.foeSameFloor, true, "Враг с реальным 3D LOS должен триггерить luPathUnsafe");
    assert.equal(res.behindForward, false, "Точка прямо перед ботом не должна считаться luBehind");
    assert.equal(res.behindSpawn, true, "Точка у T_SPAWN при цели B должна считаться luBehind");
  });

  await t.test("T5.4 (DEF-D10): кэш-хит NADE_TICK, безопасный runupTick, 3D exuLanded и адаптация exuReassign/exuTick", async () => {
    const res = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        stepTick();
        var ts = bots.filter(function(b){ return b.team === "T"; });
        var b0 = ts[0], b1 = ts[1];

        // 1. NADE_TICK при кэш-хите + раздельный бюджет exec
        var az = navOnlyZ(GEO.A.tStage.x, GEO.A.tStage.y);
        NADE_TICK.t = -1; NADE_TICK.n = 0;
        nadeSolve("smoke", GEO.A.tStage.x, GEO.A.tStage.y, az, GEO.A.ctEntry.x, GEO.A.ctEntry.y, false, false);
        var firstN = NADE_TICK.n;
        tick++;
        NADE_TICK.t = -1; NADE_TICK.n = 0;
        nadeSolve("smoke", GEO.A.tStage.x, GEO.A.tStage.y, az, GEO.A.ctEntry.x, GEO.A.ctEntry.y, false, false);
        var cachedN = NADE_TICK.n;
        var execBudgetOk = (typeof nadeBudgetLeft === "function") && (NADE_TICK.t = tick, NADE_TICK.n = 1, nadeBudgetLeft(true) === true && nadeBudgetLeft(false) === false);

        // 2. runupTick при проскоке НЕ сносит чужой пост важнее (plantspot)
        nadeTaskEnd(b0, "clean", 1, true);
        clearPost(b0);
        b0.x = b0.baseX = SITES.A.x + 120; b0.y = b0.baseY = SITES.A.y; b0.z = SITES.A.z;
        b0.state = "patrol";
        b0.planting = true;
        setPost(b0, {x: SITES.A.x, y: SITES.A.y, z: SITES.A.z}, SITES.A, true, "plantspot");
        b0.planting = false;
        var fakeTask = {
          type:"smoke", x:GEO.A.ctEntry.x, y:GEO.A.ctEntry.y,
          from:{x: SITES.A.x, y: SITES.A.y},
          runPh:"go", runStart:{x: SITES.A.x - 100, y: SITES.A.y}, runEnd:{x: SITES.A.x + 50, y: SITES.A.y},
          runT0: tick - 500, runMin: 0, runOwn: true,
          runR:{dir:[1, 0], speed:200, walk:false, jump:false, yaw:0, pitch:-20, strength:1, err:0},
          until: tick + 200, start: tick - 500, why: "test-runup"
        };
        b0.nadeTask = fakeTask;
        runupTick(b0, fakeTask);
        var postKept = !!(b0.post && b0.post.tag === "plantspot");

        // 3. 3D exuLanded: совпадение (x,y), но отличие по z (> NADE_LEVEL_TOL) -> failed
        var E = exuCur();
        var itemId = ++E.n;
        var tz = navOnlyZ(GEO.A.ctEntry.x, GEO.A.ctEntry.y);
        E.items[itemId] = {id: itemId, type:"smoke", x:GEO.A.ctEntry.x, y:GEO.A.ctEntry.y, z: tz, site:"A", owner:b0.id, crit:true, state:"flying", at:tick, re:0};
        exuLanded({exu: itemId, x: GEO.A.ctEntry.x, y: GEO.A.ctEntry.y, z: tz + 160}, false);
        var wrongFloorFailed = (E.items[itemId].state === "failed");

        // 4. exuReassign через assignNade + адаптация при отсутствии резервного смока
        ts.forEach(function(b){ b.alive = true; nadeTaskEnd(b, "clean", 1, true); clearPost(b); nadeSetNades(b, emptyNades()); b._nplan = []; });
        smokes.length = 0; nadesInAir.length = 0;
        teamTac.T.site = "A"; teamTac.T.phase = "setup"; teamTac.T.planEpoch = 2;
        var luA = naiLineupsBy("T", "A", "exec", "smoke")[0];
        // У резервного b1 есть смок, он не lurker и не carrier
        b1.tRole = "support";
        bomb.state = "carried"; bomb.carrier = b0; b0.tRole = "entry";
        b1.x = luA.from.x + 25; b1.y = luA.from.y; b1.z = navOnlyZ(b1.x, b1.y);
        nadeSetNades(b1, {smoke: 1, flash: 0, he: 0, molly: 0, inc: 0});
        b1._nplan = [{t:"smoke", m:"exec", z:"A"}];
        // Дадим b1 личную non-exec задачу, которую preempt-переназначение должно отодвинуть в очередь
        assignNade(b1, "flash", {x: SITES.A.x, y: SITES.A.y}, "pre-flash-test", {now:true, skipSelfWhy:true}); // 0 flash -> откажет; дадим 1 flash
        nadeSetNades(b1, {smoke: 1, flash: 1, he: 0, molly: 0, inc: 0});
        assignNade(b1, "flash", {x: SITES.A.x, y: SITES.A.y}, "pre-flash-test", {now:true, skipSelfWhy:true});
        var itRe = {id: ++E.n, type:"smoke", x:luA.to.x, y:luA.to.y, z:navOnlyZ(luA.to.x, luA.to.y), from:{x:luA.from.x, y:luA.from.y}, why:"тест-переназнач", site:"A", owner:ts[2].id, crit:true, state:"failed", at:tick, re:0};
        E.items[itRe.id] = itRe;
        var reOk = exuReassign(itRe, teamTac.T);
        var reHasGoal = !!(reOk && b1.nadeTask && b1.nadeTask.type === "smoke" && b1.nadeTask.goal && b1.nadeTask.planEpoch === 2);

        // Теперь проверим адаптацию exuTick при полном провале (нет смоков в команде): it.done=true, exuGate=go, компенсационная флешка
        ts.forEach(function(b){ nadeTaskEnd(b, "clean2", 1, true); nadeSetNades(b, emptyNades()); b._nplan = []; });
        var tFl = ts[3]; tFl.tRole = "awp";
        tFl.x = GEO.A.tStage.x; tFl.y = GEO.A.tStage.y; tFl.z = navOnlyZ(tFl.x, tFl.y);
        nadeSetNades(tFl, {smoke: 0, flash: 1, he: 0, molly: 0, inc: 0});
        tFl._nplan = [{t:"flash", m:"exec", z:"A"}];
        E.items = {};
        var itFail = {id: ++E.n, type:"smoke", x:luA.to.x, y:luA.to.y, z:navOnlyZ(luA.to.x, luA.to.y), from:{x:luA.from.x, y:luA.from.y}, why:"провал-смока", site:"A", owner:ts[2].id, crit:true, state:"failed", at:tick, re:1};
        E.items[itFail.id] = itFail;
        exuTick(teamTac.T);
        var gateOpenAfterFail = exuGate(teamTac.T).go && !!itFail.done;
        var compFlashAssigned = !!(tFl.nadeTask && tFl.nadeTask.type === "flash");

        return {
          firstN: firstN,
          cachedN: cachedN,
          execBudgetOk: execBudgetOk,
          postKept: postKept,
          wrongFloorFailed: wrongFloorFailed,
          reOk: reOk,
          reHasGoal: reHasGoal,
          gateOpenAfterFail: gateOpenAfterFail,
          compFlashAssigned: compFlashAssigned
        };
      })()`);
      console.log(JSON.stringify(out));
    });
    assert.ok(res.firstN >= 1, "Первый вызов nadeSolve должен списывать бюджет");
    assert.equal(res.cachedN, 0, "Кэш-хит nadeSolve не должен тратить NADE_TICK.n");
    assert.equal(res.execBudgetOk, true, "Раздельный бюджет exec должен разрешать >1 подбора в тик");
    assert.equal(res.postKept, true, "runupTick при проскоке не должен сносить чужой важный пост plantspot");
    assert.equal(res.wrongFloorFailed, true, "exuLanded при ошибке по этажу (> NADE_LEVEL_TOL) должен помечать гранату failed");
    assert.equal(res.reOk, true, "exuReassign должен переназначать смок свободному резерву");
    assert.equal(res.reHasGoal, true, "exuReassign должен проходить через assignNade и заполнять goal/planEpoch");
    assert.equal(res.gateOpenAfterFail, true, "При невозможности замены критичного смока exuTick должен открывать exuGate");
    assert.equal(res.compFlashAssigned, true, "При провале критичного смока без резерва exuTick должен выдавать компенсирующую флешку выхода");
  });

  await t.test("T5.5 (Отметки 2 и 15, обе карты): Mirage A Split раскидка/резерв и прогон Ancient full-buy", async () => {
    const mirageRes = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        var allTacs = (typeof T_TACTICS !== "undefined" && T_TACTICS) || (MAP.tactics && MAP.tactics.tTactics) || [];
        var splitA = allTacs.filter(function(x){ return x.site === "A" && x.style === "split"; })[0];
        if(splitA && typeof labSet === "function") labSet({ tTac: splitA.id });
        freshMatch(5);
        var ts = bots.filter(function(b){ return b.team === "T"; });
        var cts = bots.filter(function(b){ return b.team === "CT"; });
        roundNum = 4;
        ts.forEach(function(b, idx){
          equipmentSetPrimary(b, null); damageSetArmor(b, false); damageSetArmorHp(b, 0); damageSetHelmet(b, false);
          nadeSetNades(b, emptyNades());
          economySetMoney(b, [4300, 4900, 5400, 4700, 6000][idx % 5]);
        });
        cts.forEach(function(b){
          equipmentSetPrimary(b, null); damageSetArmor(b, false); damageSetArmorHp(b, 0);
          nadeSetNades(b, emptyNades()); economySetMoney(b, 5000);
        });
        buyPhase();
        chooseTactic();
        teamEco.T._tnp = null;
        ts.forEach(function(b, idx){
          equipmentSetPrimary(b, null); damageSetArmor(b, false); damageSetArmorHp(b, 0); damageSetHelmet(b, false);
          nadeSetNades(b, emptyNades());
          economySetMoney(b, [4300, 4900, 5400, 4700, 6000][idx % 5]);
          npRoundStart(b);
        });
        ts.forEach(function(b, idx){ buyForPlayer(b, "full", idx); });
        if(typeof teamNadeTopUp === "function") teamNadeTopUp("T", "full");
        var boughtTSmokes = ts.reduce(function(s, b){ return s + (b.nades.smoke || 0); }, 0);
        var execReserveInit = 0;
        ts.forEach(function(b){ (b._nplan || []).forEach(function(it){ if(it.t === "smoke" && it.m === "exec") execReserveInit++; }); });

        var throws = [];
        var execTasksSeen = 0, metaMissing = 0;
        simEvOn("throwNade", function(ph, A, res){
          if(ph === "out" && res && A && A[0] && A[0].team === "T") throws.push({t: tick, id: A[0].id, type: A[1], why: A[5]});
        });
        while(roundState === "freeze") stepTick();
        var setupEndSmokes = null;
        for(var i = 0; i < 3000 && roundState === "live"; i++){
          stepTick();
          if(i === 512){ // 8с live
            setupEndSmokes = ts.reduce(function(s, b){ return s + (b.alive ? (b.nades.smoke || 0) : 0); }, 0);
          }
          ts.forEach(function(b){
            if(b.alive && b.nadeTask){
              if(b.nadeTask.exec || b.nadeTask.npm === "exec") execTasksSeen++;
              if(!b.nadeTask.goal || !b.nadeTask.source) metaMissing++;
            }
          });
        }
        var smokeThrows = throws.filter(function(x){ return x.type === "smoke"; }).length;
        return {
          boughtTSmokes: boughtTSmokes,
          execReserveInit: execReserveInit,
          setupEndSmokes: setupEndSmokes,
          execTasksSeen: execTasksSeen,
          smokeThrows: smokeThrows,
          allThrows: throws.length,
          metaMissing: metaMissing
        };
      })()`);
      console.log(JSON.stringify(out));
    });
    assert.ok(mirageRes.boughtTSmokes >= 3, `На Mirage A Split должно покупаться >=3 смоков, сейчас ${mirageRes.boughtTSmokes}`);
    assert.ok(mirageRes.execReserveInit >= 2, `Должно быть >=2 смоков в резерве exec, сейчас ${mirageRes.execReserveInit}`);
    assert.ok(mirageRes.setupEndSmokes >= 2, `После 8с сетапа exec-смоки не должны быть сожжены (${mirageRes.setupEndSmokes})`);
    assert.ok(mirageRes.execTasksSeen > 0 && mirageRes.allThrows >= 2, `В Mirage A Split должны назначаться и бросаться командные гранаты (execTasks=${mirageRes.execTasksSeen}, throws=${mirageRes.allThrows})`);
    assert.equal(mirageRes.metaMissing, 0, "Каждое назначенное nadeTask должно содержать goal и source");

    const ancientRes = withBuiltCore("ancient", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        var ts = bots.filter(function(b){ return b.team === "T"; });
        var cts = bots.filter(function(b){ return b.team === "CT"; });
        roundNum = 4;
        ts.concat(cts).forEach(function(b){
          equipmentSetPrimary(b, null); damageSetArmor(b, false); damageSetArmorHp(b, 0);
          nadeSetNades(b, emptyNades()); economySetMoney(b, 5000);
        });
        buyPhase();
        var throws = 0, metaMissing = 0;
        simEvOn("throwNade", function(ph, A, res){ if(ph === "out" && res && A && A[0]) throws++; });
        while(roundState === "freeze") stepTick();
        for(var i = 0; i < 1500 && roundState === "live"; i++){
          stepTick();
          bots.forEach(function(b){
            if(b.alive && b.nadeTask && (!b.nadeTask.goal || !b.nadeTask.source)) metaMissing++;
          });
        }
        return {
          tSmokes: ts.reduce(function(s, b){ return s + (b.nades.smoke||0); }, 0),
          throws: throws,
          metaMissing: metaMissing
        };
      })()`);
      console.log(JSON.stringify(out));
    });
    assert.equal(ancientRes.metaMissing, 0, "На Ancient все nadeTask должны иметь goal и source");
    assert.ok(ancientRes.throws >= 1, `На Ancient full-buy боты должны бросать гранаты, сейчас ${ancientRes.throws}`);
  });
});
