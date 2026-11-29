# (третья партия §4–5) Живой браузер: цена checkpoint на границах фаз и память при длинной работе с перемотками.
# Запуск: python tools/page/lab_stutter_bench.py   (нужен свежий dist/sim.html и сервер 8077)
import json
from playwright.sync_api import sync_playwright
URL = "http://127.0.0.1:8077/dist/sim.html"
errors = []
SETUP = ("() => window.__ev("
  "'window.__cps = []; var _ck = mkCheckpoint; mkCheckpoint = function(){ var t=performance.now(); _ck();"
  " window.__cps.push({tick: MK.lastCpTick, ms: Math.round(performance.now()-t)}); };"
  " window.__frames = []; window.__rafOn = true;"
  " (function(){ var prev = performance.now();"
  "   function f(ts){ if(!window.__rafOn) return; window.__frames.push(Math.round(ts - prev)); prev = ts;"
  "     if(window.__frames.length < 6000) requestAnimationFrame(f); } requestAnimationFrame(f); })();"
  " labSet({tTac:\\\"execA_tetris\\\", strict:true}); freshMatch(355236);"
  " LABV.on = true; if(!LABV.ui) labInit(); LABV.run = {seed:355236, round:1, scenario:\\\"stutter\\\"}; LABV.rate = 2;"
  " labRecStart({s:1}); paused = false; 1')")
READ = ("() => window.__ev("
  "'(function(){ paused = true;"
  " var fs = window.__frames.filter(function(x){ return x > 0; }).slice(-2500).sort(function(a,b){ return a-b; });"
  " var q = function(p){ return fs[Math.min(fs.length-1, Math.floor(fs.length*p))]; };"
  " var cm = window.__cps.map(function(c){ return c.ms; }).sort(function(a,b){ return a-b; });"
  " return JSON.stringify({frames: fs.length, frameP50: q(0.5), frameP95: q(0.95), frameMax: fs[fs.length-1],"
  "  checkpoints: window.__cps.length, cpP50: cm[cm.length>>1], cpMax: cm[cm.length-1],"
  "  cpTicks: window.__cps.map(function(c){ return c.tick; }).join(\\\",\\\"),"
  "  heapMB: Math.round(performance.memory.usedJSHeapSize/1048576)}); })()' )")
MEM = ("() => window.__ev("
  "'JSON.stringify({growthKB: Math.round((performance.memory.usedJSHeapSize - window.__h0)/1024),"
  " cps: MK.cps.length, heapMB: Math.round(performance.memory.usedJSHeapSize/1048576)})')")
def run():
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1440, "height": 860})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL, wait_until="load"); pg.wait_for_timeout(1200)
        pg.evaluate(SETUP)
        pg.wait_for_function("() => window.__ev('tick > 2400')", timeout=180000)
        live = json.loads(pg.evaluate(READ))
        pg.evaluate("() => window.__ev('window.__h0 = performance.memory.usedJSHeapSize')")
        for i in range(3):
            for t in [300, 900, 1500, 2200, 500, 1100, 1800, 2390]:
                pg.evaluate("(tt) => window.__ev('labSeek(' + tt + ')')", t)
                pg.wait_for_function("() => window.__ev('!MK.busy')", timeout=30000)
        mem = json.loads(pg.evaluate(MEM))
        b.close()
    print(json.dumps({"live": live, "after_24_seeks": mem, "js_errors": errors[:5]}, ensure_ascii=False, indent=1))
run()
