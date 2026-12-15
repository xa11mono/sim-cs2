// [хозяева: holdSetHoldLog] =====================================================================
// (v150) ПРО-ЛАЙНАПЫ ИЗ ДЕМОК: 12 матчей, повторяющиеся броски (одна точка
// броска → одна точка падения, ≥3 раз, ≥2 матча). У каждого — доля раундов,
// в которых про его кидают (prob), и среднее время броска (at, с от начала).
// Каждый раунд лайнап "разыгрывается" с этой вероятностью — так набор гранат
// меняется от раунда к раунду, как у живых команд.
// =====================================================================
PRO_LINEUPS_RAW = PRO_LINEUPS_RAW.concat(MAP.lineups.proExtra);
var PRO_LINEUPS = null, PRO_GROUPS = {};
function proLineups(){
  if(PRO_LINEUPS) return PRO_LINEUPS;
  if(typeof PRO_LINEUPS_RAW === "undefined") return (PRO_LINEUPS = []);
  PRO_LINEUPS = PRO_LINEUPS_RAW.map(function(L){
    var f = snapToWalkable(L.from.x, L.from.y) || L.from;
    return {id:L.id, team:L.team, type:L.type, trigger:L.trigger, site:L.site, name:L.name, from:{x:f.x, y:f.y}, to:L.to, prob:L.prob, at:L.at, pro:true};
  });
  // (v423, 3в) одна цель — одна граната: лайнапы про одной стороны, триггера, сайта и типа с целью в одной зоне карты — группа
  // (tools/pro/cluster.py режет броски по месту броска: смок на Stairs с T Roof, с T Ramp… — у каждого свой маленький p)
  PRO_GROUPS = {};
  PRO_LINEUPS.forEach(function(L){
    var zt = zoneIdAt(L.to.x, L.to.y) || (Math.round(L.to.x/150)+","+Math.round(L.to.y/150));
    // (v430, М167, м1 Mirage р4: смок Catwalk «инста» (donk) и «сетап» (TN1R) — два дыма в одно место) группа — по моменту плана гранат
    // (plan: CT по времени, T инста и сетап — «сейчас»), а не по триггеру; у «сейчас» — без сайта (та же цель в тактике на A и на B)
    var mo = npMomentOfLineup(L);
    L.grp = [L.team, mo, mo === "now" ? "" : L.site, L.type, zt].join("|");
    (PRO_GROUPS[L.grp] = PRO_GROUPS[L.grp] || []).push(L);
  });
  return PRO_LINEUPS;
}
// розыгрыш группы на раунд: граната в эту цель летит с вероятностью — сумма долей её лайнапов (не больше 1; доли посчитаны на одни
// и те же раунды — tools/pro/cluster.py ctxN). Место броска заранее не выбирается (v424: в v423 выбиралось по долям — на Mirage м1 р3 выпал
// смок в Window со спавна, а со спавна кинуть было некому — окно не закрыли): выпала цель — открыты все места группы, кидают с того,
// где первым нашёлся бросающий, остальные места группы гасятся (proGroupDone)
function proRollGroup(L){
  var G = PRO_GROUPS[L.grp] || [L], hid = 0, i;
  // (v429) гранаты на тайминг (CT по времени) и сетапа / выхода T — по плану гранат команды (plan): цель летит, если её запланировали
  // (у кого-то из живых граната с этой целью), а не по своему кубику; колл, ретейк, после планта — кубиком, как было
  if((L.team === "CT" && L.trigger === "timed") || (L.team === "T" && (L.trigger === "insta" || L.trigger === "setup" || L.trigger === "exec"))){
    var win0 = npPlanned(L); G.forEach(function(x){ nadeFlags["pr"+x.id] = win0; }); return;
  }
  for(i = 0; i < L.grp.length; i++) hid = (hid*31 + L.grp.charCodeAt(i)) % 1000003;
  var sum = 0; G.forEach(function(x){ sum += x.prob; });
  var win = hashRand(roundNum*7919 + matchNum*104729 + hid) < Math.min(1, sum);
  G.forEach(function(x){ nadeFlags["pr"+x.id] = win; });
}
// лайнап группы нашёл бросающего — другие места той же цели в этом раунде не кидаются
function proGroupDone(L){
  if(!L.pro || !L.grp) return;
  (PRO_GROUPS[L.grp] || []).forEach(function(x){ if(x !== L) nadeFlags["lu"+x.id] = true; });
}
// встроенная "общая" граната не летит, если про-лайнапы того же типа уже
// покрывают эту ситуацию (сторона, триггер, сайт)
var PRO_COVER = null;
function proCovers(key){
  if(!PRO_COVER){ PRO_COVER = {}; proLineups().forEach(function(L){ PRO_COVER[L.team+"|"+L.trigger+"|"+L.site+"|"+L.type] = 1; if(L.site === "any"){ PRO_COVER[L.team+"|"+L.trigger+"|A|"+L.type] = 1; PRO_COVER[L.team+"|"+L.trigger+"|B|"+L.type] = 1; } }); }
  var p = key.split("."), trig = {insta:"insta", exec:"exec", pp:"postplant", call:"call", retake:"retake"}[p[1]];
  if(!trig) return false;
  var bl = (typeof builtinLineups === "function" ? builtinLineups() : []).filter(function(L){ return L.key === key; })[0];
  if(!bl) return false;
  var site = p[1] === "insta" ? "any" : p[p.length-1];
  // (v422, владелец 25.10: «выход в сухую, гранаты остаются в карманах»; Mirage м1 р2 — смок «вход CT» отклонён) граната выхода: встроенная
  // не летит, только если лайнап про того же типа на этот сайт В ЭТОМ РАУНДЕ выпал и нашёл, кто кинет (как свои лайнапы — builtinAllowed).
  // Было: отключалась, если такой лайнап про вообще есть, — на Mirage их десятки с p 0,02–0,09, и на выходе не летело почти ничего
  if(trig === "exec") return proLineups().some(function(L){
    return L.team === p[0] && L.trigger === "exec" && (L.site === site || L.site === "any") && L.type === bl.type &&
      nadeFlags["pr"+L.id] === true && !!nadeFlags["luok"+L.id];
  });
  return !!(PRO_COVER[p[0]+"|"+trig+"|"+site+"|"+bl.type] || PRO_COVER[p[0]+"|"+trig+"|any|"+bl.type]);
}

// маршрут фланга: мид со стороны T → подход T к сайту → вход на сайт (в спину).
// Возвращает false, когда фланг закончен и бот играет по обычной логике.
function flankPost(b, F, planted){
  if(typeof aliveCount === "function" && aliveCount("T") === 0) return false;
  if(planted && (F.stage === 0 || bots.some(function(o){ return o.alive && o.team === "CT" && o.defusing; }))) return false;
  var g = GEO[F.site];
  // маршрут фланга по названиям зон: вниз через мид на сторону T (набор карты: tactics.plays.ctFlank)
  var CF = MAP.tactics.plays.ctFlank || {route:{}, stage:{}}, fk = F.site === "A" ? "A" : "B";
  if(!F.routed){ F.routed = true;
    intentProposeRoute(b, CF.route[fk], "flank"+F.site); }
  var fst = CF.stage[fk];
  // (00_PLAN, ответ владельца 9 от 04.11) фланг «по своей стороне прямо на сайт» (набор карты: ctFlank.end = "site", Mirage): после маршрута —
  // с последней его зоны на сайт (вход CT), без захода на сторону T
  if(CF.end === "site"){
    var rr = CF.route[fk] || [], lastZ = rr.length ? zonePoint(rr[rr.length-1], g.ctEntry) : null;
    var ptsS = [{p: lastZ || g.ctEntry, look: SITES[F.site], tag: "flank0"}, {p: planted && ctBombPos() ? walk(ctBombPos()) : siteDefCenter(F.site), look: g.tEntry, tag: "flank1"}];
    if(F.stage >= ptsS.length) return false;
    var PS = ptsS[F.stage], rPs = intentProposeTask(b, PS.p, PS.look, true, PS.tag);
    if(!rPs.ok && rPs.why === "нет пути"){ F.stage++; F.arr = 0; }
    if(b.atPost && b.post && b.post.tag === PS.tag){ if(!F.arr) F.arr = tick; if(tick - F.arr > 40){ F.stage++; F.arr = 0; } }
    return true;
  }
  var pts = [
    {p: (fst && zonePoint(fst, g.tStage)) || GEO.tMid,  look: g.tStage, tag: "flank0"},
    {p: g.tStage,  look: g.tEntry, tag: "flank1"},
    {p: g.tEntry,  look: (planted && ctBombPos()) || SITES[F.site], tag: "flank2"}   // (изоляция, 27.11; аудит № 9) бомба — по знанию CT
  ];
  // уже заложили, а он ещё даже не на стороне T — смысла обходить нет, ретейк
  if(planted && F.stage === 0) return false;
  if(F.stage >= pts.length) return false;
  var P = pts[F.stage];
  var rP = intentProposeTask(b, P.p, P.look, true, P.tag);
  if(!rP.ok && rP.why === "нет пути"){ F.stage++; F.arr = 0; }
  // (п.20 владельца 29.10, м1 р7: kyousuke, стоя на «за укрытие на перезарядку», прошёл все три этапа фланга без захода) этап — только на
  // точке этапа (пост этого этапа), а не на любом посту, куда его увела другая задача
  if(b.atPost && b.post && b.post.tag === P.tag){
    if(!F.arr) F.arr = tick;
    if(tick - F.arr > 40){ F.stage++; F.arr = 0; }   // коротко проверил угол — дальше
  }
  return true;
}
// раздел 12: где стоит (или встанет) опорник этого сайта — второй защитник
// выбирает точку под перекрёстный огонь относительно него
// второй защитник сайта: названная позиция под перекрёстный огонь с опорником
function secondOnSite(b, k, ap){
  var names = POS[k].ctSecond, ents = [GEO[k].tEntry].concat(entryPts(k));
  // точка выбирается один раз на раунд: иначе при каждом сдвиге опорника
  // (ap) ключ менялся и второй прыгал между двумя точками ("анкор-флап")
  if(BAL.stable2nd !== false && b._2nd && b._2nd.round === roundNum && b._2nd.k === k && b._2nd.m === matchNum){
    var r2 = intentProposeTask(b, b._2nd.p, b._2nd.look, true, "anchor2"+k);
    if(r2.ok) return true;
    if(r2.why === "нет пути") b._2nd = null;
    else return true;
  }
  var ni = posPickName(b, names, roundNum*211 + matchNum*37 + b.id.charCodeAt(2||1));
  var p = null;
  for(var t=0; t<names.length && !p; t++){
    var nm = names[(ni + t) % names.length];
    var q = namedSpot(nm, SITES[k], {team: "CT", see:ents, hideFrom:[GEO[k].tStage], cross: ap ? {from:ap, pt:GEO[k].tEntry} : null, key:"2nd"+k+(ap?Math.round(ap.x/40):"")});
    if(q && (!ap || DM.hypot(q.x-ap.x, q.y-ap.y) > 90)){ p = q; if(b._holdLog !== roundNum){ holdSetHoldLog(b, roundNum); logEvent(b.id+": вторым на "+k+" — «"+nm+"»"); } }
  }
  if(!p) return false;
  var lk2 = lookFrom(p, ents, GEO[k].tEntry, b);
  b._2nd = {round:roundNum, m:matchNum, k:k, p:p, look:lk2};
  var r2n = intentProposeTask(b, p, lk2, true, "anchor2"+k);
  if(!r2n.ok){ if(r2n.why === "нет пути"){ b._2nd = null; return false; } return true; }
  return true;
}
// ранний пик за инфой: агрессивный CT (опорник/роумер/AWP) в начале раунда
// иногда выходит вперёд — к подходу T, пока они ещё не дошли, — пару секунд
// смотрит и возвращается на своё место. Раз за раунд, только без инфы о T рядом.
function ctEarlyPeek(b, ct){
  var pa = prof(b, "aggr");
  if(!b.prof || pa < 0.7 || b._sawEnemy) return false;
  if(aliveCount("CT") < aliveCount("T")) return false; // нас меньше — не рискуем ранним пиком
  if(roundGoal("CT") === "keepGuns") return false; // (v559) цель «не отдать винтовки» (у T эко) — без раннего пика
  var rCT = ctRoleRead(b);
  if(rCT === "mid" && rmemRecent(RMEM.midDeath, 3).length >= 2) return false; // мидера рано снимают — без ранних пиков
  var since = (tick - roundStartTick)/TICK_HZ;
  var E = b._early;
  if(!E || E.round !== roundNum){
    var kE = npZoneOf(b), gE = GEO[kE === "A" || kE === "B" ? kE : (DM.hypot(b.x-SITES.A.x, b.y-SITES.A.y) < DM.hypot(b.x-SITES.B.x, b.y-SITES.B.y) ? "A" : "B")];
    var fE = rCT === "mid" ? GEO.ctMid : gE && gE.tEntry, spK = fE ? spawnEarlyK(b, calloutName(fE.x, fE.y).replace(/^(на|у|в)\s+/, "").replace(/[«»]/g, "")) : 1;
    E = b._early = {round:roundNum, go: hashRand(roundNum*733 + matchNum*41 + b.id.charCodeAt(2)*9) < (pa-0.5)*1.3*0.35*spK, st:0, spK: spK};
  }
  if(!E.go || E.st === 2) return false;
  if(ct.call || since > 24){ if(E.st === 1){ E.st = 2; } return false; }
  var zs = npZoneOf(b), k = zs === "A" || zs === "B" ? zs : (DM.hypot(b.x-SITES.A.x, b.y-SITES.A.y) < DM.hypot(b.x-SITES.B.x, b.y-SITES.B.y) ? "A" : "B");
  if(!/^(anchor|roamer|mid)/.test(rCT)) return false;
  // (v248) за инфой — не в одиночку: один выглядывает, тиммейт рядом на размене [11]
  if(E.st === 0 && !bots.some(function(o){ return o !== b && o.alive && o.team === b.team && nearP(o.x, o.y, o.z, b.x, b.y, b.z, TRADE_R); })) return false;
  // (v285, владелец 14.10) опорник выходит за инфой, только если на его сайте остаётся свой (≤450 px — как защитники в ротациях)
  if(E.st === 0 && /^anchor/.test(rCT) && !bots.some(function(o){ return o !== b && o.alive && o.team === b.team && DM.hypot(o.x-SITES[k].x, o.y-SITES[k].y) < 450; })) return false;
  var midSide = rCT === "mid" && npZoneOf(b) === "mid";
  var g = GEO[k], stg = rCT === "mid" ? (GEO.tMid || g.tStage) : g.tStage;
  // уже слышим/видим T рядом с точкой выхода — поздно, не лезем
  if(intelEstimate("CT", g.tEntry.x, g.tEntry.y, 600, 4*TICK_HZ).n > 0){ E.st = 2; return false; }
  // (D5 §7.1/§7.4) оценка окна первого контакта: если окно раннего тайминга закрыто или бот не успевает к p50 подхода T — отмена
  if(E.st === 0){
    var cwEarly = typeof routeContactWindow === "function" ? routeContactWindow(b, rCT === "mid" ? GEO.ctMid : g.tEntry, "T") : null;
    if(cwEarly && (cwEarly.windowClosed || cwEarly.arriveAt > cwEarly.foeP50 + 2.5)){
      E.st = 2;
      logEvent(b.id+": ранний пик отменён — окно тайминга закрыто ("+cwEarly.arriveAt+"с > T p50 "+cwEarly.foeP50+"с)");
      return false;
    }
  }
  if(!E.pt && rCT === "mid" && !midSide && !b.post) return false;
  if(!E.pt){
    var from = rCT === "mid" ? (midSide ? GEO.ctMid : b.post) : g.tEntry;
    E.pt = pickSpots("early"+k+rCT, from, 1, {team: "CT", rMax:220, minGap:40, see:[stg]})[0];
    if(!E.pt){ E.st = 2; return false; }
    // (этап B, М3) арбитр места не пустит ранний пик (задача важнее) — пик не начинается: ни колла, ни флешки под него; решится позже
    if(!taskCanSet(b, "earlyPeek")){ E.pt = null; return false; }
    E.st = 1;
    voiceLog("CT", "early"+b.id, b.id, "выгляну за инфой "+calloutName(E.pt.x, E.pt.y));
    // (00_PLAN п.14, владелец 05.11) под ранний пик — сначала «накиньте флешку» (plan: nadeAskFlash); некому — флешка себе (если есть и не эко у соперника)
    if(roundGoal("CT") !== "keepGuns" && nadeAskFlash(b, stg, "флешу под ранний пик "+b.id)){}
    else if(!b.nadeTask && b.nades && b.nades.flash > 0 && roundGoal("CT") !== "keepGuns" &&
            npCanUse(b, "flash", "now", typeof npZoneAt === "function" ? npZoneAt(stg.x, stg.y) : null) &&
            (typeof flashTeammateRisk !== "function" || !flashTeammateRisk(b, stg, 96).severe) &&
            hashRand(roundNum*97 + b.id.charCodeAt(2)*5) < 0.6){
      var whyF = "себе под ранний пик "+b.id;
      if(throwNade(b, "flash", stg.x, stg.y, true, whyF)){
        moveWaitPop(b, tick + Math.round(1.1*TICK_HZ), "pop:"+whyF, "ct-early");
      }
    }
  }
  if(b.atPost && b.post && b.post.tag === "earlyPeek"){
    if(!E.arr) E.arr = tick;
    // (v271, просьба владельца 13.10) никого — подпуш идёт дальше, пока по таймингу T туда ещё не могли дойти (REACH —
    // знание команды, не подглядывание): до конца прохода к их стороне. У про CT в 8 % раундов доходят до Candle, в 5 % —
    // до A Hall, в 4 % — до Stairs (88 демок, первые 35 с); у ботов до v271 — 0 (стояли у входа 2,5 с и назад).
    // Дальше идти некуда — «пусто» в войс (markClear: знание команды и колл «чекнул … — пусто») и назад на точку
    if(tick - E.arr > 0.8*TICK_HZ && !E.deepDone){
      // (00_PLAN, владелец 05.11: «на Top Mid — не один: либо вдвоём по миду, либо кто-то держит с Short, чтобы Top Mid был виден») подпуш
      // дальше — только в связке: свой рядом (TRADE_R) или свой видит точку подпуша; дальше — до последней такой точки
      var paired = function(q){ return bots.some(function(o){ return o !== b && o.alive && o.team === b.team && (nearP(o.x, o.y, o.z, q.x, q.y, q.z, TRADE_R) || hasLOS(o.x, o.y, q.x, q.y, o.z)); }); };
      var stgZ = stg.z != null ? stg.z : visFloorAt(stg.x, stg.y, b.z);
      var wp = buildWaypointPath(b.x, b.y, b.z, stg.x, stg.y, stgZ), nxt = null;   // (п.3б) с высотой бота и цели
      for(var wi = 0; wi < wp.length; wi++){
        var q = {x: wp[wi][0], y: wp[wi][1], z: wp[wi][2] != null ? wp[wi][2] : b.z}, zq = bzOf(q.x, q.y);
        if(zq < 0 || reachPossible("CT", zq)) break;   // туда T уже могли дойти — дальше не лезем
        if(paired(q)) nxt = q;
      }
      if(nxt && DM.hypot(nxt.x-b.x, nxt.y-b.y) > 60){
        var wn = walk(nxt);
        E.pt = wn ? Object.assign({}, wn, {z: nxt.z != null ? nxt.z : visFloorAt(wn.x, wn.y, b.z)}) : nxt;
        E.arr = 0; E.deep = (E.deep||0) + 1; return intentProposeTask(b, E.pt, stg, true, "earlyPeek").ok;
      }
      E.deepDone = true;
    }
    if(E.deepDone && tick - E.arr > 0.8*TICK_HZ){
      E.st = 2;
      markClear("CT", b.x, b.y, b.id);
      logEvent(b.id+": ранний пик — никого"+(E.deep ? " (прошёл до конца)" : "")+", назад на точку");
      return false;
    }
  }
  return intentProposeTask(b, E.pt, stg, true, "earlyPeek").ok;   // (этап B, М3) отказ — остальной мозг CT работает (было: true без условия)
}
// ---- клатч CT до планта ----
// Раньше последний CT оставался "ротатором/опорником по роли": колл то
// появлялся, то гас — и бот бегал туда-сюда между точкой ротации и своей
// позицией, никуда не доходя. Теперь одно решение: сайт, где по инфе T
// (плант слышен / бомбу видели / карта вероятностей), иначе — угадывает
// (ближний). Играет его из укрытия с видом на вход; меняет решение только
// на сильную инфу (плант, бомба) или если новая инфа держится 8с+.
function ctClutch(b, ct){
  var C = b._clutch;
  if(!C || C.round !== roundNum) C = b._clutch = {round:roundNum, site:null, since:0};
  var PH = teamIntel.CT.plantHeard, car = teamIntel.CT.carrier;
  var plantSite = PH && tick - PH.tick < 5*TICK_HZ ? PH.site : null;
  var carSite = null;
  if(car && tick - car.tick < 8*TICK_HZ){ var dA = DM.hypot(car.x-SITES.A.x, car.y-SITES.A.y), dB = DM.hypot(car.x-SITES.B.x, car.y-SITES.B.y); if(Math.min(dA, dB) < 1000) carSite = dA < dB ? "A" : "B"; }
  var mA = beliefCount("CT", BZ.siteNear.A||[]), mB = beliefCount("CT", BZ.siteNear.B||[]);
  var infoSite = mA > mB + 0.5 ? "A" : (mB > mA + 0.5 ? "B" : null);
  // (v530, отметка владельца 10.11: «у него всех убили на A, он до сих пор на посту на B») карта вероятностей за 30 с остыла, и последний CT
  // «угадывал ближний сайт», хотя команда знала факты: где в этом раунде в последний раз видели живых T (радар, войс). Нет свежей инфы —
  // сайт, у которого их видели последним (большинство); не видели никого — как раньше, угадывает
  var seenSite = null;
  if(!plantSite && !carSite && !infoSite){ var BLc = kvLast("CT"), nA = 0, nB = 0;
    for(var sid in BLc){ var sq = BLc[sid], so = teamBot(sid); if(!so || !so.alive || so.team !== "T" || sq.tick < roundStartTick) continue;
      if(DM.hypot(sq.x-SITES.A.x, sq.y-SITES.A.y) < DM.hypot(sq.x-SITES.B.x, sq.y-SITES.B.y)) nA++; else nB++; }
    if(nA !== nB) seenSite = nA > nB ? "A" : "B"; }
  // (v583a, Д2.2) свой погиб на сайте ≤ 3 с назад (киллфид + радар) — факт, как «видели бомбу»: у про после смерти CT на сайте до планта
  // плант на этом сайте в 90–93 % (events, knowSiteShift); клатч берёт его сразу (знание обновится только в конце тика — без этого брал старый сайт
  // и ждал 8 с выдержки, р2 м302: «играю B» через 20 с)
  var deathSite = null, sgD = teamIntel.CT && teamIntel.CT.sig;
  if(sgD) for(var iD = sgD.length-1; iD >= 0; iD--){ var sD = sgD[iD]; if(tick - sD.tick > 3*TICK_HZ) break; if(sD.type !== "died" || sD.id === b.id) continue;
    ["A", "B"].forEach(function(X){ if(!deathSite && DM.hypot(sD.x-SITES[X].x, sD.y-SITES[X].y) <= KILL_SITE_R) deathSite = X; }); if(deathSite) break; }
  var want = plantSite || carSite || deathSite || infoSite || seenSite;
  var nT = aliveCount("T");
  if(!C.site){
    C.site = want || (DM.hypot(b.x-SITES.A.x, b.y-SITES.A.y) < DM.hypot(b.x-SITES.B.x, b.y-SITES.B.y) ? "A" : "B");
    C.since = tick; C.want = want; C.wantSince = tick;
    voiceLog("CT", "clutch", b.id, "я один против "+nT+" — "+(want ? "по инфе они на "+C.site+", играю "+C.site : "угадываю "+C.site+", тяну время"));
  } else if(want && want !== C.site){
    if(C.want !== want){ C.want = want; C.wantSince = tick; }
    var swHoldSec = Math.max(4, Math.min(11, 6 + 4 * prof(b, "disc") - 2 * prof(b, "aggr")));
    if(plantSite || carSite || (deathSite && want === deathSite) || (seenSite && want === seenSite) || tick - C.wantSince > swHoldSec*TICK_HZ){
      C.site = want; C.since = tick;
      voiceLog("CT", "clutchsw"+C.site, b.id, (plantSite ? "плант на "+want : carSite ? "бомба у "+want : deathSite === want ? "наших убили на "+want : "инфа на "+want)+" — иду туда");
    }
  }
  var k = C.site, g = GEO[k], defCtr = siteDefCenter(k);
  var rAreaC = Math.round(240 + 90 * prof(b, "risk"));
  var rMaxC = Math.round(300 + 110 * (1 - prof(b, "disc") * 0.4));
  holdGroup([b], {key:"clutch"+k, center:defCtr, rArea:rAreaC, rMax:rMaxC,
    voice:function(bb, r){ if(r.main) voiceLog("CT", "clutchpos"+k+Math.round(r.main.pt.x/60), bb.id, "встаю под "+calloutName(r.main.pt.x, r.main.pt.y).replace(/^на /,"")+(r.open - (r.main ? r.main.wn : 0) < 0.2 ? ", остальные входы закрыты" : "")); }}, "clutch:"+k);
  return true;
}
// ---- минус мидер: мид держит ротатор (или роумер), но не в открытую ----
function midCoverPick(cts){
  var ct = teamTac.CT, S = ct._mcv;
  if(S && S.round === roundNum && (S.id ? cts.some(function(o){ return o.id === S.id; }) : tick < S.until)) return S.id;
  var best = null, bd = 1e9;
  cts.forEach(function(o){
    var oRole = ctRoleRead(o);
    if(oRole === "mid" || o.planting || o.defusing || o._sawEnemy) return;
    if(!taskCanSet(o, "midcover")) return;   // (этап B, М1) занятого задачей важнее арбитр не пустит — не он
    var k = DM.hypot(o.x-SITES.A.x, o.y-SITES.A.y) < DM.hypot(o.x-SITES.B.x, o.y-SITES.B.y) ? "A" : "B";
    // опорник уходит с сайта, только если на сайте остаётся ещё кто-то
    if(/^anchor/.test(oRole) && cts.filter(function(q){ return q !== o && DM.hypot(q.x-SITES[k].x, q.y-SITES[k].y) < 600; }).length === 0) return;
    // на его сайте инфа (видели/слышали T за 4с рядом со входом) — нужен там
    if(intelEstimate("CT", GEO[k].tEntry.x, GEO[k].tEntry.y, 600, 4*TICK_HZ).n > 0 && DM.hypot(o.x-SITES[k].x, o.y-SITES[k].y) < 700) return;
    var d = DM.hypot(o.x-GEO.ctMid.x, o.y-GEO.ctMid.y) + (oRole === "rotator" ? -150 : oRole === "roamer" ? -100 : 200);
    if(d < bd){ bd = d; best = o; }
  });
  ct._mcv = {round:roundNum, id: best ? best.id : null, until: tick + 4*TICK_HZ};
  return ct._mcv.id;
}
function midCoverPost(b, cts){
  var midAlive = cts.some(function(o){ return ctRoleRead(o) === "mid"; }); if(midAlive) return false;
  if(tick - roundStartTick < 5*TICK_HZ || (bomb && bomb.state === "planted")) return false;
  var holdActive = b._midCover && b._midCover.round === roundNum && tick < (b._midCover.until || 0) &&
    b.post && /^midcover/.test(b.post.tag) && !b._sawEnemy;
  if(!holdActive && midCoverPick(cts) !== b.id) return false;
  if(holdActive && teamTac.CT._mcv){ teamTac.CT._mcv.id = b.id; teamTac.CT._mcv.until = Math.max(teamTac.CT._mcv.until || 0, b._midCover.until); }
  var M2 = b._midCover;
  if(!M2 || M2.round !== roundNum){
    var sps2 = pickSpots("midcover", GEO.ctMid, 3, {team: "CT", rMin:60, rMax:300, minGap:60, see:[GEO.ctMidLook], hideFrom:[GEO.tMid]});
    M2 = b._midCover = {round:roundNum, pt: sps2[0] || GEO.ctMid, until: 0};
    voiceLog("CT", "midcover"+roundNum, b.id, "минус мид — я ближе всех, беру мид");
  }
  var far = DM.hypot(b.x-M2.pt.x, b.y-M2.pt.y) > 220;
  // (этап B, М1) отказал арбитр — мид берёт другой (выбор снимается), этот бот играет свою роль
  if(!intentProposeTask(b, M2.pt, GEO.ctMidLook, true, far ? "midcover:go" : "midcover").ok){ teamTac.CT._mcv = null; M2.until = 0; return false; }
  if(!M2.until || tick >= M2.until - TICK_HZ) M2.until = tick + 4*TICK_HZ;
  return true;
}
function anchorPosOf(k){
  var wantR = k === "A" ? "anchorA" : "anchorB";
  var a = bots.filter(function(o){ return o.team === "CT" && o.alive && ctRoleRead(o) === wantR; })[0];
  if(!a) return null;
  return a.post ? {x:a.post.x, y:a.post.y} : {x:a.x, y:a.y};
}

// (v555, владелец 11.11, отметка м300 р5: «стягиваются на один сайт, а мид и другие зоны вообще не чекаются; должны сами понимать, когда
// подпушить, когда посмотреть — не правило, а логика: почекать мид, никого — пройти в андер, встретить T, и раунд уже другой») середина
// раунда: о живых T команда давно ничего не знает (≤ INFO_QUIET с ни видели, ни слышали), — один CT (не опорник, который один на своём
// сайте) идёт посмотреть ближайшую зону, где T по таймингу могут быть и откуда инфы нет: доходит до точки, откуда её видно (probeViewPoint),
// видит пусто — «чекнул … — пусто» (markClear: знание команды, по нему и решают дальше — ротация, перекол), видит врага — бой, контакт.
// Одна проверка за раз, INFO_MAX за раунд; пусто — идёт дальше вглубь (infoNext), пока не встретит / не застрянет. Числа — проектные
var INFO_QUIET = 10, INFO_MAX = 3, INFO_PAR = 2, INFO_GO = 0.6, INFO_R = 900, INFO_EVERY = 16;   // проектные числа: с, раз за раунд, с, ед., тики
var INFO_MIN_R = 250, INFO_W = 0.05, INFO_START = 20, INFO_WAIT = [2, 9];   // проектные числа: ближе — не «глянуть», а рядом; ожидание врага в зоне; с от начала раунда
// я в тылу у T, о которых команда только что узнала: по пути от их спавна я ближе, чем каждый из них, с запасом INFO_BEHIND (проектное число) —
// они уже прошли дальше меня к нашим сайтам. Было: по числу зон до спавна (BZ.DT) — «в тылу» выходило, когда он был сбоку (владелец 19.11, м7 р3)
var INFO_BEHIND = 150;
function infoBehind(b){
  var BL = kvLast("CT"), known = bots.filter(function(t){ var q = BL[t.id]; return t.team === "T" && t.alive && q && tick - q.tick < 2*TICK_HZ; });
  if(!known.length) return false;
  var dS = function(x, y, z){ var P = pathPts(T_SPAWN.x, T_SPAWN.y, x, y, null, z); return P.length ? polyLen(P) : Infinity; };
  var me = dS(b.x, b.y, b.z); if(!isFinite(me)) return false;
  return known.every(function(t){ var q = BL[t.id]; return me + INFO_BEHIND < dS(q.x, q.y, q.z); });
}
// (владелец 19.11: «он даже не чекнул — издалека увидел кусок рампы, не увидел никого — это не значит, что там никого нет») точка проверки — в
// самой зоне (её середина на навмеше), а не первое место по пути, откуда видна середина (probeViewPoint — с края, издалека): «проверено — пусто»
// только изнутри зоны
function infoPoint(c){ var w = walk({x: c.x, y: c.y}); return w && navAt(w.x, w.y) ? w : null; }
function infoGo(I, b, nx){
  I.pt = nx.pt; I.j = nx.j;
  var ctAlive = bots.filter(function(o){ return o.alive && o.team === "CT"; });
  var nx2 = infoNext(b, nx.j, ctAlive);
  var outLk = !nx2 && typeof outwardLook === "function" ? outwardLook(nx.pt, T_SPAWN) : null;
  I.look = nx2 ? {x: nx2.c.x, y: nx2.c.y} : (outLk || T_SPAWN);
  I.x = nx.c.x; I.y = nx.c.y; I.at = 0; I.prD = null; I.prT = 0; I.prBest = 0;
}
// следующая зона проверки: соседняя с проверенной, глубже к спавну T (меньше зон до него — BZ.DT), куда T по таймингу могут дойти и которую не чекали
// за INFO_QUIET с; из нескольких — где команда ждёт T больше
function infoNext(b, j, cts){
  if(j == null) return null;
  if(!BZ.DT){ var zs = bzOf(T_SPAWN.x, T_SPAWN.y); BZ.DT = bzDist(zs >= 0 ? [zs] : []); }
  var best = null;
  (BZ.nbr[j] || []).forEach(function(n){
    var c = BZ.cent[n]; if(!c || !(BZ.DT[n] < BZ.DT[j]) || !reachPossible("CT", n)) return;
    var cz = CLEARZ.CT[BZ.ids[n]]; if(cz && tick - cz.tick < INFO_QUIET*TICK_HZ) return;
    if(cts.some(function(o){ return o !== b && hasVision(o.x, o.y, c.x, c.y, o.z, c.z != null ? c.z : visFloorAt(c.x, c.y, o.z)); })) return;
    var w = beliefZoneKnown("CT", n); if(!best || w > best.w) best = {w:w, c:c, j:n};
  });
  if(!best) return null;
  best.pt = infoPoint(best.c);
  return best.pt ? best : null;
}
function ctInfoCheck(b, ct, cts){
  if(ct.saving || ct.playRetake || (bomb && bomb.state === "planted") || tick - roundStartTick < INFO_START*TICK_HZ) return false;
  // (владелец 19.11: «отдельные пути для пробы — мидер по своему, опорник по своему; большая вариативность») у каждого CT — своя проба из своего
  // района (зона — тому, кому ближе по пути), одновременно до INFO_PAR, за раунд до INFO_MAX, один бот — одна проба за раунд. Было: одна на команду
  var R = ct._info && ct._info.round === roundNum ? ct._info : (ct._info = {round: roundNum, n: 0, P: {}});
  var I = R.P[b.id];
  if(I && I.on){
    // (владелец 18.11: «пробы не надо отменять за какое-то время; дошёл, контакта нет — идёт дальше: не увидел — не значит, что их там не может
    // быть») снимается: увидел врага; не идёт к точке (застрял — taskWalkOn, 110); команда узнала о T свежее (смысл проверки ушёл). Дошёл и
    // глянул (0,5 / 1,5 с — проектные): пусто — «чекнул — пусто» (markClear) и дальше вглубь — соседняя зона ближе к их спавну (infoNext)
    var BLi = kvLast("CT"), iSide = typeof ctSideOf === "function" ? ctSideOf(I.x, I.y) : null;
    var fresh = bots.some(function(t){ var q = BLi[t.id]; if(!(t.team === "T" && t.alive && q && q.tick > I.t0)) return false;
      return !!ct.call || !iSide || (typeof ctSideOf === "function" && ctSideOf(q.x, q.y) === iSide) || DM.hypot(q.x - I.x, q.y - I.y) < 1050; });
    if(b.atPost && !I.at) I.at = tick;
    var seenFull = typeof zoneSeenAll === "function" && zoneSeenAll(b.id, BZ.ids[I.j]);
    var looked = b.atPost && I.at && tick - I.at > 0.5*TICK_HZ && (markClear("CT", I.x, I.y, b.id, false) || seenFull || tick - I.at > 1.5*TICK_HZ);
    var stop = b._sawEnemy || fresh || !!(ct.call && !infoBehind(b)) || (!b.atPost && !taskWalkOn(b, I.pt, I));
    // (К1/К2, владелец 18.11: «прошёл, никого не увидел и встал — подождать, может кто-то придёт; никто не пришёл — пошёл дальше») глянул, пусто —
    // встаёт рядом укрыто от того, откуда они придут (следующая зона вглубь), и слушает случайно INFO_WAIT с (проектный разброс); кто-то идёт мимо — засада
    // (assist); тишина — сама по себе инфа (markClear уже сказал «пусто») — дальше вглубь
    if(looked && !stop && !I.waitT){ var nw = infoNext(b, I.j, cts), from = nw ? nw.c : {x:I.x, y:I.y}, TC = coverThreats(b, [from]);
      var hHide = coverPick(pickSpots("infow"+b.id, {x:b.x, y:b.y}, COVER_CANDS, {noCache:true, team: "CT", rMin:0, rMax:120, minGap:20, hideFrom:TC.concat(TC.exp)}), coverZ(b), TC) ||
                  coverPick(pickSpots("infow2"+b.id, {x:b.x, y:b.y}, COVER_CANDS, {noCache:true, team: "CT", rMin:0, rMax:200, minGap:24, hideFrom:TC.concat(TC.exp)}), coverZ(b), TC);
      if(hHide){
        I.waitT = tick + Math.round((INFO_WAIT[0] + (INFO_WAIT[1]-INFO_WAIT[0])*hashRand(tick*17 + b.id.charCodeAt(b.id.length-1)*7))*TICK_HZ);   // (владелец 19.11: «сколько сидеть — рандомно»)
        I.hide = hHide;
        I.hideLook = from; voiceLog("CT", "infow"+b.id+roundNum+I.n, b.id, calloutName(I.x, I.y).replace(/^на /, "")+" пусто — жду тут");
      }
    }
    if(I.waitT && tick < I.waitT && I.hide && !stop){ var rPh = intentProposeTask(b, I.hide, I.hideLook, true, "probeHide"); return rPh.ok && b.post && b.post.tag === "probeHide"; }
    if(looked && !stop){ I.waitT = 0; var nx = infoNext(b, I.j, cts); if(nx){ infoGo(I, b, nx); voiceLog("CT", "info"+b.id+roundNum+I.n+"_"+nx.j, b.id, "пусто, иду дальше — "+calloutName(nx.c.x, nx.c.y).replace(/^на /, "")); } else stop = true; }
    // (К2, владелец 18.11: «даже если уже начался выход, он продолжает идти — это второй фланг») команда узнала о T, а я у них в тылу (моя зона
    // ближе к их спавну, чем зона, где их знают): не бросаю — иду в спину (заход, assist)
    if(fresh && !b._sawEnemy && infoBehind(b)){ var ids = bots.filter(function(t){ var q = BLi[t.id]; return t.team === "T" && t.alive && q && q.tick > I.t0; }).map(function(t){ return t.id; });
      // их дорогой: через их спавн, если до него мне ближе, чем до них (я на их половине)
      var sp = infoPoint(T_SPAWN), BLs = kvLast("CT"), myS = sp ? pathLenTo(b, sp.x, sp.y) : Infinity;
      var via = sp && ids.every(function(id){ var q = BLs[id]; return q && myS < pathLenTo(b, q.x, q.y); }) ? sp : null;
      I.on = false; if(ambushStartBack(b, ids, via ? "я у них в тылу — иду их дорогой через спавн, зайду в спину" : "я у них в тылу — захожу в спину", via, "CT")) return true; }
    if(!stop){ var rPi = intentProposeTask(b, I.pt, I.look, true, "probeInfo"); if(!rPi.ok && rPi.why === "нет пути"){ I.on = false; if(b.post && /^probe(Info|Hide)$/.test(b.post.tag)) intentReleaseTask(b); return false; } return rPi.ok && b.post && b.post.tag === "probeInfo"; }
    I.on = false; if(b.post && /^probe(Info|Hide)$/.test(b.post.tag)) intentReleaseTask(b); return false;
  }
  if(I || R.n >= INFO_MAX || b._sawEnemy || b._contact || (b.nadeTask && !b.nadeTask.here)) return false;
  if(Object.keys(R.P).filter(function(k){ return R.P[k].on; }).length >= INFO_PAR) return false;
  // (v556, правило «код под производительность»: дорогие решения — не каждый тик у каждого) новая проверка — раз в INFO_EVERY тиков на бота
  // (перебор зон с линиями видимости), продолжение начатой — каждый тик (дёшево)
  if((tick + (b.id.charCodeAt(b.id.length-1)||0)) % INFO_EVERY) return false;
  // команда давно ничего не знает о живых T (по своему сектору/стороне, если нет активного колла)
  var BL = kvLast("CT"), bSide = typeof ctSideOf === "function" ? ctSideOf(b.x, b.y) : null;
  var fresh = bots.some(function(t){ var q = BL[t.id]; if(!(t.team === "T" && t.alive && q && tick - q.tick < INFO_QUIET*TICK_HZ)) return false;
    return !!ct.call || !bSide || (typeof ctSideOf === "function" && ctSideOf(q.x, q.y) === bSide) || DM.hypot(q.x - b.x, q.y - b.y) < 1050; });
  if(fresh) return false;
  // кто идёт: не опорник, оставшийся на своём сайте один
  if(/^anchor/.test(ctRoleRead(b) || "") && !cts.some(function(o){ return o !== b && nearP(o.x, o.y, o.z, b.x, b.y, b.z, 600); })) return false;
  if(!taskCanSet(b, "probeInfo")) return false;
  // куда: ближайшая по пути зона, где T могут быть по таймингу, никто из своих её сейчас не видит и её не чекали за INFO_QUIET с
  var best = null;
  for(var j = 0; j < BZ.ids.length; j++){
    var c = BZ.cent[j]; if(!c || !reachPossible("CT", j)) continue;
    var d = DM.hypot(c.x-b.x, c.y-b.y); if(d < INFO_MIN_R || d > INFO_R) continue;
    d = Math.max(d, pathLenTo(b, c.x, c.y)); if(d > INFO_R) continue;   // (18.11) «ближе» — по пути (проба в Underpath Stairs была 735 по пути при 400 по прямой)
    var zid = BZ.ids[j], cz = CLEARZ.CT[zid]; if(cz && tick - cz.tick < INFO_QUIET*TICK_HZ) continue;
    if(cts.some(function(o){ return hasVision(o.x, o.y, c.x, c.y, o.z, c.z != null ? c.z : visFloorAt(c.x, c.y, o.z)); })) continue;
    var w = beliefZoneKnown("CT", j); if(!(w > INFO_W)) continue;
    // (владелец 19.11: «где угрозы меньше — туда проба вглубь, понять, что точно никого, и перестроиться») зона на стороне, где команда ждёт
    // меньше T, — важнее: проверка ради перестройки (ctRoleShift, ct-setup)
    var sdT = ctSideThreat(), sd = ctSideOf(c.x, c.y), kS = sd && sdT[sd] != null ? 1/(1 + sdT[sd]) : 1;
    var sc = w*kS/(1 + d/400); if(!best || sc > best.sc) best = {sc:sc, c:c, j:j};   // ближе — лучше (400 ед. — вдвое хуже; проектное число)
  }
  if(!best) return false;
  // (отметка владельца 18.11, м1 р2: «куда пошёл игрок 5 — мид теперь не смотрит») зону проверяет тот CT, кому она ближе по пути: мидер не идёт
  // через полкарты в Stove, когда рядом стоит опорник B (тот проверит сам или видит со своего места). Было: шёл первый, кто посчитал
  var myL = pathLenTo(b, best.c.x, best.c.y);
  if(cts.some(function(o){ return o !== b && o.alive && pathLenTo(o, best.c.x, best.c.y) < myL; })) return false;
  // идти ли — решение игрока, а не правило: жребий на раунд до setPost, чтобы при отказе не оставлять на боте ложный post="probeInfo"
  if(hashRand(roundNum*7919 + matchNum*131 + b.id.charCodeAt(b.id.length-1)*37) > INFO_GO){ R.P[b.id] = {on: false}; return false; }
  var pt = infoPoint(best.c); if(!pt) return false;
  if(!intentProposeTask(b, pt, best.c, true, "probeInfo").ok || !(b.post && b.post.tag === "probeInfo")) return false;
  I = R.P[b.id] = {on: true, n: ++R.n, t0: tick}; infoGo(I, b, {c:best.c, j:best.j, pt:pt});
  voiceLog("CT", "info"+b.id+roundNum+I.n, b.id, "гляну "+calloutName(best.c.x, best.c.y).replace(/^на /, ""));
  return true;
}

// Единый координатор командных инициатив (ранний/мид/поздний раунд, локальная тишина, временный уход опорника с возвратом и парные пики).
function teamInitiativeTick(team, K){
  var tt = typeof teamTac !== "undefined" ? teamTac[team] : null; if(!tt) return;
  if(!tt._init || tt._init.round !== roundNum){
    tt._init = {round: roundNum, soloDone: {}, soloActive: {}, pushCd: 0, flashCd: 0};
  }
  var S = tt._init;
  if(bomb && bomb.state === "planted") return;
  if(team === "CT"){
    if(tt.saving || tt.playRetake) return;
    var cts = (K && K.cts) || bots.filter(function(o){ return o.team === "CT" && o.alive; });
    var tAlive = aliveCount("T");
    if(!cts.length || tAlive <= 0) return;
    // 1) Продолжение / возврат временного "чек-и-назад" для одинокого опорника
    Object.keys(S.soloActive).forEach(function(bid){
      var act = S.soloActive[bid]; if(!act || !act.on) return;
      var b = cts.filter(function(o){ return o.id === bid; })[0];
      if(!b || b._sawEnemy || tt.call || tick >= act.retTick){
        if(b && b.post && b.post.tag === "probeInfo") intentReleaseTask(b);
        if(b && !tt.call && !b._sawEnemy && tick >= act.retTick){
          voiceLog("CT", "soloret"+b.id+roundNum, b.id, act.site + " чисто, возвращаюсь на позицию");
        }
        act.on = false;
        return;
      }
      if(!act.at && b.atPost) act.at = tick;
      if(act.at && tick - act.at >= Math.round(1.6*TICK_HZ)){
        markClear("CT", act.pt.x, act.pt.y, b.id, false);
        act.retTick = Math.min(act.retTick, tick + 1);
      }
      var rSc = intentProposeTask(b, act.pt, act.look, true, "probeInfo");
      if(!rSc.ok && rSc.why === "нет пути"){ act.on = false; if(b.post && b.post.tag === "probeInfo") intentReleaseTask(b); }
    });
    // 2) Старт "чек-и-назад" (6-8 с) для одинокого опорника на полностью тихом сайте
    if(!tt.call && tick - roundStartTick >= 14*TICK_HZ && (tick % 16 === 0)){
      cts.forEach(function(b){
        var r = typeof ctRoleRead === "function" ? ctRoleRead(b) : b.tRole;
        if(r !== "anchorA" && r !== "anchorB") return;
        var k = r === "anchorA" ? "A" : "B";
        if(S.soloDone[k] || S.soloActive[b.id] || b._sawEnemy || b._contact || !taskCanSet(b, "probeInfo")) return;
        if(intelEstimate("CT", SITES[k].x, SITES[k].y, 700, 12*TICK_HZ).n > 0) return;
        if(cts.some(function(o){ return o !== b && DM.hypot(o.x - SITES[k].x, o.y - SITES[k].y) < 550; })) return;
        var ent = (entryPts(k) && entryPts(k)[0]) || (GEO[k] && GEO[k].tEntry);
        var pt = ent ? infoPoint(ent) : null;
        if(!pt || pathLenTo(b, pt.x, pt.y) > 480) return;
        if(cts.some(function(o){ return o !== b && hasVision(o.x, o.y, pt.x, pt.y); })) return;
        S.soloDone[k] = true;
        var durT = Math.round((6 + hashRand(roundNum*43 + matchNum*17 + (k === "A" ? 11 : 23))*2) * TICK_HZ);
        if(intentProposeTask(b, pt, GEO[k].tStage || pt, true, "probeInfo").ok){
          S.soloActive[b.id] = {on: true, site: k, pt: pt, look: GEO[k].tStage || pt, retTick: tick + durT, at: 0};
          voiceLog("CT", "solochk"+k+roundNum, b.id, "на " + k + " давно тихо — проверю проход и сразу назад");
        }
      });
    }
    // 3) Парный пик / реакция на дым мида при наличии большинства или в середине раунда
    if(tick >= S.pushCd && tick >= S.flashCd && (tick % 32 === 0)){
      var midSmoked = smokes.some(function(s){ return GEO && GEO.ctMid && DM.hypot(s.x - GEO.ctMid.x, s.y - GEO.ctMid.y) < 320 && s.until > tick + 3*TICK_HZ; });
      if(midSmoked && !tt.call){
        var midHolders = cts.filter(function(o){ var r = ctRoleRead(o); return (r === "mid" || r === "rotator") && !o._sawEnemy && taskCanSet(o, "probeInfo"); });
        if(midHolders.length >= 1 && typeof nadeAskFlash === "function"){
          var leadM = midHolders[0], flashPtM = GEO.tMid || GEO.ctMidLook;
          if(flashPtM && nadeAskFlash(leadM, flashPtM, "мид в дыму — флешу под пик")){
            S.flashCd = tick + 8*TICK_HZ;
            S.pushCd = tick + 8*TICK_HZ;
          }
        }
      } else if(cts.length > tAlive && cts.length >= 3 && !tt.call && tick - roundStartTick >= 18*TICK_HZ){
        var freePair = cts.filter(function(o){ var r = ctRoleRead(o); return (r === "mid" || r === "rotator" || r === "roamer") && !o._sawEnemy && !o.nadeTask && taskCanSet(o, "probeInfo"); });
        if(freePair.length >= 2 && GEO && GEO.tMid && typeof nadeAskFlash === "function"){
          var f0 = freePair[0], f1 = freePair[1];
          if(DM.hypot(f0.x - f1.x, f0.y - f1.y) < 520){
            if(nadeAskFlash(f0, GEO.tMid, "инициатива — пик под флешку")){
              S.flashCd = tick + 10*TICK_HZ;
              S.pushCd = tick + 10*TICK_HZ;
            }
          }
        }
      }
    }
  } else if(team === "T"){
    if(tt.phase !== "setup" || tt._fastGo || tick < S.flashCd || (tick % 32 !== 0)) return;
    var ts = (K && K.ts) || bots.filter(function(o){ return o.team === "T" && o.alive; });
    if(ts.length <= aliveCount("CT") || tick - roundStartTick < 15*TICK_HZ) return;
    var pairT = ts.filter(function(o){ return !o._sawEnemy && !o.nadeTask && tt._carId !== o.id && (o.tRole === "entry" || o.tRole === "support") && taskCanSet(o, "probeInfo"); });
    if(pairT.length >= 2 && K && K.g && K.g.tEntry && typeof nadeAskFlash === "function"){
      var eT = pairT[0], sT = pairT[1];
      if(DM.hypot(eT.x - sT.x, eT.y - sT.y) < 460 && intelEstimate("T", K.g.tEntry.x, K.g.tEntry.y, 480, 6*TICK_HZ).n > 0){
        if(nadeAskFlash(eT, K.g.tEntry, "парный поджим под флешку")){
          S.flashCd = tick + 10*TICK_HZ;
        }
      }
    }
  }
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function holdSetHoldLog(bot, value){ return bot._holdLog = value; }
