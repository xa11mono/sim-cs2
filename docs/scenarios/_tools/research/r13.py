"""R-13: плант под контактом (R-13-1). R-13-2 (подбор при зачистке) и R-13-3 (пас бомбы)
не измеряются: в демках нет событий подбора/паса (`item_pickup`, `bomb_dropped`).
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    n = 0
    enemy_near = 0
    planter_died6 = 0
    damaged3 = 0
    noplanter = 0
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            bp = ev[ev['kind'] == 'bomb_planted']
            if bp.empty:
                continue
            b = bp.iloc[0]
            pt = int(row['plant_tick'])
            px, py = float(b['user_X']), float(b['user_Y'])
            sid = b['user_steamid']
            snap = core.snapshot(fr, pt)
            if snap is None or snap.empty:
                continue
            t = snap[(snap['team'] == core.SIDE_T) & snap['alive']]
            ct = snap[(snap['team'] == core.SIDE_CT) & snap['alive']]
            n += 1
            if len(ct):
                d = np.hypot(ct['x'].values - px, ct['y'].values - py)
                if (d <= 800).any():
                    enemy_near += 1
            # плантер погиб в течение 6 с после планта
            dth = ev[(ev['kind'] == 'player_death') & (ev['user_steamid'] == sid) &
                     (ev['tick'] >= pt) & (ev['tick'] <= pt + 6 * 64)]
            if len(dth):
                planter_died6 += 1
            # урон плантеру за 3 с до планта
            hurt = ev[(ev['kind'] == 'player_hurt') & (ev['user_steamid'] == sid) &
                      (ev['tick'] >= pt - 3 * 64) & (ev['tick'] <= pt)]
            if len(hurt):
                damaged3 += 1
            # был ли плантер вообще в кадрах тика планта (сверка sid)
            if not (fr['sid'] == sid).any():
                noplanter += 1
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-13-1': {'плантов': n,
                   'доля_с_врагом_в_800_на_планте': core.share(enemy_near, n),
                   'доля_с_уроном_за_3с_до': core.share(damaged3, n),
                   'доля_гибели_плантера_в_6с_после': core.share(planter_died6, n),
                   'sid_плантера_не_в_кадрах': noplanter},
        'R-13-2': 'НЕ ИЗМЕРЕНО: нет событий подбора оружия',
        'R-13-3': 'НЕ ИЗМЕРЕНО: нет событий паса/дропа бомбы',
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R13-' + mp)
