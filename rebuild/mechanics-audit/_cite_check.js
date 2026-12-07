// сверка file:line-ссылок реестра с фактическим деревом
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = 'C:/Projects/sim-cs2-v647a/';
const reg = JSON.parse(fs.readFileSync(ROOT + 'rebuild/mechanics-audit/MECHANICS_REGISTRY.json', 'utf8'));
const cache = {};
function lines(f) { if (!cache[f]) cache[f] = fs.existsSync(ROOT + f) ? fs.readFileSync(ROOT + f, 'utf8').split(/\r?\n/) : null; return cache[f]; }
const problems = [], ok = [];
for (const m of reg.mechanics) {
  if (!m.loc) continue;
  const parts = m.loc.split(/;\s*/);
  for (const p of parts) {
    const mm = /^([\w./\\-]+\.(js|ts)):(.+)$/.exec(p.trim());
    if (!mm) { problems.push([m.id, p, 'формат ссылки']); continue; }
    const file = mm[1].replace(/\\/g, '/'), L = lines(file);
    if (!L) { problems.push([m.id, file, 'ФАЙЛ НЕ НАЙДЕН']); continue; }
    const refs = mm[3].split(/[,\/]/);
    for (let r of refs) {
      r = r.trim(); if (!r) continue;
      const range = /^(\d+)-(\d+)$/.exec(r), one = /^~?(\d+)$/.exec(r);
      let a = range ? +range[1] : one ? +one[1] : NaN, b = range ? +range[2] : a;
      if (isNaN(a)) { problems.push([m.id, file + ':' + r, 'не число']); continue; }
      if (b > L.length) { problems.push([m.id, file + ':' + r, 'СТРОКА ВНЕ ФАЙЛА (len ' + L.length + ')']); continue; }
      const txt = (L[a - 1] || '').trim().slice(0, 70);
      ok.push(m.id + ' ' + file + ':' + r + ' | ' + txt);
    }
  }
}
console.log('OK-ссылок:', ok.length, ' проблем:', problems.length);
problems.forEach(p => console.log('PROBLEM', p.join(' — ')));
fs.writeFileSync(ROOT + '.tmp/audit/cite_check.txt', ok.join('\n'), 'utf8');
