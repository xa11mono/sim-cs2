'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..', '..');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');

async function l2Scene(scene, result) {
  const process = { pid: 1 };
  const log = [];
  const completed = () => ({ fn: async () => ({ ok: true, code: 0, t: 'stub' }) });
  const build = { sha: '123456789012', file: 'sim', from: 'stub' };
  const checks = {
    ROOT: root, ARGS: ['test'], PAR: 1, OUTD: 'unused', PY: 'unused', H: {}, timings: [],
    opt: name => name === 'no-meta' || name === 'no-tool-tests',
    val: (_name, value) => value, git: () => '123456789012', short: sha => sha.slice(0, 7),
    stat: { hit: 0, run: 0, verifyBad: [] }, sec: String, mem: () => ({ peakRunning: 1 }),
    queueEnter: async () => {}, queueLeave() {}, pruneBuilds() {},
    buildAll: async () => ({ bad: [], wt: {}, R: { c: { mirage: build, ancient: build } } }),
    SR: { sceneInfo: () => ({ map: 'mirage' }) },
    sceneTask: () => ({ fn: async () => result }),
    invTask: completed, i23Task: completed, shTask: completed,
    pool: async tasks => { for (const task of tasks) await task.fn(); },
  };
  const files = {
    mkdtempSync: () => 'unused', readFileSync: () => JSON.stringify({ scenes: [scene] }),
    writeFileSync() {}, renameSync() {}, rmSync() {},
  };
  await vm.runInNewContext(source('tools/rebuild/l2.js'), {
    require: name => ({ './checks_lib.js': checks, fs: files, path, os })[name],
    process, console: { log: line => log.push(line) },
  }, { filename: 'l2.js' });
  return { exit: process.exitCode ?? 0, log: log.join('\n') };
}

test('L2 отклоняет отсутствующий или некорректный результат сцены', async () => {
  const scene = { id: 'preserved', status: 'preserve', ok: true, file: 'tools/measure/audit/scenarios.js' };
  for (const result of [...['', 'not JSON', 'null', '[]', '{}', 'true',
    '{"differentScene":{"ok":true}}', '{"ok":"false"}', '{"ok":null}'].map(output => ({ ok: true, output })),
    undefined, { ok: true }]) {
    const report = await l2Scene(scene, result);
    assert.equal(report.exit, 1, JSON.stringify(result));
    assert.match(report.log, /сцена preserved/);
  }
});

test('L2 проверяет валидный результат и сохраняет форматы аудита и отметок', async () => {
  const preserve = { id: 'case', status: 'preserve', ok: true };
  const audit = { ...preserve, file: 'tools/measure/audit/scenarios.js' };
  const mark = { ...preserve, file: 'rebuild/scenarios.json' };
  const check = (scene, output) => l2Scene(scene, { ok: true, output });
  assert.equal((await check(audit, '{"ok":true,"samples":4}')).exit, 0);
  assert.equal((await check(audit, '{"ok":false}')).exit, 1);
  assert.equal((await check({ ...audit, status: 'known', ok: false }, '{"ok":true}')).exit, 0);
  assert.equal((await check({ ...audit, ok: undefined }, '{"ok":true}')).exit, 1);
  assert.equal((await check(mark, 'true')).exit, 0);
  assert.equal((await check(mark, true)).exit, 1);
  assert.equal((await check(mark, 'false')).exit, 1);
  assert.equal((await check(mark, '"ситуация не возникла"')).exit, 1);
});

function diagnostics() {
  const b = { id: 'T0', alive: true, state: 'patrol', baseX: 0, baseY: 0, z: 0,
    post: { id: 1, x: 100, y: 0, z: 0, tag: 'route' }, path: [[100, 0, 0]], pathIdx: 0 };
  const world = vm.createContext({ DM: { hypot: Math.hypot, hypot3: Math.hypot }, PX_UNITS: 2.5,
    TICK_HZ: 64, tick: 0, matchNum: 3, roundNum: 1,
    roundState: 'live', bots: [b] });
  for (const file of ['engine/debug/problem-watch.js', 'tools/measure/invariants.js']) {
    vm.runInContext(source(file), world, { filename: file });
  }
  return { world, b };
}

test('I-10 считает фактические сбросы пути, даже когда PROB не успел открыть stall', () => {
  const { world, b } = diagnostics();
  for (let tick = 0; tick <= 320; tick++) {
    world.tick = tick;
    if ([0, 120, 319, 320].includes(tick)) {
      b.path = [[100, 0, 0]];
      world.probRouteReset?.(b, 'route-blocked');
      b.path = [];
    }
    world.probTick();
    world.INV.tick(0);
  }
  assert.equal(world.PROB.n.stall, 1);
  const result = world.INV.R['I-10'];
  assert.equal(result.n, 1);
  assert.deepEqual(Array.from(result.eps[0].data.contributors, event => event.tick), [0, 120, 319]);
  for (const tick of [700, 701, 702]) {
    world.tick = tick;
    b.path = [[100, 0, 0]];
    world.probRouteReset(b, 'route-blocked');
    b.path = [];
    world.INV.tick(0);
  }
  assert.equal(result.n, 2);
});

test('I-10 не смешивает раунды и матчи и не считает сброс уже пустого пути', () => {
  const { world, b } = diagnostics();
  function reset(tick, match, round, path) {
    Object.assign(world, { tick, matchNum: match, roundNum: round });
    b.path = path;
    world.probRouteReset?.(b, 'progress-timeout');
    b.path = [];
    world.probTick();
    world.INV.tick(0);
  }
  reset(1, 3, 1, [[100, 0, 0]]);
  reset(2, 3, 1, [[100, 0, 0]]);
  reset(3, 3, 1, []);
  reset(4, 3, 2, [[100, 0, 0]]);
  reset(5, 3, 2, [[100, 0, 0]]);
  reset(0, 4, 1, [[100, 0, 0]]);
  reset(100, 4, 1, [[100, 0, 0]]);
  reset(320, 4, 1, [[100, 0, 0]]);
  assert.equal(world.INV.R['I-10'].n, 0);
});

test('краткий контакт не делит непрерывный физический блок на два stall', () => {
  const { world, b } = diagnostics();
  for (let tick = 0; tick <= 650; tick++) {
    world.tick = tick;
    b._sawEnemy = tick === 321;
    world.probStep(b, 'wall', b.path[0], 0, 0, 0);
    world.probTick();
  }
  assert.equal(world.PROB.n.stall, 1);
  assert.equal(world.PROB.all[0].facts.fromTick, 0);
  assert.equal(world.PROB.all[0].facts.endTick, null);
});

test('поперечное движение не сбрасывает stall, а ход по маршруту завершает эпизод', () => {
  const { world, b } = diagnostics();
  for (let tick = 0; tick <= 700; tick++) {
    world.tick = tick;
    const { baseX, baseY } = b;
    if (tick < 330) {
      b.baseY = tick % 2 ? 26 : 0;
    } else if (tick <= 362) {
      b.baseX++;
    }
    world.probStep(b, false, b.path[0], baseX, baseY, 0);
    world.probTick();
  }
  assert.equal(world.PROB.n.stall, 2);
  assert.equal(world.PROB.all[0].tick, 320);
  assert.equal(world.PROB.all[0].facts.end, 'progress');
  assert.ok(world.PROB.all[0].facts.endTick > 330);
  assert.ok(world.PROB.all[0].facts.endTick <= 362);
  assert.ok(world.PROB.all[1].tick > 650);
});

test('временная занятость до порога не добавляет времени непродвижения', () => {
  const { world, b } = diagnostics();
  for (let tick = 0; tick <= 400; tick++) {
    world.tick = tick;
    b._sawEnemy = tick >= 100 && tick < 180;
    world.probStep(b, 'wall', b.path[0], 0, 0, 0);
    world.probTick();
  }
  assert.deepEqual(Array.from(world.PROB.all, e => [e.tick, e.facts.fromTick]), [[400, 0]]);
});

test('перестройка пути без движения не имитирует прохождение промежуточной точки', () => {
  const { world, b } = diagnostics();
  for (let tick = 0; tick <= 320; tick++) {
    world.tick = tick;
    b.path = [[20 + tick, 0, 0], [100, 0, 0]];
    b.pathIdx = tick % 2;
    world.probStep(b, false, b.path[b.pathIdx], 0, 0, 0);
    world.probTick();
  }
  assert.equal(world.PROB.n.stall, 1);
});

test('физическое продвижение суммируется на последовательных участках пути', () => {
  const { world, b } = diagnostics();
  Object.assign(b.post, { x: 12, y: 100 });
  b.path = [[12, 0, 0], [12, 100, 0]];
  for (let tick = 0; tick <= 345; tick++) {
    world.tick = tick;
    const { baseX, baseY } = b;
    if (tick >= 321 && tick <= 332) b.baseX++;
    if (tick >= 333) { b.pathIdx = 1; b.baseY++; }
    world.probStep(b, false, b.path[b.pathIdx], baseX, baseY, 0);
    world.probTick();
  }
  assert.equal(world.PROB.all[0].facts.end, 'progress');
  assert.equal(world.PROB.all[0].facts.endTick, 345);
});

test('WATCH сохраняет ревизию PROB для разделения исторических записей', () => {
  const { world } = diagnostics();
  world.simEvOn = () => {};
  world.simEvIn = () => {};
  world.nadeTaskObserved = () => {};
  vm.runInContext(source('tools/measure/audit/watch.js'), world);
  world.probTick();
  assert.equal(world.WATCH.report(true).revision, 3);
  assert.equal(world.WATCH.report(true).complete, true);
  world.PROB.revision = 2;
  assert.equal(world.WATCH.report(true).revision, 2);
  assert.equal(world.WATCH.report(true).complete, true);
  delete world.PROB.all;
  assert.equal(world.WATCH.report(true).complete, false);
});

test('parseInvReport отклоняет неполный JSON, ошибки наблюдателя evErrs и строгие инварианты', () => {
  const { parseInvReport } = require('../rebuild/checks_lib.js');
  assert.equal(parseInvReport('', 15000).ok, false);
  assert.equal(parseInvReport('{}', 15000).ok, false);
  assert.equal(parseInvReport(JSON.stringify({ endTick: 500, evErrs: [], inv: {} }), 15000).ok, false);
  assert.equal(parseInvReport(JSON.stringify({ endTick: 15000, evErrs: ['err'], inv: {} }), 15000).ok, false);
  assert.equal(parseInvReport(JSON.stringify({ endTick: 15000, evErrs: [], inv: { 'I-01': { n: 2 } } }), 15000).ok, false);
  assert.equal(parseInvReport(JSON.stringify({ endTick: 15000, evErrs: [], inv: { 'I-01': { n: 0 }, 'I-04': { n: 0 } } }), 15000).ok, true);
});
