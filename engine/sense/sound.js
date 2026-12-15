// [хозяева: emitSound, soundSetBlind, soundSetOnPistol] ======================= ЗВУК: направление, стены, новые источники =======================
// Как слышит человек в CS2: НАПРАВЛЕНИЕ понятно довольно точно (±5–7°), дистанция —
// примерно (±15%). Через стену звук глуше: слышно ближе, направление расплывается
// (±15–20°), дистанция гуляет сильнее (±30%). Раньше услышанная точка = реальная
// + случайный сдвиг в ЛЮБУЮ сторону, одинаковый для открытого места и стен.
function hearPos(o, sx, sy, seed, occl, sz){
  var d = DM.hypot(sx-o.x, sy-o.y), a = DM.atan2(sy-o.y, sx-o.x);
  var sa = occl ? 0.30 : 0.10, sd = occl ? 0.30 : 0.15;
  var ra = hashRand(seed) + hashRand(seed*7+3) - 1;       // треугольное −1…1: чаще около нуля
  var rd = hashRand(seed*13+5) + hashRand(seed*17+11) - 1;
  var pd = Math.max(20, d*(1 + rd*sd)), pa = a + ra*sa;
  var px = o.x + DM.cos(pa)*pd, py = o.y + DM.sin(pa)*pd;
  if(sz != null && typeof navAt === "function"){
    var okF = function(x, y){ var n = navAt(x, y, sz); return n && (typeof navSameFloorZ !== "function" || navSameFloorZ(n.z, sz, 48)); };
    if(!okF(px, py)){
      for(var t of [0.6, 0.3, 0.15]){
        var cx = sx + (px - sx)*t, cy = sy + (py - sy)*t;
        if(okF(cx, cy)) return {x:cx, y:cy};
      }
      var n0 = navAt(sx, sy, sz);
      if(n0 && n0.x0 != null && n0.x1 != null){
        var bx = Math.max(n0.x0 + 1, Math.min(n0.x1 - 1, px)), by = Math.max(n0.y0 + 1, Math.min(n0.y1 - 1, py));
        if(DM.hypot(bx - sx, by - sy) >= 2) return {x:bx, y:by};
      }
      var jx = sx + (px - sx)*0.12, jy = sy + (py - sy)*0.12;
      return DM.hypot(jx - sx, jy - sy) >= 1 ? {x:jx, y:jy} : {x:sx + DM.cos(pa)*8, y:sy + DM.sin(pa)*8};
    }
  }
  return {x:px, y:py};
}
var WATER_Z = {};
function inWater(x, y){
  var zid = zoneIdAt(x, y); if(!zid) return false;
  if(!(zid in WATER_Z)) WATER_Z[zid] = !!(MAP.zones.props[zid] && MAP.zones.props[zid].water);   // свойство зоны из набора карты
  return WATER_Z[zid];
}
// один звук для всех врагов в радиусе: по прямой слышно дальше, через стену и на другом этаже — ближе
function emitSound(src, x, y, rOpen, rWall, kind, seed, sz){
  var z0 = sz != null ? sz : (src && src.z != null ? src.z : null);
  var heard = [];
  bots.forEach(function(o){
    if(!o.alive || o.team === src.team) return;
    var d = DM.hypot(o.x-x, o.y-y);
    var dz = (z0 != null && o.z != null) ? Math.abs(o.z - z0) : 0;
    var dEff = dz > 40 ? DM.hypot(d, dz * 0.85) : d;
    if(dEff > rOpen) return;
    var occl = (dz > 70) || !hasLOS(o.x, o.y, x, y, o.z, z0); if(occl && dEff > rWall) return;
    var sWindow = Math.floor(tick / 32) * 31 + (src && src.id ? (src.id.charCodeAt(src.id.length-1)||0)*17 : 0);
    var p = hearPos(o, x, y, sWindow + (o.id.charCodeAt(o.id.length-1)||0)*131, occl, z0) || {x:x, y:y};
    knowHear(o, {x:p.x, y:p.y, tick:tick, team:src.team, src:src.id, kind:kind, occl:occl});
    heard.push(o);
  });
  return heard;
}
// услышал перезарядку — окно, пока у врага пустой магазин: держащий рядом
// выглядывает на него (у про — классика "он перезаряжается, пушу")
function reloadHeard(b, w){
  soundEv("sndBody", "reload", b.x, b.y);
  var hs = emitSound(b, b.x, b.y, 380, 220, "reload", tick*29 + (b.id.charCodeAt(b.id.length-1)||0)*7);
  hs.forEach(function(o){
    // Изоляция (A3): слушатель оценивает длительность перезарядки только по оружию врага, которое видел/знает команда, а не по скрытому b.weapon.reload
    var kn = o.know && o.know.enemies && o.know.enemies[b.id] && o.know.enemies[b.id].seen;
    var wk = kn && (kn.weapon || kn.primary);
    var estSec = (wk && WEAPONS[wk] && WEAPONS[wk].reload) || 2.5;
    var rlUntil = tick + Math.round(estSec * TICK_HZ);
    var hp = (o.heardSound && o.heardSound.src === b.id && o.heardSound.kind === "reload") ? o.heardSound : (o.ears && o.ears.length ? o.ears[o.ears.length - 1] : o.heardSound);
    if(!hp) return;
    soundSetHeardReload(o, {id:b.id, x:hp.x, y:hp.y, until:rlUntil, readyAt:tick});
    var spoke = !o._rlVoice || o._rlVoice + 3*TICK_HZ < tick;
    if(spoke){ o._rlVoice = tick; voiceLog(o.team, "rl"+b.id, o.id, "перезарядка "+calloutName(hp.x, hp.y).replace(/^на /, "")+"!"); }
    // Информация союзникам рядом (≤500 px) — только после голосового колла и с задержкой доставки ~0.35 с (A6), не мгновенно на том же тике
    if(spoke){
      var callDelay = Math.round(0.35 * TICK_HZ), callReady = tick + callDelay;
      if(callReady < rlUntil){
        var callRec = {id:b.id, x:hp.x, y:hp.y, until:rlUntil, readyAt:callReady};
        bots.forEach(function(m){
          if(m !== o && m.alive && m.team === o.team && nearP(m.x, m.y, m.z, o.x, o.y, o.z, 500) && (!m._heardReload || tick >= m._heardReload.until)){
            soundSetHeardReload(m, callRec);
          }
        });
      }
    }
  });
}
// пик на перезарядку: держит угол рядом (≤450), сам не в бою, HP > 50 —
// коротко выходит на линию, откуда видно место звука. Агрессивные — чаще.
function reloadPeek(b){
  var R = b._heardReload;
  // (v442, док владельца 27.10, р9: zont1x «пикает на перезарядку», сам перезаряжаясь 15/30) пикает на перезарядку врага — только с полным
  // магазином: сам перезаряжается — не выходит
  if(!R || (R.readyAt && tick < R.readyAt) || tick >= R.until || b._sawEnemy || b.planting || b.defusing || b.hp <= 50 || b._reloading) return false;
  if(b._rlPeekDone === R.until) return false;
  var d = DM.hypot(R.x-b.x, R.y-b.y); if(d > 450 || d < 60) return false;
  b._rlPeekDone = R.until;
  var downN = aliveCount(b.team) < aliveCount(b.team === "CT" ? "T" : "CT");
  if(hashRand(tick*43 + (b.id.charCodeAt(b.id.length-1)||0)*3) > (0.35 + 0.5*prof(b, "aggr"))*(downN ? 0.5 : 1)) return false;
  var sp = pickSpots("rlpeek"+b.id, {x:b.x, y:b.y}, 2, {noCache:true, rMax:140, minGap:40, see:[{x:R.x, y:R.y}]})[0];
  if(!sp) return false;
  if(!intentProposeTask(b, sp, {x:R.x, y:R.y}, true, "repos:reload", {
    renew: true,
    renewWhy: "sound",
    acceptAction: {
      kind: "keep",
      probeReset: true,
      until: Math.min(R.until + 32, tick + 3*TICK_HZ),
      why: "sound",
      logTxt: b.id + ": пикает на перезарядку " + R.id
    }
  }).ok) return false;   // (этап B, М2)
  return true;
}
// ---- пас бомбы ----
// Про не носят бомбу тем, кто лезет первым или ходит в одиночку: лёркер и
// энтри отдают её тому, кто рядом из основной группы; раненый носитель (≤30 HP)
// рядом со здоровым тиммейтом тоже отдаёт — бомба не должна умереть с ним.
function bombPassTick(){
  if(tick % 16 || bomb.state !== "carried" || !teamTac.T) return;
  var c = bomb.carrier; if(!c || !c.alive || c.planting || c._sawEnemy) return;
  var tt = teamTac.T, ts = bots.filter(function(b){ return b.team === "T" && b.alive && b !== c; });
  if(!ts.length || tt.phase === "postplant") return;
  var why = null, pool = null;
  if((c.tRole === "lurker" || c.tRole === "entry") && tt.phase === "setup" && ts.length >= 2){
    pool = ts.filter(function(b){ return b.tRole !== "lurker" && b.tRole !== "entry" && b.tRole !== "awp" && b.hp > 50; }); why = c.tRole === "lurker" ? "лёркер" : "энтри";
  } else if(c.hp <= 30){
    pool = ts.filter(function(b){ return b.hp > 60; }); why = "у меня "+c.hp+" HP";
  }
  if(!pool || !pool.length) return;
  var to = pool.filter(function(b){ return nearP(b.x, b.y, b.z, c.x, c.y, c.z, 180) && (b.z == null || c.z == null || navSameFloorZ(b.z, c.z, FLOOR_TIER_Z)) && !b._sawEnemy; })
    .sort(function(a, b2){ return DM.hypot(a.x-c.x, a.y-c.y) - DM.hypot(b2.x-c.x, b2.y-c.y); })[0];
  if(!to || c._passTried === roundNum+"|"+to.id) return;
  c._passTried = roundNum+"|"+to.id;
  // бросает под ноги тиммейту — тот подбирает (как дроп в CS)
  bomb.state = "dropped"; bomb.carrier = null; bomb.x = to.baseX; bomb.y = to.baseY;
  if(to.z != null && typeof navSetZ === "function") navSetZ(bomb, to.z);
  tt.fetchId = to.id;
  voiceLog("T", "pass"+c.id, c.id, "отдаю бомбу "+to.id+" ("+why+")");
  logEvent(c.id+" отдал бомбу → "+to.id);
}
// ---- (S1) добить раненого ----
function finishPush(b){
  if(b._sawEnemy || b.planting || b.defusing || b.hp <= 50 || tick < (b._finNext||0)) return;
  if(!taskCanSet(b, "repos:finish") || (b.post && b.post.tag === "repos:finish")) return;   // (v378) идёт по задаче не ниже / уже добивает — арбитр места
  if(bomb && bomb.state === "carried" && bomb.carrier === b) return;
  if((b.team === "CT" && teamTac.CT && teamTac.CT.saving) || (b.team === "T" && teamTac.T && teamTac.T.saving)) return;
  var HT = teamIntel[b.team].hurt; if(!HT) return;
  b._finNext = tick + 16;
  // (v469, п.6/25 владельца 29.10: «пикают, дамажат и стоят ждут — должен выйти и добить») ответ про-аналитика 29.10: добивают раненого,
  // которому хватит одного попадания (HP ≤ 20), или при численном перевесе (ближний с хорошим HP идёт первым — свой следом разменяет);
  // нельзя: CT при равных или меньших силах (опорник держит позицию и тянет время), и винтовкой в упор против эко (пистолеты сильнее вблизи)
  var foeT = b.team === "CT" ? "T" : "CT", nOwn = aliveCount(b.team), nEn = aliveCount(foeT);
  if(b.team === "CT" && nOwn <= nEn) return;
  var BR = teamIntel[b.team].buy; if(BR && BR.read === "eco" && b.primary && WEAPONS[b.primary].tier >= 5) return;
  var hpMax = nOwn >= nEn + 1 ? 35 : 20;   // 20 — ответ про-аналитика; 35 при перевесе — прежнее проектное число (v334)
  var BL = kvLast(b.team), tgt = null, tid = null;
  for(var eid in HT){ var h = HT[eid]; if(h.hp > hpMax || tick - h.tick > 8*TICK_HZ) continue;
    var e = bots.filter(function(o){ return o.id === eid; })[0]; if(!e || !e.alive) continue;
    var lo = BL[eid]; if(!lo || tick - lo.tick > 4*TICK_HZ || DM.hypot(lo.x-b.x, lo.y-b.y) > 600) continue;
    if(bots.some(function(o){ return o !== b && o.alive && o.team === b.team && o.post && o.post.tag === "repos:finish" && o._finId === eid; })) continue; // уже идёт другой
    tgt = lo; tid = eid; break; }
  if(!tgt) return;
  var sp = pickSpots("finish"+b.id, {x:b.x, y:b.y}, 2, {noCache:true, rMax:200, minGap:40, see:[{x:tgt.x, y:tgt.y}]})[0];
  if(!sp) return;
  if(!intentProposeTask(b, sp, {x:tgt.x, y:tgt.y}, true, "repos:finish", {
    renew: true,
    renewWhy: "sound",
    acceptAction: {
      kind: "keep",
      probeReset: true,
      finId: tid,
      until: tick + 3*TICK_HZ,
      why: "sound",
      know: { x: tgt.x, y: tgt.y },
      voiceKey: "fin" + tid + b.id,
      voiceTxt: "там лоу хп — добиваю"
    }
  }).ok) return;
}
// ---- (S7) смок уходит — готовность к выходу из-за него ----
function smokeFadeTick(){
  if(tick % 8) return;
  smokes.forEach(function(sm){
    var left = sm.until - tick; if(left > 2.5*TICK_HZ || left <= 0) return;
    sm._fadeReady = sm._fadeReady || {};
    bots.forEach(function(b){
      if(!b.alive || b._sawEnemy || sm._fadeReady[b.id]) return;
      var d = DM.hypot(b.x-sm.x, b.y-sm.y); if(d > 550 || d < NADE.smoke.radius) return;
      var smz = sm.z != null ? sm.z : visFloorAt(sm.x, sm.y, b.z);
      if(!hasLOS(b.x, b.y, sm.x, sm.y, b.z, smz)) return;
      // враг вероятно за дымом: свежая инфа за ним (дальше центра от нас)
      var BL = kvLast(b.team), far = null;
      for(var eid in BL){ var lo = BL[eid]; if(tick - lo.tick > 10*TICK_HZ) continue; if(DM.hypot(lo.x-sm.x, lo.y-sm.y) < 450 && DM.hypot(lo.x-b.x, lo.y-b.y) > d){ far = lo; break; } }
      if(!far) return;
      var bEzF = visBotZ(b) + VIS_EYE.stand, farZ = (far.z != null ? far.z : visFloorAt(far.x, far.y, smz)) + VIS_EYE.stand;
      if(sm.z != null && bEzF > sm.z + 128 && !smokeBlocks(b.x, b.y, far.x, far.y, bEzF, farZ)) return;
      sm._fadeReady[b.id] = 1;
      var a = DM.atan2(sm.y-b.y, sm.x-b.x), ex = {x: sm.x + DM.cos(a)*NADE.smoke.radius, y: sm.y + DM.sin(a)*NADE.smoke.radius};
      knowIntel(b, {x:ex.x, y:ex.y, z:smz, tick:tick, src:"fade"}, "fade"); // прицел на выход из дыма — префайр, если выйдет
      sm._fadeVoice = sm._fadeVoice || {};
      if(!sm._fadeVoice[b.team]){ sm._fadeVoice[b.team] = 1; voiceLog(b.team, "fade"+Math.round(sm.x)+b.team, b.id, "смок спадает — готовьтесь"); }
    });
  });
}
// ---- (S3) смок на засвеченного AWP ----
var awpSmokeCd = {CT:0, T:0};
function awpSmokeTick(){
  if(tick % 16) return;
  ["CT","T"].forEach(function(team){
    if(tick < awpSmokeCd[team]) return;
    var BL = kvLast(team);
    for(var eid in BL){ var lo = BL[eid]; if(lo.src !== "spotted" || tick - lo.tick > 8*TICK_HZ) continue;
      var e = bots.filter(function(o){ return o.id === eid; })[0]; if(!e || !e.alive || !teamSawGun(team, eid, "AWP")) continue;   // (изоляция) AWP — видели
      var ap = {x:lo.x, y:lo.y};
      var apZ = lo.z != null ? lo.z : visFloorAt(ap.x, ap.y);
      var th = bots.filter(function(b){ return b.alive && b.team === team && b.nades && b.nades.smoke > 0 && !b.nadeTask && !b._sawEnemy && b.post &&
        DM.hypot(b.post.x-ap.x, b.post.y-ap.y) > 300 && DM.hypot(b.post.x-ap.x, b.post.y-ap.y) < 1500 &&
        hasLOS(b.post.x, b.post.y, ap.x, ap.y, b.post.z != null ? b.post.z : b.z, apZ); })
        .sort(function(a, c){ return DM.hypot(a.x-ap.x, a.y-ap.y) - DM.hypot(c.x-ap.x, c.y-ap.y); })[0];
      if(!th) continue;
      var sp = {x: ap.x + (th.post.x-ap.x)*0.35, y: ap.y + (th.post.y-ap.y)*0.35};
      if(DM.hypot(sp.x-th.x, sp.y-th.y) > NADE_THROW_RANGE*1.1 || smokeCovered(sp.x, sp.y, th.team)) continue;
      if(intentProposeNade(th, "smoke", sp, "смок на AWP "+eid, {
        now: true,
        acceptAction: { awpSmokeCd: tick + 15*TICK_HZ, voice: { key: "awps"+eid, senderId: th.id, txt: "AWP "+calloutName(ap.x, ap.y)+" — даю смок на его линию" } }
      }).ok) return;
    }
  });
}
// ---- ослеплён: не идти дальше вслепую ----
// Про, поймав флешку, не продолжает бежать: отходит на шаг-два назад за угол
// (туда, откуда пришёл — там безопасно) или, если некуда, встаёт/садится и
// держит направление, откуда шёл враг, пока не прозреет.
var BLIND_FIRE_R = 700;   // (v554) проектное число: ед. игры — враг ближе, чем это, пойдёт на флешку, есть смысл стрелять вслепую
function onBlind(b, threat){
  if(b.planting || b.defusing) return;
  var thZ = threat.z != null ? threat.z : visFloorAt(threat.x, threat.y, b.z);
  var back = null, tr = b._trail || [];
  for(var i = tr.length-1; i >= 0; i--){ var q = tr[i]; if(DM.hypot(q.x-b.baseX, q.y-b.baseY) < 40) continue; if(DM.hypot(q.x-b.baseX, q.y-b.baseY) > 220) break;
    if(!hasLOS(q.x, q.y, threat.x, threat.y, q.z != null ? q.z : b.z, thZ)){ back = q; break; } }
  // (v554, владелец 11.11: «ослеплённый не должен стоять — уходит в укрытие по памяти, может ошибиться и выйти на врагов») следа
  // назад нет — укрытие от угрозы по знанию карты (findCover, как после фрага): путь строится по памяти, врагов он не видит
  var wp = null;
  if(back) wp = [[back.x, back.y, b.z]];
  else { var cv = findCover(b, threat); if(cv){ wp = buildWaypointPath(b.baseX, b.baseY, b.z, cv.x, cv.y, 0); if(wp && wp.length) back = cv; else wp = null; } }
  soundSetBlind(b, {until:b.blindUntil, back:back, face:{x:threat.x, y:threat.y}});
  if(wp){ intentProposeMove(b, wp, "blind", 0); }
  // стрелять вслепую — только с настоящей причиной: видел врага перед самой вспышкой (≤ 1 с) и он рядом — он пойдёт на флешку.
  // Очередь в точку, где видел, заводит smokeSpamTick (smoke-react, хозяин огня по памяти); попадёт, если враг на линии
  var fire = threat.tick != null && threat.src !== "call" && tick - threat.tick <= TICK_HZ && DM.hypot(threat.x-b.x, threat.y-b.y) < BLIND_FIRE_R && b.ammo > 0 && b.weapon && !b.weapon.scopeTicks;
  if(fire) blindSetFire(b._blind, {x:threat.x, y:threat.y, z:threat.z});   // (v556) очередь заводит хозяин огня по памяти — smokeSpamTick (smoke-react)
  logEvent(b.id+": ослеплён — "+(back ? (wp && wp.length > 1 ? "уходит в укрытие по памяти" : "отходит за угол") : "присел, держит направление")+(fire ? ", стреляет вслепую туда, где видел врага" : ""));
  // (S2) тиммейт рядом закрывает угол ослеплённого: смотрит туда и готов стрелять
  var mates = bots.filter(function(o){ return o !== b && o.alive && o.team === b.team && !o._sawEnemy && tick >= (o.blindUntil||0) && nearP(o.x, o.y, o.z, b.x, b.y, b.z, 260) && !o.planting && !o.defusing; });
  mates.forEach(function(o){ knowIntel(o, {x:threat.x, y:threat.y, z:thZ, tick:tick, src:"call"}, "blind-cover"); });
  var cov = mates.filter(function(o){ return o.hp > 50 && !(o.post && taskProp(o.post.tag, "blindCoverBusy")); })
    .sort(function(a, c){ return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(c.x-b.x, c.y-b.y); })[0];
  if(cov){
    // (v151) раньше точка бралась вплотную к ослеплённому — а он в это время
    // отходит по тому же проходу: оба упирались друг в друга и дёргались.
    // Теперь: если угол и так видно — стоим и целимся; иначе шаг рядом с собой,
    // не ближе ~1м к слепому и к точке, куда он отходит
    var cs = hasLOS(cov.x, cov.y, threat.x, threat.y, cov.z, thZ) ? null : pickSpots("covblind"+cov.id, {x:cov.x, y:cov.y}, 3, {noCache:true, rMax:130, minGap:24, see:[{x:threat.x, y:threat.y, z:thZ}]})
          .filter(function(q){ return hasLOS(q.x, q.y, threat.x, threat.y, q.z != null ? q.z : cov.z, thZ) && DM.hypot(q.x-b.x, q.y-b.y) > 60 && !(back && DM.hypot(q.x-back.x, q.y-back.y) < 60); })[0];
    if(!cs){ cov._coverDir = {pt:{x:threat.x, y:threat.y}, until:b.blindUntil}; voiceLog(b.team, "cb"+b.id+tick, cov.id, "держу угол за "+b.id); }
    if(cs && intentProposeTask(cov, cs, threat, true, "repos:coverblind", {
      renew: true,
      renewWhy: "sound",
      acceptAction: {
        kind: "keep",
        until: tick + Math.max(2*TICK_HZ, b.blindUntil - tick),
        why: "sound",
        voiceKey: "cb" + b.id,
        voiceTxt: b.id + " слепой — держу его угол"
      }
    }).ok){ /* acceptAction */ }
  }
}
// ---- кончились патроны в бою: пистолет ----
function pistolSwap(b){
  if(!b.primary || !b.secondary || b._onPistol || b.weapon !== WEAPONS[b.primary]) return false;
  if(b._secAmmo != null && b._secAmmo <= 0) return false;
  var e = b._nearestEnemyBot, near = e && e.alive && nearP(e.x, e.y, e.z, b.x, b.y, b.z, 650);
  var hs = b.heardSound, nearH = hs && !hearIsNadeObj(hs) && hs.team && hs.team !== b.team && tick - hs.tick < 1.5*TICK_HZ && nearP(hs.x, hs.y, hs.z, b.x, b.y, b.z, 500);
  if(!near && !nearH && !(b.lastIntel && tick - b.lastIntel.tick < TICK_HZ && nearP(b.lastIntel.x, b.lastIntel.y, b.lastIntel.z, b.x, b.y, b.z, 650))) return false;
  var W = WEAPONS[b.secondary];
  soundSetOnPistol(b, {prim:b.primary, ammo:Math.max(0, b.ammo||0)});
  equipmentSetWeapon(b, W); reloadSetAmmoFor(b, W.key); shotSetAmmo(b, b._secAmmo != null ? b._secAmmo : W.mag); reloadSetReloading(b, false); reloadSetReloadUntil(b, 0);
  shotSetNextShotTick(b, Math.max(b.nextShotTick||0, tick + 14)); // ~0.2с достать пистолет
  shotSetBurstCount(b, 0);
  logEvent(b.id+": кончились патроны — на пистолет ("+W.name+")");
  return true;
}
function pistolBack(b){
  if(!b._onPistol || b._sawEnemy || tick - (b.lastShotTick||-999) < 96) return;
  if(b.primary !== b._onPistol.prim){ soundSetOnPistol(b, null); return; }
  if(b._onPistol.ammo <= 0 && b.ammo > 0 && typeof exposedTo === "function" && exposedTo(b, 650, 3*TICK_HZ, true).length) return;
  equipmentSetSecAmmo(b, b.ammo);
  var W = WEAPONS[b.primary];
  equipmentSetWeapon(b, W); reloadSetAmmoFor(b, W.key); shotSetAmmo(b, b._onPistol.ammo); reloadSetReloading(b, false); reloadSetReloadUntil(b, 0);
  soundSetOnPistol(b, null);
}
// ---- стрейф в дальней дуэли (ADAD) ----
// Пистолетом (и винтовкой на большой дистанции) про не стоят столбом: шаг в
// сторону → контр-страф → выстрел → шаг в другую сторону. Двигаясь, в него
// труднее попасть (см. трекинг), а стреляет он только остановившись.

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function soundSetBlind(bot, value){ return bot._blind = value; }
function blindSetFire(blind, value){ blind.fire = value; }
function soundSetOnPistol(bot, value){ return bot._onPistol = value; }
function soundSetHeardReload(bot, value){ return bot._heardReload = value; }
function soundRoundReset(){ awpSmokeCd.CT = 0; awpSmokeCd.T = 0; }
