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

const evMirage = loadCore("mirage");
const evAncient = loadCore("ancient");

test("Блок 7.3 (REG-016A + REG-016B): войс не раскрывает ники врагов и сохраняет зону смерти (Mirage & Ancient)", () => {
  for (const [name, ev, seed, ticks] of [["mirage", evMirage, 100, 8000], ["ancient", evAncient, 120, 6000]]) {
    const res = ev(`(function(){
      var voices = [];
      var unsub = simEvOn("voiceFeed", function(ph, A){
        if(ph === "in") voices.push({ t: tick, team: A[0], by: A[1] || null, text: String(A[2] || ""), kind: A[3] || null });
      });
      try {
        freshMatch(${seed});
        for(var i = 0; i < ${ticks}; i++) stepTick();
      } finally {
        if(typeof unsub === "function") unsub();
      }
      var idsByTeam = {
        T: bots.filter(function(b){ return b.team === "T"; }).map(function(b){ return { id: b.id, name: b.name || b.id }; }),
        CT: bots.filter(function(b){ return b.team === "CT"; }).map(function(b){ return { id: b.id, name: b.name || b.id }; })
      };
      var nickLeaks = [];
      var missingDeathPlace = [];
      var unknownKillerCalls = 0;
      for(var vi = 0; vi < voices.length; vi++){
        var v = voices[vi];
        var opp = v.team === "T" ? idsByTeam.CT : idsByTeam.T;
        for(var oi = 0; oi < opp.length; oi++){
          var tok = opp[oi].id;
          var esc = tok.replace(/[.*+?^$(){}|[\\]\\\\]/g, "\\\\$&");
          var re = new RegExp("(^|[^A-Za-zА-Яа-я0-9_])" + esc + "([^A-Za-zА-Яа-я0-9_]|$)", "i");
          if(re.test(v.text)){
            nickLeaks.push({ t: v.t, team: v.team, foe: tok, text: v.text });
          }
        }
        if(v.text.indexOf("не видел кто") >= 0){
          unknownKillerCalls++;
          if(/^меня сняли?\\s*[—\\-]\\s*не видел кто/i.test(v.text.trim()) || v.text.indexOf("?") >= 0){
            missingDeathPlace.push(v);
          }
        }
      }
      return { totalVoices: voices.length, unknownKillerCalls, nickLeaks, missingDeathPlace };
    })()`);
    assert.ok(res.totalVoices > 10, `${name}: ожидались голосовые события`);
    assert.equal(res.nickLeaks.length, 0, `${name}: REG-016A запрещает ники врагов в войсе: ${JSON.stringify(res.nickLeaks)}`);
    assert.equal(res.missingDeathPlace.length, 0, `${name}: REG-016B требует зону жертвы при "не видел кто": ${JSON.stringify(res.missingDeathPlace)}`);
  }
});

test("Блок 7.3 (AUD-001/002/003): killEvents отделён от beliefLast, невидимое убийство не раскрывает координаты убийцы", () => {
  const res = evMirage(`(function(){
    freshMatch(100);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    stepTick(); // инициализирует b.know у всех ботов на живом тике
    var ct = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var t = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var c0 = ct[0], c1 = ct[1], t0 = t[0], t1 = t[1];

    // Изолированный сценарий 1: убийца t0 НЕ видел c0 и союзники CT не видели t0
    bots.forEach(function(o){ o._visible = []; if(o._seenAt) o._seenAt = {}; });
    delete beliefLast.CT[t0.id];
    delete beliefLast.T[c0.id];
    if(teamIntel.T.foeDied) teamIntel.T.foeDied.length = 0;
    teamIntel.CT.pend.length = 0;
    var kBefore = roundKillEvents("CT").length;
    knowSound(c1, { x: c0.x + 25, y: c0.y, z: c0.z, tick: tick, team: "T", kind: "step" });
    knowIntel(c1, { x: c0.x + 25, y: c0.y, z: c0.z, tick: tick, src: "sound" });

    intelDeath(c0, t0, "rifle");
    knowKill(t0, c0);
    var kAfter = roundKillEvents("CT");
    var lastEvUnseen = kAfter[kAfter.length - 1] || null;
    var leakedKillerLkp = !!beliefLast.CT[t0.id];
    var pendWithKillerXY = teamIntel.CT.pend.some(function(p){
      return p.sig && p.sig.type === "died" && p.sig.kx != null;
    });
    var clearedSoundOnUnseen = !c1.heardSound;

    // Сценарий 2: убийца t1 видел жертву c1, и c1 видел убийцу t1 (видимая перестрелка); звук был у тиммейта убийцы tOther рядом с c1
    bots.forEach(function(o){ o._visible = []; if(o._seenAt) o._seenAt = {}; });
    t1._visible = [c1];
    c1._visible = [t1];
    var tOther = t[2];
    knowSound(tOther, { x: c1.x + 25, y: c1.y, z: c1.z, tick: tick, team: "CT", kind: "step" });
    knowIntel(tOther, { x: c1.x + 25, y: c1.y, z: c1.z, tick: tick, src: "sound" });
    intelDeath(c1, t1, "rifle");
    knowKill(t1, c1);
    var kAfterSeen = roundKillEvents("CT");
    var lastEvSeen = kAfterSeen[kAfterSeen.length - 1] || null;
    var kAfterSeenT = roundKillEvents("T");
    var lastEvSeenT = kAfterSeenT[kAfterSeenT.length - 1] || null;
    var clearedSoundOnSeen = !tOther.heardSound;

    return {
      kDelta: kAfter.length - kBefore,
      lastEvUnseenPosKnown: lastEvUnseen ? lastEvUnseen.posKnown : null,
      leakedKillerLkp,
      pendWithKillerXY,
      clearedSoundOnUnseen,
      lastEvSeenPosKnown: lastEvSeen ? lastEvSeen.posKnown : null,
      lastEvSeenTPosKnown: lastEvSeenT ? lastEvSeenT.posKnown : null,
      clearedSoundOnSeen
    };
  })()`);
  assert.ok(res.kDelta >= 1, "Должна добавляться запись в killEvents");
  assert.equal(res.lastEvUnseenPosKnown, false, "При невидимом убийстве posKnown должен быть false");
  assert.equal(res.leakedKillerLkp, false, "beliefLast не должен мгновенно получать координаты невидимого убийцы");
  assert.equal(res.pendWithKillerXY, false, "Отложенный died-колл не должен нести координаты невидимого убийцы");
  assert.equal(res.clearedSoundOnUnseen, false, "Невидимый knowKill не должен стирать локальный звук");
  assert.equal(res.lastEvSeenPosKnown, true, "При видимом убийстве posKnown у жертвы должен быть true");
  assert.equal(res.lastEvSeenTPosKnown, true, "При видимом убийстве posKnown у убийцы должен быть true");
  assert.equal(res.clearedSoundOnSeen, true, "Видимый knowKill должен очищать старый звук рядом с телом");
});

test("Блок 7.3 (AUD-004 + AUD-016): запрет самоподтверждения CT.hyps и удаление tSiteHist / RMEM.rush", () => {
  const res = evMirage(`(function(){
    function runHypTest(hVal){
      freshMatch(100);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      teamIntel.CT.siteObs = { A: tick - 500, B: tick - 10 };
      teamTac.CT.hyps = { fakePivotA: hVal, fakePivotB: hVal };
      rememberRound("T");
      return oppMemRate("CT", "fake_pattern");
    }
    var r0 = runHypTest(0);
    var r1 = runHypTest(0.99);
    var hasTSiteHist = typeof tSiteHist !== "undefined";
    var hasRush = RMEM && Object.prototype.hasOwnProperty.call(RMEM, "rush");
    return { r0, r1, hasTSiteHist, hasRush };
  })()`);
  assert.deepEqual(res.r0, res.r1, "AUD-004: мутация teamTac.CT.hyps не должна влиять на oppMemRate");
  assert.equal(res.hasTSiteHist, false, "AUD-016: глобал tSiteHist должен быть удалён");
  assert.equal(res.hasRush, false, "AUD-016: свойство RMEM.rush должно быть удалено");
});

test("Блок 7.3 (AUD-008 + треб. №9): инвариантность кэша, знаний И решений ботов при скрытых изменениях врага (Mirage & Ancient)", () => {
  for (const [name, ev] of [["mirage", evMirage], ["ancient", evAncient]]) {
    const res = ev(`(function(){
      freshMatch(100);
      for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
      // Отбираем T-команду и живого CT-бота вне прямой видимости и без недавней видимости всеми T
      var tAlive = bots.filter(function(b){ return b.team === "T" && b.alive; });
      var ctAlive = bots.filter(function(b){ return b.team === "CT" && b.alive; });
      // Находим CT-бота, которого не видят и который гарантированно далеко от всех T
      var foe = null;
      for(var ci = 0; ci < ctAlive.length; ci++){
        var cand = ctAlive[ci];
        var visAny = tAlive.some(function(tb){
          return (tb._visible && tb._visible.indexOf(cand) >= 0) ||
                 hasVision(tb.x, tb.y, cand.x, cand.y, (tb.z || 0) + 52, (cand.z || 0) + 52);
        });
        if(!visAny){ foe = cand; break; }
      }
      if(!foe){
        // Перемещаем CT в дальнюю точку CT Spawn без LOS с T
        foe = ctAlive[0];
        var ctSp = (typeof SPAWNS !== "undefined" && SPAWNS.CT && SPAWNS.CT[0]) ? SPAWNS.CT[0] : { x: foe.x, y: foe.y, z: foe.z };
        moveSetX(foe, ctSp.x); moveSetY(foe, ctSp.y); foe.baseX = ctSp.x; foe.baseY = ctSp.y; navSetZ(foe, ctSp.z || foe.z || 0);
      }
      // Убеждаемся, что foe и смещённая точка не видны ни одному T
      tAlive.forEach(function(tb){
        if(tb._visible) tb._visible = tb._visible.filter(function(v){ return v !== foe; });
        if(tb._seenAt) delete tb._seenAt[foe.id];
      });
      var snap = mkSnapshot();

      function captureDecisions(){
        lookPlan("T");
        var sig = beliefWorldSig("T");
        var zStates = BZ.ids.slice(0, 12).map(function(zid){
          var st = zoneState("T", zid);
          return { id: zid, primary: st.primary, flags: st.flags, bel: st.bel, th: st.th };
        });
        var hyps = threatIntentHypotheses("T");
        var zKnown = BZ.ids.slice(0, 12).map(function(zid){ return beliefZoneKnown("T", zid); });
        var siteA = KnowledgeQuery.site("T", "A");
        var siteB = KnowledgeQuery.site("T", "B");
        var botDecs = bots.filter(function(b){ return b.team === "T" && b.alive; }).map(function(b){
          var cands = (lookCands(b) || []).map(function(c){ return { j: c.j, sc: +c.sc.toFixed(6), a: +(c.a || 0).toFixed(5) }; });
          var arb = lookArbiter(b);
          return {
            id: b.id,
            lookReason: b.lookReason || null,
            lookLvl: b._lookLvl || 0,
            arbKind: arb ? arb.kind : null,
            arbPt: arb && arb.pt ? [Math.round(arb.pt.x), Math.round(arb.pt.y)] : null,
            cands: cands
          };
        });
        return { sig, zStates, hyps, zKnown, siteA, siteB, botDecs };
      }

      var base = captureDecisions();

      mkRestore(snap);
      var foe2 = teamBot(foe.id);
      var nx = foe2.x + 24, ny = foe2.y + 18;
      var nw = walk({ x: nx, y: ny, z: foe2.z });
      if(nw){ nx = nw.x; ny = nw.y; }
      var visAfterMove = bots.some(function(tb){
        return tb.team === "T" && tb.alive && hasVision(tb.x, tb.y, nx, ny, (tb.z || 0) + 52, (foe2.z || 0) + 52);
      });
      if(!visAfterMove){
        moveSetX(foe2, nx); moveSetY(foe2, ny); foe2.baseX = nx; foe2.baseY = ny;
      }
      foe2.blindUntil = tick + 120;
      // Сбрасываем функциональные кэши, чтобы исключить эффект "удачного попадания в кэш"
      if(zoneState._c) zoneState._c.sig = "";
      if(threatIntentHypotheses._c) threatIntentHypotheses._c.sig = "";

      var mut = captureDecisions();
      return { base, mut, foeId: foe.id, visAfterMove };
    })()`);
    assert.deepEqual(res.mut.sig, res.base.sig, `${name}: beliefWorldSig не должен меняться от скрытого врага`);
    assert.deepEqual(res.mut.zStates, res.base.zStates, `${name}: zoneState не должен меняться от скрытого врага`);
    assert.deepEqual(res.mut.hyps, res.base.hyps, `${name}: threatIntentHypotheses не должен меняться`);
    assert.deepEqual(res.mut.zKnown, res.base.zKnown, `${name}: beliefZoneKnown не должен меняться`);
    assert.deepEqual(res.mut.siteA, res.base.siteA, `${name}: KnowledgeQuery.site(A) не должен меняться`);
    assert.deepEqual(res.mut.siteB, res.base.siteB, `${name}: KnowledgeQuery.site(B) не должен меняться`);
    assert.deepEqual(res.mut.botDecs, res.base.botDecs, `${name}: решения lookCands/lookArbiter не должны меняться`);
  }
});

test("Блок 7.3 (AUD-007): 3D-изоляция по высоте z на перекрывающихся этажах", () => {
  const res = evMirage(`(function(){
    freshMatch(100);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();
    // Находим пару перекрывающихся в 2D зон на Mirage с разными этажами (z)
    var pair = null;
    var zs = ZONEMAP && ZONEMAP.zones ? ZONEMAP.zones : [];
    for(var i = 0; i < zs.length && !pair; i++){
      for(var j = i + 1; j < zs.length && !pair; j++){
        var a = zs[i], b = zs[j];
        var za = ZONE_Z[a.id] != null ? ZONE_Z[a.id] : 0;
        var zb = ZONE_Z[b.id] != null ? ZONE_Z[b.id] : 0;
        if(Math.abs(za - zb) < 70) continue;
        // Перебираем точки сеткой внутри пересечения bbox
        var ax0 = Math.min.apply(null, a.points.map(function(p){ return p.x; }));
        var ax1 = Math.max.apply(null, a.points.map(function(p){ return p.x; }));
        var ay0 = Math.min.apply(null, a.points.map(function(p){ return p.y; }));
        var ay1 = Math.max.apply(null, a.points.map(function(p){ return p.y; }));
        for(var px = ax0; px <= ax1 && !pair; px += 16){
          for(var py = ay0; py <= ay1 && !pair; py += 16){
            if(pointInPoly(px, py, a.points) && pointInPoly(px, py, b.points)){
              var loZ = za < zb ? za : zb, hiZ = za < zb ? zb : za;
              var loId = za < zb ? a.id : b.id, hiId = za < zb ? b.id : a.id;
              if(zoneIdAt3(px, py, loZ) === loId && zoneIdAt3(px, py, hiZ) === hiId){
                pair = { x: px, y: py, loZ: loZ, hiZ: hiZ, loId: loId, hiId: hiId };
              }
            }
          }
        }
      }
    }
    var t0 = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var ct0 = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    var x = pair ? pair.x : 1000, y = pair ? pair.y : 1000;
    var zLo = pair ? pair.loZ : -180, zHi = pair ? pair.hiZ : -20;

    reachReset();
    delete beliefLast.CT[t0.id];
    lkpSet("CT", t0.id, x, y, "spotted", zLo);
    // Строим карту вероятности и гипотезы у teamAgent("CT"): на нижнем этаже (pair.loId) и на верхнем (pair.hiId)
    var loHypWBefore = 0.6, hiHypWBefore = 0.4;
    if(pair && BZ.idx[pair.loId] !== undefined){
      var P = new Float32Array(BZ.ids.length);
      P[BZ.idx[pair.loId]] = 1;
      belief.CT[t0.id] = P;
      var taCT = teamAgent("CT");
      if(taCT && taCT.know && taCT.know.enemies){
        taCT.know.key = matchNum + ":" + roundNum;
        taCT.know.enemies[t0.id] = {
          visible: false,
          last: { x: x, y: y, z: zLo, tick: tick, src: "spotted" },
          hyps: [
            { type: "held", zone: pair.loId, x: x, y: y, z: zLo, weight: loHypWBefore },
            { type: "held", zone: pair.hiId, x: x, y: y, z: zHi, weight: hiHypWBefore },
            { type: "moved_unknown", weight: 0 }
          ]
        };
      }
    }
    // Очистка на верхнем ярусе (5-й аргумент zHi) НЕ должна ослаблять/стирать нижний ярус
    if(pair){
      knowClearZone("CT", x, y, null, zHi);
      var lkpKeptAfterUpperClear = !!(beliefLast.CT[t0.id] && Math.abs(beliefLast.CT[t0.id].z - zLo) < 1);
      var taB = teamAgent("CT").know.enemies[t0.id];
      var hypLo = taB.hyps.find(function(h){ return h.zone === pair.loId; });
      var hypHi = taB.hyps.find(function(h){ return h.zone === pair.hiId; });
      var loNotCleared = !!(hypLo && hypLo.weight >= loHypWBefore);
      var hiCleared = !!(hypHi && hypHi.weight < hiHypWBefore);
    } else {
      var lkpKeptAfterUpperClear = true, loNotCleared = true, hiCleared = true;
    }
    var mSame = beliefMassNear("CT", t0.id, x, y, 80, zLo);
    var mOtherFloor = beliefMassNear("CT", t0.id, x, y, 80, zHi);
    return { pair: pair, lkpKeptAfterUpperClear: lkpKeptAfterUpperClear, loNotCleared: loNotCleared, hiCleared: hiCleared, mSame: mSame, mOtherFloor: mOtherFloor };
  })()`);
  assert.ok(res.pair, "На Mirage должна существовать хотя бы одна перекрывающаяся пара 2-этажных зон");
  assert.equal(res.lkpKeptAfterUpperClear, true, "Очистка верхнего этажа не должна затирать знание на нижнем этаже");
  assert.equal(res.loNotCleared, true, "Очистка верхнего этажа не должна помечать CLEARZ на нижнем этаже");
  assert.equal(res.hiCleared, true, "Очистка верхнего этажа должна помечать CLEARZ верхнего этажа");
  assert.ok(res.mSame > 0, "beliefMassNear на том же этаже должен быть > 0");
  assert.equal(res.mOtherFloor, 0, "beliefMassNear на другом этаже (|dz|>=70) должен быть 0");
});

test("Блок 7.3 (AUD-011/012/013): фасад KnowledgeQuery, мягкий prior в knowSetupRead и z в звуковом канале", () => {
  const res = evMirage(`(function(){
    freshMatch(100);
    for(var i = 0; i < 1200 && roundState === "freeze"; i++) stepTick();

    // 1. AUD-011: siteAssess / KnowledgeQuery.site не должен возвращать "empty", если zoneState видит врага в зоне сайта
    var zSiteA = typeof zoneIdAt3 === "function" ? zoneIdAt3(SITES.A.x, SITES.A.y, SITES.A.z) : knowZoneAt(SITES.A.x, SITES.A.y, SITES.A.z);
    var ct0 = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0];
    moveSetX(ct0, SITES.A.x); moveSetY(ct0, SITES.A.y); navSetZ(ct0, SITES.A.z || 0);
    // Сбрасываем CLEARZ на сайте, ставим свежее наблюдение CT0 на A
    if(CLEARZ && CLEARZ.T) delete CLEARZ.T[zSiteA];
    lkpSet("T", ct0.id, SITES.A.x, SITES.A.y, "spotted", SITES.A.z);
    var siteA = KnowledgeQuery.site("T", "A");
    var zStA = KnowledgeQuery.zone("T", zSiteA);
    var thT = KnowledgeQuery.threats("T");
    var lkT = KnowledgeQuery.lastKnown("T");
    var ksT = KnowledgeQuery.kills("T");

    // 2. AUD-012: мягкий prior knownRole не даёт нулевых весов и sig меняется при смене региона с тем же n=2
    var ctAll = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var ct1 = ctAll[1] || ctAll[0];
    var zB = SITES.B;
    lkpSet("T", ct0.id, SITES.A.x, SITES.A.y, "spotted", SITES.A.z);
    lkpSet("T", ct1.id, SITES.A.x, SITES.A.y, "spotted", SITES.A.z);
    var srA = knowSetupRead("T");
    lkpSet("T", ct0.id, zB.x, zB.y, "spotted", zB.z);
    lkpSet("T", ct1.id, zB.x, zB.y, "spotted", zB.z);
    var srB = knowSetupRead("T");

    // 3. AUD-013: teamHeardToIntel записывает z в beliefLast и beliefTick его сохраняет
    var zName = knowZoneAt(SITES.B.x, SITES.B.y, SITES.B.z);
    var t0 = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    delete beliefLast.CT[t0.id];
    teamHeardToIntel("CT", { kind: "hear", zone: zName, sound: "steps", count: 1, by: ct0.id });
    var lkpEntriesBefore = Object.values(beliefLast.CT);
    var anySoundWithZ = teamIntel.CT.sig.some(function(s){ return s.type === "sound" && typeof s.z === "number"; });
    beliefTick();
    var anySoundLostZ = teamIntel.CT.sig.some(function(s){ return s.type === "sound" && typeof s.z !== "number" && s.tick >= tick - 2; });

    return {
      siteLevel: siteA.level,
      siteEnemyFlag: zStA.flags.enemy,
      hasThreatsArr: Array.isArray(thT),
      hasLkObj: typeof lkT === "object" && lkT !== null,
      hasKillsArr: Array.isArray(ksT),
      srN_A: srA.n, srN_B: srB.n,
      srSigChanged: srA.sig !== srB.sig,
      anySoundWithZ: anySoundWithZ,
      anySoundLostZ: anySoundLostZ
    };
  })()`);
  assert.equal(res.siteEnemyFlag, true, "zoneState на сайте должен фиксировать врага");
  assert.notEqual(res.siteLevel, "empty", "AUD-011: KnowledgeQuery.site не должен возвращать empty при flags.enemy=true");
  assert.equal(res.hasThreatsArr, true);
  assert.equal(res.hasLkObj, true);
  assert.equal(res.hasKillsArr, true);
  assert.equal(res.srN_A, res.srN_B, "Число увиденных врагов одинаково");
  assert.equal(res.srSigChanged, true, "AUD-012: при смене региона врага без роста n sig должен обновиться");
  assert.equal(res.anySoundWithZ, true, "AUD-013: teamHeardToIntel должен сохранять числовой z");
  assert.equal(res.anySoundLostZ, false, "AUD-013: beliefTick не должен затирать z в звуковых сигналах");
});
