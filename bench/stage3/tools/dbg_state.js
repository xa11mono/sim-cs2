const fs = require('fs');
const M3 = require('../../src/game/035_map3d.js');
const NP = require('../../src/game/385_nades_flight.js');
const K = require('../jsopt/kernels.js');
const S = K.readBundle('bench/stage3/data/ancient');
K.initBuckets(S); K.initNade(S);
const J = JSON.parse(fs.readFileSync('data/maps/ancient/map3d.json', 'utf8'));
const M = M3.m3Load(J, M3.zInflate); M.fill = [];
const trace = (A, B, r) => M3.m3NadeTrace(M, A, B, r);
// сначала лучи взгляда и ход кубика (как в run_js_real), потом броски
const R1 = S.sightRays;
for (let i = 0; i < R1.length; i += 6) M3.m3Line(M, R1[i], R1[i + 1], R1[i + 2], R1[i + 3], R1[i + 4], R1[i + 5], 'sight');
const R2 = S.nadeRays;
for (let i = 0; i < R2.length; i += 7) M3.m3NadeTrace(M, [R2[i], R2[i + 1], R2[i + 2]], [R2[i + 3], R2[i + 4], R2[i + 5]], R2[i + 6]);
const n3 = S.throwRec.length / 11;
const b3 = new Int32Array(n3 * 6);
for (let i = 0; i < n3; i++) {
  const rec = S.throwRec.subarray(i * 11, i * 11 + 11);
  const type = K.TYPE[S.throwType[i]];
  const L = NP.nadeLaunch({ type, pos: [rec[0], rec[1], rec[2]], yaw: rec[3], pitch: rec[4], strength: rec[5], duck: rec[6] === 1, vel: [rec[7], rec[8], rec[9]], jump: rec[10] === 1, spawn: 0 }, trace);
  const fly = NP.nadeFly(type, L.p, L.v, trace);
  b3[i * 6] = K.q6(fly.det[0]); b3[i * 6 + 1] = K.q6(fly.det[1]); b3[i * 6 + 2] = K.q6(fly.det[2]);
  b3[i * 6 + 3] = K.q6(fly.t); b3[i * 6 + 4] = fly.bounces.length; b3[i * 6 + 5] = fly.how ? fly.how.charCodeAt(0) : 0;
}
console.log('sum after prior traces', K.fnv1a(new Uint8Array(b3.buffer)));
