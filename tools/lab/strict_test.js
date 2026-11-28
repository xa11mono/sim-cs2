// (28.11, Scenario Lab — п. 8) Строгий режим и обычные матчи. (1) Обычный матч с кодом лаборатории = матч без неё: отпечаток игры
// ядра с LAB = null на тех же тиках, что ядро ветки без лаборатории (--base=ядро.js; по умолчанию — сравнение с labSet(null) явно).
// (2) Строгий и свободный режим с одной конфигурацией и seed: в свободном переколы применяются, в строгом — ни одного применённого
// стратегического перекола (событий recall нет), каждое предложение записано (blocked), игра доходит до конца раунда.
// Запуск: node tools/lab/strict_test.js [--map=mirage] [--tac=splitA_tetris] [--ct=ctStack_401] [--seeds=3,7,11] [--base=ядро без лаборатории]
'use strict';
const path = require('path'), os = require('os'), cp = require('child_process'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..', '..'), A = process.argv.slice(2), opt = (n, d) => { const a = A.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const MAP = opt('map', 'mirage'), core = path.join(os.tmpdir(), 'simlab-strict-' + MAP + '.js');
cp.execFileSync(process.platform === 'win32' ? 'python' : 'python3', [path.join(ROOT, 'tools', 'node', 'core_build.py'), '--map', MAP, core], { cwd: ROOT, stdio: 'ignore' });
const H = '(function(){ var s = JSON.stringify([score, bots.map(function(b){ return [b.id, b.x, b.y, b.z, b.hp, b.alive, b.facing]; })]), h = 2166136261 >>> 0; for(var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; })()';
const load = c => require(path.join(ROOT, 'tools', 'node', 'core_run.js')).load(c);
const res = [], bad = [];
// (1) обычный матч
const fp = c => { const EV = load(c); EV('freshMatch(3); while(tick < 8000) stepTick(); 1'); return EV(H); };
const a = fp(core), b = opt('base') ? fp(path.resolve(opt('base'))) : null;
res.push('обычный матч (матч 3, 8000 тиков): отпечаток ' + a + (b != null ? (a === b ? ' = ядро без лаборатории' : ' ≠ ЯДРО БЕЗ ЛАБОРАТОРИИ ' + b) : ''));
if (b != null && a !== b) bad.push('обычный матч изменился');
// (2) строгий / свободный
for (const seed of String(opt('seeds', '3,7,11')).split(',').map(Number)) {
  const row = {};
  for (const strict of [false, true]) {
    const EV = load(core);
    EV('labSet(' + JSON.stringify({ tTac: opt('tac', 'splitA_tetris'), ctSetup: opt('ct', 'ctStack_401'), strict }) + '); freshMatch(' + seed + '); labRecStart({}); var __r0 = roundNum; while(roundNum === __r0 && tick < 400000){ stepTick(); labRecTick(); } labRecStop("natural"); 1');
    row[strict ? 'strict' : 'free'] = JSON.parse(EV('JSON.stringify({recall: LABREC.ev.filter(function(e){ return e.k === "recall"; }).map(function(e){ return e.a + ">" + e.v; }), blocked: LABREC.ev.filter(function(e){ return e.k === "blocked"; }).map(function(e){ return e.a + ">" + e.v + " " + e.x; }), end: (roundHist[roundHist.length-1]||{}).winner, tac: (labRecReport()||{}).tactic && labRecReport().tactic.id})'));
  }
  const F = row.free, S = row.strict;
  res.push('seed ' + seed + ': свободный — переколы [' + F.recall.join(', ') + '], раунд ' + F.end + ' · строгий — применено [' + S.recall.join(', ') + '], не применено [' + S.blocked.join('; ') + '], раунд ' + S.end);
  if (S.recall.length) bad.push('seed ' + seed + ': в строгом режиме применён перекол');
  if (F.recall.length && !S.blocked.length) bad.push('seed ' + seed + ': перекол свободного режима в строгом не записан');
  if (!S.end) bad.push('seed ' + seed + ': строгий раунд не закончился');
  if (S.tac !== opt('tac', 'splitA_tetris')) bad.push('seed ' + seed + ': тактика не закреплена');
}
console.log(res.join('\n') + '\n' + (bad.length ? 'НЕ ПРОШЛО: ' + bad.join('; ') : 'строгий режим и обычный матч — да'));
process.exitCode = bad.length ? 1 : 0;
