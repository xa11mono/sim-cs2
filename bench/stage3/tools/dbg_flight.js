const path = require('path');
const K = require('../jsopt/kernels.js');
const MAP = (process.argv[2] || 'ancient').toLowerCase();
const DIR = path.resolve(__dirname, '../data', MAP);
const M = K.readBundle(DIR);
K.initBuckets(M); K.initNade(M); K.initNav(M);
const idx = parseInt(process.argv[3] || '0', 10);
const rec = Array.from(M.throwRec.subarray(idx * 11, idx * 11 + 11));
const type = K.TYPE[M.throwType[idx]];
const trace = (A, B, r) => K.traceM(M, A, B, r);
const L = K.nadeLaunch({ pos: [rec[0], rec[1], rec[2]], yaw: rec[3], pitch: rec[4], strength: rec[5], duck: rec[6] === 1, vel: [rec[7], rec[8], rec[9]], jump: rec[10] === 1, trace });
console.log('L', L.p.map((v) => v.toFixed(12)).join(','), '|', L.v.map((v) => v.toFixed(12)).join(','));
const st = { type, molly: type === 'molly', p: L.p.slice(), v: L.v.slice(), t: 0, rest: false, bounces: [], how: null };
for (let k = 0; k < 400; k++) {
  const done = K.nadeStep(st, trace);
  console.log(k, 't=' + st.t.toFixed(12), 'p=' + st.p.map((v) => v.toFixed(12)).join(','), 'v=' + st.v.map((v) => v.toFixed(12)).join(','), 'rest=' + st.rest, 'nb=' + st.bounces.length, done || '');
  if (done) break;
}
