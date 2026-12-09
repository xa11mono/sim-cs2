"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const http = require("node:http");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function withCore(mapName, fnStr) {
  const tmpJs = path.join(os.tmpdir(), `core_p2b_${mapName}_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", mapName, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      const res = EV(${JSON.stringify(fnStr)});
      process.stdout.write(String(res));
    `;
    const run = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, (run.stderr || "") + "\n" + (run.stdout || ""));
    return JSON.parse(run.stdout);
  } finally {
    fs.rmSync(tmpJs, { force: true });
  }
}

function makeThinWallsWorld(withHullSecond) {
  // Две тонкие вертикальные треугольные стены на x=200 (wax≈0?) и x=250 (дистанция 50u), между ними проходимый пол (z=0), либо tri + hull
  // M: X0=-500, Y0=500, unit=1, cell=20, W=50, B=4 => мир 0..1000 в px и world совпадает при X0=0,Y0=1000,k2=1/20...
  // Упростим: X0=0, Y0=1000, unit=1, cell=1, B=4, W=1000 -> k2 = unit/cell = 1 => wax = x, way = 1000 - y
  const W = 1000, B = 4, BN = Math.ceil(W / B);
  const M = {
    X0: 0, Y0: 1000, unit: 1, cell: 1, W, B, BN,
    mats: ["wood_crate", "concrete"],
    tri: null, triFlag: null, triMat: null, triZ: null,
    hullP: new Float32Array(0), hullOff: new Uint32Array(1), hullFlag: new Uint8Array(0), hullMat: new Uint8Array(0),
    fill: [],
    bSeen: new Uint32Array(BN * BN), bStamp: 0,
    bTri: Array.from({ length: BN * BN }, () => []),
    bHull: Array.from({ length: BN * BN }, () => []),
    floors: { st: new Uint32Array(W * W + 1), z: new Float32Array(W * W), kind: new Uint8Array(W * W) },
    sight: null, nade: null, sky: null
  };
  // Заполняем полы: всюду z=0 (kind=1), чтобы airGap видел пол между стенами!
  for (let i = 0; i < W * W; i++) {
    M.floors.st[i] = i;
    M.floors.z[i] = 0;
    M.floors.kind[i] = 1;
  }
  M.floors.st[W * W] = W * W;

  const tris = [];
  const triMats = [];
  function addQuadX(xVal, y0, y1, z0, z1, matIdx) {
    const wy0 = M.Y0 - y0, wy1 = M.Y0 - y1;
    tris.push(xVal, wy0, z0, xVal, wy1, z0, xVal, wy1, z1);
    tris.push(xVal, wy0, z0, xVal, wy1, z1, xVal, wy0, z1);
    triMats.push(matIdx, matIdx);
  }
  // Первая тонкая стена на x=200 (wood_crate = 0)
  addQuadX(200, 300, 700, -10, 120, 0);
  if (!withHullSecond) {
    // Вторая тонкая стена на x=250 (зазор 50u <= maxThick=90, между ними пол z=0)
    addQuadX(250, 300, 700, -10, 120, 0);
  } else {
    // Вторая стена — hull (x=240..255)
    M.hullP = new Float32Array([
      -1, 0, 0, -240,  // x >= 240
       1, 0, 0, 255,   // x <= 255
       0, -1, 0, -(1000 - 700),
       0, 1, 0, (1000 - 300),
       0, 0, -1, 10,
       0, 0, 1, 120
    ]);
    M.hullOff = new Uint32Array([0, 6]);
    M.hullFlag = new Uint8Array([3]);
    M.hullMat = new Uint8Array([0]);
  }
  const nTri = triMats.length;
  M.tri = new Float32Array(tris);
  M.triFlag = new Uint8Array(nTri).fill(3);
  M.triMat = new Uint8Array(triMats);
  M.triZ = new Float32Array(nTri * 2);
  for (let k = 0; k < nTri; k++) {
    M.triZ[k * 2] = -10;
    M.triZ[k * 2 + 1] = 120;
  }
  const st = new Uint32Array(W * W + 1);
  const lo = [], hi = [];
  const wallXs = withHullSecond ? [200, ...Array.from({ length: 16 }, (_, i) => 240 + i)] : [200, 250];
  const wallSet = new Set(wallXs);
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const c = y * W + x;
      st[c] = lo.length;
      if (wallSet.has(x) && y >= 300 && y <= 700) {
        lo.push(-10);
        hi.push(120);
        const bk = Math.floor(y / B) * BN + Math.floor(x / B);
        for (let k = 0; k < nTri; k++) if (!M.bTri[bk].includes(k)) M.bTri[bk].push(k);
        if (withHullSecond && x >= 240 && !M.bHull[bk].includes(0)) M.bHull[bk].push(0);
      }
    }
  }
  st[W * W] = lo.length;
  M.sight = { st, lo: new Float32Array(lo), hi: new Float32Array(hi) };
  M.nade = M.sight;
  M.sky = M.sight;
  return M;
}

test("T2B.1 (DEF-E05 bulletVictim 3D): фильтр по Z при skip=null и visLine от wbExit.z", () => {
  const out = withCore("mirage", `(function(){
    freshMatch(1);
    while (roundState === "freeze") stepTick();
    bots.forEach(function(b){ b.alive = false; });
    var sh = bots[0], m = bots[1];
    sh.alive = true; m.alive = true; sh.team = "T"; m.team = "CT";
    sh.crouching = false; m.crouching = false;
    // Чистое место в центре сайта A на полу
    var cx = SITES.A.x, cy = SITES.A.y, fz = visFloorAt(cx, cy);
    movePlace(sh, cx - 30, cy, true); navSetZ(sh, fz);
    movePlace(m, cx + 30, cy, true);

    // 1) Мишень выше на 120u на том же XY-луче при skip=null -> НЕ должна задеваться!
    navSetZ(m, fz + 120);
    var hitDiffFloor = bulletVictim(sh, cx + 100, cy, null);

    // 2) Мишень на одном этаже -> попадание
    navSetZ(m, fz);
    var hitSameFloor = bulletVictim(sh, cx + 100, cy, null);

    // 3) Проверка wbExit.z: ставим shZ != wbExit.z — спускаем sh вниз, но wbExit.z оставляем на уровне груди m,
    // и под m нет разницы, если visLine от wbExit.z свободна, но sh ниже под перекрытием или на другом уровне.
    // Проверим также передачу ez в bulletLineHit: m на +120u, skip=null, без стены, ez=fz -> null.
    navSetZ(m, fz + 120);
    var origApply = applyDamage, dmgHits = 0;
    applyDamage = function(){ dmgHits++; return origApply.apply(this, arguments); };
    var lineHitDiffZ = bulletLineHit(sh, cx + 100, cy, null, 123, "тест", { ez: fz });

    // 4) Проверка wbExit на границе этажей (Underpass vs Mid): если wbExit на этаже -368+44, а мишень на -168 (Mid) -> hasLOS/visLine должен проверять от wbExit.z, а не от sh.z=-168!
    // Синтетический тест: m на Mid (z=-168), sh далеко или тоже на Mid, но wbExit под полом Underpass (878, 737, z=-368+44=-324)
    movePlace(sh, 840, 737, true); navSetZ(sh, visFloorAt(840, 737, -168));
    movePlace(m, 910, 737, true); navSetZ(m, visFloorAt(910, 737, -168));
    var fUnder = visFloorAt(878, 737, -368);
    var hitThroughUnderFloor = bulletVictim(sh, 950, 737, null, { x: 878, y: 737, z: fUnder + 44 }, sh.z);

    return JSON.stringify({
      hitDiffFloor: hitDiffFloor ? hitDiffFloor.id : null,
      hitSameFloor: hitSameFloor ? hitSameFloor.id : null,
      lineHitDiffZ: lineHitDiffZ ? lineHitDiffZ.id : null,
      dmgHits: dmgHits,
      hitThroughUnderFloor: hitThroughUnderFloor ? hitThroughUnderFloor.id : null
    });
  })()`);

  assert.equal(out.hitDiffFloor, null, "bulletVictim(skip=null) не должен попадать в игрока на +120u выше по Z");
  assert.ok(out.hitSameFloor, "bulletVictim(skip=null) должен попадать в игрока на том же этаже");
  assert.equal(out.lineHitDiffZ, null, "bulletLineHit должен учитывать ez при skip=null");
  assert.equal(out.dmgHits, 0, "bulletLineHit не должен наносить урон при разнице Z > 76");
  assert.equal(out.hitThroughUnderFloor, null, "bulletVictim должен проверять видимость от wbExit.z (под полом), а не от sh.z (на верхнем этаже)");
});

test("T2B.2 (DEF-E05 m3TraceSolids + b._spam vs contact)", () => {
  require(path.join(ROOT, "tools/dmath/global.js"));
  const G3 = require(path.join(ROOT, "engine/map/geometry3d.js"));
  const oldR7 = G3.R7 ? G3.R7.mode : null;
  try {
    if (G3.R7) G3.R7.mode = "ts";
    const mTriTri = makeThinWallsWorld(false);
    const segsTri = G3.m3TraceSolids(mTriTri, 150, 500, 44, 300, 500, 44, "sight", 6, 90);
    assert.equal(segsTri.length, 2, `Две тонкие стены с полом между ними должны давать 2 сегмента, получено ${segsTri.length}: ${JSON.stringify(segsTri)}`);
    assert.ok(segsTri[0].thickU <= 16 && segsTri[1].thickU <= 16, "Толщина тонких стен не должна склеиваться в 50u");

    const mTriHull = makeThinWallsWorld(true);
    const segsHull = G3.m3TraceSolids(mTriHull, 150, 500, 44, 300, 500, 44, "sight", 6, 90);
    assert.equal(segsHull.length, 2, `Тонкая стена + hull за 40u должны давать 2 сегмента (tri + hull), получено ${segsHull.length}: ${JSON.stringify(segsHull)}`);
    assert.equal(segsHull[0].prim, "tri");
    assert.equal(segsHull[1].prim, "hull");
  } finally {
    if (G3.R7 && oldR7 != null) G3.R7.mode = oldR7;
  }

  const arbiterOut = withCore("mirage", `(function(){
    freshMatch(1);
    while (roundState === "freeze") stepTick();
    bots.forEach(function(o){ o.alive = false; });
    var b = bots.find(function(x){ return x.team === "CT"; });
    var foe = bots.find(function(x){ return x.team === "T"; });
    b.alive = true; foe.alive = true;
    b.weapon = WEAPONS.AK; b.ammo = 30; b._knife = false; b._sawEnemy = false;
    var fz = visFloorAt(SITES.A.x, SITES.A.y);
    movePlace(b, SITES.A.x - 40, SITES.A.y, true); navSetZ(b, fz);
    movePlace(foe, SITES.A.x + 40, SITES.A.y, true); navSetZ(foe, visFloorAt(SITES.A.x + 40, SITES.A.y));
    var wbPt = { x: SITES.A.x - 40, y: SITES.A.y - 120, z: fz };
    var fakeTrace = { ok: true, mat: "wood", mult: 0.7, exit: { x: wbPt.x, y: wbPt.y + 40, z: fz + 44 } };
    b._spam = { pt: wbPt, wb: true, wbTrace: fakeTrace, seen: true, bursts: 1, bullets: 3, shot: 0, nextBurst: tick, until: tick + 64 };
    b._contactT = tick; b._lastSawT = tick;
    contactSetContact(b, { id: foe.id, x: foe.x, y: foe.y, z: foe.z, tick: tick, until: tick + 64, lock: true });
    var arb = lookArbiterR(b);
    var hasContactCand = (arb.C || []).some(function(c){ return c.kind === "contact" && c.sc > 4; });
    lookFace(b, Math.atan2(wbPt.y - b.y, wbPt.x - b.x), "test");
    b.nextShotTick = 0;
    var firedWb = 0;
    simEvOn("wallbangBullet", function(ph){ if (ph === "in") firedWb++; });
    smokeSpamTick();
    return JSON.stringify({ kind: arb.kind, lvl: arb.lvl, hasContactCand: hasContactCand, firedWb: firedWb });
  })()`);

  assert.equal(arbiterOut.hasContactCand, true, "В тесте должен присутствовать конкурирующий кандидат contact с sc > 4");
  assert.equal(arbiterOut.kind, "spam", `При активном b._spam.wb арбитр взгляда должен выбирать spam, а не ${arbiterOut.kind}`);
  assert.equal(arbiterOut.firedWb, 1, "smokeSpamTick должен реально вызывать wallbangBullet");
});

test("T2B.3 (AD-09 3D fireSmoked): дым на другом этаже не тушит огонь в Underpass", () => {
  const out = withCore("mirage", `(function(){
    freshMatch(1);
    while (roundState === "freeze") stepTick();
    var zLow = visFloorAt(878, 737, -368);
    var zHigh = visFloorAt(878, 737, -168);
    var fireSimple = { x: 878, y: 737, z: zLow, type: "molly", born: tick, until: tick + 400 };
    var fireFlames = { x: 878, y: 737, z: zLow, type: "molly", born: tick, until: tick + 400, flames: [{ x: 878, y: 737, z: zLow, r: 40, delay: 0 }] };
    var smUpper = { x: 878, y: 737, z: zHigh, born: tick - 30, until: tick + 900 };
    var smSame = { x: 878, y: 737, z: zLow, born: tick - 30, until: tick + 900 };
    return JSON.stringify({
      zLow: zLow, zHigh: zHigh,
      diffFloorSimple: fireSmoked(fireSimple, [smUpper]),
      diffFloorFlames: fireSmoked(fireFlames, [smUpper]),
      sameFloorSimple: fireSmoked(fireSimple, [smSame]),
      sameFloorFlames: fireSmoked(fireFlames, [smSame])
    });
  })()`);
  assert.ok(Math.abs(out.zHigh - out.zLow) > 150, `Ожидались разные этажи Underpass vs Mid, получено ${out.zLow} vs ${out.zHigh}`);
  assert.equal(out.diffFloorSimple, false, "Смок на Mid не должен тушить молотов в Underpass (круг)");
  assert.equal(out.diffFloorFlames, false, "Смок на Mid не должен тушить молотов в Underpass (flames)");
  assert.equal(out.sameFloorSimple, true, "Смок на том же этаже должен тушить молотов (круг)");
  assert.equal(out.sameFloorFlames, true, "Смок на том же этаже должен тушить молотов (flames)");
});

test("T2B.4 (DEF-E07 диагностика и режимы): sbTick, dvPlace, labSit(sideswitch), trace.js без monkey-patch, nick в клатче, _dumpVoice", () => {
  const traceSrc = fs.readFileSync(path.join(ROOT, "engine/debug/trace.js"), "utf8");
  const selfSrc = fs.readFileSync(path.join(ROOT, "engine/nades/self.js"), "utf8");

  const out = withCore("mirage", `(function(){
    freshMatch(1);
    while (roundState === "freeze") stepTick();
    var rst0 = roundStartTick;
    sbTick();
    var rstMoved = roundStartTick - rst0;

    // dvPlace z check
    var b = bots[0];
    navSetZ(b, 0);
    DEMOV.R = { players: { P0: { track: [[0, b.x, b.y, -187.5, 0.5, 0, 100, "AK-47"], [10, b.x, b.y, -187.5, 0.5, 0, 100, "AK-47"]] } } };
    DEMOV.t0 = tick;
    DEMOV.BOT = { P0: b };
    dvPlace();
    var dvZ = b.z;
    DEMOV.R = null; DEMOV.BOT = {};

    // labSit sideswitch + pistol
    SIDE_TEAM = { T: "sp", CT: "fa" };
    roundNum = 1;
    labRecStart();
    labRecTick();
    SIDE_TEAM = { T: "fa", CT: "sp" };
    roundNum = 2;
    labRecTick();
    var sideSw = labSit("sideswitch");
    var pistol2 = labSit("pistol");

    // roundClutchResult nick check
    SHOW_Q.length = 0;
    clutchInfo = { id: "CT0", team: "CT", n: 2 };
    roundClutchResult("CT");
    var bannerText = (SHOW_Q.find(function(e){ return e && e[0] === "banner"; }) || [])[1] || "";

    return JSON.stringify({
      rstMoved: rstMoved,
      dvZ: dvZ,
      sideSw: sideSw,
      pistol2: pistol2,
      hasDlogAfterFn: typeof dlogAfterTeamBrains === "function",
      bannerText: bannerText,
      ct0Nick: nick("CT0")
    });
  })()`);

  assert.equal(out.rstMoved, 1, "sbTick должен двигать roundStartTick на +1");
  assert.equal(out.dvZ, -187.5, "dvPlace должен восстанавливать координату z из q[3]");
  assert.equal(out.sideSw, true, "labSit('sideswitch') должен распознавать смену сторон по SIDE_TEAM");
  assert.equal(out.pistol2, true, "labSit('pistol') должен распознавать вторую пистолетку после смены сторон");
  assert.equal(out.hasDlogAfterFn, true, "Должна существовать явная функция dlogAfterTeamBrains()");
  assert.equal(/teamBrains\s*=\s*function/.test(traceSrc), false, "trace.js не должен делать runtime monkey-patch teamBrains");
  assert.ok(out.bannerText.includes(out.ct0Nick) && !out.bannerText.includes("CT0"),
    `Баннер клатча должен содержать ник ${out.ct0Nick}, а не ID: ${out.bannerText}`);
  assert.equal(/_dumpVoice\s*!==\s*roundNum/.test(selfSrc), true, "engine/nades/self.js должен проверять b._dumpVoice !== roundNum (каждый раунд)");
});

async function checkMapWallbangUI(br, baseUrl, mapName, minSpots) {
  const pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
  const errs = [];
  pg.on("pageerror", e => errs.push("pageerror: " + e.message));
  pg.on("console", m => { if (m.type() === "error") errs.push("console: " + m.text()); });
  pg.on("response", r => { if (r.status() >= 400) errs.push(`http ${r.status()}: ${r.url()}`); });
  try {
    await pg.goto(`${baseUrl}/${mapName}-radar.html`, { waitUntil: "domcontentloaded" });
    await pg.locator("details.dd > summary", { hasText: "Слои" }).waitFor({ state: "visible", timeout: 15000 });
    await pg.locator("details.dd > summary", { hasText: "Слои" }).click();
    await pg.waitForSelector("#chkWallbang", { state: "visible", timeout: 5000 });

    await pg.click("#chkWallbang");
    await pg.locator("details.dd > summary", { hasText: "Слои" }).click();
    await pg.waitForFunction(() => {
      const el = document.getElementById("chkWallbang");
      return !!(el && el._wbVpkSummary && el._wbLegendRect);
    }, null, { timeout: 15000 });

    const scanStats = await pg.evaluate(() => {
      const el = document.getElementById("chkWallbang");
      const s = el._wbVpkSummary;
      const legRaw = el._wbLegendRect || null;
      const cvEl = document.getElementById("cv");
      const cvRect = cvEl ? cvEl.getBoundingClientRect() : { left: 0, top: 0 };
      const leg = legRaw ? { x: cvRect.left + legRaw.x, y: cvRect.top + legRaw.y, w: legRaw.w, h: legRaw.h } : null;
      if (!s) return { hasFn: false };
      const overlaps = (a, b) => !!(a && b && a.w > 0 && b.width > 0 && a.x < b.right && (a.x + a.w) > b.left && a.y < b.bottom && (a.y + a.h) > b.top);
      const plTRect = document.getElementById("plT")?.getBoundingClientRect();
      const plCTRect = document.getElementById("plCT")?.getBoundingClientRect();
      const econRect = document.getElementById("econ")?.getBoundingClientRect();
      const sbRect = document.getElementById("scoreboard")?.getBoundingClientRect();
      const vcRect = document.getElementById("voice")?.getBoundingClientRect();
      return {
        hasFn: true,
        total: s.total,
        ak: s.ak,
        awpOnly: s.awpOnly,
        first: s.first,
        sp: s.first && s.first.sp ? { x: cvRect.left + s.first.sp.x, y: cvRect.top + s.first.sp.y } : null,
        leg,
        overlapPlT: overlaps(leg, plTRect),
        overlapPlCT: overlaps(leg, plCTRect),
        overlapEcon: overlaps(leg, econRect),
        overlapScoreboard: overlaps(leg, sbRect),
        overlapVoice: overlaps(leg, vcRect)
      };
    });

    assert.equal(scanStats.hasFn, true, `${mapName}: должна существовать функция wbVpkScan()`);
    assert.ok(scanStats.total >= minSpots, `${mapName}: VPK-прострелов ожидалось >= ${minSpots}, получено ${scanStats.total}`);
    assert.ok(scanStats.ak > 0 && scanStats.awpOnly > 0, `${mapName}: нужны и AK (${scanStats.ak}), и AWP-only (${scanStats.awpOnly}) прострелы`);
    assert.ok(scanStats.leg, `${mapName}: wbLegend должна экспортировать chkWallbang._wbLegendRect`);
    assert.equal(scanStats.overlapPlT, false, `${mapName}: легенда не должна перекрывать левую панель #plT`);
    assert.equal(scanStats.overlapPlCT, false, `${mapName}: легенда не должна перекрывать правую панель #plCT`);
    assert.equal(scanStats.overlapEcon, false, `${mapName}: легенда не должна перекрывать панель #econ`);
    assert.equal(scanStats.overlapScoreboard, false, `${mapName}: легенда не должна перекрывать табло #scoreboard`);
    assert.equal(scanStats.overlapVoice, false, `${mapName}: легенда не должна перекрывать панель #voice`);

    // Наведение на первый VPK-прострел -> должен появиться #wbTip с материалом и уроном
    assert.ok(scanStats.sp, `${mapName}: должна быть экранная координата первого прострела`);
    await pg.mouse.move(scanStats.sp.x, scanStats.sp.y);
    await pg.waitForTimeout(120);
    const tipInfo = await pg.evaluate(() => {
      const el = document.getElementById("wbTip");
      return {
        visible: el && el.style.display === "block",
        text: el ? el.innerText : ""
      };
    });
    assert.equal(tipInfo.visible, true, `${mapName}: #wbTip должен показываться при наведении на VPK-прострел`);
    assert.ok(/AK|AWP/i.test(tipInfo.text) && /VPK/i.test(tipInfo.text), `${mapName}: подсказка должна показывать VPK и урон AK/AWP: ${tipInfo.text}`);

    // Shift+клик x2 проба 3D-прострела
    await pg.keyboard.down("Shift");
    await pg.mouse.click(scanStats.sp.x - 12, scanStats.sp.y);
    await pg.mouse.click(scanStats.sp.x + 12, scanStats.sp.y);
    await pg.keyboard.up("Shift");
    await pg.waitForTimeout(100);
    const probeOk = await pg.evaluate(() => {
      const st = document.getElementById("chkWallbang")._wbProbe;
      return !!(st && st.a && st.b && st.cache && st.cache.byW && st.cache.byW.AWP);
    });
    assert.equal(probeOk, true, `${mapName}: Shift+клик x2 должен строить пробу 3D-прострела`);

    const shotDir = path.join(ROOT, "rebuild/perf-audit/v653_phase2b");
    fs.mkdirSync(shotDir, { recursive: true });
    await pg.screenshot({ path: path.join(shotDir, `${mapName}_wallbang_layer.png`) });
    assert.deepEqual(errs, [], `${mapName}: консольные ошибки: ${errs.join("; ")}`);
  } finally {
    await pg.close();
  }
}

test("T2B.5 (DEF-B05 / MARK-18): полный VPK-слой «Прострелы» на Mirage и Ancient без перекрытия HUD", async () => {
  // Проверяем через статический http-сервер текущей рабочей директории (или 8081), но поднимаем локальный раздатчик корня ROOT чтобы гарантированно тестировать свежую сборку из рабочего дерева
  const mime = { ".html": "text/html; charset=utf-8", ".js": "application/javascript", ".json": "application/json", ".png": "image/png", ".woff2": "font/woff2" };
  const srv = http.createServer((req, res) => {
    const clean = (req.url || "/").split("?")[0];
    if (clean === "/favicon.ico") { res.writeHead(204); res.end(); return; }
    if (clean === "/_api/marks") { res.writeHead(200, { "Content-Type": "application/json" }); res.end("[]"); return; }
    const rel = clean === "/" ? "mirage-radar.html" : clean.replace(/^\/+/, "");
    const fp = path.join(ROOT, rel);
    if (!fp.startsWith(ROOT) || !fs.existsSync(fp) || fs.statSync(fp).isDirectory()) {
      res.writeHead(404); res.end("not found: " + clean); return;
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(fp)] || "application/octet-stream" });
    fs.createReadStream(fp).pipe(res);
  });
  await new Promise(resolve => srv.listen(0, "127.0.0.1", resolve));
  const port = srv.address().port;
  const br = await chromium.launch({ viewport: { width: 1280, height: 720 } });
  try {
    await checkMapWallbangUI(br, `http://127.0.0.1:${port}`, "mirage", 150);
    await checkMapWallbangUI(br, `http://127.0.0.1:${port}`, "ancient", 80);
  } finally {
    await br.close();
    srv.close();
  }
});
