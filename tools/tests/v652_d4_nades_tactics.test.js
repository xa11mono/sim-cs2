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
  const tmpJs = path.join(os.tmpdir(), `core_d4_${mapName}_${process.pid}.js`);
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

test("D4.1: Индекс nades_ai_index.json на Mirage и Ancient (схема, provenance, размеры, molly/inc, combos)", () => {
  for (const map of ["mirage", "ancient"]) {
    const p = path.join(ROOT, "data/maps", map, "nades_ai_index.json");
    assert.ok(fs.existsSync(p), `Missing index: ${p}`);
    const sz = fs.statSync(p).size;
    assert.ok(sz > 50000 && sz < 700000, `${map} index size out of expected bounds: ${sz}`);
    const idx = JSON.parse(fs.readFileSync(p, "utf8"));
    assert.ok(idx.schema === "nades-ai-runtime-v2" || idx.schema === "nades-ai-runtime-v1", `${map} unexpected schema: ${idx.schema}`);
    assert.equal(idx.map, map);
    assert.ok(idx.sourceSha && idx.map3dSha);
    assert.ok(idx.lineups.length >= 450, `${map} lineups too few: ${idx.lineups.length}`);
    assert.ok(idx.combos.length >= 100, `${map} combos too few: ${idx.combos.length}`);

    const badTeamMol = idx.lineups.filter(l => (l.team === "CT" && l.type === "molly" && !l.pickupOnly) || (l.team === "T" && l.type === "inc" && !l.pickupOnly));
    assert.equal(badTeamMol.length, 0, `${map} cross-side fire nade without pickupOnly`);
    assert.ok(idx.lineups.some(l => l.runup && l.runup.speed > 8), `${map} missing runup throws`);
    assert.ok(idx.combos.some(c => Array.isArray(c.partial) && c.partial.length > 0), `${map} missing partial combo variants`);
  }
});

test("D4.2: Замена static DELAY (F7) в brain-t-phases.js на событийную execRoleReady", () => {
  const src = fs.readFileSync(path.join(ROOT, "engine/bot/brain-t-phases.js"), "utf8");
  assert.ok(!src.includes("var DELAY = {entry:0, awp:40, support:20, igl:90}"), "Static DELAY must be removed (F7)");
  assert.ok(src.includes("function execRoleReady("), "execRoleReady must exist");
});

test("D4.3: Полная интеграция в движке Mirage & Ancient (DEF_POS_CATALOG, OPP_MEM, E3, execPlanBuild, CT гипотезы + изоляция)", () => {
  for (const map of ["mirage", "ancient"]) {
    const res = withBuiltCore(map, (EV) => {
      const out = {};

      // 1. DEF_POS_CATALOG + siteDefCenter
      out.catalog = EV(`(function(){
        freshMatch(11);
        var cat = defPosCatalog();
        var dcA = siteDefCenter("A"), dcB = siteDefCenter("B");
        var diffA = DM.hypot(dcA.x - GEO.A.anchor.x, dcA.y - GEO.A.anchor.y);
        var diffB = DM.hypot(dcB.x - GEO.B.anchor.x, dcB.y - GEO.B.anchor.y);
        return {
          lenA: cat.A.length, lenB: cat.B.length, lenM: cat.M.length,
          losA: cat.A.filter(function(p){ return p.losCount > 0; }).length,
          losB: cat.B.filter(function(p){ return p.losCount > 0; }).length,
          diffA: diffA, diffB: diffB,
          dcAInCat: cat.A.some(function(p){ return Math.hypot(p.x - dcA.x, p.y - dcA.y) < 5; }),
          dcBInCat: cat.B.some(function(p){ return Math.hypot(p.x - dcB.x, p.y - dcB.y) < 5; })
        };
      })()`);

      // 2. OPP_MEM: дедупликация в раунде, факты vs возможности, затухание, сброс при смене сторон
      out.oppmem = EV(`(function(){
        freshMatch(11);
        oppMemReset();
        oppMemObserve("CT", "site_A", true, {site:"A", eco:"buy"});
        oppMemObserve("CT", "site_A", true, {site:"A", eco:"buy"}); // дубль в том же раунде
        var r1 = oppMemRate("CT", "site_A", {site:"A", eco:"buy"});
        oppMemNewRound();
        var afterDecay = oppMemRate("CT", "site_A", {site:"A", eco:"buy"});
        oppMemObserve("CT", "site_A", false, {site:"A", eco:"buy"});
        oppMemNewRound();
        oppMemObserve("CT", "site_A", true, {site:"A", eco:"buy"});
        var r3 = oppMemRate("CT", "site_A", {site:"A", eco:"buy"});
        var hasPct = /%/.test(r3.explain);
        swapSides();
        var afterSwap = oppMemRate("CT", "site_A", {site:"A", eco:"buy"});
        return { r1: r1, afterDecay: afterDecay, r3: r3, hasPct: hasPct, afterSwap: afterSwap };
      })()`);

      // 3. E3 и геометрия гранат (sectorCoverageEval + flashTeammateRisk)
      out.geomE3 = EV(`(function(){
        freshMatch(12);
        while(roundState === "freeze") stepTick();
        var covBefore = sectorCoverageEval("A", "T");
        var pos = covBefore.open[0] || siteDefCenter("A");
        var ent = (pos.losEntries && pos.losEntries[0]) || GEO.A.tEntry;
        var mx = (pos.x + ent.x) / 2, my = (pos.y + ent.y) / 2;
        smokes.push({x: mx, y: my, z: pos.z || 0, born: tick - 100, until: tick + 500, team: "T"});
        var covDuring = sectorCoverageEval("A", "T");
        smokes[smokes.length - 1].until = tick + 40; // < 2.2s -> expiring
        var covExpiring = sectorCoverageEval("A", "T");

        // Проверка flashTeammateRisk + блокировка assignNadeDo по своим в бою (гарантированно видимая точка на сайте A)
        smokes.length = 0;
        var t0 = bots.find(function(b){ return b.team === "T"; });
        var t1 = bots.find(function(b){ return b.team === "T" && b !== t0; });
        t0.alive = true; t1.alive = true;
        var pSite = {x: SITES.A.x, y: SITES.A.y};
        var pEntry = GEO.A.tEntry;
        t0.x = pEntry.x; t0.y = pEntry.y; t0.baseX = pEntry.x; t0.baseY = pEntry.y; t0.z = navAt(pEntry.x, pEntry.y)?.z || 0;
        t1.x = pSite.x; t1.y = pSite.y; t1.baseX = pSite.x; t1.baseY = pSite.y; t1.z = navAt(pSite.x, pSite.y)?.z || 0;
        var dirA = DM.atan2(pEntry.y - pSite.y, pEntry.x - pSite.x);
        var detPt = {x: pSite.x + DM.cos(dirA)*80, y: pSite.y + DM.sin(dirA)*80};
        if(insideSolidWall(detPt.x, detPt.y) || !hasVision(t1.x, t1.y, detPt.x, detPt.y)){ detPt = pEntry; dirA = DM.atan2(pEntry.y - t1.y, pEntry.x - t1.x); }
        t1.facing = dirA;
        t1._sawEnemy = true; t1._nv = null;
        nadeSetNades(t0, {smoke:0, flash:2, he:0, molly:0, inc:0});
        t0.nadeTask = null;
        var rk = flashTeammateRisk(t0, detPt, 60);
        var resAssign = assignNade(t0, "flash", detPt, "тест ослепления своего", {now:true});
        return {
          beforeOpen: covBefore.open.length, beforeRisk: covBefore.residualRisk,
          duringCovered: covDuring.covered.length, duringRisk: covDuring.residualRisk,
          expiringCnt: covExpiring.expiring.length,
          riskSevere: rk.severe, assignOk: resAssign.ok, assignWhy: resAssign.why
        };
      })()`);

      // 4. Причинный планировщик execPlanBuild (полный + неполная утилита + переколл + отмена)
      out.execPlan = EV(`(function(){
        freshMatch(13);
        while(roundState === "freeze") stepTick();
        teamEco.T.roundType = "full";
        var ts = bots.filter(function(b){ return b.team === "T"; });
        ts.forEach(function(b, idx){
          clearPost(b); b.alive = true; b.nadeTask = null; nadeSetNadeQueue(b, null); b._sawEnemy = false; b.planting = false;
          b.x = GEO.A.tStage.x + idx*12; b.y = GEO.A.tStage.y; b.baseX = b.x; b.baseY = b.y;
          nadeSetNades(b, {smoke:1, flash:1, he:0, molly:1, inc:0});
          npRoundStart(b);
        });
        var tacA = T_TACTICS.find(function(t){ return t.site === "A" && t.style !== "fake"; }) || T_TACTICS[0];
        teamTac.T = {tac: tacA, site: "A", phase: "execute", execTick: tick, execStart: tick, seenCT: {A:0, B:0}};
        var planFull = execPlanBuild(teamTac.T, null, "T");

        // Переколл -> exuTick должен снять старую comboId задачу на A
        teamTac.T.site = "B";
        exuTick(teamTac.T);
        var leftoverA = ts.filter(function(b){ return b.nadeTask && b.nadeTask.comboId && b.nadeTask.site === "A"; }).length;

        // Неполная утилита на A (только 2 смока + 1 флешка, 0 молотовых) -> должен выбрать partialVariant
        var cPart = (MAP.nades_ai_index && MAP.nades_ai_index.combos || []).find(function(c){ return c.team === "T" && c.site === "A" && c.partial && c.partial.length; });
        ts.forEach(function(b, idx){
          clearPost(b); b.nadeTask = null; nadeSetNadeQueue(b, null);
          var pt = (cPart && cPart.slots[idx % cPart.slots.length]) ? cPart.slots[idx % cPart.slots.length].from : GEO.A.tStage;
          b.x = pt.x; b.y = pt.y; b.baseX = pt.x; b.baseY = pt.y;
          nadeSetNades(b, {smoke: idx < 2 ? 1 : 0, flash: idx === 2 ? 1 : 0, he:0, molly:0, inc:0});
          npRoundStart(b);
        });
        teamTac.T.site = "A"; teamTac.T.tac = tacA; teamTac.T._execPlan = null;
        var planPartial = execPlanBuild(teamTac.T, null, "T");
        return { planFull: planFull, leftoverA: leftoverA, planPartial: planPartial };
      })()`);

      // 5. Многогипотезная реакция CT + КОНТРФАКТИЧЕСКИЙ ТЕСТ ИЗОЛЯЦИИ
      out.ctHyps = EV(`(function(){
        function runSnapshotWithHiddenT(tacStyle, tacSite){
          freshMatch(14);
          while(roundState === "freeze") stepTick();
          // Ставим фиксированную скрытую тактику T
          teamTac.T = {
            tac: {id: "cf_" + tacStyle + "_" + tacSite, name: "CF", site: tacSite, style: tacStyle, fake: tacSite === "A" ? "B" : "A"},
            site: tacSite, phase: "setup", execTick: tick + 1000, seenCT: {A:0, B:0}
          };
          // Подаём одинаковые легальные наблюдения CT (гранаты на A + активность на B)
          teamTac.CT = {call:null, saving:false, stack:null, setup:teamTac.CT && teamTac.CT.setup};
          teamIntel.CT.nadeSeen = [{x: SITES.A.x, y: SITES.A.y, type: "smoke", tick: tick - 20}, {x: GEO.A.tEntry.x, y: GEO.A.tEntry.y, type: "smoke", tick: tick - 10}];
          var K = {ct: teamTac.CT, cts: bots.filter(function(b){ return b.team === "CT" && b.alive; }), res: {}, planted0: false};
          K.res.A = {site:"A", score:2.1, ev:1.2, count:1.2, est:{seen:0, heard:0}, carrier:false, undefended:false, deaths:0, plant:false, nades:2, obs:true};
          K.res.B = {site:"B", score:1.5, ev:1.0, count:1.0, est:{seen:0, heard:1}, carrier:false, undefended:false, deaths:0, plant:false, nades:0, obs:true};
          ctUpdateHypotheses(K);
          return JSON.stringify({hyps: K.ct.hyps, hypMain: K.ct.hypMain, hypScore: K.ct.hypScore});
        }
        var c1 = runSnapshotWithHiddenT("exec", "A");
        var c2 = runSnapshotWithHiddenT("fake", "B");
        var c3 = runSnapshotWithHiddenT("rush", "B");

        // Сценарий anchorLoss + wave1Hit + anti-ping-pong гистерезис
        freshMatch(15);
        while(roundState === "freeze") stepTick();
        var K2 = {ct: teamTac.CT, cts: bots.filter(function(b){ return b.team === "CT" && b.alive; }).slice(0, 2), res: {}, planted0: false};
        K2.res.A = {site:"A", score:3.0, ev:2.0, count:2.0, est:{seen:0, heard:0}, carrier:false, undefended:true, deaths:1, plant:false, nades:0, obs:true};
        K2.res.B = {site:"B", score:0, ev:0, count:0, est:{seen:0, heard:0}, carrier:false, undefended:false, deaths:0, plant:false, nades:0, obs:false};
        ctUpdateHypotheses(K2);
        var anchorMain = K2.ct.hypMain;

        K2.ct.hypMain = null; K2.ct.hypSince = 0; K2.ct.hypRound = roundNum;
        K2.res.A = {site:"A", score:4.0, ev:3.0, count:3.0, est:{seen:2, heard:1}, carrier:false, undefended:false, deaths:0, plant:false, nades:2, obs:true};
        K2.res.B = {site:"B", score:0.2, ev:0.2, count:0.2, est:{seen:0, heard:0}, carrier:false, undefended:false, deaths:0, plant:false, nades:0, obs:false};
        ctUpdateHypotheses(K2);
        var wave1Main = K2.ct.hypMain;
        // Сразу через 1 тик слабый перевес на B не должен перебить hypMain (anti-ping-pong)
        K2.res.A = {site:"A", score:1.5, ev:1.0, count:1.0, est:{seen:1, heard:0}, carrier:false, undefended:false, deaths:0, plant:false, nades:0, obs:true};
        K2.res.B = {site:"B", score:1.6, ev:1.0, count:1.0, est:{seen:1, heard:0}, carrier:false, undefended:false, deaths:0, plant:false, nades:0, obs:true};
        ctUpdateHypotheses(K2);
        var keptByHyst = K2.ct.hypMain;
        return { cfEqual12: c1 === c2, cfEqual13: c1 === c3, parsed: JSON.parse(c1), anchorMain: anchorMain, wave1Main: wave1Main, keptByHyst: keptByHyst };
      })()`);

      process.stdout.write(JSON.stringify(out) + "\n");
    });

    assert.ok(res.catalog.lenA >= 3 && res.catalog.lenB >= 3 && res.catalog.lenM >= 2, `${map} catalog incomplete`);
    assert.ok(res.catalog.losA >= 1 && res.catalog.losB >= 1, `${map} catalog missing LOS entries`);
    assert.ok(res.catalog.dcAInCat && res.catalog.dcBInCat, `${map} siteDefCenter not from catalog`);

    assert.equal(res.oppmem.r1.trials, 1, "OPP_MEM round deduplication failed");
    assert.ok(Math.abs(res.oppmem.afterDecay.obs - 0.82) < 0.03, "OPP_MEM decay failed");
    assert.equal(res.oppmem.hasPct, false, "OPP_MEM explain must not output fake %");
    assert.equal(res.oppmem.afterSwap.trials, 0, "OPP_MEM must reset on side swap");

    assert.ok(res.geomE3.duringCovered >= 1, `${map} smoke did not cover sector`);
    assert.ok(res.geomE3.duringRisk <= res.geomE3.beforeRisk, `${map} risk did not decrease under smoke`);
    assert.ok(res.geomE3.expiringCnt >= 1, `${map} expiring smoke not detected`);
    assert.equal(res.geomE3.riskSevere, true, `${map} E3 flashTeammateRisk must detect fighting ally`);
    assert.equal(res.geomE3.assignOk, false, `${map} assignNade must block severe ally blind`);

    assert.ok(res.execPlan.planFull && res.execPlan.planFull.slotsAssigned >= 2, `${map} execPlan full failed`);
    assert.equal(res.execPlan.leftoverA, 0, `${map} combo tasks not cleaned on site switch`);
    assert.ok(res.execPlan.planPartial && res.execPlan.planPartial.slotsAssigned >= 1, `${map} execPlan partial utility failed`);

    assert.equal(res.ctHyps.cfEqual12, true, `${map} CT counterfactual isolation breach (exec vs fake)`);
    assert.equal(res.ctHyps.cfEqual13, true, `${map} CT counterfactual isolation breach (exec vs rush)`);
    assert.equal(res.ctHyps.anchorMain, "anchorLossA", `${map} anchorLoss hypothesis not triggered`);
    assert.equal(res.ctHyps.wave1Main, "wave1HitA", `${map} wave1HitA not triggered`);
    assert.equal(res.ctHyps.keptByHyst, "wave1HitA", `${map} anti-ping-pong hysteresis failed`);
  }
});
