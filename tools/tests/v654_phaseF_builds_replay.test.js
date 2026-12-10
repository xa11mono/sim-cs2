"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");

function extractMapObj(html) {
  const marker = html.match(/\(globalThis\.__MAP_SHA\s*=\s*"([0-9a-f]+)",\s*\{/);
  assert.ok(marker, "блок globalThis.__MAP_SHA не найден");
  const start = marker.index + marker[0].length - 1;
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = start; i < html.length; i++) {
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
      if (depth === 0) { end = i + 1; break; }
    }
  }
  return { sha: marker[1], mapObj: vm.runInNewContext("(" + html.slice(start, end) + ")") };
}

test("Phase F.1 (DEF-V6-18): единый build-manifest.json, актуальная версия 654, удаление дубля MAP и __ev", () => {
  const out = execFileSync("python", [path.join(ROOT, "tools/dev/build_manifest.py"), "--check"], { cwd: ROOT, encoding: "utf8" });
  const summary = JSON.parse(out);
  assert.equal(summary.status, "ok", `manifest error: ${JSON.stringify(summary.errors)}`);
  assert.ok(summary.version >= 654, `ожидалась версия >= 654, получено ${summary.version}`);

  const manifestPath = path.join(ROOT, "dist/build-manifest.json");
  assert.equal(fs.existsSync(manifestPath), true, "dist/build-manifest.json не создан");
  const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(Object.keys(m.artifacts).length, 7, "манифест должен покрывать все 7 артефактов");

  const mirSize = m.artifacts["mirage-radar.html"].sizeBytes;
  const ancSize = m.artifacts["ancient-radar.html"].sizeBytes;
  assert.ok(mirSize < 15 * 1024 * 1024, `mirage-radar.html должен быть компактнее без дубля MAP (${mirSize} байт)`);
  assert.ok(ancSize < 22 * 1024 * 1024, `ancient-radar.html должен быть компактнее без дубля MAP (${ancSize} байт)`);
});

test("Phase F.2 (DEF-V6-18): Worker-boot протокол (--pack --no-eval --worker-boot) и coreIdentity() в radar HTML", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const html = fs.readFileSync(path.join(ROOT, `${mapName}-radar.html`), "utf8");
    const m = html.match(/<script([^>]+id=["']simCore["'][^>]*)>([\s\S]*?)<\/script>/);
    assert.ok(m, `simCore не найден в ${mapName}-radar.html`);
    const { sha, mapObj } = extractMapObj(html);

    const posted = [];
    const ctx = {
      console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
      Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
      Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
      structuredClone, TextEncoder, TextDecoder, URL,
      parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
      atob: (s) => Buffer.from(s, "base64").toString("binary"),
      btoa: (s) => Buffer.from(s, "binary").toString("base64"),
      setTimeout: () => 0, clearTimeout: () => {}, performance: { now: () => 100 },
      importScripts: () => {},
      postMessage: (msg) => posted.push(msg)
    };
    ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
    ctx.document = undefined;
    ctx.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    vm.createContext(ctx);
    vm.runInContext(m[2], ctx);

    // Очередь сообщений до boot должна буферизоваться и отработать сразу после boot
    ctx.self.onmessage({ data: { cmd: "match", n: 7, now: 500 } });
    assert.equal(posted.length, 0, `${mapName}: до cmd=boot сообщения должны стоять в очереди`);

    ctx.self.onmessage({ data: { cmd: "boot", map: mapObj, mapSha: sha } });
    assert.ok(posted.length >= 2, `${mapName}: после cmd=boot ожидались {booted:true} и ответ из очереди`);
    assert.equal(posted[0].booted, true, `${mapName}: первое сообщение должно быть booted:true`);
    assert.equal(posted[0].id.map, sha, `${mapName}: coreIdentity.map не совпал с __MAP_SHA`);
    assert.equal(posted[0].id.build, posted[1].id.build, `${mapName}: mismatch build между booted и match`);
    assert.equal(ctx.__ev, undefined, `${mapName}: в worker simCore не должно быть __ev`);
  }
});

test("Phase F.3 (DEF-V6-18): runtime-проверка wkVerifyId выявляет любой рассинхрон сборок", () => {
  const html = fs.readFileSync(path.join(ROOT, "dist/sim-mirage.html"), "utf8");
  const mBuild = html.match(/MK_BUILD_SHA\s*=\s*["']([0-9a-f]+)["']/);
  const mDmath = html.match(/MK_DMATH_SHA\s*=\s*["']([0-9a-f]+)["']/);
  const mMap = html.match(/__MAP_SHA\s*=\s*["']([0-9a-f]+)["']/);
  assert.ok(mBuild && mDmath && mMap);

  const scriptM = html.match(/function wkVerifyId\([\s\S]*?\n\}/);
  assert.ok(scriptM, "функция wkVerifyId не найдена в dist/sim-mirage.html");

  const fatals = [];
  const ctx = {
    MK_BUILD_SHA: mBuild[1],
    MK_DMATH_SHA: mDmath[1],
    globalThis: { __MAP_SHA: mMap[1] },
    WK: { meta: null, metaOk: null, metaDiff: null },
    showFatal: (err) => fatals.push(String(err && err.message || err))
  };
  vm.createContext(ctx);
  vm.runInContext(scriptM[0], ctx);

  const okRes = ctx.wkVerifyId({ build: mBuild[1], dmath: mDmath[1], map: mMap[1] });
  assert.equal(okRes.ok, true);
  assert.deepEqual(Array.from(okRes.diff), []);
  assert.equal(fatals.length, 0);

  const badRes = ctx.wkVerifyId({ build: "deadbeef", dmath: mDmath[1], map: "badmap" });
  assert.equal(badRes.ok, false);
  assert.deepEqual(Array.from(badRes.diff), ["build", "map"]);
  assert.equal(fatals.length, 1);
  assert.ok(fatals[0].includes("build") && fatals[0].includes("map"));
});

test("Phase F.4 (DEF-V6-18): детерминированный тиковый Replay (rpAdvance и rpStepTicks, независимость от FPS)", () => {
  const replaySrc = fs.readFileSync(path.join(ROOT, "view/replay.js"), "utf8");
  const appSrc = fs.readFileSync(path.join(ROOT, "view/app.js"), "utf8");
  assert.ok(/while\(accumulator >= TICK_MS\)\{\s*stepTick\(\);[\s\S]*?rpRecord\(\);/.test(appSrc), "app.js должен вызывать rpRecord() на каждом тике while-цикла");

  const fnAdv = replaySrc.match(/function rpAdvance\([\s\S]*?\n\}/);
  const fnStep = replaySrc.match(/function rpStepTicks\([\s\S]*?\n\}/);
  assert.ok(fnAdv && fnStep, "rpAdvance или rpStepTicks не найдены в view/replay.js");

  const ctx = {
    TICK_HZ: 64,
    TICK_MS: 1000 / 64,
    Math,
    rpSpeed: () => 1
  };
  vm.createContext(ctx);
  vm.runInContext(fnAdv[0] + "\n" + fnStep[0], ctx);

  const runAtFps = (fps, totalMs) => {
    const dt = 1000 / fps;
    const P = { phase: "clip", segs: [{ a: 100, b: 1000, m: [] }], si: 0, rt: 100, acc: 0, phMs: 0 };
    let t = 0;
    while (t + 1e-6 < totalMs) {
      const step = Math.min(dt, totalMs - t);
      ctx.rpAdvance(P, step);
      t += step;
    }
    return P.rt;
  };

  const rt30 = runAtFps(30, 1000);
  const rt60 = runAtFps(60, 1000);
  const rt144 = runAtFps(144, 1000);
  const rt240 = runAtFps(240, 1000);

  assert.ok(Math.abs(rt30 - 164) <= 1, `30 FPS должен дать ~164 тика за 1с, получено ${rt30}`);
  assert.ok(Math.abs(rt60 - 164) <= 1, `60 FPS должен дать ~164 тика за 1с, получено ${rt60}`);
  assert.ok(Math.abs(rt144 - 164) <= 1, `144 FPS должен дать ~164 тика за 1с, получено ${rt144}`);
  assert.ok(Math.abs(rt240 - 164) <= 1, `240 FPS должен дать ~164 тика за 1с, получено ${rt240}`);
  assert.ok(Math.max(rt30, rt60, rt144, rt240) - Math.min(rt30, rt60, rt144, rt240) <= 1, `разброс тиков между FPS > 1: ${[rt30, rt60, rt144, rt240].join(", ")}`);

  const Pstep = { phase: "clip", segs: [{ a: 100, b: 1000, m: [] }], si: 0, rt: 100, acc: 0, phMs: 0 };
  ctx.rpStepTicks(Pstep, 64);
  assert.equal(Pstep.rt, 164);
});

test("Phase F.5 (Раздел 15): 7 метрик баланса и решений на Mirage и Ancient (0 NaN)", () => {
  const out = execFileSync("node", [path.join(ROOT, "tools/measure/v654_balance_metrics.js"), "--ticks=4000", "--seeds=7,19"], {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 10 * 1024 * 1024
  });
  const data = JSON.parse(out);
  assert.equal(data.schema, "v654-balance-metrics-v1");
  for (const mapName of ["mirage", "ancient"]) {
    const m = data.maps[mapName];
    assert.ok(m, `нет данных для ${mapName}`);
    for (const sec of ["saveRetakeFreq", "saveSuccess", "retakeSuccess", "clutches", "weaponPickups", "decisionStability", "threatModel"]) {
      assert.ok(m[sec], `${mapName}: отсутствует секция метрик §15 ${sec}`);
    }
    assert.equal(m.threatModel.nanErrors, 0, `${mapName}: NaN в threatIntentHypotheses`);
    assert.ok(m.threatModel.intentSamples > 0, `${mapName}: нет сэмплов threatIntentHypotheses`);
    assert.ok(m.threatModel.zoneReachableChecks > 0, `${mapName}: нет сэмплов zoneStates`);
  }
});
