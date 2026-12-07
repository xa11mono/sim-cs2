// _wr.js — win-rate одного матча (отдельный процесс на матч — правило чистого старта).
// node _wr.js <core.js> <match> [maxTicks 16000]
'use strict';
const { load } = require('../../tools/node/core_run.js');
const EV = load(process.argv[2]);
const M = +(process.argv[3] || 1), TK = +(process.argv[4] || 16000);
EV(`freshMatch(${M});`);
let guard = 0;
while (guard++ < TK && EV('roundNum') <= 8) EV('stepTick()');
const s = EV('JSON.stringify({score: score, roundNum: roundNum, over: typeof matchOver!=="undefined" ? matchOver : null})');
console.log(JSON.stringify({core: process.argv[2].replace(/\\/g, '/'), match: M, r: JSON.parse(s)}));
