"""R-08: спавн (R-08-1), интервал сплита (R-08-2), перекол по факту (R-08-3, прокси),
повторяемость расстановки CT (R-08-4).

R-08-1 не может измерить сам номер спавна: в демках позиции на freeze_end уже разошлись, а номер
спавна не пишется. Берём дистанцию от места старта до сайта и то, кто из T дошёл до планта.
"""
import collections
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

T_SPAWN_S = 0.0


def main(mapname, tag):
    z = core.zones(mapname)
    sites = core.site_lookup(mapname)
    matches = core.cache_matches(mapname)
    spawn_d = []
    planter_farthest = 0
    planter_nearest = 0
    ranks = []
    planter_rounds = 0
    split_iv = []
    split_rounds = 0
    split_multi = 0
    perek_rounds = 0
    perek_diff = 0
    sigs = []
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            t0 = int(row['start_tick'])
            snap = core.snapshot(fr, t0)
            if snap is None or snap.empty:
                continue
            t = snap[snap['team'] == core.SIDE_T]
            if len(t) < 3:
                continue
            site = (core.site_of(z, float(row['plant_x']), float(row['plant_y']))
                    if row['plant_x'] == row['plant_x'] else None)
            if site:
                # R-08-1: номер спавна в демках не пишется — измеряем ранг плантера по удалённости от
                # сайта планта в момент старта раунда (1 = ближайший к сайту из своих T).
                psid = int(row['planter_sid']) if 'planter_sid' in row and row['planter_sid'] == row['planter_sid'] else -1
                if psid > 0 and (t['sid'] == psid).any():
                    cx, cy = sites[site]
                    d = np.hypot(t['x'].values - cx, t['y'].values - cy)
                    mine = float(d[np.where(t['sid'].values == psid)[0][0]])
                    rank = int((d < mine).sum()) + 1
                    ranks.append(rank)
                    planter_rounds += 1
                    if rank == 1:
                        planter_nearest += 1
                    if rank == len(t):
                        planter_farthest += 1
                # R-08-2: входы на сайт
                ent = {}
                for _, p in fr.sort_values('tick').iterrows():
                    if p['team'] != core.SIDE_T:
                        continue
                    lab = core.site_of(z, float(p['x']), float(p['y']), float(p['z']))
                    if lab == site and int(p['sid']) not in ent:
                        ent[int(p['sid'])] = int(p['tick'])
                if len(ent) >= 2:
                    ts = sorted(ent.values())
                    groups = [ts[0]]
                    for x in ts[1:]:
                        if x - groups[-1] > 2.5 * 64:
                            groups.append(x)
                    split_rounds += 1
                    if len(groups) >= 2:
                        split_multi += 1
                        for i in range(1, len(groups)):
                            split_iv.append((groups[i] - groups[i - 1]) / 64.0)
                # R-08-3: где T провели первые 25 с против места планта
                a, b = t0, min(int(row['end_tick']), t0 + 25 * 64)
                w = fr[(fr['tick'] >= a) & (fr['tick'] <= b) & (fr['team'] == core.SIDE_T)]
                if len(w):
                    cnt = 0
                    hit = 0
                    for _, p in w.iterrows():
                        lab = core.site_of(z, float(p['x']), float(p['y']), float(p['z']))
                        if lab in ('A', 'B'):
                            cnt += 1
                            if lab == site:
                                hit += 1
                    if cnt >= 10:
                        perek_rounds += 1
                        if hit / cnt < 0.5:
                            perek_diff += 1
            # R-08-4: расстановка CT через 15 с по сайтам (A/B/вне сайтов), в разрезе каждого игрока
            tc = t0 + 15 * 64
            cs = core.snapshot(fr, tc)
            if cs is None or cs.empty:
                continue
            ct = cs[cs['team'] == core.SIDE_CT]
            sig = []
            for _, p in ct.iterrows():
                lab = core.site_of(z, float(p['x']), float(p['y']), float(p['z'])) or 'X'
                sig.append((int(p['sid']), lab))
            if len(sig) >= 3:
                sigs.append((m, int(row['round']), tuple(sorted(sig))))
    rep = 0
    for i in range(1, len(sigs)):
        if sigs[i][0] == sigs[i - 1][0] and sigs[i][2] == sigs[i - 1][2]:
            rep += 1
    total = max(1, len(sigs) - len({s[0] for s in sigs}))
    # стойкость личной расстановки: доля игроко-раундов, где тот же сайт, что в прошлом раунде
    prev = {}
    stick = 0
    stick_n = 0
    for m, rnd, s in sigs:
        for sid, lab in s:
            if (m, sid) in prev:
                stick_n += 1
                stick += 1 if prev[(m, sid)] == lab else 0
            prev[(m, sid)] = lab
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-08-1': {'раундов_с_плантом': planter_rounds,
                   'ранг_плантера_по_удалённости_от_сайта': core.desc(ranks, 2),
                   'доля_плантер_ближайший': round(planter_nearest / max(planter_rounds, 1), 3),
                   'доля_плантер_самый_дальний': round(planter_farthest / max(planter_rounds, 1), 3)},
        'R-08-2': {'раундов_с_выходом': split_rounds, 'доля_двух_и_более_групп':
                   round(split_multi / max(split_rounds, 1), 3),
                   'интервал_между_группами_с': core.desc(split_iv, 2)},
        'R-08-3': {'раундов_с_плантом_и_присутствием': perek_rounds,
                   'доля_где_сайт_планта_не_главный_в_первые_25с': round(perek_diff / max(perek_rounds, 1), 3)},
        'R-08-4': {'раундов_с_расстановкой': len(sigs),
                   'доля_повторов_расстановки_полностью': round(rep / total, 3),
                   'доля_игроко-раундов_на_том_же_сайте': round(stick / max(stick_n, 1), 3)},
    })


def pd_ok(v):
    try:
        return v is not None and not (isinstance(v, float) and np.isnan(v)) and int(v) >= 0
    except Exception:
        return False


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R08-' + mp)
