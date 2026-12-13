// [хозяева: beliefBuild] ======================= РАЗДЕЛ 13: КАРТА ВЕРОЯТНОСТЕЙ ВРАГА =======================
// Для каждой команды и КАЖДОГО врага отдельно — распределение "где он может
// быть" по ~60 зонам карты (ZONEMAP). Это то, что в голове у игрока: "одного
// видели на А 10с назад — он уже мог дойти до мида или до Б, но не до КТ-спавна,
// потому что оттуда смотрит наш тиммейт".
//  • Движение: раз в 0.25с вероятность перетекает в соседние зоны (враг бежит).
//  • Видимость своих = отрицательная информация: зона, на которую смотрит
//    живой тиммейт и где врага НЕ видно, почти обнуляется, и масса уходит в
//    зоны, которые никто не видит ("там, где он быть не может, не ищем").
//  • Вижу / слышу / бросок гранаты — вероятность стягивается в эту зону.
//  • Погиб тиммейт, а стрелявшего не видели — масса растекается в зоны,
//    ОТКУДА простреливается место смерти (таблица опасности раздела 2).
//  • Убитый враг из карты убирается; в начале раунда враг — на своём спавне.
// Отсюда считаются: сколько врагов вероятно у сайта (колл и число ротирующих),
// куда смотреть, стоя на посту, и не открыта ли точка под два опасных угла.
var BZ = {ids:[], idx:{}, nbr:[], cent:[], grid:{}, siteZ:{A:[],B:[]}, midZ:[]};
var ZONE_Z = {};
var ROUTE_ETA = {key: null, CT: {}, T: {}};
function beliefBuild(){
  zoneNameCacheReset();   // (v334) кэш «зоны по названию» мог заполниться пустыми ответами до графа зон — на Mirage расстановки CT не находили ни одной зоны
  BZ.ids = ZONEMAP.zones.map(function(z){ return z.id; });
  BZ.idx = {}; BZ.ids.forEach(function(id,i){ BZ.idx[id] = i; });
  BZ.nbr = BZ.ids.map(function(){ return []; });
  ZONEMAP.portals.forEach(function(p){
    var a = BZ.idx[p.a], b = BZ.idx[p.b]; if(a === undefined || b === undefined || a === b) return;
    if(BZ.nbr[a].indexOf(b) < 0) BZ.nbr[a].push(b);
    if(BZ.nbr[b].indexOf(a) < 0) BZ.nbr[b].push(a);
  });
  BZ.cent = BZ.ids.map(function(id){ return ZONE_CENTROIDS[id]; });
  ZONE_Z = {};
  ZONEMAP.zones.forEach(function(z){ ZONE_Z[z.id] = z.z != null ? z.z : 0; });
  ROUTE_ETA = {key: null, CT: {}, T: {}};
  BZ.grid = {};
  ["A","B"].forEach(function(k){
    BZ.siteZ[k] = [];
    if(!SITES[k]) return;
    BZ.cent.forEach(function(c,i){ if(DM.hypot(c.x-SITES[k].x, c.y-SITES[k].y) < 240 || bzOf(SITES[k].x, SITES[k].y) === i) BZ.siteZ[k].push(i); });
    BZ.siteNear = BZ.siteNear || {}; BZ.siteNear[k] = [];
    BZ.cent.forEach(function(c,i){ if(DM.hypot(c.x-SITES[k].x, c.y-SITES[k].y) < 400) BZ.siteNear[k].push(i); });
  });
  BZ.midZ = [];
  if(GEO.ctMid) BZ.cent.forEach(function(c,i){ if(DM.hypot(c.x-GEO.ctMid.x, c.y-GEO.ctMid.y) < 260) BZ.midZ.push(i); });
  BZ.DT = null; if(typeof OUTWARD_CACHE !== "undefined") OUTWARD_CACHE = {};
  BZ._edgeTicks = {};
  if(typeof bzPortalReset === "function") bzPortalReset(); else BZ.portal = null;
}
function bzDist(src){
  var n = BZ.ids.length, D = new Float32Array(n).fill(1e9), done = new Uint8Array(n);
  src.forEach(function(i){ D[i] = 0; });
  for(var it=0; it<n; it++){
    var u = -1, bd = 1e9;
    for(var i=0;i<n;i++) if(!done[i] && D[i] < bd){ bd = D[i]; u = i; }
    if(u < 0) break; done[u] = 1;
    var zu = ZONE_Z[BZ.ids[u]] || 0;
    BZ.nbr[u].forEach(function(v){
      var dz = Math.abs(zu - (ZONE_Z[BZ.ids[v]] || 0));
      var w = DM.hypot(BZ.cent[u].x-BZ.cent[v].x, BZ.cent[u].y-BZ.cent[v].y) + (dz > 40 ? dz * 0.5 : 0);
      if(D[u]+w < D[v]) D[v] = D[u]+w;
    });
  }
  return D;
}
function routeEtaTable(){
  if(!BZ.ids.length && typeof beliefBuild === "function") beliefBuild();
  var key = (typeof MAP !== "undefined" && MAP && MAP.map ? MAP.map : "m") + ":" + BZ.ids.length;
  if(ROUTE_ETA.key === key) return ROUTE_ETA;
  ROUTE_ETA = {key: key, CT: {}, T: {}};
  var normName = function(s){ return String(s || "").replace(/^(на|у|в)\s+/, "").replace(/[«»]/g, "").replace(/\([^)]*\)/g, "").toLowerCase().replace(/[^a-z0-9а-яё]+/g, ""); };
  var byNorm = {};
  BZ.ids.forEach(function(id, idx){
    var zObj = ZONEMAP.zones[idx], cent = BZ.cent[idx];
    if(zObj && zObj.name) byNorm[normName(zObj.name)] = idx;
    byNorm[normName(id)] = idx;
    if(cent && typeof calloutName === "function"){
      var cn = normName(calloutName(cent.x, cent.y));
      if(cn && byNorm[cn] === undefined) byNorm[cn] = idx;
    }
  });
  var mapAliases = (typeof MAP !== "undefined" && MAP && MAP.spawnearlyAliases) ? MAP.spawnearlyAliases : null;
  ["CT", "T"].forEach(function(team){
    var sp = team === "CT" ? (typeof CT_SPAWN !== "undefined" ? CT_SPAWN : null) : (typeof T_SPAWN !== "undefined" ? T_SPAWN : null);
    var zi = sp ? bzOf(sp.x, sp.y, true, sp.z) : -1;
    var D = zi >= 0 ? bzDist([zi]) : new Float32Array(BZ.ids.length).fill(9999);
    var spE = (typeof MAP !== "undefined" && MAP && MAP.spawnearly && MAP.spawnearly[team]) ? MAP.spawnearly[team] : {};
    var calByIdx = {};
    Object.keys(spE).forEach(function(k){
      if(k === "_about" || !spE[k] || typeof spE[k].arr !== "number") return;
      var kAlias = mapAliases && mapAliases[k];
      var zp = typeof zonePoint === "function" ? ((kAlias && zonePoint(kAlias)) || zonePoint(k)) : null;
      var zi2 = zp ? bzOf(zp.x, zp.y, true, zp.z) : byNorm[normName(k)];
      if(zi2 != null && zi2 >= 0 && !calByIdx[zi2]) calByIdx[zi2] = spE[k];
    });
    BZ.ids.forEach(function(id, idx){
      var cent = BZ.cent[idx];
      var cName = (cent && typeof calloutName === "function") ? calloutName(cent.x, cent.y).replace(/^(на|у|в)\s+/, "").replace(/[«»]/g, "") : null;
      var cal = calByIdx[idx] || (cName && spE[cName]) || spE[id] || null;
      var pNav = (sp && cent && typeof pathPts === "function") ? pathPts(sp.x, sp.y, cent.x, cent.y, sp.z, ZONE_Z[id]) : null;
      var navD = pNav && pNav.length > 1 ? polyLen(pNav) : Infinity;
      var dist = Number.isFinite(navD) && navD > 0 ? navD : (D[idx] < 1e8 ? D[idx] : 1800);
      var tBase = dist / Math.max(1, typeof SPEED === "number" ? SPEED : 100);
      if(cal && typeof cal.arr === "number" && cal.arr > 0 && cal.arr >= tBase * 0.55){
        ROUTE_ETA[team][id] = {
          p10: +(cal.arr * 0.85).toFixed(2),
          p50: +cal.arr.toFixed(2),
          p90: +(cal.arr * 1.22).toFixed(2),
          dist: Math.round(dist),
          source: "calibrated_spawnearly"
        };
      } else {
        ROUTE_ETA[team][id] = {
          p10: +(tBase * 0.88).toFixed(2),
          p50: +(tBase * 1.05).toFixed(2),
          p90: +(tBase * 1.28).toFixed(2),
          dist: Math.round(dist),
          source: "nav_geom"
        };
      }
    });
  });
  return ROUTE_ETA;
}
function routeEtaBand(team, zoneId){
  var T = routeEtaTable();
  var mp = T[team] || {};
  if(zoneId && mp[zoneId]) return mp[zoneId];
  return {p10: 6.0, p50: 8.5, p90: 12.0, dist: 900, source: "fallback"};
}
function routeContactWindow(bot, pt, foeTeam){
  if(!bot || !pt) return null;
  foeTeam = foeTeam || (bot.team === "CT" ? "T" : "CT");
  var elapsed = (typeof tick === "number" && typeof roundStartTick === "number" && typeof TICK_HZ === "number")
    ? Math.max(0, (tick - roundStartTick) / TICK_HZ) : 0;
  var tr = typeof evalTravel === "function" ? evalTravel(bot, pt, {mode: "auto"}) : {sec: 999};
  var ownSec = Number.isFinite(tr.sec) ? +tr.sec.toFixed(2) : 999;
  var zi = bzOf(pt.x, pt.y, true, pt.z);
  var zid = zi >= 0 ? BZ.ids[zi] : null;
  var band = routeEtaBand(foeTeam, zid);
  var arriveAt = +(elapsed + ownSec).toFixed(2);
  return {
    zoneId: zid,
    ownSec: ownSec,
    elapsed: +elapsed.toFixed(2),
    arriveAt: arriveAt,
    foeP10: band.p10,
    foeP50: band.p50,
    foeP90: band.p90,
    firstContactRisk: arriveAt >= band.p10 - 0.8,
    windowClosed: elapsed > band.p90 + 3.0,
    source: band.source
  };
}
function bzOf(x, y, readOnly, z){
  var k = (x>>4)+","+(y>>4)+(z != null ? ":"+Math.round(z/48) : "");
  if(k in BZ.grid) return BZ.grid[k];
  var best = -1, bestDz = Infinity, bd = Infinity, inAny = false;
  for(var i=0;i<ZONEMAP.zones.length;i++){
    var zo = ZONEMAP.zones[i];
    if(pointInPoly(x, y, zo.points)){
      if(z == null){ best = i; break; }
      inAny = true;
      var dzp = Math.abs((ZONE_Z[zo.id] || 0) - z);
      if(dzp < bestDz){ bestDz = dzp; best = i; }
    } else if(!inAny){
      var c = BZ.cent[i]; if(!c) continue;
      var d = DM.hypot(c.x-x, c.y-y);
      if(z != null) d += Math.abs((ZONE_Z[zo.id] || 0) - z)*0.5;
      if(d < bd){ bd = d; best = i; }
    }
  }
  if(!readOnly) BZ.grid[k] = best;
  return best;
}
var belief = {CT:{}, T:{}};
function beliefReset(){
  if(!BZ.ids.length) beliefBuild();
  var n = BZ.ids.length;
  beliefSeen = {CT:{}, T:{}}; beliefLast = {CT:{}, T:{}}; LAST_CLEAR = {CT:{}, T:{}};
  reachReset();
  bots.forEach(function(o){ lookSetLkZ(o, null); lookSetLkPt(o, null); lookSetLkC(o, null); lookSetLkTop(o, null); });
  ["CT","T"].forEach(function(team){
    belief[team] = {};
    bots.forEach(function(e){
      if(e.team === team) return;
      var P = new Float32Array(n), sp = e.team === "CT" ? CT_SPAWN : T_SPAWN, zi = bzOf(sp.x, sp.y);
      if(zi >= 0) P[zi] = 1; belief[team][e.id] = P;
    });
  });
}
var beliefSeen = {CT:{}, T:{}}; // когда по этому врагу последний раз была реальная инфа
// ЕДИНОЕ хранилище инфы о врагах: belief (где вероятно каждый враг, по зонам) +
// beliefLast (последнее реальное наблюдение: точка, когда, видели/слышали).
// Всё остальное — "последняя позиция" (ЛИП), "проверено — пусто", оценка
// "сколько их тут" — теперь только ЧИТАЕТ отсюда и ПИШЕТ сюда, а не хранит
// свою отдельную копию: раньше пять копий расходились между собой
var beliefLast = {CT:{}, T:{}};
// ---- тайминги (как думают про): "видел там 10с назад — сейчас может быть уже здесь" ----
// REACH[team][зона] = самый ранний тик, когда там МОЖЕТ оказаться враг: от его
// спавна бегом; зона, в которую свои сейчас смотрят и там пусто, снова
// "закрыта" и откроется, только когда враг успел бы добежать из соседней
// открытой зоны; увиденный/услышанный враг открывает свою зону сразу.
// Это не вероятность "сколько их", а честное "может ли тут кто-то быть".
// (Б3, З10) тайминг — по каждому врагу отдельно (REACH_E[команда][враг]), как считает игрок: «этого видели на A 3 с назад — до B
// он ещё не добежал». Источник фронта врага — его спавн в начале раунда, потом каждое место, где команда его видела / слышала
// (reachOpen с id: радар, смерть своего, войс). REACH[команда] = самое раннее по живым врагам (убитые — из киллфида — выпадают).
// Раньше фронт был один на всех от спавна: открытая зона оставалась открытой до конца раунда, кто бы где ни был, — к середине
// раунда штриховка «враг мог дойти, команда не ждёт» покрывала полкарты (31–45 зон из 59–71), а враг там был в 3–4 % проверок
var REACH = {CT:null, T:null}, REACH_E = {CT:{}, T:{}}, REACH_SRC = {CT:{}, T:{}}, REACH_CLR = {CT:{}, T:{}};
function reachFrom(zi, t0){
  var n = BZ.ids.length, D = bzDist(zi >= 0 ? [zi] : []), R = new Float64Array(n);
  for(var i=0;i<n;i++) R[i] = t0 + D[i]/SPEED*TICK_HZ;
  return R;
}
function reachMin(team){
  var n = BZ.ids.length, R = new Float64Array(n).fill(Infinity), E = REACH_E[team];
  for(var id in E){ var e = teamBot(id); if(!e || !e.alive){ delete E[id]; if(REACH_CLR[team]) delete REACH_CLR[team][id]; continue; } var Re = E[id]; for(var i=0;i<n;i++) if(Re[i] < R[i]) R[i] = Re[i]; }
  REACH[team] = R;
}
function reachReset(){
  if(!BZ.ids.length) return;
  var n = BZ.ids.length;
  ["CT","T"].forEach(function(team){
    var sp = team === "CT" ? T_SPAWN : CT_SPAWN, base = reachFrom(bzOf(sp.x, sp.y), roundStartTick);
    REACH_E[team] = {}; REACH_SRC[team] = {}; REACH_CLR[team] = {};
    bots.forEach(function(e){ if(e.team !== team){ REACH_E[team][e.id] = Float64Array.from(base); REACH_CLR[team][e.id] = new Float64Array(n).fill(-1e9); } });
    reachMin(team);
  });
}
// команда узнала, где враг id (видели / слышали именно его): его фронт — заново от этой точки (на следующем шаге reachStep),
// зона открыта сразу
function reachOpen(team, x, y, id, z){
  var R = REACH[team]; if(!R) return; var zi = bzOf(x, y, false, z); if(zi < 0) return;
  var Re = id && REACH_E[team][id]; if(!Re) return;
  Re[zi] = Math.min(Re[zi], tick); R[zi] = Math.min(R[zi], tick);
  if(REACH_CLR[team] && REACH_CLR[team][id]) REACH_CLR[team][id][zi] = -1e9;
  REACH_SRC[team][id] = {zi: zi, t: tick};
}
function reachPossible(team, i){ var R = REACH[team]; return !R || R[i] <= tick; }
function reachStep(team, clearList){
  var E = REACH_E[team]; if(!REACH[team]) return;
  if(!REACH_CLR[team]) REACH_CLR[team] = {};
  for(var id in E){
    var src = REACH_SRC[team][id], cl = clearList;
    if(!REACH_CLR[team][id]) REACH_CLR[team][id] = new Float64Array(E[id].length).fill(-1e9);
    // зона, где его только что видели / слышали, «пусто» не закрывает (большую зону свой может «видеть» и не видя его)
    if(src){ E[id] = reachFrom(src.zi, src.t); REACH_CLR[team][id].fill(-1e9); delete REACH_SRC[team][id]; cl = clearList.filter(function(cz){ return cz[0] !== src.zi; }); }
    reachStepOne(E[id], cl, REACH_CLR[team][id]);
  }
  reachMin(team);
}
// один фронт: зоны, куда свои смотрят и там пусто, закрываются; закрытые пересчитываются от открытых
function reachStepOne(R, clearList, clearAt){
  clearList.forEach(function(cz){ if(cz[1] >= 0.5){ R[cz[0]] = Math.max(R[cz[0]], tick + BELIEF_STEP + 1); if(clearAt) clearAt[cz[0]] = tick; } });
  // (фото) раньше "куда враг мог успеть" считалось один раз от спавна по
  // свободной карте — и зоны за живым мидером считались достижимыми, хотя
  // пройти туда можно только через него. Теперь каждый шаг: закрытые зоны
  // пересчитываются от открытых, а зона, которую держит/видит свой, — стена:
  // через неё путь не идёт, пока её не "откроет" контакт или уход своего
  var n = R.length, fixed = new Uint8Array(n), D = new Float64Array(n);
  clearList.forEach(function(cz){ if(cz[1] >= 0.5) fixed[cz[0]] = 1; });
  for(var i0=0;i0<n;i0++) D[i0] = (R[i0] <= tick || fixed[i0]) ? R[i0] : Infinity;
  var done = new Uint8Array(n);
  for(var it0=0; it0<n; it0++){
    var u = -1, bd = Infinity;
    for(var i1=0;i1<n;i1++) if(!done[i1] && D[i1] < bd){ bd = D[i1]; u = i1; }
    if(u < 0) break; done[u] = 1;
    if(fixed[u] && R[u] > tick) continue; // держат свои — дальше через неё не пройти
    var nbu = BZ.nbr[u], cu = BZ.cent[u], zu = ZONE_Z[BZ.ids[u]] || 0; if(!cu) continue;
    var et = BZ._edgeTicks || (BZ._edgeTicks = {});
    for(var k0=0;k0<nbu.length;k0++){ var v = nbu[k0], cv = BZ.cent[v]; if(!cv || done[v] || fixed[v] || R[v] <= tick) continue;
      var ek = u + "|" + v, dt = et[ek];
      if(dt == null){
        var zv = ZONE_Z[BZ.ids[v]] || 0;
        if(typeof evalTravel === "function"){
          var tr = evalTravel({x: cu.x, y: cu.y, z: zu}, {x: cv.x, y: cv.y, z: zv}, {noWeapon: true, path: false, targetZ: zv});
          dt = tr && Number.isFinite(tr.sec) ? tr.sec * TICK_HZ : null;
        }
        if(dt == null){
          var dz = Math.abs(zu - zv);
          dt = (DM.hypot(cu.x-cv.x, cu.y-cv.y) + (dz > 40 ? dz * 0.5 : 0)) / Math.max(1, SPEED) * TICK_HZ;
        }
        et[ek] = dt;
      }
      var clrV = clearAt ? clearAt[v] : -1e9;
      var baseT = D[u] > clrV ? D[u] : clrV;
      var tv = baseT + dt; if(tv < D[v]) D[v] = tv; }
  }
  for(var i2=0;i2<n;i2++) if(R[i2] > tick && !fixed[i2]) R[i2] = D[i2];
}
function beliefMassNear(team, eid, x, y, r, z){
  var P = belief[team] && belief[team][eid]; if(!P) return 0;
  var t = 0, z0 = bzOf(x, y, false, z), sameFlTol = typeof FLOOR_HEAD === "number" ? FLOOR_HEAD * 1.5 : 108;
  for(var i=0;i<P.length;i++){
    if(!P[i]) continue;
    if(z != null && i !== z0){
      var iz = ZONE_Z[BZ.ids[i]];
      if(iz != null && !(typeof navSameFloorZ === "function" ? navSameFloorZ(iz, z, sameFlTol) : Math.abs(iz - z) <= sameFlTol)) continue;
    }
    var c = BZ.cent[i];
    if(i === z0 || (c && DM.hypot(c.x-x, c.y-y) <= r)) t += P[i];
  }
  return t;
}
