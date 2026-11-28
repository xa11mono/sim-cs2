"""Отдельный кэш «полных» выстрелов: weapon_fire_full даёт скорость, шаг, приседание, оптику и
accuracy_penalty стрелка в тик выстрела. Кладём рядом с основным кэшем, файлы `__ff.parquet`.
"""
import gzip
import os
import sys

import pandas as pd

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
MAPS = {'ancient': 'data/demos', 'mirage': 'data/maps/mirage/demos'}
CACHE = os.path.join(ROOT, '.tmp', 'scen_work', 'cache')

COLS = ['tick', 'user_name', 'user_steamid', 'user_team_num', 'user_X', 'user_Y', 'user_Z',
        'user_yaw', 'user_pitch', 'user_velocity_X', 'user_velocity_Y', 'user_velocity_Z',
        'user_is_walking', 'user_ducking', 'user_is_scoped', 'user_accuracy_penalty',
        'user_health', 'weapon', 'silenced']


def main():
    os.makedirs(CACHE, exist_ok=True)
    n = 0
    for mapname, rel in MAPS.items():
        d = os.path.join(ROOT, rel)
        for f in sorted(os.listdir(d)):
            if not f.endswith('weapon_fire_full.csv.gz'):
                continue
            match = f[:-len('_weapon_fire_full.csv.gz')]
            out = os.path.join(CACHE, '%s__%s__ff.parquet' % (mapname, match))
            if os.path.exists(out):
                continue
            try:
                df = pd.read_csv(gzip.open(os.path.join(d, f), 'rt', encoding='utf-8', newline=''))
                keep = [c for c in COLS if c in df.columns]
                df = df[keep].copy()
                for c in ('user_X', 'user_Y', 'user_Z', 'user_yaw', 'user_pitch',
                          'user_velocity_X', 'user_velocity_Y', 'user_velocity_Z',
                          'user_accuracy_penalty'):
                    if c in df.columns:
                        df[c] = pd.to_numeric(df[c], errors='coerce').astype('float32')
                df['user_steamid'] = pd.to_numeric(df['user_steamid'], errors='coerce').fillna(-1).astype('int64')
                df['tick'] = df['tick'].astype('int64')
                df.to_parquet(out, index=False, compression='zstd')
                n += 1
            except Exception as exc:
                print('FAIL %s %s: %r' % (mapname, match, exc), flush=True)
    print('собрано файлов выстрелов:', n, flush=True)


if __name__ == '__main__':
    main()
