// [хозяева: freezeLookTick, handTurn, lookFace, lookReset, lookSetAimFix, lookSetLookTarget, lookTick, lookTrack, lookTurnBy] (15.11, перестройка, фаза 3 — канал взгляда, шаг 1: перенос без смены поведения) ПОВОРОТ БОТА — одно место.
// Поле b.facing пишет только этот файл: куда смотреть (арбитр lookArbiter, 270) → как повернуться (рука handTurn, ведение цели lookTrack),
// взгляд во фризе (freezeLookTick). Остальные системы не пишут b.facing, а зовут интерфейс канала (rebuild/DEVICE.md §3а):
//   lookFace(b, угол, причина)   — повернуть сразу к углу (бросок гранаты, первый тик, разминка, демо-вид)
//   lookTurnBy(b, угол, причина) — довернуть на угол (взгляд по ходу на бегу, 540)
//   lookReset(b)                 — сброс к новому раунду (round)
// Причина последней записи извне — b._faceWhy. Код ниже перенесён дословно из engagements.js (resolveEngagements, lookTrack, handTurn)
// и tick.js (фриз); порядок вызовов в тике тот же (lookTick — из resolveEngagements, freezeLookTick — из stepTick).
function lookFace(b: Bot, a: Angle, why: string): void{ b.facing = DM.wrapPi(a); b._faceWhy = why; b._hand = null; b._aimTrk = false; if(typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.on && DLOG.decLook) DLOG.decLook(b, "write", {writer: "turn:lookFace", why: why, facing: b.facing}); }
function lookTurnBy(b: Bot, d: Angle, why: string): void{ b.facing = DM.wrapPi(b.facing! + d); b._faceWhy = why; if(typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.on && DLOG.decLook) DLOG.decLook(b, "write", {writer: why === "move" ? "stepBot:move" : "turn:lookTurnBy", why: why, facing: b.facing}); }   // тип: доворот — после первой записи взгляда (lookTick, freezeLookTick), как в .js
function lookReset(b: Bot): void{ b.facing = undefined; b._faceWhy = "reset"; b._aimPitch = undefined; b._prevAimPitch = undefined; b._pitchVel = 0; b._hand = null; b._aimTrk = false; if(typeof lookClearLand === "function") lookClearLand(b); if(typeof damageSetFlashDodge === "function") damageSetFlashDodge(b, null, 0); lookSetAimFix(b, false); }

function lookPathAheadPoint(b: Bot): { x: number; y: number; z: number } | null{
  var bz = b.z ?? 0;
  if(b._climb && b._climb.jump && b._climb.to){
    var cz = b._climb.to.z != null ? b._climb.to.z : bz;
    return {x: b._climb.to.x, y: b._climb.to.y, z: cz};
  }
  if(b.path && b.path.length && b.pathIdx != null && b.pathIdx < b.path.length){
    var px: number = b.x, py: number = b.y, pz: number = bz, acc = 0, need = 140;
    for(var i = b.pathIdx; i < b.path.length; i++){
      var wp = b.path[i], nx = wp[0], ny = wp[1], nz = wp[2] != null ? wp[2] : pz;
      var seg = DM.hypot(nx - px, ny - py);
      if(acc + seg >= need && seg > 1){
        var q = (need - acc) / seg;
        var tx = px + (nx - px)*q, ty = py + (ny - py)*q, tz = pz + (nz - pz)*q;
        if(typeof hasLOS === "function" && !hasLOS(b.x, b.y, tx, ty, bz, tz) && DM.hypot(px - b.x, py - b.y) > 20){
          return {x: px, y: py, z: pz};
        }
        return {x: tx, y: ty, z: tz};
      }
      acc += seg; px = nx; py = ny; pz = nz;
      if(i === b.path.length - 1 && acc > 20) return {x: px, y: py, z: pz};
    }
  }
  if(b.facing !== undefined){
    var M = m3();
    var stepDists = [140, 80, 45];
    for(var di = 0; di < stepDists.length; di++){
      var dA = stepDists[di], ax = b.x + DM.cos(b.facing)*dA, ay = b.y + DM.sin(b.facing)*dA;
      var fz = M && b.z != null ? m3FloorAt(M, ax, ay, b.z) : null;
      if(fz == null){ var a = navAt(ax, ay, b.z); fz = a ? navFloorZ(a, ax, ay) : bz; }
      if(Math.abs(fz - bz) > 140) fz = bz;
      if(typeof hasLOS !== "function" || hasLOS(b.x, b.y, ax, ay, bz, fz)) return {x: ax, y: ay, z: fz};
    }
    return {x: b.x + DM.cos(b.facing)*45, y: b.y + DM.sin(b.facing)*45, z: bz};
  }
  return null;
}
function lookWantPitchDeg(b: Bot, look: LookPoint | null): number{
  var ez = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var tx: number, ty: number, tz: number;
  if(b._sawEnemy && b._nearestEnemyBot){
    var e = b._nearestEnemyBot, eLift = e._boost && e._boost.top ? (e._boost.lift || 0) : 0;
    var bLift = b._boost && b._boost.top ? (b._boost.lift || 0) : 0;
    var vp = visParts(b.x, b.y, b.crouching, e.x, e.y, e.crouching, undefined, b.z, e.z, bLift, eLift);
    var headVis = vp.head, bodyVis = vp.body || !!vp.side;
    var awpBody = !!(b.weapon && b.weapon.key === "AWP" && bodyVis);
    var th = (!awpBody && headVis) ? (e.crouching ? VIS_EYE.crouch : VIS_EYE.stand - 2) : (e.crouching ? VIS_BODY.crouch[0] : VIS_BODY.stand[0]);
    tx = e.x; ty = e.y; tz = visBotZ(e) + th;
  } else if(look && look._lineupPitch != null){
    return Math.max(-85, Math.min(85, look._lineupPitch));
  } else if(look){
    tx = look.x; ty = look.y;
    var tzBase: number | null | undefined = look.z;
    if(tzBase == null){
      var M = m3();
      tzBase = M && b.z != null ? m3FloorAt(M, tx, ty, b.z) : null;
      if(tzBase == null){ var na = navAt(tx, ty, b.z); tzBase = na ? navFloorZ(na, tx, ty) : (b.z ?? 0); }
    }
    var aimH = look.aimHeight != null ? look.aimHeight : (VIS_EYE.stand - 2);
    tz = tzBase + aimH;
  } else {
    if(b._killHowT != null && tick - b._killHowT <= 24 && b._aimPitch != null && (b.curSpeed || 0) < 10){
      return b._aimPitch;
    }
    var ap = lookPathAheadPoint(b);
    if(!ap) return 0;
    tx = ap.x; ty = ap.y; tz = ap.z + (VIS_EYE.stand - 2);
  }
  var dist = Math.max(8, DM.hypot(tx - b.x, ty - b.y));
  var deg = -DM.atan2((tz - ez) / PX_UNITS, dist) * 180 / Math.PI;
  return Math.max(-85, Math.min(85, deg));
}
function pitchTurnStep(b: Bot, wantDeg: number): void{
  b._prevAimPitch = b._aimPitch != null ? b._aimPitch : wantDeg;
  if(b._aimPitch == null){ b._aimPitch = wantDeg; b._pitchVel = 0; return; }
  var err = wantDeg - b._aimPitch;
  var posture = (b.curSpeed || 0) * PX_UNITS >= 130 ? "moving" : "still";
  var TM = MAP.turnmodel, profile = TM && TM.pitchMotion && (posture === "moving" ? TM.pitchMotion.moving : TM.pitchMotion.still);
  var turns = TM && TM.pitchTurns && (posture === "moving" ? TM.pitchTurns.moving : TM.pitchTurns.still);
  if(turns && turns.length){
    var ang = Math.abs(err), high = turns.findIndex(function(row){ return row[0] >= ang; });
    if(high < 0) high = turns.length - 1;
    var upper = turns[high], lower = high > 0 ? turns[high - 1] : profile ? [0, profile[0], profile[1]] : upper;
    var mix = upper === lower ? 0 : Math.min(1, (ang - lower[0]) / Math.max(1e-6, upper[0] - lower[0]));
    profile = [lower[1] + (upper[1] - lower[1])*mix, lower[2] + (upper[2] - lower[2])*mix];
  }
  var dt = 1 / TICK_HZ;
  if(profile){
    var cap = profile[0], accel = profile[1], vel = b._pitchVel || 0;
    var dv = accel * dt;
    if(Math.abs(err) < 0.05 && Math.abs(vel) < 1.5){ b._aimPitch = wantDeg; b._pitchVel = 0; return; }
    // На больших углах (>= 2.5°) ограничиваем скорость тормозным профилем,
    // на малых углах переходим в апериодический линейный режим без перелётов и пилы.
    var wish = Math.abs(err) < 2.5
      ? Math.max(-cap, Math.min(cap, err * 9.0))
      : (err > 0 ? 1 : -1) * Math.min(cap, Math.sqrt(1.4 * accel * Math.abs(err)));
    var rate = vel + Math.max(-dv, Math.min(dv, wish - vel));
    var off = (vel + rate) * 0.5 * dt;
    if(err * off > 0 && Math.abs(off) >= Math.abs(err)){
      b._aimPitch = wantDeg;
      b._pitchVel = Math.abs(rate) <= dv * 1.1 ? 0 : rate * 0.35;
    } else {
      b._aimPitch += off;
      b._pitchVel = rate;
    }
  } else {
    if(Math.abs(err) < 0.02){ b._aimPitch = wantDeg; b._pitchVel = 0; return; }
    var step = 90 * dt;
    b._aimPitch += Math.max(-step, Math.min(step, err));
    b._pitchVel = 0;
  }
}

var AIM_TRACK_BAND = 0.03;   // рад (≈ 1,7°) — меньше прицел в бою не доводит (проектное число; конус выстрела вдали — 0,05)
var AIM_TRACK_MIN = 0.002;   // рад за тик — меньше не доворачивает при ведении цели (≈ 7°/с; проектное число)
var HAND_FIGHT = Math.PI/4;   // рад (45°): в бою с этого угла — рывок рукой, меньше — ведение цели (как граница рывка FLICK до В147: с 5° первая пуля — с места 75 % против 33 % у про)

function lookTick(): void{
  // приоритет: видимый враг → (если держит угол) свежая память "враг был тут"
  // → свежий звук шагов → иначе направление движения (ставится в движении).
  // Поворот — рукой (handTurn, по демкам), стрелять можно только когда прицел уже почти на цели (AIM_FIRE_CONE) — отсюда
  // естественная задержка "развернулся → выстрелил", когда враг появился сбоку/сзади.
  // (v291, И32, владелец 14.10: раунд 1, тик 3087 — игрок 6 убил в T Lower и отвернулся на Mid «как у про», пока второй T стоял
  // в 35 px от убитого) после фрага оценка взгляда стрелка пересчитывается сразу, а не через до 8 тиков
  if(BZ.ids.length){
    if(typeof lookWarmSlot === "function") lookWarmSlot();
    if(tick % LOOK.planTicks === 0 || LOOK_REPLAN.T){ LOOK_REPLAN.T = false; lookPlan("T"); }
    if((tick + (LOOK.planTicks >> 1)) % LOOK.planTicks === 0 || LOOK_REPLAN.CT){ LOOK_REPLAN.CT = false; lookPlan("CT"); }
  }
  bots.forEach(function(b){
    if(!b.alive) return;
    // (v381, М126 шаг 4) единый конвейер: арбитр → фильтры → единый коммит (reason/lvl/DLOG) → исполнитель руки
    var rawR: LookAnswer = (b._sawEnemy && b._nearestEnemyBot)
      ? {pt: b._nearestEnemyBot, lvl: LOOK_LEVEL.enemy, kind: "enemy", C: null}
      : lookArbiterR(b);
    var look: LookPoint | null = lookApply(b, rawR, true);
    var LD: LookDebug | null = LOOKDBG.on ? {tick: tick, reason: b.lookReason || null, raw: look ? {x: look.x, y: look.y} : null, steps: []} : null;
    var LF = lookFilter(b, look, LD), slUrg = LF.urgent, heldOld = !!LF.heldOld; look = LF.look;
    var throwHold = !!(b.throwUntil && tick < b.throwUntil && !b._sawEnemy && slUrg < 2);
    if(throwHold){
      look = null;
      b._hand = null;
      b._aimTrk = false;
      lookSetAimFix(b, false);
      if(LD) LD.steps.push("добрасывает гранату — держит линию броска");
    }
    var finalReason = throwHold ? "throw" : (b.lookReason || null);
    var finalLvl = throwHold ? LOOK_LEVEL.fight : (b._lookLvl || 0);
    if(typeof lookCommit === "function") lookCommit(b, rawR, look, finalReason, finalLvl, heldOld);
    if(typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.on && DLOG.decLook) DLOG.decLook(b, "select", {kind: finalReason, lvl: finalLvl, rawKind: rawR.kind, throwHold: throwHold});
    if(LD){ LD.final = look ? {x: look.x, y: look.y} : null; LD.reasonFinal = finalReason; LD.heldOld = heldOld; b._ld = LD; }
    lookSetLookTarget(b, look ? (look.aimHeight != null ? {x:look.x,y:look.y,z:look.z,aimHeight:look.aimHeight} : {x:look.x,y:look.y,z:look.z}) : null);
    if(!throwHold) pitchTurnStep(b, lookWantPitchDeg(b, look));
    else b._prevAimPitch = b._aimPitch;
    if(look){
      var want = DM.atan2(look.y-b.y, look.x-b.x);
      if(b.facing === undefined) b.facing = DM.wrapPi(want);
      var dd = want - b.facing;
      dd = DM.wrapPi(dd);
      var W0 = b._lkW, same = !b._sawEnemy && W0 && W0.t === tick - 1 && _angOff(want, DM.atan2(W0.y - b.y, W0.x - b.x)) < AIM_TRACK_BAND;
      b._lkW = {x: look.x, y: look.y, w: want, t: tick};
      // Новое намерение требует доворота от текущего угла. При slUrg>=2 срочные цели сбивают устаревший рывок и H.gap мгновенно.
      if(b._hand && tick < b._hand.t0+b._hand.T && (slUrg >= 2 || W0 && _angOff(W0.w,want)>HAND_FIGHT)){
        var rem=0;
        b._hand.segs.forEach(function(g){ rem+=g.A*(1-(g.s||0)); });
        if(_angOff(b.facing+rem,want)>(b._sawEnemy ? 0.25 : HAND_FIGHT)) b._hand=null;
      }
      if(slUrg >= 2 && b._hand && tick >= b._hand.t0 + b._hand.T && Math.abs(dd) >= HAND_START){
        b._hand = null;
      }
      var hBusy = b._hand && tick < b._hand.t0 + b._hand.T + b._hand.gap;
      if(same && !hBusy){ var dr = want - W0!.w; dr = DM.atan2(DM.sin(dr), DM.cos(dr)); b.facing = DM.wrapPi(b.facing + dr); dd -= dr; }   // мышь едет вместе со сдвигом (тип: same истинно только при W0 (условие строкой выше))
      if(slUrg){
        var hA = b._hand && b._hand.f && tick < b._hand.t0 + b._hand.T + b._hand.gap;
        if(Math.abs(dd) >= HAND_FIGHT || hA){ lookSetAimFix(b, true); handTurn(b, dd, "f", false, slUrg >= 2); if(b._hand) b._hand.f = true; }
        else {
          var hT = b._hand && tick < b._hand.t0 + b._hand.T;
          if(hT || Math.abs(dd) >= HAND_START){ b._aimTrk = false; lookSetAimFix(b, true); handTurn(b, dd, "f", true, slUrg >= 2); } else lookTrack(b, dd);
        }
      }
      else {
        b._aimTrk = false;
        if(Math.abs(dd) >= HAND_START) lookSetAimFix(b, true); else if(Math.abs(dd) <= 0.01) lookSetAimFix(b, false);
        handTurn(b, dd, "n");
      }
    } else if(b._hand && tick < b._hand.t0 + b._hand.T){
      // Пока арбитр выбирает следующее направление (и нет throwHold), начатый поворот сохраняет профиль.
      handTurn(b, 0, "n");
    }
  });
}

// (В147) медленное ведение цели в бою между подвижками (уход < HAND_START): порог AIM_TRACK_BAND, запаздывание AIM_LAG — у про в бою прицел
// движется половину времени
function lookTrack(b: Bot, dd: number): void{
  if(Math.abs(dd) >= AIM_TRACK_BAND) b._aimTrk = true; else if(Math.abs(dd) <= AIM_TRACK_BAND/5) b._aimTrk = false;
  if(b._aimTrk){ var tr = Math.max(AIM_TRACK_MIN, Math.abs(dd)*(1 - DM.exp(-1/(AIM_LAG*TICK_HZ)))); b.facing = DM.wrapPi(b.facing! + Math.max(-tr, Math.min(tr, dd))); if(typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.on && DLOG.decLook) DLOG.decLook(b, "write", {writer: "turn:track", why: "track", facing: b.facing}); }   // тип: lookTrack зовётся из lookTick после записи взгляда (строка 43)
  lookSetAimFix(b, false);
}
// (В147) «рука» — как человек ведёт мышь к цели: рывок (мин. рывок: s = 10τ³ − 15τ⁴ + 6τ⁵ — колокол скорости) за T тиков на угол
// цели с промахом (перелёт / недолёт — доля угла), потом пауза, и только потом — доводка следующим рывком, если осталось больше порога.
// Длительность, промах, доля перелётов, пауза — по корзинам угла из демок карты (MAP.turnmodel, tools/measure/motion/pro_turn_model.py),
// отдельно вне боя (n) и в перестрелке (f); внутри квартилей — жребий (hashRand). Цель сдвинулась во время рывка — рывок доводится как был.
// Рука пишет только b.facing и только отсюда (хозяин поворота — resolveEngagements); состояние рывка — b._hand
var HAND_ERR_MAX = 0.6, HAND_ERR_MAX_F = 0.35;   // в бою недолёт меньше: у про доля угла доводки в бою — медиана 0,17–0,34 (pro_turn_model), большие — уже новое намерение   // доля угла: больше — у про это уже новое намерение, а не промах (проектное число)
var HAND_START = 0.035;   // рад (2°): с какого ухода цели рука начинает рывок — подбор по частоте мелких (< 5°) поворотов про стоя / шагом (9 / 39 в мин): при 0,05 (2,9°) у ботов 5 / 28, при 0,02 — 37 / 77
function handQ(q: Quartiles | undefined, u: number, lo: number, hi: number): number{   // жребий u ∈ [0, 1] по квартилям q = [q25, q50, q75]; края — до lo·q25 и hi·q75
  if(!q) return 0;
  var P = [[0, q[0]*lo], [0.25, q[0]], [0.5, q[1]], [0.75, q[2]], [1, q[2]*hi]];
  for(var i = 1; i < P.length; i++) if(u <= P[i][0]) return P[i-1][1] + (P[i][1] - P[i-1][1])*(u - P[i-1][0])/(P[i][0] - P[i-1][0]);
  return P[P.length-1][1];
}
function handProgress(tau: number): number {
  return tau*tau*tau*(10 - 15*tau + 6*tau*tau);
}
function handTurn(b: Bot, dd: number, ctx: string, trk?: boolean, urgentBreak?: boolean): void{   // trk — подвижка ведения цели: без промаха и паузы
  var H = b._hand;
  if(H && tick < H.t0 + H.T){   // рывок идёт: сумма колоколов (составной поворот, возврат после перелёта)
    H.segs.forEach(function(g){ var a = tick - g.t0 + 1; if(a < 1 || a > g.T) return; var s = handProgress(a/g.T);
      b.facing = DM.wrapPi(b.facing! + g.A*(s - (g.s || 0))); g.s = s; });   // тип: handTurn зовётся из lookTick после записи взгляда (строка 43)
    if(typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.on && DLOG.decLook) DLOG.decLook(b, "write", {writer: "turn:hand", why: ctx, facing: b.facing});
    return;
  }
  if(H && !H.end) H.end = tick;
  if(H && !urgentBreak && tick < H.end + H.gap) return;   // пауза перед доводкой (прерывается при urgentBreak)
  if(!b._aimFix) return;                  // прицел стоит (порог — как был)
  var TM = MAP.turnmodel, deg = Math.abs(dd)*180/Math.PI;
  if(!TM){ var st0 = Math.min(Math.abs(dd), 4.5/TICK_HZ); b.facing = DM.wrapPi(b.facing! + (dd > 0 ? st0 : -st0)); if(typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.on && DLOG.decLook) DLOG.decLook(b, "write", {writer: "turn:hand", why: ctx, facing: b.facing}); return; }   // набора нет — как раньше (потолок 4,5 рад/с) (тип: handTurn — после записи взгляда (строка 43))
  var Bn = TM.bins, bi = 0; while(bi < Bn.length - 2 && deg >= Bn[bi+1]) bi++;
  var bk = Bn[bi] + "-" + Bn[bi+1], M = TM.model[ctx + "|" + bk] || TM.model["n|" + bk], SB: TurnModelSub = (TM.sub || {} as NonNullable<TurnModel["sub"]>)[ctx + "|" + bk] || {};   // тип: пустая таблица подкорзин, если в наборе карты нет sub
  if(!M){ b.facing = DM.wrapPi(b.facing! + dd); if(typeof DLOG !== "undefined" && DLOG.dec && DLOG.dec.on && DLOG.decLook) DLOG.decLook(b, "write", {writer: "turn:hand", why: ctx, facing: b.facing}); return; }   // тип: handTurn — после записи взгляда (строка 43)
  var k = b.id.charCodeAt(b.id.length-1)*7 + b.id.charCodeAt(0)*3, U = function(n: number): number{ return hashRand(tick*(17 + 12*n) + k + 6*n); };
  // длительность — из угла и пика: у колокола пик = 1,875·угол / T; пик — жребием по квартилям про для этого угла, T — в пределах квартилей
  // длительности про (у мелких доводок про пик ~0,4°/тик — медленный сдвиг, а не рывок)
  var pk = handQ(M.pk, U(0), 0.7, 1.3), Tq = M.T || [2, 3, 4];
  var T = Math.max(2, Math.round(Math.max(Tq[0]*0.7, Math.min(Tq[2]*1.4, 1.875*deg/Math.max(0.05, pk)))));
  // промах: перелёт — с быстрым возвратом (у про — доля SB.pb поворотов, через 1–3 тика, на долю угла SB.bratio); иначе — недолёт в той доле,
  // за которой у про идёт доводка (M.corr — доля рывков, за которыми в 24 тика рывок туда же и меньше, pro_turn_model 15.11; было — любой следующий
  // рывок: лишняя доводка после 60–70 % поворотов), её делает следующий рывок после паузы
  var back = !trk && U(1) < (SB.pb || 0), A = dd, segs: HandSeg[] = [];
  if(back){ var ob = Math.min(HAND_ERR_MAX*deg, handQ(SB.bdeg, U(2), 0.5, 1.2))*Math.PI/180; A = dd + (dd > 0 ? ob : -ob); }   // перелёт — в градусах (демки: 1–8° медиана)
  else if(!trk && U(3) < (M.corr || 0)) A = dd*(1 - Math.min(ctx === "f" ? HAND_ERR_MAX_F : HAND_ERR_MAX, handQ(M.ratio, U(2), 0.5, 1.2)));
  // составной поворот (у про — доля SB.p): два слитных колокола — разгон и основной, второй с доли SB.at длительности, на долю угла SB.share
  if(!trk && T >= 4 && U(4) < (SB.p || 0)){
    var at = handQ(SB.at, U(5), 0.8, 1.2), sh = handQ(SB.share, U(6), 0.9, 1.05), t2 = Math.max(1, Math.round(at*T));
    segs.push({t0: tick, T: Math.max(2, Math.min(T, Math.round(t2*1.25))), A: A*(1 - sh)}); segs.push({t0: tick + t2, T: Math.max(2, T - t2), A: A*sh});   // первый кончается чуть позже начала второго — провал скорости между пиками, как у про
  } else segs.push({t0: tick, T: T, A: A});
  var Tend = T;
  if(back){ var bg = Math.max(1, Math.round(handQ(SB.bgap, U(7), 0.7, 1.3))), bT = Math.max(2, Math.round(T*0.4));
    segs.push({t0: tick + T + bg - 1, T: bT, A: dd - A}); Tend = T + bg - 1 + bT; }
  b._hand = {t0: tick, T: Tend, segs: segs, end: 0, gap: trk ? 0 : Math.max(1, Math.round(handQ(M.gap, U(8), 0.5, 1.3)))};
  handTurn(b, dd, ctx, trk);
}

// (v322, М14) свободный обзор в закупку: каждый смотрит сам по себе — держит взгляд, потом поворачивает мышь.
// Сколько держат и на сколько поворачивают — из демок про Mirage (25 матчей, фризтайм, взгляд раз в 0,25 с; поворот —
// больше 8° за 0,25 с): держат 0,25 / 0,25 / 1 / 2,5 / 5,75 с, поворот 11 / 21 / 50 / 98 / 145° (10/25/50/75/90 %).
var FREEZE_HOLD = [0.25, 0.25, 1, 2.5, 5.75], FREEZE_TURN = [11, 21, 50, 98, 145], FREEZE_TURN_SPEED = 0.25*Math.PI/16;  // скорость — поворот за ~0,25 с (шаг демок)
function freezePick(q: readonly number[], u: number): number{ var k = Math.min(3, Math.floor(u*4)), f = u*4 - k; return q[k] + (q[k+1]-q[k])*f; }   // доля u → число по процентилям (упрощение)
function freezeLookTick(): void{
  bots.forEach(function(b, i){
    if(!b.alive) return;
    if(!isFinite(b.facing as number)) b.facing = DM.wrapPi(DM.atan2(1024-b.y, 1024-b.x));   // ещё не смотрел никуда — к середине карты (тип: isFinite(undefined) = false — это и есть проверка «взгляда ещё нет»)
    // (v430, М167, владелец: «на закупке крутятся, троятся; на мини-карте нормально») взгляд на начало тика — для сглаживания
    // рисования (draw), как в живом раунде (строка «bot.pfacing» ниже): на закупке не запоминался, и большой радар каждый
    // тик заново проводил взгляд от угла прошлого раунда до нынешнего
    botPrevFace(b, b.facing);
    b._prevAimPitch = b._aimPitch != null ? b._aimPitch : 0;
    if(b._aimPitch == null) b._aimPitch = 0;
    var F = b._fz;
    if(!F || F.round !== roundNum){ F = b._fz = {round: roundNum, until: tick, target: DM.wrapPi(b.facing!)}; }   // тип: взгляд задан строкой 160
    if(tick >= F.until){
      var seed = roundNum*7919 + i*104729 + tick;
      var turn = freezePick(FREEZE_TURN, hashRand(seed)) * Math.PI/180 * (hashRand(seed+1) < 0.5 ? -1 : 1);
      F.target = DM.wrapPi(b.facing! + turn);   // тип: взгляд задан строкой 160
      F.until = tick + Math.round(freezePick(FREEZE_HOLD, hashRand(seed+2)) * TICK_HZ) + Math.ceil(Math.abs(turn)/FREEZE_TURN_SPEED);
    }
    var d = DM.wrapPi(F.target - b.facing!);   // тип: взгляд задан строкой 160
    b.facing = DM.wrapPi(b.facing! + Math.max(-FREEZE_TURN_SPEED, Math.min(FREEZE_TURN_SPEED, d)));   // тип: взгляд задан строкой 160
  });
}


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function lookSetAimFix(bot: Bot, value: boolean){ return bot._aimFix = value; }
function lookSetLookTarget(bot: Bot, value: LookPoint | null){ if(value != null && (typeof value !== "object" || typeof value.x !== "number" || !isFinite(value.x) || typeof value.y !== "number" || !isFinite(value.y))) value = null; return bot.lookTarget = value; }
