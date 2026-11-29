// (28.11, Scenario Lab — владелец: «карточка и картинка — не доказательство; каждый сценарий должен реально воспроизводить ситуацию»)
// Проверка КАЖДОГО запускаемого сценария лаборатории на каждой карте, в ядре игры (tools/node/core_run.js), тем же путём, что кнопка
// «Запустить» (view/lab.js labRun): закрепить план (розыгрыш T / расстановка CT, если карточка их закрепляет), играть раунды 1…R, пока
// не возникнет событие карточки (labSit, engine/debug/lab-rec.js). Сценарии: тактические — из данных карты (view/lab-tactics.js labTacCats,
// тот же код, что в меню); механики — 117 семейств каталога (rebuild/gen/scenario_catalog.json, поле sit). Для каждого — нашлось ли событие
// (seed, раунд, секунда), запущен ли именно закреплённый план (тактика / расстановка в раунде события), время. «Не возникло» на трёх seed —
// не поломка игры, а сценарий без подтверждения: так и пишется. Выход: rebuild/gen/scenario_coverage.json и .md.
// Запуск: node tools/lab/coverage.js [--maps=mirage,ancient] [--seeds=3,7,11] [--rounds=8] [--par=4] [--only=tac:execA]
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
const ROOT = path.resolve(__dirname, '..', '..'), A = process.argv.slice(2), opt = (n, d) => { const a = A.find(x => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const OUT = path.resolve(opt('out-dir', path.join(ROOT, 'rebuild', 'gen'))); fs.mkdirSync(OUT, {recursive: true});
const MAPS = opt('maps', 'mirage,ancient').split(','), SEEDS = opt('seeds', '3,7,11').split(',').map(Number), ROUNDS = +opt('rounds', 8), PAR = +opt('par', Math.min(4, os.cpus().length));
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'gen', 'scenario_catalog.json'), 'utf8')), PY = process.platform === 'win32' ? 'python' : 'python3';
const TACJS = path.join(ROOT, 'view', 'lab-tactics.js'), cores = {}, OV = JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'scenario-lab', 'owner_view.json'), 'utf8'));
for (const m of MAPS) { cores[m] = path.join(os.tmpdir(), 'simlab-cov-' + m + '.js'); cp.execFileSync(PY, [path.join(ROOT, 'tools', 'node', 'core_build.py'), '--map', m, cores[m]], { cwd: ROOT, stdio: 'ignore' }); }
// дочерний процесс: list — сценарии карты; run — пачка сценариев по очереди (своё ядро, своя память)
const CHILD = `const fs = require('fs'), [mode, core, arg] = process.argv.slice(2), EV = require(${JSON.stringify(path.join(ROOT, 'tools', 'node', 'core_run.js'))}).load(core);
EV('(function(){ var LABV = {tacCache: {}}; ' + fs.readFileSync(${JSON.stringify(TACJS)}, 'utf8') + '; globalThis.__labTacCats = labTacCats; globalThis.__labMechanicPlan = labMechanicPlan; })(); 1');   // тот же код разделов, что в меню
if(mode === 'list'){
  const tac = JSON.parse(EV('JSON.stringify(__labTacCats().map(function(c){ return c.items.map(function(o){ return {id: o.id, cat: c.title, title: o.title, sit: o.sit, cfg: o.cfg}; }); }).reduce(function(a, b){ return a.concat(b); }, []))'));
  const cards = JSON.parse(fs.readFileSync(${JSON.stringify(path.join(ROOT, 'rebuild', 'gen', 'scenario_catalog.json'))}, 'utf8')).cards;
  const plans = Object.fromEntries(cards.map(c => [c.id, EV('__labMechanicPlan(' + JSON.stringify(c) + ')')]));
  console.log(JSON.stringify({tac, plans})); }
// (29.11, третья партия §6/F) классы результата — 8: возникло / не возникло / решение зарегистрировано / исполнение /
// обоснованный отказ / нарушение подтверждено / недостаточно данных / техническая ошибка. После появления ситуации раунд
// доигрывается до конца; этапы контракта (CONTRACTS.json, поля в карточках каталога) ищутся по labEvList — тем же
// построителем, что консоль. Формат результатов версионируется хэшем контрактов: старый файл с другим hash не смешивать.
else { const J = JSON.parse(fs.readFileSync(arg, 'utf8')), out = [];
  for (const it of J.items) { let r = null; const t0 = Date.now();
    for (const seed of J.seeds) {
      r = JSON.parse(EV('(function(){ labSet(' + JSON.stringify({tTac: it.cfg.tTac || null, ctSetup: it.cfg.ctSetup || null, strict: false}) + '); freshMatch(' + seed + '); var rec = -1, st = ' + JSON.stringify(it.sit) + ', hit = false;' +
        'while(tick < 3000000){ if(rec !== roundNum){ if(roundNum > ' + J.rounds + ') break; if(hit) break; labRecStart({}); rec = roundNum; } if(!hit && labStartReached(st)){ hit = true; } stepTick(); labRecTick(); }' +
        'var V = {seed: ' + seed + ', hit: hit, round: roundNum, sec: null, tac: null, ct: null, cls: "не возникло", stages: []};' +
        'if(hit){ V.sec = Math.round((tick - LABREC.t0)/TICK_HZ); var T = teamTac && teamTac.T; V.tac = T && T.tac ? T.tac.id : null;' +
        '  V.ct = typeof CTSET_DBG !== "undefined" && CTSET_DBG && CTSET_DBG.round === roundNum ? CTSET_DBG.pick : null;' +
        '  var K = ' + JSON.stringify(it.contract || null) + ';' +
        '  if(!K || !K.stages){ V.cls = "недостаточно данных"; }' +
        '  else { var rows = labEvList(LABREC, K);' +
        '    var has = function(nm){ return rows.some(function(row){ return row.stages && row.stages.indexOf(nm) >= 0; }); };' +
        '    var viol = rows.some(function(row){ return row.cls === "bad"; });' +
        '    var rej = rows.some(function(row){ return row.k === "blocked"; });' +
        '    var dec = K.stages.filter(function(s){ return /^решение/.test(s.name); });' +
        '    var exe = K.stages.filter(function(s){ return /^исполнение|раскрытие|бросок|дефуз|плант|перезарядка/.test(s.name); });' +
        '    var decAll = dec.length > 0 && dec.every(has);' +
        '    var exeAll = exe.length > 0 && exe.every(has);' +
        '    V.stages = K.stages.map(function(s){ return s.name + (has(s.name) ? " ✓" : " ✗"); });' +
        '    V.cls = viol ? "нарушение подтверждено" : (!decAll && !exeAll) ? "возникло, решение не зарегистрировано" : (exeAll ? "исполнение" : rej ? "обоснованный отказ" : "возникло, исполнение неполное");' +
        '    if(rej && !exeAll && !decAll) V.cls = "обоснованный отказ"; }' +
        '  labRecStop("natural"); }' +
        'labSet(null); return JSON.stringify(V); })()'));
      if (r.hit) break; }
    r.ms = Date.now() - t0; r.id = it.id; out.push(r); }
  console.log(JSON.stringify(out)); }`;
const CH = path.join(os.tmpdir(), 'simlab-cov-child.js'); fs.writeFileSync(CH, CHILD);
const run = (args) => new Promise(res => { const p = cp.spawn('node', [CH].concat(args)); let o = '', e = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d); p.on('close', c => res({ c, o, e })); });
(async () => {
  const rows = [], t00 = Date.now();
  for (const m of MAPS) {
    const L = await run(['list', cores[m]]); if (L.c) { console.error(L.e.slice(-800)); process.exit(2); }
    const listed = JSON.parse(L.o.trim().split('\n').pop());
    const tac = listed.tac.map(x => Object.assign(x, { sec: 'Тактика', map: m }));
    const mech = CAT.cards.filter(c => c.sit && (!c.maps.length || c.maps.includes(m))).map(c => {
      const p = listed.plans[c.id];
      return { id: c.id, cat: OV.groups.filter(g => g.cards.includes(c.id)).map(g => g.title).join(', '), title: c.title, sit: p.sit, cfg: p.cfg, contract: c.contract || null, sec: 'Механики', map: m };
    }).filter(c => c.sit);
    let items = tac.concat(mech); if (opt('only')) items = items.filter(x => x.id.startsWith(opt('only')));
    const parts = Array.from({ length: PAR }, () => []); items.forEach((x, i) => parts[i % PAR].push(x));
    const res = await Promise.all(parts.filter(p => p.length).map((p, i) => { const f = path.join(os.tmpdir(), 'simlab-cov-' + m + '-' + i + '.json'); fs.writeFileSync(f, JSON.stringify({ items: p, seeds: SEEDS, rounds: ROUNDS })); return run(['run', cores[m], f]); }));
    const by = {}; res.forEach(r => { if (r.c) console.error(r.e.slice(-600)); try { JSON.parse(r.o.trim().split('\n').pop()).forEach(x => by[x.id] = x); } catch (e) {} });
    items.forEach(x => { const r = by[x.id] || null, fixT = x.cfg.tTac || null, fixC = x.cfg.ctSetup || null;
      const plan = !r || !r.hit ? null : (fixT && r.tac !== fixT) ? 'НЕ ТОТ РОЗЫГРЫШ: ' + r.tac : (fixC && r.ct !== fixC) ? 'НЕ ТА РАССТАНОВКА: ' + r.ct : (fixT || fixC) ? 'план тот' : 'план не закреплён';
      rows.push({ map: m, sec: x.sec, cat: x.cat, id: x.id, title: x.title, sit: x.sit, fix: fixT || fixC || null, ok: !!r && r.hit && !/^НЕ /.test(plan), hit: !!r && r.hit, cls: r && r.cls, stages: r && r.stages, seed: r && r.seed, round: r && r.round, sec_: r && r.sec, plan, ms: r && r.ms, err: !r }); });
    process.stderr.write(m + ': ' + items.length + ' сценариев\n');
  }
  const n = f => rows.filter(f).length, sum = { total: rows.length, ok: n(x => x.ok), notReached: n(x => !x.hit && !x.err), wrongPlan: n(x => x.hit && !x.ok), errors: n(x => x.err), seeds: SEEDS, rounds: ROUNDS, min: Math.round((Date.now() - t00) / 60000) };
  const byCls = {}; rows.forEach(x => { if (x.err) return; const c = x.cls || (x.hit ? 'возникло (без контракта)' : 'не возникло'); byCls[c] = (byCls[c] || 0) + 1; });
  let hash = 2166136261; const ct = fs.existsSync(path.join(ROOT, 'rebuild', 'scenario-lab', 'CONTRACTS.json')) ? fs.readFileSync(path.join(ROOT, 'rebuild', 'scenario-lab', 'CONTRACTS.json'), 'utf8') : '';
  for (let i = 0; i < ct.length; i++) { hash ^= ct.charCodeAt(i); hash = Math.imul(hash, 16777315) >>> 0; }
  fs.writeFileSync(path.join(OUT, 'scenario_coverage.json'), JSON.stringify({ at: new Date().toISOString(), contractHash: (hash >>> 0).toString(36), sum, classes: byCls, rows }, null, 1) + '\n');
  const md = ['# Проверка сценариев лаборатории в игре (производный: tools/lab/coverage.js)', '',
    'Каждый сценарий запущен тем же путём, что кнопка «Запустить»: план закреплён (если карточка его закрепляет), раунды 1–' + ROUNDS + ', seed ' + SEEDS.join(' / ') + ' по очереди, пока не возникнет событие карточки.', '',
    '**Итог:** сценариев ' + sum.total + ' · событие возникло и план тот: ' + sum.ok + ' · не возникло ни на одном seed: ' + sum.notReached + ' · не тот план: ' + sum.wrongPlan + ' · ошибки запуска: ' + sum.errors, '',
    '| карта | раздел | категория | сценарий | событие | итог | seed · раунд · с | план |', '|---|---|---|---|---|---|---|---|',
    ...rows.map(x => '| ' + x.map + ' | ' + x.sec + ' | ' + (x.cat || '') + ' | ' + (x.sec === 'Механики' ? x.id + ' ' : '') + String(x.title).replace(/\|/g, '/') + ' | ' + x.sit + ' | ' + (x.err ? '**ошибка запуска**' : x.ok ? 'да' : x.hit ? '**план не тот**' : '**не возникло**') + ' | ' + (x.hit ? x.seed + ' · ' + x.round + ' · ' + x.sec_ : '—') + ' | ' + (x.plan || '—') + ' |')];
  fs.writeFileSync(path.join(OUT, 'scenario_coverage.md'), md.join('\n') + '\n');
  console.log(md[4]);
})();
