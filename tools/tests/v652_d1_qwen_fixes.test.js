"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function withBuiltCore(mapName, fn) {
  const tmpJs = path.join(os.tmpdir(), `core_d1_${mapName}_${process.pid}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", mapName, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      (${fn.toString()})(EV);
    `;
    const r = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return JSON.parse(r.stdout.trim().split("\n").pop());
  } finally {
    try { fs.unlinkSync(tmpJs); } catch (e) {}
  }
}

test("D1 H-1 / У-18 / C-5: детерминированный прогрев WARMQ, сохранение магазина при подборе и знаниевый выбор молотова", () => {
  const res = withBuiltCore("mirage", (EV) => {
    const out = {};

    // 1. H-1: WARMQ полностью опустошается к концу freeze в раундах 1, 2 и 3
    out.h1 = EV(`(function(){
      freshMatch(3);
      var rounds = [], prevRs = roundState, guard = 0;
      while(roundNum <= 3 && guard++ < 25000){
        var rsBefore = roundState;
        var qSnap = {ct: WARMQ.CT.q.length, t: WARMQ.T.q.length, spots: WARMQ.spots};
        stepTick();
        if(rsBefore === "live" && prevRs === "freeze"){
          rounds.push({round: roundNum, tick: tick, qBefore: qSnap});
        }
        prevRs = rsBefore;
      }
      return rounds;
    })()`);

    // 2. У-18: подбор основного оружия сохраняет неполный магазин (не сбрасывается updateReload), а смерть на пистолете берёт _onPistol.ammo
    out.u18 = EV(`(function(){
      freshMatch(3);
      while(roundState === "freeze") stepTick();
      var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
      var t = bots.find(function(b){ return b.team === "T" && b.alive; });
      equipmentSetPrimary(t, "AK"); equipmentSetWeapon(t, WEAPONS.AK); reloadSetAmmoFor(t, "AK"); shotSetAmmo(t, 7);
      groundWeapons.length = 0;
      dropWeaponOnDeath(t);
      var dropped = groundWeapons[groundWeapons.length - 1];
      equipmentSetPrimary(ct, null); equipmentSetWeapon(ct, WEAPONS[ct.secondary]); reloadSetAmmoFor(ct, ct.secondary);
      ct.x = dropped.x; ct.y = dropped.y; ct.baseX = dropped.x; ct.baseY = dropped.y;
      weaponPickupTick();
      var atPick = ct.ammo;
      for(var i = 0; i < 5; i++) stepTick();
      var after5 = { ammo: ct.ammo, ammoFor: ct._ammoFor, key: ct.primary };

      var t2 = bots.find(function(b){ return b.team === "T" && b !== t && b.alive; });
      equipmentSetPrimary(t2, "AK"); equipmentSetWeapon(t2, WEAPONS.AK); reloadSetAmmoFor(t2, "AK"); shotSetAmmo(t2, 11);
      soundSetOnPistol(t2, {prim: "AK", ammo: 11});
      equipmentSetWeapon(t2, WEAPONS.GLOCK); reloadSetAmmoFor(t2, "GLOCK"); shotSetAmmo(t2, 17);
      dropWeaponOnDeath(t2);
      var dropPistol = groundWeapons[groundWeapons.length - 1];
      return { droppedAmmo: dropped.ammo, atPick: atPick, after5: after5, dropOnPistolAmmo: dropPistol && dropPistol.ammo };
    })()`);

    // 3. C-5: приоритет свежего kvLast("T") над habitTop/g.anchor и отсутствие утечки скрытого CT без записи в kvLast
    out.c5 = EV(`(function(){
      freshMatch(3);
      while(roundState === "freeze" || tick < roundStartTick + 10*TICK_HZ) stepTick();
      var siteA = SITES.A, gA = GEO.A;
      var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
      var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
      ts.forEach(function(b){ b.nadeTask = null; b.nades.molly = 1; b.x = gA.tEntry.x; b.y = gA.tEntry.y; });
      // (a) Скрытый CT рядом с сайтом, но kvLast("T") пуст -> не должен выбираться по истине
      ct.x = siteA.x + 120; ct.y = siteA.y - 90;
      if(beliefLast.T) Object.keys(beliefLast.T).forEach(function(k){ delete beliefLast.T[k]; });
      teamTac.T.phase = "execute"; teamTac.T.site = "A"; nadeFlags.tExec = false; nadeFlags.tExecSm = true;
      nadeBrains();
      var molA = ts.find(function(b){ return b.nadeTask && b.nadeTask.type === "molly"; });
      var withoutKnowledge = molA ? {x: Math.round(molA.nadeTask.x), y: Math.round(molA.nadeTask.y), why: molA.nadeTask.why} : null;

      // (b) Записываем легальное командное знание kvLast("T")[ct.id] в другой точке сайта -> должен выбрать именно его
      ts.forEach(function(b){ b.nadeTask = null; b.nades.molly = 1; });
      nadeFlags.tExec = false;
      var kx = Math.round(siteA.x + 140), ky = Math.round(siteA.y + 110);
      beliefLast.T[ct.id] = {x: kx, y: ky, tick: tick, src: "spotted"};
      nadeBrains();
      var molB = ts.find(function(b){ return b.nadeTask && b.nadeTask.type === "molly"; });
      var withKnowledge = molB ? {x: Math.round(molB.nadeTask.x), y: Math.round(molB.nadeTask.y), why: molB.nadeTask.why} : null;
      return {
        ctReal: [Math.round(ct.x), Math.round(ct.y)],
        anchor: [Math.round(gA.anchor.x), Math.round(gA.anchor.y)],
        kTarget: [kx, ky],
        withoutKnowledge: withoutKnowledge,
        withKnowledge: withKnowledge
      };
    })()`);

    console.log(JSON.stringify(out));
  });

  assert.equal(res.h1.length, 3, "Должны пройти 3 раунда");
  for (const r of res.h1) {
    assert.equal(r.qBefore.ct, 0, `Раунд ${r.round}: очередь WARMQ.CT должна быть пуста до live`);
    assert.equal(r.qBefore.t, 0, `Раунд ${r.round}: очередь WARMQ.T должна быть пуста до live`);
    assert.equal(r.qBefore.spots, 2, `Раунд ${r.round}: knowSpotBase(CT+T) должен завершиться`);
  }

  assert.equal(res.u18.droppedAmmo, 7);
  assert.equal(res.u18.atPick, 7);
  assert.equal(res.u18.after5.ammo, 7, "updateReload не должен сбрасывать магазин после подбора");
  assert.equal(res.u18.after5.ammoFor, "AK");
  assert.equal(res.u18.dropOnPistolAmmo, 11, "Смерть на пистолете должна ронять _onPistol.ammo основного оружия");

  assert.ok(res.c5.withoutKnowledge, "Молотов без знания должен назначаться на anchor/habit");
  assert.notDeepEqual([res.c5.withoutKnowledge.x, res.c5.withoutKnowledge.y], res.c5.ctReal, "Нельзя подсматривать скрытого CT");
  assert.ok(res.c5.withKnowledge, "Молотов по знанию должен назначаться");
  assert.deepEqual([res.c5.withKnowledge.x, res.c5.withKnowledge.y], res.c5.kTarget, "Должна выбираться свежая цель из kvLast");
  assert.equal(res.c5.withKnowledge.why, "по виденному на сайте");
});
