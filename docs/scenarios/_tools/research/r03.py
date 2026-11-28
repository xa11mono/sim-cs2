"""R-03-1 повороты без контакта, R-03-2 сколько CT держат угол до появления T, R-03-3 реакция:
от попадания врага в 40-градусный конус до первого выстрела.

Кадры 4 Гц (16 тиков), поэтому разрешение по времени ~0.25 с — это нижняя граница оценки.
"""
import sys

import numpy as np
import pandas as pd

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core

ANGLES = [10, 20, 40]


def wrap180(a):
    return ((a + 180.0) % 360.0) - 180.0


def turns(fr, ev, out):
    """Разворот = набранный поворот >= 90° внутри 1.5 с без выстрелов и смертей за 3 с до.

    Считаем по разности yaw между соседними кадрами (кадры 32 Гц, шаг 0.031 с), накопительно окном 1.5 с;
    прежняя версия шла по 6 кадрам (0.19 с) и на перескоках через границу раунда давала ложные развороты.
    """
    shots = ev.loc[ev['kind'] == 'weapon_fire', 'tick'].values
    deaths = ev.loc[ev['kind'] == 'player_death', 'tick'].values
    busy = np.concatenate([shots, deaths]) if len(shots) or len(deaths) else np.array([])
    WIN = int(1.5 * core.TICK)
    for sid, g in fr.groupby('sid'):
        g = g.sort_values('tick')
        if len(g) < 8 or not g['alive'].iloc[0]:
            continue
        t = g['tick'].values.astype('int64')
        yaw = g['yaw'].values.astype('float64')
        alive = g['alive'].values
        d = wrap180(np.diff(yaw))
        dt = np.diff(t) / float(core.TICK)
        rate = np.abs(d) / np.where(dt > 0, dt, np.nan)
        i = 0
        n = len(d)
        while i < n:
            if not (alive[i] and alive[i + 1]) or not np.isfinite(rate[i]):
                i += 1
                continue
            if rate[i] < 45.0:  # 45°/с — иначе плавное ведение
                i += 1
                continue
            acc = d[i]
            j = i
            while j + 1 < n and (t[j + 1] - t[i]) <= WIN:
                if not alive[j + 1] or not np.isfinite(rate[j + 1]):
                    break
                j += 1
                acc += d[j]
                if abs(acc) >= 90.0:
                    break
            if abs(acc) >= 90.0:
                if busy.size == 0 or ((busy > t[i] - 3 * core.TICK) & (busy <= t[j])).sum() == 0:
                    out.append(((t[j] - t[i]) / float(core.TICK), abs(acc)))
                i = j + 1
                continue
            i += 1


def preaim_site(fr, ev, z, site_zone, out):
    """CT рядом с сайтом: сколько секунд до первого появления T на сайте он смотрел в его сторону."""
    enters = []
    for sid, g in fr.groupby('sid'):
        g = g.sort_values('tick')
        if core.team_of(g) != core.SIDE_T:
            continue
        names = [core.site_of(z, x, y) for x, y in zip(g['x'].values, g['y'].values)]
        ok = [i for i, n in enumerate(names) if n == site_zone and g['alive'].values[i]]
        if ok:
            enters.append((g['tick'].values[ok[0]], g['x'].values[ok[0]], g['y'].values[ok[0]]))
    if not enters:
        return
    t_in, ex, ey = min(enters)
    for sid, g in fr.groupby('sid'):
        if core.team_of(g) != core.SIDE_CT:
            continue
        g = g.sort_values('tick')
        m = (g['tick'].values >= t_in - 5 * 64) & (g['tick'].values <= t_in)
        s = g[m]
        if len(s) < 4:
            continue
        d = np.hypot(s['x'].values - ex, s['y'].values - ey)
        if d.min() > 1500:
            continue
        look = np.degrees(np.arctan2(-(s['y'].values - ey), s['x'].values - ex))
        # yaw в демке: 0 — на +X, растёт против часовой (как в CS)
        ang = np.abs(wrap180(s['yaw'].values - look))
        aim = ang < 20
        dwell = float(aim.sum() * 0.25)
        out.append((dwell, float(d.min()), float(ang.min())))
        break


def reaction(fr, ev, out):
    """Для каждой смерти: первый выстрел убийцы после того, как жертва попала в конус 40°."""
    deaths = ev[ev['kind'] == 'player_death']
    if not len(deaths):
        return
    frames = {sid: g.sort_values('tick') for sid, g in fr.groupby('sid')}
    shots = ev[ev['kind'] == 'weapon_fire']
    for _, d in deaths.iterrows():
        k = d['attacker_steamid']
        v = d['user_steamid']
        if pd.isna(k) or k not in frames or v not in frames:
            continue
        g = frames[k]
        gv = frames[v]
        dt_tick = int(d['tick'])
        m = (g['tick'].values >= dt_tick - 3 * 64) & (g['tick'].values <= dt_tick)
        s = g[m]
        if len(s) < 3:
            continue
        vx = np.interp(s['tick'].values, gv['tick'].values, gv['x'].values)
        vy = np.interp(s['tick'].values, gv['tick'].values, gv['y'].values)
        dist = np.hypot(vx - s['x'].values, vy - s['y'].values)
        look = np.degrees(np.arctan2(-(vy - s['y'].values), vx - s['x'].values))
        ang = np.abs(wrap180(s['yaw'].values - look))
        ok = (ang < 40) & (dist < 2500)
        if not ok.any():
            continue
        i0 = int(np.argmax(ok))
        t0 = int(s['tick'].values[i0])
        sh = shots[(shots['user_steamid'] == k) & (shots['tick'] >= t0) & (shots['tick'] <= dt_tick)]
        if not len(sh):
            continue
        out.append(((int(sh['tick'].min()) - t0) / 64.0, float(dist[i0]), float(ang[i0])))


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    z = core.zones(mapname)
    turn_s = []
    turn_deg = []
    rounds_n = 0
    dwell = []
    react = []
    for m in matches:
        for row, fr, ev in core.iter_rounds(mapname, m):
            rounds_n += 1
            one = []
            turns(fr, ev, one)
            for dt, ang in one:
                turn_s.append(dt)
                turn_deg.append(ang)
            pl = ev[ev['kind'] == 'bomb_planted']
            if len(pl):
                p = pl.iloc[0]
                site = core.site_of(z, float(p['user_X']), float(p['user_Y']))
                if site:
                    preaim_site(fr, ev, z, site, dwell)
            reaction(fr, ev, react)
    per_round = {}
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches), 'раундов': rounds_n,
        'R-03-1': {'поворотов': len(turn_s),
                   'на_раунд': round(len(turn_s) / max(1, rounds_n), 3),
                   'время_поворота_с': core.desc(turn_s, 2),
                   'угол': core.desc(turn_deg, 0)},
        'R-03-2': {'наблюдений_CT_на_сайте': len(dwell),
                   'dwell_20град_за_5с_до_входа_с': core.desc([d[0] for d in dwell], 2),
                   'доля_меньше_0.5с': core.share(sum(1 for d in dwell if d[0] < 0.5), len(dwell)),
                   'дистанция_до_входа': core.desc([d[1] for d in dwell], 0)},
        'R-03-3': {'случаев': len(react),
                   'реакция_с': core.desc([r[0] for r in react], 2),
                   'доля_быстрее_0.25с': core.share(sum(1 for r in react if r[0] <= 0.25), len(react)),
                   'дистанция_в_момент_входа_в_конус': core.desc([r[1] for r in react], 0)},
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R03-' + mp)
