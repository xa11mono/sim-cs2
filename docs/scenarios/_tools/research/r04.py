"""R-04-1 перезарядка рядом с врагом (прокси по паузам), R-04-2 скорость стрелка и результативность,
R-04-3 вес хедшота и дистанции.

Демки не содержат событий перезарядки и патронов — R-04-1 остаётся приближением (пауза 1.4–4 с
между выстрелами из той же пушки), это ограничение записано в результате.
Скорость стрелка берётся из `weapon_fire_full` (точная скорость в тик выстрела), а не из разности кадров.
"""
import bisect
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

RIFLE = ('ak47', 'm4a1', 'm4a1_silencer', 'galilar', 'famas', 'aug', 'sg553', 'ssg08', 'awp',
         'g3sg1', 'scar20', 'mac10', 'mp9', 'mp7', 'mp5sd', 'ump45', 'p90', 'bizon')
NOT_GUN = ('knife', 'grenade', 'c4', 'taser', 'decoy', 'world', 'inferno')


def gun(w):
    s = core.norm_weapon(w)
    if any(k in s for k in NOT_GUN):
        return None
    # в уроне глушитель не отличается от обычной M4 — сводим к одному имени
    if s == 'm4a1_silencer':
        return 'm4a1'
    return s


def reloads(fr, ev, fires_full, out):
    f = ev[(ev['kind'] == 'weapon_fire')].copy()
    if not len(f):
        return
    f['g'] = f['weapon'].map(gun)
    f = f[f['g'].notna()]
    hurt = ev[ev['kind'] == 'player_hurt']
    for sid, g in f.groupby('user_steamid'):
        g = g.sort_values('tick')
        for i in range(1, len(g)):
            dt = (g['tick'].iloc[i] - g['tick'].iloc[i - 1]) / 64.0
            if not (1.4 <= dt <= 4.0) or g['g'].iloc[i] != g['g'].iloc[i - 1]:
                continue
            t = int(g['tick'].iloc[i - 1])
            snap = core.snapshot(fr, t)
            if snap is None or snap.empty:
                continue
            me = snap[snap['sid'] == sid]
            if me.empty or not bool(me['alive'].iloc[0]):
                continue
            my_team = me['team'].iloc[0]
            en = snap[(snap['team'] != my_team) & snap['alive']]
            if en.empty:
                continue
            dd = np.hypot(en['x'].values - me['x'].values[0], en['y'].values - me['y'].values[0])
            near = float(dd.min())
            hurt_me = hurt[(hurt['user_steamid'] == sid) &
                           (hurt['tick'] >= t) & (hurt['tick'] <= t + 3 * 64)]
            out.append((near, 1.0 if near < 800 else 0.0, 1.0 if len(hurt_me) else 0.0,
                        1.0 if (len(hurt_me) and float(hurt_me['dmg_health'].sum()) >= 25) else 0.0,
                        g['g'].iloc[i]))


def shots(ff, ev, acc):
    """ff — выстрелы матча; попадание = ближайший ещё не списанный урон тем же стволом (±1..12 тиков).

    Урон в демке не привязан к выстрелу, поэтому каждый hurt списывается не больше одного раза
    (жадно, по порядку тиков). Без этого доля попаданий завышается, если в очереди много урона.
    """
    if ff is None or not len(ff):
        return
    hurt = ev[ev['kind'] == 'player_hurt'].copy()
    hurt['g'] = hurt['weapon'].map(gun)
    hurt = hurt[~hurt['attacker_steamid'].isna() & hurt['g'].notna()]
    if not len(hurt):
        return
    key = {}
    for _, r in hurt.iterrows():
        k = core.nkey(r['attacker_name'])
        if k:
            key.setdefault((k, r['g']), []).append(int(r['tick']))
    for k in key:
        key[k].sort()
    used = {k: [False] * len(v) for k, v in key.items()}
    ff = ff.copy()
    ff['g'] = ff['weapon'].map(gun)
    ff = ff[ff['g'].notna()].sort_values('tick')
    for _, r in ff.iterrows():
        sid = core.nkey(r['user_name'])
        w = r['g']
        lst = key.get((sid, w))
        hit = 0.0
        if lst:
            t = int(r['tick'])
            i = bisect.bisect_left(lst, t - 1)
            while i < len(lst) and lst[i] <= t + 12:
                if not used[(sid, w)][i]:
                    used[(sid, w)][i] = True
                    hit = 1.0
                    break
                i += 1
        acc.append((float(r['speed']), hit, float(r['user_is_walking'] or 0), 0.0, w))


def headshots(ev, out):
    d = ev[ev['kind'] == 'player_death'].copy()
    d = d[d['attacker_steamid'].notna() & d['attacker_X'].notna() & d['user_X'].notna()]
    for _, r in d.iterrows():
        w = gun(r['weapon'])
        if not w:
            continue
        dist = float(np.hypot(float(r['user_X']) - float(r['attacker_X']),
                              float(r['user_Y']) - float(r['attacker_Y'])))
        out.append((1.0 if bool(r['headshot']) else 0.0, w, dist))


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    rel, acc, hs = [], [], []
    for m in matches:
        ff = core.fires(mapname, m)
        ev_all = core.events(mapname, m)
        shots(ff, ev_all, acc)          # выстрелы матча — один раз, не по раундам
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            reloads(fr, ev, ff, rel)
            headshots(ev, hs)
    band = {'<60': [], '60-120': [], '120-210': [ ], '>210': []}
    for v, h, _, _, _ in acc:
        k = '<60' if v < 60 else '60-120' if v < 120 else '120-210' if v < 210 else '>210'
        band[k].append(h)
    hs_share = [h[0] for h in hs]
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-04-1': {'вероятных_перезарядок': len(rel),
                   'дистанция_до_врага_в_начале': core.desc([r[0] for r in rel], 0),
                   'доля_с_врагом_ближе_800': round(float(np.mean([r[1] for r in rel])), 3) if rel else None,
                   'доля_где_прилетел_урон_в_3с': round(float(np.mean([r[2] for r in rel])), 3) if rel else None,
                   'доля_где_прилетело_25плюс': round(float(np.mean([r[3] for r in rel])), 3) if rel else None},
        'R-04-2': {'выстрелов_учтено': len(acc),
                   'скорость_на_выстреле': core.desc([a[0] for a in acc], 0),
                   'доля_выстрелов_быстрее_210': core.share(sum(1 for a in acc if a[0] > 210), len(acc)),
                   'доля_на_месте_<60': core.share(sum(1 for a in acc if a[0] < 60), len(acc)),
                   'доля_на_шаге': round(float(np.mean([a[2] for a in acc])), 3) if acc else None,
                   'попадания_по_скорости': {k: {'n': len(v), 'доля_попаданий': round(float(np.mean(v)), 3)}
                                             for k, v in band.items() if v}},
        'R-04-3': {'смертей_учтено': len(hs),
                   'доля_хедшотов': round(float(np.mean(hs_share)), 3) if hs_share else None,
                   'по_оружию': {w: {'n': int(sum(1 for h in hs if h[1] == w)),
                                     'доля_хедшотов': round(float(np.mean([h[0] for h in hs if h[1] == w])), 3)}
                                 for w in sorted({h[1] for h in hs})},
                   'дистанция_хедшота': core.desc([h[2] for h in hs if h[0] == 1.0], 0),
                   'дистанция_обычной_смерти': core.desc([h[2] for h in hs if h[0] == 0.0], 0)},
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R04-' + mp)
