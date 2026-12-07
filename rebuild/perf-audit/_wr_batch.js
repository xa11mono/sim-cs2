// _wr_batch.js — sanity win-rate: {v650,v651f} × {mirage,ancient} × матчи 1..3, 10000 тиков; отдельный процесс на матч
'use strict';
const cp = require('child_process'), path = require('path');
const D = path.join(__dirname, '../..');
const cases = [];
for (const map of ['mirage', 'ancient']) for (let m = 1; m <= 3; m++) for (const v of ['v650', 'v651'])
  cases.push({v, map, m, core: v === 'v650' ? (map === 'mirage' ? '.tmp/core-v650.js' : '.tmp/core-v650a.js') : (map === 'mirage' ? '.tmp/core-v651f.js' : '.tmp/core-v651fa.js')});
const results = [];
let idx = 0;
function next() {
  if (idx >= cases.length) return done();
  const c = cases[idx++];
  const r = cp.spawn(process.execPath, [path.join(D, 'rebuild/perf-audit/_wr.js'), path.join(D, c.core), String(c.m), '10000'], {cwd: D});
  let out = '';
  r.stdout.on('data', d => out += d);
  r.on('exit', () => { try { results.push(Object.assign({}, c, JSON.parse(out.trim().split('\n').pop()).r)); } catch (e) { results.push(Object.assign({}, c, {err: out.slice(0, 120)})); } next(); }
  );
}
function done() {
  const agg = {};
  results.forEach(r => { const k = r.v + ':' + r.map; const a = agg[k] || (agg[k] = {T: 0, CT: 0, rounds: 0, bad: 0}); if (r.score) { a.T += r.score.T; a.CT += r.score.CT; a.rounds += r.roundNum - 1; } else a.bad++; });
  console.log(JSON.stringify(agg, null, 1));
  console.log('T-share:', Object.entries(agg).map(([k, a]) => k + '=' + (100 * a.T / Math.max(1, a.T + a.CT)).toFixed(1) + '% (' + a.rounds + 'r)').join('  '));
  require('fs').writeFileSync(path.join(D, 'rebuild/perf-audit/c5_winrate.json'), JSON.stringify(results, null, 1));
}
next();
