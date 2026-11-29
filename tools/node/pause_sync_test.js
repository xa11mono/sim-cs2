// (29.11, владелец: «кнопка «Пауза / Продолжить» и пауза Scenario Lab не синхронизированы») Структурная регрессия показа:
// состояние паузы одно (clockPause / paused), а вид обеих кнопок ведёт ОДНО место в кадровом цикле (идёт и на паузе).
// Проверяется исходник: в frameBody есть синхронизатор btnPause + labP, и больше никто надпись паузе не выставляет.
// Запуск: node tools/node/pause_sync_test.js [путь к view/app.js]   (по умолчанию view/app.js; код выхода 1 — дефект)
'use strict';
const fs = require('fs'), path = require('path');
const file = process.argv[2] || path.join(__dirname, '..', '..', 'view', 'app.js');
const s = fs.readFileSync(file, 'utf8');
let fails = 0;
function ok(name, cond, detail){ console.log((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }

const fb = s.slice(s.indexOf('function frameBody'));
const sync = /btnPause[\s\S]{0,400}getElementById\("labP"\)/;
ok('синхронизатор паузы в кадровом цикле (frameBody: btnPause → labP)', fb.length > 0 && sync.test(fb.slice(0, 4000)));
// ручной смены надписи main-кнопки больше нет: её клик-обработчик не трогает textContent (только clockPause)
const manual = /getElementById\("btnPause"\)\.addEventListener[\s\S]{0,160}textContent/.test(s);
ok('клик «Пауза / Продолжить» не ставит надпись сам (один владелец вида)', !manual);
const timeoutLabel = /getElementById\("btnPause"\)\s*;\s*if\s*\(\s*bp\s*\)\s*bp\.textContent/.test(s);
ok('тайм-аут/скриншот не выставляет «Продолжить» вручную', !timeoutLabel);
console.log('ИТОГ: ' + (fails ? 'провалов ' + fails : 'ок, вид паузы в одном месте'));
process.exitCode = fails ? 1 : 0;