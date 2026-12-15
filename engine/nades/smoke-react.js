// [хозяева: smokeEnemyPossible, smokeMarkHeDone, smokeSpamTick] =====================================================================
// (v150) РЕАКЦИЯ НА СМОКИ ПО ДЕМКАМ. По 12 про-матчам (1 884 смока):
//  • в 20% смоков противник стреляет сквозь дым, ~3–4 очереди на такой смок;
//  • 13% смоков разгоняют HE;
//  • стоящий, которому смок закрыл обзор, за 4с сдвигается в 28% случаев
//    (без смока — в 14%).
// Раньше боты стреляли в смок только если ТОЧНО там враг (подсматривали
// настоящие позиции) и почти никогда не разгоняли HE. Теперь решение — по тому,
// что бот знает: слышал/видел за дымом, карта вероятностей, смок на входе.
// =====================================================================
var SMK = {
  pMem: 0.8,     // шанс начать прострел, если за дымом только что видел/слышал врага
  pBelief: 0.45, // …если по карте вероятностей там вероятно враг
  pEntry: 0.22,  // …если инфы нет, но смок на входе на сайт (за ним почти всегда кто-то)
  burstsMin: 2, burstsMax: 5, burstGap: 32, bullets: 10,   // (v560, В96, владелец 11.11: «в смок не зажимают, а стреляют очередями») 10 пуль за очередь (было 3) — проектное число
  shiftP: 0.25   // шанс сменить позицию, когда смок закрыл угол, который держал
};
function smkKey(s){ return s.born+"_"+Math.round(s.x); }
function smkActive(s){ return tick - s.born > 40 && s.until - tick > 64; }
// (v271) может ли за дымом быть враг — по тому, что знает команда: по таймингу туда ещё никто не успел
// (REACH), или все живые враги (их число видно на табло) недавно замечены далеко от дыма — стрелять незачем.
// Память о враге за дымом (видел/слышал ≤3 с) тайминг не проверяет — он там был.
var SMK_ENTRY_R = 700;   // (v359) проектное число
function smokeEnemyPossible(b, s, pt, seen){
  var zi = bzOf(pt.x, pt.y);
  if(!seen && zi >= 0 && !reachPossible(b.team, zi) && (BZ.nbr[zi]||[]).every(function(j){ return !reachPossible(b.team, j); })) return false;
  var foe = b.team === "CT" ? "T" : "CT", BL = kvLast(b.team), R = smokeRadiusNow(s), alive = 0, away = 0;
  bots.forEach(function(e){
    if(e.team !== foe || !e.alive) return; alive++;
    var L = BL[e.id]; if(L && tick - L.tick < 4*TICK_HZ && DM.hypot(L.x-s.x, L.y-s.y) > R + 400) away++;
  });
  return alive > away;
}
function smkEvidence(b, s){
  var ev = smkEvidence0(b, s);
  return ev && smokeEnemyPossible(b, s, ev.pt, ev.kind === "mem") ? ev : null;
}
function smkEvidence0(b, s){
  var R = smokeRadiusNow(s), mem = null;
  var cand = [];
  if(b.lastIntel && tick - b.lastIntel.tick < 3*TICK_HZ) cand.push(b.lastIntel);
  if(b.heardSound && b.heardSound.team && b.heardSound.team !== b.team && !hearIsNadeObj(b.heardSound) && b.heardSound.kind !== "nade" && tick - b.heardSound.tick < 3*TICK_HZ) cand.push(b.heardSound);
  var bEz0 = visBotZ(b) + VIS_EYE.stand;
  cand.forEach(function(q){ if(!mem && DM.hypot(q.x-b.x, q.y-b.y) < 800){
    var qEz = (q.z != null ? q.z : visFloorAt(q.x, q.y, b.z)) + VIS_EYE.stand;
    if(typeof smokeSegHit3D === "function" ? smokeSegHit3D(s, R, b.x, b.y, bEz0, q.x, q.y, qEz, false) : segHitsCircle(b.x, b.y, q.x, q.y, s.x, s.y, R)) mem = q;
  } });
  if(mem) return {kind:"mem", pt:{x:mem.x, y:mem.y}};
  var d = DM.hypot(s.x-b.x, s.y-b.y), ux = (s.x-b.x)/d, uy = (s.y-b.y)/d;
  var beyond = {x:s.x + ux*R*1.3, y:s.y + uy*R*1.3};
  if(insideSolidWall(beyond.x, beyond.y)) return null;   // (v321, М18) за дымом стена — там никого
  if(enemyBeyondSmoke(b, s, R)) return {kind:"belief", pt:beyond};
  // (v321, М18) вход на сайт — по данным карты (pos.entries: где T заходят по демкам), а не точка кратчайшего пути
  // (на Mirage вход на B по нему — E Box, и простреливали дым там, где врага быть не может)
  var entry = ["A","B"].some(function(k){ var g = GEO[k];
    var tE = (POS[k] && POS[k].entries && POS[k].entries.length) ? entryPts(k) : [g.tEntry];
    return tE.some(function(p){ return DM.hypot(s.x-p.x, s.y-p.y) < 220; }) || DM.hypot(s.x-g.ctEntry.x, s.y-g.ctEntry.y) < 220; });
  // (v359, владелец: «боты до сих пор стреляют в смоки, за которыми нет врагов») смок у входа — повод стрелять, только если команда
  // сейчас ждёт врага у этого входа: свежий звук / колл / видели в SMK_ENTRY_R ед. от смока за 6 с или колл «выход» на этот сайт.
  // Раньше смок у входа простреливали всегда, даже когда все враги были на другой стороне карты
  if(entry){
    var sigE = (teamIntel[b.team].sig || []).some(function(g){ return tick - g.tick <= 6*TICK_HZ && (g.type === "spotted" || g.type === "sound") && !sigFoeDead(g) && DM.hypot(g.x-s.x, g.y-s.y) < SMK_ENTRY_R; });
    var cl = b.team === "CT" && teamTac.CT && teamTac.CT.call, near = cl && SITES[cl.site] && DM.hypot(SITES[cl.site].x-s.x, SITES[cl.site].y-s.y) < 900 && cl.count >= 1.5;
    if(sigE || near) return {kind:"entry", pt:beyond};
  }
  return null;
}
// (18.11, «чинить механику целиком») дыра в смоке — по пролёту пули (одно место для всех выстрелов сквозь дым): от глаз стрелка к точке t
// (на уровне груди), но только до места, где пуля упёрлась в геометрию (cl — bulletClip3); было: прострел вслепую — по пролёту, по видимому
// за дымом врагу — по всей линии
function smokeHoleFlight(b, t, cl){
  cl = cl || bulletClip3(b, t.x, t.y, t);
  var ez0 = visFloorAt(b.x, b.y, b.z) + VIS_EYE.stand, ez1 = (t.z != null ? visFloorAt(t.x, t.y, t.z) : visFloorAt(b.x, b.y, b.z)) + VIS_BODY.stand[0];
  var dP = DM.hypot(t.x-b.x, t.y-b.y) || 1, dC = DM.hypot(cl.x-b.x, cl.y-b.y);
  if(dC < dP) smokeBulletHole(b.x, b.y, cl.x, cl.y, ez0, ez0 + (ez1-ez0)*dC/dP); else smokeBulletHole(b.x, b.y, t.x, t.y, ez0, ez1);
}
var BLIND_SPREAD = 0.35;   // (v554) проектное число: рад — разброс очереди ослеплённого (не видит прицела), сквозь дым — 0.08
function blindBullet(b, pt){
  var w = b.weapon; if(!w || b.ammo <= 0) return false;
  var _ev = simEvIn("blindBullet", arguments);
  try{
    shotSetAmmo(b, +b.ammo - 1); shotSetLastShotTick(b, tick); shotSetNextShotTick(b, tick + (w.fireIntervalTicks||6));
    var a = DM.atan2(pt.y-b.y, pt.x-b.x) + (hashRand(tick*31 + b.id.charCodeAt(1))-0.5)*(pt.spread || 0.08);
    var cl = bulletClip3(b, b.x + DM.cos(a)*(w.range||900), b.y + DM.sin(a)*(w.range||900), {x:pt.x, y:pt.y, z:pt.z});   // (v519) по 3D-геометрии
    smokeHoleFlight(b, pt, cl);
    var sv = bulletLineHit(b, cl.x, cl.y, null, tick*37 + b.id.charCodeAt(1)*11, b._spam && b._spam.blind ? "вслепую" : "сквозь дым", {ez: cl.z != null ? cl.z - 40 : (pt.z != null ? pt.z : b.z)});   // (Г1) пуля сквозь дым попадает в того, кто на линии
    var shotZ = visFloorAt(b.x, b.y, b.z) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
    var endZ = cl.z ?? shotZ;
    if(sv){
      var span = DM.hypot(cl.x-b.x, cl.y-b.y) || 1;
      endZ = shotZ + (endZ-shotZ)*DM.hypot(sv.x-b.x, sv.y-b.y)/span;
      cl = {x:sv.x, y:sv.y, wall: cl.wall};
    }
    tracers.push(showStamp({wc:tracerClass(b.weapon), wk:b.weapon && b.weapon.key, sil:!!(b.weapon && b.weapon.silenced), x1:b.x, y1:b.y, x2:cl.x, y2:cl.y, z1:shotZ, z2:endZ, sid:b.id, tk:tick, team:b.team, born:nowTs, hit:!!sv, miss:!sv}, tracers[tracers.length - 1])); if(tracers.length > 60) tracers.shift(); soundEv("sndShot", b.weapon, b.x, b.y);
    // (изоляция, F-C, 27.11) в кого пуля попала — знает, что стреляют по нему (урон и индикатор стороны урона в CS2); откуда — так же
    // приблизительно, как звук выстрела (hearPos: погрешность направления и дальности, за стеной больше), а не точное место стрелка. Свист пули
    // рядом без попадания не моделируется: радиуса в источниках нет. Остальные в радиусе слышимости — выстрелы (тоже hearPos)
    bots.forEach(function(o){ if(!o.alive || o.team === b.team) return;
      var dG = DM.hypot(o.x-b.x, o.y-b.y), dz = (o.z != null && b.z != null) ? Math.abs(o.z - b.z) : 0;
      var dO = dz > 40 ? DM.hypot(dG, dz * 0.85) : dG;
      var los = dz <= 70 && hasLOS(o.x, o.y, b.x, b.y, o.z, b.z), hr = (los ? GUN_HEAR_OPEN : GUN_HEAR_WALL) * (w.silenced ? 0.55 : 1);
      if(o !== sv && dO >= hr) return;
      var oEz = visBotZ(o) + (o.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
      var bEzS = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
      var viaSmoke = !!(los && typeof smokeBlocks === "function" && smokes.length && smokeBlocks(o.x, o.y, b.x, b.y, oEz, bEzS));
      var hp = hearPos(o, b.x, b.y, tick*17 + o.id.charCodeAt(0)*7 + (b.nextShotTick|0), !los, b.z) || {x:b.x, y:b.y};
      knowHear(o, {x:hp.x, y:hp.y, z:b.z, tick:tick, team:b.team, src:b.id, kind: o === sv ? "hit" : "shots", occl:!los, viaSmoke:viaSmoke}); });
    return true;
  } finally {
    simEvOut(_ev);
  }
}
function smokeSpamTick(){
  if(!smokes.length && !bots.some(function(b){ return (b._spam && (b._spam.blind || b._spam.wb)) || (b._blind && b._blind.fire && tick < b.blindUntil); })){ bots.forEach(function(b){ b._spam = null; }); return; }
  bots.forEach(function(b){
    if(!b.alive) return;
    var P = b._spam;
    // (v554) P.blind — очередь вслепую после флешки (onBlind, sound): дыма нет, слепота её не отменяет
    // (v556) нож в руках (идёт резать дефузящего, knifeDefuseTick 450) — очередь кончается здесь, у хозяина, а не там
    if(P && (tick > P.until || b._sawEnemy || b.planting || b.defusing || b._reloading || b.ammo <= 0 || b._knife || (tick < b.blindUntil) !== !!P.blind ||
             (!P.blind && !P.wb && (smokes.indexOf(P.s) < 0 || (tick % 16 === 0 && !smokeEnemyPossible(b, P.s, P.pt, P.seen)))))){ b._spam = null; P = null; }
    // (v554 → v556 сюда) ослеплённый с причиной (onBlind, 460: видел врага ≤ 1 с до вспышки, он рядом) — очередь вслепую в ту точку, один раз
    var BF = b._blind && b._blind.fire;
    if(!P && BF && tick < b.blindUntil && !b._sawEnemy && b.ammo > 0 && !b._reloading && !b._knife){ blindSetFire(b._blind, null);
      P = b._spam = {pt:BF, s:null, blind:true, seen:true, bursts:SMK.burstsMin, shot:0, nextBurst:tick + (b.reactionTicks||12), until:b.blindUntil}; }
    if(P){
      if(tick < P.nextBurst) return;
      // (изоляция, аудит Codex F-C, 27.11) очередь — в точку намерения P.pt (где враг по знанию: видел, слышал, колл); попадёт ли пуля в того,
      // кто на линии, решает физика пули (blindBullet → bulletLineHit). Было: поиск настоящего тела на линии и прицельный tryShoot по нему —
      // выбор цели и отмена очереди по истине
      if(tick < (b.nextShotTick||0)) return;
      // (v528, владелец 10.11: «с AWP смок на ходу не простреливают — остановиться и выстрелить, и то редко; вдали он обычно стоит») снайперка
      // (оружие с прицелом, scopeTicks) в дым стреляет только с точной скорости (≤ 34 % — та же граница, что у разброса, shotSpread): на ходу
      // не стреляет, стоит — стреляет. Ради прострела не останавливается (как часто останавливаться — владелец: редко; числа нет)
      // (v555) звук дефуза / планта — стреляет и с AWP на ходу (дефуз важнее точности; в дыму всё равно не видно)
      if(b.weapon.scopeTicks && b.curSpeed > 0.34*SPEED*weaponSpeedMul(b) && !P.urgent) return;
      var aim = DM.atan2(P.pt.y-b.y, P.pt.x-b.x);
      if(b.facing !== undefined && _angOff(aim, b.facing) > 0.2 && !P.blind) return;   // сначала довести прицел (слепой не видит прицела — как есть)
      // (отметка владельца 18.11, м5 р2 т6916, CT1 на Catwalk: «на радаре стреляет в пол») цель прямо под краем Catwalk — линия от глаз к
      // её груди упирается в бортик края через 32 ед. (3D-геометрия, bulletClip3), до смока пуля не долетает. Живой игрок так не простреливает:
      // упёрся — прострел снят (слепой не видит, куда стреляет, — как есть)
      if(!P.blind && !P.wb){ var cl0 = bulletClip3(b, P.pt.x, P.pt.y, P.pt), sm0 = P.s || smokes.filter(function(s){ return segHitsCircle(b.x, b.y, P.pt.x, P.pt.y, s.x, s.y, smokeRadiusNow(s)); })[0];
        if(cl0.wall && (!sm0 || DM.hypot(cl0.x-b.x, cl0.y-b.y) < DM.hypot(sm0.x-b.x, sm0.y-b.y) - smokeRadiusNow(sm0))){ b._spam = null; return; } }
      if(P.wb){
        var chkWb = typeof wbCanShoot === "function" ? wbCanShoot(b, P.pt) : null;
        if(!chkWb || !chkWb.ok){ b._spam = null; return; }
        P.wbTrace = chkWb;
      }
      var fired = P.wb ? wallbangBullet(b, P.pt, P.wbTrace) : blindBullet(b, P.blind ? {x:P.pt.x, y:P.pt.y, z:P.pt.z, spread:BLIND_SPREAD} : P.pt);
      var limBullets = P.bullets || SMK.bullets;
      if(fired && ++P.shot >= limBullets){ P.shot = 0; P.bursts--; P.nextBurst = tick + (P.urgent ? 0 : SMK.burstGap); if(P.bursts <= 0) b._spam = null; }   // (v555) на дефуз — без пауз
      return;
    }
    if(b._sawEnemy || b.planting || b.defusing || b._reloading || tick < b.blindUntil || b.ammo <= 0 || !b.weapon) return;
    // (v272, просьба владельца 13.10) попали сквозь дым — откуда, бот знает (урон + звук выстрела, как живой игрок):
    // отвечает очередью в ту точку после своей реакции, даже на ходу. У про 8,9 % фрагов — сквозь смок (88 демок)
    var tSnds = typeof threatSounds === "function" ? threatSounds(b, CONTACT_AGE*TICK_HZ, ["hit", "plant", "defuse", "steps", "water", "shots"]) : (b.heardSound ? [b.heardSound] : []);
    var hs = tSnds.filter(function(q){ return (q.kind === "hit" || (q.kind === "shots" && q.viaSmoke)) && tick - q.tick < TICK_HZ; })[0] || null;
    var bEzSp = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
    var hsS = hs && DM.hypot(hs.x-b.x, hs.y-b.y) < 900 && hasLOS(b.x, b.y, hs.x, hs.y, b.z, hs.z) ?
      smokes.filter(function(s){
        var hz = (hs.z != null ? hs.z : visFloorAt(hs.x, hs.y, b.z)) + VIS_EYE.stand;
        return typeof smokeSegHit3D === "function" ? !!smokeSegHit3D(s, smokeRadiusNow(s), b.x, b.y, bEzSp, hs.x, hs.y, hz, false) : segHitsCircle(b.x, b.y, hs.x, hs.y, s.x, s.y, smokeRadiusNow(s));
      })[0] : null;
    if(hsS){
      b._spam = {pt:{x:hs.x, y:hs.y, z:hs.z}, s:hsS, seen:true, bursts:SMK.burstsMin, shot:0, nextBurst:hs.tick + b.reactionTicks, until:tick + 4*TICK_HZ};
      logEvent(b.id+": по нему стреляют сквозь смок — отвечает");
      return;
    }
    var bp = null;
    var bSnd = tSnds.filter(function(q){ return (q.kind === "plant" || q.kind === "defuse") && tick - q.tick < TICK_HZ; })[0];
    if(bSnd) bp = {x:bSnd.x, y:bSnd.y, z:bSnd.z};
    else if(b.team === "T" && bomb && bomb.state === "planted" && tick - Math.max(b._defuseHeard||-9999, b._defuseCont||-9999) < TICK_HZ) bp = {x:bomb.x, y:bomb.y};
    if(bp && DM.hypot(bp.x-b.x, bp.y-b.y) < 900 && hasLOS(b.x, b.y, bp.x, bp.y, b.z, bp.z != null ? bp.z : visFloorAt(bp.x, bp.y))){
      var bpZ = (bp.z != null ? bp.z : visFloorAt(bp.x, bp.y, b.z)) + VIS_EYE.stand;
      var bS = smokes.filter(function(s){ return smkActive(s) && (typeof smokeSegHit3D === "function" ? !!smokeSegHit3D(s, smokeRadiusNow(s), b.x, b.y, bEzSp, bp.x, bp.y, bpZ, false) : segHitsCircle(b.x, b.y, bp.x, bp.y, s.x, s.y, smokeRadiusNow(s))); })[0];
      // (v555, отметка владельца м300 р3: «дефузит в смоке, T выстрелил раз и всё — зажимает всю обойму») на плант / дефуз — до конца магазина
      if(bS){ b._spam = {pt:bp, s:bS, seen:true, urgent:true, bursts:Math.max(SMK.burstsMax, Math.ceil(b.ammo/SMK.bullets)), shot:0, nextBurst:tick + b.reactionTicks, until:tick + 4*TICK_HZ};
        logEvent(b.id+": слышит "+(b.team === "CT" ? "плант" : "дефуз")+" за смоком — простреливает"); return; }
    }
    // (v469, п.6 владельца 29.10, р3 м1 т17330: kyousuke шёл через смок B Apartments к magixx, тот слышал его шаги в дыму 2 с и не стрелял —
    // решение «стрелять в дым» было только у стоящего вне боя и разыгрывалось один раз на смок) слышит врага в дыму (шаги / выстрел,
    // ≤ CONTACT_AGE с), до этого места линия свободна (кроме дыма) — очередь на звук сразу и на ходу, в бою тоже (владелец: «про сразу
    // стреляет в смок и двигается»). И если сам в этом дыму
    var hInSmk = null, hSm = null;
    for(var si = 0; si < tSnds.length; si++){
      var hs2 = tSnds[si];
      if(hs2.kind !== "steps" && hs2.kind !== "water" && hs2.kind !== "shots" && hs2.kind !== "hit") continue;
      var smHit = smokes.filter(function(sm){ return smkActive(sm) && (sm.z == null || hs2.z == null || (hs2.z >= sm.z - 24 && hs2.z <= sm.z + 128)) && DM.hypot(sm.x-hs2.x, sm.y-hs2.y) < smokeRadiusNow(sm) + 20; })[0];
      if(smHit){ hInSmk = hs2; hSm = smHit; break; }
    }
    if(hSm && hInSmk && DM.hypot(hInSmk.x-b.x, hInSmk.y-b.y) < 900 && hasLOS(b.x, b.y, hInSmk.x, hInSmk.y, b.z, hInSmk.z)){
      b._spam = {pt:{x:hInSmk.x, y:hInSmk.y, z:hInSmk.z}, s:hSm, seen:true, bursts:SMK.burstsMax, shot:0, nextBurst:tick + b.reactionTicks, until:tick + 3*TICK_HZ};
      logEvent(b.id+": слышит врага в смоке "+calloutName(hSm.x, hSm.y)+" — стреляет на звук"); return;
    }
    if(b.curSpeed > 40*SPD_K) return;   // стоит (на посту или просто остановился)
    // (v353, владелец: «решение стрелять в смок в другой стороне перебивает существующую перестрелку») в перестрелке (цикл
    // «на линии → за укрытие» идёт, или враг виден был ≤ 3 с назад) — в посторонний смок не стреляет
    if(b._fc || tick - (b._lastSawT || -1e9) < 3*TICK_HZ || tick - (b._shotAtT || -1e9) < 3*TICK_HZ) return;
    var D = b._spamDone || (b._spamDone = {});
    smokes.forEach(function(s){
      var holeOpen = !!(s.holeUntil && tick < s.holeUntil);
      if(b._spam || ((s.team === b.team) && !holeOpen) || !s.team || (!smkActive(s) && !holeOpen)) return;
      var k = smkKey(s) + (holeOpen ? "_h" : ""); if(D[k] !== undefined) return;
      var d = DM.hypot(s.x-b.x, s.y-b.y); if(d < 120 || d > 900 || !hasLOS(b.x, b.y, s.x, s.y, b.z)) return;
      var ev = smkEvidence(b, s); if(!ev){ return; }
      var p = holeOpen ? 0.65 : (ev.kind === "mem" ? SMK.pMem : ev.kind === "belief" ? SMK.pBelief : SMK.pEntry);
      var go = hashRand(s.born*17 + b.id.charCodeAt(0)*131 + b.id.length*7 + Math.round(s.x)) < p;
      D[k] = go;
      if(!go) return;
      var nb = SMK.burstsMin + Math.floor(hashRand(s.born*29 + b.id.charCodeAt(1))*(SMK.burstsMax - SMK.burstsMin + 1));
      b._spam = {pt:ev.pt, s:s, seen:ev.kind === "mem", bursts:nb, shot:0, nextBurst:tick + 10, until:tick + 8*TICK_HZ};
      logEvent(b.id+": простреливает смок "+calloutName(s.x, s.y)+" ("+({mem:"только что был враг", belief:"там вероятно враг", entry:"смок на входе"})[ev.kind]+")");
    });
  });
}
// HE в смок противника (v554, владелец 11.11: «HE в смок — разогнать, убить или проверить инфу; самому или попросить тиммейта, как флешку»).
// Повод — тот же, что у прострела: за дымом только что видел / слышал врага или команда его там ждёт (smkEvidence; «смок на входе» без инфы —
// нет). Было: только у своего сайта и по жребию (heP). Одна HE на смок от команды: есть своя — кидает сам (пользу и время проверяет
// assignNade: nadeSelfWhyNot), нет — просит своего с HE (nadeAskFlash с типом «he», 365)
function smokeHeTick(){
  if(!smokes.length || tick % 16) return;
  smokes.forEach(function(s){
    if(!s.team || !smkActive(s)) return;
    var k = smkKey(s), foe = s.team === "CT" ? "T" : "CT", D = s._heDone || (s._heDone = {});
    if(D[foe]) return;
    var ask = null;
    bots.forEach(function(b){
      if(D[foe] || !b.alive || b.team !== foe || b.nadeTask || b._sawEnemy || b.planting || b.defusing || tick < (b.blindUntil||0)) return;
      var d = DM.hypot(s.x-b.x, s.y-b.y); if(d < 200 || d > NADE_THROW_RANGE || !hasLOS(b.x, b.y, s.x, s.y, b.z)) return;
      var ev = smkEvidence(b, s); if(!ev || ev.kind === "entry") return;
      if(b.nades && b.nades.he > 0){
        if(intentProposeNade(b, "he", {x:s.x, y:s.y}, "HE в смок — разогнать", {
          now: true,
          acceptAction: { smokeHeKey: k, voice: { key: "hesmk"+k, senderId: b.id, txt: "кидаю HE в смок "+calloutName(s.x, s.y) } }
        }).ok) { /* committed on phase end */ }
      } else if(!ask) ask = b;
    });
    if(!D[foe] && ask && nadeAskFlash(ask, {x:s.x, y:s.y}, "HE в смок "+calloutName(s.x, s.y)+" — разогнать", "he")) D[foe] = true;
  });
}
// смок закрыл угол, который держал: часть игроков меняет позицию (отходит глубже)
function smokeShiftOnDetonate(s){
  bots.forEach(function(b){
    if(!b.alive || b.team === s.team || b._sawEnemy) return;
    var d = DM.hypot(s.x-b.x, s.y-b.y);
    if(!(b.atPost && b.post && b.post.hold)) return;   // (v561) смок соперника лёг на идущего — уходит назад из дыма: реакция на опасность, 350 (hurtReactTick)
    if(d > 700 || !hasLOS(b.x, b.y, s.x, s.y, b.z)) return;
    // (Г4, 04.11, разбор отметок п.21 и ответ владельца 7Б: «позиция полезна — держит край дыма; через дым задачу не выполнить — отходит на
    // запасную») смок лёг на сам пост (стоит в дыму — не видит ничего) — меняет позицию всегда; раньше смок ближе 150 не учитывался вовсе
    var inside = d < NADE.smoke.radius && (s.z == null || b.z == null || (typeof navSameFloorZ !== "function") || navSameFloorZ(b.z, s.z, 128));   // дым раскроется до полного радиуса
    var lk = b.lookTarget || b.post.look; if(!lk && !inside) return;
    var bEzD = visBotZ(b) + VIS_EYE.stand, lkZ = (lk && lk.z != null ? lk.z : visFloorAt(lk.x, lk.y, b.z)) + VIS_EYE.stand;
    if(!inside && !(typeof smokeSegHit3D === "function" ? smokeSegHit3D(s, NADE.smoke.radius, b.x, b.y, bEzD, lk.x, lk.y, lkZ, false) : segHitsCircle(b.x, b.y, lk.x, lk.y, s.x, s.y, NADE.smoke.radius))) return;   // смок не на его линии
    if(!inside && hashRand(s.born*53 + b.id.charCodeAt(0)*29 + b.id.length) >= SMK.shiftP) return;
    shiftHold(b, {x:s.x, y:s.y}, null, "смок закрыл угол", s.until);
  });
}

// (D5 §7.2) Внутриигровой прострел (wallbang) по легальному знанию о враге (без чтения скрытых координат)
var WB_CD = {};
function wallbangBullet(b, pt, trace){
  var w = b.weapon; if(!w || b.ammo <= 0 || !trace || !trace.ok) return false;
  var _ev = simEvIn("wallbangBullet", arguments);
  try{
    shotSetAmmo(b, +b.ammo - 1); shotSetLastShotTick(b, tick); shotSetNextShotTick(b, tick + (w.fireIntervalTicks || 6));
    var a = DM.atan2(pt.y - b.y, pt.x - b.x) + (hashRand(tick * 41 + (b.nextShotTick | 0) + Math.round(b.x)) - 0.5) * 0.04;
    var dist = Math.min(w.range || 1100, DM.hypot(pt.x - b.x, pt.y - b.y) + 220);
    var ex = b.x + DM.cos(a) * dist, ey = b.y + DM.sin(a) * dist;
    var ptFloorZ = pt.z != null ? pt.z : visFloorAt(pt.x, pt.y, b.z);
    var dPt = Math.max(1, DM.hypot(pt.x - b.x, pt.y - b.y));
    var ezWb = visBotZ(b) + (ptFloorZ - visBotZ(b)) * (dist / dPt);
    var sv = bulletLineHit(b, ex, ey, null, tick * 43 + (b.nextShotTick | 0) * 13, "прострел " + trace.mat, {wall: true, wallbang: true, dmgMul: trace.mult, wbExit: trace.exit, ez: ezWb});
    var shotZ = visFloorAt(b.x, b.y, b.z) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
    var endZ = pt.z != null ? visFloorAt(pt.x, pt.y, pt.z) + VIS_BODY.stand[0] : shotZ;
    if(sv){ endZ = visFloorAt(sv.x, sv.y, sv.z) + 38; ex = sv.x; ey = sv.y; }
    if(smokes && smokes.length) smokeHoleFlight(b, {x: ex, y: ey, z: endZ}, {x: ex, y: ey, z: endZ});
    tracers.push(showStamp({wc: tracerClass(b.weapon), wk: w.key, sil: !!w.silenced, x1: b.x, y1: b.y, x2: ex, y2: ey, z1: shotZ, z2: endZ, sid: b.id, tk: tick, team: b.team, born: nowTs, hit: !!sv, miss: !sv, wb: true, wbMat: trace.mat, wbIn: trace.entry || null, wbOut: trace.exit || null}, tracers[tracers.length - 1]));
    if(tracers.length > 60) tracers.shift();
    soundEv("sndShot", w, b.x, b.y);
    bots.forEach(function(o){
      if(!o.alive || o.team === b.team) return;
      var dz = (o.z != null && b.z != null) ? Math.abs(o.z - b.z) : 0;
      var los = dz <= 70 && hasLOS(o.x, o.y, b.x, b.y, o.z, b.z);
      var hr = (los ? GUN_HEAR_OPEN : GUN_HEAR_WALL) * (w.silenced ? 0.55 : 1);
      var dO = dz > 40 ? DM.hypot(DM.hypot(o.x - b.x, o.y - b.y), dz * 0.85) : DM.hypot(o.x - b.x, o.y - b.y);
      if(o !== sv && dO >= hr) return;
      var oEz = visBotZ(o) + (o.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
      var bEzW = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
      var viaSmoke = !!(los && typeof smokeBlocks === "function" && smokes.length && smokeBlocks(o.x, o.y, b.x, b.y, oEz, bEzW));
      var hp = hearPos(o, b.x, b.y, tick * 19 + Math.round(o.x) * 7 + (b.nextShotTick | 0), !los, b.z) || {x: b.x, y: b.y};
      knowHear(o, {x: hp.x, y: hp.y, z: b.z, tick: tick, team: b.team, src: b.id, kind: o === sv ? "hit" : "shots", occl: !los, viaSmoke: viaSmoke});
    });
    return true;
  } finally {
    simEvOut(_ev);
  }
}
function wallbangTick(){
  if(roundState !== "live"){ WB_CD = {}; return; }
  if(tick % 8) return;
  if(typeof wbCanShoot !== "function") return;
  bots.forEach(function(b){
    if(!b.alive || b._spam || b._sawEnemy || b.planting || b.defusing || b._reloading || tick < (b.blindUntil || 0)) return;
    if(b.forcedRetreat || (b._fc && b._fc.ph === "cover") || b.curSpeed > 60 * SPD_K || tick < (WB_CD[b.id] || 0)) return;
    if(!b.weapon || b._knife || (b.ammo || 0) < 8) return;
    var wbd = typeof wbWeaponData === "function" ? wbWeaponData(b.weapon.key) : null;
    if(!wbd || wbd.pen < 1.5) return;
    var pt = null;
    var wbSnd = typeof threatSounds === "function" ? threatSounds(b, 3*TICK_HZ, ["hit", "shots", "steps", "water", "plant", "defuse"])[0] : b.heardSound;
    if(wbSnd && wbSnd.team && wbSnd.team !== b.team && tick - wbSnd.tick <= 3 * TICK_HZ){
      pt = {x: wbSnd.x, y: wbSnd.y, z: wbSnd.z != null ? wbSnd.z : b.z};
    } else if(typeof threatKnownEnemies === "function"){
      var wbTh = threatKnownEnemies(b, {maxAge: 2.5*TICK_HZ, maxDist: 700, includeVisible: false})[0];
      if(wbTh) pt = {x: wbTh.x, y: wbTh.y, z: wbTh.z != null ? wbTh.z : b.z};
    }
    if(!pt || DM.hypot(pt.x - b.x, pt.y - b.y) > 700) return;
    var res = wbCanShoot(b, pt);
    if(!res || !res.ok) return;
    WB_CD[b.id] = tick + 4 * TICK_HZ;
    b._spam = {pt: pt, wb: true, wbTrace: res, seen: true, bursts: 1, bullets: 3, shot: 0, nextBurst: tick + Math.max(4, (b.reactionTicks || 12) >> 1), until: tick + 2 * TICK_HZ};
    logEvent(b.id + ": простреливает " + (res.item && res.item.name ? res.item.name : (res.vpkMat || res.mat)));
  });
}
function smokeReactRoundReset(b){ if(b) b._spam = null; WB_CD = {}; }
function smokeMarkHeDone(sKey, foe){
  if(!sKey || !foe || typeof smokes === "undefined") return false;
  for(var i = 0; i < smokes.length; i++){
    var sObj = smokes[i];
    if(sObj && typeof smkKey === "function" && smkKey(sObj) === sKey){
      var dObj = sObj._heDone || (sObj._heDone = {});
      dObj[foe] = true;
      return true;
    }
  }
  return false;
}

