// [хозяева: hearReal, knowHear, knowSound, knowIntel] ======================= ЗНАНИЕ БОТА О ВРАГАХ (v240, из переделки v197–v238) =======================
// Одно место на «что бот знает о врагах». У каждого бота — своё b.know; правда о мире сюда
// попадает только так, как её мог узнать игрок:
//   • свои глаза (b._visible из resolveEngagements) и радар — враг, которого сейчас видит любой
//     живой тиммейт (в CS2 он сразу точкой на радаре у всей команды);
//   • свои уши — записи b.ears (hearReal: шаги, вода, стрельба, перезарядка, граната, плант, дефуз):
//     «что и примерно откуда», без «кто»;
//   • войс — то, что тиммейт договорил в канале (teamChannel → knowCall): только зона и сколько;
//   • киллфид — кто кого убил (feedKill → knowKill), место смерти своего видно по радару;
//   • плант — объявление «бомба заложена»; свои глаза на пустой точке — «посмотрел, а там никого».
// Вера в позицию врага — набор гипотез: held (стоит, где видели), moved (ушёл по маршруту зон
// к полезному его стороне месту), moved_unknown (ушёл тихо, куда — неизвестно). Веса меняются
// ТОЛЬКО событиями; время само веса не трогает. Карта команды belief[team][враг] (её читают все
// решения v166) собирается из этих гипотез в beliefTick — сама по себе она больше не растекается.
// Числа KNOW — проектные числа переделки (не из демок), первые кандидаты на замену замерами.
var KNOW = {
  heldStill:   0.50,  // проектное число: стартовый вес held, если враг стоял/крался, когда пропал из вида
  heldMoving:  0.20,  // проектное число: … если бежал
  unknownStart:0.10,  // проектное число: стартовый вес moved_unknown
  dirBoost:    3.0,   // проектное число: ветка по направлению бега ×3, в обратную ×1/3
  maxBranches: 3,     // проектное число: moved-веток не больше
  maxHops:     4,     // проектное число: насколько далеко (в зонах) смотрит ветка
  quiet:       0.5,   // проектное число: окно «было бы слышно» прошло без шагов — ветка ×0.5
  emptyLook:   0.15,  // проектное число: посмотрел на точку — никого: ×0.15
  heldFloor:   0.03,  // проектное число: ниже held не опускается без факта
  lookEvery:   8,     // как часто бот «оглядывает» точки гипотез, тиков
  lookRange:   1100,  // проектное число: дальше точку не разглядеть, px
  soundL: {steps:0.85, water:0.85, shots:0.9, hit:0.9, hurt:0.85, reload:0.8, zoom:0.75, nade:0.5, drop:0.6, plant:0.9, defuse:0.9},  // проектные числа: только звуки самого игрока (падение/отскок гранаты и взрыв HE не задают позицию игрока)
  voiceL: {see:0.9, hear:0.7, death:0.9},   // проектные числа: то же для войса
  unknownCompat: 0.3, // проектное число: moved_unknown объясняет звук хуже конкретной ветки
  sameSource:  1.5,   // с: тот же звук из того же места — тот же источник
  memSec:      20,    // с: сколько бот помнит услышанное сам
  srcApart:    150,   // px: звуки ближе — один источник (knowSources; проектное число переделки)
  srcSec:      3,     // с: за сколько считать источники (проектное число переделки)
  // (изоляция, 27.11) что видно на спине модели врага — по отдельности. Убранное основное оружие: в CS:GO видно (IMFDB); в CS2 — заметки к
  // обновлению 09.2023 «обновлены позиции оружия в кобуре» (Steam). C4 носителя: в CS:GO видна (bo3.gg); в CS2 — косвенно (Dot Esports, модели
  // AFK-игроков с C4 на спине). Своими глазами в CS2 не проверено — rebuild/after_r8/ISOLATION.md, проверка владельца; false — не видно
  seePrimaryBack: true,
  seeC4Back:      true
};
// (изоляция, 27.11) спина врага на виду у наблюдателя o: видно его тело (visParts — та же 3D-проверка, что зрение, engSee; одна голова над
// укрытием спину не показывает) и o не перед ним — в задней полуплоскости его взгляда (угол между взглядом врага и направлением на o ≥ 90°:
// спереди спину закрывает сам корпус — геометрия, а не подобранное число). Направление взгляда врага видно, когда виден он сам
function backSeen(o, e){
  if(!o || !e || e.facing === undefined) return false;
  if(_angOff(DM.atan2(o.y-e.y, o.x-e.x), e.facing) < Math.PI/2) return false;
  return !!visParts(o.x, o.y, o.crouching, e.x, e.y, e.crouching, true, o.z, e.z, boostLift(o), boostLift(e)).body;
}
// (изоляция, 27.11) видела ли команда у врага eid это оружие (в руках или на спине — снимок know.enemies[].seen: свой глаз, колл, радар
// с коллом). Одно место для «у них AWP вон там» (смок на AWP, ретейк). Было: скрытый слот e.primary живого объекта
function teamSawGun(team, eid, key){ return bots.some(function(b){ var B = b.team === team && b.know && b.know.enemies && b.know.enemies[eid], S = B && B.seen;
  return !!S && (S.weapon === key || S.primary === key); }); }
// основное оружие врага, которое видит наблюдатель o: в руках — всегда (когда виден); убранное — если видно на спине (KNOW.seePrimaryBack)
function seenPrimary(e, o){ var h = e.weapon && WEAPONS[e.weapon.key];
  if(h && h.slot === "primary") return e.weapon.key;
  return KNOW.seePrimaryBack && e.primary && WEAPONS[e.primary] && backSeen(o, e) ? e.primary : null; }
function seenSecondary(e, o){ var h = e.weapon && WEAPONS[e.weapon.key]; return (h && h.slot === "secondary" && h.price > 0) ? e.weapon.key : null; }
var KNOW_SAY = {steps:"шаги", water:"всплески в воде", shots:"стрельбу", hit:"что стреляют по мне", hurt:"ранение", reload:"перезарядку", zoom:"зум прицела", nade:"бросок гранаты", bounce:"отскок гранаты", drop:"сброс оружия", he:"взрыв HE", plant:"плант", defuse:"дефуз"};
// позиции про из 88 демок Ancient (tools/map/positions_bake.py в ветке rebuild-v238; поля: сторона, тип, x, y,
// доля раундов, spread, варианты места [x, y, доля]); n / byP / byW — в скольких раундах там стояли все / каждый
// из наших 10 игроков / с каким оружием, repeat — вернулся ли на ту же позицию в следующем раунде, w — в скольких раундах
// на этой и другой позиции одновременно стояли двое из одной команды (tools/map/player_positions_bake.py, v246/v249). Знание карты: где обычно стоит соперник; и варианты, куда встать самому
var KNOW_POSITIONS = MAP.pro.positions;
var KNOW_TRACE = null;   // {id: true} — чьи события пишутся в KNOW_LOG
var KNOW_LOG = [];

// (v570, В135, владелец 13.11: «слишком много разворачиваются — найди точную причину, приблизить хотя бы к 60 %») внимание к невидимому стрелку.
// По демкам про (прогон 228, situations.py: стрелок целится в мою сторону, я смотрю в сторону > 45°): довели прицел до стрелка за 2 с —
// стоял 43–45 %, шёл 53–59 %, бежал 59–62 %; боты — 86–93 % в любом положении: на каждый выстрел / попадание от невидимого стрелка бросали
// свой угол. Человек часть таких выстрелов «не берёт» (внимание на своём угле). Один раз на событие (стрелок, окно NOTICE_WIN) —
// обратил ли внимание; доли — из демок. Не обратил — держит угол; увидел стрелка глазами — реагирует как всегда (engagements, уровень enemy)
var NOTICE_P = {stand: 0.44, walk: 0.56, run: 0.6}, NOTICE_WIN = 3*64;   // доли — демки про (2 с, по движению); окно — как в мерке (3 с)
function noticeShooter(b, src){
  if(!src) return true;
  var visNone = !(b._visible && b._visible.some(function(o){ return o && o.alive; }));
  var hs = b.heardSound;
  var nearClose = visNone && (b._shotAtBy === src || (hs && hs.src === src && DM.hypot(hs.x - b.x, hs.y - b.y) <= 480));
  var N = b._notice || (b._notice = {}), e = N[src];
  if(nearClose){
    N[src] = {t: tick, ok: true};
    return true;
  }
  if(!e || tick - e.t > NOTICE_WIN){
    var sp = b.curSpeed || 0, p = sp < 10*SPD_K ? NOTICE_P.stand : sp < 40*SPD_K ? NOTICE_P.walk : NOTICE_P.run;
    e = N[src] = {t: tick, ok: hashRand(tick*37 + b.id.charCodeAt(0)*19 + b.id.charCodeAt(b.id.length-1)*5 + src.charCodeAt(src.length-1)*3) < p};
  }
  return e.ok;
}
// (прогон 229: только звук — мало, 89 → 85 %: контакт и взгляд шли ещё из знания команды о том же стрелке) не обратил внимания на стрелка —
// на всё окно события ни контакт, ни взгляд по нему (откуда бы ни пришло знание), пока не увидит сам
function ignoredShooter(b, id){
  var e = id && b._notice && b._notice[id];
  if(!e || e.ok || tick - e.t > NOTICE_WIN) return false;
  var kv = typeof kvLast === "function" ? kvLast(b.team) : null, q = kv && kv[id];
  if(q && q.src === "spotted" && q.tick >= e.t) return false;
  return true;
}
// звук дошёл до игрока o: v166 кладёт его в o.heardSound, знание — в o.ears (одно место на «услышал»)
function hearReal(o, s){
  if(roundState === "live"){
    if(s.z == null && s.src){ var sb = teamBot(s.src); if(sb) s = Object.assign({}, s, {z: sb.z}); }
    (o.ears || (o.ears = [])).push({x:s.x, y:s.y, z: s.z != null ? s.z : null, tick:tick, team:s.team, src:s.src, kind:s.kind, occl:!!s.occl, viaSmoke:!!s.viaSmoke});
    var buf = o._soundBuf || (o._soundBuf = []);
    var dup = buf.some(function(q){ return q.src === s.src && q.kind === s.kind && tick - q.tick < 8; });
    if(!dup){
      buf.push({x:s.x, y:s.y, z: s.z != null ? s.z : null, tick:tick, team:s.team, src:s.src, kind:s.kind, occl:!!s.occl, viaSmoke:!!s.viaSmoke});
      if(buf.length > 8) buf.shift();
    }
  }
  var cur = o.heardSound;
  if(hearIsNadeObj(s) && cur && cur.team && !hearIsNadeObj(cur) && tick - cur.tick < 96) return cur;
  if(cur && cur.team && cur.team === s.team && s.kind !== "hit" && tick - cur.tick < 96 &&
     DM.hypot(cur.x-o.x, cur.y-o.y) < 0.5*DM.hypot(s.x-o.x, s.y-o.y)) return cur;
  return s;
}
function knowBombBeep(o, s){
  if(!o || !s) return;
  o._bombBeep = {x: s.x, y: s.y, z: s.z != null ? s.z : null, tick: tick, occl: !!s.occl};
  if(o.know && !o.know.planted) o.know.plantHeard = knowNearestSite(s.x, s.y);
}
// (Р3.2 знание ш.3, 26.11) знание бота «что слышал» (heardSound) и «где последний раз враг» (lastIntel) — одна точка записи (сборка:
// owners.json, enforce); запись — в след решений (канал «знание», ключ _dlogK: общий журнал _dlog читает сторож PROB — его не трогать). knowHear — звук, дошедший сам (ears + приоритет ближнего, hearReal);
// knowSound — звук / колл из чужого знания (тиммейт сказал, попадание) и сброс; knowIntel — последнее место врага (колл, контакт) и сброс
function knowHear(o, s, label){
  knowSound(o, hearReal(o, s), "hearing");
  if(o.heardSound && /^приземление/.test(label || "")) o.heardSound.land = true;   // (v343) метка звука для ctLandPunish
}
var HEAR_PRIO = {hit: 5, hurt: 4, plant: 4, defuse: 4, shots: 3, reload: 3, nade: 3, steps: 2, water: 2, zoom: 2, drop: 2, he: 1, bounce: 1, call: 1, fade: 1};
function hearIsSynthetic(s){ return !!(s && (s.kind === "call" || s.kind === "fade")); }
function hearIsNadeObj(s){ return !!(s && (s.kind === "bounce" || s.kind === "he")); }
function knowSound(o, s, origin){ var _ev = simEvIn("knowSound", arguments), was = o.heardSound;
  if(!s){ o.heardSound = null; o._heardCall = null; o._soundBuf = null; simEvOut(_ev); return; }
  if(s.kind === "hit" && s.src){
    var N = o._notice || (o._notice = {}); N[s.src] = {t: tick, ok: true};
  }
  if(hearIsSynthetic(s)){
    o._heardCall = s;
    if(was && !hearIsSynthetic(was) && tick - was.tick < 96){ simEvOut(_ev); return; }
  }
  if(was && was.team && s !== was && origin !== "kill-promote"){
    var pCur = HEAR_PRIO[was.kind] || 1, pNew = HEAR_PRIO[s.kind] || 1, age = tick - was.tick;
    if(hearIsSynthetic(s) && age < 96 && pCur > pNew){ simEvOut(_ev); return; }
    if(!hearIsSynthetic(s) && age < 64 && pCur > pNew){ simEvOut(_ev); return; }
  }
  o.heardSound = s;
  if(DLOG.on && s && s !== was) dlog(o, "знание", "звук «" + (s.kind || "?") + "»" + (s.src ? " от " + s.src : ""), "_dlogK");
  simEvOut(_ev);
}
function knowForgetDead(b, vicId, kp){
  if(!b) return;
  var nearDead = function(q){ return !!(kp && (!q.src || q.src === "?" || q.src === vicId) && DM.hypot(q.x - kp.x, q.y - kp.y) <= 180); };
  var isDeadRec = function(q){ return !!(q && (q.src === vicId || nearDead(q))); };
  if(Array.isArray(b._soundBuf) && b._soundBuf.length){
    for(var si = b._soundBuf.length - 1; si >= 0; si--){
      var sq = b._soundBuf[si];
      if(!sq || sq.src === vicId || nearDead(sq)) b._soundBuf.splice(si, 1);
    }
  }
  var hs = b.heardSound;
  if(hs && isDeadRec(hs)){
    var prom = (Array.isArray(b._soundBuf) && b._soundBuf.length && typeof threatSounds === "function")
      ? threatSounds(b, 4*TICK_HZ).filter(function(q){ return q !== hs && !isDeadRec(q); })[0]
      : null;
    if(prom) knowSound(b, prom, "kill-promote");
    else knowSound(b, null);
  }
  var li = b.lastIntel;
  if(li && (li.id === vicId || (!li.id && kp && DM.hypot(li.x - kp.x, li.y - kp.y) <= 180))){
    knowIntel(b, null);
  }
}
function knowIntel(o, I, origin){ var _ev = simEvIn("knowIntel", arguments), cur = o.lastIntel;
  if(I && (I.src === "call" || I.src === "fade") && cur && tick - cur.tick < 48 && (!cur.src || cur.src === "spotted")){
    simEvOut(_ev); return;
  }
  o.lastIntel = I;
  if(DLOG.on && I) dlog(o, "знание", "последнее место врага" + (I.src ? " (" + I.src + ")" : I.id ? " (видел " + I.id + ")" : ""), "_dlogK");
  simEvOut(_ev); }

// ---------- граф зон-коллаутов ----------
var KG = null;
function knowGraph(){
  var sig = ZONEMAP.zones.length + ":" + ZONEMAP.portals.length;
  if(KG && KG.sig === sig) return KG;
  var g = {sig: sig, adj: {}, c: {}, r: {}, posT: {}, posCT: {}, site: {}};
  ZONEMAP.zones.forEach(function(z){
    var sx = 0, sy = 0, a = 0, P = z.points;
    P.forEach(function(p){ sx += p.x; sy += p.y; });
    for(var i = 0, j = P.length-1; i < P.length; j = i++) a += P[j].x*P[i].y - P[i].x*P[j].y;
    g.c[z.id] = {x: sx/P.length, y: sy/P.length};
    g.r[z.id] = 0.5*Math.sqrt(Math.abs(a)/2);
    g.adj[z.id] = [];
  });
  ZONEMAP.portals.forEach(function(p){
    if(!g.adj[p.a] || !g.adj[p.b]) return;
    if(g.adj[p.a].indexOf(p.b) < 0) g.adj[p.a].push(p.b);
    if(g.adj[p.b].indexOf(p.a) < 0) g.adj[p.b].push(p.a);
  });
  KNOW_POSITIONS.points.forEach(function(p){
    var zid = zoneIdAt(p.x, p.y); if(!zid) return;
    (p.side === "T" ? g.posT : g.posCT)[zid] = true;
  });
  for(var k in SITES){
    var zs = zoneIdAt(SITES[k].x, SITES[k].y); if(zs) g.site[zs] = k;
    for(var zid2 in g.c) if(onSite(SITES[k], g.c[zid2].x, g.c[zid2].y)) g.site[zid2] = k;
  }
  KG = g; return g;
}
// (v358, владелец: «не распознают шаги T в Underpass, ложная инфа» — T внизу, а колл «шаги Short») зоны-коллауты — плоские
// (по подписям радара), а там, где этажи друг над другом, у точки две зоны. С высотой: участок навмеша под точкой на этом
// этаже → его зона. Участки, над/под которыми есть другой этаж (> NAVZ_FLOOR ед.), получают зону соседей по своему этажу
// (обход по связям навмеша от ближайших участков без второго этажа), а не плоскую
var NAVZ_FLOOR = 100, NAVZ_NEAR = 120, NAV_ZONE = null;
// (А5) у зон из 3D-геометрии (tools/map3d/zones_game.py) зона каждого участка уже посчитана по этажам — MAP.zones.navZone
function navZoneBuild(){
  if(MAP.zones.navZone){ NAV_ZONE = {}; NAVAREAS.forEach(function(a){ var z = MAP.zones.navZone[a.id]; if(z) NAV_ZONE[a.id] = z; }); return; }
  if(!NAV_GRID) navGridBuild();
  NAV_ZONE = {}; var byId = {}, over = {}, Q = [];
  NAVAREAS.forEach(function(a){ byId[a.id] = a; });
  NAVAREAS.forEach(function(a){
    var cx = 0, cy = 0; a.points.forEach(function(p){ cx += p.x; cy += p.y; }); cx /= a.points.length; cy /= a.points.length;
    var L = NAV_GRID[Math.floor(cx/NAV_GRID_C)+","+Math.floor(cy/NAV_GRID_C)] || [];
    over[a.id] = L.some(function(k){ var o = NAVAREAS[k]; return o !== a && Math.abs(o.z - a.z) > NAVZ_FLOOR && pointInPoly(cx, cy, o.points); });
    if(!over[a.id]){ var zid = zoneIdAt(cx, cy); if(zid){ NAV_ZONE[a.id] = zid; Q.push(a); } }
  });
  for(var qi = 0; qi < Q.length; qi++){ var a = Q[qi];
    (a.conn || []).forEach(function(bid){ var nb = byId[bid]; if(!nb || NAV_ZONE[bid] || !over[bid] || Math.abs(nb.z - a.z) > JUMP_UP) return;
      NAV_ZONE[bid] = NAV_ZONE[a.id]; Q.push(nb); }); }
}
function zoneIdAt3(x, y, z){
  if(z == null) return zoneIdAt(x, y);
  if(!NAV_ZONE) navZoneBuild();
  // под точкой пол другого этажа (звук с разбросом попал «на мост» над Underpass) — ближайший участок своего этажа в
  // NAVZ_NEAR ед. карты (проектное число)
  var a = navNearestZ(x, y, 24, z);
  if(!a || Math.abs(a.z - z) > NAVZ_FLOOR) a = navFloorNear(x, y, NAVZ_NEAR, function(q){ return Math.abs(q.z - z) <= NAVZ_FLOOR; });
  return (a && NAV_ZONE[a.id]) || zoneIdAt(x, y);
}
function knowZoneAt(x, y, zh){
  var z = zoneIdAt3(x, y, zh); if(z) return z;
  var g = knowGraph(), best = null, bd = Infinity;
  for(var id in g.c){ var d = DM.hypot(g.c[id].x-x, g.c[id].y-y) - g.r[id]; if(d < bd){ bd = d; best = id; } }
  return best;
}
function knowNearestSite(x, y){
  var best = null, bd = Infinity;
  for(var k in SITES){ var d = DM.hypot(SITES[k].x-x, SITES[k].y-y); if(d < bd){ bd = d; best = k; } }
  return best;
}
function knowZoneName(zid){ return zid ? (zoneUserName(zid) || zid) : "?"; }
// насколько зона полезна стороне врага (смысл места): сайт / их стоянка / проход
function knowValue(zid, side, K){
  var g = knowGraph(), site = g.site[zid];
  if(K.planted){
    if(side === "CT") return site ? (site === K.plantSite ? 4 : 1) : (g.posCT[zid] ? 1.5 : 1);
    if(site) return (!K.plantSite || site === K.plantSite) ? 4 : 1;
    return g.posT[zid] ? 1.5 : 1;
  }
  if(site) return 3;
  return (side === "T" ? g.posT : g.posCT)[zid] ? 2 : 1;
}

// (v432) где, по знанию команды, враг id сейчас: виден — где виден; иначе точки гипотез с весами (held — где был, moved — центр зоны,
// куда мог уйти с учётом направления хода; moved_unknown — без места). Знание у бойцов одной команды общее по радару — берётся у первого живого
function knowEnemySpots(team, id){
  // (22.11, Ж23, разбор м271222 р6: колл CT «A — двое» 40 с держала память kyousuke о носителе) где враг для решений команды — знание
  // КОМАНДЫ (teamAgent, 220: радар, войс, киллфид), а не личная память первого живого бота (его слух, который он не сказал). Было: первый живой бот
  var g = knowGraph(), A = TEAMK[team], K = A && A.know;   // только читаем: агента создаёт knowTick (events) в живом раунде
  if(!K || !K.enemies || K.key !== matchNum + ":" + roundNum) return [];
  var B = K.enemies[id]; if(!B) return [];
  if(B.visible) return [{x: B.last.x, y: B.last.y, z: B.last.z, w: 1}];
  var lastZ = B.last ? B.last.z : undefined;
  return (B.hyps || []).map(function(h){
    if(h.type === "held") return {x: h.x, y: h.y, z: h.z != null ? h.z : lastZ, w: h.weight || 0};
    if(h.type === "moved" && h.windows && h.windows.length){
      var zAct = null;
      for(var wi = 0; wi < h.windows.length; wi++){
        if(tick >= h.windows[wi].t0) zAct = h.windows[wi].zone;
        else break;
      }
      if(!zAct) return null;   // враг по времени ещё не мог покинуть held-зону
      var pz = g.c[zAct];
      return pz ? {x: pz.x, y: pz.y, z: pz.z != null ? pz.z : lastZ, w: h.weight || 0} : null;
    }
    var p = h.zone && g.c[h.zone];
    return p ? {x: p.x, y: p.y, z: p.z != null ? p.z : lastZ, w: h.weight || 0} : null;
  }).filter(Boolean);
}

// ---------- гипотезы от последнего точного контакта ----------
function knowBuild(K, side, last){
  var g = knowGraph(), Z0 = last.zone, hyps = [];
  var moving = DM.hypot(last.vx||0, last.vy||0) > SPEED*0.3;
  var held = {type: "held", zone: Z0, x: last.x, y: last.y, weight: moving ? KNOW.heldMoving : KNOW.heldStill};
  var unk = {type: "moved_unknown", zone: null, weight: KNOW.unknownStart};
  var branches = [];
  if(Z0 && g.adj[Z0]){
    var prev = {}, depth = {}, q = [Z0], cand = [];
    prev[Z0] = null; depth[Z0] = 0;
    while(q.length){
      var z = q.shift();
      if(z !== Z0) cand.push(z);
      if(depth[z] >= KNOW.maxHops) continue;
      g.adj[z].forEach(function(n){ if(n in prev) return; prev[n] = z; depth[n] = depth[z]+1; q.push(n); });
    }
    cand.forEach(function(D){
      var route = []; for(var z2 = D; z2 !== Z0; z2 = prev[z2]) route.unshift(z2);
      var prior = knowValue(D, side, K);
      if(moving && !last.nodir){
        var c = g.c[route[0]], dx = c.x-last.x, dy = c.y-last.y, L = DM.hypot(dx, dy)*DM.hypot(last.vx, last.vy);
        var cos = L ? (dx*last.vx + dy*last.vy)/L : 0;
        prior *= DM.pow(KNOW.dirBoost, cos);
      }
      branches.push({type: "moved", zone: D, route: route, prior: prior, score: prior - 0.1*depth[D]});
    });
    branches.sort(function(a, b){ return b.score - a.score; });
    var one = g.adj[Z0].length < 2, chosen = [], dirs = {};
    branches.forEach(function(b){
      if(chosen.length >= KNOW.maxBranches) return;
      var key = one ? (b.route[1] || b.route[0]) : b.route[0];
      if(dirs[key]) return;
      dirs[key] = true; chosen.push(b);
    });
    branches = chosen;
    branches.forEach(function(b){ delete b.score; });
  }
  var rest = 1 - held.weight - unk.weight, sp = 0;
  branches.forEach(function(b){ sp += b.prior; });
  if(!branches.length) held.weight += rest;
  branches.forEach(function(b){ b.weight = rest*b.prior/sp; b.windows = knowWindows(b.route, last); delete b.prior; });
  hyps.push(held); branches.forEach(function(b){ hyps.push(b); }); hyps.push(unk);
  return hyps;
}
// окна: когда бегущий враг был бы в каждой зоне маршрута (самый быстрый бег — вход, медленный — выход)
function knowWindows(route, last){
  var g = knowGraph(), W = [], px = last.x, py = last.y, d = 0;
  var fast = SPEED/TICK_HZ, slow = SPEED*0.8/TICK_HZ;
  route.forEach(function(z){
    var c = g.c[z], r = g.r[z];
    d += DM.hypot(c.x-px, c.y-py); px = c.x; py = c.y;
    W.push({zone: z, t0: last.tick + Math.max(0, d-r)/fast, t1: last.tick + (d+r)/slow, done: false});
  });
  return W;
}
function knowNorm(hs){
  var s = 0; hs.forEach(function(h){ s += h.weight; });
  if(s > 0) hs.forEach(function(h){ h.weight /= s; });
  var held = null; hs.forEach(function(h){ if(h.type === "held") held = h; });
  if(held && held.weight < KNOW.heldFloor){
    var need = KNOW.heldFloor - held.weight, o = 1 - held.weight;
    hs.forEach(function(h){ if(h !== held) h.weight -= need*h.weight/o; });
    held.weight = KNOW.heldFloor;
  }
}
function knowHyp(B, type){ for(var i = 0; i < B.hyps.length; i++) if(B.hyps[i].type === type) return B.hyps[i]; return null; }
function knowTrace(b, enemyId, cause){
  if(!KNOW_TRACE || !KNOW_TRACE[b.id]) return;
  var B = b.know.enemies[enemyId];
  KNOW_LOG.push({tick: tick, who: b.id, enemy: enemyId, cause: cause,
    hyps: B ? B.hyps.map(function(h){ return [h.type, h.type === "moved_unknown" ? "?" : knowZoneName(h.zone), +h.weight.toFixed(3)]; }) : null});
}
function knowNewBelief(K, b, e, last){
  var B = {id: e.id, side: e.team, last: last, visible: false};
  B.hyps = knowBuild(K, e.team, last);
  K.enemies[e.id] = B; return B;
}

// ---------- типичные места врага — знание карты ----------
// Стандартные точки соперника из демок (без подпушей), без «кто» и без долей: «тут может стоять».
// Открыто, пока бот сам не увидел место пустым; снова открывается от звука/войса о враге в той зоне.
var KNOW_SPOTS = {};
function knowSpotBase(side){
  if(!KNOW_SPOTS[side]) KNOW_SPOTS[side] = KNOW_POSITIONS.points.filter(function(p){ return p.side === side && p.type === "standard" && !p.push; })
    .map(function(p){
      var sp = side === "CT" ? CT_SPAWN : T_SPAWN, P = buildWaypointPath(sp.x, sp.y, 0, p.x, p.y, 0), L = 0, px = sp.x, py = sp.y;
      (P || []).forEach(function(q){ L += DM.hypot(q[0]-px, q[1]-py); px = q[0]; py = q[1]; });
      L += DM.hypot(p.x-px, p.y-py);
      return {id: p.id, x: p.x, y: p.y, zone: knowZoneAt(p.x, p.y), run: L};
    });
  return KNOW_SPOTS[side];
}
function knowSpotReach(p, team){
  if((tick - roundStartTick)/TICK_HZ*SPEED < p.run) return false;
  if(team && typeof REACH !== "undefined" && REACH[team] && typeof BZ !== "undefined" && BZ.idx && BZ.idx[p.zone] !== undefined && typeof reachPossible === "function"){
    var zi = BZ.idx[p.zone];
    if(reachPossible(team, zi)) return true;
    return (BZ.nbr[zi] || []).some(function(nn){ return reachPossible(team, nn); });
  }
  return true;
}

// ---------- начало раунда: враги на своём спавне ----------
function knowRoundStart(b){
  var K = b.know = {key: matchNum + ":" + roundNum, enemies: {}, heard: [], planted: false, plantSite: null, alive: 0,
                    spots: knowSpotBase(b.team === "CT" ? "T" : "CT").map(function(p){ return {id: p.id, x: p.x, y: p.y, zone: p.zone, run: p.run, open: true}; })};
  b.ears = [];
  var sp = b.team === "CT" ? T_SPAWN : CT_SPAWN, zone = knowZoneAt(sp.x, sp.y);
  bots.forEach(function(e){
    if(e.team === b.team || !e.alive) return;
    K.alive++;
    knowNewBelief(K, b, e, {x: sp.x, y: sp.y, zone: zone, tick: tick, stance: "stand", source: "spawn", vx: SPEED*0.31, vy: 0, nodir: true});
    knowTrace(b, e.id, "начало раунда: враг на своём спавне");
  });
}

// ---------- зрение и радар: вижу / потерял ----------
function knowVision(b){
  var K = b.know, seen = {}, list = [], own = {};
  bots.forEach(function(m){ if(m.alive && m.team === b.team) (m._visible || []).forEach(function(e){ if(e.alive && !seen[e.id]){ seen[e.id] = true; list.push(e); } }); });
  (b._visible || []).forEach(function(e){ own[e.id] = true; });
  // (изоляция, аудит Codex P-E, 27.11) видит кто-то из команды — радар (место, движение точки) и колл союзника «вижу» (в этой модели доставлен
  // сразу, как commSend «spotted»): ствол в руках называют. Поза и «закладывает» — только своими глазами (колл «плантит» идёт войсом — voice.js,
  // плант увиденный своими: K.plantSeen). Было: всё из живого объекта врага, которого видит союзник
  list.forEach(function(e){
    var B = K.enemies[e.id], mineE = !!own[e.id], PL = B && B.last;
    var last = {x: e.x, y: e.y, zone: knowZoneAt(e.x, e.y, e.z), tick: tick, stance: mineE ? (e.crouching ? "crouch" : "stand") : (PL && PL.stance) || "stand",
                source: "vision", vx: (e.x - (e.px === undefined ? e.x : e.px))*TICK_HZ, vy: (e.y - (e.py === undefined ? e.y : e.py))*TICK_HZ,
                weapon: e.weapon && e.weapon.key};
    var was = B && B.visible;
    if(!B){ B = K.enemies[e.id] = {id: e.id, side: e.team}; }
    B.last = last; B.visible = true; B.mine = !!own[e.id];
    // (изоляция, аудит Codex F-B, 27.11) снимок увиденного: место, высота (радар), ствол (свой глаз / колл); поза — только своими глазами. Его читает
    // перестрелка после потери зрения (duelFoe, fight.js) вместо живого объекта врага
    var oS = own[e.id] ? b : bots.filter(function(m){ return m.alive && m.team === b.team && (m._visible || []).indexOf(e) >= 0; })[0];   // кто видит (свой глаз / колл)
    B.seen = {x: e.x, y: e.y, z: e.z, weapon: e.weapon && e.weapon.key, primary: seenPrimary(e, oS) || (B.seen && B.seen.primary) || null, crouching: own[e.id] ? !!e.crouching : !!(B.seen && B.seen.crouching), tick: tick};   // (v432) visible — видит команда (радар), mine — сам (колл «вижу» — только своё)
    B.hyps = [{type: "held", zone: last.zone, x: last.x, y: last.y, weight: 1}];
    if(mineE && e.planting && !K.planted) K.plantSeen = knowNearestSite(e.x, e.y);
    if(!was) knowTrace(b, e.id, "увидел (" + knowZoneName(last.zone) + ")");
  });
  for(var id in K.enemies){
    var B2 = K.enemies[id];
    if(B2.visible && !seen[id]){
      B2.visible = false; B2.mine = false;
      B2.hyps = knowBuild(K, B2.side, B2.last);
      B2.hyps[0].inView = true;   // край видимости: «пусто» засчитается, только когда посмотрят заново
      knowTrace(b, id, "потерял из вида (" + knowZoneName(B2.last.zone) + ")");
    }
  }
}

// ---------- слух: новые записи b.ears ----------
function knowHearing(b){
  var K = b.know, E = b.ears || [];
  for(var i = 0; i < E.length; i++){
    var s = E[i];
    if(s.kind === "defuse") K.defuseT = tick;
    if(hearIsNadeObj(s)){
      K.heard.push({x: s.x, y: s.y, zone: knowZoneAt(s.x, s.y, s.z), kind: s.kind, tick: tick, err: 120, nadeObj: true});
      continue;
    }
    if(!(s.kind in KNOW.soundL)) continue;
    var d = DM.hypot(s.x-b.x, s.y-b.y), err = d*(s.occl ? 0.3 : 0.15) + 40;
    var zone = knowZoneAt(s.x, s.y, s.z);
    K.heard.push({x: s.x, y: s.y, z: s.z, zone: zone, src: s.src, kind: s.kind, tick: tick, err: err});
    if(s.kind === "plant" && !K.planted) K.plantHeard = knowNearestSite(s.x, s.y);
    knowApply(b, s, err, zone, KNOW.soundL[s.kind], {say: "услышал " + (KNOW_SAY[s.kind] || s.kind)});
  }
  b.ears = [];
  while(K.heard.length && tick - K.heard[0].tick > KNOW.memSec*TICK_HZ) K.heard.shift();
}
// сколько разных врагов бот слышал за sec с (шаги / вода / стрельба); звуки ближе KNOW.srcApart — один источник
function knowSources(K, test, sec){
  var src = [];
  if(K) K.heard.forEach(function(h){
    if(tick - h.tick > sec*TICK_HZ || (h.kind !== "steps" && h.kind !== "water" && h.kind !== "shots" && h.kind !== "nade" && h.kind !== "hit" && h.kind !== "hurt") || !test(h)) return;
    // (v358, владелец: «пишется двое Underpass, а живой только один») один бегущий враг за sec с шумит в разных местах —
    // раньше каждое место дальше srcApart считалось новым врагом. Теперь источник «идёт» за звуком: тот же, если до его
    // последнего звука не дальше srcApart + путь бегом за прошедшее время
    var q = null;
    for(var qi = 0; qi < src.length && !q; qi++){
      var Q = src[qi];
      var dtSec = Math.abs(h.tick - Q.tick) / TICK_HZ;
      var avgErr = ((Q.err || 0) + (h.err || 0)) * 0.5;
      var baseR = dtSec <= 0.35 ? Math.min(135, KNOW.srcApart * 0.65 + Math.min(45, avgErr * 0.25)) : (KNOW.srcApart + Math.min(130, avgErr * 0.45));
      var mergeR = baseR + SPEED * dtSec;
      if(h.zone && Q.zone && h.zone !== Q.zone && DM.hypot(Q.x - h.x, Q.y - h.y) > 140) continue;
      if(DM.hypot(Q.x - h.x, Q.y - h.y) < mergeR) q = Q;
    }
    if(q){ q.x = h.x; q.y = h.y; q.tick = h.tick; q.err = h.err || q.err || 0; } else src.push({x: h.x, y: h.y, tick: h.tick, zone: h.zone, err: h.err || 0});
  });
  return src;
}
function threatPathSpotsReset(){ KPC = {}; }
function knowRoundReset(b){ b.know = null; b.ears = []; b._soundBuf = null; b._bombBeep = null; }

// ---------- Единый базовый сервис угроз (Фаза 1B + 6A, AD-06) ----------
var KPC = {};
function threatPathSpots(team){
  var C = KPC[team]; if(C && C.tick === tick && C.m === matchNum) return C.L;
  var L = [];
  bots.forEach(function(e){
    if(e.team === team) return;
    if(!e.alive) return;
    (knowEnemySpots(team, e.id) || []).forEach(function(q){ if(q.w >= 0.05) L.push({x: q.x, y: q.y, z: q.z, w: q.w}); });
  });
  var ta = typeof teamAgent === "function" ? teamAgent(team) : null;
  var heard = ta && ta.know && ta.know.heard;
  if(Array.isArray(heard)){
    for(var hi = heard.length - 1; hi >= 0; hi--){
      var h = heard[hi];
      if(!h || h.nadeObj || tick - h.tick > 4*TICK_HZ) continue;
      if(h.src && h.src !== "?" && typeof teamBot === "function"){
        var hb = teamBot(h.src); if(hb && !hb.alive) continue;
      }
      if(!L.some(function(q){ return DM.hypot(q.x - h.x, q.y - h.y) < 120; })){
        L.push({x: h.x, y: h.y, z: h.z, w: 0.55});
      }
    }
  }
  if(typeof BZ !== "undefined" && BZ.cent && typeof beliefZoneKnown === "function"){
    for(var zi = 0; zi < BZ.cent.length; zi++){
      var bw = beliefZoneKnown(team, zi);
      if(bw < 0.45) continue;
      var cz = BZ.cent[zi];
      if(cz && !L.some(function(q){ return DM.hypot(q.x - cz.x, q.y - cz.y) < 140; })){
        L.push({x: cz.x, y: cz.y, z: cz.z, w: Math.min(0.65, bw * 0.55)});
      }
    }
  }
  KPC[team] = {tick: tick, m: matchNum, L: L}; return L;
}
function threatSounds(b, maxAge, kinds){
  if(!b || !b.alive) return [];
  var ageLim = maxAge || 3*TICK_HZ, raw = [];
  if(Array.isArray(b._soundBuf)) for(var i = 0; i < b._soundBuf.length; i++) raw.push(b._soundBuf[i]);
  if(b.heardSound && raw.indexOf(b.heardSound) < 0) raw.push(b.heardSound);
  var allowSynth = Array.isArray(kinds) && (kinds.indexOf("call") >= 0 || kinds.indexOf("fade") >= 0);
  var bestBy = {};
  for(var ri = 0; ri < raw.length; ri++){
    var s = raw[ri];
    if(!s || !s.team || s.team === b.team) continue;
    if(tick - s.tick > ageLim) continue;
    if(!allowSynth && hearIsSynthetic(s)) continue;
    if(!Array.isArray(kinds) && hearIsNadeObj(s)) continue;
    if(Array.isArray(kinds) && kinds.indexOf(s.kind) < 0) continue;
    if(s.src && s.src !== "?" && typeof teamBot === "function"){
      var o = teamBot(s.src); if(o && !o.alive) continue;
    }
    var key = (s.src && s.src !== "?" ? s.src : (Math.round(s.x/24)+","+Math.round(s.y/24))) + "|" + (s.kind || "");
    var prev = bestBy[key];
    if(!prev || s.tick > prev.tick) bestBy[key] = s;
  }
  var out = [];
  for(var k in bestBy) out.push(bestBy[k]);
  out.sort(function(a, c){
    var pa = HEAR_PRIO[a.kind] || 1, pc = HEAR_PRIO[c.kind] || 1;
    return (pc - pa) || (c.tick - a.tick);
  });
  return out;
}
function threatKnownEnemies(b, opts){
  var isBot = b && typeof b === "object";
  var team = isBot ? b.team : (typeof b === "string" ? b : null);
  if(!team) return [];
  if(isBot && !b.alive) return [];
  opts = opts || {};
  var maxAge = opts.maxAge != null ? opts.maxAge : 4*TICK_HZ;
  var maxDist = opts.maxDist != null ? opts.maxDist : 1600;
  var minW = opts.minW != null ? opts.minW : 0.25;
  var onlySound = isBot && !!opts.onlySound;
  var incVis = isBot && !onlySound && opts.includeVisible !== false;
  var incLkp = opts.includeLkp !== false;
  var incSnd = isBot && opts.includeSounds !== false;
  var incHyps = isBot && !!opts.includeHyps;
  var out = [];
  var distOk = function(x, y, z){
    if(!isBot || maxDist >= 9000) return true;
    var d2 = DM.hypot(x - b.x, y - b.y);
    if(d2 > maxDist) return false;
    if(b.z != null && z != null){
      var pu = (typeof MAP !== "undefined" && MAP && MAP.pxUnits) ? MAP.pxUnits : 2.5;
      if(DM.hypot(d2, (z - b.z)/pu) > maxDist) return false;
    }
    return true;
  };
  if(incVis && Array.isArray(b._visible)){
    for(var vi = 0; vi < b._visible.length; vi++){
      var e = b._visible[vi];
      if(!e || !e.alive || e.team === team || !distOk(e.x, e.y, e.z)) continue;
      out.push({id: e.id, x: e.x, y: e.y, z: e.z != null ? e.z : visFloorAt(e.x, e.y), tick: tick, w: 1, src: "visible", seen: true});
    }
  }
  if(isBot && !onlySound && b.lastIntel && tick - b.lastIntel.tick <= maxAge){
    var li = b.lastIntel, lio = li.id && typeof teamBot === "function" ? teamBot(li.id) : null;
    if((!lio || lio.alive) && distOk(li.x, li.y, li.z)){
      out.push({id: li.id || null, x: li.x, y: li.y, z: li.z != null ? li.z : visFloorAt(li.x, li.y), tick: li.tick, w: 0.9, src: li.src || "spotted", seen: !li.src || li.src === "spotted"});
    }
  }
  if(incLkp && typeof kvLast === "function"){
    var BL = kvLast(team) || {};
    for(var id in BL){
      var q = BL[id], ob = typeof teamBot === "function" ? teamBot(id) : null;
      if(!ob || !ob.alive || tick - q.tick > maxAge || (isBot && ignoredShooter(b, id))) continue;
      if(onlySound && q.src !== "sound") continue;
      if(!distOk(q.x, q.y, q.z)) continue;
      out.push({id: id, x: q.x, y: q.y, z: q.z != null ? q.z : visFloorAt(q.x, q.y), tick: q.tick, w: q.src === "spotted" ? 0.85 : 0.65, src: q.src || "lkp", seen: q.src === "spotted"});
    }
  }
  if(incSnd){
    var snds = threatSounds(b, maxAge, opts.kinds);
    for(var si = 0; si < snds.length; si++){
      var s = snds[si];
      if(s.src && ignoredShooter(b, s.src)) continue;
      if(!distOk(s.x, s.y, s.z)) continue;
      var sz0 = s.z != null ? s.z : visFloorAt(s.x, s.y);
      var dupSeen = out.some(function(o0){
        if(!o0.seen) return false;
        if(s.src && s.src !== "?" && o0.id === s.src && DM.hypot(o0.x - s.x, o0.y - s.y) < 260) return true;
        return DM.hypot(o0.x - s.x, o0.y - s.y) < 150 && Math.abs((o0.z != null ? o0.z : sz0) - sz0) <= 128;
      });
      if(dupSeen) continue;
      out.push({id: (s.src && s.src !== "?") ? s.src : null, x: s.x, y: s.y, z: sz0, tick: s.tick, w: 0.6, src: "sound", kind: s.kind, seen: false, occl: !!s.occl});
    }
  }
  if(incHyps && b.know && b.know.enemies){
    for(var hid in b.know.enemies){
      var B = b.know.enemies[hid]; if(!B || B.visible) continue;
      var ho = typeof teamBot === "function" ? teamBot(hid) : null;
      if(!ho || !ho.alive) continue;
      var hs = B.hyps || [];
      for(var hi = 0; hi < hs.length; hi++){
        var h = hs[hi];
        if(h.x === undefined || (h.weight || 0) < minW) continue;
        var hz = h.z != null ? h.z : visFloorAt(h.x, h.y);
        if(!distOk(h.x, h.y, hz)) continue;
        out.push({id: hid, x: h.x, y: h.y, z: hz, tick: h.htick || (B.last && B.last.tick) || tick, w: h.weight, weight: h.weight, type: h.type, src: "hyp", seen: false});
      }
    }
  }
  if(!onlySound && b._hurtT && tick - b._hurtT <= maxAge && b._hurtFrom && b._hurtSrc !== "молотов" && b._hurtSrc !== "зажигательная"){
    var hf = b._hurtFrom;
    if(distOk(hf.x, hf.y, hf.z)){
      out.push({id: null, x: hf.x, y: hf.y, z: hf.z != null ? hf.z : visFloorAt(hf.x, hf.y), tick: b._hurtT, w: 0.95, src: "hurt", seen: !!hf.seen, occl: !!hf.occl});
    }
  }
  out.sort(function(a, c){ return (c.w - a.w) || (c.tick - a.tick); });
  return out;
}
function threatZoneCount(b, x, y, r, maxAge){
  var list = threatKnownEnemies(b, {maxAge: maxAge || 5*TICK_HZ, maxDist: 9000, includeHyps: true, minW: 0.25});
  var rad = r || 500, seenIds = {}, n = 0, weight = 0, nearest = null, nd = Infinity;
  for(var i = 0; i < list.length; i++){
    var q = list[i], d = DM.hypot(q.x - x, q.y - y);
    if(d > rad) continue;
    var dk = q.id || (Math.round(q.x/40)+","+Math.round(q.y/40));
    if(!seenIds[dk]){ seenIds[dk] = true; n++; weight += q.w || 0.5; }
    if(d < nd){ nd = d; nearest = q; }
  }
  return {n: n, weight: weight, nearest: nearest};
}
