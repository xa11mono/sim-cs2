// [хозяева: fightCover, fightCycleTick, fightSetCovLog, fightSetCovT, fightSetFc, fightStrafe] ---- перестрелка по данным (v250, вместо пиков «широкий/плечо/джиггл» и стрейфа v166) ----
// Как у про в 92 демках Ancient (tools/map/peek_bake.py → src/data/trades.json, поле peek): игрок стоит на линии,
// пока стреляет (длительность перестрелки), потом уходит с линии за укрытие (сдвиг), пережидает (пауза) и
// с долей repeek выглядывает снова на то же место; иначе перестрелка для него закончена — дальше обычная логика.
// Квантили 10/25/50/75/90 %; длительность — от первого до последнего «окна стрельбы» (окно = 0,5 с).
var PEEK_PRO = {CT:{dur:[0.0, 0.0, 0.55, 1.72, 3.14], pause:[1.08, 1.25, 1.62, 2.17, 2.61], shift:[13.93, 23.6, 40.79, 66.58, 96.11]},
                T:{dur:[0.0, 0.0, 0.41, 1.3, 2.84], pause:[1.09, 1.27, 1.67, 2.23, 2.7], shift:[14.29, 25.12, 47.4, 80.62, 119.72]}};
var PEEK_Q = [0.1, 0.25, 0.5, 0.75, 0.9];
function peekQ(q, u){   // значение распределения по квантилям (между ними — линейно, хвосты — крайние)
  if(u <= PEEK_Q[0]) return q[0];
  for(var i=1;i<PEEK_Q.length;i++) if(u <= PEEK_Q[i]) return q[i-1] + (q[i]-q[i-1])*(u-PEEK_Q[i-1])/(PEEK_Q[i]-PEEK_Q[i-1]);
  return q[q.length-1];
}
// ближайшее место не дальше R, откуда врага e не видно и куда можно дойти по прямой; из равных — дальше от врага
// (М149) «не видно» — враг не видит там ни одной части тела, плечо тоже (visParts), а не только «глаза в глаза» (hasLOS):
// иначе за укрытием торчит плечо, и перестрелка не кончается
// (v410, владелец 22.10: «игрок 9 опять дёргается», м1 р1 Mirage 1:40) укрытие проверялось одним длинным отрезком stepBlocked, а идёт
// бот туда шагами по ≈ 2 ед. — короткий шаг посередине упирался (край пола / уступ), цикл перестрелки сбрасывался (_fc = null), в тот
// же тик «стреляют в плечо» заводил его снова к тому же укрытию — 1160,1581: «за укрытие / сброс» через тик, стоял и дёргался. Теперь
// отрезок проверяется теми же короткими шагами, которыми бот пойдёт (FIGHT_STEP)
var FIGHT_STEP = 4;   // ед. карты — шаг проверки (бег за тик ≈ 2–3 ед.)
function fightPathFree(b, x0, y0, x1, y1){
  var d = DM.hypot(x1-x0, y1-y0), n = Math.max(1, Math.ceil(d/FIGHT_STEP)), px = x0, py = y0;
  for(var i = 1; i <= n; i++){ var x = x0 + (x1-x0)*i/n, y = y0 + (y1-y0)*i/n; if(stepBlocked(px, py, x, y, b)) return false; px = x; py = y; }
  return true;
}
// (v426, владелец 25.10, Mirage м1 р4: donk 1 против 4 «ушёл с линии», а стоит в открытую) укрытие — скрытое и от остальных врагов,
// которых бот знает (видел / слышал за 4 с, ≤ 1200 — exposedTo, то же, что у перезарядки), а не только от того, с кем стреляется. Такого
// рядом нет — как раньше: скрытое от него одного
// (v518b, пак 09.11 п.5; владелец А-5: «раш Б, и все в одном месте толпятся — никто не протягивает раш») укрытие — не туда, где уже стоит / куда
// уходит свой (≤ FIGHT_MATE_R), и при «давить» (fightPush) — не назад: из укрытий выбирается то, что ближе к точке задачи, а не дальше от врага
var FIGHT_MATE_R = 30;   // px — проектное число (укрытие одного человека)
function fightMateAt(b, x, y){ return bots.some(function(o){ return o !== b && o.alive && o.team === b.team && (DM.hypot(o.baseX-x, o.baseY-y) < FIGHT_MATE_R || (o._fc && o._fc.ph === "off" && DM.hypot(o._fc.cx-x, o._fc.cy-y) < FIGHT_MATE_R)); }); }
function fightCover(b, e, R, toward){
  // (отметка владельца 18.11, м1 р1 т2754, kyousuke: «опять ушёл за укрытие, но стоит в открытом») стрелок проверялся в 3D, остальные известные
  // враги — плоской линией: три укрытия подряд были на виду у T1 / T0 / T4. Теперь — общая проверка coverSafe (стрелок + известные, с шагом)
  var T0 = coverThreats(b, [e]), others = T0.filter(function(o){ return DM.hypot(o.x-e.x, o.y-e.y) > 60; });
  for(var pass = others.length ? 0 : 1; pass < 2; pass++){
    var C = [];
    for(var k=1;k<=3;k++){
      var r = R*k/3, Ck = [];
      for(var i=0;i<16;i++){
        var a = i*Math.PI/8, x = b.baseX + DM.cos(a)*r, y = b.baseY + DM.sin(a)*r;
        if(insideSolidWall(x, y) || !fightPathFree(b, b.baseX, b.baseY, x, y) || fightSeen(e, x, y, b.z) || fightMateAt(b, x, y)) continue;
        Ck.push({x:x, y:y, z:b.z, de: toward ? -DM.hypot(x-toward.x, y-toward.y) : DM.hypot(x-e.x, y-e.y)});
      }
      Ck.sort(function(p, q){ return q.de - p.de; }); C = C.concat(Ck);
    }
    var T = pass === 0 ? [e].concat(others) : [e]; T.exp = T0.exp;
    var q = coverPick(C, coverZ(b), T); if(q) return {x:q.x, y:q.y};
  }
  return null;
}
function fightSeen(e, x, y, z){ var p = visParts(e.x, e.y, e.crouching, x, y, false, true, e.z, z); return p.head || p.body; }
// (М149) место получше: рядом с укрытием (cx, cy), откуда врага видно целиком — глаза в глаза, а не одно плечо; ближе к укрытию
function fightBetter(b, e, cx, cy, R){
  var best = null, bd = Infinity;
  for(var k=1;k<=3;k++) for(var i=0;i<16;i++){
    var a = i*Math.PI/8, r = R*k/3, x = cx + DM.cos(a)*r, y = cy + DM.sin(a)*r;
    if(insideSolidWall(x, y) || !fightPathFree(b, cx, cy, x, y) || !hasLOS(x, y, e.x, e.y, b.z, e.z)) continue;
    var d = DM.hypot(x-cx, y-cy); if(d < bd){ bd = d; best = {x:x, y:y}; }
  }
  return best;
}
// (00_PLAN, ответ владельца 4, 05.11: «за укрытием — держит / джигл / меняет угол; не однообразный джигл; против AWP — плечо»)
// другое место пика: как fightBetter, но не ближе minD к прошлой точке пика (px, py)
function fightBetterAway(b, e, cx, cy, R, px, py, minD){
  var best = null, bd = Infinity;
  for(var k=1;k<=3;k++) for(var i=0;i<16;i++){
    var a = i*Math.PI/8, r = R*k/3, x = cx + DM.cos(a)*r, y = cy + DM.sin(a)*r;
    if(DM.hypot(x-px, y-py) < minD || insideSolidWall(x, y) || !fightPathFree(b, cx, cy, x, y) || !hasLOS(x, y, e.x, e.y, b.z, e.z)) continue;
    var d = DM.hypot(x-cx, y-cy); if(d < bd){ bd = d; best = {x:x, y:y}; }
  }
  return best;
}
// (v570) место, откуда врага видно целиком (голова и грудь, и чуть вбок — не впритык над краем), на своём ярусе, ближайшее
var FIGHT_COV = {n: 4, share: 0.6, r: 120, side: 6};   // проектные числа: 4 выстрела, 60 % в укрытие; искать до 120 px; запас вбок 6 px
function fightClearSpot(b, e, R){
  var best = null, bd = Infinity, Bd = VIS_BODY.stand[0], tf = visFloorAt(e.x, e.y, e.z), Hd = e.crouching ? VIS_HEAD.crouch : VIS_HEAD.stand;
  var ux = -(e.y - b.y), uy = e.x - b.x, uL = DM.hypot(ux, uy) || 1; ux /= uL; uy /= uL;
  for(var k=1;k<=4;k++) for(var i=0;i<16;i++){
    var a = i*Math.PI/8, r = R*k/4, x = b.baseX + DM.cos(a)*r, y = b.baseY + DM.sin(a)*r;
    if(insideSolidWall(x, y) || !navAt(x, y) || fightMateAt(b, x, y) || !fightPathFree(b, b.baseX, b.baseY, x, y)) continue;
    var fz = visFloorAt(x, y, b.z); if(b.z != null && Math.abs(fz - b.z) > JUMP_UP) continue;
    var ez = fz + VIS_EYE.stand, ok = true;
    for(var s = -1; s <= 1 && ok; s++){ var tx = e.x + ux*FIGHT_COV.side*s, ty = e.y + uy*FIGHT_COV.side*s;
      ok = visMarch(x, y, ez, tx, ty, tf + (e.crouching ? VIS_BODY.crouch[0] : Bd)) && visMarch(x, y, ez, tx, ty, tf + Hd); }
    if(!ok || smokeBlocks(x, y, e.x, e.y)) continue;
    var d = DM.hypot(x-b.baseX, y-b.baseY); if(d < bd){ bd = d; best = {x:x, y:y}; }
  }
  return best;
}
// место «показать плечо»: на отрезке укрытие → точка пика первое место, где врагу видно только плечо (visParts side), но не голову и тело
function fightShoulderPt(b, e, cx, cy, ax, ay){
  var L = DM.hypot(ax-cx, ay-cy); if(L < FIGHT_STEP) return null;
  for(var d = FIGHT_STEP; d < L; d += FIGHT_STEP){ var x = cx + (ax-cx)*d/L, y = cy + (ay-cy)*d/L;
    var p = visParts(e.x, e.y, e.crouching, x, y, false, true, e.z, b.z); if(p.head || p.body) return null; if(p.side) return {x:x, y:y}; }
  return null;
}
// (Б4) движение на линии (одно место): стрейф поперёк линии огня, перед выстрелом — контрстрейф (встречная клавиша + трение).
// Числа игры CS2: sv_accelerate 5.5, sv_friction 5.2, sv_stopspeed 80 ед./с. Стоял (держал угол) — до первого выстрела стоит;
// вошёл в перестрелку на ходу — гасит ту скорость; между очередями — шаг вбок и обратно (люди всегда в движении)
// шаг стрейфа, ед. игры: сдвиг вбок от взгляда между очередями у про (пауза 0,5–1,5 с; 79 + 85 демок, квантили 10/25/50/75/90 %) —
// tools/measure/engine/b4_strafe.py
// (v583a, Д29, владелец 18.11, демка Furia — Falcons, T на T Ramp: «на демке короткие быстрые стрейфы, у нас долгие и длинные») было — сдвиг
// между очередями (3 / 11 / 35 / 74 / 119 ед.: туда входил и переход на другое место). Теперь — само нажатие A / D, после которого в 0,4 с
// жмут противоположную (джиггл / стрейф): демки Mirage с каждым тиком (_motion.csv, 12 демок, 15,3 тыс. нажатий, винтовки) — сдвиг за
// нажатие 0 / 2 / 6 / 15 / 32 ед., длительность 4 / 5 / 9 / 15 / 22 тика (tools/motion/jig_pro.py)
var STRAFE_PRO = [0.5, 2, 6, 15, 32], STRAFE_PRO_T = [4, 5, 9, 15, 22];
var PEEK_KIND = {CT: [0.44, 0.47, 0.09], T: [0.12, 0.66, 0.23]};   // (Д30) доли короткий / средний / широкий в начале дуэли у про
var PEEK_SHORT_DWELL = 9, PEEK_WIDE_EXTRA = 60;   // тики (медиана нажатия A/D у про), ед. — проектное (у про широкий — дальше 80 ед. от стойки)
function csTicksTo(v, vT, vmax, crouch){
  var n = 0;
  while(v > vT + 0.5 && n < 30){
    v = Math.max(0,globalThis.playerHorizontalVelocity(v*PX_UNITS,0,-1,0,vmax*PX_UNITS,true,crouch,1/TICK_HZ)[0]/PX_UNITS);
    n++;
  }
  return n;
}
// в перестрелке идёт по пути к задаче: выйти на врага (fightMove), пока его не видно (не «держит» — F.own), и уйти из-под линии (escape: укрытие
// на перезарядку, отход раненого — отметка владельца 18.11 №7: TeSeS с пустым магазином 2,3 с «стоял за укрытием» на открытом, к укрытию не шёл)
function fcSwingGo(b){ var F = b._fc; if(!F || !b.post || b.atPost) return false;
  if(taskProp(b.post.tag, "escape")) return true;
  return !F.own && !b._sawEnemy && taskProp(b.post.tag, "fightMove"); }
function fightStrafe(b, F){
  if(b._boost){ F.sv = 0; moveSpeed(b, 0, "strafe"); return; }   // (v575, В144) на подсадке / под ней — не стрейфится
  var e = duelFoe(b, F.e), fr = b._fire, fresh = fr && tick - fr.t <= 1;
  F.own = !!(e && e.alive && (b._sawEnemy || (fr && tick - fr.t < 16)));
  if(!F.own){ F.sv = undefined; return; }
  if(b._climb) return;
  var dx = e.x - b.baseX, dy = e.y - b.baseY, L = DM.hypot(dx, dy) || 1, ax = -dy/L, ay = dx/L, vmax = SPEED*weaponSpeedMul(b);
  if(F.sv === undefined){   // скорость, с которой вошёл в перестрелку, — дальше она (её гасит или продолжает стрейфом)
    var TR = b._trail || [], tp = TR.length >= 2 ? TR[TR.length-2] : {x:b.baseX, y:b.baseY};   // куда шёл последние ~0,25–0,5 с
    var pr = (b.baseX - tp.x)*ax + (b.baseY - tp.y)*ay;
    F.sdir = pr >= 0 ? 1 : -1; F.sv = F.sdir*Math.min(vmax, Math.max(b.curSpeed || 0, Math.abs((b._keys || {}).v || 0))); F.legT = 0;   // (v575) и ход качания A / D (tick) — дальше он у перestrелки
    if(b._keys) b._keys.v = 0;
  }
  if(b.lastShotTick >= F.t) F.started = true;
  // контрстрейф начинается так, чтобы к моменту, когда можно стрелять, скорость упала до той, на которой выстрел «стоит того»
  // (fireVAcc — то же правило, что в tryShoot): вблизи — почти с ходу, вдали — до остановки
  var v = b._pmotion ? DM.hypot(b._pmotion.vx,b._pmotion.vy)/PX_UNITS : Math.abs(F.sv);
  if(b.crouching) vmax = Math.min(vmax,85/PX_UNITS);
  var vT = fresh ? fireVAcc(b, e, L) : 0;
  var stop = (!F.started && v < 1) || (fresh && !b._reloading && fr.inT <= csTicksTo(v, vT, vmax, b.crouching) + 1);
  if(!stop){
    var so = (b.baseX - F.ax)*ax + (b.baseY - F.ay)*ay;
    // (v583a, Д29) нажатие A / D — по времени, как у про (STRAFE_PRO_T, тики), а не «до сдвига»: разгон и торможение — физика CS2 ниже; ушёл от точки
    // начала дальше верха сдвигов про (STRAFE_PRO[4]) — следующее нажатие обратно к ней. Было: до сдвига STRAFE_PRO от точки начала — бот разгонялся
    // до полного хода, и между разворотами выходило 19–21 ед. за 16–17 тиков против 6 ед. за 9 тиков у про (облако, снимок м1)
    if(!F.legT) F.legT = tick + Math.max(2, Math.round(peekQ(STRAFE_PRO_T, fightRand(b, 7))));
    // (v575, В140) до первого выстрела вышедший с ходу продолжает выход, а гасит ход встречной клавишей прямо перед выстрелом (stop выше):
    // у про первая пуля винтовки при выходе — на 69 ед./с (медиана; 25/75 % — 32/103), у бота разворот на первом шаге стрейфа гасил ход до 0
    if(F.started && (tick >= F.legT || F.sdir*so >= STRAFE_PRO[4]/PX_UNITS)){ F.sdir = -F.sdir; F.legT = tick + Math.max(2, Math.round(peekQ(STRAFE_PRO_T, fightRand(b, 8 + (tick & 7))))); }
  }
  var onLine = b._sawEnemy && hasLOS(b.baseX, b.baseY, e.x, e.y, b.z, e.z);
  var keepsLine = function(x,y,z){ return !onLine || hasLOS(x,y,e.x,e.y,z,e.z); };
  var mx = ax * F.sdir, my = ay * F.sdir;
  if(!stop && typeof wpnKillDist === "function"){
    var wkF = b.primary || (b.weapon && b.weapon.key) || "";
    var wClsF = typeof posWeaponClass === "function" ? posWeaponClass(b) : "rifle";
    var closeWF = (wClsF === "smg" || (wClsF === "pistol" && wkF !== "DEAGLE"));
    if(closeWF && L > wpnKillDist(b)[1] * 1.15 && (b._visible || []).length <= 1){
      mx = mx * 0.85 + (dx / L) * 0.52;
      my = my * 0.85 + (dy / L) * 0.52;
    }
  }
  var moved = botPathMotion(b,stop ? 0 : mx,stop ? 0 : my,vmax,false,stop,keepsLine);
  if(!moved || b._pmotion.contact && b.curSpeed < 1){
    F.sdir = -F.sdir; F.legT = 0;
    if(!moved && !stop) moved = botPathMotion(b,0,0,vmax,false,true,keepsLine);
  }
  F.sv = moved ? (b._pmotion.vx*ax-b._pmotion.vy*ay)/PX_UNITS : 0;
  if(!moved) moveSpeed(b, 0, "strafe");
  moveWalk(b, false, "strafe");
}
function fightRand(b, salt){ return hashRand(tick*31 + b.id.charCodeAt(0)*17 + b.id.charCodeAt(b.id.length-1)*7 + salt); }
// (дуэли, ответ нейросети владельца 05.11 — docs/tasks/OWNER_PERF_DUELS_2026-11-05.md; замечание владельца Д1: «увидели — сразу за стенку
// и стоят») пик за инфой и дуэль — разные: таймер про (PEEK_PRO dur — окно между первым и последним выстрелом у про, пауза, доля повторного
// пика) — для пика; в дуэли бот остаётся на линии, пока это выгодно, и уходит, когда стало невыгодно. Выгодно: враг этой перестрелки виден
// и жив, бот в обмене не позади (получил от всех с начала перестрелки не больше, чем нанёс ему), второй видимый враг — только если свой рядом
// может его открыть (размен), бот не перезаряжается. Чисел нет: «впереди» — сравнение урона, а не порог HP (в ответе чисел нет)
function duelHits(L, t0, id){ var s = 0; (L || []).forEach(function(h){ if(h[0] >= t0 && (id == null || h[1] === id)) s += h[2]; }); return s; }
function knownDuelDmgOut(b, t0, id){
  var HT = teamIntel[b.team] && teamIntel[b.team].hurt; if(!HT) return 0;
  if(id != null) return duelHits(HT[id] && HT[id].hits, t0, null);
  var s = 0; for(var k in HT) s += duelHits(HT[k] && HT[k].hits, t0, null); return s;
}
function knownEnemyHp(b, id){
  var h = teamIntel[b.team] && teamIntel[b.team].hurt && teamIntel[b.team].hurt[id];
  return h ? Math.max(1, h.hp) : 100;
}
function knownLastShotTick(b, enemy){
  if(!enemy) return -1;
  var best = -1;
  if((b._visible || []).indexOf(enemy) >= 0 && enemy.lastShotTick != null && (!b._visSince || b._visSince[enemy.id] == null || enemy.lastShotTick >= b._visSince[enemy.id])) best = Math.max(best, enemy.lastShotTick);
  var hsFightOk = !!(b.heardSound && b.heardSound.src === enemy.id && !(typeof hearIsNadeObj === "function" ? hearIsNadeObj(b.heardSound) : (b.heardSound.kind === "he" || b.heardSound.kind === "bounce")) && b.heardSound.kind !== "nade");
  if(hsFightOk) best = Math.max(best, b.heardSound.tick || -1);
  var shotKnown = ((b._visible || []).indexOf(enemy) >= 0 || b._hurtT === b._shotAtT || (hsFightOk && Math.abs((b.heardSound.tick || 0) - (b._shotAtT || -9999)) <= 8));
  if(b._shotAtBy === enemy && b._shotAtT != null && shotKnown) best = Math.max(best, b._shotAtT);
  return best;
}
// (v518b, пак 09.11 п.5) задача требует давить, а не дуэль «по таблице»: числа перестрелки про (PEEK_PRO) — про одиночную дуэль; а когда сбивают
// дефуз / не успевают дефузнуть (taskSlackSec, 110 — бомба) или T идёт выходом к своей точке на сайте — стоять за укрытием нельзя. Владелец:
// А-39 «трое T просто стоят … не дают даже дефуз сбить», А-5 «никто не протягивает раш». Тогда: на линии — пока не проигрывает обмен
// заметно (FIGHT_PUSH_LOSE HP), укрытие — вперёд по задаче, выглядывает снова всегда
var FIGHT_PUSH_SLACK = 8, FIGHT_PUSH_LOSE = 30;   // с, HP — проектные числа
function fightPush(b){
  if(bomb && bomb.state === "planted") return taskSlackSec(b) < FIGHT_PUSH_SLACK;
  var tt = teamTac.T;
  return b.team === "T" && b.tRole !== "lurker" && !!tt && tt.phase === "execute" && !!b.post && DM.hypot(b.post.x-b.baseX, b.post.y-b.baseY) > 120 && tt.site && SITES[tt.site] && DM.hypot(b.post.x-SITES[tt.site].x, b.post.y-SITES[tt.site].y) < 600;
}
// (v520, отметка владельца 09.11 м200 р3 и ответ владельца: «увидели друг друга — 2–3 выстрела и оба синхронно за стену, вместо того чтобы
// стреляться; уйти — по ситуации: в упор шансов уйти мало, вдалеке с малым HP — уходит; не выходить с малым числом патронов и не перезаряжаться
// в дуэли; двое — по ситуации; задача (сбить дефуз) — быть всегда») уход с линии решала не картина боя, а таймер «длительность пика про» (≈ 1 с)
// и «выгодно ли» в одном тике; повторный выход — жребий 26 %. Теперь одна оценка размена из того, что знает игрок: сколько мне стрелять до фрага
// (урон оружия на дистанции, броня, разброс и прицел, HP врага = 100 − сколько я ему нанёс), сколько им до моего (кто меня видит — их урон
// складывается, их прицел — как мой: чужого умения игрок не знает), сколько мне идти до укрытия, хватит ли патронов
function duelTTK(sh, tg, d, hp, armored, skill){
  var w = sh.weapon; if(!w || !w.dmg || !w.rpm) return {t: Infinity, shots: 0};
  var dmg = w.dmg * DM.pow(w.rm || 1, d*PX_UNITS/500) * (armored ? (w.armorPen || 1) : 1);
  var S = {x: sh.x, y: sh.y, px: sh.px, py: sh.py, skill: skill, weapon: w, crouching: sh.crouching};
  // попадание и в голову — та же модель, что у выстрела (tryShoot: тело BODY_HALF, голова HEAD_HALF; в голову — урон ×4, как в CS2)
  var dd = Math.max(8, d), a = aimSigma(S, tg, d), s2 = DM.pow(shotSpread(S, 0), 2) + a*a, pIn = function(h){ var A = DM.atan(h/dd); return 1 - DM.exp(-(A*A)/(2*s2)); };
  var pAny = Math.max(0.02, pIn(BODY_HALF)), pHead = Math.min(pAny, pIn(HEAD_HALF)), perShot = (pAny - pHead)*dmg + pHead*dmg*4;
  var shots = Math.ceil(Math.max(1, hp)/Math.max(0.5, perShot));
  return {t: shots*60/w.rpm, shots: shots};
}
var DUEL_LOSE_K = 0.6;
// (v524, ответ владельца 10.11: «с полным HP не уходит оттого, что у врага оружие сильнее; уходит, когда реально проигрывает — получил много
// урона»; «уходят, когда магазин пуст»; выжимка: решает реальное преимущество — HP обоих, нанесённый урон, свои рядом, несколько врагов, путь
// отхода, — а не класс оружия) одна оценка из того, что знает игрок. Баланс размена = (сколько нашей стороне до фрага врага) против (сколько
// их стороне до моего): мой огонь + огонь своих, кто этого врага видит (радар); огонь каждого видимого мне врага, делённый на тех наших, по
// кому он может стрелять (я + свои, кто его видит). «Проигрываю» — баланс заметно хуже (< DUEL_LOSE_K, проектное число), чем в таком же бою
// 1 на 1 при полном HP у обоих (r0): само оружие и дистанция в r0 уже учтены, поэтому оружие сильнее — не причина; причина — потерянное HP,
// второй враг без своего на размен. Патроны: стрелять нечем (магазин пуст / перезарядка) — причина уйти; «мало» — нет
function duelBalance(b, e, d, eHp, vis){
  var sk = b.skill || 1, mine = duelTTK(b, e, d, eHp, true, sk), mine0 = duelTTK(b, e, d, 100, true, sk), theirs0 = duelTTK(e, b, d, 100, !!b.armor, sk);
  var mates = bots.filter(function(m){ return m !== b && m.alive && m.team === b.team; });
  var sees = function(o){ return mates.filter(function(m){ return (m._visible || []).indexOf(o) >= 0; }); };
  var myRate = mine.t < Infinity ? 1/mine.t : 0;
  sees(e).forEach(function(m){ var r = duelTTK(m, e, DM.hypot(e.x-m.x, e.y-m.y), eHp, true, sk); if(r.t < Infinity) myRate += 1/r.t; });
  var rate = 0;
  vis.forEach(function(o){ var r = duelTTK(o, b, DM.hypot(o.x-b.x, o.y-b.y), b.hp, !!b.armor, sk); if(r.t < Infinity) rate += (1/r.t)/(1 + sees(o).length); });
  var theirs = rate > 0 ? 1/rate : Infinity, mineT = myRate > 0 ? 1/myRate : Infinity;
  var r0 = mine0.t < Infinity ? theirs0.t/mine0.t : 0;
  return {mine: mine, mineT: mineT, theirs: theirs, r0: r0, lose: !(mineT < Infinity) || theirs < mineT*r0*DUEL_LOSE_K};
}
// выглянуть / выйти снова на врага e в точке (x, y): та же оценка (то, что знает игрок: нанесённый урон, своё HP, оружие врага, дистанция) —
// для повторного пика в бою (fightCycleTick) и для выхода после боя (contactTick). ammoOk — хватает ли патронов на этого врага (мало и есть
// время — перезарядится за укрытием до выхода; времени нет — выходит с остатком)
// (изоляция, аудит Codex F-B, 27.11) противник перестрелки глазами бота: видит его сам — сам объект (видно всё, что читает оценка: место, поза,
// ствол в руках); не видит — снимок последнего увиденного (b.know: место, высота, ствол, поза) или переданный снимок (звук выстрела в плечо);
// жив — киллфид. Было: живой объект F.e / SS.by и его настоящие место, поза и оружие после потери зрения
function duelFoe(b, e, at){
  if(!e) return null; if((b._visible || []).indexOf(e) >= 0) return e;
  var B = b.know && b.know.enemies && b.know.enemies[e.id], S = at || (B && B.seen); if(!S) return null;
  return {id: e.id, team: e.team, alive: e.alive, x: S.x, y: S.y, z: S.z, px: S.x, py: S.y, weapon: S.weapon ? WEAPONS[S.weapon] || null : null, primary: S.primary || null, crouching: !!S.crouching, tick: S.tick};
}
function duelOdds(b, e, x, y){
  if(!e || !e.alive) return null;
  var d = DM.hypot(x-b.x, y-b.y), P = {x:x, y:y, px:x, py:y, weapon:e.weapon, crouching:e.crouching, alive:true};
  var B = duelBalance(b, P, d, knownEnemyHp(b, e.id), [P]);
  var need = Math.min(B.mine.shots, (b.weapon && b.weapon.mag) || B.mine.shots);
  return {mine: B.mine, theirs: B.theirs, ammoOk: !b._reloading && b.ammo >= need, ok: !b._reloading && b.ammo > 0 && !B.lose};
}
function duelEval(b, F, cover){
  var e = duelFoe(b, F.e, F.at); if(!e || !e.alive) return null;
  var vis = (b._visible || []).filter(function(o){ return o.alive && o.team !== b.team; }), seesE = vis.indexOf(F.e) >= 0;
  var eHp = knownEnemyHp(b, e.id);
  var B = duelBalance(b, e, DM.hypot(e.x-b.x, e.y-b.y), eHp, vis.length ? vis : [e]);
  var canShoot = !b._reloading && b.ammo > 0;
  var ret = cover ? evalTravel(b, cover, {targetZ: cover.z != null ? cover.z : b.z}).sec : Infinity;
  return {sees: seesE, mine: B.mineT, theirs: B.theirs, ret: ret, ammoOk: canShoot, win: canShoot && !B.lose, trapped: ret >= B.theirs, bal: B.r0 > 0 && B.mineT < Infinity ? (B.theirs/B.mineT)/B.r0 : 0};
}
// (v523) причина последнего решения перестрелки — только запись (подпись на экране, запись матча rec2): почему ушёл с линии / остался / бой кончился
function fcWhy(b, why){ b._fcWhy = why; b._fcWhyT = tick; }
// (v525) перестрелку снаружи (не из fightCycleTick) снимает только эта функция — с причиной
function fcEnd(b, why){ fightSetFc(b, null); fcWhy(b, why); }
// каждый тик движения: фазы line (на линии) → off (за укрытием) → back (выглядывает снова) → line …
function fightCycleTick(b, busy){
  var F = b._fc, D = PEEK_PRO[b.team];
  if(busy || !b.alive){ fightSetFc(b, null); return; }
  // (М149, владелец 20.10) по боту стреляют в плечо, торчащее из-за укрытия, а он стрелка целиком не видит: через время реакции
  // (профиль игрока) — сразу за укрытие, где не видно ничего; выглянет снова (как у про — repeek) — с места, откуда видно врага целиком
  var SS = b._shoulderShot;
  var ssAlive = !!(SS && (!SS.byId || !(b.know && b.know.enemies && !b.know.enemies[SS.byId])));
  var ssNew = !!(SS && ssAlive && tick - SS.t < TICK_HZ && tick - SS.t >= (b.reactionTicks || 0) && (!F || F.ss !== SS.t));
  // (v520) стрелка видно хоть краем (голова, тело, плечо) — отвечать есть по чему: обычная дуэль с оценкой размена; за укрытие — только когда его не видно
  // совсем (было: видно плечо — уходил; оба выглядывали краем — уходили оба)
  if(ssNew && (b._visible || []).some(function(e){ return e.id === SS.byId; })) ssNew = false;
  if(!F){
    if((!b._sawEnemy && !ssNew) || (b.state !== "engage" && b.state !== "hold")) return;
    F = fightSetFc(b, {ph:"line", ax:b.baseX, ay:b.baseY, t:tick, t0:tick, until:0, seen:tick});
  }
  if(b._sawEnemy){ F.seen = tick; F.e = b._nearestEnemyBot; }
  // (v435, М168, скрин владельца 26.10: после фрага «бой · на линии · не видит врага») противник этой перестрелки убит (киллфид), другого
  // не видит и по нему не стреляют — перестрелка кончилась сейчас. Раньше «на линии» держалось до паузы про (до 2,7 с) / конца стрельбы
  // и только тогда проверялось, жив ли враг
  if(F.e && !F.e.alive && !b._sawEnemy && !ssNew){ fightSetFc(b, null); fcWhy(b, "конец: враг убит"); return; }
  F.moving = false;
  if(ssNew && F.sh && !F.sh.done){ F.sh.done = true; ssNew = false; F.ss = SS.t; }   // показывал плечо — AWP выстрелил: выглядывает, пока он перезаряжается
  if(ssNew && F.ph !== "off"){
    F.ss = SS.t; F.e = null;
    var ssFoe = {id: SS.byId || "?", x: SS.at.x, y: SS.at.y, z: SS.at.z, weapon: (SS.at.weapon && WEAPONS[SS.at.weapon]) || null, crouching: false};
    var SB = duelFoe(b, ssFoe, SS.at) || ssFoe;
    var cs = fightCover(b, SB, peekQ(D.shift, fightRand(b, 5))) || fightCover(b, SB, D.shift[4]);
    // (v520) уйти успеваю — ухожу; до укрытия дольше, чем меня убьют, — остаюсь (в упор уйти нельзя)
    var DVs = cs ? duelEval(b, {e: ssFoe, at: SS.at}, cs) : null; if(DVs && DVs.trapped && b.ammo > 0 && !b._reloading) cs = null;
    if(cs){
      F.ph = "off"; F.mv = 0; F.retreat = true; F.own = false; F.cx = cs.x; F.cy = cs.y; F.ax = b.baseX; F.ay = b.baseY; F.seen = tick;
      F.until = tick + Math.round(peekQ(D.pause, fightRand(b, 6))*TICK_HZ);
      F.better = fightBetter(b, SB, cs.x, cs.y, D.shift[4]); fcWhy(b, "ушёл: стреляют в плечо, стрелка не видно");
      if(!b._fcS || tick - b._fcS > 4*TICK_HZ){ b._fcS = tick; logEvent(b.id+": стреляют в плечо из-за укрытия — ухожу за укрытие"); }
    }
  }
  if(F.ph === "line"){
    fightStrafe(b, F);
    // (v568, отметка владельца м3 р1 47 с, CT1: «уходит в укрытие и стоит очень долго») враг пропал дольше обычной паузы про между выглядываниями
    // (медиана D.pause[2]: CT 1,62 с, T 1,67 с) — перестрелка кончилась, дальше задача. Было — верхний край (D.pause[4], 2,6–2,7 с): стоял на линии
    if(!b._sawEnemy && tick - F.seen > D.pause[2]*TICK_HZ){ fightSetFc(b, null); fcWhy(b, "конец: врага не видно дольше паузы"); return; }   // враг пропал — перестрелка кончилась
    if(!F.until && b.ammo <= 0) F.until = tick;
    if(!F.until && b.lastShotTick >= F.t) F.until = b.lastShotTick + Math.max(b.reactionTicks || 1, 8);   // (v520) первая оценка размена — через время реакции после первого выстрела (было: таймер «длительность пика про» ≈ 1 с)
    if(F.until && tick >= F.until){
      var e = duelFoe(b, F.e);
      if(!e){ fightSetFc(b, null); return; }
      var push = fightPush(b), tw = push && b.post ? {x:b.post.x, y:b.post.y} : null;
      // (v530, отметка владельца 10.11 «игра снова лагает»: поиск укрытия — 21 мс, а считался при каждой оценке размена — 68 раз за 10 с) укрытие
      // ищется, только когда оно нужно: размен не мой или стрелять нечем. Решение то же (на «вижу врага / размен мой» укрытие не влияло)
      // (v570, отметка владельца м1 р3 28,7 с: «T3 не может попасть в 8 — почему не сменит позицию, а бегает и стреляет, сливая патроны») с
      // верхнего яруса из глубины CT внизу виден впритык: оценка «вижу, размен мой» оставляла на линии, а 35 из 40 пуль уходили в край уступа.
      // Пули в укрытие видны (попадания в стену) — большая их часть в этом отрезке перестрелки: шаг на место рядом, откуда враг виден целиком
      var cvL = b._covLog || [], cvT = b._covT || [], cvN = 0, cvC = 0;
      for(var ci = 0; ci < cvL.length; ci++) if(cvT[ci] >= F.t){ cvN++; cvC += cvL[ci]; }
      if(cvN >= FIGHT_COV.n && cvC >= FIGHT_COV.share*cvN && !b._reloading){
        var cl = fightClearSpot(b, e, Math.max(D.shift[4], FIGHT_COV.r));
        if(cl){ F.ph = "back"; F.mv = 0; F.ax = cl.x; F.ay = cl.y; F.cx = b.baseX; F.cy = b.baseY; fightSetCovLog(b, []); fightSetCovT(b, []); fcWhy(b, "меняю угол: пули уходят в укрытие");
          if(!b._fcCv || tick - b._fcCv > 4*TICK_HZ){ b._fcCv = tick; logEvent(b.id+": пули уходят в край — шаг туда, откуда видно целиком"); }
          return; } }
      var c0 = null, DV = duelEval(b, F, null);
      if(DV && DV.sees && !DV.win){ c0 = fightCover(b, e, peekQ(D.shift, fightRand(b, 2)), tw) || fightCover(b, e, D.shift[4], tw); DV = duelEval(b, F, c0); }
      // размен выигрываю (или до укрытия дольше, чем меня убьют — уйти не успею) — стреляю дальше; следующая оценка — через время реакции
      if(DV && !DV.sees && F.pk === "short" && F.cx != null){ F.pk = null; F.ph = "off"; F.mv = 0; F.until = tick + Math.round(peekQ(D.pause, fightRand(b, 14))*TICK_HZ); fcWhy(b, "короткий пик: врага не видно — назад"); return; }   // (Д30)
      if(DV && !DV.sees){
        var smkSep = smokes && smokes.length && typeof smokeBlocks === "function" && smokeBlocks(b.x, b.y, e.x, e.y, visBotZ(b) + VIS_EYE.stand, visBotZ(e) + VIS_EYE.stand);
        if(smkSep){
          var cSmkF = fightCover(b, e, peekQ(D.shift, fightRand(b, 2)), tw) || fightCover(b, e, D.shift[4], tw);
          if(cSmkF){ F.ph = "off"; F.mv = 0; F.cx = cSmkF.x; F.cy = cSmkF.y; F.ax = b.baseX; F.ay = b.baseY; F.own = false; F.until = tick + Math.round(peekQ(D.pause, fightRand(b, 3))*TICK_HZ); fcWhy(b, "враг за смоком — ушёл за укрытие"); return; }
          fcEnd(b, "враг за смоком"); return;
        }
        F.until = tick + 4; return;
      }   // врага не видно — стрелять не в кого: держит угол на линии (где появится), не отходит; бой кончится по «враг пропал» выше
      if(DV && DV.sees && (DV.win || (DV.trapped && !b._reloading && b.ammo > 0))){ F.until = tick + Math.max(b.reactionTicks || 1, 8); fcWhy(b, DV.win ? "остался: размен мой" : "остался: уйти не успею");
        if(!b._fcD || tick - b._fcD > 4*TICK_HZ){ b._fcD = tick; logEvent(b.id+": "+(DV.win ? "размен мой" : "уйти не успею")+" (мне до фрага "+DV.mine.toFixed(2)+" с, им "+DV.theirs.toFixed(2)+" с, до укрытия "+(DV.ret < 99 ? DV.ret.toFixed(2) : "—")+" с) — стреляю дальше"); }
        return; }
      if(push && duelHits(b._hitIn, F.t0, null) - knownDuelDmgOut(b, F.t0, e.id) < FIGHT_PUSH_LOSE && !b._reloading && b.ammo > 0){
        F.until = tick + Math.max(b.reactionTicks || 1, Math.round(peekQ(D.dur, fightRand(b, 9))*TICK_HZ)); fcWhy(b, "остался: давлю по задаче");
        if(!b._fcP || tick - b._fcP > 4*TICK_HZ){ b._fcP = tick; logEvent(b.id+": давлю по задаче — остаюсь на линии"); }
        return; }
      // (v583a, владелец 17.11: «раненый боец потом стоит и ничего не делает»; демки про, 9,3 тыс. раненых CT на сайте до планта, Mirage + Ancient:
      // за 3 с отходят от врага 21 %, стоят 9–11 %; у ботов — отходят 10–13 %, стоят 16–22 %) уже ранен в этой перестрелке — уходит не на шаг
      // за угол, а глубже: дальнее кольцо укрытия (D.shift[4] — верх сдвигов про), от врага. Проектное: правило «ранен → глубже»
      var hurtNow = duelHits(b._hitIn, F.t0, null) > 0;
      var c = (hurtNow ? fightCover(b, e, D.shift[4], tw) : null) || c0 || fightCover(b, e, peekQ(D.shift, fightRand(b, 2)), tw) || fightCover(b, e, D.shift[4], tw);
      if(!c){ F.until = 0; F.t = tick; fcWhy(b, "остался: укрыться негде"); return; }   // укрыться негде — остаётся на линии
      F.ph = "off"; F.mv = 0; F.cx = c.x; F.cy = c.y; F.ax = b.baseX; F.ay = b.baseY; F.own = false;
      F.until = tick + Math.round(peekQ(D.pause, fightRand(b, 3))*TICK_HZ);
      fcWhy(b, "ушёл: " + (!DV ? "нет оценки" : !DV.ammoOk ? (b._reloading ? "перезаряжаюсь" : "магазин пуст") : "проигрываю размен (баланс " + DV.bal.toFixed(2) + " от равного; нам " + (DV.mine < 99 ? DV.mine.toFixed(1) : "—") + " с, им " + (DV.theirs < 99 ? DV.theirs.toFixed(1) : "—") + " с)"));
      if(!b._fcV || tick - b._fcV > 4*TICK_HZ){ b._fcV = tick; logEvent(b.id+": размен не мой"+(DV ? " (мне до фрага "+(DV.mine < 99 ? DV.mine.toFixed(2) : "—")+" с, им "+DV.theirs.toFixed(2)+" с"+(DV.ammoOk ? "" : ", стрелять нечем")+")" : "")+" — ушёл с линии за укрытие"); }
    }
    return;
  }
  // (v415, Б5к шаг 3, М154) снова вижу врага — на линию. Раньше и в фазе «off» сразу: решив уйти, бот на следующем тике ещё видел врага
  // (шага не сделал) — уход отменялся (подпись v414 на м3: 160 снимков за 45 с). Теперь уход доходит до укрытия; на линию — только если
  // и у укрытия враг виден (укрытие не спасает). Уходя от выстрелов в плечо (retreat) — как раньше, не останавливается
  var atCover = F.ph === "off" && DM.hypot(F.cx-b.baseX, F.cy-b.baseY) < 2;
  // (v583a, Д29 п.3, владелец 18.11 по видео 1: «по нему стреляют — не отвечает, уходит за укрытие, плечо видно — добивают») CT2 ушёл «стреляют в
  // плечо, стрелка не видно» (стрелял другой T), дошёл до укрытия и 1 с стоял там, видя T1 целиком (голова + тело, тот его тоже), с одним выстрелом:
  // уход от выстрелов в плечо (retreat) не возвращал на линию и у укрытия. Теперь у укрытия враг виден — укрытие не спасает: на линию, стрелять
  if(b._sawEnemy && !(F.ph === "off" && !atCover)){ if(F.ph === "off") b._fcSnap = tick;   // у укрытия видно врага — для подписи «почему»
    F.ph = "line"; F.ax = b.baseX; F.ay = b.baseY; F.t = tick; F.until = 0; F.retreat = false; F.better = null; F.sv = undefined; return; }   // снова вижу врага — на линии (уходя от выстрелов в плечо — не останавливается)
  // (отметка владельца 18.11 №7) за укрытием перезаряжается — на линию не выходит, пока не перезарядился (было: с пустым магазином шёл выглядывать)
  if(F.ph === "off" && b._reloading) F.until = Math.max(F.until || 0, tick + 1);
  if(F.ph === "off" && tick >= F.until && (!F.retreat || DM.hypot(F.cx-b.baseX, F.cy-b.baseY) < 2)){
    F.retreat = false;
    // раненого мной врага (в обмене впереди) — выглядывает добить (ответ нейросети: пик становится дуэлью, если «можно добить раненого»);
    // иначе — доля повторного пика про
    var fin = F.e && F.e.alive && knownDuelDmgOut(b, F.t0, F.e.id) > duelHits(b._hitIn, F.t0, null);
    // (v520) выглянуть снова — по той же оценке (с места, где враг был виден): размен мой, добить раненого или задача; патронов на врага мало —
    // сначала перезарядка за укрытием (ждёт, не выходит); проигрываю — не выглядывает, перестрелка для него закончена (жребия 26 % больше нет)
    var FE = duelFoe(b, F.e), DO = FE ? duelOdds(b, FE, FE.x, FE.y) : null;
    // патронов на врага мало — перезаряжается здесь, за укрытием (сам начинает: тактическая перезарядка ниже 35 % магазина могла не включиться —
    // отметка владельца 10.11: karrigan 10/12 ждал перезарядку 4 с и стоял), пока идёт — ждёт
    if(DO && !DO.ammoOk && !b._sawEnemy && !b._reloading && b.weapon && b.ammo < b.weapon.mag && (b.ammo <= 0 || !fightPush(b))){ reloadSetReloading(b, true); reloadSetReloadUntil(b, tick + Math.round(b.weapon.reload*TICK_HZ)); reloadHeard(b, b.weapon); }
    // (v560, В85, разбор владельца 11.11: «пострелялся, остался на месте» — выглянул «добить раненого», когда шла перезарядка, и погиб)
    // перезарядка идёт — ждёт за укрытием всегда (патронов «хватает» по счёту, а стрелять ими нельзя, пока не перезарядился)
    if(b._reloading){ F.until = Math.max(F.until, b.reloadUntil); fcWhy(b, "за укрытием: перезаряжаюсь"); return; }
    if(!fin && !fightPush(b) && !(DO && DO.ok)){ fightSetFc(b, null); fcWhy(b, "конец: не выглядываю — " + (!DO ? "врага нет" : "проигрываю размен")); return; }   // не выглядывает снова — перестрелка закончена ((v518b) давить по задаче — выглядывает всегда)
    var isCarFc = b.team === "T" && typeof teamTac !== "undefined" && teamTac.T && teamTac.T._carId === b.id;
    var postTagFc = b.post ? String(b.post.tag || "") : "";
    var postFarFc = !b._sawEnemy && b.post && (DM.hypot(b.post.x - b.baseX, b.post.y - b.baseY) > 420 || (isCarFc && /^(stage|plantspot|default:)/.test(postTagFc) && DM.hypot(b.post.x - b.baseX, b.post.y - b.baseY) > 220));
    if(postFarFc){ fightSetFc(b, null); fcWhy(b, "конец: новая командная задача"); return; }
    F.ph = "back"; F.mv = 0; F.stall = 0; F.nPeek = (F.nPeek || 0) + 1; F.sh = null; fcWhy(b, "выглядываю: " + (fin ? "добить раненого" : (DO && DO.ok) ? "размен мой" : "задача"));
    if(F.better){ F.ax = F.better.x; F.ay = F.better.y; F.better = null; }   // (М149) выглядывает с места, откуда видно врага целиком
    // (ответ 4) второй и дальше пик в этой перестрелке — с другого места (не ближе медианы сдвига про D.shift[2] к прошлому): не однообразный джигл
    // (v521, владелец 10.11: «чередовать, чтобы врагу было тяжелее попасть: можно 2 раза пикнуть с одного места, на третий уйти, можно сразу на
    // второй, можно вообще не пикать — нет конкретного правила») противник видел меня в этой точке и ждёт там же: чем больше раз видел (F.samePk),
    // тем вероятнее выход с другого места (не ближе медианы сдвига про к прошлому) — доля 1 − 0,5^раз (проектное число); выходить ли вообще — оценка
    // размена выше (duelOdds)
    else if(F.nPeek >= 1 && FE && fightRand(b, 11) >= DM.pow(0.5, F.samePk || 1)){ var nb = fightBetterAway(b, FE, F.cx, F.cy, D.shift[4], F.ax, F.ay, D.shift[2]); if(nb){ F.ax = nb.x; F.ay = nb.y; F.samePk = 0; } }
    F.samePk = (F.samePk || 0) + 1;
    // (v583a, Д30, владелец 18.11: «в перестрелке — разные пики, не один вид под одну ситуацию») вид выхода — жребий с весами про: каким пиком
    // начиналась перестрелка (12 демок Mirage с каждым тиком, tools/motion/peek_types_pro.py; ≈ 93 дуэли — доли примерные): CT короткий 44 % /
    // средний 47 % / широкий 9 %, T — 12 / 66 / 23 %. Короткий — выглянул и сразу назад, если размен не мой (оценка — через PEEK_SHORT_DWELL);
    // средний — на место выхода, как было; широкий — дальше места выхода от укрытия на PEEK_WIDE_EXTRA (если там пол и не упёрся)
    var PW = PEEK_KIND[b.team] || PEEK_KIND.T, ur = fightRand(b, 13); F.pk = ur < PW[0] ? "short" : ur < PW[0] + PW[1] ? "mid" : "wide";
    if(F.pk === "wide"){ var wdx = F.ax - F.cx, wdy = F.ay - F.cy, wl = DM.hypot(wdx, wdy);
      if(wl > 0.5){ var wx = F.ax + wdx/wl*PEEK_WIDE_EXTRA/PX_UNITS, wy = F.ay + wdy/wl*PEEK_WIDE_EXTRA/PX_UNITS;
        if(!stepBlocked(F.ax, F.ay, wx, wy, b) && navNearLevel(wx, wy, 0, b.z) && !inFire(wx, wy, b.z)){ F.ax = wx; F.ay = wy; } else F.pk = "mid"; } else F.pk = "mid"; }
    // (ответ 4) против AWP (оружие врага видно) — сначала плечо: выстрелил — выглядывает целиком, пока он перезаряжается; нет — через паузу про
    if(FE && ((FE.weapon && FE.weapon.key === "AWP") || (FE === F.e ? seenPrimary(FE, b) : FE.primary) === "AWP")){ var shp = fightShoulderPt(b, FE, F.cx, F.cy, F.ax, F.ay); if(shp) F.sh = {x:shp.x, y:shp.y, t0:0, shot:knownLastShotTick(b, F.e), done:false}; }
  }
  // (отметка владельца 18.11 №7) уходит из-под линии по задаче (escape: укрытие на перезарядку, отход раненого) — ноги ведёт путь задачи (tick,
  // fcSwingGo), цикл свою точку укрытия не тянет: было — путь к укрытию и цикл к своему гасили друг друга, бот стоял на открытом
  // дошёл — его укрытие и есть место задачи (у цикла было своё — то, откуда ушёл, на открытом)
  if(b.post && taskProp(b.post.tag, "escape")){ if(F.ph === "off"){ F.cx = b.post.x; F.cy = b.post.y; } if(!b.atPost){ F.mv = 0; return; } }
  if(F.ph === "back"){
    if(b._reloading){ F.ph = "off"; F.mv = 0; F.until = Math.max(F.until || 0, b.reloadUntil || (tick + 32)); fcWhy(b, "перезарядка: не выхожу"); return; }
    var isCarBack = b.team === "T" && typeof teamTac !== "undefined" && teamTac.T && teamTac.T._carId === b.id;
    var tagBack = b.post ? String(b.post.tag || "") : "";
    if(!b._sawEnemy && b.post && (DM.hypot(b.post.x - b.baseX, b.post.y - b.baseY) > 420 || (isCarBack && /^(stage|plantspot|default:)/.test(tagBack) && DM.hypot(b.post.x - b.baseX, b.post.y - b.baseY) > 220))){
      fightSetFc(b, null); fcWhy(b, "конец: новая командная задача"); return;
    }
    if(tick - (F.until || tick) > 3 * TICK_HZ && !b._sawEnemy){
      fightSetFc(b, null); fcWhy(b, "конец: не может выйти в фазе боя"); return;
    }
  }
  var shOn = F.ph === "back" && F.sh && !F.sh.done;
  if(shOn && F.e && knownLastShotTick(b, F.e) > F.sh.shot){ F.sh.done = true; shOn = false; }   // AWP выстрелил (увидел или услышал) — выглядывает целиком
  var tx = F.ph === "off" ? F.cx : shOn ? F.sh.x : F.ax, ty = F.ph === "off" ? F.cy : shOn ? F.sh.y : F.ay;
  var d = DM.hypot(tx-b.baseX, ty-b.baseY);
  if(d < 2 && shOn){ if(!F.sh.t0) F.sh.t0 = tick; if(tick - F.sh.t0 >= peekQ(D.pause, fightRand(b, 7))*TICK_HZ) F.sh.done = true; return; }   // плечо показано — ждёт выстрела до паузы про
  if(d < 2){ F.mv = 0; F.stall = 0; if(F.ph === "back"){ F.ph = "line"; F.t = tick; F.until = F.pk === "short" ? tick + PEEK_SHORT_DWELL : 0; F.sv = undefined; } return; }   // (Д30) короткий — оценка размена сразу: не мой — назад
  if(b._climb) return;
  var vmax = SPEED*weaponSpeedMul(b);
  var remainsOnRoute = function(x,y){ return !stepBlocked(b.baseX,b.baseY,x,y,b); };
  var px0 = b.baseX, py0 = b.baseY;
  if(F.ph === "off" && typeof tryTacticalAirRetreat === "function") tryTacticalAirRetreat(b, DM.atan2(ty - b.baseY, tx - b.baseX));
  if(!botPathMotion(b,tx-b.baseX,ty-b.baseY,vmax,true,false,remainsOnRoute)){
    fightSetFc(b, null); fcWhy(b, "конец: упёрся по пути к укрытию"); return;
  }
  var movedFc = DM.hypot(b.baseX - px0, b.baseY - py0);
  if(F.ph === "off" || F.ph === "back"){
    F.stall = (b.curSpeed < 1 && movedFc < 0.5) ? (F.stall || 0) + 1 : 0;
    if(F.stall >= 18){ fightSetFc(b, null); fcWhy(b, "конец: не может выйти в фазе боя"); return; }
  } else F.stall = 0;
  F.mv = b.curSpeed; F.moving = b.curSpeed > 0;
  placeStance(b, false, "fight-move"); moveWalk(b, false, "strafe");
}
// ---- (3) безопасная ротация: путь мимо известных T ----
// опасность пути: рядом (≤380px) со свежей (≤10с) позицией живого T или через
// зону, где T по карте вероятностей почти наверняка есть
function pathDanger(team, pts){
  var BL = kvLast(team), foes = [];
  for(var eid in BL){ var lo = BL[eid]; if(tick - lo.tick > 10*TICK_HZ) continue; var e = bots.filter(function(o){ return o.id === eid; })[0]; if(e && e.alive) foes.push(lo); }
  for(var i = 0; i < pts.length; i++){
    var q = pts[i];
    for(var f = 0; f < foes.length; f++) if(DM.hypot(q[0]-foes[f].x, q[1]-foes[f].y) < 380) return true;
    if(i % 2 === 0 && BZ.ids.length){ var zi = bzOf(q[0], q[1]); if(zi >= 0 && beliefZoneKnown(team, zi) >= 0.6) return true; }
  }
  return false;
}
function densify(pts, step){ var out = []; for(var i = 1; i < pts.length; i++){ var a = pts[i-1], b = pts[i], L = DM.hypot(b[0]-a[0], b[1]-a[1]), n = Math.max(1, Math.ceil(L/step)); for(var k = 0; k < n; k++) out.push([a[0]+(b[0]-a[0])*k/n, a[1]+(b[1]-a[1])*k/n]); } if(pts.length) out.push(pts[pts.length-1]); return out; }
function safeRotate(b, dest, site){
  var key = "saferot"+site+roundNum;
  if(b._safeRotK === key) return; b._safeRotK = key;
  if(DM.hypot(b.x-CT_SPAWN.x, b.y-CT_SPAWN.y) < 250) return;
  // у самого сайта T и так ждут (туда и идём) — опасность считаем только на
  // дороге ДО последних ~5м, где выбор маршрута ещё есть
  var far = function(pts){ return densify(pts, 60).filter(function(q){ return DM.hypot(q[0]-dest.x, q[1]-dest.y) > 500; }); };
  var direct = pathPts(b.x, b.y, dest.x, dest.y, b.z);
  if(!pathDanger("CT", far(direct))) return;
  var v1 = pathPts(b.x, b.y, CT_SPAWN.x, CT_SPAWN.y, b.z), v2 = pathPts(CT_SPAWN.x, CT_SPAWN.y, dest.x, dest.y);
  var Ld = polyLen(direct), Lv = polyLen(v1) + polyLen(v2);
  if(Lv > Ld*1.7 + 150) { logEvent(b.id+": путь на "+site+" опасный, но крюк слишком длинный — иду напрямую, тихо"); return; }
  if(pathDanger("CT", far(v1.concat(v2.slice(1))))) { logEvent(b.id+": к "+site+" оба пути опасные — иду напрямую, тихо"); return; }
  var csz = ZONEMAP.zones.filter(function(z){ return z.name === "CTspawn"; })[0];   // зона с ролью «спавн CT»
  intentProposeRoute(b, csz ? [zoneUserName(csz.id)] : [], key);
  voiceLog("CT", "saferot"+b.id, b.id, "на "+site+" иду через спавн — там, где короче, их видели");
}
// ---- (4) ниндзя-дефуз ----
// все живые T засвечены недавно (≤8с) и все далеко от бомбы (>700px) — не
// ждём сбора и не кидаем гранат: дефузер идёт сразу, последние метры шифтом
function ninjaOk(){
  var ts = bots.filter(function(o){ return o.team === "T" && o.alive; }); if(!ts.length) return false;
  var BL = kvLast("CT");
  var BP = ctBombPos(); if(!BP) return false;   // (изоляция, 27.11; аудит № 11) где бомба — по знанию CT (видели или оценка по сайту); не знают — не о чем судить
  return ts.every(function(t){ var lo = BL[t.id]; return lo && tick - lo.tick < 8*TICK_HZ && DM.hypot(lo.x-BP.x, lo.y-BP.y) > 700; });
}
// ---- (7) перезарядка за укрытием ----
function exposedTo(b, maxD, maxAge, anyLos){
  // только реальная угроза выглянуть сейчас: свежая (≤4с) инфа, близкий звук шагов/выстрелов и выход у смока
  maxD = maxD || 600; maxAge = maxAge || 4*TICK_HZ;
  var BL = kvLast(b.team), out = [];
  for(var eid in BL){ var lo = BL[eid]; if(tick - lo.tick > maxAge) continue; var e = bots.filter(function(o){ return o.id === eid; })[0]; if(!e || !e.alive) continue;
    if(DM.hypot(lo.x-b.x, lo.y-b.y) < maxD && (anyLos || hasLOS(b.x, b.y, lo.x, lo.y, b.z, lo.z != null ? lo.z : visFloorAt(lo.x, lo.y, b.z)))) out.push({x:lo.x, y:lo.y, z:lo.z}); }
  var hs = b.heardSound;
  if(hs && hs.team && hs.team !== b.team && !hearIsNadeObj(hs) && tick - hs.tick <= Math.min(maxAge, 3.5*TICK_HZ) &&
     DM.hypot(hs.x-b.x, hs.y-b.y) < (hs.kind === "hit" ? maxD : Math.min(maxD, 520)) &&
     !out.some(function(q){ return DM.hypot(q.x-hs.x, q.y-hs.y) < 60; })){
    if(hs.kind === "hit" || anyLos || hasLOS(b.x, b.y, hs.x, hs.y, b.z, hs.z != null ? hs.z : visFloorAt(hs.x, hs.y, b.z))){
      out.push({x:hs.x, y:hs.y, z:hs.z});
    }
  }
  return out;
}
var RL_PEEK_R = 80, RL_PATH_FREE = 30;   // проектные числа: ед. карты — шаг врага из-за угла (выглянуть); начало пути к укрытию, которое и так на виду
// (владелец 18.11: «причина должна фиксить все подобные проблемы с этой механикой») ОДНА проверка «место видно врагу» для всех укрытий от врага
// (цикл боя fightCover, перезарядка coverForReload, отход раненого 350, отход после фрага и findCover 500, фоллбэк 300): игра видит через visParts
// (3D: голова / тело) — от точки врага (все её полы, если высота не известна) и, с peek, от мест в шаг от неё (RL_PEEK_R), куда он выйдет.
// Было: в каждом месте своя — плоская линия (hasLOS без высоты), только от одного врага, без шага; укрытие оказывалось на виду
function spotSeen(q, qz, f, peek){
  var P = [{x:f.x, y:f.y}];
  if(peek) for(var k = 0; k < 8; k++){ var a = k*Math.PI/4, p = {x:f.x + DM.cos(a)*RL_PEEK_R, y:f.y + DM.sin(a)*RL_PEEK_R}; if(navAt(p.x, p.y) && !crossesWall(f.x, f.y, p.x, p.y)) P.push(p); }
  return P.some(function(p, i){
    var A = []; if(i === 0 && f.z != null) A = [{z: f.z}];
    else { var a0 = navAt(p.x, p.y), lo = navAt(p.x, p.y, -9999), hi = navAt(p.x, p.y, 9999); [a0, lo, hi].forEach(function(x){ if(x && A.indexOf(x) < 0) A.push(x); }); }
    return A.some(function(ar){ var v = visParts(p.x, p.y, false, q.x, q.y, false, true, ar.z, qz); return v.head || v.body; }); });
}
// от кого прячется укрытие: заданные (стрелок, враг перед ним) + все, кого команда знает рядом (exposedTo: ≤ 4 с, ≤ 1200); T.exp — входы рядом,
// откуда команда ждёт врага (threatEntrances, вес ≥ RL_THREAT_W; 300 ед., 3 входа — проектные). (отметка владельца 18.11, м1 р1 т1912, kyousuke:
// «стоит возле кона открыто» — «рядом погиб свой — в укрытие» прятался только от T Ramp, а место открыто под Catwalk, откуда ждут.) Было: входы
// учитывала одна перезарядка (v555), остальные укрытия — только известных врагов
function coverThreats(b, extra){
  var T = (extra || []).filter(Boolean).map(function(f){ return {x:f.x, y:f.y, z:f.z}; });
  exposedTo(b, 1200, 4*TICK_HZ, true).forEach(function(o){ if(!T.some(function(t){ return DM.hypot(t.x-o.x, t.y-o.y) < 60; })) T.push(o); });
  T.exp = threatEntrances(b.team, {x:b.x, y:b.y}, 300).filter(function(e){ return e.w >= RL_THREAT_W && !T.some(function(t){ return DM.hypot(t.x-e.pt.x, t.y-e.pt.y) < 120; }); })
    .slice(0, 3).map(function(e){ return e.pt; });
  return T;
}
// укрыто от известных (обязательно)
function coverSafe(q, qz, threats){ return threats.every(function(f){ return !spotSeen(q, qz, f, true); }); }
// выбор укрытия — одно правило для всех мест (бой, ранен, после фрага, отход, перезарядка, «рядом погиб свой», мало HP): из подходящих (по порядку
// вызывающего) — первое, укрытое и от известных, и от входов, где ждут (T.exp); такого нет — первое, укрытое от известных
var COVER_CANDS = 12;   // проектное число: мест-кандидатов для выбора укрытия (м1 р1 т1912: из 6 лучших по pickSpots все были открыты под Catwalk, скрытое — 12-е)
function coverPick(cands, zf, T){
  var ok = cands.filter(function(q){ return coverSafe(q, zf(q), T); });
  return ok.filter(function(q){ return coverSafe(q, zf(q), T.exp || []); })[0] || ok[0] || null;
}
function coverZ(b){ return function(q){ if(q.z != null) return q.z; var z = navOnlyZ(q.x, q.y); return z != null ? z : b.z; }; }
function rlSeen(q, z, f){ return spotSeen(q, z, f, true); }
var RL_THREAT_W = 0.2;   // (v555) проектное число: вход, где команда ждёт врага с таким весом, — укрытие на перезарядку прячет и от него
function coverForReload(b, from){
  if(b._rlCoverT && tick - b._rlCoverT < 3*TICK_HZ) return !!(b.post && b.post.tag === "repos:rlcover");
  // (v555, отметка владельца м298 р1: «а не открыт ли он с другой позиции») прятаться и от входов, где команда ждёт врага, — общий выбор coverPick
  // (отметка владельца 18.11, м5 р2 т8227, TeSeS: «открыт под игрока 4 с Palace») проверка — 3D с шагом врага (spotSeen)
  var T = coverThreats(b, from), qz = coverZ(b);
  var sp = coverPick(pickSpots("rlcov"+b.id, {x:b.x, y:b.y}, COVER_CANDS, {noCache:true, rMin:30, rMax:150, minGap:30, hideFrom:T.concat(T.exp)})
    .filter(function(q){
      // и дорога туда не на виду (первые RL_PATH_FREE ед. — он и так стоит на виду): было — укрытие закрыто, а путь к нему шёл по открытому к A
      var P = pathPts(b.x, b.y, q.x, q.y, b.z), Lp = polyLen(P);
      for(var dd = RL_PATH_FREE; dd < Lp - 8; dd += 24){ var s = pointAtDist(P, dd), sz = navOnlyZ(s.x, s.y); if(sz == null) sz = b.z;
        if(T.some(function(f){ return rlSeen(s, sz, f); })) return false; }
      return true; }), qz, T);
  if(!sp) return false;
  if(!intentProposeTask(b, sp, from[0], true, "repos:rlcover", {
    renew: true,
    renewWhy: "fight",
    acceptAction: { kind: "rlCoverAccept", keepUntil: tick + 3*TICK_HZ, why: "fight", logTxt: b.id + ": уходит за укрытие перезарядиться" }
  }).ok) return false;   // (этап B, М2)
  return true;
}
// ---- (8) мало HP — к своим ----
// (v292, И33, владелец 14.10) «мало HP» — один порог на всё: откат/держит проход (lowHpBack), не идёт на дабл-пик (assistPeek)
// и не заходит с фланга (flankAssist, «добить последних»). Число — владельца (раньше 30 в одном месте и 35 в двух других)
var LOW_HP = 25;
var LOWHP_MATE_PATH = 600;   // проектное число: px пути (~1500 юнитов, ~6 с бега) — дальше свой «далеко»
// (v284, владелец 14.10 — без демок, правила общие для любой карты, числа «проектные») одно место «отойти/переставиться»:
//  • мало HP (≤30): не бежать к своим через полкарты, а держать проход к своим/к цели, который никто не держит, — из укрытия,
//    не первым контактом (игрок 3 с 22 HP бежал через Xbox к donk, хотя мог встать в Red Room на проход Alley);
//  • остался один (своих ≤350 px нет), а рядом (≤900 px) за 8 с погиб свой и враг рядом известен — уходит к своим
//    (A main после смертей на миду так и стоял один)
function lowHpBack(b){
  if(b._sawEnemy || b.planting || b.defusing || tick < (b._lowHpNext||0)) return;
  var low = b.hp <= LOW_HP;
  // (v531, владелец 10.11: «тиммейтов убили далеко, а игрок в Jungle, ещё не дошедший и не видевший врага, получил „рядом погиб свой“») «рядом» —
  // по пути, а не по прямой сквозь стены: 900 px по прямой через стену — это другая часть карты. Сначала прямая (путь не короче), потом путь
  var nearPath = function(x, y, R){ return nearP(b.x, b.y, b.z, x, y, null, R); };   // (v532) общее «рядом по пути» (sites-spots)
  var lostNear = !low && ((teamIntel[b.team] && teamIntel[b.team].sig) || []).some(function(sg){ return sg.type === "died" && sg.id !== b.id && tick - sg.tick < 8*TICK_HZ && nearPath(sg.x, sg.y, 900); });
  if(!low && !lostNear) return;
  // (v547) было «бомба стоит — не отходит» (ретейк / пост-плант важнее): терпит ли задача фазы отход — отклонение (taskCanTry, task)
  var defending = b.team === "CT" && b.post && taskProp(b.post.tag, "holdsGround");
  if(bomb && bomb.state === "carried" && bomb.carrier === b) return;
  if(!taskCanTry(b, "repos:lowhp")) return;   // (v378) идёт по задаче не ниже — арбитр места; (v547) задача фазы — отклонением
  b._lowHpNext = tick + TICK_HZ;
  var mates = bots.filter(function(o){ return o !== b && o.alive && o.team === b.team; });
  if(!mates.length) return; // один — отходить не к кому
  if(mates.some(function(o){ return nearP(o.x, o.y, o.z, b.x, b.y, b.z, 350); })) return; // рядом уже есть свой (v532 — по пути)
  var threat = exposedTo(b).concat([]); var BL = kvLast(b.team);
  var near = false; for(var eid in BL){ var lo = BL[eid]; if(tick - lo.tick < 8*TICK_HZ && nearPath(lo.x, lo.y, 700)){ near = true; threat.push({x:lo.x, y:lo.y}); } }   // (v531) враг рядом — тоже по пути
  if(!near) return;
  // опорник на своём сайте с малым HP сайт не бросает — отходит, только если
  // совсем мало (≤20) и на него идут двое+
  if(defending){ var nNear = 0; for(var eid2 in BL){ var lo2 = BL[eid2]; if(tick - lo2.tick < 6*TICK_HZ && DM.hypot(lo2.x-b.x, lo2.y-b.y) < 700) nNear++; } if(b.hp > 20 || nNear < 2) return; }
  // мало HP — роль: держать проход к своим/к цели, который никто не держит (угроза по знанию — threatEntrances), не первым
  // контактом (точка прохода не ближе 250 px к известным врагам) и не дальше по пути, чем пошёл бы к своим
  if(low && !defending){
    var tt0 = teamTac[b.team], cen = null;
    if(b.team === "T" && tt0 && tt0.site && SITES[tt0.site]) cen = SITES[tt0.site];
    else { var cx = 0, cy = 0; mates.forEach(function(o){ cx += o.x; cy += o.y; }); cen = {x: cx/mates.length, y: cy/mates.length}; }
    var ents = threatEntrances(b.team, cen, 700).filter(function(E){
      if(threat.some(function(t){ return DM.hypot(E.pt.x-t.x, E.pt.y-t.y) < 250; })) return false;
      if(mates.some(function(o){ return o.lookTarget && DM.hypot(o.lookTarget.x-E.pt.x, o.lookTarget.y-E.pt.y) < 220; })) return false;
      var pe = pathPts(b.x, b.y, E.pt.x, E.pt.y, b.z); return pe.length && polyLen(pe) <= 1000; });   // 1000 px — проектное число (как у фланга)
    var E0 = ents[0];
    var TE = coverThreats(b, threat.slice(0, 3)), spE = E0 ? coverPick(pickSpots("lowhpE"+b.id, E0.pt, COVER_CANDS, {noCache:true, rMin:120, rMax:280, minGap:40, must:[E0.pt], hideFrom:TE.concat(TE.exp)}), coverZ(b), TE) : null;
    if(spE){
      if(intentProposeTask(b, spE, E0.pt, true, "repos:lowhp", {
        renew: true,
        renewWhy: "fight",
        acceptAction: {
          kind: "keep",
          probeReset: true,
          leaveHold: true,
          until: tick + 10*TICK_HZ,
          why: "fight",
          lowHpNext: tick + 10*TICK_HZ,
          voiceKey: "lowhp" + b.id,
          voiceTxt: "у меня " + b.hp + " — держу проход " + calloutName(E0.pt.x, E0.pt.y)
        }
      }).ok){
        return;
      }
    }
  }
  if(!low && defending) return;   // остался один на своём сайте — сайт не бросает (решение ретейка/ротации — выше)
  // (Г3, 04.11, разбор отметок п.1 и ответ владельца 1: «смерть тиммейта — не повод бросить задачу, но и стоять на месте нельзя: не выходит
  // один на дуэль, отходит за ближайшее укрытие, сохраняя контроль своего фланга») полный HP, рядом погиб свой — своя задача «рядом погиб
  // свой» (repos:mateDown, подпись не «мало HP»): ближайшее укрытие, скрытое от известных врагов; после неё — снова своя задача (уровень
  // перестановки держится _reposUntil). Раньше — та же задача «мало HP» и «остался один — иду к своим» через пол-карты (сторож: 214 из 242
  // «мало HP» — при полном HP)
  if(!low){
    var TC = coverThreats(b, threat.slice(0, 3)), spC = coverPick(pickSpots("matedown"+b.id, {x:b.x, y:b.y}, COVER_CANDS, {noCache:true, rMin:30, rMax:200, minGap:30, hideFrom:TC.concat(TC.exp)}), coverZ(b), TC);
    if(!spC) return;
    if(!intentProposeTask(b, spC, threat[0], true, "repos:mateDown", {
      renew: true,
      renewWhy: "fight",
      acceptAction: {
        kind: "keep",
        probeReset: true,
        leaveHold: true,
        until: tick + 6*TICK_HZ,
        why: "fight",
        lowHpNext: tick + 10*TICK_HZ
      }
    }).ok) return;
    return;
  }
  // (v271) мало HP — к своим, только если свой недалеко по пути (LOWHP_MATE_PATH) и путь не идёт мимо известных
  // врагов; иначе бежать через полкарты к далёкому тиммейту — подставиться. Тогда — укрытие рядом,
  // скрытое от врагов: играть от него и ждать своих (раньше шёл к ближайшему тиммейту на любом расстоянии).
  var m = null, mL = Infinity;
  mates.sort(function(a, c){ return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(c.x-b.x, c.y-b.y); }).slice(0, 2).forEach(function(o){
    var pts = pathPts(b.x, b.y, o.x, o.y, b.z, o.z); if(!pts.length) return;
    var L = polyLen(pts); if(L > LOWHP_MATE_PATH || L >= mL) return;
    var bad = pts.some(function(q, k){ return k > 0 && threat.some(function(t){ return DM.hypot(q[0]-t.x, q[1]-t.y) < 250; }); });
    if(!bad){ m = o; mL = L; }
  });
  var TL = coverThreats(b, threat.slice(0, 3));
  var sp = m ? (coverPick(pickSpots("lowhp"+b.id, {x:m.x, y:m.y}, COVER_CANDS, {noCache:true, rMin:40, rMax:180, minGap:40, hideFrom:TL.concat(TL.exp)}), coverZ(b), TL) || {x:m.x, y:m.y})
             : coverPick(pickSpots("lowhpc"+b.id, {x:b.x, y:b.y}, COVER_CANDS, {noCache:true, rMin:30, rMax:200, minGap:30, hideFrom:TL.concat(TL.exp)}), coverZ(b), TL);
  if(!sp) return;
  if(!intentProposeTask(b, sp, threat[0], true, "repos:lowhp", {
    renew: true,
    renewWhy: "fight",
    acceptAction: {
      kind: "keep",
      probeReset: true,
      leaveHold: true,
      until: tick + 6*TICK_HZ,
      why: "fight",
      lowHpNext: tick + 10*TICK_HZ,
      voiceKey: "lowhp" + b.id,
      voiceTxt: m ? "у меня " + b.hp + " — отхожу к " + m.id : "у меня " + b.hp + " — свои далеко, играю от укрытия"
    }
  }).ok) return;
}
// ---- шифт по угрозе ----
// Раньше боты бегали всегда, кроме нескольких частных случаев (слышал/видел
// только что, заход на ретейк, проба, лёркер…). Как будто точно знали, что
// впереди никого. Про-игрок шифтует там, где враг уже МОЖЕТ стоять и слушать:
// смотрим на ~260px вперёд по пути — если в этих зонах (или соседних) по карте
// вероятностей кто-то вероятно есть и по таймингу он уже мог туда добежать,
// идём тихо. Бегом — где пусто/враг ещё не успел, и когда надо спешить:
// выход T, время раунда, размен, бомба, ротация на подтверждённый выход.
// (v438) слышимость бега: радиус звука бега (SOUND_RADIUS_RUN)
function STEP_HEAR_R(){ return SOUND_RADIUS_RUN; }
function canEnemyHearMeHere(b, ptsIn){
  var foeTeam = b.team === "CT" ? "T" : "CT";
  var foes = bots.filter(function(o){ return o.alive && o.team === foeTeam; });
  if(!foes.length) return false;
  var pts = ptsIn && ptsIn.length ? ptsIn : [[b.baseX, b.baseY, b.z]];
  var hr = 1.28 * STEP_HEAR_R(), BL = typeof kvLast === "function" ? kvLast(b.team) : {};
  var anyCloseOrUnknown = foes.some(function(fo){
    var e = BL[fo.id];
    if(!e || tick - e.tick > 7*TICK_HZ) return true;
    var maxShift = SPEED * Math.max(0, tick - e.tick) / TICK_HZ;
    return pts.some(function(q){
      var d = DM.hypot(q[0] - e.x, q[1] - e.y);
      return (d - maxShift) <= hr;
    });
  });
  if(!anyCloseOrUnknown) return false;
  var RT = typeof REACH !== "undefined" ? REACH[b.team] : null;
  if(RT && typeof bzOf === "function"){
    var ziB = bzOf(b.baseX, b.baseY);
    var knownFreshClose = foes.some(function(fo){
      var e = BL[fo.id]; if(!e || tick - e.tick > 7*TICK_HZ) return false;
      var maxShift = SPEED * Math.max(0, tick - e.tick) / TICK_HZ;
      return pts.some(function(q){ return (DM.hypot(q[0] - e.x, q[1] - e.y) - maxShift) <= hr; });
    });
    if(!knownFreshClose && ziB >= 0 && RT[ziB] != null && tick + 2*TICK_HZ < RT[ziB]){
      var nbrReach = (BZ.nbr && BZ.nbr[ziB] || []).some(function(j){ return RT[j] != null && RT[j] <= tick + 2*TICK_HZ; });
      if(!nbrReach) return false;
    }
  }
  return true;
}
function dangerWalk(b){
  if(!b.post || b.state !== "patrol" || !BZ.ids.length) return false;
  var tag = b.post.tag || "";
  if(taskProp(tag, "dangerWalkSkip")) return false;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime), tt = teamTac.T, ct = teamTac.CT;
  if(b.team === "T"){
    if(bomb && bomb.state === "planted"){
      var BKdw = bombKnownFor(b);
      if((typeof tDefuseKnow === "function" && tDefuseKnow([b]).on) || (BKdw && aliveCount("T") === 1 && DM.hypot(b.baseX - BKdw.x, b.baseY - BKdw.y) > 420)) return false;
    }
    if(secLeft < 30 && bomb.state !== "planted") return false;
    if(tt && tt.phase === "execute" && b.tRole !== "lurker" && tick - (tt.execStart != null ? tt.execStart : tick) < 15*TICK_HZ) return false; // выход — быстро
    if(tt && tt.phase === "setup" && b.post){ // шифтом не успеть к выходу — бегом
      var dP = DM.hypot(b.post.x-b.baseX, b.post.y-b.baseY)*1.3;
      if((tt.execTick - tick)/TICK_HZ < dP/(SPEED*WALK_SPEED_FRAC) + 2) return false;
    }
  } else {
    if(bomb.state === "planted") return false; // ретейк — своя логика подхода
    if(/^rotate/.test(tag) && ct && ct.call && (ct.call.bombSeen || ct.call.count >= 2)) return false; // подтверждённый выход — бегом
  }
  if(b._dwTick && tick - b._dwTick < 8) return !!b._dwVal;
  // включился шифт — держим его хотя бы ~1с (иначе на границе порога бот
  // переключался шаг/бег/шаг несколько раз в секунду)
  if(b._dwVal && tick - (b._dwOnT||0) < 64){ b._dwTick = tick; return true; }
  b._dwTick = tick; var dwPrev = b._dwVal;
  var foe = b.team, pts = [], acc = 0, px = b.baseX, py = b.baseY;
  for(var i = b.pathIdx; i < b.path.length && acc < 260; i++){
    var q = b.path[i], sl = DM.hypot(q[0]-px, q[1]-py); acc += sl; px = q[0]; py = q[1]; pts.push([px, py]);
  }
  if(!pts.length) pts.push([b.post.x, b.post.y]);
  if(!canEnemyHearMeHere(b, pts)){ b._dwVal = false; return false; }
  var seenZ = {}, dz = 0;
  var foeAll = bots.filter(function(o){ return o.alive && o.team !== b.team; }), BLw = kvLast(b.team);
  var unacc = foeAll.some(function(o){ var e = BLw[o.id]; if(!e || tick - e.tick > 5*TICK_HZ) return true;
    var maxShift = SPEED * Math.max(0, tick - e.tick) / TICK_HZ;
    return pts.some(function(q){ return (DM.hypot(q[0]-e.x, q[1]-e.y) - maxShift) <= 1.35*STEP_HEAR_R(); }); });
  var uncW = function(j){ var R = REACH[foe]; return (R && !(R[j] <= tick)) ? 0 : uncheckedW(foe, j); };
  pts.forEach(function(q){
    var zi = bzOf(q[0], q[1]); if(zi < 0 || seenZ[zi]) return; seenZ[zi] = 1;
    var own = reachPossible(foe, zi) ? beliefZoneKnown(foe, zi) : 0;
    var nb = 0; (BZ.nbr[zi]||[]).forEach(function(j){ if(reachPossible(foe, j)) nb = Math.max(nb, beliefZoneKnown(foe, j)); });
    dz = Math.max(dz, own + 0.5*nb);
    if(unacc){ var uc = uncW(zi); (BZ.nbr[zi]||[]).forEach(function(j){ var c = BZ.cent[j]; if(c && DM.hypot(c.x-q[0], c.y-q[1]) < 320) uc = Math.max(uc, uncW(j)); });
      if(uc >= 0.8) dz = Math.max(dz, LOOK.uncheckWalk); }
  });
  b._dwVal = dz >= 0.22;
  if(b._dwVal && !dwPrev) b._dwOnT = tick;
  if(!b._dwVal){
    var BL = kvLast(b.team), nearHr = 1.25 * STEP_HEAR_R();
    outer: for(var eid in BL){
      var lo = BL[eid]; if(!lo || tick - lo.tick > 7*TICK_HZ) continue;
      var foeB = bots.filter(function(o){ return o.id === eid; })[0]; if(!foeB || !foeB.alive) continue;
      var fzL = lo.z != null ? lo.z : visFloorAt(lo.x, lo.y, b.z);
      if(b.z != null && fzL != null && typeof navSameFloorZ === "function" && !navSameFloorZ(b.z, fzL, 140)) continue;
      for(var pi = 0; pi < pts.length; pi++) if(DM.hypot(pts[pi][0]-lo.x, pts[pi][1]-lo.y) < nearHr){ b._dwVal = true; b._dwWhy = "near"; if(!dwPrev) b._dwOnT = tick; break outer; }
    }
  }
  return b._dwVal;
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function fightSetCovLog(bot, value){ return bot._covLog = value; }
function fightSetCovT(bot, value){ return bot._covT = value; }
function fightSetFc(bot, value){ return bot._fc = value; }
function fightRecordCoverSample(shooter){
  var samples = shooter._covLog || fightSetCovLog(shooter, []);
  samples.push(shooter._covShot === tick ? 1 : 0);
  if(samples.length > 8) samples.shift();
  (shooter._covT || fightSetCovT(shooter, [])).push(tick);
  if(shooter._covT.length > 8) shooter._covT.shift();
}
