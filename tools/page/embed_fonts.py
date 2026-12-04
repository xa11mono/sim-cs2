"""Шрифты страницы — внутри HTML (v430). Без Google Fonts: страница выглядит одинаково и в артефакте, и открытая
файлом с диска, и без интернета (раньше шрифты грузились с fonts.googleapis.com — без сети или при блокировке
подставлялся системный шрифт, и надписи «съезжали»).

Исходники — src/fonts/*.woff (подмножество: латиница, кириллица, знаки HUD; лицензия OFL — рядом).
Как их получили: google/fonts (ofl/golostext, robotocondensed, ibmplexmono, ibmplexsans) →
fontTools.varLib.instancer (оси wght 400–700, wdth 100) → pyftsubset --flavor=woff (набор знаков — UNICODES ниже).

  python3 tools/page/embed_fonts.py   → view/page/fonts.html
"""
import base64, os

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
FONTS = os.path.join(ROOT, 'src', 'fonts')
OUT = os.path.join(ROOT, 'view', 'page', 'fonts.html')
UNICODES = ('U+0020-007E,U+00A0-00FF,U+0400-045F,U+0490-0491,U+2010-2027,U+2030-203A,U+2116,U+2190-2199,'
            'U+2212,U+2022,U+25A0-25FF,U+2713-2716,U+2726,U+2605,U+2668,U+20BD,U+00D7')

# (семейство, файл, вес[, range[, format]]) — имена семейств те же, что в стилях и на холсте
FACES = [
    ('Golos Text', 'GolosText-var.woff', '400 700'),
    ('Roboto Condensed', 'RobotoCondensed-var.woff', '400 700'),
    ('Barlow Condensed', 'BarlowCondensed-700-latin.woff2', '700', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', 'woff2'),
    ('Barlow Condensed', 'BarlowCondensed-700-latin-ext.woff2', '700', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF', 'woff2'),
    ('Barlow Condensed', 'BarlowCondensed-800-latin.woff2', '800', 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', 'woff2'),
    ('Barlow Condensed', 'BarlowCondensed-800-latin-ext.woff2', '800', 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF', 'woff2'),
    ('IBM Plex Sans', 'IBMPlexSans-var.woff', '400 700'),
    ('IBM Plex Mono', 'IBMPlexMono-Regular.woff', '400'),
    ('IBM Plex Mono', 'IBMPlexMono-Medium.woff', '500'),
    ('IBM Plex Mono', 'IBMPlexMono-SemiBold.woff', '600'),
    ('IBM Plex Mono', 'IBMPlexMono-Bold.woff', '700'),
]
# холст сам шрифт не запрашивает — грузим заранее те, что рисует радар
PRELOAD = ['400 12px "IBM Plex Mono"', '600 12px "IBM Plex Mono"', '700 12px "IBM Plex Mono"',
           '600 12px "IBM Plex Sans"', '700 12px "IBM Plex Sans"', '400 12px "Golos Text"', '500 12px "Roboto Condensed"',
           '700 12px "Barlow Condensed"', '800 12px "Barlow Condensed"']


def main():
    css = []
    for item in FACES:
        fam, fn, w = item[0], item[1], item[2]
        ur = item[3] if len(item) > 3 else UNICODES
        fmt = item[4] if len(item) > 4 else 'woff'
        b64 = base64.b64encode(open(os.path.join(FONTS, fn), 'rb').read()).decode('ascii')
        css.append("@font-face{font-family:'%s';font-style:normal;font-weight:%s;font-display:block;"
                   "src:url(data:font/%s;base64,%s) format('%s');unicode-range:%s;}" % (fam, w, fmt, b64, fmt, ur))
    js = 'try{if(document.fonts)[%s].forEach(function(f){document.fonts.load(f);});}catch(e){}' % ','.join("'%s'" % p for p in PRELOAD)
    html = ('<!-- (v430) шрифты внутри страницы — собирает tools/page/embed_fonts.py из src/fonts, руками не править -->\n'
            '<style>' + '\n'.join(css) + '</style>\n<script>' + js + '</script>\n')
    open(OUT, 'w', encoding='utf-8', newline='\n').write(html)
    print('ok', OUT, round(len(html) / 1024), 'КБ')


if __name__ == '__main__':
    main()
