// [хозяева: botPrevFace, botPrevX, botPrevY, botTrail, moveSetHeading, moveSetHold, moveSetLastStepTick, moveSetOffNav, moveSetOnStairs, moveSetStuckTicks, moveSetUnstickT, stepBot, stepTick] ── ЭТАПЫ ТИКА (перестройка, фаза 2, 15.11; порядок — как был, только названы; «Устройство» — docs/ARCHITECTURE.md §2) ──
// 0 часы → 1 раунд (конец, фриз) → 2 особые режимы → 3 после раунда → 4 решения команд и гранат → 5 каждый бот (место, ход, пики,
// цикл перестрелки, физика шага) → 6 перестрелки (видимость, взгляд, выстрел) → 7 восприятие → знание → 8 конец раунда, наблюдение.
// Знания (этап 7) обновляются в конце тика: решения этапов 4–6 опираются на знание прошлого тика. Переставить под слои
// «знания → намерения → согласование → исполнители → физика» — правка поведения (отдельно, прогоны на ПК), не перестройка.
function stepTick(){
  zoneDangerSync();   // (Р3.4) таблица «откуда простреливается» после правки карты — до шага, а не по часам страницы
  // ── этап 0. часы
  clockTick();   // (Р4.4) счёт тиков — у часов (tick.js): запись в переменную чужого модуля запрещена
  simTimeSet(tick * TICK_MS / 1000);
  // (v564, В89, владелец 11.11: «после конца раунда игроки бегают ещё ~5 с, плашку MVP не убирать») после конца раунда идёт только движение:
  // боты доходят по своим путям; мозги, гранаты, стрельба и проверка конца раунда стоят (убийств и второго конца раунда нет)
  // ── этап 1. раунд: конец раунда / матча, фриз (взгляд во фризе, подбор бросков)
  var postRun = false;
  if(roundState === "ending"){
    if(simTime - roundEndTime >= ROUND_RESTART_DELAY_SEC){ resetRound(); return; }
    postRun = true;
  }
  if(roundState === "matchover"){
    if(simTime - roundEndTime >= 7) matchBegin(matchNum + 1, true, false);   // (Т-2) следующий матч — как в новой странице, с памятью OPP / SERIES (round)
    return;
  }
  if(roundState === "freeze"){
    if(typeof freezeDropTick === "function") freezeDropTick();
    freezeLookTick(); nadePrecalcTick(); spotExposureWarmTick(); planWarmTick("CT"); planWarmTick("T");   // статические расчёты геометрии во время закупки (+H-1 v651: прогрев путей планировщиков, tactics.js)
    if(simTime >= roundStartTime){ if(typeof freezeDropFinalizeAll === "function") freezeDropFinalizeAll(); roundSetState("live"); freezeFxReset(); logEvent("Freeze-тайм окончен — раунд пошёл"); }
    return;
  }
  // ── этап 2. особые режимы: песочница, раунд из демки
  if(SANDBOX.on) sbTick();   // (v536) песочница: часы раунда и бомбы стоят (sandbox)
  if(DEMOV.on) dvTick();     // (v571) раунд из демки: события и места игроков — из демки (demo)
  // ── этап 3. после конца раунда — подбор оружия и предметов + свободное движение под баннером
  if(postRun){
    if(typeof intentBeginPhase === "function") intentBeginPhase("postRun");
    weaponPickupTick(); itemPickupTick();
    bots.forEach(function(b, bi){
      if(!b.alive || b.planting || b.defusing || b._climb || (b.post && b.post.tag === "pickup")) return;
      if(b.path && b.pathIdx < b.path.length) return;
      var tgt = null;
      if(groundWeapons.length || groundItems.length){
        var nearD = 950, curWv = typeof weaponValue === "function" ? weaponValue(b.primary) : -1;
        var sortedGw = groundWeapons.slice().sort(function(a, c){
          var va = typeof weaponValue === "function" ? weaponValue(a.key) : 0;
          var vc = typeof weaponValue === "function" ? weaponValue(c.key) : 0;
          return (vc - va) || (DM.hypot(a.x - b.baseX, a.y - b.baseY) - DM.hypot(c.x - b.baseX, c.y - b.baseY));
        });
        for(var gi = 0; gi < sortedGw.length; gi++){
          var Gw = sortedGw[gi], wv = typeof weaponValue === "function" ? weaponValue(Gw.key) : 0;
          if(wv <= curWv) continue;
          var dw = DM.hypot(Gw.x - b.baseX, Gw.y - b.baseY);
          if(dw > 45 && dw < nearD){ tgt = Gw; break; }
        }
        if(!tgt){
          groundItems.forEach(function(G){
            var dd = DM.hypot(G.x - b.baseX, G.y - b.baseY);
            if(dd > 45 && dd < nearD){ nearD = dd; tgt = G; }
          });
        }
      }
      if(!tgt && typeof ROAM_ROUTES !== "undefined" && ROAM_ROUTES[b.team] && ROAM_ROUTES[b.team].length){
        var rr = ROAM_ROUTES[b.team];
        var idx = Math.floor(hashRand(roundNum*97 + tick + bi*31) * rr.length) % rr.length;
        for(var k = 0; k < rr.length; k++){
          var cand = rr[(idx + k) % rr.length];
          if(cand && DM.hypot(cand.x - b.baseX, cand.y - b.baseY) > 140 && (cand.z == null || b.z == null || Math.abs(cand.z - b.z) <= JUMP_UP)){ tgt = cand; break; }
        }
        if(!tgt) for(var k2 = 0; k2 < rr.length; k2++){
          var cand2 = rr[(idx + k2) % rr.length];
          if(cand2 && DM.hypot(cand2.x - b.baseX, cand2.y - b.baseY) > 140){ tgt = cand2; break; }
        }
      }
      if(!tgt && typeof BZ !== "undefined" && BZ.cent && BZ.cent.length){
        var zi = Math.floor(hashRand(roundNum*131 + tick + bi*17) * BZ.cent.length) % BZ.cent.length;
        for(var kz = 0; kz < BZ.cent.length; kz++){
          var zc = BZ.cent[(zi + kz) % BZ.cent.length];
          if(zc && (zc.z == null || b.z == null || Math.abs(zc.z - b.z) <= JUMP_UP)){ tgt = zc; break; }
        }
        if(!tgt) tgt = BZ.cent[zi];
      }
      if(tgt){
        var ptsP = buildWaypointPath(b.baseX, b.baseY, b.z, tgt.x, tgt.y, tgt.z || 0, b.team, botLane(b), false, botAvoidClimbs(b));
        if(ptsP && ptsP.length) intentProposeMove(b, ptsP, "patrol", 0);
      }
    });
    if(typeof intentCommitPhase === "function") intentCommitPhase("postRun", ["move"]);
  }   // (v564, В89) после раунда — подбирают оружие и предметы (как в CS2 до рестарта)
  // ── этап 4. Физика мира (t), восприятие и модель мира (t), затем решения команд и гранат (t)
  if(!postRun){
    // 4a. Физика снарядов/дымов/огней/бомбы начала тика (HE/огонь/флеш/дымы видны в Sensors(t) и hurtReactTick(t) без лага)
    nadesTick();
    bombBeepTick();
    if(typeof bombPhysicsTick === "function") bombPhysicsTick();
    if(roundState !== "live") return;
    // 4b. Восприятие и модель мира начала тика (устраняет 1-тиковый лаг _visible/_nearestEnemyBot, RISK-01, и обновляет know/team/belief ДО решений)
    engSee();
    ecoKnowSeeTick();
    teamInfoTick();
    posTick();
    knowTick();
    teamTick();
    beliefTick();
    lkpTick();
    // 4c. Решения команд и гранат (на актуальном знании тика t)
    if(typeof intentBeginPhase === "function") intentBeginPhase("team");
    teamBrains();
    if(typeof dlogAfterTeamBrains === "function") dlogAfterTeamBrains();
    if(roundState === "live"){
      nadeBrains();
    }
    if(typeof intentCommitPhase === "function") intentCommitPhase("team", ["plan", "route", "task", "nade", "fight", "move"]);
    if(roundState === "live"){
      if(typeof intentBeginPhase === "function") intentBeginPhase("nadeExec");
      updateNadeTasks();
      if(typeof intentCommitPhase === "function") intentCommitPhase("nadeExec", ["plan", "route", "task", "nade", "fight", "move"]);
    }
    if(typeof intentFlushTasks === "function") intentFlushTasks("team");
    if(roundState === "live" && tick % 16 === 0) tClearCalls();
    if(roundState !== "live"){
      if(typeof intentFlushTasks === "function") intentFlushTasks("nades");
      return;
    }
  }
  // ── этап 5. каждый бот: место (updatePost), перезарядка, ход (шаг / бег), пики взгляда, цикл перестрелки, лестницы, физика шага
  var dtSec = TICK_MS/1000, maxDelta = ACCEL*dtSec;
  // movement tuning (plan-driven "natural, not robotic" pass):
  // ARRIVE_RADIUS = corner-rounding radius — a waypoint counts as "passed"
  //   once the bot is this close, instead of demanding pixel-exact arrival,
  //   so the bot curves through a corner rather than stopping dead at it.
  // BRAKE_RADIUS = braking point — start easing off full speed this far from
  //   the true final destination, so a patrol stop looks like deceleration,
  //   not a hard freeze.
  // TURN_RATE = max heading change per second — movement direction eases
  //   toward the target direction instead of snapping instantly, which is
  //   what actually produces a curved, natural-looking turn (the funnel path
  //   above already cut the corner geometrically; this is what makes the
  //   bot's own motion trace that curve smoothly instead of in dead-straight
  //   segments with instant pivots at each vertex).
  var ARRIVE_RADIUS = 40, BRAKE_RADIUS = 90, TURN_RATE = 6.0; // (10) на повороте бот шёл дугой и тёрся о угол
  // slope = |Δz|/расстояние по отрезку пути; 0.35 отсекает обычные пологие
  // перепады этажей и ловит именно лестницы/рампы (плюс любой резкий обрыв,
  // что по факту тоже честная "точность падает, не задерживайся" ситуация)
  var STAIRS_SLOPE_THRESHOLD = 0.35;
  var stepSounds = [];
  bots.forEach(function(bot){ stepBot(bot, dtSec, maxDelta, ARRIVE_RADIUS, BRAKE_RADIUS, TURN_RATE, STAIRS_SLOPE_THRESHOLD, stepSounds); });
  for(var si = 0; si < stepSounds.length; si++){ var ss = stepSounds[si]; moveSoundEmit(ss.b, ss.r, ss.kind, ss.why); }
  if(postRun){
    lookPostRunTick(dtSec);
    return;   // (v564, В89) после конца раунда — только шаги
  }
  // ── этап 6. перестрелки (resolveEngagements: видимость, взгляд, выстрел), прострелы/спам дыма и конец тика
  if(typeof intentBeginPhase === "function") intentBeginPhase("fight");
  resolveEngagements();
  smokeSpamTick();
  wallbangTick();
  infoFallbackTick();
  smokeHeTick();
  if(typeof intentCommitPhase === "function") intentCommitPhase("fight", ["plan", "route", "task", "nade", "fight", "move"]);
  if(typeof intentFlushTasks === "function") intentFlushTasks("fight");
  // ── этап 8. конец раунда и наблюдение (счёт ошибок движения)
  checkRoundEnd();
  probTick();     // (v407) счёт ошибок движения — только наблюдает (problem-watch)
}
// (Р4.4, 26.11) шаг одного бота в тике — тело обхода bots.forEach из stepTick, перенесено дословно (return — к следующему боту, как было);
// числа тика (dtSec, maxDelta, радиусы, поворот, порог ступенек) — параметрами с теми же именами, тело их только читает
// (Р3.2, 27.11) хозяева полей «прошлый тик» (px, py, pfacing — для показа между тиками) и следа (_trail): одна точка записи; запись
// возвращает значение — цепочки присваиваний в вызывающих (moveSetX(b, b.baseX = botPrevX(b, x))) остаются в прежнем порядке
function botPrevX(b, x){ b.px = x; return x; }
function botPrevY(b, y){ b.py = y; return y; }
function botPrevFace(b, a){ b.pfacing = a; return a; }
function botTrail(b, v){ b._trail = v; return v; }
function stepBot(bot, dtSec, maxDelta, ARRIVE_RADIUS, BRAKE_RADIUS, TURN_RATE, STAIRS_SLOPE_THRESHOLD, stepSounds){
    if(!bot.alive) return;
    var usedMotion = false, physicalRoute = false;
    if(bot._boost && bot._pmotion && !bot._pmotion.onGround) boostEnd(bot);
    var carriedInAir = !!bot._pmotion && !bot._pmotion.onGround && !bot._climb && !bot._boost;
    botPrevX(bot, bot.x); botPrevY(bot, bot.y); botPrevFace(bot, bot.facing);
    if(bot._sbOff && !bot._sbGo && !bot._climb){ bot.curSpeed = 0; return; }   // (v543) начатый подъём / прыжок доводится до конца   // (v536) песочница: ИИ выключен — стоит; (v538) но идёт по приказу владельца, ИИ при этом не включается (sandbox)   // (v414, М154) взгляд на начало тика — только для рисования (сглаживание, draw)
    if(typeof intentBeginPhase === "function") intentBeginPhase("stepBot");
    updatePost(bot);
    updateReload(bot);
    if(typeof intentCommitPhase === "function") intentCommitPhase("stepBot", ["plan", "route", "task", "nade", "fight", "move"]);
    if(typeof intentBeginPhase === "function") intentBeginPhase("stepBotRoam");
    if(!bot.post) updateRoamer(bot);
    // (v530, отметка владельца 10.11 «застрял в фазе роумер проверяет точку»: флаг чека остался на 98 с — его снимает только updateRoamer,
    // а он не зовётся, пока у бота есть задача; скорость при этом 0) получил задачу — чек роумера кончился
    else if(bot.roamChecking) roamSetRoamChecking(bot, false);
    if(typeof intentCommitPhase === "function") intentCommitPhase("stepBotRoam", ["plan", "route", "task", "nade", "fight", "move"]);
    // этаж под ботом (раздел 9: метка уровня на радаре) — раз в 16 тиков хватает
    floorViewTick(bot);   // (v535) под / над другим этажом — по 3D-геометрии, каждый тик (levels)
    // "на лестнице" пересчитывается только в ветке движения — если бот
    // остановился (держит угол, стоит на посту), флаг раньше оставался от
    // последнего отрезка пути навсегда: бот, дошедший до поста по лестнице,
    // весь раунд стрелял со штрафом лестницы 0.35 и не мог выбрать "держать
    // угол". Сбрасываем каждый тик; движение ниже выставит заново, если надо.
    moveSetOnStairs(bot, false);
    moveWalkTick(bot);   // шагом / бегом — одно место (move)
    if(typeof intentBeginPhase === "function") intentBeginPhase("stepBotPeek");
    knifeTick(bot); prePeekTick(bot); exposedShiftTick(bot);
    if(typeof intentCommitPhase === "function") intentCommitPhase("stepBotPeek", ["plan", "route", "task", "nade", "fight", "move"]);
    if(!carriedInAir && bot.nadeTask?.runPh!=="go") jumpCheckTick(bot);
    var runSpeed = (bot.walking ? SPEED*WALK_SPEED_FRAC : SPEED) * weaponSpeedMul(bot);
    // атакующий, который прямо сейчас видит врага, останавливается и
    // стреляет (контр-страф), а не продолжает бежать по патрульному пути —
    // иначе он сам уходил из линии огня посреди перестрелки. Уйти с линии
    // за укрытие и выглянуть снова — fightCycleTick (по данным про).
    if(typeof intentBeginPhase === "function") intentBeginPhase("stepBotSpeed");
    moveSpeedTick(bot, runSpeed, BRAKE_RADIUS, maxDelta); runSpeed = MOVE.run;   // стоять / идти / огонь / торможение — одно место (move)
    var burn = MOVE.burn;
    if(tick % 16 === 0){ var TR = bot._trail || botTrail(bot, []); TR.push({x:bot.baseX, y:bot.baseY}); if(TR.length > 8) TR.shift(); }
    // перестрелка по данным: уйти с линии за укрытие и выглянуть снова
    var beforeFightMotion = bot._pmotion;
    fightCycleTick(bot, bot.planting || bot.defusing || burn || tick < (bot.blindUntil||0) || ambushHoldFire(bot));   // (К1) в засаде не выглядывает
    if(typeof intentCommitPhase === "function") intentCommitPhase("stepBotSpeed", ["plan", "route", "task", "nade", "fight", "move"]);
    usedMotion = !!bot._pmotion && bot._pmotion !== beforeFightMotion;
    if(!usedMotion && bot._fc && bot._fc.ph !== "line" && !fcSwingGo(bot)){ bot.curSpeed = bot._fc.moving ? (bot._fc.mv || 0) : 0; moveSetStopWhy(bot, bot._fc.moving ? "перестрелка — идёт за укрытие / на линию" : "перестрелка — стоит за укрытием"); }

    // ---------- держит угол "живьём" ----------
    // (v575, В140) было: переминание шагом ±24 px с паузами 1–2,5 с (ручные числа). У про стоя на угле — частые мелкие касания A / D (52 в минуту,
    // нажатие ~0,11 с, сдвиг ~3 ед.) — теперь это клавиши стрейфа (strafeKeysTick ниже, данные демок); задачи без переминания — те же
    // (holdStrafeSkip, фейк-холд — условия в strafeKeysTick)
    if(bot._fc) moveSetHold(bot, null);

    // ---------- эмиссия звука шагов (план §13, минимальная версия для §3) ----------
    // Дискретные "шаги" с интервалом, не сплошное поле — бег громче и чаще,
    // тихий шаг тише и реже. Без затухания через стены (упрощение v1 — если
    // понадобится точнее, тут же место, где учитывать hasLOS/дистанцию до стены).
    // вода (зоны со свойством water в наборе карты) — всплески слышно громче, и даже шифтом
    var wet = bot.curSpeed > 5 && inWater(bot.baseX, bot.baseY);
    if(bot.curSpeed > 5 && (!(bot.walking) || wet)){ // шифт (тихий шаг) не слышно, как в CS
      // (v332, М50, владелец: «скорость шагов не соответствует скорости игрока») шаг — по пройденному пути, а не по времени:
      // длина шага такая, что на полной скорости (225 ед./с, винтовка) — раз в FOOTSTEP_INTERVAL_RUN тиков, как было; с AWP реже,
      // с ножом чаще, при разгоне и торможении — в такт скорости
      var stride = SPEED*(bot.walking ? WALK_SPEED_FRAC*FOOTSTEP_INTERVAL_WALK : FOOTSTEP_INTERVAL_RUN)/TICK_HZ;
      var mv = bot._stepP ? Math.min(DM.hypot(bot.baseX-bot._stepP.x, bot.baseY-bot._stepP.y), 3*SPEED/TICK_HZ) : 0;   // реально пройдено за тик (упёрся в стену — не шагает)
      // (v546, владелец 10.11: «добавь звук лестнице, когда он спускается и поднимается»; бег по лестнице слышно как бег, шагом — бесшумно)
      // на лестнице шаг — и по высоте (ед. игры → ед. карты, pxUnits); в прыжке (подъём из демок, щель) шагов нет — звучит только приземление
      var CL = bot._climb; if(CL && CL.jump) mv = 0; else if(CL && bot._stepP && bot._stepP.z != null && bot.z != null) mv = DM.hypot(mv, (bot.z - bot._stepP.z)/(MAP.pxUnits || 2.5));
      bot._stepP = {x:bot.baseX, y:bot.baseY, z:bot.z}; bot._stepDist = (bot._stepDist||0) + mv;
      if(bot._stepDist >= stride){
        bot._stepDist -= stride; if(bot._stepDist > stride) bot._stepDist = 0;
        moveSetLastStepTick(bot, tick);
        var soundRadius = (wet ? (bot.walking ? 220 : 460) : (bot.walking ? SOUND_RADIUS_WALK : SOUND_RADIUS_RUN));
        soundPings.push({x:bot.baseX, y:bot.baseY, team:bot.team, born:nowTs, radius:soundRadius}); if(CL) soundEv("sndLadder", bot.baseX, bot.baseY); else { soundEv("sndStep", bot.baseX, bot.baseY); }   // (v552) на лестнице — звук лестницы
        // (4) сам знает, что шумит: бежал в пределах слышимости места, где враг вероятен
        if(roundState === "live"){ var zN = bzOf(bot.x, bot.y); if(zN >= 0){ var nearZ = [zN].concat(BZ.nbr[zN]||[]);
          if(nearZ.some(function(j){ var cj = BZ.cent[j]; return cj && DM.hypot(cj.x-bot.x, cj.y-bot.y) < soundRadius && reachPossible(bot.team, j) && beliefZoneKnownB(bot, j) >= 0.2; })) bot._noisyT = tick; } }
        if(soundPings.length > 40) soundPings.shift();
        if(stepSounds) stepSounds.push({b: bot, r: soundRadius, kind: wet ? "water" : "steps", why: (wet ? "всплески в воде" : CL ? "лестница" : "шаги")+(bot.walking ? " (тихо)" : "")});
        else moveSoundEmit(bot, soundRadius, wet ? "water" : "steps", (wet ? "всплески в воде" : CL ? "лестница" : "шаги")+(bot.walking ? " (тихо)" : ""));
      }
    }

    // (v415, Б5к шаг 3, М154) в живой перестрелке (_fc) по маршруту не идёт. Раньше на линии шёл, когда «не держит» врага (_fc.own гаснет
    // ≈ 0,25 с после контакта): при мигающей видимости бот чередовал стрейф и шаг по маршруту (подпись v414 на м3: 116 снимков за 45 с).
    // Перестрелка кончается как раньше — врага не видно дольше паузы про (fight, PEEK_PRO.pause)
    // (отметка владельца 18.11, м5 р2 т6916, CT1 в 33 ед. от точки выхода на бортике) задача «выйти на врага», врага не видно — по пути до точки
    // и в перестрелке (fcSwingGo, fight): иначе бот стоял, не дойдя, и задача «встала» через 1,5 с
    var beforeClimbMotion=bot._pmotion;
    if(typeof intentBeginPhase === "function") intentBeginPhase("stepBotDescent");
    if(!carriedInAir && typeof navLandedDescentAction === "function"){
      var descAct = navLandedDescentAction(bot);
      if(descAct){
        if(descAct.skipTo != null) bot.pathIdx = descAct.skipTo;
        else if(descAct.repath) intentProposeMove(bot, [], "drop-repath", 0);
      }
    }
    if(typeof intentCommitPhase === "function") intentCommitPhase("stepBotDescent", ["move"]);
    var traversing=!usedMotion && !carriedInAir && ladderTick(bot);
    usedMotion=usedMotion || !!bot._pmotion && bot._pmotion!==beforeClimbMotion;
    // Пока бот доворачивается перед прыжком, торможение и опора остаются
    // частью физического шага. Привязка к полу навмеша здесь сбрасывала опору.
    if(!usedMotion && traversing && !bot._climb && bot._jumpPrep?.t===tick){
      usedMotion=botPathMotion(bot,0,0,runSpeed,false,true);
    }
    if(!usedMotion && !traversing && !((bot.holding && !bot._burning) || bot.curSpeed <= 0.5 || (bot._fc && !fcSwingGo(bot)))){
      if(bot.path.length === 0 || bot.pathIdx >= bot.path.length){
        if(typeof intentBeginPhase === "function") intentBeginPhase("stepBotAssign");
        if(bot.forcedRetreat) engagementSetForcedRetreat(bot, false);
        assignNewDestination(bot, tick);
        if(typeof intentCommitPhase === "function") intentCommitPhase("stepBotAssign", ["move"]);
        if(bot.path.length && bot.pathIdx < bot.path.length && ladderTick(bot)){ traversing = true; usedMotion = true; }
      }
      // Новый путь может быть готов синхронно. Выполняем первый допустимый шаг сразу.
      if(!traversing && bot.pathIdx < bot.path.length){
        // corner rounding: skip ahead past any waypoint already within
        // ARRIVE_RADIUS (except the last — that one must be actually reached)
        // ...но только если от текущей позиции до СЛЕДУЮЩЕЙ точки прямая
        // свободна. Раньше точка у угла стены пропускалась "досрочно" за 40px,
        // и бот срезал прямо в угол — вершины пути как раз стоят вплотную к
        // углам, так что это была главная причина "упёрся и трётся об стену".
        // (вплотную, <6px, точка считается пройденной в любом случае — иначе
        // бот, стоящий ровно в вершине у угла, так бы в ней и остался)
        while(bot.pathIdx < bot.path.length-1){
          var wdCur = DM.hypot(bot.path[bot.pathIdx][0]-bot.baseX, bot.path[bot.pathIdx][1]-bot.baseY);
          // (v341, отметка владельца: karrigan по кругу у Catwalk) точку подъёма/спуска (> 40 ед. от своей высоты, проектное число) и
          // следующую за ней досрочно не пропускать: раньше подъём «срезался», и бот шёл к следующей точке понизу, под верхний этаж
          var wpA = bot.path[bot.pathIdx], wpB = bot.path[bot.pathIdx+1], lvlOk = navSameFloorZ(wpA[2], bot.z, FLOOR_TIER_Z) && navSameFloorZ(wpB[2], bot.z, FLOOR_TIER_Z);
          var clLink = wpA[3] !== "detour" && wdCur <= GAP_NEAR && wpB && (CLIMB_AT[navGapKey(wpB[0], wpB[1])] || NAV_GAP_AT[navGapKey(wpB[0], wpB[1])]);
          var clStart = clLink && (clLink.lo || clLink.a);
          var clReady = clStart && DM.hypot(wpA[0]-clStart.x, wpA[1]-clStart.y) < 1 && (wpA[2] == null || Math.abs(bot.z - wpA[2]) <= STEP_UP_Z) &&
            !crossesWall(bot.baseX, bot.baseY, wpB[0], wpB[1]) &&
            !(fires.length && fireOnSeg(bot.baseX, bot.baseY, wpB[0], wpB[1], bot.z) && !fireOnSeg(bot.baseX, bot.baseY, wpA[0], wpA[1], bot.z));
          // (v555, отметка владельца м300 р5: путь обходил молотов на Cross по краю, а срезанный угол вёл прямо в огонь — бот 4,5 с ждал у края)
          // и не срезать, если прямая до следующей точки идёт через огонь (а до этой — нет)
          if(wdCur <= 1 || clReady || (wpA[3] !== "detour" && wdCur < ARRIVE_RADIUS &&
              !(wpB[2] != null && wpB[2] - bot.z > STEP_UP_Z) && !(wpA[2] != null && wpA[2] - bot.z > STEP_UP_Z) &&
              (lvlOk && !crossesWall(bot.baseX, bot.baseY, wpB[0], wpB[1]) && navSegOnLevel(bot.baseX, bot.baseY, bot.z, wpB[0], wpB[1], wpB[2]) &&
              !navPlayerWall(bot.baseX,bot.baseY,bot.z,wpB[0],wpB[1],wpB[2]) || navReachedDescent(bot,wpB) || navReachedDescent(bot,wpA,wpB)) &&
              !(fires.length && fireOnSeg(bot.baseX, bot.baseY, wpB[0], wpB[1], bot.z) && !fireOnSeg(bot.baseX, bot.baseY, wpA[0], wpA[1], bot.z)))) bot.pathIdx++;
          else break;
        }
        var target = bot.path[bot.pathIdx];
        var dx = target[0]-bot.baseX, dy = target[1]-bot.baseY;
        var dist = DM.hypot(dx,dy);
        var isLastLeg = bot.pathIdx === bot.path.length-1;
        var step = bot.curSpeed * dtSec;
        // (v370/v654) предиктивное расхождение с союзниками (попутные, встречные и стоящие на горизонте 0.4–0.85с)
        var folK = 1, folSide = 0, followScale = 1, folYield = false;
        var wpNextFol = bot.path[bot.pathIdx+1];
        var onDropEdge = (target[2] != null && !navSameFloorZ(target[2], bot.z, STEP_UP_Z)) ||
          (wpNextFol && target[2] != null && wpNextFol[2] != null && !navSameFloorZ(wpNextFol[2], target[2], STEP_UP_Z));
        if(dist > 1){
          var fx = dx/dist, fy = dy/dist;
          var steerPrio = function(pb){
            if(!pb) return 0;
            if(pb.planting || pb.defusing) return 5;
            if(pb.team === "T" && (pb.tRole === "carrier" || (typeof teamTac !== "undefined" && teamTac.T && teamTac.T._carId === pb.id))) return 4;
            if(pb.post && taskProp(pb.post.tag, "lineupTask")) return 3;
            if(pb.team === "T" && pb.tRole === "entry") return 2;
            return 1;
          };
          var myPrio = steerPrio(bot), myVx = fx * bot.curSpeed, myVy = fy * bot.curSpeed;
          var bestSteerDist = Infinity, wantSide = 0, bestFoSpeed = 0;
          for(var fi = 0; fi < bots.length; fi++){ var fo = bots[fi]; if(fo === bot || !fo.alive || fo.team !== bot.team || fo.heading === undefined) continue;
            if(!navSameFloorZ(fo.z, bot.z, JUMP_UP)) continue;
            var ox = fo.x-bot.x, oy = fo.y-bot.y, dNow = DM.hypot(ox, oy);
            if(dNow > FOLLOW_GAP * 1.65) continue;
            var fwd = ox*fx + oy*fy, crs = ox*fy - oy*fx, lat = Math.abs(crs);
            var foAir = !!(fo._climb || (fo._pmotion && !fo._pmotion.onGround));
            var foSpd = fo.curSpeed || 0, foFast = foSpd > 40, foAlign = DM.cos(fo.heading)*fx + DM.sin(fo.heading)*fy;
            var foVx = foFast ? DM.cos(fo.heading)*foSpd : 0, foVy = foFast ? DM.sin(fo.heading)*foSpd : 0;
            var rvx = myVx - foVx, rvy = myVy - foVy, rv2 = rvx*rvx + rvy*rvy;
            var tCpa = rv2 > 16 ? Math.max(0, Math.min(0.85, -(ox*rvx + oy*rvy)/rv2)) : 0;
            var cpaD = DM.hypot(ox - rvx*tCpa, oy - rvy*tCpa);
            var headOn = foFast && foAlign < -0.25 && fwd > 0 && fwd < FOLLOW_GAP * 1.45 && (cpaD < 36 || lat < 32);
            var passAhead = fwd > 0 && fwd < FOLLOW_GAP && (foFast ? (lat < 40 && foAlign > 0.5) : (lat < (onDropEdge ? 30 : 22) && (onDropEdge || foAir || fwd < 42)));
            if(!headOn && !passAhead && !(tCpa > 0.05 && cpaD < 30 && fwd > -8)) continue;
            var foPrio = steerPrio(fo);
            var minGap = (onDropEdge || foAir) ? 16 : 22, floorK = (onDropEdge || foAir) ? 0 : (headOn ? 0.45 : 0.25);
            var effD = Math.min(fwd > 0 ? fwd : dNow, cpaD + 16);
            var kf = effD <= minGap ? floorK : Math.max(floorK, (effD - minGap) / (FOLLOW_GAP - minGap));
            if(kf < folK || (headOn && dNow < bestSteerDist)){
              if(kf < folK) folK = kf;
              bestSteerDist = dNow; bestFoSpeed = foSpd;
              // Встречные используют правило правой руки (+1 / симметричный отворот), попутные — противоположную crs сторону
              var rawSide = headOn ? 1 : (crs >= 0 ? -1 : 1);
              wantSide = (myPrio > foPrio && headOn) ? 1 : rawSide;
              folYield = kf <= 0.05 && (foFast || foAir || onDropEdge) && myPrio <= foPrio;
            }
          }
          if(folK < 1){
            var smMap = MAP._steerMem || (MAP._steerMem = {});
            var prevSm = smMap[bot.id];
            if(prevSm && tick < prevSm.until && prevSm.r === roundNum && prevSm.m === matchNum) wantSide = prevSm.s;
            var steered = false;
            var angsTry = [[0.82, 0.57], [0.5, 0.866]]; // ~35° и ~60°
            for(var si2 = 0; si2 < 2 && !steered; si2++){
              var sdTry = si2 === 0 ? wantSide : -wantSide;
              for(var ai2 = 0; ai2 < angsTry.length; ai2++){
                var cA = angsTry[ai2][0], sA = angsTry[ai2][1];
                var sdx = fx*cA + fy*sdTry*sA, sdy = fy*cA - fx*sdTry*sA, sqx = bot.baseX + sdx*32, sqy = bot.baseY + sdy*32;
                if(!stepBlocked(bot.baseX, bot.baseY, sqx, sqy, bot) && navSegOnLevel(bot.baseX, bot.baseY, bot.z, sqx, sqy, bot.z) && navSegNoDrop(bot.baseX, bot.baseY, bot.z, sqx, sqy, bot.z)){
                  var sideBusy = bots.some(function(ob){ return ob !== bot && ob.alive && ob.team === bot.team && DM.hypot(ob.x - sqx, ob.y - sqy) < 22 && navSameFloorZ(ob.z, bot.z, JUMP_UP); });
                  if(!sideBusy){
                    dx = sdx*dist; dy = sdy*dist; folYield = false; steered = true;
                    smMap[bot.id] = {s: sdTry, until: tick + 18, r: roundNum, m: matchNum};
                    break;
                  }
                }
              }
            }
            if(!steered && !onDropEdge && bestFoSpeed <= 10){ folYield = false; }
            if(!steered){ step *= folK; followScale = folK; }
          }
        }

        // "лестницы" (план §3): нет отдельного типа портала на навмеше, зато
        // funnel() уже даёт высоту (z) каждой точки пути (elevation, не этаж-
        // индекс) — крутой подъём/спуск на коротком отрезке ЭТО и есть лестница/
        // рампа. Считаем прямо по текущему отрезку пути, каждый тик — дёшево,
        // всего одна точка сравнения, а не отдельная предрасчитанная разметка.
        var legFromZ = bot.pathIdx > 0 ? bot.path[bot.pathIdx-1][2] : bot.z;
        var legToZ = target[2];
        var legLen = Math.max(1, DM.hypot(target[0]-(bot.pathIdx>0?bot.path[bot.pathIdx-1][0]:bot.baseX), target[1]-(bot.pathIdx>0?bot.path[bot.pathIdx-1][1]:bot.baseY)));
        moveSetOnStairs(bot, Math.abs(legToZ - legFromZ) / legLen > STAIRS_SLOPE_THRESHOLD);

        // smooth turning: ease the actual movement heading toward the
        // direction to target, capped at TURN_RATE — this is what replaces
        // the old instant-snap "walk in dead-straight lines" motion
        var desiredHeading = dist > 0.01 ? DM.atan2(dy,dx) : (bot.heading!==undefined ? bot.heading : 0);
        if(bot.heading === undefined) moveSetHeading(bot, desiredHeading);
        var da = desiredHeading - bot.heading;
        da = DM.wrapPi(da); // shortest signed angle
        // при отходе разворачиваемся сразу, а не плавной дугой: иначе бот по
        // инерции ещё несколько шагов бежал туда же, куда бежал — то есть на врага
        var maxTurn = TURN_RATE * dtSec * (bot.state === "retreat" ? 5 : 1);
        moveSetHeading(bot, bot.heading + (Math.max(-maxTurn, Math.min(maxTurn, da))));
        // NOTE: bot.facing (the rendered/visual direction) is otherwise set
        // further down from the ACTUAL movement this tick, not from
        // bot.heading — see the comment there for why.

        var moveX, moveY;
        if(isLastLeg && dist <= step){
          moveX = dx; moveY = dy; // final approach: snap exactly onto the true destination, don't overshoot or orbit it
        } else {
          // (10) крутой поворот: сбросить скорость, а не бежать дугой по старому
          // направлению в угол стены (там бот тёрся и "залипал")
          var daLeft = Math.abs(DM.wrapPi(desiredHeading - bot.heading));
          if(daLeft > 0.5){ var cs = Math.max(0.3, 1 - (daLeft-0.5)/1.6); step *= cs; bot.curSpeed = Math.min(bot.curSpeed, Math.max(bot.curSpeed*0.9, runSpeed*cs)); }
          moveX = DM.cos(bot.heading) * step;
          moveY = DM.sin(bot.heading) * step;
        }
        var nx = bot.baseX+moveX, ny = bot.baseY+moveY;
        var startX = bot.baseX, startY = bot.baseY, startZ = bot.z;
        /** @type {string|boolean} */
        var stepBlock = false;
        // walls are a physical obstacle for movement (not just LOS) — a
        // straight zone-to-portal-to-zone line can still clip a wall corner
        // on a hand-drawn map, so check before committing the step.
        // (v450г) путь идёт сквозь огонь (обход длиннее, 050), а заходить в огонь боту не по делу (fireCommit) — ждёт у края, пока не
        // погаснет (fireGoneRepath, levels). Раньше упирался в край: веер проб, «застрял» → отталкивание, сброс пути, тот же путь заново —
        // переносы у огня на Ancient 58 → 128 на 100 раундов (замер 28.10)
        if(typeof intentBeginPhase === "function") intentBeginPhase("stepBotFireRepath");
        var fireWait = !inFire(bot.baseX, bot.baseY, bot.z) && (inFire(nx, ny, bot.z) || fireOnSeg(bot.baseX, bot.baseY, nx, ny, bot.z)) && !fireCommit(bot);
        // (v555) упёрся в огонь, путь которого строился без него, — один раз на этот огонь путь заново (обход, если он не длиннее FIRE_DETOUR, 050)
        var fwF = fireWait ? (inFire(nx, ny, bot.z) || inFire(target[0], target[1], bot.z) || fires[0]) : null, fwSkip = false;
        if(fwF && bot._fireRp !== fwF){ bot._fireRp = fwF; intentProposeMove(bot, [], "fire-repath", 0); fireWait = false; fwSkip = true; bot.curSpeed = 0; }
        if(typeof intentCommitPhase === "function") intentCommitPhase("stepBotFireRepath", ["move"]);
        physicalRoute = !!(Number.isFinite(bot.z) && m3() && !bot._boost && !bot._climb && !fwSkip && !fireWait);
        if(physicalRoute){
          // Инерцию при смене направления уже рассчитывает решатель. Из старого
          // шага сюда переносится только команда держать дистанцию за напарником.
          var pathSpeed = MOVE.wish * followScale;
          var runway=bot.nadeTask?.runPh==="go" && bot.nadeTask;
          if(runway && runway.from && runway.runStart){
            var rx=runway.from.x-runway.runStart.x, ry=runway.from.y-runway.runStart.y;
            var leftX=runway.from.x-bot.baseX, leftY=runway.from.y-bot.baseY;
            if(leftX*rx+leftY*ry>0){ dx=leftX;dy=leftY; } else { dx=rx;dy=ry; }
            var rRef = typeof runupFor === "function" ? runupFor(runway) : null;
            pathSpeed = MOVE.wish;
            if(rRef && rRef.speed > 0 && rRef.speed < pathSpeed * PX_UNITS){
              pathSpeed = Math.min(pathSpeed, (rRef.speed * 1.04) / PX_UNITS);
            }
          }
          if((bot.state === "retreat" || (bot.post && taskProp(bot.post.tag, "escape")) || (bot._fc && bot._fc.ph === "off")) &&
           typeof tryTacticalAirRetreat === "function") tryTacticalAirRetreat(bot);
        usedMotion = botPathMotion(bot, dx, dy, pathSpeed, isLastLeg, folYield);
          if(!usedMotion || bot._pmotion.contact) stepBlock = "physical-contact";
          if(usedMotion && isLastLeg){
            var finalGap=DM.hypot(target[0]-bot.baseX,target[1]-bot.baseY);
            var supported=bot._pmotion.onGround && (target[2]==null || Math.abs(target[2]-bot.z)<=STEP_UP_Z);
            if(finalGap<=1 || (supported && bot._pmotion.contact && finalGap<=16/PX_UNITS)) bot.pathIdx++;
          }
        }
        if(fwSkip || physicalRoute){}
        else if(fireWait){ bot.curSpeed = 0; bot.walking = false; bot._fireWaitT = tick; }
        else if(!(stepBlock = stepBlocked(bot.baseX,bot.baseY,nx,ny,bot,true))){ // стены + в огонь без причины не заходим
          bot.baseX = nx; bot.baseY = ny;
          if(isLastLeg && dist <= step){ bot.baseX = target[0]; bot.baseY = target[1]; bot.pathIdx++; }   // (v323) высота — только по навмешу (ниже), не по точке пути
        } else {
          // blocked — first try the basic wall-slide (each axis alone),
          // then, if that ALSO fails (both axes blocked — a corner, or a
          // local navmesh/wall mismatch pinning the bot right against
          // something), probe a fan of directions around the desired
          // heading and take the first that's actually clear. This is what
          // stops the "faces the wall and does nothing for half a second"
          // look: instead of freezing until stuckTicks forces a repath, the
          // bot immediately sidesteps around whatever it hit, the same tick.
          // Слайд засчитывается, только если он реально двигает бота: когда
          // бот смотрит почти перпендикулярно в стену, составляющая вдоль стены
          // крошечная (доли пикселя) — раньше такой "слайд" считался успехом,
          // веер проб не запускался, и бот тёрся об стену до сброса пути.
          var minSlide = step*0.3;
          var nx1 = bot.baseX+moveX;
          var slid = false;
          if(Math.abs(moveX) >= minSlide && !stepBlocked(bot.baseX,bot.baseY,nx1,bot.baseY,bot)){
            bot.baseX = nx1; slid = true;
          } else {
            var ny2 = bot.baseY+moveY;
            if(Math.abs(moveY) >= minSlide && !stepBlocked(bot.baseX,bot.baseY,bot.baseX,ny2,bot)){
              bot.baseY = ny2; slid = true;
            }
          }
          if(!slid){
            var probeAngles = [30,-30,60,-60,90,-90,120,-120,150,-150,180];
            for(var pa=0; pa<probeAngles.length; pa++){
              var pang = bot.heading + probeAngles[pa]*Math.PI/180;
              var pstep = step*0.7; // shorter step while feeling around a corner — less likely to clip something else
              var pnx = bot.baseX + DM.cos(pang)*pstep, pny = bot.baseY + DM.sin(pang)*pstep;
              if(!stepBlocked(bot.baseX,bot.baseY,pnx,pny,bot)){
                bot.baseX = pnx; bot.baseY = pny;
                break;
              }
            }
          }
        }
        // stuck detection uses REAL distance covered this tick, not which
        // branch ran — a wall-slide that only inches forward (e.g. the path
        // runs almost flush along a jagged wall) must still count as stuck,
        // otherwise the bot "moves" by fractions of a pixel forever instead
        // of ever giving up on a bad straight-line path.
        var actuallyMoved = DM.hypot(bot.baseX-startX, bot.baseY-startY);
        if(typeof intentBeginPhase === "function") intentBeginPhase("stepBotTail");
        if(!fwSkip && !fireWait) probStep(bot, actuallyMoved <= step*0.15 ? stepBlock : false, target, startX, startY, startZ);
        // (v403) высота бота — одно место navFollowFloor (levels): после шага здесь и после любого другого движения за тик (конец цикла)
        if(actuallyMoved > 0 && !physicalRoute) navFollowFloor(bot);
        if(fireWait || (usedMotion && !bot._pmotion.onGround && !((bot._pmotion.airStuck || 0) >= 8))){ moveSetStuckTicks(bot, 0); bot._np = null; bot._netStuck = 0; bot._progTick = tick; bot._progBest = Infinity; bot._idleT = tick; botTrail(bot, []); }
        else {
        // "топчется": каждый тик куда-то сдвигается (веер проб у угла туда-сюда),
        // но за 1.5с никуда не ушёл — раньше это не считалось застреванием
        // (движение в тике было), и бот стоял у угла с кругами шагов
        if(!bot._np || DM.hypot(bot.baseX-bot._np.x, bot.baseY-bot._np.y) > 14){ bot._np = {x:bot.baseX, y:bot.baseY, t:tick}; }
        else if(tick - bot._np.t > 96){
          bot._netStuck = (bot._netStuck||0) + 1;
          var wpN = bot.path[bot.pathIdx];
          if(!physicalRoute && bot._netStuck >= 3 && wpN){
            // упорно не проходит — шаг прямо к следующей точке пути по навмешу
            var toward = snapToWalkable(bot.baseX + (wpN[0]-bot.baseX)*0.35, bot.baseY + (wpN[1]-bot.baseY)*0.35);
            // (этап 3, P1-4) не через огонь: путь шёл сквозь свой/чужой молотов, обычный шаг его не пускал (stepBlocked), бот
            // 1,5 с стоял у края — и этот рывок переносил его на 30+ px прямо в огонь (матч 3, тик 23335, T1 в молотов T2).
            // Теперь у огня — ждёт у края, как при обычном шаге (зайти можно только по делу — fireCommit)
            if(toward && inFire(toward.x, toward.y, bot.z) && !inFire(bot.baseX, bot.baseY, bot.z) && !fireCommit(bot)) toward = null;
            if(toward && !navFloorNear(toward.x, toward.y, NAV_STEP_TOL)) toward = null;   // (v336) рывок — только на пол навмеша
            // (v341, отметка владельца: TeSeS «застрял и его тпшнуло» — на 380 ед.) snapToWalkable из стены ставит в центр ближайшего
            // участка, иногда далеко; рывок — не дальше 12 ед. (проектное число), иначе нет
            if(toward && DM.hypot(toward.x-bot.baseX, toward.y-bot.baseY) > 12) toward = null;
            if(toward && DM.hypot(toward.x-bot.baseX, toward.y-bot.baseY) > 4){ var nudgeFrom = [bot.baseX,bot.baseY,bot.z,bot._area]; bot.baseX = toward.x; bot.baseY = toward.y; moveSetX(bot, toward.x); moveSetY(bot, toward.y); probNav(bot, "stuckNudge", nudgeFrom); }
            if(bot.pathIdx < bot.path.length-1) bot.pathIdx++;
            bot._netStuck = 0;
          } else if(!physicalRoute || !recoverPhysicalRoute(bot)){
            probRouteReset(bot, "route-blocked");
            if(!physicalRoute) escapeWallLine(bot);
            intentProposeMove(bot,[],"route-blocked",0);
          }
          bot._np = {x:bot.baseX, y:bot.baseY, t:tick};
        }
        // facing follows where the bot ACTUALLY went this tick, not where it
        // wanted to go — this is what kills the "spins in place while stuck"
        // look: bot.heading (the steering target above) keeps chasing the
        // blocked destination every tick, but the rendered facing now only
        // turns when the bot is really moving somewhere.
        // (v575, В144) в прыжке на бегу взгляд за ходом не тянется: у про камера за полёт поворачивает меньше хода (медиана 20° против 26°)
        if(actuallyMoved > 0.15 && !bot.lookTarget && !(bot._jc && bot._jc.run) &&
           !(bot.post && taskProp(bot.post.tag, "lookAlongRetreat")) &&
           !(bot._contact && tick < bot._contact.until && tick - (bot._contactT || -1e9) < CAUTION_TICKS)){
          var mvA = pathAheadDir(bot, MOVE_LOOK_AHEAD); if(mvA === null) mvA = DM.atan2(bot.baseY-startY, bot.baseX-startX);   // (v583a, Д8) по пути, не за качанием
          bot._moveLookHint = { a: mvA, t: tick, step: TURN_RATE * dtSec };
        } else {
          bot._moveLookHint = null;
        }
        // (Б1, Х1, сторож 21.10) «не сдвинулся» — меньше 15 % своего шага, без порога 0,3 ед.: при скорости < 19 ед./с (тормозит у
        // точки, шифт с тяжёлым оружием) целый шаг меньше 0,3, и бот, честно идущий медленно, через 40 тиков «застревал» → перенос
        var dirProj = dist > 0.01 ? ((bot.baseX - startX)*dx + (bot.baseY - startY)*dy)/dist : actuallyMoved;
        if(folYield && (bot._np && tick - bot._np.t < 40)){
          moveSetStuckTicks(bot, 0);
        } else if(actuallyMoved > step*0.15 && !(stepBlock === "physical-contact" && dirProj <= step*0.1)){
          moveSetStuckTicks(bot, 0);
          if(actuallyMoved > step*0.6) bot._stuckResets = 0;
        } else {
          moveSetStuckTicks(bot, (bot.stuckTicks||0) + 1);
          if(bot.stuckTicks > 40){
            bot._stuckResets = (bot._stuckResets||0) + 1;
            if(bot._jump && tick - bot._jump.t > 2*TICK_HZ) jumpSetJump(bot, null);
            var recovered = physicalRoute && recoverPhysicalRoute(bot);
            if(!recovered) probRouteReset(bot, "route-blocked");
            if(!physicalRoute && bot._stuckResets >= 2) escapeWallLine(bot);
            if(bot._stuckResets >= 2 || !navOnFloor(bot.baseX, bot.baseY, bot)){
              var gSnapM = physicalRoute ? m3() : null, wSnap = gSnapM ? m3Game(gSnapM, bot.baseX, bot.baseY) : null;
              var inSolidPhys = !!(gSnapM && wSnap && typeof m3InsideSolid === "function" && m3InsideSolid(gSnapM, wSnap[0], wSnap[1], bot.z, bot.crouching));
              var needPhysSnap = physicalRoute && !recovered && bot._stuckResets >= 2 && (!navAt(bot.baseX, bot.baseY, bot.z) || inSolidPhys);
              if(!physicalRoute || needPhysSnap){
                bot._stuckResets = 0;
                navSnap(bot);
              }
            }
            if(!recovered) intentProposeMove(bot,[],"route-blocked",0);
            moveSetStuckTicks(bot,0);
          }
        }
        // Второй детектор — по ПРОГРЕССУ, а не по скорости: бот может
        // двигаться каждый тик (веер проб толкает его то влево, то вправо), но
        // топтаться на месте бесконечно — детектор выше такое не ловит, потому
        // что формально он "двигается". Если за ~1.5с он не приблизился к
        // следующей точке пути хотя бы на 8px — путь плохой, берём новый.
        if(bot._progPath !== bot.path || bot._progIdx !== bot.pathIdx){
          var pLast = bot.path[bot.path.length-1];
          var sameGoal = pLast && bot._progGoal && DM.hypot(pLast[0]-bot._progGoal[0], pLast[1]-bot._progGoal[1]) < 4 && navSameFloorZ(pLast[2], bot._progGoal[2]);
          var nearProg = bot._progAt && DM.hypot(bot.baseX-bot._progAt.x, bot.baseY-bot._progAt.y) < 16 && navSameFloorZ(bot.z, bot._progAt.z);
          var advancedSamePath = bot._progPath === bot.path && bot._progIdx !== bot.pathIdx;
          bot._progPath = bot.path; bot._progIdx = bot.pathIdx;
          if(advancedSamePath || !(sameGoal && nearProg)){
            bot._progBest = Infinity; bot._progTick = tick;
            bot._progGoal = pLast ? [pLast[0], pLast[1], pLast[2]] : null;
            bot._progAt = {x:bot.baseX, y:bot.baseY, z:bot.z};
          } else {
            // При перестроении пути в той же точке к той же конечной цели сохраняем _progTick,
            // но пересчитываем базовую дистанцию _progBest до новой текущей точки маршрута.
            var pwNow = bot.path[bot.pathIdx];
            bot._progBest = pwNow ? DM.hypot(pwNow[0]-bot.baseX, pwNow[1]-bot.baseY) : Infinity;
          }
        }
        // (v373, заплатка; сторож: «застой» — бот с путём и скоростью стоит на месте: на ящике/уступе, которого нет в графе, путь
        // начинается с пола ниже рядом, а шаг туда по прямой не пускает) за 2 с сдвинулся < 4 px — спрыгивает на начало свежего
        // пути, если оно ниже и рядом (≤ 40 px, без стены); раз в 2 с
        var TRl = bot._trail || [];
        if(!physicalRoute && TRl.length >= 8 && tick - (bot._unstickT||-1e9) > 2*TICK_HZ && tick - (bot._idleT||-1e9) > 2*TICK_HZ && bot.z != null && bot.path.length && bot.pathIdx < bot.path.length &&
           TRl.every(function(q){ return DM.hypot(q.x-TRl[0].x, q.y-TRl[0].y) < 4; })){
          moveSetUnstickT(bot, tick);
          var pe = bot.path[bot.path.length-1], fr = buildWaypointPath(bot.baseX, bot.baseY, bot.z, pe[0], pe[1], pe[2], bot.team, botLane(bot), bot.walking), p0 = fr && fr[0];
          if(p0 && p0[2] != null && p0[2] <= bot.z + 18 && DM.hypot(p0[0]-bot.baseX, p0[1]-bot.baseY) <= 40 && DM.hypot(p0[0]-bot.baseX, p0[1]-bot.baseY) > 2 && !crossesWall(bot.baseX, bot.baseY, p0[0], p0[1])){
            var dropFrom = [bot.baseX,bot.baseY,bot.z,bot._area];
            bot.baseX = moveSetX(bot, p0[0]); bot.baseY = moveSetY(bot, p0[1]); navSetZ(bot, p0[2]); var a0 = navAt(p0[0], p0[1], p0[2]); if(a0) navSetArea(bot, a0.id);
            intentProposeMove(bot, fr, "path-head-drop", 1); botTrail(bot, []);
            probNav(bot, "pathHeadDrop", dropFrom);
            logEvent(bot.id+": не может сойти с уступа по пути — спрыгнул на начало пути (заплатка)"); }
        }
        // (v333) вне навмеша с путём дольше 0,5 с — на ближайший пол (заплатка, navSnap)
        // (v340) «вне пола» — тем же допуском, что и шаг (offNavStep, NAV_STEP_TOL): у края пола (1–3 ед.) бот стоит законно, а
        // перенос его выкидывал (9 раз за 7 с в отметке владельца)
        // (Б1, Х1) «вне пола» — тем же navOnFloor, что пускает шаг: законная щель между связанными участками — пол (шов, вдоль которого
        // идёт путь, — 73 % переносов на Mirage)
        if(!physicalRoute && bot.path.length && bot.pathIdx < bot.path.length && !navOnFloor(bot.baseX, bot.baseY, bot)){ if(moveSetOffNav(bot, +bot._offNav + 1) > 32) navSnap(bot); } else moveSetOffNav(bot, 0);
        if(bot.path.length && bot.pathIdx < bot.path.length){
          var pw = bot.path[bot.pathIdx];
          var pd = DM.hypot(pw[0]-bot.baseX, pw[1]-bot.baseY);
          if(pd < bot._progBest - 8){ bot._progBest = pd; bot._progTick = tick; }
          else if(tick - bot._progTick > 96){
            navUnlinkBlocked(bot, pw);
            probRouteReset(bot, "progress-timeout");
            intentProposeMove(bot, [], "progress-timeout", 0); moveSetStuckTicks(bot, 0);
            bot._progTick = tick; bot._progBest = Infinity; bot._progAt = {x:bot.baseX, y:bot.baseY, z:bot.z};
          }
        }
        }
        if(typeof intentCommitPhase === "function") intentCommitPhase("stepBotTail", ["move"]);
      }
    } else {
      // (Б1, Х1, сторож 21.10) бот не идёт (держит угол, на посту, ждёт, остановился в бою, бросает, лестница) — застревание считается
      // заново, с момента, когда он снова пошёл. Раньше «топчется» (_np), «нет продвижения» (_progTick), «стоит» (stuckTicks) и «на
      // уступе» (след _trail) засчитывали и время стоянки по делу: тронулся после 1,5 с на месте — сразу рывок / отталкивание от стены
      // / перенос со сбросом пути (85–90 % этих заплаток срабатывали без единого отказа шага)
      moveSetStuckTicks(bot, 0); bot._np = null; bot._netStuck = 0; bot._progTick = tick; bot._progBest = Infinity; bot._idleT = tick;
    }

    if(!usedMotion && !traversing && !bot._climb && !bot._boost) usedMotion=moveRoamCheck(bot,runSpeed);
    if(strafeKeysTick(bot,usedMotion || traversing)) usedMotion = true;
    var wantsJump=bot._jc?.t===tick;
    var bombAction=bot.planting || bot.defusing;
    // Установка или дефуз снимают ввод движения. Уже начатый полёт
    // продолжается до касания, после которого общий шаг гасит импульс.
    var carriedMotion=bot._pmotion;
    var needsMotion=carriedMotion && (!carriedMotion.onGround || bombAction || MOVE.wish === 0 || bot._fc && !fcSwingGo(bot));
    if(!usedMotion && !traversing && !bot._climb && !bot._boost && (needsMotion || bot._fall || !bombAction && wantsJump)){
      usedMotion = botPathMotion(bot,0,0,bombAction ? 0 : runSpeed,false,bombAction || MOVE.brake || !!bot._fc);
    }
    if(!usedMotion && !physicalRoute && !bot._climb && !bot._boost) navFollowFloor(bot);
    if(!usedMotion){
      if(carriedMotion && !carriedMotion.onGround && !traversing && !bot._climb && !bot._boost && typeof m3 === "function"){
        var gFall = m3(), trFall = typeof nadeTraceFn === "function" ? nadeTraceFn() : null;
        if(gFall && trFall){
          var fallNext = globalThis.playerMotionTick(carriedMotion, {x:0, y:0, speed:0, crouch:!!bot.crouching, jump:false, brake:true}, trFall, NADE_P);
          var fallRad = m3Radar(gFall, fallNext.x, fallNext.y), fallArea = navAt(fallRad[0], fallRad[1], fallNext.z);
          commitPhysicalMotion(bot, fallNext, fallRad, fallArea);
        }
      } else if(!(traversing && carriedMotion?.onGround)){
        moveSetPhysicalMotion(bot,null);
      }
      if(physicalRoute) moveSpeed(bot,0,"physical-contact");
    }
    moveSetX(bot, bot.baseX);
    moveSetY(bot, bot.baseY);
  }


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function moveSetPhysicalMotion(bot, value){ bot._pmotion = value; }
function moveSetHold(bot, value){ return bot._hold = value; }
function moveSetOffNav(bot, value){ return bot._offNav = value; }
function moveSetUnstickT(bot, value){ return bot._unstickT = value; }
function moveSetHeading(bot, value){ return bot.heading = value; }
function moveSetLastStepTick(bot, value){ return bot.lastStepTick = value; }
function moveSetOnStairs(bot, value){ return bot.onStairs = value; }
function moveSetStuckTicks(bot, value){ return bot.stuckTicks = value; }
function tickStepRoundReset(b){ b._stepDist = 0; b._stepP = null; b._progPath = null; b._np = null; botPrevFace(b, undefined); }
