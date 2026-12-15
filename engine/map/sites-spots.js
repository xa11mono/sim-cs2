// [хозяева: nearP, pathFireSig, pickSpots, plantSpotState] ---------- сайты и авто-геометрия (проходы, точки сбора, позиции) ----------
var SITES = {}, GEO = {};
function mapSiteKeys(){
  var ks = (typeof SITES !== "undefined" && SITES) ? Object.keys(SITES) : [];
  if(ks.length) return ks.sort();
  if(typeof MAP !== "undefined" && MAP && MAP.zones && MAP.zones.sites){
    var mk = Object.keys(MAP.zones.sites);
    if(mk.length) return mk.sort();
  }
  return ["A", "B"];
}
// (v359, отметка владельца р7 «упал FPS»: профиль снимка — 2/3 времени тика в поиске пути, buildWaypointPath из «длина пути
// до …» в мозгах (флажок, эндгейм, пост-плант) — одни и те же пары точек каждый тик) запросы «путь / длина пути» для решений
// помнятся PATHQ_TTL тиков с точностью PATHQ_Q ед. карты (проектные числа); движение ботов строит путь как раньше
var PATHQ = {}, PATHQ_N = 0, PATHQ_TTL = 32, PATHQ_Q = 6;
// (17.11, перестройка — модули) запись извне — только через хозяина (импорт модуля только для чтения): сброс кэша путей — 050 (пересборка навмеша), 370 (лестницы)
function pathCacheReset(){
  PATHQ = {}; PATHQ_N = 0;
  if(typeof WPM !== "undefined" && WPM){ WPM.n = 0; WPM.s = {}; WPM.gv = -1; }
  if(typeof ZDJ !== "undefined" && ZDJ){ ZDJ.tick = -1; ZDJ.s = {}; ZDJ._et = {}; ZDJ._bwp = {}; ZDJ.gv = -1; }
}
function pathFireSig(){
  if(typeof fires === "undefined" || !fires.length) return "";
  var s = "";
  for(var i = 0; i < fires.length; i++){
    var f = fires[i];
    if(i) s += ";";
    s += Math.round(f.x/16) + "," + Math.round(f.y/16) + "," + f.born;
  }
  return s;
}
function pathQ(key, fn){
  var c = PATHQ[key]; if(c && tick - c.t <= PATHQ_TTL && c.t <= tick) return c.v;
  if(PATHQ_N > 6000){
    var alive = {}, cnt = 0;
    for(var k in PATHQ){ var e = PATHQ[k]; if(tick - e.t <= PATHQ_TTL && e.t <= tick){ alive[k] = e; cnt++; } }
    if(cnt > 4500){ PATHQ = {}; PATHQ_N = 0; }
    else { PATHQ = alive; PATHQ_N = cnt; }
  }
  var v = fn(); PATHQ[key] = {t: tick, v: v}; PATHQ_N++; return v;
}
// (00_PLAN п.3б, 05.11) az / bz — высота начала / конца (бот, бомба): без неё путь строился от высоты 0, и там, где этажи один над
// другим, начало бралось то на одном этаже, то на другом (оценка «через сколько дойду» у стоящего бота прыгала на 7 с). Нет высоты — 0, как было
function pathPts(ax, ay, bx, by, az, bz){
  var Q = PATHQ_Q, zk = (az == null ? "" : ","+Math.round(az/9)) + (bz == null ? "" : ">"+Math.round(bz/9));
  var gv = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  var fSig = pathFireSig();
  var p = pathQ("p"+gv+"|"+Math.round(ax/Q)+","+Math.round(ay/Q)+">"+Math.round(bx/Q)+","+Math.round(by/Q)+zk+(fSig ? "|f"+fSig : ""), function(){ return buildWaypointPath(ax, ay, az == null ? 0 : az, bx, by, bz == null ? 0 : bz); });
  return [[ax,ay]].concat(p.map(function(q){ return [q[0], q[1]]; }));
}
// (v532, владелец 10.11: «переведи на длину пути») «рядом» для решений (свой разменяет, сколько своих и врагов рядом, враг рядом) — по длине
// пути, а не по прямой сквозь стены. Путь не короче прямой: дальше R по прямой — сразу «нет», без поиска пути; ближе NEAR_P_SAME — «да» (стена
// между двумя точками в паре шагов дорогу почти не удлиняет). Путь — общий (без цены команды), высота — если известна. Одно место для всех
var NEAR_P_SAME = 40;   // px — проектное число
function nearP(ax, ay, az, bx, by, bz, R){ var d = DM.hypot(bx-ax, by-ay); if(d >= R) return false; if(d < NEAR_P_SAME) return true; return polyLen(pathPts(ax, ay, bx, by, az, bz)) < R; }
function polyLen(pts){ var L=0; for(var i=1;i<pts.length;i++) L += DM.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]); return L; }
function pointAtDist(pts, d){ // точка на ломаной на расстоянии d от начала
  var acc = 0;
  for(var i=1;i<pts.length;i++){
    var a = pts[i-1], b = pts[i], L = DM.hypot(b[0]-a[0], b[1]-a[1]);
    if(acc + L >= d){ var t = L>0 ? (d-acc)/L : 0; return {x:a[0]+(b[0]-a[0])*t, y:a[1]+(b[1]-a[1])*t}; }
    acc += L;
  }
  var e = pts[pts.length-1]; return {x:e[0], y:e[1]};
}
function pointFromEnd(pts, d){ return pointAtDist(pts, Math.max(0, polyLen(pts)-d)); }
function pointAtFrac(pts, f){ return pointAtDist(pts, polyLen(pts)*f); }
function walk(p){ return snapToWalkable(p.x, p.y); }
// (Р8, 27.11) проверка связности навмеша при загрузке: соседние по карте зоны, между которыми навмеш не ведёт напрямую (путь длиннее
// 2,2 × прямой и прямой + 400), и зоны без портала. Была в показе (view/editors/lineup-editor.js, баннер) и наполняла память путей игры
// PATHQ только на странице: снимок загрузки MK_LOAD у страницы и у Node различался, и матчи начинались с разной памятью (ПК 347: Mirage 17 / 29,
// Node ≠ страница). Расчёт — в ядре, в начале coreLoadEnd (до ядер Rust и снимка MK_LOAD, тот же путь, что был); показ читает NAV_LINK_CHECK
var NAV_LINK_CHECK = null;
function navLinkCheck(){
  var connected = {}, broken = [];
  ZONEMAP.portals.forEach(function(p){ connected[p.a] = true; connected[p.b] = true; });
  var orphans = ZONEMAP.zones.filter(function(z){ return !connected[z.id]; }).map(function(z){ return z.id; });
  try{
    ZONEMAP.portals.forEach(function(pp){
      var a = ZONE_CENTROIDS[pp.a], c = ZONE_CENTROIDS[pp.b]; if(!a || !c) return;
      var A = walk(a), C = walk(c), st = DM.hypot(A.x-C.x, A.y-C.y), L = polyLen(pathPts(A.x, A.y, C.x, C.y));
      if(L > Math.max(2.2*st, st + 400)) broken.push([pp.a, pp.b]);
    });
  }catch(e){}
  NAV_LINK_CHECK = {orphans: orphans, broken: broken};
}

function buildSites(){
  mapSiteKeys().forEach(function(k){
    var uz = USER_ZONES.filter(function(z){ return z.kind === (k==="A" ? "sitea" : "siteb") && z.basePoints.length >= 3; })[0];
    var poly = uz ? zoneObjAbsPoints(uz) : null;
    // (v321) граница сайта из набора карты (zones.sites — по местам плантов про из демок, как в игре), иначе — зона с ролью сайта
    if(!poly && MAP.zones.sites && MAP.zones.sites[k]) poly = MAP.zones.sites[k].map(function(p){ return zlPt(p[0], p[1]); });
    if(!poly){ var zz = ZONEMAP.zones.filter(function(z){ return z.name === k+"site"; })[0]; if(zz) poly = zz.points; }
    var c = poly ? centroidOf(poly) : {x:1024, y:1024};
    var sp = walk(c);
    SITES[k] = {key:k, x:sp.x, y:sp.y, poly:poly};
    var ps = sitePlantSpot(SITES[k]); SITES[k].plant = ps;
  });
  spotCache = {}; OUTWARD_CACHE = {}; EXP_CACHE = {}; ED_CACHE = {CT:null, T:null}; EXP_WARM = null;
  mapSiteKeys().forEach(function(k){
    var s = SITES[k];
    var tp = pathPts(T_SPAWN.x, T_SPAWN.y, s.x, s.y);
    var cp = pathPts(CT_SPAWN.x, CT_SPAWN.y, s.x, s.y);
    var g = {};
    g.tEntry  = walk(pointFromEnd(tp, 230));  // проход, через который T заходят на сайт
    g.tStage  = walk(pointFromEnd(tp, 560));  // где T собираются перед выходом
    g.ctEntry = walk(pointFromEnd(cp, 230));  // откуда на сайт прибегают CT
    // опорник — между центром сайта и CT-входом (со стороны "своих"), смотрит на T-вход
    g.anchor  = walk({x: s.x*0.55 + g.ctEntry.x*0.45, y: s.y*0.55 + g.ctEntry.y*0.45});
    GEO[k] = g;
  });
  DEF_POS_CATALOG = null;
  var mp = pathPts(CT_SPAWN.x, CT_SPAWN.y, T_SPAWN.x, T_SPAWN.y);
  GEO.ctMid = walk(pointAtFrac(mp, 0.40));  GEO.ctMidLook = walk(pointAtFrac(mp, 0.62));
  GEO.tMid  = walk(pointAtFrac(mp, 0.66));  GEO.tMidLook  = walk(pointAtFrac(mp, 0.45));
  // (v319) мид из набора карты (tactics.geoMid — где мидер CT и T в миде стоят чаще всего по демкам и куда смотрят):
  // на Mirage путь между спавнами идёт через A, и «мид» по нему оказывался на сайте A (Default) и на T Roof. Нет поля — как раньше
  var GM = MAP.tactics.geoMid;
  if(GM){ GEO.ctMid = walk(GM.ct); GEO.ctMidLook = walk(GM.ctLook); GEO.tMid = walk(GM.t); GEO.tMidLook = walk(GM.tLook); }
  var ab = pathPts(SITES.A.x, SITES.A.y, SITES.B.x, SITES.B.y);
  GEO.rotator = walk(pointAtFrac(ab, 0.5));
}
// (D4 / D5 мин. зависимость §6.5, H2a) Каталог реальных 3D-позиций защиты A / B / Mid из данных карты и навмеша
var DEF_POS_CATALOG = null;
function defPosCatalog(){
  if(DEF_POS_CATALOG && DEF_POS_CATALOG._n === (NAVAREAS ? NAVAREAS.length : 0)) return DEF_POS_CATALOG;
  var cat = {A:[], B:[], M:[], _n: NAVAREAS ? NAVAREAS.length : 0};
  var gTgt = {
    A: (GEO.A && GEO.A.tEntry) || SITES.A,
    B: (GEO.B && GEO.B.tEntry) || SITES.B,
    M: GEO.tMidLook || GEO.tMid || GEO.ctMidLook || GEO.ctMid
  };
  var addPos = function(site, pt, name, role, src){
    if(!pt || pt.x == null || pt.y == null) return;
    if(insideSolidWall(pt.x, pt.y)) return;
    var na = typeof navAt === "function" ? navAt(pt.x, pt.y, pt.z != null ? pt.z : null) : null;
    var wp = na ? {x:pt.x, y:pt.y, z:na.z} : walk(pt);
    if(!wp || insideSolidWall(wp.x, wp.y)) return;
    if(cat[site].some(function(e){ return DM.hypot(e.x - wp.x, e.y - wp.y) < 55; })) return;
    var entries = site === "M" ? [GEO.tMid, GEO.tMidLook, GEO.ctMidLook].filter(Boolean) : ((GEO[site] && GEO[site].tEntry ? [GEO[site].tEntry] : []).concat(typeof entryPts === "function" ? entryPts(site) : []));
    var losEntries = entries.filter(function(ep){ return hasLOS(wp.x, wp.y, ep.x, ep.y, wp.z, ep.z); }).map(function(ep){ return {x:ep.x, y:ep.y, z:ep.z}; });
    var ctRef = site === "M" ? GEO.ctMid : ((GEO[site] && GEO[site].ctEntry) || SITES[site]);
    var tRef = gTgt[site];
    var hidFromT = tRef ? !hasLOS(wp.x, wp.y, tRef.x, tRef.y, wp.z, tRef.z) : false;
    var zname = name || (typeof zoneUserName === "function" ? zoneUserName(zoneIdAt(wp.x, wp.y)) : "") || (site + "#" + (cat[site].length + 1));
    cat[site].push({
      id: site + ":" + cat[site].length + ":" + zname,
      site: site, name: zname, role: role || "anchor", src: src || "map",
      x: Math.round(wp.x), y: Math.round(wp.y), z: Math.round(wp.z != null ? wp.z : 0),
      losCount: losEntries.length, losEntries: losEntries,
      hiddenFromT: hidFromT, distCt: ctRef ? Math.round(DM.hypot(wp.x - ctRef.x, wp.y - ctRef.y)) : 0,
      crossWith: [], fallbackId: null
    });
  };
  mapSiteKeys().concat(["M"]).forEach(function(k){
    var ref = k === "M" ? GEO.ctMid : SITES[k];
    var pc = (typeof POS !== "undefined" && POS[k]) ? POS[k] : {};
    var addList = function(list, role, src){
      (list || []).forEach(function(nm){
        var zp = typeof zonePoint === "function" ? zonePoint(nm, ref) : null;
        if(zp) addPos(k, zp, nm, role, src);
      });
    };
    if(typeof PRO_ROLE !== "undefined" && PRO_ROLE["anchor" + k]) addList(PRO_ROLE["anchor" + k], "anchor", "proRole");
    addList(pc.ctHold, "anchor", "pos.ctHold");
    addList(pc.ctSecond, "support", "pos.ctSecond");
    addList(pc.ctRetake, "fallback", "pos.ctRetake");
    if(k === "M") addList(pc.midHold, "anchor", "pos.midHold");
    if(k === "B" && typeof PRO_ROLE !== "undefined" && PRO_ROLE.roam212) addList(PRO_ROLE.roam212, "offangle", "proRole");
    // Добавить позиции из ctspots (если есть в MAP)
    var cts = (MAP && MAP.ctspots && MAP.ctspots.spots && MAP.ctspots.spots[k]) || [];
    cts.slice(0, 8).forEach(function(sp, idx){
      if(sp && sp.x != null && sp.y != null) addPos(k, sp, sp.name || sp.z || ("spot" + idx), idx < 2 ? "anchor" : "offangle", "ctspots");
    });
  });
  mapSiteKeys().concat(["M"]).forEach(function(k){
    var arr = cat[k], ptE = gTgt[k];
    arr.forEach(function(a){
      if(ptE){
        arr.forEach(function(b){
          if(a === b || DM.hypot(a.x - b.x, a.y - b.y) < 90) return;
          if(a.losCount > 0 && b.losCount > 0){
            var ang1 = DM.atan2(a.y - ptE.y, a.x - ptE.x), ang2 = DM.atan2(b.y - ptE.y, b.x - ptE.x);
            var da = Math.abs(DM.wrapPi(ang1 - ang2));
            if(da >= 0.85 && da <= 2.25) a.crossWith.push(b.id);
          }
        });
      }
      var fb = arr.filter(function(b){ return b !== a && (b.role === "fallback" || b.distCt < a.distCt - 60); })
        .sort(function(p, q){ return (p.losCount - q.losCount) || (p.distCt - q.distCt); })[0];
      if(fb) a.fallbackId = fb.id;
    });
  });
  DEF_POS_CATALOG = cat;
  return cat;
}
function siteDefPositions(k, opts){
  var list = (defPosCatalog()[k] || []).slice();
  if(opts && opts.role) list = list.filter(function(p){ return p.role === opts.role; });
  if(opts && opts.withLos) list = list.filter(function(p){ return p.losCount > 0; });
  return list;
}
function siteDefSector(k, pt){
  var list = defPosCatalog()[k] || []; if(!list.length || !pt) return null;
  var best = null, bd = Infinity;
  for(var i = 0; i < list.length; i++){ var d = DM.hypot(list[i].x - pt.x, list[i].y - pt.y); if(d < bd){ bd = d; best = list[i]; } }
  return best;
}
// (D3/D4, H2a) реальная позиция защиты сайта k из каталога DEF_POS_CATALOG (проходима, 3D-пол, видит вход) вместо синтетического 55/45 якоря GEO.anchor
function siteDefCenter(k){
  var g = GEO[k], ck = "_sdc_" + k;
  if(spotCache[ck]) return spotCache[ck];
  var list = siteDefPositions(k);
  var best = list.filter(function(p){ return p.role === "anchor" && p.losCount > 0; })[0] ||
             list.filter(function(p){ return p.losCount > 0; })[0] || list[0] || null;
  if(best){ spotCache[ck] = {x: best.x, y: best.y, z: best.z, id: best.id, name: best.name}; return spotCache[ck]; }
  var res = null, roleNames = typeof PRO_ROLE !== "undefined" && PRO_ROLE["anchor" + k];
  if(Array.isArray(roleNames) && typeof zonePoint === "function" && g && g.tEntry){
    for(var i = 0; i < roleNames.length; i++){
      var zp = zonePoint(roleNames[i], SITES[k]);
      if(!zp || insideSolidWall(zp.x, zp.y)) continue;
      var wp = walk(zp);
      if(!wp || insideSolidWall(wp.x, wp.y)) continue;
      if(hasLOS(wp.x, wp.y, g.tEntry.x, g.tEntry.y, wp.z, g.tEntry.z)){ res = wp; break; }
      if(!res) res = wp;
    }
  }
  spotCache[ck] = res || (g && g.anchor) || SITES[k];
  return spotCache[ck];
}
// бомбу можно ставить только ВНУТРИ зоны сайта (если она есть); раньше
// хватало быть в 110px от центра — и плант получался рядом с сайтом, а не на нём
function onSite(site, x, y){
  if(site.poly) return pointInPoly(x, y, site.poly);
  return DM.hypot(x-site.x, y-site.y) < 110;
}
// точка планта — центр проходимого полигона навмеша внутри зоны сайта,
// ближайший к её центру (центроид вогнутой зоны может лежать вне её)
// раздел 12: варианты планта на сайте — "дефолт" (центр), "безопасный" (не
// виден со входа CT — дефузить придётся, заходя под огонь с точек T снаружи/
// на сайте) и "открытый" (виден с T-входа — пост-плант можно держать снаружи)
function sitePlantOptions(k){
  var site = SITES[k], g = GEO[k];
  if(site._plantOpts) return site._plantOpts;
  var def = site.plant || sitePlantSpot(site), safe = null, open = null, bs = -Infinity, bo = -Infinity;
  // (v381, М135, владелец 16.10: «бомба ставится на укрытии») варианты — только места, где ставили про (MAP.pro.plants из демок):
  // центры участков навмеша на сайте включали верх ящиков и укрытий. Мест про нет — как раньше, участки навмеша
  // (v519, пак 09.11 п.20) места планта — только внутри зоны сайта и не на укрытии (раньше места про не проверялись ни тем, ни другим)
  var plantPts = sitePlantPro(k).filter(function(c){ return (!site.poly || pointInPoly(c.x, c.y, site.poly)) && !covAt(c.x, c.y); });
  if(covAt(def.x, def.y) && plantPts.length) def = {x:plantPts[0].x, y:plantPts[0].y};
  // (v519, Р-10: бомбу «можно быстро убить с Palace Exit, Тетриса и других позиций») «безопасный» — не видно ни с одного места, откуда заходят CT
  // (ctEntry и точки ретейка сайта, набор карты pos.<сайт>.ctRetake), а не только с одной точки входа
  var siteZ = visFloorAt(def.x, def.y);
  var ctIn = [g.ctEntry].concat(((POS[k] && POS[k].ctRetake) || []).map(function(n){ return zonePoint(n, def); })).filter(function(q){ return q && q.x != null; });
  (plantPts.length ? plantPts : (site.poly ? NAVAREAS.filter(function(z){ return !NAV_BLOCKED[z.id] && (zoneGraph[z.id]||[]).length; }).map(zoneCentroid) : [])).forEach(function(c){
    if(!plantPts.length && (!pointInPoly(c.x, c.y, site.poly) || insideSolidWall(c.x, c.y))) return;
    var cz = c.z != null ? c.z : visFloorAt(c.x, c.y, siteZ);
    var ancZ = visFloorAt(g.anchor.x, g.anchor.y, cz), teZ = visFloorAt(g.tEntry.x, g.tEntry.y, cz), tsZ = visFloorAt(g.tStage.x, g.tStage.y, cz);
    var dd = DM.hypot(c.x-def.x, c.y-def.y);
    var sS = 2*ctIn.filter(function(q){ return !hasLOS(c.x, c.y, q.x, q.y, cz, q.z != null ? q.z : visFloorAt(q.x, q.y, cz)); }).length/ctIn.length + (hasLOS(c.x, c.y, g.anchor.x, g.anchor.y, cz, ancZ) ? 0 : 0.5) - dd/400;
    var sO = (hasLOS(c.x, c.y, g.tEntry.x, g.tEntry.y, cz, teZ) ? 2 : 0) + (hasLOS(c.x, c.y, g.tStage.x, g.tStage.y, cz, tsZ) ? 1 : 0) - dd/400;
    if(sS > bs){ bs = sS; safe = {x:c.x, y:c.y}; }
    if(sO > bo){ bo = sO; open = {x:c.x, y:c.y}; }
  });
  // под молотов: точка на сайте, которую видно с одной из позиций пост-планта
  // (или со своего лайнапа на пост-плант) в пределах броска
  var molly = null;
  var ul = allLineups().filter(function(L){ return L.team === "T" && L.trigger === "postplant" && L.type === "molly" && (L.site === k || L.site === "any"); })[0];
  if(ul && canPlantAt(k, ul.to.x, ul.to.y) && (typeof navAt !== "function" || navAt(ul.to.x, ul.to.y))) molly = {x:ul.to.x, y:ul.to.y};
  if(!molly && site.poly && POS[k]){
    var bm = -Infinity, cteZ = visFloorAt(g.ctEntry.x, g.ctEntry.y, siteZ);
    POS[k].tPost.forEach(function(n){ var zp = zonePoint(n, def); if(!zp) return;
      var zpZ = zp.z != null ? zp.z : visFloorAt(zp.x, zp.y, siteZ);
      (plantPts.length ? plantPts : NAVAREAS.filter(function(z){ return !NAV_BLOCKED[z.id] && (zoneGraph[z.id]||[]).length; }).map(zoneCentroid)).forEach(function(c){
        if(!plantPts.length && !pointInPoly(c.x, c.y, site.poly)) return; var d = DM.hypot(c.x-zp.x, c.y-zp.y); if(d > NADE_THROW_RANGE*0.8) return;
        var cz2 = c.z != null ? c.z : visFloorAt(c.x, c.y, siteZ);
        var sc = (hasLOS(zp.x, zp.y, c.x, c.y, zpZ, cz2) ? 2 : 0) + (hasLOS(c.x, c.y, g.ctEntry.x, g.ctEntry.y, cz2, cteZ) ? 0 : 1) - DM.hypot(c.x-def.x, c.y-def.y)/300;
        if(sc > bm){ bm = sc; molly = {x:c.x, y:c.y}; } }); });
  }
  site._plantOpts = {def:def, safe:safe||def, open:open||def, molly:molly};
  return site._plantOpts;
}
function plantSpotState(tac, c){
  var site = tac && SITES[tac.site], pick = tac && tac.plantPick, pt = pick && pick.pt;
  var secLeft = typeof ROUND_TIME_SEC === "number" ? (ROUND_TIME_SEC - (simTime - roundStartTime)) : 60;
  var emergency = secLeft < 5.5;
  if(!site || !pt) return { ok: false, why: "нет точки планта", pt: null, dist: Infinity, emergency: emergency, secLeft: secLeft };
  var ptZ = pt.z != null ? pt.z : (typeof navOnlyZ === "function" ? navOnlyZ(pt.x, pt.y) : site.z);
  if(!canPlantAt(tac.site, pt.x, pt.y)) return { ok: false, why: "точка не на сайте планта", pt: pt, dist: c ? DM.hypot(c.baseX - pt.x, c.baseY - pt.y) : Infinity, emergency: emergency, secLeft: secLeft };
  if(typeof navAt === "function" && !navAt(pt.x, pt.y, ptZ)) return { ok: false, why: "точка планта вне навмеша", pt: pt, dist: c ? DM.hypot(c.baseX - pt.x, c.baseY - pt.y) : Infinity, emergency: emergency, secLeft: secLeft };
  if(typeof inFire === "function" && inFire(pt.x, pt.y, ptZ)) return { ok: false, why: "точка планта в огне", pt: pt, dist: c ? DM.hypot(c.baseX - pt.x, c.baseY - pt.y) : Infinity, emergency: emergency, secLeft: secLeft };
  var dist = c ? DM.hypot(c.baseX - pt.x, c.baseY - pt.y) : 0;
  if(c && dist > 24 && typeof pathPts === "function" && !pathPts(c.baseX, c.baseY, pt.x, pt.y, c.z).length){
    return { ok: false, why: "точка планта недостижима", pt: pt, dist: dist, emergency: emergency, secLeft: secLeft };
  }
  return { ok: true, why: null, pt: pt, dist: dist, emergency: emergency, secLeft: secLeft };
}
function choosePlant(tt){
  var O = sitePlantOptions(tt.site), site = SITES[tt.site], g = GEO[tt.site];
  var car = (typeof bomb !== "undefined" && bomb && bomb.state === "carried" && bomb.carrier && bomb.carrier.alive) ? bomb.carrier : null;
  var curP = tt.plantPick;
  if(car && car.planting && curP && curP.pt) return curP;
  var curState = plantSpotState(tt, null);
  if(curP && curP.pt && curState.ok && tick - (curP.t || 0) < 16 && curP.t <= tick) return curP;
  var ctA = aliveCount("CT"), tA = aliveCount("T");
  var tsAlive = bots.filter(function(b){ return b.team === "T" && b.alive; });
  var hasMol = tsAlive.some(function(b){ return fireNadeCount(b.nades) > 0; });
  var secLeft = typeof ROUND_TIME_SEC === "number" ? (ROUND_TIME_SEC - (simTime - roundStartTime)) : 60;

  if(!RMEM._plM || RMEM._plM !== matchNum){ RMEM._plM = matchNum; RMEM._plH = {}; }
  var plHist = RMEM._plH[tt.site] || (RMEM._plH[tt.site] = []);

  // Легальные знания о живых CT (<= 10с) и доступные позиции постпланта tPost
  var freshCTs = [];
  if(typeof kvLast === "function"){
    var BLt = kvLast("T");
    for(var eidP in BLt){
      var loP = BLt[eidP], eoP = typeof teamBot === "function" ? teamBot(eidP) : null;
      if(!eoP || !eoP.alive || eoP.team !== "CT" || tick - loP.tick > 10 * TICK_HZ) continue;
      freshCTs.push(loP);
    }
  }
  if(curP && curP.pt && curState.ok){
    var curZ2 = curP.pt.z != null ? curP.pt.z : visFloorAt(curP.pt.x, curP.pt.y, site.z);
    var curVis = freshCTs.some(function(ct){
      var ctz = ct.z != null ? ct.z : visFloorAt(ct.x, ct.y, curZ2);
      return hasLOS(curP.pt.x, curP.pt.y, ct.x, ct.y, curZ2, ctz) && !(typeof smokeBlocks === "function" && smokeBlocks(curP.pt.x, curP.pt.y, ct.x, ct.y, curZ2 + 40, ctz + 40));
    });
    if(!curVis){ curP.t = tick; return curP; }
  }
  var tPosts = [];
  var rDefMax = (typeof DEFUSE_HEAR === "number" ? DEFUSE_HEAR : 700) - 60;
  var Psite = POS && POS[tt.site];
  if(Psite && Psite.tPost && typeof zonePoint === "function"){
    Psite.tPost.forEach(function(n){
      var zp = zonePoint(n, site);
      if(!zp || DM.hypot(zp.x - site.x, zp.y - site.y) > rDefMax + 150) return;
      var ctOnPost = freshCTs.some(function(c){ return DM.hypot(c.x - zp.x, c.y - zp.y) < 160; });
      if(!ctOnPost) tPosts.push({ name: n, x: zp.x, y: zp.y, z: zp.z != null ? zp.z : visFloorAt(zp.x, zp.y, site.z) });
    });
  }

  var rawPts = sitePlantPro(tt.site).filter(function(c){ return canPlantAt(tt.site, c.x, c.y); }).slice(0, 6);
  [
    {pt: O.def, tag: "def"},
    {pt: O.safe, tag: "safe"},
    {pt: O.open, tag: "open"},
    {pt: O.molly, tag: "molly"}
  ].forEach(function(opt){
    if(!opt.pt || !canPlantAt(tt.site, opt.pt.x, opt.pt.y)) return;
    var ex = rawPts.filter(function(p){ return DM.hypot(p.x - opt.pt.x, p.y - opt.pt.y) < 20; })[0];
    if(ex) ex._prefTag = ex._prefTag || opt.tag;
    else rawPts.push({ x: opt.pt.x, y: opt.pt.y, share: 0.14, _prefTag: opt.tag });
  });
  var plantPts = rawPts.filter(function(c){
    var cz = c.z != null ? c.z : navOnlyZ(c.x, c.y);
    if(typeof navAt === "function" && !navAt(c.x, c.y, cz)) return false;
    return !(typeof inFire === "function" && inFire(c.x, c.y, cz));
  });
  if(car && plantPts.length > 1 && typeof pathPts === "function"){
    var reachPts = plantPts.filter(function(c){ return DM.hypot(car.baseX - c.x, car.baseY - c.y) <= 24 || pathPts(car.baseX, car.baseY, c.x, c.y, car.z).length > 0; });
    if(reachPts.length) plantPts = reachPts;
  }
  if(!plantPts.length) plantPts = [{ x: (O.safe || O.def).x, y: (O.safe || O.def).y, share: 0.2, _prefTag: "safe" }];

  var defPt = O.def || site;
  var scored = plantPts.map(function(c){
    var cz = c.z != null ? c.z : visFloorAt(c.x, c.y, site.z);
    var w = Math.max(0.08, c.share || 0.12);
    var ctVis = freshCTs.some(function(ct){
      var ctz = ct.z != null ? ct.z : visFloorAt(ct.x, ct.y, cz);
      return hasLOS(c.x, c.y, ct.x, ct.y, cz, ctz) && !(typeof smokeBlocks === "function" && smokeBlocks(c.x, c.y, ct.x, ct.y, cz + 40, ctz + 40));
    });
    if(ctVis) w *= 0.25;
    var safeCtEntry = !!(g && g.ctEntry && !hasLOS(c.x, c.y, g.ctEntry.x, g.ctEntry.y, cz));
    var openTEntry = !!(g && g.tEntry && hasLOS(c.x, c.y, g.tEntry.x, g.tEntry.y, cz));
    if(safeCtEntry && ctA >= tA) w *= 1.5;
    else if(openTEntry && tA >= ctA + 1) w *= 1.45;

    // Совместный счёт постпланта: сколько доступных tPost видят бомбу и могут играть на неё
    var matchingPosts = tPosts.filter(function(p){ return DM.hypot(p.x - c.x, p.y - c.y) <= rDefMax && hasLOS(p.x, p.y, c.x, c.y, p.z, cz); });
    if(matchingPosts.length >= 2) w *= 1.25;
    else if(matchingPosts.length === 0 && tPosts.length > 0) w *= 0.6;
    if(hasMol && tA >= 2 && matchingPosts.some(function(p){ return DM.hypot(p.x - c.x, p.y - c.y) <= NADE_THROW_RANGE * 0.8; })){
      w *= (c._prefTag === "molly" || (O.molly && DM.hypot(c.x - O.molly.x, c.y - O.molly.y) < 35)) ? 1.75 : 1.2;
    }
    if(car){
      var dCar = DM.hypot(c.x - car.x, c.y - car.y);
      w *= secLeft < 16 ? (1 / (1 + dCar / 140)) : (1 / (1 + dCar / 380));
    }
    var rep = plHist.filter(function(h){ return h.r !== roundNum && roundNum - h.r <= 2 && DM.hypot(c.x - h.x, c.y - h.y) < 35; }).length;
    if(rep > 0 && secLeft >= 12) w *= 0.35;

    var candKind = c._prefTag || ((O.molly && hasMol && DM.hypot(c.x - O.molly.x, c.y - O.molly.y) < 35) ? "molly" : safeCtEntry ? "safe" : openTEntry ? "open" : "def");
    return { pt: { x: c.x, y: c.y }, w: w, kind: candKind, posts: matchingPosts.slice(0, 3).map(function(p){ return p.name; }), safeVis: !ctVis, dCar: car ? DM.hypot(c.x - car.x, c.y - car.y) : DM.hypot(c.x - defPt.x, c.y - defPt.y) };
  });

  var safePool = scored.filter(function(p){ return p.safeVis; });
  var pickPool = safePool.length ? safePool : scored;
  var chosen;
  if(secLeft < 11){
    chosen = pickPool.slice().sort(function(p1, p2){ return (p1.safeVis === p2.safeVis ? 0 : (p1.safeVis ? -1 : 1)) || (p1.dCar - p2.dCar); })[0];
  } else {
    var wSum = pickPool.reduce(function(a, v){ return a + v.w; }, 0);
    var hrP = hashRand(matchNum * 997 + roundNum * 131 + tt.site.charCodeAt(0) * 17) * wSum;
    chosen = pickPool[pickPool.length - 1];
    for(var i = 0; i < pickPool.length; i++){ hrP -= pickPool[i].w; if(hrP <= 0){ chosen = pickPool[i]; break; } }
  }
  var pickedPt = chosen.pt, kind = chosen.kind;
  if(!curP || DM.hypot(pickedPt.x - curP.pt.x, pickedPt.y - curP.pt.y) >= 20){
    plHist.push({r: roundNum, x: pickedPt.x, y: pickedPt.y}); if(plHist.length > 4) plHist.shift();
    logEvent("T: плант "+({safe:"в безопасную точку (не видно со входа CT)", open:"открытый — держим снаружи", def:"дефолтный", molly:"под молотов — сбить дефуз с пост-планта"})[kind]+" на "+tt.site);
  }
  tt.plantPick = {pt: pickedPt, kind: kind, postPlan: chosen.posts, t: tick};
  return tt.plantPick;
}
// (v381, М135) места планта про на этом сайте (MAP.pro.plants, tools/map/plants_bake.py), сначала частые
// (v409, владелец 22.10: «почему он не ставит первые 10 секунд») место планта выбирается только из мест про (sitePlantPro), а начать
// плант можно было только внутри границы сайта (onSite). Граница — красный квадрат радара (Mirage) / зона «Asite» (Ancient) — не
// покрывает места, где ставили про: вне её 13 из 22 мест A Mirage (66 % плантов), 11 из 14 мест A Ancient (96 %). Носитель доходил до
// точки, стоял и топтался, пока случайно не шагнёт внутрь (м1 р1 Mirage: на точке с 44,5 с, плант — в 60,0). Теперь ставить можно и
// в клетке места про (PLANT_CELL — сетка кластера в tools/map/plants_bake.py: там про ставили ≥ 3 раз), а не только внутри границы
var PLANT_CELL = 24;
function canPlantAt(k, x, y){
  var S = SITES[k]; if(!S) return false;
  if(covAt(x, y)) return false;   // (v519, пак 09.11 п.20; Р-11: «укрытия попадают внутрь зоны — на них плентить не могут»)
  // (v519, владелец 09.11: «мы делали красную зону плантов — только в ней могут плентить») было ещё «или клетка, где ставили про» — она бывала
  // и вне зоны; зоны сайта нет — как раньше (места про)
  if(S.poly) return onSite(S, x, y);
  return onSite(S, x, y) || sitePlantPro(k).some(function(p){ return Math.abs(p.x-x) <= PLANT_CELL/2 && Math.abs(p.y-y) <= PLANT_CELL/2; });
}
function sitePlantPro(k){
  return ((MAP.pro && MAP.pro.plants) || []).filter(function(p){ return p.site === k; }).sort(function(a, c){ return c.share - a.share; })
    .map(function(p){ return {x: p.x, y: p.y, share: p.share}; });
}
function sitePlantSpot(site){
  var plantPts = sitePlantPro(site.key).filter(function(c){ return (!site.poly || pointInPoly(c.x, c.y, site.poly)) && !covAt(c.x, c.y); });   // (v519) в зоне, не на укрытии
  if(plantPts.length) return {x: plantPts[0].x, y: plantPts[0].y};   // (v381, М135) самое частое место планта про
  if(!site.poly) return {x:site.x, y:site.y};
  var c = centroidOf(site.poly), best = null, bd = Infinity;
  NAVAREAS.forEach(function(z){
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var zc = zoneCentroid(z);
    if(!pointInPoly(zc.x, zc.y, site.poly)) return;
    var d = DM.hypot(zc.x-c.x, zc.y-c.y);
    if(d < bd){ bd = d; best = zc; }
  });
  return best ? {x:best.x, y:best.y} : {x:site.x, y:site.y};
}

// ---------- выбор позиций: не "в ряд у одной точки", а разные укрытые места ----------
// Кандидаты — центры проходимых полигонов навмеша в кольце [rMin, rMax] вокруг
// центра. Оценка: must — обязательная видимость (например, бомбы для пост-планта),
// hideFrom — точки, откуда НЕ должно быть видно (укрытие от CT), see — точки,
// которые хорошо бы видеть (проход). Жадно набираем count мест с отступом
// minGap друг от друга. Кэш на раунд — чтобы позиции не прыгали каждый тик.
var spotCache = {};
// (2) открытые углы: сколько РАЗНЫХ направлений со стороны врага (зоны ближе
// к его спавну, чем моя) видят точку. Про встаёт так, чтобы его видели с
// одного выхода за раз; точка под 3–4 выходами — смерть от первого же захода
var ED_CACHE = {CT:null, T:null}, EXP_CACHE = {}, EXP_WARM = null;
function spotExposureDistances(team, readOnly){
  var sp = team === "CT" ? T_SPAWN : CT_SPAWN, z0 = bzOf(sp.x, sp.y, readOnly);
  return bzDist(z0 >= 0 ? [z0] : []);
}
function spotExposurePrepared(){
  var W = EXP_WARM;
  return W && W.zones === BZ.ids && W.samples === ZONE_SAMPLES &&
    W.nav === NAVAREAS && W.geometry === VIS_GEN ? W : null;
}
function spotExposure(team, x, y){
  if(!BZ.ids.length || !team) return 0;
  var ck = team+Math.round(x/12)+","+Math.round(y/12); if(EXP_CACHE[ck] !== undefined) return EXP_CACHE[ck];
  var ED = ED_CACHE[team] || (ED_CACHE[team] = spotExposureDistances(team)), zc = bzOf(x,y);
  // Клетки BZ.grid назначает первый игровой запрос. Готовый ответ
  // годится, пока этому запросу соответствуют зона и расстояния от спавна.
  var W = spotExposurePrepared(), prepared = W?.[team]?.get(x+","+y);
  if(prepared?.[0] === zc && ED.every(function(d,i){ return d === W.dist[team][i]; })) return (EXP_CACHE[ck] = prepared[1]);
  return (EXP_CACHE[ck] = spotExposureAt(x,y,zc,ED));
}
function spotExposureAt(x,y,zc,ED){
  var bins = {}, n = 0;
  if(zc >= 0){
    var my = ED[zc], eye = visFloorAt(x,y) + VIS_EYE.stand;
    for(var j=0;j<BZ.ids.length;j++){
      if(j === zc || !(ED[j] < my - 80)) continue;
      var smp = ZONE_SAMPLES[BZ.ids[j]] || (BZ.cent[j] ? [BZ.cent[j]] : []);
      for(var k=0;k<smp.length && k<5;k++){
        var q = smp[k], d = DM.hypot(q.x-x, q.y-y); if(d < 60 || d > 1000) continue;
        if(!visLine(x,y,eye,q.x,q.y,visFloorAt(q.x,q.y)+VIS_EYE.stand,false)) continue;
        var bi = Math.round(DM.atan2(q.y-y, q.x-x)/0.55); if(bi === -6) bi = 6;
        if(!bins[bi]){ bins[bi] = 1; n++; }
        break;
      }
    }
  }
  return n;
}
function spotExposureWarmTick(){
  if(typeof r7PathUp === "function" && typeof R7 !== "undefined" && R7.K && R7.mode !== "ts" && typeof R7P !== "undefined" && (!R7P.g || r7PathStale())) r7PathUp();
  if(!BZ.ids.length || !m3()) return;
  var W = spotExposurePrepared() || (EXP_WARM = {idx:0,CT:new Map(),T:new Map(),
    zones:BZ.ids,samples:ZONE_SAMPLES,nav:NAVAREAS,geometry:VIS_GEN,
    dist:{CT:spotExposureDistances("CT",true),T:spotExposureDistances("T",true)}});
  // За тик закупки готовим до 12 центров навмеша для каждой стороны.
  // Это производный кэш карты, решение о посте принимает мозг в раунде.
  for(var end=Math.min(NAVAREAS.length,W.idx+12); W.idx<end; W.idx++){
    var area=NAVAREAS[W.idx];
    if(NAV_BLOCKED[area.id] || !(zoneGraph[area.id]||[]).length) continue;
    var c=zoneCentroid(area), key=c.x+","+c.y;
    if(W.CT.has(key)) continue;
    var zc = bzOf(c.x,c.y,true);
    W.CT.set(key,[zc,spotExposureAt(c.x,c.y,zc,W.dist.CT)]);
    W.T.set(key,[zc,spotExposureAt(c.x,c.y,zc,W.dist.T)]);
  }
}
function pickSpotsPtsSig(arr){
  if(!arr || !arr.length) return "";
  return arr.map(function(p){ return Math.round(p.x/4)+","+Math.round(p.y/4)+(p.z!=null?":"+Math.round(p.z/16):""); }).join(";");
}
function pickSpotsKey(key, center, count, o, expT, ppL){
  var ptsS = function(arr){ return pickSpotsPtsSig(arr); };
  var seeWs = o.seeW && o.seeW.length ? o.seeW.map(function(h){ return Math.round(h.pt.x/4)+","+Math.round(h.pt.y/4)+(h.pt.z!=null?":"+Math.round(h.pt.z/16):"")+"*"+(+h.w).toFixed(2); }).join(";") : "";
  return key+"|"+count+"|"+Math.round(center.x)+","+Math.round(center.y)+(center.z!=null?","+Math.round(center.z/16):"") +
    (expT ? "|e"+expT : "") + (ppL ? "|p"+ppL : "") + (o.zone ? "|z"+o.zone : "") +
    "|r"+(o.rMin||0)+"-"+(o.rMax||170)+"g"+(o.minGap||55)+(o.reach?"R":"") +
    (o.cross ? "|x"+Math.round(o.cross.from.x/4)+","+Math.round(o.cross.from.y/4)+">"+Math.round(o.cross.pt.x/4)+","+Math.round(o.cross.pt.y/4) : "") +
    (o.hideFrom && o.hideFrom.length ? "|hf"+ptsS(o.hideFrom) : "") +
    (o.see && o.see.length ? "|se"+ptsS(o.see) : "") +
    (o.must && o.must.length ? "|mu"+ptsS(o.must) : "") +
    (o.avoidNades && o.avoidNades.length ? "|an"+ptsS(o.avoidNades) : "") +
    (seeWs ? "|sw"+seeWs : "");
}
function pickSpots(key, center, count, o){
  simEvIn("pickSpots", arguments);
  o = o || {};
  // сторона — только явная (Р3.2, место ш.2б: SPOT_TEAM убран; вызовы мозгов T / CT передают team, остальные — без стороны)
  var expT = o.team || null;
  var ppTeam = expT, ppL = ppTeam ? ppLayer(ppTeam) : null;
  var ck = pickSpotsKey(key, center, count, o, expT, ppL);
  if(!o.noCache && spotCache[ck]) return spotCache[ck];
  var rMin = o.rMin||0, rMax = o.rMax||170, gap = o.minGap||55;
  var cands = [];
  // (Р3.3, 26.11) след хозяина места: варианты и отсев по причинам — только при включённом следе (вне состояния игры)
  var RJ = DLOG.on ? {} : null, rj = function(k){ if(RJ) RJ[k] = (RJ[k] || 0) + 1; };
  NAVAREAS.forEach(function(z){
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z), cz = navFloorZ(z, c.x, c.y);
    var d = DM.hypot(c.x-center.x, c.y-center.y);
    if(d < rMin || d > rMax) return;
    if(insideSolidWall(c.x, c.y)){ rj("в стене"); return; }
    if(o.zone && zoneIdAt(c.x, c.y) !== o.zone){ rj("не та зона"); return; }   // (Г4, 04.11, п.13) место — внутри названной зоны
    if(o.must && !o.must.every(function(m){ return hasLOS(c.x, c.y, m.x, m.y, cz, m.z); })){ rj("не видно нужного"); return; }
    if(o.reach && segCrossesManualWalls(center.x, center.y, c.x, c.y) && d < 60){ rj("не дойти"); return; }
    var sc = 0;
    (o.hideFrom||[]).forEach(function(h){ if(!hasLOS(c.x, c.y, h.x, h.y, cz, h.z)) sc += 2; });
    (o.see||[]).forEach(function(h){ if(hasLOS(c.x, c.y, h.x, h.y, cz, h.z)) sc += 1; });
    // раздел 11.1: двойное покрытие — точка ценна не только видимостью основного
    // подхода, но и тем, что попутно простреливает второе направление (коннектор)
    (o.seeW||[]).forEach(function(h){ if(hasLOS(c.x, c.y, h.pt.x, h.pt.y, cz, h.pt.z)) sc += h.w; });
    // раздел 11.1: "занимают под раскид" — держат точку с поправкой на то, куда
    // враг обычно кидает молотов/HE в этом матче, а не только от пуль
    (o.avoidNades||[]).forEach(function(h){ var hd = DM.hypot(c.x-h.x, c.y-h.y); if(hd < 220) sc -= 1.4*(1 - hd/220); });
    // раздел 12: кроссфаер — вторая точка смотрит на тот же вход под другим
    // углом, чем первый защитник (50–120°): у кого-то из двоих всегда есть выстрел,
    // и заходящий не может взять обоих одним пиком
    if(o.cross){
      var X = o.cross, pt = X.pt;
      if(hasLOS(c.x, c.y, pt.x, pt.y, cz, pt.z) && DM.hypot(c.x-X.from.x, c.y-X.from.y) > 90){
        var a1 = DM.atan2(c.y-pt.y, c.x-pt.x), a2 = DM.atan2(X.from.y-pt.y, X.from.x-pt.x);
        var da = Math.abs(DM.wrapPi(a1-a2));
        if(da > 0.87 && da < 2.1) sc += 1.5; else if(da > 0.5) sc += 0.6;
      }
    }
    sc -= d/(rMax*3); // при прочих равных — ближе к центру
    if(ppL) sc += BAL.proW * proAt(ppTeam, c.x, c.y, ppL);
    if(expT){ var ex = spotExposure(expT, c.x, c.y); if(ex > 1) sc -= 0.8*(ex - 1); }
    cands.push({x:c.x, y:c.y, z:cz, sc:sc});
  });
  cands.sort(function(a,b){ return b.sc - a.sc; });
  var lkTgt3 = (o.must && o.must[0]) || (o.see && o.see[0]) || null;
  if(lkTgt3 && typeof postSpotValid3D === "function" && cands.length){
    var lim3 = Math.min(cands.length, Math.max(count * 4, 16));
    for(var j3 = 0; j3 < lim3; j3++){
      var c3 = cands[j3];
      if(!postSpotValid3D({x:c3.x, y:c3.y, z:c3.z}, lkTgt3, c3.z)) c3.sc -= 2.5;
    }
    var head3 = cands.slice(0, lim3).sort(function(a,b){ return b.sc - a.sc; });
    for(var h3 = 0; h3 < lim3; h3++) cands[h3] = head3[h3];
  }
  var out = [];
  for(var i=0;i<cands.length && out.length<count;i++){
    var c = cands[i];
    if(out.some(function(q){ return DM.hypot(q.x-c.x, q.y-c.y) < gap; })){ rj("рядом со взятым"); continue; }
    out.push(c);
  }
  while(out.length < count) out.push({x:center.x, y:center.y, z:center.z != null ? center.z : navOnlyZ(center.x, center.y)}); // запас, если места не нашлось
  if(RJ) dlogTeam(expT || "?", "места", "«" + key + "»: вариантов " + cands.length + ", отсев " + JSON.stringify(RJ) + ", выбрано " + out.length + " из " + count);
  if(!o.noCache){
    var n = (spotCache.__n || 0) + 1;
    if(n > 2048){ spotCache = { __n: 0 }; n = 1; }
    spotCache[ck] = out;
    spotCache.__n = n;
  }
  return out;
}
// раздел 11.1: не строго лучший вариант, но лучший — чаще; сохраняет
// непредсказуемость выбора позиции (её не должны "читать" по одному прогону),
// но мягко тянет к точкам с лучшим покрытием / меньшей историей вражеских гранат
function weightedPick(n, seed){
  if(n <= 1) return 0;
  var total = n*(n+1)/2, r = hashRand(seed)*total, acc = 0;
  for(var i=0;i<n;i++){ acc += (n-i); if(r < acc) return i; }
  return n-1;
}
// поставить группу ботов на разные позиции вокруг точки
function groupPost(members, center, look, tag, o){
  if(!members.length) return 0;
  var spots = pickSpots(tag, center, members.length, o), okCnt = 0;
  members.forEach(function(b, i){
    var r = intentProposeTask(b, spots[i], look, true, tag);
    if(!r.ok && r.why === "нет пути" && (spots[i].x !== center.x || spots[i].y !== center.y)) r = intentProposeTask(b, center, look, true, tag);
    if(r.ok) okCnt++;
  });
  return okCnt;
}

