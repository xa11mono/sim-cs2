// _static_v650.js — изолированный HTTP-сервер v650 (порт 8792).
// Раздаёт /.tmp/audit_v650/* из корня .tmp/audit_v650/, а /data/* из scratch/v649-unified/data/.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT_V647 = 'C:\\Projects\\sim-cs2-v647a';
const ROOT_V650 = 'C:\\Projects\\sim-cs2-v647a\\scratch\\v649-unified';
const PORT = +(process.argv[2] || 8792);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.bin': 'application/octet-stream',
  '.css': 'text/css',
  '.png': 'image/png',
  '.wasm': 'application/wasm'
};
http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  let f;
  if (u.startsWith('/.tmp/audit_v650/data/')) {
    f = path.join(ROOT_V650, u.slice('/.tmp/audit_v650'.length));
  } else if (u.startsWith('/.tmp/')) {
    f = path.join(ROOT_V647, u);
  } else if (u.startsWith('/data/')) {
    f = path.join(ROOT_V650, u);
  } else {
    f = path.join(ROOT_V650, u === '/' ? 'index.html' : u);
    if (!fs.existsSync(f)) f = path.join(ROOT_V647, u);
  }
  const abs = path.resolve(f);
  if (!abs.startsWith(ROOT_V647)) { res.writeHead(403); res.end(); return; }
  fs.stat(abs, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, {
      'content-type': MIME[path.extname(abs).toLowerCase()] || 'application/octet-stream',
      'content-length': st.size,
      'cache-control': 'no-cache'
    });
    fs.createReadStream(abs).pipe(res);
  });
}).listen(PORT, '127.0.0.1', () => console.log('static_v650: http://127.0.0.1:' + PORT + '/'));
