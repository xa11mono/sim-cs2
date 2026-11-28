// (28.11, Scenario Lab S-13) Программный запуск сценария лаборатории — ядро игры в Node (tools/node/core_build.py, то же, что страница без
// показа): условия сценария (labSet: тактика T, расстановка CT, строгий режим), seed = номер матча freshMatch(seed) (вся случайность игры —
// hashRand от раунда и матча), запись — наблюдатель engine/debug/lab-rec.js. Повтор: та же сборка + карта + конфигурация + seed — та же
// запись (детерминизм; проверка — --twice). Конец записи: раунд закончился (по умолчанию — весь раунд с закупки) или --ticks.
// Выход — запись lab-record-v1 (JSON): версия (git SHA, SHA исходника игры MK_BUILD_SHA, dmath), карта, сценарий, конфигурация, seed, начало
// и конец, причина, события таймлайна, итог раунда; вердикта проверки запись не ставит (его ставит разбор: шесть исходов, S-6).
// Запуск: node tools/lab/run.js --map=mirage --seed=3 [--scenario=SL-08-03] [--tac=splitA_tetris] [--ct=ctStack_401] [--strict]
//         [--round=1] [--rounds=1] [--start=buy|setup|execute|contact|plant|clutch] [--ticks=N] [--core=путь.js] [--out=запись.json] [--twice] [--seeds=3,7,11 (серия)]
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os'), crypto = require('crypto');
const ROOT = path.resolve(__dirname, '..', '..'), A = process.argv.slice(2);
const opt = (n, d) => { const a = A.find(x => x === '--' + n || x.startsWith('--' + n + '=')); return a ? (a.includes('=') ? a.slice(a.indexOf('=') + 1) : true) : d; };
const MAP = opt('map', 'mirage'), PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const git = a => { try { return cp.execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim(); } catch (e) { return null; } };
function core() {
  if (opt('core')) return path.resolve(opt('core'));
  const f = path.join(os.tmpdir(), 'simlab-core-' + MAP + '-' + (git(['rev-parse', '--short=12', 'HEAD']) || 'work') + (git(['status', '--porcelain', '--', 'engine', 'src', 'view', 'data', 'rebuild']) ? '-dirty' : '') + '.js');
  if (!fs.existsSync(f) || f.endsWith('-dirty.js')) cp.execFileSync(PY, [path.join(ROOT, 'tools', 'node', 'core_build.py'), '--map', MAP, f], { cwd: ROOT, stdio: 'ignore' });
  return f;
}
function runOnce(corePath, seed) {
  const EV = require(path.join(ROOT, 'tools', 'node', 'core_run.js')).load(corePath);
  const cfg = { tTac: opt('tac', null), ctSetup: opt('ct', null), strict: !!opt('strict', false) };
  const round = +opt('round', 1), rounds = +opt('rounds', 1), ticks = +opt('ticks', 0);
  EV('labSet(' + JSON.stringify(cfg) + '); freshMatch(' + (+seed) + '); 1');
  // до нужного раунда (закупка раунда round — начало записи)
  EV('var __n = 0; while(roundNum < ' + round + ' && __n++ < 2000000) stepTick(); 1');
  EV('labRecStart(' + JSON.stringify({ map: MAP, seed: +seed, cfg }) + '); 1');
  // старт просмотра (--start=buy|setup|execute|contact|plant|clutch): запись идёт с закупки, отметка — тик, когда условие возникло (или не возникло)
  const startAt = EV('var __st = ' + JSON.stringify(opt('start', 'buy')) + ', __r0 = roundNum; while(roundNum === __r0 && !labStartReached(__st)){ stepTick(); labRecTick(); } labStartReached(__st) ? tick : -1');
  const t0 = Date.now();
  const r = JSON.parse(EV('var __r1 = roundNum + ' + rounds + ', __m = matchNum, __lim = ' + (ticks || 0) + ', __s = tick; while(roundNum < __r1 && matchNum === __m && (!__lim || tick - __s < __lim)){ stepTick(); labRecTick(); } ' +
    'labRecStop(roundNum >= __r1 || matchNum !== __m ? "natural" : "ticks"); JSON.stringify({report: labRecReport(), rec: LABREC, hist: roundHist.slice(-' + rounds + '), build: typeof MK_BUILD_SHA !== "undefined" ? MK_BUILD_SHA : null, dmath: typeof MK_DMATH_SHA !== "undefined" ? MK_DMATH_SHA : null, errs: simEvIn.errs || []})'));
  const coreSha = crypto.createHash('sha256').update(fs.readFileSync(corePath)).digest('hex');
  return { schema: 'lab-record-v1', created: new Date().toISOString(),
    version: { git: git(['rev-parse', 'HEAD']), dirty: !!git(['status', '--porcelain', '--', 'engine', 'src', 'view', 'data']), source: r.build, dmath: r.dmath, core: coreSha, node: process.version },
    scenario: opt('scenario', null), map: MAP, seed: +seed, config: { ...cfg, round, rounds, ticks: ticks || null, start: opt('start', 'buy') }, startReached: startAt >= 0 ? startAt : null,
    start: { tick: r.rec.t0, round: r.rec.round0, match: r.rec.match }, end: r.rec.end, events: r.rec.ev, path: r.rec.path, report: r.report, rounds: r.hist, observerErrors: r.errs, ms: Date.now() - t0 };
}
const fp = rec => crypto.createHash('sha256').update(JSON.stringify([rec.events, rec.rounds, rec.end])).digest('hex').slice(0, 16);
(function main() {
  const C = core(), seeds = String(opt('seeds', opt('seed', 3))).split(',').map(Number), out = [];
  for (const s of seeds) {
    const rec = runOnce(C, s); rec.fingerprint = fp(rec);
    if (opt('twice')) { const again = runOnce(C, s); rec.repeat = { fingerprint: fp(again), same: fp(again) === rec.fingerprint }; }
    out.push(rec);
    const R = rec.rounds[rec.rounds.length - 1] || {}, k = n => rec.events.filter(e => e.k === n).length;
    console.log(['seed ' + s, 'тактика ' + (rec.events.find(e => e.k === 'phase' && e.v) || {}).v, 'CT ' + (rec.events.find(e => e.k === 'ctSetup') || {}).a, 'раунд ' + (R.winner || '?') + ' ' + (R.reason || ''),
      'событий ' + rec.events.length + ' (убийств ' + k('kill') + ', бросков ' + k('throw') + ', переколов ' + k('recall') + ', отклонено ' + k('blocked') + ')', 'отпечаток ' + rec.fingerprint + (rec.repeat ? (rec.repeat.same ? ' = повтор' : ' ≠ ПОВТОР') : ''), rec.ms + ' мс'].join(' · '));
  }
  if (opt('out')) fs.writeFileSync(opt('out'), JSON.stringify(out.length === 1 ? out[0] : out));
  if (out.some(r => r.repeat && !r.repeat.same) || out.some(r => r.observerErrors.length)) process.exitCode = 1;
})();
