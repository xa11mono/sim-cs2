// [хозяева: buildWaypointPath, funnel, hasLOS, navLandedDescentAction, zoneDijkstra] (Р3.2, канал «ход») параметры поиска — явный контекст ctx {from, toPt, fire, nearest, quiet} (был: свойства функции zoneDijkstra.*,
// их задавал и сбрасывал buildWaypointPath0); без ctx — как в покое (всё выключено)
// (Р7, 27.11) поиск считает ядро Rust (tools/r7/kernels, r7Path), бит в бит с эталоном zoneDijkstraTS (тело прежнее, остаётся). Режимы — r7Mode
function zoneDijkstra(fromId, toId, team, ctx){
  var hasMultiZ = !!(ctx && ctx.fire && team && zonesById[fromId]?.z != null && knownPathSpots(team).some(function(q){ return q.z != null && !navSameFloorZ(zonesById[fromId].z, q.z, 128); }));
  if(R7.mode !== "ts" && fromId !== toId && !ctx?.avoid && !hasMultiZ){ var r = r7Path(fromId, toId, team, ctx); if(r !== undefined) return r; }
  return zoneDijkstraTS(fromId, toId, team, ctx);
}
function zoneDijkstraTS(fromId, toId, team, ctx){
  ctx = ctx || {};
  if(fromId===toId) return [fromId];
  var side = team === "CT" ? zoneSideMap() : null;
  // (v450, док владельца 28.10 №5: игрокам 2 и 4 после контакта на миде «дали путь через врагов» — к лайнапу и в Палас) путь движения
  // обходит места, где по знанию команды может быть живой враг. (док 6, п.2/7: р3 kyousuke шёл к посту через мид — T там видели 33 с назад,
  // а v450 брала только «видели/слышали ≤ 6 с»; сейв р4 — через мид и Ramp) места — гипотезы знания команды (knowEnemySpots: виден — там,
  // стоит — где был, ушёл — куда мог дойти) с их весом: переход ближе KNOWN_PATH_R к месту дороже на KNOWN_DETOUR × вес. Только путь движения
  // (v469, п.1/7/19 владельца 29.10: обход через весь мид вместо прямого пути — штраф копился на каждом переходе: у сайта участки мелкие,
  // прямой путь (925) набирал 24 штрафа, обход (1855) — 15; снимки м1 р2, р4, р8) места врагов рядом с целью (≤ KNOWN_PATH_R) не штрафуются —
  // к цели идти всё равно туда, и все пути кончаются у них (ретейк, плант); штраф — по длине пути внутри круга места (knownSegCost), а не
  // за переход: сколько ни нарезано участков, пройти круг насквозь стоит KNOWN_DETOUR × вес
  var tp0 = ctx.toPt;
  var KP = ctx.fire && team ? knownPathSpots(team).filter(function(q){ return !tp0 || DM.hypot(q.x-tp0.x, q.y-tp0.y) > 90; }) : [];
  // (док 6, п.6 «зависания»: в тике планта — 1069 поисков пути, 1,08 с; 707 из них — от бомбы к местам-кандидатам сейва, 349 — от бойца к
  // зонам ухода) поиск из одного начала в одной обстановке (тот же тик, команда, точка старта, огонь, известные враги, граф) продолжается
  // с места, где остановился прошлый, а не начинается заново: порядок обхода тот же, что у отдельного поиска до цели, — путь бит в бит
  var fx0 = ctx.from, fireOn = !!(ctx.fire && fires.length);
  var key = fromId + "|" + (team||"") + (ctx.quiet ? "|q" : "") + "|" + (fx0 ? fx0.x + "," + fx0.y : "") + "|" + (fireOn ? fires.map(function(f){ return f.x + "," + f.y + "," + f.born; }).join(";") : "") + "|" +
            KP.map(function(q){ return q.x + "," + q.y + "," + q.w; }).join(";") + "|" + (ctx.avoid ? Array.from(ctx.avoid).join(",") : "");
  var gvZ = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  var wSigD = typeof WALLS_SIG !== "undefined" ? WALLS_SIG : "";
  var DJ = ZDJ.tick === tick && ZDJ.m === matchNum && ZDJ.graph === zoneGraph && ZDJ.gv === gvZ && ZDJ._ws === wSigD ? ZDJ.s : (ZDJ.tick = tick, ZDJ.m = matchNum, ZDJ.graph = zoneGraph, ZDJ.gv = gvZ, ZDJ._ws = wSigD, ZDJ._et = {}, ZDJ.s = {});
  var S = DJ[key];
  if(!S){ S = DJ[key] = {dist: {}, prev: {}, visited: {}, entry: {}, heap: makeHeap(), relax: null}; S.dist[fromId] = 0; if(fx0) S.entry[fromId] = fx0; S.heap.push(fromId, 0); }
  var dist = S.dist, prev = S.prev, visited = S.visited, entry = S.entry, heap = S.heap;
  var relax = function(u){
    // (v406, владелец 22.10: «зачем все идут в одну точку, а не прямо вниз» — спавн T → T Ramp) длина — от точки, через которую в участок
    // вошли (середина перехода; у начала — сама точка старта, ctx.from), а не от центра участка: по центрам мелко нарезанная
    // рампа «стоила» дороже бордюра того же пути. Переход между участками — ROUTE_PORTAL (было 40 — проектное число)
    var fromCentroid = entry[u] || zoneCentroid(zonesById[u]);
    var EL = zoneGraph[u] || [], nKP = KP.length;
    for(var ei = 0; ei < EL.length; ei++){ var edge = EL[ei];
      if(visited[edge.to] || ctx.avoid?.has(u+">"+edge.to)) continue;
      var w = dist2(fromCentroid, edge.mid) + ROUTE_PORTAL + navJumpCost(zonesById[u], edge, ctx.quiet); // small fixed cost per portal crossing
      if(side && side[edge.to] !== undefined && side[edge.to] < ROUTE_SIDE_LINE) w *= ROUTE_ENEMY_SIDE;   // (v259) CT — по своей стороне
      // (v438, док владельца 27.10: «боты часто идут в молик») переход в горящем огне — дороже на FIRE_DETOUR: путь обходит молотов, если обход
      // не длиннее; иначе идёт через огонь (как и раньше — fireCommit / ждёт у края). Только путь движения (buildWaypointPath)
      if(fireOn){
        var fmX = (fromCentroid.x + edge.mid.x) * 0.5, fmY = (fromCentroid.y + edge.mid.y) * 0.5;
        if(inFire(edge.mid.x, edge.mid.y, edge.z) || inFire(fmX, fmY, edge.z)) w += FIRE_DETOUR;
      }
      // (Д3, скорость; облако м7: 60 млн вызовов knownSegCost за 8000 тиков) отсев по оси — тот же, что первой строкой knownSegCost
      // (места дальше R от отрезка по оси — 0), но без вызова функции; порядок сложения и сами слагаемые те же — результат бит в бит
      if(nKP){ var sax = fromCentroid.x, say = fromCentroid.y, sbx = edge.mid.x, sby = edge.mid.y;
        var saz = zonesById[u]?.z, sbz = edge.z;
        var mnx = sax < sbx ? sax : sbx, mxx = sax < sbx ? sbx : sax, mny = say < sby ? say : sby, mxy = say < sby ? sby : say, KR = KNOWN_PATH_R;
        for(var kq = 0; kq < nKP; kq++){ var kqp = KP[kq];
          if(kqp.z != null && sbz != null && !navSameFloorZ(sbz, kqp.z, 128) && (saz == null || !navSameFloorZ(saz, kqp.z, 128))) continue;
          if(mxx < kqp.x - KR || mnx > kqp.x + KR || mxy < kqp.y - KR || mny > kqp.y + KR) continue;
          w += knownSegCost(fromCentroid, edge.mid, kqp); } }
      var alt = dist[u] + w;
      if(dist[edge.to]===undefined || alt<dist[edge.to]){
        dist[edge.to] = alt; prev[edge.to] = u; entry[edge.to] = edge.mid; heap.push(edge.to, alt);
      }
    }
  };
  if(!visited[toId]){
    if(S.relax != null){ relax(S.relax); S.relax = null; }   // прошлый поиск остановился на своей цели, не раскрыв её переходы
    while(heap.size()){
      var u = heap.pop().id;
      if(visited[u]) continue;
      visited[u] = true;
      if(u===toId){ S.relax = u; break; }
      relax(u);
    }
  }
  if(dist[toId]===undefined){
    if(!ctx.nearest) return null;
    // (v375) цель недостижима — ближайший к ней участок, до которого путь есть (см. buildWaypointPath)
    var tc = zoneCentroid(zonesById[toId]), bestN = null, bd = Infinity;
    Object.keys(visited).forEach(function(k){ var c = zoneCentroid(zonesById[k]); if(!c) return; var d = DM.hypot(c.x-tc.x, c.y-tc.y); if(d < bd){ bd = d; bestN = k; } });
    if(bestN == null) return null; toId = isNaN(+bestN) ? bestN : +bestN;
  }
  var path=[toId], cur=toId;
  while(cur!==fromId){ cur=prev[cur]; if(cur===undefined) return null; path.push(cur); }
  path.reverse();
  return path;
}

// ---------- funnel / string-pull (Simple Stupid Funnel Algorithm) ----------
// Turns the crude "walk through every portal midpoint" zigzag into a taut
// path that only bends where the corridor geometry actually forces it to —
// the standard technique for smoothing a navmesh corridor into a real path.
// Reference: the well-known "funnel algorithm" writeups (Mikko Mononen /
// Recast-Detour, originally Hertel & Mehlhorn's approach), reimplemented
// here directly against our portal segments rather than triangles.
function triarea2(a,b,c){ return (b.x-a.x)*(c.y-a.y) - (c.x-a.x)*(b.y-a.y); }
function vEq(a,b){ return Math.abs(a.x-b.x)<1e-6 && Math.abs(a.y-b.y)<1e-6; }
function funnel(corridor, start, end){
  // corridor: [{left:{x,y}, right:{x,y}, z}, ...] in travel order, one entry
  // per portal crossed — NOT including start/end themselves. Classic
  // Simple Stupid Funnel Algorithm; the `continue` after each restart is
  // load-bearing (skips re-testing the other side against a now-stale
  // portal index) — flattening this into an if/else without it silently
  // produces wrong paths, so it's kept as a while+continue rather than a
  // for loop.
  var n = corridor.length;
  var path = [{x:start.x,y:start.y}], pathZ = [start.z];
  var apex = start, left = start, right = start;
  var apexIdx = 0, leftIdx = 0, rightIdx = 0;
  function zAt(i, pt){
    if(i <= 0) return start.z;
    if(i > n) return end.z;
    var ed = corridor[i - 1];
    if(ed && !ed.drop && !ed.gap && pt && typeof zonesById !== "undefined" && typeof navFloorZ === "function"){
      var toA = zonesById[ed.to];
      if(toA) return navFloorZ(toA, pt.x, pt.y);
    }
    return ed.z;
  }

  var i = 1;
  var guard = (n+2)*3 + 8; // hard cap so a malformed/self-crossing corridor can't hang the sim
  while(i <= n+1){
    if(guard-- <= 0) break;
    var L = (i>n) ? end : corridor[i-1].left;
    var R = (i>n) ? end : corridor[i-1].right;

    // funnel the right side
    if(triarea2(apex, right, R) <= 0){
      if(vEq(apex,right) || triarea2(apex, left, R) > 0){
        right = R; rightIdx = i;
      } else {
        path.push({x:left.x,y:left.y}); pathZ.push(zAt(leftIdx, left));
        apex = left; apexIdx = leftIdx;
        left = apex; right = apex; leftIdx = apexIdx; rightIdx = apexIdx;
        i = apexIdx + 1;
        continue;
      }
    }
    // funnel the left side
    if(triarea2(apex, left, L) >= 0){
      if(vEq(apex,left) || triarea2(apex, right, L) < 0){
        left = L; leftIdx = i;
      } else {
        path.push({x:right.x,y:right.y}); pathZ.push(zAt(rightIdx, right));
        apex = right; apexIdx = rightIdx;
        left = apex; right = apex; leftIdx = apexIdx; rightIdx = apexIdx;
        i = apexIdx + 1;
        continue;
      }
    }
    i++;
  }
  path.push({x:end.x,y:end.y}); pathZ.push(end.z);
  var out = [];
  for(var k=0;k<path.length;k++) out.push([path[k].x, path[k].y, pathZ[k]]);
  return out;
}

// waypoint path for a bot: zone-to-zone route -> funneled taut path through
// the shared portal edges -> final destination. Replaces the old "walk
// through every portal's exact midpoint" zigzag (that's what made movement
// look like it was snapping between fixed lines) with a proper corridor
// pull that only turns where the walls actually force a turn.
// (v403) ближайшая к (x, y) точка внутри участка a: проекция на ближайшее ребро, на 2 ед. карты внутрь (к центру участка)
function navClampInto(a, x, y){
  var P = a.points, n = P.length, bx = P[0].x, by = P[0].y, bd = Infinity, cx = 0, cy = 0;
  for(var i=0;i<n;i++){ var A = P[i], B = P[(i+1)%n], ex = B.x-A.x, ey = B.y-A.y, L2 = ex*ex + ey*ey; cx += A.x; cy += A.y;
    var t = L2 ? Math.max(0, Math.min(1, ((x-A.x)*ex + (y-A.y)*ey)/L2)) : 0, px = A.x + ex*t, py = A.y + ey*t, d = DM.hypot(px-x, py-y);
    if(d < bd){ bd = d; bx = px; by = py; } }
  cx /= n; cy /= n; var dc = DM.hypot(cx-bx, cy-by), k = dc > 0 ? Math.min(1, 2/dc) : 0;
  return {x: bx + (cx-bx)*k, y: by + (cy-by)*k};
}
// (v405, владелец 22.10: «зачем они все идут по одному пути») натянутый путь (funnel) у всех один — по одним и тем же углам. У каждого
// бота своя полоса (lane 0…1): каждая точка поворота пути сдвигается (с v412 — наружу от угла на lane·2·LANE_W), если новая точка и
// отрезки к ней — на полу своего уровня (navSegOnLevel), иначе на половину, иначе остаётся. Числа — проектные (разброс у про — проверить
// по демкам)
var LANE_W = 14;   // ед. карты (≈ 35 ед. игры)
function botLane(b){
  if(!b || !b.team || typeof bots === "undefined") return 0.5;
  var bx0 = b.baseX!=null?b.baseX:b.x, by0 = b.baseY!=null?b.baseY:b.y, bz0 = b.z||0, tm = b.team;
  var near = [];
  for(var i=0;i<bots.length;i++){
    var o = bots[i];
    if(o && o.alive && o.team === tm && Math.abs((o.z||0) - bz0) <= NAV_JUMP_UP &&
      DM.hypot((o.baseX!=null?o.baseX:o.x) - bx0, (o.baseY!=null?o.baseY:o.y) - by0) < 240){
      near.push(o);
    }
  }
  if(near.length <= 1) return 0.5;
  near.sort(function(a, c){ return String(a.id).localeCompare(String(c.id)); });
  var idx = near.indexOf(b);
  return idx >= 0 ? (idx + 1) / (near.length + 1) : 0.5;
}
// (v408, Б5д, владелец 22.10: «идут в точку на спуске, потом расходятся») точка не сдвигалась, если высота от прошлой точки менялась
// больше чем на 18 — на спуске со спавна T (−215 → −257) полоса не работала ни у кого, все огибали один угол. Теперь не сдвигаются
// только точки подъёма-прыжка (fixed — середины переходов, через которые путь обязан пройти, см. cuts в buildWaypointPath); пол и стены
// проверяет navSegOnLevel / crossesWall, как раньше
// (v412, Б5д-1 / М151) точка поворота натянутого пути — всегда угол препятствия на внутренней стороне поворота; сдвиг был поперёк на
// ±(lane − 0,5)·2·LANE_W — у полос > 0,5 он шёл в этот угол и не проходил проверку пола (выход T Mirage: полосы 0,7 / 0,9 сдвигались на
// 0–6 из 11, полоса 0,5 — никогда), трое из пяти огибали угол впритык. Теперь — наружу от угла (из угла по биссектрисе) на lane·2·LANE_W
// (v446) сдвинутый отрезок не должен идти через обрыв: пол под ним (каждые 8 ед.) меняется не больше чем на ступеньку (NAV_DROP_STEP).
// navSegOnLevel сверяет пол с прямой по высоте ±40 — на спуске со спавна T (−161 → −257) обрыв уступа −161 → −215 она пропускала
var NAV_DROP_STEP = 24;   // ед. игры: ступени лестниц на навмеше Mirage — до 18; обрыв уступа — 54 (проектное число между ними)
function navSegNoDrop(x0, y0, z0, x1, y1, z1){
  if(z0 == null) return true;
  var L = DM.hypot(x1-x0, y1-y0), n = Math.max(1, Math.ceil(L/8)), last = null;
  for(var i = 0; i <= n; i++){ var t = i/n, a = navAt(x0 + (x1-x0)*t, y0 + (y1-y0)*t, z0 + ((z1 == null ? z0 : z1) - z0)*t);
    if(!a) continue; if(last != null && Math.abs(a.z - last) > NAV_DROP_STEP) return false; last = a.z; }
  return true;
}
// Сверяет пологий отрезок коридора с тем же swept box, который исполняет шаг.
// Перепады разных уровней обрабатываются штатными переходами навмеша.
function m3FloorNearNav(geom, x, y, z){
  if(!geom || z == null || typeof m3FloorAt !== "function") return z;
  var fz = m3FloorAt(geom, x, y, z + 12);
  return (fz != null && fz >= z - 10 && fz <= z + 4) ? fz : z;
}
function navPlayerWall(x0,y0,z0,x1,y1,z1){
  var geom=m3();
  if(!geom || z0==null || z1==null || Math.abs(z1-z0) > JUMP_UP) return false;
  var fz0=m3FloorNearNav(geom,x0,y0,z0), fz1=m3FloorNearNav(geom,x1,y1,z1);
  if(Math.abs(fz1-fz0) > STEP_UP_Z) return false;
  var start=m3Game(geom,x0,y0), end=m3Game(geom,x1,y1);
  // Нижний край куба r=16 выше перешагиваемой ступеньки STEP_UP_Z=19 (35-16=19..51), верхний 38+16=54 (высота приседа — Hole/Vent проходимы через auto-crouch).
  for(var height of [35,38]){
    var hit=m3NadeTrace(geom,[start[0],start[1],fz0+height],[end[0],end[1],fz1+height],16);
    if(hit && Math.abs(hit.n[2])<0.7 && hit.f<1) return true;
  }
  return false;
}
// Центр бота уже вышел к порталу спуска. Возврат на предыдущий стык
// коридора лишний, если до кромки свободно на высоте текущей опоры.
function navWaypointPortal(from, waypoint){
  return (zoneGraph[from.id]||[]).find(function(edge){
    var toA = typeof zonesById !== "undefined" ? zonesById[edge.to] : null;
    var zMatch = Math.abs(edge.z - waypoint[2]) <= STEP_UP_Z || (toA && typeof navFloorZ === "function" && Math.abs(navFloorZ(toA, waypoint[0], waypoint[1]) - waypoint[2]) <= STEP_UP_Z);
    return edge.mid && !edge.gap && !NAV_LAD[from.id+">"+edge.to] &&
      !CLIMB_BY_EDGE[from.id+">"+edge.to] && zMatch &&
      (DM.hypot(edge.mid.x-waypoint[0],edge.mid.y-waypoint[1])<=1 ||
       (edge.left && edge.right && distToSeg(waypoint[0],waypoint[1],[edge.left.x,edge.left.y,edge.right.x,edge.right.y])<=1.5));
  });
}
function navReachedDescent(bot, waypoint, next){
  if(!bot._pmotion?.onGround || waypoint[2]==null || bot.z-waypoint[2]<=NAV_DROP_STEP) return false;
  if(DM.hypot(waypoint[0]-bot.baseX, waypoint[1]-bot.baseY) > 20) return false;
  var from=physicalNavSupport(bot.baseX,bot.baseY,bot.z,navAt(bot.baseX,bot.baseY,bot.z));
  if(!from) return false;
  var exit=navWaypointPortal(from,waypoint);
  return !!exit && navEdgeDz(from,exit)<-NAV_DROP_STEP &&
    !navPlayerWall(bot.baseX,bot.baseY,bot.z,waypoint[0],waypoint[1],bot.z) &&
    (!next || (next[2]<bot.z-STEP_UP_Z && !navPlayerWall(bot.baseX,bot.baseY,bot.z,next[0],next[1],bot.z)));
}
function navLandedDescentAction(bot){
  if(!bot || bot._climb || bot._boost || bot.z == null) return null;
  var onG = bot._pmotion ? !!bot._pmotion.onGround : !bot._fall;
  if(!onG || !bot.path || bot.pathIdx >= bot.path.length) return null;
  if(bot.nadeTask && bot.nadeTask.runPh === "go") return null;
  var wpA = bot.path[bot.pathIdx];
  if(!wpA || wpA[2] == null || wpA[2] <= bot.z + STEP_UP_Z) return null;
  var justDropped = !!(bot._pmotion && bot._pmotion.landDropTick != null && tick - bot._pmotion.landDropTick <= 16 && bot._pmotion.landDropZ > STEP_UP_Z);
  // Случай 1: путь продолжается на нижнем полу, где бот уже приземлился — пропустить верхнюю кромку
  if(justDropped || wpA[2] > bot.z + JUMP_UP){
    var lim = Math.min(bot.path.length - 1, bot.pathIdx + 3);
    for(var k = bot.pathIdx + 1; k <= lim; k++){
      var wpK = bot.path[k];
      if(!wpK || wpK[2] == null) continue;
      if(wpA[2] - wpK[2] > STEP_UP_Z && Math.abs(wpK[2] - bot.z) <= FLOOR_TIER_Z){
        if(fires.length && fireOnSeg(bot.baseX, bot.baseY, wpK[0], wpK[1], bot.z)) continue;
        if(!crossesWall(bot.baseX, bot.baseY, wpK[0], wpK[1]) &&
           !navPlayerWall(bot.baseX, bot.baseY, bot.z, wpK[0], wpK[1], wpK[2])){
          return { skipTo: k };
        }
        if(DM.hypot(wpK[0] - bot.baseX, wpK[1] - bot.baseY) + 8 < DM.hypot(wpA[0] - bot.baseX, wpA[1] - bot.baseY) &&
           navSegOnLevel(bot.baseX, bot.baseY, bot.z, wpK[0], wpK[1], wpK[2])){
          return { skipTo: k };
        }
      }
    }
  }
  // Случай 2: бот сорвался с перепада > JUMP_UP или ниже верхнего пути (> JUMP_UP) без валидного подъёма/лестницы к wpA
  var fellHigh = !!(justDropped && bot._pmotion.landDropZ > JUMP_UP);
  var wpAboveJump = wpA[2] > bot.z + JUMP_UP;
  if(justDropped && (wpAboveJump || fellHigh) && DM.hypot(wpA[0] - bot.baseX, wpA[1] - bot.baseY) <= 72){
    var ca = navOwnArea(bot, bot.baseX, bot.baseY);
    if(!ca || !navSameFloorZ(ca.z, bot.z, STEP_UP_Z)) return null;
    var keyA = navGapKey(wpA[0], wpA[1]);
    var cuA = CLIMB_AT[keyA];
    if(cuA && navHasClimbEdge(cuA.lo, cuA.hi) && navLinkEndMatchesHeight(wpA[2], cuA.hi.z) && Math.abs(cuA.lo.z - bot.z) <= JUMP_UP) return null;
    var gA = NAV_GAP_AT[keyA];
    if(gA && navHasClimbEdge(gA.a, gA.b) && navLinkEndMatchesHeight(wpA[2], gA.b.z) && Math.abs(gA.a.z - bot.z) <= JUMP_UP) return null;
    if(wpAboveJump && typeof ladderFor === "function"){
      var lad = ladderFor(bot.baseX, bot.baseY, bot.z, wpA[2], LADDER_SEEK);
      if(lad && DM.hypot(wpA[0] - lad.far.x, wpA[1] - lad.far.y) < LADDER_FAR) return null;
    }
    return { repath: true };
  }
  return null;
}
// Сопоставляем проходы вокруг первого упора с коллайдером. Это
// ограничение одного поиска пути, поэтому оно не меняет граф для команды.
function navBlockedPortals(x,y,z){
  var geom=m3();
  if(!geom) return new Set();
  // Допуск вокруг текущей позиции меняется, результат свипа конкретного
  // портала зависит только от геометрии и ребра. У нового графа новые рёбра.
  var clearance=geom.navPortalClearance ??= new WeakMap();
  var reach=NAV_GRID_C+16, probe=16/PX_UNITS;
  if(!NAV_GRID) navGridBuild();
  var indices=new Set(), blocked=new Set();
  for(var gx=Math.floor((x-reach)/NAV_GRID_C);gx<=Math.floor((x+reach)/NAV_GRID_C);gx++){
    for(var gy=Math.floor((y-reach)/NAV_GRID_C);gy<=Math.floor((y+reach)/NAV_GRID_C);gy++){
      for(var index of NAV_GRID[gx+","+gy]||[]) indices.add(index);
    }
  }
  for(var index of indices){
    var from=NAVAREAS[index], center=zoneCentroid(from);
    if(Math.abs(from.z-z)>STEP_UP_Z || DM.hypot(center.x-x,center.y-y)>reach) continue;
    for(var edge of zoneGraph[from.id]||[]){
      var to=navArea(edge.to), key=from.id+">"+edge.to;
      if(!to || !edge.left || !edge.right || edge.gap || NAV_LAD[key] || CLIMB_BY_EDGE[key] ||
        Math.abs(to.z-z)>STEP_UP_Z) continue;
      var solid=clearance.get(edge);
      if(solid===undefined){
        var other=zoneCentroid(to), edx=edge.right.x-edge.left.x, edy=edge.right.y-edge.left.y, elen=DM.hypot(edx, edy);
        var nxP, nyP;
        if(elen > 1e-3){
          nxP = -edy/elen; nyP = edx/elen;
          if((other.x-center.x)*nxP + (other.y-center.y)*nyP < 0){ nxP = -nxP; nyP = -nyP; }
        } else {
          var angle=DM.atan2(other.y-center.y,other.x-center.x);
          nxP = DM.cos(angle); nyP = DM.sin(angle);
        }
        var dx=nxP*probe, dy=nyP*probe;
        solid=[0.25,0.5,0.75].every(function(f){
          var px=edge.left.x+(edge.right.x-edge.left.x)*f, py=edge.left.y+(edge.right.y-edge.left.y)*f;
          return navPlayerWall(px-dx,py-dy,navFloorZ(from,px,py),px+dx,py+dy,navFloorZ(to,px,py));
        });
        clearance.set(edge,solid);
      }
      if(solid) blocked.add(key);
    }
  }
  return blocked;
}
function laneShift(path, lane, x0, y0, z0, fixed){
  var d0 = lane*2*LANE_W; if(!d0 || path.length < 2) return path;
  // угол и сторона «наружу» — по исходному пути (rx, ry — прежняя точка до сдвига): от сдвинутой прежней точки поворот мог сменить
  // сторону, и «наружу» смотрело в угол; пол и стены проверяются по сдвинутым (px, py)
  var out = path.slice(), px = x0, py = y0, pz = z0, rx = x0, ry = y0;
  for(var i = 0; i < out.length - 1; i++){ var P = path[i], N = path[i+1];
    var ax = P[0]-rx, ay = P[1]-ry, bx = N[0]-P[0], by = N[1]-P[1], la = DM.hypot(ax, ay), lb = DM.hypot(bx, by);
    rx = P[0]; ry = P[1];
    if(la < 1 || lb < 1 || (fixed || []).some(function(f){ return Math.abs(f.x-P[0]) < 0.5 && Math.abs(f.y-P[1]) < 0.5; })){ px = P[0]; py = P[1]; pz = P[2]; continue; }
    var nx = ax/la - bx/lb, ny = ay/la - by/lb, ln = DM.hypot(nx, ny); if(ln < 0.1){ px = P[0]; py = P[1]; pz = P[2]; continue; }   // наружу от угла; почти прямо (< ~6°) — не угол
    nx /= ln; ny /= ln;
    for(var k = 1; k >= 0.5; k -= 0.5){ var qx = P[0] + nx*d0*k, qy = P[1] + ny*d0*k;
      var dropLeg = N[2] != null && P[2] != null && (P[2] - N[2]) > JUMP_UP;
      var nCheckZ = dropLeg ? P[2] : N[2];
      if(navSegOnLevel(px, py, pz, qx, qy, P[2]) && navSegOnLevel(qx, qy, P[2], N[0], N[1], nCheckZ) && !crossesWall(px, py, qx, qy) && !crossesWall(qx, qy, N[0], N[1]) &&
         navSegNoDrop(px, py, pz, qx, qy, P[2]) && navSegNoDrop(qx, qy, P[2], N[0], N[1], nCheckZ) &&
         !navPlayerWall(px,py,pz,qx,qy,P[2]) && !navPlayerWall(qx,qy,P[2],N[0],N[1],nCheckZ)){ out[i] = [qx, qy, P[2]]; break; } }
    px = out[i][0]; py = out[i][1]; pz = out[i][2]; }
  return out;
}
// (Г6, скорость, 04.11) путь без команды (team не задан) зависит только от карты (граф, закрытые участки, стены) и огня — не от
// времени и знаний: тот же запрос с теми же точными аргументами при том же графе и том же огне даёт тот же путь. Такие пути
// запоминаются (копией: вызывающие правят точки). Замер м1 р6: 59 % вызовов — без команды, повторы — точные. Игра бит в бит та же
var WPM = {graph: null, m: -1, gv: -1, n: 0, s: {}};
// quiet (v546) — путь для того, кто идёт шагом (bot.walking): громкие переходы дороже (navJumpCost)
function _bwpZdj(){
  var gvZ = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  var curTick = typeof tick === "number" ? tick : 0;
  var curMatch = typeof matchNum === "number" ? matchNum : 0;
  var wSigZ = (typeof WALLS_SIG !== "undefined" ? WALLS_SIG : "");
  if(ZDJ.tick !== curTick || ZDJ.m !== curMatch || ZDJ.graph !== zoneGraph || ZDJ.gv !== gvZ || ZDJ._ws !== wSigZ){
    ZDJ.tick = curTick; ZDJ.m = curMatch; ZDJ.graph = zoneGraph; ZDJ.gv = gvZ; ZDJ._ws = wSigZ;
    ZDJ.s = {}; ZDJ._et = {}; ZDJ._bwp = {};
  }
  return ZDJ._bwp || (ZDJ._bwp = {});
}
function _bwpFireExact(){
  if(typeof fires === "undefined" || !fires.length) return "";
  var s = "";
  for(var i = 0; i < fires.length; i++){
    var f = fires[i];
    if(i) s += ";";
    s += f.x + "," + f.y + "," + f.born;
  }
  return s;
}
function _bwpKpExact(team){
  if(!team || typeof knownPathSpots !== "function") return "";
  var kp = knownPathSpots(team);
  if(!kp || !kp.length) return "";
  var s = "";
  for(var i = 0; i < kp.length; i++){
    if(i) s += ";";
    s += kp[i].x + "," + kp[i].y + "," + kp[i].w;
  }
  return s;
}
function _bwpCopy(v){
  var out = new Array(v.length);
  for(var i = 0; i < v.length; i++) out[i] = v[i].slice();
  return out;
}
function _navGapSeg(A, B){
  var k = navGapKey(B[0], B[1]), G = NAV_GAP_AT[k], CL = CLIMB_AT[k];
  return (!!G && Math.abs(G.a.x - A[0]) < 0.5 && Math.abs(G.a.y - A[1]) < 0.5) ||
         (!!CL && Math.abs(CL.lo.x - A[0]) < 0.5 && Math.abs(CL.lo.y - A[1]) < 0.5);
}
function buildWaypointPath(fromX, fromY, fromZ, toX, toY, toZ, team, lane, quiet, avoid){
  if(quiet || avoid || team){
    var bwpC = _bwpZdj();
    var avK = (avoid && avoid.size) ? Array.from(avoid).join(",") : "";
    var bk = fromX + "," + fromY + "," + fromZ + ">" + toX + "," + toY + "," + toZ + "|" +
      (team || "") + "|" + (lane != null ? lane : "") + "|" + (quiet ? 1 : 0) + "|" + avK + "|" +
      _bwpFireExact() + "|" + (team ? _bwpKpExact(team) : "");
    var cv = bwpC[bk];
    if(!cv) cv = bwpC[bk] = buildWaypointPath0(fromX, fromY, fromZ, toX, toY, toZ, team, lane, quiet, avoid);
    return _bwpCopy(cv);
  }
  var gvNow = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  if(WPM.graph !== zoneGraph || WPM.m !== matchNum || WPM.gv !== gvNow || WPM.n >= 8000){ WPM.graph = zoneGraph; WPM.m = matchNum; WPM.gv = gvNow; WPM.n = 0; WPM.s = {}; }
  var key = fromX+","+fromY+","+fromZ+">"+toX+","+toY+","+toZ+"|"+lane+"|"+(fires.length ? tick+":"+_bwpFireExact() : "");   // огонь растёт со временем — с огнём только в том же тике
  var v = WPM.s[key];
  if(!v){ v = WPM.s[key] = buildWaypointPath0(fromX, fromY, fromZ, toX, toY, toZ, team, lane); WPM.n++; }
  return _bwpCopy(v);
}
function buildWaypointPath0(fromX, fromY, fromZ, toX, toY, toZ, team, lane, quiet, avoid){
  // (v341, отметка владельца: karrigan в щели у края нижнего пола — путь начинался с верхней полоски (−140) над ним, туда хода
  // нет, бот уходил с пола и его переносило по кругу) начало пути — пол рядом на высоте бота, а не ближайший центр участка
  if(!navTallDone) navCutTall();
  var fz = fromZ != null ? navAt(fromX, fromY, fromZ) : null;
  if(fromZ!=null && m3() && (!fz || Math.abs(navFloorZ(fz,fromX,fromY)-fromZ)>STEP_UP_Z)){
    fz=navFloorNear(fromX,fromY,NAV_GAP_TOL,function(a){
      return (zoneGraph[a.id]||[]).length && Math.abs(navFloorZ(a,fromX,fromY)-fromZ)<=STEP_UP_Z;
    }) || fz;
  }
  if(fromZ != null && (!fz || Math.abs(fz.z - fromZ) > JUMP_UP)) fz = navNearestZ(fromX, fromY, NAV_GAP_TOL, fromZ);   // под точкой чужой этаж — свой рядом
  if(fz && !(zoneGraph[fz.id]||[]).length) fz = null;   // участок без переходов — маршрута от него нет (была прямая сквозь всё)
  if(fz && fromZ != null && Math.abs(fz.z - fromZ) > JUMP_UP) fz = null;
  // (v347) своего пола в щели нет (стоит за краем Short) — свой уровень в 40 ед., а не участок под ним (Underpass): иначе путь
  // начинался внизу, и падение считалось «спуском по пути»
  if(!fz && fromZ != null) fz = navFloorNear(fromX, fromY, 40, function(a){ return Math.abs(a.z - fromZ) <= JUMP_UP && (zoneGraph[a.id]||[]).length; });
  fz = fz || zoneOf(fromX, fromY, fromZ||0);
  // (v347, отметка владельца: magixx шёл к посту (z 0) — под целью брался уступ −50 вместо пола Short −168, маршрута не было, путь
  // выродился в прямую через край, и он «провалился») высота цели не задана — пол цели на уровне бота; маршрута нет — другие
  // этажи под целью, и только потом прямая
  var tLvl = toZ ? toZ : (fz ? fz.z : 0);
  var _nTo = navAt(toX, toY, tLvl);
  var tz = (_nTo && Math.abs(_nTo.z - tLvl) <= JUMP_UP ? _nTo : null) || navNearestZ(toX, toY, NAV_GAP_TOL, tLvl) || zoneOf(toX, toY, tLvl);
  if(!fz || !tz) return [];
  // (v403, отметка владельца 22.10, Mirage Window: CT0 «застрял в стене») точка поста бывает вне навмеша — в щели между этажами;
  // путь кончался самой точкой с высотой 0 («не знаю»), лестница принимала 0 за высоту (подъём на −46 рядом) и вставляла в путь
  // подъём за стеной — бот бежал к нему по прямой в стену. Теперь конец пути — ближайшая точка участка цели и его пол
  if(!pointInPoly(toX, toY, tz.points)){ var cq = navClampInto(tz, toX, toY); toX = cq.x; toY = cq.y; }
  if(!toZ) toZ = navFloorZ(tz, toX, toY);
  if(fz.id === tz.id) return [[toX,toY,toZ||0]];
  var ctx = {from: {x: fromX, y: fromY}, toPt: {x: toX, y: toY}, fire: true, nearest: false, quiet: !!quiet, avoid: avoid};
  var route = zoneDijkstra(fz.id, tz.id, team, ctx);
  // (v450, м19 р1: путь T0 к Tetris из-за молотова на T Ramp ушёл через спавн и Палас — ~1500 ед. обхода) цена огня копится по каждому
  // переходу внутри него, и обход через пол-карты выходил «дешевле». Обход берётся, только если он не длиннее пути через огонь больше чем
  // на FIRE_DETOUR (как и задумано в v438); иначе — путь через огонь: у края огня бот ждёт, пока погаснет (fireSafe, tick)
  var rLen = function(R){
    var L = 0, px = fromX, py = fromY;
    for(var ri = 0; ri < R.length-1; ri++){
      var EL = zoneGraph[R[ri]] || [], e = null, tgtId = R[ri+1];
      for(var ej = 0; ej < EL.length; ej++){ if(EL[ej].to === tgtId){ e = EL[ej]; break; } }
      if(e && e.mid){ L += DM.hypot(e.mid.x-px, e.mid.y-py); px = e.mid.x; py = e.mid.y; }
    }
    return L + DM.hypot(toX-px, toY-py);
  };
  var hasKp = !!(team && typeof knownPathSpots === "function" && knownPathSpots(team).length);
  if(route && (fires.length || (team && hasKp))){
    var r0 = zoneDijkstra(fz.id, tz.id, team, {from: ctx.from, toPt: ctx.toPt, fire: false, nearest: false, quiet: ctx.quiet, avoid: ctx.avoid});
    if(r0 && rLen(route) > rLen(r0) * (fires.length ? 1 : 1.75) + (fires.length ? FIRE_DETOUR : 220)) route = r0;
  }
  if(!route){
    var hasFastG = typeof navGridAt === "function";
    if(!hasFastG && !NAV_GRID) navGridBuild();
    var altIdx = (hasFastG ? navGridAt(toX, toY) : NAV_GRID[Math.floor(toX/NAV_GRID_C)+","+Math.floor(toY/NAV_GRID_C)]) || [];
    var alts = [];
    for(var ali = 0; ali < altIdx.length; ali++){
      var aa = NAVAREAS[altIdx[ali]];
      if(aa !== tz && !NAV_BLOCKED[aa.id] && pointInPoly(toX, toY, aa.points)) alts.push(aa);
    }
    if(alts.length > 1) alts.sort(function(a, c){ return Math.abs(a.z - tLvl) - Math.abs(c.z - tLvl); });
    for(var ai=0; ai<alts.length && !route; ai++){ route = zoneDijkstra(fz.id, alts[ai].id, team, ctx); if(route) tz = alts[ai]; }
  }
  // (v375, отметка владельца: T0 на Tetris «застревает, его выкидывает, прыгает» — бомба лежала там, куда пути по навмешу нет;
  // раньше шёл по прямой к цели, в ящик/стену, и бился о него; сторож: «застой» с путём из одной точки) цели не достичь —
  // путь к ближайшему достижимому месту рядом с ней
  if(!route){ route = zoneDijkstra(fz.id, tz.id, team, Object.assign({}, ctx, {nearest: true}));
    if(route && route[route.length-1] !== tz.id){ var lz = zonesById[route[route.length-1]]; if(lz){ var lc = zoneCentroid(lz); toX = lc.x; toY = lc.y; toZ = lz.z; tz = lz; } } }
  if(!route) return []; // (Т5-P2, C4) при разрыве графа зон не вести по прямой сквозь стены
  var corridor = [], cPair = [];   // cPair — участки по обе стороны перехода (v340)
  for(var i=0;i<route.length-1;i++){
    var ELc = zoneGraph[route[i]]||[], edge = null, nt = route[i+1];
    for(var ei=0;ei<ELc.length;ei++){ if(ELc[ei].to===nt){ edge = ELc[ei]; break; } }
    if(edge){ corridor.push(edge); cPair.push([route[i], route[i+1]]); }
  }
  if(!corridor.length) return [];
  // (v340, отметка владельца: sh1ro «пытается запрыгнуть, а его отталкивает») натянутый путь срезал угол мимо ступеньки, по
  // которой только и можно подняться, — под край верхнего пола (+96, выше прыжка), и бот стоял у стены. Теперь на каждом
  // подъёме-прыжке (> 18 ед. у края, navStepDz) путь проходит через середину перехода; нить натягивается между ними.
  // Без высот углов (Ancient) — как раньше
  var start0 = {x:fromX,y:fromY,z:fromZ||0}, end0 = {x:toX,y:toY,z:toZ||0}, cuts = [], gapFix = [];
  for(var ci=0;ci<corridor.length;ci++){ var cA = zonesById[cPair[ci][0]], cB = zonesById[cPair[ci][1]], ce = corridor[ci];
    if(ce.gap){ cuts.push(ci); gapFix.push(ce.gap.a, ce.gap.b); continue; }   // (v546) прыжок через щель: путь — через точку отталкивания и приземления
    // (v551) подъём из демок по этой связи (CLIMB_BY_EDGE, levels) — то же: путь через его точку отталкивания и верх, прыгает ladderTick именно по нему
    var CLc = NAV_CLIMB_UP[cPair[ci][0]+">"+cPair[ci][1]] && CLIMB_BY_EDGE[cPair[ci][0]+">"+cPair[ci][1]];
    if(CLc){ cuts.push(ci); gapFix.push(CLc.lo, CLc.hi); CLIMB_AT[navGapKey(CLc.hi.x, CLc.hi.y)] = CLc; continue; }
    if(ce.mid && ((typeof NAV_LAD !== "undefined" && NAV_LAD[cPair[ci][0]+">"+cPair[ci][1]]) || (cA && cB && (cA.z - cB.z) > JUMP_UP))){ cuts.push(ci); continue; }
    if(cA && cB && ce.mid && !navPlane(cA).flat && !navPlane(cB).flat && navStepDz(cA, cB, ce.mid.x, ce.mid.y) > NAV_STEP_Z) cuts.push(ci); }
  var path, cutFixed = gapFix.slice();
  if(!cuts.length) path = funnel(corridor, start0, end0);
  else { path = []; var sP = start0, prevC = 0;
    for(var cu = 0; cu <= cuts.length; cu++){
      var ci2 = cu < cuts.length ? cuts[cu] : corridor.length;
      var ce2 = ci2 < corridor.length ? corridor[ci2] : null, G = ce2 ? ce2.gap : null;
      if(!G && ci2 < corridor.length){ var CLk = NAV_CLIMB_UP[cPair[ci2][0]+">"+cPair[ci2][1]] && CLIMB_BY_EDGE[cPair[ci2][0]+">"+cPair[ci2][1]]; if(CLk) G = {a: CLk.lo, b: CLk.hi}; }   // (v551) подъём — как щель
      var eP = G ? {x:G.a.x, y:G.a.y, z:G.a.z} : ce2 ? {x:ce2.mid.x, y:ce2.mid.y, z:ce2.z} : end0;
      if(!G && ce2 && lane && ce2.left && ce2.right && !(typeof NAV_LAD !== "undefined" && NAV_LAD[cPair[ci2][0]+">"+cPair[ci2][1]])){
        var wE = DM.hypot(ce2.right.x - ce2.left.x, ce2.right.y - ce2.left.y);
        if(wE >= 28){
          var ux = (ce2.right.x - ce2.left.x)/wE, uy = (ce2.right.y - ce2.left.y)/wE, maxOff = wE*0.5 - 12, off0 = Math.max(-maxOff, Math.min(maxOff, lane*LANE_W*1.4));
          var cAz = zonesById[cPair[ci2][0]]?.z ?? ce2.z, nxE = -uy, nyE = ux;
          if((sP.x - ce2.mid.x)*nxE + (sP.y - ce2.mid.y)*nyE < 0){ nxE = -nxE; nyE = -nyE; }
          for(var kf = 1; kf >= 0.5; kf -= 0.5){
            var qdx = ce2.mid.x + ux*off0*kf, qdy = ce2.mid.y + uy*off0*kf;
            if(!crossesWall(sP.x, sP.y, qdx, qdy) && !navPlayerWall(qdx+nxE*8, qdy+nyE*8, cAz, qdx-nxE*8, qdy-nyE*8, cAz)){ eP = {x:qdx, y:qdy, z:ce2.z}; break; }
          }
        }
      }
      if(!G && ce2) cutFixed.push({x:eP.x, y:eP.y});
      var seg = funnel(corridor.slice(prevC, ci2), sP, eP); path = path.concat(path.length ? seg.slice(1) : seg); sP = eP; prevC = ci2 + 1;
      if(G){ path.push([G.b.x, G.b.y, G.b.z]); sP = {x:G.b.x, y:G.b.y, z:G.b.z}; }
    }
  }
  // Проверка по стенам: funnel натягивает путь по геометрии НАВМЕША, а она
  // местами не совпадает с нарисованными стенами — натянутый отрезок может
  // срезать угол прямо сквозь стену. Если хоть один отрезок пересекает
  // стену — вместо натянутого пути идём через середины порталов (зигзаг, но
  // каждая точка гарантированно на переходе между проходимыми полигонами).
  var bad = false;
  for(var k=0;k<path.length-1;k++){
    if(_navGapSeg(path[k], path[k+1])) continue;
    var wa=path[k], wb=path[k+1];
    if(segCrossesManualWalls(wa[0],wa[1],wb[0],wb[1]) ||
      (lane!=null && navPlayerWall(wa[0],wa[1],wa[2],wb[0],wb[1],wb[2]))){ bad = true; break; }
  }
  // (v373, сторож: «застой» — бот с путём стоит у ящика: натянутый отрезок срезал угол через участок выше (ящик, уступ) вне
  // коридора, а шаг туда не пускает по высоте — путь заново тот же). Отрезок, который уходит с участков коридора на участок
  // другой высоты (> JUMP_UP), — тоже «плохой»: идём через середины переходов
  if(!bad){
    var hasFastN = typeof navGridAt === "function";
    if(!hasFastN && !NAV_GRID) navGridBuild();
    var inR = {}; for(var ir = 0; ir < route.length; ir++) inR[route[ir]] = 1;
    for(var k2=0;k2<path.length-1 && !bad;k2++){ if(_navGapSeg(path[k2], path[k2+1])) continue; var A = path[k2], B = path[k2+1], dd = DM.hypot(B[0]-A[0], B[1]-A[1]), ns = Math.ceil(dd/8);
      for(var j=1;j<ns && !bad;j++){ var t = j/ns, x = A[0]+(B[0]-A[0])*t, y = A[1]+(B[1]-A[1])*t, zz = (A[2]||0)+((B[2]||0)-(A[2]||0))*t;
        var L = (hasFastN ? navGridAt(x, y) : NAV_GRID[Math.floor(x/NAV_GRID_C)+","+Math.floor(y/NAV_GRID_C)]) || [], hit = false, other = false;
        for(var q=0;q<L.length;q++){ var ar = NAVAREAS[L[q]]; if(NAV_BLOCKED[ar.id] || !pointInPoly(x, y, ar.points)) continue; if(inR[ar.id]) hit = true; else if(Math.abs(ar.z - zz) > JUMP_UP) other = true; else hit = true; }
        if(other && !hit) bad = true; } } }
  if(bad){
    var mids = [];
    corridor.forEach(function(e, ie){ var CLm = NAV_CLIMB_UP[cPair[ie][0]+">"+cPair[ie][1]] && CLIMB_BY_EDGE[cPair[ie][0]+">"+cPair[ie][1]]; if(CLm){ mids.push([CLm.lo.x, CLm.lo.y, CLm.lo.z], [CLm.hi.x, CLm.hi.y, CLm.hi.z]); return; } if(e.gap) mids.push([e.gap.a.x, e.gap.a.y, e.gap.a.z], [e.gap.b.x, e.gap.b.y, e.gap.b.z]); else mids.push([e.mid.x, e.mid.y, e.z]); });
    mids.push([toX, toY, toZ||0]);
    if(lane!=null && !avoid && fromZ!=null && m3()){
      var points=[[fromX,fromY,fromZ]].concat(mids);
      for(var mi=1;mi<points.length;mi++){
        var a=points[mi-1], b=points[mi];
        if(_navGapSeg(a,b) || !navPlayerWall(a[0],a[1],a[2],b[0],b[1],b[2])) continue;
        var exclusions=navBlockedPortals(b[0],b[1],b[2]);
        if(cPair.some(function(pair){ return exclusions.has(pair[0]+">"+pair[1]); })){
          var detour=buildWaypointPath0(fromX,fromY,fromZ,toX,toY,toZ,team,lane,quiet,exclusions);
          var start=detour[0], goal=detour[detour.length-1];
          if(start && goal && DM.hypot(goal[0]-toX,goal[1]-toY)<NAV_STEP_TOL &&
             !navPlayerWall(fromX,fromY,fromZ,start[0],start[1],start[2]) &&
             polyLen([[fromX,fromY,fromZ]].concat(detour)) <= polyLen([[fromX,fromY,fromZ]].concat(mids))*1.75 + 250) return detour;
        }
        break;
      }
    }
    return mids;
  }
  // drop the leading point (== bot's current position, not a real waypoint)
  var outP = lane != null ? laneShift(path.slice(1), lane, fromX, fromY, fromZ, cutFixed) : path.slice(1);
  return outP;
}

function ccw(ax,ay,bx,by,cx,cy){ return (cy-ay)*(bx-ax) > (cx-ax)*(by-ay); }
function segIntersect(ax,ay,bx,by,cx,cy,dx,dy){
  return ccw(ax,ay,cx,cy,dx,dy) !== ccw(bx,by,cx,cy,dx,dy) && ccw(ax,ay,bx,by,cx,cy) !== ccw(ax,ay,bx,by,dx,dy);
}
// (v241) видимость между двумя точками — глаза стоящего человека с обеих сторон, в 3D (стены, укрытия,
// пол и уступы, крыши — visLine). Раньше — только плоские отрезки стен
// z1, z2 — высоты концов, если известны (бот): пол — его этаж, а не верхний (М140, Н2: под балконом Shadow, в Underpass
// взгляд, позиции и «откуда простреливается» считались с глаз на верхнем полу)
function hasLOS(x1,y1,x2,y2,z1,z2){
  var c = (typeof VIS !== "undefined" && VIS) ? (VIS._los || (VIS._los = {m: null, w: null, g: -1, map: new Map()})) : null;
  if(!c) return visLine(x1, y1, visFloorAt(x1, y1, z1) + VIS_EYE.stand, x2, y2, visFloorAt(x2, y2, z2) + VIS_EYE.stand, false);
  var m0 = typeof m3 === "function" ? m3() : null;
  var ws0 = typeof WALLS_SIG !== "undefined" ? WALLS_SIG : "";
  var vg0 = typeof VIS_GEN !== "undefined" ? VIS_GEN : 0;
  if(c.m !== m0 || c.w !== ws0 || c.g !== vg0){
    c.m = m0; c.w = ws0; c.g = vg0;
    c.map.clear();
  }
  var k = x1 + "," + y1 + "," + (z1 == null ? "" : z1) + "|" + x2 + "," + y2 + "," + (z2 == null ? "" : z2);
  var hit = c.map.get(k);
  if(hit !== undefined) return hit;
  var res = visLine(x1, y1, visFloorAt(x1, y1, z1) + VIS_EYE.stand, x2, y2, visFloorAt(x2, y2, z2) + VIS_EYE.stand, false);
  if(c.map.size >= 8192){
    var it = c.map.keys();
    for(var di = 0; di < 2048; di++){ var d = it.next(); if(d.done) break; c.map.delete(d.value); }
  }
  c.map.set(k, res);
  return res;
}
// (17.11, перестройка) расстояние от точки до отрезка — перенесено из 550 (файл показа): им пользуются бомба (bomb) и места (ct-setup)
function distToSeg(px,py, s){
  var x1=s[0],y1=s[1],x2=s[2],y2=s[3];
  var dx=x2-x1, dy=y2-y1;
  var len2 = dx*dx+dy*dy;
  var t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((px-x1)*dx+(py-y1)*dy)/len2));
  var cx = x1+t*dx, cy = y1+t*dy;
  return DM.hypot(px-cx, py-cy);
}

// ---------- (Р7, 27.11) ядро пути ----------
// Граф в ядре: участки (ключи zoneGraph и концы рёбер) по номерам, центр (zoneCentroid), сторона CT (zoneSideMap), цена прыжка (navJumpCost).
// Перезагрузка — когда граф сменился (rebuildNav) или изменился на месте (navUnlinkBlocked, возврат снимка mkGraphTo: другой массив рёбер или
// его длина у участка). Память продолжения поиска в ядре живёт столько же, сколько ZDJ в JS (тот же тик, матч, граф): номер R7P.gen меняется,
// когда сменилась бы ZDJ.s, — поиски одного тика продолжаются и после изменения графа, как в эталоне
var R7P = {g: null, ver: -1, chkTick: -1, arr: null, len: null, ix: null, ids: null, vals: null, s: null, gen: 0};
function r7PathUp(){
  var K = R7.K, keys = Object.keys(zoneGraph), ix = new Map(), ids = [], vals = [], side = zoneSideMap();
  function add(id){ var k = String(id), i = ix.get(k); if(i === undefined){ i = ids.length; ix.set(k, i); ids.push(k); vals.push(id); } return i; }
  keys.forEach(function(k){ add(isNaN(+k) ? k : +k); (zoneGraph[k] || []).forEach(function(e){ add(e.to); }); });
  var f = [ids.length, ROUTE_PORTAL, ROUTE_SIDE_LINE, ROUTE_ENEMY_SIDE, KNOWN_PATH_R, KNOWN_DETOUR, KNOWN_CLOSE_K, FIRE_DZ, FIRE_DETOUR];
  ids.forEach(function(k){ var z = zonesById[k], c = z ? zoneCentroid(z) : null, num = /^(0|[1-9][0-9]*)$/.test(k) && +k < 4294967295 ? +k : -1, sd = side[k];
    var EL = zoneGraph[k] || []; f.push(c ? c.x : 0, c ? c.y : 0, c ? 1 : 0, num, sd === undefined ? NaN : sd === null ? 0 : +sd, EL.length);
    EL.forEach(function(e){ f.push(add(e.to), e.mid.x, e.mid.y, e.z == null ? NaN : e.z, navJumpCost(z, e, true), navJumpCost(z, e, false)); }); });
  var a = new Float64Array(f), p = r7Put(new Uint8Array(a.buffer)); K.r7_path_graph(p, a.length); K.r7_free(p, a.byteLength);
  R7P.g = zoneGraph; R7P.ver = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : -1; R7P.chkTick = tick;
  R7P.arr = ids.map(function(k){ return zoneGraph[k]; }); R7P.len = R7P.arr.map(function(E){ return E ? E.length : -1; });
  R7P.ix = ix; R7P.ids = ids; R7P.vals = vals;
}
function r7PathStale(){
  if(R7P.g !== zoneGraph || (typeof NAV_GRAPH_VER === "number" && R7P.ver !== NAV_GRAPH_VER)) return true;
  if(R7P.chkTick !== tick && R7P.ids && R7P.arr && R7P.len){
    R7P.chkTick = tick;
    for(var i = 0; i < R7P.ids.length; i++){
      var E = zoneGraph[R7P.ids[i]];
      if(E !== R7P.arr[i] || (E ? E.length : -1) !== R7P.len[i]) return true;
    }
  }
  return false;
}
// ответ ядра или undefined (не его запрос: участка нет в графе ядра)
function r7Path(fromId, toId, team, ctx){
  var c = ctx || {};
  var gvZ = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  var wSigD = typeof WALLS_SIG !== "undefined" ? WALLS_SIG : "";
  var DJ = ZDJ.tick === tick && ZDJ.m === matchNum && ZDJ.graph === zoneGraph && ZDJ.gv === gvZ && ZDJ._ws === wSigD ? ZDJ.s : (ZDJ.tick = tick, ZDJ.m = matchNum, ZDJ.graph = zoneGraph, ZDJ.gv = gvZ, ZDJ._ws = wSigD, ZDJ._et = {}, ZDJ.s = {});
  if(DJ !== R7P.s){ R7P.s = DJ; R7P.gen++; }
  if(!R7P.g || r7PathStale()) r7PathUp();
  var fi = R7P.ix.get(String(fromId)), ti = R7P.ix.get(String(toId));
  if(fi === undefined || ti === undefined || fi === ti) return undefined;
  var fireOn = !!(c.fire && fires.length), tp0 = c.toPt;
  var KP = c.fire && team ? knownPathSpots(team).filter(function(q){ return !tp0 || DM.hypot(q.x-tp0.x, q.y-tp0.y) > 90; }) : [];
  // Те же активные пятна и проверки высоты, что у fireTouches.
  var hot = [];
  if(fireOn) for(var F of fires){
    if(F.flames?.length){
      var age = tick - F.born;
      for(var fl of F.flames) if(age >= (fl.delay || 0)){
        hot.push(fl.x, fl.y, F.z ?? NaN, fl.z ?? NaN, fl.r + FIRE_BODY);
      }
    } else hot.push(F.x, F.y, F.z ?? NaN, NaN, fireRadiusNow(F) + FIRE_BODY);
  }
  var q = new Float64Array(13 + KP.length*3 + hot.length), fx = c.from, fo = 12 + KP.length*3, i;
  q[0] = R7P.gen; q[1] = 0; q[2] = fi; q[3] = ti; q[4] = team === "CT" ? 1 : 0; q[5] = c.quiet ? 1 : 0; q[6] = fx ? 1 : 0; q[7] = fx ? fx.x : 0; q[8] = fx ? fx.y : 0;
  q[9] = c.nearest ? 1 : 0; q[10] = fireOn ? 1 : 0; q[11] = KP.length;
  for(i = 0; i < KP.length; i++){ q[12+i*3] = KP[i].x; q[13+i*3] = KP[i].y; q[14+i*3] = KP[i].w; }
  q[fo] = hot.length/5; q.set(hot, fo+1);
  var K = R7.K, p = r7Put(new Uint8Array(q.buffer)), n = K.r7_path_query(p, q.length); K.r7_free(p, q.byteLength);
  var o = new Float64Array(K.memory.buffer, K.r7_path_out(), n), r = null;
  if(o[0] === -1) return undefined;
  if(o[0] === 1){ var m = o[1], last = o[2 + m - 1]; r = new Array(m); for(i = 0; i < m; i++) r[i] = R7P.vals[o[2 + i]]; r[0] = fromId;
    r[m - 1] = last === ti ? toId : (isNaN(+R7P.ids[last]) ? R7P.ids[last] : +R7P.ids[last]); if(m === 1) r[0] = fromId; }
  if(R7.mode === "shadow"){ var a = zoneDijkstraTS(fromId, toId, team, ctx); r7Same(a, r, ["path", fromId, toId, team]); return a; }
  return r;
}

/**
 * Единая оценка времени перехода (C1 / У-8): путь по навмешу + множитель оружия + режим шага/приседа.
 * @param {Object} actor Бот или стартовая точка {x, y, z, baseX, baseY, weapon, crouching, walking}.
 * @param {Object|Array} target Точка назначения {x, y, z} или [x, y, z].
 * @param {Object} [opts] {mode: "run"|"walk"|"crouch"|"auto", path: true|false, from, targetZ, detourMul, padSec, budgetSec, noWeapon}.
 */
function evalTravel(actor, target, opts){
  var o = opts || {};
  var mode = o.mode === "auto"
    ? (actor && actor.crouching ? "crouch" : (actor && actor.walking ? "walk" : "run"))
    : (o.mode || "run");
  var wMul = (!o.noWeapon && actor && typeof weaponSpeedMul === "function") ? weaponSpeedMul(actor) : 1;
  var walkMul = mode === "walk" ? WALK_SPEED_FRAC : 1;
  var speed = SPEED * wMul * walkMul;
  if(mode === "crouch" && typeof PX_UNITS === "number" && PX_UNITS > 0){
    speed = Math.min(speed, 85 / PX_UNITS);
  }
  if(!target) return {dist: Infinity, speed: speed, sec: Infinity, ticks: Infinity, reachable: false, ok: false};
  var src = o.from || actor || {};
  var fx = src.baseX != null ? src.baseX : src.x, fy = src.baseY != null ? src.baseY : src.y, fz = src.z;
  var isArr = Array.isArray(target);
  var tx = isArr ? target[0] : target.x, ty = isArr ? target[1] : target.y, tz = o.targetZ != null ? o.targetZ : (isArr ? target[2] : target.z);
  if(fx == null || fy == null || tx == null || ty == null){
    return {dist: Infinity, speed: speed, sec: Infinity, ticks: Infinity, reachable: false, ok: false};
  }
  var useActor = !o.from && actor && actor.baseX != null;
  var bLane = (useActor && tz != null && o.path !== false && typeof pathLenTo !== "function") || (useActor && o.path !== false && tz != null && typeof buildWaypointPath === "function") ? (typeof botLane === "function" ? botLane(actor) : undefined) : undefined;
  var bAvoidKey = "";
  var bAvoid = undefined;
  if(useActor && o.path !== false && tz != null && typeof buildWaypointPath === "function"){
    bAvoid = typeof botAvoidClimbs === "function" ? botAvoidClimbs(actor) : undefined;
    if(bAvoid && bAvoid.size) bAvoidKey = Array.from(bAvoid).join(",");
  }
  var modeKind = o.path === false ? "eu" : (useActor && tz == null && typeof pathLenTo === "function" ? ("pl:" + actor.id) : (useActor && typeof buildWaypointPath === "function" ? ("bw:" + (actor.team || "") + ":" + (bLane || "") + ":" + bAvoidKey) : "pp"));
  var gvZ = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  var curTick = typeof tick === "number" ? tick : 0;
  var curMatch = typeof matchNum === "number" ? matchNum : 0;
  var wSigZ = (typeof WALLS_SIG !== "undefined" ? WALLS_SIG : "");
  if(ZDJ.tick !== curTick || ZDJ.m !== curMatch || ZDJ.graph !== zoneGraph || ZDJ.gv !== gvZ || ZDJ._ws !== wSigZ){
    ZDJ.tick = curTick; ZDJ.m = curMatch; ZDJ.graph = zoneGraph; ZDJ.gv = gvZ; ZDJ._ws = wSigZ; ZDJ.s = {}; ZDJ._et = {};
  }
  var etC = ZDJ._et || (ZDJ._et = {});
  var etKey = modeKind + "|" + Math.round(fx * 2) + "," + Math.round(fy * 2) + "," + (fz != null ? Math.round(fz) : "n") + ">" + Math.round(tx * 2) + "," + Math.round(ty * 2) + "," + (tz != null ? Math.round(tz) : "n") + "|" + mode + "|" + speed.toFixed(3) + "|" + (o.detourMul || 1) + "|" + (o.padSec || 0) + "|" + (o.budgetSec != null ? o.budgetSec : "");
  if(etKey in etC) return etC[etKey];
  var dist;
  if(o.path === false){
    dist = DM.hypot(tx - fx, ty - fy) * (o.detourMul || 1);
  } else if(useActor && tz == null && typeof pathLenTo === "function"){
    dist = pathLenTo(actor, tx, ty);
  } else if(useActor && typeof buildWaypointPath === "function"){
    var pts = buildWaypointPath(fx, fy, fz, tx, ty, tz, actor.team, bLane, mode === "walk", bAvoid);
    dist = pts && pts.length ? polyLen([[fx, fy, fz]].concat(pts)) : Infinity;
  } else {
    dist = polyLen(pathPts(fx, fy, tx, ty, fz, tz));
  }
  var reachable = Number.isFinite(dist);
  var sec = reachable ? dist / Math.max(1, speed) + (o.padSec || 0) : Infinity;
  var ticks = Number.isFinite(sec) ? sec * TICK_HZ : Infinity;
  var ok = o.budgetSec != null ? sec <= o.budgetSec : reachable;
  var out = {dist: dist, speed: speed, sec: sec, ticks: ticks, reachable: reachable, ok: ok};
  return (etC[etKey] = out);
}
