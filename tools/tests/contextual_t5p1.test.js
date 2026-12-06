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

test('T5-P1: убраны монетки T_SAVE_PRO, LURK_ROUND_P, FORCE_SHARE, fake-plant 0.35 и поправлены мёртвые ветки/порядок midMass', () => {
  const saveRetake = read('engine/team/save-retake.js');
  const brainT = read('engine/bot/brain-t.js');
  const economy = read('engine/team/economy.js');
  const bomb = read('engine/match/bomb.js');
  const brainCt = read('engine/bot/brain-ct.js');
  const postplant = read('engine/bot/brain-t-postplant.js');

  assert.doesNotMatch(saveRetake, /\bvar T_SAVE_PRO\b|function tSaveRoll\b/);
  assert.match(saveRetake, /function tSaveEvaluate\s*\(/);
  assert.doesNotMatch(brainT, /<\s*LURK_ROUND_P/);
  assert.doesNotMatch(economy, /hashRand.*FORCE_SHARE/);
  assert.doesNotMatch(bomb, /<\s*0\.35/);
  assert.ok(brainCt.indexOf('var midMass') < brainCt.indexOf('voiceLog("CT", "bombrot"'), 'midMass объявлен до voiceLog');
  assert.doesNotMatch(postplant, /ppAssign|_ppSplitDone/);
});

test('T5-P1: динамика контекстного сейва (tSaveEvaluate), лёрка и форса без случайной монетки', () => {
  const tmpJs = path.join(require('node:os').tmpdir(), `core_t5p1_${process.pid}.js`);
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
      var t0 = bots.find(function(b){ return b.team === "T"; });
      t0.weapon = WEAPONS.AK; t0.primary = "AK";
      bomb.state = "carried"; bomb.carrier = t0;
      var impossible = tSaveEvaluate([t0], 1, 3, 1.5);
      var even = tSaveEvaluate([t0], 2, 2, 40);
      roundNum = 5;
      bots.filter(function(b){ return b.team === "T"; }).forEach(function(b){ b.money = 3000; });
      teamEco.T.lossLevel = 4;
      var cushionBuy = decideRoundType0("T");
      bots.filter(function(b){ return b.team === "T"; }).forEach(function(b){ b.money = 2600; });
      if(typeof ECO_KNOW !== "undefined" && ECO_KNOW.T){
        Object.keys(ECO_KNOW.T).forEach(function(id){ ECO_KNOW.T[id].m = 5000; ECO_KNOW.T[id].carry = "M4"; });
      }
      teamEco.T.lossLevel = 1;
      score.CT = 0; score.T = 0;
      var tightEco = decideRoundType0("T");
      return { impossible: impossible, even: even, cushionBuy: cushionBuy, tightEco: tightEco, tightWhy: teamEco.T.buyWhy };
    })()`);
    assert.equal(res.impossible, true, 'при невозможном времени до планта в 1v3 нужно сейвить');
    assert.equal(res.even, false, 'при равном счёте бойцов и 40с не сейвим по монетке');
    assert.ok(res.cushionBuy === 'force' || res.cushionBuy === 'half', 'при высокой подушке и avg $3000 берем форс/хаф');
    assert.equal(res.tightEco, 'eco', 'при $2600, полном фулле у CT и низком бонусе копим на фулл: ' + res.tightWhy);
  } finally {
    if (fs.existsSync(tmpJs)) fs.unlinkSync(tmpJs);
  }
});
