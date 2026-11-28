"""R-11: исход ретейка по числам (R-11-1), время от планта до подхода CT (R-11-2),
ретейк или сейв по факту (R-11-3).
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    by_num = {}
    approach = []
    defused = 0
    retake_rounds = 0
    save_like = 0
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            bp = ev[ev['kind'] == 'bomb_planted']
            if bp.empty:
                continue
            b = bp.iloc[0]
            bx, by = float(b['user_X']), float(b['user_Y'])
            pt = int(row['plant_tick'])
            snap = core.snapshot(fr, pt)
            if snap is None or snap.empty:
                continue
            ct = int((snap[(snap['team'] == core.SIDE_CT)]['alive']).sum())
            t = int((snap[(snap['team'] == core.SIDE_T)]['alive']).sum())
            if ct == 0:
                continue
            win = 1 if row['winner'] == 'CT' else 0
            by_num.setdefault('%dна%d' % (ct, t), []).append(win)
            # R-11-3: подходил ли хоть один CT к бомбе (400)
            w = fr[(fr['tick'] >= pt) & (fr['team'] == core.SIDE_CT) & fr['alive']]
            near = False
            first = None
            for _, p in w.iterrows():
                d = float(np.hypot(float(p['x']) - bx, float(p['y']) - by))
                if d <= 400:
                    near = True
                    if first is None or int(p['tick']) < first:
                        first = int(p['tick'])
            retake_rounds += 1
            if not near:
                save_like += 1
            if first is not None:
                approach.append((first - pt) / 64.0)
            if len(ev[ev['kind'] == 'bomb_defused']):
                defused += 1
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-11-1': {'доля_побед_CT_по_числам_на_планте': {
            k: {'n': len(v), 'доля': round(float(np.mean(v)), 3)}
            for k, v in sorted(by_num.items()) if len(v) >= 20}},
        'R-11-2': {'раундов_с_подходом_CT_к_бомбе': len(approach),
                   'время_от_планта_до_первого_CT_в_400_с': core.desc(approach, 1),
                   'доля_быстрее_10с': core.share(sum(1 for a in approach if a <= 10), len(approach)),
                   'дефузов': defused},
        'R-11-3': {'раундов_после_планта': retake_rounds,
                   'доля_без_подхода_CT_к_бомбе_как_сейв': core.share(save_like, retake_rounds)},
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R11-' + mp)
