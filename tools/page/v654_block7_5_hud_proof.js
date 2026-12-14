#!/usr/bin/env node
"use strict";
/**
 * Визуальная Playwright-проверка HUD «Раскидка» и реальных раскидок (Блок 7.5).
 * Запускается на собственном временном сервере http://127.0.0.1:18085 (НЕ 8080!).
 * Проверяет:
 *  - чистый старт freeze R2 (отсутствие утечек R1 и корректный таймер M:SS)
 *  - естественные командные комбинации на Mirage и Ancient (подготовка -> броски -> эффект -> doneN/totalN)
 *  - переключение плана / передачу / отмену / перекол и сверку DOM HUD с _execHud ядра
 */
const fs = require("node:fs");
const path = require("node:path");
const http = require("node:http");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(ROOT, "rebuild", "v654-audit", "match100", "shots_block7_5");
const PORT = 18085;

function startStaticServer() {
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml"
  };
  const server = http.createServer((req, res) => {
    const reqUrl = (req.url || "/").split("?")[0];
    if (reqUrl === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    const rel = reqUrl === "/" ? "mirage-radar.html" : reqUrl.replace(/^\/+/, "");
    const abs = path.resolve(ROOT, rel);
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      res.writeHead(404); res.end("Not found"); return;
    }
    const ext = path.extname(abs).toLowerCase();
    res.writeHead(200, { "Content-Type": mime[ext] || "application/octet-stream" });
    fs.createReadStream(abs).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.on("error", reject);
    server.listen(PORT, "127.0.0.1", () => resolve(server));
  });
}

async function openEconTacTab(page) {
  await page.evaluate(() => {
    try {
      localStorage.setItem("econClosed", "0");
      localStorage.setItem("econTab", "tac");
    } catch (e) {}
  });
  const tacTab = page.locator('[data-ec-tab="tac"]');
  if (await tacTab.count()) {
    await tacTab.first().click({ force: true });
    return;
  }
  const prevBtn = page.locator(".ec-cprev");
  if (await prevBtn.count()) {
    await prevBtn.first().click({ force: true });
  }
}

async function readHudAndState(page) {
  return page.evaluate(() => {
    const sbTime = (document.getElementById("sbTime")?.textContent || "").trim();
    const sbRound = (document.getElementById("sbRound")?.textContent || "").trim();
    const matchTick = (document.getElementById("matchTick")?.textContent || "").trim();
    const mRnd = /РАУНД\s+(\d+)/i.exec(sbRound);
    const domRound = mRnd ? parseInt(mRnd[1], 10) : null;
    const mSec = /^(\d+):(\d\d)$/.exec(sbTime);
    const domSec = mSec ? (parseInt(mSec[1], 10) * 60 + parseInt(mSec[2], 10)) : null;
    const isReplay = Array.from(document.querySelectorAll("button")).some(b => /Пропустить/i.test(b.textContent || "") && b.offsetParent !== null);
    const card = document.querySelector("#econ .ec-card");
    const econVisible = !!(card && card.offsetParent !== null);
    const execEl = document.querySelector("#econ .ec-cexec");
    const cvals = Array.from(document.querySelectorAll("#econ .ec-cval")).map(el => (el.textContent || "").trim());
    const ftRow = document.querySelector("#econ .ec-cft-row b");
    const rows = Array.from(document.querySelectorAll("#econ .ec-prow")).map(tr => ({
      player: (tr.querySelector(".ec-pname")?.textContent || "").trim(),
      items: Array.from(tr.querySelectorAll(".ec-citem")).map(it => ({
        txt: (it.querySelector(".ec-ctgt")?.textContent || "").trim(),
        det: (it.querySelector(".ec-cdet")?.textContent || "").trim() || null,
        st: (it.querySelector(".ec-cst")?.textContent || "").trim()
      }))
    }));
    const tt = typeof teamTac !== "undefined" ? teamTac.T : null;
    const hudCore = tt && tt._execHud ? tt._execHud : null;
    return {
      matchNum: typeof matchNum === "number" ? matchNum : null,
      roundNum: typeof roundNum === "number" ? roundNum : domRound,
      roundState: typeof roundState === "string" ? roundState : (isReplay ? "replay" : (domSec != null && domSec <= 15 && domSec > 0 && /Закупка|План/i.test(card ? card.textContent || "" : "") ? "freeze" : null)),
      tick: typeof tick === "number" ? tick : null,
      sbTime, sbRound, matchTick,
      isReplay, econVisible,
      hasCard: !!card,
      tacticTitle: cvals[0] || null,
      comboTitle: cvals[1] || null,
      execStateAttr: execEl ? execEl.getAttribute("data-ec-exec-state") : null,
      execText: execEl ? (execEl.textContent || "").trim() : null,
      progressText: ftRow ? (ftRow.textContent || "").trim() : null,
      rows,
      hasNaNOrUndef: /\bNaN\b|\bundefined\b/.test(card ? card.textContent || "" : ""),
      hudCoreSummary: hudCore ? {
        match: hudCore.match, round: hudCore.round, site: hudCore.site, phase: hudCore.phase,
        tacId: hudCore.tacId, comboTitle: hudCore.comboTitle, estExecState: hudCore.estExecState,
        slotsCount: (hudCore.slots || []).length,
        statuses: (hudCore.slots || []).map(s => ({ owner: s.owner, type: s.type, dest: s.dest, status: s.status, detail: s.detail }))
      } : null
    };
  });
}

async function runMapScenario(browser, mapName) {
  const url = `http://127.0.0.1:${PORT}/${mapName}-radar.html?worker=1`;
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = [];
  page.on("pageerror", e => errs.push(`pageerror: ${e.message || e}`));
  page.on("console", m => { if (m.type() === "error") errs.push(`console.error: ${m.text()}`); });

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("#simVersion", { timeout: 20000 });
  await page.waitForTimeout(1000);

  // Активируем и пропускаем разминку, ускоряем при доступности
  const warm = page.locator("#btnWarmSkip");
  if (await warm.isVisible()) await warm.click();
  await page.waitForTimeout(600);
  await openEconTacTab(page);
  await page.waitForTimeout(300);

  // Включаем скорость симуляции (если есть кнопки скорости #spd / x2 / x4)
  await page.evaluate(() => {
    const spdBtns = Array.from(document.querySelectorAll("button, [data-spd]"));
    const b4 = spdBtns.find(b => /4x|×4|x4/i.test(b.textContent || b.dataset?.spd || ""));
    if (b4) b4.click();
  });

  const shots = [];
  let sawComboTimer = false;
  let sawActiveThrows = false;
  let sawEffectOrDone = false;
  let sawFreezeR2 = false;
  let sawPlanChangeOrReassign = false;
  let prevTacTitle = null;
  let prevComboTitle = null;
  let prevDetails = "";

  const takeShot = async (tag, st) => {
    await openEconTacTab(page);
    await page.waitForTimeout(80);
    const fname = `${mapName}_${tag}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, fname) });
    shots.push({ tag, file: path.relative(ROOT, path.join(OUT_DIR, fname)).replace(/\\/g, "/"), ...st });
  };

  for (let step = 0; step < 360; step++) {
    await page.waitForTimeout(250);
    const skipBtn = page.locator("button", { hasText: "Пропустить" });
    if (await skipBtn.count() && await skipBtn.first().isVisible()) {
      await skipBtn.first().click({ force: true });
      await page.waitForTimeout(150);
    }
    const st = await readHudAndState(page);
    if (!st.hasCard) await openEconTacTab(page);

    if (st.roundNum === 1 && !sawComboTimer && st.econVisible && st.execText && /\d:\d\d/.test(st.execText) && st.rows.length > 0) {
      sawComboTimer = true;
      await takeShot("01_r1_timer_and_combo", st);
    }
    if (st.econVisible && st.rows.some(r => r.items.some(it => it.st === "Подготовка" || it.st === "Готов" || it.st === "Брошена"))) {
      if (!sawActiveThrows) {
        sawActiveThrows = true;
        await takeShot("02_active_prep_throw", st);
      }
    }
    if (st.econVisible && st.progressText && /^([1-9]\d*)\/(\d+)/.test(st.progressText)) {
      if (!sawEffectOrDone) {
        sawEffectOrDone = true;
        await takeShot("03_effect_progress", st);
      }
    }
    const curDet = JSON.stringify(st.rows.map(r => r.items.map(i => i.det || i.st)));
    if (st.econVisible && ((prevTacTitle && st.tacticTitle && prevTacTitle !== st.tacticTitle) ||
        (prevComboTitle && st.comboTitle && prevComboTitle !== st.comboTitle) ||
        st.rows.some(r => r.items.some(it => it.det || it.st === "Срыв" || it.st === "Отменена")))) {
      if (!sawPlanChangeOrReassign) {
        sawPlanChangeOrReassign = true;
        await takeShot("04_plan_change_or_detail", st);
      }
    }
    if (st.roundNum >= 2 && st.econVisible && !st.isReplay && !sawFreezeR2 && (st.roundState === "freeze" || st.rows.every(r => r.items.every(it => it.st !== "Эффект" && it.st !== "Брошена" && it.st !== "Срыв")))) {
      sawFreezeR2 = true;
      await takeShot("05_r2_freeze_clean", st);
    }
    prevTacTitle = st.tacticTitle || prevTacTitle;
    prevComboTitle = st.comboTitle || prevComboTitle;
    prevDetails = curDet;

    if (sawFreezeR2 && sawComboTimer && sawActiveThrows && sawEffectOrDone && step > 40) break;
  }

  // Fallback снимок финального состояния если какие-то фазы не встретились за 65с
  const endSt = await readHudAndState(page);
  await takeShot("99_final", endSt);
  await page.close();

  return {
    map: mapName,
    url,
    errs,
    sawComboTimer,
    sawActiveThrows,
    sawEffectOrDone,
    sawPlanChangeOrReassign,
    sawFreezeR2,
    shots
  };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const server = await startStaticServer();
  const browser = await chromium.launch({ headless: true });
  try {
    const mirage = await runMapScenario(browser, "mirage");
    const ancient = await runMapScenario(browser, "ancient");
    const report = {
      timestamp: new Date().toISOString(),
      port: PORT,
      mirage,
      ancient
    };
    const outJson = path.join(ROOT, "rebuild", "v654-audit", "match100", "BLOCK7_5_HUD_PROOF.json");
    fs.writeFileSync(outJson, JSON.stringify(report, null, 2), "utf8");
    console.log("WROTE:", path.relative(ROOT, outJson));
    console.log("SUMMARY:", JSON.stringify({
      mirage: { errs: mirage.errs.length, timer: mirage.sawComboTimer, active: mirage.sawActiveThrows, effect: mirage.sawEffectOrDone, replanOrDet: mirage.sawPlanChangeOrReassign, freezeR2: mirage.sawFreezeR2, shots: mirage.shots.length },
      ancient: { errs: ancient.errs.length, timer: ancient.sawComboTimer, active: ancient.sawActiveThrows, effect: ancient.sawEffectOrDone, replanOrDet: ancient.sawPlanChangeOrReassign, freezeR2: ancient.sawFreezeR2, shots: ancient.shots.length }
    }, null, 2));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
