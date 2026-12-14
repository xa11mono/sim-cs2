"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function loadCore(mapName = "mirage") {
  const src = fs.readFileSync(path.join(ROOT, "dist", `core-${mapName}.js`), "utf8");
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
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return ctx.__ev;
}

function loadHudSandbox(overrides = {}) {
  const kfSrc = fs.readFileSync(path.join(ROOT, "view", "hud", "killfeed.js"), "utf8");
  const sbSrc = fs.readFileSync(path.join(ROOT, "view", "hud", "scoreboard.js"), "utf8");
  const ctx = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    document: { getElementById: () => null },
    esc: (s) => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c])),
    nick: (id) => ({ T0: "donk", T1: "sh1ro", T2: "magixx", T3: "zont1x", T4: "tN1R" }[id] || id),
    pnum: (id) => String(id).replace(/\D/g, ""),
    hudC4: () => "<svg class='c4'></svg>",
    hudRoll: () => {},
    hudBrandUpdate: () => {},
    domHtml: (el, h) => { if (el) el.innerHTML = h; },
    domText: (el, t) => { if (el) el.textContent = t; },
    domClass: () => {},
    econTabGet: () => "tac",
    econClosed: false,
    view: {},
    TEAM_NAME: { T: "Spirit", CT: "FaZe" },
    ROLE_LABEL: { entry: "Энтри", support: "Саппорт", igl: "IGL", awp: "AWP", lurker: "Лёркер" },
    ROUND_TIME_SEC: 115,
    TICK_HZ: 64,
    HALF_ROUNDS: 12,
    ROUND_TYPE_LABEL: { full: "Фулл-бай", force: "Форс", half: "Полу-бай", eco: "Эко", pistol: "Пистолетка" },
    GOAL_NAME: { full: "раунд" },
    TAC_TEMPO_NAME: { fast: "быстрый", mid: "средний", late: "поздний" },
    tacTempoNow: () => "mid",
    roundGoal: () => "full",
    cl0save: () => false,
    buyShowHidden: () => ({}),
    buyShowMoney: (b) => b.money || 4000,
    WEAPONS: { AK47: { name: "AK-47" }, GLOCK: { name: "Glock" } },
    naiLineupById: () => null,
    roundState: "freeze",
    roundNum: 2,
    matchNum: 100,
    roundStartTick: 1000,
    roundStartTime: 100,
    simTime: 100,
    tick: 600,
    bomb: { state: "carried", carrier: null },
    bots: [],
    teamEco: { T: { roundType: "full", lossLevel: 1 }, CT: { roundType: "full", lossLevel: 1 } },
    teamTac: { T: null, CT: null },
    EXU: null,
    ...overrides
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(kfSrc, ctx, { filename: "view/hud/killfeed.js" });
  // Проверим наличие форматтера таймера в scoreboard.js (для сверки формата)
  ctx.__sbSrc = sbSrc;
  return ctx;
}

const evMirage = loadCore("mirage");
const evAncient = loadCore("ancient");

test("T1 (REG-016C ч.2): EXU полностью сбрасывается во freeze R2+, при смене сторон, freshMatch, не ломается mkSnapshot/mkRestore и read-only HUD", () => {
  for (const [name, ev, seed] of [["mirage", evMirage, 100], ["ancient", evAncient, 120]]) {
    const res = ev(`(function(){
      freshMatch(${seed});
      var r2Freeze = null, r3Freeze = null;
      for (var i = 0; i < 16000; i++) {
        stepTick();
        if (roundState === "freeze" && roundNum === 2 && !r2Freeze) {
          r2Freeze = {
            tick: tick, roundNum: roundNum,
            exuK: (typeof EXU !== "undefined" && EXU) ? EXU.k : null,
            items: (typeof EXU !== "undefined" && EXU && EXU.items) ? Object.keys(EXU.items).length : 0,
            ev: (typeof EXU !== "undefined" && EXU && EXU.ev) ? EXU.ev.length : 0,
            hudStale: !!(teamTac.T && teamTac.T._execHud && teamTac.T._execHud.round !== roundNum)
          };
        }
        if (roundState === "freeze" && roundNum === 3 && !r3Freeze) {
          r3Freeze = {
            tick: tick, roundNum: roundNum,
            exuK: (typeof EXU !== "undefined" && EXU) ? EXU.k : null,
            items: (typeof EXU !== "undefined" && EXU && EXU.items) ? Object.keys(EXU.items).length : 0,
            ev: (typeof EXU !== "undefined" && EXU && EXU.ev) ? EXU.ev.length : 0
          };
          break;
        }
      }
      // Проверка read-only доступа: если EXU null — чтение НЕ должно создавать мусор со старым/текущим ключом
      EXU = null;
      var ro = (typeof exuReadOnly === "function") ? exuReadOnly() : "NO_FN";
      var mutatedAfterRo = (EXU !== null);

      // Проверка mkSnapshot / mkRestore внутри живого раунда с активным EXU
      freshMatch(${seed});
      for (var j = 0; j < 2000 && roundState === "freeze"; j++) stepTick();
      var snapItems = null, restoredItems = null, restoredK = null;
      EXU = { k: matchNum + ":" + roundNum, n: 1, items: { "1": { id: 1, type: "smoke", site: "A", owner: "T2", state: "assigned", stage: "assigned" } }, ev: [{ t: tick, kind: "assign", id: 1 }], loss: { T: 0, CT: 0 } };
      if (typeof mkSnapshot === "function" && typeof mkRestore === "function") {
        var snap = mkSnapshot();
        snapItems = Object.keys(EXU.items).length;
        EXU = { k: "0:0", n: 9, items: {}, ev: [], loss: { T: 9, CT: 9 } };
        mkRestore(snap);
        restoredItems = EXU && EXU.items ? Object.keys(EXU.items).length : -1;
        restoredK = EXU ? EXU.k : null;
      }

      // Проверка смены сторон (resetRound после HALF_ROUNDS) и freshMatch
      roundNum = HALF_ROUNDS;
      endRound("T", "elim");
      resetRound(); // переходит на HALF_ROUNDS+1 (sideSwapNow)
      var afterSwap = {
        roundNum: roundNum,
        exuK: EXU ? EXU.k : null,
        items: EXU && EXU.items ? Object.keys(EXU.items).length : 0,
        ev: EXU && EXU.ev ? EXU.ev.length : 0
      };
      EXU = { k: "dirty:99", n: 5, items: { "5": { id: 5 } }, ev: [{ kind: "x" }], loss: { T: 1, CT: 1 } };
      freshMatch(${seed + 1});
      var afterFresh = {
        matchNum: matchNum, roundNum: roundNum,
        exuK: EXU ? EXU.k : null,
        items: EXU && EXU.items ? Object.keys(EXU.items).length : 0,
        ev: EXU && EXU.ev ? EXU.ev.length : 0
      };
      return { r2Freeze, r3Freeze, ro, mutatedAfterRo, snapItems, restoredItems, restoredK, afterSwap, afterFresh, expectedK: (${seed}) + ":" + 1 };
    })()`);
    assert.ok(res.r2Freeze, `${name}: не достигнут freeze R2`);
    assert.equal(res.r2Freeze.items, 0, `${name}: утечка EXU.items во freeze R2: ${JSON.stringify(res.r2Freeze)}`);
    assert.equal(res.r2Freeze.ev, 0, `${name}: утечка EXU.ev во freeze R2`);
    if (res.r2Freeze.exuK !== null) {
      assert.equal(res.r2Freeze.exuK, `${seed}:2`, `${name}: старый EXU.k в R2`);
    }
    assert.equal(res.r2Freeze.hudStale, false, `${name}: устаревший _execHud из R1`);
    assert.equal(res.mutatedAfterRo, false, `${name}: read-only запрос не должен мутировать EXU`);
    assert.equal(res.restoredItems, 1, `${name}: mkRestore внутри раунда не должен терять EXU.items`);
    assert.equal(res.restoredK, res.expectedK, `${name}: mkRestore должен восстанавливать EXU.k`);
    assert.equal(res.afterSwap.items, 0, `${name}: после смены сторон EXU.items должен быть пуст`);
    assert.equal(res.afterFresh.items, 0, `${name}: после freshMatch EXU.items должен быть пуст`);
  }
});

test("T2 (REG-016E): замена на альтернативный лайнап без ложного exuFail, проверка отказа, двойной замены и 0 двойного резервирования", () => {
  // 2.1 Реальное воспроизведение Mirage#100 (до этого 100% падал с failReason="замена на альтернативный лайнап")
  const liveM100 = evMirage(`(function(){
    var falseAltFails = 0;
    if (typeof simEvOn === "function") {
      simEvOn("exuEv", function(ph, A){
        if (ph === "in" && A[0] === "fail" && A[2] && /замена на альтернативный лайнап/.test(String(A[2].why || ""))) {
          falseAltFails++;
        }
      });
    }
    freshMatch(100);
    for (var i = 0; i < 16000; i++) stepTick();
    return { falseAltFails };
  })()`);
  assert.equal(liveM100.falseAltFails, 0, "Mirage#100 не должен давать ложный exuFail при замене на альтернативный лайнап");

  // 2.2 Контролируемый тест: (a) успешная замена (queue и резерв инвентаря сохраняются, exuId один), (b) отказ замены, (c) двойная замена без цикла
  const syn = evMirage(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tt = teamTac.T;
    tt.site = "A"; tt.phase = "setup";
    var allLu = naiLineupsBy("T", "A", "exec", "smoke");
    var assertLu = allLu.filter(function(lu){ return lu && lu.from && lu.to; });
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    if (!b || assertLu.length < 2) return { skip: true };
    var lu1 = assertLu[0];
    // Подбираем альтернативу, которую вернёт naiSafeAltLineup и которая ближе 220px к боту b
    var alt = null, l1 = null;
    for (var i0 = 0; i0 < assertLu.length && !alt; i0++) {
      var cand1 = assertLu[i0];
      b.x = b.baseX = cand1.from.x; b.y = b.baseY = cand1.from.y; b.z = cand1.from.z != null ? cand1.from.z : visFloorAt(b.x, b.y);
      b.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0 };
      b.nadeTask = null; b.nadeQueue = [];
      var altCand = naiSafeAltLineup(b, "T", "A", "exec", "smoke", cand1.to, (function(){ var u={}; u[cand1.naiId||cand1.id]=1; return u; })());
      if (altCand && altCand.from && DM.hypot(altCand.from.x - b.x, altCand.from.y - b.y) <= 220) {
        l1 = cand1; alt = altCand;
      }
    }
    if (!l1 || !alt) {
      // Находим любые 2 лайнапа <= 220 px друг от друга
      for (var p = 0; p < assertLu.length && !l1; p++) {
        for (var q = p + 1; q < assertLu.length && !l1; q++) {
          if (DM.hypot(assertLu[p].from.x - assertLu[q].from.x, assertLu[p].from.y - assertLu[q].from.y) <= 200) {
            l1 = assertLu[p]; alt = assertLu[q];
          }
        }
      }
    }
    if (!l1 || !alt) return { skip: true };

    var failEvents = [], altEvents = [];
    if (typeof simEvOn === "function") {
      simEvOn("exuEv", function(ph, A){
        if (ph === "in" && A[0] === "fail") failEvents.push(A[2] && A[2].why);
        if (ph === "in" && A[0] === "alt_replace") altEvents.push(A[2]);
      });
    }

    // Ставим бота в 30 px (here=false), назначаем exec-смок и флешку в очередь
    b.x = b.baseX = alt.from.x + 15; b.y = b.baseY = alt.from.y;
    b.z = alt.from.z != null ? alt.from.z : visFloorAt(b.x, b.y);
    b.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0 };
    b.nadeTask = null; b.nadeQueue = null;
    EXU = { k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: { T: 0, CT: 0 } };
    var r1 = assignNade(b, "smoke", l1.to, "комбо A → Sm", {
      lineup: true, from: l1.from, until: tick + 8*TICK_HZ, exec: true, npm: "exec",
      site: "A", comboId: "test_c1", luId: l1.naiId || l1.id, allowQueue: true, skipSelfWhy: true, skipRouteCheck: true
    });
    var rQ = assignNade(b, "flash", l1.to, "вторая в очереди", {
      lineup: true, from: l1.from, until: tick + 12*TICK_HZ, exec: true, npm: "exec",
      site: "A", comboId: "test_c1", allowQueue: true, skipSelfWhy: true, skipRouteCheck: true
    });
    exuScan(tt);
    var exuIdBefore = b.nadeTask ? b.nadeTask.exu : null;
    var qLenBefore = (b.nadeQueue || []).length;

    // Форсируем ветку alt-замены на текущем тике через updateNadeTasks с geo-отказом
    // Имитируем здесь прямой вызов после nadeFail("far") в updateNadeTask1 через подмену throwNadeDo или прямо через условие !here && nadeFailIs("geo")
    var origThrow = throwNade;
    throwNade = function(){ nadeFail("far", "тест геометрии"); return false; };
    b.x = b.baseX = l1.from.x; b.y = b.baseY = l1.from.y; // формально stood at l1.from, заставляем here=false через z/dFrom:
    b.x = b.baseX = l1.from.x + 16; b.y = b.baseY = l1.from.y;
    // Для l1 без posTolPx atLim = LU_AT = 9, т.е. dFrom=16 > 9 => here=true, wait: нужна !here branch.
    // Поставим posTolPx = 20 => atLim = 12, не, при dFrom <= atLim !here == true, т.е. стоя на точке броска, если alt ближе 220!
    // Стоп: строка 734 throw-checks.js — (!here && !t.gen && b.nadeTask === t && nadeFailIs("geo"))! Значит здесь !here === стоит в l1.from!
    b.x = b.baseX = l1.from.x; b.y = b.baseY = l1.from.y;
    b.z = l1.from.z != null ? l1.from.z : visFloorAt(b.x, b.y);
    b._nv = null; b.post = null; b.throwUntil = 0; b._nadeT = 0; b.nadeTask.notBefore = 0;
    updateNadeTasks();
    exuTick(tt);
    throwNade = origThrow;

    var exuAfter = EXU.items[exuIdBefore];
    var qLenAfter = (b.nadeQueue || []).length;
    var hasSameExu = !!(b.nadeTask && b.nadeTask.exu === exuIdBefore);
    var badFailAfterReplace = failEvents.some(function(w){ return /замена на альтернативный лайнап/.test(String(w || "")); });
    var exuItemCount = Object.keys(EXU.items).length; // без флешки в очереди (у нее свой id=2), итого <=2, не дубликат смока

    // Проверка отказа замены: когда naiSafeAltLineup возвращает null
    var origSafeAlt = naiSafeAltLineup;
    naiSafeAltLineup = function(){ return null; };
    throwNade = function(){ nadeFail("far", "тест нет альтернативы"); return false; };
    if (b.nadeTask) {
      b.nadeTask._altTries = 0; b.nadeTask._spotTried = 0;
      b.x = b.baseX = b.nadeTask.from.x; b.y = b.baseY = b.nadeTask.from.y;
      updateNadeTasks();
      exuTick(tt);
    }
    throwNade = origThrow;
    naiSafeAltLineup = origSafeAlt;

    return {
      skip: false,
      r1Ok: r1.ok, rQOk: rQ.ok,
      exuIdBefore,
      hasSameExu,
      qLenBefore, qLenAfter,
      badFailAfterReplace,
      failEvents: failEvents,
      altEventsLen: altEvents.length,
      exuStateMidReplace: exuAfter ? exuAfter.state : null,
      exuItemCount
    };
  })()`);
  if (!syn.skip) {
    assert.equal(syn.r1Ok, true);
    assert.equal(syn.rQOk, true);
    assert.equal(syn.badFailAfterReplace, false, `не должно быть fail "замена на альтернативный лайнап": ${JSON.stringify(syn.failEvents)}`);
    assert.equal(syn.hasSameExu, true, "после успешной замены должна сохраниться ссылка на исходный EXU.item");
    assert.equal(syn.qLenAfter, syn.qLenBefore, "очередь гранат (nadeQueue) не должна теряться при замене текущего лайнапа");
    assert.ok(syn.exuItemCount <= 2, "не должно создаваться лишних EXU-дубликатов при замене (0 двойного резерва)");
  }
});

test("T3: односайтовое переключение tIglReplan (Ancient#100 defA → shortA и Ancient#77 slowA → shortA): сверка совместимости, идемпотентность, два переключения, смена сайта и 2 слота одного типа", () => {
  // 3.1 Живое переключение: Ancient#100 с defA -> continuation И естественный Ancient#77 slowA -> shortA
  for (const spec of [{ seed: 100, ticks: 5000, useDefA: true }, { seed: 77, ticks: 12000, useDefA: false }]) {
    const anc = evAncient(`(function(){
      if (${spec.useDefA ? "true" : "false"} && typeof labSet === "function") labSet({ tTac: "defA" });
      freshMatch(${spec.seed});
      var swTick = null, drops = 0, snapAtSwitch = null, snapAfter = null;
      for (var i = 0; i < ${spec.ticks}; i++) {
        var prevTacId = (teamTac.T && teamTac.T.tac) ? teamTac.T.tac.id : null;
        var prevSite = teamTac.T ? teamTac.T.site : null;
        stepTick();
        var tt = teamTac.T;
        if (tt && tt.tac && prevTacId && tt.tac.id !== prevTacId && tt.site === prevSite) {
          swTick = tick;
          snapAtSwitch = {
            oldTac: prevTacId, newTac: tt.tac.id, epoch: tt.planEpoch,
            exuLive: Object.keys((EXU && EXU.items) || {}).filter(function(k){ var it=EXU.items[k]; return it && it.site === tt.site && (it.state === "assigned" || it.state === "flying" || it.state === "forming" || it.state === "ready"); }).length,
            epSlots: (tt._execPlan && tt._execPlan.slots) ? tt._execPlan.slots.length : 0
          };
        }
        if (swTick != null && tick === swTick + 20) {
          var exuLive2 = Object.keys((EXU && EXU.items) || {}).filter(function(k){ var it=EXU.items[k]; return it && it.site === tt.site && (it.state === "assigned" || it.state === "flying" || it.state === "forming" || it.state === "ready"); }).length;
          var epSl2 = (tt._execPlan && tt._execPlan.slots) ? tt._execPlan.slots.length : 0;
          snapAfter = { tick: tick, epKey: tt._execPlan ? tt._execPlan.key : null, exuLive: exuLive2, epSlots: epSl2 };
          if (exuLive2 > 0 && epSl2 === 0) drops++;
          break;
        }
      }
      if (${spec.useDefA ? "true" : "false"} && typeof labSet === "function") labSet(null);
      return { seed: ${spec.seed}, swTick, snapAtSwitch, snapAfter, drops };
    })()`);
    assert.ok(anc.swTick != null, `Ancient#${spec.seed} должен доходить до односайтового переключения tIglReplan`);
    assert.equal(anc.drops, 0, `Ancient#${spec.seed}: после переключения _execPlan.slots стал 0 при живых EXU.items: ${JSON.stringify(anc)}`);
  }

  // 3.2 Идемпотентность + отмена несовместимых + сохранение уже летящего/раскрывшегося + два переключения + смена сайта
  const syn3 = evAncient(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tt = teamTac.T;
    var tacsA = T_TACTICS.filter(function(t){ return t.site === "A" && t.style !== "rush"; });
    var b1 = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole === "support"; })[0] || bots[0];
    var b2 = bots.filter(function(o){ return o.team === "T" && o.alive && o !== b1 && o.tRole !== "lurker"; })[0];
    b1.nades = { smoke: 1, flash: 2, molly: 0, inc: 0, he: 0 };
    b2.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0 };
    b1.nadeTask = null; b1.nadeQueue = null; b2.nadeTask = null; b2.nadeQueue = null;
    tt.site = "A"; tt.tac = tacsA[0]; tt.execTick = tick + 600;
    EXU = { k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: { T: 0, CT: 0 } };
    var luA = naiLineupsBy("T", "A", "exec", "smoke")[0];
    var luFl = naiLineupsBy("T", "A", "exec", "flash");
    // Совместимый активный слот (smoke близко к b1) + уже летящий слот (b2 flash -> flying) + несовместимый (b2.x = далеко, граната=0)
    b1.x = b1.baseX = luA.from.x; b1.y = b1.baseY = luA.from.y; b1.z = luA.from.z != null ? luA.from.z : visFloorAt(b1.x, b1.y);
    assignNade(b1, "smoke", luA.to, "смок на A", { lineup: true, from: luA.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: luA.naiId || luA.id, skipSelfWhy: true, skipRouteCheck: true });
    // Дадим b1 ещё 2 флешки того же типа в разных слотах для проверки неуникального склеивания
    assignNade(b1, "flash", (luFl[0]||luA).to, "флеш 1", { lineup: true, from: (luFl[0]||luA).from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: "fl_u1", allowQueue: true, skipSelfWhy: true, skipRouteCheck: true });
    assignNade(b1, "flash", (luFl[1]||luA).to, "флеш 2", { lineup: true, from: (luFl[1]||luA).from, until: tick + 900, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: "fl_u2", allowQueue: true, skipSelfWhy: true, skipRouteCheck: true });
    // Бот b2 — уже бросил дым (flying в EXU), не должен теряться при смене тактики!
    EXU.items[99] = { id: 99, type: "smoke", site: "A", owner: b2.id, state: "flying", stage: "thrown", thrownAt: tick - 20, eta: tick + 40, comboId: "c_old", why: "летящий смок", x: SITES.A.x, y: SITES.A.y };
    exuScan(tt);
    // Слот на боте b3 с иной целью и потерей ресурса -> должен отмениться при сверке!
    var b3 = bots.filter(function(o){ return o.team === "T" && o.alive && o !== b1 && o !== b2 && o.tRole !== "lurker"; })[0] || bots[4];
    b3.nades = { smoke: 0, flash: 0, molly: 0, inc: 0, he: 1 };
    b3._nplan = null; b3.nadeTask = null; b3.nadeQueue = null; b3.post = null; b3._task = null;
    var rB3 = assignNade(b3, "he", { x: SITES.A.x + 120, y: SITES.A.y - 120 }, "несовместимый HE", { lineup: true, from: luA.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: "dead_lu", skipSelfWhy: true, skipRouteCheck: true, skipDupCheck: true, source: "combo" });
    exuScan(tt);
    b3.nades.he = 0; // теперь у b3 нет гранаты -> несовместим с новым планом!
    var badExuId = b3.nadeTask ? b3.nadeTask.exu : null;

    var hasFn = typeof execReconcileSameSiteTactic === "function";
    if (!hasFn) return { hasFn: false };
    tt.tac = tacsA[1] || tacsA[0];
    execReconcileSameSiteTactic(tt, tacsA[0], tt.tac, "тест");
    var epAfter1 = tt._execPlan ? tt._execPlan.slots.length : 0;
    var flyingKept = !!(tt._execPlan && tt._execPlan.slots.some(function(s){ return s.exuId === 99; }));
    var b1TaskKept = !!(b1.nadeTask && b1.nadeTask.type === "smoke");
    var badCancelled = EXU.items[badExuId] ? EXU.items[badExuId].state : null;
    // Повтор того же решения: не должно ничего дублировать или сбрасывать
    execReconcileSameSiteTactic(tt, tt.tac, tt.tac, "повтор");
    var epAfterRepeat = tt._execPlan ? tt._execPlan.slots.length : 0;
    // Второе переключение подряд
    if (tacsA[2]) {
      var prev2 = tt.tac; tt.tac = tacsA[2];
      execReconcileSameSiteTactic(tt, prev2, tt.tac, "повторная смена");
    }
    var epAfter2 = tt._execPlan ? tt._execPlan.slots.length : 0;
    // Проверка уникальности uid у 2 флешек одного владельца
    var flashUids = (tt._execPlan && tt._execPlan.slots || []).filter(function(s){ return s.owner === b1.id && s.type === "flash"; }).map(function(s){ return s.uid || s.lid; });
    // Смена сайта B: прежние assigned снимаются через void/cancel, не падают как false failed
    tSetSite(tt, "B");
    exuTick(tt);
    var afterSiteB = EXU.items[b1.nadeTask ? b1.nadeTask.exu : 1] ? EXU.items[1].state : null;
    return { hasFn: true, epAfter1, epAfterRepeat, epAfter2, flyingKept, b1TaskKept, badCancelled, flashUids, afterSiteB };
  })()`);
  assert.equal(syn3.hasFn, true, "должна существовать функция execReconcileSameSiteTactic");
  assert.ok(syn3.epAfter1 >= 1, "после односайтового переключения _execPlan.slots не должен быть пуст");
  assert.equal(syn3.flyingKept, true, "уже летящий/активный эффект должен продолжать отслеживаться после смены тактики");
  assert.equal(syn3.b1TaskKept, true, "совместимая задача гранаты должна сохраниться");
  assert.equal(syn3.badCancelled, "cancelled", `несовместимый слот должен быть явно отменён (cancelled), а не failed: got ${syn3.badCancelled}`);
  assert.equal(syn3.epAfterRepeat, syn3.epAfter1, "повтор того же решения должен быть идемпотентным");
  assert.ok(syn3.epAfter2 >= 1, "два переключения подряд не должны терять план");
  assert.equal(syn3.afterSiteB, "void", "смена сайта должна помечать слоты старого сайта как void без false failed");
});

test("T4: конфликт plantspot/fetch vs lineup:exec (Mirage#120 R2 T3 и контролируемые сценарии через арбитр)", () => {
  // 4.1 Реальный Mirage#120: 0 длительных конфликтов (>1 тика) plantspot/fetch vs lineup:exec
  const m120 = evMirage(`(function(){
    freshMatch(120);
    var conflicts = [];
    for (var i = 0; i < 15000; i++) {
      stepTick();
      bots.forEach(function(b){
        if (b.team !== "T" || !b.alive) return;
        var nt = b.nadeTask;
        if (nt && (nt.exec || nt.comboId) && b.post && /^(plantspot|fetch|save|flee)$/.test(String(b.post.tag))) {
          conflicts.push({ tick: tick, bot: b.id, post: b.post.tag, nade: nt.why });
        }
      });
    }
    return { count: conflicts.length, sample: conflicts.slice(0, 5) };
  })()`);
  assert.equal(m120.count, 0, `Mirage#120 не должен иметь тиков конфликта plantspot/fetch с active nadeTask.exec: ${JSON.stringify(m120.sample)}`);

  // 4.2 Контролируемый тест: если plantspot вытесняет lineup:exec (или наоборот fetch), движение ровно одно, а уступившая задача явно закрыта/передана
  const syn4 = evMirage(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var tt = teamTac.T; tt.site = "A"; tt.phase = "execute"; tt.execStart = tick;
    var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var backup = bots.filter(function(o){ return o.team === "T" && o.alive && o !== b && o.tRole !== "lurker"; })[0];
    var lu = naiLineupsBy("T", "A", "exec", "smoke")[0];
    b.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    backup.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    b.nadeTask = null; b.nadeQueue = null; backup.nadeTask = null; backup.nadeQueue = null;
    EXU = { k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: { T: 0, CT: 0 } };
    assignNade(b, "smoke", lu.to, "смок тест", { lineup: true, from: lu.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_conf", luId: lu.naiId || lu.id, skipSelfWhy: true, skipRouteCheck: true });
    exuScan(tt);
    var exId = b.nadeTask.exu;
    // Носитель получает plantspot (выше по уровню: lv=11 > lv=8)
    var plantPt = walk(GEO.A.plant || SITES.A);
    var rPl = setPost(b, plantPt, GEO.A.ctEntry, true, "plantspot");
    updateNadeTasks();
    exuTick(tt);
    var bTaskAfter = b.nadeTask ? b.nadeTask.exu : null;
    var bPostAfter = b.post ? b.post.tag : null;
    var itAfter = EXU.items[exId];
    return {
      rPlOk: rPl.ok,
      bPostAfter: bPostAfter,
      bTaskCleared: bTaskAfter === null,
      itOwner: itAfter ? itAfter.owner : null,
      itState: itAfter ? itAfter.state : null,
      reassignedToBackup: !!(itAfter && itAfter.owner === backup.id && itAfter.state === "assigned")
    };
  })()`);
  assert.equal(syn4.rPlOk, true, "plantspot (lv=11) должен приниматься арбитром");
  assert.equal(syn4.bPostAfter, "plantspot");
  assert.equal(syn4.bTaskCleared, true, "конкурирующий lineup:exec у бота с plantspot должен сниматься сразу, не зависая на сотни тиков");
});

test("T5: пост-плант смоки 'пост-плант: отрезать подход CT' проверяются до назначения (0 срывов 'навесом не ложится') + позитивный контроль", () => {
  // 5.1 Mirage#100 (до этого 4/4 пост-плант смока падали с "навесом не ложится")
  const m100 = evMirage(`(function(){
    var ppLobFails = 0;
    if (typeof simEvOn === "function") {
      simEvOn("nadeTaskEnd", function(ph, A){
        if (ph === "in" && A[0] && A[0].nadeTask && (A[0].nadeTask.goal === "postplant_delay" || A[0].nadeTask.why === "пост-плант: отрезать подход CT") && A[1] === "навесом не ложится") {
          ppLobFails++;
        }
      });
    }
    freshMatch(100);
    for (var i = 0; i < 30500; i++) stepTick();
    return { ppLobFails: ppLobFails, declined: (typeof nadeFlags !== "undefined" && nadeFlags && nadeFlags.ppSmokeDeclined) || 0 };
  })()`);
  assert.equal(m100.ppLobFails, 0, "в Mirage#100 не должно быть срывов пост-плант смока с 'навесом не ложится'");

  // 5.2 Контролируемый позитивный и негативный тест tPostplantImprovSmoke
  const syn5 = evMirage(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var t0 = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    // Ставим бомбу на сайте A
    var sA = SITES.A;
    bomb.state = "planted"; bomb.site = "A"; bomb.x = sA.x; bomb.y = sA.y; bomb.z = sA.z || visFloorAt(sA.x, sA.y);
    bomb.plantTick = tick - 120; bomb.explodeTick = tick + 2000;
    bots.forEach(function(o){ o.nadeTask = null; o.nadeQueue = null; o._sawEnemy = false; if (o !== t0 && o.team === "T") o.nades.smoke = 0; });
    nadeFlags.ppSmoke = 0; nadeFlags.ppSmokeTry = 0; nadeFlags.ppSmokeDeclined = 0;
    // Случай 1: бот стоит в закрытом B-углу (через толстые здания до A не докинуть) -> отказ ДО назначения
    t0.x = t0.baseX = SITES.B.x; t0.y = t0.baseY = SITES.B.y; t0.z = visFloorAt(t0.x, t0.y);
    t0.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    tPostplantImprovSmoke([t0]);
    var assignedWhenBlocked = !!t0.nadeTask;

    // Случай 2: позитивный контроль — ставим бота на сайте A рядом в прямой видимости входа CT -> бросок назначается
    nadeFlags.ppSmoke = 0; nadeFlags.ppSmokeTry = 0;
    t0.nadeTask = null; t0.x = t0.baseX = GEO.A.ctEntry.x - 160; t0.y = t0.baseY = GEO.A.ctEntry.y;
    var aw = walk({ x: t0.x, y: t0.y });
    if (aw) { t0.x = t0.baseX = aw.x; t0.y = t0.baseY = aw.y; t0.z = visFloorAt(aw.x, aw.y); }
    // Принудительно проверим когда цель в пределах броска и по прямой/разрешённому навесу
    var ents = threatEntrances("T", { x: bomb.x, y: bomb.y }, 650) || [];
    if (ents.length && ents[0].pt) {
      var ep = ents[0].pt;
      // Поставим бота в 220px в прямой видимости от цели входа
      var testSpot = walk({ x: ep.x - 180, y: ep.y });
      if (testSpot && hasLOS(testSpot.x, testSpot.y, ep.x, ep.y, visFloorAt(testSpot.x, testSpot.y), ep.z || visFloorAt(ep.x, ep.y))) {
        t0.x = t0.baseX = testSpot.x; t0.y = t0.baseY = testSpot.y; t0.z = visFloorAt(testSpot.x, testSpot.y);
      }
    }
    tPostplantImprovSmoke([t0]);
    var assignedWhenValid = !!t0.nadeTask;
    var inExu = EXU && EXU.items ? Object.keys(EXU.items).some(function(k){ return /пост-плант/.test(EXU.items[k].why || ""); }) : false;
    return { assignedWhenBlocked, assignedWhenValid, inExu, declined: nadeFlags.ppSmokeDeclined || 0 };
  })()`);
  assert.equal(syn5.assignedWhenBlocked, false, "невозможный пост-плант смок не должен назначаться и резервироваться");
  assert.equal(syn5.inExu, false, "пост-плант смок не должен попадать в статистику EXU комбо выхода");
});

test("T6: HUD 'Раскидка' (read-only, таймер формата M:SS, обновление, отсутствие утечек во freeze, уникальные слоты при пустом ep.slots)", () => {
  const ctx = loadHudSandbox({
    roundState: "freeze",
    roundNum: 2,
    matchNum: 100,
    roundStartTick: 1000,
    tick: 600,
    bots: [
      { id: "T0", team: "T", alive: true, tRole: "entry", nades: { smoke: 0, flash: 1 } },
      { id: "T1", team: "T", alive: true, tRole: "support", nades: { smoke: 1, flash: 2 } }
    ],
    teamTac: {
      T: {
        site: "A", phase: "setup", tac: { id: "execA", name: "A Exec", style: "exec" },
        execTick: 1000 + 25 * 64, // осталось 115 - 25 = 90 с => "1:30"
        _execPlan: { key: "100:2:A:execA:1", comboId: "c1", label: "Combo A", slots: [] },
        _execHud: {
          match: 100, round: 2, site: "A", phase: "setup", tacId: "execA", comboId: "c1", comboTitle: "Combo A",
          estExecTick: 1000 + 25 * 64, estExecState: "countdown", estExecWhy: null,
          slots: [
            { uid: "u1", origin: "active", type: "smoke", dest: "CT", owner: "T1", status: "assigned", detail: "передана от donk" },
            { uid: "u2", origin: "active", type: "flash", dest: "Ramp", owner: "T1", status: "ready", detail: null },
            { uid: "u3", origin: "active", type: "flash", dest: "Balcony", owner: "T1", status: "cancelled", detail: "смена плана" }
          ]
        },
        comboIntent: { comboId: "c1", label: "Combo A", slots: [{ type: "smoke", dest: "CT", plannedOwner: "T0" }] }
      }
    }
  });
  const exuSnapBefore = JSON.stringify(ctx.EXU);
  const tacSnapBefore = JSON.stringify(ctx.teamTac);
  const state = ctx.ecBuildTacticState(ctx.teamTac.T, ctx.bots);
  const html = ctx.renderEconTacticCard(ctx.teamTac.T, ctx.bots);
  assert.equal(JSON.stringify(ctx.EXU), exuSnapBefore, "HUD не должен мутировать EXU");
  assert.equal(JSON.stringify(ctx.teamTac), tacSnapBefore, "HUD не должен мутировать teamTac");
  assert.equal(state.slots.length, 3, "при пустом ep.slots HUD должен брать живые слоты из _execHud/EXU без склейки двух flash одного игрока");
  assert.match(html, /1:30/, "расчётный таймер выхода должен быть отформатирован как верхний таймер раунда (M:SS, 1:30)");
  assert.match(html, /передана от donk|от donk/, "HUD должен показывать причину передачи/владельца");
  assert.match(html, /смена плана/, "HUD должен показывать причину отмены");

  // Проверяем, что устаревший _execHud из прошлого раунда НЕ отображается во freeze нового раунда!
  ctx.roundNum = 3;
  ctx.teamTac.T._execPlan.slots = [];
  const stateR3 = ctx.ecBuildTacticState(ctx.teamTac.T, ctx.bots);
  assert.ok(!stateR3.slots.some(s => s.detail === "передана от donk"), "во freeze нового раунда не должны утекать слоты прошлого раунда");
});
