// [хозяева: —] ---------- построение плана комбо-раскидки execPlanBuild (выделено из engine/nades/plan.js, Блок 7.8.3b) ----------
function execPlanBuild(tt, carrier, team, opts){
  team = team || "T";
  opts = opts || {};
  if(!tt || !tt.site || roundState !== "live" || bomb.state === "planted") return null;
  var siteGeo = GEO[tt.site];
  var tsLive = bots.filter(function(b){ return b.team === team && b.alive; });
  var leadCands = tsLive.filter(function(o){ return o.tRole === "entry" || o.tRole === "support"; });
  if(siteGeo && siteGeo.tEntry && leadCands.length > 1){
    leadCands.sort(function(a, c){
      var dA = DM.hypot(a.x - siteGeo.tEntry.x, a.y - siteGeo.tEntry.y) + (a.tRole === "entry" ? -40 : 0);
      var dC = DM.hypot(c.x - siteGeo.tEntry.x, c.y - siteGeo.tEntry.y) + (c.tRole === "entry" ? -40 : 0);
      return dA - dC;
    });
  }
  var entryBot = leadCands[0] || tsLive.filter(function(o){ return o.tRole !== "lurker" && o !== carrier; })[0] || null;
  var entryTravelT = (entryBot && siteGeo && siteGeo.tEntry && typeof evalTravel === "function")
    ? Math.ceil((evalTravel(entryBot, siteGeo.tEntry, {path: true}).sec || 2.5) * TICK_HZ)
    : Math.round(2.5 * TICK_HZ);
  var epNum = tt.planEpoch || 1;
  var key = matchNum + ":" + roundNum + ":" + tt.site + ":" + (tt.tac ? tt.tac.id : "") + ":" + epNum;
  var ep = tt._execPlan;
  if(team === "T" && ep && ep.key !== key && ep.site === tt.site && ep.tacId && tt.tac && ep.tacId !== tt.tac.id && Number(ep.key.split(":")[4] || 1) === epNum){
    ep = execReconcileSameSiteTactic(tt, { id: ep.tacId, name: ep.tacId, site: ep.site, style: ep.mode }, tt.tac, "execPlanBuild: смена тактики на одном сайте", team, carrier);
  }
  if(ep && ep.key === key){
    if(ep.slotsAssigned >= (ep.targetSlots || 4) && (ep.critCount > 0 || nadeFlags.tExecSm)) return ep;
    var winOpen = (tt.phase === "setup" || (tt.execStart != null && tick - tt.execStart <= 3 * TICK_HZ));
    if(ep.slotsAssigned >= 1 && ep.comboId && ep.slotsAssigned < (ep.targetSlots || 4)){
      var canTopUp = (tick - (ep.builtAt || 0) >= 16) && winOpen;
      if(!canTopUp) return ep;
      // Добор незакрытых слотов текущего комбо позже (когда тиммейты вышли из контакта/репозиции)
      var combosTu = typeof naiCombosBy === "function" ? naiCombosBy(team, tt.site, tt.tac && tt.tac.id) : [];
      var curCombo = combosTu.filter(function(c){ return c && c.id === ep.comboId; })[0];
      if(curCombo && Array.isArray(curCombo.slots)){
        var tsTu = bots.filter(function(o){ return o.team === team && o.alive; });
        if(tsTu.length >= 2){
          var memoTu = { p: {}, u: {} };
          var memoPathTu = function(b, pt){ var mk = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memoTu.p[mk] !== undefined ? memoTu.p[mk] : (memoTu.p[mk] = pathLenTo(b, pt.x, pt.y)); };
          var memoUnsafeTu = function(b, pt){ if(typeof luPathUnsafe !== "function") return false; var mk = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memoTu.u[mk] !== undefined ? memoTu.u[mk] : (memoTu.u[mk] = !!luPathUnsafe(b, pt)); };
          var fastLimTu = opts.fast ? 520 : 1180;
          var sitePtTu = SITES[tt.site];
          var spotOkTu = function(candBot, pt0, lu0){
            if(!pt0) return false;
            if(carrier && carrier === candBot && !carrierBackThrowSafe(candBot, pt0, sitePtTu)) return false;
            if(lu0 && typeof luPhysicsValid === "function" && !luPhysicsValid(lu0)) return false;
            if(lu0 && !naiBotCanThrow(candBot, lu0)) return false;
            if(typeof luBehind === "function" && luBehind(candBot, pt0)) return false;
            if(DM.hypot(candBot.x - pt0.x, candBot.y - pt0.y) > fastLimTu) return false;
            if(memoPathTu(candBot, pt0) > fastLimTu) return false;
            if(sitePtTu && !opts.fast){
              var dBsTu = DM.hypot(candBot.x - sitePtTu.x, candBot.y - sitePtTu.y), dPsTu = DM.hypot(pt0.x - sitePtTu.x, pt0.y - sitePtTu.y);
              if(dBsTu < 750 && dPsTu > dBsTu + 450 && memoPathTu(candBot, pt0) > 880) return false;
            }
            return !memoUnsafeTu(candBot, pt0);
          };
          var safeSpotForTu = function(candBot, sl0, lu0, usedIds){
            var luKey = lu0 && (lu0.naiId || lu0.id);
            if(lu0 && (!usedIds || !usedIds[luKey]) && (!lu0.mv || lu0.mv === "none") && spotOkTu(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
            var alt = typeof naiSafeAltLineup === "function" ? naiSafeAltLineup(candBot, team, tt.site, "exec", sl0.type, sl0.to, usedIds) : null;
            if(alt && (!alt.mv || alt.mv === "none") && spotOkTu(candBot, alt.from, alt)) return {from: alt.from, lu: alt};
            if((!usedIds || !usedIds[luKey]) && spotOkTu(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
            return (alt && spotOkTu(candBot, alt.from, alt)) ? {from: alt.from, lu: alt} : null;
          };
          var botChainsTu = {}, usedNaiIdsTu = {}, coveredKey = {};
          (ep.slots || []).forEach(function(es){
            if(!es || es.status === "cancelled" || es.status === "void") return;
            if(es.lid) usedNaiIdsTu[es.lid] = 1;
            coveredKey[(isFireNade(es.type) ? "molly" : es.type) + "|" + (es.dest || "")] = 1;
          });
          tsTu.forEach(function(ob){
            [ob.nadeTask].concat(ob.nadeQueue || []).forEach(function(tk){
              if(!tk) return;
              if(tk.luId) usedNaiIdsTu[tk.luId] = 1;
              if(tk.lineup && tk.from){
                var ch0 = botChainsTu[ob.id] || (botChainsTu[ob.id] = []);
                ch0.push({ from: tk.from, throwTick: tk.notBefore || tick });
              }
            });
          });
          var slotPriTu = function(t){ return t === "smoke" ? 0 : (t === "molly" || t === "inc" ? 1 : 2); };
          var missingSlots = curCombo.slots.filter(function(sl){
            var slLid = sl.naiId || sl.lid;
            var slKey = (isFireNade(sl.type) ? "molly" : sl.type) + "|" + (sl.dest || "");
            return !(slLid && usedNaiIdsTu[slLid]) && !coveredKey[slKey];
          }).sort(function(p1, p2){
            return (slotPriTu(p1["type"]) - slotPriTu(p2["type"])) || (p1.clk - p2.clk) || (p1.idx - p2.idx);
          });
          var cModeTu = ep.mode || comboModeOf(curCombo, tt.tac);
          var baseImpactTu = (tt.phase === "setup" && tt.execTick) ? Math.max(tick + 120, tt.execTick) : (tick + (cModeTu === "pop" ? 120 : 180));
          var smokeEtaTu = 0;
          (ep.slots || []).forEach(function(es){
            if(es && es.type === "smoke" && es.impactTick != null) smokeEtaTu = Math.max(smokeEtaTu, es.impactTick);
          });
          var intentMapTu = {};
          if(tt.comboIntent && tt.comboIntent.comboId === curCombo.id && Array.isArray(tt.comboIntent.slots)){
            tt.comboIntent.slots.forEach(function(cs){
              if(!cs || !cs.plannedOwner) return;
              if(cs.idx != null) intentMapTu["i:" + cs.idx] = cs.plannedOwner;
              var clid = cs.naiId || cs.lid; if(clid) intentMapTu["l:" + clid] = cs.plannedOwner;
              intentMapTu["k:" + (isFireNade(cs.type) ? "molly" : cs.type) + "|" + (cs.dest || "")] = cs.plannedOwner;
            });
          }
          missingSlots.forEach(function(sl){
            var lu = typeof naiLineupById === "function" ? naiLineupById(sl.naiId || sl.lid) : null;
            if(lu && lu.pickupOnly && !tsTu.some(function(o){ return o.team === team && naiBotCanThrow(o, lu); })) return;
            if(sl.type === "smoke" && smokeCovered(sl.to.x, sl.to.y, team, sl.to.z)) return;
            var targetImpact = execSlotTargetImpact(sl.type, baseImpactTu, smokeEtaTu, entryTravelT);
            var slOwnTu = sl.plannedOwner || intentMapTu["i:" + sl.idx] || intentMapTu["l:" + (sl.naiId || sl.lid)] || intentMapTu["k:" + (isFireNade(sl.type) ? "molly" : sl.type) + "|" + (sl.dest || "")] || null;
            var slEvalTu = slOwnTu ? Object.assign({}, sl, { plannedOwner: slOwnTu }) : sl;
            var evals = [];
            var nonLurkTuN = tsTu.filter(function(o){ return o.tRole !== "lurker"; }).length;
            var tEntTu = (tt.site && GEO[tt.site] && GEO[tt.site].tEntry) ? GEO[tt.site].tEntry : sitePtTu;
            tsTu.forEach(function(ob){
              if(ob.team !== team || ob.tRole === "lurker" || ob.planting || ob.defusing || ob._sawEnemy) return;
              if(tCarrierPlantUrgent(ob, tt.site, carrier)) return;
              if(nonLurkTuN >= 2 && ob.tRole === "entry" && (sl.type !== "flash" || (tEntTu && DM.hypot(sl.from.x - tEntTu.x, sl.from.y - tEntTu.y) > 220) || DM.hypot(ob.x - sl.from.x, ob.y - sl.from.y) > 120)) return;
              if(ob.post && /^(plantspot|fetch|save|contact|tradeR)/.test(ob.post.tag)) return;
              if(typeof taskCanSet === "function" && !taskCanSet(ob, "lineup:exec")) return;
              if(sitePtTu && onSite(sitePtTu, ob.x, ob.y) && DM.hypot(sl.from.x - sitePtTu.x, sl.from.y - sitePtTu.y) > DM.hypot(ob.x - sitePtTu.x, ob.y - sitePtTu.y) + 180) return;
              var tp = isFireNade(sl.type) ? fireNadeOwned(ob) : sl.type;
              if(!tp || !ob.nades) return;
              var canonTp = isFireNade(tp) ? "molly" : tp;
              var sameCanon = function(tp0){ return canonTp === "molly" ? isFireNade(tp0) : tp0 === tp; };
              var busyCnt = (ob.nadeTask && sameCanon(ob.nadeTask.type) ? 1 : 0) + (ob.nadeQueue || []).filter(function(q){ return sameCanon(q.type); }).length;
              var ownedCnt = canonTp === "molly" ? fireNadeCount(ob.nades) : (ob.nades[tp] || 0);
              if(ownedCnt - busyCnt <= 0) return;
              if(!npCanUse(ob, tp, "exec", null, "*")) return;
              if(ob.nadeTask && !ob.nadeTask.lineup) return;
              var sp = safeSpotForTu(ob, sl, lu, usedNaiIdsTu);
              if(!sp) return;
              var ev = execEvalAssign(ob, slEvalTu, sp.from, sp.lu, botChainsTu[ob.id] || [], baseImpactTu, targetImpact, carrier, sitePtTu, memoPathTu, memoUnsafeTu);
              if(ev) evals.push(ev);
            });
            evals.sort(function(p1, p2){ return p1.score - p2.score; });
            for(var ci = 0; ci < evals.length; ci++){
              var pickEv = evals[ci], pickB = pickEv.bot, useFrom = pickEv.from, useLu = pickEv.lu, realType = pickEv.realType;
              var nbTick = Math.max(tick, pickEv.nbTick);
              var untilTick = Math.max(pickEv.untilTick, nbTick + 7*TICK_HZ);
              var whyTxt = "комбо «" + (curCombo.label || sl.dest || realType) + "» → " + (sl.dest || "");
              var goalTag = realType === "smoke" ? "exec_isolate" : isFireNade(realType) ? "clear_angle" : realType === "flash" ? "flash_peek" : "tactical";
              var canonKey = isFireNade(realType) ? "molly" : realType;
              var npHit = (pickB._nplan || []).filter(function(x){ return x && (isFireNade(x.t) ? canonKey === "molly" : x.t === realType) && x.boughtAt != null; })[0];
              var res = intentProposeNade(pickB, realType, sl.to, whyTxt, {
                lineup: true, from: useFrom, until: untilTick, notBefore: nbTick,
                exec: true, npm: "exec", bkey: "T.exec.combo." + sl.idx,
                comboId: curCombo.id, site: tt.site, planEpoch: epNum,
                luId: (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid || null,
                posTolPx: (useLu && useLu.posTolPx) ? useLu.posTolPx : null,
                aimYaw: (useLu && useLu.aim && useLu.aim.yaw != null) ? useLu.aim.yaw : null,
                aimPitch: (useLu && useLu.aim && useLu.aim.pitch != null) ? useLu.aim.pitch : null,
                aimDuck: !!(useLu && useLu.aim && useLu.aim.duck),
                naiRunup: (useLu && useLu.runup) ? useLu.runup : null,
                plannedAt: (tt.comboIntent && tt.comboIntent.plannedAt != null) ? tt.comboIntent.plannedAt : tick,
                boughtAt: npHit ? npHit.boughtAt : null,
                peekFor: (realType === "flash" && entryBot && entryBot !== pickB) ? entryBot.id : null,
                allowQueue: true, maxQueue: 4, skipSelfWhy: true, skipRouteCheck: true,
                source: "combo", goal: goalTag
              });
              if(res.ok){
                var ch = botChainsTu[pickB.id] || (botChainsTu[pickB.id] = []);
                ch.push({ from: useFrom, throwTick: nbTick });
                var uId = (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid;
                if(uId) usedNaiIdsTu[uId] = 1;
                coveredKey[(isFireNade(realType) ? "molly" : realType) + "|" + (sl.dest || "")] = 1;
                if(realType === "smoke") smokeEtaTu = Math.max(smokeEtaTu, pickEv.arrivalImpact);
                ep.slots.push({
                  uid: "sl:" + epNum + ":" + (sl.idx != null ? sl.idx : ep.slots.length) + ":" + (uId || realType) + ":" + pickB.id,
                  type: realType, dest: sl.dest || "", lid: uId || null,
                  owner: pickB.id, flightTicks: pickEv.flightT, growTicks: pickEv.growT,
                  from: useFrom ? {x: useFrom.x, y: useFrom.y, z: useFrom.z} : null,
                  to: sl.to ? {x: sl.to.x, y: sl.to.y, z: sl.to.z} : null,
                  syncThrowTick: nbTick, impactTick: pickEv.arrivalImpact,
                  status: "assigned", thrownTick: null, effectTick: null
                });
                ep.slotsAssigned = ep.slots.length;
                if(realType === "smoke"){ ep.critCount = (ep.critCount || 0) + 1; nadeFlags.tExecSm = true; }
                if(realType === "flash" && !nadeFlags.peekFlashPlanned) nadeFlags.peekFlashPlanned = tick;
                break;
              }
            }
          });
          if(tt.comboIntent){
            var mTu = ep.slots.slice();
            (tt.comboIntent.slots || []).forEach(function(ps){
              if(ps && !mTu.some(function(ms){ return ms.type === ps.type && ms.dest === ps.dest; })) mTu.push(ps);
            });
            tt.comboIntent.slots = mTu;
          }
        }
      }
      ep.builtAt = tick;
      return ep;
    }
    var canRetry = ep.variant !== "late_skip" && (tick - (ep.builtAt || 0) >= 24) && winOpen;
    if(!canRetry) return ep;
  }
  if(!opts.fast && tt.phase === "execute" && tt.execStart != null && tick - tt.execStart > 3 * TICK_HZ && (!tt._execPlan || tt._execPlan.slotsAssigned === 0)){
    tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, mode: (tt.tac && tt.tac.style) || "exec", slotsAssigned: 0, critCount: 0, variant: "late_skip", slots: [], builtAt: tick};
    return tt._execPlan;
  }
  var ts = bots.filter(function(b){ return b.team === team && b.alive; });
  if(ts.length < 2){ tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, mode: (tt.tac && tt.tac.style) || "exec", slotsAssigned: 0, critCount: 0, variant: "none", slots: [], builtAt: tick}; return tt._execPlan; }
  var cov = typeof sectorCoverageEval === "function" ? sectorCoverageEval(tt.site, team) : {open:[]};
  var combos = typeof naiCombosBy === "function" ? naiCombosBy(team, tt.site, tt.tac && tt.tac.id) : [];
  var memo = { p: {}, u: {} };
  var memoPath = function(b, pt){ var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memo.p[k] !== undefined ? memo.p[k] : (memo.p[k] = pathLenTo(b, pt.x, pt.y)); };
  var memoUnsafe = function(b, pt){ if(typeof luPathUnsafe !== "function") return false; var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memo.u[k] !== undefined ? memo.u[k] : (memo.u[k] = !!luPathUnsafe(b, pt)); };
  var scoredCombos = [];
  combos.forEach(function(c){
    var ev = execPlanScoreCombo(c, cov.open || [], ts, carrier, team, tt.tac && tt.tac.id, memo, opts);
    if(ev) scoredCombos.push(ev);
  });
  scoredCombos.sort(function(a, b){ return b.score - a.score; });
  if(!scoredCombos.length){
    tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, mode: (tt.tac && tt.tac.style) || "exec", slotsAssigned: 0, critCount: 0, variant: "fallback", slots: [], builtAt: tick};
    return tt._execPlan;
  }
  if(tt._execPlan && tt._execPlan.comboId && scoredCombos[0].combo.id !== tt._execPlan.comboId && tt._execPlan.slotsAssigned > 0){
    if(typeof decisionGateTry === "function" && !decisionGateTry(team, "execCombo", { commitmentTicks: 96, gain: scoredCombos[0].score, switchingCost: 8, reason: "пересмотр комбо" }).ok){
      return tt._execPlan;
    }
  }
  var best = scoredCombos[0], assigned = 0, critCount = 0, assignedSlots = [], flashAssigned = false;
  var fastLim = opts.fast ? 760 : 1280;
  var sitePt = SITES[tt.site];
  var spotOk = function(candBot, pt0, lu0){
    if(!pt0) return false;
    if(carrier && carrier === candBot && (tCarrierPlantUrgent(candBot, tt.site, carrier) || !carrierBackThrowSafe(candBot, pt0, sitePt))) return false;
    if(lu0 && typeof luPhysicsValid === "function" && !luPhysicsValid(lu0)) return false;
    if(lu0 && !naiBotCanThrow(candBot, lu0)) return false;
    if(typeof luBehind === "function" && luBehind(candBot, pt0)) return false;
    if(DM.hypot(candBot.x - pt0.x, candBot.y - pt0.y) > fastLim) return false;
    if(memoPath(candBot, pt0) > fastLim) return false;
    if(sitePt && !opts.fast){
      var dBs = DM.hypot(candBot.x - sitePt.x, candBot.y - sitePt.y), dPs = DM.hypot(pt0.x - sitePt.x, pt0.y - sitePt.y);
      if(dBs < 750 && dPs > dBs + 450 && memoPath(candBot, pt0) > 880) return false;
    }
    return !memoUnsafe(candBot, pt0);
  };
  var safeSpotFor = function(candBot, sl0, lu0, usedIds){
    var luKey = lu0 && (lu0.naiId || lu0.id);
    if(lu0 && (!usedIds || !usedIds[luKey]) && (!lu0.mv || lu0.mv === "none") && spotOk(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
    var alt = typeof naiSafeAltLineup === "function" ? naiSafeAltLineup(candBot, team, tt.site, "exec", sl0.type, sl0.to, usedIds) : null;
    if(alt && (!alt.mv || alt.mv === "none") && spotOk(candBot, alt.from, alt)) return {from: alt.from, lu: alt};
    if((!usedIds || !usedIds[luKey]) && spotOk(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
    return (alt && spotOk(candBot, alt.from, alt)) ? {from: alt.from, lu: alt} : null;
  };
  var runComboPlan = function(cand, commit){
    var cModeL = cand.mode || "exec";
    var lAssigned = 0, lCrit = 0, lSlots = [], lFlash = false, lSmokeEta = 0;
    var usedStock = {}, botChains = {}, usedNaiIds = {};
    ts.forEach(function(ob){
      [ob.nadeTask].concat(ob.nadeQueue || []).forEach(function(tk){
        if(!tk) return;
        if(tk.luId) usedNaiIds[tk.luId] = 1;
        if(tk.lineup && tk.from){
          var ch0 = botChains[ob.id] || (botChains[ob.id] = []);
          ch0.push({ from: tk.from, throwTick: tk.notBefore || tick });
        }
      });
    });
    var slotPri = function(t){ return t === "smoke" ? 0 : (t === "molly" || t === "inc" ? 1 : 2); };
    var sortedSlots = cand.slots.slice().sort(function(a, b){
      return (slotPri(a["type"]) - slotPri(b["type"])) || (a.clk - b.clk) || (a.idx - b.idx);
    });
    var intentMap = {};
    if(tt.comboIntent && tt.comboIntent.comboId === cand.combo.id && Array.isArray(tt.comboIntent.slots)){
      tt.comboIntent.slots.forEach(function(cs){
        if(!cs || !cs.plannedOwner) return;
        if(cs.idx != null) intentMap["i:" + cs.idx] = cs.plannedOwner;
        var clid = cs.naiId || cs.lid; if(clid) intentMap["l:" + clid] = cs.plannedOwner;
        intentMap["k:" + (isFireNade(cs.type) ? "molly" : cs.type) + "|" + (cs.dest || "")] = cs.plannedOwner;
      });
    }
    var baseImpactTick = (tt.phase === "setup" && tt.execTick) ? Math.max(tick + 120, tt.execTick) : (tick + (cModeL === "pop" ? 120 : 180));
    sortedSlots.forEach(function(sl){
      var lu = typeof naiLineupById === "function" ? naiLineupById(sl.naiId || sl.lid) : null;
      var luKeyI = (lu && (lu.naiId || lu.id)) || sl.naiId || sl.lid || null;
      if(lu && lu.trigger === "insta"){
        var instaDone = !!(luKeyI && nadeFlags["naiInsta_" + luKeyI]) || (sl.type === "smoke" && smokeCovered(sl.to.x, sl.to.y, team, sl.to.z));
        if(instaDone){
          var iOwner = (tt.comboIntent && Array.isArray(tt.comboIntent.slots) && tt.comboIntent.slots.filter(function(cs){ return cs && (cs.naiId || cs.lid) === luKeyI && cs.plannedOwner; })[0]);
          lAssigned++;
          if(sl.type === "smoke") lCrit++;
          if(sl.type === "flash") lFlash = true;
          lSlots.push({
            type: sl.type, dest: sl.dest || "", lid: luKeyI,
            owner: (iOwner && iOwner.plannedOwner) || sl.plannedOwner || null,
            from: sl.from ? {x: sl.from.x, y: sl.from.y, z: sl.from.z} : null,
            to: sl.to ? {x: sl.to.x, y: sl.to.y, z: sl.to.z} : null,
            flightTicks: execSlotFlightTicks(sl, lu), growTicks: sl.type === "smoke" ? SMOKE_GROW : 0,
            syncThrowTick: roundStartTick, impactTick: roundStartTick + execSlotFlightTicks(sl, lu),
            status: "effect", thrownTick: roundStartTick, effectTick: tick
          });
          return;
        }
      }
      if(lu && lu.pickupOnly && !ts.some(function(o){ return o.team === team && naiBotCanThrow(o, lu); })) return;
      if(sl.type === "smoke" && smokeCovered(sl.to.x, sl.to.y, team, sl.to.z)) return;
      var targetImpact = execSlotTargetImpact(sl.type, baseImpactTick, lSmokeEta, entryTravelT);
      var slOwn = sl.plannedOwner || intentMap["i:" + sl.idx] || intentMap["l:" + (sl.naiId || sl.lid)] || intentMap["k:" + (isFireNade(sl.type) ? "molly" : sl.type) + "|" + (sl.dest || "")] || null;
      var slEval = slOwn ? Object.assign({}, sl, { plannedOwner: slOwn }) : sl;
      var evals = [];
      var nonLurkInitN = ts.filter(function(o){ return o.tRole !== "lurker"; }).length;
      var tEntInit = (tt.site && GEO[tt.site] && GEO[tt.site].tEntry) ? GEO[tt.site].tEntry : sitePt;
      ts.forEach(function(b){
        if(b.team !== team || b.tRole === "lurker" || b.planting || b.defusing || b._sawEnemy) return;
        if(tCarrierPlantUrgent(b, tt.site, carrier)) return;
        if(nonLurkInitN >= 2 && b.tRole === "entry" && (sl.type !== "flash" || (tEntInit && DM.hypot(sl.from.x - tEntInit.x, sl.from.y - tEntInit.y) > 220) || DM.hypot(b.x - sl.from.x, b.y - sl.from.y) > 120)) return;
        if(b.post && /^(plantspot|fetch|save|contact|tradeR)/.test(b.post.tag)) return;
        if(typeof taskCanSet === "function" && !taskCanSet(b, "lineup:exec")) return;
        if(sitePt && onSite(sitePt, b.x, b.y) && DM.hypot(sl.from.x - sitePt.x, sl.from.y - sitePt.y) > DM.hypot(b.x - sitePt.x, b.y - sitePt.y) + 180) return;
        var tp = isFireNade(sl.type) ? fireNadeOwned(b) : sl.type;
        if(!tp || !b.nades) return;
        var canonB = isFireNade(tp) ? "molly" : tp;
        var sameCanon = function(tp0){ return canonB === "molly" ? isFireNade(tp0) : tp0 === tp; };
        var busyExisting = (b.nadeTask && sameCanon(b.nadeTask.type) ? 1 : 0) + (b.nadeQueue || []).filter(function(q){ return sameCanon(q.type); }).length;
        if((b.nades[tp] || 0) - busyExisting - (usedStock[b.id + "|" + tp] || 0) <= 0) return;
        if(!npCanUse(b, tp, "exec", null, "*")) return;
        if(b.nadeTask && !b.nadeTask.lineup) return;
        var sp = safeSpotFor(b, sl, lu, usedNaiIds);
        if(!sp) return;
        var ev = execEvalAssign(b, slEval, sp.from, sp.lu, botChains[b.id] || [], baseImpactTick, targetImpact, carrier, sitePt, memoPath, memoUnsafe);
        if(ev) evals.push(ev);
      });
      evals.sort(function(a, c){ return a.score - c.score; });
      for(var ci = 0; ci < evals.length; ci++){
        var pickEv = evals[ci], pickB = pickEv.bot, useFrom = pickEv.from, useLu = pickEv.lu, realType = pickEv.realType;
        var nbTick = Math.max(tick, pickEv.nbTick);
        var untilTick = Math.max(pickEv.untilTick, nbTick + 7*TICK_HZ);
        var okSlot = true;
        if(commit){
          var whyTxt = "комбо «" + (cand.combo.label || sl.dest || realType) + "» → " + (sl.dest || "");
          var goalTag = realType === "smoke" ? "exec_isolate" : isFireNade(realType) ? "clear_angle" : realType === "flash" ? "flash_peek" : "tactical";
          var canonKey = isFireNade(realType) ? "molly" : realType;
          var npHit = (pickB._nplan || []).filter(function(x){ return x && (isFireNade(x.t) ? canonKey === "molly" : x.t === realType) && x.boughtAt != null; })[0];
          var res = intentProposeNade(pickB, realType, sl.to, whyTxt, {
            lineup: true, from: useFrom, until: untilTick, notBefore: nbTick,
            exec: true, npm: "exec", bkey: "T.exec.combo." + sl.idx,
            comboId: cand.combo.id, site: tt.site, planEpoch: epNum,
            luId: (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid || null,
            posTolPx: (useLu && useLu.posTolPx) ? useLu.posTolPx : null,
            aimYaw: (useLu && useLu.aim && useLu.aim.yaw != null) ? useLu.aim.yaw : null,
            aimPitch: (useLu && useLu.aim && useLu.aim.pitch != null) ? useLu.aim.pitch : null,
            aimDuck: !!(useLu && useLu.aim && useLu.aim.duck),
            naiRunup: (useLu && useLu.runup) ? useLu.runup : null,
            plannedAt: (tt.comboIntent && tt.comboIntent.plannedAt != null) ? tt.comboIntent.plannedAt : tick,
            boughtAt: npHit ? npHit.boughtAt : null,
            peekFor: (realType === "flash" && entryBot && entryBot !== pickB) ? entryBot.id : null,
            allowQueue: true, maxQueue: 4, skipSelfWhy: true, skipRouteCheck: true,
            source: "combo", goal: goalTag
          });
          okSlot = !!res.ok;
        }
        if(okSlot){
          if(!commit) usedStock[pickB.id + "|" + realType] = (usedStock[pickB.id + "|" + realType] || 0) + 1;
          var ch = botChains[pickB.id] || (botChains[pickB.id] = []);
          ch.push({ from: useFrom, throwTick: nbTick });
          var uId = (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid;
          if(uId) usedNaiIds[uId] = 1;
          lAssigned++;
          if(realType === "smoke"){ lCrit++; lSmokeEta = Math.max(lSmokeEta, pickEv.arrivalImpact); }
          if(realType === "flash") lFlash = true;
          lSlots.push({
            uid: "sl:" + epNum + ":" + (sl.idx != null ? sl.idx : lSlots.length) + ":" + (uId || realType) + ":" + pickB.id,
            type: realType, dest: sl.dest || "", lid: uId || null,
            owner: pickB.id, flightTicks: pickEv.flightT, growTicks: pickEv.growT,
            from: useFrom ? {x: useFrom.x, y: useFrom.y, z: useFrom.z} : null,
            to: sl.to ? {x: sl.to.x, y: sl.to.y, z: sl.to.z} : null,
            syncThrowTick: nbTick, impactTick: pickEv.arrivalImpact,
            status: "assigned", thrownTick: null, effectTick: null
          });
          break;
        }
      }
    });
    return { assigned: lAssigned, critCount: lCrit, flashAssigned: lFlash, slots: lSlots };
  };
  var bestPick = null, bestPickEval = -1e9;
  var aliveNonLurk = ts.filter(function(o){ return o.tRole !== "lurker"; }).length;
  var liveNonLurkSmokes = ts.reduce(function(acc, o){
    return acc + ((o.tRole !== "lurker" && o.nades) ? (o.nades.smoke || 0) : 0);
  }, 0);
  var oldHasNonInstaSmoke = !!(tt.comboIntent && Array.isArray(tt.comboIntent.slots) &&
    tt.comboIntent.slots.some(function(s){ return s && s.type === "smoke" && s.trigger !== "insta"; }));
  for(var kIdx = 0; kIdx < Math.min(5, scoredCombos.length); kIdx++){
    var cand = scoredCombos[kIdx];
    var dry = runComboPlan(cand, false);
    if(dry.assigned <= 0) continue;
    var singleStubPen = (dry.assigned === 1 && cand.slots.length >= 2 && aliveNonLurk >= 2) ? -18 : 0;
    var intentBonus = (tt.comboIntent && tt.comboIntent.comboId === cand.combo.id && dry.assigned >= 2) ? 6 : 0;
    var evScore = dry.critCount * 10 + (dry.flashAssigned ? 4 : 0) + dry.assigned * 3 + intentBonus + singleStubPen + cand.score * 0.1;
    if(evScore > bestPickEval){ bestPickEval = evScore; bestPick = cand; }
  }
  if(bestPick){
    best = bestPick;
    var applied = runComboPlan(best, true);
    assigned = applied.assigned; critCount = applied.critCount;
    assignedSlots = applied.slots; flashAssigned = applied.flashAssigned;
  }
  if(assigned > 0){
    if(critCount > 0) nadeFlags.tExecSm = true;
    if(flashAssigned && !nadeFlags.peekFlashPlanned) nadeFlags.peekFlashPlanned = tick;
    logEvent("T: командный план выхода на " + tt.site + " [" + (best.mode || "exec") + "] — комбо «" + best.combo.label + "» (" + best.variant + ", слотов: " + assigned + ")");
  }
  var keepOldMulti = !!(assigned === 1 && aliveNonLurk >= 2 && tt.comboIntent && tt.comboIntent.site === tt.site && Array.isArray(tt.comboIntent.slots) && tt.comboIntent.slots.length >= 2 && tt.phase === "setup" && (!oldHasNonInstaSmoke || liveNonLurkSmokes > 0));
  var planComboId = keepOldMulti ? tt.comboIntent.comboId : best.combo.id;
  var planLabel = keepOldMulti ? tt.comboIntent.label : best.combo.label;
  var planCatSlots = (keepOldMulti && tt.comboIntent.catalogSlots) ? tt.comboIntent.catalogSlots : (best.catalogSlots || (best.combo && Array.isArray(best.combo.slots) ? best.combo.slots.length : best.slots.length));
  var planReqSlots = (keepOldMulti && tt.comboIntent.requiredSlots != null) ? tt.comboIntent.requiredSlots : (best.requiredSlots != null ? best.requiredSlots : critCount || best.slots.length);
  var planOptSlots = Math.max(0, planCatSlots - planReqSlots);
  tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, planEpoch: epNum, mode: best.mode || "exec", comboId: planComboId, label: planLabel, variant: best.variant, catalogSlots: planCatSlots, requiredSlots: planReqSlots, optionalSlots: planOptSlots, targetSlots: best.slots.length, slotsAssigned: assigned, critCount: critCount, slots: assignedSlots, builtAt: tick};
  var prevIntent = (tt.comboIntent && tt.comboIntent.comboId === planComboId) ? tt.comboIntent : null;
  var prevSlots = (prevIntent && Array.isArray(prevIntent.slots)) ? prevIntent.slots : [];
  var wingConflict = function(list, ownerId, fromPt){
    if(!ownerId || !fromPt) return false;
    return list.some(function(ms){
      if(!ms || (ms.plannedOwner || ms.owner) !== ownerId || !ms.from) return false;
      var nd = typeof npNavDistPts === "function" ? npNavDistPts(ms.from, fromPt, "T") : DM.hypot(ms.from.x - fromPt.x, ms.from.y - fromPt.y);
      return !isFinite(nd) || nd > 450;
    });
  };
  var mergedSlots = [];
  assignedSlots.forEach(function(as){
    var matchP = prevSlots.filter(function(ps){ return ps && ps.type === as.type && ps.dest === as.dest; })[0];
    var candAs = (matchP && matchP.plannedOwner && !as.plannedOwner && !wingConflict(mergedSlots, matchP.plannedOwner, as.from))
      ? Object.assign({}, as, { plannedOwner: matchP.plannedOwner })
      : as;
    mergedSlots.push(candAs);
  });
  prevSlots.forEach(function(ps){
    if(!ps) return;
    if(liveNonLurkSmokes === 0 && ps.type === "smoke" && ps.trigger !== "insta") return;
    if(!mergedSlots.some(function(ms){ return ms.type === ps.type && ms.dest === ps.dest; })){
      var keepOwner = ps.plannedOwner && !wingConflict(mergedSlots, ps.plannedOwner, ps.from) ? ps.plannedOwner : null;
      mergedSlots.push(keepOwner === ps.plannedOwner ? ps : Object.assign({}, ps, { plannedOwner: null }));
    }
  });
  var countNeededSlots = function(slotList){
    return slotList.reduce(function(acc, s){
      var k = isFireNade(s.type) ? "molly" : s.type;
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {smoke:0, flash:0, molly:0, he:0});
  };
  var calcNeeded = (prevIntent && prevIntent.needed && !(liveNonLurkSmokes === 0 && oldHasNonInstaSmoke))
    ? prevIntent.needed
    : countNeededSlots((liveNonLurkSmokes === 0 && oldHasNonInstaSmoke) ? mergedSlots : best.combo.slots);
  tt.comboIntent = Object.assign({}, tt.comboIntent || {}, { site: tt.site, mode: best.mode || "exec", comboId: planComboId, label: planLabel, needed: calcNeeded, slots: mergedSlots });
  return tt._execPlan;
}
