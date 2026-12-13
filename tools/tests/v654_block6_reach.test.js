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

function runReachProofsForMap(mapName) {
  const ev = loadCore(mapName);
  return JSON.parse(ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var team = "CT";
    var sp = team === "CT" ? T_SPAWN : CT_SPAWN;
    var enemyIds = bots.filter(function(o){ return o.team !== team && o.alive; }).map(function(o){ return o.id; });
    var z0 = bzOf(sp.x, sp.y);
    var testU = -1, testV = -1;
    for(var zi = 0; zi < BZ.ids.length && testV < 0; zi++){
      if(zi === z0 || !BZ.nbr[zi] || !BZ.nbr[zi].length) continue;
      for(var ni = 0; ni < BZ.nbr[zi].length; ni++){
        var candV = BZ.nbr[zi][ni];
        if(candV !== z0 && candV !== zi){ testU = zi; testV = candV; break; }
      }
    }
    var res = {};

    // REG-REACH-1: Однократная очистка зоны v (при u с ранним REACH[u] << tick)
    tick = roundStartTick + 640;
    reachReset();
    REACH[team].fill(tick - 500);
    for(var eid in REACH_E[team]){ REACH_E[team][eid].fill(tick - 500); }
    reachStep(team, [[testV, 0.92]]);
    var afterClear = REACH[team][testV];
    tick += 16;
    reachStep(team, []);
    var after16 = REACH[team][testV];
    res["REG-REACH-1"] = {
      ok: afterClear > (tick - 16) && after16 > tick,
      afterClear: Math.round(afterClear), after16: Math.round(after16), tickNow: tick
    };

    // REG-REACH-2: Непрерывное наблюдение >= 128 тиков
    tick = roundStartTick + 640;
    reachReset();
    var stayedClosed = true;
    for(var k = 0; k < 8; k++){
      tick += 16;
      reachStep(team, [[testV, 0.92]]);
      if(REACH[team][testV] <= tick) stayedClosed = false;
    }
    res["REG-REACH-2"] = { ok: stayedClosed };

    // REG-REACH-3: После прекращения наблюдения зона открывается
    var openedAt = -1;
    for(var k3 = 0; k3 < 160; k3++){
      tick += 16;
      reachStep(team, []);
      if(REACH[team][testV] <= tick){ openedAt = tick; break; }
    }
    res["REG-REACH-3"] = { ok: openedAt > 0, openedAt: openedAt };

    // REG-REACH-4: Повторная очистка сбрасывает таймер от последнего наблюдения
    tick = roundStartTick + 640;
    reachReset();
    REACH[team].fill(tick - 400);
    for(var eid4 in REACH_E[team]) REACH_E[team][eid4].fill(tick - 400);
    reachStep(team, [[testV, 0.92]]);
    var firstR = REACH[team][testV];
    tick += 16;
    reachStep(team, []);
    tick += 16;
    reachStep(team, [[testV, 0.92]]);
    var secondR = REACH[team][testV];
    res["REG-REACH-4"] = { ok: secondR >= firstR && secondR > tick, firstR: firstR, secondR: secondR };

    // REG-REACH-5: Несколько независимых путей
    var altU = (BZ.nbr[testV] || []).filter(function(n){ return n !== testU && n !== testV; })[0];
    if(altU != null){
      tick = roundStartTick + 640;
      reachReset();
      REACH[team].fill(tick - 400);
      for(var eid5 in REACH_E[team]) REACH_E[team][eid5].fill(tick - 400);
      reachStep(team, [[testU, 0.92], [testV, 0.92]]);
      var openViaAlt = -1;
      for(var k5 = 0; k5 < 160; k5++){
        tick += 16;
        reachStep(team, [[testU, 0.92]]);
        if(REACH[team][testV] <= tick){ openViaAlt = tick; break; }
      }
      res["REG-REACH-5"] = { ok: openViaAlt > 0, openViaAlt: openViaAlt };
    } else {
      res["REG-REACH-5"] = { ok: true, skipped: true };
    }

    // REG-REACH-6: Новый подтверждённый контакт открывает зону немедленно
    tick = roundStartTick + 640;
    reachReset();
    reachStep(team, [[testV, 0.92]]);
    var cv = BZ.cent[testV];
    reachOpen(team, cv.x, cv.y, enemyIds[0]);
    reachStep(team, [[testV, 0.92]]);
    res["REG-REACH-6"] = { ok: REACH[team][testV] <= tick };

    // REG-REACH-7: Частично просмотренная зона (вес < 0.5) не закрывается
    tick = roundStartTick + 640;
    reachReset();
    REACH[team][testV] = tick - 10;
    for(var eid7 in REACH_E[team]) REACH_E[team][eid7][testV] = tick - 10;
    reachStep(team, [[testV, 0.35]]);
    res["REG-REACH-7"] = { ok: REACH[team][testV] <= tick };

    return JSON.stringify(res);
  })()`));
}

test("Блок 6 (REG-REACH-1..7): Mirage — все 7 доказательств REACH проходят", () => {
  const res = runReachProofsForMap("mirage");
  for (let i = 1; i <= 7; i++) {
    assert.equal(res[`REG-REACH-${i}`].ok, true, `mirage REG-REACH-${i}: ${JSON.stringify(res[`REG-REACH-${i}`])}`);
  }
});

test("Блок 6 (REG-REACH-1..7): Ancient — все 7 доказательств REACH проходят", () => {
  const res = runReachProofsForMap("ancient");
  for (let i = 1; i <= 7; i++) {
    assert.equal(res[`REG-REACH-${i}`].ok, true, `ancient REG-REACH-${i}: ${JSON.stringify(res[`REG-REACH-${i}`])}`);
  }
});

test("Блок 6 (REG-013A): LAST_CLEAR не ставится при активном контакте в зоне союзника + сохранность REACH_CLR в snapshot", () => {
  const ev = loadCore("mirage");
  const out = JSON.parse(ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var t0 = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var zb = bzOf(ct.x, ct.y);
    // Убираем обзор врагов, приводим шаг к BELIEF_STEP, открываем врага в зоне ct через звук/радар
    t0.x = ct.x + 20; t0.y = ct.y + 20;
    ct._visible = [];
    var stepTickAlign = tick + (BELIEF_STEP - (tick % BELIEF_STEP)) % BELIEF_STEP;
    tick = stepTickAlign;
    LAST_CLEAR.CT[zb] = -1e9;
    reachOpen("CT", ct.x, ct.y, t0.id);
    beliefTick();
    var reachAfter = REACH.CT[zb];
    var lcAfter = LAST_CLEAR.CT[zb];

    // Проверяем сохранность REACH_CLR через mkSnapshot / mkRestore
    var someEnemy = Object.keys(REACH_CLR.CT)[0];
    REACH_CLR.CT[someEnemy][zb] = tick - 12;
    var snap = mkSnapshot();
    REACH_CLR.CT[someEnemy][zb] = -1e9;
    mkRestore(snap);
    var restoredClr = REACH_CLR.CT[someEnemy][zb];

    return JSON.stringify({
      reachOpenTick: reachAfter <= tick,
      lcNotFalseTick: lcAfter !== tick,
      restoredOk: restoredClr === tick - 12,
      reachAfter: reachAfter, lcAfter: lcAfter, tickNow: tick, restoredClr: restoredClr
    });
  })()`));
  assert.equal(out.reachOpenTick, true, JSON.stringify(out));
  assert.equal(out.lcNotFalseTick, true, JSON.stringify(out));
  assert.equal(out.restoredOk, true, JSON.stringify(out));
});
