#!/usr/bin/env node
"use strict";
// Мутационное доказательство для 5 исправлений Блока 7.5 (strictly in-memory: рабочие файлы НЕ изменяются).
// Для каждого из 5 дефектов применяет обратную мутацию прямо внутри тела функции в core-<map>.js в памяти,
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
    const re = /rAlt\s*=\s*assignNade\((b\d*),\s*t\.type,\s*altG\.to,\s*t\.why,\s*svOpt\);/;
    if (!re.test(s)) throw new Error("M2 marker not found");
    return s.replace(re, (m, bVar) => `nadeTaskEnd(${bVar}, "замена на альтернативный лайнап", 0, true);\n          ${m}`);
  });
  const r = ev(`(function(){
    var altFails = 0;
    simEvOn("exuEv", function(ph, A){
      if (ph === "in" && A[0] === "fail" && A[2] && /замена на альтернативный лайнап/.test(String(A[2].why || ""))) altFails++;
    });
    freshMatch(100);
    for (var i = 0; i < 16000; i++) stepTick();
    return { altFails: altFails };
  })()`);
  results.push({ id: "M2_REG016E_ALT_LINEUP_FALSE_FAIL", killed: r.altFails > 0, detail: r });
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
    assignNade(b1, "smoke", luA.to, "смок A", { lineup: true, from: luA.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: luA.naiId || luA.id, skipSelfWhy: true, skipRouteCheck: true });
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
    const re = /if\s*\(\s*(b\d*)\.planting\s*\|\|\s*\/\^\(plantspot\|flee\|save\|defuse\|stopplant\|antidefuse\)\$\/\.test\(curTagBl\)\s*\)\s*\{/;
    if (!re.test(s)) throw new Error("M4 marker not found");
    return s.replace(re, 'if(false){');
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
    assignNade(b, "smoke", lu.to, "смок тест", { lineup: true, from: lu.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_conf", luId: lu.naiId || lu.id, skipSelfWhy: true, skipRouteCheck: true });
    setPost(b, walk(GEO.A.plant || SITES.A), GEO.A.ctEntry, true, "plantspot");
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

const allKilled = results.every(r => r.killed);
console.log(JSON.stringify({ allKilled, total: results.length, killed: results.filter(r => r.killed).length, results }, null, 2));
if (!allKilled) process.exit(1);
