// [хозяева: beliefTick, kvLast] вызывается из intelPush: последняя реальная инфа по врагу (когда, где) и тайминги REACH.
// Саму карту belief больше не правит — она собирается из гипотез ботов (beliefTick)
function beliefObserve(team, sg){
  if(!BZ.ids.length) return;
  if((sg.type === "spotted" || sg.type === "sound") && sg.id && sg.id !== "?" && !(teamBot(sg.id) && !teamBot(sg.id).alive)){   // (v519) убитый — не «где он сейчас»
    reachOpen(team, sg.x, sg.y, sg.id, sg.z);
    beliefSeen[team][sg.id] = tick;
  }
}
var BELIEF_STEP = 16; // тиков (0.25с)
// (v354) ПАМЯТЬ МАТЧА ПО ИГРОКАМ: где команда первый раз в раунде видела или слышала каждого соперника (до планта) — сторона
// карты: ближайший сайт в PM_SITE_R ед. (Short — B, Palace — A), иначе мид. Только то, что команда сама знала (beliefLast) — не
// подсказка игры. Свой счёт на каждый матч и каждую сторону соперника (после смены сторон — заново)
var PLAYER_MEM = {key: null, by: {}}, PM_SITE_R = 700, PM_MIN = 2, PM_GAIN = 2;   // проектные числа
function pmRegion(pt){ var best = "M", bd = PM_SITE_R; (typeof mapSiteKeys === "function" ? mapSiteKeys() : ["A","B"]).forEach(function(k){ if(!SITES[k]) return; var d = DM.hypot(pt.x-SITES[k].x, pt.y-SITES[k].y); if(d < bd){ bd = d; best = k; } }); return best; }
function pmBook(team, e){ var k = matchNum; if(PLAYER_MEM.key !== k){ PLAYER_MEM = {key: k, by: {}}; } var id = team+">"+e.team+":"+e.id; return PLAYER_MEM.by[id] || (PLAYER_MEM.by[id] = {A:0, B:0, M:0, n:0, last:-1}); }
function pmNote(team, e, bl){
  if(!bl || bl.tick < roundStartTick || (bomb && bomb.state === "planted")) return;
  var R = pmBook(team, e); if(R.last === roundNum) return;
  R.last = roundNum; R[pmRegion(bl)]++; R.n++;
}
function pmWeight(team, e, pt){
  if(!e || !pt) return 1; var R = pmBook(team, e); if(R.n < PM_MIN) return 1;
  return 1 + PM_GAIN * R[pmRegion(pt)] / R.n;
}
// раскладка знания (гипотез) m о враге eid по зонам: held — точка, moved — где бегущий был бы сейчас на маршруте, moved_unknown — по типичным
// местам, куда уже мог дойти (проверенные — ноль). Для карты команды (m = teamAgent) и для своей головы бота (b._belOwn)
function beliefKnowQ(team, m, eid, e, n){
  var Q = new Float32Array(n), H = m.know.enemies[eid]; if(!H) return Q;
  H.hyps.forEach(function(h){
    if(h.type === "moved_unknown"){
      // доля на место — от ВСЕХ мест, куда враг уже мог дойти: проверенные (закрытые) свою долю
      // просто теряют, а не перекладывают на непроверенные (иначе вес «где не смотрел» рос бы сам)
      var SReach = m.know.spots.filter(function(p){
        return knowSpotReach(p, team) && BZ.idx[p.zone] !== undefined;
      });
      // (v354, владелец: «по никам должны понимать, где примерно игрок — жив kyousuke, а он игрок B, значит скорее всего он там»)
      // доля места — по памяти матча: где этого игрока видели/слышали в прошлых раундах за эту сторону (pmWeight)
      // Знаменатель WT считаем ДО вычитания проверенных CLEARZ, чтобы чистота одних зон не раздувала угрозу в остальных.
      var WS = SReach.map(function(p){ return pmWeight(team, e, BZ.cent[BZ.idx[p.zone]]); }), WT = WS.reduce(function(a, c){ return a + c; }, 0) || 1;
      var quietTicks = (typeof INFO_QUIET === "number" ? INFO_QUIET : 10) * TICK_HZ;
      SReach.forEach(function(p, si){
        if(!p.open) return;
        var cz = typeof CLEARZ !== "undefined" && CLEARZ[team] && CLEARZ[team][p.zone];
        if(cz && tick - cz.tick < quietTicks) return;
        Q[BZ.idx[p.zone]] += h.weight * WS[si] / WT;
      });
      return;
    }
    knowHypSpread(h, H).forEach(function(q){ Q[q[0]] += q[1]; });
  });
  return Q;
}
function beliefTick(){
  if(roundState !== "live" || (tick % BELIEF_STEP !== 0 && tick !== roundStartTick + 1) || !BZ.ids.length) return;
  // (этап 2) карта команды = гипотезы знания команды (teamAgent; раньше, с v240, — среднее по живым тиммейтам): held — точка,
  // moved — где бегущий враг был бы сейчас на своём маршруте, moved_unknown — поровну по
  // типичным местам врага, куда он уже мог дойти (проверенные — ноль). Сама по себе (без события) карта не растекается
  var n = BZ.ids.length, key = matchNum + ":" + roundNum;
  ["CT","T"].forEach(function(team){
    var B = belief[team];
    PORTAL_W[team] = portalWatched(team);
    // (этап 2, P1-2) карта команды — из знания команды (teamAgent: радар, войс, киллфид), не из личных гипотез тиммейтов
    var mates = [teamAgent(team)];
    Object.keys(B).forEach(function(eid){
      var e = bots.filter(function(o){ return o.id === eid; })[0];
      if(!e || !e.alive){ delete B[eid]; delete beliefLast[team][eid]; return; } // смерть врага видна в киллфиде; (v519, пак 09.11 п.10) и его «где видели последний раз» — тоже
      var Q = beliefKnowQ(team, mates[0], eid, e, n);
      B[eid] = Q;
      var bl = beliefLast[team][eid];
      pmNote(team, e, bl);   // (v354) память матча: где этого игрока первый раз в раунде видели/слышали
    });
    // (владелец 18.11: «что ещё должно идти в угрозу, кроме войса?» — своя голова) у каждого бота — своё знание (что сам слышал / видел / откуда
    // по нему попали): по врагу, о котором его инфа свежее, чем у команды (не сказал / ещё не дошло), — его раскладка по зонам (b._belOwn), для
    // его взгляда (look-threat: beliefZoneKnown при LOOK_BEL_BOT). Стареет по той же кривой про (knowAge), что и знание команды
    var TA = mates[0];
    bots.forEach(function(b){ if(b.team !== team) return; b._belOwn = null; if(!b.alive || !b.know || b.know.key !== key) return;
      for(var eid in B){ var Ho = b.know.enemies[eid], Ht = TA.know.enemies[eid]; if(!Ho || !Ho.last || Ho.visible) continue;
        var to = Ho.last.tick, tt = Ht && Ht.last ? Ht.last.tick : -1e9;
        Ho.hyps.forEach(function(h){ if(h.heard && h.htick > to) to = h.htick; });
        if(Ht) Ht.hyps.forEach(function(h){ if(h.heard && h.htick > tt) tt = h.htick; });
        if(to <= tt) continue;
        (b._belOwn || (b._belOwn = {}))[eid] = beliefKnowQ(team, b, eid, bots.filter(function(o){ return o.id === eid; })[0], n); } });
    // что видят живые тиммейты — тайминги REACH (может ли там уже кто-то быть)
    var clearAll = [];
    bots.forEach(function(b){
      if(!b.alive || b.team !== team || (b._visible||[]).length || tick < (b.blindUntil||0)) return;
      var zb = bzOf(b.x, b.y, false, b.z); if(zb < 0) return;
      var inSmk = typeof smokes !== "undefined" && smokes.some(function(s){ return DM.hypot(s.x-b.x, s.y-b.y) < smokeRadiusNow(s); });
      if(!inSmk) clearAll.push([zb, 0.92]);
      var W = ZONE_DANGER_W[BZ.ids[zb]] || {}, bFlZ = visBotZ(b);
      (ZONE_DANGER[BZ.ids[zb]]||[]).forEach(function(zid){
        var j = BZ.idx[zid]; if(j === undefined) return;
        var c = BZ.cent[j], d = DM.hypot(c.x-b.x, c.y-b.y);
        if(d > CONE_R*1.4) return;
        if(!inFov(b, c.x, c.y)) return;
        var cz = c.z != null ? c.z : visFloorAt(c.x, c.y, bFlZ);
        if(!hasVision(b.x, b.y, c.x, c.y, bFlZ, cz)) return;
        clearAll.push([j, Math.min(0.9, 0.35 + 0.9*(W[zid]||0))]);
      });
    });
    reachStep(team, clearAll);
    var CLT = LAST_CLEAR[team] || (LAST_CLEAR[team] = {}), RTc = REACH[team];
    clearAll.forEach(function(cz){ if(cz[1] >= 0.5 && (!RTc || RTc[cz[0]] > tick)) CLT[cz[0]] = tick; });
  });
}
// сколько врагов команда ожидает в наборе зон (сумма по всем живым врагам)
function beliefMass(team, zoneList){
  var B = belief[team], tot = 0;
  Object.keys(B).forEach(function(eid){ var P = B[eid]; zoneList.forEach(function(i){ tot += P[i]; }); });
  return tot;
}
// "сколько их там" для колла: враги, по которым была свежая инфа (≤10с), —
// всей своей вероятностью; остальные ("куда-то идут") — только малой долей,
// иначе априорный дрейф к сайтам сам по себе раздувал бы колл до 3-4
function beliefCount(team, zoneList){
  var B = belief[team], tot = 0;
  Object.keys(B).forEach(function(eid){
    var P = B[eid], pe = 0; zoneList.forEach(function(i){ pe += P[i]; });
    var fresh = tick - (beliefSeen[team][eid] == null ? -1e9 : beliefSeen[team][eid]) < 10*TICK_HZ;
    tot += fresh ? pe : 0.25*pe;
  });
  return tot;
}
// (Г2, 04.11) beliefZone / beliefZoneFresh (×0,3 «чистому прогнозу») убраны — одно чтение карты команды: beliefZoneKnown (look-threat)
// ---- (Р3.2, канал «знание», шаг 2) KnowledgeView: чтение знания команды — только через хозяина. kvLast(team) — последнее известное место
// каждого врага для команды team ({id: {x, y, z?, tick, src}}; пишут только хозяева: intelPush 190, сброс 200, beliefTick 240). Значение то же,
// что прежнее чтение beliefLast[team] || {} (Э1); только чтение — решения не пишут в него (проверка сборки)
function kvLast(team){ return beliefLast[team] || {}; }
function beliefPurgeDead(){
  ["CT","T"].forEach(function(team){
    var B = belief[team], BL = beliefLast[team];
    if(B) Object.keys(B).forEach(function(eid){ var e = teamBot(eid); if(!e || !e.alive) delete B[eid]; });
    if(BL) Object.keys(BL).forEach(function(eid){ var e = teamBot(eid); if(!e || !e.alive) delete BL[eid]; });
  });
  bots.forEach(function(b){
    if(!b || !b._belOwn) return;
    Object.keys(b._belOwn).forEach(function(eid){ var e = teamBot(eid); if(!e || !e.alive) delete b._belOwn[eid]; });
  });
}

// (v654 Фаза E, Раздел 7) Единая модель 7 состояний зон команды:
// unknown, controlled, cleared, suspected, isolated (дым/огонь), enemy, lost.
// Состояния могут сочетаться; дым НИКОГДА не делает зону безопасной или проверенной.
function beliefWorldSig(team){
  var bSum = 0;
  for(var bi = 0; bi < bots.length; bi++){
    var bo = bots[bi];
    if(bo && bo.alive && bo.team === team) bSum += ((bi + 1) * 131 + Math.round(bo.x) * 7 + Math.round(bo.y) * 13 + ((bo.blindUntil || 0) > tick ? 3 : 0));
  }
  var foeTeam = team === "CT" ? "T" : "CT";
  var foeN = typeof aliveCount === "function" ? aliveCount(foeTeam) : 0;
  var kvSum = 0, BLs = typeof kvLast === "function" ? kvLast(team) : null;
  if(BLs){
    for(var eid in BLs){
      var lo = BLs[eid];
      if(lo) kvSum = (kvSum * 31 + Math.round(lo.x || 0) * 3 + Math.round(lo.y || 0) * 5 + (lo.tick || 0)) | 0;
    }
  }
  var sigLen = (teamIntel && teamIntel[team] && teamIntel[team].sig) ? teamIntel[team].sig.length : 0;
  var czLen = 0, czSum = 0, czMap = (typeof CLEARZ !== "undefined" && CLEARZ[team]) ? CLEARZ[team] : null;
  if(czMap){
    for(var zk in czMap){
      czLen++;
      if(czMap[zk] && czMap[zk].tick != null) czSum = (czSum + (czMap[zk].tick | 0)) | 0;
    }
  }
  var bSt = "";
  if(team === "CT"){
    var taCT = typeof teamAgent === "function" ? teamAgent("CT") : null;
    var kCT = taCT && taCT.know;
    bSt = kCT && kCT.planted ? ("planted:" + (kCT.plantSite || "")) : (kCT && kCT.bombPt && !kCT.bombPt.gone ? "seen" : "unplanted");
  } else {
    bSt = (typeof bomb !== "undefined" && bomb) ? bomb.state : "";
  }
  return tick + "|" + matchNum + "|" + roundNum + "|" + smokes.length + "|" + fires.length + "|" + sigLen + "|" + czLen + "|" + czSum + "|" + kvSum + "|" + bSt + "|" + foeN + "|" + bSum;
}
function zoneState(team, zid){
  if(!team || !zid || !BZ || !BZ.idx) return { zid: zid || null, zi: -1, primary: "unknown", flags: { unknown: true, controlled: false, cleared: false, suspected: false, isolated: false, enemy: false, lost: false }, mass: 0, allyCount: 0, smoked: false, reachable: false };
  var zi = BZ.idx[zid];
  if(zi === undefined) return { zid: zid, zi: -1, primary: "unknown", flags: { unknown: true, controlled: false, cleared: false, suspected: false, isolated: false, enemy: false, lost: false }, mass: 0, allyCount: 0, smoked: false, reachable: false };
  var cSig = beliefWorldSig(team);
  var zc = zoneState._c || (zoneState._c = { sig: "", by: {} });
  if(zc.sig !== cSig){ zc.sig = cSig; zc.by = {}; }
  var ck = team + "|" + zid;
  if(zc.by[ck]) return zc.by[ck];
  var c = BZ.cent[zi] || { x: 0, y: 0, z: ZONE_Z[zid] || 0 };
  var cz = c.z != null ? c.z : (ZONE_Z[zid] || 0);
  var BL = kvLast(team), CZ = (typeof CLEARZ !== "undefined" && CLEARZ[team]) ? CLEARZ[team] : {};
  var clrRec = CZ[zid] && CZ[zid].round === roundNum ? CZ[zid] : null;
  var lastClearTick = Math.max(
    clrRec ? clrRec.tick : -1e9,
    (typeof LAST_CLEAR !== "undefined" && LAST_CLEAR[team] && LAST_CLEAR[team][zi] != null) ? LAST_CLEAR[team][zi] : -1e9
  );
  var seeWin = (typeof SITE_SEEN_SEC === "number" ? SITE_SEEN_SEC : 8) * TICK_HZ;
  var clrWin = (typeof CLR_POS_SEC === "number" ? CLR_POS_SEC : 6) * TICK_HZ;

  var zfn = typeof zoneIdAt3 === "function" ? zoneIdAt3 : (typeof zoneIdAt === "function" ? zoneIdAt : null);
  var enemy = false, latestEnemyTick = -1e9;
  for(var eid in BL){
    var lo = BL[eid], eb = teamBot(eid);
    if(!eb || !eb.alive || eb.team === team || !lo) continue;
    if(tick - lo.tick > seeWin) continue;
    var lz = zfn ? zfn(lo.x, lo.y, lo.z) : null;
    if(lz === zid && (!clrRec || clrRec.tick <= lo.tick)){
      enemy = true;
      if(lo.tick > latestEnemyTick) latestEnemyTick = lo.tick;
    }
  }

  var allyCount = 0, allyWatch = false;
  for(var ai = 0; ai < bots.length; ai++){
    var ao = bots[ai];
    if(!ao || !ao.alive || ao.team !== team) continue;
    if(zfn && zfn(ao.x, ao.y, ao.z) === zid) allyCount++;
  }
  if(!enemy && allyCount === 0 && typeof hasVision === "function"){
    var eyeStd = typeof VIS_EYE !== "undefined" ? VIS_EYE.stand : 52;
    for(var wi = 0; wi < bots.length; wi++){
      var wo = bots[wi];
      if(!wo || !wo.alive || wo.team !== team) continue;
      if((wo.blindUntil || 0) <= tick && DM.hypot(wo.x - c.x, wo.y - c.y) < 420){
        var oEz = (typeof visBotZ === "function" ? visBotZ(wo) : (wo.z || 0)) + eyeStd;
        if(hasVision(wo.x, wo.y, c.x, c.y, oEz, cz + 38)){ allyWatch = true; break; }
      }
    }
  }
  var controlled = !enemy && (allyCount > 0 || allyWatch);
  var cleared = !enemy && ((clrRec && tick - clrRec.tick <= clrWin) || (lastClearTick > roundStartTick && tick - lastClearTick <= 6 * TICK_HZ));

  var lastAllyDeath = -1e9;
  var sg = teamIntel && teamIntel[team] && teamIntel[team].sig;
  if(sg){
    for(var si = sg.length - 1; si >= 0; si--){
      var s = sg[si];
      if(tick - s.tick > 18 * TICK_HZ) break;
      if(s.type === "died" && s.x != null && s.y != null){
        var dz = zfn ? zfn(s.x, s.y, s.z) : null;
        if(dz === zid){ lastAllyDeath = s.tick; break; }
      }
    }
  }
  var mass = typeof beliefMass === "function" ? beliefMass(team, [zi]) : 0;
  var reachable = typeof reachPossible === "function" ? reachPossible(team, zi) : true;
  var lostByDeath = lastAllyDeath > roundStartTick && !controlled && lastClearTick <= lastAllyDeath;
  var lostByRecap = lastClearTick > roundStartTick && !controlled && !cleared && (enemy || (reachable && mass >= 0.25));
  var lost = lostByDeath || lostByRecap;

  var smoked = typeof smokeCovered === "function" ? smokeCovered(c.x, c.y, team, cz) : false;
  var fired = typeof inFire === "function" ? inFire(c.x, c.y, cz) : false;
  var isolated = !!(smoked || fired);

  var foeTeam = team === "CT" ? "T" : "CT";
  var foeAlive = typeof aliveCount === "function" ? aliveCount(foeTeam) : 0;
  var suspected = !enemy && foeAlive > 0 && (mass >= 0.18 || (reachable && !controlled && !cleared && (tick - lastClearTick > 8 * TICK_HZ)));
  var unknown = !controlled && !cleared && !enemy && !lost && !suspected;

  var primary = enemy ? "enemy" : lost ? "lost" : controlled ? "controlled" : cleared ? "cleared" : suspected ? "suspected" : isolated ? "isolated" : "unknown";
  return (zc.by[ck] = {
    zid: zid, zi: zi, primary: primary,
    flags: { unknown: unknown, controlled: controlled, cleared: cleared, suspected: suspected, isolated: isolated, enemy: enemy, lost: lost },
    mass: +mass.toFixed(3), allyCount: allyCount, smoked: smoked, reachable: reachable
  });
}
function zoneStates(team){
  var out = {};
  if(!BZ || !BZ.ids) return out;
  for(var i = 0; i < BZ.ids.length; i++) out[BZ.ids[i]] = zoneState(team, BZ.ids[i]);
  return out;
}

// (v654 Фаза E, Раздел 12) Динамическая модель гипотез о намерениях противника (FoW-легально)
function threatIntentHypotheses(team){
  var res = { defendBomb: 0, hunt: 0, flank: 0, hold: 0.25, save: 0, topIntent: "hold" };
  if(!team || !BZ || !BZ.ids || !BZ.ids.length) return res;
  var savingSelf = typeof teamSaving === "function" ? teamSaving(team) : false;
  var hSig = beliefWorldSig(team) + "|" + (savingSelf ? 1 : 0);
  var hc = threatIntentHypotheses._c || (threatIntentHypotheses._c = { sig: "", by: {} });
  if(hc.sig !== hSig){ hc.sig = hSig; hc.by = {}; }
  if(hc.by[team]) return hc.by[team];
  var foe = team === "CT" ? "T" : "CT";
  var allyAlive = typeof aliveCount === "function" ? aliveCount(team) : 0;
  var foeAlive = typeof aliveCount === "function" ? aliveCount(foe) : 0;
  if(!foeAlive) return (hc.by[team] = res);
  var BL = kvLast(team), seeWin = (typeof SITE_SEEN_SEC === "number" ? SITE_SEEN_SEC : 8) * TICK_HZ;
  var freshList = [];
  for(var eid in BL){
    var lo = BL[eid], eb = teamBot(eid);
    if(!eb || !eb.alive || eb.team !== foe || !lo || tick - lo.tick > seeWin) continue;
    freshList.push({ id: eid, lo: lo });
  }
  var planted = typeof bomb !== "undefined" && bomb && bomb.state === "planted";
  var allies = bots.filter(function(o){ return o && o.alive && o.team === team; });
  var bp = planted ? (team === "CT" ? (typeof ctBombPos === "function" ? ctBombPos() : null) : (allies[0] && typeof bombKnownFor === "function" ? bombKnownFor(allies[0]) : null)) : null;

  // 1. Защита бомбы (актуально для CT после планта)
  if(planted && team === "CT" && bp){
    var nearBombFoe = freshList.filter(function(f){ return DM.hypot(f.lo.x - bp.x, f.lo.y - bp.y) < 850; }).length;
    var massSite = (bp.site && BZ.siteNear && BZ.siteNear[bp.site] && typeof beliefMass === "function") ? beliefMass("CT", BZ.siteNear[bp.site]) : 0;
    res.defendBomb = Math.min(1, nearBombFoe * 0.35 + massSite * 0.25);
  }

  // 2. Охота противника (противник в большинстве или наши сейвят, а враги активны вдали от бомбы рядом с нашими)
  var huntSig = 0;
  if(allyAlive < foeAlive || savingSelf){
    var farFromBombNearAlly = 0;
    freshList.forEach(function(f){
      var dBomb = bp ? DM.hypot(f.lo.x - bp.x, f.lo.y - bp.y) : 700;
      var dAlly = allies.reduce(function(m, a){ return Math.min(m, DM.hypot(f.lo.x - a.x, f.lo.y - a.y)); }, Infinity);
      if(dBomb > 650 && dAlly < 750) farFromBombNearAlly++;
    });
    huntSig += farFromBombNearAlly * 0.35;
    if(savingSelf) huntSig += 0.2;
    if(planted && team === "CT" && typeof bombTimeLeftTicks === "function" && bombTimeLeftTicks() > 14 * TICK_HZ && savingSelf) huntSig += 0.25;
  }
  res.hunt = Math.min(1, huntSig);

  // 3. Обход / фланг (есть неучтённые враги, открытые по REACH и давно не проверявшиеся тыловые/мидовые зоны)
  var unacc = Math.max(0, foeAlive - freshList.length);
  var flankSig = 0;
  if(unacc >= 1){
    var midOpen = 0;
    (BZ.midZ || []).forEach(function(zi){
      if(typeof reachPossible === "function" && reachPossible(team, zi)){
        var lc = (typeof LAST_CLEAR !== "undefined" && LAST_CLEAR[team] && LAST_CLEAR[team][zi] != null) ? LAST_CLEAR[team][zi] : -1e9;
        var st = zoneState(team, BZ.ids[zi]);
        if(st.flags.lost) flankSig += 0.3;
        else if(!st.flags.controlled && tick - lc > 10 * TICK_HZ) midOpen++;
      }
    });
    if(midOpen > 0) flankSig += Math.min(0.45, midOpen * 0.15) + Math.min(0.35, unacc * 0.15);
  }
  res.flank = Math.min(1, flankSig);

  // 4. Сейв противника
  var saveSig = 0;
  if(planted && team === "T" && bp && typeof intelEstimate === "function"){
    var ctNearB = intelEstimate("T", bp.x, bp.y, 1200, 10 * TICK_HZ);
    if(tick - bomb.plantTick > 12 * TICK_HZ && (ctNearB.seen + ctNearB.heard) === 0 && foeAlive < allyAlive) saveSig = 0.75;
    else if(tick - bomb.plantTick > 8 * TICK_HZ && (ctNearB.seen + ctNearB.heard) === 0 && foeAlive < allyAlive) saveSig = 0.4;
  } else if(!planted && team === "CT" && typeof ROUND_TIME_SEC === "number"){
    var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
    if(secLeft < 25 && foeAlive < allyAlive && freshList.length === 0) saveSig = 0.55;
  }
  res.save = Math.min(1, saveSig);

  // 5. Удержание (баланс при отсутствии острых сигналов охоты/фланга/сейва)
  res.hold = Math.max(0.1, Math.min(1, 0.55 - Math.max(res.hunt, res.flank, res.save) * 0.35 + (freshList.length > 0 ? 0.2 : 0)));

  var bestK = "hold", bestV = res.hold;
  ["defendBomb", "hunt", "flank", "save", "hold"].forEach(function(k){
    if(res[k] > bestV){ bestV = res[k]; bestK = k; }
  });
  res.topIntent = bestK;
  return (hc.by[team] = res);
}
function playerMemReset(){
  PLAYER_MEM = {key: null, by: {}};
  zoneState._c = null;
  threatIntentHypotheses._c = null;
}
function playerMemSnapshot(){
  return { key: PLAYER_MEM.key, by: JSON.parse(JSON.stringify(PLAYER_MEM.by || {})) };
}
function playerMemRestore(snap){
  if(!snap || typeof snap !== "object"){ PLAYER_MEM = {key: null, by: {}}; return; }
  PLAYER_MEM = { key: snap.key != null ? snap.key : null, by: JSON.parse(JSON.stringify(snap.by || {})) };
}
// (AUD-011) Единый фасад запросов знаний с согласованными окнами и 3D-зонами
var KNOW_POLICY = { freshSeeSec: 8, clearSec: 6, beliefFreshSec: 10, massMin: 0.35, threatMaxAgeSec: 4 };
var KnowledgeQuery = {
  policy: KNOW_POLICY,
  zone: function(team, zid){ return zoneState(team, zid); },
  zones: function(team){ return zoneStates(team); },
  area: function(team, x, y, r, opts){
    opts = opts || {};
    var win = opts.windowTicks != null ? opts.windowTicks : KNOW_POLICY.freshSeeSec * TICK_HZ;
    return intelEstimate(team, x, y, r, win, opts.z);
  },
  site: function(team, siteKey){
    var sa = typeof siteAssess === "function" ? siteAssess(team, siteKey) : null;
    var bc = (typeof BZ !== "undefined" && BZ.siteNear && BZ.siteNear[siteKey]) ? beliefCount(team, BZ.siteNear[siteKey]) : 0;
    var S = typeof SITES !== "undefined" && SITES ? SITES[siteKey] : null;
    var est = S ? intelEstimate(team, S.x, S.y, 420, KNOW_POLICY.freshSeeSec * TICK_HZ, S.z) : {n:0, seen:0, heard:0, conf:0, last:-1};
    var zSite = S && typeof zoneIdAt3 === "function" ? zoneIdAt3(S.x, S.y, S.z) : null;
    var zSt = zSite ? zoneState(team, zSite) : null;
    return Object.assign({}, sa || {unknown:0, near:0, level:"held", confirmed:false, allyTook:false, smokedApproaches:0, enemySmokedApproaches:0, siteSafeToPlant:false}, {
      beliefCount: +bc.toFixed(3),
      estimate: est,
      siteZoneState: zSt
    });
  },
  setup: function(team){ return typeof knowSetupRead === "function" ? knowSetupRead(team) : null; },
  threats: function(botOrTeam, opts){ return typeof threatKnownEnemies === "function" ? threatKnownEnemies(botOrTeam, opts) : []; },
  lastKnown: function(team){ return kvLast(team); },
  kills: function(team){ return typeof roundKillEvents === "function" ? roundKillEvents(team) : []; }
};
