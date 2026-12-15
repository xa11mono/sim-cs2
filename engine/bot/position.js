// [хозяева: holdCands, holdGroup, holdSpot, posPickName, posPref, posTick] ======================= (v246) ГДЕ ВСТАТЬ: СВОЙ ПОЧЕРК, ОРУЖИЕ, ПРОШЛЫЙ РАУНД =======================
// Одно место на «насколько этому игроку подходит эта позиция из демок» (0..1), его читают выбор места
// «держать район» (holdSpot) и выбор позиции CT по названию (posPickName). Всё из демок, ничего не придумано:
//  • почерк — доля позиции у реального игрока, которым играет бот (ник = ник в демках);
//  • оружие — доля позиции у про с тем же оружием в руках (AWP / винтовка / ПП / пистолет);
//    почерк и оружие — поровну (проектное число: «поровну»); нет записей игрока — только оружие;
//  • прошлый раунд — встал на позицию, погиб на ней или раунд проигран: вес позиции × во столько раз,
//    во сколько про реже возвращаются на неё после такого раунда (KNOW_POSITIONS.repeat).
// Только до планта (позиции демок — до планта); после планта — как было (тепловая карта v166).
var POSPREF = {cache: {}};
function posWeaponClass(b){
  var k = b.primary || (b.weapon && b.weapon.key) || "";
  if(k === "AWP" || k === "SSG") return "awp";
  if(/^(AK|M4|M4S|GALIL|FAMAS|AUG|SG)$/.test(k)) return "rifle";
  if(/^(MAC10|MP9|MP7|UMP|P90)$/.test(k)) return "smg";
  return "pistol";
}
// (док 6, п.4, владелец 28.10: «ПП — сильный разброс и скорострельность, должен стоять в упор к врагам: выход на A — не на Ticket, а у рампы, на 90»)
// дальность оружия — с какого расстояния CT убивают этим классом (75-й процентиль, м; демки Mirage, tools/measure/pro_checks.py: ПП 272 убийства,
// пистолет 856, винтовка 4124). Место, откуда до врага дальше дальности своего оружия, стоит меньше — во столько раз, во сколько его дальность меньше
// нужной (относительно винтовки: у винтовок и AWP — 1, как было)
// (v558, В76 ч.3, владелец 11.11: «оружие меняет игру игрока — на какой дистанции он ищет бой») дистанция — по каждому оружию, а не по классу:
// убийства этим оружием у про (демки Ancient, 92 демки, player_death.distance, м: медиана / 75-й процентиль; оружие с < 40 убийствами — по
// классу). Было (док 6): три класса по убийствам CT на Mirage (ПП 16,1, пистолет 21,1, винтовка 25,6 м — 75-й процентиль)
var WPN_KILL_M = {AK:[15.7, 21.4], M4S:[16.5, 22.0], M4:[15.8, 21.3], AWP:[22.3, 28.7], GALIL:[15.5, 21.9], FAMAS:[16.5, 21.7], GLOCK:[12.6, 18.3],
  USP:[14.1, 21.1], P250:[14.1, 19.0], DEAGLE:[18.4, 24.4], TEC9:[10.5, 14.8], FIVE7:[9.3, 14.3], ELITE:[10.6, 15.7], MP9:[11.0, 15.8], MAC10:[11.9, 16.6], MP7:[12.2, 16.3]};
var WPN_KILL_CLASS = {awp: WPN_KILL_M.AWP, rifle: WPN_KILL_M.AK, smg: WPN_KILL_M.MP9, pistol: WPN_KILL_M.GLOCK};
// [медиана, 75 %] в ед. карты для оружия в руках (основное, если есть)
function wpnKillDist(b){ var k = b.primary || (b.weapon && b.weapon.key) || "", M = WPN_KILL_M[k] || WPN_KILL_CLASS[posWeaponClass(b)], s = 39.37/PX_UNITS;
  return [M[0]*s, M[1]*s]; }
// место, откуда до врага дальше дальности (75 %) своего оружия, стоит меньше — во столько раз, во сколько его дальность меньше дальности
// винтовки (у оружия не короче АК — 1)
function wpnRangeFit(b, d){
  var R = wpnKillDist(b)[1], Rr = WPN_KILL_M.AK[1]*39.37/PX_UNITS; if(R >= Rr) return 1;
  if(d <= R) return 1;
  var minFit = posWeaponClass(b) === "smg" ? 0.28 : 0.35;
  return Math.max(minFit, (R / d) * (R / Rr));
}
function posTable(side, who, wc){
  var key = side + "|" + who + "|" + wc; if(POSPREF.cache[key]) return POSPREF.cache[key];
  var P = KNOW_POSITIONS.points.filter(function(q){ return q.side === side; }), NP = 0, NW = 0, raw = {}, mx = 0;
  P.forEach(function(q){ NP += (q.byP && q.byP[who]) || 0; NW += (q.byW && q.byW[wc]) || 0; });
  P.forEach(function(q){
    var sP = NP ? ((q.byP && q.byP[who]) || 0)/NP : 0, sW = NW ? ((q.byW && q.byW[wc]) || 0)/NW : 0;
    var v = NP ? 0.5*sP + 0.5*sW : sW; raw[q.id] = v; if(v > mx) mx = v;
  });
  for(var id in raw) raw[id] = mx > 0 ? raw[id]/mx : 0;
  return POSPREF.cache[key] = raw;
}
// позиция демок под точкой (ближайшая своей стороны в пределах её разброса)
function posAt(side, x, y){
  var ck = side + (x>>2) + "," + (y>>2), C = POSPREF.at || (POSPREF.at = {});   // кэш по клетке 4 px (геометрия не меняется)
  if(ck in C) return C[ck];
  var best = null, bd = Infinity;
  KNOW_POSITIONS.points.forEach(function(q){ if(q.side !== side) return; var d = DM.hypot(q.x-x, q.y-y);
    if(d <= Math.max(q.spread || 0, 40) && d < bd){ bd = d; best = q; } });
  return C[ck] = best;
}
// (v249) с кем в паре: насколько чаще про стоят на q, когда тиммейт стоит на p, чем случайно (lift по демкам:
// раундов вместе × всего раундов / (раундов на q × раундов на p)); берётся лучший из тиммейтов. Нет тиммейтов
// на позициях демок — 1 (ничего не меняет)
function posPairLift(b, q){
  if(!q.n) return 1;
  var best = null, N = KNOW_POSITIONS.rounds;
  bots.forEach(function(m){
    if(m === b || !m.alive || m.team !== b.team) return;
    var pt = m.post ? {x: m.post.x, y: m.post.y} : {x: m.x, y: m.y}, p = posAt(m.team, pt.x, pt.y);
    if(!p || p.id === q.id || !p.n) return;
    var t = (q.w && q.w[p.id]) || 0, L = t*N/(q.n*p.n);
    if(best === null || L > best) best = L;
  });
  return best === null ? 1 : best;
}
function posPref(b, q, noPair){
  if(!q) return 0;
  var v = posTable(b.team, nick(b.id), posWeaponClass(b))[q.id] || 0;
  if(!noPair && !(bomb && bomb.state === "planted")) v *= posPairLift(b, q);
  var M = b._posMem, R = KNOW_POSITIONS.repeat;
  if(M && M.pid === q.id && M.round === roundNum - 1 && M.half === posHalf() && R && R.ok[0] > 0){
    if(M.res === "died") v *= R.died[0]/R.ok[0];
    else if(M.res === "lost") v *= R.lost[0]/R.ok[0];
  }
  return v;
}
function posHalf(){ return matchNum + ":" + (roundNum <= HALF_ROUNDS ? 0 : roundNum <= regRounds() ? 1 : 2 + Math.floor((roundNum - regRounds() - 1)/6)); }
// где бот стоял в этом раунде до планта (стоит: медленнее 10 ед./с, как стоянка в демках) — время по позициям
function posTick(){
  if(roundState !== "live" || tick % 16 || (bomb && bomb.state === "planted")) return;
  bots.forEach(function(b){
    if(!b.alive || (b.curSpeed||0) >= 10) return;
    var q = posAt(b.team, b.x, b.y); if(!q) return;
    if(!b._posT || b._posT.round !== roundNum) b._posT = {round: roundNum, t: {}};
    b._posT.t[q.id] = (b._posT.t[q.id] || 0) + 16;
  });
}
// конец раунда: где стоял дольше всего (не меньше 2 с — как стоянка в демках), погиб ли там, выиграли ли — память
function posRoundEnd(winner){
  bots.forEach(function(b){
    var T = b._posT, H = null; b._posMem = null;
    if(T && T.round === roundNum){ var bt = 2*TICK_HZ - 1; for(var id in T.t) if(T.t[id] > bt){ bt = T.t[id]; H = {pid: id}; } }
    if(!H) return;
    var q = KNOW_POSITIONS.points.filter(function(z){ return z.id === H.pid; })[0]; if(!q) return;
    var died = !b.alive && DM.hypot(b.x-q.x, b.y-q.y) <= 60;   // 60 ед. карты — как «погиб у точки» в positions_bake.py
    b._posMem = {round: roundNum, half: posHalf(), pid: H.pid, res: died ? "died" : (winner === b.team ? "ok" : "lost")};
  });
}
// выбор позиции CT по названию зоны: вес названия — лучшая позиция демок в зонах с этим названием для этого бота
// (аудит 11.10) выбор места по названиям — один раз на раунд (как и задумано: «каждый раунд — одна из них»). Вес места
// зависит от того, где стоят тиммейты (posPairLift), а их места — от этого выбора: пересчёт каждый тик давал качели —
// опорник и ротатор менялись точками каждый тик (матч 3, тик 78346: CT0 и CT3, по 106 смен поста за 1,7 с, оба стояли)
var PPN = {key: null, v: {}};
// (v411, Б5з, владелец 22.10: «kyousuke на CT играет мид в Short, Catwalk, а не окно; NiKo часто у Connector») места игрока на этой
// стороне карты по его демкам: зона → доля его времени там (q.byP — время игрока на позиции). Пусто — демок игрока на карте нет
function posOwnZones(side, who){
  var C = POSPREF.own || (POSPREF.own = {}), key = side + "|" + who; if(C[key]) return C[key];
  var N = 0, by = {};
  KNOW_POSITIONS.points.forEach(function(q){ if(q.side !== side || !q.byP || !q.byP[who]) return; if(q.zid === undefined) q.zid = zoneIdAt(q.x, q.y) || null;
    var nm = q.zid ? zoneUserName(q.zid) : null; if(!nm) return; N += q.byP[who]; by[nm] = (by[nm] || 0) + q.byP[who]; });
  return C[key] = Object.keys(by).map(function(nm){ return {name: nm, share: by[nm]/N}; }).sort(function(a, c){ return c.share - a.share; });
}
// места роли + свои места игрока по демкам этой карты (доля времени выше средней по его местам); демок нет — места роли как есть
// (v425, владелец 25.10, Mirage м1 р6: расстановка 3-1-1, а на A один) сторона места CT: A / B / мид — по спискам мест сайтов набора карты
// (tactics.pos), иначе — к чему ближе точка зоны (сайт A, сайт B, мид CT)
var POS_SIDE = {};
function posSideOf(nm){
  if(POS_SIDE[nm] !== undefined) return POS_SIDE[nm];
  // (v433, М167, владелец: «kyousuke играет окно, а не шорт») сторона места — где его держат CT (ctHold A / B / мид); в нескольких списках
  // или ни в одном — к чему ближе (центр сайта / мид CT). Раньше первыми шли списки A и B целиком, с местами ретейка (ctRetake): Short и
  // Connector — места ретейка B и A — становились «B» и «A», хотя держат их с мида (Short в 283 ед. от мида, в 521 от B); Underpath
  // (держат и с B, и с мида) — «B». Мидеру kyousuke его место из демок Short (16 % раундов) отсекалось как чужая сторона
  var hold = ["A","B","M"].filter(function(k){ return (POS[k] && POS[k].ctHold || []).indexOf(nm) >= 0; });
  var s = hold.length === 1 ? hold[0] : null;
  if(!s){ var p = zonePoint(nm, GEO.ctMid), cs = hold.length ? hold : ["A","B","M"], ref = {A: SITES.A, B: SITES.B, M: GEO.ctMid};
    if(p){ var c = cs.map(function(k){ return {k: k, d: DM.hypot(p.x-ref[k].x, p.y-ref[k].y)}; }).sort(function(a, d){ return a.d - d.d; }); s = c[0].k; } }
  if(s) POS_SIDE[nm] = s;   // нет точки зоны (ещё не готовы при загрузке) — не запоминается
  return s;
}
// места роли + свои места игрока по демкам (доля выше средней по его местам) — только на стороне слота расстановки: сторону задаёт
// расстановка, привычка игрока — точку внутри стороны. (v425) раньше свои места брались со всей карты и по весу перебивали места роли:
// в 3-1-1 ротатор TeSeS вставал на A в 44 % раундов (Van — его место из демок), мидер kyousuke — на B в 69 %; на A в среднем 1,6 из 3
function posNamesOwn(b, names){
  var own = posOwnZones(b.team, nick(b.id)), out = names.slice(), sides = {};
  names.forEach(function(nm){ var s = posSideOf(nm); if(s) sides[s] = (sides[s]||0) + 1; });
  var side = Object.keys(sides).sort(function(a, c){ return sides[c] - sides[a]; })[0];
  own.forEach(function(o){ if(o.share >= 1/own.length && out.indexOf(o.name) < 0 && zonesByName(o.name).length && (!side || posSideOf(o.name) === side)) out.push(o.name); });
  return out;
}
// (v583a, Д18, владелец 17.11: «0,7–1,2 с разницы спавна сильно влияют на тайминги»; разбор другой нейронки — «спавн меняет исполнителя
// ранней задачи, а не роль») ранняя зона (MAP.spawnearly — у про первый приход ≤ 10 с, tools/map/spawn_early_bake.py): вес места умножается
// на множитель про для моего места спавна среди своих по времени пути до зоны (1 — ближе всех). Пример Mirage, CT на Window: 1,59 / 1,16 /
// 0,95 / 0,53 / 0,77 (AWP с ближайшего спавна выходит в 86 % раундов, с 5-го — в 12 %). Только в начале раунда (SPAWN_EARLY_WIN — пока
// все со спавна); места и роли остаются — меняется, кто из тех, кому зона по роли, её возьмёт. Ранги — раз на раунд и зону (SPN)
var SPAWN_EARLY_WIN = 6, SPN = {key: null, v: {}};
function spawnEarlyK(b, nm){
  var E = MAP.spawnearly && MAP.spawnearly[b.team]; if(!E) return 1;
  var z = E[nm]; if(!z){ var nn = normZoneName(nm); for(var k in E) if(normZoneName(k) === nn){ z = E[k]; break; } }
  if(!z || !z.k || simTime - roundStartTime > SPAWN_EARLY_WIN) return 1;
  var rk = matchNum + ":" + roundNum; if(SPN.key !== rk){ SPN.key = rk; SPN.v = {}; }
  var ck = b.team + "|" + nm;
  if(!SPN.v[ck]){ var p = zonePoint(nm, b); if(!p) return 1;
    SPN.v[ck] = bots.filter(function(o){ return o.alive && o.team === b.team; }).map(function(o){ return {id: o.id, t: pathLenTo(o, p.x, p.y)}; })
      .sort(function(a, c){ return a.t - c.t; }).map(function(o){ return o.id; }); }
  var i = SPN.v[ck].indexOf(b.id); return i < 0 ? 1 : (z.k[Math.min(i, z.k.length-1)] || 1);
}
function posPickName(b, names, seed){
  if(!b || (bomb && bomb.state === "planted")) return proPick("CT", names, seed);
  var rk = matchNum + ":" + roundNum; if(PPN.key !== rk || tick < PPN.t){ PPN.key = rk; PPN.v = {}; } PPN.t = tick;   // тик назад — матч начат заново
  var ck = b.id + "|" + seed + "|" + names.join(",");
  if(PPN.v[ck] !== undefined) return PPN.v[ck];
  // (v411, Б5з; правило владельца 22.10 «места — по демкам этой карты») есть демки игрока на этой стороне карты — вес места = доля его
  // времени там (posOwnZones); раньше — самая похожая одна позиция по почерку + оружию (posPref), у всех с винтовкой Window ≈ 1, и kyousuke
  // стоял в Window 8 раундов из 12 (в демках — 8 % времени). Демок нет — как раньше
  var own = posOwnZones(b.team, nick(b.id)), ownBy = {}; own.forEach(function(o){ ownBy[normZoneName(o.name)] = o.share; });
  // (док 6) с ПП / пистолетом место дальше от подхода T, чем дальность оружия, — реже (wpnRangeFit; подходы T — GEO: входы A, B и мид T)
  var TE = b.team === "CT" ? [GEO.A && GEO.A.tEntry, GEO.B && GEO.B.tEntry, GEO.tMid].filter(Boolean) : [];
  var fitOf = function(nm){ if(!TE.length) return 1; var p = zonePoint(nm, GEO.ctMid); if(!p) return 1;
    return wpnRangeFit(b, Math.min.apply(null, TE.map(function(e){ return DM.hypot(e.x-p.x, e.y-p.y); }))); };
  var w = names.map(function(nm){
    if(own.length) return (BAL.proFloor*0.1 + (ownBy[normZoneName(nm)] || 0))*fitOf(nm);
    var ids = zonesByName(nm), best = 0;
    KNOW_POSITIONS.points.forEach(function(q){ if(q.side !== b.team) return; if(q.zid === undefined) q.zid = zoneIdAt(q.x, q.y) || null;
      if(q.zid && ids.indexOf(q.zid) >= 0) best = Math.max(best, posPref(b, q)); });
    return (BAL.proFloor + best)*fitOf(nm); });
  w = w.map(function(v, i){ return v*spawnEarlyK(b, names[i]); });   // (v583a, Д18) ранняя зона — кто ближе спавном, тот туда чаще
  var tot = w.reduce(function(a, v){ return a+v; }, 0), r = hashRand(seed)*tot, pick = w.length-1;
  for(var i=0;i<w.length;i++){ r -= w[i]; if(r <= 0){ pick = i; break; } }
  return (PPN.v[ck] = pick);
}

// =====================================================================
// (v145) ЗАДАЧА "ДЕРЖАТЬ РАЙОН" + ОДНА ОЦЕНКА ПОЗИЦИИ.
// Вместо того чтобы каждая ситуация (клатч, пост-плант, опорник...) выбирала
// точку по своим правилам, задача говорит только ЧТО держать (центр, радиус,
// что обязательно видеть), а точку выбирает одна функция по общим критериям:
//  + видеть главный вход, откуда вероятнее всего придут (по карте вероятностей);
//  − каждый ДОПОЛНИТЕЛЬНЫЙ открытый вход (с учётом его опасности) —
//    "встать под один вход, максимум два";
//  − засвеченная точка (отсюда только что стрелял, тут убили своего);
//  − стоять кучей с тиммейтом; + кроссфаер (тот же вход под другим углом);
//  − долго идти; − далеко от цели; + инерция (не бегать между равными точками).
// =====================================================================
var HOLD = {
  seeMain: 3.0,     // вес "вижу главный вход" (× его доля опасности)
  extraOpen: 1.6,   // штраф за каждый лишний открытый вход (× его доля)
  staticOpen: 0.25, // штраф за открытые направления со стороны врага (статично, по карте)
  burned: 1.5, burnR: 160, burnSec: 8,   // засвеченная точка
  stackR: 110, stack: 1.2,               // двое в одной точке — один пик забирает обоих
  cross: 0.8,       // кроссфаер: тот же главный вход под углом 50–120°
  uncov: 0.3,       // (v518c) вход «опасный»: ≥ этой доли главного — пока его никто не держит, второй на тот же главный вход — штраф (проектное)
  travel: 0.6,      // штраф за путь, на 1000px
  objDist: 0.3,     // штраф за удалённость от цели (на весь радиус)
  pro: 1.2,         // бонус точке, где обычно стоят про (0..1 из демок)
  keep: 0.35,       // бонус текущей точке
  reeval: 128,      // тиков между пересчётами (2с), раньше — если сменился главный вход
  minW: 0.02,       // вход с опасностью ниже — не учитываем
  anyW: 0.5         // (v520) T.anyFrom: базовый вес каждого входа — неизвестный враг может прийти любым (проектное число)
};
var HOLD_CANDS = {};
function holdCands(center, rMin, rMax, team){
  var k = team+"|"+Math.round(center.x/20)+","+Math.round(center.y/20)+"|"+rMin+"|"+rMax;
  if(HOLD_CANDS[k]) return HOLD_CANDS[k];
  var out = [];
  // (v240) места, где стояли про (88 демок, KNOW_POSITIONS) — варианты, которые можно занять, не обязательные:
  // идут в общий список, выбирает та же оценка (вход, лишние углы, кроссфаер, путь…)
  KNOW_POSITIONS.points.forEach(function(P){
    if(P.side !== team) return;
    P.spots.concat([[P.x, P.y]]).forEach(function(q){
      var d = DM.hypot(q[0]-center.x, q[1]-center.y);
      if(d < rMin || d > rMax || insideSolidWall(q[0], q[1])) return;
      if(out.some(function(c){ return DM.hypot(c.x-q[0], c.y-q[1]) < 12; })) return;
      var zq = typeof navOnlyZ === "function" ? navOnlyZ(q[0], q[1]) : 0;
      out.push({x:q[0], y:q[1], z:zq, d:d, pro:true});
    });
  });
  NAVAREAS.forEach(function(z){
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z), d = DM.hypot(c.x-center.x, c.y-center.y);
    if(d < rMin || d > rMax || insideSolidWall(c.x, c.y)) return;
    if(out.some(function(q){ return DM.hypot(q.x-c.x, q.y-c.y) < 24; })) return;   // прореживание
    var zc = typeof navFloorZ === "function" ? navFloorZ(z, c.x, c.y) : 0;
    out.push({x:c.x, y:c.y, z:zc, d:d});
  });
  HOLD_CANDS[k] = out; return out;
}
// T: {key, center, rArea, rMin, rMax, must:[pt], mates:[{pt, see}]}
function holdSpot(b, T){
  var team = b.team, center = T.center;
  // (v520, отметка владельца 09.11 м200 р2: после планта трое T пошли держать Hole — знание о единственном живом CT далеко, веса входов ~0,
  // остался один вход по шуму; владелец: «последний может выйти откуда угодно — с Ramp, с Palace, с Connector; занимают позиции, откуда видна
  // бомба, держат в голове, откуда ждать») T.anyFrom — неизвестный враг может прийти любым входом: каждому входу базовый вес HOLD.anyW
  // (проектное число), знание команды добавляется сверху
  var E = threatEntrances(team, center, T.rArea || 280);
  if(T.anyFrom) E.forEach(function(e){ e.w += HOLD.anyW; });
  E = E.filter(function(e){ return e.w > HOLD.minW; });
  var wmax = E.length ? E[0].w : 1;
  E.forEach(function(e){ e.wn = e.w / wmax; });
  var cands = holdCands(center, T.rMin || 0, T.rMax || 340, team);
  var mustPts = T.must || [];
  // (v518c) опасные входы, которые ещё никто из своих в этой группе не держит
  var uncov = E.filter(function(e){ return e.wn >= HOLD.uncov && !(T.mates||[]).some(function(m){ return m.see && DM.hypot(m.see.pt.x-e.pt.x, m.see.pt.y-e.pt.y) < 60; }); });
  var eval1 = function(c, useMust){
    // (v530, отметка владельца 10.11 «у всех постплант в одной зоне — повтор уже исправлявшейся ошибки»: троим выдана одна точка, 355,647) место,
    // которое в этой группе уже занял свой (ближе «личного места» SPOT_PERSONAL — граница из демок), — не вариант: двое в одной точке не стоят.
    // Раньше это был только штраф (HOLD.stack), и когда точек с видом на бомбу мало, лучшая всё равно побеждала у всех
    // (v570, владелец 12.11: «на пост-планте до сих пор стоят кучно» — точки 81 ед. друг от друга, обе на бомбу) сначала — не ближе «своей
    // линии» OWN_LINE_GAP (task): одно место можно держать вдвоём, но с разных позиций, а не плечом к плечу; нет таких — личное место, как было
    if((T.mates||[]).some(function(m){ return DM.hypot(m.pt.x-c.x, m.pt.y-c.y) < (T.gap || SPOT_PERSONAL); })) return null;
    if(useMust && !mustPts.every(function(m){ var mz = m.z != null ? m.z : navOnlyZ(m.x, m.y); return hasLOS(c.x, c.y, m.x, m.y, c.z, mz); })) return null;
    var main = 0, mainE = null, open = 0;
    E.forEach(function(e){ var ez = e.pt.z != null ? e.pt.z : navOnlyZ(e.pt.x, e.pt.y); if(!hasLOS(c.x, c.y, e.pt.x, e.pt.y, c.z, ez)) return; var v = e.wn; open += v; if(v > main){ main = v; mainE = e; } });
    var s = HOLD.seeMain*main*(mainE ? wpnRangeFit(b, DM.hypot(c.x-mainE.pt.x, c.y-mainE.pt.y)) : 1) - HOLD.extraOpen*(open - main), why = [];   // (док 6) вход дальше дальности оружия — виден, но держать его хуже
    var ex = spotExposure(team, c.x, c.y); if(ex > 1) s -= HOLD.staticOpen*(ex - 1);
    if(tick - (b.lastShotTick||-1e9) < HOLD.burnSec*TICK_HZ && DM.hypot(c.x-b.x, c.y-b.y) < HOLD.burnR){ s -= HOLD.burned; why.push("засвечен"); }
    if(intelDeathsNear(team, c.x, c.y, HOLD.burnR, 10*TICK_HZ) > 0){ s -= HOLD.burned; why.push("тут убили своего"); }
    (T.mates||[]).forEach(function(m){
      var dm = DM.hypot(m.pt.x-c.x, m.pt.y-c.y);
      if(dm < HOLD.stackR) s -= HOLD.stack;
      // (v518c, пак 09.11 п.8; Р-21: «держу бомбу, смотрю Hole» ×3) тот же главный вход, а другой опасный вход (≥ HOLD.uncov доли главного) никто
      // из своих не держит — штраф, а не бонус кроссфайра: сначала закрыть входы, потом кроссфайр на один
      else if(mainE && m.see && DM.hypot(m.see.pt.x-mainE.pt.x, m.see.pt.y-mainE.pt.y) < 60 && uncov.length) s -= HOLD.cross;
      else if(mainE && m.see && DM.hypot(m.see.pt.x-mainE.pt.x, m.see.pt.y-mainE.pt.y) < 60 && dm > 90){
        var a1 = DM.atan2(c.y-mainE.pt.y, c.x-mainE.pt.x), a2 = DM.atan2(m.pt.y-mainE.pt.y, m.pt.x-mainE.pt.x);
        var da = _angOff(a1, a2); if(da > 0.87 && da < 2.1) s += HOLD.cross; else if(da > 0.5) s += HOLD.cross*0.4;
      }
    });
    // (v246) где этот игрок с этим оружием обычно стоит (и не туда, где только что не сработало); после планта — тепловая карта
    if(!(bomb && bomb.state === "planted")){ var qp = c.pos !== undefined ? c.pos : (c.pos = posAt(team, c.x, c.y)); s += HOLD.pro * posPref(b, qp); }
    else s += HOLD.pro * proAt(team, c.x, c.y);
    s -= HOLD.travel * DM.hypot(c.x-b.x, c.y-b.y)*1.2/1000;
    s -= HOLD.objDist * c.d / (T.rMax || 340);
    if(b._hTask && b._hTask.key === T.key && DM.hypot(c.x-b._hTask.pt.x, c.y-b._hTask.pt.y) < 40) s += HOLD.keep;
    return {pt:{x:c.x, y:c.y, z:c.z}, s:s, main:mainE, open:open, why:why};
  };
  var best = null, best2 = null;
  [true, false].some(function(useMust){
    cands.forEach(function(c){
      var r = eval1(c, useMust);
      if(!r) return;
      if(!best || r.s > best.s){ best2 = best; best = r; }
      else if(!best2 || r.s > best2.s){ best2 = r; }
    });
    return !!best;
  });
  if(!best) return null;
  best.look = best.main ? best.main.pt : (E[0] ? E[0].pt : center);
  if(best.look && typeof postSpotValid3D === "function" && typeof postViewPoint === "function" && !postSpotValid3D(best.pt, best.look, best.pt.z)){
    var pvH = postViewPoint(best.pt, best.look);
    if(pvH) best.pt = pvH;
    else if(best2){
      best2.look = best2.main ? best2.main.pt : (E[0] ? E[0].pt : center);
      var pvH2 = best2.look ? (postSpotValid3D(best2.pt, best2.look, best2.pt.z) ? best2.pt : postViewPoint(best2.pt, best2.look)) : null;
      if(pvH2){ best = best2; best.pt = pvH2; }
    }
  }
  best.E = E;
  return best;
}
// раздать задачу "держать район" группе: по очереди, каждый учитывает уже выбранные точки тиммейтов
// (v583a, Д14, владелец 17.11: «постплент — от того, куда поставили бомбу; взгляд в стену не отбрасывать — доджат флешку; вдвоём на одной
// позиции — можно, кроссфайр; выбор — умный, не рандомный») места T после планта из демок про (MAP.postplant, tools/map/postplant_pairs_bake.py):
// зона бомбы — ближайшая к бомбе того же сайта (≤ PP_ZONE_R); места — где про стояли при такой бомбе (доля раундов), (взгляд — по дележу команды, 270).
// Раздача — один раз за раунд, жадно по лучшей паре «бот — место»: вес = доля про × успеет дойти (опоздание к приходу про —
// exp(−опоздание / PP_LATE)) × занятость (второй на то же место — доля «вдвоём» у про; тот же угол рядом — PP_DUP, дубль, не кроссфайр).
// Смена — только по событию (нет назначения — новый в группе; место осталось за ним до конца раунда); пересмотра по таймеру нет.
// Нет зоны бомбы в данных — null; кому места не досталось — список (им держать район вокруг бомбы, holdGroup). PP_ZONE_R, PP_LATE, PP_DUP — проектные числа
var PP_ZONE_R = 150, PP_LATE = 5, PP_DUP = 0.3, PP_LOOK_D = 300, PP_SIDE = 0.52, PP_SIDE_K = 0.3;   // PP_SIDE (30°), PP_SIDE_K — проектные числа (18.11)
function ppProZone(bp, site){
  var best = null, bd = PP_ZONE_R;
  ((MAP.postplant && MAP.postplant.plants) || []).forEach(function(z){ if(z.site !== site || !z.spots || z.spots.length < 2) return;
    var d = DM.hypot(z.x-bp.x, z.y-bp.y); if(d < bd){ bd = d; best = z; } });
  return best;
}
// (v583a, Д16, владелец 17.11: «может чуть выйти левее, к Drop, посмотреть Short, никто ли не пришёл — живее») после планта зона с угрозой
// (знание команды: beliefZoneKnown, с гипотезой «CT идёт на ретейк», 220) — её вход к бомбе (PP_ENTRY по пути), который никто из своих не видит
// (не смотрит туда — mateWatches, и с мест её не видно) — ближайший T, у кого рядом (≤ PP_CHK_R) есть точка, откуда она видна, выходит туда,
// смотрит (угол поручен) и возвращается на место (всего PP_CHK_DUR); тот же T — не чаще PP_CHK_EVERY. Числа — проектные
var PP_CHK_MIN = 0.12, PP_CHK_R = 90, PP_CHK_DUR = 3, PP_CHK_EVERY = 6, PP_ENTRY = 300;
function ppCheckStep(members, bp){
  if(tick % 32) return;
  // угроза — не сама зона (она далеко, от бомбы не видна), а место, где враг из неё войдёт к бомбе: точка его пути за PP_ENTRY до бомбы;
  // одинаковые входы (ближе 120 px) складываются
  var Zs = [];
  BZ.cent.forEach(function(c, j){ if(!c) return; var w = beliefZoneKnown("T", j); if(w < 0.03) return;
    var P = pathPts(c.x, c.y, bp.x, bp.y); if(!P || P.length < 2) return;
    var e = null, acc = 0; for(var i = P.length-1; i > 0; i--){ var sl = DM.hypot(P[i][0]-P[i-1][0], P[i][1]-P[i-1][1]); if(acc + sl >= PP_ENTRY){ var q = (PP_ENTRY-acc)/(sl || 1); e = {x: P[i][0] + (P[i-1][0]-P[i][0])*q, y: P[i][1] + (P[i-1][1]-P[i][1])*q}; break; } acc += sl; }
    if(!e) return;
    var m = Zs.filter(function(z){ return DM.hypot(z.c.x-e.x, z.c.y-e.y) < 120; })[0];
    if(m) m.w += w; else Zs.push({j: "e" + Math.round(e.x/40) + "," + Math.round(e.y/40), c: e, w: w}); });
  Zs = Zs.filter(function(z){ return z.w >= PP_CHK_MIN; }).sort(function(a, c){ return c.w - a.w; });
  Zs.forEach(function(z){
    if(bots.some(function(o){ return o.alive && o.team === "T" && (mateWatches(o, z.c) || (o._ppChk && o._ppChk.j === z.j && tick - o._ppChk.t0 < PP_CHK_DUR*TICK_HZ)); })) return;
    if(members.some(function(o){ return o.post && hasVision(o.post.x, o.post.y, z.c.x, z.c.y); })) return;   // видно с места — повернётся сам (делёж)
    var best = null, bpt = null, bd = Infinity;
    members.forEach(function(o){ if(!o.atPost || !o.post || (o._ppChk && tick - o._ppChk.t0 < PP_CHK_EVERY*TICK_HZ)) return;
      var sp = pickSpots("ppchk" + z.j + o.id + Math.round(o.post.x) + "," + Math.round(o.post.y), {x: o.post.x, y: o.post.y}, 1, {team: "T", rMin: 16, rMax: PP_CHK_R, see: [z.c], minGap: 20})[0];
      if(!sp || !hasVision(sp.x, sp.y, z.c.x, z.c.y)) return;
      var d = DM.hypot(sp.x-o.x, sp.y-o.y); if(d < bd){ bd = d; best = o; bpt = sp; } });
    if(best){ best._ppChk = {j: z.j, pt: {x: bpt.x, y: bpt.y}, look: {x: z.c.x, y: z.c.y}, t0: tick};
      logEvent(best.id + ": после планта — шаг, посмотреть " + calloutName(z.c.x, z.c.y).replace(/^на /,"")); }
  });
}
function ppSpotFire(s, bp){
  var sz = s.z != null ? s.z : (bp && bp.z != null ? bp.z : 0);
  return typeof fires !== "undefined" && fires.some(function(f){
    return DM.hypot(f.x - s.x, f.y - s.y) < 140 && navSameFloorZ(sz, f.z, FLOOR_TIER_Z);
  });
}
function ppProGroup(members, bp, site, tag){
  var Z = ppProZone(bp, site); if(!Z) return null;
  if(!RMEM._ppM || RMEM._ppM !== matchNum){ RMEM._ppM = matchNum; RMEM._ppH = {}; }
  var zKey = site + ":" + Math.round(Z.x) + "," + Math.round(Z.y);
  var hist = RMEM._ppH[zKey] || (RMEM._ppH[zKey] = []);
  var key = roundNum + ":" + Math.round(Z.x) + "," + Math.round(Z.y);
  var taken = {}, chosen = [];
  members.forEach(function(b){
    var A = b._ppPro;
    if(A && A.key === key){
      var spCur = Z.spots[A.i];
      if(!spCur || ppSpotFire(spCur, bp)){ b._ppPro = null; return; }
      taken[A.i] = (taken[A.i] || 0) + 1; chosen.push(spCur);
    }
  });
  var free = members.filter(function(b){ return !(b._ppPro && b._ppPro.key === key); });
  var T = {};
  free.forEach(function(b){ T[b.id] = Z.spots.map(function(s){ return pathLenTo(b, s.x, s.y)/(SPEED*weaponSpeedMul(b)); }); });   // один раз на раздачу
  while(free.length){
    var bb = null, bi = -1, bs = -1;
    free.forEach(function(b){
      var wKey = b.primary || b.secondary, wCls = posWeaponClass(b), isSniper = wCls === "awp";
      var isClose = wCls === "smg" || (wCls === "pistol" && wKey !== "DEAGLE") || wpnKillDist(b)[1] < WPN_KILL_M.AK[1]*39.37/PX_UNITS*0.85;
      var bidH = 0; for(var hi = 0; hi < b.id.length; hi++) bidH = (bidH * 31 + b.id.charCodeAt(hi)) % 100003;
      Z.spots.forEach(function(s, i){
      if(ppSpotFire(s, bp)) return;
      var sc = s.share*DM.exp(-Math.max(0, T[b.id][i] - (s.tArr || 0))/PP_LATE);
      if(intelDeathsNear("T", s.x, s.y, 140, 8*TICK_HZ) > 0) sc *= 0.15;
      if(taken[i]) sc *= DM.pow(s.two || 0, taken[i]);
      // Штраф за повтор позиции в последних 3 раундах + соответствие дистанции оружию + воспроизводимый разброс (Mark 13)
      var rep = hist.filter(function(h){ return h.i === i && h.r !== roundNum && roundNum - h.r <= 3; }).length;
      if(rep > 0) sc *= DM.pow(0.45, rep);
      var dB = DM.hypot(s.x - Z.x, s.y - Z.y);
      if(isSniper) sc *= (dB >= 260 ? 1.35 : 0.72);
      else if(isClose) sc *= (dB <= 300 ? 1.28 : 0.80);
      var jv = hashRand(matchNum * 4099 + roundNum * 257 + i * 31 + bidH * 13);
      sc *= (0.72 + 0.56 * jv);
      var a0 = s.look && s.look[0] ? s.look[0][0] : null;
      if(a0 !== null && chosen.some(function(c){ return c !== s && DM.hypot(c.x-s.x, c.y-s.y) < 120 && c.look && c.look[0] && _angOff(c.look[0][0], a0) < 0.52; })) sc *= PP_DUP;
      // (отметка владельца 18.11, м5 р1: «все пошли в рампу — одной гранатой закроешь; лучше распределять, как на B — каждый своё») кто с кем
      // стоит у про (pair, демки): множитель — во сколько раз место чаще занято при уже выбранном, чем вообще; и разведение: место с той же
      // стороны от бомбы (направление от бомбы ближе PP_SIDE), что уже занятое, — ×PP_SIDE_K
      var bs0 = DM.atan2(s.y-Z.y, s.x-Z.x);
      chosen.forEach(function(c){ var j = Z.spots.indexOf(c); if(c === s || j < 0) return;
        if(c.pair && s.share > 0) sc *= Math.max(0.25, Math.min(2, ((c.pair[i] || 0) + 0.02)/s.share));
        if(_angOff(DM.atan2(c.y-Z.y, c.x-Z.x), bs0) < PP_SIDE) sc *= PP_SIDE_K; });
      if(sc > bs){ bs = sc; bb = b; bi = i; } });
    });
    if(!bb || bs <= 0) break;
    bb._ppPro = {key: key, i: bi}; taken[bi] = (taken[bi] || 0) + 1; chosen.push(Z.spots[bi]);
    hist.push({r: roundNum, i: bi}); if(hist.length > 12) hist.shift();
    free = free.filter(function(o){ return o !== bb; });
  }
  ppCheckStep(members, bp);
  members.forEach(function(b){ var A = b._ppPro; if(!A || A.key !== key){ return; }
    var C = b._ppChk; if(C && tick - C.t0 < PP_CHK_DUR*TICK_HZ){ if(intentProposeTask(b, C.pt, C.look, true, tag).ok && b.post && b.post.tag === tag){ b.post.ppAlt = 1; taskSetSetupLook(b.post, 1); b.post.lookMoving = 1; } return; }   // (этап B, М3) только свой пост
    var s = Z.spots[A.i], sz = navOnlyZ(s.x, s.y);
    var pickLookPt = function(ang){
      for(var dl of [PP_LOOK_D, 220, 160, 110, 75]){
        var lp = {x: s.x + DM.cos(ang)*dl, y: s.y + DM.sin(ang)*dl};
        if(hasLOS(s.x, s.y, lp.x, lp.y, sz)) return lp;
      }
      return null;
    };
    var lkA = (s.look && s.look[0] ? s.look[0][0] : DM.atan2(bp.y-s.y, bp.x-s.x));
    var ppLook = pickLookPt(lkA) || (s.look && s.look[1] ? pickLookPt(s.look[1][0]) : null) || pickLookPt(DM.atan2(bp.y-s.y, bp.x-s.x)) || {x: s.x + DM.cos(lkA)*PP_LOOK_D, y: s.y + DM.sin(lkA)*PP_LOOK_D};
    if(intentProposeTask(b, {x: s.x, y: s.y, z: s.z != null ? s.z : sz, pro: 1}, ppLook, true, tag).ok && b.post && b.post.tag === tag){
      b.post.ppAlt = 1;
      if(!A.logged){ A.logged = true; voiceLog("T", "pppro"+b.id+"_"+roundNum, b.id, "после планта встаю " + calloutName(s.x, s.y).replace(/^на /,"")); }
    }
    else if(!(b.post && b.post.tag === tag)) b._ppPro = null;
  });
  return members.filter(function(b){ return !(b._ppPro && b._ppPro.key === key); });   // кому места не досталось
}
function holdGroup(members, T, tag){
  var chosen = [];
  members.slice().sort(function(a, c){ return DM.hypot(a.x-T.center.x, a.y-T.center.y) - DM.hypot(c.x-T.center.x, c.y-T.center.y); })
  .forEach(function(b){
    var H = b._hTask, same = H && H.key === T.key && H.round === roundNum;
    // издалека точку не перевыбираем (иначе, пока идёт, "сколько идти" меняется
    // и он бегает между почти равными точками) — только если сменился главный вход
    var far = same && DM.hypot(b.x-T.center.x, b.y-T.center.y) > (T.rMax || 340) + 250;
    if(far && tick - H.t >= HOLD.reeval){ var E0 = threatEntrances(b.team, T.center, T.rArea || 280)[0];
      if(E0 && H.see && DM.hypot(E0.pt.x-H.see.pt.x, E0.pt.y-H.see.pt.y) < 60) H.t = tick; }
    var fresh = same && tick - H.t < HOLD.reeval;
    var newH = null, moved = false;
    if(!fresh){
      var mustNow = (T.mustFirst && chosen.length > 0) ? [] : T.must;
      var held = chosen.concat(members.filter(function(o){ var Ho = o._hTask; return o !== b && Ho && Ho.key === T.key && Ho.round === roundNum &&
        !chosen.some(function(c){ return DM.hypot(c.pt.x-Ho.pt.x, c.pt.y-Ho.pt.y) < 1; }); }).map(function(o){ return {pt:o._hTask.pt, see:o._hTask.see}; }));
      var hT = {key:T.key, center:T.center, rArea:T.rArea, rMin:T.rMin, rMax:(T.mustFirst && chosen.length > 0 && T.rMax2) || T.rMax, must:mustNow, mates:held, anyFrom:T.anyFrom, gap:OWN_LINE_GAP};
      var r = holdSpot(b, hT); if(!r){ hT.gap = SPOT_PERSONAL; r = holdSpot(b, hT); }
      if(r && same && H.pt && r.s < (H.s || 0) + Math.abs(H.s || 0)*0.15 + 0.01 && !chosen.some(function(c){ return DM.hypot(c.pt.x-H.pt.x, c.pt.y-H.pt.y) < 60; })){ H.t = tick; r = null; }
      if(r){
        moved = !H || H.key !== T.key || DM.hypot(r.pt.x-H.pt.x, r.pt.y-H.pt.y) > 40;
        newH = {key:T.key, round:roundNum, t:tick, pt:r.pt, look:r.look, see:r.main, s:r.s};
      }
    }
    var candH = newH || (same ? H : null);
    if(candH && candH.key === T.key){
      if(intentProposeTask(b, candH.pt, candH.look, true, tag).ok){
        b._hTask = candH;
        if(moved && T.voice) T.voice(b, {pt:candH.pt, main:candH.see});
        chosen.push({pt:candH.pt, see:candH.see});
      } else {
        b._hTask = null;
      }
    }
  });
}

