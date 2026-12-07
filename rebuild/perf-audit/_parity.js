// _parity.js — траекторный отпечаток N матчей на ядре; сравнение двух сборок (v650 vs v651).
// node _parity.js <core.js> [matches 3] [ticks 3000]
'use strict';
const { load } = require('../../tools/node/core_run.js');
const EV = load(process.argv[2]);
const M = +(process.argv[3] || 3), TK = +(process.argv[4] || 3000);
let h = 0;
function mix(x) { h = (h * 131 + (x | 0)) >>> 0; }
for (let s = 1; s <= M; s++) {
  EV(`freshMatch(${s}); while(tick < ${TK}) stepTick();`);
  const st = EV(`JSON.stringify(bots.map(function(b){ return [b.id, Math.round(b.x*8), Math.round(b.y*8), Math.round((b.z||0)*8), b.alive?1:0, Math.round((b.hp||0))]; }))`);
  const arr = JSON.parse(st);
  for (const row of arr) row.forEach(mix);
  const extra = EV('JSON.stringify([roundNum, bomb.state, tick])'); const ex = JSON.parse(extra); ex.forEach(mix);
}
console.log('PARITY', process.argv[2], 'hash=', h, 'endRound=', EV('roundNum'));
