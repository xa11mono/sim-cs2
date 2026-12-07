// Ancient: ctSeatRoles dead (setup.roles), siteHeat leak, hit-slow, boosts absent. 6 раундов.
(function () {
  var SEED = 64903, ROUNDS = 6, cur = null, out = { seed: SEED, setups: [], rounds: [], heat: 0, hitSlow: 0 };
  out.proKeys = { awpBy: !!MAP.pro.awpBy, jumps: !!MAP.pro.jumps, boosts: !!MAP.pro.boosts };
  out.zonesKeys = Object.keys(MAP.zones);
  out.centersReady = typeof ZONE_DANGER !== 'undefined' ? Object.keys(ZONE_DANGER).length : -1;
  function newRound() { return { round: roundNum, start: tick, heat0: { A: siteHeat.A, B: siteHeat.B }, trades: 0, leak: 0, intelCT: 0 }; }
  var _knowIntel = knowIntel;
  knowIntel = function (o, I) { try { if (cur && o && o.team === 'CT' && I) cur.intelCT++; } catch (e) {} return _knowIntel(o, I); }
  ;
  var _setPost = setPost;
  setPost = function (b, pt, aim, must, tag) {
    try {
      if (cur && b && b.alive && tag === 'tradeR' && pt) {
        cur.trades++;
        var foes = bots.filter(function (e) { return e.alive && e.team !== b.team; });
        var BL = kvLast(b.team);
        var anyFresh = foes.some(function (e) { var q = BL[e.id]; return q && tick - q.tick <= 4 * TICK_HZ; });
        var dMin = Math.min.apply(null, foes.map(function (e) { return DM.hypot(pt.x - e.x, pt.y - e.y); }));
        if (!anyFresh && dMin < 220) cur.leak++;
      }
      if (b && b.alive && tag && String(tag).indexOf('boost') >= 0) out.boostPost = tick;
    } catch (e) {}
    return _setPost(b, pt, aim, must, tag);
  };
  freshMatch(SEED);
  var stop = tick + (BAL.freeze + ROUND_TIME_SEC + 15) * (ROUNDS + 1) * TICK_HZ;
  cur = newRound();
  while (roundNum <= ROUNDS && tick < stop) {
    coreCmd({ cmd: 'adv', ms: 3000 });
    var S = teamTac.CT && teamTac.CT.setup;
    if (S && !out.setups.some(function (x) { return x.id === S.id; })) out.setups.push({ id: S.id, hasRoles: !!S.roles, roleN: S.roles ? Object.keys(S.roles).length : 0 });
    bots.forEach(function (b) { if (b.alive && tick < (b._tagUntil || 0)) out.hitSlow++; });
    if (roundNum !== cur.round) { cur.heat = { A: siteHeat.A - cur.heat0.A, B: siteHeat.B - cur.heat0.B }; cur.tSite = teamTac.T && teamTac.T.site; out.rounds.push(cur); cur = newRound(); }
  }
  console.log(JSON.stringify(out));
})();
