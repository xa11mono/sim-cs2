// Пробег: роль-развилка roamer (slot b.role vs ctRoleNow), posts, anchor:fall, roam-активность, knownRole
(function () {
  var SEED = 64911, ROUNDS = 8, cur = null, out = { seed: SEED, rounds: [], kr: null, geoAnchor: null, builtin: null };
  try { out.kr = ['CT0', 'CT1', 'CT2', 'CT3', 'CT4'].map(function (id) { var b = teamBot(id); return b.id + ':' + (b.tRole || '-') + '|known:' + (knownRole(b) || '-'); }); } catch (e) { out.kr = 'err ' + e.message; }
  try { out.geoAnchor = { A: [Math.round(GEO.A.anchor.x), Math.round(GEO.A.anchor.y)], B: [Math.round(GEO.B.anchor.x), Math.round(GEO.B.anchor.y)] }; } catch (e) {}
  try { out.builtin = builtinLineups().length; } catch (e) { out.builtin = 'нет в core'; }
  var _movePath = movePath;
  movePath = function (b, wp, why, x) { try { if (cur && b && why === 'roam' && b.team === 'CT') cur.roamTicks.push(b.id + '@' + tick); } catch (e) {} return _movePath(b, wp, why, x); };
  var _setPost = setPost;
  setPost = function (b, pt, aim, must, tag) { try { if (cur && b && b.team === 'CT' && pt && tag) cur.posts[b.id + ':' + tag] = (cur.posts[b.id + ':' + tag] || 0) + 1; } catch (e) {} return _setPost(b, pt, aim, must, tag); };
  function snap() {
    var r = { round: cur.round, roamRole: [], slotPatrol: [], postsTop: cur.posts, roamMoves: cur.roamTicks.length };
    bots.forEach(function (b) {
      if (b.team !== 'CT') return;
      var cr = null; try { cr = ctRoleNow(b); } catch (e) { cr = 'err'; }
      r.roamRole.push(b.id + ':' + (b.tRole || '-') + '/' + (b.role || '-') + '/' + cr);
      if (b.role === 'roamer' && b.tRole !== 'roamer' && cr !== 'roamer' && b.state === 'patrol' && !b.post) r.slotPatrol.push(b.id + '@' + tick);
    });
    return r;
  }
  freshMatch(SEED); cur = { round: roundNum, posts: {}, roamTicks: [] };
  var stop = tick + (BAL.freeze + ROUND_TIME_SEC + 15) * (ROUNDS + 1) * TICK_HZ;
  while (roundNum <= ROUNDS && tick < stop) {
    coreCmd({ cmd: 'adv', ms: 4000 });
    if (roundNum !== cur.round) { out.rounds.push(snap()); cur = { round: roundNum, posts: {}, roamTicks: [] }; }
  }
  out.rounds.push(snap());
  console.log(JSON.stringify(out));
})();
