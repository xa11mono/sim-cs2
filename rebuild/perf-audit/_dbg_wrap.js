// отладка обёрток _pf.js: полный setup + диагностика
'use strict';
const fs = require('fs'), path = require('path'), url = require('url');
const { chromium } = require('playwright');
const ROOT = 'C:/Projects/sim-cs2-v647a';
const src = fs.readFileSync(ROOT + '/rebuild/perf-audit/_pf.js', 'utf8');
const m = /const setup = \(ng\) => `([\s\S]*?)`;\n/.exec(src);
let body = m[1];
// подставляем NG-инъекцию как в реальном запуске (без данных — пустая строка)
body = body.replace(/\$\{ng \? `[\s\S]*?` : ''\}/, '');
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage();
  pg.on('pageerror', e => console.log('ERR', String(e).slice(0, 200)));
  await pg.goto(url.pathToFileURL(ROOT + '/.tmp/audit/page-mirage.html').href);
  await pg.waitForTimeout(2500);
  console.log('setup:', await pg.evaluate(s => __ev(s), body));
  await pg.evaluate(() => __ev(`var __fb=frameBody; frameBody=function(ts){try{return __fb(ts)}catch(e){window.__E=String(e&&e.stack||e).slice(0,400)}}`));
  console.log(await pg.evaluate(() => __ev(`JSON.stringify({srcStep:String(stepTick).slice(0,45),srcFrame:String(frame).slice(0,45),keys:Object.keys(window.__PF.fn)})`)));
  await pg.evaluate(() => __ev('freshMatch(3); paused=false;'));
  await pg.waitForTimeout(4000);
  console.log(await pg.evaluate(() => __ev(`JSON.stringify({tick:tick,paused:paused,nStep:(window.__PF.fn.stepTick||{}).n,tk:window.__PF.tk.length,nFrame:(window.__PF.fn.frame||{}).n})`)));
  await br.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
