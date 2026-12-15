// [хозяева: cornerLook, prePeekTick] куда смотреть, стоя на посту без свежей инфы: зона, откуда меня могут
// простреливать, с наибольшей вероятностью врага (кэш на 0.25с)
// куда смотреть на "невидимую" точку (звук, где только что был враг, вход
// поста за углом): не сквозь стену прямо на неё, а на ближайший видимый угол,
// из-за которого оттуда выйдут — видимую точку её зоны или соседних зон,
// ближайшую к самой точке
// линия взгляда упирается в смок — смотреть на его ближний край (оттуда из дыма
// выйдут), а не на угол за дымом
function smokeEdge(o, p, oz, pz){
  if(!smokes || !smokes.length || !o || !p) return null;
  var oFloor = oz != null ? oz : visBotZ(o);
  var ez1 = oFloor + (o.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var pfz = pz != null ? pz : visFloorAt(p.x, p.y, oFloor);
  var ez2 = pfz + (p.aimHeight != null ? p.aimHeight : VIS_EYE.stand);
  var hit = typeof smokeRayHit === "function" ? smokeRayHit(o.x, o.y, ez1, p.x, p.y, ez2, 0.95, true) : null;
  if(!hit) return null;
  var hz = hit.s && hit.s.z != null ? hit.s.z : pfz;
  if(typeof hasLOS === "function" && !hasLOS(o.x, o.y, hit.x, hit.y, oFloor, hz)) return null;
  return {x: hit.x, y: hit.y, z: hz};
}
// свой на линии взгляда (ближе точки) или стоит у самой точки взгляда
// (v413, Б5д-3 / М153, владелец 25.10) на бегу свой впереди, бегущий туда же, — не помеха взгляду: смотрим мимо него по ходу (выход T Mirage:
// колонна к T Ramp — у каждого свой «на линии», взгляд уводился в сторону в ~половине тиков). «Бежит» — как в lookArbiter (> 60·SPD_K),
// «туда же» — ходы в пределах 60° (cos > 0,5 — проектное число)
function lookOnMate(b, p){
  if(b && b.post && /^(probePair|tradeR)/.test(String(b.post.tag)) && b.post.look &&
     _angOff(DM.atan2(p.y-b.y, p.x-b.x), DM.atan2(b.post.look.y-b.y, b.post.look.x-b.x)) < 0.9) return false;
  var dp = DM.hypot(p.x-b.x, p.y-b.y), ap = DM.atan2(p.y-b.y, p.x-b.x);
  var run = b.curSpeed > 60*SPD_K && b.heading !== undefined, zf;
  return bots.some(function(o){ if(o === b || !o.alive || o.team !== b.team) return false;
    // (отметка владельца 18.11, м1 р2: «игрок 5 не учитывает андер») свой у точки — только на её этаже; на линии — на её или моём (mateOnLevel, look) (mateOnLevel, look)
    if(zf === undefined) zf = lookPtFloor(b, p); var atP = mateOnLevel(o, zf), onL = atP || mateOnLevel(o, b.z);
    if(run && o.curSpeed > 60*SPD_K && o.heading !== undefined && DM.cos(o.heading - b.heading) > 0.5) return false;
    var dm = DM.hypot(o.x-b.x, o.y-b.y); if(dm < 20) return false;
    var off = Math.abs(DM.wrapPi(DM.atan2(o.y-b.y, o.x-b.x)-ap));
    // свой ближе точки на той же линии (смотрит ему в спину) или стоит у самой
    // точки и смотрит туда же (держит этот угол сам)
    return (onL && off < 0.2 && dm < dp + 40 && dm > 60) || (atP && DM.hypot(o.x-p.x, o.y-p.y) < 90 && dm < dp + 150); });
}
// открытое направление: видимые точки своей и соседних зон (как проходы для
// сейва), не перекрытые своими; лучше — где враг может быть и ближе к углу поста
// (v413, Б5д-3 / М153, владелец 25.10: T к T Ramp смотрели на Palace Entry под 100–146° и держали это 1,4 с) свой тыл (isRearZone — как
// у lookCands) не берётся; на ходу — ничего за спиной (> 1,5 рад от хода, как сказал владелец), запомненная точка на ходу проверяется
// заново; впереди всё закрыто своими — null: смотрит по ходу движения
// (v417, М153, скрин владельца: NiKo, опорник A, м1 р1 1:49 — стоял на посту, мимо прошёл CT2, взгляд ушёл «на CT» назад: точка в своей
// же зоне, isRearZone её не отсекает, а «не за спину» было только на ходу) стоя на посту — то же правило от угла поста: ничего дальше 1,5 рад
function openDirLook(b){
  var moving = b.curSpeed > 60*SPD_K && b.heading !== undefined;
  var postA = b.post && b.post.look ? DM.atan2(b.post.look.y-b.y, b.post.look.x-b.x) : null;
  // Если свой ненадолго перекрыл обзор, ищем открытое направление
  // рядом с текущим взглядом. Угол поста остаётся частью оценки.
  var refA = moving ? lookHeading(b) : (b.facing ?? postA);
  // (v448, док владельца 28.10 №4: «перебивает взгляд у игрока 1» — м1 т1768: на развороте взял «открытое» на T Spawn в 1,27 рад от бега,
  // через 0,1 с бег выпрямился, а взгляд остался за спиной сбоку) на бегу «впереди» — в 0,9 рад от направления бега (как у взгляда про
  // на ходу, 270), стоя — в 1,5 рад от текущего взгляда
  var aheadMax = moving ? 0.9 : 1.5;
  var ahead = function(q){ return refA === null || _angOff(DM.atan2(q.y-b.y, q.x-b.x), refA) <= aheadMax; };
  if(b._odl && tick - b._odl.t < 90 && b._odl.post === (b.post && b.post.id) && (!b._odl.p || ahead(b._odl.p))) return b._odl.p;
  var zi = bzOf(b.x, b.y), cands = [], seen = {};
  var addZ = function(j){ if(j < 0 || seen[j]) return; seen[j] = 1;
    if(zi >= 0 && j !== zi && isRearZone(b.team, zi, j, b)) return;
    (ZONE_SAMPLES[BZ.ids[j]] || (BZ.cent[j] ? [BZ.cent[j]] : [])).forEach(function(q){ var d = DM.hypot(q.x-b.x, q.y-b.y);
      if(d < 120 || d > 900 || !ahead(q) || !hasLOS(b.x, b.y, q.x, q.y, b.z) || lookOnMate(b, q)) return;
      var sc = beliefZoneKnownB(b, j) + (reachPossible(b.team, j) ? 0.35 : 0) + d/3000;
      if(postA !== null){ var off = Math.abs(DM.wrapPi(DM.atan2(q.y-b.y, q.x-b.x)-postA)); sc += 0.15*DM.cos(off); }
      cands.push({p:q, sc:sc}); }); };
  if(zi >= 0){ addZ(zi); (BZ.nbr[zi]||[]).forEach(function(j){ addZ(j); (BZ.nbr[j]||[]).forEach(addZ); }); }
  cands.sort(function(a, c){ return c.sc - a.sc; });
  // (v381) лучшее открытое направление, без чередования двух лучших раз в ~3 с: по замеру v381 чередование добавляло метаний взгляда
  var pick = cands.length ? cands[0].p : null;
  b._odl = {t:tick, p:pick, post: b.post && b.post.id};
  return pick;
}
// держит установленный угол (hold-пост с назначенным взглядом) — далёкая и
// не связанная с этим направлением инфа (звук/колл/ЛИП) его не отвлекает:
// иначе бросал угол ради того, что всё равно за стеной и никак не влияет
function holdRelevant(b, pt){
  if(!(b.atPost && b.post && b.post.hold && b.post.look)) return true;
  if(DM.hypot(pt.x-b.x, pt.y-b.y) <= 550) return true;
  var wantA = DM.atan2(b.post.look.y-b.y, b.post.look.x-b.x), srcA = DM.atan2(pt.y-b.y, pt.x-b.x);
  return Math.abs(DM.wrapPi(srcA-wantA)) <= 1.15;
}
// ================= ПИКИ ДО КОНТАКТА (v135) =================
// Угол впереди по пути: последняя видимая точка пути, за которой путь уходит
// из видимости. Оттуда и выйдет враг — туда прицел (ближний угол первым), а
// последние метры до него — шагом и медленнее ("режем угол по кусочку").
function _refineEdge3D(b, a, c){
  var az = a.z != null ? a.z : (b ? b.z : null), cz = c.z != null ? c.z : az;
  var lo = 0, hi = 1;
  for(var it = 0; it < 5; it++){
    var m = (lo + hi)*0.5, mx = a.x + (c.x - a.x)*m, my = a.y + (c.y - a.y)*m;
    var mz = az != null && cz != null ? az + (cz - az)*m : az;
    if(hasLOS(b.x, b.y, mx, my, b.z, mz)) lo = m; else hi = m;
  }
  var rz = az != null && cz != null ? az + (cz - az)*lo : az;
  return {x: a.x + (c.x - a.x)*lo, y: a.y + (c.y - a.y)*lo, z: rz};
}
function aheadCorner(b){
  if(!b.path || !b.path.length || b.pathIdx >= b.path.length) return null;
  var prev = {x:b.x, y:b.y, z:b.z}, acc = 0;
  for(var i=b.pathIdx; i<b.path.length && i < b.pathIdx+8; i++){
    var q = {x:b.path[i][0], y:b.path[i][1], z:b.path[i][2]}; acc += DM.hypot(q.x-prev.x, q.y-prev.y);
    if(acc > 420) return null;
    if(!hasLOS(b.x, b.y, q.x, q.y, b.z, q.z)){
      var vis = i > b.pathIdx ? _refineEdge3D(b, prev, q) : null;
      if(!vis || DM.hypot(vis.x-b.x, vis.y-b.y) < 36) return null;
      return {pt:vis, beyond:q, dist:DM.hypot(vis.x-b.x, vis.y-b.y)};
    }
    prev = q;
  }
  return null;
}
function pieSlowAllowed(b){
  // режут углы и выбирают пик с паузой заранее — когда есть время: T до выхода, охота,
  // пробы, лёрк, ранние пики CT, CT без колла. Ротации, выход T, ретейк —
  // бегом и с командой, как у про (там решает скорость и гранаты)
  var tag = (b.post && b.post.tag) || "", tt = teamTac.T, ct = teamTac.CT;
  if(bomb && bomb.state === "planted"){
    var BKp = bombKnownFor(b);
    if(b.team === "T" && ((typeof tDefuseKnow === "function" && tDefuseKnow([b]).on) || (BKp && aliveCount("T") === 1 && DM.hypot(b.baseX - BKp.x, b.baseY - BKp.y) > 420))) return false;
  }
  if(taskProp(tag, "pieCareful")) return true;
  if(bomb && bomb.state === "planted") return false;
  if(b.team === "T") return !!(tt && tt.phase === "setup");
  return !(ct && (ct.call || (ct.rot && ct.rot[b.id]))) && !/^(rotate|gather|stack|anchor2)/.test(tag);
}
function pieAllowed(b){
  // пре-эйм ближайшего опасного слепого угла по пути — всегда в движении (в т. ч. на ретейке/постпланте/выходе),
  // без торможения и пауз из pieSlowAllowed
  return !!(b.path && b.path.length && b.pathIdx < b.path.length);
}
function pieBusy(b){
  return !b.alive || !pieAllowed(b) || b.state !== "patrol" || b._sawEnemy || b.planting || b.defusing || b.holding || b.atPost ||
    (b.throwUntil && tick < b.throwUntil) ||
    (b.post && taskProp(b.post.tag, "pieBusy")) ||
    (bomb && bomb.state === "carried" && bomb.carrier === b && (ROUND_TIME_SEC - (simTime - roundStartTime)) < 30);
}
function prePeekTick(b){
  if(pieBusy(b)){ b._pie = null; if(b._sawEnemy && typeof intentConstraintClear === "function") intentConstraintClear(b, "prePeekWait"); return; }
  var stalePie = b._pie && (DM.hypot(b._pie.pt.x - b.x, b._pie.pt.y - b.y) < 40 || !lookVisible(b, b._pie.pt));
  if(stalePie || !b._pie || tick % 8 === (b.id.charCodeAt(1) % 8)){
    var C = aheadCorner(b);
    if(C){
      var zB = bzOf(C.beyond.x, C.beyond.y);
      // за углом враг может быть (по таймингу/инфе) и там не стоит свой
      var open = zB >= 0 && reachPossible(b.team, zB) &&
        !bots.some(function(o){ return o !== b && o.alive && o.team === b.team && DM.hypot(o.x-C.beyond.x, o.y-C.beyond.y) < 160; });
      C.danger = open ? (beliefZoneKnownB(b, zB) + 0.1) : 0;
      C.slice = pieSlowAllowed(b) && open && C.dist < 110;
      C.t = tick; b._pie = C;
      if(pieSlowAllowed(b) && open && C.dist < 150) prePeekDecide(b, C, zB);
    } else b._pie = null;
  }
  // ждёт (флешку/тиммейта/паузу) — но не дольше, и тиммейт подошёл — выходят
  if(typeof intentConstraintHas === "function" && intentConstraintHas(b, "prePeekWait") && b._ppMate){
    var m = b._ppMate; if(!m.alive || DM.hypot(m.x-b.x, m.y-b.y) < 110) intentConstraintClear(b, "prePeekWait");
  }
}
// решение, КАК брать угол, — до контакта, один раз на угол
function prePeekDecide(b, C, zB){
  var key = Math.round(C.pt.x/60)+","+Math.round(C.pt.y/60);
  var PD = b._ppDone || (b._ppDone = {}); if(PD.round !== roundNum){ PD = b._ppDone = {round:roundNum}; }
  if(PD[key]) return; PD[key] = 1;
  // инфа, что угол держат: свежая точка врага за углом или высокая вероятность
  var L = kvLast(b.team), holder = null;
  for(var e in L){ var q = L[e]; if(tick - q.tick < 8*TICK_HZ && DM.hypot(q.x-C.beyond.x, q.y-C.beyond.y) < 450){ holder = q; break; } }
  // (10) в прошлых раундах CT пикнули отсюда агрессивно — считаем, что угол держат
  if(!holder && b.team === "T"){ var ag = rmemRecent(RMEM.aggro, 2).filter(function(e){ return DM.hypot(e.x-C.beyond.x, e.y-C.beyond.y) < 380; })[0];
    if(ag){ holder = {x:ag.x, y:ag.y, tick:tick}; if(!b._agV || b._agV !== roundNum){ b._agV = roundNum; logEvent(b.id+": в прошлом раунде отсюда пикнули ("+ag.id+", "+calloutName(ag.x, ag.y)+") — беру угол аккуратно"); } } }
  var info = !!holder || beliefZoneKnownB(b, zB) >= 0.45;
  var heardMe = b._noisyT && tick - b._noisyT < 3*TICK_HZ;       // (4) он меня, скорее всего, слышал
  var repeek = knowAvoidPeekNear(b, C.beyond);
  var tt = teamTac.T, execEntry = b.team === "T" && tt && tt.phase === "execute" && b.tRole === "entry";
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  var mates = bots.filter(function(o){ return o !== b && o.alive && o.team === b.team && nearP(o.x, o.y, o.z, b.x, b.y, b.z, TRADE_R) && !o._sawEnemy; });
  // (3) один угол за раз: из-за угла видно два опасных направления — второе
  // отдаём тиммейту (смотрит туда) или закрываем флешкой
  var dirs = [], zs = {};
  // (v136) раньше — только центры зон и вероятность ≥0.12: центры из-за угла
  // почти никогда не видны, и механика не срабатывала. Теперь — любые видимые
  // точки зоны (и соседей соседей), враг там может быть по таймингу
  var addD = function(j){ if(j < 0 || zs[j] || !reachPossible(b.team, j)) return; zs[j] = 1;
    var bj = beliefZoneKnownB(b, j); if(bj < 0.04) return;
    var smp = ZONE_SAMPLES[BZ.ids[j]] || (BZ.cent[j] ? [BZ.cent[j]] : []), bestQ = null, bdq = Infinity;
    smp.forEach(function(q){ var dq = DM.hypot(q.x-C.beyond.x, q.y-C.beyond.y); var bz0 = C.beyond.z != null ? C.beyond.z : visFloorAt(C.beyond.x, C.beyond.y, b.z); if(dq > 60 && dq < 900 && dq < bdq && hasLOS(C.beyond.x, C.beyond.y, q.x, q.y, bz0, q.z != null ? q.z : visFloorAt(q.x, q.y, bz0))){ bdq = dq; bestQ = q; } });
    if(bestQ) dirs.push({pt:bestQ, a:DM.atan2(bestQ.y-C.beyond.y, bestQ.x-C.beyond.x), w:bj, d:bdq}); };
  addD(zB); (BZ.nbr[zB]||[]).forEach(function(j){ addD(j); (BZ.nbr[j]||[]).forEach(addD); });
  dirs.sort(function(a, c){ return a.d - c.d; });
  var second = dirs.slice(1).filter(function(x){ return Math.abs(DM.wrapPi(x.a-dirs[0].a)) > 0.9; })[0];
  if(second){
    var cm = mates[0];
    if(cm){ cm._coverDir = {pt:second.pt, until: tick + 4*TICK_HZ}; voiceLog(b.team, "cov"+b.id+key, b.id, "беру "+calloutName(dirs[0].pt.x, dirs[0].pt.y)+", "+cm.id+" — смотри "+calloutName(second.pt.x, second.pt.y)); }
    else if(b.nades && b.nades.flash > 1 && !b.nadeTask && intentProposeNade(b, "flash", second.pt, "закрыть второй угол", {now:true, range:700}).ok) {}
  }
  if(!info && !heardMe && !repeek) return;
  // (2) угол держат — прямо не выходим
  // (флешка себе) раньше рвалась в точке за углом — там, куда держащий не
  // смотрит (или вообще не видит): из 13 флешек слепила одна. Поп-флешка
  // должна хлопнуть у него перед глазами: на линии "держащий → край угла"
  var hPos = holder ? {x:holder.x, y:holder.y} : null;
  if(!hPos){ var bz0 = -1, bv0 = 0; [zB].concat(BZ.nbr[zB]||[]).forEach(function(j){ var v = beliefZoneKnownB(b, j); if(v > bv0 && BZ.cent[j]){ bv0 = v; bz0 = j; } }); if(bz0 >= 0) hPos = BZ.cent[bz0]; }
  var popPt = C.beyond, bestPop = null, bestPopSc = -Infinity;
  if(hPos){ var fr = [0.35, 0.5, 0.22, 0.65];
    for(var fi=0; fi<fr.length; fi++){ var P = {x: C.pt.x + (hPos.x-C.pt.x)*fr[fi], y: C.pt.y + (hPos.y-C.pt.y)*fr[fi]};
      if(insideSolidWall(P.x, P.y) || !hasVision(hPos.x, hPos.y, P.x, P.y) || DM.hypot(P.x-hPos.x, P.y-hPos.y) <= 90) continue;
      // (D4, E3) Модель ослепляемых: выбираем точку хлопка, которая слепит позицию врага и минимально рискует ослепить своих
      var riskP = typeof flashTeammateRisk === "function" ? flashTeammateRisk(b, P, 96) : {risk:0, severe:false};
      var scP = (riskP.severe ? -5 : 1 - riskP.risk) - Math.abs(fr[fi] - 0.35) * 0.2;
      if(scP > bestPopSc){ bestPopSc = scP; bestPop = P; }
    }
    if(bestPop) popPt = bestPop;
  }
  var popRisk = typeof flashTeammateRisk === "function" ? flashTeammateRisk(b, popPt, 96) : {risk:0, severe:false};
  if(holder && !popRisk.severe){ var whyM = "флешу под пик "+b.id+" ("+calloutName(C.beyond.x, C.beyond.y)+")", fm = nadeAskFlash(b, popPt, whyM);
    if(fm){ b._ppMate = null;
      if(!b._ppV || tick - b._ppV > 6*TICK_HZ){ b._ppV = tick; logEvent(b.id+": угол держат — "+fm.id+" флешит мне, выхожу под хлопок"); }
      return; } }
  if(b.nades && b.nades.flash > 0 && !b.nadeTask && b._ppFlashR !== roundNum && holder && !popRisk.severe){
    var ppVLog = !b._ppV || tick - b._ppV > 6*TICK_HZ;
    if(intentProposeNade(b, "flash", popPt, "флешу себе под пик", {
      now: true, range: 700,
      acceptAction: {
        ppFlash: { round: roundNum, until: tick + 40 },
        ppV: ppVLog ? tick : undefined,
        logTxt: ppVLog ? (b.id+": угол держат — флешу себе и выхожу") : undefined
      }
    }).ok) return;
  }
  if(!execEntry && mates.length && secLeft > 25){
    if(typeof intentConstraintSet === "function") intentConstraintSet(b, "prePeekWait", tick + Math.round(2.5*TICK_HZ), { why: "mate" }); b._ppMate = mates[0];
    if(!b._ppV || tick - b._ppV > 6*TICK_HZ){ b._ppV = tick; logEvent(b.id+": угол держат — жду "+mates[0].id+", выходим вдвоём"); }
    return;
  }
  // один и без флешки: если меня слышали/уже пикал сюда — сначала пауза
  if((heardMe || repeek) && !execEntry && secLeft > 25){
    if(typeof intentConstraintSet === "function") intentConstraintSet(b, "prePeekWait", tick + Math.round(2*TICK_HZ), { why: "pause" }); b._ppMate = null;
    if(!b._ppV || tick - b._ppV > 6*TICK_HZ){ b._ppV = tick; logEvent(b.id+": "+(repeek ? "сюда уже пикал" : "меня, похоже, слышали")+" — не выхожу сразу, выгляну после паузы"); }
  }
}
// (5) засветился/ранен без фрага: контакт закончился, враги рядом живы —
// позиция известна, уходит глубже (как после фрага)
function exposedShiftTick(b){
  if(!b.alive || b._sawEnemy || !b.atPost || !b.post || !b.post.hold) return;
  var li = b.lastIntel; if(!li || li.src || tick - li.tick < 24 || tick - li.tick > 90) return;
  // (v518a -> v653 DEF-C07) ранен или обстрелян: если не сработал hurtReactTick (или игрок на hold-посту), позиция известна — отходит глубже
  var hurt = !!(b._hurtT && tick - b._hurtT < 4*TICK_HZ && b._hurtDone !== b._hurtT);
  var shot = !!(b._shotAtT && tick - b._shotAtT < 3*TICK_HZ && b._hurtDone !== b._shotAtT);
  if(!hurt && !shot) return;
  if(b._esT && tick - b._esT < 6*TICK_HZ) return; b._esT = tick;
  var foe = b.team === "CT" ? "T" : "CT";
  if(aliveCount(foe) === 0) return;
  shiftHold(b, {x:li.x, y:li.y}, null, hurt ? "ранили, позиция известна" : "по мне стреляли, позиция известна");
}
// (v163) где враг из точки q выйдет на линию бота: идём по его пути к боту,
// первая точка, которую бот видит (не ближе 50px). Нет такой — null
// (v442, док владельца 27.10: «падает FPS»; отметка р7 — на тике решений 40–73 пути, почти все отсюда) кэш — на все точки q, пока бот в той же
// клетке 16 ед. (раньше одна запись: варианты взгляда перебирают несколько q подряд, и каждая выталкивала прошлую). Ответ тот же
function appearFrom(b, q){
  var bz = b.z != null ? Math.round(b.z/32) : "n", qz = q.z != null ? Math.round(q.z/32) : "n";
  var pk = Math.round(b.x/16)+","+Math.round(b.y/16)+","+bz, k = Math.round(q.x/40)+","+Math.round(q.y/40)+","+qz;
  if(b._apfP !== pk){ b._apfP = pk; b._apfC = {}; }
  if(k in b._apfC) return b._apfC[k];
  var v = appearFromCalc(b, q); b._apfC[k] = v; return v;
}
function appearFromCalc(b, q){
  var qz = q.z != null ? q.z : null, bz = b.z != null ? b.z : null;
  var wp = buildWaypointPath(q.x, q.y, qz, b.x, b.y, bz); if(!wp || !wp.length) return null;
  var prev = {x:q.x, y:q.y, z:qz != null ? qz : wp[0][2]};
  for(var i=0;i<wp.length;i++){
    var p = {x:wp[i][0], y:wp[i][1], z:wp[i][2]};
    if(hasLOS(b.x, b.y, p.x, p.y, b.z, p.z)){
      // уточняем на отрезке prev→p: первая видимая точка с сохранением высоты
      var lo = 0, hi = 1;
      for(var it=0; it<6; it++){
        var m = (lo+hi)/2, mp = {x:prev.x+(p.x-prev.x)*m, y:prev.y+(p.y-prev.y)*m, z:(prev.z!=null&&p.z!=null)?prev.z+(p.z-prev.z)*m:p.z};
        if(hasLOS(b.x, b.y, mp.x, mp.y, b.z, mp.z)) hi = m; else lo = m;
      }
      var rz = (prev.z!=null && p.z!=null) ? prev.z+(p.z-prev.z)*hi : p.z;
      var r = {x:prev.x+(p.x-prev.x)*hi, y:prev.y+(p.y-prev.y)*hi, z:rz};
      if(DM.hypot(r.x-b.x, r.y-b.y) < 50) return null;
      return r;
    }
    prev = p;
  }
  return null;
}
function flatWallAhead(b, a, R){
  var dx = DM.cos(a), dy = DM.sin(a), r3 = Math.min(R, 72);
  if(typeof m3 === "function" && m3()){
    var ez = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
    if(visLine(b.x, b.y, ez, b.x + dx*r3, b.y + dy*r3, ez, false)) return false;
    var openL = visLine(b.x, b.y, ez, b.x + DM.cos(a - 0.16)*120, b.y + DM.sin(a - 0.16)*120, ez, false);
    var openR = visLine(b.x, b.y, ez, b.x + DM.cos(a + 0.16)*120, b.y + DM.sin(a + 0.16)*120, ez, false);
    return !(openL || openR);
  }
  var best = null;
  for(var i=0;i<MANUAL_WALLS.length;i++){ var w = MANUAL_WALLS[i];
    if(Math.max(w[0],w[2]) < b.x-R || Math.min(w[0],w[2]) > b.x+R || Math.max(w[1],w[3]) < b.y-R || Math.min(w[1],w[3]) > b.y+R) continue;
    var sx = w[2]-w[0], sy = w[3]-w[1], den = dx*sy - dy*sx; if(Math.abs(den) < 1e-9) continue;
    var qx = w[0]-b.x, qy = w[1]-b.y, t = (qx*sy - qy*sx)/den, u = (qx*dy - qy*dx)/den;
    if(t > 0 && t < R && u >= 0 && u <= 1 && (!best || t < best.t)) best = {t:t, e:Math.min(u, 1-u)*DM.hypot(sx, sy)};
  }
  return !!(best && best.e > 10);
}
function openDirNear(b, a){
  var zB = Math.round((b.z||0)/32), cB = b.crouching ? 1 : 0;
  var k = Math.round(a*20)+"|"+Math.round(b.x/10)+","+Math.round(b.y/10)+"|"+zB+","+cB;
  if(b._odK === k) return b._odV;
  b._odK = k; b._odV = null;
  var ez = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var postA = (!b.curSpeed || b.curSpeed < 40) && b.atPost && b.post && b.post.look ? DM.atan2(b.post.look.y - b.y, b.post.look.x - b.x) : null;
  var bestA = null, bestSc = -Infinity;
  var scanFan = function(st0, st1){
    for(var st=st0; st<=st1; st++) for(var sg=-1; sg<=1; sg+=2){
      var an = a + sg*st*0.1745;
      if(postA !== null && _angOff(an, postA) > 1.45) continue;
      if(!visLine(b.x, b.y, ez, b.x+DM.cos(an)*110, b.y+DM.sin(an)*110, ez, false)) continue;
      var deep = visLine(b.x, b.y, ez, b.x+DM.cos(an)*170, b.y+DM.sin(an)*170, ez, false) ? 1 : 0;
      var sc = deep * 2 - st * 0.25 + (postA !== null ? 0.4 * DM.cos(_angOff(an, postA)) : 0);
      if(sc > bestSc){ bestSc = sc; bestA = an; }
    }
  };
  scanFan(1, 6);
  if(bestA === null) scanFan(7, 10);
  if(bestA !== null){
    b._odV = {x:b.x+DM.cos(bestA)*220, y:b.y+DM.sin(bestA)*220, z:b.z};
    return b._odV;
  }
  return null;
}
// (v287, И27, владелец 14.10: раунд 9, игрок 9 в Dark смотрел в Cave, а magixx — в Lamp Room в 123 px) «угол по пути» к цели
// не разворачивает от неё: угол дальше 1,3 рад (75°) от прямого направления на цель — смотрим в сторону цели (≤ 220 px).
// Раньше это правило было только у угла поста (v281) — теперь одно место для всех
var CORNER_FIGHT_OFF = 0.35;   // рад (≈ 20°) — проектное число
function cornerLook(b, p, from){
  var r = cornerLook0(b, p, from);
  if(!r || !p || !b) return r;
  var aDir = DM.atan2(p.y-b.y, p.x-b.x);
  // (v568, отметка владельца м3 р1 47 с, CT1: «постреляли, ушёл в укрытие и смотрит вообще не туда, откуда стреляли») в перестрелке (идёт цикл
  // боя _fc) враг выйдет на ту же линию, через которую стреляли, а не из прохода по пути пешком: угол по пути дальше CORNER_FIGHT_OFF от
  // направления на врага — смотреть на врага (держать свою линию). Вне боя — как было (1,3 рад)
  if(DM.hypot(r.x-b.x, r.y-b.y) > 1 && _angOff(DM.atan2(r.y-b.y, r.x-b.x), aDir) > (b._fc ? CORNER_FIGHT_OFF : 1.3)){
    var dl = Math.min(220, DM.hypot(p.x-b.x, p.y-b.y)); return {x: b.x + DM.cos(aDir)*dl, y: b.y + DM.sin(aDir)*dl}; }
  return r;
}
function cornerLook0(b, p, from){
  if(!p) return p;
  // (этап 3, P2-1) держит позицию и переминается (idle strafe: ±24 px вбок, ±7 вперёд — idleHold в stepTick): угол выбирается
  // от точки, где встал, а не от текущего пикселя. Раньше сдвиг на 6 px переключал «цель видна / не видна» и взгляд прыгал на 30–175°
  var H = b && b._hold;
  var o = from || ((H && H.post === b.post && b.atPost && DM.hypot(b.x-H.ax, b.y-H.ay) <= 26) ? {x: H.ax, y: H.ay, z: b.z} : b);
  var oz = o.z != null ? o.z : (b ? b.z : null), pz = p.z != null ? p.z : null;
  if(smokes.length){ var se = smokeEdge(o, p, oz, pz); if(se) return se; }
  if(hasLOS(o.x, o.y, p.x, p.y, oz, pz)) return p;
  var pk = Math.round(o.x/24)+","+Math.round(o.y/24)+","+(oz!=null?Math.round(oz/32):"n")+"|"+Math.round(p.x/80)+","+Math.round(p.y/80)+","+(pz!=null?Math.round(pz/32):"n");
  // та же позиция наблюдателя и та же цель на том же этаже, прежний угол всё ещё виден — не пересчитываем
  if(b._cornerPK === pk && b._cornerPt && DM.hypot(b._cornerPt.x-o.x, b._cornerPt.y-o.y) > 40 && hasLOS(o.x, o.y, b._cornerPt.x, b._cornerPt.y, oz, b._cornerPt.z)) return b._cornerPt;
  b._cornerPK = pk;
  // угол — место, где путь к цели уходит из видимости (уточнённая кромка угла на реальных этажах)
  var wp = buildWaypointPath(o.x, o.y, oz, p.x, p.y, pz), vis = null, prevQ = null;
  for(var wi=0; wi<wp.length; wi++){
    var q0 = {x:wp[wi][0], y:wp[wi][1], z:wp[wi][2]};
    if(hasLOS(o.x, o.y, q0.x, q0.y, oz, q0.z)){
      if(DM.hypot(q0.x-o.x, q0.y-o.y) > 40) vis = q0;
      prevQ = q0;
    } else {
      if(prevQ){
        var ref = _refineEdge3D({x:o.x, y:o.y, z:oz}, prevQ, q0);
        if(DM.hypot(ref.x-o.x, ref.y-o.y) > 40) vis = ref;
      }
      break;
    }
  }
  if(vis){ b._cornerPt = vis; return vis; }
  var zi = bzOf(p.x, p.y), cand = [];
  var addZ = function(j){ if(j < 0 || j == null) return; (ZONE_SAMPLES[BZ.ids[j]] || [BZ.cent[j]]).forEach(function(q){ cand.push(q); }); };
  addZ(zi); (BZ.nbr[zi]||[]).forEach(addZ);
  var zb = bzOf(o.x, o.y); if(zb >= 0 && zb !== zi) (BZ.nbr[zb]||[]).forEach(function(j){ if(j !== zi) addZ(j); });
  var best = null, bd = Infinity;
  cand.forEach(function(q){
    var dq = DM.hypot(q.x-o.x, q.y-o.y); if(dq < 40) return;
    if(!hasLOS(o.x, o.y, q.x, q.y, oz, q.z)) return;
    var sc = DM.hypot(q.x-p.x, q.y-p.y) + 0.15*dq;
    if(sc < bd){ bd = sc; best = q; }
  });
  b._cornerPt = best || null;   // не нашли видимого угла — не смотреть сквозь стену
  return b._cornerPt;
}
function openLook(b, look){
  var zB = Math.round((b.z||0)/32), cB = b.crouching ? 1 : 0;
  var k = Math.round(look.x/24)+","+Math.round(look.y/24)+"|"+Math.round(b.x/12)+","+Math.round(b.y/12)+"|"+zB+","+cB;
  if(b._olK === k) return b._olV;
  b._olK = k; b._olV = look;
  var a = DM.atan2(look.y-b.y, look.x-b.x), dl = DM.hypot(look.x-b.x, look.y-b.y);
  if(dl < 60) return look;
  var ez = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var free3D = function(an, r){ return visLine(b.x, b.y, ez, b.x + DM.cos(an)*r, b.y + DM.sin(an)*r, ez, false); };
  if(free3D(a, 72) && (free3D(a - 0.14, 52) || free3D(a + 0.14, 52))) return look;
  // Если игрок держит кромку колонны/угла поста или прямое направление в пределах ±14°, оставляем кромку вместо ухода в сторону
  var postA = b.atPost && b.post && b.post.look ? DM.atan2(b.post.look.y-b.y, b.post.look.x-b.x) : null;
  var keepEdge = !!(b._sawEnemy || b._fc || (postA !== null && _angOff(a, postA) <= 0.35));
  if(keepEdge && (free3D(a - 0.24, 100) || free3D(a + 0.24, 100))) return look;
  var bestA = null, bestSc = -Infinity;
  for(var st = 1; st <= 6; st++){
    for(var sg = -1; sg <= 1; sg += 2){
      var an = a + sg*st*0.1745;
      if(postA !== null && _angOff(an, postA) > 1.45) continue;
      if(free3D(an, 110) && (free3D(an - 0.12, 72) || free3D(an + 0.12, 72))){
        var deep = free3D(an, 170) ? 1 : 0;
        var sc = deep * 2 - st * 0.25 + (postA !== null ? 0.4 * DM.cos(_angOff(an, postA)) : 0);
        if(sc > bestSc){ bestSc = sc; bestA = an; }
      }
    }
  }
  if(bestA !== null){
    b._olV = {x:b.x+DM.cos(bestA)*200, y:b.y+DM.sin(bestA)*200, z:b.z};
    return b._olV;
  }
  b._olV = null; return null;   // открытого направления рядом нет — не поворачиваемся в стену
}
function lookPeekRoundReset(b){ if(typeof intentConstraintClear === "function") intentConstraintClear(b, "prePeekWait"); b._pie = null; b._coverDir = null; }

