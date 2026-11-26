"""R-02-1 подъёмы на уровень, R-02-2 скорость перед первым контактом в раунде, R-02-3 развороты.

Подъём = набор +90 по Z, который держится >=1 с (иначе каждая ступенька считалась бы подъёмом;
та версия отброшена). Потолок замера 6 с, незавершённые считаются отдельно.
R-02-3: разворот = смена направления >=120° между участками по 0.75 с при скорости >150.
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

DZ = 90.0
MAX_S = 6.0


def climbs(fr, out):
    for sid, g in fr.groupby('sid'):
        g = g.sort_values('tick')
        t = g['tick'].values.astype('int64')
        z = g['z'].values.astype('float64')
        al = g['alive'].values
        n = len(t)
        i = 0
        while i < n:
            if not al[i]:
                i += 1
                continue
            j = i + 1
            while j < n and (t[j] - t[i]) <= MAX_S * 64:
                if z[j] - z[i] >= DZ:
                    break
                j += 1
            if j < n and z[j] - z[i] >= DZ:
                k = min(n - 1, j + 4)
                if z[k] >= z[j] - 12:  # держится — это уровень, а не ступенька
                    out.append(((t[j] - t[i]) / 64.0, float(z[j] - z[i])))
                    i = j + 1
                    continue
            i += 1


def contact_speed(fr, out):
    """Скорость за 3 с до первого контакта (первый выстрел/полученный урон) в раунде.

    Связка событий с кадрами — по нику: steamid в событиях демок хранится как float64 и округлён
    по-разному в разных столбцах (см. core.nkey), поэтому сравнение по steamid теряло контакты.
    """
    fires = fr.attrs.get('fires')
    hurts = fr.attrs.get('hurts')
    fk = {}
    hk = {}
    if fires is not None:
        for n, tk in zip(fires['user_name'], fires['tick']):
            k = core.nkey(n)
            if k:
                fk[k] = min(fk.get(k, 10 ** 9), int(tk))
    if hurts is not None:
        for n, tk in zip(hurts['user_name'], hurts['tick']):
            k = core.nkey(n)
            if k:
                hk[k] = min(hk.get(k, 10 ** 9), int(tk))
    for sid, g in fr.groupby('sid'):
        g = g.sort_values('tick')
        t = g['tick'].values.astype('int64')
        k = core.nkey(g['name'].iloc[0])
        cand = [v for v in (fk.get(k), hk.get(k)) if v is not None]
        if not cand:
            continue
        tc = min(cand)
        m = (t[:-1] < tc) & (t[:-1] >= tc - 3 * 64)
        if m.sum() < 6:
            continue
        dt = np.diff(t) / 64.0
        sp = np.hypot(np.diff(g['x'].values), np.diff(g['y'].values)) / np.where(dt > 0, dt, np.nan)
        s = sp[m]
        s = s[np.isfinite(s)]
        if s.size >= 6:
            out.append((float(np.median(s)), float((s > 210).mean())))


def reversals(fr, out):
    for sid, g in fr.groupby('sid'):
        if core.team_of(g) != core.SIDE_CT:
            continue
        g = g.sort_values('tick')
        if len(g) < 10:
            continue
        t = g['tick'].values.astype('int64')
        x = g['x'].values
        y = g['y'].values
        al = g['alive'].values
        cnt = 0
        last = -99
        for i in range(3, len(x) - 3):
            if not (al[i - 3] and al[i] and al[i + 3]):
                continue
            v1 = (x[i] - x[i - 3], y[i] - y[i - 3])
            v2 = (x[i + 3] - x[i], y[i + 3] - y[i])
            l1 = np.hypot(*v1)
            l2 = np.hypot(*v2)
            if l1 < 0.5 * 0.75 * 150 or l2 < 0.5 * 0.75 * 150:  # ~>150 ю/с на участке
                continue
            c = max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / (l1 * l2)))
            if np.degrees(np.arccos(c)) >= 120 and (t[i] - last) > 32:
                cnt += 1
                last = t[i]
        out.append(cnt)


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    cl = []
    walk = []
    rev = []
    for m in matches:
        ev = core.events(mapname, m)
        for row, fr, evr in core.iter_rounds(mapname, m, ):
            fr = fr.copy()
            fr.attrs['fires'] = evr[evr['kind'] == 'weapon_fire']
            fr.attrs['hurts'] = evr[(evr['kind'] == 'player_hurt')]
            climbs(fr, cl)
            contact_speed(fr, walk)
            reversals(fr, rev)
    dur = [c[0] for c in cl]
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-02-1': {'подъёмов': len(cl), 'длительность_с': core.desc(dur, 2),
                   'перепад_высоты': core.desc([c[1] for c in cl], 0),
                   'доля_дольше_1.5с': core.share(sum(1 for d in dur if d > 1.5), len(dur)),
                   'доля_у_потолка_6с': core.share(sum(1 for d in dur if d >= 5.9), len(dur))},
        'R-02-2': {'раундов_с_контактом': len(walk),
                   'медиана_скорости_3с_до': core.desc([w[0] for w in walk], 0),
                   'доля_кадров_бегом': round(float(np.mean([w[1] for w in walk])), 3) if walk else None},
        'R-02-3': {'игроков_CT': len(rev), 'разворотов_на_игрока': core.desc(rev, 2),
                   'доля_без_разворотов': core.share(sum(1 for v in rev if v == 0), len(rev))},
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R02-' + mp)
