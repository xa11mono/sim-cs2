// [хозяева: —]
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
      var rFb = intentProposeTask(b, bestS, bestS, true, "retake");
      if(!rFb.ok && rFb.why === "нет пути" && b.post && b.post.tag === "retake") intentReleaseTask(b);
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
      if(R.backWatch === b.id){ var rBw = intentProposeTask(b, a, GEO.rotator, true, gTag(b, R), 0); if(!rBw.ok && rBw.why === "нет пути") R.backWatch = "-"; return; }
    }
    // (док 6) уже ближе к бомбе, чем своя точка сбора, — назад на сбор не идёт: ждёт своих там, где стоит
    // (v560, В102, м1794418230042 р11 93,7 с CT1: точка сбора менялась каждые 0,1–0,3 с — бот в 484 от бомбы, его точка в 480: «ближе / дальше»
    // переключалось на каждом шаге, а «где стою» ехало вместе с ним) решение «жду здесь» — одно на ретейк, в плане ретейка, с местом, где решил
    var WS = R.waitAt || (R.waitAt = {});
    if(!WS[b.id] && a && navSameFloorZ(b.z, a.z != null ? a.z : bp.z, FLOOR_TIER_Z)){
      var ptsBp = pathPts(a.x, a.y, bp.x, bp.y, a.z != null ? a.z : bp.z, bp.z);
      if(ptsBp.length && pathLenTo(b, bp.x, bp.y, bp.z) < polyLen(ptsBp)) WS[b.id] = {x:b.baseX, y:b.baseY, z:b.z};
    }
    if(WS[b.id]){ var rWs = intentProposeTask(b, WS[b.id], bp, true, gTag(b, R), 0); if(!rWs.ok && rWs.why === "нет пути") delete WS[b.id]; return; }
    var rAp = intentProposeTask(b, a, bp, true, gTag(b, R), 0);
    if(!rAp.ok && rAp.why === "нет пути") retakeClear(b, R, cts, a, bp);
    return;
  }
  if(b.retakeRole === "defuser"){
    // (v469, п.17 владельца 29.10: «чтобы искали дефузы — 10 секунд, но успевают добежать до кита и раздефузить») дефузер без кита: кит
    // своего убитого лежит рядом с дорогой — сначала за ним, если так снимет бомбу раньше (дефуз 5 с вместо 10) и успевает до взрыва
    if(!b.kit){ var KT = retakeKitFor(b, bp); if(KT && intentProposeTask(b, {x:KT.x, y:KT.y, z:KT.z}, bp, true, "retakeKit").ok) return; }
    // дефузер не тапает бомбу сразу на заходе (под пост-плант позиции T):
    // сначала первый входящий чистит, дефузер — за ним. Сразу — если время
    // поджимает, он один или первый уже на сайте/погиб
    if(!R.allDead && !retakeDefGo(b, R, cts)){
      // (v370) заходить первым некому (один или первый погиб) — сам чистит сайт, как первый, а не стоит у бомбы
      var entB = R.entryId && R.entryId !== b.id && bots.filter(function(o){ return o.id === R.entryId && o.alive; })[0];
      if(!entB) return retakeClear(b, R, cts, a, bp);
      var dsp = pickSpots("retakeD"+bp.site+"_"+(R.assign[b.id]||0), bp, 1, {team: "CT", rMin:120, rMax:320, minGap:60, must:[bp], see:[a]})[0];
      if(!intentProposeTask(b, dsp || a, bp, true, "retakeCover").ok && dsp){ if(!intentProposeTask(b, a, bp, true, "retakeCover").ok) return retakeClear(b, R, cts, a, bp); }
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
      var rChk = intentProposeTask(b, checkPt, checkPt, true, "retake");
      if(!rChk.ok && rChk.why === "нет пути") retakeClear(b, R, cts, a, bp);
      return;
    }
    var rDf = intentProposeTask(b, bp, null, true, "defuse");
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
      var rDl = intentProposeTask(b, a, bp, true, gTag(b, R), 0);
      if(!rDl.ok && rDl.why === "нет пути") R.goTick = Math.min(R.goTick, tick - dl);
      else return;
    }
  }
  if(R.entryId && R.entryId !== "-" && b.id !== R.entryId && tick - R.goTick < 0.5*TICK_HZ){
    if(intentProposeTask(b, a, bp, true, gTag(b, R), 0).ok) return;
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
  var rCl = intentProposeTask(b, sp, cLook, true, (b.id === R.entryId) ? "retakeEntry" : "retake");
  if(!rCl.ok && rCl.why === "нет пути" && spots[oi]){ var rCl2 = intentProposeTask(b, bp, cLook, true, (b.id === R.entryId) ? "retakeEntry" : "retake"); if(!rCl2.ok && rCl2.why === "нет пути" && b.post && (b.post.tag === "retake" || b.post.tag === "retakeEntry")) intentReleaseTask(b); }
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
