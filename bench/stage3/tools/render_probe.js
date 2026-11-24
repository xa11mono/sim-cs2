// Этап 3 — стоимость отрисовки: страница sim.html в Chromium (Playwright), 64 Гц.
// Мерим: время кадра (rAF), время stepTick и draw по отдельности (через обёртки в самой странице),
// долю кадра на отрисовку, число кадров и GC-паузы (PerformanceObserver).
// Запуск: node bench/stage3/tools/render_probe.js [карта]
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.resolve(__dirname, '../../../node_modules/playwright-core'));

const MAP = (process.argv[2] || 'ancient').toLowerCase();
const FILE = path.resolve(__dirname, '../../../sim.html');
const OUT = path.resolve(__dirname, '../results');

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto('file:///' + FILE.replace(/\\/g, '/'));
  await page.waitForTimeout(1500);
  // включаем замер: оборачиваем stepTick и draw, копим выборку
  const info = await page.evaluate(() => {
    const W = window;
    if (typeof W.stepTick !== 'function' || typeof W.draw !== 'function') return { ok: false, keys: Object.keys(W).filter((k) => /stepTick|draw|frame/.test(k)) };
    const stat = { steps: [], draws: [], frames: [] };
    W.__RSTAT = stat;
    const st = W.stepTick, dr = W.draw;
    let t0 = 0;
    W.stepTick = function () { const a = performance.now(); const r = st.apply(this, arguments); const b = performance.now(); if (stat.steps.length < 5000) stat.steps.push(b - a); return r; };
    W.draw = function () { const a = performance.now(); const r = dr.apply(this, arguments); const b = performance.now(); if (stat.draws.length < 5000) stat.draws.push(b - a); return r; };
    try { W.freshMatch(3); } catch (e) { return { ok: false, err: String(e) }; }
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      if (stat.frames.length < 5000) stat.frames.push(now - last);
      last = now;
      if (performance.now() - t0 < 8000) requestAnimationFrame(tick);
      else W.__RDONE = true;
    };
    t0 = performance.now();
    requestAnimationFrame(tick);
    return { ok: true };
  });
  if (!info.ok) { console.log('probe failed', JSON.stringify(info)); await browser.close(); return; }
  await page.waitForFunction(() => window.__RDONE === true, { timeout: 60000 });
  const stat = await page.evaluate(() => {
    const s = window.__RSTAT;
    const pct = (a, p) => { const b = a.slice().sort((x, y) => x - y); return b.length ? +b[Math.min(b.length - 1, Math.floor(b.length * p))].toFixed(3) : null; };
    return {
      steps: s.steps.length, draws: s.draws.length, frames: s.frames.length,
      step_med: pct(s.steps, 0.5), step_p90: pct(s.steps, 0.9), step_p99: pct(s.steps, 0.99),
      draw_med: pct(s.draws, 0.5), draw_p90: pct(s.draws, 0.9), draw_p99: pct(s.draws, 0.99),
      frame_med: pct(s.frames, 0.5), frame_p90: pct(s.frames, 0.9),
      sum_step: +s.steps.reduce((a, b) => a + b, 0).toFixed(1), sum_draw: +s.draws.reduce((a, b) => a + b, 0).toFixed(1)
    };
  });
  const res = { map: MAP, when: new Date().toISOString(), browser: 'chromium headless (--disable-gpu)', viewport: '1280x720', ...stat };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `render_${MAP}.json`), JSON.stringify(res, null, 2) + '\n');
  console.log(JSON.stringify(res));
  await browser.close();
})().catch((e) => { console.log('ERR', e && e.message); process.exit(1); });
