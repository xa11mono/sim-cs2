'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const src = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function baseCtx(extra) {
  return vm.createContext(Object.assign({
    DM: {
      hypot: Math.hypot,
      hypot3: (dx, dy, dz) => Math.hypot(dx, dy, dz || 0),
      atan2: Math.atan2,
      atan: Math.atan,
      cos: Math.cos,
      sin: Math.sin,
      exp: Math.exp,
      wrapPi: a => {
        let x = a;
        while (x > Math.PI) x -= 2 * Math.PI;
        while (x < -Math.PI) x += 2 * Math.PI;
        return x;
      },
    },
    tick: 100,
    PX_UNITS: 2.5,
    BODY_HALF: 6.4,
    HEAD_HALF: 2.2,
    STEP_UP_Z: 19,
    GAP_NEAR: 18,
    LOOK: { rearMargin: 2 },
    MANUAL_WALLS: [],
    MAP: { pxUnits: 2.5 },
  }, extra || {}));
}

test('P1-1: appearFrom, cornerLook0 и enemywardLook разделяют кэш по этажу Z', () => {
  let calls = 0;
  const ctx = baseCtx({
    smokes: [],
    hasLOS: () => false,
    buildWaypointPath: (_x1, _y1, z1, _x2, _y2, z2) => {
      calls++;
      return [[100, 100, z1 ?? 0], [200, 200, z2 ?? 0]];
    },
    BZ: {
      ids: [0, 1],
      cent: [{ x: 100, y: 100, z: 0 }, { x: 250, y: 100, z: -120 }],
      nbr: [[1], [0]],
      portal: [[{}, { x: 180, y: 100, z: -120 }], [{ x: 180, y: 100, z: -120 }, {}]],
    },
    ZONE_SAMPLES: {},
    bzOf: () => 0,
    bzPortals: () => {},
    enemySpawnDist: () => [2, 1],
    navOnlyZ: () => 0,
  });
  ctx.hasLOS = (x1, y1, x2, y2, z1, z2) => z1 === -120 && z2 === -120;
  vm.runInContext(src('engine/bot/look-peek.js'), ctx);
  ctx.hasLOS = (x1, y1, x2, y2, z1) => (z1 ?? 0) < -50;
  vm.runInContext(src('engine/bot/look-threat.js'), ctx);
  ctx.enemySpawnDist = () => [2, 1];

  // appearFrom: тот же XY, разный этаж Z -> независимый пересчёт
  const bot = { id: 'CT1', x: 50, y: 50, z: 0 };
  ctx.hasLOS = (_x1, _y1, _x2, _y2, z1) => z1 === -120;
  const hi = ctx.appearFrom(bot, { x: 300, y: 300, z: 0 });
  bot.z = -120;
  const lo = ctx.appearFrom(bot, { x: 300, y: 300, z: -120 });
  assert.equal(hi, null);
  assert.ok(lo && lo.z === -120 && lo.x >= 100 && lo.x <= 300, 'должен пересчитать видимую точку на нижнем этаже Z=-120');
  bot.z = 0;
  assert.equal(ctx.appearFrom(bot, { x: 300, y: 300, z: 0 }), null, 'кэш верхнего этажа должен оставаться изолированным');

  // enemywardLook: тот же XY, разный этаж Z -> разный кэш и учёт Z в hasLOS
  assert.equal(ctx.enemywardLook('CT', { x: 50, y: 50, z: 0 }), null);
  const ewLo = ctx.enemywardLook('CT', { x: 50, y: 50, z: -120 });
  assert.equal(ewLo && ewLo.x, 180);
  assert.equal(ewLo && ewLo.z, -120);
  assert.ok(calls >= 2);
});

test('P1-3a: bulletVictim не цепляет союзника на другом этаже Z', () => {
  const ctx = baseCtx({
    bots: [],
    boostLift: () => 0,
    visFloorAt: (_x, _y, z) => z ?? 0,
    hasLOS: () => true,
  });
  vm.runInContext(src('engine/sense/vision.js'), ctx);
  vm.runInContext(src('engine/match/items.js'), ctx);

  const shooter = { id: 'CT0', team: 'CT', alive: true, x: 0, y: 0, z: 0 };
  const target = { id: 'T0', team: 'T', alive: true, x: 200, y: 0, z: 0 };
  const allyUpper = { id: 'CT1', team: 'CT', alive: true, x: 100, y: 0, z: 120 };
  const allySame = { id: 'CT2', team: 'CT', alive: true, x: 100, y: 0, z: 4 };
  ctx.bots = [shooter, target, allyUpper];
  assert.equal(ctx.bulletVictim(shooter, target.x, target.y, target), null);

  ctx.bots = [shooter, target, allyUpper, allySame];
  assert.equal(ctx.bulletVictim(shooter, target.x, target.y, target), allySame);
});

test('P1-3b & P1-2/4: конус tryShoot и логика прогресса/clReady проверены на исходниках', () => {
  const shootSrc = src('engine/bot/shoot.js');
  assert.ok(shootSrc.includes('var vCone = Math.min(AIM_FIRE_CONE'), 'vCone должен ограничиваться сверху через Math.min');
  assert.ok(shootSrc.includes('visBotZ(shooter)') && shootSrc.includes('visBotZ(target)'), 'tryShoot должен использовать единый visBotZ');

  const stepSrc = src('engine/core/tick-step.js');
  assert.ok(stepSrc.includes('var advancedSamePath = bot._progPath === bot.path && bot._progIdx !== bot.pathIdx;'), 'смена точки того же пути должна сбрасывать прогресс');
  assert.ok(stepSrc.includes('bot._progBest = pwNow ? DM.hypot(pwNow[0]-bot.baseX, pwNow[1]-bot.baseY) : Infinity;'), 'перестроение пути должно привязывать _progBest к новой точке');
  assert.ok(stepSrc.includes('!crossesWall(bot.baseX, bot.baseY, wpB[0], wpB[1])') && /clReady[\s\S]*fireOnSeg/.test(stepSrc), 'clReady должен учитывать стены и огонь до следующей точки');
});
