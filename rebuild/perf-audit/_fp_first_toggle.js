// _fp_first_toggle.js — воспроизведение: первый клик «3D», ожидание, состояние; второй клик.
'use strict';
const { chromium } = require('playwright');
(async () => {
  const br = await chromium.launch({ channel: 'msedge' });
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  const cons = [];
  pg.on('console', m => cons.push(m.text().slice(0, 160)));
  pg.on('pageerror', e => cons.push('PAGEERR ' + String(e).slice(0, 160)));
  await pg.goto('http://127.0.0.1:8791/.tmp/audit/page-mirage.html');
  await pg.waitForTimeout(1500);
  await pg.evaluate(() => { document.getElementById('btn3d').click(); });
  for (const w of [3000, 10000, 25000, 45000]) {
    await pg.waitForTimeout(w - (w === 3000 ? 0 : w === 10000 ? 3000 : w === 25000 ? 13000 : 20000));
    console.log('после ' + (w / 1000) + 'с:', await pg.evaluate(() => __ev(`JSON.stringify({vs:D3.visualState,fs:D3.finishState,vis:!!D3.visual,fin:!!D3.finish,ch:D3.visual?D3.visual.chunks.length:-1,dc:D3.stats.drawCalls,tr:D3.stats.trisDrawn,dirty:D3.dirty,loadMs:D3.stats.loadMs})`)));
  }
  await pg.screenshot({ path: 'C:/Projects/sim-cs2-v647a/rebuild/perf-audit/toggle1_45s.png' });
  await pg.evaluate(() => { document.getElementById('btn3d').click(); document.getElementById('btn3d').click(); });
  await pg.waitForTimeout(4000);
  console.log('после пере-клика:', await pg.evaluate(() => __ev(`JSON.stringify({vs:D3.visualState,vis:!!D3.visual,dc:D3.stats.drawCalls,tr:D3.stats.trisDrawn,chVis:D3.stats.chunksVisible,on:D3.on})`)));
  await pg.screenshot({ path: 'C:/Projects/sim-cs2-v647a/rebuild/perf-audit/toggle2.png' });
  console.log('консоль:', cons.slice(0, 12).join(' | '));
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
