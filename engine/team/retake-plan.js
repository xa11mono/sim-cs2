// [хозяева: updateRetake]
// ======================= ШАГ 6: ретейк (план §8, §11.1 п.6) =======================
// После планта у CT роли: Defuser (дефузит; предпочтительно с китом) / Cover
// (держит углы с видом на бомбу, пока идёт дефуз) / Flank (заходит с другой
// стороны) / Save (если ретейк безнадёжен — см. выше).
// Синхронизация: сначала каждый идёт к своей ТОЧКЕ СБОРА — укрытию у сайта,
// откуда бомбу не видно (не подставляться по одному под пост-плант позиции
// T); точки сбора выводятся из геометрии сами: кольцо 230-480px вокруг
// бомбы, делится на сектора по направлению, в каждом — ближайшее к CT
// укрытие. Заходят все вместе, когда у точек собралось достаточно людей —
// или раньше, если по честному расчёту иначе не успеть (путь от точки сбора
// до бомбы + дефуз > остаток таймера).
// (п.6/30 владельца 29.10, м1 р8: лайнап выбран по пути 1100, а шёл 2046 — с v469 движение платит за известных врагов, а длина «сколько
// идти» считалась без этого) длина — того же пути, по которому бот пойдёт (цена команды за известных врагов, его полоса)
function pathLenTo(b, x, y, tz){
  var Q = PATHQ_Q, kz = tz != null ? ","+Math.round(tz/32) : "";
  var gv = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  var av = typeof botAvoidClimbs === "function" ? botAvoidClimbs(b) : undefined;
  var fSig = typeof pathFireSig === "function" ? pathFireSig() : "";
  var avSig = (av && av.size) ? Array.from(av).sort().join(",") : "";
  var kp = typeof knownPathSpots === "function" ? knownPathSpots(b.team) : [];
  var kpSig = "";
  if(kp.length){
    for(var ki = 0; ki < kp.length; ki++){
      if(ki) kpSig += ";";
      kpSig += Math.round(kp[ki].x/32) + "," + Math.round(kp[ki].y/32);
    }
  }
  var key = "l"+gv+"|"+b.team+"|"+b.id+(b.walking?"|w":"")+"|"+Math.round(b.baseX/Q)+","+Math.round(b.baseY/Q)+","+Math.round((b.z||0)/32)+">"+Math.round(x/Q)+","+Math.round(y/Q)+kz+(fSig?"|f"+fSig:"")+(avSig?"|a"+avSig:"")+(kpSig?"|k"+kpSig:"");
  var p = pathQ(key, function(){ return buildWaypointPath(b.baseX, b.baseY, b.z, x, y, tz != null ? tz : 0, b.team, botLane(b), b.walking, av); });
  if(!p || !p.length){
    var d0 = DM.hypot(x - b.baseX, y - b.baseY);
    return d0 < 64 && navSameFloorZ(b.z, tz, FLOOR_TIER_Z) ? d0 : Infinity;
  }
  var L = 0, px = b.baseX, py = b.baseY;
  for(var i = 0; i < p.length; i++){ var q = p[i]; L += DM.hypot(q[0]-px, q[1]-py); px = q[0]; py = q[1]; }
  return L;
}
// (изоляция, 27.11; аудит Codex № 1–11, C4-A…C) где бомба по знанию CT — одно место для всех решений CT (сейв, ретейк, дефуз, ниндзя,
// взгляд, гранаты): видели (радар команды, датчик knowTeamLook) — точка и время; знают сайт (колл, звук планта, вывод «там не слышали»,
// увиденная бомба) — оценка по местам планта про на этом сайте (данные карты MAP.pro.plants, доли); сайт неизвестен — сайт с большим весом
// гипотез команды о T (знание, не истина); ничего — null (плана ретейка ещё нет). Истинное место бомбы не читается; «заложена» — публичное (HUD)
function ctBombSite(){
  var K = teamAgent("CT").know, cts = bots.filter(function(o){ return o.alive && o.team === "CT" && o.know; });
  var emp = (K && K.emptyPlantSites) || {};
  if(K.bombPt && !K.bombPt.gone && K.bombPt.site) return K.bombPt.site;
  var sure = cts.filter(function(o){ return o.know.plantSite && !o.know.plantGuess; })[0]; if(sure) return sure.know.plantSite;
  if(K.plantSite && !emp[K.plantSite]) return K.plantSite;
  var g = cts.filter(function(o){ return o.know.plantSite && !emp[o.know.plantSite]; })[0]; if(g) return g.know.plantSite;
  var B = belief.CT || {}, m = {}; Object.keys(SITES).forEach(function(X){ if(!emp[X]) m[X] = 0; });
  Object.keys(B).forEach(function(eid){ var P = B[eid]; for(var i = 0; i < P.length; i++){ if(!P[i] || !BZ.cent[i]) continue; var X = knowNearestSite(BZ.cent[i].x, BZ.cent[i].y); if(X in m) m[X] += P[i]; } });
  var best = null; Object.keys(m).forEach(function(X){ if(m[X] > 0 && (!best || m[X] > m[best])) best = X; });
  if(best) return best;
  var leftSites = Object.keys(SITES).filter(function(X){ return !emp[X]; });
  if(leftSites.length === 0 && Object.keys(SITES).length > 0){
    if(K){ K.emptyPlantSites = {}; K.checkedPlantPts = {}; }
    var nearS = null, nearD = Infinity;
    Object.keys(SITES).forEach(function(X){
      var d = cts.reduce(function(acc, c){ return Math.min(acc, DM.hypot(c.x - SITES[X].x, c.y - SITES[X].y)); }, Infinity);
      if(d < nearD){ nearD = d; nearS = X; }
    });
    return nearS || Object.keys(SITES)[0] || null;
  }
  return Object.keys(emp).length > 0 && leftSites.length === 1 ? leftSites[0] : (leftSites[0] || null);
}
function ctBombKnow(){
  var P = teamAgent("CT").know.bombPt;
  // (изоляция, 27.11; ПК 350, м19 обеих карт — падение retakeUtil: GEO[undefined]) видели бомбу лежащей, а потом объявлен плант (публично) —
  // та точка устарела: бомбу подняли и заложили; дальше — по сайту, как без точки
  if(P && P.state !== "planted" && bomb && bomb.state === "planted") P = null;
  if(P && !P.gone) return {x: P.x, y: P.y, z: P.z, site: P.site, exact: true, state: P.state};
  if(!bomb || bomb.state !== "planted") return null;
  var site = ctBombSite(); if(!site) return null;
  var plantPts = sitePlantPro(site), sx = 0, sy = 0, sw = 0;
  plantPts.forEach(function(q){ var w = q.share || 1; sx += q.x*w; sy += q.y*w; sw += w; });
  var c = sw ? walk({x: sx/sw, y: sy/sw}) : {x: SITES[site].x, y: SITES[site].y};
  return {x: c.x, y: c.y, z: null, site: site, exact: false, state: "planted"};
}
// точка для расчётов (путь, укрытие, урон) — по знанию; знания нет — null
function ctBombPos(){ return ctBombKnow(); }
function computeApproaches(cts){
  var bp = ctBombPos(); if(!bp || !bp.site) return [];
  var site = bp.site;
  var tIn = (site && GEO[site] ? [GEO[site].tEntry].concat(entryPts(site) || []) : []).filter(function(q){ return q && q.x != null; });
  var hidden1 = function(x, y){ var bpZ = bp.z != null ? bp.z : visFloorAt(bp.x, bp.y); var hz = visFloorAt(x, y, bpZ); return !hasLOS(x, y, bp.x, bp.y, hz, bpZ) && !tIn.some(function(q){ return hasLOS(x, y, q.x, q.y, hz, q.z != null ? q.z : visFloorAt(q.x, q.y, bpZ)); }); };
  var hidden = function(x, y){ return hidden1(x, y) && [[14,0],[-14,0],[0,14],[0,-14]].every(function(o){ return insideSolidWall(x+o[0], y+o[1]) || hidden1(x+o[0], y+o[1]); }); };
  var sectors = {};
  var rawHidden = [];
  NAVAREAS.forEach(function(z){
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z);
    var d = DM.hypot(c.x-bp.x, c.y-bp.y);
    if(d < 230 || d > 480 || insideSolidWall(c.x, c.y)) return;
    if(!hidden(c.x, c.y)) return;
    var ang = DM.atan2(c.y-bp.y, c.x-bp.x);
    var sec = Math.floor(((ang + Math.PI) / (Math.PI*2)) * 6) % 6;
    var dCT = DM.hypot(c.x-CT_SPAWN.x, c.y-CT_SPAWN.y);
    var zid = zoneIdAt(c.x, c.y), zSt = zid && typeof zoneState === "function" ? zoneState("CT", zid) : null;
    var threatPen = zSt ? ((zSt.flags.enemy || zSt.flags.lost) ? 260 : zSt.mass * 120) : 0;
    var sc = dCT*0.6 + d*0.4 + threatPen;
    var item = {x:c.x, y:c.y, sc:sc, sec:sec};
    rawHidden.push(item);
    if(!sectors[sec] || sc < sectors[sec].sc) sectors[sec] = item;
  });

  var liveCts = (cts && cts.length) ? cts : bots.filter(function(o){ return o.team === "CT" && o.alive && !o._saveSpot; });
  var avgAggr = liveCts.length ? liveCts.reduce(function(a, b){ return a + prof(b, "aggr"); }, 0) / liveCts.length : 0.5;
  var leftS = (bomb && bomb.state === "planted") ? (bombTimeLeftTicks() / TICK_HZ) : 30;
  var pattern = "split";
  if(liveCts.length <= 2 && leftS < 13) pattern = "singlePush";
  else if(liveCts.length >= 2 && (avgAggr >= 0.62 || leftS < 18 || hashRand(roundNum*83 + matchNum*17) < 0.35)) pattern = "sameZoneDual";

  var list = Object.keys(sectors).map(function(k){ return sectors[k]; }).sort(function(a,b){ return a.sc - b.sc; });
  var sameOk = pattern === "sameZoneDual";
  var conflict = function(arr, x, y, sec){
    return arr.some(function(q){
      if(sameOk && arr.length === 1) return DM.hypot(q.x - x, q.y - y) < 110;
      var dd = Math.abs(q.sec - sec); return Math.min(dd, 6-dd) < 2;
    });
  };
  var out = [];
  list.forEach(function(p){
    if(out.length >= (pattern === "singlePush" ? 1 : 3)) return;
    if(conflict(out, p.x, p.y, p.sec)) return;
    out.push(p);
  });
  if(sameOk && out.length === 1){
    rawHidden.sort(function(a, b){ return a.sc - b.sc; });
    for(var rh = 0; rh < rawHidden.length && out.length < 2; rh++){
      var rp = rawHidden[rh];
      if(DM.hypot(rp.x - out[0].x, rp.y - out[0].y) >= 110 && DM.hypot(rp.x - out[0].x, rp.y - out[0].y) <= 450) out.push(rp);
    }
  }
  if(POS[site]){
    var named = [];
    POS[site].ctRetake.forEach(function(n){
      var zp = zonePoint(n, bp); if(!zp) return;
      var d = DM.hypot(zp.x-bp.x, zp.y-bp.y); if(d < 180 || d > 650) return;
      var sp = pickSpots("rt:"+n, zp, 1, {team: "CT", rMax:110, minGap:40, hideFrom:[bp].concat(tIn)})[0] || zp;
      if(!hidden(sp.x, sp.y)) return;
      var ang = DM.atan2(sp.y-bp.y, sp.x-bp.x), sec = Math.floor(((ang + Math.PI) / (Math.PI*2)) * 6) % 6;
      if(conflict(named, sp.x, sp.y, sec)) return;
      named.push({x:sp.x, y:sp.y, sec:sec, name:n});
    });
    if(named.length){
      out.forEach(function(p){ if(named.length < (pattern === "singlePush" ? 1 : 3) && !conflict(named, p.x, p.y, p.sec)) named.push(p); });
      out = named.slice(0, pattern === "singlePush" ? 1 : 3);
    }
  }
  if(!out.length){ var gs = GEO[site]; out.push({x:gs.ctEntry.x, y:gs.ctEntry.y, sec:0}); }
  out.pattern = pattern;
  return out;
}
// (v347, отметка владельца: kyousuke у бомбы, а пишется «сбор на ретейк») точка сбора ближе 300 ед. к бомбе — «у бомбы»: тот же
// сбор (ждёт своих), только подпись (тег gatherSite… тоже начинается с gather)
// (v359, владелец: «когда игрок один, у него тоже "ждёт своих на ретейк"») один живой CT своих не ждёт — «ретейк в одиночку: подход»
function gTag(b, R){ var i = R.assign[b.id]||0, a = R.approaches[i];
  if(bots.filter(function(o){ return o.team === "CT" && o.alive && !o._saveSpot; }).length <= 1) return "gatherSolo"+i;
  var bp = ctBombPos(); return (a && bp && DM.hypot(a.x-bp.x, a.y-bp.y) < 300 ? "gatherSite" : "gather")+i; }
var RT_WAIT = 3, RT_GAP = 400;   // RT_GAP, ед.: второй CT от первого при заходе у про — медиана 411 (322 ретейка Mirage)
var _rtw = 0;   // с — у про второй заходит через ~3 с после первого (комментарий «need» ниже; демки)
function updateRetake(cts){
  var kn = ctBombKnow(); if(!kn){ if(bomb) bomb.retake = null; return; }
  var alive = cts.filter(function(b){ return !b._saveSpot; });
  if(!alive.length) return;
  var kv = kn.site + (kn.exact ? "@" + kn.x + "," + kn.y : ""), R = bomb.retake;
  if(R && R.kv !== kv){
    var apUpd = computeApproaches(alive);
    R.approaches = apUpd; R.kv = kv; R.pattern = apUpd.pattern || R.pattern || "split";
    Object.keys(R.assign).forEach(function(id){ if(R.assign[id] >= R.approaches.length) delete R.assign[id]; });
    logEvent("CT: ретейк — уточнили, где бомба (" + kn.site + (kn.exact ? ", видели" : ", оценка") + "): точки сбора заново");
  }
  if(!R){
    var apInit = computeApproaches(alive);
    R = bomb.retake = {approaches: apInit, assign:{}, phase:"gather", goTick:-1, kv: kv, pattern: apInit.pattern || "split"};
    logEvent("CT: ретейк "+kn.site+" ("+R.pattern+") — "+R.approaches.length+" точк"+(R.approaches.length===1?"а":"и")+" сбора"+
      (R.approaches.some(function(a){ return a.name; }) ? " ("+R.approaches.map(function(a){ return a.name || "укрытие"; }).join(", ")+")" : ""));
  }
  var main = R.approaches[0];
  alive.forEach(function(b){
    if(R.assign[b.id] !== undefined) return;
    var bi = 0, bd = Infinity;
    // (v518c, пак 09.11 п.8; владелец Р-31: «могли пройти в Маркет … зачем перебивать, когда уже почти дошли» — точка сбора была ближайшей по прямой,
    // путь к ней — через Geyser, мид и Short) ближайшая по пути от того места, где бот сейчас (путь на пару «бот — точка» — один раз, при назначении)
    R.approaches.forEach(function(a, i){ var d = pathLenTo(b, a.x, a.y); if(d < bd){ bd = d; bi = i; } });
    R.assign[b.id] = bi;
  });
  if(alive.length >= 3 && R.approaches.length > 1 && !R.flankSet){
    R.flankSet = true;
    var onMain = alive.filter(function(b){ return R.assign[b.id] === 0; });
    if(onMain.length === alive.length){
      var far = onMain.slice().sort(function(a,b){ return DM.hypot(b.baseX-main.x,b.baseY-main.y) - DM.hypot(a.baseX-main.x,a.baseY-main.y); })[0];
      R.assign[far.id] = 1;
    }
  }
  // (v464, владелец: «почему дефузит не ближайший?») дефузер — тот, кто раньше всех снимет бомбу: время дойти по карте
  // (по зонам, а не по прямой — сквозь стены «близко» не считается) + сам дефуз 5 с с китом / 10 без. Раньше выбирался
  // один раз в начале ретейка и оставался, пока жив: в m17 р27 (облако) sh1ro стоял в 100 ед. от бомбы с китом, а дефузер
  // magixx ушёл на CT-спавн — бомба взорвалась. Теперь пересмотр каждый тик, но смена — только если другой успеет
  // заметно раньше (на 2 с — проектное число, чтобы двое не перекидывали роль туда-сюда) и дефузер ещё не сел дефузить.
  var defT = function(b){ return defuseEta(b); };   // (Г1) путь по навмешу; дефузит — остаток
  var def = null, tBest = Infinity;
  alive.forEach(function(b){ var t = defT(b); if(t < tBest){ tBest = t; def = b; } });
  var prevDef = R.defId && alive.filter(function(b){ return b.id === R.defId; })[0];
  if(prevDef && def !== prevDef && (prevDef.defusing || defT(prevDef) - tBest < 2)) def = prevDef;
  if(def && prevDef && def !== prevDef && R.phase === "go") voiceLog("CT", "rtdef", def.id, "я ближе — дефужу я");
  if(def) R.defId = def.id;
  alive.forEach(function(b){ retakeSetRetakeRole(b, (b === def) ? "defuser" : (R.assign[b.id] !== 0 ? "flank" : "cover")); });
  if((R.phase === "gather" || R.phase === "util") && def && ninjaOk()){
    var tLeftN = bombTimeLeftTicks()/TICK_HZ;
    if(tLeftN > defuseEta(def) + 1){
      R.phase = "go"; R.goTick = tick; R.ninja = tick; R.entryId = "-";
      voiceLog("CT", "ninja", def.id, "их нет у бомбы — тихо дефузю, прикройте");
      logEvent("CT: ниндзя-дефуз — все T известны далеко от бомбы");
    }
  }
  // (v257, К3) живых T нет (по табло знает любой) — собираться не от кого: все сразу к бомбе, дефузер дефузит
  if(aliveCount("T") === 0 && !R.allDead){
    R.phase = "go"; if(R.goTick < 0) R.goTick = tick; R.entryId = "-"; R.allDead = true;
    if(def) voiceLog("CT", "alldead", def.id, "их больше нет — бегу дефузить, остальные к бомбе");
    logEvent("CT: ретейк — живых T нет, сразу на бомбу");
  }
  if(R.phase === "gather"){
    // (док 6, п.9: р5 CT убили троих на сайте, стояли в 36–220 от бомбы — и ушли на точки сбора за 200–390, потом обратно; у про от смерти
    // последнего T у бомбы до конца дефуза — 6,6 с, медиана) точка сбора — чтобы зайти вместе, а не по одному; кто уже ближе к бомбе, чем его
    // точка сбора, — уже зашёл: он «на месте»
    var atAp = function(b, a){
      if(!a || !navSameFloorZ(b.z, a.z != null ? a.z : kn.z, FLOOR_TIER_Z)) return false;
      if(DM.hypot(a.x-b.baseX, a.y-b.baseY) < 70) return true;
      var lpB = pathLenTo(b, kn.x, kn.y, kn.z), ptsA = pathPts(a.x, a.y, kn.x, kn.y, a.z != null ? a.z : kn.z, kn.z);
      return ptsA.length > 0 && lpB < polyLen(ptsA);
    };
    var ready = alive.filter(function(b){ return atAp(b, R.approaches[R.assign[b.id]]); }).length;
    // (v583a, владелец 17.11: «сделай нормальный ретейк — посмотри, как ретейкают про»; 322 ретейка Mirage, CT ≥ 2: когда первый у бомбы, второй
    // от него — медиана 411 ед., заходят с одной стороны (разница 21°, зажим 15 %), а стоял ли первый перед заходом ≥ 2 с — 7 %: про не ждут
    // на точке, а сходятся на ходу) путь каждого CT до своей точки — раз в 8 тиков (R.apDist, читает и ход — 535: кто впереди, идёт шагом);
    // «рядом» — на точке или не дальше RT_GAP по пути: заход, когда рядом все, кто успевает (было: все стоят на точках)
    if(!R.apDist || tick % 8 === 0){ R.apDist = {}; alive.forEach(function(b){ var ap = R.approaches[R.assign[b.id]]; if(ap) R.apDist[b.id] = atAp(b, ap) ? 0 : pathLenTo(b, ap.x, ap.y); }); }
    var near = alive.filter(function(b){ var d = R.apDist[b.id]; return d != null && d <= RT_GAP/PX_UNITS; }).length;
    var need = Math.min(alive.length, alive.length >= 3 ? 3 : alive.length);
    // у про второй заходит через ~3с после первого, у ботов было 5с: ждём
    // каждого, кто успевает дойти до своей точки сбора и ещё зайти на дефуз
    var sL = bombTimeLeftTicks()/TICK_HZ, aD = R.approaches[R.assign[def.id]] || R.approaches[0];
    var gN = defuseEta(def, aD) + 1.5;
    need = alive.filter(function(b){ var ap = R.approaches[R.assign[b.id]] || aD; return evalTravel(b, ap, {budgetSec: sL - gN - 2}).ok; }).length;
    need = Math.max(1, need);
    if(!R.gStart) R.gStart = tick;
    var secsLeft = bombTimeLeftTicks()/TICK_HZ;
    // сколько нужно на заход: от точки сбора до бомбы + дефуз
    var a0 = R.approaches[R.assign[def.id]];
    var goNeed = defuseEta(def, a0) + 1.5;
    var late = secsLeft - goNeed < 3;
    // (v370, владелец: «kyousuke после фрага стоит на сборе и ждёт, хотя может играть сам» — снимок р3: 12 с на Bench, T один с 46 HP)
    // инициатива: ждём своих, только пока нас на точках меньше, чем живых T (киллфид — это знает и живой игрок); на точке —
    // только здоровые (HP > LOW_HP). Временное правило владельца (16.10) — потом заменить на числа из демок (сколько про ждут на сборе)
    var readyFit = alive.filter(function(b){ return atAp(b, R.approaches[R.assign[b.id]]) && b.hp > LOW_HP; }).length;
    var initiative = readyFit >= 1 && readyFit >= aliveCount("T") && ready < need;
    // (v583a, владелец 17.11: «долго ретейкают»; поровну — 2 против 2: первый у бомбы 20,1 с у ботов против 11,6 у про) первый на точке ждёт
    // остальных не дольше RT_WAIT — у про второй заходит через ~3 с после первого (тот же замер, что выше в «need»); дольше — заходит
    if(ready >= 1 && !R.firstAt) R.firstAt = tick; else if(!ready) R.firstAt = 0;
    var avgAggrRt = alive.reduce(function(a, b){ return a + prof(b, "aggr"); }, 0) / Math.max(1, alive.length);
    var avgDiscRt = alive.reduce(function(a, b){ return a + prof(b, "disc"); }, 0) / Math.max(1, alive.length);
    var waitSec = Math.max(1.5, Math.min(4.5, RT_WAIT * (1.2 - 0.45 * avgAggrRt + 0.2 * (avgDiscRt - 0.5))));
    var waited = R.firstAt && tick - R.firstAt >= waitSec*TICK_HZ;
    if(waited && ready < need) logEvent("CT: ретейк — ждали остальных " + waitSec.toFixed(1) + " с — заходим");
    if((ready >= 1 && near >= need) || late || initiative || waited){
      if(initiative) logEvent("CT: ретейк — нас на точках "+readyFit+", живых T "+aliveCount("T")+" — заходим, не дожидаясь остальных");
      if(!R.entryId) retakeEntryPick(R, alive, def);
      var util = !late && alive.length >= 2 && retakeUtil(R, alive);
      if(util && util.waitPop){ R.phase = "util"; R.utilTick = tick;
        logEvent("CT: ретейк — все на точках ("+ready+"/"+alive.length+"), "+util.label+" — заход под гранаты"); }
      else { R.phase = "go"; R.goTick = tick;
        logEvent("CT: ретейк — заходим! ("+ready+"/"+alive.length+" на точках"+(util ? ", "+util.label : "")+(late ? ", время поджимает" : "")+")"); }
    }
    R.ready = ready; R.need = need;
  }
  if(R.phase === "util"){
    var popped = nadeFlags["pop:ретейк"] !== undefined && tick - nadeFlags["pop:ретейк"] >= 6;
    var lateU = bombTimeLeftTicks()/TICK_HZ - ((def ? defuseEta(def) : 400/SPEED*1.3 + 10) + 1.5) < 3;
    if(popped || tick - R.utilTick > 2.2*TICK_HZ || lateU){
      R.phase = "go"; R.goTick = tick;
      logEvent("CT: ретейк — заходим"+(popped ? " под флешку!" : "!"));
    }
  }
  // дефуз под смоком: дефузер подходит к бомбе — смок на неё (его или тиммейта),
  // T с пост-плант позиций не видят того, кто дефузит
  if(R.phase === "go" && !nadeFlags.defSmoke && def && aliveCount("T") > 0){
    // (после изоляции, разбор тактика 27.11) смок кладут на бомбу, которую видели (знание точное): оценка по местам планта — облако, смок
    // лёг бы в пустое место; подходящий дефузер бомбу увидит — знание станет точным (датчик knowTeamLook)
    var bpS = ctBombPos(), dDef = bpS ? DM.hypot(def.x-bpS.x, def.y-bpS.y) : Infinity;
    if(bpS && bpS.exact && dDef < 420 && !smokeCovered(bpS.x, bpS.y, "CT")){
      var smk = [def].concat(alive.filter(function(b){ return b !== def; })).filter(function(b){ return b.nades && b.nades.smoke > 0 && !b.nadeTask && DM.hypot(b.x-bpS.x, b.y-bpS.y) < NADE_THROW_RANGE; })[0];
      if(smk && intentProposeNade(smk, "smoke", bpS, "смок на бомбу — дефуз под ним", {
        now: true,
        acceptAction: {
          nadeFlags: { defSmoke: tick },
          voice: { key: "defsmk", senderId: smk.id, txt: smk === def ? "кидаю смок на бомбу, дефужу под ним" : "смок на бомбу — "+def.id+", дефузь под ним" }
        }
      }).ok){ /* defSmoke set on commit */ }
    }
  }
  // первый входящий: не дефузер, из основной точки захода, ближе всех к бомбе
  if(R.phase === "go" && !R.entryId) retakeEntryPick(R, alive, def);
}
// первый входящий: не дефузер, из основной точки захода, ближе всех к бомбе. (00_PLAN, ответы владельца 3 и 7А, 05.11) выбирается до
// флешки: флешку кидает не он — «под флешку выходит не тот, кто кидает» (раньше оба — ближайший к бомбе, обычно один и тот же бот)
function retakeEntryPick(R, alive, def){
  var bp = ctBombPos(); if(!bp){ R.entryId = "-"; return; }   // (изоляция, 27.11) где бомба — по знанию CT
  var ents = alive.filter(function(b){ return b !== def; });
  ents.sort(function(a, c){ return ((R.assign[a.id] === 0 ? 0 : 300) + DM.hypot(a.x-bp.x, a.y-bp.y)) - ((R.assign[c.id] === 0 ? 0 : 300) + DM.hypot(c.x-bp.x, c.y-bp.y)); });
  R.entryId = ents[0] ? ents[0].id : "-";
  if(ents[0]) voiceLog("CT", "rtentry", ents[0].id, "захожу первым, "+(def ? def.id+" дефузит за мной" : "прикрывайте"));
}
// (v654 Фаза E, Раздел 9) Независимая координация утилиты ретейка: отсутствие флешки не блокирует молотов/HE/смок
function retakeUtil(R, alive){
  var bp = ctBombPos(); if(!bp) return null;
  var def = alive.filter(function(b){ return b.id === R.defId; })[0];
  var rank = function(b){ return b.id === R.entryId ? 2 : b === def ? 1 : 0; };
  var sortCands = function(list){ return list.slice().sort(function(a, c){ return rank(a) - rank(c) || DM.hypot(a.x-bp.x, a.y-bp.y) - DM.hypot(c.x-bp.x, c.y-bp.y); }); };
  var L = kvLast("CT"), parts = [], waitPop = false;
  var freshTs = [];
  for(var id in L){
    var e = L[id], eo = teamBot(id);
    if(!eo || !eo.alive || eo.team !== "T" || tick - e.tick > 10*TICK_HZ) continue;
    if(DM.hypot(e.x-bp.x, e.y-bp.y) <= 650) freshTs.push({ id: id, pt: e });
  }
  var pickPostTarget = function(avoidBombR){
    var pts = [];
    if(freshTs.length){
      freshTs.forEach(function(ft){
        if(avoidBombR && DM.hypot(ft.pt.x-bp.x, ft.pt.y-bp.y) < avoidBombR) return;
        if(alive.some(function(a){ return DM.hypot(a.x-ft.pt.x, a.y-ft.pt.y) < 110; })) return;
        pts.push({ pt: { x: ft.pt.x, y: ft.pt.y, z: ft.pt.z }, w: 2.0 });
      });
    }
    var P = POS && POS[bp.site] && POS[bp.site].tPost;
    if(P && typeof zonePoint === "function"){
      P.forEach(function(n){
        var zp = zonePoint(n, bp); if(!zp) return;
        if(avoidBombR && DM.hypot(zp.x-bp.x, zp.y-bp.y) < avoidBombR) return;
        if(alive.some(function(a){ return DM.hypot(a.x-zp.x, a.y-zp.y) < 110; })) return;
        var zi = typeof bzOf === "function" ? bzOf(zp.x, zp.y, true, zp.z) : -1;
        var bm = (zi >= 0 && typeof beliefCount === "function") ? beliefCount("CT", [zi]) : 0.2;
        if(bm >= 0.22) pts.push({ pt: zp, w: 0.5 + bm });
      });
    }
    pts.sort(function(a, b){ return b.w - a.w; });
    return pts[0] ? pts[0].pt : null;
  };

  var maxRtDist = Math.round(NADE_THROW_RANGE * 0.95);
  // 1. Флешка на известного T или на бомбу
  if(!nadeFlags.retakeFlash){
    var flCands = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.flash > 0; }));
    for(var fi = 0; fi < flCands.length; fi++){
      var fl = flCands[fi], tgtF = {x: bp.x, y: bp.y}, bestA = Infinity;
      freshTs.forEach(function(ft){ var dd = DM.hypot(ft.pt.x-fl.x, ft.pt.y-fl.y); if(dd <= maxRtDist && dd < bestA){ bestA = dd; tgtF = {x:ft.pt.x, y:ft.pt.y, z:ft.pt.z}; } });
      if(DM.hypot(tgtF.x - fl.x, tgtF.y - fl.y) > maxRtDist) continue;
      var flTxt = "даю флешку "+(tgtF.x === bp.x && tgtF.y === bp.y ? "на бомбу" : "на "+calloutName(tgtF.x, tgtF.y))+" — заходим на хлопок";
      if(intentProposeNade(fl, "flash", tgtF, "ретейк", {bkey:"CT.retake.flash."+bp.site, now:true, throwVoice:{key:"rtflash", text:flTxt}, acceptAction: { nadeFlags: { retakeFlash: true } }}).ok){
        waitPop = true;
        parts.push(fl.id+" — флеш");
        break;
      }
    }
  }

  // 2. Зажигательная / молотов на известную постплант-позицию T (вдали от самой бомбы, чтобы не мешать дефузу)
  if(!nadeFlags.retakeFire){
    var fbCands = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && ((b.nades.inc||0) + (b.nades.molly||0)) > 0; }));
    var fTgt = fbCands.length ? pickPostTarget(120) : null;
    if(fTgt){
      for(var fbi = 0; fbi < fbCands.length; fbi++){
        var fb = fbCands[fbi];
        if(DM.hypot(fTgt.x - fb.x, fTgt.y - fb.y) > maxRtDist) continue;
        var fKey = (fb.nades.inc || 0) > 0 ? "inc" : "molly";
        if(intentProposeNade(fb, fKey, fTgt, "ретейк: огонь на постплант", {bkey:"CT.retake.fire."+bp.site, now:true, acceptAction: { nadeFlags: { retakeFire: true } }}).ok){
          parts.push(fb.id+" — огонь");
          break;
        }
      }
    }
  }

  // 3. HE граната по известному T или вероятному постплант-углу
  if(!nadeFlags.retakeHe){
    var heCands = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.he > 0; }));
    var heTgt = heCands.length ? pickPostTarget(0) : null;
    if(heTgt){
      for(var hi = 0; hi < heCands.length; hi++){
        var heb = heCands[hi];
        if(DM.hypot(heTgt.x - heb.x, heTgt.y - heb.y) > maxRtDist) continue;
        if(intentProposeNade(heb, "he", heTgt, "ретейк: HE на постплант", {bkey:"CT.retake.he."+bp.site, now:true, acceptAction: { nadeFlags: { retakeHe: true } }}).ok){
          parts.push(heb.id+" — HE");
          break;
        }
      }
    }
  }

  // 4. Смок отрезать актуальную угрозу T + смок на линию AWP
  if(!nadeFlags.retakeSmoke && !(teamTac.CT && teamTac.CT.saving) && retakeCutUseful()){
    var smTgt = retakeSmokeTarget(bp);
    var smr = smTgt ? sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.smoke > 0; }))[0] : null;
    if(smr && intentProposeNade(smr, "smoke", smTgt, "отрезать угрозу T", {bkey:"CT.retake.smoke."+bp.site, now:true, acceptAction: { nadeFlags: { retakeSmoke: true } }}).ok){
      waitPop = true;
      parts.push(smr.id+" — смок");
    }
  }
  if(!nadeFlags.retakeAwpSmoke){
    var awpT = null;
    for(var eidR in L){ var loR = L[eidR]; if(loR.src !== "spotted" || tick - loR.tick > 10*TICK_HZ) continue; var eR = teamBot(eidR);
      if(eR && eR.alive && teamSawGun("CT", eidR, "AWP") && DM.hypot(loR.x-bp.x, loR.y-bp.y) < 1000){ awpT = loR; break; } }
    if(awpT){
      var ap0 = R.approaches[0] || bp;
      var smA = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.smoke > 0; }))[0];
      var spA = {x: awpT.x + (ap0.x-awpT.x)*0.4, y: awpT.y + (ap0.y-awpT.y)*0.4};
      if(smA && intentProposeNade(smA, "smoke", spA, "ретейк: смок на AWP", {
        now: true,
        acceptAction: {
          nadeFlags: { retakeAwpSmoke: true },
          voice: { key: "rtawp", senderId: smA.id, txt: "у них AWP "+calloutName(awpT.x, awpT.y)+" — смок на его линию" }
        }
      }).ok){
        waitPop = true;
        parts.push(smA.id+" — смок AWP");
      }
    }
  }
  return parts.length ? { label: parts.join(", "), waitPop: waitPop } : null;
}
