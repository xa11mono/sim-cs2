// (28.11, владелец: «скачать / загрузить / воспроизвести отметку; проверить полный цикл на обеих картах, spectator и Scenario Lab»)
// Полный цикл отметки в странице (src/marks.js): создание → скачивание (обычная ссылка в локальной странице; в артефакте — разрешение
// downloads: подставной window.claude) → чтение внешним инструментом (node tools/marks/prototype/cli.cjs import / check) → перезагрузка
// (отметка в хранилище браузера) → новый сеанс: загрузка файла → воспроизведение (тик и состояние ботов = записанным) → повреждённый
// файл и отметка чужой карты отклоняются → архив «все отметки» читается инструментом. Отметка в Scenario Lab несёт параметры запуска.
// Запуск: node tools/marks/export_cycle_test.js <sim-mirage.html> <sim-ancient.html>
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), url = require('url');
const ROOT = path.resolve(__dirname, '..', '..'), CLI = path.join(ROOT, 'tools', 'marks', 'prototype', 'cli.cjs'), [simM, simA] = process.argv.slice(2);
const T = fs.mkdtempSync(path.join(os.tmpdir(), 'markcyc-')), out = [], bad = [];
const ok = (n, c, info) => { const l = (c ? 'да  ' : 'НЕТ ') + n + (info ? ' — ' + info : ''); out.push(l); console.error(l); if (!c) bad.push(n); };
const cli = (a) => { const r = cp.spawnSync('node', [CLI].concat(a), { encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') }; };
async function open(ctx, sim, mock) {
  const p = await ctx.newPage({ viewport: { width: 1500, height: 900 } }); await p.route(/^https?:/, r => r.abort());
  if (mock) await p.addInitScript(() => { window.__saved = []; window.claude = { use: n => Promise.resolve(n === 'downloads' ? { save: async o => { window.__saved.push(o); return true; } } : null) }; });
  await p.goto(url.pathToFileURL(path.resolve(sim)).href); await p.waitForFunction(() => typeof window.__ev === 'function', null, { timeout: 120000 }); await p.waitForTimeout(800); return p; }
async function makeMark(p, text) {
  await p.evaluate(() => window.__ev('freshMatch(5); clockPause(true); for(var i = 0; i < 2600; i++){ stepTick(); if(tick % MK.CP_EVERY === 0) mkCheckpoint(); } 1'));
  await p.evaluate(t => { window.__ev('mkStart(); 1'); document.getElementById('mkText').value = t; }, text);
  await p.evaluate(() => window.__ev('mkSubmit(); 1')); await p.waitForFunction(() => window.__ev('(MK.local || []).length > 0 && !!MK.local[MK.local.length - 1].raw'), null, { timeout: 60000 });
  return p.evaluate(() => window.__ev('JSON.stringify({tick: MK.local[MK.local.length-1].tick, bots: MK.local[MK.local.length-1].state.bots.map(function(b){ return [b.id, b.x, b.y]; })})')); }
(async () => {
  const { chromium } = require('playwright'), br = await chromium.launch();
  for (const [name, sim, other] of [['mirage', simM, simA], ['ancient', simA, simM]]) {
    const prof = path.join(T, 'prof-' + name); let ctx = await chromium.launchPersistentContext(prof, { acceptDownloads: true });
    let p = await open(ctx, sim); const m0 = JSON.parse(await makeMark(p, 'проверка цикла: ' + name));
    ok(name + ': отметка создана (тик ' + m0.tick + ')', m0.tick > 0);
    await p.click('#btnMarks'); const dl0 = p.waitForEvent('download'); await p.click('[data-dl="0"]'); const dl = await dl0, f1 = path.join(T, name + '.simmark.json'); await dl.saveAs(f1);
    const ex = JSON.parse(fs.readFileSync(f1, 'utf8')); ok(name + ': файл скачан', ex.format === 'sim-cs2/mark-export' && ex.version === 2, Math.round(fs.statSync(f1).size / 1024) + ' КБ, ' + Object.keys(ex.checksums || {}).length + ' сумм');
    ok(name + ': в файле версия, карта, seed, тик, снимки, след, диагностика', !!(ex.engine && ex.engine.buildHash && ex.map && ex.map.sha256 && ex.doc.seed && ex.doc.tick && ex.snapshot && ex.pre && ex.trace && ex.doc.state && ex.doc.state.bots[0].sees), 'сборка ' + String(ex.engine.buildHash).slice(0, 10));
    const imp = cli(['import', f1, path.join(T, name + '-pkg')]); ok(name + ': внешний инструмент читает (mark import)', imp.code === 0, imp.code ? imp.out.slice(-200) : '');
    const chk = cli(['check', path.join(T, name + '-pkg')]); ok(name + ': пакет цел (mark check)', chk.code === 0 && /"ok"\s*:\s*true|"valid"\s*:\s*true|integrity/i.test(chk.out) || chk.code === 0, chk.out.slice(0, 120).replace(/\s+/g, ' '));
    await p.reload(); await p.waitForFunction(() => typeof window.__ev === 'function', null, { timeout: 120000 }); await p.waitForTimeout(1500);
    ok(name + ': после перезагрузки отметка на месте (хранилище браузера)', await p.evaluate(() => window.__ev('(MK.local || []).filter(function(d){ return !!d.raw; }).length')) >= 1);
    await ctx.close();
    // новый сеанс: чистый профиль, загрузка файла, воспроизведение
    ctx = await chromium.launchPersistentContext(path.join(T, 'prof2-' + name), { acceptDownloads: true }); p = await open(ctx, sim);
    await p.click('#btnMarks'); let fc = p.waitForEvent('filechooser'); await p.click('#mkImp'); await (await fc).setFiles(f1); await p.waitForTimeout(1500);
    ok(name + ': загружена в новом сеансе', await p.evaluate(() => window.__ev('(MK.local || []).filter(function(d){ return d.imported; }).length')) === 1);
    await p.evaluate(() => window.__ev('mkRenderList(); 1')); await p.evaluate(() => { document.getElementById('mkList').style.display = 'block'; }); await p.click('[data-play="0"]');
    await p.waitForFunction(t => window.__ev('tick') === t && !window.__ev('MK.busy'), m0.tick, { timeout: 300000 }).catch(() => {});
    const now = JSON.parse(await p.evaluate(() => window.__ev('JSON.stringify({tick: tick, bots: bots.map(function(b){ return [b.id, Math.round(b.x*10)/10, Math.round(b.y*10)/10]; })})')));
    ok(name + ': воспроизведение — тот же тик и те же позиции ботов', now.tick === m0.tick && JSON.stringify(now.bots) === JSON.stringify(m0.bots), 'тик ' + now.tick);
    // повреждённый файл и чужая карта
    const ex2 = JSON.parse(fs.readFileSync(f1, 'utf8')); ex2.snapshot = ex2.snapshot.slice(0, -40) + 'x'.repeat(40); const f2 = path.join(T, name + '-bad.json'); fs.writeFileSync(f2, JSON.stringify(ex2));
    const f3 = path.join(T, name + '-broken.json'); fs.writeFileSync(f3, fs.readFileSync(f1, 'utf8').slice(0, 5000));
    await p.evaluate(() => { document.getElementById('mkList').style.display = 'block'; });
    fc = p.waitForEvent('filechooser'); await p.click('#mkImp'); await (await fc).setFiles([f2, f3]); await p.waitForTimeout(1500);
    const toast = await p.evaluate(() => document.getElementById('mkToast').textContent);
    ok(name + ': повреждённые файлы отклонены с причиной', /контрольная сумма/.test(toast) && /не JSON/.test(toast), toast.slice(0, 160));
    ok(name + ': внешний инструмент отклоняет изменённый файл', cli(['import', f2, path.join(T, name + '-bad-pkg')]).code !== 0);
    await ctx.close();
    // чужая карта: эта отметка в странице другой карты
    ctx = await chromium.launchPersistentContext(path.join(T, 'prof3-' + name), {}); p = await open(ctx, other); await p.click('#btnMarks');
    fc = p.waitForEvent('filechooser'); await p.click('#mkImp'); await (await fc).setFiles(f1); await p.waitForTimeout(1200);
    ok(name + ': в странице другой карты — отклонена', /откройте страницу этой карты/.test(await p.evaluate(() => document.getElementById('mkToast').textContent)));
    await ctx.close();
    // артефакт: скачивание через разрешение downloads; архив всех отметок; отметка в лаборатории — с параметрами запуска
    ctx = await chromium.launchPersistentContext(path.join(T, 'prof4-' + name), {}); p = await open(ctx, sim, true);
    await p.evaluate(() => window.__ev('labRun({tTac: null, ctSetup: null, strict: false, round: 1, maxRounds: 2, start: "sit:contact", lead: 5}, 7, "SL-04-04"); 1'));
    await p.waitForFunction(() => window.__ev('!!(LABV.run && !MK.busy && LABREC)'), null, { timeout: 300000 }); await p.waitForTimeout(800);
    await p.evaluate(() => { window.__ev('clockPause(true); mkStart(); 1'); document.getElementById('mkText').value = 'проверка: отметка из лаборатории'; window.__ev('mkSubmit(); 1'); });
    await p.waitForFunction(() => window.__ev('(MK.local || []).some(function(d){ return d.lab && d.raw; })'), null, { timeout: 60000 });
    await p.evaluate(() => window.__ev('mkDownloadAll(); 1')); await p.waitForFunction(() => window.__saved.length > 0, null, { timeout: 120000 });
    const sv = await p.evaluate(() => window.__saved[0]), fb = path.join(T, name + '-all.json'); fs.writeFileSync(fb, sv.data);
    const B = JSON.parse(sv.data), labM = B.marks.filter(x => x.lab)[0];
    ok(name + ': в артефакте файл отдаётся через downloads.save', /\.simmarks\.json$/.test(sv.filename) && B.format === 'sim-cs2/mark-bundle', sv.filename);
    ok(name + ': отметка лаборатории несёт сценарий, seed и условия', !!labM && labM.lab.scenario === 'SL-04-04' && labM.lab.seed === 7 && !!labM.lab.cfg);
    const bi = cli(['import', fb, path.join(T, name + '-bundle')]); let bj = {}; try { bj = JSON.parse(bi.out); } catch (e) {}
    ok(name + ': архив читается внешним инструментом', bi.code === 0 && bj.imported === bj.count, (bj.imported || 0) + ' из ' + (bj.count || '?'));
    await ctx.close();
  }
  await br.close();
  console.log(out.join('\n') + '\n' + (bad.length ? 'НЕ ПРОШЛО: ' + bad.length : 'цикл отметок — всё прошло')); process.exitCode = bad.length ? 1 : 0;
})().catch(e => { console.log(out.join('\n')); console.error(String(e).slice(0, 400)); process.exitCode = 2; });
