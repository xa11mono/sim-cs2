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

test("Фаза 4A: planEpoch, формация C4, SiteCoverageGuard, probeInfo, TASK_PROP/rebal, ambush/knife", async (t) => {
  const br = await chromium.launch({ viewport: { width: 1280, height: 720 } });
  const pg = await openSim(br, MIRAGE_SIM);
  try {
    await t.test("T4A.1 (AD-07, DEF-D05): версионирование planEpoch и полный сброс при переколе tSetSite", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(1);
        while(tick < 1100) stepTick();
        var tt = teamTac.T;
        var hasEpoch0 = typeof tt.planEpoch === "number" && tt.planEpoch >= 1;
        var e0 = tt.planEpoch || 0;
        var b = bots.find(function(o){ return o.alive && o.team === "T"; });
        var oldSite = tt.site === "A" ? "A" : "B";
        var newSite = oldSite === "A" ? "B" : "A";
        tt.site = oldSite;
        // Назначаем эпохально-зависимую задачу, посты и подзадачи старого сайта
        setPost(b, {x: b.x + 20, y: b.y, z: b.z}, {x: b.x + 200, y: b.y, z: b.z}, true, "take" + oldSite);
        b._shift = {round: roundNum, site: oldSite, pt: {x: b.x, y: b.y, z: b.z}, look: null, name: "test"};
        b._lurkPlan = {round: roundNum, site: oldSite, via: [], stage: "X", entry: "Y", name: "test"};
        b._midFlank = {round: roundNum, site: oldSite};
        b._clr = {round: roundNum, site: oldSite, list: ["A"], i: 0, arr: 0};
        b._takeAt = {nm: "Ramp", round: roundNum, arr: 0};
        taskSetProbeLock(b, tick + 200);
        var aliveBefore = taskAlive(b);
        var prevTask = b._task ? Object.assign({}, b._task) : null;

        tSetSite(tt, newSite);

        var e1 = tt.planEpoch || 0;
        // Искусственно проверим taskAlive на старой эпохе
        var fakeOldTask = {tag: "take" + oldSite, tb: "take" + oldSite, lv: 5, t0: tick, t: tick, round: roundNum, epoch: e0};
        b._task = fakeOldTask;
        var staleEpochAlive = taskAlive(b);
        return {
          hasEpoch0: hasEpoch0,
          e0: e0,
          e1: e1,
          epochIncremented: e1 > e0,
          aliveBefore: aliveBefore,
          postAfterRecall: b.post ? b.post.tag : null,
          shiftAfter: b._shift,
          lurkAfter: b._lurkPlan,
          midFlankAfter: b._midFlank,
          clrAfter: b._clr,
          takeAtAfter: b._takeAt,
          probeLockAfter: b._probeLock,
          staleEpochAlive: staleEpochAlive,
          taskEpochStored: prevTask ? prevTask.epoch : undefined
        };
      })()`));
      assert.ok(res.hasEpoch0, "teamTac.T.planEpoch должен инициализироваться числом >= 1");
      assert.ok(res.epochIncremented, "tSetSite должен увеличивать teamTac.T.planEpoch");
      assert.equal(res.taskEpochStored, res.e0, "b._task.epoch должен фиксировать текущую эпоху плана");
      assert.equal(res.staleEpochAlive, false, "taskAlive должен возвращать false для задачи из старой planEpoch");
      assert.equal(res.postAfterRecall, null, "Пост take<oldSite> должен сбрасываться при tSetSite");
      assert.equal(res.shiftAfter, null, "_shift старого сайта должен сбрасываться при tSetSite");
      assert.equal(res.lurkAfter, null, "_lurkPlan старого сайта должен сбрасываться при tSetSite");
      assert.equal(res.midFlankAfter, null, "_midFlank должен сбрасываться при tSetSite");
      assert.equal(res.clrAfter, null, "_clr должен сбрасываться при tSetSite");
      assert.equal(res.takeAtAfter, null, "_takeAt должен сбрасываться при tSetSite");
      assert.ok(!res.probeLockAfter, "_probeLock должен сбрасываться при tSetSite");
    });

    await t.test("T4A.2 (DEF-D04, отметки 3/6): носитель C4 не бежит первым впереди команды в execute/rush", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(2);
        while(tick < 1100) stepTick();
        var tt = teamTac.T;
        var ts = bots.filter(function(o){ return o.alive && o.team === "T"; });
        var entry = ts.find(function(o){ return o.tRole === "entry"; }) || ts[0];
        var carrier = ts.find(function(o){ return o !== entry && o.tRole !== "lurker"; }) || ts[1];
        if(bomb.carrier !== carrier){
          bomb.state = "carried"; bomb.carrier = carrier;
        }
        // Переходим в execute rush (execStart давно, поэтому cLeft мал и !hasNearAlly)
        tt.phase = "execute";
        tt.site = "B";
        tt.execStart = tick - 60;
        tt.tac = Object.assign({}, tt.tac, {setupEnd: 0});
        // Разместим остальных T на выходе (B Apartments / T_SPAWN), carrier ближе к входу
        var sitePt = SITES.B;
        var g = GEO.B;
        var appPt = zonePoint("B Apartments", sitePt) || T_SPAWN;
        var entryPt = zonePoint("B Site", sitePt) || g.tEntry;
        var nvC = navAt(g.tEntry.x, g.tEntry.y, 0) || navAt(appPt.x, appPt.y, 0);
        carrier.x = nvC ? g.tEntry.x : appPt.x;
        carrier.y = nvC ? g.tEntry.y : appPt.y;
        carrier.z = nvC ? navFloorZ(nvC, carrier.x, carrier.y) : appPt.z;
        ts.forEach(function(o){
          if(o === carrier) return;
          var nvO = navAt(T_SPAWN.x, T_SPAWN.y, 0);
          o.x = T_SPAWN.x; o.y = T_SPAWN.y;
          o.z = nvO ? navFloorZ(nvO, o.x, o.y) : T_SPAWN.z;
          o.post = null; o.nadeTask = null; o._sawEnemy = false;
        });
        carrier.post = null; carrier.planting = false;
        // Сделаем cLeft ~ cWalk + 5 (<= cWalk + 8, но > cWalk + 2): до фикса carrier ставил сольный plantspot первым
        var ppt = entryPt;
        var cw = evalTravel(carrier, ppt, {padSec: PLANT_TICKS/TICK_HZ + 5}).sec;
        roundStartTick = tick - Math.round((ROUND_TIME_SEC - (cw + 5)) * TICK_HZ);
        roundStartTime = simTime - (ROUND_TIME_SEC - (cw + 5));
        tBrain();
        var carrierTag = carrier.post ? carrier.post.tag : null;
        // Также проверим не-rush при отсутствующей wave2 для carrier === entry
        carrier.tRole = "entry";
        tt.wave2 = false;
        var K = {tt: tt, site: SITES.B, ts: ts};
        var readyNoWave2 = execRoleReady(carrier, K, 10, false, carrier, function(){ return false; });
        return {carrierTag: carrierTag, readyNoWave2: readyNoWave2};
      })()`));
      assert.notEqual(res.carrierTag, "plantspot", "При живых тиммейтах без поддержки на сайте носитель C4 не должен ставить сольный plantspot первым");
      assert.equal(res.readyNoWave2, false, "При !rush и !wave2 носитель C4 (даже с tRole=entry) не должен выходить первым до wave2");
    });

    await t.test("T4A.3 (DEF-D01, DEF-D02, отметка 11): probeInfo и SiteCoverageGuard / ctRoleNow", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(3);
        while(tick < 1100) stepTick();
        // 1) Тест DEF-D01: найдём комбинацию roundNum/matchNum, при которой hashRand > INFO_GO
        var b = bots.find(function(o){ return o.alive && o.team === "CT"; });
        var oldRound = roundNum, oldMatch = matchNum;
        var foundR = -1;
        for(var r = 1; r < 200; r++){
          var h = hashRand(r*7919 + matchNum*131 + b.id.charCodeAt(b.id.length-1)*37);
          if(h > 0.72){ foundR = r; break; }
        }
        roundNum = foundR > 0 ? foundR : 17;
        b.post = null; b.nadeTask = null; b._sawEnemy = false;
        b.x = CT_SPAWN.x; b.y = CT_SPAWN.y;
        teamTac.CT.early = {st: 1, z: null, on: false};
        if(teamTac.CT._earlyR) teamTac.CT._earlyR = {k: matchNum + ":" + roundNum, P: {}};
        b.tRole = "rotator";
        ctEarlyPeek(b, null);
        var postAfterReject = b.post ? b.post.tag : null;
        roundNum = oldRound; matchNum = oldMatch;

        // 2) Тест DEF-D02: наличие ctSiteCoverage/ctSiteCanLeave и запрет оголять единственный сайт B (середина живого раунда)
        var hasCovFn = typeof ctSiteCoverage === "function";
        var hasCanLeaveFn = typeof ctSiteCanLeave === "function";
        roundState = "live";
        roundStartTick = tick - 15 * TICK_HZ;
        var cts = bots.filter(function(o){ return o.alive && o.team === "CT"; });
        // Разместим только 1 CT (b0) на B, остальных 4 на A
        var b0 = cts[0];
        b0.tRole = "anchorB"; b0.post = null;
        b0.x = SITES.B.x; b0.y = SITES.B.y; b0.z = SITES.B.z;
        for(var i = 1; i < cts.length; i++){
          cts[i].tRole = i === 1 ? "anchorA" : "rotator";
          cts[i].post = null;
          cts[i].x = SITES.A.x; cts[i].y = SITES.A.y; cts[i].z = SITES.A.z;
        }
        teamTac.CT.call = null; teamTac.CT.saving = false;
        if(teamTac.CT._roleTake){ teamTac.CT._roleTake.sh = {}; teamTac.CT._roleTake.by = {}; }
        var covBefore = hasCovFn ? ctSiteCoverage() : null;
        var canLeaveSolo = hasCanLeaveFn ? ctSiteCanLeave(b0, "B", "A") : null;
        // Также проверим ctRoleNow vs ctRoleRead
        var hasRoleNow = typeof ctRoleNow === "function";
        return {
          postAfterReject: postAfterReject,
          hasCovFn: hasCovFn,
          hasCanLeaveFn: hasCanLeaveFn,
          hasRoleNow: hasRoleNow,
          covBefore: covBefore,
          canLeaveSolo: canLeaveSolo
        };
      })()`));
      assert.notEqual(res.postAfterReject, "probeInfo", "При жребии > INFO_GO ctEarlyPeek не должен оставлять на боте post='probeInfo'");
      assert.ok(res.hasCovFn, "Должна существовать функция ctSiteCoverage()");
      assert.ok(res.hasCanLeaveFn, "Должна существовать функция ctSiteCanLeave(b, fromSite, toSite)");
      assert.ok(res.hasRoleNow, "Должна существовать единая функция ctRoleNow(b)");
      assert.equal(res.canLeaveSolo, false, "Единственный защитник на B без подтверждённого колла на A не должен получать разрешение уйти с B");
    });

    await t.test("T4A.4 (DEF-D06, DEF-D08): конечный срок rebal, декларативный TASK_PROP и откат при отказе setPost", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(4);
        while(tick < 1100) stepTick();
        var b = bots.find(function(o){ return o.alive && o.team === "T"; });
        b._rebal = {round: roundNum, t: tick, by: b.id, fwd: false, fx: b.x, fy: b.y, pt: {x: b.x, y: b.y}, look: null, tag: "rebalB"};
        var rebalKeep = taskKeepUntil(b, "rebalB");
        var isRebalFinite = Number.isFinite(rebalKeep) && rebalKeep > tick;

        // Проверка TASK_LEVEL: ambush не должен быть на уровне боя (9)
        var ambLv = taskLevel("ambush");
        var contactLv = taskLevel("contact");

        // Проверка TASK_PROP: наличие epochBound и всех ожидаемых свойств
        var propEpoch = taskProp("takeA", "epochBound");
        var propPie = taskProp("defuse", "pieBusy");

        // Ставим приоритет contact и долгий taskKeep, затем проверяем setPostRenew на low-lvl repos:fallback
        clearPost(b);
        setPost(b, {x: b.x, y: b.y, z: b.z}, null, true, "contact");
        taskKeep(b, tick + 120, "contact");
        var keepBefore = b._taskKeep && b._taskKeep.contact ? b._taskKeep.contact : 0;
        var resRenew = setPostRenew(b, "fallback", {x: b.x + 10, y: b.y, z: b.z}, null, true, "repos:fallback");
        var keepAfter = b._taskKeep && b._taskKeep.contact ? b._taskKeep.contact : 0;
        var tagAfter = b.post ? b.post.tag : null;
        return {
          rebalKeep: rebalKeep,
          isRebalFinite: isRebalFinite,
          ambLv: ambLv,
          contactLv: contactLv,
          propEpoch: propEpoch,
          propPie: propPie,
          resRenewOk: resRenew ? resRenew.ok : null,
          keepBefore: keepBefore,
          keepAfter: keepAfter,
          tagAfter: tagAfter
        };
      })()`));
      assert.ok(res.isRebalFinite, `taskKeepUntil('rebalB') должен быть конечным (получено: ${res.rebalKeep})`);
      assert.ok(res.ambLv < res.contactLv, `ambush (lv=${res.ambLv}) должен быть ниже contact (lv=${res.contactLv})`);
      assert.equal(res.propEpoch, true, "taskProp('takeA', 'epochBound') должен возвращать true");
      assert.equal(res.propPie, true, "taskProp('defuse', 'pieBusy') должен возвращать true");
      assert.equal(res.resRenewOk, false, "setPostRenew для repos:fallback не должен перебивать contact");
      assert.equal(res.tagAfter, "contact", "При отказе setPostRenew текущий пост contact сохраняется");
      assert.equal(res.keepAfter, res.keepBefore, "При отказе setPostRenew предыдущий taskKeep должен восстанавливаться");
    });

    await t.test("T4A.5 (DEF-C13): защита ambush от knifeTick и разблокировка ambushHoldFire при проходе без страховки", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(5);
        while(tick < 1100) stepTick();
        var ct = bots.find(function(o){ return o.alive && o.team === "CT"; });
        var foe = bots.find(function(o){ return o.alive && o.team === "T"; });
        // Заставим только 1 CT остаться в живых (нет напарников), foe далеко в спавне T для проверки knifeTick
        bots.forEach(function(o){ if(o.team === "CT" && o !== ct) o.alive = false; if(o.team === "T" && o !== foe) o.alive = false; });
        var spB = zonePoint("B Site", SITES.B) || SITES.B;
        ct.state = "patrol"; ct.curSpeed = 200; ct._knU = 0.0001; ct._knife = false;
        ct.primary = "m4a1"; ct._sawEnemy = false; ct.planting = false; ct.defusing = false; ct.nadeTask = null; ct._fc = false; ct._reloading = false;
        ct.x = spB.x; ct.y = spB.y; ct.z = spB.z;
        ct.post = {x: spB.x, y: spB.y, z: spB.z, tag: "holdB"};
        ct.atPost = false;
        ct._amb = {round: roundNum, site: "B", ph: "wait", t: tick - 30, n: 1, sawT: tick};
        foe.x = T_SPAWN.x; foe.y = T_SPAWN.y; foe.z = T_SPAWN.z; foe.facing = 0; foe._sawEnemy = false;
        // 1) knifeTick не должен переключать на нож в активном ambush
        knifeTick(ct);
        var hasKnifeInAmb = !!ct._knife;

        // 2) Соло-якорь (нет живых союзников рядом): при враге в упор без засвета (foe спиной) при активной засаде
        ct.post = {x: spB.x, y: spB.y, z: spB.z, tag: "ambush"};
        foe.x = ct.x + 150; foe.y = ct.y; foe.z = ct.z;
        foe.facing = 0; // смотрит от ct (+X), так что враг не видел ct, но ct видит врага в упор и один на стороне
        if(foe.mem) foe.mem = {};
        if(teamIntel && teamIntel.T){ teamIntel.T.last = {}; }
        var holdSoloWait = ambushHoldFire(ct, foe);
        // Также ph="ambush" + враг в обход без напарников (n=1) на средней дистанции
        ct._amb.ph = "ambush";
        var holdSoloPass = ambushHoldFire(ct, foe);
        return {hasKnifeInAmb: hasKnifeInAmb, holdSoloWait: holdSoloWait, holdSoloPass: holdSoloPass};
      })()`));
      assert.equal(res.hasKnifeInAmb, false, "knifeTick не должен доставать нож при активном ambush");
      assert.equal(res.holdSoloWait, false, "Без прикрытия союзников ambushHoldFire не должен молча пропускать врага спереди/в упор");
    });

    await t.test("T4A.6: интеграционный прогон Mirage 1200 тиков без ошибок и зависших probeInfo/Infinity", async () => {
      const res = await pg.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true; freshMatch(7);
        var errs = [];
        try {
          for(var i = 0; i < 1200; i++) stepTick();
        } catch(e) { errs.push(String(e)); }
        var infKeep = bots.some(function(b){
          return b._task && !Number.isFinite(taskKeepUntil(b, b._task.tag));
        });
        return {
          errs: errs,
          tick: tick,
          roundNum: roundNum,
          epoch: teamTac.T ? teamTac.T.planEpoch : null,
          infKeep: infKeep
        };
      })()`));
      assert.deepEqual(res.errs, []);
      assert.equal(res.infKeep, false, "taskKeepUntil не должен возвращать Infinity в обычном раунде");
      assert.ok(typeof res.epoch === "number" && res.epoch >= 1, "В обычном раунде должен быть валидный planEpoch");
    });
  } finally {
    await br.close();
  }
});
