"""R-02-1: подъёмы на уровень — по собственному следу игрока.

Подъём = непрерывный участок, где уклон (Δz / Δпо горизонтали) >= 0.4 (рампы, лестницы, подъёмники),
набор высоты за участок >= 90 и он укладывается в 8 с. Так измеряется именно движение вверх,
а не «набор +90 по Z на длинной рампе» (прежняя версия упиралась в потолок и не различала ходьбу по склону).
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

SLOPE = 0.4
MIN_DZ = 90.0
MAX_S = 8.0
GAP = 2  # кадров (0.06 с) — разрыв внутри подъёма


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    dur = []
    speed_up = []
    horiz = []
    climbs = 0
    per_round = 0
    for m in matches:
        fr = core.frames(mapname, m)
        for sid, g in fr.groupby('sid'):
            g = g.sort_values('tick')
            t = g['tick'].values.astype('int64')
            x = g['x'].values.astype('float64')
            y = g['y'].values.astype('float64')
            zz = g['z'].values.astype('float64')
            al = g['alive'].values
            i = 1
            n = len(t)
            while i < n:
                if not (al[i] and al[i - 1]):
                    i += 1
                    continue
                dz = zz[i] - zz[i - 1]
                dh = float(np.hypot(x[i] - x[i - 1], y[i] - y[i - 1]))
                if dh < 8 or dz < 4 or dz / dh < SLOPE:
                    i += 1
                    continue
                j = i
                z0 = zz[i - 1]
                last_good = i
                while j + 1 < n and (t[j + 1] - t[i]) <= MAX_S * 64:
                    if not al[j + 1]:
                        break
                    d2 = zz[j + 1] - zz[j]
                    h2 = float(np.hypot(x[j + 1] - x[j], y[j + 1] - y[j]))
                    if h2 >= 8 and d2 >= 0 and (d2 == 0 or d2 / h2 >= SLOPE * 0.6):
                        last_good = j + 1
                        j += 1
                        continue
                    if h2 < 8:
                        j += 1
                        continue
                    break
                total = zz[last_good] - z0
                if total >= MIN_DZ:
                    d = (t[last_good] - t[i - 1]) / 64.0
                    hd = float(np.hypot(x[last_good] - x[i - 1], y[last_good] - y[i - 1]))
                    dur.append(d)
                    horiz.append(hd)
                    if d > 0.3:
                        speed_up.append((hd / d, d))
                    climbs += 1
                    i = last_good + 1
                else:
                    i += 1
    sp = [s for s, _ in speed_up]
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'подъёмов': climbs,
        'длительность_с': core.desc(dur, 2),
        'горизонталь': core.desc(horiz, 0),
        'скорость_на_подъёме': core.desc(sp, 0),
        'доля_дольше_1.5с': core.share(sum(1 for d in dur if d > 1.5), len(dur)),
        'доля_дольше_3с': core.share(sum(1 for d in dur if d > 3.0), len(dur)),
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R02a-' + mp)
