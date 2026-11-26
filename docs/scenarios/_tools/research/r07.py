"""R-07-2: сколько времени про держит позицию после обрыва контакта (прокси «забывания»).

R-07-1 (значение и своевременность колла) и R-07-3 (шаги сквозь этаж и слух) на этих данных
не измеряются: в демках нет ни голоса, ни событий звука. Нужны записи войса (сторона `voice` в
`rec2.js`) и событий `player_footstep` — их в наборе демок нет.
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core


def hold_after(fr, ev, out):
    pos = fr.set_index(['sid', 'tick'])[['x', 'y']]
    for sid, g in fr.groupby('sid'):
        if core.team_of(g) not in (core.SIDE_T, core.SIDE_CT):
            continue
        g = g.sort_values('tick')
        # контакт = урон с участием игрока (он бьёт или его бьют) или смерть рядом с ним
        h = ev[(ev['kind'] == 'player_hurt') &
               ((ev['user_steamid'] == sid) | (ev['attacker_steamid'] == sid))]
        d = ev[(ev['kind'] == 'player_death') &
               ((ev['user_steamid'] == sid) | (ev['attacker_steamid'] == sid))]
        ticks = sorted(set([int(x) for x in h['tick'].tolist()] + [int(x) for x in d['tick'].tolist()]))
        if len(ticks) < 2:
            continue
        t_last = ticks[-1]
        i = int(np.searchsorted(g['tick'].values, t_last))
        if i >= len(g) - 1:
            continue
        x0, y0 = g['x'].values[i], g['y'].values[i]
        after = g.iloc[i + 1:]
        if len(after) < 4:
            continue
        dist = np.hypot(after['x'].values - x0, after['y'].values - y0)
        j = int(np.argmax(dist > 500)) if (dist > 500).any() else None
        if j is None:
            out.append(((int(g['tick'].values[-1]) - t_last) / 64.0, 1))
        else:
            out.append(((int(after['tick'].values[j]) - t_last) / 64.0, 0))


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    res = []
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            hold_after(fr, ev, res)
    dur = [r[0] for r in res]
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-07-1': 'НЕ ИЗМЕРЕНО: нет голоса в демках',
        'R-07-3': 'НЕ ИЗМЕРЕНО: нет событий шагов/слуха',
        'R-07-2': {'игроко-раундов': len(res),
                   'время_до_ухода_дальше_500_с': core.desc(dur, 1),
                   'доля_уже_в_3с': core.share(sum(1 for d in dur if d <= 3.0), len(dur)),
                   'доля_стояли_до_конца_раунда': round(float(np.mean([r[1] for r in res])), 3) if res else None},
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R07-' + mp)
