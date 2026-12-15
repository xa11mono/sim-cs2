"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function loadCore(mapName = "mirage") {
  const src = fs.readFileSync(path.join(ROOT, "dist", `core-${mapName}.js`), "utf8");
  const ctx = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
    Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
    structuredClone, TextEncoder, TextDecoder, URL, WebAssembly,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    performance: { now: () => 100 },
    setTimeout: () => 0, clearTimeout: () => {}
  };
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.document = undefined;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return ctx.__ev;
}

const ev = loadCore("mirage");

test("Блок 4 (REG-010): blindBullet выставляет viaSmoke:true не ломая occl, и smokeSpamTick отвечает", () => {
  const r = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var t = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var mid = zonePoint("Mid") || { x: 1000, y: 1000 };
    var p1 = walk({ x: mid.x - 160, y: mid.y }), p2 = walk({ x: mid.x + 160, y: mid.y });
    moveSetX(ct, p1.x); moveSetY(ct, p1.y); navSetZ(ct, visFloorAt(p1.x, p1.y));
    moveSetX(t, p2.x); moveSetY(t, p2.y); navSetZ(t, visFloorAt(p2.x, p2.y));
    ct.heardSound = null; ct._soundBuf = null; ct._spam = null;
    smokes.push({ x: mid.x, y: mid.y, z: ct.z, born: tick - 3 * 64, until: tick + 15 * 64, r: 120, team: "T" });
    var losDirect = hasLOS(ct.x, ct.y, t.x, t.y, ct.z, t.z);
    blindBullet(t, { x: ct.x, y: ct.y, z: ct.z, spread: 0.01 });
    var hs = ct.heardSound;
    var thr = threatSounds(ct, 160, ["hit", "shots"]);
    smokeSpamTick();
    return {
      losDirect: losDirect,
      hasSound: !!hs,
      occl: hs ? hs.occl : null,
      viaSmoke: hs ? hs.viaSmoke : null,
      thrViaSmoke: thr.some(function(q){ return q.viaSmoke === true; }),
      hasSpam: !!ct._spam
    };
  })()`);
  assert.equal(r.hasSound, true, "CT должен услышать выстрел сквозь дым");
  if (r.losDirect) {
    assert.equal(r.occl, false, "occl при прямой видимости без стены не должен искажаться");
    assert.equal(r.viaSmoke, true, "viaSmoke обязан быть true через активный смок");
    assert.equal(r.thrViaSmoke, true, "threatSounds обязан сохранять viaSmoke");
    assert.equal(r.hasSpam, true, "smokeSpamTick должен отвечать на выстрел сквозь дым");
  }
});

test("Блок 4 (REG-010): обстрел сквозь смок не замораживает в contact:hold (v=0)", () => {
  const r = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var ct = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var t = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var mid = zonePoint("Mid") || { x: 1000, y: 1000 };
    var p1 = walk({ x: mid.x - 160, y: mid.y }), p2 = walk({ x: mid.x + 160, y: mid.y });
    moveSetX(ct, p1.x); moveSetY(ct, p1.y);
    moveSetX(t, p2.x); moveSetY(t, p2.y);
    smokes.push({ x: mid.x, y: mid.y, z: ct.z, born: tick - 3 * 64, until: tick + 15 * 64, r: 120, team: "T" });
    var frozenTicks = 0;
    for(var k = 0; k < 256; k++){
      if(k % 20 === 0 && t.ammo > 0) blindBullet(t, { x: ct.x, y: ct.y, z: ct.z, spread: 0.02 });
      stepTick();
      if(ct.alive && ct.post && ct.post.tag === "contact:hold" && (ct.curSpeed || 0) < 10 && !ct._sawEnemy) frozenTicks++;
    }
    return { frozenTicks: frozenTicks };
  })()`);
  assert.ok(r.frozenTicks < 60, `Ожидалось frozenTicks < 60, получено ${r.frozenTicks}`);
});

test("Блок 4 (REG-011): plantSpotState, перевыбор из огня, точность plantBlock и цейтнот < 5.5 с", () => {
  const r = ev(`(function(){
    freshMatch(120);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    var car = bomb.carrier || bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var S = SITES.A;
    teamTac.T.site = "A"; intentProposeTeamPlan("T", "phase", { tt: teamTac.T, phase: "execute", why: "test" });
    moveSetX(car, S.x); moveSetY(car, S.y); car.baseX = S.x; car.baseY = S.y;
    teamTac.T.plantPick = null;
    var pick = choosePlant(teamTac.T);
    var stOk = plantSpotState(teamTac.T, car);

    // Проверка точки в огне
    fires.push({ x: pick.pt.x, y: pick.pt.y, z: car.z, born: tick, until: tick + 400, r: 90, team: "CT" });
    var stFire = plantSpotState(teamTac.T, car);
    // Проверка чужого сайта (B точка при tac.site === "A")
    var pickB = sitePlantOptions("B").def;
    teamTac.T.plantPick = { pt: { x: pickB.x, y: pickB.y }, kind: "def", postPlan: [], t: tick };
    var stWrongSite = plantSpotState(teamTac.T, car);

    // Восстанавливаем валидную точку, ставим носителя на 42 px в сторону
    fires.length = 0;
    teamTac.T.plantPick = null;
    var pick2 = choosePlant(teamTac.T);
    intentProposeTask(car, pick2.pt, S, true, "plantspot");
    var farPt = null;
    for(var ai = 0; ai < 8 && !farPt; ai++){
      var a = ai * Math.PI / 4, fx = pick2.pt.x + Math.cos(a) * 42, fy = pick2.pt.y + Math.sin(a) * 42;
      if(canPlantAt("A", fx, fy) && !inFire(fx, fy, car.z)) farPt = { x: fx, y: fy };
    }
    moveSetX(car, farPt.x); moveSetY(car, farPt.y); car.baseX = farPt.x; car.baseY = farPt.y;
    var blkNormal = plantBlock(car, teamTac.T, S);
    // Цейтнот (< 5.5 с до конца раунда): аварийный плант разрешён
    var savedStart = roundStartTime;
    roundStartTime = simTime - (ROUND_TIME_SEC - 4.0);
    var stEmerg = plantSpotState(teamTac.T, car);
    var blkEmerg = plantBlock(car, teamTac.T, S);
    roundStartTime = savedStart;
    return {
      stOk: stOk.ok,
      stFireOk: stFire.ok,
      stFireWhy: stFire.why,
      stWrongSiteOk: stWrongSite.ok,
      blkNormal: blkNormal,
      emergFlag: stEmerg.emergency,
      blkEmerg: blkEmerg
    };
  })()`);
  assert.equal(r.stOk, true, "Валидная точка должна давать ok:true");
  assert.equal(r.stFireOk, false, "Точка в огне должна давать ok:false");
  assert.equal(r.stWrongSiteOk, false, "Точка на другом сайте должна давать ok:false");
  assert.ok(r.blkNormal !== null, `plantBlock в 42px при нормальном времени должен блокировать плант, получено null`);
  assert.equal(r.emergFlag, true, "При < 5.5 с должен включаться режим emergency");
  assert.equal(r.blkEmerg, null, `При < 5.5 с аварийный плант на валидной точке должен разрешаться, получено ${r.blkEmerg}`);
});
