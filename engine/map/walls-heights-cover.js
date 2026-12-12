// [хозяева: applyWalls, covList, hgtInfo, wbAfter, wbList] ---------- стены (v241, из переделки v198) ----------
// Одно место хранения стен: WALL_POLYS — замкнутые многоугольники [[x,y],...] в координатах радара 0..2048
// (формат src/data/walls.json ветки rebuild-v238, с правками владельца). Правка владельца из базы страницы
// (редактор карты, вкладка «стены») заменяет их. После любой правки — applyWalls(true): пересобирает всё,
// что игра строит из стен (отрезки для движения, сплошные многоугольники, навмеш, спавны, опасность зон, видимость).
var WALL_POLYS_CODE = MAP.walls.polys;
var WALL_POLYS = JSON.parse(JSON.stringify(WALL_POLYS_CODE));
var MANUAL_WALLS = [];      // отрезки стен [x1,y1,x2,y2] — движение (crossesWall), гранаты, рисование
var WALL_SOLID_POLYS = [];  // те же стены как многоугольники {x,y} — «точка внутри стены»
var WALLS_SIG = "";
function applyWalls(full){
  MANUAL_WALLS.length = 0;
  WALL_SOLID_POLYS = WALL_POLYS.map(function(poly){ return poly.map(function(p){ return {x:p[0], y:p[1]}; }); });
  var h = 0;
  WALL_POLYS.forEach(function(poly){
    for(var i=0;i<poly.length;i++){
      var a = poly[i], b = poly[(i+1)%poly.length];
      MANUAL_WALLS.push([a[0],a[1],b[0],b[1]]);
      h = (h*31 + Math.round(a[0]*10)*7 + Math.round(a[1]*10)) % 2147483647;
    }
  });
  WALLS_SIG = MANUAL_WALLS.length + ":" + h;
  if(!full || typeof zonesById === "undefined" || !zonesById) return;
  rebuildNav();
  if(typeof resnapSpawns === "function") resnapSpawns();
  if(typeof HOLD_CANDS !== "undefined") HOLD_CANDS = {};
  if(typeof visInvalidate === "function") visInvalidate();   // и таблица «откуда простреливается»
}
// при загрузке applyWalls вызывает mapBoot (zone-danger) — один явный порядок загрузки карты (Р3.4)

// ======================= v199: высоты и этажи (19_map_heights.js) =======================
// Данные — src/data/heights.json (делает tools/map/heights_bake.py из навмеша и
// радаров Simple Radar): у каждого участка пола (полигона навмеша) высота z,
// уровень lvl, «крыто сверху» cov, номер рампы; уступы, стрелки «вверх»,
// «уровень над уровнем». Правки владельца (вкладка «высоты» редактора карты) —
// HGT_OWN {id: {lvl, cov}} поверх автоматического; в базе страницы — документ
// map/heights, в коде — поле own в heights.json (забирает tools/map/map_pull.py).
// Только показ и разметка: на игру (движение, стрельбу, видимость) пока не влияет.
// Состояние слоя и редактора в снимок игры не попадает (src/build.py, список UI).
var HEIGHTS = MAP.heights;
var HGT_AUTO = {};          // id → [z, lvl, cov, ramp]
HEIGHTS.areas.forEach(function(r){ HGT_AUTO[r[0]] = r; });
function hgtOwnFromList(list){
  var o = {};
  (Array.isArray(list) ? list : []).forEach(function(e){ var v = {}; if(e.lvl !== undefined) v.lvl = e.lvl; if(e.cov !== undefined) v.cov = e.cov; o[e.id] = v; });
  return o;
}
function hgtOwnToList(o){
  return Object.keys(o).map(Number).sort(function(a, b){ return a - b; }).map(function(id){
    var e = {id: id}; if(o[id].lvl !== undefined) e.lvl = o[id].lvl; if(o[id].cov !== undefined) e.cov = o[id].cov; return e; });
}
var HGT_OWN_CODE = hgtOwnFromList(HEIGHTS.own);
var HGT_OWN = JSON.parse(JSON.stringify(HGT_OWN_CODE));

// итог по участку: автоматическое + правка владельца
function hgtInfo(id){
  var a = HGT_AUTO[id]; if(!a) return null;
  var o = HGT_OWN[id] || {};
  return { id: id, z: a[1], lvl: o.lvl !== undefined ? o.lvl : a[2], cov: o.cov !== undefined ? o.cov : a[3], ramp: a[4],
           autoLvl: a[2], autoCov: a[3], own: !!HGT_OWN[id] };
}
// ======================= v200: высота укрытий (19_map_obstacles.js) =======================
// Данные — src/data/cover.json (делает tools/map/cover_bake.py из стен и навмеша):
// у каждого укрытия (ящик, колонна, низкая стена, отдельная стена) — высота над
// полом рядом h (единицы игры; null — не измерено, «выше головы» по умолчанию) и
// категория. Форма: shape "wall" — та стена WALL_POLYS, внутри которой точка pt
// (правка стен двигает и укрытие), shape "piece" — своя форма poly.
// Правки владельца (вкладка «укрытия» редактора карты) — COV_OWN {id: {pt, cat|h, poly?}}
// поверх автоматического; в базе страницы — документ map/cover, в коде — поле own
// в cover.json (забирает tools/map/map_pull.py).
// Только показ и разметка: на игру (видимость, стрельбу) пока не влияет.
// Состояние слоя и редактора в снимок игры не попадает (src/build.py, список UI).
var COVER = MAP.cover;
// рост CS2: стоя 72 (глаза 64), присев 54 (глаза 46); пороги — как в cover.json (_about)
var COV_HIGH = 72, COV_CHEST = 46;
var COV_CAT = {
  high:  { name: "выше головы", col: [205, 64, 92],  tip: "стоящего не видно целиком" },
  chest: { name: "по грудь",    col: [236, 170, 48], tip: "стоя голову видно, присев — нет" },
  low:   { name: "низкое",      col: [70, 200, 225], tip: "присевший видит поверх; закрывает ноги или ничего" }
};
var COV_ORDER = ["high", "chest", "low"];
function covCatOf(h){ return (h === null || h === undefined || h >= COV_HIGH) ? "high" : (h >= COV_CHEST ? "chest" : "low"); }
var COV_AUTO = {};
COVER.items.forEach(function(it){ COV_AUTO[it.id] = it; });
function covOwnFromList(list){
  var o = {};
  (Array.isArray(list) ? list : []).forEach(function(e){
    var v = {pt: [e.pt[0], e.pt[1]]};
    if(e.cat !== undefined) v.cat = e.cat;
    if(e.h !== undefined) v.h = e.h;
    if(e.poly) v.poly = e.poly.map(function(q){ return [q[0], q[1]]; });
    o[e.id] = v;
  });
  return o;
}
function covOwnToList(o){
  return Object.keys(o).sort().map(function(id){
    var v = o[id], e = {id: id, pt: v.pt};
    if(v.cat !== undefined) e.cat = v.cat;
    if(v.h !== undefined) e.h = v.h;
    if(v.poly) e.poly = v.poly;
    return e;
  });
}
var COV_OWN_CODE = covOwnFromList(COVER.own);
var COV_OWN = JSON.parse(JSON.stringify(COV_OWN_CODE));

function covPts(p){ return p.map(function(q){ return {x: q[0], y: q[1]}; }); }
function covPolyArea(p){ var a = 0; for(var i = 0; i < p.length; i++){ var b = p[(i+1) % p.length]; a += p[i][0]*b[1] - b[0]*p[i][1]; } return Math.abs(a)/2; }
// стена, внутри которой точка (самая маленькая из таких)
function covWallAt(x, y){
  var best = null, ba = Infinity;
  WALL_POLYS.forEach(function(p){ if(pointInPoly(x, y, covPts(p))){ var a = covPolyArea(p); if(a < ba){ ba = a; best = p; } } });
  return best;
}

// ---------- итог: все укрытия с правками владельца ----------
// одно место: автоматическое (cover.json) + правка владельца (COV_OWN)
var COV_C = { key: null, list: [] };
function covList(){
  var key = WALLS_SIG + "|" + JSON.stringify(COV_OWN);
  if(COV_C.key === key) return COV_C.list;
  var out = [], byId = {};
  COVER.items.forEach(function(it){
    var poly = it.shape === "piece" ? it.poly : covWallAt(it.pt[0], it.pt[1]);
    if(!poly) return;                 // стену удалили — укрытия нет
    var c = {id: it.id, name: it.name, poly: poly, pt: it.pt, autoH: it.h, autoCat: it.cat, h: it.h, cat: it.cat,
             src: it.src, top: it.top, floor: it.floor, note: it.note || "", own: false, byOwner: false};
    out.push(c); byId[it.id] = c;
  });
  var lost = 0;
  Object.keys(COV_OWN).sort().forEach(function(id){
    var o = COV_OWN[id], c = byId[id];
    if(!c && o.poly){   // кусок, нарисованный владельцем
      c = {id: id, name: calloutName(o.pt[0], o.pt[1]), poly: o.poly, pt: o.pt, autoH: null, autoCat: "high", h: null, cat: "high",
           src: "own", top: null, floor: null, note: "", own: false, byOwner: true};
      out.push(c); byId[id] = c;
    }
    if(!c){   // id после пересчёта сменился — ищем укрытие по точке
      c = out.filter(function(k){ return !k.own && pointInPoly(o.pt[0], o.pt[1], covPts(k.poly)); })[0];
      if(!c){ lost++; return; }
    }
    c.own = true; c.ownId = id;
    if(o.h !== undefined){ c.h = o.h; c.cat = covCatOf(o.h); }
    else if(o.cat !== undefined){ c.cat = o.cat; c.h = null; }
  });
  COV_C.key = key; COV_C.list = out; COV_C.lost = lost;
  return out;
}
// укрытие под точкой: сначала то, у которого край ближе (8 px экрана), иначе самое маленькое из тех, что накрывают точку
function covAt(x, y){
  var L = covList(), best = null, ba = Infinity;
  L.forEach(function(c){ if(pointInPoly(x, y, covPts(c.poly))){ var a = covPolyArea(c.poly); if(a < ba){ ba = a; best = c; } } });
  return best;
}
function covHText(c){
  if(c.h === null || c.h === undefined) return c.own ? "числом не задана" : "не измерена (навмеша сверху нет)";
  return Math.round(c.h) + " ед.";
}

// ---------- слой «укрытия» ----------
// ======================= v202: прострелы (19_map_wallbang.js) =======================
// Данные — src/data/wallbang.json (делает tools/map/wallbang_bake.py): правила урона
// через стену CS2 (rules), пробитие оружия (weapons), материалы (materials) и
// простреливаемые куски стен и укрытий Ancient (items: материал, толщина t в ед. игры,
// источники и что предположение). Форма куска: shape "wall" — стена WALL_POLYS,
// внутри которой точка pt (ящик целиком), "piece" — своя форма poly.
// Правки владельца (вкладка «прострелы» редактора карты) — WB_OWN {id: {pt, on?, mat?, t?, poly?}}
// поверх автоматического; в базе страницы — документ map/wallbang, в коде — поле own
// в wallbang.json (забирает tools/map/map_pull.py).
// Только показ и разметка: на игру (стрельбу, урон) пока не влияет — это часть 2.
// Состояние слоя и редактора в снимок игры не попадает (src/build.py, список UI).
var WALLBANG = MAP.wallbang;
var WB_MAT = WALLBANG.materials, WB_RULES = WALLBANG.rules;
var WB_AUTO = {};
WALLBANG.items.forEach(function(it){ WB_AUTO[it.id] = it; });
function wbOwnFromList(list){
  var o = {};
  (Array.isArray(list) ? list : []).forEach(function(e){
    var v = {pt: [e.pt[0], e.pt[1]]};
    if(e.on !== undefined) v.on = !!e.on;
    if(e.mat !== undefined) v.mat = e.mat;
    if(e.t !== undefined) v.t = e.t;
    if(e.poly) v.poly = e.poly.map(function(q){ return [q[0], q[1]]; });
    o[e.id] = v;
  });
  return o;
}
function wbOwnToList(o){
  return Object.keys(o).sort().map(function(id){
    var v = o[id], e = {id: id, pt: v.pt};
    ["on", "mat", "t", "poly"].forEach(function(k){ if(v[k] !== undefined) e[k] = v[k]; });
    return e;
  });
}
var WB_OWN_CODE = wbOwnFromList(WALLBANG.own);
var WB_OWN = JSON.parse(JSON.stringify(WB_OWN_CODE));

// ---------- урон через стену (правила CS2; одно место — часть 2 возьмёт отсюда) ----------
// mod — модификатор материала (вход и выход из одного дерева/картона — 3, пластика — 2);
// потеря = урон × 0,16 + 3,75 / пробитие × 3 / mod + толщина² / (24 × mod)
function wbAfter(pen, dmg, mat, t){
  var m = WB_MAT[mat], R = WB_RULES;
  if(!m || t > R.max_thick) return 0;
  var mod = m.kind === "grate" ? R.grate_mod : (R.same_mat[m.kind] || m.pen);
  var share = m.kind === "grate" ? R.grate_share : R.lost_share, pm = 1/mod;
  var lost = dmg*share + R.wep_k/pen*pm*3 + pm*t*t/R.thick_div;
  return Math.max(0, dmg - lost);
}
function wbWeaponData(wkey){
  if(!WALLBANG || !WALLBANG.weapons) return null;
  return WALLBANG.weapons[wkey] || (wkey === "ELITE" ? WALLBANG.weapons.DUALIES : null);
}
function wbVpkMat(surfName){
  var s = String(surfName || "").toLowerCase();
  if(s.indexOf("glass") >= 0) return "glass";
  if(s.indexOf("chainlink") >= 0 || s.indexOf("metalvent") >= 0 || s.indexOf("ladder") >= 0) return "grate";
  if(s.indexOf("wood_panel") >= 0 || s.indexOf("cardboard") >= 0 || s.indexOf("wood_basket") >= 0 || s.indexOf("sheetrock") >= 0) return "plywood";
  if(s.indexOf("wood_crate") >= 0 || s.indexOf("wood_furniture") >= 0 || s.indexOf("plastic") >= 0 ||
     s.indexOf("computer") >= 0 || s.indexOf("upholstery") >= 0 || s.indexOf("rubber") >= 0 || s.indexOf("carpet") >= 0) return "wood_crate";
  if(s.indexOf("wood") >= 0) return "wood";
  if(s.indexOf("metalpanel") >= 0 || s.indexOf("metal_sheet") >= 0 || s.indexOf("metal_barrel") >= 0) return "metal_sheet";
  if(s.indexOf("metal") >= 0) return "metal_box";
  if(s.indexOf("plaster") >= 0) return "plaster";
  if(s.indexOf("tile") >= 0 || s.indexOf("pottery") >= 0) return "tile";
  if(s.indexOf("brick") >= 0) return "brick";
  return "concrete";
}
// урон оружия игры (WEAPONS) в грудь после стены: [без брони, в броне]
function wbChest(wkey, mat, t){
  var w = WEAPONS[wkey], wb = wbWeaponData(wkey);
  if(!w || !wb) return null;
  var d = wbAfter(wb.pen, w.dmg, mat, t);
  return [d, d*w.armorPen];
}

// ---------- итог: все куски с правками владельца ----------
var WB_C = { key: null, list: [] };
function wbList(){
  var key = WALLS_SIG + "|" + JSON.stringify(WB_OWN);
  if(WB_C.key === key) return WB_C.list;
  var out = [], byId = {};
  WALLBANG.items.forEach(function(it){
    var poly = it.shape === "piece" ? it.poly : covWallAt(it.pt[0], it.pt[1]);
    if(!poly) return;                 // стену удалили — куска нет
    var c = {id: it.id, name: it.name, callout: it.callout, poly: poly, pt: it.pt, shape: it.shape,
             mat: it.mat, t: it.t, on: true, autoMat: it.mat, autoT: it.t, radarT: it.radar_t,
             refs: it.refs || [], sure: it.sure || "", guess: it.guess || "", note: it.note || "", own: false, byOwner: false};
    out.push(c); byId[it.id] = c;
  });
  var lost = 0;
  Object.keys(WB_OWN).sort().forEach(function(id){
    var o = WB_OWN[id], c = byId[id];
    if(!c && !WB_AUTO[id]){   // кусок или стена, отмеченные владельцем
      var poly = o.poly || covWallAt(o.pt[0], o.pt[1]);
      if(!poly){ lost++; return; }
      c = {id: id, name: (o.poly ? "кусок" : "стена") + " (отмечено на странице)", callout: calloutName(o.pt[0], o.pt[1]), poly: poly, pt: o.pt,
           shape: o.poly ? "piece" : "wall", mat: "wood", t: 8, on: true, autoMat: null, autoT: null, radarT: null,
           refs: [], sure: "", guess: "", note: "", own: false, byOwner: true};
      out.push(c); byId[id] = c;
    }
    if(!c){   // id после пересчёта сменился — ищем кусок по точке
      c = out.filter(function(k){ return !k.own && !k.byOwner && pointInPoly(o.pt[0], o.pt[1], covPts(k.poly)); })[0];
      if(!c){ lost++; return; }
    }
    c.own = true; c.ownId = id;
    if(o.on !== undefined) c.on = o.on;
    if(o.mat !== undefined && WB_MAT[o.mat]) c.mat = o.mat;
    if(o.t !== undefined) c.t = o.t;
  });
  WB_C.key = key; WB_C.list = out; WB_C.lost = lost;
  return out;
}
// кусок под точкой (самый маленький из накрывающих); off — брать и выключенные
function wbAt(x, y, off){
  var best = null, ba = Infinity;
  wbList().forEach(function(c){
    if(!c.on && !off) return;
    if(pointInPoly(x, y, covPts(c.poly))){ var a = covPolyArea(c.poly); if(a < ba){ ba = a; best = c; } }
  });
  return best;
}
function wbSegHitsPoly(x1, y1, x2, y2, pts){
  var objPts = (pts.length && pts[0].x == null) ? covPts(pts) : pts;
  var ts = [];
  if(pointInPoly(x1, y1, objPts)) ts.push(0);
  for(var i = 0; i < objPts.length; i++){
    var p = objPts[i], q = objPts[(i + 1) % objPts.length];
    var rx = x2 - x1, ry = y2 - y1, sx = q.x - p.x, sy = q.y - p.y;
    var den = rx * sy - ry * sx;
    if(Math.abs(den) < 1e-9) continue;
    var t = ((p.x - x1) * sy - (p.y - y1) * sx) / den;
    var u = ((p.x - x1) * ry - (p.y - y1) * rx) / den;
    if(t >= 0 && t <= 1 && u >= 0 && u <= 1) ts.push(t);
  }
  if(pointInPoly(x2, y2, objPts)) ts.push(1);
  if(ts.length < 2) return null;
  var t0 = Math.min.apply(null, ts), t1 = Math.max.apply(null, ts);
  return t1 > t0 + 0.002 ? {t0: t0, t1: t1} : null;
}
// (v653) 3D-трассировка прострела на геометрии VPK (с поддержкой оверрайдов WB_OWN и фолбэком 2D для карт без VPK / синтетических точек)
function wbTraceRay2D(x1, y1, x2, y2, w, wb){
  var list = wbList(), hitItem = null, bestSpan = null;
  for(var i = 0; i < list.length; i++){
    var c = list[i];
    if(!c.on) continue;
    var span = wbSegHitsPoly(x1, y1, x2, y2, covPts(c.poly));
    if(span && (!bestSpan || span.t0 < bestSpan.t0)){
      bestSpan = span; hitItem = c;
    }
  }
  if(!hitItem || !bestSpan) return {ok: false, reason: "no_wb_surface"};
  var penDmg = wbAfter(wb.pen, w.dmg, hitItem.mat, hitItem.t);
  if(penDmg < 8) return {ok: false, reason: "no_penetration", mat: hitItem.mat, t: hitItem.t};
  var len = DM.hypot(x2 - x1, y2 - y1) || 1;
  var tOut = Math.min(0.99, bestSpan.t1 + 4 / len);
  var tIn = Math.max(0.01, bestSpan.t0 - 2 / len);
  var checks = [bestSpan.t0 * 0.5, tIn, tOut, Math.min(0.96, bestSpan.t1 + (1 - bestSpan.t1) * 0.7)];
  for(var ci = 0; ci < checks.length; ci++){
    var ct = checks[ci];
    if(ct <= 0.02 || ct >= 0.98) continue;
    if(ct >= bestSpan.t0 - 0.005 && ct <= bestSpan.t1 + 0.005) continue;
    var px = x1 + (x2 - x1) * ct, py = y1 + (y2 - y1) * ct;
    if(typeof insideSolidWall === "function" && insideSolidWall(px, py) && !wbAt(px, py)){
      return {ok: false, reason: "solid_behind", mat: hitItem.mat, t: hitItem.t};
    }
  }
  return {
    ok: true,
    source: "radar2d",
    item: hitItem,
    mat: hitItem.mat,
    thick: hitItem.t,
    penDmg: +penDmg.toFixed(1),
    mult: Math.min(0.95, penDmg / Math.max(1, w.dmg)),
    dist: Math.round(len),
    entry: {x: x1 + (x2 - x1) * bestSpan.t0, y: y1 + (y2 - y1) * bestSpan.t0},
    exit: {x: x1 + (x2 - x1) * tOut, y: y1 + (y2 - y1) * tOut}
  };
}
function wbTraceRay(x1, y1, z1, x2, y2, z2, wkey){
  var w = typeof WEAPONS !== "undefined" ? WEAPONS[wkey] : null;
  var wb = wbWeaponData(wkey);
  if(!w || !wb) return {ok: false, reason: "no_weapon_data"};
  if(z1 != null && z2 != null && !navSameFloorZ(z1, z2, 95)) return {ok: false, reason: "diff_floor"};
  var M = typeof m3 === "function" ? m3() : null;
  if(!M || typeof m3TraceSolids !== "function") return wbTraceRay2D(x1, y1, x2, y2, w, wb);
  var pu = (typeof MAP !== "undefined" && MAP.pxUnits) || 2.5;
  var len2D = DM.hypot(x2 - x1, y2 - y1) || 1;
  var f1 = z1 != null ? z1 : (typeof visFloorAt === "function" ? visFloorAt(x1, y1) : 0);
  var f2 = z2 != null ? z2 : (typeof visFloorAt === "function" ? visFloorAt(x2, y2) : f1);
  var az = f1 + 52, bz = f2 + 44;
  var distU = Math.sqrt(len2D*len2D*pu*pu + (bz-az)*(bz-az));
  if(distU > ((WB_RULES && WB_RULES.max_dist) || 3000)) return {ok: false, reason: "too_far"};
  var maxThick = (WB_RULES && WB_RULES.max_thick) || 90;
  var segs = m3TraceSolids(M, x1, y1, az, x2, y2, bz, "sight", 5, maxThick);
  if(!segs.length){
    return wbTraceRay2D(x1, y1, x2, y2, w, wb);
  }
  var curDmg = w.dmg, maxWalls = (WB_RULES && WB_RULES.max_walls) || 4;
  var hits = [], totalThick = 0;
  for(var i = 0; i < segs.length; i++){
    var s = segs[i];
    if(i >= maxWalls) return {ok: false, reason: "no_penetration", mat: hits[0] ? hits[0].mat : wbVpkMat(s.mat), t: Math.round(totalThick)};
    var mx = (s.x0 + s.x1) * 0.5, my = (s.y0 + s.y1) * 0.5;
    var ov = wbAt(mx, my, true);
    if(ov && ov.own && !ov.on) return {ok: false, reason: "no_penetration", mat: ov.mat || wbVpkMat(s.mat), t: Math.round(s.thickU)};
    var matKey = (ov && ov.on && ov.mat) ? ov.mat : wbVpkMat(s.mat);
    var thick = (ov && ov.on && ov.t) ? (ov.own ? Math.min(s.thickU, ov.t) : (s.thickU > 45 && ov.t <= 16 ? s.thickU : Math.min(s.thickU, ov.t))) : s.thickU;
    if(thick > maxThick) return {ok: false, reason: "no_penetration", mat: matKey, t: Math.round(thick)};
    curDmg = wbAfter(wb.pen, curDmg, matKey, thick);
    totalThick += thick;
    if(curDmg < 8) return {ok: false, reason: "no_penetration", mat: matKey, t: Math.round(thick)};
    hits.push({
      mat: matKey, vpkMat: s.mat, thick: Math.round(thick * 10) / 10, prim: s.prim,
      x0: s.x0, y0: s.y0, z0: s.z0, x1: s.x1, y1: s.y1, z1: s.z1, remDmg: +curDmg.toFixed(1)
    });
  }
  var first = hits[0], last = hits[hits.length - 1], lastSeg = segs[segs.length - 1];
  var tExit = Math.min(0.995, lastSeg.t1 + 2.5 / len2D);
  var exX = x1 + (x2 - x1) * tExit, exY = y1 + (y2 - y1) * tExit, exZ = az + (bz - az) * tExit;
  var ovItem = wbAt((first.x0 + first.x1) * 0.5, (first.y0 + first.y1) * 0.5, false);
  return {
    ok: true,
    source: "vpk3d",
    item: ovItem || null,
    mat: first.mat,
    vpkMat: first.vpkMat,
    thick: Math.round(totalThick * 10) / 10,
    penDmg: +curDmg.toFixed(1),
    mult: Math.min(0.95, curDmg / Math.max(1, w.dmg)),
    dist: Math.round(len2D),
    distU: Math.round(distU),
    hits: hits,
    entry: {x: first.x0, y: first.y0, z: first.z0},
    exit: {x: exX, y: exY, z: exZ}
  };
}
// Тактическая проверка допустимости прострела без чтения истины врагов
function wbCanShoot(b, targetPt){
  if(!b || !b.alive || !targetPt) return {ok: false, reason: "invalid"};
  if(b._sawEnemy || b.planting || b.defusing || b._reloading || (typeof tick === "number" && tick < (b.blindUntil || 0))) return {ok: false, reason: "busy"};
  if(!b.weapon || b._knife || (b.ammo || 0) < 5) return {ok: false, reason: "ammo_or_weapon"};
  var d = DM.hypot(targetPt.x - b.x, targetPt.y - b.y);
  if(d < 60 || d > Math.min(1100, b.weapon.range || 1100)) return {ok: false, reason: "range"};
  var tz = targetPt.z != null ? targetPt.z : b.z;
  if(typeof hasLOS === "function" && hasLOS(b.x, b.y, targetPt.x, targetPt.y, b.z, tz)) return {ok: false, reason: "direct_los_prefire"};
  // Не простреливать при союзнике на линии огня
  if(typeof bots !== "undefined"){
    var ux = (targetPt.x - b.x) / d, uy = (targetPt.y - b.y) / d;
    for(var i = 0; i < bots.length; i++){
      var m = bots[i];
      if(!m.alive || m === b || m.team !== b.team) continue;
      if(m.z != null && b.z != null && Math.abs(m.z - b.z) > 76) continue;
      var rx = m.x - b.x, ry = m.y - b.y, pr = rx * ux + ry * uy;
      if(pr > 0 && pr < d && Math.abs(rx * uy - ry * ux) < 28) return {ok: false, reason: "ally_in_line"};
    }
  }
  return wbTraceRay(b.x, b.y, b.z, targetPt.x, targetPt.y, tz, b.weapon.key);
}

// ---------- слой «прострелы» ----------
