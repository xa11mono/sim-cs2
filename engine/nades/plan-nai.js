// [хозяева: utilityCoordTick] ---------- координация утилити nades.ai и запрос флешки (выделено из engine/nades/plan.js, Блок 7.8.3b) ----------
// (00_PLAN п.14, владелец 05.11: «он говорит — накиньте мне флешку; ближайший, если рядом лайнап, бежит на лайнап, не подставляясь под
// другие позиции и не теряя свою; иначе кидает оттуда, где стоит; контакт не перебивает; хлопок — он пикает») одно место «попросить
// флешку под пик» — для любого выглядывающего (prePeekTick 250, ранний пик CT 320). Помогает свой с флешкой, без задания гранаты, не в бою,
// кому сейчас можно взять задачу «гранаты» (taskCanSet — важнее задачи не перебиваются) и у кого флешка не отложена на другой момент (план).
// Как: (1) лайнап флешки про своей стороны, хлопок которого — у точки (≤ порога «долетит» флешки, nadeAimLimit), точка броска по пути
// (luBehind) и не видна тем, кого команда видела / слышала за SITE_SEEN_SEC; (2) с места — точка в FLASH_ASK_R. Из возможных — кто раньше
// хлопнет (дорога + запал); позже FLASH_ASK_WAIT — никто (выглядывающий не ждёт дольше). Ответ — помощник или null; выглядывающий ждёт хлопка
var FLASH_ASK_WAIT = 3.5, FLASH_ASK_R = 700;   // с, ед. — те же проектные числа, что в «флешу под пик» v506 (look-peek)
// (владелец 05.11: «за шесть раундов хотя бы в трёх-четырёх, не при каждом случае») — одна просьба на команду за раунд: проектное число из
// слов владельца (замер облака до предела: м7 — 10 просьб в 6 раундах из 10, м11 — 18 в 8 из 8; из 28 хлопнули 9)
var FLASH_ASK_PER_ROUND = 1, FLASH_ASK_N = {};
function nadeAskFlash(b, pt, why, type, forC){   // (22.11, Ж23) forC — заказ под задачу просящего (380 nadeOwnerOk): умерла задача — флешку не кидают
  // (v554) type — «he»: HE в смок (smokeHeTick, smoke-react) просит того, у кого она есть; лимит на раунд — свой у каждого типа
  type = type || "flash"; var fl = type === "flash";
  var nk = matchNum+":"+roundNum+":"+b.team+(fl ? "" : ":"+type); if((FLASH_ASK_N[nk]||0) >= FLASH_ASK_PER_ROUND) return null;
  var foe = b.team === "CT" ? "T" : "CT", BL = kvLast(b.team), fuse = (NADE[type].fuse || NADE.flash.fuse)/TICK_HZ, lim = nadeAimLimit(type, false);
  var seenBy = function(F){ return bots.some(function(e){ if(e.team !== foe || !e.alive) return false; var q = BL[e.id];
    return q && tick - q.tick <= SITE_SEEN_SEC*TICK_HZ && hasLOS(q.x, q.y, F.x, F.y, q.z != null ? q.z : visFloorAt(q.x, q.y), F.z != null ? F.z : visFloorAt(F.x, F.y)); }); };
  var LU = proLineups().filter(function(L){ return L.team === b.team && L.type === type && DM.hypot(L.to.x-pt.x, L.to.y-pt.y) <= lim; });
  var C = [];
  bots.forEach(function(o){
    if(o === b || !o.alive || o.team !== b.team || !o.nades || !(o.nades[type] > 0) || o.nadeTask || o._sawEnemy || (o.state !== "patrol" && o.state !== "hold") || o.planting || o.defusing) return;
    if(!taskCanSet(o, "lineup") || !npCanUse(o, type, npMomentNow(o), null)) return;
    if(seenBy(o) || (o.post && seenBy(o.post))) return;
    var oz0 = o.z != null ? o.z : visFloorAt(o.x, o.y), pz0 = pt.z != null ? pt.z : visFloorAt(pt.x, pt.y);
    var sameLvlFl = Math.abs(oz0 - pz0) <= 140;
    var coveredNoLos = typeof nadeCovered === "function" && nadeCovered(o.x, o.y) && !hasLOS(o.x, o.y, pt.x, pt.y, oz0, pz0);
    if(DM.hypot(o.x-pt.x, o.y-pt.y) <= FLASH_ASK_R && sameLvlFl && !coveredNoLos) C.push({o:o, t:fuse});
    LU.forEach(function(L){ var F = L.from, t = pathLenTo(o, F.x, F.y)/SPEED + fuse;
      if(t <= FLASH_ASK_WAIT && !luBehind(o, F) && !seenBy(F)) C.push({o:o, t:t, L:L}); });
  });
  C.sort(function(p, q){ return p.t - q.t; });
  // с места — бросает сразу (не долетает отсюда — просьба следующему); с лайнапа — идёт на точку броска (срок — FLASH_ASK_WAIT)
  var got = null;
  for(var i = 0; i < C.length && !got; i++){ var c = C[i], o = c.o;
    var askWaitS = Math.max(FLASH_ASK_WAIT, Math.min(5.0, c.t + 1.4));
    if(c.L){
      var aR = intentProposeNade(o, type, c.L.to, why, {
        lineup: true, from: c.L.from, until: tick + Math.round(askWaitS*TICK_HZ), notBefore: 0, range: 4000, now: true,
        npm: npMomentNow(o), forC: forC || null, peekFor: fl ? b.id : null, skipSelfWhy: true, skipRouteCheck: true, source: "ask", goal: fl ? "flash_peek" : "he_smoke"
      });
      if(aR.ok){ c.waitS = askWaitS; got = c; }
    } else if(intentProposeNade(o, type, pt, why, {
      now: true, here: true, range: FLASH_ASK_R, npm: npMomentNow(o), forC: forC || null, peekFor: fl ? b.id : null,
      skipSelfWhy: true, source: "ask", goal: fl ? "flash_peek" : "he_smoke"
    }).ok){
      c.waitS = askWaitS;
      got = c;
    }
  }
  if(!got) return null;
  FLASH_ASK_N[nk] = (FLASH_ASK_N[nk]||0) + 1;
  if(!fl){ voiceLog(b.team, "ask"+type+b.id+roundNum, b.id, "дайте HE "+calloutName(pt.x, pt.y).replace(/^на /, "")+" — "+got.o.id); return got.o; }
  moveWaitPop(b, tick + Math.round((got.waitS || FLASH_ASK_WAIT)*TICK_HZ), "pop:"+why, "flash-ask");
  voiceLog(b.team, "askfl"+b.id+roundNum, b.id, "накиньте флешку "+calloutName(pt.x, pt.y).replace(/^на /, "")+" — "+got.o.id+(got.L ? " с лайнапа" : "")+", выхожу на хлопок");
  return got.o;
}
function naiPickAndAssign(team, pool, lu, whyPrefix, execFlag, npmOpt, luZOpt, isInsta){
  if(!lu || !lu.from || !lu.to) return null;
  var npm = npmOpt || (execFlag ? "exec" : "now");
  var luZ = luZOpt !== undefined ? luZOpt : ((npm === "now" || npm === "exec") ? (team === "CT" ? npZoneAt(lu.from.x, lu.from.y) : npZoneAt(lu.to.x, lu.to.y)) : null);
  var canonT = typeof nadeCanonType === "function" ? nadeCanonType(lu.type) : lu.type;
  if(typeof utilGoalDup === "function" && utilGoalDup(team, canonT, lu.to, {lineup: true})) return null;
  if(lu.type === "smoke" && smokeCovered(lu.to.x, lu.to.y, team, lu.to.z)) return null;
  var maxD = execFlag ? 720 : (isInsta ? 540 : 360), distMap = {};
  if(typeof luPhysicsValid === "function" && !luPhysicsValid(lu)) return null;
  var reqTag = (execFlag || isInsta) ? "lineup:exec" : "lineup";
  var cands = pool.filter(function(o){
    if(o.nadeTask || (o.nadeQueue && o.nadeQueue.length) || o._sawEnemy || o.planting || o.defusing) return false;
    if(execFlag && o.post && /^(plantspot|fetch|save|contact|tradeR)/.test(o.post.tag)) return false;
    if(DM.hypot(o.x - lu.from.x, o.y - lu.from.y) > maxD) return false;
    if(!taskCanSet(o, reqTag)) return false;
    if(!naiBotCanThrow(o, lu)) return false;
    var nt = isFireNade(lu.type) ? (fireNadeOwned(o) || lu.type) : lu.type;
    if(!npCanUse(o, nt, npm, isInsta ? null : luZ, execFlag ? "*" : (isInsta ? "insta" : null))) return false;
    if(!isInsta && typeof luBehind === "function" && luBehind(o, lu.from)) return false;
    if(lu.type === "flash" && typeof flashTeammateRisk === "function" && flashTeammateRisk(o, lu.to, 96).severe) return false;
    if(isFireNade(nt) || nt === "he"){
      var rad = (isFireNade(nt) ? fireRangePx(nt) : NADE[nt].radius) + 40;
      if(bots.some(function(a){
        if(a.team !== team) return false;
        return a.alive && (DM.hypot(a.x - lu.to.x, a.y - lu.to.y) < rad || (a.post && DM.hypot(a.post.x - lu.to.x, a.post.y - lu.to.y) < rad));
      })) return false;
    }
    var d = pathLenTo(o, lu.from.x, lu.from.y);
    if(d > maxD) return false;
    if(typeof luPathUnsafe === "function" && luPathUnsafe(o, lu.from)) return false;
    distMap[o.id] = d;
    return true;
  }).sort(function(a, c){
    return distMap[a.id] - distMap[c.id];
  });
  for(var ci = 0; ci < cands.length; ci++){
    var cand = cands[ci];
    var realT = isFireNade(lu.type) ? (fireNadeOwned(cand) || lu.type) : lu.type;
    var tSec = distMap[cand.id] / (SPEED * weaponSpeedMul(cand));
    var whyTxt = whyPrefix + " «" + (lu.origin ? lu.origin + " → " : "") + (lu.dest || LU_TYPE[realT] || realT) + "»";
    var res = intentProposeNade(cand, realT, lu.to, whyTxt, {
      lineup: true, from: lu.from, until: tick + Math.max(8, Math.ceil(tSec + 5)) * TICK_HZ, notBefore: 0,
      exec: !!execFlag, tag: reqTag, npm: npm, luZ: isInsta ? null : luZ,
      site: (execFlag || isInsta) ? ((team === "T" && teamTac.T) ? teamTac.T.site : (lu.site || null)) : ((lu.site && lu.site !== "any") ? lu.site : null),
      planEpoch: ((execFlag || isInsta) && team === "T" && teamTac.T) ? teamTac.T.planEpoch : null,
      luId: lu.naiId || lu.id || null,
      posTolPx: lu.posTolPx || null,
      aimYaw: lu.aim && lu.aim.yaw != null ? lu.aim.yaw : null,
      aimPitch: lu.aim && lu.aim.pitch != null ? lu.aim.pitch : null,
      aimDuck: !!(lu.aim && lu.aim.duck),
      naiRunup: lu.runup || null, allowBehind: !!isInsta, skipSelfWhy: true, skipRouteCheck: true, source: isInsta ? "insta" : "nades_ai",
      goal: execFlag ? "exec_isolate" : (npm === "retake" ? "retake" : "block_los")
    });
    if(res.ok){
      logEvent(cand.id + ": " + whyTxt);
      return cand;
    }
  }
  return null;
}
// Тактический выбор лайнапов nades.ai для CT (старт/мид/колл/ретейк) и T (инста мид + добор открытых секторов на выходе)
function naiTacticalTickCT(ct, since){
  var team = "CT";
  if(roundState !== "live" || tick % 16 !== 0) return;
  if(typeof naiIndex !== "function" || !naiIndex().lineups.length) return;
  var cts = bots.filter(function(o){
    if(o.team !== team) return false;
    return o.alive;
  });
  // 1. CT старт/инста/тайминг (мид и сайты) через комбо или одиночные nades.ai
  if(!nadeFlags.naiCtStart && bomb.state !== "planted" && since >= 0 && since <= 18*TICK_HZ && cts.length >= 2){
    var setupId = ct && ct.setup && ct.setup.id;
    var assignedCt = 0, usedLuCt = {};
    ["mid", "A", "B"].forEach(function(sk){
      if(assignedCt >= 2) return;
      var instaCt = naiLineupsBy(team, sk, "insta", null);
      var timedCt = since >= 2*TICK_HZ ? naiLineupsBy(team, sk, "timed", null) : [];
      var cands = instaCt.concat(timedCt).filter(function(lu){
        if(usedLuCt[lu.id] || (lu.pickupOnly && !cts.some(function(o){
          if(o.team !== team) return false;
          return naiBotCanThrow(o, lu);
        }))) return false;
        if(lu.trigger === "insta" && !cts.some(function(o){ return DM.hypot(o.x - lu.from.x, o.y - lu.from.y) <= 220; })) return false;
        if(typeof luOpenToFoe === "function" && luOpenToFoe(lu)) return false;
        if(lu.type !== "flash" && typeof npFoeMaybe === "function" && !npFoeMaybe(team, lu.to)) return false;
        return true;
      }).sort(function(a, c){
        var ia = a.trigger === "insta" ? 0 : 1, ic = c.trigger === "insta" ? 0 : 1;
        if(ia !== ic) return ia - ic;
        var ord = {smoke:0, inc:1, molly:1, he:2, flash:3};
        var sA = (ord[a.type] != null ? ord[a.type] : 4), sC = (ord[c.type] != null ? ord[c.type] : 4);
        return sA - sC;
      });
      var cbList = since >= 2*TICK_HZ && setupId ? naiCombosBy(team, sk, setupId) : [];
      if(cbList.length && cbList[0].slots){
        var cbLu = [];
        cbList[0].slots.forEach(function(sl){ var l0 = naiLineupById(sl.naiId || sl.lid); if(l0 && !l0.q) cbLu.push(l0); });
        cands = cbLu.concat(cands);
      }
      for(var i = 0; i < cands.length && assignedCt < 2; i++){
        if(usedLuCt[cands[i].id]) continue;
        var pk = naiPickAndAssign(team, cts, cands[i], cands[i].trigger === "insta" ? "nades.ai инста" : "nades.ai старт", false, "now", npZoneAt(cands[i].from.x, cands[i].from.y), cands[i].trigger === "insta");
        if(pk){ usedLuCt[cands[i].id] = 1; assignedCt++; break; }
      }
    });
    if(assignedCt >= 2 || since >= 12*TICK_HZ) nadeFlags.naiCtStart = true;
  }
  // 2. CT реакция на колл / ретейк через nades.ai
  var ctCallSite = ct && ct.call && ct.call.count >= 2 && ct.call.site;
  if(bomb.state === "planted" && !nadeFlags.naiCtRetake && cts.length >= 1){
    var rSite = typeof ctBombSite === "function" ? ctBombSite() : ctCallSite;
    if(rSite && !(ct && ct.saving)){
      var retCands = naiLineupsBy(team, rSite, "retake", null).concat(naiLineupsBy(team, rSite, "timed", null).filter(function(l){ return l && l.type !== "smoke"; }));
      var gotR = false;
      for(var ri = 0; ri < retCands.length && !gotR; ri++){
        var rl = retCands[ri];
        if(rl && rl.type === "smoke" && typeof retakeSmokeLineRelevant === "function" && !retakeSmokeLineRelevant(rl.to, rSite)) continue;
        if(naiPickAndAssign(team, cts, rl, "nades.ai ретейк", false, "retake", null)) gotR = true;
      }
      if(gotR || since >= 70*TICK_HZ) nadeFlags.naiCtRetake = true;
    }
  } else if(ctCallSite && !nadeFlags.naiCtCall && bomb.state !== "planted" && cts.length >= 2){
    var callCands = naiLineupsBy(team, ctCallSite, "timed", null).filter(function(lu){
      return lu.type === "smoke" || lu.type === "inc" || lu.type === "he" || lu.type === "flash";
    });
    var gotC = false;
    for(var ci = 0; ci < callCands.length && !gotC; ci++){
      if(naiPickAndAssign(team, cts, callCands[ci], "nades.ai колл", false, "call", null)) gotC = true;
    }
    if(gotC) nadeFlags.naiCtCall = true;
  }
}
function naiTacticalTickT(tt, carrier, since){
  var team = "T";
  var fastInstaWin = !nadeFlags.naiTInsta && since >= 0 && since <= 2 * TICK_HZ && (since <= 4 || tick % 4 === 0);
  if(roundState !== "live" || !tt || (tick % 16 !== 0 && !fastInstaWin)) return;
  if(typeof naiIndex !== "function" || !naiIndex().lineups.length) return;
  var ts = bots.filter(function(o){
    if(o.team !== team) return false;
    return o.alive;
  });
  // 3. T инста (со спавна под выбранное комбо или ранний мид/сайт контроль) при не-раш тактике
  if(!nadeFlags.naiTInsta && tt.tac && tt.tac.style !== "rush" && tt.phase === "setup" && bomb.state !== "planted" && since >= 0 && since <= 8*TICK_HZ && ts.length >= 3){
    var ciInstaSlots = (tt.comboIntent && Array.isArray(tt.comboIntent.slots)) ? tt.comboIntent.slots.filter(function(sl){
      if(!sl || !sl.from) return false;
      var luS = naiLineupById(sl.naiId || sl.lid);
      return (luS && luS.trigger === "insta") || sl.trigger === "insta";
    }) : [];
    if(ciInstaSlots.length){
      var comboInstaCount = 0;
      ciInstaSlots.forEach(function(sl){
        var luS = naiLineupById(sl.naiId || sl.lid);
        if(!luS) return;
        var lidKey = luS.naiId || luS.id;
        if(nadeFlags["naiInsta_" + lidKey]){ comboInstaCount++; return; }
        // Кандидаты по спавну: #1 кто стоит прямо на этой точке спавна (<= 80u, даже entry/carrier), #2 plannedOwner, #3 ближайший T (<= 520u)
        var poolI = ts.filter(function(o){
          var dSp = DM.hypot(o.x - luS.from.x, o.y - luS.from.y);
          if(dSp <= 80) return true;
          if(o.tRole === "lurker" || (carrier && carrier === o)) return false;
          return dSp <= 520;
        }).sort(function(a, c){
          var da = DM.hypot(a.x - luS.from.x, a.y - luS.from.y), dc = DM.hypot(c.x - luS.from.x, c.y - luS.from.y);
          var sa = da <= 80 ? 0 : (sl.plannedOwner === a.id ? 1 : 2);
          var sc = dc <= 80 ? 0 : (sl.plannedOwner === c.id ? 1 : 2);
          return (sa - sc) || (da - dc);
        });
        for(var pi = 0; pi < poolI.length; pi++){
          var pickC = naiPickAndAssign(team, [poolI[pi]], luS, "nades.ai инста", false, "now", null, true);
          if(pickC){
            nadeFlags["naiInsta_" + lidKey] = 1;
            sl.plannedOwner = pickC.id;
            sl.owner = pickC.id;
            sl.status = "assigned";
            comboInstaCount++;
            break;
          }
        }
      });
      if(comboInstaCount >= ciInstaSlots.length || since >= 7*TICK_HZ) nadeFlags.naiTInsta = true;
    } else {
      var instaPool = ts.filter(function(o){
        return o.tRole !== "lurker" && !(carrier && carrier === o);
      });
      var iCands = naiLineupsBy(team, "mid", "insta", "smoke").concat(naiLineupsBy(team, tt.site, "insta", "smoke")).concat(naiLineupsBy(team, "mid", "insta", null));
      var gotI = 0;
      for(var ii = 0; ii < iCands.length && gotI < 2; ii++){
        var pickI = naiPickAndAssign(team, instaPool, iCands[ii], "nades.ai инста", false, "now", null, true);
        if(pickI){
          nadeFlags["naiInsta_" + (iCands[ii].naiId || iCands[ii].id)] = 1;
          gotI++;
        }
      }
      if(gotI >= 2 || since >= 7*TICK_HZ) nadeFlags.naiTInsta = true;
    }
  }
  if(tick % 16 !== 0) return;
  // 4. T добор открытых секторов на выходе, если комбо не закрыло минимум 2 критичных смока
  var preExNow = typeof preExecNow === "function" && preExecNow(tt);
  if(!nadeFlags.naiTExecFill && (!tt.tac || tt.tac.style !== "rush") && (tt.phase === "execute" || preExNow) && bomb.state !== "planted" && ts.length >= 2){
    var ep = tt._execPlan;
    if(!ep || ep.critCount < 2){
      var covE = typeof sectorCoverageEval === "function" ? sectorCoverageEval(tt.site, team) : {open:[]};
      var openE = covE.open || [];
      var nonLurkFillN = ts.filter(function(o){ return o.tRole !== "lurker"; }).length;
      var execPool = ts.filter(function(o){ return o.tRole !== "lurker" && (nonLurkFillN < 2 || o.tRole !== "entry") && !(carrier && carrier === o) && !tCarrierPlantUrgent(o, tt.site, carrier); });
      var eCands = naiLineupsBy(team, tt.site, "exec", "smoke").concat(naiLineupsBy(team, tt.site, "exec", "molly")).sort(function(a, c){
        var tpA = a.type === "smoke" ? 0 : 1, tpC = c.type === "smoke" ? 0 : 1;
        if(tpA !== tpC) return tpA - tpC;
        var minDist = function(l0){
          if(!openE.length) return 0;
          var bestD = 1e9;
          openE.forEach(function(op){ var d = DM.hypot(op.x - l0.to.x, op.y - l0.to.y); if(d < bestD) bestD = d; });
          return bestD;
        };
        return minDist(a) - minDist(c);
      });
      var fillAdded = 0;
      for(var ei = 0; ei < eCands.length && fillAdded < 2; ei++){
        var pickedBot = naiPickAndAssign(team, execPool, eCands[ei], "nades.ai выход", eCands[ei].type === "smoke", eCands[ei].type === "smoke" ? "exec" : "now", null);
        if(pickedBot){
          fillAdded++;
          if(eCands[ei].type === "smoke" && ep && ep.site === tt.site && Array.isArray(ep.slots)){
            var flT = execSlotFlightTicks({ type: "smoke" }, eCands[ei]);
            ep.slots.push({
              type: "smoke", dest: eCands[ei].dest || "",
              lid: eCands[ei].naiId || eCands[ei].id || null,
              owner: pickedBot.id, flightTicks: flT, growTicks: SMOKE_GROW,
              syncThrowTick: tick, impactTick: tick + flT + SMOKE_GROW
            });
            ep.slotsAssigned = ep.slots.length;
            ep.critCount = (ep.critCount || 0) + 1;
          }
        }
      }
      if(fillAdded > 0) nadeFlags.tExecSm = true;
      if(fillAdded > 0 || (tt.phase === "execute" && tt.execStart != null && tick - tt.execStart > 3*TICK_HZ)) nadeFlags.naiTExecFill = true;
    } else {
      nadeFlags.naiTExecFill = true;
    }
  }
}
function utilityEpochPrune(team, curEpoch){
  bots.forEach(function(b){
    if(b.team !== team) return;
    if(!b.alive) return;
    if(b.nadeTask && b.nadeTask.planEpoch && b.nadeTask.planEpoch !== curEpoch){
      if(typeof nadeTaskEnd === "function") nadeTaskEnd(b, "смена эпохи плана", 1, true);
    }
  });
}
function utilityCoordTick(tt, ct, carrier){
  if(roundState !== "live") return;
  var curEpoch = tt && tt.planEpoch ? tt.planEpoch : 1;
  utilityEpochPrune("T", curEpoch);
  if(tt && (!tt.tac || tt.tac.style !== "rush") && (tt.phase === "execute" || (typeof preExecNow === "function" && preExecNow(tt)) || (typeof preExecWalk === "function" && preExecWalk(tt)))){
    execPlanBuild(tt, carrier || null, "T");
  }
  var since = tick - roundStartTick;
  naiTacticalTickCT(ct, since);
  naiTacticalTickT(tt, carrier || null, since);
}
function planRoundReset(){ FLASH_ASK_N = {}; }
