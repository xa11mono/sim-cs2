import os
import json
import urllib.request
from playwright.sync_api import sync_playwright

ART = r'C:\Users\Mono\.gemini\antigravity\brain\bfa1b245-980c-47c8-ac8c-2984d5b2fa82'


def get_marks_count():
    try:
        with urllib.request.urlopen('http://localhost:8080/_api/marks', timeout=5) as r:
            d = json.loads(r.read().decode('utf-8'))
            return len(d) if isinstance(d, list) else len(d.get('marks', []))
    except Exception as e:
        return f'err:{e}'


def main():
    marks_before = get_marks_count()
    print('Marks before:', marks_before)

    with sync_playwright() as p:
        br = p.chromium.launch(
            args=['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist']
        )
        ctx = br.new_context(viewport={'width': 1440, 'height': 900})
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append('pageerror: ' + str(e)))
        page.on('console', lambda m: errs.append('console.error: ' + m.text) if m.type == 'error' else None)

        # 1. Mirage Scenario Lab & existing tabs
        page.goto('http://localhost:8080/mirage-radar.html', wait_until='networkidle')
        page.wait_for_selector('#btnLab', timeout=10000)
        page.click('#btnLab')
        page.wait_for_selector('#labMenu.on .tabs .tab', timeout=5000)
        tabs = [el.inner_text().strip() for el in page.query_selector_all('#labMenu .tabs .tab')]
        print('Scenario Lab tabs:', tabs)

        # Open nades.ai tab
        page.click('#labMenu .tabs .tab[data-cat="nai:sample"]')
        page.wait_for_selector('.naiCard', timeout=15000)
        card_mirage = page.query_selector('.naiCard[data-card="nai:mirage:t:smoke:5e8e5c81d06ba781f8b19fe9"]')
        if card_mirage:
            card_mirage.click()
        else:
            page.click('.naiCard')
        page.wait_for_selector('#naiGo', timeout=5000)
        page.wait_for_timeout(300)
        page.screenshot(path=os.path.join(ART, 'nai_stage2_lab_menu.png'))

        # 2. Mirage 2D trajectory & smoke
        page.click('#naiGoEnd')
        try:
            page.wait_for_selector('#naiHud.on', timeout=4000)
        except Exception:
            print('TIMEOUT waiting for #naiHud.on! Console/Page errs:', errs)
            print('Global probe:', page.evaluate('''() => ({
              card: typeof LABV !== 'undefined' && LABV.card,
              m3: typeof m3,
              m3NadeTrace: typeof m3NadeTrace,
              m3Radar: typeof m3Radar,
              nadeTraceFn: typeof nadeTraceFn,
              nadeThrow: typeof nadeThrow,
              nadeLaunch: typeof nadeLaunch,
              nadeState: typeof nadeState,
              nadesTick: typeof nadesTick,
              roundSetState: typeof roundSetState,
              nadeWorldSet: typeof nadeWorldSet,
              damageSetAlive: typeof damageSetAlive,
              active: window.NAI_BENCH && NAI_BENCH.active
            })'''))
            raise
        page.wait_for_timeout(400)
        print('Mirage 2D HUD:', page.inner_text('#naiHud').replace('\n', ' | '))
        page.screenshot(path=os.path.join(ART, 'nai_stage2_mirage_2d.png'))

        # 3. Mirage 3D view
        page.click('#nh3d')
        page.wait_for_timeout(1000)
        page.screenshot(path=os.path.join(ART, 'nai_stage2_mirage_3d.png'))

        # 4. Ancient B Short -> Ramp (run_jump_throw with video_holds) 2D
        page.goto('http://localhost:8080/ancient-radar.html', wait_until='networkidle')
        page.wait_for_selector('#btnLab', timeout=10000)
        page.click('#btnLab')
        page.wait_for_selector('#labMenu.on .tabs .tab', timeout=5000)
        page.click('#labMenu .tabs .tab[data-cat="nai:sample"]')
        page.wait_for_selector('.naiCard', timeout=15000)
        card_anc1 = page.query_selector('.naiCard[data-card="nai:ancient:ct:incendiary:6a9f3c4e5473d2c665b37c52"]')
        if card_anc1:
            card_anc1.click()
        else:
            page.click('.naiCard')
        page.wait_for_selector('#naiGoEnd', timeout=5000)
        page.click('#naiGoEnd')
        page.wait_for_selector('#naiHud.on', timeout=5000)
        page.wait_for_timeout(400)
        print('Ancient 2D HUD:', page.inner_text('#naiHud').replace('\n', ' | '))
        page.screenshot(path=os.path.join(ART, 'nai_stage2_ancient_2d.png'))

        # 5. Ancient B Doors -> B Short (smoke 2.2u) 3D view
        page.click('#nhBack')
        page.wait_for_selector('.naiCard', timeout=5000)
        card_anc2 = page.query_selector('.naiCard[data-card="nai:ancient:t:smoke:6aa857a340f335e5c84f9ea3"]')
        if card_anc2:
            card_anc2.click()
        page.wait_for_selector('#naiGoEnd', timeout=5000)
        page.click('#naiGoEnd')
        page.wait_for_selector('#nh3d', timeout=5000)
        page.click('#nh3d')
        page.wait_for_timeout(1200)
        print('Ancient 3D HUD:', page.inner_text('#naiHud').replace('\n', ' | '))
        page.screenshot(path=os.path.join(ART, 'nai_stage2_ancient_3d.png'))

        print('Browser errors:', len(errs))
        for e in errs:
            print('ERR:', e)
        br.close()

    marks_after = get_marks_count()
    print('Marks after:', marks_after)


if __name__ == '__main__':
    main()
