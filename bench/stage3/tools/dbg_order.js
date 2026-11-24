const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '../../..');
const M3 = require(path.join(ROOT, 'src/game/035_map3d.js'));
const NP = require(path.join(ROOT, 'src/game/385_nades_flight.js'));
const K = require('../jsopt/kernels.js');
const S = K.readBundle(path.resolve(__dirname, '../data/ancient'));
K.initBuckets(S); K.initNade(S);
const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps/ancient/map3d.json'), 'utf8'));

function load() { const M = M3.m3Load(J, M3.zInflate); M.fill = []; return M; }

function runThrows(M, prep) {
  const trace = (A, B, r) => M3.m3NadeTrace(M, A, B, r || 0);
  if (prep) {
    const R1 = S.sightRays;
    for (let i = 0; i < R1.length; i += 6) M3.m3Line(M, R1[i], R1[i + 1], R1[i + 2], R1[i + 3], R1[i + 4], R1[i + 5], 'sight');
    const R2 = S.nadeRays;
    for (let i = 0; i < R2.length; i += 7) M3.m3NadeTrace(M, [R2[i], R2[i + 1], R2[i + 2]], [R2[i + 3], R2[i + 4], R2[i + 5]], R2[i + 6]);
  }
  const n3 = S.throwRec.length / 11, b3 = new Int32Array(n3 * 6);
  for (let i = 0; i < n3; i++) {
    const rec = S.throwRec.subarray(i * 11, i * 11 + 11);
    const type = K.TYPE[S.throwType[i]];
    const L = NP.nadeLaunch({ type, pos: [rec[0], rec[1], rec[2]], yaw: rec[3], pitch: rec[4], strength: rec[5], duck: rec[6] === 1, vel: [rec[7], rec[8], rec[9]], jump: rec[10] === 1, spawn: 0 }, trace);
    const fly = NP.nadeFly(type, L.p, L.v, trace);
    b3[i * 6] = K.q6(fly.det[0]); b3[i * 6 + 1] = K.q6(fly.det[1]); b3[i * 6 + 2] = K.q6(fly.det[2]);
    b3[i * 6 + 3] = K.q6(fly.t); b3[i * 6 + 4] = fly.bounces.length; b3[i * 6 + 5] = fly.how ? fly.how.charCodeAt(0) : 0;
  }
  return K.fnv1a(new Uint8Array(b3.buffer));
}

console.log('fresh M :', runThrows(load(), false));
console.log('after   :', runThrows(load(), true));
