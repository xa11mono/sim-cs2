// [хозяева: pickSaveSpot, retakeSetRetakeRole, retakeSetSaveSpot]
var SAVE_TOPN = 6;
function pickSaveSpot(b){
  // только то, что команда знает (радар/слышали/интел), а не настоящие позиции T
  var ts = [];
  if(typeof threatKnownEnemies === "function"){
    var ke = threatKnownEnemies(b, {maxAge: 25*TICK_HZ, maxDist: 9000, includeVisible: true, includeLkp: true, includeSounds: true, includeHyps: false});
    for(var ki = 0; ki < ke.length; ki++){
      var qk = ke[ki];
      if(qk.id && !bots.some(function(o){ return o.id === qk.id && o.alive; })) continue;
      ts.push({x: qk.x, y: qk.y, z: qk.z, tick: qk.tick});
    }
  } else {
    var BLs = kvLast("CT");
    for(var eidS in BLs){ var loS = BLs[eidS]; if(tick - loS.tick > 25*TICK_HZ) continue; if(bots.some(function(o){ return o.id === eidS && o.alive; })) ts.push({x:loS.x, y:loS.y, z:loS.z, tick:loS.tick}); }
  }
  var best = null, bs = -Infinity, bestFb = null, bsFb = -Infinity, cands = [];
  var bk = bomb.state === "planted" ? bombKnownFor(b) : null;
  var leftS = bomb.state === "planted" ? bombTimeLeftTicks()/TICK_HZ : Infinity;
  NAVAREAS.forEach(function(z, i){
    if(i % 3) return; // прореживаем кандидатов — ~650 хватает с запасом
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z);
    var dT = Infinity, seen = false;
    for(var ti = 0; ti < ts.length; ti++){ var t = ts[ti], dt0 = DM.hypot(c.x-t.x, c.y-t.y); if(dt0 < dT) dT = dt0; }
    if(dT < 500) return;
    var cz = typeof ZONE_Z !== "undefined" && ZONE_Z[z.id] != null ? ZONE_Z[z.id] : visFloorAt(c.x, c.y, b.z);
    if(bomb.state === "planted" && evalTravel(b, c, {targetZ: cz, path: false, detourMul: 1.3, padSec: 1}).sec > leftS) return;
    var bDmg = bomb.state === "planted" ? bombDamageAt(c.x, c.y, bk, cz) : 0;
    if(bDmg >= Math.max(15, b.hp - 25)) return;
    if(insideSolidWall(c.x, c.y)) return;
    for(var ti2 = 0; ti2 < ts.length; ti2++){ if(hasLOS(c.x, c.y, ts[ti2].x, ts[ti2].y, cz, ts[ti2].z != null ? ts[ti2].z : visFloorAt(ts[ti2].x, ts[ti2].y, b.z))){ seen = true; break; } }
    if(seen) return;
    var dSelf = DM.hypot(c.x-b.baseX, c.y-b.baseY);
    var zcC = zoneIdAt(c.x, c.y), openC = zcC ? (ZONE_DANGER[zcC] || []).length : 0;
    var ziC = (typeof BZ !== "undefined" && BZ.idx && zcC) ? BZ.idx[zcC] : undefined;
    var zSt = (zcC && typeof zoneState === "function") ? zoneState("CT", zcC) : null;
    var bRisk = (ziC !== undefined && typeof beliefCount === "function") ? beliefCount("CT", [ziC].concat(BZ.nbr[ziC] || [])) : 0;
    var rPen = (ziC !== undefined && typeof reachPossible === "function" && reachPossible("CT", ziC)) ? 75 : 0;
    var stAdj = zSt ? ((zSt.flags.enemy || zSt.flags.lost ? -500 : 0) + ((zSt.flags.controlled || zSt.flags.cleared) ? 50 : 0)) : 0;
    var sc = Math.min(dT, 1200)*0.6 - dSelf - openC*40 - bRisk*180 - rPen - bDmg*35 + stAdj;
    cands.push({c:c, cz:cz, sc:sc, dT:dT, openC:openC, stAdj:stAdj, rPen:rPen, bRisk:bRisk, bDmg:bDmg});
  });
  cands.sort(function(a, c){ return c.sc - a.sc; });
  cands.slice(0, SAVE_TOPN).forEach(function(q){
    var pts = pathPts(b.baseX, b.baseY, q.c.x, q.c.y, b.z, q.cz), L = polyLen(pts), seenP = false, hitCnt = 0, pathRisk = 0, seenZones = {};
    for(var k = 0; k < pts.length; k++){
      var pzK = pts[k][2] != null ? pts[k][2] : b.z, ptHit = false;
      for(var ti3 = 0; ti3 < ts.length; ti3++){
        var f3 = ts[ti3];
        if(hasLOS(pts[k][0], pts[k][1], f3.x, f3.y, pzK, f3.z != null ? f3.z : visFloorAt(f3.x, f3.y, pzK))){ seenP = true; ptHit = true; break; }
        if(tick - f3.tick <= 6*TICK_HZ && DM.hypot(pts[k][0] - f3.x, pts[k][1] - f3.y) < 260 && navSameFloorZ(pzK, f3.z != null ? f3.z : visFloorAt(f3.x, f3.y, pzK), 128)){ seenP = true; ptHit = true; break; }
      }
      if(ptHit) hitCnt++;
      if(typeof bzOf === "function" && typeof beliefCount === "function"){
        var pzi = bzOf(pts[k][0], pts[k][1], true, pzK);
        if(pzi >= 0 && !seenZones[pzi]){ seenZones[pzi] = true; pathRisk += beliefCount("CT", [pzi]); }
      }
    }
    var sc2 = Math.min(q.dT, 1200)*0.6 - L - q.openC*40 - q.bRisk*180 - pathRisk*160 - q.rPen - q.bDmg*35 + q.stAdj;
    if(!seenP){
      if(sc2 > bs){ bs = sc2; best = q.c; }
    } else {
      var fbSc = sc2 - hitCnt * 800;
      if(fbSc > bsFb){ bsFb = fbSc; bestFb = q.c; }
    }
  });
  if(!best && bestFb) best = bestFb;
  if(!best){
    var ctDmg = bomb.state === "planted" ? bombDamageAt(CT_SPAWN.x, CT_SPAWN.y, bk, CT_SPAWN.z || 0) : 0;
    var ctSeen = ts.some(function(f){ return hasLOS(CT_SPAWN.x, CT_SPAWN.y, f.x, f.y, CT_SPAWN.z || 0, f.z != null ? f.z : visFloorAt(f.x, f.y, b.z)); });
    if(!ctSeen && ctDmg < Math.max(15, b.hp - 25)) best = {x:CT_SPAWN.x, y:CT_SPAWN.y};
    else if(cands.length) best = cands[0].c;
  }
  return best ? {x:best.x, y:best.y} : {x:CT_SPAWN.x, y:CT_SPAWN.y};
}
// укрытие для сейва T: подальше от известных CT и от сайтов, не на виду у живых CT
// (Т5-P1, D2/X7) контекстная оценка сейва T по изоляции сайтов, реальному времени до планта (evalTravel) и раскладу, вместо броска кубика T_SAVE_PRO
function tBestPlantSec(ts){
  if(!bomb || (bomb.state !== "carried" && bomb.state !== "dropped")) return Infinity;
  var src = bomb.state === "carried" ? bomb.carrier : null; if(src && !src.alive) return Infinity;
  var best = Infinity;
  ["A", "B"].forEach(function(k){
    var S = SITES[k];
    ts.forEach(function(b){
      var sec = src
        ? (b === src ? evalTravel(b, S, {padSec: PLANT_TICKS/TICK_HZ}).sec : Infinity)
        : (evalTravel(b, bomb, {targetZ: bomb.z}).sec + evalTravel(bomb, S, {noWeapon: true, padSec: PLANT_TICKS/TICK_HZ}).sec);
      if(sec < best) best = sec;
    });
  });
  return best;
}
function tSaveEvaluate(ts, aT, aC, secLeft){
  if(aT >= aC) return false;
  var bestPlantSec = tBestPlantSec(ts);
  if(!Number.isFinite(bestPlantSec) || bestPlantSec > secLeft) return true;
  if(aT === 1 && aC >= 2 || aC - aT >= 2){
    var aLvl = siteAssess("T", "A").level, bLvl = siteAssess("T", "B").level;
    var slack = secLeft - bestPlantSec;
    if(slack < 15) return true;
    if(aT === 1 && aC >= 2 && aLvl === "held" && bLvl === "held") return true;
    if(aT === 2 && aC - aT >= 2 && secLeft < 55 && aLvl === "held" && bLvl === "held") return true;
  }
  return false;
}
// (v434) сейвить ли T сейчас — одно решение для начала сейва и для пересмотра (brain-t):
// реальный плант на пустой сайт (tPlantChance) отменяет сейв; иначе учитываем экономику (saveWorth, запас денег) и контекст времени/изоляции
function tSaveWant(ts, aT, aC, secLeft, site){
  if(!ts.length) return false;
  var bestPlantSec = tBestPlantSec(ts);
  // (00_PLAN п.10) отменяем сейв при всех известных CT, только если команда реально успевает дойти и поставить
  if(siteAssess("T", "A").unknown === 0 && Number.isFinite(bestPlantSec) && bestPlantSec <= secLeft) return false;
  var gunVal = ts.reduce(function(a, b){ return a + (b.primary ? WEAPONS[b.primary].price : 0); }, 0) / aT;
  var carOn = bomb.state === "carried" && bomb.carrier && bomb.carrier.alive && DM.hypot(bomb.carrier.x-site.x, bomb.carrier.y-site.y) < 380;
  // (v442, док владельца 27.10, р6: сейвили вдвоём при 10 тыс. и 9 тыс. у команды) сохранять оружие стоит, только если без него команда
  // в следующем раунде не купит фулл всем: деньги команды + доход за поражение против фулла каждому и оружия сейвящих (проектная мерка)
  var Ts = bots.filter(function(o){ return o.team === "T"; }), inc = nextLossIncome("T");
  var bank = Ts.reduce(function(a, o){ return a + o.money + inc; }, 0), need = Ts.reduce(function(a, o){ return a + fullNeedU(o); }, 0) + gunVal*aT;
  if(bank >= need) return false;
  return gunVal >= 1500 && !carOn && saveWorth("T") && tSaveEvaluate(ts, aT, aC, secLeft);
}
// (00_PLAN п.10, ответ владельца 6А, 05.11: «если последний игрок ещё может безопасно забрать бомбу и установить её, он должен оценить
// возможность завершить раунд; прятаться ради оружия при реальной возможности установки — плохое решение») есть ли у T реальный плант по
// тому, что команда знает: бомба у живого T или лежит; сайт, который команда оценивает как пустой (siteAssess «empty» — все живые CT замечены
// далеко за SITE_SEEN_SEC: верно в 95 % Mirage / 91 % Ancient, прогон 141); ближайший к бомбе T доходит до сайта и ставит до конца раунда
function tPlantChance(ts, secLeft){
  if(!bomb || (bomb.state !== "carried" && bomb.state !== "dropped")) return false;
  var src = bomb.state === "carried" ? bomb.carrier : null; if(src && !src.alive) return false;
  return ["A","B"].filter(function(k){
    if(siteAssess("T", k).level !== "empty") return false;
    var S = SITES[k];
    return ts.some(function(b){
      var sec = src
        ? (b === src ? evalTravel(b, S, {padSec: PLANT_TICKS/TICK_HZ}).sec : Infinity)
        : (evalTravel(b, bomb, {targetZ: bomb.z}).sec + evalTravel(bomb, S, {noWeapon: true, padSec: PLANT_TICKS/TICK_HZ}).sec);
      return sec < secLeft;
    });
  })[0] || null;   // сайт, куда успевают (A раньше B — порядок проверки; оба пусты — редкость)
}
// Проверка: есть ли свежий известный враг (< 4с, FoW-легальный kvLast) в < 280 px и на том же этаже от текущего пути к точке сейва
function saveRouteBlockedByEnemy(b){
  if(!b || !b._saveSpot) return false;
  var BL = kvLast(b.team), foes = [];
  for(var eid in BL){
    var q = BL[eid];
    if(!q || tick - q.tick > 4*TICK_HZ) continue;
    if(!bots.some(function(o){ return o.id === eid && o.alive; })) continue;
    foes.push(q);
  }
  if(!foes.length) return false;
  var pts = [], path = b.path || [], si = Math.max(0, b.pathIdx || 0);
  for(var i = si; i < path.length; i++){
    var w = path[i];
    if(w) pts.push({x: w[0], y: w[1], z: w[2] != null ? w[2] : b.z});
  }
  pts.push({x: b._saveSpot.x, y: b._saveSpot.y, z: b._saveSpot.z != null ? b._saveSpot.z : visFloorAt(b._saveSpot.x, b._saveSpot.y, b.z)});
  for(var pi = 0; pi < pts.length; pi++){
    var p = pts[pi];
    for(var fi = 0; fi < foes.length; fi++){
      var f = foes[fi];
      if(DM.hypot(p.x - f.x, p.y - f.y) >= 280) continue;
      var fz = f.z != null ? f.z : visFloorAt(f.x, f.y, p.z);
      if(navSameFloorZ(p.z != null ? p.z : b.z, fz, 128)) return true;
    }
  }
  return false;
}
// сейв T: каждый живой — к своему месту сейва (один раз выбранному), бомбу не ставит
function tSaveHold(){
  bots.forEach(function(b){ if(b.team !== "T" || !b.alive) return;
    if(b._saveSpot && tick % 8 === 0 && saveRouteBlockedByEnemy(b)){
      if(typeof decisionGateTry !== "function" || decisionGateTry("T", "saveRoute:" + b.id, { commitmentTicks: 64, gain: 3.5, switchingCost: 1, emergency: true, reason: "враг на пути сейва T" }).ok){
        retakeSetSaveSpot(b, pickSaveSpotT(b));
      }
    }
    if(!b._saveSpot) retakeSetSaveSpot(b, pickSaveSpotT(b));
    if(!b.planting){ var rSv = intentProposeTask(b, b._saveSpot, null, true, "save"); if(!rSv.ok && rSv.why === "нет пути") retakeSetSaveSpot(b, null); } });
}
function pickSaveSpotT(b){
  var cts = [], BLt = kvLast("T");
  for(var eidT in BLt){ var loT = BLt[eidT]; if(tick - loT.tick > 15*TICK_HZ) continue; if(bots.some(function(o){ return o.id === eidT && o.alive; })) cts.push({x:loT.x, y:loT.y, z:loT.z, tick:loT.tick}); }
  var known = []; for(var id in BLt){ var eKn = BLt[id]; if(eKn && bots.some(function(o){ return o.id === id && o.alive; })) known.push(eKn); }
  var best = null, bs = -Infinity, cands = [];
  NAVAREAS.forEach(function(z, i){
    if(i % 3) return;
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z);
    if(insideSolidWall(c.x, c.y)) return;
    var dSite = Math.min(DM.hypot(c.x-SITES.A.x, c.y-SITES.A.y), DM.hypot(c.x-SITES.B.x, c.y-SITES.B.y));
    if(dSite < 500) return;
    var dK = Infinity, seen = false;
    known.forEach(function(k){ dK = Math.min(dK, DM.hypot(c.x-k.x, c.y-k.y)); });
    cts.forEach(function(t){ var cz1 = c.z != null ? c.z : visFloorAt(c.x, c.y, b.z); if(hasLOS(c.x, c.y, t.x, t.y, cz1, t.z != null ? t.z : visFloorAt(t.x, t.y, b.z))) seen = true; });
    if(seen || dK < 550) return;
    var dSelf = DM.hypot(c.x-b.baseX, c.y-b.baseY);
    var dTS = DM.hypot(c.x-T_SPAWN.x, c.y-T_SPAWN.y);
    var zc = zoneIdAt(c.x, c.y), open = zc ? (ZONE_DANGER[zc] || []).length : 0;
    var ziT = (typeof BZ !== "undefined" && BZ.idx && zc) ? BZ.idx[zc] : undefined;
    var zSt = (zc && typeof zoneState === "function") ? zoneState("T", zc) : null;
    var bRisk = (ziT !== undefined && typeof beliefCount === "function") ? beliefCount("T", [ziT].concat(BZ.nbr[ziT] || [])) : 0;
    var rPen = (ziT !== undefined && typeof reachPossible === "function" && reachPossible("T", ziT)) ? 75 : 0;
    var stAdj = zSt ? ((zSt.flags.enemy || zSt.flags.lost ? -500 : 0) + ((zSt.flags.controlled || zSt.flags.cleared) ? 50 : 0)) : 0;
    var sc = Math.min(dK, 1200)*0.5 - dSelf - dTS*0.15 - open*40 - bRisk*180 - rPen + stAdj;
    cands.push({c:c, sc:sc, dK:dK, dTS:dTS, open:open, stAdj:stAdj, rPen:rPen});
  });
  cands.sort(function(a, c){ return c.sc - a.sc; });
  cands.slice(0, SAVE_TOPN).forEach(function(q){
    var pts = pathPts(b.baseX, b.baseY, q.c.x, q.c.y, b.z), L = polyLen(pts), seenP = false, pathRisk = 0, seenZones = {};
    for(var k = 0; k < pts.length && !seenP; k++){
      var pzK = pts[k][2] != null ? pts[k][2] : b.z;
      for(var ti = 0; ti < cts.length; ti++){
        var f = cts[ti];
        if(hasLOS(pts[k][0], pts[k][1], f.x, f.y, pzK, f.z != null ? f.z : visFloorAt(f.x, f.y, pzK))){ seenP = true; break; }
        if(tick - f.tick <= 6*TICK_HZ && DM.hypot(pts[k][0] - f.x, pts[k][1] - f.y) < 260 && navSameFloorZ(pzK, f.z != null ? f.z : visFloorAt(f.x, f.y, pzK), 128)){ seenP = true; break; }
      }
      if(!seenP && typeof bzOf === "function" && typeof beliefCount === "function"){
        var pzi = bzOf(pts[k][0], pts[k][1], true, pzK);
        if(pzi >= 0 && !seenZones[pzi]){ seenZones[pzi] = true; pathRisk += beliefCount("T", [pzi]); }
      }
    }
    if(seenP) return;
    var sc2 = Math.min(q.dK, 1200)*0.5 - L - q.dTS*0.15 - q.open*40 - pathRisk*120 - q.rPen + q.stAdj;
    if(sc2 > bs){ bs = sc2; best = q.c; }
  });
  if(!best && cands.length) best = cands[0].c;
  return best ? {x:best.x, y:best.y} : {x:T_SPAWN.x, y:T_SPAWN.y};
}

// (v654 Фаза E, Разделы 11, 13, 15) Единая контекстная оценка ценности экипировки, будущей экономики и выбора: retake / save / econ_damage
function botGearValue(b){
  if(!b) return 0;
  var prim = b.primary && WEAPONS[b.primary] ? WEAPONS[b.primary].price : 0;
  var sec = (b.secondary && b.secondary !== "GLOCK" && b.secondary !== "USP" && WEAPONS[b.secondary]) ? WEAPONS[b.secondary].price : 0;
  var ahp = typeof armorHpOf === "function" ? armorHpOf(b) : (b.armor ? 100 : 0);
  var arm = ahp > 0 ? ((b.helmet ? 1000 : 650) * Math.min(1, Math.max(0.35, ahp / 100))) : 0;
  var kit = (b.team === "CT" && b.kit) ? 400 : 0;
  var N = b.nades || {};
  var nVal = (N.smoke || 0) * 300 + (N.flash || 0) * 200 + (N.he || 0) * 300 + (N.molly || 0) * 400 + (N.inc || 0) * 500;
  var pickupAdd = 0;
  if(typeof groundWeapons !== "undefined"){
    groundWeapons.forEach(function(G){
      if(DM.hypot(G.x - b.x, G.y - b.y) < 450 && itemKnown(b.team, G) && weaponValue(G.key) > weaponValue(b.primary) &&
         intelEstimate(b.team, G.x, G.y, 450, 5*TICK_HZ).n === 0){
        pickupAdd = Math.max(pickupAdd, WEAPONS[G.key].price - prim);
      }
    });
  }
  return prim + sec + arm + kit + nVal + Math.max(0, pickupAdd);
}
function teamNextRoundEcoSlack(team){
  var ms = bots.filter(function(o){ return o.team === team; });
  if(!ms.length) return 0;
  var inc = typeof nextLossIncome === "function" ? nextLossIncome(team) : 1900;
  var bank = ms.reduce(function(a, o){ return a + (o.money || 0) + inc; }, 0);
  var deadNeed = (typeof rifleFor === "function" ? rifleFor(team).price : 3100) +
    (typeof ARMOR_PRICE === "number" ? ARMOR_PRICE : 650) +
    (typeof HELMET_UPGRADE === "number" ? HELMET_UPGRADE : 350) +
    (team === "CT" ? 500 : 300);
  var need = ms.reduce(function(a, o){
    if(!o.alive) return a + deadNeed;
    return a + (typeof fullNeedU === "function" ? fullNeedU(o) : deadNeed);
  }, 0);
  return bank - need;
}
function ctRetakeDecisionEval(cts, planted){
  var list = (cts || []).filter(function(o){ return o && o.alive; });
  var tsAlive = aliveCount("T");
  var secs = planted ? (bombTimeLeftTicks() / TICK_HZ) : (ROUND_TIME_SEC - (simTime - roundStartTime));
  var needSecs = 0;
  if(planted && list.length){
    needSecs = Infinity;
    list.forEach(function(b){ var t = defuseEta(b) + 1.0; if(t < needSecs) needSecs = t; });
  }
  var mustSave = !!(planted && needSecs > secs);
  var avgGear = list.length ? list.reduce(function(a, b){ return a + botGearValue(b); }, 0) / list.length : 0;
  var teamGear = avgGear * list.length;
  var ecoSlack = teamNextRoundEcoSlack("CT");
  var worth = typeof saveWorth === "function" ? saveWorth("CT") : true;

  if(tsAlive === 0){
    return { mode: mustSave ? "save" : "retake", uRetake: mustSave ? -10 : 10, uSave: mustSave ? 5 : 0, uEcon: -5, pRetake: mustSave ? 0 : 1, needSecs: needSecs, secs: secs, ecoSlack: ecoSlack, avgGear: avgGear, mustSave: mustSave, reason: mustSave ? "не успеть на дефуз" : "живых T нет" };
  }

  var ratio = list.length / Math.max(1, tsAlive);
  var avgHp = list.length ? list.reduce(function(a, b){ return a + Math.max(0, b.hp || 0); }, 0) / (list.length * 100) : 0.5;
  var hasKit = list.some(function(b){ return !!b.kit; });
  var nadesCnt = list.reduce(function(a, b){ return a + (b.nades ? nadeTotalCount(b.nades) : 0); }, 0);
  var avgRisk = list.length ? list.reduce(function(a, b){ return a + prof(b, "risk"); }, 0) / list.length : 0.5;
  var avgClutch = list.length ? list.reduce(function(a, b){ return a + prof(b, "clutch"); }, 0) / list.length : 0.5;
  var avgDisc = list.length ? list.reduce(function(a, b){ return a + prof(b, "disc"); }, 0) / list.length : 0.5;

  // Разделённость известных T по легальному kvLast("CT")
  var BL = kvLast("CT"), kt = [], bp = ctBombPos();
  for(var eid in BL){ var lo = BL[eid], eb = teamBot(eid); if(eb && eb.alive && eb.team === "T" && tick - lo.tick <= 10*TICK_HZ) kt.push(lo); }
  var splitBonus = 0;
  if(kt.length >= 2){
    var maxSep = 0;
    for(var i1 = 0; i1 < kt.length; i1++) for(var i2 = i1 + 1; i2 < kt.length; i2++) maxSep = Math.max(maxSep, DM.hypot(kt[i1].x - kt[i2].x, kt[i1].y - kt[i2].y));
    if(maxSep > 480 || (bp && kt.some(function(p){ return DM.hypot(p.x - bp.x, p.y - bp.y) > 650; }))) splitBonus = 0.10;
  }

  var pBase = 1 / (1 + DM.exp(-(ratio - 0.85) * 2.4));
  var slack = secs - needSecs;
  var timeK = !planted ? 1.0 : (mustSave ? 0 : slack < 4 ? 0.45 : slack < 8 ? 0.82 : 1.12);
  var pRetake = mustSave ? 0 : Math.max(0.02, Math.min(0.95,
    (pBase * (0.7 + 0.35 * avgHp) + (hasKit ? 0.08 : 0) + Math.min(0.14, nadesCnt * 0.025) + splitBonus + (avgRisk + avgClutch - 1.0) * 0.10 - (avgDisc - 0.5) * 0.05) * timeK
  ));

  var gearNeedFactor = ecoSlack >= 2500 ? 0.35 : (ecoSlack >= 800 ? 0.72 : 1.25);
  var criticalBonus = (score.T >= matchWinTarget() - 2) ? 1.8 : 0;
  var huntRisk = typeof threatIntentHypotheses === "function" ? threatIntentHypotheses("CT").hunt : 0.2;
  var uRetake = mustSave ? -10 : (pRetake * (5.2 + criticalBonus) - (1 - pRetake) * (teamGear / 3200) * gearNeedFactor * (worth ? 1.0 : 0.15));
  var uSave = !worth ? (mustSave ? 1.2 : -1.0) : ((teamGear / 2400) * gearNeedFactor * Math.max(0.45, 1 - huntRisk * 0.35) + (mustSave ? Math.max(0.5, Math.min(4.5, teamGear / 700)) : 0));

  var eRead = typeof enemyEcoGuess === "function" ? enemyEcoGuess("CT") : { full: true, avg: 4500 };
  var uEcon = -5;
  if((mustSave || pRetake < 0.16) && secs > 9 && kt.length > 0 && (avgGear < 1850 || !worth || ecoSlack >= 2500)){
    uEcon = (!eRead.full || eRead.avg < 4500 ? 2.6 : 1.7) - (avgGear >= 2800 && worth && ecoSlack < 2500 ? 2.0 : 0);
  }

  var mode = "retake", bestU = uRetake, secondU = Math.max(uSave, uEcon), reason = "контекстный ретейк";
  if(uSave > bestU){ mode = "save"; bestU = uSave; secondU = Math.max(uRetake, uEcon); reason = mustSave ? "не успеть на дефуз" : "выгоднее сохранить экипировку"; }
  if(uEcon > bestU){ mode = "econ_damage"; bestU = uEcon; secondU = Math.max(uRetake, uSave); reason = "экономический урон по T"; }
  return { mode: mode, uRetake: +uRetake.toFixed(2), uSave: +uSave.toFixed(2), uEcon: +uEcon.toFixed(2), margin: +(bestU - secondU).toFixed(2), pRetake: +pRetake.toFixed(3), needSecs: needSecs, secs: secs, ecoSlack: ecoSlack, avgGear: avgGear, mustSave: mustSave, reason: reason };
}
function ctAwpShouldSave(b, K){
  if(!K || !K.planted || !b || b.primary !== "AWP") return false;
  var tsA = aliveCount("T");
  if(!K.cts || K.cts.length < 2 || K.cts.length >= tsA) return false;
  if(typeof saveWorth === "function" && !saveWorth("CT")) return false;
  if(teamNextRoundEcoSlack("CT") >= 3200) return false;
  var ev = ctRetakeDecisionEval(K.cts, true);
  if(ev.mustSave) return true;
  var rProf = prof(b, "risk"), cProf = prof(b, "clutch");
  var tolP = rProf > 0.65 && cProf > 0.65 ? 0.16 : 0.23;
  return ev.pRetake < tolP || (ev.secs - ev.needSecs) < 5;
}
// (17.11, перестройка) перенесено из 630 (файл показа) — решения сейва команды
// (v247) сейв — решение команды: личные размены и пики отменяются, в дуэли никто не выходит
function saveCancelTrades(team){
  bots.forEach(function(b){ if(b.team !== team || !b.alive) return;
    tradeEnd(b, true); taskSetFillLock(b, null); moveWaitPop(b, 0, undefined, "save");
    if(b.post && b.post.tag === "tradeR") intentReleaseTask(b); });
}
function teamSaving(team){ var t = team === "CT" ? teamTac.CT : teamTac.T; return !!(t && t.saving); }
function cl0save(){ return teamTac.CT && teamTac.CT.saving; }

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function retakeSetSaveSpot(bot, value){ return bot._saveSpot = value; }
function retakeSetRetakeRole(bot, value){ return bot.retakeRole = value; }
