// Two different tactical cards must launch their own map plan and reach their
// declared situation through the same controls the owner uses.
'use strict';
const assert = require('node:assert/strict'), path = require('node:path'), {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
(async () => {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({viewport: {width: 1600, height: 1000}}), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route(/^https?:/, r => r.abort());
    await page.goto(pathToFileURL(path.resolve(process.argv[2])).href);
    await page.waitForSelector('#btnLab', {timeout: 120000});
    await require('../measure/dv_state.js').stopFrames(page);
    const ev = code => page.evaluate(src => window.__ev(src), code);
    const cards = await ev('(function(){var seen={},out=[];labTacCats().forEach(function(g){g.items.forEach(function(c){if(c.cfg.tTac&&!seen[c.cfg.tTac]){seen[c.cfg.tTac]=1;out.push({cat:g.id,id:c.id,tac:c.cfg.tTac,sit:c.sit});}});});return out.slice(0,2);})()');
    assert.equal(cards.length, 2);
    cards.push({cat: 'mech:decide', id: 'SL-08-04', style: 'rush', site: 'B', sit: 'sit:execute'});
    cards.push({cat: 'mech:decide', id: 'SL-08-07', style: 'fake', sit: 'sit:execute'});
    const runs = [];
    for (const card of cards) {
      await page.click('#btnLab');
      assert.deepEqual(await page.locator('#labMenu .tabs .tab').allTextContents(), ['Тактика', 'Механики', 'Ошибки']);
      if (card.id.startsWith('SL-')) await page.click('.tabs [data-cat^="mech:"]');
      await page.locator('.nav [data-cat=' + JSON.stringify(card.cat) + ']').click();
      await page.locator('[data-card=' + JSON.stringify(card.id) + ']').click();
      assert.ok(await page.locator('.labCard.on img[src^="data:image/"]').count(), 'map-derived scenario scheme');
      await page.fill('#labSeed', '3');
      await page.selectOption('#labLead', '-1');
      await page.getByText('Настройки условий', {exact: true}).click(); await page.check('#labStrict');
      const history = await ev('LABV.store.history.length');
      await page.click('#labGo');
      await page.waitForFunction(n => window.__ev('LABV.store.history.length > ' + n + ' && !!LABV.run && !MK.busy'), history, {timeout: 300000});
      const target = await ev('LABV.run.eventTick');
      assert.notEqual(target, null, 'the selected situation occurred');
      await ev('labSeek(' + target + '); 1');
      await page.waitForFunction(t => window.__ev('tick === ' + t + ' && !MK.busy'), target, {timeout: 120000});
      const run = await ev('clockPause(true); ({scenario:LABV.run.scenario, tac:teamTac.T.tac.id, style:teamTac.T.tac.style, site:teamTac.T.tac.site, eventTick:LABV.run.eventTick, start:LABV.cfg.start, reached:labStartReached(LABV.cfg.start), tick:tick})');
      assert.equal(run.scenario, card.id); if (card.tac) assert.equal(run.tac, card.tac);
      if (card.style) assert.equal(run.style, card.style); if (card.site) assert.equal(run.site, card.site);
      assert.equal(run.start, card.sit); assert.notEqual(run.eventTick, null); assert.equal(run.reached, true);
      assert.ok(await page.locator('#labTl').count(), 'game event timeline');
      runs.push(run);
    }
    if (await ev('MAP.name.toLowerCase() === "mirage"')) {
      await page.click('#btnLab'); await page.click('.tabs [data-cat^="mech:"]'); await page.click('[data-cat="mech:decide"]');
      await page.locator('[data-card="SL-08-03"]').click();
      assert.equal(await page.locator('#labGo').count(), 0, 'missing Ramp + Connector play cannot launch an unrelated round');
      assert.ok((await page.locator('#labMenu').textContent()).includes('I-4-lab1'));
    }
    assert.notEqual(runs[0].tac, runs[1].tac); assert.deepEqual(errors, []);
    console.log(JSON.stringify({ok: true, cards: runs}, null, 2));
  } finally { await browser.close(); }
})().catch(e => { console.error(e.stack); process.exitCode = 1; });
