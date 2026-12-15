#!/usr/bin/env node
"use strict";
// Мутационное доказательство для 8 исправлений Блока 7.5 + 7.5.1 (strictly in-memory: рабочие файлы НЕ изменяются).
// Для каждого из 8 дефектов применяет обратную мутацию прямо внутри тела функции в core-<map>.js в памяти,
// запускает соответствующую проверку и доказывает, что регрессия немедленно ловится (KILLED).

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function evalWithPatch(mapName, patchFn) {
  let src = fs.readFileSync(path.join(ROOT, "dist", `core-${mapName}.js`), "utf8");
  if (patchFn) src = patchFn(src);
  const ctx = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
    Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
    structuredClone, TextEncoder, TextDecoder, URL, WebAssembly,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    performance: { now: () => 100 },
    setTimeout: () => 0, clearTimeout: () => {}
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.document = undefined;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}-mutated.js` });
  return ctx.__ev;
}

const results = [];

// M1: возврат утечки EXU во freeze (отключаем exuRoundReset внутри бандла)
{
  const ev = evalWithPatch("mirage", (s) => {
    const re = /function exuRoundReset\s*\(\)\s*\{/;
    if (!re.test(s)) throw new Error("M1 marker not found");
    return s.replace(re, "function exuRoundReset(){ return;\n");
  });
  const r = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 2000 && roundState === "freeze"; i++) stepTick();
    // Фиксируем активный слот в R1 и завершаем R1 -> R2 freeze
    EXU = { k: matchNum + ":" + roundNum, n: 1, items: { "1": { id: 1, type: "smoke", site: "A", owner: "T2", state: "ready" } }, ev: [{ t: tick, kind: "assign", id: 1 }], loss: { T: 0, CT: 0 } };
    endRound("T", "elim");
    resetRound();
    return { roundNum: roundNum, roundState: roundState, k: EXU ? EXU.k : null, items: EXU && EXU.items ? Object.keys(EXU.items).length : 0 };
  })()`);
  const killed = r.roundNum === 2 && (r.items > 0 || r.k !== "100:2");
  results.push({ id: "M1_REG016C_FREEZE_EXU_LEAK", killed, detail: r });
}

// M2: возврат преждевременного nadeTaskEnd("замена на альтернативный лайнап") до assignNade
{
  const ev = evalWithPatch("mirage", (s) => {
    const re = /rAlt\s*=\s*(?:assignNade|intentProposeNade)\((b\d*),\s*t\.type,\s*altG\.to,\s*t\.why,\s*svOpt\);/;
    if (!re.test(s)) throw new Error("M2 marker not found");
    return s.replace(re, (m, bVar) => `nadeTaskEnd(${bVar}, "замена на альтернативный лайнап", 0, true);\n          ${m}`);
  });
  const r = ev(`(function(){
    var altFails = 0;
    simEvOn("exuEv", function(ph, A){
      if (ph === "in" && A[0] === "fail" && A[2] && /замена на альтернативный лайнап/.test(String(A[2].why || ""))) altFails++;
    });
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tt = teamTac.T; tt.site = "A"; tt.phase = "setup";
    var allLu = naiLineupsBy("T", "A", "exec", "smoke").filter(function(lu){ return lu && lu.from && lu.to; });
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var l1 = null, alt = null;
    for (var i0 = 0; i0 < allLu.length && !alt; i0++) {
      var cand1 = allLu[i0];
      b.x = b.baseX = cand1.from.x; b.y = b.baseY = cand1.from.y; b.z = cand1.from.z != null ? cand1.from.z : visFloorAt(b.x, b.y);
      b.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0 };
      b.nadeTask = null; b.nadeQueue = [];
      var altCand = naiSafeAltLineup(b, "T", "A", "exec", "smoke", cand1.to, (function(){ var u={}; u[cand1.naiId||cand1.id]=1; return u; })());
      if (altCand && altCand.from && DM.hypot(altCand.from.x - b.x, altCand.from.y - b.y) <= 220) {
        l1 = cand1; alt = altCand;
      }
    }
    if (l1 && alt) {
      EXU = { k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: { T: 0, CT: 0 } };
      intentProposeNade(b, "smoke", l1.to, "комбо A -> Sm", {
        lineup: true, from: l1.from, until: tick + 8*TICK_HZ, exec: true, npm: "exec",
        site: "A", comboId: "m2_c", luId: l1.naiId || l1.id, allowQueue: true, skipSelfWhy: true, skipRouteCheck: true
      });
      intentProposeNade(b, "flash", l1.to, "вторая в очереди", {
        lineup: true, from: l1.from, until: tick + 12*TICK_HZ, exec: true, npm: "exec",
        site: "A", comboId: "m2_c", allowQueue: true, skipSelfWhy: true, skipRouteCheck: true
      });
      exuScan(tt);
      var qBefore = (b.nadeQueue || []).length;
      throwNade = function(){ nadeFail("far", "мутация M2"); return false; };
      b.x = b.baseX = l1.from.x; b.y = b.baseY = l1.from.y; b.z = l1.from.z != null ? l1.from.z : visFloorAt(b.x, b.y);
      b._nv = null; b.post = null; b.throwUntil = 0; b._nadeT = 0; b.walking = false; b.curSpeed = 0;
      if (b.nadeTask) b.nadeTask.notBefore = 0;
      updateNadeTasks();
      exuTick(tt);
      var qAfter = (b.nadeQueue || []).length;
      return { altFails: altFails, qBefore: qBefore, qAfter: qAfter, foundPair: true };
    }
    return { altFails: altFails, foundPair: false };
  })()`);
  results.push({ id: "M2_REG016E_ALT_LINEUP_FALSE_FAIL", killed: r.altFails > 0 || (r.qBefore > 0 && r.qAfter === 0), detail: r });
}

// M3: отключаем сверку execReconcileSameSiteTactic внутри бандла (при смене тактики внутри сайта)
{
  const ev = evalWithPatch("ancient", (s) => {
    const re = /function execReconcileSameSiteTactic\s*\([^)]*\)\s*\{/;
    if (!re.test(s)) throw new Error("M3 marker not found");
    return s.replace(re, "function execReconcileSameSiteTactic(tt){ return tt ? tt._execPlan : null;\n");
  });
  const r = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tt = teamTac.T;
    var tacsA = T_TACTICS.filter(function(t){ return t.site === "A" && t.style !== "rush"; });
    var b1 = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole !== "lurker"; })[0];
    var luA = naiLineupsBy("T", "A", "exec", "smoke")[0];
    b1.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    b1.nadeTask = null; b1.nadeQueue = null; b1._nplan = null;
    tt.site = "A"; tt.tac = tacsA[0]; tt.execTick = tick + 600;
    EXU = { k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: { T: 0, CT: 0 } };
    intentProposeNade(b1, "smoke", luA.to, "смок A", { lineup: true, from: luA.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: luA.naiId || luA.id, skipSelfWhy: true, skipRouteCheck: true });
    exuScan(tt);
    // Меняем тактику на том же сайте и вызываем execPlanBuild
    var oldT = tacsA[0], newT = tacsA[1] || tacsA[0];
    tt.tac = newT;
    tt._execPlan = { key: matchNum + ":" + roundNum + ":A:" + oldT.id + ":1", site: "A", tacId: oldT.id, comboId: "c_old", slots: [{ type: "smoke", owner: b1.id, lid: luA.naiId || luA.id }], builtAt: tick - 30 };
    execReconcileSameSiteTactic(tt, oldT, newT, "мутация");
    // При отключённой сверке ключ остался старым (oldT.id) и execPlanBuild перетирает slots в 0 (или не перестроил под newT)
    var epAfterRec = tt._execPlan;
    execPlanBuild(tt, null, "T");
    var epLenAfter = (tt._execPlan && tt._execPlan.slots) ? tt._execPlan.slots.length : 0;
    var b1ExuKeptInEp = !!(tt._execPlan && tt._execPlan.slots && tt._execPlan.slots.some(function(s){ return s.exuId != null && s.owner === b1.id; }));
    return { keyMismatchAfterRec: epAfterRec ? epAfterRec.tacId !== newT.id : true, b1ExuKeptInEp: b1ExuKeptInEp, epLenAfter: epLenAfter };
  })()`);
  results.push({ id: "M3_SAME_SITE_REPLAN_DROP", killed: r.keyMismatchAfterRec && !r.b1ExuKeptInEp, detail: r });
}

// M4: отключаем быстрое снятие nadeTask при конфликте с plantspot внутри бандла
{
  const ev = evalWithPatch("mirage", (s) => {
    const reOld = /if\s*\(\s*(b\d*)\.planting\s*\|\|\s*\/\^\(plantspot\|flee\|save\|defuse\|stopplant\|antidefuse\)\$\/\.test\(curTagBl\)\s*\)\s*\{/;
    if (reOld.test(s)) return s.replace(reOld, 'if(false){');
    const reTask = /if\s*\(\s*taskProp\s*\(\s*tag\s*,\s*"noNadeTask"\s*\)/g;
    const reNt = /if\s*\(\s*b\d*\.planting\s*\|\|\s*\(?\s*curTagNt\s*&&[^\n{]+\{/g;
    const reBl = /if\s*\(\s*b\d*\.planting\s*\|\|\s*\(?\s*curTagBl\s*&&[^\n{]+\{/g;
    if (!reTask.test(s) || !reNt.test(s) || !reBl.test(s)) throw new Error("M4 marker not found");
    return s
      .replace(reTask, 'if(false && taskProp(tag,"noNadeTask")')
      .replace(reNt, 'if(false){')
      .replace(reBl, 'if(false){');
  });
  const r = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tt = teamTac.T; tt.site = "A"; tt.phase = "execute"; tt.execStart = tick;
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var lu = naiLineupsBy("T", "A", "exec", "smoke")[0];
    b.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    b.nadeTask = null; b.nadeQueue = null;
    EXU = { k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: { T: 0, CT: 0 } };
    intentProposeNade(b, "smoke", lu.to, "смок тест", { lineup: true, from: lu.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_conf", luId: lu.naiId || lu.id, skipSelfWhy: true, skipRouteCheck: true });
    intentProposeTask(b, walk(GEO.A.plant || SITES.A), GEO.A.ctEntry, true, "plantspot");
    updateNadeTasks();
    return { bPost: b.post ? b.post.tag : null, bTaskStillActive: !!(b.nadeTask && b.nadeTask.exec) };
  })()`);
  results.push({ id: "M4_PLANT_LINEUP_CONFLICT", killed: r.bPost === "plantspot" && r.bTaskStillActive, detail: r });
}

// M5: отключаем предпроверку postplantSmokeFeasible внутри бандла (возвращаем true)
{
  const ev = evalWithPatch("mirage", (s) => {
    const re = /function postplantSmokeFeasible\s*\([^)]*\)\s*\{/;
    if (!re.test(s)) throw new Error("M5 marker not found");
    return s.replace(re, "function postplantSmokeFeasible(smb, ptSm){ return true;\n");
  });
  const r = ev(`(function(){
    var ppLobFails = 0;
    simEvOn("nadeTaskEnd", function(ph, A){
      if (ph === "in" && A[0] && A[0].nadeTask && A[0].nadeTask.goal === "postplant_delay" && A[1] === "навесом не ложится") ppLobFails++;
    });
    freshMatch(100);
    for (var i = 0; i < 4500; i++) stepTick();
    return { ppLobFails: ppLobFails };
  })()`);
  results.push({ id: "M5_POSTPLANT_LOB_FAIL", killed: r.ppLobFails > 0, detail: r });
}

// M6: возврат игнорирования fromPt в nadeFailedHere (блокирует альт-лайнап после провала из другой точки)
{
  const ev = evalWithPatch("mirage", (s) => {
    const re = /function nadeFailedHere\s*\(\s*b\d*\s*,\s*type\s*,\s*tx\s*,\s*ty\s*,\s*fromPt\s*\)\s*\{/;
    if (!re.test(s)) throw new Error("M6 marker not found");
    return s.replace(re, (m) => `${m} fromPt = null;\n`);
  });
  const r = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole !== "lurker"; })[0];
    b.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    b.nadeTask = null; b.nadeQueue = null; b._nadeNo = null;
    var lus = naiLineupsBy("T", "A", "exec", "smoke");
    var lu1 = lus[0], lu2 = lus.filter(function(x){ return x !== lu1 && DM.hypot(x.from.x - lu1.from.x, x.from.y - lu1.from.y) > 40; })[0] || lus[1];
    b.x = b.baseX = lu1.from.x; b.y = b.baseY = lu1.from.y; b.z = visFloorAt(b.x, b.y);
    nadeFail("far");
    nadeNoteFail(b, "smoke", lu1.to.x, lu1.to.y);
    var resAlt = intentProposeNade(b, "smoke", lu1.to, "альт. точка", { lineup: true, from: lu2.from, skipSelfWhy: true, skipRouteCheck: true });
    return { altOk: resAlt.ok };
  })()`);
  results.push({ id: "M6_NADE_FAILED_HERE_IGNORES_FROM", killed: !r.altOk, detail: r });
}

// M7: перезапись state = "void" в exuMarkVoid (теряет ready/failed)
{
  const ev = evalWithPatch("mirage", (s) => {
    const re = /function exuMarkVoid\s*\(\s*it\s*,\s*why\s*\)\s*\{/;
    if (!re.test(s)) throw new Error("M7 marker not found");
    return s.replace(re, 'function exuMarkVoid(it, why){ if(!it) return false; it.state = "void"; it.voided = true; return true;\n');
  });
  const r = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tt = teamTac.T; tt.site = "A";
    EXU = { k: matchNum + ":" + roundNum, n: 1, items: { "1": { id: 1, type: "smoke", site: "A", owner: "T2", state: "ready", stage: "effect_active" } }, ev: [], loss: { T: 0, CT: 0 } };
    intentProposeTeamPlan("T", "site", { tt: tt, site: "B" });
    return { stateAfterSwitch: EXU.items["1"] ? EXU.items["1"].state : null };
  })()`);
  results.push({ id: "M7_VOID_OVERWRITES_STATE", killed: r.stateAfterSwitch === "void", detail: r });
}

// M8: возврат обхода hasLOS === true -> return true в postplantSmokeFeasible (игнорирует nadeSolve)
{
  const ev = evalWithPatch("mirage", (s) => {
    const re = /var hasLosDirect\s*=\s*\(?typeof hasLOS === "function" && hasLOS\([^)]+\)\)?;/;
    if (!re.test(s)) throw new Error("M8 marker not found");
    return s.replace(re, (m) => `${m} if(hasLosDirect) return true;`);
  });
  const r = ev(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var t0 = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var p = walk({ x: SITES.A.x, y: SITES.A.y }) || SITES.A;
    t0.x = t0.baseX = p.x; t0.y = t0.baseY = p.y; t0.z = visFloorAt(p.x, p.y);
    t0.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    var origNS = nadeSolve;
    nadeSolve = function(){ return { e3: 999, levelOk: false, yaw: 0, pitch: 0 }; };
    var allowedWhenBrokenLos = postplantSmokeFeasible(t0, { x: t0.x + 120, y: t0.y, z: t0.z });
    nadeSolve = origNS;
    return { allowedWhenBrokenLos: allowedWhenBrokenLos };
  })()`);
  results.push({ id: "M8_POSTPLANT_HASLOS_BYPASS", killed: r.allowedWhenBrokenLos === true, detail: r });
}

// M9..M11: мутации единого классификатора full/reduced_ok (combo_outcome.js)
function loadMutatedOutcome(patchFn) {
  const vm = require("node:vm");
  const p = path.join(ROOT, "tools", "dev", "combo_outcome.js");
  const patched = patchFn(fs.readFileSync(p, "utf8").replace(/^#![^\n]*\r?\n/, ""));
  const m = { exports: {} };
  const fn = vm.runInThisContext(`(function(exports, require, module, __filename, __dirname){ ${patched}\n})`, { filename: p });
  fn(m.exports, require, m, p, path.dirname(p));
  return m.exports;
}

{
  // M9: засчитывает flying / thrownAt как ready в outcome="full"
  const mut = loadMutatedOutcome((src) => src.replace(/else if \(allCleanSettled && \(rawVariant === "full" \|\| rawVariant === null\) && catalogN > 0 && uniqueReadyCount >= catalogN && allRequiredReady\)/, 'else if ((rawVariant === "full") && catalogN > 0 && thrownOrReady >= catalogN)'));
  const res = mut.classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c2", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: [{ type: "smoke", dest: "A CT", req: true, naiId: "l1" }, { type: "smoke", dest: "Donut", req: true, naiId: "l2" }] },
    [{ round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c2", type: "smoke", luId: "l1", finalState: "ready", thrownAt: 10 }, { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c2", type: "smoke", luId: "l2", finalState: "flying", thrownAt: 15 }],
    [{ round: 1, completed: true }],
    {}
  );
  results.push({ id: "M9_COMBO_THROWN_AS_FULL", killed: res.outcome === "full", detail: { outcome: res.outcome } });
}

{
  // M10: разрешает reduced_ok без подтверждённого сокращённого варианта и/или без обязательных слотов (Mirage R16 / 1 of 2)
  const mut = loadMutatedOutcome((src) => src.replace(/else if \(allCleanSettled && confirmedReduced && targetN > 0 && targetN < catalogN && evalItems\.length >= targetN && uniqueReadyCount >= targetN && allRequiredReady\)/, 'else if (allCleanSettled && uniqueReadyCount > 0)'));
  const res = mut.classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c2", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: [{ type: "smoke", dest: "A CT", req: true, naiId: "l1" }, { type: "smoke", dest: "Donut", req: true, naiId: "l2" }] },
    [{ round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c2", type: "smoke", luId: "l1", finalState: "ready", thrownAt: 10 }],
    [{ round: 1, completed: true }],
    {}
  );
  results.push({ id: "M10_COMBO_UNCONFIRMED_REDUCED_OK", killed: res.outcome === "reduced_ok", detail: { outcome: res.outcome } });
}

{
  // M11: допускает двойной учёт одного и того же слота (readyCnt вместо uniqueReadyCount + отмена allRequiredReady)
  const mut = loadMutatedOutcome((src) => src.replace(/uniqueReadyCount >= catalogN && allRequiredReady/, 'readyCnt >= catalogN'));
  const res = mut.classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c2", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: [{ type: "smoke", dest: "A CT", req: true, naiId: "l1" }, { type: "smoke", dest: "Donut", req: true, naiId: "l2" }] },
    [{ round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c2", type: "smoke", luId: "l1", finalState: "ready", thrownAt: 10 }, { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c2", type: "smoke", luId: "l1", finalState: "ready", thrownAt: 12 }],
    [{ round: 1, completed: true }],
    {}
  );
  results.push({ id: "M11_COMBO_DOUBLE_COUNT_SLOT", killed: res.outcome === "full", detail: { outcome: res.outcome } });
}

const allKilled = results.every(r => r.killed);
console.log(JSON.stringify({ allKilled, total: results.length, killed: results.filter(r => r.killed).length, results }, null, 2));
if (!allKilled) process.exit(1);
