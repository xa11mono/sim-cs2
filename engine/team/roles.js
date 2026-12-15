// [хозяева: pRole, tFallbackTick] =====================================================================
// (v151) РОЛИ КАК У ПРО (12 матчей). У каждого бота — роль игрока:
//   энтри — первая дуэль в 39% раундов за T; второй (размен) — сразу за энтри;
//   саппорт — больше всех гранат (2.3 за раунд), часто IGL; лёркер — дальше всех
//   от команды; снайпер — AWP ~35% времени, гранат тоже много (2.4).
// За CT те же типы игроков встают так: лёркер — один выдвинут на B (Cave/Lamp,
// 42%), энтри — мид/вперёд за инфой, саппорт — опорник B, снайпер — гибко.
// Выдвинутый CT у про берёт инфу и ОТКАТЫВАЕТСЯ (ранних смертей CT у про 0.41
// за 20с против 0.68 у ботов) — это поведение ниже (infoFallbackTick).
// =====================================================================
var PRO_PROLE = {
  // внутренние роли T в симуляторе → роль игрока
  T:  {entry:"entry", support:"second", igl:"support", lurker:"lurker", awp:"awp"},
  CT: {anchorA:"second", mid:"awp", anchorB:"support", rotator:"support", roamer:"lurker"}
};
var PROLE_NADES = {T:{entry:1.6, second:1.6, support:2.3, lurker:1.8, awp:2.35}, CT:{second:1.9, awp:2.0, support:2.06, lurker:2.0, entry:2.08}};
var PROLE_LABEL = {entry:"энтри", second:"второй (размен)", support:"саппорт", lurker:"лёркер", awp:"снайпер"};
function pRole(b){ var M = PRO_PROLE[b.team]; return (M && M[b.tRole]) || b.tRole; }
// кто кидает лайнап: при прочих равных — тот, чья роль кидает больше гранат
function nadeRoleCost(b){
  var r = (PROLE_NADES[b.team]||{})[pRole(b)]; if(r == null) return 0;
  return (2.4 - r) * BAL.utilRoleK;
}
var FB = { enemies:2, window:3, deathR:900, back:320, rMax:220, gainED:150, lock:10 };
function tFallbackTick(){
  if(tick % 8 || roundState !== "live" || (bomb && bomb.state === "planted")) return;
  var tt = teamTac.T; if(!tt || tt.phase !== "setup") return;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime); if(secLeft < 35) return;
  var ED = enemySpawnDist("T");
  var tSpawnZ = (typeof T_SPAWN !== "undefined" && T_SPAWN) ? zoneIdAt(T_SPAWN.x, T_SPAWN.y) : null;
  bots.forEach(function(b){
    if(!b.alive || b.team !== "T" || b._sawEnemy || b.planting || b._fbRound === roundNum) return;
    if(bomb && bomb.state === "carried" && bomb.carrier === b && (tt.phase !== "setup" || (b.post && taskProp(b.post.tag, "planStage")))) return;
    if(!taskCanSet(b, "repos:fallback")) return;   // (v378) идёт по задаче не ниже отката — арбитр места
    if(b.post && taskProp(b.post.tag, "planStage")) return;   // на стадии / выходе по плану — не откатывается (решение плана, не важность)
    var zb = bzOf(b.x, b.y); if(zb < 0) return;
    if((tSpawnZ != null && zoneIdAt(b.x, b.y) === tSpawnZ) || (typeof T_SPAWN !== "undefined" && T_SPAWN && DM.hypot(b.x - T_SPAWN.x, b.y - T_SPAWN.y) < 260)) return;
    var L = kvLast("T"), ids = 0, cx = 0, cy = 0;
    for(var eid in L){ var lo = L[eid]; if(tick - lo.tick > FB.window*TICK_HZ) continue; var eb = bots.filter(function(o){ return o.id === eid; })[0]; if(!eb || !eb.alive) continue;
      if(DM.hypot(lo.x-b.x, lo.y-b.y) > 900) continue; ids++; cx += lo.x; cy += lo.y; }
    var mates = bots.filter(function(o){ return o !== b && o.alive && o.team === "T" && DM.hypot(o.x-b.x, o.y-b.y) <= 350; }).length;
    var died = intelDeathsNear("T", b.x, b.y, FB.deathR, FB.window*TICK_HZ) > 0;
    // повод: их больше, чем нас тут; погиб свой рядом без размена. (v518a, пак 09.11 п.6) «ранен» — не здесь: одна реакция на урон в любом
    // состоянии — hurtReactTick (contact); было три частных правила (тут только фаза setup до планта, у CT — только впереди сайтов, 250 — только на посту)
    var solo = b.tRole === "lurker" && mates === 0;
    var why = ((ids >= 2 && ids > mates + 1) || (solo && ids >= 1)) ? "их "+ids+" — отхожу" : (died && mates === 0) ? "минус рядом — отхожу" : null;
    if(!why) return;
    var th = ids ? {x:cx/ids, y:cy/ids} : (b.lastIntel ? {x:b.lastIntel.x, y:b.lastIntel.y} : null);
    var dx = th ? b.x-th.x : 0, dy = th ? b.y-th.y : 0, dl = DM.hypot(dx, dy);
    var center = dl > 1 ? walk({x:b.x+dx/dl*FB.back, y:b.y+dy/dl*FB.back}) : null;
    var cand = center ? pickSpots("tfb"+b.id, center, 4, {noCache:true, rMax:FB.rMax, minGap:40, hideFrom: th ? [th] : []}) : [];
    var notTSpawn = function(q){
      if(!q) return false;
      if(tSpawnZ != null && zoneIdAt(q.x, q.y) === tSpawnZ) return false;
      if(typeof T_SPAWN !== "undefined" && T_SPAWN && DM.hypot(q.x - T_SPAWN.x, q.y - T_SPAWN.y) <= 260) return false;
      return true;
    };
    var pathAvoidsTSpawn = function(q){
      if(!notTSpawn(q)) return false;
      if(tSpawnZ == null) return true;
      var laneB = typeof botLane === "function" ? botLane(b) : 0;
      var avoidC = typeof botAvoidClimbs === "function" ? botAvoidClimbs(b) : false;
      var pts = typeof buildWaypointPath === "function"
        ? buildWaypointPath(b.baseX, b.baseY, b.z, q.x, q.y, q.z != null ? q.z : null, b.team, laneB, false, avoidC)
        : (typeof pathPts === "function" ? pathPts(b.x, b.y, q.x, q.y, b.z) : null);
      if(!pts || !pts.length) return false;
      for(var pi = 0; pi < pts.length; pi++){
        var wx = pts[pi][0], wy = pts[pi][1];
        if(zoneIdAt(wx, wy) === tSpawnZ) return false;
        if(pi > 0){
          var px0 = pts[pi - 1][0], py0 = pts[pi - 1][1];
          var segLen = DM.hypot(wx - px0, wy - py0);
          var steps = Math.max(1, Math.ceil(segLen / 48));
          for(var si = 1; si < steps; si++){
            var fr = si / steps;
            if(zoneIdAt(px0 + (wx - px0) * fr, py0 + (wy - py0) * fr) === tSpawnZ) return false;
          }
        }
      }
      return true;
    };
    var sp = coverPick(cand.filter(function(q){ var zq = bzOf(q.x, q.y); return zq >= 0 && ED[zq] >= ED[zb] + FB.gainED && pathAvoidsTSpawn(q); }), coverZ(b), coverThreats(b, th ? [th] : []));   // (18.11) общий выбор укрытия (fight)
    if(!sp){
      var safeMates = bots.filter(function(o){ return o !== b && o.alive && o.team === b.team && o.tRole !== "lurker"; }).sort(function(a, c){ return DM.hypot(a.x - b.x, a.y - b.y) - DM.hypot(c.x - b.x, c.y - b.y); });
      for(var mi = 0; mi < safeMates.length; mi++){
        var nm = safeMates[mi], wNm = walk({x: nm.x, y: nm.y});
        if(!wNm || !pathAvoidsTSpawn(wNm)) continue;
        var nz = bzOf(wNm.x, wNm.y);
        if(nz >= 0 && ED[nz] >= ED[zb] && beliefCount("T", [nz]) < 0.5){ sp = wNm; break; }
      }
    }
    if(!sp) return;
    if(!intentProposeTask(b, sp, th || null, true, "repos:fallback", { renew: true, renewWhy: "fallback" }).ok) return;
    b._fbRound = roundNum;
    taskSetProbeLock(b, 0);
    taskKeep(b, tick + FB.lock*TICK_HZ, "fallback");
    voiceLog("T", "tfb"+b.id+roundNum, b.id, why+" ("+calloutName(sp.x, sp.y).replace(/^на /,"")+")");
  });
}
// (v165) ПЕРЕРАСПРЕДЕЛЕНИЕ САЙТА. Точка, куда смотрит защитник = луч взгляда с
// его поста до стены (≤500px). Двое смотрят в одну точку, или туда уже вышел
// тиммейт — второй берёт угол, который про с этого сайта держат, а сейчас не
// держит никто; не нашёл — встаёт глубже, под размен вышедшего вперёд.
var REBAL = {every:48, minHold:5, R:560, same:190, fwdR:230, freeR:260};
function rebalTarget(px, py, a){ var c = rayClipWalls(px, py, px + DM.cos(a)*500, py + DM.sin(a)*500); return {x:c.x, y:c.y}; }
function rebalLookOf(o){
  var px = o.post.x, py = o.post.y, a;
  if(o.lookTarget) return o.lookTarget;
  if(o.post.look) a = DM.atan2(o.post.look.y-py, o.post.look.x-px);
  else a = o.facing || 0;
  return rebalTarget(px, py, a);
}
function rebalSpot(b, k, taken, avoidPts, opt){
  var L = PRO_SPOTS["CT|pre"] || [], best = null, bs = -1e9;
  var targets=opt?.see ? [opt.see] : threatEntrances(b.team,SITES[k],REBAL.R).map(function(e){ return e.pt; });
  var covered=taken.concat(avoidPts);
  for(var i=0;i<L.length;i++){ var s = L[i];
    if(DM.hypot(s[0]-SITES[k].x, s[1]-SITES[k].y) > REBAL.R || insideSolidWall(s[0], s[1])) continue;
    // (v441, док владельца 27.10, р6: karrigan «беру угол на Catwalk» пошёл с B в Window через Market) угол сайта — в REBAL.R от сайта и по
    // пути (до 1,3 × REBAL.R — проектное число), а не только по прямой: Window в 560 от B по прямой, по пути — через полкарты
    if(polyLen(pathPts(SITES[k].x, SITES[k].y, s[0], s[1])) > REBAL.R*1.3) continue;
    if(bots.some(function(o){ return o !== b && o.alive && o.team === "CT" && DM.hypot(o.x-s[0], o.y-s[1]) < 70; })) continue;
    var sc = DM.log(1+s[2]) - DM.hypot(s[0]-b.x,s[1]-b.y)/400;
    if(sc<=bs) continue;
    var area=navAt(s[0],s[1],b.z);
    if(!area) continue;
    var from={x:s[0],y:s[1],z:navFloorZ(area,s[0],s[1]),crouching:b.crouching};
    var aim=targets.find(function(t){
      if(DM.hypot(t.x-from.x,t.y-from.y)<90) return false;
      if(opt?.see && DM.hypot(from.x-SITES[k].x,from.y-SITES[k].y)>DM.hypot(t.x-SITES[k].x,t.y-SITES[k].y)-60) return false;
      if(!opt?.see && covered.some(function(q){ return DM.hypot(q.x-t.x,q.y-t.y)<REBAL.freeR; })) return false;
      return lookControlPoint(from,t)!=null;
    });
    if(aim){ bs=sc; best={pt:{x:from.x,y:from.y},look:aim,t:aim}; }
  }
  return best;
}
function siteRebalanceTick(){
  if(tick % REBAL.every || roundState !== "live" || (bomb && bomb.state === "planted")) return;
  if(tick - roundStartTick < 12*TICK_HZ) return;
  var cts = bots.filter(function(o){ return o.alive && o.team === "CT"; });
  cts.forEach(function(o){ var R = o._rebal; if(!R) return;
    if(R.round !== roundNum || o._sawEnemy){ o._rebal = null; return; }
    var rEnd = R.until || ((R.t || tick) + 12*TICK_HZ);
    if(tick >= rEnd){ o._rebal = null; return; }
    if(R.pt){ var rReb = intentProposeTask(o, R.pt, R.look, true, R.tag); if(!rReb.ok && rReb.why === "нет пути") o._rebal = null; }   // (v378) держит свой новый угол: вернулся к нему, если его уводила задача важнее
    if(tick - R.t < REBAL.minHold*TICK_HZ) return;
    var q = bots.filter(function(x){ return x.id === R.by; })[0];
    var still = q && q.alive && (R.fwd ? DM.hypot(q.x-R.fx, q.y-R.fy) < 220 : true);
    if(!still){ o._rebal = null; voiceLog("CT", "rebalOff"+o.id+roundNum+"_"+Math.floor(tick/(8*TICK_HZ)), o.id, "возвращаюсь на свой угол"); }
  });
  ["A","B"].forEach(function(k){
    var site = SITES[k];
    var defs = cts.filter(function(o){ return o.atPost && o.post && !o._sawEnemy && !o.nadeTask && DM.hypot(o.post.x-site.x, o.post.y-site.y) < REBAL.R && taskProp(o.post.tag, "siteDefender"); });
    if(!defs.length) return;
    var T = defs.map(function(o){ return rebalLookOf(o); });
    defs.forEach(function(o, i){
      if(o._rebal) return;
      var t = T[i], dO = DM.hypot(o.post.x-site.x, o.post.y-site.y), by = null, fwd = false;
      // тиммейт вышел туда, куда я смотрю (дальше от сайта, чем я)
      cts.forEach(function(q){ if(q === o || by) return;
        if(!(q.curSpeed > 40*SPD_K) && DM.hypot(q.x-t.x, q.y-t.y) < REBAL.fwdR && DM.hypot(q.x-site.x, q.y-site.y) > dO + 80 && hasLOS(o.post.x, o.post.y, q.x, q.y, o.post.z != null ? o.post.z : o.z, q.z)){ by = q; fwd = true; } });
      // другой защитник смотрит в ту же точку, и он к ней ближе
      // (v340, владелец: «NiKo: m0NESY держит тот же угол — беру угол» и «m0NESY: NiKo держит тот же угол…» одновременно) уступает
      // один: кто дальше от угла (поровну — второй по порядку); тому, кто сам уже уходит на другой угол (_rebal), не уступают
      if(!by) defs.forEach(function(q, j){ if(q === o || by || q._rebal) return;
        var dq = DM.hypot(q.post.x-T[j].x, q.post.y-T[j].y), dMe = DM.hypot(o.post.x-t.x, o.post.y-t.y);
        if(DM.hypot(T[j].x-t.x, T[j].y-t.y) < REBAL.same && (dq < dMe - 1 || (Math.abs(dq - dMe) <= 1 && j < i))) by = q; });
      if(!by) return;
      var taken = T.filter(function(_, j){ return j !== i; }), avoid = cts.filter(function(q){ return q !== o; }).map(function(q){ return {x:q.x, y:q.y}; });
      var sp = rebalSpot(o, k, taken, fwd ? avoid.concat([t]) : [t]), why;
      if(sp) why = "беру "+calloutName(sp.t.x, sp.t.y).replace(/^на /, "");   // (v565, В81) без пересказа «кто что держит»
      else if(fwd){ sp = rebalSpot(o, k, [], [], {see:{x:by.x, y:by.y}}); if(sp){ sp.look = {x:by.x, y:by.y}; why = "стою под размен "+by.id; } }
      if(!sp) return;
      if(!intentProposeTask(o, sp.pt, sp.look, true, "rebal"+k).ok) return;
      o._rebal = {round:roundNum, t:tick, until:tick + 12*TICK_HZ, by:by.id, fwd:fwd, fx:by.x, fy:by.y, pt:sp.pt, look:sp.look, tag:"rebal"+k};
      voiceLog("CT", "rebal"+o.id+roundNum+"_"+Math.floor(tick/(8*TICK_HZ)), o.id, why);
    });
  });
}
function infoFallbackTick(){
  siteRebalanceTick();
  tFallbackTick();
  if(tick % 8 || roundState !== "live" || (bomb && bomb.state === "planted")) return;
  var ED = enemySpawnDist("CT");
  bots.forEach(function(b){
    if(!b.alive || b.team !== "CT" || b._sawEnemy || b.planting || b.defusing) return;
    if(b._fbRound === roundNum) return;
    if(!taskCanSet(b, "repos:fallback")) return;   // (v378) идёт по задаче не ниже отката — арбитр места
    var zb = bzOf(b.x, b.y); if(zb < 0) return;
    // выдвинут: ближе к врагу, чем ближайший сайт (на 200+ по пути)
    var zA = bzOf(GEO.A.anchor.x, GEO.A.anchor.y), zB = bzOf(GEO.B.anchor.x, GEO.B.anchor.y);
    var siteED = Math.min(zA >= 0 ? ED[zA] : 1e9, zB >= 0 ? ED[zB] : 1e9);
    if(!(ED[zb] < siteED - 200)) return;
    // повод откатиться: 2+ разных врага рядом за 3с, погиб свой рядом, или ранен
    var L = kvLast("CT"), ids = 0, cx = 0, cy = 0;
    for(var eid in L){ var lo = L[eid]; if(tick - lo.tick > FB.window*TICK_HZ) continue; var eb = bots.filter(function(o){ return o.id === eid; })[0]; if(!eb || !eb.alive) continue;
      if(DM.hypot(lo.x-b.x, lo.y-b.y) > 900) continue; ids++; cx += lo.x; cy += lo.y; }
    // (v291, И31, владелец 14.10: раунд 1, тик 2858 — игрок 6 на Mid «минус рядом» от смерти на Back Site: 926 px по прямой,
    // 1150 пешком, другой конец карты) смерть рядом — по длине пути, а не по прямой
    var died = teamIntel.CT.sig.some(function(sg){ return sg.type === "died" && tick - sg.tick <= FB.window*TICK_HZ && DM.hypot(sg.x-b.x, sg.y-b.y) < FB.deathR &&
      polyLen(pathPts(b.x, b.y, sg.x, sg.y, b.z)) < FB.deathR; });
    var why = ids >= FB.enemies ? "их "+ids+" — откатываюсь" : died ? "минус рядом — откатываюсь" : null;   // (v518a) «ранен» — hurtReactTick (contact)
    if(!why) return;
    var th = ids ? {x:cx/ids, y:cy/ids} : (b.lastIntel ? {x:b.lastIntel.x, y:b.lastIntel.y} : null);
    // назад = от угрозы, дальше от вражеского спавна
    var dx = th ? b.x-th.x : 0, dy = th ? b.y-th.y : 0, dl = DM.hypot(dx, dy);
    var center = dl > 1 ? walk({x:b.x+dx/dl*FB.back, y:b.y+dy/dl*FB.back}) : null;
    var cand = [];
    if(center) cand = pickSpots("fb"+b.id, center, 4, {noCache:true, rMax:FB.rMax, minGap:40, hideFrom: th ? [th] : []});
    // (v291, И31) откат — к своим: точка ближе к живому тиммейту, чем я сейчас, и не в зоне, где команда ждёт врага (раньше «назад
    // от одного известного врага» увело игрока 6 в T Upper — к двум живым T, подальше от своих). Нет такой — к ближайшему своему
    var mates = bots.filter(function(o){ return o !== b && o.alive && o.team === "CT"; });
    var mateD = function(q){ var m = Infinity; mates.forEach(function(o){ m = Math.min(m, DM.hypot(o.x-q.x, o.y-q.y)); }); return m; };
    var myMate = mateD(b);
    var sp = coverPick(cand.filter(function(q){ var zq = bzOf(q.x, q.y); return zq >= 0 && ED[zq] >= ED[zb] + FB.gainED &&
      mateD(q) < myMate && beliefCount("CT", [zq]) < 0.5; }), coverZ(b), coverThreats(b, th ? [th] : []));   // (18.11) общий выбор укрытия (fight)
    if(!sp && mates.length){ var nm = mates.slice().sort(function(a, c){ return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(c.x-b.x, c.y-b.y); })[0];
      var nz = bzOf(nm.x, nm.y); if(!(nz >= 0 && beliefCount("CT", [nz]) >= 0.5)) sp = walk({x: nm.x, y: nm.y}); }
    if(!sp) return;
    if(!intentProposeTask(b, sp, th || null, true, "repos:fallback", { renew: true, renewWhy: "fallback" }).ok) return;
    b._fbRound = roundNum;
    taskSetProbeLock(b, 0);
    taskKeep(b, tick + FB.lock*TICK_HZ, "fallback");
    voiceLog("CT", "fb"+b.id+roundNum, b.id, why+" ("+calloutName(sp.x, sp.y).replace(/^на /,"")+")");
  });
}

var PRO_PRIOR = MAP.pro.prior;
var PRO_LINEUPS_RAW = MAP.lineups.pro;
