const fs = require('fs');
const path = require('path');
const K = require('../jsopt/kernels.js');
const M = K.readBundle(path.resolve(__dirname, '../data/ancient'));
K.initNav(M);
const np = M.navPairs.length / 2;
const buf = new Int32Array(np * 66);
for (let i = 0; i < np; i++) {
  const from = M.navPairs[i * 2], to = M.navPairs[i * 2 + 1];
  const r = K.navRoute(M, from, to);
  const d = isFinite(r.d) ? r.d : -1;
  buf[i * 66] = K.q6(d);
  let cur = to;
  for (let q = 1; q < 66; q++) {
    buf[i * 66 + q] = cur;
    if (cur === from || cur < 0) break;
    cur = r.prev[cur];
    if (cur < 0) break;
  }
}
fs.writeFileSync('.tmp/nav_js.bin', Buffer.from(buf.buffer));
console.log('js bytes', buf.buffer.byteLength, 'sum', K.fnv1a(new Uint8Array(buf.buffer)));
