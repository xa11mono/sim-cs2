#!/usr/bin/env node
"use strict";
/**
 * Визуальная Playwright-проверка HUD «Раскидка» и реальных раскидок (Блок 7.5.1).
 * Запускается на собственном временном сервере http://127.0.0.1:18085 (НЕ 8080!).
 * Пишет ТОЛЬКО в BLOCK7_5_1_HUD_PROOF.json и shots_block7_5_1/.
 */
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
const OUT_DIR = path.join(ROOT, "rebuild", "v654-audit", "match100", "shots_block7_5_1");
const OUT_JSON = path.join(ROOT, "rebuild", "v654-audit", "match100", "BLOCK7_5_1_HUD_PROOF.json");
const PORT = 18085;

function startStaticServer(serverHttp404Log) {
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
    const rel = reqUrl === "/" ? "mirage-radar.html" : decodeURIComponent(reqUrl).replace(/^\/+/, "");
    const abs = path.resolve(ROOT, rel);
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      serverHttp404Log.push({ method: req.method, url: req.url, status: 404 });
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

function attachPageObservers(page, mapTag) {
  const pageErrors = [];
  const consoleErrors = [];
  const httpFailures = [];
  page.on("pageerror", e => pageErrors.push({ mapTag, msg: String(e && e.message || e) }));
  page.on("console", m => {
    if (m.type() === "error") consoleErrors.push({ mapTag, text: m.text() });
  });
  page.on("response", res => {
    if (res.status() >= 400) {
      let pathname = res.url();
      try { pathname = new URL(res.url()).pathname; } catch (e) {}
      httpFailures.push({
        mapTag,
        url: res.url(),
        pathname,
        status: res.status(),
        isApiMarks: pathname === "/_api/marks"
      });
    }
  });
  return { pageErrors, consoleErrors, httpFailures };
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
    const badgeEl = document.querySelector("#econ .ec-cbadge");
    const ftRow = document.querySelector("#econ .ec-cft-row b");
    const rows = Array.from(document.querySelectorAll("#econ .ec-prow")).map(tr => ({
      player: (tr.querySelector(".ec-pname")?.textContent || "").trim(),
      items: Array.from(tr.querySelectorAll(".ec-citem")).map(it => {
        const detEl = it.querySelector(".ec-cdet");
        return {
          txt: (it.querySelector(".ec-ctgt")?.textContent || "").trim(),
          det: detEl ? (detEl.textContent || "").trim() : null,
          detTitle: detEl ? detEl.getAttribute("title") : null,
          detFull: detEl ? detEl.getAttribute("data-full-detail") : null,
          st: (it.querySelector(".ec-cst")?.textContent || "").trim()
        };
      })
    }));
    const coreInfo = (typeof window.__ev === "function") ? window.__ev(`(function(){
      var tt = typeof teamTac !== "undefined" ? teamTac.T : null;
      var h = tt && tt._execHud ? tt._execHud : null;
      return {
        matchNum: typeof matchNum === "number" ? matchNum : null,
        roundNum: typeof roundNum === "number" ? roundNum : null,
        roundState: typeof roundState === "string" ? roundState : null,
        tick: typeof tick === "number" ? tick : null,
        hudCoreSummary: h ? {
          match: h.match, round: h.round, site: h.site, phase: h.phase,
          tacId: h.tacId, comboTitle: h.comboTitle, estExecState: h.estExecState,
          catalogSlots: h.catalogSlots, targetSlots: h.targetSlots, variant: h.variant,
          slotsCount: (h.slots || []).length,
          slots: (h.slots || []).map(function(s){ return { uid: s.uid, exuId: s.exuId, owner: s.owner, type: s.type, dest: s.dest, status: s.status, detail: s.detail }; })
        } : null
      };
    })()`) : null;
    return {
      matchNum: coreInfo ? coreInfo.matchNum : null,
      roundNum: coreInfo && coreInfo.roundNum != null ? coreInfo.roundNum : domRound,
      roundState: coreInfo && coreInfo.roundState ? coreInfo.roundState : (isReplay ? "replay" : (domSec != null && domSec <= 15 && domSec > 0 && /Закупка|План/i.test(card ? card.textContent || "" : "") ? "freeze" : null)),
      tick: coreInfo ? coreInfo.tick : null,
      sbTime, sbRound, matchTick,
      isReplay, econVisible,
      hasCard: !!card,
      tacticTitle: cvals[0] || null,
      comboTitle: cvals[1] || null,
      badgeText: badgeEl ? (badgeEl.textContent || "").trim() : null,
      execStateAttr: execEl ? execEl.getAttribute("data-ec-exec-state") : null,
      execText: execEl ? (execEl.textContent || "").trim() : null,
      progressText: ftRow ? (ftRow.textContent || "").trim() : null,
      rows,
      hasNaNOrUndef: /\bNaN\b|\bundefined\b/.test(card ? card.textContent || "" : ""),
      hudCoreSummary: coreInfo ? coreInfo.hudCoreSummary : null
    };
  });
}

function saveBufShot(fname, buf) {
  const outPath = path.join(OUT_DIR, fname);
  fs.writeFileSync(outPath, buf);
  return path.relative(ROOT, outPath).replace(/\\/g, "/");
}

async function capturePagePng(page) {
  return page.screenshot();
}

async function runLiveWorkerScenario(browser, mapName) {
  const url = `http://127.0.0.1:${PORT}/${mapName}-radar.html?worker=1`;
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const obs = attachPageObservers(page, `${mapName}:worker1`);

  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("#simVersion", { timeout: 20000 });
  await page.waitForTimeout(1000);

  const warm = page.locator("#btnWarmSkip");
  if (await warm.isVisible()) await warm.click();
  await page.waitForTimeout(600);
  await openEconTacTab(page);
  await page.waitForTimeout(300);

  await page.evaluate(() => {
    const spdBtns = Array.from(document.querySelectorAll("button, [data-spd]"));
    const b4 = spdBtns.find(b => /4x|×4|x4/i.test(b.textContent || b.dataset?.spd || ""));
    if (b4) b4.click();
  });

  const shots = [];
  let sawComboTimer = false;
  let sawTimerCountdown = false;
  let sawActiveThrows = false;
  let sawEffectOrDone = false;
  let sawFreezeR2 = false;
  let sawPlanChangeOrReassign = false;
  let prevTacTitle = null;
  let prevComboTitle = null;
  let firstTimerShot = null;

  const takeShot = async (tag, st) => {
    await openEconTacTab(page);
    await page.waitForTimeout(80);
    const fname = `${mapName}_${tag}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, fname) });
    shots.push({ tag, file: path.relative(ROOT, path.join(OUT_DIR, fname)).replace(/\\/g, "/"), ...st });
  };

  for (let step = 0; step < 320; step++) {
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
      const mClk = /(\d:\d\d)/.exec(st.execText);
      firstTimerShot = { roundNum: st.roundNum, execText: st.execText, clock: mClk ? mClk[1] : null, execStateAttr: st.execStateAttr };
    }
    const mCurClk = /(\d:\d\d)/.exec(st.execText || "");
    const curClk = mCurClk ? mCurClk[1] : null;
    if (!sawTimerCountdown && firstTimerShot && st.roundNum === firstTimerShot.roundNum && st.econVisible &&
        curClk && firstTimerShot.clock && curClk !== firstTimerShot.clock) {
      sawTimerCountdown = true;
      await takeShot("01b_r1_timer_countdown_after", st);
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

    if (sawFreezeR2 && sawComboTimer && sawTimerCountdown && sawActiveThrows && sawEffectOrDone && step > 40) break;
  }

  const endSt = await readHudAndState(page);
  await takeShot("99_final", endSt);
  await page.close();

  return {
    map: mapName,
    url,
    ...obs,
    sawComboTimer,
    sawTimerCountdown,
    firstTimerShot,
    sawActiveThrows,
    sawEffectOrDone,
    sawPlanChangeOrReassign,
    sawFreezeR2,
    shots
  };
}

async function openMainThreadPage(browser, mapName, tag) {
  const url = `http://127.0.0.1:${PORT}/dist/sim-${mapName}.html?worker=0`;
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const obs = attachPageObservers(page, tag);
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForSelector("#simVersion", { timeout: 25000 });
  await page.waitForFunction(() => typeof window.__ev === "function", { timeout: 25000 });
  const warm = page.locator("#btnWarmSkip");
  if (await warm.isVisible()) await warm.click();
  await page.evaluate(() => {
    window.__ev("clockPause(true)");
    try { localStorage.setItem("econClosed", "0"); localStorage.setItem("econTab", "tac"); } catch (e) {}
  });
  await openEconTacTab(page);
  return { page, obs };
}

async function syncUi(page) {
  await page.evaluate(() => {
    window.__ev(`(function(){
      if (typeof draw === "function") draw();
      if (typeof showSync === "function") showSync();
      if (typeof frameWrapR !== "undefined") frameWrapR = null;
    })()`);
  });
  await openEconTacTab(page);
  await page.waitForTimeout(40);
}

async function advanceUntilTick(page, seed, targetTick) {
  await page.evaluate(({ s, tgt }) => {
    window.__ev(`(function(){
      clockPause(true);
      freshMatch(${s});
      while (tick < ${tgt}) stepTick();
      if (typeof draw === "function") draw();
      if (typeof showSync === "function") showSync();
      if (typeof frameWrapR !== "undefined") frameWrapR = null;
    })()`);
  }, { s: seed, tgt: targetTick });
  await openEconTacTab(page);
  await page.waitForTimeout(50);
}

function summarizeSlotsMap(st) {
  const map = new Map();
  const slots = (st.hudCoreSummary && st.hudCoreSummary.slots) || [];
  for (const s of slots) {
    const k = `${s.type}:${s.dest || ""}:${s.exuId || s.uid || ""}`;
    map.set(k, s);
  }
  return { slots, map };
}

async function runMiragePairedEpisodes(browser) {
  const { page, obs } = await openMainThreadPage(browser, "mirage", "mirage:worker0");
  const pairs = {};

  // Эпизод 1: Mirage#120 R2 (t=10250..11300) — alt_replace, reassign, и .ec-cdet hover/focus tooltip
  await advanceUntilTick(page, 120, 10250);
  await syncUi(page);
  let prevSt = await readHudAndState(page);
  let prevBuf = await capturePagePng(page);
  let lastRound = prevSt.roundNum;

  let firstR2Clock = null;
  for (let i = 0; i < 180; i++) {
    await page.evaluate(() => {
      window.__ev(`(function(){
        for (var k = 0; k < 8; k++) stepTick();
        if (typeof draw === "function") draw();
        if (typeof showSync === "function") showSync();
        if (typeof frameWrapR !== "undefined") frameWrapR = null;
      })()`);
    });
    await openEconTacTab(page);
    const curSt = await readHudAndState(page);
    if (curSt.roundNum !== lastRound) {
      prevSt = curSt;
      prevBuf = await capturePagePng(page);
      lastRound = curSt.roundNum;
      continue;
    }

    const curBuf = await capturePagePng(page);

    // 0) timer_countdown в том же раунде R2 (убывание M:SS)
    const mClk2 = /(\d:\d\d)/.exec(curSt.execText || "");
    if (mClk2 && !firstR2Clock && curSt.econVisible) {
      firstR2Clock = { clock: mClk2[1], execText: curSt.execText, tick: curSt.tick, buf: curBuf };
    } else if (!pairs.timer_countdown && firstR2Clock && mClk2 && mClk2[1] !== firstR2Clock.clock && curSt.econVisible) {
      pairs.timer_countdown = {
        map: "mirage", seed: 120, round: curSt.roundNum,
        beforeTick: firstR2Clock.tick, afterTick: curSt.tick,
        beforeClock: firstR2Clock.clock, afterClock: mClk2[1],
        beforeExecText: firstR2Clock.execText, afterExecText: curSt.execText,
        beforeFile: saveBufShot("pair_mirage120_r2_timer_BEFORE.png", firstR2Clock.buf),
        afterFile: saveBufShot("pair_mirage120_r2_timer_AFTER.png", curBuf)
      };
    }

    // 1) alt_replace (в том же раунде R2)
    if (!pairs.alt_replace) {
      const prevAlt = prevSt.rows.some(r => r.items.some(it => it.det && /замен|альтерн/i.test(it.det)));
      const curAltItem = curSt.rows.flatMap(r => r.items.map(it => ({ player: r.player, ...it }))).find(it => it.det && /замен|альтерн/i.test(it.det));
      if (!prevAlt && curAltItem && prevSt.roundNum === curSt.roundNum) {
        pairs.alt_replace = {
          map: "mirage", seed: 120, round: curSt.roundNum,
          beforeTick: prevSt.tick, afterTick: curSt.tick,
          item: curAltItem,
          beforeFile: saveBufShot("pair_mirage120_r2_alt_BEFORE.png", prevBuf),
          afterFile: saveBufShot("pair_mirage120_r2_alt_AFTER.png", curBuf),
          beforeTactic: prevSt.tacticTitle, afterTactic: curSt.tacticTitle,
          beforeCombo: prevSt.comboTitle, afterCombo: curSt.comboTitle
        };
      }
    }

    // 2) reassign (смена владельца слота в том же раунде и для той же цели/exuId)
    if (!pairs.reassign && prevSt.hudCoreSummary && curSt.hudCoreSummary && prevSt.hudCoreSummary.round === curSt.hudCoreSummary.round) {
      const pSlots = prevSt.hudCoreSummary.slots || [];
      const cSlots = curSt.hudCoreSummary.slots || [];
      for (const cs of cSlots) {
        const ps = pSlots.find(x => (cs.exuId && x.exuId === cs.exuId) || (x.type === cs.type && x.dest === cs.dest && x.uid === cs.uid));
        if (ps && ps.owner && cs.owner && ps.owner !== cs.owner) {
          pairs.reassign = {
            map: "mirage", seed: 120, round: curSt.roundNum,
            beforeTick: prevSt.tick, afterTick: curSt.tick,
            dest: cs.dest, type: cs.type, exuId: cs.exuId,
            oldOwner: ps.owner, newOwner: cs.owner,
            beforeFile: saveBufShot("pair_mirage120_r2_reassign_BEFORE.png", prevBuf),
            afterFile: saveBufShot("pair_mirage120_r2_reassign_AFTER.png", curBuf)
          };
          break;
        }
      }
    }

    // 3) Tooltip .ec-cdet hover/focus (ищем реально усечённый scrollWidth > clientWidth элемент!)
    if (!pairs.tooltip_cdet) {
      const truncIdx = await page.evaluate(() => {
        const els = Array.from(document.querySelectorAll("#econ .ec-cdet"));
        return els.findIndex(el => el.scrollWidth > el.clientWidth + 1);
      });
      if (truncIdx >= 0) {
        const detLoc = page.locator("#econ .ec-cdet").nth(truncIdx);
        await detLoc.scrollIntoViewIfNeeded();
        await page.waitForTimeout(50);
        const beforeMetrics = await detLoc.evaluate(el => {
          const cs = getComputedStyle(el);
          const rc = el.getBoundingClientRect();
          return {
            text: el.textContent,
            title: el.getAttribute("title"),
            dataFullDetail: el.getAttribute("data-full-detail"),
            whiteSpace: cs.whiteSpace,
            textOverflow: cs.textOverflow,
            overflow: cs.overflow,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            truncatedBefore: el.scrollWidth > el.clientWidth + 1,
            rect: { left: rc.left, top: rc.top, width: rc.width, height: rc.height, right: rc.right, bottom: rc.bottom }
          };
        });
        const beforeCdetBuf = await page.screenshot();
        await detLoc.hover();
        await detLoc.focus();
        await page.waitForTimeout(120);
        const afterMetrics = await detLoc.evaluate(el => {
          const cs = getComputedStyle(el);
          const rc = el.getBoundingClientRect();
          return {
            text: el.textContent,
            title: el.getAttribute("title"),
            dataFullDetail: el.getAttribute("data-full-detail"),
            whiteSpace: cs.whiteSpace,
            textOverflow: cs.textOverflow,
            overflow: cs.overflow,
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
            rect: { left: rc.left, top: rc.top, width: rc.width, height: rc.height, right: rc.right, bottom: rc.bottom },
            viewportW: window.innerWidth,
            viewportH: window.innerHeight
          };
        });
        const afterCdetBuf = await page.screenshot();
        pairs.tooltip_cdet = {
          map: "mirage", seed: 120, round: curSt.roundNum, tick: curSt.tick,
          beforeMetrics, afterMetrics,
          expandedNoClip: beforeMetrics.truncatedBefore && afterMetrics.whiteSpace === "normal" && afterMetrics.rect.right <= afterMetrics.viewportW && afterMetrics.rect.height > beforeMetrics.rect.height && !!afterMetrics.title && afterMetrics.dataFullDetail === afterMetrics.text,
          beforeFile: saveBufShot("pair_mirage120_cdet_BEFORE.png", beforeCdetBuf),
          afterFile: saveBufShot("pair_mirage120_cdet_AFTER.png", afterCdetBuf)
        };
      }
    }

    prevSt = curSt;
    prevBuf = curBuf;
    if (pairs.timer_countdown && pairs.alt_replace && pairs.reassign && pairs.tooltip_cdet) break;
  }

  // Эпизод 2: Mirage#101 R3 — .ec-cbadge (сокращённый состав)
  await page.evaluate(() => {
    window.__ev(`(function(){
      clockPause(true);
      freshMatch(101);
      while (tick < 22000 && !(roundNum === 3 && teamTac.T && teamTac.T._execHud && teamTac.T._execHud.targetSlots > 0 && teamTac.T._execHud.targetSlots < teamTac.T._execHud.catalogSlots)) {
        stepTick();
      }
      if (typeof draw === "function") draw();
      if (typeof showSync === "function") showSync();
      if (typeof frameWrapR !== "undefined") frameWrapR = null;
    })()`);
  });
  await openEconTacTab(page);
  await page.waitForTimeout(60);
  const m101St = await readHudAndState(page);
  const badgeLoc = page.locator("#econ .ec-cbadge");
  let badgeMetrics = null;
  if (await badgeLoc.count()) {
    badgeMetrics = await badgeLoc.first().evaluate(el => {
      const rc = el.getBoundingClientRect();
      return { text: (el.textContent || "").trim(), title: el.getAttribute("title"), visible: el.offsetWidth > 0 && el.offsetHeight > 0, rect: { x: rc.x, y: rc.y, w: rc.width, h: rc.height } };
    });
  }
  const m101Buf = await capturePagePng(page);
  pairs.reduced_badge_mirage = {
    map: "mirage", seed: 101, round: m101St.roundNum, tick: m101St.tick,
    badgeText: m101St.badgeText,
    badgeMetrics,
    hudCoreSummary: m101St.hudCoreSummary ? {
      catalogSlots: m101St.hudCoreSummary.catalogSlots,
      targetSlots: m101St.hudCoreSummary.targetSlots,
      variant: m101St.hudCoreSummary.variant
    } : null,
    file: saveBufShot("mirage101_r3_reduced_badge.png", m101Buf)
  };

  await page.close();
  return { obs, pairs };
}

async function runAncientPairedEpisodes(browser) {
  const { page, obs } = await openMainThreadPage(browser, "ancient", "ancient:worker0");
  const pairs = {};

  // Эпизод 3: Ancient#101 R1 (t~2650..2720) — естественный same-site replan (slowRampB -> ramp3caveB)
  await advanceUntilTick(page, 101, 2560);
  let prevSt = await readHudAndState(page);
  let prevBuf = await capturePagePng(page);
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => {
      window.__ev(`(function(){
        for (var k = 0; k < 8; k++) stepTick();
        if (typeof draw === "function") draw();
        if (typeof showSync === "function") showSync();
        if (typeof frameWrapR !== "undefined") frameWrapR = null;
      })()`);
    });
    await openEconTacTab(page);
    const curSt = await readHudAndState(page);
    const curBuf = await capturePagePng(page);
    const pt = prevSt.hudCoreSummary && prevSt.hudCoreSummary.tacId;
    const ct = curSt.hudCoreSummary && curSt.hudCoreSummary.tacId;
    const ps = prevSt.hudCoreSummary && prevSt.hudCoreSummary.site;
    const cs = curSt.hudCoreSummary && curSt.hudCoreSummary.site;
    if (pt && ct && pt !== ct && ps === cs && prevSt.roundNum === curSt.roundNum) {
      pairs.same_site_replan = {
        map: "ancient", seed: 101, round: curSt.roundNum, site: cs,
        beforeTick: prevSt.tick, afterTick: curSt.tick,
        oldTacId: pt, newTacId: ct,
        oldTacticTitle: prevSt.tacticTitle, newTacticTitle: curSt.tacticTitle,
        beforeFile: saveBufShot("pair_ancient101_r1_replan_BEFORE.png", prevBuf),
        afterFile: saveBufShot("pair_ancient101_r1_replan_AFTER.png", curBuf)
      };
      break;
    }
    prevSt = curSt;
    prevBuf = curBuf;
  }

  // Эпизод 4: Ancient#120 R10 (.ec-cbadge если не поймали, или как второй) и R11 (t~78102 -> 78367 cancelled/перекол)
  await page.evaluate(() => {
    window.__ev(`(function(){
      clockPause(true);
      freshMatch(120);
      while (tick < 71265) stepTick();
      if (typeof draw === "function") draw();
      if (typeof showSync === "function") showSync();
      if (typeof frameWrapR !== "undefined") frameWrapR = null;
    })()`);
  });
  await openEconTacTab(page);
  await page.waitForTimeout(50);
  const a10St = await readHudAndState(page);
  const aBadgeLoc = page.locator("#econ .ec-cbadge");
  let aBadgeMetrics = null;
  if (await aBadgeLoc.count()) {
    aBadgeMetrics = await aBadgeLoc.first().evaluate(el => ({
      text: (el.textContent || "").trim(), title: el.getAttribute("title"), visible: el.offsetWidth > 0 && el.offsetHeight > 0
    }));
  }
  pairs.reduced_badge_ancient = {
    map: "ancient", seed: 120, round: a10St.roundNum, tick: a10St.tick,
    badgeText: a10St.badgeText, badgeMetrics: aBadgeMetrics,
    hudCoreSummary: a10St.hudCoreSummary ? {
      catalogSlots: a10St.hudCoreSummary.catalogSlots,
      targetSlots: a10St.hudCoreSummary.targetSlots,
      variant: a10St.hudCoreSummary.variant
    } : null,
    file: saveBufShot("ancient120_r10_reduced_badge.png", await capturePagePng(page))
  };

  // Продолжаем с того же Ancient#120 до R11 (t=78250..78420) для cancelled / перекола
  await page.evaluate(() => {
    window.__ev(`(function(){
      while (tick < 78280) stepTick();
      if (typeof draw === "function") draw();
      if (typeof showSync === "function") showSync();
      if (typeof frameWrapR !== "undefined") frameWrapR = null;
    })()`);
  });
  await openEconTacTab(page);
  prevSt = await readHudAndState(page);
  prevBuf = await capturePagePng(page);
  for (let i = 0; i < 30; i++) {
    await page.evaluate(() => {
      window.__ev(`(function(){
        for (var k = 0; k < 8; k++) stepTick();
        if (typeof draw === "function") draw();
        if (typeof showSync === "function") showSync();
        if (typeof frameWrapR !== "undefined") frameWrapR = null;
      })()`);
    });
    await openEconTacTab(page);
    const curSt = await readHudAndState(page);
    const curBuf = await capturePagePng(page);
    const cancelledInfo = await page.evaluate(() => window.__ev(`(function(){
      var items = Object.values((typeof EXU !== "undefined" && EXU.items) || {});
      return items.filter(function(it){ return it && it.state === "cancelled"; }).map(function(it){ return { id: it.id, site: it.site, voided: !!it.voided, cancelWhy: it.cancelWhy || it.voidWhy, owner: it.owner }; });
    })()`));
    const hasHudCancelled = curSt.rows.some(r => r.items.some(it => it.st === "Отменена"));
    if ((cancelledInfo.length > 0 || hasHudCancelled) && prevSt.roundNum === curSt.roundNum) {
      pairs.cancelled = {
        map: "ancient", seed: 120, round: curSt.roundNum,
        beforeTick: prevSt.tick, afterTick: curSt.tick,
        beforeSite: prevSt.hudCoreSummary && prevSt.hudCoreSummary.site,
        afterSite: curSt.hudCoreSummary && curSt.hudCoreSummary.site,
        cancelledCount: cancelledInfo.length,
        cancelledSample: cancelledInfo.slice(0, 3),
        beforeFile: saveBufShot("pair_ancient120_r11_cancelled_BEFORE.png", prevBuf),
        afterFile: saveBufShot("pair_ancient120_r11_cancelled_AFTER.png", curBuf)
      };
      break;
    }
    prevSt = curSt;
    prevBuf = curBuf;
  }

  await page.close();
  return { obs, pairs };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const serverHttp404Log = [];
  const server = await startStaticServer(serverHttp404Log);
  const browser = await chromium.launch({ headless: true });
  try {
    const mirageLive = await runLiveWorkerScenario(browser, "mirage");
    const ancientLive = await runLiveWorkerScenario(browser, "ancient");
    const miragePaired = await runMiragePairedEpisodes(browser);
    const ancientPaired = await runAncientPairedEpisodes(browser);

    const allHttpFailures = [
      ...mirageLive.httpFailures,
      ...ancientLive.httpFailures,
      ...miragePaired.obs.httpFailures,
      ...ancientPaired.obs.httpFailures
    ];
    const allPageErrors = [
      ...mirageLive.pageErrors,
      ...ancientLive.pageErrors,
      ...miragePaired.obs.pageErrors,
      ...ancientPaired.obs.pageErrors
    ];
    const allConsoleErrors = [
      ...mirageLive.consoleErrors,
      ...ancientLive.consoleErrors,
      ...miragePaired.obs.consoleErrors,
      ...ancientPaired.obs.consoleErrors
    ];
    const realAssetHttp4xx = allHttpFailures.filter(x => !x.isApiMarks);
    const apiMarks404 = allHttpFailures.filter(x => x.isApiMarks);

    const report = {
      timestamp: new Date().toISOString(),
      toolVersion: "7.5.1",
      port: PORT,
      diagnostics: {
        pageErrorCount: allPageErrors.length,
        pageErrors: allPageErrors,
        consoleErrorCount: allConsoleErrors.length,
        consoleErrors: allConsoleErrors,
        httpFailureCount: allHttpFailures.length,
        realAssetHttp4xxCount: realAssetHttp4xx.length,
        realAssetHttp4xx,
        apiMarks404Count: apiMarks404.length,
        apiMarks404Sample: apiMarks404.slice(0, 6),
        serverHttp404LogCount: serverHttp404Log.length,
        serverHttp404Urls: Array.from(new Set(serverHttp404Log.map(x => `${x.status}:${x.url}`)))
      },
      liveWorker: { mirage: mirageLive, ancient: ancientLive },
      pairedEpisodes: {
        mirage: miragePaired.pairs,
        ancient: ancientPaired.pairs
      }
    };

    fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), "utf8");
    console.log("WROTE:", path.relative(ROOT, OUT_JSON));
    console.log("SUMMARY:", JSON.stringify({
      pageErrorCount: report.diagnostics.pageErrorCount,
      realAssetHttp4xxCount: report.diagnostics.realAssetHttp4xxCount,
      apiMarks404Count: report.diagnostics.apiMarks404Count,
      consoleErrorCount: report.diagnostics.consoleErrorCount,
      serverHttp404Urls: report.diagnostics.serverHttp404Urls,
      mirageLive: {
        timer: mirageLive.sawComboTimer, countdown: mirageLive.sawTimerCountdown,
        active: mirageLive.sawActiveThrows, effect: mirageLive.sawEffectOrDone, freezeR2: mirageLive.sawFreezeR2
      },
      ancientLive: {
        timer: ancientLive.sawComboTimer, countdown: ancientLive.sawTimerCountdown,
        active: ancientLive.sawActiveThrows, effect: ancientLive.sawEffectOrDone, freezeR2: ancientLive.sawFreezeR2
      },
      pairedKeys: {
        mirage: Object.keys(miragePaired.pairs),
        ancient: Object.keys(ancientPaired.pairs)
      },
      tooltipNoClip: miragePaired.pairs.tooltip_cdet ? miragePaired.pairs.tooltip_cdet.expandedNoClip : null,
      mirageBadge: miragePaired.pairs.reduced_badge_mirage ? miragePaired.pairs.reduced_badge_mirage.badgeText : null,
      ancientBadge: ancientPaired.pairs.reduced_badge_ancient ? ancientPaired.pairs.reduced_badge_ancient.badgeText : null
    }, null, 2));
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
