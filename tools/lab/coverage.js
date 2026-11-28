// (28.11, Scenario Lab — проверка 117 семейств) Фактическая работоспособность каждого семейства каталога, раздельно: карточка (поля),
// запуск (ядро игры: seed, старт по умолчанию семейства — достигнут ли, запись есть), диагностика (каналы записи, которые нужны семейству,
// — есть ли они в записи этого запуска), автоматические критерии (готовы / выключены аудитом / только визуально / сцена реестра).
// «Старт не достигнут» — не поломка: условие (плант, клатч…) в этом раунде этого seed не возникло; пробуется следующий раунд (до 3).
// Выход: rebuild/gen/scenario_coverage.json + rebuild/gen/scenario_coverage.md. Запуск: node tools/lab/coverage.js [--seed=3] [--par=4] [--only=SL-08]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..'), A = process.argv.slice(2), opt = (n, d) => { const a = A.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'gen', 'scenario_catalog.json'), 'utf8')), SEED = +opt('seed', 3), PAR = +opt('par', Math.min(4, os.cpus().length));
const PY = process.platform === 'win32' ? 'python' : 'python3', cores = {};
for (const m of ['mirage', 'ancient']) { cores[m] = path.join(os.tmpdir(), 'simlab-cov-' + m + '.js'); cp.execFileSync(PY, [path.join(ROOT, 'tools', 'node', 'core_build.py'), '--map', m, cores[m]], { cwd: ROOT, stdio: 'ignore' }); }
// один запуск семейства — отдельный процесс (своё ядро, своя память): старт по умолчанию, до 3 раундов, пока условие не возникнет; запись — до конца раунда
const child = `const path = require('path'), [core, start, seed] = process.argv.slice(1);
const EV = require(${JSON.stringify(path.join(ROOT, 'tools', 'node', 'core_run.js'))}).load(core), t0 = Date.now();
EV('labSet(null); freshMatch(' + seed + '); labRecStart({}); 1');
const r = JSON.parse(EV('var __hit = -1, __r = 0; for(var __i = 0; __i < 3 && __hit < 0; __i++){ var __r0 = roundNum; while(roundNum === __r0 && tick < 2000000){ stepTick(); labRecTick(); if(__hit < 0 && labStartReached(' + JSON.stringify(start) + ')){ __hit = tick; __r = roundNum; } } if(__hit >= 0) break; }' +
  ' if(__hit >= 0){ var __rr = roundNum; while(roundNum === __rr && tick < 2000000){ stepTick(); labRecTick(); } } labRecStop("natural"); var P = labRecReport();' +
  ' JSON.stringify({hit: __hit, round: __r, ev: LABREC.ev.reduce(function(o, e){ o[e.k] = (o[e.k] || 0) + 1; return o; }, {}), path: Object.keys(LABREC.path).length, start: !!LABREC.start, dlog: typeof DLOG !== "undefined" && Object.keys(DLOG.by || {}).length, errs: (simEvIn.errs || []).length, tac: P && P.tactic && P.tactic.id})'));
r.ms = Date.now() - t0; r.rss = Math.round(process.memoryUsage().rss / 1048576); r.recKB = Math.round(Buffer.byteLength(JSON.stringify(EV('JSON.stringify(LABREC)'))) / 1024); console.log(JSON.stringify(r));`;
const CH = path.join(os.tmpdir(), 'simlab-cov-child.js'); fs.writeFileSync(CH, child);
const cards = CAT.cards.filter(c => !opt('only') || c.id.startsWith(opt('only')));
const runOne = c => new Promise(res => { const map = c.maps.includes('mirage') ? 'mirage' : c.maps[0];
  const p = cp.spawn('node', [CH, cores[map], c.startDefault, String(SEED)]); let out = '', err = ''; p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
  p.on('close', code => { let r = null; try { r = JSON.parse(out.trim().split('\n').pop()); } catch (e) {} res({ c, map, code, r, err: err.slice(-300) }); }); });
(async () => {
  const R = new Array(cards.length); let i = 0;
  await Promise.all(Array.from({ length: PAR }, async () => { while (i < cards.length) { const k = i++; R[k] = await runOne(cards[k]); process.stderr.write('.'); } }));
  const rows = R.map(({ c, map, code, r, err }) => {
    const fields = Object.keys(c.fields).length, launch = !r ? 'ошибка запуска' : r.hit >= 0 ? 'да (раунд ' + r.round + ')' : 'старт «' + c.startDefault + '» не возник за 3 раунда (seed ' + SEED + ')';
    const have = k => !r ? false : k === 'path' ? r.path > 0 : k === 'dlog' ? r.dlog > 0 : k === 'loadout' ? r.start : (r.ev[k] || 0) > 0;
    const diag = c.needs.map(k => k + (have(k) ? ' ✓' : ' —'));
    const auto = c.autoGate.startsWith('нет') ? 'выключены аудитом (на согласовании)' : c.scenes.length ? 'есть сцена реестра: ' + c.scenes.join(', ') : c.state === 'DESIGN_ONLY' ? 'нет (карточка DESIGN_ONLY: критерий описан, не реализован)' : c.state;
    return { id: c.id, title: c.title, map, card: fields + ' полей', launch, ok: !!r && !r.errs && code === 0, diag, auto, ms: r && r.ms, rss: r && r.rss, recKB: r && r.recKB, err: !r ? err : null };
  });
  const n = f => rows.filter(f).length;
  const sum = { cards: rows.length, launched: n(x => /^да/.test(x.launch)), notReached: n(x => /не возник/.test(x.launch)), failed: n(x => !x.ok), diagFull: n(x => x.diag.every(d => /✓/.test(d))), autoReady: n(x => /^есть сцена/.test(x.auto)), autoOff: n(x => /аудит/.test(x.auto)),
    msMax: Math.max(...rows.map(x => x.ms || 0)), rssMax: Math.max(...rows.map(x => x.rss || 0)), recKBMax: Math.max(...rows.map(x => x.recKB || 0)), recKBAvg: Math.round(rows.reduce((s, x) => s + (x.recKB || 0), 0) / rows.length) };
  fs.writeFileSync(path.join(ROOT, 'rebuild', 'gen', 'scenario_coverage.json'), JSON.stringify({ seed: SEED, at: new Date().toISOString(), sum, rows }, null, 1) + '\n');
  const md = ['# Проверка 117 семейств лаборатории (производный: tools/lab/coverage.js, seed ' + SEED + ')', '',
    'карточек ' + sum.cards + ' · запуск со стартом по умолчанию: да ' + sum.launched + ', условие не возникло ' + sum.notReached + ', ошибок исполнения ' + sum.failed + ' · диагностика полная ' + sum.diagFull + ' · автоматические критерии: сцена реестра ' + sum.autoReady + ', выключены аудитом ' + sum.autoOff + ' · запуск до ' + Math.round(sum.msMax / 1000) + ' с, память процесса до ' + sum.rssMax + ' МБ, запись в среднем ' + sum.recKBAvg + ' КБ (до ' + sum.recKBMax + ')', '',
    '| семейство | карта | карточка | запуск | диагностика (нужные каналы) | автоматические критерии |', '|---|---|---|---|---|---|',
    ...rows.map(x => '| ' + x.id + ' ' + x.title.replace(/\|/g, '/') + ' | ' + x.map + ' | ' + x.card + ' | ' + x.launch + (x.ok ? '' : ' **(ошибка)**') + ' | ' + x.diag.join(', ') + ' | ' + x.auto + ' |')];
  fs.writeFileSync(path.join(ROOT, 'rebuild', 'gen', 'scenario_coverage.md'), md.join('\n') + '\n');
  console.log('\n' + md[2]);
})();
