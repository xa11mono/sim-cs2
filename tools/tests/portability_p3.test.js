'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const cp = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const PY = process.platform === 'win32' ? 'python' : 'python3';

function bootCore(mapName) {
  const tmpJs = path.join(require('node:os').tmpdir(), `core_p3_${mapName}_${process.pid}.js`);
  try {
    const built = cp.spawnSync(PY, [path.join(ROOT, 'tools/node/core_build.py'), '--map', mapName, tmpJs], {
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
    return ctx;
  } finally {
    if (fs.existsSync(tmpJs)) fs.unlinkSync(tmpJs);
  }
}

test('T4-P3: переносимость рассадки CT (ctSeatRoles) и ретейк-выбора (ctSetupIsRetake) на Mirage и Ancient', () => {
  const mirage = bootCore('mirage');
  const mRes = mirage.__ev(`(function(){
    freshMatch(1);
    var cts = bots.filter(function(b){ return b.team === "CT"; });
    var roles = cts.map(function(b){ return b.tRole; });
    var retA = CT_SETUPS.filter(function(S){ return ctSetupIsRetake(S, "A"); }).map(function(S){ return S.id; });
    var retB = CT_SETUPS.filter(function(S){ return ctSetupIsRetake(S, "B"); }).map(function(S){ return S.id; });
    return { roles: roles, uniq: new Set(roles).size, retA: retA, retB: retB };
  })()`);
  assert.equal(mRes.uniq, 5, 'на Mirage все 5 CT-ролей распределены');
  assert.ok(mRes.retA.length > 0, 'на Mirage выделены ретейк-подходящие расстановки для A');
  assert.ok(mRes.retB.length > 0, 'на Mirage выделены ретейк-подходящие расстановки для B');

  const ancient = bootCore('ancient');
  const aRes = ancient.__ev(`(function(){
    freshMatch(1);
    var std = CT_SETUPS.find(function(S){ return S.id === "std212"; });
    var cts = bots.filter(function(b){ return b.team === "CT"; });
    cts.forEach(function(b){ b._seatSide = null; b._seatRole = null; b.tRole = "rotator"; });
    ctSeatRoles(std);
    var rolesAfter = cts.map(function(b){ return b._seatRole || b.tRole; });
    var retA = CT_SETUPS.filter(function(S){ return ctSetupIsRetake(S, "A"); }).map(function(S){ return S.id; });
    var retB = CT_SETUPS.filter(function(S){ return ctSetupIsRetake(S, "B"); }).map(function(S){ return S.id; });
    return { roles: rolesAfter, uniq: new Set(rolesAfter).size, retA: retA, retB: retB };
  })()`);
  assert.equal(aRes.uniq, 5, 'на Ancient даже при std212 без roles ctSeatRoles назначает все 5 ролей');
  assert.ok(aRes.retA.includes('retakeA'));
  assert.ok(aRes.retB.includes('retakeB'));
});

test('T4-P3: runtime-contract проверяет обе карты и выводит явные portability-уведомления', () => {
  const res = cp.spawnSync(PY, [path.join(ROOT, 'tools/map/map_check.py'), '--runtime-contract'], {
    cwd: ROOT,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, res.stderr || res.stdout);
  assert.match(res.stdout, /ancient notice:/);
  assert.match(res.stdout, /mirage notice:/);
});
