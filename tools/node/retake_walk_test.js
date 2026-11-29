// (29.11, регрессия: владелец — «CT иногда продолжают идти шагом к установленной бомбе, хотя с учётом реального маршрута и
// оставшегося времени необходимо бежать») Проверка решения «шагом / бегом» на ретейке у хозяина (moveWalkTick → moveWalkWhy /
// moveRunWhy, engine/bot/move) и причины «подход к дефузу» (defuseWalk, engine/core/tick). Мерка «успею ли шагом дойти и
// дефузнуть» обязана считаться по реальному пути навмеша (с высотой), а не по прямой DM.hypot.
// Запуск: python tools/node/core_build.py --map mirage .tmp/core.js && node tools/node/core_run.js .tmp/core.js @tools/node/retake_walk_test.js
// Набор A — ошибочные эпизоды (до исправления бот идёт шагом, после — бегом); набор B — правильные ситуации (шаг сохраняется,
// очевидный бег сохраняется). Геометрия — из навмеша карты (пара «прямая короткая, путь длинный»), координат в коде нет.
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }
  function cent(a){ var sx = 0, sy = 0; a.points.forEach(function(p){ sx += p.x; sy += p.y; }); return {x: sx/a.points.length, y: sy/a.points.length, z: a.z}; }

  coreCmd({cmd: 'match', n: 1});
  tick = 1000;
  var cts = bots.filter(function(b){ return b.team === 'CT' && b.alive; });
  var bot = cts[0];

  // пары участков навмеша: обход стены (путь ≫ прямой) и открытое место (путь ≈ прямая); бомба — в одном конце пары
  var areas = NAVAREAS.filter(function(a){ return !NAV_BLOCKED[a.id] && a.points.length >= 3; }).map(cent);
  var det = null, open = null;
  outer:
  for(var i = 0; i < areas.length; i++){
    for(var j = 0; j < areas.length; j++){
      if(i === j) continue;
      var a = areas[i], c = areas[j];
      var d = DM.hypot(c.x-a.x, c.y-a.y); if(d < 100 || d > 350) continue;
      var L = polyLen(pathPts(c.x, c.y, a.x, a.y, c.z, a.z));
      if(!isFinite(L)) continue;
      if(!det && L - d > 200) det = {pos: c, bomb: a, d: d, L: L, gain: L - d};
      if(!open && L - d < 20) open = {pos: c, bomb: a, d: d, L: L};
      if(det && open) break outer;
    }
  }
  ok('геометрия: обход стены найден', !!det, det ? 'прямая ' + det.d.toFixed(0) + ', путь ' + det.L.toFixed(0) : 'нет пары');
  ok('геометрия: открытое место найдено', !!open, open ? 'прямая ' + open.d.toFixed(0) + ', путь ' + open.L.toFixed(0) : 'нет пары');
  if(!det || !open){ console.log(out.join('\n')); process.exitCode = 1; return; }

  function knowBomb(pt){ teamAgent('CT').know.bombPt = {x: pt.x, y: pt.y, z: pt.z, site: 'A', state: 'planted', gone: false}; }
  function forgetBomb(){ var K = teamAgent('CT').know; K.bombPt = null; K.plantSite = null;
    bots.forEach(function(b){ if(b.know){ b.know.plantSite = null; b.know.plantGuess = null; } }); belief.CT = {}; }
  function plant(pt, leftSec){ bomb.state = 'planted'; bomb.x = pt.x; bomb.y = pt.y; bomb.z = pt.z;
    bomb.explodeTick = tick + Math.round(leftSec*TICK_HZ); }
  function setupBot(pos, tag, kit, weaponKey, target){
    bot.baseX = pos.x; bot.baseY = pos.y; bot.x = pos.x; bot.y = pos.y; bot.z = pos.z;
    bot.post = {tag: tag, x: target.x, y: target.y, look: null};
    bot.state = 'patrol'; bot.holding = false; bot.atPost = false; bot.defusing = false;
    bot._sawEnemy = false; bot.lastIntel = null; bot.heardSound = null; bot._stopPlantUntil = 0;
    bot.nadeTask = null; bot._pie = null; bot.path = []; bot.pathIdx = 0;
    bot.kit = !!kit; bot.weapon = weaponKey ? {key: weaponKey} : null; bot._knife = false;
    bot.walking = false; bot._walkWhy = null; bot._runWhy = null;
  }
  function vWalk(){ return SPEED*WALK_SPEED_FRAC*weaponSpeedMul(bot); }
  function fit(L, defSec){ return L/vWalk() + defSec + 1.5; }   // та же мерка, что в коде: путь / скорость шага + дефуз + запас
  function run(name, expectWalk, expectWhy){
    moveWalkTick(bot);
    var good = bot.walking === expectWalk && (!expectWhy || bot._runWhy === expectWhy);
    ok(name, good, 'walking=' + bot.walking + ', шаг="' + bot._walkWhy + '", бег="' + bot._runWhy + '"');
  }
  var WHY = 'на шифте не успеть к дефузу';

  // ---- набор A: ошибочные эпизоды (путь длиннее прямой; шагом не успеть, бот обязан бежать) ----
  // A1: обход стены, время между «по прямой успею» и «по пути не успею»
  setupBot(det.pos, 'retake', true, null, det.bomb); knowBomb(det.bomb);
  plant(det.bomb, (fit(det.d, 5) + fit(det.L, 5))/2);
  run('A1 обход стены: шагом не успеть — бегом', false, WHY);
  // A2: то же с AWP (шаг медленнее, weaponSpeedMul): старая мерка без скорости оружия считает, что успевает
  setupBot(det.pos, 'retake', true, 'AWP', det.bomb); knowBomb(det.bomb);
  plant(det.bomb, (fit(det.d, 5) + fit(det.L, 5))/2);
  run('A2 обход стены + AWP: шагом не успеть — бегом', false, WHY);

  // ---- набор B: правильные ситуации сохраняются ----
  // B1: тот же обход, времени с запасом — шаг правильный
  setupBot(det.pos, 'retake', true, null, det.bomb); knowBomb(det.bomb);
  plant(det.bomb, fit(det.L, 5) + 5);
  run('B1 обход стены, времени хватает — шагом', true, null);
  // B2: открытое место (путь ≈ прямая), времени мало — бегом (как и было)
  setupBot(open.pos, 'retake', true, null, open.bomb); knowBomb(open.bomb);
  plant(open.bomb, fit(open.d, 5) - 1);
  run('B2 открытое место, времени мало — бегом', false, WHY);
  // B3: подход к дефузу близко (defuseWalk, жребий проходит), времени хватает — шагом
  var near = null;
  [[30,0],[-30,0],[0,30],[0,-30]].forEach(function(o){ if(near) return;
    var p = walk({x: det.bomb.x + o[0], y: det.bomb.y + o[1]}); p.z = det.bomb.z;
    var d = DM.hypot(p.x-det.bomb.x, p.y-det.bomb.y); if(d > 5 && d < 60) near = {pos: p, d: d}; });
  ok('B3 геометрия: точка ближе 60 к бомбе', !!near, near ? 'd=' + near.d.toFixed(0) : 'нет');
  if(near){
    var defBot = null;
    for(var mi = 1; mi <= 40 && !defBot; mi++){ matchNum = mi;
      cts.forEach(function(b){ if(defBot) return;
        var u = hashRand(roundNum*389 + matchNum*71 + b.id.charCodeAt(b.id.length-1)*13);
        if(u < 0.77) defBot = b; }); }
    ok('B3 жребий дефуза найден', !!defBot, 'matchNum=' + matchNum);
    if(defBot){ bot = defBot;
      setupBot(near.pos, 'defuse', true, null, det.bomb); knowBomb(det.bomb);
      plant(det.bomb, fit(near.d, 5) + 5);
      run('B3 близкий дефуз, времени хватает — шагом', true, null);
      // B3b: тот же близкий дефуз, времени мало — бегом
      setupBot(near.pos, 'defuse', true, null, det.bomb); knowBomb(det.bomb);
      plant(det.bomb, fit(near.d, 5) - 1);
      run('B3b близкий дефуз, времени мало — бегом', false, WHY);
      bot = cts[0];
    }
  }
  // B4: позиция бомбы неизвестна (знание пусто) — бегом (как и было: Infinity)
  setupBot(det.pos, 'retake', true, null, det.bomb); forgetBomb();
  plant(det.bomb, fit(det.L, 5) + 5);
  run('B4 бомба неизвестна — бегом', false, WHY);
  // B5: граница набора сапёра на открытом месте: с набором (5 с) шагом успевает, без (10 с) — нет
  setupBot(open.pos, 'retake', true, null, open.bomb); knowBomb(open.bomb);
  plant(open.bomb, (fit(open.d, 5) + fit(open.d, 10))/2);
  run('B5a с набором успевает — шагом', true, null);
  setupBot(open.pos, 'retake', false, null, open.bomb); knowBomb(open.bomb);
  plant(open.bomb, (fit(open.d, 5) + fit(open.d, 10))/2);
  run('B5b без набора не успевает — бегом', false, WHY);

  out.push('ИТОГ: ' + (out.length - 2) + ' проверок, провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})();