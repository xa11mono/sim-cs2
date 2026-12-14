// [хозяева: pickSaveSpot, retakeSetRetakeRole, retakeSetSaveSpot, updateRetake]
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
    if(!b.planting){ var rSv = setPost(b, b._saveSpot, null, true, "save"); if(!rSv.ok && rSv.why === "нет пути") retakeSetSaveSpot(b, null); } });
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
// ======================= ШАГ 6: ретейк (план §8, §11.1 п.6) =======================
// После планта у CT роли: Defuser (дефузит; предпочтительно с китом) / Cover
// (держит углы с видом на бомбу, пока идёт дефуз) / Flank (заходит с другой
// стороны) / Save (если ретейк безнадёжен — см. выше).
// Синхронизация: сначала каждый идёт к своей ТОЧКЕ СБОРА — укрытию у сайта,
// откуда бомбу не видно (не подставляться по одному под пост-плант позиции
// T); точки сбора выводятся из геометрии сами: кольцо 230-480px вокруг
// бомбы, делится на сектора по направлению, в каждом — ближайшее к CT
// укрытие. Заходят все вместе, когда у точек собралось достаточно людей —
// или раньше, если по честному расчёту иначе не успеть (путь от точки сбора
// до бомбы + дефуз > остаток таймера).
// (п.6/30 владельца 29.10, м1 р8: лайнап выбран по пути 1100, а шёл 2046 — с v469 движение платит за известных врагов, а длина «сколько
// идти» считалась без этого) длина — того же пути, по которому бот пойдёт (цена команды за известных врагов, его полоса)
function pathLenTo(b, x, y, tz){
  var Q = PATHQ_Q, kz = tz != null ? ","+Math.round(tz/32) : "";
  var gv = typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0;
  var av = typeof botAvoidClimbs === "function" ? botAvoidClimbs(b) : undefined;
  var fSig = typeof pathFireSig === "function" ? pathFireSig() : "";
  var avSig = (av && av.size) ? Array.from(av).sort().join(",") : "";
  var kp = typeof knownPathSpots === "function" ? knownPathSpots(b.team) : [];
  var kpSig = "";
  if(kp.length){
    for(var ki = 0; ki < kp.length; ki++){
      if(ki) kpSig += ";";
      kpSig += Math.round(kp[ki].x/32) + "," + Math.round(kp[ki].y/32);
    }
  }
  var key = "l"+gv+"|"+b.team+"|"+b.id+(b.walking?"|w":"")+"|"+Math.round(b.baseX/Q)+","+Math.round(b.baseY/Q)+","+Math.round((b.z||0)/32)+">"+Math.round(x/Q)+","+Math.round(y/Q)+kz+(fSig?"|f"+fSig:"")+(avSig?"|a"+avSig:"")+(kpSig?"|k"+kpSig:"");
  var p = pathQ(key, function(){ return buildWaypointPath(b.baseX, b.baseY, b.z, x, y, tz != null ? tz : 0, b.team, botLane(b), b.walking, av); });
  if(!p || !p.length){
    var d0 = DM.hypot(x - b.baseX, y - b.baseY);
    return d0 < 64 && navSameFloorZ(b.z, tz, FLOOR_TIER_Z) ? d0 : Infinity;
  }
  var L = 0, px = b.baseX, py = b.baseY;
  for(var i = 0; i < p.length; i++){ var q = p[i]; L += DM.hypot(q[0]-px, q[1]-py); px = q[0]; py = q[1]; }
  return L;
}
// (изоляция, 27.11; аудит Codex № 1–11, C4-A…C) где бомба по знанию CT — одно место для всех решений CT (сейв, ретейк, дефуз, ниндзя,
// взгляд, гранаты): видели (радар команды, датчик knowTeamLook) — точка и время; знают сайт (колл, звук планта, вывод «там не слышали»,
// увиденная бомба) — оценка по местам планта про на этом сайте (данные карты MAP.pro.plants, доли); сайт неизвестен — сайт с большим весом
// гипотез команды о T (знание, не истина); ничего — null (плана ретейка ещё нет). Истинное место бомбы не читается; «заложена» — публичное (HUD)
function ctBombSite(){
  var K = teamAgent("CT").know, cts = bots.filter(function(o){ return o.alive && o.team === "CT" && o.know; });
  var emp = (K && K.emptyPlantSites) || {};
  if(K.bombPt && !K.bombPt.gone && K.bombPt.site) return K.bombPt.site;
  var sure = cts.filter(function(o){ return o.know.plantSite && !o.know.plantGuess; })[0]; if(sure) return sure.know.plantSite;
  if(K.plantSite && !emp[K.plantSite]) return K.plantSite;
  var g = cts.filter(function(o){ return o.know.plantSite && !emp[o.know.plantSite]; })[0]; if(g) return g.know.plantSite;
  var B = belief.CT || {}, m = {}; Object.keys(SITES).forEach(function(X){ if(!emp[X]) m[X] = 0; });
  Object.keys(B).forEach(function(eid){ var P = B[eid]; for(var i = 0; i < P.length; i++){ if(!P[i] || !BZ.cent[i]) continue; var X = knowNearestSite(BZ.cent[i].x, BZ.cent[i].y); if(X in m) m[X] += P[i]; } });
  var best = null; Object.keys(m).forEach(function(X){ if(m[X] > 0 && (!best || m[X] > m[best])) best = X; });
  if(best) return best;
  var leftSites = Object.keys(SITES).filter(function(X){ return !emp[X]; });
  if(leftSites.length === 0 && Object.keys(SITES).length > 0){
    if(K){ K.emptyPlantSites = {}; K.checkedPlantPts = {}; }
    var nearS = null, nearD = Infinity;
    Object.keys(SITES).forEach(function(X){
      var d = cts.reduce(function(acc, c){ return Math.min(acc, DM.hypot(c.x - SITES[X].x, c.y - SITES[X].y)); }, Infinity);
      if(d < nearD){ nearD = d; nearS = X; }
    });
    return nearS || Object.keys(SITES)[0] || null;
  }
  return Object.keys(emp).length > 0 && leftSites.length === 1 ? leftSites[0] : (leftSites[0] || null);
}
function ctBombKnow(){
  var P = teamAgent("CT").know.bombPt;
  // (изоляция, 27.11; ПК 350, м19 обеих карт — падение retakeUtil: GEO[undefined]) видели бомбу лежащей, а потом объявлен плант (публично) —
  // та точка устарела: бомбу подняли и заложили; дальше — по сайту, как без точки
  if(P && P.state !== "planted" && bomb && bomb.state === "planted") P = null;
  if(P && !P.gone) return {x: P.x, y: P.y, z: P.z, site: P.site, exact: true, state: P.state};
  if(!bomb || bomb.state !== "planted") return null;
  var site = ctBombSite(); if(!site) return null;
  var plantPts = sitePlantPro(site), sx = 0, sy = 0, sw = 0;
  plantPts.forEach(function(q){ var w = q.share || 1; sx += q.x*w; sy += q.y*w; sw += w; });
  var c = sw ? walk({x: sx/sw, y: sy/sw}) : {x: SITES[site].x, y: SITES[site].y};
  return {x: c.x, y: c.y, z: null, site: site, exact: false, state: "planted"};
}
// точка для расчётов (путь, укрытие, урон) — по знанию; знания нет — null
function ctBombPos(){ return ctBombKnow(); }
function computeApproaches(cts){
  var bp = ctBombPos(); if(!bp || !bp.site) return [];
  var site = bp.site;
  var tIn = (site && GEO[site] ? [GEO[site].tEntry].concat(entryPts(site) || []) : []).filter(function(q){ return q && q.x != null; });
  var hidden1 = function(x, y){ var bpZ = bp.z != null ? bp.z : visFloorAt(bp.x, bp.y); var hz = visFloorAt(x, y, bpZ); return !hasLOS(x, y, bp.x, bp.y, hz, bpZ) && !tIn.some(function(q){ return hasLOS(x, y, q.x, q.y, hz, q.z != null ? q.z : visFloorAt(q.x, q.y, bpZ)); }); };
  var hidden = function(x, y){ return hidden1(x, y) && [[14,0],[-14,0],[0,14],[0,-14]].every(function(o){ return insideSolidWall(x+o[0], y+o[1]) || hidden1(x+o[0], y+o[1]); }); };
  var sectors = {};
  var rawHidden = [];
  NAVAREAS.forEach(function(z){
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z);
    var d = DM.hypot(c.x-bp.x, c.y-bp.y);
    if(d < 230 || d > 480 || insideSolidWall(c.x, c.y)) return;
    if(!hidden(c.x, c.y)) return;
    var ang = DM.atan2(c.y-bp.y, c.x-bp.x);
    var sec = Math.floor(((ang + Math.PI) / (Math.PI*2)) * 6) % 6;
    var dCT = DM.hypot(c.x-CT_SPAWN.x, c.y-CT_SPAWN.y);
    var zid = zoneIdAt(c.x, c.y), zSt = zid && typeof zoneState === "function" ? zoneState("CT", zid) : null;
    var threatPen = zSt ? ((zSt.flags.enemy || zSt.flags.lost) ? 260 : zSt.mass * 120) : 0;
    var sc = dCT*0.6 + d*0.4 + threatPen;
    var item = {x:c.x, y:c.y, sc:sc, sec:sec};
    rawHidden.push(item);
    if(!sectors[sec] || sc < sectors[sec].sc) sectors[sec] = item;
  });

  var liveCts = (cts && cts.length) ? cts : bots.filter(function(o){ return o.team === "CT" && o.alive && !o._saveSpot; });
  var avgAggr = liveCts.length ? liveCts.reduce(function(a, b){ return a + prof(b, "aggr"); }, 0) / liveCts.length : 0.5;
  var leftS = (bomb && bomb.state === "planted") ? (bombTimeLeftTicks() / TICK_HZ) : 30;
  var pattern = "split";
  if(liveCts.length <= 2 && leftS < 13) pattern = "singlePush";
  else if(liveCts.length >= 2 && (avgAggr >= 0.62 || leftS < 18 || hashRand(roundNum*83 + matchNum*17) < 0.35)) pattern = "sameZoneDual";

  var list = Object.keys(sectors).map(function(k){ return sectors[k]; }).sort(function(a,b){ return a.sc - b.sc; });
  var sameOk = pattern === "sameZoneDual";
  var conflict = function(arr, x, y, sec){
    return arr.some(function(q){
      if(sameOk && arr.length === 1) return DM.hypot(q.x - x, q.y - y) < 110;
      var dd = Math.abs(q.sec - sec); return Math.min(dd, 6-dd) < 2;
    });
  };
  var out = [];
  list.forEach(function(p){
    if(out.length >= (pattern === "singlePush" ? 1 : 3)) return;
    if(conflict(out, p.x, p.y, p.sec)) return;
    out.push(p);
  });
  if(sameOk && out.length === 1){
    rawHidden.sort(function(a, b){ return a.sc - b.sc; });
    for(var rh = 0; rh < rawHidden.length && out.length < 2; rh++){
      var rp = rawHidden[rh];
      if(DM.hypot(rp.x - out[0].x, rp.y - out[0].y) >= 110 && DM.hypot(rp.x - out[0].x, rp.y - out[0].y) <= 450) out.push(rp);
    }
  }
  if(POS[site]){
    var named = [];
    POS[site].ctRetake.forEach(function(n){
      var zp = zonePoint(n, bp); if(!zp) return;
      var d = DM.hypot(zp.x-bp.x, zp.y-bp.y); if(d < 180 || d > 650) return;
      var sp = pickSpots("rt:"+n, zp, 1, {team: "CT", rMax:110, minGap:40, hideFrom:[bp].concat(tIn)})[0] || zp;
      if(!hidden(sp.x, sp.y)) return;
      var ang = DM.atan2(sp.y-bp.y, sp.x-bp.x), sec = Math.floor(((ang + Math.PI) / (Math.PI*2)) * 6) % 6;
      if(conflict(named, sp.x, sp.y, sec)) return;
      named.push({x:sp.x, y:sp.y, sec:sec, name:n});
    });
    if(named.length){
      out.forEach(function(p){ if(named.length < (pattern === "singlePush" ? 1 : 3) && !conflict(named, p.x, p.y, p.sec)) named.push(p); });
      out = named.slice(0, pattern === "singlePush" ? 1 : 3);
    }
  }
  if(!out.length){ var gs = GEO[site]; out.push({x:gs.ctEntry.x, y:gs.ctEntry.y, sec:0}); }
  out.pattern = pattern;
  return out;
}
// (v347, отметка владельца: kyousuke у бомбы, а пишется «сбор на ретейк») точка сбора ближе 300 ед. к бомбе — «у бомбы»: тот же
// сбор (ждёт своих), только подпись (тег gatherSite… тоже начинается с gather)
// (v359, владелец: «когда игрок один, у него тоже "ждёт своих на ретейк"») один живой CT своих не ждёт — «ретейк в одиночку: подход»
function gTag(b, R){ var i = R.assign[b.id]||0, a = R.approaches[i];
  if(bots.filter(function(o){ return o.team === "CT" && o.alive && !o._saveSpot; }).length <= 1) return "gatherSolo"+i;
  var bp = ctBombPos(); return (a && bp && DM.hypot(a.x-bp.x, a.y-bp.y) < 300 ? "gatherSite" : "gather")+i; }
var RT_WAIT = 3, RT_GAP = 400;   // RT_GAP, ед.: второй CT от первого при заходе у про — медиана 411 (322 ретейка Mirage)
var _rtw = 0;   // с — у про второй заходит через ~3 с после первого (комментарий «need» ниже; демки)
function updateRetake(cts){
  var kn = ctBombKnow(); if(!kn){ if(bomb) bomb.retake = null; return; }
  var alive = cts.filter(function(b){ return !b._saveSpot; });
  if(!alive.length) return;
  var kv = kn.site + (kn.exact ? "@" + kn.x + "," + kn.y : ""), R = bomb.retake;
  if(R && R.kv !== kv){
    var apUpd = computeApproaches(alive);
    R.approaches = apUpd; R.kv = kv; R.pattern = apUpd.pattern || R.pattern || "split";
    Object.keys(R.assign).forEach(function(id){ if(R.assign[id] >= R.approaches.length) delete R.assign[id]; });
    logEvent("CT: ретейк — уточнили, где бомба (" + kn.site + (kn.exact ? ", видели" : ", оценка") + "): точки сбора заново");
  }
  if(!R){
    var apInit = computeApproaches(alive);
    R = bomb.retake = {approaches: apInit, assign:{}, phase:"gather", goTick:-1, kv: kv, pattern: apInit.pattern || "split"};
    logEvent("CT: ретейк "+kn.site+" ("+R.pattern+") — "+R.approaches.length+" точк"+(R.approaches.length===1?"а":"и")+" сбора"+
      (R.approaches.some(function(a){ return a.name; }) ? " ("+R.approaches.map(function(a){ return a.name || "укрытие"; }).join(", ")+")" : ""));
  }
  var main = R.approaches[0];
  alive.forEach(function(b){
    if(R.assign[b.id] !== undefined) return;
    var bi = 0, bd = Infinity;
    // (v518c, пак 09.11 п.8; владелец Р-31: «могли пройти в Маркет … зачем перебивать, когда уже почти дошли» — точка сбора была ближайшей по прямой,
    // путь к ней — через Geyser, мид и Short) ближайшая по пути от того места, где бот сейчас (путь на пару «бот — точка» — один раз, при назначении)
    R.approaches.forEach(function(a, i){ var d = pathLenTo(b, a.x, a.y); if(d < bd){ bd = d; bi = i; } });
    R.assign[b.id] = bi;
  });
  if(alive.length >= 3 && R.approaches.length > 1 && !R.flankSet){
    R.flankSet = true;
    var onMain = alive.filter(function(b){ return R.assign[b.id] === 0; });
    if(onMain.length === alive.length){
      var far = onMain.slice().sort(function(a,b){ return DM.hypot(b.baseX-main.x,b.baseY-main.y) - DM.hypot(a.baseX-main.x,a.baseY-main.y); })[0];
      R.assign[far.id] = 1;
    }
  }
  // (v464, владелец: «почему дефузит не ближайший?») дефузер — тот, кто раньше всех снимет бомбу: время дойти по карте
  // (по зонам, а не по прямой — сквозь стены «близко» не считается) + сам дефуз 5 с с китом / 10 без. Раньше выбирался
  // один раз в начале ретейка и оставался, пока жив: в m17 р27 (облако) sh1ro стоял в 100 ед. от бомбы с китом, а дефузер
  // magixx ушёл на CT-спавн — бомба взорвалась. Теперь пересмотр каждый тик, но смена — только если другой успеет
  // заметно раньше (на 2 с — проектное число, чтобы двое не перекидывали роль туда-сюда) и дефузер ещё не сел дефузить.
  var defT = function(b){ return defuseEta(b); };   // (Г1) путь по навмешу; дефузит — остаток
  var def = null, tBest = Infinity;
  alive.forEach(function(b){ var t = defT(b); if(t < tBest){ tBest = t; def = b; } });
  var prevDef = R.defId && alive.filter(function(b){ return b.id === R.defId; })[0];
  if(prevDef && def !== prevDef && (prevDef.defusing || defT(prevDef) - tBest < 2)) def = prevDef;
  if(def && prevDef && def !== prevDef && R.phase === "go") voiceLog("CT", "rtdef", def.id, "я ближе — дефужу я");
  if(def) R.defId = def.id;
  alive.forEach(function(b){ retakeSetRetakeRole(b, (b === def) ? "defuser" : (R.assign[b.id] !== 0 ? "flank" : "cover")); });
  if((R.phase === "gather" || R.phase === "util") && def && ninjaOk()){
    var tLeftN = bombTimeLeftTicks()/TICK_HZ;
    if(tLeftN > defuseEta(def) + 1){
      R.phase = "go"; R.goTick = tick; R.ninja = tick; R.entryId = "-";
      voiceLog("CT", "ninja", def.id, "их нет у бомбы — тихо дефузю, прикройте");
      logEvent("CT: ниндзя-дефуз — все T известны далеко от бомбы");
    }
  }
  // (v257, К3) живых T нет (по табло знает любой) — собираться не от кого: все сразу к бомбе, дефузер дефузит
  if(aliveCount("T") === 0 && !R.allDead){
    R.phase = "go"; if(R.goTick < 0) R.goTick = tick; R.entryId = "-"; R.allDead = true;
    if(def) voiceLog("CT", "alldead", def.id, "их больше нет — бегу дефузить, остальные к бомбе");
    logEvent("CT: ретейк — живых T нет, сразу на бомбу");
  }
  if(R.phase === "gather"){
    // (док 6, п.9: р5 CT убили троих на сайте, стояли в 36–220 от бомбы — и ушли на точки сбора за 200–390, потом обратно; у про от смерти
    // последнего T у бомбы до конца дефуза — 6,6 с, медиана) точка сбора — чтобы зайти вместе, а не по одному; кто уже ближе к бомбе, чем его
    // точка сбора, — уже зашёл: он «на месте»
    var atAp = function(b, a){
      if(!a || !navSameFloorZ(b.z, a.z != null ? a.z : kn.z, FLOOR_TIER_Z)) return false;
      if(DM.hypot(a.x-b.baseX, a.y-b.baseY) < 70) return true;
      var lpB = pathLenTo(b, kn.x, kn.y, kn.z), ptsA = pathPts(a.x, a.y, kn.x, kn.y, a.z != null ? a.z : kn.z, kn.z);
      return ptsA.length > 0 && lpB < polyLen(ptsA);
    };
    var ready = alive.filter(function(b){ return atAp(b, R.approaches[R.assign[b.id]]); }).length;
    // (v583a, владелец 17.11: «сделай нормальный ретейк — посмотри, как ретейкают про»; 322 ретейка Mirage, CT ≥ 2: когда первый у бомбы, второй
    // от него — медиана 411 ед., заходят с одной стороны (разница 21°, зажим 15 %), а стоял ли первый перед заходом ≥ 2 с — 7 %: про не ждут
    // на точке, а сходятся на ходу) путь каждого CT до своей точки — раз в 8 тиков (R.apDist, читает и ход — 535: кто впереди, идёт шагом);
    // «рядом» — на точке или не дальше RT_GAP по пути: заход, когда рядом все, кто успевает (было: все стоят на точках)
    if(!R.apDist || tick % 8 === 0){ R.apDist = {}; alive.forEach(function(b){ var ap = R.approaches[R.assign[b.id]]; if(ap) R.apDist[b.id] = atAp(b, ap) ? 0 : pathLenTo(b, ap.x, ap.y); }); }
    var near = alive.filter(function(b){ var d = R.apDist[b.id]; return d != null && d <= RT_GAP/PX_UNITS; }).length;
    var need = Math.min(alive.length, alive.length >= 3 ? 3 : alive.length);
    // у про второй заходит через ~3с после первого, у ботов было 5с: ждём
    // каждого, кто успевает дойти до своей точки сбора и ещё зайти на дефуз
    var sL = bombTimeLeftTicks()/TICK_HZ, aD = R.approaches[R.assign[def.id]] || R.approaches[0];
    var gN = defuseEta(def, aD) + 1.5;
    need = alive.filter(function(b){ var ap = R.approaches[R.assign[b.id]] || aD; return evalTravel(b, ap, {budgetSec: sL - gN - 2}).ok; }).length;
    need = Math.max(1, need);
    if(!R.gStart) R.gStart = tick;
    var secsLeft = bombTimeLeftTicks()/TICK_HZ;
    // сколько нужно на заход: от точки сбора до бомбы + дефуз
    var a0 = R.approaches[R.assign[def.id]];
    var goNeed = defuseEta(def, a0) + 1.5;
    var late = secsLeft - goNeed < 3;
    // (v370, владелец: «kyousuke после фрага стоит на сборе и ждёт, хотя может играть сам» — снимок р3: 12 с на Bench, T один с 46 HP)
    // инициатива: ждём своих, только пока нас на точках меньше, чем живых T (киллфид — это знает и живой игрок); на точке —
    // только здоровые (HP > LOW_HP). Временное правило владельца (16.10) — потом заменить на числа из демок (сколько про ждут на сборе)
    var readyFit = alive.filter(function(b){ return atAp(b, R.approaches[R.assign[b.id]]) && b.hp > LOW_HP; }).length;
    var initiative = readyFit >= 1 && readyFit >= aliveCount("T") && ready < need;
    // (v583a, владелец 17.11: «долго ретейкают»; поровну — 2 против 2: первый у бомбы 20,1 с у ботов против 11,6 у про) первый на точке ждёт
    // остальных не дольше RT_WAIT — у про второй заходит через ~3 с после первого (тот же замер, что выше в «need»); дольше — заходит
    if(ready >= 1 && !R.firstAt) R.firstAt = tick; else if(!ready) R.firstAt = 0;
    var avgAggrRt = alive.reduce(function(a, b){ return a + prof(b, "aggr"); }, 0) / Math.max(1, alive.length);
    var avgDiscRt = alive.reduce(function(a, b){ return a + prof(b, "disc"); }, 0) / Math.max(1, alive.length);
    var waitSec = Math.max(1.5, Math.min(4.5, RT_WAIT * (1.2 - 0.45 * avgAggrRt + 0.2 * (avgDiscRt - 0.5))));
    var waited = R.firstAt && tick - R.firstAt >= waitSec*TICK_HZ;
    if(waited && ready < need) logEvent("CT: ретейк — ждали остальных " + waitSec.toFixed(1) + " с — заходим");
    if((ready >= 1 && near >= need) || late || initiative || waited){
      if(initiative) logEvent("CT: ретейк — нас на точках "+readyFit+", живых T "+aliveCount("T")+" — заходим, не дожидаясь остальных");
      if(!R.entryId) retakeEntryPick(R, alive, def);
      var util = !late && alive.length >= 2 && retakeUtil(R, alive);
      if(util && util.waitPop){ R.phase = "util"; R.utilTick = tick;
        logEvent("CT: ретейк — все на точках ("+ready+"/"+alive.length+"), "+util.label+" — заход под гранаты"); }
      else { R.phase = "go"; R.goTick = tick;
        logEvent("CT: ретейк — заходим! ("+ready+"/"+alive.length+" на точках"+(util ? ", "+util.label : "")+(late ? ", время поджимает" : "")+")"); }
    }
    R.ready = ready; R.need = need;
  }
  if(R.phase === "util"){
    var popped = nadeFlags["pop:ретейк"] !== undefined && tick - nadeFlags["pop:ретейк"] >= 6;
    var lateU = bombTimeLeftTicks()/TICK_HZ - ((def ? defuseEta(def) : 400/SPEED*1.3 + 10) + 1.5) < 3;
    if(popped || tick - R.utilTick > 2.2*TICK_HZ || lateU){
      R.phase = "go"; R.goTick = tick;
      logEvent("CT: ретейк — заходим"+(popped ? " под флешку!" : "!"));
    }
  }
  // дефуз под смоком: дефузер подходит к бомбе — смок на неё (его или тиммейта),
  // T с пост-плант позиций не видят того, кто дефузит
  if(R.phase === "go" && !nadeFlags.defSmoke && def && aliveCount("T") > 0){
    // (после изоляции, разбор тактика 27.11) смок кладут на бомбу, которую видели (знание точное): оценка по местам планта — облако, смок
    // лёг бы в пустое место; подходящий дефузер бомбу увидит — знание станет точным (датчик knowTeamLook)
    var bpS = ctBombPos(), dDef = bpS ? DM.hypot(def.x-bpS.x, def.y-bpS.y) : Infinity;
    if(bpS && bpS.exact && dDef < 420 && !smokeCovered(bpS.x, bpS.y, "CT")){
      var smk = [def].concat(alive.filter(function(b){ return b !== def; })).filter(function(b){ return b.nades && b.nades.smoke > 0 && !b.nadeTask && DM.hypot(b.x-bpS.x, b.y-bpS.y) < NADE_THROW_RANGE; })[0];
      if(smk && assignNade(smk, "smoke", bpS, "смок на бомбу — дефуз под ним", {now:true}).ok){ nadeFlags.defSmoke = tick;
        voiceLog("CT", "defsmk", smk.id, smk === def ? "кидаю смок на бомбу, дефужу под ним" : "смок на бомбу — "+def.id+", дефузь под ним"); }
    }
  }
  // первый входящий: не дефузер, из основной точки захода, ближе всех к бомбе
  if(R.phase === "go" && !R.entryId) retakeEntryPick(R, alive, def);
}
// первый входящий: не дефузер, из основной точки захода, ближе всех к бомбе. (00_PLAN, ответы владельца 3 и 7А, 05.11) выбирается до
// флешки: флешку кидает не он — «под флешку выходит не тот, кто кидает» (раньше оба — ближайший к бомбе, обычно один и тот же бот)
function retakeEntryPick(R, alive, def){
  var bp = ctBombPos(); if(!bp){ R.entryId = "-"; return; }   // (изоляция, 27.11) где бомба — по знанию CT
  var ents = alive.filter(function(b){ return b !== def; });
  ents.sort(function(a, c){ return ((R.assign[a.id] === 0 ? 0 : 300) + DM.hypot(a.x-bp.x, a.y-bp.y)) - ((R.assign[c.id] === 0 ? 0 : 300) + DM.hypot(c.x-bp.x, c.y-bp.y)); });
  R.entryId = ents[0] ? ents[0].id : "-";
  if(ents[0]) voiceLog("CT", "rtentry", ents[0].id, "захожу первым, "+(def ? def.id+" дефузит за мной" : "прикрывайте"));
}
// (v654 Фаза E, Раздел 9) Независимая координация утилиты ретейка: отсутствие флешки не блокирует молотов/HE/смок
function retakeUtil(R, alive){
  var bp = ctBombPos(); if(!bp) return null;
  var def = alive.filter(function(b){ return b.id === R.defId; })[0];
  var rank = function(b){ return b.id === R.entryId ? 2 : b === def ? 1 : 0; };
  var sortCands = function(list){ return list.slice().sort(function(a, c){ return rank(a) - rank(c) || DM.hypot(a.x-bp.x, a.y-bp.y) - DM.hypot(c.x-bp.x, c.y-bp.y); }); };
  var L = kvLast("CT"), parts = [], waitPop = false;
  var freshTs = [];
  for(var id in L){
    var e = L[id], eo = teamBot(id);
    if(!eo || !eo.alive || eo.team !== "T" || tick - e.tick > 10*TICK_HZ) continue;
    if(DM.hypot(e.x-bp.x, e.y-bp.y) <= 650) freshTs.push({ id: id, pt: e });
  }
  var pickPostTarget = function(avoidBombR){
    var pts = [];
    if(freshTs.length){
      freshTs.forEach(function(ft){
        if(avoidBombR && DM.hypot(ft.pt.x-bp.x, ft.pt.y-bp.y) < avoidBombR) return;
        if(alive.some(function(a){ return DM.hypot(a.x-ft.pt.x, a.y-ft.pt.y) < 110; })) return;
        pts.push({ pt: { x: ft.pt.x, y: ft.pt.y, z: ft.pt.z }, w: 2.0 });
      });
    }
    var P = POS && POS[bp.site] && POS[bp.site].tPost;
    if(P && typeof zonePoint === "function"){
      P.forEach(function(n){
        var zp = zonePoint(n, bp); if(!zp) return;
        if(avoidBombR && DM.hypot(zp.x-bp.x, zp.y-bp.y) < avoidBombR) return;
        if(alive.some(function(a){ return DM.hypot(a.x-zp.x, a.y-zp.y) < 110; })) return;
        var zi = typeof bzOf === "function" ? bzOf(zp.x, zp.y, true, zp.z) : -1;
        var bm = (zi >= 0 && typeof beliefCount === "function") ? beliefCount("CT", [zi]) : 0.2;
        if(bm >= 0.22) pts.push({ pt: zp, w: 0.5 + bm });
      });
    }
    pts.sort(function(a, b){ return b.w - a.w; });
    return pts[0] ? pts[0].pt : null;
  };

  var maxRtDist = Math.round(NADE_THROW_RANGE * 0.95);
  // 1. Флешка на известного T или на бомбу
  if(!nadeFlags.retakeFlash){
    var flCands = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.flash > 0; }));
    for(var fi = 0; fi < flCands.length; fi++){
      var fl = flCands[fi], tgtF = {x: bp.x, y: bp.y}, bestA = Infinity;
      freshTs.forEach(function(ft){ var dd = DM.hypot(ft.pt.x-fl.x, ft.pt.y-fl.y); if(dd <= maxRtDist && dd < bestA){ bestA = dd; tgtF = {x:ft.pt.x, y:ft.pt.y, z:ft.pt.z}; } });
      if(DM.hypot(tgtF.x - fl.x, tgtF.y - fl.y) > maxRtDist) continue;
      var flTxt = "даю флешку "+(tgtF.x === bp.x && tgtF.y === bp.y ? "на бомбу" : "на "+calloutName(tgtF.x, tgtF.y))+" — заходим на хлопок";
      if(assignNade(fl, "flash", tgtF, "ретейк", {bkey:"CT.retake.flash."+bp.site, now:true, throwVoice:{key:"rtflash", text:flTxt}}).ok){
        nadeFlags.retakeFlash = true; waitPop = true;
        parts.push(fl.id+" — флеш");
        break;
      }
    }
  }

  // 2. Зажигательная / молотов на известную постплант-позицию T (вдали от самой бомбы, чтобы не мешать дефузу)
  if(!nadeFlags.retakeFire){
    var fbCands = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && ((b.nades.inc||0) + (b.nades.molly||0)) > 0; }));
    var fTgt = fbCands.length ? pickPostTarget(120) : null;
    if(fTgt){
      for(var fbi = 0; fbi < fbCands.length; fbi++){
        var fb = fbCands[fbi];
        if(DM.hypot(fTgt.x - fb.x, fTgt.y - fb.y) > maxRtDist) continue;
        var fKey = (fb.nades.inc || 0) > 0 ? "inc" : "molly";
        if(assignNade(fb, fKey, fTgt, "ретейк: огонь на постплант", {bkey:"CT.retake.fire."+bp.site, now:true}).ok){
          nadeFlags.retakeFire = true;
          parts.push(fb.id+" — огонь");
          break;
        }
      }
    }
  }

  // 3. HE граната по известному T или вероятному постплант-углу
  if(!nadeFlags.retakeHe){
    var heCands = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.he > 0; }));
    var heTgt = heCands.length ? pickPostTarget(0) : null;
    if(heTgt){
      for(var hi = 0; hi < heCands.length; hi++){
        var heb = heCands[hi];
        if(DM.hypot(heTgt.x - heb.x, heTgt.y - heb.y) > maxRtDist) continue;
        if(assignNade(heb, "he", heTgt, "ретейк: HE на постплант", {bkey:"CT.retake.he."+bp.site, now:true}).ok){
          nadeFlags.retakeHe = true;
          parts.push(heb.id+" — HE");
          break;
        }
      }
    }
  }

  // 4. Смок отрезать актуальную угрозу T + смок на линию AWP
  if(!nadeFlags.retakeSmoke && !(teamTac.CT && teamTac.CT.saving) && retakeCutUseful()){
    var smTgt = retakeSmokeTarget(bp);
    var smr = smTgt ? sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.smoke > 0; }))[0] : null;
    if(smr && assignNade(smr, "smoke", smTgt, "отрезать угрозу T", {bkey:"CT.retake.smoke."+bp.site, now:true}).ok){
      nadeFlags.retakeSmoke = true; waitPop = true;
      parts.push(smr.id+" — смок");
    }
  }
  if(!nadeFlags.retakeAwpSmoke){
    var awpT = null;
    for(var eidR in L){ var loR = L[eidR]; if(loR.src !== "spotted" || tick - loR.tick > 10*TICK_HZ) continue; var eR = teamBot(eidR);
      if(eR && eR.alive && teamSawGun("CT", eidR, "AWP") && DM.hypot(loR.x-bp.x, loR.y-bp.y) < 1000){ awpT = loR; break; } }
    if(awpT){
      var ap0 = R.approaches[0] || bp;
      var smA = sortCands(alive.filter(function(b){ return !b.nadeTask && b.nades && b.nades.smoke > 0; }))[0];
      var spA = {x: awpT.x + (ap0.x-awpT.x)*0.4, y: awpT.y + (ap0.y-awpT.y)*0.4};
      if(smA && assignNade(smA, "smoke", spA, "ретейк: смок на AWP", {now:true}).ok){
        nadeFlags.retakeAwpSmoke = true; waitPop = true;
        voiceLog("CT", "rtawp", smA.id, "у них AWP "+calloutName(awpT.x, awpT.y)+" — смок на его линию");
        parts.push(smA.id+" — смок AWP");
      }
    }
  }
  return parts.length ? { label: parts.join(", "), waitPop: waitPop } : null;
}
function retakePost(b, cts){
  var R = bomb.retake;
  var bp = ctBombPos();
  if(!R || !bp){
    if(bomb && !bp) bomb.retake = null;
    var taK = teamAgent("CT").know, emp = (taK && taK.emptyPlantSites) || {};
    var bestS = null, bestD = Infinity;
    Object.keys(SITES).forEach(function(X){
      if(emp[X]) return;
      var pt = SITES[X].plant || SITES[X], dd = DM.hypot(b.x - pt.x, b.y - pt.y);
      if(dd < bestD){ bestD = dd; bestS = pt; }
    });
    if(!bestS){
      var firstKey = Object.keys(SITES)[0];
      bestS = firstKey ? (SITES[firstKey].plant || SITES[firstKey]) : null;
    }
    if(bestS){
      var rFb = setPost(b, bestS, bestS, true, "retake");
      if(!rFb.ok && rFb.why === "нет пути" && b.post && b.post.tag === "retake") clearPost(b);
    }
    return;
  }
  var a = R.approaches[R.assign[b.id] || 0] || bp;
  if(!R.allDead && aliveCount("T") > 0 && (R.phase === "gather" || R.phase === "util")){
    // стоим в укрытии и смотрим туда, откуда будет заход
    // один из собирающихся смотрит не на бомбу, а в спину — туда, откуда может
    // прийти лёркер (проход между сайтами), пока T ещё хватает на люрк.
    // (v260, В3) Спину держит замыкающий — кто дальше всех от бомбы; передний держит
    // вход со стороны сайта. Пересмотр — только если «смотрящий» оказался впереди всех
    // (проектное правило: прямого источника нет, docs/DECISIONS.md v260)
    if(aliveCount("T") >= 2){
      var dBp = function(o){ return DM.hypot(o.x-bp.x, o.y-bp.y); };
      var bwc = cts.filter(function(o){ return o.id === R.backWatch && o.alive; })[0];
      // (v518c, пак 09.11 п.8; Р-31: «смотрю спину» ×3) смотрящий спину закреплён, пока жив (раньше роль передавалась, когда он оказывался ближе
      // всех к бомбе, и каждая передача заново шла в войс); колл — один раз за раунд на игрока
      if(!bwc){
        var bwb = null; cts.forEach(function(o){ if(o.alive && (!bwb || dBp(o) > dBp(bwb))) bwb = o; });
        var nbw = bwb ? bwb.id : "-";
        if(nbw !== R.backWatch){ R.backWatch = nbw; if(bwb) voiceLog("CT", "back"+bwb.id+"@"+roundNum, bwb.id, "смотрю спину"); } }
      if(R.backWatch === b.id){ var rBw = setPost(b, a, GEO.rotator, true, gTag(b, R), 0); if(!rBw.ok && rBw.why === "нет пути") R.backWatch = "-"; return; }
    }
    // (док 6) уже ближе к бомбе, чем своя точка сбора, — назад на сбор не идёт: ждёт своих там, где стоит
    // (v560, В102, м1794418230042 р11 93,7 с CT1: точка сбора менялась каждые 0,1–0,3 с — бот в 484 от бомбы, его точка в 480: «ближе / дальше»
    // переключалось на каждом шаге, а «где стою» ехало вместе с ним) решение «жду здесь» — одно на ретейк, в плане ретейка, с местом, где решил
    var WS = R.waitAt || (R.waitAt = {});
    if(!WS[b.id] && a && navSameFloorZ(b.z, a.z != null ? a.z : bp.z, FLOOR_TIER_Z)){
      var ptsBp = pathPts(a.x, a.y, bp.x, bp.y, a.z != null ? a.z : bp.z, bp.z);
      if(ptsBp.length && pathLenTo(b, bp.x, bp.y, bp.z) < polyLen(ptsBp)) WS[b.id] = {x:b.baseX, y:b.baseY, z:b.z};
    }
    if(WS[b.id]){ var rWs = setPost(b, WS[b.id], bp, true, gTag(b, R), 0); if(!rWs.ok && rWs.why === "нет пути") delete WS[b.id]; return; }
    var rAp = setPost(b, a, bp, true, gTag(b, R), 0);
    if(!rAp.ok && rAp.why === "нет пути") retakeClear(b, R, cts, a, bp);
    return;
  }
  if(b.retakeRole === "defuser"){
    // (v469, п.17 владельца 29.10: «чтобы искали дефузы — 10 секунд, но успевают добежать до кита и раздефузить») дефузер без кита: кит
    // своего убитого лежит рядом с дорогой — сначала за ним, если так снимет бомбу раньше (дефуз 5 с вместо 10) и успевает до взрыва
    if(!b.kit){ var KT = retakeKitFor(b, bp); if(KT && setPost(b, {x:KT.x, y:KT.y, z:KT.z}, bp, true, "retakeKit").ok) return; }
    // дефузер не тапает бомбу сразу на заходе (под пост-плант позиции T):
    // сначала первый входящий чистит, дефузер — за ним. Сразу — если время
    // поджимает, он один или первый уже на сайте/погиб
    if(!R.allDead && !retakeDefGo(b, R, cts)){
      // (v370) заходить первым некому (один или первый погиб) — сам чистит сайт, как первый, а не стоит у бомбы
      var entB = R.entryId && R.entryId !== b.id && bots.filter(function(o){ return o.id === R.entryId && o.alive; })[0];
      if(!entB) return retakeClear(b, R, cts, a, bp);
      var dsp = pickSpots("retakeD"+bp.site+"_"+(R.assign[b.id]||0), bp, 1, {team: "CT", rMin:120, rMax:320, minGap:60, must:[bp], see:[a]})[0];
      if(!setPost(b, dsp || a, bp, true, "retakeCover").ok && dsp){ if(!setPost(b, a, bp, true, "retakeCover").ok) return retakeClear(b, R, cts, a, bp); }
      return;
    }
    if(!bp.exact){
      var taK = teamAgent("CT").know, chkM = (taK && taK.checkedPlantPts && taK.checkedPlantPts[bp.site]) || {};
      var checkPt = bp, bestChkD = Infinity;
      if(DM.hypot(b.x - bp.x, b.y - bp.y) < 260 && typeof sitePlantPro === "function"){
        var pPts = sitePlantPro(bp.site) || [];
        for(var pi = 0; pi < pPts.length; pi++){
          if(chkM[pi]) continue;
          var ddChk = DM.hypot(pPts[pi].x - b.x, pPts[pi].y - b.y);
          if(ddChk < bestChkD){ bestChkD = ddChk; checkPt = pPts[pi]; }
        }
      }
      var rChk = setPost(b, checkPt, checkPt, true, "retake");
      if(!rChk.ok && rChk.why === "нет пути") retakeClear(b, R, cts, a, bp);
      return;
    }
    var rDf = setPost(b, bp, null, true, "defuse");
    if(!rDf.ok && rDf.why === "нет пути") retakeClear(b, R, cts, a, bp);
    return;
  }
  // остальные заходят за первым с задержкой ~0.5с (не толпой в один проход)
  if(R.goTick >= 0 && !R.allDead){
    if(!R.delay){
      R.delay = {}; var dm = 0;
      R.approaches.forEach(function(ap){ dm = Math.max(dm, evalTravel(ap, bp, {noWeapon: true, targetZ: bp.z}).sec); });
      R.approaches.forEach(function(ap, i){ R.delay[i] = Math.min(2.5*TICK_HZ, Math.max(0, (dm - evalTravel(ap, bp, {noWeapon: true, targetZ: bp.z}).sec)*TICK_HZ)); });
    }
    var dl = R.delay[R.assign[b.id]||0] || 0;
    if(tick - R.goTick < dl){
      var rDl = setPost(b, a, bp, true, gTag(b, R), 0);
      if(!rDl.ok && rDl.why === "нет пути") R.goTick = Math.min(R.goTick, tick - dl);
      else return;
    }
  }
  if(R.entryId && R.entryId !== "-" && b.id !== R.entryId && tick - R.goTick < 0.5*TICK_HZ){
    if(setPost(b, a, bp, true, gTag(b, R), 0).ok) return;
  }
  retakeClear(b, R, cts, a, bp);
}
function retakeKitFor(b, bp){
  var left = bombTimeLeftTicks()/TICK_HZ, tNo = evalTravel(b, bp, {padSec: 10}).sec, best = null, bt = tNo;
  groundItems.forEach(function(G){ if(G.kind !== "kit") return;
    var t = evalTravel(b, G).sec + evalTravel(G, bp, {noWeapon: true, path: false, detourMul: 1.3, padSec: 5}).sec;
    if(t < bt && t + 1.5 < left){ bt = t; best = G; } });
  return best;
}
function retakeSmokeBlocksOwnApproach(pt, bp){
  var rtAp = (bomb && bomb.retake && bomb.retake.approaches) || [];
  if(!pt || !bp || !rtAp.length) return false;
  for(var ai = 0; ai < rtAp.length; ai++){
    var ap = rtAp[ai];
    if(!ap) continue;
    if(DM.hypot(pt.x - ap.x, pt.y - ap.y) < NADE.smoke.radius * 1.15) return true;
    if(segPtDist(pt.x, pt.y, ap.x, ap.y, bp.x, bp.y) < NADE.smoke.radius * 0.85 &&
       DM.hypot(pt.x - ap.x, pt.y - ap.y) < DM.hypot(bp.x - ap.x, bp.y - ap.y) - 40) return true;
  }
  return false;
}
function retakeSmokeTarget(bp){
  if(!bp || !bp.site || (teamTac.CT && teamTac.CT.saving)) return null;
  var gs = GEO[bp.site]; if(!gs) return null;
  var aliveTs = bots.filter(function(o){ return o.alive && o.team === "T"; });
  if(!aliveTs.length) return null;
  var L = kvLast("CT") || {}, foeSpots = [];
  aliveTs.forEach(function(o){
    var q = L[o.id];
    if(q && tick - q.tick <= 14*TICK_HZ){
      foeSpots.push({x: q.x, y: q.y, z: q.z, w: Math.max(0.4, 1.4 - (tick - q.tick)/(12*TICK_HZ)), fresh: true});
    } else if(typeof knowEnemySpots === "function"){
      (knowEnemySpots("CT", o.id) || []).forEach(function(sp){
        if(sp && sp.w >= 0.14) foeSpots.push({x: sp.x, y: sp.y, z: sp.z, w: sp.w, fresh: false});
      });
    }
  });
  if(!foeSpots.length) return (!retakeSmokeBlocksOwnApproach(gs.tEntry, bp)) ? {x: gs.tEntry.x, y: gs.tEntry.y, z: gs.tEntry.z} : null;
  var entCands = typeof threatEntrances === "function" ? threatEntrances("CT", bp, 650).map(function(E){ return {pt: E.pt, w: E.w || 0}; }) : [];
  if(!entCands.some(function(c){ return DM.hypot(c.pt.x - gs.tEntry.x, c.pt.y - gs.tEntry.y) < 160; })){
    entCands.push({pt: {x: gs.tEntry.x, y: gs.tEntry.y, z: gs.tEntry.z}, w: 0.05});
  }
  var best = null, bestSc = -1;
  entCands.forEach(function(c){
    var p = c.pt; if(!p || insideSolidWall(p.x, p.y) || retakeSmokeBlocksOwnApproach(p, bp)) return;
    var db = DM.hypot(p.x - bp.x, p.y - bp.y);
    if(db < 130 || db > 900) return;
    var dirW = c.w || 0;
    foeSpots.forEach(function(f){
      var df = DM.hypot(f.x - bp.x, f.y - bp.y);
      if(df < 180){ dirW += f.w * 0.1; return; }
      var segD = segPtDist(p.x, p.y, f.x, f.y, bp.x, bp.y);
      if(segD <= NADE.smoke.radius * 1.45 && DM.hypot(p.x - f.x, p.y - f.y) < df + 120){
        dirW += f.w * (f.fresh ? 2.2 : 1.0);
      }
    });
    if(dirW > bestSc){ bestSc = dirW; best = {x: p.x, y: p.y, z: p.z, score: dirW}; }
  });
  return best && best.score >= 0.18 ? best : null;
}
function retakeSmokeLineRelevant(pt, site){
  var bp = typeof ctBombPos === "function" ? ctBombPos() : null;
  if(!bp || !pt || (teamTac.CT && teamTac.CT.saving)) return false;
  if(retakeSmokeBlocksOwnApproach(pt, bp)) return false;
  var tgt = retakeSmokeTarget(bp);
  if(!tgt) return false;
  return DM.hypot(pt.x - tgt.x, pt.y - tgt.y) <= NADE.smoke.radius * 2.2;
}
function retakeClear(b, R, cts, a, bp){
  if(!bp || !bp.site) return;
  // прикрытие/фланг — места с видом на бомбу или её подходы, с распределением секторов угрозы между прикрывающими CT
  var others = cts.filter(function(c){ return c.retakeRole !== "defuser" && !c.defusing && R.assign[c.id] === R.assign[b.id]; });
  var spots = pickSpots("retake"+bp.site+"_"+(R.assign[b.id]||0), bp, Math.max(1, others.length), {team: "CT", rMin:80, rMax:300, minGap:90, must:[bp], see:[a]});
  var oi = Math.max(0, others.indexOf(b));
  var sp = spots[oi] || bp;
  var coverTargets = [], Lr = kvLast("CT") || {};
  for(var eidC in Lr){
    var eC = Lr[eidC], eoC = teamBot(eidC);
    if(!eoC || !eoC.alive || tick - eC.tick > 10*TICK_HZ) continue;
    if(DM.hypot(eC.x - bp.x, eC.y - bp.y) <= 1100) coverTargets.push({x: eC.x, y: eC.y, z: eC.z, w: 2.0});
  }
  if(typeof threatEntrances === "function"){
    var spZ = (sp.z != null ? sp.z : visFloorAt(sp.x, sp.y)) + VIS_EYE.stand;
    threatEntrances("CT", bp, 650).forEach(function(E){
      if(!E || !E.pt) return;
      var ez = (E.pt.z != null ? E.pt.z : visFloorAt(E.pt.x, E.pt.y)) + VIS_EYE.stand;
      if(typeof smokeBlocks === "function" && smokeBlocks(sp.x, sp.y, E.pt.x, E.pt.y, spZ, ez)) return;
      coverTargets.push({x: E.pt.x, y: E.pt.y, z: E.pt.z, w: E.w || 0.2});
    });
  }
  coverTargets.sort(function(p, q){ return (q.w || 0) - (p.w || 0); });
  var cLook = coverTargets.length ? coverTargets[oi % coverTargets.length] : bp;
  var rCl = setPost(b, sp, cLook, true, (b.id === R.entryId) ? "retakeEntry" : "retake");
  if(!rCl.ok && rCl.why === "нет пути" && spots[oi]){ var rCl2 = setPost(b, bp, cLook, true, (b.id === R.entryId) ? "retakeEntry" : "retake"); if(!rCl2.ok && rCl2.why === "нет пути" && b.post && (b.post.tag === "retake" || b.post.tag === "retakeEntry")) clearPost(b); }
}
function retakeDefGo(b, R, cts){
  if(aliveCount("T") === 0) return true;
  var bp = ctBombPos(); if(!bp) return false;   // (изоляция, 27.11) где бомба — по знанию CT
  var secsLeft = bombTimeLeftTicks()/TICK_HZ;
  var late2 = secsLeft - (defuseEta(b) + 1) < 2.5;
  if(late2) return true;
  // (v370, снимок р3: kyousuke один против одного T на сайте сразу сел дефузить и умер) один на ретейке или один T — дефузит
  // сразу, только если сайт уже проверен: сам у бомбы (≤ 320 — точки зачистки) ≥ 1,5 с и никого не видит, или где последний T — знаем (≤ 5 с) и он далеко
  // от бомбы (> 600). Иначе сначала чистит сайт (retakeClear). Числа 1,5 с и 600 — проектные
  var solo = cts.filter(function(o){ return !o._saveSpot; }).length <= 1, oneT = aliveCount("T") <= 1;
  if(solo || oneT){
    if(DM.hypot(b.x-bp.x, b.y-bp.y) < 320 && !b._sawEnemy && tick - (b._lastSawT||-1e9) > 1.5*TICK_HZ){ if((b._nearBombT = b._nearBombT || tick) && tick - b._nearBombT > 1.5*TICK_HZ) return true; }
    else b._nearBombT = 0;
    var BLd = kvLast("CT"), farT = Object.keys(BLd).some(function(e){ var q = BLd[e]; return q && tick - q.tick <= 5*TICK_HZ && bots.some(function(o){ return o.id === e && o.alive; }) && DM.hypot(q.x-bp.x, q.y-bp.y) > 600; });
    if(oneT && farT) return true;
    if(solo) return false;
  }
  var ent = R.entryId && bots.filter(function(o){ return o.id === R.entryId; })[0];
  if(!ent || !ent.alive || ent.hp <= LOW_HP) return true;
  if(DM.hypot(ent.x-bp.x, ent.y-bp.y) < 280) return true;
  return tick - R.goTick > 2.5*TICK_HZ;
}
// (17.11, перестройка) перенесено из 630 (файл показа) — решения сейва команды
// (v247) сейв — решение команды: личные размены и пики отменяются, в дуэли никто не выходит
function saveCancelTrades(team){
  bots.forEach(function(b){ if(b.team !== team || !b.alive) return;
    tradeEnd(b, true); taskSetFillLock(b, null); moveWaitPop(b, 0, undefined, "save");
    if(b.post && b.post.tag === "tradeR") clearPost(b); });
}
function teamSaving(team){ var t = team === "CT" ? teamTac.CT : teamTac.T; return !!(t && t.saving); }
function cl0save(){ return teamTac.CT && teamTac.CT.saving; }

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function retakeSetSaveSpot(bot, value){ return bot._saveSpot = value; }
function retakeSetRetakeRole(bot, value){ return bot.retakeRole = value; }
