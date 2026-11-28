// (28.11, Scenario Lab S-12…S-15, S-20) Библиотека ошибок лаборатории — сторона нейросети. Хранилище: rebuild/lab/issues.json (одно; страница
// показывает его через производный view/lab-issues.js и сливает со своим — localStorage / база страницы; решение владельца — только на
// странице). Описание владельца и исходная запись не меняются; история статусов дополняется.
//   add --record=запись.json --tick=N --text=… [--players=T2,T3] [--from=N --to=N] [--by=нейросеть]   — зарегистрировать эпизод из записи run.js
//                               (наблюдение нейросети: статус «требуется разбор» — не подтверждённая ошибка; отпечаток состояния на тике считается)
//   import <экспорт.json>      — принять экспорт со страницы (новые ошибки, решения и комментарии владельца)
//   list [--status=…] [--scenario=…] [--map=…]      show <id>
//   repro <id> [--core=путь]    — воспроизвести эпизод: та же конфигурация и seed, игра до тика ошибки, отпечаток состояния = записанному?
//   status <id> <статус> [--note=…]   — любой статус, кроме «принято владельцем» / «отклонено владельцем» (их ставит владелец)
//   fix <id> --version=SHA --cause=… --level=E0…E3 --summary=… --checks=… [--limits=…]   — исправление и разбор → «ожидает проверки владельцем»
//   ab <id> --A=3,7 --B=11,13 [--note=…]   — наборы A (ошибочные эпизоды) / B (похожие правильные): seed той же конфигурации
//   run-ab <id> [--core=путь]  — прогнать A и B на текущей версии → rebuild/lab/evidence/<id>/<A|B>-<версия>.json (сравнение: tools/lab/compare.js)
//   pages <id> [--out=папка]   — страницы обеих версий (запись — record.git, исправление — fix.version) для полного просмотра (публикация)
//   urls <id> --before=URL --after=URL   — ссылки опубликованных страниц версий → карточка ошибки на странице
//   report                      — по статусам, сценариям, механикам; повторно возникшие; ожидают владельца
//   view                        — пересобрать view/lab-issues.js (делают import / status / fix сами)
'use strict';
const fs = require('fs'), path = require('path'), cp = require('child_process'), os = require('os');
const ROOT = path.resolve(__dirname, '..', '..'), F = path.join(ROOT, 'rebuild', 'lab', 'issues.json'), VIEW = path.join(ROOT, 'view', 'lab-issues.js');
const A = process.argv.slice(2), cmd = A[0], pos = A.filter(a => !a.startsWith('--')).slice(1), opt = (n, d) => { const a = A.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const STATUSES = ['новая', 'требуется разбор', 'недостаточно данных', 'причина подтверждена', 'исправление в работе', 'исправление реализовано', 'автоматические проверки выполнены',
  'ожидает проверки владельцем', 'принято владельцем', 'отклонено владельцем', 'повторное возникновение', 'архив'], OWNER_ONLY = ['принято владельцем', 'отклонено владельцем'];
const load = () => fs.existsSync(F) ? JSON.parse(fs.readFileSync(F, 'utf8')) : { schema: 'lab-issues-v1', issues: [] };
function save(D) {
  fs.mkdirSync(path.dirname(F), { recursive: true }); fs.writeFileSync(F, JSON.stringify(D, null, 1) + '\n');
  // для страницы — без событий записи (их хватает в хранилище страницы; репозиторий держит полную запись)
  const slim = D.issues.map(x => ({ ...x, record: { ...x.record, events: undefined } }));
  fs.writeFileSync(VIEW, '// [хозяева: —] (Scenario Lab) ошибки из репозитория (разбор, исправление, история) — ПРОИЗВОДНЫЙ: node tools/lab/issues.js view\nvar LAB_REPO_ISSUES = ' + JSON.stringify(slim) + ';\n');
}
const find = (D, id) => { const x = D.issues.find(i => i.id === id); if (!x) { console.error('нет ошибки ' + id); process.exit(2); } return x; };
const hist = (x, status, by, note) => { x.status = status; x.history.push({ t: Date.now(), status, by, note: note || '' }); };
const D = load();
function stateFp(map, rec, at) {
  const PY = process.platform === 'win32' ? 'python' : 'python3', core = opt('core') || path.join(os.tmpdir(), 'simlab-repro-' + map + '.js');
  if (!opt('core')) cp.execFileSync(PY, [path.join(ROOT, 'tools', 'node', 'core_build.py'), '--map', map, core], { cwd: ROOT, stdio: 'ignore' });
  const EV = require(path.join(ROOT, 'tools', 'node', 'core_run.js')).load(path.resolve(core));
  EV('labSet(' + JSON.stringify({ tTac: rec.config.tTac, ctSetup: rec.config.ctSetup, strict: rec.config.strict }) + '); freshMatch(' + rec.seed + '); var __n = 0; while(tick < ' + at + ' && __n++ < 3000000) stepTick(); 1');
  return { fp: EV('(function(){ var s = JSON.stringify([score, bots.map(function(b){ return [b.id, b.x, b.y, b.z, b.hp, b.alive, b.facing]; })]), h = 2166136261 >>> 0; for(var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; })()'), build: EV('typeof MK_BUILD_SHA !== "undefined" ? MK_BUILD_SHA : null') };
}
if (cmd === 'add') {
  const rec = JSON.parse(fs.readFileSync(opt('record'), 'utf8')), at = +opt('tick'), now = Date.now(), st = stateFp(rec.map, rec, at), by = opt('by', 'нейросеть');
  const x = { id: 'LI-' + now.toString(36), created: now, scenario: rec.scenario || opt('scenario') || null, map: rec.map.charAt(0).toUpperCase() + rec.map.slice(1), text: opt('text'), kind: opt('from') ? 'range' : 'moment',
    at: opt('from') ? { from: +opt('from'), to: +opt('to') } : { tick: at }, players: String(opt('players', '')).split(',').filter(Boolean),
    record: { seed: rec.seed, cfg: { tTac: rec.config.tTac, ctSetup: rec.config.ctSetup, strict: !!rec.config.strict, round: rec.config.round, start: rec.config.start || 'buy' }, build: st.build, git: rec.version.git, match: rec.start.match, round: rec.start.round, t0: rec.start.tick, end: rec.end, events: rec.events },
    state: { tick: at, fp: st.fp }, status: 'требуется разбор', history: [{ t: now, status: 'новая', by, note: 'найдено в записи лаборатории' }, { t: now + 1, status: 'требуется разбор', by, note: 'наблюдение, не подтверждённая ошибка: нужен причинный разбор' }], comments: [], links: [] };
  D.issues.push(x); save(D); console.log(x.id + ' зарегистрирована (' + x.status + '), отпечаток на тике ' + at + ': ' + st.fp);
} else if (cmd === 'import') {
  const E = JSON.parse(fs.readFileSync(pos[0], 'utf8')); let n = 0, u = 0;
  for (const x of E.issues || []) { const y = D.issues.find(i => i.id === x.id);
    if (!y) { D.issues.push(x); n++; continue; }
    // описание и запись — как были; история и комментарии — объединить (решения владельца приходят отсюда)
    for (const h of x.history || []) if (!y.history.some(k => k.t === h.t && k.status === h.status)) { y.history.push(h); u++; }
    for (const c of x.comments || []) if (!y.comments.some(k => k.t === c.t)) { y.comments.push(c); u++; }
    y.history.sort((a, b) => a.t - b.t); y.status = y.history[y.history.length - 1].status; y.links = [...new Set([...(y.links || []), ...(x.links || [])])]; }
  save(D); console.log('новых ошибок ' + n + ', обновлений истории / комментариев ' + u);
} else if (cmd === 'list') {
  D.issues.filter(x => (!opt('status') || x.status === opt('status')) && (!opt('scenario') || x.scenario === opt('scenario')) && (!opt('map') || (x.map || '').toLowerCase() === opt('map')))
    .forEach(x => console.log([x.id, x.status, x.map, x.scenario || '—', 'seed ' + x.record.seed, x.at.tick != null ? 'тик ' + x.at.tick : 'тики ' + x.at.from + '–' + x.at.to, x.text.slice(0, 90)].join(' · ')));
} else if (cmd === 'show') { console.log(JSON.stringify({ ...find(D, pos[0]), record: { ...find(D, pos[0]).record, events: '(' + (find(D, pos[0]).record.events || []).length + ' событий)' } }, null, 1)); }
else if (cmd === 'repro') {
  const x = find(D, pos[0]), map = (x.map || 'mirage').toLowerCase(), PY = process.platform === 'win32' ? 'python' : 'python3';
  let core = opt('core'); if (!core) { core = path.join(os.tmpdir(), 'simlab-repro-' + map + '.js'); cp.execFileSync(PY, [path.join(ROOT, 'tools', 'node', 'core_build.py'), '--map', map, core], { cwd: ROOT, stdio: 'ignore' }); }
  const EV = require(path.join(ROOT, 'tools', 'node', 'core_run.js')).load(path.resolve(core)), at = x.state ? x.state.tick : (x.at.tick != null ? x.at.tick : x.at.from);
  const src = EV('typeof MK_BUILD_SHA !== "undefined" ? MK_BUILD_SHA : null');
  EV('labSet(' + JSON.stringify({ tTac: x.record.cfg.tTac, ctSetup: x.record.cfg.ctSetup, strict: x.record.cfg.strict }) + '); freshMatch(' + x.record.seed + '); var __n = 0; while(tick < ' + at + ' && __n++ < 3000000) stepTick(); 1');
  const fp = EV('(function(){ var s = JSON.stringify([score, bots.map(function(b){ return [b.id, b.x, b.y, b.z, b.hp, b.alive, b.facing]; })]), h = 2166136261 >>> 0; for(var i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; })()');
  const same = x.state && x.state.fp === fp, sameBuild = !x.record.build || x.record.build === src;
  console.log((same ? 'ВОСПРОИЗВЕДЕНО ТОЧНО' : 'НЕ СОВПАДАЕТ') + ': тик ' + at + ', отпечаток ' + fp + (x.state ? ' (записан ' + x.state.fp + ')' : '') + ' · сборка ' + (sameBuild ? 'та же' : 'другая (' + (src || '?').slice(0, 12) + ' ≠ ' + (x.record.build || '?').slice(0, 12) + ') — эпизод той версии: tools/marks/mark_build.js --src=' + (x.record.build || '').slice(0, 16)));
  process.exitCode = same ? 0 : 1;
} else if (cmd === 'status') {
  const x = find(D, pos[0]), st = pos[1];
  if (STATUSES.indexOf(st) < 0) { console.error('статус: ' + STATUSES.join(' | ')); process.exit(2); }
  if (OWNER_ONLY.indexOf(st) >= 0) { console.error('«' + st + '» ставит только владелец (кнопка на странице)'); process.exit(2); }
  hist(x, st, 'нейросеть', opt('note')); save(D); console.log(x.id + ' → ' + st);
} else if (cmd === 'fix') {
  const x = find(D, pos[0]); for (const k of ['version', 'cause', 'level', 'summary', 'checks']) if (!opt(k)) { console.error('нужно --' + k); process.exit(2); }
  x.analysis = { cause: opt('cause'), level: opt('level'), at: Date.now() };
  x.fix = { version: opt('version'), summary: opt('summary'), checks: opt('checks'), limits: opt('limits', ''), cfg: x.record.cfg, seed: x.record.seed, at: Date.now() };
  hist(x, 'ожидает проверки владельцем', 'нейросеть', 'исправление ' + opt('version').slice(0, 10) + ': ' + opt('summary')); save(D); console.log(x.id + ' → ожидает проверки владельцем');
} else if (cmd === 'ab') {
  const x = find(D, pos[0]), seeds = k => String(opt(k, '')).split(',').filter(Boolean).map(Number);
  x.ab = { A: seeds('A'), B: seeds('B'), note: opt('note', ''), at: Date.now() }; save(D); console.log(x.id + ': A ' + x.ab.A.join(',') + ' · B ' + x.ab.B.join(','));
} else if (cmd === 'run-ab') {
  const x = find(D, pos[0]); if (!x.ab) { console.error('нет наборов: issues.js ab ' + x.id + ' --A=… --B=…'); process.exit(2); }
  const ver = (cp.execFileSync('git', ['rev-parse', '--short=10', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }) || '').trim(), dir = path.join(ROOT, 'rebuild', 'lab', 'evidence', x.id); fs.mkdirSync(dir, { recursive: true });
  const c = x.record.cfg, base = ['--map=' + (x.map || 'mirage').toLowerCase(), '--scenario=' + (x.scenario || ''), '--round=' + (x.record.round || 1)].concat(c.tTac ? ['--tac=' + c.tTac] : [], c.ctSetup ? ['--ct=' + c.ctSetup] : [], c.strict ? ['--strict'] : [], opt('core') ? ['--core=' + opt('core')] : []);
  for (const k of ['A', 'B']) { if (!x.ab[k].length) continue; const f = path.join(dir, k + '-' + ver + '.json');
    cp.execFileSync('node', [path.join(__dirname, 'run.js')].concat(base, ['--seeds=' + x.ab[k].join(','), '--out=' + f]), { cwd: ROOT, stdio: 'inherit' }); console.log(k + ' → ' + path.relative(ROOT, f)); }
} else if (cmd === 'pages') {
  const x = find(D, pos[0]), map = (x.map || 'mirage').toLowerCase(), out = path.resolve(opt('out', path.join(os.tmpdir(), 'lab-pages-' + x.id))), PY = process.platform === 'win32' ? 'python' : 'python3'; fs.mkdirSync(out, { recursive: true });
  for (const [k, rev] of [['before', x.record.git], ['after', x.fix && x.fix.version]]) { if (!rev) { console.log(k + ': нет версии'); continue; }
    const w = path.join(os.tmpdir(), 'labpg-' + k + '-' + process.pid); cp.execFileSync('git', ['-c', 'core.autocrlf=false', 'worktree', 'add', '--quiet', '--detach', w, rev], { cwd: ROOT });
    try { try { fs.symlinkSync(path.join(ROOT, 'tools', 'rebuild', 'node_modules'), path.join(w, 'tools', 'rebuild', 'node_modules'), 'junction'); } catch (e) {}
      if (!fs.existsSync(path.join(w, 'view', 'lab.js'))) { console.log(k + ': в версии ' + rev.slice(0, 10) + ' лаборатории нет — открыть эпизод можно только по seed (без закрепления)'); }
      cp.execFileSync(PY, [path.join(w, 'src', 'mkpub.py'), '--map', map], { cwd: w, stdio: 'ignore' }); fs.copyFileSync(path.join(w, map + '-radar.html'), path.join(out, k + '-' + map + '.html'));
      console.log(k + ' (' + rev.slice(0, 10) + ') → ' + path.join(out, k + '-' + map + '.html')); }
    finally { cp.execFileSync('git', ['worktree', 'remove', '--force', w], { cwd: ROOT }); } }
} else if (cmd === 'urls') {
  const x = find(D, pos[0]); x.fix = x.fix || {}; if (opt('before')) x.fix.beforeUrl = opt('before'); if (opt('after')) x.fix.afterUrl = opt('after'); save(D); console.log(x.id + ': ссылки версий сохранены');
} else if (cmd === 'report') {
  const by = {}; D.issues.forEach(x => { by[x.status] = (by[x.status] || 0) + 1; });
  const sc = {}; D.issues.forEach(x => { const k = x.scenario || '—'; sc[k] = sc[k] || { open: 0, wait: 0, ok: 0, again: 0 }; if (x.status === 'ожидает проверки владельцем') sc[k].wait++; else if (x.status === 'принято владельцем') sc[k].ok++; else if (x.status !== 'отклонено владельцем' && x.status !== 'архив') sc[k].open++; if (x.history.some(h => h.status === 'повторное возникновение')) sc[k].again++; });
  console.log('ошибок ' + D.issues.length + ' · по статусам: ' + (Object.entries(by).map(([k, v]) => k + ' ' + v).join(', ') || 'нет'));
  Object.entries(sc).forEach(([k, v]) => console.log('  ' + k + ': открыто ' + v.open + ', ждёт владельца ' + v.wait + ', принято ' + v.ok + (v.again ? ', повторно возникали ' + v.again : '')));
  console.log('причины подтверждены: ' + D.issues.filter(x => x.analysis).length + ' (доказанность: ' + D.issues.filter(x => x.analysis).map(x => x.id + ' ' + x.analysis.level).join(', ') + ')');
} else if (cmd === 'view') { save(D); console.log('view/lab-issues.js: ошибок ' + D.issues.length); }
else { console.error('команды: add import list show repro status fix ab run-ab pages urls report view'); process.exit(2); }
