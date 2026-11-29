// (28.11, Scenario Lab S-17) Полный цикл на реальном воспроизводимом эпизоде: запуск в странице → описание ошибки → экспорт → приём нейросетью
// (issues.js import) → точное воспроизведение (repro: отпечаток состояния на тике) → наборы A / B (ab, run-ab) → исправленный вариант (fix →
// «ожидает проверки владельцем») → новая сборка страницы (view/lab-issues.js) → просмотр владельцем → «Принять исправление» на странице →
// экспорт → импорт → реестр «принято владельцем». Исправление игры в цикле не делается (проверка процесса — задание §24): «исправление» —
// ссылка на уже сделанную правку. Работает во временной копии реестра (rebuild/lab/issues.json восстанавливается). Запуск:
// node tools/lab/cycle_test.js [--keep]   (собирает страницу Mirage сам; ≈ 5–8 мин)
'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process'), url = require('url');
const ROOT = path.resolve(__dirname, '..', '..'), REG = path.join(ROOT, 'rebuild', 'lab', 'issues.json'), VIEW = path.join(ROOT, 'view', 'lab-issues.js');
const PY = process.platform === 'win32' ? 'python' : 'python3', tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'labcycle_'));
const saved = [REG, VIEW].map(f => fs.existsSync(f) ? fs.readFileSync(f) : null);
const node = a => cp.execFileSync('node', [path.join(__dirname, 'issues.js')].concat(a), { cwd: ROOT, encoding: 'utf8' });
const build = f => cp.execFileSync(PY, [path.join(ROOT, 'src', 'build.py'), '--map', 'mirage', f], { cwd: ROOT, stdio: 'ignore' });
const steps = []; const step = (n, ok, info) => { steps.push((ok ? 'да  ' : 'НЕТ ') + n + (info ? ' — ' + info : '')); if (!ok) throw new Error(n + (info ? ': ' + info : '')); };
async function page(sim, fn) { const { chromium } = require('playwright'), br = await chromium.launch(), pg = await br.newPage({ viewport: { width: 1600, height: 1000 } }); await pg.route(/^https?:/, r => r.abort());
  await pg.goto(url.pathToFileURL(sim).href); await pg.waitForFunction(() => typeof window.__ev === 'function', null, { timeout: 120000 }); await pg.waitForTimeout(1200);
  try { return await fn(pg); } finally { await br.close(); } }
(async () => {
  try {
    const sim1 = path.join(tmp, 'p1.html'); build(sim1);
    // 1–3: запуск, описание, экспорт
    const exp = await page(sim1, async pg => {
      await pg.evaluate(() => window.__ev('labRun({tTac: "splitA_tetris", ctSetup: "ctStack_401", strict: false, round: 1, start: "buy"}, 3, "SL-08-03"); 1'));
      await pg.waitForFunction(() => window.__ev('LABV.run && LABREC && LABREC.on'), null, { timeout: 240000 });
      await pg.evaluate(() => window.__ev('labStep(40*TICK_HZ); 1'));
      const id = await pg.evaluate(() => window.__ev('labIssueAdd({text: "Саппорт ушёл с Palace назад и на B после перекола — проверка процесса", kind: "moment", at: {tick: tick}, players: ["T2"]}).id'));
      step('ошибка зарегистрирована на странице', /^LI-/.test(id), id);
      return await pg.evaluate(() => window.__ev('JSON.stringify({schema: "simlab-export-v1", issues: LABV.store.issues})'));
    });
    const ef = path.join(tmp, 'export.json'); fs.writeFileSync(ef, exp); const id = JSON.parse(exp).issues.slice(-1)[0].id;
    // 4–5: нейросеть принимает и воспроизводит
    step('импорт в репозиторий', /новых ошибок 1/.test(node(['import', ef])));
    let rep = ''; try { rep = node(['repro', id]); } catch (e) { rep = String(e.stdout || e.message); }
    step('воспроизведение точное (отпечаток на тике)', /ВОСПРОИЗВЕДЕНО ТОЧНО/.test(rep), rep.trim().slice(0, 160));
    node(['ab', id, '--A=3', '--B=7', '--note=A: исходный seed; B: другой seed той же тактики']);
    const ab = cp.execFileSync('node', [path.join(__dirname, 'issues.js'), 'run-ab', id], { cwd: ROOT, encoding: 'utf8' });
    step('наборы A / B прогнаны', /A → /.test(ab) && /B → /.test(ab));
    node(['status', id, 'причина подтверждена', '--note=проверка процесса: причина — пример']);
    let refused = false; try { node(['status', id, 'принято владельцем']); } catch (e) { refused = true; }
    step('нейросеть не может поставить «принято владельцем»', refused);
    node(['fix', id, '--version=' + cp.execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim(), '--cause=пример для проверки процесса (исправление игры не делалось)', '--level=E1', '--summary=существующая правка — проверка цикла', '--checks=L0; repro; A/B', '--limits=цикл проверяет процесс, не поведение']);
    step('статус «ожидает проверки владельцем»', JSON.parse(fs.readFileSync(REG, 'utf8')).issues.find(x => x.id === id).status === 'ожидает проверки владельцем');
    // 6–8: новая сборка, владелец смотрит и принимает
    const sim2 = path.join(tmp, 'p2.html'); build(sim2);
    const exp2 = await page(sim2, async pg => {
      await pg.evaluate(e => { localStorage.setItem('simlab-v1', JSON.stringify({issues: JSON.parse(e).issues, history: [], seedSeen: true, seed: 3})); }, exp);   // хранилище владельца как было
      await pg.reload(); await pg.waitForFunction(() => typeof window.__ev === 'function', null, { timeout: 120000 }); await pg.waitForTimeout(1200);
      await pg.click('#btnLab'); await pg.click('.tabs [data-cat^="mech:"]'); await pg.click('[data-cat="mech:decide"]');
      step('карточка: индикатор «ждёт проверки»', await pg.$$eval('.labInd .warn', L => L.length) > 0);
      await pg.click('[data-issue]');
      step('владелец видит причину и исправление', await pg.evaluate(() => /первопричина/.test(document.body.innerText) && /исправление/.test(document.body.innerText)));
      await pg.click('[data-act="принято владельцем"]');
      step('после принятия индикатор исчез', await pg.$$eval('.labInd .warn', L => L.length) === 0);
      return await pg.evaluate(() => window.__ev('JSON.stringify({schema: "simlab-export-v1", issues: LABV.store.issues})'));
    });
    const ef2 = path.join(tmp, 'export2.json'); fs.writeFileSync(ef2, exp2); node(['import', ef2]);
    const fin = JSON.parse(fs.readFileSync(REG, 'utf8')).issues.find(x => x.id === id);
    step('реестр: «принято владельцем», история и доказательства сохранены', fin.status === 'принято владельцем' && fin.history.length >= 5 && !!fin.fix && fs.existsSync(path.join(ROOT, 'rebuild', 'lab', 'evidence', id)));
  } catch (e) { steps.push('ОШИБКА: ' + (e.message || e)); process.exitCode = 1; }
  finally {
    if (!process.argv.includes('--keep')) { [REG, VIEW].forEach((f, i) => { if (saved[i]) fs.writeFileSync(f, saved[i]); else if (fs.existsSync(f)) fs.unlinkSync(f); });
      const ev = path.join(ROOT, 'rebuild', 'lab', 'evidence'); if (fs.existsSync(ev)) for (const d of fs.readdirSync(ev)) if (d.startsWith('LI-')) fs.rmSync(path.join(ev, d), { recursive: true, force: true }); }
    fs.rmSync(tmp, { recursive: true, force: true });
    console.log(steps.join('\n'));
  }
})();
