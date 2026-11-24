const path = require('path');
const K = require('../jsopt/kernels.js');
const DIR = path.resolve(__dirname, '../data', 'ancient');
const M = K.readBundle(DIR);
K.initBuckets(M); K.initNade(M);
// состояние на тике 105 (из отладочного вывода)
const p = [510.927899, 415.904436, 89.819819];
const v = [33.410288, -36.313007, -180.072719];
const dt = 1 / 64;
const vz1 = v[2] - 320 * dt;
const mv = [v[0] * dt, v[1] * dt, (v[2] + vz1) / 2 * dt];
const B = [p[0] + mv[0], p[1] + mv[1], p[2] + mv[2]];
const h = K.nadeTrace(M, p[0], p[1], p[2], B[0], B[1], B[2], 2);
console.log('B', B.map((x) => x.toFixed(9)).join(','));
console.log('hit', h ? JSON.stringify({ f: h.f, nx: h.nx, ny: h.ny, nz: h.nz, mat: h.mat, prim: h.prim }) : null);
