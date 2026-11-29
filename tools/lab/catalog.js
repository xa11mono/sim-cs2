// (28.11, Scenario Lab S-2) Машинный индекс библиотеки сценариев — из карточек `docs/scenarios/01…15_*.md` (каталог владельца, 117 семейств
// в 15 категориях; исследования DeepSeek). Карточки — единственный источник: индекс производный (`rebuild/gen/scenario_catalog.json`),
// руками не правится. Что добавляется к полям карточки:
//  - audit: приоритет из `docs/scenarios/_CHECK_AUDIT.md` (1 — «Авто» противоречит решению владельца, 2 — порог из головы, 3 — одно
//    действие там, где вариантов несколько, 4 — проектное число как критерий). Карточка с пометкой 1–3 НЕ даёт автоматического вердикта
//    «ошибка» по своему «Авто», пока владелец не утвердит переписанный критерий (карточки не переписаны — решение владельца);
//  - files: механики карточки (`M39 \`280 posPref\``) → новые пути файлов (старый номер 280 → `rebuild/r4_map.json`);
//  - scenes: сцены реестра (`rebuild/scene_registry.json`), названные в карточке; evidence (E0…E3) и статус из поля «Статус».
// Запуск: node tools/lab/catalog.js [--check]   (--check: индекс в git совпадает с карточками — иначе код 1)
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..'), D = path.join(ROOT, 'docs', 'scenarios'), OUT = path.join(ROOT, 'rebuild', 'gen', 'scenario_catalog.json');
const R4 = {}; JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'r4_map.json'), 'utf8')).map.forEach(m => { R4[m.old_id] = m.dir + '/' + m.new; });
const SCENES = new Set(JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'scene_registry.json'), 'utf8')).scenes.map(s => s.id));
const FIELD = { 'Ситуация': 'situation', 'Места и роли': 'roles', 'Старт': 'start', 'Знание': 'knowledge', 'Триггер': 'trigger', 'Варианты': 'variants',
  'Ошибка A': 'errorA', 'Правильно B': 'correctB', 'Авто': 'auto', 'Визуал': 'visual', 'Механики': 'mechanics', 'Числа': 'numbers', 'Статус': 'status' };
// пометки аудита: строки таблиц под «## Приоритет N»
const AUDIT = {}; let prio = 0;
fs.readFileSync(path.join(D, '_CHECK_AUDIT.md'), 'utf8').split('\n').forEach(l => { const m = /^## Приоритет (\d)/.exec(l); if (m) { prio = +m[1]; return; }
  if (prio && /^\| SL-/.test(l)) { const cells = l.split('|').map(x => x.trim()); (cells[1].match(/SL-\d\d-\d\d/g) || []).forEach(id => {
    (AUDIT[id] = AUDIT[id] || []).push({ priority: prio, now: cells[2], why: cells[3], fix: cells[4] }); }); } });
// исходный каталог владельца (Scenario Lab v1, rebuild/scenario-lab/SCENARIO_LAB_CATALOG.json; спецификация — SCENARIO_LAB_SPEC.md): поля
// setup / variants / visual_review / automatic_checks / mechanic_ids / reference_sections — к карточке; ID и группа обязаны совпасть
const ORIG = {}, ORIG_F = path.join(ROOT, 'rebuild', 'scenario-lab', 'SCENARIO_LAB_CATALOG.json');
if (fs.existsSync(ORIG_F)) JSON.parse(fs.readFileSync(ORIG_F, 'utf8')).scenarios.forEach(s => { ORIG[s.id] = s; });
// старт по умолчанию — из поля «Старт» карточек категории (одно определение для страницы и CLI); каналы записи, которые нужны семейству
const START_DEF = { '01': 'contact', '02': 'buy', '03': 'buy', '04': 'contact', '05': 'buy', '06': 'setup', '07': 'buy', '08': 'buy', '09': 'buy', '10': 'plant', '11': 'plant', '12': 'plant', '13': 'buy', '14': 'buy', '15': 'clutch' };
const NEEDS = { '01': ['kill', 'dmg', 'path'], '02': ['path'], '03': ['path', 'dlog'], '04': ['dmg', 'kill'], '05': ['throw', 'det'], '06': ['throw', 'det', 'phase'], '07': ['dlog', 'voice'], '08': ['phase', 'path', 'recall'],
  '09': ['ctSetup', 'path'], '10': ['bomb', 'path'], '11': ['bomb', 'path', 'kill'], '12': ['bomb', 'path'], '13': ['bomb', 'path'], '14': ['loadout'], '15': ['kill', 'path', 'bomb'] };
const OV = JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'scenario-lab', 'owner_view.json'), 'utf8'));   // группы владельца и признаки ситуаций
// (29.11, переработка §4) контракты приоритетных сценариев — этап «возникновение/решение/исполнение/оценка» для консоли и coverage
let CONTRACTS = {}; try { CONTRACTS = JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'scenario-lab', 'CONTRACTS.json'), 'utf8')); } catch (e) {}
const cats = [], cards = [];
for (const f of fs.readdirSync(D).filter(f => /^\d\d_.*\.md$/.test(f)).sort()) {
  const t = fs.readFileSync(path.join(D, f), 'utf8'), cat = { id: f.slice(0, 2), file: 'docs/scenarios/' + f, title: (/^# (.*)$/m.exec(t) || [])[1] || f, cards: [] };
  t.split(/^### /m).slice(1).forEach(block => {
    const head = /^(SL-\d\d-\d\d) — (.*)$/m.exec(block); if (!head) return;
    const c = { id: head[1], category: cat.id, title: head[2].trim(), fields: {} };
    block.split('\n').forEach(l => { const m = /^\| ([^|]+?) \| (.*) \|\s*$/.exec(l); if (m && FIELD[m[1]]) c.fields[FIELD[m[1]]] = m[2].trim(); });
    const st = c.fields.status || '';
    c.state = (/^([A-Z_]{3,})/.exec(st) || [])[1] || 'нет'; c.evidence = (/\bE([0-3])\b/.exec(st) || [])[0] || 'нет';
    c.maps = ['ancient', 'mirage'].filter(m => new RegExp(m, 'i').test(c.fields.situation + ' ' + c.fields.roles)); if (!c.maps.length) c.maps = ['ancient', 'mirage'];
    const mech = c.fields.mechanics || '';
    c.mechanics = [...new Set((mech.match(/\bM\d+\b/g) || []))];
    c.files = [...new Set((mech.match(/`(\d{3}) /g) || []).map(x => x.slice(1, 4)).map(n => R4[n] || ('?' + n)))];
    c.scenes = [...SCENES].filter(s => block.includes(s));
    const o = ORIG[c.id]; c.origin = o ? { setup: o.setup, variants: o.variants, visual: o.visual_review, auto: o.automatic_checks, mechanics: o.mechanic_ids, refs: o.reference_sections, status: o.status, evidence: o.source_evidence_status } : null;
    if (o) c.mechanics = [...new Set(c.mechanics.concat(o.mechanic_ids || []))];
    c.startDefault = START_DEF[cat.id] || 'buy'; c.needs = NEEDS[cat.id] || ['path'];
    c.sit = (CONTRACTS[c.id] && CONTRACTS[c.id].occurrence) || OV.sit[c.id] || null; c.noSit = OV.noSit[c.id] || null; c.launch = (OV.launch || {})[c.id] || null; c.ug = OV.groups.filter(g => g.cards.includes(c.id)).map(g => g.id);
    c.contract = CONTRACTS[c.id] || null;
    c.audit = AUDIT[c.id] || [];
    c.autoGate = c.audit.some(a => a.priority <= 3) ? 'нет: критерий «Авто» на пересмотре (аудит, приоритет ' + Math.min(...c.audit.map(a => a.priority)) + ') — только визуально / разбор' :
      c.audit.length ? 'частично: проектные числа — не критерий (аудит, приоритет 4)' : 'да';
    cat.cards.push(c.id); cards.push(c);
  });
  cats.push(cat);
}
const res = { _: 'производный индекс карточек docs/scenarios (tools/lab/catalog.js) — не править руками', categories: cats, cards,
  totals: { categories: cats.length, cards: cards.length, origin: Object.keys(ORIG).length, originMissing: cards.filter(c => !c.origin).map(c => c.id), originOnly: Object.keys(ORIG).filter(id => !cards.some(c => c.id === id)), audit: Object.keys(AUDIT).length, autoGateOff: cards.filter(c => /^нет/.test(c.autoGate)).length, withScenes: cards.filter(c => c.scenes.length).length,
    unmappedFiles: [...new Set(cards.flatMap(c => c.files.filter(f => f.startsWith('?'))))] } };
const text = JSON.stringify(res, null, 1) + '\n';
// для страницы (view/lab-catalog.js, показ): только поля, которые показывает меню лаборатории
const UI = { groups: OV.groups, categories: cats.map(x => ({ id: x.id, title: x.title, cards: x.cards })), cards: cards.map(c => ({ id: c.id, category: c.category, title: c.title, maps: c.maps, state: c.state, evidence: c.evidence, startDefault: c.startDefault, sit: c.sit, noSit: c.noSit, launch: c.launch, ug: c.ug, contract: c.contract,
  autoGate: c.autoGate, mechanics: c.mechanics, files: c.files, scenes: c.scenes, f: ['situation', 'roles', 'start', 'knowledge', 'trigger', 'variants', 'errorA', 'correctB', 'visual'].reduce((o, k) => (o[k] = c.fields[k] || '', o), {}) })) };
const VIEW = path.join(ROOT, 'view', 'lab-catalog.js'), viewText = '// [хозяева: —] (Scenario Lab S-1 / S-2) каталог сценариев для меню лаборатории — ПРОИЗВОДНЫЙ: node tools/lab/catalog.js (из docs/scenarios и\n' +
  '// rebuild/scenario-lab), руками не править\nvar LAB_CATALOG = ' + JSON.stringify(UI) + ';\n';
if (process.argv.includes('--check')) { const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '', cv = fs.existsSync(VIEW) ? fs.readFileSync(VIEW, 'utf8') : '';
  if (cur !== text || cv !== viewText) { console.error('каталог лаборатории устарел (rebuild/gen/scenario_catalog.json, view/lab-catalog.js): node tools/lab/catalog.js'); process.exit(1); } }
else { fs.writeFileSync(OUT, text); fs.writeFileSync(VIEW, viewText); }
console.log('каталог: категорий ' + res.totals.categories + ', карточек ' + res.totals.cards + ' (в исходном каталоге ' + res.totals.origin + ', без пары: ' + (res.totals.originMissing.concat(res.totals.originOnly).join(' ') || 'нет') + ')' + ', с пометкой аудита ' + res.totals.audit + ' (автоматический вердикт выключен у ' + res.totals.autoGateOff +
  '), со сценами реестра ' + res.totals.withScenes + (res.totals.unmappedFiles.length ? ', старых номеров без нового пути: ' + res.totals.unmappedFiles.join(' ') : ''));
