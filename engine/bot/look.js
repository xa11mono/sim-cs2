// [хозяева: lookCands, lookPlan, lookWarmSlot, lookSetLkC, lookSetLkPt, lookSetLkTop, lookSetLkZ, smoothLookFilter] (18.11, «чинить механику целиком») направление «по ходу» для взгляда — одно место: отходит от известных врагов (знание команды ≤ BACK_KNOW с,
// ближе BACK_R, ход от них дальше 115°) — пятится лицом к ним: «по ходу» / «за спиной» — от направления на врагов, иначе — по ходу движения
function lookHeading(b){
  var h = b.heading; if(h === undefined) return h;
  var BLk = kvLast(b.team), ekx = 0, eky = 0;
  for(var ek in BLk){ var lk = BLk[ek]; if(!lk || tick - lk.tick > BACK_KNOW*TICK_HZ) continue; var eo = teamBot(ek); if(!eo || !eo.alive || eo.team === b.team) continue;
    if(DM.hypot(lk.x-b.x, lk.y-b.y) > BACK_R) continue; var ea = DM.atan2(lk.y-b.y, lk.x-b.x); ekx += DM.cos(ea); eky += DM.sin(ea); }
  if(!ekx && !eky && b._contact && tick < b._contact.until && DM.hypot(b._contact.x-b.x, b._contact.y-b.y) <= BACK_R){
    var eaC = DM.atan2(b._contact.y-b.y, b._contact.x-b.x); ekx += DM.cos(eaC); eky += DM.sin(eaC);
  }
  return (ekx || eky) && _angOff(DM.atan2(eky, ekx), h) > 2.0 ? DM.atan2(eky, ekx) : h;
}
var BACK_KNOW = 15, BACK_R = 900;   // проектные числа: с — враг, которого знает команда, ещё «тот, от кого отхожу»; ед. карты — и он рядом
function lookMoving(b){
  // Подшаг на посту сохраняет область контроля. Маршрут и скорость
  // нужны вместе, чтобы применять правила осмотра на ходу.
  return b.curSpeed>60*SPD_K && b.heading!==undefined && !(b.atPost && b.post?.hold && b.pathIdx>=b.path.length);
}
function lookCands(b, W){
  return beliefAsBot(b, function(){ return lookCands0(b, W); });
}
function lookCands0(b, W){
  var zb = (b.atPost && b.post) ? bzOf(b.post.x, b.post.y) : bzOf(b.x, b.y);
  if(zb < 0) zb = bzOf(b.x, b.y); if(zb < 0) return [];
  var team = b.team, out = [], moving = lookMoving(b);
  var atHold = !moving && b.post && b.post.look && DM.hypot(b.post.x-b.x, b.post.y-b.y) < 160;
  var postA = (b.post && b.post.look && !(taskProp(b.post.tag, "saveTask"))) ? DM.atan2(b.post.look.y-(b.post.y||b.y), b.post.look.x-(b.post.x||b.x)) : null;
  var isPairPost = !!(b.post && /^(probePair|tradeR)/.test(String(b.post.tag)) && postA !== null);
  var mates = []; for(var mi0 = 0; mi0 < bots.length; mi0++){ var mo0 = bots[mi0]; if(mo0 !== b && mo0.alive && mo0.team === team) mates.push(mo0); }
  // (отметка владельца 18.11, м5 р2 т8883, CT3: «зачем стал отворачиваться от врагов» — отходил от известных врагов за укрытие, и «по ходу» /
  // «близко» дали первое место выходу у себя за спиной) отходит от известных врагов (знание команды ≤ BACK_KNOW с, ход от них дальше 115°) —
  // пятится лицом к ним, как живой игрок: «по ходу» и «за спиной» считаются от направления на врагов, а не от хода
  var hdA = moving ? lookHeading(b) : 0;
  // (v583a, Д1, владелец 17.11: «пока бежит, враг всё время смотрел на него справа — не повернулся»; м302 р2, CT2: Tetris за спиной ×0,15
  // «прикрыт», а свой рядом смотрел в другую сторону) спину прикрывает свой рядом (500 px), только если он смотрит туда (mateWatches, look-threat)
  var rearCov = function(pt){ return moving && mates.some(function(o){ return DM.hypot(o.x-b.x, o.y-b.y) < 500 && mateWatches(o, pt); }); };
  var habZ = {};
  bots.forEach(function(o){ if(!o.alive || o.team === team) return; var h = habitTop(o.id, 2, team); if(h){ var zh = bzOf(h.x, h.y); if(zh >= 0) habZ[zh] = 1; } });
  var Wd = ZONE_DANGER_W[BZ.ids[zb]] || {}, PW = PORTAL_W[team] || {};
  // (отметка владельца 18.11, м33 р1 т4055, magixx: «смотрел на Doors, потом отвернулся на вход из B Window») угроза из Kitchen шла к входу
  // в мою зону через Doors и Empty — обе я вижу: враг сначала покажется там. Угроза, которая течёт через видимую мне зону, считается у самой
  // этой зоны (её кандидат), а не у точки дальше по его пути (раньше вход в 87 ед. брал «близко ×2» и перевешивал Doors)
  var explain=LOOKDBG.on || DLOG && DLOG.on;
  var D = LOOKDBG.on ? (b._ldZones = {}) : null, mateZ = {};   // mateZ — зоны, где стоит свой (v583a, Д5): туда не смотрим ни на зону, ни на вход из неё   // (v273) разбор взгляда: только запись для выбранного бота
  var calcZoneTh = function(j, skipVis, recDz){
    var zid = BZ.ids[j], bel0 = beliefZoneKnown(team, j);
    var reachNow = reachPossible(team, j);
    if(!reachNow && !(bel0 >= 0.05 && freshThreatNear(team, BZ.cent[j], j))) bel0 = 0;
    var ni = nbrThreatInfo(team, j, zb, skipVis);
    var nbr = ni.total, directNbr = ni.direct, farNbr = ni.far, nBest = ni.nBest, nVal = ni.nVal, etaSec = ni.etaSec;
    var hab = 0;
    if(habZ[j] && reachNow){
      var czHab = typeof CLEARZ !== "undefined" && CLEARZ[team] && CLEARZ[team][zid];
      var clrAge = czHab && czHab.round === roundNum ? (tick - czHab.tick) : Infinity;
      var habScale = (clrAge < 8 * TICK_HZ ? 0.15 : 1) * 0.75;
      hab = LOOK.habitW * habScale;
    }
    var unc = moving ? LOOK.uncheckW * uncheckedW(team, j) : 0;
    var tim = 0, R = REACH[team];
    if(R && LOOK.timingW > 0){
      var rmin = R[j]; BZ.nbr[j].forEach(function(nn){ if(nn !== zb && R[nn] < rmin) rmin = R[nn]; });
      if(isFinite(rmin)) tim = LOOK.timingW * DM.exp(-Math.max(0, rmin - tick)/(LOOK.timingSec*TICK_HZ));
    }
    var pro = hab + unc + tim, th = bel0 + nbr + pro;
    var dz = recDz && D ? (D[j] = {reach: reachNow, eta: isFinite(etaSec) ? +etaSec.toFixed(2) : null, bel: bel0, nbr: nbr, directNbr: directNbr, farNbr: farNbr, hab: hab, unc: unc, tim: tim, pro: pro, th: th, wd: Wd[zid]||0}) : null;
    return {th: th, bel: bel0, nbr: nbr, directNbr: directNbr, farNbr: farNbr, pro: pro, reachNow: reachNow, etaSec: etaSec, nBest: nBest, nVal: nVal, dz: dz};
  };
  var vgZ = typeof VIS_GEN === "number" ? VIS_GEN : 0;
  var zvcK = (MAP && MAP.name ? MAP.name : "")+"|"+Math.round(b.x/16)+","+Math.round(b.y/16)+","+Math.round((b.z||0)/16)+"|"+(b.crouching?1:0)+"|"+vgZ;
  var zvRoot = _POSL.__zvis || (_POSL.__zvis = {});
  var zvc = zvRoot[b.id];
  if(!zvc || zvc.k !== zvcK || zvc.n > 64) zvc = zvRoot[b.id] = {k: zvcK, n: 0, m: {}};
  var pickZonePt = function(j, zid, cz, nBest, nVal, dz){
    var ref = (nBest >= 0 && nVal > beliefZoneKnown(team, j)) ? (BZ.portal && BZ.portal[j][nBest]) || BZ.cent[nBest] : null;
    var BLr = kvLast(team), lkBest = null, lkAge = 1e9;
    for(var eidr in BLr){ var lr = BLr[eidr]; if(!lr || tick - lr.tick > 8*TICK_HZ || tick - lr.tick >= lkAge) continue;
      if(bzOf(lr.x, lr.y) !== j) continue;
      var er = null; for(var eri = 0; eri < bots.length; eri++){ if(bots[eri].id === eidr){ er = bots[eri]; break; } } if(!er || !er.alive) continue;
      lkBest = lr; lkAge = tick - lr.tick; }
    // Если враг обнаружен не в самой зоне j, а в соседней к ней зоне nn (напр., Underpath → B Short), привязываем фокус к порталу входа
    if(!lkBest && BZ.nbr[j] && BZ.nbr[j].length){
      var adjAge = 5*TICK_HZ + 1;
      for(var eidn in BLr){ var lrn = BLr[eidn]; if(!lrn || tick - lrn.tick > 5*TICK_HZ || tick - lrn.tick >= adjAge) continue;
        var jn = bzOf(lrn.x, lrn.y);
        if(jn >= 0 && jn !== j && BZ.nbr[j].indexOf(jn) >= 0){
          var ern = null; for(var eni = 0; eni < bots.length; eni++){ if(bots[eni].id === eidn){ ern = bots[eni]; break; } } if(!ern || !ern.alive) continue;
          ref = (BZ.portal && BZ.portal[j] && BZ.portal[j][jn]) || {x:lrn.x, y:lrn.y, z:lrn.z};
          adjAge = tick - lrn.tick;
        }
      }
    }
    if(lkBest && LOOK.lkRef !== false) ref = lkBest;
    var apZ = !lkBest ? appearPoint(b, (nBest >= 0 && nVal > beliefZoneKnown(team, j)) ? nBest : j) : null;
    var c = null, cd = Infinity;
    var checkExt = function(pt){
      var d0 = DM.hypot(pt.x-b.x, pt.y-b.y);
      if(d0 >= 200) return pt;
      var ext = {x:b.x+(pt.x-b.x)/d0*200, y:b.y+(pt.y-b.y)/d0*200, z:pt.z};
      // Точка pt уже проверена на hasLOS и lookControlPoint; если продление на 200 px упирается в дальнюю стену коридора — не выкидываем реальный проход!
      return (hasLOS(b.x, b.y, ext.x, ext.y, b.z, ext.z) && lookControlPoint(b, ext)) ? ext : pt;
    };
    var visPts = zvc.m[zid];
    if(!visPts){
      visPts = [];
      (ZONE_SAMPLES[zid] || [cz]).forEach(function(q){
        var dq = DM.hypot(q.x-b.x, q.y-b.y); if(dq < 50) return;
        if(!hasLOS(b.x, b.y, q.x, q.y, b.z, q.z) || !lookControlPoint(b, q)) return;
        var qx = checkExt(q); if(!qx) return;
        visPts.push({q: q, ext: qx});
      });
      zvc.m[zid] = visPts; zvc.n++;
    }
    for(var vi = 0; vi < visPts.length; vi++){
      var vp = visPts[vi], q = vp.q, dq = DM.hypot(q.x-b.x, q.y-b.y); if(dq < 50) continue;
      var key = ref ? DM.hypot(q.x-ref.x, q.y-ref.y) : (dq < 140 ? DM.hypot(q.x-cz.x, q.y-cz.y) + 40 : dq);
      if(key >= cd) continue;
      cd = key; c = vp.ext;
    }
    if(apZ && (bzOf(apZ.x, apZ.y) === j || (nBest >= 0 && bzOf(apZ.x, apZ.y) === nBest))){
      var apx = lookControlPoint(b, apZ) ? checkExt(apZ) : null;
      if(apx && (!c || DM.hypot(apZ.x-b.x, apZ.y-b.y) >= 60)) c = apx;
    }
    if(!c){ if(dz) dz.skip = "не видно"; return null; }
    return c;
  };
  // Шаг 1: определяем, какие опасные зоны реально видны с текущей позиции (x, y, z) бота, а не вообще из всей зоны zb.
  // Иначе невидимый сосед (напр. Short из Arches) удалял поток угрозы из B Short и сам отсеивался как «не видно».
  var visZ = {}, prelim = [];
  (ZONE_DANGER[BZ.ids[zb]]||[]).forEach(function(zid){
    var j = BZ.idx[zid]; if(j === undefined || j === zb) return;
    var cz = BZ.cent[j]; if(!cz || DM.hypot(cz.x-b.x, cz.y-b.y) > LOOK.maxDist){ if(D && cz) D[j] = {skip: "далеко"}; return; }
    if(isRearZone(team, zb, j, b)){ if(D) D[j] = {skip: REAR_WHY}; return; }   // (v148) свой тыл — не угроза
    var r0 = calcZoneTh(j, null, true);
    if(r0.th <= 0){ if(r0.dz) r0.dz.skip = "угрозы нет"; return; }
    var c = pickZonePt(j, zid, cz, r0.nBest, r0.nVal, r0.dz);
    if(!c) return;
    visZ[j] = 1;
    prelim.push({j: j, zid: zid, cz: cz, c: c, nBest0: r0.nBest});
  });
  // Шаг 2: пересчитываем угрозу с учётом реально видимых зон visZ и оцениваем кандидатов
  prelim.forEach(function(p0){
    var j = p0.j, zid = p0.zid, r1 = calcZoneTh(j, visZ, true);
    if(r1.th <= 0){ if(r1.dz) r1.dz.skip = "угрозы нет"; return; }
    var c = (r1.nBest !== p0.nBest0) ? (pickZonePt(j, zid, p0.cz, r1.nBest, r1.nVal, r1.dz) || p0.c) : p0.c;
    var d = DM.hypot(c.x-b.x, c.y-b.y);
    var za = DM.atan2(c.y-b.y, c.x-b.x);
    var fresh = freshThreatNear(team, c, j);
    // 3) оценка
    var sc = r1.th * (0.4 + (Wd[zid]||0)) / (1 + d/(moving ? LOOK.distMove : LOOK.distHold));
    var F = explain ? [["угроза зоны", r1.th], ["простреливает меня", 0.4 + (Wd[zid]||0)], ["дистанция " + Math.round(d), 1/(1 + d/(moving ? LOOK.distMove : LOOK.distHold))]] : null;
    var behind = moving ? _angOff(za, hdA) > 1.9 : (atHold && postA !== null && _angOff(za, postA) > 2.2);
    if(d < LOOK.closeR && !behind){
      if(r1.bel >= 0.05 || (fresh && (r1.reachNow || r1.directNbr >= 0.05))){ sc *= LOOK.closeK; if(F) F.push(["близко", LOOK.closeK]); }
      else if(r1.directNbr >= 0.15 && r1.reachNow){ sc *= LOOK.closeDirectK; if(F) F.push(["близкий выход", LOOK.closeDirectK]); }
    }
    if(fresh){ sc *= LOOK.freshK; if(F) F.push(["свежая угроза", LOOK.freshK]); }
    else if(typeof recentThreatNear === "function"){ var recK = recentThreatNear(team, c, j); if(recK > 1){ sc *= recK; if(F) F.push(["недавний контакт", recK]); } }
    if(postA !== null && _angOff(za, postA) < 0.9){ sc *= LOOK.postK; if(F) F.push(["угол поста", LOOK.postK]); }
    if(moving){ var hd = _angOff(za, hdA); if(hd < 0.9){ sc *= LOOK.headK; if(F) F.push(["по ходу", LOOK.headK]); } else if(hd > 1.9 && !(fresh && d <= 250)){ sc *= rearCov(c) ? LOOK.behindMoveCov : LOOK.behindMove; if(F) F.push([rearCov(c) ? "за спиной (прикрыт)" : "за спиной", rearCov(c) ? LOOK.behindMoveCov : LOOK.behindMove]); } }
    else if(behind && !fresh){ sc *= LOOK.behindHold; if(F) F.push(["за спиной поста", LOOK.behindHold]); }
    if(!fresh){ var mk = lookMateAhead(b, mates, j, c, d, za, F); if(!mk){ if(isPairPost && _angOff(za, postA) < 0.9){ mk = LOOK.mateInLine; } else { mateZ[j] = 1; if(r1.dz) r1.dz.skip = "там стоит свой"; return; } } sc *= mk; }
    out.push({j:j, pt:c, sc:sc, fresh:fresh, a:za, f:F});
  });
  // входы в СВОЮ зону: враг из соседней зоны сначала войдёт туда, где стоит бот
  // (раньше такие входы не считались вообще — бот на CT-спавне не смотрел на
  // выходы из Alley/Temple, хотя там был враг). Смотрим на сам проход.
  if(BZ.portal) BZ.nbr[zb].forEach(function(nn){
    var p = BZ.portal[zb][nn]; if(!p) return;
    if(isRearZone(team, zb, nn, b)) return;   // (v148) проход в свой тыл — не угроза
    // (владелец 18.11: «выход из зоны B Window — просто открытое место, зоны — только чтобы обозначить, где враг») зону nn я вижу — врага увижу
    // в ней самой (её кандидат: точка, где он из неё появится), граница зон посреди пола — не выход; вход в мою зону — только из невидимой зоны
    if(visZ[nn]) return;
    var d = DM.hypot(p.x-b.x, p.y-b.y); if(d < 40 || d > LOOK.maxDist || !hasLOS(b.x, b.y, p.x, p.y, b.z)) return;
    var nnReach = reachPossible(team, nn), nnBel = beliefZoneKnown(team, nn);
    if(!nnReach && !(nnBel >= 0.05 && freshThreatNear(team, BZ.cent[nn], nn))) nnBel = 0;
    var nnInfo = nbrThreatInfo(team, nn, zb, visZ);
    var nnHab = 0;
    if(habZ[nn] && nnReach){
      var czEn = typeof CLEARZ !== "undefined" && CLEARZ[team] && CLEARZ[team][BZ.ids[nn]];
      var clrAgeEn = czEn && czEn.round === roundNum ? (tick - czEn.tick) : Infinity;
      nnHab = LOOK.habitW * (clrAgeEn < 8 * TICK_HZ ? 0.15 : 1) * 0.75;
    }
    var nnUnc = moving ? LOOK.uncheckW * uncheckedW(team, nn) : 0;
    var th = nnBel + nnInfo.total + nnHab + nnUnc;
    if(th <= 0) return;
    var c = p;
    // (v151) не середина прохода, а место, где враг из этой зоны реально появится
    var ap = appearPoint(b, nn); if(ap){ c = ap; d = DM.hypot(ap.x-b.x, ap.y-b.y); }
    if(d < 200){ var ext = {x:b.x+(c.x-b.x)/d*200, y:b.y+(c.y-b.y)/d*200}; if(hasLOS(b.x, b.y, ext.x, ext.y, b.z)) c = ext; }
    var za = DM.atan2(c.y-b.y, c.x-b.x), fresh = freshThreatNear(team, p, nn);
    var sc = th * LOOK.entryExp / (1 + Math.max(d,200)/(moving ? LOOK.distMove : LOOK.distHold));
    var F = explain ? [["угроза за входом", th], ["вход в мою зону", LOOK.entryExp], ["дистанция " + Math.round(d), 1/(1 + Math.max(d,200)/(moving ? LOOK.distMove : LOOK.distHold))]] : null;
    if(D && !D[nn]) D[nn] = {reach: nnReach, eta: isFinite(nnInfo.etaSec) ? +nnInfo.etaSec.toFixed(2) : null, th: th, bel: nnBel, nbr: nnInfo.total, directNbr: nnInfo.direct, farNbr: nnInfo.far, hab: nnHab, unc: nnUnc, tim: 0, pro: nnHab + nnUnc, entry: true};
    var behind = moving ? _angOff(za, hdA) > 1.9 : (atHold && postA !== null && _angOff(za, postA) > 2.2);
    if(d < LOOK.closeR && !behind){
      if(nnBel >= 0.05 || (fresh && (nnReach || nnInfo.direct >= 0.05))){ sc *= LOOK.closeK; if(F) F.push(["близко", LOOK.closeK]); }
      else if(nnInfo.direct >= 0.15 && nnReach){ sc *= LOOK.closeDirectK; if(F) F.push(["близкий выход", LOOK.closeDirectK]); }
    }
    if(fresh){ sc *= LOOK.freshK; if(F) F.push(["свежая угроза", LOOK.freshK]); }
    else if(typeof recentThreatNear === "function"){ var recK = recentThreatNear(team, c, nn); if(recK > 1){ sc *= recK; if(F) F.push(["недавний контакт", recK]); } }
    if(postA !== null && _angOff(za, postA) < 0.9){ sc *= LOOK.postK; if(F) F.push(["угол поста", LOOK.postK]); }
    if(moving){ var hd = _angOff(za, hdA); if(hd < 0.9){ sc *= LOOK.headK; if(F) F.push(["по ходу", LOOK.headK]); } else if(hd > 1.9 && !(fresh && d <= 250)){ sc *= rearCov(c) ? LOOK.behindMoveCov : LOOK.behindMove; if(F) F.push([rearCov(c) ? "за спиной (прикрыт)" : "за спиной", rearCov(c) ? LOOK.behindMoveCov : LOOK.behindMove]); } }
    else if(behind && !fresh){ sc *= LOOK.behindHold; if(F) F.push(["за спиной поста", LOOK.behindHold]); }
    if(!fresh){ var mk = mateZ[nn] ? 0 : lookMateAhead(b, mates, nn, c, d, za, F, p); if(!mk){ if(isPairPost && _angOff(za, postA) < 0.9) mk = LOOK.mateInLine; else return; } sc *= mk; }   // зона за входом выкинута из-за своего — и вход   // (v583a, Д5) вход — то же правило, что зона за ним
    out.push({j:1000+nn, pt:c, sc:sc, fresh:fresh, a:za, f:F});
  });
  // (v281) известные позиции врага (из демок), которые отсюда видно и которые команда ещё не видела пустыми — в т. ч. в своей
  // зоне (раньше своя зона в варианты не входила, и угол внутри большой зоны никто не чекал). Вес — доля опасности зоны
  // по частоте позиции у про (сумма по позициям зоны = опасность зоны, не прибавка), дальше — те же множители, что у зон
  enemyPositions(team).forEach(function(q){
    var d = DM.hypot(q.x-b.x, q.y-b.y); if(d < 60 || d > LOOK.maxDist) return;
    if(zb >= 0 && q.z !== zb && isRearZone(team, zb, q.z, b)) return;
    if(posClearValid(team, q.id) || (!reachPossible(team, q.z))) return;
    var th = beliefZoneKnown(team, q.z) + nbrThreatInfo(team, q.z, zb, null).total;
    if(th <= 0) return;
    var za = DM.atan2(q.y-b.y, q.x-b.x), fresh = freshThreatNear(team, q, q.z);
    if(!moving){
      var refA = postA !== null ? postA : b.facing;
      if(!fresh && refA != null && _angOff(za, refA) > 2.2){
        if(th * q.frac < 0.08 && beliefZoneKnown(team, q.z) < 0.12) return;
      }
    }
    if(!hasLOS(b.x, b.y, q.x, q.y, b.z, visFloorAt(q.x, q.y, b.z))) return;
    var sc = th * q.frac / (1 + d/(moving ? LOOK.distMove : LOOK.distHold));
    var F = explain ? [["опасность зоны " + (zoneUserName(BZ.ids[q.z]) || BZ.ids[q.z]), th], ["доля позиции у про", q.frac], ["дистанция " + Math.round(d), 1/(1 + d/(moving ? LOOK.distMove : LOOK.distHold))]] : null;
    if(fresh){ sc *= LOOK.freshK; if(F) F.push(["свежая угроза", LOOK.freshK]); }
    if(moving){ var hd = _angOff(za, hdA); if(hd < 0.9){ sc *= LOOK.headK; if(F) F.push(["по ходу", LOOK.headK]); } else if(hd > 1.9 && !(fresh && d <= 250)){ sc *= rearCov(q) ? LOOK.behindMoveCov : LOOK.behindMove; if(F) F.push(["за спиной", rearCov(q) ? LOOK.behindMoveCov : LOOK.behindMove]); } }
    else if(!fresh && (postA !== null ? postA : b.facing) != null && _angOff(za, postA !== null ? postA : b.facing) > 2.2){
      sc *= LOOK.behindHold; if(F) F.push([atHold ? "за спиной поста" : "за спиной (история)", LOOK.behindHold]);
    }
    if(!fresh){ var mk = lookMateAhead(b, mates, q.z, q, d, za, F); if(!mk) return; sc *= mk; }   // (v583a, Д5) то же правило «свой впереди»
    out.push({j: "pos:" + q.id, pt: {x: q.x, y: q.y}, sc: sc, fresh: fresh, a: za, pos: q.id, f: F});
  });
  // (v381, арбитр взгляда) свежее ≤ 1 с (свои уши, команда, закреплённый контакт) — отдельные уровни арбитра (lookKnowCands), здесь
  // не дублируется. Здесь — то, что знали 1–1,5 с назад, и контакт старше 1 с: обычные кандидаты дележа, чтобы взгляд чередовал
  // их с открытыми углами (v375, отметка владельца: T0 смотрел только в смок и открыл спину Jungle и Connector)
  var cts = [];
  var BLc = kvLast(team);
  var seenNear = function(px, py, srcId){
    if((b._visible || []).some(function(e){ return e.alive && ((!srcId || e.id === srcId) && DM.hypot(e.x - px, e.y - py) < 220); })) return true;
    for(var eid0 in BLc){
      var lo0 = BLc[eid0];
      if(!lo0 || lo0.src !== "spotted" || tick - lo0.tick > 96) continue;
      if((srcId && eid0 === srcId) || DM.hypot(lo0.x - px, lo0.y - py) < 160) return true;
    }
    return false;
  };
  var hs = b.heardSound, hsAliveL = !hs || !hs.src || hs.src === "?" || !teamBot(hs.src) || teamBot(hs.src).alive;
  if(hs && hsAliveL && !hearIsNadeObj(hs) && tick - hs.tick > LOOK_FRESH && tick - hs.tick <= 96 && !seenNear(hs.x, hs.y, hs.src)) cts.push({x:hs.x, y:hs.y, age:tick-hs.tick, kind:hs.kind});
  if(b._contact && tick < b._contact.until && !lookContactFresh(b) && (!b._contact.id || !teamBot(b._contact.id) || teamBot(b._contact.id).alive)) cts.push({x:b._contact.x, y:b._contact.y, age:32});
  for(var eid in BLc){ var lo = BLc[eid]; if(tick - lo.tick > 96 || tick - lo.tick <= LOOK_FRESH) continue;
    var eb = bots.filter(function(o){ return o.id === eid; })[0]; if(!eb || !eb.alive || ignoredShooter(b, eid)) continue;
    if(lo.src !== "spotted" && cts.some(function(c0){ return DM.hypot(c0.x - lo.x, c0.y - lo.y) < 140; })) continue;
    cts.push({x:lo.x, y:lo.y, age:tick-lo.tick, seen: lo.src === "spotted"}); }
  cts.forEach(function(q){
    var c = lookKnowPt(b, q, zb, mates, moving); if(!c) return;
    var pt = c.pt, d = c.d, za = c.a, cov = c.cov;
    var scS = LOOK.contactW * (d < 300 ? 2 : 1) / (1 + d/700) * (1 - q.age/192) * (cov ? LOOK.mateThere : 1);
    // (v296, И37) только что видел врага в упор (≤ 250 px) — это самая свежая угроза: тот же множитель, что у «свежей угрозы» зоны
    // (v359, отметка владельца: m0NESY не посмотрел на Connector, откуда в паре метров кинули флешку) бросок гранаты рядом (≤ 300 px) —
    // враг точно там, где кидал: та же «свежая угроза», что увиденный в упор
    var seenClose = (q.seen && d <= 250 || q.kind === "nade" && d < 300) && !cov; if(seenClose) scS *= LOOK.freshK;
    // (v278) путь закрывает свой — не «свежая» угроза для меня: не перебивает точку про и угол поста (игрок 9 дёргался на Cave)
    out.push({j:"snd"+Math.round(q.x/80)+","+Math.round(q.y/80), pt:pt, src:{x:q.x, y:q.y}, sc:scS, fresh:!cov, a:za, snd:true,
      f: explain ? [["контакт/звук", LOOK.contactW], [d < 300 ? "ближе 300" : "дальше 300", d < 300 ? 2 : 1], ["дистанция " + Math.round(d), 1/(1 + d/700)], ["свежесть " + (q.age/TICK_HZ).toFixed(1) + " с", 1 - q.age/192]].concat(cov ? [["путь закрывает " + cov.id, LOOK.mateThere]] : []).concat(seenClose ? [["видел в упор", LOOK.freshK]] : []) : null});
  });
  if(atHold){ var pl = cornerLook(b, b.post.look) || b.post.look;
    // (v281 → v287) угол «по пути», ушедший от цели > 1,3 рад, правит сам cornerLook
    // (v149) точку взгляда поста отсюда не видно (стоит на краю поста, за углом) —
    // cornerLook вёл "по пути к ней", часто назад; берём видимый проход к врагу
    // (v296, И38, владелец 14.10: T4 шёл в Dark спиной — проход «к врагу» из Lamp Room оказался сзади, в сторону мида) замена не
    // уводит дальше 1,3 рад (75°) от самого угла поста — то же правило, что у «угла по пути» (cornerLook, v287)
    if(!hasLOS(b.x, b.y, b.post.look.x, b.post.look.y, b.z)){ var ew0 = enemywardLook(team, b);
      if(ew0 && _angOff(DM.atan2(ew0.y-b.y, ew0.x-b.x), DM.atan2(b.post.look.y-b.y, b.post.look.x-b.x)) <= 1.3) pl = ew0; }
    // (v149) угол поста смотрит в тыл (заданная точка оказалась в своём коридоре) —
    // берём видимый проход, откуда враг придёт раньше всего
    var zpl = bzOf(pl.x, pl.y), zbb = bzOf(b.x, b.y);
      if(zpl >= 0 && zbb >= 0 && zpl !== zbb && isRearZone(team, zbb, zpl, b) || DM.hypot(pl.x-b.x, pl.y-b.y) < 60){ var ew = enemywardLook(team, b); if(ew) pl = cornerLook(b, ew) || ew; } 
    out.push({j:"post"+b.id, pt:pl, sc:LOOK.postBase, fresh:false, a:DM.atan2(pl.y-b.y, pl.x-b.x), f: explain ? [["угол поста по сетапу", LOOK.postBase]] : null}); }
  // (v328, М45, отметка владельца: zont1x в коридоре у Short смотрел в стену «как у про», хотя команда 3 с назад видела
  // последнего CT на A) команда знает, где враг (видели / слышали ≤ KNOWN_SEC), — смотреть туда, откуда он придёт: вдоль
  // своего пути к нему, на дальнюю видимую точку этого пути (до 400 ед.). Вес KNOWN_W — проектное число
  var kw = knownWayLook(b);
  // (v441, док владельца 27.10, р1: m0NESY и karrigan шли к Van и смотрели назад на Kitchen — «путь» к sh1ro на T Spawn; замер: 36 % этого
  // взгляда на ходу — за спиной) на ходу — те же множители, что у остальных вариантов («по ходу» / «за спиной»); раньше их не было
  if(kw){ var kwa = DM.atan2(kw.pt.y-b.y, kw.pt.x-b.x), kws = kw.sc, kwF = explain ? [["путь к известному врагу ("+kw.id+", "+kw.age.toFixed(1)+" с)", kw.cov ? kw.sc/LOOK.mateThere : kw.sc]].concat(kw.cov ? [["путь закрывает свой", LOOK.mateThere]] : []) : null;
    var kwRefA = moving ? hdA : postA;
    if(!(kw.cov && kwRefA !== null && _angOff(kwa, kwRefA) > 1.8)){
      if(moving){ var kwh = _angOff(kwa, hdA); if(kwh < 0.9){ kws *= LOOK.headK; if(kwF) kwF.push(["по ходу", LOOK.headK]); }
        else if(kwh > 1.9){ kws *= rearCov(kw.pt) ? LOOK.behindMoveCov : LOOK.behindMove; if(kwF) kwF.push([rearCov(kw.pt) ? "за спиной (прикрыт)" : "за спиной", rearCov(kw.pt) ? LOOK.behindMoveCov : LOOK.behindMove]); } }
      else if(atHold && postA !== null && _angOff(kwa, postA) > 2.2){ kws *= LOOK.behindHold; if(kwF) kwF.push(["за спиной поста", LOOK.behindHold]); }
      out.push({j:"known", pt:kw.pt, sc:kws, fresh:false, a:kwa, f:kwF});
    } }
  return out;
}
var KNOWN_SEC = 10, KNOWN_W = 0.28;
var KWL_CELL = 24, KWL_TTL = 32;   // проектные числа
// (v583a, Д5, владелец 17.11: «туда, где стоит свой, смотреть не нужно — враг встретит его первым; один вход с разных сторон — нужно»)
// свой впереди на угрозу — одно правило для зоны и для входа в неё (раньше у входа — только «свой в 140 px от прохода»: T3 у B Window
// смотрел на выход из Kitchen, где стоял T4): свой у точки появления (140 px) или в самой зоне угрозы рядом с ней (260 px) — 0 (не смотреть);
// свой на моей линии к ней — «свой на линии». Множитель веса; F — разбор
// пол в точке c, который видно с глаз бота (из всех полов этой точки по 3D-геометрии; не видно ни один — null)
function lookPtFloorAim(b, c){
  var M = typeof m3 === "function" ? m3() : null; if(!M || b.z == null) return null;
  var ez = b.z + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var vg = typeof VIS_GEN === "number" ? VIS_GEN : 0;
  var lp = b._lpfa;
  if(!lp || lp.vg !== vg || tick - lp.t >= 4 || lp.t > tick || lp.n > 128 || Math.abs(lp.bx - b.x) >= 6 || Math.abs(lp.by - b.y) >= 6 || Math.abs(lp.ez - ez) >= 6){
    lp = b._lpfa = {t: tick, vg: vg, bx: b.x, by: b.y, ez: ez, n: 0, m: {}};
  }
  var ck = Math.round(c.x/2) + "," + Math.round(c.y/2) + "," + (c.z != null ? Math.round(c.z/8) : "n");
  if(ck in lp.m) return lp.m[ck];
  var hint = c.z ?? b.z, res = null;
  var F = m3Floors(M, c.x, c.y).slice().sort(function(p,q){ return Math.abs(p-hint)-Math.abs(q-hint); });
  for(var i = 0; i < F.length; i++){
    if(c.z != null && Math.abs(F[i]-hint)>NAV_FLOOR_TOL) break;
    if(visMarch(b.x,b.y,ez,c.x,c.y,F[i]+VIS_EYE.stand)){ res = {z: F[i], aimHeight: VIS_EYE.stand - 2}; break; }
    if(visMarch(b.x,b.y,ez,c.x,c.y,F[i]+VIS_BODY.stand[0])){ res = {z: F[i], aimHeight: VIS_BODY.stand[0]}; break; }
  }
  lp.n++;
  return (lp.m[ck] = res);
}
function lookPtFloor(b, c){ var r = lookPtFloorAim(b, c); return r ? r.z : null; }
function lookResolvePt(b, pt){
  if(!pt) return null;
  return lookControlPoint(b, pt) ||
    (typeof appearFrom === "function" ? lookControlPoint(b, appearFrom(b, pt)) : null) ||
    (typeof cornerLook === "function" ? lookControlPoint(b, cornerLook(b, pt)) : null);
}
function lookControlPoint(b, pt){
  if(!pt) return null;
  if(!m3() || b.z==null) return lookVisible(b,pt) ? pt : null;
  var r=lookPtFloorAim(b,pt);
  return r ? {x:pt.x,y:pt.y,z:r.z,aimHeight:pt.aimHeight != null ? pt.aimHeight : r.aimHeight} : null;
}
// свой на том же уровне, что точка взгляда (этаж zf — lookPtFloor): иначе он стоит над / под ней и угол не закрывает. Одно место для «там стоит
// свой» (lookMateAhead) и «на линии свой» (здесь и lookOnMate, 250); на линии — свой на моём уровне или на уровне точки
function mateOnLevel(o, zf){ return zf == null || o.z == null || Math.abs(o.z - zf) <= 2*JUMP_UP; }
function lookMateAhead(b, mates, j, c, d, za, F, p){
  // (отметка владельца 18.11, м1 р2: «игрок 5 не учитывает Under»; «чинить механику целиком» — этаж) свой «там» — только на том этаже, где точка
  // угрозы, которую вижу я (пол в точке c, видимый с моих глаз): над Underpath стоять — не значит держать Underpath. Было: 140 ед. на плоскости
  var zf = lookPtFloor(b, c), lvl = function(o){ return mateOnLevel(o, zf); };
  if(mates.some(function(o){ return lvl(o) && (DM.hypot(o.x-c.x, o.y-c.y) < 140 || (p && DM.hypot(o.x-p.x, o.y-p.y) < 140) || (bzOf(o.x, o.y) === j && DM.hypot(o.x-c.x, o.y-c.y) < 260)); })) return 0;   // (владелец 17.11, второй раз: «зачем смотрит выход, если там стоит тиммейт») — не кандидат вовсе (было ×0,15)
  if(mates.some(function(o){ var dm = DM.hypot(o.x-b.x, o.y-b.y); return (lvl(o) || mateOnLevel(o, b.z)) && dm > 20 && dm < Math.min(d, 600) && _angOff(DM.atan2(o.y-b.y, o.x-b.x), za) < 0.22; })){ if(F) F.push(["свой на линии", LOOK.mateInLine]); return LOOK.mateInLine; }
  return 1;
}
function knownWayLook(b){
  var BL = kvLast(b.team), best = null;
  for(var id in BL){ var l = BL[id]; if(!l) continue; var age = (tick - l.tick)/TICK_HZ; if(age > KNOWN_SEC) continue;
    var e = null; for(var ei0 = 0; ei0 < bots.length; ei0++){ if(bots[ei0].id === id){ e = bots[ei0]; break; } } if(!e || !e.alive) continue;   // жив — видно по табло
    var rank = age + DM.hypot(l.x - b.x, l.y - b.y) / 900;
    if(!best || rank < best.rank) best = {id:id, x:l.x, y:l.y, z:l.z, age:age, rank:rank}; }
  if(!best || DM.hypot(best.x-b.x, best.y-b.y) < 120) return null;
  var KC = b._kwl, kk = best.id+"|"+Math.round(best.x/KWL_CELL)+","+Math.round(best.y/KWL_CELL)+"|"+Math.round(b.x/KWL_CELL)+","+Math.round(b.y/KWL_CELL);
  var P = KC && KC.k === kk && tick - KC.t <= KWL_TTL && KC.t <= tick ? KC.P : null;
  if(!P){ P = buildWaypointPath(b.x, b.y, b.z, best.x, best.y, best.z != null ? best.z : null, b.team); b._kwl = {k:kk, t:tick, P:P}; }
  if(!P || !P.length) return null;
  var px = b.x, py = b.y, pz = b.z, walked = 0, far = null;
  for(var i=0;i<P.length && walked < 400;i++){
    var qx = P[i][0], qy = P[i][1], qz = P[i][2], L = DM.hypot(qx-px, qy-py), n = Math.max(1, Math.ceil(L/20));
    for(var k=1;k<=n && walked < 400;k++){ var x = px+(qx-px)*k/n, y = py+(qy-py)*k/n, z = (pz != null && qz != null) ? pz + (qz-pz)*k/n : qz; walked += L/n;
      if(!hasLOS(b.x, b.y, x, y, b.z, z)){ i = P.length; break; } far = {x:x, y:y, z:z}; }
    px = qx; py = qy; pz = qz;
  }
  if(!far || DM.hypot(far.x-b.x, far.y-b.y) < 60) return null;
  var zbK = bzOf(b.x, b.y), zFar = bzOf(far.x, far.y);
  if(zbK >= 0 && zFar >= 0 && zFar !== zbK && isRearZone(b.team, zbK, zFar, b)) return null;
  // (Г2, 04.11, разбор отметок п.28: T1 смотрел в андер, где стоит T0) на этом пути стоит свой — враг сначала выйдет на него: путь закрыт
  // своим — то же правило, что у взгляда на звук (lookKnowPt: «путь закрывает свой» → LOOK.mateThere)
  var cov = bots.some(function(o){ return o !== b && o.alive && o.team === b.team && P.some(function(w){ return DM.hypot(w[0]-b.x, w[1]-b.y) > 60 && DM.hypot(w[0]-o.x, w[1]-o.y) <= 120; }); });
  return {pt:far, sc:KNOWN_W*DM.exp(-best.age/KNOWN_SEC)*(cov ? LOOK.mateThere : 1), id:best.id, age:best.age, cov:cov};
}
// раз в 8 тиков: кандидаты всем + делёж направлений внутри команды
var LOOK_SMOKE_K = 0.6;   // (владелец 17.11: «дым тоже надо смотреть») проектное: видимый угол той же угрозы важнее, но дым не выпадает; угол в дым закрепляется за взявшим — смотрит один
function _lpState(){
  var lpSt = _POSL.__lp || (_POSL.__lp = {t:{}, pos:{}, urg:{}, pw:{}, raw:{}, rk:""});
  if(!lpSt.pw) lpSt.pw = {};
  if(!lpSt.raw) lpSt.raw = {};
  var rk = matchNum + ":" + roundNum;
  if(lpSt.rk !== rk){ lpSt.rk = rk; lpSt.raw = {}; lpSt.pw = {}; }
  return lpSt;
}
function lookMarkUrgent(team){
  var lpSt = _lpState();
  lpSt.urg[team] = tick;
}
function lookWarmSlot(){
  var lpSt = _lpState(), rk = lpSt.rk;
  var slot = tick % LOOK.planTicks;
  for(var i = 0; i < bots.length; i++){
    if((i % LOOK.planTicks) !== slot) continue;
    var b = bots[i];
    if(!b || !b.alive || b._sawEnemy) continue;
    var tm = b.team;
    if(!PORTAL_W[tm] || tick - (lpSt.pw[tm] || -999) >= LOOK.planTicks){
      lpSt.pw[tm] = tick;
      PORTAL_W[tm] = portalWatched(tm);
    }
    lpSt.raw[b.id] = { t: tick, rk: rk, raw: lookCands(b, PORTAL_W[tm]) };
  }
}
function lookPlan(team){
  var lpSt = _lpState(), rk = lpSt.rk;
  var urgentPlan = lpSt.urg[team] === tick || lpSt.urg[team] === tick - 1;
  lpSt.t[team] = tick;
  lpSt.pw[team] = tick;
  PORTAL_W[team] = portalWatched(team);
  if(tick - (lpSt.pos[team] || -999) >= LOOK.planTicks){
    lpSt.pos[team] = tick;
    posClearTick(team);
  }
  var W = PORTAL_W[team];
  var maxAge = urgentPlan ? 2 : LOOK.planTicks;
  var list = []; for(var li0 = 0; li0 < bots.length; li0++){ var lb0 = bots[li0]; if(lb0.alive && lb0.team === team && !lb0._sawEnemy) list.push(lb0); }
  list.forEach(function(b){
    var rec = lpSt.raw[b.id];
    var rawC = (rec && rec.rk === rk && (tick - rec.t) <= maxAge) ? rec.raw : null;
    if(!rawC){
      rawC = lookCands(b, W);
      lpSt.raw[b.id] = { t: tick, rk: rk, raw: rawC };
    }
    var cloned = rawC.map(function(c){
      return Object.assign({}, c, { _dead: 0, _cp: undefined, f: c.f ? c.f.slice() : null });
    });
    lookSetLkC(b, cloned);
    // (v583a, владелец 17.11: «игрок 3 смотрит в смок, а Short никто не видит») угол, на который у меня линия закрыта дымом, — мне виден только
    // край дыма: вес ×LOOK_SMOKE_K (проектное число); свежий (только что видел / слышал) — как есть
    if(smokes.length){
      var bEz = visBotZ(b) + VIS_EYE.stand;
      b._lkC.forEach(function(c){
        if(!c.fresh && c.pt){
          var cz = (c.pt.z != null ? c.pt.z : visFloorAt(c.pt.x, c.pt.y, b.z)) + VIS_EYE.stand;
          if(smokeBlocks(b.x, b.y, c.pt.x, c.pt.y, bEz, cz)){
            var smZOk = function(sm){ return sm.z == null || (Math.max(bEz, cz) >= sm.z - 16 && Math.min(bEz, cz) <= sm.z + 128); };
            var holeOn = smokes.some(function(sm){ return smZOk(sm) && sm.holeUntil && tick < sm.holeUntil && DM.hypot(sm.x - b.x, sm.y - b.y) < 1100 && segPtDist(sm.x, sm.y, b.x, b.y, c.pt.x, c.pt.y) <= NADE.smoke.radius + 12; });
            var ownBlindSm = !holeOn && !c.snd && smokes.some(function(sm){ return smZOk(sm) && sm.team === team && DM.hypot(sm.x - b.x, sm.y - b.y) < 1200 && segPtDist(sm.x, sm.y, b.x, b.y, c.pt.x, c.pt.y) <= smokeRadiusNow(sm) + 12; });
            var smMul = holeOn ? Math.max(LOOK_SMOKE_K, 0.72) : (ownBlindSm ? LOOK_SMOKE_K * 0.25 : LOOK_SMOKE_K);
            c.sc *= smMul; if(c.f) c.f.push([holeOn ? "дыра в смоке" : "в дым", smMul]);
          }
        }
      });
    }
    // инерция: текущее направление получает бонус, только если взгляд реально направлен близко к этому кандидату
    b._lkC.forEach(function(c){ if(c.j === b._lkZ && (b.facing == null || _angOff(c.a, b.facing) < 0.9)){ c.sc *= LOOK.stick; if(c.f) c.f.push(["уже смотрит сюда", LOOK.stick]); } });
    b._lkPick = null;
  });
  var _candZoneId = function(c){ return typeof c.j === "number" ? (c.j >= 1000 ? c.j - 1000 : c.j) : -1; };
  var _applyClaim = function(targetBot, byBot, refJ, refZ, refPt){
    var byId = byBot.id;
    var oPair = targetBot.post && /^(probePair|tradeR)/.test(String(targetBot.post.tag)) && targetBot.post.look;
    var oPairA = oPair ? DM.atan2(targetBot.post.look.y - targetBot.y, targetBot.post.look.x - targetBot.x) : 0;
    var sameCand = function(c){
      if(!c.pt) return false;
      var cj = _candZoneId(c);
      return (refJ != null && c.j === refJ) || (refZ >= 0 && cj === refZ) ||
        DM.hypot(c.pt.x - refPt.x, c.pt.y - refPt.y) < 220;
    };
    var hasAlt = targetBot._lkC.some(function(a){
      return !a._dead && a.pt && a.sc >= LOOK.claimMin * 0.5 && !sameCand(a);
    });
    targetBot._lkC.forEach(function(c){
      if(c.fresh || c._dead || !sameCand(c)) return;
      if(oPair && _angOff(c.a, oPairA) < 1.0) return;
      var kMul = hasAlt ? LOOK.claim : 0.55;
      if(!hasAlt && c.sc >= LOOK.claimMin) c.sc = Math.max(c.sc * kMul, LOOK.postBase * 2);
      else c.sc *= kMul;
      if(c.f) c.f.push([hasAlt ? ("угол держит " + byId) : ("совместно с " + byId), kMul]);
    });
  };
  // Предварительный учёт только фиксированных ботов (enemy, fight, sound), чей взгляд перебивает lookPlan в арбитре
  var preClaimed = {};
  bots.forEach(function(o){
    if(!o.alive || o.team !== team) return;
    var activeClaim = o._sawEnemy || (o._lookLvl || 0) >= LOOK_LEVEL.sound;
    if(!activeClaim) return;
    var cPt = (o._sawEnemy && o._nearestEnemyBot) ? o._nearestEnemyBot : o.lookTarget;
    if(!cPt || cPt.x == null || cPt.y == null) return;
    var cZ = bzOf(cPt.x, cPt.y, false, cPt.z);
    preClaimed[o.id] = { z: cZ, x: o.x, y: o.y };
    list.forEach(function(m){
      if(m === o || DM.hypot(m.x - o.x, m.y - o.y) > LOOK.claimR) return;
      _applyClaim(m, o, null, cZ, cPt);
    });
  });
  // жадный делёж: самый важный угол команды берёт тот, у кого он важнее всего (с ленивой проверкой 3D-контроля победителя)
  var left = list.slice();
  while(left.length){
    var bestB = null, bestC = null;
    left.forEach(function(b){ b._lkC.forEach(function(c){ if(!c._dead && (!bestC || c.sc > bestC.sc)){ bestC = c; bestB = b; } }); });
    if(!bestB){ left.forEach(function(b){ b._lkPick = null; }); break; }
    if(!bestC.pt){ bestC._dead = 1; continue; }
    if(bestC._cp === undefined) bestC._cp = lookResolvePt(bestB, bestC.pt);
    if(!bestC._cp){ bestC._dead = 1; continue; }
    bestB._lkPick = bestC;
    left.splice(left.indexOf(bestB), 1);
    if(!preClaimed[bestB.id] && !(bestC.sc < LOOK.claimMin)){
      var bestZ = _candZoneId(bestC);
      left.forEach(function(o){
        if(DM.hypot(o.x - bestB.x, o.y - bestB.y) > LOOK.claimR) return;
        _applyClaim(o, bestB, bestC.j, bestZ, bestC.pt);
      });
    }
  }
  // 1-проходный обмен (swap) при асимметричных дублях в <= 600px: освобождаем бота на непокрытую значимую угрозу (>= LOOK.claimMin)
  var coveredZ = {};
  bots.forEach(function(o){
    if(o.alive && o.team === team && preClaimed[o.id] && preClaimed[o.id].z >= 0) coveredZ[preClaimed[o.id].z] = true;
  });
  list.forEach(function(b){
    var pz = b._lkPick ? _candZoneId(b._lkPick) : -1;
    if(pz >= 0) coveredZ[pz] = true;
  });
  var swapOrd = list.slice().sort(function(a, b){
    return (a._lkPick ? a._lkPick.sc : 0) - (b._lkPick ? b._lkPick.sc : 0);
  });
  swapOrd.forEach(function(b1){
    var p1 = b1._lkPick;
    if(!p1 || p1.fresh) return;
    var z1 = _candZoneId(p1);
    if(z1 < 0) return;
    var hasDupMate = bots.some(function(b2){
      if(b2 === b1 || !b2.alive || b2.team !== team) return false;
      if(DM.hypot(b2.x - b1.x, b2.y - b1.y) > 600) return false;
      var z2 = (b2._lkPick ? _candZoneId(b2._lkPick) : (preClaimed[b2.id] ? preClaimed[b2.id].z : -1));
      return z2 === z1;
    });
    if(!hasDupMate) return;
    var alts = b1._lkC.filter(function(c){
      if(c._dead || !c.pt || c.fresh || c.sc < LOOK.claimMin) return false;
      var az = _candZoneId(c);
      return az >= 0 && az !== z1 && !coveredZ[az];
    }).sort(function(a, b){ return b.sc - a.sc; });
    for(var ai = 0; ai < alts.length; ai++){
      var alt = alts[ai];
      if(alt._cp === undefined) alt._cp = lookResolvePt(b1, alt.pt);
      if(!alt._cp){ alt._dead = 1; continue; }
      b1._lkPick = alt;
      coveredZ[_candZoneId(alt)] = true;
      break;
    }
  });
  // инерция по времени + итог
  list.forEach(function(b){
    var p = b._lkPick, why = [];
    if(p && p.sc < LOOK.minScore){ why.push("лучший угол слабее порога " + LOOK.minScore); p = null; }
    // Углы, закрытые тиммейтом, уже ослаблены дележом. На маршруте
    // переводим взгляд после проверки текущего направления и на видимый угол впереди.
    if(p && !p.fresh){
      var moving=lookMoving(b), S=b._sl;
      var dwell=Math.max(28, MAP.turnmodel?.dwell?.[b.walking ? "walk" : "run"]?.[1] ?? 28);
      var focused=S?.focusSince!=null && tick-S.focusSince>=dwell;
      var checked=!moving || S?.key===p.j && focused;
      var check=b._chk;
      if(check?.moving && S?.key===check.j && focused) check.done=true;
      var cc = (check && !check.done && tick < check.until && (!moving || check.moving)) ?
        b._lkC.find(function(c){ return !c._dead && c.j === check.j; }) : null;
      if(cc && cc.sc >= LOOK.minScore) p = cc;
      else if(checked && tick >= (b._chkNext||0) && (moving || !b._sawEnemy) && !(p.sc >= SL_THREAT)){
        var alt = null, minAngle=moving ? SL.glMin : LOOK.checkAng;
        var minScore = LOOK.checkK*p.sc/(p.j === b._lkZ ? LOOK.stick : 1);
        b._lkC.forEach(function(c){
          if(c._dead || c.fresh || c.j === p.j || c.sc < minScore || _angOff(c.a,p.a)<minAngle || alt && c.sc<=alt.sc) return;
          if(_angOff(c.a, p.a) > 2.35 && p.sc >= SL_THREAT * 0.5) return;
          if(moving && (_angOff(c.a,lookHeading(b))>1.9 || !lookControlPoint(b,c.pt))) return;
          alt=c;
        });
        if(alt){ b._chk = {j:alt.j, until: tick + Math.round(LOOK.checkDur*TICK_HZ), moving:moving}; p = alt; why.push("проверяет второй угол");
          b._chkNext = tick + Math.round((1 + hashRand(tick*7 + b.id.charCodeAt(b.id.length-1)*13)) * LOOK.checkEvery*TICK_HZ); }
      }
    } else b._chk = null;
    b._lkPick = p;
    if((p ? p.j : null) !== b._lkZ){ lookSetLkZ(b, p ? p.j : null); }
    lookSetLkPt(b, p ? p.pt : null);
    if(LOOKDBG.on) b._ldPlan = {tick: tick, pick: p ? p.j : null, why: why, cands: b._lkC.map(function(c){ return {j: c.j, pt: c.pt, src: c.src, pos: c.pos, sc: c.sc, f: c.f, fresh: c.fresh, snd: c.snd, dead: !!c._dead}; })};
    lookSetLkTop(b, b._lkC.filter(function(c){ return !c._dead; }).sort(function(x, y){ return y.sc - x.sc; }).slice(0, 3).map(function(c){ return [c.snd ? "звук/контакт" : typeof c.j === "string" ? "свой угол" : c.j >= 1000 ? "выход из " + (ZONE_NAMES[BZ.ids[c.j-1000]] || BZ.ids[c.j-1000]) : (ZONE_NAMES[BZ.ids[c.j]] || BZ.ids[c.j]), c.sc]; }));
  });
}
// итоговая точка взгляда бота (кроме "вижу врага" — это выше)
// ---------- (v153) плавный взгляд ----------
// У про взгляд "туда-обратно" больше 45° за полсекунды — 0,8 раза в минуту,
// у ботов было 4,6: каждые 8 тиков делёж углов в команде мог перекинуть
// бота на другой вход и тут же вернуть. Теперь: без срочной причины новое
// направление принимается, только когда старое продержалось срок удержания (slHold — паузы про из демок, В147).
// (15.11, перестройка, фаза 3 шаг 3) удержание взгляда — одно: slHold. Убраны дубли по проектным числам: «не менять зону раньше
// LOOK.minDwell» (48 тиков, lookPlan) и «не возвращаться к брошенному углу» SL.backBlock / backAlert (96 / 40 тиков) с исключением
// lookPtAlive (v448) — держали взгляд в ≈ 2 % решений каждый, slHold — в 37 % (замер 15.11, 2 матча Mirage).
var SL = {refine: 0.09,
          glEvery: [70, 120], glDur: 44, glMin: 0.55, glMax: 2.2, glSc: 0.05};
// 2 — бой (враг виден, прикрытие ослеплённого, спам, бросок): без фильтра;
// 1 — тревога (свежий звук/контакт рядом): поворот быстрый, но тоже без
//     метаний — держит новое направление хотя бы 0,25с; 0 — спокойно
var LOOK_REPLAN = {CT:false, T:false};   // (v291) фраг — пересчитать оценку взгляда команды стрелка на следующем тике
function lookReplanReset(){ LOOK_REPLAN = {CT:false, T:false}; if(typeof _POSL !== "undefined" && _POSL){ delete _POSL.__lp; delete _POSL.__dpath; delete _POSL.__zvis; } }
function lookUrgent(b){
  // (v291, И32) лучший вариант оценки — свежая угроза: «плавность» не держит прежний спокойный угол (раньше держала 0,7 с —
  // игрок 6 после фрага смотрел на Mid, пока второй T выходил из T Lower)
  // (В147, 15.11) свежая угроза из дележа — «тревога» (1): поворот сразу, новое направление держится по паузам про в перестрелке (slHold).
  // Было 2 (без фильтра): точка свежего угла перескакивала при каждом пересчёте дележа — стоя 3,4 крупных поворота в мин
  if(b.lookReason === "look" && b._lkPick && b._lkPick.fresh) return 1;
  if(b.lookReason === "jump") return 0;   // прыжок не перебивает плавность обычного/углового взгляда
  if(b._sawEnemy || b._lookLvl >= LOOK_LEVEL.fight) return 2;   // (v381) уровень «бой» арбитра: контакт, спам, второй угол
  var hs = b.heardSound;
  if(hs && hs.kind === "hit" && hs.team && hs.team !== b.team && tick - hs.tick <= LOOK_FRESH) return 2;
  if(b._hurtT && tick - b._hurtT <= LOOK_FRESH && b._hurtSrc !== "молотов" && b._hurtSrc !== "зажигательная") return 2;
  if(b._lookLvl >= LOOK_LEVEL.team) return 1;                   // (v381) свежий звук / смерть рядом / инфа команды ≤ 1 с
  if(b.planting || b.defusing) return 2;
  if(tick < (b.blindUntil||0) + 32) return 2;
  if(b.lastIntel && tick - b.lastIntel.tick < 48) return 1;
  if(hs && hs.team && hs.team !== b.team && !hearIsNadeObj(hs) && tick - hs.tick < 24 && DM.hypot(hs.x-b.x, hs.y-b.y) < 700) return 1;
  // (v261, В6) рядом убили тиммейта (окно размена) или враг шумел совсем близко (≤300 px, ≤1,5 с — те же числа,
  // что у кандидата «звук/контакт») — игрок настороже: поворачивается быстро, не досматривая старый угол
  if(tradeGoing(b)) return 1;
  if(hs && hs.team && hs.team !== b.team && !hearIsNadeObj(hs) && tick - hs.tick <= 96 && DM.hypot(hs.x-b.x, hs.y-b.y) < 300) return 1;
  return 0;
}
// (В147) сколько держать взгляд на точке — жребием по распределению про для ситуации (стоит / шагом / бегом), MAP.turnmodel.dwell (квантили
// 10/25/50/75/90 пауз между поворотами ≥ 5°, tools/measure/motion/pro_dwell.py): стоя у про медиана 59 тиков, у четверти — 200+. Было: минимум
// SL.holdStand 51 / holdMove 32 тика (проектные) — боты перекладывали взгляд в 2–3 раза чаще про (поворотов 140 в мин против 82)
function slHold(b, S, moving, alert){   // alert — тревога (lookUrgent 1): паузы про в перестрелке (dwell.fight)
  if(S.hold != null) return S.hold;
  var TMd = MAP.turnmodel, DW = TMd && TMd.dwell, sit = alert ? "fight" : !moving ? "stand" : (b.walking ? "walk" : "run"), q = DW && DW[sit];
  if(alert) DW = TMd && TMd.dwell, q = DW && DW.fight;
  if(!q) return (S.hold = moving ? 32 : 51);
  var u = hashRand(tick*37 + b.id.charCodeAt(b.id.length-1)*19 + b.id.charCodeAt(0)), P = [[0, q[0]*0.6], [0.1, q[0]], [0.25, q[1]], [0.5, q[2]], [0.75, q[3]], [0.9, q[4]], [1, q[4]*1.5]], h = q[4];
  for(var i = 1; i < P.length; i++) if(u <= P[i][0]){ h = P[i-1][1] + (P[i][1] - P[i-1][1])*(u - P[i-1][0])/(P[i][0] - P[i-1][0]); break; }
  var cap = alert ? 48 : (moving ? 96 : 180);
  return (S.hold = Math.min(cap, Math.round(h)));
}
// (v583a, Д1 / Д4, владелец 17.11: «смотрит в старую сторону, хотя угроза важнее», «смотрит правее, пока идёт») что держит плавность:
// зону плана (её ключ j в дележе) или замену без угрозы («open» — на линии свой / стена, «glance» — мельком на ходу). Живой игрок держит
// проход, а не точку: пока идёт, прицел остаётся на той же зоне; и досматривает угол, только пока другой не стал важнее
var SL_MORE = 2, SL_THREAT = 0.25;   // проектные числа: SL_MORE — новый угол «важнее» держимого, если его вес в дележе хотя бы вдвое больше (меньше — паузы про, slHold)
// SL_THREAT — «настоящая угроза» в дележе (вес ≈ один вероятный враг): мелочь (0,05–0,3) переставляется сама и на ходу удержание не снимает
// (владелец 17.11, кадр +3,6 с: T3 на уходе от бомбы развернулся на 113° к B Site из-за мелькания плана на 0,08 с)
function slKey(b){ return b.lookReason === "look" && b._lkPick ? b._lkPick.j : (b.lookReason || null); }
function slSub(k){ return typeof k === "string" && /(open|^glance)$/.test(k); }   // замена без угрозы — не досматривается ради угрозы
function slVal(b, k){ var c = (b._lkC || []).filter(function(x){ return x.j === k; })[0]; return c ? c.sc : 0; }   // вес зоны k в текущем дележе
function slNew(b, pt){ return (b._sl = {pt: pt ? {x:pt.x,y:pt.y,z:pt.z,aimHeight:pt.aimHeight} : null, since: tick, key: pt ? slKey(b) : null, reason: pt ? (b.lookReason || null) : null, plan: !!pt && b.lookReason === "look" && !!b._lkPick, val: pt && b._lkPick ? (b._lkPick.sc || 0) : 0, lvl: pt ? b._lookLvl : 0, post:b.post?.id}); }
// (К3) вход за спиной, откуда команда допускает врага, — для того, кто идёт последним: своих позади (в REAR_MATE_R, за линией плеч) нет.
// REAR_MATE_R, радиус входов 400 — проектные числа
var REAR_MATE_R = 500, REAR_EVERY = [3, 6];
function lookRearThreat(b){
  var hd = lookHeading(b); if(hd == null) return null;
  var behind = function(x, y){ return DM.cos(DM.atan2(y-b.y, x-b.x) - hd) < 0; };
  if(bots.some(function(o){ return o !== b && o.alive && o.team === b.team && DM.hypot(o.x-b.x, o.y-b.y) < REAR_MATE_R && behind(o.x, o.y); })) return null;
  var best = null;
  threatEntrances(b.team, {x:b.x, y:b.y}, 400).forEach(function(e){ if(e.w >= LOOK.claimMin && _angOff(DM.atan2(e.pt.y-b.y, e.pt.x-b.x), hd) > SL.glMax && (!best || e.w > best.w)) best = {pt:e.pt, w:e.w}; });
  return best;
}
function nextGlanceTick(b){
  return tick + SL.glEvery[0] + Math.floor(hashRand(tick*13 + b.id.charCodeAt(b.id.length-1)*7)*(SL.glEvery[1]-SL.glEvery[0]));
}
function smoothLookFilter(b, look, urgent, LD){
  var moving = lookMoving(b);
  // на бегу без цели — изредка короткий взгляд на опасный угол сбоку
  if(!look && !urgent && moving){
    // (19.11, видео пробы CT0: «что за точки взгляда» — взгляд назад на Balcony держался секундами) мельком — весь срок с пометкой «glance»: без неё со
    // второго тика удержание принимало точку за угол плана и держало после конца взгляда
    if(b._gl && tick < b._gl.until && (tick & 3 || lookVisible(b, b._gl.pt))){ look = b._gl.pt; lookReasonSet(b, "glance"); }   // скрылась за стеной — мельком кончился
    else if(tick >= (b._glNext||0)){
      b._glNext = nextGlanceTick(b);
      var best = null, bs = SL.glSc;
      (typeof lookCands === "function" ? lookCands(b) : []).forEach(function(c){
        if(!c || !c.pt) return;
        var a = DM.atan2(c.pt.y-b.y, c.pt.x-b.x), d = Math.abs(DM.wrapPi(a-lookHeading(b)));
        if(d < SL.glMin || d > SL.glMax) return;
        if(c.sc > bs){ bs = c.sc; best = c.pt; } });
      // (К3, владелец 18.11: «T должны понимать, что их могут обходить») идёт последним (своих за спиной нет) — мельком и назад, на вход сзади,
      // где команда допускает врага (threatEntrances: ожидание зон по таймингам / инфе), если он весомее найденного сбоку
      // назад — реже, чем вбок: раз в REAR_EVERY с (случайно в диапазоне; проектные числа)
      var rr = tick >= (b._rearNext || 0) ? lookRearThreat(b) : null; if(rr && rr.w > bs){ bs = rr.w; best = rr.pt; b._rearNext = tick + Math.round((REAR_EVERY[0] + (REAR_EVERY[1]-REAR_EVERY[0])*hashRand(tick*7 + b.id.charCodeAt(b.id.length-1)))*TICK_HZ); }
      // (19.11, владелец, фото 3: «почему взгляд через стенки») точка «мельком» — середина зоны за стеной: как у любого взгляда (lookFilter) — туда, откуда
      // враг выйдет на мою линию (appearFrom / cornerLook); видимой нет — мельком не смотрит
      if(best && !lookVisible(b, best)){
        var bv = appearFrom(b, best), bvOk = bv && lookVisible(b, bv) ? bv : cornerLook(b, best);
        best = bvOk && lookVisible(b, bvOk) ? bvOk : null;
      }
      if(best){ var b3 = lookControlPoint(b, best) || best; b._gl = {pt:{x:b3.x, y:b3.y, z:b3.z, aimHeight:b3.aimHeight}, until: tick + SL.glDur}; look = b._gl.pt; lookReasonSet(b, "glance"); }
    }
  } else if(!moving) b._gl = null;
  // (v259, В1) «нет цели — смотрю по ходу» — такое же направление, как любое: держится не меньше holdMove и к
  // только что брошенному углу сразу не возвращаемся. Раньше пропажа цели на ходу сбрасывала память фильтра, и взгляд
  // метался «на угол ↔ по ходу» (матч 1 владельца: 255 раз за матч «туда-сюда» за 1 с)
  // (v283, владелец 14.10: игрок 9 дошёл до поста и ещё 0,7 с смотрел назад на точку, взятую по пути) встал на свой пост —
  // смотрит на свой угол сразу, не «досматривая» дорожную точку
  if(b.atPost && !b._slAtPrev) b._sl = null;
  b._slAtPrev = !!b.atPost;
  var S = b._sl;
  // (v276, владелец 14.10: матч 1, тики 1790–1830, игрок 8 смотрел в стену) держали точку угла у самого носа (55 px —
  // угол по пути, взятый cornerLook), бот прошёл мимо — направление на неё стало «в стену» и держалось ещё 1,5 с
  // запретом «не возвращаться к брошенному». Точку ближе 60 px (проектное число) не держим: такой угол уже пройден
  if(S && S.pt && DM.hypot(S.pt.x-b.x, S.pt.y-b.y) < 60){ b._sl = S = null; }
  // (v278, владелец 14.10: матч 1, тики 1452–1508, игрок 7 крутился в Cave) на бегу повернул — удерживаемая точка осталась
  // за спиной (> 1,9 рад ≈ 110° от направления бега — тот же порог «за спиной на ходу», что во всём взгляде): не держим.
  // При подходе к посту (< 100 px) или торможении (< 45% SPEED) угол уже допустим, чтобы не срывать доводку на позицию в 16-тиковый цикл.
  var nearPostSl = !!(b.post && DM.hypot(b.post.x - b.x, b.post.y - b.y) < 100);
  var slowTurnSl = (b.curSpeed || 0) < SPEED * 0.45;
  var activeThreatSl = !!(b._contact && tick < b._contact.until) || !!(b.heardSound && !hearIsNadeObj(b.heardSound) && tick - b.heardSound.tick < CAUTION_TICKS) || !!(b.post && taskProp(b.post.tag, "lookAlongRetreat")) || !!(b.post && b.post.tag === "rotate" && (b.lookReason === "rotate_threat" || b.lookReason === "team"));
  if(S && S.pt && moving && !urgent && !(nearPostSl || slowTurnSl || activeThreatSl) && _angOff(DM.atan2(S.pt.y-b.y, S.pt.x-b.x), lookHeading(b)) > 1.9){ b._sl = S = null; }
  if(S && S.key === "lineup" && b.lookReason !== "lineup"){ b._sl = S = null; }
  if(S && S.pt && !moving && b.atPost && b.post && (b.post.tag === "ambush" || b.post.tag === "probeHide") && b.post.look && !urgent && b._lookLvl <= LOOK_LEVEL.angle &&
     _angOff(DM.atan2(S.pt.y - b.y, S.pt.x - b.x), DM.atan2(b.post.look.y - b.y, b.post.look.x - b.x)) > 1.65){
    b._sl = S = null;
  }
  // (v583a, владелец 17.11, кадр CT1 у Connector: «забежал за несколько стен, а смотрит в старую точку — прилип прицел») на ходу держимая точка
  // скрылась за стеной — держать нечего: удержание снимается (проверка раз в 4 тика — путь бота «за угол» за это время короче шага)
  if(S?.pt && S.key !== "enemy"){
    var geomBlocked = !hasLOS(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z) || smokeBlocks(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z);
    if(geomBlocked || (moving && !lookControlPoint(b, S.pt))){ b._sl = S = null; if((moving || b.curSpeed > 10) && tick - (b._lastReplanT || -1e9) >= 8){ b._lastReplanT = tick; LOOK_REPLAN[b.team] = true; } }
  }
  if(!look){
    if(S?.proposal) S.proposal=null;
    if(!moving){
      if(S && S.pt && !slSub(S.key) && tick - S.since < slHold(b, S, false)){
        var svis = S.pt.z != null ? lookControlPoint(b, S.pt) : (lookVisible(b, S.pt) ? S.pt : null);
        if(svis){ if(S.plan && !b.lookReason) lookReasonSet(b, "look"); return svis; }
      }
      var fallbackSrc = (S && S.pt) || b._lkPt;
      if(fallbackSrc || (b.post && b.post.look)){
        var sAlt = (fallbackSrc ? (lookControlPoint(b, appearFrom(b, fallbackSrc)) || lookControlPoint(b, cornerLook(b, fallbackSrc))) : null)
          || lookControlPoint(b, b.post && b.post.look)
          || lookControlPoint(b, b.post && b.post.look && cornerLook(b, b.post.look));
        if(!sAlt && b._lkC && b._lkC.length){
          for(var ci = 0; ci < b._lkC.length; ci++){
            var cp = b._lkC[ci] && b._lkC[ci].pt && lookControlPoint(b, b._lkC[ci].pt);
            if(cp){ sAlt = cp; break; }
          }
        }
        b._sl = S = null; if(tick - (b._lastReplanT || -1e9) >= 8){ b._lastReplanT = tick; LOOK_REPLAN[b.team] = true; }
        if(sAlt){ lookReasonSet(b, "look"); return sAlt; }
      }
      return look;
    }
    if(urgent === 2){ b._sl = null; return look; }
    if(S && S.pt && !slSub(S.key) && tick - S.since < slHold(b, S, true)) return S.pt;   // угол ещё не «досмотрели» (мельком / замену — не досматривает)
    if(!S || S.pt) slNew(b, null); // переходим на «по ходу»
    return look;
  }
  var aN = DM.atan2(look.y-b.y, look.x-b.x);
  var kN = slKey(b);
  // На ходу и на посту при слабой альтернативе широкий перевод без
  // свежей угрозы подтверждаем двумя пересчётами (без обхода S.proposal и slHold).
  var weakPlan = b._lkPick && b._lkPick.sc < LOOK.claimMin;
  if((moving || weakPlan) && !urgent && b.lookReason==="look" && kN!==S?.key &&
     b.facing!=null && _angOff(aN,b.facing)>HAND_FIGHT){
    if(!S) S=slNew(b,null);
    if(!S.proposal || S.proposal.key!==kN || _angOff(S.proposal.yaw,aN)>HAND_FIGHT)
      S.proposal={key:kN,yaw:aN,since:tick};
    if(tick-S.proposal.since<2*LOOK.planTicks){
      if(LD) LD.steps.push("широкий поворот: проверяет устойчивость оценки направления");
      if(S.pt) return S.pt;
      if(!moving){
        var faceWall = lookWallClose(b, {x: b.x + DM.cos(b.facing)*120, y: b.y + DM.sin(b.facing)*120}) ||
          (typeof flatWallAhead === "function" && flatWallAhead(b, b.facing, 72));
        if(faceWall){
          var opW = typeof openDirNear === "function" ? lookControlPoint(b, openDirNear(b, b.facing)) : null;
          if(opW){ lookReasonSet(b, "open"); return opW; }
          return look;
        }
      }
      lookReasonSet(b, null);
      return null;
    }
    S.proposal=null;
  } else if(S?.proposal) S.proposal=null;
  if(urgent === 2 && S && S.pt && !b._sawEnemy && S.key === kN && tick - S.since < 12 &&
     _angOff(aN, DM.atan2(S.pt.y - b.y, S.pt.x - b.x)) < 0.14 && DM.hypot(S.pt.x - b.x, S.pt.y - b.y) >= 80 &&
     hasLOS(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z) && !smokeBlocks(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z)){
    return S.pt;
  }
  if(urgent === 2 || !S){ slNew(b, look); return look; }
  if(!S.pt){                                                                     // сейчас смотрит по ходу
    var strongAngle = b.lookReason === "look" || b.lookReason === "corner";
    if(moving && !strongAngle && tick - S.since < slHold(b, S, true, !!urgent)) return null;
    slNew(b, look); return look;
  }
  // На том же посту сохраняем открытый порученный угол при слабом
  // кандидате из дележа. Срочность, смена поста или видимости снимают удержание.
  if(!urgent && !moving && b.atPost && S.post!=null && S.post===b.post?.id && S.key==="post"+b.id && S.pt.z!=null &&
     b.lookReason==="look" && b._lkPick && b._lkPick.j!==S.key && b._lkPick.sc<LOOK.claimMin){
    if(LD) LD.steps.push("линия с поста открыта, альтернативная угроза ниже порога дележа");
    return S.pt;
  }
  var aS = DM.atan2(S.pt.y-b.y, S.pt.x-b.x);
  if(moving) S.focusSince=b.facing!=null && _angOff(b.facing,aS)<=SL.refine ? S.focusSince ?? tick : null;
  var dA = Math.abs(DM.wrapPi(aN-aS));
  // (В147) стоя, без срочности, держимая точка не уточняется до конца срока удержания: точка плана осмотра «гуляет» на 1–5° при пересчёте, и
  // рука доворачивала на каждый сдвиг — у ботов стоя 34 мелких поворота в минуту против 9 у про (tools/measure/motion/turn_rate.py)
  if(dA < SL.refine && !moving && !urgent){ if(tick - S.since < slHold(b, S, false)) return S.pt; S.pt = {x:look.x,y:look.y,z:look.z,aimHeight:look.aimHeight}; S.reason = b.lookReason || S.reason; S.lvl = b._lookLvl || S.lvl; S.since = tick; S.hold = null; return look; }   // уточнил — новый срок
  if(dA < SL.refine){
    if(S.pt && tick - S.since < 16 && DM.hypot(S.pt.x - b.x, S.pt.y - b.y) >= 80 &&
       hasLOS(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z) && !smokeBlocks(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z)){
      return S.pt;
    }
    S.pt = {x:look.x,y:look.y,z:look.z,aimHeight:look.aimHeight}; S.reason = b.lookReason || S.reason; S.lvl = b._lookLvl || S.lvl; return look;
  }          // то же направление — просто уточняем точку (В147: до 5°, было до 20° — SL.same; сдвиги 5–20° шли без удержания: крупных поворотов в 1,7 раза больше про)
  // (v583a, Д4) на ходу та же зона плана — держим её: точка зоны с нового места (угол меняется сам), срок удержания не сбрасывается
  // (отметка владельца 18.11, видео игрока 6 у B: «хочет смотреть на край зоны, а смотрит в стену и ящик») точка той же зоны на ходу пересчитывалась
  // каждый тик («откуда выйдет на мою линию» — appearFrom / cornerLook) и прыгала между краями (Kitchen ↔ B Window, 50–70°): рука рывком к одной,
  // пауза — цель уже на другой, прицел полсекунды между ними, в стене. Держит прежнюю точку, пока она видна; скрылась — берёт новую
  if(moving && S.plan && b.lookReason === "look" && kN === S.key){
    if(S.pt && lookVisible(b,S.pt)) return S.pt;
    S.pt = {x:look.x,y:look.y,z:look.z,aimHeight:look.aimHeight}; return look;
  }
  // (REG-006) минимальное анти-треш удержание (18 тиков) между двумя видимыми целями уровня <= angle, если новая не сильнее в SL_MORE раз
  if(!urgent && S.pt && (b._lookLvl || 0) <= LOOK_LEVEL.angle && (S.lvl || 0) <= LOOK_LEVEL.angle && tick - S.since < 18 &&
     DM.hypot(S.pt.x - b.x, S.pt.y - b.y) >= 60 && !lookWallClose(b, S.pt) &&
     hasLOS(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z) && !smokeBlocks(b.x, b.y, S.pt.x, S.pt.y, b.z, S.pt.z)){
    var strongerPlan = b.lookReason === "look" && kN != null && S.plan && slVal(b, kN) >= Math.max(SL_MORE*(S.val || 0), SL_THREAT) && slVal(b, kN) > 0;
    if(!strongerPlan) return S.pt;
  }
  // (v583a, Д1) важнее держимого — сразу, без досматривания: уровень арбитра выше (звук, команда, бой) или вес в дележе вдвое больше;
  // вес держимого — на момент, когда угол взяли (проверенный угол теряет вес сам — это не «стал важнее другой»); у замены («open», «glance») —
  // вес зоны плана, вместо которой её взяли; текущий вес не годится — он гуляет сам (угроза зоны по таймингу, делёж соседних зон)
  // (v583a, Д5, владелец 17.11, кадр +2,4 с: «а вот сюда он зачем смотрит») держимая зона выпала из кандидатов — угрозы там больше нет, там встал
  // свой, она стала тылом: досматривать нечего (м302 р2, T3: Empty → «угрозы нет», а удержание держало её ещё 9,5 с)
  if(S.plan && S.key != null && b._lkC && !b._lkC.some(function(x){ return x.j === S.key; })){ slNew(b, look); return look; }
  if(b._lookLvl > (S.lvl || 0) || b.lookReason === "look" && kN != null && (slSub(S.key) || S.plan && slVal(b, kN) >= Math.max(SL_MORE*(S.val || 0), SL_THREAT)) && slVal(b, kN) > 0){ slNew(b, look); return look; }
  var hold = slHold(b, S, moving, !!urgent);   // (15.11) тревога — паузы про в перестрелке; было SL.holdAlert (16 тиков, проектное)
  if(tick - S.since < hold) return S.pt;                                    // старое ещё не "досмотрели"
  slNew(b, look);
  return look;
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function lookSetLkC(bot, value){ return bot._lkC = value; }
function lookSetLkPt(bot, value){ return bot._lkPt = value; }
function lookSetLkTop(bot, value){ return bot._lkTop = value; }
function lookSetLkZ(bot, value){ return bot._lkZ = value; }
function lookRoundReset(b){ b._sl = null; b._chk = null; b._gl = null; b._lpfa = null; b._ldPlan = null; b._ldZones = null; b._lastReplanT = -1e9; if(typeof _POSL !== "undefined" && _POSL.__zvis) delete _POSL.__zvis[b.id]; }
