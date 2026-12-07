// Аудит-пробег: siteHeat (E), trade-утечки позиции убийцы (E), замедление при попадании (C).
// Только чтение/обёртки; движок не меняем. Запуск: node tools/node/core_run.js .tmp/audit/core-mirage.js @rebuild/mechanics-audit/_probe1.js
(function () {
  var SEED = 64901, ROUNDS = 12;
  var heatRound = [], ctIntel = {}, tradeEv = [], hitSlow = [], curRound = 0, prevHeat = null;
  // обёртки
  var _knowIntel = knowIntel;
  knowIntel = function (o, I) {
    try {
      if (o && o.alive && o.team === 'CT' && I) {
        var z = zoneAt(I.x, I.y);
        (ctIntel[curRound] = ctIntel[curRound] || {})[z] = (ctIntel[curRound] && ctIntel[curRound][z] || 0) + 1;
      }
    } catch (e) {}
    return _knowIntel(o, I);
  };
  var _setPost = setPost;
  setPost = function (b, pt, aim, must, tag) {
    try {
      if (b && b.alive && tag === 'tradeR' && pt) {
        // все живые враги; fresh-знание о каждом
        var li = b.lastIntel || null;
        var near = bots.filter(function (e) { return e.alive && e.team !== b.team; }).map(function (e) {
          var BL = kvLast(b.team), q = BL[e.id];
          return { id: e.id, dIntel: li ? Math.round(DM.hypot(li.x - e.x, li.y - e.y)) : -1, fresh: q && (tick - q.tick <= 4 * TICK_HZ) ? 1 : 0, dPost: Math.round(DM.hypot(pt.x - e.x, pt.y - e.y)) };
        });
        var anyFresh = near.some(function (r) { return r.fresh; });
        var onTruth = near.some(function (r) { return r.dIntel >= 0 && r.dIntel < 170 && r.dPost < 200; });
        tradeEv.push({ tick: tick, bot: b.id, anyFreshOfNear: anyFresh, targetMatchesTruth: onTruth, detail: near, liSrc: li && li.src, liKind: li && li.kind, heat: JSON.parse(JSON.stringify(siteHeat)) });
      }
    } catch (e) {}
    return _setPost(b, pt, aim, must, tag);
  };
  freshMatch(SEED);
  curRound = roundNum;
  prevHeat = { A: siteHeat.A, B: siteHeat.B };
  var stopTick = tick + (BAL.freeze + ROUND_TIME_SEC + 20) * (ROUNDS + 1) * TICK_HZ;
  while (roundNum <= ROUNDS && tick < stopTick) {
    coreCmd({ cmd: 'adv', ms: 1000 });
    if (roundNum !== curRound) {
      heatRound.push({ round: curRound, heatA: siteHeat.A - prevHeat.A, heatB: siteHeat.B - prevHeat.B, tSite: teamTac.T && teamTac.T.site, ctIntel: ctIntel[curRound] || {} });
      curRound = roundNum; prevHeat = { A: siteHeat.A, B: siteHeat.B };
    }
    if (!hitSlow.length) bots.forEach(function (b) {
      if (b.alive && tick < (b._tagUntil || 0) && b.curSpeed <= SPEED * 0.4 + 1) hitSlow.push({ tick: tick, bot: b.id, sp: Math.round(b.curSpeed), cap: Math.round(SPEED * 0.4) });
    });
  }
  heatRound.push({ round: curRound, heatA: siteHeat.A - prevHeat.A, heatB: siteHeat.B - prevHeat.B, tSite: teamTac.T && teamTac.T.site, ctIntel: ctIntel[curRound] || {} });
  console.log(JSON.stringify({
    seed: SEED, rounds: roundNum - 1,
    heatByRound: heatRound,
    tradeSamples: tradeEv.slice(0, 12), tradeCount: tradeEv.length,
    leakRounds: heatRound.filter(function (h) { return (h.heatA + h.heatB) > 0 && Object.keys(h.ctIntel).length === 0; }).length,
    hitSlowFirst: hitSlow[0] || null
  }));
})();
