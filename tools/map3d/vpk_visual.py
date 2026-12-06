#!/usr/bin/env python3
"""Извлечение и пред-оптимизация полной визуальной геометрии CS2 из de_<map>.vpk:
  python tools/map3d/vpk_visual.py --map mirage
  python tools/map3d/vpk_visual.py --map ancient
Пишет:
  data/maps/<map>/world_visual.bin      — компактный бинарный меш (V3D1, чанки, LOD0/LOD1/LOD2, Shadow)
  data/maps/<map>/_visual_report.json  — отчёт о полноте, материалах и оптимизации (игнорируется mapset.py)
Не изменяет физические файлы map3d.json / world_physics.npz.
"""
import argparse, base64, json, os, re, struct, subprocess, sys, tempfile, zlib
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
import vpk, kv3  # noqa

DEFAULT_VPK = {
    'mirage': r'D:\SteamLibrary\steamapps\common\Counter-Strike Global Offensive\game\csgo\maps\de_mirage.vpk',
    'ancient': r'D:\SteamLibrary\steamapps\common\Counter-Strike Global Offensive\game\csgo\maps\de_ancient.vpk',
}

def resource_blocks_ordered(d):
    """Читает ВСЕ блоки ресурса Source 2 с сохранением точного 0-based индекса и списка по типу."""
    fsize, hv, rv, boff, bcnt = struct.unpack_from('<IHHII', d, 0)
    q = 8 + boff
    ordered = []
    by_type = {}
    for _ in range(bcnt):
        t = d[q:q + 4].decode('latin1')
        off, sz = struct.unpack_from('<II', d, q + 4)
        blob = d[q + 4 + off:q + 4 + off + sz]
        ordered.append((t, blob))
        by_type.setdefault(t, []).append(blob)
        q += 12
    return ordered, by_type

def classify_material(mat_name, map_name):
    """Классифицирует реальный .vmat Source 2 -> (matId 0..7 или -1 исключён, category, isRoofMat, isFloorMat, note)."""
    s = (mat_name or '').lower()
    if any(k in s for k in ['materials/tools/', 'toolsnodraw', 'blocklight', 'skybox', 'urban_puddle', '_decal', 'overlay', 'lightbeam', 'godray', 'materials/effects/', 'candle_flame', 'water_cascade']):
        return -1, 'excluded', False, False, 'service_or_decal'

    is_roof_mat = any(k in s for k in ['roof', 'ceiling', 'overhang', 'skylight'])
    is_floor_mat = (not is_roof_mat) and any(k in s for k in ['floor', 'ground', 'tile_int', 'tilefloor', 'carpet', 'stair', 'step', 'cobble', 'asphalt', 'paver', 'stoop'])

    # Точная адаптивная категория геометрии (§4, без ложных совпадений вроде 'fern' в 'de_inferno')
    is_stone_struct = any(k in s for k in ['wall_', '_wall', 'stair', 'trim', 'rock', 'boulder', 'sculpture', 'cliff', 'corner', 'column'])
    if 'individual_bricks' in s or 'individual_rocks' in s or '_rubble' in s:
        cat = 'ancient_bricks'
    elif re.search(r'(^|[/_-])(palm_trunk|trees_barks|banyan_trunk|tree_dead|dead_branches|root)', s):
        cat = 'trunks'
    elif not is_stone_struct and re.search(r'(^|[/_-])(foliage|fern|tropical|leaves|yucca|underbrush|mall_trees_branches|urban_trees_branches|flower_[a-z]|ivy|grass|tree_cards)', s):
        cat = 'foliage_cards'
    elif any(k in s for k in ['tarp', 'hanging_cloth', 'awning', 'clothing_pile']):
        cat = 'cloth_thin'
    elif any(k in s for k in ['stair', 'step', 'rungs']):
        cat = 'stairs'
    elif any(k in s for k in ['crate', 'pallet', 'plank', 'plywood', 'scaffolding', 'hut', 'bench', 'cabinet', 'door', 'woodfloor', 'wood_ver', 'wood_ext', 'wood_int', 'sawhorse', 'mkt_table', 'furnitur']):
        cat = 'crates_wood'
    elif any(k in s for k in ['garbage', 'claypot', 'pottery', 'tire', 'barrel', 'boulder', 'rock', 'sculpture', 'relief', 'dome', 'arch', 'mkt_container', 'basket']):
        cat = 'bags_smooth'
    elif any(k in s for k in ['trashclusters', 'food_used', 'debris', 'electric_cables', 'wall_wires', 'telephone_pole', 'hardwareitems', 'cash_register', 'microwave', 'grocerystore', 'gasmeters', 'bucket', 'paint_roller', 'hazard_ribbons', 'lamp', 'dish', 'light00', 'ceiling_light', 'prison_objects']):
        cat = 'deco_clutter'
    elif any(k in s for k in ['fence', 'gate', 'rail', 'ladder', 'pipejack', 'artillery', 'cannon', 'bomb_tanks', 'wire', 'cable', 'electrical', 'vent', 'pipe', 'airconditioner', 'truck', 'bus', 'apc', 'carz', 'market_dolly']):
        cat = 'metal_thin'
    elif map_name == 'ancient' and any(k in s for k in ['wall_stone', 'aztec_wall', '_trims', '_corners', 'decotrim', 'surface_deco', 'curb']):
        cat = 'ruins_stone'
    else:
        cat = 'flat_arch'

    if map_name == 'mirage':
        if cat == 'trunks':
            return 3, cat, is_roof_mat, is_floor_mat, 'known'
        if cat == 'foliage_cards' or re.search(r'(^|[/_-])(foliage|tree|palm|bush|flower|grass|ivy|moss|plant|branch)', s):
            return 6, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['tarp', 'awning', 'hanging_cloth', 'plaster_blue', 'blue', 'glass', 'window_a', 'shutters']):
            return 5, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['wood', 'plank', 'pallet', 'crate', 'scaffolding', 'door', 'furniture', 'bench', 'hut', 'basket', 'plywood', 'wagon', 'cart_wheel', 'mkt_table', 'sawhorse']):
            return 3, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['metal', 'fence', 'gate', 'bomb_tanks', 'lamp', 'dish', 'artillery', 'cannon', 'bus', 'apc', 'carz', 'electrical', 'wire', 'cable', 'street', 'trash', 'ladder', 'rail', 'barrel', 'pipe', 'vent', 'airconditioner', 'telephone_pole', 'computer', 'light00', 'ceiling_light', 'van1', 'van2', 'truck', 'camera', 'cash_register', 'microwave', 'gasmeters', 'powerbox', 'prison_switchbox', 'hardwareitems', 'grocerystorechiller', 'market_dolly', 'mkt_container', 'prison_objects', 'light_orange', 'paint_roller', 'hazard_ribbons', 'garbage', 'food_used', 'debris']):
            return 4, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['ground', 'floor', 'road', 'asphalt', 'blacktop', 'dirt', 'sand', 'paver', 'tile', 'carpet', 'sidewalk', 'cobble', 'concrete_floor', 'concrete_ext', 'stoop002']):
            return 1, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['curb', 'stair', 'step', 'trim', 'arch', 'rock', 'boulder', 'stone', 'ledge', 'towertop', 'overhang', 'cinderblock', 'chimney', 'claypot', 'rungs']):
            return 2, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['dark', 'interior', 'roof', 'shutter', 'tire', 'plastic_table', 'black_simple', 'light_shop']):
            return 7, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['plaster', 'stucco', 'wall', 'dust', 'concrete', 'mirage', 'brick', 'prodwll']):
            return 0, cat, is_roof_mat, is_floor_mat, 'known'
        return 0, cat, is_roof_mat, is_floor_mat, 'unknown_neutral'
    else:  # ancient
        if cat == 'trunks':
            return 3, cat, is_roof_mat, is_floor_mat, 'known'
        if cat == 'foliage_cards' or (not is_stone_struct and re.search(r'(^|[/_-])(foliage|fern|tropical|leaves|yucca|underbrush|vine|moss|grass|ivy)', s)):
            return 6, cat, is_roof_mat, is_floor_mat, 'known'
        # На Ancient grey-plasterblue — это каменные стены/тримы, а не синий брезент! Синий цвет — только ткани/брезент
        if any(k in s for k in ['tarp', 'cloth']) and not is_stone_struct and 'signs' not in s:
            return 5, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['wood', 'scaffolding', 'formwork', 'ceiling', 'plank', 'crate', 'pallet', 'banyan_trunk', 'root', 'bridge']):
            return 3, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['metal', 'lantern', 'lamp', 'archaelogy_tools', 'fence', 'gate', 'barrel', 'bucket', 'jobsite', 'truck0', 'pipejack']):
            return 4, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['blend_ground', 'ground', 'floor', 'mud', 'dirt', 'paver', 'sand', 'gravel', 'water_shallow']):
            return 1, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['stair', 'step', 'trim', 'decotrim', 'corner', 'edge', 'sculpture', 'stelle', 'rock', 'boulder', 'arch', 'curb', 'pottery', 'signs', 'relief', 'column']):
            return 2, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['dark', 'interior', 'roof', 'black_simple', 'trucktires']):
            return 7, cat, is_roof_mat, is_floor_mat, 'known'
        if any(k in s for k in ['wall', 'plaster', 'brick', 'stone', 'ancient', 'reflectivity']):
            return 0, cat, is_roof_mat, is_floor_mat, 'known'
        return 0, cat, is_roof_mat, is_floor_mat, 'unknown_neutral'

def build_top_floor_grid(map3d_json):
    """Строит float32 сетку W x W максимальных высот проходимого пола в единицах сцены (wz * 0.4)."""
    W = int(map3d_json['W'])
    fl = map3d_json['floors']
    n = np.frombuffer(zlib.decompress(base64.b64decode(fl['n'])), dtype=np.uint8)
    z = np.frombuffer(zlib.decompress(base64.b64decode(fl['z'])), dtype=np.int16)
    knd = np.frombuffer(zlib.decompress(base64.b64decode(fl['kind'])), dtype=np.uint8)
    top_z = np.full(W * W, -1e6, dtype=np.float32)
    cursor = 0
    for c in range(W * W):
        cnt = int(n[c])
        best = -1e9
        for q in range(cursor, cursor + cnt):
            if knd[q] in (1, 2):  # пешком или прыжком
                zv = float(z[q]) * 0.4
                if zv > best:
                    best = zv
        if best > -1e8:
            top_z[c] = best
        cursor += cnt
    return W, top_z

def process_map(map_name, vpk_path):
    print(f'Processing {map_name} from {vpk_path}...')
    m3_path = os.path.join(ROOT, 'data', 'maps', map_name, 'map3d.json')
    m3 = json.load(open(m3_path, encoding='utf-8'))
    X0, Y0 = float(m3['pos_x']), float(m3['pos_y'])
    W, top_z = build_top_floor_grid(m3)

    files, read = vpk.open_vpk(vpk_path)
    wnod = kv3.parse(kv3.resource_blocks(read(f'maps/de_{map_name}/worldnodes/n0.vwnod_c'))['DATA'])

    tmp_dir = tempfile.mkdtemp(prefix=f'vpkvis_{map_name}_')
    raw_bin_path = os.path.join(tmp_dir, 'raw.bin')
    floor_path = os.path.join(tmp_dir, 'floors.bin')
    top_z.tofile(floor_path)

    raw_chunks = []
    raw_off = 0
    models_meta = {}
    instances = []

    audit = {
        'map': map_name,
        'vpkPath': vpk_path,
        'sceneObjectsTotal': len(wnod.get('m_sceneObjects', [])),
        'sceneObjectsOverlaySkipped': 0,
        'sceneObjectsExternalMissing': [],
        'aggObjectsTotal': len(wnod.get('m_aggregateSceneObjects', [])),
        'aggMeshesTotal': 0,
        'aggMeshesLodSkipped': 0,
        'excludedServiceTris': 0,
        'unknownMaterials': {},
        'knownMaterialsCount': 0,
    }
    known_mats_set = set()

    def ensure_model(rm_c):
        if rm_c in models_meta:
            return True
        if rm_c not in files:
            return False
        ordered, by_type = resource_blocks_ordered(read(rm_c))
        if 'CTRL' not in by_type or 'MDAT' not in by_type:
            return False
        ctrl = kv3.parse(by_type['CTRL'][0])
        mdat = kv3.parse(by_type['MDAT'][0])
        ems = ctrl.get('embedded_meshes', [])
        if not ems:
            return False
        em = ems[0]

        nonlocal raw_off
        vbs = []
        for vb in em.get('m_vertexBuffers', []):
            bidx = vb['m_nBlockIndex']
            blob = ordered[bidx][1]
            vbs.append({
                'off': raw_off, 'len': len(blob),
                'count': int(vb['m_nElementCount']),
                'stride': int(vb['m_nElementSizeInBytes']),
                'comp': bool(vb.get('m_bMeshoptCompressed', False)),
            })
            raw_chunks.append(blob)
            raw_off += len(blob)

        ibs = []
        for ib in em.get('m_indexBuffers', []):
            bidx = ib['m_nBlockIndex']
            blob = ordered[bidx][1]
            ibs.append({
                'off': raw_off, 'len': len(blob),
                'count': int(ib['m_nElementCount']),
                'stride': int(ib['m_nElementSizeInBytes']),
                'comp': bool(ib.get('m_bMeshoptCompressed', False)),
            })
            raw_chunks.append(blob)
            raw_off += len(blob)

        dcs = []
        so_list = mdat.get('m_sceneObjects', [])
        raw_dcs = so_list[0].get('m_drawCalls', []) if so_list else []
        for dc in raw_dcs:
            mat = dc.get('m_material', '')
            mat_id, cat, is_roof_mat, is_floor_mat, status = classify_material(mat, map_name)
            idx_cnt = int(dc.get('m_nIndexCount', 0))
            if status == 'service_or_decal':
                audit['excludedServiceTris'] += idx_cnt // 3
            elif status == 'unknown_neutral':
                audit['unknownMaterials'][mat] = audit['unknownMaterials'].get(mat, 0) + idx_cnt // 3
            else:
                known_mats_set.add(mat)

            vb_ref = (dc.get('m_vertexBuffers') or [{}])[0].get('m_hBuffer', 0)
            ib_ref = (dc.get('m_indexBuffer') or {}).get('m_hBuffer', 0)
            dcs.append({
                'excluded': mat_id < 0,
                'matId': max(0, mat_id),
                'cat': cat,
                'isRoofMat': is_roof_mat,
                'isFloorMat': is_floor_mat,
                'vbIdx': int(vb_ref),
                'ibIdx': int(ib_ref),
                'baseVertex': int(dc.get('m_nBaseVertex', 0)),
                'startIndex': int(dc.get('m_nStartIndex', 0)),
                'indexCount': idx_cnt,
            })

        models_meta[rm_c] = {'vbs': vbs, 'ibs': ibs, 'drawCalls': dcs}
        return True

    # 1. m_sceneObjects
    for o in wnod.get('m_sceneObjects', []):
        if o.get('m_nObjectTypeFlags') == 'OBJECT_TYPE_OVERLAY':
            audit['sceneObjectsOverlaySkipped'] += 1
            continue
        rm = o.get('m_renderableModel', '')
        rm_c = rm if rm.endswith('_c') else rm + '_c'
        if not ensure_model(rm_c):
            audit['sceneObjectsExternalMissing'].append(rm)
            continue
        xform = o.get('m_vTransform')
        is_ident = xform == [[1.0, 0.0, 0.0, 0.0], [0.0, 1.0, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0]]
        instances.append({'model': rm_c, 'dcIdx': None, 'xform': None if is_ident else xform})

    # 2. m_aggregateSceneObjects
    for a in wnod.get('m_aggregateSceneObjects', []):
        rm = a.get('m_renderableModel', '')
        rm_c = rm if rm.endswith('_c') else rm + '_c'
        if not ensure_model(rm_c):
            continue
        ft = a.get('m_fragmentTransforms') or []
        ams = a.get('m_aggregateMeshes', [])
        audit['aggMeshesTotal'] += len(ams)
        ft_idx = 0
        for am in ams:
            has_t = bool(am.get('m_bHasTransform', False))
            xf = ft[ft_idx] if (has_t and ft_idx < len(ft)) else None
            if has_t:
                ft_idx += 1
            if am.get('m_nLODGroupMask', 0) not in (0, 1):
                audit['aggMeshesLodSkipped'] += 1
                continue
            dci = int(am.get('m_nDrawCallIndex', 0))
            xf_mat = None
            if xf is not None:
                xf_mat = [xf[0:4], xf[4:8], xf[8:12]]
            instances.append({'model': rm_c, 'dcIdx': dci, 'xform': xf_mat})

    audit['knownMaterialsCount'] = len(known_mats_set)
    audit['modelsLoadedCount'] = len(models_meta)

    with open(raw_bin_path, 'wb') as f:
        for b in raw_chunks:
            f.write(b)

    out_bin_path = os.path.join(ROOT, 'data', 'maps', map_name, 'world_visual.bin')
    out_rep_path = os.path.join(ROOT, 'data', 'maps', map_name, '_visual_report.json')
    job_path = os.path.join(tmp_dir, 'job.json')
    with open(job_path, 'w', encoding='utf-8') as f:
        json.dump({
            'mapName': map_name,
            'X0': X0, 'Y0': Y0,
            'rawBinPath': raw_bin_path,
            'outBinPath': out_bin_path,
            'outReportPath': out_rep_path,
            'floorGrid': {'W': W, 'path': floor_path},
            'models': models_meta,
            'instances': instances,
            'auditSummary': audit,
        }, f)

    worker = os.path.join(HERE, 'vpk_visual_worker.js')
    subprocess.check_call(['node', worker, job_path])

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--map', required=True, choices=['mirage', 'ancient'])
    ap.add_argument('--vpk', default=None)
    args = ap.parse_args()
    process_map(args.map, args.vpk or DEFAULT_VPK[args.map])
