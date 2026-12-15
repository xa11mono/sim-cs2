// [хозяева: stagePost, stageSetStageInfo, tExecRunAction, tIglReplan, tPendingExecTick, tPhaseSet, tPhaseSetDo, tRequestExecute, tRequestExecuteDo, tSetSite, tSetSiteDo] ---- IGL: перестройка плана по ходу раунда ----
// Раньше IGL менял план в двух случаях (стак на сайте / минус опорника), а в
// остальном играл "по бумажке": потеряли человека на миде — всё равно ждём
// тайминга; энтри и поддержку сняли на входе — оставшиеся двое по одному
// лезли в тот же прострелянный угол. Теперь:
//  1) минус в сетапе, а убийца далеко от нашего сайта — их человек не там,
//     заходим раньше, пока он не вернулся;
//  2) минус двое без размена в сетапе — лёркер возвращается к группе, заход
//     всеми вместе (не распыляемся 3 против 5);
//  3) выход провалился (на входе потеряли двоих больше, чем убили) — не
//     добиваем себя, отходим; если на другом сайте по инфе пусто и время есть —
//     переходим туда, иначе перегруппировка и повторный заход вместе.
// (6) бомба уже на сайте (носитель в ~4м от точки) — никаких переколов:
// раньше колл уводил носителя, и он пробегал сайт, не поставив
// (v247) ОДНО РЕШЕНИЕ IGL НА ОДНО СОБЫТИЕ. Раньше один и тот же фраг запускал сразу несколько решений
// («перекол на B», «не спешим», «заходим сразу») в соседних тиках — команда слышала противоречивые коллы.
// Теперь событие (фраг / смерть / инфа) двигает план не больше одного раза: первое сработавшее решение
// забирает событие; решения по более старым событиям не принимаются. Решает и говорит IGL.
function iglTake(tt, evTick){ if(evTick <= (tt._evDone||-1)) return false; tt._evDone = evTick; return true; }
function carrierAtSite(tt){
  if(bomb.state !== "carried" || !bomb.carrier || !bomb.carrier.alive) return false;
  var S = SITES[tt.site]; return DM.hypot(bomb.carrier.x-S.x, bomb.carrier.y-S.y) < 330 || onSite(S, bomb.carrier.x, bomb.carrier.y);
}
var CONT_SEC = 6, CONT_REGROUP = 6;   // с: решение о продолжении дефолта — за столько до выхода; перестроиться — столько (проектные числа)
// (Р3.2, канал «команда», шаг 2) хозяин фазы плана T: фаза (setup / execute / postplant) пишется только здесь; причина — в след команды
// (dlogTeam, вне состояния игры). Запись tt.phase в обход — ошибка сборки (rebuild/owners.json «phase»)
function tPhaseSetDo(tt, ph, why){
  var was = tt.phase; tt.phase = ph;
  if(was !== ph) dlogTeam("T", "фаза", (was || "-") + " → " + ph + (why ? " — " + why : ""));
}
function tPhaseSet(tt, ph, why){
  if(typeof intentProposeTeamPlan === "function") return intentProposeTeamPlan("T", "phase", { tt: tt, phase: ph, why: why });
  return tPhaseSetDo(tt, ph, why);
}
/** Сериализуемый диспетчер игровых действий при переходе команды T в execute (без замыканий в _pendingExec). */
function tExecRunAction(tt, act){
  if(!tt || !act || !act.kind) return;
  if(act.kind === "soloWave2"){
    tt.wave2 = tt.wave2 || tick;
  } else if(act.kind === "execGo"){
    var secL = ROUND_TIME_SEC - (simTime - roundStartTime);
    exuEv("exec", null, { site: tt.site, late: secL < EXU_LATE });
    logEvent("T: выход на " + tt.site + "!" + (act.waitLog ? " (все собрались)" : ""));
  } else if(act.kind === "pick"){
    var pSite = act.site || tt.site;
    voiceLog("T", "pick" + pSite + roundNum, voiceSpeaker("T", null, SITES[pSite]), "сняли на " + pSite + ", выходим сразу!");
    logEvent("T: выход на " + pSite + "! (сняли CT на сайте)");
  } else if(act.kind === "siteSwitchFew"){
    tt.fewGo = true;
  } else if(act.kind === "few"){
    tt.fewGo = true;
    var curSite = act.curSite || tt.site, wasSite = act.wasSite || curSite, aCT = act.aCT;
    voiceLog("T", "few" + roundNum + "_" + curSite, voiceSpeaker("T"), wasSite !== curSite
      ? ("разворачиваемся с " + wasSite + " на " + curSite + ": их осталось " + aCT + ", видели на " + wasSite + " — дожимаем " + curSite + "!")
      : ("их осталось " + aCT + " — выходим сейчас, бомба на " + curSite + "!"));
    logEvent("T: выход на " + curSite + "! (CT осталось " + aCT + ")");
  } else if(act.kind === "solo"){
    var sSite = act.site || tt.site;
    voiceLog("T", "solo" + sSite + roundNum, voiceSpeaker("T", null, SITES[sSite]), "на " + sSite + " один защитник — заходим сразу!");
    logEvent("T: выход на " + sSite + "! (по инфе там соло)");
  }
}
/** Единый запрос перехода команды T в фазу execute с проверкой exuGate, planEpoch и отложенным ожиданием _pendingExec (без замыканий). */
function tRequestExecuteDo(tt, why, opts){
  opts = opts || {};
  if(!tt || tt.phase !== "setup") return { ok: false, why: "not-setup", deferred: false };
  if(typeof opts.onExecute === "function" || (opts.action != null && (typeof opts.action === "function" || (typeof _intentHasFunction === "function" && _intentHasFunction(opts.action, 0))))){
    return { ok: false, why: "non_serializable_action", deferred: false };
  }
  var ep = tt.planEpoch || 1;
  if(opts.epoch != null && opts.epoch !== ep) return { ok: false, why: "stale-epoch", deferred: false };
  var secL = ROUND_TIME_SEC - (simTime - roundStartTime);
  var site0 = tt.site;
  var act = (opts.action && typeof opts.action === "object" && opts.action.kind) ? opts.action : null;
  if(!opts.force && secL >= EXU_LATE){
    if(typeof execPlanBuild === "function" && (!tt._execPlan || !tt._execPlan.slotsAssigned || !tt._execPlan.critCount || tt._execPlan.slotsAssigned < (tt._execPlan.targetSlots || 4))){
      var car = bomb && bomb.state === "carried" ? bomb.carrier : null;
      execPlanBuild(tt, car, "T", { fast: !!opts.fast });
      if(typeof exuScan === "function") exuScan(tt);
    }
    var holdEta = (typeof exuHoldEta === "function") ? exuHoldEta(tt) : 0;
    var g = (typeof exuGate === "function") ? exuGate(tt) : { go: true, eta: 0 };
    if(!g.go || (holdEta && holdEta > tick)){
      var maxW = opts.fast ? (EXU_FAST_MAX * TICK_HZ) : (8 * TICK_HZ);
      var until = (holdEta && holdEta > tick) ? Math.min(holdEta, tick + maxW) : (tick + maxW);
      tt._pendingExec = { r: roundNum, epoch: ep, site: site0, why: why || "tRequestExecute", until: until, untilMax: until + 6 * TICK_HZ, fast: !!opts.fast, action: act };
      if(opts.fast){
        tt._fastGo = { r: roundNum, until: until };
        if(typeof exuEv === "function") exuEv("wait", null, { why: g.why || "быстрый выход — ждём гранату выхода" });
        if(typeof logEvent === "function") logEvent("T: заходим, как сработает граната выхода");
      }
      return { ok: false, why: g.why || "wait-exec-nades", deferred: true, until: until };
    }
  }
  tt._pendingExec = null;
  tt._fastGo = null;
  tPhaseSetDo(tt, "execute", why || "tRequestExecute");
  tt.execStart = tick;
  if(act) tExecRunAction(tt, act);
  return { ok: true, why: why || "execute", deferred: false };
}
function tRequestExecute(tt, why, opts){
  if(typeof intentProposeTeamPlan === "function") return intentProposeTeamPlan("T", "execute", { tt: tt, why: why, opts: opts });
  return tRequestExecuteDo(tt, why, opts);
}
/** Тиковое обновление отложенного запроса execute (_pendingExec): сбрасывает устаревшее ожидание и открывает выход при готовности exuGate. */
function tPendingExecTick(tt){
  if(!tt || !tt._pendingExec) return false;
  var p = tt._pendingExec;
  if(p.r !== roundNum || tt.phase !== "setup" || (tt.planEpoch || 1) !== p.epoch || tt.site !== p.site){
    tt._pendingExec = null;
    tt._fastGo = null;
    return false;
  }
  var secL = ROUND_TIME_SEC - (simTime - roundStartTime);
  if(tick % 16 === 0 && typeof execPlanBuild === "function" && (!tt._execPlan || !tt._execPlan.critCount || tt._execPlan.slotsAssigned < (tt._execPlan.targetSlots || 4))){
    var carP = bomb && bomb.state === "carried" ? bomb.carrier : null;
    execPlanBuild(tt, carP, "T", { fast: !!p.fast });
    if(typeof exuScan === "function") exuScan(tt);
  }
  var eta = (typeof exuHoldEta === "function") ? exuHoldEta(tt) : 0;
  var g = (typeof exuGate === "function") ? exuGate(tt) : { go: true, eta: 0 };
  if((!g.go || (eta && eta > tick)) && secL >= EXU_LATE){
    if(tick < p.until) return false;
    if(tick < (p.untilMax || p.until) && secL >= EXU_LATE + 12 && typeof EXU !== "undefined" && EXU && EXU.items){
      var critPending = false;
      for(var ek in EXU.items){
        var it = EXU.items[ek];
        if(it && it.type === "smoke" && it.crit && (it.state === "assigned" || it.state === "ready") &&
           bots.some(function(o){ return o.team === "T" && o.alive && o.id === it.owner; })){
          critPending = true;
          break;
        }
      }
      if(critPending) return false;
    }
  }
  var actP = p.action || null;
  tt._pendingExec = null;
  tt._fastGo = null;
  return intentProposeTeamPlan("T", "execute", { tt: tt, why: p.why, opts: { force: true, epoch: p.epoch, action: actP } }).ok;
}
function tIglReplan(tt, site, other, secLeft){
  var DL = tt._dl || [], aliveT = aliveCount("T"), aliveCT = aliveCount("CT");
  if(bomb.state === "planted" || aliveT <= 1) return false;
  if(carrierAtSite(tt)) return false;
  // (v561, этап 3 docs/tasks/PLAN_TACTICS_V2.md; PRO_PLAY §6з: «тактика — не маршрут, а начало + продолжения; продолжение — по тому, что узнали»)
  // дефолт — начало: в конце фазы дефолта (defUntil — группа идёт на точку выхода; нет её — за CONT_SEC до выхода) IGL выбирает продолжение на этот сайт из выходов и сплитов набора — путь, который команда уже держит
  // (свой в 250 px от точки пути), лучше; где команда знает свежего CT (300 px) — хуже; поровну — жребий. Группа перестраивается под него
  // (выход — не раньше чем через CONT_REGROUP с). Тактика раунда в памяти матча — начало (tt.open)
  if(tt.phase === "setup" && tt.tac.style === "default" && !tt._cont && aliveT >= 3 && tt.execTick > tick && (tt.defUntil ? tick >= tt.defUntil : tt.execTick - tick <= CONT_SEC*TICK_HZ)){
    tt._cont = tick;
    var tsC = bots.filter(function(b){ return b.team === "T" && b.alive; }), BLc = kvLast("T");
    var contScore = function(t){ var sc = 0; t.groups.forEach(function(g){ (g.via || []).forEach(function(n){ var zp = zonePoint(n, site); if(!zp) return;
      if(tsC.some(function(b){ return DM.hypot(b.x-zp.x, b.y-zp.y) < 250; })) sc += 1;
      if(bots.some(function(o){ var e = BLc[o.id]; return o.alive && o.team === "CT" && e && tick - e.tick <= SITE_SEEN_SEC*TICK_HZ && DM.hypot(e.x-zp.x, e.y-zp.y) < 300; })) sc -= 2; }); }); return sc; };
    var cands = T_TACTICS.filter(function(t){ return t.site === tt.site && (t.style === "exec" || t.style === "split") && t.groups && t.groups.length; });
    var bestC = null, bsC = -Infinity;
    cands.forEach(function(t, i){ var v = contScore(t) + hashRand(roundNum*271 + matchNum*13 + i)*0.5; if(v > bsC){ bsC = v; bestC = t; } });
    if(bestC){
      var oldTacC = tt.tac;
      tt.open = tt.open || tt.tac; tt.tac = bestC; tt.execTick = Math.max(tt.execTick, tick + CONT_REGROUP*TICK_HZ);
      if(typeof execReconcileSameSiteTactic === "function") execReconcileSameSiteTactic(tt, oldTacC, bestC, "дефолт → продолжение");
      voiceLog("T", "cont"+roundNum, voiceSpeaker("T"), "после дефолта играем «"+bestC.name+"»");
      logEvent("IGL: дефолт → продолжение «"+bestC.name+"» (держим путь: "+Math.max(0, Math.round(bsC))+")");
    }
  }
  if(tt.phase === "setup"){
    var sd = DL.filter(function(e){ return e.t === "T" && e.phase === "setup"; });
    var last = sd[sd.length-1];
    // (1) убийца далеко от нашего сайта
    if(last && !tt._rpFast && tick - last.tick > 1.5*TICK_HZ && tick - last.tick < 4*TICK_HZ && last.kx !== null &&
       aliveT >= 3 && tt.execTick - tick > 6*TICK_HZ && !last.traded){
      var dS = DM.hypot(last.kx-site.x, last.ky-site.y);
      if(dS > 1100 && iglTake(tt, last.tick)){
        tt._rpFast = true;
        tt.execTick = Math.max(tick + 4*TICK_HZ, Math.min(tt.execTick, tick + 6*TICK_HZ));
        voiceLog("T", "rpfast"+roundNum, voiceSpeaker("T"), "один их игрок "+calloutName(last.kx, last.ky)+" — выходим на "+tt.site+" раньше, пока не вернулся!");
        logEvent("IGL: минус в сетапе, но CT далеко от "+tt.site+" — выход раньше");
      }
    }
    // (0) сняли CT в сетапе, мы в большинстве — не спешим: контроль карты и
    // выход всей группой (не дарить размен, заходя по одному в спешке)
    if(!tt._upSlow && aliveT >= aliveCT + 1 && secLeft > 50){
      var cdS = DL.filter(function(e){ return e.t === "CT" && e.phase === "setup"; });
      var lastC = cdS[cdS.length-1];
      if(lastC && tick - lastC.tick < 2*TICK_HZ && iglTake(tt, lastC.tick)){
        tt._upSlow = tick; tt._rpFast = true; // и не ускоряемся на следующий минус
        if(tt.execTick - tick < 8*TICK_HZ) tt.execTick = tick + 8*TICK_HZ;
        voiceLog("T", "upslow"+roundNum, voiceSpeaker("T"), "мы в большинстве ("+aliveT+" на "+aliveCT+") — не спешим, берём карту и выходим вместе");
        logEvent("IGL: численный перевес "+aliveT+"v"+aliveCT+" — без спешки, выход всей группой");
      }
    }
    // (2) двое без размена — лёркер к нам
    var untraded = sd.filter(function(e){ return !e.traded; }).length;
    if(!tt.regroup && untraded >= 2 && aliveT <= 3 && aliveCT >= aliveT && iglTake(tt, sd[sd.length-1].tick)){
      var lk = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole === "lurker"; })[0];
      tt.regroup = tick;
      if(lk){ intentDropRoute(lk, true); }
      tt.execTick = Math.max(tt.execTick, tick + 5*TICK_HZ); // дать дойти
      voiceLog("T", "regroup"+roundNum, voiceSpeaker("T"), "потеряли двоих — "+(lk ? nick(lk.id)+" к нам, " : "")+"собираемся и выходим вместе");
      logEvent("IGL: потеряли двоих без размена — перегруппировка"+(lk ? " (лёркер "+lk.id+" к основной группе)" : ""));
    }
    // (S8) слышим ротацию CT на наш сайт — можно перейти на другой. Но это
    // только чтение, не гарантия: IGL верит ему не всегда (~60%), и другой сайт
    // НЕ считается пустым — заходим туда обычным выходом, с гранатами и чеком углов
    if(!tt.rebound && !tt._rotDone && aliveT >= 3 && secLeft > 45 && tick % 16 === 0 && tick - roundStartTick >= 22 * TICK_HZ){
      var RH = tt._rotH || (tt._rotH = {});
      teamIntel.T.sig.forEach(function(sg){ if((sg.type !== "spotted" && sg.type !== "sound") || !sg.id || sg.id === "?" || tick - sg.tick > 16) return;
        var h = RH[sg.id] || (RH[sg.id] = []); if(!h.length || sg.tick - h[h.length-1].tick >= TICK_HZ){ h.push({x:sg.x, y:sg.y, tick:sg.tick}); if(h.length > 3) h.shift(); } });
      var toward = [];
      for(var rid in RH){ var h = RH[rid]; if(h.length < 2) continue; var a0 = h[0], a1 = h[h.length-1]; if(tick - a1.tick > 6*TICK_HZ) continue;
        var dS0 = DM.hypot(a0.x-site.x, a0.y-site.y), dS1 = DM.hypot(a1.x-site.x, a1.y-site.y);
        var dO0 = DM.hypot(a0.x-SITES[other].x, a0.y-SITES[other].y), dO1 = DM.hypot(a1.x-SITES[other].x, a1.y-SITES[other].y);
        if(dS0 - dS1 > 200 && dO1 - dO0 > 120 && dS1 < 950) toward.push(rid); }
      if(toward.length >= 2 && !tSiteTaking(tt) && iglTake(tt, tick)){   // (22.11, Ж16) сайт берётся — не уходим
        tt._rotDone = tick;
        if(hashRand(roundNum*389 + matchNum*23 + 7) < 0.5 && tRecallGate(tt, other, "перекол IGL", "ротация CT на " + tt.site, null, 1.7)){
          tt.rebound = true;
          var tsR = bots.filter(function(b){ return b.team === "T" && b.alive; });
          var trvR = tsR.length ? tsR.reduce(function(s, b){ return s + evalTravel(b, SITES[other]).sec; }, 0) / tsR.length : 0;
          voiceLog("T", "rotread"+roundNum, voiceSpeaker("T"), "слышу ротацию на "+tt.site+" — разворачиваемся на "+other+", но углы проверяем");
          logEvent("IGL: слышим ротацию CT на "+tt.site+" → перекол на "+other+" (не значит, что там пусто)");
          intentProposeTeamPlan("T", "site", { tt: tt, site: other });
          intentProposeTeamPlan("T", "phase", { tt: tt, phase: "setup", why: "tIglReplan" });
          tt.execTick = tick + Math.round(Math.min(Math.max(4, trvR*0.7), 12)*TICK_HZ);
          return true;
        } else logEvent("IGL: слышим ротацию CT на "+tt.site+", но это может быть фейк — играем по плану");
      }
    }
    return false;
  }
  if(tt.phase === "execute" && !tt.aborted && tt.execStart != null && tick - tt.execStart < 10*TICK_HZ && secLeft > 40){
    var tD = DL.filter(function(e){ return e.t === "T" && e.tick >= tt.execStart; }).length;
    var cD = DL.filter(function(e){ return e.t === "CT" && e.tick >= tt.execStart; }).length;
    var lastD = DL.length ? DL[DL.length-1].tick : tick;
    if(tD - cD >= 2 && aliveT <= 3 && aliveCT >= aliveT && iglTake(tt, lastD)){
      tt.aborted = tick;
      var otherB = beliefCount("T", BZ.siteNear[other]||[]);
      var tsA = bots.filter(function(b){ return b.team === "T" && b.alive; });
      var travel = tsA.length ? tsA.reduce(function(s, b){ return s + evalTravel(b, SITES[other]).sec; }, 0) / tsA.length : 0;
      var goOther = otherB < 1.2 && secLeft > travel + 15 && !tSiteTaking(tt) && tRecallGate(tt, other, "перекол IGL", "выход не прошёл", null, 2.5, { emergency: true });   // (22.11, Ж16); строгий режим — отход и повторный заход на свой сайт
      tsA.forEach(function(b){ intentDropRoute(b, true); stageSetStageInfo(b, null); });
      tt.takeAssign = null; tt.plantPick = null; tt.wave2 = null; tt.w1Contact = null; tt._popDone = false; tt._waitLog = false;
      nadeFlags.tExec = false; nadeFlags.tExecSm = false; nadeFlags.peekFlashPlanned = false;
      if(goOther){
        var wasSite = tt.site;
        intentProposeTeamPlan("T", "site", { tt: tt, site: other });
        intentProposeTeamPlan("T", "phase", { tt: tt, phase: "setup", why: "tIglReplan" });
        tt.execTick = tick + Math.round(Math.min(travel*0.8, 14)*TICK_HZ);
        voiceLog("T", "abort"+roundNum+"_r", voiceSpeaker("T"), "на "+wasSite+" не пускают — отходим, разворачиваемся на "+other+"!");
        logEvent("IGL: выход провалился ("+tD+" наших против "+cD+") — отход, перекол на "+other);
      } else {
        intentProposeTeamPlan("T", "phase", { tt: tt, phase: "setup", why: "tIglReplan" });
        tt.execStart = null; tt.execTick = tick + 6*TICK_HZ;
        voiceLog("T", "abort"+roundNum+"_h", voiceSpeaker("T"), "стоп выход — откатываемся, собираемся и пробуем ещё раз");
        logEvent("IGL: выход провалился ("+tD+" наших против "+cD+") — отход и повторный заход на "+tt.site);
      }
      return true;
    }
  }
  return false;
}
function fl2idx(b){ return bots.filter(function(o){ return o._midFlank && o._midFlank.round === roundNum; }).indexOf(b) > 0 ? 1 : 0; }
// (13) сбор перед выходом в две точки (набор карты: tactics.plays.stageSplit — нижняя low, верхняя up для второй пары,
// upLook — куда смотрит верхняя). На Ancient так у B (T Lower + T Upper), а не Ruins: точка 560px по пути от сайта
// попадала глубоко назад, выход шёл растянутой колонной через весь Ramp
function bStageFix(){
  var SS = MAP.tactics.plays.stageSplit || {};
  for(var k in SS){
    var g = GEO[k]; if(!g || g._lowSet) continue;
    var lo = zonePoint(SS[k].low, SITES[k]); if(!lo) continue;
    g._lowSet = true; g._tStageOrig = g.tStage;
    g.tStage = pickSpots(k.toLowerCase()+"stageLow", lo, 1, {team: "T", rMax:140, minGap:40, hideFrom:[SITES[k], g.anchor], see:[g.tEntry]})[0] || lo;
    var up = zonePoint(SS[k].up, SITES[k]);
    if(up) g.tStageUp = pickSpots(k.toLowerCase()+"stageUp", up, 1, {team: "T", rMax:140, minGap:40, hideFrom:[SITES[k], g.anchor]})[0] || up;
  }
}
var AHEAD_GAP = 120;   // (v450) ед. карты: «уже впереди точки подготовки» — проектное число
/** Выбирает тыловую точку для носителя C4 вдоль пути к T Spawn не ближе minD к сайту. */
function carrierBackSpot(sp, sitePt, minD){
  if(!sp || !sitePt) return sp;
  var curD = DM.hypot(sp.x - sitePt.x, sp.y - sitePt.y);
  var need = Math.max(curD + 85, minD || 485);
  var P = pathPts(sp.x, sp.y, T_SPAWN.x, T_SPAWN.y);
  if(P && P.length >= 2){
    for(var i = 0; i < P.length - 1; i++){
      var ax = P[i][0], ay = P[i][1], bx = P[i + 1][0], by = P[i + 1][1];
      var seg = DM.hypot(bx - ax, by - ay), steps = Math.max(1, Math.ceil(seg / 20));
      for(var k = 1; k <= steps; k++){
        var qx = ax + (bx - ax) * k / steps, qy = ay + (by - ay) * k / steps;
        if(DM.hypot(qx - sitePt.x, qy - sitePt.y) >= need){
          var w = walk({x: qx, y: qy});
          if(w && DM.hypot(w.x - sitePt.x, w.y - sitePt.y) >= need - 30) return w;
        }
      }
    }
  }
  var dx = sp.x - sitePt.x, dy = sp.y - sitePt.y, dl = DM.hypot(dx, dy) || 1;
  var w2 = walk({x: sitePt.x + dx / dl * need, y: sitePt.y + dy / dl * need});
  if(w2 && DM.hypot(w2.x - sitePt.x, w2.y - sitePt.y) >= curD) return w2;
  return sp;
}
function stagePost(mem, k){
  var g = GEO[k], opt = {team: "T", rMax:200, minGap:50, hideFrom:[SITES[k], g.anchor], see:[g.tEntry], avoidNades: tDeathSpots()};
  // (v450, владелец 28.10: м1 р6 — «почти вышли на B, у игрока 0 появляется якорь stageB, который ведёт назад. Зачем?») точка подготовки —
  // одна на всех, и кто уже прошёл дальше неё к сайту (после перекола, после дефолта), шёл назад «собираться». Теперь он ждёт там, где
  // стоит, — в укрытии рядом (≤ 160 ед., не видно с сайта и с якоря CT, видно вход), а выход начинается и от него. «Дальше» — ближе к сайту
  // по пути, чем точка подготовки, на AHEAD_GAP (проектное число)
  if(!mem.length) return;
  var dSt = pathLenTo({baseX:g.tStage.x, baseY:g.tStage.y, z:g.tStage.z}, SITES[k].x, SITES[k].y);
  mem = mem.filter(function(b){
    if(!(dSt > 0)) return true;
    var dB = pathLenTo(b, SITES[k].x, SITES[k].y);
    if(b.post && /^stage/.test(b.post.tag) && taskProp(b.post.tag, "waitsAhead") && (!(dB > 0) || dB <= dSt - AHEAD_GAP + 80)) return false;   // уже ждёт впереди (гистерезис от переключения stage <-> ahead)
    if(!(dB > 0) || dB > dSt - AHEAD_GAP) return true;
    var carNow = bomb && bomb.state === "carried" ? bomb.carrier : null;
    if(b === carNow && typeof siteAssess === "function" && siteAssess("T", k).level !== "empty"){
      var entA = bots.find(function(o){ return o.team === "T" && o.alive && o !== b && o.tRole === "entry"; });
      if(entA && DM.hypot(entA.x - SITES[k].x, entA.y - SITES[k].y) > DM.hypot(b.x - SITES[k].x, b.y - SITES[k].y) + 150) return true;
    }
    if(b.post && /^stage/.test(b.post.tag) && taskProp(b.post.tag, "waitsAhead")) return false;   // уже ждёт впереди
    groupPost([b], {x:b.x, y:b.y}, g.tEntry, "stage"+k+":ahead", {team: "T", rMax:160, minGap:40, hideFrom:[SITES[k], g.anchor], see:[g.tEntry]});
    return false; });
  if(!mem.length) return;
  var carSt = bomb && bomb.state === "carried" ? bomb.carrier : null;
  var hasLeadSt = !!(carSt && bots.some(function(o){ return o.team === "T" && o.alive && o !== carSt && (o.tRole === "entry" || o.tRole === "support"); }));
  var siteEmpSt = typeof siteAssess === "function" ? siteAssess("T", k).level === "empty" : false;
  if(carSt && hasLeadSt && !siteEmpSt && mem.indexOf(carSt) >= 0){
    mem = mem.filter(function(b){ return b !== carSt; });
    var carSp = carrierBackSpot(g.tStage, SITES[k], 485);
    groupPost([carSt], carSp, g.tEntry, "stage"+k, {team: "T", rMax:75, minGap:55, hideFrom:[SITES[k], g.anchor], avoidNades: tDeathSpots()});
    if(!mem.length) return;
  }
  var SSk = (MAP.tactics.plays.stageSplit || {})[k];
  if(SSk && g.tStageUp && mem.length >= 3){
    // двое-трое ниже, один-двое выше (Ancient B: T Lower → Ramp и T Upper → Rat/Dark): выход с двух сторон
    var nUp = mem.length >= 4 ? 2 : 1;
    var srt = mem.slice().sort(function(a, c){ return DM.hypot(a.x-g.tStageUp.x, a.y-g.tStageUp.y) - DM.hypot(c.x-g.tStageUp.x, c.y-g.tStageUp.y); });
    var ups = srt.filter(function(b){ return b.tRole !== "entry"; }).slice(0, nUp), low = mem.filter(function(b){ return ups.indexOf(b) < 0; });
    var upLook = zonePoint(SSk.upLook, g.tStageUp) || g.tEntry;
    groupPost(low, g.tStage, g.tEntry, "stage"+k, opt);
    ups.forEach(function(b){ stageSetStageInfo(b, {from:g.tStageUp, to:upLook, look:SITES[k], round:roundNum}); });
    groupPost(ups, g.tStageUp, upLook, "stage"+k+":"+SSk.up, {team: "T", rMax:160, minGap:50, hideFrom:[SITES[k], g.anchor], see:[upLook]});
    return;
  }
  groupPost(mem, g.tStage, g.tEntry, "stage"+k, opt);
}
// (аудит 11.10) смена сайта плана T — одно место. Раньше из пяти мест смены только два снимали маршруты к старому сайту,
// и ни одно — гранаты-задания туда: через 5 с после смены у кого-то из T в 37 % смен ещё был маршрут, а в части смен —
// граната в сторону старого сайта. Снимается то, что T делали под старый сайт; фаза и тайминг выхода — у вызывающего
// (22.11, Ж16, владелец: «терры убили двоих на сайте и сделали перекол на другой сайт»; прогон v583n Mirage: 4 эпизода, м13 р7 — 4 убийства у A,
// один CT с 13 HP у A, двое T → «B вероятно пустой — идём») «сайт берётся»: в этом раунде мы убили CT у нашего сайта (sig «kill» — свои
// видели / киллфид), у сайта есть наши живые (не лёркер, по пути ≤ BOMB_HERE_R), и по знанию команды CT там не больше, чем нас там. Тогда
// реактивного перекола нет — доигрываем этот сайт (добить, поставить). Стак больше нас — перекол как раньше. Плановый фейк и «успеваем
// поставить» на сейве / в одиночку это не трогает. Было: ветки перекола не знали, что защитники сняты и мы уже здесь
function tSiteTaking(tt){
  var S = tt && SITES[tt.site]; if(!S) return false;
  var siteKills = (teamIntel.T.sig || []).filter(function(sg){
    return sg.type === "kill" && sg.tick >= roundStartTick && nearP(sg.x, sg.y, null, S.x, S.y, null, BOMB_HERE_R + 280);
  }).length;
  var committedSm = (typeof smokes !== "undefined" && smokes.some(function(sm){
    return sm.team === "T" && DM.hypot(sm.x - S.x, sm.y - S.y) < 700 && tick - (sm.born != null ? sm.born : tick) < 15 * TICK_HZ;
  })) || (typeof nadesInAir !== "undefined" && nadesInAir.some(function(n){
    return n.team === "T" && (n.type === "smoke" || (typeof isFireNade === "function" && isFireNade(n.type))) && DM.hypot(n.x - S.x, n.y - S.y) < 700;
  }));
  if(!siteKills && !committedSm) return false;
  var tNear = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker" && nearP(b.x, b.y, b.z, S.x, S.y, null, BOMB_HERE_R + 300); }).length;
  return tNear > 0 && beliefCount("T", BZ.siteNear[tt.site] || []) <= tNear + (siteKills > 0 ? 0.5 : 0);
}
// (28.11, Scenario Lab S-4) строгий режим тактики (LAB.strict): стратегическая смена сайта (перекол IGL / мозга T, плант на другом сайте)
// не применяется — предложение, его вид, причина, фаза и тактика записываются (tt.labBlocked, след решений); оценка ситуации идёт как
// обычно, локальная адаптация, бой, гранаты, отход — как в матче. Смена сайта, заложенная в саму тактику (фейк), и «на свой не успеть» —
// не перекол, их здесь не спрашивают. Обычный матч (LAB без strict) — всегда «да»: игра та же (отпечаток)
function tRecallOk(tt, site, kind, why){
  if(!(LAB && LAB.strict) || !site || site === tt.site) return true;
  var key = roundNum + ":" + kind + ":" + tt.site + ">" + site, L = tt.labBlocked || (tt.labBlocked = []);
  if(!L.some(function(e){ return e.key === key; })){
    L.push({key: key, round: roundNum, tick: tick, sec: Math.round((tick - roundStartTick)/TICK_HZ), from: tt.site, to: site, kind: kind, why: why || "", phase: tt.phase, tac: tt.tac && tt.tac.id});
    dlogTeam("T", "строгий режим", "перекол " + tt.site + " → " + site + " не применён (" + kind + (why ? ": " + why : "") + ")"); }
  return false;
}
function teamBumpEpoch(team, why){
  var tt = team === "CT" ? teamTac.CT : teamTac.T;
  if(!tt) return 1;
  tt.planEpoch = (tt.planEpoch || 1) + 1;
  var curEp = tt.planEpoch;
  if(team === "T"){
    tt._pendingExec = null; tt._fastGo = null; tt._waitLog = false; tt._smWaitLog = null; tt._execPlan = null;
  }
  bots.forEach(function(b){
    if(b.team !== team) return;
    if(b.nadeQueue && b.nadeQueue.length && typeof nadeSetNadeQueue === "function"){
      nadeSetNadeQueue(b, b.nadeQueue.filter(function(q){ return !(q && q.planEpoch != null && q.planEpoch !== curEp); }));
    }
    if(b.nadeTask && b.nadeTask.planEpoch != null && b.nadeTask.planEpoch !== curEp && typeof intentCancelNade === "function"){
      intentCancelNade(b, "epoch-bump");
    }
    if(b.post && (taskProp(b.post.tag, "epochBound") || b.post.tag === "repos:fallback")) intentReleaseTask(b);
    if(b.post && taskProp(b.post.tag, "lineupTask") && (!b.nadeTask || (b.nadeTask.planEpoch != null && b.nadeTask.planEpoch !== curEp))) intentReleaseTask(b);
    if(b._fc && !b._sawEnemy && typeof fightSetFc === "function") fightSetFc(b, null);
    if(b._sl && typeof slNew === "function") slNew(b, null);
  });
  if(typeof LOOK_REPLAN !== "undefined"){ LOOK_REPLAN[team] = true; if(typeof lookMarkUrgent === "function") lookMarkUrgent(team); }
  if(typeof teamVoiceFlushPlan === "function") teamVoiceFlushPlan(team);
  dlogTeam(team, "эпоха", "ep=" + curEp + (why ? " (" + why + ")" : ""));
  return curEp;
}
/** Проверяет лимит, строгий режим, шлюз commitmentTicks и уникальность события для смены сайта T. */
function tRecallGate(tt, site, kind, why, evTick, gain, opts){
  opts = opts || {};
  var em = !!opts.emergency;
  if(!tt || (tt._recallCount || 0) >= 2) return false;
  if(!em && (tt._recallCount || 0) >= 1 && tt.phase === "setup") return false;
  if(evTick != null && evTick <= (tt._evDone || -1)) return false;
  if(!tRecallOk(tt, site, kind, why)) return false;
  var baseGain = gain != null ? gain : 2;
  var swCost = 1.0;
  if(!em && tt.comboIntent && Array.isArray(tt.comboIntent.slots) && tt.comboIntent.slots.length >= 2){
    var readyNades = 0;
    tt.comboIntent.slots.forEach(function(sl){
      if(sl && bots.some(function(o){ return o.team === "T" && o.alive && o.id === sl.owner && o.nades && o.nades[sl.type] > 0; })) readyNades++;
    });
    if(readyNades >= 2) swCost += 0.85;
  }
  var sitePt = SITES[tt.site];
  var execCommitted = (typeof preExecWalk === "function" && preExecWalk(tt)) ||
    (typeof preExecNow === "function" && preExecNow(tt)) ||
    (typeof nadesInAir !== "undefined" && nadesInAir.some(function(n){ return n.team === "T" && (n.type === "smoke" || (typeof isFireNade === "function" && isFireNade(n.type))); })) ||
    (sitePt && typeof smokes !== "undefined" && smokes.some(function(s){ return s.team === "T" && DM.hypot(s.x - sitePt.x, s.y - sitePt.y) < 700 && tick - (s.born != null ? s.born : tick) < 15 * TICK_HZ; }));
  if(!em && execCommitted && baseGain < 3.2) return false;
  if(typeof decisionGateTry === "function" && !decisionGateTry("T", "siteRecall", {
    commitmentTicks: 12 * TICK_HZ, gain: baseGain, switchingCost: swCost, emergency: em, reason: why || kind
  }).ok) return false;
  return evTick == null ? true : iglTake(tt, evTick);
}
function decisionGateTry(team, key, opts){
  opts = opts || {};
  var tt = team === "CT" ? teamTac.CT : teamTac.T;
  if(!tt) return { ok: true, why: "no-tac", epoch: 1 };
  var dg = tt._dg;
  if(!dg || dg.r !== roundNum) dg = tt._dg = { r: roundNum, m: {} };
  var prev = dg.m[key], em = !!opts.emergency;
  if(!em && opts.depsOk === false) return { ok: false, why: "deps", epoch: tt.planEpoch || 1 };
  if(!em && prev && opts.commitmentTicks > 0 && tick - prev.t < opts.commitmentTicks){
    return { ok: false, why: "commitment", epoch: tt.planEpoch || 1 };
  }
  if(!em && opts.gain != null && opts.switchingCost != null && opts.gain < opts.switchingCost + (opts.hysteresis || 0)){
    return { ok: false, why: "hysteresis", epoch: tt.planEpoch || 1 };
  }
  dg.m[key] = { t: tick, reason: opts.reason || "", epoch: tt.planEpoch || 1 };
  if(opts.epochBump) teamBumpEpoch(team, opts.reason || key);
  dlogTeam(team, "шлюз", key + (opts.reason ? " (" + opts.reason + ")" : ""));
  return { ok: true, why: opts.reason || "ok", epoch: tt.planEpoch || 1 };
}
function tSetSiteDo(tt, site){ var _ev = simEvIn("tSetSite", arguments);
  var old = tt.site;
  // (v450, владелец 28.10: «в экономике после главной тактики писать перекол») — для показа (killfeed): откуда и куда перекол
  if(old && site && old !== site) (tt.recalls || (tt.recalls = [])).push({from: old, to: site, sec: Math.round((tick - roundStartTick)/TICK_HZ)});
  tt.site = site; tt.execStart = null; tt.plantPick = null;
  if(old && site && old !== site){
    tt._recallCount = (tt._recallCount || 0) + 1;
    teamBumpEpoch("T", "смена сайта " + old + "→" + site);
    tt._defZ = null; tt.defUntil = null; tt._execPlan = null; tt._pendingExec = null; tt._fastGo = null; tt.bombEsc = null; tt.w1Contact = null; tt.wave2 = null;
    tt._bw = null;
    if(typeof execPickInitialCombo === "function" && tt.tac){
      var rtNow = (teamEco.T && teamEco.T.roundType) || "full";
      var newTac = tt.tac.site === site ? tt.tac : Object.assign({}, tt.tac, { site: site });
      var reCombo = execPickInitialCombo(newTac, "T", rtNow);
      tt.comboIntent = (reCombo && reCombo.comboId) ? reCombo : null;
    } else {
      tt.comboIntent = null;
    }
  } else if(!tt.planEpoch){
    tt.planEpoch = 1;
  }
  // (п.4 владельца 29.10, м1 р2 т11617: после перекола B→A T1 остался на «siteholdA: B Boost») места на сайте (takeAssign) — под
  // старый сайт; сбрасывались только в двух местах смены из пяти
  if(old !== site) tt.takeAssign = null;
  nadeFlags.tExec = false; nadeFlags.tExecSm = false; nadeFlags.peekFlashPlanned = false; nadeFlags.naiTExecFill = false;
  bots.forEach(function(b){
    if(b.team !== "T") return;
    // маршрут тактики задан под старый сайт — снят и помечен пройденным, чтобы тактика не запустила его заново
    // (раньше два пути смены обнуляли и «пройден», и группа снова шла по маршруту к старому сайту)
    intentDropRoute(b, "пройден"); stageSetStageInfo(b, null);
    if(old && old !== site){
      lurkSetLurkPh(b, undefined); lurkSetLurkIdx(b, 0); lurkSetLurkArr(b, 0);
      if(b._probe) lurkSetProbe(b, null);
      lurkResetPlan(b); tResetMidFlank(b); tResetSiteTasks(b);
      taskSetProbeLock(b, 0);
    }
    // (п.4 владельца 29.10, м1 р2: после перекола B→A носитель ещё 3 с шёл на «stageB» в B Apartments) пост под старый сайт (стадия,
    // зачистка, удержание, дефолт, лёрк, шифт, ожидание) — снят: новый даст тактика под новый сайт
    var tg = b.post && b.post.tag;
    // (v519, пак 09.11 п.12) и проба под старый сайт (у пробы свой тег probe…, раньше не снималась — после перекола бот ещё шёл «посмотреть» старый сайт)
    var inCombat = !!(b._sawEnemy || b._fc || b.state === "engage" || b.state === "retreat");
    var oldPost = old && old !== site && tg && (
      taskProp(tg, "epochBound") ||
      tg.indexOf("stage" + old) === 0 || tg.indexOf("sitehold" + old) === 0 || tg.indexOf("clear" + old) === 0 ||
      tg.indexOf("probe" + old) === 0 || tg.indexOf("default") === 0 || tg.indexOf("lurk") === 0 ||
      tg.indexOf("take" + old) === 0 || tg.indexOf("hold" + old) === 0 ||
      tg === "shift" || tg === "utilWait" || tg === "bombWait" || tg === "bombEscort" ||
      tg === "rushFollow" || tg === "coverplant" || (tg === "plantspot" && !b.planting) ||
      (!inCombat && tg.indexOf("repos:") === 0 && tg !== "repos:rlcover")
    );
    if(oldPost){
      if(tg && tg.indexOf("repos:") === 0 && typeof taskKeep === "function") taskKeep(b, 0, "igl-site");
      if(b._detour && b._detour.kind !== "pickup" && typeof taskSetDetour === "function") taskSetDetour(b, null);
      intentReleaseTask(b);
    }
    if(old && old !== site && !inCombat && tg === "tradeR" && b.post && SITES[old] && SITES[site] &&
       DM.hypot(b.post.x - SITES[old].x, b.post.y - SITES[old].y) < DM.hypot(b.post.x - SITES[site].x, b.post.y - SITES[site].y)){
      if(typeof tradeEnd === "function") tradeEnd(b, true);
      intentReleaseTask(b);
    }
    if(old && old !== site && !inCombat && (tg === "contact:swing" || tg === "contact:hold") && b.post && SITES[old] && SITES[site] &&
       DM.hypot(b.post.x - SITES[old].x, b.post.y - SITES[old].y) < DM.hypot(b.post.x - SITES[site].x, b.post.y - SITES[site].y)){
      if(b._contact && typeof contactSetContact === "function"){
        contactSetContact(b, Object.assign({}, b._contact, { lock: false, until: Math.min(b._contact.until || (tick + 96), tick + 96) }));
      }
      intentReleaseTask(b);
    }
    if(old && old !== site && inCombat && b._task && b._task.epoch != null && b._task.epoch !== tt.planEpoch && typeof taskAdoptEpoch === "function"){
      taskAdoptEpoch(b, tt.planEpoch);
    }
    if(old && old !== site && b._fc && !b._sawEnemy && typeof fightSetFc === "function") fightSetFc(b, null);
    var t = b.nadeTask;
    if(old && old !== site && Array.isArray(b.nadeQueue) && b.nadeQueue.length && typeof nadeSetNadeQueue === "function"){
      var keepQ = b.nadeQueue.filter(function(q){
        if(!q) return false;
        var dropQ = (q.exec || (q.site && q.site !== site) || (SITES[old] && DM.hypot(q.x - SITES[old].x, q.y - SITES[old].y) < DM.hypot(q.x - SITES[site].x, q.y - SITES[site].y)));
        if(dropQ && q.exu != null && typeof EXU !== "undefined" && EXU && EXU.items && EXU.items[q.exu] && typeof exuCancelItem === "function"){
          exuCancelItem(EXU.items[q.exu], "перекол " + old + "→" + site, "void");
        }
        return !dropQ;
      });
      nadeSetNadeQueue(b, keepQ.length ? keepQ : null);
    }
    if(old && old !== site && t && (t.exec || (t.site && t.site !== site) || (SITES[old] && DM.hypot(t.x-SITES[old].x, t.y-SITES[old].y) < DM.hypot(t.x-SITES[site].x, t.y-SITES[site].y)))){
      if(t.exu != null && typeof EXU !== "undefined" && EXU && EXU.items && EXU.items[t.exu] && typeof exuCancelItem === "function"){
        exuCancelItem(EXU.items[t.exu], "перекол " + old + "→" + site, "void");
      }
      intentCancelNade(b, "igl-site"); if(b.post && taskProp(b.post.tag, "lineupTask")) intentReleaseTask(b);
    }
  });
  if(old && old !== site && typeof EXU !== "undefined" && EXU && EXU.items){
    for(var ekSs in EXU.items){
      var itSs = EXU.items[ekSs];
      if(!itSs || itSs.site !== old) continue;
      if(typeof exuMarkVoid === "function") exuMarkVoid(itSs, "перекол " + old + "→" + site);
      else if(itSs.state === "assigned" && typeof exuCancelItem === "function") exuCancelItem(itSs, "перекол " + old + "→" + site, "void");
    }
  }
  if(typeof exuBuildHudSnapshot === "function") exuBuildHudSnapshot(tt);
 simEvOut(_ev);}
function tSetSite(tt, site){
  if(typeof intentProposeTeamPlan === "function") return intentProposeTeamPlan("T", "site", { tt: tt, site: site });
  return tSetSiteDo(tt, site);
}
// (v359, отметка владельца р4: «почему не занимают позиции под плант — Palace, Ramp…», лёрк zont1x стоял в Underpass) на время
// после планта T встают на места про (набор карты pos.<сайт>.tPost — где про стоят после планта, по демкам), в пределах слышимости
// дефуза; каждому — своё, ближайшее по пути. Раньше — любые укрытия в 300–620 ед. от бомбы, имена мест не учитывались
var PP_SHIFT = 16, PP_SHIFT_R = 150;   // проектные: с между сменами места на постпланте (±30 %; v560 — 16, было 8: «часто меняется»), ед. — насколько далеко
function ppTimeNamed(group, bp0, site, rMax){
  var P = POS[site] && POS[site].tPost; if(!P || !P.length) return false;
  // (v442, док владельца 27.10, р7: «их не слышно — отходим от бомбы», а встали на Firebox / A Trash у самой бомбы; замер: T ближе 150 к бомбе
  // 21 % против 12–19 % у про) «на время» — не ближе 320 к бомбе (та же мерка, что у groupPost ниже в 170 — rMin 320)
  var pts = []; P.forEach(function(n){ var zp = zonePoint(n, bp0); if(zp && DM.hypot(zp.x-bp0.x, zp.y-bp0.y) <= rMax && DM.hypot(zp.x-bp0.x, zp.y-bp0.y) >= 320 && !pts.some(function(q){ return DM.hypot(q.x-zp.x, q.y-zp.y) < 110; })) pts.push({n:n, x:zp.x, y:zp.y}); });
  if(!pts.length) return false;
  var used = {};
  // (v654 Фаза E, Раздел 8) Смена позиции/угла постпланта только по контексту (дым, недавний контакт/урон, скрытая угроза, риск обхода),
  // через DecisionGateway без прыжков по слепому таймеру PP_SHIFT
  var ppAlt = function(b, P){
    var A = b._ppAlt;
    if(!A || A.round !== roundNum || A.i !== b._ppTN.i){
      A = b._ppAlt = { round: roundNum, i: b._ppTN.i, t: tick + 4 * TICK_HZ, alt: null, on: false };
    }
    if(b._sawEnemy || b._contact || tick - (b._defuseHeard || -9999) <= 2 * TICK_HZ){
      return A.on && A.alt ? A.alt : P;
    }
    if(tick % 16 !== 0) return A.on && A.alt ? A.alt : P;
    var curPt = A.on && A.alt ? A.alt : P;
    var bpZ = bp0.z != null ? bp0.z : visFloorAt(bp0.x, bp0.y, b.z);
    var curZ = curPt.z != null ? curPt.z : visFloorAt(curPt.x, curPt.y, bpZ);
    var bombSmoked = typeof smokeBlocks === "function" && smokeBlocks(curPt.x, curPt.y, bp0.x, bp0.y, curZ + VIS_EYE.stand, bpZ + 8);
    var recentDuel = (b._hurtT && tick - b._hurtT < 6 * TICK_HZ) || (b._lastSawT && tick - b._lastSawT < 6 * TICK_HZ && tick - b._lastSawT > 1.5 * TICK_HZ);
    var E = threatEntrances("T", bp0, 350).slice(0, 4);
    var curVis = E.filter(function(e){ return hasLOS(curPt.x, curPt.y, e.pt.x, e.pt.y, curZ, e.pt.z != null ? e.pt.z : visFloorAt(e.pt.x, e.pt.y, curZ)); });
    var other = E.filter(function(e){ return curVis.indexOf(e) < 0; }).map(function(e){ return e.pt; });
    var flankRisk = typeof threatIntentHypotheses === "function" ? threatIntentHypotheses("T").flank : 0;
    var needAlt = bombSmoked || recentDuel || (other.length > 0 && E[0] && curVis.indexOf(E[0]) < 0) || flankRisk >= 0.45;
    if(needAlt && tick >= A.t){
      var reasonScore = (bombSmoked ? 2.2 : 0) + (recentDuel ? 1.8 : 0) + (flankRisk >= 0.45 ? 1.5 : 1.1);
      if(typeof decisionGateTry !== "function" || decisionGateTry("T", "ppShift:" + b.id, { commitmentTicks: 192, gain: reasonScore, switchingCost: 1.0, reason: bombSmoked ? "дым перекрыл бомбу" : recentDuel ? "смена угла после контакта" : "угроза обхода/входа" }).ok){
        A.on = !A.on;
        A.t = tick + 6 * TICK_HZ;
        if(A.on){
          var hideE = E.map(function(e){ return e.pt; }).filter(function(q){ return !other.length || q !== other[0]; });
          var tgtSee = other.length ? [other[0], bp0] : [bp0];
          var clearFilter = function(q){
            var qZ = q.z != null ? q.z : visFloorAt(q.x, q.y, bpZ);
            if(!hasLOS(q.x, q.y, bp0.x, bp0.y, qZ, bpZ)) return false;
            if(typeof smokeBlocks === "function" && smokeBlocks(q.x, q.y, bp0.x, bp0.y, qZ + VIS_EYE.stand, bpZ + 8)) return false;
            return true;
          };
          A.alt = pickSpots("ppalt"+b.id+roundNum+A.i, {x:P.x, y:P.y}, 4, {team: "T", rMin:40, rMax:PP_SHIFT_R, minGap:30, see:tgtSee, hideFrom:hideE})
            .filter(function(q){ var qZ = q.z != null ? q.z : visFloorAt(q.x, q.y, bpZ); return clearFilter(q) && hideE.filter(function(h){ return hasLOS(q.x, q.y, h.x, h.y, qZ, h.z != null ? h.z : visFloorAt(h.x, h.y, qZ)); }).length <= 1; })[0] || null;
          if(!A.alt && (bombSmoked || recentDuel)){
            A.alt = pickSpots("ppaltSoft"+b.id+roundNum+A.i, {x:P.x, y:P.y}, 4, {team: "T", rMin:45, rMax:Math.max(PP_SHIFT_R, 220), minGap:30, see:[bp0]})
              .filter(clearFilter)[0] || null;
          }
          if(!A.alt) A.on = false;
        }
      }
    }
    return A.on && A.alt ? A.alt : P;
  };
  group.forEach(function(b){
    var C = b._ppTN; if(C && C.round === roundNum && C.site === site && pts[C.i] && !used[C.i]){
      var rAlt = intentProposeTask(b, ppAlt(b, pts[C.i]), bp0, true, "postplant:time:"+pts[C.i].n);
      if(rAlt.ok){ used[C.i] = true; return; }
      if(rAlt.why === "нет пути"){ b._ppAlt = null; b._ppTN = null; }
      else { used[C.i] = true; return; }
    }
    var best = null, bd = Infinity;
    pts.forEach(function(q, i){ if(used[i]) return; var d = pathLenTo(b, q.x, q.y); if(d < bd){ bd = d; best = i; } });
    if(best == null) best = 0;   // мест меньше, чем игроков, — к ближайшему
    var rPp = intentProposeTask(b, pts[best], bp0, true, "postplant:time:"+pts[best].n);
    if(rPp.ok || rPp.why !== "нет пути"){ used[best] = true; b._ppTN = {round: roundNum, site: site, i: best}; }
  });
  return true;
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function stageSetStageInfo(bot, value){ return bot._stageInfo = value; }
