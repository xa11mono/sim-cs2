"""R-15-1: исходы клатчей 1вN в реальных демках (момент, когда у стороны остаётся один живой).

R-15-2 (законные «стояния» в записях PROB) — нет записей симулятора, только прогон на ПК.
R-15-3 (набор режимов показа) — не измерение, разбирается по спецификации и требованиям владельца.
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    out = {}
    first_kill = []
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            alive = fr[fr['alive']]
            if alive.empty:
                continue
            cnt = alive.groupby(['tick', 'team']).size().unstack(fill_value=0)
            for c in (core.SIDE_CT, core.SIDE_T):
                if c not in cnt.columns:
                    cnt[c] = 0
            ticks = cnt.index.values
            cts = cnt[core.SIDE_CT].values
            ts = cnt[core.SIDE_T].values
            for i in range(1, len(ticks)):
                for side, now, was, enemy_now in ((core.SIDE_CT, cts[i], cts[i - 1], ts[i]),
                                                  (core.SIDE_T, ts[i], ts[i - 1], cts[i])):
                    if now == 1 and was > 1 and enemy_now >= 1:
                        w = row['winner'] == core.side_letter(side)
                        key = ('CT' if side == core.SIDE_CT else 'T') + '1v%d' % min(int(enemy_now), 5)
                        d = out.setdefault(key, [0, 0])
                        d[0] += 1
                        d[1] += 1 if w else 0
                        tk = int(ticks[i])
                        a = alive[(alive['tick'] == tk) & (alive['team'] == side)]
                        if len(a):
                            sid = int(a['sid'].iloc[0])
                            k = ev[(ev['kind'] == 'player_death') & (ev['attacker_steamid'] == sid) &
                                   (ev['tick'] > tk)]
                            first_kill.append((key, 1 if len(k) else 0))
                        break
    summary = {k: {'n': v[0], 'доля_побед': core.share(v[1], v[0])} for k, v in sorted(out.items())}
    fk = {}
    for k, v in first_kill:
        d = fk.setdefault(k, [0, 0])
        d[0] += 1
        d[1] += v
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-15-1': {'клатчи': summary,
                   'доля_клатчей_где_сначала_фраг_клатчера':
                       {k: core.share(v[1], v[0]) for k, v in sorted(fk.items())}},
        'R-15-2': 'НЕ ИЗМЕРЕНО: нужны записи PROB прогона симулятора',
        'R-15-3': 'не измерение — набор режимов показа по спеке',
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R15-' + mp)
