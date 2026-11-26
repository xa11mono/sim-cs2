"""R-09-2: поджимы CT — выход в зону, которая ближе к спавну T, чем к своему сайту.

Определение (без проектных порогов из кода): CT в этом тике жив, раунд ещё не закончился плантом,
расстояние до медианы спавна T на 400+ меньше, чем до своего сайта, и сам он дальше 1200 от своего сайта.
Эпизод = >= 0.5 с такого положения подряд (кадры 32 Гц).
R-09-1 (что услышал) и R-09-3 (тайм-ауты) в этих данных не измерить.
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

MIN_FRAMES = 16
T_NEAR = 400.0
FAR_HOME = 1200.0


def main(mapname, tag):
    sites = core.site_lookup(mapname)
    matches = core.cache_matches(mapname)
    depths = []
    from_start = []
    rounds_push = 0
    rounds_all = 0
    players_push = 0
    players_all = 0
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            t0 = int(row['start_tick'])
            snap = core.snapshot(fr, t0)
            if snap is None or snap.empty:
                continue
            ts = snap[snap['team'] == core.SIDE_T]
            if len(ts) < 3:
                continue
            tx, ty = float(np.median(ts['x'])), float(np.median(ts['y']))
            plant_tick = row['plant_tick'] if row['plant_tick'] == row['plant_tick'] else row['end_tick']
            ct = fr[(fr['team'] == core.SIDE_CT) & (fr['tick'] >= t0) &
                    (fr['tick'] <= float(plant_tick))]
            if ct.empty:
                continue
            rounds_all += 1
            pushed = False
            for sid, g in ct.groupby('sid'):
                g = g.sort_values('tick')
                if not g['alive'].any():
                    continue
                players_all += 1
                home = core.pt_site(sites, g['x'].values[0], g['y'].values[0])
                if home is None:
                    continue
                gx = g['x'].values.astype('float64')
                gy = g['y'].values.astype('float64')
                alive = g['alive'].values
                tk = g['tick'].values.astype('int64')
                d_home = np.hypot(gx - sites[home][0], gy - sites[home][1])
                d_t = np.hypot(gx - tx, gy - ty)
                ok = alive & (d_t + T_NEAR < d_home) & (d_home > FAR_HOME)
                run = 0
                best = 0.0
                best_t = None
                for i in range(len(ok)):
                    run = run + 1 if ok[i] else 0
                    if run >= MIN_FRAMES:
                        if d_home[i] > best:
                            best = d_home[i]
                        if best_t is None:
                            best_t = tk[i]
                        pushed = True
                if best > 0:
                    depths.append(float(best))
                    if best_t is not None:
                        from_start.append((best_t - t0) / float(core.TICK))
            if pushed:
                rounds_push += 1
            if pushed:
                players_push += 1
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-09-1': 'НЕ ИЗМЕРЕНО: нет звуковых событий в демках',
        'R-09-3': 'НЕ ИЗМЕРЕНО: нет событий тайм-аутов',
        'R-09-2': {'раундов_учтено': rounds_all,
                   'доля_раундов_с_поджимом_CT': core.share(rounds_push, rounds_all),
                   'глубина_от_своего_сайта': core.desc(depths, 0),
                   'минута_начала_поджима_с': core.desc(from_start, 1)},
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R09-' + mp)
