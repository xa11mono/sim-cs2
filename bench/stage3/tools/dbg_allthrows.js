const path = require('path');
const K = require('../jsopt/kernels.js');
const MAP = (process.argv[2] || 'ancient').toLowerCase();
const DIR = path.resolve(__dirname, '../data', MAP);
const M = K.readBundle(DIR);
K.initBuckets(M); K.initNade(M); K.initNav(M);
const n = M.throwRec.length / 11;
for (let i = 0; i < n; i++) {
  const r = K.throwFlight(M, M.throwRec.subarray(i * 11, i * 11 + 11), M.throwType[i]);
  console.log(i, r.det.map((v) => v.toFixed(6)).join(','), r.t.toFixed(6), r.nb, r.how || 0);
}
