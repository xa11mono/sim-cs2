// [хозяева: clearPost, clearPostDo, clearPostSoft, detourOk, placeResetPost, placeStance, routeDrop, routeDropDo, routeTick, setPost, setPostDo, startRoute, startRouteDo, taskAdoptEpoch, taskDetourKind, taskProp, taskSetAtPost, taskSetDetour, taskSetFillLock, taskSetProbeLock, taskSetSetupLook, taskYieldAndSet, taskYieldRevert, taskYieldSoft, updatePost] ---------- посты: "куда встать и куда смотреть" ----------
// Когда у бота в патруле есть пост — он идёт к нему, а дойдя (hold) стоит и
// смотрит в look. Бой (engage/hold/retreat) по-прежнему перебивает всё.
// ---- маршруты по названиям зон ----
// startRoute(b, ["Split","Lower Mid","Mid","Donut"]) — бот сначала проходит эти
// зоны по порядку, а уже потом идёт на пост, который ему выставит мозг роли
// (пост запоминается и применяется в конце маршрута). Бой, ретейк, бомба —
// важнее: маршрут снимается.
// (v408, Б5д, владелец 22.10: «зачем все идут в точку, а потом расходятся — у ботов мэш, а не граф») шаг маршрута — «пройти через
// зону», а не «добежать до её центра»: раньше каждое название было одной точкой (zonePoint — центр зоны), шаг считался пройденным
// ближе 70 к ней, и все на маршруте сходились у одной точки (сгустки в прогоне v406 — в ≈ 70 от центров House, Side Alley, T Apps,
// T Ramp, Water). Теперь цель шага — место зоны, ближайшее к отрезку «бот → следующая цель» (у каждого своё, по его положению), а шаг
// пройден, как только бот вошёл в зону
function routeZones(name, near){
  var ids = zonesByName(name); if(!ids.length) return null;
  var best = null, bd = Infinity;
  ids.forEach(function(id){ var c = BZ.cent[BZ.idx[id]], d = near ? DM.hypot(c.x-near.x, c.y-near.y) : 0; if(d < bd){ bd = d; best = id; } });
  var z = zoneById(best); return z ? {id:best, ids:ids, poly:z.points, c:BZ.cent[BZ.idx[best]]} : null;
}
function routeIn(Z, b){ return Z.ids.indexOf(zoneIdAt3(b.x, b.y, b.z)) >= 0; }   // зона — с этажом (над Underpass — Mid, не Underpass)
// место зоны Z, ближайшее к отрезку (x0,y0)→(x1,y1): пересекает зону — точка входа; нет — ближайшая точка края; чуть внутрь, на пол
function routeAim(Z, x0, y0, x1, y1, team, z0){
  var P = Z.poly, n = P.length, best = null, bd = Infinity, bt = Infinity;
  var cands = [];
  var zZone = typeof navFloorZ === "function" && Z.id != null && zonesById[Z.id] ? navFloorZ(zonesById[Z.id], Z.c.x, Z.c.y) : (z0 != null ? z0 : null);
  for(var i = 0; i < n; i++){ var A = P[i], B = P[(i+1)%n];
    if(segIntersect(x0, y0, x1, y1, A.x, A.y, B.x, B.y)){
      var den = (x1-x0)*(B.y-A.y) - (y1-y0)*(B.x-A.x), t = den ? ((A.x-x0)*(B.y-A.y) - (A.y-y0)*(B.x-A.x))/den : 0;
      cands.push({x: x0 + (x1-x0)*t, y: y0 + (y1-y0)*t, sc: t});
      if(t < bt){ bt = t; best = {x: x0 + (x1-x0)*t, y: y0 + (y1-y0)*t}; bd = -1; } continue; }
    for(var k = 0; k <= 8; k++){ var qx = A.x + (B.x-A.x)*k/8, qy = A.y + (B.y-A.y)*k/8;
      var ex = x1-x0, ey = y1-y0, L2 = ex*ex + ey*ey, u = L2 ? Math.max(0, Math.min(1, ((qx-x0)*ex + (qy-y0)*ey)/L2)) : 0;
      var d = DM.hypot(qx - (x0 + ex*u), qy - (y0 + ey*u));
      if(bd >= 0 && d < bd){ bd = d; best = {x:qx, y:qy}; }
      if(k % 2 === 0) cands.push({x:qx, y:qy, sc: 1 + d / 200}); } }
  if(!best){ var rw = walk(Z.c); return (rw && zZone != null && rw.z == null) ? Object.assign({}, rw, {z: zZone}) : rw; }
  var foes = [];
  if(team && typeof kvLast === "function"){
    var BL = kvLast(team);
    for(var eid in BL){ var q = BL[eid]; if(q && tick - q.tick <= 6*TICK_HZ) foes.push(q); }
  }
  var pickPt = function(raw){
    var cx = Z.c.x - raw.x, cy = Z.c.y - raw.y, dc = DM.hypot(cx, cy), k2 = dc > 0 ? Math.min(1, 24/dc) : 0;
    var rx = raw.x + cx*k2, ry = raw.y + cy*k2;
    var w = walk({x: rx, y: ry});
    if(w){
      var zArea = typeof navAt === "function" ? navAt(w.x, w.y, zZone) : null;
      var fz = zArea ? navFloorZ(zArea, w.x, w.y) : zZone;
      if(fz != null) return Object.assign({}, w, {z: fz});
    }
    return w;
  };
  if(foes.length && cands.length > 1){
    cands.sort(function(a, c){ return a.sc - c.sc; });
    for(var ci = 0; ci < Math.min(cands.length, 6); ci++){
      var wp = pickPt(cands[ci]); if(!wp) continue;
      var wz = wp.z != null ? wp.z : zZone;
      var exposed = foes.some(function(f){ var fz = f.z != null ? f.z : wz; return DM.hypot(f.x - wp.x, f.y - wp.y) < 1200 && hasLOS(f.x, f.y, wp.x, wp.y, fz, wz); });
      if(!exposed) return wp;
    }
  }
  return pickPt(best);
}
// цель текущего шага — от места бота к следующей зоне маршрута (её центр — только направление) или к цели после маршрута
function routeSetAim(b, R){
  var Z = R.zones[R.idx]; if(!Z) return;
  var nx = R.zones[R.idx+1] ? R.zones[R.idx+1].c : (R.want ? R.want[0] : Z.c);
  R.pts[R.idx] = routeAim(Z, b.x, b.y, nx.x, nx.y, b.team, b.z);
}
function startRouteDo(b, names, key){
  if(!names || !names.length) return;
  if(b._route && b._route.key === key) return;
  if(b._routeDone === key+"|"+roundNum) return;
  var zones = [], prev = {x:b.x, y:b.y};
  names.forEach(function(n){ var Z = routeZones(n, prev); if(Z){ zones.push(Z); prev = Z.c; } });
  if(!zones.length) return;
  // уже в зоне маршрута — следующий шаг после самой дальней по списку, где стоит
  var bi = 0; zones.forEach(function(Z, i){ if(routeIn(Z, b)) bi = i + 1; });
  if(bi >= zones.length) return;
  b._route = {key:key, zones:zones, pts:zones.map(function(Z){ return Z.c; }), idx:bi, t0:tick, names:names};
  routeSetAim(b, b._route);
}
function startRoute(b, names, key){ return startRouteDo(b, names, key); }
function routeTick(){
  bots.forEach(function(b){
    var R = b._route; if(!R) return;
    if(!b.alive || roundState !== "live" || tick - R.t0 > 35*TICK_HZ){ b._route = null; return; }
    var Z = R.zones[R.idx];
    // шаг пройден — бот в зоне шага или дошёл до точки шага. (v430, М167, м1 Mirage р3: энтри donk 12 с стоял в 30 ед. от Side Alley:
    // точка шага у края зоны, «дошёл» — в 34 ед. от неё, ещё снаружи, а шаг ждал «внутри зоны»)
    var cpR = R.pts[R.idx], atCp = cpR && b.atPost && b.post && b.post.tag === "route:"+R.names[Math.min(R.idx, R.names.length-1)] && DM.hypot(b.post.x-cpR.x, b.post.y-cpR.y) < 1;
    if(Z && (routeIn(Z, b) || atCp)){ R.idx++; routeSetAim(b, R); }
    if(R.idx >= R.zones.length){
      var W = R.want; b._routeDone = R.key+"|"+roundNum; b._route = null;
      if(b._task && b._task.lv === 2) b._task = null;   // маршрут пройден — его задача кончилась, пост роли ставится сразу
      if(W){
        var rW = (typeof intentProposeTask === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active")
          ? intentProposeTask(b, W[0], W[1], W[2], W[3], { spreadIdx: W[4], source: "nav" })
          : setPost(b, W[0], W[1], W[2], W[3], W[4]);
        if(!rW.ok && rW.why === "нет пути") b._routeDone = null;
      }
    }
  });
}
// (v162) ПРО-ТОЧКИ: [x, y, раундов, угол1, доля1, угол2?, доля2?] по слоям "сторона|pre/post"
var PRO_SPOTS = MAP.pro.spots;
var PSN = {R:120, occ:45, maxOff:1.05, open:60};   // open — (v530) px открытого вида по направлению угла, проектное число (половина R)
var PSN_TAGS = /^(rebal|anchor|rotator|mid$|set:|clutch|stage|lurkStage|lurk$|awpline|postplant|repos:fallback|repos:back|sitehold|rotateHold|midcover|cts:|stack)/;
function proSnap(b, pt, look, tag){
  if(!PSN_TAGS.test(tag || "") || /:lu$/.test(String(tag || ""))) return null;
  var layer = b.team + "|" + (bomb && bomb.state === "planted" ? "post" : "pre");
  var key = layer+"|"+tag+"|"+Math.round(pt.x/8)+","+Math.round(pt.y/8)+"|"+(look ? Math.round(look.x/40)+","+Math.round(look.y/40) : "");
  if(b._psK === key && b._psR === roundNum && b._psM === matchNum) return b._psV;
  b._psK = key; b._psR = roundNum; b._psM = matchNum; b._psV = null;
  var L = PRO_SPOTS[layer]; if(!L) return null;
  var best = null, bs = -1e9;
  // (v530, отметки владельца 10.11 «игрок 5 не доходит до точки и стоит за стенкой», «якоря позиций бесполезны — с них ничего не видно»: точка про
  // у Window (822,979) — стена в 28 px по направлению своего угла, у ротатора на CT — в 22 px; рядом есть точки про, откуда тот же угол открыт
  // на 370–720 px) игрок встаёт туда, откуда видно то, что он держит: сначала — только точки, откуда угол виден (линия до точки взгляда или
  // открыто по её направлению не меньше PSN.open); таких нет — как раньше, любые
  var ptZ = pt.z != null ? pt.z : visFloorAt(pt.x, pt.y, b.z);
  var lkZ = look ? (look.z != null ? look.z : visFloorAt(look.x, look.y, ptZ)) : ptZ;
  for(var pass = 0; pass < 2 && !best; pass++)
  for(var i=0;i<L.length;i++){
    var s = L[i], d = DM.hypot(s[0]-pt.x, s[1]-pt.y); if(d > PSN.R) continue;
    var sZ = visFloorAt(s[0], s[1], ptZ);
    if(pass === 0 && look && !hasLOS(s[0], s[1], look.x, look.y, sZ, lkZ)){ var la = DM.atan2(look.y-s[1], look.x-s[0]), rc = rayClipWalls(s[0], s[1], s[0]+DM.cos(la)*PSN.open, s[1]+DM.sin(la)*PSN.open); if(rc.wall) continue; }
    if(!hasLOS(s[0], s[1], pt.x, pt.y, sZ, ptZ) || insideSolidWall(s[0], s[1])) continue;
    if(bots.some(function(o){ return o !== b && o.alive && o.team === b.team && o.post && DM.hypot(o.post.x-s[0], o.post.y-s[1]) < PSN.occ; })) continue;
    var modes = [[s[3], s[4]]]; if(s.length > 5) modes.push([s[5], s[6]]);
    var md = 0;
    if(look){ var wa = DM.atan2(look.y-s[1], look.x-s[0]); md = Math.min.apply(null, modes.map(function(m){ return _angOff(m[0], wa); })); if(md > PSN.maxOff) continue; }
    var mk = 1, qs = posAt(b.team, s[0], s[1]);   // (v246) тут в прошлом раунде не сработало — реже, как у про
    if(qs && !(bomb && bomb.state === "planted")){ var qv = posTable(b.team, nick(b.id), posWeaponClass(b))[qs.id] || 0; if(qv > 0) mk = posPref(b, qs, true)/qv; }
    var sc = DM.log(1 + s[2]*mk) - 1.5*d/PSN.R - 0.8*md;
    if(sc > bs){ bs = sc; best = {pt:{x:s[0], y:s[1]}, sp:{m:modes, r:s[2], k:i}}; }
  }
  b._psV = best;
  return best;
}
// (v162) отдельно стоящие ящики/колонны — небольшие замкнутые контуры стен
var _WB = null, _WBn = -1;
function wallBoxes(){
  if(_WB && _WBn === MANUAL_WALLS.length) return _WB;
  _WBn = MANUAL_WALLS.length; _WB = [];
  var W = MANUAL_WALLS, par = W.map(function(_, i){ return i; });
  var f = function(i){ while(par[i] !== i){ par[i] = par[par[i]]; i = par[i]; } return i; };
  var K = function(x, y){ return Math.round(x/3)+","+Math.round(y/3); }, idx = {};
  W.forEach(function(w, i){ [[w[0],w[1]],[w[2],w[3]]].forEach(function(p){
    var kx = Math.round(p[0]/3), ky = Math.round(p[1]/3);
    for(var dx=-1;dx<=1;dx++) for(var dy=-1;dy<=1;dy++){ (idx[(kx+dx)+","+(ky+dy)]||[]).forEach(function(j){ par[f(i)] = f(j); }); }
    (idx[kx+","+ky] = idx[kx+","+ky] || []).push(i); }); });
  var comp = {}; W.forEach(function(_, i){ (comp[f(i)] = comp[f(i)] || []).push(i); });
  Object.keys(comp).forEach(function(c){
    var S = comp[c], xs = [], ys = [];
    S.forEach(function(i){ xs.push(W[i][0], W[i][2]); ys.push(W[i][1], W[i][3]); });
    if(Math.max(Math.max.apply(null, xs)-Math.min.apply(null, xs), Math.max.apply(null, ys)-Math.min.apply(null, ys)) >= 90) return;
    // обход контура по сегментам
    var left = S.slice(), poly = [[W[left[0]][0], W[left[0]][1]], [W[left[0]][2], W[left[0]][3]]]; left.shift();
    var guard = 0;
    while(left.length && guard++ < 200){
      var e = poly[poly.length-1], hit = -1, rev = false;
      for(var q=0;q<left.length;q++){ var w = W[left[q]];
        if(DM.hypot(w[0]-e[0], w[1]-e[1]) < 4){ hit = q; break; }
        if(DM.hypot(w[2]-e[0], w[3]-e[1]) < 4){ hit = q; rev = true; break; } }
      if(hit < 0) break;
      var w2 = W[left[hit]]; poly.push(rev ? [w2[0], w2[1]] : [w2[2], w2[3]]); left.splice(hit, 1);
    }
    if(!left.length) _WB.push(poly);
  });
  return _WB;
}
var ENTRY_WAIT = 128;   // (v375) 2 с: напарник на размен у входа на сайт (медиана про) — число, т.к. TICK_HZ объявлен ниже
// ======================= (v527, «одно решение — одно место», №1) СВОЙСТВА ЗАДАЧ — одно место списков «какие это задачи» =======================
// Раньше каждая механика держала у себя свой список имён чужих задач (регулярка по post.tag): 22 списка в 14 файлах, друг с другом не
// сверенные. Теперь списки — здесь, под именем свойства; механика спрашивает taskProp(tag, "свойство"). Перенесены БЕЗ изменений (отпечаток
// бит в бит). ПРАВИЛО: новая задача — пройти по этой таблице и вписать её в нужные свойства; новый список имён в коде механики — нельзя.
// Проверка «это моя собственная задача» по одному имени (post.tag === "lineup" в коде лайнапа) — можно: таких ≈ 70, они остаются в своих файлах. Остался на месте один список —
// /^(earlyPeek|probe)/ в plan (файл входит в отпечаток предрасчёта гранат: перенести вместе со следующим пересчётом nadeguess).
// Следующий шаг (меняет игру): свести похожие свойства (holdsGround / holdsSite / siteDefender / reangleHolder; pieBusy / dangerWalkSkip /
// shiftHoldBusy / holdStrafeSkip / blindCoverBusy) и перенести в строки TASK_LEVEL
var TASK_PROP = {
  // (v547) отклонение вместо отказа (setPost, taskCanTry): короткое действие, которое задача фазы (ретейк, пост-плант, охота, сейв) раньше
  // молча перебивала. «Своё» — уйти от урона / перезарядиться / отойти; «помощь» — своему; «на дуэль» — выйти на врага самому
  detourSelf:       /^repos:(hurt|rlcover|lowhp|back)$/,
  detourHelp:       /^repos:(assist|flank|coverblind)$/,
  detourSeek:       /^repos:(push|swing|land|reload)$/,
  rushFollowable:   /^(rushFollow|utilWait|utilHold|route:|plantspot|bombWait)/,   // раш: задачи, с которых бота можно позвать следом за энтри (brain-t)
  pieCareful:       /^(endhunt|hunt|probe|earlyPeek|flank|lurk|midcover|clear|roam|shift|clutch)/,   // срез угла: задачи, на которых угол режут (look-peek)
  pieBusy:          /^(defuse|plantspot|flee|save|antidefuse|stopplant|retake|tradeR|repos|fetch|pickup|lineup|ambush$|backstab$|bombwatch)/,   // срез угла: задачи, на которых углы не режут (некогда) (look-peek)
  lookAlongRetreat: /^(repos|flee|save)/,   // взгляд после планта: отход — исключение из «смотрит, куда идёт» (look)
  planStage:        /^(exec|stage)/,   // откат T: на стадии / выходе по плану не откатывается (roles)
  siteDefender:     /^(anchor|rotator|set:|stack|cts:|rebal|rotateHold|sitehold)/,   // ребаланс: кто считается защитником сайта (roles)
  reangleHolder:    /^(anchor|stack|set:)/,   // CT: кто меняет угол, слыша врагов вне вида (brain-ct)
  teamMove:         /^(rotate|gather|retake)/,
  fightMove:        /^contact:swing/,   // (v560, В82) задача «выйти на врага»: идёт к точке выхода и во время перестрелки, когда врага не видно (engagements)   // контакт: идёт по задаче команды — на одиночного врага не отвлекается (contact)
  fireCommit:       /^(plantspot|defuse|antidefuse|stopplant|retake|gather|flee|fetch)/,   // огонь: задачи бомбы, ради которых идут через огонь (levels)
  fireIfLate:       /^(gather|retake)/,   // (v583a) из них — только когда времени мало: сбор под ретейк и заход на ретейк (370 fireCommit)
  nadeFight:        /^(contact:swing|tradeR|retakeEntry|retake|clear)/,   // гранаты себе: идёт в бой (decide)
  blindCoverBusy:   /^(defuse|plantspot|lineup|flee|save|tradeR|antidefuse|stopplant|ambush$|backstab$|bombwatch|clutch|endhunt)/,   // ослеплён: кого из своих не зовут прикрыть (sound)
  holdsGround:      /^(anchor|stack|set:|cts:|clutch|midcover)/,   // мало HP: CT держит позицию (fight)
  escape:           /^repos:(hurt|back|rlcover)/,   // (v583a, Д26) уход из-под линии: «держит угол» не останавливает, пока не дошёл (move)
  dangerWalkSkip:   /^(tradeR|flee|fetch|stopplant|antidefuse|repos|plantspot|lineup|defuse|smokeWait|pickup|retake|save|trade)/,   // опасное место: задачи, на которых не идут шагом (fight)
  holdsSite:        /^(anchor|stack|set:|cts:|clutch|retake)/,   // дабл-пик: держит сайт — не бросает (assist)
  earAmbush:        /^(probeHide|probeInfo|lurk|flank)/,   // (22.11, Ж23-П4) засел нарочно: засада по одному звуку (480 ambushTick; было — регулярка там)
  tradeUrgent:      /^(retake|defuse|plantspot|antidefuse|endhunt|tradeR)/,   // размен: задачи, где «есть кому разменять» не проверяется (shoot)
  shiftHoldBusy:    /^(save|repos|defuse|plantspot|lineup|pickup|endhunt|retake|gather|stopplant|antidefuse|ambush$|backstab$|bombwatch|clutch)/,   // смена угла на посту: задачи, которые не трогают (fight-state)
  cautiousEnd:      /^(retake|rotate|defuse)$/,   // шаг: последние метры ретейка / ротации / дефуза (move)
  bombSpot:         /^(defuse|plantspot)/,   // бег к бою: задача у бомбы — исключение (move)
  retakeMove:       /^(gather|retake|defuse|rotate)/,   // шаг на ретейке: проверка «успею ли шагом» (move)
  holdStrafeSkip:   /^(gather|retake|defuse|save|stopplant|antidefuse|lineup|pickup|ambush$|backstab$|bombwatch|clutch|endhunt)/,   // стрейф на посту: задачи, на которых не стрейфят (tick)
  // (v570, владелец 12.11: «и когда переставляет другая механика, и на пост-планте — тоже кроссфайером, а не кучно; маленький сайт — места
  // рядом») стоит и держит угол: место — на своей линии, не ближе OWN_LINE_GAP к месту / посту своего, кто тоже держит (setPost, task)
  ownLine:          /^(anchor|stack|set:|cts:|mid$|mid:back|rotator|rotateHold|rebal|sitehold|default:|postplant|coverplant|clutch|midcover|retakeCover|endhunt|after:hold|bombwatch|fill|hold)/,
  // (17.11, владелец к видео CT4: «бежит, не добегая разворачивается — туда-сюда»; дубль №5) короткая остановка своего — бросок с лайнапа,
  // подбор, точка маршрута — не занимает чужое место (spotTaken «post» и личное место по посту, 350); сам свой, стоящий там, — занимает
  briefStop:        /^(lineup|pickup|fetch|route)/,
  exactSpot:        /^(plantspot|defuse|lineup|pickup|fetch|stopplant|antidefuse|ladder|smokeWait|route|sbGo|ambush$|probeHide$|probe[ABM]$|stage[AB]:lu$)/,   // (19.11, К1) засада / засел — точка укрытия как есть (сдвиг уводил на балкон к врагу, м3 р4)   // (v552) приказ песочницы — точно   // точное место: точку не сдвигают от своего (task)
  // (v529) проверки чужой задачи по ОДНОМУ имени (механика смотрит на задачу, которую ставит не она) — 19 мест в 10 файлах, без изменений:
  midTask:          /^tmid$/,        // пробы / «проверено — пусто»: задача мида T (lurker)
  waitsAhead:       /:ahead$/,       // IGL: стадия «жду впереди» (igl)
  lineupTask:       /^lineup(:exec)?$/,      // IGL: смена плана снимает точку лайнапа (igl)
  onRoute:          /^route:/,       // раш: идёт по маршруту (brain-t)
  saveTask:         /^save$/,        // взгляд на посту; смена места после фрага: сейв (look, fight-state)
  plantSpot:        /^plantspot$/,   // эндгейм: носитель у точки планта (endgame)
  plantGo:          /^plantspot/,    // бой: носитель идёт ставить — перестрелка по памяти кончилась (engagements)
  noNadeTask:       /^(fetch|plantspot|planting)$/,   // задачи с жёстким владением ходом/бомбой: несовместимы с nadeTask (Блок 7.8.1)
  pickupTask:       /^pickup$/,      // CT: идёт подбирать — не переставлять (brain-ct)
  reposMove:        /^repos/,        // шаг: перестановка в бою — бегом, угол не режет (move)
  flankTask:        /^(flank1|flank2|ambush|backstab)$/,   // шаг: фланг; засада / заход в спину — тихо (move, К1)
  gatherTask:       /^gather/,       // шаг: сбор на ретейк — последние метры (move)
  probeTask:        /^probe/,        // шаг: проба — последние метры (move)
  shiftTask:        /^shift$/,       // шаг: перестановка — последние метры (move)
  lurkTask:         /^lurk/,         // шаг: лёркер (move)
  endhuntTask:      /^endhunt$/,     // шаг: охота на последнего — последние метры (move)
  defuseTask:       /^defuse$/,      // шаг: подход к дефузу (tick, defuseWalk)
  epochBound:       /^(stage|sitehold|clear|probe|default|lurk|take|hold|shift$|utilWait|utilHold|bombWait|bombEscort|rushFollow|coverplant|plantspot$|lineup|smokeWait|smokeLine|route:)/
};
// (v560) снимок «Отметить момент» восстанавливает и TASK_PROP: в снимке старой версии нового свойства нет — тогда «нет»
function taskProp(tag, prop){ var R = TASK_PROP[prop]; return !!R && R.test(String(tag == null ? "" : tag)); }
// ======================= (v378, М126 этап 6) АРБИТР МЕСТА — одно место выбора задачи для позиции бота =======================
// Раньше у каждой затеи (контакт, размен, подмена, эндгейм, подбор, ожидание у смока, лайнап, ребаланс, проба, перестановка,
// маршрут) был свой «замок» со своим списком «кому можно меня перебить» — списки не сходились, механики перебивали друг друга
// в обход общего порядка (сторож: «перетягивание», «метания»). Теперь одна таблица важности видов задач и одно правило:
//  · новая задача ставится, если она НЕ НИЖЕ текущей (выше — сразу; того же уровня — не раньше POST_DWELL после прошлой смены,
//    защита от дёрганья); НИЖЕ — только когда текущая кончилась или устарела;
//  · текущая жива, пока её механика её подтверждает (вызывает setPost / postKeep не реже TASK_STALE) или пока не истёк её
//    срок удержания (taskKeepUntil — для задач, которые ставятся один раз: контакт, размен, подмена, перестановка, ребаланс);
//  · setPost возвращает true/false: механика, которой отказали, делает своё сама (лайнап — отменяет бросок, ожидание у смока —
//    снимается, подбор — помнит предмет и вернётся). Роль и ситуация в таблицу не входят — они только порождают задачи.
// Порядок и числа — ПРОЕКТНЫЕ (проектное число / порядок; проверка — situations.py: момент и доля переключения у про и у ботов).
var TASK_LEVEL = [   // сверху — важнее; первая подходящая строка
  {lv:12, kind:"приказ песочницы",   re:/^sbGo$/},   // (v536) только в песочнице (sandbox): владелец сказал боту «иди сюда»
  {lv:11, kind:"бомба",              re:/^(flee|defuse|stopplant|antidefuse|plantspot)$/},
  {lv:10, kind:"выжить",             re:/^(save|repos:rlcover$)/},
  {lv:9,  kind:"бой",                re:/^(contact|tradeR$|repos:killmove|repos:finish)/},   // (v469, п.25) добить раненого — тоже бой, контакт его не перебивает
  {lv:8,  kind:"гранаты выхода",     re:/^lineup:exec$/},   // командные гранаты выхода выше fallback/endhunt, ниже боя
  {lv:8,  kind:"ретейк/сбор/ротация",re:/^(retake|gather|rotate$|rotate:|bombwatch|postplant|fetch$)/},
  {lv:7,  kind:"эндгейм/клатч",      re:/^(endhunt|hunt$|clutch)/},   // охота на последних — общий план команды, как и было (замок эндгейма)
  {lv:6,  kind:"перестановка в бою", re:/^(repos|probeHide$|ambush$|backstab$)/},   // (К1/К2, 18.11; v653 Ф4A) засада / заход в спину ниже contact — бой перебивает засаду
  {lv:5,  kind:"команда",            re:/^(fill$|rotateHold|fetchCover|bombEscort|bombWait|coverplant|flank\d$|probeInfo$)/},   // (19.11) проба вглубь CT — её перебивала перестановка на сайте (rebal, 3) через 1,5 с (м3 р7)   // (п.20 владельца 29.10: фланг CT
  // «из-за частого перебивания путей… нет захода в спину» — был уровнем 1, его перебивало и ожидание у дыма) фланг — задача команды
  {lv:4,  kind:"гранаты/ожидания",   re:/^(lineup|smokeWait|smokeLine|utilWait|utilHold|stage[AB]:lu)/},
  {lv:3,  kind:"личная перестановка",re:/^(pickup$|probe|rebal|shift$|earlyPeek|midcover)/},
  {lv:2,  kind:"маршрут",            re:/^route:/},
  {lv:1,  kind:"пост роли",          re:/(?:)/}
];
var TASK_ROUTE_CANCEL = 8;   // задача этого уровня и выше снимает маршрут; ниже (3–7) — пауза, маршрут продолжится после неё
// задача «устарела», если механика не подтверждала её POST_DWELL (1,5 с; то же проектное число, что защита от дёрганья): так
// механика, которая сама колеблется между своими двумя задачами (ротация ↔ держать, ждать гранаты ↔ зачищать), не дёргает
// бота каждые несколько тиков; задача, которую механика сама сняла (clearPost), кончается сразу
var TASK_STALE = 96;   // проектное число (= POST_DWELL)
// срок удержания задач, которые ставятся один раз (числа — те же, что были у замков своих механик). Функция, а не таблица
// функций: снимок «Отметить момент» копирует все глобальные var (structuredClone функций не умеет)
// (D3, F4/У-10) чистый геттер без побочных эффектов; очистка истёкших замков — в taskLocksTick(b)
function taskKeepUntil(b, tag){
  var f = /^(contact|tradeR|fill|repos|rebal)/.exec(String(tag)); if(!f) return 0;
  if(f[1] === "contact") return b._contact && b._contact.lock ? b._contact.until : 0;   // CONTACT_HOLD
  if(f[1] === "tradeR"){ var L = b._tradeLock; return (L && tick < L.until) ? L.until : 0; }
  if(f[1] === "fill"){ var FL = b._fillLock;
    if(!FL || tick >= FL.until || (bomb && bomb.state === "planted") || (FL.team === "T" ? !(teamTac.T && teamTac.T.phase === FL.ph) : !!(teamTac.CT && teamTac.CT.playRetake))) return 0;
    return FL.until; }
  if(f[1] === "repos"){
    var rUntil = typeof intentConstraintUntil === "function" ? intentConstraintUntil(b, "reposHold") : 0;
    if(String(tag) === "repos:rlcover" && b._reloading && b.reloadUntil > tick) return Math.max(rUntil, b.reloadUntil);
    return rUntil;
  }
  var RB = b._rebal;
  return (RB && RB.round === roundNum) ? (RB.until || ((RB.t || tick) + 12*TICK_HZ)) : 0;   // конечный срок ребаланса (не Infinity)
}
function taskLocksTick(b){
  var L = b._tradeLock;
  if(L && tick >= L.until){ knowAvoidPeek(b, L.at, 6); tradeEnd(b); }
  var FL = b._fillLock;
  if(FL && (tick >= FL.until || (bomb && bomb.state === "planted") || (FL.team === "T" ? !(teamTac.T && teamTac.T.phase === FL.ph) : !!(teamTac.CT && teamTac.CT.playRetake)))){
    taskSetFillLock(b, null);
  }
}
// (17.11, перестройка, фаза 3 шаг 3) срок перестановки в бою (repos:*) — у арбитра места: механики не пишут свой замок _reposUntil
// (было 32 места в 8 файлах), а просят taskKeep(b, до_тика, причина); читают — taskKeepUntil(b, "repos"). Причина — b._keepWhy
// (Р3.2 место / ход, 26.11) маршрут (_route) — у хозяина места: снять его снаружи (смена плана IGL, лёрк, стадия, сброс раунда) — только
// так; done: true — стереть отметку «маршрут пройден» (_routeDone), "пройден" — поставить её по снимаемому маршруту. Порядок записей — прежний
function routeDropDo(b, done){
  if(done === "пройден"){ if(b._route) b._routeDone = b._route.key + "|" + roundNum; b._route = null; return; }
  b._route = null; if(done) b._routeDone = null; }
function routeDrop(b, done){ return routeDropDo(b, done); }
function taskKeep(b, until, why){
  if(typeof intentConstraintSet === "function") intentConstraintSet(b, "reposHold", until, why ? { why: String(why) } : null);
  b._keepWhy = why;
}
function setPostRenew(b, why, pt, look, hold, tag){
  if(typeof intentProposeTask === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentProposeTask(b, pt, look, hold, tag, { renew: true, renewWhy: why });
  }
  var kU = typeof intentConstraintUntil === "function" ? intentConstraintUntil(b, "reposHold") : 0;
  taskKeep(b, 0, why);   // _keepWhy — поле показа, ядро его не читает
  var R = setPost(b, pt, look, hold, tag); if(!R.ok) taskKeep(b, kU, why + ": отказ — срок прежней задачи"); return R;
}
function taskTagB(tag){ tag = String(tag); var r = /^repos:\w+/.exec(tag); return r ? r[0] : tag.replace(/[:|].*$/, ""); }
function taskLevel(tag){ tag = String(tag || ""); for(var i=0;i<TASK_LEVEL.length;i++) if(TASK_LEVEL[i].re.test(tag)) return TASK_LEVEL[i].lv; return 1; }
function taskAlive(b){
  var T = b._task;
  if(!T || T.round !== roundNum) return false;
  var ttEp = typeof teamTac !== "undefined" && teamTac[b.team] && teamTac[b.team].planEpoch != null ? teamTac[b.team].planEpoch : null;
  if(T.epoch != null && ttEp != null && T.epoch !== ttEp && taskProp(T.tag, "epochBound")) return false;
  if(b.nadeTask && !b.nadeTask.here && /^(?:lineup\b|stage[AB]:lu$)/.test(String(T.tag || ""))) return true;
  return (tick - T.t <= TASK_STALE || tick < taskKeepUntil(b, T.tag));
}
// можно ли сейчас поставить задачу tag (то же решение, что примет setPost) — для механик, которые решают, затевать ли своё
function taskCanSet(b, tag){
  var D = b._detour;
  if(D && (D.round !== roundNum || tick >= D.until || !b.alive)) D = taskSetDetour(b, null);
  if(D){ if(taskTagB(tag) === D.tb) return true;   // (v518a) отклонение уточняет свою точку
    if(taskLevel(tag) <= D.lv) return false; }      // главная задача ждёт конца отклонения (не перебивает его каждый тик)
  var lv = taskLevel(tag), tb = taskTagB(tag);
  var isLuReq = /^(?:lineup\b|stage[AB]:lu$)/.test(String(tag || ""));
  var isLuPostReq = taskProp(tag, "lineupTask");
  var isProbeReq = /^probe/.test(String(tag || ""));
  if(b.nadeTask && !b.nadeTask.here){
    if(b.nadeTask.from){
      var nadeLv = (b.nadeTask.exec || b.nadeTask.comboId || b.nadeTask.bkey || b.nadeTask.source === "insta") ? 8 : 4;
      if(!isLuPostReq && (lv < nadeLv || isProbeReq)) return false;
    } else if((lv <= 4 && !isLuReq) || isProbeReq) return false;
  }
  var T = b._task; if(!taskAlive(b)) return true;
  if(tb === T.tb) return true;                     // та же задача — уточняет точку
  if(tag === "fetch" && b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId) && T.tag === "lineup:exec"){
    var hasFreeFetchMate = bots.some(function(o){
      return o !== b && o.alive && o.team === b.team && !o.nadeTask && (!o.post || taskLevel(o.post.tag) < 8);
    });
    if(hasFreeFetchMate) return false;
  }
  if(T.t0 === tick){
    var keepExecLineup = /^contact:(swing|hold)$/.test(String(tag)) && !b._sawEnemy &&
      !((b._hitIn || []).some(function(h){ return tick - h[0] < 24; })) &&
      !(b._hurtT != null && tick - b._hurtT < 24) && b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId) &&
      ((b.nadeTask.from ? DM.hypot(b.nadeTask.from.x - b.baseX, b.nadeTask.from.y - b.baseY) : 0) <= 220 || T.tag === "lineup:exec");
    var allowRlSameTick = String(tag) !== "repos:rlcover";
    var bypassDetourPhase = !!(D && D.kind === "pickup" && lv > D.lv && lv >= 8 && T.tb === D.tb);
    var allowSameTick = ((lv >= 11) || (lv === 10 && allowRlSameTick && T.lv < 9)) || bypassDetourPhase ||
      (lv === 9 && T.tb !== "repos:hurt" && (b._sawEnemy || (b._hurtT != null && tick - b._hurtT < 16)) && !keepExecLineup) ||
      (isLuPostReq && b.nadeTask && !b.nadeTask.here);
    if(!allowSameTick) return false;
  }
  if(lv > T.lv){
    if(/^contact:(swing|hold)$/.test(String(tag)) && !b._sawEnemy && !((b._hitIn || []).some(function(h){ return tick - h[0] < 24; })) &&
       !(b._hurtT != null && tick - b._hurtT < 24) && b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId)){
      var dExFrom = b.nadeTask.from ? DM.hypot(b.nadeTask.from.x - b.baseX, b.nadeTask.from.y - b.baseY) : 0;
      if(dExFrom <= 220 || T.tag === "lineup:exec") return false;
    }
    return true;
  }
  if((b.nadeTask && !b.nadeTask.here) || /^(?:lineup\b|stage[AB]:lu$)/.test(String(T.tag || ""))){
    var sameGroup = tb === T.tb || (b.nadeTask && isLuReq);
    if((lv <= 4 || isProbeReq) && !sameGroup) return false;
  }
  if(lv < T.lv) return false;                      // ниже — ждёт, пока текущая кончится
  var emOv = (b._sawEnemy || (b._hurtT != null && tick - b._hurtT < 16)) &&
    (/^repos:(hurt|lowhp|reload|matedown|cover)/.test(tag) || /^contact/.test(tag) || taskProp(tag, "saveTask"));
  if(emOv) return true;
  return tick - T.t0 >= POST_DWELL;                // того же уровня — не раньше POST_DWELL (защита от дёрганья)
}
// ---- (v518a, пак владельца 09.11, docs/reports/ARCH_ROOT_CAUSES_2026-11-09.md п.1) ОТКЛОНЕНИЕ С ВОЗВРАТОМ — одно место ----
// Помочь своему в бою, подобрать оружие по пути, уйти от урона — не задача-соперник по лестнице TASK_LEVEL (там помощь 6 и подбор 3 проигрывали
// пост-планту 8, ретейку 8, охоте 7, сейву 10 всегда — «смотрит, но не идёт», «прошёл мимо калаша»), а короткое отклонение от главной задачи:
// можно, если главная задача это время терпит (taskSlackSec), и не дольше DETOUR_MAX; пока идёт — главная задача его не перебивает (taskCanSet),
// кончилось (срок / механика сняла точку) — главная задача ставит свою точку снова, путь — от того места, где бот сейчас.
// Нельзя: ставит / дефузит, задача «бомба» (уровень 11); помогать в бою — и на сейве (сейв от боя и уходит).
var DETOUR_MAX = {help: 4, pickup: 3, hurt: 3.5, seek: 4};   // (v547) seek — как help   // с — проектные числа (первые кандидаты на замену данными)
// сколько секунд главная задача бота может подождать: CT с бомбой на карте — запас до «не успею дефузнуть» (3 с — как contactCritical);
// T на пост-планте — 0, если дефузят (анти-дефуз важнее); CT на сейве — до «не успею уйти от взрыва к своей точке сейва»; остальное — не срочно
function taskSlackSec(b){
  if(!bomb || bomb.state !== "planted") return Infinity;
  var left = bombTimeLeftTicks()/TICK_HZ;
  if(b.team === "T") return tDefuseKnow(bots.filter(function(o){ return o.alive && o.team === "T"; })).on ? 0 : Infinity;   // (изоляция, 27.11) дефуз — по знанию команды T (звук, колл, видят дефузера), как в tBrainPostplant, не по истине
  if(teamTac.CT && teamTac.CT.saving) return b._saveSpot ? left - evalTravel(b, b._saveSpot, {padSec: 2}).sec : left - 4;
  return left - defuseEta(b) - 3;
}
// можно ли отклониться (cost — сколько секунд отнимет отклонение от главной задачи)
function detourOk(b, kind, cost){
  if(!b.alive || b.planting || b.defusing) return false;
  if(kind !== "hurt" && taskAlive(b) && b._task.t0 === tick) return false;
  if(b._detour && b._detour.round === roundNum && tick < b._detour.until) return false;   // одно отклонение за раз
  var lv = taskAlive(b) ? b._task.lv : 1;
  // (v560, В101) несёт бомбу на точку планта (ещё не ставит), по нему стреляют — шаг за укрытие задача терпит (время — taskSlackSec ниже)
  var plantGo = kind === "hurt" && taskAlive(b) && taskProp(b._task.tag, "plantSpot");
  if((lv >= 11 && !plantGo) || ((kind === "help" || kind === "seek") && lv >= 10)) return false;
  // (v547, ответ владельца 10.11: «T на пост-планте незачем искать дуэли — сидит, ждёт; дефузят — идёт сбивать») выйти на врага самому — не T
  // с поставленной бомбой (сбить дефуз — задача «бомба», уровень 11, сама)
  if(kind === "seek" && b.team === "T" && bomb && bomb.state === "planted") return false;
  cost = cost || 0;
  // (v530, отметка владельца 10.11 «убил, мог подобрать оружие, но ушёл»: сейв с пистолетом, AK в 96 px в стороне от пути — крюк 3,3 с > 3 с)
  // на сейве цель — унести оружие в следующий раунд: подбор лучшего — сама цель, а не отвлечение; предел крюка — только время (taskSlackSec)
  var maxC = (kind === "pickup" && taskAlive(b) && taskProp(b._task.tag, "saveTask")) ? Infinity : DETOUR_MAX[kind];
  return cost <= maxC && cost + (kind === "pickup" ? 0.5 : CONTACT_HOLD) <= taskSlackSec(b);
}
// (v547, владелец 10.11: «в ретейке, пост-планте, сейве, охоте боты игнорируют многое, им запрещается что-либо делать — помогать, подбирать,
// даже когда есть возможность») короткое действие задачи ниже фазы (уровни 3–6) при задаче фазы (7–10) — отклонение, а не отказ: вид
// отклонения по свойству задачи (TASK_PROP: detourSelf / detourHelp / detourSeek); null — отказ, как раньше
function taskDetourKind(b, tag){
  if(!taskAlive(b) || b._task.lv < 7 || b._task.lv > 10 || taskLevel(tag) > 6) return null;
  return taskProp(tag, "detourSelf") ? "hurt" : taskProp(tag, "detourHelp") ? "help" : taskProp(tag, "detourSeek") ? "seek" : null;
}
// можно ли затеять задачу tag (сразу или отклонением) — для механик, которые решают, затевать ли своё, до setPost
function taskCanTry(b, tag){ if(taskCanSet(b, tag)) return true; var dk = taskDetourKind(b, tag); return !!dk && detourOk(b, dk, 0); }
// начать отклонение: задача tag на sec секунд, главная задача (её уровень) ждёт
function detourStart(b, kind, tag, sec){
  var lv = taskAlive(b) ? b._task.lv : 1;
  var prevLv = (b._detour && b._detour.round === roundNum && tick < b._detour.until) ? (b._detour.lv || 1) : 1;
  taskSetDetour(b, {kind:kind, tb:taskTagB(tag), lv:Math.max(lv, prevLv, taskLevel(tag)), until: tick + Math.round(sec*TICK_HZ), round:roundNum});
}
// механика держит свою текущую задачу (пост не меняется — подтвердить, что затея ещё идёт)
function postKeep(b){ if(b.post && b._task && b._task.tag === b.post.tag) b._task.t = tick; }
var POST_DWELL = 96;   // (v375) 1,5 с — проектное число
// (v547, владелец 10.11, отметка «поставил ему точку, он не дошёл и перестал идти»: «дошёл» засчитывалось в 34 px (≈ 85 ед. игры) от точки —
// бот вставал раньше точки, приказ песочницы снимался) «дошёл» — в самой точке (≈ 20 ед. игры, меньше ширины игрока); точка, до которой
// не дойти (в углу, за краем), — как раньше: не приближается 1,4 с — встал (arriveNear). Было 34 (у места про — 9) — проектное число
var POST_ARRIVE = 8;
// (19.11) «точное место» — спрашивать таблицу свойств (taskProp): копия списка в переменной попадала в снимок и со старого снимка была старой
var POST_VIEW_R = 120, POST_VIEW = {k: null, m: {}};   // px — насколько можно сдвинуть пост ради обзора (проектное число)
function postViewReset(){ POST_VIEW = {k: null, m: {}}; }
function postSpotValid3D(pt, look, botZ){
  if(!pt || !look) return true;
  if(insideSolidWall(pt.x, pt.y)) return false;
  var u2px = typeof PX_UNITS === "number" && PX_UNITS > 0 ? (1 / PX_UNITS) : 0.4;
  var pz = (pt.z != null ? pt.z : visFloorAt(pt.x, pt.y, botZ)) + VIS_EYE.stand;
  var ang0 = DM.atan2(look.y - pt.y, look.x - pt.x);
  var distL = DM.hypot(look.x - pt.x, look.y - pt.y);
  if(distL < 1) return true;
  var dCenter = Math.min(distL * 0.75, 72), dSide = Math.min(distL * 0.65, 60), dFan = Math.min(distL * 0.75, 160 * u2px);
  if(!visLine(pt.x, pt.y, pz, pt.x + DM.cos(ang0)*dCenter, pt.y + DM.sin(ang0)*dCenter, pz, false)) return false;
  var sideOk = visLine(pt.x, pt.y, pz, pt.x + DM.cos(ang0 - 0.21)*dSide, pt.y + DM.sin(ang0 - 0.21)*dSide, pz, false) ||
               visLine(pt.x, pt.y, pz, pt.x + DM.cos(ang0 + 0.21)*dSide, pt.y + DM.sin(ang0 + 0.21)*dSide, pz, false);
  if(!sideOk) return false;
  var rays = [-24, -12, 0, 12, 24], openN = 0;
  for(var i = 0; i < rays.length; i++){
    var a = ang0 + rays[i] * Math.PI / 180;
    if(visLine(pt.x, pt.y, pz, pt.x + DM.cos(a)*dFan, pt.y + DM.sin(a)*dFan, pz, false)) openN++;
  }
  return openN >= 3;
}
function postViewPoint(pt, look){
  var kk = matchNum+":"+roundNum; if(POST_VIEW.k !== kk){ POST_VIEW.k = kk; POST_VIEW.m = {}; }
  var key = Math.round(pt.x/4)+","+Math.round(pt.y/4)+(pt.z!=null?":"+Math.round(pt.z/16):"")+">"+Math.round(look.x/8)+","+Math.round(look.y/8)+(look.z!=null?":"+Math.round(look.z/16):"");
  if(key in POST_VIEW.m) return POST_VIEW.m[key];
  var a0 = navAt(pt.x, pt.y, pt.z), best = null, bd = 1e9;
  var baseZ = pt.z != null ? pt.z : (a0 ? a0.z : visFloorAt(pt.x, pt.y, 0));
  var rings = [18, 30, 42];
  for(var ri = 0; ri < rings.length && !best; ri++){
    var rRing = rings[ri];
    for(var ai = 0; ai < 8; ai++){
      var an = ai * Math.PI / 4, rx = pt.x + DM.cos(an)*rRing, ry = pt.y + DM.sin(an)*rRing;
      if(insideSolidWall(rx, ry)) continue;
      var rz = visFloorAt(rx, ry, baseZ), ar = navAt(rx, ry, rz);
      if(!ar || !navSameFloorZ(ar.z, baseZ, JUMP_UP)) continue;
      var rzUse = navFloorZ(ar, rx, ry);
      if(!hasLOS(rx, ry, look.x, look.y, rzUse, look.z)) continue;
      if(!postSpotValid3D({x: rx, y: ry, z: rzUse}, look, rzUse)) continue;
      var dR = DM.hypot(rx - pt.x, ry - pt.y);
      if(dR < bd){ best = {x: rx, y: ry, z: rzUse}; bd = dR; }
    }
  }
  if(best) return (POST_VIEW.m[key] = best);
  NAVAREAS.forEach(function(z){
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z), cz = navFloorZ(z, c.x, c.y), d = DM.hypot(c.x-pt.x, c.y-pt.y); if(d > POST_VIEW_R || d >= bd || insideSolidWall(c.x, c.y)) return;
    var a = navAt(c.x, c.y, cz); if(!a || (a0 && !navSameFloorZ(a.z, a0.z, JUMP_UP))) return;
    if(!hasLOS(c.x, c.y, look.x, look.y, cz, look.z) || !postSpotValid3D({x: c.x, y: c.y, z: cz}, look, cz)) return;
    best = {x: c.x, y: c.y, z: cz}; bd = d; });
  return (POST_VIEW.m[key] = best);
}
var OWN_LINE_GAP = 150, OWN_LINE_RINGS = [90, 130, 170, 210, 260, 310];   // (v570) проектные числа: «своя линия» ≈ 150 px (375 ед.), искать — до ~310 (рядом с сайтом)
// (v570, прогон 221: со «своей линией» Ancient «в зоне взрыва» 8 → 24 — сейв CT и бегущие от бомбы T: раздвигание сдвигало их точку, в том
// числе к бомбе, в радиус взрыва) раздвигание не ставит туда, где взрыв опаснее, чем в точке задачи (бомба стоит)
// (изоляция, 27.11; найдено метаморфной парой c4move, Mirage м13) урон взрыва — от бомбы по знанию бота (bombKnownFor: T — своя, CT — ctBombPos),
// а не от настоящей: было — раздвигание поста CT уводило точку от невидимой бомбы
function spreadBlast(b, x0, y0, x1, y1){ var BK = bomb && bomb.state === "planted" ? bombKnownFor(b) : null;
  return !!BK && bombDamageAt(x1, y1, BK) > bombDamageAt(x0, y0, BK); }
var SPREAD_RINGS = [80, 110, 145, 180];   // (v570) проектные числа: шаг ≈ «личное место» 70 + 10; дальше 180 — уже другое место, а не «рядом»
var SPREAD_DIRS = [Math.PI/2, -Math.PI/2, Math.PI*0.75, -Math.PI*0.75, Math.PI/4, -Math.PI/4, Math.PI, 0];
// (v570) точка, которую задача дала посту (до раздвигания и сдвига к виду): «тот же ли пост» сверять с ней, а не со сдвинутым местом —
// иначе сдвинутый пост «далеко» от точки задачи всегда, и задача ставит его заново каждый тик (340 опорник v280, 170 раш / прикрытие)
function postSrc(b){ return b.post ? (b.post.src || b.post) : null; }
function setPostDo(b, pt, look, hold, tag, spreadIdx){
  var pt0 = pt;   // (v570) точка, как её дала задача (до сдвигов ниже) — у поста src: задача сверяет своё место с ней, а не со сдвинутым
  // сменил позицию после фрага/смока — роль в этом раунде ставит его на новую точку, пока не рассеялся смок
  if(b._hs && b._hs.round === roundNum && b._hs.tag === tag && (!b._hs.smokeUntil || tick <= b._hs.smokeUntil) && pt && DM.hypot(pt.x-b._hs.pt.x, pt.y-b._hs.pt.y) < 320) pt = b._hs.pt;
  var lv = taskLevel(tag);
  if(!pt) return {ok: false, why: "нет точки", lv: lv};
  // маршрут раша — путь к посту роли: пост роли, пока маршрут не пройден, становится его концом (R.want); задача уровня
  // TASK_ROUTE_CANCEL и выше (и у CT — поставленная бомба) маршрут снимает; задачи между ними — пауза маршрута (v349)
  if(b._route && lv !== 2){
    var R = b._route;
    if(lv >= TASK_ROUTE_CANCEL || (bomb && bomb.state === "planted" && b.team === "CT")) b._route = null;
    else if(lv === 1 && R.idx < R.pts.length){
      R.want = [pt, look, hold, tag, spreadIdx];
      var cp = R.pts[R.idx], nx = R.pts[R.idx+1] || pt;
      var rrR = setPostDo(b, cp, nx, true, "route:"+R.names[Math.min(R.idx, R.names.length-1)]);
      return {ok: rrR.ok, why: "маршрут раша: пост — точка маршрута", lv: rrR.lv != null ? rrR.lv : lv};
    }
  }
  if(lv === 1 && !/^after:/.test(String(tag))){ var AF = afterTaskPick(b, pt); if(AF){ var rrA = setPostDo(b, AF.pt, AF.look, true, "after:hold"); return {ok: rrA.ok, why: "после задачи: держать место", lv: rrA.lv != null ? rrA.lv : lv}; } }
  if(!taskCanSet(b, tag)){ var dk = taskDetourKind(b, tag);   // (v547) задача фазы — не отказ, а отклонение, если она терпит это время
    if(!dk || !pt || !detourOk(b, dk, evalTravel(b, pt).sec)) return {ok: false, why: dk ? "отклонение не успевает" : "занято задачей уровня не ниже", lv: lv};
    detourStart(b, dk, tag, DETOUR_MAX[dk]); }
  var tagB = taskTagB(tag);
  var isLuStage = /:lu$/.test(String(tag || ""));
  var psn = (hold && pt && !taskProp(tag, "lineupTask") && !isLuStage) ? proSnap(b, pt, look, tag) : null;
  // (v520, отметки владельца 09.11 м200 р1/р3: мидер у Window и NiKo у Hole — точку уводило к месту про, откуда не видно того, что держит пост:
  // (824,857) → (838,867), Mid виден → не виден) место про — только если оттуда точка взгляда поста видна не хуже, чем с выбранной
  if(psn && look){
    var ptxZ = pt.z != null ? pt.z : visFloorAt(pt.x, pt.y, b.z);
    var psnZ = psn.pt.z != null ? psn.pt.z : visFloorAt(psn.pt.x, psn.pt.y, ptxZ);
    var lkZ0 = look.z != null ? look.z : visFloorAt(look.x, look.y, ptxZ);
    if((hasLOS(pt.x, pt.y, look.x, look.y, ptxZ, lkZ0) && !hasLOS(psn.pt.x, psn.pt.y, look.x, look.y, psnZ, lkZ0)) ||
       (postSpotValid3D({x: pt.x, y: pt.y, z: ptxZ}, look, b.z) && !postSpotValid3D({x: psn.pt.x, y: psn.pt.y, z: psnZ}, look, b.z))){
      psn = null;
    }
  }
  if(psn){ pt = psn.pt; spreadIdx = 0; }
  // (владелец 18.11: «чинить механику целиком») место про (из демок: пост-плант, места CT — pt0.pro; привязка к месту про — psn) — точное: сдвиги
  // «ради обзора» и «от своего» его не трогают (кто где стоит — решает раздача мест про). Было: только пост-плант (тег postplant:pro)
  var exact = taskProp(tag, "exactSpot") || isLuStage || !!(pt0 && pt0.pro) || !!psn;
  // (00_PLAN п.3а, 05.11, прогон 173: Mirage — «держать бомбу» / «мало HP» у Vent на (845, 807), за краем пола, — бот упирался или его
  // переносило по кругу) точка поста — на полу: вне навмеша — ближайшая точка ближайшего участка (в 40 ед., как перенос navSnap)
  if(pt && !navAt(pt.x, pt.y, pt.z)){
    var zRefP = pt.z != null ? pt.z : b.z, keepWallLu = false;
    if(taskProp(tag, "lineupTask")){
      var naLu = navFloorNear(pt.x, pt.y, 16, function(a){ return zRefP == null || navSameFloorZ(a.z, zRefP, JUMP_UP); });
      var m3Lu = typeof m3 === "function" ? m3() : null;
      var fzG = (m3Lu && typeof m3FloorAt === "function") ? m3FloorAt(m3Lu, pt.x, pt.y, zRefP) : null;
      if(naLu && fzG != null && navSameFloorZ(fzG, navFloorZ(naLu, pt.x, pt.y), STEP_UP_Z)){
        keepWallLu = true;
        pt = Object.assign({}, pt, {z: pt.z != null ? pt.z : fzG});
      }
    }
    if(!keepWallLu){
      var naP = navFloorNear(pt.x, pt.y, 40, function(a){ return b.z == null || Math.abs(a.z - b.z) <= JUMP_UP; });
      if(naP){ var cqP = navClampInto(naP, pt.x, pt.y); pt = Object.assign({}, pt, {x:cqP.x, y:cqP.y, z:navFloorZ(naP, cqP.x, cqP.y)}); }
    }
  }
  // (v520, отметки владельца 09.11 м200 р1/р3 и вопрос владельца «справится ли правка на другой карте»: точку поста выбирают пять мест — раскладка
  // CT, ветка мида, «держать район», место про, раздвигание — и ни одно не обязано проверять главное: видно ли с точки то, ради чего пост.
  // Мидер вставал за стену Window, NiKo — в Hole, откуда Top Mid не виден) одно место для всех: пост с точкой взгляда, откуда её не видно, —
  // на ближайшую точку рядом (≤ POST_VIEW_R, тот же этаж), откуда видно; нет такой — как выбрано. Точные места (бомба, лайнап, подбор,
  // маршрут) — как есть
  var checkView = hold && look && pt && !taskProp(tag, "lineupTask") && !isLuStage && !/^(plantspot|defuse|route:)/.test(String(tag));
  if(checkView && ((!exact && !hasLOS(pt.x, pt.y, look.x, look.y, pt.z, look.z)) || !postSpotValid3D(pt, look, b.z))){ var pv = postViewPoint(pt, look); if(pv) pt = Object.assign({}, pt, {x:pv.x, y:pv.y, z:pv.z}); }
  // (v583a, шаг 2, «прыгающие посты»: 80 эпизодов на 4 матча, 61 — та же задача и та же точка задачи, место сдвигалось само) пост — это
  // задача и её точка (pt0), а не итоговое место: итоговое сдвигают взгляд (место про, «откуда видно точку взгляда»), и каждый новый взгляд
  // давал «новый пост» — бот перебегал. Живой игрок, получив тот же приказ, остаётся на месте и только поворачивает голову; переставляется,
  // если туда встал свой (ниже, v570). Проверено 17.11: «остаться, только если с места видна точка взгляда» — прыжков 37 вместо 19:
  // точка взгляда таких задач (сигнал команды) часто не видна ни с какого места, и каждое её обновление снова двигало бота
  if(b._detour && tagB !== b._detour.tb) taskSetDetour(b, null);
  var id = tag + "|" + Math.round(pt0.x) + "," + Math.round(pt0.y);
  var epT = (typeof teamTac !== "undefined" && teamTac[b.team] && teamTac[b.team].planEpoch != null) ? teamTac[b.team].planEpoch : null;
  if(!b._task || b._task.tb !== tagB || b._task.round !== roundNum || !taskAlive(b)) b._task = {tag:String(tag), tb:tagB, lv:lv, t0:tick, t:tick, round:roundNum, epoch:epT};
  else { b._task.t = tick; b._task.tag = String(tag); b._task["epoch"] = epT; }
  // (v260, В3) та же точка и задача — путь не сбрасываем, но новое направление взгляда принимаем
  // (v570) та же точка — пост держится, но если после сдвига туда же встал свой (его пост поставлен позже — сдвиг считался без него), один
  // из двоих (у кого id больше) считает место заново: было — двое CT на охоте в одной точке (1026, 1493) до конца раунда
  var strictPin = !!(taskProp(tag, "lineupTask") || isLuStage || /^(plantspot|defuse|route:|boost)/.test(String(tag)) || b._boost);
  var exactStack = function(px, py, pz, checkIdOrder){
    return bots.some(function(o){
      if(o === b || !o.alive || o.team !== b.team || !o.post) return false;
      if(checkIdOrder && !(o.id < b.id)) return false;
      var oz = o.post.z != null ? o.post.z : o.z;
      if(pz != null && oz != null && !navSameFloorZ(pz, oz, 36)) return false;
      return DM.hypot(o.post.x - px, o.post.y - py) < 28;
    });
  };
  var ownL = hold && taskProp(String(tag), "ownLine") && !exact;
  if(b.post && b.post.id === id && !(ownL && bots.some(function(o){ return o !== b && o.alive && o.team === b.team && o.id < b.id && o.post && DM.hypot(o.post.x-b.post.x, o.post.y-b.post.y) < SPOT_PERSONAL; })) && !(exact && !strictPin && exactStack(b.post.x, b.post.y, b.post.z, true))){
    b.post.look = look || null;
    if(ownL && typeof teamClaimPosition === "function") teamClaimPosition(b, b.post, tag);
    if(taskProp(tag, "noNadeTask") && (b.nadeTask || (b.nadeQueue && b.nadeQueue.length)) && typeof nadeCancel === "function"){
      intentCancelNade(b, "перебито задачей " + tag);
    }
    return {ok: true, why: "тот же пост: новый взгляд", lv: lv};
  }
  var x = pt.x, y = pt.y;
  var v3dOk = checkView && postSpotValid3D(pt, look, b.z);
  // (v370, владелец: «не стоят в толпе») точка, где уже стоит / куда идёт свой (≤ SPOT_PERSONAL), — встаём рядом поперёк взгляда,
  // а не в него. Одно место для всех постов (было: раздвиг на 22 ед. только по spreadIdx). Точные места (бомба, лайнап, подбор) — как есть
  // (v373, отметка владельца: donk стоял на спавне T весь раунд) точка маршрута — не место, где стоять: маршрут засчитывает её, когда
  // бот ближе 70, а сдвиг на 80 не давал дойти — маршрут вставал. Точки маршрута не сдвигаются
  // (v570) держит угол (ownLine) — сначала место не ближе OWN_LINE_GAP к своим, кто держит (кроссфайер, а не плечом к плечу), кольцами
  // дальше — до OWN_LINE_RINGS (за краем сайта — тоже: место рядом, откуда виден тот же угол); нет такого — как было (личное место 70)
  if(ownL && spotTaken(b, {x:x, y:y}, "line")){
    var pzA = pt.z != null ? pt.z : visFloorAt(x, y, b.z);
    var lkZA = look ? (look.z != null ? look.z : visFloorAt(look.x, look.y, pzA)) : pzA;
    var la1 = look ? DM.atan2(look.y-y, look.x-x) : 0, xa = x, ya = y, losA = look && hasLOS(xa, ya, look.x, look.y, pzA, lkZA), got = false;
    // (v570, прогон 221: со «своей линией» Ancient wait 33 → 42 — точки дефолта T уезжали до 310 из своих зон, группа собиралась дольше)
    // дальше первого кольца — только в той же зоне карты (место из демок про — зона), а не через полкарты
    var zA = zoneIdAt(xa, ya);
    OWN_LINE_RINGS.some(function(r){ return SPREAD_DIRS.some(function(da){
      var nx = xa + DM.cos(la1+da)*r, ny = ya + DM.sin(la1+da)*r;
      if(insideSolidWall(nx, ny) || segCrossesManualWalls(xa, ya, nx, ny) || !navAt(nx, ny) || spotTaken(b, {x:nx, y:ny}, "line") || spotTaken(b, {x:nx, y:ny}, "post")) return false;
      if(r > OWN_LINE_RINGS[0] && zA != null && zoneIdAt(nx, ny) !== zA) return false;
      if(spreadBlast(b, xa, ya, nx, ny)) return false;
      var nzA = visFloorAt(nx, ny, pzA);
      if(!hasLOS(xa, ya, nx, ny, pzA, nzA)) return false;
      if(losA && !hasLOS(nx, ny, look.x, look.y, nzA, lkZA)) return false;
      if(v3dOk && !postSpotValid3D({x:nx, y:ny, z:nzA}, look, nzA)) return false;
      x = nx; y = ny; got = true; return true; }); });
  }
  // (v570) держит угол — точку не сдвигает свой, который сейчас проходит мимо (было: точку пост-планта, выбранную в 161 ед. от соседа, сдвигало
  // на 80 к нему — соседи сходились до 81 ед.): только места своих, кто держит (spotTaken «line»); их нет рядом / уже сдвинута — личное место
  if((spreadIdx || (ownL ? !got && spotTaken(b, {x:x, y:y}, "line") && spotTaken(b, {x:x, y:y}, "post") : spotTaken(b, {x:x, y:y}))) && !exact){
    // (v570, отметки владельца м1 р3 15,7 с и р4 57,3 с: «все по 1-3-1 стоят в одной точке», «слишком кучно стоят снова») — было: только
    // 4 точки на 80 ед.; в тесном месте все 4 заняты / за стеной — бот вставал прямо в точку своего (двое CT в (1014, 1577)). Теперь — кольца
    // дальше (до SPREAD_MAX), сначала поперёк взгляда; та же проверка: пол, без стены, не занято, виден прежний пост, обзор не отнимается
    var pz0 = pt.z != null ? pt.z : visFloorAt(x, y, b.z);
    var lkZ0p = look ? (look.z != null ? look.z : visFloorAt(look.x, look.y, pz0)) : pz0;
    var la = look ? DM.atan2(look.y-y, look.x-x) : 0, x0 = x, y0 = y, losPost = look && hasLOS(x0, y0, look.x, look.y, pz0, lkZ0p);
    SPREAD_RINGS.some(function(r){ return SPREAD_DIRS.some(function(da){
      var nx = x0 + DM.cos(la+da)*r, ny = y0 + DM.sin(la+da)*r;
      if(insideSolidWall(nx, ny) || segCrossesManualWalls(x0, y0, nx, ny) || !navAt(nx, ny) || spotTaken(b, {x:nx, y:ny}) || spreadBlast(b, x0, y0, nx, ny)) return false;
      var nz0 = visFloorAt(nx, ny, pz0);
      if(r > SPOT_PERSONAL+10 && !hasLOS(x0, y0, nx, ny, pz0, nz0)) return false;   // дальше одного шага — та же комната, а не за углом
      if(losPost && !hasLOS(nx, ny, look.x, look.y, nz0, lkZ0p)) return false;   // (v520) раздвигание не отнимает обзор поста
      if(v3dOk && !postSpotValid3D({x:nx, y:ny, z:nz0}, look, nz0)) return false;
      x = nx; y = ny; return true; }); });
  }
  if(exact && !strictPin){
    var pzEx = pt.z != null ? pt.z : visFloorAt(x, y, b.z);
    if(exactStack(x, y, pzEx, false)){
      var laEx = look ? DM.atan2(look.y - y, look.x - x) : 0, xEx = x, yEx = y;
      var lkZEx = look ? (look.z != null ? look.z : visFloorAt(look.x, look.y, pzEx)) : pzEx;
      var losEx = look && hasLOS(xEx, yEx, look.x, look.y, pzEx, lkZEx);
      [36, 52, 72].some(function(r){ return SPREAD_DIRS.some(function(da){
        var nx = xEx + DM.cos(laEx + da)*r, ny = yEx + DM.sin(laEx + da)*r;
        if(insideSolidWall(nx, ny) || segCrossesManualWalls(xEx, yEx, nx, ny) || !navAt(nx, ny)) return false;
        var nzEx = visFloorAt(nx, ny, pzEx);
        if(!navSameFloorZ(pzEx, nzEx, 36) || exactStack(nx, ny, nzEx, false)) return false;
        if(!hasLOS(xEx, yEx, nx, ny, pzEx, nzEx)) return false;
        if(losEx && !hasLOS(nx, ny, look.x, look.y, nzEx, lkZEx)) return false;
        if(v3dOk && !postSpotValid3D({x:nx, y:ny, z:nzEx}, look, nzEx)) return false;
        x = nx; y = ny; return true;
      }); });
    }
  }
  // (v570) пересчёт того же поста (свой встал рядом) дал то же место — пост и путь не трогаем (иначе путь сбрасывался бы каждый тик)
  if(b.post && b.post.id === id && DM.hypot(b.post.x-x, b.post.y-y) < 2){ b.post.look = look || null; return {ok: true, why: "тот же пост: новый взгляд", lv: lv}; }
  (b._postSets || (b._postSets = [])).push(tick); if(b._postSets.length > 12) b._postSets.shift();   // (v570) диагностика для 545 (игра не читает)
  var pz;
  if(pt.z != null && x === pt.x && y === pt.y){
    pz = pt.z;
  } else {
    var zHint = pt.z != null ? pt.z : (pt0 && pt0.z != null ? pt0.z : null);
    var naZ = zHint != null ? navAt(x, y, zHint) : null;
    pz = naZ ? navFloorZ(naZ, x, y) : navOnlyZ(x, y);
  }
  b.post = {id:id, x:x, y:y, z:pz, look:look||null, hold:hold, tag:tag, src:{x:pt0.x, y:pt0.y}};   // (v546) z — высота точки, если задана, или пол точки, если он там один (ящик); иначе null
  if(psn) b.post.pro = psn.sp;
  if(hold && taskProp(tag, "ownLine") && typeof teamClaimPosition === "function") teamClaimPosition(b, b.post, tag);
  taskSetAtPost(b, false);
  if(b.state === "patrol"){ intentProposeMove(b, [], "post", 0); }
  if(taskProp(tag, "noNadeTask") && (b.nadeTask || (b.nadeQueue && b.nadeQueue.length)) && typeof nadeCancel === "function"){
    intentCancelNade(b, "перебито задачей " + tag);
  }
  return {ok: true, why: "поставлен", lv: lv};
}
// (17.11, перестройка — модули) запись в журнал решений (trace) — здесь, у хозяина (было: 645 подменял функцию обёрткой)
// (владелец 18.11 м1 р2: «опять не дошёл до пробы»; «чинить механику целиком») срок задачи «дойти и сделать» — одно место: от расчётного прихода
// (путь по навмешу / скорость по режиму: шагом — WALK_SPEED_FRAC), а не от выдачи. Было: у пробы T — так (Г3, 04.11), у пробы CT (8 с от выдачи)
// и выхода на контакт — нет: на полпути задача истекала
// (владелец 18.11: «пробы не надо отменять за какое-то время») идёт ли бот к точке задачи: за последние TASK_STUCK_SEC с путь до неё стал короче
// лучшего замера хотя бы на 10 ед. (проектные числа: 3 с — обход, лестница, подъём; 10 ед. — шаг). Одно место для задач «дойти и посмотреть»
// (проба T, проверка CT): снимается не по часам, а тот, кто не идёт (застрял / стоит). R — запись задачи (лучший замер); путь — раз в секунду
var TASK_STUCK_SEC = 3;
function taskWalkOn(b, pt, R){
  if(!R.prT || tick - R.prT >= TICK_HZ){ var d = pathLenTo(b, pt.x, pt.y); R.prT = tick;
    if(R.prD == null || d < R.prD - 10){ R.prD = d; R.prBest = tick; } }
  return tick - (R.prBest || tick) < TASK_STUCK_SEC*TICK_HZ;
}
function taskDeadline(b, pt, holdSec, walking){
  return tick + Math.ceil(evalTravel(b, pt, {mode: walking ? "walk" : "run", padSec: holdSec}).ticks);
}
// (Р3.2, канал «место», шаг 1) хозяин места отвечает результатом: {ok, why — почему так (отказ арбитра, маршрут, тот же пост, поставлен),
// lv — уровень задачи}; setPost — прежний ответ да / нет для всех старых вызовов (переходник до конца этапа); события setPost — как были
// (Р3.2 место ш.3, Р-7, 26.11) заявка на место — ответ хозяина целиком: {ok, why, lv} (было: да / нет, полный ответ — у setPostR)
function setPost(b, pt, look, hold, tag, spreadIdx){
  if(typeof intentProposeTask === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentProposeTask(b, pt, look, hold, tag, spreadIdx);
  }
  var _ev = simEvIn("setPost", arguments);
  var was = b && b.post ? b.post.tag : null, R = b ? setPostDo.apply(this, arguments) : {ok: setPostDo.apply(this, arguments), why: "нет бота"}, r = R.ok;
  if(!b){ simEvOut(_ev, r); return R; }
  var cur = b._task ? " (уровень " + b._task.lv + ")" : "";
  var actualTag = b.post ? b.post.tag : tag;
  if(r && actualTag !== was) dlog(b, "место", "задача «" + actualTag + "»" + cur + (was ? " вместо «" + was + "»" : "") + " — " + (pt ? calloutName(pt.x, pt.y) : "без точки"));
  else if(!r){ var busy = String(b._task ? b._task.tag : (b.post && b.post.tag));
    dlog(b, "место", "отказ «" + tag + "»: занят «" + busy + "»" + cur, undefined, /^[^»]+$/.test(String(tag)) && /^[^»]+$/.test(busy) ? {ask: String(tag), busy: busy} : null); }
  // (Р3.3) ответ арбитра на заявку — отдельный ключ следа (_dlogA): тексты _dlog читает счёт ошибок движения (problem-watch), их не трогать
  if(!r || actualTag !== was) dlog(b, "арбитр", "заявка «" + tag + "» ур. " + R.lv + ": " + (r ? "да" : "нет") + " — " + (R.why || "?"), "_dlogA");
  if(typeof intentShadowRecord === "function" && INTENT_MODE === "shadow"){
    intentShadowRecord(b, "task", String(tag), R.lv != null ? R.lv : 1, "legacy:setPost", !!r, R.why);
  }
  if(DLOG.dec && DLOG.dec.on && DLOG.decTask) DLOG.decTask(b, was, tag, R, "setPost");
  simEvOut(_ev, r); simEvOut(simEvIn("setPostResult", [b,tag,R])); return R;
}
// (5) после временной задачи (ответ владельца 04.11, `docs/tasks/OWNER_ANSWERS_2026-11-04.md`): не «вернуться на пост», а оценить. Ушёл
// по бою (контакт, перестановка в бою — уровни 9 и 6), задача кончилась, роль зовёт на пост: если враг, известный команде (за SITE_SEEN_SEC),
// простреливает пост, а место, где бот сейчас, — нет, угроза осталась: остаётся, где стоит, смотрит на врага; инфа устарела / враг ушёл —
// назад на пост. На посту свой — пост сдвигается рядом (spotTaken в setPost), команда ротирует — роль даёт новый пост (сама)
function afterTaskPick(b, pt){
  var T = b._task;
  if(T && T.round === roundNum && (T.lv === 9 || T.lv === 6) && !taskAlive(b)) b._aft = {round:roundNum, x:b.baseX, y:b.baseY};
  var A = b._aft; if(!A || A.round !== roundNum || !pt) return null;
  var BL = kvLast(b.team), foe = b.team === "T" ? "CT" : "T", th = null;
  var ptZ5 = pt.z != null ? pt.z : visFloorAt(pt.x, pt.y, b.z), aZ5 = visFloorAt(A.x, A.y, b.z);
  bots.some(function(o){ var e = BL[o.id]; if(!o.alive || o.team !== foe || !e || tick - e.tick > SITE_SEEN_SEC*TICK_HZ) return false;
    var eZ5 = e.z != null ? e.z : visFloorAt(e.x, e.y, b.z);
    if(hasLOS(e.x, e.y, pt.x, pt.y, eZ5, ptZ5) && !hasLOS(e.x, e.y, A.x, A.y, eZ5, aZ5)){ th = e; return true; } return false; });
  if(!th){ b._aft = null; return null; }
  if(b._aftSaid !== roundNum && (b._aftSaid = roundNum)) logEvent(b.id+": задача кончилась, но пост простреливается ("+calloutName(th.x, th.y).replace(/^на /,"")+") — остаюсь");
  return {pt:{x:A.x, y:A.y}, look:{x:th.x, y:th.y}};
}
// механика сама сняла свою точку — её задача кончилась (следующая ставится без ожидания)
function clearPostDo(b){ b._task = null; if(typeof teamReleasePosition === "function") teamReleasePosition(b); if(b._detour && b.post && taskTagB(b.post.tag) === b._detour.tb) taskSetDetour(b, null); if(b.post){ b.post = null; taskSetAtPost(b, false); if(b.state==="patrol"){ intentProposeMove(b, [], "post", 0); } } }
function clearPostSoft(b){
  b._task = null;
  if(typeof teamReleasePosition === "function") teamReleasePosition(b);
  if(b._detour && b.post && taskTagB(b.post.tag) === b._detour.tb) taskSetDetour(b, null);
  if(b.post){ b.post = null; taskSetAtPost(b, false); if(b.state==="patrol"){ intentProposeMove(b, [], "post", 0); } }
}
function taskYieldSoft(b, keepWhy){
  var prevPost = b.post, prevDetour = b._detour;
  b._task = null;
  if(prevDetour && prevPost && taskTagB(prevPost.tag) === prevDetour.tb) taskSetDetour(b, null);
  if(keepWhy) taskKeep(b, 0, keepWhy);
}
function taskYieldRevert(b, prevTask, prevPost, prevRepos, prevDetour){
  b._task = prevTask;
  b.post = prevPost;
  taskKeep(b, prevRepos || 0, "yield-revert");
  taskSetDetour(b, prevDetour);
}
// (17.11, перестройка — модули) запись в журнал решений (trace) — здесь, у хозяина (было: 645 подменял функцию обёрткой)
function clearPost(b){
  if(typeof intentReleaseTask === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentReleaseTask(b, "clearPost");
  }
  var wasTag = b && b.post ? b.post.tag : null;
  if(wasTag) dlog(b, "место", "снята задача «" + wasTag + "»");
  var out = clearPostDo.apply(this, arguments);
  if(b && DLOG.dec && DLOG.dec.on && DLOG.decTask) DLOG.decTask(b, wasTag, null, {ok: !!wasTag, why: "clearPost"}, "clearPost");
  return out;
}
// (Блок 7.2, AUD-010) атомарная уступка/замена текущей задачи без вызова clearPost -> setPost и без двойной записи в DLOG.decTask
function taskYieldAndSet(b, pt, look, hold, tag, opts){
  opts = opts || {};
  if(typeof intentProposeTask === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentProposeTask(b, pt, look, hold, tag, Object.assign({}, opts, { yield: true }));
  }
  if(!b) return {ok: false, why: "нет бота", lv: taskLevel(tag)};
  var prevTag = (b._task && b._task.tag) || (b.post && b.post.tag) || null;
  var allowYield = !opts.expectedTags || !prevTag || opts.expectedTags.indexOf(prevTag) >= 0;
  if(!allowYield) return setPost(b, pt, look, hold, tag, opts.spreadIdx);
  var prevTask = b._task, prevPost = b.post, prevRepos = typeof intentConstraintUntil === "function" ? intentConstraintUntil(b, "reposHold") : 0, prevDetour = b._detour;
  taskYieldSoft(b, opts.resetKeep ? ("yield:" + String(tag)) : null);
  var R = setPost(b, pt, look, hold, tag, opts.spreadIdx);
  if(!R || !R.ok){
    taskYieldRevert(b, prevTask, prevPost, prevRepos, prevDetour);
    if(opts.fallbackClear) clearPost(b);
  }
  return R;
}
// (15.11, перестройка, фаза 3 — канал места, шаг 1) поля места — post, _task и стойка crouching (владелец 15.11: присед — место) — пишет
// только этот файл; остальные — через интерфейс: стойка placeStance(b, сидеть?, причина) (бой — присед в очереди, ход — встать из огня,
// ослеплён — присесть), сброс раунда placeResetPost / placeResetTask (round). Причина стойки — b._stanceWhy.
function placeStance(b, c, why){ b.crouching = c; b._stanceWhy = why; }
function placeResetPost(b){ b.post = null; }
function placeResetTask(b){ b._task = null; if(typeof intentConstraintClear === "function") intentConstraintClear(b, "reposHold"); taskSetProbeLock(b, 0); taskSetFillLock(b, null); taskSetDetour(b, null); }
function postArrivalFloorMatches(targetZ, botZ){
  return navSameFloorZ(targetZ, botZ, FLOOR_TIER_Z);
}
function updatePost(b){
  taskLocksTick(b);
  if(!b.post || b.state !== "patrol"){ taskSetAtPost(b, false); return; }
  var ep = fireSafe(b.post, b);
  if(ep !== b.post && b.atPost && DM.hypot(ep.x-b.baseX, ep.y-b.baseY) > 34){ taskSetAtPost(b, false); intentProposeMove(b, [], "post", 0); }
  var d = DM.hypot(ep.x-b.baseX, ep.y-b.baseY);
  var epZ = ep.z != null ? ep.z : b.post.z;
  var floorOk = postArrivalFloorMatches(epZ, b.z);
  if(b.post.hold){
    var canView = function(){
      var lk = b.post.look;
      return !lk || !hasLOS(ep.x, ep.y, lk.x, lk.y, epZ, lk.z) || hasLOS(b.baseX, b.baseY, lk.x, lk.y, b.z, lk.z);
    };
    var isLuPost = taskProp(b.post.tag, "lineupTask");
    var luTol = (isLuPost && b.nadeTask && b.nadeTask.posTolPx > 0) ? Math.max(1.6, Math.min(12, b.nadeTask.posTolPx)) : LU_AT;
    var isFuncPost = !isLuPost && !taskProp(b.post.tag, "exactSpot") && /^(anchor|mid$|set:|postplant|save|clutch|retake|after:)/.test(String(b.post.tag));
    var arrived = b.post.tag === "plantspot" && teamTac.T && SITES[teamTac.T.site] ? (floorOk && onSite(SITES[teamTac.T.site], b.baseX, b.baseY) && d <= 20) :
      b.post.tag === "defuse" ? (floorOk && d < DEFUSE_R - 8) :
      isLuPost ? (floorOk && d <= luTol) :
      (floorOk && (d < POST_ARRIVE || (isFuncPost && d <= 22 && postSpotValid3D({x:b.baseX, y:b.baseY, z:b.z}, b.post.look, b.z))) && (b.atPost || canView()));
    if(!b.atPost && !arrived && !b._climb && b.post.tag !== "plantspot" && b.post.tag !== "defuse"){
      if(b._apId !== b.post.id){ b._apId = b.post.id; b._apBest = d; b._apT = tick; }
      else if(d < b._apBest - 6){ b._apBest = d; b._apT = tick; }
      else if(d < (isLuPost ? (navAt(ep.x, ep.y, epZ) ? luTol + 2.5 : 12) : 36) && tick - b._apT > 90 && floorOk && (isLuPost || canView())){
        var lp = b.path && b.path.length ? b.path[b.path.length-1] : null;
        if(!lp || postArrivalFloorMatches(lp[2], b.z)) arrived = true;
      }
    }
    if(!b.atPost && arrived){ taskSetAtPost(b, true); intentProposeMove(b, [], "post", 0);
      // встал с AWP на угол — щелчок зума слышно рядом (≤200 по прямой, ≤120 за стеной)
      if(b.weapon && b.weapon.key === "AWP" && roundState === "live" && tick - (b._zoomTick||-9999) > 3*TICK_HZ){
        b._zoomTick = tick;
        emitSound(b, b.x, b.y, 200, 120, "zoom", tick*53 + (b.id.charCodeAt(b.id.length-1)||0)).forEach(function(o){
          voiceLog(o.team, "zoom"+b.id, o.id, "слышу зум AWP "+calloutName(o.heardSound.x, o.heardSound.y));
        });
      }
    }
    else if(b.atPost && (!floorOk || d > (isLuPost ? luTol + 4 : 40) || (b.post.tag === "defuse" && d >= DEFUSE_R - 4))){ taskSetAtPost(b, false); intentProposeMove(b, [], "post", 0); }
  } else taskSetAtPost(b, false);
}


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function taskSetDetour(bot, value){ return bot._detour = value; }
function taskAdoptEpoch(bot, ep){ if(bot && bot._task && ep != null) bot._task["epoch"] = ep; }
function taskSetFillLock(bot, value){ return bot._fillLock = value; }
function taskSetProbeLock(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot._probeLock = value; }
function taskSetAtPost(bot, value){ value = !!(value && bot.post); return bot.atPost = value; }
function taskSetSetupLook(post, value){ return post.setupLook = value; }
