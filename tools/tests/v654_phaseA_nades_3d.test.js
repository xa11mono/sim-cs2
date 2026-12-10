"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("Phase A.1: 0 коллизий ID, 100% резолв комбо и 0 карантинных в автовыборе", () => {
  const quar = JSON.parse(fs.readFileSync(path.join(ROOT, "data/maps/lineup_quarantine.json"), "utf8"));
  assert.ok(quar && quar.summary && quar.summary.total === 1083, "lineup_quarantine.json должен покрывать все 1083 записи");

  for (const mapName of ["mirage", "ancient"]) {
    const idxJson = JSON.parse(fs.readFileSync(path.join(ROOT, `data/maps/${mapName}/nades_ai_index.json`), "utf8"));
    const ids = new Set();
    const naiIds = new Set();
    for (const l of idxJson.lineups) {
      assert.ok(!ids.has(l.id), `${mapName}: коллизия l.id=${l.id}`);
      assert.ok(!naiIds.has(l.naiId), `${mapName}: коллизия l.naiId=${l.naiId}`);
      assert.ok(!l.q, `${mapName}: карантинный лайнап попал в active lineups: ${l.naiId}`);
      ids.add(l.id);
      naiIds.add(l.naiId);
    }

    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      var I = naiIndex();
      var missing = [], quarActive = 0;
      (I.lineups || []).forEach(function(l){ if (l.q) quarActive++; });
      (I.combos || []).forEach(function(cb){
        (cb.slots || []).forEach(function(sl){
          var lu = naiLineupById(sl.naiId || sl.lid);
          if (!lu || lu.q) missing.push(cb.id + ":" + (sl.naiId || sl.lid));
        });
      });
      var qFirst = (MAP.nades_ai_index.quarantined || [])[0];
      var qHit = qFirst ? naiLineupById(qFirst.naiId || qFirst.id) : null;
      return {
        lineups: (I.lineups || []).length,
        combos: (I.combos || []).length,
        missing: missing,
        quarActive: quarActive,
        qBlocked: qHit === null
      };
    })()`);
    assert.equal(res.quarActive, 0, `${mapName}: в naiIndex() попали карантинные лайнапы`);
    assert.equal(res.missing.length, 0, `${mapName}: не все слоты комбо зарезолвились: ${res.missing.slice(0, 5)}`);
    assert.equal(res.qBlocked, true, `${mapName}: naiLineupById должен возвращать null для карантина`);
  }
});

test("Phase A.2: сохранение jump/mechJump/spawn/tf и execSlotFlightTicks читает lu.tf", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    var jumpCnt = 0, tfCnt = 0;
    var sample = null;
    (naiIndex().lineups || []).forEach(function(l){
      if (l.aim && (l.aim.jump || l.aim.mechJump)) jumpCnt++;
      if (l.tf > 0) tfCnt++;
      if (!sample && l.mv === "none" && l.aim && l.aim.jump && l.tf > 0) sample = l;
    });
    var aimSample = sample ? luAimFor(nadeCanonType(sample.type), sample.from.x, sample.from.y, sample.to.x, sample.to.y, sample.from.z, sample.to.z, sample.naiId) : null;
    var flTicks = execSlotFlightTicks({ type: "smoke" }, { tf: 3.2, aim: { t: 9.0 } });
    return {
      total: (naiIndex().lineups || []).length,
      jumpCnt: jumpCnt,
      tfCnt: tfCnt,
      aimOk: !!(aimSample && aimSample.jump && aimSample.tf > 0 && aimSample.toZ != null),
      flTicks: flTicks,
      expectedTicks: Math.round(3.2 * TICK_HZ)
    };
  })()`);
  assert.ok(res.jumpCnt > 100, `Ожидались jump-лайнапы, получено ${res.jumpCnt}`);
  assert.equal(res.tfCnt, res.total, "Все активные лайнапы должны иметь время полёта lu.tf > 0");
  assert.equal(res.aimOk, true, "luAimFor должен возвращать jump, tf и toZ по 3D-ключу / naiId");
  assert.equal(res.flTicks, res.expectedTicks, `execSlotFlightTicks должен читать lu.tf (${res.flTicks} vs ${res.expectedTicks})`);
});

test("Phase A.3: Level 1B паритет траекторий flight.js в dist/core >= 98% на Mirage и Ancient", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
    const res = EV(`(function(){
      var M = m3(), tr = nadeTraceFn();
      var total = 0, ok = 0, misses = [];
      (naiIndex().lineups || []).forEach(function(L){
        total++;
        var F = m3Game(M, L.from.x, L.from.y);
        var T = m3Game(M, L.to.x, L.to.y);
        var pos = [F[0], F[1], L.from.z];
        var vel = null, sp = (L.aim && L.aim.spawn) || 0, jmp = !!(L.aim && L.aim.jump);
        if (L.mv !== "none" && L.runup) {
          if (L.runup.relW) pos = L.runup.relW.slice();
          vel = [L.runup.dir[0] * L.runup.speed, L.runup.dir[1] * L.runup.speed, L.runup.vz || 0];
          sp = L.runup.spawn || sp;
          jmp = !!L.runup.jump;
        }
        var st = nadeLaunch({
          pos: pos,
          yaw: L.aim.yaw,
          pitch: L.aim.pitch,
          strength: L.aim.strength,
          duck: !!L.aim.duck,
          jump: jmp,
          spawn: sp,
          vel: vel
        }, tr);
        var fl = nadeFly(L.type, st.p, st.v, tr);
        var tz = L.to.z != null ? L.to.z : T[2];
        var d3 = Math.hypot(fl.det[0] - T[0], fl.det[1] - T[1], fl.det[2] - tz);
        var parityOk = Math.abs(d3 - (L.err || 0)) <= 4.0 && Math.abs(fl.t - (L.tf || fl.t)) <= 0.15;
        if (parityOk) ok++;
        else misses.push({ id: L.naiId, d3: Math.round(d3), err: L.err, t: +fl.t.toFixed(2), tf: L.tf });
      });
      return { total: total, ok: ok, pct: +(100 * ok / Math.max(1, total)).toFixed(2), misses: misses.slice(0, 5) };
    })()`);
    assert.ok(res.pct >= 98.0, `${mapName}: Level 1B паритет ${res.ok}/${res.total} (${res.pct}%) < 98%: ${JSON.stringify(res.misses)}`);
  }
});

test("Phase A.4: 3D-разделение этажей (дым не гасит молотов этажом ниже, HE не разгоняет смок другого этажа, smokeCovered 3D)", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(19);
    while (roundState !== "live") stepTick();
    smokes.length = 0;
    nadesInAir.length = 0;
    // Дым на Stairs / верхнем уровне (z = -38)
    smokes.push({ x: 350, y: 350, z: -38, born: tick, until: tick + 500, team: "T" });

    var coveredSameFloor = smokeCovered(350, 350, "T", -38);
    var coveredLowerFloor = smokeCovered(350, 350, "T", -190);

    // Молотов на Sandwich (z = -168) при смоке на -38 НЕ должен гаснуть
    var maDiffFloor = mollyAreaEval({ x: 350, y: 350, z: -168 }, "molly");
    var maSameFloor = mollyAreaEval({ x: 350, y: 350, z: -38 }, "molly");

    // HE на другом этаже (z = -250) НЕ должен разгонять смок на z = -38
    var smObj = smokes[0];
    var ctTh = bots.find(function(b){ return b.team === "CT"; });
    detonate({ type: "he", x: 350, y: 350, z: -250, team: "CT", thrower: ctTh, id: "he_diff" });
    var holeAfterDiffFloor = smObj.holeUntil || 0;

    // HE на том же этаже (z = -30) ДОЛЖЕН разогнать смок на z = -38
    detonate({ type: "he", x: 350, y: 350, z: -30, team: "CT", thrower: ctTh, id: "he_same" });
    var holeAfterSameFloor = smObj.holeUntil || 0;

    return {
      coveredSameFloor: coveredSameFloor,
      coveredLowerFloor: coveredLowerFloor,
      smokedOutDiffFloor: maDiffFloor.smokedOut,
      smokedOutSameFloor: maSameFloor.smokedOut,
      holeAfterDiffFloor: holeAfterDiffFloor,
      holeAfterSameFloor: holeAfterSameFloor
    };
  })()`);
  assert.equal(res.coveredSameFloor, true, "smokeCovered на том же этаже должен вернуть true");
  assert.equal(res.coveredLowerFloor, false, "smokeCovered на другом этаже (>128u) должен вернуть false");
  assert.equal(res.smokedOutDiffFloor, false, "mollyAreaEval: дым Stairs (-38) не должен гасить молотов Sandwich (-168)");
  assert.equal(res.smokedOutSameFloor, true, "mollyAreaEval: дым на том же этаже должен гасить молотов");
  assert.equal(res.holeAfterDiffFloor, 0, "HE на другом этаже не должен разгонять смок");
  assert.ok(res.holeAfterSameFloor > 0, "HE на том же этаже должен разгонять смок");
});
