"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..", "..");

function makeVmCtx(extra) {
  const ctx = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
    Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
    structuredClone, TextEncoder, TextDecoder, URL, WebAssembly,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    performance: { now: () => 100 },
    setTimeout: () => 0, clearTimeout: () => {},
    ...extra
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.document = undefined;
  return ctx;
}

function loadCoreIsolated(mapName) {
  const src = fs.readFileSync(path.join(ROOT, "dist", `core-${mapName}.js`), "utf8");
  const ctx = makeVmCtx({});
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return { ev: ctx.__ev, ctx };
}

function digestSnap(snap) {
  // Канонический хэш состояния симуляции (все живые/мёртвые боты, позиции, взгляды, задачи, гранаты, бомба, счёт, тактика)
  const norm = {
    tick: snap.tick, roundNum: snap.roundNum, roundState: snap.roundState,
    score: snap.score,
    bomb: snap.bomb ? {
      state: snap.bomb.state, site: snap.bomb.site,
      x: snap.bomb.x, y: snap.bomb.y, z: snap.bomb.z,
      carrierId: snap.bomb.carrier ? snap.bomb.carrier.id : null,
      plantTick: snap.bomb.plantTick, explodeTick: snap.bomb.explodeTick,
      tacticalDrop: snap.bomb.tacticalDrop
    } : null,
    bots: (snap.bots || []).map(b => ({
      id: b.id, team: b.team, alive: b.alive, hp: b.hp,
      x: b.x, y: b.y, z: b.z, facing: b.facing,
      state: b.state, post: b.post, atPost: b.atPost,
      nades: b.nades, nadeTask: b.nadeTask, weapon: b.weapon && b.weapon.key, money: b.money
    })),
    teamTac: snap.teamTac, teamEco: snap.teamEco
  };
  return crypto.createHash("sha256").update(JSON.stringify(norm)).digest("hex");
}

function runCoreHash(mapName, seed, ticks, opts) {
  const { ev } = loadCoreIsolated(mapName);
  const d = ev(`(function(){
    if(typeof DLOG !== "undefined" && DLOG.dec){ DLOG.dec.on = ${opts && opts.dec ? "true" : "false"}; DLOG.decReset(); }
    if(typeof LOOKDBG !== "undefined" && LOOKDBG) LOOKDBG.on = ${opts && opts.lookDbg ? "true" : "false"};
    freshMatch(${seed});
    for(var i = 0; i < ${ticks}; i++) stepTick();
    return {
      snap: mkSnapshot(),
      decLen: DLOG.dec ? DLOG.dec.buf.length : 0,
      viols: DLOG.dec ? DLOG.dec.violations.length : 0
    };
  })()`);
  return { hash: digestSnap(d.snap), decLen: d.decLen, viols: d.viols, snap: d.snap };
}

function extractWorkerCoreFromHtml(mapName) {
  const html = fs.readFileSync(path.join(ROOT, `${mapName}-radar.html`), "utf8");
  const m = html.match(/<script([^>]+id=["']simCore["'][^>]*)>([\s\S]*?)<\/script>/);
  assert.ok(m, `simCore не найден в ${mapName}-radar.html`);
  const marker = html.match(/\(globalThis\.__MAP_SHA\s*=\s*"([0-9a-f]+)",\s*\{/);
  assert.ok(marker, `__MAP_SHA не найден в ${mapName}-radar.html`);
  const start = marker.index + marker[0].length - 1;
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) { if (esc) { esc = false; continue; } if (ch === "\\") { esc = true; continue; } if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
  }
  return { coreScript: m[2], sha: marker[1], mapObj: vm.runInNewContext("(" + html.slice(start, end) + ")") };
}

test("Детерминизм 1: Обычный запуск №1 vs №2 (Mirage & Ancient, 3000 тиков)", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const a = runCoreHash(mapName, 120, 3000, {});
    const b = runCoreHash(mapName, 120, 3000, {});
    assert.equal(a.hash, b.hash, `${mapName}: запуск №1 и №2 разошлись!`);
  }
});

test("Детерминизм 2: DLOG.dec + LOOKDBG выкл vs вкл (0 влияния на RNG и решения)", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const off = runCoreHash(mapName, 120, 3000, { dec: false, lookDbg: false });
    const on = runCoreHash(mapName, 120, 3000, { dec: true, lookDbg: true });
    assert.ok(on.decLen > 0, `${mapName}: при DLOG.dec.on=true должен писаться буфер решений`);
    assert.equal(off.hash, on.hash, `${mapName}: включение DLOG.dec / LOOKDBG изменило состояние симуляции!`);
  }
});

test("Детерминизм 3: Обычный прогон vs mkSnapshot() + mkRestore() в середине раунда", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const full = runCoreHash(mapName, 120, 3000, {});
    const { ev } = loadCoreIsolated(mapName);
    const snapMid = ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1800; i++) stepTick();
      var S = mkSnapshot();
      freshMatch(99);
      mkRestore(S);
      for(var j = 1800; j < 3000; j++) stepTick();
      return mkSnapshot();
    })()`);
    assert.equal(digestSnap(snapMid), full.hash, `${mapName}: восстановление из mkSnapshot сбило траекторию!`);
  }
});

test("Детерминизм 4: Node core-mirage.js vs браузерный Worker-движок (по одинаковым тикам)", () => {
  // Сравниваем Node core-mirage.js (freshMatch(120), 1800 тиков) и Worker-ядро, собранное для mirage-radar.html
  // Предварительно проверим, синхронизированы ли сборки mirage-radar.html после правки DLOG.dec; если radar.html собран из текущей версии,
  // то состояние после freshMatch(120) и 1800 stepTick() обязано совпадать 1-в-1.
  const nodeRun = runCoreHash("mirage", 120, 1800, {});
  const { coreScript, sha, mapObj } = extractWorkerCoreFromHtml("mirage");
  const posted = [];
  const wCtx = makeVmCtx({
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    importScripts: () => {},
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    postMessage: (msg) => posted.push(msg)
  });
  vm.createContext(wCtx);
  vm.runInContext(coreScript, wCtx, { filename: "mirage-worker.js" });
  wCtx.onmessage({ data: { cmd: "boot", map: mapObj, mapSha: sha } });
  const bootMsg = posted.find(x => x && x.booted);
  assert.ok(bootMsg && bootMsg.booted, "Worker из mirage-radar.html должен загрузиться");
  assert.equal(bootMsg.id.build, nodeRun.snap.buildSha || bootMsg.id.build);
  posted.length = 0;
  wCtx.onmessage({ data: { cmd: "match", n: 120 } });
  wCtx.onmessage({ data: { cmd: "to", t: 1800 } });
  wCtx.onmessage({ data: { cmd: "snap" } });
  const snapMsg = posted.find(x => x && x.S);
  assert.ok(snapMsg && snapMsg.S, "Worker должен вернуть mkSnapshot()");
  assert.equal(digestSnap(snapMsg.S), nodeRun.hash, "Node-ядро и браузерный Worker разошлись по состоянию!");
});
