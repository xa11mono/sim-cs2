// что выключает 3D: freshMatch / paused / mkMatchClean — по шагам
'use strict';
const { chromium } = require('playwright');
(async () => {
  const br = await chromium.launch({ channel: 'msedge' });
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  await pg.goto('http://127.0.0.1:8791/.tmp/audit/page-mirage.html'); await pg.waitForTimeout(2200);
  const st = () => pg.evaluate(() => __ev(`JSON.stringify({on:D3.on,gl:!!D3.gl,vs:D3.visualState,dc:D3.stats.drawCalls})`));
  await pg.evaluate(() => __ev(`document.getElementById('btn3d').click();`));
  console.log('после клика:      ', await st());
  await pg.waitForTimeout(1500);
  console.log('+1.5с:            ', await st());
  console.log('freshMatch:       ', await pg.evaluate(() => __ev(`freshMatch(3); JSON.stringify({on:D3.on,gl:!!D3.gl,vs:D3.visualState})`)));
  await pg.waitForTimeout(1500);
  console.log('после freshMatch: ', await st());
  console.log('mkMatchClean:     ', await pg.evaluate(() => __ev(`(typeof mkMatchClean==='function')?(mkMatchClean(),'вызван'):'нет функции'`)));
  await pg.waitForTimeout(500);
  console.log('после mkMatchClean:', await st());
  await pg.evaluate(() => __ev(`document.getElementById('btn3d').click();`));
  await pg.waitForTimeout(1200);
  console.log('повторный клик:   ', await st());
  await pg.evaluate(() => __ev(`paused=true;`));
  await pg.waitForTimeout(1500);
  console.log('после paused=true:', await st());
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
