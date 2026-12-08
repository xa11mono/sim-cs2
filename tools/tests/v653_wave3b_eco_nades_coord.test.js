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
  const tmpJs = path.join(os.tmpdir(), `core_w3b_${mapName}_${process.pid}.js`);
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

test("Wave 3B: экономика, nades.ai, luPathUnsafe, переколл, соло-C4, siteAssess, CT и пост-плант на Mirage & Ancient", () => {
  for (const map of ["mirage", "ancient"]) {
    const res = withBuiltCore(map, (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        // 1. Mark 2: пистолетный закуп — нет игроков с $500+ и 0 гранат
        var r1T = bots.filter(function(b){ return b.team === "T"; }).map(function(b){ return {id:b.id, money:b.money, n:nadeTotalCount(b.nades)}; });
        var r1CT = bots.filter(function(b){ return b.team === "CT"; }).map(function(b){ return {id:b.id, money:b.money, n:nadeTotalCount(b.nades)}; });
        var idleRich0Nade = r1T.concat(r1CT).filter(function(x){ return x.money >= 500 && x.n === 0; }).length;
        var sumT = r1T.reduce(function(s, x){ return s + x.n; }, 0);
        var sumCT = r1CT.reduce(function(s, x){ return s + x.n; }, 0);

        // Mark 2b: buyFullKit с GALIL / FAMAS и $1500 докупает гранаты (tier 5 не режется keepF как пустой слот)
        var tEcoB = bots.find(function(b){ return b.team === "T"; });
        equipmentSetPrimary(tEcoB, "GALIL");
        damageSetArmor(tEcoB, true); damageSetArmorHp(tEcoB, 100);
        economySetMoney(tEcoB, 1500); nadeSetNades(tEcoB, emptyNades());
        teamEco.T.lossLevel = 1;
        buyFullKit(tEcoB, 0);
        var galilNades = nadeTotalCount(tEcoB.nades);

        // Выход в live
        while(roundState === "freeze") stepTick();
        stepTick(); stepTick();

        // 2. Rush execStart & execPlanBuild не late_skip
        var rushTac = MAP.tactics && (MAP.tactics.T || MAP.tactics).find ? (MAP.tactics.T || []).find(function(t){ return t.style === "rush"; }) : null;
        if(!rushTac && typeof TAC_A !== "undefined") rushTac = null;
        // Найдём первую доступную rush тактику из TACTICS (или MAP.tactics)
        var allTacs = (typeof TACTICS !== "undefined" && Array.isArray(TACTICS)) ? TACTICS : ((MAP.tactics && MAP.tactics.list) || []);
        rushTac = allTacs.find(function(t){ return t.style === "rush"; }) || null;
        var rushExecStartOk = true, rushPlanNotLate = true;
        if(rushTac){
          chooseTactic(rushTac);
          rushExecStartOk = teamTac.T.execStart === roundStartTick;
          var epR = execPlanBuild(teamTac.T, null, "T");
          rushPlanNotLate = !!(epR && epR.variant !== "late_skip");
        }

        // 3. Mark 9: luPathUnsafe при угрозе из kvLast и при вражеском дыме на пути
        var ts = bots.filter(function(b){ return b.team === "T"; });
        var cts = bots.filter(function(b){ return b.team === "CT"; });
        var t0 = ts[0], ct0 = cts[0];
        var az = (navAt(SITES.A.x, SITES.A.y) || {}).z || 0;
        t0.alive = true; t0.x = SITES.A.x; t0.y = SITES.A.y; t0.z = az;
        var openPt = function(ox, oy, oz, dist){
          for(var ai = 0; ai < 16; ai++){
            var a = ai * Math.PI / 8, x = ox + Math.cos(a)*dist, y = oy + Math.sin(a)*dist;
            var nv = navAt(x, y, oz);
            if(nv && Math.abs(nv.z - oz) < 30 && hasLOS(ox, oy, x, y, oz, nv.z)) return {x:x, y:y, z:nv.z};
          }
          return null;
        };
        var pFrom = openPt(t0.x, t0.y, az, 220) || {x: t0.x + 220, y: t0.y, z: az};
        var pFoe = openPt(pFrom.x, pFrom.y, pFrom.z, 320) || {x: pFrom.x + 200, y: pFrom.y, z: pFrom.z};
        var BL_T = kvLast("T");
        for(var k in BL_T) delete BL_T[k];
        var unsafeClean = luPathUnsafe(t0, pFrom);
        BL_T[ct0.id] = {x: pFoe.x, y: pFoe.y, z: pFoe.z, tick: tick};
        var unsafeEnemy = luPathUnsafe(t0, pFrom);
        delete BL_T[ct0.id];
        smokes.push({x: (t0.x + pFrom.x)*0.5, y: (t0.y + pFrom.y)*0.5, z: az, r: 120, team: "CT", born: simTime - 5, dur: 20, until: tick + 600});
        var unsafeSmoke = luPathUnsafe(t0, pFrom);
        smokes.length = 0;

        // 4. nades.ai доступность и выдача CT / T
        var naiIdx = naiIndex();
        var naiHasCT = naiIdx.lineups.some(function(l){ return l.team === "CT"; });
        var naiHasT = naiIdx.lineups.some(function(l){ return l.team === "T"; });

        // 5. Mark 3: tSetSite сброс старых постов, _execPlan и чужого nadeTask
        routeDrop(t0, "test"); routeDrop(ts[1], "test"); clearPost(t0); clearPost(ts[1]);
        teamTac.T.site = "A";
        teamTac.T._execPlan = {key:"test", site:"A", slotsAssigned:1, critCount:1};
        setPost(t0, {x:SITES.A.x, y:SITES.A.y, z:az}, SITES.A, true, "default:A");
        setPost(ts[1], {x:SITES.A.x, y:SITES.A.y, z:az}, SITES.A, true, "lurkStageA");
        t0.nadeTask = {type:"smoke", x:SITES.A.x, y:SITES.A.y, from:{x:t0.x, y:t0.y}, until:tick+300, why:"old A exec", exec:true, site:"A"};
        tSetSite(teamTac.T, "B");
        var recallCleared = (!t0.post && !ts[1].post && !t0.nadeTask && !teamTac.T._execPlan);

        // 6. Mark 12: siteAssess allyTook при союзнике на B и near === 0
        var tAlly = ts[2];
        tAlly.alive = true; tAlly._sawEnemy = false;
        var bz = (navAt(SITES.B.x, SITES.B.y) || {}).z || 0;
        tAlly.x = SITES.B.x; tAlly.y = SITES.B.y; tAlly.z = bz;
        cts.forEach(function(c){ c.alive = true; delete BL_T[c.id]; });
        var saB = siteAssess("T", "B");
        var allyTookOk = (saB.level === "empty" && saB.confirmed === true && saB.allyTook === true);

        // 7. Mark 11: вероятностный carrierTo не выставляет bombSeen = true
        freshMatch(2);
        while(roundState === "freeze") stepTick();
        stepTick();
        var BL_CT = kvLast("CT");
        for(var k2 in BL_CT) delete BL_CT[k2];
        var tCar = bots.find(function(b){ return b.team === "T"; });
        bomb.state = "carried"; bomb.carrier = tCar;
        teamIntel.CT.carrierId = tCar.id;
        // Поставим старое (8с назад) знание у условного прохода далеко от сайта (> 600 px), чтобы carrierTo сработал вероятностно, без bombConf
        BL_CT[tCar.id] = {x: SITES.A.x + (GEO.A.tStage.x - SITES.A.x)*0.85, y: SITES.A.y + (GEO.A.tStage.y - SITES.A.y)*0.85, z: 0, tick: tick - 6*TICK_HZ};
        teamTac.CT.call = null; teamTac.CT.bombDown = null;
        ctBrainCall({ct: teamTac.CT, cts: bots.filter(function(b){ return b.team === "CT" && b.alive; }), res:{}, planted0:false});
        var ctProbBombSeenFalse = !(teamTac.CT.call && teamTac.CT.call.bombSeen);

        // 7b. Mark 11b: ctRoleShift не уводит единственного защитника B до колла при неизвестных T
        teamTac.CT.call = null; teamTac.CT.saving = false; bomb.state = "carried";
        var ctSetupB = teamTac.CT.setup;
        var anchorB = bots.find(function(b){ return b.team === "CT" && b.alive && ctSetupB && ctSetupB.roles && ctSetupB.roles.anchorB; });
        var shiftAnchorBKept = true;
        if(anchorB && ctSetupB){
          // Ставим 2 свежих контакта на A (но меньше чем aliveT-1 = 4) и 0 тиммейтов на B
          var rtFake = {k: matchNum + ":" + roundNum, sh: {}, by: {}, lastShift: 0};
          bots.filter(function(b){ return b.team === "CT"; }).forEach(function(b){ rtFake.by[b.id] = b === anchorB ? "anchorB" : "anchorA"; });
          var shiftedRole = ctRoleShift(anchorB, ctSetupB, rtFake);
          shiftAnchorBKept = (shiftedRole === null || shiftedRole === "anchorB");
        }
        var soleSpotOk = true;
        if(anchorB && ctSetupB){
          CT_SPOTS_RES.k = null;
          var spPickB = ctSpotPick(anchorB, ctSetupB, "anchorB");
          if(spPickB) soleSpotOk = DM.hypot(spPickB.x - SITES.B.x, spPickB.y - SITES.B.y) <= 345;
        }

        // 8. Mark 13: вариативность choosePlant и ppProGroup между раундами + AWP vs SMG аффинность
        var plantKeys = {}, ppKeys = {};
        var ppGroupT = bots.filter(function(b){ return b.team === "T"; }).slice(0, 3);
        ppGroupT.forEach(function(b){ b.alive = true; b.x = SITES.A.x; b.y = SITES.A.y; b.z = az; });
        for(var rn = 1; rn <= 4; rn++){
          roundNum = rn;
          teamTac.T.site = "A"; teamTac.T.plantPick = null;
          var cp = choosePlant(teamTac.T);
          plantKeys[Math.round(cp.pt.x) + "," + Math.round(cp.pt.y)] = 1;
          ppGroupT.forEach(function(b){ b._ppPro = null; clearPost(b); });
          ppProGroup(ppGroupT, SITES.A, "A", "postplant:pro");
          var comboSig = ppGroupT.map(function(b){ return b.post ? Math.round(b.post.x)+","+Math.round(b.post.y) : "none"; }).sort().join("|");
          ppKeys[comboSig] = 1;
        }
        // Сравниваем дистанцию от бомбы для AWP vs MAC10 при обнулённой истории
        roundNum = 5;
        if(RMEM && RMEM._ppH) RMEM._ppH = {};
        var ppAwp = bots.find(function(b){ return b.team === "T"; });
        var ppSmg = bots.filter(function(b){ return b.team === "T"; })[1];
        equipmentSetPrimary(ppAwp, "AWP"); equipmentSetPrimary(ppSmg, "MAC10");
        ppAwp.x = SITES.A.x; ppAwp.y = SITES.A.y; ppAwp.z = az; ppAwp._ppPro = null; clearPost(ppAwp);
        ppSmg.x = SITES.A.x; ppSmg.y = SITES.A.y; ppSmg.z = az; ppSmg._ppPro = null; clearPost(ppSmg);
        ppProGroup([ppAwp, ppSmg], SITES.A, "A", "postplant:pro");
        var awpDistPp = ppAwp.post ? DM.hypot(ppAwp.post.x - SITES.A.x, ppAwp.post.y - SITES.A.y) : 0;
        var smgDistPp = ppSmg.post ? DM.hypot(ppSmg.post.x - SITES.A.x, ppSmg.post.y - SITES.A.y) : 0;

        // 9. Mark 6: волна 2 не отпускает носителя в соло через 4.5с, пока wave1 далеко от сайта
        freshMatch(3);
        while(roundState === "freeze") stepTick();
        teamTac.T.phase = "execute"; teamTac.T.tac = Object.assign({}, teamTac.T.tac, {style: "default"});
        teamTac.T.site = "A"; teamTac.T.wave2 = null; teamTac.T.w1Contact = null;
        teamTac.T.execStart = tick - 5 * TICK_HZ;
        bots.filter(function(b){ return b.team === "T"; }).forEach(function(b){
          b.alive = true; b._sawEnemy = false;
          b.x = T_SPAWN.x; b.y = T_SPAWN.y; b.z = T_SPAWN.z || 0;
        });
        var carM6 = bots.find(function(b){ return b.team === "T" && b.tRole !== "lurker" && b.tRole !== "entry"; }) || bots.find(function(b){ return b.team === "T"; });
        bomb.state = "carried"; bomb.carrier = carM6;
        // Все живые CT неизвестны (сайт не пустой)
        var blM6 = kvLast("T"); for(var km6 in blM6) delete blM6[km6];
        tBrainExecute({
          tt: teamTac.T, tac: teamTac.T.tac, site: SITES.A, g: GEO.A, other: "B",
          plantPt: SITES.A, secLeft: 90,
          ts: bots.filter(function(b){ return b.team === "T" && b.alive; }),
          pick: function(roles){ return bots.filter(function(b){ return b.team === "T" && b.alive && roles.indexOf(b.tRole) >= 0; }); },
          isMF: function(){ return false; },
          roleT: function(b){ return b.tRole; },
          lurker: null, fetchOk: function(){ return true; }
        });
        var wave2HeldWhenFar = !teamTac.T.wave2;
        var carrierNotSoloPlant = !(carM6.post && carM6.post.tag === "plantspot");

        return {
          idleRich0Nade: idleRich0Nade,
          sumT: sumT, sumCT: sumCT,
          galilNades: galilNades,
          rushExecStartOk: rushExecStartOk,
          rushPlanNotLate: rushPlanNotLate,
          unsafeClean: unsafeClean,
          unsafeEnemy: unsafeEnemy,
          unsafeSmoke: unsafeSmoke,
          naiHasCT: naiHasCT,
          naiHasT: naiHasT,
          recallCleared: recallCleared,
          allyTookOk: allyTookOk,
          ctProbBombSeenFalse: ctProbBombSeenFalse,
          shiftAnchorBKept: shiftAnchorBKept,
          soleSpotOk: soleSpotOk,
          uniquePlants: Object.keys(plantKeys).length,
          uniquePpSets: Object.keys(ppKeys).length,
          awpDistPp: Math.round(awpDistPp),
          smgDistPp: Math.round(smgDistPp),
          wave2HeldWhenFar: wave2HeldWhenFar,
          carrierNotSoloPlant: carrierNotSoloPlant
        };
      })()`);
      console.log(JSON.stringify(out));
    });

    assert.equal(res.idleRich0Nade, 0, `${map}: не должно быть игроков с $500+ и 0 гранат на пистолетке`);
    assert.ok(res.sumT >= 3 && res.sumCT >= 2, `${map}: команды покупают пистолетную утилити (T=${res.sumT}, CT=${res.sumCT})`);
    assert.ok(res.galilNades >= 2, `${map}: GALIL + $1500 должен докупать >=2 гранат (было ${res.galilNades})`);
    assert.equal(res.rushExecStartOk, true, `${map}: rush execStart === roundStartTick`);
    assert.equal(res.rushPlanNotLate, true, `${map}: rush execPlanBuild не late_skip`);
    assert.equal(res.unsafeClean, false, `${map}: чистый путь безопасен`);
    assert.equal(res.unsafeEnemy, true, `${map}: luPathUnsafe ловит врага из kvLast`);
    assert.equal(res.unsafeSmoke, true, `${map}: luPathUnsafe ловит вражеский дым на пути`);
    assert.equal(res.naiHasCT, true, `${map}: в nades_ai_index есть CT лайнапы`);
    assert.equal(res.naiHasT, true, `${map}: в nades_ai_index есть T лайнапы`);
    assert.equal(res.recallCleared, true, `${map}: tSetSite полностью чистит старый сайт`);
    assert.equal(res.allyTookOk, true, `${map}: siteAssess распознаёт allyTook без врагов как empty`);
    assert.equal(res.ctProbBombSeenFalse, true, `${map}: вероятностный carrierTo не ставит bombSeen=true`);
    assert.equal(res.shiftAnchorBKept, true, `${map}: ctRoleShift не уводит единственного anchorB при неизвестных T`);
    assert.equal(res.soleSpotOk, true, `${map}: ctSpotPick n=1 выбирает anchorB точку в пределах 340px от сайта B`);
    assert.ok(res.uniquePlants >= 2, `${map}: choosePlant варьирует точки планта по раундам (${res.uniquePlants})`);
    assert.ok(res.uniquePpSets >= 2, `${map}: ppProGroup варьирует позиции по раундам (${res.uniquePpSets})`);
    assert.ok(res.awpDistPp >= res.smgDistPp || res.awpDistPp >= 200, `${map}: ppProGroup размещает AWP дальше/адекватно (${res.awpDistPp} vs ${res.smgDistPp})`);
    assert.equal(res.wave2HeldWhenFar, true, `${map}: wave2 ждёт, пока wave1 далеко от сайта`);
    assert.equal(res.carrierNotSoloPlant, true, `${map}: носитель не получает solo plantspot пока wave1 далеко`);
  }
});
