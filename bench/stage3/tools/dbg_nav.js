const path = require('path');
const K = require('../jsopt/kernels.js');
const M = K.readBundle(path.resolve(__dirname, '../data/ancient'));
K.initNav(M);
const np = Math.min(10, M.navPairs.length / 2);
for (let i = 0; i < np; i++) {
  const a = M.navPairs[i * 2], b = M.navPairs[i * 2 + 1];
  const r = K.navRoute(M, a, b);
  console.log(i, a, b, r.d.toFixed(6));
}
console.log('nz', M.navZones.length / 3, 'ne', M.navEdges.length / 5, 'sum off', M.nvOff[M.nvOff.length - 1]);
