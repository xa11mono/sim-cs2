// _fp_jump.js — где TN1R телепортируется (px→x большой скачок) и каким механизмом.
'use strict';
const { chromium } = require('playwright');
(async () => {
  const br = await chromium.launch();
  const pg = await br.newPage({ viewport: { width: 1600, height: 900 } });
  await pg.goto('http://127.0.0.1:8791/.tmp/audit/page-mirage.html'); await pg.waitForTimeout(2000);
  const rows = await pg.evaluate(s => __ev(s), `(function(){
    if(typeof WARM!=='undefined'&&WARM.on) WARM={on:false};
    freshMatch(3); paused=true;
    var out=[];
    for(var t=1; t<=2100; t++){
      var b0=teamBot('T2'); var p0={x:b0.x,y:b0.y,z:b0.z};
      stepTick();
      var b=teamBot('T2');
      var d=Math.hypot(b.x-p0.x,b.y-p0.y);
      if(d>25) out.push({tick:tick,d:Math.round(d),from:[Math.round(p0.x),Math.round(p0.y),+(p0.z||0).toFixed(0)],to:[Math.round(b.x),Math.round(b.y),+(b.z||0).toFixed(0)],
        climb:b._climb?{t:b._climb.t,jump:!!b._climb.jump,air:+(b._climb.air||0).toFixed(2),from:b._climb.from&&[Math.round(b._climb.from.x),Math.round(b._climb.from.y),Math.round(b._climb.from.z)],to:b._climb.to&&[Math.round(b._climb.to.x),Math.round(b._climb.to.y),Math.round(b._climb.to.z)]}:null,
        jc:b._jc?{t:b._jc.t,run:!!b._jc.run}:null, stairs:!!b.onStairs, offNav:+(b._offNav||0).toFixed(0), path:(b.path&&b.path.length)||0, state:b.state, post:(b.post&&b.post.tag)||null});
    }
    return JSON.stringify(out);
  })()`);
  JSON.parse(rows).forEach(r => console.log(JSON.stringify(r)));
  // и проверка камеры в момент первого прыжка: eye vs px/x при al0=0 и 0.5
  const cam = await pg.evaluate(s => __ev(s), `(function(){
    freshMatch(3); paused=true;
    var J=null; for(var t=1;t<=2100 && !J;t++){ var b0=teamBot('T2'); var p0={x:b0.x,y:b0.y}; stepTick(); var b=teamBot('T2'); if(Math.hypot(b.x-p0.x,b.y-p0.y)>25) J={tick:tick,from:[Math.round(p0.x),Math.round(p0.y)],to:[Math.round(b.x),Math.round(b.y)]}; }
    if(!J) return 'нет прыжка';
    var b=teamBot('T2');
    D3.cam='fp'; D3.fpLock='T2';
    var res={jump:J, px:[Math.round(b.px),Math.round(b.py)], x:[Math.round(b.x),Math.round(b.y)]};
    accumulator=0; d3Frame(); res.eye_al0 = D3.eye.map(function(v){return Math.round(v)});
    accumulator=0.5*(typeof TICK_MS!=='undefined'?TICK_MS:15.6); d3Frame(); res.eye_al5 = D3.eye.map(function(v){return Math.round(v)});
    accumulator=(typeof TICK_MS!=='undefined'?TICK_MS:15.6); d3Frame(); res.eye_al1 = D3.eye.map(function(v){return Math.round(v)});
    return JSON.stringify(res);
  })()`);
  console.log('КАМЕРА:', cam);
  await br.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
