// [хозяева: buyNades, smokeBlocks, smokeBulletHole, smokeHoleParts] ======================= ШАГ 5: гранаты (план §7) =======================
// Смок (перекрывает обзор), флешка (ослепляет тех, кто смотрит в её сторону),
// HE (урон), молотов/зажигалка (горящая зона, в неё не заходят, из неё бегут).
// Полёт — по прямой с затуханием скорости и отскоком от стен (стены у нас
// в полный рост, так что "перекинуть через стену" нельзя — бросают, когда
// точка видна). Покупаются по экономике, используются тактиками: T на выходе
// смокают вход CT и позицию опорника, энтри заходит под свою флешку, молотов
// выжигает опорника; CT молотовом/HE задерживают выход, флешкой заходят на
// ретейк; T на пост-планте кидают молотов на бомбу, когда CT дефузят.
var NADE = {
  smoke:  {name:"дым",     cs2:"weapon_smokegrenade", price:300, fuse:192, radius:BAL.smokeR, life:BAL.smokeLife*64},
  flash:  {name:"флешка",  cs2:"weapon_flashbang",    price:200, fuse:100},
  // (v321, М22) урон CS2: 98, сквозь броню 57,5 % (csdb.gg/weapon/he-grenade); радиус 350 ед. игры = 140 ед. карты —
  // число CS:GO (weapons script), для CS2 источник не найден — проектное число. Было: 57 урона, радиус 190, броня ×0,5
  he:     {name:"HE",      cs2:"weapon_hegrenade",    price:300, fuse:100, radius:140, dmg:98, armorK:0.575},
  // CS2 Molotov (T): $400, inferno_flame_lifetime 7.0, inferno_max_range 150, inferno_spread_speed_mult 1
  molly:  {name:"молотов", cs2:"weapon_molotov",      price:400, fuse:90, radius:60, maxRangeU:150, flameRU:28, spacingU:42, maxFlames:16, spreadTicks:48, life:BAL.mollyLife*64, dps:40},
  // CS2 Incendiary Grenade (CT): $500, inferno_flame_lifetime_incendiary 5.5, inferno_max_range_ct 110, inferno_spread_speed_mult_ct 10
  inc:    {name:"зажигательная", cs2:"weapon_incgrenade", price:500, fuse:90, radius:44, maxRangeU:110, flameRU:26, spacingU:34, maxFlames:16, spreadTicks:8, life:BAL.incLife*64, dps:40}
};
function isFireNade(t){ return t === "molly" || t === "molotov" || t === "weapon_molotov" || t === "inc" || t === "incgrenade" || t === "weapon_incgrenade" || t === "incendiary"; }
function nadeCanonType(t){
  if(t === "inc" || t === "incgrenade" || t === "weapon_incgrenade" || t === "incendiary") return "inc";
  if(t === "molly" || t === "molotov" || t === "weapon_molotov") return "molly";
  if(t === "weapon_smokegrenade" || t === "smokegrenade") return "smoke";
  if(t === "weapon_flashbang" || t === "flashbang") return "flash";
  if(t === "weapon_hegrenade" || t === "hegrenade") return "he";
  return t;
}
function fireNadeForTeam(team){ return team === "CT" ? "inc" : "molly"; }
function fireNadeOwned(b){ var N = b && b.nades; if(!N) return null; return (N.inc||0) > 0 ? "inc" : (N.molly||0) > 0 ? "molly" : null; }
function fireNadeCount(b){ var N = (b && b.nades) || b; return N ? ((N.molly||0) + (N.inc||0)) : 0; }
function nadeTotalCount(N){ return N ? ((N.smoke||0) + (N.flash||0) + (N.he||0) + (N.molly||0) + (N.inc||0)) : 0; }
function fireScaleU(){ return (typeof MAP !== "undefined" && MAP && MAP.pxUnits) ? MAP.pxUnits : 2.5; }
function fireDef(t){ return nadeCanonType(t) === "inc" ? NADE.inc : NADE.molly; }
function fireRangePx(t){ var d = fireDef(t); return d.maxRangeU / fireScaleU(); }
function fireMaxLife(f){ return fireDef(f && f.type).life; }
function fireWkey(t){ return nadeCanonType(t) === "inc" ? "INC" : "MOLOTOV"; }
function fireBuildFlames(fx, fy, fz, type, seed){
  var d = fireDef(type), K = fireScaleU(), maxR = d.maxRangeU / K, sp = d.spacingU / K, fr = d.flameRU / K;
  var z0 = (fz != null && typeof visFloorAt === "function") ? visFloorAt(fx, fy, fz) : fz;
  var nodes = [{x: fx, y: fy, z: z0, r: fr, d: 0, depth: 0, delay: 0}];
  var q = [0], qi = 0, s = (seed || (Math.round(fx*17 + fy*31) + 1)) | 0;
  while(qi < q.length && nodes.length < d.maxFlames){
    var p = nodes[q[qi++]], baseA = typeof hashRand === "function" ? hashRand(s + qi*73) * Math.PI * 2 : 0;
    for(var branch = 0; branch < 6 && nodes.length < d.maxFlames; branch++){
      var j1 = typeof hashRand === "function" ? hashRand(s + p.depth*97 + qi*31 + branch*13) : 0.5;
      var j2 = typeof hashRand === "function" ? hashRand(s + p.depth*53 + qi*19 + branch*29) : 0.5;
      var ang = baseA + branch*(Math.PI/3) + (j1 - 0.5)*0.45;
      var step = sp * (0.85 + 0.30*j2);
      var cx = p.x + DM.cos(ang)*step, cy = p.y + DM.sin(ang)*step;
      var dc = DM.hypot(cx - fx, cy - fy);
      if(dc > maxR) continue;
      if(typeof insideSolidWall === "function" && insideSolidWall(cx, cy)) continue;
      if(typeof crossesWall === "function" && crossesWall(p.x, p.y, cx, cy)) continue;
      var cz = (p.z != null && typeof visFloorAt === "function") ? visFloorAt(cx, cy, p.z) : p.z;
      if(cz != null && p.z != null && Math.abs(cz - p.z) > 48) continue;
      var tooClose = false;
      for(var k = 0; k < nodes.length; k++) if(DM.hypot(nodes[k].x - cx, nodes[k].y - cy) < sp*0.62){ tooClose = true; break; }
      if(tooClose) continue;
      var dp = p.depth + 1; if(dp > 4) continue;
      var ratio = Math.min(1, (dc / Math.max(1, maxR))*0.75 + dp*0.08);
      nodes.push({x: cx, y: cy, z: cz, r: fr, d: dc, depth: dp, delay: Math.round(d.spreadTicks * ratio)});
      q.push(nodes.length - 1);
    }
  }
  return nodes;
}
function fireSmoked(f, smokesList){
  var list = smokesList || smokes; if(!list || !list.length) return false;
  var r0 = typeof fireRadiusNow === "function" ? fireRadiusNow(f) : fireRangePx(f && f.type);
  return list.some(function(sm){
    var sr = smokeRadiusNow(sm);
    if(f.flames && f.flames.length){
      var age = tick - f.born;
      for(var i = 0; i < f.flames.length; i++){
        var fl = f.flames[i];
        var flZ = fl.z != null ? fl.z : f.z;
        if(sm.z != null && flZ != null && (flZ < sm.z - 24 || flZ > sm.z + 128)) continue;
        if(age >= fl.delay && DM.hypot(sm.x - fl.x, sm.y - fl.y) < sr + fl.r*1.15) return true;
      }
      return false;
    }
    if(sm.z != null && f.z != null && (f.z < sm.z - 24 || f.z > sm.z + 128)) return false;
    return DM.hypot(sm.x - f.x, sm.y - f.y) < sr + r0*MOLLY_SMOKE_TOUCH;
  });
}
var NADE_THROW_RANGE = 820;
var NADE_HEAR_R = 550; // раздел 11.1: с какого расстояния слышно чеку/бросок гранаты противника
var nadesInAir = [];   // {type, x,y, vx,vy, born, thrower, team, trail:[]}
var nadeLandHistory = {A:[], B:[]}; // раздел 11.1: где команда обычно кидает молотов/HE по сайту, по матчу
function recordNadeLand(n){
  if(!isFireNade(n.type) && n.type !== "he") return;
  (typeof mapSiteKeys === "function" ? mapSiteKeys() : ["A","B"]).forEach(function(k){
    if(SITES[k] && DM.hypot(n.x-SITES[k].x, n.y-SITES[k].y) < 750){
      (nadeLandHistory[k] || (nadeLandHistory[k] = [])).push({x:n.x, y:n.y, team:n.team});
      if(nadeLandHistory[k].length > 14) nadeLandHistory[k].shift();
    }
  });
}
function enemyNadeSpots(team, site){ return (nadeLandHistory[site] || []).filter(function(h){ return h.team !== team; }); }
var smokes = [];       // {x,y,born,until}
var fires = [];        // {x,y,z,type,flames,born,until,team,thrower}
var nadeFx = [];       // визуальные вспышки/взрывы {type,x,y,born}

function emptyNades(){ return {smoke:0, flash:0, he:0, molly:0, inc:0}; }
bots.forEach(function(b){ nadeSetNades(b, emptyNades()); b.nadeTask = null; nadeSetNadeQueue(b, null); damageSetBlindUntil(b, 0); });

// ---------- закуп гранат (вызывается из buyForPlayer) ----------
var NADE_WISH = {
  // T: поддержка и IGL несут смоки, энтри — флешки, молотовы у IGL/энтри
  // (7) у T на фулле в среднем ~3 молотова на команду (выход, зачистка угла, пост-плант)
  entry:["flash","smoke","flash","molly"], awp:["smoke","flash","molly"], support:["smoke","flash","molly","he"], igl:["smoke","molly","flash"], lurker:["flash","smoke"],
  // CT: опорники — зажигалка + смок, ротатор/мидер — смок+флешка, роумер — флешка
  anchorA:["molly","smoke","he"], anchorB:["molly","smoke","he"], rotator:["smoke","flash"], mid:["flash","smoke"], roamer:["flash","he"]
};
function nadePrice(type, team){
  var k = isFireNade(type) ? (type === "molly" && team === "CT" ? "inc" : nadeCanonType(type)) : type;
  return NADE[k] ? NADE[k].price : 0;
}
// (v151) у про на полном закупе почти каждый берёт 3–4 гранаты (за раунд CT
// кидают ~10, T ~9.4); набор по роли игрока (демки): саппорт/снайпер — больше утилиты
var NADE_WISH_PRO = {
  // (v357, владелец: «гранаты не закупаются так часто») набор на фулле по роли — из ответа Claude + JSON cs2_buy_rules (сверено с
  // ответом Гугла) и поправлен по демкам Mirage (tools/pro/nades_pro.py, броски за фулл-раунд на команду: T смок 4,1, флешка 4,0,
  // молотов 3,0, HE 1,1; CT 3,5 / 3,0 / зажигалка 3,5 / HE 3,0 — у CT HE втрое больше, чем в оценке JSON). Порядок — что держат
  // дольше всего (первое режут последним). Закуп фулла на команду: T 5 смоков, 7 флешек, 4 молотова, 2 HE; CT 5 / 6 / 4 / 4
  entry:["smoke","flash","flash","molly"], support:["smoke","flash","molly","flash"], igl:["smoke","flash","molly","he"],
  lurker:["smoke","flash","molly","he"], awp:["smoke","flash","molly","he"],
  anchorA:["molly","smoke","flash","he"], anchorB:["molly","smoke","flash","he"], rotator:["smoke","flash","he","flash"],
  mid:["smoke","flash","molly","he"], roamer:["smoke","flash","molly","he"]
};
function buyNades(b, type){
  if(type === "full" && b._fullKit === roundNum) return;   // (v357) на фулле гранаты — в наборе роли (buyFullKit)
  // (v373) эко и форс — план команды из демок (teamNadePlan), как на пистолетке; что не по карману после оружия и брони — не берёт
  if(type === "eco" || type === "force" || type === "half"){
    var TP = teamNadePlan(b.team, type === "eco" ? "eco" : "force")[b.id] || [];
    if(!b.nades) nadeSetNades(b, emptyNades());
    var fullKeepNeed = fullNeed(b) - (b.team === "CT" && !b.helmet && typeof HELMET_UPGRADE === "number" ? HELMET_UPGRADE : 0);
    var keepE = (type === "eco") ? fullKeepNeed - nextLossIncome(b.team) : -1e9;
    TP.forEach(function(t){
      var nt = isFireNade(t) ? fireNadeForTeam(b.team) : t, pr = nadePrice(nt, b.team), tot = nadeTotalCount(b.nades);
      var fullSlot = nt === "flash" ? b.nades.flash >= 2 : isFireNade(nt) ? fireNadeCount(b.nades) >= 1 : b.nades[nt] >= 1;
      if(tot >= 4 || fullSlot || b.money < pr || b.money - pr < keepE) return;
      economySetMoney(b, b.money - (pr)); nadeChangeStock(b.nades, nt, 1); npBought(b, nt); });
    if(type === "eco"){
      var ttF = typeof teamTac !== "undefined" ? teamTac.T : null;
      if(b.team === "T" && ttF && ttF.tac && ttF.tac.style === "fake" && (b.tRole === "support" || b.tRole === "lurker") && nadeTotalCount(b.nades) === 0){
        var fkOrder = ["smoke", "flash"];
        for(var fi = 0; fi < fkOrder.length; fi++){
          var fkT = fkOrder[fi], fkPr = nadePrice(fkT, b.team);
          if(b.money >= fkPr && b.money - fkPr >= Math.max(0, keepE - 300)){
            economySetMoney(b, b.money - fkPr); nadeChangeStock(b.nades, fkT, 1); npBought(b, fkT); break;
          }
        }
      } else if(b.team === "CT" && b.money >= 1800 && nadeTotalCount(b.nades) === 0){
        var ctEcoOrder = ["smoke", "flash", "he"];
        for(var ci = 0; ci < ctEcoOrder.length; ci++){
          var ctNt = ctEcoOrder[ci], ctPr = nadePrice(ctNt, b.team);
          if(b.money >= ctPr && b.money - ctPr >= Math.max(0, keepE - 250)){
            economySetMoney(b, b.money - ctPr); nadeChangeStock(b.nades, ctNt, 1); npBought(b, ctNt); break;
          }
        }
      }
      return;
    }
    var keepHF = type === "half" && !(teamEco[b.team] && teamEco[b.team].bonus) ? Math.max(0, fullNeed(b) - nextLossIncome(b.team)) : 0;
    var capHF = 4;
    var wishHF = NADE_WISH_PRO[b.tRole] || ["smoke", "flash", "he", "flash"];
    for(var wi = 0; wi < wishHF.length && nadeTotalCount(b.nades) < capHF; wi++){
      var ntH = isFireNade(wishHF[wi]) ? fireNadeForTeam(b.team) : wishHF[wi], prH = nadePrice(ntH, b.team);
      var slotOkH = ntH === "flash" ? b.nades.flash < 2 : isFireNade(ntH) ? fireNadeCount(b.nades) < 1 : b.nades[ntH] < 1;
      if(!slotOkH || b.money < prH) continue;
      if(type === "half" && b.money - prH < keepHF) continue;
      if(type === "half" && isFireNade(ntH) && nadeTotalCount(b.nades) === 0 && !(teamEco[b.team] && teamEco[b.team].bonus)) continue;
      economySetMoney(b, b.money - prH); nadeChangeStock(b.nades, ntH, 1); npBought(b, ntH);
    }
    return;
  }
  var wish = (NADE_WISH_PRO[b.tRole]) || NADE_WISH[b.tRole] || [];
  var budget = type === "full" ? 99 : (type === "force" || type === "half" ? (2) : 0);
  if(type === "eco") budget = 1;
  if(type === "pistol") budget = 0;   // (v293) на пистолетке гранаты — по плану команды (teamNadePlan)
  var keepEco = (type === "eco") ? fullNeed(b) - nextLossIncome(b.team) : -1e9;
  var bought = 0;
  for(var i=0;i<wish.length && bought<budget;i++){
    var rawT = wish[i], t = isFireNade(rawT) ? fireNadeForTeam(b.team) : rawT, pr = nadePrice(t, b.team);
    var total = nadeTotalCount(b.nades);
    if(total >= 4) break;
    if(t === "flash" ? b.nades.flash >= 2 : isFireNade(t) ? fireNadeCount(b.nades) >= 1 : b.nades[t] >= 1){ continue; }
    // на хаф/форсе — только если после этого остаётся запас
    if(type !== "full" && b.money - pr < 200 && !(type === "pistol" && b.money >= pr)) continue;
    if((type === "eco" || type === "pistol") && isFireNade(t)) continue;
    if(type === "eco" && b.money - pr < keepEco) continue;
    if(b.money < pr) continue;
    economySetMoney(b, b.money - (pr)); nadeChangeStock(b.nades, t, 1); npBought(b, t); bought++;
  }
}

// ---------- дым перекрывает обзор ----------
function segHitsCircle(x1,y1,x2,y2,cx,cy,r){
  var dx=x2-x1, dy=y2-y1, L2=dx*dx+dy*dy;
  var t = L2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((cx-x1)*dx+(cy-y1)*dy)/L2));
  var px = x1+t*dx - cx, py = y1+t*dy - cy;
  return px*px+py*py < r*r;
}
// (v288) для показа (киллфид, радар): линия выстрела прошла через облако — с дырами от пуль или без
// (15.11, перестройка) smokeOnLine — тот же код, что smokeBlocks: вызовы переведены на smokeBlocks
// (М150, 21.10, владелец: «смок и молотов обрезаются по стенам — убери») дым и огонь — полный круг своего радиуса. Раньше
// (v323, М36) круг обрезался стенами радара (areaRays): с А5/А6 они только рисунок, настоящих стен там нет. Сквозь настоящие
// стены сквозь дым всё равно не видно — видимость идёт по 3D-геометрии игры
function areaHas(o, r, px, py){ return DM.hypot(px - o.x, py - o.y) < r; }
function areaSegHits(o, r, x1, y1, x2, y2){ return segHitsCircle(x1,y1,x2,y2,o.x,o.y,r); }
// (v548) дыра от пули — не «прозрачный» дым по всей высоте: сквозь дым видно только то, что попадает в окошко (smokeHoleParts, ниже)
function smokeSegHit3D(s,r,x1,y1,z1,x2,y2,z2,skipInside){
  if(!s || r <= 8) return null;
  var hasZ = z1 != null && z2 != null;
  var dx = x2 - x1, dy = y2 - y1, a = dx*dx + dy*dy;
  var t1 = 0, t2 = 0;
  if(a < 1e-6){
    if(DM.hypot(x1 - s.x, y1 - s.y) >= r) return null;
  } else {
    var fx = x1 - s.x, fy = y1 - s.y, bq = 2*(fx*dx + fy*dy), cq = fx*fx + fy*fy - r*r;
    if(skipInside && cq <= 0 && (!hasZ || s.z == null || (z1 >= s.z - 16 && z1 <= s.z + 128))) return null;
    var disc = bq*bq - 4*a*cq; if(disc < 0) return null;
    var sq = Math.sqrt(disc);
    t1 = (-bq - sq)/(2*a); t2 = (-bq + sq)/(2*a);
    if(t2 < 0 || t1 > 1) return null;
    if(t1 < 0) t1 = 0;
    if(t2 > 1) t2 = 1;
  }
  var zA = hasZ ? z1 + (z2 - z1)*t1 : null;
  var zB = hasZ ? z1 + (z2 - z1)*t2 : null;
  if(hasZ && s.z != null && (Math.max(zA, zB) < s.z - 16 || Math.min(zA, zB) > s.z + 128)) return null;
  return {s: s, t: t1, x: x1 + dx*t1, y: y1 + dy*t1, z: hasZ ? zA : s.z};
}
function smokeRayHit(x1,y1,z1,x2,y2,z2,rMul,skipInside){
  var mul = rMul || 1, best = null, bt = Infinity;
  for(var i=0;i<smokes.length;i++){
    var s = smokes[i], h = smokeSegHit3D(s, smokeRadiusNow(s)*mul, x1, y1, z1, x2, y2, z2, skipInside);
    if(h && h.t < bt){ bt = h.t; best = h; }
  }
  return best;
}
function smokeBlocks(x1,y1,x2,y2,z1,z2){
  return !!smokeRayHit(x1,y1,z1,x2,y2,z2,1,false);
}
// (v271) CS2: пуля пробивает в дыме временную дыру. (v548, владелец 10.11: «дыра — не коридор, а небольшое облачко вокруг места, где прошла
// пуля: видно часть игрока — пуля прошла низко, видны ноги») дыра — линия пули в 3D (от глаз стрелка к точке, куда целился) с небольшим
// радиусом SMOKE_HOLE.r (ед. игры) вокруг; сквозь дым видна часть тела (голова / тело), если линия взгляда на неё во всём пути через дым
// идёт по дыре. Было: полоса 25 ед. по радару на всю высоту — сквозь неё игрока было видно целиком. Радиус и время Valve не публикует —
// проектные числа (r — примерно с голову игрока, по решению владельца)
var SMOKE_HOLE = {r:10, life:64, w:10};   // проектное число: ед. игры, тики; w — px, только рисунок (v554, владелец 11.11: «дыры стали маленькие — как раньше»)
function smokeBulletHole(x1, y1, x2, y2, z1, z2){
  smokes.forEach(function(s){
    var r = smokeRadiusNow(s); if(r <= 8 || !segHitsCircle(x1,y1,x2,y2,s.x,s.y,r)) return;
    var H = s.bholes || (s.bholes = []);
    for(var i = H.length-1; i >= 0; i--) if(H[i].until <= tick) H.splice(i, 1);
    H.push({x1:x1, y1:y1, z1:z1 || 0, x2:x2, y2:y2, z2:z2 != null ? z2 : (z1 || 0), until:tick + SMOKE_HOLE.life});
    if(H.length > 12) H.shift();
  });
}
// отрезок взгляда (x1,y1,z1) → (x2,y2,z2) там, где он идёт через дым s (радиус r), — весь по дырам (каждая точка ближе SMOKE_HOLE.r к линии пули)
function smokeHolePass(s, r, x1, y1, z1, x2, y2, z2){
  var H = s.bholes; if(!H || !H.length) return false;
  var dx = x2-x1, dy = y2-y1, a = dx*dx + dy*dy; if(a < 1) return false;
  var fx = x1-s.x, fy = y1-s.y, bq = 2*(fx*dx + fy*dy), cq = fx*fx + fy*fy - r*r, D = bq*bq - 4*a*cq;
  if(D < 0) return true;
  var sq = Math.sqrt(D), t1 = Math.max(0, (-bq - sq)/(2*a)), t2 = Math.min(1, (-bq + sq)/(2*a)); if(t2 <= t1) return true;
  var K = MAP.pxUnits || 2.5, n = Math.max(2, Math.ceil((t2 - t1)*Math.sqrt(a)*K/(SMOKE_HOLE.r/2)));
  for(var i = 0; i <= n; i++){ var t = t1 + (t2 - t1)*i/n, px = (x1 + dx*t)*K, py = (y1 + dy*t)*K, pz = z1 + (z2 - z1)*t;
    if(!H.some(function(h){ if(h.until <= tick) return false;
        var ux = (h.x2-h.x1)*K, uy = (h.y2-h.y1)*K, uz = h.z2-h.z1, u2 = ux*ux + uy*uy + uz*uz; if(u2 < 1) return false;
        var wx = px - h.x1*K, wy = py - h.y1*K, wz = pz - h.z1;
        var pr = Math.max(0, Math.min(1, (wx*ux + wy*uy + wz*uz)/u2));
        var rx = wx - ux*pr, ry = wy - uy*pr, rz = wz - uz*pr;
        return rx*rx + ry*ry + rz*rz <= SMOKE_HOLE.r*SMOKE_HOLE.r; })) return false; }
  return true;
}
// что из тела цели t видно бойцу v сквозь дым по дырам (голова / тело — те же точки, что в visParts, 040)
function smokeHoleParts(v, t){
  var ez = visFloorAt(v.x, v.y, v.z) + (v.crouching ? VIS_EYE.crouch : VIS_EYE.stand), tf = visFloorAt(t.x, t.y, t.z);
  var pass = function(zp){ for(var i=0;i<smokes.length;i++){ var s = smokes[i], r = smokeRadiusNow(s);
      if(r > 8 && (s.z == null || (Math.max(ez, tf + zp) >= s.z - 24 && Math.min(ez, tf + zp) <= s.z + 128)) && areaSegHits(s, r, v.x, v.y, t.x, t.y) && !smokeHolePass(s, r, v.x, v.y, ez, t.x, t.y, tf + zp)) return false; } return true; };
  var B = t.crouching ? VIS_BODY.crouch : VIS_BODY.stand, body = false;
  for(var k = 0; k < B.length && !body; k++) body = pass(B[k]);
  return {head: pass(t.crouching ? VIS_HEAD.crouch : VIS_HEAD.stand), body: body};
}
var MOLLY_SMOKE_TOUCH = 0.9;   // (v321) огонь гаснет, когда круг огня касается дыма (0,9 радиуса огня — касание с запасом) — проектное число
var SMOKE_GROW = 40;   // тиков: дым раскрывается до полного радиуса (≈ 0,6 с; проектное число) — одно число для рисунка, видимости и выхода T (exec-sync)
function smokeRadiusNow(s){
  var age = tick - s.born, left = s.until - tick;
  var grow = Math.min(1, age/SMOKE_GROW), fade = Math.min(1, left/64); // раскрывается ~0.6с, в конце рассеивается
  // HE в дыму: на ~1.3с дым разлетается (дыра), потом снова затягивается
  var hole = 1;
  if(s.holeUntil && tick < s.holeUntil){ var hp = (s.holeUntil - tick)/s.holeLen; hole = 0.3 + 0.7*(1 - Math.min(1, hp*1.4)); }
  return NADE.smoke.radius * grow * (0.4 + 0.6*fade) * hole;
}
function hasVision(x1,y1,x2,y2,z1,z2){ return hasLOS(x1,y1,x2,y2,z1,z2) && !smokeBlocks(x1,y1,x2,y2,z1,z2); }
// (v653) 3D-видимость сквозь дым CS2: симметричная кромка (≤ 14% радиуса) и ближний контакт внутри дыма (< 55u), с проверкой высоты цилиндра
function oneWaySees(v, t){
  var ok = true, any = false, pu = MAP.pxUnits || 2.5, closeR = 55 / pu;
  var vz = visFloorAt(v.x, v.y, v.z) + (v.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var tz = visFloorAt(t.x, t.y, t.z) + (t.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var dx = t.x - v.x, dy = t.y - v.y, L2 = dx*dx + dy*dy;
  for(var i=0;i<smokes.length;i++){
    var s = smokes[i], r = smokeRadiusNow(s);
    if(r <= 8 || !segHitsCircle(v.x, v.y, t.x, t.y, s.x, s.y, r)) continue;
    if(s.z != null){
      var tt = L2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((s.x-v.x)*dx + (s.y-v.y)*dy)/L2));
      var zr = vz + (tz - vz)*tt;
      if(zr < s.z - 16 || zr > s.z + 128) continue;
    }
    any = true;
    var dv = DM.hypot(v.x-s.x, v.y-s.y), dt = DM.hypot(t.x-s.x, t.y-s.y);
    if(dv < r && dt < r && DM.hypot(dx, dy) < closeR) continue;
    if(dv < r && dt >= r){
      var depthV = (r - dv)/r;
      var ox = v.x-s.x, oy = v.y-s.y;
      var cosA = (ox*dx + oy*dy)/Math.max(1, DM.hypot(ox, oy)*DM.hypot(dx, dy));
      if(!(depthV <= 0.14 && cosA > 0.25)) ok = false;
    } else if(dv >= r && dt < r){
      if((r - dt)/r > 0.14) ok = false;
    } else ok = false;
  }
  return any && ok;
}
// Молотов — не стена (v323, М35, владелец): через огонь можно пройти, он только жжёт, и чем дольше в нём, тем сильнее —
// урон за удар растёт 1, 2 … 8, удар раз в 0,2 с (до 40/с; CS:GO/CS2, counterstrike.fandom.com/wiki/Molotov, inferno_damage 40).
// Кто идёт по делу (есть путь и не держит угол) — проходит насквозь, если переживёт пересечение (2 радиуса бегом) с запасом
// FIRE_MARGIN HP; плант/дефуз — доделает, если переживёт до конца. Кто стоит с углом — в огонь не заходит
var FIRE_HIT_SEC = 0.2, FIRE_HIT_MAX = 8, FIRE_MARGIN = 20;   // запас 20 HP — проектное число
// (17.11, перестройка — модули) запись извне — только через хозяина (импорт модуля только для чтения): история бросков — память матча (tactics), сброс раунда (round); мир гранат на кадр повтора (replay)
function nadeLandSet(v){ nadeLandHistory = v; }
function nadeWorldSet(sm, fi, nd, fx){ smokes = sm; fires = fi; nadesInAir = nd; nadeFx = fx; }
// (D4 / D5 мин. зависимость §6.7 + E3) Геометрия эффектов гранат и оценка покрытия секторов / риска ослепления своих
function smokeRemainingSec(sm){
  if(!sm || sm.until == null) return 0;
  return Math.max(0, (sm.until - tick) / TICK_HZ);
}
function sectorCoverageEval(site, team){
  var posList = typeof siteDefPositions === "function" ? siteDefPositions(site, {withLos: true}) : [];
  var g = GEO[site];
  if(!posList.length && g && g.tEntry){
    var dc = typeof siteDefCenter === "function" ? siteDefCenter(site) : (g.anchor || SITES[site]);
    posList = [{id: site+":def", name: "default", x: dc.x, y: dc.y, losEntries: [g.tEntry]}];
  }
  var covered = [], expiring = [], pending = [], open = [];
  var airSmokes = (nadesInAir || []).filter(function(n){ return n.type === "smoke" && (!team || n.team === team); });
  posList.forEach(function(pos){
    var ents = (pos.losEntries && pos.losEntries.length) ? pos.losEntries : (g && g.tEntry ? [g.tEntry] : []);
    if(!ents.length) return;
    var activeHit = null, expHit = false, pendHit = false;
    ents.forEach(function(ep){
      for(var i = 0; i < smokes.length; i++){
        var s = smokes[i], r = smokeRadiusNow(s);
        if(r > 8 && (s.z == null || (pos.z == null && ep.z == null) || Math.max(pos.z != null ? pos.z : ep.z, ep.z != null ? ep.z : pos.z) >= s.z - 24 && Math.min(pos.z != null ? pos.z : ep.z, ep.z != null ? ep.z : pos.z) <= s.z + 128) && segHitsCircle(pos.x, pos.y, ep.x, ep.y, s.x, s.y, r)){
          activeHit = s;
          if(smokeRemainingSec(s) <= 2.2) expHit = true;
        }
      }
      if(!activeHit){
        for(var j = 0; j < airSmokes.length; j++){
          var na = airSmokes[j], nx = na.tx != null ? na.tx : na.aimX, ny = na.ty != null ? na.ty : na.aimY;
          if(nx != null && ny != null && segHitsCircle(pos.x, pos.y, ep.x, ep.y, nx, ny, NADE.smoke.radius * 0.9)) pendHit = true;
        }
      }
    });
    if(activeHit){
      if(expHit) expiring.push(pos);
      else covered.push(pos);
    } else if(pendHit){
      pending.push(pos);
    } else {
      open.push(pos);
    }
  });
  var total = posList.length;
  var riskDen = Math.max(1, total);
  // (v654 Фаза E, Раздел 7) Смок снижает дальний риск, но не обнуляет его (прошив/пуш сквозь дым оставляет >= 0.18 остаточного риска)
  var residualRisk = Math.min(1, (open.length + 0.55 * expiring.length + 0.35 * pending.length + 0.18 * covered.length) / riskDen);
  return {
    site: site, total: total,
    covered: covered, expiring: expiring, pending: pending, open: open,
    coveredRatio: total ? covered.length / total : 0,
    residualRisk: +residualRisk.toFixed(3)
  };
}
function flashTeammateRisk(thrower, detPt, etaTicks){
  if(!thrower || !detPt || detPt.x == null || detPt.y == null) return {risk: 0, victims: [], severe: false};
  var K = (typeof MAP !== "undefined" && MAP && MAP.pxUnits) ? MAP.pxUnits : 2.5;
  var tSec = Math.min(1.2, Math.max(0.1, (etaTicks != null ? etaTicks : 96) / TICK_HZ));
  var victims = [], maxRisk = 0, severe = false;
  bots.forEach(function(o){
    if(!o || !o.alive || o.team !== thrower.team || o === thrower) return;
    var nv = o._nv || [0, 0, 0];
    var vxR = nv[0] / K, vyR = -nv[1] / K;
    var px = o.x + vxR * tSec * 0.65, py = o.y + vyR * tSec * 0.65;
    if(typeof insideSolidWall === "function" && insideSolidWall(px, py)){ px = o.x; py = o.y; }
    var d0 = DM.hypot(o.x - detPt.x, o.y - detPt.y);
    var d1 = DM.hypot(px - detPt.x, py - detPt.y);
    var d = Math.min(d0, d1);
    if(d > 950) return;
    var ezO = visBotZ(o) + VIS_EYE.stand;
    var detZ = detPt.z != null ? detPt.z : visFloorAt(detPt.x, detPt.y, o.z) + VIS_EYE.stand;
    var visNow = hasVision(o.x, o.y, detPt.x, detPt.y, ezO, detZ);
    var visPred = hasVision(px, py, detPt.x, detPt.y, ezO, detZ);
    if(!visNow && !visPred) return;
    var refX = visPred ? px : o.x, refY = visPred ? py : o.y;
    var ang = DM.atan2(detPt.y - refY, detPt.x - refX);
    var off = o.facing === undefined ? 0 : Math.abs(DM.wrapPi(ang - o.facing));
    var dirK = off < 0.55 ? 1 : (off < 1.6 ? 0.5 : 0.12);
    var blindEst = BAL.flashMax * dirK * Math.max(0, 1 - d / 1100);
    if(blindEst < 0.4) return;
    var inFight = !!(o._sawEnemy || (o.lastIntel && !o.lastIntel.src && tick - o.lastIntel.tick <= 48));
    var rScore = Math.min(1, (blindEst / BAL.flashMax) * (inFight ? 1.35 : 0.85));
    if(rScore > maxRisk) maxRisk = rScore;
    if((inFight && blindEst >= 0.9) || (off < 0.85 && d < 360 && blindEst >= 1.35)) severe = true;
    victims.push({id: o.id, dist: Math.round(d), estSec: +blindEst.toFixed(2), inFight: inFight, risk: +rScore.toFixed(2)});
  });
  return {risk: +maxRisk.toFixed(2), victims: victims, severe: severe};
}
function mollyAreaEval(detPt, type){
  if(!detPt || detPt.x == null) return {radius: 0, allyDanger: false, smokedOut: false, escapeRoutes: 0};
  var r = fireRangePx(type || "molly");
  var smokedOut = (smokes || []).some(function(sm){ return DM.hypot(sm.x - detPt.x, sm.y - detPt.y) < smokeRadiusNow(sm) + r * MOLLY_SMOKE_TOUCH && (sm.z == null || detPt.z == null || (detPt.z >= sm.z - 32 && detPt.z <= sm.z + 128)); });
  var allyDanger = false;
  var esc = 0;
  for(var k = 0; k < 4; k++){
    var a = k * Math.PI * 0.5, tx = detPt.x + DM.cos(a) * (r + 36), ty = detPt.y + DM.sin(a) * (r + 36);
    if(!insideSolidWall(tx, ty) && !crossesWall(detPt.x, detPt.y, tx, ty)) esc++;
  }
  return {radius: Math.round(r), smokedOut: smokedOut, allyDanger: allyDanger, escapeRoutes: esc};
}
function heAreaEval(detPt, team){
  if(!detPt || detPt.x == null) return {radius: NADE.he.radius, allyRisk: false, enemyHits: 0};
  var r = NADE.he.radius, allyRisk = false, enemyHits = 0;
  if(team){
    bots.forEach(function(o){
      if(!o.alive || o.team !== team) return;
      if(DM.hypot(o.x - detPt.x, o.y - detPt.y) < r && hasLOS(detPt.x, detPt.y, o.x, o.y, detPt.z != null ? detPt.z : null, o.z)) allyRisk = true;
    });
    var BL = typeof kvLast === "function" ? kvLast(team) : {};
    for(var eid in BL){
      var q = BL[eid];
      if(q && tick - q.tick <= 5 * TICK_HZ && DM.hypot(q.x - detPt.x, q.y - detPt.y) <= r) enemyHits++;
    }
  }
  return {radius: r, allyRisk: allyRisk, enemyHits: enemyHits};
}
