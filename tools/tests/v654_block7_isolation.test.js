"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const http = require("node:http");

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

function getPlaywright() {
  try { return require("playwright"); } catch (_) {}
  if (process.env.APPDATA) {
    try { return require(path.join(process.env.APPDATA, "npm", "node_modules", "playwright")); } catch (_) {}
  }
  return null;
}

function isUrlUp(url) {
  return new Promise((resolve) => {
    const req = http.get(url, (res) => { res.resume(); resolve(res.statusCode < 500); });
    req.on("error", () => resolve(false));
    req.setTimeout(1500, () => { req.destroy(); resolve(false); });
  });
}

test("Блок 7.1 (REG-014): Повторный freshMatch(120) после другого matchNum (77) бит-в-бит на Mirage и Ancient (3000 тиков)", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const clean = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 3000; i++) stepTick();
      return mkSnapshot();
    })()`);
    const reuse = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(77);
      for(var i = 0; i < 1800; i++) stepTick();
      freshMatch(120);
      for(var i = 0; i < 3000; i++) stepTick();
      return mkSnapshot();
    })()`);
    assert.equal(digestSnap(reuse), digestSnap(clean), `${mapName}: freshMatch(77) -> freshMatch(120) разошёлся!`);
  }
});

test("Блок 7.2 (REG-014): Повторный freshMatch(120) с ТЕМ ЖЕ matchNum (120) бит-в-бит на Mirage и Ancient (3000 тиков)", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const clean = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 3000; i++) stepTick();
      return mkSnapshot();
    })()`);
    const sameId = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 3600; i++) stepTick();
      freshMatch(120);
      for(var i = 0; i < 3000; i++) stepTick();
      return mkSnapshot();
    })()`);
    assert.equal(digestSnap(sameId), digestSnap(clean), `${mapName}: повторный freshMatch(120) -> freshMatch(120) разошёлся!`);
  }
});

test("Блок 7.3 (REG-014): Повторный freshMatch(120) после смены сторон (swapSides) и живых тиков второй половины", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const clean = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 3000; i++) stepTick();
      return mkSnapshot();
    })()`);
    const afterSwap = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(77);
      for(var i = 0; i < 1600; i++) stepTick();
      roundNum = HALF_ROUNDS;
      score = { CT: 7, T: 5 };
      resetRound();
      assert_swapped: { if(SIDE_TEAM.T === "sp") throw new Error("side swap failed"); }
      for(var j = 0; j < 1800; j++) stepTick();
      freshMatch(120);
      for(var k = 0; k < 3000; k++) stepTick();
      return mkSnapshot();
    })()`);
    assert.equal(digestSnap(afterSwap), digestSnap(clean), `${mapName}: freshMatch(120) после swapSides разошёлся!`);
  }
});

test("Блок 7.4 (REG-014): mkSnapshot/mkRestore с активными кэшами и MAP._steerMem/_pickClaims при откате на том же matchNum", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const full = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 3000; i++) stepTick();
      return mkSnapshot();
    })()`);
    const restored = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1500; i++) stepTick();
      var S = mkSnapshot();
      for(var j = 0; j < 1200; j++) stepTick();
      freshMatch(120);
      for(var w = 0; w < 1100; w++) stepTick();
      mkRestore(S);
      for(var k = 1500; k < 3000; k++) stepTick();
      return mkSnapshot();
    })()`);
    assert.equal(digestSnap(restored), digestSnap(full), `${mapName}: mkRestore после повторного прогона того же matchNum разошёлся!`);
  }
});

test("Блок 7.5 (REG-014): Node vs Browser Worker (Mirage & Ancient) после повторного матча 77 -> 120", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const nodeClean = loadCoreIsolated(mapName).ev(`(function(){
      freshMatch(120);
      for(var i = 0; i < 1800; i++) stepTick();
      return mkSnapshot();
    })()`);
    const { coreScript, sha, mapObj } = extractWorkerCoreFromHtml(mapName);
    const posted = [];
    const wCtx = makeVmCtx({
      importScripts: () => {},
      localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      postMessage: (msg) => posted.push(msg)
    });
    vm.createContext(wCtx);
    vm.runInContext(coreScript, wCtx, { filename: `${mapName}-worker.js` });
    wCtx.onmessage({ data: { cmd: "boot", map: mapObj, mapSha: sha } });
    const bootMsg = posted.find(x => x && x.booted);
    assert.ok(bootMsg && bootMsg.booted, `${mapName}: Worker должен загрузиться`);
    posted.length = 0;
    wCtx.onmessage({ data: { cmd: "match", n: 77 } });
    wCtx.onmessage({ data: { cmd: "to", t: 1800 } });
    wCtx.onmessage({ data: { cmd: "match", n: 120 } });
    wCtx.onmessage({ data: { cmd: "to", t: 1800 } });
    wCtx.onmessage({ data: { cmd: "snap" } });
    const snapMsg = posted.find(x => x && x.S);
    assert.ok(snapMsg && snapMsg.S, `${mapName}: Worker должен вернуть mkSnapshot()`);
    assert.equal(digestSnap(snapMsg.S), digestSnap(nodeClean), `${mapName}: Worker 77 -> 120 разошёлся с чистым Node!`);
  }
});

test("Блок 7.6 (REG-014): Browser Main Thread (?worker=0) 77 -> 120 vs чистый Node на Mirage и Ancient", async (t) => {
  const pw = getPlaywright();
  const baseUrl = "http://127.0.0.1:8081";
  const up = pw ? await isUrlUp(`${baseUrl}/dist/sim-mirage.html`) : false;
  if (!pw || !up) {
    t.skip("Playwright или сервер :8081 недоступны в оффлайн-среде");
    return;
  }
  const browser = await pw.chromium.launch({ headless: true });
  try {
    for (const mapName of ["mirage", "ancient"]) {
      const nodeClean = loadCoreIsolated(mapName).ev(`(function(){
        freshMatch(120);
        for(var i = 0; i < 1800; i++) stepTick();
        return mkSnapshot();
      })()`);
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      await page.goto(`${baseUrl}/dist/sim-${mapName}.html?worker=0`, { waitUntil: "domcontentloaded", timeout: 60000 });
      await page.waitForFunction(() => typeof window.__ev === "function", { timeout: 20000 });
      const packedSnap = await page.evaluate(() => window.__ev(`(function(){
        clockPause(true);
        freshMatch(77);
        for(var i = 0; i < 1800; i++) stepTick();
        freshMatch(120);
        for(var j = 0; j < 1800; j++) stepTick();
        return mkPack(mkSnapshot());
      })()`));
      await page.close();
      const mainSnap = loadCoreIsolated(mapName).ev(`mkUnpack(${JSON.stringify(packedSnap)})`);
      assert.equal(digestSnap(mainSnap), digestSnap(nodeClean), `${mapName}: Browser Main Thread 77 -> 120 разошёлся с чистым Node!`);
    }
  } finally {
    await browser.close();
  }
});
