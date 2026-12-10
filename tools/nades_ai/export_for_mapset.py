#!/usr/bin/env python3
"""Экспорт подтверждённой базы nades.ai в компактный runtime-индекс карты data/maps/<map>/nades_ai_index.json.

Использует уже провалидированные артефакты:
  - database.normalized.json (1083 лайнапа, 261 комбо, 111 instas)
  - physics_bench_full_final.json (3D-результаты физики для каждого лайнапа)
  - combo_insta_audit_after.json (статусы комбо/instas и compat_alt замены)
  - tactic_combo_links.json (привязка комбо к tTactics / ctSetups)
"""

import argparse
import hashlib
import json
import math
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO_WORK = os.path.abspath(os.path.join(HERE, '..', '..'))
_LOCAL_NADES_DIR = os.path.join(REPO_WORK, 'data', 'nades_ai')
DEFAULT_NADES_DIR = _LOCAL_NADES_DIR if os.path.exists(os.path.join(_LOCAL_NADES_DIR, 'database.normalized.json')) else r'C:\Projects\sim-cs2-v647a\data\nades_ai'
DEFAULT_PB_PATH = os.path.join(REPO_WORK, 'rebuild', 'v654-audit', 'physics_bench_v654.json')
DEFAULT_QUARANTINE_PATH = os.path.join(REPO_WORK, 'data', 'maps', 'lineup_quarantine.json')
MAPS_DIR = os.path.join(REPO_WORK, 'data', 'maps')

TYPE_MAP = {
    'smoke': 'smoke',
    'flash': 'flash',
    'flashbang': 'flash',
    'he': 'he',
    'hegrenade': 'he',
    'molly': 'molly',
    'molotov': 'molly',
    'inc': 'inc',
    'incendiary': 'inc',
    'incgrenade': 'inc',
}


def sha1_file(path):
    h = hashlib.sha1()
    with open(path, 'rb') as f:
        while True:
            chunk = f.read(65536)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()[:16]


def canon_type(raw_type, side):
    t = TYPE_MAP.get(str(raw_type or '').lower(), str(raw_type or '').lower())
    if t == 'molly' and side == 'CT':
        return 'inc'
    if t == 'inc' and side == 'T':
        return 'molly'
    return t


def infer_site(obj):
    sf = str(obj.get('site_focus') or '').upper()
    if sf in ('A', 'B'):
        return sf
    if 'MID' in sf:
        return 'mid'
    txt = ' '.join([
        str(obj.get('canonical_path') or ''),
        str(obj.get('title') or ''),
        str(obj.get('destination_callout') or ''),
        str(obj.get('origin_callout') or ''),
    ]).lower()
    a_hits = sum(k in txt for k in ('a site', 'a-site', 'stairs', 'jungle', 'ct', 'connector', 'palace', 'ramp', 'tetris', 'ticket', 'sandwich', 'donut', 'temple', 'main'))
    b_hits = sum(k in txt for k in ('b site', 'b-site', 'apps', 'kitchen', 'market', 'van', 'catwalk', 'short', 'cave', 'dark', 'heaven', 'lane', 'b long', 'cheetah'))
    if a_hits > b_hits:
        return 'A'
    if b_hits > a_hits:
        return 'B'
    if any(k in txt for k in ('mid', 'window', 'top mid', 'red room', 'nest', 'elbow')):
        return 'mid'
    return 'any'


def infer_trigger(lu, is_insta):
    if is_insta:
        return 'insta'
    side = str(lu.get('side') or 'T').upper()
    tags = [str(t).lower() for t in (lu.get('tactical_tags') or [])]
    path = str(lu.get('canonical_path') or '').lower()
    if side == 'CT':
        if 'retake' in tags or 'retake' in path:
            return 'retake'
        if 'call' in tags or 'hold' in tags or 'stop' in path:
            return 'call'
        return 'timed'
    if 'postplant' in tags or 'post-plant' in path:
        return 'postplant'
    if 'fake' in tags or 'fake' in path:
        return 'setup'
    if 'mid' in tags or 'default' in tags:
        return 'setup'
    return 'exec'


def r1(v):
    return round(float(v), 1)


def sec_val(v):
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, dict) and isinstance(v.get('seconds'), (int, float)):
        return float(v['seconds'])
    return 0.0


def r2(v):
    return round(float(v), 2)


def r3(v):
    return round(float(v), 3)


def export_map(map_name, db, pb_by_id, cia_combo_by_id, insta_ids, tcl_by_id, src_sha, quarantine_entries):
    map_dir = os.path.join(MAPS_DIR, map_name)
    if not os.path.isdir(map_dir):
        raise RuntimeError(f'Missing map dir: {map_dir}')
    m3d_path = os.path.join(map_dir, 'map3d.json')
    m3d_sha = sha1_file(m3d_path) if os.path.exists(m3d_path) else 'none'
    flight_path = os.path.join(REPO_WORK, 'engine', 'nades', 'flight.js')
    flight_sha = sha1_file(flight_path) if os.path.exists(flight_path) else 'none'

    raw_lineups = db.get('lineups', {})
    lu_iter = raw_lineups.values() if isinstance(raw_lineups, dict) else raw_lineups

    rejected_reasons = {}
    def reject(reason):
        rejected_reasons[reason] = rejected_reasons.get(reason, 0) + 1

    dedup = {}
    quarantined_out = []
    seen_ids = set()
    total_map_lineups = 0
    for lu in lu_iter:
        if lu.get('map') != map_name:
            continue
        total_map_lineups += 1
        lid = lu.get('id')
        pb = pb_by_id.get(lid)
        side = 'CT' if str(lu.get('side') or '').upper() == 'CT' else 'T'
        ntype = canon_type(lu.get('sim_nade_type') or lu.get('grenade_type'), side)
        sf = lu.get('setup_sim_radar') or {}
        df = lu.get('destination_sim_radar') or {}
        aim_src = (pb.get('aim_angles') if pb else None) or lu.get('aim_angles') or {}
        mech = lu.get('mechanics') or {}
        movement = str(mech.get('movement') or 'none')
        full_prov_id = str(lu.get('provider_id') or lid.split(':')[-1])
        uid = 'nai_' + full_prov_id

        tc_raw = pb.get('tactical_coverage') if pb else None
        tac_cov = tc_raw.get('verdict') if isinstance(tc_raw, dict) else tc_raw
        coords_ok = (
            all(isinstance(sf.get(k), (int, float)) and math.isfinite(sf.get(k)) for k in ('x', 'y')) and
            all(isinstance(df.get(k), (int, float)) and math.isfinite(df.get(k)) for k in ('x', 'y')) and
            isinstance(aim_src.get('yaw'), (int, float)) and isinstance(aim_src.get('pitch'), (int, float)) and
            ntype in ('smoke', 'flash', 'he', 'molly', 'inc')
        )

        # Регистрация в едином реестре карантина
        q_status = 'verified' if tac_cov == 'effective' else ('uncertain' if tac_cov == 'partial' else 'quarantined')
        q_reason = None
        if not pb:
            q_reason = 'no_physics_bench'
            q_status = 'quarantined'
        elif not coords_ok:
            q_reason = 'invalid_coords_or_aim'
            q_status = 'quarantined'
        elif q_status == 'quarantined':
            q_reason = pb.get('cause') or f'tactical_{tac_cov}'

        quarantine_entries[lid] = {
            'naiId': lid,
            'id': uid,
            'map': map_name,
            'team': side,
            'type': ntype,
            'title': lu.get('title') or f"{lu.get('origin_callout','')} -> {lu.get('destination_callout','')}",
            'mv': movement,
            'tech': lu.get('technique') or '',
            'status': q_status,
            'reason': q_reason,
            'category': pb.get('category') if pb else 'unknown',
            'err3d': r1(pb.get('det_err_3d_u') or 0.0) if pb else None,
            'posTolU': int(pb.get('pos_tol_u') or 4) if pb else 4,
            'map3dSha': m3d_sha,
            'flightSha': flight_sha,
            'affectedCombos': [],
        }

        if not pb:
            reject('no_physics_bench')
            continue
        if tac_cov not in ('effective', 'partial'):
            reject(f'tactical_{tac_cov}')
            if coords_ok:
                setup_z_q = pb.get('nearest_m3_floor_z')
                if setup_z_q is None:
                    setup_z_q = sf.get('z', 0)
                quarantined_out.append({
                    'id': uid,
                    'naiId': lid,
                    'team': side,
                    'type': ntype,
                    'site': infer_site(lu),
                    'trigger': infer_trigger(lu, lid in insta_ids or ('insta' in str(lu.get('canonical_path') or '').lower())),
                    'origin': lu.get('origin_callout') or '',
                    'dest': lu.get('destination_callout') or '',
                    'from': {'x': r1(sf['x']), 'y': r1(sf['y']), 'z': r1(setup_z_q)},
                    'to': {'x': r1(df['x']), 'y': r1(df['y']), 'z': r1(df.get('z', 0))},
                    'mv': movement,
                    'st': tac_cov or 'miss',
                    'err': r1(pb.get('det_err_3d_u') or 0.0),
                    'tf': r2(pb.get('air_time_sim_s') or 0.0),
                    'aim': {
                        'yaw': r2(aim_src['yaw']),
                        'pitch': r2(aim_src['pitch']),
                        'strength': float(pb.get('strength', 1.0)),
                        'jump': bool(pb.get('jump', False)),
                        'mechJump': bool(mech.get('jump_throw', False)),
                        'duck': bool(pb.get('duck', mech.get('stance') == 'crouching')),
                        'spawn': float(pb.get('spawn_used') or 0.0),
                    },
                    'q': 1,
                    'qReason': q_reason,
                })
            continue
        if not coords_ok:
            reject('invalid_coords')
            continue

        vel = pb.get('vel_used') or [0, 0, 0]
        hspd = math.hypot(float(vel[0] or 0), float(vel[1] or 0))
        vz = float(vel[2] or 0)
        holds_used = pb.get('holds_used') or []
        pos_used = pb.get('pos_used') or pb.get('actual_release_pos_world')
        runup = None
        if movement != 'none' and (hspd > 8.0 or abs(vz) > 1.0 or holds_used):
            runup = {
                'dir': [round(float(vel[0]) / hspd, 4), round(float(vel[1]) / hspd, 4)] if hspd > 1e-3 else [1.0, 0.0],
                'speed': round(hspd, 1),
                'vz': round(vz, 1),
                'walk': (movement == 'walk'),
                'jump': bool(pb.get('jump', False)),
                'mechJump': bool(mech.get('jump_throw', False)),
                'duck': bool(pb.get('duck', mech.get('stance') == 'crouching')),
                'spawn': float(pb.get('spawn_used') or 0.0),
                'yaw': float(aim_src['yaw']),
                'pitch': float(aim_src['pitch']),
                'strength': float(pb.get('strength', 1.0)),
                'err': r1(pb.get('det_err_3d_u') or 0.0),
            }
            if pos_used and len(pos_used) >= 3:
                runup['relW'] = [r3(pos_used[0]), r3(pos_used[1]), r3(pos_used[2])]
            if holds_used:
                runup['holds'] = holds_used

        # Реальная высота стояния игрока (вкл. крышу T Roof / ящики), а не m3Floor под крышей
        if movement == 'none' and pos_used and len(pos_used) >= 3:
            setup_z = float(pos_used[2])
        else:
            setup_z = pb.get('setup_z')
            if setup_z is None:
                setup_z = sf.get('z', 0)

        det_radar = pb.get('sim_det_radar') or [df['x'], df['y']]
        is_insta = lid in insta_ids or ('insta' in str(lu.get('canonical_path') or '').lower())
        pos_tol_px = round(max(4.0, float(pb.get('pos_tol_u') or 4.0)) / 2.5, 2)
        entry = {
            'id': uid,
            'naiId': lid,
            'team': side,
            'type': ntype,
            'site': infer_site(lu),
            'trigger': infer_trigger(lu, is_insta),
            'origin': lu.get('origin_callout') or '',
            'dest': lu.get('destination_callout') or '',
            'from': {'x': r3(sf['x']), 'y': r3(sf['y']), 'z': r3(setup_z)},
            'to': {'x': r2(df['x']), 'y': r2(df['y']), 'z': r2(df.get('z', 0))},
            'det': [r1(det_radar[0]), r1(det_radar[1])],
            'mv': movement,
            'pickupOnly': bool(lu.get('cross_side_pickup_flag', False)),
            'st': tac_cov,
            'err': r1(pb.get('det_err_3d_u') or 0.0),
            'tf': r2(pb.get('air_time_sim_s') or 0.0),
            'posTolPx': pos_tol_px,
            'aim': {
                'yaw': float(aim_src['yaw']),
                'pitch': float(aim_src['pitch']),
                'strength': float(pb.get('strength', 1.0)),
                'jump': bool(pb.get('jump', False)),
                'mechJump': bool(mech.get('jump_throw', False)),
                'duck': bool(pb.get('duck', mech.get('stance') == 'crouching')),
                'spawn': float(pb.get('spawn_used') or 0.0),
            },
        }
        if movement == 'none' and pos_used and len(pos_used) >= 3:
            entry['relW'] = [r3(pos_used[0]), r3(pos_used[1]), r3(pos_used[2])]
        if runup:
            entry['runup'] = runup

        dkey = (
            side,
            ntype,
            round(entry['from']['x'] / 6.0),
            round(entry['from']['y'] / 6.0),
            round(entry['from']['z'] / 32.0),
            round(entry['to']['x'] / 6.0),
            round(entry['to']['y'] / 6.0),
            round(entry['to']['z'] / 32.0),
        )
        prev = dedup.get(dkey)
        score_cur = (1 if tac_cov == 'effective' else 0, -entry['err'])
        if prev is not None:
            score_prev = (1 if prev['st'] == 'effective' else 0, -prev['err'])
            if score_cur <= score_prev:
                reject('dedup_duplicate')
                continue
            reject('dedup_duplicate')
        dedup[dkey] = entry

    kept_lineups = list(dedup.values())
    kept_by_nai = {e['naiId']: e for e in kept_lineups}
    for e in kept_lineups:
        assert e['id'] not in seen_ids, f"Duplicate lineup id detected: {e['id']}"
        seen_ids.add(e['id'])

    # Обработка combos
    raw_combos = db.get('combos', {})
    co_iter = raw_combos.values() if isinstance(raw_combos, dict) else raw_combos
    combos_out = []
    combos_total = 0
    combos_rejected = {}

    for co in co_iter:
        if co.get('map') != map_name:
            continue
        combos_total += 1
        cid = co.get('id')
        audit = cia_combo_by_id.get(cid) or {}
        c_status = audit.get('status') or 'unknown'
        alt_map = {}
        for bs in (audit.get('bad_slots') or []):
            bc = bs.get('best_compat') or {}
            if bc.get('ok') and bc.get('aid'):
                alt_map[bs.get('lineup_id')] = bc.get('aid')

        side = 'CT' if str(co.get('side') or '').upper() == 'CT' else 'T'
        seq_map = {}
        for sq in (co.get('throw_sequence') or []):
            seq_map[sq.get('slot_index')] = sq

        slots_out = []
        used_nai_in_combo = set()
        missing_slot = False
        for sl in (co.get('slots') or []):
            orig_id = sl.get('lineup_id')
            if orig_id in quarantine_entries:
                quarantine_entries[orig_id]['affectedCombos'].append(cid)
            use_id = alt_map.get(orig_id, orig_id)
            lu_entry = kept_by_nai.get(use_id)
            if lu_entry and lu_entry['st'] != 'effective':
                # Не брать partial при наличии 3D-эквивалентного effective
                lu_entry = None
            if not lu_entry:
                # 3D-эквивалентная замена: совпадают team, type, |dz| <= 64u, d2d <= 120u (48px), effective, без дублей в комбо
                st = canon_type(sl.get('sim_nade_type') or sl.get('grenade_type'), side)
                dc = sl.get('destination_callout') or ''
                dest_r = sl.get('destination_sim_radar') or {}
                tx, ty, tz = dest_r.get('x'), dest_r.get('y'), dest_r.get('z', 0)
                cand = []
                for e in kept_lineups:
                    if e['team'] != side or e['type'] != st or e['st'] != 'effective' or e['naiId'] in used_nai_in_combo:
                        continue
                    if tx is not None and ty is not None:
                        d2u = math.hypot((e['to']['x'] - tx) * 2.5, (e['to']['y'] - ty) * 2.5)
                        dzu = abs((e['to'].get('z', 0) or 0) - (tz or 0))
                        if d2u <= 120.0 and dzu <= 64.0:
                            cand.append((0 if e['dest'] == dc else 1, d2u, e['err'], e))
                    elif e['dest'] == dc:
                        cand.append((0, 0.0, e['err'], e))
                cand.sort(key=lambda x: (x[0], x[1], x[2]))
                lu_entry = cand[0][3] if cand else kept_by_nai.get(use_id)
            if not lu_entry:
                missing_slot = True
                continue
            used_nai_in_combo.add(lu_entry['naiId'])
            sq = seq_map.get(sl.get('slot_index')) or {}
            slots_out.append({
                'idx': sl.get('slot_index', len(slots_out)),
                'lid': lu_entry['id'],
                'naiId': lu_entry['naiId'],
                'type': lu_entry['type'],
                'dest': lu_entry['dest'],
                'origin': lu_entry['origin'],
                'from': lu_entry['from'],
                'to': lu_entry['to'],
                'dt': r1(sec_val(sq.get('interval_from_prev_sec')) or sec_val(sl.get('from_previous_seconds'))),
                'clk': r1(sec_val(sq.get('clock_sec')) or sec_val(sl.get('usual_clock_seconds'))),
                'crit': (lu_entry['type'] == 'smoke'),
                'replaced': (lu_entry['naiId'] != orig_id),
            })

        if len(slots_out) < 2:
            combos_rejected[c_status or 'too_few_valid_slots'] = combos_rejected.get(c_status or 'too_few_valid_slots', 0) + 1
            continue

        # Проверка реального 3D-конфликта smoke + molly в одном комбо (Z-цилиндр [sm.z - 24, sm.z + 128])
        has_conflict_3d = False
        smks = [s for s in slots_out if s['type'] == 'smoke']
        fires = [s for s in slots_out if s['type'] in ('molly', 'inc')]
        for sm in smks:
            for fi in fires:
                d2px = math.hypot(sm['to']['x'] - fi['to']['x'], sm['to']['y'] - fi['to']['y'])
                dz_u = (fi['to'].get('z', 0) or 0) - (sm['to'].get('z', 0) or 0)
                if d2px <= 112.0 and (-24.0 <= dz_u <= 128.0):
                    has_conflict_3d = True
                    fi['beforeSmoke'] = True

        tcl = tcl_by_id.get(cid) or {}
        tac_ids = [x['tactic_id'] for x in (tcl.get('tTactics_links') or []) if x.get('score', 0) >= 2][:6]
        setup_ids = [x['ct_setup_id'] for x in (tcl.get('ctSetups_links') or []) if x.get('score', 0) >= 2][:6]

        # Формируем допустимые неполные варианты (>=2 слота, приоритет: smoke -> molly/inc -> he -> flash)
        prio = {'smoke': 0, 'molly': 1, 'inc': 1, 'he': 2, 'flash': 3}
        ordered = sorted(slots_out, key=lambda s: (prio.get(s['type'], 4), s['idx']))
        partial_variants = []
        if len(ordered) >= 3:
            # вариант 2 слота (ключевые смоки / утилита)
            partial_variants.append([s['idx'] for s in ordered[:2]])
            if len(ordered) >= 4:
                partial_variants.append([s['idx'] for s in ordered[:3]])

        combos_out.append({
            'id': cid,
            'team': side,
            'kind': co.get('kind') or 'team',
            'site': infer_site(co),
            'label': co.get('title') or '',
            'tags': co.get('tactical_tags') or [],
            'tier': co.get('min_buy_tier') or 'full',
            'minEx': int(co.get('min_executors') or 1),
            'st': 'complete' if not missing_slot else 'partial_slots',
            'tactics': tac_ids,
            'setups': setup_ids,
            'slots': slots_out,
            'partial': partial_variants,
            'conflict3d': has_conflict_3d,
        })

    # Проверка 100% ссылочной целостности combos -> lineups
    kept_by_id = {e['id']: e for e in kept_lineups}
    assert len(kept_by_id) == len(kept_lineups), "ID collision in kept_lineups"
    for co in combos_out:
        for sl in co['slots']:
            assert sl['naiId'] in kept_by_nai and sl['lid'] in kept_by_id, f"Broken combo slot link {sl['naiId']}"
            assert kept_by_nai[sl['naiId']]['id'] == sl['lid'], f"Mismatched lid vs naiId {sl['lid']}"

    # Сортируем стабильно для воспроизводимости сборки
    kept_lineups.sort(key=lambda x: (x['team'], x['site'], x['type'], x['id']))
    quarantined_out.sort(key=lambda x: (x['team'], x['site'], x['type'], x['id']))
    combos_out.sort(key=lambda x: (x['team'], x['site'], x['id']))

    payload = {
        'schema': 'nades-ai-runtime-v2',
        'map': map_name,
        'sourceSha': src_sha,
        'map3dSha': m3d_sha,
        'flightSha': flight_sha,
        'lineups': kept_lineups,
        'quarantined': quarantined_out,
        'combos': combos_out,
    }
    out_path = os.path.join(map_dir, 'nades_ai_index.json')
    with open(out_path, 'w', encoding='utf-8') as f:
        json.dump(payload, f, ensure_ascii=False, separators=(',', ':'))

    report = {
        'map': map_name,
        'out_path': out_path,
        'size_bytes': os.path.getsize(out_path),
        'lineups_total': total_map_lineups,
        'lineups_kept': len(kept_lineups),
        'lineups_quarantined': len(quarantined_out),
        'lineups_moving': sum(1 for x in kept_lineups if 'runup' in x),
        'lineups_pickup_only': sum(1 for x in kept_lineups if x['pickupOnly']),
        'lineups_rejected': rejected_reasons,
        'combos_total': combos_total,
        'combos_kept': len(combos_out),
        'combos_rejected': combos_rejected,
    }
    rep_path = os.path.join(map_dir, '_nades_ai_export_report.json')
    with open(rep_path, 'w', encoding='utf-8') as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    return report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--nades-dir', default=DEFAULT_NADES_DIR)
    ap.add_argument('--pb-path', default=DEFAULT_PB_PATH)
    ap.add_argument('--quarantine-out', default=DEFAULT_QUARANTINE_PATH)
    ap.add_argument('--maps', nargs='+', default=['mirage', 'ancient'])
    args = ap.parse_args()

    nd = args.nades_dir
    db_path = os.path.join(nd, 'database.normalized.json')
    pb_path = args.pb_path if os.path.exists(args.pb_path) else os.path.join(nd, 'physics_bench_full_final.json')
    cia_path = os.path.join(nd, 'combo_insta_audit_after.json')
    tcl_path = os.path.join(nd, 'tactic_combo_links.json')

    src_sha = sha1_file(db_path)
    db = json.load(open(db_path, encoding='utf-8'))
    pb = json.load(open(pb_path, encoding='utf-8'))
    cia = json.load(open(cia_path, encoding='utf-8'))
    tcl = json.load(open(tcl_path, encoding='utf-8'))

    pb_list = pb['results'] if isinstance(pb['results'], list) else pb['results'].values()
    pb_by_id = {r['id']: r for r in pb_list if isinstance(r, dict) and 'id' in r}
    cia_combo_by_id = {d['id']: d for d in (cia.get('combos', {}).get('details') or []) if isinstance(d, dict) and 'id' in d}

    raw_instas = db.get('instas', {})
    insta_iter = raw_instas.values() if isinstance(raw_instas, dict) else raw_instas
    insta_ids = set()
    for ins in insta_iter:
        if ins.get('lineup_id'):
            insta_ids.add(ins['lineup_id'])

    tcl_by_id = {x['combo_id']: x for x in tcl if isinstance(x, dict) and 'combo_id' in x}

    quarantine_entries = {}
    reports = []
    for m in args.maps:
        reports.append(export_map(m, db, pb_by_id, cia_combo_by_id, insta_ids, tcl_by_id, src_sha, quarantine_entries))

    q_payload = {
        'schema': 'nades-ai-quarantine-v1',
        'pbSource': os.path.relpath(pb_path, REPO_WORK).replace('\\', '/'),
        'summary': {
            'total': len(quarantine_entries),
            'verified': sum(1 for v in quarantine_entries.values() if v['status'] == 'verified'),
            'uncertain': sum(1 for v in quarantine_entries.values() if v['status'] == 'uncertain'),
            'quarantined': sum(1 for v in quarantine_entries.values() if v['status'] == 'quarantined'),
        },
        'entries': quarantine_entries,
    }
    os.makedirs(os.path.dirname(args.quarantine_out), exist_ok=True)
    with open(args.quarantine_out, 'w', encoding='utf-8') as f:
        json.dump(q_payload, f, ensure_ascii=False, indent=2)

    print(json.dumps({'reports': reports, 'quarantine': q_payload['summary']}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
