#!/usr/bin/env python3
"""Map Finishing Layer v1.0 — генератор визуального завершения 3D-карт (world_finish.bin, V3F1).

Разделение слоёв (без изменения оригинального world_visual.bin и физики map3d.json):
  layerId = 1 (walls) : Visual Completion — закрытые торцы и обратные стены зданий, срезные кромки края
  layerId = 2 (roofs) : Visual Completion — восстановленные крыши по точному контуру (isRoof = 1)
  layerId = 3 (env)   : Decorative Environment — восстановленный из VPK skybox (Ancient) и внешнее окружение
  layerId = 4 (base)  : Contoured Map Plinth — контурное основание карты и контактная опора края

Запуск:
  python tools/map3d/visual_completion.py --map mirage
  python tools/map3d/visual_completion.py --map ancient
"""
import argparse, base64, json, math, os, struct, subprocess, sys, tempfile, zlib
from collections import deque
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
sys.path.insert(0, HERE)
import vpk, kv3, vpk_visual  # noqa

DEFAULT_VPK = vpk_visual.DEFAULT_VPK

# Общая сетка анализа (шаг 4 ед. сцены = 10 ед. CS2; охват [-640 .. +2960] вмещает и внешний skybox)
G0 = -640.0
GS = 4.0
GN = 900

# Чанкование V3F1: 512u-чанки (~35-55 draw calls вместо 200+) с охватом [-768 .. +3328]
CHUNK_SIZE = 512.0
CHUNK_ORG = -768.0
CHUNK_GRID = 8
POS_SCALE = 0.0625
ORG_XZ = 1024.0

# Профили архитектурных стилей карт (§5, §6, §7, §15)
STYLE_PROFILES = {
    'urban_flat': {
        'close_u_cells': 28,       # до 112 ед. сцены (280 CS2 ед.) для открытых П-зданий (вкл. CT Spawn край)
        'single_back_cells': 9,    # глубина тыльной коробки односторонней стены (~36 ед. сцены)
        'min_comp_cells': 10,      # отсечение мелкого шума (<160 кв. ед. сцены)
        'min_wall_h_above_gnd': 24.0,
        'tier_step': 24.0,
        'roof_inset': 2.0,
        'parapet_h': 2.0,          # итого парапет <= crest_y (не завышает силуэт VPK!)
        'cornice_h': 2.0,
        'base_dilate_coarse': 2,   # 16 ед. сцены вокруг контура
        'base_thick': 20.0,
        'wall_mat': 0,             # #DEC39B (Mirage)
        'roof_mat': 1,             # #D1B997
        'cornice_mat': 2,          # #E1C5A0
        'parapet_mat': 3,          # #C5AE8E
        'trim_mat': 4,             # #A99177
        'base_top_mat': 5,         # #C2AA89
        'base_side_mat': 6,        # #AD9675
    },
    'ancient_ruins': {
        'close_u_cells': 16,       # аккуратное закрытие каменных стен без перекрытия открытых руин
        'single_back_cells': 6,    # глубина каменных бастионов (~24 ед. сцены)
        'min_comp_cells': 12,
        'min_wall_h_above_gnd': 32.0,
        'tier_step': 28.0,
        'roof_inset': 2.0,
        'parapet_h': 0.0,          # плоские/ступенчатые каменные перекрытия без городского парапета
        'cornice_h': 2.5,
        'base_dilate_coarse': 2,
        'base_thick': 24.0,
        'wall_mat': 0,             # #B9B49E
        'roof_mat': 1,             # #C5C0A9
        'cornice_mat': 3,          # #8A8E7C
        'parapet_mat': 2,          # #A49F89
        'trim_mat': 4,             # #767A68
        'base_top_mat': 5,         # #7D826E
        'base_side_mat': 6,        # #656A58
    },
    'industrial': {
        'close_u_cells': 24,
        'single_back_cells': 8,
        'min_comp_cells': 10,
        'min_wall_h_above_gnd': 26.0,
        'tier_step': 24.0,
        'roof_inset': 1.5,
        'parapet_h': 1.5,
        'cornice_h': 2.0,
        'base_dilate_coarse': 2,
        'base_thick': 20.0,
        'wall_mat': 0, 'roof_mat': 1, 'cornice_mat': 2, 'parapet_mat': 3,
        'trim_mat': 4, 'base_top_mat': 5, 'base_side_mat': 6,
    },
}

MAP_DEFAULTS = {
    'mirage': {'style': 'urban_flat', 'recover_skybox': False},
    'ancient': {'style': 'ancient_ruins', 'recover_skybox': True},
    'nuke': {'style': 'industrial', 'recover_skybox': True},
    'inferno': {'style': 'urban_flat', 'recover_skybox': True},
    'anubis': {'style': 'ancient_ruins', 'recover_skybox': True},
    'cache': {'style': 'industrial', 'recover_skybox': True},
    'dust2': {'style': 'urban_flat', 'recover_skybox': True},
}


def q16(v):
    n = int(round(v / POS_SCALE))
    return -32767 if n < -32767 else (32767 if n > 32767 else n)


def dilate(mask, r=1):
    out = mask.copy()
    for _ in range(r):
        m = out.copy()
        out[1:] |= m[:-1]
        out[:-1] |= m[1:]
        out[:, 1:] |= m[:, :-1]
        out[:, :-1] |= m[:, 1:]
    return out


def erode(mask, r=1):
    out = mask.copy()
    for _ in range(r):
        m = out.copy()
        out[1:] &= m[:-1]
        out[:-1] &= m[1:]
        out[:, 1:] &= m[:, :-1]
        out[:, :-1] &= m[:, 1:]
        out[0, :] = False; out[-1, :] = False; out[:, 0] = False; out[:, -1] = False
    return out


def flood_exterior(barrier):
    h, w = barrier.shape
    ext = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        if not barrier[0, x]:
            ext[0, x] = True; q.append((0, x))
        if not barrier[h - 1, x]:
            ext[h - 1, x] = True; q.append((h - 1, x))
    for z in range(1, h - 1):
        if not barrier[z, 0]:
            ext[z, 0] = True; q.append((z, 0))
        if not barrier[z, w - 1]:
            ext[z, w - 1] = True; q.append((z, w - 1))
    while q:
        z, x = q.popleft()
        if z > 0 and not ext[z - 1, x] and not barrier[z - 1, x]:
            ext[z - 1, x] = True; q.append((z - 1, x))
        if z + 1 < h and not ext[z + 1, x] and not barrier[z + 1, x]:
            ext[z + 1, x] = True; q.append((z + 1, x))
        if x > 0 and not ext[z, x - 1] and not barrier[z, x - 1]:
            ext[z, x - 1] = True; q.append((z, x - 1))
        if x + 1 < w and not ext[z, x + 1] and not barrier[z, x + 1]:
            ext[z, x + 1] = True; q.append((z, x + 1))
    return ext


def filter_small_components(mask, min_cells):
    """Удаляет изолированные мелкие островки < min_cells (BFS 4-связность)."""
    h, w = mask.shape
    vis = np.zeros((h, w), dtype=bool)
    out = np.zeros((h, w), dtype=bool)
    zs, xs = np.where(mask)
    for sz, sx in zip(zs.tolist(), xs.tolist()):
        if vis[sz, sx]:
            continue
        comp = [(sz, sx)]
        vis[sz, sx] = True
        qh = 0
        while qh < len(comp):
            cz, cx = comp[qh]; qh += 1
            for nz, nx in ((cz - 1, cx), (cz + 1, cx), (cz, cx - 1), (cz, cx + 1)):
                if 0 <= nz < h and 0 <= nx < w and mask[nz, nx] and not vis[nz, nx]:
                    vis[nz, nx] = True
                    comp.append((nz, nx))
        if len(comp) >= min_cells:
            for cz, cx in comp:
                out[cz, cx] = True
    return out


def close_u_pockets(wall_mask, wall_y, play_guard, max_cells):
    """Закрывает открытые П/Г-образные строительные карманы (<= max_cells) между стенами схожей высоты."""
    h, w = wall_mask.shape
    out = np.zeros((h, w), dtype=bool)
    for axis in (0, 1):
        wm = wall_mask if axis == 1 else wall_mask.T
        wy = wall_y if axis == 1 else wall_y.T
        pg = play_guard if axis == 1 else play_guard.T
        res = np.zeros_like(wm)
        for r in range(h if axis == 1 else w):
            xs = np.where(wm[r])[0]
            if len(xs) < 2:
                continue
            for i in range(len(xs) - 1):
                x0, x1 = int(xs[i]), int(xs[i + 1])
                gap = x1 - x0 - 1
                if 1 <= gap <= max_cells:
                    if not pg[r, x0 + 1:x1].any():
                        if abs(float(wy[r, x0]) - float(wy[r, x1])) <= 32.0:
                            res[r, x0 + 1:x1] = True
        out |= (res if axis == 1 else res.T)
    return out


def extract_skybox_from_vpk(map_name, vpk_path, X0, Y0):
    """Извлекает исключённую внешнюю skybox-геометрию из исходного VPK (например, храмы и скалы Ancient)."""
    if not vpk_path or not os.path.exists(vpk_path):
        return []
    files, read = vpk.open_vpk(vpk_path)
    wnod = kv3.parse(kv3.resource_blocks(read(f'maps/de_{map_name}/worldnodes/n0.vwnod_c'))['DATA'])

    tmp_dir = tempfile.mkdtemp(prefix=f'vpksky_{map_name}_')
    raw_chunks = []
    raw_off = 0
    models_meta = {}
    instances = []

    def ensure_sky_model(rm_c):
        if rm_c in models_meta:
            return len(models_meta[rm_c]['drawCalls']) > 0
        if rm_c not in files:
            return False
        ordered, bt = vpk_visual.resource_blocks_ordered(read(rm_c))
        if 'CTRL' not in bt or 'MDAT' not in bt:
            return False
        ctrl = kv3.parse(bt['CTRL'][0])
        mdat = kv3.parse(bt['MDAT'][0])
        ems = ctrl.get('embedded_meshes', [])
        if not ems:
            models_meta[rm_c] = {'vbs': [], 'ibs': [], 'drawCalls': []}
            return False
        em = ems[0]
        so_list = mdat.get('m_sceneObjects', [])
        raw_dcs = so_list[0].get('m_drawCalls', []) if so_list else []
        dcs = []
        has_sky = False
        for dc in raw_dcs:
            mat = dc.get('m_material', '')
            if 'skybox' not in mat.lower():
                dcs.append(None)
                continue
            has_sky = True
            s = mat.lower()
            is_fol = any(k in s for k in ['tree_cards', 'underbrush', 'foliage'])
            mat_id = 7 if is_fol else (6 if any(k in s for k in ['rockwall', 'moss', 'cliff', 'blend']) else 2)
            vb_ref = (dc.get('m_vertexBuffers') or [{}])[0].get('m_hBuffer', 0)
            ib_ref = (dc.get('m_indexBuffer') or {}).get('m_hBuffer', 0)
            dcs.append({
                'matId': mat_id,
                'isFoliage': is_fol,
                'ratio': 0.22 if 'bldg' in s else 0.18,
                'vbIdx': int(vb_ref),
                'ibIdx': int(ib_ref),
                'baseVertex': int(dc.get('m_nBaseVertex', 0)),
                'startIndex': int(dc.get('m_nStartIndex', 0)),
                'indexCount': int(dc.get('m_nIndexCount', 0)),
            })
        if not has_sky:
            models_meta[rm_c] = {'vbs': [], 'ibs': [], 'drawCalls': []}
            return False
        nonlocal raw_off
        vbs = []
        for vb in em.get('m_vertexBuffers', []):
            blob = ordered[vb['m_nBlockIndex']][1]
            vbs.append({'off': raw_off, 'len': len(blob), 'count': int(vb['m_nElementCount']), 'stride': int(vb['m_nElementSizeInBytes']), 'comp': bool(vb.get('m_bMeshoptCompressed', False))})
            raw_chunks.append(blob); raw_off += len(blob)
        ibs = []
        for ib in em.get('m_indexBuffers', []):
            blob = ordered[ib['m_nBlockIndex']][1]
            ibs.append({'off': raw_off, 'len': len(blob), 'count': int(ib['m_nElementCount']), 'stride': int(ib['m_nElementSizeInBytes']), 'comp': bool(ib.get('m_bMeshoptCompressed', False))})
            raw_chunks.append(blob); raw_off += len(blob)
        models_meta[rm_c] = {'vbs': vbs, 'ibs': ibs, 'drawCalls': dcs}
        return True

    for a in wnod.get('m_aggregateSceneObjects', []):
        rm = a.get('m_renderableModel', '')
        if 'skybox' not in rm.lower():
            continue
        rm_c = rm if rm.endswith('_c') else rm + '_c'
        if not ensure_sky_model(rm_c):
            continue
        ft = a.get('m_fragmentTransforms') or []
        ft_i = 0
        for am in a.get('m_aggregateMeshes', []):
            has_t = bool(am.get('m_bHasTransform', False))
            xf = ft[ft_i] if (has_t and ft_i < len(ft)) else None
            if has_t:
                ft_i += 1
            if am.get('m_nLODGroupMask', 0) not in (0, 1):
                continue
            dci = int(am.get('m_nDrawCallIndex', 0))
            xf_mat = [xf[0:4], xf[4:8], xf[8:12]] if xf is not None else None
            instances.append({'model': rm_c, 'dcIdx': dci, 'xform': xf_mat})

    if not instances:
        return []

    raw_bin_path = os.path.join(tmp_dir, 'skyraw.bin')
    job_path = os.path.join(tmp_dir, 'skyjob.json')
    out_json_path = os.path.join(tmp_dir, 'skyout.json')
    with open(raw_bin_path, 'wb') as f:
        for b in raw_chunks:
            f.write(b)
    with open(job_path, 'w', encoding='utf-8') as f:
        json.dump({'X0': X0, 'Y0': Y0, 'rawBinPath': raw_bin_path, 'outJsonPath': out_json_path,
                   'models': models_meta, 'instances': instances}, f)
    subprocess.check_call(['node', os.path.join(HERE, 'vpk_skybox_extract.js'), job_path])
    data = json.load(open(out_json_path, encoding='utf-8'))
    return data.get('meshes', [])


def greedy_rectangles(mask):
    """Разбирает бинарную 2D-маску на неперекрывающиеся максимальные прямоугольники (без диагональных артефактов)."""
    h, w = mask.shape
    rem = mask.copy()
    rects = []
    for z in range(h):
        x = 0
        while x < w:
            if not rem[z, x]:
                x += 1
                continue
            x1 = x + 1
            while x1 < w and rem[z, x1]:
                x1 += 1
            z1 = z + 1
            while z1 < h and rem[z1, x:x1].all():
                z1 += 1
            rem[z:z1, x:x1] = False
            rects.append((x, z, x1, z1))
            x = x1
    return rects


def merge_wall_runs(edges):
    """Объединяет смежные коллинеарные отрезки вертикальных стен с одинаковой высотой и материалом."""
    # edge tuple: (axis, fixed_coord, sign, start_c, end_c, y0, y1, matId, layerId, flags)
    buckets = {}
    for axis, fc, sign, c0, c1, y0, y1, mat_id, lid, flg in edges:
        key = (axis, fc, sign, round(y0, 2), round(y1, 2), mat_id, lid, flg)
        buckets.setdefault(key, []).append((c0, c1))
    merged = []
    for (axis, fc, sign, y0, y1, mat_id, lid, flg), spans in buckets.items():
        spans.sort()
        cur0, cur1 = spans[0]
        for a, b in spans[1:]:
            if abs(a - cur1) < 1e-4:
                cur1 = b
            else:
                merged.append((axis, fc, sign, cur0, cur1, y0, y1, mat_id, lid, flg))
                cur0, cur1 = a, b
        merged.append((axis, fc, sign, cur0, cur1, y0, y1, mat_id, lid, flg))
    return merged


def rasterize_visual_grid(vis_bin_path, play_g):
    """Быстрая векторизованная растеризация LOD0 треугольников world_visual.bin на 4u-сетку."""
    buf = open(vis_bin_path, 'rb').read()
    magic, ver, nChunks, d0, d1, d2, dS, nV, nI, ox, oz, sc = struct.unpack_from('<IHHIIIIIIfff', buf, 0)
    drawOff = 44 + nChunks * 40
    vertOff = drawOff + (d0 + d1 + d2 + dS) * 16
    idxOff = vertOff + nV * 12
    rawV = np.frombuffer(buf, dtype=np.uint8, offset=vertOff, count=nV * 12).reshape((nV, 12))
    pos = rawV[:, :6].view(np.int16).reshape((nV, 3)).astype(np.float32) * sc
    pos[:, 0] += ox; pos[:, 2] += oz
    idx_u16 = np.frombuffer(buf, dtype=np.uint16, offset=idxOff, count=nI)

    up_y = np.full((GN, GN), -1e9, dtype=np.float32)
    up_min_y = np.full((GN, GN), 1e9, dtype=np.float32)
    roof_vis_y = np.full((GN, GN), -1e9, dtype=np.float32)
    wall_y = np.full((GN, GN), -1e9, dtype=np.float32)
    vis_min_y = np.full((GN, GN), 1e9, dtype=np.float32)

    # Собираем все непрозрачные негородские-лиственные треугольники пачкой
    up_tris = []
    roof_tris = []
    wall_tris = []
    all_pts = []

    for c in range(nChunks):
        o0, c0 = struct.unpack_from('<HH', buf, 44 + c * 40 + 24)
        for d in range(c0):
            fi, ci, bv, matId, flg, _ = struct.unpack_from('<IIIBBH', buf, drawOff + (o0 + d) * 16)
            if flg & 2:
                continue  # пропускаем декоративную растительность
            tri_i = idx_u16[fi:fi + ci].astype(np.int32) + bv
            pts = pos[tri_i].reshape((-1, 3, 3))
            v0, v1, v2 = pts[:, 0], pts[:, 1], pts[:, 2]
            cr = np.cross(v1 - v0, v2 - v0)
            ny = np.abs(cr[:, 1]) / (np.linalg.norm(cr, axis=1) + 1e-8)
            all_pts.append(pts)
            um = ny > 0.60
            if um.any():
                pu = pts[um]
                up_tris.append(pu)
                if flg & 1:
                    roof_tris.append(pu)
            if matId in (0, 2, 3, 7):
                tmax = pts[:, :, 1].max(axis=1)
                tmin = pts[:, :, 1].min(axis=1)
                wm = (ny < 0.38) & ((tmax - tmin) >= 10.0)
                if wm.any():
                    wall_tris.append(pts[wm])

    def splat_triangles_area(tri_chunks, target_max, target_min=None):
        if not tri_chunks:
            return
        pts = np.concatenate(tri_chunks, axis=0)
        v0, v1, v2 = pts[:, 0], pts[:, 1], pts[:, 2]
        tmax = pts[:, :, 1].max(axis=1)
        tmin = pts[:, :, 1].min(axis=1)
        # 1) Быстрый барицентрический сплит для мелких треугольников
        bw = (pts[:, :, 0].max(axis=1) - pts[:, :, 0].min(axis=1)) / GS
        bz = (pts[:, :, 2].max(axis=1) - pts[:, :, 2].min(axis=1)) / GS
        sz = np.maximum(bw, bz)

        small = sz <= 3.0
        if small.any():
            ps = pts[small]; tsmax = tmax[small]; tsmin = tmin[small]
            # 7 равномерных точек
            w_list = [(1,0,0), (0,1,0), (0,0,1), (0.5,0.5,0), (0,0.5,0.5), (0.5,0,0.5), (0.333,0.333,0.334)]
            sx = np.concatenate([ps[:,0,0]*a + ps[:,1,0]*b + ps[:,2,0]*c for a,b,c in w_list])
            szp = np.concatenate([ps[:,0,2]*a + ps[:,1,2]*b + ps[:,2,2]*c for a,b,c in w_list])
            gx = np.clip(((sx - G0) / GS).astype(np.int32), 0, GN - 1)
            gz = np.clip(((szp - G0) / GS).astype(np.int32), 0, GN - 1)
            np.maximum.at(target_max, (gz, gx), np.tile(tsmax, 7))
            if target_min is not None:
                np.minimum.at(target_min, (gz, gx), np.tile(tsmin, 7))

        # 2) Точная построчная растеризация для крупных/длинных полигонов
        big = np.where(~small)[0]
        for idx in big.tolist():
            p = pts[idx]; ymx = float(tmax[idx]); ymn = float(tmin[idx])
            x0, z0 = float(p[0,0]), float(p[0,2])
            x1, z1 = float(p[1,0]), float(p[1,2])
            x2, z2 = float(p[2,0]), float(p[2,2])
            ix0 = max(0, int(math.floor((min(x0, x1, x2) - G0) / GS)))
            ix1 = min(GN - 1, int(math.floor((max(x0, x1, x2) - G0) / GS)))
            iz0 = max(0, int(math.floor((min(z0, z1, z2) - G0) / GS)))
            iz1 = min(GN - 1, int(math.floor((max(z0, z1, z2) - G0) / GS)))
            den = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2)
            if abs(den) < 1e-4 or (ix1 - ix0) * (iz1 - iz0) > 120000:
                continue
            invd = 1.0 / den
            gxs = np.arange(ix0, ix1 + 1)
            px = G0 + (gxs + 0.5) * GS
            for gz in range(iz0, iz1 + 1):
                pz = G0 + (gz + 0.5) * GS
                w0 = ((z1 - z2) * (px - x2) + (x2 - x1) * (pz - z2)) * invd
                w1 = ((z2 - z0) * (px - x2) + (x0 - x2) * (pz - z2)) * invd
                w2 = 1.0 - w0 - w1
                ok = (w0 >= -0.15) & (w1 >= -0.15) & (w2 >= -0.15)
                if ok.any():
                    cols = gxs[ok]
                    np.maximum(target_max[gz, cols], ymx, out=target_max[gz, cols])
                    if target_min is not None:
                        np.minimum(target_min[gz, cols], ymn, out=target_min[gz, cols])

    splat_triangles_area(all_pts, np.full((GN, GN), -1e9, dtype=np.float32), vis_min_y)
    splat_triangles_area(up_tris, up_y, up_min_y)
    splat_triangles_area(roof_tris, roof_vis_y)

    # Плотная растеризация рёбер вертикальных стен
    if wall_tris:
        pw = np.concatenate(wall_tris, axis=0)
        tmax = pw[:, :, 1].max(axis=1)
        for k in range(3):
            a = pw[:, k, :]; b = pw[:, (k + 1) % 3, :]
            lens = np.hypot(b[:, 0] - a[:, 0], b[:, 2] - a[:, 2])
            mx_steps = min(64, max(2, int(np.percentile(lens, 99) / 1.8)))
            ts = np.linspace(0.0, 1.0, mx_steps, dtype=np.float32)
            sx = a[:, 0:1] + (b[:, 0:1] - a[:, 0:1]) * ts[None, :]
            sz = a[:, 2:3] + (b[:, 2:3] - a[:, 2:3]) * ts[None, :]
            gx = np.clip(((sx - G0) / GS).astype(np.int32), 0, GN - 1)
            gz = np.clip(((sz - G0) / GS).astype(np.int32), 0, GN - 1)
            np.maximum.at(wall_y, (gz.ravel(), gx.ravel()), np.repeat(tmax, mx_steps))

    return up_y, up_min_y, roof_vis_y, wall_y, vis_min_y


def build_finishing_for_map(map_name, vpk_path=None):
    print(f'[visual_completion] Строю Map Finishing Layer для {map_name}...')
    dflt = MAP_DEFAULTS.get(map_name, {'style': 'urban_flat', 'recover_skybox': False})
    cfg_path = os.path.join(ROOT, 'data', 'maps', map_name, 'finish_cfg.json')
    cfg = dict(STYLE_PROFILES[dflt['style']])
    recover_sky = dflt['recover_skybox']
    if os.path.exists(cfg_path):
        ov = json.load(open(cfg_path, encoding='utf-8'))
        if 'style' in ov and ov['style'] in STYLE_PROFILES:
            cfg = dict(STYLE_PROFILES[ov['style']])
        cfg.update({k: v for k, v in ov.items() if k != 'style'})
        recover_sky = ov.get('recover_skybox', recover_sky)

    m3_path = os.path.join(ROOT, 'data', 'maps', map_name, 'map3d.json')
    m3 = json.load(open(m3_path, encoding='utf-8'))
    X0, Y0 = float(m3['pos_x']), float(m3['pos_y'])
    W = int(m3['W'])
    fl = m3['floors']
    n = np.frombuffer(zlib.decompress(base64.b64decode(fl['n'])), dtype=np.uint8).reshape((W, W))
    z_arr = np.frombuffer(zlib.decompress(base64.b64decode(fl['z'])), dtype=np.int16)
    knd = np.frombuffer(zlib.decompress(base64.b64decode(fl['kind'])), dtype=np.uint8)
    play_min_raw = float(z_arr[knd > 0].min()) * 0.4

    # Игровая зона на сетке G
    play_g = np.zeros((GN, GN), dtype=bool)
    off_i = int((0.0 - G0) / GS)  # 160
    play_g[off_i:off_i + 512, off_i:off_i + 512] = (n.reshape((512, 2, 512, 2)).max(axis=(1, 3))) > 0
    play_guard = dilate(play_g, 1)

    vis_path = os.path.join(ROOT, 'data', 'maps', map_name, 'world_visual.bin')
    up_y, up_min_y, roof_vis_y, wall_y, vis_min_y = rasterize_visual_grid(vis_path, play_g)

    wmask = wall_y > -1e8
    play_band = dilate(play_g, 56)  # 224 ед. сцены от игровой зоны (включая дальние фасадные стены CT/T)
    bldg_walls = wmask & play_band
    has_orig_roof = roof_vis_y > -1e8
    barrier = bldg_walls | play_g | has_orig_roof
    exterior = flood_exterior(barrier)

    # Базовая отметка земли вокруг строений
    valid_up = up_y > -1e8
    med_gnd_y = float(np.percentile(up_y[valid_up], 15)) if valid_up.any() else play_min_raw
    edge_gnd = up_y.copy()
    edge_gnd[~valid_up] = med_gnd_y
    # Сглаженная земля без высоких крыш
    gnd_ref = np.where((up_y > -1e8) & (~has_orig_roof), up_min_y, med_gnd_y)
    gnd_ref = np.minimum(gnd_ref, play_min_raw + 60.0)

    # 1) Закрытые полые ядра зданий (enclosed ~play_guard без достаточной высоты перекрытия)
    enclosed = (~exterior) & (~play_guard)
    # 2) Открытые П/Г-образные строительные карманы по краям карты
    u_closed = close_u_pockets(bldg_walls, wall_y, play_guard, cfg['close_u_cells']) & (~play_guard)
    # 3) Односторонние краевые фасады vs отдельно стоящие тонкие декоративные стены
    outer_single = np.zeros((GN, GN), dtype=bool)
    if cfg.get('single_back_cells', 0) > 0:
        tall_outer = bldg_walls & dilate(exterior, 2) & (wall_y > gnd_ref + cfg['min_wall_h_above_gnd'])
        # Стены рядом с игровой зоной или у замкнутых объёмов достраиваются в корпус здания;
        # дальние одинокие стены двора утолщаются аккуратно (2 ячейки = 8 ед.), чтобы не раздуваться в кубы.
        near_facade = tall_outer & dilate(play_guard | enclosed | u_closed, 4)
        far_freestanding = tall_outer & (~near_facade)
        outer_single = (dilate(near_facade, cfg['single_back_cells']) | dilate(far_freestanding, 2)) & exterior & (~play_guard) & play_band

    raw_bldg = (enclosed | u_closed | outer_single)
    # Оцениваем локальную высоту гребня стен (crest_y) диффузией по маске здания + соседних стен
    crest = np.where(has_orig_roof, roof_vis_y, np.where(bldg_walls, wall_y, -1e9))
    diff_mask = raw_bldg | bldg_walls | has_orig_roof
    for _ in range(28):
        nxt = crest.copy()
        for dz, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sh = np.roll(np.roll(crest, dz, axis=0), dx, axis=1)
            sm = np.roll(np.roll(diff_mask, dz, axis=0), dx, axis=1)
            take = diff_mask & sm & (sh > -1e8) & (nxt < -1e8)
            nxt = np.where(take, sh, nxt)
        crest = nxt

    # Сглаживаем высоту по связным зданиям и квантуем в широкие архитектурные плато (без контурных ступенек)
    t_step = float(cfg.get('tier_step', 24.0))
    sm_c = crest.copy()
    sm_v = (crest > -1e8) & raw_bldg
    for _ in range(18):
        acc = np.zeros_like(sm_c)
        cnt = np.zeros((GN, GN), dtype=np.float32)
        for dz in (-1, 0, 1):
            for dx in (-1, 0, 1):
                sv = np.roll(np.roll(sm_v, dz, axis=0), dx, axis=1)
                scv = np.roll(np.roll(sm_c, dz, axis=0), dx, axis=1)
                m = sv & sm_v
                acc[m] += scv[m]
                cnt[m] += 1.0
        upd = sm_v & (cnt > 0)
        sm_c[upd] = acc[upd] / cnt[upd]
    crest = np.where(sm_v, np.round(sm_c / t_step) * t_step, crest)

    # Нужна крыша, если (1) сверху вообще нет up_y, или (2) up_y ниже гребня стены > 20 ед.
    need_roof = raw_bldg & (crest > gnd_ref + 20.0) & ((~valid_up) | (up_y < crest - 20.0))
    need_roof = filter_small_components(erode(dilate(need_roof, 1), 1) | (need_roof & dilate(enclosed, 1)), cfg['min_comp_cells'])
    need_roof &= (~play_guard)

    # Убираем мелкие диагональные выемки (1 ячейка) за пределами play_guard и квантуем уровни по плато
    need_roof = (need_roof | (erode(dilate(need_roof, 1), 1) & (~play_guard))) & (~play_guard)
    H_b = np.where(need_roof, np.round(crest / t_step) * t_step, -1e9).astype(np.float32)
    # Объединяем мелкие подъярусы (< 48 ячеек) с доминирующим соседним уровнем внутри здания
    for lv_arr in sorted(set(float(v) for v in np.unique(H_b[need_roof]))):
        sub = need_roof & (H_b == lv_arr)
        kept = filter_small_components(sub, 48)
        drop = sub & (~kept)
        if drop.any():
            for _ in range(8):
                for dz, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
                    sh = np.roll(np.roll(H_b, dz, axis=0), dx, axis=1)
                    take = drop & (sh > -1e8) & (sh != lv_arr)
                    H_b = np.where(take, sh, H_b)
                    drop &= (~take)

    # ---------- Укрупнённая 8u-сетка для чистых малополигональных корпусов, крыш, обрывов и основания ----------
    coarse = 2  # 8u ячейки (20 ед. CS2) — убирает диагональную пилу и удерживает бюджет <15k/25k
    CGN = GN // coarse  # 450
    CGS = GS * coarse   # 8.0 ед.
    play_c = play_g.reshape((CGN, coarse, CGN, coarse)).any(axis=(1, 3))
    play_guard_c = play_guard.reshape((CGN, coarse, CGN, coarse)).any(axis=(1, 3))
    wall_c = bldg_walls.reshape((CGN, coarse, CGN, coarse)).any(axis=(1, 3))
    roof_vis_c = has_orig_roof.reshape((CGN, coarse, CGN, coarse)).any(axis=(1, 3))
    roof_vis_yc = roof_vis_y.reshape((CGN, coarse, CGN, coarse)).max(axis=(1, 3))

    # Здания на 8u-сетке (никогда не пересекают play_c!)
    roof_mask_c = need_roof.reshape((CGN, coarse, CGN, coarse)).any(axis=(1, 3)) & (~play_c)
    roof_mask_c = filter_small_components(erode(dilate(roof_mask_c, 1), 1) | roof_mask_c, max(3, cfg['min_comp_cells'] // 3)) & (~play_c)
    H_c = np.where(need_roof, H_b, -1e9).reshape((CGN, coarse, CGN, coarse)).max(axis=(1, 3))
    H_c = np.where(roof_mask_c, np.round(np.maximum(H_c, med_gnd_y + 24.0) / t_step) * t_step, -1e9).astype(np.float32)

    # Внешний связанный ландшафт (вкл. дальние скалы Ancient и дворики Mirage)
    near_play_4 = dilate(play_guard, 56)
    outer_terrain = (~play_guard) & (~need_roof) & valid_up & (up_y > -1e8) & near_play_4
    outer_terrain = filter_small_components(outer_terrain, 24)
    arch_c = outer_terrain.reshape((CGN, coarse, CGN, coarse)).any(axis=(1, 3))
    base_seed = filter_small_components(play_c | roof_mask_c | arch_c | wall_c, 20)
    # Морфологическое замыкание + заполнение внутренних дыр (чтобы под картой не было просветов)
    base_mask_c = dilate(base_seed, cfg['base_dilate_coarse'])
    base_mask_c = erode(dilate(base_mask_c, 2), 2)
    ext_base = flood_exterior(base_mask_c)
    base_mask_c = ~ext_base
    # Безопасная верхняя отметка основания: строго ниже минимального игрового пола минимум на 6 ед.!
    plinth_top_y = round(min(play_min_raw - 6.0, float(np.percentile(vis_min_y[vis_min_y < 1e8], 1)) - 2.0) / 2.0) * 2.0
    plinth_bot_y = plinth_top_y - cfg['base_thick']

    # ---------- Генерация геометрии (в мировых единицах сцены!) ----------
    tris = []

    def add_quad(p0, p1, p2, p3, mat_id, lid, flg):
        tris.append((p0, p1, p2, mat_id, lid, flg))
        tris.append((p0, p2, p3, mat_id, lid, flg))

    # A) Восстановленные крыши по уровням высоты H_c (greedy rectangles на 8u-сетке -> минимум треугольников!)
    levels = sorted(set(float(v) for v in np.unique(H_c[roof_mask_c])))
    roof_inset = cfg['roof_inset']
    parapet_h = cfg['parapet_h']

    for lv in levels:
        lmask = roof_mask_c & (H_c == lv)
        rects = greedy_rectangles(lmask)
        y_top = lv - roof_inset
        for x0, z0, x1, z1 in rects:
            wx0, wz0 = G0 + x0 * CGS, G0 + z0 * CGS
            wx1, wz1 = G0 + x1 * CGS, G0 + z1 * CGS
            add_quad(
                (wx0, y_top, wz0), (wx0, y_top, wz1), (wx1, y_top, wz1), (wx1, y_top, wz0),
                cfg['roof_mat'], 2, 1 | 4
            )

    # B) Внешние обратные стены и парапеты зданий (8u-сетка, merged runs)
    wall_edges = []
    INSET = 0.6
    zs_n, xs_n = np.where(roof_mask_c)
    for z, x in zip(zs_n.tolist(), xs_n.tolist()):
        h_cur = float(H_c[z, x])
        y_top_w = h_cur - roof_inset
        x0, z0 = G0 + x * CGS, G0 + z * CGS
        x1, z1 = x0 + CGS, z0 + CGS

        for dz, dx, axis, fc, sign, s0, s1 in (
            (-1, 0, 'z', z0 + INSET, -1, x0, x1),
            ( 1, 0, 'z', z1 - INSET,  1, x0, x1),
            ( 0,-1, 'x', x0 + INSET, -1, z0, z1),
            ( 0, 1, 'x', x1 - INSET,  1, z0, z1),
        ):
            nz, nx = z + dz, x + dx
            if 0 <= nz < CGN and 0 <= nx < CGN:
                if play_c[nz, nx] and wall_c[z, x]:
                    continue
                h_nb = float(H_c[nz, nx]) if roof_mask_c[nz, nx] else -1e9
                if h_nb >= h_cur - 0.5:
                    continue
                if roof_vis_c[nz, nx] and roof_vis_yc[nz, nx] >= h_cur - 4.0:
                    continue
                y_bot_w = max(plinth_top_y - 2.0, h_nb - roof_inset - 1.0) if h_nb > -1e8 else (plinth_top_y - 2.0)
            else:
                y_bot_w = plinth_top_y - 2.0

            if y_top_w > y_bot_w + 1.0:
                wall_edges.append((axis, fc, sign, s0, s1, y_bot_w, y_top_w, cfg['wall_mat'], 1, 4))
                if parapet_h > 0 and (not (0 <= nz < CGN and 0 <= nx < CGN and roof_mask_c[nz, nx])):
                    wall_edges.append((axis, fc, sign, s0, s1, y_top_w, y_top_w + parapet_h, cfg['parapet_mat'], 2, 1 | 4))

    # C) Закрытие всех обрывов грунта, лестниц спавна и внешних скал по краю карты (на 8u-сетке)
    land_src = np.where((outer_terrain | play_guard) & valid_up, up_y,
                        np.where(play_guard, play_min_raw,
                                 np.where(bldg_walls & dilate(play_guard, 56), wall_y, -1e9)))
    land_c_y = land_src.reshape((CGN, coarse, CGN, coarse)).max(axis=(1, 3))
    land_mask_c = (play_c | arch_c | roof_mask_c | wall_c) & (land_c_y > -1e8)
    land_mask_c = erode(dilate(land_mask_c, 1), 1) | land_mask_c
    ext_land_c = flood_exterior(land_mask_c)
    land_yt_c = np.where(land_mask_c, np.floor(land_c_y / 24.0) * 24.0, -1e9)
    zl_e, xl_e = np.where(land_mask_c & (land_yt_c > plinth_top_y + 8.0))
    for z, x in zip(zl_e.tolist(), xl_e.tolist()):
        yt = float(land_yt_c[z, x])
        x0, z0 = G0 + x * CGS, G0 + z * CGS
        x1, z1 = x0 + CGS, z0 + CGS
        for dz, dx, axis, fc, sign, s0, s1 in (
            (-1, 0, 'z', z0, -1, x0, x1),
            ( 1, 0, 'z', z1,  1, x0, x1),
            ( 0,-1, 'x', x0, -1, z0, z1),
            ( 0, 1, 'x', x1,  1, z0, z1),
        ):
            nz, nx = z + dz, x + dx
            if 0 <= nz < CGN and 0 <= nx < CGN:
                if ext_land_c[nz, nx]:
                    yb = plinth_top_y - 1.5
                elif (not play_c[nz, nx]) and (not roof_mask_c[nz, nx]) and (not roof_mask_c[z, x]) and land_yt_c[nz, nx] > -1e8 and land_yt_c[nz, nx] < yt - 40.0:
                    yb = max(plinth_top_y - 1.5, float(land_yt_c[nz, nx]) - 4.0)
                else:
                    continue
            else:
                yb = plinth_top_y - 1.5
            wall_edges.append((axis, fc, sign, s0, s1, yb, yt, cfg['base_side_mat'], 1, 4))

    merged_edges = merge_wall_runs(wall_edges)
    for axis, fc, sign, c0, c1, y0, y1, mat_id, lid, flg in merged_edges:
        if axis == 'z':
            # Вдоль X (c0..c1), фиксированный Z=fc, нормаль (0, 0, sign)
            if sign < 0:
                add_quad((c1, y0, fc), (c0, y0, fc), (c0, y1, fc), (c1, y1, fc), mat_id, lid, flg)
            else:
                add_quad((c0, y0, fc), (c1, y0, fc), (c1, y1, fc), (c0, y1, fc), mat_id, lid, flg)
        else:
            # Вдоль Z (c0..c1), фиксированный X=fc, нормаль (sign, 0, 0)
            if sign < 0:
                add_quad((fc, y0, c0), (fc, y0, c1), (fc, y1, c1), (fc, y1, c0), mat_id, lid, flg)
            else:
                add_quad((fc, y0, c1), (fc, y0, c0), (fc, y1, c0), (fc, y1, c1), mat_id, lid, flg)

    # D) Контурное основание карты (layerId = 4, greedy rectangles + периметр основания)
    base_rects = greedy_rectangles(base_mask_c)
    for x0, z0, x1, z1 in base_rects:
        wx0, wz0 = G0 + x0 * CGS, G0 + z0 * CGS
        wx1, wz1 = G0 + x1 * CGS, G0 + z1 * CGS
        # Верх основания (+Y) — нижняя грань не видна при ограниченном сверху обзоре, убираем лишний овердроу
        add_quad((wx0, plinth_top_y, wz0), (wx0, plinth_top_y, wz1), (wx1, plinth_top_y, wz1), (wx1, plinth_top_y, wz0),
                 cfg['base_top_mat'], 4, 0)

    base_edges = []
    zb_n, xb_n = np.where(base_mask_c)
    for z, x in zip(zb_n.tolist(), xb_n.tolist()):
        x0, z0 = G0 + x * CGS, G0 + z * CGS
        x1, z1 = x0 + CGS, z0 + CGS
        for dz, dx, axis, fc, sign, s0, s1 in (
            (-1, 0, 'z', z0, -1, x0, x1),
            ( 1, 0, 'z', z1,  1, x0, x1),
            ( 0,-1, 'x', x0, -1, z0, z1),
            ( 0, 1, 'x', x1,  1, z0, z1),
        ):
            nz, nx = z + dz, x + dx
            if 0 <= nz < CGN and 0 <= nx < CGN and base_mask_c[nz, nx]:
                continue
            base_edges.append((axis, fc, sign, s0, s1, plinth_bot_y, plinth_top_y, cfg['base_side_mat'], 4, 0))
    for axis, fc, sign, c0, c1, y0, y1, mat_id, lid, flg in merge_wall_runs(base_edges):
        if axis == 'z':
            if sign < 0:
                add_quad((c1, y0, fc), (c0, y0, fc), (c0, y1, fc), (c1, y1, fc), mat_id, lid, flg)
            else:
                add_quad((c0, y0, fc), (c1, y0, fc), (c1, y1, fc), (c0, y1, fc), mat_id, lid, flg)
        else:
            if sign < 0:
                add_quad((fc, y0, c0), (fc, y0, c1), (fc, y1, c1), (fc, y1, c0), mat_id, lid, flg)
            else:
                add_quad((fc, y0, c1), (fc, y0, c0), (fc, y1, c0), (fc, y1, c1), mat_id, lid, flg)

    # E) Восстановленный VPK skybox (layerId = 3 Decorative Environment) — для Ancient и будущих карт
    sky_meshes = []
    if recover_sky:
        vp = vpk_path or DEFAULT_VPK.get(map_name)
        sky_meshes = extract_skybox_from_vpk(map_name, vp, X0, Y0)
        for sm in sky_meshes:
            mid = int(sm['matId'])
            fl = 2 if sm.get('isFoliage') else 4  # foliage bit 1 | povHide bit 2
            for t in sm['tris']:
                tris.append(((t[0], t[1], t[2]), (t[3], t[4], t[5]), (t[6], t[7], t[8]), mid, 3, fl))

    # ---------- Верификация качества и упаковка по чанкам в V3F1 ----------
    chunk_buckets = {}
    deg_skipped = 0
    layer_counts = {1: 0, 2: 0, 3: 0, 4: 0}
    max_aspect = 0.0

    for p0, p1, p2, mat_id, lid, flg in tris:
        ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
        vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        a2 = nx * nx + ny * ny + nz * nz
        if not math.isfinite(a2) or a2 < 1e-4:
            deg_skipped += 1
            continue
        inv_l = 1.0 / math.sqrt(a2)
        fnx, fny, fnz = nx * inv_l, ny * inv_l, nz * inv_l
        # Проверяем вытянутость (отношение макс. ребра к мин. высоте)
        e0 = math.hypot(ux, uy, uz)
        e1 = math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2])
        e2 = math.hypot(vx, vy, vz)
        mx_e = max(e0, e1, e2)
        h_min = math.sqrt(a2) / max(1e-6, mx_e)
        if h_min > 1e-4:
            asp = mx_e / h_min
            if asp > max_aspect:
                max_aspect = asp

        cx = (p0[0] + p1[0] + p2[0]) / 3.0
        cz = (p0[2] + p1[2] + p2[2]) / 3.0
        ci = max(0, min(CHUNK_GRID - 1, int(math.floor((cx - CHUNK_ORG) / CHUNK_SIZE))))
        cj = max(0, min(CHUNK_GRID - 1, int(math.floor((cz - CHUNK_ORG) / CHUNK_SIZE))))
        cidx = cj * CHUNK_GRID + ci
        chunk_buckets.setdefault(cidx, []).append((p0, p1, p2, fnx, fny, fnz, mat_id, lid, flg))
        layer_counts[lid] = layer_counts.get(lid, 0) + 1

    packed_chunks = []
    total_verts = 0
    total_indices = 0
    total_draws0 = 0
    total_drawsS = 0
    global_box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]

    for cidx in sorted(chunk_buckets.keys()):
        ctris = chunk_buckets[cidx]
        verts = []
        vmap = {}
        draw_map0 = {}
        draw_mapS = {}
        mnX = mnY = mnZ = 1e9
        mxX = mxY = mxZ = -1e9

        def get_v(pt, fnx, fny, fnz, mat_id, flg):
            qp = (q16(pt[0] - ORG_XZ), q16(pt[1]), q16(pt[2] - ORG_XZ))
            # Квантуем нормаль как int8[-127..127], жёсткая привязка к грани исключает искажения
            qnx = max(-127, min(127, int(round(fnx * 127))))
            qny = max(-127, min(127, int(round(fny * 127))))
            qnz = max(-127, min(127, int(round(fnz * 127))))
            key = (qp[0], qp[1], qp[2], qnx, qny, qnz, mat_id, flg)
            vid = vmap.get(key)
            if vid is not None:
                return vid
            vid = len(verts)
            vmap[key] = vid
            verts.append((qp[0], qp[1], qp[2], qnx, qny, qnz, mat_id, flg))
            sx = qp[0] * POS_SCALE + ORG_XZ; sy = qp[1] * POS_SCALE; sz = qp[2] * POS_SCALE + ORG_XZ
            nonlocal mnX, mnY, mnZ, mxX, mxY, mxZ
            if sx < mnX: mnX = sx
            if sy < mnY: mnY = sy
            if sz < mnZ: mnZ = sz
            if sx > mxX: mxX = sx
            if sy > mxY: mxY = sy
            if sz > mxZ: mxZ = sz
            return vid

        for p0, p1, p2, fnx, fny, fnz, mat_id, lid, flg in ctris:
            if len(verts) > 65000:
                raise RuntimeError(f'Uint16 overflow risk in finish chunk {cidx}')
            i0 = get_v(p0, fnx, fny, fnz, mat_id, flg)
            i1 = get_v(p1, fnx, fny, fnz, mat_id, flg)
            i2 = get_v(p2, fnx, fny, fnz, mat_id, flg)
            dk = (lid, flg)
            dm = draw_map0.get(dk)
            if dm is None:
                dm = {'lid': lid, 'flg': flg, 'idx': []}
                draw_map0[dk] = dm
            dm['idx'].extend((i0, i1, i2))
            # Shadow pass: включаем стены/крыши/основание (не дальнее внешнее окружение env=3)
            if lid in (1, 2, 4):
                sdm = draw_mapS.get(dk)
                if sdm is None:
                    sdm = {'lid': lid, 'flg': flg, 'idx': []}
                    draw_mapS[dk] = sdm
                sdm['idx'].extend((i0, i1, i2))

        d0 = sorted(draw_map0.values(), key=lambda x: (x['lid'], x['flg']))
        dS = sorted(draw_mapS.values(), key=lambda x: (x['lid'], x['flg']))
        total_draws0 += len(d0)
        total_drawsS += len(dS)
        base_v = total_verts
        total_verts += len(verts)
        total_indices += sum(len(d['idx']) for d in d0) + sum(len(d['idx']) for d in dS)
        packed_chunks.append({'aabb': [mnX, mnY, mnZ, mxX, mxY, mxZ], 'verts': verts, 'd0': d0, 'dS': dS, 'baseV': base_v})
        for k in range(3):
            if [mnX, mnY, mnZ][k] < global_box[k]: global_box[k] = [mnX, mnY, mnZ][k]
            if [mxX, mxY, mxZ][k] > global_box[3 + k]: global_box[3 + k] = [mxX, mxY, mxZ][k]

    # Запись V3F1 (.bin): Magic = 0x31463356 ("V3F1"), совместимая структура чанков/вершин с V3D1
    HDR, CHK, DRW, VTB = 44, 40, 16, 12
    total_draws = total_draws0 + total_drawsS
    out = bytearray(HDR + len(packed_chunks) * CHK + total_draws * DRW + total_verts * VTB + total_indices * 2)
    struct.pack_into('<IHHIIIIIIfff', out, 0, 0x31463356, 1, len(packed_chunks),
                     total_draws0, 0, 0, total_drawsS, total_verts, total_indices,
                     ORG_XZ, ORG_XZ, POS_SCALE)

    p = HDR
    draws_list = []
    idx_cur = 0
    for ch in packed_chunks:
        struct.pack_into('<ffffff', out, p, *ch['aabb']); p += 24
        o0 = len(draws_list); c0 = len(ch['d0'])
        for d in ch['d0']:
            draws_list.append((idx_cur, len(d['idx']), ch['baseV'], d['lid'], d['flg'], d['idx']))
            idx_cur += len(d['idx'])
        oS = len(draws_list); cS = len(ch['dS'])
        for d in ch['dS']:
            draws_list.append((idx_cur, len(d['idx']), ch['baseV'], d['lid'], d['flg'], d['idx']))
            idx_cur += len(d['idx'])
        struct.pack_into('<HHHHHHHH', out, p, o0, c0, 0, 0, 0, 0, oS, cS)
        p += 16

    for fi, ci, bv, lid, flg, _ in draws_list:
        struct.pack_into('<IIIBBBB', out, p, fi, ci, bv, 0, flg, lid, 0)
        p += 16

    for ch in packed_chunks:
        for px, py, pz, qnx, qny, qnz, mid, flg in ch['verts']:
            struct.pack_into('<hhhbbbBBB', out, p, px, py, pz, qnx, qny, qnz, mid, flg, 0)
            p += 12

    for _, _, _, _, _, arr in draws_list:
        for ix in arr:
            struct.pack_into('<H', out, p, ix)
            p += 2

    out_bin = os.path.join(ROOT, 'data', 'maps', map_name, 'world_finish.bin')
    open(out_bin, 'wb').write(out)

    # Проверка пересечения с игровой зоной
    play_overlap = int((need_roof & play_g).sum())
    vis_size = os.path.getsize(vis_path)
    fin_size = len(out)
    rep = {
        'map': map_name,
        'style': dflt['style'],
        'format': 'V3F1',
        'provenance': {
            'buildings_and_roofs': 'computed_from_visual_and_play_contour',
            'plinth_base': 'computed_outer_contour_plinth',
            'environment': 'vpk_recovered_skybox' if sky_meshes else 'none',
            'skybox_meshes_recovered': len(sky_meshes),
        },
        'trisTotal': sum(layer_counts.values()),
        'trisByLayer': {
            'walls': layer_counts.get(1, 0),
            'roofs': layer_counts.get(2, 0),
            'env': layer_counts.get(3, 0),
            'base': layer_counts.get(4, 0),
        },
        'verts': total_verts,
        'chunks': len(packed_chunks),
        'drawsMain': total_draws0,
        'drawsShadow': total_drawsS,
        'degenerateSkipped': deg_skipped,
        'playableOverlapCells': play_overlap,
        'plinthBoundsY': [plinth_bot_y, plinth_top_y],
        'globalBounds': [round(x, 2) for x in global_box],
        'visualBytes': vis_size,
        'finishBytes': fin_size,
        'sizeOverheadPct': round(fin_size / max(1, vis_size) * 100.0, 2),
    }
    out_rep = os.path.join(ROOT, 'data', 'maps', map_name, '_finish_report.json')
    open(out_rep, 'w', encoding='utf-8').write(json.dumps(rep, indent=2, ensure_ascii=False))
    print(f'[visual_completion] Готово {map_name}: tris={rep["trisTotal"]} '
          f'(walls={layer_counts[1]}, roofs={layer_counts[2]}, env={layer_counts[3]}, base={layer_counts[4]}), '
          f'dc={total_draws0}, size={fin_size/1024:.1f} KB (+{rep["sizeOverheadPct"]}%), overlapPlay={play_overlap}')
    return rep


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--map', required=True, choices=list(MAP_DEFAULTS.keys()))
    ap.add_argument('--vpk', default=None)
    args = ap.parse_args()
    build_finishing_for_map(args.map, args.vpk)
