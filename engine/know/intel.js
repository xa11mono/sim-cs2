// [хозяева: calloutName, commSend, intelEstimate, intelPush, lkpNear, teamInfoTick] ======================= РАЗДЕЛ 11: командная информация (коллы) =======================
// Любое событие восприятия одного бота становится общим сигналом команды:
//   spotted  — вижу врага (точная позиция, уверенность 1.0)
//   carrier  — вижу носителя бомбы (отдельный, более приоритетный тип)
//   sound    — слышу шаги/стрельбу (пятно, уверенность 0.4)
//   died     — погиб тиммейт (где, и откуда стреляли, если было видно)
// Командная память держит сигналы ~12с и отвечает на вопросы "сколько врагов
// рядом с точкой и насколько мы уверены" — число берётся по разным врагам,
// которых видели, а по звуку — по числу РАЗНЫХ источников шагов почти
// одновременно (несколько звуков из одной зоны = "стак", а не "один человек").
// Остальные боты реагируют, не дожидаясь личного контакта: CT ротируются,
// бот рядом с погибшим идёт на трейд и смотрит туда, откуда стреляли, в
// одиночку не лезут туда, где стак, T посреди раунда могут перепривязать
// тактику на другой сайт.
var teamIntel = { CT:{sig:[], pend:[], carrier:null}, T:{sig:[], pend:[], carrier:null} };
var INTEL_KEEP = 12*64;
// ---- коллы с задержкой (раздел: инфа как у людей) ----
// Увидел/услышал один — тиммейты узнают не в тот же тик, а когда он это
// скажет: через 0.3–0.9с, с погрешностью в позиции. В замесе (много коллов
// за секунду) эфир забит: задержка больше, часть звуковой инфы теряется.
// (v242) радар: увиденный врага сразу точкой у всей команды (CS2). Всё, что надо СКАЗАТЬ, — войс (teamChannel) или задержка delayTicks
function commSend(team, sig, by, delayTicks){
  if(delayTicks > 0 && teamIntel && teamIntel[team]){
    (teamIntel[team].pend || (teamIntel[team].pend = [])).push({ at: tick + delayTicks, sig: sig });
    return;
  }
  intelPush(team, sig);
}
function resetTeamIntel(){
  if(typeof lkpReset === "function") lkpReset();
  teamIntel = {
    CT: {sig:[], pend:[], foeDied:[], killEvents:[], siteObs:{A:null, B:null}, carrier:null, lastCall:{}},
    T:  {sig:[], pend:[], foeDied:[], killEvents:[], siteObs:{A:null, B:null}, carrier:null, lastCall:{}}
  };
}
resetTeamIntel();
function recordKillEvent(team, ev){
  if(!team || !teamIntel || !teamIntel[team] || !ev) return null;
  var log = teamIntel[team].killEvents || (teamIntel[team].killEvents = []);
  var rec = Object.assign({tick: tick, round: roundNum}, ev);
  log.push(rec);
  return rec;
}
function roundKillEvents(team){
  return (team && teamIntel && teamIntel[team] && teamIntel[team].killEvents) || [];
}
function intelPush(team, sig){
  sig.tick = tick;
  teamIntel[team].sig.push(sig);
  if(typeof beliefObserve === "function") beliefObserve(team, sig);
  if(sig.type === "spotted" && sig.id && sig.id !== "?") buyReadSee(team, sig.id, sig.by);
  if((sig.type === "spotted" || sig.type === "sound") && sig.id && sig.id !== "?") lkpSet(team, sig.id, sig.x, sig.y, sig.type, sig.z);
  if(team === "CT" && (sig.type === "spotted" || sig.type === "sound" || sig.type === "died") &&
     sig.x != null && sig.y != null && !(typeof bomb !== "undefined" && bomb && bomb.state === "planted") &&
     typeof SITES !== "undefined" && SITES){
    var so = teamIntel.CT.siteObs || (teamIntel.CT.siteObs = {A:null, B:null});
    (typeof mapSiteKeys === "function" ? mapSiteKeys() : ["A", "B"]).forEach(function(sk){
      var sp = SITES[sk];
      if(sp && so[sk] == null && DM.hypot(sig.x - sp.x, sig.y - sp.y) < 550) so[sk] = tick;
    });
  }
}
// ---- последняя известная позиция (ЛИП) каждого врага ----
// Инфа не "испаряется" через несколько секунд: где врага последний раз видели/
// слышали — там он и считается, пока её не обновят: увидели/услышали в другом
// месте, убили его, или кто-то из своих посмотрел на это место и там пусто
// ("проверили — никого"). Кто не обновляет инфу — играет по старой.
// (v373, этап 4 плана владельца: один источник знаний о врагах) раньше было два хранилища «где враг последний раз»: beliefLast и
// beliefLast — писались из одних и тех же сигналов, но beliefLast стирал метку, когда свои проверили место и там пусто, а beliefLast
// держал. Правила читали кто то, кто другое: одни видели пусто, другие — старую метку (сторож: «пустое чтение» в ctBrain,
// подборе оружия). Теперь хранилище одно — beliefLast; проверка места и «ушёл по карте вероятностей» (lkpTick) стирают в нём
// (Б3, З6) подпись метки — по тому, откуда она: «видели» — только увиденное (радар, смерть своего, бросок, прыжок), остальное
// (звук, войс «слышу», выстрел убийцы) — «слышали». Раньше на панели взгляда всё подписывалось «видели»: 31–34 % таких меток — звук
function lkpWord(q){ return q && q.src === "spotted" ? "видели" : "слышали"; }
function lkpReset(){ if(typeof CLEARZ !== "undefined") clearzReset(); }
function lkpSet(team, id, x, y, src, z){ var e = beliefLast[team][id]; if(e && src === "sound" && e.src === "spotted" && tick - e.tick < 2*TICK_HZ) return;
  var lz = z != null ? z : (e && e.z != null ? e.z : null);
  beliefLast[team][id] = {x:x, y:y, z:lz, tick:tick, src:src};
  var zi = typeof zoneIdAt3 === "function" ? zoneIdAt3(x, y, lz) : zoneIdAt(x, y); if(zi && CLEARZ[team][zi]) delete CLEARZ[team][zi]; }
function lkpTick(){
  if(roundState !== "live" || tick % 16) return;
  ["CT","T"].forEach(function(team){
    var L = beliefLast[team];
    Object.keys(L).forEach(function(id){
      var e = L[id], foe = bots.filter(function(o){ return o.id === id; })[0];
      if(!foe || !foe.alive){ delete L[id]; return; }
      if(tick - e.tick < 3*TICK_HZ) return;
      // единое хранилище: если по карте вероятностей врага у этой точки уже
      // нет (ушёл/вычистили взглядом) — метка ЛИП тоже снимается, без своей логики
      if(BZ.ids.length && beliefMassNear(team, id, e.x, e.y, 260, e.z) < 0.12){ delete L[id]; return; }
      // кто-то из своих смотрит на это место (в поле зрения, есть линия) и его там нет
      var checker = bots.filter(function(b){ if(!b.alive || b.team !== team || tick < (b.blindUntil||0)) return false;
        var bFl = visBotZ(b), ez = e.z != null ? e.z : visFloorAt(e.x, e.y, bFl);
        return DM.hypot(b.x-e.x, b.y-e.y) < 550 && hasVision(b.x, b.y, e.x, e.y, bFl, ez) && inFov(b, e.x, e.y) && b._visible.indexOf(foe) < 0; })[0];
      if(checker){
        delete L[id]; var zc = typeof zoneIdAt3 === "function" ? zoneIdAt3(e.x, e.y, e.z) : zoneIdAt(e.x, e.y); if(zc) CLEARZ[team][zc] = {tick:tick, round:roundNum, x:e.x, y:e.y, z:e.z};
        knowClearZone(team, e.x, e.y, id, e.z);
        var taK = typeof teamAgent === "function" ? teamAgent(team) : null;
        var bpK = (taK && taK.know && taK.know.planted) ? (taK.know.bombPt || (taK.know.plantSite && SITES[taK.know.plantSite])) : null;
        var plNear = !!(bpK && DM.hypot(e.x - bpK.x, e.y - bpK.y) < 750);
        var zLabel = calloutName(e.x, e.y, false, e.z).replace(/^на /, "");
        voiceLog(team, "clr"+id, checker.id, plNear ? (zLabel+" чисто, враг отошёл от позиции") : (zLabel+" чисто, враг ушёл"));
      }
    });
  });
}
function lkpNear(team, x, y, r){
  if(BZ.ids.length && belief[team]){ var n1 = 0, S = beliefSeen[team]; Object.keys(belief[team]).forEach(function(eid){ if(S[eid] != null && beliefMassNear(team, eid, x, y, r) >= 0.35) n1++; }); return n1; }
  var n = 0, L = beliefLast[team]; for(var id in L){ if(DM.hypot(L[id].x-x, L[id].y-y) < r) n++; } return n; }
function teamInfoTick(){
  if(roundState !== "live") return;
  ["CT","T"].forEach(function(tm){
    var TI = teamIntel[tm]; if(!TI || !TI.pend || !TI.pend.length) return;
    var keep = [];
    for(var pi = 0; pi < TI.pend.length; pi++){
      var pe = TI.pend[pi];
      if(tick >= pe.at){
        var s = pe.sig;
        if(s && s.type === "spotted" && s.id && s.id !== "?" && !bots.some(function(o){ return o.id === s.id && o.alive; })) continue;
        intelPush(tm, s);
      } else keep.push(pe);
    }
    TI.pend = keep;
  });
  bots.forEach(function(b){
    if(!b.alive) return;
    // вижу
    var LS = teamIntel[b.team].lastSpot || (teamIntel[b.team].lastSpot = {});
    (b._visible||[]).forEach(function(e){
      // один и тот же враг — не чаще раза в 8 тиков на команду (память не раздувается)
      if(!(LS[e.id] && tick - LS[e.id] < 8)){ LS[e.id] = tick;
        // сам видит — знает сразу (lastIntel), команда — через колл
        commSend(b.team, {type:"spotted", x:e.x, y:e.y, z:e.z, id:e.id, by:b.id, conf:1}, b.id);   // (18.11) z — этаж, где его видели (взгляд «по ходу его движения», 270)
        var visSpd = (e.px != null && e.py != null) ? DM.hypot(e.x - e.px, e.y - e.py) * TICK_HZ : 0;
        if(visSpd < 30 && bomb.state !== "planted") habitAdd(e.id, e.x, e.y, 0.125, b.team); }
      // (изоляция, P-C) носитель — по C4 на спине, если она видна на модели (KNOW.seeC4Back, источники — ISOLATION.md) и спина на виду (backSeen)
      if(KNOW.seeC4Back && bomb && bomb.state === "carried" && bomb.carrier === e && backSeen(b, e)){
        var prevCar = teamIntel[b.team].carrier;
        if(!prevCar || tick - prevCar.tick > 5*64)
          voiceLog(b.team, "bomb", b.id, "вижу бомбу "+calloutName(e.x, e.y, false, e.z)+"!");
        teamIntel[b.team].carrier = {x:e.x, y:e.y, z:e.z, tick:tick, by:b.id}; teamIntel[b.team].carrierId = e.id; teamIntel[b.team].carrierLast = teamIntel[b.team].carrier;   // (v555) где последний раз видели с бомбой — до конца раунда (carrier забывается через INTEL_KEEP)   // (v432) кто носитель — помнят до конца раунда, где он — знание (knowEnemySpots)
      }
    });
    // слышу — своё; команде — только то, что сказано в войсе (teamChannel → teamHeardToIntel)
  });
  ["CT","T"].forEach(function(t){
    var TI = teamIntel[t];
    TI.sig = TI.sig.filter(function(s){ return tick - s.tick < INTEL_KEEP; });
    if(TI.carrier && tick - TI.carrier.tick > INTEL_KEEP) TI.carrier = null;
  });
}
// сколько врагов команда "знает" рядом с точкой за последние windowTicks
function intelEstimate(team, x, y, r, windowTicks, z){
  var sameFlTol = typeof FLOOR_HEAD === "number" ? FLOOR_HEAD * 1.5 : 108;
  if(BZ.ids.length && belief[team]){
    // из единого хранилища: враг "здесь", пока его вероятность рядом ≥0.35 —
    // не "пока не прошло N секунд". seen/heard — было ли РЕАЛЬНОЕ наблюдение
    // здесь за окно (для решений "видели недавно")
    var B = belief[team], S = beliefSeen[team], L = beliefLast[team], n = 0, sN = 0, hN = 0, cf = 0, ls = -1;
    Object.keys(B).forEach(function(eid){
      if(S[eid] == null) return;
      if(beliefMassNear(team, eid, x, y, r, z) < 0.35) return;
      n++;
      var lo = L[eid];
      var zOk = z == null || !lo || lo.z == null || (typeof navSameFloorZ === "function" ? navSameFloorZ(lo.z, z, sameFlTol) : Math.abs(lo.z - z) <= sameFlTol);
      if(lo && zOk && tick - lo.tick <= windowTicks && DM.hypot(lo.x-x, lo.y-y) <= r){
        if(lo.src === "spotted"){ sN++; cf = 1; } else { hN++; cf = Math.max(cf, 0.5); }
        ls = Math.max(ls, lo.tick);
      } else cf = Math.max(cf, 0.3);
    });
    return {n: n, seen: sN, heard: hN, conf: cf, last: ls};
  }
  var TI = teamIntel[team], seen = {}, heard = {}, conf = 0, last = -1;
  TI.sig.forEach(function(s){
    if(tick - s.tick > windowTicks) return;
    if(s.x == null || s.y == null || DM.hypot(s.x-x, s.y-y) > r) return;
    if(z != null && s.z != null && !(typeof navSameFloorZ === "function" ? navSameFloorZ(s.z, z, sameFlTol) : Math.abs(s.z - z) <= sameFlTol)) return;
    if(s.type === "spotted"){ seen[s.id] = true; conf = 1; }
    else if(s.type === "sound"){ heard[s.id] = true; conf = Math.max(conf, 0.5); }
    last = Math.max(last, s.tick);
  });
  var nSeen = Object.keys(seen).length, nHeard = Object.keys(heard).length;
  return {n: Math.max(nSeen, nHeard), seen: nSeen, heard: nHeard, conf: conf, last: last};
}
function intelDeathsNear(team, x, y, r, windowTicks){
  return teamIntel[team].sig.filter(function(s){ return s.type === "died" && tick - s.tick <= windowTicks && DM.hypot(s.x-x, s.y-y) < r; }).length;
}
// смерть тиммейта — сигнал для всех + реакция ближних: трейд
// ---- названия зон (редактируются кликом по зоне при включённом слое «зоны») ----
// ZONE_NAMES_BAKED — зашитые в код (присланные через «Экспорт проекта»);
// поверх — правки из этого браузера. Игровая логика опирается на id зон,
// названия только для людей: войс, лог, подписи на карте.
var ZONE_NAMES_BAKED = MAP.zones.names; // из «Экспорт проекта» (сентябрь 2026)
var ZONE_NAMES_KEY = MAP.store + "-zonenames-v1" + ZONES_GEN;
var ZONE_NAMES = {};
(function(){ for(var k in ZONE_NAMES_BAKED) ZONE_NAMES[k] = ZONE_NAMES_BAKED[k];
  try{ var raw = JSON.parse(engineStoreGet(ZONE_NAMES_KEY)||"null"); if(raw && typeof raw === "object") for(var k2 in raw){ if(raw[k2]) ZONE_NAMES[k2] = String(raw[k2]).slice(0,32); else delete ZONE_NAMES[k2]; } }catch(e){}
})();
function saveZoneNames(){ engineStoreSet(ZONE_NAMES_KEY, JSON.stringify(ZONE_NAMES)); }
var ZONE_DEFAULT_LABEL = {Asite:"сайт A", Bsite:"сайт B", CTspawn:"CT-спавн", Tspawn:"T-спавн"};
function zoneById(id){ for(var i=0;i<ZONEMAP.zones.length;i++) if(ZONEMAP.zones[i].id === id) return ZONEMAP.zones[i]; return null; }
// название для людей: своё → стандартное (сайт/спавн) → null
// "Red Room / Red" — первое название основное (его видно на карте и в войсе),
// остальные — варианты для поиска зон по названию из тактик
function zoneMainName(raw){ return raw ? String(raw).split("/")[0].trim() : raw; }
var ZONE_SYNONYMS = MAP.zones.synonyms;
function normZoneName(n){ n = String(n||"").toLowerCase().replace(/\s+/g," ").trim(); return ZONE_SYNONYMS[n] || n; }
function zoneAliases(id){ var raw = ZONE_NAMES[id]; if(!raw) return []; return String(raw).split("/").map(normZoneName); }
var _zbnCache = {};
function zonesByName(name){
  var key = normZoneName(name);
  if(_zbnCache[key]) return _zbnCache[key];
  var out = ZONEMAP.zones.filter(function(z){ return zoneAliases(z.id).indexOf(key) >= 0 && (BZ.nbr[BZ.idx[z.id]]||[]).length; }).map(function(z){ return z.id; });
  if(out.length || BZ.ids.length) _zbnCache[key] = out; return out;   // (v334) до графа зон пустой ответ не запоминаем
}
// точка зоны с таким названием (из нескольких одноимённых — ближайшая к near)
function zonePoint(name, near){
  var ids = zonesByName(name); if(!ids.length) return null;
  var best = null, bd = Infinity;
  ids.forEach(function(id){ var c = BZ.cent[BZ.idx[id]]; var d = near ? DM.hypot(c.x-near.x, c.y-near.y) : 0; if(d < bd){ bd = d; best = c; } });
  return best ? walk(best) : null;
}
function zoneUserName(id){ if(ZONE_NAMES[id]) return zoneMainName(ZONE_NAMES[id]); var z = zoneById(id); return z && z.name ? (ZONE_DEFAULT_LABEL[z.name]||z.name) : null; }
function zoneLabel(id){ return zoneUserName(id) || id; }
// (Д3, скорость: профиль облака — проверка «точка в многоугольнике» ~5 % времени тика, отсюда — перебор всех зон) сетка: в клетке —
// номера зон, чья рамка её задевает, по возрастанию; первая зона по порядку, в которой точка, — та же, что при полном переборе (бит в бит).
// Сетка строится заново, если зоны заменены (applyZoneLayerToData — новые массивы точек) или редактор двигал точку (ZIDX = null, 560)
var ZIDX = null, ZIDX_C = 64;
function zoneIdxOk(){ var Z = ZONEMAP.zones; if(!ZIDX || ZIDX.refs.length !== Z.length) return false;
  for(var i = 0; i < Z.length; i++) if(ZIDX.refs[i] !== Z[i].points) return false; return true; }
function zoneIdxBuild(){
  var cells = {}, refs = [];
  ZONEMAP.zones.forEach(function(z, i){ refs.push(z.points); var P = z.points; if(!P || !P.length) return;
    var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    P.forEach(function(q){ if(q.x < x0) x0 = q.x; if(q.x > x1) x1 = q.x; if(q.y < y0) y0 = q.y; if(q.y > y1) y1 = q.y; });
    for(var cx = Math.floor(x0/ZIDX_C); cx <= Math.floor(x1/ZIDX_C); cx++) for(var cy = Math.floor(y0/ZIDX_C); cy <= Math.floor(y1/ZIDX_C); cy++){
      var k = cx+","+cy; (cells[k] || (cells[k] = [])).push(i); } });
  ZIDX = {cells:cells, refs:refs};
}
function zoneIdAt(x, y){
  if(!zoneIdxOk()) zoneIdxBuild();
  var L = ZIDX.cells[Math.floor(x/ZIDX_C)+","+Math.floor(y/ZIDX_C)]; if(!L) return null;
  for(var i = 0; i < L.length; i++){ var z = ZONEMAP.zones[L[i]]; if(pointInPoly(x, y, z.points)) return z.id; } return null; }
// ---- "войс" (как тимспик): короткие коллы, которые слышит вся команда ----
// где это на карте — простыми словами, по ближайшей известной точке
// from=true — "откуда" (с A), иначе "где" (на A)
function calloutName(x, y, from, z){
  var zid = zoneIdAt3(x, y, z), zn = zid && zoneMainName(ZONE_NAMES[zid]);
  if(zn) return (from ? "с «" : "на «") + zn + "»";
  var C = [[SITES.A,"на A","с A"],[SITES.B,"на B","с B"],
           [GEO.A&&GEO.A.tEntry,"у входа на A","со входа на A"],[GEO.B&&GEO.B.tEntry,"у входа на B","со входа на B"],
           [GEO.A&&GEO.A.tStage,"на подходе к A","с подхода к A"],[GEO.B&&GEO.B.tStage,"на подходе к B","с подхода к B"],
           [GEO.ctMid,"на миде","с мида"],[GEO.tMid,"на миде со стороны T","с мида со стороны T"],
           [GEO.rotator,"на проходе между сайтами","с прохода между сайтами"],
           [CT_SPAWN,"на CT-спавне","с CT-спавна"],[T_SPAWN,"на T-спавне","с T-спавна"]];
  var best = null, bd = Infinity;
  C.forEach(function(c){ if(!c[0]) return; var d = DM.hypot(c[0].x-x, c[0].y-y); if(d < bd){ bd = d; best = c; } });
  return best ? best[from ? 2 : 1] : "?";
}
function voiceLog(team, key, who, text){ intelCallLog(team, "v:"+key, text, who, voiceKind(key, text)); }   // (v264) в панель войса, не в консоль
function aliveCount(team){ return bots.filter(function(b){ return b.team===team && b.alive; }).length; }
// (10) память между раундами: откуда стрелял AWP CT, где CT агрессивно
// пикнули на стороне T, какой сайт T рашили, где рано умирал мидер CT
var RMEM = {awp:[], aggro:[], midDeath:[]};
// зона на "стороне T": до неё от спавна T ближе, чем от спавна CT (агрессия CT)
function tSideZone(x, y){
  var z = bzOf(x, y); if(z < 0) return false;
  ["CT","T"].forEach(function(t){ if(!ED_CACHE[t]){ var sp = t === "CT" ? T_SPAWN : CT_SPAWN, z0 = bzOf(sp.x, sp.y); ED_CACHE[t] = bzDist(z0 >= 0 ? [z0] : []); } });
  return ED_CACHE.CT[z] < ED_CACHE.T[z] * 0.95;   // ED_CACHE.CT — от спавна T
}
function rmemRecent(list, rounds){ return list.filter(function(e){ return roundNum - e.round <= rounds && e.round < roundNum; }); }
// роль игрока соперника по памяти команды: район его привычного места (ctHabit) → опорник A / B, мид; CT-роли — только у CT
function knownRole(o, obsTeam){
  if(!o || o.team !== "CT") return null;
  var h = habitTop(o.id, 2, obsTeam || "T"); if(!h) return null;
  var r = setupRegionAt(h.x, h.y);
  return r === "A" ? "anchorA" : r === "B" ? "anchorB" : r === "mid" ? "mid" : null;
}
function intelTradeMiss(bot){
  return BAL.execErr && bot.prof && hashRand(tick*29 + bot.id.charCodeAt(1)*11) < (1-prof(bot, "disc"))*0.12;
}
function intelKnownKillerPos(team, victim, killer, saw){
  if(!killer) return null;
  if(saw || bots.some(function(o){ return o.alive && o.team === team && (o._visible || []).indexOf(killer) >= 0; }))
    return {x: killer.x, y: killer.y, z: killer.z};
  var BL = beliefLast[team], q = BL && BL[killer.id];
  if(q && tick - q.tick <= 4*TICK_HZ) return {x: q.x, y: q.y, z: q.z};
  var hs = victim && victim.heardSound;
  if(hs && hs.src === killer.id && !(typeof hearIsNadeObj === "function" ? hearIsNadeObj(hs) : (hs.kind === "he" || hs.kind === "bounce")) && tick - hs.tick <= 4*TICK_HZ) return {x: hs.x, y: hs.y, z: hs.z};
  return null;
}
function intelDeath(victim, killer, side){
  if(!victim || roundState !== "live") return;
  var prevVicLkp = (killer && beliefLast && beliefLast[killer.team]) ? beliefLast[killer.team][victim.id] : null;
  // (v519, пак 09.11 п.10; А-38: «убили мид, убили двоих опорников A, а опорник другого сайта до сих пор стоит» — «T у другого сайта» считался
  // по последней позиции уже убитого) смерть видна в киллфиде всем: убитый стирается из памяти команды сразу, одно место, а не в каждом читателе
  ["CT", "T"].forEach(function(t){
    if(beliefLast[t]) delete beliefLast[t][victim.id];
    var ti = teamIntel && teamIntel[t];
    if(ti){
      if(ti.hurt) delete ti.hurt[victim.id];
      if(ti.carrierId === victim.id){ ti.carrierId = null; ti.carrier = null; }
      if(t !== victim.team && Array.isArray(ti.sig)){
        ti.sig = ti.sig.filter(function(sg){ return sg.id !== victim.id; });
      }
    }
  });
  // (изоляция, аудит Codex P-D, 27.11 + Фаза D FoW) убитый видел убийцу — только по единому кадру зрения (видит сейчас или видел ≤ 0,125 с назад, seenRecently).
  // Команда знает мгновенно только если убийцу видел живой тиммейт (liveSaw, радар CS2); иначе посмертный колл убитого идёт через commSend с задержкой 24 тика
  var liveSaw = !!killer && bots.some(function(o){ return o.alive && o !== victim && o.team === victim.team && (o._visible || []).indexOf(killer) >= 0; });
  var saw = !!killer && ((victim._visible || []).indexOf(killer) >= 0 || seenRecently(victim, killer));
  // (изоляция, M-B) RMEM.awp — общий список: свою AWP (CT) команда знает всегда, T — только если убийцу видел убитый или кто-то из T (seenT;
  // киллфид показывает оружие, а не место)
  var kSeen = liveSaw || saw;
  if(killer){
    var secR = (tick - roundStartTick)/TICK_HZ;
    if(killer.team === "CT" && killer.weapon && killer.weapon.key === "AWP") RMEM.awp.push({x:killer.x, y:killer.y, round:roundNum, seenT:kSeen});
    if(killer.team === "CT" && victim.team === "T" && kSeen && secR < 30 && tSideZone(killer.x, killer.y))
      RMEM.aggro.push({x:killer.x, y:killer.y, round:roundNum, id:killer.id});
    if(victim.team === "CT" && victim.tRole === "mid" && secR < 30) RMEM.midDeath.push({round:roundNum});
    ["awp","aggro","midDeath"].forEach(function(k){ if(RMEM[k].length > 12) RMEM[k].shift(); });
  }
  intelPush(victim.team, {type:"died", x:victim.x, y:victim.y, z:victim.z, id:victim.id, conf:1, kid: killer ? killer.id : null, kx: liveSaw ? killer.x : null, ky: liveSaw ? killer.y : null, kz: liveSaw ? killer.z : null});   // кто убил — видно в киллфиде
  if(liveSaw) intelPush(victim.team, {type:"spotted", x:killer.x, y:killer.y, z:killer.z, id:killer.id, by:victim.id, conf:1});
  else if(saw) commSend(victim.team, {type:"spotted", x:killer.x, y:killer.y, z:killer.z, id:killer.id, by:victim.id, conf:1}, victim.id, 24);
  // (00_PLAN, аудит 2.2, 05.11) не видел, кто убил, — «убили откуда-то с …» говорит в войс сам погибший (voice: teamDeath, с задержкой фразы),
  // а не мгновенно в память команды (было: intelPush «sound» ±90 px в тик смерти — раньше, чем это можно сказать)
  var place = calloutName(victim.x, victim.y, false, victim.z);
  var mine = aliveCount(victim.team), theirs = aliveCount(victim.team === "CT" ? "T" : "CT");
  if(mine > 0){
    voiceLog(victim.team, "die"+victim.id, victim.id, (killer ? (saw ? "меня сняли "+calloutName(killer.x, killer.y, true, killer.z) : "меня сняли "+place+" — не видел кто") : "меня убили "+place)+
      ". "+mine+" на "+theirs);
  }
  if(mine === 1 && theirs >= 2){
    var last = bots.filter(function(o){ return o.team === victim.team && o.alive; })[0];
    if(last) voiceLog(victim.team, "clutch", last.id, "1 на "+theirs+" — "+
      (teamSaving(victim.team) ? "сейвлюсь" :
       victim.team === "CT" && bomb && bomb.state !== "planted" ? "тяну время" :
       victim.team === "T" && bomb && bomb.state === "planted" ? "сижу на бомбе" : "по одному"));
  }
  // (AUD-001/002) Вычисляем фактическую видимость жертвы убийцей / командой ДО записи kill-сигнала и _dl
  var vicVisSpd = (victim.px != null && victim.py != null) ? DM.hypot(victim.x - victim.px, victim.y - victim.py) * TICK_HZ : 0;
  var kSawVic = !!killer && ((killer._visible || []).indexOf(victim) >= 0 || seenRecently(killer, victim));
  var kTeamSawVic = kSawVic || (!!killer && bots.some(function(o){ return o.alive && o.team === killer.team && (o._visible || []).indexOf(victim) >= 0; }));
  var killPos = kTeamSawVic ? {x: victim.x, y: victim.y, z: victim.z} : (prevVicLkp ? {x: prevVicLkp.x, y: prevVicLkp.y, z: prevVicLkp.z} : null);
  var killPosKnown = !!killPos;
  var killPosSrc = kTeamSawVic ? "saw" : (prevVicLkp ? "lkp" : "none");
  var vicRole = killer ? knownRole(victim, killer.team) : null;
  var kpKnown = killer ? intelKnownKillerPos(victim.team, victim, killer, liveSaw) : null;
  recordKillEvent(victim.team, {
    victimId: victim.id, killerId: killer ? killer.id : null,
    victimPos: {x: victim.x, y: victim.y, z: victim.z},
    killerPos: liveSaw ? {x: killer.x, y: killer.y, z: killer.z} : (kpKnown ? {x: kpKnown.x, y: kpKnown.y, z: kpKnown.z} : null),
    posKnown: !!(liveSaw || kpKnown),
    posSource: liveSaw ? "liveSaw" : saw ? "victimSaw" : kpKnown ? "lkp_or_heard" : "none",
    by: victim.id, role: victim.tRole || null
  });
  // команда убийцы тоже знает факт киллфида (роль — только по памяти команды), но координаты — только если видела жертву или имела LKP
  if(killer){
    intelPush(killer.team, {
      type:"kill",
      x: killPos ? killPos.x : null, y: killPos ? killPos.y : null, z: killPos ? killPos.z : null,
      posKnown: killPosKnown, posSource: killPosSrc,
      id:victim.id, role:vicRole, by:killer.id, conf:1
    });
    recordKillEvent(killer.team, {
      victimId: victim.id, killerId: killer.id,
      victimPos: killPos, killerPos: {x: killer.x, y: killer.y, z: killer.z},
      posKnown: killPosKnown, posSource: killPosSrc,
      by: killer.id, role: vicRole
    });
  }
  if(victim.team === "T" && !(bomb && bomb.state === "planted")) tDeathAdd(victim);
  // журнал смертей для IGL: кто, где, в какой фазе, откуда стреляли, разменяли ли
  if(teamTac.T && bomb && bomb.state !== "planted"){
    var TTd = teamTac.T; TTd._dl = TTd._dl || [];
    if(victim.team === "T"){
      var kx0 = kpKnown ? kpKnown.x : null, ky0 = kpKnown ? kpKnown.y : null;
      TTd._dl.push({t:"T", tick:tick, x:victim.x, y:victim.y, kx:kx0, ky:ky0, kid:killer ? killer.id : null, role:victim.tRole, phase:TTd.phase, traded:false});
    } else {
      TTd._dl.push({t:"CT", tick:tick, x: killPos ? killPos.x : null, y: killPos ? killPos.y : null, posKnown: killPosKnown, phase:TTd.phase});
      // CT умер в течение 3с после нашей смерти от ЕГО же руки / рядом — наш размен
      TTd._dl.forEach(function(e){ if(e.t === "T" && !e.traded && tick - e.tick < 3*TICK_HZ && (e.kid === victim.id || (killPos && e.x != null && DM.hypot(e.x-killPos.x, e.y-killPos.y) < 600))) e.traded = true; });
    }
  }
  // (изоляция, M-B + Фаза D FoW) место погибшего знает команда убийцы только если убийца действительно видел жертву (без дыма/спины/стены)
  if(kSawVic && killer.team !== victim.team && vicVisSpd < 40 && !(bomb && bomb.state === "planted")) habitAdd(victim.id, victim.x, victim.y, 1, killer.team);
  // ---- размен как рефлекс (про-уровень: тиммейт умер рядом — ближайший
  // сразу выходит на убийцу, пока тот перезаряжается/меняет позицию; это
  // срывает бота с тактики на ~3.5с). Разменивают 1–2 ближайших ПО ПУТИ.
  var traders = [];
  if(killer && killer.alive && kpKnown){
    var kp = {x: kpKnown.x, y: kpKnown.y};
    var cands = [];
    bots.forEach(function(o){
      if(!o.alive || o.team !== victim.team || o === victim || o.planting || o.defusing || o._sawEnemy) return;
      // (v368, владелец: «тот, кто несёт бомбу, может так же стрелять; ранят — отойдёт, как любой, или отдаст бомбу») носитель меняет,
      // как все; раненый уходит (lowHpBack) или отдаёт бомбу (bombPassTick, HP ≤ 30) — общие правила. Раньше при 3+ живых не менял
      // (v154) снайпер и лёркер T в дефолте на размен не срываются: у про их роль — держать свою линию
      if(!(bomb && bomb.state === "planted") && ((o.weapon && o.weapon.key === "AWP") || (o.team === "T" && o.tRole === "lurker" && teamTac.T && teamTac.T.phase === "setup"))) return;
      if(o.team === "T" && bomb && bomb.state === "carried" && bomb.carrier === o && teamTac.T && teamTac.T.phase === "setup" && SITES[teamTac.T.site] && aliveCount("T") > 2){
        var sPtT = SITES[teamTac.T.site];
        var leadAlive = bots.filter(function(m){ return m !== o && m.team === o.team && m.alive && (m.tRole === "entry" || m.tRole === "support"); });
        if(leadAlive.length){
          var minLeadT = Math.min.apply(null, leadAlive.map(function(m){ return DM.hypot(m.x - sPtT.x, m.y - sPtT.y); }));
          if(DM.hypot(victim.x - sPtT.x, victim.y - sPtT.y) < Math.max(450, minLeadT + 40)) return;
        }
      }
      if(!nearP(o.x, o.y, o.z, victim.x, victim.y, victim.z, TRADE_R)) return;   // (v248) разменивает тот, кто рядом (как у про)
      var L = polyLen(pathPts(o.x, o.y, victim.x, victim.y, o.z, victim.z));
      if(L <= 480) cands.push({b:o, L:L});
    });
    cands.sort(function(a, c){ return a.L - c.L; });
    // (v248) этот убийца уже убил нашего рядом за последние 5 с (тот шёл менять) — в тот же угол по одному
    // не идём: менять только вдвоём; один — держит/обходит (_avoidPeek ниже)
    var chainK = killer && (teamIntel[victim.team].sig || []).some(function(sg){ return sg.type === "died" && sg.id !== victim.id && tick - sg.tick <= 5*TICK_HZ && sg.tick < tick &&
      DM.hypot(sg.x-victim.x, sg.y-victim.y) <= 300 && sg.kid === killer.id; });
    if(chainK && cands.length < 2) cands = [];
    if(cands[0]) traders.push(cands[0]);
    if(cands[1] && cands[1].L <= (450) && aliveCount(victim.team) >= 3) traders.push(cands[1]);
    if(chainK && traders.length < 2) traders = [];   // вдвоём или никак
    traders.forEach(function(T, k){
      var o = T.b;
      if(teamSaving(o.team)) return;   // (v247) команда сейвит — не меняем
      if(intelTradeMiss(o)){ noteMistake(o, "не разменял "+victim.id); return; }
      // выходит НЕ в ту же точку, где умер тиммейт (туда у убийцы уже стоит
      // прицел), а под другим углом — чтобы тому пришлось доводить прицел
      var swAll = pickSpots("tradeR"+o.id, {x:victim.x, y:victim.y}, 5, {noCache:true, team: side, rMax:170, minGap:30, see:[kp]}), swC = swAll.filter(function(q){ return !spotTaken(o, q); });   // (v370) не в одну точку с напарником
      if(!swC.length) swC = swAll;
      var aV = DM.atan2(victim.y-kp.y, victim.x-kp.x), sw = null, sBest = -1;
      swC.forEach(function(q){ var da = Math.abs(DM.wrapPi(DM.atan2(q.y-kp.y, q.x-kp.x)-aV));
        var sc = Math.min(da, 0.8) - DM.hypot(q.x-o.x, q.y-o.y)/1500; if(sc > sBest){ sBest = sc; sw = q; } });
      sw = sw || {x:victim.x, y:victim.y};
      if(!intentProposeTask(o, sw, kp, true, "tradeR", { renew: true, renewWhy: "call" }).ok) return;   // (v378) занят задачей важнее размена (бомба, сейв) — арбитр места
      taskSetProbeLock(o, 0);
      tradeStart(o, {x:victim.x, y:victim.y}, kp);
      knowIntel(o, {x:kp.x, y:kp.y, z:kp.z, tick:tick, src:"call"}, "trade");
      if(k === 0) voiceLog(o.team, "trade"+victim.id, o.id, "размен за "+victim.id+"!");
    });
  }
  // ---- подмена (v272, просьба владельца 13.10; из «мозга 2» — tdefRefill, rebuild-v238 12_t_default.js): свой погиб, а
  // рядом никого (менять некому) — его место занимает ближайший из тех, у кого рядом есть напарник (пара не разваливается
  // в одиночку). Знание — войс «минус <место>». У про после смерти до планта к месту смерти (≤400 px) за 15 с никто не
  // приходит в 10 % (T) / 14 % (CT) случаев, у ботов v269 — в 23–24 % / 19–20 % (88 демок; tools/measure/audit/refill.py).
  // Держит место, пока план не сдвинулся: у T — до смены фазы (подготовка → выход), у CT — пока не «играем ретейк»; ≤ 15 с.
  // (13.10, владелец: «подмена — как у про, везде») T — и в подготовке, и на выходе; CT — всегда, кроме «их больше — играем ретейк»
  var fillPh = victim.team === "T" ? !!(teamTac.T && /^(setup|execute)$/.test(teamTac.T.phase)) : !(teamTac.CT && teamTac.CT.playRetake);
  // (v359, отметка владельца р6: роумер m0NESY в Palace «не идёт помогать, хотя 2 раза мог убить, даже после смерти тиммейта
  // остаётся в Palace» — 2 CT живы, а подмена шла только при 3+ и только тем, у кого рядом напарник) свой рядом (по пути ≤ FILL_NEAR)
  // подменяет и в одиночку и при двух живых: дыра у него под боком, его место от этого не открывается
  if(!traders.length && fillPh && !(bomb && bomb.state === "planted") && aliveCount(victim.team) >= 2 && !teamSaving(victim.team)){
    var fc = victim.post && DM.hypot(victim.post.x-victim.x, victim.post.y-victim.y) < 600 ? {x:victim.post.x, y:victim.post.y} : {x:victim.x, y:victim.y};
    var fl = kpKnown ? {x:kpKnown.x, y:kpKnown.y} : ((victim.post && victim.post.look) || null);
    var fBest = null, fL = Infinity;
    // решает по тому, что знает команда (владелец 13.10: «умно, а то будут дырки в защите»): место ещё кто-то держит (свой
    // ≤400 px) — подменять незачем; уходит только тот, чьё место остаётся под присмотром (рядом напарник ≤ TRADE_R) и у кого
    // самого не горячо (команда не знает врагов в 600 px за последние 4 с — иначе ушёл бы из-под контакта и открыл свой вход)
    var covered = bots.some(function(m){ return m !== victim && m.alive && m.team === victim.team && DM.hypot(m.x-fc.x, m.y-fc.y) <= 400; });
    if(!covered) bots.forEach(function(o){
      if(!o.alive || o.team !== victim.team || o === victim || o.planting || o.defusing || o._sawEnemy || o._tradeLock || o._fillLock) return;
      if(o.team === "T" && (o.tRole === "lurker" || (bomb && bomb.carrier === o))) return;
      // (v560, В92, разбор владельца 11.11: «путь fill ведёт на другой конец карты, потом точка отменяется — и обратно») подменять идёт только тот,
      // кто под боком (по пути ≤ FILL_NEAR) — при любом числе живых; раньше при трёх и больше живых — ближайший без предела (AWP с выхода на B
      // отправили на T Ramp: 1315 по пути)
      if(DM.hypot(o.x-fc.x, o.y-fc.y) > FILL_NEAR) return;
      var L = polyLen(pathPts(o.x, o.y, fc.x, fc.y, o.z)), near = L <= FILL_NEAR;
      if(!near) return;
      if(L < fL){ fL = L; fBest = o; }
    });
    if(fBest){
      // (v561, этап 5 docs/tasks/PLAN_TACTICS_V2.md; PRO_PLAY §6з: «подмена — сохранить функцию, а не пройти маршрут») задача погибшего — держать
      // линию на fl; подменяющий берёт её с ближайшего к себе пригодного места (видит fl, в пределах FILL_FUNC_R от места погибшего), а не идёт
      // точно в его точку
      var fpC = fl ? pickSpots("fill"+fBest.id, {x:(fc.x+fBest.x)/2, y:(fc.y+fBest.y)/2}, 4, {noCache:true, team: side, rMax:FILL_FUNC_R, minGap:30, see:[fl]})
        .filter(function(q){ return DM.hypot(q.x-fc.x, q.y-fc.y) <= FILL_FUNC_R; })
        .sort(function(p, q){ return DM.hypot(p.x-fBest.x, p.y-fBest.y) - DM.hypot(q.x-fBest.x, q.y-fBest.y); }) : [];
      var fp = fpC[0] || (fl && pickSpots("fill"+fBest.id, fc, 1, {noCache:true, team: side, rMax:170, minGap:30, see:[fl]})[0]) || fc;
      if(intentProposeTask(fBest, fp, fl, true, "fill").ok){ taskSetFillLock(fBest, {until: tick + 15*TICK_HZ, team: victim.team, pt: fp, ph: victim.team === "T" ? teamTac.T.phase : null});
      voiceLog(victim.team, "fill"+victim.id, fBest.id, "закрываю "+calloutName(fc.x, fc.y).replace(/^на /, "")+" за "+victim.id); }
    }
  }
  // IGL: энтри сняли на выходе — вторая волна не пикает тот же угол "в лоб":
  // ближайший с флешкой кидает поп-флешку на убийцу, размен идёт под неё
  if(victim.team === "T" && killer && killer.alive && kpKnown && teamTac.T && teamTac.T.phase === "execute" &&
     (victim.tRole === "entry" || !teamTac.T._popDone)){
    var kpF = {x: kpKnown.x, y: kpKnown.y, z: kpKnown.z};
    var flcList = bots.filter(function(o){ return o.alive && o.team === "T" && o !== victim && o.nades && o.nades.flash > 0 && !o.planting &&
      !(bomb.state === "carried" && bomb.carrier === o) && DM.hypot(o.x-victim.x, o.y-victim.y) < 750; })
      .sort(function(a, c){ var ta = traders.some(function(T){ return T.b === a; }) ? 200 : 0, tc = traders.some(function(T){ return T.b === c; }) ? 200 : 0;
        return (DM.hypot(a.x-victim.x, a.y-victim.y) + ta) - (DM.hypot(c.x-victim.x, c.y-victim.y) + tc); });
    var flc = null;
    var popWaitIds = traders.map(function(T){ return T.b.id; });
    for(var fi = 0; fi < flcList.length; fi++){
      var flCand = flcList[fi];
      if(intentProposeNade(flCand, "flash", kpF, "поп на убийцу "+victim.id, {
        now: true, range: 900,
        acceptAction: {
          popDone: true,
          waitPopIds: popWaitIds,
          waitPopUntil: tick + Math.round(1.2*TICK_HZ),
          waitPopKey: "pop:поп на убийцу "+victim.id,
          voice: { key: "pop"+victim.id, senderId: flCand.id, txt: "даю флешку "+calloutName(kpF.x, kpF.y, false, kpF.z)+" — меняйте под неё!" }
        }
      }).ok){
        flc = flCand; break;
      }
    }
  }
  bots.forEach(function(b){
    if(!b.alive || b.team !== victim.team) return;
    if(traders.some(function(T){ return T.b === b; })) return;
    var d = DM.hypot(b.x-victim.x, b.y-victim.y);
    if(d > 550) return;
    // размен уже взял ближайший — остальные не лезут в тот же прострелянный угол
    if(traders.length){ knowAvoidPeek(b, {x:victim.x, y:victim.y}, 8); return; }
    // "меня убили отсюда" — ближние тиммейты смотрят туда и идут разменивать
    if(intelTradeMiss(b)){ noteMistake(b, "не разменял "+victim.id); return; }
    // стрелка не видели и он не рядом — это не трейд, а второй пик в тот же
    // прострелянный угол: не лезть туда же ~8с (держать, ждать, обходить)
    if(!kpKnown || (killer && DM.hypot(kpKnown.x-b.x, kpKnown.y-b.y) > 650)){
      knowAvoidPeek(b, {x:victim.x, y:victim.y}, 8);
      return;
    }
    tradeAlertSet(b, 150);
    if(killer && kpKnown){ knowIntel(b, {x:kpKnown.x, y:kpKnown.y, z:kpKnown.z, tick:tick, src:"call"}, "trade"); }
  });
}
function voiceSpeaker(team, preferId, refPt){
  if(preferId && preferId !== team && preferId !== "IGL" && preferId !== "CT" && preferId !== "T"){
    var pb = teamBot(preferId);
    if(pb && pb.alive && pb.team === team) return pb.id;
  }
  var mates = bots.filter(function(o){ return o.team === team && o.alive; });
  if(refPt && refPt.x != null && refPt.y != null && mates.length){
    var nearB = null, bestD = 750;
    mates.forEach(function(o){
      var d = DM.hypot(o.x - refPt.x, o.y - refPt.y);
      if(d <= bestD){ bestD = d; nearB = o; }
    });
    if(nearB) return nearB.id;
  }
  var pool = mates.length ? mates : bots.filter(function(o){ return o.team === team; });
  if(!pool.length) return null;
  var roleFn = typeof ctRoleRead === "function" ? ctRoleRead : function(o){ return o.tRole; };
  pool.sort(function(a, c){
    var ia = typeof prof === "function" ? prof(a, "iq") : 0.5;
    var ic = typeof prof === "function" ? prof(c, "iq") : 0.5;
    if(Math.abs(ic - ia) > 1e-6) return ic - ia;
    var ra = team === "T" ? (a.tRole === "igl" ? 0 : 1) : (roleFn(a) === "rotator" ? 0 : 1);
    var rc = team === "T" ? (c.tRole === "igl" ? 0 : 1) : (roleFn(c) === "rotator" ? 0 : 1);
    return ra - rc;
  });
  return pool[0].id;
}
// лог коллов — не спамить: раз в 4с на команду+зону и по тексту
function intelCallLog(team, key, text, who, kind){
  var L = teamIntel[team].lastCall;
  if(L[key] && tick - L[key] < 4*64) return;
  if(text && L["txt:" + text] && tick - L["txt:" + text] < 4*64) return;
  L[key] = tick;
  if(text) L["txt:" + text] = tick;
  if(!who || who === team || who === "IGL" || who === "CT" || who === "T"){
    who = voiceSpeaker(team, null, null);
  }
  if(kind){
    if(typeof aliveCount !== "function" || aliveCount(team) > 1) voiceFeed(team, who, text, kind);
    else logEvent(text);
  } else logEvent(text);
}
// (17.11, перестройка, дубль 8 → Этап 8.0.2: перенос на единое ограничение "tradeHold" в INTENT_STATE.constraints)
function tradeStart(o, at, kp){
  simEvIn("tradeStart", arguments);
  var u = tick + Math.round(3.5*TICK_HZ);
  o._tradeLock = {until: u, at: at, kp: kp};
  if(typeof intentConstraintSet === "function") intentConstraintSet(o, "tradeHold", u, { at: at ? { x: at.x, y: at.y } : null });
}
function tradeAlertSet(b, ticks){
  if(typeof intentConstraintSet === "function") intentConstraintSet(b, "tradeHold", tick + ticks, { alert: true });
}
function tradeGoing(b){ return !!(b._tradeLock && b._tradeLock.until > tick); }
function tradeAlert(b){ return typeof intentConstraintHas === "function" ? intentConstraintHas(b, "tradeHold") : false; }
function tradeEnd(b, all){
  b._tradeLock = null;
  if(all && typeof intentConstraintClear === "function") intentConstraintClear(b, "tradeHold");
}
// (17.11, перестройка — модули) хранилища знания команды сбрасывают / подменяют только через свой файл: индекс зон (редактор зон 560),
// кэш «зоны по названию» (reach, lineup-editor), память раунда RMEM (память матча 130). Импорт модуля — только для чтения
function zoneIndexReset(){ ZIDX = null; }
function zoneNameCacheReset(){ _zbnCache = {}; }
function rmemSet(v){ RMEM = v; }
