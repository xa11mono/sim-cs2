'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const cp = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PY = process.platform === 'win32' ? 'python' : 'python3';

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('T4-C1: ключевые потребители оценки времени пути переведены на evalTravel', () => {
  const pathSearch = read('engine/nav/path-search.js');
  assert.match(pathSearch, /function evalTravel\s*\(/);

  const expected = [
    'engine/core/tick.js',
    'engine/bot/move.js',
    'engine/bot/task.js',
    'engine/match/bomb.js',
    'engine/team/save-retake.js',
    'engine/team/lurker.js',
    'engine/team/igl.js',
    'engine/bot/brain-ct-players.js',
    'engine/bot/brain-t.js',
    'engine/bot/brain-t-phases.js',
    'engine/bot/brain-t-postplant.js',
    'engine/bot/assist.js',
    'engine/bot/contact.js',
  ];
  for (const rel of expected) {
    assert.match(read(rel), /\bevalTravel\s*\(/, `${rel} должен использовать evalTravel`);
  }
  assert.doesNotMatch(read('engine/team/lurker.js'), /DM\.hypot\(site\.x-b\.x,\s*site\.y-b\.y\)\s*\*\s*1\.3/);
});

test('T4-C2: пороги этажей и ступеньки унифицированы через NAV_STEP_Z / NAV_FLOOR_TOL / FLOOR_TIER_Z / NAV_JUMP_UP', () => {
  const paths = read('engine/nav/paths.js');
  const levels = read('engine/nav/levels.js');
  const navmesh = read('engine/nav/navmesh.ts');
  const task = read('engine/bot/task.js');
  const tickStep = read('engine/core/tick-step.js');
  assert.match(paths, /var NAV_STEP_Z = 18,\s*FLOOR_TIER_Z = 40/);
  assert.match(levels, /CLIMB_FLOOR_TOL = NAV_FLOOR_TOL/);
  assert.match(levels, /function navSameFloorZ\s*\(\s*z1,\s*z2,\s*tol\s*\)/);
  assert.match(navmesh, /Math\.abs\(best\.z - first\.z\) > NAV_JUMP_UP/);
  assert.match(task, /navSameFloorZ\(targetZ,\s*botZ,\s*FLOOR_TIER_Z\)/);
  assert.match(tickStep, /navSameFloorZ\(wpA\[2\],\s*bot\.z,\s*FLOOR_TIER_Z\)/);
});

test('T4-C1/C2: динамика evalTravel учитывает оружие, шаг, присед и допуск navSameFloorZ', () => {
  const tmpJs = path.join(require('node:os').tmpdir(), `core_p2b_${process.pid}.js`);
  try {
    const built = cp.spawnSync(PY, [path.join(ROOT, 'tools/node/core_build.py'), '--map', 'mirage', tmpJs], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    assert.equal(built.status, 0, built.stderr || built.stdout);
    const code = fs.readFileSync(tmpJs, 'utf8');
    const ctx = vm.createContext({
      console, Math, JSON, Date, Set, Map, Array, Object, Number, String, Boolean, RegExp, Error,
      isFinite, isNaN, parseInt, parseFloat, performance: { now: () => Date.now() },
      URL, TextEncoder, TextDecoder, Buffer, atob, btoa, structuredClone,
    });
    vm.runInContext(code, ctx);
    const res = ctx.__ev(`(function(){
      freshMatch(1);
      var b = bots.find(function(x){ return x.team === "CT" && x.alive; });
      b.weapon = WEAPONS.AWP; b._knife = false; b.walking = false; b.crouching = false; b._sawEnemy = false; b.state = "patrol";
      var awpRun = evalTravel(b, SITES.A, {path: true});
      var awpWalk = evalTravel(b, SITES.A, {mode: "walk", path: true});
      var awpCrouch = evalTravel(b, SITES.A, {mode: "crouch", path: true});
      b._knife = true;
      var knifeRun = evalTravel(b, SITES.A, {path: true});
      var knifeStraight = evalTravel(b, SITES.A, {path: false});
      return {
        awpSpd: awpRun.speed, knifeSpd: knifeRun.speed, walkSpd: awpWalk.speed, crouchSpd: awpCrouch.speed,
        awpSec: awpRun.sec, walkSec: awpWalk.sec, knifeSec: knifeRun.sec,
        pathDist: knifeRun.dist, straightDist: knifeStraight.dist,
        floorStepOk: navSameFloorZ(0, 18), floorStepBad: navSameFloorZ(0, 25), floorTierOk: navSameFloorZ(0, 35, FLOOR_TIER_Z)
      };
    })()`);
    assert.ok(res.knifeSpd > res.awpSpd, 'нож должен быть быстрее AWP');
    assert.ok(res.walkSec > res.awpSec, 'шаг должен занимать больше времени, чем бег');
    assert.ok(res.crouchSpd < res.walkSpd, 'присед медленнее шага');
    assert.ok(res.pathDist >= res.straightDist - 1e-6, 'путь по навмешу не короче прямой');
    assert.equal(res.floorStepOk, true);
    assert.equal(res.floorStepBad, false);
    assert.equal(res.floorTierOk, true);
  } finally {
    if (fs.existsSync(tmpJs)) fs.unlinkSync(tmpJs);
  }
});
