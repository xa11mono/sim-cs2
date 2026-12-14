// [хозяева: —] ---------- оценка и пересогласование комбо-раскидки выхода (выделено из engine/nades/plan.js, Блок 7.8.3b) ----------
function comboModeOf(combo, tac){
  var txt = String((combo && (combo.label || combo.name)) || "").toLowerCase();
  var st = (tac && tac.style) || "";
  if(/\bfake\b/.test(txt) || st === "fake") return "fake";
  if(/\bpop\b/.test(txt)) return "pop";
  if(/\btake\b/.test(txt)) return "take";
  if(/\bsplit\b/.test(txt) || st === "split") return "split";
  return "exec";
}
function carrierBackThrowSafe(bot, fromPt, sitePt){
  if(!bot || !fromPt) return false;
  if(typeof luPathUnsafe === "function" && luPathUnsafe(bot, fromPt)) return false;
  if(sitePt){
    if(onSite(sitePt, fromPt.x, fromPt.y)) return false;
    var dFromSite = DM.hypot(fromPt.x - sitePt.x, fromPt.y - sitePt.y);
    var lead = bots.filter(function(o){ return o !== bot && o.team === bot.team && o.alive && (o.tRole === "entry" || o.tRole === "support"); });
    var minLeadD = lead.length ? Math.min.apply(null, lead.map(function(o){ return DM.hypot(o.x - sitePt.x, o.y - sitePt.y); })) : 0;
    if(dFromSite < 520 && (!lead.length || dFromSite < minLeadD + 20)) return false;
  }
  if(typeof kvLast === "function"){
    var BL = kvLast(bot.team) || {};
    var fz = fromPt.z != null ? fromPt.z : visFloorAt(fromPt.x, fromPt.y, bot.z);
    for(var eid in BL){
      var f = BL[eid];
      if(!f || tick - f.tick > 6*TICK_HZ) continue;
      if(DM.hypot(f.x - fromPt.x, f.y - fromPt.y) < 1050 && hasLOS(f.x, f.y, fromPt.x, fromPt.y, f.z != null ? f.z : visFloorAt(f.x, f.y, fz), fz)) return false;
    }
  }
  return true;
}
function execPickInitialCombo(tac, team, rt){
  team = team || "T";
  rt = rt || (teamEco[team] && teamEco[team].roundType) || "full";
  var emptyNeed = { smoke: 0, flash: 0, molly: 0, he: 0 };
  if(!tac || !tac.site || rt === "eco" || tac.style === "rush"){
    return { mode: (tac && tac.style) || "exec", comboId: null, label: tac ? tac.name : "", needed: emptyNeed, slots: [], variant: "none", plannedAt: tick };
  }
  var combos = typeof naiCombosBy === "function" ? naiCombosBy(team, tac.site, tac.id) : [];
  if(!combos.length){
    return { mode: tac.style || "exec", comboId: null, label: tac.name, needed: emptyNeed, slots: [], variant: "none", plannedAt: tick };
  }
  var ps = bots.filter(function(o){ return o.team === team && o.tRole !== "lurker"; });
  var totalFree = 0, inv = { smoke: 0, flash: 0, molly: 0, he: 0 };
  ps.forEach(function(o){
    var n = o.nades || {};
    inv.smoke += n.smoke || 0; inv.flash += n.flash || 0;
    inv.molly += typeof fireNadeCount === "function" ? fireNadeCount(n) : ((n.molly || 0) + (n.inc || 0));
    inv.he += n.he || 0;
    var curT = o.primary && WEAPONS[o.primary] ? WEAPONS[o.primary].tier : -1;
    var hpA = typeof armorHpOf === "function" ? armorHpOf(o) : (o.armor ? 100 : 0);
    var mg = 0;
    if(rt === "full"){
      if(curT < 5) mg += WEAPONS[team === "CT" ? "FAMAS" : "GALIL"].price;
      if(hpA < ARMOR_REBUY.tight) mg += ARMOR_PRICE;
    } else if(rt === "force" || rt === "half"){
      if(curT < 4) mg += (typeof smgFor === "function" ? smgFor(team, o).price : 1250);
      if(hpA < ARMOR_REBUY.force) mg += ARMOR_PRICE;
    } else if(rt === "pistol"){
      mg = 400;
    }
    totalFree += Math.max(0, (o.money || 0) - mg);
  });
  var slotCost = function(slots){
    var need = { smoke: 0, flash: 0, molly: 0, he: 0 }, sumC = 0;
    slots.forEach(function(s){
      var tp = isFireNade(s.type) ? "molly" : s.type;
      need[tp] = (need[tp] || 0) + 1;
    });
    ["smoke", "flash", "molly", "he"].forEach(function(tp){
      var buyCnt = Math.max(0, need[tp] - (inv[tp] || 0));
      sumC += buyCnt * nadePrice(isFireNade(tp) ? fireNadeForTeam(team) : tp, team);
    });
    return { need: need, cost: sumC };
  };
  var buyTierOrd = { pistol: 0, eco: 1, half: 2, force: 2, full: 3 };
  var curOrd = buyTierOrd[rt] != null ? buyTierOrd[rt] : 3;
  var rawHist = (typeof tacMem !== "undefined" && tacMem) ? tacMem._comboHist : null;
  var cHist = Array.isArray(rawHist) ? rawHist : (tacMem ? (tacMem._comboHist = []) : []);
  var mHist = cHist.filter(function(h){ return h && h.m === matchNum && h.r < roundNum; });
  var last1 = mHist.length >= 1 ? mHist[mHist.length - 1].id : null;
  var last2 = mHist.length >= 2 ? mHist[mHist.length - 2].id : null;
  var last3 = mHist.length >= 3 ? mHist[mHist.length - 3].id : null;
  var best = null, bestScore = -1e9;
  combos.forEach(function(combo, comboIdx){
    if(!combo || !combo.slots || !combo.slots.length) return;
    if((buyTierOrd[combo.tier] || 0) > curOrd + 1) return;
    var cMode = comboModeOf(combo, tac);
    var variants = [{ slots: combo.slots, variant: "full", bonus: 8 }];
    if(Array.isArray(combo.partial)){
      for(var pi = combo.partial.length - 1; pi >= 0; pi--){
        var idxs = combo.partial[pi], sub = combo.slots.filter(function(s){ return idxs.indexOf(s.idx) >= 0; });
        if(sub.length >= 2) variants.push({ slots: sub, variant: "partial_" + sub.length, bonus: 3 });
      }
    }
    var repPen = (combo.id === last1 ? -7 : 0) + (combo.id === last2 ? -4 : 0) + (combo.id === last3 ? -2 : 0);
    var comboJit = hashRand(matchNum * 1301 + roundNum * 97 + comboIdx * 31) * 3.5;
    variants.forEach(function(vr){
      if(vr.slots.length >= 2 && ps.length < 2) return;
      var badLu = vr.slots.filter(function(s){
        var lu = typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
        return lu && (lu.q || (typeof luPhysicsValid === "function" && !luPhysicsValid(lu)));
      }).length;
      if(badLu >= vr.slots.length) return;
      var smAll = vr.slots.filter(function(s){ return s.type === "smoke"; });
      var smValid = smAll.filter(function(s){
        var lu = typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
        return !lu || (!lu.q && (typeof luPhysicsValid !== "function" || luPhysicsValid(lu)));
      }).length;
      if(smAll.length > 0 && smValid === 0) return;
      var scInfo = slotCost(vr.slots);
      if(scInfo.cost > totalFree) return;
      var tacMatch = ((combo.tactics || []).indexOf(tac.id) >= 0) || ((combo.setups || []).indexOf(tac.id) >= 0);
      var styleBonus = (tac.style === "split" && (cMode === "split" || cMode === "exec")) ? 5 :
        (tac.style === "fake" && cMode === "fake") ? 6 :
        (rt === "pistol" || rt === "half") && cMode === "pop" ? 4 : 0;
      var sc = vr.bonus + (tacMatch ? 8 : 0) + styleBonus + scInfo.need.smoke * 6 + scInfo.need.molly * 2.5 + scInfo.need.flash * 1.5 + repPen + comboJit;
      if(sc > bestScore){
        var meta0 = execComboSlotMeta(combo, vr.slots, vr.variant);
        bestScore = sc;
        best = {
          mode: cMode, site: tac.site, comboId: combo.id, label: combo.label || tac.name,
          needed: scInfo.need, slots: vr.slots.map(function(s){ return Object.assign({}, s); }),
          variant: meta0.variant, catalogSlots: meta0.catalogSlots,
          requiredSlots: meta0.requiredSlots, optionalSlots: meta0.optionalSlots,
          plannedAt: tick
        };
      }
    });
  });
  if(best && best.comboId && typeof tacMem !== "undefined" && tacMem){
    var chArr = tacMem._comboHist || (tacMem._comboHist = []);
    for(var ci = chArr.length - 1; ci >= 0; ci--){
      if(chArr[ci] && chArr[ci].m === matchNum && chArr[ci].r === roundNum) chArr.splice(ci, 1);
    }
    chArr.push({ m: matchNum, r: roundNum, id: best.comboId });
    if(chArr.length > 16) chArr.splice(0, chArr.length - 16);
  }
  return best || { mode: tac.style || "exec", site: tac.site, comboId: null, label: tac.name, needed: emptyNeed, slots: [], variant: "fallback", catalogSlots: 0, requiredSlots: 0, optionalSlots: 0, plannedAt: tick };
}
function execComboSlotMeta(combo, chosen, variant){
  var catN = (combo && Array.isArray(combo.slots)) ? combo.slots.length : (Array.isArray(chosen) ? chosen.length : 0);
  var targetN = Array.isArray(chosen) ? chosen.length : catN;
  var reqList = (combo && Array.isArray(combo.slots)) ? combo.slots.filter(function(s){
    return s && (s.req === true || s.crit === true || s.required === true || s.type === "smoke");
  }) : [];
  var reqN = reqList.length;
  if(reqN === 0 && catN > 0){
    var p0 = combo && Array.isArray(combo.partial) && combo.partial.length ? combo.partial[0] : null;
    reqN = (Array.isArray(p0) && p0.length > 0) ? p0.length : catN;
  }
  var optN = Math.max(0, catN - reqN);
  return {
    catalogSlots: catN,
    targetSlots: targetN,
    requiredSlots: reqN,
    optionalSlots: optN,
    variant: variant || (targetN >= catN ? "full" : "partial_" + targetN)
  };
}
function tCarrierPlantUrgent(b, siteName, carrier){
  if(!b || !b.alive || b.team !== "T" || !carrier || carrier !== b) return false;
  if(b.planting || (b.post && /^(plantspot|fetch|save)/.test(String(b.post.tag)))) return true;
  var sPt = siteName && typeof SITES !== "undefined" ? SITES[siteName] : null;
  if(!sPt) return false;
  var secUr = ROUND_TIME_SEC - (simTime - roundStartTime);
  var travelUr = (typeof evalTravel === "function") ? (evalTravel(b, sPt, {padSec: PLANT_TICKS/TICK_HZ + 5}).sec + 4) : 14;
  return (typeof inSiteControl === "function" && inSiteControl(siteName, b)) ||
    (typeof siteAssess === "function" && siteAssess("T", siteName).siteSafeToPlant) ||
    secUr <= travelUr || DM.hypot(b.x - sPt.x, b.y - sPt.y) < 260;
}
function execEvalAssign(bot, sl, useFrom, useLu, botChain, baseImpactTick, targetImpact, carrier, sitePt, mPath, mUnsafe){
  if(!bot || !useFrom) return null;
  var evSite = (typeof teamTac !== "undefined" && bot.team === "T" && teamTac.T) ? teamTac.T.site : null;
  if(carrier && carrier === bot && (tCarrierPlantUrgent(bot, evSite, carrier) || !carrierBackThrowSafe(bot, useFrom, sitePt))) return null;
  if(mUnsafe && mUnsafe(bot, useFrom)) return null;
  var realType = isFireNade(sl.type) ? fireNadeOwned(bot) : sl.type;
  if(!realType) return null;
  var spd = Math.max(1, SPEED * weaponSpeedMul(bot));
  var firstLegPx = mPath(bot, useFrom);
  var legTicks = 0, prevDoneTick = tick;
  if(!botChain || !botChain.length){
    legTicks = Math.ceil((firstLegPx / spd) * TICK_HZ);
  } else {
    var last = botChain[botChain.length - 1];
    var navBetween = npNavDistPts(last.from, useFrom, bot.team);
    var directBetween = DM.hypot(useFrom.x - last.from.x, useFrom.y - last.from.y);
    if((!isFinite(navBetween) && directBetween > 450) || (isFinite(navBetween) && navBetween > 450)) return null;
    var dBetween = Math.max(directBetween, isFinite(navBetween) ? navBetween : 0);
    legTicks = Math.ceil((dBetween / spd) * TICK_HZ);
    if(legTicks > Math.round(4.2 * TICK_HZ)) return null;
    prevDoneTick = last.throwTick + NADE_GAP;
  }
  var aimTicks = 22;
  var readyTick = prevDoneTick + legTicks + aimTicks;
  var flightT = execSlotFlightTicks(sl, useLu);
  var growT = realType === "smoke" ? SMOKE_GROW : 0;
  var syncThrowT = targetImpact - flightT - growT;
  var nbTick = Math.max(readyTick, syncThrowT);
  var arrivalImpact = nbTick + flightT + growT;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  var secUntilImpact = (arrivalImpact - tick) / TICK_HZ;
  if(secUntilImpact > Math.max(4, secLeft - 12)) return null;
  if(arrivalImpact > baseImpactTick + ((botChain && botChain.length > 0) ? 5 : 11) * TICK_HZ) return null;
  var nonLurkN = bots.filter(function(o){ return o.team === bot.team && o.alive && o.tRole !== "lurker"; }).length;
  var ttEp = typeof teamTac !== "undefined" && bot.team === "T" ? teamTac.T : null;
  var tEntPt = (ttEp && ttEp.site && GEO[ttEp.site] && GEO[ttEp.site].tEntry) ? GEO[ttEp.site].tEntry : sitePt;
  var farEntryFrom = !!(tEntPt && DM.hypot(useFrom.x - tEntPt.x, useFrom.y - tEntPt.y) > 220);
  if(nonLurkN >= 2 && bot.tRole === "entry" && (realType !== "flash" || firstLegPx > 120 || farEntryFrom || (botChain && botChain.length > 0))) return null;
  var freeTraders = nonLurkN >= 3 ? bots.filter(function(o){
    return o !== bot && o.team === bot.team && o.alive && o.tRole !== "lurker" && o.tRole !== "entry" && o !== carrier &&
      !o.nadeTask && !(o.nadeQueue && o.nadeQueue.length);
  }).length : 1;
  var entryRearPenalty = (nonLurkN >= 3 && (realType !== "flash" || firstLegPx > 120 || farEntryFrom || (botChain && botChain.length > 0))) ? 220 : (realType === "flash" ? 140 : 120);
  var tradePenalty = (nonLurkN >= 3 && freeTraders === 0 && bot !== carrier && bot.tRole !== "entry" && realType !== "flash" && firstLegPx > 120 && !(botChain && botChain.length)) ? 110 : 0;
  var roleBias = bot.tRole === "entry"
    ? entryRearPenalty
    : (bot.tRole === "support" ? -48 + tradePenalty : (carrier === bot ? 96 : tradePenalty));
  var plannedBonus = (sl && sl.plannedOwner === bot.id) ? -65 : 0;
  var chainCost = (botChain && botChain.length) ? (Math.max(0, readyTick - tick - Math.ceil((firstLegPx / spd) * TICK_HZ)) * 0.25 + botChain.length * 14) : 0;
  var score = (nbTick - tick) + roleBias + plannedBonus + chainCost;
  return {
    bot: bot,
    realType: realType,
    from: useFrom,
    lu: useLu,
    flightT: flightT,
    growT: growT,
    syncThrowT: syncThrowT,
    nbTick: nbTick,
    arrivalImpact: arrivalImpact,
    untilTick: Math.max(nbTick + 8 * TICK_HZ, tick + Math.ceil(firstLegPx / spd + 8) * TICK_HZ),
    score: score
  };
}
// (D4 §6.2, §6.3, §6.8 + v654 Фаза C) Сквозной командный планировщик без искусственных лимитов и с физико-временным оценщиком
function execPlanScoreCombo(combo, openSet, ts, carrier, team, tacticId, memo, opts){
  if(!combo || !combo.slots || combo.slots.length < 2) return null;
  var buyTierOrd = {pistol:0, eco:1, half:2, force:2, full:3};
  var curTier = (teamEco.T && teamEco.T.roundType) || "full";
  if((buyTierOrd[combo.tier] || 0) > (buyTierOrd[curTier] || 3) + 1) return null;
  var pool = ts.filter(function(b){ return b.alive && b.team === team && b.tRole !== "lurker" && !b.planting; });
  if(pool.length < 1) return null;
  var avail = {smoke:0, flash:0, he:0, molly:0, inc:0};
  pool.forEach(function(b){
    if(!b.nades) return;
    ["smoke","flash","he","molly","inc"].forEach(function(t){
      var cnt = b.nades[t] || 0;
      if(cnt > 0 && npCanUse(b, t, "exec", null, "*")) avail[t] += cnt;
    });
  });
  var fitsSlots = function(slots){
    var need = {smoke:0, flash:0, he:0, molly:0, inc:0};
    slots.forEach(function(s){
      var tp = s.type === "inc" ? "molly" : s.type;
      if(s.type === "inc" && avail.inc > need.inc) need.inc++;
      else need[tp] = (need[tp]||0) + 1;
    });
    return need.smoke <= avail.smoke && need.flash <= avail.flash && need.he <= avail.he && need.molly <= (avail.molly + avail.inc);
  };
  var chosen = null, variant = "full";
  if(fitsSlots(combo.slots)){
    chosen = combo.slots.slice();
  } else if(Array.isArray(combo.partial)){
    for(var pi = combo.partial.length - 1; pi >= 0; pi--){
      var idxs = combo.partial[pi], sub = combo.slots.filter(function(s){ return idxs.indexOf(s.idx) >= 0; });
      if(sub.length >= 2 && fitsSlots(sub)){ chosen = sub; variant = "partial_" + sub.length; break; }
    }
  }
  if(!chosen) return null;
  var siteK = teamTac.T && teamTac.T.site;
  var sitePt = siteK && SITES[siteK];
  var mPath = function(b, pt){
    var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y);
    if(memo && memo.p[k] !== undefined) return memo.p[k];
    var v = pathLenTo(b, pt.x, pt.y);
    if(memo) memo.p[k] = v;
    return v;
  };
  var mUnsafe = function(b, pt){
    if(typeof luPathUnsafe !== "function") return false;
    var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y);
    if(memo && memo.u[k] !== undefined) return memo.u[k];
    var v = !!luPathUnsafe(b, pt);
    if(memo) memo.u[k] = v;
    return v;
  };
  var mAlt = function(b, s, usedIds){
    if(!siteK || typeof naiSafeAltLineup !== "function") return null;
    return naiSafeAltLineup(b, team, siteK, "exec", s.type, s.to, usedIds);
  };
  var fastMode = !!(opts && opts.fast);
  var tEnt0 = (siteK && GEO[siteK] && GEO[siteK].tEntry) ? GEO[siteK].tEntry : sitePt;
  var canSlotUse = function(b, fromPt, tp, lu){
    if(!b || !fromPt || b._sawEnemy || b.defusing) return false;
    var farEnt0 = !!(tEnt0 && DM.hypot(fromPt.x - tEnt0.x, fromPt.y - tEnt0.y) > 220);
    if(pool.length >= 2 && b.tRole === "entry" && (tp !== "flash" || farEnt0 || DM.hypot(b.x - fromPt.x, b.y - fromPt.y) > 160)) return false;
    if(carrier && carrier === b && (tCarrierPlantUrgent(b, siteK, carrier) || !carrierBackThrowSafe(b, fromPt, sitePt))) return false;
    if(b.post && /^(plantspot|fetch|save|contact|tradeR)/.test(b.post.tag)) return false;
    if(lu && typeof luPhysicsValid === "function" && !luPhysicsValid(lu)) return false;
    if(b.nadeTask && !b.nadeTask.lineup) return false;
    if(lu && !naiBotCanThrow(b, lu)) return false;
    if(!tp || !b.nades || (b.nades[tp] || 0) <= 0 || !npCanUse(b, tp, "exec", null, "*")) return false;
    if(typeof taskCanSet === "function" && !taskCanSet(b, "lineup:exec")) return false;
    var reachLim = fastMode ? 720 : EXEC_REACH * 1.25;
    if(DM.hypot(b.x - fromPt.x, b.y - fromPt.y) > reachLim) return false;
    if(typeof luBehind === "function" && luBehind(b, fromPt)) return false;
    if(mPath(b, fromPt) > reachLim) return false;
    return !mUnsafe(b, fromPt);
  };
  var reachableSmokes = 0, usedPreview = {};
  var reachableSlots = chosen.filter(function(s){
    if(s.type === "smoke" && smokeCovered(s.to.x, s.to.y, team, s.to.z)) return false;
    var lu = typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
    if(lu && lu.q) return false;
    if(lu && lu.pickupOnly && !pool.some(function(o){ return naiBotCanThrow(o, lu); })) return false;
    var okS = pool.some(function(b){
      var tp = isFireNade(s.type) ? fireNadeOwned(b) : s.type;
      if(canSlotUse(b, s.from, tp, lu)){ if(lu && lu.naiId) usedPreview[lu.naiId] = 1; return true; }
      var alt = mAlt(b, s, usedPreview);
      if(alt && alt.from && canSlotUse(b, alt.from, tp, alt)){ if(alt.naiId) usedPreview[alt.naiId] = 1; return true; }
      return false;
    });
    if(okS && s.type === "smoke") reachableSmokes++;
    return okS;
  }).length;
  reachableSmokes = Math.min(reachableSmokes, avail.smoke);
  if(reachableSlots === 0) return null;
  var tacMatch = tacticId && (((combo.tactics || []).indexOf(tacticId) >= 0) || ((combo.setups || []).indexOf(tacticId) >= 0));
  var intentMatch = !!(teamTac.T && teamTac.T.comboIntent && teamTac.T.comboIntent.comboId === combo.id);
  var cMode = comboModeOf(combo, teamTac.T && teamTac.T.tac);
  var cScore = (variant === "full" ? 10 : 5) + (combo.st === "complete" ? 3 : 0) + (tacMatch ? 4 : 0) + (intentMatch ? 14 : 0) + reachableSlots * 2.5 + reachableSmokes * 10;
  if(fastMode && (cMode === "pop" || cMode === "take" || chosen.length <= 3)) cScore += 6;
  var smCount = 0;
  chosen.forEach(function(s){
    if(s.type === "smoke"){
      smCount++;
      var hitOpen = openSet.some(function(op){ return op.losEntries && op.losEntries.some(function(ep){ return segHitsCircle(op.x, op.y, ep.x, ep.y, s.to.x, s.to.y, NADE.smoke.radius); }); });
      cScore += hitOpen ? 6.5 : 3.0;
    } else if(s.type === "molly" || s.type === "inc") cScore += 1.5;
    else cScore += 1.0;
  });
  if(reachableSmokes === 0 && avail.smoke >= 1 && openSet.length > 0) cScore -= 22;
  else if(smCount === 0 && openSet.length > 0) cScore -= 3;
  var metaS = execComboSlotMeta(combo, chosen, variant);
  return {combo: combo, slots: chosen, variant: metaS.variant, catalogSlots: metaS.catalogSlots, requiredSlots: metaS.requiredSlots, optionalSlots: metaS.optionalSlots, mode: cMode, score: cScore};
}
function execSlotFlightTicks(sl, lu){
  if(lu && lu.tf > 0) return Math.max(32, Math.round(lu.tf * TICK_HZ));
  if(lu && lu.aim && lu.aim.t > 0) return Math.max(32, Math.round(lu.aim.t * TICK_HZ));
  if(sl.type === "smoke") return 240;
  if(sl.type === "molly" || sl.type === "inc") return 160;
  if(sl.type === "he") return 110;
  return Math.round((NADE_P.FUSE.flash || 1.6) * TICK_HZ);
}
/** Вычисляет целевой тик эффекта слота комбо относительно готовности смоков и подхода entry. */
function execSlotTargetImpact(slType, baseImpact, smokeReadyEta, entryTravelT){
  if(slType === "smoke") return baseImpact - 8;
  if(slType === "flash"){
    var openT = Math.max(smokeReadyEta || baseImpact, tick + (entryTravelT || Math.round(2.5 * TICK_HZ)));
    return openT - Math.round(0.22 * TICK_HZ);
  }
  var capSmoke = smokeReadyEta ? Math.min(smokeReadyEta, baseImpact + 3 * TICK_HZ) : baseImpact;
  return Math.max(baseImpact, capSmoke);
}
function execReconcileSameSiteTactic(tt, oldTac, newTac, reason, team, carrier){
  var own = team || "T";
  if(!tt || !newTac || !tt.site || bomb.state === "planted") return tt ? tt._execPlan : null;
  if(oldTac && oldTac.id === newTac.id && tt._execPlan && tt._execPlan.tacId === newTac.id && tt._execPlan.site === tt.site){
    if(typeof exuBuildHudSnapshot === "function") exuBuildHudSnapshot(tt);
    return tt._execPlan;
  }
  var epNum = tt.planEpoch || 1;
  var newKey = matchNum + ":" + roundNum + ":" + tt.site + ":" + newTac.id + ":" + epNum;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  var E = (typeof exuReadOnly === "function") ? exuReadOnly() : ((typeof EXU !== "undefined" && EXU && EXU.k === matchNum + ":" + roundNum) ? EXU : null);
  var itemsMap = (E && E.items) ? E.items : {};
  var cancelReason = "смена плана: " + (newTac.name || newTac.id);
  var taskCompatible = function(ob, tk){
    if(!ob || !ob.alive || ob.team !== own || !tk) return false;
    if(tk.site && tk.site !== tt.site) return false;
    if(tk.type === "smoke" && typeof smokeCovered === "function" && smokeCovered(tk.x, tk.y, own, tk.z)) return false;
    if(ob.tRole === "lurker" || ob.planting) return false;
    if(tCarrierPlantUrgent(ob, tt.site, carrier)) return false;
    if(ob.post && /^(plantspot|fetch|save|flee|defuse|stopplant|antidefuse)$/.test(String(ob.post.tag))) return false;
    var tp = isFireNade(tk.type) ? (typeof fireNadeOwned === "function" ? fireNadeOwned(ob) : tk.type) : tk.type;
    if(!tp || !ob.nades || (ob.nades[tp] || 0) <= 0) return false;
    if(tk.from){
      if(typeof luPathUnsafe === "function" && luPathUnsafe(ob, tk.from)) return false;
      if(typeof luBehind === "function" && luBehind(ob, tk.from) && DM.hypot(tk.from.x - ob.baseX, tk.from.y - ob.baseY) > 120) return false;
      var dP = pathLenTo(ob, tk.from.x, tk.from.y);
      if(!isFinite(dP) || dP > 1280) return false;
      var etaSec = dP / (SPEED * (typeof weaponSpeedMul === "function" ? weaponSpeedMul(ob) : 1)) + 3;
      if(secLeft - etaSec < (typeof EXU_LATE === "number" ? EXU_LATE - 8 : 27) && dP > 200) return false;
    }
    return true;
  };
  var keptSlots = [];
  var keptExuIds = {};
  var botsById = {};
  bots.forEach(function(o){ if(o.team === own) botsById[o.id] = o; });
  // 1. Сначала фильтруем очереди ботов и снимаем несовместимые текущие задачи
  bots.forEach(function(ob){
    if(ob.team !== own || !ob.alive) return;
    if(Array.isArray(ob.nadeQueue) && ob.nadeQueue.length && typeof nadeSetNadeQueue === "function"){
      var nextQ = [];
      for(var qi = 0; qi < ob.nadeQueue.length; qi++){
        var qt = ob.nadeQueue[qi];
        if(!qt) continue;
        var isExecQ = !!(qt.exec || qt.comboId || qt.bkey) && qt.goal !== "postplant_delay";
        if(isExecQ && !taskCompatible(ob, qt)){
          if(qt.exu != null && itemsMap[qt.exu] && typeof exuCancelItem === "function"){
            exuCancelItem(itemsMap[qt.exu], cancelReason, "cancelled_replan");
          }
          continue;
        }
        var qtKeep = isExecQ
          ? Object.assign({}, qt, { until: Math.max(qt.until || 0, (tt.execTick || tick) + 7 * TICK_HZ) })
          : qt;
        if(isExecQ && qtKeep.exu != null) keptExuIds[qtKeep.exu] = 1;
        nextQ.push(qtKeep);
      }
      nadeSetNadeQueue(ob, nextQ.length ? nextQ : null);
    }
    var curTk = ob.nadeTask;
    if(curTk && (curTk.exec || curTk.comboId || curTk.bkey) && curTk.goal !== "postplant_delay"){
      if(!taskCompatible(ob, curTk)){
        if(curTk.exu != null && itemsMap[curTk.exu] && typeof exuCancelItem === "function"){
          exuCancelItem(itemsMap[curTk.exu], cancelReason, "cancelled_replan");
        }
        if(typeof nadeTaskEnd === "function") nadeTaskEnd(ob, cancelReason, 1, false);
      } else {
        curTk.until = Math.max(curTk.until || 0, (tt.execTick || tick) + 7 * TICK_HZ);
        if(curTk.exu != null) keptExuIds[curTk.exu] = 1;
      }
    }
  });
  // 2. Все совместимые assigned + уже летящие/раскрывшиеся EXU.items переносим в keptSlots
  for(var ek in itemsMap){
    var it = itemsMap[ek];
    if(!it || it.voided || it.site !== tt.site) continue;
    var activeFx = (it.state === "flying" || it.state === "forming" || it.state === "ready");
    if(activeFx || (it.state === "assigned" && keptExuIds[it.id])){
      var obIt = botsById[it.owner];
      if(it.state === "assigned" && (!obIt || !obIt.alive)){
        if(typeof exuCancelItem === "function") exuCancelItem(it, cancelReason, "cancelled_replan");
        continue;
      }
      var stSl = it.state === "ready" || it.state === "forming" ? "effect" : (it.state === "flying" ? "thrown" : (it.stage === "ready_to_throw" ? "ready" : "assigned"));
      keptSlots.push({
        uid: "exu:" + it.id,
        exuId: it.id,
        type: it.type,
        dest: String(it.why || "").replace(/^.*→\s*/, "") || it.type,
        lid: it.luId || null,
        owner: it.owner,
        from: it.from ? {x: it.from.x, y: it.from.y, z: it.from.z} : null,
        to: {x: it.x, y: it.y, z: it.ez},
        syncThrowTick: it.at || tick,
        impactTick: it.useAt || it.eta || (tick + 120),
        status: stSl,
        thrownTick: it.thrownAt != null ? it.thrownAt : null,
        effectTick: it.effectAt != null ? it.effectAt : null
      });
    } else if(it.state === "assigned" && !keptExuIds[it.id]){
      if(typeof exuCancelItem === "function") exuCancelItem(it, cancelReason, "cancelled_replan");
    }
  }
  // 3. Обновляем comboIntent и _execPlan под newTac, не теряя keptSlots
  var rtNow = (teamEco.T && teamEco.T.roundType) || "full";
  var nextIntent = execPickInitialCombo(newTac, "T", rtNow);
  var prevEp = tt._execPlan;
  var chosenComboId = (nextIntent && nextIntent.comboId) || (prevEp && prevEp.comboId) || (tt.comboIntent && tt.comboIntent.comboId) || null;
  var chosenLabel = (nextIntent && nextIntent.comboId ? nextIntent.label : null) || (prevEp && prevEp.label) || newTac.name;
  var critCnt = keptSlots.filter(function(s){ return s.type === "smoke"; }).length;
  var sameRecCombo = !!(nextIntent && nextIntent.comboId && ((prevEp && prevEp.comboId === nextIntent.comboId) || (tt.comboIntent && tt.comboIntent.comboId === nextIntent.comboId)));
  var targCnt = Math.max(keptSlots.length, (nextIntent && Array.isArray(nextIntent.slots) && nextIntent.slots.length) || (prevEp && prevEp.targetSlots) || keptSlots.length || 4);
  var catSlotsR = (sameRecCombo && nextIntent && nextIntent.catalogSlots) || (prevEp && prevEp.catalogSlots) || (tt.comboIntent && tt.comboIntent.catalogSlots) || (nextIntent && nextIntent.catalogSlots) || targCnt;
  var reqSlotsR = (sameRecCombo && nextIntent && nextIntent.requiredSlots != null) ? nextIntent.requiredSlots : (prevEp && prevEp.requiredSlots != null ? prevEp.requiredSlots : critCnt || targCnt);
  var optSlotsR = Math.max(0, catSlotsR - reqSlotsR);
  tt._execPlan = {
    key: newKey, site: tt.site, tacId: newTac.id, planEpoch: epNum,
    mode: (nextIntent && nextIntent.mode) || newTac.style || "exec",
    comboId: chosenComboId, label: chosenLabel, variant: keptSlots.length ? "reconciled" : ((nextIntent && nextIntent.variant) || "reconciled"),
    catalogSlots: catSlotsR, requiredSlots: reqSlotsR, optionalSlots: optSlotsR,
    targetSlots: targCnt, slotsAssigned: keptSlots.length, critCount: critCnt,
    slots: keptSlots, builtAt: tick - 24
  };
  if(nextIntent && nextIntent.comboId){
    var mergedIntentSlots = keptSlots.map(function(ks){
      return { type: ks.type, dest: ks.dest, lid: ks.lid, plannedOwner: ks.owner, from: ks.from, to: ks.to, uid: ks.uid };
    });
    (nextIntent.slots || []).forEach(function(ns, ni){
      if(!ns) return;
      var nUid = "i:" + ni + ":" + (ns.naiId || ns.lid || ns.type);
      if(!mergedIntentSlots.some(function(ms){ return (ns.naiId || ns.lid) && ms.lid === (ns.naiId || ns.lid); })){
        mergedIntentSlots.push(Object.assign({}, ns, { uid: nUid }));
      }
    });
    tt.comboIntent = Object.assign({}, nextIntent, { site: tt.site, slots: mergedIntentSlots });
  }
  if(critCnt > 0) nadeFlags.tExecSm = true;
  if(typeof exuSyncPlanSlots === "function") exuSyncPlanSlots(tt);
  if(typeof exuBuildHudSnapshot === "function") exuBuildHudSnapshot(tt);
  return tt._execPlan;
}
