// [хозяева: obsFight] ======================= (v304) АВТООБСЕРВЕР — только показ, на игру не влияет =======================
// Сам выбирает, за кем следить (как режиссёр трансляции): бой, плант/дефуз, клатч, только что фраг, по нему стреляют, рядом враг.
// Держит выбранного не меньше OBS_K.hold с, переключается, если новый момент интереснее (×OBS_K.more), бой начался у другого
// или выбранный погиб (через OBS_K.deathShow с — видно смерть, потом убийца). Камера плавно едет и приближает: бой — ближе,
// спокойно — дальше, между раундами — вся карта. Ручное движение камеры или колесо — обсервер ждёт 6 с; клик по игроку
// (панель или радар) — «слежка» за ним, пока не кликнешь снова или он не погибнет (v459).
// (v459) Часы обсервера — тики игры, а не реальное время: на паузе он стоит (раньше на паузе перебирал игроков).
var OBS = {on:true, id:null, since:0, deadAt:0, manualUntil:0, last:0, cx:1024, cy:1024, sc:0, tr:null, lock:null, mt:-1, tk:0}, OBS_TR = 0.6, OBS_OFF = 0.3;
// (D6 §8.1/§8.6) Телеметрия режиссёра: выбранный ракурс, причина, топ-3 кандидатов, история переключений
var OBS_DIR = {mode: "wide", target: null, reason: "общий план", candidates: [], rejected: [], history: [], lastSwitchTick: 0};
// (v459) все числа обсервера — одним местом, в секундах игры. Проектные числа (это показ, не поведение)
var OBS_K = {
  hold: 2.5, more: 1.3,           // держать игрока не меньше hold с; сменить, если другой интереснее в more раз
  urgentGap: 1, quietGap: 1.5,    // срочно к чужому бою — не раньше urgentGap с на игроке и если у него боя не было quietGap с
  calm: 8, execCycle: 2.5,        // спокойный дольше calm с — к другому; на выходе на сайт — по execCycle с на каждого
  deathShow: 1.5, prevBlock: 5,   // место смерти видно deathShow с; только что показанного — не раньше prevBlock с обратно
  fightLock: 2, fightScore: 1, fightUrgent: 0.5,   // «бой был» за последние N с — для «не уходить», для очков, для «срочно»
  glimpse: 6,                     // видит врага не меньше glimpse тиков подряд — бой (мелькнул в щели на тик — ещё нет)
  focusR: 900, siteR: 700,        // фокус (выход, плант, дефуз) — кто ближе focusR; в кадре — все ближе siteR
  soon: 7,                        // (Д24) счёт «бой вот-вот» (база 1 + враг рядом видит его 6) — переключать заранее; проектное число
  nearR: 450, losR: 900,          // враг ближе nearR смотрит на игрока — скоро бой; линию видимости проверять ближе losR
  bombLast: 10, bombNearR: 380,   // последние bombLast с бомбы при CT рядом — фокус на бомбе; (v569) CT ближе bombNearR к бомбе — тоже
  closeR: 800, closeV: 150,       // (v461) сближение: ближе closeR и навстречу быстрее closeV ед. карты/с — скоро бой
  wideToNear: 0.9,                // перелёт с общего плана на бой, с
  localR: 650, execSoon: 8        // (v569) «свой бой» — враги и свои ближе localR; «скоро выход» — за execSoon с (проектные)
};
function obsT(sec){ return sec*TICK_HZ; }
// (v569, В116) видна ли точка карты на экране сейчас (для «пропущено в эфире» и мерок обсервера); на общем плане — видна вся карта
function obsShows(x, y){
  if(typeof document === "undefined" || typeof view === "undefined") return false;
  var r = wrapRect(), sx = x*view.scale + view.panX, sy = y*view.scale + view.panY;
  return sx >= 0 && sy >= 0 && sx <= r.width && sy <= r.height;
}
// мерки обсервера за матч (только показ): убийств, из них вживую в кадре; переключений игрока; из них к бою, который уже шёл (опоздал)
var OBS_ST = {m: -1, kills: 0, live: 0, sw: 0, late: 0};
// (v459) общее на тик — считается один раз, а не для каждого бота: фокус, кто последним стрелял ПО ИГРОКУ (не в смок), видимость пар
var OBC = null;
function obsCtx(){
  if(OBC && OBC.tick === tick && OBC.m === matchNum && OBC.rs === roundState) return OBC;
  var C = {tick: tick, m: matchNum, rs: roundState, F: null, shotBy: {}, los: {}, alive: {CT: 0, T: 0}};
  OBC = C;
  bots.forEach(function(o){
    if(o.alive) C.alive[o.team]++;
    var s = o._shotAtBy; if(s && s.id && o._shotAtT != null && !(C.shotBy[s.id] >= o._shotAtT)) C.shotBy[s.id] = o._shotAtT;
  });
  C.F = obsFocus();
  // (v461) сближение: позиции на прошлом пересчёте (тик назад и больше) — кто к кому идёт
  C.pp = OBS.pp || null; C.ppT = OBS.ppT || 0;
  if(tick !== OBS.ppT){ var pp = {}; bots.forEach(function(o){ pp[o.id] = {x: o.x, y: o.y}; }); OBS.pp = pp; OBS.ppT = tick; }
  return C;
}
// видят ли друг друга (линия без стен и полов, без учёта взгляда и дыма) — для «скоро бой»
function obsLos(a, b){
  var C = obsCtx(), k = a.id < b.id ? a.id + "|" + b.id : b.id + "|" + a.id;
  if(!(k in C.los)) C.los[k] = hasLOS(a.x, a.y, b.x, b.y, a.z, b.z);
  return C.los[k];
}
// (v459) ОДНО определение «у игрока бой»: видит врага устойчиво, или по нему стреляли, или он стрелял по игроку за sec с.
// Стрельба в дым (smokeSpamTick) боем не считается — раньше она держала камеру на «спамере», пока бой шёл в другом месте
function obsFight(b, sec){
  if(!b || !b.alive) return false;
  if(b._sawEnemy && (b.contactStreak||0) >= OBS_K.glimpse) return true;
  var w = obsT(sec);
  if(b._shotAtT != null && tick - b._shotAtT < w) return true;
  var sb = obsCtx().shotBy[b.id]; return sb != null && tick - sb < w;
}
// (v321, М10; v459 — дефуз и последние секунды бомбы) фокус обсервера — решающее место раунда: дефуз; плант и 3 с после;
// бомба тикает последние bombLast с, а рядом CT (ретейк); выход T на сайт (15 с от начала выхода). Камера держится игроков
// у фокуса (ближе focusR), бой в другом месте его не перебивает (проектные числа)
function obsFocus(){
  if(roundState !== "live") return null;
  var tt = teamTac && teamTac.T, df = null, pl = null;
  bots.forEach(function(b){ if(!b.alive) return; if(b.defusing && !df) df = b; if(b.planting && !pl) pl = b; });
  if(df) return {x: df.x, y: df.y, site: bomb && bomb.site, key: "defuse"};
  if(bomb && bomb.state === "planted" && bomb.plantTick && tick - bomb.plantTick < 3*TICK_HZ) return {x: bomb.x, y: bomb.y, site: bomb.site, key: "plant"};
  if(pl) return {x: pl.x, y: pl.y, site: tt && tt.site, key: "plant"};
  // (v569, В116; обсервер про: «бомба — по состоянию, а не по таймеру») решает раунд не таймер, а кто может повлиять: CT подошёл к бомбе
  // (≤ bombNearR — вот-вот дефуз / фейк) или последние bombLast с при CT рядом
  if(bomb && bomb.state === "planted" && bots.some(function(o){ if(!o.alive || o.team !== "CT") return false; var d = Math.hypot(o.x-bomb.x, o.y-bomb.y);
       return d < OBS_K.bombNearR || (d < OBS_K.focusR && bombTimeLeftTicks() < obsT(OBS_K.bombLast)); }))
    return {x: bomb.x, y: bomb.y, site: bomb.site, key: "bomb"};
  if(tt && tt.phase === "execute" && tt.execStart != null && tick - tt.execStart < 15*TICK_HZ && SITES[tt.site]) return {x: SITES[tt.site].x, y: SITES[tt.site].y, site: tt.site, key: "exec"};
  return null;
}
function obsScore(b){
  if(!b.alive) return 0;
  var C = obsCtx(), F = C.F;
  // (v368) фокус не гасит бой в другом месте: дерущийся вне фокуса — с обычным счётом
  if(F && !obsFight(b, OBS_K.fightScore) && Math.hypot(b.x-F.x, b.y-F.y) > OBS_K.focusR) return 0.2;
  var foe = b.team === "CT" ? "T" : "CT", sc = 1;
  if(b.planting || b.defusing) sc += 9;
  if(b._sawEnemy && (b.contactStreak||0) >= OBS_K.glimpse) sc += 6 + Math.min(4, (b.contactStreak||0)/16);
  if(b._shotAtT != null && tick - b._shotAtT < TICK_HZ) sc += 5;
  var sb = C.shotBy[b.id]; if(sb != null && tick - sb < TICK_HZ) sc += 3;
  if(b._killHowT && tick - b._killHowT < 2*TICK_HZ) sc += 2;
  // (v569, В116; обсервер про — sapphiRe: «в 1 на 2 почти всегда клатчер: интересно то, что может перевернуть раунд, а не ожидаемый исход»)
  // клатчер против двоих и больше — главный; большинство против одного — менее интересно
  if(C.alive[b.team] === 1 && C.alive[foe] >= 1) sc += C.alive[foe] >= 2 ? 8 : 4;
  else if(C.alive[foe] === 1 && C.alive[b.team] >= 2) sc *= 0.7;
  // меньшинство в своём бою (рядом и на линии врагов больше, чем своих рядом, на 2+) — его ход может изменить раунд
  var nE = 0, nM = 0; bots.forEach(function(o){ if(!o.alive || o === b || Math.hypot(o.x-b.x, o.y-b.y) > OBS_K.localR) return;
    if(o.team === foe){ if(obsLos(b, o)) nE++; } else nM++; });
  if(nE >= nM + 2) sc += 2;
  // фазы (sapphiRe: в начале — атакующие, они развивают раунд; к выходу — защитники сайта): до выхода без боя — T чуть выше; за execSoon с
  // до выхода — CT у сайта выхода
  var tt0 = teamTac && teamTac.T;
  if(tt0 && tt0.phase === "setup" && !obsFight(b, OBS_K.fightScore)){
    if(b.team === "T") sc += 0.6;
    else if(tt0.execTick && tt0.execTick - tick < obsT(OBS_K.execSoon) && SITES[tt0.site] && Math.hypot(b.x-SITES[tt0.site].x, b.y-SITES[tt0.site].y) < OBS_K.siteR) sc += 1.2; }
  if(bomb && bomb.state === "carried" && bomb.carrier === b) sc += 1.5;
  // рядом враг — скоро бой. (v459) Расстояние по прямой — только если они могут увидеть друг друга; за стеной или на другом
  // этаже — меньше (раньше враг этажом ниже считался «вот-вот бой»)
  var near = 0;
  bots.forEach(function(o){ if(!o.alive || o.team !== foe) return;
    var d = Math.hypot(o.x-b.x, o.y-b.y), v = 3/(1 + d/400);
    if(d < OBS_K.losR && !obsLos(b, o)) v *= 0.4;
    if(v > near) near = v;
    // (v461) идут навстречу друг другу (сближаются быстрее closeV ед./с, ближе closeR, линия открыта) — бой вот-вот, раньше первого выстрела
    var Pb = C.pp && C.pp[b.id], Po = C.pp && C.pp[o.id], dtp = (tick - C.ppT)/TICK_HZ;
    if(Pb && Po && dtp > 0 && dtp < 0.5 && d < OBS_K.closeR){ var d0 = Math.hypot(Po.x-Pb.x, Po.y-Pb.y);
      if((d0 - d)/dtp > OBS_K.closeV && obsLos(b, o)) sc += 3; }
    // (v307) враг ≤ nearR уже видит его или смотрит в его сторону (и линия открыта) — переключаемся заранее, до выстрелов
    if(d > OBS_K.nearR) return;
    if(o._sawEnemy && o._nearestEnemyBot === b) sc += 6;
    else if(o.facing !== undefined && _angOff(Math.atan2(b.y-o.y, b.x-o.x), o.facing) < 0.5 && obsLos(b, o)) sc += 2.5;
  });
  sc += near;
  if(b.id === OBS.id) sc *= 1.05;                                             // инерция
  if(b.id === OBS.prev && tick < (OBS.prevUntil||0) && !b._sawEnemy) sc *= 0.5;   // только что показывали — не сразу обратно
  return sc;
}
function obsPickBest(except, within){
  var B = null, S = 0, list = [];
  bots.forEach(function(o){ if(o === except || !o.alive) return; if(within && Math.hypot(o.x-within.x, o.y-within.y) > OBS_K.focusR) return;
    var v = obsScore(o); list.push({id: o.id, s: +v.toFixed(2)}); if(v > S){ S = v; B = o; } });
  list.sort(function(a, c){ return c.s - a.s; });
  if(!except && !within){
    OBS_DIR.candidates = list.slice(0, 3);
    OBS_DIR.rejected = list.slice(3, 6);
  }
  return {b: B, s: S};
}
// сменить игрока обсервера (одно место): прошлого — «только что показывали», карточка по центру — новый
function obsSet(o, ts, fly){
  if(OBS_ST.m !== matchNum) OBS_ST = {m: matchNum, kills: 0, live: 0, sw: 0, late: 0};
  if(OBS.id && OBS.id !== o.id){ OBS.prev = OBS.id; OBS.prevUntil = tick + obsT(OBS_K.prevBlock); OBS_ST.sw++;
    if(o._shotAtT != null && tick - o._shotAtT < TICK_HZ && tick - o._shotAtT > TICK_HZ/4) OBS_ST.late++; }
  OBS.id = o.id; OBS.since = tick; OBS.deadAt = 0;
  if(fly && OBS.sc) OBS.tr = {t0: ts, fx: OBS.cx, fy: OBS.cy, fsc: OBS.sc};   // (v330, М48) начало перелёта камеры
  if(o.alive && plSelected !== o.id){ plSelected = o.id; playersUpdate(); }
}
var OBS_BOUNDS = null, OBS_PLAN_MIN = 3, OBS_WIDE_MAX = 10, OBS_NEAR_CALM = 6;
// свободная часть экрана (координаты холста): слева/справа — панели игроков, сверху — табло, снизу — карточка игрока (если видны).
// ox/oy — насколько центр свободной части сдвинут от центра экрана (камера держит центр экрана)
function obsFreeRect(r){
  var rr = function(id){ var e = document.getElementById(id); if(!e || !e.offsetParent) return null; return e.getBoundingClientRect(); };
  var L = 0, R = r.width, T = 0, Bt = r.height, pT = rr("plT"), pC = rr("plCT"), sb = rr("scoreboard"), pf = rr("plFocus");
  if(typeof isBlastHud === "function" && isBlastHud()){
    var mm = rr("miniMap"), kf = rr("killfeed");
    if(mm && mm.width > 0 && mm.right > r.left) L = Math.min(r.width*0.24, mm.right - r.left + 12);
    if(kf && kf.width > 0 && kf.left < r.right) R = Math.max(r.width*0.76, kf.left - r.left - 12);
    if(sb && sb.bottom > r.top) T = Math.min(r.height*0.22, sb.bottom - r.top + 8);
    var btTop = r.height;
    [pT, pC, pf].forEach(function(bx){ if(bx && bx.height > 0 && bx.top > r.top + r.height*0.5 && bx.top < r.bottom) btTop = Math.min(btTop, bx.top - r.top - 8); });
    Bt = btTop;
    return {w: Math.max(120, R - L), h: Math.max(120, Bt - T), ox: (L + R)/2 - r.width/2, oy: (T + Bt)/2 - r.height/2};
  }
  if(pT && pT.right > r.left && pT.right < r.left + r.width/2) L = pT.right - r.left + 8;
  if(pC && pC.left < r.right && pC.left > r.left + r.width/2) R = pC.left - r.left - 8;
  if(sb && sb.bottom > r.top) T = Math.min(r.height/3, sb.bottom - r.top + 4);
  if(pf && pf.height > 0 && pf.top > r.top + r.height/2 && pf.top < r.bottom) Bt = pf.top - r.top - 4;
  if(R - L < r.width*0.4){ L = 0; R = r.width; }   // узкий экран — панели поверх карты, берём всю ширину
  return {w: R - L, h: Bt - T, ox: (L + R)/2 - r.width/2, oy: (T + Bt)/2 - r.height/2};
}
function obsFullView(r){
  if(!OBS_BOUNDS){ var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    NAVAREAS.forEach(function(a){ a.points.forEach(function(p){ if(p.x < x0) x0 = p.x; if(p.x > x1) x1 = p.x; if(p.y < y0) y0 = p.y; if(p.y > y1) y1 = p.y; }); });
    OBS_BOUNDS = {x0: x0-30, y0: y0-30, x1: x1+30, y1: y1+30}; }
  var B = OBS_BOUNDS, FR = obsFreeRect(r);
  var sc = Math.min(FR.w/(B.x1 - B.x0), FR.h/(B.y1 - B.y0));
  // центр карты — в центре свободного прямоугольника: сдвиг в координатах карты
  return {x: (B.x0 + B.x1)/2 - FR.ox/sc, y: (B.y0 + B.y1)/2 - FR.oy/sc, sc: sc};
}
function obsFrame(ts){
  domClass(document.getElementById("btnObs"), OBS.on ? "on" : "");
  domClass(document.getElementById("btnObsMap"), OBS.on && OBS.full ? "on" : "");
  if(!OBS.on) return;
  if(typeof TS !== "undefined" && TS.P && TS.P.phase === "cam") return;   // (v460) пауза: камера на спавне команды — ведёт показ паузы
  var dt = OBS.last ? Math.min(0.1, (ts - OBS.last)/1000) : 0.016; OBS.last = ts;
  // (v459) новый матч (тик снова с нуля) — отметки времени обсервера заново
  if(OBS.mt !== matchNum || tick < OBS.tk){ OBS.mt = matchNum; OBS.since = tick; OBS.deadAt = 0; OBS.prevUntil = 0; OBS.planT = tick; }
  OBS.tk = tick;
  var r = wrapRect(), fitSc = Math.min(r.width/2048, r.height/2048) * 1.08;
  var manual = ts < OBS.manualUntil;
  var tx = 1024, ty = 1024, tsc = fitSc;
  var lockB = OBS.lock ? teamBot(OBS.lock) : null; if(OBS.lock && !lockB) OBS.lock = null;
  if((roundState === "live" || WARM.on) && !manual){
    var cur = OBS.id ? teamBot(OBS.id) : null;
    if(cur && !cur.alive && !OBS.deadAt) OBS.deadAt = tick;
    var deadLong = !!(cur && !cur.alive && tick - OBS.deadAt > obsT(OBS_K.deathShow));
    // (v459) слежка: игрок, которого выбрал владелец; погиб — видно смерть, потом обсервер снова сам
    if(lockB && !lockB.alive && (cur !== lockB || deadLong)){ OBS.lock = null; lockB = null; }
    if(lockB){ if(cur !== lockB){ obsSet(lockB, ts, true); cur = lockB; } }
    else {
      var P = obsPickBest(null), best = P.b, bs = P.s, curS = cur && cur.alive ? obsScore(cur) : 0;
      var curFight = obsFight(cur, OBS_K.fightLock), held = tick - OBS.since, F = obsCtx().F;
      // спокойный (без боя) дольше calm с — смена на другого, чтобы картинка не стояла
      if(cur && cur.alive && !obsFight(cur, OBS_K.fightScore) && held > obsT(OBS_K.calm) && best === cur){ var Q = obsPickBest(cur); if(Q.b){ best = Q.b; bs = Q.s*2; } }
      // погиб — deathShow с видно место смерти, потом к убийце, если жив (как режиссёр трансляции)
      // (v569, В116; обсервер про: «после убийства — продолжение боя (размен) или последствия, не задерживаться на погибшем») тиммейт погибшего
      // уже бьётся с убийцей (видит его / стреляет) — размен: к нему; нет — к убийце
      if(deadLong && cur._killer){ var kb = teamBot(cur._killer); if(kb && kb.alive){
        var tr = null; bots.forEach(function(o){ if(!tr && o.alive && o.team === cur.team && ((o._sawEnemy && o._nearestEnemyBot === kb) || (o._shotAtBy && o._shotAtBy.id === kb.id && tick - o._shotAtT < TICK_HZ))) tr = o; });
        best = tr || kb; bs = Infinity; } }
      // бой начался у другого, а у выбранного боя нет — сразу, без выдержки (но не чаще urgentGap и не сразу после его боя)
      // (v583a, Д24, владелец 18.11: «поздно переключается — непонятно, кто кого убивает») срочно — и до первого выстрела: у другого бой вот-вот
      // (счёт ≥ OBS_K.soon: враг рядом уже видит его / смотрит на него, сближаются с открытой линией), а у текущего боя нет
      var urgent = !!(best && best !== cur && (obsFight(best, OBS_K.fightUrgent) || bs >= OBS_K.soon) && !obsFight(cur, OBS_K.fightUrgent));
      if(urgent && cur && cur.alive && (held < obsT(OBS_K.urgentGap) || obsFight(cur, OBS_K.quietGap))) urgent = false;
      var far = !!(F && cur && cur.alive && Math.hypot(cur.x-F.x, cur.y-F.y) > OBS_K.focusR);
      if(far && !curFight) urgent = true;   // (v321, М10) начался выход — к нему (не посреди дуэли — v330)
      // (v459) дефуз, плант, последние секунды бомбы — к ним даже из перестрелки в другом месте: это решает раунд
      var decisive = far && F.key !== "exec";
      if(decisive){ var D = obsPickBest(null, F); if(D.b){ best = D.b; bs = D.s; } }
      // на выходе — переключение между его игроками: каждого держит execCycle с, потом следующий интересный у сайта
      if(F && cur && cur.alive && !curFight && held > obsT(OBS_K.execCycle) && best === cur){ var E = obsPickBest(cur); if(E.b && E.s > 1){ best = E.b; bs = curS*2; } }
      var midShot = !!(cur && cur.alive && cur.lastShotTick != null && tick - cur.lastShotTick < 24);
      var canSwitch = !cur || deadLong || decisive || (cur.alive && !curFight && !midShot && (urgent || (held > obsT(OBS_K.hold) && bs > curS*OBS_K.more)));
      if(best && best !== cur && canSwitch){
        obsSet(best, ts, true); cur = best;
        OBS_DIR.lastSwitchTick = tick;
        OBS_DIR.history.unshift({tick: tick, id: best.id, why: decisive ? (F && F.key || "фокус") : (urgent ? "бой/контакт" : "счёт")});
        if(OBS_DIR.history.length > 12) OBS_DIR.history.length = 12;
      }
    }
    OBS_DIR.target = cur ? cur.id : null;
    OBS_DIR.mode = (typeof D3 !== "undefined" && D3.on) ? D3.mode : (OBS.wide ? "wide" : "near");
    OBS_DIR.reason = !cur ? "свободная камера" : (lockB ? "слежка: " + nick(cur.id) : (cur.defusing ? "дефуз C4" : (cur.planting ? "установка C4" : (obsFight(cur, 0.8) ? "дуэль: " + nick(cur.id) : ((obsCtx().F && obsCtx().F.key) ? obsCtx().F.key + ": " + nick(cur.id) : "наблюдение: " + nick(cur.id))))));
    // (v305) карточка по центру — всегда игрок обсервера
    if(cur && cur.alive && plSelected !== cur.id){ plSelected = cur.id; playersUpdate(); }
    if(cur){
      tx = cur.x; ty = cur.y;
      // (v310) соперник — тот, кого он видит, или кто видит его; в кадре оба (центр между ними, запас ×2,4), без боя — ближайший враг в 700 px
      var e = (cur._sawEnemy && cur._nearestEnemyBot && cur._nearestEnemyBot.alive) ? cur._nearestEnemyBot : null;
      if(!e) bots.forEach(function(o){ if(!e && o.alive && o.team !== cur.team && o._sawEnemy && o._nearestEnemyBot === cur) e = o; });
      var near = null, nd = 700; if(!e) bots.forEach(function(o){ if(o.alive && o.team !== cur.team){ var d = Math.hypot(o.x-cur.x, o.y-cur.y); if(d < nd){ nd = d; near = o; } } });
      var fight = !!e, other = e || near; OBS.foeId = e ? e.id : null;
      if(other){ tx = (cur.x + other.x)/2; ty = (cur.y + other.y)/2; }
      var span = other ? Math.max(fight ? 650 : 900, Math.hypot(other.x-cur.x, other.y-cur.y)*2.4) : 1100;   // сколько карты видно
      var FO = obsCtx().F;
      if(FO && !lockB){   // (v321, М10) выход/плант/дефуз — в кадре все игроки у сайта; (v345) без центра сайта
        var xs = [cur.x], ys = [cur.y];
        bots.forEach(function(o){ if(o.alive && Math.hypot(o.x-FO.x, o.y-FO.y) < OBS_K.siteR){ xs.push(o.x); ys.push(o.y); } });
        var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
        tx = (x0+x1)/2; ty = (y0+y1)/2; span = Math.max(700, (x1-x0)*1.3, (y1-y0)*1.3);
      }
      // (v345) игрок обсервера — всегда во внутренней части кадра: центр не дальше OBS_OFF от него
      var offX = tx - cur.x, offY = ty - cur.y, offL = Math.hypot(offX, offY), offMax = OBS_OFF*span;
      if(offL > offMax){ tx = cur.x + offX*offMax/offL; ty = cur.y + offY*offMax/offL; }
      // (v459) масштаб и центр — по свободной части экрана (между панелями, под табло, над карточкой), как у «Вся карта»;
      // раньше по всему окну — соперник мог оказаться под карточкой игрока
      var FR = obsFreeRect(r);
      tsc = Math.max(fitSc, Math.min(FR.w, FR.h) / span);
      tx -= FR.ox/tsc; ty -= FR.oy/tsc;
    }
  } else if(manual) return;
  // (v359/v364/v365) «Вся карта» — как трансляция: когда тихо — общий план, бой / плант / дефуз / выход — камера на игроке.
  // Каждый план держится не меньше OBS_PLAN_MIN с; общий план — не дольше OBS_WIDE_MAX с подряд. Слежка (v459) — всегда на игроке
  if(OBS.full && !manual){
    var hot = bots.some(function(o){ return o.alive && (o.planting || o.defusing || obsFight(o, OBS_K.fightLock)); }) || !!obsCtx().F;
    var live = roundState === "live";
    var wantWide = !live || !hot;
    if(OBS.wide === undefined){ OBS.wide = true; OBS.planT = tick; }
    var heldP = tick - (OBS.planT||0);
    // (v570, владелец 12.11: «когда много экшена в одном месте, камера резко на общий план, потом резко на игрока») — было: «тихо» = в этот
    // тик никто не в бою, а на игроке уже ≥ OBS_NEAR_CALM с; в долгом бою на месте мгновенный разрыв перестрелки (перезарядка, ушёл за
    // укрытие) уводил на общий план, и через тик бой — снова к игроку. Теперь «тихо» — OBS_NEAR_CALM с подряд без боя
    if(hot || OBS.hotT == null) OBS.hotT = tick;
    var calm = tick - OBS.hotT;
    if(live && OBS.wide && heldP > obsT(OBS_WIDE_MAX) && !hot) wantWide = false;          // долго общий план — к игроку
    if(live && !OBS.wide && !hot && calm > obsT(OBS_NEAR_CALM) && heldP > obsT(OBS_NEAR_CALM)) wantWide = true;   // на игроке тихо — общий план
    else if(live && !OBS.wide && !hot) wantWide = false;
    if(live && lockB) wantWide = false;
    if(wantWide !== OBS.wide && (heldP > obsT(OBS_PLAN_MIN) || (hot && OBS.wide) || (lockB && OBS.wide))){ OBS.wide = wantWide; OBS.planT = tick; OBS.tr = null;
      if(!wantWide){
        // (v368) с общего плана на бой — сразу на того, кто дерётся
        if(!lockB){ var fb = null, fs = 0; bots.forEach(function(o){ if(!o.alive || !(o.planting || o.defusing || obsFight(o, OBS_K.fightLock))) return; var v = obsScore(o); if(v > fs){ fs = v; fb = o; } });
          if(fb && fb.id !== OBS.id) obsSet(fb, ts, false); }
        // (v459) и быстро: перелёт wideToNear с (раньше масштаб полз ~2,5 с — бой кончался раньше, чем камера доезжала)
        if(OBS.sc) OBS.tr = {t0: ts, fx: OBS.cx, fy: OBS.cy, fsc: OBS.sc, dur: OBS_K.wideToNear, noDip: true};
      } }
    if(OBS.wide){ OBS.tr = null; var FV = obsFullView(r); tx = FV.x; ty = FV.y; tsc = FV.sc; OBS_DIR.mode = "wide"; if(!lockB) OBS_DIR.reason = roundState === "live" ? "общий план" : "подготовка раунда"; }
  }
  // плавно: камера доезжает за ~0,8 с; к дальнему — не быстрее 900 px карты/с (v316)
  var k = 1 - Math.exp(-dt*3.2);
  if(!OBS.sc){ OBS.sc = view.scale; OBS.cx = (r.width/2 - view.panX)/view.scale; OBS.cy = (r.height/2 - view.panY)/view.scale; }
  // (v330, М48) перелёт к новому игроку — OBS_TR с, плавный разгон и торможение; далеко (больше 500 ед. карты) — на середине пути
  // камера отдаляется (до 35 %), чтобы было видно, куда летит. Проектные числа
  if(OBS.tr && OBS.tr.t0 && !manual){
    var T = OBS.tr, p = Math.min(1, (ts - T.t0)/((T.dur || OBS_TR)*1000)), e2 = p < 0.5 ? 4*p*p*p : 1 - Math.pow(-2*p + 2, 3)/2;
    var dist = Math.hypot(tx - T.fx, ty - T.fy), dip = T.noDip ? 0 : Math.min(0.35, Math.max(0, (dist - 500)/2000));
    OBS.cx = T.fx + (tx - T.fx)*e2; OBS.cy = T.fy + (ty - T.fy)*e2;
    OBS.sc = (T.fsc + (tsc - T.fsc)*e2) * (1 - dip*Math.sin(Math.PI*p));
    view.scale = OBS.sc; view.panX = r.width/2 - OBS.cx*OBS.sc; view.panY = r.height/2 - OBS.cy*OBS.sc;
    if(p >= 1) OBS.tr = null;
    return;
  }
  var mvx = (tx - OBS.cx)*k, mvy = (ty - OBS.cy)*k, mv = Math.hypot(mvx, mvy), mvMax = 900*dt;
  if(mv > mvMax){ mvx *= mvMax/mv; mvy *= mvMax/mv; }
  OBS.cx += mvx; OBS.cy += mvy;
  // (v314) масштаб — медленнее позиции (~1,5 с) и не быстрее ±45 % в секунду
  var ks = 1 - Math.exp(-dt*1.6), nsc = OBS.sc + (tsc - OBS.sc)*ks, lim = Math.exp(0.45*dt);
  OBS.sc = Math.max(OBS.sc/lim, Math.min(OBS.sc*lim, nsc));
  view.scale = OBS.sc; view.panX = r.width/2 - OBS.cx*OBS.sc; view.panY = r.height/2 - OBS.cy*OBS.sc;
}
// (v307) мини-радар — вся карта в углу: в Standard — рамка камеры и кружки с номерами; в BLAST — округлый радар без рамки камеры, с аватарами и плавным динамическим зумом
var MINI = {cv:null, ctx:null, imgs:{}, zoom:1, cx:1024, cy:1024, tz:1, tx:1024, ty:1024, lastTs:0, goalTs:0};
function miniRoundRect(x, rx, ry, rw, rh, r){
  x.beginPath();
  x.moveTo(rx + r, ry);
  x.arcTo(rx + rw, ry, rx + rw, ry + rh, r);
  x.arcTo(rx + rw, ry + rh, rx, ry + rh, r);
  x.arcTo(rx, ry + rh, rx, ry, r);
  x.arcTo(rx, ry, rx + rw, ry, r);
  x.closePath();
}
function miniAvatar(b){
  if(typeof PLAYER_PHOTO === "undefined" || !PLAYER_PHOTO) return null;
  var nk = nick(b.id), src = PLAYER_PHOTO[nk];
  if(!src) return null;
  var rec = MINI.imgs[nk];
  if(!rec){
    rec = {img: new Image(), ready: false};
    rec.img.onload = function(){ rec.ready = true; };
    rec.img.src = src;
    MINI.imgs[nk] = rec;
  }
  return rec.ready ? rec.img : null;
}
function miniMapBounds(){
  var def = {minX:180, maxX:1868, minY:180, maxY:1868, cx:1024, cy:1024, w:1688, h:1688};
  if(typeof imgReady === "undefined" || !imgReady || typeof img === "undefined" || !img) return def;
  var src = img.src || "";
  if(MINI.bounds && MINI.boundsSrc === src) return MINI.bounds;
  try{
    var S = 128, cv0 = document.createElement("canvas"); cv0.width = S; cv0.height = S;
    var cx0 = cv0.getContext("2d"); cx0.drawImage(img, 0, 0, S, S);
    var d = cx0.getImageData(0, 0, S, S).data;
    var x0 = S, y0 = S, x1 = -1, y1 = -1;
    for(var py = 0; py < S; py++){
      for(var px = 0; px < S; px++){
        var i = (py * S + px) * 4;
        if(d[i+3] > 140 && (d[i] + d[i+1] + d[i+2]) > 45){
          if(px < x0) x0 = px; if(px > x1) x1 = px;
          if(py < y0) y0 = py; if(py > y1) y1 = py;
        }
      }
    }
    if(x1 > x0 && y1 > y0){
      var pad = 55, sc = 2048 / S;
      var minX = Math.max(0, x0 * sc - pad), maxX = Math.min(2048, (x1 + 1) * sc + pad);
      var minY = Math.max(0, y0 * sc - pad), maxY = Math.min(2048, (y1 + 1) * sc + pad);
      MINI.bounds = {minX:minX, maxX:maxX, minY:minY, maxY:maxY, cx:(minX+maxX)/2, cy:(minY+maxY)/2, w:maxX-minX, h:maxY-minY};
      MINI.boundsSrc = src;
      return MINI.bounds;
    }
  }catch(e){}
  return def;
}
function miniBlastTarget(){
  var B = miniMapBounds();
  if(roundState !== "live" || (typeof WARM !== "undefined" && WARM && WARM.on)) return {z:1, x:B.cx, y:B.cy};
  var pts = [], tAlive = 0, ctAlive = 0;
  bots.forEach(function(b){
    if(!b.alive) return;
    if(b.team === "T") tAlive++; else ctAlive++;
    pts.push({x:b.x, y:b.y});
  });
  if(!pts.length) return {z:1, x:B.cx, y:B.cy};
  if(bomb && (bomb.state === "carried" || bomb.state === "dropped" || bomb.state === "planted")){
    var bx = bomb.state === "carried" && bomb.carrier ? bomb.carrier.x : bomb.x;
    var by = bomb.state === "carried" && bomb.carrier ? bomb.carrier.y : bomb.y;
    if(bx != null && by != null) pts.push({x:bx, y:by});
  }
  var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  pts.forEach(function(p){
    if(p.x < minX) minX = p.x; if(p.x > maxX) maxX = p.x;
    if(p.y < minY) minY = p.y; if(p.y > maxY) maxY = p.y;
  });
  var pad = 270;
  var span = Math.max(maxX - minX + pad*2, maxY - minY + pad*2);
  var planted = bomb && bomb.state === "planted";
  var clutch = tAlive <= 2 || ctAlive <= 2 || (tAlive + ctAlive) <= 5;
  var nearSite = false;
  if(typeof SITES !== "undefined" && SITES){
    var cx0 = (minX + maxX)/2, cy0 = (minY + maxY)/2;
    ["A","B"].forEach(function(sk){
      var sp = SITES[sk];
      if(sp && Math.hypot(cx0 - sp.x, cy0 - sp.y) < 520 && span < 1380) nearSite = true;
    });
  }
  if(!(clutch || planted || nearSite || span <= 1160) || span >= 1680) return {z:1, x:B.cx, y:B.cy};
  var z = Math.min(2.15, Math.max(1.0, Math.max(B.w, B.h) / Math.max(540, span)));
  var halfX = B.w / (2 * z), halfY = B.h / (2 * z);
  var cx = Math.max(B.minX + halfX, Math.min(B.maxX - halfX, (minX + maxX)/2));
  var cy = Math.max(B.minY + halfY, Math.min(B.maxY - halfY, (minY + maxY)/2));
  return {z:z, x:cx, y:cy};
}
function miniDraw(){
  var c = MINI.cv || (MINI.cv = document.getElementById("miniMap")); if(!c) return;
  var isBlast = typeof isBlastHud === "function" ? isBlastHud() : (typeof HUD_STYLE !== "undefined" && HUD_STYLE === "blast");
  var nowM = performance.now();
  if(!isBlast && MINI._drawTick === tick && (nowM - (MINI._drawTs || 0)) < 32 && (MINI._drawPanX === view.panX && MINI._drawPanY === view.panY && MINI._drawScale === view.scale)) return;
  MINI._drawTick = tick; MINI._drawTs = nowM; MINI._drawPanX = view.panX; MINI._drawPanY = view.panY; MINI._drawScale = view.scale;
  var wantW = isBlast ? 524 : 232, wantH = isBlast ? 428 : 232;
  if(c.width !== wantW || c.height !== wantH){ c.width = wantW; c.height = wantH; }
  var x = MINI.ctx || (MINI.ctx = c.getContext("2d")), W = c.width, H = c.height;
  x.setTransform(1,0,0,1,0,0); x.clearRect(0,0,W,H);
  var drawMiniDrops = function(kScale, iconMul){
    var mDrop = function(G, kind, col){
      var im = typeof radarIcon === "function" ? radarIcon(kind, G.key, col) : null;
      if(!im || !im.complete || !im.naturalWidth || !im._ar) return false;
      var H = (kind === "nade" ? 8.5 : kind === "kit" ? 8 : kind === "pistol" ? 6 : 7.5) * iconMul / kScale;
      var W2 = Math.min(H * im._ar, (kind === "w" ? 22 : 14) * iconMul / kScale); H = W2 / im._ar;
      x.drawImage(im, G.x - W2/2, G.y - H/2, W2, H);
      return true;
    };
    if(typeof groundWeapons !== "undefined") groundWeapons.forEach(function(G){ mDrop(G, "w", "#eef0e8"); });
    if(typeof groundItems !== "undefined") groundItems.forEach(function(G){
      if(G.kind === "kit") mDrop(G, "kit", "#63b3ff");
      else if(G.kind === "nade"){
        var nk = typeof nadeImgKey === "function" ? nadeImgKey(G.key) : G.key;
        mDrop(G, "nade", (typeof NADE_ICON_FILL !== "undefined" && NADE_ICON_FILL[nk]) || "#eef0e8");
      }
      else mDrop(G, "pistol", "#eef0e8");
    });
  };
  var drawMiniFires = function(fillC, strokeC){
    fires.forEach(function(f){
      var fls = f.flames && f.flames.length ? f.flames : null;
      x.fillStyle = fillC;
      if(fls){
        x.beginPath();
        fls.forEach(function(fl){
          if(tick - f.born < (fl.delay||0)) return;
          var px = fl.x != null ? fl.x : (f.x + (fl.dx||0)), py = fl.y != null ? fl.y : (f.y + (fl.dy||0));
          x.moveTo(px + fl.r, py); x.arc(px, py, fl.r, 0, Math.PI*2);
        });
        x.fill();
      } else {
        var fr = typeof fireRadiusNow === "function" ? fireRadiusNow(f) : NADE.molly.radius;
        x.beginPath(); x.arc(f.x, f.y, fr, 0, Math.PI*2); x.fill();
        if(strokeC){ x.strokeStyle = strokeC; x.lineWidth = 2/k; x.stroke(); }
      }
    });
  };
  var drawMiniBomb = function(kScale, mul, nowTs0){
    if(!bomb) return;
    var bx0 = bomb.state === "carried" && bomb.carrier ? bomb.carrier.x + 12*mul/kScale : bomb.x;
    var by0 = bomb.state === "carried" && bomb.carrier ? bomb.carrier.y - 12*mul/kScale : bomb.y;
    if(bomb.state === "planted"){
      var pu0 = (nowTs0 % 900)/900;
      x.strokeStyle = "rgba(255,62,98,"+(0.78*(1-pu0)).toFixed(2)+")"; x.lineWidth = 2.5/kScale;
      x.beginPath(); x.arc(bx0, by0, (12*mul + 36*pu0)/kScale, 0, Math.PI*2); x.stroke();
    }
    var on0 = bomb.state !== "planted" || Math.floor(nowTs0/320) % 2 === 0;
    var colB = bomb.state === "defused" ? "#5a9bd9" : bomb.state === "planted" ? (on0 ? "#ff335a" : "#8e112b") : (bomb.state === "dropped" ? "#fbbf24" : "#f59e0b");
    var imC = typeof radarIcon === "function" ? radarIcon("w", "C4", colB) : null;
    if(imC && imC.complete && imC.naturalWidth){
      var ch = (bomb.state === "carried" ? 11 : 14)*mul/kScale, cw = ch * imC._ar;
      x.save(); x.shadowColor = "rgba(0,0,0,0.95)"; x.shadowBlur = 3;
      x.drawImage(imC, bx0 - cw/2, by0 - ch/2, cw, ch); x.restore();
    } else {
      var bw2 = 12*mul/kScale, bh2 = 8*mul/kScale;
      x.fillStyle = colB; x.fillRect(bx0-bw2/2, by0-bh2/2, bw2, bh2);
      x.strokeStyle = "#0b0f18"; x.lineWidth = 1.6/kScale; x.strokeRect(bx0-bw2/2, by0-bh2/2, bw2, bh2);
    }
  };
  if(!isBlast){
    MINI.zoom = 1; MINI.cx = 1024; MINI.cy = 1024; MINI.tz = 1; MINI.tx = 1024; MINI.ty = 1024;
    var k = W/2048;
    x.setTransform(k,0,0,k,0,0);
    if(imgReady){ x.globalAlpha = 0.9; x.drawImage(img,0,0,2048,2048); x.globalAlpha = 1; }
    // видимая область большого радара — рамкой
    var r = wrapRect(), vx0 = -view.panX/view.scale, vy0 = -view.panY/view.scale;
    x.strokeStyle = "rgba(255,255,255,.35)"; x.lineWidth = 2/k; x.strokeRect(vx0, vy0, r.width/view.scale, r.height/view.scale);
    drawMiniDrops(k, 0.72);
    // (v309) гранаты: смоки — серые круги, огонь — оранжевые очаги, летящие — иконки/точки
    smokes.forEach(function(sm){ var rr = smokeRadiusNow(sm); if(rr <= 2) return; x.fillStyle = "rgba(210,214,206,.75)"; x.beginPath(); x.arc(sm.x, sm.y, rr, 0, Math.PI*2); x.fill(); });
    drawMiniFires("rgba(255,120,40,.65)", null);
    nadesInAir.forEach(function(n){ x.fillStyle = n.team === "CT" ? "#a9cdf0" : "#f0cf93"; x.beginPath(); x.arc(n.x, n.y, 4/k, 0, Math.PI*2); x.fill(); });
    bots.forEach(function(b){
      var col = b.team === "CT" ? "#5a9bd9" : "#d9a24a";
      if(!b.alive){ x.strokeStyle = col; x.lineWidth = 3/k; var q = 5/k; x.beginPath(); x.moveTo(b.x-q,b.y-q); x.lineTo(b.x+q,b.y+q); x.moveTo(b.x+q,b.y-q); x.lineTo(b.x-q,b.y+q); x.stroke(); return; }
      var R = 7/k;
      if(b.facing !== undefined){ x.strokeStyle = col; x.lineWidth = 2/k; x.beginPath(); x.moveTo(b.x, b.y); x.lineTo(b.x+Math.cos(b.facing)*R*1.9, b.y+Math.sin(b.facing)*R*1.9); x.stroke(); }
      x.fillStyle = col; x.beginPath(); x.arc(b.x, b.y, R, 0, Math.PI*2); x.fill();
      if(plSelected === b.id){ x.strokeStyle = "#fff"; x.lineWidth = 2/k; x.stroke(); }
      x.fillStyle = "#0b0f0b"; x.font = "600 "+(9/k)+"px 'IBM Plex Mono',monospace"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(pnum(b.id)), b.x, b.y+0.5/k);
    });
    drawMiniBomb(k, 0.9, performance.now());
    return;
  }
  // BLAST-радар: компактный квадрат с минимальным скруглением, плавный анти-дребезг зум, без прямоугольника камеры
  var now = performance.now();
  var dt = MINI.lastTs ? Math.min(0.08, Math.max(0.008, (now - MINI.lastTs)/1000)) : 0.016;
  MINI.lastTs = now;
  var tg = miniBlastTarget();
  if(Math.abs(tg.z - MINI.tz) > 0.09 || Math.hypot(tg.x - MINI.tx, tg.y - MINI.ty) > 34 || (tg.z === 1 && MINI.tz > 1.04) || (now - MINI.goalTs > 420)){
    MINI.tz = tg.z; MINI.tx = tg.x; MINI.ty = tg.y; MINI.goalTs = now;
  }
  var kz = 1 - Math.exp(-dt * 2.0), kc = 1 - Math.exp(-dt * 2.4);
  MINI.zoom += (MINI.tz - MINI.zoom) * kz;
  if(Math.abs(MINI.zoom - 1) < 0.005 && MINI.tz === 1) MINI.zoom = 1;
  MINI.cx += (MINI.tx - MINI.cx) * kc;
  MINI.cy += (MINI.ty - MINI.cy) * kc;
  var B = miniMapBounds();
  var k0 = Math.min(W / B.w, H / B.h);
  var k = k0 * Math.max(1, MINI.zoom);
  var halfW = (W / 2) / k, halfH = (H / 2) / k;
  MINI.cx = (halfW * 2 >= B.w) ? B.cx : Math.max(B.minX + halfW, Math.min(B.maxX - halfW, MINI.cx));
  MINI.cy = (halfH * 2 >= B.h) ? B.cy : Math.max(B.minY + halfH, Math.min(B.maxY - halfH, MINI.cy));
  x.save();
  x.setTransform(k, 0, 0, k, W/2 - MINI.cx*k, H/2 - MINI.cy*k);
  if(imgReady){ x.globalAlpha = 0.96; x.drawImage(img,0,0,2048,2048); x.globalAlpha = 1; }
  // Точки плентов A и B (ярко-зелёные квадраты по референсу BLAST)
  if(typeof SITES !== "undefined" && SITES){
    ["A","B"].forEach(function(sk){
      var sp = SITES[sk]; if(!sp) return;
      var bw = 32/k, bh = 32/k;
      x.save();
      miniRoundRect(x, sp.x - bw/2, sp.y - bh/2, bw, bh, 2/k);
      x.fillStyle = "#3CD627";
      x.fill();
      x.fillStyle = "#0b0e11"; x.font = "800 "+(22/k)+"px 'Roboto Condensed',sans-serif";
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(sk, sp.x, sp.y + 1/k);
      x.restore();
    });
  }
  drawMiniDrops(k, 1.45);
  // Гранаты и эффекты
  smokes.forEach(function(sm){
    var rr = smokeRadiusNow(sm); if(rr <= 2) return;
    x.fillStyle = "rgba(218,224,235,.68)"; x.beginPath(); x.arc(sm.x, sm.y, rr, 0, Math.PI*2); x.fill();
    x.strokeStyle = "rgba(255,255,255,.35)"; x.lineWidth = 2/k; x.stroke();
  });
  drawMiniFires("rgba(255,112,48,.58)", "rgba(255,176,84,.72)");
  nadesInAir.forEach(function(n){
    var imN = typeof nadeImg === "function" ? nadeImg(n.type, n.team) : null;
    if(imN && imN.complete && imN.naturalWidth && imN._ar){
      var nh = 16/k, nw = nh*imN._ar;
      x.save(); x.shadowColor = "rgba(0,0,0,.9)"; x.shadowBlur = 3;
      x.drawImage(imN, n.x - nw/2, n.y - nh/2, nw, nh); x.restore();
    } else {
      x.fillStyle = n.team === "CT" ? "#8fc1ff" : "#ff879c";
      x.beginPath(); x.arc(n.x, n.y, 7/k, 0, Math.PI*2); x.fill();
      x.strokeStyle = "#0b0f18"; x.lineWidth = 2/k; x.stroke();
    }
  });
  if(typeof nadeFx !== "undefined" && nadeFx){
    nadeFx.forEach(function(fx){
      var age = tick - fx.born;
      if(fx.type === "flash" && age < 22){
        var p = age/22;
        x.strokeStyle = "rgba(255,255,255,"+(0.8*(1-p)).toFixed(2)+")"; x.lineWidth = 3/k;
        x.beginPath(); x.arc(fx.x, fx.y, 16/k + (58*p)/k, 0, Math.PI*2); x.stroke();
      } else if(fx.type === "he" && age < 32){
        var p2 = age/32;
        x.strokeStyle = "rgba(255,148,72,"+(0.85*(1-p2)).toFixed(2)+")"; x.lineWidth = 3.5/k;
        x.beginPath(); x.arc(fx.x, fx.y, Math.max(12/k, NADE.he.radius*(1-(1-p2)*(1-p2))), 0, Math.PI*2); x.stroke();
      }
    });
  }
  // Погибшие игроки: чёткие крестики цвета команды
  bots.forEach(function(b){
    if(b.alive) return;
    var col = b.team === "CT" ? "#2956F6" : "#F41C44";
    var q = 10/k;
    x.lineCap = "round";
    x.strokeStyle = "rgba(10,13,22,.85)"; x.lineWidth = 6.5/k;
    x.beginPath(); x.moveTo(b.x-q,b.y-q); x.lineTo(b.x+q,b.y+q); x.moveTo(b.x+q,b.y-q); x.lineTo(b.x-q,b.y+q); x.stroke();
    x.strokeStyle = col; x.lineWidth = 3.5/k;
    x.beginPath(); x.moveTo(b.x-q,b.y-q); x.lineTo(b.x+q,b.y+q); x.moveTo(b.x+q,b.y-q); x.lineTo(b.x-q,b.y+q); x.stroke();
  });
  // Живые игроки: чистые круглые фото-маркеры 25-26px с единой палитрой команд
  bots.forEach(function(b){
    if(!b.alive) return;
    var isCT = b.team === "CT";
    var col = isCT ? "#2956F6" : "#F41C44";
    var R = (plSelected === b.id ? 26 : 25)/k;
    x.save();
    x.beginPath(); x.arc(b.x, b.y, R, 0, Math.PI*2);
    x.fillStyle = isCT ? "#12267A" : "#7A0C22"; x.fill();
    var av = miniAvatar(b);
    if(av){
      var mf = {TN1R:1.08,kyousuke:.92,m0NESY:.94,TeSeS:.94,NiKo:.92}[nick(b.id)] || 1;
      x.save(); x.clip();
      x.drawImage(av, b.x - R*mf, b.y - R*0.86*mf, R*2*mf, R*2*mf);
      x.restore();
    } else {
      x.fillStyle = "#fff"; x.font = "700 "+(15/k)+"px 'Barlow Condensed','Roboto Condensed',sans-serif";
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(String(pnum(b.id)), b.x, b.y + 1/k);
    }
    x.beginPath(); x.arc(b.x, b.y, R, 0, Math.PI*2);
    x.strokeStyle = plSelected === b.id ? "#ffffff" : col;
    x.lineWidth = (plSelected === b.id ? 4.2 : 3.2)/k;
    x.stroke();
    x.restore();
  });
  drawMiniBomb(k, 1.45, now);
  x.restore();
}
// (v310) с кем бой у игрока обсервера — пунктир от него к сопернику и кольцо вокруг соперника
function obsOverlay(){
  if(!OBS.on || !OBS.id) return;
  if(roundState !== "live" && !WARM.on){ OBS.foeId = null; return; }   // (v316) раунд кончился — линии боя нет
  var a = teamBot(OBS.id); if(!a || !a.alive) return;
  ctx.save(); ctx.setTransform(view.scale,0,0,view.scale,view.panX,view.panY);
  var e = OBS.foeId ? teamBot(OBS.foeId) : null;
  if(e && e.alive){
    ctx.strokeStyle = "rgba(255,90,74,.85)"; ctx.lineWidth = 2/view.scale; ctx.setLineDash([6/view.scale, 5/view.scale]);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(e.x, e.y); ctx.stroke(); ctx.setLineDash([]);
    var pr = (11 + 2*Math.sin(performance.now()/160))/view.scale; ctx.lineWidth = 2.5/view.scale; ctx.beginPath(); ctx.arc(e.x, e.y, pr, 0, Math.PI*2); ctx.stroke();
  }
  // (v459) слежка за выбранным — метка под игроком
  if(OBS.lock === a.id){
    ctx.font = "600 "+(8/view.scale)+"px 'IBM Plex Mono',monospace"; ctx.textAlign = "center"; ctx.textBaseline = "top";
    var lt = "слежка", tw = ctx.measureText(lt).width, ly = a.y + 11/view.scale;
    ctx.fillStyle = "rgba(11,15,11,.78)"; ctx.fillRect(a.x - tw/2 - 3/view.scale, ly - 1/view.scale, tw + 6/view.scale, 11/view.scale);
    ctx.fillStyle = "#e8ecdd"; ctx.fillText(lt, a.x, ly); ctx.textBaseline = "alphabetic";
  }
  ctx.restore();
}
function obsManual(){ OBS.manualUntil = performance.now() + 6000; OBS.sc = 0; }
(function(){
  var wsk = document.getElementById("btnWarmSkip"); if(wsk) wsk.addEventListener("click", function(){ if(warmEnd()) warmShow(false); });
  // (v307) галочка «разминка» запоминается в этом браузере; снял её во время разминки — разминка сразу заканчивается
  var cw = document.getElementById("chkWarm");
  if(cw){ try{ if(localStorage.getItem("sim-warmup") === "0") cw.checked = false; }catch(e){}
    cw.addEventListener("change", function(){ try{ localStorage.setItem("sim-warmup", cw.checked ? "1" : "0"); }catch(e){} if(!cw.checked && warmEnd()) warmShow(false); }); }
  var ss = document.getElementById("selSeries"); if(ss) ss.addEventListener("change", function(){ seriesNew(+ss.value); seriesUpdate(); });
  var b = document.getElementById("btnObs");
  if(b) b.addEventListener("click", function(){ OBS.on = !OBS.on; OBS.sc = 0; OBS.manualUntil = 0; if(!OBS.on){ OBS.lock = null; fit(); } });
  OBS.full = true; try{ OBS.full = localStorage.getItem("sim-obs-full") !== "0"; }catch(e){}   // (v364) по умолчанию — вся карта
  var bm = document.getElementById("btnObsMap");
  if(bm) bm.addEventListener("click", function(){ var to = !(OBS.on && OBS.full); OBS.full = to; if(to) OBS.on = true; OBS.manualUntil = 0; OBS.tr = null;
    try{ localStorage.setItem("sim-obs-full", to ? "1" : "0"); }catch(e){} });
  cv.addEventListener("mousedown", obsManual); cv.addEventListener("wheel", obsManual, {passive:true});
  // (v459) клик по игроку (панель или радар) — фиксация обсервера только если он уже включён; plSelected ведёт scoreboard.js
  var obsLockTo = function(id){
    if(!OBS.on){ OBS.lock = null; return; }
    var b = id ? teamBot(id) : null;
    if(!b || !b.alive || OBS.lock === id){
      OBS.lock = null;
      if(typeof D3 !== "undefined"){ if(D3.cam === "fp") D3.fpLock = null; D3.dirty = true; }
      return;
    }
    OBS.lock = id; OBS.manualUntil = 0;
    if(typeof D3 !== "undefined"){
      if(D3.cam === "fp"){ D3.fpLock = id; D3.autoFp = {id: id, t0: tick}; }
      D3.cs = null; D3.dirty = true;
    }
  };
  ["plT","plCT"].forEach(function(id){ var el = document.getElementById(id); if(!el) return;
    el.addEventListener("pointerdown", function(e){ if(e.button !== 0) return; var c = e.target.closest && e.target.closest(".pl-card"); if(c) obsLockTo(c.dataset.id); }); });
  var obsDown = null;
  cv.addEventListener("mousedown", function(e){ obsDown = e.button === 0 ? {x: e.clientX, y: e.clientY} : null; });
  cv.addEventListener("mouseup", function(e){ var d = obsDown; obsDown = null;
    if(!d || e.button !== 0 || Math.hypot(e.clientX-d.x, e.clientY-d.y) > 4) return;   // перетаскивание камеры — ручной режим, как раньше
    var w = navScreenToWorld(e.clientX, e.clientY), best = null, bd = 16/view.scale;
    bots.forEach(function(b){ if(!b.alive) return; var dd = Math.hypot(b.x-w.x, b.y-w.y); if(dd < bd){ bd = dd; best = b; } });
    if(best) obsLockTo(best.id);
    else { OBS.lock = null; if(typeof D3 !== "undefined"){ if(D3.cam === "fp") D3.fpLock = null; D3.dirty = true; } } });
  window.addEventListener("keydown", function(e){ if((e.key === "o" || e.key === "O" || e.key === "щ" || e.key === "Щ") && !/INPUT|TEXTAREA|SELECT/.test((e.target && e.target.tagName) || "")){ OBS.on = !OBS.on; OBS.sc = 0; OBS.manualUntil = 0; if(!OBS.on){ OBS.lock = null; fit(); } } });
})();

// (D6 §8.3) Задел для арены и вторичного кадра (Picture-in-Picture, строго показ)
var PIP = {on: false, src: "tactical", lastDraw: 0, dim: false};
function pipRender(ts){
  var box = typeof document !== "undefined" && document.getElementById("pipBox");
  if(!box) return;
  var on = typeof PERF_CFG !== "undefined" && !!PERF_CFG.pip;
  PIP.on = on;
  PIP.src = (typeof PERF_CFG !== "undefined" && PERF_CFG.pipSrc) || "tactical";
  if(box.hidden === on) box.hidden = !on;
  if(!on) return;
  // При активной дуэли в FP не перекрывать фокус главного кадра
  var curB = OBS.id ? teamBot(OBS.id) : null;
  var inFpDuel = typeof D3 !== "undefined" && D3.on && D3.mode === "fp" && curB && obsFight(curB, 1.0);
  PIP.dim = !!inFpDuel;
  box.classList.toggle("pip-dim", inFpDuel);
  if(ts - PIP.lastDraw < 66) return;   // ~15 Гц, без лишней нагрузки на кадр
  PIP.lastDraw = ts;

  var sel = document.getElementById("pipSel");
  if(sel && sel.value !== PIP.src) sel.value = PIP.src;
  var bdg = document.getElementById("pipBadge");
  var rep = typeof RP !== "undefined" && RP.on;
  if(bdg){ bdg.textContent = rep ? "REPLAY" : "LIVE"; bdg.classList.toggle("rep", !!rep); }

  var cvP = document.getElementById("pipCv"), foot = document.getElementById("pipFoot");
  if(!cvP || !cvP.getContext) return;
  var x = cvP.getContext("2d"), W = cvP.width, H = cvP.height;
  x.clearRect(0, 0, W, H);
  x.fillStyle = "#0e130d"; x.fillRect(0, 0, W, H);

  if(PIP.src === "tactical"){
    var sc = Math.min(W / 2048, H / 2048) * 0.92, ox = (W - 2048 * sc) / 2, oy = (H - 2048 * sc) / 2;
    x.strokeStyle = "rgba(180,195,165,0.28)"; x.lineWidth = 1;
    if(typeof MANUAL_WALLS !== "undefined"){
      x.beginPath();
      for(var wi = 0; wi < MANUAL_WALLS.length; wi++){
        var w = MANUAL_WALLS[wi];
        x.moveTo(ox + w[0]*sc, oy + w[1]*sc); x.lineTo(ox + w[2]*sc, oy + w[3]*sc);
      }
      x.stroke();
    }
    if(typeof smokes !== "undefined"){
      x.fillStyle = "rgba(210,220,215,0.35)";
      smokes.forEach(function(s){ x.beginPath(); x.arc(ox + s.x*sc, oy + s.y*sc, Math.max(4, NADE.smoke.radius*sc), 0, Math.PI*2); x.fill(); });
    }
    bots.forEach(function(b){
      if(!b.alive) return;
      x.fillStyle = b.team === "CT" ? "#5a9bd9" : "#d9a24a";
      x.beginPath(); x.arc(ox + b.x*sc, oy + b.y*sc, b.id === OBS.id ? 3.5 : 2.3, 0, Math.PI*2); x.fill();
      if(b.id === OBS.id){ x.strokeStyle = "#fff"; x.lineWidth = 1; x.stroke(); }
    });
    if(typeof bomb !== "undefined" && bomb){
      x.fillStyle = bomb.state === "planted" ? "#e5594e" : "#e7c873";
      x.fillRect(ox + bomb.x*sc - 2, oy + bomb.y*sc - 2, 4, 4);
    }
    if(foot) foot.textContent = "Тактический обзор · T " + aliveCount("T") + " vs CT " + aliveCount("CT");
  } else if(PIP.src === "arena_cam"){
    var tSc = typeof score !== "undefined" ? (score.T || 0) : 0, ctSc = typeof score !== "undefined" ? (score.CT || 0) : 0;
    var lead = tSc > ctSc ? "#d9a24a" : (ctSc > tSc ? "#5a9bd9" : "#b3cd63");
    var hotEv = (typeof bomb !== "undefined" && bomb && bomb.state === "planted") ? "C4 АКТИВНА" : (curB && obsFight(curB, 1.0) ? "ДУЭЛЬ НА ЭКРАНЕ" : (roundState === "freeze" ? "ПОДГОТОВКА" : "ЭФИР АРЕНЫ"));
    var g = x.createRadialGradient(W/2, 22, 6, W/2, H*0.65, W*0.7);
    g.addColorStop(0, "rgba(179,205,99,0.18)"); g.addColorStop(1, "rgba(10,12,9,0.95)");
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    // Сцена и трибуны арены (расширяемый прототип источника арены)
    x.fillStyle = "rgba(217,162,74,0.16)"; x.fillRect(14, 54, 92, 46);
    x.strokeStyle = "#d9a24a"; x.lineWidth = 1.2; x.strokeRect(14, 54, 92, 46);
    x.fillStyle = "rgba(90,155,217,0.16)"; x.fillRect(W - 106, 54, 92, 46);
    x.strokeStyle = "#5a9bd9"; x.strokeRect(W - 106, 54, 92, 46);
    x.fillStyle = lead; x.fillRect(W/2 - 36, 16, 72, 18);
    x.fillStyle = "#10140b"; x.font = "700 10px 'IBM Plex Mono',monospace"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText(tSc + " : " + ctSc, W/2, 25);
    x.fillStyle = "#e8ebe0"; x.font = "600 10px 'Golos Text',sans-serif";
    x.fillText("T (" + aliveCount("T") + ")", 60, 77);
    x.fillText("CT (" + aliveCount("CT") + ")", W - 60, 77);
    x.fillStyle = "#98a28f"; x.font = "500 9.5px 'IBM Plex Mono',monospace";
    x.fillText(hotEv, W/2, 120);
    if(foot) foot.textContent = "Арена · " + hotEv.toLowerCase();
  } else {
    var b0 = curB || bots.find(function(o){ return o.alive; }) || bots[0];
    if(b0){
      var colP = b0.team === "CT" ? "#5a9bd9" : "#d9a24a";
      var stTxt = !b0.alive ? "выбыл" : (b0.defusing ? "дефуз C4" : (b0.planting ? "установка C4" : (obsFight(b0, 1.0) ? "в дуэли" : (aliveCount(b0.team) === 1 ? "клатч" : "в позиции"))));
      x.fillStyle = b0.team === "CT" ? "rgba(90,155,217,0.16)" : "rgba(217,162,74,0.16)";
      x.fillRect(14, 14, W - 28, H - 28);
      x.strokeStyle = colP; x.lineWidth = 1.5; x.strokeRect(14, 14, W - 28, H - 28);
      x.fillStyle = colP; x.beginPath(); x.arc(54, H/2, 22, 0, Math.PI*2); x.fill();
      x.fillStyle = "#10140b"; x.font = "700 13px 'IBM Plex Mono',monospace"; x.textAlign = "center"; x.textBaseline = "middle";
      x.fillText(b0.id, 54, H/2);
      x.textAlign = "left"; x.fillStyle = "#e8ebe0"; x.font = "600 13px 'Golos Text',sans-serif";
      x.fillText(nick(b0.id), 90, 46);
      x.fillStyle = "#98a28f"; x.font = "500 11px 'IBM Plex Mono',monospace";
      x.fillText("HP " + Math.max(0, Math.round(b0.hp || 0)) + " · " + (b0.weapon ? b0.weapon.name : "—"), 90, 68);
      x.fillStyle = "#b3cd63";
      x.fillText("Статус: " + stTxt, 90, 90);
      if(foot) foot.textContent = "Камера игрока · " + nick(b0.id) + " (" + stTxt + ")";
    }
  }
}
