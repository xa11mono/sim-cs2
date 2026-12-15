// [хозяева: contactSetContact, contactTick, ctDelayNade, teamBrains] ======================= (v367) РЕАКЦИЯ НА КОНТАКТ — одно место для всех ботов и любых задач =======================
// Владелец: «зачем перескакивает, если он должен убить… не хочу миллиард правок под каждую ситуацию» (m0NESY в р3 метался
// взглядом между Connector и выходом из Palms и шёл на дефуз; magixx после флешки уходил по пост-планту). Бот свежо узнал, что
// враг рядом (≤ CONTACT_R ед., ≤ CONTACT_AGE с: видели, слышал сам — шаги, выстрел, откуда кинули гранату — или своя флешка
// туда только что хлопнула), а сам его сейчас не видит:
//  · взгляд закрепляется на нём на CONTACT_HOLD с (lookCands — «контакт»): другие угрозы его не перебивают, новый контакт
//    перебивает только если заметно ближе (×0,7) или его видели;
//  · ноги — туда же: задача (пост, дефуз, пост-плант, сбор, ротация) уступает, пока знание о нём свежее, и ещё CONTACT_HOLD с. Знаем врагов рядом не больше,
//    чем своих рядом + 1, и HP не низкое — выходит на него (точка ≤ CONTACT_SWING ед. от себя, откуда его видно, ближе к нему,
//    но ≥ 120); иначе держит угол (ближайшая точка, откуда видно). Выходя, кидает флешку туда, если есть;
//  · задача важнее контакта (по таблице арбитра места TASK_LEVEL — бомба, сейв), а также: ставит / дефузит, сейв в зоне
//    взрыва, CT до взрыва впритык на дефуз — тогда взгляд на контакт, смок на врага (если есть) и дальше к своей задаче.
// Повтор не чаще раза в CONTACT_GAP с на бота. Числа — проектные. Заменяет частные правки v365–v366 (retakePick, ppCheck).
var CONTACT_R = 700, CONTACT_AGE = 2.5, CONTACT_HOLD = 2.5, CONTACT_SWING = 220, CONTACT_GAP = 4;
var CONTACT_PUSH = 250;   // (v555) проектное число: ед. — T в выходе заходит в зону врага (точки вокруг полпути к нему, по пути не дальше), если ближе точки с видом на него нет
// (v408, Б5г, владелец 22.10: «игрок 5 стоит на миду и получает contact:hold, потому что 6-й стреляется в Jungle — он должен чекать
// мид; убили 6-го — тогда помогать») контакт — только своё: видел сам (lastIntel без src), слышал сам; знание команды (видели свои,
// коллы) — только если враг на его участке (зона, где он стоит или его пост) или свой рядом только что погиб и он идёт менять
// (_tradeUntil — реакция на смерть тиммейта, 190). Раньше бралась вся память команды в CONTACT_R
function contactInfo(b){
  var best = null, bd = CONTACT_R, BL = kvLast(b.team), myZ = {}, trade = tradeAlert(b);
  myZ[zoneIdAt3(b.x, b.y, b.z)] = 1; if(b.post) myZ[zoneIdAt3(b.post.x, b.post.y, b.post.z != null ? b.post.z : b.z)] = 1;
  // (док 6, п.11: р10 бросок флешки T на T Ramp дал contact:hold kyousuke на Catwalk и m0NESY на миде — 470 / 531 по прямой, 1215 / 937 по пути)
  // враг, которого не видно, «рядом» по пути (откуда он дойдёт), а не по прямой сквозь стены; видимый — по прямой (он уже стреляет)
  // (v469, п.13/24 владельца 29.10, снимок м1 р6 т31475: m0NESY под балконом «держал контакт» на бросок гранаты из Palace Exit — этажом
  // выше, оттуда не видно; zont1x в Palace держал контакт на шаги m0NESY под собой) contact hold — держать линию, по которой враг выйдет
  // (ответ про-аналитика 29.10: на далёкие шаги, пока враг не вошёл в сектор обстрела, и на гранату вдали — не реагировать). Враг, которого
  // сейчас не видно, — контакт, только если его место (с его этажом) видно отсюда или с поста: иначе держать нечего
  var lineViaSmoke = function(x, y, z){ return typeof smokeBlocks === "function" && smokes && smokes.length > 0 && smokeBlocks(b.x, b.y, x, y, visBotZ(b) + VIS_EYE.stand, (z != null ? z : visFloorAt(x, y, b.z)) + VIS_EYE.stand); };
  var inSector = function(x, y, z){ if(z != null && typeof navSameFloorZ === "function" && !navSameFloorZ(visFloorAt(x, y, z), z, 48)) return false; return hasLOS(b.x, b.y, x, y, b.z, z) || (b.post && DM.hypot(b.post.x-b.x, b.post.y-b.y) < 160 && hasLOS(b.post.x, b.post.y, x, y, b.post.z != null ? b.post.z : b.z, z)); };
  var take = function(x, y, seen, id, z, viaSmk){ var d = DM.hypot(x-b.x, y-b.y); if(d >= bd) return; if(!seen){ d = pathLenTo(b, x, y, z); if(d >= bd || !inSector(x, y, z)) return; }
    bd = d; best = {x:x, y:y, z:z, seen:seen, id:id || null, viaSmoke: !!(viaSmk || lineViaSmoke(x, y, z))}; };
  // (v435, М168, скрин владельца 26.10: после фрага «держит свой контакт» на месте убитого) источник — живой враг: убитый (киллфид)
  // контактом не бывает — ни то, где его видел, ни его звук (раньше их брали ещё 2,5 с после смерти и держали взгляд на трупе)
  var deadSrc = function(id){ var o = id ? teamBot(id) : null; return !!o && !o.alive; };
  var li = b.lastIntel; if(li && !li.src && tick - li.tick <= CONTACT_AGE*TICK_HZ && !deadSrc(li.id)) take(li.x, li.y, true, li.id, li.z);
  // (00_PLAN п.17, ответ владельца 8, 05.11: «мидер может помогать, если это не создаёт критическую дыру в контроле мида; помощь — не полная
  // ротация: подойти на дистанцию помощи, прикрыть, разменять, вернуться») заменяет абсолютное правило v408 условным: враг вне его участка —
  // его контакт и тогда, когда свой прямо сейчас стреляется с этим врагом, а на своём участке угрозы нет (свежей инфы о враге там нет, вес
  // карты команды < 0,45 — порог «есть инфа», 250). Подход ≤ CONTACT_SWING и возврат через CONTACT_HOLD — как у любого контакта
  var myThreat = null;
  var calm = function(){ if(myThreat === null){ myThreat = false;
      for(var k in BL){ var q = BL[k], oq = teamBot(k); if(oq && oq.alive && tick - q.tick <= SITE_SEEN_SEC*TICK_HZ && myZ[zoneIdAt3(q.x, q.y, q.z)]){ myThreat = true; break; } }
      if(!myThreat) Object.keys(myZ).forEach(function(z){ var j = BZ.idx[z]; if(j !== undefined && beliefZoneKnownB(b, j) >= 0.45) myThreat = true; }); }
    return !myThreat; };
  // (прогон 178: перетягивание Ancient 67 → 97 — «пост-плант / лайнап → контакт → обратно») помогает тот, у кого задача не важнее личной
  // перестановки (уровни 1–3: пост роли, маршрут, личное) — держащий бомбу, идущий кидать гранату и т. п. свою задачу ради помощи не бросает
  // (v518a, пак 09.11 п.1: на пост-планте / охоте / ретейке «смотрит, но не идёт» — свой бой рядом отсекался уровнем задачи > 3) помогает,
  // если главная задача терпит отклонение (detourOk, 110: не ставит / не дефузит, не бомба, не сейв, время есть); тянуть туда-обратно
  // (прогон 178) не даёт сам контакт: держится, пока знание свежее + CONTACT_HOLD, повтор — не чаще CONTACT_GAP
  var freeToHelp = !b.post || taskLevel(b.post.tag) <= 3 || detourOk(b, "help");
  var mateFight0 = function(id){ return bots.some(function(o){ return o !== b && o.alive && o.team === b.team && o._sawEnemy && o._nearestEnemyBot && o._nearestEnemyBot.id === id; }); };
  var mateFights = function(id){ return freeToHelp && mateFight0(id); };
  // (v547, владелец 10.11: «в ретейке, пост-планте, охоте боты не помогают») «на своём участке спокойно» (calm, v408 — мидер держит мид) — только
  // у того, кто держит пост роли; у задачи фазы (ретейк, пост-плант, охота: уровень ≥ 7) участок — вся задача, терпит ли она помощь — detourOk
  var lvB = taskAlive(b) ? b._task.lv : 1, phase = lvB >= 7;
  // (v547, ответ владельца 10.11, сейв: «помогать своему — только если перестрелка прямо в зоне видимости бота, бежать и открывать новые позиции не
  // нужно, размен быстрый») на сейве — только враг, с которым свой сейчас стреляется и которого видно с места бота; ноги остаются на сейве
  // (контакт ниже сейва — арбитр места), взгляд и выстрел — туда
  var saving = taskAlive(b) && taskProp(b._task.tag, "saveTask");
  // (v547, ответ владельца 10.11: «CT на ретейке выбивают — их цель убить всех, по которым есть инфа, которые могут помешать дефузу») CT с
  // поставленной бомбой (не сейв) — инфа своих о враге рядом (по пути ≤ CONTACT_R, место видно — take) — его контакт, а не только своя зона
  var retakeHunt = b.team === "CT" && bomb && bomb.state === "planted" && !saving && !(teamTac.CT && teamTac.CT.saving);
  for(var id in BL){ var e = BL[id], ob = teamBot(id); if(!ob || !ob.alive || tick - e.tick > CONTACT_AGE*TICK_HZ || ignoredShooter(b, id)) continue;
    if(saving){ if(mateFight0(id) && hasLOS(b.x, b.y, e.x, e.y, b.z, e.z)) take(e.x, e.y, e.src === "spotted", id, e.z); continue; }
    if(trade || retakeHunt || myZ[zoneIdAt3(e.x, e.y, e.z)] || (mateFights(id) && (phase || calm()))) take(e.x, e.y, e.src === "spotted", id, e.z); }
  // (v469) бросок гранаты (слышно чеку / бросок) — не контакт (ответ про-аналитика: на гранату вдали не реагировать); её место знание получает
  // прямой обстрел по себе (hit) и свежее ранение не глушатся noticeShooter и могут быть дальше 700 px (до 1600 px)
  var sndList = typeof threatSounds === "function" ? threatSounds(b, CONTACT_AGE*TICK_HZ, ["hit", "plant", "defuse", "shots", "steps", "water", "hurt", "reload"]) : (b.heardSound && !hearIsNadeObj(b.heardSound) ? [b.heardSound] : []);
  for(var si = 0; si < sndList.length; si++){
    var hs = sndList[si];
    if(!hs || !hs.team || hs.team === b.team || hs.kind === "nade" || hearIsNadeObj(hs) || tick - hs.tick > CONTACT_AGE*TICK_HZ || deadSrc(hs.src)) continue;
    if(hs.kind === "shots" && !noticeShooter(b, hs.src)) continue;
    if(hearIsSynthetic(hs) && !trade && !myZ[zoneIdAt3(hs.x, hs.y, hs.z)]) continue;
    if(hs.kind === "hit"){
      var dh = DM.hypot(hs.x - b.x, hs.y - b.y), hitSeen = !hs.occl && !hs.viaSmoke;
      if(dh < bd){ bd = dh; best = {x: hs.x, y: hs.y, z: hs.z, seen: hitSeen, id: hs.src || null, viaSmoke: !!(hs.viaSmoke || lineViaSmoke(hs.x, hs.y, hs.z))}; }
      else if(!best && dh < 1600){ bd = dh; best = {x: hs.x, y: hs.y, z: hs.z, seen: hitSeen, id: hs.src || null, farHit: true, viaSmoke: !!(hs.viaSmoke || lineViaSmoke(hs.x, hs.y, hs.z))}; }
    } else take(hs.x, hs.y, false, hs.src, hs.z, !!hs.viaSmoke);
  }
  var hc = b._heardCall; if(hc && sndList.indexOf(hc) < 0 && hc.team && hc.team !== b.team && tick - hc.tick <= CONTACT_AGE*TICK_HZ && !deadSrc(hc.src) && (trade || myZ[zoneIdAt3(hc.x, hc.y, hc.z)])) take(hc.x, hc.y, false, hc.src, hc.z);   // (v560, В101 / D3 A2+A8): сохранённый колл не затирает реальный звук и остаётся доступным для реакции
  if(!best && b._hurtT && tick - b._hurtT <= CONTACT_AGE*TICK_HZ && b._hurtFrom && b._hurtSrc !== "молотов" && b._hurtSrc !== "зажигательная"){
    var dh2 = DM.hypot(b._hurtFrom.x - b.x, b._hurtFrom.y - b.y);
    if(dh2 < 1600){ bd = dh2; best = {x: b._hurtFrom.x, y: b._hurtFrom.y, z: b._hurtFrom.z, seen: !!b._hurtFrom.seen, id: null, farHit: dh2 >= CONTACT_R, viaSmoke: lineViaSmoke(b._hurtFrom.x, b._hurtFrom.y, b._hurtFrom.z)}; }
  }
  // (v448, док владельца 28.10 №4: у игрока 1 «якорь контакт холд, когда он далеко, не стрелялся и никого не видел») своя флешка —
  // контакт только если кинута себе под пик («флешу себе и выхожу»); раньше любая своя флешка (на сайт за 700 ед.) давала «держу свой контакт»
  var N = b._lastNade; if(!best && N && N.type === "flash" && N.self && tick - N.t >= NADE.flash.fuse - 8 && tick - N.t < NADE.flash.fuse + 40 && DM.hypot(N.x-b.x, N.y-b.y) < CONTACT_R) best = {x:N.x, y:N.y, own:true};
  return best ? {x:best.x, y:best.y, z:best.z, d:bd, seen:!!best.seen, own:!!best.own, farHit:!!best.farHit, viaSmoke:!!best.viaSmoke, id:best.id || null} : null;
}
function contactCritical(b, C){
  if(b.planting || b.defusing) return true;
  if(bomb && bomb.state === "planted"){
    var left = bombTimeLeftTicks()/TICK_HZ;
    if(b.team === "CT" && !(teamTac.CT && teamTac.CT.saving)){ var need = defuseEta(b) + 1.5; if(left - need < 3) return true; }
    var BK = bombKnownFor(b); if(BK && bombDamageAt(b.x, b.y, BK) >= b.hp*0.6 && left < 10) return true;   // (изоляция) CT — по знанию   // в зоне взрыва и мало времени — бежит, не воюет
  }
  return false;
}
// (v370, владелец: «не стоят в толпе») демки: у T на выходе ближайший свой ближе 60 ед. карты — 11 % (Mirage) / 13 % (Ancient)
// времени, у ботов на снимках — 26 %, и чаще всего двое шли на одну точку (реакция на контакт, размен). Точка занята, если там
// стоит / туда идёт свой (≤ SPOT_PERSONAL); на того же врага, на которого уже выходит свой, второй не выходит, а держит угол
var SPOT_PERSONAL = 70, FOLLOW_GAP = 70;   // проектные числа: «личное место» чуть больше границы 60 из демок
// (v570) «место занято своим» — одна функция на три мерки (было три: spotTaken здесь, spotTakenPost и lineTaken в 110):
//   how не задан — «личное место» SPOT_PERSONAL: свой стоит / идёт туда (позиция или пост) — как было;
//   "post" — то же расстояние, но только места своих (пост), без тех, кто проходит мимо;
//   "line" — «своя линия» OWN_LINE_GAP (task): пост своего, который тоже держит угол (свойство задачи ownLine)
function spotTaken(b, q, how){ return bots.some(function(o){
  if(o === b || !o.alive || o.team !== b.team) return false;
  if(how === "line"){ var oh = o.post && o.post.hold && taskProp(String(o.post.tag), "ownLine");
    return !!oh && DM.hypot(o.post.x-q.x, o.post.y-q.y) < OWN_LINE_GAP; }   // (прогон 217) только места: позиция на посту мигала — пост ставился заново 12 раз за 5 с
  var op = o.post && !taskProp(String(o.post.tag), "briefStop") ? o.post : null;   // (17.11) короткая остановка своего — не его место
  if(how === "post") return !!op && DM.hypot(op.x-q.x, op.y-q.y) < SPOT_PERSONAL;
  return DM.hypot(o.x-q.x, o.y-q.y) < SPOT_PERSONAL || (op && DM.hypot(op.x-q.x, op.y-q.y) < SPOT_PERSONAL); }); }
// (v418) свой рядом (≤ 600 — как «своих рядом» в счёте) сейчас в бою, и тот, с кем он стреляется, по знанию команды (≤ 1 с) — у этого
// контакта (≤ 400). 600 — как nM ниже; 400 — проектное число («та же группа»)
function contactMateFight(b, C){
  var BL = kvLast(b.team);
  return bots.filter(function(o){
    if(o === b || !o.alive || o.team !== b.team || !o._sawEnemy || !o._fc || !o._nearestEnemyBot || !nearP(o.x, o.y, o.z, b.x, b.y, b.z, 600)) return false;
    var e = BL[o._nearestEnemyBot.id]; return e && tick - e.tick <= TICK_HZ && nearP(e.x, e.y, e.z, C.x, C.y, C.z, 400); })[0] || null;
}
function contactTick(b){
  if(!b.alive || roundState !== "live") return;
  var K = b._contact, kd = K && K.id ? teamBot(K.id) : null;
  // (v435, М168) контакт кончается по таймеру — или сразу, когда его враг убит (киллфид): держать взгляд на трупе незачем
  if(K && (tick >= K.until || (kd && !kd.alive))){ K = contactSetContact(b, null);
    // (v375, отметка владельца: игрок 8 после смерти тиммейта стоял на спавне CT, «выходит на врага рядом», а врага нет) реакция
    // на контакт кончилась — её точка снимается, бот возвращается к своей задаче (раньше пост «контакт» оставался до конца раунда)
    if(b.post && /^contact/.test(b.post.tag)) intentReleaseTask(b); }
  else if(!K && b.post && /^contact/.test(b.post.tag)) intentReleaseTask(b);   // точка контакта без самого контакта — тоже снять
  if(ambushTick(b)) return;   // (К1/К2, 18.11) враг меня не видит и проходит мимо — засада / заход в спину (assist)
  if(b._sawEnemy) return;   // видит врага — это уже бой
  var holdMax = CONTACT_HOLD * TICK_HZ;
  if(K && K.tag === "contact:hold"){
    var holdAge0 = tick - (K.born != null ? K.born : (K.until - CONTACT_HOLD * TICK_HZ));
    if(holdAge0 >= holdMax){
      if(b.post && b.post.tag === "contact:hold") intentReleaseTask(b);
      K = contactSetContact(b, {x:K.x, y:K.y, z:K.z, id:K.id, until:Math.min(K.until, tick + 48), lock:false, born:K.born || tick, viaSmoke:!!K.viaSmoke});
      b._contactT = tick;
    }
  }
  if(b._detour && b._detour.round === roundNum && tick < b._detour.until && b._detour.kind === "hurt") return;
  var C = contactInfo(b); if(!C) return;
  var cSmk = !!(C.viaSmoke || (typeof smokeBlocks === "function" && smokes && smokes.length && smokeBlocks(b.x, b.y, C.x, C.y, visBotZ(b) + VIS_EYE.stand, (C.z != null ? C.z : visFloorAt(C.x, C.y, b.z)) + VIS_EYE.stand)));
  // (00_PLAN, аудит 3.4, 05.11: «контакт (ур. 9) держится, когда команде уже критически мало времени на ретейк») начатый контакт пересматривается
  // по событию: стало критично (contactCritical — CT впритык на дефуз, ставит / дефузит, в зоне взрыва) — ноги к своей задаче, взгляд — на контакте.
  // Раньше эта проверка была только для нового контакта, а начатый при той же инфе продлевался
  if(K && K.lock && contactCritical(b, C)){ contactSetContact(b, {x:K.x, y:K.y, z:K.z, id:K.id, until:K.until, lock:false, born:K.born || tick, viaSmoke:cSmk}); if(b.post && /^contact/.test(b.post.tag)) intentReleaseTask(b); return; }
  if(K && K.tag === "contact:hold"){
    var holdAge = tick - (K.born != null ? K.born : (K.until - CONTACT_HOLD * TICK_HZ));
    var smkShotNow = cSmk && b.heardSound && (b.heardSound.kind === "hit" || b.heardSound.viaSmoke) && tick - b.heardSound.tick < TICK_HZ;
    if((cSmk && holdAge >= 48) || holdAge >= holdMax || smkShotNow){
      if(b.post && b.post.tag === "contact:hold") intentReleaseTask(b);
      contactSetContact(b, {x:C.x, y:C.y, z:C.z, id:C.id || K.id, until:Math.min(K.until, tick + 48), lock:false, born:K.born || tick, viaSmoke:cSmk});
      b._contactT = tick;
      return;
    }
  }
  if(K && !(C.seen || C.d < 0.7*DM.hypot(K.x-b.x, K.y-b.y) || DM.hypot(C.x-K.x, C.y-K.y) < 120)) return;   // держит прежний контакт
  // тот же — уточнить место и продлить: реакция держится, пока знание о нём свежее (≤ CONTACT_AGE) + CONTACT_HOLD после
  // (Б1, ENGINE_AUDIT Х3: раньше кончалась по таймеру при живом знании — пост снят, бот шёл назад на пост роли, через CONTACT_GAP
  // тот же враг давал контакт снова — половина «ходит туда-сюда»)
  // (v418) держит — а свой рядом начал бой с этой группой: решение «держать / выйти» пересматривается (ниже, contactMateFight)
  var reMate = K && K.tag === "contact:hold" && tick - (b._mateReT||-1e9) >= CONTACT_GAP*TICK_HZ && contactMateFight(b, C);   // не чаще CONTACT_GAP
  // (v438) уточнилось место врага, а с точки выхода его теперь не видно — точка выбирается заново (ниже), а не держится старая
  // не чаще раза в секунду (проектное число): враг на ходу, и точка, выбранная сейчас, через тик снова «не видит» — бот метался бы
  var swLost = K && K.tag === "contact:swing" && K.pt && tick - (b._contactT||0) >= TICK_HZ && !hasLOS(K.pt.x, K.pt.y, C.x, C.y, b.z);
  if(K && DM.hypot(C.x-K.x, C.y-K.y) < 120 && !reMate && !swLost){
    if(K.tag === "contact:hold"){
      var holdAge2 = tick - (K.born != null ? K.born : (K.until - CONTACT_HOLD * TICK_HZ));
      if(cSmk || holdAge2 >= holdMax) return;
    }
    if(C.z != null && K.z !== C.z){ contactSetContact(b, Object.assign({}, K, {x: C.x, y: C.y, z: C.z, id: C.id || K.id, until: tick + CONTACT_HOLD*TICK_HZ, born: K.born || tick, viaSmoke: cSmk})); return; }
    K.x = C.x; K.y = C.y; if(C.id) K.id = C.id; K.until = tick + CONTACT_HOLD*TICK_HZ; return;
  }
  if(C.farHit){
    contactSetContact(b, {x:C.x, y:C.y, z:C.z, id:C.id, until: tick + CONTACT_HOLD*TICK_HZ, lock:false}); b._contactT = tick;
    return;
  }
  if(reMate) b._mateReT = tick;
  if(b._contactT && tick - b._contactT < CONTACT_GAP*TICK_HZ && !K) return;
  var look = {x:C.x, y:C.y};
  if(contactCritical(b, C)){
    // задача важнее: взгляд — на контакт (не перебивает задачу), а у CT, идущего на бомбу, — смок на врага, если есть
    contactSetContact(b, {x:C.x, y:C.y, id:C.id, until: tick + CONTACT_HOLD*TICK_HZ, lock:false}); b._contactT = tick;
    if(b.team === "CT" && bomb && bomb.state === "planted" && b.nades && b.nades.smoke > 0 && !b.defusing && C.d > 150){
      var smBomb = intentProposeNade(b, "smoke", look, "смок на врага рядом — иду к бомбе", {now:true, range:900});
      if(smBomb.ok) dlog(b, "граната", "смок на врага у бомбы принят");
    }
    return;
  }
  var foe = b.team === "CT" ? "T" : "CT", BL = kvLast(b.team), nE = 0;
  for(var id in BL){ var e = BL[id], ob = teamBot(id); if(ob && ob.alive && ob.team === foe && tick - BL[id].tick <= 5*TICK_HZ && nearP(e.x, e.y, e.z, b.x, b.y, b.z, 900)) nE++; }
  var nM = bots.filter(function(o){ return o !== b && o.alive && o.team === b.team && nearP(o.x, o.y, o.z, b.x, b.y, b.z, 600); }).length;
  // (v469, п.14 владельца, снимок м1 р6 т34149: после колла «T на B (~3)» m0NESY пошёл на B, через 2,5 с его остановил contact hold на
  // люркера и держал 17 с; ответ про-аналитика: ротатор и мидер стягиваются первыми, на одиночного люркера — не отвлекаться) идёт по
  // задаче команды (ротация, сбор, ретейк), а рядом по знанию один враг — взгляд на него, ноги — на задаче
  if(b.post && taskProp(b.post.tag, "teamMove") && nE <= 1){ contactSetContact(b, {x:C.x, y:C.y, id:C.id, until: tick + CONTACT_HOLD*TICK_HZ, lock:false}); b._contactT = tick; return; }
  // (v418, скрин владельца 25.10: T впятером вышли на A и стреляются с 9-м, 5-й рядом «держит» — врагов 5 > своих 2 + 1) счёт тел не
  // различал «идут на меня» и «стреляются с моим»: свой рядом в бою с этой группой — выходит (стрелять, пока свой ещё жив, — кроссфайр,
  // PRO_PLAY 3: «кроссфайры — хлеб с маслом»). Только то, что игрок знает: свой стреляется рядом (слышно), его противник — в знании команды
  // (v450, док владельца 28.10 №5: «раш B — слишком долго стояли в B Apps, всех убили по одному, никто не вышел»; м17 р17: T 26 с в Apps с
  // задачей «держу свой контакт») в выходе T (фаза execute до планта) контакт — это заход: выходит, если их не вдвое больше, чем нас рядом
  // (PRO_PLAY: выход — быстро, вместе, с разменом); держать угол — только одному против многих. Носителю — ниже (не выходит, но и не встаёт)
  var tExec = b.team === "T" && teamTac.T && teamTac.T.phase === "execute" && bomb && bomb.state !== "planted";
  // (Г4, 04.11, разбор отметок п.2: T4 вышел на CT3 с 9 патронами в перезарядке) на перезарядке на врага не выходит — держит угол
  // (v560, В78: «лёркер сразу идёт в открытую зону», на контакт «выходит на него» как любой) лёркер играет скрытно — сам на врага не выходит,
  // только если свой рядом уже стреляется с этой группой (размен) — иначе держит (до выхода команды, пока он лёркер)
  var lurkQuiet = b.team === "T" && b.tRole === "lurker" && teamTac.T && teamTac.T.phase === "setup" && !contactMateFight(b, C);
  var swing = !lurkQuiet && !b._reloading && b.hp > LOW_HP && (Math.max(1, nE) <= nM + 1 || !!contactMateFight(b, C) || hlHot(b) || (tExec && nE <= 2*(nM + 1)));   // (v447) в ударе — выходит и на численный перевес
  // (v469, п.21 владельца 29.10, р9 м1: свой стрелялся с magixx за двумя смоками, m0NESY стоял в contact hold) правило v418б «не выходить
  // из-за дыма на врага» убрано по решению владельца: выход решают те же условия, что без дыма — свой рядом в бою с этой группой
  // (contactMateFight), враги не в численном перевесе, HP; дым больше не запрещает выйти помочь
  // (v440, док владельца 27.10: magixx с бомбой «делал агрессию в андере», р8 — с бомбой и 22 HP ждал файта) носитель бомбы на выход не идёт,
  // пока жив кто-то ещё из своих: бомба в первом бою — потеря раунда; держит угол (последний живой — играет сам)
  // (00_PLAN, ответ владельца 05.11 — схема «после перестрелки»: «противник может повторно выйти — удерживает угол из укрытия; повторный выход —
  // только при преимуществе: союзник готов к размену, флешка, противник перезаряжается, надо сорвать плант; не обязательное желание повторить
  // перестрелку») после СВОЕЙ перестрелки с этим врагом (сам видел его и стрелял за CONTACT_AGE) выход — только с преимуществом; численность
  // (nE ≤ nM + 1) и «в ударе» — не повод. Нет преимущества — «накиньте флешку» (plan); некому — держит угол
  var fought = C.seen && C.id && tick - (b.lastShotTick || -1e9) <= CONTACT_AGE*TICK_HZ;
  // (В142, v580) до выхода T (сетап, бомба не стоит) на врага выходят тоже только с преимуществом — как после своей перестрелки. PRO_PLAY §2.2 [1]:
  // «агрессия — только с поддержкой (флешка, позиция для размена)», «не умирать — потерянный игрок открывает место». Демки Mirage: контакт до 25 с
  // кончается убийством в 5 с в 29 % (боты — 52 %), CT на сайте убит до 25 с в 6 % раундов (боты — 44 %, прогон 244). Было: «врагов не больше,
  // чем своих + 1» — один на один выходил всегда
  // (22.11, Ж23, разбор м271222 р6: CT karrigan по фазе плана T «выход» вышел 1 на 1 на звук и раскрылся) «не в своём активном моменте» —
  // по своему знанию: T — фаза своей тактики «сетап»; CT — бомба не стоит (ретейк, срыв планта — свои моменты). Было: фаза плана T
  // для обеих сторон — CT знал внутренний план соперника
  var quiet = bomb && bomb.state !== "planted" && (b.team === "T" ? !!(teamTac.T && teamTac.T.phase === "setup") : true);
  if((fought || quiet) && swing){
    var HR = b._heardReload, PHc = teamIntel[b.team] && teamIntel[b.team].plantHeard;
    var adv = !!contactMateFight(b, C)
      || bots.some(function(o){ return o !== b && o.alive && o.team === b.team && !o._sawEnemy && nearP(o.x, o.y, o.z, b.x, b.y, b.z, TRADE_R); })   // размен рядом
      || !!(HR && HR.id === C.id && tick < HR.until)                                                                                            // перезаряжается
      || !!(b.team === "CT" && PHc && tick - PHc.tick < 5*TICK_HZ)                                                                               // сорвать плант
      || knownDuelDmgOut(b, tick - CONTACT_AGE*TICK_HZ, C.id) > duelHits(b._hitIn, tick - CONTACT_AGE*TICK_HZ, null)
      // (v521, владелец 10.11: «после боя слишком долго стоят»; ответ про дуэли: «по ситуации — мало HP у обоих: могут отойти, могут допушить»)
      // размен с ним сейчас не проигрышный (та же оценка, что повторный пик в бою — 470 duelOdds) — тоже преимущество
      // (22.11, Ж23, м271222 р6: karrigan до контакта получил «преимущество» по оценке дуэли с настоящим оружием врага, которого только слышал)
      // оценка дуэли — довод только после СВОЕЙ перестрелки с ним (видел его и оружие); до контакта это знание, которого нет
      || (fought && !!(function(){ var eo = C.id ? duelFoe(b, teamBot(C.id)) : null, o = eo ? duelOdds(b, eo, C.x, C.y) : null; return o && o.ok; })());                         // (дуэли 06.11) ранил его больше, чем получил, — добить
    if(!adv && !C.own) adv = !!nadeAskFlash(b, look, "флешу под пик "+b.id+" ("+calloutName(look.x, look.y)+")", undefined, nadeOwnerOf(b, C.id || null));
    if(!adv) swing = false;
  }
  // (v559, В76 ч.4–5) есть что отдать — цель раунда «не отдать винтовки» (у них эко) или он «хиро» своей эко-команды: выходит только с
  // преимуществом — свой рядом на размен или свой уже стреляется с этой группой; иначе держит угол (у про: «не отдать винтовку дешёвому
  // закупу», «хиро не лезет первым без поддержки» — PRO_PLAY §4). Было: отдельные правила «анти-эко» в нескольких местах
  var gl = roundGoal(b.team);
  if(swing && (gl === "keepGuns" || (gl === "hero" && heroOf(b.team) === b)) && !contactMateFight(b, C) &&
     !bots.some(function(o){ return o !== b && o.alive && o.team === b.team && nearP(o.x, o.y, o.z, b.x, b.y, b.z, TRADE_R); })) swing = false;
  if(swing && bomb && bomb.state === "carried" && bomb.carrier === b && aliveCount(b.team) > 1) swing = false;
  // (v547, ответ владельца 10.11: «T на пост-планте незачем искать дуэли — сидит, ждёт, смотрит, откуда придут; дефузят — идёт сбивать (антидефуз —
  // задача бомбы)») и на сейве на врага не выходит (держит / смотрит с места)
  if(swing && ((b.team === "T" && bomb && bomb.state === "planted") || (taskAlive(b) && taskProp(b._task.tag, "saveTask")))) swing = false;
  // (v450) носитель в выходе не встаёт «держать контакт»: идёт за своими на точку планта (взгляд — на контакт, задача — прежняя)
  // (v555, м298 р1: бомба лежала на Balcony, идущий за ней 5 с «держал контакт», и выход стоял) и тот, кто идёт за выпавшей бомбой, — тоже
  // (v570, отметка владельца м1 р4 38 с: «подобрав бомбу, остаётся держать угол со стаком») — было только в выходе; в сетапе носитель, которому
  // выходить нельзя, получал «держать контакт» — ближайшее место с видом на врага, то есть у стака. Носитель (пока жив кто-то ещё) — в любой фазе
  if(((bomb.state === "carried" && bomb.carrier === b) || (tExec && bomb.state === "dropped" && teamTac.T.fetchId === b.id)) && aliveCount(b.team) > 1){ contactSetContact(b, {x:C.x, y:C.y, id:C.id, until: tick + CONTACT_HOLD*TICK_HZ, lock:false}); b._contactT = tick; return; }
  // (v555, отметка владельца м298 р1: «раш вышел и стоит, перестреливаются; почему не пойти втроём и не задушить одного, занять его зону»)
  // в выходе T на одного врага выходят вместе (размен сразу); вне выхода — по-прежнему один выходит, остальные держат
  if(swing && !tExec && bots.some(function(o){ return o !== b && o.alive && o.team === b.team && o._contact && o._contact.tag === "contact:swing" && tick < o._contact.until && DM.hypot(o._contact.x-C.x, o._contact.y-C.y) < 200; })) swing = false;   // на него уже выходит свой
  if(K && K.id === C.id && (K.tag === "contact:swing" || K.tag === "contact:hold") && (K.tag === "contact:swing") !== swing && tick - (K.swT || K.born || -999) < 32 && !(cSmk && swing === false)){
    swing = (K.tag === "contact:swing");
  }
  // (v438, док владельца 27.10: точка «выхожу на него» на ящике Short / в Underpath без вида на врага — бот стоял 22 с) точка — на полу
  // своего уровня (не крыша ящика, не другой этаж: navAtLevel) и, если выходит, — оттуда видно место врага (3D-видимость с пола точки).
  // Нет такой — не выходит, держит (точку держать ищем так же, но вид не обязателен: держит угол, откуда враг придёт)
  // (v469) и держать — только оттуда, откуда видно место врага (с его этажом): точка «держу» без вида — п.13
  var spotOk = function(q){ var a = b.z == null ? null : navAtLevel(q.x, q.y, b.z); if(b.z != null && !a) return false;
    var qZ = a ? a.z : visFloorAt(q.x, q.y, b.z), lZ = C.z != null ? C.z : visFloorAt(look.x, look.y, b.z);
    if(!hasLOS(q.x, q.y, look.x, look.y, qZ, C.z)) return false;
    if(!swing && typeof smokeBlocks === "function" && smokes && smokes.length && smokeBlocks(q.x, q.y, look.x, look.y, qZ + VIS_EYE.stand, lZ + VIS_EYE.stand)) return false;
    return true; };
  var contactSpots = function(sw, rS){ var c0 = rS ? {x:b.x + (look.x-b.x)*0.5, y:b.y + (look.y-b.y)*0.5} : {x:b.x, y:b.y};   // заход — вокруг полпути к врагу (0,5, 12 точек — проектные)
    return pickSpots("ct"+b.id+Math.round(look.x/40)+","+Math.round(look.y/40)+(sw ? "s"+(rS||"") : "h"), c0, rS ? 12 : 6, {rMax: sw ? (rS || CONTACT_SWING) : 160, minGap:30, see:[look]})
    .filter(function(q){ return DM.hypot(q.x-look.x, q.y-look.y) >= 120 && !spotTaken(b, q) && spotOk(q) && !inFire(q.x, q.y, b.z); }); };   // (v583a, Д30, прогон 284: «стоит в огне» 36 → 58 — точка контакта в огне; выбор «ближняя / дальняя» стал её находить)
  var cand = contactSpots(swing);
  // (v555, м298 р1: раш стоял в Tetris — точки «выйти на врага» с видом на Cross ближе 220 ед. нет, выход превращался в «держать угол») в выходе
  // T заход — дальше, в зону врага (до CONTACT_PUSH ед.): занять её, а не стоять на краю
  if(swing && !cand.length && tExec) cand = contactSpots(true, CONTACT_PUSH).filter(function(q){ return pathLenTo(b, q.x, q.y) <= CONTACT_PUSH; });
  // (v570, отметка м1 р3: свой на верхнем ярусе в бою с врагом внизу — центры участков навмеша рядом все за уступом) выход — и на край своего
  // яруса, откуда враг виден (то же место, что у помощи своему — assistEdgeSpot, 480)
  if(swing && !cand.length){ var eg = assistEdgeSpot(b, {x:C.x, y:C.y, z:C.z, crouching:false}); if(eg) cand = [eg]; }
  if(swing && !cand.length){ swing = false; cand = contactSpots(false); }
  if(!swing && cSmk){
    contactSetContact(b, {x:C.x, y:C.y, z:C.z, id:C.id, until: tick + CONTACT_HOLD*TICK_HZ, lock:false, born: tick, viaSmoke: true}); b._contactT = tick; return;
  }
  if(hasLOS(b.x, b.y, look.x, look.y, b.z, C.z) && !swing && !cSmk) cand.unshift({x:b.x, y:b.y});
  // (v558, В76 ч.3) выход — на дистанцию своего оружия (медиана убийств им у про, wpnKillDist 280): с Five-SeveN / ПП — ближе, с Deagle /
  // AWP — не лезть вплотную; было — всегда ближайшая к врагу точка
  var wD = wpnKillDist(b)[0];
  // (v583a, Д30, владелец 18.11: «в перестрелке — разные пики») выход на врага — жребий вида пика с весами про (PEEK_KIND, fight): короткий — ближайшая
  // к себе точка, откуда видно врага (чуть выглянуть); средний — на дистанции своего оружия (как было); широкий — самая дальняя от себя (выйти широко)
  var pkU = swing ? hashRand(tick*43 + b.id.charCodeAt(b.id.length-1)*19 + roundNum*7) : 0, PKW = PEEK_KIND[b.team] || PEEK_KIND.T;
  var pkK = !swing ? null : pkU < PKW[0] ? "short" : pkU < PKW[0] + PKW[1] ? "mid" : "wide";
  cand.sort(pkK === "short" ? function(a, c){ return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(c.x-b.x, c.y-b.y); }
          : pkK === "wide" ? function(a, c){ return DM.hypot(c.x-b.x, c.y-b.y) - DM.hypot(a.x-b.x, a.y-b.y); }
          : swing ? function(a, c){ return Math.abs(DM.hypot(a.x-look.x, a.y-look.y) - wD) - Math.abs(DM.hypot(c.x-look.x, c.y-look.y) - wD); }
                  : function(a, c){ return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(c.x-b.x, c.y-b.y); });
  var sp = cand[0]; if(!sp) return;
  var tag = swing ? "contact:swing" : "contact:hold";
  // (v378) задача важнее контакта (бомба, сейв — арбитр места, setPost) — ноги остаются на ней, взгляд — на контакт
  var prevCTag = K && K.tag, prevSwT = K && K.swT;
  if(!intentProposeTask(b, sp, look, true, tag).ok){ contactSetContact(b, {x:C.x, y:C.y, z:C.z, id:C.id, until: tick + CONTACT_HOLD*TICK_HZ, lock:false, born: tick, viaSmoke: cSmk}); b._contactT = tick; return; }
  var nextSwT = (!prevCTag || prevCTag !== tag) ? tick : (prevSwT || K.born || tick);
  contactSetContact(b, {x:C.x, y:C.y, z:C.z, id:C.id, until: taskDeadline(b, sp, CONTACT_HOLD, b.walking), lock:true, pt:sp, tag:tag, born: tick, swT: nextSwT, viaSmoke: cSmk}); b._contactT = tick;   // (18.11) срок — от прихода на точку выхода (task)
  taskKeep(b, 0, "contact"); taskSetProbeLock(b, 0); knowIntel(b, {x:look.x, y:look.y, tick:tick, src:"call"});
  if(swing && !C.own && b.nades && b.nades.flash > 0 && C.d > 150 && !hasLOS(b.x, b.y, look.x, look.y, b.z)){
    if(intentProposeNade(b, "flash", look, "флешка под выход на врага рядом", {now:true, range:900, forC: nadeOwnerOf(b, C.id || null)}).ok){
      dlog(b, "граната", "флешка под выход на врага рядом принята");
    }
  }
  // (v443, док владельца 27.10: «войс раунда спамится») «держу X» — 23 строки за раунд, один бот повторял её ~3 раза: это пересказ своих
  // действий, а в войсе про — враг, где и сколько, свои гранаты (PRO_PLAY, «Войс»). «Держу» не говорится; «выхожу на него» — один раз
  // на врага за раунд (у каждого нового выбора точки раньше — снова)
  if(swing){ var sk = C.id || calloutName(look.x, look.y), SS = b._swSaid && b._swSaid.r === roundNum ? b._swSaid : (b._swSaid = {r:roundNum});
    if(!SS[sk]){ SS[sk] = 1; voiceLog(b.team, "ct"+b.id+Math.round(tick/64), b.id, "пикаю "+calloutName(look.x, look.y).replace(/^на /, "")); } }
}
// ======================= (v419, хвост contact:70, владелец 25.10) ЗАДЕРЖАТЬ ГРАНАТОЙ — одно место для CT =======================
// PRO_PLAY.md (CT): «отказать и потянуть — утилитой задерживать», «тиммейт держит утилиту и кидает при контакте», «молотов
// останавливает подход». CT знает, что группа T идёт на него: держит угол от контакта (contact:hold) или команда видела / слышала T
// у входа на сайт (в первые 25 с хватает одного, дальше — двое; на сайте уже больше одного — поздно; кидает ближайший к входу CT —
// как было в «молотове на раш»). Кидает, только пока врага сам не видит и известных врагов ближе DELAY_SAFE нет, и только С МЕСТА
// (здесь — here: не идёт на точку броска nadeThrowSpot, не долетает — не кидает; враг появился — задание снимается, в руках оружие):
//  · проход открыт — молотов, нет — смок (не туда, где уже горит);
//  · между ним и группой дым, а свой рядом стреляется с ней (contactMateFight) — HE (не в сам дым: HE его разрывает), нет —
//    флешка, если её хлопок по формуле ослепления (flashDirK) не слепит ни одного своего; свой не в бою — дым держит проход сам.
// Потом — снова угол с оружием. Заменяет «молотов на раш» (self) и молотов / HE опорника «задержать выход» по коллу (decide).
var DELAY_SAFE = 350, DELAY_GAP = 6, DELAY_GROUP_R = 175;   // DELAY_GROUP_R (Д30) — px ≈ 350 ед.: «T рядом с местом гранаты» как в замере про   // проектные числа: 350 — из ТЗ владельца (300–400, не из демок), 6 с — пауза между бросками
function delaySafe(b){
  if(b._sawEnemy) return false;
  var BL = kvLast(b.team);
  for(var id in BL){ var e = BL[id], ob = teamBot(id);
    if(ob && ob.alive && ob.team !== b.team && tick - e.tick <= CONTACT_AGE*TICK_HZ && DM.hypot(e.x-b.x, e.y-b.y) < DELAY_SAFE) return false; }
  return true;
}
function flashSafeFor(b, t){
  return !bots.some(function(o){ if(o === b || !o.alive || o.team !== b.team) return false;
    var k = flashDirK(o, t); return k && BAL.flashMax*k*Math.max(0, 1 - DM.hypot(o.x-t.x, o.y-t.y)/1100) > 0.35; });   // как хлопок (damage), без увёртки и колла
}
function delayCanThrow(o){ return o.alive && o.team === "CT" && o.nades && (fireNadeCount(o.nades) > 0 || o.nades.smoke > 0 || o.nades.he > 0) && !o.nadeTask && !o._sawEnemy; }
function delayTarget(b){
  var K = b._contact;
  if(K && K.tag === "contact:hold" && tick < K.until)
    return DM.hypot(K.x-b.x, K.y-b.y) >= DELAY_SAFE ? {x:K.x, y:K.y, why:"держу "+calloutName(K.x, K.y)} : null;   // враг уже в упор — оружие
  if(!delayCanThrow(b)) return null;
  var early = tick - roundStartTick < 25*TICK_HZ, best = null, sig = (teamIntel.CT && teamIntel.CT.sig) || [];
  ["A","B"].forEach(function(k){
    var ent = GEO[k] && GEO[k].tEntry; if(!ent) return;
    var src = {}, onS = {};
    sig.forEach(function(sg){
      var hasNamed = sg.id && sg.id !== "?";
      if(!hasNamed && !(sg.type === "sound" && sg.by)) return;
      var skey = hasNamed ? sg.id : ("snd:" + Math.round(sg.x/120) + "," + Math.round(sg.y/120));
      if((sg.type === "sound" || sg.type === "spotted") && tick - sg.tick < 2.5*TICK_HZ && DM.hypot(sg.x-ent.x, sg.y-ent.y) < 700){
        src[skey] = 1;
        if(!hasNamed && (sg.count || 1) >= 2) src[skey + "#2"] = 1;
      }
      if(hasNamed && sg.type === "spotted" && tick - sg.tick < 1.5*TICK_HZ && DM.hypot(sg.x-SITES[k].x, sg.y-SITES[k].y) < 220) onS[sg.id] = 1;
    });
    if(Object.keys(src).length < (early ? 1 : 2) || Object.keys(onS).length > 1) return;
    var ok = function(o){ var d = DM.hypot(o.x-ent.x, o.y-ent.y); return d < NADE_THROW_RANGE*1.1 && d > 150; };
    if(!ok(b)) return;
    var dB = DM.hypot(b.x-ent.x, b.y-ent.y);
    if(bots.some(function(o){ return o !== b && delayCanThrow(o) && ok(o) && DM.hypot(o.x-ent.x, o.y-ent.y) < dB; })) return;   // кидает ближайший
    if(!best || dB < best.d) best = {x:ent.x, y:ent.y, d:dB, why:"вход "+k};
  });
  // (В142, v580) не только входы на сайты: T, которых команда только что видела (≤ 1,5 с) или слышала (≤ 2,5 с) где угодно в радиусе
  // броска, — кидает ближайший, кто может. У про гранаты CT рвутся рядом с T (демки Mirage, 5249 гранат CT: HE — 43 % ближе 150 px от T,
  // молотов — 75 % ближе 400 px), до планта их 9,5 за раунд; у ботов задержка была только у входов A / B — гранат CT вдвое меньше про
  if(!best){
    var fresh = sig.filter(function(sg){
      var hasNamed = sg.id && sg.id !== "?";
      if(!hasNamed && !(sg.type === "sound" && sg.by)) return false;
      return ((sg.type === "spotted" && tick - sg.tick < 1.5*TICK_HZ) || (sg.type === "sound" && tick - sg.tick < 2.5*TICK_HZ));
    }).sort(function(p, q){ return q.tick - p.tick; });
    fresh.some(function(sg){
      var dB = DM.hypot(b.x-sg.x, b.y-sg.y); if(dB < DELAY_SAFE || dB > NADE_THROW_RANGE) return false;
      if(bots.some(function(o){ return o !== b && delayCanThrow(o) && DM.hypot(o.x-sg.x, o.y-sg.y) >= DELAY_SAFE && DM.hypot(o.x-sg.x, o.y-sg.y) < dB; })) return false;
      var nN = {}, cMax = sg.count || 1;
      fresh.forEach(function(q){ if(DM.hypot(q.x-sg.x, q.y-sg.y) < DELAY_GROUP_R){ var qk = (q.id && q.id !== "?") ? q.id : ("snd:" + Math.round(q.x/120) + "," + Math.round(q.y/120)); nN[qk] = 1; cMax = Math.max(cMax, q.count || 1); } });
      best = {x:sg.x, y:sg.y, d:dB, why:calloutName(sg.x, sg.y), seen: sg.type === "spotted", n: Math.max(Object.keys(nN).length, cMax)}; return true; });
  }
  return best;
}
function ctDelayNade(b){
  if(b.team !== "CT" || !b.alive || !b.nades || b.nadeTask || b.planting || b.defusing || (bomb && bomb.state === "planted")) return;
  if(tick - (b._delayT == null ? -1e9 : b._delayT) < DELAY_GAP*TICK_HZ || !delaySafe(b)) return;
  if(!nadeRevealOk(b)) return;   // (22.11, Ж23-П4) не нашли — задержка гранатой только с толком: свои идут, срываю плант (throw)
  var t = delayTarget(b); if(!t) return;
  // (D4 §6.9) Если CT читает возможный фейк или паузу перед второй волной и врага не видели в упор, не сливаем последний смок/зажигалку на одиночный шум
  var ctH = teamTac.CT && teamTac.CT.hypMain;
  if(ctH && /^(wave1PauseWave2|fakePivot)/.test(ctH) && !t.seen && (t.n || 1) < 2){
    var ctSm = 0, ctFi = 0;
    bots.forEach(function(o){
      if(!o.alive || o.team !== b.team) return;
      if(o.nades && o.nades.smoke > 0) ctSm += o.nades.smoke;
      ctFi += fireNadeCount(o.nades);
    });
    if(ctSm <= 1 && ctFi <= 1 && (!b.nades || b.nades.he <= 0)) return;
  }
  var type = null, inSmoke = smokeCovered(t.x, t.y);
  if(inSmoke || smokeBlocks(b.x, b.y, t.x, t.y)){
    if(!contactMateFight(b, t)) return;
    if(b.nades.he > 0 && !inSmoke) type = "he";
    else if(b.nades.flash > 0 && flashSafeFor(b, t)) type = "flash";
  } else if(!fires.some(function(f){ return DM.hypot(f.x-t.x, f.y-t.y) < fireRangePx(f.type); })){
    // (v583a, Д30, владелец 18.11: «увидел — кинул подходящую гранату: заходят в Connector — молотов, в яме игроки — смок; не только HE / молотов»)
    // какая граната — жребий из тех, что есть, с весами про: гранаты CT до планта, сработавшие рядом с T (≤ 350 ед.; демки Mirage,
    // tools/motion/nade_react_pro.py): смоков 2,6 тыс., молотовов 2,6 тыс., HE 1,65 тыс.; T рядом двое и больше — у HE 61 %, у молотова 56 %, у смока
    // 48 % — для группы веса HE и молотова × (доля / 0,5). Было (v580): видели — HE, иначе молотов, смок, HE по порядку
    var WN = {smoke: 2605, molly: 2585, he: 1650}, grp = (t.n || 1) >= 2, wsum = 0, wl = [], fN = fireNadeOwned(b);
    ["smoke", "molly", "he"].forEach(function(k){ var ok = k === "molly" ? !!fN : b.nades[k] > 0; if(ok){ var w = WN[k]*(grp ? ({smoke: 0.96, molly: 1.12, he: 1.22})[k] : 1); wl.push([k === "molly" ? fN : k, w]); wsum += w; } });
    var ru = hashRand(tick*59 + b.id.charCodeAt(b.id.length-1)*23 + roundNum*3)*wsum;
    for(var wi = 0; wi < wl.length && !type; wi++){ ru -= wl[wi][1]; if(ru <= 0) type = wl[wi][0]; }
    if(!type && wl.length) type = wl[wl.length-1][0];
  }
  if(!type || !intentProposeNade(b, type, t, "задержать: "+t.why, {now:true, here:true}).ok) return;
  b._delayT = tick;
  voiceLog("CT", "dly"+b.id+Math.round(tick/64), b.id, ({molly:"молотов", inc:"зажигательная", smoke:"смок", he:"HE", flash:"флешка"})[type]+" — "+t.why);
}
// ======================= (v518a, пак владельца 09.11, п.6) РЕАКЦИЯ НА УРОН — одно место для любого состояния =======================
// Владелец (А-28): «игрок стоял на виду, получил урон, но вместо того, чтобы уйти за укрытие или кинуть гранату, просто стоял, ему кинули HE,
// и он умер»; «в постпланте … то же, только в другом состоянии». Было: «ранен» ставили только пули, а читали его три частных правила со своими
// условиями (откат T — только setup до планта, откат CT — только впереди сайтов, «засветился» — только на посту и если сам видел врага).
// Теперь: ранили (пуля, HE; огонь — выходит своим ходом, 540), а стрелка не видит и не в перестрелке (иначе это бой — 470) — уходит из-под
// линии, откуда прилетело (то, что знает живой игрок: откуда выстрел / где разорвалось), на ближайшее место своего этажа, откуда той точки не
// видно, ≤ HURT_R. Это отклонение с возвратом (detourOk / detourStart, 110): главная задача потом ставит свою точку снова (уже от нового места)
// — кроме «ставит / дефузит / бомба» (contactCritical, уровень 11). Взгляд — туда, откуда прилетело (look поста).
var HURT_R = 220, HURT_REACT = 32;   // px, тики (0,5 с — реакция) — проектные числа
function hurtReactTick(b){
  // (v560, В101, разбор владельца 11.11: «по нему стреляли, не попали — никак не отреагировал») стреляли и промахнулись — он это знает (пули
  // рядом: heardSound «hit» от стрелка, 490) — та же реакция, что на попадание: уйти из-под линии за укрытие
  var hs = typeof threatSounds === "function" ? (threatSounds(b, HURT_REACT, ["hit"])[0] || b.heardSound) : b.heardSound;
  var shotT = hs && hs.kind === "hit" && hs.team && hs.team !== b.team ? hs.tick : 0;
  // (v560, В78, разбор владельца 11.11: «реакция на смоки» — CT кинули смок по времени прямо на лёркера на T Ramp, он остался в нём и
  // перестреливался с края; v561 — перенесено сюда из 290, хозяин «опасно — уйти») смок соперника раскрылся на нём, а он не на посту (идёт по
  // маршруту, проба): тут его ждут или сейчас выйдут — назад по своему следу из дыма. На посту — смена позиции поста (smoke-react, smokeShiftOnDetonate)
  var SM = null; if(b.alive && !(b.atPost && b.post && b.post.hold)) smokes.forEach(function(s){
    if(s.team !== b.team && tick - s.born <= HURT_REACT && DM.hypot(s.x-b.x, s.y-b.y) < NADE.smoke.radius && (!SM || s.born > SM.born)) SM = s; });
  var smT = SM ? SM.born : 0;
  var evT = Math.max(b._hurtT || 0, shotT, smT); if(!b.alive || !evT || b._hurtDone === evT) return;
  var kind = evT === (b._hurtT || 0) ? "hurt" : (evT === shotT ? "miss" : "smoke"), miss = kind === "miss";
  if(tick - evT > HURT_REACT) return;
  if(b._sawEnemy || (kind === "hurt" && b._hurtSrc === "молотов") || (kind === "hurt" && b._hurtSrc === "зажигательная")) return;
  if(kind === "smoke"){
    b._hurtDone = evT;
    var tr = b._trail || [], back = null;
    for(var ti = tr.length-1; ti >= 0 && !back; ti--){ var q = tr[ti]; if(DM.hypot(q.x-SM.x, q.y-SM.y) > NADE.smoke.radius + 30) back = q; }
    if(back && taskCanSet(b, "repos:back") && intentProposeTask(b, {x:back.x, y:back.y}, {x:SM.x, y:SM.y}, true, "repos:back").ok){ taskKeep(b, tick + 3*TICK_HZ, "contact");
      logEvent(b.id+": смок соперника лёг на меня — назад из дыма"); }
    return;
  }
  if(b._hurtTry && b._hurtTry.ev === evT && tick - b._hurtTry.t < 8) return;
  var F = miss ? {x:hs.x, y:hs.y, z:hs.z} : b._hurtFrom; if(!F || contactCritical(b)) return;
  if(b._fc){
    var fcT = (b._fc.e && b._fc.e.x != null) ? b._fc.e : b._fc.lkp;
    var aFc = fcT ? DM.atan2(fcT.y - b.y, fcT.x - b.x) : b.facing;
    var aF = DM.atan2(F.y - b.y, F.x - b.x);
    var flank = aFc == null || Math.abs(DM.wrapPi(aF - aFc)) > 0.7;
    var blindWait = tick - (b._lastSawT || -1e9) > 12;
    if(!flank && !blindWait) return;
  }
  b._hurtTry = {ev: evT, t: tick};
  // (v560, В101) задача бомбы (несёт ставить) больше не запрет сама по себе: терпит ли она шаг за укрытие — решает её правило отклонения
  // (detourOk ниже, 110: ставит / дефузит / убегает от взрыва — нет; несёт на точку и время есть — да)
  var fz = F.z != null ? F.z : null, hurtT = coverThreats(b, [{x:F.x, y:F.y, z:fz}]);
  var findHurtCover = function(rLim, pTag){
    var cand = pickSpots(pTag+Math.round(b.x/30)+","+Math.round(b.y/30)+"|"+Math.round(F.x/60)+","+Math.round(F.y/60), {x:b.x, y:b.y}, COVER_CANDS, {rMax:rLim, minGap:30, hideFrom:[F].concat(hurtT.exp)})
      .filter(function(q){ var a = b.z == null ? null : navAtLevel(q.x, q.y, b.z); if(b.z != null && !a) return false; q.z = a ? a.z : b.z;
        return !spotTaken(b, q) && evalTravel(b, q).sec <= DETOUR_MAX.hurt; })
      .sort(function(p, q){ return DM.hypot(p.x-b.x, p.y-b.y) - DM.hypot(q.x-b.x, q.y-b.y); });
    return coverPick(cand, coverZ(b), hurtT);
  };
  var sp = findHurtCover(HURT_R, "hurt") || findHurtCover(380, "hurtW"); if(!sp) return;
  var sec = evalTravel(b, sp).sec;
  if(sec > DETOUR_MAX.hurt || (!taskCanSet(b, "repos:hurt") && !detourOk(b, "hurt", sec))) return;
  detourStart(b, "hurt", "repos:hurt", sec + 1.5);
  if(!intentProposeTask(b, sp, {x:F.x, y:F.y}, true, "repos:hurt").ok){ taskSetDetour(b, null); return; }
  b._hurtDone = evT;
  if(b._fc && typeof fcEnd === "function") fcEnd(b, "обстрел со стороны — уход за укрытие");
  if(b.state === "hold") leaveHold(b);
  taskKeep(b, 0, "contact"); taskSetProbeLock(b, 0);
  if(DLOG && DLOG.on) dlog(b, "укрытие", (miss ? "обстрел" : "ранен ("+b._hurtSrc+")")+" с "+calloutName(F.x, F.y)+" → уход за укрытие", "_dlogK");
  logEvent(b.id+": "+(miss ? "по мне стреляют" : "ранен ("+b._hurtSrc+")")+" — ухожу из-под линии "+calloutName(F.x, F.y)+" за укрытие");
}
function teamBrains(){
  if(roundState !== "live" || !teamTac.T) return;
  bombTick();
  if(roundState !== "live") return; // дефуз мог только что закончить раунд
  routeTick();
  bots.forEach(function(b){ hurtReactTick(b); contactTick(b); });   // сначала уход от обстрела, затем контакт — без двойной записи в тик
  bots.forEach(function(b){ ctDelayNade(b); });   // (v419) задержать гранатой — после реакции на контакт (знает, держит ли угол)
  if(tick % 8 === 2) bots.forEach(function(b){ if(b.alive) lowHpBack(b); });
  if(tick % 8 === 4) bots.forEach(function(b){ if(b.alive) finishPush(b); });
  endgameBrain();
  lineupTick(); var smRestores = smokeEdgeTick(); smokeLineTick(); fireSmokeTick();
  var prevPhT = teamTac.T ? teamTac.T.phase : null;
  tBrain(); ctBrain();
  if(teamTac.T && teamTac.T.phase !== prevPhT && teamTac.T.phase === "execute") lineupTick();
  smokeEdgeRestore(smRestores);
  weaponPickupTick(); itemPickupTick();
  bots.forEach(function(b){ if(b.alive && b._heardReload) reloadPeek(b); });
  if(tick % 4 === 0) bots.forEach(function(b){ if(b.alive) assistPeek(b); });
  smokeFadeTick(); awpSmokeTick(); bombPassTick();
}


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function contactSetContact(bot, value){ return bot._contact = value; }
function contactRoundReset(b){ b._hurtDone = 0; b._hurtTry = null; contactSetContact(b, null); }
