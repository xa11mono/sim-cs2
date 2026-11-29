// (29.11, регрессия: владелец — «бот начинают перезарядку на открытой позиции, хотя поблизости опасные направления, откуда
// может появиться противник; чрезмерная осторожность тоже нежелательна») updateReload (хозяин — engine/bot/assist.js): тактическая
// перезарядка разрешалась при отсутствии прямой видимости известных врагов, без проверки укрытости самой точки. Мерка «виден ли
// отсюда врагу, который может выглянуть» — та же, что при выборе укрытия: spotSeen с позициями подгляда (peek), через coverSafe.
// Инвариант A: известная свежая угроза рядом, прямой видимости нет, но точка видна из-за угла (peek) и укрытие поблизости есть —
// перезарядка не начинается; бот уходит. B: укрыт — перезаряжается сразу (урок v555, не ждать устаревания инфы); пустой магазин /
// критично мало патронов / нет врагов / stale-инфа / видимость сейчас — поведение прежнее.
// Запуск: python tools/node/core_build.py --map mirage .tmp/core.js && node tools/node/core_run.js .tmp/core.js @tools/node/reload_cover_test.js
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }

  coreCmd({cmd: 'match', n: 1});
  tick = 1000;
  var bot = bots.filter(function(b){ return b.team === 'CT' && b.alive; })[0];
  var foe = bots.filter(function(b){ return b.team === 'T' && b.alive; })[0];
  var W = WEAPONS.M4;

  function arm(frac){
    bot.weapon = W; bot._ammoFor = W.key; bot.ammo = Math.round(W.mag * frac);
    bot._reloading = false; bot.reloadUntil = 0; bot._onPistol = null; bot.secondary = null;
    bot._nearestEnemyBot = null; bot.lastIntel = null; bot.heardSound = null; bot._sawEnemy = false;
    bot.lastShotTick = tick - 200; bot.planting = false; bot.defusing = false;
    bot.post = null; bot._rlCoverT = 0;
  }
  function placeAt(p){ bot.baseX = p.x; bot.baseY = p.y; bot.x = p.x; bot.y = p.y; bot.z = p.z; }
  function knowFoe(f, age){ beliefLast['CT'][foe.id] = {x: f.x, y: f.y, tick: tick - (age || 0), src: 'spotted'}; }
  function forgetFoe(){ delete beliefLast['CT'][foe.id]; }

  var areas = [];
  NAVAREAS.forEach(function(a, i){ if(i % 3) return; if(NAV_BLOCKED[a.id] || !(zoneGraph[a.id] || []).length) return;
    var c = zoneCentroid(a); if(insideSolidWall(c.x, c.y)) return; c.z = a.z; areas.push(c); });

  // A-геометрия: точка П видна из-за угла врагу F (peek), прямой видимости нет, укрытие для отхода есть
  var scen = null;
  for(var fi = 0; fi < areas.length && !scen; fi++){ var F = areas[fi];
    for(var bi = 0; bi < areas.length && !scen; bi++){ var P = areas[bi];
      var d = DM.hypot(P.x-F.x, P.y-F.y); if(d < 300 || d > 800) continue;
      if(hasLOS(P.x, P.y, F.x, F.y, P.z)) continue;                    // за углом
      if(!spotSeen(P, P.z, {x: F.x, y: F.y, z: F.z}, true)) continue;  // но.peek-позиции F видят точку — опасное направление
      placeAt(P); arm(0.35); knowFoe(F);
      var retreat = coverForReload(bot, [{x: F.x, y: F.y}]) && bot.post && bot.post.tag === 'repos:rlcover';
      bot.post = null; bot._reloading = false; bot.reloadUntil = 0; bot._rlCoverT = 0; forgetFoe();
      if(retreat) scen = {P: P, F: F};
    } }
  ok('геометрия A: открытая точка под направлением появления (с укрытием для отхода)', !!scen);
  if(!scen){ console.log(out.join('\n')); process.exitCode = 1; return; }

  // B-геометрия: укрытая точка рядом с тем же типом угрозы (ни прямо, ни с подгляда не видна)
  var cov = null;
  for(var f2 = 0; f2 < areas.length && !cov; f2++){ var F2 = areas[f2];
    for(var b2 = 0; b2 < areas.length && !cov; b2++){ var P2 = areas[b2];
      var d2 = DM.hypot(P2.x-F2.x, P2.y-F2.y); if(d2 < 200 || d2 > 700) continue;
      if(hasLOS(P2.x, P2.y, F2.x, F2.y, P2.z)) continue;
      if(spotSeen(P2, P2.z, {x: F2.x, y: F2.y, z: F2.z}, true)) continue;
      cov = {P: P2, F: F2};
    } }
  ok('геометрия B: укрытая точка с известным врагом рядом', !!cov);

  // ---- A: тактическая перезарядка на открытой точке под опасным направлением ----
  placeAt(scen.P); arm(0.35); knowFoe(scen.F);
  updateReload(bot);
  ok('A открытая точка: перезарядка не началась, уход за укрытие',
     !bot._reloading && bot.post && bot.post.tag === 'repos:rlcover',
     'reloading=' + bot._reloading + ', post=' + (bot.post && bot.post.tag));
  forgetFoe();

  if(cov){
    // ---- B1: укрыт — перезаряжается сразу (в555 сохранён: не ждать, пока инфа протухнет) ----
    placeAt(cov.P); arm(0.35); knowFoe(cov.F);
    updateReload(bot);
    ok('B1 в укрытии — перезарядка сразу', bot._reloading, 'reloading=' + bot._reloading);
    forgetFoe();
  }
  // ---- B2: пустой магазин на открытой точке — перезарядка всё равно начинается (нет бесконечного ожидания) ----
  placeAt(scen.P); arm(0); knowFoe(scen.F);
  updateReload(bot);
  ok('B2 пустой магазин — перезарядка на открытом месте (критично)', bot._reloading, 'reloading=' + bot._reloading);
  forgetFoe();
  // ---- B3: критично мало (10% < 20%) — старый шлюз, перезарядка даже на открытом ----
  placeAt(scen.P); arm(0.1); knowFoe(scen.F);
  updateReload(bot);
  ok('B3 10% магазина — перезарядка даже открыто', bot._reloading, 'reloading=' + bot._reloading);
  forgetFoe();
  // ---- B4: полный магазин — не перезаряжается ----
  placeAt(scen.P); arm(1); knowFoe(scen.F);
  updateReload(bot);
  ok('B4 полный магазин — без перезарядки', !bot._reloading);
  forgetFoe();
  // ---- B5: враг виден сейчас — блокировка и отход (прежняя ветка exSee) ----
  var vis = null;
  for(var f3 = 0; f3 < areas.length && !vis; f3++){ var F3 = areas[f3];
    for(var b3 = 0; b3 < areas.length && !vis; b3++){ var P3 = areas[b3];
      var d3 = DM.hypot(P3.x-F3.x, P3.y-F3.y); if(d3 < 150 || d3 > 800) continue;
      if(hasLOS(P3.x, P3.y, F3.x, F3.y, P3.z)) vis = {P: P3, F: F3};
    } }
  ok('геометрия B5: прямая видимость найдена', !!vis);
  if(vis){ placeAt(vis.P); arm(0.35); knowFoe(vis.F);
    updateReload(bot);
    ok('B5 враг виден — перезарядки нет', !bot._reloading, 'reloading=' + bot._reloading);
    forgetFoe(); }
  // ---- B6: знание устарело (5 с > 4 с) — перезарядка и на открытом (свежесть, не вечная осторожность) ----
  placeAt(scen.P); arm(0.35); knowFoe(scen.F, 5*TICK_HZ);
  updateReload(bot);
  ok('B6 устаревшая инфа — перезарядка идёт', bot._reloading, 'reloading=' + bot._reloading);
  forgetFoe();
  // ---- B7: только что стрелял (<1,5 с) — не стартует (rlWait не тронут) ----
  placeAt(scen.P); arm(0.35); bot.lastShotTick = tick - 50; knowFoe(scen.F);
  updateReload(bot);
  ok('B7 сразу после стрельбы — пауза сохранена', !bot._reloading, 'reloading=' + bot._reloading);
  forgetFoe();
  // ---- B8: врагов не знаем — тактическая перезарядка открыто, как и была ----
  placeAt(scen.P); arm(0.35);
  updateReload(bot);
  ok('B8 нет знания об угрозах — перезарядка сразу', bot._reloading, 'reloading=' + bot._reloading);

  out.push('ИТОГ: проверок ' + out.length + ', провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})();