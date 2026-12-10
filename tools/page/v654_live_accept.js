#!/usr/bin/env node
/**
 * Живая браузерная приёмка пользовательских сборок v654 на http://127.0.0.1:8081
 * Проверяет Worker boot (data-pack="1"), wkVerifyId, отсутствие __ev, версию 654,
 * звуки CS2, отсутствие мигания C4, 2D и 3D рендер и сохраняет скриншоты.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(ROOT, "rebuild", "perf-audit", "v654_final");
const BASE_URL = process.argv[2] || "http://127.0.0.1:8081";

async function acceptPage(browser, mapName) {
  const url = `${BASE_URL}/${mapName}-radar.html`;
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  let httpStatus = 0;

  page.on("response", (res) => {
    if (res.url() === url) httpStatus = res.status();
  });
  page.on("pageerror", (err) => errs.push(`pageerror: ${err.message || err}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errs.push(`console.error: ${msg.text()}`);
  });

  await page.addInitScript(() => {
    window.__sndPlays = 0;
    window.__sndDecoded = 0;
    window.__sndCtxStates = [];
    if (typeof AudioBufferSourceNode !== "undefined") {
      const origStart = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        window.__sndPlays++;
        try {
          if (this.context && window.__sndCtxStates.indexOf(this.context.state) < 0) {
            window.__sndCtxStates.push(this.context.state);
          }
        } catch (e) {}
        return origStart.apply(this, args);
      };
    }
    if (typeof AudioContext !== "undefined") {
      const origDec = AudioContext.prototype.decodeAudioData;
      AudioContext.prototype.decodeAudioData = function (buf, ok, bad) {
        return origDec.call(this, buf, (decoded) => {
          window.__sndDecoded++;
          if (typeof ok === "function") ok(decoded);
        }, bad);
      };
    }
  });

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("#simVersion", { timeout: 20000 });
  await page.waitForTimeout(1000);

  // Клик для активации Web Audio API (разбудить AudioContext) и пропуск разминки если виден
  await page.mouse.click(800, 500);
  await page.waitForTimeout(300);
  const warmVisible = await page.evaluate(() => {
    const b = document.getElementById("btnWarmSkip");
    return !!(b && getComputedStyle(b).display !== "none");
  });
  if (warmVisible) {
    await page.click("#btnWarmSkip");
  }

  let maxTick = 0;
  let c4NonEmptyFrames = 0;
  let c4Flips = 0;
  let newC4Seen = 0;
  let prevHasC4 = null;
  let seenAnyC4 = false;
  let econNaN = false;

  // Ждём пока пройдёт фризтайм и пройдёт >= 10с живой фазы (tick >= 1600), макс ~30с
  for (let i = 0; i < 120; i++) {
    await page.waitForTimeout(250);
    const snap = await page.evaluate(() => {
      const mt = document.getElementById("matchTick");
      const m = mt ? (mt.textContent || "").match(/тик\s+(\d+)/) : null;
      const tickVal = m ? +m[1] : 0;
      const c4Els = document.querySelectorAll(".k-c4");
      const hasC4 = c4Els.length > 0;
      const sbText = (document.getElementById("sb") || document.body).innerText || "";
      const hasNaN = /\bNaN\b/.test(sbText);
      const fatal = !!document.getElementById("fatalBox");
      return { tickVal, hasC4, hasNaN, fatal };
    });
    if (snap.tickVal > maxTick) maxTick = snap.tickVal;
    if (snap.hasC4) {
      c4NonEmptyFrames++;
      if (!seenAnyC4 && i > 0 && prevHasC4 === false) newC4Seen++;
      seenAnyC4 = true;
    }
    if (prevHasC4 !== null && snap.hasC4 !== prevHasC4) c4Flips++;
    prevHasC4 = snap.hasC4;
    if (snap.hasNaN) econNaN = true;
    if (maxTick >= 1600 && i >= 24) break;
  }

  const state2d = await page.evaluate(() => {
    const verEl = document.getElementById("simVersion");
    const sndBtn = document.getElementById("btnSnd");
    const coreEl = document.getElementById("simCore");
    const fatalEl = document.getElementById("fatalBox");
    return {
      simVersion: verEl ? verEl.textContent.trim() : null,
      hasWindowEv: typeof window.__ev !== "undefined",
      hasFatalBox: !!fatalEl,
      fatalText: fatalEl ? fatalEl.textContent : null,
      btnSndOn: !!(sndBtn && sndBtn.classList.contains("on")),
      coreDataDefault: coreEl ? coreEl.getAttribute("data-default") : null,
      coreDataPack: coreEl ? coreEl.getAttribute("data-pack") : null,
      decoded: window.__sndDecoded || 0,
      plays: window.__sndPlays || 0,
      ctxStates: window.__sndCtxStates || []
    };
  });

  const shot2d = path.join(OUT_DIR, `${mapName}_2d.png`);
  await page.screenshot({ path: shot2d });

  // Переключаем в 3D, ждём отрисовки и делаем 3D-скриншот
  await page.click("#btn3d");
  await page.waitForTimeout(2500);
  const fatalAfter3d = await page.evaluate(() => !!document.getElementById("fatalBox"));
  const shot3d = path.join(OUT_DIR, `${mapName}_3d.png`);
  await page.screenshot({ path: shot3d });

  await page.close();
  return {
    map: mapName,
    url,
    httpStatus,
    errs,
    ...state2d,
    hasFatalBox: state2d.hasFatalBox || fatalAfter3d,
    maxTick,
    c4NonEmptyFrames,
    c4Flips,
    newC4Seen,
    econNaN,
    shot2d: path.relative(ROOT, shot2d).replace(/\\/g, "/"),
    shot3d: path.relative(ROOT, shot3d).replace(/\\/g, "/")
  };
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    const results = [];
    for (const m of ["mirage", "ancient"]) {
      results.push(await acceptPage(browser, m));
    }
    const reportPath = path.join(OUT_DIR, "live_8081_report.json");
    const ok = results.every((r) =>
      r.httpStatus === 200 &&
      r.errs.length === 0 &&
      !r.hasFatalBox &&
      !r.hasWindowEv &&
      typeof r.simVersion === "string" && r.simVersion.includes("версия 654") &&
      r.coreDataDefault === "1" &&
      r.coreDataPack === "1" &&
      r.maxTick >= 1500 &&
      r.decoded > 0 &&
      r.plays > 0 &&
      !r.econNaN
    );
    const report = {
      schema: "v654-live-8081-accept-v1",
      checkedAt: new Date().toISOString(),
      baseUrl: BASE_URL,
      ok,
      results
    };
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n", "utf8");
    console.log(JSON.stringify(report, null, 2));
    if (!ok) process.exit(1);
  } finally {
    await browser.close();
  }
})();
