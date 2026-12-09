"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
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

test("Фаза 4B: MapControl, DEF-D04/D08, DEF-D07/RISK-09, 3D holdSpot/retake, адаптивный постплант", async (t) => {
  const br = await chromium.launch({ viewport: { width: 1280, height: 720 } });
  const pg = await openSim(br, MIRAGE_SIM);
  try {
    await t.test("T4B.1 (DEF-D03, отметка 12): честный siteAssess сквозь дым, перекол на пустой B и удержание lurker", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(11);
        while(tick < 1100) stepTick();
        roundState = "live";
        var ts = bots.filter(function(o){ return o.alive && o.team === "T"; });
        var cts = bots.filter(function(o){ return o.alive && o.team === "CT"; });
        // 1) Союзник T на B + дым прямо между ним и центром B: не должно быть ложного confirmed: true при непрочеканных подходах
        var t0 = ts[0];
        t0.x = SITES.B.x + 150; t0.y = SITES.B.y; t0.z = SITES.B.z; t0._sawEnemy = false;
        bots.forEach(function(c){
          if(c.team !== "CT" || !c.alive) return;
          c.x = SITES.A.x; c.y = SITES.A.y; c.z = SITES.A.z;
          lkpSet("T", c.id, SITES.A.x, SITES.A.y, "spotted", SITES.A.z);
          intelPush("T", {type:"spotted", id:c.id, x:SITES.A.x, y:SITES.A.y, z:SITES.A.z});
        });
        CLEARZ.T = {};
        smokes.push({x: SITES.B.x + 75, y: SITES.B.y, z: SITES.B.z, r: 144, born: tick, dur: 18*TICK_HZ, until: tick + 400, team: "CT"});
        var assessSmoked = siteAssess("T", "B");
        smokes.pop();

        // 2) Союзник на пустом B без дыма, высокий bO (>= 0.9) в beliefT: перекол A -> B не должен блокироваться bO < 0.9
        teamTac.T.site = "A"; teamTac.T.phase = "setup"; teamTac.T._clrReb = false; teamTac.T.rebound = false;
        teamTac.T.planEpoch = teamTac.T.planEpoch || 1;
        teamTac.T.takeAssign = null;
        if(teamTac.T._irpo !== undefined) teamTac.T._irpo = true;
        var carrier = ts[1];
        bomb.state = "carried"; bomb.carrier = carrier;
        carrier.x = SITES.B.x + 220; carrier.y = SITES.B.y; carrier.z = SITES.B.z;
        // Накачаем belief на B (например > 1.2) при фактическом знании всех живых CT у A
        if(typeof BELIEF !== "undefined" && BELIEF.T && BZ.siteNear && BZ.siteNear.B){
          BZ.siteNear.B.forEach(function(zi){ BELIEF.T[zi] = 0.6; });
        }
        t0.x = SITES.B.x; t0.y = SITES.B.y; t0.z = SITES.B.z;
        roundStartTime = simTime - 20;
        roundStartTick = tick - 20*TICK_HZ;
        tBrain();
        var siteAfterSwitch = teamTac.T.site;

        // 3) lurkerBrain после перекола на занятый B не уводит игрока, стоящего на B, на A
        var lurkBot = t0;
        lurkBot.tRole = "lurker";
        lurkBot.x = SITES.B.x; lurkBot.y = SITES.B.y; lurkBot.z = SITES.B.z;
        lurkBot.post = null; lurkBot._lurkPlan = {round: roundNum, site: "B", via: [], stage: SITES.B, entry: GEO.B.tEntry, name: "test"};
        teamTac.T.site = "B"; teamTac.T.rebound = true;
        lurkerBrain(lurkBot, teamTac.T, "A");
        var lurkLeftB = !!(lurkBot._lurkPlan && lurkBot._lurkPlan.site === "A") || (lurkBot.post && /lurkA/.test(lurkBot.post.tag || ""));
        return {assessSmoked: assessSmoked, siteAfterSwitch: siteAfterSwitch, lurkLeftB: lurkLeftB};
      })()`));
      assert.equal(res.assessSmoked.confirmed, false, "При дыме на B и непроверенных подходах siteAssess не должен ставить confirmed: true");
      assert.equal(res.siteAfterSwitch, "B", `При allyTook на пустом B и bO>=0.9 перекол на B должен выполняться (получено ${res.siteAfterSwitch})`);
      assert.equal(res.lurkLeftB, false, "После перекола на пустой B игрок на B не должен уводиться lurkerBrain на A");
    });

    await t.test("T4B.2 (DEF-D04, DEF-D08): сброс defUntil, свойства TASK_PROP и защита taskKeep/probeLock", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(12);
        while(tick < 1100) stepTick();
        var tt = teamTac.T;
        var oldSite = tt.site === "A" ? "A" : "B";
        var newSite = oldSite === "A" ? "B" : "A";
        tt.defUntil = tick + 600;
        tSetSite(tt, newSite);
        var defUntilAfter = tt.defUntil;

        var checks = {
          antidefBlind: taskProp("antidefuse", "blindCoverBusy"),
          stopplantBlind: taskProp("stopplant", "blindCoverBusy"),
          ambushPie: taskProp("ambush", "pieBusy"),
          ambushShift: taskProp("ambush", "shiftHoldBusy"),
          clutchStrafe: taskProp("clutch", "holdStrafeSkip"),
          bombwatchShift: taskProp("bombwatch", "shiftHoldBusy")
        };

        // Защита _probeLock в tProbes при отказе setPost на занятом plantspot
        var ts = bots.filter(function(o){ return o.alive && o.team === "T"; });
        var pb = ts[0], bu = ts[1];
        pb.x = SITES.A.x; pb.y = SITES.A.y; pb.z = SITES.A.z;
        bu.x = SITES.A.x + 80; bu.y = SITES.A.y; bu.z = SITES.A.z;
        clearPost(bu);
        bu.planting = true;
        setPost(bu, {x: bu.x, y: bu.y, z: bu.z}, null, true, "plantspot");
        bu.planting = false;
        taskSetProbeLock(bu, 0);
        // Поставим pb активную _probe с buddy = bu.id и вызовем tProbes (или аналогичный сценарий)
        var oldLurk = pb._probe;
        pb._probe = {round: roundNum, key: "A", pt: {x: pb.x, y: pb.y}, ph: 1, buddy: bu.id, t: tick};
        tProbes(tt, ts);
        var buProbeLockAfterRefuse = bu._probeLock || 0;

        // Проверка setPostRenew вместо taskKeep(0) для sound.js / repos:coverblind
        clearPost(bu);
        setPost(bu, {x: bu.x, y: bu.y, z: bu.z}, null, true, "contact");
        taskKeep(bu, tick + 180, "contact");
        var keepBefore = bu._reposUntil;
        var resSound = setPostRenew(bu, "sound", {x: bu.x + 20, y: bu.y, z: bu.z}, {x: bu.x + 200, y: bu.y, z: bu.z}, true, "repos:coverblind");
        var keepAfter = bu._reposUntil;
        return {
          defUntilAfter: defUntilAfter,
          checks: checks,
          buProbeLockAfterRefuse: buProbeLockAfterRefuse,
          resSoundOk: resSound.ok,
          keepBefore: keepBefore,
          keepAfter: keepAfter
        };
      })()`));
      assert.equal(res.defUntilAfter, null, "tSetSite должен сбрасывать tt.defUntil = null");
      assert.equal(res.checks.antidefBlind, true, "antidefuse должен быть в blindCoverBusy");
      assert.equal(res.checks.stopplantBlind, true, "stopplant должен быть в blindCoverBusy");
      assert.equal(res.checks.ambushPie, true, "ambush должен быть в pieBusy");
      assert.equal(res.checks.ambushShift, true, "ambush должен быть в shiftHoldBusy");
      assert.equal(res.checks.clutchStrafe, true, "clutch должен быть в holdStrafeSkip");
      assert.equal(res.checks.bombwatchShift, true, "bombwatch должен быть в shiftHoldBusy");
      assert.equal(res.buProbeLockAfterRefuse, 0, "При отказе setPost для probePair не должен ставиться _probeLock");
      assert.equal(res.resSoundOk, false);
      assert.equal(res.keepAfter, res.keepBefore, "setPostRenew должен сохранять _reposUntil при отказе арбитра");
    });

    await t.test("T4B.3 (DEF-D07, RISK-09): tSaveWant со временем, endgame меньшинство, _egWait и RISK-09 guard", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(13);
        while(tick < 1100) stepTick();
        roundState = "live";
        var ts = bots.filter(function(o){ return o.team === "T"; });
        var cts = bots.filter(function(o){ return o.team === "CT"; });
        // 1) tSaveWant: 1 живой T с AWP на T_SPAWN (далеко от обоих сайтов), 4 живых CT все замечены (unknown === 0), но осталось 3 с (поставить нельзя!)
        ts.forEach(function(o, i){ o.alive = (i === 0); if(i === 0){ o.primary = "AWP"; o.money = 0; o.x = T_SPAWN.x; o.y = T_SPAWN.y; o.z = T_SPAWN.z; } });
        cts.forEach(function(o, i){ o.alive = (i < 4); if(o.alive){ o.x = SITES.A.x; o.y = SITES.A.y; o.z = SITES.A.z; lkpSet("T", o.id, o.x, o.y, "spotted", o.z); } });
        bomb.state = "carried"; bomb.carrier = ts[0];
        var wantSaveLate = tSaveWant([ts[0]], 1, 4, 3, SITES.A);

        // 2) endgameBrain при меньшинстве CT (1 CT vs 2 T) снимает старый endhunt
        cts.forEach(function(o, i){ o.alive = (i === 0); });
        ts.forEach(function(o, i){ o.alive = (i < 2); });
        cts[0].post = {x: cts[0].x, y: cts[0].y, z: cts[0].z, tag: "endhunt"};
        endgameBrain();
        var tagMinorityCT = cts[0].post ? cts[0].post.tag : null;

        // 3) egWaitPartner сбрасывает _egWait после 6с ожидания
        var b0 = ts[0], b1 = ts[1];
        b0.x = SITES.A.x; b0.y = SITES.A.y; b0.z = SITES.A.z;
        b1.x = SITES.A.x + 400; b1.y = SITES.A.y; b1.z = SITES.A.z;
        b0._egWait = {round: roundNum, t: tick - 7*TICK_HZ, pt: {x: b0.x, y: b0.y}};
        var waitRet = egWaitPartner(b0, [b0, b1], {x: SITES.A.x - 100, y: SITES.A.y});
        var waitCleared = b0._egWait === null;

        // 4) RISK-09: spot: null в b._egC не роняет endgameBrain()
        ts.forEach(function(o, i){ o.alive = (i < 4); });
        cts.forEach(function(o, i){ o.alive = (i === 0); });
        lkpSet("T", cts[0].id, cts[0].x, cts[0].y, "spotted", cts[0].z);
        if(teamIntel.T && teamIntel.T.sig) teamIntel.T.sig.push({type:"spotted", id:cts[0].id, x:cts[0].x, y:cts[0].y, z:cts[0].z, tick:tick});
        ts[0]._egC = {gk: "nullspot", round: roundNum, spot: null, look: {x: cts[0].x, y: cts[0].y}};
        var risk09Ok = true;
        try {
          endgameBrain();
        } catch(e) { risk09Ok = String(e); }
        return {wantSaveLate: wantSaveLate, tagMinorityCT: tagMinorityCT, waitRet: waitRet, waitCleared: waitCleared, risk09Ok: risk09Ok};
      })()`));
      assert.equal(res.wantSaveLate, true, "tSaveWant не должен отменять сейв по unknown===0, если времени на плант не хватает");
      assert.notEqual(res.tagMinorityCT, "endhunt", "endgameBrain должен снимать endhunt у CT в меньшинстве");
      assert.equal(res.waitRet, false);
      assert.equal(res.waitCleared, true, "egWaitPartner должен сбрасывать b._egWait после таймаута");
      assert.equal(res.risk09Ok, true, `RISK-09: spot:null в _egC не должен ронять endgameBrain (${res.risk09Ok})`);
    });

    await t.test("T4B.4 (DEF-D07): 3D holdSpot, отказ setPost в holdGroup и 3D этаж в retakePost", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(14);
        while(tick < 1100) stepTick();
        roundState = "live";
        var ts = bots.filter(function(o){ return o.alive && o.team === "T"; });
        var b1 = ts[0], b2 = ts[1];
        b1.x = SITES.A.x + 120; b1.y = SITES.A.y; b1.z = SITES.A.z;
        b2.x = SITES.A.x + 160; b2.y = SITES.A.y; b2.z = SITES.A.z;
        var hSpot = holdSpot(b1, {key: "t4b_z", center: SITES.A, rArea: 280, rMin: 120, rMax: 340, must: [SITES.A], mates: [], anyFrom: true});
        var hasZ = !!(hSpot && hSpot.pt && typeof hSpot.pt.z === "number" && Number.isFinite(hSpot.pt.z));

        // Проверка holdGroup: при отказе setPost(b1) точка не должна уходить в chosen и блокировать b2
        clearPost(b1); clearPost(b2);
        b1.x = SITES.A.x + 140; b1.y = SITES.A.y; b1.z = SITES.A.z;
        b2.x = SITES.A.x + 140; b2.y = SITES.A.y; b2.z = SITES.A.z;
        b1._hTask = null; b2._hTask = null;
        var bestForB2Alone = holdSpot(b2, {key: "t4b_grp", center: SITES.A, rArea: 280, rMin: 120, rMax: 340, must: [SITES.A], mates: [], anyFrom: true, gap: OWN_LINE_GAP});
        b1.planting = true;
        setPost(b1, {x: b1.x, y: b1.y, z: b1.z}, null, true, "plantspot");
        b1.planting = false;
        holdGroup([b1, b2], {key: "t4b_grp", center: SITES.A, rArea: 280, rMin: 120, rMax: 340, must: [SITES.A], anyFrom: true}, "postplant:hold");
        var b2Chosen = b2._hTask ? {x: b2._hTask.pt.x, y: b2._hTask.pt.y} : null;
        var b2TookSameBest = !!(b2Chosen && bestForB2Alone && Math.hypot(b2Chosen.x - bestForB2Alone.pt.x, b2Chosen.y - bestForB2Alone.pt.y) < 5);

        // Проверка 3D-этажа в retakePost WS: бот в Underpass (z=-168) прямо под B Short (z=-48) не должен фиксировать waitAt
        var ct = bots.find(function(o){ return o.alive && o.team === "CT"; });
        bomb.state = "planted"; bomb.site = "B";
        bomb.x = SITES.B.x; bomb.y = SITES.B.y; bomb.z = SITES.B.z;
        bomb.plantTick = tick - 60;
        var bpPt = {x: bomb.x, y: bomb.y, z: bomb.z, site: "B"};
        var bShortAp = zonePoint("B Short", SITES.B) || {x: 820, y: 500, z: -48};
        bomb.retake = {phase: "gather", approaches: [bShortAp], assign: {}, waitAt: {}, entryId: "-"};
        bomb.retake.assign[ct.id] = 0;
        ct.retakeRole = "cover";
        // Поставим ct чуть ближе к бомбе по 2D, но на нижнем этаже Underpass (z=-168 vs -48)
        ct.baseX = ct.x = (bShortAp.x + bpPt.x) * 0.5;
        ct.baseY = ct.y = (bShortAp.y + bpPt.y) * 0.5;
        ct.z = -168;
        retakePost(ct, [ct]);
        var waitAtWrongFloor = !!(bomb.retake.waitAt && bomb.retake.waitAt[ct.id]);
        return {hasZ: hasZ, zVal: hSpot && hSpot.pt ? hSpot.pt.z : null, b2TookSameBest: b2TookSameBest, waitAtWrongFloor: waitAtWrongFloor};
      })()`));
      assert.equal(res.hasZ, true, `holdSpot должен возвращать pt.z числом (получено ${res.zVal})`);
      assert.equal(res.b2TookSameBest, true, "При отказе setPost для первого бота holdGroup не должен блокировать его точку в chosen для второго");
      assert.equal(res.waitAtWrongFloor, false, "retakePost не должен фиксировать WS[b.id], если бот на другом этаже (Underpass под B Short)");
    });

    await t.test("T4B.5 (DEF-D13, отметка 13): адаптивный ppProGroup при огне и распределение antidefuse при dfGo==='all'", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(15);
        while(tick < 1100) stepTick();
        roundState = "live";
        var ts = bots.filter(function(o){ return o.alive && o.team === "T"; });
        var ct = bots.find(function(o){ return o.alive && o.team === "CT"; });
        bomb.state = "planted"; bomb.site = "A";
        bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = SITES.A.z;
        bomb.plantTick = tick - 200;
        var bp0 = {x: bomb.x, y: bomb.y, z: bomb.z};
        var Z = ppProZone(bp0, "A");
        var reassignedOnFire = false;
        if(Z && Z.spots && Z.spots.length >= 2){
          var key = roundNum + ":" + Math.round(Z.x) + "," + Math.round(Z.y);
          var t0 = ts[0];
          t0._ppPro = {key: key, i: 0};
          var sp0 = Z.spots[0];
          fires.push({x: sp0.x, y: sp0.y, z: bp0.z || 0, type: "molly", born: tick, until: tick + 400});
          ppProGroup([t0], bp0, "A", "postplant:pro");
          fires.pop();
          reassignedOnFire = !!(t0._ppPro && t0._ppPro.i !== 0);
        }

        // Распределение antidefuse при 4 живых T у сайта и звуке настоящего дефуза (dfGo === "all")
        bomb.explodeTick = tick + 40*TICK_HZ;
        ts.forEach(function(o, idx){
          o.alive = idx < 4;
          if(o.alive){
            o.tRole = ["entry","support","awp","igl"][idx];
            o.x = SITES.A.x + 120 + idx*35; o.y = SITES.A.y + 40; o.z = SITES.A.z;
            o.baseX = o.x; o.baseY = o.y;
            o.post = null; o._adSpot = null; o.planting = false; o._flee = null;
            o._defuseHeard = tick - 60; o._defuseStart = tick - 60; o._defuseCont = tick;
            o.know = o.know || {}; o.know.defuseT = tick;
          }
        });
        ct.alive = true; ct.x = bomb.x; ct.y = bomb.y; ct.z = bomb.z; ct.defusing = true;
        teamTac.T._adCommit = null; teamTac.T._defLate = null; teamTac.T._dfRead = null;
        teamTac.T.phase = "postplant";
        bots.forEach(function(b){ if(b.team === "T" && b.alive){ b.heardSound = {x: bomb.x, y: bomb.y, z: bomb.z, tick: tick, kind: "defuse"}; } });
        var K = {
          ts: ts.filter(function(o){ return o.alive; }),
          tt: teamTac.T,
          site: SITES.A,
          g: GEO.A,
          other: "B",
          lurker: null,
          plantPt: bp0,
          pick: function(roles){ return this.ts.filter(function(o){ return roles.indexOf(o.tRole) >= 0; }); }
        };
        tBrainPostplant(K);
        var adCount = ts.filter(function(o){ return o.alive && o.post && o.post.tag === "antidefuse"; }).length;
        return {hasZone: !!Z, reassignedOnFire: reassignedOnFire, adCount: adCount};
      })()`));
      assert.equal(res.hasZone, true, "На Mirage A должна существовать зона ppProZone");
      assert.equal(res.reassignedOnFire, true, "ppProGroup должен переназначать игрока со спота, охваченного огнём");
      assert.ok(res.adCount >= 1 && res.adCount <= 2, `При 4 живых T на antidefuse должно идти 1–2 игрока, не все 4 (получено ${res.adCount})`);
    });

    await t.test("T4B.6: интеграционный прогон Mirage 1200 тиков без ошибок", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(17);
        var errs = [];
        try {
          for(var i = 0; i < 1200; i++) stepTick();
        } catch(e) { errs.push(String(e)); }
        return {errs: errs, tick: tick, roundNum: roundNum};
      })()`));
      assert.deepEqual(res.errs, []);
      assert.equal(res.tick, 1200);
    });
  } finally {
    await br.close();
  }
});
