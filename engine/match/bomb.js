// [хозяева: bombActAbort, bombActReset, bombDamageAt, bombFleePoint, bombSetFlee, bombSetStopPlantUntil, bombTick] ---------- бомба ----------
var DEFUSE_JUDGE = 0.3;   // (v519) с — ошибка оценки таймера игроком, проектное число
var PLANT_TICKS = Math.round(3.2*64), BOMB_TICKS = 40*64, DEFUSE_TICKS = 10*64, DEFUSE_KIT_TICKS = 5*64;
// (v271) Урон взрыва — как в CS2 после июля 2025: волна расходится по карте от бомбы, углы и
// стены её гасят (Valve «запекает» урон в карту, формулы не публикует). Числа — из наших демок
// (tools/pro/bomb_dmg.py: 1727 игроков в 347 взрывах на Ancient): урон по HP хорошо ложится на длину
// пути по навмешу от бомбы, а не на прямую — 182·exp(−путь²/(2·1091²)) в юнитах; медианы у про:
// путь 1500–1750 → 60, 1750–2000 → 37, 2000–2250 → 31, 2250–2500 → 17, 2500–3000 → 5; до ~500 — гибнут.
// Броня не учитывается отдельно: в демках урон по HP у игроков почти всегда в броне.
var BOMB_DMG = {max:182, sigma:1091/2.5, reach:2900/2.5};   // px (1 px = 2.5 юнита, PX_UNITS)
// (Р3.2 ход ш.2, 26.11) прервать плант / дефуз по причине из другого канала (ход: выбегает из огня) — запись полей бомбы только здесь.
// Порядок и тексты — прежние (были в engine/bot/move.js): пауза дефуза / планта 0,5 с, причина отмены планта, запись в журнал
function bombActAbort(bot, why, text){
  if(bot.defusing){ bot.defuseCooldownUntil = tick + 32; logEvent(bot.id+" прервал дефуз — " + text); }
  if(bot.planting){ if(typeof intentConstraintSet === "function") intentConstraintSet(bot, "noPlant", tick + 32, { why: why }); bot._plantAbort = {t:tick, why:why}; logEvent(bot.id+" прервал плант — " + text); }
  bombActReset(bot);
}
// сброс планта / дефуза (смерть, новый раунд, разминка) — те же две записи, что были у вызывающих
function bombActReset(b){ b.planting = false; b.defusing = false; b._defuseHeard = -9999; b._defuseStart = -9999; b._defuseCont = 0; }
// (изоляция, 27.11) где бомба для решений бота: T — своя бомба (знают всей командой); CT — по знанию команды (ctBombPos: увидели / оценка
// по сайту), не знают — null. Физика (урон взрыва, радиус дефуза) — от настоящей бомбы, без этого посредника
function bombKnownFor(b){ return !bomb ? null : (b && b.team === "CT") ? ctBombPos() : bomb; }
// src — откуда считать (по умолчанию настоящая бомба: физика урона); для решений CT — точка знания (bombKnownFor)
var BOMB_PATH_C = {k: "", m: {}};
function bombPathLen(x, y, src, tz){
  var S = src || bomb; if(!S) return Infinity;
  var own = S === bomb;
  var ek = own ? "" : (matchNum + ":" + roundNum + ":" + (typeof NAV_GRAPH_VER === "number" ? NAV_GRAPH_VER : 0) + ":" + (fires.length ? tick : 0) + "|" + Math.round(S.x) + "," + Math.round(S.y) + "," + (S.z == null ? "" : Math.round(S.z)));
  if(!own && BOMB_PATH_C.k !== ek){ BOMB_PATH_C.k = ek; BOMB_PATH_C.m = {}; }
  var C = own ? (bomb._pathC || (bomb._pathC = {})) : BOMB_PATH_C.m, k = Math.round(x/8)+","+Math.round(y/8)+(tz == null ? "" : ","+Math.round(tz/32));
  if(C[k] != null) return C[k];
  var L = Infinity;
  if(DM.hypot(x-S.x, y-S.y) < BOMB_DMG.reach){ var pts = pathPts(S.x, S.y, x, y, S.z, tz); if(pts.length) L = polyLen(pts); }
  C[k] = L;
  return L;
}
function bombDamageAt(x, y, src, tz){
  var L = bombPathLen(x, y, src, tz); if(!isFinite(L) || L >= BOMB_DMG.reach) return 0;
  return Math.round(BOMB_DMG.max * DM.exp(-L*L/(2*BOMB_DMG.sigma*BOMB_DMG.sigma)));
}
// куда бежать от бомбы: раньше все T бежали в свою точку сбора (tStage), даже
// если стояли по другую сторону сайта — и бежали ЧЕРЕЗ бомбу. Теперь — ближайшая
// по пути зона за радиусом взрыва; путь не должен проходить через сам взрыв,
// и подальше от известного врага (карта угроз)
// (v381, М134, владелец 16.10: «игроки недостаточно далеко отходят от бомбы и умирают от взрыва») по замеру (2 матча, Mirage и
// Ancient): все 7 смертей от взрыва — T с задачей «уход» на выбранной точке (11–62 px от неё), урон там 80–89 при HP 3–67. Точка
// выбиралась раз за раунд при полном HP с запасом всего 10 HP — потом бота ранили, а до самой точки он не доходит ровно. Теперь:
// запас FLEE_HP_MARGIN (v583a: заменено — наименьший урон, куда успеваю), точка пересчитывается, если HP упало, дальше 900 px тоже ищем (до досягаемости
// взрыва), а если не спасает ни одна — берём ту, где урон меньше всего (раньше — точка сбора, путь через сам взрыв)
var FLEE_MOVE = 300, FLEE_SPARE = 1.5, FLEE_DMG_STEP = 10, FLEE_SPOT = 16;   // проектные: запас времени, с; почти равный урон, HP; вокруг точки, px   // проектное число: урон в точке ухода не больше HP − 30 (бот встаёт не ровно в точку)
// (п.17 владельца 29.10) сколько идти до первой точки по своему пути к бомбе, откуда бомбу видно (оттуда сбивают дефуз выстрелом); шаг 16 ед.
function bombSightLen(b, bp){
  if(hasLOS(b.x, b.y, bp.x, bp.y, b.z)) return 0;
  var P = buildWaypointPath(b.baseX, b.baseY, b.z, bp.x, bp.y, 0, b.team, botLane(b)) || [], L = 0, px = b.baseX, py = b.baseY;
  for(var i = 0; i < P.length; i++){
    var qx = P[i][0], qy = P[i][1], sl = DM.hypot(qx-px, qy-py), n = Math.max(1, Math.ceil(sl/16));
    for(var k = 1; k <= n; k++){ var x = px + (qx-px)*k/n, y = py + (qy-py)*k/n;
      if(hasLOS(x, y, bp.x, bp.y, P[i][2] != null ? P[i][2] : b.z)) return L + sl*k/n; }
    L += sl; px = qx; py = qy;
  }
  return L;
}
function bombFleePoint(b){
  if(!bomb || bomb.state !== "planted") return null;
  // (изоляция, 27.11) откуда уходить — от бомбы по знанию (T — своя, CT — ctBombPos), не от настоящей
  var BK = bombKnownFor(b); if(!BK) return null;
  var F = b._flee;
  // (док 6, п.16: zont1x р11 — точку ухода посчитали, когда он был на TV (House), а уходить пришлось с T Ramp: 1305 ед. через всю карту вместо 154)
  // точка держится, пока боец рядом с местом, откуда её считали (FLEE_MOVE — проектное число); ушёл дальше — считается заново
  if(F && typeof F === "object" && F.round === roundNum && F.m === matchNum && F.pt && DM.hypot(b.x-F.x0, b.y-F.y0) <= FLEE_MOVE) return F.pt;
  // (v583a, Д6, владелец 17.11: «зачем терять HP, если можно встать туда, где урона меньше — а вдруг пикнут, а ты избит бомбой; "лишь бы выжить" —
  // только когда HP мало») точка — с наименьшим уроном среди тех, куда успеваю до взрыва (с запасом FLEE_SPARE), из почти равных (ступень
  // FLEE_DMG_STEP HP) — ближе по пути; урон — худший в FLEE_SPOT px вокруг точки (бот встаёт не ровно в неё; было: в точке 47, в 11 px — 71).
  // Было: ближайшая точка, где урон ≤ HP − 30 (при 100 HP — соглашался на 70). Путь — не через сам взрыв, подальше от известного врага
  var R = BOMB_DMG.sigma, best = null, bs = Infinity, leftS = bombTimeLeftTicks()/TICK_HZ, v = SPEED*weaponSpeedMul(b);
  if(!BZ.ids.length) beliefBuild();
  var badPts = (F && typeof F === "object" && F.round === roundNum && Array.isArray(F.bad)) ? F.bad : [];
  var dNow = DM.hypot(b.x-BK.x, b.y-BK.y);
  BZ.cent.forEach(function(c, i){
    if(!c) return;
    if(DM.hypot(c.x-BK.x, c.y-BK.y) > BOMB_DMG.reach + 100) return;
    var q = walk(c), dq = 0;
    if(!q || !navAt(q.x, q.y, q.z)) return;
    if(badPts.some(function(bp){ return DM.hypot(bp.x - q.x, bp.y - q.y) < 120; })) return;
    [[0, 0], [FLEE_SPOT, 0], [-FLEE_SPOT, 0], [0, FLEE_SPOT], [0, -FLEE_SPOT]].forEach(function(o){ dq = Math.max(dq, bombDamageAt(q.x + o[0], q.y + o[1], BK, q.z)); });
    var pts = pathPts(b.x, b.y, q.x, q.y, b.z);
    if(pts.length < 1) return;
    var L = polyLen(pts); if(L/v > leftS - FLEE_SPARE) return;   // не успеваю — не вариант
    var minD = Infinity;
    for(var k=1;k<pts.length;k++){ var dd = distToSeg(BK.x, BK.y, [pts[k-1][0], pts[k-1][1], pts[k][0], pts[k][1]]); if(dd < minD) minD = dd; }
    // старт уже внутри радиуса — путь неизбежно начинается в нём; штрафуем только если путь уходит к бомбе ближе, чем бот стоит сейчас
    var sc = Math.round(dq/FLEE_DMG_STEP)*1e5 + L + (minD < Math.min(R*0.75, dNow - 30) ? 900 : 0) + 600*beliefZoneKnownB(b, i);
    if(sc < bs){ bs = sc; best = q; }
  });
  bombSetFlee(b, {round:roundNum, m:matchNum, pt:best, hp:b.hp, x0:b.x, y0:b.y, active:(F && F.round === roundNum ? F.active : null), bad:badPts, badT:(F && F.round === roundNum ? F.badT : 0)});
  if(best && b._fleeLog !== roundNum){ b._fleeLog = roundNum; logEvent(b.id+": уходит от бомбы — "+calloutName(best.x, best.y)); }
  return best;
}
var bomb = null;
function resetBomb(){
  // план §8: носитель — по роли: IGL/поддержка чаще, энтри и AWP реже (им нужны свободные руки)
  var order = ["igl","support","lurker","awp","entry"];
  var carrier = null;
  order.forEach(function(r){ if(!carrier) carrier = bots.filter(function(b){ return b.team==="T" && b.tRole===r; })[0]; });
  carrier = carrier || bots.filter(function(b){ return b.team==="T"; })[0];
  bomb = {state:"carried", carrier:carrier, x:carrier.x, y:carrier.y, z:carrier.z, site:null, plantTick:-1, explodeTick:-1, tacticalDrop:null};
  bots.forEach(function(b){ b.planting = false; b.defusing = false; b.fakeUntil = 0; b.fakeHoldUntil = 0; retakeSetRetakeRole(b, null); b._defuseHeard = -9999; b._defuseStart = -9999; tradeEnd(b); taskSetFillLock(b, null); });
}
// (00_PLAN, прогон 184: Mirage м23 — 32 переноса «вне пола» у T Ramp, 1482,1281, бот шёл за бомбой) упавшее (бомба, оружие, гранаты, кит) — на пол
// навмеша: место смерти — рисуемая позиция (b.x: стрейф, отход от стены) и разброс предметов ±8 бывают в стене; там — ближайшая точка
// ближайшего участка (в 40 ед., как перенос navSnap и точка поста setPost)
function dropOnFloor(x, y, z){
  if(navAt(x, y)) return {x:x, y:y};
  var a = navFloorNear(x, y, 40, function(q){ return z == null || Math.abs(q.z - z) <= JUMP_UP; }); if(!a) return {x:x, y:y};
  var c = navClampInto(a, x, y); return {x:c.x, y:c.y};
}
function dropBomb(b, tacWhy){
  if(bomb && bomb.state === "carried" && bomb.carrier === b){
    var dp = dropOnFloor(b.x, b.y, b.z); bomb.state = "dropped"; bomb.x = dp.x; bomb.y = dp.y; navSetZ(bomb, b.z); bomb.carrier = null;
    if(tacWhy){
      bomb.tacticalDrop = { by: b.id, tick: tick, round: roundNum, why: tacWhy, zone: calloutName(dp.x, dp.y), x: dp.x, y: dp.y, z: b.z };
      logEvent(b.id + " тактически оставил C4 (" + bomb.tacticalDrop.zone + " — " + tacWhy + ")");
      voiceLog("T", "tdrop" + roundNum, b.id, "оставил C4 в безопасности (" + bomb.tacticalDrop.zone + "), " + tacWhy);
    } else {
      bomb.tacticalDrop = null;
      logEvent(b.id+" погиб с бомбой — C4 на земле");
    }
  }
}
function c4Suitability(b, tt, ts){
  if(!b || !b.alive || b.team !== "T") return { avoid: true, penalty: 9999, clutch: false };
  ts = ts || bots.filter(function(o){ return o.team === "T" && o.alive; });
  tt = tt || (typeof teamTac !== "undefined" ? teamTac.T : null);
  var secLeft = typeof ROUND_TIME_SEC === "number" ? (ROUND_TIME_SEC - (simTime - roundStartTime)) : 60;
  var isClutchOrBroken = !tt || ts.length <= 2 || !!tt.saving || !!tt.rebound || !!tt.fewGo || !!tt.soloGo || secLeft < 35;
  var penalty = 0, diverting = false;
  if(!isClutchOrBroken && tt.site && SITES && SITES[tt.site]){
    var other = tt.site === "A" ? "B" : "A", sMain = SITES[tt.site], sOther = SITES[other];
    var pTag = b.post && b.post.tag ? String(b.post.tag) : "";
    var ptCheck = (b.post && b.post.x != null) ? b.post : { x: b.baseX != null ? b.baseX : b.x, y: b.baseY != null ? b.baseY : b.y };
    var ptDivert = !!(sOther && DM.hypot(ptCheck.x - sOther.x, ptCheck.y - sOther.y) + 250 < DM.hypot(ptCheck.x - sMain.x, ptCheck.y - sMain.y));
    var isDivertRole = (b.tRole === "lurker") || !!(tt.tac && tt.tac.style === "fake" && tt.phase === "setup" && (b.tRole === "support" || b.tRole === "lurker"));
    var isDivertTag = /^(fake|lurk|probe)/.test(pTag) && ptDivert;
    var divertOwn = tt.phase === "setup" ? (isDivertRole || isDivertTag) : isDivertTag;
    if(divertOwn){
      var mainMates = ts.filter(function(o){
        if(o === b || !o.alive) return false;
        var oTag = o.post && o.post.tag ? String(o.post.tag) : "";
        var oPt = (o.post && o.post.x != null) ? o.post : o;
        var oPtDiv = !!(sOther && DM.hypot(oPt.x - sOther.x, oPt.y - sOther.y) + 250 < DM.hypot(oPt.x - sMain.x, oPt.y - sMain.y));
        var oDivRole = (o.tRole === "lurker") || !!(tt.tac && tt.tac.style === "fake" && tt.phase === "setup" && (o.tRole === "support" || o.tRole === "lurker"));
        var oDivTag = /^(fake|lurk|probe)/.test(oTag) && oPtDiv;
        return !(tt.phase === "setup" ? (oDivRole || oDivTag) : oDivTag);
      });
      if(mainMates.length >= 2) diverting = true;
    }
  }
  if(diverting) penalty += 900;
  if(b.tRole === "entry" || b.tRole === "awp") penalty += 250;
  if(b._sawEnemy || b._fc) penalty += 350;
  if((b.hp || 100) < 35) penalty += 150;
  return { avoid: diverting, penalty: penalty, clutch: isClutchOrBroken };
}
function tacticalDropBomb(b, why){
  if(!bomb || bomb.state !== "carried" || bomb.carrier !== b || !b || !b.alive || b.planting || b._sawEnemy) return false;
  dropBomb(b, why || "контроль карты");
  return bomb.state === "dropped" && !bomb.carrier;
}
// звук дефуза слышат T в радиусе 700px — именно звук, а не "всезнание":
// T, которые не рядом, про дефуз не знают
// (Г1, 04.11, разбор отметок п.4) сколько секунд этому CT до снятия бомбы — одно место для всех оценок «успеем ли» (сейв, сбор ретейка,
// дефузер, ниндзя, контакт): уже дефузит — остаток дефуза (раньше и ему считали полные 10 с — сейв всей команды при начатом дефузе);
// иначе путь по навмешу (раньше в части мест — прямая × 1,3 / 1,2) + время дефуза. from — точка, откуда считать (точка сбора), иначе — сам бот
function defuseEta(b, from){
  if(b.defusing) return Math.max(0, (b.defuseUntil - tick)/TICK_HZ);
  // (Г3, 04.11, разбор отметок п.32: роль дефузера CT4 ↔ CT2 каждые 0,5 с) время — по кратчайшему пути навмеша: путь команды (обход мест,
  // где ждут врага) меняется вместе со знанием и прыгал между двумя маршрутами (Kitchen ↔ Apartments) — оценка «кто раньше» скакала
  // (00_PLAN п.3б) путь — с высотой бота и бомбы (pathPts без высоты брал этаж наугад: оценка у стоящего бота 9,9 → 16,7 с, м11 р8)
  var T = bombKnownFor(b); if(!T) return Infinity;   // (изоляция) цель — по знанию CT (ctBombPos); не знают где — не оценить
  return evalTravel(b, T, {from: from || undefined, targetZ: T.z, padSec: (b.kit ? DEFUSE_KIT_TICKS : DEFUSE_TICKS)/TICK_HZ}).sec;
}
var DEFUSE_HEAR = 700;
var DEFUSE_R = 30;
function defuseSees(b){
  var fv = visFloorAt(b.baseX, b.baseY, b.z); if(b.z != null && Math.abs(fv - b.z) > JUMP_UP) fv = b.z;
  var fb = visFloorAt(bomb.x, bomb.y, bomb.z), az = b._area && navArea(b._area); if(bomb.z != null && Math.abs(fb - bomb.z) > JUMP_UP) fb = bomb.z;
  return !visWallHit(b.baseX, b.baseY, bomb.x, bomb.y) && visMarch(b.baseX, b.baseY, fv + VIS_EYE.crouch, bomb.x, bomb.y, fb + 8);
}
var ESC_MAX_SEC = 8;   // (05.11) ESC_WAIT_SEC (8 с всем) убран — сколько ждать сопровождающего, по ситуации (brain-t, ответ владельца 10)
var DEFUSE_KEEP = 2, DEFUSE_NEAR = 200;   // (v555) с — слова владельца; ед. — проектное число
var UTIL_WAIT = 7, UTIL_WAIT_RUSH = 2.5, UTIL_AT_ENTRY = 140, UTIL_MIN_LEFT = 25;   // (v363) 7 с — между медианой 2,7 и 75 % 6,6 с у про (последняя граната → заход первого), 25 с до конца — уже не ждут   // (v346) ждать свои гранаты на выходе — проектные числа   // (v342) сопровождение носителя — проектные числа
function defuseSound(ct){
  bots.forEach(function(o){
    if(!o.alive || o.team !== "T") return;
    // (v519, пак 09.11 п.19; А-36 + D5 §7.5) звук — от дефузера (с hearPos и учётом 3D-этажа/стен)
    var dD = DM.hypot(o.x-bomb.x, o.y-bomb.y);
    var dzD = (o.z != null && ct.z != null) ? Math.abs(o.z - ct.z) : 0;
    if(dzD > 95) return;
    var occD = (dzD > 70) || !hasLOS(o.x, o.y, ct.x, ct.y, o.z, ct.z);
    var dEff = dzD > 40 ? DM.hypot(dD, dzD * 0.85) : dD;
    if(dEff < (occD ? DEFUSE_HEAR * 0.78 : DEFUSE_HEAR)){
      if(tick - (o._defuseHeard || -9999) > 96) o._defuseStart = tick;
      o._defuseHeard = tick;
      var hpD = hearPos(o, ct.x, ct.y, tick*13 + o.id.charCodeAt(0)*7, occD, ct.z) || {x:ct.x, y:ct.y};
      knowHear(o, {x:hpD.x, y:hpD.y, z:ct.z, tick:tick, team:"CT", kind:"defuse", occl:occD});
    }
  });
}
// (6) звук дефуза длится, пока дефузят: T рядом слышат, что он продолжается
// (фейк — короткий "тап" и тишина). По этому и отличают фейк от настоящего
function defuseContTick(){
  if(!bomb || bomb.state !== "planted") return;
  var dfz = bots.filter(function(o){ return o.alive && o.defusing; })[0];
  if(!dfz || tick % 8) return;
  bots.forEach(function(o){
    if(!o.alive || o.team !== "T") return;
    var dD = DM.hypot(o.x-bomb.x, o.y-bomb.y);
    var dzD = (o.z != null && dfz.z != null) ? Math.abs(o.z - dfz.z) : 0;
    if(dzD > 95) return;
    var occD = (dzD > 70) || !hasLOS(o.x, o.y, dfz.x, dfz.y, o.z, dfz.z);
    var dEff = dzD > 40 ? DM.hypot(dD, dzD * 0.85) : dD;
    if(dEff < (occD ? DEFUSE_HEAR * 0.78 : DEFUSE_HEAR)){
      o._defuseCont = tick;
      var hpD = hearPos(o, dfz.x, dfz.y, tick*13 + o.id.charCodeAt(0)*7, occD, dfz.z) || {x:dfz.x, y:dfz.y};
      knowHear(o, {x:hpD.x, y:hpD.y, z:dfz.z, tick:tick, team:"CT", kind:"defuse", occl:occD});
    }
  });
}
// T решают, бежать ли на звук дефуза сейчас: если время позволяет — ~0.8с
// ждут, продолжается ли звук (настоящий дефуз) или стих (фейк — CT ждут пика).
// Не успевают — бегут сразу (тогда фейк их и ловит). Агрессивный — иногда сразу
// T может успеть к бомбе за время дефуза (по знанию CT): свежая инфа (≤ 8 с) — путь до бомбы бегом короче дефуза; нет свежей инфы — может
function ctDefuseThreat(dTicks){
  var BL = kvLast("CT"), BP = ctBombPos(); if(!BP) return true;   // (изоляция) бомба — по знанию CT
  return bots.some(function(t){ if(t.team !== "T" || !t.alive) return false; var e = BL[t.id];
    if(!e || tick - e.tick > 8*TICK_HZ) return true;
    return evalTravel(e, BP, {noWeapon: true, targetZ: BP.z}).ticks < dTicks; });
}
// (тактика 30.10, задание владельца: «T не должны на звук дефуза выходить всей командой; один проверяет / провоцирует, остальные
// поддерживают; не пикать на каждый звук»; PRO_PLAY 6ж) ответ: "all" — все на бомбу (дефуз идёт дальше первого звука — настоящий, или
// ждать нельзя: не успеем, если он настоящий), "bait" — один выглядывает проверить (байт-пик), остальные держат места; false — не выходим.
// Было: true / false, на true шли все в 1100 ед.; «горячий» T шёл без раздумий по монетке (0,25 × агрессия) — снято
var BAIT_MAX = 2;   // байт-пиков за раунд — проектное число (6ж: «сколько раз байтят — не расписано»)
// (изоляция, 27.11; аудит C4-D) что знают T о дефузе — одно место для решений T (уход, сейв, антидефуз, нож, гранаты): слышали звук дефуза
// или им сказали «дефузят!» (знание бота know.defuseT — knowHearing / knowCall; звук — модель проекта defuseSound / defuseContTick, радиус
// DEFUSE_HEAR) — в пределах секунды, как у проверки гранат на дефуз; или видят дефузящего CT. start — первый услышанный звук начала этой
// попытки (_defuseHeard). Истинное defusing / defuseUntil дефузера не читается
function tDefuseKnow(ts){
  var seen = null, last = -1e9, start = -1e9;
  ts.forEach(function(t){ (t._visible || []).forEach(function(e){ if(!seen && e.alive && e.defusing) seen = e; });
    var d = t.know && t.know.defuseT; if(d !== undefined && d > last) last = d;
    if(t._defuseHeard != null && t._defuseHeard > start) start = t._defuseHeard; });
  return {on: !!seen || tick - last <= TICK_HZ, seen: seen, last: last, start: start};
}
// где сбивать дефуз по знанию этого T: видимый дефузер — его место; иначе — откуда слышен звук дефуза (≤ 1 с); нет — null
function tDefusePt(b){
  var V = (b._visible || []).filter(function(e){ return e.alive && e.defusing; })[0]; if(V) return {x: V.x, y: V.y, z: V.z, id: V.id};
  var H = b.heardSound; return H && H.kind === "defuse" && tick - H.tick <= TICK_HZ ? {x: H.x, y: H.y, z: H.z, id: null} : null;
}
function tDefuseGo(tt, ts){
  var heard = ts.filter(function(b){ return tick - (b._defuseHeard||-9999) < 110; });
  var voiceDef = !heard.length ? ts.filter(function(b){ return b.know && b.know.defuseT != null && tick - b.know.defuseT < 110; }) : [];
  if(!heard.length && !voiceDef.length) return false;
  var sigs = heard.length ? heard : voiceDef;
  var h0 = heard.length
    ? Math.max.apply(null, heard.map(function(b){ return (b._defuseStart != null && b._defuseStart > -9999) ? b._defuseStart : b._defuseHeard; }))
    : Math.max.apply(null, voiceDef.map(function(b){ return b.know.defuseT; }));
  var cont = ts.some(function(b){ return (b._defuseCont||-9999) > h0 + 36; });
  if(cont){ if(tt._dfRead !== h0){ tt._dfRead = h0; voiceLog("T", "dfreal"+h0, sigs[0].id, "дефуз не прекращается — настоящий, все на бомбу!"); } return "all"; }
  var kitGuess = DEFUSE_KIT_TICKS;   // (изоляция, 27.11; аудит C4-D) кита у врага игрок не видит — худший случай (было: истинный тип закупа CT)
  var near = sigs.slice().sort(function(a, c){ return pathLenTo(a, bomb.x, bomb.y) - pathLenTo(c, bomb.x, bomb.y); })[0];
  var travel = evalTravel(near, bomb, {targetZ: bomb.z}).ticks;
  var canWait = travel + 60 < kitGuess && bombTimeLeftTicks() > kitGuess + 40;
  if(!canWait) return "all";                                                // если настоящий — иначе не успеть: идут все
  if(voiceDef.length && !heard.length) return "all";
  if(tick - h0 < 52){                                                       // слушают ~0,8 с; один может выглянуть проверить
    if(tt._baitH0 === h0) return "bait";
    if((tt._baitN && tt._baitN.round === roundNum ? tt._baitN.n : 0) >= BAIT_MAX) return false;
    var bt = tDefuseBaiter(ts); if(!bt) return false;                       // некому без размена — слушают
    tt._baitH0 = h0; tt._baiter = bt.id; tt._baitN = {round: roundNum, n: (tt._baitN && tt._baitN.round === roundNum ? tt._baitN.n : 0) + 1};
    return "bait";
  }
  if(tt._dfFake !== h0){ tt._dfFake = h0; voiceLog("T", "dffake"+h0, near.id, "тапнул и замолчал — фейк, не выходим, держим углы"); }
  return false;
}
// кто выглядывает проверить дефуз: ближе всех (по пути до точки, откуда видно бомбу — bombSightLen, 170) из тех, кто не в бою и не ставит,
// и рядом с кем есть свой (≤ TRADE_R) — размен, если за звуком ждут с прицелом
function tDefuseBaiter(ts){
  var C = ts.filter(function(b){ return !b.planting && !b._sawEnemy && DM.hypot(b.x-bomb.x, b.y-bomb.y) < 1100 &&
    ts.some(function(o){ return o !== b && nearP(o.x, o.y, o.z, b.x, b.y, b.z, TRADE_R); }); });
  C.sort(function(a, c){ return bombSightLen(a, bomb) - bombSightLen(c, bomb); });
  return C[0] || null;
}
function bombTimeLeftTicks(){ return bomb && bomb.state==="planted" ? bomb.explodeTick - tick : Infinity; }

// (v414, М155) почему носитель сейчас не начинает плант — одно место: читает bombTick (null — начинает) и подпись «почему» (nav-zones).
// Порядок проверок и условия — прежние (v263, Б2: в огне не начинают)
function plantBlock(c, tac, site){
  if(!site) return "нет сайта у тактики";
  if(tac.phase === "setup") return "фаза setup";
  if(c.state !== "patrol") return "состояние " + c.state + ", не patrol";
  if(c._sawEnemy && c._nearestEnemyDist < 500) return "видит врага в " + Math.round(c._nearestEnemyDist);
  if(!canPlantAt(tac.site, c.baseX, c.baseY)) return "не на сайте / не на месте про";
  var npU = typeof intentConstraintUntil === "function" ? intentConstraintUntil(c, "noPlant") : 0;
  if(npU > tick) return "запрет после срыва ещё " + ((npU - tick)/TICK_HZ).toFixed(1) + " с";
  if(inFire(c.baseX, c.baseY, c.z)) return "в огне";
  if(typeof plantSpotState === "function"){
    var ps = plantSpotState(tac, c);
    if(!ps.ok && !ps.emergency) return ps.why || "точка планта невалидна";
    if(ps.ok && !ps.emergency){
      var atGoal = ps.dist <= 22 || (c.atPost && c.post && c.post.tag === "plantspot" && ps.dist <= 32);
      if(!atGoal) return "идёт к точке планта (" + Math.round(ps.dist) + " px)";
    }
  }
  return null;
}
function bombTick(){
  if(!bomb) return;
  if(bomb.state === "carried"){
    var c = bomb.carrier;
    if(!c || !c.alive){ if(c && c.planting) soundEv("sndBomb", "stopPlant", c.baseX, c.baseY); dropBomb(c); return; }
    bomb.x = c.x; bomb.y = c.y; navSetZ(bomb, c.z);
    // плант: носитель на сайте цели во время execute, врага прямо сейчас не видит
    var tac = teamTac.T;
    var site = tac && SITES[tac.site];
    if(c.planting){
      // (7) по нему стреляют, а плант ещё далеко не закончен — бросает плант и
      // отвечает (раньше доставлял бомбу под огнём, не отстреливаясь). Если
      // осталось меньше ~0.8с или стрелок далеко и мажет — дожимает плант
      if(c._shotAtT && tick - c._shotAtT < 12 && c.plantUntil - tick > 0.8*TICK_HZ){
        var hitRecent = c._hurtT && tick - c._hurtT < 20;
        var visThreat = (c._visible || []).filter(function(e){ return e.alive && DM.hypot(e.x-c.x, e.y-c.y) < 700; })[0];
        var hsShot = c.heardSound && c.heardSound.team !== c.team && (c.heardSound.kind === "shots" || c.heardSound.kind === "hit") && tick - c.heardSound.tick < 16;
        var dSnd = hsShot ? DM.hypot(c.heardSound.x-c.x, c.heardSound.y-c.y) : Infinity;
        if(hitRecent || visThreat || dSnd < 700){
          var whyLbl = hitRecent ? "попали" : visThreat ? ("вижу " + visThreat.id + " в " + Math.round(DM.hypot(visThreat.x-c.x, visThreat.y-c.y))) : ("выстрел рядом в " + Math.round(dSnd));
          c.planting = false; if(typeof intentConstraintSet === "function") intentConstraintSet(c, "noPlant", tick + 1.2*TICK_HZ, { why: "shot" }); c._fakePlantAt = 0; c._plantAbort = {t:tick, why: "стреляют: " + whyLbl};
          soundEv("sndBomb", "stopPlant", c.baseX, c.baseY);
          if(!c._prV || tick - c._prV > 8*TICK_HZ){ c._prV = tick; logEvent(c.id+": по мне стреляют — бросил плант, отвечаю"); }
          return;
        }
      }
      // фейк-плант: начал ставить — CT слышат и выходят сбивать — прервал
      if(c._fakePlantAt && tick >= c._fakePlantAt){
        c.planting = false; c._fakePlantAt = 0; if(typeof intentConstraintSet === "function") intentConstraintSet(c, "noPlant", tick + 90, { why: "fake" }); c._plantAbort = {t:tick, why:"фейк-плант"};
        soundEv("sndBomb", "stopPlant", c.baseX, c.baseY);
        voiceLog("T", "fakeplant", c.id, "фейк-плант — сейчас выйдут сбивать, держите!");
        return;
      }
      if(tick >= c.plantUntil){
        c.planting = false;
        bomb.state = "planted"; bomb.site = tac.site; bomb.x = c.baseX; bomb.y = c.baseY; bomb.z = c.z;   // (v353) высота — для «видно ли бомбу» при дефузе
        soundEv("sndBomb", "planted", c.baseX, c.baseY);
        bomb.plantTick = tick; bomb.explodeTick = tick + BOMB_TICKS; bomb.carrier = null;
        if(typeof teamTac !== "undefined" && teamTac.T) teamTac.T.saving = false;
        economySetMoney(c, Math.min(MAX_MONEY, c.money + 300));
        if(typeof ecoKnowBonus === "function") ecoKnowBonus(c, 300);
        logEvent(c.id+" заложил бомбу на "+tac.site+" (+$300)", true);
        feedEvent("bomb", c.id+" заложил бомбу на "+tac.site);
      }
      return;
    }
    // Плант: на сайте, в патруле; видимый враг мешает только если он близко
    // (раньше любой видимый CT через полкарты — и носитель стоял на точке
    // планта до конца раунда: это и были почти все проигрыши T по времени)
    if(!plantBlock(c, tac, site) && !DEMOV.on){   // (v571) раунд из демки: плант — по демке (demo)
      c.planting = true; c.plantUntil = tick + PLANT_TICKS; intentProposeMove(c, [], "bomb", 0); soundEv("sndBomb", "plant", c.baseX, c.baseY);
      // (Т5-P1, F2) контекстный фейк-плант: рядом свежий CT (слышит писк), есть союзник на прикрытии, носитель жив и здоров, времени хватает
      if(c._fakePlanted !== roundNum){
        var BLf = kvLast("T"), ctNearF = false;
        for(var eF in BLf){ if(tick - BLf[eF].tick < 4*TICK_HZ && DM.hypot(BLf[eF].x-c.x, BLf[eF].y-c.y) < 700) ctNearF = true; }
        var mateF = bots.some(function(o){ return o !== c && o.alive && o.team === "T" && DM.hypot(o.x-c.x, o.y-c.y) < 350; });
        if(ctNearF && mateF && !c._sawEnemy && c.hp > LOW_HP && bombTimeLeftTicks() && (ROUND_TIME_SEC - (simTime - roundStartTime)) > 25){
          c._fakePlanted = roundNum; c._fakePlantAt = tick + 64;
        }
      }
      logEvent(c.id+" закладывает бомбу на "+tac.site+"…");
      // звук планта (писк C4): CT рядом (≤520px, или ≤850 по прямой видимости) слышат
      // и сразу говорят в войс — это самый сильный повод для колла/ротации
      // (v242) команда узнаёт из войса услышавшего («ставят B!» — teamChannel), а не сразу
      bots.forEach(function(o){
        if(o.team !== "CT" || !o.alive) return;
        var dH = DM.hypot(o.x-c.x, o.y-c.y);
        var dzP = (o.z != null && c.z != null) ? Math.abs(o.z - c.z) : 0;
        var dEffP = dzP > 40 ? DM.hypot(dH, dzP * 0.85) : dH;
        var occP = (dzP > 70) || !hasLOS(o.x, o.y, c.x, c.y, o.z, c.z);
        if(dEffP < 520 || (dEffP < 850 && !occP)){
          var hpP = hearPos(o, c.x, c.y, tick*19 + o.id.charCodeAt(0)*11, occP, c.z) || {x:c.x, y:c.y};
          knowHear(o, {x:hpP.x, y:hpP.y, z:c.z, tick:tick, team:"T", src:c.id, kind:"plant", occl:occP});
        }
      });
    }
  } else if(bomb.state === "dropped"){
    // подбирает живой T, пробежавший рядом, с учётом контекста C4 (не на отвлекающем векторе при живой основной группе)
    var aliveTs = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var isTacDrop = !!(bomb.tacticalDrop && bomb.tacticalDrop.round === roundNum);
    var tdFetch = teamTac.T && teamTac.T.fetchId;
    var allowTacAny = !!(isTacDrop && tdFetch && tick - bomb.tacticalDrop.tick >= 96);
    var pick = (isTacDrop && !tdFetch) ? null : aliveTs.filter(function(b){
      if(DM.hypot(b.baseX-bomb.x, b.baseY-bomb.y) >= 36) return false;
      if(!navSameFloorZ(b.z, bomb.z, FLOOR_TIER_Z)) return false;
      var suit = c4Suitability(b, teamTac.T, aliveTs);
      if(b.id !== tdFetch){
        if(suit.avoid) return false;
        if(!suit.clutch && (b.tRole === "entry" || b.tRole === "awp")) return false;
      }
      if(isTacDrop && b.id !== tdFetch && !allowTacAny) return false;
      return true;
    })[0];
    if(pick){ bomb.state = "carried"; bomb.carrier = pick; bomb.tacticalDrop = null; logEvent(isTacDrop ? (pick.id + " забрал оставленную C4 под выход") : (pick.id + " подобрал бомбу")); }
  } else if(bomb.state === "planted"){
    if(roundState === "live" && tick % 64 === 0 && typeof knowBombBeep === "function" && typeof hearPos === "function"){
      bots.forEach(function(o){
        if(!o.alive || o.team !== "CT") return;
        var dB = DM.hypot(o.x - bomb.x, o.y - bomb.y), dzB = (o.z != null && bomb.z != null) ? Math.abs(o.z - bomb.z) : 0;
        var dEffB = dzB > 40 ? DM.hypot(dB, dzB * 0.85) : dB;
        var occB = (dzB > 70) || !hasLOS(o.x, o.y, bomb.x, bomb.y, o.z, bomb.z);
        var hidB = occB || (typeof smokeBlocks === "function" && smokeBlocks(o.x, o.y, bomb.x, bomb.y, (o.z != null ? o.z : 0) + VIS_EYE.stand, bomb.z + 8));
        if(hidB && dEffB < (occB ? 220 : 320)){
          var hpB = hearPos(o, bomb.x, bomb.y, tick*17 + o.id.charCodeAt(0)*13, occB, bomb.z) || {x:bomb.x, y:bomb.y};
          knowBombBeep(o, {x:hpB.x, y:hpB.y, z:bomb.z, tick:tick, occl:occB});
        }
      });
    }
    var def = bots.filter(function(b){ return b.defusing && b.alive; })[0];
    if(def){
      // увидел врага посреди дефуза: если время терпит — бросает дефуз и дерётся,
      // если впритык — дефузит "на удачу"
      var need = def.defuseUntil - tick;
      if((def.defuseUntil - tick) % 64 === 0) defuseSound(def);
      // дефуз в огне продолжается, если HP хватает дожить до конца, — fireCommit, прерывает выход из огня (v263)
      // (v555, владелец 11.11: «дефузящий реагирует по-разному: осталось ~2 с — не реагирует на контакт; есть время — может выйти, убить и
      // доделать») и по нему попали / рядом шаги врага (≤ DEFUSE_NEAR ед., ≤ 1 с) — бросает, если до конца дефуза больше DEFUSE_KEEP с и бомба
      // ждёт (как при виде врага); впритык — дефузит дальше
      var hsD = def.heardSound, hitD = (def._hitIn || []).some(function(h){ return tick - h[0] < 32; });
      var nearD = hsD && hsD.team === "T" && !hearIsNadeObj(hsD) && hsD.kind !== "nade" && tick - hsD.tick < TICK_HZ && DM.hypot(hsD.x-def.x, hsD.y-def.y) < DEFUSE_NEAR;
      if(((def._sawEnemy && def.contactStreak > 6) || hitD || nearD) && need > DEFUSE_KEEP*TICK_HZ && bombTimeLeftTicks() > need + 192){
        def.defusing = false; def.defuseCooldownUntil = tick + 96; logEvent(def.id+" прервал дефуз — враг рядом");
      } else if(tick >= def.defuseUntil){
        def.defusing = false; bomb.state = "defused"; soundEv("sndBomb", "defused", bomb.x, bomb.y);
        economySetMoney(def, Math.min(MAX_MONEY, def.money + 300));
        if(typeof ecoKnowBonus === "function") ecoKnowBonus(def, 300);
        logEvent(def.id+" обезвредил бомбу (+$300)", true);
        feedEvent("defuse", def.id+" обезвредил бомбу"+(bots.some(function(o){ return o.team==="T" && o.alive; }) ? " под носом у T" : ""));
        endRound("CT", "defuse");
      }
    } else {
      // (v353, отметка владельца: kyousuke дефузил через ящик в 41 ед. от бомбы — T не мог его увидеть) дефуз — ближе DEFUSE_R ед. карты
      // (~75 ед. игры: «использовать» в Source — до ~72) и только если бомбу видно из глаз присевшего (без стен и ящиков)
      // (v519, пак 09.11 п.22; А-23) дефузит назначенный ретейком (updateRetake, 180: раньше всех снимет бомбу — путь + дефуз с китом / без), если он
      // у бомбы; иначе — кто у бомбы (раньше — первый по списку ботов). Перед стартом — успеет ли, по своей оценке времени: игрок оценивает таймер по
      // писку и может ошибиться на доли секунды (владелец: «может не хватить 0,001 секунды»): ошибка — DEFUSE_JUDGE с × (1,5 − дисциплина), знак — жребий;
      // по оценке не успевает — не садится (сам таймер бомбы и дефуз — точные)
      var atB = bots.filter(function(b){ return b.team==="CT" && b.alive && b.state==="patrol" && DM.hypot(b.baseX-bomb.x, b.baseY-bomb.y) < DEFUSE_R && (b.z == null || bomb.z == null || Math.abs(b.z - bomb.z) <= FLOOR_TIER_Z) && defuseSees(b); });
      var cand = (bomb.retake && atB.filter(function(b){ return b.id === bomb.retake.defId; })[0]) || atB[0];
      var dTicks = cand ? (cand.kit ? DEFUSE_KIT_TICKS : DEFUSE_TICKS) : 0;
      if(cand && !cand.defusing && cand._djT !== bomb.plantTick){ cand._djT = bomb.plantTick;
        var err = (hashRand(bomb.plantTick*13 + cand.id.charCodeAt(cand.id.length-1)*7) - 0.5)*2*DEFUSE_JUDGE*(1.5 - prof(cand, "disc"));
        cand._djErr = err; }
      if(cand && bombTimeLeftTicks()/TICK_HZ + (cand._djErr || 0) < dTicks/TICK_HZ){ if(cand._djLog !== bomb.plantTick){ cand._djLog = bomb.plantTick; logEvent(cand.id+": по таймеру не успеваю дефузнуть — не сажусь"); } cand = null; }
      var tLeftAlive = bots.some(function(o){ return o.team==="T" && o.alive; });
      if(!tLeftAlive && cand){ cand.fakeUntil = 0; cand.fakeHoldUntil = 0; cand.defuseCooldownUntil = 0; }
      if(cand && cand.fakeUntil && tick < cand.fakeUntil){ /* идёт фейк — ждём */ }
      else if(cand && cand.fakeHoldUntil && tick < cand.fakeHoldUntil){ /* после фейка держит угол */ }
      else if(cand && tick >= (cand.defuseCooldownUntil||0) && (!cand._sawEnemy || bombTimeLeftTicks() < dTicks+64)){
        var smokePending = tLeftAlive && !smokeCovered(bomb.x, bomb.y, "CT", bomb.z) && (
          (typeof nadeFlags !== "undefined" && nadeFlags.defSmoke && tick - nadeFlags.defSmoke < 2.2*TICK_HZ) ||
          (typeof nadesInAir !== "undefined" && (nadesInAir || []).some(function(n){
            if(n.type !== "smoke" || n.team !== "CT") return false;
            var nx = n.tx != null ? n.tx : n.aimX, ny = n.ty != null ? n.ty : n.aimY;
            return nx != null && DM.hypot(nx - bomb.x, ny - bomb.y) < 150;
          }))
        );
        if(smokePending && bombTimeLeftTicks() > dTicks + 2.5*TICK_HZ){
          /* ждём раскрытия брошенного смока на бомбу */
        } else {
          var inSmokeNow = smokeCovered(bomb.x, bomb.y, "CT", bomb.z);
          var hasCoverMate = bots.some(function(o){ return o !== cand && o.alive && o.team === "CT" && DM.hypot(o.x - bomb.x, o.y - bomb.y) < 550; });
          var doFake = tLeftAlive && !bomb.fakeDone && bombTimeLeftTicks() > dTicks + 5*TICK_HZ;
          if(doFake){ doFake = ctDefuseThreat(dTicks); }
          if(doFake && inSmokeNow && hasCoverMate && prof(cand, "disc") < 0.75) doFake = false;
          if(doFake){
            bomb.fakeDone = true;
            cand.fakeUntil = tick + 26; cand.fakeHoldUntil = tick + 26 + 110;
            intentProposeMove(cand, [], "bomb", 0);
            soundEv("sndBomb", "defuse", cand.baseX, cand.baseY);
            defuseSound(cand);
            logEvent(cand.id+" фейк-дефуз — ловит пик на звук");
          } else if(!DEMOV.on){   // (v571) раунд из демки: дефуз — по демке (demo)
            cand.defusing = true; cand.defuseUntil = tick + dTicks; soundEv("sndBomb", "defuse", cand.baseX, cand.baseY);
            intentProposeMove(cand, [], "bomb", 0);
            defuseSound(cand);
            logEvent(cand.id+" дефузит"+(cand.kit?" с китом (5с)":" без кита (10с)")+(inSmokeNow?" в смоке":"")+"…");
          }
        }
      }
    }
  }
}


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function bombSetFlee(bot, value){ return bot._flee = value; }
function bombSetFleeActive(bot, key){
  var F = (bot._flee && typeof bot._flee === "object" && bot._flee.round === roundNum) ? bot._flee : {round:roundNum, m:matchNum, pt:bot._fleePt || null, hp:bot.hp, x0:bot.x, y0:bot.y, bad:[], badT:0};
  F.active = key;
  return bombSetFlee(bot, F);
}
function bombMarkFleeBad(bot, pt){
  var F = (bot._flee && typeof bot._flee === "object" && bot._flee.round === roundNum) ? bot._flee : {round:roundNum, m:matchNum, pt:null, hp:bot.hp, x0:bot.x, y0:bot.y, active:null, bad:[], badT:0};
  if(!Array.isArray(F.bad)) F.bad = [];
  if(pt) F.bad.push({x: pt.x, y: pt.y});
  F.badT = tick; F.pt = null; F.active = null;
  return bombSetFlee(bot, F);
}
function bombSetStopPlantUntil(bot, value){
  if(typeof intentConstraintSet === "function") intentConstraintSet(bot, "stopPlant", value);
  return value;
}
