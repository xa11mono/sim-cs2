const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const M3 = require(path.join(ROOT, 'src/game/035_map3d.js'));
const K = require('../jsopt/kernels.js');
const S = K.readBundle(path.resolve(__dirname, '../data/ancient'));
K.initBuckets(S); K.initNade(S);
const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps/ancient/map3d.json'), 'utf8'));
const M = M3.m3Load(J, M3.zInflate);
M.fill = [];
const R = S.nadeRays;
let hE = 0, hO = 0, both = 0, onlyE = 0, onlyO = 0, fdiff = 0;
for (let i = 0; i < R.length; i += 7) {
  const a = M3.m3NadeTrace(M, [R[i], R[i + 1], R[i + 2]], [R[i + 3], R[i + 4], R[i + 5]], R[i + 6]);
  const b = K.nadeTrace(S, R[i], R[i + 1], R[i + 2], R[i + 3], R[i + 4], R[i + 5], R[i + 6]);
  if (a) hE++; if (b) hO++;
  if (a && b) { both++; if (Math.abs(a.f - b.f) > 1e-9) { fdiff++; if (fdiff < 4) console.log('ray', i / 7, 'f', a.f, b.f, 'prim', a.prim, b.prim); } }
  else if (a) { onlyE++; if (onlyE < 4) console.log('only engine ray', i / 7, JSON.stringify(a)); }
  else if (b) { onlyO++; if (onlyO < 4) console.log('only opt ray', i / 7, JSON.stringify(b)); }
}
console.log('rays', R.length / 7, 'engine hits', hE, 'opt hits', hO, 'both', both, 'onlyE', onlyE, 'onlyO', onlyO, 'f-diff', fdiff);
