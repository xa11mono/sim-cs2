"""Общие загрузчики для исследований R-01…R-15 по реальным про-демкам.

Только чтение: data/demos (Ancient), data/maps/mirage/demos (Mirage), data/maps/<карта>/zones.json.
Кэш кадров/событий — .tmp/scen_work/cache (собран build_cache.py).
"""
import json
import os
import sys

import numpy as np
import pandas as pd

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..'))
CACHE = os.path.join(ROOT, '.tmp', 'scen_work', 'cache')
sys.path.insert(0, os.path.join(ROOT, 'tools'))
import mapdir  # noqa: E402  (перевод координат игры → карта 0..2048)
MAPS = {'ancient': 'data/demos', 'mirage': 'data/maps/mirage/demos'}
TICK = 64          # тиков в секунду в записи демки
SAMPLE = 2         # кадры кэша: каждый второй тик
FPS = TICK / SAMPLE  # 32 кадра в секунду


def cache_matches(mapname):
    pref = mapname + '__'
    out = []
    for f in sorted(os.listdir(CACHE)):
        if f.startswith(pref) and f.endswith('__frames.parquet'):
            out.append(f[len(pref):-len('__frames.parquet')])
    return out


FCLS = {}


def frames(mapname, match):
    """Кадры матча. sid в исходных CSV округлён (float64 → ±8), поэтому точный steamid
    восстанавливаем по имени игрока из таблицы событий; без этого сравнение с событиями молча не работает."""
    key = (mapname, match)
    if key in FCLS:
        return FCLS[key]
    p = os.path.join(CACHE, '%s__%s__frames.parquet' % (mapname, match))
    df = pd.read_parquet(p)
    try:
        ev = events(mapname, match)
        nm = {}
        e2 = ev.dropna(subset=['user_name'])
        for _, r in e2[['user_name', 'user_steamid']].drop_duplicates().iterrows():
            sid = int(r['user_steamid'])
            if sid > 0 and r['user_name']:
                nm[r['user_name']] = sid
        if nm and 'name' in df.columns:
            fixed = df['name'].map(nm)
            df['sid'] = fixed.fillna(df['sid']).astype('int64')
    except Exception as exc:  # без пересборки sid работают только те, кто совпал случайно
        print('WARN sid не сверен: %s %s %r' % (mapname, match, exc), flush=True)
    while len(FCLS) > 2:
        FCLS.pop(next(iter(FCLS)))
    FCLS[key] = df
    return df


EV_COLS = ['kind', 'tick', 'total_rounds_played', 'round', 'user_name', 'user_steamid',
           'user_team_num', 'user_X', 'user_Y', 'user_Z', 'attacker_name', 'attacker_steamid',
           'attacker_team_num', 'attacker_X', 'attacker_Y', 'assister_name', 'weapon', 'site',
           'winner', 'reason', 'health', 'dmg_health', 'dmg_armor', 'hitgroup', 'headshot',
           'thrusmoke', 'penetrated', 'noscope', 'distance', 'x', 'y', 'z', 'entityid']


def events(mapname, match):
    p = os.path.join(CACHE, '%s__%s__ev.parquet' % (mapname, match))
    df = pd.read_parquet(p)
    for c in EV_COLS:
        if c not in df.columns:
            df[c] = np.nan
    df = df[EV_COLS]
    # steamid — обычный int64 (-1 = нет), иначе сравнение с sid кадров не работает
    for c in ('user_steamid', 'attacker_steamid'):
        df[c] = df[c].astype('float64').fillna(-1).astype('int64')
    return df


def fires(mapname, match):
    """Выстрелы с полными полями (скорость, шаг, приседание, оптика, accuracy_penalty)."""
    p = os.path.join(CACHE, '%s__%s__ff.parquet' % (mapname, match))
    if not os.path.exists(p):
        return None
    df = pd.read_parquet(p)
    df['speed'] = np.hypot(df['user_velocity_X'].values, df['user_velocity_Y'].values)
    return df


def rounds(mapname, match, ev=None):
    """Раунды: игровое окно = конец фриза → конец раунда (проверено на демках: фриз до 113 с в 1-м раунде).

    Поля: round (1..N), start_tick (freeze_end), end_tick (round_end), winner, reason,
    plant_tick, site (числовой id из демки — сайт определять по координатам!), planter,
    defuse_tick, explode_tick.
    """
    if ev is None:
        ev = events(mapname, match)
    fe = ev[ev['kind'] == 'round_freeze_end'].sort_values('tick')
    re_ = ev[ev['kind'] == 'round_end'].sort_values('tick')
    if fe.empty or re_.empty:
        return pd.DataFrame()

    def first(kind, t0, t1):
        s = ev[(ev['kind'] == kind) & (ev['tick'] >= t0) & (ev['tick'] <= t1)]
        return s.iloc[0] if len(s) else None

    out = []
    re_ticks = re_['tick'].values
    for k, (_, f) in enumerate(fe.iterrows()):
        t0 = int(f['tick'])
        idx = int(np.searchsorted(re_ticks, t0))
        if idx >= len(re_ticks):
            break
        t1 = int(re_ticks[idx])
        re_row = re_.iloc[idx]
        pl = first('bomb_planted', t0, t1)
        df_ = first('bomb_defused', t0, t1)
        ex = first('bomb_exploded', t0, t1)
        out.append({
            'round': k + 1, 'total_rounds_played': int(f['total_rounds_played'])
            if not pd.isna(f['total_rounds_played']) else k,
            'start_tick': t0, 'end_tick': t1,
            'winner': re_row['winner'], 'reason': re_row['reason'],
            'plant_tick': (float(pl['tick']) if pl is not None else np.nan),
            'site': (pl['site'] if pl is not None else None),
            'plant_x': (float(pl['user_X']) if pl is not None and not pd.isna(pl['user_X']) else np.nan),
            'plant_y': (float(pl['user_Y']) if pl is not None and not pd.isna(pl['user_Y']) else np.nan),
            'planter': (pl['user_name'] if pl is not None else None),
            'planter_sid': (int(pl['user_steamid']) if pl is not None and not pd.isna(pl['user_steamid']) else -1),
            'defuse_tick': (float(df_['tick']) if df_ is not None else np.nan),
            'explode_tick': (float(ex['tick']) if ex is not None else np.nan),
        })
    return pd.DataFrame(out)


ZCLS = {}


class Zones:
    def __init__(self, mapname):
        p = os.path.join(ROOT, 'data', 'maps', mapname, 'zones.json')
        z = json.load(open(p, encoding='utf-8'))
        mp = os.path.join(ROOT, 'data', 'maps', mapname, 'map.json')
        zl = json.load(open(mp, encoding='utf-8')).get('zoneLayer') or {'dx': 0, 'dy': 0, 'scale': 1}
        self.to_map = mapdir.game_to_map(mapname)
        self.names = z['names']
        self.zones = []
        for zn in z['zonemap']['zones']:
            pts = np.array([[q['x'], q['y']] for q in zn['points']], dtype='float64')
            # слой зон выровнен по радару: map.json zoneLayer (как zlPt в 010_map_zones_warp.js)
            pts[:, 0] = 1024 + (pts[:, 0] - 1024) * zl['scale'] + zl['dx']
            pts[:, 1] = 1024 + (pts[:, 1] - 1024) * zl['scale'] + zl['dy']
            self.zones.append({'id': zn['id'], 'z': float(zn.get('z') or 0.0),
                               'name': self.names.get(zn['id'], zn['id']),
                               'pts': pts,
                               'minx': pts[:, 0].min(), 'maxx': pts[:, 0].max(),
                               'miny': pts[:, 1].min(), 'maxy': pts[:, 1].max()})

    def at(self, x, y, z=None):
        """Имя зоны точки в координатах игры (X,Y) — перевод в карту 0..2048 внутри."""
        mx, my = self.to_map(float(x), float(y))
        best = None
        bestdz = 1e9
        for zn in self.zones:
            if mx < zn['minx'] or mx > zn['maxx'] or my < zn['miny'] or my > zn['maxy']:
                continue
            if not pip(zn['pts'], mx, my):
                continue
            dz = abs(zn['z'] - (z if z is not None else zn['z']))
            if dz < bestdz:
                bestdz = dz
                best = zn['name']
        return best

    def at_many(self, xs, ys, zs=None):
        zs = zs if zs is not None else [None] * len(xs)
        return [self.at(float(x), float(y), float(z) if z is not None else None)
                for x, y, z in zip(xs, ys, zs)]

    def has(self, word):
        return [zn['name'] for zn in self.zones if word.lower() in zn['name'].lower()]


def pip(pts, x, y):
    """Точка в многоугольнике (ray casting), pts — Nx2."""
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / ((yj - yi) or 1e-12) + xi:
            inside = not inside
        j = i
    return inside


def zones(mapname):
    if mapname not in ZCLS:
        ZCLS[mapname] = Zones(mapname)
    return ZCLS[mapname]


def desc(s, nd=1):
    """Компактное описание распределения."""
    a = np.asarray([v for v in s if v is not None and not (isinstance(v, float) and np.isnan(v))],
                   dtype='float64')
    if a.size == 0:
        return {'n': 0}
    q = np.percentile(a, [10, 25, 50, 75, 90])
    return {'n': int(a.size), 'mean': round(float(a.mean()), nd), 'p10': round(float(q[0]), nd),
            'p25': round(float(q[1]), nd), 'med': round(float(q[2]), nd),
            'p75': round(float(q[3]), nd), 'p90': round(float(q[4]), nd),
            'min': round(float(a.min()), nd), 'max': round(float(a.max()), nd)}


def share(num, den, nd=3):
    return round(float(num) / float(den), nd) if den else None


OUT = os.path.join(ROOT, '.tmp', 'scen_work', 'out')


def jprint(tag, obj):
    os.makedirs(OUT, exist_ok=True)
    p = os.path.join(OUT, tag + '.json')
    with open(p, 'w', encoding='utf-8') as f:
        json.dump(obj, f, ensure_ascii=False, indent=1)
    print('%s -> %s' % (tag, p), flush=True)


# скорость игрока по кадрам, юниты/с
def norm_weapon(w):
    """Имя оружия без префикса `weapon_` (в выстрелах демки пишут weapon_ak47, в уроне — ak47)."""
    s = str(w or '').lower()
    return s[len('weapon_'):] if s.startswith('weapon_') else s


def nkey(s):
    """Ключ игрока по нику. Steamid в событиях демок хранится как float64 и округлён по-разному в
    разных столбцах (урон 76561198308941040, выстрел 76561198308941038) — поэтому связывать
    события между собой можно только по нику, не по steamid."""
    if s is None or (isinstance(s, float) and pd.isna(s)):
        return None
    s = str(s).strip().lower()
    return s or None


def team_of(g):
    """Сторона игрока в срезе кадров (в части матчей team пустой в начале)."""
    t = g['team'].dropna()
    return int(t.iloc[0]) if len(t) else None


def side_letter(side):
    """Числовой номер команды из демки (2/3) → буква, как в поле winner ('T' / 'CT')."""
    return 'CT' if side == SIDE_CT else ('T' if side == SIDE_T else None)


def speed(df):
    """Скорость по кадрам внутри одного игрока: df должен быть отсортирован по tick, один sid."""
    dt = df['tick'].diff() / TICK
    dx = df['x'].diff()
    dy = df['y'].diff()
    v = np.hypot(dx, dy) / dt.replace(0, np.nan)
    return v


RUN = 210.0   # юниты/с: бег
WALK = 60.0   # ниже — стоим/топчемся


def iter_rounds(mapname, match, ev=None, fr=None):
    """Отдаёт (строка раунда, кадры игрового окна, события окна). ev/fr можно передать заранее."""
    if ev is None:
        ev = events(mapname, match)
    if fr is None:
        fr = frames(mapname, match)
    rr = rounds(mapname, match, ev)
    for _, row in rr.iterrows():
        a, b = int(row['start_tick']), int(row['end_tick'])
        f = fr[(fr['tick'] >= a) & (fr['tick'] <= b)]
        if f.empty:
            continue
        e = ev[(ev['tick'] >= a) & (ev['tick'] <= b)]
        yield row, f, e


def snapshot(f, tick):
    """Кадры ВСЕХ игроков на ближайшем тике."""
    if f is None or len(f) == 0:
        return None
    t = f['tick'].values
    i = int(np.abs(t - tick).argmin())
    return f[f['tick'] == t[i]]


def alive_at(f, tick):
    s = snapshot(f, tick)
    if s is None:
        return None
    return s[s['alive']]


def side_players(f, side):
    """Состав стороны: team==2 — T, team==3 — CT (в записи демки CS2: 2=T, 3=CT)."""
    tnum = 2 if side == 'T' else 3
    return sorted(set(f.loc[f['team'] == tnum, 'sid']))


SIDE_T = 2
SIDE_CT = 3


def site_name(zone):
    if not zone:
        return None
    z = zone.lower()
    if 'a site' in z or z in ('a default',):
        return 'A'
    if 'b site' in z or 'site b' in z:
        return 'B'
    return None


def point_dist(x1, y1, x2, y2):
    return float(np.hypot(x1 - x2, y1 - y2))


def site_centroids_world(mapname):
    """Центры сайтов A/B в мировых координатах игры (сумма полигонов зон сайта)."""
    z = zones(mapname)
    R = mapdir.radar(mapname)
    px, py, sc = float(R['pos_x']), float(R['pos_y']), float(R['scale']) / 2.0
    acc = {}
    for zn in z.zones:
        s = site_name(zn['name'])
        if s:
            acc.setdefault(s, []).append(zn['pts'])
    out = {}
    for s, arr in acc.items():
        c = np.vstack(arr).mean(axis=0)
        out[s] = (px + c[0] * sc, py - c[1] * sc)
    return out


def site_lookup(mapname):
    return site_centroids_world(mapname)


def pt_site(sites, x, y):
    """Ближайший сайт к точке (мировые координаты) — 'A'/'B'."""
    if not sites:
        return None
    return min(sites, key=lambda k: np.hypot(sites[k][0] - x, sites[k][1] - y))


def desc_zone(z, x, y, zz=None):
    """Имя зоны в точке (None, если точки вне зон)."""
    try:
        return z.at(float(x), float(y), float(zz) if zz is not None else None)
    except Exception:
        return None


def site_of(z, x, y, zz=None):
    """'A' / 'B' / None — сайт по координатам (в демках поле site — числовой id, не буква)."""
    n = z.at(float(x), float(y), None if zz is None else float(zz))
    if not n:
        return None
    low = n.lower()
    if low in ('a site', 'a default') or low.startswith('a site'):
        return 'A'
    if low in ('b site', 'site b') or low.startswith('b site'):
        return 'B'
    return None

