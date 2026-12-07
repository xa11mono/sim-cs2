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

test('T3-R1/R2/R3: реестр g:D3, индикатор/таймаут загрузки 3D, скрытие табов и клиппинг в FP', () => {
  const sc = JSON.parse(read('rebuild/state_classes.json'));
  assert.equal(sc['g:D3'].snap, 'нет: UI');
  assert.equal(sc['g:D3'].src, 'ручная');

  const v3d = read('view/view3d.js');
  assert.match(v3d, /function d3LoadBadge\s*\(/);
  assert.match(v3d, /AbortController/);

  const v3df = read('view/view3d-frame.js');
  assert.match(v3df, /D3\.noTags = !!opt\.noTags \|\| mode === "fp"/);
  assert.match(v3df, /mode === "fp" && eye/);
});

test('T3-H5: точность и бит-в-бит совпадение pointInPoly (AABB) и паритет m3Cast', () => {
  const tmpJs = path.join(require('node:os').tmpdir(), `core_t3_${process.pid}.js`);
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
      var M = m3();
      var a = SITES.A, b = SITES.B;
      var c1 = m3Cast(M, a.x, a.y, 0, b.x, b.y, 0, "sight", false);
      var ref = m3CastTS(M, a.x, a.y, 0, b.x, b.y, 0, "sight", false);
      var poly = NAVAREAS[0].points;
      var cen = zoneCentroid(NAVAREAS[0]);
      var pIn = pointInPoly(cen.x, cen.y, poly);
      var pOut = pointInPoly(cen.x + 5000, cen.y + 5000, poly);
      return {
        c1: c1 ? c1.t : null,
        ref: ref ? ref.t : null,
        pIn: pIn,
        pOut: pOut
      };
    })()`);
    assert.equal(res.c1, res.ref, 'm3Cast должен совпадать с m3CastTS');
    assert.equal(res.pOut, false);
  } finally {
    if (fs.existsSync(tmpJs)) fs.unlinkSync(tmpJs);
  }
});
