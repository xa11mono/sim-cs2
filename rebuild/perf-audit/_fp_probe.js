// FP-дефект: воспроизведение тика 1975 (Mirage, матч 3) + обход всех ботов обеих карт.
// node _fp_probe.js <url> <map> [--tick 1975] [--bot TN1R] [--sweep]
'use strict';
const path = require('path'), url = require('url');
const A = {}; process.argv.slice(3).forEach((x, i, arr) => { if (x.startsWith('--')) A[x.slice(2)] = arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true; });
const { chromium } = require('playwright');
const TARGET = String(process.argv[2] || 'http://127.0.0.1:8791/.tmp/audit/page-mirage.html');
const MAP = process.argv[3 - 1] || 'mirage';
(async () => {
  const headed = !!A.headed;
  const br = await chromium.launch({ headless: !headed, channel: headed ? 'msedge' : undefined });
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 160)));
  await pg.goto(TARGET); await pg.waitForTimeout(2500);
  await pg.evaluate(() => __ev(`(function(){ if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false}; var b=document.getElementById('btn3d'); if(b&&!D3.on) b.click(); return '3d='+D3.on+' visual='+D3.visualState+' finish='+D3.finishState; })()`));
  console.log('3D:', await pg.evaluate(() => __ev(`D3.on+' visual='+D3.visualState+' finish='+D3.finishState+' chunks='+(D3.stats?D3.stats.chunksTotal:-1)`)));
  await pg.evaluate(() => __ev('freshMatch(3); paused=true;'));
  const T = +(A.tick || 1975);
  await pg.evaluate(t => __ev(`while(tick < ${t} - 1) stepTick(); paused=false; 'at '+tick`), T);
  await pg.waitForTimeout(700);
  if (A.bot) await pg.evaluate(id => __ev(`(function(){ var b=bots.filter(function(o){return nick(o.id)==='${id}'||o.id==='T1'})[0]; D3.cam='fp'; D3.fpLock=b?b.id:null; D3.fpYaw=0; D3.fpPitch=0; D3.dirty=true; return 'lock '+(D3.fpId||'-'); })()`), A.bot);
  else await pg.evaluate(() => __ev(`(function(){ var b=bots.filter(function(o){return o.alive&&o.team==='T'})[0]; D3.cam='fp'; D3.fpLock=b?b.id:null; D3.dirty=true; return 'lock '+(b&&b.id); })()`));
  await pg.waitForTimeout(900);
  console.log('камера/глаз:', await pg.evaluate(() => __ev(`(function(){
    var b=bots.filter(function(o){return o.id===D3.fpId})[0]; if(!b) return 'нет fp-бота';
    var e=D3.eye, M=m3();
    var out={bot:b.id,pos:[Math.round(b.x),Math.round(b.y),+(b.z||0).toFixed(1)],crouch:b.crouching,state:b.state,eye:e&&e.map(function(v){return +v.toFixed(1)}),facing:+(b.facing||0).toFixed(2),zone:zoneAt(b.x,b.y)};
    if(M&&e){ var g=m3Game(M,b.x,b.y); out.eyeGame=[+g[0].toFixed(0),+g[1].toFixed(0),+(e[2]/D3_KZ).toFixed(0)];
      out.solidAtEye=(typeof insideSolidWall==='function')?insideSolidWall(b.x,b.y,(e[2]/D3_KZ)):'?';
      var tr=nadeTraceFn(); if(tr){ var fwd=[e[0]-D3.eye[0],e[1]-D3.eye[1],e[2]-D3.eye[2]]; var hl=Math.hypot(fwd[0],fwd[2])||1;
        var hits=[]; for(var i=0;i<8;i++){ var a=(i/8)*6.283; var r=tr([g[0],g[1],e[2]/D3_KZ],[g[0]+Math.cos(a)*60,g[1]+Math.sin(a)*60,e[2]/D3_KZ],16); hits.push(r?1:0); }
        out.rayHits60=hits.join(''); var dn=tr([g[0],g[1],e[2]/D3_KZ],[g[0],g[1],e[2]/D3_KZ-40],16); out.hitBelow=dn?+dn.t.toFixed(2):null; } }
    return JSON.stringify(out); })()`)));
  await pg.screenshot({ path: 'C:/Projects/sim-cs2-v647a/rebuild/perf-audit/fp_' + (A.bot || 't') + '_' + T + '.png' });
  if (A.sweep) {
    console.log('SWEEP:', await pg.evaluate(() => __ev(`(function(){
      var res=[]; var M=m3(), tr=nadeTraceFn();
      bots.forEach(function(b){ if(!b.alive) return;
        var e=[b.x,(b.crouching?46:64)*D3_KZ+(b.z||0),b.y]; var g=m3Game(M,b.x,b.y);
        var inside=(typeof insideSolidWall==='function')&&insideSolidWall(b.x,b.y,(b.z||0)+(b.crouching?46:64));
        var hits=0; for(var i=0;i<8;i++){ var a=(i/8)*6.283; if(tr([g[0],g[1],e[1]/D3_KZ],[g[0]+Math.cos(a)*50,g[1]+Math.sin(a)*50,e[1]/D3_KZ],16)) hits++; }
        res.push(b.id+':'+(inside?'INSIDE':'')+' r50x8='+hits+(hits>=6?' ЗАБИТ':'')); });
      return res.join(' | '); })()`)));
  }
  console.log('errs:', errs.slice(0, 3));
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
