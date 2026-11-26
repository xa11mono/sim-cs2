"""R-10: где T на взрыве (R-10-1), контроль бомбы после планта (R-10-2). R-10-3 — не измеряется:
в демках есть только `bomb_defused`, момента начала дефуза нет, поэтому «реакция на звук дефуза» не
восстанавливается. Нужны события `bomb_begindefuse` (есть в raw .dem, но не в наших CSV).
"""
import sys

import numpy as np

sys.path.insert(0, __file__.rsplit('\\', 1)[0])
import core


def main(mapname, tag):
    matches = core.cache_matches(mapname)
    exp_d = []
    exp_no_t = 0
    exp_rounds = 0
    ctrl_share = []
    no_ctrl_long = []
    for m in matches:
        ev_all = core.events(mapname, m)
        for row, fr, ev in core.iter_rounds(mapname, m, ev_all):
            bp = ev[ev['kind'] == 'bomb_planted']
            if bp.empty:
                continue
            b = bp.iloc[0]
            bx, by = float(b['user_X']), float(b['user_Y'])
            pt = int(row['plant_tick'])
            end = int(row['end_tick'])
            exp = ev[ev['kind'] == 'bomb_exploded']
            if len(exp):
                snap = core.alive_at(fr, int(exp['tick'].iloc[0]))
                if snap is not None:
                    t = snap[snap['team'] == core.SIDE_T]
                    if len(t):
                        d = np.hypot(t['x'].values - bx, t['y'].values - by)
                        exp_d.extend(d.tolist())
                        exp_rounds += 1
                        if d.min() > 300:
                            exp_no_t += 1
            w = fr[(fr['tick'] >= pt) & (fr['tick'] <= end) & (fr['team'] == core.SIDE_T) & fr['alive']]
            if w.empty:
                continue
            per = w.groupby('tick').apply(lambda g: float(np.hypot(g['x'] - bx, g['y'] - by).min()),
                                          include_groups=False)
            ctrl_share.append(float((per <= 600).mean()))
            # самый долгий отрезок без своего T в 600
            arr = (per <= 600).values
            best = cur = 0
            for v in arr:
                cur = 0 if v else cur + 1
                best = max(best, cur)
            no_ctrl_long.append(best * 0.25)
    core.jprint(tag, {
        'map': mapname, 'matches': len(matches),
        'R-10-1': {'раундов_со_взрывом': exp_rounds,
                   'дистанция_T_до_бомбы_на_взрыве': core.desc(exp_d, 0),
                   'доля_взрывов_где_никого_в_300': core.share(exp_no_t, exp_rounds)},
        'R-10-2': {'доля_времени_после_планта_со_своим_T_в_600': round(float(np.mean(ctrl_share)), 3),
                   'самый_долгий_отрезок_без_T_в_600_с': core.desc(no_ctrl_long, 1)},
        'R-10-3': 'НЕ ИЗМЕРЕНО: нет события начала дефуза',
    })


if __name__ == '__main__':
    for mp in sys.argv[1:] or ['ancient', 'mirage']:
        main(mp, 'R10-' + mp)
