// (28.11, Scenario Lab S-14 / S-21) Сравнение записей лаборатории «до / после» (две версии, одна конфигурация и seed) или серий: по каждому
// seed — та же ли игра (отпечаток записи) и, если нет, что изменилось в наблюдениях отчёта (тактика, расстановка, переколы, отклонённые,
// направления групп, броски, плант, исход раунда, концы механики / тактики). Баллов качества нет; закономерно изменившееся развитие раунда
// не подгоняется к исходному. Несовместимые записи (другая карта / конфигурация) — сообщается, а не сравнивается.
// Запуск: node tools/lab/compare.js <до.json> <после.json> [--md=отчёт.md]   (записи tools/lab/run.js --out, одна или массив)
'use strict';
const fs = require('fs'), [a, b] = process.argv.slice(2).filter(x => !x.startsWith('--')), md = (process.argv.find(x => x.startsWith('--md=')) || '').slice(5);
const arr = f => { const d = JSON.parse(fs.readFileSync(f, 'utf8')); return Array.isArray(d) ? d : [d]; };
const A = arr(a), B = arr(b), L = ['# Сравнение записей лаборатории', '', 'до: `' + a + '` (' + (A[0].version.git || '?').slice(0, 10) + ') · после: `' + b + '` (' + (B[0].version.git || '?').slice(0, 10) + ')', ''];
const view = r => { const P = r.report || {}, g = (P.groups || []).map(x => x.roles.join('/') + ': ' + x.players.map(p => p.viaReached).join(', ')).join('; ');
  return { 'тактика': P.tactic && P.tactic.id, 'расстановка CT': P.ctSetup, 'переколы': (P.recalls || []).map(e => e.a + '→' + e.v).join(' ') || 'нет', 'не применены (строгий)': (P.blocked || []).map(e => e.a + '→' + e.v).join(' ') || 'нет',
    'направления групп': g, 'броски T / CT': P.nades ? P.nades.byTeam.T + ' / ' + P.nades.byTeam.CT : '?', 'не использованы': (P.nades && P.nades.unused || []).map(u => u.id + '×' + u.left).join(' ') || 'нет',
    'конец механики': P.ends && P.ends.mechanic ? P.ends.mechanic.what : '—', 'конец тактики': P.ends && P.ends.tactic ? P.ends.tactic.what : '—', 'раунд': P.ends && P.ends.round ? P.ends.round.winner + ' (' + (P.ends.round.reason || '') + ')' : '—' }; };
let same = 0, diff = 0, bad = 0;
for (const x of A) {
  const y = B.find(r => r.seed === x.seed && r.map === x.map);
  if (!y) { L.push('- seed ' + x.seed + ': в «после» нет записи'); bad++; continue; }
  const cx = JSON.stringify(x.config), cy = JSON.stringify(y.config);
  if (cx !== cy) { L.push('- seed ' + x.seed + ': **несовместимо** — разная конфигурация (' + cx + ' / ' + cy + ')'); bad++; continue; }
  if (x.fingerprint === y.fingerprint) { L.push('- seed ' + x.seed + ': игра та же (отпечаток ' + x.fingerprint + ')'); same++; continue; }
  diff++; const vx = view(x), vy = view(y);
  L.push('- seed ' + x.seed + ': **развитие раунда другое** (' + x.fingerprint + ' → ' + y.fingerprint + ')');
  Object.keys(vx).forEach(k => { if (vx[k] !== vy[k]) L.push('  - ' + k + ': ' + vx[k] + ' → **' + vy[k] + '**'); });
  const fk = x.events.find(e => !y.events.some(f => f.t === e.t && f.k === e.k && f.a === e.a && f.v === e.v));
  if (fk) L.push('  - первое расхождение событий: тик ' + fk.t + ' (' + fk.k + ')');
}
L.push('', 'итог: та же игра ' + same + ', другое развитие ' + diff + ', несравнимо ' + bad);
const out = L.join('\n'); console.log(out); if (md) fs.writeFileSync(md, out + '\n');
