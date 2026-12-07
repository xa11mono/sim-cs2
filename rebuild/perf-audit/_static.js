// _static.js — минимальный HTTP-сервер корня проекта для инструментальных прогонов (порт 8791).
// Только чтение файлов; 8080 не трогает. node _static.js [port]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = 'C:\\Projects\\sim-cs2-v647a';
const PORT = +(process.argv[2] || 8791);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream', '.css': 'text/css', '.png': 'image/png', '.wasm': 'application/wasm' };
http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404); res.end('нет'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f).toLowerCase()] || 'application/octet-stream', 'content-length': st.size });
    fs.createReadStream(f).pipe(res);
  });
}).listen(PORT, '127.0.0.1', () => console.log('static: http://127.0.0.1:' + PORT + '/ root=' + ROOT));
