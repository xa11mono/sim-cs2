// [хозяева: knifeSetStabT, reloadSetAmmoFor, reloadSetReloadUntil, reloadSetReloading, updateReload] ---- дабл-пик: помочь тиммейту в перестрелке ----
// Раньше, если тиммейт в упор рядом перестреливался, а самому врага не видно
// (стоял за углом/смотрел свой угол), бот так и стоял: реакции на "рядом идёт
// бой" не было — только размен ПОСЛЕ смерти. Теперь: тиммейт ≤160px уже ~0.3с
// видит врага и стреляет, мне его не видно — выхожу на соседнюю точку с линией
// на того врага (рядом с тиммейтом, но не в его же клетку), двое на одного.
// (v284, владелец 14.10: «мид не идёт в спину A main» — общее для любой карты) тиммейт дальше (≤900 px) уже ~0,3 с в перестрелке,
// я не в бою и мой пост не держит сайт: захожу на его врага с другой стороны — точка с линией на врага под углом 50–120° к
// линии тиммейта (кроссфаер, pickSpots.cross), путь не дальше 1000 px и не идёт в лоб (≥200 px от врага). Числа — проектные
// (v284 → v292) точка захода с другой стороны: к врагу ep под углом 50–120° от линии тиммейта (перекрёстный огонь), путь ≤ 1000 px
// и не мимо врага ближе 200 px. Одно место — для flankAssist и для «добить последних» (endgameBrain)
function flankSpot(b, mate, ep){
  // уже стою под другим углом (50–120° от линии тиммейта) — не обходить, а дожать со своей стороны: по своему пути к врагу до
  // первой точки, откуда его видно (идёт на неё с прицелом на врага — стрелять начнёт, как только тот покажется; Alley → CT Spawn: враг за углом виден с 5 px). Раньше точки обхода были только «за» врагом, и путь к ним
  // шёл мимо него — заход отменялся (игрок 6 в Connector, отметка 14.10, тик 3865)
  // (Г4, 04.11, разбор отметок п.26: точка «дожать» бралась на пути без высоты — видимость с верхнего этажа (Vent) считалась с пола, а
  // настоящий путь туда шёл через мид в 90 px от врага, 1313 px) путь — настоящий путь бота (его этаж, путь команды), видимость — с высотой
  // точки пути; длина до точки ≤ 1000 и мимо врага ближе 200 — те же условия, что у обхода ниже
  var aMe = _angOff(DM.atan2(b.y-ep.y, b.x-ep.x), DM.atan2(mate.y-ep.y, mate.x-ep.x));
  if(aMe >= 0.87 && aMe <= 2.1){
    var epFloorZ = ep.z != null ? ep.z : (typeof visFloorAt === "function" ? visFloorAt(ep.x, ep.y, b.z) : b.z);
    var pp = buildWaypointPath(b.baseX, b.baseY, b.z, ep.x, ep.y, epFloorZ, b.team), prev = {x:b.x, y:b.y, z:b.z}, run = 0;
    for(var i=0;i<pp.length && run <= 1000;i++){
      var w = {x:pp[i][0], y:pp[i][1], z:pp[i][2]}, seg = DM.hypot(w.x-prev.x, w.y-prev.y);
      for(var k=1;k<=4;k++){ var q = {x:prev.x+(w.x-prev.x)*k/4, y:prev.y+(w.y-prev.y)*k/4}, qz = prev.z != null && w.z != null ? prev.z+(w.z-prev.z)*k/4 : b.z;
        if(run + seg*k/4 > 1000) break;
        if(DM.hypot(q.x-ep.x, q.y-ep.y) < 200) return null;   // путь подходит к врагу ближе 200 раньше, чем открылась линия — не заход
        if(hasLOS(q.x, q.y, ep.x, ep.y, qz)) return walk(q); }
      run += seg; prev = w; }
  }
  var cand = pickSpots("flank"+b.id, ep, 4, {noCache:true, rMin:150, rMax:420, minGap:40, must:[ep], cross:{from:{x:mate.x, y:mate.y}, pt:ep}});
  var sp = null;
  cand.some(function(q){
    var a1 = DM.atan2(q.y-ep.y, q.x-ep.x), a2 = DM.atan2(mate.y-ep.y, mate.x-ep.x), da = _angOff(a1, a2);
    if(da < 0.87 || da > 2.1) return false;
    var pts = pathPts(b.x, b.y, q.x, q.y, b.z); if(!pts.length || polyLen(pts) > 1000) return false;
    if(pts.some(function(w){ return DM.hypot(w[0]-ep.x, w[1]-ep.y) < 200; })) return false;
    sp = q; return true; });
  return sp;
}
// (v295, владелец 14.10: раунд 3 — оба игрока B пошли на T4 «с другой стороны», B опустел) на одного врага заходит один:
// команда помнит, кто уже заходит (6 с — как пост захода), остальные держат свои места
var FLANK_CLAIM = {CT:{}, T:{}};
function flankClaimReset(){ FLANK_CLAIM = {CT:{}, T:{}}; }
function flankClaim(b, eid, take){
  var C = FLANK_CLAIM[b.team], c = C[eid];
  var busy = c && c.id !== b.id && c.until > tick && bots.some(function(o){ return o.id === c.id && o.alive; });
  if(take && !busy) C[eid] = {id:b.id, until:tick + 6*TICK_HZ};
  return !busy;
}
function flankAssist(b){
  if(b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId)) return false;
  if(b.post && b.post.tag === "lineup:exec") return false;
  // (v521, отметка владельца 10.11: sh1ro шёл в обход, враг сдвинулся на 40 px — с точки обхода его больше не видно, sh1ro стоял, пока zont1x не убили)
  // точка обхода, откуда врага уже не видно, — пересматривается сразу (не через 3 с), не чаще раза в 0,5 с
  // (изоляция, 27.11; аудит № 13) где враг сейчас — по знанию команды (последнее известное: радар, колл, слух — kvLast), а не истинное место
  var FL = b.post && b.post.tag === "repos:flank" && b._flankE ? kvLast(b.team)[b._flankE] : null;
  var flStale = FL && tick - (b._flankT || 0) >= 32 && !hasLOS(b.post.x, b.post.y, FL.x, FL.y, b.z, FL.z);
  if(b.hp <= LOW_HP || (b._fcFlank && tick < b._fcFlank && !flStale)) return false;
  if(b.team === "CT" && bomb && bomb.state === "planted") return false;
  if(typeof aliveCount === "function" && aliveCount(b.team === "CT" ? "T" : "CT") === 0) return false;
  if(b.team === "CT" && b.post && taskProp(b.post.tag, "holdsSite")) return false;   // держит сайт — не бросает
  // (отметка владельца 18.11, м1 р1 т1912: мидер ушёл с мида заходить на одного T, замеченного на A; владелец: «когда только выход начался либо
  // бомба обнаружена»; гайды: «не ротейтиться на один контакт — ждать гранат или нескольких T», docs/PRO_PLAY.md) CT бросает своё место ради захода,
  // только когда у команды есть колл сайта (ct.call: выход / бомба / несколько T). Было: любой контакт своего в 300–900
  if(b.team === "CT" && !(teamTac.CT && teamTac.CT.call)) return false;
  if(b.team === "T" && b.tRole === "lurker") return false;
  if(b.team === "T" && bomb && bomb.state === "carried" && bomb.carrier === b &&
     bots.some(function(o){ return o !== b && o.team === b.team && o.alive && o.tRole !== "lurker"; })) return false;
  var mate = null, E = null;
  bots.forEach(function(m){
    if(mate || m === b || !m.alive || m.team !== b.team || !m._sawEnemy || (m.contactStreak||0) < 20) return;
    var d = DM.hypot(m.x-b.x, m.y-b.y); if(d <= (300) || d > 900) return;
    // (изоляция, 27.11; аудит № 13) враг, которого напарник ВИДИТ сейчас (радар команды CS2 показывает его всем), — не «ближайший» по движку
    var e = m._nearestEnemyBot; if(!e || !e.alive || (m._visible || []).indexOf(e) < 0) return; mate = m; E = e; });
  if(!mate) return false;
  if(!flankClaim(b, E.id)) return false;
  var ep = {x:E.x, y:E.y};
  var sp = flankSpot(b, mate, ep);
  if(!sp) return false;
  b._fcFlank = tick + 3*TICK_HZ;
  var didDet = false;
  if(!taskCanSet(b, "repos:flank")){ var fsec = evalTravel(b, sp).sec; if(!detourOk(b, "help", fsec)) return false; detourStart(b, "help", "repos:flank", fsec + 2); didDet = true; }
  if(!intentProposeTask(b, sp, ep, true, "repos:flank", { renew: true, renewWhy: "assist" }).ok || !b.post || b.post.tag !== "repos:flank"){ if(didDet) taskSetDetour(b, null); return false; }
  taskSetProbeLock(b, 0);
  if(b.state === "hold") leaveHold(b);
  taskKeep(b, tick + 6*TICK_HZ, "assist");
  knowIntel(b, {x:ep.x, y:ep.y, tick:tick, src:"call"});
  flankClaim(b, E.id, true); b._flankE = E.id; b._flankT = tick;
  voiceLog(b.team, "flank"+b.id, b.id, "захожу с фланга "+calloutName(ep.x, ep.y, false, E.z));
  return true;
}
var ASSIST_EDGE = {fwd: [30, 45, 60, 75, 90, 110, 130], side: [0, 40, -40, 80, -80]};   // (v570) проектные числа: шаг вперёд ≈ полкорпуса, в стороны ≈ «личное место»
function assistEdgeSpot(b, E){
  var a = DM.atan2(E.y-b.y, E.x-b.x), c = DM.cos(a), s = DM.sin(a), best = null;
  ASSIST_EDGE.fwd.some(function(f){ return ASSIST_EDGE.side.some(function(l){
    var x = b.x + c*f - s*l, y = b.y + s*f + c*l;
    if(!navAt(x, y) || insideSolidWall(x, y) || segCrossesManualWalls(b.x, b.y, x, y)) return false;
    var fz = visFloorAt(x, y, b.z); if(b.z != null && Math.abs(fz - b.z) > JUMP_UP) return false;   // свой ярус: не спрыгивать к врагу
    if(spotTaken(b, {x:x, y:y}) || smokeBlocks(x, y, E.x, E.y)) return false;
    var vp = visParts(x, y, false, E.x, E.y, false, undefined, fz, E.z); if(!vp.head && !vp.body) return false;
    best = {x:x, y:y, z:fz}; return true; }); });
  return best;
}
function assistPeek(b){
  if(b.post && b.post.tag === "repos:flank"){
    var foeF = b.team === "CT" ? "T" : "CT";
    var flE = b._flankE && typeof teamBot === "function" ? teamBot(b._flankE) : null;
    if((typeof aliveCount === "function" && aliveCount(foeF) === 0) || (flE && !flE.alive) || (b.team === "CT" && bomb && bomb.state === "planted")){
      taskKeep(b, 0, "assist"); intentReleaseTask(b);
    }
  }
  if(b._sawEnemy || b.planting || b.defusing || b.hp <= LOW_HP) return false;
  if(b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId)) return false;
  if(b.post && b.post.tag === "lineup:exec") return false;
  if(tick < (b._assistNext||0)) return false;
  // (v378) идёт по задаче не ниже — арбитр места; (v518a) главная задача терпит отклонение — помогает и с неё (detourOk, task)
  var detour = !taskCanSet(b, "repos:assist");
  if(detour && !detourOk(b, "help")) return false;
  // (v368) носитель выходит вдвоём с тиммейтом, как все (раньше «в дуэли не лезет» — на раше magixx шёл в 400 ед. позади боя)
  var mate = null, E = null;
  bots.forEach(function(m){
    if(mate || m === b || !m.alive || m.team !== b.team || !m._sawEnemy || (m.contactStreak||0) < 20) return;
    if(DM.hypot(m.x-b.x, m.y-b.y) > (300)) return;
    var e = m._nearestEnemyBot; if(!e || !e.alive || DM.hypot(e.x-b.x, e.y-b.y) > 900) return;
    mate = m; E = e;
  });
  if(!mate) return flankAssist(b);
  // (v570, прогон 214: «помощь ↔ контакт» — tug repos:assist → contact → repos:assist, Ancient 1 → 9, Mirage 1 → 11) идёт реакция на контакт
  // по этому врагу — решает она (contact: свой рядом в бою с этой группой — выходит, contactMateFight); помощь не ставит свою точку поверх
  var KC = b._contact; if(KC && tick < KC.until && DM.hypot(KC.x-E.x, KC.y-E.y) < 200) return false;
  b._assistNext = tick + 24;
  // линия есть, но смотрит в другую сторону — разворот на врага по коллу тиммейта
  // (v570, отметка владельца м1 р3 28,7 с: «другие не давят, хотя слышат пистолет и чего-то ждут») — было: линия на врага по плоской карте
  // (hasVision без высоты): T4 в 20–70 ед. от T3 на верхнем ярусе «видел» CT внизу, только поворачивался — а из-за уступа врага не видно,
  // и на помощь не выходил 6 с. Теперь — видно ли хоть часть врага с моей высоты (visParts, как в бою)
  // (изоляция, аудит Codex P-E, 27.11) враг союзника — точка радара (место, этаж); поза по радару не видна — считается стоящим (было: E.crouching)
  var qE = kvLast(b.team)[E.id];
  var qEx = qE ? qE.x : E.x, qEy = qE ? qE.y : E.y, qEz = qE && qE.z != null ? qE.z : visFloorAt(qEx, qEy, mate.z);
  var vpE = visParts(b.x, b.y, b.crouching, qEx, qEy, false, undefined, b.z, qEz);
  var bEyeZ = visBotZ(b) + VIS_EYE.stand, eEyeZ = qEz + VIS_EYE.stand;
  if((vpE.head || vpE.body) && !smokeBlocks(b.x, b.y, qEx, qEy, bEyeZ, eEyeZ)){ knowIntel(b, {x:qEx, y:qEy, z:qEz, tick:tick, src:"call"}); return false; }
  var ep = {x:qEx, y:qEy, z:qEz};
  var sp = pickSpots("assist"+b.id, {x:mate.x, y:mate.y}, 3, {noCache:true, rMax: 140, minGap:24, must:[ep]})
    .filter(function(q){ return !spotTaken(b, q) && hasLOS(q.x, q.y, ep.x, ep.y, q.z, qEz); })[0];   // (v370) рядом, но не плечом к плечу; (v570) с высотой врага
  // (v570, та же отметка) центры участков навмеша рядом — все за уступом (верхний ярус, враг внизу): линия открывается только у края. Ищем
  // точку на моём ярусе ближе к врагу — вперёд по линии на него и в стороны от неё, — откуда видна хоть часть врага; ближайшую
  if(!sp) sp = assistEdgeSpot(b, ep);
  if(!sp) return false;
  if(detour) detourStart(b, "help", "repos:assist", 2);
  if(!intentProposeTask(b, sp, ep, true, "repos:assist", { renew: true, renewWhy: "assist" }).ok || !b.post || b.post.tag !== "repos:assist"){ if(detour) taskSetDetour(b, null); return false; }
  taskSetProbeLock(b, 0);
  if(b.state === "hold") leaveHold(b);
  taskKeep(b, tick + 2*TICK_HZ, "assist");
  knowIntel(b, {x:ep.x, y:ep.y, tick:tick, src:"call"}); // знает, куда выходит — прицел на враге (префайр по коллу)
  if(!b._assistVoice || tick - b._assistVoice > 4*TICK_HZ){ b._assistVoice = tick; voiceLog(b.team, "assist"+b.id, b.id, "дабл с "+mate.id+"!"); }
  return true;
}
// доля магазина, ниже которой игрок перезаряжается после боя — и (v521) ниже которой на линии «патронов мало» (470 duelEval)
function rlFracOf(){ return 0.48; }
function updateReload(b){
  var w = b.weapon; if(!w || !b.alive) return;
  if(b._ammoFor !== w.key){ reloadSetAmmoFor(b, w.key); shotSetAmmo(b, w.mag); reloadSetReloading(b, false); reloadSetReloadUntil(b, 0); }
  // (v555, м298 р1: «пострелял, ушёл за укрытие и стоит») перезарядился — укрытие больше не нужно: задача снимается, бот возвращается к своей
  if(b._reloading && tick >= b.reloadUntil){ reloadSetReloading(b, false); shotSetAmmo(b, w.mag); if(b.post && b.post.tag === "repos:rlcover"){ taskKeep(b, 0, "assist"); intentReleaseTask(b); } }
  if(b._onPistol) pistolBack(b);
  if(b._reloading && b._sawEnemy && b.ammo <= 0 && pistolSwap(b)) return;
  if(!b._reloading && b.ammo <= 0 && pistolSwap(b)) return;
  // после перестрелки про перезаряжается, если магазин заметно потрачен, но не на открытом месте или активном простреле
  var rlFrac = rlFracOf(), rlWait = 96;
  var tacRl = !b._reloading && b.ammo > 0 && !b._sawEnemy && b.ammo < w.mag*rlFrac && tick - (b.lastShotTick||-999) > rlWait;
  var nearSmokeRl = typeof smokes !== "undefined" && smokes.some(function(sm){
    return DM.hypot(sm.x - b.x, sm.y - b.y) <= (typeof smokeRadiusNow === "function" ? smokeRadiusNow(sm) : 144) + 80;
  });
  // тактическая перезарядка на виду у известного врага (с учётом шага пика), под опасным входом или у/в смоке — сначала за укрытие
  if(tacRl && b.ammo > 0 && !b.planting && !b.defusing){
    var recentFight = (b._lastSawT != null && tick - b._lastSawT < 3*TICK_HZ) || (b._hurtT != null && tick - b._hurtT < 3*TICK_HZ) || !!(b._contact && tick < b._contact.until);
    var ex = exposedTo(b, 900, 5*TICK_HZ, true);
    var exSee = ex.filter(function(f){ return typeof spotSeen === "function" ? spotSeen({x:b.x, y:b.y}, b.z, f, true) : hasLOS(b.x, b.y, f.x, f.y, b.z, f.z); });
    var thEnts = (typeof threatEntrances === "function" && typeof spotSeen === "function")
      ? threatEntrances(b.team, {x:b.x, y:b.y}, 650).filter(function(e){ return e.w >= 0.2 && spotSeen({x:b.x, y:b.y}, b.z, e.pt, false); })
      : [];
    var unsafeSpot = exSee.length > 0 || nearSmokeRl || (recentFight && ex.length > 0 && b.ammo >= 6) ||
      (thEnts.length > 0 && b.ammo >= Math.max(4, Math.ceil(w.mag * 0.15)));
    if(unsafeSpot){
      if(ex.length) coverForReload(b, ex);
      else if(thEnts.length) coverForReload(b, thEnts.map(function(e){ return e.pt; }));
      tacRl = false;
    }
  }
  var needRlCover = (!b._reloading && b.ammo <= 0) ||
    (b._reloading && tick < b.reloadUntil && !(b.post && b.post.tag === "repos:rlcover") && b._task && b._task.t0 === tick - 1 && (!b._rlCoverT || tick - b._rlCoverT >= 3*TICK_HZ));
  if(needRlCover && !b.planting && !b.defusing){
    var exE = exposedTo(b, 900, 4*TICK_HZ, true);
    if(exE.length && !coverForReload(b, exE) && !(b.post && b.post.tag === "repos:rlcover")){
      var ea = DM.atan2(exE[0].y-b.y, exE[0].x-b.x), sgn = hashRand(tick + b.id.charCodeAt(1)) < 0.5 ? 1 : -1;
      var sq = walk({x: b.x + DM.cos(ea + sgn*Math.PI/2)*60, y: b.y + DM.sin(ea + sgn*Math.PI/2)*60});
      var rlKeep = b._reloading ? b.reloadUntil : (tick + Math.round(w.reload*TICK_HZ));
      if(sq && !stepBlocked(b.x, b.y, sq.x, sq.y, b)){ if(intentProposeTask(b, sq, exE[0], true, "repos:rlcover", { renew: true, renewWhy: "assist" }).ok && b.post && b.post.tag === "repos:rlcover") taskKeep(b, rlKeep, "assist"); }
    }
  }
  if(!b._reloading && (b.ammo <= 0 || tacRl)){
    reloadSetReloading(b, true); reloadSetReloadUntil(b, tick + Math.round(w.reload*TICK_HZ));
    if(b.post && b.post.tag === "repos:rlcover") taskKeep(b, b.reloadUntil, "assist");   // (v555) укрытие держится, пока идёт перезарядка, — не 3 с
    if(b.ammo <= 0) logEvent(b.id+": перезарядка ("+w.name+", "+w.reload+"с)");
    reloadHeard(b, w);
  } else if(b._reloading && b.post && b.post.tag === "repos:rlcover"){
    taskKeep(b, b.reloadUntil, "assist");
  }
}
var SPRAY_PATTERN = [0, 0.06, 0.13, 0.22, 0.33, 0.46, 0.60, 0.74, 0.86, 0.95];

// (6) паттерн отдачи CS: первые пули почти в точку, дальше подъём вверх
// (~9 пуль), затем качели влево-вправо. Амплитуда — от отдачи оружия
// (AK сильнее M4, M4A1-S мягче, ПП слабее). Возвращает смещение в радианах
function sprayPat(w, i){
  if(!w.recoil || i <= 0) return {x:0, y:0};
  var Y = w.recoil*0.62, X = w.recoil*0.2, d2r = Math.PI/180;
  var y = Y*(1 - DM.exp(-i/4.2));
  var x = i < 7 ? 0.03*i : X*DM.sin((i-7)/2.6) * (w.key === "AK" ? 1.2 : 1);
  return {x:x*d2r, y:y*d2r};
}
// ======================= (К1 / К2, владелец 18.11) ЗАСАДА И ЗАХОД В СПИНУ — одно место =======================
// «CT подпушил и встал укромно (как про): слышит / видит троих — не стреляет в первого, пропускает дальше (к сайту) и бьёт в спину; один —
// идёт за ним и убивает (можно ножом — экономика). Не только с такой точки: враг его не заметил — пропустить и зайти за ним». Гайды: лёркер
// ловит тайминг, когда враг прошёл; тот, кто не замечен, бьёт в спину во время выхода (docs/PRO_PLAY.md). Правило общее, для обеих сторон.
//  · начало: меня не видит ни один враг, а я воспринимаю врагов рядом (вижу или слышу ≤ AMB_HEAR с), и они идут не на меня (их ход и взгляд
//    отвёрнуты от меня больше AMB_AWAY) — «проходят мимо»;
//  · двое и больше — «пропускаю» (задача ambush): стою укрыто, не стреляю, пока они не уйдут дальше AMB_PASS от меня / не скроются и не сойдётся ситуация (ниже, 22.11) /
//    колл сайта; потом — «в спину» (backstab): иду шагом за ними, стреляю в спины;
//  · один — сразу «в спину»: иду шагом за ним; не стреляю, пока он меня не видит и не повернулся ко мне и он ближе AMB_SHOOT; вплотную со
//    спины (≤ KNIFE_REACH) — нож;
//  · конец: меня увидели (обычный бой), все цели мертвы, мало HP, задача выше; потерял — не по времени: дошёл до места звука, их нет — к сайту, куда шли, со спины (22.11).
// Числа — проектные
var AMB_HEAR = 1.5, AMB_AWAY = Math.PI/3, AMB_PASS = 380, AMB_SHOOT = 260, AMB_R = 700, AMB_MIN = 90;
function ambSeenBy(b){ return knowSeenByAny(b); }   // (22.11, Ж23) по своему восприятию (220 knowSeenByFoe), не по зрению врага
// кого из врагов я сейчас воспринимаю сам: вижу или слышал (звук с источником) недавно, в AMB_R
// (22.11, Ж23) где враг по моему восприятию: вижу — где он есть; слышу — место звука (с ошибкой «на слух»), а не его настоящее место
function ambAt(b, o){ var hs = b.heardSound; return (b._visible && b._visible.indexOf(o) >= 0) || !(hs && !hearIsNadeObj(hs) && hs.kind !== "nade" && hs.src === o.id) ? {x: o.x, y: o.y, z: o.z} : {x: hs.x, y: hs.y, z: hs.z}; }
// (22.11, Ж23) к какому сайту ведёт место (по пути: граф зон, 340 ctSiteD) — куда шли те, кого слышал
function ambGoalSite(p){ if(!p || !BZ.ids.length) return null; var z = bzOf(p.x, p.y); if(z < 0) return null; var D = ctSiteD(); return D.A[z] <= D.B[z] ? "A" : "B"; }
function ambFoes(b){
  var out = [];
  bots.forEach(function(o){ if(!o.alive || o.team === b.team) return;
    var seen = b._visible && b._visible.indexOf(o) >= 0, hs = b.heardSound;
    var heard = hs && hs.src === o.id && /^(step|land|ladder|jump|reload|plant|defuse)$/.test(hs.kind) &&
      tick - hs.tick < AMB_HEAR*TICK_HZ && (hs.z == null || b.z == null || navSameFloorZ(hs.z, b.z, 120));
    // (22.11, Ж23) услышанный — далеко ли, по месту звука, а не по его настоящему месту
    var px = seen ? o.x : heard ? hs.x : 0, py = seen ? o.y : heard ? hs.y : 0;
    if((seen || heard) && DM.hypot(px-b.x, py-b.y) < AMB_R) out.push(o); });
  return out;
}
// враг идёт не на меня. Вижу — по его ходу и взгляду (отвёрнуты от меня); только слышу — по звуку: шаги удаляются (расстояние до услышанного
// растёт от замера к замеру, A.hd — раз в секунду). Настоящее направление невидимого врага бот не знает
function ambPassing(b, o){
  if(!(b._visible && b._visible.indexOf(o) >= 0)){
    var A = b._amb, h = A && A.hd && A.hd[o.id]; return !!(h && h.d1 != null && h.d1 > h.d0 + 5);
  }
  var a = DM.atan2(b.y-o.y, b.x-o.x);
  var fOk = o.facing === undefined || _angOff(a, o.facing) > AMB_AWAY, hOk = !(o.curSpeed > 15*SPD_K) || o.heading === undefined || _angOff(a, o.heading) > AMB_AWAY;
  return fOk && hOk && DM.hypot(o.x-b.x, o.y-b.y) > AMB_MIN;
}
function ambOn(b){ var A = b._amb; return !!(A && A.round === roundNum && b.alive && b.post && /^(ambush|backstab)$/.test(b.post.tag || "")); }
// не стрелять: засада ждёт / заход в спину ещё не подошёл, а цель меня не видит и не повернулась ко мне. t — цель (без цели — любая)
function ambSoloDef(b){
  var myS = typeof ctSideOf === "function" ? ctSideOf(b.x, b.y) : null;
  if(b.team !== "CT" || (myS !== "A" && myS !== "B")) return false;
  return !bots.some(function(o){
    if(o.team !== b.team) return false;
    return o !== b && o.alive && (DM.hypot(o.x-b.x, o.y-b.y) < 550 || ctSideOf(o.x, o.y) === myS);
  });
}
function ambushHoldFire(b, t){
  if(!ambOn(b)) return false;
  var A = b._amb; if(ambSeenBy(b)) return false;
  if(ambSoloDef(b) && t && (DM.hypot(t.x-b.x, t.y-b.y) <= AMB_SHOOT * 1.35 || tick - (A.t0 || A.t || tick) > 3*TICK_HZ)) return false;
  if(A.ph === "wait") return !t || ambPassing(b, t);
  if(!t) return false;
  return ambPassing(b, t) && DM.hypot(t.x-b.x, t.y-b.y) > AMB_SHOOT && !(A.n === 1 && DM.hypot(t.x-b.x, t.y-b.y) > 1.6*AMB_SHOOT);
}
function ambEnd(b, why){ if(b._amb){ dlog(b, "засада", "конец — " + why); } b._amb = null; if(b.post && /^(ambush|backstab)$/.test(b.post.tag || "")) intentReleaseTask(b); return false; }
// К2: проба / заход — враг впереди известен, а я у него в тылу: не бросаю, иду за ним в спину (вызов из пробы CT, 320)
// via — точка, через которую идти (их спавн): в спину — их же дорогой, а не кратчайшим путём через свою половину (владелец 19.11, м7 р3: «дальше
// по рампе до спавна, оттуда в спину», а бот пошёл назад через Stairs и мид к B Apartments — это ротация, не заход)
function ambLeavesSoloSite(b, destPt){
  if(!b || b.team !== "CT" || (bomb && bomb.state === "planted")) return false;
  if(typeof ctSideOf !== "function") return false;
  var r = typeof ctRoleRead === "function" ? ctRoleRead(b) : b.tRole;
  var myS = (r === "anchorA" ? "A" : r === "anchorB" ? "B" : null) || ctSideOf(b.x, b.y);
  if(myS !== "A" && myS !== "B") return false;
  if(!destPt || !SITES[myS]) return false;
  if(ctSideOf(destPt.x, destPt.y) !== myS && DM.hypot(destPt.x - SITES[myS].x, destPt.y - SITES[myS].y) > 620){
    var ct = typeof teamTac !== "undefined" ? teamTac.CT : null;
    if(ct && (ct.saving || (ct.call && (ct.call.bombSeen || ct.call.undefended || ct.call.count >= 3)))) return false;
    var hasOther = bots.some(function(o){
      if(o.team !== b.team || o === b || !o.alive) return false;
      var p = (o.post && o.post.x != null) ? o.post : o;
      return ctSideOf(p.x, p.y) === myS;
    });
    return !hasOther;
  }
  return false;
}
function ambushStartBack(b, ids, why, via, side){
  var F = ids.map(teamBot).filter(function(o){ return o && o.alive; }); if(!F.length || b.hp <= LOW_HP) return false;
  var BL = kvLast(b.team), q0 = BL[F[0].id] || F[0];
  if(ambLeavesSoloSite(b, via || q0)) return false;
  b._amb = {round: roundNum, ph: "go", ids: F.map(function(o){ return o.id; }), n: F.length, t0: tick, seen: tick, last: {x: q0.x, y: q0.y, z: q0.z}, lastT: tick, via: via || null};
  voiceLog(b.team, "amb"+b.id+roundNum, b.id, why);
  return ambushTick(b, side);
}
// side — сторона мозга, из которого вызвано (Р3.2, место ш.2б: явная вместо SPOT_TEAM): из ctBrain через ambushStartBack — "CT", из contactTick — нет
function ambushTick(b, side){
  if(!b.alive || roundState !== "live" || b.planting || b.defusing || (bomb && bomb.state === "carried" && bomb.carrier === b)) { if(b._amb) ambEnd(b, "занят"); return false; }
  var A = b._amb && b._amb.round === roundNum ? b._amb : null;
  if(!A && b.team === "T" && bomb && bomb.state === "planted" && b.tRole !== "lurker") return false;
  if(A && (ambSeenBy(b) || b.hp <= LOW_HP)) return ambEnd(b, ambSeenBy(b) ? "меня увидели — бой" : "мало HP");
  var F = ambFoes(b);
  if(!A){
    // (19.11, скан м3: «пропускаю» на каждый услышанный шаг у обеих сторон) по одному звуку — засада только у того, кто засел нарочно (засел на
    // пробе / лёркает / заходит); остальные — только если видят врага, идущего мимо спиной
    // (22.11, Ж23-П4, владелец по м271222 р6: «он мог бы пойти за типом, которого слышали, — у него была топовая позиция в спину») по звуку —
    // и тот, кто держит сайт, если его не нашли (knowMeRevealed, 220: не стрелял, не кидал, не ранен, врага не видел): пропускает и заходит в спину
    var hideSite = !!(b.post && taskProp(b.post.tag, "holdsSite") && !knowMeRevealed(b) && !ambSoloDef(b));
    var lurkNow = !!(b.post && taskProp(b.post.tag, "earAmbush")) || hideSite;
    if(!lurkNow && !F.some(function(o){ return b._visible && b._visible.indexOf(o) >= 0; })) return false;
    if(!F.length || ambSeenBy(b) || b.hp <= LOW_HP || b._fc || !F.every(function(o){ return !(b._visible && b._visible.indexOf(o) >= 0) || ambPassing(b, o); }) || !F.some(function(o){ return !(b._visible && b._visible.indexOf(o) >= 0) || o.curSpeed > 40*SPD_K; })) return false;   // идут мимо (видимые — не стоят; слышу — значит идут)
    if(b.post && taskProp(b.post.tag, "holdsSite") && !hideSite && F.some(function(o){ var aO = (b._visible && b._visible.indexOf(o) >= 0) ? o : ambAt(b, o); return nearP(aO.x, aO.y, aO.z, b.x, b.y, b.z, AMB_PASS); })) return false;   // идут на мой сайт рядом — держу (меня уже нашли; не нашли — пропускаю, 22.11)
    // один — «иду за ним», только если вижу его и других рядом не знаю (владелец: «он точно должен увидеть, что он один»); слышу / их больше — жду
    var solo = F.length === 1 && b._visible && b._visible.indexOf(F[0]) >= 0 && !bots.some(function(o){ var q = (kvLast(b.team))[o.id];
      return o !== F[0] && o.alive && o.team !== b.team && q && tick - q.tick < 3*TICK_HZ && DM.hypot(q.x-b.x, q.y-b.y) < AMB_R; });
    A = b._amb = {round: roundNum, ph: solo ? "go" : "wait", ids: F.map(function(o){ return o.id; }), n: F.length, t0: tick, seen: tick, last: ambAt(b, F[0])};
    var w0 = ambAt(b, F[0]), where = calloutName(w0.x, w0.y).replace(/^на /, "");
    voiceLog(b.team, "amb"+b.id+roundNum, b.id, !solo ? (F.length >= 2 ? F.length+" идут" : "слышу")+" через "+where+" — пропускаю, зайду в спину" : "один на "+where+" — иду за ним");
  }
  // услышанные: расстояние до звука раз в секунду (по нему — «удаляются ли»)
  var hs = b.heardSound; A.hd = A.hd || {};
  if(hs && hs.src && !hearIsNadeObj(hs) && hs.kind !== "nade" && tick - hs.tick < AMB_HEAR*TICK_HZ){ var h = A.hd[hs.src] || (A.hd[hs.src] = {}), dd = DM.hypot(hs.x-b.x, hs.y-b.y);
    if(!h.t || tick - h.t >= TICK_HZ){ h.d0 = h.d1 != null ? h.d1 : dd; h.d1 = dd; h.t = tick; } }
  // цели: кого воспринимаю из своих целей + новые рядом
  F.forEach(function(o){ if(A.ids.indexOf(o.id) < 0) A.ids.push(o.id); });
  var T = A.ids.map(teamBot).filter(function(o){ return o && o.alive; });
  if(!T.length) return ambEnd(b, "цели мертвы");
  var seenNow = T.filter(function(o){ return F.indexOf(o) >= 0; });
  if(A.ph === "wait" && !seenNow.length && tick - (A.seen || A.t0) > 7*TICK_HZ) return ambEnd(b, "тихо — цель ушла");
  // куда идти: увиденного — сразу; услышанного — не чаще раза в секунду (иначе путь пересчитывался на каждый шаг и бот топтался на месте)
  var vis = seenNow.filter(function(o){ return b._visible && b._visible.indexOf(o) >= 0; });
  if(seenNow.length){ A.seen = tick; var P = vis.length ? vis : (tick - (A.lastT || 0) >= TICK_HZ ? seenNow : null);
    if(P && A.ph === "go" && !vis.length && P.every(function(o){ var h = A.hd[o.id]; return h && h.d1 != null && h.d1 < h.d0 - 5; })) return ambEnd(b, "слышу — идут на меня, не лезу навстречу");
    if(P){ var Pb = P.filter(function(o){ return ambPassing(b, o); }); if(Pb.length) P = Pb;   // в спину — тем, кто ко мне спиной
      // (22.11, Ж23, разбор м271222 р6: karrigan шёл за magixx по его настоящим координатам, слыша только шаги) куда идти: видимого — где он есть,
      // услышанного — где был звук (с ошибкой «на слух»), не его настоящее место
      var at = function(o){ return ambAt(b, o); };
      var c = P.sort(function(p, q){ var a = at(p), d = at(q); return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(d.x-b.x, d.y-b.y); })[0], ca = at(c);
      A.last = {x: ca.x, y: ca.y, z: ca.z, id: c.id}; A.lastT = tick; } }
  else if(!A.via && !A.goal && b.atPost && b.post && b.post.tag === "backstab"){
    // (22.11, Ж23, владелец: «он уже сказал инфу и должен доигрывать ситуацию… у таких действий нет таймера — всё ситуационно») дошёл до
    // места, где их слышал, а их тут нет: куда они шли — знание команды (только про тех, за кем иду, уверенное место ≥ 0,5); нет — к сайту, к
    // которому это место ведёт по пути (раз шли спокойно туда, где никого, — скорее всего, остальные уже там, будет плант): захожу к сайту
    // с их стороны (проход T на сайт), в спину, и доигрываю там. Было: 5 с без звука — засада кончена, на пост; потом — к чужой старой записи
    var kn = null; A.ids.forEach(function(id){ (knowEnemySpots(b.team, id) || []).forEach(function(q){ if(q.w >= 0.5 && (!kn || q.w > kn.w)) kn = q; }); });
    var far = kn && DM.hypot(kn.x-b.x, kn.y-b.y) > 60;
    if(far){ A.seen = tick; A.last = {x: kn.x, y: kn.y}; }
    else {
      var gk = ambGoalSite(A.last); if(!gk || !GEO[gk]) return ambEnd(b, "потерял");
      A.goal = gk; A.last = {x: GEO[gk].tEntry.x, y: GEO[gk].tEntry.y};
      voiceLog(b.team, "ambgo"+b.id+roundNum, b.id, "ушли на "+gk+" — захожу им в спину");
    }
  }
  if(A.ph === "wait"){
    // (22.11, Ж23, владелец: «без таймеров — по ситуации»; сравнение со случайными 1–6 с — разницы не увидел, оставлен этот) «по ситуации», без таймера (тактик: ждать, пока не сойдётся счёт,
    // не затихнут шаги или T не займутся делом): сейчас никого из них не воспринимаю И (все живые учтены: прошли мимо + свои видят /
    // уверенно знают в другом месте ≥ живых | слышали плант | свой уже в бою | бомба стоит | свои идут на этот сайт)
    var goSit = false;
    {
      var foesAlive = bots.filter(function(o){ return o.alive && o.team !== b.team; }), passed = A.ids.filter(function(id){ var o = teamBot(id); return o && o.alive; }).length;
      var elsewhere = foesAlive.filter(function(o){ if(A.ids.indexOf(o.id) >= 0) return false; return (knowEnemySpots(b.team, o.id) || []).some(function(q){ return q.w >= 0.5 && DM.hypot(q.x-b.x, q.y-b.y) > AMB_R; }); }).length;
      var PHs = teamIntel[b.team] && teamIntel[b.team].plantHeard, busy = !!(PHs && tick - PHs.tick < 5*TICK_HZ) || (bomb && bomb.state === "planted") ||
        bots.some(function(m){ return m !== b && m.alive && m.team === b.team && m._fc; });
      var goT = teamTac[b.team] && teamTac[b.team].go, mates = !!(goT && goT.ids && Object.keys(goT.ids).length && SITES[goT.site] && nearP(SITES[goT.site].x, SITES[goT.site].y, null, b.x, b.y, b.z, AMB_R));
      goSit = !seenNow.length && (passed + elsewhere >= foesAlive.length || busy || mates);
    }
    if(goSit){ A.ph = "go"; dlog(b, "засада", "прошли — иду в спину"); }
    else {
      // стою, где меня не видно: место — здесь, если оно укрыто от них; иначе ближайшее укрытое (общий выбор укрытия, 470)
      // (19.11, м3 р4, CT1: укрытие выбрал к Palace Exit — ближе к ним, там увидели) укрытие — не ближе к врагам, чем стою сейчас
      // (22.11, Ж23) от кого прятаться — где они по моему восприятию (видимые — где есть, услышанные — место звука A.last), не настоящие места
      if(!A.spot){ var TK = T.map(function(o){ return (b._visible && b._visible.indexOf(o) >= 0) ? o : A.last; }).filter(Boolean);
        var TC = coverThreats(b, TK), dNear = function(p){ return Math.min.apply(null, TK.map(function(o){ return DM.hypot(o.x-p.x, o.y-p.y); })); }, d0 = dNear(b);
        A.spot = coverSafe({x:b.x, y:b.y}, b.z, TC) ? {x:b.x, y:b.y} : (coverPick(pickSpots("amb"+b.id, {x:b.x, y:b.y}, COVER_CANDS, {noCache:true, team: side, rMin:0, rMax:120, minGap:20, hideFrom:TC})
          .filter(function(p){ return dNear(p) >= d0; }), coverZ(b), TC) || {x:b.x, y:b.y}); }
      var rAmb = intentProposeTask(b, A.spot, A.last, true, "ambush");
      if(!rAmb.ok && rAmb.why === "нет пути") A.spot = null;
      return ambOn(b) || ambEnd(b, "задача выше");
    }
  }
  // в спину их дорогой: сначала через via (их спавн), потом за ними
  if(ambLeavesSoloSite(b, A.via || A.last)) return ambEnd(b, "охраняю сайт");
  if(A.via){ if(DM.hypot(A.via.x-b.x, A.via.y-b.y) > 120 && !seenNow.some(function(o){ return b._visible && b._visible.indexOf(o) >= 0; })){ var rVia = intentProposeTask(b, A.via, A.last, true, "backstab"); if(!rVia.ok && rVia.why === "нет пути") A.via = null; else return ambOn(b) || ambEnd(b, "задача выше"); } else A.via = null; }
  // в спину: к последнему месту ближайшей цели, шагом; вплотную со спины — нож
  var tg = A.last.id ? teamBot(A.last.id) : null;
  if(tg && tg.alive && seenNow.indexOf(tg) >= 0 && DM.hypot(tg.x-b.x, tg.y-b.y) <= 3*KNIFE_REACH && ambPassing(b, tg) && !b._reloading){
    equipmentSetKnife(b, true);
    if(DM.hypot(tg.x-b.x, tg.y-b.y) <= KNIFE_REACH && tick >= (b._stabT || 0)){
      knifeSetStabT(b, tick + KNIFE_GAP);
      applyDamage(b, tg, KNIFE_BACK, "knife", {side: side, wkey: "KNIFE_T", reward: 1500, note: " (нож, в спину)"});
      knowSound(tg, {x: b.x, y: b.y, z: b.z, tick: tick, team: b.team, src: b.id, kind: "hit"});
    }
  }
  var rBs = intentProposeTask(b, A.last, A.goal && SITES[A.goal] ? SITES[A.goal] : A.last, true, "backstab");   // доигрываю у сайта — взгляд на сайт
  if(!rBs.ok && rBs.why === "нет пути") return ambEnd(b, "нет пути в спину");
  return ambOn(b) || ambEnd(b, "задача выше");
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function reloadSetAmmoFor(bot, value){ return bot._ammoFor = value; }
function reloadSetReloading(bot, value){ value = !!value; return bot._reloading = value; }
function reloadSetReloadUntil(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.reloadUntil = value; }
function knifeSetStabT(bot, value){ return bot._stabT = value; }
function assistRoundReset(b){ reloadSetReloadUntil(b, 0); b._amb = null; }
