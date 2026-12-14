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
const http = require("node:http");
const { chromium } = (() => {
  try { return require("playwright"); } catch (_) {}
  if (process.env.APPDATA) {
    try { return require(path.join(process.env.APPDATA, "npm", "node_modules", "playwright")); } catch (_) {}
  }
  throw new Error("playwright module not found");
})();

const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const out = {
    url: "http://127.0.0.1:8081",
    serve: false,
    port: 18086,
    target: "radar", // radar | sim
    maps: ["mirage", "ancient"],
    durationSec: 40,
    repeats: 1,
    modes: ["worker-2d", "main-2d", "worker-3d", "worker-diag"],
    gpu: "default",
    out: path.join(ROOT, "rebuild", "v654-audit", "PERF_BROWSER_BASELINE_DONE009.json")
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--url" && argv[i + 1]) out.url = argv[++i];
    else if (a === "--serve") out.serve = true;
    else if ((a === "--port" || a.startsWith("--port="))) out.port = +(a.includes("=") ? a.slice(7) : argv[++i]) || 18086;
    else if ((a === "--target" || a.startsWith("--target="))) out.target = a.includes("=") ? a.slice(9) : argv[++i];
    else if ((a === "--map" || a.startsWith("--map="))) {
      const m = a.includes("=") ? a.slice(6) : argv[++i];
      out.maps = m === "both" ? ["mirage", "ancient"] : [m];
    } else if ((a === "--duration" || a.startsWith("--duration="))) out.durationSec = Math.max(10, +(a.includes("=") ? a.slice(11) : argv[++i]) || 40);
    else if ((a === "--repeats" || a.startsWith("--repeats="))) out.repeats = Math.max(1, +(a.includes("=") ? a.slice(10) : argv[++i]) || 1);
    else if ((a === "--modes" || a.startsWith("--modes="))) out.modes = (a.includes("=") ? a.slice(8) : argv[++i]).split(",");
    else if ((a === "--gpu" || a.startsWith("--gpu="))) out.gpu = a.includes("=") ? a.slice(6) : argv[++i];
    else if ((a === "--out" || a.startsWith("--out="))) out.out = path.resolve(ROOT, a.includes("=") ? a.slice(6) : argv[++i]);
  }
  if (out.serve) out.url = `http://127.0.0.1:${out.port}`;
  return out;
}

function startStaticServer(port, http4xxLog) {
  const mime = {
    ".html": "text/html; charset=utf-8", ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".png": "image/png", ".svg": "image/svg+xml", ".bin": "application/octet-stream", ".wasm": "application/wasm"
  };
  const server = http.createServer((req, res) => {
    const reqUrl = (req.url || "/").split("?")[0];
    if (reqUrl === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    const rel = reqUrl === "/" ? "mirage-radar.html" : decodeURIComponent(reqUrl).replace(/^\/+/, "");
    const abs = path.resolve(ROOT, rel);
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      http4xxLog.push({ method: req.method, url: req.url, status: 404 });
      res.writeHead(404); res.end("Not found"); return;
    }
    const ext = path.extname(abs).toLowerCase();
    res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
    fs.createReadStream(abs).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

async function runBrowserScenario(browser, baseUrl, mapName, mode, durationSec, targetPage) {
  const workerQuery = mode === "main-2d" ? "?worker=0" : "?worker=1";
  const pageFile = targetPage === "sim" ? `dist/sim-${mapName}.html` : `${mapName}-radar.html`;
  const url = `${baseUrl}/${pageFile}${workerQuery}`;
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  const realErrs = [];
  const httpFailures = [];
  page.on("pageerror", (e) => { const m = `pageerror: ${e.message || e}`; errs.push(m); realErrs.push(m); });
  page.on("console", (m) => { if (m.type() === "error") errs.push(`console.error: ${m.text()}`); });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      let pn = res.url();
      try { pn = new URL(res.url()).pathname; } catch (e) {}
      const rec = { url: res.url(), pathname: pn, status: res.status(), isApiMarks: pn === "/_api/marks" };
      httpFailures.push(rec);
      if (!rec.isApiMarks) realErrs.push(`http_${res.status()}:${pn}`);
    }
  });

  await page.addInitScript(() => {
    window.__perfProbe = {
      active: false,
      rafDts: [],
      workDts: [],
      stateAges: [],
      freezeSpansMs: [],
      freezeDetails: [],
      lastTs: 0,
      prevWorkerTick: -1,
      workerTick: -1,
      startWorkerTick: -1,
      measureStartPerf: 0,
      lastTickAdvancePerf: 0,
      curFreezeStartPerf: 0,
      prevRoundNum: null,
      roundChangeUntil: 0,
      modeSwitchMs: 0,
      modeSwitchWindowUntil: 0,
      lastCmdSent: null,
      lastCmdAtPerf: 0,
      lastAdvSentAtPerf: 0,
      advInFlight: false,
      workerLastBytes: 0,
      workerLastEncMs: 0,
      workerBytes: 0,
      workerMaxBytes: 0,
      workerEncSum: 0,
      workerEncMax: 0,
      workerMsgs: 0,
      workerMsgsOver16: 0,
      workerMsgsOver33: 0,
      workerMsgsOver50: 0,
      pubGapMs: [],
      workerRttMs: [],
      staleReasons: { wkBusy: 0, pendLtTickMs: 0, noFrame: 0 },
      staleTickFrames: 0,
      maxStaleTickRun: 0,
      curStaleTickRun: 0,
      liveFrames: 0,
      maxTickJump: 0,
      jump1: 0,
      jump2: 0,
      jump3plus: 0,
      hudMutations: 0,
      enter3dPauseMs: 0,
      heavyFrames: [],
      phaseStats: {},
      heapSamples: []
    };

    const getRoundNumFromDom = () => {
      if (typeof window.roundNum === "number") return window.roundNum;
      const re = document.getElementById("sbRound");
      const m = re ? (re.textContent || "").match(/(\d+)/) : null;
      return m ? +m[1] : null;
    };
    const isFreezeNow = () => {
      if (typeof window.roundState === "string") return window.roundState === "freeze";
      const pg = document.getElementById("sbProg");
      return !!(pg && pg.classList && pg.classList.contains("frz"));
    };
    const getLiveTick = (P) => {
      if (P.workerTick >= 0) return P.workerTick;
      if (typeof window.tick === "number") return window.tick;
      const mtEl = document.getElementById("matchTick");
      const mtM = mtEl ? (mtEl.textContent || "").match(/тик\s+(\d+)/) : null;
      return mtM && +mtM[1] > 0 ? +mtM[1] : -1;
    };
    const getPhaseTag = (P, tNow, nowP, tBefore) => {
      if (nowP < P.modeSwitchWindowUntil) return "mode_switch";
      if (tNow < 0 || (typeof tBefore === "number" && tBefore < 0 && (P.lastCmdSent === "boot" || P.lastCmdSent === "restore"))) return "loading";
      const rN = getRoundNumFromDom();
      if (rN != null && P.prevRoundNum != null && rN !== P.prevRoundNum) {
        P.roundChangeUntil = nowP + 400;
      }
      if (rN != null) P.prevRoundNum = rN;
      if (nowP < P.roundChangeUntil) return "round_change";
      if (isFreezeNow()) return "freeze";
      return "live";
    };
    window.__perfGetPhase = getPhaseTag;

    const OrigWorker = window.Worker;
    if (typeof OrigWorker === "function") {
      window.Worker = function (...args) {
        const w = new OrigWorker(...args);
        const origPost = w.postMessage.bind(w);
        w.postMessage = function (msg, ...rest) {
          const P = window.__perfProbe;
          if (P && msg && typeof msg === "object" && msg.cmd) {
            P.lastCmdSent = msg.cmd;
            P.lastCmdAtPerf = performance.now();
            if (msg.cmd === "adv") { P.lastAdvSentAtPerf = P.lastCmdAtPerf; P.advInFlight = true; }
          }
          return origPost(msg, ...rest);
        };
        w.addEventListener("message", (ev) => {
          const d = ev && ev.data;
          const P = window.__perfProbe;
          if (!P || !d) return;
          const nowP = performance.now();
          if (P.advInFlight && typeof d.tick === "number") {
            P.advInFlight = false;
            if (P.active && P.lastAdvSentAtPerf > 0) P.workerRttMs.push(nowP - P.lastAdvSentAtPerf);
          }
          const bl = d.B && typeof d.B.byteLength === "number" ? d.B.byteLength : 0;
          const enc = typeof d.enc === "number" ? d.enc : 0;
          if (bl > 0) P.workerLastBytes = bl;
          if (enc > 0) P.workerLastEncMs = enc;
          if (typeof d.tick === "number") {
            const tBefore = P.workerTick;
            if (P.active && tBefore >= 0 && d.tick > tBefore) {
              const span = nowP - P.lastTickAdvancePerf;
              if (P.lastTickAdvancePerf > 0) {
                P.pubGapMs.push(span);
                P.freezeSpansMs.push(span);
                if (span > 33.33) {
                  P.freezeDetails.push({
                    tSec: +((nowP - P.measureStartPerf) / 1000).toFixed(3),
                    freezeSpanMs: +span.toFixed(2),
                    tickBefore: tBefore,
                    tickAfter: d.tick,
                    roundNum: typeof window.roundNum === "number" ? window.roundNum : null,
                    roundState: typeof window.roundState === "string" ? window.roundState : null,
                    phaseTag: getPhaseTag(P, d.tick, nowP),
                    wkLastEncMs: +enc.toFixed(2),
                    wkLastBytes: bl,
                    wkMaxBytes: Math.max(P.workerMaxBytes, bl),
                    wkMsgs: P.workerMsgs + 1,
                    lastCmdSent: d.autosave ? "autosave" : P.lastCmdSent
                  });
                }
              }
              P.lastTickAdvancePerf = nowP;
            }
            if (P.active && P.startWorkerTick < 0) P.startWorkerTick = d.tick;
            P.workerTick = d.tick;
          }
          if (!P.active) return;
          if (bl > 0) {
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
            const ageMs = P.lastTickAdvancePerf > 0 ? Math.max(0, nowP - P.lastTickAdvancePerf) : 0;
            if (P.lastTickAdvancePerf > 0) P.stateAges.push(ageMs);
            if (P.lastTs > 0) {
              const dt = ts - P.lastTs;
              P.rafDts.push(dt);
              P.workDts.push(workMs);
              const tBefore = P.prevWorkerTick;
              const tNow = getLiveTick(P);
              const ph = getPhaseTag(P, tNow, nowP, tBefore);
              const ps = P.phaseStats[ph] || (P.phaseStats[ph] = { frames: 0, over33: 0, over50: 0, maxDtMs: 0, maxWorkMs: 0, dts: [] });
              ps.frames++;
              ps.dts.push(dt);
              if (dt > 33.33) ps.over33++;
              if (dt > 50) ps.over50++;
              if (dt > ps.maxDtMs) ps.maxDtMs = +dt.toFixed(2);
              if (workMs > ps.maxWorkMs) ps.maxWorkMs = +workMs.toFixed(2);
              if (P.workerTick >= 0) {
                P.liveFrames++;
                if (P.prevWorkerTick >= 0) {
                  const dTick = P.workerTick - P.prevWorkerTick;
                  if (dTick === 0) {
                    P.staleTickFrames++;
                    P.curStaleTickRun++;
                    if (P.curStaleTickRun > P.maxStaleTickRun) P.maxStaleTickRun = P.curStaleTickRun;
                    if (P.advInFlight) P.staleReasons.wkBusy++;
                    else if (dt < 15.625) P.staleReasons.pendLtTickMs++;
                    else P.staleReasons.noFrame++;
                  } else {
                    P.curStaleTickRun = 0;
                    if (dTick === 1) P.jump1++;
                    else if (dTick === 2) P.jump2++;
                    else if (dTick >= 3) P.jump3plus++;
                    if (dTick > P.maxTickJump) P.maxTickJump = dTick;
                  }
                }
                P.prevWorkerTick = P.workerTick;
              }
              if (dt >= 25 || workMs >= 16.67) {
                P.heavyFrames.push({
                  tSec: +((nowP - P.measureStartPerf) / 1000).toFixed(3),
                  dtMs: +dt.toFixed(2),
                  workMs: +workMs.toFixed(2),
                  stateAgeMs: +ageMs.toFixed(2),
                  tickBefore: tBefore,
                  tickAfter: tNow,
                  roundNum: typeof window.roundNum === "number" ? window.roundNum : null,
                  roundState: typeof window.roundState === "string" ? window.roundState : null,
                  phaseTag: ph,
                  wkLastEncMs: +P.workerLastEncMs.toFixed(2),
                  wkLastBytes: P.workerLastBytes,
                  wkMaxBytes: P.workerMaxBytes,
                  wkMsgs: P.workerMsgs,
                  lastCmdSent: P.lastCmdSent,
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
  let enter3dPauseMs = 0;
  if (mode === "worker-3d") {
    const t3d0 = Date.now();
    await page.click("#btn3d");
    await page.waitForTimeout(800);
    enter3dPauseMs = Date.now() - t3d0 - 800;
  } else if (mode === "worker-diag") {
    await page.evaluate(() => {
      const c = document.getElementById("chkLookDbg");
      if (c && !c.checked) c.click();
      if (typeof bots !== "undefined" && bots && bots[0]) window.plSelected = bots[0].id;
    });
    await page.waitForTimeout(400);
  }

  // Начинаем сбор метрик rAF + Worker + JS Heap + HUD mutations
  await page.evaluate((e3dMs) => {
    const P = window.__perfProbe;
    P.enter3dPauseMs = e3dMs;
    P.rafDts = [];
    P.workDts = [];
    P.stateAges = [];
    P.freezeSpansMs = [];
    P.freezeDetails = [];
    P.pubGapMs = [];
    P.workerRttMs = [];
    P.staleReasons = { wkBusy: 0, pendLtTickMs: 0, noFrame: 0 };
    P.hudMutations = 0;
    if (!window.__hudMutObs && typeof MutationObserver === "function") {
      const econEl = document.getElementById("econ");
      if (econEl) {
        window.__hudMutObs = new MutationObserver((ms) => { if (window.__perfProbe && window.__perfProbe.active) window.__perfProbe.hudMutations += ms.length; });
        window.__hudMutObs.observe(econEl, { childList: true, subtree: true, characterData: true });
      }
    }
    P.phaseStats = {};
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
  }, enter3dPauseMs);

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
    P.freezeDetails.sort((a, b) => b.freezeSpanMs - a.freezeSpanMs);
    const heaps = P.heapSamples;
    const heapGrowthMB = heaps.length >= 2 ? +(heaps[heaps.length - 1].usedMB - heaps[0].usedMB).toFixed(2) : 0;

    let frameBreakdown = null;
    if (typeof frameList === "function" && typeof mkPack === "function") {
      try {
        const bm = typeof frameBotMap === "function" ? frameBotMap() : null;
        const fItems = frameList().map((e) => {
          const k = e[0];
          let v = e[1]();
          if (k === "bots" && bm) v = v.map((b) => bm.get(b) || b);
          const bytes = (v === null || typeof v !== "object") ? String(v).length : mkPack(v, bm).length;
          return { k, bytes };
        }).sort((a, b) => b.bytes - a.bytes);
        const snapItems = typeof mkSnapList === "function" ? mkSnapList().map((e) => {
          const k = e[0];
          const v = e[1]();
          const bytes = (v === null || typeof v !== "object") ? String(v).length : mkPack(v).length;
          return { k, bytes };
        }).sort((a, b) => b.bytes - a.bytes) : [];
        frameBreakdown = {
          dlogOn: typeof DLOG !== "undefined" ? !!DLOG.on : null,
          dlogDecOn: typeof DLOG !== "undefined" && DLOG.dec ? !!DLOG.dec.on : null,
          framePackedBytes: typeof frameTakePack === "function" ? frameTakePack(true).length : null,
          top10FrameFields: fItems.slice(0, 10),
          top10SnapFields: snapItems.slice(0, 10)
        };
      } catch (e) { frameBreakdown = { err: String(e && e.message || e) }; }
    }

    const phaseBreakdown = {};
    for (const phKey of Object.keys(P.phaseStats)) {
      const rawPs = P.phaseStats[phKey];
      const pdts = (rawPs.dts || []).slice().sort((a, b) => a - b);
      const pAvg = avg(pdts), p1 = tailAvg(pdts, 0.01), p01 = tailAvg(pdts, 0.001);
      phaseBreakdown[phKey] = {
        frames: rawPs.frames,
        avgFps: pAvg > 0 ? +(1000 / pAvg).toFixed(1) : 0,
        low1Fps: p1 > 0 ? +(1000 / p1).toFixed(1) : 0,
        low01Fps: p01 > 0 ? +(1000 / p01).toFixed(1) : 0,
        p99Ms: pct(pdts, 0.99),
        maxDtMs: rawPs.maxDtMs,
        over33: rawPs.over33,
        over50: rawPs.over50,
        maxWorkMs: rawPs.maxWorkMs
      };
    }

    let webglInfo = null;
    try {
      const cv3 = document.getElementById("cv3");
      const gl = (cv3 && (cv3.getContext("webgl2") || cv3.getContext("webgl"))) || (() => {
        const tmp = document.createElement("canvas");
        return tmp.getContext("webgl2") || tmp.getContext("webgl");
      })();
      if (gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        const unmVend = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : null;
        const unmRend = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : null;
        const rend = gl.getParameter(gl.RENDERER);
        webglInfo = {
          version: gl.getParameter(gl.VERSION),
          vendor: gl.getParameter(gl.VENDOR),
          renderer: rend,
          unmaskedVendor: unmVend,
          unmaskedRenderer: unmRend,
          hardwareAccelerated: !/swiftshader|llvmpipe|softpipe|basic render/i.test(String(unmRend || rend || ""))
        };
      }
    } catch (e) { webglInfo = { err: String(e && e.message || e) }; }

    const d3Stats = (typeof D3 !== "undefined" && D3) ? {
      on: !!D3.on,
      qual: D3.qual,
      finishState: D3.finishState,
      stats: D3.stats ? JSON.parse(JSON.stringify(D3.stats)) : null
    } : null;

    const pubSorted = (P.pubGapMs || []).slice().sort((a, b) => a - b);
    const rttSorted = (P.workerRttMs || []).slice().sort((a, b) => a - b);
    const wkStatCore = (typeof WK_STAT !== "undefined" && WK_STAT) ? JSON.parse(JSON.stringify(WK_STAT)) : null;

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
        staleReasons: P.staleReasons,
        pubGapMs: { avg: avg(pubSorted), p50: pct(pubSorted, 0.5), p95: pct(pubSorted, 0.95), p99: pct(pubSorted, 0.99), max: pubSorted.length ? +pubSorted[pubSorted.length - 1].toFixed(2) : 0 },
        workerRttMs: { avg: avg(rttSorted), p50: pct(rttSorted, 0.5), p95: pct(rttSorted, 0.95), max: rttSorted.length ? +rttSorted[rttSorted.length - 1].toFixed(2) : 0 },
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
        phaseStats: phaseBreakdown,
        simRealDriftMs
      },
      hudMutations: P.hudMutations,
      enter3dPauseMs: P.enter3dPauseMs,
      wkStat,
      wkStatCore,
      webglInfo,
      d3Stats,
      frameBreakdown,
      heapMB: {
        samples: heaps,
        peakMB: heaps.length ? Math.max(...heaps.map(x => x.usedMB)) : 0,
        growthMB: heapGrowthMB
      },
      fatal: !!document.getElementById("fatalBox"),
      endTick: P.workerTick >= 0 ? P.workerTick : domTick,
      top20HeavyFrames: P.heavyFrames.slice(0, 20),
      heavyFrameTrace: P.freezeDetails.slice(0, 20)
    };
  });

  await page.close();
  return { map: mapName, mode, url, durationSec, preliminary: durationSec < 600, errs, realErrs, httpFailures, ...res };
}

async function checkBrowserReg014(browser, baseUrl, maps) {
  const out = {};
  for (const mapName of maps) {
    const p1 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await p1.goto(`${baseUrl}/dist/sim-${mapName}.html?worker=0`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await p1.waitForSelector("#simVersion", { timeout: 20000 });
    await p1.waitForFunction(() => typeof window.__ev === "function", { timeout: 20000 });
    const cleanEval = await p1.evaluate(() => window.__ev(`(function(){
      clockPause(true);
      freshMatch(120);
      for (var i = 0; i < 1500; i++) stepTick();
      var bm = typeof frameBotMap === "function" ? frameBotMap() : null;
      var fItems = typeof frameList === "function" ? frameList().map(function(e){
        var k = e[0], v = e[1]();
        if (k === "bots" && bm) v = v.map(function(b){ return bm.get(b) || b; });
        return { k: k, bytes: (v === null || typeof v !== "object") ? String(v).length : mkPack(v, bm).length };
      }).sort(function(a,b){ return b.bytes - a.bytes; }) : [];
      var snapItems = typeof mkSnapList === "function" ? mkSnapList().map(function(e){
        var k = e[0], v = e[1]();
        return { k: k, bytes: (v === null || typeof v !== "object") ? String(v).length : mkPack(v).length };
      }).sort(function(a,b){ return b.bytes - a.bytes; }) : [];
      return JSON.stringify({
        sig: {
          tick: tick, roundNum: roundNum, score: score,
          bots: bots.map(function(b){ return [b.id, Math.round(b.x * 10), Math.round(b.y * 10), Math.round((b.facing || 0) * 1000), b.post ? b.post.tag : null]; })
        },
        frameBreakdown: {
          dlogOn: typeof DLOG !== "undefined" ? !!DLOG.on : null,
          dlogDecOn: typeof DLOG !== "undefined" && DLOG.dec ? !!DLOG.dec.on : null,
          framePackedBytes: typeof frameTakePack === "function" ? frameTakePack(true).length : null,
          top10FrameFields: fItems.slice(0, 10),
          top10SnapFields: snapItems.slice(0, 10)
        }
      });
    })()`));
    await p1.close();

    const p2 = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await p2.goto(`${baseUrl}/dist/sim-${mapName}.html?worker=0`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await p2.waitForSelector("#simVersion", { timeout: 20000 });
    await p2.waitForFunction(() => typeof window.__ev === "function", { timeout: 20000 });
    const dirtyEval = await p2.evaluate(() => window.__ev(`(function(){
      clockPause(true);
      freshMatch(77);
      for (var i = 0; i < 1800; i++) stepTick();
      freshMatch(120);
      for (var i = 0; i < 1500; i++) stepTick();
      return JSON.stringify({
        tick: tick, roundNum: roundNum, score: score,
        bots: bots.map(function(b){ return [b.id, Math.round(b.x * 10), Math.round(b.y * 10), Math.round((b.facing || 0) * 1000), b.post ? b.post.tag : null]; })
      });
    })()`));
    await p2.close();

    const parsedClean = JSON.parse(cleanEval);
    const aObj = parsedClean.sig, bObj = JSON.parse(dirtyEval);
    const sigA = JSON.stringify(aObj), sigB = JSON.stringify(bObj);
    const diffBots = [];
    for (let i = 0; i < (aObj.bots || []).length; i++) {
      if (JSON.stringify(aObj.bots[i]) !== JSON.stringify(bObj.bots[i])) {
        diffBots.push({ clean: aObj.bots[i], afterPrevMatch: bObj.bots[i] });
      }
    }
    out[mapName] = { same: sigA === sigB, diffCount: diffBots.length, firstDiffBots: diffBots.slice(0, 4), frameBreakdown: parsedClean.frameBreakdown };
  }
  return out;
}

function medianB(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : +((s[m - 1] + s[m]) / 2).toFixed(2);
}

(async () => {
  const args = parseArgs(process.argv.slice(2));
  const http4xxLog = [];
  const server = args.serve ? await startStaticServer(args.port, http4xxLog) : null;
  const launchArgs = ["--enable-precise-memory-info"];
  if (args.gpu === "d3d11") {
    launchArgs.push("--use-gl=angle", "--use-angle=d3d11", "--ignore-gpu-blocklist");
  } else if (args.gpu === "swiftshader") {
    launchArgs.push("--use-angle=swiftshader", "--enable-unsafe-swiftshader");
  }
  const browser = await chromium.launch({
    headless: true,
    args: launchArgs
  });
  const results = [];
  const repeats = [];
  try {
    for (let rep = 1; rep <= args.repeats; rep++) {
      for (const m of args.maps) {
        for (const mode of args.modes) {
          const r = await runBrowserScenario(browser, args.url, m, mode, args.durationSec, args.target);
          r.repeat = rep;
          repeats.push(r);
          if (rep === 1) results.push(r);
        }
      }
    }
    const browserReg014 = await checkBrowserReg014(browser, args.url, args.maps);
    const medByKey = {};
    for (const r of repeats) {
      const k = `${r.map}:${r.mode}`;
      if (!medByKey[k]) medByKey[k] = [];
      medByKey[k].push(r);
    }
    const medians = {};
    for (const [k, list] of Object.entries(medByKey)) {
      const liveList = list.map(x => (x.smoothness && x.smoothness.phaseStats && x.smoothness.phaseStats.live) || null).filter(Boolean);
      medians[k] = {
        runs: list.length,
        avgFps: medianB(list.map(x => x.avgFps)),
        low1Fps: medianB(list.map(x => x.low1Fps)),
        low01Fps: medianB(list.map(x => x.low01Fps)),
        liveAvgFps: medianB(liveList.map(x => x.avgFps)),
        liveLow1Fps: medianB(liveList.map(x => x.low1Fps)),
        liveLow01Fps: medianB(liveList.map(x => x.low01Fps)),
        p99Ms: medianB(list.map(x => x.frameTimeMs.p99)),
        maxMs: medianB(list.map(x => x.frameTimeMs.max)),
        staleTickPct: medianB(list.map(x => x.smoothness.staleTickPct)),
        heapGrowthMB: medianB(list.map(x => x.heapMB.growthMB))
      };
    }
    const apiMarks404Count = results.reduce((s, r) => s + r.httpFailures.filter(h => h.isApiMarks).length, 0);
    const realErrsCount = results.reduce((s, r) => s + r.realErrs.length, 0);
    const report = {
      schema: "v654-browser-perf-v2",
      generatedAt: new Date().toISOString(),
      preliminary: args.durationSec < 600,
      args,
      httpDiagnostics: { apiMarks404Count, realErrsCount, server4xxUrls: Array.from(new Set(http4xxLog.map(x => `${x.status}:${x.url}`))) },
      medians,
      browserReg014,
      results,
      allRepeats: args.repeats > 1 ? repeats : undefined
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
      liveLow1Fps: r.smoothness.phaseStats && r.smoothness.phaseStats.live ? r.smoothness.phaseStats.live.low1Fps : null,
      p99Ms: r.frameTimeMs.p99,
      maxMs: r.frameTimeMs.max,
      staleTickPct: r.smoothness.staleTickPct,
      staleReasons: r.smoothness.staleReasons,
      maxStaleTickRun: r.smoothness.maxStaleTickRun,
      heapGrowthMB: r.heapMB.growthMB,
      realErrs: r.realErrs.length,
      apiMarks404: r.httpFailures.filter(h => h.isApiMarks).length
    }));
    console.log(JSON.stringify({ out: path.relative(ROOT, args.out), medians, summary }, null, 2));
    if (results.some((r) => r.fatal || r.realErrs.length > 0)) process.exit(1);
  } finally {
    await browser.close();
    if (server) server.close();
  }
})();
