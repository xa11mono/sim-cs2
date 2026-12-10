"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");

function mimeType(fp) {
  if (fp.endsWith(".html")) return "text/html; charset=utf-8";
  if (fp.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (fp.endsWith(".json")) return "application/json; charset=utf-8";
  if (fp.endsWith(".bin")) return "application/octet-stream";
  if (fp.endsWith(".png")) return "image/png";
  if (fp.endsWith(".svg")) return "image/svg+xml";
  return "application/octet-stream";
}

function startStaticServer() {
  const srv = http.createServer((req, res) => {
    const cleanUrl = (req.url || "/").split("?")[0];
    if (cleanUrl === "/favicon.ico") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (cleanUrl === "/_api/marks") {
      const body = JSON.stringify({ ok: true, dir: "", mode: "meta", marks: [] });
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(body) });
      res.end(body);
      return;
    }
    const rel = decodeURIComponent(cleanUrl).replace(/^\/+/, "");
    const abs = path.resolve(ROOT, rel);
    if (!abs.startsWith(ROOT) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    const st = fs.statSync(abs);
    res.writeHead(200, {
      "Content-Type": mimeType(abs),
      "Content-Length": st.size,
      "Cache-Control": "no-store",
    });
    fs.createReadStream(abs).pipe(res);
  });
  return new Promise((resolve, reject) => {
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      resolve({ srv, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function checkHudOverlaps(page, ids) {
  return page.evaluate((checkIds) => {
    const rects = {};
    for (const id of checkIds) {
      const el = document.getElementById(id);
      if (!el) continue;
      const cs = getComputedStyle(el);
      if (el.hidden || cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        rects[id] = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
      }
    }
    const overlaps = [];
    const keys = Object.keys(rects);
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const a = rects[keys[i]], b = rects[keys[j]];
        if (a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t) {
          overlaps.push([keys[i], keys[j], a, b]);
        }
      }
    }
    return { rects, overlaps };
  }, ids);
}

test("D6 visual, observer director, PiP, FPS caps, and Mirage/Ancient 3D/HUD audit", { timeout: 120000 }, async (t) => {
  const { srv, baseUrl } = await startStaticServer();
  const browser = await chromium.launch({ headless: true });
  try {
    await t.test("64 Hz determinism across FPS caps/OBS/PiP + PERF_CFG persistence + WK_VIEW + OBS_DIR/PIP", async () => {
      const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
      const page = await ctx.newPage();
      const pageErrors = [];
      page.on("pageerror", (e) => pageErrors.push(String(e)));

      await page.goto(`${baseUrl}/dist/sim-mirage.html`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 30000 });

      // 1. Проверка инвариантности 64 Hz и планировщика perfShouldRender/perfCapHz
      const inv = await page.evaluate(() => window.__ev(`(function(){
        function snapRun(cap, obsOn, pipOn) {
          clockPause(true); paused = true;
          PERF_CFG.fpsCap = cap;
          PERF_CFG.pip = pipOn;
          OBS.on = obsOn;
          freshMatch(77);
          while (roundState === "freeze") stepTick();
          for (var i = 0; i < 320; i++) stepTick();
          return JSON.stringify({
            t: tick,
            rs: roundState,
            b: bots.map(function(p){ return [p.id, Math.round(p.x*100), Math.round(p.y*100), Math.round(p.z*100), p.hp, p.alive, p.money]; })
          });
        }
        var sA = snapRun("30", true, true);
        var sB = snapRun("200", false, false);
        var sC = snapRun("auto", true, false);

        PERF_CFG.fpsCap = "custom"; PERF_CFG.customFps = 500;
        var capClamped = perfCapHz();
        PERF_CFG.fpsCap = "60"; PERF_ST.lastRender = 1000;
        var skipEarly = perfShouldRender(1008);
        var drawOnTime = perfShouldRender(1017);
        var drawWakeup = perfShouldRender(1300);

        var wkIds = ["selFpsCap","inpFpsCustom","selQual","selDprCap","chkPerfHud","chkPip","selPipSrc","pipSel","pipClose","btnPerfReset","btnBlastPerf"];
        var wkAll = wkIds.every(function(id){ return WK_VIEW.test(id); });

        return { eqAB: sA === sB, eqAC: sA === sC, capClamped: capClamped, skipEarly: skipEarly, drawOnTime: drawOnTime, drawWakeup: drawWakeup, wkAll: wkAll };
      })()`));

      assert.equal(inv.eqAB, true, "64 Hz симуляция должна быть идентичной при 30 vs 200 FPS и переключении OBS/PiP");
      assert.equal(inv.eqAC, true, "64 Hz симуляция должна быть идентичной при auto FPS");
      assert.equal(inv.capClamped, 360, "custom FPS должен ограничиваться 360 Гц");
      assert.equal(inv.skipEarly, false, "perfShouldRender должен пропускать кадр раньше 1/60s");
      assert.equal(inv.drawOnTime, true, "perfShouldRender должен разрешать кадр по истечении интервала");
      assert.equal(inv.drawWakeup, true, "perfShouldRender должен рисовать сразу при возврате из фона (el > 250ms)");
      assert.equal(inv.wkAll, true, "Все D6-контролы должны входить в WK_VIEW");

      // 2. Персистентность localStorage["sim-perf-v1"], fallback битого JSON и сброс
      await page.click("#ddPerf > summary");
      await page.selectOption("#selFpsCap", "120");
      await page.selectOption("#selQual", "high");
      await page.selectOption("#selDprCap", "1.5");
      await page.check("#chkPerfHud");
      await page.check("#chkPip");
      await page.selectOption("#selPipSrc", "player_cam");

      await page.reload({ waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 30000 });

      const restored = await page.evaluate(() => window.__ev(`({
        cfg: PERF_CFG,
        selFps: document.getElementById("selFpsCap").value,
        selQual: document.getElementById("selQual").value,
        selDpr: document.getElementById("selDprCap").value,
        hudVisible: !document.getElementById("perfHud").hidden,
        pipVisible: !document.getElementById("pipBox").hidden,
        pipSrc: document.getElementById("pipSel").value
      })`));
      assert.equal(restored.cfg.fpsCap, "120");
      assert.equal(restored.cfg.qual, "high");
      assert.equal(restored.cfg.dprCap, "1.5");
      assert.equal(restored.hudVisible, true);
      assert.equal(restored.pipVisible, true);
      assert.equal(restored.pipSrc, "player_cam");

      const fallbackRes = await page.evaluate(() => window.__ev(`(function(){
        localStorage.setItem(PERF_KEY, "{broken-json");
        perfCfgLoad();
        return PERF_CFG.fpsCap === PERF_DEF.fpsCap && PERF_CFG.qual === PERF_DEF.qual;
      })()`));
      assert.equal(fallbackRes, true, "Битый JSON не должен ронять perfCfgLoad");

      await page.evaluate(() => {
        document.getElementById("ddPerf").open = true;
      });
      await page.click("#btnPerfReset");
      const afterReset = await page.evaluate(() => window.__ev(`({ cfg: PERF_CFG, def: PERF_DEF })`));
      assert.deepEqual(afterReset.cfg, afterReset.def);

      // 3. Проверка телеметрии режиссёра OBS_DIR, anti-midShot и PIP (.pip-dim в FP дуэли)
      const dirAndPip = await page.evaluate(() => window.__ev(`(function(){
        clockPause(true); paused = true;
        freshMatch(15);
        while (roundState === "freeze") stepTick();
        for (var i = 0; i < 400; i++) stepTick();
        OBS.on = true; OBS.lock = null;
        var b0 = bots.find(function(b){ return b.alive; });
        var b1 = bots.find(function(b){ return b.alive && b !== b0; });
        OBS.id = b0.id;
        b0.lastShotTick = tick - 2;   // активный выстрел (< 24 тиков) — midShot guard не даёт резать на мелкий триггер
        obsFrame(performance.now() + 3000);
        var hasTelemetry = typeof OBS_DIR.mode === "string" && typeof OBS_DIR.reason === "string" && Array.isArray(OBS_DIR.candidates);

        // Проверка PIP режимов и .pip-dim при FP дуэли
        PERF_CFG.pip = true;
        PERF_CFG.pipSrc = "arena_cam";
        perfApplyUi();
        if (typeof D3 !== "undefined") { D3.on = true; D3.mode = "fp"; D3.cam = "fp"; D3.fpLock = b0.id; }
        OBS.id = b0.id; b0._shotAtT = tick - 2; b0.lastShotTick = tick - 4;
        PIP.lastDraw = 0;
        pipRender(performance.now() + 200);
        var box = document.getElementById("pipBox");
        var footArena = document.getElementById("pipFoot").textContent;
        var dimmed = box.classList.contains("pip-dim");

        PERF_CFG.pipSrc = "tactical";
        PIP.lastDraw = 0;
        pipRender(performance.now() + 400);
        var footTact = document.getElementById("pipFoot").textContent;
        if (typeof D3 !== "undefined") { D3.on = false; D3.mode = "auto"; D3.cam = "auto"; }
        return { hasTelemetry: hasTelemetry, mode: OBS_DIR.mode, reason: OBS_DIR.reason, footArena: footArena, footTact: footTact, dimmed: dimmed };
      })()`));

      assert.equal(dirAndPip.hasTelemetry, true);
      assert.ok(dirAndPip.reason.length > 0);
      assert.ok(dirAndPip.footArena.length > 0);
      assert.ok(dirAndPip.footTact.length > 0);
      assert.equal(dirAndPip.dimmed, true, "PiP должен приглушаться (.pip-dim) во время активной FP-дуэли");
      assert.equal(pageErrors.length, 0, `Ошибки страницы: ${pageErrors.join("; ")}`);
      await ctx.close();
    });

    for (const mapName of ["mirage", "ancient"]) {
      await t.test(`Live 2D/BLAST/3D/FP visual, overlap & asset check: ${mapName}`, async () => {
        const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 } });
        const page = await ctx.newPage();
        const pageErrors = [];
        const httpErrors = [];
        page.on("pageerror", (e) => pageErrors.push(String(e)));
        page.on("response", (res) => {
          if (res.status() >= 400) httpErrors.push(`${res.status()} ${res.url()}`);
        });

        await page.goto(`${baseUrl}/dist/sim-${mapName}.html`, { waitUntil: "domcontentloaded" });
        await page.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 30000 });
        await page.waitForTimeout(400);

        // Включаем PerfHUD и PiP, проверяем Standard HUD на отсутствие пересечений
        await page.evaluate(() => window.__ev(`(function(){
          PERF_CFG.perfHud = true;
          PERF_CFG.pip = true;
          PERF_CFG.pipSrc = "arena_cam";
          perfApplyUi();
          obsFrame(performance.now() + 500);
          perfUpdateHud(performance.now() + 500);
          PIP.lastDraw = 0;
          pipRender(performance.now() + 500);
        })()`));
        const stdCheck = await checkHudOverlaps(page, ["perfHud", "pipBox", "scoreboard", "plT", "plCT", "voice", "miniMap"]);
        assert.equal(stdCheck.overlaps.length, 0, `${mapName} Standard HUD перекрытия: ${JSON.stringify(stdCheck.overlaps)}`);

        // Переключаемся в BLAST HUD и проверяем отсутствие пересечений
        await page.click("#btnModeBlast");
        await page.waitForTimeout(300);
        const isBlast = await page.evaluate(() => document.documentElement.dataset.hud === "blast");
        assert.equal(isBlast, true);
        const blastCheck = await checkHudOverlaps(page, ["perfHud", "pipBox", "scoreboard", "plT", "plCT", "killfeed", "miniMap", "blastAdL", "blastAdR", "hudBrand"]);
        assert.equal(blastCheck.overlaps.length, 0, `${mapName} BLAST HUD перекрытия: ${JSON.stringify(blastCheck.overlaps)}`);

        // Возврат в Standard HUD (клавиша B, т.к. #topbar скрыт в BLAST), resize 1280x720 -> 1600x900
        await page.keyboard.press("b");
        await page.waitForFunction(() => !document.documentElement.dataset.hud || document.documentElement.dataset.hud !== "blast");
        await page.setViewportSize({ width: 1280, height: 720 });
        await page.waitForTimeout(200);
        await page.setViewportSize({ width: 1600, height: 900 });
        await page.waitForTimeout(200);

        // Переход в 3D и ожидание реальной бинарной геометрии
        await page.click("#btn3d");
        await page.waitForFunction(
          () => window.__ev && window.__ev("D3.visualState === 'ready' && D3.finishState === 'ready'"),
          null,
          { timeout: 25000 }
        );
        await page.waitForTimeout(400);
        const d3Ready = await page.evaluate(() => window.__ev("({ state: D3.visualState, fin: D3.finishState, chunks: D3.stats.chunksTotal, drawCalls: D3.stats.drawCalls })"));
        assert.equal(d3Ready.state, "ready");
        assert.equal(d3Ready.fin, "ready");
        assert.ok(d3Ready.chunks > 0, "Должны загрузиться чанки world_visual.bin");
        assert.ok(d3Ready.drawCalls > 0, "Должен идти реальный 3D рендер (drawCalls > 0)");

        // Режим от первого лица (FP)
        await page.click("#v3Fp");
        await page.waitForTimeout(300);
        const fpState = await page.evaluate(() => window.__ev("({ cam: D3.cam, noTags: D3.noTags, drawCalls: D3.stats.drawCalls })"));
        assert.equal(fpState.cam, "fp");
        assert.equal(fpState.noTags, true);
        assert.ok(fpState.drawCalls > 0);

        // Переключение 3D -> 2D -> 3D + freshMatch
        await page.click("#btn3d");
        await page.waitForTimeout(200);
        await page.click("#btn3d");
        await page.waitForTimeout(300);
        await page.evaluate(() => window.__ev("freshMatch(9)"));
        await page.waitForTimeout(200);
        const afterReload3d = await page.evaluate(() => window.__ev("({ on: D3.on, state: D3.visualState, matchNum: matchNum })"));
        assert.equal(afterReload3d.on, true);
        assert.equal(afterReload3d.state, "ready");
        assert.equal(afterReload3d.matchNum, 9);

        assert.deepEqual(httpErrors, [], `${mapName} HTTP errors: ${httpErrors.join(", ")}`);
        assert.deepEqual(pageErrors, [], `${mapName} Page errors: ${pageErrors.join("; ")}`);
        await ctx.close();
      });
    }

    await t.test("Hotfix regression checks: warmup/spawn Z, LAB persistence, execute guard, nades_ai & mkpub assets", async () => {
      const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/dist/sim-mirage.html?worker=0`, { waitUntil: "domcontentloaded" });
      await page.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 30000 });

      const simChecks = await page.evaluate(() => window.__ev(`(function(){
        freshMatch(1);
        var fmMaxDz = Math.max.apply(null, bots.map(function(b){ return Math.abs(b.z - d3FloorBelow(b.x, b.y, b.z + 2)); }));
        warmStart(1, Math.random);
        var wmInitMaxDz = Math.max.apply(null, bots.map(function(b){ return Math.abs(b.z - d3FloorBelow(b.x, b.y, b.z + 2)); }));
        var wmAnyZero = bots.some(function(b){ return b.z === 0; });

        // LAB preservation across freshMatch + execute guard during freeze
        labSet({ tTac: "splitB_bapartment", ctSetup: null, strict: true });
        freshMatch(196019);
        var labAfter = LAB ? LAB.tTac : null;
        var pickedTac = teamTac && teamTac.T && teamTac.T.tac ? teamTac.T.tac.id : null;
        var oldPhase = teamTac.T.phase;
        teamTac.T.phase = "execute";
        var execDuringFreeze = labStartReached("execute");
        teamTac.T.phase = oldPhase;

        // Overlap trimming in labChapters
        var fakeR = {
          t0: 0, tick: 3200,
          ev: [
            { t: 960, k: "live" },
            { t: 1920, k: "phase", a: "execute" },
            { t: 2400, k: "bomb", a: "planting" },
            { t: 2600, k: "bomb", a: "planted" },
            { t: 3100, k: "roundEnd", a: "T", x: "elim" }
          ],
          start: { tick: 960, tactic: "splitB_bapartment", loadout: {} },
          path: {}, tk: {}, end: { tick: 3200 }
        };
        var chRes = labChapters(fakeR, { tactic: { id: "splitB_bapartment", style: "split", site: "B", setupEnd: 30 }, groups: [] });
        var chs = chRes.chapters.filter(function(c){ return c.from != null; });
        var overlaps = 0;
        for (var i = 1; i < chs.length; i++) if (chs[i - 1].to > chs[i].from) overlaps++;

        labSet(null);
        return { fmMaxDz, wmInitMaxDz, wmAnyZero, labAfter, pickedTac, execDuringFreeze, overlaps };
      })()`));

      assert.ok(simChecks.fmMaxDz < 10, `freshMatch spawn Z dz=${simChecks.fmMaxDz}`);
      assert.ok(simChecks.wmInitMaxDz < 12, `warmStart spawn Z dz=${simChecks.wmInitMaxDz}`);
      assert.equal(simChecks.wmAnyZero, false, "warmStart не должен оставлять b.z === 0");
      assert.equal(simChecks.labAfter, "splitB_bapartment", "LAB должен сохраняться после freshMatch");
      assert.equal(simChecks.pickedTac, "splitB_bapartment", "chooseTactic должен выбрать закреплённую тактику LAB");
      assert.equal(simChecks.execDuringFreeze, false, "labStartReached('execute') не должен срабатывать во фризтайме");
      assert.equal(simChecks.overlaps, 0, "labChapters не должен давать перекрывающиеся [from, to]");
      await ctx.close();

      // Проверка mkpub артефактов (актуальная версия 652/654 + SND_DATA + pickup_weapon/pickup_grenade) и serve.py fallback
      const serveSrc = fs.readFileSync(path.join(ROOT, "tools", "marks", "serve.py"), "utf8");
      assert.match(serveSrc, /_serve_nades_ai/, "serve.py должен обслуживать /data/nades_ai/");
      for (const pubName of ["mirage-radar.html", "ancient-radar.html"]) {
        const pubPath = path.join(ROOT, pubName);
        if (fs.existsSync(pubPath)) {
          const s = fs.readFileSync(pubPath, "utf8");
          assert.match(s, /версия (?:652|654),\s*\d{2}\.\d{2}/, `${pubName} должен содержать актуальную версию`);
          assert.ok(s.includes("SND_DATA") && s.includes("pickup_weapon_1") && s.includes("pickup_grenade"), `${pubName} должен содержать вшитый SND_DATA`);
        }
      }
    });
  } finally {
    await browser.close();
    await new Promise((resolve) => srv.close(resolve));
  }
});
