// _fp_live.js — живое воспроизведение FP-дефекта: реальный ход времени, трасса px/eye до тика ~1975, скрин.
// node _fp_live.js [url] [nick] [stopTick]
'use strict';
const { chromium } = require('playwright');
const TARGET = process.argv[2] || 'http://127.0.0.1:8791/.tmp/audit/page-mirage.html';
const NICK = process.argv[3] || 'TN1R';
const STOP = +(process.argv[4] || 1975);
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  await pg.goto(TARGET); await pg.waitForTimeout(2000);
  await pg.evaluate(s => __ev(s), `(function(){ if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false}; freshMatch(3); var b=document.getElementById('btn3d'); if(b&&!D3.on) b.click(); paused=false; return 'ok'; })()`);
  await pg.waitForTimeout(1200);
  await pg.evaluate(s => __ev(s), `(function(){ var b2=bots.filter(function(o){ return o.alive && nick(o.id)==='${NICK}'; })[0]; D3.cam='fp'; D3.fpLock=b2?b2.id:null; return 'lock '+(b2&&b2.id); })()`);
  for (let i = 0; i < 90; i++) {
    const r = await pg.evaluate(() => __ev(`(function(){ var b=bots.filter(function(o){ return o.id===D3.fpId; })[0]; if(!b) return JSON.stringify({dead:1,tick:tick});
      var d=Math.round(Math.hypot(b.px-b.x,b.py-b.y));
      return JSON.stringify({tick:tick,rs:roundState,dpx:d,x:Math.round(b.x),y:Math.round(b.y),px:Math.round(b.px),py:Math.round(b.py),z:+(b.z||0).toFixed(0),boost:b._boost?1:0,eye:D3.eye&&D3.eye.map(function(v){ return Math.round(v); }),fpId:D3.fpId}); })()`));
    const o = JSON.parse(r);
    if (i % 3 === 0 || o.tick >= STOP - 200) console.log(r);
    if (o.tick >= STOP - 2) break;
    await pg.waitForTimeout(1000);
  }
  await pg.evaluate(() => __ev('paused=true; accumulator=0; d3Frame();'));
  await pg.waitForTimeout(300);
  const geo = await pg.evaluate(() => __ev(`(function(){ var b=bots.filter(function(o){return o.id===D3.fpId})[0]; var e=D3.eye,M=m3(),tr=nadeTraceFn();
    var g=m3Game(M,e[0],e[2]), ez=e[1]/0.4; var hits=0,near=0;
    for(var i=0;i<16;i++){ var a=i/16*6.2832; for(var pj=-1;pj<=1;pj++){ var dz=Math.sin(pj*0.35)*150, dh=Math.cos(pj*0.35)*150; var r=tr([g[0],g[1],ez],[g[0]+Math.cos(a)*dh,g[1]+Math.sin(a)*dh,ez+dz],16); if(r){ hits++; if(r.t<0.3) near++; } } }
    return JSON.stringify({eyeGame:[Math.round(g[0]),Math.round(g[1]),Math.round(ez)],bot:[Math.round(b.x),Math.round(b.y),Math.round(b.z||0)],geoHits:hits+'/48',near:near,inside:(typeof insideSolidWall==='function')?!!insideSolidWall(e[0],e[2],ez):'?',zone:(typeof zoneAt==='function')?zoneAt(e[0],e[2]):'?'}); })()`));
  console.log('ГЕОМЕТРИЯ ВЗГЛЯДА:', geo);
  await pg.screenshot({ path: 'C:/Projects/sim-cs2-v647a/rebuild/perf-audit/fp_live_' + NICK + '.png' });
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
