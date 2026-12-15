// [хозяева: floorCover, floorViewReset, floorViewTick, inFire, ladderTick, laddersBuild, navAtLevel, navOnFloor, navSetArea, navSetClimb, navSetFall, navSetLandAt, navSetZ]
function fireDamageFor(sec){ var n = Math.floor(sec/FIRE_HIT_SEC), d = 0; for(var k=1;k<=n;k++) d += Math.min(FIRE_HIT_MAX, k); return d; }
// (v438) загорелся молотов — у кого оставшийся путь проходит через огонь (точка пути или отрезок ближе радиуса огня), путь строится
// заново (buildWaypointPath обходит огонь, FIRE_DETOUR, 050): раньше путь, построенный до огня, вёл прямо в него
// (v450, док владельца 28.10 №5: «раш через Рампу, а идут через Палас»; м19 р1: CT кинули молотов на T Ramp, путь T0 к Tetris построился
// в обход через Palace Entry и после того, как огонь погас, остался тем же — T0 вернулся на спавн и пошёл через Палас) огонь погас / потушен
// — пути, построенные, пока он горел (обход, v438), строятся заново: обход больше не нужен
var FIRE_GONE_GAIN = 1;   // (v583a) с: новый путь после огня берётся, если короче старого хотя бы на секунду бега — проектное число
var FIRE_GONE_R = 1500;   // (v450) ед. карты: кто мог идти в обход этого огня — проектное число
function fireGoneRepath(fr){
  // (путь, построенный при огне, отметить нельзя: маршрут тактики склеивает свои куски) — пути всех, кто в FIRE_GONE_R от огня
  // (v583a, владелец 17.11: «огонь погас — это не всегда повод менять путь»; м302, CT1 у Connector развернулся назад, когда догорел молотов у входа
  // на B в 977 px от него) путь меняет только тот, кому новый путь от его места заметно короче оставшегося старого (обходил огонь); остальные идут
  // как шли. И радиус — в px (было: FIRE_GONE_R в единицах сравнивался с px — сбрасывались пути почти всей карты)
  bots.forEach(function(b){ if(!b.alive || !b.path || !b.path.length || b.planting || b.defusing || b.pathIdx >= b.path.length || DM.hypot(b.baseX-fr.x, b.baseY-fr.y) > FIRE_GONE_R/PX_UNITS) return;
    var P = b.path, e = P[P.length-1], old = 0, px = b.baseX, py = b.baseY;
    for(var i = b.pathIdx; i < P.length; i++){ old += DM.hypot(P[i][0]-px, P[i][1]-py); px = P[i][0]; py = P[i][1]; }
    var np = pathPts(b.baseX, b.baseY, e[0], e[1], b.z, e[2]); if(!np || !np.length) return;
    if(old - polyLen(np) >= SPEED*FIRE_GONE_GAIN){ intentProposeMove(b, [], "огонь погас — путь короче", 0); } });
}
function fireRepath(fx, fy, type){
  var R = fireRangePx(type) + FIRE_BODY;
  bots.forEach(function(b){ if(!b.alive || !b.path || b.pathIdx >= b.path.length || b.planting || b.defusing) return;
    // уже в огне — выходит своим ходом (tick). (v555, отметка владельца м300 р5: CT1 стоял в 78 ед. от центра при круге 78,4 — «в огне», хотя
    // огонь его не касался: путь не перестроился, обход по Stairs (+43 ед.) не взят, 4,5 с ждал у края) — по настоящей форме огня (inFire)
    if(inFire(b.baseX, b.baseY, b.z)) return;
    var px = b.baseX, py = b.baseY;
    for(var i = b.pathIdx; i < b.path.length; i++){ var q = b.path[i];
      var dx = q[0]-px, dy = q[1]-py, L2 = dx*dx + dy*dy, t = L2 > 0 ? Math.max(0, Math.min(1, ((fx-px)*dx + (fy-py)*dy)/L2)) : 0;
      if(DM.hypot(px + dx*t - fx, py + dy*t - fy) <= R){ intentProposeMove(b, [], "fire-repath", 0); return; }
      px = q[0]; py = q[1]; } });
}
var FIRE_GATHER_LEFT = 17;   // (v583a) с
function fireCommit(b){
  if(!b) return false;
  if(b.planting || b.defusing) return b.hp > fireDamageFor(((b.planting ? b.plantUntil : b.defuseUntil) - tick)/TICK_HZ) + 10;
  var going = b.path && b.pathIdx < b.path.length;
  if(!going || b.holding || (b.post && inFire(b.post.x, b.post.y, b.post.z))) return false;   // держит угол — не идёт насквозь, а стоит в огне
  // (v438, док владельца 27.10: «боты часто идут в молик»; замер: 224 захода «сам» на 8 матчей) сквозь огонь — только задача, которая
  // не ждёт, пока он прогорит: бомба (плант, дефуз, сбить плант / дефуз, ретейк и сбор под него, убежать от взрыва, поднять бомбу).
  // Остальные ждут у края (fireSafe) или идут в обход (путь, FIRE_DETOUR). Было — любой, у кого хватало HP
  if(!(b.post && taskProp(b.post.tag, "fireCommit"))) return false;
  // (v583a, владелец 18.11: «разбери огонь полностью, чтобы не стояли в нём»; снимок м5 т46080: CT2 «сбор под ретейк» пошёл через молотов к
  // середине, получил 87 урона за 1,8 с; потом тот же CT на ретейке — 52 урона за 2,1 с) сбор и заход на ретейк ждут, пока огонь прогорит, если время
  // есть: сквозь огонь — только когда до взрыва
  // меньше, чем горит молотов и дефуз без кита (FIRE_GATHER_LEFT, проектное: 7 + 10 с)
  if(taskProp(b.post.tag, "fireIfLate") && !(bomb && bomb.state === "planted" && bombTimeLeftTicks() < FIRE_GATHER_LEFT*TICK_HZ)) return false;
  var nf = fires[0], bd = Infinity;
  for(var fi = 0; fi < fires.length; fi++){ var d = DM.hypot(fires[fi].x - b.baseX, fires[fi].y - b.baseY); if(d < bd){ bd = d; nf = fires[fi]; } }
  var fr = nf ? (nf.flames && nf.flames.length ? nf.flames.reduce(function(m, fl){ return Math.max(m, (fl.d||0) + fl.r); }, fireRangePx(nf.type)) : fireRangePx(nf.type)) + FIRE_BODY : NADE.molly.radius;
  var runSec = 2 * fr / Math.max(1, SPEED * weaponSpeedMul(b)) + (b.curSpeed < SPEED * 0.7 ? 0.35 : 0);
  return b.hp > fireDamageFor(runSec) + FIRE_MARGIN;
}
// (v321) высота шага: без связи в навмеше нельзя подняться выше прыжка (JUMP_UP), и нельзя залезть туда, откуда есть
// только спуск (связь «только спрыгнуть» — окно B Apps на Mirage). Спрыгнуть — можно
var JUMP_UP = NAV_JUMP_UP;   // ед. игры: выше без помощи не запрыгнуть (CS2 ~ 66 с приседом; как JUMP_UP в tools/map/heights_bake.py)
var NAV_ID = null;
function navArea(id){ if(id == null) return null; if(!NAV_ID || NAV_ID.src !== NAVAREAS){ NAV_ID = {src: NAVAREAS, m: {}}; NAVAREAS.forEach(function(a){ NAV_ID.m[a.id] = a; }); } return NAV_ID.m[id] || null; }
// (v333) участок навмеша под точкой на уровне lvl (±JUMP_UP; в 12 ед. от края — тоже свой пол: щели навмеша, Ladder Room над Underpass)
function navAtLevel(x, y, lvl){
  var hasFast = typeof navGridAt === "function";
  if(!hasFast && !NAV_GRID) navGridBuild();
  var best = null, bd = Infinity;
  for(var oi = 0; oi < 9; oi++){
    if(best && oi > 0) break;
    var ox = oi === 1 ? 6 : oi === 2 ? -6 : oi === 5 ? 12 : oi === 6 ? -12 : 0;
    var oy = oi === 3 ? 6 : oi === 4 ? -6 : oi === 7 ? 12 : oi === 8 ? -12 : 0;
    var px = x + ox, py = y + oy;
    var L = (hasFast ? navGridAt(px, py) : NAV_GRID[Math.floor(px/NAV_GRID_C)+","+Math.floor(py/NAV_GRID_C)]) || [];
    for(var i=0;i<L.length;i++){ var a = NAVAREAS[L[i]]; if(NAV_BLOCKED[a.id] || Math.abs(a.z - lvl) > JUMP_UP || !pointInPoly(px, py, a.points)) continue;
      var d = Math.abs(a.z - lvl); if(d < bd){ bd = d; best = a; } }
  }
  return best;
}
function navLinked2(a, b){   // связь в сторону движения напрямую или через один участок (мелкие ступени за тик)
  if(navLinked(a, b)) return true;
  var E = zoneGraph[a.id] || [];
  for(var i=0;i<E.length;i++){ var m = navArea(E[i].to); if(m && navLinked(m, b)) return true; }
  return false;
}
// (v546) с участка a на уровень z (± ступенька) — прыжком по связи навмеша (перепад на краю ≤ NAV_JUMP_UP, не подъём из демок): с самого a или с
// соседних участков его уровня (до 3 переходов — путь после натяжки пропускает участки, точка пути — на стыке участков)
function navJumpLinked(a, z){
  // (v553, отметка владельца 11.11 «спустился в андер — по лестнице в Ladder»: бот у лестницы (−56), точка пути — её низ (−164); связь «спрыгнуть» рядом
  // принималась за прыжок — лестница не бралась, бот шагал с края и падал сквозь пол на −364) только прыжок ВВЕРХ; вниз ниже прыжка — по лестнице
  if(z <= a.z) return false;
  var Q = [a], seen = {}; seen[a.id] = 1;
  for(var d = 0; d < 3 && Q.length; d++){ var N = [];
    for(var q = 0; q < Q.length; q++){ var m = Q[q], E = zoneGraph[m.id] || [];
      for(var i = 0; i < E.length; i++){ var t = navArea(E[i].to); if(!t) continue;
        if(Math.abs(t.z - z) <= NAV_STEP_Z && Math.abs(t.z - a.z) > NAV_STEP_Z && !NAV_CLIMB_UP[m.id+">"+t.id] && navEdgeDz(m, E[i]) <= NAV_JUMP_UP) return true;
        if(!seen[t.id] && Math.abs(t.z - a.z) <= NAV_STEP_Z){ seen[t.id] = 1; N.push(t); } } }
    Q = N; }
  return false;
}
function navLinked(a, b){ var E = zoneGraph[a.id] || []; for(var i=0;i<E.length;i++) if(E[i].to === b.id) return true; return false; }
// (v550) фаза подъёма через стоянку: seg 1 — прыжок на промежуточный ящик, 0 — стоит на нём CLIMB_DWELL тиков (не больше трети времени), 2 —
// прыжок наверх; без стоянки — один прыжок (seg 1). q — доля текущего прыжка. CLIMB_DWELL — порог стоянки сборщика из демок (PLATEAU_T, climbs_bake)
var CLIMB_DWELL = 0;   // (v551, владелец 11.11: «нет инерции») без остановки на промежуточном ящике — прыжки подряд, с ходу (v550 было 8)
function climbPhase(C){
  var t = Math.min(C.dur, tick - C.t0);
  if(!C.mid) return {seg: 1, q: t/C.dur};
  var W = Math.min(CLIMB_DWELL, Math.round(C.dur/3)), H = (C.dur - W)/2;
  return t < H ? {seg: 1, q: t/H} : t < H + W ? {seg: 0, q: 0} : {seg: 2, q: Math.min(1, (t - H - W)/H)};
}
// (v549, владелец 11.11, скрины у Van: «стоит спиной к машине — так же прыгает спиной») прыжок (подъём из демок, через щель) — лицом туда,
// куда смотрят про при отталкивании (a — угол на карте из демок): смотрит мимо больше JUMP_FACE — стоит у края и разворачивается (взгляд —
// jumpLook, 270), не дольше JUMP_FACE_WAIT, потом прыгает как есть. true — ещё разворачивается (обычный шаг не делается). Числа — проектные
var JUMP_FACE = Math.PI/4, JUMP_FACE_BACK = Math.PI/2, JUMP_FACE_WAIT = 32;   // JUMP_FACE_BACK — проектное число (v551)
function jumpFaceWait(bot, a, to){
  // Прыжок выполняется с ходу без остановки и принудительного поворота в ящик/стену.
  if(to){ var dir = DM.atan2(to.y - bot.baseY, to.x - bot.baseX); if(a == null || Math.abs(DM.wrapPi(a - dir)) > JUMP_FACE) a = dir; }
  bot._jumpPrep = {a: a, t: tick};
  bot._jfw = null;
  return false;
}
// (v359, владелец: «сделать систему лестниц, чтобы не было проблем с Palace») лестница — отдельный переход: концы лестницы —
// участки .nav (MAP.navmesh.ladders), низ и верх — ближайшая пара участков разной высоты. Путь ведёт на другой этаж через
// лестницу — бот идёт к её концу на своём этаже (точка вставляется в путь), там лезет: позиция и высота плавно меняются за
// время подъёма (LADDER_SPEED ед. игры/с — проектное число, в CS2 по лестнице ~ шагом), без проверок стен и пола, в конце —
// участок другого конца и путь заново. Раньше этаж у лестницы угадывался по полу под ногами (оба этажа рядом) — бота
// перекидывало между этажами и он «трясся»
var CLIMB_FLOOR_TOL = NAV_FLOOR_TOL, CLIMB_MID_R = 50, CLIMB_MAX_STEP = 76;   // См. v541/v549: единый допуск высоты (NAV_FLOOR_TOL), радиус поиска опоры, максимальная высота одного шага.
var GAP_NEAR = 15, JUMP_NEAR_WAIT = 16;   // JUMP_NEAR_WAIT — тиков (0,25 с), проектное число (v551)   // (v546/v654) ед. карты: у точки отталкивания — прыгает с достаточным запасом для разбега
var LADDERS = null, LADDERS_PHYS = false, LADDER_SPEED = 150, LADDER_NEAR = 40, LADDER_SEEK = 260, LADDER_FAR = 150;
var CLIMB_BY_EDGE = {}, CLIMB_AT = {};   // (v551) подъём из демок по связи графа; по точке приземления в пути (navGapKey)
function laddersBuild(){
  LADDERS = []; CLIMB_BY_EDGE = {}; CLIMB_AT = {};
  LADDERS_PHYS = typeof planPhysicalJump === "function" && typeof nadeTraceFn === "function" && typeof m3Game === "function" && typeof WSPEED !== "undefined" && !!WSPEED && typeof NADE_P !== "undefined" && !!NADE_P && typeof WEAPONS !== "undefined";
  var byId = {}; NAVAREAS.forEach(function(a){ byId[a.id] = a; });
  var cen = function(a){ var x = 0, y = 0; a.points.forEach(function(p){ x += p.x; y += p.y; }); return {x: x/a.points.length, y: y/a.points.length}; };
  ((MAP.navmesh && MAP.navmesh.ladders) || []).forEach(function(l){
    var S = (l.below||[]).concat(l.above||[]).map(function(id){ return byId[id]; }).filter(Boolean); if(S.length < 2) return;
    var zMin = Math.min.apply(null, S.map(function(a){ return a.z; })), zMax = Math.max.apply(null, S.map(function(a){ return a.z; }));
    var lo = S.filter(function(a){ return a.z - zMin < (zMax - zMin)/2; }), hi = S.filter(function(a){ return a.z - zMin >= (zMax - zMin)/2; });
    var best = null, bd = Infinity;
    lo.forEach(function(a){ hi.forEach(function(b){ var ca = cen(a), cb = cen(b), d = DM.hypot(ca.x-cb.x, ca.y-cb.y); if(d < bd){ bd = d; best = {lo:{x:ca.x, y:ca.y, z:a.z, area:a.id}, hi:{x:cb.x, y:cb.y, z:b.z, area:b.id}}; } }); });
    if(best) LADDERS.push(best);
  });
  // (v372) подъёмы из демок: точки низа и верха — где лезли про, время — медиана из демок; только вверх (вниз — спрыгнуть)
  ((MAP.climbs && MAP.climbs.climbs) || []).forEach(function(c){
    var inside = function(e){ var a = byId[e.area]; if(!a || pointInPoly(e.x, e.y, a.points)) return {x:e.x, y:e.y, z:e.z, area:e.area};
      var q = navClampInto(a, e.x, e.y); return {x:q.x, y:q.y, z:e.z, area:e.area}; };
    var lo = inside(c.lo), hi = inside(c.hi), M3 = m3();
    if(LADDERS.some(function(L){ return L.up && L.lo.area === lo.area && L.hi.area === hi.area && DM.hypot(L.lo.x-lo.x, L.lo.y-lo.y) < 15 && DM.hypot(L.hi.x-hi.x, L.hi.y-hi.y) < 15 && Math.abs(L.hi.z-hi.z) < 20; })) return;
    // (v405, отметка владельца 22.10, Mirage у Palace Entry: «там забор так не перепрыгнуть») верх подъёма, где в 3D-геометрии нет пола
    // на его высоте (± CLIMB_FLOOR_TOL) — узкий верх стены, на котором стоит участок .nav, — не подъём: путь вёл через него на −42
    if(M3 && !m3Floors(M3, hi.x, hi.y).some(function(z){ return Math.abs(z - hi.z) <= CLIMB_FLOOR_TOL; })) return;
    // (v533, владелец 10.11: «залезают на уступ 122 ед. напрямую, а должны через соседний ящик») подъём выше одного прыжка — через стоянку
    // на промежуточном ящике (c.mid, из демок): бот лезет низ → стоянка → верх, а не по прямой сквозь стену
    // (v541) стоянка — на настоящей поверхности промежуточного ящика из 3D-геометрии (в радиусе CLIMB_MID_R от точки из демок, на её высоте,
    // ближе всего к верху): точка из демок бывает в воздухе (13 из 15). Поверхности нет — подъёма нет
    var mid = null;
    if(c.mid){ if(!M3) return;
      for(var dx = -CLIMB_MID_R; dx <= CLIMB_MID_R; dx += 2) for(var dy = -CLIMB_MID_R; dy <= CLIMB_MID_R; dy += 2){ if(DM.hypot(dx, dy) > CLIMB_MID_R) continue;
        var mx = c.mid.x + dx, my = c.mid.y + dy;
        m3Floors(M3, mx, my).forEach(function(f){ if(Math.abs(f - c.mid.z) > CLIMB_FLOOR_TOL || f < c.lo.z + 18 || f > c.hi.z - 18) return;
          var g = DM.hypot(hi.x - mx, hi.y - my); if(!mid || g < mid.g) mid = {x: mx, y: my, z: f, g: g}; }); }
      if(!mid) return; }
    // (v542, отметка и скрин владельца 10.11: «бот забирается на уступ, где написано „не пройти — край ящика“: как он туда залазит?») залазил
    // подъёмом из демок 2135 / 2112 → верх ящика B — с прохода прямо на край: по 3D-геометрии там 81–86 ед., а прыжок в CS2 — до ~66 (с
    // приседом). Сборщик подъёмов принимал шаг до прыжок + 25 (допуск высоты навмеша), а высота навмеша — центр участка, не пол у края.
    // Теперь каждый шаг подъёма — по 3D: пол внизу (у точки низа) → поверхность стоянки → поверхность верха; шаг выше CLIMB_MAX_STEP — подъёма
    // нет (так же, как в редакторе высот: «не пройти»). Подъём через промежуточный ящик, где оба шага — прыжки, остаётся
    if(M3){ var fLo = m3FloorAt(M3, lo.x, lo.y, lo.z + 18), fHi = m3Floors(M3, hi.x, hi.y).filter(function(z){ return Math.abs(z - hi.z) <= CLIMB_FLOOR_TOL; })[0];
      if(fLo == null || fHi == null) return;
      var steps = mid ? [mid.z - fLo, fHi - mid.z] : [fHi - fLo];
      // Частота из демок ранжирует доступные переходы. Для каждого шага нужна физически достижимая опора.
      if(steps.some(function(d){ return d > CLIMB_MAX_STEP; })) return;
      if(LADDERS_PHYS){
        var pTr = nadeTraceFn(), gLoP = m3Game(M3, lo.x, lo.y);
        var fLoNear = typeof m3FloorNearNav === "function" ? m3FloorNearNav(M3, lo.x, lo.y, lo.z) : fLo;
        var stP = {x: gLoP[0], y: gLoP[1], z: fLoNear, vx: 0, vy: 0, vz: 0, onGround: true, crouch: false};
        var prBot = {walking: false, crouching: false, weapon: WEAPONS.AK};
        if(mid && typeof planTwoLegJump === "function"){
          var pair = planTwoLegJump(prBot, stP, mid, hi, M3, pTr);
          if(!pair) return;
          mid = pair.mid;
        } else {
          var l1 = planPhysicalJump(prBot, stP, mid || hi, M3, pTr);
          if(!l1) return;
          if(mid && !planPhysicalJump(prBot, l1.land, hi, M3, pTr)) return;
        }
      }
    }
    var Lc = {lo:lo, hi:hi, up:true, sec:c.sec, n:c.n || 0, mid:mid ? {x:mid.x, y:mid.y, z:mid.z} : null, Y: c.yaw0 != null ? {yaw0:c.yaw0, yaw1:c.yaw1, yawM:c.yawM != null ? c.yawM : null} : null};   // (v549) взгляд из демок — углы на карте
    LADDERS.push(Lc);
    // (v551, владелец 11.11, Van: «идёт к треугольнику и прыгает оттуда») подъём по связи графа «низ → верх» — тот, по которому путь построен
    // (buildWaypointPath, paths): на связь — самый частый в демках
    var ek = lo.area + ">" + hi.area; if(!CLIMB_BY_EDGE[ek] || CLIMB_BY_EDGE[ek].n < Lc.n) CLIMB_BY_EDGE[ek] = Lc;
  });
}
// лестница, по которой бот с этажа z попадает на этаж zTo: конец на своём этаже в пределах r
function ladderFor(x, y, z, zTo, r){
  if(!LADDERS) laddersBuild();
  var best = null, bd = r;
  LADDERS.forEach(function(L){
    if(L.up && !navHasClimbEdge(L.lo,L.hi)) return;
    (L.up ? [[L.lo, L.hi]] : [[L.lo, L.hi], [L.hi, L.lo]]).forEach(function(e){
    if(Math.abs(e[0].z - z) > JUMP_UP || Math.abs(e[1].z - zTo) > JUMP_UP) return;
    var d = DM.hypot(e[0].x - x, e[0].y - y); if(d < bd){ bd = d; best = {near: e[0], far: e[1], sec: L.sec, mid: L.up ? L.mid : null, jump: !!L.up, Y: L.up ? L.Y : null}; } }); });
  return best;
}
function navDropTo(a, b){
  var ok = function(x){ return (zoneGraph[x.id] || []).some(function(e){ return e.to === b.id && !NAV_LAD[x.id+">"+b.id]; }); };
  if(ok(a)) return true;
  var vis = {}, q = [{a:a, d:0}]; vis[a.id] = 1;
  for(var qi = 0; qi < q.length; qi++){
    var cur = q[qi]; if(cur.d >= 3) continue;
    var ed = zoneGraph[cur.a.id] || [];
    for(var ei = 0; ei < ed.length; ei++){
      var e = ed[ei]; if(NAV_LAD[cur.a.id+">"+e.to] || vis[e.to]) continue;
      var m = navArea(e.to); if(!m || Math.abs(m.z - a.z) > 18) continue;
      if(ok(m)) return true;
      vis[m.id] = 1; q.push({a:m, d:cur.d + 1});
    }
  }
  return false;
}
// true — бот в этот тик на лестнице (обычный шаг не делается)
function navLinkEndMatchesHeight(waypointZ, endZ){
  return Math.abs(waypointZ - endZ) < 1;
}
function navSameFloorZ(z1, z2, tol){
  var t = tol == null ? STEP_UP_Z : tol;
  return z1 == null || z2 == null || Math.abs(z1 - z2) <= t;
}
function navHasClimbEdge(from,to){
  return (zoneGraph[from.area]||[]).some(function(edge){ return edge.to===to.area; });
}
function navPathUsesJump(bot,from){
  var previous=bot.path[bot.pathIdx-1];
  return previous && DM.hypot(previous[0]-from.x,previous[1]-from.y)<0.5 ||
    bot._area===from.area && DM.hypot(bot.baseX-from.x,bot.baseY-from.y)<=GAP_NEAR;
}
function botAvoidClimbs(bot){
  var bc=bot && bot._badClimbs; if(!bc) return undefined;
  var avoid=null;
  for(var k in bc){ if(bc[k]>tick){ (avoid || (avoid=new Set())).add(k); } else delete bc[k]; }
  return avoid;
}
function navStartJumpLink(bot,climb,from){
  var status=startPhysicalClimb(bot,climb);
  if(status==="settling") return false;
  if(status==="blocked-body"){
    bot._climbWait = (bot._climbWait || 0) + 1;
    if(bot._climbWait <= 24){ moveSpeed(bot, 0, "climb-wait"); return false; }
  }
  bot._climbWait = 0;
  if(m3() && !climb.physical){
    var ek=from.area+">"+climb.to.area;
    var bc=bot._badClimbs || navSetBadClimbs(bot,{});
    bc[ek]=tick + (status === "blocked-body" ? 4*TICK_HZ : 10*TICK_HZ);
    var goal=bot.path[bot.path.length-1], avoid=botAvoidClimbs(bot);
    var path=goal ? buildWaypointPath(bot.baseX,bot.baseY,bot.z,goal[0],goal[1],goal[2],bot.team,botLane(bot),bot.walking,avoid) : [];
    if((!path || !path.length) && goal && avoid && avoid.size>1)
      path=buildWaypointPath(bot.baseX,bot.baseY,bot.z,goal[0],goal[1],goal[2],bot.team,botLane(bot),bot.walking,new Set([ek]));
    intentProposeMove(bot,path || [],"climb-blocked",0);
    return false;
  }
  navSetClimb(bot,climb);
  return true;
}
function ladderTick(bot){
  var C = bot._climb;
  if(C){
    if(!bot.alive){ navSetClimb(bot, null); return false; }
    if(C.physical){ stepPhysicalClimb(bot,C); return true; }
    if(!C.jump){
      // В старом снимке стрейф мог увести бота с лестницы, оставив подъём активным.
      // Снимаем такой подъём до записи координат конца лестницы.
      var progress = Math.max(0, Math.min(1, (tick-1-C.t0)/C.dur));
      var x = C.from.x + (C.to.x-C.from.x)*progress, y = C.from.y + (C.to.y-C.from.y)*progress;
      var z = C.from.z + (C.to.z-C.from.z)*progress;
      if(Math.max(Math.abs(bot.baseX-x), Math.abs(bot.baseY-y), Math.abs(bot.z-z)) > 1e-6){
        navSetClimb(bot, null);
        moveSetPhysicalMotion(bot, null);
        return false;
      }
    }
    var p = Math.min(1, (tick - C.t0)/C.dur), ph = climbPhase(C);
    // (v533) через стоянку: прыжок на промежуточный ящик, (v550) остановка на нём, прыжок наверх
    var A = ph.seg === 2 ? C.mid : C.from, B = ph.seg === 1 && C.mid ? C.mid : C.to, q = ph.q;
    if(ph.seg === 0){ A = B = C.mid; q = 1; }
    // (v543) подъём из демок — это прыжки: доля полёта текущего прыжка (C.air, 0..1 — для рисования; на остановке 0), приземление на
    // промежуточный ящик и наверху — со звуком (landSound). (v550, владелец 11.11: «два прыжка подряд странно выглядят — сделай всё плавно»)
    // по прыжку — плавный разгон и торможение (smoothstep), а не равномерный «лифт»; белая стрелка «прыжок» у подъёмов не ставится — в воздухе
    // видно ободок и тень (draw)
    if(C.jump){ C.air = ph.seg === 0 ? 0 : q;
      if(C.mid && ph.seg !== 1 && !C.land1){ C.land1 = true; bot.baseX = moveSetX(bot, C.mid.x); bot.baseY = moveSetY(bot, C.mid.y); landSound(bot, false, "up"); } }
    // (v551, владелец 11.11: «встаёт в точку и по крутой дуге — в другую, нет инерции») по горизонтали — с постоянной скоростью (инерция разбега),
    // без разгона с места и торможения (v550 — smoothstep)
    var e = q;
    bot.baseX = moveSetX(bot, A.x + (B.x - A.x)*e); bot.baseY = moveSetY(bot, A.y + (B.y - A.y)*e); navSetZ(bot, A.z + (B.z - A.z)*e);
    // (v548, владелец 10.11: «в воздухе он должен по дуге поворачивать к приземлению; стрейф в воздухе — от клавиши и от того, куда смотришь»)
    // прыжок через щель — дугой с прогибом из демок (G.bow — доля длины, + — влево): квадратичная кривая, середина отходит на bow·L
    if(C.G && C.G.bow){ var Lc = DM.hypot(B.x - A.x, B.y - A.y), th = DM.atan2(B.y - A.y, B.x - A.x), k = 4*C.G.bow*Lc*e*(1 - e);
      bot.baseX = moveSetX(bot, bot.x - DM.sin(th)*k); bot.baseY = moveSetY(bot, bot.y + DM.cos(th)*k); }
    bot.curSpeed = LADDER_SPEED/2.5;
    if(p >= 1){ navSetZ(bot, C.to.z); navSetArea(bot, C.to.area); navSetClimb(bot, null); moveSetPhysicalMotion(bot, null); intentProposeMove(bot, [], "climb-done", 0); if(C.jump) landLook(bot); if(C.jump) landSound(bot, false, C.gap && !(C.G && C.G.walkOk) ? "gap" : "up"); }   // (v549) щель, где про прыгают и с шага, — на шифте тихо
    return true;
  }
  if(bot.z == null || !bot.path || bot.pathIdx >= bot.path.length) return false;
  if(roundState === "ending" && !(bot.post && bot.post.tag === "pickup")) return false;
  var wp = bot.path[bot.pathIdx];
  // (v546) прыжок через щель (NAV_GAPS, paths): следующая точка пути — точка приземления; у точки отталкивания (≤ GAP_NEAR) — прыжок
  // (время полёта — медиана из демок, приземление — со звуком); дальше — сначала к точке отталкивания
  // (v551) путь идёт через подъём из демок (точки вставил buildWaypointPath): следующая точка — его верх — этот подъём, а не ближайший (ladderFor)
  var CU = wp && CLIMB_AT[navGapKey(wp[0], wp[1])];
  if(CU && navHasClimbEdge(CU.lo,CU.hi) && navPathUsesJump(bot,CU.lo) && navLinkEndMatchesHeight(wp[2], CU.hi.z)){
    var dC = DM.hypot(CU.lo.x - bot.baseX, CU.lo.y - bot.baseY);
    if(dC > GAP_NEAR){ var JWc = bot._jnw; if(!JWc || tick - JWc.last > 2) JWc = bot._jnw = {t0: tick, last: tick}; JWc.last = tick;
      if(dC > LADDER_NEAR || tick - JWc.t0 < JUMP_NEAR_WAIT){ bot.path.splice(bot.pathIdx, 0, [CU.lo.x, CU.lo.y, CU.lo.z]); return false; } }
    if(jumpFaceWait(bot, CU.Y ? CU.Y.yaw0*Math.PI/180 : null, CU.mid || CU.hi)) return true;
    var climb = {t0: tick, dur: Math.max(8, Math.round((CU.sec || 0.5)*TICK_HZ)), from: {x: bot.baseX, y: bot.baseY, z: bot.z}, to: CU.hi, mid: CU.mid || null, jump: true, Y: CU.Y || null, a0: bot.facing, fromIdx: bot.pathIdx};
    if(!navStartJumpLink(bot,climb,CU.lo)) return true;
    if(!climb.physical) bot.pathIdx++;
    return ladderTick(bot);
  }
  var G = wp && NAV_GAP_AT[navGapKey(wp[0], wp[1])];
  if(G && navHasClimbEdge(G.a,G.b) && navPathUsesJump(bot,G.a) && navLinkEndMatchesHeight(wp[2], G.b.z)){
    if(DM.hypot(G.a.x - bot.baseX, G.a.y - bot.baseY) > GAP_NEAR){ bot.path.splice(bot.pathIdx, 0, [G.a.x, G.a.y, G.a.z]); return false; }
    if(jumpFaceWait(bot, G.yaw0*Math.PI/180, G.b)) return true;
    var gap = {t0: tick, dur: Math.max(8, Math.round(G.sec*TICK_HZ)), from: {x: bot.baseX, y: bot.baseY, z: bot.z}, to: G.b, mid: null, jump: true, gap: true, G: G, a0: bot.facing, fromIdx: bot.pathIdx};
    if(!navStartJumpLink(bot,gap,G.a)) return true;
    if(!gap.physical) bot.pathIdx++;
    return ladderTick(bot);
  }
  // На отмеченном в пути уступе проверяем прыжок с подхода, пока есть
  // место для разбега. Для прочих точек сохраняем проверку после упора.
  var pm=bot._pmotion, dz=wp && wp[2]-bot.z;
  var distWp = wp ? DM.hypot(wp[0]-bot.baseX, wp[1]-bot.baseY) : Infinity;
  if(pm?.onGround && MOVE.wish>0 && !bot.planting && !bot.defusing &&
     !(bot.nadeTask && bot.nadeTask.runPh === "go") && dz>STEP_UP_Z && dz<=JUMP_UP &&
     distWp<=GAP_NEAR){
    var lower=navOwnArea(bot,bot.baseX,bot.baseY);
    // У точки на границе полигонов navAt может вернуть исходную площадку или щель.
    var link=lower && navWaypointPortal(lower,wp);
    var upper=null;
    if(!link && lower && pm.contact){
      upper=navAt(wp[0],wp[1],wp[2]);
      if(upper) link=(zoneGraph[lower.id]||[]).find(function(e){ return e.to===upper.id; });
    }
    var needStepJump = (link && (navEdgeDz(lower,link)>STEP_UP_Z || (pm.contact && dz>STEP_UP_Z))) ||
                       (!link && pm.contact && distWp <= 18);
    if(needStepJump){
      var toId = link ? link.to : (upper ? upper.id : (navAt(wp[0], wp[1], wp[2])?.id ?? null));
      var toA = toId != null ? navArea(toId) : null, cA = toA && typeof zoneCentroid === "function" ? zoneCentroid(toA) : null;
      var tx = wp[0], ty = wp[1], tz = wp[2];
      if(cA && toId != null){
        var dlx = cA.x - wp[0], dly = cA.y - wp[1], dld = DM.hypot(dlx, dly);
        if(dld > 1){ var push = Math.min(20, dld * 0.5); var ptx = wp[0] + dlx/dld*push, pty = wp[1] + dly/dld*push;
          if(navAt(ptx, pty, wp[2])?.id === toId){ tx = ptx; ty = pty; tz = navFloorZ(toA, ptx, pty); } }
      }
      var geomJ = typeof m3 === "function" ? m3() : null;
      var tzActual = (geomJ && typeof m3FloorNearNav === "function") ? m3FloorNearNav(geomJ, tx, ty, tz) : tz;
      var dzActual = tzActual - bot.z;
      if(dzActual > STEP_UP_Z && dzActual <= JUMP_UP && !(typeof canWalkStepUp === "function" && canWalkStepUp(bot, tx, ty, tzActual))){
        var lift={t0:tick,from:{x:bot.baseX,y:bot.baseY,z:bot.z},
          to:{x:tx,y:ty,z:tzActual,area:toId},jump:true,a0:bot.facing,fromIdx:bot.pathIdx};
        if(!navStartJumpLink(bot,lift,lower ? {area:lower.id} : null)) return true;
        if(!lift.physical) bot.pathIdx++;
        return ladderTick(bot);
      }
    }
  }
  if(!wp || wp[2] == null || Math.abs(wp[2] - bot.z) <= JUMP_UP) return false;
  // (v546, владелец 10.11, Mirage A: бот залез на ящик −106 и спрыгнул) высоты по центрам участков (−106 → −40: 66) больше прыжка, а на краю
  // перепад 57 — это прыжок по связи навмеша, а не лестница: раньше в путь вставлялся подъём из демок в 100 ед. от ящика, бот шёл к нему и падал
  // (путь после натяжки пропускает соседний участок своего уровня — связь ищется и через него, как navLinked2)
  var ca = navArea(bot._area); if(ca && navJumpLinked(ca, wp[2])) return false;
  // (владелец 18.11, м5 р1: «у тиммейта рядом почему путь повёл на лестницу») путь задуман спуском по связи навмеша (спрыгнуть с края, 050) к
  // участку следующей точки — с этого участка или соседнего своего уровня, и это не связь лестницы (NAV_LAD): лестница не подставляется. Было:
  // низ лестницы в 105 ед. от точки приземления — «путь через лестницу», бот разворачивался к ней от самого края
  var aw = navAt(wp[0], wp[1], wp[2]);
  if(ca && aw && Math.abs(aw.z - wp[2]) <= JUMP_UP && navDropTo(ca, aw)) return false;
  var L = ladderFor(bot.baseX, bot.baseY, bot.z, wp[2], LADDER_SEEK); if(!L) return false;
  // путь действительно идёт через лестницу: эта точка (или следующая за точкой у лестницы) — у другого конца лестницы. Высота
  // конечной точки пути бывает «не знаю» (0) — по ней одной на лестницу не лезть (бот лез вверх-вниз)
  var nx = bot.path[bot.pathIdx+1], atNear = DM.hypot(wp[0]-L.near.x, wp[1]-L.near.y) < 4;
  var viaFar = DM.hypot(wp[0]-L.far.x, wp[1]-L.far.y) < LADDER_FAR || (atNear && nx && nx[2] != null && Math.abs(nx[2]-L.far.z) <= JUMP_UP && DM.hypot(nx[0]-L.far.x, nx[1]-L.far.y) < LADDER_FAR);
  if(!viaFar) return false;
  var d = DM.hypot(L.near.x - bot.baseX, L.near.y - bot.baseY);
  // (v551, владелец 11.11: «идёт к треугольнику и прыгает оттуда — а должен дойти до машины и прыгнуть») подъём из демок (прыжок) — из самой точки
  // отталкивания (≤ GAP_NEAR), а не за LADDER_NEAR (40 px) до неё; не подходит ближе (стоит рядом JUMP_NEAR_WAIT) — прыгает, как есть
  if(L.jump && d > GAP_NEAR && d <= LADDER_NEAR){ var JW = bot._jnw; if(!JW || tick - JW.last > 2) JW = bot._jnw = {t0: tick, last: tick}; JW.last = tick;
    if(tick - JW.t0 < JUMP_NEAR_WAIT){ if(!(DM.hypot(wp[0]-L.near.x, wp[1]-L.near.y) < 4)) bot.path.splice(bot.pathIdx, 0, [L.near.x, L.near.y, L.near.z]); return false; } }
  if(d > LADDER_NEAR){
    if(!L.jump && ((typeof segCrossesManualWalls === "function" && segCrossesManualWalls(bot.baseX, bot.baseY, L.near.x, L.near.y)) ||
        (typeof navPlayerWall === "function" && navPlayerWall(bot.baseX, bot.baseY, bot.z, L.near.x, L.near.y, L.near.z)) ||
        (typeof navSegOnLevel === "function" && !navSegOnLevel(bot.baseX, bot.baseY, bot.z, L.near.x, L.near.y, L.near.z)))) return false;
    // до лестницы — по своему этажу: точка низа/верха лестницы вставляется в путь перед подъёмом (один раз)
    if(!(DM.hypot(wp[0]-L.near.x, wp[1]-L.near.y) < 4 && Math.abs(wp[2]-L.near.z) < 4)) bot.path.splice(bot.pathIdx, 0, [L.near.x, L.near.y, L.near.z]);
    if(L.jump && d <= LADDER_NEAR + JUMP_TURN_R){ var tp = L.mid || L.far, dj = DM.atan2(tp.y - bot.baseY, tp.x - bot.baseX), ay = L.Y ? L.Y.yaw0*Math.PI/180 : dj;
      bot._jumpPrep = {a: Math.abs(DM.wrapPi(ay - dj)) > JUMP_FACE ? dj : ay, t: tick}; }   // (v549) на подходе — доворот к прыжку
    return false;
  }
  if(L.jump && jumpFaceWait(bot, L.Y ? L.Y.yaw0*Math.PI/180 : null, L.mid || L.far)) return true;
  var dz = Math.abs(L.far.z - L.near.z);
  // (v546) по лестнице шагом (bot.walking) — медленнее, как шаг (WALK_SPEED_FRAC), и бесшумно (шаги на лестнице — 540)
  var ladder = {t0: tick, dur: Math.max(8, Math.round((L.sec || dz/LADDER_SPEED/(!L.jump && bot.walking ? WALK_SPEED_FRAC : 1))*TICK_HZ)), from: {x: bot.baseX, y: bot.baseY, z: bot.z}, to: L.far, mid: L.mid || null, jump: !!L.jump, Y: L.Y || null, a0: bot.facing, fromIdx: bot.pathIdx};
  if(L.jump){ if(!navStartJumpLink(bot,ladder,L.near)) return true; }
  else navSetClimb(bot,ladder);
  if(bot.path[bot.pathIdx] && (!ladder.jump || !ladder.physical) && DM.hypot(bot.path[bot.pathIdx][0]-L.near.x, bot.path[bot.pathIdx][1]-L.near.y) < 4) bot.pathIdx++;
  return ladderTick(bot);
}
// (v336) пол участка — плоскость по высотам углов из .nav (p.z, ед. игры): у лестницы и пандуса участки наклонные, высота
// центров у соседей разная (до 60 ед.), а на общем ребре одна. Раньше по центрам каждая ступень Mirage считалась прыжком
// (звук приземления, враги слышат), а у края наклонного участка уступ мерился неверно. Нет высот углов — пол плоский на a.z
function navPlane(a){
  if(a._pl) return a._pl;
  var P = a.points, n = P.length, sx=0, sy=0, sz=0, ok = true;
  for(var i=0;i<n;i++){ if(P[i].z == null){ ok = false; break; } sx += P[i].x; sy += P[i].y; sz += P[i].z; }
  if(!ok || n < 3) return (a._pl = {a:0, b:0, c:a.z, flat:true});
  var mx = sx/n, my = sy/n, mz = sz/n, xx=0, xy=0, yy=0, xz=0, yz=0;
  for(var k=0;k<n;k++){ var dx = P[k].x-mx, dy = P[k].y-my, dz = P[k].z-mz; xx += dx*dx; xy += dx*dy; yy += dy*dy; xz += dx*dz; yz += dy*dz; }
  var det = xx*yy - xy*xy; if(Math.abs(det) < 1e-6) return (a._pl = {a:0, b:0, c:mz});
  var A = (xz*yy - yz*xy)/det, B = (yz*xx - xz*xy)/det;
  return (a._pl = {a:A, b:B, c:mz - A*mx - B*my});
}
function navFloorZ(a, x, y){ var P = navPlane(a); return P.a*x + P.b*y + P.c; }
// разница высоты пола между участками в точке (x, y): > 18 — уступ (прыжок), ступени и пандус — около 0
function navStepDz(a1, a2, x, y){ return navFloorZ(a2, x, y) - navFloorZ(a1, x, y); }
// (v336) участок навмеша под точкой или в tol ед. карты от неё (любой этаж; заблокированные внутри стен — нет)
var NAV_NEAR_DIRS = [[1,0],[-1,0],[0,1],[0,-1],[0.7,0.7],[-0.7,0.7],[0.7,-0.7],[-0.7,-0.7]];
function navFloorNear(x, y, tol, pred){
  var hasFast = typeof navGridAt === "function";
  if(!hasFast && !NAV_GRID) navGridBuild();
  for(var r=0; r<=tol; r += Math.max(1, tol/3)){
    var kn = r ? NAV_NEAR_DIRS.length : 1;
    for(var k=0;k<kn;k++){ var px = r ? x+NAV_NEAR_DIRS[k][0]*r : x, py = r ? y+NAV_NEAR_DIRS[k][1]*r : y;
      var L = hasFast ? navGridAt(px, py) : NAV_GRID[Math.floor(px/NAV_GRID_C)+","+Math.floor(py/NAV_GRID_C)]; if(!L) continue;
      for(var i=0;i<L.length;i++){ var a = NAVAREAS[L[i]]; if(NAV_BLOCKED[a.id] || (pred && !pred(a)) || !pointInPoly(px, py, a.points)) continue; return a; } }
    if(!tol) break;
  }
  return null;
}
// (v336) шаг с пола навмеша туда, где пола нет. Навмеш — где может стоять игрок (его считает сама игра), а стены радара
// местами с дырами: через них боты заходили в ящики и щели у стен, «застревали в стене», а через 0,5 с navSnap выкидывал
// их на ближайший пол. Теперь с пола уходить нельзя — кроме щели к связанному участку (прыжок на уступ, спрыгнуть:
// между такими участками в .nav Mirage зазор ~20 ед. игры = 8 ед. карты). NAV_STEP_TOL / NAV_GAP_TOL — проектные числа
var NAV_STEP_TOL = 3, NAV_GAP_TOL = 10;
// (v341, отметка владельца: sh1ro и magixx «снова застряли там же») пол «рядом» — только своего уровня (± JUMP_UP от своего
// участка): верх перил (−140) над спуском (−254) засчитывался как пол, и бот сползал с края в щель
function navNearLevel(x, y, tol, lvl){ return navFloorNear(x, y, tol, lvl == null ? null : function(a){ return Math.abs(a.z - lvl) <= JUMP_UP; }); }
// (v381, М67, отметка владельца: Mirage, раунд 9, тик 55140 — donk у B Stairs «не может запрыгнуть, во что-то упирается») срезать путь
// к дальней точке можно, только если по прямой под ногами всё время пол своего уровня (± 40 ед., как lvlOk пути): раньше бот, запрыгнув
// на ступень (106), сразу шёл к точке на верхнем полу (171) по прямой через щель — падал на нижний (lurker), и так по кругу 5 с
function navSegOnLevel(x0, y0, z0, x1, y1, z1){
  if(z0 == null) return true;
  var L = DM.hypot(x1-x0, y1-y0), n = Math.ceil(L/10);
  for(var i = 1; i <= n; i++){ var t = i/n, zi = z1 == null ? z0 : z0 + (z1-z0)*t;
    if(!navFloorNear(x0 + (x1-x0)*t, y0 + (y1-y0)*t, NAV_STEP_TOL, function(a){ return Math.abs(a.z - zi) <= 40; })) return false; }
  return true;
}
// ближайший по высоте участок в tol от точки (для щели между участками: высота и участок не «замерзают»)
function navNearestZ(x, y, tol, z){
  var hasFast = typeof navGridAt === "function";
  if(!hasFast && !NAV_GRID) navGridBuild();
  var best = null, bd = Infinity;
  for(var r=0; r<=tol; r += Math.max(1, tol/3)){
    var kn = r ? NAV_NEAR_DIRS.length : 1;
    for(var k=0;k<kn;k++){ var px = r ? x+NAV_NEAR_DIRS[k][0]*r : x, py = r ? y+NAV_NEAR_DIRS[k][1]*r : y, L = hasFast ? navGridAt(px, py) : NAV_GRID[Math.floor(px/NAV_GRID_C)+","+Math.floor(py/NAV_GRID_C)]; if(!L) continue;
      for(var i=0;i<L.length;i++){ var a = NAVAREAS[L[i]]; if(NAV_BLOCKED[a.id] || !pointInPoly(px, py, a.points)) continue; var d = z == null ? 0 : Math.abs(a.z - z); if(d < bd){ bd = d; best = a; } } }
    if(best || !tol) break;
  }
  return best;
}
// (Б1, Х1) «бот на полу» — одно место для шага (offNavStep) и для проверки «вне навмеша» (stepTick → navSnap): пол своего уровня в
// NAV_STEP_TOL или щель к связанному участку в NAV_GAP_TOL. Раньше шаг пускал в щель, а проверка считала пол по NAV_STEP_TOL и на
// своей высоте bot.z: бот, идущий по шву между участками, через 0,5 с «вне навмеша — перенесён» со сбросом пути
function navOnFloor(x, y, b, cur, strict){
  var lvl0 = navArea(b._area) ? navArea(b._area).z : b.z;
  if(navNearLevel(x, y, NAV_STEP_TOL, lvl0)) return true;
  cur = cur || navArea(b._area); if(!cur) return false;
  // (v403, отметка владельца 22.10, A Default: «прошёл сквозь укрытия») щель к участку, связанному только обратной связью (с него
  // можно спрыгнуть сюда), — не шаг туда, если он выше ступеньки: с пола в ящик высотой 70 бот «входил» по связи «спрыгнуть с ящика»
  // (00_PLAN п.3а, 05.11, прогон 172: Mirage м11 — 6 переносов подряд у Vent, 844,805) для ШАГА (strict, offNavStep) щель — это шов МЕЖДУ
  // участками: точка в NAV_GAP_TOL и от своего, и от связанного. Иначе, идя с соседнего участка, бот заходил на 7 ед. за наружный край Vent
  // (там стена), участок становился Vent — и та же точка уже «вне пола» → перенос. Проверка «вне пола» (stepTick) — мягкая, как была:
  // всё, что пустил шаг, она принимает (строгое для неё — прогон 173: переносов 55 → 138 — бот в законной щели, пока участок не сменился)
  if(strict && !navFloorNear(x, y, NAV_GAP_TOL, function(a){ return a === cur; })) return false;
  return !!navFloorNear(x, y, NAV_GAP_TOL, function(a){ return a !== cur && (navLinked(cur, a) || (navLinked(a, cur) && a.z <= cur.z + 18)); });
}
// (v403) высота бота — одно место: после любого движения за тик (шаг пути, бой — fightCycleTick, у угла, пик; stepTick зовёт в конце
// цикла бота и после шага пути). Раньше — только после шага пути: в бою бот сходил с ящика и шёл на высоте ящика (отметка владельца
// 22.10, Mirage A Default — «прошёл сквозь два укрытия»), а потом «залезал» на стопку ящиков в +62.
// Пол под точкой — участок навмеша своей высоты (navAt); в щели между участками (navAt нет) — сначала пол на своей высоте или ниже
// (navNearestFall: шагнул с края — падает), выше — только если ниже ничего нет (раньше — ближайший по высоте: стопка +62 «ближе»,
// чем пол −67). Дальше — как было (v323–v353): чужой этаж без связи навмеша — остаётся на своём, прыжок / приземление — звук.
function navNearestFall(x, y, tol, z){
  var hasFast = typeof navGridAt === "function";
  if(!hasFast && !NAV_GRID) navGridBuild();
  var best = null, bs = -Infinity;
  for(var r=0; r<=tol; r += Math.max(1, tol/3)){
    var kn = r ? NAV_NEAR_DIRS.length : 1;
    for(var k=0;k<kn;k++){ var px = r ? x+NAV_NEAR_DIRS[k][0]*r : x, py = r ? y+NAV_NEAR_DIRS[k][1]*r : y, L = hasFast ? navGridAt(px, py) : NAV_GRID[Math.floor(px/NAV_GRID_C)+","+Math.floor(py/NAV_GRID_C)]; if(!L) continue;
      for(var i=0;i<L.length;i++){ var a = NAVAREAS[L[i]]; if(NAV_BLOCKED[a.id] || !pointInPoly(px, py, a.points)) continue;
        // счёт: пол на своей высоте или ниже (до ступеньки 18 выше) — чем выше, тем лучше; выше ступеньки — хуже любого нижнего
        var s = z == null ? 0 : (a.z <= z + 18 ? a.z : -1e6 - (a.z - z)); if(s > bs){ bs = s; best = a; } } }
    if(best || !tol) break;
  }
  return best;
}
// (владелец 18.11: «сделай нормальное падение — инерция и т. п.») сошёл с края вниз (ниже ступеньки) — падает с ускорением CS2 (sv_gravity 800
// ед./с²), ход по пути продолжается (инерция), приземление — когда высота дошла до пола под ногами: тогда звук приземления, пересчёт пути.
// Было: высота менялась за тик (128 ед. — мгновенно), звук — в момент схода
var FALL_G = 800;
function navFollowFloor(bot){
  var FA = bot._fall;
  if(FA){ var tf = (tick - FA.t0)/TICK_HZ, zf = FA.z0 - 0.5*FALL_G*tf*tf, g = navAt(bot.baseX, bot.baseY, FA.zt) || navArea(FA.area), gz = g ? navFloorZ(g, bot.baseX, bot.baseY) : FA.zt;
    bot._flx = bot.baseX; bot._fly = bot.baseY;
    if(zf > gz){ navSetZ(bot, zf); return; }
    navSetFall(bot, null); navSetZ(bot, gz); if(g) navSetArea(bot, g.id);
    if(FA.z0 - gz > LAND_SOUND_DROP){ jumpSetJump(bot, {t:tick, up:false}); if(roundState === "live") landSound(bot); }
    if(FA.z0 - gz > JUMP_UP && bot.path && bot.pathIdx < bot.path.length) intentProposeMove(bot, [], "fall-repath", 0);
    return; }
  if(bot._flx === bot.baseX && bot._fly === bot.baseY) return;
  bot._flx = bot.baseX; bot._fly = bot.baseY;
  var naz = navAt(bot.baseX, bot.baseY, bot.z) || navNearestFall(bot.baseX, bot.baseY, NAV_STEP_TOL, bot.z);
  // (v323, М38) в щели своего этажа под точкой бывает только чужой этаж (под Palace — пол Palace): это не подъём —
  // этаж меняется только по связи навмеша (лестница, ступени, спуск), иначе бот остаётся на своём
  var a0z = navArea(bot._area);
  // (v333) пол своего этажа под ногами есть — остаётся на нём (щель в верхнем полу больше не «роняет» вниз — donk под
  // Palace); своего пола нет — падает на нижний (zont1x с B Apps — раньше «висел» на высоте Apps над сайтом, без звука)
  // (v353, отметка владельца: NiKo «застревает под Palace, выкидывает на Palace, трясётся») лестница: путь ведёт на другой конец
  // лестницы (участки связаны лестницей в .nav) — этаж меняется, даже если свой пол под ногами тоже есть (у лестницы оба)
  // (v359) этаж по лестнице меняет только подъём (ladderTick); здесь лестница — как любой пол другого этажа
  if(naz && a0z && naz !== a0z && Math.abs(naz.z - a0z.z) > JUMP_UP){
    var own = navAtLevel(bot.baseX, bot.baseY, a0z.z);
    if(own) naz = own;
    // (v403) своего пола под ногами нет: вверх на чужой этаж — только по связи навмеша; вниз — падает всегда (раньше без связи и
    // без пути вниз оставался «висеть» на высоте ящика / уступа над полом)
    // (v430, М167, владелец: «застревают у #780, прыгают постоянно» — м1 Mirage р5 donk, р12 magixx) связь только из подъёма демок
    // (NAV_CLIMB_UP; Underpath → Under Window, 75 ед.) — не шагом: лезут по ней как по лестнице (ladderTick, конец подъёма ставит участок
    // сам). Раньше бот, идя вдоль края, «залезал» на 75 ед. в любом месте края и падал обратно
    // (v560, В84, разбор владельца 11.11: «без прыжка оказался на балконе, как будто выкинуло» — с верха подъёма у Van (−128) на балкон B Plat
    // (−42, на 86 выше) по связи .nav в два шага) вверх выше прыжка шагом — никогда: только подъём / прыжок (ladderTick); связи выше прыжка
    // и из графа путей вырезаны (navCutTall, paths) — туда путь и так не ведёт
    else if(naz.z > a0z.z) naz = null;   // без связи навмеша / подъём — остаётся на своём этаже
  }
  if(naz){ var dzz = naz.z - (bot.z == null ? naz.z : bot.z);
    // (v336, владелец: «прыгают на рандом, где не нужно, и палятся») прыжок и приземление — по полу у края (navStepDz),
    // а не по центрам участков: ступени и пандусы Mirage (Stairs, Palace, рампы) больше не «прыжок» со звуком
    var djz = (a0z && naz !== a0z) ? navStepDz(a0z, naz, bot.baseX, bot.baseY) : (naz === a0z ? 0 : dzz);
    if(bot.z != null && djz < -18 && dzz < -18){ navSetFall(bot, {z0: bot.z, t0: tick, area: naz.id, zt: naz.z}); navSetArea(bot, naz.id); return; }   // падение (выше)
    if(djz > 18) jumpSetJump(bot, {t:tick, up:true}); else if(djz < -LAND_SOUND_DROP) jumpSetJump(bot, {t:tick, up:false});
    // (v322, М29) прыжок / приземление слышно и при тихом шаге, далеко (csdb.gg: «громкий звук приземления, слышно
    // издалека», без числа) — радиус как у бега: проектное число
    // (v335, владелец: «звук прыжка в одном месте, а он в другом; приземление должно его перебивать») звучит только
    // приземление — там, где игрок приземлился: спрыгнул вниз — сразу; запрыгнул вверх — через LAND_DELAY с (полёт)
    if(roundState === "live" && djz < -LAND_SOUND_DROP) landSound(bot);
    else if(roundState === "live" && djz > 18) navSetLandAt(bot, tick + Math.round(LAND_DELAY*TICK_HZ));
    // (v333) сменил этаж (спуск, лестница) — путь, построенный с прежнего этажа, пересчитывается с нового
    if(Math.abs(dzz) > JUMP_UP && bot.path && bot.pathIdx < bot.path.length) intentProposeMove(bot, [], "floor-change", 0);
    // (Г1, 04.11, разбор отметок п.15) высота бота — пол участка под ногами (плоскость по высотам углов, navFloorZ), а не одна высота на
    // весь участок: на ровном Top Mid стык участков −205 / −179 давал скачок +26 за тик (сторож: 53–74 таких скачка на раунд)
    navSetZ(bot, navFloorZ(naz, bot.baseX, bot.baseY)); navSetArea(bot, naz.id); }
}
// (v403) как далеко от пола своего уровня (± JUMP_UP) точка: 0 — на полу, дальше NAV_OFF_R — NAV_OFF_R+1 (шаг 2 ед. карты)
var NAV_OFF_R = 24;   // проектное число: дальше бот вне пола не бывает (перенос navSnap — через 0,5 с)
function navFloorDist(x, y, lvl){ for(var r = 0; r <= NAV_OFF_R; r += 2) if(navNearLevel(x, y, r, lvl)) return r; return NAV_OFF_R + 1; }
// шаг идёт к следующей точке пути (угол меньше ~25°) — задуманный путём переход (спуск, щель к связанному участку)
function navStepAlongPath(x1, y1, x2, y2, b){
  var wp = b.path && b.path[b.pathIdx]; if(!wp) return false;
  var dx = wp[0]-x1, dy = wp[1]-y1, sx = x2-x1, sy = y2-y1, L = DM.hypot(dx, dy)*DM.hypot(sx, sy);
  return L > 0 && (dx*sx + dy*sy)/L > 0.9;
}
function offNavStep(x1, y1, x2, y2, b){
  var lvl0 = navArea(b._area) ? navArea(b._area).z : b.z;
  if(navNearLevel(x2, y2, NAV_STEP_TOL, lvl0)) return false;
  // уже вне пола — пусть возвращается; (v403, отметка владельца 22.10, A Default: бот, ступивший в щель у ящика, дальше уходил внутрь
  // ящика — любой шаг вне пола пропускался) — но не дальше от пола своего уровня, чем был
  // (v405) шаг по пути к следующей точке (спрыгнуть с края стенки на рампу — отметка владельца 22.10, T Ramp: T вставали на краю) — можно
  var a1 = navNearLevel(x1, y1, NAV_STEP_TOL, lvl0); if(!a1) return !navStepAlongPath(x1, y1, x2, y2, b) && navFloorDist(x2, y2, lvl0) > navFloorDist(x1, y1, lvl0);
  var cur = navArea(b._area) || a1;
  if(navOnFloor(x2, y2, b, cur, true)) return false;
  // (v341, отметка владельца: sh1ro и magixx «снова застряли там же» — спуск со спавна T, −166 → −258) щель спрыгивания бывает
  // шире NAV_GAP_TOL: шаг по пути прямо к следующей точке, под которой пол связанного участка, — это задуманный переход
  var wp = b.path && b.path[b.pathIdx];
  if(wp){ var dx = wp[0]-x1, dy = wp[1]-y1, sx = x2-x1, sy = y2-y1, L = DM.hypot(dx, dy)*DM.hypot(sx, sy);
    if(L > 0 && (dx*sx + dy*sy)/L > 0.9){ var aw = navFloorNear(wp[0], wp[1], NAV_STEP_TOL, function(a){ return a !== cur && navLinked2(cur, a); });
      if(aw) return false; } }
  return true;
}
// (18.11, «чинить механику целиком») пол под ботом — одно место: участок в (x, y) на его уровне (± прыжок); в щели у края, где под точкой только
// пол другого этажа, — участок, где он стоял (b._area). Было: navAt по высоте брал и чужой этаж (T4 на краю Balcony «стоял» на земле)
function navOwnArea(b, x, y){ var a = navAt(x, y, b.z); return (!a || (b.z != null && Math.abs(a.z - b.z) > JUMP_UP)) ? (navArea(b._area) || a) : a; }
function heightBlocked(x1, y1, x2, y2, b){
  if(!b || b.z == null) return false;
  // (v323, М38) стоит в щели между участками навмеша — берётся участок, где был (bot._area); раньше щель пропускала проверку,
  // и бот «залезал» на этаж выше без лестницы (102 раза за 6 раундов Mirage, отметка владельца: из-под Palace на Palace)
  // (отметка владельца 18.11, м5 р1 т2567, T4 на краю Balcony) участок под ногами — только своего уровня: стоя в щели у края, navAt давал
  // землю внизу (−164 при ногах на −36), и каждый шаг обратно на балкон считался прыжком на 128 вверх — бот 1,5 с дёргался на краю
  var a1 = navOwnArea(b, x1, y1); if(!a1) return false;
  // (v333, владелец: «через Ladder Room спускаются в Underpass», «застрял в Palace», стрельба сквозь стену нижнего этажа) у
  // этажа под другим этажом своих стен на радаре нет (стены — по всем этажам сразу): шаг туда, где своего пола нет, а ниже
  // есть чужой, — со стены вниз; можно только по связи навмеша (спуск, лестница), иначе это стена своего этажа
  if(!navAtLevel(x2, y2, a1.z)){ var lo = navAt(x2, y2, a1.z - 400);
    // спуск, который задуман путём (следующая точка пути ниже — путь строится по связям навмеша), — можно (Catwalk → Mid)
    var wpz2 = b.path && b.path[b.pathIdx] ? b.path[b.pathIdx][2] : null, planned = wpz2 != null && wpz2 < a1.z - JUMP_UP;
    if(lo && lo.z < a1.z - JUMP_UP && !planned && !navLinked2(a1, lo)) return true; }
  // (v336) высота уступа — по полу у края (navStepDz), а не по центрам участков: у наклонного участка центр ниже края
  var a2 = navAt(x2, y2, b.z); if(!a2 || a2 === a1) return false;
  var up = navStepDz(a1, a2, x2, y2); if(up <= 18) return false;   // 18 — ступенька, шагом
  // (v469, п.15 владельца 29.10, снимок м1 р6 т34970: m0NESY 3 с не мог сдвинуться у края пола под балконом) под точкой шага своего пола
  // нет, а navAt отдаёт верхний пол над головой (+128) — это не уступ впереди, а потолок: проход под ним; есть ли там свой пол — решает
  // offNavStep (шаг с пола в стену / ящик). Раньше каждый шаг к пути считался прыжком на +128 и запрещался. 72 — рост стоя (CS2)
  if(up > 72 && a2.z - b.z > 72 && pointInPoly(x2, y2, a2.points)) return false;
  if(navLinked(a1, a2)) return false;
  return up > JUMP_UP || navLinked(a2, a1);
}
var HGT_TOP = null;
// (v468, п.2/12/23 владельца 29.10: серый на лестнице, в Dark наполовину под полом, в B Apps) «под другим полом» — не весь участок
// навмеша, а только место, над которым правда лежит другой пол: перекрытие пары участков (heights.over: poly — где верхний пол над
// нижним) и игрок ниже верхнего пола (на лестнице он уже выше — не серый). Раньше серым был весь нижний участок, даже его часть под небом.
// hgtUnder → номера перекрытий над игроком (рядом с ним, HGT_NEAR) — рисование кладёт серое только на их часть кружка.
var HGT_NEAR = 60;   // проектное число; ед. радара: перекрытие ближе — может задеть кружок игрока (7 пикселей экрана — до ~20 ед. при мелком масштабе)
// (v535, владелец 10.11: «визуализируй игроков под другими этажами — Under, Dark; на лестнице эффект должен меняться плавно; не „ниже
// основного пола“») одно место: что над игроком и под ним — по 3D-геометрии карты (m3Floors — все поверхности, на которых можно стоять, в
// этой точке). Под этажом — над головой (выше FLOOR_HEAD) есть пол; над этажом — под ногами (ниже FLOOR_HEAD) есть другой пол. Доля —
// по 9 точкам кружка игрока (центр + 8 по краю тела): наполовину под полом — наполовину. Считается каждый тик (на лестнице высота меняется
// плавно — и доля тоже); рисование сглаживает (floorViewTick). Раньше — участок навмеша «внизу» пары перекрытий раз в 16 тиков, а на карте
// без перекрытий (Ancient) — «зона ниже −40» (просто ниже основного пола)
var FLOOR_HEAD = 72;   // ед. игры — рост стоя (CS2)
function floorCover(x, y, z){
  var M = typeof m3 === "function" ? m3() : null; if(!M || z == null) return {under: 0, over: 0};
  var fcMap = M._fcCache || (M._fcCache = new Map());
  var fck = Math.round(x * 0.25) + "," + Math.round(y * 0.25) + "," + Math.round(z * 0.25);
  var hit = fcMap.get(fck);
  if(hit) return hit;
  var R = BODY_HALF, nu = 0, no = 0;
  for(var i = 0; i < 9; i++){ var a = i*Math.PI/4, px = i ? x + DM.cos(a)*R : x, py = i ? y + DM.sin(a)*R : y, F = m3Floors(M, px, py), u = 0, hasCur = 0, hasLow = 0;
    for(var q = 0; q < F.length; q++){ if(F[q] > z + FLOOR_HEAD) u = 1; else { if(Math.abs(F[q] - z) <= FLOOR_TIER_Z) hasCur = 1; if(F[q] < z - FLOOR_HEAD) hasLow = 1; } }
    nu += u; if(hasCur && hasLow) no++; }
  var res = {under: nu/9, over: no/9};
  if(fcMap.size >= 2048){
    var nFc = 0;
    for(var dkFc of fcMap.keys()){ fcMap.delete(dkFc); if(++nFc >= 512) break; }
  }
  fcMap.set(fck, res);
  return res;
}
// плавная смена на экране: доля «под этажом / над этажом» тянется к посчитанной за ~0,25 с (проектное число), без скачков
// (Р3.2, 27.11) сброс сглаживания этажа (новое место бота) — у хозяина полей _underV / _overV
function floorViewReset(b){ b._underV = null; b._overV = null; }
function floorViewTick(b){
  var c = floorCover(b.x, b.y, b.z), k = 0.25;
  // (отметка владельца 18.11, м5 р1, лестница с Balcony: «стал серым, как будто под этажом») лестница в данных — в 4–5 ед. внутри контура пола
  // над ней, в игре она висит на краю, снаружи: на лестнице «под полом» не считается
  if(b._climb && !b._climb.jump) c.under = 0;
  b._underV = b._underV == null ? c.under : b._underV + (c.under - b._underV)*k;
  b._overV = b._overV == null ? c.over : b._overV + (c.over - b._overV)*k;
}
// (v373, сторож: «застой» — 20 раз за раунд на Ancient; бот с путём упирается в уступ, и новый путь — тот же) путь строится по
// связям навмеша, а шаг проверяет высоту уступа (heightBlocked) — если они расходятся, бот стоит до конца раунда. Самоисправление:
// связь, по которой шаг не пускает (уступ выше прыжка без связи «вверх»), убирается из графа для всех, путь — заново (кэш путей
// сбрасывается). Одна связь — один раз за матч, в консоль
var NAV_UNLINKED = [];
function navUnlinkBlocked(bot, pw){
  if(bot.z == null || !pw) return;
  var a1 = navOwnArea(bot, bot.baseX, bot.baseY); if(!a1) return;
  var d = DM.hypot(pw[0]-bot.baseX, pw[1]-bot.baseY); if(d < 1) return;
  var ux = (pw[0]-bot.baseX)/d, uy = (pw[1]-bot.baseY)/d;
  var px = bot.baseX + ux*6, py = bot.baseY + uy*6, blocked = heightBlocked(bot.baseX, bot.baseY, px, py, bot);
  if(!blocked && d > 12){ px = bot.baseX + ux*Math.min(d, 14); py = bot.baseY + uy*Math.min(d, 14); blocked = heightBlocked(bot.baseX, bot.baseY, px, py, bot); }
  if(!blocked) return;
  var E = zoneGraph[a1.id] || [], best = -1, bd = Infinity;
  E.forEach(function(e, i){ var to = navArea(e.to); if(!to) return;
    var ez = e.z != null ? e.z : to.z;
    if(pw[2] != null && ez != null && !navSameFloorZ(ez, pw[2], JUMP_UP) && !navSameFloorZ(ez, bot.z, JUMP_UP)) return;
    var dz = pw[2] != null && ez != null ? Math.abs(ez - pw[2])*0.25 : 0;
    var inP = pointInPoly(px, py, to.points) && (pw[2] == null || ez == null || navSameFloorZ(ez, pw[2], JUMP_UP));
    var dd = (inP ? 0 : DM.hypot(e.mid.x-px, e.mid.y-py)) + dz;
    if(dd < bd){ bd = dd; best = i; } });
  if(best < 0 || bd > 48) return;
  var e = E[best]; E.splice(best, 1); NAV_UNLINKED.push([a1.id, e.to, best, e]);   // (Т-1) место и ребро — чтобы снимок мог вернуть связь при перемотке (src/marks.js mkGraphTo); игра их не читает
  if(typeof navGraphBump === "function") navGraphBump();
  pathCacheReset();
  logEvent("навмеш: связь "+a1.id+" → "+e.to+" непроходима (уступ) — убрана, путь заново (самоисправление)");
}
// (00_PLAN, владелец 05.11: «упор в стену» на Mid Boxes — 52 за 8 матчей) стена в шаге — с высотой: crossesWall — по клеткам сверху (клетка без пола
// на любой высоте — стена во всю высоту), и боковая грань ящика под ногами стоящего на ящике была «стеной» — он не мог сойти. Плоская проверка
// сказала «стена» — 3D-луч геометрии игры (маска «nade» — твёрдое) на высоте бота: чуть выше ступеньки (STEP_UP_Z) и на уровне тела
// (STEP_BODY_Z); стена — если упирается. Высоты нет (Ancient без 3D, бот без z) — как было
var STEP_UP_Z = NAV_STEP_Z + 1, STEP_BODY_Z = 50;   // ед. игры: ступенька NAV_STEP_Z (18) + 1; тело — середина роста стоя (72) — проектное
function stepWall(x1, y1, x2, y2, b){
  if(!crossesWall(x1, y1, x2, y2)) return false;
  var M = MAP3D && m3(); if(!M || !b || b.z == null) return true;
  // (прогон 181, Ancient 16 матчей: переносов 45 → 67) снимать «стену» — только когда сходит вниз: пол там, куда шагает, ниже ног больше чем на
  // ступеньку в пределах щели NAV_GAP_TOL (бот у края ящика / уступа); остальные шаги — по-старому (низкая преграда, за которой у навмеша нет пола, — стена)
  if(!navFloorNear(x2, y2, Math.max(NAV_GAP_TOL, 24), function(a){ return a.z < b.z - 18; })) return true;   // внизу рядом (щель) пола нет — не сход
  return !m3Line(M, x1, y1, b.z + STEP_UP_Z, x2, y2, b.z + STEP_UP_Z, "nade") || !m3Line(M, x1, y1, b.z + STEP_BODY_Z, x2, y2, b.z + STEP_BODY_Z, "nade");
}
function stepBlocked(x1,y1,x2,y2,b, explain){
  if(stepWall(x1, y1, x2, y2, b)) return explain ? "wall" : true;
  if(heightBlocked(x1, y1, x2, y2, b)) return explain ? "ledge" : true;
  if(b && b.baseX != null && offNavStep(x1, y1, x2, y2, b)) return explain ? "off-nav" : true;   // (v336) с пола навмеша — в стену/ящик нельзя
  var fz = b && b.z != null ? b.z : null;
  if(!inFire(x1,y1,fz) && inFire(x2,y2,fz) && !fireCommit(b)) return explain ? "fire" : true;
  return false;
}
// точка поста в огне → ждём у края огня (с той же стороны), а не лезем внутрь
function fireSafe(p, b){
  if(b && fireCommit(b)) return p; // идёт по делу — через огонь
  var f = inFire(p.x, p.y, p.z); if(!f) return p;
  var a = DM.atan2(p.y-f.y, p.x-f.x); if(!isFinite(a)) a = 0;
  var r = (f.flames && f.flames.length ? f.flames.reduce(function(m, fl){ return Math.max(m, (fl.d||0) + fl.r); }, fireRangePx(f.type)) : fireRangePx(f.type)) + 26;
  var q = {x:f.x + DM.cos(a)*r, y:f.y + DM.sin(a)*r};
  if(insideSolidWall(q.x, q.y) || segCrossesManualWalls(f.x, f.y, q.x, q.y)){ q = {x:f.x - DM.cos(a)*r, y:f.y - DM.sin(a)*r}; }
  return q;
}
// (v323, М36) где жжёт — ровно нарисованный огонь: разгорается с реальной скоростью (molotov vs inc), не проходит сквозь стены; игрок
// горит, если касается краем (полуширина игрока 16 ед. игры = 6,4 ед. карты)
var FIRE_BODY = 6.4;
// (v555, отметка владельца м300 р5: «горит молотов на Cross — а он может обойти по Stairs») огонь горит на полу, где упал молотов (f.z): кто
// выше или ниже его больше чем на FIRE_DZ, того он не касается. Было — круг на радаре без высоты: молотов на Cross (−164) «жёг» лестницу Stairs
// над ним (−36), обход был закрыт, бот ждал у края, пока прогорит
var FIRE_DZ = 64;   // проектное число: ед. игры — высота прыжка (JUMP_UP), выше огонь не достаёт
function fireRadiusNow(f){
  var d = fireDef(f && f.type), maxR = fireRangePx(f && f.type), st = d.spreadTicks || 14;
  return maxR * Math.min(1, 0.35 + 0.65 * (tick - (f ? f.born : tick)) / Math.max(1, st));
}
function fireTouches(f, x, y, z){
  if(z != null && f.z != null && Math.abs(z - f.z) > FIRE_DZ) return false;
  if(f.flames && f.flames.length){
    var age = tick - f.born;
    for(var i = 0; i < f.flames.length; i++){
      var fl = f.flames[i];
      if(age < (fl.delay || 0)) continue;
      if(z != null && fl.z != null && Math.abs(z - fl.z) > FIRE_DZ) continue;
      if(DM.hypot(x - fl.x, y - fl.y) < fl.r + FIRE_BODY) return true;
    }
    return false;
  }
  return areaHas(f, fireRadiusNow(f) + FIRE_BODY, x, y);
}
// (v450г) отрезок проходит через огонь (шаг 8 ед.)
function fireOnSeg(x1, y1, x2, y2, z){ var n = Math.max(1, Math.ceil(DM.hypot(x2-x1, y2-y1)/8));
  for(var i = 1; i <= n; i++) if(inFire(x1 + (x2-x1)*i/n, y1 + (y2-y1)*i/n, z)) return true; return false; }
function inFire(x, y, z){
  for(var i=0;i<fires.length;i++){ if(fireTouches(fires[i], x, y, z)) return fires[i]; }
  return null;
}
// (17.11, перестройка — модули) запись извне — только через хозяина (импорт модуля только для чтения): лестницы сбрасывает пересборка навмеша (paths)
function laddersReset(){ LADDERS = null; LADDERS_PHYS = false; }

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function navSetArea(bot, value){ return bot._area = value; }
function navSetBadClimbs(bot, value){ return bot._badClimbs = value; }
function navSetClimb(bot, value){ return bot._climb = value; }
function navSetFall(bot, value){ return bot._fall = value; }
function navSetLandAt(bot, value){ return bot._landAt = value; }
function navSetZ(bot, value){ if(value != null && (typeof value !== "number" || !isFinite(value))) return bot.z; return bot.z = value; }
function levelsRoundReset(b){ navSetBadClimbs(b, null); b._jumpPrep = null; b._climbWait = 0; }
