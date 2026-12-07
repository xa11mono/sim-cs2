import os
import json
import urllib.request
from playwright.sync_api import sync_playwright

ART = r'C:\Users\Mono\.gemini\antigravity\brain\bfa1b245-980c-47c8-ac8c-2984d5b2fa82'


def main():
    with sync_playwright() as p:
        br = p.chromium.launch(
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
        )
        ctx = br.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        page.add_init_script('''(() => {
          window.__sndLog = { decoded: 0, starts: [], loops: 0 };
          const Orig = window.AudioContext || window.webkitAudioContext;
          if (!Orig) return;
          const origDecode = Orig.prototype.decodeAudioData;
          Orig.prototype.decodeAudioData = function(buf, ok, err) {
            window.__sndLog.decoded++;
            return origDecode.call(this, buf, ok, err);
          };
          const origCreate = Orig.prototype.createBufferSource;
          Orig.prototype.createBufferSource = function() {
            const src = origCreate.call(this);
            const origStart = src.start.bind(src);
            src.start = function(...a) {
              if (src.loop) window.__sndLog.loops++;
              window.__sndLog.starts.push({ t: Math.round(performance.now()), loop: !!src.loop, dur: src.buffer ? +src.buffer.duration.toFixed(3) : 0 });
              return origStart(...a);
            };
            return src;
          };
        })();''')
        errs = []
        page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errs.append('console.error: ' + m.text) if m.type == 'error' else None)

        # 1. Mirage standing_throw POV (T Roof -> Stairs): все 4 фазы + проверка звуков
        page.goto('http://localhost:8080/mirage-radar.html', wait_until='networkidle')
        page.wait_for_selector('#btnLab', timeout=10000)
        # Включаем оригинальный звук только если он выключен (кнопка #btnSnd без класса .on),
        # затем кликом по #btnLab активируем AudioContext пользователя
        if page.locator('#btnSnd').count() and 'on' not in (page.locator('#btnSnd').get_attribute('class') or ''):
            page.click('#btnSnd')
            page.wait_for_timeout(200)
        page.click('#btnLab')
        page.wait_for_selector('#labMenu.on .tabs .tab[data-cat="nai:sample"]', timeout=8000)
        page.click('#labMenu .tabs .tab[data-cat="nai:sample"]')
        page.wait_for_selector('.naiCard[data-card="nai:mirage:t:smoke:5e8e5c81d06ba781f8b19fe9"]', timeout=15000)
        page.click('.naiCard[data-card="nai:mirage:t:smoke:5e8e5c81d06ba781f8b19fe9"]')
        page.wait_for_selector('#naiGoPov', timeout=5000)
        page.click('#naiGoPov')
        page.wait_for_selector('#naiHud.on', timeout=5000)
        # Дадим проиграться полёту и отскокам целиком (pickup -> throw -> 4 bounces -> smoke pop)
        page.wait_for_timeout(4600)

        snd_live = page.evaluate('() => ({ decoded: window.__sndLog.decoded, count: window.__sndLog.starts.length })')
        print('Audio during live play:', snd_live)

        # Проверка состояния чекбоксов траекторий (в POV должны быть выкл. по умолч.)
        chk = page.evaluate('''() => ({
          refChecked: document.getElementById('nhChkRef').checked,
          simChecked: document.getElementById('nhChkSim').checked,
          active: window.NAI_BENCH && NAI_BENCH.active
        })''')
        print('POV default checkboxes:', chk)

        # Переходим на фазу 1 (стоп таймера + сброс) и проверяем, что при паузе/перемотке/+1 звук НЕ дублируется
        page.click('#nhPh1')
        page.wait_for_timeout(200)
        cnt_before_seek = page.evaluate('() => window.__sndLog.starts.length')
        page.screenshot(path=os.path.join(ART, 'pov_mirage_1_equip.png'))

        # Фаза 2: Прицеливание
        page.click('#nhPh2')
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(ART, 'pov_mirage_2_aim.png'))

        # Фаза 3: Непосредственно перед выпуском (+ включим панель сверки!)
        page.click('#nhPh3')
        page.click('#nhCmp')
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(ART, 'pov_mirage_3_prerelease.png'))
        page.click('#nhCmp')

        # Фаза 4: После броска (граната в полёте, view-model скрыта!)
        page.click('#nhPh4')
        page.wait_for_timeout(200)
        page.screenshot(path=os.path.join(ART, 'pov_mirage_4_postthrow.png'))

        page.click('#nhStep')
        page.click('#nhEnd')
        cnt_after_seek = page.evaluate('() => window.__sndLog.starts.length')
        print('Audio added during seek/+1/end (expect 0):', cnt_after_seek - cnt_before_seek)

        # 2. Jump throw на Mirage: Tetris -> Ticket Booth (molotov)
        page.click('#nhBack')
        page.wait_for_selector('.naiCard[data-card="nai:mirage:t:molotov:6a9f36255473d2c665aed66c"]', timeout=8000)
        page.click('.naiCard[data-card="nai:mirage:t:molotov:6a9f36255473d2c665aed66c"]')
        page.wait_for_selector('#naiGoPov', timeout=5000)
        page.click('#naiGoPov')
        page.wait_for_selector('#nhPh3', timeout=5000)
        page.click('#nhPh3')
        page.wait_for_timeout(450)
        page.screenshot(path=os.path.join(ART, 'pov_mirage_jump_pre.png'))
        page.click('#nhPh4')
        page.wait_for_timeout(350)
        page.screenshot(path=os.path.join(ART, 'pov_mirage_jump_post.png'))

        # 3. Ancient run_jump_throw (CT B Short -> Ramp incendiary): перед вылетом и после
        page.goto('http://localhost:8080/ancient-radar.html', wait_until='networkidle')
        page.wait_for_selector('#btnLab', timeout=10000)
        page.click('#btnLab')
        page.wait_for_selector('#labMenu.on .tabs .tab[data-cat="nai:sample"]', timeout=8000)
        page.click('#labMenu .tabs .tab[data-cat="nai:sample"]')
        page.wait_for_selector('.naiCard[data-card="nai:ancient:ct:incendiary:6a9f3c4e5473d2c665b37c52"]', timeout=15000)
        page.click('.naiCard[data-card="nai:ancient:ct:incendiary:6a9f3c4e5473d2c665b37c52"]')
        page.wait_for_selector('#naiGoPov', timeout=5000)
        page.click('#naiGoPov')
        page.wait_for_selector('#nhPh3', timeout=5000)
        page.click('#nhPh3')
        page.wait_for_timeout(500)
        page.screenshot(path=os.path.join(ART, 'pov_ancient_runjump_pre.png'))
        page.click('#nhPh4')
        page.wait_for_timeout(400)
        page.screenshot(path=os.path.join(ART, 'pov_ancient_runjump_post.png'))

        print('Browser errors:', len(errs))
        for e in errs:
            print('ERR:', e)
        br.close()


if __name__ == '__main__':
    main()
