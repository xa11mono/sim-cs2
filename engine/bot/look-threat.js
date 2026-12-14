// [хозяева: beliefZoneKnown, bzPortalReset] ---- оценка угроз для взгляда: что команда знает о зоне, LOOK — числа дележа углов ----
// Опасность зоны = сколько врагов, по знанию команды, сейчас в ней: сумма по живым врагам их карты belief (belief: гипотезы знания —
// стоит, где видели; ушёл по маршруту; мог дойти до типичных мест; проверенные места — ноль). Кандидаты — только зоны, которые видно
// с моей точки (через соседей — входы, 270)
// (Г2, 04.11, разбор отметок «угроза»: веса 0,3 «ни разу не видели» и пол 0,5 «старая инфа не забывается» — без источника, второй раз
// занижали врага поверх гипотез: на старте раунда 5 живых CT весили 1,5; старая инфа держалась 0,5 навсегда) враг весит, сколько
// говорят его гипотезы: устаревание — уже в них (вес «стоит, где видели» тает, переходя в «ушёл» — 210, KNOW.heldStill … heldFloor)
// (владелец 18.11) пока считаются углы одного бота (lookCands, 270: LOOK_BEL_BOT) — по врагу, о котором его своё знание свежее, чем у
// команды, берётся его раскладка (belief: b._belOwn)
var LOOK_BEL_BOT = null;
function beliefAsBot(b, fn){ LOOK_BEL_BOT = b; try { return fn(); } finally { LOOK_BEL_BOT = null; } }
function beliefZoneKnown(team, i){
  if(LOOK_BEL_BOT && LOOK_BEL_BOT.team === team) return beliefZoneKnownB(LOOK_BEL_BOT, i);
  var B = belief[team], t = 0;
  for(var eid in B) t += B[eid][i];
  return t;
}
// (18.11, «чинить механику целиком») угроза зоны для решений ОДНОГО бота (взгляд, пики, отход от бомбы, эндгейм, контакт, гранаты, «шумлю ли
// я»): по врагу, о котором его своё знание свежее, чем у команды, — его раскладка (belief: b._belOwn), иначе — карта команды. Командные решения
// (коллы, план) — beliefZoneKnown / beliefMass по карте команды
function beliefZoneKnownB(b, i){
  var B = belief[b.team], O = b._belOwn, t = 0;
  for(var eid in B) t += (O && O[eid] ? O[eid][i] : B[eid][i]);
  return t;
}
// в этой зоне (или рядом у видимого порога смежной зоны, не за стеной) есть враг, которого видели/слышали ≤3с назад
function freshThreatNear(team, c, zoneIdx){
  var list = threatKnownEnemies(team, {maxAge: 3*TICK_HZ, maxDist: 9000, includeSounds: false});
  var cz0 = c.z != null ? c.z : null;
  for(var i = 0; i < list.length; i++){
    var q = list[i];
    if(cz0 != null && q.z != null && !navSameFloorZ(cz0, q.z, FLOOR_TIER_Z)) continue;
    var cz = cz0 != null ? cz0 : visFloorAt(c.x, c.y, q.z);
    if(cz != null && q.z != null && !navSameFloorZ(cz, q.z, FLOOR_TIER_Z)) continue;
    if(zoneIdx != null && zoneIdx >= 0){
      var qz = bzOf(q.x, q.y, true, q.z);
      if(qz === zoneIdx) return true;
      if(BZ.nbr[zoneIdx] && BZ.nbr[zoneIdx].indexOf(qz) >= 0 && DM.hypot(q.x - c.x, q.y - c.y) < 220 && hasLOS(q.x, q.y, c.x, c.y, q.z, cz)) return true;
    } else if(DM.hypot(q.x - c.x, q.y - c.y) < 240 && hasLOS(q.x, q.y, c.x, c.y, q.z, cz)){
      return true;
    }
  }
  return false;
}
function recentThreatNear(team, c, zoneIdx){
  var list = threatKnownEnemies(team, {maxAge: 10*TICK_HZ, maxDist: 9000, includeSounds: false}), best = 1;
  var cz0 = c.z != null ? c.z : null;
  for(var i = 0; i < list.length; i++){
    var q = list[i], age = tick - q.tick;
    if(age <= 3*TICK_HZ || age > 10*TICK_HZ) continue;
    var cz = cz0 != null ? cz0 : visFloorAt(c.x, c.y, q.z);
    if(cz != null && q.z != null && !navSameFloorZ(cz, q.z, FLOOR_TIER_Z)) continue;
    var hit = false;
    if(zoneIdx != null && zoneIdx >= 0){
      var qz = bzOf(q.x, q.y, true, q.z);
      if(qz === zoneIdx) hit = true;
      else if(BZ.nbr[zoneIdx] && BZ.nbr[zoneIdx].indexOf(qz) >= 0 && DM.hypot(q.x - c.x, q.y - c.y) < 260 && hasLOS(q.x, q.y, c.x, c.y, q.z, cz)) hit = true;
    } else if(DM.hypot(q.x - c.x, q.y - c.y) < 260 && hasLOS(q.x, q.y, c.x, c.y, q.z, cz)){
      hit = true;
    }
    if(!hit) continue;
    var k = 1 + 0.6 * (1 - age / (10 * TICK_HZ));
    if(k > best) best = k;
  }
  return best;
}

// =====================================================================
// НОВЫЙ ВЗГЛЯД (v141): одна оценка вместо очереди из ~15 функций.
// Каждые 8 тиков для каждой команды:
//  1) для каждого живого бота собираем кандидатов — зоны, откуда простреливается
//     его позиция (таблица опасности), и точку взгляда на каждую;
//  2) вес кандидата = сколько врагов вероятно выйдет оттуда (карта вероятностей:
//     враг в самой зоне + враг за её входами, если эти входы никто не видит)
//     × открытость линии × близость × поправки на роль/движение;
//  3) команда делит направления: жадно, от самого важного — кто взял
//     направление, у тех, кто рядом, вес этого же направления падает (LOOK.claim);
//  4) инерция: текущее направление держится, пока новое не лучше заметно
//     (LOOK.stick) или не пришла свежая инфа.
// Всё, что раньше было отдельными правилами (звук, смерть тиммейта, колл, beliefLast,
// привычки соперника, "спину прикрывает свой", "не смотреть в тиммейта"), —
// теперь либо уже в карте вероятностей, либо один множитель ниже.
// =====================================================================
var LOOK = {
  maxDist: 1100,     // дальше этой дистанции зону как угрозу не рассматриваем
  nbrW: 0.6,         // вклад прямого соседа за входом в зону (он оттуда выйдет)
  farNbrW: 0.27,     // вес дальнего 2+ хопового перелива (ниже прямого соседа)
  farNbrMax: 0.35,   // мягкое насыщение суммарного дальнего перелива (не перебивает свежего known)
  planTicks: 8,   // период распределения направлений между игроками
  checkK: 0.5, checkAng: 1.6, checkEvery: 4, checkDur: 1.2,   // (v260) проверка второго угла стоя: ≥ половины главного, ≥ 90° в сторону, раз в 4–8 с на 1,2 с — проектные числа
  sndOpen: 1.05,     // (v261, В5) шум без видимого угла — открытое направление в пределах ±60° от него — проектное число
  nearPx: 360,       // (v260) враг дальше за входом: вес exp(-путь/nearPx), ~0,5 на 250 px — проектное число
  watchedNbr: 0.25,  // тиммейт на проходе встречает врага первым — вес остаётся на размен/смерть тиммейта
  habitW: 0.25,      // любимое место соперника (память прошлых раундов, взвешивается по CLEARZ)
  distHold: 700,     // затухание веса с расстоянием, стоя
  distMove: 400,     // …на ходу (ближние углы важнее)
  closeR: 280, closeK: 2.0,      // совсем рядом при подтверждённом присутствии — не стоять спиной
  closeDirectK: 1.45,            // умеренное усиление близости для прямого соседнего выхода (directNbr >= 0.15)
  emergeLeadSec: 2.5,            // горизонт упреждающего контроля входа по ETA (с): 0..2.5с линейно затухает к 0
  freshK: 2.5,       // свежая инфа (видели/слышали ≤3с рядом с точкой)
  postK: 1.5,        // направление поста по сетапу — вес роли, не приказ
  headK: 1.3,        // на ходу: по направлению движения
  behindMove: 0.35,  // на ходу: за спиной (>110°)
  behindMoveCov: 0.15, // …и спину рядом прикрывает тиммейт
  behindHold: 0.18,  // стоя: за спиной относительно поста (>125°)
  mateThere: 0.15,   // в этой зоне/у точки стоит свой
  mateInLine: 0.15,  // на линии взгляда стоит свой (смотрел бы ему в спину)
  claim: 0.2,        // это направление уже взял тиммейт рядом
  claimR: 900,       // "рядом" для дележа направлений
  stick: 1.35,       // бонус текущему направлению (инерция)
  timingW: 0,        // вес "сюда враг может успеть раньше всего" (когда инфы нет)
  timingSec: 5,      // за сколько секунд до возможного прихода врага начинаем туда смотреть
  entryExp: 0.9,     // открытость прохода в свою зону (он всегда простреливает позицию)
  uncheckW: 0.05,    // вес непроверенного угла, куда враг мог успеть (когда реальной инфы нет)
  reachSlack: 4,     // сек: запас к таймингу — "мог прибежать чуть раньше расчёта"
  recheckSec: 8,     // сек: через сколько проверенный угол снова считается непроверенным
  uncheckWalk: 0.13, // для шифта: непроверенный угол рядом с путём — идём тихо
  contactW: 1.2,     // свежий звук/вижу-потерял рядом (≤1.5с, ≤700px) — даже в своей же зоне
  rearMargin: 150,   // px пути: проход дальше от врага, чем я, на это — мой тыл
  rearInfo: 0.15,    // …но если там по инфе вероятен враг (люркер, фланг) — смотрим
  claimMin: 0.08,    // делить направления в команде, только если угроза заметная
  postBase: 0.004,   // вес угла поста, когда угроз нет совсем
  minScore: 0.0005    // ниже — "ничего не угрожает": смотрим по ходу / на пост
};
// "не проверено": зону давно (или никогда) не видел никто из своих, и враг по
// таймингу мог туда успеть (с запасом: тайминг — оценка, враг мог бежать быстрее).
// 0 — только что проверили или враг туда не мог попасть; 1 — давно не смотрели.
var LAST_CLEAR = {CT:{}, T:{}};
var _ED = {};
function enemySpawnDist(team){
  if(_ED[team] && _ED[team].n === BZ.ids.length) return _ED[team].D;
  var sp = team === "CT" ? T_SPAWN : CT_SPAWN, z0 = bzOf(sp.x, sp.y);
  var D = bzDist(z0 >= 0 ? [z0] : []); _ED[team] = {n:BZ.ids.length, D:D}; return D;
}
function uncheckedW(team, j){
  var R = REACH[team];
  if(R && R[j] - tick > LOOK.reachSlack*TICK_HZ) return 0;
  if(R && !isFinite(R[j])) return 0;
  var lc = (LAST_CLEAR[team]||{})[j], age = lc == null ? 1e9 : tick - lc;
  return Math.min(1, age/(LOOK.recheckSec*TICK_HZ));
}
// тыл: зона дальше от вражеского спавна, чем моя, и по инфе там никого — враг
// туда может попасть только через нас или тиммейтов (Alley, 90, First Lane у CT)
// (v273, разбор взгляда владельца 14.10) тыл — не «всё, что дальше от вражеского спавна, чем я» (вышедшему вперёд CT
// так тылом становились Triple, T Upper, Sniper Nest — откуда шли T), а то, куда враг ещё не мог дойти по таймингу
// (REACH — знание команды) или что держит свой (свой в зоне / ≤ 400 px от её центра). Остальное позади — обычный вариант
// взгляда с ослаблением «за спиной» (LOOK.behindHold / behindMove)
// (v583a, Д1 / Д5) свой «смотрит туда»: точка у него в поле зрения и видна ему (направление своего видно на радаре — это знает и живой игрок).
// Одно правило для «зону держит свой» (isRearZone) и «спину прикрывает свой» (look, lookCands)
// (владелец 17.11, р4: «выход из B Apps помечен "держит T1", а T1 ни разу туда не повернулся»; «у T1 на Short смок — он не видит Short») держит —
// смотрит прямо туда (≤ MATE_AIM от его взгляда, проектное число ≈ 25°) и линия не закрыта стеной и дымом; было — точка в поле зрения 110°
var MATE_AIM = 0.45;
function mateWatches(o, pt){
  if(!o || !o.alive || o.facing === undefined || _angOff(DM.atan2(pt.y-o.y, pt.x-o.x), o.facing) > MATE_AIM) return false;
  var oz = o.z != null ? o.z : visFloorAt(o.x, o.y), pz = pt.z != null ? pt.z : visFloorAt(pt.x, pt.y, oz);
  return hasLOS(o.x, o.y, pt.x, pt.y, oz, pz) && !smokeBlocks(o.x, o.y, pt.x, pt.y, oz + VIS_EYE.stand, pz + VIS_EYE.stand);
}
function isRearZone(team, zb, j, b){
  // сам слышал/видел врага в этой зоне за последние 3 с — не тыл, даже если команда ещё не знает
  var c0 = BZ.cent[j];
  if(b && c0 && [(b.heardSound && !hearIsNadeObj(b.heardSound)) ? b.heardSound : null, b.lastIntel].some(function(q){
    if(!q || (q.team && q.team === team) || tick - q.tick > 3*TICK_HZ) return false;
    var qz = bzOf(q.x, q.y, true, q.z);
    if(qz === j) return true;
    var cz = c0.z != null ? c0.z : visFloorAt(c0.x, c0.y, q.z);
    return DM.hypot(q.x-c0.x, q.y-c0.y) <= 220 && hasLOS(q.x, q.y, c0.x, c0.y, q.z, cz);
  })) return false;
  if(beliefZoneKnown(team, j) >= LOOK.rearInfo) return false;
  if(BZ.cent[j] && freshThreatNear(team, BZ.cent[j], j)) return false;
  var ED = enemySpawnDist(team);
  var isGeomRear = ED[j] > ED[zb] + LOOK.rearMargin;
  // (v280) по таймингу — тыл, только если враг не успеет туда дольше LOOK.timingSec (раньше — «не успел прямо сейчас»:
  // выкидывался угол, куда враг выйдет через 0,1 с); держит — другой тиммейт, не сам бот (игрок 8 «держал» Donut сам)
  if(isGeomRear && (!REACH[team] || REACH[team][j] - tick > LOOK.timingSec*TICK_HZ)){ REAR_WHY = "тыл: по таймингу враг не успеет туда " + LOOK.timingSec + "+ с"; return true; }
  if(!isGeomRear && REACH[team] && REACH[team][j] - tick > LOOK.timingSec*TICK_HZ){
    var zpl = (b && b.post && b.post.look) ? bzOf(b.post.look.x, b.post.look.y) : -1;
    if(j !== zpl && ((zpl >= 0 && REACH[team][zpl] + 2*TICK_HZ < REACH[team][j]) || REACH[team][zb] + 1.5*TICK_HZ < REACH[team][j])){
      REAR_WHY = "тайминг: враг не успеет туда " + LOOK.timingSec + "+ с";
      return true;
    }
  }
  if(!isGeomRear) return false;
  // (v583a, Д5, владелец 17.11) «держит» — свой стоит в этой зоне (враг встретит его первым) или рядом (400 px) и смотрит туда: зона в его
  // поле зрения и видна ему (направление своего видно на радаре). Было: просто «свой в 400 px» — T1 в B Apartments смотрел на Van, а B Short,
  // B Site, Drop, Arches считались его и выпадали из взгляда T3
  var c = BZ.cent[j], m = c ? bots.filter(function(o){ if(o === b || !o.alive || o.team !== team) return false;
    if(bzOf(o.x, o.y) === j) return true;
    if(b && mateOnLevel(o, c.z) && (bzOf(o.x, o.y) === zb || (BZ.nbr[j] && BZ.nbr[j].indexOf(bzOf(o.x, o.y)) >= 0))){
      var dOM = DM.hypot(o.x - c.x, o.y - c.y), dBM = DM.hypot(b.x - c.x, b.y - c.y);
      if(dOM + 50 < dBM && DM.hypot(o.x - b.x, o.y - b.y) < 420) return true;
    }
    return DM.hypot(o.x-c.x, o.y-c.y) <= 400 && mateWatches(o, c); })[0] : null;
  if(m){ REAR_WHY = "тыл: держит " + m.id; return true; }
  return false;
}
var REAR_WHY = "тыл";   // (только для разбора взгляда) почему зона — тыл
// (v149) "куда смотреть отсюда без инфы": видимый проход, за которым зона
// ближе всего к вражескому спавну — откуда враг придёт раньше всего. Тыл
// (дальше от врага, чем я) не берётся. Кэш по клетке 24px.
var EWL = {};
function enemywardLook(team, p){
  if(!BZ.portal) bzPortals();
  var pz = p.z != null ? p.z : null;
  var k = team+Math.round(p.x/24)+","+Math.round(p.y/24)+","+(pz!=null?Math.round(pz/32):"n"); if(k in EWL) return EWL[k];
  var ED = enemySpawnDist(team), zp = bzOf(p.x, p.y), best = null, bs = Infinity;
  if(zp >= 0) BZ.portal.forEach(function(row, i){ for(var js in row){ var j = +js, q = row[j];
    // проход из зоны i в зону j, смотрим "в сторону j"
    var d = DM.hypot(q.x-p.x, q.y-p.y); if(d < 60 || d > 900) continue;
    if(j === zp) continue;                          // проход в мою же зону (он у меня за спиной)
    if(!(ED[j] < ED[i])) continue;                  // только проходы, ведущие к врагу
    if(ED[j] > ED[zp] + LOOK.rearMargin) continue;  // не в тыл
    var qz = q.z != null ? q.z : navOnlyZ(q.x, q.y);
    if(!hasLOS(p.x, p.y, q.x, q.y, pz, qz)) continue;
    var sc = ED[j] + 0.35*d;                        // раньше всего враг + не слишком далеко
    if(sc < bs){ bs = sc; best = {x:q.x, y:q.y, z:qz}; } } });
  EWL[k] = best; return best;
}
// (v151) где враг появится, если пойдёт из зоны j ко мне: последняя видимая
// мне точка его пути по навмешу (угол, из-за которого он выйдет) — туда и
// пре-эйм. Кэш по клетке 24px и зоне.
var APPEAR = {}, APPEAR_N = 0;
function appearPoint(o, j){
  var c = BZ.cent[j]; if(!c) return null;
  var k = Math.round(o.x/24)+","+Math.round(o.y/24)+","+(o.z!=null?Math.round(o.z/32):"n")+"|"+j;
  if(k in APPEAR) return APPEAR[k];
  var cz = c.z != null ? c.z : navOnlyZ(c.x, c.y);
  var wp = buildWaypointPath(c.x, c.y, cz, o.x, o.y, o.z != null ? o.z : null), last = null;
  // идём по пути врага к нам: первая точка, которую видно, — место появления (+ бисекция кромки стены с офсетом)
  for(var i=0; i<wp.length; i++){ var q = {x:wp[i][0], y:wp[i][1], z:wp[i][2]}, d = DM.hypot(q.x-o.x, q.y-o.y);
    if(d < 50) break;
    if(hasLOS(o.x, o.y, q.x, q.y, o.z, q.z)){
      if(i > 0){
        var p0 = {x:wp[i-1][0], y:wp[i-1][1], z:wp[i-1][2]};
        var lo = 0, hi = 1;
        for(var s=0; s<5; s++){
          var mid = (lo + hi) * 0.5;
          var mx = p0.x + (q.x - p0.x) * mid, my = p0.y + (q.y - p0.y) * mid;
          var mz = (p0.z != null && q.z != null) ? (p0.z + (q.z - p0.z) * mid) : q.z;
          if(hasLOS(o.x, o.y, mx, my, o.z, mz)) hi = mid; else lo = mid;
        }
        var segL = DM.hypot(q.x - p0.x, q.y - p0.y);
        var tUse = segL > 1e-3 ? Math.min(1, hi + 10 / segL) : hi;
        last = {
          x: p0.x + (q.x - p0.x) * tUse,
          y: p0.y + (q.y - p0.y) * tUse,
          z: (p0.z != null && q.z != null) ? (p0.z + (q.z - p0.z) * tUse) : q.z
        };
      } else last = q;
      break;
    }
  }
  if(++APPEAR_N > 20000){ APPEAR = {}; APPEAR_N = 0; }   // (v520, лаги м200 р2) счётчик, а не Object.keys на каждой записи
  APPEAR[k] = last; return last;
}
function _angOff(a, ref){ return Math.abs(DM.wrapPi(a-ref)); }
// точка прохода между двумя зонами (середина общей границы полигонов)
function bzPortalPt(za, zb){
  var A = za.points, B = zb.points, sx = 0, sy = 0, n = 0;
  var dSeg = function(px, py, a, b){ var vx=b.x-a.x, vy=b.y-a.y, L=vx*vx+vy*vy, t = L ? Math.max(0, Math.min(1, ((px-a.x)*vx+(py-a.y)*vy)/L)) : 0; return DM.hypot(px-(a.x+vx*t), py-(a.y+vy*t)); };
  for(var i=0;i<A.length;i++){ var a = A[i], a2 = A[(i+1)%A.length];
    for(var s=0;s<=8;s++){ var px = a.x+(a2.x-a.x)*s/8, py = a.y+(a2.y-a.y)*s/8;
      for(var k=0;k<B.length;k++){ if(dSeg(px, py, B[k], B[(k+1)%B.length]) < 10){ sx += px; sy += py; n++; break; } } } }
  return n ? {x:sx/n, y:sy/n} : null;
}
function bzPortals(){
  BZ.portal = BZ.ids.map(function(){ return {}; });
  BZ.nbr.forEach(function(L, i){ L.forEach(function(j){ if(j < i) return;
    var p = bzPortalPt(ZONEMAP.zones[i], ZONEMAP.zones[j]);
    if(!p){ var ci = BZ.cent[i], cj = BZ.cent[j]; p = {x:(ci.x+cj.x)/2, y:(ci.y+cj.y)/2}; }
    if(p.floor == null && typeof navOnlyZ === "function"){ var pz0 = navOnlyZ(p.x, p.y); if(pz0 != null) p = {x: p.x, y: p.y, floor: pz0}; }
    BZ.portal[i][j] = p; BZ.portal[j][i] = p; }); });
}
// какие проходы между зонами сейчас видит команда (враг, прошедший через них, был бы замечен)
function portalWatched(team){
  if(!BZ.portal) bzPortals();
  var mates = bots.filter(function(o){ return o.alive && o.team === team && tick >= (o.blindUntil||0); });
  var W = {};
  BZ.portal.forEach(function(row, i){ for(var js in row){ var j = +js; if(j < i) continue; var p = row[j], pz = p.floor != null ? p.floor : null, ok = false;
    for(var m=0;m<mates.length && !ok;m++){ var o = mates[m], d = DM.hypot(p.x-o.x, p.y-o.y);
      var sameZ = o.z == null || pz == null || (typeof navSameFloorZ === "function" ? navSameFloorZ(o.z, pz, 80) : true);
      var oEz = (o.z != null ? o.z : visBotZ(o)) + VIS_EYE.stand, pEz = (pz != null ? pz : visFloorAt(p.x, p.y, o.z)) + VIS_EYE.stand;
      if(d < 90){ if(sameZ && hasLOS(o.x, o.y, p.x, p.y, o.z, pz) && !smokeBlocks(o.x, o.y, p.x, p.y, oEz, pEz)) ok = true; }
      else if(d < CONE_R*1.4 && inFov(o, p.x, p.y) && hasLOS(o.x, o.y, p.x, p.y, o.z, pz) && !smokeBlocks(o.x, o.y, p.x, p.y, oEz, pEz)) ok = true; }
    if(ok){ W[i+","+j] = 1; W[j+","+i] = 1; } } });
  return W;
}
var PORTAL_W = {CT:{}, T:{}};
function portalWReset(){ PORTAL_W = {CT:{}, T:{}}; APPEAR = {}; APPEAR_N = 0; }
// кандидаты взгляда для одного бота: [{j, pt, sc, fresh}]
// (v260, В3) сколько врагов выйдет из зоны j через соседа nn: кто в nn — целиком, кто дальше за nn
// (дойдёт до nn раньше, чем до j) — с весом exp(-путь до nn / LOOK.nearPx). Считаем по длине пути, а не по
// числу зон: Site B → B Site → 90 → First Lane — три зоны, но ~250 px. Свою зону zb и саму j не считаем
var BZ_WALK = null;
function bzPortalReset(){ BZ.portal = null; BZ_WALK = null; }
function bzWalk(){
  if(BZ_WALK) return BZ_WALK;
  if(!BZ.portal) bzPortals();
  var n = BZ.ids.length;
  BZ_WALK = BZ.ids.map(function(_, s){ var D = new Float32Array(n).fill(Infinity), done = new Uint8Array(n); D[s] = 0;
    for(;;){ var u = -1; for(var i=0;i<n;i++) if(!done[i] && D[i] < Infinity && (u < 0 || D[i] < D[u])) u = i;
      if(u < 0) break; done[u] = 1;
      var zu = ZONE_Z[BZ.ids[u]] || 0;
      BZ.nbr[u].forEach(function(v){ var p = BZ.portal[u][v] || BZ.cent[v];
        var zv = ZONE_Z[BZ.ids[v]] || 0, dz = Math.abs(zu - zv);
        var w = DM.hypot(p.x-BZ.cent[u].x, p.y-BZ.cent[u].y) + DM.hypot(BZ.cent[v].x-p.x, BZ.cent[v].y-p.y) + (dz > 40 ? dz * 0.5 : 0);
        if(D[u] + w < D[v]) D[v] = D[u] + w; }); }
    return D; });
  return BZ_WALK;
}
function _nbrTeamCtx(team){
  var mateZ = {}, mateZs = [];
  if(typeof bots !== "undefined") bots.forEach(function(o){
    if(!o.alive || o.team !== team) return;
    var mz = bzOf(o.x, o.y, false, o.z); if(mz >= 0 && !mateZ[mz]){ mateZ[mz] = 1; mateZs.push(mz); }
  });
  return { mateZ: mateZ, mateZs: mateZs };
}
// Уникальное распределение гипотез по соседним проходам в зону j без двойного учёта одного источника через несколько маршрутов,
// с разделением прямого соседнего выхода (direct, k === nn) и многошагового перелива, а также учётом ETA до зоны j (emergeLeadSec).
function nbrThreatInfo(team, j, zb, skipVis){
  var W = bzWalk(), PW = PORTAL_W[team] || {}, mc = _nbrTeamCtx(team), mateZ = mc.mateZ, mateZs = mc.mateZs;
  var bestByK = {}, nnDir = {}, nnFar = {};
  BZ.nbr[j].forEach(function(nn){
    if(nn === zb) return;
    if(!reachPossible(team, nn)) return;
    if(skipVis && skipVis[nn]) return;
    var nnMate = !!mateZ[nn];
    var pWatchK = PW[j+","+nn] ? LOOK.watchedNbr : 1;
    for(var k=0;k<W.length;k++){
      if(k === j || k === zb) continue;
      var dn = W[k][nn]; if(!(dn < W[k][j])) continue;
      if(k !== nn && !reachPossible(team, k)) continue;
      var bk = beliefZoneKnown(team, k); if(!(bk > 0)) continue;
      var isDir = k === nn;
      var dEff = isDir ? 0 : (dn + 0.40 * W[nn][j]);
      var onWayMate = !nnMate && mateZs.some(function(u){ return u !== j && u !== zb && W[k][u] + W[u][nn] <= dn + 24; });
      var seen = !isDir && BZ.nbr[nn].some(function(p){ return (PW[p+","+nn] || mateZ[p]) && W[k][p] + W[p][nn] <= dn + 1; });
      var mK = pWatchK * (nnMate ? LOOK.mateThere : ((seen || onWayMate) ? LOOK.watchedNbr : 1));
      var wBase = isDir ? LOOK.nbrW : LOOK.farNbrW;
      var cVal = wBase * bk * DM.exp(-dEff / LOOK.nearPx) * mK;
      var prev = bestByK[k];
      if(!prev || cVal > prev.val || (cVal === prev.val && nn < prev.nn)) bestByK[k] = { val: cVal, nn: nn, direct: isDir };
    }
  });
  var direct = 0, farRaw = 0;
  for(var ks in bestByK){
    var e = bestByK[ks];
    if(e.direct){ direct += e.val; nnDir[e.nn] = (nnDir[e.nn] || 0) + e.val; }
    else { farRaw += e.val; nnFar[e.nn] = (nnFar[e.nn] || 0) + e.val; }
  }
  var farCapped = farRaw > 0 ? LOOK.farNbrMax * (1 - DM.exp(-farRaw / LOOK.farNbrMax)) : 0;
  var R = REACH[team];
  var reachNow = reachPossible(team, j);
  var etaSec = (R && isFinite(R[j])) ? Math.max(0, (R[j] - tick) / TICK_HZ) : Infinity;
  var u = reachNow ? 1 : (etaSec < LOOK.emergeLeadSec ? (1 - etaSec / LOOK.emergeLeadSec) : 0);
  var directEtaK = reachNow ? 1 : (u * (0.5 + 0.5 * u));
  var farEtaK = reachNow ? 1 : (u * u * 0.5);
  var directOut = direct * directEtaK;
  var farOut = farCapped * farEtaK;
  var totalOut = directOut + farOut;
  var farScale = farRaw > 0 ? (farOut / farRaw) : 0;
  var nBest = -1, nVal = 0, seenNn = {};
  for(var ni0 = 0; ni0 < BZ.nbr[j].length; ni0++){
    var nn0 = BZ.nbr[j][ni0];
    if(seenNn[nn0]) continue;
    seenNn[nn0] = 1;
    var vNn = (nnDir[nn0] || 0) * directEtaK + (nnFar[nn0] || 0) * farScale;
    if(vNn > nVal || (vNn === nVal && vNn > 0 && (nBest < 0 || nn0 < nBest))){
      nVal = vNn;
      nBest = nn0;
    }
  }
  return { total: totalOut, direct: directOut, far: farOut, nBest: nBest, nVal: nVal, reachNow: reachNow, etaSec: etaSec };
}
// (отметка владельца 18.11, м33 р1: «у игроков 5 и 7 растёт угроза в Jungle, когда там тиммейты») враг из зоны k входит в nn через соседа p
// (последний шаг его пути: W[k][p] + W[p][nn] = W[k][nn]); этот проход видит свой (PORTAL_W — как у входа в зону бота) — встретит его первым:
// доля × LOOK.watchedNbr. Было: «вход видит свой» проверялся только у самого входа в зону бота — угроза из A Site текла в Jungle через Cross,
// хотя проход A Site → Cross держал CT1 с Triple Box
function nbrThreat(team, j, nn, zb){
  var W = bzWalk(), tDir = 0, tFar = 0, PW = PORTAL_W[team] || {}, mc = _nbrTeamCtx(team), mateZ = mc.mateZ, mateZs = mc.mateZs;
  var nnMate = !!mateZ[nn];
  for(var k=0;k<W.length;k++){ if(k === j || k === zb) continue;
    var dn = W[k][nn]; if(!(dn < W[k][j])) continue;
    if(k !== nn && !reachPossible(team, k)) continue;
    var bk = beliefZoneKnown(team, k); if(bk > 0){
      var isDir = k === nn;
      var dEff = isDir ? 0 : (dn + 0.40 * W[nn][j]);
      var onWayMate = !nnMate && mateZs.some(function(u){ return u !== j && u !== zb && W[k][u] + W[u][nn] <= dn + 24; });
      var seen = !isDir && BZ.nbr[nn].some(function(p){ return (PW[p+","+nn] || mateZ[p]) && W[k][p] + W[p][nn] <= dn + 1; });
      var contrib = bk * DM.exp(-dEff / LOOK.nearPx) * (nnMate ? LOOK.mateThere : ((seen || onWayMate) ? LOOK.watchedNbr : 1));
      if(isDir) tDir += contrib; else tFar += contrib;
    }
  }
  var farMaxNorm = LOOK.farNbrMax / LOOK.nbrW;
  var farScaled = tFar > 0 ? farMaxNorm * (1 - DM.exp(-(tFar * (LOOK.farNbrW / LOOK.nbrW)) / farMaxNorm)) : 0;
  return tDir + farScaled;
}
// (v261, В5) шум слышен, а видимого угла, откуда выйдет враг, нет (стоит в углу за ящиком) — игрок всё равно
// поворачивается на шум: самое открытое видимое направление в пределах ±span от шума (ближе к шуму — лучше)
function openToward(b, a, span){
  var best = null, bs = 0;
  for(var k = -6; k <= 6; k++){
    var aa = a + span*k/6, off = Math.abs(k)/6, dep = 0;
    [400, 300, 200, 120].some(function(R){ if(hasLOS(b.x, b.y, b.x+DM.cos(aa)*R, b.y+DM.sin(aa)*R, b.z)){ dep = R; return true; } return false; });
    var s = dep * (1 - 0.5*off);
    if(dep >= 120 && s > bs){ bs = s; best = {x:b.x+DM.cos(aa)*dep, y:b.y+DM.sin(aa)*dep}; }
  }
  return best;
}
