// [хозяева: ctBrainPlayers]

// часть ctBrain (Р3.2 команда, разрезание в прежнем порядке) — операторы строк 420–745 исходного ctBrain
function ctPickSaveSpotBudgeted(b){
  var ct = typeof teamTac !== "undefined" && teamTac.CT ? teamTac.CT : null;
  if(ct){
    if(ct._svPickTick !== tick){ ct._svPickTick = tick; ct._svPickN = 0; }
    if(ct._svPickN >= 1) return false;
    ct._svPickN++;
  }
  retakeSetSaveSpot(b, pickSaveSpot(b));
  return true;
}
function ctBrainPlayers(K){
  K.cts.forEach(function(b){
    if(b.defusing) return;
    var role = ctRoleNow(b);   // (18.11) роль погибшего берёт живой ниже по важности (ct-setup)
    if((K.planted || K.ct.preSave) && K.ct.saving){
      if(b._saveSpot && tick % 8 === 0 && saveRouteBlockedByEnemy(b)){
        if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "saveRoute:" + b.id, { commitmentTicks: 64, gain: 3.5, switchingCost: 1, emergency: true, reason: "враг на пути сейва" }).ok){
          retakeSetSaveSpot(b, null);
        }
      }
      if(!b._saveSpot) ctPickSaveSpotBudgeted(b);
      if(b.post && taskProp(b.post.tag, "pickupTask") && taskAlive(b)) return;
      var rSvC = intentProposeTask(b, b._saveSpot || {x:CT_SPAWN.x, y:CT_SPAWN.y}, ctBombPos(), true, "save", { rejectAction: { kind: "saveSpotClear" } });
      if(!rSvC.ok && rSvC.why === "нет пути" && b._saveSpot) retakeSetSaveSpot(b, null);
      return;
    }
    if(K.planted && K.ct.econDamage && !K.ct.saving){
      if(bombTimeLeftTicks() / TICK_HZ < 9.5){
        if(!b._saveSpot) ctPickSaveSpotBudgeted(b);
        var rEcSv = intentProposeTask(b, b._saveSpot || {x:CT_SPAWN.x, y:CT_SPAWN.y}, ctBombPos(), true, "save", { rejectAction: { kind: "saveSpotClear" } });
        if(!rEcSv.ok && rEcSv.why === "нет пути" && b._saveSpot) retakeSetSaveSpot(b, null);
        return;
      }
      var BLe = kvLast("CT"), bestT = null, bestTd = Infinity, bpEc = ctBombPos();
      for(var eidE in BLe){
        var loE = BLe[eidE], eoE = teamBot(eidE);
        if(!eoE || !eoE.alive || eoE.team !== "T" || tick - loE.tick > 10*TICK_HZ) continue;
        if(bpEc && bombDamageAt(loE.x, loE.y, bpEc) > 0 && DM.hypot(loE.x - bpEc.x, loE.y - bpEc.y) < 380) continue;
        var ddE = DM.hypot(loE.x - b.x, loE.y - b.y);
        if(ddE < bestTd){ bestTd = ddE; bestT = loE; }
      }
      if(bestT && intentProposeTask(b, {x:bestT.x, y:bestT.y, z:bestT.z}, bestT, false, "hunt").ok) return;
    }
    if(K.ct.bombDown && K.ct.bombWatch.id === b.id){
      if(intentProposeTask(b, K.ct.bombWatch.pt, K.ct.bombDown, true, "bombwatch").ok) return; }
    if(!K.ct.saving && ctLandPunish(b)) return;
    var flankKeep = !K.planted || ((typeof aliveCount !== "function" || aliveCount("T") > 0) && !K.cts.some(function(o){ return o.defusing; }) && !(bomb.retake && bomb.retake.defId === b.id));
    if(flankKeep && K.ct.flank && !K.ct.flank.dead && K.ct.flank.id === b.id && !K.ct.saving && flankPost(b, K.ct.flank, K.planted)) return;
    // Контекстный сейв AWP вместо жёсткого правила 2v3+
    if(typeof ctAwpShouldSave === "function" ? ctAwpShouldSave(b, K) : (K.planted && b.primary === "AWP" && K.cts.length === 2 && aliveCount("T") >= 3 && saveWorth("CT"))){
      if(b._saveSpot && tick % 8 === 0 && saveRouteBlockedByEnemy(b)){
        if(typeof decisionGateTry !== "function" || decisionGateTry("CT", "saveRoute:" + b.id, { commitmentTicks: 64, gain: 3.5, switchingCost: 1, emergency: true, reason: "враг на пути сейва AWP" }).ok){
          retakeSetSaveSpot(b, null);
        }
      }
      if(!b._saveSpot){ retakeSetSaveSpot(b, pickSaveSpot(b)); voiceLog("CT", "awpsave"+b.id, b.id, K.cts.length+" на "+aliveCount("T")+" — сейвлю AWP"); }
      var rAwpS = intentProposeTask(b, b._saveSpot, ctBombPos(), true, "save", { rejectAction: { kind: "saveSpotClear" } }); if(!rAwpS.ok && rAwpS.why === "нет пути") retakeSetSaveSpot(b, null); return;
    }
    if(K.planted){
      if(bomb && bomb.retake && typeof ctBombPos === "function" && ctBombPos()){ retakePost(b, K.cts); return; }
      retakePost(b, K.cts);
      return;
    }
    if(ctEarlyPeek(b, K.ct)) return;
    if(ctInfoCheck(b, K.ct, K.cts)) return;   // (v555) середина раунда, инфы давно нет — один CT проверяет зону
    // ---- слышно плант рядом: сбить его — выйти на линию, откуда видно того, кто ставит ----
    var PHs = teamIntel.CT.plantHeard;
    // с умом: под плант лезут, только если нас там не меньше, чем их (или время
    // раунда почти вышло — тогда плант решает раунд). Иначе "их больше — под
    // плант не лезу": держит свою линию и играет ретейк вместе, а не бежит
    // в одиночку на 2–3 T, которые прикрывают ставящего
    var spSmart = true;
    if(PHs && tick - PHs.tick < PLANT_TICKS + 32 && DM.hypot(b.x-PHs.x, b.y-PHs.y) < 480 && !K.ct.saving){
      var tNearP = Math.max(1, intelEstimate("CT", PHs.x, PHs.y, 450, 5*TICK_HZ).n);
      var ctNearP = K.cts.filter(function(o){ return DM.hypot(o.x-PHs.x, o.y-PHs.y) < 600; }).length;
      var secLeftP = ROUND_TIME_SEC - (simTime - roundStartTime);
      spSmart = ctNearP >= tNearP || secLeftP < 12 || hasLOS(b.x, b.y, PHs.x, PHs.y, b.z);
      if(!spSmart && b._noStopLog !== PHs.tick){ b._noStopLog = PHs.tick;
        voiceLog("CT", "nostop"+b.id, b.id, "их "+tNearP+", нас "+ctNearP+" — под плант не лезу, держу и играем ретейк"); }
    }
    if(spSmart && PHs && tick - PHs.tick < PLANT_TICKS + 32 && DM.hypot(b.x-PHs.x, b.y-PHs.y) < 480 && !K.ct.saving){
      var ppt = {x:PHs.x, y:PHs.y};
      var sps = pickSpots("stopplant"+Math.round(ppt.x/40)+","+Math.round(ppt.y/40), ppt, 4, {team: "CT", rMin:60, rMax:280, minGap:50, must:[ppt]});
      var bsp = null, bsd = Infinity;
      sps.forEach(function(q){ var d = DM.hypot(q.x-b.x, q.y-b.y); if(d < bsd){ bsd = d; bsp = q; } });
      // (00_PLAN, пакет тактики, ответ владельца 6 от 04.11: «плант идёт (3,2 с): успевает убить — главное; нет — сильная позиция; не бежать
      // через открытое ради безнадёжной попытки») не успевает дойти до места, откуда видно ставящего, до конца планта — не бежит (ретейк)
      if(bsp && !hasLOS(b.x, b.y, PHs.x, PHs.y, b.z) && evalTravel(b, bsp).ticks > PHs.tick + PLANT_TICKS - tick){
        if(b._noStopLog !== PHs.tick){ b._noStopLog = PHs.tick; voiceLog("CT", "nostopT"+b.id, b.id, "не успеваю сбить плант — держу, играем ретейк"); }
        bsp = null; }
      if(bsp){
        if(intentProposeTask(b, bsp, ppt, true, "stopplant", {
          renew: true,
          renewWhy: "ct",
          acceptAction: { kind: "stopPlantAccept", phTick: PHs.tick, until: tick + 2*TICK_HZ, voiceTxt: "слышу плант — иду сбивать!" }
        }).ok){
          return;
        }
      }
    }
    // ---- последний CT до планта: одно решение, а не "то ротация, то опорник" ----
    if(K.cts.length === 1 && ctClutch(b, K.ct)) return;
    // ---- минус мидер: мид не бросают пустым ----
    if(!K.ct.call && K.cts.length >= 3 && midCoverPost(b, K.cts)) return;
    // ---- слышит нескольких, но со своей точки их не видно — выйти туда, откуда видно ----
    if(b.atPost && !b._sawEnemy && tick >= (b._reangleNext||0) && taskProp(b.post.tag, "reangleHolder")){
      var sg2 = typeof threatKnownEnemies === "function" ? threatKnownEnemies(b, {maxAge: 5*TICK_HZ, maxDist: 650, onlySound: true, includeVisible: false, includeLkp: true, includeSounds: true}) : [];
      var srcs = {}, sx = 0, sy = 0, sn = 0;
      for(var q2=0; q2<sg2.length; q2++){
        var g2 = sg2[q2], dk2 = g2.id || (Math.round(g2.x/40)+","+Math.round(g2.y/40));
        if(srcs[dk2]) continue;
        if(DM.hypot(g2.x-b.x, g2.y-b.y) > 650 || hasLOS(b.x, b.y, g2.x, g2.y, b.z, g2.z)) continue;
        srcs[dk2] = true; sx += g2.x; sy += g2.y; sn++;
      }
      if(sn >= 2){
        var sc0 = {x:sx/sn, y:sy/sn}, kk = DM.hypot(b.x-SITES.A.x, b.y-SITES.A.y) < DM.hypot(b.x-SITES.B.x, b.y-SITES.B.y) ? "A" : "B";
        var bestR = null, bestRN = null, brd = Infinity;
        POS[kk].ctHold.forEach(function(n){
          var q = namedSpot(n, b, {team: "CT", see:[sc0], key:"reang"}); if(!q) return;
          var d = DM.hypot(q.x-b.x, q.y-b.y); if(d < 40 || d > 380 || !hasLOS(q.x, q.y, sc0.x, sc0.y, q.z != null ? q.z : visFloorAt(q.x, q.y, b.z), sc0.z != null ? sc0.z : visFloorAt(sc0.x, sc0.y, b.z))) return;
          if(d < brd){ brd = d; bestR = q; bestRN = n; }
        });
        b._reangleNext = tick + 8*TICK_HZ;
        if(bestR){
          if(intentProposeTask(b, bestR, sc0, true, "repos", {
            renew: true,
            renewWhy: "ct",
            acceptAction: { kind: "keep", until: tick + 6*TICK_HZ, why: "ct", logTxt: b.id + ": слышит " + sn + " — выходит на «" + bestRN + "», откуда их видно" }
          }).ok){
            return;
          }
        }
      }
    }
    var call = K.ct.call;
    var strong = call && call.count >= 2;
    // любой колл — ротатор и роумер идут на помощь; подтверждённый выход (2+) — и мидер
    var oldRot = call && (role === "rotator" || role === "roamer" || (strong && role === "mid"));
    if(K.ct.guardSite && K.ct.guardSite.id === b.id && !(K.ct.rot && K.ct.rot[b.id])) role = "anchor" + K.ct.guardSite.site;
    if(b.post && (b.post.tag === "rotate" || b.post.tag === "rotateHold") && !(call && K.ct.rot && K.ct.rot[b.id])) intentReleaseTask(b);
    if(call && ((K.ct.rot && K.ct.rot[b.id]))){
      var gc = GEO[call.site];
      // раздел: ротация не в одну и ту же открытую точку вслепую по умолчанию —
      // 1) смотрим туда, где враг РЕАЛЬНО известен (свежий вижу/слышу у этого
      //    сайта), а не всегда строго во вход, иначе бот держит вход, пока враг
      //    заходит совсем с другой стороны;
      // 2) если рядом с этим сайтом ещё нет ни одного своего — в одиночку не
      //    лезем на открытую опорную точку (там его просто расстреляют с двух
      //    углов), сначала подтягиваемся до входа на сайт и ждём напарника;
      // 3) когда напарник уже есть — берём одну из нескольких прикрытых точек,
      //    а не всегда одну и ту же (её иначе легко читать по прошлым раундам)
      var siteC = SITES[call.site];
      var threatSig = null, TIsig = teamIntel.CT.sig;
      for(var si=TIsig.length-1; si>=0; si--){
        var sgz = TIsig[si];
        if(tick - sgz.tick > 6*TICK_HZ) break;
        if((sgz.type==="spotted" || sgz.type==="sound") && DM.hypot(sgz.x-siteC.x, sgz.y-siteC.y) < 450){ threatSig = sgz; break; }
      }
      var lookPt = threatSig ? {x:threatSig.x, y:threatSig.y} : gc.tEntry;
      // (плант 74%) ротация по одному в стак — не заходят по одному: первый у
      // входа CT ждёт второго (до ~5с), дальше заходят вместе
      var defOn = K.cts.filter(function(o){ return DM.hypot(o.x-siteC.x, o.y-siteC.y) < 450; }).length;
      if(call.count >= 2.6 && defOn <= 1 && DM.hypot(b.x-siteC.x, b.y-siteC.y) > 380 && !(bomb && bomb.state === "planted")){
        var RG = K.ct._rg || (K.ct._rg = {}); var rg = RG[call.site] || (RG[call.site] = {since:tick, go:false});
        var atEnt = K.cts.filter(function(o){ return K.ct.rot[o.id] && DM.hypot(o.x-gc.ctEntry.x, o.y-gc.ctEntry.y) < 280; }).length;
        if(!rg.go && (atEnt >= 2 || tick - rg.since > 5*TICK_HZ || Object.keys(K.ct.rot).length <= 1)){ rg.go = true;
          if(atEnt >= 2) voiceLog("CT", "rgo"+call.site+roundNum, b.id, "мы вдвоём у входа — заходим вместе"); }
        if(!rg.go){
          var hs0 = pickSpots("rg"+call.site, gc.ctEntry, 3, {team: "CT", rMin:40, rMax:220, minGap:55, hideFrom:[siteC, gc.tEntry], see:[gc.ctEntry]});
          var rgPt = hs0[Object.keys(K.ct.rot).sort().indexOf(b.id) % Math.max(1, hs0.length)] || gc.ctEntry;
          if(intentProposeTask(b, rgPt, siteC, true, "rotateHold").ok) return;
        }
      }
      if(K.ct.playRetake && K.ct.playRetake.site === call.site && DM.hypot(b.x-siteC.x, b.y-siteC.y) > 380){
        // ждём у входа CT, вне видимости с сайта: подтянуться к бомбе на ретейк
        var hs = pickSpots("prt"+call.site, gc.ctEntry, 4, {team: "CT", rMin:60, rMax:260, minGap:60, hideFrom:[siteC, gc.tEntry], see:[gc.ctEntry]});
        var hi2 = Object.keys(K.ct.rot).sort().indexOf(b.id);
        if(intentProposeTask(b, hs[Math.max(0, hi2) % Math.max(1, hs.length)] || gc.ctEntry, gc.ctEntry, true, "rotateHold").ok) return;
      }
      // важно: сайт всё равно надо прикрыть, поэтому НЕ ждём напарника, чтобы
      // не оставить точку вообще пустой — просто не всегда одна и та же открытая
      // точка и не всегда взгляд строго во вход по умолчанию
      var ctMem = typeof teamTac !== "undefined" && teamTac.CT ? teamTac.CT : null;
      var rotSt = ctMem ? ((ctMem._rotSpot && ctMem._rotSpot.r === roundNum && ctMem._rotSpot.site === call.site) ? ctMem._rotSpot : (ctMem._rotSpot = {r: roundNum, site: call.site, by: {}, spots: null, spotsAt: -1})) : null;
      var chosenR = rotSt ? rotSt.by[b.id] : null;
      if(chosenR && spotTaken(b, chosenR)) chosenR = null;
      if(!chosenR){
        var rSpots = (rotSt && rotSt.spots && tick - (rotSt.spotsAt || -1e9) < 16) ? rotSt.spots : null;
        if(!rSpots){
          var apos = anchorPosOf(call.site);
          rSpots = pickSpots("rotateSpots"+call.site, siteDefCenter(call.site), 5, {team: "CT", rMax:230, minGap:60, see:[lookPt], hideFrom:[gc.tStage],
            cross: apos ? {from:apos, pt:gc.tEntry} : null});
          if(rotSt){ rotSt.spots = rSpots; rotSt.spotsAt = tick; }
        }
        if(rSpots && rSpots.length){
          var freeR = rSpots.filter(function(q){ return !spotTaken(b, q); }), poolR = freeR.length ? freeR : rSpots;
          var rPick = weightedPick(poolR.length, roundNum*271 + (b.id.charCodeAt(b.id.length-1)||0)*17 + (role==="rotator"?11:role==="roamer"?23:37));
          chosenR = poolR[rPick];
          if(rotSt && chosenR) rotSt.by[b.id] = chosenR;
        }
      }
      var rDest = chosenR || siteC;
      if(b._reloading || (b.ammo <= 0 && !b._onPistol && b.weapon && !b.planting && !b.defusing)) return;
      if(DM.hypot(b.x-siteC.x, b.y-siteC.y) > 600) safeRotate(b, rDest, call.site);
      if(b.post && b.post.tag === "rotate" && DM.hypot(b.post.x - rDest.x, b.post.y - rDest.y) < 40 && b._task && tick - b._task.t0 < POST_DWELL){
        postKeep(b);
      } else {
        var rRot = intentProposeTask(b, rDest, lookPt, true, "rotate", role==="rotator"?1:-1);
        if(!rRot.ok && rRot.why === "нет пути" && rDest !== siteC){
          var rRot2 = intentProposeTask(b, siteC, lookPt, true, "rotate", role==="rotator"?1:-1);
          if(rRot2.ok && rotSt) rotSt.by[b.id] = siteC;
          else if(!rRot2.ok && rRot2.why === "нет пути" && b.post && b.post.tag === "rotate") intentReleaseTask(b);
        }
      }
      return;
    }
    // (v342, отметка владельца: «бомба выбита — колл, а NiKo стоит опорником на Palace») C4 лежит у другого сайта (колл «бомба
    // лежит — держим её», ct.bombDown), CT ≤ 3 — опорник идёт к бомбе: на его сайте без бомбы ставить нечего. При 4–5 CT остаётся
    if((role === "anchorA" || role === "anchorB") && K.ct.bombDown && K.cts.length <= 3 && !(bomb && bomb.state === "planted")){
      var kMine = role === "anchorA" ? "A" : "B", kBomb = kMine === "A" ? "B" : "A", bd = K.ct.bombDown;
      if(DM.hypot(bd.x-SITES[kBomb].x, bd.y-SITES[kBomb].y) + 250 < DM.hypot(bd.x-SITES[kMine].x, bd.y-SITES[kMine].y)){
        var dcB = siteDefCenter(kBomb);
        var bdp = pickSpots("bdrot"+kBomb, dcB, 3, {team: "CT", rMax:260, minGap:60, see:[{x:bd.x, y:bd.y}], hideFrom:[GEO[kBomb].tStage]})[0] || dcB;
        var wasBd = b.post && b.post.tag === "rotate:bomb";
        if(!intentProposeTask(b, bdp, {x:bd.x, y:bd.y}, true, "rotate:bomb", {
          acceptAction: {
            kind: "ctBombRotAccept",
            wasBd: !!wasBd,
            kBomb: kBomb,
            kMine: kMine,
            pt: {x: bdp.x, y: bdp.y, z: bdp.z},
            voiceTxt: "бомба " + kBomb + ", иду с " + kMine
          }
        }).ok) return;
        return;
      }
    }
    var nMidPre = 0, midLostPre = false, midBackPre = !!(b._midBack && b._midBack.round === roundNum && tick < b._midBack.until);
    if((role === "mid" || ((role === "rotator" || role === "roamer") && !b._sawEnemy)) && GEO && GEO.ctMid){
      var estMidPre = intelEstimate("CT", GEO.ctMid.x, GEO.ctMid.y, 680, 4*TICK_HZ);
      nMidPre = (estMidPre.seen || 0) + (estMidPre.heard || 0);
      var midZPre = typeof zoneIdAt === "function" ? zoneIdAt(GEO.ctMid.x, GEO.ctMid.y) : null;
      var zsPre = midZPre && typeof zoneState === "function" ? zoneState("CT", midZPre) : null;
      midLostPre = !!(zsPre && (zsPre.primary === "lost" || (zsPre.flags && zsPre.flags.lost)));
    }
    var midCarePre = rmemRecent(RMEM.midDeath, 3).length >= 2;
    var midDangerPre = !!(midBackPre || midLostPre || nMidPre >= (midCarePre ? 1 : 2));
    var midMateBusy = role !== "mid" && midDangerPre &&
      K.ct.setup && K.ct.setup.roles && K.ct.setup.roles[role] &&
      (function(){ var qm = ctRolePt(K.ct.setup, role); return !!(qm && ctSideOf(qm.x, qm.y) === "M"); })();
    if(midMateBusy){
      var hotM = siteHeat.A >= siteHeat.B ? "A" : "B";
      var rpnM = (MAP.tactics.plays.rotatorHot || {})[hotM];
      var mhBack2 = pickSpots("midback2", GEO.rotator || GEO.ctMid, 4, {team: "CT", rMin: 100, rMax: 340, minGap: 90, hideFrom: [GEO.tMid, GEO.ctMidLook], see: [GEO.ctMid]});
      var mp2 = mhBack2.filter(function(q){ return !spotTaken(b, q, "post"); })[0] || namedSpot(rpnM, GEO.ctMid, {team: "CT", hideFrom: [GEO.tMid], key: "midback2"}) || GEO.rotator;
      if(mp2 && intentProposeTask(b, mp2, GEO.ctMid, true, "mid:back").ok) return;
    }
    var holdMidCovHyst = b._midCover && b._midCover.round === roundNum && tick < (b._midCover.until || 0) &&
      !K.ct.call && !K.cts.some(function(o){ return ctRoleRead(o) === "mid"; });
    if(!(role === "mid" && midDangerPre) && !midMateBusy && !holdMidCovHyst){
      if(ctSetupRole(b, role, K.ct)) return;
    }
    if(role === "anchorA" || role === "anchorB"){
      // опорник каждый раунд встаёт на одну из нескольких позиций у сайта, а не
      // всегда в одну точку — иначе T кидали бы молотов/флешку ровно в него по
      // заученной точке (в CS тоже меняют позиции, чтобы не читали)
      var kA = role === "anchorA" ? "A" : "B", dcA = siteDefCenter(kA);
      // раздел 11.1: точки оценены и по второму направлению обзора (мид —
      // коннектор, "двойное покрытие"), и со штрафом за места, куда T в этом
      // матче уже кидали молотов/HE по этому сайту ("занимают под раскид")
      var opts = pickSpots("anchorOpts"+kA, dcA, 5, {team: "CT", rMax:230, minGap:60,
        see:[GEO[kA].tEntry], seeW:[{pt:GEO.ctMid, w:0.6}], hideFrom:[GEO[kA].tStage],
        avoidNades: enemyNadeSpots("CT", kA)});
      var isSmgAn = typeof posWeaponClass === "function" && posWeaponClass(b) === "smg";
      if(isSmgAn && opts.length > 1 && GEO[kA] && GEO[kA].tEntry){
        opts = opts.slice().sort(function(a, c){
          return DM.hypot(a.x - GEO[kA].tEntry.x, a.y - GEO[kA].tEntry.y) - DM.hypot(c.x - GEO[kA].tEntry.x, c.y - GEO[kA].tEntry.y);
        });
      }
      var pickI = isSmgAn ? 0 : weightedPick(opts.length, roundNum*131 + matchNum*977 + (kA==="A"?1:2));
      // позиции по названиям зон (Temple, Back Site, 90, First Lane…): каждый
      // раунд — одна из них; первые в списке чаще, последние — как офф-угол
      var names = (PRO_ROLE["anchor"+kA]), ents = [GEO[kA].tEntry].concat(entryPts(kA));
      var ni = posPickName(b, names, roundNum*131 + matchNum*977 + (kA==="A"?1:2));
      var nsp = namedSpot(names[ni], dcA, {team: "CT", see:ents, hideFrom:[GEO[kA].tStage], key:"hold"+kA});
      if(isSmgAn && nsp && opts[0] && GEO[kA] && GEO[kA].tEntry && DM.hypot(nsp.x - GEO[kA].tEntry.x, nsp.y - GEO[kA].tEntry.y) > 350){
        nsp = opts[0];
      }
      var holdPt = nsp || opts[pickI];
      if(nsp && b._holdLog !== roundNum){ holdSetHoldLog(b, roundNum); logEvent(b.id+": держит "+kA+" с «"+names[ni]+"»"); }
      // (плант 74%) опорник один на сайте, а туда идут 3+ (колл/гранаты выхода):
      // раньше стоял на своём угле и умирал первым, и сайт брали 4 на 0. Про в
      // такой ситуации отходит к входу CT, тянет время и остаётся живым на ретейк
      var cl = K.ct.call;
      if(cl && cl.site === kA && cl.count >= 2.6 && !(bomb && bomb.state === "planted") &&
         ((cl.seen || 0) >= 2 || (cl.nades || 0) >= 2 || cl.bombSeen) &&
         !K.cts.some(function(o){ return o !== b && DM.hypot(o.x-SITES[kA].x, o.y-SITES[kA].y) < 450; })){
        if(!b._afPt || b._afPt.round !== roundNum || b._afPt.k !== kA){
          var afp = pickSpots("afall"+kA, GEO[kA].ctEntry, 3, {team: "CT", rMin:40, rMax:260, minGap:50, hideFrom:[GEO[kA].tEntry, SITES[kA]], see:[GEO[kA].ctEntry]})[0];
          b._afPt = {round:roundNum, k:kA, pt: afp || GEO[kA].ctEntry};
          voiceLog("CT", "afall"+kA+roundNum, b.id, "их ~"+Math.round(cl.count)+" на "+kA+", я один — отхожу к CT, тяну время, ретейк с ротацией");
        }
        var rAf = intentProposeTask(b, b._afPt.pt, SITES[kA], true, "anchor:fall", { rejectAction: { kind: "afPtClear" } });
        if(!rAf.ok && rAf.why === "нет пути") b._afPt = null;
        return;
      }
      // (v280, владелец 14.10: игрок 7 в Dark шёл петлёй ради 54 px) место сменилось на соседнее (< 100 px — проектное число) —
      // остаётся, где стоит: это то же место
      // (v570, прогон 217: Ancient «застрял (anchor): пост заново 12 раз за 5 с») «то же место» — точка, которую дала задача (post.src), а не
      // сдвинутая setPost'ом (было: сдвинутая шла назад в setPost, сдвигалась снова — два места по очереди каждый тик)
      var hp0 = postSrc(b);
      if(b.post && b.post.tag === "anchor" && holdPt && DM.hypot(holdPt.x-hp0.x, holdPt.y-hp0.y) < 100) holdPt = {x:hp0.x, y:hp0.y};
      var rAn = intentProposeTask(b, holdPt, lookFrom(holdPt, ents, GEO[kA].tEntry, b), true, "anchor");
      if(!rAn.ok && rAn.why === "нет пути" && opts[pickI] && opts[pickI] !== holdPt){ var rAn2 = intentProposeTask(b, opts[pickI], lookFrom(opts[pickI], ents, GEO[kA].tEntry, b), true, "anchor"); if(!rAn2.ok && rAn2.why === "нет пути" && b.post && b.post.tag === "anchor") intentReleaseTask(b); }
    }
    else if(role === "mid"){
      // раздел: дефолтная точка мида была одной и той же ВСЕГДА открытой точкой
      // со статичным взглядом — бот стоял в открытую, даже если известно, где
      // враг реально был. Теперь: несколько укрытых вариантов вместо одной
      // открытой точки, и взгляд — туда, где враг реально недавно замечен
      // рядом с мидом, а не всегда в одну сторону по умолчанию
      var midThreat = null, TImid = teamIntel.CT.sig;
      for(var smi=TImid.length-1; smi>=0; smi--){
        var sgm = TImid[smi];
        if(tick - sgm.tick > 6*TICK_HZ) break;
        if((sgm.type==="spotted"||sgm.type==="sound") && DM.hypot(sgm.x-GEO.ctMid.x, sgm.y-GEO.ctMid.y) < 420){ midThreat = sgm; break; }
      }
      var midLook = midThreat ? {x:midThreat.x, y:midThreat.y} : GEO.ctMidLook;
      // мидер с AWP: не всегда мид — иногда встаёт снайпером на сайт (длинная
      // линия), в остальное время пикает/держит мид
      if(b.primary === "AWP" && !midThreat){
        var rr2 = hashRand(roundNum*613 + matchNum*29);
        var AS = MAP.tactics.plays.awpSite, AWPS = null;   // набор карты: none — доля раундов на миде, sets — места по долям
        if(AS && rr2 >= AS.none){ for(var asi = 0; asi < AS.sets.length; asi++){ AWPS = AS.sets[asi].spots; if(rr2 < AS.sets[asi].upTo) break; } }
        if(AWPS){
          var AW = AWPS[Math.floor(hashRand(roundNum*7 + matchNum)*AWPS.length)];
          var awl = zonePoint(AW.l, SITES[AW.k]);
          var awp = namedSpot(AW.n, SITES[AW.k], {team: "CT", see: awl ? [awl] : [], hideFrom:[GEO[AW.k].tStage], key:"awp"+AW.k});
          if(awp){
            if(intentProposeTask(b, awp, awl || GEO[AW.k].tEntry, true, "set:awp"+AW.k).ok){
              if(b._awpLog !== roundNum){ b._awpLog = roundNum; logEvent(b.id+" (AWP): играет на "+AW.k+" с «"+AW.n+"», держит «"+AW.l+"»"); }
              return;
            }
          }
        }
      }
      // мидер один против мид-группы T: раньше стоял на Top Mid/Sniper Nest
      // до конца и умирал первым в ~40% раундов (двое T на одного). Теперь:
      // на миде слышно/видно двоих+ — отходит на глубокую точку (Red Room/
      // Connector сторона), откуда их встретит вместе с тиммейтами
      var midBackActive = !!(b._midBack && b._midBack.round === roundNum && tick < b._midBack.until);
      if(!b._sawEnemy || midBackActive){
        var estMid2 = intelEstimate("CT", GEO.ctMid.x, GEO.ctMid.y, 680, 4*TICK_HZ);
        var nMid = (estMid2.seen || 0) + (estMid2.heard || 0);
        var midZ2 = typeof zoneIdAt === "function" ? zoneIdAt(GEO.ctMid.x, GEO.ctMid.y) : null;
        var zsMid2 = midZ2 && typeof zoneState === "function" ? zoneState("CT", midZ2) : null;
        var midLost2 = !!(zsMid2 && (zsMid2.primary === "lost" || (zsMid2.flags && zsMid2.flags.lost)));
        var midCare = rmemRecent(RMEM.midDeath, 3).length >= 2;   // (10) рано умирал — отходит уже от одного
        var onMidSpot = DM.hypot(b.x - GEO.ctMid.x, b.y - GEO.ctMid.y) < 620;
        if((!b._sawEnemy && onMidSpot && (nMid >= (midCare ? 1 : 2) || midLost2)) || midBackActive){
          if(!b._midBack || b._midBack.round !== roundNum){
            var MHb = (MAP.tactics.plays.midHold || {}).back;   // куда мидер отходит (набор карты)
            var backCands = pickSpots("midback", GEO.ctMid, 4, {team: "CT", rMin:180, rMax:420, minGap:90, hideFrom:[GEO.tMid, GEO.ctMidLook]});
            var deep = (MHb && namedSpot(MHb, GEO.ctMid, {team: "CT", hideFrom:[GEO.tMid], see:[GEO.ctMid], key:"midback"})) ||
                       backCands.filter(function(q){ return !spotTaken(b, q, "post"); })[0] || backCands[0];
            if(deep && spotTaken(b, deep, "post") && backCands.length){
              var freeBk = backCands.filter(function(q){ return !spotTaken(b, q, "post"); })[0];
              if(freeBk) deep = freeBk;
            }
            b._midBack = {round:roundNum, pt:deep || GEO.ctMid, until: tick + 12*TICK_HZ};
            voiceLog("CT", "midback"+roundNum, b.id, nMid >= 1 ? "на миде их "+Math.max(1, Math.round(nMid))+" — отхожу глубже, не дуэлю один" : "мид потерян — отхожу глубже");
          }
          if(!b._sawEnemy && (nMid >= 2 || midLost2)) b._midBack.until = tick + 8*TICK_HZ;
          var rMb = intentProposeTask(b, b._midBack.pt, GEO.ctMid, true, "mid:back");
          if(!rMb.ok && rMb.why === "нет пути") b._midBack = null;
          return;
        }
      }
      var midOpts = pickSpots("ctMidOpts", GEO.ctMid, 5, {team: "CT", rMax:190, minGap:55, see:[midLook], hideFrom:[GEO.tMid]});
      var midPick = weightedPick(midOpts.length, roundNum*191 + matchNum*433);
      // вперёд — реже; чаще глубже (набор карты: tactics.plays.midHold; Ancient — Jungle/Red Room, вперёд Top Mid/Sniper Nest)
      var MH = MAP.tactics.plays.midHold || {};
      // (v411, Б5з) места мида — и свои места игрока по демкам карты, выбор по доле его времени (posPickName)
      var mNames = posNamesOwn(b, MH.safe ? MH.safe : POS.M.ctHold), mi = posOwnZones(b.team, nick(b.id)).length ? posPickName(b, mNames, roundNum*191 + matchNum*433 + 7) : weightedPick(mNames.length, roundNum*191 + matchNum*433 + 7);
      // (10) мидер рано умирал в 2 из 3 последних раундов — в этом раунде глубже
      if(MH.care && rmemRecent(RMEM.midDeath, 3).length >= 2){ mNames = MH.care; mi = weightedPick(MH.care.length, roundNum*191 + matchNum*433 + 7);
        if(b._midCareV !== roundNum){ b._midCareV = roundNum; voiceLog("CT", "midcare"+roundNum, b.id, "меня на миде рано снимают — сегодня играю глубже"); } }
      var mp = !midThreat ? namedSpot(mNames[mi], GEO.ctMid, {team: "CT", see:[GEO.ctMidLook, GEO.tMid], hideFrom:[GEO.tMid], key:"mid"}) : null;
      // (мидер) разбор ранних смертей: в 6 из 14 у мидера был пистолет против AK
      // на 450–530px (заведомо проигранная дуэль), AWP умирал на 250px в упор.
      // Позиция — под оружие: пистолет/ПП — ближний угол у двери (длинные линии
      // закрыты), AWP — самая дальняя точка, откуда виден мид
      if(!midThreat){
        var wT = b.weapon ? b.weapon.tier : 0, isAwp = b.weapon && (b.weapon.key === "AWP" || b.weapon.key === "SSG");
        if(isAwp){
          var ac = pickSpots("midAwpLong", GEO.ctMid, 6, {team: "CT", rMax:340, minGap:50, see:[GEO.ctMidLook], hideFrom:[]})
            .filter(function(q){ return hasLOS(q.x, q.y, GEO.ctMidLook.x, GEO.ctMidLook.y, q.z != null ? q.z : visFloorAt(q.x, q.y, b.z), GEO.ctMidLook.z != null ? GEO.ctMidLook.z : visFloorAt(GEO.ctMidLook.x, GEO.ctMidLook.y, b.z)); })
            .sort(function(a, c){ return DM.hypot(c.x-GEO.ctMidLook.x, c.y-GEO.ctMidLook.y) - DM.hypot(a.x-GEO.ctMidLook.x, a.y-GEO.ctMidLook.y); });
          if(ac[0]){ mp = ac[0]; if(b._mwV !== roundNum){ b._mwV = roundNum; logEvent(b.id+" (AWP): мид с дальней точки — дистанция моя"); } }
        }   // (v520) ветка «пистолет / ПП — ближний угол, спрятанный от мида» убрана: правило на оружие ставило мидера за стену (отметка владельца
            // 09.11 м200 р1); место — общий выбор мида (midOpts: видеть мид, прятаться от T-мида), обзор поста проверяет setPost (postViewPoint)
      }
      if(mp && b._holdLog !== roundNum){ holdSetHoldLog(b, roundNum); logEvent(b.id+": мид с «"+mNames[mi]+"»"); }
      var rMid = intentProposeTask(b, mp || midOpts[midPick], midLook, true, "mid");
      if(!rMid.ok && rMid.why === "нет пути" && mp && midOpts[midPick]){ var rMid2 = intentProposeTask(b, midOpts[midPick], midLook, true, "mid"); if(!rMid2.ok && rMid2.why === "нет пути" && b.post && b.post.tag === "mid") intentReleaseTask(b); }
    }
    else if(role === "rotator"){
      if(K.ct.setup ? K.ct.setup.rot === "212" : BAL.ctSetup === "2-1-2"){
        // (v285, владелец 14.10: «в 2-1-2 пропадает опорник на A») 2-1-2 — это двое на A, мид, двое на B: роумер — второй на B
        // (roam212), ротатор — второй на A (раньше — к «горячему» сайту или на точку про-ротатора Alley/Red Room между сайтами,
        // и на A оставался один)
        var ks = siteHeat.A >= siteHeat.B ? "A" : "B";
        var ap2 = anchorPosOf(ks);
        if(!secondOnSite(b, ks, ap2))
        groupPost([b], siteDefCenter(ks), GEO[ks].tEntry, "anchor2"+ks, {team: "CT", rMin:70, rMax:230, minGap:60, see:[GEO[ks].tEntry], hideFrom:[GEO[ks].tStage],
          cross: ap2 ? {from:ap2, pt:GEO[ks].tEntry} : null});
      } else {
        // 1-1-1: ротатор бегает по первой инфе (это делает блок ротаций выше);
        // погиб мидер — занимает мид; иначе стоит на связке с видом на проход,
        // а не лицом в стену
        var midAlive = K.cts.some(function(o){ return ctRoleRead(o) === "mid"; });
        if(!midAlive){
          var mn = POS.M.ctHold[weightedPick(POS.M.ctHold.length, roundNum*17 + 3)];
          var mpp = namedSpot(mn, GEO.ctMid, {team: "CT", see:[GEO.ctMidLook, GEO.tMid], hideFrom:[GEO.tMid], key:"rotmid"}) || GEO.ctMid;
          if(b._rotMidLog !== roundNum){ b._rotMidLog = roundNum; logEvent(b.id+": мидер погиб — занимает мид («"+mn+"»)"); }
          var rRm = intentProposeTask(b, mpp, GEO.ctMidLook, true, "mid");
          if(!rRm.ok && rRm.why === "нет пути" && mpp !== GEO.ctMid){ var rRm2 = intentProposeTask(b, GEO.ctMid, GEO.ctMidLook, true, "mid"); if(!rRm2.ok && rRm2.why === "нет пути" && b.post && b.post.tag === "mid") intentReleaseTask(b); }
        } else {
          // Alley и так закрывают мид и опорники — ротатор ждёт ближе к сайту,
          // куда T чаще ходят или где обнаружено вероятное давление (prep_support):
          // место ротатора у этого сайта (rotatorHot), оттуда он помогает быстрее и держит полезный угол
          var prepSiteR = (K.ct.defState === "prep_support" && K.ct.prepSite) ? K.ct.prepSite : null;
          var hotR = prepSiteR || (siteHeat.A >= siteHeat.B ? "A" : "B");
          var rpn = (MAP.tactics.plays.rotatorHot || {})[hotR];
          var rEnts = [GEO[hotR].tEntry].concat(entryPts(hotR)).concat([SITES[hotR]]);
          var rp = (namedSpot(rpn, SITES[hotR], {team: "CT", see:rEnts, key:"rot"+hotR})) || GEO.rotator;
          var rl = lookFrom(rp, rEnts, SITES[hotR], b);
          var rRt = intentProposeTask(b, rp, rl, true, "rotator");
          if(!rRt.ok && rRt.why === "нет пути" && rp !== GEO.rotator){ var rRt2 = intentProposeTask(b, GEO.rotator, rl, true, "rotator"); if(!rRt2.ok && rRt2.why === "нет пути" && b.post && b.post.tag === "rotator") intentReleaseTask(b); }
        }
      }
    }
    else if(role === "roamer" && K.ct.stack){
      // раздел 12: стак — роумер не бродит, а третьим встаёт на "горячий" сайт
      var sk = K.ct.stack, apS = anchorPosOf(sk);
      groupPost([b], siteDefCenter(sk), GEO[sk].tEntry, "stack"+sk, {team: "CT", rMin:60, rMax:260, minGap:60, see:[GEO[sk].tEntry], hideFrom:[GEO[sk].tStage],
        cross: apS ? {from:apS, pt:GEO[sk].tEntry} : null});
    }
    else if(role === "roamer" && (K.ct.setup ? K.ct.setup.rot === "212" : BAL.ctSetup === "2-1-2")){
      // 2-1-2 = двое на A, один мид, двое на B: ротатор — вторым на "горячий"
      // сайт, роумер — вторым на другой (раньше роумер бродил своим маршрутом
      // и часто уходил на тот же A, а на B оставался один опорник)
      var hot = siteHeat.A >= siteHeat.B ? "A" : "B", ko2 = hot === "A" ? "B" : "A", apR = anchorPosOf(ko2), dcR = siteDefCenter(ko2);
      if(!(proRolePost(b, "roam", PRO_ROLE.roam212, dcR, GEO[ko2].tEntry, "anchor2"+ko2)))
      groupPost([b], dcR, GEO[ko2].tEntry, "anchor2"+ko2, {team: "CT", rMin:70, rMax:230, minGap:60, see:[GEO[ko2].tEntry], hideFrom:[GEO[ko2].tStage],
        cross: apR ? {from:apR, pt:GEO[ko2].tEntry} : null});
    }
    else if(role === "roamer" && K.ct.defState === "prep_support" && K.ct.prepSite && !b._sawEnemy && !K.cts.some(function(o){ return ctRoleRead(o) === "rotator"; })){
      var psRoam = K.ct.prepSite, rpnRm = (MAP.tactics.plays.rotatorHot || {})[psRoam];
      var rmEnts = [GEO[psRoam].tEntry].concat(entryPts(psRoam)).concat([SITES[psRoam]]);
      var rmPt = (namedSpot(rpnRm, SITES[psRoam], {team: "CT", see:rmEnts, key:"rot"+psRoam})) || GEO.rotator;
      var rmLk = lookFrom(rmPt, rmEnts, SITES[psRoam], b);
      var rRmP = intentProposeTask(b, rmPt, rmLk, true, "rotator");
      if(!rRmP.ok && rRmP.why === "нет пути" && b.post && b.post.tag === "rotator") intentReleaseTask(b);
    }
    // роумер — свой маршрут (пост роли). (v136) Раньше снимал ЛЮБОЙ пост каждый тик — временные затеи чередовались с ним.
    // (v378) снимает только то, что ниже его роли или кончилось — арбитр места
    else if(!b.post || !taskAlive(b) || b._task.lv <= 1) intentReleaseTask(b);
  });
}
function ctBrainPlayersRoundReset(b){ b._reangleNext = 0; }

