"""R-12: сейв 2в3 (R-12-1), длина пути сейва (R-12-2), охота T на сейв (R-12-3).
R-12-4 (подбор оружия после раунда) не измеряется: в демках нет событий подбора (`item_pickup`).
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    n23 = 0
    win23 = 0
    retake23 = 0
    both_survive = 0
    ratios = []
    left23 = []
    hunted = []
    hunt_rounds = 0
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            bp = ev[ev['kind'] == 'bomb_planted']
            if bp.empty:
                continue
            b = bp.iloc[0]
            bx, by = float(b['user_X']), float(b['user_Y'])
            pt = int(row['plant_tick'])
            end = int(row['end_tick'])
            snap = core.snapshot(fr, pt)
            if snap is None or snap.empty:
                continue
            ct = snap[(snap['team'] == core.SIDE_CT) & snap['alive']]
            t = snap[(snap['team'] == core.SIDE_T) & snap['alive']]
            # R-12-1: 2 CT против 3 T (или меньше T)
            if len(ct) == 2 and len(t) == 3:
                n23 += 1
                left23.append((end - pt) / 64.0)
                ctwin = row['winner'] == 'CT'
                win23 += 1 if ctwin else 0
                w = fr[(fr['tick'] >= pt) & (fr['tick'] <= end) &
                       (fr['team'] == core.SIDE_CT) & fr['alive']]
                near = False
                for _, p in w.iterrows():
                    if float(np.hypot(float(p['x']) - bx, float(p['y']) - by)) <= 400:
                        near = True
                        break
                retake23 += 1 if near else 0
                last = core.snapshot(fr, end)
                if last is not None:
                    alive_ct = int((last[(last['team'] == core.SIDE_CT) & last['alive']]).shape[0])
                    if alive_ct == 2:
                        both_survive += 1
            # R-12-2: путь CT, который не пошёл на ретейк и выжил
            for _, p in ct.iterrows():
                sid = p['sid']
                g = fr[(fr['sid'] == sid) & (fr['tick'] >= pt) & fr['alive']].sort_values('tick')
                if len(g) < 4:
                    continue
                came = (np.hypot(g['x'].values - bx, g['y'].values - by) <= 400).any()
                last = core.snapshot(fr, end)
                if last is None:
                    continue
                alive = last[(last['sid'] == sid)]
                if came or alive.empty or not bool(alive['alive'].iloc[0]):
                    continue
                path = float(np.hypot(g['x'].diff().values[1:], g['y'].diff().values[1:]).sum())
                straight = float(np.hypot(g['x'].values[-1] - g['x'].values[0],
                                          g['y'].values[-1] - g['y'].values[0]))
                if straight > 150:
                    ratios.append(path / straight)
            # R-12-3: после взрыва последний живой CT и где T
            exp = ev[ev['kind'] == 'bomb_exploded']
            if len(exp) and len(t) >= 2:
                snap2 = core.snapshot(fr, int(exp['tick'].iloc[0]))
                if snap2 is not None:
                    ct2 = snap2[(snap2['team'] == core.SIDE_CT) & snap2['alive']]
                    t2 = snap2[(snap2['team'] == core.SIDE_T) & snap2['alive']]
                    if len(ct2) == 1 and len(t2) >= 2:
                        hunt_rounds += 1
                        cx, cy = float(ct2['x'].iloc[0]), float(ct2['y'].iloc[0])
                        dd = np.hypot(t2['x'].values - cx, t2['y'].values - cy)
                        hunted.append(float((dd < 800).mean()))
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-12-1': {'раундов_2CT_против_3T_на_планте': n23,
                   'доля_побед_CT': core.share(win23, n23),
                   'доля_где_CT_шли_к_бомбе': core.share(retake23, n23),
                   'доля_где_оба_CT_выжили': core.share(both_survive, n23),
                   'сколько_секунд_оставалось_в_раунде': core.desc(left23, 1)},
        'R-12-2': {'сейвов_учтено': len(ratios),
                   'отношение_путь_к_прямой': core.desc(ratios, 2),
                   'доля_длиннее_1.3': core.share(sum(1 for r in ratios if r > 1.3), len(ratios))},
        'R-12-3': {'раундов_с_одним_CT_после_взрыва': hunt_rounds,
                   'доля_T_в_800_от_него': round(float(np.mean(hunted)), 3) if hunted else None},
        'R-12-4': 'НЕ ИЗМЕРЕНО: нет событий подбора оружия',
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R12-' + mp)
