// [хозяева: nadeSetNadeNo, nadeSetNadeT, nadeSetNades, nadeSetThrowUntil, runupTick]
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
  if(!b.nadeTask.here && b.post && /^probe/.test(String(b.post.tag))) clearPost(b);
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
// (17.11, перестройка — модули) запись в журнал решений (trace) — здесь, у хозяина (было: 645 подменял функцию обёрткой)
// (Р3.2, канал «гранаты», шаг 1) хозяин заказа гранаты отвечает результатом {ok, why — причина отказа: нет гранаты, не по плану гранат,
// не долетит, занят гранатой, точку уже закрывает дым, своя туда уже летит / заказана}; assignNade — прежний да / нет (переходник);
// NADE_FAIL — как было (текст: exec-sync goneWhy); код NADE_FC — throwNadeDo (_tnMiss)
// (Р3.2 гранаты ш.2, Р-7, 26.11) заказ гранаты — ответ хозяина целиком: {ok, why} (было: да / нет, полный ответ — у assignNadeR)
function assignNade(b, type, target, why){
  var R = assignNadeDo.apply(this, arguments), r = R.ok;
  if(b) dlog(b, "граната", (r ? "заказ " : "отказ в заказе ") + type + " — " + (why || "") + (r ? "" : (b.nadeTask ? " (занят: " + b.nadeTask.type + " — " + b.nadeTask.why + ")" : "")));
  return R;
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
  if(!q.from){ b.nadeTask = Object.assign({}, q, {until: tick + (q.here ? 2 : 10)*TICK_HZ, start: tick, int: null}); if(!b.nadeTask.here && b.post && /^probe/.test(String(b.post.tag))) clearPost(b); nadeTaskObserved(b); return; }
  var qSec = Math.max(6, Math.ceil(pathLenTo(b, q.from.x, q.from.y)/SPEED + LU_REACH_PAD));   // (v359) точка следующей — бывает дальше
  b.nadeTask = Object.assign({}, q, {
    until: Math.max(tick + qSec*TICK_HZ, (q.notBefore || 0) + 6*TICK_HZ), start: tick, lob: true, range: 4000, now: true,
    lineup: true, exec: !!(q.exec || q.comboId || q.exu != null || q.exuSlot != null), luL: q.luL || null
  });   // (v579 / v653) сохраняем поля контракта (z, notBefore, site, naiRunup, planEpoch, goal, source, bkey, comboId, peekFor)
  if(!b.nadeTask.here && b.post && /^probe/.test(String(b.post.tag))) clearPost(b);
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
// лайнап — бросок стоя (решение для точки лайнапа — стоя): боец, который ещё идёт (скорость > NADE_STILL_V), сначала останавливается
// (на посту лайнапа скорость гасится — 540), бросок — в тот тик, когда стоит. Своя граната летит с хода — со скоростью бойца
var NADE_STILL_V = 12;   // ед/с игры (допуск на микроскольжение на лайнап-точке)
function updateNadeTasks(){
  nadeVelTrack();
  bots.forEach(function(b){
    // (тактика 30.10) граната выхода T снята без броска — почему (NADE_FAIL последней попытки): для журнала 366
    var t0 = b.nadeTask; nadeFail(null); updateNadeTask1(b);
    if(t0 && t0.exu != null && b.nadeTask !== t0 && t0.exuThrown !== true && !(b.nadeTask && b.nadeTask.exu === t0.exu)) exuTaskGone(t0, b);
  });
}
// (v492) лайнап стоя — из точки броска: «дошёл» ближе LU_AT (9 px; v498 — 24 px, откачено в v499); застрял — не дальше RUN_NEAR (60 ед. —
// радиус бросков про у точки лайнапа). Было 34–36 px (общий приход поста): прогон 143, Mirage — 548 из 730 лайнап-смоков брошены в
// 28–36 px от точки, из них 20 % летят > 8,1 с (ближе 28 px — 1,5–2 %): подбор из того места — долгая «свеча»
// (v499) откат v498 (24 px): прогон 148, 16 матчей — стоячие лайнап-смоки сдвинулись из 5–15 px в 15–28 px и стали длиннее
// (> 8,1 с: Mirage 3,9 → 7,1 %, Ancient 11,0 → 13,2 %; все лайнап-смоки Mirage 8,9 → 12,8 %); флешек за раунд — в пределах шума (+2–3 %)
var LU_AT = 9;
var LU_NEAR = 40;   // (v560) ед. карты: до точки броска так близко, а дойти не даёт задача важнее, — бросает с места (проектное число)
var RUN_V = 0.9, RUN_COS = 0.94;   // скорость ≥ 90 % эталона (план п. 3); направление ± 20° (как перебор точки разгона)
var RUN_SEC = 2.6, RUN_MARGIN = 8, RUN_PAST = 24, RUN_NEAR = 24;   // с — разбег не дольше (проектное); px — запас к пути разгона (проектное);
// px — проскочил (проектное); px — «у точки»: 60 ед. — радиус, в котором бейк брал броски про у точки лайнапа (runup_bake.js), бросок из
// фактического места (подбор считает от него)
function runupFor(t){ if(t.runR) return t.runR; if(t.naiRunup) return t.naiRunup; var R = MAP.runups; return R && t.luId ? R[t.luId] || null : null; }
// (v504, владелец 04.11: «в реальном CS есть гранаты, которые долетают туда, куда, кажется, не должны, — даже очень далеко: нужно правильно
// нацелиться, кинуть с разбега, в прыжке») своя граната (не лайнап), которая с места не долетает ни стоя, ни в прыжке (подбор пробует
// прыжок сам, 385), — бросок с разбега к цели: подбор со скоростью бега бойца (SPEED × оружие) в сторону цели и ± RUN_OWN_A; ложится в
// порог своей гранаты (nadeAimLimit) — точка броска здесь, разбег ведёт runupTick (тот же, что у лайнапов: точка разгона позади, бросок
// на ходу), эталон — найденный бросок (t.runR). Не ложится — как было (задание снимается). Прогон 152, отказы «не долетит», 120 на карту:
// стоя / в прыжке ложатся 29 / 30, с разбега — ещё 21 / 17 (Mirage / Ancient), остальные — сквозь стены и потолки
var RUN_OWN_A = [0, 10, -10];   // ° — направления разбега от направления на цель (проектные числа)
function nadeRunPlan(b, t){ var _ev = simEvIn("nadeRunPlan", arguments);
  if(t.runOwnTried || t.here || t.runR || !m3()) return simEvOut(_ev, false);
  var M = m3(), k = M.unit / M.cell, sp = Math.round(SPEED * weaponSpeedMul(b) * k), bz = b.z != null ? b.z : visFloorAt(b.baseX, b.baseY),
      lim = nadeAimLimit(t.type, false), a0 = DM.atan2(-(t.y - b.baseY), t.x - b.baseX);   // y игры вверх, y радара вниз
  for(var i = t.runOwnI || 0; i < RUN_OWN_A.length; i++){
    if(!nadeBudgetLeft()){ t.runOwnI = i; return simEvOut(_ev, true); }   // (Д3) подбор этого тика исчерпан — следующий угол в следующем тике, задание ждёт
    var a = a0 + RUN_OWN_A[i]*Math.PI/180, dir = [DM.cos(a), DM.sin(a)], V = [Math.round(dir[0]*sp), Math.round(dir[1]*sp), 0];
    var S = nadeSolve(t.type, b.baseX, b.baseY, bz, t.x, t.y, false, false, null, V);
    if(!S || S.levelOk === false || S.e3 > lim) continue;
    t.from = {x: b.baseX, y: b.baseY}; t.gen = true; t.runOwn = true; t.runPh = null; t.runEnd = null; t.runFail = false;
    t.runR = {dir: dir, speed: sp, walk: false, jump: S.jump, yaw: S.yaw, pitch: S.pitch, strength: S.strength, err: S.e3};
    t.until = Math.max(t.until, tick + (RUN_SEC + 3)*TICK_HZ);
    logEvent(b.id+": граната «"+t.why+"» с места не долетает — с разбега");
    t.runOwnTried = true; return simEvOut(_ev, true);
  }
  t.runOwnTried = true;
  return simEvOut(_ev, false);
}
// Точка разгона позади выпуска. Длина берётся из общего решателя от остановки до скорости эталона с запасом.
// путь по навмешу от неё до точки броска — почти прямой (≤ RUN_STRAIGHT × по прямой: иначе бот идёт в обход — ступени, ящики — и к точке
// подходит не с той стороны). Сначала проверяем короткий физически проходимый разбег, затем варианты длиннее и со смещением.
var RUN_STRAIGHT = 1.2;   // проектное число
function runupStart(b, t, R){
  var geom=m3(), trace=nadeTraceFn();
  var releaseNav=navAt(t.from.x,t.from.y,t.from.z != null ? t.from.z : b.z);
  var maximum=SPEED*weaponSpeedMul(b)*PX_UNITS*(R.walk ? WALK_SPEED_FRAC : 1);
  if(maximum<R.speed*RUN_V) return null;
  var speed=0, distance=0;
  for(var i=0;i<TICK_HZ && speed<R.speed*RUN_V;i++){
    speed=globalThis.playerHorizontalVelocity(speed,0,1,0,maximum,true,false,1/TICK_HZ)[0];
    distance+=speed/TICK_HZ;
  }
  var d0=distance/PX_UNITS+RUN_MARGIN;
  var a0 = DM.atan2(-R.dir[1], R.dir[0]);   // y игры вверх, y радара вниз
  var Ds = [1, 2, 3, 4], As = [0, 10, -10, 20, -20];
  for(var i = 0; i < Ds.length; i++) for(var j = 0; j < As.length; j++){
    var a = a0 + As[j]*Math.PI/180, d = d0*Ds[i], p = {x: t.from.x - DM.cos(a)*d, y: t.from.y - DM.sin(a)*d};
    var launchNav=navAt(p.x,p.y,releaseNav?.z);
    if(!launchNav) continue;
    var z=navFloorZ(launchNav,p.x,p.y);
    var toZ=releaseNav ? navFloorZ(releaseNav,t.from.x,t.from.y) : z;
    var P = buildWaypointPath(p.x, p.y, z, t.from.x, t.from.y, toZ), L = 0, px = p.x, py = p.y;
    P.forEach(function(q){ L += DM.hypot(q[0]-px, q[1]-py); px = q[0]; py = q[1]; });
    if(!P.length || DM.hypot(px-t.from.x, py-t.from.y)>=8 || L>RUN_STRAIGHT*d) continue;
    var start=m3Game(geom,p.x,p.y), goal=m3Game(geom,t.from.x,t.from.y);
    var floor=trace([start[0],start[1],z+34],[start[0],start[1],z+16-STEP_UP_Z],16,1);
    if(!floor) continue;
    var state={x:start[0],y:start[1],z:z+18-(18+STEP_UP_Z)*floor.f,vx:0,vy:0,vz:0,onGround:true,crouch:!!R.duck};
    var runMax = R.walk ? Math.min(maximum, SPEED * WALK_SPEED_FRAC * PX_UNITS) : maximum;
    if(R.speed > 0 && R.speed < runMax) runMax = Math.min(runMax, R.speed * 1.04);
    var command={x:DM.cos(a),y:-DM.sin(a),speed:runMax,crouch:!!R.duck};
    for(var k=0;k<RUN_SEC*TICK_HZ;k++){
      var previous=state;
      state=globalThis.playerMotionTick(state,command,trace,NADE_P);
      var distanceToRelease=DM.hypot(goal[0]-state.x,goal[1]-state.y);
      if(state.onGround && distanceToRelease<=RUN_MARGIN*PX_UNITS && DM.hypot(state.vx,state.vy)>=R.speed*RUN_V) return {x: p.x, y: p.y, z: z};
      if((goal[0]-state.x)*command.x+(goal[1]-state.y)*command.y<0 ||
        (state.contact && state.x===previous.x && state.y===previous.y)) break;
    }
  }
  return null;
}
function runupTick(b, t){
  var R = runupFor(t);
  var taskTag = t.tag || ((t.exec || t.comboId || t.bkey) ? "lineup:exec" : "lineup");
  if(!t.runPh){ t.runStart = runupStart(b, t, R); if(!t.runStart){ if(t.runOwn){ nadeTaskEnd(b, "разбег: нет точки разгона", 0); return true; } t.runFail = true; return false; } t.runPh = "to"; }
  if(t.runPh === "to"){
    var before=nadeBotVel(b);
    if(DM.hypot(t.runStart.x-b.baseX, t.runStart.y-b.baseY) > 6 || (before && DM.hypot(before[0],before[1])>NADE_STILL_V)){
      if(b.state === "hold" && !b._sawEnemy) leaveHold(b);
      if(b.state === "patrol"){
        if(!setPost(b, t.runStart, t.from, false, taskTag).ok) return true;
        postKeep(b);
      }
      return true;
    }
    if(t.notBefore && tick < t.notBefore){
      var runSpd = Math.max(1, SPEED * (R.walk ? WALK_SPEED_FRAC : 1) * weaponSpeedMul(b));
      var leadTicks = Math.min(96, Math.ceil((DM.hypot(t.from.x - t.runStart.x, t.from.y - t.runStart.y) / runSpd) * TICK_HZ) + 12);
      if(tick < t.notBefore - leadTicks){
        postKeep(b);
        if(typeof exuMarkReady === "function") exuMarkReady(b, t);
        return true;
      }
    }
    t.runPh = "go"; t.runT0 = tick; t.runWalk = !!R.walk; t.runMin = Infinity;
    if(R.duck && !b.crouching) placeStance(b, true, "lineup-duck");
    else if(!R.duck && b.crouching && b._stanceWhy === "lineup-duck") placeStance(b, false, "lineup-stand");
  }
  // go: идёт от точки разгона через точку броска (пост — за ней на RUN_PAST по той же прямой, без удержания: у поста бот тормозит, а
  // в точке броска скорость должна быть полной) и кидает на подходе
  if(!t.runEnd){
    var ex = t.from.x - t.runStart.x, ey = t.from.y - t.runStart.y, el = DM.hypot(ex, ey) || 1, e2 = {x: t.from.x + ex/el*RUN_PAST*2, y: t.from.y + ey/el*RUN_PAST*2};
    var endZ = t.from.z != null ? t.from.z : b.z;
    var endNav = navAt(e2.x, e2.y, endZ);
    t.runEnd = endNav ? {x: e2.x, y: e2.y, z: navFloorZ(endNav, e2.x, e2.y)} : {x: t.from.x, y: t.from.y, z: endZ};
  }
  if(!setPost(b, t.runEnd, {x: t.x, y: t.y}, false, taskTag).ok){ t.runFail = true; t.runPh = null; return false; }
  var d = DM.hypot(t.from.x-b.baseX, t.from.y-b.baseY), passed = d > t.runMin;
  // бросок — в ближайший к точке тик: уже у точки (≤ шаг) или прошёл ближайшее место, бывшее ≤ RUN_NEAR; прошёл дальше / не успел — стоя
  if(tick - t.runT0 > RUN_SEC*TICK_HZ || d > t.runMin + RUN_PAST){
    if(!t.runRetry && tick <= t.until - 3*TICK_HZ){
      t.runRetry = 1; t.runPh = "to"; t.runEnd = null; t.runMin = Infinity;
      if(t.runStart && !setPost(b, t.runStart, t.from, false, taskTag).ok){ t.runFail = true; t.runPh = null; return false; }
      postKeep(b);
      return true;
    }
    if(t.runOwn){ nadeTaskEnd(b, "разбег: не успел / проскочил", 1); return true; }
    t.runFail = true; t.runPh = null; return false;
  }
  // скорость в тик броска — как у эталона (± 10 %, план п. 3): не разогнался — не кидает (проскочит — бросок стоя)
  // (В142, v579) направление — по своей линии разгона (точка разгона → точка броска; её выбирают до ± 20° от направления про, runupStart):
  // сверка с направлением про при том же допуске ± 20° не проходила у точек со сдвигом (облако v579 м13, молотов Stove: бежит под 58° при
  // эталоне 28° — броска на ходу не было ни разу, стоя «не долетит»). Бросок всё равно подбирается с фактической скоростью (throwNade)
  var rx = t.from.x - t.runStart.x, ry = -(t.from.y - t.runStart.y), rl = DM.hypot(rx, ry) || 1;
  var V = nadeBotVel(b), vOk = V && DM.hypot(V[0], V[1]) >= RUN_V*R.speed && (V[0]*rx + V[1]*ry)/rl >= RUN_COS*DM.hypot(V[0], V[1]);
  var at = vOk && (d <= DM.hypot(V[0],V[1])/(PX_UNITS*TICK_HZ) || (passed && t.runMin <= RUN_NEAR));
  t.runMin = Math.min(t.runMin, d);
  if(!at || !nadeReady(b)) return true;
  if(!throwNade(b, t.type, t.x, t.y, true, t.why, !t.runOwn, t.from, t)){
    if(nadeFailIs("wait")) return true;
    if(t.runOwn){ nadeTaskEnd(b, "разбег: не легла", 1); return true; }   // (v504) своя с разбега не легла — стоя отсюда не долетала: снимается
    t.runFail = true; t.runPh = null; return false; }   // с хода не ложится (подбор с фактической скоростью) — бросок стоя
  nadeTaskEnd(b, "брошена с разбега", 1); return true;
}
function updateNadeTask1(b){
    var underThreat = !!(b._sawEnemy || (b._hitIn || []).some(function(h){ return tick - h[0] < 32; }));
    if(underThreat && tick < (b.throwUntil || 0)){
      if(b.nadeTask || !b._nadeT || tick - b._nadeT >= 3 || b._sawEnemy) nadeSetThrowUntil(b, 0);
    }
    if(!b.nadeTask && b.nadeQueue && b.nadeQueue.length) nadeQueueNext(b);
    var t = b.nadeTask; if(!t) return;
    if(b.alive && b.team === "T" && t.exec && teamTac.T && teamTac.T.phase === "setup"){
      var maxSetU = teamTac.T.execTick ? (teamTac.T.execTick + 8 * TICK_HZ) : (tick + 6 * TICK_HZ);
      if(t.until < maxSetU && t.until - tick < 3 * TICK_HZ) t.until = Math.min(maxSetU, tick + 4 * TICK_HZ);
    } else if(b.alive && t.from && (b.walking || b.crouching) && t.until - tick < 2 * TICK_HZ){
      var dSh = DM.hypot(t.from.x - b.baseX, t.from.y - b.baseY);
      if(dSh > LU_AT && (t._lastShD == null || dSh < t._lastShD - 2 || t.until - tick <= 32)){
        t._lastShD = dSh;
        var secLSh = typeof ROUND_TIME_SEC === "number" ? ROUND_TIME_SEC - (simTime - roundStartTime) : 30;
        if(secLSh > 8) t.until = Math.min(tick + Math.round(Math.max(4, secLSh - 6) * TICK_HZ), tick + 4 * TICK_HZ);
      }
    }
    if(!b.alive || tick > t.until || !b.nades || b.nades[t.type] <= 0){
      // задание сгорело, а пост "лайнап" остался — снять, иначе стоит на точке броска весь раунд
      nadeTaskEnd(b, "срок / мёртв / нет гранаты", 1);
      return; }
    var curTagNt = (typeof taskAlive === "function" && taskAlive(b) && b._task && b._task.tag) ? String(b._task.tag) : (b.post && b.post.tag ? String(b.post.tag) : "");
    if(b.planting || (curTagNt && ((typeof taskProp === "function" && taskProp(curTagNt, "noNadeTask")) || /^(flee|save|stopplant|antidefuse)$/.test(curTagNt)))){
      nadeTaskEnd(b, "перебито задачей " + (b.planting ? "planting" : curTagNt), 0, true);
      return;
    }
    if(b.defusing) return;
    if(underThreat && !t.here){
      if(b.post && taskProp(b.post.tag, "lineupTask")) clearPost(b);
      if(tick < (b.throwUntil || 0)) nadeSetThrowUntil(b, 0);
      t._thrSince = t._thrSince || tick;
      var visClose = !!(b._sawEnemy && b._nearestEnemyBot && DM.hypot(b._nearestEnemyBot.x - b.x, b._nearestEnemyBot.y - b.y) < 380);
      if(!t.exec || b.hp < 45 || visClose || (tick - t._thrSince >= 48)){
        nadeTaskEnd(b, "контакт с врагом", 1); return;
      }
      t.runPh = null; t.runEnd = null;
      return;
    }
    t._thrSince = null;
    if(b.post && b.post.tag === "save"){ nadeTaskEnd(b, "сейв важнее гранаты", 1); return; }
    // (v583a, Д20, владелец 17.11: «почему кидают гранаты на труп») граната по конкретному врагу (комбо, добить HE, выкурить по инфе) — он
    // убит (киллфид знают все) — бросать незачем: задание снимается
    if(t.eid && !bots.some(function(o){ return o.id === t.eid && o.alive; })){ nadeTaskEnd(b, "цель убита", 1); return; }
    // (22.11, Ж23, разбор м271222 р6: karrigan вышел на звук с флешкой «под выход», выход отменился в 48 с, а флешка брошена в 50,5 с в
    // старую точку и раскрыла его) граната ПОД ЧЬЮ-ТО ЗАДАЧУ (свой выход на врага, проба тиммейта, просьба «накиньте флешку») живёт, пока жива
    // та задача: заказчик жив и всё ещё в ней (nadeOwnerOk). Гранаты плана команды и лайнапы без заказчика это не трогает
    var allowCorpseExec = !!(t.comboId && (!isFireNade(t.type) && t.type !== "he" || (teamTac.T && teamTac.T.execStart != null && tick - teamTac.T.execStart <= 3*TICK_HZ)));
    if(t.type !== "smoke" && !allowCorpseExec && knowCorpseOnly(b.team, t)){ nadeTaskEnd(b, "в труп", 1, true); return; }   // (22.11, Ж18) в труп — незачем
    if(t.forC && !nadeOwnerOk(t.forC)){ nadeTaskEnd(b, "заказчик вне задачи", 1); return; }
    if(t.here && !delaySafe(b)){ nadeTaskEnd(b, "враг рядом", 1); return; }   // (v419) враг виден / в упор — граната убирается, в руках оружие
    if(b.team === "T" && bomb && bomb.state === "planted" && (t.exec || t.comboId || t.npm === "exec")){
      nadeTaskEnd(b, "бомба уже заложена", 1, true);
      if(b.post && taskProp(b.post.tag, "lineupTask")) clearPost(b);
      return;
    }
    // (v359, р7) T уже на сайте выхода, а точка броска позади — задание снимается: с взятого сайта назад за гранатой не уходят
    if(t.lineup && t.from && b.team === "T" && teamTac.T && SITES[teamTac.T.site] && bomb.state !== "planted"){
      var Sx = SITES[teamTac.T.site], dB = DM.hypot(b.x-Sx.x, b.y-Sx.y);
      var inSitePush = onSite(Sx, b.x, b.y) || (teamTac.T.phase !== "setup" && dB < 240);
      if(inSitePush && DM.hypot(t.from.x-Sx.x, t.from.y-Sx.y) > dB + 200){ nadeTaskEnd(b, "сайт взят, точка позади", 1, true); return; }
      if(t.comboId && isFireNade(t.type) && teamTac.T.phase === "execute" && teamTac.T.execStart != null && tick - teamTac.T.execStart > 5 * TICK_HZ &&
         DM.hypot(t.from.x - Sx.x, t.from.y - Sx.y) > 400 &&
         bots.some(function(o){ return o !== b && o.alive && o.team === b.team && (typeof inSiteControl === "function" ? inSiteControl(teamTac.T.site, o) : onSite(Sx, o.x, o.y)); })){
        nadeTaskEnd(b, "сайт взят, точка позади", 1, true); return;
      }
    }
    var d = DM.hypot(t.x-b.x, t.y-b.y);
    if(t.type === "smoke" && smokeCovered(t.x, t.y, b.team, t.z)){ nadeTaskEnd(b, "дым уже стоит", 1); return; }
    // (док 6, п.1: kyousuke шёл на Connector, контакт увёл его на B Short — и он пошёл назад на Connector) хозяин цели ушёл — точка броска
    // той же цели пересматривается раз в 0,5 с: ближе по пути — туда
    if(t.from && t.luL && !t.comboId && t.source !== "insta" && tick % 128 === 0 && DM.hypot(t.from.x-b.baseX, t.from.y-b.baseY) > 64){
      var M = luSpotFor(b, t.luL, t.npm);
      if(M && (M.from.x !== t.from.x || M.from.y !== t.from.y) && pathLenTo(b, M.from.x, M.from.y) + 120 < pathLenTo(b, t.from.x, t.from.y)){
        t.from = {x:M.from.x, y:M.from.y}; t.x = M.to.x; t.y = M.to.y; t.why = "лайнап «"+(M.name||LU_TYPE[M.type])+"»"; t.luId = M.id; t.runPh = null; t.runEnd = null;
        if(b.post && taskProp(b.post.tag, "lineupTask")){
          taskYieldAndSet(b, {x:t.from.x, y:t.from.y}, {x:t.x, y:t.y}, true, t.tag || ((t.exec || t.comboId || t.bkey) ? "lineup:exec" : "lineup"), { expectedTags: ["lineup", "lineup:exec", "stageA:lu", "stageB:lu"] });
        } } }
    // (физика гранат: разбег) лайнап смока с эталоном броска на ходу (MAP.runups, tools/nades/runup_bake.js — броски про, повторённые скоростью
    // бота): встать в точку разгона позади точки броска, пробежать (или пройти шагом) через неё и кинуть на ходу; подбор — от эталона с
    // фактической скоростью бойца (throwNade: runGuess). Не вышло (нет точки разгона, не дошёл за RUN_SEC, проскочил) — бросок стоя, как раньше
    if(t.from && !t.runFail && runupFor(t) && runupTick(b, t)) return;   // (v496) все гранаты: эталон есть — у флешки / HE / молотова только там, где стоя не ложится
    if(t.from){ // свой лайнап: сначала встать ровно в точку броска
      // раньше кидал только ближе 22px к точке, а "дошёл до поста" считается
      // уже с 34px — бот вставал в 23–34px и стоял до конца задания, не кидая (v492: «дошёл» до лайнапа — ближе LU_AT, 110)
      // (v369, владелец: «пишется "идёт кидать гранату", но как будто не успевают кинуть») бот, стоявший на угле (state hold), к
      // точке броска не шёл вовсе — пост ставился только в patrol, и задание сгорало в 40–60 ед. от точки. Теперь угол он
      // оставляет (кроме боя: engage / retreat — сначала бой)
      var taskTag = t.tag || ((t.exec || t.comboId || t.bkey) ? "lineup:exec" : "lineup");
      var dFrom = DM.hypot(t.from.x-b.baseX, t.from.y-b.baseY);
      var isPreciseLu = !!(t.posTolPx > 0 || t.comboId || t.source === "nades_ai" || t.source === "insta");
      var atLim = (t.posTolPx > 0) ? Math.max(1.6, Math.min(12, t.posTolPx)) : LU_AT;
      var fromZ = (t.from.z != null && typeof t.from.z === "number") ? t.from.z : (typeof t.luZ === "number" ? t.luZ : null);
      var zOk = fromZ == null || b.z == null || navSameFloorZ(b.z, fromZ, 36);
      var atLuPost = !!(b.atPost && b.post && taskProp(b.post.tag, "lineupTask"));
      var here = !zOk || (dFrom > atLim && ((isPreciseLu && !(atLuPost && dFrom <= 12)) || !atLuPost));
      var nbWait = !!(t.notBefore && tick < t.notBefore && (!teamTac.T || teamTac.T.phase === "setup" || (t.comboId && t.notBefore - tick <= 8*TICK_HZ)));
      if(nbWait && teamTac.T && teamTac.T.phase === "setup" && t.notBefore - tick > 8*TICK_HZ) nbWait = false;
      if(here){
        if(!t.comboId && t.source !== "nades_ai" && t.source !== "insta" && !nbWait && !t._hereTried && (b.state === "patrol" || b.state === "hold") && nadeReady(b)){
          if(throwNade(b, t.type, t.x, t.y, true, t.why, false, t.from, t)){ nadeTaskEnd(b, "брошена отсюда", 1); return; }
          if(!nadeFailIs("pause")) t._hereTried = 1; }
        // (этап B, М3) уйти с угла к точке броска — только если арбитр пустит лайнап (иначе задача важнее держит бота, а лайнап каждый тик ломал удержание)
        if(b.state === "hold" && !b._sawEnemy && taskCanSet(b, taskTag)) leaveHold(b);
        var canReachLu = b.state === "patrol" && b.nades && b.nades[t.type] > 0 && taskCanSet(b, taskTag);
        if(canReachLu && t.int){
          var dI = t.int.d, maxAfter = (t.comboId || t.exec) ? Math.max(dI + 260, 620) : Math.max(dI + 180, 320); t.int = null;
          if(pathLenTo(b, t.from.x, t.from.y) > maxAfter){ logEvent(b.id+": граната отменена — после другой задачи точка броска позади ("+t.why+")");
            nadeTaskEnd(b, "точка позади после задачи", 2, true); return; }
        }
        var fromPt3 = {x: t.from.x, y: t.from.y, z: fromZ != null ? fromZ : t.from.z};
        var lu = canReachLu && setPost(b, fromPt3, {x:t.x, y:t.y}, true, taskTag).ok;
        var curTBl = (typeof taskAlive === "function" && taskAlive(b)) ? b._task : null;
        var curTagBl = curTBl ? String(curTBl.tag || "") : (b.post && b.post.tag ? String(b.post.tag) : "");
        var curLvBl = curTBl ? curTBl.lv : (curTagBl && typeof taskLevel === "function" ? taskLevel(curTagBl) : 0);
        if(!lu){
          if(b.planting || (curTagBl && typeof taskProp === "function" && taskProp(curTagBl, "noNadeTask")) || /^(flee|save|defuse|stopplant|antidefuse)$/.test(curTagBl)){
            nadeTaskEnd(b, "перебито задачей " + (b.planting ? "planting" : curTagBl), 0, true); return;
          }
          if(!/^(contact|repos|utilWait|utilHold|smokeLine|bombWait|stage|route:|lineup)/.test(curTagBl) &&
             typeof taskLevel === "function" && curLvBl >= taskLevel(taskTag)){
            t._blkSince = t._blkSince || tick;
            if(tick - t._blkSince >= 24){
              nadeTaskEnd(b, "перебито задачей " + curTagBl, 0, true); return;
            }
          } else if(!/^(contact|repos)/.test(curTagBl)){
            t._blkSince = null;
          }
        } else {
          t._blkSince = null;
        }
        var combatInter = !!(b.post && /^(contact|repos)/.test(String(b.post.tag)));
        if(!lu && combatInter){
          t._intSince = t._intSince || tick;
          if(!t.exec || (tick - t._intSince > 64)){
            nadeTaskEnd(b, "перебито боем/свингом", 1); return;
          }
        } else {
          t._intSince = null;
        }
        if(!lu && !t.exec && t.source !== "insta" && (dFrom > 380 || (b.post && /^(repos:lowhp|rotate|clutch|save)/.test(String(b.post.tag))))){
          nadeTaskEnd(b, "задача важнее увела от лайнапа", 1); return;
        }
        // (v560, В106, разбор владельца 11.11: «куча гранат, но не кидают» — флешка ретейка 10 с ждала, пока боец встанет в точку броска, а он
        // в 18 ед. от неё шёл по ретейку — задача важнее, к точке не пускала) задача важнее не даёт дойти, а точка рядом (≤ LU_NEAR) — бросок
        // отсюда: подбор считает его из места бойца (лайнап — подсказкой), как свою гранату — тем же броском ниже (here), без ожидания остановки
        if(lu || t._nearFail || t.comboId || t.source === "nades_ai" || t.source === "insta" || DM.hypot(t.from.x-b.baseX, t.from.y-b.baseY) > LU_NEAR){   // (Д27) «отсюда» не долетел — только из точки
          if(!lu){ if(!t.int) t.int = {d: pathLenTo(b, t.from.x, t.from.y)}; }
          return; } }
      var ensureHerePost = function(){
        if(!here && b.state === "patrol" && !(b.post && taskProp(b.post.tag, "lineupTask")) && taskCanSet(b, taskTag)){
          var herePt3 = {x: t.from.x, y: t.from.y, z: fromZ != null ? fromZ : t.from.z};
          if(setPost(b, herePt3, {x: t.x, y: t.y}, true, taskTag).ok) postKeep(b);
        }
      };
      if(!here){
        if(b.post && taskProp(b.post.tag, "lineupTask")) postKeep(b);   // стоит на точке броска — затея ещё идёт
        if(t.aimDuck && !b.crouching) placeStance(b, true, "lineup-duck");
        else if(!t.aimDuck && b.crouching && b._stanceWhy === "lineup-duck") placeStance(b, false, "lineup-stand");
        if(typeof exuMarkReady === "function") exuMarkReady(b, t);
      }
      var pkWait = false;
      if(!here && t.comboId && t.type === "flash" && t.peekFor && t.peekFor !== b.id && b.team === "T"){
        var pkSite = (teamTac.T && GEO[teamTac.T.site]) ? GEO[teamTac.T.site] : null;
        var pkEntry = pkSite && pkSite.tEntry ? pkSite.tEntry : null;
        var pkB = bots.filter(function(o){ return o.team === b.team && o.id === t.peekFor; })[0];
        if(pkEntry && (!pkB || !pkB.alive || DM.hypot(pkB.x - pkEntry.x, pkB.y - pkEntry.y) > 360)){
          var altLead = bots.filter(function(o){ return o !== b && o.team === b.team && o.alive && (o.tRole === "entry" || o.tRole === "support") && !o._sawEnemy; })
            .sort(function(a, c){ return DM.hypot(a.x - pkEntry.x, a.y - pkEntry.y) - DM.hypot(c.x - pkEntry.x, c.y - pkEntry.y); })[0];
          if(altLead) pkB = altLead;
        }
        var pkAlive = !!(pkB && pkB.alive && !pkB._sawEnemy);
        var pkDist = (pkAlive && pkEntry) ? DM.hypot(pkB.x - pkEntry.x, pkB.y - pkEntry.y) : 0;
        var pkInWait = !!(pkAlive && pkB.post && /^(utilWait|utilHold|stage|bombWait|lineup)/.test(String(pkB.post.tag)));
        var sitePtPk = (teamTac.T && SITES[teamTac.T.site]) ? SITES[teamTac.T.site] : null;
        var pkOnSite = !!(pkAlive && teamTac.T && typeof inSiteControl === "function" && inSiteControl(teamTac.T.site, pkB));
        var pkBehindEntry = !pkOnSite && (!sitePtPk || (DM.hypot(pkB.x - sitePtPk.x, pkB.y - sitePtPk.y) > DM.hypot(pkEntry.x - sitePtPk.x, pkEntry.y - sitePtPk.y) + 80));
        var exAgePk = (teamTac.T && teamTac.T.execStart != null) ? (tick - teamTac.T.execStart) : 0;
        var flFlight = (NADE_P && NADE_P.FUSE && NADE_P.FUSE.flash ? Math.round(NADE_P.FUSE.flash * TICK_HZ) : 96);
        var smokeWaitTick = 0, otherFlashWait = false, selfBlockingGate = false;
        if(typeof EXU !== "undefined" && EXU && EXU.items){
          for(var ek in EXU.items){
            var sit = EXU.items[ek];
            if(!sit || sit.site !== t.site) continue;
            if(sit.owner === b.id && sit.type === "flash" && sit.crit && sit.stage === "ready_to_throw") selfBlockingGate = true;
            if(sit.type === "flash" && sit.comboId && sit.owner !== b.id && sit.state === "flying" && sit.eta != null && sit.eta - tick > 32){
              otherFlashWait = true;
            }
            if(sit.type !== "smoke" || !sit.crit) continue;
            if(sit.state === "flying" && sit.eta != null) smokeWaitTick = Math.max(smokeWaitTick, sit.eta + SMOKE_GROW - 20);
            else if(sit.state === "forming" && sit.useAt != null) smokeWaitTick = Math.max(smokeWaitTick, sit.useAt - 12);
            else if(sit.state === "assigned" && sit.stage === "ready_to_throw" && exAgePk < 4*TICK_HZ) smokeWaitTick = Math.max(smokeWaitTick, tick + flFlight + 20);
          }
        }
        var entryNotReady = !selfBlockingGate && !!(pkAlive && pkEntry && !pkInWait && pkBehindEntry && pkDist > 260 && exAgePk < 2.5*TICK_HZ);
        if(entryNotReady || otherFlashWait || smokeWaitTick > tick + flFlight + 24) pkWait = true;
      }
      if(pkWait){
        t._pkWaitT0 = t._pkWaitT0 || tick;
        if(tick - t._pkWaitT0 > 4.5*TICK_HZ) pkWait = false;
      } else {
        t._pkWaitT0 = null;
      }
      if(nbWait || pkWait){
        ensureHerePost();
        if(!here && t.exec){
          var maxU = (teamTac.T && teamTac.T.execStart != null) ? (teamTac.T.execStart + 10*TICK_HZ) : (tick + 6*TICK_HZ);
          if(t.until < maxU && t.until < tick + 3*TICK_HZ) t.until = Math.min(maxU, tick + 3*TICK_HZ);
        }
        return;   // (v583a, Д27) стоит на точке и ждёт колла / синхронизации волны
      }
      if(!nadeReady(b)){ ensureHerePost(); return; }   // (v340) только что кинул другую — задание ждёт
      // (Г3, 04.11, п.19: молотов «по инфе» 4 с ждал остановки, а ретейк вёл бойца к киту — сгорел) стоя — только лайнап (точный бросок про);
      // своя точка броска (gen) — и на ходу: подбор считает бросок со скоростью бойца (nadeBotVel → nadeSolve)
      var vNow = nadeBotVel(b);
      if(!t.gen && !here && vNow && DM.hypot(vNow[0], vNow[1]) > NADE_STILL_V){ t.waitForAim = tick; ensureHerePost(); return; }   // (этап 4) лайнап — стоя: ещё идёт — ждёт
      if(!here && !t.gen && t.aimYaw != null){
        var aimWantRad = -t.aimYaw * Math.PI / 180;
        var angGap = b.facing != null ? Math.abs(DM.wrapPi(b.facing - aimWantRad)) : 0;
        if(angGap > 0.14){
          if(t.aimWaitT0 == null) t.aimWaitT0 = tick;
          if(tick - t.aimWaitT0 < 24){ t.waitForAim = tick; ensureHerePost(); return; }
        } else {
          t.aimWaitT0 = null;
        }
      }
      // не вышло на время (пауза между гранатами, свой в зоне огня) — задание остаётся, попробует снова; раньше снималось молча
      if(!throwNade(b, t.type, t.x, t.y, true, t.why, !t.gen && !here, t.from, t) && nadeFailIs("wait")){
        if(NADE_FC === "ownZone"){
          t._ozSince = t._ozSince || tick;
          if(tick - t._ozSince > 0.9*TICK_HZ){ nadeTaskEnd(b, "свой в зоне гранаты", 1, true); return; }
        } else {
          t._ozSince = null;
        }
        if(!here && !t.gen) t.waitForAim = tick;
        ensureHerePost();
        return;
      }
      t._ozSince = null;
      if(t.gen && b.nadeTask === t && nadeFailIs("far") && nadeRunPlan(b, t)){ ensureHerePost(); return; }   // (v504) с места не долетает — с разбега
      // (v583a, Д27, прогоны 282–285: смок выхода «Cross» — 11 отказов «не долетит» в 15–39 ед. от точки броска) бросок не из самой точки лайнапа
      // (задача важнее не пускала дойти — бросок «отсюда», LU_NEAR) не долетел — задание не снимается: дойдёт до точки и кинет оттуда (срок — прежний)
      if(here && !t.gen && b.nadeTask === t && nadeFailIs("geo")){ t._nearFail = 1; return; }
      if(!here && !t.gen && b.nadeTask === t && nadeFailIs("geo") && (t._altTries || 0) < 2){
        var altTries = t._altTries || 0;
        var triedMap = Object.assign({}, t._triedLuIds || {});
        if(t.luId) triedMap[t.luId] = 1;
        var altG = typeof naiSafeAltLineup === "function" ? naiSafeAltLineup(b, b.team, t.site || (teamTac[b.team] && teamTac[b.team].site), t.npm || "exec", t.type, {x: t.x, y: t.y, z: t.z}, triedMap) : null;
        var rAlt = null;
        if(altG && altG.from && DM.hypot(altG.from.x - b.x, altG.from.y - b.y) <= 220){
          var svOpt = {
            lineup: true, from: altG.from, until: Math.max(t.until || (tick + 6*TICK_HZ), tick + 6*TICK_HZ),
            notBefore: t.notBefore || 0,
            exec: !!t.exec, npm: t.npm, bkey: t.bkey, site: t.site, comboId: t.comboId, planEpoch: t.planEpoch,
            exu: t.exu, peekFor: t.peekFor, plannedAt: t.plannedAt, boughtAt: t.boughtAt,
            luId: altG.naiId || altG.id || t.luId, posTolPx: altG.posTolPx || t.posTolPx,
            aimYaw: altG.aim && altG.aim.yaw != null ? altG.aim.yaw : null,
            aimPitch: altG.aim && altG.aim.pitch != null ? altG.aim.pitch : null,
            aimDuck: !!(altG.aim && altG.aim.duck), naiRunup: altG.runup || null,
            tag: t.tag, skipSelfWhy: true, skipRouteCheck: true, skipDupCheck: true,
            replaceCurrent: true, _altTries: altTries + 1, _triedLuIds: triedMap,
            origLuId: t.origLuId || t.luId || null,
            source: t.source || "nades_ai", goal: t.goal
          };
          rAlt = assignNade(b, t.type, altG.to, t.why, svOpt);
          if(rAlt && rAlt.ok){
            if(t.luId && typeof luBadMark === "function") luBadMark(t.luId);
            if(typeof exuNoteAltReplace === "function") exuNoteAltReplace(t, b, b.nadeTask, altG);
            var altTag = b.nadeTask.tag || ((b.nadeTask.exec || b.nadeTask.comboId || b.nadeTask.bkey) ? "lineup:exec" : "lineup");
            var rAltPost = taskYieldAndSet(b, b.nadeTask.from, altG.to, true, altTag, { expectedTags: ["lineup", "lineup:exec", "stageA:lu", "stageB:lu"] });
            if(!rAltPost || !rAltPost.ok){ nadeTaskEnd(b, "не дойти до альтернативного лайнапа", 1); return; }
            var newAltT = b.nadeTask;
            if(newAltT) newAltT.waitForAim = tick;
            return;
          }
        }
        if(!t._origRetry && t.from && DM.hypot(t.from.x - b.baseX, t.from.y - b.baseY) > 3){
          var origTag = t.tag || ((t.exec || t.comboId || t.bkey) ? "lineup:exec" : "lineup");
          var rSp = taskYieldAndSet(b, t.from, {x:t.x, y:t.y}, true, origTag, { expectedTags: ["lineup", "lineup:exec", "stageA:lu", "stageB:lu"] });
          if(rSp && rSp.ok){
            t._origRetry = 1;
            t.waitForAim = tick;
            return;
          }
        }
        if(t.luId && typeof luBadMark === "function") luBadMark(t.luId);
        nadeTaskEnd(b, (altG && rAlt && !rAlt.ok) ? ("альтернативный лайнап отклонён: " + (rAlt.why || "недоступен")) : "не ложится с точки лайнапа", 1);
        return;
      }
      if(!here && !t.gen && b.nadeTask === t && nadeFailIs("geo") && t.luId && typeof luBadMark === "function") luBadMark(t.luId);
      nadeTaskEnd(b, "попытка из точки", 1); return;
    }
    if(d <= t.range && hasLOS(b.x, b.y, t.x, t.y, b.z)){
      if(!nadeReady(b)) return;   // (v340) только что кинул другую — задание ждёт
      if(!throwNade(b, t.type, t.x, t.y, false, t.why, undefined, undefined, t) && (nadeFailIs("pause") || (nadeFailIs("far") && nadeRunPlan(b, t)))) return;   // (v504) с разбега; (Д3) пауза подбора — ждёт
      nadeTaskEnd(b, "попытка в прямой видимости", 0);
    } else if(t.lob && d <= t.range*0.85 && (t.now || tick - t.start > 64)){
      // навесом — точки не видно. (v370, отметка владельца: magixx кинул смок из T Ramp в Window сквозь здания) раньше «стены
      // по пути не мешают» для любого броска; теперь сквозь стены летят только лайнапы про (из демок, так кидали на самом деле).
      // Свой бросок — над открытым местом (проходы, окна, укрытия); нет пути — идёт на точку рядом, откуда граната долетает
      // (nadeThrowSpot: безопасную от известных врагов); нет и такой — не кидает
      if(!nadeReady(b)) return;   // (v438) пауза между гранатами — задание ждёт (раньше снималось: 277 заданий на 8 матчей)
      if(throwNade(b, t.type, t.x, t.y, true, t.why, undefined, undefined, t)){ nadeTaskEnd(b, "брошена навесом", 0); return; }
      if(nadeFailIs("pause")) return;   // (Д3) подбор этого тика исчерпан — попробует в следующем
      if(!nadeFailIs("geo") || t._spotTried || t.here){ nadeTaskEnd(b, "навесом не ложится", 0); return; }   // (v373) и под крышей — на точку, откуда долетит
      t._spotTried = true;
      var fs = nadeThrowSpot(b, t);
      if(!fs){ if(nadeFailIs("far") && nadeRunPlan(b, t)) return; nadeTaskEnd(b, "нет точки броска", 0); return; }   // (v507) места, откуда долетит стоя, нет — с разбега (v504 пробовал разбег раньше места: прогон 156 — бросков со своей точки 157 → 119–126 на 100 раундов)
      t.from = fs; t.gen = !fs.lane; t.until = Math.max(t.until, tick + Math.ceil(pathLenTo(b, fs.x, fs.y)/SPEED + 2)*TICK_HZ);
    }
}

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
