// [хозяева: —] ---------- официальный navmesh (.nav, распарсен из de_ancient.nav v36) ----------
// Заменяет ручные зоны как источник геометрии ходьбы: 1970 полигонов,
// официально посчитанных игрой как проходимая поверхность, со связями
// (conn) между соседними полигонами. Раз область существует — значит она
// не пересекает стены (так их вычисляет сама игра), поэтому маршрут,
// построенный по этим полигонам, физически не может пройти сквозь стену —
// в отличие от старого способа (ручные зоны + отдельно нарисованные стены,
// которые могли не совпадать друг с другом).
var zonesById: Record<number, NavArea | undefined>, zoneGraph: NavGraph, portalCount: number, portalMissing: number, wallSegs: WallSegment[];

var _POLY_BB = typeof WeakMap !== "undefined" ? new WeakMap<readonly NavXY[], [number, number, number, number]>() : null;

function pointInPoly(px: number,py: number,points: readonly NavXY[]): boolean{
  var n = points.length;
  if(n < 3) return false;
  if(_POLY_BB){
    var bb = _POLY_BB.get(points);
    if(!bb){
      var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for(var k=0;k<n;k++){ var p = points[k]; if(p.x<x0) x0=p.x; if(p.x>x1) x1=p.x; if(p.y<y0) y0=p.y; if(p.y>y1) y1=p.y; }
      bb = [x0, x1, y0, y1];
      _POLY_BB.set(points, bb);
    }
    if(px < bb[0] || px > bb[1] || py < bb[2] || py > bb[3]) return false;
  }
  var inside = false;
  for(var i=0,j=n-1;i<n;j=i++){
    var xi=points[i].x, yi=points[i].y, xj=points[j].x, yj=points[j].y;
    var intersect = ((yi>py)!==(yj>py)) && (px < (xj-xi)*(py-yi)/(yj-yi)+xi);
    if(intersect) inside = !inside;
  }
  return inside;
}
// (v321) участки навмеша под точкой — по сетке; где пол в два этажа (Mirage: Underpass под Short), берётся участок,
// ближайший по высоте к z (бот знает свою высоту — bot.z); иначе, как раньше, первый по порядку
type NavGridFast = { ox: number; oy: number; w: number; h: number; inv: number; cells: (number[] | undefined)[] };
type NavGridMap = Record<string, number[] | undefined> & { _fast?: NavGridFast };
var NAV_GRID: NavGridMap | null = null, NAV_GRID_C = 64;
function navGridBuild(): NavGridMap{
  var grid: NavGridMap = {};
  NAV_GRID = grid;
  var gxMin = Infinity, gxMax = -Infinity, gyMin = Infinity, gyMax = -Infinity;
  for(var ni = 0; ni < NAVAREAS.length; ni++){
    var zn = NAVAREAS[ni], pts = zn.points;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for(var pi = 0; pi < pts.length; pi++){ var p = pts[pi]; if(p.x < x0) x0 = p.x; if(p.y < y0) y0 = p.y; if(p.x > x1) x1 = p.x; if(p.y > y1) y1 = p.y; }
    var gx0 = Math.floor(x0/NAV_GRID_C), gx1 = Math.floor(x1/NAV_GRID_C);
    var gy0 = Math.floor(y0/NAV_GRID_C), gy1 = Math.floor(y1/NAV_GRID_C);
    if(gx0 < gxMin) gxMin = gx0; if(gx1 > gxMax) gxMax = gx1;
    if(gy0 < gyMin) gyMin = gy0; if(gy1 > gyMax) gyMax = gy1;
    for(var gx = gx0; gx <= gx1; gx++)
      for(var gy = gy0; gy <= gy1; gy++){ var k = gx+","+gy; (grid[k] || (grid[k] = [])).push(ni); }
  }
  if(gxMin <= gxMax && gyMin <= gyMax){
    var w = gxMax - gxMin + 1, h = gyMax - gyMin + 1;
    var cells: (number[] | undefined)[] = new Array(w * h);
    for(var gy = gyMin; gy <= gyMax; gy++){
      var row = (gy - gyMin) * w;
      for(var gx = gxMin; gx <= gxMax; gx++){
        var lst = grid[gx + "," + gy];
        if(lst) cells[row + (gx - gxMin)] = lst;
      }
    }
    var fast: NavGridFast = { ox: gxMin, oy: gyMin, w: w, h: h, inv: 1 / NAV_GRID_C, cells: cells };
    Object.defineProperty(grid, "_fast", { value: fast, enumerable: false, configurable: true });
  }
  return grid;
}
function navGridAt(x: number, y: number): number[] | undefined{
  var grid = NAV_GRID || navGridBuild();
  var fast = grid._fast;
  if(fast){
    var gx = Math.floor(x * fast.inv), gy = Math.floor(y * fast.inv);
    var ix = gx - fast.ox, iy = gy - fast.oy;
    return (ix >= 0 && ix < fast.w && iy >= 0 && iy < fast.h) ? fast.cells[iy * fast.w + ix] : undefined;
  }
  return grid[Math.floor(x/NAV_GRID_C)+","+Math.floor(y/NAV_GRID_C)];
}
function navAt(x: number, y: number, z?: number | null): NavArea | null{
  var L = navGridAt(x, y); if(!L) return null;
  var first: NavArea | null = null, firstD = Infinity, best: NavArea | null = null, bd = Infinity;
  for(var i=0;i<L.length;i++){
    var zn = NAVAREAS[L[i]];
    if(NAV_BLOCKED[zn.id] || !pointInPoly(x,y,zn.points)) continue;
    var d = Infinity;
    if(z != null){
      var pz = typeof navFloorZ === "function" ? navFloorZ(zn, x, y) : zn.z;
      d = Math.abs(pz - z);
    }
    if(!first){ first = zn; firstD = d; }
    if(z == null) break;
    if(d < bd){ bd = d; best = zn; }
  }
  if(!first) return null;
  return (best && firstD - bd > 1) ? best : first;   // Z-чувствительный выбор полигона без порога NAV_JUMP_UP (AUD-014)
}
// (v546, владелец 10.11, Mirage A: «бот хочет запрыгнуть на ящик и не может») высота пола под точкой, если он там один (крыша ящика, уступ):
// у точек поста высоты нет (места про, раскладки — по радару), и путь вёл на пол бота рядом с ящиком. Под точкой несколько этажей
// (больше ступеньки, 18 ед.) — null: «не знаю», как раньше (пол на уровне бота)
function navOnlyZ(x: number, y: number, refZ?: number | null): number | null{
  var L = navGridAt(x, y); if(!L) return null;
  var lo: NavArea | null = null, hi = -Infinity;
  for(var i=0;i<L.length;i++){ var zn = NAVAREAS[L[i]]; if(NAV_BLOCKED[zn.id] || !pointInPoly(x, y, zn.points)) continue; if(!lo || zn.z < lo.z) lo = zn; hi = Math.max(hi, zn.z); }
  if(lo && hi - lo.z <= NAV_STEP_Z) return navFloorZ(lo, x, y);
  if(refZ != null){ var hit = navAt(x, y, refZ); if(hit) return navFloorZ(hit, x, y); }
  return null;
}
function zoneOf(x: number,y: number,z?: number | null): NavArea | null{
  // заблокированные (внутри стены) полигоны пропускаем — иначе бот, стоящий
  // на таком, получил бы стартовую зону без единого перехода
  var hit = navAt(x, y, z || z === 0 ? z : null); if(hit) return hit;
  // fallback: point fell in a tiny gap between areas (navmesh doesn't
  // perfectly tile down to the pixel) — snap to nearest area centroid
  // (v333, отметка владельца: magixx застрял на спавне T за перилами) ближайший участок — тот, до которого можно дойти, не
  // проходя сквозь стену (и на своей высоте, если она известна); раньше брался просто ближайший центр — за перилами, и путь
  // шёл сквозь них
  var C: (NavXY & {zn: NavArea; d: number})[] = [];
  NAVAREAS.forEach(function(zn){
    if(NAV_BLOCKED[zn.id] || !(zoneGraph[zn.id]||[]).length) return;
    var cx=0,cy=0; zn.points.forEach(function(p){cx+=p.x;cy+=p.y;}); cx/=zn.points.length; cy/=zn.points.length;
    C.push({zn:zn, x:cx, y:cy, d:DM.hypot(cx-x,cy-y) + (z != null ? Math.abs(zn.z - z)*0.5 : 0)});
  });
  C.sort(function(a,b){ return a.d - b.d; });
  for(var i=0;i<Math.min(12, C.length);i++) if(!segCrossesManualWalls(x, y, C[i].x, C[i].y)) return C[i].zn;
  return C.length ? C[0].zn : null;
}

// ---------- portal segments between adjacent nav areas (same tolerant-overlap
// algorithm previously used for the hand-drawn zones, now applied only to
// pairs the .nav file itself declares adjacent via each area's conn list —
// so we're not doing an all-pairs search over 1970 areas, just the real
// neighbors) ----------
function dist2(a: NavXY,b: NavXY): number{ return DM.hypot(a.x-b.x, a.y-b.y); }
function zoneEdges(z: Pick<NavArea, "points">): NavSegment[]{
  var pts = z.points, out: NavSegment[] = [];
  for(var i=0;i<pts.length;i++) out.push([pts[i], pts[(i+1)%pts.length]]);
  return out;
}
// These are pixel tolerances tuned for the navmesh at its original (.nav
// file's own) scale. Align mode lets you resize the whole navmesh relative
// to the radar image (navTransform.scale) — if these stayed fixed absolute
// pixel values, shrinking the navmesh would make real gaps between separate
// walls fall inside the tolerance (walls wrongly vanish, bots walk/see
// through them), and growing it would make genuinely-shared edges fall
// outside the tolerance (real doorways wrongly become walls). rebuildNav()
// rescales these to navTransform.scale on every rebuild so detection stays
// correct at any zoom level.
var PORTAL_TOL = 10, PORTAL_MIN_OVERLAP = 4;
function segOverlap(ea: NavSegment, eb: NavSegment): NavSegment | null{
  var d1x=ea[1].x-ea[0].x, d1y=ea[1].y-ea[0].y;
  var len1 = DM.hypot(d1x,d1y);
  if(len1<1e-6) return null;
  d1x/=len1; d1y/=len1;
  var d2x=eb[1].x-eb[0].x, d2y=eb[1].y-eb[0].y;
  var len2 = DM.hypot(d2x,d2y);
  if(len2<1e-6) return null;
  d2x/=len2; d2y/=len2;
  var cross = Math.abs(d1x*d2y - d1y*d2x);
  if(cross > 0.08) return null;
  function perpDist(px: number,py: number): number{ return Math.abs((px-ea[0].x)*d1y - (py-ea[0].y)*d1x); }
  if(perpDist(eb[0].x,eb[0].y) > PORTAL_TOL) return null;
  if(perpDist(eb[1].x,eb[1].y) > PORTAL_TOL) return null;
  function proj(px: number,py: number): number{ return (px-ea[0].x)*d1x + (py-ea[0].y)*d1y; }
  var a0=0, a1=len1, b0=proj(eb[0].x,eb[0].y), b1=proj(eb[1].x,eb[1].y);
  var bMin=Math.min(b0,b1), bMax=Math.max(b0,b1);
  var lo=Math.max(a0,bMin), hi=Math.min(a1,bMax);
  if(hi-lo < PORTAL_MIN_OVERLAP) return null;
  return [ {x:ea[0].x+d1x*lo, y:ea[0].y+d1y*lo}, {x:ea[0].x+d1x*hi, y:ea[0].y+d1y*hi} ];
}
// Returns BOTH a display midpoint (weighted average of every overlapping
// sub-segment) AND the single LONGEST overlapping segment, oriented along
// za's own edge direction — that's what the funnel algorithm needs: the real
// physical "doorway" a bot can cross anywhere along, not just at one point.
function computePortal(za: Pick<NavArea, "points"> & Partial<Pick<NavArea, "z">>, zb: Pick<NavArea, "points"> & Partial<Pick<NavArea, "z">>): NavPortal | null{
  var ei = zoneEdges(za), ej = zoneEdges(zb), segs: NavSegment[] = [];
  ei.forEach(function(ea){ ej.forEach(function(eb){ var ov = segOverlap(ea,eb); if(ov) segs.push(ov); }); });
  if(!segs.length) return null;
  var hasZ = za.z != null && zb.z != null && typeof navFloorZ === "function";
  var sx=0, sy=0, totalLen=0, longest=segs[0], longestLen=-1, bestAbsDz=Infinity;
  segs.forEach(function(s){
    var len = dist2(s[0],s[1]);
    var mx = (s[0].x+s[1].x)/2, my = (s[0].y+s[1].y)/2;
    sx += mx*len; sy += my*len; totalLen += len;
    var absDz = hasZ ? Math.abs(navFloorZ(zb, mx, my) - navFloorZ(za, mx, my)) : 0;
    if(!hasZ || segs.length === 1){
      if(len>longestLen){ longestLen=len; longest=s; bestAbsDz=absDz; }
    } else if(absDz + 18 < bestAbsDz || (Math.abs(absDz - bestAbsDz) <= 18 && len > longestLen)){
      longestLen = len; longest = s; bestAbsDz = absDz;
    }
  });
  var mid = totalLen>0 ? {x:sx/totalLen, y:sy/totalLen} : {x:segs[0][0].x, y:segs[0][0].y};
  var dz = hasZ ? (navFloorZ(zb, mid.x, mid.y) - navFloorZ(za, mid.x, mid.y)) : undefined;
  return dz !== undefined ? {mid:mid, seg:longest, dz:dz} : {mid:mid, seg:longest};
}



// The wall set actually used for collision (crossesWall) and shooting/LOS
// (hasLOS) — see the "рисовать стены вручную" UI. Seeded from WALLEDGES_RAW
// below (the pre-navmesh hand-traced solid-prop outlines — much cleaner
// than anything auto-derived from navmesh triangulation ever was), then
// never touched by rebuildNav again; only the align-walls and draw-mode UI
// mutate it from here on.
