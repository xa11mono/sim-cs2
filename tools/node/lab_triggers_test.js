// (29.11, переработка §4/§8, этап D) точные триггеры приоритетных ситуаций — положительные и отрицательные примеры
// на синтетических состояниях ядра: defuse:threat / defuse:cover / abort / retake:2vN / reload:open / flashreq /
// contact:setup + совместимость старых спецификаций (sit:defuse, sit:retake без аргументов работают как раньше).
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }
  coreCmd({cmd: 'match', n: 5});
  tick = 1000; roundState = "live";
  var cts = bots.filter(function(b){ return b.team === "CT"; }), ts = bots.filter(function(b){ return b.team === "T"; });
  var CT0 = cts[0], T0 = ts[0];
  function R(ev){ LABREC = {on: true, t0: 500, round0: roundNum, match: matchNum, ev: ev, keys: {}, last: {}, end: null, path: {}, start: null, hi: tick, tk: {}, rs: {}, rm: {}};
    ev.forEach(function(e){ R.keys; }); var K = {}; LABREC.keys = K; return LABREC; }
  function place(b, x, y, z){ b.baseX = b.x = x; b.baseY = b.y = y; b.z = z; }
  var A = navAt(SITES.A.x, SITES.A.y, 0) || {x: SITES.A.x, y: SITES.A.y, z: 0};
  var bx = SITES.A.x, by = SITES.A.y, bz = A.z || 0;

  // —— defuse:threat / defuse:cover ——
  bomb.state = "planted"; bomb.x = bx; bomb.y = by; bomb.z = bz; bomb.explodeTick = tick + 40*64;
  CT0.defusing = true; place(CT0, bx + 10, by, bz);
  beliefLast['CT'][T0.id] = {x: bx + 300, y: by, tick: tick - 64, src: "spotted"};
  T0.alive = true; T0.team = "T";
  ok('defuse:threat — есть угроза, идёт дефуз', !!labSit("defuse:threat"));
  R([{t: 900, k: "bomb", a: "defusing"}, {t: 850, k: "det", a: CT0.id, x: "smoke", px: bx + 150, py: by}]);
  ok('defuse:cover — дым на линии угрозы до дефуза', !!labSit("defuse:cover"), String(labSit("defuse:cover")));
  R([{t: 900, k: "bomb", a: "defusing"}, {t: 850, k: "det", a: CT0.id, x: "smoke", px: bx + 150, py: by + 1500}]);
  ok('defuse:cover — дым не на линии: ложь (отрицательный)', labSit("defuse:cover") === false);
  R([{t: 900, k: "bomb", a: "defusing"}]);
  ok('defuse:cover без дыма: ложь', labSit("defuse:cover") === false);
  ok('старый sit:defuse совместим (истина при любом дефузе)', !!labSit("defuse"));
  CT0.defusing = false;

  // —— abort: прерывание планта / дефуза ——
  CT0.planting = false;
  R([{t: 900, k: "bomb", a: "carried+planting"}]);
  var tsp = ts.filter(function(b){ return b !== T0; }); ts.forEach(function(b){ b.planting = false; });
  ok('abort — начало планта без planted и никто не ставит: истина', !!labSit("abort"), String(labSit("abort")));
  R([{t: 900, k: "bomb", a: "carried+planting"}, {t: 950, k: "bomb", a: "planted"}]);
  ok('abort — плант завершился: ложь (отрицательный)', labSit("abort") === false);
  R([{t: 900, k: "bomb", a: "carried+planting"}]);
  ts[0].planting = true;
  ok('abort — ещё идёт закладка: ложь (не прервано)', labSit("abort") === false);
  ts[0].planting = false;

  // —— retake:2vN ——
  bomb.state = "planted";
  ts.forEach(function(b, i){ b.alive = i < 3; }); cts.forEach(function(b, i){ b.alive = i < 2; });
  CT0._task = {tag: "retake:main"}; CT0.alive = true;
  ok('retake:2v3 — состав 2 на 3 и задача', !!labSit("retake:2v3"));
  ok('retake:2v4 на составе 2v3 — ложь (отрицательный)', labSit("retake:2v4") === false);
  ts.forEach(function(b, i){ b.alive = i < 4; });
  ok('retake:2v4 — состав 2 на 4', !!labSit("retake:2v4"));
  ok('старый sit:retake совместим', !!labSit("retake"));
  CT0._task = null;

  // —— reload:open — перезарядка на точке, видимой с подгляда угрозы ——
  ts.forEach(function(b){ b.alive = true; }); cts.forEach(function(b){ b.alive = true; });
  var areas = []; NAVAREAS.forEach(function(a, i){ if(i % 3) return; if(NAV_BLOCKED[a.id] || !(zoneGraph[a.id] || []).length) return;
    var c = zoneCentroid(a); if(insideSolidWall(c.x, c.y)) return; c.z = a.z; areas.push(c); });
  var pairOpen = null, pairCovered = null;
  for(var i = 0; i < areas.length && (!pairOpen || !pairCovered); i++) for(var j = 0; j < areas.length; j++){
    var P = areas[i], F = areas[j], d = DM.hypot(P.x-F.x, P.y-F.y); if(d < 200 || d > 800) continue;
    var peek = spotSeen(P, P.z, {x: F.x, y: F.y, z: F.z}, true);
    if(!pairOpen && peek) pairOpen = {P: P, F: F};
    if(!pairCovered && !peek && !hasLOS(P.x, P.y, F.x, F.y, P.z) && coverSafe(P, function(){ return P.z; }, [{x: F.x, y: F.y}])) pairCovered = {P: P, F: F};
    if(pairOpen && pairCovered) break;
  }
  ok('геометрия: открытая и укрытая пары найдены', !!pairOpen && !!pairCovered);
  function reloadCase(pair){
    place(CT0, pair.P.x, pair.P.y, pair.P.z);
    CT0._reloading = true; CT0.reloadUntil = tick + 100; CT0._visible = []; CT0._lastSawT = tick - 64;
    beliefLast['CT'][T0.id] = {x: pair.F.x, y: pair.F.y, tick: tick - 64, src: "spotted"};
    T0.alive = true;
    var r = labSit("reload:open"); CT0._reloading = false; CT0.reloadUntil = 0; return r;
  }
  if(pairOpen) ok('reload:open — открытая точка под угрозой: истина', !!reloadCase(pairOpen));
  if(pairCovered) ok('reload:open — за укрытием: ложь (отрицательный)', reloadCase(pairCovered) === false);

  // —— flashreq: просьба/предложение флешки в войсе ——
  R([{t: 900, k: "voice", a: CT0.id, v: "ctflash", x: "даю флешку на Palace — заходим на хлопок", kind: "rtflash"}]);
  ok('flashreq — войс про флешку: истина', !!labSit("flashreq"));
  R([{t: 900, k: "voice", a: CT0.id, x: "враг на миде"}]);
  ok('flashreq — войс без флешки: ложь', labSit("flashreq") === false);

  // —— contact:setup — ранний контакт при фазе подготовки ——
  teamTac.T = teamTac.T || {}; teamTac.T.phase = "setup";
  R([{t: 900, k: "dmg", a: T0.id, v: CT0.id, x: 20}]);
  ok('contact:setup — урон в setup: истина', !!labSit("contact:setup"));
  teamTac.T.phase = "execute";
  ok('contact:setup — урон в execute: ложь (отрицательный)', labSit("contact:setup") === false);
  ok('старый sit:contact совместим', !!labSit("contact"));

  out.push('ИТОГ: проверок ' + (out.length - 1) + ', провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})();