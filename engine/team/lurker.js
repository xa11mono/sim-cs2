// [хозяева: lurkProbeOff, lurkSetLurkArr, lurkSetLurkIdx, lurkSetLurkPh, lurkSetProbe, lurkSetProbeUtil, lurkerBrain, markClear] ---------- лёркер (план §5: "держит фланг") ----------
// Раньше: в setup ходил маршрутом роумера, а с выхода и до конца раунда стоял
// на одной точке на миде. Теперь это отдельная линия поведения, всё — тихим
// шагом:
//  • setup — тихо уходит на ДРУГОЙ сайт (не тот, куда выход) и стоит в укрытии
//    у его прохода — собирает инфу и оттягивает на себя внимание;
//  • выход — "режет ротацию": идёт следом за CT, которые побегут с этого сайта
//    на помощь, по маршруту проход → позиция опорника → путь ротации, на каждой
//    точке коротко держит угол;
//  • пост-плант — заходит CT в спину: встаёт за их точкой сбора на ретейк.
// маршруты лёркера по названиям зон: на B — через воду к рампе или через
// мид/лампу к кейву; на A — через лестницу к мейну или через мид к донату
var LURK_PLANS = MAP.tactics.lurkPlans;
var LURK_ROUND_P = 0.6;   // проектное число (В142): доля раундов с лёрком — подбор под меру лёрка про 38 % (боты с лёрком каждый раунд — 55 %); сверка прогоном
var LURK_DEATH_R = 200;   // px: смерть T «на пути лёрка» — ближе этого к точке пути (проектное число)
var LURK_JOIN_SEC = 10, LURK_CHECK = 0.6, TAKE_ADV = 2.5, TAKE_STEP = 120, TAKE_REACH = 500, KILL_MOVE = [50, 140];
function lurkGoNow(tt){ return tt.phase === "setup" && tt.execTick && tick >= tt.execTick - LURK_JOIN_SEC*TICK_HZ; }
function lurkerBrain(b, tt, other){
  if(tt && tt.site && (tt.rebound || (tt.planEpoch && tt.planEpoch > 1)) && SITES[tt.site]){
    var curS = SITES[tt.site], curG = GEO[tt.site];
    if(onSite(curS, b.x, b.y) || DM.hypot(b.x - curS.x, b.y - curS.y) < 400){
      if(!intentProposeTask(b, {x:b.x, y:b.y, z:b.z}, (curG && curG.ctEntry) || curS, true, "sitehold" + tt.site + ":lurk").ok) return;
      return;
    }
  }
  var go = GEO[other];
  if(!b._lurkPlan || b._lurkPlan.round !== roundNum || b._lurkPlan.site !== other || (b._lurkPlan.epoch != null && teamTac.T && teamTac.T.planEpoch != null && b._lurkPlan.epoch !== teamTac.T.planEpoch)){
    if(b._lurkPlan && b._lurkPlan.round === roundNum && b._lurkPlan.site !== other){
      b._lurkSolo = null; b._lurkGo = null;
      if(b.post && /^lurk/.test(b.post.tag)) intentReleaseTask(b);
    }
    // (v561, этап 2 docs/tasks/PLAN_TACTICS_V2.md: одиночка T гибнет в первые 30 с в 2–3 раза чаще про; PRO_PLAY §6з: «лёркер не бежит туда,
    // где его ждут: факт прошлых раундов → предположение») путь лёрка — тот, на котором в этом матче T погибали реже (память смертей T, по точкам
    // пути); поровну — жребий, как было
    var opts = LURK_PLANS[other], dng = opts.map(function(P){ return (P.via || []).concat([P.stage, P.entry]).filter(Boolean).reduce(function(a, n){
      var zp = zonePoint(n, go.tStage); return a + (zp ? tDeathsNear(zp.x, zp.y, LURK_DEATH_R) : 0); }, 0); });
    var pi = dng.length > 1 && dng[0] !== dng[1] ? (dng[0] < dng[1] ? 0 : 1) : (hashRand(roundNum*733 + matchNum*19) < 0.5 ? 0 : 1), P = opts[pi];
    var st = P.stage ? zonePoint(P.stage, go.tStage) : null, en = P.entry ? zonePoint(P.entry, st || go.tStage) : null;
    b._lurkPlan = {round:roundNum, site:other, epoch:(teamTac.T && teamTac.T.planEpoch) || 1, via:P.via, stage: st || go.tStage, entry: en || go.tEntry, name: P.stage || "стандарт"};
    intentProposeRoute(b, P.via, "lurk"+other+pi);
  }
  var LP = b._lurkPlan;
  // (00_PLAN, пакет тактики, ответ владельца 05.11: «лёркер сам решает обход — только по информации команды и плану: подтверждённый стак CT на
  // другой стороне, CT не успевают по времени, CT сместились ротацией; не уходит, если выход уже идёт или маршрут опасен; прошёл — «пусто»
  // только про проверенное; дальше — держать проход, резать ротацию, поздний выход со своей стороны, к команде, если мало времени»)
  // до выхода (сетап): у сайта выхода команда недавно (SITE_SEEN_SEC) знает двоих и больше CT (стак / ротация туда) или по таймингам
  // (REACH — знание команды) CT ещё не могли быть ни в одной зоне его пути — проходит свою сторону: вход → точка опорника → проход ротации
  // (LURK_CHECK на точке; «пусто» — tClearCalls / markClear, только про виденное), там держит проход до выхода. Свежая инфа о CT у пути —
  // не идёт (опасно). Мало времени (EXU_LATE) — не начинает
  if(tt.phase === "setup" && !lurkGoNow(tt)){
    var SO = b._lurkSolo && b._lurkSolo.round === roundNum && b._lurkSolo.site === other ? b._lurkSolo : null;
    if(!SO && !b._sawEnemy && ROUND_TIME_SEC - (simTime - roundStartTime) > EXU_LATE){
      var route = [LP.entry, go.anchor, GEO.rotator].filter(Boolean), BLs = kvLast("T");
      // опасно — известный команде (за SITE_SEEN_SEC) CT простреливает точку пути: с его места есть линия на неё
      var danger = route.some(function(p){ var pz = p.z != null ? p.z : visFloorAt(p.x, p.y, b.z); return bots.some(function(o){ var e = BLs[o.id]; return o.alive && o.team === "CT" && e && tick - e.tick <= SITE_SEEN_SEC*TICK_HZ && hasLOS(e.x, e.y, p.x, p.y, e.z != null ? e.z : visFloorAt(e.x, e.y, pz), pz); }); });
      var stack = siteAssess("T", tt.site).near >= 2;
      // CT не успевают: по таймингам команды (REACH: с какого тика враг мог бы быть в зоне) — позже, чем лёркер дойдёт до точки по пути
      var RT = REACH.T, early = !!RT && route.every(function(p){ var z = bzOf(p.x, p.y); return z >= 0 && RT[z] > tick + evalTravel(b, p).ticks; });
      if(!danger && (stack || early)){
        SO = b._lurkSolo = {round:roundNum, site:other, route:route, i:0, t:0};
        voiceLog("T", "lurksolo"+roundNum, b.id, "прохожу "+other+(stack ? " — они на "+tt.site : " — туда ещё не успели")+", держу проход");
        logEvent(b.id+": лёркер идёт через "+other+" сам — "+(stack ? "стак CT на "+tt.site : "по таймингам CT там ещё нет"));
      }
    }
    if(SO){
      if(b._sawEnemy || ROUND_TIME_SEC - (simTime - roundStartTime) <= EXU_LATE){ b._lurkSolo = null; }   // бой — свой контакт (contact); мало времени — к своим
      else { var si = Math.min(SO.i, SO.route.length-1), lk = si < SO.route.length-1 ? SO.route[si+1] : GEO[tt.site].ctEntry;
        intentDropRoute(b); var okSO = intentProposeTask(b, SO.route[si], lk, true, si === SO.route.length-1 ? "lurkRot" : "lurk"+si).ok;
        // (этап B, М3) точка маршрута засчитывается, только когда стоит на своём посту лёрка, а не на чужом
        if(okSO && b.atPost && b.post && /^lurk/.test(b.post.tag)){ if(!SO.t) SO.t = tick; if(tick - SO.t > LURK_CHECK*TICK_HZ && si < SO.route.length-1){ SO.i = si+1; SO.t = 0; } }
        return; }
    }
    // не стоит столбом весь сетап: чередует укрытие и короткий выгляд на
    // проход сайта ("есть ли кто?") — ~5с в укрытии, ~2.5с на выгляде
    var hide = pickSpots("lurkStage"+other+LP.name, LP.stage, 1, {team: "T", rMax:200, minGap:40, hideFrom:[SITES[other], go.anchor], see:[LP.entry]})[0];
    var peek = walk({x: LP.stage.x + (LP.entry.x-LP.stage.x)*0.6, y: LP.stage.y + (LP.entry.y-LP.stage.y)*0.6});
    if(b._lurkPh === undefined){ lurkSetLurkPh(b, 0); lurkSetLurkArr(b, 0); }
    var atPeek = b._lurkPh === 1;
    var okLP = intentProposeTask(b, atPeek ? peek : hide, LP.entry, true, atPeek ? "lurkPeek" : "lurkStage"+other).ok;
    if(okLP && b.atPost && b.post && /^lurk/.test(b.post.tag)){   // (этап B, М3) смена «укрытие / выгляд» — по своему посту
      if(!b._lurkArr) lurkSetLurkArr(b, tick);
      if(tick - b._lurkArr > (atPeek ? 160 : 320)){ lurkSetLurkPh(b, 1 - b._lurkPh); lurkSetLurkArr(b, 0); }
    }
    lurkSetLurkIdx(b, 0);
    return;
  }
  if(tt.phase === "execute" || lurkGoNow(tt)){
    // (v369, владелец: «лёркер не играет, когда тиммейты зашли или пытаются выйти на сайт») у про к выходу лёркер уже рядом: в
    // 94 % раундов с плантом все T за 9 с до планта (≈ выход) ближе 600 ед. карты к точке планта (демки Mirage, 774 раунда); из
    // оставшихся лёркеров половина держит проход ротации, 15 % идёт к своим, 11 % лезет на другой сайт. Поэтому лёркер начинает
    // двигаться за LURK_JOIN_SEC с до выхода: стоит у входа на другой сайт — проходит его (зачистка опорника), режет ротацию через
    // проход между сайтами и заходит на сайт выхода со стороны CT; далеко от входа — идёт к своим (сбор выхода). На точках — по
    // LURK_CHECK с (было 2,3 с на каждой — шёл весь выход). Проектные числа
    var site = SITES[tt.site], gs = GEO[tt.site];
    if(!b._lurkGo || b._lurkGo.round !== roundNum || b._lurkGo.site !== tt.site){
      var nearOther = DM.hypot(b.x-LP.entry.x, b.y-LP.entry.y) < 500, soloOn = b._lurkSolo && b._lurkSolo.round === roundNum;
      intentDropRoute(b, true);   // маршрут лёрка сетапа — закончен
      // (ответ владельца 05.11) прошёл свою сторону сам до выхода — поздний выход оттуда: с прохода ротации в спину сайту выхода
      b._lurkGo = {round:roundNum, site:tt.site, route: soloOn ? [GEO.rotator, gs.ctEntry] : nearOther ? [LP.entry, go.anchor, GEO.rotator, gs.ctEntry] : [gs.tStage || gs.tEntry, gs.tEntry], i:0, t:0};
      voiceLog("T", "lurkgo"+roundNum, b.id, soloOn ? "иду в спину на "+tt.site : nearOther ? "режу ротацию с "+other : "иду к вам на "+tt.site);
    }
    var LG = b._lurkGo, i = Math.min(LG.i, LG.route.length-1);
    var look = i < LG.route.length-1 ? LG.route[i+1] : site;
    var okLG = intentProposeTask(b, LG.route[i], look, true, "lurk"+i).ok;
    if(okLG && b.atPost && b.post && /^lurk/.test(b.post.tag)){   // (этап B, М3) точка маршрута — по своему посту
      if(!LG.t) LG.t = tick;
      if(tick - LG.t > LURK_CHECK*TICK_HZ && i < LG.route.length-1){ LG.i = i+1; LG.t = 0; }
    }
    return;
  }
  if(tt.phase === "postplant"){
    // (изоляция, 27.11) заход CT — по данным карты (вход CT на сайт), не по плану ретейка CT (bomb.retake — внутренний план другой стороны)
    var R = GEO[tt.site] && GEO[tt.site].ctEntry ? {approaches:[GEO[tt.site].ctEntry]} : null;
    if(R && R.approaches && R.approaches.length){
      var a = R.approaches[0];
      // за точкой сбора CT, со стороны их спавна — в спину ретейку
      var back = {x: a.x + (a.x-bomb.x)*0.7, y: a.y + (a.y-bomb.y)*0.7};
      var bp = walk(back);
      var rLb = intentProposeTask(b, bp, a, true, "lurkBack");
      if(!rLb.ok && rLb.why === "нет пути"){ if(!intentProposeTask(b, GEO.rotator, GEO[tt.site].ctEntry, true, "lurkRot").ok) return; }
    } else if(!intentProposeTask(b, GEO.rotator, GEO[tt.site].ctEntry, true, "lurkRot").ok) return;
  }
}
// ---- раздел 12: пробы и подпуши в сетапе ----
// Раньше сетап = "встали на точки и ждём тайминг выхода". Теперь в каждой
// группе (у A, у B, на миде) один игрок играет за инфу: раз в 6–9с выходит
// вперёд — сначала коротким выглядом, потом глубже, до самого входа, "за
// энтри-фрагом" (с флешкой от тиммейта, если есть); и возвращается. Что он
// увидит/кого снимет — читает IGL (соло / стак / минус → выход или перекол).
// куда перетянуть двоих, если подпуш показал "пусто"
var SHIFT_TO = MAP.tactics.shiftTo;
// ---- память смертей T за матч (про меняют паттерн: умер дважды в A Main —
// в третий раз туда иначе или не идут) ----
var TDEATHS = {m:-1, list:[]};
function tDeathsReset(){ TDEATHS = {m:-1, list:[]}; if(typeof tProbes === "function") tProbes._st = null; }
function tDeathAdd(v){ if(TDEATHS.m !== matchNum) TDEATHS = {m:matchNum, list:[]};
  TDEATHS.list.push({x:v.x, y:v.y, round:roundNum, id:v.id, tag: v.post ? v.post.tag : ""}); }
function tDeathsNear(x, y, r, id){ if(TDEATHS.m !== matchNum) return 0;
  return TDEATHS.list.filter(function(d){ return d.round < roundNum && DM.hypot(d.x-x, d.y-y) < r && (!id || d.id === id); }).length; }
function tDeathSpots(){ return TDEATHS.m === matchNum ? TDEATHS.list.filter(function(d){ return d.round < roundNum; }) : []; }
function tProbes(tt, ts){
  if(tick - roundStartTick < 10*TICK_HZ) return;
  if(tick > tt.execTick - 3*TICK_HZ) return;          // перед выходом — все на местах
  var prSig = (tt.planEpoch || 1) + "|" + aliveCount("T") + "|" + aliveCount("CT");
  var prSt = tProbes._st || (tProbes._st = { m: -1, r: -1, sig: "" });
  if(prSt.m === matchNum && prSt.r === roundNum && prSt.sig === prSig && (tick % 4 !== 0)) return;
  prSt.m = matchNum; prSt.r = roundNum; prSt.sig = prSig;
  var groups = {};
  ts.forEach(function(b){
    if(!b.post || b.planting || (bomb.state === "carried" && bomb.carrier === b)) return;
    if((b.nadeTask && !b.nadeTask.here) || /:lu$/.test(String(b.post.tag || ""))) return;
    if(/^probePair/.test(b.post.tag)) return; // напарник пробы — не сам проба
    if(bomb.state === "dropped" && (tt.fetchId === b.id || (tt.fetchCover && tt.fetchCover.id === b.id))) return; // (v286, И26) за бомбой / прикрывает — не проба
    if(b._midFlank && b._midFlank.round === roundNum) return; // заходит через Red Room — не проба
    var m = /^stage(A|B)(:.*)?$/.exec(b.post.tag) || /^probe(.+)$/.exec(b.post.tag);
    var key = taskProp(b.post.tag, "midTask") ? "M" : m ? (b.post.tag.indexOf("stage") === 0 ? b.post.tag.slice(5) : m[1]) : null;
    // проба этого раунда держит свою группу, пока бот на пробе / в бою (тег поста не стадия); (v423, владелец 25.10, Mirage м1 р2: донк после
    // перевода IGL на A трижды уходил пробой B в B Apartments) — встал на стадию другой группы: старая проба забыта, группа — по стадии
    if(b._probe && b._probe.key && b._probe.round === roundNum){
      if(key && key !== b._probe.key && (/^stage/.test(b.post.tag) || taskProp(b.post.tag, "midTask"))) lurkSetProbe(b, null);
      else key = b._probe.key;
    }
    if(!key) return;
    (groups[key] = groups[key] || []).push(b);
  });
  var PRI = {entry:0, support:1, igl:2, awp:3};
  Object.keys(groups).forEach(function(key){
    var gr = groups[key].filter(function(b){ return b.tRole !== "awp" || key !== "M"; }); // AWP на миде держит линию
    if(!gr.length) return;
    // кто пробует — не всегда один и тот же (иначе CT читают "4-й всегда первый
    // на мид"): роль + случайная добавка на раунд; кто уже умирал на этой пробе
    // в этом матче — реже
    var ordK = function(o){ return (PRI[o.tRole]||9) + (1.3*hashRand(roundNum*97 + matchNum*13 + o.id.charCodeAt(1)*7)) + (1.5*tDeathsNear(o.x, o.y, 700, o.id)); };
    gr.sort(function(a,b2){ return ordK(a) - ordK(b2); });
    var pb = gr[0];
    var from, to, look, SI = pb._stageInfo;
    if(key === "M"){ from = GEO.tMid; to = GEO.ctMid; look = GEO.ctMid; }
    else if(SI && key.indexOf(":") > 0){ from = SI.from; to = SI.to; look = SI.look; }  // своя зона сбора (донат, дарк…)
    else { var kk = key.charAt(0); from = GEO[kk].tStage; to = GEO[kk].tEntry; look = GEO[kk].anchor; }
    var P = pb._probe;
    if(!P || P.key !== key || P.round !== roundNum){
      P = lurkSetProbe(pb, {key:key, round:roundNum, ph:0, n:0, until: tick + (4 + 5*hashRand(roundNum*31 + pb.id.charCodeAt(1)))*TICK_HZ, home:{x:pb.post.x, y:pb.post.y}});
    }
    if(P.ph === 0){ // ждёт в укрытии (пост группы уже стоит)
      // на этом выходе только что убили своего — не пикать туда же ещё раз
      if(tick >= P.until && teamIntel.T.sig.some(function(sg){ return sg.type === "died" && tick - sg.tick < 10*TICK_HZ && DM.hypot(sg.x-to.x, sg.y-to.y) < 400; })){ P.until = tick + 6*TICK_HZ; return; }
      // адаптация: здесь в этом матче уже умирали ≥2 раз — на сухую не пикаем
      if(tick >= P.until && tDeathsNear(to.x, to.y, 450) >= 2){
        var hasU = ts.some(function(o){ return DM.hypot(o.x-pb.x, o.y-pb.y) < 500 && o.nades && (o.nades.flash > 0 || o.nades.smoke > 0); });
        if(!hasU){ P.until = tick + 30*TICK_HZ; if(!tt["_ad"+key]){ tt["_ad"+key] = true; logEvent("T: на «"+(zoneUserName(zoneIdAt3(to.x, to.y, to.z)) || key)+"» уже умирали "+tDeathsNear(to.x, to.y, 450)+" раза — без гранат туда не пикаем"); } return; }
        P.needUtil = true;
      }
      if(tick >= P.until){ P.ph = 1; P.n++; P.since = tick;
        // напарник: второй встаёт в 1–2с позади и держит тот же угол — если
        // пробу снимут, он первый на размен
        // (v423, Mirage м1 р2: AWP и саппорт со стадии A уходили напарником пробы B) напарник — из той же группы (стадии), не любой ближайший
        var bud = gr.filter(function(o){ return o !== pb && o.alive && o.tRole !== "lurker" && !(bomb.state === "carried" && bomb.carrier === o) &&
          !(o._probeLock && o._probeLock >= tick-1) && DM.hypot(o.x-pb.x, o.y-pb.y) < 500; })
          .sort(function(a, c){ return DM.hypot(a.x-pb.x, a.y-pb.y) - DM.hypot(c.x-pb.x, c.y-pb.y); })[0];
        P.buddy = bud ? bud.id : null;
        // гранаты под пробу: флешка от напарника/тиммейта (на мид — смок на линию
        // CT, если флешки нет); раньше — только на глубокую пробу, чаще на сухую
        if(roundGoal("T") !== "keepGuns"){
          var uFp = {x: to.x + (look.x-to.x)*0.3, y: to.y + (look.y-to.y)*0.3};
          var uFl = ts.filter(function(o){ return o !== pb && !o.nadeTask && o.nades && o.nades.flash > 0 && DM.hypot(o.x-pb.x, o.y-pb.y) < 500; })[0];
          var uSm = ts.filter(function(o){ return !o.nadeTask && o.nades && o.nades.smoke > 0 && DM.hypot(o.x-pb.x, o.y-pb.y) < 600; })[0];
          // (этап B, М4) флешка под пробу засчитана, только если заказ принят; иначе — запасной смок, как без флешки
          var luPbId = pb.id;
          if(uFl && (P.needUtil || P.n === 1 || hashRand(tick + 3) < 0.6) && intentProposeNade(uFl, "flash", uFp, "под пробу", {now:true, forC: nadeOwnerOf(pb), acceptAction: { lurkUtil: { pbId: luPbId, util: "flash" } }}).ok) ;
          else if(uSm && (key === "M" || P.needUtil)){ var smP = {x: to.x + (look.x-to.x)*0.5, y: to.y + (look.y-to.y)*0.5}; if(intentProposeNade(uSm, "smoke", smP, "смок под пробу", {now:true, forC: nadeOwnerOf(pb), acceptAction: { lurkUtil: { pbId: luPbId, util: "smoke" } }}).ok) ; }
        }
        // со второго раза — глубже, за фрагом, но только парой (есть кому
        // разменять) и если по инфе там не стак
        var mate = ts.some(function(o){ return o !== pb && DM.hypot(o.x-pb.x, o.y-pb.y) < 380; });
        var closeMate = ts.some(function(o){ return o !== pb && DM.hypot(o.x-pb.x, o.y-pb.y) < 240; });
        var eP = intelEstimate("T", to.x, to.y, 450, 6*TICK_HZ);
        P.deep = P.n >= 2 && mate && eP.n <= 1 && (!!P.util || closeMate);
        var f = P.deep ? 0.82 : 0.6;
        P.pt = walk({x: from.x + (to.x-from.x)*f, y: from.y + (to.y-from.y)*f});
        // не "60% пути", а до первого места, откуда ВИДНО, что там дальше
        // (опорника/вход) — иначе подпуш кончался за углом и колл был "пусто"
        if(!P.deep){ var vp = probeViewPoint(from, to, look); if(vp) P.pt = vp; }
        P.prD = null; P.prT = 0; P.prBest = 0;
        if(P.deep){
          voiceLog("T", "probe"+key+pb.id, pb.id, "подпушу "+(key === "M" ? "мид" : (zoneUserName(zoneIdAt3(to.x, to.y, to.z)) || key.charAt(0)))+", посмотрю, сколько их там");
          // флешка под подпуш от ближайшего тиммейта (не вся раскидка — одна)
          var fl = ts.filter(function(o){ return o !== pb && !o.nadeTask && o.nades && o.nades.flash > 0 && DM.hypot(o.x-pb.x, o.y-pb.y) < 500; })[0];
          if(fl && roundGoal("T") !== "keepGuns"){
            var fp = {x: to.x + (look.x-to.x)*0.3, y: to.y + (look.y-to.y)*0.3};
            if(intentProposeNade(fl, "flash", fp, "под подпуш", {now:true, forC: nadeOwnerOf(pb), acceptAction: { lurkUtil: { pbId: pb.id, util: "flash" } }}).ok) ;
          }
        }
      }
      return;
    }
    // выход вперёд / на вход
    // (этап B, М3) проба не принята арбитром (у бота задача важнее) — фазы пробы не идут по чужому посту, напарнику пост не даётся, чужую
    // задачу не снимаем: проба откладывается так же, как по окончании (повтор — через тот же срок)
    // сброс пробы — одно место для отказа и для окончания (свою пробу с поста снимает только окончание)
    var probeUntilTick = tick + (6 + 3*hashRand(tick + pb.id.charCodeAt(1)))*TICK_HZ;
    var probeOff = function(){ P.prD = null; P.prT = 0; P.prBest = 0;
      P.ph = 0; P.cleared = false; P.at = 0; P.saw = 0; P.until = probeUntilTick;
      taskSetProbeLock(pb, 0); };
    var wasProbe = !!(pb.post && /^probe/.test(pb.post.tag));
    if(!intentProposeTask(pb, P.pt, look, true, "probe"+key, {
      acceptAction: { kind: "probeAccept" },
      rejectAction: { kind: "probeReject", probeKey: key, until: probeUntilTick }
    }).ok){ probeOff(); return; }
    // (v521, отметка владельца 10.11: у TN1R «перебивают путь shift и probeA» — личная перестановка и проба одного уровня сменяли друг друга
    // каждые 1,5 с) проба по решению IGL заменяет личную перестановку этого бота в этом раунде: одна задача, а не две
    // напарник — ~150px позади пробы по той же линии, смотрит туда же
    if(P.buddy){
      var bu = ts.filter(function(o){ return o.id === P.buddy; })[0];
      // (аудит 11.10) напарник сам вышел пробой своей группы — он занят: раньше обе пробы ставили ему пост каждый тик
      // (probeB ↔ probePairA, сотни смен поста подряд — стоял на месте)
      if(bu && bu._probe && bu._probe !== P && bu._probe.round === roundNum && bu._probe.ph === 1){ P.buddy = null; bu = null; }
      if(bu && bomb.state === "dropped" && (tt.fetchId === bu.id || (tt.fetchCover && tt.fetchCover.id === bu.id))){ P.buddy = null; bu = null; } // (v286) занят бомбой
      if(bu && !bu._sawEnemy && !tradeGoing(bu)){
        var ln = DM.hypot(P.pt.x-from.x, P.pt.y-from.y) || 1, back = Math.min(150, ln*0.6);
        var bp = walk({x: P.pt.x + (from.x-P.pt.x)/ln*back, y: P.pt.y + (from.y-P.pt.y)/ln*back});
        if(intentProposeTask(bu, bp, look, true, "probePair"+key, { acceptAction: { kind: "probePairAccept" } }).ok){ /* acceptAction при коммите */ }
      }
    }
    // выглянул — и назад: проба не стоит в открытую (джиггл, а не холд)
    var stay = P.deep ? 1.2*TICK_HZ : 0.35*TICK_HZ;
    if(pb._sawEnemy && !P.saw){ P.saw = tick; }
    if(P.saw && tick - P.saw > 0.25*TICK_HZ && !pb._sawEnemy) stay = 0; // увидел, дал инфу — уходит
    if(pb.atPost && !P.saw && !P.cleared && tick - (P.at || tick) > stay){
      P.cleared = true;
      var enN = intelEstimate("T", to.x, to.y, 450, 6*TICK_HZ).n;
      if(enN === 0){
        markClear("T", to.x, to.y, pb.id);
        // там пусто — двое из этой группы идут брать контроль в другом месте,
        // пока до выхода есть время (потом зайдут на сайт уже оттуда)
        var tt2 = teamTac.T, SH = SHIFT_TO[key.charAt(0)];
        if(SH && tt2 && tt2.phase === "setup" && tt2.execTick - tick > 10*TICK_HZ && !tt2["_sh"+key]){
          tt2["_sh"+key] = true;
          var movers = ts.filter(function(o){ return o !== pb && o.alive && o.post && o.post.tag.indexOf("stage"+key.charAt(0)) === 0 &&
            !(bomb.state === "carried" && bomb.carrier === o) && o.tRole !== "awp"; }).slice(0, 2);
          movers.forEach(function(o, oi){
            var zn = SH[oi % SH.length], pt = zonePoint(zn.pos, o), lk = zonePoint(zn.look, pt);
            if(!pt) return;
            o._shift = {round:roundNum, site:key.charAt(0), epoch:(teamTac.T && teamTac.T.planEpoch) || 1, pt:pt, look:lk || GEO[key.charAt(0)].anchor, name:zn.pos};
            voiceLog("T", "sh"+o.id, o.id, "там пусто — иду на "+zn.pos);
          });
        }
      }
    }
    // (v519, пак 09.11 п.13; Р-30: «почти дошёл — пусть идёт дальше») (владелец 18.11: «пробы не надо отменять за какое-то время») проба
    // снимается не по сроку, а когда бот не идёт к точке (застрял / стоит) — общее «идёт ли» taskWalkOn (task)
    if(wasProbe && ((pb.atPost && tick - (P.at || (P.at = tick)) > stay) || (!pb.atPost && !taskWalkOn(pb, P.pt, P)))){
      probeOff(); if(pb.post && /^probe/.test(pb.post.tag)) intentReleaseTask(pb); // вернётся на пост группы со следующего тика (снимает только свою пробу)
    }
    if(!wasProbe || !pb.atPost) P.at = 0;
  });
}
function probeViewPoint(from, to, look){
  var fz = from.z != null ? from.z : visFloorAt(from.x, from.y);
  var tz = to.z != null ? to.z : visFloorAt(to.x, to.y, fz);
  var wp = buildWaypointPath(from.x, from.y, fz, to.x, to.y, tz), pts = [{x:from.x, y:from.y, z:fz}];
  wp.forEach(function(w){ pts.push({x:w[0], y:w[1], z:w[2] != null ? w[2] : fz}); });
  var tot = 0; for(var i=1;i<pts.length;i++) tot += DM.hypot(pts[i].x-pts[i-1].x, pts[i].y-pts[i-1].y);
  if(tot < 60) return null;
  var cum = 0, firstVis = null, bestVis = null, bestExp = Infinity, toEz = tz + VIS_EYE.stand;
  for(var j=1;j<pts.length;j++){
    var A = pts[j-1], B = pts[j], L = DM.hypot(B.x-A.x, B.y-A.y), n = Math.max(1, Math.ceil(L/12));
    for(var k=1;k<=n;k++){
      var pz = A.z + (B.z - A.z)*k/n;
      var p = {x: A.x + (B.x-A.x)*k/n, y: A.y + (B.y-A.y)*k/n, z: pz}, c = cum + L*k/n;
      if(c < 0.12*tot || c > 0.56*tot) continue;
      if(hasVision(p.x, p.y, to.x, to.y, pz + VIS_EYE.stand, toEz)){
        if(!firstVis) firstVis = p;
        var exP = typeof spotExposure === "function" ? spotExposure("T", p.x, p.y) : 0;
        if(exP <= 2) return walk(p);
        if(exP < bestExp){ bestExp = exP; bestVis = p; }
      }
    }
    cum += L;
  }
  if(bestVis) return walk(bestVis);
  if(firstVis) return walk(firstVis);
  return walk({x: from.x + (to.x-from.x)*0.42, y: from.y + (to.y-from.y)*0.42, z: fz});
}
// ---- отмеченные "проверено — пусто" зоны (для слоя «коллы» и решений) ----
var CLEARZ = {CT:{}, T:{}};
function clearzReset(){ CLEARZ = {CT:{}, T:{}}; }   // (17.11, модули) сброс «проверено — пусто» — у хозяина (190 lkpReset, 530)
// (v281, владелец 14.10: Donut, тики 6190–6250 — трое CT прошли мимо T в известной позиции t_donut_3) известные позиции
// врага из демок (KNOW_POSITIONS): какие команда уже видела пустыми. Позиция «чистая», только если свой реально видел
// именно эту точку (обзор + линия, не сквозь дым); снова опасна, когда враг успел бы добежать до неё из любой зоны,
// где он по таймингу уже может быть (REACH) — бегом, SPEED
var POSCLR = {CT:{}, T:{}};
var _POSL = {};
function enemyPositions(team){
  if(_POSL[team]) return _POSL[team];
  var pts = (typeof KNOW_POSITIONS !== "undefined" && KNOW_POSITIONS.points) || [], side = team === "CT" ? "T" : "CT", L = [], sumZ = {};
  pts.forEach(function(p){ if(p.side !== side || typeof p.x !== "number") return; var z = bzOf(p.x, p.y); if(z < 0) return;
    L.push({id: p.id, x: p.x, y: p.y, z: z, share: p.share || 0.01, r: Math.max(20, p.spread || 30)}); sumZ[z] = (sumZ[z] || 0) + (p.share || 0.01); });
  L.forEach(function(q){ q.frac = q.share / sumZ[q.z]; });
  return (_POSL[team] = L);
}
function posClearValid(team, id){ var c = POSCLR[team][id]; return !!c && tick < c.until; }
function posClearTick(team){
  var C = _POSL.__dist || (_POSL.__dist = {m:{}, s:""});
  var sig = (MAP && MAP.name ? MAP.name : "") + "|" + (typeof WALLS_SIG !== "undefined" ? WALLS_SIG : "") + "|" + (typeof NAV_GRAPH_VER !== "undefined" ? NAV_GRAPH_VER : 0);
  if(C.s !== sig){ C.m = {}; C.s = sig; }
  var L = enemyPositions(team), R = REACH[team];
  bots.forEach(function(b){ if(!b.alive || b.team !== team || tick < (b.blindUntil||0)) return;
    L.forEach(function(q){ var d = DM.hypot(q.x-b.x, q.y-b.y); if(d > 1100 || posClearValid(team, q.id)) return;
      if(!inFov(b, q.x, q.y) || !hasLOS(b.x, b.y, q.x, q.y, b.z) || smokeBlocks(b.x, b.y, q.x, q.y)) return;
      var until = Infinity;
      var qz = (typeof ZONE_Z !== "undefined" && BZ.ids[q.z]) ? ZONE_Z[BZ.ids[q.z]] : undefined;
      if(R){
        var miss = [];
        for(var k = 0; k < R.length; k++){ if(R[k] > tick || !BZ.cent[k]) continue;
          var ck = q.id + "|" + k, dtT = C.m[ck];
          if(dtT !== undefined){
            var ttC = tick + dtT; if(ttC < until) until = ttC;
          } else {
            var zc = BZ.cent[k], tickStepMax = (SPEED * 1.15) / TICK_HZ;
            var lbT = DM.hypot(zc.x - q.x, zc.y - q.y) / tickStepMax;
            miss.push({k: k, ck: ck, zc: zc, lbT: lbT});
          }
        }
        if(miss.length){
          miss.sort(function(a, c){ return a.lbT - c.lbT; });
          for(var mi = 0; mi < miss.length; mi++){
            var m = miss[mi];
            if(tick + m.lbT >= until) break;
            var dtM = C.m[m.ck] = evalTravel({x: m.zc.x, y: m.zc.y, z: ZONE_Z[BZ.ids[m.k]]}, q, {noWeapon: true, targetZ: qz}).sec * TICK_HZ;
            var ttM = tick + dtM; if(ttM < until) until = ttM;
          }
        }
      }
      POSCLR[team][q.id] = {tick: tick, until: until, by: b.id}; }); });
}
// (v321, М24, отметка владельца) T, проходя мимо сайта, видит его зоны (pos.tClear, входы) — если там никого, говорит
// «чекнул X — пусто» (как CT на выходе за инфой): команда знает, что там чисто. Одна зона — один колл за раунд.
// (v381, М24, владелец 16.10: «sh1ro чекнул Market — пусто», хотя там не был или видел только часть зоны; «B прочекали — пусто» ещё
// из B Apps) «пусто» — только когда проверены ВСЕ места зоны, где обычно стоят (позиции из демок, KNOW_POSITIONS): каждое было
// в поле зрения и на линии видимости у кого-то из своих (posClearTick) за последние CLR_POS_SEC с. Мест у зоны нет — нужно увидеть
// в поле зрения сам ≥ 2/3 её точек (ZONE_SAMPLES). Говорит тот, кто проверил последнее место
var CLR_POS_SEC = 6;   // проектное число: насколько свежей должна быть проверка каждого места зоны
function tClearCalls(){
  var names = [];
  ["A","B"].forEach(function(k){ if(POS[k]) (POS[k].tClear || []).concat(POS[k].entries || []).forEach(function(n){ if(names.indexOf(n) < 0) names.push(n); }); });
  if(POS.M) (POS.M.tHold || []).concat(POS.M.ctHold || []).forEach(function(n){ if(names.indexOf(n) < 0) names.push(n); });
  if(!names.length) return;
  var EP = enemyPositions("T"), ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
  names.forEach(function(n){
    var p = zonePoint(n); if(!p) return;
    var zid = zoneIdAt3(p.x, p.y, p.z); if(!zid) return;
    var C = CLEARZ.T[zid]; if(C && C.round === roundNum) return;
    var j = BZ.idx[zid], ps = EP.filter(function(q){ return q.z === j; }), who = null;
    if(ps.length){
      var last = -1;
      for(var i = 0; i < ps.length; i++){ var c = POSCLR.T[ps[i].id];
        if(!c || !posClearValid("T", ps[i].id) || tick - c.tick > CLR_POS_SEC*TICK_HZ) return;
        if(c.tick > last){ last = c.tick; who = c.by; } }
    } else {
      var smp = ZONE_SAMPLES[zid] || []; if(smp.length < 3) return;
      who = (ts.filter(function(b){ return zoneSeenAll(b.id, zid); })[0] || {}).id;   // (Г1) достаточно ≥ 75% точек зоны
    }
    var wb = who && ts.filter(function(b){ return b.id === who; })[0]; if(!wb) return;
    // сам сейчас видит врага — ему не до коллов; враг в зоне виден своим — не пусто
    // (изоляция, аудит Codex P-A, 27.11) «видит» — единый кадр зрения (_visible: 3D, дым, конус), а не линия до настоящего места каждого CT
    if((wb._visible || []).some(function(e){ return e.alive && e.team === "CT"; })) return;
    if(ts.some(function(b){ return (b._visible || []).some(function(e){ return e.alive && e.team === "CT" && zoneIdAt3(e.x, e.y, e.z) === zid; }); })) return;
    if(markClear("T", p.x, p.y, wb.id, ps.length > 0, p.z)) CLEARZ.T[zid].round = roundNum;
  });
}
// (Г1, 04.11, разбор отметок «угроза»: «чекнул A Site — пусто», а CT стоял в невидимой трети зоны — 23 из 767 коллов на 8 матчах Mirage)
// «пусто» — только про то, что реально видели: зона пуста, только если тот, кто говорит, сейчас видит ≥ 75% её точек (ZONE_SAMPLES: в поле
// зрения, на линии, ≤ 1100), либо проверены все демо-позиции зоны (posChecked — tClearCalls)
function zoneSeenAll(who, zid){
  var wb = who && bots.filter(function(o){ return o.id === who; })[0], smp = ZONE_SAMPLES[zid] || [];
  if(!wb || !wb.alive || !smp.length || tick < (wb.blindUntil||0)) return false;
  var visEnemyInZone = bots.some(function(o){ return o.alive && o.team === wb.team && (o._visible || []).some(function(e){ return e.alive && e.team !== wb.team && zoneIdAt3(e.x, e.y, e.z) === zid; }); });
  if(visEnemyInZone) return false;
  var seenCnt = 0;
  for(var i = 0; i < smp.length; i++){
    var q = smp[i];
    if(DM.hypot(q.x-wb.x, q.y-wb.y) < 1100 && inFov(wb, q.x, q.y) && hasVision(wb.x, wb.y, q.x, q.y)) seenCnt++;
  }
  var reqCnt = smp.length <= 2 ? smp.length : Math.max(1, Math.ceil(smp.length * 0.75));
  return seenCnt >= reqCnt;
}
var CLEAR_HEARD_SEC = 8;   // с: «шаги здесь» ещё свежие (проектное число)
function markClear(team, x, y, who, posChecked, z){
  var zid = zoneIdAt3(x, y, z); if(!zid) return null;
  if(!posChecked && !zoneSeenAll(who, zid)) return null;
  CLEARZ[team][zid] = {tick:tick, x:x, y:y, z:z, round:roundNum};
  knowClearZone(team, x, y, null, z);
  // (v566, владелец 12.11: «если шаги Tetris, то как Tetris чисто») звук на слух ложится в соседнюю зону; команда только что сказала шаги
  // здесь, а глазами тут пусто — так и говорят: чисто, шаги дальше (сказанное о шагах — доска войса, 230)
  var TH = teamOf(team).threats[zid], heard = TH && tick - TH.tick <= CLEAR_HEARD_SEC*TICK_HZ;
  voiceLog(team, "clz"+zid, who, (zoneUserName(zid) || calloutName(x, y, false, z).replace(/^на /, ""))+" чисто"+(heard ? ", шаги дальше" : ""));
  return zid;
}
// (v490) оценка сайта k командой team — по тому, где команда недавно видела живых врагов: «не знаем, где» = живые враги, которых своя команда
// не видела / не слышала за SITE_SEEN_SEC с дальше SITE_AWAY от сайта. Ступени: 0 — «вероятно пуст» (все замечены в другом месте), 1 —
// «возможно ослаблен», 2+ — «защищён». Калибровка по факту (прогон 141, v489, 16 матчей на карту, выборки раз в секунду после 40-й с):
//   0 неизвестных — сайт пуст в 94,8 % (Mirage) / 91,1 % (Ancient); 1 — 30 / 36 %; 2 — 12 / 13 %; 3+ — ≤ 5 %.
// Было (v482): все 6 главных точек CT прочеканы за 12 с — почти не срабатывало; до v482: любые 2 зоны — ложно в 90–93 %.
// Свежая инфа о враге у самого сайта (≤ SITE_SEEN_SEC) — «защищён» всегда. Ответ {unknown, near, level: "empty" | "weak" | "held"}
var SITE_SEEN_SEC = 8, SITE_AWAY = 900;   // с, px — как в калибровке (сторож rec2.js); 8 с — окно свежей инфы intelEstimate, 900 — проектное
function siteAssess(team, k){
  var S = SITES[k], BL = kvLast(team), foe = team === "T" ? "CT" : "T", unknown = 0, near = 0;
  bots.forEach(function(o){ if(o.team !== foe || !o.alive) return; var q = BL[o.id];
    var fresh = q && tick - q.tick <= SITE_SEEN_SEC*TICK_HZ;
    if(fresh && DM.hypot(q.x-S.x, q.y-S.y) <= SITE_AWAY) near++; else if(!fresh) unknown++; });
  var allyOn = bots.some(function(o){
    if(o.team !== team) return false;
    if(!o.alive || o._sawEnemy) return false;
    var nearS = onSite(S, o.x, o.y) || (DM.hypot(o.x - S.x, o.y - S.y) < 280 && hasLOS(o.x, o.y, S.x, S.y, o.z, S.z));
    if(!nearS) return false;
    if(DM.hypot(o.x - S.x, o.y - S.y) >= 100 && smokeBlocks(o.x, o.y, S.x, S.y, o.z, S.z)) return false;
    return true;
  });
  var allyTook = !!(allyOn && near === 0);
  var P = POS[k], smokedApproaches = 0, enemySmokedApproaches = 0;
  if(smokes.length > 0 && P && P.ctRetake){
    var CZs = CLEARZ[team] || {}, Ss = SITES[k];
    P.ctRetake.forEach(function(n){
      var p = zonePoint(n, Ss); if(!p) return;
      var z = zoneIdAt3(p.x, p.y, p.z), c = z && CZs[z];
      var fr = !!(c && c.round === roundNum && tick - c.tick <= CLR_POS_SEC*TICK_HZ);
      var al = bots.some(function(o){ return o.alive && o.team === team && zoneIdAt3(o.x, o.y, o.z) === z; });
      if(!fr && !al && smokeCovered(p.x, p.y, team)){
        smokedApproaches++;
        var hasEnemySm = smokes.some(function(sm){
          if(sm.team === team) return false;
          var sr = smokeRadiusNow(sm); if(sr <= 15) return false;
          if(!areaHas(sm, sr + 40, p.x, p.y)) return false;
          return sm.z == null || p.z == null || (typeof navSameFloorZ !== "function") || navSameFloorZ(sm.z, p.z, 128);
        });
        if(hasEnemySm) enemySmokedApproaches++;
      }
    });
  }
  var confirmedFull = siteConfirmed(team, k);
  var keyHoldClean = true;
  if(P && P.ctHold && P.ctHold.length){
    var CZh = CLEARZ[team] || {}, Sh0 = SITES[k];
    var clrHoldN = P.ctHold.filter(function(n){
      var ph = zonePoint(n, Sh0); if(!ph) return false;
      var zh = zoneIdAt3(ph.x, ph.y, ph.z), ch = zh && CZh[zh];
      return !!(ch && ch.round === roundNum && tick - ch.tick <= CLR_POS_SEC*TICK_HZ) || bots.some(function(o){ return o.alive && o.team === team && DM.hypot(o.x - ph.x, o.y - ph.y) < 180; });
    }).length;
    if(clrHoldN === 0) keyHoldClean = false;
  }
  var safeTakeEmpty = (team === "T" ? (allyTook && (unknown === 0 || keyHoldClean)) : false) && smokedApproaches === 0;
  var siteSafeToPlant = !!(allyTook && enemySmokedApproaches === 0);
  var zSite = zoneIdAt3(S.x, S.y, S.z);
  var zStSite = zSite && typeof zoneState === "function" ? zoneState(team, zSite) : null;
  var siteCompromised = !!(zStSite && (zStSite.flags.enemy || zStSite.flags.lost));
  if(zStSite && zStSite.flags.enemy) near = Math.max(near, 1);
  var level = near ? "held" : (safeTakeEmpty || unknown === 0) ? "empty" : (unknown === 1 || (team === "T" && allyTook)) ? "weak" : "held";
  var confirmed = false;
  if(level === "empty"){
    confirmed = !siteCompromised && (confirmedFull || (allyTook && keyHoldClean && smokedApproaches === 0 && !smokeCovered(S.x, S.y, team)));
  }
  return {
    unknown: unknown, near: near, level: level,
    confirmed: confirmed,
    allyTook: allyTook, smokedApproaches: smokedApproaches,
    enemySmokedApproaches: enemySmokedApproaches,
    siteSafeToPlant: siteSafeToPlant
  };
}
// (00_PLAN, пакет тактики, ответ владельца 2 от 04.11 + v654 Раздел 7): дым НЕ означает безопасность зоны или подхода — подход подтверждён только проверкой глазами или живым союзником
function siteConfirmed(team, k){
  var P = POS[k], CZ = CLEARZ[team] || {}, S = SITES[k]; if(!P || !P.tClear || !P.tClear.length) return false;
  var fresh = function(n){ var p = zonePoint(n, S); if(!p) return true; var z = zoneIdAt3(p.x, p.y, p.z), c = z && CZ[z];
    return !!(c && c.round === roundNum && tick - c.tick <= CLR_POS_SEC*TICK_HZ); };
  if(!P.tClear.every(fresh)) return false;
  return (P.ctRetake || []).every(function(n){
    var p = zonePoint(n, S); if(!p) return true; var z = zoneIdAt3(p.x, p.y, p.z);
    var zSt = z && typeof zoneState === "function" ? zoneState(team, z) : null;
    if(zSt && (zSt.flags.enemy || zSt.flags.lost)) return false;
    var allyCovers = bots.some(function(o){
      if(!o.alive || o.team !== team) return false;
      if(zoneIdAt3(o.x, o.y, o.z) === z) return true;
      return (o.blindUntil || 0) <= tick && DM.hypot(o.x - p.x, o.y - p.y) < 380 && hasVision(o.x, o.y, p.x, p.y, o.z, p.z);
    });
    return fresh(n) || allyCovers;
  });
}
// IGL не идеален: примерно в четверти случаев повод для колла (соло, пустой
// сайт, стак) он пропускает — решение принимается один раз на повод за раунд
function iglReads(tt, kind){
  var k = "_ir"+kind; if(tt[k] === undefined) tt[k] = hashRand(roundNum*131 + matchNum*17 + kind.charCodeAt(0)*7) >= (BAL.iglErr||0);
  if(!tt[k] && !tt[k+"log"]){ tt[k+"log"] = true; logEvent("IGL: не среагировал на инфу ("+({po:"пустой сайт", st:"стак", so:"соло"})[kind]+") — играем по плану"); }
  return tt[k];
}
function soloMayWalk(b){
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  if(secLeft < 22) return false;
  var site = teamTac.T && SITES[teamTac.T.site]; if(!site) return false;
  // время на шаг до точки по реальному маршруту (SPEED * WALK_SPEED_FRAC * weaponSpeedMul)
  if(!evalTravel(b, site, {mode: "walk", path: true, budgetSec: secLeft - 12}).ok) return false;
  var cts = bots.filter(function(o){ return o.team === "CT" && o.alive; });
  var allKnownFar = cts.every(function(o){ var e = kvLast("T")[o.id]; return e && tick - e.tick < 5*TICK_HZ && DM.hypot(e.x-site.x, e.y-site.y) > 1100; });
  return !allKnownFar;
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function lurkSetLurkArr(bot, value){ return bot._lurkArr = value; }
function lurkSetLurkIdx(bot, value){ return bot._lurkIdx = value; }
function lurkSetLurkPh(bot, value){ return bot._lurkPh = value; }
function lurkSetProbe(bot, value){ return bot._probe = value; }
function lurkSetProbeUtil(probeOwner, utilVal){
  var probeRec = probeOwner && probeOwner._probe;
  if(probeRec && probeRec.round === roundNum) probeRec.util = utilVal;
}
function lurkProbeOff(bot, probeKey, untilTick){
  var P = bot && bot._probe;
  if(P && (!probeKey || P.key === probeKey)){
    P.prD = null; P.prT = 0; P.prBest = 0;
    P.ph = 0; P.cleared = false; P.at = 0; P.saw = 0;
    P.until = untilTick != null ? untilTick : (tick + 6 * TICK_HZ);
  }
  if(typeof taskSetProbeLock === "function") taskSetProbeLock(bot, 0);
}
function lurkResetPlan(bot){ bot._shift = null; bot._lurkPlan = null; }
