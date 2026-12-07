// _fp_state1975.js — состояние вокруг TN1R на тиках 1950..2000: дым/слепота/огонь/флешки в воздухе + FP-скриншоты.
'use strict';
const { chromium } = require('playwright');
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  await pg.goto('http://127.0.0.1:8791/.tmp/audit/page-mirage.html'); await pg.waitForTimeout(2000);
  await pg.evaluate(s => __ev(s), `(function(){ if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false}; freshMatch(3); var b=document.getElementById('btn3d'); if(b&&!D3.on) b.click(); paused=true; return D3.visualState; })()`);
  for (let i = 0; i < 30; i++) { if (await pg.evaluate(() => __ev(`D3.visualState`)) !== 'loading') break; await pg.waitForTimeout(2000); }
  const rows = await pg.evaluate(s => __ev(s), `(function(){
    var out=[];
    for(var t=1900; t<=2020; t+=20){
      while(tick < t) stepTick();
      var b=teamBot('T2');
      var sm=smokes.map(function(s){ return {d:Math.round(Math.hypot(s.x-b.x,s.y-b.y)),r:s.r||NADE.smoke.radius,age:tick-s.born,team:s.team}; }).filter(function(q){ return q.d < q.r+80; });
      var fl=nadesInAir.filter(function(n){ return n.type==='flash'; }).map(function(n){ return {d:Math.round(Math.hypot(n.x-b.x,n.y-b.y)),t:tick-n.born,own:n.owner}; });
      out.push({tick:t,at:[Math.round(b.x),Math.round(b.y)],z:+(b.z||0).toFixed(0),blind:+(b._blind||0).toFixed(2),blindBy:b._blindBy||null,smokesNear:sm,flashesAir:fl,fireIn:!!b._fireIn,post:(b.post&&b.post.tag)||null,state:b.state});
    }
    return JSON.stringify(out);
  })()`);
  JSON.parse(rows).forEach(r => console.log(JSON.stringify(r)));
  // скриншоты на 1960/1980/2000 в FP за TN1R
  for (const t of [1960, 1980, 2000]) {
    await pg.evaluate(x => __ev(x), `(function(){ while(tick < ${t}) stepTick(); paused=true; accumulator=0; D3.cam='fp'; D3.fpLock='T2'; D3.fpYaw=0; D3.fpPitch=0; d3Frame(); return tick; })()`);
    await pg.waitForTimeout(300);
    await pg.screenshot({ path: 'C:/Projects/sim-cs2-v647a/rebuild/perf-audit/fp_T2_' + t + '.png' });
  }
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
