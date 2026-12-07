// Пробег v2: airtight siteHeat-проба (свежесть kvLast CT по раунду) + death-невидимка → tradeR-утечка.
(function () {
  var SEED = 64907, ROUNDS = 8;
  var rounds = [], cur = null, leakDeaths = [], tradeLeak = [], hitSlow = [];
  function newRound() { return { round: roundNum, startTick: tick, lastSeenCT: {}, lastSeenT: {}, heat0: { A: siteHeat.A, B: siteHeat.B }, trades: [] }; }
  var _setPost = setPost;
  setPost = function (b, pt, aim, must, tag) {
    try {
      if (b && b.alive && tag === 'tradeR' && pt && cur) {
        var foes = bots.filter(function (e) { return e.alive && e.team !== b.team; });
        var BL = kvLast(b.team);
        var freshAll = foes.some(function (e) { var q = BL[e.id]; return q && tick - q.tick <= 8 * TICK_HZ; });
        var dMin = Math.min.apply(null, foes.map(function (e) { return DM.hypot(pt.x - e.x, pt.y - e.y); }));
        var li = b.lastIntel; var dLi = li ? Math.min.apply(null, foes.map(function (e) { return DM.hypot(li.x - e.x, li.y - e.y); })) : -1;
        var rec = { tick: tick, bot: b.id, anyFresh: freshAll, dPost: Math.round(dMin), dIntel: Math.round(dLi), src: li && li.src };
        cur.trades.push(rec);
        if (!freshAll && dPost < 220 && dLi < 175) { rec.leak = 1; tradeLeak.push(rec); }
      }
    } catch (e) {}
    return _setPost(b, pt, aim, must, tag);
  };
  var _feedKill = feedKill;
  feedKill = function (killer, victim, head, distM) {
    try {
      if (killer && victim && victim.alive === false && cur) {
        var team = victim.team;
        var seenByTeam = bots.some(function (o) { return o.team === team && o.alive && o._visible && o._visible.indexOf && o._visible.indexOf(killer) >= 0; });
        if (!seenByTeam) leakDeaths.push({ tick: tick, victim: victim.id, killer: killer.id, kx: Math.round(killer.x), ky: Math.round(killer.y), kdSite: zoneAt(killer.x, killer.y) });
      }
    } catch (e) {}
    return _feedKill(killer, victim, head, distM);
  };
  freshMatch(SEED); cur = newRound();
  var stop = tick + (BAL.freeze + ROUND_TIME_SEC + 15) * (ROUNDS + 1) * TICK_HZ;
  while (roundNum <= ROUNDS && tick < stop) {
    coreCmd({ cmd: 'adv', ms: 2000 });
    ['CT', 'T'].forEach(function (t) { var BL = kvLast(t); for (var eid in BL) { var m = rounds.concat([cur]); } });
    if (roundNum !== cur.round) {
      var BLC = kvLast('CT'), BLT = kvLast('T');
      cur.heat = { A: siteHeat.A - cur.heat0.A, B: siteHeat.B - cur.heat0.B };
      cur.maxAgeCT = Math.max.apply(null, Object.keys(BLC).map(function (k) { return tick - BLC[k].tick; }));
      cur.tSite = teamTac.T && teamTac.T.site; cur.phase = teamTac.T && teamTac.T.phase;
      rounds.push(cur); cur = newRound();
    }
    if (!hitSlow.length) bots.forEach(function (b) { if (b.alive && tick < (b._tagUntil || 0) && b.curSpeed <= SPEED * 0.4 + 1) hitSlow.push({ tick: tick, bot: b.id, sp: Math.round(b.curSpeed) }); });
  }
  var BLC2 = kvLast('CT');
  cur.heat = { A: siteHeat.A - cur.heat0.A, B: siteHeat.B - cur.heat0.B }; cur.maxAgeCT = Math.max.apply(null, Object.keys(BLC2).map(function (k) { return tick - BLC2[k].tick; })); cur.tSite = teamTac.T && teamTac.T.site;
  rounds.push(cur);
  console.log(JSON.stringify({
    seed: SEED,
    rounds: rounds.map(function (r) { return { round: r.round, heat: r.heat, tSite: r.tSite, trades: r.trades, leakInRound: r.trades.filter(function (x) { return x.leak; }).length }; }),
    leakDeathsCount: leakDeaths.length, leakDeathsSample: leakDeaths.slice(0, 6),
    tradeLeak: tradeLeak.slice(0, 8), hitSlow: hitSlow.slice(0, 4)
  }));
})();
