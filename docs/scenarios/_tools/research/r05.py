"""R-05-1: совпадают ли точки детонации из демок с точками лайнапов проекта (`nadeguess.json`).
R-05-2: доля «далёких» бросков (детонация далеко от места бросавшего) — прокси разбега/прыжка.

Координаты берём мировые: у событий детонации в кэше демок есть x/y/z (проверено: `smokegrenade_detonate`
tick 11676 → x=-514.33, y=206.27, z=162.16). `det` в `nadeguess.json` — тоже мировые. Пересчёт в пиксели
карты не нужен (это была ошибка прошлой версии — точки сравнивались в разных пространствах).
"""
import json
import os
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

DET = {'smokegrenade_detonate': 'smoke', 'flashbang_detonate': 'flash',
       'hegrenade_detonate': 'he', 'inferno_startburn': 'molly'}


def project_points(mapname):
    d = json.load(open(os.path.join(core.ROOT, 'data', 'maps', mapname, 'nadeguess.json'),
                       encoding='utf-8'))
    out = {'smoke': [], 'flash': [], 'he': [], 'molly': []}
    for k, v in d['g'].items():
        t = k.split('|', 1)[0].split('_')[0]
        det = v.get('det')
        if det is None or len(det) < 2:
            continue
        if t in out:
            out[t].append((float(det[0]), float(det[1])))
    return out


def demo_points(mapname, matches):
    out = {'smoke': [], 'flash': [], 'he': [], 'molly': []}
    far = []
    for m in matches:
        ev = core.events(mapname, m)
        fr = core.frames(mapname, m)
        byname = fr.drop_duplicates('sid').assign(k=lambda d: d['name'].map(core.nkey))
        for kind, t in DET.items():
            s = ev[ev['kind'] == kind]
            for _, r in s.iterrows():
                if pd.isna(r['x']) or pd.isna(r['y']):
                    continue
                x, y = float(r['x']), float(r['y'])
                out[t].append((x, y))
                k = core.nkey(r['user_name'])
                if k:
                    g = fr[fr['sid'].isin(byname[byname['k'] == k]['sid'])]
                    if len(g):
                        i = int(np.searchsorted(g['tick'].values, int(r['tick'])))
                        j = max(0, i - 6)  # ~1.5 с до детонации, 32 Гц
                        px, py = float(g['x'].values[j]), float(g['y'].values[j])
                        far.append((t, float(np.hypot(x - px, y - py))))
    return out, far


def nearest(a, pts):
    if not pts:
        return None
    x, y = a
    arr = np.asarray(pts, dtype='float64')
    return float(np.min(np.hypot(arr[:, 0] - x, arr[:, 1] - y)))


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    proj = project_points(mapname)
    demo, far = demo_points(mapname, matches)
    res = {}
    for t in ('smoke', 'flash', 'molly', 'he'):
        dem = demo[t]
        pr = proj[t]
        if not dem:
            res[t] = {'демо_детонаций': 0}
            continue
        ds = [nearest(a, pr) for a in dem]
        ds = [d for d in ds if d is not None]
        uniq = list({(round(a[0] / 50.0), round(a[1] / 50.0)) for a in dem})
        res[t] = {
            'демо_детонаций': len(dem), 'разных_точек_50_юнитов': len(uniq),
            'точек_проекта': len(pr),
            'расстояние_до_ближайшей_точки_проекта': core.desc(ds, 0),
            'доля_в_150': core.share(sum(1 for d in ds if d <= 150), len(ds)),
            'доля_в_300': core.share(sum(1 for d in ds if d <= 300), len(ds)),
        }
    cov = {}
    for t in ('smoke', 'flash', 'molly'):
        pr = proj[t]
        dem = demo[t]
        if not pr or not dem:
            continue
        near = sum(1 for p in pr if (nearest(p, dem) or 1e9) <= 150)
        cov[t] = {'точек_проекта': len(pr), 'из_них_встречаются_в_демках': near,
                  'доля': round(near / len(pr), 3)}
    by_type = {}
    for t, d in far:
        by_type.setdefault(t, []).append(d)
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-05-1': res, 'R-05-1_покрытие': cov,
        'R-05-2': {'бросков_учтено': len(far),
                   'дистанция_детонация_от_бросавшего': core.desc([d for _, d in far], 0),
                   'доля_дальше_500': core.share(sum(1 for _, d in far if d > 500), len(far)),
                   'доля_ближе_150': core.share(sum(1 for _, d in far if d <= 150), len(far)),
                   'по_типам': {t: {'n': len(v), 'доля_дальше_500':
                                    core.share(sum(1 for x in v if x > 500), len(v))}
                                for t, v in by_type.items()}},
        'R-05-3': 'НЕ ИЗМЕРЕНО: нет player_blind (длительность ослепления)',
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R05-' + mp)
