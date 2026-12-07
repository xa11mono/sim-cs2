// _micro_deep.js — углублённые Node-core микробенчи (v649 vs v650): микрооперации, тик 961 по функциям,
// потенциал delta-кадров Worker, m3Cast дубли, pointInPoly, evalTravel, ctProZones, mkMatchClean.
(function () {
  var R = { map: (typeof MAP_NAME !== 'undefined' ? MAP_NAME : 'unknown') };
  var fails = {};

  function bench(name, n, fn) {
    var t0 = performance.now();
    for (var i = 0; i < n; i++) {
      try { fn(i); } catch (e) { fails[name] = fails[name] || e.message; }
    }
    var ms = performance.now() - t0;
    R[name] = { n: n, msTotal: +(ms.toFixed(1)), perCall_us: +(ms / n * 1000).toFixed(2), fails: fails[name] || 0 };
  }

  // Профилируем тик 961 (первый live тик) ДО прогрева свежих матчей
  var prof961 = {};
  var FN_LIST = [
    'freezeLookTick', 'resolveEngagements', 'lookTick', 'lookPlan', 'lookArbiter',
    'tBrain', 'ctBrain', 'nadeBrains', 'nadePrecalcTick', 'throwNade', 'nadeSolve',
    'stepBot', 'moveTick', 'updatePost', 'pickSpots', 'ctProZones', 'ctSetup',
    'beliefTick', 'computeZoneDanger', 'spotExposurePrepared', 'spotExposureWarmTick',
    'zoneDijkstra', 'buildWaypointPath0', 'pathLenTo', 'evalTravel', 'hasLOS',
    'visParts', 'm3Cast', 'pointInPoly', 'navAt', 'probTick', 'invTick'
  ];
  var __orig = {};
  var __active961 = false;
  FN_LIST.forEach(function (nm) {
    try {
      var fn = eval('typeof ' + nm + ' === "function" ? ' + nm + ' : null');
      if (!fn) return;
      __orig[nm] = fn;
      eval(nm + ' = Object.assign(function () { if (!__active961) return __orig["' + nm + '"].apply(this, arguments); var t0 = performance.now(); try { return __orig["' + nm + '"].apply(this, arguments); } finally { var d = performance.now() - t0; var e = prof961["' + nm + '"] || (prof961["' + nm + '"] = {calls:0, inclMs:0}); e.calls++; e.inclMs += d; } }, fn);');
    } catch (e) {}
  });

  // 1. Замер тиков от 0 до 965 на match 3 (включая freeze + первый live тик 961)
  var freezeTimes = [];
  freshMatch(3);
  var t961 = 0, t960 = 0, t962 = 0, t963 = 0;
  while (tick < 965) {
    var curT = tick + 1;
    if (curT === 961) __active961 = true;
    var a0 = performance.now();
    stepTick();
    var dt = performance.now() - a0;
    if (curT === 961) __active961 = false;
    if (curT < 960) freezeTimes.push(dt);
    if (curT === 960) t960 = +dt.toFixed(2);
    if (curT === 961) t961 = +dt.toFixed(2);
    if (curT === 962) t962 = +dt.toFixed(2);
    if (curT === 963) t963 = +dt.toFixed(2);
  }
  Object.keys(prof961).forEach(function (k) { prof961[k].inclMs = +prof961[k].inclMs.toFixed(2); });
  R.tick961 = { t960: t960, t961: t961, t962: t962, t963: t963, freezeMax: +Math.max.apply(null, freezeTimes).toFixed(2), breakdown: prof961 };

  // Снимаем обёртки перед микробенчами чтобы не было оверхеда
  Object.keys(__orig).forEach(function (nm) {
    try { eval(nm + ' = __orig["' + nm + '"];'); } catch (e) {}
  });

  while (tick < 1200) stepTick();

  // 2. Изолированные микробенчи (полная совместимость со схемой _micro_node.js)
  var pts = [];
  for (var i = 0; i < 400; i++) {
    var z = ZONEMAP.zones[(i * 37) % ZONEMAP.zones.length];
    var c = ZONE_CENTROIDS[z.id];
    if (c) pts.push(c);
  }
  var M = m3();
  bench('m3Cast_луч_400ед', 20000, function (i) { var a = pts[i % pts.length], b = pts[(i * 7 + 3) % pts.length]; m3Cast(M, a.x, a.y, 40, b.x, b.y, 40, 'sight', false); });
  bench('m3CastTS_тотжелуч', 20000, function (i) { var a = pts[i % pts.length], b = pts[(i * 7 + 3) % pts.length]; m3CastTS(M, a.x, a.y, 40, b.x, b.y, 40, 'sight', false); });
  bench('hasLOS', 20000, function (i) { var a = pts[i % pts.length], b = pts[(i * 11 + 5) % pts.length]; hasLOS(a.x, a.y, b.x, b.y, 40); });
  bench('pointInPoly', 50000, function (i) { var z = ZONEMAP.zones[(i * 13) % ZONEMAP.zones.length]; pointInPoly(400 + (i % 1200), 300 + (i % 1500), z.points); });
  bench('navAt', 20000, function (i) { var p = pts[i % pts.length]; navAt(p.x, p.y, 40); });
  bench('zoneDijkstra_TS', 3000, function (i) { var a = ZONEMAP.zones[(i * 17) % ZONEMAP.zones.length].id, b = ZONEMAP.zones[(i * 29 + 4) % ZONEMAP.zones.length].id; zoneDijkstraTS(a, b, 'T', null); });
  bench('buildWaypointPath', 2000, function (i) { var a = pts[i % pts.length], b = pts[(i * 3 + 1) % pts.length]; buildWaypointPath0(a.x, a.y, 40, b.x, b.y, 40, 'T'); });
  bench('nadeSolve_бросок', 300, function (i) { var a = pts[i % pts.length], b = pts[(i * 5 + 2) % pts.length]; try { nadeSolve('smoke', a.x, a.y, 64, b.x, b.y, false, false, 0); } catch (e) {} });
  bench('pathQ_длинаПути', 3000, function (i) { var a = pts[i % pts.length], b = pts[(i * 9 + 7) % pts.length]; pathLenTo({ x: a.x, y: a.y, team: 'T' }, b.x, b.y); });
  if (typeof evalTravel === 'function') {
    bench('evalTravel', 5000, function (i) { var a = pts[i % pts.length], b = pts[(i * 9 + 7) % pts.length]; evalTravel({ x: a.x, y: a.y, baseX: a.x, baseY: a.y, z: 0 }, b); });
  }
  if (typeof ctProZones === 'function') {
    bench('ctProZones', 2000, function () { ctProZones('A'); });
  }

  // 3. Проверка дублей m3Cast и вызовов pointInPoly за 300 боевых тиков
  var castCalls = 0, castDups = 0, pipCalls = 0;
  var _origCast = m3Cast, _origPip = pointInPoly, _castSeen = new Set();
  m3Cast = function (M0, x1, y1, z1, x2, y2, z2, mask, two) {
    castCalls++;
    var key = Math.round(x1) + ',' + Math.round(y1) + ',' + Math.round(z1) + '>' + Math.round(x2) + ',' + Math.round(y2) + ',' + Math.round(z2) + ':' + mask;
    if (_castSeen.has(key)) castDups++; else _castSeen.add(key);
    return _origCast.apply(this, arguments);
  };
  pointInPoly = function () { pipCalls++; return _origPip.apply(this, arguments); };
  for (var ct = 0; ct < 300; ct++) {
    _castSeen.clear();
    stepTick();
  }
  m3Cast = _origCast; pointInPoly = _origPip;
  R.hotCounts300 = { castTotal: castCalls, castDups: castDups, castDupPct: +(castDups * 100 / Math.max(1, castCalls)).toFixed(1), castPerTick: +(castCalls / 300).toFixed(1), pipTotal: pipCalls, pipPerTick: +(pipCalls / 300).toFixed(1) };

  // 4. Снимки и Worker frame delta potential
  try {
    freshMatch(3); while (tick < 1500) stepTick();
    var ts0 = performance.now(); var S = mkSnapshot(); var ts1 = performance.now();
    var pk = mkPack(S); var ts2 = performance.now();
    var up = mkUnpack(pk); var ts3 = performance.now();
    var tr0 = performance.now(); mkRestore(up); var tr1 = performance.now();
    R.snapshot = {
      mk_ms: +(ts1 - ts0).toFixed(2),
      pack_ms: +(ts2 - ts1).toFixed(2),
      bytes: pk.length,
      unpack_ms: +(ts3 - ts2).toFixed(2),
      restore_ms: +(tr1 - tr0).toFixed(2)
    };
  } catch (e) { R.snapshot = 'err ' + e.message; }

  // Worker frameMake + diff между двумя последовательными тиками
  try {
    if (typeof frameMake === 'function') {
      var f0 = frameMake(); stepTick(); var f1 = frameMake();
      var j0 = JSON.stringify(f0), j1 = JSON.stringify(f1);
      var changedBotFields = 0, totalBotFields = 0;
      if (f0.bots && f1.bots) {
        for (var bi = 0; bi < f0.bots.length; bi++) {
          var b0 = f0.bots[bi], b1 = f1.bots[bi];
          Object.keys(b1).forEach(function (k) {
            totalBotFields++;
            if (JSON.stringify(b0[k]) !== JSON.stringify(b1[k])) changedBotFields++;
          });
        }
      }
      var topDiff = [];
      Object.keys(f1).forEach(function (k) {
        var s0 = JSON.stringify(f0[k]), s1 = JSON.stringify(f1[k]);
        if (s0 !== s1) topDiff.push({ key: k, bytes: s1 ? s1.length : 0 });
      });
      R.workerFrame = {
        fullBytes: j1.length,
        botFieldsTotal: totalBotFields,
        botFieldsChangedPerTick: changedBotFields,
        changedRatioPct: +(changedBotFields * 100 / Math.max(1, totalBotFields)).toFixed(1),
        topChangedKeys: topDiff
      };
    }
  } catch (e) { R.workerFrame = 'err ' + e.message; }

  // 5. Полный матч по фазам (9000 тиков, match 5)
  var tk = [];
  var __st = stepTick;
  stepTick = function () {
    var a = performance.now();
    var r = __st.apply(this, arguments);
    tk.push([roundState, (typeof teamTac !== 'undefined' && teamTac.T) ? teamTac.T.phase : '-', performance.now() - a]);
    return r;
  };
  freshMatch(5);
  while (tick < 9000) stepTick();
  stepTick = __st;
  var by = {};
  tk.forEach(function (x) { var k = x[0] + '/' + x[1]; (by[k] = by[k] || []).push(x[2]); });
  var q = function (a, p) { a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(p * (a.length - 1))]; };
  R.phases = {};
  Object.keys(by).forEach(function (k) {
    R.phases[k] = {
      n: by[k].length,
      p50: +(q(by[k], .5).toFixed(2)),
      p95: +(q(by[k], .95).toFixed(2)),
      p99: +(q(by[k], .99).toFixed(2)),
      max: +(Math.max.apply(null, by[k]).toFixed(2))
    };
  });

  console.log('MICRO_DEEP ' + JSON.stringify(R));
})();
