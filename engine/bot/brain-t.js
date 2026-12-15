// [хозяева: tBrain, tBrainBomb, tBrainExecGo, tBrainMidTake, tBrainSiteSwitch, tBrainTeam] (v510) быстрый выход (сняли CT на сайте / их ≤ 2 / там соло): критичный смок выхода уже брошен — заходим, как раскроется
// (не дольше EXU_FAST_MAX), ещё не брошен — сразу. Ожидание — exuHoldEta (exec-sync)
var EXU_FAST_MAX = 4;   // с (проектное число)
function tFastGo(tt, go, why){
  if(typeof go === "function" || !go || typeof go !== "object" || !go.kind){
    return { ok: false, why: "non_serializable_action", deferred: false };
  }
  return intentProposeTeamPlan("T", "execute", { tt: tt, why: why || "tFastGo", opts: { fast: true, epoch: tt.planEpoch, action: go } }, { source: "igl", epoch: tt.planEpoch });
}
var BOMB_HERE_R = 700;   // (v560) ед. карты: бомба лежит «у нашего сайта» — проектное число (как «рядом с сайтом» в эндгейме)
function tBrain(){
  // (Р3.2 команда) контекст мозга: общие для частей переменные (aT, fetchOk, fetcher, g, isMF, lurker, midOpt, other, pick, plantGo, plantPt, roleT, secLeft, sitS, site, tac, ts, tsS, tt, used)
  var K = {}; K.pick = pick;
  K.tt = teamTac.T; if(!K.tt) return;
  K.tt._carId = (bomb && bomb.state === "carried" && bomb.carrier && bomb.carrier.alive) ? bomb.carrier.id : null;
  exuTick(K.tt);   // (тактика 30.10) гранаты выхода: жизненный цикл, провал, резервный исполнитель (exec-sync)
  if(K.tt.phase === "setup" && K.tt.minExec && K.tt.execTick < roundStartTick + K.tt.minExec*TICK_HZ) K.tt.execTick = roundStartTick + K.tt.minExec*TICK_HZ;
  bStageFix();
  if(K.tt.seenCT && tick % 16 === 0 && (K.tt.phase === "setup" || (K.tt.execStart != null && tick - K.tt.execStart < 8*TICK_HZ))){
    ["A","B"].forEach(function(k){ var e = intelEstimate("T", SITES[k].x, SITES[k].y, 450, 4*TICK_HZ); if(e.seen > K.tt.seenCT[k]) K.tt.seenCT[k] = e.seen; });
  }
  if(K.tt.phase !== "setup" && !K.tt.histed){ K.tt.histed = true; }
  // (v510 / REG-004) отложенный запрос execute (_pendingExec): брошенный смок раскрылся, exuGate открыт или вышел таймаут — запускаем
  if(typeof tPendingExecTick === "function") tPendingExecTick(K.tt);
  K.tac = K.tt.tac, K.site = SITES[K.tt.site], K.g = GEO[K.tt.site];
  K.other = K.tt.site === "A" ? "B" : "A";
  K.plantPt = K.site.plant || K.site;
  K.secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  // (v381, М130, владелец 16.10: «при сейве идут коллы ПЕРЕКОЛЛ B → A: минус на сайте») решили сейвить — план раунда кончился:
  // ни выхода, ни переколлов, ни коллов IGL. Раньше перепривязка ниже шла раньше проверки сейва
  // (v434, PRINCIPLES М158, владелец 25.10: «сейв должен пересматриваться по ходу раунда»; м1 Mirage р11: сейв с 2 на 4, sh1ro убил двоих —
  // 2 на 2, а сейв продолжался) расклад живых сменился — то же решение заново (tSaveWant): у про при новом раскладе не сейвят — сейв снят
  if(tBrainExecGo(K)) return;
  // ---- раздел 11: живая перепривязка тактики ----
  // IGL слушает коллы: если на нашем сайте стак CT (видели/слышали 2+ больше,
  // чем на другом) или там уже погибли двое наших, а времени хватает — один раз
  // за раунд меняем сайт. Выход не отменяется совсем: перегруппировка ~5с.
  if(tBrainSiteSwitch(K)) return;
  // ---- мид наш: сняли мидера CT → двое идут через мид на сторону CT (набор карты: tactics.plays.midTake;
  // на Ancient — через Red Room) и заходят на наш сайт оттуда, пока остальные — с обычной стороны ----
  tBrainMidTake(K);
  var tsArr = []; for(var bi0 = 0; bi0 < bots.length; bi0++){ if(bots[bi0].team === "T" && bots[bi0].alive) tsArr.push(bots[bi0]); }
  K.ts = tsArr;
  if(typeof teamInitiativeTick === "function") teamInitiativeTick("T", K);
  // пост "плант" у того, кто уже не носитель (поставил, отдал бомбу) — снять,
  // иначе стоял на точке планта (игроки из захода с другой стороны не получают
  // пост-плант позицию и оставались на ней до конца раунда)
  tBrainTeam(K);
  // бомба на земле — ближайший (не лёркер) идёт за ней
  K.fetcher = null;
  // бомбу уже подобрали — старый пост "за бомбой" снять (иначе носитель
  // стоял на месте, где она лежала, до конца раунда)
  tBrainBomb(K);
  K.isMF = function(b){ return (b._midFlank && b._midFlank.round === roundNum && (!b._midFlank.site || b._midFlank.site === K.tt.site) && (b._midFlank.epoch == null || b._midFlank.epoch === K.tt.planEpoch)) || (K.tt.phase === "setup" && b._shift && b._shift.round === roundNum && (!b._shift.site || b._shift.site === K.tt.site) && (b._shift.epoch == null || b._shift.epoch === K.tt.planEpoch)); };
  if(K.tt.phase === "setup") K.ts.forEach(function(b){ if(b._shift && b._shift.round === roundNum && (!b._shift.site || b._shift.site === K.tt.site) && (b._shift.epoch == null || b._shift.epoch === K.tt.planEpoch) && !b.planting && !(K.tt.fetchId === b.id)){ var rSh = intentProposeTask(b, b._shift.pt, b._shift.look, true, "shift"); if(!rSh.ok && rSh.why === "нет пути") b._shift = null; } });
  // перегруппировка IGL: лёркер больше не лёркер — идёт с основной группой как поддержка
  // (Т5-P1, D6/X7) контекстное решение о лёрке на раунд вместо жребия 0.6:
  // быстрый раш / ранний заход (<26с) / бедный эко-закуп — все впятером на сайт; медленный дефолт/сплит/фейк или прошлые смерти на основном сайте — с лёркером
  if(!K.tt._lurkR || K.tt._lurkR.round !== roundNum){
    var tacS = K.tt.tac && K.tt.tac.style, rtT = teamEco.T && teamEco.T.roundType;
    var setupS = K.tt.setupSec != null ? K.tt.setupSec : ((K.tt.tac && K.tt.tac.setupEnd) || 0);
    var fastHit = tacS === "rush" || setupS < 26 || rtT === "eco";
    var lurkOn = !fastHit && (tacS === "default" || tacS === "split" || tacS === "fake" || setupS >= 36 || (K.site && tDeathsNear(K.site.x, K.site.y, 600) >= 1));
    K.tt._lurkR = {round: roundNum, on: lurkOn};
  }
  K.roleT = function(b){ return ((K.tt.regroup || !K.tt._lurkR.on) && b.tRole === "lurker") ? "support" : b.tRole; };
  function pick(roles){ return K.ts.filter(function(b){ return roles.indexOf(K.roleT(b)) >= 0 && b !== K.fetcher && !b.planting && !K.isMF(b); }); }
  K.lurker = K.pick(["lurker"])[0];
  // лёркер с бомбой или последний живой — уже не лёркер, а тот, кто ставит
  if(K.lurker && ((bomb.state === "carried" && bomb.carrier === K.lurker) || K.ts.length === 1)) K.lurker = null;
  // ---- клатч T (один живой, бомба не стоит): играть на плант, а не на фраги ----
  // (док 6, п.18) «иду ставить» — только если успеть: бомба у него — дойти до ближнего сайта и поставить; лежит — как за бомбой (fetchOk)
  var soloCan = function(b){ if(bomb.state === "dropped") return K.fetchOk(b);
    if(bomb.state === "carried" && bomb.carrier === b) return Math.min(evalTravel(b, SITES.A, {padSec: PLANT_TICKS/TICK_HZ}).sec, evalTravel(b, SITES.B, {padSec: PLANT_TICKS/TICK_HZ}).sec) <= K.secLeft;
    return false; };
  if(K.ts.length === 1 && bomb.state !== "planted" && K.tt.phase !== "postplant" && (K.tt.soloPlan || soloCan(K.ts[0]))){
    var solo = K.ts[0];
    if(!K.tt.soloPlan){
      // (п.1/п.31 владельца 29.10: м1 р1 — sh1ro один в бою на A, а «я один» перевёл сайт на B и путь отхода ушёл через T-спавн; м1 р8 —
      // через 20 с после колла «A стак» magixx пошёл ставить на A: знание о стаке «остыло», а сайт выбирался заново по карте врагов
      // × 400 + расстояние) сайт — тот, что выбрала команда; другой — только если на свой уже не успеть поставить. Сразу выход — ждать некого
      var canK = function(k){ return evalTravel(solo, SITES[k], {padSec: PLANT_TICKS/TICK_HZ, budgetSec: K.secLeft}).ok; };
      var ks2 = K.tt.site && (canK(K.tt.site) || bomb.state !== "carried") ? K.tt.site : (K.tt.site === "A" ? "B" : "A");
      K.tt.soloPlan = ks2;
      if(ks2 !== K.tt.site){ var exS = K.tt.execStart; intentProposeTeamPlan("T", "site", { tt: K.tt, site: ks2 }); K.tt.execStart = exS; K.site = SITES[ks2]; K.g = GEO[ks2]; K.other = ks2 === "A" ? "B" : "A"; K.plantPt = K.site.plant || K.site; }
      if(K.tt.phase === "setup"){ intentProposeTeamPlan("T", "execute", { tt: K.tt, why: "tBrain", opts: { action: { kind: "soloWave2" } } }); }
      else K.tt.wave2 = K.tt.wave2 || tick;
      voiceLog("T", "solo", solo.id, "один, иду ставить "+ks2);
    }
  }
  var stageOpt = function(k){ return {rMax:200, minGap:50, hideFrom:[SITES[k], GEO[k].anchor], see:[GEO[k].tEntry], avoidNades: tDeathSpots()}; };
  K.midOpt = {team: "T", rMax:130, minGap:50, see:[GEO.tMidLook], hideFrom:[GEO.ctMid].filter(Boolean)};
  if(typeof routeContactWindow === "function" && GEO.tMid && GEO.ctMid){
    var midBot0 = null;
    for(var mbi = 0; mbi < bots.length; mbi++){ var mb = bots[mbi]; if(mb.team === "T" && mb.alive && (mb.tRole === "support" || mb.tRole === "awp")){ midBot0 = mb; break; } }
    if(midBot0){
      var cwMid = routeContactWindow(midBot0, GEO.tMid, "CT");
      if(cwMid && (cwMid.windowClosed || cwMid.arriveAt > cwMid.foeP50 + 1.0)){
        ["Window", "Connector", "Short", "Catwalk"].forEach(function(zn){
          var zp = zonePoint(zn);
          if(zp && K.midOpt.hideFrom.indexOf(zp) < 0) K.midOpt.hideFrom.push(zp);
        });
      }
    }
  }
  if(!K.tt.tMidPick){
    var tm = POS.M.tHold, tmi = weightedPick(tm.length, roundNum*389 + matchNum*7);
    K.tt.tMidPick = tm[tmi] === "TMID" ? null : tm[tmi];
    K.tt.tMidPt = K.tt.tMidPick ? zonePoint(K.tt.tMidPick, GEO.tMid) : null;
    if(!K.tt.tMidPt) K.tt.tMidPick = "-";
  }

  if(K.tt.phase === "setup"){
    tBrainSetup(K);
  } else if(K.tt.phase === "execute"){
    tBrainExecute(K);
  } else if(K.tt.phase === "postplant"){
    if(tBrainPostplant(K)) return;
  }
}

// часть tBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 31–91 исходного tBrain; true — выйти из мозга
function tBrainExecGo(K){
  if(K.tt.saving && bomb.state !== "planted"){
    var tsSArr = []; for(var si0 = 0; si0 < bots.length; si0++){ if(bots[si0].team === "T" && bots[si0].alive) tsSArr.push(bots[si0]); }
    K.tsS = tsSArr; K.sitS = K.tsS.length+"v"+aliveCount("CT");
    // (00_PLAN п.10, ответ 6А) и когда появился реальный плант (tPlantChance, save-retake): сейв снят, при том же раскладе в этом раунде не включается
    K.plantGo = tPlantChance(K.tsS, K.secLeft);
    if(!K.plantGo && (K.sitS === K.tt.saveSit || tSaveWant(K.tsS, K.tsS.length, aliveCount("CT"), K.secLeft, K.site))){ K.tt.saveSit = K.sitS; tSaveHold(); return true; }
    if(K.plantGo){ K.tt.plantGo = roundNum+":"+K.sitS; if(K.plantGo !== K.tt.site && tRecallOk(K.tt, K.plantGo, "плант на другом сайте", "концовка")) intentProposeTeamPlan("T", "site", { tt: K.tt, site: K.plantGo }); voiceLog("T", "tplgo"+roundNum, K.tsS[0].id, K.plantGo+" пустой — успеваем поставить, идём"); }
    K.tt.saving = 0; K.tt.saveSit = null;
    K.tsS.forEach(function(b){ retakeSetSaveSpot(b, null); if(b.post && b.post.tag === "save") intentReleaseTask(b); });
    logEvent("T: сейв снят — теперь "+K.sitS+", играем раунд");
    if(K.tsS[0]) voiceLog("T", "tunsave"+K.sitS, K.tsS[0].id, "теперь "+K.sitS.replace("v", " на ")+" — играем, не сейвим");
  }
  // поздно — выходим, даже если по плану ещё setup
  if(K.tt.phase === "setup" && (tick >= K.tt.execTick || K.secLeft < 35)){
    // раздел: синхронный выход по времени — команда не идёт на сайт вразнобой,
    // пока не собралась на точках сбора (иначе один уже на сайте, пока
    // остальные ещё в коридоре) — но ждём не дольше ~5с и не ждём, если время
    // раунда поджимает или флаг выключен
    var lateGrace = K.secLeft < 35 || tick - K.tt.execTick > 3*TICK_HZ;
    var goNow = lateGrace;
    if(!goNow){
      var atkN = 0, staged = 0;
      for(var ai0 = 0; ai0 < bots.length; ai0++){
        var ab = bots[ai0];
        if(ab.team === "T" && ab.alive && ab.tRole !== "lurker" && !(ab._midFlank && ab._midFlank.round === roundNum && (!ab._midFlank.site || ab._midFlank.site === K.tt.site))){
          atkN++;
          if(ab.atPost) staged++;
        }
      }
      var need = Math.max(1, Math.ceil(atkN * 0.7));
      goNow = staged >= need;
      if(!goNow && !K.tt._waitLog){ K.tt._waitLog = true; logEvent("T: ждём — не все на точках выхода"); }
    }
    // (тактика 30.10) критичные смоки выхода ещё не закрыли вход (идут кидать / летят / раскрываются / ищем замену) — ждём их, а не
    // «пока летят, но не дольше 5 с»: одно решение — exuGate (exec-sync). Поздно (< EXU_LATE с) — выходим и без них
    if(goNow && K.secLeft >= EXU_LATE){
      if(typeof execPlanBuild === "function" && (!K.tt._execPlan || !K.tt._execPlan.slotsAssigned || !K.tt._execPlan.critCount || K.tt._execPlan.slotsAssigned < (K.tt._execPlan.targetSlots || 4))){
        execPlanBuild(K.tt, bomb && bomb.state === "carried" ? bomb.carrier : null, "T");
      }
      exuScan(K.tt);
      var XG = exuGate(K.tt);
      if(!XG.go){ goNow = false; if(K.tt._smWaitLog !== XG.why){ K.tt._smWaitLog = XG.why; logEvent("T: ждём — "+XG.why); exuEv("wait", null, {why:XG.why}); } }
    }
    if(goNow && bomb && bomb.state === "dropped" && bomb.tacticalDrop && bomb.tacticalDrop.round === roundNum && K.secLeft >= 35 && tick - K.tt.execTick < 8*TICK_HZ){
      goNow = false;
      if(K.tt._smWaitLog !== "подбор C4"){ K.tt._smWaitLog = "подбор C4"; logEvent("T: ждём подбора оставленной C4 перед выходом"); }
    }
    if(goNow){
      intentProposeTeamPlan("T", "execute", { tt: K.tt, why: "tBrainExecGo", opts: { action: { kind: "execGo", waitLog: !!K.tt._waitLog } } });
    }
  }
  // войс: "минус опорник на A" в сетапе — сайт сейчас слабый, заходим сразу,
  // не дожидаясь тайминга (пока CT не успели перекрыть его ротацией)
  if(K.tt.phase === "setup"){
    // только если сняли того, кто держит сам сайт (опорника или игрока прямо на
    // точке), а не первого встречного на подходах
    var ancR = K.tt.site === "A" ? "anchorA" : "anchorB";
    var pickSig = teamIntel.T.sig.filter(function(s){ return s.type === "kill" && tick - s.tick < 3*64 &&
      (s.role === ancR ? DM.hypot(s.x-K.site.x, s.y-K.site.y) < 600 : DM.hypot(s.x-K.site.x, s.y-K.site.y) < 350); })[0];
    // (v359, отметка владельца р7: TN1R снял двоих на A на 16-й с, а команда ещё ждала тайминга, и он ушёл кидать молотов на
    // Connector) раннее «не спешим» (proTempo, до 22 с) — не когда наш уже стоит на сайте: сайт взят, заходим
    var ourOnSite = bots.some(function(o){ return o.team === "T" && o.alive && (onSite(K.site, o.x, o.y) || DM.hypot(o.x-K.site.x, o.y-K.site.y) < 450); });
    if(!K.tt._pendingExec && !K.tt._fastGo && pickSig && aliveCount("T") >= 4 && (tick - roundStartTick > 22*TICK_HZ || ourOnSite) && iglTake(K.tt, pickSig.tick)){
      tFastGo(K.tt, { kind: "pick", site: K.tt.site }, "tBrainExecGo");
    }
  }
  if(bomb.state === "planted" && K.tt.phase !== "postplant"){ intentProposeTeamPlan("T", "phase", { tt: K.tt, phase: "postplant", why: "tBrainExecGo" }); }
}

// часть tBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 96–210 исходного tBrain; true — выйти из мозга
function tBrainSiteSwitch(K){
  if(!K.tt.rebound && bomb.state !== "planted" && K.secLeft > 40 && !carrierAtSite(K.tt) &&
     (K.tt.phase === "setup" || tick - (K.tt.execStart != null ? K.tt.execStart : tick) < 6*TICK_HZ)){
    var thr = function(k){
      var e = intelEstimate("T", SITES[k].x, SITES[k].y, 400, 6*TICK_HZ); // раздел 11.1: тот же радиус 400 — мид не должен читаться как сайт
      // (перекол) раньше e.n — все, кого "карта вероятностей" держит у сайта,
      // даже увиденные 20с назад в другом месте: стак "~3" из памяти → лишний
      // перекол. Теперь реальная свежая инфа (видели + 0.45*слышали за 6с) + память с весом 0.35
      var fr = e.seen + 0.45*e.heard, mem = Math.max(0, e.n - (e.seen + e.heard));
      freshSeen[k] = e.seen;
      freshC[k] = fr;
      return (fr + 0.35*mem) + 1.2*intelDeathsNear("T", SITES[k].x, SITES[k].y, 550, 10*TICK_HZ);
    };
    var freshC = {}, freshSeen = {};
    var here = thr(K.tt.site), there = thr(K.other);
    // другой сайт — по всей памяти (свежей инфы оттуда обычно нет, но это не
    // значит, что там пусто): раньше "там" почти всегда было 0 и перекол шёл легко
    var eO = intelEstimate("T", SITES[K.other].x, SITES[K.other].y, 400, 6*TICK_HZ);
    there = Math.max(there, eO.n + 1.2*intelDeathsNear("T", SITES[K.other].x, SITES[K.other].y, 550, 10*TICK_HZ));
    if(siteAssess("T", K.other).level !== "empty") there = Math.max(there, 1.2);
    var aliveT = aliveCount("T");
    // обычная защита сайта — 1-2 CT; перепривязка только на явный перегруз (3+)
    // или когда на выходе уже теряем людей
    var deathsHere = intelDeathsNear("T", SITES[K.tt.site].x, SITES[K.tt.site].y, 550, 10*TICK_HZ);
    var needAlive = K.tt.phase === "setup" ? 3 : 4; // на выходе с потерями разворачиваться поздно
    // раздел 12: минус на ДРУГОМ сайте (лёркер/проба сняли там CT), а там по
    // инфе почти пусто — переходим туда и заходим, пока не перекрыли
    // (раньше хватало любого килла в 600px от сайта — и килл мидера на Top Mid
    // считался "минусом на B": перекол на B с пустым мидом вместо захода через мид)
    var ancO = K.other === "A" ? "anchorA" : "anchorB";
    // (v333, М54, отметка владельца: 2 на 3, опорника B сняли, а носитель ставил на A, где трое) поздний колл — реактивный, по
    // пикам и ротациям (docs/PRO_PLAY.md, [1]): на выходе тоже можно, и вдвоём, если на нашем сайте видно больше CT, чем нас,
    // и носитель успевает дойти до пустого сайта (путь бегом + плант + 10 с запаса). 6 с на решение и порог — проектные числа
    var lateOK = K.tt.phase === "execute" && aliveT >= 2 && here >= aliveT + 1 && bomb && bomb.state === "carried" && bomb.carrier && bomb.carrier.alive &&
      K.secLeft > evalTravel(bomb.carrier, SITES[K.other], {padSec: PLANT_TICKS/TICK_HZ + 10}).sec;
    var pickWin = lateOK ? 6 : 3;
    var pickOther = (K.tt.phase === "setup" || lateOK) && teamIntel.T.sig.some(function(sg){ return sg.type === "kill" && tick - sg.tick < pickWin*TICK_HZ &&
      (sg.role === ancO ? DM.hypot(sg.x-SITES[K.other].x, sg.y-SITES[K.other].y) < 600 : DM.hypot(sg.x-SITES[K.other].x, sg.y-SITES[K.other].y) < 350); });
    var poSig = pickOther ? teamIntel.T.sig.filter(function(sg){ return sg.type === "kill" && tick - sg.tick < pickWin*TICK_HZ; }).pop() : null;
    // (v440, док владельца 27.10, р10: сняли CT на B — перекол на B, а носитель стоял у A и пошёл на B через мид) и на сетапе — только если
    // носитель успевает дойти до другого сайта по пути и поставить (та же мерка, что у позднего колла) и туда не дальше, чем до своего, на 800
    // (проектное число: другой сайт — через полкарты, пока группа ждёт носителя)
    var carOK = !(bomb && bomb.state === "carried" && bomb.carrier && bomb.carrier.alive) ||
      K.secLeft > evalTravel(bomb.carrier, SITES[K.other], {padSec: PLANT_TICKS/TICK_HZ + 10}).sec &&
      pathLenTo(bomb.carrier, SITES[K.other].x, SITES[K.other].y) <= pathLenTo(bomb.carrier, SITES[K.tt.site].x, SITES[K.tt.site].y) + 800;
    // (v560, В97, разбор владельца 11.11: «игрока перетягивают на B, хотя бомба не подобрана» — носитель погиб на Balcony, бомба легла на A,
    // в тот же тик «на A стак — перекол на B») бомба лежит у нашего сайта — перекол на другой не идёт: без неё там нечего делать, а нести её
    // через полкарты из-под огня — это не перекол. Сначала бомба (за ней идут — fetch), потом решение
    var bombHere = bomb && bomb.state === "dropped" && !(bomb.tacticalDrop && bomb.tacticalDrop.round === roundNum) && DM.hypot(bomb.x-SITES[K.tt.site].x, bomb.y-SITES[K.tt.site].y) < BOMB_HERE_R;
    if(!bombHere && pickOther && carOK && (lateOK || tick - roundStartTick >= 14*TICK_HZ) && !tSiteTaking(K.tt) && aliveT >= (lateOK ? 2 : 3) && beliefCount("T", BZ.siteNear[K.other]||[]) < 0.9 && there < 1.5 && iglReads(K.tt, "po") && tRecallGate(K.tt, K.other, "перекол", "сняли опорника — сайт пустой", poSig ? poSig.tick : tick, 2.2)){
      K.tt.rebound = true;
      voiceLog("T", "reb"+K.other+roundNum, voiceSpeaker("T", null, SITES[K.other]), lateOK ? "разворачиваемся на "+K.other+" вместо "+K.tt.site+": на "+K.tt.site+" плотно, а на "+K.other+" сняли опорника — несём бомбу туда!" : "сняли на "+K.other+", сайт чистый — все на "+K.other+"!");
      logEvent("IGL: перекол → "+K.other+" (сняли CT, сайт пустой)");
      intentProposeTeamPlan("T", "site", { tt: K.tt, site: K.other }); intentProposeTeamPlan("T", "phase", { tt: K.tt, phase: "setup", why: "tBrainSiteSwitch" }); K.tt.execTick = tick + 3*TICK_HZ;
      return true;
    }
    // смерть своего у сайта в сетапе не должна одна вызывать стак-перекол без реального визуального перегруза
    var seenHere = freshSeen[K.tt.site] || 0;
    var stackRead = K.tt.phase === "setup"
      ? (tick - roundStartTick >= 18*TICK_HZ && here - there >= 1.5 && here >= 2.8 && (seenHere >= 2 || (seenHere >= 1 && deathsHere >= 2)))
      : (here - there >= 2 && (here >= 3.5 || deathsHere >= 2) && ((freshC[K.tt.site]||0) >= 2 || deathsHere >= 2));
    if(!bombHere && aliveT >= needAlive && stackRead && !tSiteTaking(K.tt) && iglReads(K.tt, "st") && tRecallGate(K.tt, K.other, "перекол", "стак на " + K.tt.site, tick, K.tt.phase === "execute" ? 2.3 : 2.05, { emergency: K.tt.phase === "execute" && deathsHere >= 2 })){
      K.tt.rebound = true;
      logEvent("IGL: на "+K.tt.site+" стак (~"+Math.round(here)+"), перепривязка → "+K.other);
      // (v324) перекол говорится в войс — раньше был только в консоли, и в войсе потом звучало «бомба на B», хотя все шли на A
      voiceLog("T", "reb"+K.other+"st"+roundNum, voiceSpeaker("T", null, K.site), "разворачиваемся на "+K.other+" (не "+K.tt.site+"): на "+K.tt.site+" их человек "+Math.round(here)+(deathsHere ? ", уже потеряли своих" : "")+" — идём на "+K.other+"!");
      // перекол не значит "сразу выход": группа переходит и выходит примерно по
      // исходному таймингу (минимум через 8с, чтобы успеть дойти)
      var exT = K.tt.execTick; intentProposeTeamPlan("T", "site", { tt: K.tt, site: K.other }); intentProposeTeamPlan("T", "phase", { tt: K.tt, phase: "setup", why: "tBrainSiteSwitch" }); K.tt.execTick = Math.max(tick + 8*TICK_HZ, exT - 8*TICK_HZ);
      return true; // со следующего тика мозг работает уже по новому сайту
    }
  }
  // (v282, владелец 14.10: матч 1, раунд 1, 3 на 1 — группа с бомбой у пустого A несла её через CT Spawn на B, где сидел
  // последний CT) на выходе с перевесом: до другого сайта носителю ближе и по знанию там пусто — ставим там, где стоим (PRO_PLAY: больше живых — пассивнее, тянуть время). Пороги — те же, что у перекола
  // (враг у сайта < 0,9 по карте, < 1,5 по свежей инфе); раз за раунд
  // (док 6, п.3: р3 3 на 3 — носитель в 213 от B и 1193 от A, по знанию на B 0,01, на A 0,94; правило требовало «нас больше» и не сработало,
  // носитель пошёл через карту на A) на выходе другой сайт берётся по знанию, а не по счёту: носителю туда ближе и врагов там по знанию меньше,
  // чем у нашего сайта; раз за раунд
  if((K.tt.phase === "execute" || K.tt.phase === "setup") && !K.tt._exReb && bomb.state === "carried" && bomb.carrier && bomb.carrier.alive && !carrierAtSite(K.tt)){
    var crE = bomb.carrier, dHe = polyLen(pathPts(crE.x, crE.y, SITES[K.tt.site].x, SITES[K.tt.site].y, crE.z)), dOe = polyLen(pathPts(crE.x, crE.y, SITES[K.other].x, SITES[K.other].y, crE.z));
    var kqO = typeof KnowledgeQuery !== "undefined" ? KnowledgeQuery.site("T", K.other) : null;
    var kqH = typeof KnowledgeQuery !== "undefined" ? KnowledgeQuery.site("T", K.tt.site) : null;
    var eOe = kqO ? kqO.estimate : intelEstimate("T", SITES[K.other].x, SITES[K.other].y, 400, 6*TICK_HZ);
    var bOe = kqO ? kqO.beliefCount : beliefCount("T", BZ.siteNear[K.other]||[]);
    var bHe = kqH ? kqH.beliefCount : beliefCount("T", BZ.siteNear[K.tt.site]||[]);
    var onOtherNear = (K.tt.phase === "execute" ? dOe < dHe : (dOe < 320 && dHe > 650));
    var crO = kqO || siteAssess("T", K.other);
    if(onOtherNear && bOe < 0.9 && bOe < bHe && eOe.n < 1.5 && crO.level === "empty" && !tSiteTaking(K.tt) && tRecallGate(K.tt, K.other, "перекол на выходе", "другой сайт пуст, носителю ближе", tick, crO.confirmed ? 3.3 : 2.1)){
      K.tt._exReb = true;
      voiceLog("T", "exreb"+K.other+roundNum, voiceSpeaker("T", crE && crE.id, SITES[K.other]), K.other+" свободный, бомба уже рядом — ставим на "+K.other+"!");
      logEvent("IGL: на выходе перекол → "+K.other+" (носителю ближе, там пусто)");
      intentProposeTeamPlan("T", "site", { tt: K.tt, site: K.other }); K.tt.execStart = tick;
      return true;
    }
  }
  // (v355, владелец: «zont1x чекнул Market, Window, Short, B Site, Bench, Car — пусто, но перекола нет», 4 на 1 стояли у A)
  // (v490) другой сайт «вероятно пуст» — все живые CT недавно замечены в другом месте (siteAssess, 150; было: 2+ / 6 прочеканных зон), и носи-
  // успевает дойти и поставить: идём туда. Повод — либо CT по знанию у нашего сайта, либо носитель ближе к другому. Раз за раунд
  if(!K.tt._clrReb && !K.tt.rebound && bomb.state === "carried" && bomb.carrier && bomb.carrier.alive && !carrierAtSite(K.tt) && aliveCount("T") >= 2){
    var So = SITES[K.other];
    var qO2 = typeof KnowledgeQuery !== "undefined" ? KnowledgeQuery.site("T", K.other) : null;
    var qH2 = typeof KnowledgeQuery !== "undefined" ? KnowledgeQuery.site("T", K.tt.site) : null;
    var CR = qO2 || siteAssess("T", K.other);   // (v490) «вероятно пуст» — все живые CT недавно замечены в другом месте
    if(CR.level === "empty"){
      var crC = bomb.carrier, dHc = polyLen(pathPts(crC.x, crC.y, K.site.x, K.site.y, crC.z)), dOc = polyLen(pathPts(crC.x, crC.y, So.x, So.y, crC.z));
      var bO = qO2 ? qO2.beliefCount : beliefCount("T", BZ.siteNear[K.other]||[]);
      var bH = qH2 ? qH2.beliefCount : beliefCount("T", BZ.siteNear[K.tt.site]||[]);
      // (v432, М167, м1 Mirage р10: в 1:06 «B прочекали — пусто», хотя T знали — karrigan на B, 6 с назад убил там donk) пусто — по знанию
      // команды (beliefCount: гипотезы врагов с направлением хода, уже со смертью своего), и другой сайт по знанию не полнее нашего: у него
      // меньше ждём врагов, или столько же, а носителю туда ближе. Было: «меньше одного врага» (0,69 < 0,9) и никого не видели и не слышали
      // за 6 с — знание о karrigan (0,69 на B против 0,57 на A) не учитывалось, и перекол уводил всех на сайт, где их ждали больше
      var allyClean = !!(CR.allyTook && CR.confirmed && CR.near === 0 && (CR.unknown || 0) === 0);
      if((CR.confirmed || allyClean || (tick - roundStartTick >= 24*TICK_HZ && CR.unknown === 0)) &&
         (bO < 0.9 || CR.confirmed || allyClean) &&
         (bO < bH || (bO <= bH && dOc < dHc - 250) || (allyClean && (K.tt.phase === "setup" || bH >= 0.6))) &&
         K.secLeft > evalTravel(crC, So, {padSec: PLANT_TICKS/TICK_HZ + 8}).sec &&
         !tSiteTaking(K.tt) &&
         tRecallGate(K.tt, K.other, "перекол", "другой сайт прочекан / вероятно пуст", tick, CR.confirmed ? 3.3 : (allyClean ? 2.2 : 1.75))){   // (22.11, Ж16) сайт берётся — доигрываем
        K.tt._clrReb = true; K.tt.rebound = true;
        if(CR.allyTook && K.lurker && (onSite(So, K.lurker.x, K.lurker.y) || DM.hypot(K.lurker.x - So.x, K.lurker.y - So.y) < 420)){
          K.tt._lurkR = {round: roundNum, on: false};
        }
        // (ответ владельца 2) подтверждённо пуст (позиции и подходы проверены / закрыты) — выход и плант сразу; только вероятно пуст (все CT
        // замечены в другом месте) — переколл, но занимать осторожно: сетап (занять и прочекать сайт), выход — по таймингу
        var conf = CR.confirmed;
        voiceLog("T", "clrreb"+K.other+roundNum, voiceSpeaker("T", null, SITES[K.other]), "разворачиваемся с "+K.tt.site+" на "+K.other+": "+(conf ? K.other+" проверили — чисто, все туда, ставим!" : "на "+K.other+" похоже пусто — смещаемся и аккуратно проверяем углы"));
        logEvent("IGL: "+K.other+(conf ? " прочекан и пуст" : " вероятно пуст")+" — перекол → "+K.other);
        intentProposeTeamPlan("T", "site", { tt: K.tt, site: K.other }); K.site = SITES[K.tt.site];
        if(conf){ intentProposeTeamPlan("T", "execute", { tt: K.tt, why: "tBrainSiteSwitch", opts: { action: { kind: "siteSwitchFew" } } }); }
        else { intentProposeTeamPlan("T", "phase", { tt: K.tt, phase: "setup", why: "tBrainSiteSwitch" }); K.tt.execTick = tick + 4*TICK_HZ; }
        return true;
      }
    }
  }
  if(tIglReplan(K.tt, K.site, K.other, K.secLeft)) return true;
}

// часть tBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 213–263 исходного tBrain
function tBrainMidTake(K){
  var MT = MAP.tactics.plays.midTake;
  if(MT && K.tt.phase === "setup" && !K.tt.midTaken && aliveCount("T") >= 4 && tick - roundStartTick > 8*TICK_HZ){
    var midKill = teamIntel.T.sig.filter(function(sg){ return sg.type === "kill" && tick - sg.tick < 3*TICK_HZ && sg.role === "mid"; })[0];
    if(midKill){
      K.tt.midTaken = tick;
      var tsM = bots.filter(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker" && !(bomb.state === "carried" && bomb.carrier === b); });
      var mp = zonePoint(MT.mid) || GEO.ctMid;
      tsM.sort(function(a, b2){ return DM.hypot(a.x-mp.x, a.y-mp.y) - DM.hypot(b2.x-mp.x, b2.y-mp.y); });
      var fl2 = tsM.slice(0, 2);
      fl2.forEach(function(b){ b._midFlank = {round:roundNum, site:K.tt.site, epoch:K.tt.planEpoch}; intentDropRoute(b, true, { resetOnly: true });
        intentProposeRoute(b, MT.route, "midct"+roundNum); });
      K.tt.execTick = Math.max(tick + 18*TICK_HZ, Math.min(K.tt.execTick, tick + 30*TICK_HZ));
      voiceLog("T", "midtake", midKill.by, "мид наш! "+fl2.map(function(b){ return b.id; }).join(" и ")+" — через "+MT.via+", "+K.tt.site+" с двух сторон");
      logEvent("IGL: мид взят — заход на "+K.tt.site+" с двух сторон (через "+MT.via+")");
    }
  }
  // (v321, М11, отметка владельца) CT осталось мало (по киллфиду знают все) и нас больше — не ждём тайминга сбора:
  // заходим сразу, на тот сайт, где по нашей инфе CT нет (было: бомба ждала сбора 2 против 1 на 67-й с)
  // (v356, владелец: «4 на 1, бомба в толпе на T Ramp, не выходят на A, чего-то ждут») раньше — раз за раунд: после перекола
  // (снова сетап) правило уже не срабатывало. Теперь и повторно, если сетап затянулся за назначенное время выхода
  if(K.tt.phase === "setup" && !K.tt._pendingExec && !K.tt._fastGo && (!K.tt.fewGo || tick > (K.tt.execTick||0))){
    var aCT = aliveCount("CT"); K.aT = aliveCount("T");
    if(aCT <= 2 && K.aT > aCT){
      var seenHere = intelEstimate("T", K.site.x, K.site.y, 600, 8*TICK_HZ).seen, seenOther = intelEstimate("T", SITES[K.other].x, SITES[K.other].y, 600, 8*TICK_HZ).seen;
      var wasSite = K.tt.site;
      if(seenHere > 0 && seenOther === 0 && !tSiteTaking(K.tt) && tRecallGate(K.tt, K.other, "добивание", "последних видели у своего сайта", tick, 2.5, { emergency: true })){
        intentProposeTeamPlan("T", "site", { tt: K.tt, site: K.other });   // (22.11, Ж16) последних видели у нас, но сайт берётся — добиваем здесь
        K.site = SITES[K.tt.site]; K.g = GEO[K.tt.site]; K.other = K.tt.site === "A" ? "B" : "A";
      }
      var curSite = K.tt.site;
      K.tt.fewGo = true;
      tFastGo(K.tt, { kind: "few", curSite: curSite, wasSite: wasSite, aCT: aCT }, "tBrainMidTake");
    }
  }
  // (v381, М132) читаем расстановку CT по увиденному: новая картина — в войс (кто увидел — тот и говорит, команда понимает остальное)
  if(K.tt.phase === "setup" && tick % 16 === 0){
    var SRd = typeof KnowledgeQuery !== "undefined" ? KnowledgeQuery.setup("T") : knowSetupRead("T");
    var prevSr = K.tt.setupRead;
    var srChanged = SRd && SRd.n >= 2 && SRd.filtered && (
      !prevSr ||
      SRd.n > prevSr.n ||
      (SRd.top && prevSr.top && SRd.top[0] !== prevSr.top[0]) ||
      Math.abs(SRd.E.A - prevSr.E.A) >= 0.25 ||
      Math.abs(SRd.E.B - prevSr.E.B) >= 0.25
    );
    if(srChanged){
      K.tt.setupRead = SRd;
      var sk = ["A","mid","B"].filter(function(r){ return SRd.seen[r]; }).map(function(r){ return (r === "mid" ? "на миду " : "на " + r + " ") + SRd.seen[r]; }).join(", ");
      voiceLog("T", "setup" + roundNum + "_" + (SRd.top[0] || "") + "_" + SRd.n, voiceSpeaker("T"), sk + " — похоже играют " + SRd.top[0] + (SRd.E.A >= SRd.E.B + 0.65 ? ", на A плотнее" : SRd.E.B >= SRd.E.A + 0.65 ? ", на B плотнее" : ""));
    }
  }
  // раздел 12: проба увидела на нашем сайте ровно одного, и по карте там больше
  // никого — "там соло, заходим" (не ждём тайминга)
  if(K.tt.phase === "setup" && tick - roundStartTick > (28)*TICK_HZ && !K.tt.soloGo && !(hashRand(roundNum*577 + matchNum*41 + 3) < 0.5)){
    var eS = intelEstimate("T", K.site.x, K.site.y, 420, 5*TICK_HZ);
    var aliveT2 = aliveCount("T");
    // (v381, М132) или по расстановке: на нашем сайте видели одного, и по увиденному в других районах там больше одного не ждут
    var srS = K.tt.setupRead && tick - roundStartTick <= 40*TICK_HZ ? K.tt.setupRead.E[K.tt.site] : null;
    if(eS.seen === 1 && (beliefCount("T", BZ.siteNear[K.tt.site]||[]) < 1.4 || srS != null && srS <= 1.2) && aliveT2 >= 4 && iglReads(K.tt, "so")){
      K.tt.soloGo = true; tFastGo(K.tt, { kind: "solo", site: K.tt.site }, "tBrainMidTake");
    }
  }
}

// часть tBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 268–300 исходного tBrain; true — выйти из мозга
function tBrainTeam(K){
  K.ts.forEach(function(b){ if(b.post && b.post.tag === "plantspot" && !b.planting && !(bomb.state === "carried" && bomb.carrier === b)) intentReleaseTask(b); });
  // ---- сейв T: раунд безнадёжен — сохранить оружие на следующий ----
  // Раньше последний T всегда шёл ставить, даже 1 против 4 за 15с до конца.
  // Про в такой ситуации прячется: винтовка на следующий раунд дороже
  // почти невозможного раунда. Не сейвят, если носитель уже на сайте (успеет
  // поставить) или сохранять нечего (пистолеты).
  if(bomb.state !== "planted" && !K.tt.saving && K.ts.length){
    var aC = aliveCount("CT"); K.aT = K.ts.length;
    var pcS = K.tt.plantGo !== roundNum+":"+K.aT+"v"+aC && tSaveWant(K.ts, K.aT, aC, K.secLeft, K.site) ? tPlantChance(K.ts, K.secLeft) : false;
    if(pcS){ K.tt.plantGo = roundNum+":"+K.aT+"v"+aC; if(pcS !== K.tt.site && tRecallOk(K.tt, pcS, "плант на другом сайте", "концовка")) intentProposeTeamPlan("T", "site", { tt: K.tt, site: pcS }); voiceLog("T", "tplgo"+roundNum, K.ts[0].id, pcS+" пустой — успеваем поставить, идём"); }   // (п.10, ответ 6А) реальный плант — не сейв
    else if(pcS === null && K.tt.plantGo !== roundNum+":"+K.aT+"v"+aC){
      K.tt.saving = tick; K.tt.saveSit = K.aT+"v"+aC; saveCancelTrades("T");
      logEvent("T: сейв — "+K.aT+"v"+aC+", "+Math.round(K.secLeft)+"с — сохраняем оружие");
      voiceLog("T", "tsave", K.ts[0].id, K.aT === 1 ? "я один против "+aC+" — сейвлю" : "двое на "+aC+", мало времени — сейв");
    }
  }
  // (35) T: двое против 4+, мало времени — снайпер сохраняет AWP, второй пробует
  // (v519, пак 09.11 п.22; А-15: «один тер уходит на сейв, а второй один выходит — либо оба сейвят, либо оба выходят») отдельное правило «двое против
  // 4+, < 45 с — снайпер сейвит AWP, второй пробует» убрано: сейв — решение команды (tSaveWant ниже, по доле про для расклада 2 на N)

  // (Т5-P1, F1) пересмотр сейва исполняется один раз наверху в tBrainExecGo (K.tt.saving)
}

// часть tBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 305–355 исходного tBrain
function tBrainBomb(K){
  if(bomb.state === "carried" && !DEMOV.on && K.tt.phase === "setup" && !K.tt.saving && K.ts.length >= 3 && K.secLeft > 42 && K.tt._tacDropDone !== roundNum && K.tt.execTick && (K.tt.execTick - tick > 16*TICK_HZ)){
    var suitCtd = typeof c4Suitability === "function" ? c4Suitability(bomb.carrier, K.tt, K.ts) : null;
    var tacCtx = (K.tac && (K.tac.style === "default" || K.tac.style === "fake" || (K.tt.defUntil && tick < K.tt.defUntil - 6*TICK_HZ))) || !!(suitCtd && suitCtd.avoid);
    var cTd = tacCtx ? bomb.carrier : null;
    if(cTd && cTd.alive && cTd.team === "T" && !cTd.planting && !cTd._sawEnemy && !(cTd._hurtT && tick - cTd._hurtT < 4*TICK_HZ) &&
       tick - roundStartTick >= 4*TICK_HZ && DM.hypot(cTd.x - T_SPAWN.x, cTd.y - T_SPAWN.y) >= 150 &&
       (!SITES.A || DM.hypot(cTd.x - SITES.A.x, cTd.y - SITES.A.y) >= 480) && (!SITES.B || DM.hypot(cTd.x - SITES.B.x, cTd.y - SITES.B.y) >= 480) &&
       navAt(cTd.baseX, cTd.baseY, cTd.z) && !inFire(cTd.baseX, cTd.baseY, cTd.z)){
      var czTd = bzOf(cTd.baseX, cTd.baseY), BLtd = kvLast("T"), enemyCloseTd = false;
      for(var etd in BLtd){
        var qtd = BLtd[etd];
        if(qtd && tick - qtd.tick <= 10*TICK_HZ && bots.some(function(o){ return o.id === etd && o.alive; }) && DM.hypot(qtd.x - cTd.x, qtd.y - cTd.y) < 650){ enemyCloseTd = true; break; }
      }
      var hiddenTd = [GEO.ctMid, SITES.A, SITES.B].filter(Boolean).every(function(ref){
        return !hasLOS(cTd.baseX, cTd.baseY, ref.x, ref.y, cTd.z, ref.z);
      });
      if(czTd >= 0 && beliefZoneKnown("T", czTd) < 0.08 && !enemyCloseTd && hiddenTd && typeof tacticalDropBomb === "function"){
        var dropWhy = (suitCtd && suitCtd.avoid) ? "оставляю основной группе" : K.tac.style === "fake" ? "под фейк и сбор инфы" : (K.tac.style === "default" ? "под дефолт — играем карту" : "сбор информации в сетапе");
        if(tacticalDropBomb(cTd, dropWhy)) K.tt._tacDropDone = roundNum;
      }
    }
  }
  if(bomb.state !== "dropped"){ K.tt.fetchId = null; K.tt.fetchCover = null; K.ts.forEach(function(b){ if(b.post && (b.post.tag === "fetch" || b.post.tag === "fetchCover")) intentReleaseTask(b); }); }
  // (док 6, п.18: р12 donk в 0:10,8 пошёл за бомбой — до неё 12,2 с, потом до A ещё 1597 ед.: поставить было невозможно) за бомбой идут, только
  // если успеть: дойти до бомбы, донести до ближнего сайта и поставить до конца раунда (бег — SPEED). Не успеть — бомбу не поднимают
  K.fetchOk = function(b){ var Bk = bomb._toSite || (bomb._toSite = {});
    var key = Math.round(bomb.x)+","+Math.round(bomb.y); if(Bk.k !== key){ Bk.k = key; Bk.d = Math.min(polyLen(pathPts(bomb.x, bomb.y, SITES.A.x, SITES.A.y, bomb.z)), polyLen(pathPts(bomb.x, bomb.y, SITES.B.x, SITES.B.y, bomb.z))); }
    return evalTravel(b, bomb, {targetZ: bomb.z}).sec + Bk.d/Math.max(1, SPEED*weaponSpeedMul(b)) + PLANT_TICKS/TICK_HZ <= K.secLeft; };
  if(bomb.state === "dropped" && !K.ts.some(K.fetchOk)){ if(K.tt.fetchId){ K.tt.fetchId = null; K.tt.fetchCover = null; K.ts.forEach(function(b){ if(b.post && (b.post.tag === "fetch" || b.post.tag === "fetchCover")) intentReleaseTask(b); }); } }
  else if(bomb.state === "dropped"){
    var isTacDrop = !!(bomb.tacticalDrop && bomb.tacticalDrop.round === roundNum);
    var bombThreat = false;
    if(isTacDrop){
      var bzd = bzOf(bomb.x, bomb.y);
      if(bzd >= 0 && beliefZoneKnown("T", bzd) >= 0.12) bombThreat = true;
      if(!bombThreat){
        var BLb = kvLast("T");
        for(var ebd in BLb){
          var qbd = BLb[ebd];
          if(qbd && tick - qbd.tick <= 8*TICK_HZ && bots.some(function(o){ return o.id === ebd && o.alive; }) && DM.hypot(qbd.x - bomb.x, qbd.y - bomb.y) < 750){ bombThreat = true; break; }
        }
      }
      var needPickup = !!(K.tt.phase !== "setup" || K.tt.rebound || K.tt._cont || K.tt._fastGo || K.tt.fewGo || K.tt.soloGo || K.tt.saving || K.ts.length <= 2 || K.secLeft < 42 || bombThreat || (K.tt.defUntil && tick >= K.tt.defUntil - 5*TICK_HZ));
      if(!needPickup && K.tt.execTick){
        var tdKey = roundNum + "|" + (K.tt.site || "") + "|" + Math.round(bomb.x) + "," + Math.round(bomb.y);
        var tdC = bomb._tdEta;
        if(!tdC || tdC.k !== tdKey || tick - tdC.t >= 16 || tick < tdC.t){
          var minPickSec = Infinity;
          var isFakeAvoid = function(ob){ return !!(K.tt.tac && K.tt.tac.style === "fake" && K.tt.fakeOn && K.tt.phase === "setup" && (ob.tRole === "support" || ob.tRole === "lurker")); };
          K.ts.forEach(function(o){
            if((typeof c4Suitability === "function" ? c4Suitability(o, K.tt, K.ts).avoid : (o.tRole === "lurker" && K.ts.length > 2)) || isFakeAvoid(o)) return;
            minPickSec = Math.min(minPickSec, evalTravel(o, bomb, {targetZ: bomb.z}).sec);
          });
          if(!isFinite(minPickSec)) minPickSec = 6;
          var stPtD = K.tt.site && SITES[K.tt.site], delSec = 0;
          if(stPtD){
            var delKey = (K.tt.site || "") + "|" + Math.round(bomb.x) + "," + Math.round(bomb.y);
            var delC = bomb._tdSiteDel;
            if(!delC || delC.k !== delKey){
              var delPts = pathPts(bomb.x, bomb.y, stPtD.x, stPtD.y, bomb.z);
              delSec = delPts.length ? polyLen(delPts) / Math.max(1, SPEED) : 0;
              bomb._tdSiteDel = { k: delKey, sec: delSec };
            } else {
              delSec = delC.sec;
            }
          }
          tdC = bomb._tdEta = { k: tdKey, t: tick, needSec: Math.max(14, minPickSec + delSec + 8) };
        }
        if((K.tt.execTick - tick) / TICK_HZ <= tdC.needSec) needPickup = true;
      }
      if(!needPickup){
        K.tt.fetchId = null; K.tt.fetchCover = null;
        K.ts.forEach(function(b){ if(b.post && (b.post.tag === "fetch" || b.post.tag === "fetchCover")) intentReleaseTask(b); });
        return;
      }
    }
    var bd = Infinity;
    // кто пошёл за бомбой — тот и идёт, пока жив (раньше каждый тик выбирался
    // ближайший, и двое попеременно получали то "за бомбой", то свою точку)
    var prevF = K.tt.fetchId && K.ts.filter(function(b){ return b.id === K.tt.fetchId; })[0];
    var isFakeRoleB = function(ob){ return !!(K.tt.tac && K.tt.tac.style === "fake" && K.tt.fakeOn && K.tt.phase === "setup" && (ob.tRole === "support" || ob.tRole === "lurker")); };
    var hasMainCand = K.ts.some(function(o){ return K.fetchOk(o) && !isFakeRoleB(o) && !(typeof c4Suitability === "function" && c4Suitability(o, K.tt, K.ts).avoid); });
    if(prevF && hasMainCand && (isFakeRoleB(prevF) || (typeof c4Suitability === "function" && c4Suitability(prevF, K.tt, K.ts).avoid))){
      if(prevF.post && prevF.post.tag === "fetch") intentReleaseTask(prevF);
      K.tt.fetchId = null; prevF = null;
    }
    if(prevF){ bd = -1; K.fetcher = prevF;
      var FC0 = K.tt.fetchCover, cv0 = FC0 && FC0.id && FC0.round === roundNum ? K.ts.filter(function(o){ return o.id === FC0.id; })[0] : null;
      if(cv0 && !(typeof c4Suitability === "function" ? c4Suitability(cv0, K.tt, K.ts).avoid : cv0.tRole === "lurker") && DM.hypot(cv0.x-FC0.pt.x, cv0.y-FC0.pt.y) < 60 && DM.hypot(prevF.x-bomb.x, prevF.y-bomb.y) > 350 &&
         DM.hypot(cv0.x-bomb.x, cv0.y-bomb.y) < DM.hypot(prevF.x-bomb.x, prevF.y-bomb.y)){
        K.fetcher = cv0; if(prevF.post && prevF.post.tag === "fetch") intentReleaseTask(prevF); }
    }
    K.ts.forEach(function(b){
      if(bd < 0 || !K.fetchOk(b)) return;
      var suitF = typeof c4Suitability === "function" ? c4Suitability(b, K.tt, K.ts) : { avoid: b.tRole === "lurker" && K.ts.length > 2, penalty: (b.tRole === "entry" || b.tRole === "awp") ? 250 : 0 };
      if(hasMainCand && suitF.avoid) return;
      var d = DM.hypot(b.baseX-bomb.x, b.baseY-bomb.y) + suitF.penalty;
      if(d < bd){ bd = d; K.fetcher = b; }
    });
    if(K.fetcher){ K.tt.fetchId = K.fetcher.id;
      // (v286, И26) сборщик бомбы — не проба: старая проба снимается (раньше проба на B каждые 6–9 с выдёргивала его от бомбы)
      if(K.fetcher._probe && K.fetcher._probe.round === roundNum){ lurkSetProbe(K.fetcher, null); taskSetProbeLock(K.fetcher, 0); }
      var safeTacFetch = isTacDrop && !bombThreat;
      if(safeTacFetch){
        K.tt.fetchCover = null;
        K.ts.forEach(function(b){ if(b.post && b.post.tag === "fetchCover") intentReleaseTask(b); });
        if(!intentProposeTask(K.fetcher, {x:bomb.x, y:bomb.y, z:bomb.z}, null, false, "fetch", { rejectAction: { kind: "fetchReject" } }).ok){ K.tt.fetchId = null; }
      } else {
        // (v269, пункт 2) за бомбой — не в одиночку: бомба лежит там, где убили носителя, — под тем же стрелком. У ботов 27 из
        // 159 смертей T «один» (нет своего в 350 px) были по дороге за бомбой; у про в одиночку гибнут 20 % T (у ботов 49 %),
        // а смерть рядом со своим разменивают в 27 % (у ботов 33 %). Ближайший к сборщику T (не лёркер, ≤ 500 px — как напарник
        // пробы) прикрывает: встаёт на линии сборщик→бомба в 150 px от бомбы (как напарник пробы) и смотрит туда же
        var FC = K.tt.fetchCover;
        var pickFetchCover = function(){
          return K.ts.filter(function(o){
            return o !== K.fetcher && o.alive && o.tRole !== "lurker" && !o.planting && !o._sawEnemy && !tradeGoing(o) &&
              DM.hypot(o.x-K.fetcher.x, o.y-K.fetcher.y) < 500 && taskCanSet(o, "fetchCover");
          }).sort(function(a, c){ return DM.hypot(a.x-K.fetcher.x, a.y-K.fetcher.y) - DM.hypot(c.x-K.fetcher.x, c.y-K.fetcher.y); })[0] || null;
        };
        if(!FC || FC.round !== roundNum || FC.fid !== K.fetcher.id || FC.bx !== bomb.x || FC.by !== bomb.y){
          var cand0 = pickFetchCover();
          var lnF = DM.hypot(K.fetcher.x-bomb.x, K.fetcher.y-bomb.y) || 1, backF = Math.min(150, lnF*0.6);
          FC = K.tt.fetchCover = {round: roundNum, fid: K.fetcher.id, bx: bomb.x, by: bomb.y, id: cand0 ? cand0.id : null,
            waitSince: tick, retryAt: 0,
            pt: walk({x: bomb.x + (K.fetcher.x-bomb.x)/lnF*backF, y: bomb.y + (K.fetcher.y-bomb.y)/lnF*backF})};
        }
        var cov = FC.id ? K.ts.filter(function(o){ return o.id === FC.id && o.alive; })[0] : null;
        // (D3, F3): если прикрывающий погиб/пропал — переназначаем нового свободного (после короткого КД); если занят или застрял > 4 с — снимаем липкое ожидание
        if(!cov && (!FC.retryAt || tick >= FC.retryAt)){
          var cand1 = pickFetchCover();
          if(cand1){ FC.id = cand1.id; FC.waitSince = tick; FC.retryAt = 0; cov = cand1; }
          else { FC.id = null; FC.retryAt = tick + 32; }
        }
        if(cov){
          var covDist = DM.hypot(cov.x-K.fetcher.x, cov.y-K.fetcher.y);
          if(cov._sawEnemy || tradeGoing(cov)){
            if(tick - (FC.waitSince || tick) > 4*TICK_HZ){ FC.id = null; FC.retryAt = tick + 32; cov = null; }
          } else if(covDist > 350 && tick - (FC.waitSince || tick) > 4*TICK_HZ){
            FC.id = null; FC.retryAt = tick + 32; cov = null;
          } else if(!taskCanSet(cov, "fetchCover")){
            FC.id = null; FC.retryAt = tick + 16; cov = null;
          } else {
            if(cov._probe && cov._probe.round === roundNum){ lurkSetProbe(cov, null); taskSetProbeLock(cov, 0); } // прикрывающий — тоже не проба
            if(intentProposeTask(cov, FC.pt, {x:bomb.x, y:bomb.y}, true, "fetchCover", {
              acceptAction: { kind: "fetchCoverAccept" },
              rejectAction: { kind: "fetchCoverReject", retryTicks: 16 }
            }).ok) taskSetProbeLock(cov, tick);
            else { FC.id = null; FC.retryAt = tick + 16; cov = null; }
          }
        }
        // к бомбе — когда прикрывающий рядом (350 px) или дедлайн ожидания снят; до того сборщик идёт к точке прикрытия
        var withCov = !cov || DM.hypot(cov.x-K.fetcher.x, cov.y-K.fetcher.y) <= 350;
        var rFt = intentProposeTask(K.fetcher, withCov ? {x:bomb.x, y:bomb.y, z:bomb.z} : FC.pt, withCov ? null : {x:bomb.x, y:bomb.y}, false, "fetch", { rejectAction: { kind: "fetchReject" } });
        if(!rFt.ok && rFt.why === "нет пути" && !withCov){ FC.id = null; if(!intentProposeTask(K.fetcher, {x:bomb.x, y:bomb.y, z:bomb.z}, null, false, "fetch", { rejectAction: { kind: "fetchReject" } }).ok) K.tt.fetchId = null; }
      }
    }
  }
}
function tResetMidFlank(bot){ bot._midFlank = null; }
