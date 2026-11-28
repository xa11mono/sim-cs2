"""R-01-1 размен, R-01-2 поддержка при смерти энтри, R-01-3 плотность тел у планта.

Данные: реальные про-демки (96 Ancient, 82 Mirage с кадрами 32 Гц и событиями).
"""
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

WINDOWS = [1.0, 2.0, 3.5, 5.0]


def main(mapname, tag):
    trades_dt = []
    trades_dist = []
    alive_deaths = 0
    hit = {w: 0 for w in WINDOWS}
    same_team_kill = 0
    # R-01-2
    sup_nearest = []
    sup_cnt = []
    sup_rounds = 0
    # R-01-3
    plant_bodies400 = []
    plant_bodies250 = []
    plant_rounds = 0

    matches = core.cache_matches(mapname)
    for match in matches:
        z = core.zones(mapname)
        for row, fr, ev in core.iter_rounds(mapname, match):
            d = ev[ev['kind'] == 'player_death']
            d = d[d['attacker_steamid'].notna()]
            if len(d):
                by_death = {}
                for _, r in d.iterrows():
                    by_death.setdefault(r['user_steamid'], []).append(r)
                for _, r in d.iterrows():
                    a = r['attacker_steamid']
                    if pd.isna(a) or r['user_steamid'] == a:
                        continue
                    if r['user_team_num'] == r['attacker_team_num']:
                        same_team_kill += 1
                        continue
                    alive_deaths += 1
                    # размен: убийца погиб позже, от руки союзника жертвы
                    for drow in by_death.get(a, []):
                        dt = (drow['tick'] - r['tick']) / 64.0
                        if 0 < dt <= 5.0 and drow['attacker_team_num'] == r['user_team_num']:
                            trades_dt.append(dt)
                            trades_dist.append(core.point_dist(r['user_X'], r['user_Y'],
                                                               drow['user_X'], drow['user_Y']))
                            for w in WINDOWS:
                                if dt <= w:
                                    hit[w] += 1
                            break
            # --- R-01-2: первая смерть T в раунде, у T ещё >=3 живых
            td = d[d['user_team_num'] == core.SIDE_T]
            if len(td):
                first = td.sort_values('tick').iloc[0]
                cnt_now = len(d[(d['user_team_num'] == core.SIDE_T) & (d['tick'] < first['tick'])])
                alive_t = 5 - cnt_now - 1
                if alive_t >= 3 and (first['tick'] - row['start_tick']) < 60 * 64:
                    snap = core.alive_at(fr, first['tick'] + 3 * 64)
                    if snap is not None:
                        others = snap[(snap['team'] == core.SIDE_T) &
                                      (snap['sid'] != first['user_steamid'])]
                        if len(others):
                            dd = np.hypot(others['x'].values - first['user_X'],
                                          others['y'].values - first['user_Y'])
                            sup_nearest.append(float(dd.min()))
                            sup_cnt.append(int((dd < 600).sum()))
                            sup_rounds += 1
            # --- R-01-3: плотность у точки планта
            if 'plant_tick' in row and not np.isnan(row['plant_tick']):
                snap = core.alive_at(fr, row['plant_tick'])
                if snap is not None:
                    t = snap[snap['team'] == core.SIDE_T]
                    if len(t):
                        px = ev[(ev['kind'] == 'bomb_planted')]['user_X']
                        py = ev[(ev['kind'] == 'bomb_planted')]['user_Y']
                        if len(px):
                            dd = np.hypot(t['x'].values - float(px.iloc[0]),
                                          t['y'].values - float(py.iloc[0]))
                            plant_bodies400.append(int((dd <= 400).sum()))
                            plant_bodies250.append(int((dd <= 250).sum()))
                            plant_rounds += 1

    n = len(trades_dt)
    out = {
        'map': mapname, 'matches': len(matches),
        'R-01-1': {
            'смертей_в_перестрелке': alive_deaths,
            'разменено_доля': {str(w): core.share(hit[w], alive_deaths) for w in WINDOWS},
            'dt_после_смерти_с': core.desc(trades_dt, 2),
            'дистанция_размена': core.desc(trades_dist, 0),
        },
        'R-01-2': {
            'раундов_с_смертью_энтри': sup_rounds,
            'ближайший_свой_через_3с': core.desc(sup_nearest, 0),
            'доля_где_ближайший_дальше_600': core.share(
                sum(1 for v in sup_nearest if v > 600), sup_rounds),
            'доля_где_никто_ближе_600': core.share(
                sum(1 for v in sup_cnt if v == 0), sup_rounds),
            'доля_с_2_и_более_ближе_600': core.share(
                sum(1 for v in sup_cnt if v >= 2), sup_rounds),
        },
        'R-01-3': {
            'раундов_с_плантом': plant_rounds,
            'T_в_400_от_бомбы': core.desc(plant_bodies400, 2),
            'T_в_250_от_бомбы': core.desc(plant_bodies250, 2),
            'доля_плантов_где_все_5_в_400': core.share(
                sum(1 for v in plant_bodies400 if v >= 5), plant_rounds),
            'доля_плантов_где_1_в_400': core.share(
                sum(1 for v in plant_bodies400 if v <= 1), plant_rounds),
        },
    }
    core.jprint(tag, out)


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R01-' + mp)
