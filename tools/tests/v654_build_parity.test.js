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
  const mapShas = [...txt.matchAll(/__MAP_SHA\s*=\s*["']([0-9a-f]+)["']/g)].map((x) => x[1]);
  return {
    build: mBuild ? mBuild[1] : null,
    dmath: mDmath ? mDmath[1] : null,
    map: mapShas[0] || null,
    mapCount: mapShas.length,
    txt
  };
}

function extractEmbeddedMapFromHtml(html) {
  const marker = html.match(/\(globalThis\.__MAP_SHA\s*=\s*"([0-9a-f]+)",\s*\{/);
  assert.ok(marker, "блок globalThis.__MAP_SHA с объектом MAP не найден в HTML");
  const sha = marker[1];
  const startIdx = marker.index + marker[0].length - 1;
  let depth = 0, inStr = false, esc = false, endIdx = -1;
  for (let i = startIdx; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === "\\") { esc = true; continue; }
      if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) { endIdx = i + 1; break; }
    }
  }
  assert.ok(endIdx > startIdx, "не удалось выделить объект MAP из HTML");
  return { sha, mapObj: vm.runInNewContext("(" + html.slice(startIdx, endIdx) + ")") };
}

function loadSimCoreFromRadar(radarPath) {
  const html = fs.readFileSync(radarPath, "utf8");
  assert.equal(html.includes("__ev"), false, `${radarPath}: публичная сборка не должна содержать __ev`);
  const m = html.match(/<script([^>]+id=["']simCore["'][^>]*)>([\s\S]*?)<\/script>/);
  assert.ok(m, `simCore не найден в ${radarPath}`);
  assert.ok(m[1].includes('data-pack="1"'), `${radarPath}: simCore должен собираться с --pack (data-pack="1")`);
  const { sha, mapObj } = extractEmbeddedMapFromHtml(html);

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
  ctx.__SIM_MAP = mapObj;
  ctx.__MAP_SHA = sha;
  vm.createContext(ctx);
  vm.runInContext(m[2], ctx);
  assert.equal(ctx.__ev, undefined, `${radarPath}: внутри simCore не должно быть __ev`);
  assert.equal(typeof ctx.coreCmd, "function", `coreCmd не найден внутри simCore в ${radarPath}`);
  assert.equal(typeof ctx.coreIdentity, "function", `coreIdentity не найден внутри simCore в ${radarPath}`);
  return ctx;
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
    assert.equal(radar.mapCount, 1, `${mapName}: в ${mapName}-radar.html должна быть ровно 1 копия MAP (найдено ${radar.mapCount})`);
  });

  test(`Parity Tick (${mapName}): потиковая эквивалентность dist/core-${mapName}.js и ${mapName}-radar.html (simCore coreCmd)`, () => {
    const evCore = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const radarCtx = loadSimCoreFromRadar(path.join(ROOT, `${mapName}-radar.html`));

    const summarizeCore = evCore(`(function(){
      var id = coreIdentity();
      coreCmd({ cmd: "match", n: 19, now: 1000 });
      coreCmd({ cmd: "to", t: 1600, now: 1000 });
      var sn = coreCmd({ cmd: "snap", now: 1000 });
      var S = sn.S;
      return JSON.stringify({
        id: id,
        tick: S.tick,
        roundNum: S.roundNum,
        roundState: S.roundState,
        tTac: S.teamTac && S.teamTac.T ? { site: S.teamTac.T.site, phase: S.teamTac.T.phase, id: S.teamTac.T.tac && S.teamTac.T.tac.id } : null,
        bots: (S.bots || []).map(function(b){ return [b.id, Math.round(b.x), Math.round(b.y), Math.round(b.z || 0), b.hp, b.money, b.alive]; })
      });
    })()`);

    const idRadar = radarCtx.coreIdentity();
    radarCtx.coreCmd({ cmd: "match", n: 19, now: 1000 });
    radarCtx.coreCmd({ cmd: "to", t: 1600, now: 1000 });
    const snRadar = radarCtx.coreCmd({ cmd: "snap", now: 1000 });
    const S = snRadar.S;
    const summarizeRadar = JSON.stringify({
      id: idRadar,
      tick: S.tick,
      roundNum: S.roundNum,
      roundState: S.roundState,
      tTac: S.teamTac && S.teamTac.T ? { site: S.teamTac.T.site, phase: S.teamTac.T.phase, id: S.teamTac.T.tac && S.teamTac.T.tac.id } : null,
      bots: (S.bots || []).map((b) => [b.id, Math.round(b.x), Math.round(b.y), Math.round(b.z || 0), b.hp, b.money, b.alive])
    });

    assert.equal(summarizeRadar, summarizeCore, `${mapName}: расхождение тикового состояния между core-${mapName}.js и ${mapName}-radar.html`);
  });
}
