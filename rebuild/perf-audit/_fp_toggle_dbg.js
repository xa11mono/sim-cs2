// _fp_toggle_dbg.js — последовательность цепочки с обёртками: клик 3D → почему off?
'use strict';
const fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = 'C:/Projects/sim-cs2-v647a';
const src = fs.readFileSync(ROOT + '/rebuild/perf-audit/_pf.js', 'utf8');
const m = /const setup = \(ng\) => `([\s\S]*?)`;\n/.exec(src);
const setupTpl = m[1];
(async () => {
  const br = await chromium.launch({ channel: 'msedge' });
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  const cons = []; pg.on('console', x => cons.push(x.text().slice(0, 140))); pg.on('pageerror', e => cons.push('PAGEERR ' + String(e).slice(0, 140)));
  await pg.goto('http://127.0.0.1:8791/.tmp/audit/page-mirage.html'); await pg.waitForTimeout(2500);
  const ng = JSON.parse(fs.readFileSync(ROOT + '/data/maps/mirage/nadeguess.json', 'utf8'));
  const setupBody = setupTpl.replace(/\$\{ng \? `[\s\S]*?` : ''\}/, `var NG=${JSON.stringify(ng)}; MAP.nadeguess=NG; for(var k in NG.g){ nadeGuessStore(k,NG.g[k]); }`);
  console.log('setup:', await pg.evaluate(s => __ev(s), setupBody));
  console.log('click:', await pg.evaluate(s => __ev(s), `(function(){ var b=document.getElementById('btn3d'); try{ b.click(); }catch(e){ return 'click threw: '+e.message; } return 'после клика on='+D3.on+' failed='+(D3.failed||'-')+' gl='+!!D3.gl; })()`));
  for (const w of [2000, 5000, 10000]) {
    await pg.waitForTimeout(w);
    console.log('+' + w + 'мс:', await pg.evaluate(() => __ev(`JSON.stringify({on:D3.on,gl:!!D3.gl,failed:D3.failed||null,vs:D3.visualState,fs:D3.finishState,dc:D3.stats.drawCalls})`)));
  }
  console.log('live:', await pg.evaluate(s => __ev(s), 'freshMatch(3); paused=false;'));
  await pg.waitForTimeout(8000);
  console.log('после старта матча:', await pg.evaluate(() => __ev(`JSON.stringify({on:D3.on,gl:!!D3.gl,failed:D3.failed||null,vs:D3.visualState,dc:D3.stats.drawCalls})`)));
  console.log('консоль:', cons.slice(0, 15).join(' | '));
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
