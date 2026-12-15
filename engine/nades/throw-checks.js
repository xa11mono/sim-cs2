// [хозяева: nadeEvalCandidate, nadeSetNadeNo, nadeSetNadeT, nadeSetNades, nadeSetThrowUntil]
function smokeCovered(x, y, team, z, activeOnly){
  // план §7: "два бота не кидают смок в одну точку, пока один ещё не рассеялся"
  // (v438, док владельца 27.10: два смока Stove + B Apps в 128 ед.; у про такая пара — 3 раунда из 742) «то же место» — облака
  // перекрылись бы (центры ближе двух радиусов смока), а не ближе 60
  var R = 2*NADE.smoke.radius;
  if(smokes.some(function(s){
    if(DM.hypot(s.x-x, s.y-y) >= R || s.until - tick <= 64) return false;
    if(z != null && s.z != null && Math.abs(s.z - z) > 128) return false;
    return true;
  })) return true;
  if(activeOnly) return false;
  return nadesInAir.some(function(n){
    if(n.type !== "smoke" || (team && n.team !== team)) return false;
    var nx = n.tx != null ? n.tx : n.x, ny = n.ty != null ? n.ty : n.y;
    if(DM.hypot(nx - x, ny - y) >= R) return false;
    if(z != null && typeof navOnlyZ === "function"){
      var nz = n.tz != null ? n.tz : navOnlyZ(nx, ny, z);
      if(nz != null && Math.abs(nz - z) > 128) return false;
    }
    return true;
  });
}
// (v489) бросок, отказавший «не долетит / стена / этаж», — запоминается: до конца раунда та же граната в ту же цель (≤ NADE_NO_TO) с того же места
// (≤ NADE_NO_FROM) не назначается. Облако v487, Ancient м11 + м17: после такого отказа 25–30 % целей пробовались снова через 0,2–0,8 с (медиана),
// 120 / 142 лишних попытки за матч — мозг гранат не помнил, что отсюда не долетело. Числа — проектные
var NADE_NO_TO = 80, NADE_NO_FROM = 120;
function nadeNoteFail(b, type, tx, ty){
  if(!nadeFailIs("geo")) return;
  var L = b._nadeNo && b._nadeNo.round === roundNum ? b._nadeNo.list : (nadeSetNadeNo(b, {round: roundNum, list: []})).list;
  L.push({type: type, tx: tx, ty: ty, x: b.x, y: b.y});
}
function nadeFailedHere(b, type, tx, ty, fromPt){
  var N = b._nadeNo; if(!N || N.round !== roundNum) return false;
  var refX = (fromPt && fromPt.x != null) ? fromPt.x : b.x;
  var refY = (fromPt && fromPt.y != null) ? fromPt.y : b.y;
  var rad = (fromPt && fromPt.x != null) ? 16 : NADE_NO_FROM;
  return N.list.some(function(q){ return q.type === type && DM.hypot(q.tx-tx, q.ty-ty) <= NADE_NO_TO && DM.hypot(q.x-refX, q.y-refY) <= rad; });
}
// (v554, владелец 11.11: «гранаты без лайнапа кидают рандомно — без оценки, поможет ли, успеет ли; во время файтов и перед смертью; туда, где врагов
// точно нет, когда все убиты») одно место: своя граната (не лайнап и не граната плана команды — у тех opts.bkey) — только если есть смысл и время.
// Облако, 24 раунда Mirage (v553): 416 своих гранат; в миг броска HP < 30 — 54, ранен за ≤ 1 с — 41, видит врага — 19. Возвращает причину отказа
// или null. NADE_HIT_GAP, NADE_LOW_HP, NADE_FOE_R — проектные числа; порог «враг возможен» 0,2 — как «шумлю там, где враг вероятен» (tick)
var NADE_HIT_GAP = 64, NADE_LOW_HP = 30, NADE_FOE_R = 400, NADE_FOE_P = 0.2;   // (v554) проектные числа: тики «под огнём», HP, ед., ожидание врага в зоне
function nadeSelfWhyNot(b, type, pt){
  var foe = b.team === "CT" ? "T" : "CT";
  if(!bots.some(function(o){ return o.alive && o.team === foe; })) return "врагов нет";
  if(b._sawEnemy) return "видит врага — стреляется";
  if((b._hitIn || []).some(function(h){ return tick - h[0] < NADE_HIT_GAP; })) return "под огнём";
  if(b.hp < NADE_LOW_HP && tick - (b._lastSawT || -1e9) < 3*TICK_HZ) return "мало HP в бою";
  if(type === "smoke") return null;   // дым режет линию — нужен только живой враг (смок поверх смока отсекает smokeCovered)
  // флешка / молотов / HE — туда, где по знанию команды враг сейчас может быть: свежая инфа рядом с точкой или вес карты команды в её зоне
  var BL = kvLast(b.team);
  for(var e in BL){ var q = BL[e], o = teamBot(e); if(o && o.alive && tick - q.tick <= 6*TICK_HZ && DM.hypot(q.x-pt.x, q.y-pt.y) < NADE_FOE_R) return null; }
  if(BZ.ids.length){ var j = bzOf(pt.x, pt.y); if(j >= 0 && [j].concat(BZ.nbr[j] || []).some(function(k){ return reachPossible(b.team, k) && beliefZoneKnownB(b, k) >= NADE_FOE_P; })) return null; }
  return "там врага быть не может";
}
function inferNadeGoal(type, why, opts){
  if(opts && opts.goal) return opts.goal;
  var w = String(why || "").toLowerCase(), bk = String((opts && opts.bkey) || "");
  if(bk.indexOf("T.fake.") === 0 || w.indexOf("фейк") >= 0) return "fake";
  if(bk.indexOf("CT.retake.") === 0 || w.indexOf("ретейк") >= 0) return "retake";
  if(/под пик|под заход|под пробу|под подпуш|пик/.test(w)) return "flash_peek";
  if(/под выход|компенсац/.test(w)) return "flash_exit";
  if(/под плант/.test(w)) return "plant_cover";
  if(/дефуз|антидефуз/.test(w) || bk.indexOf("T.pp.molly.") === 0) return isFireNade(type) || type === "he" ? "anti_defuse" : "defuse_cover";
  if(/на бомбу/.test(w) && type === "smoke") return "defuse_cover";
  if(/на отходе/.test(w)) return "retreat";
  if(/he в смок/.test(w)) return "he_smoke";
  if(/добить/.test(w)) return "he_finish";
  if(/выкурить|по инфе/.test(w)) return "flush_info";
  if(/задержать/.test(w)) return "delay";
  if(/выжечь|угол/.test(w)) return "clear_angle";
  if(type === "smoke") return (opts && opts.exec) ? "exec_isolate" : "block_los";
  return "tactical";
}
function utilGoalDup(team, type, target, opts){
  if(!team || !target || target.x == null || target.y == null) return false;
  var canon = isFireNade(type) ? "molly" : type;
  var tz = target.z != null ? target.z : null;
  if(canon === "smoke" && smokeCovered(target.x, target.y, team, tz)) return true;
  var rDup = canon === "smoke" ? 180 : ((opts && opts.lineup) ? 180 : 120);
  var sameT = function(tp){ return canon === "molly" ? isFireNade(tp) : tp === canon; };
  var samePt = function(x, y, z){
    if(DM.hypot(x - target.x, y - target.y) >= rDup) return false;
    if(tz != null && z != null && Math.abs(z - tz) > 128) return false;
    return true;
  };
  if(nadesInAir.some(function(n){
    if(n.team !== team) return false;
    if(!sameT(n.type)) return false;
    return samePt(n.tx != null ? n.tx : n.x, n.ty != null ? n.ty : n.y, n.tz != null ? n.tz : null);
  })) return true;
  var excl = opts && opts.excludeBot;
  return bots.some(function(o){
    if(o.team !== team) return false;
    if(!o.alive || o === excl) return false;
    var tasks = [];
    if(o.nadeTask) tasks.push(o.nadeTask);
    if(o.nadeQueue && o.nadeQueue.length) tasks = tasks.concat(o.nadeQueue);
    return tasks.some(function(tk){
      if(!tk || !sameT(tk.type)) return false;
      return samePt(tk.x, tk.y, tk.z != null ? tk.z : null);
    });
  });
}
/** Проверяет безопасность и физическую достижимость не-лайнапной гранаты в условиях угрозы контакта. */
function nadeContactSafe(b, type, target, opts){
  opts = opts || {};
  if(!b || !target || target.x == null || target.y == null) return {ok: false, why: "нет цели"};
  var dist = DM.hypot(target.x - b.x, target.y - b.y);
  var maxRange = opts.range || (opts.lineup ? 4000 : NADE_THROW_RANGE);
  if(dist > maxRange) return {ok: false, why: "цель вне дальности"};
  var bz0 = b.z != null ? b.z : visFloorAt(b.baseX, b.baseY);
  var tz0 = target.z != null ? target.z : (typeof navOnlyZ === "function" ? navOnlyZ(target.x, target.y, bz0) : bz0);
  if(opts.here && !hasLOS(b.x, b.y, target.x, target.y, bz0, tz0) && (crossesWall(b.x, b.y, target.x, target.y) || (typeof navSameFloorZ === "function" && !navSameFloorZ(bz0, tz0, 96)))){
    if(typeof nadeLands === "function" && !nadeLands(type, b.x, b.y, bz0, target.x, target.y)){
      return {ok: false, why: "цель физически недостижима"};
    }
  }
  if(opts.lineup || opts.skipSelfWhy) return {ok: true, why: null};
  var isRetreatEscape = (b.state === "retreat" || (b.post && taskProp(b.post.tag, "escape"))) && (type === "smoke" || type === "flash");
  var freshHit = (b._hitIn || []).some(function(h){ return tick - h[0] < NADE_HIT_GAP; });
  if((b._sawEnemy || freshHit) && !isRetreatEscape){
    return {ok: false, why: "прямой контакт — приоритет боя"};
  }
  var BL = typeof kvLast === "function" ? kvLast(b.team) : null;
  var bz = b.z != null ? b.z : visFloorAt(b.baseX, b.baseY);
  var exposed = false;
  if(BL && !isRetreatEscape){
    for(var eid in BL){
      var lo = BL[eid]; if(!lo || tick - lo.tick > 2 * TICK_HZ) continue;
      var eBot = typeof teamBot === "function" ? teamBot(eid) : null;
      if(!eBot || !eBot.alive) continue;
      if(DM.hypot(lo.x - b.baseX, lo.y - b.baseY) < 520){
        var loZ = lo.z != null ? lo.z : visFloorAt(lo.x, lo.y, bz);
        if(hasLOS(b.baseX, b.baseY, lo.x, lo.y, bz, loZ)){ exposed = true; break; }
      }
    }
  }
  if(exposed) return {ok: false, why: "открытая позиция под свежим врагом"};
  if(BL && opts.eid && BL[opts.eid]){
    var lq = BL[opts.eid], age = tick - lq.tick;
    if((type === "he" || isFireNade(type)) && age > Math.round(2.5 * TICK_HZ) && dist > 320){
      return {ok: false, why: "цель сместилась/устарела"};
    }
    var eMove = DM.hypot((lq.vx || 0), (lq.vy || 0));
    if((type === "he" || isFireNade(type)) && age > 32 && dist > 480 && eMove > 80 && !opts.here){
      return {ok: false, why: "враг в движении — граната не успеет"};
    }
  }
  var tz = target.z != null ? target.z : (typeof navOnlyZ === "function" ? navOnlyZ(target.x, target.y, bz) : bz);
  if(opts.here && !hasLOS(b.x, b.y, target.x, target.y, bz, tz) && crossesWall(b.x, b.y, target.x, target.y)){
    if(typeof nadeLands === "function" && !nadeLands(type, b.x, b.y, bz, target.x, target.y)){
      return {ok: false, why: "цель физически недостижима"};
    }
  }
  return {ok: true, why: null};
}
function nadeEvalCandidate(b, type, target, why, opts){
  if(!b || !b.alive || !b.nades) return {ok: false, why: "нет гранаты"};
  var realT = isFireNade(type) ? ((b.nades[type] > 0) ? type : (fireNadeOwned(b) || type)) : type;
  if((b.nades[realT] || 0) <= 0) return {ok: false, why: "нет гранаты"};
  opts = opts || {};
  if(b.planting || (b.post && typeof taskProp === "function" && taskProp(b.post.tag, "noNadeTask"))){
    return {ok: false, why: "занят задачей " + (b.planting ? "planting" : b.post.tag)};
  }
  if(!opts.comboId && !opts.exec && opts.npm !== "exec" && opts.npm !== "fake" && !opts.bkey){
    if(b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId)) return {ok: false, why: "занят гранатой выхода"};
    if(b.post && /^lineup/.test(b.post.tag)) return {ok: false, why: "на точке лайнапа"};
  }
  var cSafe = nadeContactSafe(b, realT, target, opts);
  if(!cSafe.ok) return {ok: false, why: cSafe.why};
  if(!opts.comboId && !opts.exec && opts.npm !== "exec" && opts.npm !== "fake" && !opts.bkey && !opts.skipSelfWhy && b.team === "T" && (!bomb || bomb.state !== "planted") && typeof npCanUse === "function"){
    var npMom = typeof npMomentNow === "function" ? npMomentNow(b) : "now";
    if(!npCanUse(b, realT, npMom, null)) return {ok: false, why: "бережёт на комбо"};
  }
  if(!opts.skipSelfWhy && (!opts.bkey || realT !== "smoke")){
    var wn = nadeSelfWhyNot(b, realT, target);
    if(wn) return {ok: false, why: wn};
  }
  if(realT === "flash" && !opts.forC && typeof flashTeammateRisk === "function"){
    var fr = flashTeammateRisk(b, target, 96);
    if(fr.severe && !(opts.peekFor && fr.victims.every(function(v){ return !v.inFight && v.id === opts.peekFor; }))){
      return {ok: false, why: "риск ослепить своего в бою"};
    }
  }
  if(isFireNade(realT) && typeof mollyAreaEval === "function"){
    var ma = mollyAreaEval(target, realT);
    if(ma && ma.smokedOut) return {ok: false, why: "огонь в активный смок"};
  }
  if(realT === "he" && typeof heAreaEval === "function"){
    var ha = heAreaEval(target, b.team);
    if(ha && ha.allyRisk) return {ok: false, why: "риск HE по союзнику"};
  }
  if(nadeFailedHere(b, realT, target.x, target.y, opts.here ? null : opts.from)) return {ok: false, why: "failedHere"};
  if(opts.bkey && !builtinAllowed(opts.bkey)) return {ok: false, why: "встроенная граната выключена"};
  if(opts.from && !opts.skipRouteCheck){
    if(!opts.allowBehind && typeof luBehind === "function" && luBehind(b, opts.from)) return {ok: false, why: "точка лайнапа позади маршрута"};
    if(typeof luPathUnsafe === "function" && luPathUnsafe(b, opts.from)) return {ok: false, why: "опасный маршрут к лайнапу"};
  }
  var npm = opts.npm || (((opts.bkey && /^T\.exec\./.test(opts.bkey)) || opts.exec) ? "exec" : (opts.bkey && /^T\.fake\./.test(opts.bkey)) ? "fake" : npMomentNow(b));
  var luZ = opts.luZ !== undefined ? opts.luZ : ((npm === "exec" || npm === "fake") && opts.site ? opts.site : null);
  var isExecTask = !!(opts.exec || opts.comboId || opts.bkey || ((npm === "exec" || npm === "fake") && (opts.source === "combo" || opts.source === "nades_ai" || opts.source === "exec_improv")));
  var luTag = opts.tag || (isExecTask ? "lineup:exec" : "lineup");
  if(opts.lineup && opts.from && !opts.skipTaskCheck && !opts.allowQueue && !opts.preempt && typeof taskCanSet === "function" && !taskCanSet(b, luTag)){
    return {ok: false, why: "задача важнее (" + ((b.post && b.post.tag) || "?") + ")"};
  }
  var luOwnGrp = (opts.skipPlanOwner && opts.luL && opts.luL.grp) ? opts.luL.grp : (opts.source === "insta" ? "insta" : ((opts.source === "combo" || opts.source === "reassign" || (opts.source === "nades_ai" && npm === "exec") || opts.source === "exec_improv" || (opts.bkey && /^T\.exec\./.test(opts.bkey))) ? "*" : null));
  if(!npCanUse(b, realT, npm, luZ, luOwnGrp)) return {ok: false, why: npWhyNot(b, realT) || "npCanUse"};
  var queueMode = false, preemptMode = false, replaceMode = !!(opts.replaceCurrent && b.nadeTask);
  if(b.nadeTask && !replaceMode){
    if(opts.preempt && !b.nadeTask.exec && b.nadeTask.source !== "insta"){
      preemptMode = true;
    } else if(opts.allowQueue && opts.lineup && b.nadeTask.lineup && (b.nadeQueue || []).length < (opts.maxQueue || 4)){
      var canonQ = isFireNade(realT) ? "molly" : realT;
      var sameQ = function(tp){ return canonQ === "molly" ? isFireNade(tp) : tp === realT; };
      var busyN = (sameQ(b.nadeTask.type) ? 1 : 0) + (b.nadeQueue || []).filter(function(q){ return sameQ(q.type); }).length;
      var ownedN = isFireNade(realT) ? fireNadeCount(b.nades) : (b.nades[realT] || 0);
      if(busyN + 1 > ownedN) return {ok: false, why: "не хватает гранат для очереди"};
      queueMode = true;
    } else {
      return {ok: false, why: "занят гранатой: " + b.nadeTask.type};
    }
  }
  if(!opts.skipDupCheck && utilGoalDup(b.team, realT, target, {lineup: !!opts.lineup, excludeBot: b})){
    return {ok: false, why: realT === "smoke" ? "точку уже закрывает дым" : "своя туда уже летит / заказана"};
  }
  return {
    ok: true,
    why: queueMode ? "в очередь" : "заказ",
    type: realT,
    npm: npm,
    luZ: luZ,
    luTag: luTag,
    queueMode: queueMode,
    preemptMode: preemptMode,
    replaceMode: replaceMode
  };
}
function assignNadeDo(b, type, target, why, opts){
  if(!b || !b.alive || !b.nades) return {ok: false, why: "нет гранаты"};
  var realT = isFireNade(type) ? ((b.nades[type] > 0) ? type : (fireNadeOwned(b) || type)) : type;
  if((b.nades[realT] || 0) <= 0) return {ok: false, why: "нет гранаты"};
  type = realT;
  opts = opts || {};
  if(b.planting || (b.post && typeof taskProp === "function" && taskProp(b.post.tag, "noNadeTask"))){
    nadeFail("busy", "занят задачей " + (b.planting ? "planting" : b.post.tag));
    return {ok: false, why: "занят задачей " + (b.planting ? "planting" : b.post.tag)};
  }
  if(!opts.comboId && !opts.exec && opts.npm !== "exec" && opts.npm !== "fake" && !opts.bkey){
    if(b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId)){ nadeFail("busy", "занят гранатой выхода"); return {ok: false, why: "занят гранатой выхода"}; }
    if(b.post && /^lineup/.test(b.post.tag)){ nadeFail("busy", "на точке лайнапа"); return {ok: false, why: "на точке лайнапа"}; }
  }
  var cSafe = nadeContactSafe(b, type, target, opts);
  if(!cSafe.ok){ nadeFail("self", cSafe.why); return {ok: false, why: cSafe.why}; }
  if(!opts.comboId && !opts.exec && opts.npm !== "exec" && opts.npm !== "fake" && !opts.bkey && !opts.skipSelfWhy && b.team === "T" && (!bomb || bomb.state !== "planted") && typeof npCanUse === "function"){
    var npMom = typeof npMomentNow === "function" ? npMomentNow(b) : "now";
    if(!npCanUse(b, type, npMom, null)){ nadeFail("self", "бережёт на комбо"); return {ok: false, why: "бережёт на комбо"}; }
  }
  // (v560, В98, разбор владельца 11.11: «зачем он кинул молотов» — молотов выхода «в любимый угол» кинул последний живой T, шедший за бомбой)
  // граната плана команды (bkey) — тоже с проверкой пользы и времени, кроме смока (он закрывает обзор и без известного врага) и проверенных лайнапов (skipSelfWhy)
  if(!opts.skipSelfWhy && (!opts.bkey || type !== "smoke")){
    var wn = nadeSelfWhyNot(b, type, target);
    if(wn){ nadeFail("self", wn); return {ok: false, why: wn}; }
  }
  // (D4, E3) Проверка риска ослепления сражающегося/непредупреждённого союзника перед назначением флешки
  if(type === "flash" && !opts.forC && typeof flashTeammateRisk === "function"){
    var fr = flashTeammateRisk(b, target, 96);
    if(fr.severe && !(opts.peekFor && fr.victims.every(function(v){ return !v.inFight && v.id === opts.peekFor; }))){
      nadeFail("ownZone", "риск ослепить своего в бою");
      return {ok: false, why: "риск ослепить своего в бою"};
    }
  }
  // (D5 §6.7) Не бросать молотов/зажигательную в уже активный смок и HE в позицию с прямым риском для союзника
  if(isFireNade(type) && typeof mollyAreaEval === "function"){
    var ma = mollyAreaEval(target, type);
    if(ma && ma.smokedOut){
      nadeFail("ownZone", "огонь в активный смок");
      return {ok: false, why: "огонь в активный смок"};
    }
  }
  if(type === "he" && typeof heAreaEval === "function"){
    var ha = heAreaEval(target, b.team);
    if(ha && ha.allyRisk){
      nadeFail("ownZone", "риск HE по союзнику");
      return {ok: false, why: "риск HE по союзнику"};
    }
  }
  if(nadeFailedHere(b, type, target.x, target.y, opts.here ? null : opts.from)){ nadeFail("failedHere"); return {ok: false, why: NADE_FAIL}; }
  if(opts.bkey && !builtinAllowed(opts.bkey)) return {ok: false, why: "встроенная граната выключена"}; // встроенная выключена или заменена своим лайнапом
  if(opts.from && !opts.skipRouteCheck){
    if(!opts.allowBehind && typeof luBehind === "function" && luBehind(b, opts.from)) return {ok: false, why: "точка лайнапа позади маршрута"};
    if(typeof luPathUnsafe === "function" && luPathUnsafe(b, opts.from)) return {ok: false, why: "опасный маршрут к лайнапу"};
  }
  // (v428) план гранат команды (plan): граната, отложенная на более поздний момент (выход, после планта, ретейк), сейчас не тратится;
  // гранаты выхода T — момент «выход» и тогда, когда их кидают заранее, до пика (preExec)
  var npm = opts.npm || (((opts.bkey && /^T\.exec\./.test(opts.bkey)) || opts.exec) ? "exec" : (opts.bkey && /^T\.fake\./.test(opts.bkey)) ? "fake" : npMomentNow(b));
  var luZ = opts.luZ !== undefined ? opts.luZ : ((npm === "exec" || npm === "fake") && opts.site ? opts.site : null);
  var isExecTask = !!(opts.exec || opts.comboId || opts.bkey || ((npm === "exec" || npm === "fake") && (opts.source === "combo" || opts.source === "nades_ai" || opts.source === "exec_improv")));
  var luTag = opts.tag || (isExecTask ? "lineup:exec" : "lineup");
  if(opts.lineup && opts.from && !opts.skipTaskCheck && !opts.allowQueue && !opts.preempt && typeof taskCanSet === "function" && !taskCanSet(b, luTag)){
    return {ok: false, why: "задача важнее (" + ((b.post && b.post.tag) || "?") + ")"};
  }
  var luOwnGrp = (opts.skipPlanOwner && opts.luL && opts.luL.grp) ? opts.luL.grp : (opts.source === "insta" ? "insta" : ((opts.source === "combo" || opts.source === "reassign" || (opts.source === "nades_ai" && npm === "exec") || opts.source === "exec_improv" || (opts.bkey && /^T\.exec\./.test(opts.bkey))) ? "*" : null));
  if(!npCanUse(b, type, npm, luZ, luOwnGrp)){ nadeFail("plan", npWhyNot(b, type)); return {ok: false, why: NADE_FAIL}; }
  var queueMode = false, preemptMode = false, replaceMode = !!(opts.replaceCurrent && b.nadeTask);
  if(b.nadeTask && !replaceMode){
    if(opts.preempt && !b.nadeTask.exec && b.nadeTask.source !== "insta"){
      preemptMode = true;
    } else if(opts.allowQueue && opts.lineup && b.nadeTask.lineup && (b.nadeQueue || []).length < (opts.maxQueue || 4)){
      var canonQ = isFireNade(type) ? "molly" : type;
      var sameQ = function(tp){ return canonQ === "molly" ? isFireNade(tp) : tp === type; };
      var busyN = (sameQ(b.nadeTask.type) ? 1 : 0) + (b.nadeQueue || []).filter(function(q){ return sameQ(q.type); }).length;
      var ownedN = isFireNade(type) ? fireNadeCount(b.nades) : (b.nades[type] || 0);
      if(busyN + 1 > ownedN) return {ok: false, why: "не хватает гранат для очереди"};
      queueMode = true;
    } else {
      return {ok: false, why: "занят гранатой: " + b.nadeTask.type};
    }
  }
  if(!opts.skipDupCheck && utilGoalDup(b.team, type, target, {lineup: !!opts.lineup, excludeBot: b})){
    return {ok: false, why: type === "smoke" ? "точку уже закрывает дым" : "своя туда уже летит / заказана"};
  }
  // (v419) here — бросок только с места (задержать гранатой, 350): срок 2 с, на точку броска не идёт
  var here = !!opts.here;
  var defUntil = tick + (here ? 2 : 10) * 64;
  var isTExec = b.team === "T" && (opts.exec || opts.comboId || npm === "exec" || npm === "fake");
  var epVal = opts.planEpoch != null ? opts.planEpoch : (isTExec && teamTac.T ? (teamTac.T.planEpoch || 1) : null);
  var boughtAtVal = opts.boughtAt != null ? opts.boughtAt : null;
  if(boughtAtVal == null && Array.isArray(b._nplan)){
    var cKey = isFireNade(type) ? "molly" : type;
    var npEntry = b._nplan.filter(function(x){ return x && (isFireNade(x.t) ? cKey === "molly" : x.t === type) && x.boughtAt != null; })[0];
    if(npEntry) boughtAtVal = npEntry.boughtAt;
  }
  if(boughtAtVal == null && b.nades && ((b.nades[type] || 0) > 0 || (isFireNade(type) && ((b.nades.molly || 0) > 0 || (b.nades.inc || 0) > 0)))) boughtAtVal = roundStartTick;
  var taskObj = {
    type: type,
    x: target.x,
    y: target.y,
    z: target.z != null ? target.z : (typeof navOnlyZ === "function" ? navOnlyZ(target.x, target.y, b.z) : null),
    from: opts.from ? {x: opts.from.x, y: opts.from.y, z: opts.from.z != null ? opts.from.z : null} : null,
    until: opts.until != null ? opts.until : defUntil,
    notBefore: opts.notBefore || 0,
    why: why || "",
    start: tick,
    lob: opts.lob !== undefined ? !!opts.lob : true,
    range: opts.range || (opts.lineup ? 4000 : NADE_THROW_RANGE),
    now: !!(opts.now || opts.lineup),
    here: here,
    lineup: !!opts.lineup,
    tag: luTag,
    exec: !!(opts.exec || opts.comboId || opts.exu != null || opts.exuSlot != null),
    npm: npm,
    eid: opts.eid || null,
    forC: opts.forC || null,
    bkey: opts.bkey || null,
    comboId: opts.comboId || null,
    site: opts.site || null,
    naiRunup: opts.naiRunup || null,
    luL: opts.luL || null,
    luId: opts.luId || null,
    posTolPx: opts.posTolPx || null,
    aimYaw: opts.aimYaw != null ? opts.aimYaw : null,
    aimPitch: opts.aimPitch != null ? opts.aimPitch : null,
    aimDuck: !!opts.aimDuck,
    exu: opts.exu != null ? opts.exu : null,
    peekFor: opts.peekFor || null,
    throwVoice: opts.throwVoice || null,
    planEpoch: epVal,
    plannedAt: opts.plannedAt != null ? opts.plannedAt : tick,
    boughtAt: boughtAtVal,
    _altTries: opts._altTries || 0,
    _triedLuIds: opts._triedLuIds || null,
    origLuId: opts.origLuId || null,
    goal: inferNadeGoal(type, why, opts),
    source: opts.source || (opts.comboId ? "combo" : (opts.bkey ? "team_tac" : (opts.lineup ? "lineup" : "tactical")))
  };
  if(queueMode){
    nadeAppendQueued(nadeSetNadeQueue(b, b.nadeQueue || []), taskObj);
    return {ok: true, why: "в очередь", queued: true};
  }
  if(preemptMode){
    nadePrependQueued(nadeSetNadeQueue(b, b.nadeQueue || []), b.nadeTask);
  }
  b.nadeTask = taskObj;
  if(!b.nadeTask.here && b.post && /^probe/.test(String(b.post.tag))) intentReleaseTask(b);
  nadeTaskObserved(b);
  return {ok: true, why: "заказ"};
}
// (22.11, Ж23-П4, разбор м271222 р6: опорник, о котором не знали, кинул флешку, потом молотов «выкурить по инфе» — помощи не шло,
// а себя выдал) граната, которая выдаёт того, кого ещё не нашли (knowMeRevealed, events), — только когда от неё есть толк: обо мне и так
// знают; бомба стоит (ретейк / пост-плант); CT — слышим плант (сорвать) или свои уже идут ротацией на этот сайт; T — идёт выход команды
// (не лёркер). Иначе спрятанный не выдаёт себя гранатой
function nadeRevealOk(b){
  if(knowMeRevealed(b) || (bomb && bomb.state === "planted")) return true;
  if(b.team === "CT"){
    var PH = teamIntel.CT && teamIntel.CT.plantHeard; if(PH && tick - PH.tick < 5*TICK_HZ) return true;
    var go = teamTac.CT && teamTac.CT.go;
    return !!(go && go.ids && Object.keys(go.ids).length && SITES[go.site] && ctNearSite(b, SITES[go.site], 700));
  }
  return !!(teamTac.T && teamTac.T.phase === "execute" && b.tRole !== "lurker");
}
// (22.11, Ж23) заказчик гранаты: «под мой / его выход на врага» — {by, cid}: жива, пока у заказчика контакт с этим врагом (_contact, contact);
// «под его пробу» — {by, tag}: пока заказчик на той же задаче (тег поста при заказе). Только свойства задачи заказчика, без списков имён
function nadeOwnerOf(o, cid){ return cid !== undefined ? {by: o.id, cid: cid} : {by: o.id, tag: o.post ? o.post.tag : null}; }
function nadeOwnerOk(F){
  var o = teamBot(F.by); if(!o || !o.alive) return false;
  if(F.cid !== undefined) return !!(o._contact && tick < o._contact.until && (F.cid == null || o._contact.id === F.cid));
  return !!(o.post && o.post.tag === F.tag);
}
// задание на гранату выполняется, как только точка видна и в пределах броска
function nadeQueueNext(b){
  // (v355) следующая граната из очереди того же бойца: с той же точки броска, срок 6 с (проектное число)
  if(!b.alive || !b.nadeQueue || !b.nadeQueue.length || b.nadeTask) return;
  var q = nadeShiftQueued(b.nadeQueue);
  if(!b.nades || b.nades[q.type] <= 0 || roundState !== "live") return nadeQueueNext(b);
  if(b.team === "T" && bomb && bomb.state === "planted" && (q.exec || q.comboId || q.npm === "exec")) return nadeQueueNext(b);
  // (v487) в очереди — и своя граната с места (без точки броска): её отложила передача смока выхода (exec-sync: exuReassign). Возвращается тем же
  // заданием со свежим сроком (как в assignNade: с места — 2 с, иначе 10 с). Было: очередь знала только броски с точки, q.from.x падал (v483)
  if(!q.from){ b.nadeTask = Object.assign({}, q, {until: tick + (q.here ? 2 : 10)*TICK_HZ, start: tick, int: null}); if(!b.nadeTask.here && b.post && /^probe/.test(String(b.post.tag))) intentReleaseTask(b); nadeTaskObserved(b); return; }
  var qSec = Math.max(6, Math.ceil(pathLenTo(b, q.from.x, q.from.y)/SPEED + LU_REACH_PAD));   // (v359) точка следующей — бывает дальше
  b.nadeTask = Object.assign({}, q, {
    until: Math.max(tick + qSec*TICK_HZ, (q.notBefore || 0) + 6*TICK_HZ), start: tick, lob: true, range: 4000, now: true,
    lineup: true, exec: !!(q.exec || q.comboId || q.exu != null || q.exuSlot != null), luL: q.luL || null
  });   // (v579 / v653) сохраняем поля контракта (z, notBefore, site, naiRunup, planEpoch, goal, source, bkey, comboId, peekFor)
  if(!b.nadeTask.here && b.post && /^probe/.test(String(b.post.tag))) intentReleaseTask(b);
  nadeTaskObserved(b);
}
// (этап 4) скорость бойца в миг броска: сдвиг за последний тик (движение идёт после гранат — 540), ед/с игры [vx, vy, 0]; y игры
// противоположен y радара. Обновляется каждый тик раунда для всех живых (nadeVelTrack), до заданий на гранату
// Вертикаль — 0: бот бросает с земли (прыжка у бота нет; подъём по ступеням — не прыжок, а модель CS считает прыжком всё, что
// поднимается быстрее 60 ед/с — 385 AIR_VZ). Сдвиг больше двух полных шагов за тик (SPEED × 2) — перенос (лестница, перемотка), не скорость
function nadeVelTrack(){
  var M = m3(), k = M ? M.unit / M.cell : 1;
  bots.forEach(function(b){ var p = b._nvP, v = null;
    if(p && p[2] === tick - 1 && b.alive){ var dx = b.x - p[0], dy = b.y - p[1]; if(DM.hypot(dx, dy)*TICK_HZ <= 2*SPEED) v = [dx*TICK_HZ*k, -dy*TICK_HZ*k, 0]; }
    b._nv = v; b._nvP = [b.x, b.y, tick]; });
}
function nadeBotVel(b){ var v = b._nv; return v && (v[0] || v[1]) ? v : null; }
// (v370) откуда докинуть свою гранату: точка в NADE_SPOT_R от бойца, откуда так кидают про (или без стены на пути), цель в
// пределах броска; не на виду у врагов, которых команда знает (≤ 8 с), и ближе по пути. Владелец: «главное, чтобы не дохли, пока
// шли до точки». Радиус — проектное число
var NADE_SPOT_R = 450;
function nadeThrowSpot(b, t){
  var bl = kvLast(b.team), foes = [];
  for(var e in bl){ var q = bl[e]; if(q && tick - q.tick <= 8*TICK_HZ && bots.some(function(o){ return o.id === e && o.alive; })) foes.push({x:q.x, y:q.y, z:q.z != null ? q.z : visFloorAt(q.x, q.y, b.z)}); }
  var throwSpotExposed = function(q){ var qz = q.z != null ? q.z : visFloorAt(q.x, q.y, b.z); return foes.some(function(f){ return hasLOS(q.x, q.y, f.x, f.y, qz, f.z); }); };
  // (v373/v654) кандидаты — уникальные места про рядом с бойцом (дедуп 16px и отбор ближайших до luBehind/pathLenTo) и точки pickSpots
  var seenLane = {}, laneCands = [];
  var rawLanes = nadeLaneFroms(t.x, t.y);
  for(var li = 0; li < rawLanes.length; li++){
    var lq = rawLanes[li];
    if(DM.hypot(lq.x - b.x, lq.y - b.y) > NADE_SPOT_R) continue;
    var lk = Math.round(lq.x / 16) + "," + Math.round(lq.y / 16);
    if(seenLane[lk]) continue;
    seenLane[lk] = 1;
    if(navAt(lq.x, lq.y)) laneCands.push({x: lq.x, y: lq.y, lane: true, _d: DM.hypot(lq.x - b.x, lq.y - b.y)});
  }
  if(laneCands.length > 24){
    laneCands.sort(function(a, d){ return a._d - d._d; });
    laneCands = laneCands.slice(0, 24);
  }
  var pickCands = pickSpots("nthr"+b.id+"_"+Math.round(t.x)+","+Math.round(t.y), {x:b.x, y:b.y}, 8, {rMax:NADE_SPOT_R, minGap:40, hideFrom:foes})
    .filter(function(q){ return DM.hypot(q.x-t.x, q.y-t.y) <= t.range*0.85 && !crossesWall(q.x, q.y, t.x, t.y) && !throwSpotExposed(q); });
  var c = laneCands.concat(pickCands)
    .filter(function(q){ return (!q.lane || !throwSpotExposed(q)) && !luBehind(b, q); });
  if(c.length > 12) c = c.sort(function(a, d){ return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(d.x-b.x, d.y-b.y); }).slice(0, 12);
  var ranked = [];
  for(var ci = 0; ci < c.length; ci++){
    var q = c[ci], L = pathLenTo(b, q.x, q.y);
    if(L <= NADE_SPOT_R*1.5) ranked.push({ q: q, L: L });
  }
  ranked.sort(function(a, d){ return a.L - d.L; });
  var landsTried = 0;
  for(var ri = 0; ri < ranked.length; ri++){
    var cand = ranked[ri].q;
    if(cand.lane) return cand;
    if(landsTried >= 3) break;
    landsTried++;
    if(nadeLands(t.type, cand.x, cand.y, null, t.x, t.y)) return cand;
  }
  return null;
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function nadeSetNadeNo(bot, value){ return bot._nadeNo = value; }
function nadeSetNadeT(bot, value){ return bot._nadeT = value; }
function nadeSetNades(bot, value){ if(!value || typeof value !== "object") return bot.nades; return bot.nades = value; }
function nadeAddToStock(stock, type){ stock[type]++; }
function nadeChangeStock(stock, type, delta){ stock[type] = +stock[type] + delta; }
function nadeSetThrowUntil(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.throwUntil = value; }
