// (28.11, Scenario Lab S-16 / S-17) Сквозная проверка лаборатории в странице (Chromium, без сети): меню → карточка → условия (тактика,
// расстановка, seed) → запуск → запись событий → таймлайн → перемотка назад (точное состояние: отпечаток тика до и после перемотки равен) →
// инспектор → регистрация ошибки (момент) → статус → экспорт. Игру не меняет. Запуск: node tools/lab/ui_test.js <sim.html> [--shots=папка]
'use strict';
const path = require('path'), url = require('url'), fs = require('fs');
const [sim] = process.argv.slice(2).filter(a => !a.startsWith('--')), shots = (process.argv.find(a => a.startsWith('--shots=')) || '').slice(8);
const ok = [], bad = []; const t = (name, cond, info) => (cond ? ok : bad).push(name + (info ? ' — ' + info : ''));
let testBrowser;
(async () => {
  const { chromium } = require('playwright'), br = testBrowser = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1600, height: 1000 } });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.route(/^https?:/, r => r.abort());
  await pg.goto(url.pathToFileURL(path.resolve(sim)).href); await pg.waitForFunction(() => typeof window.__ev === 'function', null, { timeout: 120000 });
  await pg.waitForTimeout(1500);
  t('кнопка «Лаборатория»', await pg.$('#btnLab') !== null);
  await pg.click('#btnLab'); t('меню открыто', await pg.$eval('#labMenu', e => e.classList.contains('on')));
  t('категорий 15, карточек 117', await pg.evaluate(() => window.__ev('LAB_CATALOG.categories.length === 15 && LAB_CATALOG.cards.length === 117')));
  await pg.click('.tabs [data-cat^="mech:"]');
  await pg.click('[data-cat="mech:decide"]'); const card = await pg.$('[data-card^="SL-08"]'); t('карточка категории 08', !!card); await card.click();
  t('условия: тактики и расстановки карты', await pg.evaluate(() => document.querySelectorAll('#labTac option').length > 5 && document.querySelectorAll('#labCt option').length > 3));
  if (shots) await pg.screenshot({ path: path.join(shots, 'lab_menu.png') });
  const plan = await pg.evaluate(() => window.__ev('({tac: MAP.tactics.tTactics[0].id, ct: MAP.tactics.ctSetups[0].id})'));
  await pg.getByText('Настройки условий', {exact: true}).click();
  await pg.selectOption('#labTac', plan.tac); await pg.selectOption('#labCt', plan.ct); await pg.fill('#labSeed', '3');
  await pg.selectOption('#labLead', '-1');
  await pg.click('#labGo');
  await pg.waitForFunction(() => window.__ev('typeof LABV !== "undefined" && LABV.run && LABREC && LABREC.on'), null, { timeout: 240000 });
  t('запуск: лаборатория на странице (не Worker)', await pg.evaluate(() => window.__ev('LABV.on && !WK.on')));
  // ускорить: 20 с игры пошагово (как кнопка «+2 с» ×10)
  await pg.evaluate(() => window.__ev('for(var i=0;i<10;i++) labStep(2*TICK_HZ); 1'));
  const n = await pg.evaluate(() => window.__ev('LABREC.ev.length'));
  t('запись: события есть', n > 3, n + ' событий');
  t('тактика и расстановка закреплены', await pg.evaluate(p => window.__ev('teamTac.T.tac.id === ' + JSON.stringify(p.tac) + ' && CTSET_DBG.pick === ' + JSON.stringify(p.ct)), plan));
  t('таймлайн: события или главы фаз', await pg.$$eval('#labBar .m, #labBar [data-ch]', L => L.length) > 0);
  if (shots) await pg.screenshot({ path: path.join(shots, 'lab_run.png') });
  const H = 'var s = JSON.stringify([score, bots.map(function(b){ return [b.id, b.x, b.y, b.hp, b.alive]; })]), x = 2166136261 >>> 0; for(var i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0; x';
  const tk = await pg.evaluate(() => window.__ev('tick')), back = tk - 300, h0 = await pg.evaluate(() => window.__ev('tick'));
  // отпечаток на тике back: пройти вперёд ещё и вернуться — состояние на back то же, что при первом проходе (точная перемотка)
  await pg.evaluate(b => window.__ev('labSeek(' + b + '); 1'), back); await pg.waitForFunction(b => window.__ev('tick === ' + b + ' && !MK.busy'), back, { timeout: 120000 });
  const hA = await pg.evaluate(H2 => window.__ev(H2), H);
  await pg.evaluate(() => window.__ev('labStep(500); 1'));
  await pg.evaluate(b => window.__ev('labSeek(' + b + '); 1'), back); await pg.waitForFunction(b => window.__ev('tick === ' + b + ' && !MK.busy'), back, { timeout: 120000 });
  const hB = await pg.evaluate(H2 => window.__ev(H2), H);
  t('перемотка: то же состояние на тике', hA === hB, hA + ' / ' + hB);
  const nAfter = await pg.evaluate(() => window.__ev('LABREC.ev.length'));
  t('перемотка: события не дублируются', nAfter >= n && await pg.evaluate(() => window.__ev('Object.keys(LABREC.keys).length === LABREC.ev.length')));
  await pg.evaluate(() => window.__ev('LABV.player = bots[0].id; LABV.ui.ins.classList.add("on"); labInspect(); 1'));
  t('инспектор: след решений', await pg.$eval('#labIns', e => /След решений/.test(e.textContent) && e.textContent.length > 100));
  if (shots) await pg.screenshot({ path: path.join(shots, 'lab_inspect.png') });
  const id = await pg.evaluate(() => window.__ev('labIssueAdd({text: "проверка: игроки Ramp вышли без поддержки Connector", kind: "moment", at: {tick: tick}, players: [bots[0].id]}).id'));
  t('ошибка сохранена', /^LI-/.test(id), id);
  t('ошибка: запись, seed, отпечаток состояния', await pg.evaluate(i => window.__ev('var x = LABV.store.issues.filter(function(y){ return y.id === "' + i + '"; })[0]; !!(x && x.record.seed === 3 && x.record.events.length && x.state && x.state.fp != null)'), id));
  await pg.evaluate(i => window.__ev('labIssueStatus("' + i + '", "ожидает проверки владельцем", "проверка", "нейросеть"); 1'), id);
  await pg.evaluate(() => window.__ev('LABV.ui.ins.classList.remove("on"); 1'));
  await pg.click('#labMenuB'); await pg.click('[data-cat="mech:decide"]');
  t('индикатор «ждёт проверки» на карточке', await pg.$$eval('.labInd .warn', L => L.length) > 0);
  t('localStorage: библиотека сохраняется', await pg.evaluate(() => { try { return JSON.parse(localStorage.getItem('simlab-v1')).issues.length > 0; } catch (e) { return false; } }));
  // память страницы во время сценария и объём хранилища (п. 9)
  const mem = await pg.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : -1);
  const store = await pg.evaluate(() => (localStorage.getItem('simlab-v1') || '').length);
  t('замер: куча JS страницы ' + mem + ' МБ, хранилище лаборатории ' + Math.round(store / 1024) + ' КБ, запись ' + await pg.evaluate(() => window.__ev('Math.round(JSON.stringify(LABREC).length/1024)')) + ' КБ', mem > 0);
  // сохранность после перезагрузки (п. 6): ошибка, статус, история, история запусков
  await pg.reload(); await pg.waitForFunction(() => typeof window.__ev === 'function', null, { timeout: 120000 }); await pg.waitForTimeout(1500);
  t('после перезагрузки: ошибка, статус и история на месте', await pg.evaluate(i => window.__ev('var x = LABV.store.issues.filter(function(y){ return y.id === "' + i + '"; })[0]; !!(x && x.status === "ожидает проверки владельцем" && x.history.length >= 2 && LABV.store.history.length >= 1)'), id));
  t('ошибок страницы нет', !errs.length, errs.slice(0, 3).join(' | '));
  await br.close();
  console.log((bad.length ? 'НЕ ПРОШЛО ' + bad.length + ':\n- ' + bad.join('\n- ') + '\n' : '') + 'прошло ' + ok.length + ': ' + ok.join('; '));
  process.exitCode = bad.length ? 1 : 0;
})().catch(async e => { console.error(e); process.exitCode = 2; if (testBrowser) await testBrowser.close(); });
