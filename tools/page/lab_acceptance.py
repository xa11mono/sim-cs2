# (29.11, приёмка v647 §5) браузерная проверка лаборатории: отчёт, консоль, фильтры, клик по событию,
# перемотка назад/вперёд, продолжение записи, завершение раунда, ошибки JS. Страница — dist/sim.html
# (тот же код, что публикуется, с тестовым входом __ev для управления). Скриншоты — rebuild/scenario-lab-rework/shots/.
# Запуск: python tools/page/lab_acceptance.py   (нужен сервер 127.0.0.1:8077)
import json, sys, pathlib
from playwright.sync_api import sync_playwright
URL = "http://127.0.0.1:8077/dist/sim.html"
OUT = pathlib.Path("rebuild/scenario-lab-rework/shots"); OUT.mkdir(parents=True, exist_ok=True)
errors = []
def run():
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_page(viewport={"width": 1440, "height": 860})
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append("console.error: " + m.text) if m.type == "error" else None)
        pg.goto(URL, wait_until="load"); pg.wait_for_timeout(1500)
        # сценарий: строгий режим, execA_tetris, seed 355236; играем до тика 2400 через реальный кадровый цикл
        pg.evaluate("""() => { window.__ev(`
          labSet({tTac:"execA_tetris", strict:true}); freshMatch(355236);
          var rec=-1; while(tick < 2400){ if(rec!==roundNum){ labRecStart({acc:1}); rec=roundNum; } stepTick(); labRecTick(); }
          LABV.on = true; LABV.run = {seed: 355236, round: 1, scenario: "приёмка"}; if(!LABV.ui) labInit();
          LABREC.hi;`) }""")
        hi = pg.evaluate("() => window.__ev('String(LABREC.hi)+\"|\"+LABREC.on+\"|\"+LABREC.ev.length')")
        # 1) отчёт (прежний краш «Ещё → Разбор → Отчёт»)
        rep = pg.evaluate("() => { try { window.__ev('labReportShow()'); return window.__ev('LABV.ui.ins.innerHTML.length'); } catch(e){ return 'ERR: '+e.message } }")
        pg.screenshot(path=str(OUT/"01_report.png"))
        # 2) консоль событий: открыть, фильтры, поиск
        con = pg.evaluate("""() => { window.__ev(`LABV.evOpen=true; labEvToggle();`);
            var n = window.__ev(`document.querySelectorAll('.evrow').length`);
            window.__ev(`LABEV.filt='nade'; labEvRender();`);
            var n2 = window.__ev(`document.querySelectorAll('.evrow').length`);
            window.__ev(`LABEV.filt='all'; LABEV.q='смок'; labEvRender();`);
            var n3 = window.__ev(`document.querySelectorAll('.evrow').length`);
            window.__ev(`LABEV.q=''; LABEV.filt='all'; labEvRender();`);
            return JSON.stringify({rows:n, nade:n2, qsmoke:n3}) }""")
        pg.screenshot(path=str(OUT/"02_console.png"))
        # 3) клик по событию (перемотка к броску) + пауза синхронна на обеих кнопках
        jump = pg.evaluate("""() => { var t = window.__ev(`((LABREC.ev.filter(function(e){return e.k==='throw';})[0]||{}).t)||0`);
            window.__ev(`labEvJump({t:"+t+", who:'T2'})`);
            return JSON.stringify({to:t, tick:window.__ev('String(tick)'), paused:window.__ev('String(paused)'),
              btn:document.getElementById('btnPause').textContent, labP:(document.getElementById('labP')||{}).textContent}) }""")
        pg.screenshot(path=str(OUT/"03_after_jump.png"))
        # 4) перемотка вперёд за середину, затем назад: запись не умирает, история цела, дублей нет
        rw = pg.evaluate("""() => { window.__ev(`labSeek(2200)`); var a=window.__ev(`LABREC.on`);
            window.__ev(`while(tick<2200){ stepTick(); labRecTick(); }`);
            window.__ev(`labSeek(1000)`); window.__ev(`while(tick<1000){ stepTick(); labRecTick(); }`);
            var n1=window.__ev(`LABREC.ev.length`);
            window.__ev(`labSeek(2400)`); window.__ev(`while(tick<2400){ stepTick(); labRecTick(); }`);
            var n2=window.__ev(`LABREC.ev.length`);
            var dup=window.__ev(`(function(){var k={},d=0;LABREC.ev.forEach(function(e){var x=e.t+'|'+e.k+'|'+(e.a||'')+'|'+(e.v||'')+'|'+(e.x||'');if(k[x])d++;k[x]=1});return d})()`);
            return JSON.stringify({onAfterFwd:a, evAt1000:n1, evBack2400:n2, dups:dup, hi:window.__ev(`String(LABREC.hi)`), on:window.__ev(`String(LABREC.on)`), end:window.__ev(`String(LABREC.end)`)}) }""")
        pg.screenshot(path=str(OUT/"04_rewind.png"))
        # 5) продолжение записи живым ходом от середины до конца раунда: новых событий добавляются, end не ставится перемоткой
        cont = pg.evaluate("""() => { window.__ev(`labSeek(1500)`); window.__ev(`while(tick<1500){ stepTick(); labRecTick(); }`);
            var before=window.__ev(`LABREC.ev.length`);
            window.__ev(`while(roundState!=='freeze' && tick<LABREC.hi+600){ stepTick(); labRecTick(); }`);
            return JSON.stringify({before:before, after:window.__ev(`LABREC.ev.length`), on:window.__ev(`String(LABREC.on)`), hi:window.__ev(`String(LABREC.hi)`), tick:window.__ev(`String(tick)`)}); }""")
        # 6) нет наложений: габариты панели событий и области войса
        lay = pg.evaluate("""() => window.__ev(`(function(){ var ins = LABV.ui.ins.getBoundingClientRect();
            var voice = document.querySelector('#voiceLog, .voice, #voice'); var v = voice && voice.getBoundingClientRect();
            function inter(a,b){ if(!a||!b) return null; return !(a.right<b.left||b.right<a.left||a.bottom<b.top||b.bottom<a.top); }
            return JSON.stringify({insVisible: LABV.ui.ins.classList.contains('on'), overlapVoice: v? inter(ins,v):'нет узла войса'}); })()`)""")
        pg.screenshot(path=str(OUT/"05_final.png"))
        b.close()
    print(json.dumps({"hi": hi, "report_len": rep, "console": con, "jump": jump, "rewind": rw, "continue": cont, "layout": lay,
                      "js_errors": errors[:8]}, ensure_ascii=False, indent=1))
    sys.exit(0 if not errors else 1)
run()
