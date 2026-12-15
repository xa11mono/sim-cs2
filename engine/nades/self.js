// [хозяева: nadeReact, nadeSetHeDone, selfNadeTick] ---------- тактическое использование ----------
var nadeFlags = {};
var comboCd = {}; // раздел 11.1: кулдаун комбо-гранаты на конкретного замеченного врага
function antiEco(team){
  var me = teamEco[team];
  // не "знаем" чужой закуп, а читаем: по оружию, которое реально увидели
  // (первые контакты), иначе — по оценке денег до раунда
  var R = teamIntel[team] && teamIntel[team].buy;
  var enEco = (R && R.read) ? R.read === "eco" : !!(me && me.enemyGuess && me.enemyGuess.eco);
  return !!(me && (me.roundType === "full" || me.roundType === "half" || me.roundType === "force") && enEco);   // (v559) и форс: винтовки есть — есть что отдать
}
// (13) инфа о закупе врага по первым контактам: увидели — запомнили, с чем он.
// Двое+ с пистолетами → эко; хоть одна винтовка/AWP → закуп (эко-оценка снимается)
function buyReadSee(team, eid, by){
  var e = bots.filter(function(o){ return o.id === eid; })[0]; if(!e || !e.alive) return;
  var TI = teamIntel[team], R = TI.buy || (TI.buy = {seen:{}, n:0, pistols:0, rifles:0, smg:0, read:null});
  // (изоляция, аудит Codex P-C, 27.11) видимое тому, кто увидел (by), основное (seenPrimary: в руках; на спине — если видна спина); не видно —
  // «пистолет» до тех пор, пока этого же врага не увидят с основным. Было: скрытый слот e.primary всегда
  var k = seenPrimary(e, bots.filter(function(o){ return o.id === by; })[0]), W = k && WEAPONS[k];
  if(R.seen[eid] && !(k && R.seen[eid] === "pistol")) return;
  // (v293, владелец 14.10) пистолетка — у всех пистолеты, это не эко: оценку закупа по оружию не делаем
  if(teamEco[team] && teamEco[team].roundType === "pistol") return;
  if(R.seen[eid]){ R.pistols--; R.n--; }
  R.seen[eid] = k || "pistol"; R.n++;
  if(!W) R.pistols++; else if(W.price >= 2000) R.rifles++; else R.smg++;
  var prev = R.read;
  var gEco = !!(teamEco[team] && teamEco[team].enemyGuess && teamEco[team].enemyGuess.eco);
  if(R.rifles >= 2 || (R.rifles >= 1 && R.smg >= 1) || (R.rifles >= 1 && !gEco && R.pistols === 0) || (R.smg >= 2)) R.read = "buy";
  else if(R.pistols >= 2 && R.rifles === 0) R.read = "eco";
  else if(R.rifles === 1 && (gEco || R.pistols >= 1)) R.read = "force";
  else if(R.pistols >= 1 && R.n === 1) R.read = R.read || null;
  if(R.read && R.read !== prev){
    var mate = bots.filter(function(o){ return o.team === team && o.alive; })[0];
    var rMsg = R.read === "eco" ? "у них пистолеты ("+R.pistols+" видели) — эко, не лезем в упор, держим дистанцию"
      : R.read === "force" ? "у них "+(W ? W.name : "винтовка")+" — похоже форс/сейв"
      : "у них закуп — "+(W ? W.name : "винтовка");
    if(mate) voiceLog(team, "buy"+R.read, mate.id, rMsg);
    var rLbl = R.read === "eco" ? "эко" : R.read === "force" ? "форс/сейв" : "закуп";
    logEvent(team+": закуп врага по контактам — "+rLbl+" (видели: "+R.n+", винтовок "+R.rifles+", пистолетов "+R.pistols+")");
  }
}
function nadeCombos(){
  ["CT","T"].forEach(function(team){
    if(typeof teamIntel === "undefined") return;
    var mine = bots.filter(function(b){ return b.team===team && b.alive; });
    if(mine.length < 2) return;
    if(roundGoal(team) === "keepGuns") return; // (v559) цель «не отдать винтовки» — против эко комбо-гранаты не тратим
    var sig = teamIntel[team].sig, seen = {};
    for(var i=sig.length-1;i>=0;i--){
      var s = sig[i]; if(s.type !== "spotted") continue;
      if(tick - s.tick > 20) continue; // только очень свежий контакт — комбо не по старой памяти
      if(!seen[s.id] && bots.some(function(o){ return o.id === s.id && o.alive; })) seen[s.id] = s;   // (Д20) убит — в киллфиде, комбо не по нему
    }
    Object.keys(seen).forEach(function(eid){
      var key = team+":"+eid;
      if(tick < (comboCd[key]||0)) return;
      var s = seen[eid];
      if(fires.some(function(f){ return DM.hypot(f.x-s.x, f.y-s.y) < 100; })) return;
      var cands = mine.filter(function(b){
        var dd = DM.hypot(b.x-s.x, b.y-s.y);
        return !b.nadeTask && !b.planting && !b.defusing && !b._sawEnemy &&
               dd >= 140 && dd <= NADE_THROW_RANGE && // не кидать себе под ноги в упор
               (fireNadeCount(b.nades)>0 || b.nades.he>0 || b.nades.flash>0);
      });
      if(mine.some(function(o){ return o.alive && !cands.includes(o) && DM.hypot(o.x-s.x, o.y-s.y) < 130; })) return;
      if(cands.length < 2) return;
      cands.sort(function(a,b2){ return DM.hypot(a.x-s.x,a.y-s.y) - DM.hypot(b2.x-s.x,b2.y-s.y); });
      var order = ["molly","he","flash"], typesUsed = {}, thrown = 0;
      for(var ci=0; ci<cands.length && thrown<2; ci++){
        var b = cands[ci];
        var t = order.filter(function(tp){ return (tp === "molly" ? fireNadeCount(b.nades) > 0 : b.nades[tp]>0) && !typesUsed[tp]; })[0];
        if(!t) continue;
        var rt = t === "molly" ? fireNadeOwned(b) : t;
        if(team === "T" && (!bomb || bomb.state !== "planted") && typeof npCanUse === "function" && !npCanUse(b, rt, "now", null)) continue;
        if(!intentProposeNade(b, rt, {x:s.x, y:s.y}, "комбо по "+eid, {now:true, eid:eid}).ok) continue;   // (этап B, М4) отказ — следующий кандидат
        typesUsed[t] = true; thrown++;
      }
      if(thrown >= 2){
        comboCd[key] = tick + 16*TICK_HZ;
        logEvent(team+" комбо-граната по "+eid+": "+Object.keys(typesUsed).join("+"));
      }
    });
  });
}
// ---- (v244, из переделки) гранаты «себе» по своему знанию ----
//  • смок под плант: носитель на сайте, по его знанию кто-то видит точку планта — смок на себя;
//  • флешка под выход: путь через ~250 px выведет на место, где по знанию может стоять враг (весомая
//    гипотеза; без инфы — типичное место врага, которое бот ещё не видел пустым, и только близкое к выходу).
// Бросок — через assignNade (одно место броска). Числа SELF — проектные числа переделки.
var SELF = {
  every:   8,    // как часто бот сверяется, тиков
  threatW: 0.5,  // проектное число: весомая гипотеза врага (как угроза на угол в переделке)
  ahead:   250,  // проектное число: через сколько px пути он выйдет на линию врага
  far:     700,  // проектное число: и не дальше стольких px до врага
  cone:    75,   // проектное число: и не шире стольких ° от направления хода
  spotNear: 350, // проектное число: типичное место без инфы — не дальше стольких px от точки выхода
  sightR:  900   // проектное число: смок под плант — гипотеза врага с линией на точку не дальше стольких px
};
// (v294) стоит ли кидать гранату «на всякий случай» (без увиденного врага): команда ждёт там врага — масса знания (belief) в зоне
// точки и соседних зонах в 300 px ≥ 0,3 врага, или свежая инфа (видели/слышали за 4 с) в 500 px. Числа — проектные
var NADE_WORTH = {r:300, mass:0.3, infoR:500, infoT:4};
function nadeWorth(team, pt){
  var zl = [];
  BZ.cent.forEach(function(c, i){ if(c && DM.hypot(c.x-pt.x, c.y-pt.y) <= NADE_WORTH.r) zl.push(i); });
  var z0 = bzOf(pt.x, pt.y); if(z0 >= 0 && zl.indexOf(z0) < 0) zl.push(z0);
  if(zl.length && beliefCount(team, zl) >= NADE_WORTH.mass) return true;
  var e = intelEstimate(team, pt.x, pt.y, NADE_WORTH.infoR, NADE_WORTH.infoT*TICK_HZ);
  return e.seen + e.heard > 0;
}
function selfHyps(b, fn){
  var list = typeof threatKnownEnemies === "function" ? threatKnownEnemies(b, {includeVisible: false, includeLkp: false, includeSounds: false, includeHyps: true, minW: SELF.threatW, maxDist: 4000}) : [];
  for(var i = 0; i < list.length; i++) fn(list[i], list[i].id);
}
// смок под плант: бомба у своего, выход на сайт плана идёт (execute) и носитель уже на дистанции броска от сайта —
// кто из T может (сам носитель или свой рядом), кидает смок на точку планта, если по его знанию её кто-то видит.
// (v245) раньше — только когда носитель уже стоит на сайте: он сразу ставил бомбу, смок не успевал ни разу
function selfPlantSmoke(b){
  if(b.team !== "T" || b.nades.smoke <= 0 || !bomb || bomb.state !== "carried" || !bomb.carrier || !bomb.carrier.alive) return false;
  var npMom = typeof npMomentNow === "function" ? npMomentNow(b) : "now";
  if(typeof npCanUse === "function" && !npCanUse(b, "smoke", npMom, null)) return false;
  var tt = teamTac.T, k = tt && tt.site; if(!k || !SITES[k] || tt.phase !== "execute" || nadeFlags["plantSmoke"+k]) return false;
  if(typeof EXU !== "undefined" && EXU && EXU.items){
    var hasComboSmoke = Object.keys(EXU.items).some(function(ek){
      var it = EXU.items[ek];
      return it && it.site === k && it.type === "smoke" && (it.state === "assigned" || it.state === "flying" || it.state === "forming" || it.state === "ready");
    });
    if(hasComboSmoke) return false;
  }
  var p = {x:SITES[k].x, y:SITES[k].y}, c = bomb.carrier;
  if(smokeCovered(p.x, p.y, b.team, SITES[k].z)) return false;
  if(DM.hypot(c.x-p.x, c.y-p.y) > NADE_THROW_RANGE || DM.hypot(b.x-p.x, b.y-p.y) > NADE_THROW_RANGE) return false;
  if(smokes.some(function(q){ return DM.hypot(q.x-p.x, q.y-p.y) < smokeRadiusNow(q); })) return false;
  var seen = null;
  selfHyps(b, function(h){ if(!seen && DM.hypot(h.x-p.x, h.y-p.y) <= SELF.sightR && hasVision(h.x, h.y, p.x, p.y)) seen = h; });
  // инфы нет — типичные места CT, которые бот ещё не видел пустыми (знание карты), откуда видно точку
  if(!seen && b.know) (b.know.spots || []).forEach(function(q){ if(!seen && q.open && knowSpotReach(q) && DM.hypot(q.x-p.x, q.y-p.y) <= SELF.sightR && hasVision(q.x, q.y, p.x, p.y)) seen = q; });
  if(!seen) return false;
  if(!intentProposeNade(b, "smoke", p, "смок под плант — точку видно с " + calloutName(seen.x, seen.y), {now:true}).ok) return false;
  nadeFlags["plantSmoke"+k] = true;
  if(b !== c) voiceLog("T", "psm"+k, b.id, "даю смок под плант " + k);
  return true;
}
function selfExitFlash(b){
  if(b.nades.flash <= 0 || !(b.path && b.pathIdx < b.path.length) || b.heading === undefined || b.curSpeed < 30) return false;
  if(b.team === "T" && (!bomb || bomb.state !== "planted") && typeof npCanUse === "function" && !npCanUse(b, "flash", "now", null)) return false;
  var cone = SELF.cone*Math.PI/180, cands = [];
  b._selfDone = (b._selfDone && b._selfDone.r === roundNum) ? b._selfDone : {r: roundNum};
  function ahead(x, y){ var d = DM.hypot(x-b.x, y-b.y); if(d > SELF.far || d < 60) return false;
    var a = DM.atan2(y-b.y, x-b.x) - b.heading; return Math.abs(DM.atan2(DM.sin(a), DM.cos(a))) <= cone; }
  selfHyps(b, function(h, id){ if(ahead(h.x, h.y)) cands.push({x:h.x, y:h.y, w:h.weight, key:id+":"+h.zone, info:true}); });
  if(!cands.length && b.know && b.know.alive) (b.know.spots || []).forEach(function(p){
    if(p.open && knowSpotReach(p) && ahead(p.x, p.y)) cands.push({x:p.x, y:p.y, w:0, key:"spot:"+p.id, info:false}); });
  var best = null;
  cands.forEach(function(c){
    if(b._selfDone[c.key] || hasLOS(b.x, b.y, c.x, c.y, b.z)) return;   // уже на линии — это бой, не выход
    var px = b.x, py = b.y, run = 0, ex = null;
    for(var i = b.pathIdx; i < b.path.length && run <= SELF.ahead; i++){
      var q = b.path[i]; run += DM.hypot(q[0]-px, q[1]-py); px = q[0]; py = q[1];
      if(run <= SELF.ahead && hasLOS(px, py, c.x, c.y, q[2] != null ? q[2] : b.z, c.z != null ? c.z : visFloorAt(c.x, c.y, q[2] != null ? q[2] : b.z))){ ex = {x:px, y:py}; break; }
    }
    if(!ex) return;
    if(bots.some(function(m){ return m !== b && m.alive && m.team === b.team && DM.hypot(m.x-ex.x, m.y-ex.y) < 150; })) return;   // свой уже там
    if(!c.info && DM.hypot(c.x-ex.x, c.y-ex.y) > SELF.spotNear) return;   // дальний угол без инфы — прицелом
    // (v294) типичное место без инфы — только если команда там врага ждёт (у CT «типичное место Connector» рвалось у врага в 38 %)
    if(!c.info && !nadeWorth(b.team, c)) return;
    var d = DM.hypot(c.x-b.x, c.y-b.y);
    // (v555, владелец 11.11: «флешка летит в типичное место, где врага нет — брать типичное место, где он вероятнее; флешек не меньше») типичное
    // место без инфы — по тому, насколько команда ждёт врага именно там (карта команды по его зоне), а не ближайшее; инфа — по-прежнему первой
    if(!c.info){ var zc = bzOf(c.x, c.y); c.w = zc >= 0 ? beliefCount(b.team, [zc]) : 0; }
    if(!best || (c.info && !best.c.info) || (c.info === best.c.info && (c.w > best.c.w || (c.w === best.c.w && d < best.d)))) best = {c:c, ex:ex, d:d};
  });
  if(!best) return false;
  var c = best.c, ex = best.ex, dE = DM.hypot(c.x-ex.x, c.y-ex.y), kf = Math.min(1, 140/Math.max(1, dE));
  var fxPt = {x: ex.x + (c.x-ex.x)*kf, y: ex.y + (c.y-ex.y)*kf};
  if(typeof flashTeammateRisk === "function" && flashTeammateRisk(b, fxPt, 96).severe) return false;
  b._selfDone[c.key] = true;
  return intentProposeNade(b, "flash", fxPt, "флешка под выход — " + (c.info ? "по знанию " : "типичное место ") + calloutName(c.x, c.y), {now:true, range:700}).ok;
}
function selfNadeTick(){
  if(roundState !== "live") return;
  bots.forEach(function(b){
    if(!b.alive || !b.nades || b.nadeTask || b.planting || b.defusing || b._sawEnemy || tick < (b.blindUntil||0)) return;
    if((tick + (b.id.charCodeAt(b.id.length-1)||0)) % SELF.every) return;
    if(selfPlantSmoke(b)) return;
    selfExitFlash(b);
  });
}
// ---- гранаты по ситуации (не по сценарию) ----
//  • молотов на раш: CT слышит 2+ бегущих T у входа на свой сайт — молотов во
//    вход, пока они не зашли (раз за раунд на сайт);
//  • HE в стак: двое+ врагов видели/слышали почти в одной точке (≤160px) —
//    HE туда, если рядом нет своих;
//  • флешка себе под пик: идёт один на угол, за которым свежая инфа о враге
//    (≤5с) — кидает флешку через угол и выходит на хлопок.
var nadeReactCd = {CT:0, T:0};
// (00_PLAN, пакет тактики, ответ владельца 4 от 04.11: «уход от HE — по звуку / виду / траектории, не после урона: до взрыва > 0,8 с —
// полноценный отход; 0,4–0,8 — короткий шаг в ближайшее укрытие; < 0,4 — без бессмысленного рывка; куда — за стену, из зоны; держит проход
// (AWP) / плант — может остаться и принять урон»; числа — стартовые из ответа) знает о гранате тот, кто видит её в полёте или видел бросок
// (nd.aware — как у флешки, 380); место взрыва — куда она летит (n.tx, n.ty — та же физика, что видна глазом); в радиусе урона — уходит на
// точку вне радиуса или за стену от места взрыва, до которой успевает дойти (бег до взрыва)
var HE_DODGE_FULL = 0.8, HE_DODGE_MIN = 0.4;   // с — проектные числа (ответы владельца 04.11)
function heDodgeTick(){
  nadesInAir.forEach(function(n){
    if(n.type !== "he") return; var DZ = n._dz || (n._dz = {});
    var fuseSec = (NADE.he.fuse || 96) / TICK_HZ;
    var eta = Math.max(0.05, fuseSec - (n.t || 0)); if(eta < HE_DODGE_MIN) return;
    var R = NADE.he.radius, M3 = typeof m3 === "function" ? m3() : null;
    var v0 = Array.isArray(n.v) ? n.v : [0, 0, 0];
    var p0 = Array.isArray(n.p) ? n.p : (M3 ? m3Game(M3, n.x, n.y).concat([n.z || 0]) : [n.x, n.y, n.z || 0]);
    var lookAhead = Math.min(0.85, Math.max(0.15, eta));
    var pr = M3 ? m3Radar(M3, p0[0] + v0[0]*lookAhead, p0[1] + v0[1]*lookAhead) : [n.x + v0[0]*lookAhead/PX_UNITS, n.y + v0[1]*lookAhead/PX_UNITS];
    var det = rayClipWalls(n.x, n.y, pr[0], pr[1]);
    var nZ = n.z != null ? n.z : visFloorAt(n.x, n.y);
    bots.forEach(function(b){
      if(DZ[b.id] || !b.alive || tick < (b.blindUntil || 0) || b.planting || b.defusing || (b.primary === "AWP" && b.atPost) || b === n.thrower) return;
      var bEz = visBotZ(b) + VIS_EYE.stand;
      var knows = (n.aware && n.aware[b.id]) || (inFov(b, n.x, n.y) && hasVision(b.x, b.y, n.x, n.y, bEz, nZ)); if(!knows) return;
      if(DM.hypot(b.x-det.x, b.y-det.y) > R || !hasLOS(b.x, b.y, det.x, det.y, bEz, nZ)) return;
      DZ[b.id] = 1;   // решение — один раз на гранату, в миг, когда узнал о ней
      var reach = SPEED*eta*(eta > HE_DODGE_FULL ? 1 : 0.5);
      var sp = pickSpots("hed"+Math.round(b.x/30)+","+Math.round(b.y/30), {x:b.x, y:b.y}, 4, {rMax:Math.max(40, reach), minGap:20, hideFrom:[det]})
        .filter(function(q){ return DM.hypot(q.x-b.x, q.y-b.y) <= reach && (DM.hypot(q.x-det.x, q.y-det.y) > R || !hasLOS(q.x, q.y, det.x, det.y, visBotZ({x:q.x,y:q.y,z:b.z}) + VIS_EYE.stand, nZ)); })
        .sort(function(p, q){ return DM.hypot(p.x-b.x, p.y-b.y) - DM.hypot(q.x-b.x, q.y-b.y); })[0];
      if(sp && !intentProposeTask(b, sp, det, true, "repos:he", {
        acceptAction: {
          kind: "keep",
          until: tick + Math.round((eta + 0.5)*TICK_HZ),
          why: "he",
          logTxt: (!b._heDodgeLog || tick - b._heDodgeLog > 3*TICK_HZ) ? ((b._heDodgeLog = tick), b.id + ": HE рядом — ухожу (" + eta.toFixed(1) + " с до взрыва)") : null
        }
      }).ok) return;
    });
  });
}
function nadeReact(){
  heDodgeTick();
  if(tick % 8) return;
  // (19) мало HP и враг рядом — выкинуть оставшиеся гранаты во врага, пока жив (только если нет прямой линии огня)
  bots.forEach(function(b){
    if(!b.alive || b.hp > 25 || b._sawEnemy || b.nadeTask || b.planting || b.defusing || !b.nades || tick < (b._dumpCd||0)) return;
    var tp = fireNadeOwned(b) || (b.nades.he > 0 ? "he" : b.nades.flash > 0 ? "flash" : null); if(!tp) return;
    var BLd = kvLast(b.team), tg = null, bd = Infinity;
    for(var eD in BLd){ var lo = BLd[eD]; if(tick - lo.tick > 3*TICK_HZ) continue; if(!bots.some(function(o){ return o.id === eD && o.alive; })) continue;
      var dd = DM.hypot(lo.x-b.x, lo.y-b.y); if(dd > 140 && dd < NADE_THROW_RANGE && dd < bd && !hasLOS(b.x, b.y, lo.x, lo.y, b.z, lo.z)){ bd = dd; tg = lo; } }
    if(!tg) return;
    if(bots.some(function(o){ return o !== b && o.alive && o.team === b.team && DM.hypot(o.x-tg.x, o.y-tg.y) < 150; })) return;
    b._dumpCd = tick + 3*TICK_HZ;
    if(intentProposeNade(b, tp, {x:tg.x, y:tg.y}, "у меня "+b.hp+" — кидаю всё", {
      now: true,
      acceptAction: b._dumpVoice !== roundNum ? { dumpVoice: roundNum, voice: { key: "dump"+b.id, senderId: b.id, txt: "у меня "+b.hp+" — выкидываю гранаты" } } : null
    }).ok) ;
  });
  // (16) HE по раненому за укрытием (HE до 57 урона, по броне вдвое меньше)
  ["CT","T"].forEach(function(team){
    var HT = teamIntel[team].hurt; if(!HT) return;
    var BLh = kvLast(team);
    for(var eH in HT){ var h = HT[eH]; if(h.hp > 28 || tick - h.tick > 8*TICK_HZ || h._heDone) continue;
      var lo = BLh[eH]; if(!lo || tick - lo.tick > 3*TICK_HZ) continue;
      if(!bots.some(function(o){ return o.id === eH && o.alive; })) continue;
      if(bots.some(function(o){ return o.alive && o.team === team && DM.hypot(o.x-lo.x, o.y-lo.y) < 170; })) continue;
      var th = bots.filter(function(b){ return b.alive && b.team === team && b.nades && b.nades.he > 0 && !b.nadeTask && !b._sawEnemy &&
        DM.hypot(b.x-lo.x, b.y-lo.y) > 150 && DM.hypot(b.x-lo.x, b.y-lo.y) < NADE_THROW_RANGE && !hasLOS(b.x, b.y, lo.x, lo.y, b.z); })[0];
      if(th && intentProposeNade(th, "he", {x:lo.x, y:lo.y}, "HE добить "+eH, {
        now: true, eid: eH,
        acceptAction: { hurtEid: eH, voice: { key: "hefin"+eH, senderId: th.id, txt: "лоу за углом — кидаю HE" } }
      }).ok) ;
    }
  });
  // (v419) «молотов на раш» (видели / слышали T у входа на сайт → ближайший CT молотов во вход) — теперь в «задержать гранатой»
  // (ctDelayNade, contact): одно место для задержки CT гранатой, то же условие инфы, бросок только с места
  // (v294) «ранняя граната на задержку» (молотов/HE опорника во вход своего сайта на 7–18 с) убрана: у ботов рвалась рядом с врагом
  // в 3 % случаев; у про такого броска нет (CT молотовы по времени — Mid, T Lower, Ramp — есть в лайнапах про)
  ["CT","T"].forEach(function(team){
    if(tick < nadeReactCd[team]) return;
    var L = kvLast(team), pts = [];
    for(var eid in L){ var lo = L[eid]; if(tick - lo.tick > 3*TICK_HZ) continue; var e = bots.filter(function(o){ return o.id === eid; })[0]; if(e && e.alive) pts.push(lo); }
    for(var i=0;i<pts.length;i++) for(var j=i+1;j<pts.length;j++){
      if(DM.hypot(pts[i].x-pts[j].x, pts[i].y-pts[j].y) > 160) continue;
      var tg = {x:(pts[i].x+pts[j].x)/2, y:(pts[i].y+pts[j].y)/2};
      if(bots.some(function(o){ return o.alive && o.team === team && DM.hypot(o.x-tg.x, o.y-tg.y) < 170; })) continue;
      var th = bots.filter(function(b){ return b.alive && b.team === team && b.nades && b.nades.he > 0 && !b.nadeTask && !b._sawEnemy && !b.planting && !b.defusing &&
        DM.hypot(b.x-tg.x, b.y-tg.y) > 250 && DM.hypot(b.x-tg.x, b.y-tg.y) < NADE_THROW_RANGE; })
        .sort(function(a, b2){ return DM.hypot(a.x-tg.x, a.y-tg.y) - DM.hypot(b2.x-tg.x, b2.y-tg.y); })[0];
      if(th && intentProposeNade(th, "he", tg, "HE в стак", {
        now: true,
        acceptAction: { nadeReactCd: tick + 10*TICK_HZ, voice: { key: "hestack"+tick, senderId: th.id, txt: "их двое "+calloutName(tg.x, tg.y)+" — кидаю HE" } }
      }).ok) return;
    }
  });
  bots.forEach(function(b){
    // (00_PLAN п.14, владелец 05.11: «накиньте флешку» — общая механика; у про — 3–4 раза за раунд) идущий на угол, за которым враг, сначала
    // просит флешку у своих (plan: nadeAskFlash); некому — флешка себе, как было (только один и со своей флешкой)
    if(!b.alive || b._sawEnemy || b.nadeTask || b.planting || b.defusing) return;
    if(!b.post || b.atPost || b.state !== "patrol" || tick < (b._selfFlashCd||0)) return;
    if(bomb.state === "carried" && bomb.carrier === b) return;
    var alone = !bots.some(function(o){ return o !== b && o.alive && o.team === b.team && DM.hypot(o.x-b.x, o.y-b.y) < 220; });   // не один — пикнут вместе
    var dP = DM.hypot(b.post.x-b.x, b.post.y-b.y); if(dP > 260 || dP < 50) return;
    var L = kvLast(b.team), tgt = null;
    for(var eid in L){ var lo = L[eid]; if(tick - lo.tick > 5*TICK_HZ) continue;
      var e = bots.filter(function(o){ return o.id === eid; })[0]; if(!e || !e.alive) continue;
      if(DM.hypot(lo.x-b.post.x, lo.y-b.post.y) > 420 || hasLOS(b.x, b.y, lo.x, lo.y, b.z)) continue;
      tgt = lo; break; }
    if(!tgt) return;
    if(nadesInAir.some(function(n){ return n.team === b.team && n.type === "flash" && DM.hypot((n.tx||n.x)-tgt.x, (n.ty||n.y)-tgt.y) < 150; })) return; // туда уже летит флешка
    if(teamSaving(b.team)) return;   // (v247) сейв — не выходим
    if(nadeAskFlash(b, tgt, "флешу под пик "+b.id+" ("+calloutName(tgt.x, tgt.y)+")")){ b._selfFlashCd = tick + 12*TICK_HZ; return; }
    if(!alone || !b.nades || b.nades.flash <= 0) return;
    var why = "себе под пик "+b.id;
    if(!intentProposeNade(b, "flash", tgt, why, {now:true, here:true, range:NADE_THROW_RANGE, goal:"flash_peek"}).ok) return;
    b._selfFlashCd = tick + 12*TICK_HZ;
    moveWaitPop(b, tick + Math.round(1.1*TICK_HZ), "pop:"+why, "self-flash");
    voiceLog(b.team, "sflash"+b.id, b.id, "флешу себе");
  });
}
// (v374, этап 3 плана владельца: «граната — часть действия») сторож: гранаты покупают почти как про, но бросают меньше — из 3,2
// дымов на руках у T на форсе задача появлялась у 1,9; сравнение раскладов: T у сайта до планта бросают за 5 с в 0,12–0,18 случаев
// у про и 0,0–0,06 у ботов, CT на сайте в начале раунда 0,32–0,39 / 0,15–0,22, T у бомбы после планта 0,12 / 0,02. Решения
// «кинуть» были только под отдельные моменты (выход, проба, «выкурить по инфе»). Теперь одно место: каждый боец с гранатой, раз в
// 0,5 с, сам смотрит, нужна ли граната тому, что он делает по тому, что знает:
//   идёт в бой (выход T, выход на контакт, размен, заход на ретейк) — флешка/молотов/смок на место, куда идёт, и на входы к нему;
//   держит, а враг известен (≤ 4 с) рядом и не на виду — молотов/HE/флешка на него (своих рядом с точкой нет);
//   T после планта: CT у бомбы известен или дефузят — молотов/HE на бомбу.
// Куда — откуда сюда кидали про (MAP.nadelanes: бросок с этого места (≤ 60 px) в нужную точку), иначе прямо, если стены нет.
// Пауза бойца между такими решениями — 3 с (проектное число)
var NADE_USE_GAP = 192;   // 3 с (TICK_HZ объявлен ниже — число)
// (17.11, перестройка — модули) запись извне — только через хозяина (импорт модуля только для чтения): сброс гранат (420 resetNades), сброс раунда (round)
function nadeFlagsReset(){ nadeFlags = {}; }
function comboCdReset(){ comboCd = {}; }
function nadeReactReset(){ nadeReactCd = {CT:0, T:0}; }

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function nadeSetHeDone(hurt, value){ return hurt._heDone = value; }
function selfNadeRoundReset(b){ b._dumpCd = 0; b._selfFlashCd = 0; b._dumpVoice = 0; }
