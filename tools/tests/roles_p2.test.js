'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..', '..');
const src = rel => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('T4-X9: все потребители роли роумера используют isRoamer/ctRoleNow, слот CT4 не прибит к b.role', () => {
  assert.equal(src('engine/sense/fov.js').includes('bot.role'), false);
  assert.equal(src('engine/bot/move.js').includes('bot.role'), false);
  assert.equal(src('engine/bot/engagements.js').includes('.role === "roamer"'), false);
  assert.equal(src('engine/bot/fight-state.js').includes('bot.role === "roamer"'), false);
  assert.equal(src('engine/match/weapons-bots.js').includes('b.id==="CT4") ? "roamer"'), false);
  assert.ok(src('engine/team/ct-setup.js').includes('function isRoamer(b)'));
});

test('T4-X10: 2-1-2 ротатор и роумер используют согласованный hot/ko2 из siteHeat без захардкоженного A/B', () => {
  const s = src('engine/bot/brain-ct-players.js');
  assert.equal(s.includes('var ks = "A";'), false, 'ротатор 2-1-2 не должен хардкодить ks = "A"');
  assert.ok(s.includes('var ks = siteHeat.A >= siteHeat.B ? "A" : "B";'));
  assert.ok(s.includes('proRolePost(b, "roam", PRO_ROLE.roam212, GEO[ko2].anchor, GEO[ko2].tEntry, "anchor2"+ko2)'));
});
