"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

function extractShas(filePath) {
  const txt = fs.readFileSync(filePath, "utf8");
  const mBuild = txt.match(/MK_BUILD_SHA\s*=\s*["']([0-9a-f]+)["']/);
  const mDmath = txt.match(/MK_DMATH_SHA\s*=\s*["']([0-9a-f]+)["']/);
  const mMap = txt.match(/__MAP_SHA\s*=\s*["']([0-9a-f]+)["']/);
  return {
    build: mBuild ? mBuild[1] : null,
    dmath: mDmath ? mDmath[1] : null,
    map: mMap ? mMap[1] : null,
    txt
  };
}

function loadSimCoreFromRadar(radarPath) {
  const html = fs.readFileSync(radarPath, "utf8");
  const m = html.match(/<script[^>]+id=["']simCore["'][^>]*>([\s\S]*?)<\/script>/);
  assert.ok(m, `simCore не найден в ${radarPath}`);
  const ctx = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
    Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
    structuredClone, TextEncoder, TextDecoder, URL,
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    setTimeout: () => 0, clearTimeout: () => {}, performance: { now: () => 0 }
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
  ctx.__SIM_NO_STORE = true;
  vm.createContext(ctx);
  vm.runInContext(m[1], ctx);
  assert.equal(typeof ctx.__ev, "function", `__ev не найден внутри simCore в ${radarPath}`);
  return (code) => ctx.__ev(code);
}

for (const mapName of ["mirage", "ancient"]) {
  test(`Parity SHA (${mapName}): core-${mapName}.js == sim-${mapName}.html == ${mapName}-radar.html`, () => {
    const core = extractShas(path.join(ROOT, `dist/core-${mapName}.js`));
    const sim = extractShas(path.join(ROOT, `dist/sim-${mapName}.html`));
    const radar = extractShas(path.join(ROOT, `${mapName}-radar.html`));

    assert.ok(core.build && core.dmath && core.map, `${mapName}: не извлечены SHA из core`);
    assert.equal(sim.build, core.build, `${mapName}: MK_BUILD_SHA sim-${mapName}.html != core-${mapName}.js`);
    assert.equal(sim.dmath, core.dmath, `${mapName}: MK_DMATH_SHA sim-${mapName}.html != core-${mapName}.js`);
    assert.equal(sim.map, core.map, `${mapName}: __MAP_SHA sim-${mapName}.html != core-${mapName}.js`);

    assert.equal(radar.build, core.build, `${mapName}: MK_BUILD_SHA ${mapName}-radar.html != core-${mapName}.js`);
    assert.equal(radar.dmath, core.dmath, `${mapName}: MK_DMATH_SHA ${mapName}-radar.html != core-${mapName}.js`);
    assert.equal(radar.map, core.map, `${mapName}: __MAP_SHA ${mapName}-radar.html != core-${mapName}.js`);
  });

  test(`Parity Tick (${mapName}): потиковая эквивалентность dist/core-${mapName}.js и ${mapName}-radar.html (simCore)`, () => {
    const evCore = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const evRadar = loadSimCoreFromRadar(path.join(ROOT, `${mapName}-radar.html`));
    const probe = `(function(){
      freshMatch(19);
      while (roundState !== "live" && tick < 2000) stepTick();
      for (var i = 0; i < 650; i++) stepTick();
      return JSON.stringify({
        tick: tick, roundNum: roundNum, roundState: roundState,
        tTac: teamTac.T ? { site: teamTac.T.site, phase: teamTac.T.phase, id: teamTac.T.tac && teamTac.T.tac.id } : null,
        bots: bots.map(function(b){ return [b.id, Math.round(b.x), Math.round(b.y), Math.round(b.z||0), b.hp, b.money, b.alive]; })
      });
    })()`;
    const rCore = evCore(probe);
    const rRadar = evRadar(probe);
    assert.equal(rRadar, rCore, `${mapName}: расхождение тикового состояния между core-${mapName}.js и ${mapName}-radar.html`);
  });
}
