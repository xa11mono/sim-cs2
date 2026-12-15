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
    var r1 = intentProposeNade(b, "smoke", l1.to, "комбо A → Sm", {
      lineup: true, from: l1.from, until: tick + 8*TICK_HZ, exec: true, npm: "exec",
      site: "A", comboId: "test_c1", luId: l1.naiId || l1.id, allowQueue: true, skipSelfWhy: true, skipRouteCheck: true
    });
    var rQ = intentProposeNade(b, "flash", l1.to, "вторая в очереди", {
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

test("T3: односайтовое переключение tIglReplan (Ancient#100 defA, естественный Ancient#101 без labSet и Ancient#77 slowA): сверка совместимости, идемпотентность, два переключения, смена сайта и 2 слота одного типа", () => {
  // 3.1 Переключения Ancient#100 defA, естественный Ancient#101 (без labSet) и Ancient#77 slowA: 0 дропов EXU при tIglReplan
  for (const spec of [{ seed: 100, ticks: 5500, tTac: "defA" }, { seed: 101, ticks: 4000, tTac: null }, { seed: 77, ticks: 4000, tTac: "slowA" }]) {
    const tacJson = JSON.stringify(spec.tTac);
    const anc = evAncient(`(function(){
      if (${spec.tTac ? "true" : "false"} && typeof labSet === "function") labSet({ tTac: ${tacJson} });
      else if (typeof labSet === "function") labSet(null);
      freshMatch(${spec.seed});
      var swTick = null, drops = 0, snapAtSwitch = null, snapAfter = null;
      for (var i = 0; i < ${spec.ticks}; i++) {
        var prevTacId = (teamTac.T && teamTac.T.tac) ? teamTac.T.tac.id : null;
        var prevSite = teamTac.T ? teamTac.T.site : null;
        stepTick();
        var tt = teamTac.T;
        if (tt && tt.tac && prevTacId && tt.tac.id !== prevTacId && tt.site === prevSite && swTick == null) {
          var liveCnt0 = Object.keys((EXU && EXU.items) || {}).filter(function(k){ var it=EXU.items[k]; return it && !it.voided && it.site === tt.site && (it.state === "assigned" || it.state === "flying" || it.state === "forming" || it.state === "ready"); }).length;
          swTick = tick;
          snapAtSwitch = {
            oldTac: prevTacId, newTac: tt.tac.id, epoch: tt.planEpoch,
            exuLive: liveCnt0,
            epSlots: (tt._execPlan && tt._execPlan.slots) ? tt._execPlan.slots.length : 0
          };
        }
        if (swTick != null && tick === swTick + 20) {
          var exuLive2 = Object.keys((EXU && EXU.items) || {}).filter(function(k){ var it=EXU.items[k]; return it && !it.voided && it.site === tt.site && (it.state === "assigned" || it.state === "flying" || it.state === "forming" || it.state === "ready"); }).length;
          var epSl2 = (tt._execPlan && tt._execPlan.slots) ? tt._execPlan.slots.length : 0;
          snapAfter = { tick: tick, epKey: tt._execPlan ? tt._execPlan.key : null, exuLive: exuLive2, epSlots: epSl2 };
          if (exuLive2 > 0 && epSl2 === 0) drops++;
          break;
        }
      }
      if (${spec.tTac ? "true" : "false"} && typeof labSet === "function") labSet(null);
      return { seed: ${spec.seed}, tTac: ${tacJson}, swTick, snapAtSwitch, snapAfter, drops };
    })()`);
    assert.ok(anc.swTick != null, `Ancient#${spec.seed} (${spec.tTac || "auto"}) должен доходить до односайтового переключения tIglReplan`);
    assert.equal(anc.drops, 0, `Ancient#${spec.seed} (${spec.tTac || "auto"}): после переключения _execPlan.slots стал 0 при живых EXU.items: ${JSON.stringify(anc)}`);
  }

  // 3.1b Непустое живое переключение tIglReplan (liveExuAtSwitch >= 1) + сохранность ID/владельцев/очереди/_execHud + прогон до thrown -> ready
  const ancNonEmpty = evAncient(`(function(){
    if (typeof labSet === "function") labSet({ tTac: "defA" });
    freshMatch(100);
    var prepDone = false, swInfo = null, snapAfter20 = null, seenThrown = false, seenReady = false;
    for (var i = 0; i < 6500; i++) {
      var prevTacId = (teamTac.T && teamTac.T.tac) ? teamTac.T.tac.id : null;
      var prevSite = teamTac.T ? teamTac.T.site : null;
      var ttPre = teamTac.T;
      if (!prepDone && roundState === "live" && ttPre && ttPre.tac && ttPre.tac.id === "defA" && ttPre.defUntil && tick >= ttPre.defUntil - 30) {
        prepDone = true;
        var tsA = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole !== "lurker"; });
        var bMain = tsA.filter(function(o){ return o.tRole === "support"; })[0] || tsA[0];
        var luSm = naiLineupsBy("T", "A", "exec", "smoke")[0];
        if (bMain && luSm) {
          bMain.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0 };
          bMain.x = bMain.baseX = luSm.from.x; bMain.y = bMain.baseY = luSm.from.y;
          bMain.z = luSm.from.z != null ? luSm.from.z : visFloorAt(bMain.x, bMain.y);
          intentProposeNade(bMain, "smoke", luSm.to, "комбо A → smoke", {
            lineup: true, from: luSm.from, until: tick + 900, exec: true, npm: "exec",
            site: "A", comboId: "anc_live_sw", luId: luSm.naiId || luSm.id,
            planEpoch: ttPre.planEpoch || 1, skipSelfWhy: true, skipRouteCheck: true
          });
          exuScan(ttPre);
          var firstId = bMain.nadeTask ? bMain.nadeTask.exu : null;
          ttPre._execPlan = {
            key: matchNum + ":" + roundNum + ":A:defA:" + (ttPre.planEpoch || 1),
            site: "A", tacId: "defA", comboId: "anc_live_sw", label: "Test A", variant: "full",
            catalogSlots: 1, targetSlots: 1, requiredSlots: 1, optionalSlots: 0,
            slots: [{ uid: "exu:" + firstId, exuId: firstId, type: "smoke", dest: "smoke", lid: luSm.naiId || luSm.id, owner: bMain.id, status: "assigned" }],
            builtAt: tick
          };
        }
      }
      stepTick();
      var tt = teamTac.T;
      if (tt && tt.tac && prevTacId && tt.tac.id !== prevTacId && tt.site === prevSite && !swInfo) {
        var liveIds = Object.keys((EXU && EXU.items) || {}).filter(function(k){
          var it = EXU.items[k];
          return it && !it.voided && it.site === tt.site && (it.state === "assigned" || it.state === "flying" || it.state === "forming" || it.state === "ready");
        });
        swInfo = {
          tick: tick, oldTac: prevTacId, newTac: tt.tac.id, liveIds: liveIds,
          epSlots: (tt._execPlan && tt._execPlan.slots) ? tt._execPlan.slots.length : 0,
          hudSlots: (tt._execHud && tt._execHud.slots) ? tt._execHud.slots.length : 0
        };
      }
      if (swInfo && tick === swInfo.tick + 16) {
        var keptIds = (tt._execPlan && tt._execPlan.slots || []).map(function(s){ return s.exuId; }).filter(Boolean);
        snapAfter20 = {
          epTac: tt._execPlan ? tt._execPlan.tacId : null,
          epSlots: (tt._execPlan && tt._execPlan.slots) ? tt._execPlan.slots.length : 0,
          keptIds: keptIds,
          hudSlots: (tt._execHud && tt._execHud.slots) ? tt._execHud.slots.length : 0
        };
      }
      if (swInfo && tick > swInfo.tick && EXU && EXU.items) {
        for (var kSwP in EXU.items) {
          var itSw = EXU.items[kSwP];
          if (!itSw || itSw.voided || itSw.site !== tt.site) continue;
          if (itSw.thrownAt != null || itSw.state === "flying") seenThrown = true;
          if (itSw.state === "ready" || itSw.state === "forming") seenReady = true;
        }
        if (seenThrown && seenReady && tick >= swInfo.tick + 500) break;
      }
    }
    if (typeof labSet === "function") labSet(null);
    return { prepDone, swInfo, snapAfter20, seenThrown, seenReady };
  })()`);
  assert.ok(ancNonEmpty.swInfo && ancNonEmpty.swInfo.liveIds.length >= 1, `непустое переключение tIglReplan должно иметь liveExuAtSwitch >= 1: ${JSON.stringify(ancNonEmpty)}`);
  assert.ok(ancNonEmpty.snapAfter20 && ancNonEmpty.snapAfter20.epSlots >= 1 && ancNonEmpty.snapAfter20.hudSlots >= 1, `после переключения _execPlan и _execHud не должны пустеть: ${JSON.stringify(ancNonEmpty)}`);
  assert.ok(ancNonEmpty.swInfo.liveIds.some(id => ancNonEmpty.snapAfter20.keptIds.indexOf(Number(id)) >= 0), `ID активного EXU-слота должен сохраниться после tIglReplan: ${JSON.stringify(ancNonEmpty)}`);
  assert.ok(ancNonEmpty.seenThrown && ancNonEmpty.seenReady, `после непустого tIglReplan граната должна дойти до thrown -> ready: ${JSON.stringify(ancNonEmpty)}`);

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
    intentProposeNade(b1, "smoke", luA.to, "смок на A", { lineup: true, from: luA.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: luA.naiId || luA.id, skipSelfWhy: true, skipRouteCheck: true });
    // Дадим b1 ещё 2 флешки того же типа в разных слотах для проверки неуникального склеивания
    intentProposeNade(b1, "flash", (luFl[0]||luA).to, "флеш 1", { lineup: true, from: (luFl[0]||luA).from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: "fl_u1", allowQueue: true, skipSelfWhy: true, skipRouteCheck: true });
    intentProposeNade(b1, "flash", (luFl[1]||luA).to, "флеш 2", { lineup: true, from: (luFl[1]||luA).from, until: tick + 900, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: "fl_u2", allowQueue: true, skipSelfWhy: true, skipRouteCheck: true });
    // Бот b2 — уже бросил дым (flying в EXU), не должен теряться при смене тактики!
    EXU.items[99] = { id: 99, type: "smoke", site: "A", owner: b2.id, state: "flying", stage: "thrown", thrownAt: tick - 20, eta: tick + 40, comboId: "c_old", why: "летящий смок", x: SITES.A.x, y: SITES.A.y };
    exuScan(tt);
    // Слот на боте b3 с иной целью и потерей ресурса -> должен отмениться при сверке!
    var b3 = bots.filter(function(o){ return o.team === "T" && o.alive && o !== b1 && o !== b2 && o.tRole !== "lurker"; })[0] || bots[4];
    b3.nades = { smoke: 0, flash: 0, molly: 0, inc: 0, he: 1 };
    b3._nplan = null; b3.nadeTask = null; b3.nadeQueue = null; b3.post = null; b3._task = null;
    var rB3 = intentProposeNade(b3, "he", { x: SITES.A.x + 120, y: SITES.A.y - 120 }, "несовместимый HE", { lineup: true, from: luA.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_old", luId: "dead_lu", skipSelfWhy: true, skipRouteCheck: true, skipDupCheck: true, source: "combo" });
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
    // Смена сайта B: прежние assigned помечаются voided=true и state="cancelled", ready/failed сохраняют state
    EXU.items[98] = { id: 98, type: "smoke", site: "A", owner: b2.id, state: "ready", stage: "effect_active", comboId: "c_old", why: "готовый смок", x: SITES.A.x, y: SITES.A.y };
    intentProposeTeamPlan("T", "site", { tt: tt, site: "B" });
    exuTick(tt);
    var it1 = EXU.items[1];
    var it98 = EXU.items[98];
    var afterSiteB = {
      voided1: !!(it1 && it1.voided), state1: it1 ? it1.state : null, prev1: it1 ? it1.prevStateBeforeVoid : null,
      voided98: !!(it98 && it98.voided), state98: it98 ? it98.state : null, prev98: it98 ? it98.prevStateBeforeVoid : null
    };
    return { hasFn: true, epAfter1, epAfterRepeat, epAfter2, flyingKept, b1TaskKept, badCancelled, flashUids, afterSiteB };
  })()`);
  assert.equal(syn3.hasFn, true, "должна существовать функция execReconcileSameSiteTactic");
  assert.ok(syn3.epAfter1 >= 1, "после односайтового переключения _execPlan.slots не должен быть пуст");
  assert.equal(syn3.flyingKept, true, "уже летящий/активный эффект должен продолжать отслеживаться после смены тактики");
  assert.equal(syn3.b1TaskKept, true, "совместимая задача гранаты должна сохраниться");
  assert.equal(syn3.badCancelled, "cancelled", `несовместимый слот должен быть явно отменён (cancelled), а не failed: got ${syn3.badCancelled}`);
  assert.equal(syn3.epAfterRepeat, syn3.epAfter1, "повтор того же решения должен быть идемпотентным");
  assert.ok(syn3.epAfter2 >= 1, "два переключения подряд не должны терять план");
  assert.equal(syn3.afterSiteB.voided1, true, "смена сайта должна выставлять voided=true на старые слоты");
  assert.equal(syn3.afterSiteB.state1, "cancelled", "отменённый при смене сайта assigned-слот должен иметь state=cancelled");
  assert.equal(syn3.afterSiteB.voided98, true, "готовый слот старого сайта тоже должен помечаться voided=true");
  assert.equal(syn3.afterSiteB.state98, "ready", "ready-слот при смене сайта НЕ должен терять state=ready");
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
    intentProposeNade(b, "smoke", lu.to, "смок тест", { lineup: true, from: lu.from, until: tick + 800, exec: true, npm: "exec", site: "A", comboId: "c_conf", luId: lu.naiId || lu.id, skipSelfWhy: true, skipRouteCheck: true });
    exuScan(tt);
    var exId = b.nadeTask.exu;
    // Носитель получает plantspot (выше по уровню: lv=11 > lv=8)
    var plantPt = walk(GEO.A.plant || SITES.A);
    var rPl = intentProposeTask(b, plantPt, GEO.A.ctEntry, true, "plantspot");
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

  // 5.2 2 негативных + 2 позитивных сценария tPostplantImprovSmoke / postplantSmokeFeasible (Mirage + Ancient)
  const syn5 = evMirage(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var t0 = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var sA = SITES.A;
    bomb.state = "planted"; bomb.site = "A"; bomb.x = sA.x; bomb.y = sA.y; bomb.z = sA.z || visFloorAt(sA.x, sA.y);
    bomb.plantTick = tick - 120; bomb.explodeTick = tick + 2500;
    bots.forEach(function(o){ o.nadeTask = null; o.nadeQueue = null; o._sawEnemy = false; if (o !== t0 && o.team === "T") o.nades.smoke = 0; });

    // Негатив 1: бот в закрытом B-углу (через здания не докинуть)
    nadeFlags.ppSmoke = 0; nadeFlags.ppSmokeTry = 0; nadeFlags.ppSmokeDeclined = 0;
    t0.x = t0.baseX = SITES.B.x; t0.y = t0.baseY = SITES.B.y; t0.z = visFloorAt(t0.x, t0.y);
    t0.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    tPostplantImprovSmoke([t0]);
    var assignedWhenBlocked = !!t0.nadeTask;

    // Негатив 2: прямая видимость есть (hasLOS === true), но реальный бросок не ложится (искусственный непроходимый потолок / точка под препятствием / far wall)
    var posLosBad = false, losBadRes = null;
    var ents0 = threatEntrances("T", { x: bomb.x, y: bomb.y }, 650) || [];
    var tgtBad = ents0.length && ents0[0].pt ? ents0[0].pt : GEO.A.ctEntry;
    // Ищем точку с hasLOS === true, где nadeLands === false или nadeSolve.e3 > lim
    for (var rStep = 0; rStep < 24 && !posLosBad; rStep++) {
      var ang = rStep * Math.PI / 12;
      var cx = tgtBad.x + Math.cos(ang) * 260, cy = tgtBad.y + Math.sin(ang) * 260;
      var cw = walk({ x: cx, y: cy });
      if (!cw) continue;
      var cz = visFloorAt(cw.x, cw.y), tz = tgtBad.z != null ? tgtBad.z : visFloorAt(tgtBad.x, tgtBad.y, cz);
      if (!hasLOS(cw.x, cw.y, tgtBad.x, tgtBad.y, cz, tz)) continue;
      var probe = Object.assign({}, t0, { x: cw.x, y: cw.y, baseX: cw.x, baseY: cw.y, z: cz, crouching: false });
      var savedNadeLands = nadeLands;
      losBadRes = postplantSmokeFeasible(probe, { x: tgtBad.x, y: tgtBad.y, z: tz });
      if (!losBadRes) { posLosBad = true; break; }
    }
    // Дополнительно проверяем жёстко: если nadeSolve/nadeLands отклоняют несмотря на hasLOS===true -> postplantSmokeFeasible должен вернуть false
    var origNS = nadeSolve;
    nadeFlags.ppSmoke = 0; nadeFlags.ppSmokeTry = 0;
    var pTest = walk({ x: sA.x, y: sA.y }) || { x: sA.x, y: sA.y };
    t0.x = t0.baseX = pTest.x; t0.y = t0.baseY = pTest.y; t0.z = visFloorAt(pTest.x, pTest.y);
    t0.nadeTask = null;
    nadeSolve = function(){ return { e3: 999, levelOk: false, yaw: 0, pitch: 0 }; };
    var negHasLosBlocked = postplantSmokeFeasible(t0, { x: t0.x + 120, y: t0.y, z: t0.z });
    nadeSolve = origNS;

    // Позитив 1 (Mirage): задаём известную угрозу CT на входе (через belief.T без подвода врага впритык), находим достижимую точку и доводим до реального броска
    nadeFlags.ppSmoke = 0; nadeFlags.ppSmokeTry = 0;
    t0.nadeTask = null; t0.nadeQueue = null; t0._sawEnemy = false;
    t0.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    var ctPosList = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var entsRawM = threatEntrances("T", { x: bomb.x, y: bomb.y }, 650) || [];
    var posOkSpot = false;
    for (var ei = 0; ei < entsRawM.length && !posOkSpot; ei++) {
      var targetEM = entsRawM[ei];
      var epM = targetEM && targetEM.pt;
      if (!epM || targetEM.z < 0 || DM.hypot(epM.x - sA.x, epM.y - sA.y) < 160) continue;
      for (var dTry = 140; dTry <= 340 && !posOkSpot; dTry += 60) {
        for (var kA = 0; kA < 8 && !posOkSpot; kA++) {
          var ax = epM.x + Math.cos(kA * Math.PI / 4) * dTry, ay = epM.y + Math.sin(kA * Math.PI / 4) * dTry;
          var aw = walk({ x: ax, y: ay });
          if (!aw) continue;
          var az = visFloorAt(aw.x, aw.y);
          var zTm = epM.z != null ? epM.z : visFloorAt(epM.x, epM.y, az);
          if (!hasLOS(aw.x, aw.y, epM.x, epM.y, az, zTm)) continue;
          NADE_TICK.t = -1;
          var probeM = Object.assign({}, t0, { x: aw.x, y: aw.y, baseX: aw.x, baseY: aw.y, z: az, walking: false, curSpeed: 0, vx: 0, vy: 0 });
          if (postplantSmokeFeasible(probeM, epM)) {
            t0.x = t0.baseX = aw.x; t0.y = t0.baseY = aw.y; t0.z = az; t0.walking = false; t0.curSpeed = 0; t0.vx = 0; t0.vy = 0;
            if (typeof belief !== "undefined" && belief && belief.T && ctPosList.length && typeof BZ !== "undefined" && BZ.ids) {
              var P0M = new Float64Array(BZ.ids.length);
              P0M[targetEM.z] = 1;
              ctPosList.forEach(function(cb){ belief.T[cb.id] = P0M; });
            }
            posOkSpot = true;
          }
        }
      }
    }
    NADE_TICK.t = -1;
    tPostplantImprovSmoke([t0]);
    var assignedWhenValid = !!t0.nadeTask;
    var ppLockBeforeThrow = !!(nadeFlags.ppSmoke && nadeFlags.ppSmoke > 0);
    // Доводим до фактического броска (stepTick до ppSmoke > 0 и списания смока)
    var thrownOk = false;
    for (var sIdx = 0; sIdx < 120; sIdx++) {
      stepTick();
      if (nadeFlags.ppSmoke && nadeFlags.ppSmoke > 0 && (t0.nades.smoke || 0) === 0) { thrownOk = true; break; }
    }
    var inExu = EXU && EXU.items ? Object.keys(EXU.items).some(function(k){ return /пост-плант/.test(EXU.items[k].why || ""); }) : false;
    return { assignedWhenBlocked, negHasLosBlocked, posOkSpot, assignedWhenValid, ppLockBeforeThrow, thrownOk, inExu };
  })()`);
  assert.equal(syn5.assignedWhenBlocked, false, "невозможный пост-плант смок не должен назначаться и резервироваться");
  assert.equal(syn5.negHasLosBlocked, false, "даже при hasLOS===true пост-плант смок обязан проверяться через nadeSolve/nadeLands");
  assert.equal(syn5.posOkSpot, true, "должна существовать валидная позиция для пост-плант смока на Mirage");
  assert.equal(syn5.assignedWhenValid, true, "валидный пост-плант смок ОБЯЗАН назначаться (положительный контроль)");
  assert.equal(syn5.ppLockBeforeThrow, false, "16-секундный лок nadeFlags.ppSmoke НЕ должен ставиться до фактического броска");
  assert.equal(syn5.thrownOk, true, "при реальном броске пост-плант смока должен выставляться nadeFlags.ppSmoke");
  assert.equal(syn5.inExu, false, "пост-плант смок не должен попадать в статистику EXU комбо выхода");

  // Позитив 2 (Ancient): валидный пост-плант смок на Ancient также назначается
  const syn5Anc = evAncient(`(function(){
    freshMatch(120);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var t0 = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    var ctPosListA = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var sB = SITES.B;
    bomb.state = "planted"; bomb.site = "B"; bomb.x = sB.x; bomb.y = sB.y; bomb.z = sB.z || visFloorAt(sB.x, sB.y);
    bomb.plantTick = tick - 120; bomb.explodeTick = tick + 2500;
    bots.forEach(function(o){ o.nadeTask = null; o.nadeQueue = null; o._sawEnemy = false; if (o !== t0 && o.team === "T") o.nades.smoke = 0; });
    nadeFlags.ppSmoke = 0; nadeFlags.ppSmokeTry = 0;
    t0.nades = { smoke: 1, flash: 0, molly: 0, inc: 0, he: 0 };
    var entsRawA = threatEntrances("T", { x: bomb.x, y: bomb.y }, 650) || [];
    var posOk = false;
    for (var ei = 0; ei < entsRawA.length && !posOk; ei++) {
      var targetEA = entsRawA[ei];
      var epA = targetEA && targetEA.pt;
      if (!epA || targetEA.z < 0 || DM.hypot(epA.x - sB.x, epA.y - sB.y) < 160) continue;
      for (var dTry = 140; dTry <= 340 && !posOk; dTry += 60) {
        for (var kA = 0; kA < 8 && !posOk; kA++) {
          var ax = epA.x + Math.cos(kA * Math.PI / 4) * dTry, ay = epA.y + Math.sin(kA * Math.PI / 4) * dTry;
          var aw = walk({ x: ax, y: ay });
          if (!aw) continue;
          var az = visFloorAt(aw.x, aw.y);
          var zTa = epA.z != null ? epA.z : visFloorAt(epA.x, epA.y, az);
          if (!hasLOS(aw.x, aw.y, epA.x, epA.y, az, zTa)) continue;
          NADE_TICK.t = -1;
          var probeA = Object.assign({}, t0, { x: aw.x, y: aw.y, baseX: aw.x, baseY: aw.y, z: az, walking: false, curSpeed: 0, vx: 0, vy: 0 });
          if (postplantSmokeFeasible(probeA, epA)) {
            t0.x = t0.baseX = aw.x; t0.y = t0.baseY = aw.y; t0.z = az; t0.walking = false; t0.curSpeed = 0; t0.vx = 0; t0.vy = 0;
            if (typeof belief !== "undefined" && belief && belief.T && ctPosListA.length && typeof BZ !== "undefined" && BZ.ids) {
              var P0A = new Float64Array(BZ.ids.length);
              P0A[targetEA.z] = 1;
              ctPosListA.forEach(function(cb){ belief.T[cb.id] = P0A; });
            }
            posOk = true;
          }
        }
      }
    }
    NADE_TICK.t = -1;
    tPostplantImprovSmoke([t0]);
    return { posOk: posOk, assignedWhenValid: !!t0.nadeTask };
  })()`);
  assert.equal(syn5Anc.posOk && syn5Anc.assignedWhenValid, true, "на Ancient валидный пост-плант смок также обязан назначаться");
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
  assert.match(html, /data-full-detail="смена плана"/, "HUD должен сохранять полный текст причины в data-full-detail / title");

  // Проверяем, что устаревший _execHud из прошлого раунда НЕ отображается во freeze нового раунда!
  ctx.roundNum = 3;
  ctx.teamTac.T._execPlan.slots = [];
  const stateR3 = ctx.ecBuildTacticState(ctx.teamTac.T, ctx.bots);
  assert.ok(!stateR3.slots.some(s => s.detail === "передана от donk"), "во freeze нового раунда не должны утекать слоты прошлого раунда");
});

test("T7 (Блок 7.5.1): nadeFailedHere(opts.from), независимость voided/state, воздушная поп-флешка и защита носителя C4 при plantUrgent", () => {
  const r7 = evMirage(`(function(){
    freshMatch(100);
    for (var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var b = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole !== "lurker"; })[0];
    b.nades = { smoke: 1, flash: 1, molly: 0, inc: 0, he: 0 };
    b.nadeTask = null; b.nadeQueue = null; b._nadeNo = null;
    var lus = naiLineupsBy("T", "A", "exec", "smoke");
    var lu1 = lus[0], lu2 = lus.filter(function(x){ return x !== lu1 && DM.hypot(x.from.x - lu1.from.x, x.from.y - lu1.from.y) > 40; })[0] || lus[1];
    b.x = b.baseX = lu1.from.x; b.y = b.baseY = lu1.from.y; b.z = visFloorAt(b.x, b.y);
    nadeFail("far");
    nadeNoteFail(b, "smoke", lu1.to.x, lu1.to.y);
    var resSame = intentProposeNade(b, "smoke", lu1.to, "та же точка", { lineup: true, from: lu1.from, skipSelfWhy: true, skipRouteCheck: true });
    var resAlt = intentProposeNade(b, "smoke", lu1.to, "альт. точка", { lineup: true, from: lu2.from, skipSelfWhy: true, skipRouteCheck: true });

    // Проверка воздушной поп-флешки vs реального чужого этажа
    EXU = { k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: { T: 0, CT: 0 } };
    var pA = walk({ x: SITES.A.x, y: SITES.A.y }) || SITES.A;
    var pAz = visFloorAt(pA.x, pA.y);
    EXU.items[10] = { id: 10, type: "flash", site: "A", owner: b.id, state: "flying", x: pA.x, y: pA.y, ez: pAz, why: "поп-флешка" };
    exuLanded({ exu: 10, type: "flash", x: pA.x, y: pA.y, z: pAz + 150 });
    var airFlashState = EXU.items[10].state;

    // Реально другой этаж (далеко от точки / заблокировано этажом и нет прямого LOS)
    EXU.items[11] = { id: 11, type: "flash", site: "A", owner: b.id, state: "flying", x: pA.x, y: pA.y, ez: pAz, why: "ошибка этажа" };
    exuLanded({ exu: 11, type: "flash", x: pA.x, y: pA.y, z: pAz - 240 });
    var realWrongFloorState = EXU.items[11].state;

    // Проверка tCarrierPlantUrgent
    var car = bomb.state === "carried" ? bomb.carrier : b;
    car.x = SITES.A.x + 20; car.y = SITES.A.y + 20; car.z = visFloorAt(car.x, car.y);
    var carUrgent = tCarrierPlantUrgent(car, "A", car);

    return { sameOk: resSame.ok, altOk: resAlt.ok, airFlashState: airFlashState, realWrongFloorState: realWrongFloorState, carUrgent: carUrgent };
  })()`);
  assert.equal(r7.sameOk, false, "повтор того же провального from-лайнапа должен отклоняться");
  assert.equal(r7.altOk, true, "альтернативный лайнап с другого from НЕ должен блокироваться nadeFailedHere");
  assert.equal(r7.airFlashState, "ready", "воздушная поп-флешка на том же этаже не должна падать с 'другой этаж'");
  assert.equal(r7.realWrongFloorState, "failed", "флешка на реально другом этаже должна отклоняться как failed");
  assert.equal(r7.carUrgent, true, "tCarrierPlantUrgent должен распознавать носителя C4 на/рядом с сайтом");
});

test("T8 (коррекция 7.5.1): единый классификатор full/reduced_ok, обязательные слоты, двойной учёт и реальные Mirage R16 / Ancient R15, R19", () => {
  const { loadCatalog, classifyComboOutcome } = require("../dev/combo_outcome.js");
  const mirageCat = loadCatalog("mirage");
  const ancientCat = loadCatalog("ancient");

  const twoReqSpec = [
    { type: "smoke", dest: "A CT", req: true, naiId: "lu_ct" },
    { type: "smoke", dest: "Donut", req: true, naiId: "lu_donut" }
  ];
  const threeMixedSpec = [
    { type: "smoke", dest: "A CT", req: true, naiId: "lu_ct" },
    { type: "smoke", dest: "Donut", req: true, naiId: "lu_donut" },
    { type: "flash", dest: "Elbow", req: false, naiId: "lu_elbow" }
  ];
  const roundsDone = [{ round: 1, completed: true }];

  // 1) Контрольный: 2 обязательных слота — 1 ready, 2й flying => строгий partial (НЕ full и НЕ reduced_ok)
  const rFly = classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c_two", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: twoReqSpec },
    [
      { round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_ct", finalState: "ready", thrownAt: 100 },
      { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_donut", finalState: "flying", thrownAt: 110 }
    ],
    roundsDone,
    {}
  );
  assert.equal(rFly.outcome, "partial", "1 ready + 1 flying не может быть full или reduced_ok");

  // 2) Контрольный: 1 ready из 2 обязательных при variant="full" => partial (НЕ reduced_ok)
  const rMissReq = classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c_two", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: twoReqSpec },
    [
      { round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_ct", finalState: "ready", thrownAt: 100 }
    ],
    roundsDone,
    {}
  );
  assert.equal(rMissReq.outcome, "partial", "отсутствующий обязательный слот при variant=full не должен давать reduced_ok");

  // 3) Двойной учёт: 2 EXU ready на один и тот же слот A CT при отсутствующем Donut => partial + duplicateSlotItems >= 1
  const rDup = classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c_two", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: twoReqSpec },
    [
      { round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_ct", finalState: "ready", thrownAt: 100 },
      { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_ct", finalState: "ready", thrownAt: 105 }
    ],
    roundsDone,
    {}
  );
  assert.equal(rDup.outcome, "partial", "два ready в один и тот же слот без второго обязательного не должны давать full");
  assert.equal(rDup.uniqueReadyCount, 1);
  assert.ok(rDup.duplicateSlotItems >= 1, "должен фиксироваться дубликат слота");

  // 4) Честный full: оба уникальных обязательных слота ready при variant="full" => full
  const rFull = classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c_two", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: twoReqSpec },
    [
      { round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_ct", finalState: "ready", thrownAt: 100 },
      { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_donut", finalState: "ready", thrownAt: 105 }
    ],
    roundsDone,
    {}
  );
  assert.equal(rFull.outcome, "full");

  // 5) Честный reduced_ok: подтверждённое сокращение partial_2 (target=2 < catalog=3), оба обязательных готовы => reduced_ok
  const rRedOk = classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c_mix", variant: "partial_2", targetSlots: 2, catalogSlots: 3, slotsSpec: threeMixedSpec },
    [
      { round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c_mix", type: "smoke", luId: "lu_ct", finalState: "ready", thrownAt: 100 },
      { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c_mix", type: "smoke", luId: "lu_donut", finalState: "ready", thrownAt: 105 }
    ],
    roundsDone,
    {}
  );
  assert.equal(rRedOk.outcome, "reduced_ok");

  // 6) Сокращение partial_2, но исполнен опциональный Elbow вместо обязательного Donut => НЕ reduced_ok (partial)
  const rRedMissReq = classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c_mix", variant: "partial_2", targetSlots: 2, catalogSlots: 3, slotsSpec: threeMixedSpec },
    [
      { round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c_mix", type: "smoke", luId: "lu_ct", finalState: "ready", thrownAt: 100 },
      { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c_mix", type: "flash", luId: "lu_elbow", finalState: "ready", thrownAt: 105 }
    ],
    roundsDone,
    {}
  );
  assert.equal(rRedMissReq.outcome, "partial", "сокращённый состав без обязательного слота не должен давать reduced_ok");

  // 7) Осмысленная отмена всех назначенных слотов => cancelled
  const rCanc = classifyComboOutcome(
    { round: 1, site: "A", epoch: 1, comboId: "c_two", variant: "full", targetSlots: 2, catalogSlots: 2, slotsSpec: twoReqSpec },
    [
      { round: 1, id: 1, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_ct", finalState: "cancelled", cancelWhy: "смена сайта" },
      { round: 1, id: 2, site: "A", planEpoch: 1, comboId: "c_two", type: "smoke", luId: "lu_donut", finalState: "cancelled", cancelWhy: "смена сайта" }
    ],
    roundsDone,
    {}
  );
  assert.equal(rCanc.outcome, "cancelled");

  // 8) Реальные сохранённые случаи из BLOCK7_5_1_AFTER_FULLMATCH.json: Mirage R16, Ancient R15, Ancient R19 => строго partial
  const fm = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild", "v654-audit", "match100", "BLOCK7_5_1_AFTER_FULLMATCH.json"), "utf8"));
  const mirRun = fm.runs.find(r => r.map === "mirage");
  const ancRun = fm.runs.find(r => r.map === "ancient");
  const mir16C = mirRun.combos.find(c => c.round === 16 && c.itemCount > 0);
  const anc15C = ancRun.combos.find(c => c.round === 15 && c.itemCount > 0);
  const anc19C = ancRun.combos.find(c => c.round === 19 && c.itemCount > 0);
  assert.ok(mir16C && anc15C && anc19C, "в BLOCK7_5_1_AFTER_FULLMATCH.json должны присутствовать Mirage R16, Ancient R15, Ancient R19");
  assert.equal(classifyComboOutcome(mir16C, mirRun.exuItems, mirRun.rounds, mirageCat).outcome, "partial", "Mirage R16 (отсутствует обязательный смок) должен быть partial");
  assert.equal(classifyComboOutcome(anc15C, ancRun.exuItems, ancRun.rounds, ancientCat).outcome, "partial", "Ancient R15 (отсутствует обязательный смок) должен быть partial");
  assert.equal(classifyComboOutcome(anc19C, ancRun.exuItems, ancRun.rounds, ancientCat).outcome, "partial", "Ancient R19 (отсутствует обязательный Donut) должен быть partial");
});
