# Публикуемая версия: python3 src/mkpub.py [--map ancient] → <карта>-radar.html (для Ancient — ancient-radar.html)
# Берёт игру (склейка src/game/* — src/gamesrc.py; v239 = v166) целым документом (v430) и убирает тестовый вход window.__ev.
# v317: вшивает набор выбранной карты (data/maps/<карта>/, src/mapset.py).
import os, sys, re as _re, datetime as _dt
HERE = os.path.dirname(os.path.abspath(__file__))


def strip_line_comments(text: str) -> str:
    """Удаляет однострочные `//`-комментарии вне многострочных шаблонных литералов и `<style>`."""
    out = []
    in_bt = False
    in_style = False
    for line in text.split('\n'):
        low = line.lower()
        if not in_bt and '<style' in low and '</style>' not in low[low.index('<style'):]:
            in_style = True
            out.append(line)
            continue
        if in_style:
            if '</style>' in low:
                in_style = False
            out.append(line)
            continue
        if not in_bt and _re.match(r'^\s*//', line):
            continue
        out.append(line)
        i, n = 0, len(line)
        q = None
        while i < n:
            ch = line[i]
            if in_bt:
                if ch == '\\':
                    i += 2
                    continue
                if ch == '`':
                    in_bt = False
            elif q is not None:
                if ch == '\\':
                    i += 2
                    continue
                if ch == q:
                    q = None
            else:
                if ch == '/' and i + 1 < n and line[i + 1] == '/':
                    break
                if ch in ("'", '"'):
                    q = ch
                elif ch == '`':
                    in_bt = True
            i += 1
    return '\n'.join(out)


def main():
    sys.path.insert(0, HERE)
    from marks_build import inject
    from mapset import map_arg, inject_map
    from gamesrc import game_source, bundle_modules, embed_core   # v377: исходник игры — склейка src/game/*
    from syntaxcheck import check   # (v461)
    from build import check_ownership
    MAPNAME, _ = map_arg(sys.argv[1:])
    s = inject_map(inject(game_source()), MAPNAME)   # v255: «Отметить момент»
    # (v430) страница — целый документ: <!doctype html> и обёртка из head.html — файл с диска идёт в обычном режиме, как артефакт
    # (без doctype браузер включал режим совместимости: другие шрифты в таблицах, отступы). Стили игры из <head> переносим в начало
    # <body>: публикация артефакта заменяет <head> своим, и всё, что лежало в нём, терялось (v430: пропали табло и панели игроков)
    assert s.lstrip().lower().startswith('<!doctype html>')
    _hb = s.index('<body>')
    _head = s[:_hb]
    _hs = _head.index('<style>') + len('<style>'); _he = _head.index('</style>')
    WRAP_END = '[hidden]:not([hidden=until-found i]){display:none!important}'
    _css = _head[_hs:_he]
    _wrap_css = _css[:_css.index(WRAP_END) + len(WRAP_END)] if WRAP_END in _css else ''
    _game_css = _css[len(_wrap_css):]
    s = _head[:_hs] + _wrap_css + _head[_he:] + '<body>' + ('<style>' + _game_css + '</style>' if _game_css.strip() else '') + s[_hb + len('<body>'):]
    s = s.replace('window.__ev=function(src){return eval(src);};', '')
    s = s.replace('/*@@WARM_AUTO@@*/', 'warmStart(1, Math.random); warmShow(true);')
    # (v349, владелец: «обновляй версию в радаре и дату») подпись версии — номер из последней записи docs/DECISIONS.md и дата сборки
    _dec = open(os.path.join(HERE, '..', 'docs', 'DECISIONS.md'), encoding='utf-8').read()
    _h = _re.search(r'^## .*$', _dec, _re.M)   # (В4) в заголовке записи бывает несколько версий — берём наибольшую
    _vs = [int(v) for v in _re.findall(r'\(v(\d{3,4})', _h.group(0) if _h else _dec)]
    _m = bool(_vs)
    if _m:
        _lab = 'версия %s, %s' % (max(_vs), _dt.date.today().strftime('%d.%m'))
        s, _n = _re.subn(r'(id="simVersion"[^>]*>)[^<]*(</div>)', lambda mm: mm.group(1) + _lab + mm.group(2), s, count=1)
        print('  подпись:', _lab if _n else 'не найдена')
    # (v329, М46) звуки — записи из data/sounds/sounds.json (tools/map/sounds_bake.py); в sim.html не нужны
    _SF = os.path.join(HERE, '..', 'data', 'sounds', 'sounds.json')
    if os.path.exists(_SF):
        s = s.replace('/*@@SOUNDS@@*/', 'SND_DATA = ' + open(_SF, encoding='utf-8').read() + ';')   # (v306) опубликованная страница начинается с разминки; sim.html — нет (замеры, снимки)
    assert '__ev' not in s
    # (14.11) строки, целиком состоящие из комментария «//», в публикуемой странице не нужны (~0,9 МБ на Ancient; лимит страницы — 16 МБ);
    # удаление безопасное: многострочные шаблонные литералы и <style> не затрагиваются (RISK-11)
    s = strip_line_comments(s)
    open(os.path.join(HERE, '..', MAPNAME + '-radar.html'), 'w', encoding='utf-8').write(s)
    bundle_modules(os.path.join(HERE, '..', MAPNAME + '-radar.html'), compact=True)
    embed_core(os.path.join(HERE, '..', MAPNAME + '-radar.html'), MAPNAME, True)   # (Р8-решение владельца 27.11) Worker по умолчанию; ?worker=0 — главный поток   # (17.11) каналы-модули — после всех вставок
    check(os.path.join(HERE, '..', MAPNAME + '-radar.html'))   # (v461)
    check_ownership(required=True)
    print(len(s))


if __name__ == '__main__':
    main()
