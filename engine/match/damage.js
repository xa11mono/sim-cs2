// [хозяева: applyDamage, damageSetAlive, damageSetArmor, damageSetArmorHp, damageSetBlindBy, damageSetBlindUntil, damageSetDeaths, damageSetDmgBy, damageSetFireIn, damageSetFlashDodge, damageSetHelmet, damageSetHp, damageSetKills, damageSetRoundDmg, damageSetRoundKills, detonate, nadesTick] ---------- физика полёта и срабатывание ----------
// (физика гранат, 30.10.2026; так было в В3, ветка nades-v398) смок / молотов лёг на крышу — по настоящему касанию (точка покоя
// физики), высоко над полом, куда можно дойти (выше NADE_ROOF_DZ над самым высоким таким полом под ним): разрыв виден и слышен,
// но дым / огонь не действуют на тех, кто под крышей (дым и огонь у нас без этажа). На ящике, карнизе пониже — действует. Флешка
// и HE рвутся где угодно (в воздухе тоже) — действуют всегда. Прежнее «упала на крышу» — по точке цели и придуманной дуге, без
// касания (граната пропадала) — удалено
var NADE_ROOF_DZ = 120;   // ед. игры — проектное число (ящик ≈ 64, этаж ≈ 128 и выше)
function nadeOnRoof(x, y, z){
  var M = m3(); if(!M) return false;
  var top = -Infinity;
  for(var dj = -1; dj <= 1; dj++) for(var di = -1; di <= 1; di++){
    var f = m3Floors(M, x + di*M.cell, y + dj*M.cell);
    for(var q = 0; q < f.length; q++) if(f[q] <= z + 16 && f[q] > top) top = f[q];
  }
  return top !== -Infinity && z - top > NADE_ROOF_DZ;   // ниже всех известных полов (яма, нижний уровень без этажа в данных) — не крыша
}
// (v321, М20, отметка владельца) откуда прилетела граната: кто из врагов видел её в полёте (линия до точки следа) или
// разрыв рядом — понимает примерно, откуда кинули (как в игре: по дуге видно направление и расстояние). Точка броска с
// разбросом ~120 ед. карты (проектное число) идёт в инфу команды как «слышал там врага» и в войс «граната из X»
function nadeOrigin(n){
  if(roundState !== "live" || !n.thrower || n.ox == null) return;
  // (п.15 владельца 29.10, м1 р4 т28923: смок m0NESY с B Short встал после его смерти — «граната оттуда» ушла в инфу T как «слышал врага»
  // («?») и держала прострел дыма) бросивший уже убит (киллфид видят все) — точка броска не место врага
  if(!n.thrower.alive) return;
  var foe = n.team === "T" ? "CT" : "T";
  var pts = (n.trail || []).slice(-8).concat([[n.x, n.y]]);
  var saw = bots.filter(function(o){ return o.team === foe && o.alive && tick >= (o.blindUntil||0) &&
    pts.some(function(p){ return DM.hypot(p[0]-o.x, p[1]-o.y) < 1100 && hasVision(o.x, o.y, p[0], p[1]); }); })[0];
  if(!saw) return;
  var j = hashRand(tick*31 + n.ox*7), ja = hashRand(tick*17 + n.oy*3)*Math.PI*2, ex = n.ox + DM.cos(ja)*120*j, ey = n.oy + DM.sin(ja)*120*j;
  if(insideSolidWall(ex, ey)){ ex = n.ox; ey = n.oy; }
  // (00_PLAN, аудит 2.2, 05.11) видевший бросок говорит в войс (voice: «слышу» — с задержкой фразы), а не мгновенно в память команды
  var zN = knowZoneAt(ex, ey); if(zN && saw.voice) teamPropose(saw, {kind: "hear", zone: zN, sound: "nade", count: 1});
  (saw.ears || (saw.ears = [])).push({x:ex, y:ey, tick:tick, team:n.team, kind:"nade", occl:true});
  // (док 6) в войс — через знание и канал команды (teamNotice: «гранату кинули из X»), а не отдельной надписью
}
function detonate(n){ var _ev = simEvIn("detonate", arguments);
  var T = n.type;
  soundEv("sndNade", T, n.x, n.y);
  if(T !== "decoy") nadeOrigin(n);
  // (11) гранаты видно/слышно: где разорвалась граната врага — это инфа о его плане
  if(roundState === "live" && T !== "decoy"){ var foeT = n.team === "T" ? "CT" : "T"; var NS = teamIntel[foeT].nadeSeen || (teamIntel[foeT].nadeSeen = []); NS.push({x:n.x, y:n.y, type:T, tick:tick}); if(NS.length > 30) NS.shift(); }
  if(T === "smoke"){ exuLanded(n, false); smokes.push({x:n.x, y:n.y, z:n.z, born:tick, until:tick+NADE.smoke.life, team:n.team}); smokeShiftOnDetonate(smokes[smokes.length-1]); }
  else if(isFireNade(T)){
    var ft = nadeCanonType(T), fn = fireDef(ft);
    // молотов / зажигательная, упавшие в дым или рядом так, что огонь касается дыма, гаснут (как в CS2)
    var fobj = {x:n.x, y:n.y, z:n.z != null ? visFloorAt(n.x, n.y, n.z) : null, type:ft, born:tick, until:tick+fn.life, team:n.team, thrower:n.thrower, exu:n.exu != null ? n.exu : null};
    fobj.flames = fireBuildFlames(n.x, n.y, fobj.z, ft, tick*31 + Math.round(n.x*7) + Math.round(n.y*13));
    if(!fireSmoked(fobj)){
      exuLanded(n, false);
      fires.push(fobj); fireRepath(n.x, n.y, ft);   // (v555) z — пол, где горит (fireTouches, levels)
      // (v506, владелец 04.11: «инфа про молотов — просто знали, что кинули молотов, но чтобы это никуда не уводило») враг, который видит
      // огонь, говорит в войс «молотов на …» — только колл в панель войса: знание о врагах и решения не меняются (где разорвалась граната
      // врага, команда и так помнит — nadeSeen выше)
      if(roundState === "live"){ var mSaw = bots.filter(function(o){ return o.alive && o.team !== n.team && hasVision(o.x, o.y, n.x, n.y); })
          .sort(function(p, q){ return DM.hypot(p.x-n.x, p.y-n.y) - DM.hypot(q.x-n.x, q.y-n.y); })[0];
        if(mSaw) voiceLog(mSaw.team, "molly"+Math.round(n.x/40)+","+Math.round(n.y/40)+"@"+roundNum, mSaw.id, (ft === "inc" ? "зажигательная " : "молотов ")+calloutName(n.x, n.y)); }
    } else {
      exuLanded(n, "smokeOut");
    }
  }
  else if(T === "flash"){
    exuLanded(n, false);
    if(n.why === "под пик" || n.exu != null || /комбо|выход|под пик/i.test(String(n.why || ""))) nadeFlags.peekFlashPop = tick;
    nadeFlags["pop:"+n.why] = tick; // общий "хлопнула" для ожидающих (ретейк, поп на убийцу)
    bots.forEach(function(b){
      if(!b.alive) return;
      var d = n.z != null ? DM.hypot3(b.x-n.x, b.y-n.y, (n.z - visFloorAt(b.x, b.y, b.z) - VIS_EYE.stand)/(MAP.pxUnits || 2.5)) : DM.hypot(b.x-n.x, b.y-n.y);   // (v519) в 3D
      var dirK = flashDirK(b, n); if(!dirK) return;
      // (изоляция, аудит Codex F-A, 27.11) команда бросившего предполагает «вероятно ослеплён», только если видела врага в момент хлопка:
      // ГИПОТЕЗА, а не факт (hyp) — срок по видимому взгляду и расстоянию (та же формула). Успел ли он отвернуться, команда не знает, и уверенности
      // в числах нет (вероятность увернуться в физике — свойство ослепляемого, не знание наблюдателя; источника для уверенности наблюдателя нет),
      // поэтому числа уверенности нет. Настоящий остаток ослепления — нет
      var FT = n.thrower && n.thrower.team !== b.team ? n.thrower.team : null;
      if(FT && bots.some(function(m){ return m.alive && m.team === FT && (m._visible || []).indexOf(b) >= 0; })){
        var sK = BAL.flashMax * dirK * Math.max(0, 1 - d/1100);
        if(sK > 0.35){ var TF = teamIntel[FT].flashed || (teamIntel[FT].flashed = {}), TF0 = TF[b.id], uK = tick + Math.round(sK*TICK_HZ);
          TF[b.id] = {until: Math.max(TF0 && TF0.until > tick ? TF0.until : 0, uK), hyp: true}; } }
      // враг, который видел/слышал летящую флешку, может успеть отвернуться —
      // тем вероятнее, чем выше навык (раньше флешка слепила "по учебнику" всегда)
      // (этап 3, P2-2) свой отворачивается наверняка (×0,18 ниже), только если дослушал колл «флешу!» до хлопка;
      // не предупреждённый — как враг: увернуться может, если видел/слышал бросок, иначе застаёт врасплох
      var warned = b.team === n.team && (b === n.thrower || (n.warned && n.warned[b.id] !== undefined) || (!b._sawEnemy && n.aware && n.aware[b.id]));
      if(!warned){
        // увернуться можно, только если знал о флешке (видел/слышал бросок);
        // поп-флешка из-за стены почти всегда застаёт врасплох
        var pD = ((n.aware && n.aware[b.id]) ? 0.5 + 0.3*prof(b, "disc") + 0.1*(b.skill-0.8)/0.4 : 0.3);
        var dodge = hashRand(tick*29 + b.id.charCodeAt(0)*13 + b.id.length*7) < pD;
        if(dodge){
          if(b.facing !== undefined){
            damageSetFlashDodge(b, DM.atan2(n.y - b.y, n.x - b.x) + Math.PI, tick + 24);
          }
          dirK *= 0.3; if(dirK > 0.1) logEvent(b.id+" отвернулся от флешки");
        }
      }
      var secs = BAL.flashMax * dirK * Math.max(0, 1 - d/1100);
      // свои, кто знает про флешку (бросил сам / колл «флешу!»), отворачиваются — слепит их редко и слабо
      if(warned){
        if(b !== n.thrower && dirK > 0.35 && b.facing !== undefined){
          damageSetFlashDodge(b, DM.atan2(n.y - b.y, n.x - b.x) + Math.PI, tick + 24);
        }
        secs *= (b === n.thrower ? 0.05 : 0.18);
      }
      if(secs > 0.35){
        var lkBefore = b.lastIntel || (b._nearestEnemyBot ? {x:b._nearestEnemyBot.x, y:b._nearestEnemyBot.y, tick:tick} : null);
        var blindEvent = simEvIn("flashExposure", [n,b,secs,dirK,warned]);
        damageSetBlindUntil(b, Math.max(b.blindUntil, tick + Math.round(secs*TICK_HZ))); if(n.thrower && n.thrower.team !== b.team) damageSetBlindBy(b, n.thrower.id);
        if(n.exu != null && b.team !== n.team && typeof exuMarkImpact === "function") exuMarkImpact(n.exu, "flash", { bot: b.id, secs: secs });
        simEvOut(blindEvent);
        engagementSetContactStreak(b, 0); engagementSetTs(b, {}); knowIntel(b, null);
        if(secs > 1.2) logEvent(b.id+" ослеплён"+(b.team===n.team?" своей флешкой":"")+" ("+secs.toFixed(1)+"с)");
        if((b.team !== n.team && secs > 0.8) || (b.team === n.team && secs > 1.0)) onBlind(b, lkBefore || {x:n.x, y:n.y});
      }
    });
  }
  else if(T === "he"){
    exuLanded(n, false);
    var nZ = n.z != null ? n.z : null;
    smokes.forEach(function(sm){
      if(DM.hypot(sm.x-n.x, sm.y-n.y) < NADE.smoke.radius + 40 && (nZ == null || sm.z == null || (nZ >= sm.z - 40 && nZ <= sm.z + 144))){ sm.holeLen = Math.round(1.3*TICK_HZ); sm.holeUntil = tick + sm.holeLen;
        if(n.exu != null && typeof exuMarkImpact === "function") exuMarkImpact(n.exu, "he_smoke", { x: sm.x, y: sm.y });
        logEvent("HE разогнал смок "+calloutName(sm.x, sm.y)); }
    });
    bots.forEach(function(b){
      if(!b.alive) return;   // (v263, Б1) HE ранит и своих, и бросившего — множитель в applyDamage
      // (v519, пак 09.11 п.4; А-2: «граната, взорвавшаяся в стене, убивает игрока») урон — от настоящей точки разрыва (высота — физика полёта, 385):
      // расстояние в 3D и линия той же 3D-геометрией карты, что полёт, до корпуса или головы. Было: расстояние по радару и «видно ли» от глаз
      // человека, стоящего на верхнем полу под гранатой (высота разрыва не бралась)
      var bf = visFloorAt(b.x, b.y, b.z), pu = MAP.pxUnits || 2.5, nz = n.z != null ? n.z : bf + VIS_EYE.crouch;
      var d = DM.hypot3(b.x-n.x, b.y-n.y, (nz - (bf + 36))/pu);
      if(d > NADE.he.radius) return;
      if(n.z != null ? !(visMarch(n.x, n.y, nz + 4, b.x, b.y, bf + 36) || visMarch(n.x, n.y, nz + 4, b.x, b.y, bf + VIS_EYE.stand)) : !hasLOS(n.x, n.y, b.x, b.y, null, b.z)) return;
      var dmg = NADE.he.dmg * (1 - d/NADE.he.radius);
      applyDamage(n.thrower, b, dmg, "HE", {armorRatio: b.armor ? NADE.he.armorK : null, source:n, from:{x:n.x, y:n.y, z:n.z}});
    });
    if(roundState === "live") bots.forEach(function(o){
      if(!o.alive || (n.team && o.team === n.team)) return;
      var dH = DM.hypot(o.x - n.x, o.y - n.y), dzH = (o.z != null && n.z != null) ? Math.abs(o.z - n.z) : 0;
      var dEffH = dzH > 40 ? DM.hypot(dH, dzH * 0.85) : dH;
      var occH = (dzH > 70) || !hasLOS(o.x, o.y, n.x, n.y, o.z, n.z);
      if(dEffH < (occH ? 480 : 700)){
        var hpH = hearPos(o, n.x, n.y, tick*31 + o.id.charCodeAt(0)*7, occH, n.z) || {x:n.x, y:n.y};
        knowHear(o, {x:hpH.x, y:hpH.y, z:n.z, tick:tick, team:n.team, src:n.thrower ? n.thrower.id : "?", kind:"he", occl:occH});
      }
    });
  }
  nadeFx.push({type:T, x:n.x, y:n.y, z:n.z, born:tick});
  recordNadeLand(n);
 simEvOut(_ev);}
// (v263, Б1) Урон по своим — правила CS2 на про (mp_friendlyfire 1, docs/PRO_PLAY.md «Урон по своим»):
// пуля по своему ×0,33 (ff_damage_reduction_bullets), HE ×0,85 (ff_damage_reduction_grenade), своя граната по себе ×1
// (…_grenade_self); молотов ×0,4 — как «прочее» (ff_damage_reduction_other): к какой группе огонь относится, источника
// нет — проектное число. Убил своего — −$300 (cash_player_killed_teammate), фраг не засчитан.
var FF_MUL = {bullet: 0.33, HE: 0.85, "молотов": 0.4};
var FILL_FUNC_R = 300;   // (v561, этап 5) px: держать линию погибшего — с места не дальше этого от его точки (проектное число)
var FILL_NEAR = 900;   // (v359) подмена «под боком» — путь до места погибшего, ед. карты (проектное число)
var FF_TK_CASH = -300;
// Урон и смерть — одно место для пуль, HE и молотова. o: {wkey, hs, reward, mods, note}. Вернёт true, если убил.
// (v357, владелец: «рассмотри урон и дамаг») броня — прочность 0–100, как в игре: попадание в закрытое место (корпус в кевларе,
// голова в каске) идёт в HP × armorRatio (у оружия — armorPen), в прочность — (урон − в HP) × ARMOR_BONUS; прочности не хватило —
// остаток идёт в HP (урон − прочность / ARMOR_BONUS). Прочность 0 — броня и каска пропадают. Формула CS:GO (CCSPlayer::OnTakeDamage),
// сверено с демками Mirage (player_death: dmg_armor): AK в голову в каске — 15–16 (по формуле 16), в корпус — 3–4 (4), M4A4 в
// голову — 19 (20), AWP в корпус — 1 (1). HE: прочность — 0,66 × урона в HP (демки: 84 смерти от HE в броне, 0,65–0,67);
// молотов броню не трогает (демки: 0 из 25). Бомба — как была (подобрана по демкам на игроках в броне)
var ARMOR_BONUS = 0.5, HE_ARMOR_K = 0.66;
function armorSoak(b, raw, ratio, src){
  if(b.armorHp == null) damageSetArmorHp(b, b.armor ? 100 : 0);   // снимки до v357
  if(!(b.armorHp > 0)) return raw;
  var h = raw*ratio, a = src === "HE" ? h*HE_ARMOR_K : (raw - h)*ARMOR_BONUS;
  if(a > b.armorHp){ h = src === "HE" ? raw - b.armorHp*(1-ratio)/(ratio*HE_ARMOR_K) : raw - b.armorHp/ARMOR_BONUS; a = b.armorHp; }
  damageSetArmorHp(b, Math.max(0, Math.round(b.armorHp - a)));
  if(b.armorHp <= 0){ damageSetArmor(b, false); damageSetHelmet(b, false); }
  return Math.max(0, h);
}
var HURT_SND_GAP = 32;   // (v546) тиков (0,5 с) — проектное число
function applyDamage(att, b, dmg, src, o){ var _ev = simEvIn("applyDamage", arguments);
  if(DEMOV.on && !DEMOV.allow) return simEvOut(_ev, false);   // (v571) раунд из демки: урон — только смерти демки (demo)
  o = o || {};
  if(!b.alive || dmg <= 0) return simEvOut(_ev, false);
  var foe = att && att.team !== b.team ? att : null, mate = att && att !== b && att.team === b.team;
  if(mate) dmg = dmg*FF_MUL[src];
  if(o.armorRatio != null) dmg = armorSoak(b, dmg, o.armorRatio, src);
  if(mate){ var fx = dmg + (b._ffFrac||0); dmg = Math.floor(fx); b._ffFrac = fx - dmg; if(dmg <= 0) return simEvOut(_ev, false); }
  else { dmg = Math.round(dmg); if(dmg <= 0) return simEvOut(_ev, false); }
  if(foe){ var dl0 = Math.min(dmg, Math.max(0,b.hp)); damageSetRoundDmg(foe, (foe.roundDmg||0) + dl0); var D0 = b._dmgBy || (damageSetDmgBy(b, {})); D0[foe.id] = (D0[foe.id]||0) + dl0;
    if(o.source && o.source.exu != null && typeof exuMarkImpact === "function"){ exuMarkImpact(o.source.exu, (src === "молотов" || src === "зажигательная") ? "fire_dmg" : "he_dmg", { bot: b.id, dmg: dl0 }); }
    // (дуэли 06.11) кто кому сколько в этой перестрелке — 470 duelEval / fin: последние попадания у обоих, [тик, кто, урон]
    var HL = b._hitIn || (b._hitIn = []); HL.push([tick, foe.id, dl0]); if(HL.length > 16) HL.shift();
    var HO = foe._hitOut || (foe._hitOut = []); HO.push([tick, b.id, dl0]); if(HO.length > 16) HO.shift(); }
  // (v518a, пак 09.11 п.6) «ранен» — одно место для пули, HE и огня (раньше ставили только пули, 490 / 450): откуда — то, что знает живой игрок:
  // пуля — откуда стреляли (звук выстрела + сторона попадания), HE / огонь — где разорвалось / горит. Реакция — hurtReactTick (contact)
  if(foe){ b._hurtT = tick; b._hurtSrc = src; if(o.from){ b._hurtFrom = Object.assign({seen: (b._visible || []).indexOf(foe) >= 0}, o.from); } else { var _visH = (b._visible || []).indexOf(foe) >= 0; var _hpH = (_visH || typeof hearPos !== "function") ? {x:foe.x, y:foe.y} : (hearPos(b, foe.x, foe.y, tick*29 + b.id.charCodeAt(1)*13, true, foe.z) || {x:foe.x, y:foe.y}); b._hurtFrom = {x:_hpH.x, y:_hpH.y, z:foe.z, seen:_visH, occl:!_visH}; } }
  damageSetHp(b, b.hp - (dmg));
  // (v546, владелец 10.11: «боты слышат, как кто-то подгорает в молотове или получил урон от пули, от гранаты» — это инфа) звук попадания
  // слышат враги раненого (moveSoundEmit — как шаги: за стеной ближе, место — пятно): пуля и HE — как бег (таблица владельца: 800–900 ед.,
  // «как бег / чуть громче»), огонь — 600 / 800 бега. Чаще раза в HURT_SND_GAP у одного игрока не повторяется (проектное число)
  if(roundState === "live" && src !== "C4" && tick - (b._hurtSndT || -1e9) >= HURT_SND_GAP){ b._hurtSndT = tick; var fireH = src === "молотов" || src === "зажигательная";
    moveSoundEmit(b, SOUND_RADIUS_RUN*(fireH ? 600/800 : 1), "hurt", fireH ? "горит в огне" : "попадание"); }
  if(b.hp > 0) return simEvOut(_ev, false);
  damageSetAlive(b, false); damageSetDeaths(b, +b.deaths + 1); b._killer = att && att !== b ? att.id : null;   // (v330) кто убил — для обсервера (показ)
  var droppedNt = dropWeaponOnDeath(b);
  equipmentSetPrimary(b, null); equipmentSetSecondary(b, b.team==="CT" ? "USP" : "GLOCK"); damageSetArmor(b, false); damageSetHelmet(b, false); damageSetArmorHp(b, 0); equipmentSetKit(b, false);
  bombActReset(b); if(typeof exuOnDeath === "function") exuOnDeath(b, att, droppedNt); nadeSetNades(b, emptyNades()); nadeCancel(b, "death");
  dropBomb(b);
  intelDeath(b, foe, o.side);   // o.side — сторона мозга, из которого убили (засада из ctBrain), для выбора мест размена   // своего убил свой — в войсе «минус», без «убил X»: враг тут ни при чём
  if(foe){ LOOK_REPLAN[foe.team] = true; foe._killHowT = tick; }   // _killHowT — для обсервера (показ)
  if(foe) hlKill(foe);   // (v447) хайлайт: серия в ударе
  if(foe){ damageSetKills(foe, +foe.kills + 1); damageSetRoundKills(foe, +foe.roundKills + 1); economySetMoney(foe, Math.min(MAX_MONEY, foe.money + (o.reward || 300))); ecoKnowKill(foe, o.reward || 300); }   // (Г1) награда видна в киллфиде
  else if(mate) economySetMoney(att, Math.max(0, att.money + FF_TK_CASH));
  var wkey = o.wkey || (src === "HE" ? "HE" : src === "зажигательная" ? "INC" : "MOLOTOV");
  logEvent((att?att.id:(src === "C4" ? "бомба" : "?"))+" ["+(o.wkey ? (WEAPONS[o.wkey] ? WEAPONS[o.wkey].name : o.wkey) : src)+"] "+(mate ? "убил своего " : att === b ? "убил себя " : "устранил ")+b.id+(o.note||""), true);
  var mods = o.mods || {};
  if(mate) mods.tk = true;
  else if(att === b || (!att && (src === "fall" || src === "world"))) mods.suicide = true;
  // (v288) чем убит — только для показа: иконка у крестика на радаре
  b._killHow = {round: roundNum, w: src === "C4" ? "C4" : (src === "HE" || src === "молотов" || src === "зажигательная") ? wkey : null, smoke: !!mods.smoke, blind: !!mods.blind};
  if(!o.noFeed) feedKill(att, b, wkey, !!o.hs, mods);
  else if(src === "C4") feedBombKill(b);
  return simEvOut(_ev, true);
}
// (v321, М13) флешку взрывают в воздухе, часто над крышей/стеной (точки разрыва про из демок лежат «в стене» на радаре);
// стены у нас без высоты, поэтому видно вспышку над крышей — если виден край рядом с ней: точка в 30 или 60 ед. карты от
// разрыва вне стены, до которой у бота есть линия (проектные числа)
// (v419) насколько флешка в точке n слепит b по направлению взгляда: 0 — не видит / дальше 1000, иначе 1 / 0,5 / 0,12 (прямо /
// краем глаза / спиной). Одно место: хлопок (выше) и проверка перед броском «не слепит своих» (flashSafeFor, contact)
function flashDirK(b, n){
  var ez = visFloorAt(b.x, b.y, b.z) + VIS_EYE.stand;
  var d = n.z != null ? DM.hypot3(b.x-n.x, b.y-n.y, (n.z - ez)/(MAP.pxUnits || 2.5)) : DM.hypot(b.x-n.x, b.y-n.y);
  if(d > 1000 || !flashSeen(b, n)) return 0;
  var a = DM.atan2(n.y-b.y, n.x-b.x);
  var yaw = b.facing === undefined ? a : b.facing;
  var pitchRad = ((b._aimPitch != null ? b._aimPitch : 0) * Math.PI) / 180;
  var cosP = DM.cos(pitchRad), sinP = -DM.sin(pitchRad);
  var vx = cosP * DM.cos(yaw), vy = cosP * DM.sin(yaw), vz = sinP;
  var K = MAP.pxUnits || 2.5;
  var rx = (n.x - b.x) * K, ry = (n.y - b.y) * K, rz = n.z != null ? (n.z - ez) : 0;
  var rL = DM.hypot3(rx, ry, rz) || 1;
  var dot3 = (vx*rx + vy*ry + vz*rz) / rL;
  var off = DM.acos(Math.max(-1, Math.min(1, dot3)));
  if(off <= 0.925) return 1.0;
  if(off <= 1.257) return 0.65;
  if(off <= 1.763) return 0.25;
  return d < 360 ? 0.08 : 0;
}
function flashSeen(b, n){
  // (v519, пак 09.11 п.4; А-22 / Р-7: «флешка, которая взрывается в стене, — надо учитывать высоту: над крышами на радаре она в стене») разрыв с
  // высотой (флешка в полёте, 385) — линия от глаз бойца (его пол + рост) до точки разрыва той же 3D-геометрией карты: над крышей — видно, за
  // стеной — нет. Точка без высоты (проверка перед броском «не слепит своих», 350) — как было: край в 30 / 60 ед. вне стены
  var ez = visFloorAt(b.x, b.y, b.z) + VIS_EYE.stand;
  if(n.z != null){
    return !smokeBlocks(b.x, b.y, n.x, n.y, ez, n.z) && (visMarch(b.x, b.y, ez, n.x, n.y, n.z) || visMarch(b.x, b.y, ez, n.x, n.y, n.z + 16)); }
  if(!insideSolidWall(n.x, n.y) && hasVision(b.x, b.y, n.x, n.y, ez, ez)) return true;
  for(var r = 30; r <= 60; r += 30) for(var k = 0; k < 8; k++){
    var a = k*Math.PI/4, x = n.x + DM.cos(a)*r, y = n.y + DM.sin(a)*r;
    if(!insideSolidWall(x, y) && hasVision(b.x, b.y, x, y, ez, ez)) return true;
  }
  return false;
}
function nadeBounceHear(n){
  if(roundState !== "live" || !n || !n.team) return;
  bots.forEach(function(o){
    if(!o.alive || o.team === n.team) return;
    var dB = DM.hypot(o.x - n.x, o.y - n.y), dzB = (o.z != null && n.z != null) ? Math.abs(o.z - n.z) : 0;
    var dEffB = dzB > 40 ? DM.hypot(dB, dzB * 0.85) : dB;
    var occB = (dzB > 70) || !hasLOS(o.x, o.y, n.x, n.y, o.z, n.z);
    if(dEffB < (occB ? 180 : 260)){
      var hpB = hearPos(o, n.x, n.y, tick*29 + o.id.charCodeAt(0)*11, occB, n.z) || {x:n.x, y:n.y};
      knowHear(o, {x:hpB.x, y:hpB.y, z:n.z, tick:tick, team:n.team, src:n.thrower ? n.thrower.id : "?", kind:"bounce", occl:occB});
    }
  });
}
function nadesTick(){
  var nTr = nadesInAir.length ? nadeTraceFn() : null;   // луч гранаты (m3NadeTrace); не глобальная var: снимок «Отметить момент» не копирует функции
  for(var i=nadesInAir.length-1;i>=0;i--){
    var n = nadesInAir[i];
    if(!n.p){ nadesInAir.splice(i,1); continue; }   // граната из снимка до физики (без состояния)
    // (физика гранат) полёт — один тик физики (flight: nadeStep — тяжесть, касания кубиком по геометрии игры, отскок по нормали, покой,
    // запал); x, y, z и след — те же точки, что рисуются (draw). Прежние навес по прямой к цели, «телепорт» от стены и отскок от
    // клеток 2D-сетки удалены
    var nb0 = n.bounces.length, how = nadeStep(n, nTr);
    var R = m3Radar(m3(), n.p[0], n.p[1]); n.x = R[0]; n.y = R[1]; n.z = n.p[2];
    if(n.bounces.length > nb0){ soundEv("sndNade", "bounce", n.x, n.y); nadeBounceHear(n); }
    if(tick % 2 === 0){ n.trail.push([n.x, n.y, n.z]); if(n.trail.length > 40) n.trail.shift(); }
    if(!how) continue;
    nadesInAir.splice(i,1);
    if(how === "lost"){ logEvent("граната "+NADE[n.type].name+" ушла за карту (физика) — без срабатывания"); continue; }   // не должно быть: под картой пол
    if((n.type === "smoke" || isFireNade(n.type)) && nadeOnRoof(n.x, n.y, n.z)){ n.onRoof = true; nadeOrigin(n); nadeFx.push({x:n.x, y:n.y, type:n.type, z:n.z, born:tick, roof:true}); exuLanded(n, true); continue; }
    detonate(n);
  }
  for(var s=smokes.length-1;s>=0;s--) if(tick >= smokes[s].until) smokes.splice(s,1);
  for(var f=fires.length-1;f>=0;f--){
    var fr = fires[f];
    if(tick >= fr.until){ fires.splice(f,1); fireGoneRepath(fr); continue; }
    // дым, раскрывшийся на огне, тушит его
    if(fireSmoked(fr)){ soundEv("sndNade", "extinguish", fr.x, fr.y); fires.splice(f,1); fireGoneRepath(fr); continue; }
    bots.forEach(function(b){
      if(!b.alive) return;   // (v263, Б1) огонь жжёт и своих — множитель в applyDamage
      if(fireTouches(fr, b.x, b.y, b.z)){
        // (v323, М35) урон за удар растёт 1 → 8, удар раз в 0,2 с — чем дольше в огне, тем сильнее (fireDamageFor)
        if(!b._fireIn || b._fireIn.f !== fr){ damageSetFireIn(b, {f:fr, t:tick, hits:0}); }
        var hitsNow = Math.floor((tick - b._fireIn.t)/TICK_HZ/FIRE_HIT_SEC);
        var fsrc = nadeCanonType(fr.type) === "inc" ? "зажигательная" : "молотов";
        while(b._fireIn.hits < hitsNow && b.alive){ nadeCountFireHit(b._fireIn); if(b._fireIn.hits % 3 === 1) soundEv("sndBody", "burn", b.x, b.y); applyDamage(fr.thrower, b, Math.min(FIRE_HIT_MAX, b._fireIn.hits), fsrc, {source:fr, wkey:fireWkey(fr.type), from:{x:fr.x, y:fr.y}}); }
      } else if(b._fireIn && b._fireIn.f === fr){ damageSetFireIn(b, null); }
    });
  }
  for(var x=nadeFx.length-1;x>=0;x--) if(tick - nadeFx[x].born > 40) nadeFx.splice(x,1);
}


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function damageSetBlindBy(bot, value){ return bot._blindBy = value; }
function damageSetDmgBy(bot, value){ return bot._dmgBy = value; }
function damageSetFireIn(bot, value){ return bot._fireIn = value; }
function damageSetFlashDodge(b, awayAngle, untilTick){
  if(!b) return null;
  if(awayAngle == null){ b._flashDodge = null; return null; }
  var a = DM.wrapPi(awayAngle);
  b._flashDodge = {pt: {x: b.x + DM.cos(a)*200, y: b.y + DM.sin(a)*200, z: b.z}, angle: a, until: untilTick};
  return b._flashDodge;
}
function nadeCountFireHit(burn){ burn.hits++; }
function damageSetAlive(bot, value){ value = !!value; return bot.alive = value; }
function damageSetArmor(bot, value){ value = !!value; return bot.armor = value; }
function damageSetArmorHp(bot, value){ if(typeof value !== "number" || !isFinite(value)) return bot.armorHp; value = Math.max(0, Math.min(100, value)); return bot.armorHp = value; }
function damageSetBlindUntil(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.blindUntil = value; }
function damageSetDeaths(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.deaths = value; }
function damageSetHelmet(bot, value){ value = !!value; return bot.helmet = value; }
function damageSetHp(bot, value){ if(typeof value !== "number" || !isFinite(value)) return bot.hp; if(value < 0) value = 0; return bot.hp = value; }
function damageSetKills(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.kills = value; }
function damageSetRoundDmg(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.roundDmg = value; }
function damageSetRoundKills(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.roundKills = value; }
function damageRoundReset(b){ b._hurtT = 0; b._hurtFrom = null; b._ffFrac = 0; b._hitIn = null; b._hitOut = null; b._flashDodge = null; }
