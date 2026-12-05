// Сценарии этапа 4: node src/q.js <сборка.html> "$(cat tools/measure/audit/scenarios4.js)" → JSON {сценарий: {ok, valid, ...}}
// Засчитывается, только если нужное событие действительно случилось (valid).
(function(){
  // (Р0.7, 24.11, находка У-5) высота и участок навмеша под точкой — как песочница sbPlace (677:35–37): без них проверки видимости (3D с v388) и пола идут с чужого этажа
  function onFloor(o){ var a = navFloorNear(o.x, o.y, 40, null) || navAt(o.x, o.y, o.z || 0); if(a){ o.z = navFloorZ(a, o.x, o.y); o._area = a.id; } }
  var R = {};
  function bot(id){ return bots.filter(function(b){ return b.id === id; })[0]; }
  function live(m){ freshMatch(m || 3); for(var i = 0; i < 5000 && roundState !== "live"; i++) stepTick(); for(var j = 0; j < 64; j++) stepTick(); }
  function park(keep){ bots.forEach(function(o){ if(keep.indexOf(o) >= 0) return; o.x = o.baseX = (o.team === "CT" ? CT_SPAWN.x : T_SPAWN.x); o.y = o.baseY = (o.team === "CT" ? CT_SPAWN.y : T_SPAWN.y); onFloor(o); }); }
  function put(o, p){ o.x = o.baseX = p.x; o.y = o.baseY = p.y; o.px = p.x; o.py = p.y; o.curSpeed = 0; onFloor(o); }
  function openSpot(minR){   // точка, от которой влево и вправо на minR px нет стен (бросок по прямой не отскочит)
    for(var k = 0; k < 6000; k++){
      var z = NAVAREAS[Math.floor(hashRand(k*7+3)*NAVAREAS.length)], c = zoneCentroid(z), ok = !insideSolidWall(c.x, c.y) && bzOf(c.x, c.y) >= 0;
      for(var a = 0; a < 2 && ok; a++){ var q = {x: c.x + (a ? -minR : minR), y: c.y}; if(insideSolidWall(q.x, q.y) || crossesWall(c.x, c.y, q.x, q.y)) ok = false; }
      if(ok) return c;
    }
    throw new Error("нет открытого места");
  }

  // P1 (молотов) (а): бросающий не кидает молотов себе под ноги. Прямой бросок в точку в 79 px (как опорник CT «задержать
  // выход», матч 41, тик 6073): огонь вспыхивает на ~27 px ближе цели, т. е. в ~52 px — внутри радиуса 72. Должен не бросить.
  // Контроль: тот же бросок в 220 px — бросает, и огонь не под ним.
  try {
    live(3); var th = bot("CT0"), p = openSpot(260); park([th]); put(th, p); th.nades.molly = 2;
    var r1 = throwNade(th, "molly", p.x + 79, p.y, false, "тест: под ноги");
    var fire1 = null; for(var i = 0; i < 120 && !fire1; i++){ stepTick(); put(th, p); fire1 = fires.filter(function(f){ return f.thrower === th; })[0] || null; }
    var r2 = throwNade(th, "molly", p.x - 220, p.y, false, "тест: далеко");
    var fire2 = null; for(var j = 0; j < 160 && !fire2; j++){ stepTick(); put(th, p); fire2 = fires.filter(function(f){ return f.thrower === th && f !== fire1; })[0] || null; }
    var d1 = fire1 ? Math.round(Math.hypot(fire1.x-p.x, fire1.y-p.y)) : null, d2 = fire2 ? Math.round(Math.hypot(fire2.x-p.x, fire2.y-p.y)) : null;
    R.molly_thrower_not_at_feet = {ok: r1 === false && !fire1 && r2 !== false && !!fire2 && d2 >= NADE.molly.radius, valid: r2 !== false && !!fire2,
      nearThrow: r1 !== false, nearFireDist: d1, farFireDist: d2, radius: NADE.molly.radius};
  } catch(e){ R.molly_thrower_not_at_feet = {ok: false, err: String(e).slice(0, 200)}; }

  // (б): союзник вне радиуса цели и в радиусе фактической посадки. Сначала измеряем посадку броском с тем же входом.
  try {
    live(3); var th2 = bot("CT1"), p2 = openSpot(300); park([th2]); put(th2, p2); th2.nades.molly = 1;
    var tgt = {x: p2.x + 200, y: p2.y};
    var probe = throwNade(th2, "molly", tgt.x, tgt.y, false, "тест: контроль без союзника");
    var actual = nadesInAir.find(function(n){ return n.thrower === th2 && n.aimX === tgt.x && n.aimY === tgt.y; });
    if(!probe || !actual) throw new Error("нет контрольного броска: " + NADE_FAIL);
    var land = {x: actual.tx, y: actual.ty}, err = Math.hypot(land.x-tgt.x, land.y-tgt.y), rr = fireRangePx("molly");
    if(err <= .01) throw new Error("посадка совпадает с целью");
    var d = rr - Math.min(err/2, rr/2);
    var pos = {x: land.x + (land.x-tgt.x)*d/err, y: land.y + (land.y-tgt.y)*d/err};
    live(3); th2 = bot("CT1"); var mt = bot("CT2"); park([th2, mt]); put(th2, p2); put(mt, pos); th2.nades.molly = 1;
    var dT = Math.hypot(mt.x-tgt.x, mt.y-tgt.y), dL = Math.hypot(mt.x-land.x, mt.y-land.y);
    var r3 = throwNade(th2, "molly", tgt.x, tgt.y, false, "тест: тиммейт у точки падения");
    var blocked = r3 === false && NADE_FC === "ownZone" && th2.nades.molly === 1;
    var hit = 0; for(var k = 0; k < 200; k++){ stepTick(); put(th2, p2); put(mt, pos); if(inFire(mt.x, mt.y, mt.z)) hit++; }
    var valid = dT > rr && dL < rr;
    R.molly_mate_at_real_landing = {ok: valid && blocked && hit === 0, valid: valid, thrown: r3 !== false, mateTicksInFire: hit, mateToTarget: dT, mateToLanding: dL};
  } catch(e){ R.molly_mate_at_real_landing = {ok: false, err: String(e).slice(0, 200)}; }

  // P1 (взгляд): запомненный угол cornerLook оказался точкой под ногами (бот потом встал туда, куда «смотрел» по пути:
  // repos:assist, матч 3, раунд 6, T1 — угол = место поста, повороты 78–152° при сдвиге на 6 px). Такой угол не должен
  // браться из памяти: как и новый, он должен быть дальше 30 px. Проверка на всех держащих пост, чья точка взгляда не видна
  try {
    var nH = 0, stale = 0, ex = [];
    [3, 7].forEach(function(mn){
      freshMatch(mn); var seen = {};
      for(var i = 0; i < 300000 && matchNum === mn && Object.keys(seen).length < 6; i++){
        stepTick();
        if(roundState !== "live" || tick - roundStartTick !== 25*TICK_HZ || seen[roundNum]) continue;
        seen[roundNum] = true;
        bots.forEach(function(b){
          if(!b.alive || !b.atPost || !b.post || !b.post.look || hasLOS(b.x, b.y, b.post.look.x, b.post.look.y)) return;
          var L = b.post.look, cpk = b._cornerPK, cpt = b._cornerPt;
          b._cornerPK = Math.round(L.x/80) + "," + Math.round(L.y/80); b._cornerPt = {x: b.x + 4, y: b.y};   // «угол» под ногами
          var q = cornerLook(b, L); nH++;
          if(q && Math.hypot(q.x-b.x, q.y-b.y) <= 30){ stale++; if(ex.length < 5) ex.push(mn + ":" + roundNum + " " + b.id + " " + b.post.tag); }
          b._cornerPK = cpk; b._cornerPt = cpt;
        });
      }
    });
    R.cornerlook_stale_point_at_feet = {ok: nH > 0 && stale === 0, valid: nH > 0, holders: nH, keptPointAtFeet: stale, examples: ex};
  } catch(e){ R.cornerlook_stale_point_at_feet = {ok: false, err: String(e).slice(0, 200)}; }

  // (6) память о враге стареет (v269): враг пропал из вида стоя / шагом / бегом; через Δt = 2/5/10/20/40 с шансы held против
  // остальных гипотез должны быть стартовые × P(Δt) (кривая про, KNOW_AGE), не ниже пола; видимый враг не стареет
  try {
    live(3); var ob = bots.filter(function(o){ return o.team === "CT" && o.alive; })[0], en = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
    if(typeof knowAge !== "function") throw new Error("нет knowAge (сборка до v269)");
    var rows = {}, worst = 0;
    [["стоял", 0], ["шёл", SPEED*0.25], ["бежал", SPEED]].forEach(function(st){
      var t00 = tick, K = ob.know;
      var last = {x: en.x, y: en.y, zone: knowZoneAt(en.x, en.y), tick: t00, stance: "stand", vx: st[1], vy: 0};
      var B = K.enemies[en.id] = {id: en.id, side: en.team, visible: false, last: last}; B.hyps = knowBuild(K, B.side, last);
      var odds = function(){ var h = B.hyps.filter(function(q){ return q.type === "held"; })[0]; return h.weight / Math.max(1e-9, 1 - h.weight); };
      var o0 = odds(), r = {}, T0 = tick;
      [2, 5, 10, 20, 40].forEach(function(dt){
        while(tick < T0 + dt*TICK_HZ){ tick += BELIEF_STEP - (tick % BELIEF_STEP || 0) || BELIEF_STEP; knowAge(ob); }
        var h = B.hyps.filter(function(q){ return q.type === "held"; })[0], exp = Math.max(o0*knowAgeP(dt), 0), got = odds();
        var floorHit = h.weight <= KNOW.heldFloor + 1e-6, err = floorHit ? 0 : Math.abs(got/exp - 1);
        worst = Math.max(worst, err); r[dt + " с"] = [+h.weight.toFixed(3), floorHit ? "пол" : +(err*100).toFixed(1) + " %"];
      });
      tick = T0; rows[st[0]] = r;
    });
    R.memory_held_ages = {ok: worst < 0.05, valid: true, worstOddsError: +(worst*100).toFixed(1) + " %", heldWeight: rows};
  } catch(e){ R.memory_held_ages = {ok: false, err: String(e).slice(0, 200)}; }

  // P2 (смена сайта): то же, что switch_residual_classified этапа 3, но направление B→A и случай «бомба лежит у старого
  // сайта» (бомбу роняют на полпути от носителя к старому сайту в момент смены). Классы: лёркер / бомба у старого сайта /
  // мид-нейтрально (<100 px разницы или тег mid) / место броска гранаты / граната до смены / граната после смены / НЕ объяснено
  function switchCases(matches, dir, bombOld, need){
    var rows = [], cnt = {}, bad = [], cases = 0, fetched = 0;
    var dS = function(p, s2){ return Math.hypot(p.x-SITES[s2].x, p.y-SITES[s2].y); };
    for(var mi = 0; mi < matches.length && cases < need; mi++){
      freshMatch(matches[mi]); var done = {};
      for(var i = 0; i < 400000 && matchNum === matches[mi] && cases < need; i++){
        stepTick(); var tt = teamTac.T;
        if(roundState !== "live" || done[roundNum] || tick - roundStartTick !== 6*TICK_HZ || !tt || !tt.tac || !tt.tac.groups || tt.phase !== "setup" || tt.defUntil) continue;
        done[roundNum] = true;
        var old = tt.site; if(dir && old !== dir[0]) continue;
        var nw = old === "A" ? "B" : "A", t0 = tick;
        if(bombOld){
          var c = bomb && bomb.state === "carried" ? bomb.carrier : null; if(!c) continue;
          var bp = null; for(var f = 0.6; f >= 0.2 && !bp; f -= 0.1){ var q = {x: c.x + (SITES[old].x-c.x)*f, y: c.y + (SITES[old].y-c.y)*f}; if(!insideSolidWall(q.x, q.y) && bzOf(q.x, q.y) >= 0) bp = q; }
          if(!bp) continue;
          bomb.state = "dropped"; bomb.carrier = null; bomb.x = bp.x; bomb.y = bp.y;
        }
        cases++; tSetSite(tt, nw);
        var handled = false;   // за 5 с бомбу подняли или за ней назначен кто-то (tt.fetchId; назначенный мог погибнуть по пути)
        for(var k = 0; k < 5*TICK_HZ && roundState === "live"; k++){ stepTick(); if(bombOld && bomb && (bomb.state === "carried" || tt.fetchId)) handled = true; }
        if(roundState !== "live") continue;
        if(handled) fetched++;
        bots.forEach(function(b){
          if(b.team !== "T" || !b.alive) return;
          var tg = [];
          if(b.post) tg.push(["пост", b.post]);
          if(b._route && b._route.pts.length) tg.push(["маршрут", b._route.pts[b._route.pts.length-1]]);
          if(b.nadeTask) tg.push(["граната", b.nadeTask]);
          tg.forEach(function(T2){
            var p = T2[1], dO = dS(p, old), dN = dS(p, nw); if(dO >= dN) return;
            var tag = b.post ? String(b.post.tag) : "";
            var cls = b.tRole === "lurker" ? "лёркер" :
                      (bomb && (bomb.carrier === b || /^fetch/.test(tag)) && dS(bomb, old) < dS(bomb, nw)) ? "бомба у старого сайта" :
                      (dN - dO < 100 || /mid/i.test(tag)) ? "мид / нейтрально" :
                      /^repos:assist/.test(tag) ? "бой рядом: помогает тиммейту (assistPeek)" :
                      (/^smokeWait/.test(tag) && b._smokeWait && b._smokeWait.want && dS(b._smokeWait.want[0], nw) < dS(b._smokeWait.want[0], old)) ? "по пути к новому сайту: ждёт у смока" :
                      (T2[0] === "пост" && /^lineup/.test(tag) && b.nadeTask) ? "место броска гранаты" :
                      T2[0] === "граната" ? ((b.nadeTask.start || 0) < t0 ? "граната до смены" : "граната после смены") : "НЕ объяснено";
            cnt[cls] = (cnt[cls] || 0) + 1;
            var row = matches[mi] + ":" + roundNum + " " + old + "→" + nw + " " + b.id + "(" + b.tRole + ") " + T2[0] + " " + tag.slice(0, 20) + (T2[0] === "граната" ? " " + b.nadeTask.type + ":" + String(b.nadeTask.why || "").slice(0, 24) : "") + " → " + cls;
            rows.push(row); if(cls === "НЕ объяснено" || cls === "граната до смены") bad.push(row);
          });
        });
      }
    }
    return {cases: cases, classes: cnt, unexplained: bad, rows: rows.slice(0, 30), bombHandled: fetched};
  }
  try {
    var S1 = switchCases([3, 7, 11, 13, 17, 19, 23], "B", false, 4);
    R.switch_B_to_A = {ok: S1.cases >= 1 && S1.unexplained.length === 0, valid: S1.cases >= 1, cases: S1.cases, classes: S1.classes, unexplained: S1.unexplained, rows: S1.rows};
  } catch(e){ R.switch_B_to_A = {ok: false, err: String(e).slice(0, 200)}; }
  try {
    var S2 = switchCases([3, 7, 11], null, true, 4);
    R.switch_bomb_at_old_site = {ok: S2.cases >= 1 && S2.unexplained.length === 0 && S2.bombHandled === S2.cases, valid: S2.cases >= 1, cases: S2.cases, bombHandled: S2.bombHandled, classes: S2.classes, unexplained: S2.unexplained, rows: S2.rows};
  } catch(e){ R.switch_bomb_at_old_site = {ok: false, err: String(e).slice(0, 200)}; }

  return JSON.stringify(R);
})()
