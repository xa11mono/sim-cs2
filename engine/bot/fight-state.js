// [хозяева: afterKillMove, decideAction, decideActionR, fightHoldOff, fightHoldOffDo, fightReset, fightResetDo, fightState, fightStateDo, findCover] (v525, «одно решение — одно место», №4 шаг 1) режим боя бота (state: patrol / hold / engage / retreat) пишется только здесь; причина —
// b._stateWhy (подпись на экране, запись матча). Решают по-прежнему разные механики (оценка decideAction, «врага не видно», после фрага,
// нож) — они зовут эту функцию, а не пишут поле сами. Перестрелку (_fc) снаружи снимает только fcEnd (fight)
function fightStateDo(b, next, why){ b.state = next; b._stateWhy = why; b._stateWhyT = tick; }
// (17.11, перестройка — модули) запись в журнал решений (trace) — здесь, у хозяина (было: 645 подменял функцию обёрткой)
function fightState(b, next, why){
  if(typeof intentProposeFight === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentProposeFight(b, next, why);
  }
  var was = b && b.state; var r = fightStateDo.apply(this, arguments);
  if(b && typeof intentShadowRecord === "function" && INTENT_MODE === "shadow"){
    intentShadowRecord(b, "fight", String(next), next === "retreat" ? 10 : 9, "legacy:fightState", true, why);
  }
  if(b && next !== was) dlog(b, "бой", (was || "-") + " → " + next + (why ? " — " + why : ""), "_dlog2"); return r;
}
// (15.11, перестройка, фаза 3 — канал боя, шаг 1) режим боя state и «держит угол» holding (владелец 15.11: держит угол — бой) пишут только
// файлы боя 470–510; остальные — через интерфейс: fightReset(b) — сброс к новому раунду / песочница (round, sandbox), fightHoldOff(b, причина) —
// снять удержание (нож — 450, огонь — 535). Причина снятия — b._holdWhy.
function fightResetDo(b){ b.state = "patrol"; b.holding = false; }
function fightHoldOffDo(b, why){ b.holding = false; b._holdWhy = why; }
function fightReset(b){
  if(typeof intentReleaseFight === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentReleaseFight(b, "reset");
  }
  return fightResetDo(b);
}
function fightHoldOff(b, why){
  if(typeof intentReleaseFight === "function" && typeof INTENT_MODE !== "undefined" && INTENT_MODE === "active"){
    return intentReleaseFight(b, "holdOff", why);
  }
  return fightHoldOffDo(b, why);
}
// (Р3.2, канал «бой», шаг 2) ответ оценки режима боя с причинами: RS — сработавшие поправки оценок (в порядке вычисления; арифметика прежняя);
// decideAction — прежний ответ «режим» для старых вызовов
function decideAction(bot, nearestDist, alliesNear, enemiesSeen){ return decideActionR(bot, nearestDist, alliesNear, enemiesSeen).state; }
function decideActionR(bot, nearestDist, alliesNear, enemiesSeen){ var RS = [];
  var hpFrac = Math.max(0, bot.hp)/100;
  // было enemiesSeen - alliesNear — себя не считали, и КАЖДАЯ дуэль 1 на 1
  // выглядела как "меньшинство" → отступление. Теперь 1v1 — это 0.
  var outnumbered = enemiesSeen - (alliesNear + 1);
  var inRange = nearestDist <= bot.weapon.range;

  var holdScore    = 0.45 + 0.20*(inRange?1:0) + 0.20*hpFrac - 0.15*Math.max(0,outnumbered);
  var engageScore  = 0.35 + 0.30*hpFrac - 0.25*Math.max(0,outnumbered) - 0.15*Math.max(0,nearestDist/bot.weapon.range-0.5);
  var retreatScore = 0.15 + 0.50*(1-hpFrac) + 0.20*Math.max(0,outnumbered);
  // plan §3: on stairs, "приоритет не задерживаться" — holding an angle mid-staircase
  // isn't an option a real player takes, so take it off the table entirely rather
  // than just making it score worse (a bad-enough alternative could still win otherwise).
  if(bot.onStairs) { RS.push("bot.onStairs"); holdScore = -Infinity; }
  // роумер играет от информации: увидел — охотнее уходит, чем лезет в дуэль
  // план §5: роль и оружие — это веса в той же формуле, а не отдельный код
  var r = ctRoleRead(bot), wk = bot.weapon && bot.weapon.key;
  if(r === "roamer"){ RS.push("ctRoleNow === 'roamer'"); retreatScore += 0.12; engageScore -= 0.05; }
  // (5) клатч T: один против нескольких — дуэли по одной. Видно/известно двоих
  // рядом — отойти за укрытие и взять следующего отдельно (кроме дефуза: тогда надо идти)
  if(bot.team === "T" && aliveCount("T") === 1 && aliveCount("CT") >= 2 && tick - (bot._defuseHeard||-9999) > 110){
    var LKc = kvLast("T");
    var kN = 0; for(var eC2 in LKc){ var q2 = LKc[eC2]; if(tick - q2.tick < 3*TICK_HZ && DM.hypot(q2.x-bot.x, q2.y-bot.y) < 700) kN++; }
    if(Math.max(enemiesSeen, kN) >= 2){ RS.push("Math.max(enemiesSeen, kN) >= 2"); retreatScore += 0.4; engageScore -= 0.3;
      if(bot._tcV !== roundNum){ bot._tcV = roundNum; voiceLog("T", "tcl"+roundNum, bot.id, "я один против "+aliveCount("CT")+" — не беру двоих сразу, по одному"); } }
  }
  // (1) мидер/роумер CT против группы T на миде: раньше "союзников рядом" считались
  // все в 550px (стоят на сайте за стеной и помочь не могут) — и мидер держал
  // дуэль против 3–5 T. Считаем тех, кто реально рядом на размен (≤300px);
  // известно 2+ T, а разменять некому — отходит, а не стоит насмерть
  if(bot.team === "CT" && (r === "mid" || r === "roamer") && !(bomb && bomb.state === "planted")){
    var LKo = kvLast("CT"), knownF = 0;
    for(var eO in LKo){ var qO = LKo[eO]; if(tick - qO.tick < 4*TICK_HZ && nearP(qO.x, qO.y, qO.z, bot.x, bot.y, bot.z, 800) && bots.some(function(o){ return o.id === eO && o.alive; })) knownF++; }
    knownF = Math.max(knownF, enemiesSeen);
    var tradeM = bots.filter(function(o){ return o !== bot && o.alive && o.team === bot.team && nearP(o.x, o.y, o.z, bot.x, bot.y, bot.z, TRADE_R); }).length;
    if(knownF >= 2 && knownF > tradeM + 1){ RS.push("knownF >= 2 && knownF > tradeM + 1"); retreatScore += 0.35 + 0.1*(knownF - tradeM - 2); engageScore -= 0.25; holdScore -= 0.1;
      var nearMidMo = typeof GEO !== "undefined" && GEO.ctMid && DM.hypot(bot.x - GEO.ctMid.x, bot.y - GEO.ctMid.y) < 620;
      if(bot._moV !== roundNum){ bot._moV = roundNum; voiceLog("CT", "mo"+bot.id+roundNum, bot.id, "их "+knownF+(nearMidMo ? " на миде" : " здесь")+", я один — отхожу, не дуэлю"); } }
  }
  // (v154) ценность дуэли. По демкам: у про в момент смерти в 71–77% рядом (≤350px)
  // есть свой на размен, у ботов было 38–54% — боты дерутся в одиночку.
  var dv = duelContext(bot, enemiesSeen, alliesNear);
  if(!dv.forced){
    if(dv.trade === 0 && !dv.hurtFoe){ RS.push("dv.trade === 0 && !dv.hurtFoe"); engageScore -= 0.18; retreatScore += 0.10; holdScore += 0.04; }
    if(dv.up){ RS.push("dv.up"); engageScore += 0.08; }
    // (изоляция, F-A) AWP на линии — штраф выходу; снят, если по гипотезе он ослеплён своей флешкой (команда видела хлопок у него на виду) —
    // действие по гипотезе, как у про (выглянуть на AWP после своей флешки), а не по настоящему остатку ослепления
    if(dv.awpLine && !dv.flashHyp){ RS.push("dv.awpLine && !dv.flashHyp"); engageScore -= 0.12; holdScore += 0.05; }
    // по демкам первым в раунде у T гибнет энтри (22%), лёркер — 13%, AWP — 4%;
    // у ботов было: лёркер 25%, AWP 9%, энтри 9%. Лёркер играет от инфы и
    // тайминга, а не от дуэлей; AWP T в дефолте — не первая жертва
    if(bot.team === "T" && r === "lurker"){ RS.push("bot.team === 'T' && r === 'lurker'"); engageScore -= 0.22; retreatScore += 0.14; }
    if(bot.team === "T" && wk === "AWP"){ RS.push("bot.team === 'T' && wk === 'AWP'"); engageScore -= 0.08; retreatScore += 0.05; }
  }
  if(r === "anchorA" || r === "anchorB"){ RS.push("опорник держит, ждёт помощь"); holdScore += 0.15; retreatScore -= 0.05; } // опорник держит, ждёт помощь
  // (v440, док 27.10, р8: носитель с 22 HP держал угол и ждал файта) носитель бомбы не лезет в дуэль, пока есть кому разменять / донести:
  // те же веса, что у сейва (−0,25 / +0,25) — бомба дороже фрага
  if(bomb && bomb.state === "carried" && bomb.carrier === bot && aliveCount(bot.team) > 1){ RS.push("bomb && bomb.state === 'carried' && bomb.carrier === bot && aliveCount(bot.team) > 1"); engageScore -= 0.25; retreatScore += 0.25; }
  if(r === "entry"){ RS.push("энтри лезет в первую дуэль"); engageScore += 0.15; }                                          // энтри лезет в первую дуэль
  if(r === "lurker"){ RS.push("r === 'lurker'"); holdScore += 0.08; }
  if(wk === "AWP" || wk === "SSG" || (bot.weapon && bot.weapon.scoped)){ RS.push("снайперки/прицел — дальняя линия"); holdScore += wk === "AWP" ? 0.15 : 0.08; engageScore -= wk === "AWP" ? 0.10 : 0.05; } // снайперки/прицел — дальняя линия
  var ws = bot.weapon ? bot.weapon.slot : null;
  if(wk === "MAC10" || wk === "MP9" || wk === "UMP" || wk === "MP7" || wk === "P90" || (ws === "secondary" && wk !== "DEAGLE")){ RS.push("SMG/пистолеты — сближаться"); engageScore += 0.08; } // SMG/пистолеты — сближаться
  if(bot.team === "T" && teamTac.T && teamTac.T.saving && !(bomb && bomb.state === "planted")){ RS.push("сейв T — не лезть в дуэли"); engageScore -= 0.25; retreatScore += 0.25; } // сейв T — не лезть в дуэли
  if(bot.team === "CT" && teamTac.CT && teamTac.CT.preSave && !(bomb && bomb.state === "planted")){ RS.push("bot.team === 'CT' && teamTac.CT && teamTac.CT.preSave && !(bomb && bomb.state === 'planted"); engageScore -= 0.25; retreatScore += 0.25; }
  // враг ранен ("он на 20") — не отходить, а добивать
  // (v547, ответ владельца 10.11: «на сейве добивать раненого — нет: стрельба раскроет позицию, придут зажимать, потеря девайса») — не на сейве
  var savingD = taskAlive(bot) && taskProp(bot._task.tag, "saveTask");
  if(bot._nearestEnemyBot && !savingD){ var HTd = teamIntel[bot.team].hurt, hk = HTd && HTd[bot._nearestEnemyBot.id];
    if(hk && hk.hp <= 35 && tick - hk.tick < 10*TICK_HZ){ RS.push("hk && hk.hp <= 35 && tick - hk.tick < 10*TICK_HZ"); engageScore += 0.2; retreatScore -= 0.15; } }
  // после планта T держат бомбу, CT обязаны идти — время важнее HP
  if(bomb && bomb.state === "planted"){
    if(bot.team === "T"){ RS.push("bot.team === 'T'"); holdScore += 0.12; }
    else if(teamTac.CT && teamTac.CT.saving){ RS.push("сейв — не лезть в дуэли"); engageScore -= 0.25; retreatScore += 0.25; } // сейв — не лезть в дуэли
    else { RS.push("иначе: сейв — не лезть в дуэли"); engageScore += 0.15; retreatScore -= 0.20; holdScore -= 0.30; } // CT не могут "пересидеть" — надо идти на бомбу
  }
  // ---- цель важнее HP: у кого задача по бомбе, тот не бегает туда-сюда ----
  var ttT = teamTac.T;
  if(bot.team === "T" && bomb){
    if(bomb.state === "carried" && bomb.carrier === bot && ttT && ttT.phase !== "setup"){ RS.push("носитель на выходе — ставить"); retreatScore -= 0.5; } // носитель на выходе — ставить
    else if(bomb.state === "carried" && bomb.carrier === bot){
      // план §11.1 п.7: с бомбой не "всегда беги" — если рядом тиммейт для трейда,
      // играет как обычно; если изолирован — бомба дороже ещё одного фрага
      var mate = bots.some(function(o){ return o !== bot && o.alive && o.team === "T" && nearP(o.x, o.y, o.z, bot.x, bot.y, bot.z, TRADE_R); });
      if(!mate){ RS.push("!mate"); engageScore -= 0.2; retreatScore += 0.15; }
    }
    if(bomb.state === "planted"){
      var someoneDefusing = tick - (bot._defuseHeard||-9999) < 110; // слышал дефуз (реальный или фейк)
      if(someoneDefusing){ RS.push("дефузят — любой ценой сбить дефуз"); engageScore += 0.4; retreatScore -= 0.6; }   // дефузят — любой ценой сбить дефуз
      else { RS.push("иначе: дефузят — любой ценой сбить дефуз"); retreatScore -= 0.25; }                                        // держим бомбу, а не убегаем
    }
  }
  if(bot._smokePush && tick < bot._smokePush.until){ RS.push("bot._smokePush && tick < bot._smokePush.until"); holdScore -= 0.2; engageScore += 0.05; }
  // только что на этом углу убили тиммейта, а стрелка не видели — не выходить туда же
  if(knowAvoidPeekNear(bot, bot)){ RS.push("knowAvoidPeekNear(bot, bot)"); engageScore -= 0.25; holdScore += 0.1; }
  // сбивает плант — время важнее всего: лезет в дуэль, не отходит
  if(typeof intentConstraintHas === "function" && intentConstraintHas(bot, "stopPlant")){ RS.push("intentConstraintHas(bot, 'stopPlant')"); engageScore += 0.3; holdScore -= 0.15; retreatScore -= 0.25; }
  // раздел 14: перезаряжается посреди боя — не высовываться, уйти за угол
  if(bot._reloading){ RS.push("bot._reloading"); retreatScore += 0.35; engageScore -= 0.35; holdScore -= 0.1; }
  // ---- раздел 11: командная информация в весах ----
  // тиммейт только что погиб рядом — идти разменивать, а не прятаться
  if(tradeAlert(bot)){ RS.push("tradeAlert(bot)"); engageScore += 0.2; retreatScore -= 0.15; }
  // команда знает, что рядом стак (2+ врагов), а своих меньше — в одиночку в дуэль не лезть
  var nearEst = intelEstimate(bot.team, bot.x, bot.y, 500, 4*64);
  if(nearEst.n >= 2 && alliesNear + 1 < nearEst.n){ RS.push("nearEst.n >= 2 && alliesNear + 1 < nearEst.n"); engageScore -= 0.15; holdScore += 0.08; }
  // ---- инициатива: бесконечно стоять нельзя ----
  // Держать угол без контакта становится всё менее выгодно (через 3с каждая
  // секунда −0.04, до −0.35) — рано или поздно бот либо идёт дальше по своим
  // делам, либо сам пикает. T без планта под конец раунда давит (время против
  // них), CT с бомбой на карте и так обязаны идти.
  if(bot.holding && bot.holdSinceTick > 0){ RS.push("bot.holding && bot.holdSinceTick > 0");
    var heldSec = (tick - bot.holdSinceTick)/TICK_HZ;
    holdScore -= Math.min(0.35, 0.04*Math.max(0, heldSec - 3));
  }
  if(bot.team === "T" && bomb && bomb.state !== "planted"){
    var secL = ROUND_TIME_SEC - (simTime - roundStartTime);
    if(secL < 30){ RS.push("secL < 30"); engageScore += 0.25; holdScore -= 0.2; retreatScore -= 0.2; }
    // раздел: "T не слишком сильно пытаются взять бомбу, предпочитают холдить
    // углы" — на выходе/постпланте до закладки T должны продавливать контакт,
    // а не садиться в оборону, как только увидели первого CT
    if(ttT && ttT.phase !== "setup"){ RS.push("ttT && ttT.phase !== 'setup'"); engageScore += 0.10; holdScore -= 0.06; }
  }

  // раздел 12: анти-эко — у нас закуп, у них эко: не лезть в упор (там пистолет
  // опасен), держать дистанцию, где винтовка сильнее; не давать "геройский" пик
  // (v559, В76 ч.5) — цель раунда команды «выиграть, не отдав винтовок» (roundGoal, economy), одно место вместо своей проверки закупов
  if(roundGoal(bot.team) === "keepGuns"){
    if(nearestDist < 220){ RS.push("nearestDist < 220"); retreatScore += 0.12; engageScore -= 0.08; }
    else { RS.push("иначе: nearestDist < 220"); holdScore += 0.08; engageScore -= 0.04; }
  }
  // раздел 12: клатч (1 против 2+). Изоляция дуэлей — видит двоих сразу →
  // уйти из линии и ловить по одному; CT до планта время на его стороне —
  // не лезть, держать и тянуть время; T после планта — сидеть и ждать звук дефуза
  var myAlive = aliveCount(bot.team), theirAlive = aliveCount(bot.team === "CT" ? "T" : "CT");
  if(myAlive === 1 && theirAlive >= 2){
    if(enemiesSeen >= 2){ RS.push("enemiesSeen >= 2"); retreatScore += 0.30; engageScore -= 0.15; }
    else if(enemiesSeen === 1){ RS.push("enemiesSeen === 1"); engageScore += 0.05; }
    if(bot.team === "CT" && bomb && bomb.state !== "planted"){ RS.push("bot.team === 'CT' && bomb && bomb.state !== 'planted'"); holdScore += 0.12; engageScore -= 0.08; }
    if(bot.team === "T" && bomb && bomb.state === "planted"){ RS.push("bot.team === 'T' && bomb && bomb.state === 'planted'"); holdScore += 0.10; }
    // T один до планта: цель — поставить бомбу; дальних дуэлей избегает,
    // стреляет, только если враг совсем рядом
    if(bot.team === "T" && bomb && bomb.state !== "planted" && (bomb.state !== "carried" || bomb.carrier === bot)){
      if(nearestDist > 230){ RS.push("nearestDist > 230"); engageScore -= 0.25; retreatScore += 0.15; holdScore -= 0.05; }
    }
  }
  if(bot.prof){ RS.push("bot.prof");
    var pa = prof(bot, "aggr"), pd = prof(bot, "disc"), pr = prof(bot, "risk");
    engageScore += (pa-0.5)*0.24;
    holdScore   += (pd-0.5)*0.12 - (pa-0.5)*0.08;
    retreatScore+= (0.5-pr)*0.12*(1-hpFrac+0.3);
    // враг, про которого известно, что он агрессивно пикает, — пусть сам выйдет под прицел
    var ne = bot._nearestEnemyBot;
    if(ne && aggrRate(ne.id, bot.team) > 1.3){ RS.push("ne && aggrRate(ne.id) > 1.3"); holdScore += 0.06; engageScore -= 0.03; }
  }
  var best = "hold", bestScore = holdScore;
  if(engageScore > bestScore){ best = "engage"; bestScore = engageScore; }
  if(retreatScore > bestScore){ best = "retreat"; bestScore = retreatScore; }
  bot._actS = [holdScore, engageScore, retreatScore];   // (v525) для причины решения
  return {state: best, why: RS, scores: [holdScore, engageScore, retreatScore]};
}

// ---- после фрага: AWP меняет угол, агрессивный добирает, остальные — как было ----
// Раньше снайпер после килла оставался на том же угле (или сдвигался на пару
// шагов, если стоял на посту) — второй T выходил туда, где у AWP уже стоит
// прицел, но и знал, где он. У про AWP после выстрела почти всегда уходит:
// отскок за укрытие и новый угол на ту же линию (кроссом к старому). Рисковый
// снайпер иногда (≤1 раз за раунд) репикает тот же угол — ставка на то, что
// его не ждут. Агрессивный рисковый игрок с винтовкой, наоборот, добирает:
// выходит на место фрага за вторым, пока тот перезаряжается/не готов.
// сход с позиции после фрага: цель мертва — "смотрю на угол, где только что
// видел врага" (hold по lastIntel) держал бота на месте ещё ~3с, и новый пост
// не срабатывал. Снимаем бой-удержание, чтобы он реально ушёл.
function leaveHold(b){ fightState(b, "patrol", "после фрага — ухожу с угла"); b.holding = false; placeStance(b, false, "leave-hold"); engagementSetDecisionTick(b, tick); }
// (v156) решение после фрага — только по тому, что команда знает (ЛИП ≤5с),
// а не по настоящим позициям врагов
function postKillDecide(sh, tg, vp, here){
  if(!taskCanSet(sh, "repos")) return false;   // (v378) идёт по задаче важнее перестановки — арбитр места
  var known = [], LK = kvLast(sh.team);
  for(var eid in LK){ var q = LK[eid]; if(eid === tg.id || tick - q.tick > 5*TICK_HZ) continue;
    if(!bots.some(function(o){ return o.id === eid && o.alive; })) continue;
    if(nearP(q.x, q.y, q.z, vp.x, vp.y, vp.z, 700) || nearP(q.x, q.y, q.z, sh.x, sh.y, sh.z, 700)) known.push({id:eid, x:q.x, y:q.y}); }
  var mates = bots.filter(function(o){ return o !== sh && o.alive && o.team === sh.team && nearP(o.x, o.y, o.z, sh.x, sh.y, sh.z, TRADE_R); }).length;
  var my = aliveCount(sh.team), their = aliveCount(tg.team);
  var HT = teamIntel[sh.team] && teamIntel[sh.team].hurt, hurtK = known.some(function(k){ var h = HT && HT[k.id]; return h && h.hp <= 40 && tick - h.tick < 8*TICK_HZ; });
  var tPP = sh.team === "T" && bomb && bomb.state === "planted";
  var ctMust = sh.team === "CT" && bomb && bomb.state === "planted";
  var pa = prof(sh, "aggr"), seed = tick*53 + (sh.id.charCodeAt(sh.id.length-1)||0)*17;
  // 1) откат: их рядом двое и больше (и нас тут меньше), или мало HP — уйти с засвеченной точки
  if(!ctMust && ((known.length >= 2 && known.length > mates) || sh.hp <= 45)){
    var dvx = here.x - vp.x, dvy = here.y - vp.y, dvl = Math.max(1, DM.hypot(dvx, dvy));
    var back = walk({x: here.x + dvx/dvl*170, y: here.y + dvy/dvl*170});
    var hide = [vp].concat(known.map(function(k){ return {x:k.x, y:k.y}; })), akT = coverThreats(sh, hide);
    var np = pickSpots("pkb"+sh.id, back, 4, {noCache:true, rMin:0, rMax:200, minGap:50, see: sh.post && sh.post.look ? [sh.post.look] : [], hideFrom:hide})
      .filter(function(p){ return DM.hypot(p.x-here.x, p.y-here.y) > 70; }); np = coverPick(np, coverZ(sh), akT);   // (18.11) общая проверка укрытия (fight)
    if(np){
      if(intentProposeTask(sh, np, vp, true, "repos:back", { renew: true, renewWhy: "afterkill" }).ok && sh.post && sh.post.tag === "repos:back"){ taskSetProbeLock(sh, 0); leaveHold(sh); taskKeep(sh, tick + 4*TICK_HZ, "afterkill");
        logEvent(sh.id+": после фрага откат — "+(sh.hp <= 45 ? "мало HP" : "их ещё "+known.length+" рядом")); return true; }
    }
  }
  // 2) добор: известный враг рядом один (или ранен), сам цел, патроны есть, не ослеплён — контекстная оценка вместо слепой монетки (B5)
  var minAmmo = Math.max(3, Math.ceil(((sh.weapon && sh.weapon.mag) || 20) * 0.2));
  if(!tPP && known.length <= 1 && sh.hp > 50 && !sh._reloading && (sh.ammo || 0) >= minAmmo && tick >= (sh.blindUntil || 0) && (mates >= 1 || my > their || hurtK || ctMust)){
    var tgt = known[0] ? {x:known[0].x, y:known[0].y} : vp;
    if(!smokeBlocks(sh.x, sh.y, tgt.x, tgt.y)){
      var pushScore = (ctMust ? 2.0 : 0) + (hurtK ? 1.8 : 0) + (mates >= 1 ? 1.4 : 0) + (my > their ? 0.9 : 0) + (sh.hp >= 75 ? 0.6 : 0) + (pa - 0.5) * 1.2;
      var doPush = pushScore >= 2.2 || (pushScore >= 1.3 && hashRand(seed) < (pushScore - 1.3) / 0.9);
      if(doPush){
        var sw = pickSpots("pkp"+sh.id, vp, 4, {noCache:true, rMax:150, minGap:40, see:[tgt]})
          .filter(function(p){ return DM.hypot(p.x-here.x, p.y-here.y) > 60; })[0] || vp;
        if(setPostRenewSafe(sh, "afterkill", sw, tgt, true, "repos:push")){ leaveHold(sh); taskKeep(sh, tick + 3*TICK_HZ, "afterkill");
          logEvent(sh.id+": после фрага добирает — "+(known.length ? "второй рядом" : "дальше по месту фрага")); return true; }
      }
    }
  }
  return false;
}
function afterKillMove(sh, tg, w){
  if(!sh.alive || sh.planting || sh.defusing) return false;   // (v370) носитель — как все (v368)
  if(tg && typeof aliveCount === "function" && aliveCount(tg.team) === 0){
    if(typeof leaveHold === "function") leaveHold(sh);
    if(sh.team === "CT" && bomb && bomb.state === "planted"){
      fcEnd(sh, "конец: все враги убиты — бегом к бомбе");
      if(sh.post && taskProp(sh.post.tag, "repos")) intentReleaseTask(sh);
    }
    return false;
  }
  if(afterKillReact(sh, tg, w)) return true;
  if(hlHot(sh)) return false;   // (v447) в ударе — не уходит в укрытие, держит линию на следующего
  if((sh._visible||[]).some(function(o){ return o.alive && o !== tg; })) return false;   // ещё кого-то видит — стреляет (движение в бою — fightCycleTick)
  return killMoveCover(sh, tg);
}
// (v370, владелец: «про после убийства пытаются дойти до укрытия… не стоят») демки: за 2 с после убийства убийца сместился
// на медиану 67 (Mirage) / 73 (Ancient) ед. карты и стоит на месте только в 8 %; у ботов на снимках — 46 ед. и 23 %. Если особой
// реакции (сейв, AWP, смена угла при известных врагах) нет — с места убийства в укрытие в KILL_MOVE ед., откуда не видно места,
// где упал враг (оттуда разменивают), но видно то, что он держал; 2 с, потом обратно к задаче
function carrierForwardUnsafe(sh, pt){
  if(!sh || !pt || sh.team !== "T") return false;
  var tt = teamTac && teamTac.T;
  if(!tt || tt._carId !== sh.id || !tt.site || !SITES || !SITES[tt.site]) return false;
  var S0 = SITES[tt.site];
  if(typeof siteAssess === "function" && siteAssess("T", tt.site).level === "empty") return false;
  var w1 = bots.filter(function(o){
    return o.team === sh.team && o.alive && o !== sh && (o.tRole === "entry" || o.tRole === "support") && (!o.post || o.post.tag !== "endhunt");
  });
  if(!w1.length) return false;
  var minW1 = Math.min.apply(null, w1.map(function(o){ return DM.hypot(o.x - S0.x, o.y - S0.y); }));
  var dPt = DM.hypot(pt.x - S0.x, pt.y - S0.y);
  var dHere = DM.hypot(sh.x - S0.x, sh.y - S0.y);
  var onSiteFn = function(o){ return typeof inSiteControl === "function" ? inSiteControl(tt.site, o) : onSite(S0, o.x, o.y); };
  if(onSite(S0, pt.x, pt.y) && !w1.some(onSiteFn)) return true;
  return dPt < dHere - 20 && dPt < Math.max(540, minW1 + 80) && dPt < minW1 + 80;
}
function setPostRenewSafe(sh, why, pt, look, hold, tag){
  if(carrierForwardUnsafe(sh, pt)) return false;
  var prev = sh.post ? { x: sh.post.x, y: sh.post.y, z: sh.post.z, look: sh.post.look, hold: sh.post.hold, tag: sh.post.tag } : null;
  var r = intentProposeTask(sh, pt, look, hold, tag, { renew: true, renewWhy: why });
  if(!r.ok || !sh.post || sh.post.tag !== tag) return false;
  if(carrierForwardUnsafe(sh, sh.post)){
    if(prev && !carrierForwardUnsafe(sh, prev)){
      var rBack = intentProposeTask(sh, {x: prev.x, y: prev.y, z: prev.z}, prev.look, prev.hold, prev.tag, Object.assign({}, { expectedTags: [tag], fallbackClear: true }, { yield: true }));
      if(!rBack || !rBack.ok) intentReleaseTask(sh);
    } else {
      intentReleaseTask(sh);
    }
    return false;
  }
  return true;
}
function killMoveCover(sh, tg){
  if(sh.team === "CT" && bomb && bomb.state === "planted" && aliveCount("T") === 0) return false;
  if(!taskCanSet(sh, "repos:killmove")) return false;   // (v378) идёт по задаче важнее — арбитр места
  if(sh._contact) contactSetContact(sh, null);   // выход на контакт закончен — враг, на которого выходил, убит (иначе пост контакта держал его на месте)
  var hereK = {x:sh.x, y:sh.y}, vpK = {x:tg.x, y:tg.y}, lkK = sh.post && sh.post.look ? sh.post.look : vpK, seeK = sh.post && sh.post.look ? [sh.post.look] : [];
  var covThK = typeof coverThreats === "function" ? coverThreats(sh, [vpK]) : [vpK];
  var candsK = pickSpots("kmv"+sh.id, hereK, 8, {noCache:true, rMin:KILL_MOVE[0], rMax:KILL_MOVE[1], minGap:30, hideFrom:covThK, see:seeK})
    .filter(function(q){ return DM.hypot(q.x-hereK.x, q.y-hereK.y) >= KILL_MOVE[0] && !carrierForwardUnsafe(sh, q) && !(typeof spotTaken === "function" && spotTaken(sh, q)); });
  if(typeof coverPick === "function" && candsK.length > 1){
    var safeK = coverPick(candsK, typeof coverZ === "function" ? coverZ(sh) : function(q){ return q.z != null ? q.z : sh.z; }, covThK);
    if(safeK) candsK = [safeK].concat(candsK.filter(function(q){ return q !== safeK; }));
  }
  var okK = false;
  for(var ki = 0; ki < candsK.length; ki++){
    if(setPostRenewSafe(sh, "afterkill", candsK[ki], lkK, true, "repos:killmove")){ okK = true; break; }
    if(sh._task && sh._task.t0 === tick) break;
  }
  if(!okK) return false;
  taskSetProbeLock(sh, 0); fcEnd(sh, "конец: враг убит — иду дальше");   // перестрелка с убитым кончилась — цикл «линия/укрытие» не держит на месте
  leaveHold(sh); taskKeep(sh, tick + 2*TICK_HZ, "afterkill");
  return true;
}
function afterKillReact(sh, tg, w){
  // (9) на сейве убил — позиция засвечена (звук выстрела, килфид): уходит на
  // другое укрытие, откуда не видно место убийства и старую точку
  if(sh.post && taskProp(sh.post.tag, "saveTask") && sh._saveSpot){
    var hereS = {x:sh.x, y:sh.y}, vpS = {x:tg.x, y:tg.y};
    var altS = pickSpots("svmv"+sh.id, hereS, 4, {noCache:true, rMin:170, rMax:480, minGap:60, hideFrom:[vpS, hereS]})
      .filter(function(q){ return DM.hypot(q.x-hereS.x, q.y-hereS.y) > 150 && !hasLOS(q.x, q.y, vpS.x, vpS.y, q.z != null ? q.z : sh.z, tg.z != null ? tg.z : sh.z); })[0];
    if(altS){ retakeSetSaveSpot(sh, altS); logEvent(sh.id+": на сейве — меняю позицию после фрага ("+calloutName(altS.x, altS.y)+")"); return true; }
  }
  // (v248) враги рядом — по тому, что команда знает (ЛИП ≤ 5 с, живые по киллфиду), а не настоящие позиции
  var LKk = kvLast(sh.team), foesNear = [];
  for(var eK in LKk){ var qK = LKk[eK]; if(eK === tg.id || tick - qK.tick > 5*TICK_HZ || DM.hypot(qK.x-sh.x, qK.y-sh.y) >= 1400) continue;
    if(bots.some(function(o){ return o.id === eK && o.alive; })) foesNear.push({id: eK, x: qK.x, y: qK.y}); }
  var sndNearF = typeof threatSounds === "function" ? threatSounds(sh, 3*TICK_HZ) : [];
  sndNearF.forEach(function(sn){
    if(!sn || sn.src === tg.id || hearIsNadeObj(sn) || DM.hypot(sn.x - sh.x, sn.y - sh.y) >= 850) return;
    if(!foesNear.some(function(f){ return (sn.src && f.id === sn.src) || DM.hypot(f.x - sn.x, f.y - sn.y) < 160; })){
      foesNear.push({id: sn.src || ("snd:" + Math.round(sn.x)), x: sn.x, y: sn.y});
    }
  });
  if(!foesNear.length) return false;   // (v370) без известных врагов — в укрытие (killMoveCover)
  var mates = bots.filter(function(o){ return o !== sh && o.alive && o.team === sh.team && nearP(o.x, o.y, o.z, sh.x, sh.y, sh.z, TRADE_R); }).length;
  // ещё кого-то видит прямо сейчас — продолжает стрелять, не бегает
  if((sh._visible||[]).some(function(o){ return o.alive && o !== tg; })) return false;
  var pa = prof(sh, "aggr"), pr = prof(sh, "risk"), pd = prof(sh, "disc");
  var vp = {x:tg.x, y:tg.y}, here = {x:sh.x, y:sh.y};
  var myR = aliveCount(sh.team), theirR = aliveCount(tg.team);
  var HT_r = teamIntel[sh.team] && teamIntel[sh.team].hurt;
  if(w && w.key === "AWP"){
    if(pa > 0.7 && pr > 0.7 && sh.hp > 60 && (sh.ammo || 0) > 0 && tick >= (sh.blindUntil || 0) &&
       foesNear.length <= 1 && (mates >= 1 || myR >= theirR) && sh._repeeked !== roundNum && hashRand(tick*37 + sh.id.charCodeAt(1)*5) < 0.35){
      sh._repeeked = roundNum;
      logEvent(sh.id+" (AWP): рискует — остаётся на том же угле");
      return true;
    }
    // новая точка: та же линия под другим углом, и не на виду у остальных
    // известных врагов (иначе по дороге его снимает второй)
    var others = [];
    for(var eidA in kvLast(sh.team)){ var eA = kvLast(sh.team)[eidA]; if(eidA !== tg.id && tick - eA.tick < 8*TICK_HZ && nearP(eA.x, eA.y, eA.z, sh.x, sh.y, sh.z, 1300)) others.push({x:eA.x, y:eA.y}); }
    // держал пост (опорник/линия) — новый угол должен видеть и то, что он держал
    var seeA = [vp]; if(sh.post && sh.post.look && sh.post.tag !== "repos") seeA.push(sh.post.look);
    var alt = pickSpots("awpr"+sh.id, here, 4, {noCache:true, rMin:100, rMax:260, minGap:60, see:seeA, hideFrom:others, cross:{from:here, pt:vp}});
    var ap = alt.filter(function(q){ return DM.hypot(q.x-here.x, q.y-here.y) > 90 && !carrierForwardUnsafe(sh, q); })[0];
    if(!ap) return false;
    taskSetProbeLock(sh, 0);
    if(!setPostRenewSafe(sh, "afterkill", ap, vp, true, "repos")) return false;   // (этап B, М2) отказ / перебит // пост перебит (размен/лайнап) — не уходит
    leaveHold(sh);
    taskKeep(sh, tick + Math.round((5 + 2*pd)*TICK_HZ), "afterkill");
    logEvent(sh.id+" (AWP): после фрага уходит с угла — новый угол, держит "+calloutName(vp.x, vp.y));
    return true;
  }
  // (смена позиции после фрага) убил с угла, а живых врагов рядом ещё хватает:
  // по нему есть инфа (килфид, звук) — следующий пойдёт на тот же угол или
  // зайдёт с другой стороны. Уходит чуть глубже, в укрытие от места убийства
  // и от известных врагов, но так, чтобы видеть тот же вход; до конца раунда
  // это его новая точка (роль больше не возвращает на старую)
  var pkR = postKillDecide(sh, tg, vp, here); if(pkR) return true;
  var foes700 = foesNear.filter(function(o){ return nearP(o.x, o.y, o.z, sh.x, sh.y, sh.z, 700); });
  var swingAmmo = Math.max(4, Math.ceil(((w && w.mag) || 20) * 0.25));
  var swingHurt = foes700.some(function(o){ var hk = HT_r && HT_r[o.id]; return hk && hk.hp <= 40 && tick - hk.tick < 8*TICK_HZ; });
  if(mates >= 1 && roundGoal(sh.team) !== "keepGuns" && pa >= 0.75 && pr >= 0.7 && sh.hp > 60 && !sh._reloading &&
     (sh.ammo || 0) >= swingAmmo && tick >= (sh.blindUntil || 0) && foes700.length >= 1 && foes700.length <= 2 &&
     !smokeBlocks(sh.x, sh.y, vp.x, vp.y) && (myR >= theirR || swingHurt) && hashRand(tick*41 + sh.id.charCodeAt(1)*3) < pa*0.6){
    var sw = pickSpots("swing"+sh.id, vp, 3, {noCache:true, rMax:140, minGap:40})[0] || vp;
    var nf = foesNear.slice().sort(function(a, c){ return DM.hypot(a.x-vp.x, a.y-vp.y) - DM.hypot(c.x-vp.x, c.y-vp.y); })[0];
    if(!setPostRenewSafe(sh, "afterkill", sw, {x:nf.x, y:nf.y}, true, "repos:swing")) return false;   // (этап B, М2)
    leaveHold(sh);
    taskKeep(sh, tick + 3*TICK_HZ, "afterkill");
    logEvent(sh.id+": агрессивно добирает после фрага — выходит за вторым");
    return true;
  }
  // (смена позиции после фрага) — после проверки агрессивного добора: раньше
  // шла первой и агрессивный стиль "убил — сразу за вторым" почти не срабатывал
  if(foesNear.length >= 1 && shiftHold(sh, vp, tg.id, "после фрага засветился")) return true;
  if(sndNearF.some(function(sn){
    if(!sn || sn.src === tg.id || hearIsNadeObj(sn) || DM.hypot(sn.x - sh.x, sn.y - sh.y) > 700) return false;
    var aSn = DM.atan2(sn.y - sh.y, sn.x - sh.x);
    return sh.facing == null || Math.abs(DM.wrapPi(aSn - sh.facing)) > Math.PI / 4;
  })){
    leaveHold(sh);
    if(typeof LOOK_REPLAN !== "undefined") LOOK_REPLAN[sh.team] = true;
    if(typeof lookMarkUrgent === "function") lookMarkUrgent(sh.team);
  }
  return false;
}
// уйти с засвеченного угла чуть глубже: скрыто от точки контакта и известных
// врагов, но видно тот же вход; до конца раунда это его новая точка
function shiftHold(sh, vp, exceptId, why, smokeUntil){
  if(!(sh.atPost && sh.post && sh.post.hold) || taskProp(sh.post.tag, "shiftHoldBusy")) return false;
  if(sh._hs && sh._hs.round === roundNum && tick - sh._hs.t < 8*TICK_HZ) return false;
  var here = {x:sh.x, y:sh.y}, knownE = [], LKs = kvLast(sh.team);
  for(var eH in LKs){ var qH = LKs[eH]; if(eH !== exceptId && tick - qH.tick < 10*TICK_HZ && nearP(qH.x, qH.y, qH.z, sh.x, sh.y, sh.z, 1400)) knownE.push({x:qH.x, y:qH.y}); }
  var dvx = here.x - vp.x, dvy = here.y - vp.y, dvl = Math.max(1, DM.hypot(dvx, dvy));
  var back = walk({x: here.x + dvx/dvl*170, y: here.y + dvy/dvl*170});
  var seeL = sh.post.look ? [sh.post.look] : [];
  var np = pickSpots("hs"+sh.id, back, 4, {noCache:true, rMin:0, rMax:200, minGap:50, see:seeL, hideFrom:[vp].concat(knownE)})
    .filter(function(q){ return DM.hypot(q.x-here.x, q.y-here.y) > 80 && !hasLOS(q.x, q.y, vp.x, vp.y, q.z != null ? q.z : sh.z, vp.z != null ? vp.z : sh.z); })[0];
  if(!np) return false;
  var lk0 = sh.post.look, tg0 = sh.post.tag;
  if(!intentProposeTask(sh, np, lk0, true, tg0, { renew: true, renewWhy: "afterkill" }).ok) return false;
  taskSetProbeLock(sh, 0);
  sh._hs = {round:roundNum, tag:tg0, pt:np, t:tick, smokeUntil: smokeUntil || 0};
  leaveHold(sh);
  knowAvoidPeek(sh, {x:vp.x, y:vp.y}, 6);
  logEvent(sh.id+": "+why+" — ухожу глубже ("+calloutName(np.x, np.y)+")");
  return true;
}
// ближайшее укрытие от конкретного врага: не видно его, дальше от него, чем
// бот сейчас, и первый шаг пути к укрытию не ведёт в его сторону
function findCover(b, foe){
  var dFoe = DM.hypot(foe.x-b.baseX, foe.y-b.baseY);
  var fa = DM.atan2(foe.y-b.baseY, foe.x-b.baseX);
  var C = [];
  NAVAREAS.forEach(function(z){
    if(NAV_BLOCKED[z.id] || !(zoneGraph[z.id]||[]).length) return;
    var c = zoneCentroid(z);
    var d = DM.hypot(c.x-b.baseX, c.y-b.baseY);
    if(d < 40 || d > 420) return;
    if(DM.hypot(c.x-foe.x, c.y-foe.y) <= dFoe + 20) return;
    var ca = DM.atan2(c.y-b.baseY, c.x-b.baseX);
    var dA = Math.abs(DM.wrapPi(ca - fa));
    if(dA < 1.3) return;
    C.push({x:c.x, y:c.y, z:z.z, d:d});
  });
  // (18.11) общий выбор укрытия (fight): от этого врага + известных + входов, где ждут; 3D, с шагом. Ближайшие 12 — проектное число (цена проверки)
  C.sort(function(p, q){ return p.d - q.d; });
  var best = coverPick(C.slice(0, 12), coverZ(b), coverThreats(b, [foe]));
  return best ? {x:best.x, y:best.y} : null;
}
function seenRecently(b, e){ var s = b._seenAt && b._seenAt[e.id]; return s != null && tick - s >= 0 && tick - s <= 8; }
