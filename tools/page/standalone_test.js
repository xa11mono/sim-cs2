// Published HTML, unmodified: real file:// and a local HTTP server, no external
// resources, default Worker, 2D / WebGL and the public Scenario Lab controls.
'use strict';
const assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const http = require('node:http'), {pathToFileURL} = require('node:url'), {chromium} = require('playwright');
(async () => {
  const directory = path.resolve(process.argv[2]), rows = [];
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://localhost').pathname.slice(1);
    if (!['mirage-radar.html', 'ancient-radar.html'].includes(name)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'}); fs.createReadStream(path.join(directory, name)).pipe(res);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch({args: ['--enable-unsafe-swiftshader']});
  try {
    for (const protocol of ['file', 'http']) for (const map of ['mirage', 'ancient']) {
      const page = await browser.newPage({viewport: {width: 1600, height: 1000}}), errors = [], external = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.route(/^https?:/, route => {
        if (route.request().url().startsWith(base + '/')) return route.continue();
        external.push(route.request().url()); return route.abort();
      });
      await page.addInitScript(() => {
        window.__workerEvents = []; window.__workerErrors = [];
        window.__audioContexts = [];
        if (window.AudioContext) {
          const NativeAudio = window.AudioContext;
          window.AudioContext = class extends NativeAudio { constructor(...args) { super(...args); window.__audioContexts.push(this); } };
        }
        const NativeWorker = window.Worker;
        window.Worker = class extends NativeWorker {
          constructor(...args) {
            super(...args);
            this.addEventListener('message', e => window.__workerEvents.push({cmd: e.data && e.data.cmd, type: e.data && e.data.type, tick: e.data && e.data.tick}));
            this.addEventListener('error', e => window.__workerErrors.push(e.message));
          }
        };
      });
      const url = protocol === 'http' ? base + '/' + map + '-radar.html' : pathToFileURL(path.join(directory, map + '-radar.html')).href;
      await page.goto(url); await page.waitForSelector('#btnLab', {timeout: 120000});
      if (await page.locator('#btnWarmSkip').isVisible()) await page.click('#btnWarmSkip');
      await page.waitForFunction(() => window.__workerEvents.length > 0, null, {timeout: 120000});
      assert.equal(await page.evaluate(() => typeof window.__ev), 'undefined', 'published page has no test evaluator');
      await page.click('#btn3d'); await page.waitForSelector('#cv3:visible');
      assert.ok(!/недоступен/.test(await page.locator('#btn3d').getAttribute('title')), '3D available');
      await page.click('#btn3d'); await page.waitForSelector('#cv:visible');
      await page.click('#btnSnd');
      await page.waitForFunction(() => window.__audioContexts.some(c => c.state === 'running'), null, {timeout: 30000});
      await page.click('#btnLab');
      await page.waitForSelector('#labMenu.on');
      const tabs = await page.locator('#labMenu .tabs .tab').allTextContents();
      assert.deepEqual(tabs.slice(0, 2), ['Тактика', 'Механики']); assert.ok(tabs[2].startsWith('Ошибки'));
      assert.ok(await page.locator('.labCard img').count(), 'scenario schemes present');
      await page.click('.tabs [data-cat^="mech:"]'); assert.ok(await page.locator('.labCard').count());
      await page.click('.tabs [data-cat="err:wait"]'); assert.ok(await page.locator('[data-cat="err:all"]').count());
      assert.deepEqual(errors, []); assert.deepEqual(await page.evaluate(() => window.__workerErrors), []); assert.deepEqual(external, []);
      rows.push({map, protocol, workerMessages: await page.evaluate(() => window.__workerEvents.length), audio: 'running', version: await page.locator('#simVersion').textContent(), ok: true});
      await page.close();
    }
    console.log(JSON.stringify(rows, null, 2));
  } finally { await browser.close(); await new Promise(resolve => server.close(resolve)); }
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
