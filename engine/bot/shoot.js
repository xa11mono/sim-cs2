// [хозяева: aimSigma, fireVAcc, shootApplyPostKill, shootFlushDeferred, shotSetAmmo, shotSetBurstCount, shotSetLastShotTick, shotSetNextShotTick, shotSpread, tryShoot] (Б4) стрелять на ходу или сначала остановиться: выстрел, если попасть в корпус на текущей скорости не меньше FIRE_K от
// «стоя». Проектное число, подобрано по демкам (b4_shots.py: первый выстрел очереди у про — 60–65 % на точной скорости ≤ 34 %
// максимальной, 20–25 % до 60 %, остальное быстрее; медиана скорости 52–62 ед./с)
var FIRE_K = 0.7;
// (Б4) ошибка прицела игрока (рад) — по демкам про (b4_shots.py, Mirage, 66 тыс. выстрелов из винтовки по цели, видной по
// геометрии игры): попадание почти не зависит от дистанции, а зависит от того, как быстро цель идёт поперёк линии огня относительно
// стрелка (vr): ≤ 50 ед./с — 45→33 % (вблизи → > 1500 ед.), 50–120 — 35→24 %, 120–200 — 22→18 %, > 200 — ~10 %. Это ошибка в ед.
// у цели: σ ≈ √(A² + (L·vr)²), A ≈ 14 ед. (+ 2 на 1000 ед. дистанции), L ≈ 0,12 с — запаздывание прицела за целью. У бота A = 11:
// к ней добавляются разброс оружия и отдача, которые у про уже внутри (подобрано прогоном ПК 23: 14 → дуэль 0,34–0,38 с, 11 → 0,33,
// у про 0,30). vr — скорость сейчас (сглаженная за 0,25 с, как в замере про, удлиняла дуэли — прогон ПК 25). Навык — как раньше:
// aimErr (0,0045 + 0,02·(1,2 − навык)) относительно навыка 1,0. AIM_FLICK, AIM_HEAD_PISTOL — ниже, где применяются
var AIM_A = 11, AIM_AD = 0.002, AIM_LAG = 0.12, AIM_FLICK = 0.15, AIM_HEAD_PISTOL = 2.8;
function aimSigma(sh, tg, dist){
  var du = Math.max(8, dist)*PX_UNITS, sk = sh.skill || 1;
  var lx = (tg.x - sh.x)/Math.max(1, dist), ly = (tg.y - sh.y)/Math.max(1, dist);
  var rvx = ((tg.x - tg.px) - (sh.x - sh.px))*TICK_HZ, rvy = ((tg.y - tg.py) - (sh.y - sh.py))*TICK_HZ;
  var vr = Math.abs(rvx*(-ly) + rvy*lx)*PX_UNITS;
  var A = (AIM_A + AIM_AD*du) * (0.0045 + 0.020*Math.max(0, 1.2 - sk)) / 0.0085;
  return Math.sqrt(A*A + AIM_LAG*AIM_LAG*vr*vr) / du;
}
// (Б4) разброс оружия от скорости (рад): доля от максимальной скорости с этим оружием, до 34 % — как стоя (CS2)
function shotSpread(sh, v){ var w = sh.weapon, f = Math.min(1, v / (SPEED*weaponSpeedMul(sh))), rk = Math.max(0, (f - 0.34)/0.66);
  return (w.stand*(sh.crouching ? 0.75 : 1) + w.move*(rk + 0.08*f)) / 1000; }
// (Б4) до какой скорости гасить, чтобы выстрел был «стоит того» (то же правило FIRE_K, что в tryShoot, без отдачи), px/с
function fireVAcc(sh, tg, dist){
  var bA = DM.atan(BODY_HALF/Math.max(8, dist)), a = aimSigma(sh, tg, dist), vmax = SPEED*weaponSpeedMul(sh);
  var pB = function(v){ var s2 = DM.pow(shotSpread(sh, v), 2) + a*a; return 1 - DM.exp(-(bA*bA)/(2*s2)); };
  var p0 = pB(0);
  for(var k = 20; k > 0; k--){ var v = vmax*k/20; if(pB(v) >= FIRE_K*p0) return v; }
  return 0;
}
// (v524, владелец 10.11: «без прицела стреляют слишком часто; ноускоп — почти в упор, когда резко пикаешь и фликаешь, не успевая зайти в
// прицел; в основном — в прицел») выстрел без прицела — то же правило «выстрел стоит того» (FIRE_K), что у стрельбы с ходу: без прицела, если
// попасть в корпус так почти так же вероятно, как в прицеле (цель вблизи большая); иначе — время на прицел (scopeTicks). Раньше — любая
// дистанция ближе 230 px (575 ед.). AWP_NOSCOPE — разброс AWP без прицела стоя, тыс. рад: данные игры CS2 (80,8 против 2,0 в прицеле)
var AWP_NOSCOPE = 80.8;
function awpNoscope(sh, tg, dist){
  if(!sh.weapon || (sh.weapon.key !== "AWP" && sh.weapon.key !== "SSG")) return false;
  // (v526, владелец 10.11: «в упор некоторые успевают и в прицеле»; «если есть время прицелиться — в прицел») кто стоял и уже целился в это
  // место (держал угол), тот уже в прицеле — без прицела стреляет только застигнутый: на ходу / развернулся на врага
  if(sh._heldAim) return false;
  var nsVal = sh.weapon.key === "SSG" ? 42 : AWP_NOSCOPE;
  var bA = DM.atan(BODY_HALF/Math.max(8, dist)), a = aimSigma(sh, tg, dist), w0 = shotSpread(sh, 0), ns = DM.hypot(w0, nsVal/1000);
  var pB = function(sp){ return 1 - DM.exp(-(bA*bA)/(2*(sp*sp + a*a))); };
  return pB(ns) >= FIRE_K * pB(w0);
}
// (Б4) готовность к выстрелу для движения в дуэли (fightCycleTick): через сколько тиков бот мог бы выстрелить в эту цель
// (реакция, темп оружия, остывание разброса); 0 — готов, ждёт только, пока погасит скорость
function fireReady(sh, tg, n){ sh._fire = {t:tick, tg:tg.id, inT:Math.max(0, Math.ceil(n))}; }
// (v547, ответ владельца 10.11, сейв: «приоритет — выживание оружия; в перестрелку — только в исключительных случаях: враг не видит бота и не
// перекрывает путь отхода — пройти мимо, любая стрельба раскроет позицию; помочь своему — только если бой прямо в зоне видимости и размен
// быстрый») бот на сейве стреляет, если враг видит его, стоит на его пути отхода (≤ SAVE_PATH_R от оставшегося пути / точки сейва) или
// сейчас стреляется со своим. SAVE_PATH_R — проектное число
var SAVE_PATH_R = 150;
function saveShootOk(b, t){
  if(!taskAlive(b) || !taskProp(b._task.tag, "saveTask")) return true;
  // (22.11, Ж23) «враг видит меня» и «стреляется со своим» — по тому, что знает бот (220 knowSeenByFoe; свой видит его — радар), а не по
  // зрению и цели врага (было: t._visible, t._nearestEnemyBot)
  if(knowSeenByFoe(b, t)) return true;
  if(bots.some(function(m){ return m !== b && m.team === b.team && m.alive && m._visible && m._visible.indexOf(t) >= 0; })) return true;
  var P = (b.path || []).slice(b.pathIdx || 0); if(b._saveSpot) P.push([b._saveSpot.x, b._saveSpot.y]);
  for(var i = 0; i < P.length; i++) if(DM.hypot(P[i][0]-t.x, P[i][1]-t.y) < SAVE_PATH_R) return true;
  return false;
}
var TAP_PAUSE = 0.5;   // с — пауза между очередями у про (медиана, все дистанции)
var TAP_P1 = 0.20, TAP_P23 = 0.33, TAP_SPRAY = 10;   // (Д29) доли очередей в дуэли у про; зажим — до 10 пуль (проектное)
function tryShoot(shooter, target, dist, deferQ){ var _ev = simEvIn("tryShoot", arguments);
  if(shooter._sbOff) return simEvOut(_ev);   // (v536) песочница: ИИ выключен — не стреляет (sandbox)
  if(DEMOV.on) return simEvOut(_ev);   // (v571) раунд из демки: стреляют только игроки демки (demo)
  // (этап 2, P0-2) реакция и доводка — по ЭТОЙ цели (shooter._ts[id] — сколько тиков подряд её видно, гаснет как contactStreak),
  // а не по контакту бота с кем угодно: раньше вторая цель в живой перестрелке шла без реакции (34 % выстрелов раньше 150 мс)
  var cs = (shooter._ts && shooter._ts[target.id]) || 0;
  if(!shooter.alive || !target.alive) return simEvOut(_ev);
  if((shooter._knife || (typeof intentConstraintHas === "function" && intentConstraintHas(shooter, "weaponDraw")))){ if(shooter._knife){ equipmentSetKnife(shooter, false); equipmentSetDrawUntil(shooter, tick + Math.round(0.4*TICK_HZ)); } return simEvOut(_ev); } // достаёт оружие
  // отступающий стреляет на отходе (раньше не стрелял вообще — его просто
  // расстреливали в спину); бег и так режет ему точность
  if(shooter.planting || shooter.defusing) return simEvOut(_ev); // руки заняты
  if((shooter.blindUntil || 0) - tick > 48 || (tick < (shooter.throwUntil||0) && !(!shooter.nadeTask && shooter._sawEnemy && tick - (shooter._nadeT || -999) >= 3))) return simEvOut(_ev); // полностью ослеплён / бросает гранату
  if(!saveShootOk(shooter, target)) return simEvOut(_ev);   // (v547) сейв — проходит мимо
  if(ambushHoldFire(shooter, target)) return simEvOut(_ev);   // (К1, 18.11) засада: пропускаю / подхожу в спину, пока он меня не видит (assist)
  // план §3: "бот, держащий угол, может выстрелить до того как истечёт обычная
  // реакция на новый визуальный контакт, если есть свежая информация 'враг там',
  // и шанс зависит от точности этой информации" — префайр обходит обычный gate
  // на reactionTicks, но только для того же самого угла (lastIntel рядом с целью)
  var prefire = false, prefireConfidence = 0;
  // Преимущество того, кто держит угол: стоит на месте и уже смотрит туда,
  // откуда вышел враг — реагирует заметно быстрее того, кто выбегает/бежит
  // и должен сначала развернуть прицел (в реальном CS тот же эффект).
  var effReaction = shooter.reactionTicks;
  if(cs <= 1){
    var hAim = DM.atan2(target.y-shooter.y, target.x-shooter.x);
    var hD = shooter.facing === undefined ? Math.PI : Math.abs(DM.wrapPi(hAim - shooter.facing));
    // раздел 14: реакция. Кто уже целился в эту точку (держит угол ИЛИ заходит
    // с прицелом на типичный угол) — реагирует быстрее; кто смотрел в сторону —
    // медленнее (плюс разворот прицела). И "преимущество пикающего": у того, кто
    // стоит, выглянувший появляется на экране чуть позже (в CS — из-за сети).
    var pre = hD < 0.25 ? (shooter.curSpeed < 45*SPD_K ? BAL.holdReact : BAL.preaimReact) : (hD < 0.6 ? 0.9 : 1.1);
    shooter._reactMul = pre * (shooter.curSpeed > SPEED*0.8 ? BAL.moveReact : 1.0);
    shooter._heldAim = hD < 0.25 && shooter.curSpeed < 45*SPD_K;   // (v526) стоял и уже целился сюда — со снайперкой он уже в прицеле
    shooter._peekLag = (shooter.curSpeed < 45*SPD_K && target.curSpeed > (60)*SPD_K) ? BAL.peekAdv : 0; // преимущество пикающего — только у быстрого выхода; кто режет угол шагом, его не имеет
    // раздел 14: "префайр угла" — кто заходил, уже целясь в типичную точку
    // (прицел почти на цели в момент появления), доводит прицел почти сразу,
    // как и тот, кто держит; разворачиваться на 90° — долго и неточно
    shooter._preAim = hD < 0.25 ? 0.35 : (hD < 0.6 ? 0.65 : 1.0);
    // раздел 14 / про-уровень: "прицел на уровне головы". Насколько точно прицел
    // стоял там, где появился враг: 1 — ровно на угле (враг вышел прямо под
    // прицел), 0 — смотрел в сторону. Плюс по высоте: сильные игроки держат
    // прицел на уровне головы почти всегда, слабые — чаще на уровне тела
    var skN = Math.max(0, Math.min(1, ((shooter.skill||1)-0.8)/0.4));
    shooter._place = Math.max(0, Math.min(1, 1 - hD/0.35));
    shooter._headLvl = 0.55 + 0.4*skN;
  }
  if(cs <= 1) hlContact(shooter, target);   // (v447) хайлайт: жребий «в ударе» в начале дуэли
  if(cs <= 1){
    shooter._hes = 0;
    if(BAL.execErr && shooter.prof && hashRand(tick*23 + shooter.id.charCodeAt(1)*13 + target.id.charCodeAt(1)) < 0.015 + (1-prof(shooter,"disc"))*0.05){
      shooter._hes = 8 + Math.floor(hashRand(tick*5 + 3)*10);
      noteMistake(shooter, "замешкался на пике "+target.id);
    }
  }
  // в клатче навык игрока в клатчах немного меняет реакцию
  var clutchMul = (aliveCount(shooter.team) === 1 && shooter.prof) ? (1.1 - 0.2*prof(shooter, "clutch")) : 1;
  // частичная видимость: неподвижного (особенно сидящего) врага вдали
  // замечают позже — виден кусок модели на фоне угла; бегущего — сразу
  var visLag = 0;
  if(cs <= 1){
    var tsp = target.curSpeed || 0;
    if(tsp < 20 && dist > 350) visLag = Math.round(Math.min(10, 3 + (dist-350)/80) + (target.crouching ? 3 : 0));
    else if(tsp > 100*SPD_K) visLag = -2;
    shooter._visLag = visLag;
  } else visLag = shooter._visLag || 0;
  effReaction = Math.max(4, Math.round(shooter.reactionTicks * (shooter._reactMul || 1) * clutchMul * hlReact(shooter)) + (shooter._peekLag || 0) + (awpNoscope(shooter, target, dist) ? 0 : Math.round((shooter.weapon.scopeTicks || 0) * hlScope(shooter))) + (shooter._hes || 0) + visLag);
  if(cs < effReaction){
    // префаер — только по тому, что сам только что видел (≤1.4с), а не по коллу/
    // догадке: раньше ~30% выстрелов были префаерами, и ТТК выглядел мгновенным
    var pfWin = 90, LI = shooter._intelPre;   // что знал до этого контакта
    if(shooter.holding && LI && (LI.src !== "call") && (tick - LI.tick) < pfWin &&
       DM.hypot(target.x-LI.x, target.y-LI.y) < PREFIRE_RADIUS &&
       // перевыход после потери: мгновенно — только если видел <0.5с назад,
       // иначе нужна хотя бы половина реакции (прицел "примерно там", а не на голове)
       ((tick - LI.tick) < 32 || cs >= Math.round(effReaction*0.5))){
      prefire = true;
      prefireConfidence = 1 - (tick - LI.tick)/pfWin; // 1 = только что видел, 0 = на грани "забыл"
    } else {
      fireReady(shooter, target, effReaction - cs);
      return simEvOut(_ev);
    }
  }
  var w = shooter.weapon;
  if(dist > w.range) return simEvOut(_ev);
  if(tick < shooter.nextShotTick){ fireReady(shooter, target, shooter.nextShotTick - tick); return simEvOut(_ev); }
  if(shooter._fc && shooter._fc.moving) return simEvOut(_ev); // уходит с линии / выглядывает — на бегу не стреляет
  // раздел 14: магазин и перезарядка — во время перезарядки не стреляет
  updateReload(shooter);
  if(shooter._reloading || shooter.ammo <= 0) return simEvOut(_ev);
  // угловые размеры цели (px радара ≈ 2.5 юнита CS2): тело ~32u шириной, голова ~11u
  var hA = DM.atan(HEAD_HALF/Math.max(8,dist)), bA = DM.atan(BODY_HALF/Math.max(8,dist));
  // стреляет только туда, куда смотрит: прицел должен быть почти на цели —
  // вблизи цель большая, можно стрелять сразу; вдали надо довести прицел
  var aimD = 0, headPitchS = 0, bodyPitchS = 0;
  var fz0s = visBotZ(shooter), fz1s = visBotZ(target);
  var ezS = fz0s + (shooter.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var headZS = fz1s + (target.crouching ? VIS_EYE.crouch : VIS_EYE.stand - 2);
  var bodyZS = fz1s + (target.crouching ? VIS_BODY.crouch[0] : VIS_BODY.stand[0]);
  headPitchS = -DM.atan2((headZS - ezS) / PX_UNITS, Math.max(8, dist)) * 180 / Math.PI;
  bodyPitchS = -DM.atan2((bodyZS - ezS) / PX_UNITS, Math.max(8, dist)) * 180 / Math.PI;
  var vpT = prefire ? {head: true, body: true, side: 0} : visParts(shooter.x, shooter.y, shooter.crouching, target.x, target.y, target.crouching, undefined, shooter.z, target.z, boostLift(shooter), boostLift(target));
  var headOnly = !!(vpT.head && !vpT.body), bodyOnly = !!(!vpT.head && vpT.body);
  if(shooter.facing !== undefined){
    var aimA = DM.atan2(target.y-shooter.y, target.x-shooter.x);
    aimD = Math.abs(DM.wrapPi(aimA - shooter.facing));
    if(aimD > Math.min(AIM_FIRE_CONE, Math.max(0.05, 2.5*bA))){ fireReady(shooter, target, 0); return simEvOut(_ev); }
  }
  if(shooter._aimPitch != null){
    var loP = headOnly ? headPitchS : bodyOnly ? bodyPitchS : Math.min(headPitchS, bodyPitchS);
    var hiP = headOnly ? headPitchS : bodyOnly ? bodyPitchS : Math.max(headPitchS, bodyPitchS);
    var vOutRad = (shooter._aimPitch < loP ? loP - shooter._aimPitch : shooter._aimPitch > hiP ? shooter._aimPitch - hiP : 0) * Math.PI / 180;
    var vCone = Math.min(AIM_FIRE_CONE, Math.max(0.05, 2.5 * (headOnly ? hA : bA)));
    if(vOutRad > vCone){ fireReady(shooter, target, 0); return simEvOut(_ev); }
    aimD = DM.hypot(aimD, vOutRad);
  }
  // (v263, Б1) свой на линии огня — не стреляет, как настоящий игрок: пуля попала бы в него
  var onLine = bulletVictim(shooter, target.x, target.y, target);
  if(onLine && onLine.team === shooter.team) return simEvOut(_ev);

  // раздел 14 (пересмотр): разброс от частой стрельбы — "нагрев", который
  // остывает со временем. Не на близкой дистанции — бот не спамит, а тапает:
  // ждёт, пока разброс остынет настолько, чтобы следующая пуля шла в корпус
  var heat = Math.max(0, (shooter._heat||0) - (tick - shooter.lastShotTick)/(w.recov||8));
  // с какой дистанции уже тапают и насколько строго ждут остывания: USP — почти
  // всегда тапом (быстро жмут только вплотную), дигл — всегда, остальные
  // пистолеты — с ~110px, ПП и винтовки — с ~160px
  var tapFrom = w.key === "USP" ? 45 : (w.spam >= 30 ? 0 : (w.slot === "secondary" ? 110 : (w.tier === 4 ? 280 : 160)));
  // (v530, отметка владельца 10.11 «зажимают, когда половина пуль идёт в укрытие»: с 450 px видна одна голова — 13 пуль за 2 с, попала 1) отсечка
  // или зажим — по размеру того, что видно: из-за укрытия торчит только голова — цель размером с голову, очередь в неё не идёт
  if(prefire) headOnly = false;
  // (v583a, Д7, владелец 17.11: «про бы не зажимал всю обойму, стрелял короткими очередями или тапами»; 16,7 тыс. очередей винтовок про, Mirage —
  // tools: один тап на 1000–1500 ед. 82 %, 1500+ — 87 %, остальное 2–3 пули; пауза между очередями — медиана 0,5 с) дальше tapFrom — очередь
  // из TAP_LEN пуль (тап или 2–3 по долям про для дистанции), потом пауза не меньше TAP_PAUSE. Было: «ждать, пока остынет разброс» — выстрел
  // каждые 0,125 с, по сути зажим (р3 м302: CT4 10+ пуль подряд на 564 px в одну голову)
  if(dist <= tapFrom) shooter._tap = null;
  if(w.spam && dist > tapFrom){
    var sinceT = tick - (shooter.lastShotTick || -1e9), du = dist*PX_UNITS, T = shooter._tap;
    // (v583a, Д29, владелец 18.11: «про в основном зажимают, даже вдаль; тапами — редко») доли — из перестрелок с убийством (демки Mirage, 4684
    // убийства из винтовки: последняя очередь убийцы перед фрагом — 1 пуля 20 %, 2–3 — 33 %, 4+ — 47 %, пуль за 1,5 с — медиана 4). Было — доли всех
    // очередей про (тапы 78–87 %: туда входят прострелы, спам, префайр), в дуэли бот тапал раз в 0,5 с против очереди. 4+ — до TAP_SPRAY (проектное)
    if(!T || sinceT >= TAP_PAUSE*TICK_HZ){ var u = hashRand(tick*29 + shooter.id.charCodeAt(shooter.id.length-1)*17), u2 = hashRand(tick*31 + shooter.id.charCodeAt(0)*13);
      T = shooter._tap = {n: 0, len: u < TAP_P1 ? 1 : u < TAP_P1 + TAP_P23 ? (u2 < 0.5 ? 2 : 3) : 4 + Math.floor(u2*(TAP_SPRAY - 3))}; }
    if(T.n >= T.len){ fireReady(shooter, target, TAP_PAUSE*TICK_HZ - sinceT); return simEvOut(_ev); }
  }
  var burstIdx = tick - shooter.lastShotTick > SPRAY_RESET_TICKS ? 0 : shooter.burstCount;

  // ---- раздел 14: попадание — не "шанс N%", а угловая ошибка прицела ----
  // Итоговая ошибка σ (рад) складывается из: разброса оружия (стоя/на бегу,
  // сидя меньше), отдачи в очереди (бот компенсирует часть по навыку),
  // собственной ошибки наведения бота и "доводки" сразу после реакции.
  // Попал ли — сравнение σ с угловым размером головы/тела на этой дистанции:
  // в упор цель огромная и промахнуться почти невозможно, на длинной дистанции
  // в голову попадают редко — как в CS, а не одинаковые 50% на любой дистанции.
  var sk = shooter.skill;
  var noscope = awpNoscope(shooter, target, dist), nsS = noscope ? (shooter.weapon.key === "SSG" ? 42 : AWP_NOSCOPE)/1000 : 0;   // без прицела — разброс оружия без прицела (данные игры)
  var wSpread = DM.hypot(shotSpread(shooter, (shooter._jc && shooter._jc.run ? SPEED*weaponSpeedMul(shooter) : Math.max(shooter.curSpeed || 0, Math.abs((shooter._keys || {}).v || 0)))), nsS);   // (v575) и качание A / D (tick); в прыжке на бегу — как на полном ходу
  var comp = 0.55 + 0.35*Math.max(0, Math.min(1, (sk-0.8)/0.4));
  var recoilErr = w.recoil/1000 * Math.max(0, burstIdx-1) * (1-comp) * 1.6;
  var spamErr = (w.spam||0)/1000 * heat;
  // (Б4) ошибка прицела игрока — aimSigma (от того, как быстро цель идёт поперёк линии относительно стрелка; числа — демки);
  // первая пуля после реакции чуть хуже (довёл прицел не до конца): у про точность 1-го выстрела очереди 0,34 против 0,39 у
  // следующих (Mirage, видимые цели) → ×(1 + AIM_FLICK); кто держал угол / заходил с прицелом — меньше
  var settle = Math.max(0, 1 - (cs - effReaction)/24);
  var aimS = hlAim(shooter) * aimSigma(shooter, target, dist) * (1 + AIM_FLICK * settle * Math.min(shooter._preAim||1, (shooter._reactMul||1) < 1 ? 0.35 : 1));
  recoilErr *= 0.3; // (6) отдача теперь — паттерн (ниже), тут только её "шум"
  var rest2 = recoilErr*recoilErr + spamErr*spamErr + aimS*aimS + 0.5*aimD*aimD, sM = 1;
  if(shooter.onStairs) sM *= 2.2;
  if(prefire) sM *= 1.6 + 1.8*(1-prefireConfidence);
  if(shooter.atPost && shooter.curSpeed < 10) sM /= BAL.holdAcc;
  if(w.scoped && shooter.curSpeed < 10 && dist > 300) sM *= 0.8; // AUG/SG в прицеле на дистанции
  var blindLeft = (shooter.blindUntil || 0) - tick;
  if(blindLeft > 0) sM *= (1 + 2.4 * blindLeft / 48);
  var sigma = Math.sqrt(wSpread*wSpread + rest2) * sM;
  // (Б4, контрстрейф) стрелять сейчас или сначала погасить скорость: игрок жмёт, когда попасть в корпус на ходу почти так же
  // вероятно, как стоя (не ниже FIRE_K от этого) — вблизи цель большая, и на ходу попадает (пистолет, ПП стреляют с бега),
  // вдали — сначала остановка. Иначе ждёт, пока сбросит скорость (контрстрейф — fightStrafe)
  var w0 = DM.hypot(shotSpread(shooter, 0), nsS), sig0 = Math.sqrt(w0*w0 + rest2) * sM;
  var pBody = function(sg){ return 1 - DM.exp(-(bA*bA)/(2*sg*sg)); };
  if(wSpread > w0 && pBody(sigma) < FIRE_K * pBody(sig0)){ fireReady(shooter, target, 0); return simEvOut(_ev); }
  shooter._fire = null;
  shotSetBurstCount(shooter, burstIdx + 1);
  shotSetLastShotTick(shooter, tick);
  target._shotAtT = tick; target._shotAtBy = shooter;
  shotSetNextShotTick(shooter, tick + w.fireIntervalTicks);
  shotSetAmmo(shooter, +shooter.ammo - 1);
  shooter._heat = heat + 1; if(shooter._tap) shooter._tap.n++;
  var pIn = function(R){ return 1 - DM.exp(-(R*R)/(2*sigma*sigma)); };
  var seedS = tick*104729 + shooter.id.charCodeAt(0)*31 + shooter.id.length*7 + target.id.charCodeAt(0)*17 + Math.floor(shooter.nextShotTick*8);
  // сильные игроки чаще целятся в голову; AWP — всегда в корпус
  var pAimHead = 0.25 + 0.45*Math.max(0, Math.min(1, (sk-0.8)/0.4));
  // первые пули на появление: если прицел стоял на угле и на уровне головы —
  // целит в голову куда чаще (ваншот "на выходе"); если доводил прицел — в тело
  if(burstIdx <= 1 && shooter._place != null){
    var vHeadAlign = shooter._aimPitch != null ? Math.max(0.4, Math.min(1.15, 1.15 - Math.abs(shooter._aimPitch - headPitchS)*0.05)) : 1;
    pAimHead = Math.min(0.92, pAimHead * (0.45 + 0.9*shooter._place) * (0.6 + 0.6*(shooter._headLvl||0.7)) * vHeadAlign);
  }
  pAimHead *= 0.75;   // калибровка хитбоксов (подобрано под процент попаданий в голову)
  // (Б4) с пистолетом целятся в голову чаще (тап в голову): у про голова среди попаданий пистолетом 33–38 %, винтовкой 13–24 %
  // (Mirage, видимые цели, b4_shots.py); у ботов было 15–20 % и 18–20 % → множитель подобран по этому отношению (проектное число
  // по демкам, первый кандидат на уточнение)
  if(w.slot === "secondary") pAimHead = Math.min(0.95, pAimHead * AIM_HEAD_PISTOL);
  if(burstIdx >= 3) pAimHead *= 0.35; // спрей — в корпус: отдача сама тянет в голову
  if(w.key === "SSG") pAimHead = Math.max(pAimHead, 0.8); // скаут — в голову (корпус не убивает)
  var aimHead = w.key !== "AWP" && hashRand(seedS+5) < pAimHead;
  // (v241) целится в то, что видно: голова за укрытием не видна — в тело; видна только голова — в голову
  var vParts = vpT;
  var SP = shooter._smkParts; if(SP && SP.id === target.id && SP.t === tick) vParts = {head: vParts.head && SP.head, body: vParts.body && SP.body};   // (v548) сквозь дыру в дыму — только то, что в окошке
  if(!vParts.head && vParts.body) aimHead = false; else if(vParts.head && !vParts.body) aimHead = true;
  // (М149, владелец 20.10) видно только плечо (цель за углом или ящиком) — целится в него, а цель это замечает: по ней стреляют,
  // а сама она стрелка целиком не видит — у неё есть время уйти за укрытие или занять место получше (fightCycleTick)
  var aimSide = vParts.side || 0;
  if(aimSide){
    aimHead = false;
    var ssVis = (target._visible || []).indexOf(shooter) >= 0;
    var ssAt = (ssVis || typeof hearPos !== "function") ? {x: shooter.x, y: shooter.y, z: shooter.z} : (hearPos(target, shooter.x, shooter.y, tick*23 + target.id.charCodeAt(1)*11, true, shooter.z) || {x: shooter.x, y: shooter.y});
    target._shoulderShot = {t: tick, byId: shooter.id, at: {x: ssAt.x, y: ssAt.y, z: ssVis ? shooter.z : (ssAt.z != null ? ssAt.z : target.z), weapon: ssVis ? (shooter.weapon && shooter.weapon.key) : null, crouching: false, tick: tick}};
  }
  var pHead, pAny, headshot, hit, hbZone = null;
  // (6) хитбоксы: пуля летит в точку прицела + ошибка по двум осям +
  // паттерн отдачи (вверх, потом влево-вправо), который бот гасит по навыку.
  // Куда попала — голова/грудь/живот/ноги — по реальной высоте модели,
  // а не "случайная зона": спрей в грудь уходит в голову, в голову — выше неё
  var u1 = DM.atan(1/PX_UNITS/Math.max(8, dist));           // рад на 1 юнит на этой дистанции
  var kC = target.crouching ? 0.75 : 1, hH = 64*kC;            // центр головы
  var aimY = aimHead ? hH : 46*kC;
  var sp = sprayPat(w, burstIdx), cmp = Math.min(0.95, comp + 0.08);
  var gu1 = Math.max(1e-9, hashRand(seedS+21)), gu2 = hashRand(seedS+22), gr = Math.sqrt(-2*DM.log(gu1));
  var sgm = sigma * (BAL.hbK || 1);
  var ex = gr*DM.cos(2*Math.PI*gu2)*sgm + sp.x*(1-cmp), ey = gr*DM.sin(2*Math.PI*gu2)*sgm + sp.y*(1-cmp);
  var ux = aimSide*VIS_SHOULDER + ex/u1, uy = aimY + ey/u1;   // (М149) поперёк — от видимого плеча
  var hDev = ex;   // (v289) настоящая ошибка вбок, рад — по ней летит трассер промаха
  if(DM.hypot(ux, uy-hH) < 5.5) hbZone = "head";
  else if(uy >= hH-20*kC && uy < hH-6*kC && Math.abs(ux) < 15) hbZone = "chest";
  else if(uy >= hH-30*kC && uy < hH-20*kC && Math.abs(ux) < 13) hbZone = "stomach";
  else if(uy >= 0 && uy < hH-30*kC && Math.abs(ux) < 10) hbZone = "legs";
  // (v241) пуля в точку модели, которую закрывает укрытие / уступ / край пола, — уходит в укрытие (геометрия карты)
  // (v375, отметка владельца: «стреляют в упор и не убивают, выстрелили всю обойму» — T2 на ящике Tetris, z −50, а пол под ним
  // −164: проверка пули шла от пола под ногами, не от бота — пули «уходили в ящик», хотя видимость (visParts) считалась по z)
  // высота — та же, что у видимости: бота (z), иначе пол под точкой
  var edgeWallbang = false, wbMult = 1, wbEdgeRes = null;
  if(hbZone){ var fz0 = visFloorAt(shooter.x, shooter.y, shooter.z), fz1 = visFloorAt(target.x, target.y, target.z);   // то же правило, что в visParts
    if(shooter.z != null && Math.abs(fz0 - shooter.z) > JUMP_UP) fz0 = shooter.z; if(target.z != null && Math.abs(fz1 - target.z) > JUMP_UP) fz1 = target.z;
    var vz0 = fz0 + (shooter.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
    // (М149) пуля летит в свою точку и поперёк линии (ux): в плечо, видное из-за угла, — попадает, в середину за углом — нет
    var bL = DM.hypot(target.x - shooter.x, target.y - shooter.y) || 1, bk = ux / PX_UNITS / bL;
    var bx = target.x - (target.y - shooter.y)*bk, by = target.y + (target.x - shooter.x)*bk;
    if(!visMarch(shooter.x, shooter.y, vz0, bx, by, fz1 + Math.max(4, uy))){
      var wbEdge = typeof wbTraceRay === "function" ? wbTraceRay(shooter.x, shooter.y, shooter.z, bx, by, fz1, w.key) : null;
      if(wbEdge && wbEdge.ok){ edgeWallbang = true; wbMult = wbEdge.mult || 0.7; wbEdgeRes = wbEdge; }
      else { hbZone = null; shooter._covShot = tick; }
    } }
  // (v570) счёт своих пуль, ушедших в край / укрытие (видно по попаданиям в стену — как живому игроку): читает перестрелка (fight, место пика)
  fightRecordCoverSample(shooter);
  headshot = hbZone === "head"; hit = !!hbZone;
  var endX = target.x, endY = target.y, hitZone = null;
  var shotZ = visFloorAt(shooter.x, shooter.y, shooter.z) + (shooter.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var endZ = shotZ;
  if(hit){
    var base = w.dmg * DM.pow(w.rm, dist*PX_UNITS/500) * wbMult;
    var zr = hashRand(seedS+11), mult, armored;
    if(headshot){ mult = 4; armored = target.helmet; hitZone = "head"; }
    else if(hbZone === "legs"){ mult = 0.75; armored = false; hitZone = "legs"; }
    else if(hbZone === "stomach"){ mult = 1.25; armored = target.armor; hitZone = "stomach"; }
    else if(hbZone === "chest"){ mult = 1.0; armored = target.armor; hitZone = "chest"; }
    else if(zr < 0.22){ mult = 0.75; armored = false; hitZone = "legs"; }   // ноги броня не закрывает
    else if(zr < 0.42){ mult = 1.25; armored = target.armor; hitZone = "stomach"; }
    else { mult = 1.0; armored = target.armor; hitZone = "chest"; }
    var dmg = Math.max(1, Math.round(base * mult * (armored ? w.armorPen : 1)));   // ожидаемый урон в HP (для логов); сам урон — applyDamage
    target._hitFx = {t:nowTs, head:headshot};
    if(headshot && burstIdx === 0 && (shooter._place||0) > 0.8 && target.hp <= dmg && hashRand(seedS+29) < 0.5) logEvent(shooter.id+": прицел стоял на угле — хэдшот с первой пули по "+target.id);
    var hitSnd = headshot ? (target.helmet ? "hshelm" : "hs") : (target.armor ? "kevlar" : "body");
    soundEv("sndBody", hitSnd, target.x, target.y);
    var tgtZShot = visFloorAt(target.x, target.y, target.z) + (hitZone === "head" ? (target.crouching ? VIS_EYE.crouch : VIS_EYE.stand) - 2 : 38);
    var shotThroughSmoke = smokeBlocks(shooter.x, shooter.y, target.x, target.y, shotZ, tgtZShot);
    var killed = applyDamage(shooter, target, base * mult, "bullet", {armorRatio: armored ? w.armorPen : null, wkey:w.key, hs:headshot, reward:w.killReward||300, mods:{blind: shooter.blindUntil > tick, smoke: shotThroughSmoke, wall: edgeWallbang, noscope: noscope, inair: !!(shooter._pmotion && !shooter._pmotion.onGround)},
      note:(headshot?" (в голову)":"")+" (дист. "+Math.round(dist)+", +$"+(w.killReward||300)+")"});
    if(!killed && !shotThroughSmoke && !edgeWallbang){
      var HT = teamIntel[shooter.team].hurt || (teamIntel[shooter.team].hurt = {});
      // без чтения шлема/брони и без точных цифр/ников в войсе: грубая оценка с естественной погрешностью восприятия
      var estHit = base * (headshot ? (w.armorPen >= 0.7 ? 3.0 : 2.2) : 0.9) * (0.88 + hashRand(seedS + 61) * 0.24);
      var dmgLo = Math.max(8, Math.round(estHit));
      var prevH = HT[target.id], dmgK = (prevH ? prevH.dmg : 0) + dmgLo, hpK = Math.max(1, 100 - dmgK);
      var hList = (prevH && prevH.hits) ? prevH.hits.slice(-15) : [];
      hList.push([tick, shooter.id, dmgLo]);
      var tierH = headshot ? "nohead" : (hpK <= 35 ? "low" : (hpK <= 65 ? "half" : "hit"));
      HT[target.id] = {hp:hpK, dmg:dmgK, tier:tierH, tick:tick, by:shooter.id, hits:hList};
      if(headshot && (!prevH || prevH.tier !== "nohead")){
        voiceLog(shooter.team, "hurt"+target.id, shooter.id, "дал без головы!");
      } else if(hpK <= 35 && (!prevH || prevH.hp > 35)){
        voiceLog(shooter.team, "hurt"+target.id, shooter.id, "дал дамаг — лоу хп");
      } else if(hpK <= 65 && (!prevH || prevH.hp > 65)){
        voiceLog(shooter.team, "hurt"+target.id, shooter.id, "попал — халф хп");
      }
    }
    if(killed){
      if(deferQ){
        deferQ.push({type: "postKill", shooter: shooter, target: target, w: w});
      } else {
        shootApplyPostKill(shooter, target, w);
      }
    }
  } else {
    // AWP промахнулся, враг близко — не ждёт перезатвора, а достаёт пистолет
    if(w.key === "AWP" && dist < 280 && target.alive && shooter.secondary && hashRand(seedS+41) < 0.6){
      if(deferQ) deferQ.push({type: "pistolSwap", shooter: shooter});
      else if(pistolSwap(shooter)) logEvent(shooter.id+" (AWP): промах вблизи — на пистолет");
    }
    // промах: пуля уходит мимо на величину реальной ошибки и летит дальше
    // цели до первой стены (раньше трассер обрывался в воздухе у цели)
    var dx = target.x-shooter.x, dy = target.y-shooter.y;
    var ang = DM.atan2(dy,dx);
    // (v289, И29, владелец 14.10: «вблизи стреляют прям вообще мимо») промах летит по настоящей ошибке выстрела (хитбоксы):
    // над головой / между зонами / в край укрытия — почти через силуэт, вбок — на сколько ушла пуля. Раньше любой промах
    // рисовался вбок не меньше ширины тела +15 % (на 30 px — от 12°), и по этой же линии считалась шальная пуля
    var dev;
    if(hDev !== undefined) dev = hDev;
    else { var sgn = hashRand(seedS+3) < 0.5 ? -1 : 1; dev = sgn * (bA*1.15 + Math.abs(hashRand(seedS+7)-0.5)*2*sigma); }
    var far = Math.min(w.range, DM.hypot(dx,dy)*1.6 + 60);
    var missEx = shooter.x + DM.cos(ang+dev)*far, missEy = shooter.y + DM.sin(ang+dev)*far;
    var cl = bulletClip3(shooter, missEx, missEy, target, headOnly);   // (v583a, Д7) видна только голова — промах летит на уровне головы   // (v519) по 3D-геометрии (ящики), не только до стен редактора
    endX = cl.x; endY = cl.y; endZ = cl.z ?? shotZ;
    // (v263, Б1) промах летит дальше и попадает в того, кто на его пути, — в своего тоже (урон по своим — в applyDamage).
    // Куда попала — по той же доле зон, что и без хитбоксов; урон — оружия на дистанции до него
    var sv = bulletLineHit(shooter, endX, endY, target, seedS+13, "шальная пуля");
    if(sv){
      var span = DM.hypot(endX-shooter.x, endY-shooter.y) || 1;
      endZ = shotZ + (endZ-shotZ)*DM.hypot(sv.x-shooter.x, sv.y-shooter.y)/span;
      endX = sv.x; endY = sv.y;
    }
  }
  if(hit){
    var impactHeight = hitZone === "head" ? (target.crouching ? VIS_EYE.crouch : VIS_EYE.stand) - 2 : hitZone === "legs" ? 16 : hitZone === "stomach" ? 34 : 40;
    endZ = visFloorAt(target.x, target.y, target.z) + impactHeight;
  }
  if(smokes && smokes.length && typeof smokeHoleFlight === "function"){
    smokeHoleFlight(shooter, {x: endX, y: endY, z: endZ}, {x: endX, y: endY, z: endZ});
  }
  tracers.push(showStamp({wc:tracerClass(shooter.weapon), wk:shooter.weapon && shooter.weapon.key, sil:!!(shooter.weapon && shooter.weapon.silenced), x1:shooter.x, y1:shooter.y, x2:endX, y2:endY, z1:shotZ, z2:endZ, sid:shooter.id, team:shooter.team, born:nowTs, hit:hit, head:headshot, prefire:prefire, miss:!hit, zone:hitZone, wb: edgeWallbang,
    wbMat: wbEdgeRes ? wbEdgeRes.mat : null, wbIn: wbEdgeRes ? wbEdgeRes.entry : null, wbOut: wbEdgeRes ? wbEdgeRes.exit : null,
    tk:tick, sdx:shooter.x-(shooter.px != null ? shooter.px : shooter.x), sdy:shooter.y-(shooter.py != null ? shooter.py : shooter.y),   // (v414, М154) сдвиг за тик — для рисования
    tdx: hit ? target.x-(target.px != null ? target.px : target.x) : 0, tdy: hit ? target.y-(target.py != null ? target.py : target.y) : 0}, tracers[tracers.length - 1]));
  soundEv("sndShot", shooter.weapon, shooter.x, shooter.y);
  // выстрел слышно далеко (шаг 5: с конусом обзора боты не видят спиной —
  // но разворачиваются на звук стрельбы; в кого попали — точно знает откуда)
  bots.forEach(function(o){
    if(!o.alive || o.team === shooter.team) return;
    var dG = DM.hypot(o.x-shooter.x, o.y-shooter.y);
    var dz = (o.z != null && shooter.z != null) ? Math.abs(o.z - shooter.z) : 0;
    var dEff = dz > 40 ? DM.hypot(dG, dz * 0.85) : dG;
    var occS = (dz > 70) || !hasLOS(o.x, o.y, shooter.x, shooter.y, o.z, shooter.z);
    var seedS = tick*17 + o.id.charCodeAt(0)*7 + (shooter.nextShotTick|0);
    if(o === target){
      var hpHit = hearPos(o, shooter.x, shooter.y, seedS, occS, shooter.z) || {x:shooter.x, y:shooter.y};
      knowHear(o, {x:hpHit.x, y:hpHit.y, z:shooter.z, tick:tick, team:shooter.team, src:shooter.id, kind:"hit", occl:occS});
      return;
    }
    // слышимость выстрела: на прямой видимости дальше, через стены и этажи глуше
    var hearR = (occS ? GUN_HEAR_WALL : GUN_HEAR_OPEN) * (w.silenced ? 0.55 : 1); // глушитель — слышно ближе
    if(dEff < hearR){
      var jg = 15 + dG*0.06, ja = hashRand(seedS)*Math.PI*2;
      var hpS = hearPos(o, shooter.x, shooter.y, seedS, occS, shooter.z);
      knowHear(o, hpS ? {x:hpS.x, y:hpS.y, z:shooter.z, tick:tick, team:shooter.team, src:shooter.id, kind:"shots", occl:occS}
                         : {x:shooter.x+DM.cos(ja)*jg, y:shooter.y+DM.sin(ja)*jg, z:shooter.z, tick:tick, team:shooter.team, src:shooter.id, kind:"shots", occl:occS});
    }
  });
  if(tracers.length > 60) tracers.shift();
  if(prefire) logEvent(shooter.id+": префайр по памяти о "+target.id+" (увер. "+Math.round(prefireConfidence*100)+"%)"+(hit?" — попал":""));
 simEvOut(_ev);}

var STATE_LABEL = {patrol:"патруль", hold:"держит угол", engage:"атакует", retreat:"отступает"};
// (v154) обстановка для решения о дуэли
// (v248) дистанция размена — из демок: в 80 % разменов про разменявший был не дальше стольких ед. карты от места
// смерти своего (tools/map/trade_bake.py → src/data/trades.json, 92 демки). Одно число на «есть ли кому разменять»
var TRADE_R = 272;
function duelContext(bot, enemiesSeen, alliesNear){
  var o = {trade:0, up:false, forced:false, hurtFoe:false, awpLine:false, flashHyp:false};
  bots.forEach(function(m){ if(m !== bot && m.alive && m.team === bot.team && nearP(m.x, m.y, m.z, bot.x, bot.y, bot.z, TRADE_R)) o.trade++; });
  var my = aliveCount(bot.team), their = aliveCount(bot.team === "CT" ? "T" : "CT");
  o.up = my > their;
  var tt = teamTac.T, secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  // когда драться обязан: после планта (обе стороны), выход T, ретейк, клатч, время
  if(bomb && bomb.state === "planted") o.forced = true;
  else if(bot.team === "T" && tt && tt.phase && tt.phase !== "setup") o.forced = true;
  else if(my === 1) o.forced = true;
  else if(secLeft < 20) o.forced = true;
  else if(bot.post && taskProp(bot.post.tag, "tradeUrgent")) o.forced = true;
  var e = bot._nearestEnemyBot;
  if(e){
    var HT = teamIntel[bot.team] && teamIntel[bot.team].hurt, hk = HT && HT[e.id];
    // (изоляция, F-A) «ранен» — по попаданиям команды (teamIntel.hurt: 100 − свои попадания — верхняя граница HP: падение, чужие гранаты и
    // износ брони её только понижают); «вероятно ослеплён» — гипотеза по своей флешке, хлопнувшей на глазах у команды (teamIntel.flashed,
    // damage.js), а не настоящий остаток ослепления
    var FL = teamIntel[bot.team] && teamIntel[bot.team].flashed;
    o.hurtFoe = !!(hk && hk.hp <= 40 && tick - hk.tick < 8*TICK_HZ);
    o.awpLine = !!(e.weapon && e.weapon.key === "AWP");
    var fe = FL && FL[e.id]; o.flashHyp = !!(fe && tick < fe.until);   // гипотеза «вероятно ослеплён», не факт
  }
  return o;
}

function shootApplyPostKill(shooter, target, w){
  // раздел 12: "засвет" — после килла позиция стрелка известна врагу; если
  // он держал точку, а рядом ещё живые враги, — на несколько секунд уходит
  // на соседнюю позицию, а не ждёт трейда на том же месте
  if(typeof intentConstraintSet === "function") intentConstraintSet(shooter, "exposed", tick + 4*TICK_HZ, { target: target && target.id ? target.id : null });
  var postKill = afterKillMove(shooter, target, w);
  // (изоляция, аудит Codex F-D, 27.11) «рядом ещё живые враги» — по знанию команды (последнее известное место ≤ 5 с, жив по киллфиду; то же
  // правило, что afterKillReact, fight-state.js), а не по настоящим местам врагов
  var LKs = kvLast(shooter.team), nearK = false;
  for(var eS in LKs){ var qS = LKs[eS]; if(eS === target.id || tick - qS.tick > 5*TICK_HZ || !nearP(qS.x, qS.y, qS.z, shooter.x, shooter.y, shooter.z, 900)) continue;
    if(bots.some(function(o){ return o.id === eS && o.alive; })){ nearK = true; break; } }
  if(!postKill && shooter.atPost && shooter.post && shooter.post.hold && !shooter.planting && !shooter.defusing && nearK){
    var alt = pickSpots("repos"+Math.round(shooter.post.x/30)+","+Math.round(shooter.post.y/30), shooter.post, 3,
      {rMin:55, rMax:170, minGap:40, see: shooter.post.look ? [shooter.post.look] : [], hideFrom:[{x:target.x, y:target.y}]});
    var ap = alt[keysRand(shooter, 19) < 0.5 ? 0 : Math.min(1, alt.length-1)];
    if(ap && DM.hypot(ap.x-shooter.post.x, ap.y-shooter.post.y) > 40){
      var lk = shooter.post.look;
      // (этап B, М2 / М3) отказ арбитра — бот остаётся на удержании (было: leaveHold, срок 5 с и запись — без условия)
      if(intentProposeTask(shooter, ap, lk, true, "repos", {
        renew: true,
        renewWhy: "shoot",
        acceptAction: { kind: "keep", leaveHold: true, until: tick + 5*TICK_HZ, why: "shoot", logTxt: shooter.id + ": после килла меняет позицию" }
      }).ok){ /* side effects applied on commit */ }
    }
  }
}
function shootFlushDeferred(deferQ){
  if(!deferQ || !deferQ.length) return;
  for(var i = 0; i < deferQ.length; i++){
    var ev = deferQ[i];
    if(!ev || !ev.shooter || !ev.shooter.alive) continue;
    if(ev.type === "postKill") shootApplyPostKill(ev.shooter, ev.target, ev.w);
    else if(ev.type === "pistolSwap" && pistolSwap(ev.shooter)) logEvent(ev.shooter.id+" (AWP): промах вблизи — на пистолет");
  }
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function shotSetAmmo(bot, value){ if(typeof value !== "number" || !isFinite(value)) return bot.ammo; value = Math.max(0, Math.floor(value)); return bot.ammo = value; }
function shotSetBurstCount(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.burstCount = value; }
function shotSetLastShotTick(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.lastShotTick = value; }
function shotSetNextShotTick(bot, value){ if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0; return bot.nextShotTick = value; }
function shootRoundReset(b){ b._shotAtT = 0; b._heat = 0; b._shotAtBy = null; b._shoulderShot = null; b._fire = null; b._tap = null; }
