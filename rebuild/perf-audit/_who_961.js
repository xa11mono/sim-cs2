// _who_961.js — кто вызывает тяжёлые функции на тиках 961..964 (счётчики + верхние фреймы стека).
'use strict';
const { load } = require('../../tools/node/core_run.js');
const EV = load(process.argv[2] || '.tmp/core-v651.js');
EV(`
var W = globalThis.__W = {}; var NAMES = ['m3NadeTrace','buildWaypointPath0','pickSpots','spotExposure','navPlayerWall','r7PathStale','zoneDijkstraTS','funnel','holdSpot','lookPlan','teamBrains','ctBrain','tBrain','resolveEngagements','nadeSolve','spotCache','buildZoneGraph','probNav','relax'];
NAMES.forEach(function(n){ try{ if(typeof eval(n)==='function'){ var o = eval(n); W[n] = {n:0, ms:0, stacks:{}}; eval(n + "=function(){ var t0=performance.now(); var st=(new Error()).stack.split(String.fromCharCode(10)).slice(2,5).map(function(s){return (s.match(/at (\\\\S+)/)||['','?'])[1]}).join('<'); W['"+n+"'].stacks[st]=(W['"+n+"'].stacks[st]||0)+1; try{ return o.apply(this,arguments);} finally{ W['"+n+"'].n++; W['"+n+"'].ms+=performance.now()-t0; } }"); } }catch(e){} } );
freshMatch(3); while(tick < 960) stepTick();
`);
for (let i = 0; i < 4; i++) EV('stepTick()');
const out = EV(`(function(){ var W=globalThis.__W, r={tick:tick}; Object.keys(W).forEach(function(k){ if(W[k].n) r[k]={n:W[k].n, ms:Math.round(W[k].ms*10)/10, top:Object.entries(W[k].stacks).sort(function(a,b){return b[1]-a[1]}).slice(0,3).map(function(x){return x[0]+' ×'+x[1]})}; }); return JSON.stringify(r); })()`);
console.log(out);
