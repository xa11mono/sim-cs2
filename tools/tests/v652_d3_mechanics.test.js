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
  const tmpJs = path.join(os.tmpdir(), `core_d3_${mapName}_${process.pid}.js`);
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

test("D3 контракт знаний, механики боя/задач, 3D-взгляд и метаморфная изоляция", () => {
  const res = withBuiltCore("mirage", (EV) => {
    const out = {};

    // 1. A2 + A8: реальный звук / прямой контакт не затираются последующим call/fade
    out.a2a8 = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      var b = bots.find(function(o){ return o.team === "CT" && o.alive; });
      knowSound(b, null); knowIntel(b, null);

      // (а) без реального звука call принимается и в heardSound, и в _heardCall
      knowSound(b, {x: 100, y: 200, tick: tick, team: "T", src: "T0", kind: "call"});
      var callOnlyKind = b.heardSound && b.heardSound.kind;

      // (б) свежий реальный "hit" не должен затираться последующим "call" или "fade"
      knowSound(b, {x: 300, y: 400, tick: tick, team: "T", src: "T1", kind: "hit"});
      knowSound(b, {x: 500, y: 600, tick: tick, team: "T", src: "T2", kind: "call"});
      knowSound(b, {x: 550, y: 620, tick: tick, team: "T", src: "?", kind: "fade"});
      var keptHit = b.heardSound && b.heardSound.kind === "hit" && b.heardSound.x === 300;
      var savedCall = b._heardCall && b._heardCall.kind === "fade" && b._heardCall.x === 550;

      // (в) прямой spotted в lastIntel не затирается call
      knowIntel(b, {x: 310, y: 410, tick: tick, id: "T1", src: "spotted"});
      knowIntel(b, {x: 700, y: 800, tick: tick, src: "call"});
      var keptSpot = b.lastIntel && b.lastIntel.src === "spotted" && b.lastIntel.x === 310;

      return { callOnlyKind: callOnlyKind, keptHit: keptHit, savedCall: savedCall, keptSpot: keptSpot };
    })()`);

    // 2. A3 + A6: reloadHeard не читает скрытый b.weapon.reload, а союзники получают инфу с задержкой readyAt
    out.a3a6 = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      var ct0 = bots.find(function(o){ return o.id === "CT0"; });
      var ct1 = bots.find(function(o){ return o.id === "CT1"; });
      var t0 = bots.find(function(o){ return o.id === "T0"; });
      t0.x = 1200; t0.y = 600; t0.baseX = 1200; t0.baseY = 600;
      ct0.x = 1260; ct0.y = 600; ct0.baseX = 1260; ct0.baseY = 600; t0.z = ct0.z;
      ct1.x = 1650; ct1.y = 600; ct1.baseX = 1650; ct1.baseY = 600; ct1.z = ct0.z;
      [ct0, ct1, t0].forEach(function(o){ o.alive = true; o.hp = 100; o._sawEnemy = false; o.planting = false; o.defusing = false; o._reloading = false; });

      // Оружие врага скрыто (команда CT не видела его) — сравниваем AWP vs USP по скрытому полю reload
      ct0._rlVoice = -999; ct1._rlVoice = -999;
      if(ct0.know && ct0.know.enemies && ct0.know.enemies.T0) ct0.know.enemies.T0.seen = null;
      soundSetHeardReload(ct0, null); soundSetHeardReload(ct1, null);
      equipmentSetWeapon(t0, WEAPONS.AWP);
      reloadHeard(t0, WEAPONS.AWP);
      var uUnknownAwp = ct0._heardReload && ct0._heardReload.until;
      var mateDelay = ct1._heardReload ? (ct1._heardReload.readyAt - tick) : -1;
      var mateBlockedNow = ct1._heardReload ? reloadPeek(ct1) : "none";

      soundSetHeardReload(ct0, null); soundSetHeardReload(ct1, null); ct0._rlVoice = -999;
      equipmentSetWeapon(t0, WEAPONS.USP);
      reloadHeard(t0, WEAPONS.USP);
      var uUnknownUsp = ct0._heardReload && ct0._heardReload.until;

      // Если команда видела оружие врага (know.enemies.T0.seen.weapon = "AWP"), срок использует реальный AWP.reload
      ct0.know = ct0.know || { enemies: {} };
      ct0.know.enemies.T0 = { seen: { weapon: "AWP", tick: tick } };
      soundSetHeardReload(ct0, null); ct0._rlVoice = -999;
      reloadHeard(t0, WEAPONS.AWP);
      var uKnownAwp = ct0._heardReload && ct0._heardReload.until;

      return { sameUnknown: uUnknownAwp === uUnknownUsp, mateDelay: mateDelay, mateBlockedNow: mateBlockedNow, knownDiff: uKnownAwp !== uUnknownUsp };
    })()`);

    // 3. A4: _fadeVoice раздельно по командам
    out.a4 = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      clockSet(tick + ((8 - (tick % 8)) % 8));
      var mid = SITES.A;
      var sm = { x: mid.x, y: mid.y, until: tick + 64, born: tick - 100, team: "T" };
      smokes.push(sm);
      var ct = bots.find(function(o){ return o.team === "CT" && o.alive; });
      var t = bots.find(function(o){ return o.team === "T" && o.alive; });
      var ctP = pickSpots("fadeCT", mid, 1, {rMin: 120, rMax: 300, see: [mid]})[0];
      var tP = pickSpots("fadeT", mid, 1, {rMin: 120, rMax: 300, see: [mid]})[0];
      ct.x = ctP.x; ct.y = ctP.y; ct.baseX = ctP.x; ct.baseY = ctP.y; ct._sawEnemy = false;
      t.x = tP.x; t.y = tP.y; t.baseX = tP.x; t.baseY = tP.y; t._sawEnemy = false;
      var aCt = Math.atan2(mid.y - ct.y, mid.x - ct.x);
      var aT = Math.atan2(mid.y - t.y, mid.x - t.x);
      beliefLast.CT.T4 = { x: mid.x + Math.cos(aCt)*160, y: mid.y + Math.sin(aCt)*160, tick: tick };
      beliefLast.T.CT4 = { x: mid.x + Math.cos(aT)*160, y: mid.y + Math.sin(aT)*160, tick: tick };
      smokeFadeTick();
      return { fv: sm._fadeVoice || null };
    })()`);

    // 4. F4 / У-10: taskKeepUntil — чистый геттер, очистка только в taskLocksTick
    out.f4 = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      var b = bots.find(function(o){ return o.team === "CT" && o.alive; });
      tradeStart(b, {x: b.x, y: b.y}, {x: b.x + 100, y: b.y});
      taskSetFillLock(b, {until: tick + 50, team: "CT", pt: {x: b.x, y: b.y}, ph: null});
      clockSet(tick + 400);
      var uT = taskKeepUntil(b, "tradeR");
      var uF = taskKeepUntil(b, "fill");
      var stillThereBefore = !!b._tradeLock && !!b._fillLock;
      taskLocksTick(b);
      var clearedAfter = !b._tradeLock && !b._fillLock;
      return { uT: uT, uF: uF, stillThereBefore: stillThereBefore, clearedAfter: clearedAfter };
    })()`);

    // 5. F3: переназначение и таймаут fetchCover (нет вечного зависания сборщика)
    out.f3 = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      var ts = bots.filter(function(o){ return o.team === "T"; });
      ts.forEach(function(o, i){ o.alive = true; o.tRole = i === 4 ? "lurker" : "support"; o._sawEnemy = false; o.planting = false; o.post = null; o._task = null; });
      var fetcher = ts[0], cov1 = ts[1], cov2 = ts[2];
      teamTac.T.fetchId = fetcher.id; teamTac.T.fetchCover = null;
      fetcher.x = 500; fetcher.y = 500; fetcher.baseX = 500; fetcher.baseY = 500;
      cov1.x = 560; cov1.y = 500; cov1.baseX = 560; cov1.baseY = 500;
      cov2.x = 650; cov2.y = 500; cov2.baseX = 650; cov2.baseY = 500;
      ts[3].alive = false; ts[4].alive = false;
      bomb.state = "dropped"; bomb.carrier = null; bomb.x = 600; bomb.y = 540; bomb.z = fetcher.z || 0;
      tBrain();
      var id1 = teamTac.T.fetchCover && teamTac.T.fetchCover.id;
      cov1.alive = false; // прикрывающий погиб -> должен переназначиться cov2
      tBrain();
      var id2 = teamTac.T.fetchCover && teamTac.T.fetchCover.id;
      cov2.x = 1400; cov2.y = 1400; cov2.baseX = 1400; cov2.baseY = 1400; // далеко (>350), застревает > 4 с
      clockSet(tick + 5*TICK_HZ);
      tBrain();
      var idAfterTimeout = teamTac.T.fetchCover && teamTac.T.fetchCover.id;
      var fetcherToBomb = fetcher.post && Math.hypot(fetcher.post.x - bomb.x, fetcher.post.y - bomb.y) < 30;
      return { id1: id1, id2: id2, idAfterTimeout: idAfterTimeout, fetcherToBomb: fetcherToBomb };
    })()`);

    // 6. B5: postKillDecide — нет слепого пуша при пустом магазине или ослеплении
    out.b5 = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      var sh = bots.find(function(o){ return o.team === "CT" && o.alive; });
      var tg = bots.find(function(o){ return o.team === "T" && o.alive; });
      sh.hp = 100; sh._reloading = false; sh.post = null; sh._task = null;
      sh.blindUntil = tick + 60; sh.ammo = 20;
      var resBlind = postKillDecide(sh, tg, {x: tg.x, y: tg.y}, {x: sh.x, y: sh.y});
      sh.blindUntil = 0; sh.ammo = 0;
      var resEmpty = postKillDecide(sh, tg, {x: tg.x, y: tg.y}, {x: sh.x, y: sh.y});
      return { resBlind: resBlind, resEmpty: resEmpty };
    })()`);

    // 7. H6e + A9: роумер реагирует на собственный звук >4 тиков и выбирает угрожаемый вход
    out.h6e = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      var b = bots.find(function(o){ return o.team === "CT" && isRoamer(o); }) || bots.find(function(o){ return o.team === "CT"; });
      roleSetT(b, "roamer"); b.role = "roamer"; b.state = "patrol"; b.post = null; b.roamChecking = false; b.roamIdx = 0; b._roamSoundLockUntil = 0;
      var rt = ROAM_ROUTES[b.team];
      if(rt && rt.length >= 2){ rt.forEach(function(p){ p.cleared = -99999; }); }
      var farPt = rt && rt.length >= 2 ? rt[rt.length - 1] : null;
      if(farPt){
        knowSound(b, {x: farPt.x, y: farPt.y, tick: tick - 20, team: "T", src: "T0", kind: "steps"});
        updateRoamer(b);
      }
      var idxAfterOwnSound = b.roamIdx;
      var cur = rt[b.roamIdx % rt.length];
      b.baseX = cur.x; b.baseY = cur.y; b.x = cur.x; b.y = cur.y; b.roamTarget = cur; b.roamChecking = false;
      updateRoamer(b);
      var lp = b.roamLookPt;
      return { switchedOnAge20: idxAfterOwnSound !== 0 || (rt && rt.length < 2), hasLookPt: !!(lp && Number.isFinite(lp.x) && Number.isFinite(lp.y)) };
    })()`);

    // 8. §5.3: удержание post-kill pitch в первые 24 тика при остановке + отсутствие мгновенного сброса в 0°
    out.postKillPitch = EV(`(function(){
      freshMatch(7);
      while(roundState === "freeze") stepTick();
      var b = bots.find(function(o){ return o.team === "CT" && o.alive; });
      b._sawEnemy = false; b._nearestEnemyBot = null; b.curSpeed = 0; b.path = [];
      b._aimPitch = -11.5; b._prevAimPitch = -11.5; b._pitchVel = 0; b._killHowT = tick - 2;
      var curves = [];
      for(var k = 0; k < 6; k++){
        clockTick();
        var want = lookWantPitchDeg(b, null);
        pitchTurnStep(b, want);
        curves.push(+b._aimPitch.toFixed(2));
      }
      return { curves: curves, heldNonZero: curves.every(function(v){ return Math.abs(v + 11.5) < 0.1; }) };
    })()`);

    // 9. §5.5: контрфактическая метаморфная проверка (скрытый враг за стеной вне слуха не меняет решений бота)
    out.metamorphic = EV(`(function(){
      function runCase(hiddenShift){
        freshMatch(11);
        while(roundState === "freeze") stepTick();
        var ct = bots.find(function(o){ return o.id === "CT2"; });
        var hidden = bots.find(function(o){ return o.id === "T4"; });
        // Уводим скрытого T4 за заведомо далёкую точку вне видимости и слуха CT2
        var baseX0 = T_SPAWN.x + (hiddenShift ? 90 : 0);
        var baseY0 = T_SPAWN.y + (hiddenShift ? -70 : 0);
        hidden.x = baseX0; hidden.y = baseY0; hidden.baseX = baseX0; hidden.baseY = baseY0;
        if(hiddenShift){ damageSetHp(hidden, 23); equipmentSetWeapon(hidden, WEAPONS.AWP); }
        var snaps = [];
        for(var k = 0; k < 20; k++){
          hidden.x = baseX0; hidden.y = baseY0; hidden.baseX = baseX0; hidden.baseY = baseY0;
          stepTick();
          snaps.push({
            f: ct.facing != null ? +ct.facing.toFixed(6) : null,
            lt: ct.lookTarget ? [Math.round(ct.lookTarget.x), Math.round(ct.lookTarget.y)] : null,
            tag: ct.post ? ct.post.tag : null,
            hs: ct.heardSound ? [ct.heardSound.kind, Math.round(ct.heardSound.x), Math.round(ct.heardSound.y)] : null
          });
        }
        return JSON.stringify(snaps);
      }
      return { same: runCase(false) === runCase(true) };
    })()`);

    console.log(JSON.stringify(out));
  });

  assert.equal(res.a2a8.callOnlyKind, "call");
  assert.equal(res.a2a8.keptHit, true, "свежий hit не должен затираться call/fade");
  assert.equal(res.a2a8.savedCall, true, "колл должен сохраняться в _heardCall");
  assert.equal(res.a2a8.keptSpot, true, "свежий spotted в lastIntel не должен затираться call");

  assert.equal(res.a3a6.sameUnknown, true, "невидимое оружие врага не должно менять _heardReload.until");
  assert.ok(res.a3a6.mateDelay > 0, "союзник должен получать _heardReload с задержкой readyAt > 0");
  assert.equal(res.a3a6.mateBlockedNow, false, "до наступления readyAt reloadPeek не должен срабатывать");
  assert.equal(res.a3a6.knownDiff, true, "известное по зрению оружие (AWP) должно менять ожидаемую длительность перезарядки");

  assert.ok(res.a4.fv && res.a4.fv.CT === 1 && res.a4.fv.T === 1, "smokeFadeTick должен отмечать _fadeVoice раздельно по командам");

  assert.equal(res.f4.uT, 0);
  assert.equal(res.f4.uF, 0);
  assert.equal(res.f4.stillThereBefore, true, "taskKeepUntil обязан быть чистым геттером без мутации");
  assert.equal(res.f4.clearedAfter, true, "taskLocksTick должен очищать истёкшие замки");

  assert.ok(res.f3.id1 && res.f3.id2);
  assert.notEqual(res.f3.id1, res.f3.id2, "после гибели прикрывающего fetchCover должен переназначаться");
  assert.equal(res.f3.idAfterTimeout, null, "после таймаута ожидания fetchCover должен сниматься");
  assert.equal(res.f3.fetcherToBomb, true, "после снятия липкого ожидания сборщик должен идти за бомбой");

  assert.equal(res.b5.resBlind, false, "ослеплённый бот не должен пушить после фрага");
  assert.equal(res.b5.resEmpty, false, "бот с пустым магазином не должен пушить после фрага");

  assert.equal(res.h6e.switchedOnAge20, true, "роумер должен реагировать на собственный звук старше 4 тиков");
  assert.equal(res.h6e.hasLookPt, true);

  assert.equal(res.postKillPitch.heldNonZero, true, "после убийства pitch не должен мгновенно сбрасываться к 0 deg при остановке");
  assert.equal(res.metamorphic.same, true, "скрытое состояние врага вне восприятия не должно менять решения бота");
});
