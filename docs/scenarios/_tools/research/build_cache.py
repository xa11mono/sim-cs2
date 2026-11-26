"""Сборка кэша кадров и событий из реальных про-демок (только чтение data/, ничего не пишем в игру).

Кадры: 32 Гц (каждый второй тик), без разминки. События: по одному parquet на матч, все виды событий
вместе с колонкой kind. Кэш кладётся в .tmp/scen_work/cache/ (в репозиторий не попадает).
"""
import gzip
import io
import json
import os
import sys

import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
MAPS = {'ancient': 'data/demos', 'mirage': 'data/maps/mirage/demos'}
CACHE = os.path.join(ROOT, '.tmp', 'scen_work', 'cache')

FRAME_COLS = ['tick', 'total_rounds_played', 'name', 'steamid', 'team_num', 'X', 'Y', 'Z',
              'yaw', 'pitch', 'health', 'is_alive', 'active_weapon_name', 'is_warmup_period']
FRAME_OUT = ['tick', 'round', 'name', 'sid', 'team', 'x', 'y', 'z', 'yaw', 'pitch', 'hp', 'alive', 'weapon']

EVENT_KINDS = ['player_death', 'weapon_fire', 'bomb_planted', 'bomb_defused', 'bomb_exploded',
               'round_start', 'round_freeze_end', 'round_end', 'smokegrenade_detonate',
               'flashbang_detonate', 'hegrenade_detonate', 'inferno_startburn', 'player_hurt']


def matches(mapname):
    d = os.path.join(ROOT, MAPS[mapname])
    out = []
    for f in sorted(os.listdir(d)):
        if f.endswith('_ticks.csv.gz'):
            out.append(f[:-len('_ticks.csv.gz')])
    return out


def build_frames(mapname, match):
    p = os.path.join(ROOT, MAPS[mapname], match + '_ticks.csv.gz')
    df = pd.read_csv(gzip.open(p, 'rt', encoding='utf-8', newline=''), usecols=FRAME_COLS,
                     dtype={'steamid': 'Int64'})
    df['steamid'] = df['steamid'].fillna(-1).astype('int64')
    df = df[df['is_warmup_period'] == False]  # noqa: E712
    df = df[(df['tick'] % 2) == 0]
    df = df.rename(columns={'total_rounds_played': 'round', 'steamid': 'sid', 'team_num': 'team',
                            'X': 'x', 'Y': 'y', 'Z': 'z', 'health': 'hp',
                            'is_alive': 'alive', 'active_weapon_name': 'weapon'})
    for c in ('x', 'y', 'z', 'yaw', 'pitch'):
        df[c] = df[c].astype('float32')
    df['hp'] = df['hp'].fillna(0).clip(0, 100).astype('int8')
    df['alive'] = df['alive'].fillna(False).astype(bool)
    return df[FRAME_OUT]


def build_events(mapname, match):
    parts = []
    for kind in EVENT_KINDS:
        p = os.path.join(ROOT, MAPS[mapname], match + '_' + kind + '.csv.gz')
        if not os.path.exists(p):
            continue
        df = pd.read_csv(gzip.open(p, 'rt', encoding='utf-8', newline=''))
        df = df[[c for c in df.columns if c in KEEP]]
        df['kind'] = kind
        parts.append(df)
    if not parts:
        return pd.DataFrame(columns=['kind', 'tick'])
    ev = pd.concat(parts, ignore_index=True, sort=False)
    ev = ev[ev['tick'].notna()]
    ev['tick'] = ev['tick'].astype('int64')
    # steamid > 2^53: во float точность теряется, храним nullable-целым
    for c in ev.columns:
        if c.endswith('steamid') or c in ('entityid',):
            ev[c] = pd.to_numeric(ev[c], errors='coerce').astype('Int64')
    return ev.sort_values('tick').reset_index(drop=True)


KEEP = {'kind', 'tick', 'total_rounds_played', 'round', 'user_name', 'user_steamid', 'user_team_num',
        'user_X', 'user_Y', 'user_Z', 'attacker_name', 'attacker_steamid', 'attacker_team_num',
        'attacker_X', 'attacker_Y', 'assister_name', 'weapon', 'site', 'winner', 'reason',
        'health', 'dmg_health', 'dmg_armor', 'hitgroup', 'headshot', 'thrusmoke', 'penetrated',
        'noscope', 'attackerblind', 'attackerinair', 'distance', 'x', 'y', 'z', 'entityid'}


def main():
    os.makedirs(CACHE, exist_ok=True)
    only_ev = '--events' in sys.argv
    only_fr = '--frames' in sys.argv
    todo = []
    for mapname in MAPS:
        for m in matches(mapname):
            fr = os.path.join(CACHE, '%s__%s__frames.parquet' % (mapname, m))
            ev = os.path.join(CACHE, '%s__%s__ev.parquet' % (mapname, m))
            if only_fr:
                todo.append((mapname, m))
            elif only_ev:
                if os.path.exists(fr):
                    todo.append((mapname, m))
            elif not (os.path.exists(fr) and os.path.exists(ev)):
                todo.append((mapname, m))
    print('к сборке:', len(todo), flush=True)
    for i, (mapname, m) in enumerate(todo, 1):
        fr = os.path.join(CACHE, '%s__%s__frames.parquet' % (mapname, m))
        ev = os.path.join(CACHE, '%s__%s__ev.parquet' % (mapname, m))
        try:
            e = build_events(mapname, m)
            e.to_parquet(ev, index=False, compression='zstd')
            if not only_ev or only_fr:
                f = build_frames(mapname, m)
                f.to_parquet(fr, index=False, compression='zstd')
            else:
                f = None
        except Exception as exc:  # пропустить битый матч и продолжить
            print('FAIL %s %s: %r' % (mapname, m, exc), flush=True)
            continue
        if i % 20 == 0 or i == len(todo):
            print('%d/%d %s %s событий=%d кадров=%s' % (
                i, len(todo), mapname, m, len(e), len(f) if f is not None else 'есть'), flush=True)


if __name__ == '__main__':
    main()
