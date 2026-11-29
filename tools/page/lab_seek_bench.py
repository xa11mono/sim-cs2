# (этап O) Замер стоимости перемотки: время полного перехода, пересчитанные тики, снимки, heap, совпадение
# состояния при продолжении. Запись — как на странице (stepTick + labRecTick + mkAfterTicks). Запуск:
# python tools/page/lab_seek_bench.py   (нужен сервер 8077 и свежий dist/sim.html)
import json
from playwright.sync_api import sync_playwright
URL = "http://127.0.0.1:8077/dist/sim.html"
errors = []
SETUP = """() => window.__ev(`
  var _st = stepTick; window.__stN = 0; stepTick = function(){ window.__stN++; return _st.apply(null, arguments); };
  var _g = mkGoTo; mkGoTo = function(m, t, cb){ window.__seekDone = false; _g(m, t, function(){ window.__seekDone = true; if(cb) cb(); }); };
  labSet({tTac:"execA_tetris", strict:true}); freshMatch(355236);
  LABV.on = true; if(!LABV.ui) labInit(); LABV.run = {seed: 355236, round: 1, scenario: "bench"}; paused = false; var rec = -1;
  while(tick < 2400){ if(rec !== roundNum){ labRecStart({bench:1}); rec = roundNum; } stepTick(); labRecTick(); mkAfterTicks(); }
  paused = true;
  window.__fp2400 = labStateFp(); 1`)"""
SNAP = """() => window.__ev(`(function(){ var c = MK.cps.filter(function(x){ return x.match === matchNum; });
  return JSON.stringify({n: c.length, firstTick: c.length ? c[0].tick : null, ticks: c.map(function(x){ return x.tick; }).join(","),
    heapMB: Math.round(performance.memory.usedJSHeapSize/1048576)}) })()`)"""
READ = """() => window.__ev(`JSON.stringify({tick: tick, ms: Math.round(performance.now() - window.__t0),
  recalc: window.__stN, cps: MK.cps.length, heapMB: Math.round(performance.memory.usedJSHeapSize/1048576)})`)"""
CONT = """() => window.__ev(`(function(){ var _s = stepTick, n = 0; stepTick = function(){ n++; return _s.apply(null, arguments); };
  while(tick < 2400){ stepTick(); labRecTick(); } stepTick = _s;
  return JSON.stringify({recalcTo2400: n, fpMatch: labStateFp() === window.__fp2400, ev: LABREC.ev.length, on: LABREC.on}); })()`)"""
DUP = """() => window.__ev(`(function(){ var k = {}, d = 0; LABREC.ev.forEach(function(e){
    var x = e.t + '|' + e.k + '|' + (e.a||'') + '|' + (e.v||'') + '|' + (e.x||''); if(k[x]) d++; k[x] = 1; });
  var th = LABREC.ev.filter(function(e){ return e.k === 'throw'; }); var tk = {}, tdup = 0;
  th.forEach(function(e){ var x = e.a + '|' + e.x + '|' + Math.round(e.tx) + ',' + Math.round(e.ty);
    if(tk[x] !== undefined && e.t - tk[x] < 8) tdup++; tk[x] = e.t; });
  return JSON.stringify({dups: d, throws: th.length, nearDupThrows: tdup}); })()`)"""
def run():
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1440, "height": 860})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL, wait_until="load"); pg.wait_for_timeout(1200)
        pg.evaluate(SETUP)
        snap = json.loads(pg.evaluate(SNAP))
        seq = [2390, 300, 2390, 1200, 2100, 300, 2100, 1200]
        res = []
        for t in seq:
            pg.evaluate("(tt) => window.__ev('window.__stN = 0; window.__t0 = performance.now(); labSeek(' + tt + ')')", t)
            pg.wait_for_function("(tt) => window.__ev('window.__seekDone && tick===' + tt + ' && !MK.busy')", arg=t, timeout=60000)
            res.append(json.loads(pg.evaluate(READ)))
        pg.evaluate("() => window.__ev('labSeek(1200)')")
        pg.wait_for_function("() => window.__ev('window.__seekDone && tick===1200 && !MK.busy')", timeout=60000)
        c2 = json.loads(pg.evaluate(CONT))
        dup = json.loads(pg.evaluate(DUP))
        b.close()
    print(json.dumps({"snapshots": snap, "seeks": res, "continue": c2, "duplicates": dup, "js_errors": errors[:5]}, ensure_ascii=False, indent=1))
run()
