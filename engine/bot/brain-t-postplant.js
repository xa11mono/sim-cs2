// [хозяева: huntSetHuntArrive, huntSetHuntIdx, tBrainPostplant]

// часть tBrain (Р3.2 команда, разрезание в прежнем порядке) — ветка строк 850–1075 исходного tBrain; true — выйти из мозга
function tBrainPostplant(K){
  var gs = GEO[bomb.site];
    // прочь от бомбы (радиус взрыва убивает и своих). (v373, сторож: на Ancient T с постом «flee» за 2 с до взрыва ещё в зоне —
    // 60 раз на 100 раундов) раньше все уходили за 6 с, кто бы где ни стоял; у про последний раз в 520 px от бомбы — медиана за
    // 5,9 с до взрыва (демки Ancient, 1194 игрока). Теперь каждый — когда до своей точки ухода идти столько, сколько осталось,
    // + запас 2 с (проектное число), но не позже 6 с
    var TK = tDefuseKnow(K.ts), leftS = bombTimeLeftTicks()/TICK_HZ, defusingNow = TK.on;   // (изоляция, 27.11; аудит C4-D) дефуз — по знанию T
    // (v519, пак 09.11 п.13; Р-17: «частое перебитие путей flee и postplant») решил уходить — уходит до взрыва (защёлка b._flee), точка ухода —
    // одна (b._fleePt), а не пересчёт каждый тик: «оставшийся путь / скорость + 2 с» убывал, пока бот шёл, и он возвращался на пост-плант.
    // Снимает уход только событие — начали дефуз (анти-дефуз важнее)
    var fleeKey = roundNum + ":" + bomb.plantTick;
    // (v530, отметка владельца 10.11: «игрока 0 уводит далеко от бомбы, хотя он знает, что рядом враг» — уход за 18,7 с до взрыва при CT в 58 px
    // от бомбы) пока CT, о котором команда знает (видели / слышали ≤ 10 с — как «свежая позиция» в pathDanger), успевает дойти от того места
    // и дефузнуть (с китом — кита у врага игрок не видит, считает худшее), бомбу не бросают: уйти — отдать раунд
    var BLf = kvLast("T"), ctCanDefuse = false;
    // (изоляция, 27.11; аудит № 12) высота — из той же записи знания (fq.z; нет — этаж не известен), а не истинный этаж CT (teamBot(fid).z)
    for(var fid in BLf){ var fq = BLf[fid], fo = teamBot(fid); if(!fo || !fo.alive || fo.team !== "CT" || tick - fq.tick > 10*TICK_HZ) continue;
      if(evalTravel(fq, bomb, {noWeapon: true, targetZ: bomb.z, padSec: DEFUSE_KIT_TICKS/TICK_HZ}).sec < leftS){ ctCanDefuse = true; break; } }
    if(ctCanDefuse) K.ts.forEach(function(b){ bombSetFlee(b, null); if(b.post && b.post.tag === "flee") intentReleaseTask(b); });
    var fleeing = (defusingNow || ctCanDefuse) ? [] : K.ts.filter(function(b){ if(b.planting) return false;
      if(b._flee && b._flee.active === fleeKey){
        var fleeStuck = b._fleePt && DM.hypot(b.x - b._fleePt.x, b.y - b._fleePt.y) > 80 &&
          (b.stuckTicks > 20 || (b._netStuck || 0) >= 2 || (b.post && b.post.tag === "flee" && (!b.path || !b.path.length)));
        if(fleeStuck && tick - (b._flee.badT || 0) > 2*TICK_HZ){
          bombMarkFleeBad(b, b._fleePt);
          b._fleePt = bombFleePoint(b) || gs.tStage;
          bombSetFleeActive(b, fleeKey);
        }
        return true;
      }
      var fp = bombFleePoint(b) || gs.tStage;
      if(leftS < 6 || leftS < evalTravel(b, fp, {padSec: 2}).sec){ bombSetFleeActive(b, fleeKey); b._fleePt = fp; return true; }
      return false; });
    if(defusingNow) K.ts.forEach(function(b){ bombSetFlee(b, null); });
    if(fleeing.length){
      if(!K.tt.fleeLogged){ K.tt.fleeLogged = true; logEvent("T: уходим от бомбы — сейчас рванёт"); }
      fleeing.forEach(function(b){ var rFl = intentProposeTask(b, b._fleePt || gs.tStage, {x:bomb.x, y:bomb.y}, true, "flee"); if(!rFl.ok && rFl.why === "нет пути" && b._fleePt !== gs.tStage){ b._fleePt = gs.tStage; var rFl2 = intentProposeTask(b, gs.tStage, {x:bomb.x, y:bomb.y}, true, "flee"); if(!rFl2.ok && rFl2.why === "нет пути" && b.post && b.post.tag === "flee") intentReleaseTask(b); } });
      K.ts = K.ts.filter(function(b){ return fleeing.indexOf(b) < 0; });
      if(!K.ts.length) return true;
    }
    var remDefuseEst = function(){
      if(!TK.on) return Infinity;
      var el = TK.start > 0 ? Math.max(0, tick - TK.start) : 0;
      var eRead = typeof enemyEcoGuess === "function" ? enemyEcoGuess("T") : null;
      var bRead = (typeof teamIntel !== "undefined" && teamIntel.T && teamIntel.T.buy) ? teamIntel.T.buy.read : null;
      var isPistolR = (roundNum === 1 || roundNum === 13);
      var noKitEco = isPistolR || bRead === "eco" || (!bRead && !!(eRead && eRead.eco));
      var baseT = (noKitEco || el >= DEFUSE_KIT_TICKS - 32) ? DEFUSE_TICKS : Math.round((DEFUSE_KIT_TICKS + DEFUSE_TICKS) * 0.5);
      return Math.max(0, baseT - el);
    };
    var canContestDefuse = function(b){
      if(!b || b.planting) return false;
      var remE = remDefuseEst(), sp = evalTravel(b, null).speed;
      var sTicks = bombSightLen(b, {x:bomb.x, y:bomb.y}) / Math.max(1, sp) * TICK_HZ;
      if(sTicks <= remE + 36) return true;
      var hasUtil = (typeof fireNadeCount === "function" && fireNadeCount(b.nades) > 0) || (b.nades && b.nades.he > 0);
      if(hasUtil && Math.max(0, sTicks - Math.round((NADE_THROW_RANGE * 0.75) / Math.max(1, sp) * TICK_HZ)) <= remE + 24) return true;
      return false;
    };
    // решили "не успеваем на дефуз — сейв": держим сейв, пока кто-то дефузит, НО при каждом новом сигнале дефуза
    // (повторный звук / продолжение / приближение / истечение 5с окна без кита) немедленно пересматриваем решение
    if(K.tt._defLate){
      var prevSeenLate = K.tt._defLateSeen || K.tt._defLate;
      if(TK.on) K.tt._defLateSeen = tick;
      var newDefEv = TK.on && TK.last != null && TK.last > (K.tt._defLateEv || K.tt._defLate);
      if(newDefEv) K.tt._defLateEv = TK.last;
      var reevalNow = newDefEv || (TK.on && (tick - (K.tt._defLateReev || K.tt._defLate) >= 24));
      if(reevalNow) K.tt._defLateReev = tick;
      var nowContest = reevalNow && K.ts.some(canContestDefuse);
      if(nowContest || tick - (K.tt._defLateSeen || K.tt._defLate) > 2*TICK_HZ){
        K.tt._defLate = null; K.tt._defLateEv = null; K.tt._defLateReev = null;
        K.ts.forEach(function(b){ if(b.post && b.post.tag === "save"){ intentReleaseTask(b); retakeSetSaveSpot(b, null); } });
      } else {
        K.ts.forEach(function(b){ if(!b._saveSpot) retakeSetSaveSpot(b, pickSaveSpotT(b)); if(!b.planting){ var rSvT = (b.post && b.post.tag === "antidefuse") ? intentProposeTask(b, b._saveSpot, null, true, "save", Object.assign({}, { expectedTags: ["antidefuse"] }, { yield: true })) : intentProposeTask(b, b._saveSpot, null, true, "save"); if(!rSvT.ok && rSvT.why === "нет пути") retakeSetSaveSpot(b, null); } });
        return true;
      }
    }
    var antiDef = [];
    /** @type {boolean|string} */
    var dfGo = false;
    defuseContTick();
    // (v296, владелец 14.10: «фейк-дефуз и обычный — его туда-сюда перенаправляет», отметка: раунд 1, тик 5848 — T2 за 10 тиков
    // «на время» → «на бомбу» → «на время» → «сейв») одно решение на одну попытку дефуза: кто пошёл на бомбу — идёт, пока дефуз
    // идёт, и ещё 2 с после того, как он стих (выглядывает на бомбу, а не разворачивается); «не успеваем — сейв» держит блок выше
    var dfNow = TK.on, AC = K.tt._adCommit;
    if(AC && (AC.round !== roundNum || (!dfNow && tick - AC.last > 2*TICK_HZ))) AC = K.tt._adCommit = null;
    if(AC){ if(dfNow) AC.last = tick;
      antiDef = K.ts.filter(function(b){ return AC.ids.indexOf(b.id) >= 0 && !b.planting; });
      var bpC = {x:bomb.x, y:bomb.y};
      antiDef.forEach(function(b){
        // (v353, отметка владельца: TN1R «слышит, что не фейк, но не идёт сбивать» — стоял на точке, откуда бомбу закрывает ящик)
        // пришёл на точку, дефуз идёт, а дефузера не видно 0,5 с — идёт прямо на бомбу
        var AS = b._adSpot && b._adSpot.round === roundNum ? b._adSpot : null;
        if(AS && b.atPost && dfNow && !b._sawEnemy){ if(!AS.arr) AS.arr = tick; else if(tick - AS.arr > 32 && !AS.push){ AS.push = true; AS.pt = bpC; voiceLog("T", "adpush"+b.id+roundNum, b.id, "отсюда бомбу не видно — иду прямо на дефуз"); } }
        var rAd1 = intentProposeTask(b, AS ? AS.pt : bpC, bpC, true, "antidefuse"); if(!rAd1.ok && rAd1.why === "нет пути" && AS && AS.pt !== bpC) AS.pt = bpC; bombSetStopPlantUntil(b, tick + 30); });
    } else
    if((dfGo = tDefuseGo(K.tt, K.ts))){
      var bpA = {x:bomb.x, y:bomb.y};
      // байт-пик: на первый звук выглядывает один (tDefuseBaiter), остальные держат свои места (bomb: tDefuseGo); при dfGo==="all" и >=3 живых T не срываем всю команду — прикрытие остаётся на постпланте
      if(dfGo === "all"){
        var adCands = K.ts.filter(function(b){ return !b.planting && DM.hypot(b.x-bpA.x, b.y-bpA.y) < 1100; });
        if(adCands.length >= 3){
          adCands.sort(function(a, c){ return bombSightLen(a, bpA) - bombSightLen(c, bpA); });
          var needAd = aliveCount("CT") <= 1 ? 1 : 2;
          var remT0 = TK.on ? Math.max(0, DEFUSE_KIT_TICKS - (TK.start > 0 ? tick - TK.start : 0)) : Infinity;
          var fitAd = adCands.filter(function(b){ return !TK.on || bombSightLen(b, bpA)/Math.max(1, evalTravel(b, null).speed)*TICK_HZ <= remT0 + 24; });
          antiDef = (fitAd.length >= needAd ? fitAd : adCands).slice(0, needAd);
        } else antiDef = adCands;
      } else {
        antiDef = K.ts.filter(function(b){ return b.id === K.tt._baiter && !b.planting; });
      }
      if(dfGo === "bait" && antiDef.length && K.tt._baitV !== K.tt._baitH0){ K.tt._baitV = K.tt._baitH0; voiceLog("T", "bait"+K.tt._baitH0, antiDef[0].id, "звук дефуза — выгляну проверить, прикройте"); }
      // (S6) не успеть — не бежать на троих: сколько осталось дефузить (кит
      // не знаем — считаем, что есть, если у CT был фулл-бай), и сколько бежать
      // (изоляция, 27.11; аудит C4-D) сколько осталось дефузить — от первого услышанного звука начала, кит — худший случай (не истинный defuseUntil)
      var dfz = TK.on;
      var remT = dfz ? remDefuseEst() : 0;
      // (п.17 владельца 29.10, м1 р4 т30711: «могли пикнуть через зону B Short, откуда отлично видно бомбу, и убить дефузера издалека») успеть —
      // дойти до первой точки по пути, откуда бомбу видно (оттуда и стреляют), а не до самой бомбы
      var late = antiDef.filter(function(b){ return !canContestDefuse(b); });
      if(dfz && late.length === antiDef.length && late.length && !K.tt._defLate){
        K.tt._defLate = tick; K.tt._defLateEv = TK.last || tick; K.tt._defLateReev = tick;
        voiceLog("T", "deflate", late[0].id, "не успеваем на дефуз — сейв");
        late.forEach(function(b){ if(!b._saveSpot) retakeSetSaveSpot(b, pickSaveSpotT(b)); if(b.post && b.post.tag === "antidefuse") intentReleaseTask(b); var rLt = intentProposeTask(b, b._saveSpot, null, true, "save"); if(!rLt.ok && rLt.why === "нет пути") retakeSetSaveSpot(b, null); bombSetStopPlantUntil(b, 0); });   // (этап B, М5)
        antiDef = [];
      } else if(dfz) antiDef = antiDef.filter(function(b){ return late.indexOf(b) < 0; });
      var spA = pickSpots("antidef"+Math.round(bpA.x/30)+","+Math.round(bpA.y/30), bpA, 4, {team: "T", rMin:50, rMax:300, minGap:45, must:[bpA]});
      // (п.16 владельца 29.10, м1 р4 т30561: «они оба стоят в одной позиции») каждый — ближайшая к себе из точек, которую ещё не занял свой
      var adUsed = antiDef.filter(function(o){ return o._adSpot && o._adSpot.round === roundNum; }).map(function(o){ return o._adSpot.pt; });
      antiDef.forEach(function(b){
        if(!b._adSpot || b._adSpot.round !== roundNum){
          var bs2 = null, bd2 = Infinity; spA.forEach(function(q){ if(adUsed.some(function(u){ return u.x === q.x && u.y === q.y; })) return; var d = DM.hypot(q.x-b.x, q.y-b.y); if(d < bd2){ bd2 = d; bs2 = q; } });
          if(bs2) adUsed.push(bs2);
          b._adSpot = {round:roundNum, pt: bs2 || bpA};
        }
        // (v555) с ножом на дефузящего (knifeDefuseTick, items) — точка сбить дефуз — сам дефузящий, а не точка с видом на бомбу
        var kD = b._knife && b._knDef ? tDefusePt(b) : null;   // (изоляция, 27.11) видимый дефузер или место звука дефуза
        var rAd2 = intentProposeTask(b, kD ? {x:kD.x, y:kD.y} : b._adSpot.pt, kD || bpA, true, "antidefuse"); if(!rAd2.ok && rAd2.why === "нет пути") b._adSpot = {round:roundNum, pt:bpA}; bombSetStopPlantUntil(b, tick + 30); // бегом, не шагом
      });
      if(dfGo === "all" && antiDef.length && K.tt._adVoice !== roundNum){ K.tt._adVoice = roundNum; voiceLog("T", "antidef", antiDef[0].id, "дефузят! все на бомбу!"); }
      // байт — не обязательство: проверяющий не держится за бомбу после звука (снимется с решением «фейк»); все — до конца дефуза (как было)
      if(antiDef.length && dfGo === "all") K.tt._adCommit = {round:roundNum, ids:antiDef.map(function(b){ return b.id; }), last:tick};
    }
    if(K.lurker && antiDef.indexOf(K.lurker) < 0) lurkerBrain(K.lurker, K.tt, K.other);
    var group = K.pick(["entry","awp","support","igl"]).filter(function(b){ return antiDef.indexOf(b) < 0; });
    // лёркер, оставшийся последним (уже не лёркер), — тоже на пост-плант, а не стоит где поставил
    if(!K.lurker) group = group.concat(K.ts.filter(function(b){ return b.tRole === "lurker" && antiDef.indexOf(b) < 0 && group.indexOf(b) < 0 && !b.planting; }));
    // CT ушли в сейв и времени много — пара T идёт выбивать оружие
    // CT не идут на ретейк: после планта прошло 15с+, у бомбы и на подходах их
    // не видели и не слышали 10с, и их меньше нас — похоже на сейв
    var ctNearB = intelEstimate("T", bomb.x, bomb.y, 1200, 10*TICK_HZ);
    var tHyp = typeof threatIntentHypotheses === "function" ? threatIntentHypotheses("T") : null;
    var ctSaving = (tHyp ? tHyp.save >= 0.5 : (tick - bomb.plantTick > 12*TICK_HZ)) && (ctNearB.seen + ctNearB.heard) === 0 && aliveCount("CT") < K.ts.length;
    var leftForHuntS = bombTimeLeftTicks() / TICK_HZ;
    if(ctSaving && leftForHuntS > 15){
      var keepMin = group.length >= 4 ? 2 : 1;
      var maxH = Math.max(0, Math.min(2, group.length - keepMin));
      var hunters = group.filter(function(b){
        if(b.hp < 60 || (bomb && bomb.state === "carried" && bomb.carrier === b)) return false;
        var fpH = bombFleePoint(b) || gs.tStage;
        return evalTravel(b, fpH, {padSec: 3}).sec < leftForHuntS - 4;
      })
        .sort(function(a, c){
          var ra = (a.tRole==="entry"||a.tRole==="support"?1:0) - (a.primary==="AWP"?2:0);
          var rc = (c.tRole==="entry"||c.tRole==="support"?1:0) - (c.primary==="AWP"?2:0);
          return (rc - ra) || (c.hp - a.hp);
        }).slice(0, maxH);
      // где CT вероятнее всего прячутся: раньше было всего 2-3 фиксированные
      // точки вокруг спавна — хантеры весь раунд бегали туда-обратно между
      // одними и теми же двумя углами. Теперь набираем 5-7 точек по всей
      // стороне CT (как в pickSaveSpot — по навмешу, подальше от бомбы и от
      // сайтов), и обходят их методично: не туда, где уже недавно смотрел
      // кто-то из своих, и не туда же, куда уже идёт другой хантер.
      if(!K.tt.huntPts || K.tt.huntPts.round !== roundNum){
        var cand = [];
        NAVAREAS.forEach(function(z, i){
          if(i % 2) return;
          if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
          var c = zoneCentroid(z);
          if(insideSolidWall(c.x, c.y)) return;
          if(DM.hypot(c.x-bomb.x, c.y-bomb.y) < 500) return; // не отходят от бомбы слишком далеко в другую сторону
          var dSite = Math.min(DM.hypot(c.x-SITES.A.x, c.y-SITES.A.y), DM.hypot(c.x-SITES.B.x, c.y-SITES.B.y));
          if(dSite < 350) return; // сам сайт не проверяем — это не "у CT-спавна"
          cand.push({x:c.x, y:c.y, dCT:DM.hypot(c.x-CT_SPAWN.x, c.y-CT_SPAWN.y)});
        });
        cand.sort(function(a, c2){ return a.dCT - c2.dCT; });
        // (v442, док владельца 27.10: «охота на последних — как будто рандомные точки, а не где была инфа») сначала — где по знанию команды
        // могут быть живые CT (гипотезы знания, тяжёлые первыми; точки на сайте — тоже, это и есть «где была инфа»); потом — места у спавна CT
        var minGap = 280, pts = [];
        var kn = []; bots.forEach(function(o){ if(o.team === "CT" && o.alive) knowEnemySpots("T", o.id).forEach(function(q){ if(q.w >= 0.05) kn.push(q); }); });
        kn.sort(function(a, c2){ return c2.w - a.w; });
        kn.forEach(function(q){ if(pts.length < 5 && !insideSolidWall(q.x, q.y) && pts.every(function(p){ return DM.hypot(p.x-q.x, p.y-q.y) > minGap; })) pts.push({x:q.x, y:q.y}); });
        if(pts.every(function(p){ return DM.hypot(p.x-CT_SPAWN.x, p.y-CT_SPAWN.y) > minGap; })) pts.push({x:CT_SPAWN.x, y:CT_SPAWN.y});
        for(var ci=0; ci<cand.length && pts.length<7; ci++){
          var c = cand[ci];
          if(pts.every(function(p){ return DM.hypot(p.x-c.x, p.y-c.y) > minGap; })) pts.push({x:c.x, y:c.y});
        }
        K.tt.huntPts = pts; K.tt.huntPts.round = roundNum; K.tt._huntSeen = {};
      }
      var pickNext = function(b, avoid){
        // методичный обход: сперва ближайшая ещё НЕ проверенная точка (не та,
        // куда уже идёт другой хантер); когда все проверены — начинаем заново
        var free = function(list){ return list.filter(function(hi){ return avoid.indexOf(hi) < 0; }); };
        var unvisited = free(K.tt.huntPts.map(function(hp, hi){ return hi; }).filter(function(hi){ return K.tt._huntSeen[hi] === undefined; }));
        if(!unvisited.length){ K.tt._huntSeen = {}; unvisited = free(K.tt.huntPts.map(function(hp, hi){ return hi; })); }
        var best = -1, bd = Infinity;
        unvisited.forEach(function(hi){ var hp = K.tt.huntPts[hi]; var d = DM.hypot(hp.x-b.x, hp.y-b.y); if(d < bd){ bd = d; best = hi; } });
        return best >= 0 ? best : 0;
      };
      hunters.forEach(function(b, hi){
        var taken = hunters.filter(function(o){ return o !== b && o._huntIdx !== undefined; }).map(function(o){ return o._huntIdx; });
        if(b._huntIdx === undefined){ huntSetHuntIdx(b, pickNext(b, taken)); b._huntStart = tick; }
        // не дошёл за 12с (точка недостижима/далеко) — следующая
        if(!b.atPost && tick - (b._huntStart||tick) > 12*TICK_HZ){ huntSetHuntIdx(b, pickNext(b, taken)); b._huntStart = tick; }
        if(b.atPost && b.post && b.post.tag === "hunt"){
          if(!b._huntArrive){ huntSetHuntArrive(b, tick); K.tt._huntSeen[b._huntIdx] = tick; }
          if(tick - b._huntArrive > 90){ huntSetHuntIdx(b, pickNext(b, taken)); huntSetHuntArrive(b, 0); b._huntStart = tick; }
        }
        var hp = K.tt.huntPts[b._huntIdx];
        var rH = intentProposeTask(b, hp, bomb ? {x:bomb.x, y:bomb.y} : null, true, "hunt");
        if(!rH.ok && rH.why === "нет пути"){ huntSetHuntIdx(b, pickNext(b, taken)); b._huntStart = tick; }
      });
      if(hunters.length && !K.tt.huntLogged){ K.tt.huntLogged = true; logEvent("T: CT сейвят — "+hunters.map(function(h){return h.id;}).join(", ")+" идут выбивать оружие"); }
      group = group.filter(function(b){ return hunters.indexOf(b) < 0; });
    }
    // пост-плант: видеть бомбу (чтобы снять дефузера), но не стоять на виду у входа CT
    var bp0 = {x:bomb.x, y:bomb.y}, ppLeft = group.slice();
    // (9) играем на время: CT к бомбе не идут (не видели/не слышали их ближе
    // ~900px за 6с) и таймера ещё много — стоять вплотную к бомбе незачем,
    // только дарить ранний контакт. Отходим дальше, в укрытия, в пределах
    // слышимости дефуза; услышали дефуз — "все на бомбу" (анти-дефуз)
    // (5) клатч T после планта: один — сразу играет на время (дальнее укрытие в
    // пределах слышимости дефуза), выходит только на звук дефуза
    if(group.length === 1 && aliveCount("CT") >= 1 && bombTimeLeftTicks() > 6*TICK_HZ){
      // (v443) «я один» — только если T правда один: группа пост-планта без лёркера и охотников бывала из одного при живых других
      if(!K.tt._tcPP){ K.tt._tcPP = tick; if(aliveCount("T") === 1) voiceLog("T", "tcpp", group[0].id, "я один на пост-планте — прячусь, играю на время, выйду на звук дефуза"); }
      if(!ppTimeNamed(group, bp0, bomb.site, DEFUSE_HEAR-90))
        groupPost(group, bp0, gs.ctEntry, "postplant:time", {team: "T", rMin:300, rMax:Math.min(600, DEFUSE_HEAR-90), minGap:110, hideFrom:[gs.ctEntry, bp0]});
      return true;
    }
    // (v469, п.9 владельца 29.10, р5 м1: после планта точки переназначались трижды — через 4 с тишины все уходили «на время» на T Ramp и CT,
    // через 2,7 с при первой инфе возвращались) ответ про-аналитика 29.10: держать расстановку, пока кроссфайр работает и позиции не раскрыты;
    // менять — по событию (раскрыли, граната, кто-то погиб, CT выходят), а не по таймеру. Режим «тихо — отходим на время» (BAL.ppTime) убран:
    // у каждого своя точка у бомбы (holdGroup ниже), смена — реакция на контакт / анти-дефуз
    // (v145) пост-плант у бомбы = "держать район вокруг бомбы": бомбу видеть
    // обязательно (снять дефузера), встать под главный вход ретейка, от
    // остальных закрыться, не стоять кучей, по возможности кроссфаер
    // (v583a, Д14) места про при такой бомбе (MAP.postplant) — ppProGroup (position); нет данных о зоне бомбы — держать район вокруг бомбы
    // (отметка владельца 18.11, м5 р1: место про сдвигали «ради обзора» / «от своего» — T3 со Stairs на открытый Cross, T2 на открытую часть T Ramp)
    // место про — точное (exactSpot, task): «postplant:pro»
    var ppRest = ppProGroup(group, bp0, bomb.site, "postplant:pro"); if(ppRest && !ppRest.length) return true;
    holdGroup(ppRest || group, {key:"pp"+bomb.site+Math.round(bp0.x/30), center:bp0, rArea: 420, rMin: 180, rMax: 520, must:[bp0], anyFrom:true,   // (v520, владелец 09.11: «занимают позиции, с которых видна бомба») бомбу видят все, не только первый (было mustFirst, до 680 px — встали в Hole)
      // (v442, док владельца 27.10: «войс спамится» — «держу бомбу, смотрю X» каждый игрок при каждой смене угла, 3–4 строки в секунду) — один
      // раз за раунд на игрока: куда смотрит дальше, видно на радаре
      voice:function(b, r){ if(r.main && b._ppSaid !== roundNum && (b._ppSaid = roundNum)) voiceLog("T", "pphold"+b.id, b.id, "смотрю бомбу "+calloutName(r.main.pt.x, r.main.pt.y).replace(/^на /,"")); }}, "postplant:hold");
    return true;
}


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function huntSetHuntArrive(bot, value){ return bot._huntArrive = value; }
function huntSetHuntIdx(bot, value){ return bot._huntIdx = value; }
