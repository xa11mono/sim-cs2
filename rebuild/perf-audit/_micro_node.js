// _micro_node.js — изолированные микро-замеры предельных нагрузок на чистом ядре (без браузера).
// node tools/node/core_run.js .tmp/audit/core-mirage.js @rebuild/perf-audit/_micro_node.js
(function () {
  var R = {}; var fails = {};
  freshMatch(3); while (tick < 1200) stepTick();   // инициализация геометрии/графа — бенчи до матча падали
  function bench(name, n, fn) { var t0 = performance.now(); for (var i = 0; i < n; i++) { try { fn(i); } catch (e) { (fails[name] = fails[name] || e.message).slice; } } var ms = performance.now() - t0; R[name] = { n: n, msTotal: Math.round(ms), perCall_us: Math.round(ms / n * 1000 * 10) / 10, fails: fails[name] || 0 }; }
  // случайные проходимые точки
  var pts = []; for (var i = 0; i < 400; i++) { var z = ZONEMAP.zones[(i * 37) % ZONEMAP.zones.length]; var c = ZONE_CENTROIDS[z.id]; if (c) pts.push(c); }
  var M = m3();
  bench('m3Cast_луч_400ед', 20000, function (i) { var a = pts[i % pts.length], b = pts[(i * 7 + 3) % pts.length]; m3Cast(M, a.x, a.y, 40, b.x, b.y, 40, 'sight', false); });
  bench('m3CastTS_тотжелуч', 20000, function (i) { var a = pts[i % pts.length], b = pts[(i * 7 + 3) % pts.length]; m3CastTS(M, a.x, a.y, 40, b.x, b.y, 40, 'sight', false); });
  bench('hasLOS', 20000, function (i) { var a = pts[i % pts.length], b = pts[(i * 11 + 5) % pts.length]; hasLOS(a.x, a.y, b.x, b.y, 40); });
  bench('pointInPoly', 50000, function (i) { var z = ZONEMAP.zones[(i * 13) % ZONEMAP.zones.length]; pointInPoly(400 + (i % 1200), 300 + (i % 1500), z.points); });
  bench('navAt', 20000, function (i) { var p = pts[i % pts.length]; navAt(p.x, p.y, 40); });
  bench('zoneDijkstra_TS', 3000, function (i) { var a = ZONEMAP.zones[(i * 17) % ZONEMAP.zones.length].id, b = ZONEMAP.zones[(i * 29 + 4) % ZONEMAP.zones.length].id; zoneDijkstraTS(a, b, 'T', null); });
  bench('buildWaypointPath', 2000, function (i) { var a = pts[i % pts.length], b = pts[(i * 3 + 1) % pts.length]; buildWaypointPath0(a.x, a.y, 40, b.x, b.y, 40, 'T'); });
  bench('nadeSolve_бросок', 300, function (i) { var a = pts[i % pts.length], b = pts[(i * 5 + 2) % pts.length]; try { nadeSolve('smoke', a.x, a.y, 64, b.x, b.y, false, false, 0); } catch (e) { } });
  bench('pathQ_длинаПути', 3000, function (i) { var a = pts[i % pts.length], b = pts[(i * 9 + 7) % pts.length]; pathLenTo({ x: a.x, y: a.y, team: 'T' }, b.x, b.y); });
  // снимок: упаковка/распаковка
  try { freshMatch(3); while (tick < 1500) stepTick(); var t0 = performance.now(); var S = mkSnapshot ? mkSnapshot() : null; var t1 = performance.now(); var s = mkPack(S); var t2 = performance.now(); var u = mkUnpack(s); var t3 = performance.now(); R.snapshot = { mk_ms: Math.round((t1 - t0) * 10) / 10, pack_ms: Math.round((t2 - t1) * 10) / 10, bytes: s.length, unpack_ms: Math.round((t3 - t2) * 10) / 10 }; } catch (e) { R.snapshot = 'err ' + e.message; }
  // тик: распределение по фазам за матч
  var tk = []; var __st = stepTick; stepTick = function () { var a = performance.now(); var r = __st.apply(this, arguments); tk.push([roundState, (typeof teamTac !== 'undefined' && teamTac.T) ? teamTac.T.phase : '-', performance.now() - a]); return r; };
  freshMatch(5); while (tick < 9000) stepTick();
  var by = {}; tk.forEach(function (x) { var k = x[0] + '/' + x[1]; (by[k] = by[k] || []).push(x[2]); });
  var q = function (a, p) { a = a.slice().sort(function (x, y) { return x - y; }); return a[Math.floor(p * (a.length - 1))]; };
  R.phases = {}; Object.keys(by).forEach(function (k) { R.phases[k] = { n: by[k].length, p50: Math.round(q(by[k], .5) * 10) / 10, p99: Math.round(q(by[k], .99) * 10) / 10, max: Math.round(Math.max.apply(null, by[k]) * 10) / 10 }; });
  console.log('MICRO ' + JSON.stringify(R));
})();
