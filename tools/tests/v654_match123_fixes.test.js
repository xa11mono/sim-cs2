"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

function loadCore(mapName) {
  return load(path.join(ROOT, "dist", `core-${mapName}.js`));
}

test("Волна 1.1 и 2: Mirage seed=123 12800 тиков — производительность < 4500 мс, 0 RUN_JUMP, 0 progress-timeout", () => {
  const ev = loadCore("mirage");
  const res = ev(`(function(){
    freshMatch(123);
    var win6800 = 0, maxTick = 0, maxTickWin6800 = 0, ticksOver250 = 0, runJumps = 0, ptTotal = 0;
    var prevJC = {}, prevPT = {};
    for(var i = 0; i < 12800; i++){
      var t0 = performance.now();
      stepTick();
      var dt = performance.now() - t0;
      if(tick > 200){
        if(dt > maxTick) maxTick = dt;
        if(dt >= 250) ticksOver250++;
      }
      if(tick > 6800 && tick <= 7400){
        win6800 += dt;
        if(dt > maxTickWin6800) maxTickWin6800 = dt;
      }
      bots.forEach(function(b){
        if(b._jc && b._jc.kind === "runjump" && prevJC[b.id] !== b._jc.t){ runJumps++; prevJC[b.id] = b._jc.t; }
        if(b._route && b._route.why === "progress-timeout" && prevPT[b.id] !== b._route.t){ ptTotal++; prevPT[b.id] = b._route.t; }
      });
    }
    return {
      win_6800_7400_ms: +win6800.toFixed(1),
      maxTick: +maxTick.toFixed(1),
      maxTickWin6800: +maxTickWin6800.toFixed(1),
      ticksOver250: ticksOver250,
      runJumps: runJumps,
      ptTotal: ptTotal,
      errs: simEvIn.errs || []
    };
  })()`);
  assert.ok(res.win_6800_7400_ms < 4500, `Окно 6800–7400 заняло ${res.win_6800_7400_ms} мс`);
  assert.ok(res.maxTickWin6800 < 250, `Максимальный тик в окне 6800–7400: ${res.maxTickWin6800} мс >= 250 мс`);
  assert.ok(res.ticksOver250 <= 1, `Слишком много тиков >= 250 мс: ${res.ticksOver250} (maxTick=${res.maxTick})`);
  assert.equal(res.runJumps, 0, "Найдены стохастические RUN_JUMP");
  assert.equal(res.ptTotal, 0, "Найдены progress-timeout");
  assert.deepEqual(res.errs, []);
});

test("Волна 1.2: живой постраунд, событие roundCard и формат CS2-баннера без отсчёта", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      SIM_SHOW = true;
      freshMatch(17);
      for(var i = 0; i < 60 && roundState === "freeze"; i++) stepTick();
      endRound("T", "elim");
      var cardEv = SHOW_Q.filter(function(e){ return e[0] === "roundCard"; })[0] || null;
      var aliveT = bots.filter(function(b){ return b.team === "T" && b.alive; });
      var p0 = aliveT.map(function(b){ return {id: b.id, x: b.x, y: b.y}; });
      var endStateOk = roundState === "ending";
      var moved = false;
      for(var k = 0; k < 48; k++){
        stepTick();
        aliveT.forEach(function(b, idx){
          if(b.alive && DM.hypot(b.x - p0[idx].x, b.y - p0[idx].y) > 4) moved = true;
        });
      }
      return {
        cardEv: cardEv,
        endStateOk: endStateOk,
        aliveCountT: aliveT.length,
        moved: moved,
        errs: simEvIn.errs || []
      };
    })()`);
    assert.equal(res.endStateOk, true, `${mapName}: ожидался roundState=ending`);
    assert.ok(res.cardEv && res.cardEv[1] === "T", `${mapName}: событие roundCard не попало в SHOW_Q`);
    assert.ok(res.aliveCountT > 0 && res.moved, `${mapName}: боты должны двигаться в постраунде`);
    assert.deepEqual(res.errs, []);
  }
  const kfJs = fs.readFileSync(path.join(ROOT, "view", "hud", "killfeed.js"), "utf8");
  assert.match(kfJs, /пришёл с ножом на перестрелку/);
  assert.match(kfJs, /Самый ценный игрок/);
  assert.match(kfJs, /rc-ribbon/);
  assert.match(kfJs, /rc-echo/);
  assert.match(kfJs, /rc-mvp/);
  assert.ok(!/до следующего раунда/i.test(kfJs), "В карточке раунда не должно быть обратного отсчёта");
});

test("Волна 3: c4Suitability (фейкер vs клатч), knowForgetDead, choosePlant и SMG tapFrom=280", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      freshMatch(290928);
      for(var i = 0; i < 60 && roundState === "freeze"; i++) stepTick();
      teamTac.T.phase = "setup";
      var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
      ts.forEach(function(b, idx){ b.tRole = idx === 0 ? "lurker" : idx === 1 ? "entry" : "rifler"; });
      var faker = ts[0];
      var fakeSuit = c4Suitability(faker, teamTac.T, ts);
      var entryB = ts[1];
      var entrySuit = c4Suitability(entryB, teamTac.T, ts);
      var clutchSuit = c4Suitability(faker, teamTac.T, [faker]);

      // knowForgetDead: удаляет мёртвого и промоутит живой звук из _soundBuf
      var ctB = bots.find(function(b){ return b.team === "CT" && b.alive; });
      var tDead = ts[0], tLive = ts[1];
      tDead.alive = false;
      var sDead = {x: tDead.x, y: tDead.y, z: tDead.z, tick: tick - 2, team: "T", src: tDead.id, kind: "shots", occl: false};
      var sLive = {x: tLive.x, y: tLive.y, z: tLive.z, tick: tick - 1, team: "T", src: tLive.id, kind: "steps", occl: false};
      ctB._soundBuf = [sDead, sLive];
      knowSound(ctB, sDead, "hearing");
      knowIntel(ctB, {x: tDead.x, y: tDead.y, z: tDead.z, tick: tick - 2, id: tDead.id, src: "spotted"}, "sight");
      knowForgetDead(ctB, tDead.id, {x: tDead.x, y: tDead.y});
      var promotedLive = !!(ctB.heardSound && ctB.heardSound.src === tLive.id);
      var intelCleared = ctB.lastIntel === null;

      // choosePlant при безопасной обстановке
      var pick = choosePlant(teamTac.T);
      return {
        fakeAvoid: !!(fakeSuit && fakeSuit.avoid),
        entryPenalty: entrySuit ? entrySuit.penalty : 0,
        clutchAvoid: !!(clutchSuit && clutchSuit.avoid),
        clutchFlag: !!(clutchSuit && clutchSuit.clutch),
        promotedLive: promotedLive,
        intelCleared: intelCleared,
        hasPick: !!(pick && pick.pt && Number.isFinite(pick.pt.x)),
        errs: simEvIn.errs || []
      };
    })()`);
    assert.equal(res.fakeAvoid, true, `${mapName}: фейкер/люркер должен избегать C4 при >=2 T`);
    assert.ok(res.entryPenalty >= 250, `${mapName}: entry должен иметь штраф >= 250 к подбору C4`);
    assert.equal(res.clutchAvoid, false, `${mapName}: в клатче 1vN C4 должна быть допустима`);
    assert.equal(res.clutchFlag, true, `${mapName}: должен стоять флаг clutch`);
    assert.equal(res.promotedLive, true, `${mapName}: knowForgetDead должен промоутить звук живого врага`);
    assert.equal(res.intelCleared, true, `${mapName}: knowForgetDead должен очищать lastIntel мёртвого`);
    assert.equal(res.hasPick, true, `${mapName}: choosePlant должен вернуть точку`);
    assert.deepEqual(res.errs, []);
  }
  const shootJs = fs.readFileSync(path.join(ROOT, "engine", "bot", "shoot.js"), "utf8");
  assert.match(shootJs, /tier\s*===\s*4[\s\S]*?280/, "Для SMG (tier === 4) должен использоваться tapFrom = 280");
});

test("Волна 4: CT-Mid, защита bombDown в ctSiteCanLeave и чистый войс за 3 раунда (Mirage и Ancient)", () => {
  for (const [mapName, seed] of [["mirage", 123], ["ancient", 7]]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      SIM_SHOW = true;
      var badWho = [], badText = [], conflicts = [];
      simEvOn("voiceFeed", function(ph){
        if(ph !== "out") return;
        var v = voiceLines && voiceLines[0];
        if(!v) return;
        if(["колл", "IGL", "CT", "T", "?"].indexOf(v.who) >= 0) badWho.push({r: roundNum, t: tick, who: v.who, text: v.text});
        if(/ПЕРЕКОЛЛ|отбой колла/.test(v.text)) badText.push({r: roundNum, t: tick, who: v.who, text: v.text});
        var bd = teamTac.CT && teamTac.CT.bombDown;
        if(v.team === "CT" && bd && !(bomb && bomb.state === "planted")){
          var dA = DM.hypot(bd.x - SITES.A.x, bd.y - SITES.A.y);
          var dB = DM.hypot(bd.x - SITES.B.x, bd.y - SITES.B.y);
          var bdSite = Math.min(dA, dB) < 750 ? (dA <= dB ? "A" : "B") : null;
          if(bdSite && new RegExp("\\\\b" + bdSite + "\\\\s+(чистый|пустой)|" + bdSite + ".*отбой").test(v.text)){
            conflicts.push({r: roundNum, t: tick, bdSite: bdSite, text: v.text});
          }
        }
      });
      freshMatch(${seed});
      for(var i = 0; i < 60 && roundState === "freeze"; i++) stepTick();
      var estMid = intelEstimate("CT", GEO.ctMid.x, GEO.ctMid.y, 750, 4*TICK_HZ);
      var ctsAll = bots.filter(function(b){ return b.team === "CT" && b.alive; });
      var ancA = ctsAll[0];
      ctsAll.forEach(function(b, idx){
        if(idx === 0) intentProposeTask(b, {x: SITES.A.x, y: SITES.A.y}, SITES.A, true, "anchor");
        else intentProposeTask(b, {x: SITES.B.x, y: SITES.B.y}, SITES.B, true, "anchor");
      });
      teamTac.CT.bombDown = {x: SITES.A.x, y: SITES.A.y, tick: tick};
      teamTac.CT.saving = false;
      var leaveWithBombDown = ctSiteCanLeave(ancA, "A", "B");
      teamTac.CT.bombDown = null;
      var spkT = voiceSpeaker("T"), spkCT = voiceSpeaker("CT");
      var spkTOk = !!(spkT && bots.some(function(b){ return b.team === "T" && b.alive && b.id === spkT; }));
      var spkCTOk = !!(spkCT && bots.some(function(b){ return b.team === "CT" && b.alive && b.id === spkCT; }));

      freshMatch(${seed});
      while(roundNum <= 3 && tick < 25000) stepTick();
      return {
        estMidOk: !!(estMid && Number.isFinite(estMid.n)),
        leaveWithBombDown: leaveWithBombDown,
        spkTOk: spkTOk,
        spkCTOk: spkCTOk,
        badWho: badWho,
        badText: badText,
        conflicts: conflicts,
        errs: simEvIn.errs || []
      };
    })()`);
    assert.equal(res.estMidOk, true, `${mapName}: intelEstimate CT Mid должен принимать x, y`);
    assert.equal(res.leaveWithBombDown, false, `${mapName}: нельзя уходить с сайта, пока bombDown на нём`);
    assert.equal(res.spkTOk, true, `${mapName}: voiceSpeaker('T') должен вернуть живого игрока T`);
    assert.equal(res.spkCTOk, true, `${mapName}: voiceSpeaker('CT') должен вернуть живого игрока CT`);
    assert.deepEqual(res.badWho, [], `${mapName}: безликие спикеры в войсе`);
    assert.deepEqual(res.badText, [], `${mapName}: устаревшие шаблоны ПЕРЕКОЛЛ/отбой колла`);
    assert.deepEqual(res.conflicts, [], `${mapName}: конфликт колла при выбитой бомбе`);
    assert.deepEqual(res.errs, []);
  }
});

test("Волна 5: команда autosave в coreCmd и интеграция в публичных HTML", () => {
  for (const mapName of ["mirage", "ancient"]) {
    const ev = loadCore(mapName);
    const res = ev(`(function(){
      freshMatch(123);
      for(var i = 0; i < 120; i++) stepTick();
      var r = coreCmd({cmd: "autosave"});
      return {
        autosave: !!(r && r.autosave),
        tickMatch: !!(r && r.tick === tick && r.tick > 0),
        hasS: !!(r && (r.packed || (r.S && typeof r.S === "object"))),
        meta: r && r.meta ? r.meta : null
      };
    })()`);
    assert.equal(res.autosave, true, `${mapName}: coreCmd({cmd:'autosave'}) должен вернуть autosave:true`);
    assert.equal(res.tickMatch, true, `${mapName}: tick в autosave не совпал`);
    assert.equal(res.hasS, true, `${mapName}: отсутствует снимок S в autosave`);
    assert.ok(res.meta && res.meta.matchNum === 123 && typeof res.meta.roundNum === "number" && typeof res.meta.seriesDone === "boolean");

    const html = fs.readFileSync(path.join(ROOT, `${mapName}-radar.html`), "utf8");
    assert.match(html, /id="autosaveBar"/, `${mapName}-radar.html: отсутствует #autosaveBar`);
    assert.match(html, /sim-cs2-autosave/, `${mapName}-radar.html: отсутствует sim-cs2-autosave`);
    assert.match(html, /autosave/, `${mapName}-radar.html: отсутствует обработчик autosave`);
  }
});
