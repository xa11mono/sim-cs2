// _prof_first_tick.js — профиль тиков 960..963 (первый live-тик) на ядре v651.
// node _prof_first_tick.js .tmp/core-v651.js [tickStart 960]
'use strict';
const fs = require('fs'), inspector = require('inspector');
const { load } = require('../../tools/node/core_run.js');
const EV = load(process.argv[2] || '.tmp/core-v651.js');
const TS = +(process.argv[3] || 960);
EV(`freshMatch(3); while(tick < ${TS}) stepTick();`);
const session = new inspector.Session();
session.connect();
session.post('Profiler.enable');
session.post('Profiler.setSamplingInterval', { interval: 100 });
session.post('Profiler.start');
const times = [];
for (let i = 0; i < 4; i++) { const t0 = performance.now(); EV('stepTick()'); times.push([+EV('tick'), +(performance.now() - t0).toFixed(1)]); }
session.post('Profiler.stop', (e, { profile }) => {
  fs.writeFileSync(require('path').join(__dirname, '../../.tmp/prof_tick' + TS + '.cpuprofile'), JSON.stringify(profile));
  const byId = new Map(profile.nodes.map(n => [n.id, n]));
  const self = {};
  profile.samples.forEach((id, i) => { const dt = profile.timeDeltas[i] || 0; const n = byId.get(id); if (!n) return; const f = n.callFrame; const k = (f.functionName || '(anon)') + ' @' + (f.url || '?').split(/[\\/]/).pop() + ':' + f.lineNumber; self[k] = (self[k] || 0) + dt; });
  const tot = Object.values(self).reduce((a, b) => a + b, 0);
  console.log('тики:', JSON.stringify(times), 'профиль мс:', Math.round(tot / 1000));
  Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 30).forEach(([k, v]) => console.log((v / 1000).toFixed(1).padStart(7) + ' мс  ' + (100 * v / tot).toFixed(1).padStart(5) + '%  ' + k));
});
