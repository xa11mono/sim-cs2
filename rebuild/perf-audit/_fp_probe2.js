// _fp_probe2.js — дефект FP-обзора: точечное воспроизведение + sweep по тикам/ботам.
// node _fp_probe2.js <url> <point|sweep> [--tick 1975] [--nick TN1R] [--match 3] [--step 150] [--from 1100] [--to 5000] [--headed] [--shots 3]
'use strict';
const path = require('path'), urlmod = require('url');
const A = {}; process.argv.slice(4).forEach((x, i, arr) => { if (x.startsWith('--')) A[x.slice(2)] = arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true; });
const { chromium } = require('playwright');
const TARGET = String(process.argv[2] || 'http://127.0.0.1:8791/.tmp/audit/page-mirage.html');
const MODE = process.argv[3] || 'point';
(async () => {
  const headed = !!A.headed;
  const br = await chromium.launch({ headless: !headed, channel: headed ? 'msedge' : undefined });
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 160)));
  await pg.goto(TARGET); await pg.waitForTimeout(2000);
  await pg.evaluate(s => __ev(s), `(function(){ if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false}; freshMatch(${+(A.match || 3)}); paused=true; var b=document.getElementById('btn3d'); if(b&&!D3.on) b.click(); return '3d='+D3.on; })()`);
  for (let i = 0; i < 40; i++) { const vs = await pg.evaluate(() => __ev(`D3.visualState+'/'+D3.finishState`)); if (vs.indexOf('loading') < 0) break; await pg.waitForTimeout(2000); }
  console.log('geometry:', await pg.evaluate(() => __ev(`D3.visualState+'/'+D3.finishState+' chunks='+(D3.stats?D3.stats.chunksTotal:'-')+' built='+D3.built`)));
  const probe = (tickWant) => `(function(){
    while(tick < ${tickWant} - 1) stepTick();
    paused=true; accumulator=0;
    var b=bots.filter(function(o){ return o.alive && (typeof nick==='function' ? nick(o.id)==='${A.nick||'TN1R'}' : o.id==='T2'); })[0];
    if(!b) return JSON.stringify({err:'нет '+${JSON.stringify(A.nick || 'TN1R')}+' живого на тике ${tickWant}', alive:bots.filter(function(o){return o.alive}).map(function(o){return o.id})});
    D3.cam='fp'; D3.fpLock=b.id; D3.fpYaw=0; D3.fpPitch=0;
    d3Frame(); d3Frame();
    var e=D3.eye, t=D3.tgt, M=m3(), tr=nadeTraceFn();
    var out={tick:tick,bot:b.id,fpId:D3.fpId,eyeScene:e.map(function(v){return +v.toFixed(1)}),botScene:[Math.round(b.x),Math.round(b.y),+((b.z||0)*0.4).toFixed(1)],allBots:bots.filter(function(o){return o.alive}).map(function(o){ return o.id+'@'+Math.round(o.x)+','+Math.round(o.y)+','+((o.z||0)*0.4).toFixed(0); }),pitch:+(Math.atan2(t[1]-e[1],Math.hypot(t[0]-e[0],t[2]-e[2]))*57.3).toFixed(1),yawF:+(b.facing||0).toFixed(2)};
    if(M&&tr){ var g=m3Game(M,e[0],e[2]), ez=e[1]/0.4;
      out.eyeGame=[Math.round(g[0]),Math.round(g[1]),Math.round(ez)];
      var hits=0,hitsNear=0,dists=[]; for(var i=0;i<16;i++){ var a=i/16*6.2832; for(var pj=-1;pj<=1;pj++){ var dz=Math.sin(pj*0.35)*150, dh=Math.cos(pj*0.35)*150;
        var r=tr([g[0],g[1],ez],[g[0]+Math.cos(a)*dh,g[1]+Math.sin(a)*dh,ez+dz],16);
        if(r){ hits++; if(r.t<0.4) hitsNear++; } } }
      out.geoHits=hits+' /48 (near<25%: '+hitsNear+')';
      out.inside=(typeof insideSolidWall==='function')?!!insideSolidWall(e[0],e[2],ez):'?';
    }
    var mates=bots.filter(function(o){ return o!==b && o.alive && o.team===b.team; }).map(function(o){ return {id:o.id,d:Math.round(Math.hypot(o.x-b.x,o.y-b.y)),dz:Math.round((o.z||0)-(b.z||0))}; }).sort(function(x,y){ return x.d-y.d; });
    out.mates=mates.slice(0,3);
    var foe=bots.filter(function(o){ return o.alive && o.team!==b.team; }).map(function(o){ return Math.round(Math.hypot(o.x-b.x,o.y-b.y)); }).sort(function(x,y){ return x-y; })[0];
    out.nearestFoe=foe;
    return JSON.stringify(out);
  })()`;
  if (MODE === 'point') {
    console.log(await pg.evaluate(t => __ev(t), probe(+(A.tick || 1975))));
    await pg.waitForTimeout(400);
    await pg.screenshot({ path: path.resolve('C:/Projects/sim-cs2-v647a/rebuild/perf-audit/fp2_' + (A.nick || 'TN1R') + '_' + (A.tick || 1975) + '.png') });
  } else {
    const rows = [];
    for (let t = +(A.from || 1100); t <= +(A.to || 5000); t += +(A.step || 150)) {
      const one = await pg.evaluate(x => __ev(x), `(function(){
        while(tick < ${t} - 1) stepTick(); paused=true; accumulator=0; d3Frame();
        var M=m3(), tr=nadeTraceFn(); var out=[];
        bots.forEach(function(b){ if(!b.alive) return;
          D3.cam='fp'; D3.fpLock=b.id; D3.fpYaw=0; D3.fpPitch=0; d3Frame();
          var e=D3.eye, g=m3Game(M,e[0],e[2]), ez=e[1]/0.4;
          var hitsNear=0; for(var i=0;i<8;i++){ var a=i/8*6.2832; var r=tr([g[0],g[1],ez],[g[0]+Math.cos(a)*70,g[1]+Math.sin(a)*70,ez],16); if(r&&r.t<0.35) hitsNear++; }
          var mate=Infinity; bots.forEach(function(o){ if(o!==b&&o.alive&&o.team===b.team) mate=Math.min(mate,Math.hypot(o.x-b.x,o.y-b.y)); });
          var inside=(typeof insideSolidWall==='function')&&insideSolidWall(e[0],e[2],ez);
          out.push({bot:b.id,nick:(typeof nick==='function'?nick(b.id):b.id),geo:hitsNear,mate:mate===Infinity?-1:Math.round(mate),inside:!!inside}); });
        return JSON.stringify(out);
      })()`);
      const arr = JSON.parse(one);
      arr.forEach(r => rows.push(Object.assign({ tick: t }, r)));
      process.stdout.write('.');
    }
    console.log('');
    const bad = rows.filter(r => r.inside || r.geo >= 6 || (r.mate >= 0 && r.mate < 30 && r.geo >= 3)).sort((a, b) => (b.inside - a.inside) || (b.geo - a.geo));
    console.log('ХУДШИЕ (' + bad.length + ' из ' + rows.length + '):');
    bad.slice(0, 14).forEach(r => console.log(JSON.stringify(r)));
    for (let i = 0; i < Math.min(+(A.shots || 3), bad.length); i++) {
      const r = bad[i];
      await pg.evaluate(x => __ev(x), `while(tick < ${r.tick} - 1) stepTick(); paused=true; accumulator=0;`);
      await pg.evaluate(x => __ev(x), `D3.cam='fp'; D3.fpLock='${r.bot}'; D3.fpYaw=0; D3.fpPitch=0; d3Frame();`);
      await pg.waitForTimeout(300);
      await pg.screenshot({ path: path.resolve('C:/Projects/sim-cs2-v647a/rebuild/perf-audit/fpsw_' + r.bot + '_' + r.tick + '.png') });
    }
  }
  console.log('errs:', errs.slice(0, 3));
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
