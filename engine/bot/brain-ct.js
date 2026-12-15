// [хозяева: ctBrain, ctBrainBombDown, ctBrainCall, ctBrainFlank, ctBrainRotate, ctBrainSave, ctPlanCommitDo] (v469, п.18 владельца 29.10, р8 м1: в войсе «ПЕРЕКОЛЛ A → B: бомба замечена (~2)», а бомбу никто не видел) сайт планта выведен
// исключением («никто у A не услышал писк — значит B», 220 knowPlant, plantGuess) — так и говорится, а не «замечена»
function ctPlantGuessOnly(){
  if(!bomb || bomb.state !== "planted") return false;
  var hasGuess = false, hasSure = false;
  for(var i = 0; i < bots.length; i++){
    var o = bots[i];
    if(o.team === "CT" && o.alive && o.know){
      if(o.know.plantGuess) hasGuess = true;
      if(o.know.plantSite && !o.know.plantGuess) hasSure = true;
    }
  }
  return hasGuess && !hasSure;
}
function ctPlanCommitDo(ct, kind, payload){
  if(!ct || !kind) return false;
  var p = payload || {};
  if(kind === "call"){
    if(p.clear){ ct.call = null; if(p.clearGo) ct.go = null; }
    else if(p.call){ ct.call = p.call; }
    return true;
  }
  if(kind === "playRetake"){
    ct.playRetake = p.value !== undefined ? p.value : null;
    return true;
  }
  if(kind === "save"){
    if(p.saving !== undefined) ct.saving = !!p.saving;
    if(p.preSave !== undefined) ct.preSave = !!p.preSave;
    if(p.econDamage !== undefined) ct.econDamage = !!p.econDamage;
    if(p.cancelTrades && typeof saveCancelTrades === "function") saveCancelTrades("CT");
    if(p.clearSaveSpots && Array.isArray(p.cts)) p.cts.forEach(function(b){ if(typeof retakeSetSaveSpot === "function") retakeSetSaveSpot(b, null); });
    return true;
  }
  if(kind === "hypMain"){
    if(p.switchSince != null) ct.hypSince = p.switchSince;
    ct.hypMain = p.hypMain;
    if(p.hypScore != null) ct.hypScore = p.hypScore;
    return true;
  }
  return false;
}
// (00_PLAN, аудит 4.2, 05.11) CT «у сайта» — по длине пути с его высотой, а не по прямой: за стеной или на другом этаже по
// прямой «рядом», а дойти — далеко; такой CT считался защитником, и на сайт не шли
// (22.11, Ж23-П4, разбор м271222 р6: karrigan слышал T на T Apps → Stove → B Apartments, на A давно тихо, но колла B и перетяжки не было
// до планта: T Apps не входит в зоны сайта B) звук «на подходе к сайту» — по пути: зона ближе по графу зон к этому сайту, чем к другому.
// Знание КОМАНДЫ (что сказали в войс): ветки «слышали здесь» за 5 с (то же окно, что у seen/heard колла)
var CT_SITE_D = null;
function ctSiteD(){ if(!CT_SITE_D || CT_SITE_D.n !== BZ.ids.length) CT_SITE_D = {n: BZ.ids.length, A: bzDist(BZ.siteZ.A || []), B: bzDist(BZ.siteZ.B || [])}; return CT_SITE_D; }
function ctHeardToward(k){
  var A = TEAMK.CT, K = A && A.know; if(!K || !K.enemies || !BZ.ids.length) return 0;
  var D = ctSiteD(), o = k === "A" ? "B" : "A", w = 0;
  bots.forEach(function(e){ if(!e.alive || e.team !== "T") return; var E = K.enemies[e.id]; if(!E || !E.hyps) return;
    E.hyps.forEach(function(h){ if(!h.heard || h.htick == null || tick - h.htick > 5*TICK_HZ || h.x == null) return;
      var z = bzOf(h.x, h.y); if(z >= 0 && D[k][z] < D[o][z]) w += h.weight || 0; }); });
  return w;
}
// живые T, о которых команда не знает, где они: «ушёл, куда — неизвестно» + свежие звуки на подходе к сайту k
function ctUnknownT(k){
  var A = TEAMK.CT, K = A && A.know, n = 0; if(!K || !K.enemies) return 0;
  bots.forEach(function(e){ if(!e.alive || e.team !== "T") return; var E = K.enemies[e.id]; if(!E || E.visible || !E.hyps) return;
    E.hyps.forEach(function(h){ if(h.type === "moved_unknown") n += h.weight || 0; }); });
  return n + ctHeardToward(k);
}
function ctNearSite(b, S, r){ return DM.hypot(b.x-S.x, b.y-S.y) < r && polyLen(pathPts(b.x, b.y, S.x, S.y, b.z)) < r; }
var CALL_WEAK = 0.5, CALL_WEAK_QUIET = 10;   // (v560) проектные числа: «слабый» колл, с тишины
function ctBrain(){
  // (Р3.2 команда) контекст мозга: общие для частей переменные (best, ct, cts, goOn, planted, planted0, res, secLeftCT)
  var K = {};
  K.ct = teamTac.CT;
  var ctsArr = []; for(var cti = 0; cti < bots.length; cti++){ if(bots[cti].team === "CT" && bots[cti].alive) ctsArr.push(bots[cti]); }
  K.cts = ctsArr;
  // ---- колл по сайтам: раздел 11 (инфа) + раздел 13 (карта вероятностей) ----
  // ПОВОД для колла — только реальная инфа: вижу/слышу/граната/носитель бомбы/
  // погиб опорник и сайт пустой. А "сколько их там" и "держать ли ещё колл" —
  // по карте вероятностей: CT на сайте, которые смотрят и никого не видят, сами
  // её "чистят" — и колл снимается, когда там вероятно уже пусто (раньше колл
  // висел 20с после последней инфы, и ротаторы стояли на пустом сайте).
  K.best = null, K.planted0 = bomb.state === "planted", K.res = {};
  // (v262, К5) бомбу выбили (носитель погиб, C4 лежит у тела) и кто-то из CT её видел — это знание всей
  // команды (сказали в войс): T придут её поднимать. Один держит бомбу взглядом с укрытия, а для колла
  // она — как замеченный носитель: колл и ротация идут на её сторону (раньше держали только без колла,
  // а колл при убитом носителе есть почти всегда — и никто не держал). Передача бомбы тиммейту — не выбитая.
  ctBrainBombDown(K);
  ctBrainCall(K);
  ctBrainRotate(K);
  // ---- фланг: "поджать в спину" ----
  // На подтверждённый выход (2+ T на сайте) один свободный CT — мидер или
  // роумер, которого не отправили на ротацию, — не бежит на сам сайт, а
  // заходит T за спину: через мид на их сторону карты → на подход T к сайту →
  // к входу на сайт, в спину заходящим. Раз за раунд, один игрок.
  K.secLeftCT = ROUND_TIME_SEC - (simTime - roundStartTime);
  if(K.ct.flank && !bots.some(function(o){ return o.id === K.ct.flank.id && o.alive; })) K.ct.flank.dead = true;
  // (v583a, Д2, владелец 17.11: р2 м302 — kyousuke получил фланг при колле «A», колл сменился на B, опорник B погиб — фланг не пересмотрен, «играю B»
  // только через 20 с) фланг — по колу и раскладу: колл сменил сайт, бомба стоит на другом сайте или флангер остался один — фланг отменяется
  // (дальше — обычные решения: ротация на колл, клатч)
  var flDeadT = typeof aliveCount === "function" && aliveCount("T") === 0;
  var flDef = K.cts.some(function(o){ return o.defusing; });
  if(K.ct.flank && !K.ct.flank.dead){ var fWhy = K.cts.length <= 1 ? "остался один" : flDeadT ? "все T мертвы" : (K.ct.call && K.ct.call.site !== K.ct.flank.site) ? "колл сменился на " + K.ct.call.site :
      (K.planted0 && (!ctBombSite() || ctBombSite() !== K.ct.flank.site || K.ct.flank.stage === 0 || flDef)) ? "бомба поставлена" : null;   // (изоляция) сайт — по знанию CT
    if(fWhy){
      var fb = bots.find(function(o){ return o.id === K.ct.flank.id; });
      if(fb && fb.post && /^flank\d$/.test(fb.post.tag)) intentReleaseTask(fb);
      K.ct.flank.dead = true; voiceLog("CT", "flankoff", K.ct.flank.id, "фланг отменяю — " + fWhy);
    } }
  ctBrainFlank(K);
  K.planted = bomb.state === "planted";
  // сейв: ретейк безнадёжен (сильно меньше людей или не успеть дойти+дефузнуть) —
  // CT не идут умирать, а сохраняют оружие на следующий раунд
  // (v469, п.16 владельца 29.10, снимок м1 р6 т36243: m0NESY бежал на ретейк за 2,6 с до взрыва — не добежать, не то что дефузить) после
  // «сейв → ретейк» второй сейв запрещался (_noResave), даже когда время кончилось. «Не успеть дойти и снять» — новая инфа: сейв можно снова
  ctBrainSave(K);
  if(typeof teamInitiativeTick === "function") teamInitiativeTick("CT", K);
  ctBrainPlayers(K);
}

// часть ctBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 46–66 исходного ctBrain
function ctBrainBombDown(K){
  K.ct.bombDown = null;
  // (изоляция, 27.11; аудит Codex № 1–2) лежащая бомба — по знанию команды: её видел кто-то из CT (радар, датчик knowTeamLook) — место и
  // время; подняли за стеной — знание остаётся, пока кто-то не увидит место пустым. Раньше — по истине (мёртвый T у бомбы, точное место)
  var P = teamAgent("CT").know.bombPt, down = P && !P.gone && P.state === "dropped" && !(bomb && bomb.state === "planted");
  if(!down) K.ct.bombWatch = null;
  else {
    var bp = {x: P.x, y: P.y};
    if(K.ct.bombWatch && K.ct.bombWatch.id && !K.cts.some(function(o){ return o.id === K.ct.bombWatch.id; })) K.ct.bombWatch.id = null; // держащий погиб — знание остаётся
    if(!K.ct.bombWatch){
      // колл — от своего, кто сейчас видит это место (позиции своих и известная точка — не истина о бомбе)
      var seer = K.cts.filter(function(o){ return DM.hypot(o.x-bp.x, o.y-bp.y) <= KNOW.lookRange && inFov(o, bp.x, bp.y) && hasVision(o.x, o.y, bp.x, bp.y); })
        .sort(function(a, c){ return DM.hypot(a.x-bp.x, a.y-bp.y) - DM.hypot(c.x-bp.x, c.y-bp.y); })[0] || K.cts[0];
      K.ct.bombWatch = {id:null, pt:null};
      if(seer) voiceLog("CT", "bombw", seer.id, "бомба лежит "+calloutName(bp.x, bp.y).replace(/^на /, "")+", держим");
    }
    if(K.ct.bombWatch && !K.ct.bombWatch.id && K.cts.length >= 2){
      // держит ближайший к бомбе — с укрытия рядом с собой, откуда её видно (если он далеко — у бомбы)
      var bw = K.cts.slice().sort(function(a, c){ return DM.hypot(a.x-bp.x, a.y-bp.y) - DM.hypot(c.x-bp.x, c.y-bp.y); })[0];
      var bwNear = DM.hypot(bw.x-bp.x, bw.y-bp.y) < 450;
      var bwp = pickSpots("bombwatch"+Math.round(bp.x/30)+","+Math.round(bp.y/30)+(bwNear ? "" : "f"), bwNear ? {x:bw.x, y:bw.y} : bp, 2,
        {team: "CT", rMin:bwNear ? 0 : 150, rMax:bwNear ? 200 : 450, minGap:40, must:[bp], hideFrom:[GEO.A.tStage, GEO.B.tStage]})[0] || {x:bw.x, y:bw.y};
      K.ct.bombWatch.id = bw.id; K.ct.bombWatch.pt = bwp;
    }
    if(K.ct.bombWatch) K.ct.bombDown = bp;
  }
}

// часть ctBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 67–181 исходного ctBrain
function ctBrainCall(K){
  var bdSite = null;
  if(K.ct.bombDown && !(bomb && bomb.state === "planted")){
    var dBdA = DM.hypot(K.ct.bombDown.x - SITES.A.x, K.ct.bombDown.y - SITES.A.y);
    var dBdB = DM.hypot(K.ct.bombDown.x - SITES.B.x, K.ct.bombDown.y - SITES.B.y);
    if(Math.min(dBdA, dBdB) < 750) bdSite = dBdA <= dBdB ? "A" : "B";
  }
  ["A","B"].forEach(function(k){
    var est = intelEstimate("CT", SITES[k].x, SITES[k].y, 400, 5*64);
    // бомба у сайта / на подходе к нему (заметно ближе к нему, чем к другому). (v432, М167, м1 Mirage р11: sh1ro с бомбой видели в Connector,
    // потом на Mid, уже по пути на B, — CT до конца раунда держали A) где носитель — по знанию команды (knowEnemySpots: гипотезы с
    // направлением хода, со временем расходятся), а не точка, где его видели, на 5 с: точка у Connector считалась «бомба идёт на A»,
    // куда бы он ни шёл. Бомба выбита и лежит — где лежит. «Скорее всего» — больше половины веса гипотез
    var ko2 = k === "A" ? "B" : "A";
    var carS = K.ct.bombDown ? [{x:K.ct.bombDown.x, y:K.ct.bombDown.y, w:1}] : (teamIntel.CT.carrierId ? knowEnemySpots("CT", teamIntel.CT.carrierId) : []);
    var wHere = 0, wTo = 0;
    carS.forEach(function(q){ var dk = DM.hypot(q.x-SITES[k].x, q.y-SITES[k].y);
      if(dk < 400) wHere += q.w; else if(dk < 900 && dk + 250 < DM.hypot(q.x-SITES[ko2].x, q.y-SITES[ko2].y)) wTo += q.w; });
    var carrierHere = wHere > 0.5, carrierTo = !carrierHere && wHere + wTo > 0.5;
    // войс: "минус на A" — тиммейта убили у сайта за последние 8с
    var deathsHere = intelDeathsNear("CT", SITES[k].x, SITES[k].y, 450, 8*64);
    // слышали плант — T точно на этом сайте, и их там минимум двое
    var PH = teamIntel.CT.plantHeard, plantHere = PH && PH.site === k && tick - PH.tick < 5*TICK_HZ;
    var anchorRole = k==="A" ? "anchorA" : "anchorB";
    var anchorAlive = K.cts.some(function(b){ return b.tRole===anchorRole; });
    var holdingHere = K.cts.some(function(b){ return ctNearSite(b, SITES[k], 420); });
    // (v355, владелец: «колл сработал, хотя у него клатч» — 2 на 4, опорника B сняли, колл «B пустой» увёл NiKo с A, где были T) «сайт пустой» —
    // повод для колла только при 3+ живых CT: вдвоём / в одиночку сайт без опорника — не довод бросать свой
    var undefended = !anchorAlive && !holdingHere && !K.planted0 && K.cts.length >= 3;
    // повод для колла — СВЕЖЕЕ наблюдение (видели/слышали за окно), а не
    // "враг где-то тут по памяти": с единым хранилищем est.n постоянный, и колл
    // повторялся каждые 4с по одной и той же старой инфе
    var evN = (est.seen + est.heard);
    // (v151) раньше nadeHere использовалась ДО подсчёта (undefined → NaN): ev и
    // score сайта всегда были NaN, колл вечно висел на A, а B не мог его перебить
    var nadeHere = 0;
    // гранаты в первые ~18с — стандартный контроль карты (инсты, молотов на рампу),
    // про не читают их как выход; флешки — не довод (их кидают и в фейках)
    if(tick - roundStartTick > 18*TICK_HZ){
      (teamIntel.CT.nadeSeen||[]).forEach(function(q){ if(tick - q.tick > 6*TICK_HZ || q.type === "flash") return;
        if(DM.hypot(q.x-SITES[k].x, q.y-SITES[k].y) < 600 || DM.hypot(q.x-GEO[k].tEntry.x, q.y-GEO[k].tEntry.y) < 300 || DM.hypot(q.x-GEO[k].ctEntry.x, q.y-GEO[k].ctEntry.y) < 300)
          nadeHere += q.type === "flash" ? 0.5 : 1; });
    }
    // (22.11, Ж23-П4) слышали на подходе к сайту (по пути) — тоже наблюдение у этого сайта: один враг (вес веток «слышали»)
    var apprW = ctHeardToward(k);
    var ev = (apprW >= 0.5 ? 1 : 0) + evN + (carrierHere ? 1 : 0) + (carrierTo ? 0.5 : 0) + (undefended ? 1 : 0) + deathsHere + (plantHere ? 2 : 0) + (nadeHere >= 2 ? 1.2 : nadeHere * 0.4);
    var mass = beliefCount("CT", BZ.siteNear[k]||[]);
    // (11) чтение тактики по гранатам: 2+ гранаты T за 6с у сайта/его входов —
    // это выход (смоки на вход CT и кросс, молотов на опорника), даже если
    // самих T ещё не видели. Одна граната — только намёк (может быть фейк)
    // повод — не только реальный контакт РЯДОМ с сайтом, но и когда карта
    // вероятностей (по контакту где-то ещё, например засветили у КТ-спавна на
    // пути к Б) уже уверенно "верит", что враг у этого сайта — иначе колл на
    // такой заход никогда не появляется, пока враг физически не дойдёт до
    // самого сайта, и его встречает только штатный опорник в одиночку
    if(ev <= 0 && mass < 1.7) return;
    // бомбу видели у сайта — это выход, а не один игрок: минимум двое
    // (тактика 30.10, задание владельца: «CT реагируют на информацию, а не на сам факт гранаты; фейк не уводит всех») гранаты без увиденных /
    // услышанных T, смерти своего, бомбы — намёк, а не «выход ~3»: было 2,6 (две гранаты — и колл обходил терпение, уходили ротатор, роумер,
    // мидер). Теперь — один (проектное число; ротатор идёт после терпения); выход подтверждают шаги, контакт, бомба — тогда счёт растёт по ним
    // (тактика 30.10, задание владельца: «не смешивать отсутствие защитников CT с отсутствием T») «сайт пустой» (undefended) — некому
    // держать: повод заполнить сайт (pri ниже), но не знание о T — в счёт T не входит (было +1, и колл звучал «сайт пустой (~1)»)
    var cnt = Math.max(est.seen, est.heard ? 1 : 0, apprW >= 0.5 ? 1 : 0, (carrierHere||carrierTo) ? 2 : 0, plantHere ? 2 : 0, Math.min(3, deathsHere), Math.min(5, mass), nadeHere >= 2 ? 1 : 0);
    var score = ev + mass;
    // (22.11, Ж23, разбор м271222 р6: колл «A — двое» 40 с «свежий» каждый тик по догадке «носитель на T Ramp» — тишина его не снимала)
    // obs — новое НАБЛЮДЕНИЕ о T у сайта (видели / слышали / минус свой / плант / гранаты / бомба лежит на виду); догадка (вес гипотез,
    // носитель «скорее всего там», «некому держать») колл держит, но свежим его не делает
    var cidC = teamIntel.CT.carrierId, cRec = cidC && kvLast("CT")[cidC];
    var carrierConfirmed = !!(K.ct.bombDown && carrierHere) || !!(carrierHere && cRec && tick - cRec.tick < 4*TICK_HZ && DM.hypot(cRec.x - SITES[k].x, cRec.y - SITES[k].y) < 550);
    var obs = est.seen + est.heard > 0 || deathsHere > 0 || !!plantHere || nadeHere > 0 || !!(K.ct.bombDown && (carrierHere || carrierTo)) || apprW >= 0.5;
    K.res[k] = {site:k, score:score, ev:ev, count:cnt, est:est, carrier:carrierHere||carrierTo, bombConf:carrierConfirmed||!!plantHere, undefended:undefended, deaths:deathsHere, plant:plantHere, nades:nadeHere, obs:obs};
    if(obs){ if(!K.ct._obsT || K.ct._obsT.r !== roundNum) K.ct._obsT = {r: roundNum}; K.ct._obsT[k] = tick; }   // (Ж23-П4) когда у сайта было последнее наблюдение
    if(!K.best || score > K.best.score) K.best = K.res[k];
  });
  if(K.ct.call && K.best && K.best.site !== K.ct.call.site && !K.best.bombConf){
    var curResH = K.res[K.ct.call.site];
    if(curResH && K.best.score <= curResH.score + 0.65) K.best = curResH;
  }
  ctUpdateHypotheses(K);
  // (v262, К4) одна ротация — одно решение. Ротаторы уже бегут на сайт колла — другой сайт перебивает колл
  // только новой инфой о T: там свежо видели/слышали/убили нашего и T там БОЛЬШЕ, чем на нашем, или там
  // бомба / плант (проектное правило). «Сайт пустой» — не инфа о T: опорник мог сам уйти на ротацию.
  // Раньше колл скакал между A и B по разнице «счёта» в доли (A1 ↔ B1,1 за 16 тиков), и ротаторы
  // разворачивались туда-обратно.
  K.goOn = !!(K.ct.go && K.ct.call && K.ct.go.site === K.ct.call.site && K.cts.some(function(o){ return K.ct.go.ids[o.id]; }));
  if(K.goOn && K.best && K.best.site !== K.ct.go.site){
    var fresh = K.best.est.seen + K.best.est.heard > 0 || K.best.carrier || K.best.plant || K.best.deaths > 0 || K.best.nades >= 2;
    if(!(fresh && (K.best.carrier || K.best.plant || Math.round(K.best.count) > Math.round(K.ct.call.count)))) K.best = K.res[K.ct.go.site] || null;
  }
  // (Д2, владелец 05.11: «спамился колл отбой… все на B») остался один T до планта — колл снят на весь раунд (эндгейм 330: один на него), а не
  // ставится снова новой инфой на следующем тике (колл ↔ отбой каждый тик, «отбой» каждый раз шёл в войс)
  if(K.best && K.ct._lastTOff === roundNum && !K.planted0 && aliveCount("T") === 1) K.best = null;
  if(K.best){
    var isNew = !K.ct.call || K.ct.call.site !== K.best.site;
    if(isNew || K.best.count > K.ct.call.count + 0.4 || tick - K.ct.call.tick > 64){
      var prevSite = K.ct.call ? K.ct.call.site : null;   // (v321, М23) колл переходит на другой сайт — «переколл»
      var prevCnt = isNew ? 0 : K.ct.call.count, prevLogged = isNew ? 0 : (K.ct.call.logged || 0);
      intentProposeTeamPlan("CT", "call", { ct: K.ct, call: {logged: prevLogged, site:K.best.site, count:K.best.count, tick:tick, evTick:(isNew || K.best.obs) ? tick : (K.ct.call.evTick || K.ct.call.tick), since:(!isNew && K.ct.call.since) || tick, sinceSite:K.best.site, undefended:K.best.undefended, bombSeen: !!K.best.bombConf, seen: K.best.est ? K.best.est.seen : 0, nades: K.best.nades || 0} });
      var how = K.best.plant ? "слышно плант" : (K.best.nades >= 2 && !K.best.est.seen) ? "гранаты на "+K.best.site+" — выход" : K.best.undefended ? "некому держать — опорник погиб" : K.best.carrier ? (K.ct.bombDown ? "бомба выбита, лежит там" : ctPlantGuessOnly() ? "плант не слышали на "+(K.best.site === "A" ? "B" : "A")+" — значит "+K.best.site : "бомба замечена") : K.best.deaths ? "минус на сайте" : (K.best.est.seen ? "вижу "+K.best.est.seen : K.best.est.heard ? "слышу" : "по инфе");
      var n1 = Math.max(1, Math.round(K.best.count));
      // в войс — только новый колл или когда их стало БОЛЬШЕ, чем уже говорили
      // (повтор колла) колл снялся и через пару секунд поднялся снова по той же
      // инфе — раньше в войс шёл тот же текст ещё раз. Повторяем, только если их
      // стало больше или прошло 15с
      var CM = K.ct._callMem || (K.ct._callMem = {}), cm = CM[K.best.site];
      var dup = cm && n1 <= cm.n && tick - cm.tick < 15*TICK_HZ;
      // (v381, М130, владелец 16.10: «при сейве идут коллы ПЕРЕКОЛЛ B → A: минус на сайте (~1)») команда сейвит — коллов сайта нет
      if((isNew || n1 > prevLogged) && !dup && !K.ct.saving){ K.ct.call.logged = n1; CM[K.best.site] = {n:n1, tick:tick};
        // о T ничего не знаем (только «некому держать») — так и говорят, без «T на … (~1)»
        var noT = K.best.count < 0.5;
        var spkCt = voiceSpeaker("CT", null, SITES[K.best.site]);
        if(isNew && prevSite && prevSite !== K.best.site) intelCallLog("CT", "recall"+prevSite+"_"+K.best.site+"_"+roundNum+"_"+Math.floor(tick/(8*TICK_HZ)), "меняем на "+K.best.site+", не "+prevSite+": "+how+(noT ? "" : " (~"+n1+")"), spkCt, "recall");
        else intelCallLog("CT", "site"+K.best.site+n1+"_"+roundNum, noT ? K.best.site+": "+how+", врагов не видно" : K.best.site+" — "+(["", "один", "двое", "трое", "четверо", "все"][Math.min(5, n1)])+", "+how, spkCt, "plan"); }
      else if(dup) K.ct.call.logged = Math.max(K.ct.call.logged||0, cm.n);
    } else { if(K.best.obs) K.ct.call.evTick = tick; K.ct.call.undefended = K.best.undefended; if(K.best.carrier || K.best.plant) K.ct.call.bombSeen = true; }
  } else if(K.ct.call){
    // новой инфы нет — оценка "сколько там" только тает вместе с картой
    K.ct.call.count = Math.min(K.ct.call.count, beliefCount("CT", BZ.siteNear[K.ct.call.site]||[]) + 0.3);
  }
  // (00_PLAN п.11, 05.11: колл A держался, когда последний T с бомбой ушёл в мид — опорник B 15 с бежал ротацией) новая инфа снимает колл,
  // под который ушла ротация: все живые T замечены командой за SITE_SEEN_SEC далеко от сайта колла (siteAssess «empty» — та же оценка, что у T)
  // (ответ 6Б) остался один T до планта, нас двое и больше — это эндгейм (endgame: один на него, остальные держат линии), а не ротация под колл
  var lastT = !K.planted0 && aliveCount("T") === 1 && K.cts.length >= 2;
  var bombDownOnCall = !!(bdSite && K.ct.call && bdSite === K.ct.call.site);
  if(K.ct.call && (lastT || (!K.planted0 && !bombDownOnCall && siteAssess("CT", K.ct.call.site).level === "empty"))){
    // в войс — раз за раунд на сайт и причину (ключ войса раньше был с тиком — повтор не гасился)
    var offK = K.ct.call.site + (lastT ? "L" : "E"), OS = K.ct._offSaid || (K.ct._offSaid = {});
    if(OS[offK] !== roundNum){ OS[offK] = roundNum; intelCallLog("CT", "calloffK"+offK+"_"+roundNum, (lastT && bombDownOnCall) ? ("остался последний — бомба лежит на "+K.ct.call.site+", держим её") : ("на "+K.ct.call.site+" отбой — "+(lastT ? "остался последний, играем по нему" : "все враги замечены в другом месте")), voiceSpeaker("CT", null, SITES[K.ct.call.site]), "plan"); }
    if(lastT) K.ct._lastTOff = roundNum;
    intentProposeTeamPlan("CT", "call", { ct: K.ct, clear: true, clearGo: true });
  }
}

// (D4 §6.9) Многогипотезная оценка ситуации CT строго по легальным наблюдениям (без чтения teamTac.T)
// и anti-ping-pong гистерезис смены ведущей гипотезы
function ctUpdateHypotheses(K){
  if(!K || !K.ct) return null;
  var rA = K.res.A || {score:0, ev:0, est:{seen:0, heard:0}, nades:0, deaths:0, plant:false, carrier:false, undefended:false};
  var rB = K.res.B || {score:0, ev:0, est:{seen:0, heard:0}, nades:0, deaths:0, plant:false, carrier:false, undefended:false};
  var midMass = typeof beliefMass === "function" && BZ && BZ.midZ ? beliefMass("CT", BZ.midZ) : 0;
  var OT = K.ct._obsT && K.ct._obsT.r === roundNum ? K.ct._obsT : {};
  var fakePrior = typeof oppMemRate === "function" ? oppMemRate("CT", "fake_pattern") : {rate:0.5, conf:0};
  var scores = {};
  var hardEvent = false;
  ["A", "B"].forEach(function(k){
    var o = k === "A" ? "B" : "A";
    var R = k === "A" ? rA : rB, RO = k === "A" ? rB : rA;
    var unkn = typeof ctUnknownT === "function" ? ctUnknownT(k) : 0;
    var lastObs = OT[k] != null ? OT[k] : -1e9;
    var quietTicks = lastObs > roundStartTick ? (tick - lastObs) : 1e9;
    var seen = (R.est && R.est.seen) || 0, heard = (R.est && R.est.heard) || 0;
    if(R.carrier || R.plant || R.undefended) hardEvent = true;

    scores["pressure" + k] = (R.ev > 0 ? Math.min(1.5, R.ev * 0.45) : 0) + (seen === 1 && !R.carrier ? 0.35 : 0);
    scores["wave1Hit" + k] = (seen >= 2 ? 1.8 : 0) + (R.plant ? 2.4 : 0) + (R.carrier ? 1.4 : 0) + ((R.nades >= 2 && (seen >= 1 || heard >= 1 || R.deaths >= 1)) ? 1.4 : 0);
    scores["wave1PauseWave2" + k] = (!R.plant && !R.carrier && seen === 0 && quietTicks >= 3*TICK_HZ && quietTicks <= 11*TICK_HZ && unkn >= 1.6 && (RO.ev < 1 || R.nades >= 1))
      ? (1.1 + Math.min(0.8, unkn * 0.25)) : 0;
    scores["fakePivot" + k] = (!R.plant && !R.carrier && seen <= 1 && R.nades >= 1 && (RO.ev >= 0.8 || midMass >= 0.75 || (fakePrior.conf > 0.2 && fakePrior.rate > 0.55)) && unkn >= 1.5)
      ? (1.05 + (RO.ev > 0 ? 0.5 : 0) + (fakePrior.conf * Math.max(0, fakePrior.rate - 0.4))) : 0;
    scores["splitAttack" + k] = (R.ev >= 1 && midMass >= 0.85) ? (0.95 + Math.min(0.9, midMass * 0.45) + Math.min(0.6, R.ev * 0.2)) : 0;
    scores["anchorLoss" + k] = R.undefended ? 1.75 : (R.deaths > 0 && !K.cts.some(function(b){ return ctRoleRead(b) === "anchor" + k; }) ? 1.45 : 0);
  });
  var bestKey = null, bestSc = 0;
  Object.keys(scores).forEach(function(key){
    if(scores[key] > bestSc){ bestSc = scores[key]; bestKey = key; }
  });
  var prevKey = K.ct.hypRound === roundNum ? K.ct.hypMain : null;
  var prevSc = prevKey && scores[prevKey] != null ? scores[prevKey] : 0;
  var canSwitch = !prevKey || hardEvent || K.planted0 || (bestKey === prevKey) ||
    (bestSc > prevSc * 1.35 + 0.4 && tick - (K.ct.hypSince || 0) >= 2 * TICK_HZ);
  if(bestKey && canSwitch){
    if(bestKey !== prevKey){
      intentProposeTeamPlan("CT", "hypMain", { ct: K.ct, hypMain: bestKey, switchSince: tick, hypScore: +bestSc.toFixed(3) });
    } else {
      K.ct.hypScore = +bestSc.toFixed(3);
    }
  } else if(prevKey){
    K.ct.hypScore = +prevSc.toFixed(3);
  }
  K.ct.hypRound = roundNum;
  K.ct.hyps = scores;
  return K.ct.hyps;
}

// часть ctBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 182–326 исходного ctBrain
function ctBrainRotate(K){
  var bdSiteR = null;
  if(K.ct.bombDown && !(bomb && bomb.state === "planted")){
    var dRA = DM.hypot(K.ct.bombDown.x - SITES.A.x, K.ct.bombDown.y - SITES.A.y);
    var dRB = DM.hypot(K.ct.bombDown.x - SITES.B.x, K.ct.bombDown.y - SITES.B.y);
    if(Math.min(dRA, dRB) < 750) bdSiteR = dRA <= dRB ? "A" : "B";
  }
  if(K.ct.call){
    var quiet = tick - (K.ct.call.evTick||K.ct.call.tick);
    // (v441, док владельца 27.10, р6: убили лёркера в Palace и T в B Apps — через 6 с «отбой колла на B: там вероятно пусто», трое ушли на A)
    // «пусто» — и у сайта, и в зонах подхода к нему (соседние зоны сайта: T Apps у B): T, стоящие у входа, — не пустой сайт
    var nearZ = (BZ.siteNear[K.ct.call.site]||[]).slice(); nearZ.slice().forEach(function(z){ (BZ.nbr[z]||[]).forEach(function(n){ if(nearZ.indexOf(n) < 0) nearZ.push(n); }); });
    var massNow = beliefCount("CT", nearZ);
    var lkpHere = lkpNear("CT", SITES[K.ct.call.site].x, SITES[K.ct.call.site].y, 500);
    // (v262, К4) тишина — не новая инфа: колл, под который уже ушла ротация, тишиной не снимается
    // (раньше «давно тихо — по местам» разворачивал ротаторов на полпути и оставлял их на промежуточной точке)
    // (v560, В80, разбор владельца 11.11: «бомба на миду, в Коннекторе шаги и флешка, а CT ротируются на другой сайт» — колл B с весом 0,33
    // держался 33 с: под него ушла ротация, а тишина его не снимала) слабый колл (меньше CALL_WEAK врагов по знанию) — снимается тишиной и
    // когда под него уже идут: ротация по нему — догадка, а не инфа
    var weak = K.ct.call.count < CALL_WEAK && massNow < CALL_WEAK;
    if(!K.planted0 && bdSiteR !== K.ct.call.site && (!K.goOn || (weak && quiet > CALL_WEAK_QUIET*64)) && lkpHere === 0 && ((quiet > 6*64 && massNow < 0.6) || quiet > 18*64)){
      logEvent("CT: по "+K.ct.call.site+" давно тихо"+(massNow < 0.6 ? " и там вероятно пусто" : "")+" — по местам");
      intelCallLog("CT", "calloff"+K.ct.call.site+"_"+roundNum+"_"+Math.floor(tick/(8*TICK_HZ)), "на "+K.ct.call.site+" давно тихо"+(massNow < 0.6 ? ", похоже пусто" : "")+" — возвращаемся по позициям", voiceSpeaker("CT", null, SITES[K.ct.call.site]), "plan");   // (v321, М23)
      intentProposeTeamPlan("CT", "call", { ct: K.ct, clear: true });
    }
  }
  // ---- кто ротирует: ровно столько, сколько нужно ----
  // Раньше на любой колл шли ротатор+роумер, а на 2+ — ещё мидер и второй
  // опорник: на А оказывалось 3-4 CT против 1-2 T, а мид и Б пустели.
  // Теперь: нужно ~столько защитников, сколько там вероятно врагов, +1 к одному;
  // первыми идут ротатор и роумер, мидер — только если на миде вероятно пусто,
  // второй опорник — только на большой стак и если на его сайте никого.
  K.ct.rot = {};
  if((!K.ct.call || K.planted0) && K.ct.playRetake) intentProposeTeamPlan("CT", "playRetake", { ct: K.ct, value: null });
  if(K.ct.call && !K.planted0){
    var ks = K.ct.call.site, ko = ks === "A" ? "B" : "A", sc0 = SITES[ks];
    var need = Math.max(1, Math.ceil(K.ct.call.count - 0.25));
    var defenders = K.cts.filter(function(b){ return ctNearSite(b, sc0, 450); }).length;
    // защитников ≈ сколько там врагов (сайт даёт позиционное преимущество)
    var send = Math.max(0, Math.min(3, need - defenders));
    // (22.11, Ж23-П4, разбор м271222 р6) тишина меняет колл (PRO_PLAY: ротируют по давности и надёжности инфы; «тишина меняет колл»):
    // у этого сайта свежее наблюдение, у другого давно тихо (то же «давно», что у отбоя колла, 6 с), а живых T, о которых команда не знает,
    // где они, ≥ 2 — один ротатор идёт, даже если по счёту «хватает» своих (опорник один против неизвестно скольких). Не всех: может быть фейк
    var OT = K.ct._obsT && K.ct._obsT.r === roundNum ? K.ct._obsT : {};
    var otherQuiet = tick - (OT[ko] != null ? OT[ko] : roundStartTick) > 6*TICK_HZ, freshHere = tick - (K.ct.call.evTick || K.ct.call.tick) <= 5*TICK_HZ;
    if(send === 0 && freshHere && otherQuiet && ctUnknownT(ks) >= 2){ send = 1;
      if(K.ct._quietRot !== roundNum+ks){ K.ct._quietRot = roundNum+ks; logEvent("CT: на "+ko+" давно тихо, на "+ks+" инфа, где остальные — не знаем — ротатор на "+ks); } }
    // терпение: на первый звук/одного-двух не дёргаемся — ротация только
    // когда инфа подтвердилась (~1.5с держится, при wave1Hit >= 1.8 быстрее — 0.8с) или это точно выход (бомба,
    // пустой сайт). Про-CT в это время просто тихо держат свои углы
    var HcPat = K.ct.hyps || {}, fastPush = (K.ct.call.seen || 0) >= 2 || (K.res[ks] && K.res[ks].deaths >= 1) || defenders === 0;
    var patSec = (HcPat["wave1Hit" + ks] || 0) >= 1.8 ? 0.8 : fastPush ? 0.5 : 1.5;
    if(!K.ct.call.bombSeen && !K.ct.call.undefended && K.ct.call.count < 2.2 && !fastPush &&
       tick - (K.ct.call.since||tick) < patSec*TICK_HZ && !(K.ct.call.sinceSite && K.ct.call.sinceSite !== ks)){
      send = 0;
      if(K.ct._patLog !== ks+roundNum+"|"+K.ct.call.since){ K.ct._patLog = ks+roundNum+"|"+K.ct.call.since; }
    }
    if(send === 0 && (K.ct.call.seen || 0) >= 2 && K.ct.call.count >= 2 && defenders <= 2 && tick - (K.ct.call.since||tick) >= patSec*TICK_HZ) send = 1;
    if(!K.ct.call.since || K.ct.call.sinceSite !== ks){ K.ct.call.since = tick; K.ct.call.sinceSite = ks; }
    var confirmed = tick - K.ct.call.since > patSec*TICK_HZ; // мидер/второй опорник снимаются не с первого звука
    var midMass = beliefMass("CT", BZ.midZ), otherMass = beliefMass("CT", BZ.siteNear[ko]||[]);
    if(K.ct.call.bombSeen && !K.ct["_bv"+ks]){ K.ct["_bv"+ks] = true;
      voiceLog("CT", "bombrot"+ks+roundNum, voiceSpeaker("CT", null, sc0), "бомба на "+ks+"! стягиваемся"+(midMass < 0.9 ? ", мид тоже" : "")); }
    // ---- раздел: ротация по счёту ----
    var allIn = false, keepOther = false, keepMid = false;
    var tAliveN = aliveCount("T"), here = Math.min(tAliveN, Math.round(K.ct.call.count));
    var elseO = 0, elseM = 0, elseAny = 0, hereKnown = 0;
    var BLh = kvLast("CT"); for(var eidH in BLh){ var eH = BLh[eidH], obH = teamBot(eidH); if(!obH || !obH.alive || tick - eH.tick > 8*TICK_HZ) continue; if(DM.hypot(eH.x-sc0.x, eH.y-sc0.y) < 900) hereKnown++; }
    for(var eidR in BLh){ var eR = BLh[eidR], obR = teamBot(eidR); if(!obR || !obR.alive || tick - eR.tick > 8*TICK_HZ) continue; if(DM.hypot(eR.x-sc0.x, eR.y-sc0.y) < 900) continue;
      elseAny++; if(DM.hypot(eR.x-SITES[ko].x, eR.y-SITES[ko].y) < 750) elseO++; else if(DM.hypot(eR.x-GEO.ctMid.x, eR.y-GEO.ctMid.y) < 650) elseM++; }
    var unacc = Math.max(0, tAliveN - here - elseAny);
    K.ct.call.unacc = unacc;
    keepOther = elseO > 0 || unacc >= 2; keepMid = elseM > 0;
    allIn = tAliveN >= 1 && hereKnown >= tAliveN && unacc === 0 && elseAny === 0 && confirmed && !!(K.ct.call.bombSeen || K.ct.call.plant);
    if(bdSiteR === ko){
      allIn = false;
      keepOther = true;
    }
    // (D4 §6.9) Учёт активных гипотез CT при решении о ротации и ретейке:
    // при fakePivot / wave1PauseWave2 без визуального подтверждения бомбы/планта ограничиваем ротацию, чтобы не оголять второй сайт
    var Hc = K.ct.hyps || {};
    var holdByHyp = !K.ct.call.bombSeen && !K.ct.call.plant && ((Hc["fakePivot" + ks] || 0) >= 1.0 || (Hc["wave1PauseWave2" + ks] || 0) >= 1.0);
    if(holdByHyp){
      allIn = false;
      keepOther = true;
      send = Math.min(send, 1);
    }
    if((Hc["splitAttack" + ks] || 0) >= 1.1 && midMass >= 0.85 && !K.ct.call.bombSeen){
      keepMid = true;
    }
    if((Hc["anchorLoss" + ks] || 0) >= 1.4 && K.cts.length <= 2 && !K.ct.call.bombSeen && !K.ct.playRetake){
      if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctPlayRetake", { commitmentTicks: 64, gain: Hc["anchorLoss" + ks] || 1.4, switchingCost: 0.8, epochBump: true, reason: "anchorLoss " + ks }).ok){
        intentProposeTeamPlan("CT", "playRetake", { ct: K.ct, value: {site: ks, tick: tick} }, { epoch: K.ct.planEpoch });
      }
    }
    if(allIn){ need = Math.max(need, K.cts.length); send = Math.max(0, Math.min(4, need - defenders)); }
    if(allIn && K.ct._allInLog !== ks+roundNum){ K.ct._allInLog = ks+roundNum;
      voiceLog("CT", "allin"+ks+roundNum, voiceSpeaker("CT", null, sc0), "все "+tAliveN+" на "+ks+" — "+ko+" чистый, стягиваемся все на "+ks+"!"); }
    // нас меньше, а на сайт идёт стак — не в одиночку на сайт, а ретейк
    var stackIn = here >= defenders + 2 && here >= 3;
    if(stackIn && K.cts.length < tAliveN && !K.ct.call.bombSeen){
      if(!K.ct.playRetake || K.ct.playRetake.site !== ks){
        if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctPlayRetake", { commitmentTicks: 64, gain: here - defenders, switchingCost: 1.0, epochBump: true, reason: "stackIn " + ks }).ok){
          intentProposeTeamPlan("CT", "playRetake", { ct: K.ct, value: {site:ks, tick:tick} }, { epoch: K.ct.planEpoch });
          voiceLog("CT", "prt"+ks+roundNum, voiceSpeaker("CT", null, sc0), "на "+ks+" их больше ("+here+" против "+K.cts.length+") — ждём своих и играем ретейк");
        }
      }
    } else if(K.ct.playRetake && (K.ct.playRetake.site !== ks || K.ct.call.bombSeen)){
      if(K.ct.call.bombSeen || typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctPlayRetake", { commitmentTicks: 64, emergency: !!K.ct.call.bombSeen, gain: 1, switchingCost: 0.5, epochBump: true, reason: "clear playRetake" }).ok){
        intentProposeTeamPlan("CT", "playRetake", { ct: K.ct, value: null }, { epoch: K.ct.planEpoch });
      }
    }
    var spread = false;
    if(!K.ct.call.bombSeen && !K.ct.call.undefended && aliveCount("T") >= 3){
      var zA = 0, zB = 0, zM = 0;
      for(var eidS in BLh){ var eS = BLh[eidS], obS = teamBot(eidS); if(!obS || !obS.alive || tick - eS.tick > 10*TICK_HZ) continue;
        if(DM.hypot(eS.x-SITES.A.x, eS.y-SITES.A.y) < 800) zA++; else if(DM.hypot(eS.x-SITES.B.x, eS.y-SITES.B.y) < 800) zB++; else if(DM.hypot(eS.x-GEO.ctMid.x, eS.y-GEO.ctMid.y) < 700 || DM.hypot(eS.x-GEO.tMid.x, eS.y-GEO.tMid.y) < 500) zM++; }
      var bA = beliefMass("CT", BZ.siteNear.A||[]), bB = beliefMass("CT", BZ.siteNear.B||[]), bM = beliefMass("CT", BZ.midZ);
      var areas = ((zA || bA > 0.6) ? 1 : 0) + ((zB || bB > 0.6) ? 1 : 0) + ((zM || bM > 0.6) ? 1 : 0);
      spread = areas >= 3 && K.ct.call.count < 2.5;
      if(spread){
        allIn = false; keepOther = true; keepMid = true; send = Math.min(send, 1);
        if(K.ct._s111Log !== roundNum){ K.ct._s111Log = roundNum; voiceLog("CT", "s111_"+roundNum, voiceSpeaker("CT"), "растянулись по всей карте (A, мид, B) — держим свои позиции, не перетягиваемся"); }
      }
    }
    K.ct.spread = spread;
    // (v519, пак 09.11 п.9) «защита сайта потеряна» — по тому, где свои погибли (у этого сайта и на миде рядом), а не по названиям ролей: роли CT
    // меняются по расстановке каждый раунд, и «опорник A» в этом раунде мог стоять на миде. Нужны: хотя бы один погиб у самого сайта и всего ≥ 2
    // у сайта / на миде (как было: опорник + ещё один с той стороны). 700 px — проектное число («у сайта» по прямой, как ctNearSite у колла)
    var deadCT = bots.filter(function(o){ return o.team === "CT" && !o.alive; });
    var nearS = function(o){ return DM.hypot(o.x-SITES[ks].x, o.y-SITES[ks].y) < 700; }, nearM = function(o){ return DM.hypot(o.x-GEO.ctMid.x, o.y-GEO.ctMid.y) < 700; };
    var aLost = deadCT.some(nearS) && deadCT.filter(function(o){ return nearS(o) || nearM(o); }).length >= 2;
    var pri = function(b){
      var r = ctRoleRead(b);
      if(r === "rotator") return 0;
      if(r === "roamer") return 1;
      if(r === "mid") return keepMid ? 99 : (allIn || K.ct.call.undefended || (K.ct.call.bombSeen && midMass < 0.9) || (need >= 2 && confirmed && midMass < 0.5)) ? 2 : 99;
      if(r === (ko === "A" ? "anchorA" : "anchorB") && aLost && Math.round(K.ct.call.count) >= 3 && elseO === 0 && !holdByHyp && !spread && (K.ct.call.bombSeen || unacc <= 1)) return 3;
      if(r === (ko === "A" ? "anchorA" : "anchorB")){
        if(typeof ctSiteCanLeave === "function" && !ctSiteCanLeave(b, ko, ks) && !allIn && !K.ct.call.bombSeen) return 99;
        return keepOther ? ((allIn || K.ct.call.bombSeen) ? 3 : (K.ct.call.undefended && unacc === 0 && !holdByHyp && !spread && otherMass < 0.4 ? 3 : 99)) : (allIn || K.ct.call.undefended || (need >= 3 && confirmed && otherMass < 0.35)) ? 3 : 99;
      }
      return 99;
    };
    if(!K.ct.go || K.ct.go.site !== ks) K.ct.go = {site:ks, ids:{}, tick:tick};
    var goingFar = 0;
    K.cts.forEach(function(b){
      if(K.ct.go.ids[b.id]){
        if(ctRoleRead(b) === (ko === "A" ? "anchorA" : "anchorB") && !K.ct.call.bombSeen && !allIn && DM.hypot(b.x-sc0.x, b.y-sc0.y) > 520 && (elseO > 0 || otherMass >= 0.85 || holdByHyp || spread)){
          delete K.ct.go.ids[b.id];
          return;
        }
        K.ct.rot[b.id] = true; if(DM.hypot(b.x-sc0.x, b.y-sc0.y) >= 450) goingFar++;
      }
    });
    K.cts.forEach(function(b){
      if(ctRoleRead(b) !== "anchor"+ks && !K.ct.rot[b.id] && !(K.ct.bombWatch && K.ct.bombWatch.id === b.id) && DM.hypot(b.x-sc0.x, b.y-sc0.y) < 450){ K.ct.rot[b.id] = true; K.ct.go.ids[b.id] = true; } });
    K.cts.filter(function(b){ return pri(b) < 99 && !K.ct.rot[b.id] && !(K.ct.bombWatch && K.ct.bombWatch.id === b.id) && DM.hypot(b.x-sc0.x, b.y-sc0.y) >= 450; })
       .sort(function(a,b){ return pri(a) - pri(b) || (DM.hypot(a.x-sc0.x,a.y-sc0.y) - DM.hypot(b.x-sc0.x,b.y-sc0.y)); })
       .slice(0, Math.max(0, send - goingFar)).forEach(function(b){ K.ct.rot[b.id] = true; K.ct.go.ids[b.id] = true;
         voiceLog("CT", "rot"+b.id+ks+roundNum, b.id, "ротейт "+ks);   // (v321, М23) кто ротирует
       });
    K.ct.guardSite = null;
    if(K.cts.length >= 3 && !K.ct.saving && !allIn && !K.ct.call.bombSeen && !K.ct.call.undefended && K.ct.call.count < 3){
      var koPt = SITES[ko];
      var hasKoCov = K.cts.some(function(o){
        if(K.ct.rot[o.id]) return false;
        return DM.hypot(o.x - koPt.x, o.y - koPt.y) < 750 || (o.post && DM.hypot(o.post.x - koPt.x, o.post.y - koPt.y) < 750);
      });
      if(!hasKoCov){
        var keepCand = K.cts.filter(function(o){
            return K.ct.rot[o.id] && ctRoleRead(o) !== "anchor"+ks && !o._sawEnemy && !(o.post && /^contact:/.test(o.post.tag));
          })
          .sort(function(a, c){
            var aAnc = ctRoleRead(a) === "anchor"+ko ? 0 : 1, cAnc = ctRoleRead(c) === "anchor"+ko ? 0 : 1;
            return (aAnc - cAnc) || (DM.hypot(a.x - koPt.x, a.y - koPt.y) - DM.hypot(c.x - koPt.x, c.y - koPt.y));
          })[0];
        if(keepCand){
          delete K.ct.rot[keepCand.id];
          if(K.ct.go && K.ct.go.ids) delete K.ct.go.ids[keepCand.id];
          K.ct.guardSite = { id: keepCand.id, site: ko };
        }
      }
    }
  } else { K.ct.guardSite = null; if(!K.ct.call) K.ct.go = null; }
  // (v654 Фаза E, Раздел 6) 3-уровневое состояние CT: hold -> prep_support -> commit_rotate + openRequests
  var HyCT = K.ct.hyps || {};
  ["A", "B"].forEach(function(ksReq){
    var pSc = Math.max(HyCT["pressure" + ksReq] || 0, HyCT["wave1Hit" + ksReq] || 0, HyCT["splitAttack" + ksReq] || 0);
    var asker = K.cts.filter(function(o){
      return (ctRoleRead(o) === "anchor" + ksReq || DM.hypot(o.x - SITES[ksReq].x, o.y - SITES[ksReq].y) < 520) && (pSc >= 0.9 || (o.hp <= LOW_HP && o._sawEnemy));
    })[0];
    if(asker && typeof teamRequestHelp === "function") teamRequestHelp(asker, "support", ksReq, Math.max(0.9, pSc));
  });
  var activeReqs = typeof teamOpenRequests === "function" ? teamOpenRequests("CT") : [];
  if(K.ct.call && Object.keys(K.ct.rot).length > 0){
    K.ct.defState = "commit_rotate";
    K.ct.prepSite = K.ct.call.site;
  } else if(!K.planted0 && !K.ct.saving){
    var pA = Math.max(HyCT.pressureA || 0, HyCT.splitAttackA || 0, HyCT.wave1HitA || 0);
    var pB = Math.max(HyCT.pressureB || 0, HyCT.splitAttackB || 0, HyCT.wave1HitB || 0);
    activeReqs.forEach(function(rq){
      if(rq.kind !== "support") return;
      if(rq.target === "A") pA = Math.max(pA, rq.urgency || 0.9);
      else if(rq.target === "B") pB = Math.max(pB, rq.urgency || 0.9);
    });
    var bestPrepSite = pA >= pB ? "A" : "B", bestPrepSc = Math.max(pA, pB);
    if(bestPrepSc >= 0.75){
      if(K.ct.defState !== "prep_support" || K.ct.prepSite !== bestPrepSite){
        if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctPrepSupport", { commitmentTicks: 96, gain: bestPrepSc, switchingCost: 0.65, reason: "подготовка поддержки " + bestPrepSite }).ok){
          K.ct.defState = "prep_support";
          K.ct.prepSite = bestPrepSite;
        }
      }
    } else if(K.ct.defState === "prep_support"){
      if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctPrepSupport", { commitmentTicks: 96, gain: 0.6, switchingCost: 0.4, reason: "спад давления — hold" }).ok){
        K.ct.defState = "hold"; K.ct.prepSite = null;
      }
    } else {
      K.ct.defState = "hold"; K.ct.prepSite = null;
    }
  } else {
    K.ct.defState = K.planted0 ? "commit_rotate" : "hold";
    if(!K.ct.defState || K.ct.defState === "hold") K.ct.prepSite = null;
  }
  if(activeReqs.length && typeof teamRespondHelp === "function"){
    var trgS = K.ct.prepSite || (K.ct.call && K.ct.call.site);
    activeReqs.forEach(function(rq){
      K.cts.forEach(function(o){
        if(o.id === rq.askerId) return;
        var rO = ctRoleRead(o);
        if(K.ct.rot[o.id] || ((rO === "rotator" || rO === "roamer") && trgS === rq.target && !o._sawEnemy)){
          teamRespondHelp(o, rq.id, "yes");
        } else if(rO === ("anchor" + (rq.target === "A" ? "B" : "A"))){
          teamRespondHelp(o, rq.id, "no");
        }
      });
    });
  }
}

// часть ctBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 340–353 исходного ctBrain
function ctBrainFlank(K){
  if(!K.ct.flank && K.ct.call && !K.planted0 && K.ct.call.count >= 2 && tick - (K.ct.call.since||tick) > 2*TICK_HZ && K.secLeftCT > 25 && K.cts.length >= 2){
    var fs = K.ct.call.site;
    var cand = K.cts.filter(function(b){ var r = ctRoleRead(b); return (r === "mid" || r === "roamer") && !(K.ct.rot && K.ct.rot[b.id]) &&
      DM.hypot(b.x-SITES[fs].x, b.y-SITES[fs].y) > 500; })
      .sort(function(a, b2){ return (ctRoleRead(a) === "mid" ? 0 : 1) - (ctRoleRead(b2) === "mid" ? 0 : 1); })[0];
    // (ответ владельца 9) маршрут у врага — не идти: на зоне маршрута фланга (набор карты) команда недавно (SITE_SEEN_SEC) видела / слышала T
    var CFr = ((MAP.tactics.plays.ctFlank || {}).route || {})[fs === "A" ? "A" : "B"] || [], BLc = kvLast("CT");
    if(cand && CFr.some(function(n){ var zp = zonePoint(n, SITES[fs]), zz = zp && zoneIdAt(zp.x, zp.y); return zz && bots.some(function(o){ var e = BLc[o.id];
      return o.alive && o.team === "T" && e && tick - e.tick <= SITE_SEEN_SEC*TICK_HZ && zoneIdAt(e.x, e.y) === zz; }); })) cand = null;
    if(cand){
      K.ct.flank = {id:cand.id, site:fs, stage:0, arr:0};
      voiceLog("CT", "flank"+fs, cand.id, "захожу в спину через мид");
    }
  }
}

// (v654 Фаза E, Разделы 9, 11, 13, 15, 18) Контекстное решение ретейк / сейв / экон-урон через DecisionGateway
function ctBrainSave(K){
  var ev = typeof ctRetakeDecisionEval === "function" ? ctRetakeDecisionEval(K.cts, K.planted) : null;
  var tsAlive = aliveCount("T");
  if(K.planted && !K.ct.saving && ev && K.cts.length){
    if(ev.mode === "save" && (ev.mustSave || ev.margin >= 0.45)){
      var svGain = ev.mustSave ? 10 : Math.max(0.45, ev.margin);
      if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctSaveToggle", { commitmentTicks: 224, gain: svGain, switchingCost: 0.45, emergency: ev.mustSave, epochBump: true, reason: ev.reason }).ok){
        intentProposeTeamPlan("CT", "save", { ct: K.ct, saving: true, econDamage: false, cancelTrades: true }, { epoch: K.ct.planEpoch });
        logEvent("CT: сейв — ретейк "+K.cts.length+"v"+tsAlive+(ev.mustSave ? ", не успеть" : "")+" (uSave="+ev.uSave+" > uRetake="+ev.uRetake+", p="+Math.round(ev.pRetake*100)+"%)");
      }
    } else if(ev.mode === "econ_damage" && ev.margin >= 0.45){
      if(!K.ct.econDamage && (typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctSaveToggle", { commitmentTicks: 160, gain: Math.max(0.45, ev.margin), switchingCost: 0.45, epochBump: true, reason: "экон-урон по T" }).ok)){
        intentProposeTeamPlan("CT", "save", { ct: K.ct, econDamage: true, saving: false }, { epoch: K.ct.planEpoch });
        logEvent("CT: охота за экон-уроном ("+K.cts.length+"v"+tsAlive+", сохранять почти нечего)");
      }
    } else if(K.ct.econDamage && ev.mode === "retake" && ev.margin >= 0.45){
      intentProposeTeamPlan("CT", "save", { ct: K.ct, econDamage: false }, { epoch: K.ct.planEpoch });
    }
  }
  if(K.ct.saving && K.cts.length && (tick % 16 === 0 || tsAlive === 0)){
    if(K.planted && ev){
      var emRetake = (tsAlive === 0 && !ev.mustSave);
      var wantRetake = emRetake || (ev.mode === "retake" && !ev.mustSave && ev.margin >= 0.45);
      if(wantRetake){
        if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctSaveToggle", { commitmentTicks: 192, gain: emRetake ? 8 : Math.max(0.45, ev.margin), switchingCost: 0.45, emergency: emRetake, epochBump: true, reason: "сейв → ретейк" }).ok){
          intentProposeTeamPlan("CT", "save", { ct: K.ct, saving: false, econDamage: false, clearSaveSpots: true, cts: K.cts }, { epoch: K.ct.planEpoch });
          logEvent("CT: сейв → ретейк — теперь "+K.cts.length+"v"+tsAlive+", успеваем ("+Math.round(ev.secs)+"с, p="+Math.round(ev.pRetake*100)+"%)");
          voiceLog("CT", "sv2rt", K.cts[0].id, tsAlive === 0 ? "врагов нет — бежим дефузить!" : (K.cts.length+" на "+tsAlive+" — успеваем, идём ретейкать!"));
        }
      }
    } else if(K.ct.preSave && K.cts.length >= tsAlive){
      if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctSaveToggle", { commitmentTicks: 192, gain: 5, switchingCost: 0.45, emergency: tsAlive === 0, epochBump: true, reason: "пресейв → ретейк" }).ok){
        intentProposeTeamPlan("CT", "save", { ct: K.ct, saving: false, preSave: false, econDamage: false, clearSaveSpots: true, cts: K.cts }, { epoch: K.ct.planEpoch });
        logEvent("CT: сейв → ретейк — теперь "+K.cts.length+"v"+tsAlive+", играем раунд");
      }
    }
  }
  // Контекстный пре-сейв CT до планта при безнадёжной атаке на сайт
  if(!K.planted && !K.ct.saving && K.ct.call && K.ct.call.count >= 3 && K.cts.length && ev){
    if(ev.mode === "save" && K.cts.length < tsAlive && ev.secs > 25 && ev.avgGear >= 2200 && saveWorth("CT") && ev.ecoSlack < 2800 && ev.margin >= 0.55){
      if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "ctSaveToggle", { commitmentTicks: 224, gain: ev.margin, switchingCost: 0.55, epochBump: true, reason: "сейв до планта" }).ok){
        intentProposeTeamPlan("CT", "save", { ct: K.ct, saving: true, preSave: true, econDamage: false, cancelTrades: true }, { epoch: K.ct.planEpoch });
        logEvent("CT: сейв до планта — "+K.cts.length+"v"+tsAlive+", выход на "+K.ct.call.site+" — сохраняем оружие");
        voiceLog("CT", "presave", K.cts[0].id, K.cts.length+" против "+tsAlive+", они уже на "+K.ct.call.site+" — сейв");
      }
    }
  }
  if(K.planted && !K.ct.saving && !K.ct.econDamage) updateRetake(K.cts);
}
