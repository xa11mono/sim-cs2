"""R-06: тайминг гранат от начала раунда (R-06-1), задержка выхода на сайт после смока (R-06-2),
урон по своим (R-06-3).

Сторона броска в событиях гранат не пишется — берём сторону игрока из кадров на тике детонации.
`row['site']` в демке — числовой id, поэтому сайт берём по координатам планта через зоны.
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

KIND2T = {'smokegrenade_detonate': 'smoke', 'flashbang_detonate': 'flash',
          'hegrenade_detonate': 'he', 'inferno_startburn': 'molly'}


def side_at(fr, sid, tick):
    s = core.snapshot(fr, tick)
    if s is None or s.empty:
        return None
    m = s[s['sid'] == sid]
    if m.empty:
        return None
    return core.team_of(m)


def main(mapname, tag):
    z = core.zones(mapname)
    matches = core.cache_matches(mapname)
    rel = {}
    delay = []
    smoke_rounds = 0
    own_hurt = 0
    own_rounds = 0
    own_types = {}
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            t0 = int(row['start_tick'])
            for kind, t in KIND2T.items():
                for _, r in ev[ev['kind'] == kind].iterrows():
                    tk = int(r['tick'])
                    if abs(tk - int(row['end_tick'])) <= 1:
                        continue
                    v = r['user_steamid']
                    side = side_at(fr, v, tk) if v == v else None
                    rel.setdefault((t, side), []).append((tk - t0) / 64.0)
            h = ev[ev['kind'] == 'player_hurt']
            own = h[(h['attacker_team_num'] == h['user_team_num']) &
                    h['user_team_num'].notna() & h['attacker_team_num'].notna() &
                    (h['attacker_steamid'] != h['user_steamid'])]
            own = own[own['weapon'].isin(['hegrenade', 'inferno', 'molotov'])]
            if len(own):
                own_rounds += 1
                own_hurt += len(own)
                for w in own['weapon']:
                    own_types[w] = own_types.get(w, 0) + 1
            # R-06-2: смок, упавший на сайт планта до планта
            if row['plant_x'] == row['plant_x']:
                site = core.site_of(z, float(row['plant_x']), float(row['plant_y']))
            else:
                site = None
            if not site:
                continue
            sm = ev[ev['kind'] == 'smokegrenade_detonate']
            hit = None
            for _, r in sm.iterrows():
                if r['x'] != r['x']:
                    continue
                lab = core.site_of(z, float(r['x']), float(r['y']))
                if lab == site and int(r['tick']) < int(row['plant_tick']):
                    hit = int(r['tick'])
                    break
            if hit is None:
                continue
            smoke_rounds += 1
            first = None
            for _, p in fr[fr['tick'] >= hit].sort_values('tick').iterrows():
                if p['team'] != core.SIDE_T:
                    continue
                if core.site_of(z, float(p['x']), float(p['y'])) == site:
                    first = int(p['tick'])
                    break
            if first is not None:
                delay.append((first - hit) / 64.0)
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-06-1': {'от_начала_раунда_до_детонации': {
            '%s_%s' % (t, 'T' if s == core.SIDE_T else 'CT' if s == core.SIDE_CT else 'NA'):
            {'n': len(v), 'медиана_с': round(float(np.median(v)), 1),
             'p90_с': round(float(np.percentile(v, 90)), 1)}
            for (t, s), v in sorted(rel.items(), key=lambda kv: str(kv[0])) if len(v) >= 30}},
        'R-06-2': {'раундов_со_смоком_на_сайте_до_планта': smoke_rounds,
                   'задержка_до_первого_T_на_сайте_с': core.desc(delay, 2),
                   'доля_раньше_1с': core.share(sum(1 for d in delay if d < 1.0), len(delay)),
                   'доля_раньше_3с': core.share(sum(1 for d in delay if d < 3.0), len(delay))},
        'R-06-3': {'раундов_с_уроном_по_своим': own_rounds, 'событий_урона_по_своим': own_hurt,
                   'по_типам': own_types},
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R06-' + mp)
