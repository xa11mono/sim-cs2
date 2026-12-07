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

test('T5-P2: статическая проверка _tagUntil, hasLOS с Z, фантомных BAL.* и E5/E6 гранат', () => {
  assert.doesNotMatch(read('engine/bot/shoot.js'), /shotSetTagUntil|BAL\.hbHead/);
  assert.doesNotMatch(read('engine/bot/move.js'), /_tagUntil/);
  assert.doesNotMatch(read('engine/match/items.js'), /shotSetTagUntil/);
  assert.doesNotMatch(read('engine/match/round.js'), /shotSetTagUntil/);
  assert.doesNotMatch(read('engine/bot/fight-state.js'), /BAL\.awpSide|kF\s*=/);
  assert.doesNotMatch(read('engine/bot/brain-t.js'), /BAL\.ppFix|BAL\.syncGrace|BAL\.syncNeed/);
  assert.doesNotMatch(read('engine/bot/fight.js'), /BAL\.stepHearMul|BAL\.dangerWalkThr/);
  assert.doesNotMatch(read('engine/core/tick-step.js'), /BAL\.turnRate|BAL\.stepHearMul/);
  assert.match(read('engine/nades/decide.js'), /sm\.team === "CT"/);
  assert.match(read('engine/bot/look.js'), /visFloorAt\(q\.x,\s*q\.y,\s*b\.z\)/);
  assert.match(read('engine/bot/fight.js'), /lo\.z != null \? lo\.z : visFloorAt\(lo\.x,\s*lo\.y,\s*b\.z\)/);
});

test('T5-P2: динамика на Mirage: botLane не привязан к цифре id, nadeAimLimit(flash)<=200, разрыв графа не ведёт через стены', () => {
  const tmpJs = path.join(require('node:os').tmpdir(), `core_t5p2_${process.pid}.js`);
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
      var ct1 = bots.find(function(b){ return b.id === "CT1"; });
      var ct2 = bots.find(function(b){ return b.id === "CT2"; });
      // один игрок на спавне -> 0.5
      bots.filter(function(b){ return b.team === "CT" && b !== ct1; }).forEach(function(b){ b.x = 0; b.y = 0; b.baseX = 0; b.baseY = 0; });
      var soloLane = botLane(ct1);
      // двое рядом -> разные полосы (не 0.5)
      ct2.x = ct1.x + 20; ct2.y = ct1.y; ct2.baseX = ct2.x; ct2.baseY = ct2.y; ct2.z = ct1.z;
      var pairA = botLane(ct1), pairB = botLane(ct2);
      var flashLim = nadeAimLimit("flash", true);
      // разрыв графа: отключаем стартовый участок (и ближайшие к нему в 50 ед.) в R7/TS
      var fz = zoneOf(ct1.baseX, ct1.baseY, ct1.z);
      var nearIds = NAVAREAS.filter(function(a){
        var c = zoneCentroid(a);
        return a.id === fz.id || DM.hypot(c.x - ct1.baseX, c.y - ct1.baseY) < 120;
      }).map(function(a){ return a.id; });
      var saved = {};
      nearIds.forEach(function(id){ saved[id] = zoneGraph[id]; zoneGraph[id] = []; });
      var prevR7 = R7.mode; R7.mode = "ts";
      var brokenPath = buildWaypointPath(ct1.baseX, ct1.baseY, ct1.z, SITES.A.x, SITES.A.y, SITES.A.z || 0, "CT");
      nearIds.forEach(function(id){ zoneGraph[id] = saved[id]; });
      R7.mode = prevR7;
      // I-21: угол взгляда b.facing всегда в [-Math.PI, Math.PI] во фризе и игре
      var maxAbsFacing = 0;
      for(var t = 0; t < 1200; t++){
        stepTick();
        bots.forEach(function(b){ if(b.facing !== undefined){ var a = Math.abs(b.facing); if(a > maxAbsFacing) maxAbsFacing = a; } });
      }
      return { soloLane: soloLane, pairA: pairA, pairB: pairB, flashLim: flashLim, brokenLen: brokenPath.length, maxAbsFacing: maxAbsFacing };
    })()`);
    assert.equal(res.soloLane, 0.5, 'одинокий бот идёт по центру (0.5), а не по цифре id');
    assert.notEqual(res.pairA, res.pairB, 'соседние союзники расходятся по разным полосам');
    assert.ok(res.flashLim <= 200, `допуск флешки должен быть <= 200 (получено ${res.flashLim})`);
    assert.equal(res.brokenLen, 0, 'при разрыве графа зон путь не ведёт по прямой сквозь стены');
    assert.ok(res.maxAbsFacing <= Math.PI + 1e-9, `I-21: |facing| превысил PI (${res.maxAbsFacing})`);
  } finally {
    if (fs.existsSync(tmpJs)) fs.unlinkSync(tmpJs);
  }
});
