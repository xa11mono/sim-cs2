// [хозяева: movePath, movePathDo, movePathIdx, movePlace, moveRunWhy, moveSetFireExit, moveSetFireExitFire, moveSetStopWhy, moveSetX, moveSetY, moveSpeed, moveSpeedTick, moveWalk, moveWalkTick, moveWalkWhy] ======================= (v522) РЕЖИМ ДВИЖЕНИЯ — одно место: шагом / бегом / стоять =======================
// Раньше эти решения были размазаны по stepTick одним условием из полутора десятков причин и цепочкой отмен после него.
// Логика перенесена сюда БЕЗ изменений (тот же порядок проверок, отпечаток бит в бит) — но теперь у решения есть причина:
//   bot._walkWhy — почему идёт шагом (null — не шагом), bot._runWhy — какая отмена сняла шаг (null — не снимала),
//   bot._stopWhy — почему целевая скорость 0 или урезана (null — обычный ход).
// ПРАВИЛО: новая причина идти шагом / бежать / стоять добавляется строкой СЮДА (moveWalkWhy / moveRunWhy / moveSpeedTick),
// на своё место по порядку, а не отдельной проверкой в другом файле. Порядок причин — пока как сложился исторически
// (первая подходящая); замена на таблицу важности — следующий шаг (00_PLAN.md), он уже меняет игру.
// Вне этого файла скорость ещё задают: перестрелка (fightCycleTick / fightStrafe, 470 — после неё stepTick ставит скорость
// фазы _fc), лестница (ladderTick, levels), стрейф на посту, торможение в повороте (cornerSlow) и «жду у огня» (fireWait) — в
// ветке движения stepTick. Они — физика шага, а не решение «как идти»; сюда переносить вместе с таблицей важности.
var MOVE = {run: 0, burn: null, wish: 0, brake: false};   // выход moveSpeedTick: скорость бега после поправок и огонь под ботом (нужны stepTick дальше)

// почему бот идёт шагом (первая подходящая причина; null — не шагом)
// (15.11, перестройка, фаза 3 — канал хода, шаг 1) ход бота — шагом / бегом walking, скорость curSpeed, путь path — пишут только файлы
// хода 535, 540, 370 (уровни, лестницы, огонь); остальные — через интерфейс: movePath(b, путь, причина), moveSpeed(b, скорость, причина),
// moveWalk(b, шагом?, причина) — место (task), бомба (bomb), роумер (fov, weapons-bots), ослеплён (sound), бой (470 стрейф, 510), сброс (round, paths),
// разминка (warmup), повтор (replay), песочница (sandbox), демо (demo). Причина — b._moveWhy.
// (17.11, перестройка, фаза 3 шаг 3) «подождать флешку перед выходом» — причина стоять у хода; механики (размен 190, ранний выход CT 320,
// просьба о флешке 365, флешка под пик 380, своя флешка 410, сейв 180) не пишут _waitPopUntil / _waitPopKey, а просят moveWaitPop
// (Р3.2 ход ш.2, 26.11) сдвинуть бота на точку (бой: шаг стрейфа, отход за укрытие) — позицию пишет ход, не бой. vis — и видимую (x, y)
// сразу. Порядок записей — прежний (baseX, baseY, затем x, y)
function movePlace(b, x, y, vis){ b.baseX = x; b.baseY = y; if(vis){ moveSetX(b, x); moveSetY(b, y); } }
function moveWaitPop(b, until, key, why){
  if(typeof intentConstraintSet === "function") intentConstraintSet(b, "waitPop", until, key !== undefined ? { key: key } : null);
  if(key !== undefined) b._waitPopKey = key;
  b._moveWhy = why;
}
function movePathDo(b, p, why, idx){
  if(DLOG && DLOG.on) moveTrace(b, p, why);
  b.path = p; b._moveWhy = why; if(idx !== undefined) b.pathIdx = idx;
}
// (Р3.2 ход ш.2) idx — и номер точки пути (было: movePath(…); b.pathIdx = 0 у вызывающих). Порядок записей прежний: путь, причина, номер
function movePath(b, p, why, idx){
  if(typeof intentProposeMove === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentProposeMove(b, p, why, idx);
  }
  if(b && typeof intentShadowRecord === "function" && INTENT_MODE === "shadow"){
    intentShadowRecord(b, "move", String(why || "path"), (b._task && b._task.lv) ? b._task.lv : 2, "legacy:movePath", true, why);
  }
  return movePathDo(b, p, why, idx);
}
// (Р3.3, 27.11) след хода у хозяина: заявка (кто ставит путь и почему), исполнение (путь из N точек / снят), перезапись (чей путь заменён).
// Только при включённом следе и только смена причины или пути; игру не меняет (DLOG вне состояния)
function moveTrace(b, p, why){
  var B = dlogBot(b), was = B.mvPrev, n = p ? p.length : 0;
  if(was && was.why === why && was.n === n) return;
  dlog(b, "ход", (why || "—") + ": " + (n ? "путь " + n + " т." : "путь снят") + (was && was.why !== why ? " (вместо: " + (was.why || "—") + ")" : ""), "_dlogM",
    {why: why || null, points: n, replaced: was ? was.why || null : null});
  B.mvPrev = {why: why, n: n};
}
function movePathIdx(b, i){ b.pathIdx = i; }   // номер точки прежнего пути (путь не меняется)
function moveSpeed(b, v, why){ b.curSpeed = v; if(arguments.length > 2) b._moveWhy = why; }
function moveWalk(b, w, why){ b.walking = w; b._moveWhy = why; }
function moveWalkWhy(bot){
  if(bot._pie && bot._pie.slice && tick - bot._pie.t < 16 && !bot.holding && !bot._sawEnemy && !(bot.post && taskProp(bot.post.tag, "reposMove"))) return "режет угол";
  // "тихий шаг" (план §3): осторожен, если подозревает, что враг рядом —
  // либо только что видел (lastIntel), либо услышал шаги (heardSound) —
  // но сам сейчас его не видит и не держит угол в открытую (holding
  // уже означает "готов стрелять", там скорость и так 0). bot._sawEnemy
  // тут — с прошлого тика (resolveEngagements считается в конце stepTick),
  // отставание на один тик не критично для решения "идти тише".
  if(bot.holding || bot._sawEnemy || (typeof intentConstraintHas === "function" && intentConstraintHas(bot, "stopPlant")) || tradeGoing(bot)) return null;
  // уход с засвеченного угла после фрага — бегом, а не шифтом (позиция и так известна)
  if(bot.post && taskProp(bot.post.tag, "reposMove") && taskKeepUntil(bot, "repos") > tick) return null;
  // (v438, док 27.10) свежая инфа / звук — шагом, только если этот враг сам может услышать мой бег (≤ 1,5 слышимости бега — проектное
  // число: враг мог подойти). Было — любой звук: выстрелы за 2000 px давали 6 с шифта по всей карте
  // (22.11, Ж17, владелец: «после убийства игроки шифтят, смысла нет»; прогон v583n Mirage: после убийства шагом 24 % времени, главные
  // причины — «видел / слышал врага рядом» про того, кого только что убил) враг из инфы / звука убит (киллфид знают все) или в том месте
  // только труп (220 knowCorpseOnly: убили, после — тихо, живых по знанию нет) — не повод идти тихо. Другие враги рядом — свои причины ниже
  var deadSrc = function(id, p){ if(id){ var o = teamBot(id); if(o && !o.alive) return true; } return !!(p && knowCorpseOnly(bot.team, p)); };
  if(bot.lastIntel && tick - bot.lastIntel.tick < CAUTION_TICKS && DM.hypot(bot.lastIntel.x-bot.baseX, bot.lastIntel.y-bot.baseY) <= 1.5*STEP_HEAR_R() && !deadSrc(bot.lastIntel.id, bot.lastIntel)) return "видел врага рядом";
  if(bot.heardSound && !hearIsNadeObj(bot.heardSound) && tick - bot.heardSound.tick < SOUND_CAUTION_TICKS && DM.hypot(bot.heardSound.x-bot.baseX, bot.heardSound.y-bot.baseY) <= 1.5*STEP_HEAR_R() && !deadSrc(bot.heardSound.src, bot.heardSound)) return "слышал врага рядом";
  // роумер подходит к точке чека тихо (v560, В104: только пока он роумит — без задачи, как в stepTick → updateRoamer; было — и на чужой
  // задаче по старой точке чека: ротирующий шёл шагом «роумер у точки чека»)
  var canHear = typeof canEnemyHearMeHere === "function" ? canEnemyHearMeHere(bot) : true;
  if(isRoamer(bot) && !bot.post && !bot.roamChecking && bot.roamTarget && bot.state === "patrol" && canHear &&
     DM.hypot(bot.roamTarget.x-bot.baseX, bot.roamTarget.y-bot.baseY) < ROAM_QUIET_RADIUS) return "роумер у точки чека";
  if(bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "flankTask")){ var fp = bot.post, fl = fp.look, hr = 1.5*STEP_HEAR_R();
    if(DM.hypot(fp.x-bot.baseX, fp.y-bot.baseY) <= hr || (fl && DM.hypot(fl.x-bot.baseX, fl.y-bot.baseY) <= hr)) return "фланг"; }
  if(bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "gatherTask") && bomb && bomb.retake && bomb.retake.apDist){ var AD = bomb.retake.apDist, me = AD[bot.id];
    if(me != null && Object.keys(AD).some(function(id){ return id !== bot.id && AD[id] - me > RT_GAP/PX_UNITS; })) return "ретейк — свой отстаёт, иду шагом"; }
  if(canHear && bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "gatherTask") && DM.hypot(bot.post.x-bot.baseX, bot.post.y-bot.baseY) < 500) return "сбор на ретейк — последние метры";
  if(canHear && bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "probeTask") && DM.hypot(bot.post.x-bot.baseX, bot.post.y-bot.baseY) < 420) return "проба — последние метры";
  if(canHear && bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "shiftTask") && DM.hypot(bot.post.x-bot.baseX, bot.post.y-bot.baseY) < 450) return "перестановка — последние метры";
  // клатч T с бомбой: без инфы — на шифте (не палится бегом); бежит,
  // только если время поджимает или все CT известны и далеко
  if(bot.team === "T" && bomb && bomb.state === "carried" && bomb.carrier === bot && aliveCount("T") === 1 && soloMayWalk(bot)) return "клатч с бомбой";
  if(canHear && bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "cautiousEnd") &&
     DM.hypot(bot.post.x-bot.baseX, bot.post.y-bot.baseY) < 350) return "ретейк / ротация / дефуз — последние метры";
  // лёркер ходит тихо, только если кто-то из врагов может его услышать
  if(canHear && bot.tRole === "lurker" && !(teamTac.T && teamTac.T.tac && teamTac.T.tac.style === "rush") && !(bomb && bomb.state === "planted") && bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "lurkTask") && bot.post.tag !== "lurkStage"+(teamTac.T && teamTac.T.site==="A"?"B":"A")) return "лёркер";
  if(dangerWalk(bot)) return "опасное место";
  // (v323, М39) к дефузу близко — подходит шифтом, чтобы не выдать себя, если время есть (defuseWalk)
  if(defuseWalk(bot)) return "подход к дефузу";
  // добивание последнего — не бегом в открытую: последние метры тихим шагом
  if(canHear && bot.post && bot.state === "patrol" && taskProp(bot.post.tag, "endhuntTask") && DM.hypot(bot.post.x-bot.baseX, bot.post.y-bot.baseY) < 350) return "охота на последнего — последние метры";
  return null;
}
// почему шаг отменён — бегом (первая подходящая причина; зовётся, только когда moveWalkWhy сказал «шагом»)
function moveRunWhy(bot){
  // (v257, К3) врагов живых нет (видно по табло) — шагом идти не от кого
  if(aliveCount(bot.team === "CT" ? "T" : "CT") === 0) return "врагов не осталось";
  // (v583a, Д26) уходит из-под линии раненым — бегом: шаг «видел / слышал врага рядом» держал его на линии (прогон 274: 30 из 149 погибших так)
  if(bot.post && !bot.atPost && taskProp(bot.post.tag, "escape")) return "ухожу из-под линии — бегом";
  // (v299, И43, владелец 14.10: T0 стрелялся на A, лёркер T4 шёл к бою на шифте) тиммейт рядом уже в перестрелке (видит врага ≥ 0,3 с,
  // как у дабл-пика, или стрелял / по нему стреляли за 2 с) в 900 px от меня, а моя точка — не дальше 600 px от него: иду к бою — бегом, тишина уже ничего не даёт
  if(bot.post && !taskProp(bot.post.tag, "bombSpot") && bots.some(function(m){ return m !== bot && m.alive && m.team === bot.team &&
       ((m._sawEnemy && (m.contactStreak||0) >= 20) || tick - (m.lastShotTick||-1e9) < 2*TICK_HZ || tick - (m._shotAtT||-1e9) < 2*TICK_HZ) && DM.hypot(m.x-bot.baseX, m.y-bot.baseY) < 900 && DM.hypot(m.x-bot.post.x, m.y-bot.post.y) < 600; })) return "свой рядом уже в бою";
  // (v257, К3) ретейк: шагом — только если шагом успевает дойти до бомбы и дефузнуть (та же мерка, что у ниндзя-дефуза)
  if(bot.team === "CT" && bomb && bomb.state === "planted" && bot.post && taskProp(bot.post.tag, "retakeMove")){
    var BK = bombKnownFor(bot);   // (изоляция) по знанию CT
    if(!BK || bombTimeLeftTicks()/TICK_HZ <= evalTravel(bot, BK, {mode: "walk", path: true, targetZ: BK.z, padSec: (bot.kit ? 5 : 10) + 1.5}).sec) return "на шифте не успеть к дефузу";
  }
  // постплент T: срочный подход к бомбе без Shift, если звучит/передан дефуз или последний/дальний T ещё не вышел на дистанцию контроля (не принуждая идти бегом, когда уже на месте и тишина)
  if(bot.team === "T" && bomb && bomb.state === "planted" && bot.post && !taskProp(bot.post.tag, "saveTask")){
    var defKnown = typeof tDefuseKnow === "function" && tDefuseKnow([bot]).on;
    if(defKnown || taskProp(bot.post.tag, "fireCommit")) return "сбить дефуз — бегом";
    var BKt = bombKnownFor(bot);
    if(BKt && aliveCount("T") === 1 && DM.hypot(bot.baseX - BKt.x, bot.baseY - BKt.y) > 420 && typeof bombSightLen === "function"){
      var sLen = bombSightLen(bot, BKt), walkSp = Math.max(1, SPEED * WALK_SPEED_FRAC * weaponSpeedMul(bot));
      if(sLen / walkSp > DEFUSE_KIT_TICKS / TICK_HZ - 0.5) return "контроль бомбы — шифтом не успеть к дефузу";
    }
  }
  // (v438, док владельца 27.10: NiKo за 3,5 с до взрыва шёл шифтом и погиб от бомбы) в зоне смертельного взрыва (урон ≥ HP, BOMB_DMG) —
  // шагом, только если шагом успевает выйти из неё до взрыва (+1 с — проектное число); иначе бегом. Любая сторона, любая задача
  var BKd = bomb && bomb.state === "planted" ? bombKnownFor(bot) : null;   // (изоляция) T — своя бомба, CT — по знанию
  if(BKd && bombDamageAt(bot.baseX, bot.baseY, BKd) >= bot.hp){
    var rKill = BOMB_DMG.sigma*Math.sqrt(2*DM.log(BOMB_DMG.max/Math.max(1, bot.hp))), dOut = Math.max(0, rKill - bombPathLen(bot.baseX, bot.baseY, BKd));
    if(bombTimeLeftTicks()/TICK_HZ <= evalTravel(bot, {x: bot.baseX + dOut, y: bot.baseY, z: bot.z}, {mode: "walk", path: false, padSec: 1}).sec) return "на шифте не выйти из взрыва";
  }
  return null;
}
// шагом или бегом — одно место записи bot.walking
function moveWalkTick(bot){
  var w = moveWalkWhy(bot), r = null;
  if(bot.nadeTask && bot.nadeTask.runPh === "go"){   // (разбег гранаты) шаг или бег — как у эталона про (throw)
    if(bot.nadeTask.runWalk) w = "разбег гранаты на шифте"; else { w = null; r = "разбег гранаты бегом"; } }
  if(w){ var rr = moveRunWhy(bot); if(rr){ r = rr; w = null; } }
  // (v544, владелец 10.11: «в песочнице указывать, как идти — на шифте или нет») ход, заданный владельцем в песочнице, — главнее всех причин
  if(SANDBOX.on && bot._sbWalk === "walk"){ w = "песочница: на шифте (задал владелец)"; r = null; }
  else if(SANDBOX.on && bot._sbWalk === "run"){ w = null; r = "песочница: бегом (задал владелец)"; }
  bot.walking = !!w; bot._walkWhy = w; bot._runWhy = r;
}
// целевая скорость этого тика: стоять / идти / выбегать из огня / тормозить; заодно разгон к ней. Возвращает ничего;
// MOVE.run — скорость хода после поправок, MOVE.burn — огонь под ботом
// (Р3.2 ход ш.2, 26.11) таблица писателей скорости «стоп»: кто останавливает ноги и почему — в прежнем порядке (первая подошедшая строка;
// была цепочка if / else в moveSpeedTick). Условия — без побочных эффектов; waitPop считает moveSpeedTick
var MOVE_STOP = [
  {why: "ждёт флешку своего",     when: function(bot, waitPop){ return waitPop; }},
  {why: "держит угол",            when: function(bot){ return bot.holding && !(bot.post && !bot.atPost && taskProp(bot.post.tag, "escape")); }},
  {why: "роумер проверяет точку", when: function(bot){ return bot.roamChecking; }},
  {why: "на посту",               when: function(bot){ return bot.atPost; }},
  {why: "ставит бомбу",           when: function(bot){ return bot.planting; }},
  {why: "дефузит",                when: function(bot){ return bot.defusing; }},
  {why: "бросает гранату",        when: function(bot){ return tick < (bot.throwUntil||0) && !(!bot.nadeTask && bot._sawEnemy && tick - (bot._nadeT || -999) >= 3); }},
  {why: "стреляет по врагу",      when: function(bot){ return bot.state === "engage" && bot._sawEnemy; }},
  {why: "перезаряжается",         when: function(bot){ return !!bot._reloading && bot.post && /^(contact:swing|tradeR|clear|probe|retakeEntry|rushFollow)/.test(String(bot.post.tag||"")) && !taskProp(bot.post.tag, "escape"); }},
  {why: "ждёт подбора лайнапа",   when: function(bot){ return bot.nadeTask?.waitForAim===tick && taskCanSet(bot,"lineup"); }}
];
function moveSpeedTick(bot, runSpeed, BRAKE_RADIUS, maxDelta){
  var why = null;
  // ждёт хлопка флешки тиммейта (поп на убийцу / ретейк / запрос флешки) — не выбегает раньше неё;
  // если исполнитель отменил задачу / погиб и в воздухе нет этой флешки — ждать некого (снимаем стоп)
  var gWaitT = bot.team === "T" && teamTac.T && teamTac.T.phase === "execute" && GEO[teamTac.T.site] && GEO[teamTac.T.site].tEntry;
  var waitPopFar = !!(gWaitT && bot._waitPopKey && /^pop:/.test(bot._waitPopKey) && DM.hypot(bot.baseX - gWaitT.x, bot.baseY - gWaitT.y) > UTIL_AT_ENTRY);
  var waitPopLive = true;
  var wpU = typeof intentConstraintUntil === "function" ? intentConstraintUntil(bot, "waitPop") : 0;
  if(!waitPopFar && wpU > tick && nadeFlags[bot._waitPopKey] === undefined && !bot._sawEnemy && bot._waitPopKey && /^pop:/.test(bot._waitPopKey)){
    var popWhy = bot._waitPopKey.slice(4);
    var inAirPop = nadesInAir.some(function(n){ return n && n.team === bot.team && n.type === "flash" && n.why === popWhy; });
    var inTaskPop = inAirPop || bots.some(function(o){
      return o.alive && o.team === bot.team && (
        (o.nadeTask && o.nadeTask.type === "flash" && o.nadeTask.why === popWhy) ||
        (o.nadeQueue && o.nadeQueue.some(function(q){ return q && q.type === "flash" && q.why === popWhy; }))
      );
    });
    if(!inTaskPop){
      waitPopLive = false;
      moveWaitPop(bot, 0, null, "flash-gone");
    }
  }
  var waitPop = (waitPopLive && !waitPopFar && (typeof intentConstraintHas === "function" && intentConstraintHas(bot, "waitPop")) && nadeFlags[bot._waitPopKey] === undefined && !bot._sawEnemy) || (typeof intentConstraintHas === "function" && intentConstraintHas(bot, "prePeekWait") && !bot._sawEnemy);
  if(bot._pie && bot._pie.slice && tick - bot._pie.t < 16 && !bot._sawEnemy) runSpeed *= 0.75; // режет угол
  var targetSpeed = runSpeed;
  // (v583a, Д26, прогон 274: раненый CT с задачей «уйти из-под линии» погиб, стоя «держу угол», в 68 из 149 случаев — снова увидел врага, режим
  // боя «держать» останавливал ноги на линии) уходит из-под линии — «держит угол» не останавливает, пока не дошёл до укрытия
  for(var si = 0; si < MOVE_STOP.length; si++) if(MOVE_STOP[si].when(bot, waitPop)){ targetSpeed = 0; why = MOVE_STOP[si].why; break; }
  // (v375, владелец: «в 4 раунде все по одному выходили из T Ramp и умирали») демки Mirage: первый T, входящий на сайт (≤ 250
  // от него), один (своих ближе 500 нет) в 13 % раундов у про и в 29 % у ботов; второй входит через 2,0 с у про и 3,0 с у ботов.
  // Перед входом на сайт один — ждёт напарника на размен до ENTRY_WAIT (2 с — медиана про), потом идёт; лёркер и бой — без ожидания
  var stS = bot.team === "T" && bomb.state !== "planted" && teamTac.T && SITES[teamTac.T.site];
  if(stS && targetSpeed > 0 && bot.tRole !== "lurker" && !bot._sawEnemy && bot.post && DM.hypot(bot.post.x-stS.x, bot.post.y-stS.y) < 250){
    var dS0 = DM.hypot(bot.baseX-stS.x, bot.baseY-stS.y), alone = !bots.some(function(o){ return o !== bot && o.alive && o.team === "T" && DM.hypot(o.x-bot.x, o.y-bot.y) < 500; });
    var anyMate = bots.some(function(o){ return o !== bot && o.alive && o.team === "T" && o.tRole !== "lurker"; });
    if(dS0 > 250 && dS0 < 340 && alone && anyMate){ if(!bot._entryWait || bot._entryWait.round !== roundNum) bot._entryWait = {t:tick, round:roundNum};
      if(tick - bot._entryWait.t < ENTRY_WAIT){ targetSpeed = 0; why = "ждёт напарника перед входом на сайт"; if(!bot._entryWait.log){ bot._entryWait.log = true; logEvent(bot.id+": перед входом на сайт — жду напарника на размен"); } } }
    else if(!alone) bot._entryWait = null;
  }
  // стоит в огне — выбегает из него прямо сейчас, что бы ни делал
  var burn = inFire(bot.baseX, bot.baseY, bot.z);
  if(burn && !fireCommit(bot)){
    // Из огня бот ВЫХОДИТ обычным бегом по пути к ближайшему краю (раньше его
    // каждый тик сдвигало наружу напрямую — выглядело как отбрасывание).
    bombActAbort(bot, "огонь", "молотов, не доживёт");   // (Р3.2 ход ш.2) плант / дефуз прерывает хозяин бомбы, не ход
    taskSetAtPost(bot, false);
    bot._burning = true;
    if(!bot._fireExit || inFire(bot._fireExit.x, bot._fireExit.y, bot.z) || bot._fireExitFire !== burn){
      var best = null, bd = Infinity;
      var fwdDir = (bot.path && bot.pathIdx < bot.path.length) ? {x: bot.path[bot.pathIdx][0], y: bot.path[bot.pathIdx][1]} : bot.post;
      for(var ai=0; ai<12; ai++){
        var aa = ai*Math.PI/6, rr = fireRangePx(burn.type) + 28;
        var qx = burn.x + DM.cos(aa)*rr, qy = burn.y + DM.sin(aa)*rr;
        if(insideSolidWall(qx, qy) || crossesWall(bot.baseX, bot.baseY, qx, qy)) continue;
        var dq = DM.hypot(qx-bot.baseX, qy-bot.baseY);
        // ближе всего — и заметно предпочитаем край в сторону пути/поста, чтобы не разворачиваться посреди пламени
        if(fwdDir) dq += DM.hypot(qx-fwdDir.x, qy-fwdDir.y)*(0.25);
        if(dq < bd){ bd = dq; best = {x:qx, y:qy}; }
      }
      moveSetFireExit(bot, best); moveSetFireExitFire(bot, burn);
      if(best) movePath(bot, [[best.x, best.y, bot.z]], "fire-exit", 0);
    }
    // (v151) раньше путь наружу перебивали пост/бой каждый тик, а держащий угол
    // вообще не двигался — стоял в огне. Теперь, пока горит, путь только наружу
    if(bot._fireExit){
      intentReleaseFight(bot, "holdOff", "fire");
      var fw = bot.path && bot.path[bot.path.length-1];
      if(!fw || DM.hypot(fw[0]-bot._fireExit.x, fw[1]-bot._fireExit.y) > 4) movePath(bot, [[bot._fireExit.x, bot._fireExit.y, bot.z]], "fire-exit", 0);
      bot.walking = false; placeStance(bot, false, "fire-run");   // из огня — бегом, не шифтом
    }
    targetSpeed = SPEED * weaponSpeedMul(bot); why = "выбегает из огня";
  } else {
    bot._burning = false; if(bot._fireExit){ moveSetFireExit(bot, null); moveSetFireExitFire(bot, null); }
    if(burn && targetSpeed > 0) targetSpeed = SPEED * weaponSpeedMul(bot);   // (v263, Б2) идёт по делу через огонь — бегом, не шифтом
  }
  // (v263, Б2) в огне — без торможения у конца пути: точка выхода всего в 28 px за краем, и бот, тормозя к ней, полз по
  // огню в 3–5 раз медленнее бега (на 3 матчах v262 почти все случаи «в огне > 1 с» — это он)
  // (физика гранат: разбег) бросок с разбега — без торможения: в точке броска скорость полная, как у про (throw: runupTick)
  if(targetSpeed>0 && !bot.holding && bot.path.length && !burn && !(bot.nadeTask && bot.nadeTask.runPh === "go") && !bot._climb){
    var finalWp = bot.path[bot.path.length-1];
    var dFinal = DM.hypot(finalWp[0]-bot.baseX, finalWp[1]-bot.baseY);
    if(dFinal < BRAKE_RADIUS && navSameFloorZ(bot.z, finalWp[2], FLOOR_TIER_Z)){
      var remLen = 0, rx = bot.baseX, ry = bot.baseY, rz = bot.z, hasJumpStep = false;
      for(var ri = bot.pathIdx; ri < bot.path.length && remLen < BRAKE_RADIUS; ri++){
        var wp = bot.path[ri];
        if(!navSameFloorZ(rz, wp[2], STEP_UP_Z)){ hasJumpStep = true; break; }
        remLen += DM.hypot(wp[0] - rx, wp[1] - ry);
        rx = wp[0]; ry = wp[1];
        if(wp[2] != null) rz = wp[2];
      }
      if(!hasJumpStep && remLen < BRAKE_RADIUS){
        targetSpeed = runSpeed * Math.max(0.35, remLen/BRAKE_RADIUS);
        why = "тормозит у конца пути";
      }
    }
    if(bot._task && taskProp(bot._task.tag, "lineupTask") && dFinal <= 24 && navSameFloorZ(bot.z, finalWp[2], FLOOR_TIER_Z)){
      targetSpeed = Math.min(targetSpeed, Math.max(8, dFinal * TICK_HZ * 0.45));
      why = "доводка на точку лайнапа";
    }
  }
  // ослеплён: либо шаг назад за угол (путь уже задан в onBlind), либо стоп
  if(bot._blind && tick < bot._blind.until && !burn){
    targetSpeed = bot._blind.back ? runSpeed*0.55 : 0; why = bot._blind.back ? "ослеплён — шаг назад" : "ослеплён — стоит";
    if(!bot._blind.back) placeStance(bot, true, "blind");
  } else if(bot._blind && tick >= bot._blind.until){ soundSetBlind(bot, null); }
  if(bot._boost){ targetSpeed = 0; bot.curSpeed = 0; why = "подсадка"; }   // (v575, В144) подсадка — оба стоят (tick, jumpCheckTick)
  // (v575, В144) в воздухе — не разгоняется; ход гаснет к доле про к приземлению (поворот A / D в воздухе у про стоит скорости, RUN_JUMP.keep, 540)
  if(bot._jc && bot._jc.run && !bot._pmotion){ var jq = Math.min(1, (tick - bot._jc.t)/(RUN_JUMP.air*TICK_HZ)); bot.curSpeed = bot._jc.v0*(1 - (1 - bot._jc.kt)*jq); targetSpeed = bot.curSpeed; why = "в прыжке"; }
  if(!bot._jc && !bot._climb && !(bot.nadeTask && bot.nadeTask.runPh === "go")){
    var oldWorldSpeed = bot.curSpeed*PX_UNITS, wishWorldSpeed = targetSpeed*PX_UNITS;
    var propel = wishWorldSpeed > 0 && oldWorldSpeed <= wishWorldSpeed;
    var resultSpeed = globalThis.playerHorizontalVelocity(oldWorldSpeed,0,propel?1:0,0,wishWorldSpeed,true,bot.crouching,TICK_MS/1000)[0];
    bot.curSpeed = (propel ? resultSpeed : Math.max(wishWorldSpeed,resultSpeed))/PX_UNITS;
  } else if(bot.curSpeed < targetSpeed) bot.curSpeed = Math.min(targetSpeed, bot.curSpeed+maxDelta);
  else if(bot.curSpeed > targetSpeed) bot.curSpeed = Math.max(targetSpeed, bot.curSpeed-maxDelta);
  moveSetStopWhy(bot, why); MOVE.run = runSpeed; MOVE.burn = burn;
  MOVE.wish = targetSpeed;
  MOVE.brake = !!why;
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function moveSetFireExit(bot, value){ return bot._fireExit = value; }
function moveSetFireExitFire(bot, value){ return bot._fireExitFire = value; }
function moveSetDetourTry(bot, value){ return bot._detourTry = value; }
function moveSetStopWhy(bot, value){ return bot._stopWhy = value; }
function moveSetX(bot, value){ if(typeof value !== "number" || !isFinite(value)) return bot.x; return bot.x = value; }
function moveSetY(bot, value){ if(typeof value !== "number" || !isFinite(value)) return bot.y; return bot.y = value; }

function canWalkStepUp(bot, tx, ty, tz){
  var geom = typeof m3 === "function" ? m3() : null, trace = typeof nadeTraceFn === "function" ? nadeTraceFn() : null;
  if(!geom || !trace) return false;
  var start = physicalMotionStart(bot, geom, trace);
  if(!start || !start.onGround) return false;
  var tgtZ = tz != null && typeof m3FloorNearNav === "function" ? m3FloorNearNav(geom, tx, ty, tz) : (tz != null ? tz : start.z);
  if(tgtZ - start.z <= STEP_UP_Z) return true;
  var at = m3Game(geom, tx, ty), d0 = DM.hypot(at[0] - start.x, at[1] - start.y);
  if(d0 < 1e-3) return tgtZ - start.z <= STEP_UP_Z;
  var speed = SPEED * (typeof weaponSpeedMul === "function" ? weaponSpeedMul(bot) : 1) * PX_UNITS;
  if(bot.crouching) speed = Math.min(speed, 85);
  var st = start;
  for(var i = 0; i < 16; i++){
    var dx = at[0] - st.x, dy = at[1] - st.y, dd = DM.hypot(dx, dy);
    if(dd < 1e-3) break;
    st = globalThis.playerMotionTick(st, {x: dx/dd, y: dy/dd, speed: speed, crouch: !!bot.crouching, jump: false}, trace, NADE_P);
    if(!st.onGround) return false;
    var dNow = DM.hypot(at[0] - st.x, at[1] - st.y);
    if(st.z >= tgtZ - STEP_UP_Z || (dNow <= 18 && st.z >= tgtZ - 8)) return true;
  }
  var dEnd = DM.hypot(at[0] - st.x, at[1] - st.y);
  return st.onGround && (st.z - start.z >= 10) && (d0 - dEnd >= 8);
}

// Если короткий отрезок перекрыт, выбираем новую точку для ввода. Положение
// остаётся собственностью физического шага, точка не переносит бота.
function recoverPhysicalRoute(bot){
  var path=bot.path, idx=bot.pathIdx;
  while(idx < path.length && path[idx][3] === "detour") idx++;
  var target=path[idx];
  var origin=bot._pmotion;
  if(!target || !origin) return false;
  if(!origin.onGround && (origin.airStuck || 0) < 6) return false;
  var prevTry=bot._detourTry, sameSpot=prevTry && tick - prevTry.t < 240 && DM.hypot(bot.baseX - prevTry.x, bot.baseY - prevTry.y) < 20 && navSameFloorZ(bot.z, prevTry.z);
  if(sameSpot && prevTry.n >= (origin.onGround ? 2 : 4)) return false;
  var x=bot.baseX,y=bot.baseY,z=bot.z, heading=DM.atan2(target[1]-y,target[0]-x);
  var geom=m3(), trace=nadeTraceFn(), bodies=physicalPlayerNeighbors(geom,x,y,bot,true);
  // Точка пути может остаться на верхней стороне уступа после того, как
  // корпус пришёл на соседнюю опору. Проверяем физический прыжок с этой опоры.
  var tgtZRec = target[2] != null && typeof m3FloorNearNav === "function" ? m3FloorNearNav(geom, target[0], target[1], target[2]) : target[2];
  var rise = tgtZRec != null ? (tgtZRec - z) : 0;
  if(!(bot.nadeTask && bot.nadeTask.runPh === "go") && !bot.planting && !bot.defusing && rise>STEP_UP_Z && rise<=JUMP_UP &&
     !canWalkStepUp(bot, target[0], target[1], tgtZRec) &&
     (!inFire(target[0],target[1],tgtZRec) || fireCommit(bot))){
    var upper=navAt(target[0],target[1],tgtZRec);
    var climb={t0:tick,from:{x:x,y:y,z:z},to:{x:target[0],y:target[1],z:tgtZRec,area:upper?.id},jump:true,a0:bot.facing,fromIdx:idx};
    startPhysicalClimb(bot,climb);
    if(climb.physical){
      navSetClimb(bot,climb);
      moveSetDetourTry(bot,null);
      movePath(bot,path,"physical-step-up",idx);
      return true;
    }
  }
  var candidate=null, candidateOnward=null, best=Infinity, reconnect=false;
  var speed=SPEED*weaponSpeedMul(bot)*PX_UNITS*(bot.walking ? WALK_SPEED_FRAC : 1);
  if(bot.crouching) speed=Math.min(speed,85);
  var simSteps=bot.walking ? Math.min(36, Math.ceil(18 / WALK_SPEED_FRAC)) : 18;
  var angles=[];
  for(var i=1;i<=7;i++) angles.push(heading+(i%2 ? 1 : -1)*Math.ceil(i/2)*Math.PI/4);
  if(!navAt(x,y,z)){
    var nearNa=navFloorNear(x,y,28,function(cand){ return Math.abs(navFloorZ(cand,x,y)-z)<=STEP_UP_Z; });
    if(nearNa){
      var cpN=navClampInto(nearNa,x,y);
      angles.unshift(DM.atan2(cpN.y-y,cpN.x-x));
    }
  }
  var last=path[path.length-1];
  var curOwnArea=navOwnArea(bot,x,y), allowDrop=(target[2]!=null && target[2] < z - STEP_UP_Z) || (last && last[2] != null && last[2] < z - STEP_UP_Z) || (sameSpot && prevTry.n >= 1) || !origin.onGround;
  var avoid=typeof botAvoidClimbs === "function" ? botAvoidClimbs(bot) : undefined;
  var crouchPass = false;
  var runAngles = function(crouchOn, spdOn){
    for(var ai=0;ai<angles.length;ai++){
      var angle=angles[ai];
      var command={x:DM.cos(angle),y:-DM.sin(angle),speed:spdOn,crouch:crouchOn,bodies:bodies};
      var predicted=origin;
      for(var t=0;t<simSteps;t++) predicted=globalThis.playerMotionTick(predicted,command,trace,NADE_P);
      if(!predicted.onGround && allowDrop){
        var fallBrake={...command,x:0,y:0,brake:true};
        for(var ex=0;ex<48 && !predicted.onGround && z-predicted.z<=160;ex++) predicted=globalThis.playerMotionTick(predicted,fallBrake,trace,NADE_P);
      }
      if(!predicted.onGround || (predicted.z - z > STEP_UP_Z) || (z - predicted.z > 160)) continue;
      var at=m3Radar(geom,predicted.x,predicted.y), px=at[0], py=at[1], pz=predicted.z;
      var area=navAt(px,py,pz);
      if(!area || DM.hypot(px-x,py-y)<NAV_STEP_TOL || stepWall(x,y,px,py,bot) ||
        Math.abs(navFloorZ(area,px,py)-pz)>STEP_UP_Z || (inFire(px,py,pz) && !fireCommit(bot))) continue;
      if(pz < z - STEP_UP_Z && origin.onGround && (!curOwnArea || (area.id !== curOwnArea.id && !navDropTo(curOwnArea, area)))) continue;
      var blocked=target[2]!=null && Math.abs(target[2]-pz)>STEP_UP_Z ||
        !navSegOnLevel(px,py,pz,target[0],target[1],target[2]) ||
        !navSegNoDrop(px,py,pz,target[0],target[1],target[2]) ||
        navPlayerWall(px,py,pz,target[0],target[1],target[2]);
      var recTry=!blocked && DM.hypot(target[0]-px,target[1]-py) < DM.hypot(target[0]-x,target[1]-y) + 8;
      var onwTry=recTry ? path.slice(idx) : buildWaypointPath(px,py,pz,last[0],last[1],last[2],bot.team,botLane(bot),bot.walking,avoid);
      if(!recTry && (!onwTry || !onwTry.length)) continue;
      var distance=DM.hypot(target[0]-px,target[1]-py)+(blocked ? 64/PX_UNITS : 0);
      if(distance<best){ best=distance; candidate=[px,py,pz,"detour"]; candidateOnward=onwTry; reconnect=recTry; crouchPass=crouchOn; }
    }
  };
  runAngles(bot.crouching, speed);
  if(!bot.crouching && (!candidate || DM.hypot(target[0]-candidate[0],target[1]-candidate[1]) >= DM.hypot(target[0]-x,target[1]-y))){
    runAngles(true, Math.min(speed, 85));
  }
  if(!candidate){
    var nextAreaBad = navAt(target[0], target[1], target[2]);
    if(curOwnArea && nextAreaBad && curOwnArea.id !== nextAreaBad.id && typeof navSetBadClimbs === "function"){
      var bcRec = bot._badClimbs || navSetBadClimbs(bot, {});
      bcRec[curOwnArea.id + ">" + nextAreaBad.id] = tick + 8 * TICK_HZ;
    }
    return false;
  }
  if(crouchPass && !bot.crouching) placeStance(bot, true, "crouch-pass");
  moveSetDetourTry(bot,{x:x,y:y,z:z,t:tick,n:sameSpot ? prevTry.n + 1 : 1});
  movePath(bot,[candidate].concat(candidateOnward || []),"physical-detour",0);
  return true;
}

// Потенциальные контакты коллайдера. Позиции не передаются в тактические решения.
function physicalPlayerNeighbors(geom,x,y,self,forPlan){
  var bodies=[];
  for(var other of bots){
    if(other===self || !other.alive || !Number.isFinite(other.z) || DM.hypot(other.x-x,other.y-y)>80) continue;
    if(forPlan && other.team !== self.team && (self._visible || []).indexOf(other) < 0 && DM.hypot(other.x-x,other.y-y) > 36) continue;
    var at=m3Game(geom,other.x,other.y);
    bodies.push([at[0],at[1],other.z,other.crouching ? 54 : 72,+(!!(self._boost && self._boost.pair === other.id && self._boost.top))]);
  }
  return bodies;
}

function moveRoamCheck(bot, speed){
  var active=bot.roamChecking && bot.state==="patrol" && bot.roamLookPt && !bot._sawEnemy;
  var anchor=bot._hold;
  if(!active){
    if(anchor?.roam!=null) moveSetHold(bot,null);
    return false;
  }
  if(!anchor || anchor.roam!==bot.roamCheckStart){
    anchor={ax:bot.baseX,ay:bot.baseY,post:bot.post,roam:bot.roamCheckStart};
    moveSetHold(bot,anchor);
  }
  // Расписание проверки угла задаёт только цель. Координаты пишет общий шаг.
  var age=tick-bot.roamCheckStart, cycle=age%136, side=Math.floor(age/136)%2 ? -1 : 1;
  var blend=cycle<22 ? cycle/22 : cycle<54 ? 1 : Math.max(0,1-(cycle-54)/22);
  var distance=side*12*blend*blend*(3-2*blend);
  var angle=DM.atan2(bot.roamLookPt.y-anchor.ay,bot.roamLookPt.x-anchor.ax)+Math.PI/2;
  var dx=anchor.ax+DM.cos(angle)*distance-bot.baseX, dy=anchor.ay+DM.sin(angle)*distance-bot.baseY;
  return botPathMotion(bot,dx,dy,speed,true,DM.hypot(dx,dy)<0.2);
}

function physicalMotionStart(bot, geom, trace){
  if(!geom || !Number.isFinite(bot.z)) return null;
  var world=m3Game(geom,bot.baseX,bot.baseY);
  var old=bot._pmotion;
  var sameXY=old && DM.hypot(old.x-world[0],old.y-world[1])<=geom.unit;
  if(sameXY && old.z===bot.z) return {...old,x:world[0],y:world[1]};
  if(bot._fall){
    var carried=nadeBotVel(bot);
    return {x:world[0],y:world[1],z:bot.z,vx:carried?.[0]||0,vy:carried?.[1]||0,
      vz:-NADE_P.GRAV_P*Math.max(0,tick-bot._fall.t0)/TICK_HZ,onGround:false};
  }
  var floor=trace([world[0],world[1],bot.z+34],[world[0],world[1],bot.z+16-8],16,1);
  if(floor) return {x:world[0],y:world[1],z:bot.z+18-26*floor.f,vx:0,vy:0,vz:0,onGround:true,crouch:!!bot.crouching};
  // Высота точки навмеша может быть немного выше опоры. Падение до неё
  // начинается с прежней высоты, сохраняя инерцию и коллизии.
  var below=trace([world[0],world[1],bot.z+14],[world[0],world[1],bot.z+16-STEP_UP_Z],16,1);
  if(!below){
    // У центра может быть пол своего уровня, а опора всего корпуса на
    // склоне окажется чуть ниже. Подтверждаем её тем же свипом, а при зависании в воздухе — запускаем свободное падение до опоры.
    var surface=m3Floors(geom,bot.baseX,bot.baseY).find(function(z){ return z<=bot.z && bot.z-z<=NAV_FLOOR_TOL; });
    if(surface==null || !trace([world[0],world[1],bot.z+14],[world[0],world[1],surface+16-STEP_UP_Z],16,1)){
      var anyBelow = trace([world[0],world[1],bot.z+14],[world[0],world[1],bot.z-1200],16);
      if(!anyBelow) return null;
    }
  }
  return {x:world[0],y:world[1],z:bot.z,vx:sameXY?old.vx:0,vy:sameXY?old.vy:0,vz:(sameXY && !old.onGround)?old.vz:0,onGround:false,airZ0:(sameXY && old.airZ0!=null)?old.airZ0:bot.z,airStuck:(sameXY && !old.onGround)?(old.airStuck||0):0};
}

function physicalNavSupport(x,y,z,area){
  var sameFloor=function(candidate){ return Math.abs(navFloorZ(candidate,x,y)-z)<=STEP_UP_Z; };
  return area && sameFloor(area) ? area : navFloorNear(x,y,16/PX_UNITS,sameFloor);
}

function commitPhysicalMotion(bot, next, radar, area){
  if(bot._fall) navSetFall(bot,null);
  moveSetPhysicalMotion(bot,next);
  moveSpeed(bot,DM.hypot(next.vx,next.vy)/PX_UNITS);
  movePlace(bot,radar[0],radar[1]);
  navSetZ(bot,next.z);
  if(area && next.onGround) navSetArea(bot,area.id);
}

function physicalLinkLanding(state, landingPoint, geom){
  var tgtZ = (landingPoint.area != null && typeof m3FloorNearNav === "function") ? m3FloorNearNav(geom, landingPoint.x, landingPoint.y, landingPoint.z) : landingPoint.z;
  var dz = state.z - tgtZ;
  if(!state.onGround || dz < -STEP_UP_Z || dz > 28) return false;
  var at=m3Radar(geom,state.x,state.y), distance=DM.hypot(at[0]-landingPoint.x,at[1]-landingPoint.y)*PX_UNITS;
  if(distance<=20) return true;
  if(landingPoint.area==null){
    return distance<=28 && Math.abs(dz)<=12 && !navPlayerWall(at[0],at[1],state.z,landingPoint.x,landingPoint.y,tgtZ);
  }
  var la = navAt(at[0],at[1],state.z);
  if(distance<=40 && la?.id===landingPoint.area) return true;
  if(distance<=44 && Math.abs(dz)<=10 && la && (la.id===landingPoint.area || (typeof zoneGraph!=="undefined" && (zoneGraph[la.id]||[]).some(function(e){ return e.to===landingPoint.area; }))) && !navPlayerWall(at[0],at[1],state.z,landingPoint.x,landingPoint.y,tgtZ)) return true;
  return false;
}

function planPhysicalJump(bot, start, landingPoint, geom, trace, bodies, maxBudget){
  if(!start?.onGround) return null;
  var _cp = (typeof MAP !== "undefined" && MAP) ? (MAP._climbPlanCache || (MAP._climbPlanCache = {m: -1, r: -1, map: {}})) : null;
  if(_cp && (_cp.m !== matchNum || _cp.r !== roundNum)){ _cp.m = matchNum; _cp.r = roundNum; _cp.map = {}; }
  var wMulKey = typeof weaponSpeedMul === "function" ? Math.round(weaponSpeedMul(bot) * 100) : 100;
  var ckKey = Math.round(start.x/8)+","+Math.round(start.y/8)+","+Math.round(start.z/8)+"|"+Math.round(landingPoint.x)+","+Math.round(landingPoint.y)+","+(landingPoint.area||"")+"|"+(bot.walking?1:0)+(bot.crouching?1:0)+(bodies&&bodies.length?1:0)+"|"+wMulKey;
  if(_cp && (ckKey in _cp.map)) return _cp.map[ckKey];
  var at=m3Game(geom,landingPoint.x,landingPoint.y);
  var fTgt=(landingPoint.area != null && typeof m3FloorNearNav === "function") ? m3FloorNearNav(geom,landingPoint.x,landingPoint.y,landingPoint.z) : landingPoint.z;
  var heading=DM.atan2(at[1]-start.y,at[0]-start.x);
  var bArg=bodies && bodies.length ? bodies : undefined;
  var speedModes = bot.walking ? [true, false] : [false];
  var crouchModes = bot.crouching ? [[true, true]] : [[false, false], [false, true], [true, true]];
  var budget = maxBudget != null ? maxBudget : 1400;
  for(var wk of speedModes){
    var speed=SPEED*weaponSpeedMul(bot)*PX_UNITS*(wk ? WALK_SPEED_FRAC : 1);
    if(bot.crouching) speed=Math.min(speed,85);
    var jumpV=NADE_P.JUMP_V, gravity=NADE_P.GRAV_P;
    var limit=4+Math.ceil((jumpV+Math.sqrt(jumpV*jumpV+2*gravity*Math.max(0,start.z-landingPoint.z+24)))/gravity*TICK_HZ)+24;
    for(var retreat of [0,8,16,24,32]){
      if(budget <= 0) break;
      var best=null, nearest=44;
      for(var cm of crouchModes){
        if(budget <= 0) break;
        var crouchTakeoff = cm[0], crouchAir = cm[1];
        for(var angle of [heading,heading+Math.PI/12,heading-Math.PI/12,heading+Math.PI/6,heading-Math.PI/6]){
          if(budget <= 0) break;
          var command={x:DM.cos(angle),y:DM.sin(angle),speed:speed,crouch:false,bodies:bArg};
          var launch=start;
          var backwards={...command,x:-command.x,y:-command.y};
          for(var reversal=0;reversal<retreat && launch.onGround && budget>0;reversal++){ budget--; launch=globalThis.playerMotionTick(launch,backwards,trace,NADE_P); }
          var maxRunup=retreat ? retreat + 28 : 36;
          for(var runup=0;runup<=maxRunup && launch.onGround && budget>0;runup+=2){
            var state=launch, tookOff=false, landingDistance=Infinity, postWalk=0;
            for(var t=0;t<limit && budget>0;t++){
              var wantCrouch = t===0 ? crouchTakeoff : (tookOff && state.onGround ? false : crouchAir);
              var steerCmd = command;
              if(tookOff && state.onGround){
                var dd=DM.hypot(at[0]-state.x,at[1]-state.y);
                if(dd>1) steerCmd={x:(at[0]-state.x)/dd,y:(at[1]-state.y)/dd,speed:speed,crouch:false,bodies:bArg};
              }
              budget--;
              state=globalThis.playerMotionTick(state,{...steerCmd,crouch:wantCrouch,jump:t===0},trace,NADE_P);
              if(!state.onGround){ if(Number.isFinite(landingDistance)) break; tookOff=true; continue; }
              if(!tookOff) break;
              var d=DM.hypot(state.x-at[0],state.y-at[1]);
              if(d<nearest && physicalLinkLanding(state,landingPoint,geom)){
                nearest=d;
                best={command:{x:command.x,y:command.y,speed:speed,crouch:false},crouchTakeoff:crouchTakeoff,crouchAir:crouchAir,ticks:t+1+runup+retreat,runup:runup+retreat,retreat:retreat,postWalk:postWalk>0,land:state};
                if(landingPoint.area!=null || d<=14 || postWalk>=8) break;
              }
              if(Math.abs(state.z-fTgt)<=STEP_UP_Z && d<=120 && (d<landingDistance-0.1 || postWalk<2)){
                landingDistance=Math.min(landingDistance,d);
                postWalk++;
                continue;
              }
              if(d>44 || d>=landingDistance || Math.abs(state.z-fTgt)>28) break;
              landingDistance=d;
            }
            if(best || budget <= 0) break;
            for(var approach=0;approach<2 && launch.onGround && budget>0;approach++){ budget--; launch=globalThis.playerMotionTick(launch,{...command,crouch:false},trace,NADE_P); }
          }
          if(best || budget <= 0) break;
        }
        if(best || budget <= 0) break;
      }
      if(best){ if(_cp) _cp.map[ckKey] = best; return best; }
      if(budget <= 0){ if(_cp) _cp.map[ckKey] = null; return null; }
    }
  }
  if(_cp) _cp.map[ckKey] = null;
  return null;
}

function planTwoLegJump(bot, start, mid, hi, geom, trace, bodies){
  var l1 = planPhysicalJump(bot, start, mid, geom, trace, bodies, 1000);
  var l2 = l1 && planPhysicalJump(bot, l1.land, hi, geom, trace, bodies, 1000);
  if(l1 && l2) return {first:l1, second:l2, mid:mid};
  if(!start?.onGround) return null;
  var gMid=m3Game(geom, mid.x, mid.y);
  var fMid=typeof m3FloorNearNav==="function" ? m3FloorNearNav(geom, mid.x, mid.y, mid.z) : mid.z;
  var heading=DM.atan2(gMid[1]-start.y, gMid[0]-start.x);
  var bArg=bodies && bodies.length ? bodies : undefined;
  var speedModes = bot.walking ? [true, false] : [false];
  var crouchModes = bot.crouching ? [[true, true]] : [[false, false], [false, true], [true, true]];
  var seen = new Set();
  var budget = 1800;
  for(var wk of speedModes){
    var speed=SPEED*weaponSpeedMul(bot)*PX_UNITS*(wk ? WALK_SPEED_FRAC : 1);
    if(bot.crouching) speed=Math.min(speed,85);
    var jumpV=NADE_P.JUMP_V, gravity=NADE_P.GRAV_P;
    var limit=4+Math.ceil((jumpV+Math.sqrt(jumpV*jumpV+2*gravity*Math.max(0,start.z-mid.z+24)))/gravity*TICK_HZ)+12;
    for(var retreat of [0,12,24]){
      if(budget <= 0) break;
      for(var cm of crouchModes){
        if(budget <= 0) break;
        var crouchTakeoff=cm[0], crouchAir=cm[1];
        for(var angle of [heading,heading+Math.PI/12,heading-Math.PI/12,heading+Math.PI/6,heading-Math.PI/6]){
          if(budget <= 0) break;
          var command={x:DM.cos(angle),y:DM.sin(angle),speed:speed,crouch:false,bodies:bArg};
          var launch=start, backwards={...command,x:-command.x,y:-command.y};
          for(var reversal=0;reversal<retreat && launch.onGround && budget>0;reversal++){ budget--; launch=globalThis.playerMotionTick(launch,backwards,trace,NADE_P); }
          var maxRunup=retreat ? retreat+28 : 36;
          for(var runup=0;runup<=maxRunup && launch.onGround && budget>0;runup+=4){
            var state=launch, tookOff=false;
            for(var t=0;t<limit && budget>0;t++){
              var wantCrouch=t===0 ? crouchTakeoff : crouchAir;
              budget--;
              state=globalThis.playerMotionTick(state,{...command,crouch:wantCrouch,jump:t===0},trace,NADE_P);
              if(!state.onGround){ tookOff=true; continue; }
              if(!tookOff) break;
              if(state.z>=start.z+STEP_UP_Z && state.z<=hi.z+STEP_UP_Z && DM.hypot(state.x-gMid[0],state.y-gMid[1])<=96){
                var ck=Math.round(state.x/10)+","+Math.round(state.y/10)+","+Math.round(state.z/8);
                if(!seen.has(ck)){
                  seen.add(ck);
                  var l2c=planPhysicalJump(bot, state, hi, geom, trace, bodies, Math.min(1400, Math.max(400, Math.floor(budget/2))));
                  if(l2c){
                    var rad=m3Radar(geom, state.x, state.y);
                    var calMid={x:rad[0], y:rad[1], z:state.z};
                    var l1c={command:{x:command.x,y:command.y,speed:speed,crouch:false},crouchTakeoff:crouchTakeoff,crouchAir:crouchAir,ticks:t+1+runup+retreat,runup:runup+retreat,retreat:retreat,postWalk:false,land:state};
                    return {first:l1c, second:l2c, mid:calMid};
                  }
                }
              }
              break;
            }
            for(var approach=0;approach<4 && launch.onGround && budget>0;approach++){ budget--; launch=globalThis.playerMotionTick(launch,{...command,crouch:false},trace,NADE_P); }
          }
        }
      }
    }
  }
  return null;
}

function startPhysicalClimb(bot, climb){
  var geom=m3(), trace=nadeTraceFn();
  var start=physicalMotionStart(bot,geom,trace);
  if(start && !start.onGround){
    botPathMotion(bot,0,0,0,false,false);
    if(bot._pmotion && !bot._pmotion.onGround) return "settling";
    start=physicalMotionStart(bot,geom,trace);
  }
  var bodies=physicalPlayerNeighbors(geom,bot.baseX,bot.baseY,bot);
  var first=null, second=null, mid=climb.mid || null;
  if(bodies.length){
    var tgt=mid || climb.to, gT=m3Game(geom,tgt.x,tgt.y);
    var fT=typeof m3FloorNearNav==="function" ? m3FloorNearNav(geom,tgt.x,tgt.y,tgt.z) : tgt.z;
    var occupied=bodies.some(function(bd){ return DM.hypot(bd[0]-gT[0],bd[1]-gT[1])<34 && Math.abs(bd[2]-fT)<=48; });
    if(occupied) return "blocked-body";
    if(mid){
      var bodyPair=planTwoLegJump(bot,start,mid,climb.to,geom,trace,bodies);
      if(!bodyPair) return "blocked-body";
      first=bodyPair.first; second=bodyPair.second; mid=bodyPair.mid;
    } else {
      var bodyFirst=planPhysicalJump(bot,start,climb.to,geom,trace,bodies);
      if(!bodyFirst) return "blocked-body";
      first=bodyFirst;
    }
  } else {
    if(mid){
      var pair=planTwoLegJump(bot,start,mid,climb.to,geom,trace);
      if(!pair) return;
      first=pair.first; second=pair.second; mid=pair.mid;
    } else {
      first=planPhysicalJump(bot,start,climb.to,geom,trace);
      if(!first) return;
    }
  }
  climb.physical={legs:second ? [first,second] : [first],phase:0,age:0,start:start,mid:mid};
  climb.dur=first.ticks+(second ? second.ticks : 0);
  if(bot._jc) jumpSetJc(bot,null);
}

function stepPhysicalClimb(bot, climb){
  var geom=m3(), trace=nadeTraceFn(), run=climb.physical, leg=run.legs[run.phase];
  var old=run.age===0 && run.phase===0 ? run.start : bot._pmotion;
  var landingPoint=run.phase===0 && (run.mid || climb.mid) ? (run.mid || climb.mid) : climb.to;
  var direction=run.age<leg.retreat ? -1 : 1;
  var cmdX=leg.command.x*direction, cmdY=leg.command.y*direction;
  var wantCrouch=false;
  if(run.age===leg.runup){
    wantCrouch=!!leg.crouchTakeoff;
  } else if(run.age>leg.runup){
    if(old.onGround){
      wantCrouch=false;
      var atT=m3Game(geom,landingPoint.x,landingPoint.y), dd=DM.hypot(atT[0]-old.x,atT[1]-old.y);
      if(dd>1){ cmdX=(atT[0]-old.x)/dd; cmdY=(atT[1]-old.y)/dd; }
    } else {
      wantCrouch=!!leg.crouchAir;
    }
  }
  var intent={...leg.command,x:cmdX,y:cmdY,
    crouch:wantCrouch,jump:run.age===leg.runup,bodies:physicalPlayerNeighbors(geom,bot.baseX,bot.baseY,bot)};
  var next=globalThis.playerMotionTick(old,intent,trace,NADE_P);
  var leftLanding=run.age>leg.runup && old.onGround && !next.onGround;
  if(leftLanding) next=old;
  var at=m3Radar(geom,next.x,next.y), area=navAt(at[0],at[1],next.z);
  commitPhysicalMotion(bot,next,at,area);
  run.age++;
  climb.air=next.onGround ? 0 : Math.max(0,Math.min(1,(run.age-leg.runup)/(leg.ticks-leg.runup)));
  var maxClimbAge = (leg.ticks || 32) + 12;
  if(run.age >= maxClimbAge && !next.onGround){
    navSetClimb(bot, null);
    var faT = climb.from && climb.from.x != null ? navAt(climb.from.x, climb.from.y, climb.from.z) : null;
    if(faT && climb.to && climb.to.area != null && typeof navSetBadClimbs === "function"){
      var bcT = bot._badClimbs || navSetBadClimbs(bot, {});
      bcT[faT.id + ">" + climb.to.area] = tick + 8 * TICK_HZ;
    }
    movePath(bot, [], "climb-missed", 0);
    return;
  }
  if(!next.onGround || run.age<=leg.runup) return;
  var reached=physicalLinkLanding(next,landingPoint,geom);
  if(!old.onGround && Math.abs(old.vz || 0)>=180) landSound(bot,false,climb.gap && !climb.G?.walkOk ? "gap" : "up");
  if(reached && run.phase+1<run.legs.length && DM.hypot(at[0]-landingPoint.x,at[1]-landingPoint.y)*PX_UNITS>14 && run.age<leg.ticks) return;
  if(!reached && !leftLanding && run.age<leg.ticks) return;
  if(reached && run.phase+1<run.legs.length){
    var nextLeg = run.legs[run.phase + 1];
    var dzPlan = leg.land ? (next.z - leg.land.z) : 999;
    var closeToPlan = leg.land && DM.hypot(next.x - leg.land.x, next.y - leg.land.y) <= 12 && dzPlan * dzPlan <= 25;
    var simOk = closeToPlan;
    if(!simOk && nextLeg && nextLeg.command){
      var simSt = next, simDir = 1, maxSim = Math.min(90, (nextLeg.ticks || 0) + 6), atSimT = m3Game(geom, climb.to.x, climb.to.y);
      for(var st = 0; st < maxSim; st++){
        simDir = st < (nextLeg.retreat || 0) ? -1 : 1;
        var sX = nextLeg.command.x * simDir, sY = nextLeg.command.y * simDir, sCr = false;
        if(st === nextLeg.runup) sCr = !!nextLeg.crouchTakeoff;
        else if(st > nextLeg.runup){
          if(simSt.onGround){
            var sdd = DM.hypot(atSimT[0]-simSt.x, atSimT[1]-simSt.y);
            if(sdd > 1){ sX = (atSimT[0]-simSt.x)/sdd; sY = (atSimT[1]-simSt.y)/sdd; }
          } else sCr = !!nextLeg.crouchAir;
        }
        simSt = globalThis.playerMotionTick(simSt, {...nextLeg.command, x:sX, y:sY, crouch:sCr, jump:st===nextLeg.runup}, trace, NADE_P);
        if(simSt.onGround && st >= nextLeg.runup && physicalLinkLanding(simSt, climb.to, geom)){ simOk = true; break; }
      }
    }
    var remaining = simOk ? nextLeg : planPhysicalJump(bot,next,climb.to,geom,trace);
    if(remaining){ run.phase++;run.age=0;run.legs[run.phase]=remaining;return; }
  }
  var climbed = reached && (run.phase + 1 >= run.legs.length || physicalLinkLanding(next, climb.to, geom));
  navSetClimb(bot,null);
  if(climbed){
    var nextIdx = climb.fromIdx != null && bot.path && bot.pathIdx <= climb.fromIdx ? climb.fromIdx + 1 : bot.pathIdx;
    while(bot.path && nextIdx < bot.path.length && DM.hypot(bot.path[nextIdx][0]-climb.to.x,bot.path[nextIdx][1]-climb.to.y) < 16) nextIdx++;
    var restPath = bot.path && nextIdx < bot.path.length ? bot.path.slice(nextIdx) : [];
    movePath(bot,restPath,"climb-landed",0);
    landLook(bot);
  } else {
    var faM = climb.from && climb.from.x != null ? navAt(climb.from.x, climb.from.y, climb.from.z) : null;
    if(faM && climb.to && climb.to.area != null && typeof navSetBadClimbs === "function"){
      var bcM = bot._badClimbs || navSetBadClimbs(bot, {});
      bcM[faM.id + ">" + climb.to.area] = tick + 8 * TICK_HZ;
    }
    movePath(bot,[],"climb-missed",0);
  }
}

// Навигация задаёт направление и предел скорости; интегратор работает в игровых единицах.
function botPathMotion(bot, dx, dy, speed, last, brake, accepts){
  if(bot._boost || bot._climb) return false;
  var geom=m3(), trace=nadeTraceFn();
  var old=physicalMotionStart(bot,geom,trace);
  if(!old) return false;
  var distance=DM.hypot(dx,dy), scale=Math.max(distance,1e-6);
  var wish=last ? Math.min(speed,distance*TICK_HZ) : speed;
  var movementLimit=SPEED*weaponSpeedMul(bot)*PX_UNITS*(bot.walking ? WALK_SPEED_FRAC : 1);
  if(bot.crouching){ wish=Math.min(wish,85/PX_UNITS); movementLimit=Math.min(movementLimit,85); }
  var wishX=dx/scale, wishY=-dy/scale;
  var side=old.onGround || wish===0 ? 0 : airKey(bot);
  if(side){
    var heading=bot.heading ?? -DM.atan2(old.vy,old.vx);
    wishX=-DM.sin(heading)*side; wishY=-DM.cos(heading)*side;
  }
  // Медленный ввод у конца пути ограничивает скорость, сохраняя физическое ускорение от состояния игрока.
  var intent={x:wishX,y:wishY,speed:wish*PX_UNITS,accelerationSpeed:Math.max(wish*PX_UNITS,movementLimit),
    crouch:bot.crouching,jump:!bot.planting && !bot.defusing && bot._jc?.t===tick,brake:brake,
    bodies:physicalPlayerNeighbors(geom,bot.baseX,bot.baseY,bot)};
  var wasOnNav;
  var verify=function(state){
    var at=m3Radar(geom,state.x,state.y), ax=at[0], ay=at[1];
    if(old.onGround && ((accepts && !accepts(ax,ay,state.z)) || stepWall(bot.baseX,bot.baseY,ax,ay,bot) ||
      (!inFire(bot.baseX,bot.baseY,bot.z) && inFire(ax,ay,state.z) && !fireCommit(bot)))) return null;
    var area=navAt(ax,ay,state.z);
    if(!state.onGround && old.onGround){
      // Навмеш задаёт коридор. Для схода с опоры коллайдер должен найти
      // пол под корпусом. Прыжок может пройти над зазором между участками.
      var runway=area && navFloorZ(area,ax,ay)<=state.z+STEP_UP_Z ? area :
        navFloorNear(ax,ay,NAV_GAP_TOL,function(candidate){ return navFloorZ(candidate,ax,ay)<=state.z+STEP_UP_Z; });
      if(!intent.jump || !runway){
        var depth=runway ? NAV_DROP_MAX : 2*JUMP_UP;
        if(!trace([state.x,state.y,state.z+16],[state.x,state.y,state.z+16-depth],16,1)) return null;
      }
    } else if(state.onGround){
      // Коллайдер может уже стоять на ступени, когда центр капсулы ещё в шве полигонов навмеша.
      area=physicalNavSupport(ax,ay,state.z,area);
      // Навигация может отказаться от следующего шага, но физическое касание
      // в конце полёта уже произошло. Сохраняем опору и реальную высоту.
      if(!area && !old.onGround) return {radar:at,area:null};
      if(!area){
        // Последние 16 px к стеновой точке лайнапа: опора по 3D-полу геометрии без телепортаций
        if(bot._task && taskProp(bot._task.tag, "lineupTask") && bot.post && DM.hypot(ax - bot.post.x, ay - bot.post.y) <= 16){
          var fzG = m3FloorAt(geom, ax, ay, state.z);
          if(fzG != null && navSameFloorZ(fzG, old.z, STEP_UP_Z) && !stepWall(bot.baseX, bot.baseY, ax, ay, bot)){
            return {radar:at, area:navArea(bot._area)};
          }
        }
        // После физического приземления на поверхность вне навмеша
        // даём идти по этой поверхности до ближайшего участка своего уровня.
        var bx=bot.baseX, by=bot.baseY;
        wasOnNav ??= !!physicalNavSupport(bx,by,old.z,navAt(bx,by,old.z));
        if(!wasOnNav && Math.abs(state.z-old.z)<=STEP_UP_Z) return {radar:at,area:null};
        // На промежуточной кромке опору подтверждает геометрия, а навмеш
        // знает её как спуск. Сохраняем текущий участок, пока не коснулись нижнего.
        var from=navArea(bot._area), lower=navNearestFall(ax,ay,NAV_GAP_TOL,state.z);
        if(!from || !lower || lower.z>state.z+STEP_UP_Z || !navDropTo(from,lower)) return null;
      }
    }
    return {radar:at,area:area};
  };
  var next=globalThis.playerMotionTick(old,intent,trace,NADE_P), accepted=verify(next);
  var progress=function(state){ return (state.x-old.x)*wishX+(state.y-old.y)*wishY; };
  var wpCur = bot.path && bot.path[bot.pathIdx], dropIntent = !!(wpCur && wpCur[2] != null && wpCur[2] < old.z - STEP_UP_Z);
  // Auto-crouch для низких проёмов 54..72u (Hole, Vent и т.п.): если стоя упираемся головой, а в приседе проходим вперёд — приседаем
  if(!accepts && old.onGround && !intent.crouch && !intent.jump && wish>0 && (!accepted || (next.contact && progress(next) < next.travel*0.25))){
    var crIntent = {...intent, crouch:true, speed:Math.min(intent.speed, 85)};
    var trialC = globalThis.playerMotionTick(old, crIntent, trace, NADE_P);
    if(trialC.onGround && progress(trialC) > progress(next) + 0.05 && progress(trialC) > trialC.travel*0.2){
      var spotC = verify(trialC);
      if(spotC){ next = trialC; accepted = spotC; intent.crouch = true; }
    }
  }
  if(!accepts && old.onGround && (next.onGround || dropIntent) && !intent.jump && !brake && wish>0 &&
      (!accepted || (next.contact && progress(next) < next.travel*0.15))){
    // Движение боком у стены физически допустимо, даже если на этом тике
    // оно почти не приближает к точке пути. Сохраняем сторону скольжения.
    var quality=function(state){
      var along=progress(state), side=(state.y-old.y)*wishX-(state.x-old.x)*wishY;
      var momentum=old.vy*wishX-old.vx*wishY;
      return along+Math.abs(side)*0.25+(side*momentum>0 ? Math.abs(side)*0.15 : 0);
    };
    var best=accepted ? quality(next) : -Infinity;
    for(var angle of [2,-2,3,-3]){
      var arc=angle*Math.PI/6, ca=DM.cos(arc), sa=DM.sin(arc);
      var trial=globalThis.playerMotionTick(old,{...intent,x:wishX*ca-wishY*sa,y:wishX*sa+wishY*ca},trace,NADE_P);
      if((!trial.onGround && (!dropIntent || trial.z > old.z + STEP_UP_Z || old.z - trial.z > 2*JUMP_UP)) || DM.hypot(trial.x-old.x,trial.y-old.y) <= trial.travel*0.15) continue;
      var improvement=quality(trial);
      if(improvement<=best) continue;
      var spot=verify(trial);
      if(spot){ next=trial; accepted=spot; best=improvement; }
    }
  }
  if(!accepted && !accepts && old.onGround && !intent.jump){
    // Сброс пути не обнуляет скорость. Сначала пробуем физически погасить
    // импульс на текущем коридоре и даём навигации выбрать следующий проход.
    var stopped=globalThis.playerMotionTick(old,{...intent,x:0,y:0,brake:true},trace,NADE_P);
    var stopSpot=verify(stopped);
    if(stopSpot){ next=stopped; accepted=stopSpot; }
  }
  if(!accepted) return false;
  var radar=accepted.radar, area=accepted.area;
  if(old.onGround && !next.onGround) next.airZ0 = old.z;
  else if(!old.onGround && !next.onGround && old.airZ0 != null) next.airZ0 = old.airZ0;
  if(!old.onGround && next.onGround){
    var dropZAll = old.airZ0 != null ? (old.airZ0 - next.z) : 0;
    if(dropZAll > STEP_UP_Z){ next.landDropZ = dropZAll; next.landDropTick = tick; }
  } else if(old.onGround && next.onGround && old.landDropTick != null && tick - old.landDropTick <= 16){
    next.landDropZ = old.landDropZ; next.landDropTick = old.landDropTick;
  }
  if(!old.onGround && next.onGround && roundState === "live"){
    var dropZ = old.airZ0 != null ? (old.airZ0 - next.z) : 0;
    var dropMin = typeof LAND_SOUND_DROP !== "undefined" ? LAND_SOUND_DROP : 24;
    if(dropZ >= dropMin || Math.abs(old.vz || 0) >= 180 || bot._jc){
      landSound(bot,!!bot._jc && !bot._jc.run);
    }
    if(bot._jc){ jumpSetJc(bot,null); landLook(bot); }
  }
  if(next.crouch && !bot.crouching) placeStance(bot, true, "crouch-pass");
  else if(!next.crouch && bot.crouching && bot._task?.tag && !/^(fight|hold|post)/.test(bot._task.tag) && !(taskProp(bot._task.tag, "lineupTask") && bot.nadeTask && bot.nadeTask.aimDuck)) placeStance(bot, false, "crouch-pass");
  commitPhysicalMotion(bot,next,radar,area);
  return true;
}
function moveRoundReset(b){ moveWaitPop(b, 0, null, "reset"); }
