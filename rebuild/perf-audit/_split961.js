// _split961.js — прогон тика 961 с таймерами по верхним этапам (без инспектора).
'use strict';
const { load } = require('../../tools/node/core_run.js');
const EV = load(process.argv[2] || '.tmp/core-v651.js');
EV(`
freshMatch(3); while(tick < 960) stepTick();
globalThis.__T = {};
["teamBrains","resolveEngagements","nadesTick","updateNadeTasks","nadeBrains","knowTick","beliefTick","voiceTick","teamInfoTick","lookTick","itemsTick","bombTick","probTick","stepBot","freezeLookTick","nadePrecalcTick","spotExposureWarmTick","planWarmTick","pathLenTo","knowSpotBase","pickSpots","buildWaypointPath","pathQ","m3NadeTrace","zoneDijkstra","navPlayerWall","ctBrain","tBrain","d3Nothing"].forEach(function(n){ try{ var o = eval(n); if(typeof o==='function'){ globalThis.__T[n]={n:0,ms:0}; eval(n+"=function(){ var t0=performance.now(); try{ return (globalThis.__T['"+n+"'].f||o).apply(this,arguments);} finally{ var d=performance.now()-t0; globalThis.__T['"+n+"'].n++; globalThis.__T['"+n+"'].ms+=d; if(globalThis.__T['"+n+"'].ms>0.01){} } }"); globalThis.__T[n].f=o; } }catch(e){} });
`);
EV('globalThis.__T0=performance.now(); stepTick(); globalThis.__T1=performance.now()-__T0;');
const rows = EV(`(function(){ var r=[]; Object.keys(__T).forEach(function(k){ var v=__T[k]; if(v.n) r.push([k, v.n, Math.round(v.ms*10)/10]); }); r.sort(function(a,b){return b[2]-a[2]}); return JSON.stringify({tickMs:Math.round(__T1*10)/10, rows:r}); })()`);
console.log(rows);
