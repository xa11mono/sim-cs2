#!/usr/bin/env node
/**
 * Блок 0 — Браузерный профилировщик производительности (Playwright, реальный requestAnimationFrame).
 * Измеряет Average FPS, 1% Low, 0.1% Low, P95/P99/P99.9 Frame Time, кадры >16.67/25/33/50/100/200 мс,
 * плавность обновления тиков/координат (staleFrames), очередь/отставание Worker (WK_STAT, WK.pend),
 * стоимость frameApply/rpRecord/mkAfterTicks и рост JS Heap по режимам (worker-2d, main-2d, worker-3d, diag).
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const out = {
    url: "http://127.0.0.1:8081",
    maps: ["mirage", "ancient"],
    durationSec: 40,
    modes: ["worker-2d", "main-2d", "worker-3d", "worker-diag"],
    out: path.join(ROOT, "rebuild", "v654-audit", "PERF_BROWSER_BASELINE_DONE009.json")
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url" && argv[i + 1]) out.url = argv[++i];
    else if (a === "--map" && argv[i + 1]) {
      const m = argv[++i];
      out.maps = m === "both" ? ["mirage", "ancient"] : [m];
    } else if (a === "--duration" && argv[i + 1]) out.durationSec = Math.max(10, +argv[++i] || 40);
    else if (a === "--modes" && argv[i + 1]) out.modes = argv[++i].split(",");
    else if (a === "--out" && argv[i + 1]) out.out = path.resolve(ROOT, argv[++i]);
  }
  return out;
}

async function runBrowserScenario(browser, baseUrl, mapName, mode, durationSec) {
  const workerQuery = mode === "main-2d" ? "?worker=0" : "?worker=1";
  const url = `${baseUrl}/${mapName}-radar.html${workerQuery}`;
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  page.on("pageerror", (e) => errs.push(`pageerror: ${e.message || e}`));
  page.on("console", (m) => { if (m.type() === "error") errs.push(`console.error: ${m.text()}`); });

  await page.addInitScript(() => {
    window.__perfProbe = {
      active: false,
      rafDts: [],
      workDts: [],
      stateAges: [],
      freezeSpansMs: [],
      lastTs: 0,
      prevWorkerTick: -1,
      workerTick: -1,
      startWorkerTick: -1,
      measureStartPerf: 0,
      lastTickAdvancePerf: 0,
      curFreezeStartPerf: 0,
      workerBytes: 0,
      workerMaxBytes: 0,
      workerEncSum: 0,
      workerEncMax: 0,
      workerMsgs: 0,
      workerMsgsOver16: 0,
      workerMsgsOver33: 0,
      workerMsgsOver50: 0,
      staleTickFrames: 0,
      maxStaleTickRun: 0,
      curStaleTickRun: 0,
      liveFrames: 0,
      maxTickJump: 0,
      jump1: 0,
      jump2: 0,
      jump3plus: 0,
      heavyFrames: [],
      heapSamples: []
    };

    const OrigWorker = window.Worker;
    if (typeof OrigWorker === "function") {
      window.Worker = function (...args) {
        const w = new OrigWorker(...args);
        w.addEventListener("message", (ev) => {
          const d = ev && ev.data;
          const P = window.__perfProbe;
          if (!P || !d) return;
          if (typeof d.tick === "number") {
            const nowP = performance.now();
            if (P.active && P.workerTick >= 0 && d.tick > P.workerTick) {
              if (P.lastTickAdvancePerf > 0) P.freezeSpansMs.push(nowP - P.lastTickAdvancePerf);
              P.lastTickAdvancePerf = nowP;
            }
            if (P.active && P.startWorkerTick < 0) P.startWorkerTick = d.tick;
            P.workerTick = d.tick;
          }
          if (!P.active) return;
          if (d.B && typeof d.B.byteLength === "number") {
            const bl = d.B.byteLength;
            P.workerBytes += bl;
            if (bl > P.workerMaxBytes) P.workerMaxBytes = bl;
          }
          if (typeof d.enc === "number") {
            P.workerMsgs++;
            P.workerEncSum += d.enc;
            if (d.enc > P.workerEncMax) P.workerEncMax = d.enc;
            if (d.enc > 16.67) P.workerMsgsOver16++;
            if (d.enc > 33.33) P.workerMsgsOver33++;
            if (d.enc > 50) P.workerMsgsOver50++;
          }
        });
        return w;
      };
      window.Worker.prototype = OrigWorker.prototype;
    }

    const origRAF = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = function (cb) {
      return origRAF(function (ts) {
        const P = window.__perfProbe;
        const w0 = performance.now();
        let ret;
        try { ret = cb(ts); }
        finally {
          const nowP = performance.now();
          const workMs = nowP - w0;
          if (P.active) {
            if (P.lastTickAdvancePerf > 0) P.stateAges.push(Math.max(0, nowP - P.lastTickAdvancePerf));
            if (P.lastTs > 0) {
              const dt = ts - P.lastTs;
              P.rafDts.push(dt);
              P.workDts.push(workMs);
              const tNow = P.workerTick;
              if (tNow >= 0) {
                P.liveFrames++;
                if (P.prevWorkerTick >= 0) {
                  const dTick = tNow - P.prevWorkerTick;
                  if (dTick === 0) {
                    P.staleTickFrames++;
                    P.curStaleTickRun++;
                    if (P.curStaleTickRun > P.maxStaleTickRun) P.maxStaleTickRun = P.curStaleTickRun;
                  } else {
                    P.curStaleTickRun = 0;
                    if (dTick === 1) P.jump1++;
                    else if (dTick === 2) P.jump2++;
                    else if (dTick >= 3) P.jump3plus++;
                    if (dTick > P.maxTickJump) P.maxTickJump = dTick;
                  }
                }
                P.prevWorkerTick = tNow;
              }
              if (dt >= 25 || workMs >= 16.67) {
                P.heavyFrames.push({
                  dtMs: +dt.toFixed(2),
                  workMs: +workMs.toFixed(2),
                  tick: tNow,
                  mod640: tNow >= 0 ? tNow % 640 === 0 : false
                });
              }
            }
            P.lastTs = ts;
          }
        }
        return ret;
      });
    };
  });

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("#simVersion", { timeout: 20000 });
  await page.waitForTimeout(1200);

  // Пропускаем разминку если активна
  const hasWarmSkip = await page.evaluate(() => {
    const b = document.getElementById("btnWarmSkip");
    return !!(b && getComputedStyle(b).display !== "none");
  });
  if (hasWarmSkip) {
    await page.click("#btnWarmSkip");
    await page.waitForTimeout(500);
  }

  // Настраиваем режим
  if (mode === "worker-3d") {
    await page.click("#btn3d");
    await page.waitForTimeout(800);
  } else if (mode === "worker-diag") {
    await page.evaluate(() => {
      const c = document.getElementById("chkLookDbg");
      if (c && !c.checked) c.click();
      if (typeof bots !== "undefined" && bots && bots[0]) window.plSelected = bots[0].id;
    });
    await page.waitForTimeout(400);
  }

  // Начинаем сбор метрик rAF + Worker + JS Heap
  await page.evaluate(() => {
    const P = window.__perfProbe;
    P.rafDts = [];
    P.workDts = [];
    P.stateAges = [];
    P.freezeSpansMs = [];
    P.heavyFrames = [];
    P.lastTs = 0;
    P.staleTickFrames = 0;
    P.maxStaleTickRun = 0;
    P.curStaleTickRun = 0;
    P.liveFrames = 0;
    P.maxTickJump = 0;
    P.jump1 = 0; P.jump2 = 0; P.jump3plus = 0;
    P.prevWorkerTick = P.workerTick;
    P.startWorkerTick = P.workerTick;
    P.measureStartPerf = performance.now();
    P.lastTickAdvancePerf = P.measureStartPerf;
    P.workerBytes = 0; P.workerMaxBytes = 0;
    P.workerEncSum = 0; P.workerEncMax = 0; P.workerMsgs = 0;
    P.workerMsgsOver16 = 0; P.workerMsgsOver33 = 0; P.workerMsgsOver50 = 0;
    P.heapSamples = [];
    if (performance && performance.memory) {
      P.heapSamples.push({ t: 0, usedMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2) });
    }
    P.active = true;
  });

  const sampleStep = 5000;
  const steps = Math.max(1, Math.ceil((durationSec * 1000) / sampleStep));
  for (let s = 0; s < steps; s++) {
    await page.waitForTimeout(sampleStep);
    await page.evaluate((elapsedSec) => {
      if (performance && performance.memory && window.__perfProbe) {
        window.__perfProbe.heapSamples.push({
          t: elapsedSec,
          usedMB: +(performance.memory.usedJSHeapSize / 1048576).toFixed(2)
        });
      }
    }, (s + 1) * (sampleStep / 1000));
  }

  const res = await page.evaluate(() => {
    const P = window.__perfProbe;
    P.active = false;
    const dts = P.rafDts.slice().sort((a, b) => a - b);
    const works = P.workDts.slice().sort((a, b) => a - b);
    const ages = P.stateAges.slice().sort((a, b) => a - b);
    const fSpans = P.freezeSpansMs.slice().sort((a, b) => a - b);
    const elapsedWallMs = Math.max(1, performance.now() - P.measureStartPerf);
    const simElapsedMs = (P.workerTick >= 0 && P.startWorkerTick >= 0) ? ((P.workerTick - P.startWorkerTick) * 1000 / 64) : null;
    const simRealDriftMs = simElapsedMs != null ? +(elapsedWallMs - simElapsedMs).toFixed(1) : null;
    const pct = (arr, q) => arr.length ? +arr[Math.min(arr.length - 1, Math.floor((arr.length - 1) * q))].toFixed(2) : 0;
    const avg = arr => arr.length ? +(arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(2) : 0;
    const tailAvg = (arr, frac) => {
      if (!arr.length) return 0;
      const k = Math.max(1, Math.floor(arr.length * frac));
      let sum = 0;
      for (let i = arr.length - k; i < arr.length; i++) sum += arr[i];
      return sum / k;
    };
    const avgDt = avg(dts);
    const low1Ms = tailAvg(dts, 0.01);
    const low01Ms = tailAvg(dts, 0.001);
    const th = {
      over16: dts.filter(x => x > 16.67).length,
      over25: dts.filter(x => x > 25).length,
      over33: dts.filter(x => x > 33.33).length,
      over50: dts.filter(x => x > 50).length,
      over100: dts.filter(x => x > 100).length,
      over200: dts.filter(x => x > 200).length
    };
    const mtEl = document.getElementById("matchTick");
    const mtM = mtEl ? (mtEl.textContent || "").match(/тик\s+(\d+)/) : null;
    const domTick = mtM ? +mtM[1] : 0;
    const wkStat = P.workerMsgs > 0 ? {
      msgs: P.workerMsgs,
      avgEncMs: +(P.workerEncSum / P.workerMsgs).toFixed(3),
      maxEncMs: +P.workerEncMax.toFixed(2),
      over16: P.workerMsgsOver16,
      over33: P.workerMsgsOver33,
      over50: P.workerMsgsOver50,
      avgBytes: Math.round(P.workerBytes / P.workerMsgs),
      maxBytes: P.workerMaxBytes
    } : null;

    P.heavyFrames.sort((a, b) => b.dtMs - a.dtMs);
    const heaps = P.heapSamples;
    const heapGrowthMB = heaps.length >= 2 ? +(heaps[heaps.length - 1].usedMB - heaps[0].usedMB).toFixed(2) : 0;

    return {
      frames: dts.length,
      liveFrames: P.liveFrames,
      avgFps: avgDt > 0 ? +(1000 / avgDt).toFixed(1) : 0,
      low1Fps: low1Ms > 0 ? +(1000 / low1Ms).toFixed(1) : 0,
      low01Fps: low01Ms > 0 ? +(1000 / low01Ms).toFixed(1) : 0,
      frameTimeMs: {
        avg: avgDt,
        p1Avg: +low1Ms.toFixed(2),
        p01Avg: +low01Ms.toFixed(2),
        p95: pct(dts, 0.95),
        p99: pct(dts, 0.99),
        p999: pct(dts, 0.999),
        max: dts.length ? +dts[dts.length - 1].toFixed(2) : 0
      },
      rafWorkMs: {
        avg: avg(works),
        p95: pct(works, 0.95),
        p99: pct(works, 0.99),
        max: works.length ? +works[works.length - 1].toFixed(2) : 0
      },
      thresholds: th,
      smoothness: {
        staleTickFrames: P.staleTickFrames,
        staleTickPct: P.liveFrames ? +((P.staleTickFrames / P.liveFrames) * 100).toFixed(2) : 0,
        maxStaleTickRun: P.maxStaleTickRun,
        maxTickJump: P.maxTickJump,
        motionJitter: { jump1: P.jump1, jump2: P.jump2, jump3plus: P.jump3plus },
        stateAgeMs: {
          avg: avg(ages),
          p95: pct(ages, 0.95),
          p99: pct(ages, 0.99),
          max: ages.length ? +ages[ages.length - 1].toFixed(2) : 0
        },
        freezeSpans: {
          maxMs: fSpans.length ? +fSpans[fSpans.length - 1].toFixed(2) : 0,
          over33: fSpans.filter(x => x > 33.33).length,
          over50: fSpans.filter(x => x > 50).length,
          over100: fSpans.filter(x => x > 100).length,
          over200: fSpans.filter(x => x > 200).length
        },
        simRealDriftMs
      },
      wkStat,
      heapMB: { samples: heaps, growthMB: heapGrowthMB },
      fatal: !!document.getElementById("fatalBox"),
      endTick: P.workerTick >= 0 ? P.workerTick : domTick,
      top20HeavyFrames: P.heavyFrames.slice(0, 20)
    };
  });

  await page.close();
  return { map: mapName, mode, url, durationSec, preliminary: durationSec < 600, errs, ...res };
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const browser = await chromium.launch({
    headless: true,
    args: ["--enable-precise-memory-info"]
  });
  const results = [];
  try {
    for (const m of args.maps) {
      for (const mode of args.modes) {
        results.push(await runBrowserScenario(browser, args.url, m, mode, args.durationSec));
      }
    }
    const report = {
      schema: "v654-browser-perf-v1",
      generatedAt: new Date().toISOString(),
      preliminary: args.durationSec < 600,
      args,
      results
    };
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + "\n", "utf8");
    const summary = results.map((r) => ({
      map: r.map,
      mode: r.mode,
      frames: r.frames,
      avgFps: r.avgFps,
      low1Fps: r.low1Fps,
      low01Fps: r.low01Fps,
      p99Ms: r.frameTimeMs.p99,
      maxMs: r.frameTimeMs.max,
      over33: r.thresholds.over33,
      over50: r.thresholds.over50,
      staleTickPct: r.smoothness.staleTickPct,
      maxStaleTickRun: r.smoothness.maxStaleTickRun,
      heapGrowthMB: r.heapMB.growthMB,
      errs: r.errs.length
    }));
    console.log(JSON.stringify({ out: path.relative(ROOT, args.out), summary }, null, 2));
    if (results.some((r) => r.fatal || r.errs.length > 0)) process.exit(1);
  } finally {
    await browser.close();
  }
})();
