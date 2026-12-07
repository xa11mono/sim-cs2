// _fp_scan.js — скан FP-обзора: для каждого тика и каждого живого бота — глаз в геометрии / торс союзника перед лицом.
// node _fp_scan.js <url> [--match 3] [--from 960] [--to 3400] [--every 16] [--out scan.json]
'use strict';
const fs = require('fs');
const A = {}; process.argv.slice(3).forEach((x, i, arr) => { if (x.startsWith('--')) A[x.slice(2)] = arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true; });
const { chromium } = require('playwright');
const TARGET = process.argv[2];
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = []; pg.on('pageerror', e => errs.push(String(e).slice(0, 150)));
  await pg.goto(TARGET); await pg.waitForTimeout(2000);
  await pg.evaluate(s => __ev(s), `(function(){ if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false}; freshMatch(${+(A.match || 3)}); var b=document.getElementById('btn3d'); if(b&&!D3.on) b.click(); paused=true; return 'geo '+D3.visualState; })()`);
  for (let i = 0; i < 30; i++) { const vs = await pg.evaluate(() => __ev(`D3.visualState`)); if (vs !== 'loading') break; await pg.waitForTimeout(2000); }
  const scanScript = `(function(){
    var hits=[]; var tr=nadeTraceFn(), M=m3();
    var FROM=${+(A.from || 960)}, TO=${+(A.to || 3400)}, EVERY=${+(A.every || 16)};
    for(var t=FROM; t<=TO; t++){
      while(tick < t) stepTick();
      if(t%EVERY) continue;
      var botsAlive=bots.filter(function(o){ return o.alive; });
      for(var bi=0; bi<botsAlive.length; bi++){
        var b=botsAlive[bi];
        D3.cam='fp'; D3.fpLock=b.id; D3.fpYaw=0; D3.fpPitch=0;
        d3Frame();
        var e=D3.eye, g=m3Game(M,e[0],e[2]), ez=e[1]/0.4;
        var dirs=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
        var tight=0; for(var di=0; di<6; di++){ var d=dirs[di]; var r=tr([g[0],g[1],ez],[g[0]+d[0]*40,g[1]+d[1]*40,ez+d[2]*40],8); if(r&&r.t<0.5) tight++; }
        var blocked='';
        if(tight>=5) blocked='INSIDE';
        else {
          var smIn=0; smokes.forEach(function(sm){ if(Math.hypot(sm.x-b.x,sm.y-b.y) < smokeRadiusNow(sm)*0.8) smIn++; });
          if(smIn) blocked='SMOKEIN'+smIn;
          var vx2=0; // флаги позы
          if(b.crouching) vx2=' CROUCH'; if(b.onStairs) vx2+=' STAIRS'; if(b._jc) vx2+=' JUMP'; if(b._climb&&b._climb.jump) vx2+=' CLIMB';
          var tgp=m3Game(M,D3.tgt[0],D3.tgt[2]), tz2=D3.tgt[1]/0.4;
          var vx=tgp[0]-g[0], vy=tgp[1]-g[1], vz=tz2-ez; var vl=Math.hypot(vx,vy,vz)||1; vx/=vl; vy/=vl; vz/=vl;
          var vr=tr([g[0],g[1],ez],[g[0]+vx*45,g[1]+vy*45,ez+vz*45],8);
          if(vr&&vr.t<0.6) blocked='VIEWBLOCKED';
          var fwd=[[Math.cos(b.facing||0),Math.sin(b.facing||0),0]];
          var fr=tr([g[0],g[1],ez],[g[0]+fwd[0][0]*35,g[1]+fwd[0][1]*35,ez],8);
          if(fr&&fr.t<0.55) blocked='WALL35';
          var front=0;
          bots.forEach(function(o){ if(o===b||!o.alive||o.team!==b.team) return; var dd=Math.hypot(o.x-b.x,o.y-b.y); if(!(dd<30&&Math.abs((o.z||0)-(b.z||0))<70)) return;
            var ang=Math.atan2(o.y-b.y,o.x-b.x), dA=Math.abs(((ang-(b.facing||0))*57.3+540)%360-180); if(dA<35) front++; });
          if(front) blocked+=' MATEFRONT'+front;
          var m2=0; bots.forEach(function(o){ if(o!==b&&o.alive&&o.team===b.team&&Math.hypot(o.x-b.x,o.y-b.y)<24&&Math.abs((o.z||0)-(b.z||0))<70) m2++; });
          if(m2&&!front) blocked+=' MATE'+m2;
          blocked+=vx2;
        }
        if(blocked) hits.push({tick:t,bot:b.id,nick:(typeof nick==='function'?nick(b.id):b.id),at:[Math.round(b.x),Math.round(b.y)],z:+(b.z||0).toFixed(0),why:blocked,tight:tight});
      }
    }
    return JSON.stringify(hits);
  })()`;
  const t0 = Date.now();
  const res = await pg.evaluate(s => __ev(s), scanScript);
  const hits = JSON.parse(res);
  console.log('скан', (Date.now() - t0) / 1000, 'с; событий:', hits.length);
  hits.slice(0, 60).forEach(h => console.log(JSON.stringify(h)));
  fs.writeFileSync(String(A.out || 'scan.json'), JSON.stringify(hits, null, 1));
  console.log('errs:', errs.slice(0, 3));
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
