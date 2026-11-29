// (29.11, переработка Scenario Lab, этап A) Аудит каталога: для каждого из 117 семейств — заявленная ситуация, фактический
// триггер (labSit в engine/debug/lab-rec.js), вердикт соответствия, условия, варианты, доказательства, готовность, нужные
// изменения. Источник — производный индекс rebuild/gen/scenario_catalog.json (карточки docs/scenarios — единственные
// редактируемые). Правила вердикта открыто кодированы здесь и описаны в DECISIONS.md (не «всё плохо»: точные триггеры ok).
// Запуск: node tools/lab/audit.js   → rebuild/scenario-lab-rework/AUDIT.csv
'use strict';
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..', '..');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'rebuild', 'gen', 'scenario_catalog.json'), 'utf8'));

// фактическая семантика триггера labSit по виду sit (прочитано 29.11 из engine/debug/lab-rec.js)
const TRIG = {
  contact: 'первый dmg/kill в записи раунда', kill: 'первое убийство', trade: 'убийство мёртвого за 5 с (точно)',
  execute: 'фаза плана T == execute (фаза, не ситуация)', setup: 'раунд live и фаза != freeze (фаза, не ситуация)',
  retake: 'planted + задача /^retake/ у CT (без счёта сторон)', defuse: 'любой живой defusing (без прикрытия/просьбы)',
  planting: 'любой живой planting (без факта прерывания)', reload: 'reloadUntil + видимый/увиденный ≤2 с враг (давление есть, открытость точки — нет)',
  crossfire: '≥2 врага видят одного (точно)', two: 'у бота ≥2 в поле зрения (точно)', behind: 'враг ≤400 за спиной (точно)',
  lowhp: 'hp≤35 + видимый враг (точно)', blind: 'blindUntil (точно)', nade: 'разрыв гранаты, арг — тип', ladder: 'на лестнице (точно)',
  jump: 'подготовка прыжка (точно)', crouch: 'присед + видимый враг (точно)', stall: 'прирост счётчика PROB за раунд (технический, точно)',
  plant: 'bomb.planted (+сайт арг)', postplant: 'planted + живые T', clutch: '1 живой + арг 1v1/1vN/сторона (точно)',
  save: 'задача /^save/ (+сторона)', rotate: 'задача /^rotate/ CT', recall: 'событие смены сайта T', blocked: 'отклонённый перекол strict',
  lurk: 'фаза execute + живой lurker', hunt: 'задача endhunt/hunt', ambush: 'задача ambush/backstab', bombdrop: 'bomb.dropped',
  pickup: 'задача pickup/fetch', voice: 'любая реплика войса (общий)', timer: '<12 с до конца / <10 с бомбы', roundend: 'конец раунда',
  explode: 'bomb.exploded', lineup: 'задачи lineup/smokeWait/smokeLine/utilWait/utilHold (точно)', rebal: 'задача rebal CT',
  probe: 'задача probe/earlyPeek', eco: 'средний банк <2200', pistol: 'раунд 1 или после смены сторон', force: 'банк 2200–3800',
  fullbuy: 'оба банка ≥4500', sideswitch: 'смена состава сторон', awp: 'урон от awp (точно)'
};
const PARTIAL = {
  defuse: ['частично', 'нужны этапы контракта: прикрытие смоком (линия перекрыта до дефуза) и просьба флешки — отдельные признаки, не «любой дефуз»'],
  retake: ['частично', 'нужен счёт сторон (2v3/2v4/2v5): сейчас любое planted+retake'],
  planting: ['частично', 'нужен факт прерывания (planting → без planted с причиной), сейчас — любое начало'],
  setup: ['частично', 'фаза != freeze не ситуация; связать с планом (группы на исходных, гранаты не брошены)'],
  execute: ['частично', 'фаза плана — не фактические действия; требовать движение групп/броски'],
  reload: ['частично', 'давление проверяется, открытость точки и наличие укрытия — нет'],
  voice: ['слабо', 'любая реплика; для «просьба о флешке» нужен kind запроса + принятие/отказ'],
  kill: ['слабо как цель', 'годится как возникновение; этапы решения/исполнения — контрактом'],
  contact: ['слабо как цель', 'годится как возникновение; этапы — контрактом'],
  nade: ['слабо как цель', 'разрыв без цели/результата; этапы — контрактом']
};
const RENAME = { 'SL-04-01': 'Выбор момента и места перезарядки под угрозой', 'SL-01-03': 'Координация выхода через узкий проход',
  'SL-06-04': 'Использование пространства после смока', 'SL-13-05': 'Прерывание установки или обезвреживания' };
const PRIOR = ['SL-04-01','SL-06-09','SL-06-05','SL-01-01','SL-01-02','SL-11-06','SL-13-05','SL-11-01','SL-11-02','SL-12-01','SL-06-01','SL-02-07'];
const esc = s => '"' + String(s == null ? '' : s).replace(/"/g, '""').replace(/\r?\n/g, ' ') + '"';
const H = ['id','название','приоритет','карты','заявленная ситуация (sit)','фактический триггер','соответствие','обязательные условия старта','допустимые решения (B)','ошибочные (A)','доказательства','визуальная проверка','автоматическая проверка','готовность','нужные изменения'];
const rows = [H.map(esc).join(',')];
const stat = {};
for (const c of CAT.cards) {
  const kind = c.sit ? String(c.sit).replace(/^sit:/, '').split(':')[0] : null;
  const trig = kind ? (TRIG[kind] || 'уточнить по labSit') : 'нет триггера — запуск по startDefault';
  const P = kind ? PARTIAL[kind] : null;
  const verd = !c.sit ? ['нет триггера'] : P || ['точно'];
  const need = [];
  if (RENAME[c.id]) need.push('переименовать → «' + RENAME[c.id] + '»');
  if (P) need.push(P[1]);
  if (c.audit && c.audit.length) need.push('критерий «Авто» на пересмотре (аудит пр.' + Math.min(...c.audit.map(a => a.priority)) + ')');
  if (!c.sit) need.push('способ получения ситуации: natural | снимок/отметка | технический тест');
  const ready = !c.sit ? 'нужен метод' : (verd[0] === 'точно' ? (c.autoGate === 'да' ? 'готова' : 'готова, вердикт выключен') : 'нужен триггер/контракт');
  const f = c.fields || {};
  stat[verd[0]] = (stat[verd[0]] || 0) + 1;
  rows.push([c.id, RENAME[c.id] ? c.title + ' → ' + RENAME[c.id] : c.title, PRIOR.indexOf(c.id) >= 0 ? 'да' : '', c.maps.join('|'),
    c.sit || '—', trig, verd[0], (c.startDefault || 'buy') + (c.launch ? ' + launch' : ''),
    (f.correctB || '').slice(0, 300), (f.errorA || '').slice(0, 300),
    c.evidence + (c.scenes.length ? ' + сцены:' + c.scenes.join(' ') : '') + (c.needs ? ' + каналы:' + c.needs.join(',') : ''),
    'да (поле Визуал)', c.autoGate, ready, need.join('; ') || '—'].map(esc).join(','));
}
const OUT = path.join(ROOT, 'rebuild', 'scenario-lab-rework', 'AUDIT.csv');
fs.writeFileSync(OUT, rows.join('\r\n') + '\r\n');
console.log('AUDIT.csv:', CAT.cards.length, 'строк · вердикты:', JSON.stringify(stat));
