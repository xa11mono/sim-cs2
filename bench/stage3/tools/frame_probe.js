// Этап 3 — стоимость кадра страницы: Chromium (Playwright) + CDP.
// Страница собрана одним модулем без глобальных имён, поэтому draw() снаружи не обернуть —
// мерим то, что видно снаружи: занятость главного потока (CDP TaskDuration), длинные задачи,
// каденцию кадров (rAF) и память JS-кучи за 20 с игры.
// Запуск: node bench/stage3/tools/frame_probe.js [карта]
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require(path.resolve(__dirname, '../../../node_modules/playwright-core'));

const MAP = (process.argv[2] || 'ancient').toLowerCase();
const FILE = path.resolve(__dirname, '../../../sim.html');
const OUT = path.resolve(__dirname, '../results');
const SECONDS = 20;

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--disable-gpu', '--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  await page.goto('file:///' + FILE.replace(/\\/g, '/'));
  await page.waitForTimeout(2000);

  await page.evaluate(() => {
    window.__FR = { gaps: [], long: [] };
    let last = performance.now();
    window.__RT = setInterval(() => {}, 1000);
    const tick = (t) => {
      const now = performance.now();
      window.__FR.gaps.push(now - last);
      last = now;
      if (window.__FR.gaps.length < 100000) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__FR.long.push(e.duration); })
        .observe({ entryTypes: ['longtask'] });
    } catch (e) {}
  });

  const m0 = await cdp.send('Performance.getMetrics');
  const t0 = Date.now();
  await page.waitForTimeout(SECONDS * 1000);
  const m1 = await cdp.send('Performance.getMetrics');
  const wall = (Date.now() - t0) / 1000;
  const get = (m, k) => { const x = m.metrics.find((q) => q.name === k); return x ? x.value : 0; };
  const task = get(m1, 'TaskDuration') - get(m0, 'TaskDuration');
  const script = get(m1, 'ScriptDuration') - get(m0, 'ScriptDuration');
  const heap0 = get(m0, 'JSHeapUsedSize'), heap1 = get(m1, 'JSHeapUsedSize');
  const layout = get(m1, 'LayoutDuration') - get(m0, 'LayoutDuration');
  const recalc = get(m1, 'RecalcStyleDuration') - get(m0, 'RecalcStyleDuration');
  const fr = await page.evaluate(() => {
    clearInterval(window.__RT);
    const g = window.__FR.gaps.slice().sort((a, b) => a - b);
    const pct = (p) => (g.length ? +g[Math.min(g.length - 1, Math.floor(g.length * p))].toFixed(1) : null);
    return { frames: g.length, gap_med: pct(0.5), gap_p90: pct(0.9), gap_p99: pct(0.99), long_tasks: window.__FR.long.length, long_med: window.__FR.long.length ? +window.__FR.long.slice().sort((a, b) => a - b)[Math.floor(window.__FR.long.length / 2)].toFixed(1) : 0 };
  });
  const res = {
    map: MAP, when: new Date().toISOString(), browser: 'chromium headless, --disable-gpu', viewport: '1280x720',
    seconds: wall,
    main_thread_busy_pct: +((task / wall) * 100).toFixed(1),
    script_pct: +((script / wall) * 100).toFixed(1),
    layout_pct: +((layout / wall) * 100).toFixed(1),
    style_pct: +((recalc / wall) * 100).toFixed(1),
    heap_start_mb: +(heap0 / 1048576).toFixed(1), heap_end_mb: +(heap1 / 1048576).toFixed(1),
    ...fr
  };
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `frame_${MAP}.json`), JSON.stringify(res, null, 2) + '\n');
  console.log(JSON.stringify(res));
  await browser.close();
})().catch((e) => { console.log('ERR', e && e.message); process.exit(1); });
