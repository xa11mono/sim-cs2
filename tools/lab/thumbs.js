// (28.11, Scenario Lab S-1) Картинки карточек лаборатории — кадры нашего 3D-вида (view/view3d.js) по районам карты: сайт A, сайт B, мид,
// спавн T, спавн CT. Карточка берёт район по своему тексту (view/lab.js labThumb). Выход — view/lab-thumbs.js (LAB_THUMBS[карта][район] —
// JPEG data URI ~320×180). Игру не меняет (только показ). Запуск: node tools/lab/thumbs.js <sim-mirage.html> <sim-ancient.html>
'use strict';
const fs = require('fs'), path = require('path'), url = require('url');
const OUT = path.join(__dirname, '..', '..', 'view', 'lab-thumbs.js'), pages = process.argv.slice(2);
(async () => {
  const { chromium } = require('playwright'), br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), T = {};
  for (const sim of pages) {
    const pg = await br.newPage({ viewport: { width: 1280, height: 800 } }); await pg.route(/^https?:/, r => r.abort());
    await pg.goto(url.pathToFileURL(path.resolve(sim)).href); await pg.waitForFunction(() => typeof window.__ev === 'function', null, { timeout: 120000 }); await pg.waitForTimeout(1500);
    const map = await pg.evaluate(() => window.__ev('String(MAP.name || "").toLowerCase()'));
    // районы: сайты и мид — из набора карты (SITES, GEO), спавны — центр своих на заморозке первого раунда
    const R = await pg.evaluate(() => window.__ev('freshMatch(1); clockPause(true); var c = function(t){ var L = bots.filter(function(b){ return b.team === t; }); return {x: L.reduce(function(s, b){ return s + b.x; }, 0)/L.length, y: L.reduce(function(s, b){ return s + b.y; }, 0)/L.length}; };' +
      'JSON.stringify({A: {x: SITES.A.x, y: SITES.A.y}, B: {x: SITES.B.x, y: SITES.B.y}, mid: GEO.ctMid ? {x: GEO.ctMid.x, y: GEO.ctMid.y} : {x: (SITES.A.x + SITES.B.x)/2, y: (SITES.A.y + SITES.B.y)/2}, tspawn: c("T"), ctspawn: c("CT")})'));
    const regions = JSON.parse(R); T[map] = {};
    await pg.evaluate(() => window.__ev('OBS.on = false; if(typeof d3Toggle === "function") d3Toggle(true); D3.cam = "view"; D3.noTags = true; 1'));
    for (const [k, p] of Object.entries(regions)) {
      await pg.evaluate(([x, y]) => window.__ev('var __r = document.getElementById("cv").getBoundingClientRect(); view.scale = 1.6; view.panX = __r.width/2 - ' + x + '*view.scale; view.panY = __r.height/2 - ' + y + '*view.scale; D3.yaw = D3.yawT = 0.6; D3.pitch = D3.pitchT = 0.85; 1'), [p.x, p.y]);
      await pg.waitForTimeout(900);
      const uri = await pg.evaluate(() => { const src = document.getElementById('cv3') && !document.getElementById('cv3').hidden ? document.getElementById('cv3') : document.getElementById('cv');
        const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), sw = src.width, sh = Math.round(sw*9/16);
        g.drawImage(src, 0, Math.max(0, (src.height - sh)/2), sw, Math.min(sh, src.height), 0, 0, 320, 180); return c.toDataURL('image/jpeg', 0.72); });
      T[map][k] = uri;
    }
    await pg.close();
  }
  await br.close();
  fs.writeFileSync(OUT, '// [хозяева: —] (Scenario Lab S-1) картинки карточек — кадры 3D-вида по районам карты; ПРОИЗВОДНЫЙ: node tools/lab/thumbs.js <страницы>\nvar LAB_THUMBS = ' + JSON.stringify(T) + ';\n');
  console.log('картинок: ' + Object.values(T).reduce((s, m) => s + Object.keys(m).length, 0) + ', ' + Math.round(fs.statSync(OUT).size/1024) + ' КБ → view/lab-thumbs.js');
})().catch(e => { console.error(e); process.exitCode = 2; });
