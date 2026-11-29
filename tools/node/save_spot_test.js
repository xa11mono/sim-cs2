// (29.11, регрессия: владелец — «CT выбирают позицию для сейва, до которой не успевают добраться до взрыва; иногда позиция
// недоступна или неоправданно далека») Изолированная проверка pickSaveSpot (хозяин — engine/team/save-retake.js).
// Инварианты:
//   P1 — при planted бомбе возвращённая точка достижима реальным путём навмеша до взрыва (время пути ≤ остаток − 1 с, тот же
//        запас, что в коде) ИЛИ это объявленный крайний случай — CT-спавн;
//   P2 — спавн-фолбэк допустим, только если достижимой скрытой взрывобезопасной позиции нет вовсе (перебор тех же условий).
// Эпизоды ищутся перебором прорежённых участков карты (то же прореживание i%3, что в коде) и остатков таймера; T «известны»
// рядом с ботом (радар), как в реальном сейве. Геометрия — из навмеша, координаты в тесте не зашиты.
// Запуск: python tools/node/core_build.py --map mirage .tmp/core-save.js && node tools/node/core_run.js .tmp/core-save.js @tools/node/save_spot_test.js
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }

  coreCmd({cmd: 'match', n: 1});
  tick = 1000;
  var cts = bots.filter(function(b){ return b.team === 'CT' && b.alive; });
  var bot = cts[0];
  // бомба — на сайте A (знание CT = точная точка); позиции ботов — за радиусом поражения взрыва
  var bp = walk({x: SITES.A.x, y: SITES.A.y});
  var bpa = navAt(bp.x, bp.y, 0); bp.z = bpa ? bpa.z : 0;
  function plant(leftSec){
    bomb.state = 'planted'; bomb.x = bp.x; bomb.y = bp.y; bomb.z = bp.z;
    bomb.explodeTick = tick + Math.round(leftSec*TICK_HZ);
    teamAgent('CT').know.bombPt = {x: bp.x, y: bp.y, z: bp.z, site: 'A', state: 'planted', gone: false};
  }
  function place(p){ bot.baseX = p.x; bot.baseY = p.y; bot.x = p.x; bot.y = p.y; bot.z = p.z; bot.post = null; bot._saveSpot = null; }
  function pathTime(p, s, z){ return polyLen(pathPts(p.x, p.y, s.x, s.y, p.z, z == null ? null : z))/SPEED; }
  function atSpawn(s){ return DM.hypot(s.x-CT_SPAWN.x, s.y-CT_SPAWN.y) < 2; }
  function inv(p, s, T){ return atSpawn(s) || pathTime(p, s) <= T - 1 + 0.05; }
  // знание CT о T (радар): две свежие точки рядом с ботом — иначе бот «сейвит на месте» и решение не проверяется
  var tsLive = bots.filter(function(b){ return b.team === 'T' && b.alive; });
  function tPts(p){ return [{x: p.x + 200, y: p.y}, {x: p.x, y: p.y + 200}]; }
  function knowT(p){ var pts = tPts(p);
    for(var k = 0; k < pts.length && k < tsLive.length; k++)
      beliefLast['CT'][tsLive[k].id] = {x: pts[k].x, y: pts[k].y, tick: tick, src: 'spotted'}; }
  function clearT(){ tsLive.forEach(function(t){ delete beliefLast['CT'][t.id]; }); }
  // P2: существует ли достижимая скрытая взрывобезопасная позиция (перебор участков, те же фильтры, путь вместо прямой)
  function existsReachable(p, T, pts){
    var R = (T - 1)*SPEED;
    for(var i = 0; i < NAVAREAS.length; i++){ if(i % 3) continue;
      var a = NAVAREAS[i]; if(NAV_BLOCKED[a.id] || !(zoneGraph[a.id] || []).length) continue;
      var c = zoneCentroid(a); if(insideSolidWall(c.x, c.y)) continue;
      if(DM.hypot(c.x-p.x, c.y-p.y) > R) continue;                 // путь не короче прямой — дальше радиуса сразу «нет»
      if(bombDamageAt(c.x, c.y, bombKnownFor(bot)) > 0) continue;  // взрыв — по знанию CT
      if(DM.hypot(c.x-CT_SPAWN.x, c.y-CT_SPAWN.y) < 220) continue;
      var dT = Infinity, seen = false;
      pts.forEach(function(t){ dT = Math.min(dT, DM.hypot(c.x-t.x, c.y-t.y)); if(hasLOS(c.x, c.y, t.x, t.y)) seen = true; });
      if(seen || dT < 500) continue;
      var route = pathPts(p.x, p.y, c.x, c.y, p.z, a.z), seenP = false;
      for(var k = 0; k < route.length && !seenP; k++) pts.forEach(function(t){ if(!seenP && hasLOS(route[k][0], route[k][1], t.x, t.y)) seenP = true; });
      if(seenP) continue;
      if(polyLen(route)/SPEED > T - 1) continue;   // строгая мерка кода (запас −1 с), без допуска
      return {c: c, z: a.z, L: polyLen(route)};
    }
    return null;
  }

  // ---- набор A: скан состояний — нарушения P1 / P2
  var areas = [];
  for(var i = 0; i < NAVAREAS.length; i++){ if(i % 3) continue;
    var a = NAVAREAS[i];
    if(NAV_BLOCKED[a.id] || !(zoneGraph[a.id] || []).length) continue;
    var c = zoneCentroid(a); if(insideSolidWall(c.x, c.y)) continue;
    if(DM.hypot(c.x-bp.x, c.y-bp.y) < 1250) continue;   // за радиусом поражения взрыва (BOMB_DMG.reach = 1160)
    c.z = a.z; areas.push(c); }
  if(!areas.length){ console.log('FAIL нет участков для теста — карта/пороги не совпали'); process.exitCode = 1; return; }
  var budgets = [5, 7, 10, 14, 20], viol = [], checked = 0, spawns = 0;
  for(var ai = 0; ai < areas.length && viol.length < 3; ai++){
    for(var bi = 0; bi < budgets.length && viol.length < 3; bi++){
      var T = budgets[bi], p = areas[ai];
      place(p); plant(T); knowT(p);
      var s = pickSaveSpot(bot); checked++;
      if(!s) { viol.push({T: T, msg: 'null'}); continue; }
      if(!inv(p, s, T)){ viol.push({T: T, msg: 'выбрана точка, путь ' + pathTime(p, s).toFixed(1) + ' с > остатка ' + (T-1) + ' с'}); continue; }
      if(atSpawn(s)){ spawns++;
        var ex = existsReachable(p, T, tPts(p));
        if(ex) viol.push({T: T, msg: 'спавн-фолбэк, хотя есть достижимая позиция (путь ' + (ex.L/SPEED).toFixed(1) + ' с)'}); }
    }
  }
  clearT();
  ok('A недостижимых/неоправданных позиций сейва нет (проверено ' + checked + ' состояний, участков ' + areas.length + ', спавн-фолбэков ' + spawns + ')',
     viol.length === 0, viol.map(function(v){ return 'остаток ' + v.T + ' с: ' + v.msg; }).join('; '));

  // ---- набор B: правильное поведение сохраняется
  // B1: времени с запасом — точка есть, не спавн, взрывобезопасна, достижима
  place(areas[0]); plant(35); knowT(areas[0]);
  var s1 = pickSaveSpot(bot);
  ok('B1 времени хватает — не спавн, достижима, взрывобезопасна',
     !!s1 && !atSpawn(s1) && inv(areas[0], s1, 35) && bombDamageAt(s1.x, s1.y, bombKnownFor(bot)) === 0,
     s1 ? 'путь ' + pathTime(areas[0], s1).toFixed(1) + ' с из 34 с' : 'null');
  clearT();
  // B2: бомба не установлена (preSave) — точка возвращается, без расчёта времени
  bomb.state = 'carried';
  var s2 = pickSaveSpot(bot);
  ok('B2 без бомбы (preSave) — возвращает точку', !!s2 && typeof s2.x === 'number');
  plant(35);
  // B3: позиция бомбы команде неизвестна — выбор работает (взрыв — по знанию, истина не читается)
  teamAgent('CT').know.bombPt = null; teamAgent('CT').know.plantSite = null;
  bots.forEach(function(b){ if(b.know){ b.know.plantSite = null; b.know.plantGuess = null; } }); belief.CT = {};
  var s3 = pickSaveSpot(bot);
  ok('B3 бомба неизвестна — возвращает точку, без падения', !!s3 && typeof s3.x === 'number');
  // B4: сейв T — механика не менялась (pickSaveSpotT возвращает точку не ближе 500 к сайтам)
  var tb = tsLive[0];
  var s4 = pickSaveSpotT(tb);
  var dSite = Math.min(DM.hypot(s4.x-SITES.A.x, s4.y-SITES.A.y), DM.hypot(s4.x-SITES.B.x, s4.y-SITES.B.y));
  ok('B4 сейв T работает (≥500 от сайта)', !!s4 && dSite >= 499, 'dSite=' + dSite.toFixed(0));
  // B5: времени почти нет (2 с) и T рядом — крайний случай: спавн или инвариант достижимости
  place(areas[0]); plant(2); knowT(areas[0]);
  var s5 = pickSaveSpot(bot);
  ok('B5 времени нет — спавн (крайний случай) или достижимая точка', !!s5 && inv(areas[0], s5, 2),
     s5 && atSpawn(s5) ? 'спавн (крайний случай)' : (s5 ? 'путь ' + pathTime(areas[0], s5).toFixed(1) + ' с' : 'null'));
  clearT();

  out.push('ИТОГ: проверок ' + out.length + ', провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})();