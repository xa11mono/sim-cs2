#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const SHOTS_DIR = path.join(ROOT, "rebuild", "v654-audit", "match100", "shots");
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const TARGET_TICKS = [2005, 4024, 8357, 15354, 28184, 29168];

(async () => {
  const browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader"]
  });
  const context = await browser.newContext({ viewport: { width: 1500, height: 960 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));

  await page.route(/^https?:/, (route) => {
    const url = route.request().url();
    if (url.startsWith("http://127.0.0.1:8081") || url.startsWith("http://localhost:8081")) {
      return route.continue();
    }
    return route.abort();
  });

  await page.goto("http://127.0.0.1:8081/dist/sim-mirage.html?worker=0", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof globalThis.__ev === "function", { timeout: 15000 });
  await page.waitForTimeout(800);

  // Stop background RAF simulation loop & init deterministic Match 100
  await page.evaluate(() => {
    globalThis.__ev(`
      paused = true;
      SIM_SHOW = true;
      freshMatch(100);
      LOOKDBG.on = true;
      DLOG.dec.on = false;
    `);
    const chk = document.getElementById("chkLookDbg");
    if (chk) {
      chk.checked = true;
      chk.dispatchEvent(new Event("change"));
    }
  });

  const webglInfo = await page.evaluate(() => {
    try {
      const c = document.createElement("canvas");
      const gl = c.getContext("webgl2") || c.getContext("webgl");
      if (!gl) return { ok: false, reason: "no-webgl" };
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        ok: true,
        vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      };
    } catch (e) {
      return { ok: false, reason: String(e) };
    }
  });
  console.log("WebGL info:", webglInfo);

  const meta = [];
  let curTick = 0;

  async function advanceTo(target) {
    while (curTick < target) {
      const chunk = Math.min(1000, target - curTick);
      await page.evaluate((n) => {
        globalThis.__ev(`for(var _i=0;_i<${n};_i++) stepTick();`);
      }, chunk);
      curTick += chunk;
    }
  }

  for (const t of TARGET_TICKS) {
    await advanceTo(t);

    // Ensure 2D mode first
    await page.evaluate(() => {
      globalThis.__ev(`if(typeof D3!=="undefined"&&D3.on&&typeof d3Toggle==="function") d3Toggle(false); if(typeof draw==="function") draw();`);
    });
    await page.waitForTimeout(250);

    // On 8357 hide lookDbg to show clean #econ -> Раскидка tab; otherwise keep lookDbg
    if (t === 8357) {
      await page.evaluate(() => {
        const chk = document.getElementById("chkLookDbg");
        if (chk && chk.checked) { chk.checked = false; chk.dispatchEvent(new Event("change")); }
        const el = document.getElementById("econ");
        if (el) {
          const tab = el.querySelector('[data-ec-tab="tac"]');
          if (tab) tab.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
        }
        globalThis.__ev(`if(typeof renderEcon==="function") renderEcon(); if(typeof draw==="function") draw();`);
      });
      await page.waitForTimeout(250);
    } else {
      await page.evaluate(() => {
        const chk = document.getElementById("chkLookDbg");
        if (chk && !chk.checked) { chk.checked = true; chk.dispatchEvent(new Event("change")); }
      });
    }

    // Select focus player explicitly so LookDebug + 3D highlight the exact episode bot
    const focusMap = { 2005: "T3", 4024: "T3", 8357: "T2", 15354: "T3", 28184: "T2", 29168: "T1" };
    const focusId = focusMap[t] || "T3";
    await page.evaluate((fid) => {
      globalThis.__ev(`
        if(typeof OBS!=="undefined"){ OBS.on=false; OBS.lock="${fid}"; }
        plSelected="${fid}";
        if(typeof playersUpdate==="function") playersUpdate();
        if(typeof lookDbgPanel==="function") lookDbgPanel(true);
        if(typeof draw==="function") draw();
      `);
    }, focusId);
    await page.waitForTimeout(250);

    const shot2d = path.join(SHOTS_DIR, `match100_t${t}_2d.png`);
    await page.screenshot({ path: shot2d });

    // Capture DOM & state summary at this tick
    const snap = await page.evaluate(() => {
      return globalThis.__ev(`(function(){
        var ecEl = document.getElementById("econ");
        return {
          tick: tick,
          roundNum: roundNum,
          tacName: teamTac && teamTac.T && teamTac.T.tac ? teamTac.T.tac.name : null,
          econText: ecEl ? ecEl.innerText.slice(0, 400) : null,
          bots: bots.filter(function(b){ return b.alive; }).map(function(b){
            return {
              id: b.id, nick: nick(b.id), pnum: pnum(b.id),
              x: +b.x.toFixed(1), y: +b.y.toFixed(1), z: b.z != null ? +b.z.toFixed(1) : null,
              facing: b.facing != null ? +(b.facing * 180 / Math.PI).toFixed(1) : null,
              visFacing: b._visFacing != null ? +(b._visFacing * 180 / Math.PI).toFixed(1) : null,
              underV: +(b._underV || 0).toFixed(2),
              overV: +(b._overV || 0).toFixed(2),
              ldFinal: b._ld && b._ld.final ? [+b._ld.final.x.toFixed(0), +b._ld.final.y.toFixed(0)] : null,
              ldPlanPick: b._ldPlan ? b._ldPlan.pick : null
            };
          })
        };
      })()`);
    });

    // Switch to genuine WebGL 3D for key visual/floor/look/climb ticks (2005, 4024, 15354, 28184, 29168)
    let shot3d = null;
    if ([2005, 4024, 15354, 28184, 29168].includes(t)) {
      await page.click("#btn3d");
      await page.evaluate((fid) => {
        globalThis.__ev(`
          if(typeof D3!=="undefined"){
            D3.cam="fp"; D3.fpLock="${fid}"; D3.dirty=true;
            if(typeof d3Frame==="function") d3Frame();
          }
        `);
      }, focusId);
      await page.waitForTimeout(800);
      await page.evaluate(() => {
        globalThis.__ev(`if(typeof d3Frame==="function"){ D3.dirty=true; d3Frame(); }`);
      });
      await page.waitForTimeout(300);
      shot3d = path.join(SHOTS_DIR, `match100_t${t}_3d_fp.png`);
      await page.screenshot({ path: shot3d });

      await page.evaluate(() => {
        globalThis.__ev(`if(typeof D3!=="undefined"){ D3.cam="view"; D3.dirty=true; if(typeof d3Frame==="function") d3Frame(); }`);
      });
      await page.waitForTimeout(300);
      const shot3dView = path.join(SHOTS_DIR, `match100_t${t}_3d_view.png`);
      await page.screenshot({ path: shot3dView });
      await page.click("#btn3d");
      await page.waitForTimeout(150);
    }

    meta.push({ tick: t, focusId, shot2d: path.basename(shot2d), shot3d: shot3d ? path.basename(shot3d) : null, snap });
  }

  // Restore 2D before closing
  fs.writeFileSync(path.join(SHOTS_DIR, "visual_meta.json"), JSON.stringify({ webglInfo, pageErrors, frames: meta }, null, 2));
  console.log("Captured shots:", meta.length, "pageErrors:", pageErrors.length);
  await browser.close();
})();
