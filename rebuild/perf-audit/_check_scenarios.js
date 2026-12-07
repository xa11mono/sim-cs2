'use strict';
// Независимая трассировка mir_stuck_window и mir_magixx_bshort на v649 vs v650
const fs = require('fs'), vm = require('vm'), zlib = require('zlib'), path = require('path');

function runCore(corePath, rootDir) {
  const code = fs.readFileSync(corePath, 'utf8');
  const ctx = vm.createContext({
    console, Math, JSON, Date, Set, Map, Array, Object, Number, String, Boolean, RegExp, Error,
    isFinite, isNaN, parseInt, parseFloat, performance: { now: () => Date.now() },
    URL, TextEncoder, TextDecoder, Buffer, atob, btoa, structuredClone,
    Float64Array, Float32Array, Int32Array, Uint32Array, Int16Array, Uint16Array, Uint8Array, ArrayBuffer, DataView
  });
  vm.runInContext(code, ctx);
  const ngPath = path.join(rootDir, 'data/maps/mirage/nadeguess.json');
  if (fs.existsSync(ngPath)) {
    const ng = JSON.parse(fs.readFileSync(ngPath, 'utf8'));
    ctx.__ev(`(function(){ var NG=${JSON.stringify(ng)}; MAP.nadeguess=NG; for(var k in NG.g) nadeGuessStore(k,NG.g[k]); })()`);
  }
  return ctx;
}

function loadSnap(ctx, snapRel) {
  const full = path.join('C:/Projects/sim-cs2-v647a/scratch/v649-unified', snapRel);
  const raw = full.endsWith('.gz') ? zlib.gunzipSync(fs.readFileSync(full)).toString('utf8') : fs.readFileSync(full, 'utf8');
  const S = JSON.parse(raw);
  ctx.__S_TMP = S;
  ctx.__ev('mkRestore(__S_TMP); paused=false;');
}

function traceStuckWindow(label, corePath, rootDir) {
  const ctx = runCore(corePath, rootDir);
  loadSnap(ctx, 'tools/marks/snaps/mir_m1794418230042_pre.json.gz');
  const t0 = 62402;
  const r = ctx.__ev(`(function(){
    while(tick < ${t0}) stepTick();
    var init = {};
    ['CT1','CT3'].forEach(function(id){
      var b = bots.find(function(x){return x.id===id;});
      init[id] = b ? {x:+b.x.toFixed(1), y:+b.y.toFixed(1), z:b.z!=null?+b.z.toFixed(1):null, alive:b.alive, post:b.post?{tag:b.post.tag,x:+b.post.x.toFixed(1),y:+b.post.y.toFixed(1)}:null, pathLen:b.path?b.path.length:0} : null;
    });
    var log = [], prevTag = {};
    var n0 = (PROB.all || PROB.ev).length;
    for(var s=0; s<640; s++){
      stepTick();
      if(s === 0 || s === 64 || s === 160 || s === 320 || s === 480 || s === 639){
        var row = {tick:tick};
        ['CT1','CT3'].forEach(function(id){
          var b = bots.find(function(x){return x.id===id;});
          row[id] = b ? {x:+b.x.toFixed(1), y:+b.y.toFixed(1), z:b.z!=null?+b.z.toFixed(1):null, alive:b.alive, spd:+(b.curSpeed||0).toFixed(2), walk:!!b.walking, post:b.post?b.post.tag:null, atPost:!!b.atPost, pIdx:b.pathIdx, pLen:b.path?b.path.length:0, stuck:b._stuckTicks||0, unst:b._unstickT||0, cl:b._climb?{j:!!b._climb.jump,a:+(b._climb.air||0).toFixed(2)}:null, area:b._area} : null;
        });
        log.push(row);
      }
      ['CT1','CT3'].forEach(function(id){
        var b = bots.find(function(x){return x.id===id;});
        if(!b) return;
        var tg = (b.post?b.post.tag:'-') + '|' + (b._climb?'CL':(b._unstickT>tick?'UNST':''));
        if(prevTag[id] !== tg){ prevTag[id] = tg; }
      });
    }
    var probEvs = (PROB.all || PROB.ev).slice(n0).filter(function(e){ return e.id==='CT1'||e.id==='CT3'; }).map(function(e){return {kind:e.kind,id:e.id,tick:e.tick,text:e.text};});
    var dists = {};
    ['CT1','CT3'].forEach(function(id){
      var b = bots.find(function(x){return x.id===id;});
      dists[id] = b && init[id] ? {alive:b.alive, dist:+Math.hypot(b.x-init[id].x, b.y-init[id].y).toFixed(1)} : null;
    });
    return JSON.stringify({init:init, dists:dists, probEvs:probEvs, log:log});
  })()`);
  console.log('=== stuck_window [' + label + '] ===\n' + JSON.stringify(JSON.parse(r), null, 1));
}

function traceMagixxBshort(label, corePath, rootDir) {
  const ctx = runCore(corePath, rootDir);
  loadSnap(ctx, 'tools/marks/snaps/mir_magixx_t11188_snap.json.gz');
  const r = ctx.__ev(`(function(){
    var n = 0, bad = 0, maxP = 0, badYaw = 0, yawFails = [], ct4Log = [], t3Samples = [];
    for(var s=0; s<562; s++){
      stepTick();
      var ct4 = bots.find(function(x){return x.id==='CT4';});
      var t3 = bots.find(function(x){return x.id==='T3';});
      if(ct4 && (s % 40 === 0 || (ct4.defusing && s % 10 === 0) || !ct4.alive && (!ct4Log.length || ct4Log[ct4Log.length-1].alive))){
        ct4Log.push({tick:tick, alive:ct4.alive, hp:ct4.hp, x:+ct4.x.toFixed(1), y:+ct4.y.toFixed(1), def:!!ct4.defusing, spd:+(ct4.curSpeed||0).toFixed(2), walk:!!ct4.walking, post:ct4.post?ct4.post.tag:null, bs:bomb?bomb.state:null, bDef:bomb&&bomb.defusingBy});
      }
      if(t3 && t3.alive && tick >= 11310 && tick <= 11750){
        n++;
        if(!t3.lookReason || !t3.lookTarget || t3.lookTarget.z == null) bad++;
        maxP = Math.max(maxP, Math.abs(t3._aimPitch || 0));
        var deg = ((t3.facing * 180 / Math.PI) % 360 + 360) % 360;
        if(tick >= 11551 && (deg < 55 || deg > 92)){
          badYaw++;
          if(yawFails.length < 10) yawFails.push({tick:tick, deg:+deg.toFixed(1), pitch:+(t3._aimPitch||0).toFixed(2), lr:t3.lookReason, lt:t3.lookTarget?{x:+t3.lookTarget.x.toFixed(1),y:+t3.lookTarget.y.toFixed(1),z:t3.lookTarget.z}:null, post:t3.post?t3.post.tag:null, task:t3._task?t3._task.tag:null, saw:!!t3._sawEnemy, rel:!!t3._reloading, defH:tick-(t3._defuseHeard||-9999)});
        }
        if(tick === 11310 || tick === 11480 || tick === 11551 || tick === 11600 || tick === 11680 || tick === 11750){
          t3Samples.push({tick:tick, deg:+deg.toFixed(1), pitch:+(t3._aimPitch||0).toFixed(2), x:+t3.x.toFixed(1), y:+t3.y.toFixed(1), lr:t3.lookReason, post:t3.post?t3.post.tag:null, task:t3._task?t3._task.tag:null, saw:!!t3._sawEnemy, ct4Alive:ct4?ct4.alive:null, ct4Def:ct4?!!ct4.defusing:null, bs:bomb?bomb.state:null});
        }
      }
    }
    return JSON.stringify({n:n, bad:bad, maxP:+maxP.toFixed(2), badYaw:badYaw, t3Samples:t3Samples, yawFailsFirst:yawFails.slice(0,5), roundEnd:{rs:roundState, bs:bomb?bomb.state:null, ctAlive:bots.filter(b=>b.team==='CT'&&b.alive).map(b=>b.id), tAlive:bots.filter(b=>b.team==='T'&&b.alive).map(b=>b.id)}, ct4Log:ct4Log.slice(-10)});
  })()`);
  console.log('=== magixx_bshort [' + label + '] ===\n' + JSON.stringify(JSON.parse(r), null, 1));
}

traceStuckWindow('v649', 'C:/Projects/sim-cs2-v647a/.tmp/audit/core-mirage.js', 'C:/Projects/sim-cs2-v647a');
traceStuckWindow('v650', 'C:/Projects/sim-cs2-v647a/.tmp/audit_v650/core-mirage.js', 'C:/Projects/sim-cs2-v647a/scratch/v649-unified');
traceMagixxBshort('v649', 'C:/Projects/sim-cs2-v647a/.tmp/audit/core-mirage.js', 'C:/Projects/sim-cs2-v647a');
traceMagixxBshort('v650', 'C:/Projects/sim-cs2-v647a/.tmp/audit_v650/core-mirage.js', 'C:/Projects/sim-cs2-v647a/scratch/v649-unified');
