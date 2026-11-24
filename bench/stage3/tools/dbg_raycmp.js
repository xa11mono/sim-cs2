const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const M3LIB = require(path.join(ROOT, 'src/game/035_map3d.js'));
const K = require('../jsopt/kernels.js');
const DATA = path.resolve(__dirname, '../data', 'ancient');
const S = K.readBundle(DATA);
K.initBuckets(S); K.initNade(S);
const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps/ancient/map3d.json'), 'utf8'));
const M = M3LIB.m3Load(J, M3LIB.zInflate);
M.fill = [];
const R = S.sightRays;
let bad = 0;
for (let i = 0; i < 20; i++) {
  const o = i * 6;
  const a = M3LIB.m3Line(M, R[o], R[o + 1], R[o + 2], R[o + 3], R[o + 4], R[o + 5], 'sight') ? 0 : 1;
  const b = K.castSight(S, R[o], R[o + 1], R[o + 2], R[o + 3], R[o + 4], R[o + 5]);
  if (a !== b) { bad++; if (bad < 4) console.log('ray', i, 'real', a, 'opt', b, 'A', R[o], R[o + 1], R[o + 2], 'B', R[o + 3], R[o + 4], R[o + 5]); }
}
console.log('bad of 20:', bad);
console.log('W', M.W, S.W, 'cell', M.cell, S.cell, 'unit', M.unit, S.unit, 'X0', M.X0, S.X0, 'Y0', M.Y0, S.Y0);
console.log('tri len', M.triFlag.length, S.nt, 'sight st len', M.sight.st.length, S.st.length);
console.log('st equal', M.sight.st[100], S.st[100], 'lo', M.sight.lo[100], S.lo[100], 'hi', M.sight.hi[100], S.hi[100]);
