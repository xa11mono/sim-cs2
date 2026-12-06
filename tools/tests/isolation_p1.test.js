'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..', '..');
const src = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('T4-X1: siteHeat не растёт от мозга T без восприятия CT', () => {
  const brainT = src('engine/bot/brain-t.js');
  assert.equal(brainT.includes('siteHeatPending'), false, 'brain-t.js не должен писать в siteHeatPending');

  const roundSrc = src('engine/match/round.js');
  const ctx = vm.createContext({
    DM: { hypot: Math.hypot },
    bomb: { state: 'live', site: null },
    teamTac: { CT: { call: null } },
    teamIntel: { CT: { sig: [] } },
    SITES: { A: { x: 100, y: 100 }, B: { x: 900, y: 900 } },
    siteHeatPending: {},
    siteHeat: { A: 1, B: 1 },
  });
  const m = /function ctObserveSiteHeat\(\)\{[\s\S]*?\n\}/.exec(roundSrc);
  assert.ok(m, 'ctObserveSiteHeat должен быть определён в round.js');
  vm.runInContext(m[0], ctx);

  // CT не видел и не слышал выход -> siteHeatPending остаётся пустым
  ctx.ctObserveSiteHeat();
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.siteHeatPending)), {});

  // CT увидел/услышал контакт у B -> помечен B, но не A
  ctx.teamIntel.CT.sig.push({ type: 'spotted', x: 920, y: 880 });
  ctx.ctObserveSiteHeat();
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.siteHeatPending)), { B: 1 });
});

test('T4-X3: intelKnownKillerPos и teamDeath не сливают истинные координаты скрытого убийцы', () => {
  const intelSrc = src('engine/know/intel.js');
  const m = /function intelKnownKillerPos\([\s\S]*?\n\}/.exec(intelSrc);
  assert.ok(m, 'intelKnownKillerPos должен существовать');

  const killer = { id: 'T0', x: 777, y: 888 };
  const victim = { id: 'CT0', team: 'CT', heardSound: null };
  const ctx = vm.createContext({
    tick: 500,
    TICK_HZ: 64,
    bots: [killer],
    beliefLast: { CT: {} },
  });
  vm.runInContext(m[0], ctx);

  // Невидимый и неслышимый убийца -> null (не killer.x!)
  assert.equal(ctx.intelKnownKillerPos('CT', victim, killer, false), null);

  // Слышимый выстрел -> только шумные координаты heardSound
  victim.heardSound = { src: 'T0', tick: 495, x: 710, y: 840 };
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.intelKnownKillerPos('CT', victim, killer, false))), { x: 710, y: 840 });

  // Живой тиммейт видит -> подтверждённые координаты
  victim.heardSound = null;
  ctx.bots.push({ id: 'CT1', team: 'CT', alive: true, _visible: [killer] });
  assert.deepEqual(JSON.parse(JSON.stringify(ctx.intelKnownKillerPos('CT', victim, killer, false))), { x: 777, y: 888 });

  // voice.js больше не читает att.x/att.y при !B.visible
  const voiceSrc = src('engine/know/voice.js');
  const vd = /function teamDeath\([\s\S]*?\n\}/.exec(voiceSrc);
  assert.ok(vd && !vd[0].includes('att.x') && !vd[0].includes('att.y'), 'teamDeath не должен читать att.x/att.y');
});

test('T4-X6/B2/A3: fight.js читает dmgLo вместо _hitOut, скрытый lastShotTick и reloadUntil изолированы', () => {
  const fightSrc = src('engine/bot/fight.js');
  assert.equal(fightSrc.includes('_hitOut'), false, 'fight.js больше не должен читать _hitOut');
  assert.equal(src('engine/bot/contact.js').includes('_hitOut'), false, 'contact.js больше не должен читать _hitOut');
  assert.equal(src('engine/sense/sound.js').includes('b.reloadUntil'), false, 'sound.js больше не должен передавать b.reloadUntil');

  const kls = /function knownLastShotTick\([\s\S]*?\n\}/.exec(fightSrc);
  assert.ok(kls);
  const ctx = vm.createContext({});
  vm.runInContext(kls[0], ctx);
  const enemy = { id: 'T1', lastShotTick: 999 };
  const bot = { id: 'CT1', _visible: [], heardSound: null, _shotAtBy: null };
  assert.equal(ctx.knownLastShotTick(bot, enemy), -1, 'невидимый и неслышимый выстрел AWP не раскрывается');
  bot.heardSound = { src: 'T1', tick: 950 };
  assert.equal(ctx.knownLastShotTick(bot, enemy), 950, 'учитывается только воспринятый выстрел');
});
