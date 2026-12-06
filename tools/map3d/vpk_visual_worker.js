/**
 * Адаптивный Node/WASM конвейер (vpk_visual.py -> world_visual.bin V3D1):
 * - Раздельная пообъектная сварка нормалей (без искажения плоских стен и слипания разных объектов)
 * - Контролируемое упрощение без simplifySloppy на LOD0 (сохранение досок, навесов, ступеней и стен)
 * - Замена alpha-карточек листвы (foliage_cards) на Low-Poly геометрические прокси крон/пальм/кустов
 * - Преобразование high-poly individual_bricks Ancient в чистые Low-Poly каменные блоки
 * - Группировка draw calls чанка по (flags) с сохранением frustum culling и LOD0/1/2 (~1–3 dc/чанк)
 */
'use strict';

const fs = require('fs');

const moptPath = process.env.MESHOPT_PATH || 'meshoptimizer';
const { MeshoptDecoder, MeshoptSimplifier } = require(moptPath);

const CHUNK_SIZE = 256;
const CHUNK_ORIGIN = -384;
const CHUNK_GRID = 12;
const ORIGIN_XZ = 1024.0;
const POS_SCALE = 0.0625;

function qCoord(v) { return Math.round(v / POS_SCALE); }
function clampI16(n) { return n < -32767 ? -32767 : n > 32767 ? 32767 : n; }
function clampI8(n) { return n < -127 ? -127 : n > 127 ? 127 : n; }

function toScene(wx, wy, wz, X0, Y0) {
  return [(wx - X0) * 0.4, wz * 0.4, (Y0 - wy) * 0.4];
}

function matDet3(m) {
  if (!m) return 1;
  return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
       - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
       + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
}

function applyMat3x4(x, y, z, m) {
  if (!m) return [x, y, z];
  return [
    m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3],
    m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3],
    m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3],
  ];
}

function buildFloorLookup(floorGrid) {
  const { W, topZ } = floorGrid;
  const at = (rx, ry) => {
    const ix = Math.floor(rx / 2), iy = Math.floor(ry / 2);
    if (ix < 0 || iy < 0 || ix >= W || iy >= W) return -1e6;
    return topZ[iy * W + ix];
  };
  const fn = (rx, ry) => at(rx, ry);
  fn.belowTri = (t, maxFloorY) => {
    const cx = (t[0] + t[3] + t[6]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
    const pts = [[t[0], t[2]], [t[3], t[5]], [t[6], t[8]], [cx, cz], [cx - 6, cz], [cx + 6, cz], [cx, cz - 6], [cx, cz + 6]];
    let minF = 1e9, found = false;
    for (let k = 0; k < pts.length; k++) {
      const f = at(pts[k][0], pts[k][1]);
      if (f > -1e5 && f < maxFloorY && f < minF) { minF = f; found = true; }
    }
    return found ? minF : -1e6;
  };
  return fn;
}

// Канонический ключ треугольника с сохранением направления обхода (не удаляет обратную сторону ткани!)
function cyclicTriKey(a, b, c) {
  if (a <= b && a <= c) return `${a}|${b}|${c}`;
  if (b <= a && b <= c) return `${b}|${c}|${a}`;
  return `${c}|${a}|${b}`;
}

function buildLowPolyBoxTris(mnX, mnY, mnZ, mxX, mxY, mxZ) {
  const v = [
    [mnX, mnY, mnZ], [mxX, mnY, mnZ], [mxX, mxY, mnZ], [mnX, mxY, mnZ],
    [mnX, mnY, mxZ], [mxX, mnY, mxZ], [mxX, mxY, mxZ], [mnX, mxY, mxZ],
  ];
  const q = [
    [0, 3, 2, 1], [4, 5, 6, 7],
    [0, 1, 5, 4], [2, 3, 7, 6],
    [1, 2, 6, 5], [3, 0, 4, 7],
  ];
  const out = [];
  for (const [a, b, c, d] of q) {
    out.push([...v[a], ...v[b], ...v[c]]);
    out.push([...v[a], ...v[c], ...v[d]]);
  }
  return out;
}

/** Превращает кластер отдельных каменных кирпичей Ancient в аккуратные Low-Poly каменные блоки */
function compressBrickComponents(tris) {
  if (!tris.length) return [];
  const n = tris.length;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };

  const vertOwner = new Map();
  for (let i = 0; i < n; i++) {
    const t = tris[i];
    for (let k = 0; k < 3; k++) {
      const pk = `${Math.round(t[k * 3] * 8)},${Math.round(t[k * 3 + 1] * 8)},${Math.round(t[k * 3 + 2] * 8)}`;
      const prev = vertOwner.get(pk);
      if (prev === undefined) vertOwner.set(pk, i);
      else union(prev, i);
    }
  }

  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let g = groups.get(r);
    if (!g) { g = []; groups.set(r, g); }
    g.push(tris[i]);
  }

  const out = [];
  for (const g of groups.values()) {
    let mnX = 1e9, mnY = 1e9, mnZ = 1e9, mxX = -1e9, mxY = -1e9, mxZ = -1e9;
    for (const t of g) {
      for (let k = 0; k < 3; k++) {
        const x = t[k * 3], y = t[k * 3 + 1], z = t[k * 3 + 2];
        if (x < mnX) mnX = x; if (y < mnY) mnY = y; if (z < mnZ) mnZ = z;
        if (x > mxX) mxX = x; if (y > mxY) mxY = y; if (z > mxZ) mxZ = z;
      }
    }
    const sx = mxX - mnX, sy = mxY - mnY, sz = mxZ - mnZ;
    // Отсекаем мелкие декоративные кирпичики/щебень (< 5.5 px = ~14u), крупные отдельные блоки упрощаем до 12-три бокса
    if (Math.max(sx, sy, sz) < 5.5) continue;
    if (g.length >= 6 && Math.max(sx, sy, sz) < 60) {
      out.push(...buildLowPolyBoxTris(mnX, mnY, mnZ, mxX, mxY, mxZ));
    } else {
      out.push(...g);
    }
  }
  return out;
}

/** Превращает alpha-карточки листвы (branches/fern/tree_cards) в чистые Low-Poly прокси крон/пальм/кустов */
function buildFoliageProxyTris(tris, mapName) {
  if (!tris.length) return [];
  const n = tris.length;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };

  // Группируем карточки листвы в пространственные кроны (шаг сетки 6 px = 15 units)
  const cellMap = new Map();
  for (let i = 0; i < n; i++) {
    const t = tris[i];
    const cx = (t[0] + t[3] + t[6]) / 3;
    const cy = (t[1] + t[4] + t[7]) / 3;
    const cz = (t[2] + t[5] + t[8]) / 3;
    const gx = Math.round(cx / 10), gy = Math.round(cy / 10), gz = Math.round(cz / 10);
    let root = null;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const prev = cellMap.get(`${gx + dx},${gy + dy},${gz + dz}`);
      if (prev !== undefined) {
        if (root === null) root = prev;
        else union(root, prev);
      }
    }
    if (root === null) root = i;
    else union(root, i);
    const key = `${gx},${gy},${gz}`;
    if (!cellMap.has(key)) cellMap.set(key, i);
  }

  const clusters = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let cl = clusters.get(r);
    if (!cl) { cl = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9, 0]; clusters.set(r, cl); }
    const t = tris[i];
    for (let k = 0; k < 3; k++) {
      const x = t[k * 3], y = t[k * 3 + 1], z = t[k * 3 + 2];
      if (x < cl[0]) cl[0] = x; if (y < cl[1]) cl[1] = y; if (z < cl[2]) cl[2] = z;
      if (x > cl[3]) cl[3] = x; if (y > cl[4]) cl[4] = y; if (z > cl[5]) cl[5] = z;
    }
    cl[6]++;
  }

  const out = [];
  const pushTri = (a, b, c) => out.push([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]]);

  for (const [mnX, mnY, mnZ, mxX, mxY, mxZ] of clusters.values()) {
    const sx = mxX - mnX, sy = mxY - mnY, sz = mxZ - mnZ;
    const cx = (mnX + mxX) * 0.5, cy = (mnY + mxY) * 0.5, cz = (mnZ + mxZ) * 0.5;
    const radXZ = Math.max(sx, sz) * 0.5;
    if (radXZ < 1.2 && sy < 1.2) continue;

    // Если высокая широкая крона на Mirage (пальма) -> генерируем 7 плавных свисающих Low-Poly листьев пальмы
    if (mapName === 'mirage' && radXZ >= 12 && sy >= 6 && cy > -10) {
      const nFronds = 7;
      const crownY = mnY + sy * 0.62;
      for (let f = 0; f < nFronds; f++) {
        const a = (f / nFronds) * Math.PI * 2 + ((cx + cz) * 0.17);
        const ca = Math.cos(a), sa = Math.sin(a), lx = -sa, lz = ca;
        const R = Math.min(radXZ * 0.92, 44);
        const w1 = R * 0.16, w2 = R * 0.19, w3 = R * 0.08;
        const p0 = [cx, crownY, cz];
        const p1 = [cx + ca * R * 0.36, crownY + sy * 0.28, cz + sa * R * 0.36];
        const p2 = [cx + ca * R * 0.72, crownY + sy * 0.08, cz + sa * R * 0.72];
        const p3 = [cx + ca * R, crownY - sy * 0.34, cz + sa * R];
        const L1 = [p1[0] + lx * w1, p1[1] - 0.8, p1[2] + lz * w1], R1 = [p1[0] - lx * w1, p1[1] - 0.8, p1[2] - lz * w1];
        const L2 = [p2[0] + lx * w2, p2[1] - 1.2, p2[2] + lz * w2], R2 = [p2[0] - lx * w2, p2[1] - 1.2, p2[2] - lz * w2];
        pushTri(p0, L1, p1); pushTri(p0, p1, R1);
        pushTri(L1, L2, p2); pushTri(L1, p2, p1);
        pushTri(p1, p2, R2); pushTri(p1, R2, R1);
        pushTri(L2, p3, p2); pushTri(p2, p3, R2);
      }
      continue;
    }

    // Компактная Low-Poly форма для кустов, папоротников и крон деревьев Ancient/Mirage (16–24 треугольников без рваных карточек)
    const rx = Math.max(1.4, sx * 0.38), ry = Math.max(1.2, sy * 0.42), rz = Math.max(1.4, sz * 0.38);
    const rings = radXZ > 10 ? 8 : 6;
    const top = [cx, cy + ry * 0.92, cz], bot = [cx, cy - ry * 0.78, cz];
    const eq = [], mid = [];
    for (let i = 0; i < rings; i++) {
      const ang = (i / rings) * Math.PI * 2 + (cx * 0.13);
      const jit = 0.86 + 0.24 * Math.abs(Math.sin(i * 2.1 + cz * 0.31));
      eq.push([cx + Math.cos(ang) * rx * jit, cy + ry * 0.05, cz + Math.sin(ang) * rz * jit]);
      const ang2 = ang + Math.PI / rings;
      mid.push([cx + Math.cos(ang2) * rx * 0.68, cy + ry * 0.56, cz + Math.sin(ang2) * rz * 0.68]);
    }
    for (let i = 0; i < rings; i++) {
      const j = (i + 1) % rings;
      pushTri(top, mid[j], mid[i]);
      pushTri(mid[i], mid[j], eq[j]);
      pushTri(mid[i], eq[j], eq[i]);
      pushTri(bot, eq[i], eq[j]);
    }
  }
  return out;
}

/** Оптимизация одного логического меша/объекта: сначала связное упрощение по позиции, затем строгий расчёт жёстких/гладких нормалей на каждом LOD */
function optimizeObjectMesh(rawTris, cfg) {
  if (!rawTris || !rawTris.length) return null;

  const seenTri = new Set();
  const cleanTris = [];
  let dupRemoved = 0, degRemoved = 0;

  for (let i = 0; i < rawTris.length; i++) {
    const t = rawTris[i];
    const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2];
    const vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-6) { degRemoved++; continue; }

    const k0 = `${qCoord(t[0])},${qCoord(t[1])},${qCoord(t[2])}`;
    const k1 = `${qCoord(t[3])},${qCoord(t[4])},${qCoord(t[5])}`;
    const k2 = `${qCoord(t[6])},${qCoord(t[7])},${qCoord(t[8])}`;
    if (k0 === k1 || k1 === k2 || k0 === k2) { degRemoved++; continue; }
    const triKey = cyclicTriKey(k0, k1, k2);
    if (seenTri.has(triKey)) { dupRemoved++; continue; }
    seenTri.add(triKey);

    cleanTris.push([t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7], t[8]]);
  }
  if (!cleanTris.length) return null;

  // 1. Топологическая сварка ТОЛЬКО по позиции (без разрезания жёстких граней до simplify!)
  const posMap = new Map();
  const posList = [];
  const rawIdx = new Uint32Array(cleanTris.length * 3);
  const getPosIdx = (x, y, z) => {
    const pk = `${qCoord(x)},${qCoord(y)},${qCoord(z)}`;
    let idx = posMap.get(pk);
    if (idx === undefined) {
      idx = posList.length / 3;
      posMap.set(pk, idx);
      posList.push(x, y, z);
    }
    return idx;
  };
  for (let i = 0; i < cleanTris.length; i++) {
    const t = cleanTris[i];
    rawIdx[i * 3 + 0] = getPosIdx(t[0], t[1], t[2]);
    rawIdx[i * 3 + 1] = getPosIdx(t[3], t[4], t[5]);
    rawIdx[i * 3 + 2] = getPosIdx(t[6], t[7], t[8]);
  }
  const posOnlyArr = new Float32Array(posList);

  let maxRawEdge = 0;
  for (let i = 0; i < cleanTris.length; i++) {
    const t = cleanTris[i];
    const e0 = Math.hypot(t[3] - t[0], t[4] - t[1], t[5] - t[2]);
    const e1 = Math.hypot(t[6] - t[3], t[7] - t[4], t[8] - t[5]);
    const e2 = Math.hypot(t[0] - t[6], t[1] - t[7], t[2] - t[8]);
    if (e0 > maxRawEdge) maxRawEdge = e0;
    if (e1 > maxRawEdge) maxRawEdge = e1;
    if (e2 > maxRawEdge) maxRawEdge = e2;
  }

  const countAnomalies = (indices) => {
    if (!indices || indices.length < 3) return { grew: 0, skinny: 0, maxEdge: 0 };
    const edgeLimit = Math.max(maxRawEdge * 1.38, maxRawEdge + 32);
    const skinnyEdgeLimit = Math.max(70, maxRawEdge * 1.25);
    let grew = 0, skinny = 0, maxE = 0;
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
      const ax = posOnlyArr[i0], ay = posOnlyArr[i0 + 1], az = posOnlyArr[i0 + 2];
      const bx = posOnlyArr[i1], by = posOnlyArr[i1 + 1], bz = posOnlyArr[i1 + 2];
      const cx = posOnlyArr[i2], cy = posOnlyArr[i2 + 1], cz = posOnlyArr[i2 + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const e0 = Math.hypot(ux, uy, uz), e1 = Math.hypot(cx - bx, cy - by, cz - bz), e2 = Math.hypot(vx, vy, vz);
      const mx = Math.max(e0, e1, e2);
      if (mx > maxE) maxE = mx;
      if (mx > edgeLimit) grew++;
      const area = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
      const asp = area > 1e-4 ? (mx * mx) / (2 * area) : 9999;
      if (asp > 110 && mx > skinnyEdgeLimit) skinny++;
    }
    return { grew, skinny, maxEdge: maxE };
  };

  let repLock = 0, repKeep = 0;
  const simplifySafe = (indices, ratio, absErr, lockBorder) => {
    if (ratio >= 0.999) return indices;
    const baseAnom = countAnomalies(indices);
    const run = (r, err, lb) => {
      const target = Math.max(3, Math.floor((indices.length / 3) * r) * 3);
      if (target >= indices.length) return indices;
      const flags = ['ErrorAbsolute'];
      if (lb) flags.push('LockBorder');
      const [res] = MeshoptSimplifier.simplify(indices, posOnlyArr, 3, target, err, flags);
      return res.length >= 3 ? res : indices;
    };
    let res = run(ratio, absErr, lockBorder);
    let an = countAnomalies(res);
    if (an.grew > baseAnom.grew || an.skinny > baseAnom.skinny) {
      if (!lockBorder) {
        res = run(ratio, absErr, true);
        an = countAnomalies(res);
        repLock++;
      }
      if (an.grew > baseAnom.grew || an.skinny > baseAnom.skinny) {
        const resSoft = run(Math.max(0.75, ratio), absErr * 0.35, true);
        const anSoft = countAnomalies(resSoft);
        if (anSoft.grew <= baseAnom.grew && anSoft.skinny <= baseAnom.skinny) {
          res = resSoft;
        } else {
          res = indices;
          repKeep++;
        }
      }
    }
    return res;
  };

  const rLod0 = simplifySafe(rawIdx, cfg.lod0Ratio, cfg.lod0Err, cfg.lockBorder);
  const rLod1 = cfg.skipLod1 ? new Uint32Array(0) : simplifySafe(rLod0, cfg.lod1Ratio, cfg.lod1Err, cfg.lockBorderLod1 != null ? cfg.lockBorderLod1 : cfg.lockBorder);
  const rLod2 = cfg.skipLod2 ? new Uint32Array(0) : simplifySafe(rLod1.length ? rLod1 : rLod0, cfg.lod2Ratio, cfg.lod2Err, cfg.lockBorderLod2);
  const rShadow = cfg.skipShadow ? new Uint32Array(0) : (rLod2.length ? rLod2 : rLod1);

  // 2. Разделение жёстких рёбер и расчёт точных нормалей ПОСЛЕ упрощения отдельно для каждого LOD + дедупликация (pos, norm)
  const cosTh = cfg.cosThresh;
  const checkPlane = !!cfg.planeCheck;
  const sharedVMap = new Map();
  const sharedPos = [];
  const sharedNorm = [];

  const getSharedVertex = (x, y, z, nx, ny, nz) => {
    const px = clampI16(Math.round((x - ORIGIN_XZ) / POS_SCALE));
    const py = clampI16(Math.round(y / POS_SCALE));
    const pz = clampI16(Math.round((z - ORIGIN_XZ) / POS_SCALE));
    const qnx = clampI8(Math.round(nx * 127));
    const qny = clampI8(Math.round(ny * 127));
    const qnz = clampI8(Math.round(nz * 127));
    const key = `${px},${py},${pz}|${qnx},${qny},${qnz}`;
    let id = sharedVMap.get(key);
    if (id === undefined) {
      id = sharedPos.length / 3;
      sharedVMap.set(key, id);
      sharedPos.push(x, y, z);
      sharedNorm.push(nx, ny, nz);
    }
    return id;
  };

  const buildNormalsForLod = (lodIndices) => {
    if (!lodIndices || lodIndices.length < 3) return new Uint32Array(0);
    const triData = [];
    const posBucket = new Map();
    const localV = [];

    const assignLocal = (pIdx, fnx, fny, fnz) => {
      const x = posOnlyArr[pIdx * 3], y = posOnlyArr[pIdx * 3 + 1], z = posOnlyArr[pIdx * 3 + 2];
      let groups = posBucket.get(pIdx);
      if (!groups) { groups = []; posBucket.set(pIdx, groups); }
      for (let g = 0; g < groups.length; g++) {
        const grp = groups[g];
        if (grp.nx * fnx + grp.ny * fny + grp.nz * fnz >= cosTh) {
          if (checkPlane) {
            const dP = Math.abs((x - grp.px) * grp.nx + (y - grp.py) * grp.ny + (z - grp.pz) * grp.nz);
            if (dP > 0.04) continue;
          }
          grp.sx += fnx; grp.sy += fny; grp.sz += fnz;
          const len = Math.hypot(grp.sx, grp.sy, grp.sz) || 1;
          grp.nx = grp.sx / len; grp.ny = grp.sy / len; grp.nz = grp.sz / len;
          return grp.idx;
        }
      }
      const idx = localV.length;
      localV.push({ x, y, z, grp: null });
      const grp = { idx, px: x, py: y, pz: z, nx: fnx, ny: fny, nz: fnz, sx: fnx, sy: fny, sz: fnz };
      localV[idx].grp = grp;
      groups.push(grp);
      return idx;
    };

    for (let i = 0; i + 2 < lodIndices.length; i += 3) {
      const a = lodIndices[i], b = lodIndices[i + 1], c = lodIndices[i + 2];
      if (a === b || b === c || a === c) continue;
      const ax = posOnlyArr[a * 3], ay = posOnlyArr[a * 3 + 1], az = posOnlyArr[a * 3 + 2];
      const bx = posOnlyArr[b * 3], by = posOnlyArr[b * 3 + 1], bz = posOnlyArr[b * 3 + 2];
      const cx = posOnlyArr[c * 3], cy = posOnlyArr[c * 3 + 1], cz = posOnlyArr[c * 3 + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const a2 = nx * nx + ny * ny + nz * nz;
      if (a2 < 1e-6) continue;
      const inv = 1 / Math.sqrt(a2);
      const fnx = nx * inv, fny = ny * inv, fnz = nz * inv;
      triData.push(
        assignLocal(a, fnx, fny, fnz),
        assignLocal(b, fnx, fny, fnz),
        assignLocal(c, fnx, fny, fnz)
      );
    }

    const out = new Uint32Array(triData.length);
    for (let i = 0; i < triData.length; i++) {
      const lv = localV[triData[i]];
      out[i] = getSharedVertex(lv.x, lv.y, lv.z, lv.grp.nx, lv.grp.ny, lv.grp.nz);
    }
    return out;
  };

  const idxLod0 = buildNormalsForLod(rLod0);
  const idxLod1 = buildNormalsForLod(rLod1);
  const idxLod2 = buildNormalsForLod(rLod2);
  const idxShadow = cfg.skipShadow ? new Uint32Array(0) : (idxLod2.length ? idxLod2 : idxLod1);

  if (!idxLod0.length) return null;

  const an0 = countAnomalies(rLod0), an1 = countAnomalies(rLod1), an2 = countAnomalies(rLod2);
  return {
    posArr: new Float32Array(sharedPos),
    norms: new Float32Array(sharedNorm),
    idxLod0, idxLod1, idxLod2, idxShadow,
    stats: {
      raw: rawTris.length, dupRemoved, degRemoved,
      lod0: idxLod0.length / 3, lod1: idxLod1.length / 3, lod2: idxLod2.length / 3,
      repLock, repKeep,
      grew0: an0.grew, grew1: an1.grew, grew2: an2.grew,
      skinny0: an0.skinny, skinny1: an1.skinny, skinny2: an2.skinny,
    }
  };
}

async function main() {
  await MeshoptDecoder.ready;
  await MeshoptSimplifier.ready;

  const jobPath = process.argv[2];
  const job = JSON.parse(fs.readFileSync(jobPath, 'utf8'));
  const rawBin = fs.readFileSync(job.rawBinPath);
  const { mapName, X0, Y0, outBinPath, outReportPath, floorGrid, models, instances } = job;
  const isAnc = mapName === 'ancient';

  const floorRaw = fs.readFileSync(floorGrid.path);
  const topZ = new Float32Array(floorRaw.buffer, floorRaw.byteOffset, floorRaw.byteLength / 4);
  const getTopFloor = buildFloorLookup({ W: floorGrid.W, topZ });

  // 1. Декодируем исходные VPK буферы моделей один раз
  const decodedModels = {};
  for (const [mName, m] of Object.entries(models)) {
    const vbufs = m.vbs.map(vb => {
      const slice = rawBin.subarray(vb.off, vb.off + vb.len);
      const out = vb.comp ? (() => { const o = new Uint8Array(vb.count * vb.stride); MeshoptDecoder.decodeVertexBuffer(o, vb.count, vb.stride, slice); return o; })() : slice;
      return { buf: out, dv: new DataView(out.buffer, out.byteOffset, out.byteLength), stride: vb.stride, count: vb.count };
    });
    const ibufs = m.ibs.map(ib => {
      const slice = rawBin.subarray(ib.off, ib.off + ib.len);
      const out = ib.comp ? (() => { const o = new Uint8Array(ib.count * ib.stride); MeshoptDecoder.decodeIndexBuffer(o, ib.count, ib.stride, slice); return o; })() : slice;
      return { buf: out, dv: new DataView(out.buffer, out.byteOffset, out.byteLength), stride: ib.stride, count: ib.count };
    });
    decodedModels[mName] = { vbufs, ibufs, drawCalls: m.drawCalls };
  }

  // Адаптивные настройки по категориям геометрии (§4)
  const CFG = {
    'flat_arch':     { cosThresh: 0.996, planeCheck: true,  lod0Ratio: isAnc ? 0.34 : 0.45, lod0Err: isAnc ? 0.22 : 0.14, lod1Ratio: 0.42, lod1Err: 0.70, lod2Ratio: 0.42, lod2Err: 1.80, lockBorder: true,  lockBorderLod1: false, lockBorderLod2: false, skipLod2: false, skipShadow: false },
    'stairs':        { cosThresh: 0.992, planeCheck: true,  lod0Ratio: isAnc ? 0.40 : 0.75, lod0Err: isAnc ? 0.24 : 0.12, lod1Ratio: 0.42, lod1Err: 0.65, lod2Ratio: 0.40, lod2Err: 1.50, lockBorder: true,  lockBorderLod1: false, lockBorderLod2: false, skipLod2: false, skipShadow: false },
    'crates_wood':   { cosThresh: 0.985, planeCheck: false, lod0Ratio: isAnc ? 0.50 : 0.78, lod0Err: isAnc ? 0.22 : 0.14, lod1Ratio: 0.45, lod1Err: 0.50, lod2Ratio: 0.40, lod2Err: 1.30, lockBorder: true,  lockBorderLod1: true,  lockBorderLod2: false, skipLod2: false, skipShadow: false },
    // У ткани сохраняем исходную связность поверхности на каждом LOD.
    'cloth_thin':    { cosThresh: 0.880, planeCheck: false, lod0Ratio: 1,                   lod0Err: 0,                   lod1Ratio: 1,    lod1Err: 0,    lod2Ratio: 1,    lod2Err: 0,    lockBorder: true,  lockBorderLod1: true,  lockBorderLod2: true,  skipLod2: false, skipShadow: false },
    'bags_smooth':   { cosThresh: 0.840, planeCheck: false, lod0Ratio: isAnc ? 0.34 : 0.45, lod0Err: 0.35,                lod1Ratio: 0.42, lod1Err: 0.85, lod2Ratio: 0.38, lod2Err: 1.80, lockBorder: false, lockBorderLod1: false, lockBorderLod2: false, skipLod2: false, skipShadow: false },
    'metal_thin':    { cosThresh: 0.950, planeCheck: false, lod0Ratio: 0.42,                lod0Err: 0.25,                lod1Ratio: 0.42, lod1Err: 0.75, lod2Ratio: 0.00, lod2Err: 1.80, lockBorder: false, lockBorderLod1: false, lockBorderLod2: false, skipLod2: true,  skipShadow: true  },
    'deco_clutter':  { cosThresh: 0.920, planeCheck: false, lod0Ratio: 0.22,                lod0Err: 0.60,                lod1Ratio: 0.35, lod1Err: 1.40, lod2Ratio: 0.00, lod2Err: 2.50, lockBorder: false, lockBorderLod1: false, lockBorderLod2: false, skipLod2: true,  skipShadow: true  },
    'ruins_stone':   { cosThresh: 0.920, planeCheck: false, lod0Ratio: isAnc ? 0.20 : 0.45, lod0Err: isAnc ? 0.50 : 0.20, lod1Ratio: 0.38, lod1Err: 1.15, lod2Ratio: 0.38, lod2Err: 2.30, lockBorder: true,  lockBorderLod1: false, lockBorderLod2: false, skipLod2: false, skipShadow: false },
    'ancient_bricks':{ cosThresh: 0.985, planeCheck: false, lod0Ratio: 0.30,                lod0Err: 0.65,                lod1Ratio: 0.00, lod1Err: 1.40, lod2Ratio: 0.00, lod2Err: 1.80, lockBorder: false, lockBorderLod1: false, lockBorderLod2: false, skipLod1: true, skipLod2: true, skipShadow: true  },
    'trunks':        { cosThresh: 0.840, planeCheck: false, lod0Ratio: isAnc ? 0.16 : 0.40, lod0Err: isAnc ? 0.75 : 0.35, lod1Ratio: 0.38, lod1Err: 1.10, lod2Ratio: 0.38, lod2Err: 2.20, lockBorder: false, lockBorderLod1: false, lockBorderLod2: false, skipLod2: false, skipShadow: false },
    'foliage_cards': { cosThresh: 0.820, planeCheck: false, lod0Ratio: 1.00,                lod0Err: 0.15,                lod1Ratio: 0.68, lod1Err: 0.55, lod2Ratio: 0.45, lod2Err: 1.20, lockBorder: false, lockBorderLod1: false, lockBorderLod2: false, skipLod2: false, skipShadow: true  },
  };

  const report = {
    rawTris: 0, clippedOutOfMap: 0, dupRemoved: 0, degRemoved: 0, lod0Tris: 0, lod1Tris: 0, lod2Tris: 0, shadowTris: 0,
    anomalies: { repLock: 0, repKeep: 0, grew0: 0, grew1: 0, grew2: 0, skinny0: 0, skinny1: 0, skinny2: 0 },
    byCat: {}
  };
  const chunkItems = new Map(); // chunkIdx -> array of { posArr, norms, idxLod0, idxLod1, idxLod2, idxShadow, matId, flags }

  // 2. Пообъектно извлекаем, строим нормали/прокси, оптимизируем и распределяем готовые меши по чанкам
  for (const inst of instances) {
    const dm = decodedModels[inst.model];
    if (!dm) continue;
    const xform = inst.xform;
    const flipWinding = matDet3(xform) < 0;
    const dcs = inst.dcIdx != null ? [dm.drawCalls[inst.dcIdx]] : dm.drawCalls;

    for (const dc of dcs) {
      if (!dc || dc.excluded || dc.indexCount < 3) continue;
      const vb = dm.vbufs[dc.vbIdx], ib = dm.ibufs[dc.ibIdx];
      if (!vb || !ib) continue;

      const baseV = dc.baseVertex || 0, startI = dc.startIndex || 0, cntI = dc.indexCount;
      const matId = dc.matId, catKey = dc.cat, isExplicitRoof = dc.isRoofMat;
      const isFoliage = (catKey === 'foliage_cards') ? 1 : 0;

      // Собираем локальные мировые (scene) треугольники этого drawCall инстанса
      const dcTris = [];
      let avgX = 0, avgY = 0, avgZ = 0, minY = 1e9;
      let nyAbsSum = 0;

      for (let i = 0; i + 2 < cntI; i += 3) {
        let i0 = baseV + (ib.stride === 2 ? ib.dv.getUint16((startI + i) * 2, true) : ib.dv.getUint32((startI + i) * 4, true));
        let i1 = baseV + (ib.stride === 2 ? ib.dv.getUint16((startI + i + 1) * 2, true) : ib.dv.getUint32((startI + i + 1) * 4, true));
        let i2 = baseV + (ib.stride === 2 ? ib.dv.getUint16((startI + i + 2) * 2, true) : ib.dv.getUint32((startI + i + 2) * 4, true));
        if (flipWinding) { const tmp = i1; i1 = i2; i2 = tmp; }
        report.rawTris++;

        const p0w = applyMat3x4(vb.dv.getFloat32(i0 * vb.stride, true), vb.dv.getFloat32(i0 * vb.stride + 4, true), vb.dv.getFloat32(i0 * vb.stride + 8, true), xform);
        const p1w = applyMat3x4(vb.dv.getFloat32(i1 * vb.stride, true), vb.dv.getFloat32(i1 * vb.stride + 4, true), vb.dv.getFloat32(i1 * vb.stride + 8, true), xform);
        const p2w = applyMat3x4(vb.dv.getFloat32(i2 * vb.stride, true), vb.dv.getFloat32(i2 * vb.stride + 4, true), vb.dv.getFloat32(i2 * vb.stride + 8, true), xform);

        const s0 = toScene(p0w[0], p0w[1], p0w[2], X0, Y0);
        const s1 = toScene(p1w[0], p1w[1], p1w[2], X0, Y0);
        const s2 = toScene(p2w[0], p2w[1], p2w[2], X0, Y0);

        const cx = (s0[0] + s1[0] + s2[0]) / 3, cy = (s0[1] + s1[1] + s2[1]) / 3, cz = (s0[2] + s1[2] + s2[2]) / 3;
        if (cx < -380 || cx > 2428 || cz < -380 || cz > 2428 || cy < -300 || cy > 600) {
          report.clippedOutOfMap++;
          continue;
        }
        const triMinY = Math.min(s0[1], s1[1], s2[1]);
        const ux = s1[0] - s0[0], uy = s1[1] - s0[1], uz = s1[2] - s0[2];
        const vx = s2[0] - s0[0], vy = s2[1] - s0[1], vz = s2[2] - s0[2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        const nl = Math.hypot(nx, ny, nz) || 1;
        avgX += cx; avgY += cy; avgZ += cz;
        if (triMinY < minY) minY = triMinY;
        nyAbsSum += Math.abs(ny / nl);
        dcTris.push([s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], s2[0], s2[1], s2[2], cx, cy, cz, triMinY, Math.abs(ny / nl)]);
      }
      if (!dcTris.length) continue;

      // Разделяем листву или кирпичи ДО чанкования, чтобы цельные кроны и блоки не резались по границам чанков!
      let workTris = dcTris;
      if (catKey === 'foliage_cards') {
        workTris = buildFoliageProxyTris(dcTris, mapName);
      } else if (catKey === 'ancient_bricks') {
        workTris = compressBrickComponents(dcTris);
      }
      if (!workTris.length) continue;

      // Согласованное определение крыш (4-точечная проверка + защита полов 2-го этажа + Flood Fill связных перекрытий)
      const isFloorMat = !!dc.isFloorMat && !isExplicitRoof;
      const nWork = workTris.length;
      const triCy = new Float32Array(nWork);
      const triNyAbs = new Float32Array(nWork);
      const triRoof = new Uint8Array(nWork);
      const vAdj = isFoliage ? null : new Map();

      for (let i = 0; i < nWork; i++) {
        const t = workTris[i];
        const cy = (t[1] + t[4] + t[7]) / 3;
        const triMinY = Math.min(t[1], t[4], t[7]);
        triCy[i] = cy;
        let nyA = t.length > 13 ? t[13] : 0;
        if (t.length <= 10) {
          const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2];
          const vx = t[6] - t[0], vy = t[7] - t[1], vz = t[8] - t[2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
          nyA = Math.abs(ny / (Math.hypot(nx, ny, nz) || 1));
        }
        triNyAbs[i] = nyA;
        if (!isFoliage) {
          const minFlY = getTopFloor.belowTri(t, triMinY - 12);
          const heightThresh = isFloorMat ? 92 : (isExplicitRoof ? 26 : 36);
          if (minFlY > -1e5 && triMinY > minFlY + heightThresh && (isExplicitRoof || nyA > 0.50)) {
            triRoof[i] = 1;
          }
          if (!isFloorMat && (isExplicitRoof || nyA > 0.50)) {
            for (let k = 0; k < 3; k++) {
              const vk = `${qCoord(t[k * 3])},${qCoord(t[k * 3 + 1])},${qCoord(t[k * 3 + 2])}`;
              let adj = vAdj.get(vk);
              if (!adj) { adj = []; vAdj.set(vk, adj); }
              adj.push(i);
            }
          }
        }
      }

      if (vAdj && !isFloorMat) {
        const queue = [];
        for (let i = 0; i < nWork; i++) if (triRoof[i]) queue.push(i);
        let qh = 0;
        while (qh < queue.length) {
          const cur = queue[qh++];
          const t = workTris[cur];
          for (let k = 0; k < 3; k++) {
            const vk = `${qCoord(t[k * 3])},${qCoord(t[k * 3 + 1])},${qCoord(t[k * 3 + 2])}`;
            const adj = vAdj.get(vk);
            if (!adj) continue;
            for (let m = 0; m < adj.length; m++) {
              const nb = adj[m];
              if (triRoof[nb]) continue;
              if (Math.abs(triCy[cur] - triCy[nb]) <= 4.5 && (isExplicitRoof || triNyAbs[nb] > 0.50)) {
                triRoof[nb] = 1;
                queue.push(nb);
              }
            }
          }
        }
      }

      // Группируем треугольники этого инстанса по (chunkIdx, flags) для оптимизации строго внутри чанка-объекта
      // flags bit 0 = isRoof, bit 1 = isDecoFoliage
      const subBuckets = new Map();
      for (let i = 0; i < nWork; i++) {
        const t = workTris[i];
        const cx = (t[0] + t[3] + t[6]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
        const flags = triRoof[i] | (isFoliage ? 2 : 0);
        const ci = Math.max(0, Math.min(CHUNK_GRID - 1, Math.floor((cx - CHUNK_ORIGIN) / CHUNK_SIZE)));
        const cj = Math.max(0, Math.min(CHUNK_GRID - 1, Math.floor((cz - CHUNK_ORIGIN) / CHUNK_SIZE)));
        const chunkIdx = cj * CHUNK_GRID + ci;
        const bk = `${chunkIdx}|${flags}`;
        let arr = subBuckets.get(bk);
        if (!arr) { arr = []; subBuckets.set(bk, arr); }
        arr.push(t);
      }

      const cfg = CFG[catKey] || CFG['ruins_stone'];
      for (const [bk, tris] of subBuckets.entries()) {
        const [cStr, fStr] = bk.split('|');
        const cIdx = +cStr, flags = +fStr;
        const built = optimizeObjectMesh(tris, cfg);
        if (!built) continue;

        report.dupRemoved += built.stats.dupRemoved;
        report.degRemoved += built.stats.degRemoved;
        report.lod0Tris += built.stats.lod0;
        report.lod1Tris += built.stats.lod1;
        report.lod2Tris += built.stats.lod2;
        report.shadowTris += built.idxShadow.length / 3;
        report.anomalies.repLock += built.stats.repLock;
        report.anomalies.repKeep += built.stats.repKeep;
        report.anomalies.grew0 += built.stats.grew0;
        report.anomalies.grew1 += built.stats.grew1;
        report.anomalies.grew2 += built.stats.grew2;
        report.anomalies.skinny0 += built.stats.skinny0;
        report.anomalies.skinny1 += built.stats.skinny1;
        report.anomalies.skinny2 += built.stats.skinny2;
        const rc = report.byCat[catKey] || (report.byCat[catKey] = { raw: 0, lod0: 0, lod1: 0, lod2: 0 });
        rc.raw += built.stats.raw; rc.lod0 += built.stats.lod0; rc.lod1 += built.stats.lod1; rc.lod2 += built.stats.lod2;

        if (!chunkItems.has(cIdx)) chunkItems.set(cIdx, []);
        chunkItems.get(cIdx).push({ matId, flags, built });
      }
    }
  }

  // 3. Сборка финальных чанков (гарантия Uint16 индексов <= 65000 вершин)
  const finalChunks = [];
  for (const list of chunkItems.values()) {
    let cur = { items: [], vCnt: 0 };
    for (const it of list) {
      const nV = it.built.posArr.length / 3;
      if (cur.vCnt + nV > 65000 && cur.items.length > 0) {
        finalChunks.push(cur);
        cur = { items: [], vCnt: 0 };
      }
      cur.items.push(it);
      cur.vCnt += nV;
    }
    if (cur.items.length > 0) finalChunks.push(cur);
  }

  // Объединяем draw calls внутри чанка по `flags` (0=основа, 1=крыша, 2=декор-листва) — matId уже сидит в каждом вершине!
  let totalVerts = 0, totalIndices = 0;
  let totalDraws0 = 0, totalDraws1 = 0, totalDraws2 = 0, totalDrawsS = 0;

  const packedChunks = finalChunks.map(ch => {
    const verts = [];
    let minX = 1e9, minY = 1e9, minZ = 1e9, maxX = -1e9, maxY = -1e9, maxZ = -1e9;
    const drawMap0 = new Map(), drawMap1 = new Map(), drawMap2 = new Map(), drawMapS = new Map();

    let vBase = 0;
    for (const it of ch.items) {
      const { posArr, norms, idxLod0, idxLod1, idxLod2, idxShadow } = it.built;
      const nV = posArr.length / 3;
      const gKey = it.flags;
      for (let i = 0; i < nV; i++) {
        const x = posArr[i * 3], y = posArr[i * 3 + 1], z = posArr[i * 3 + 2];
        if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z;
        if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z;
        verts.push({
          px: clampI16(Math.round((x - ORIGIN_XZ) / POS_SCALE)),
          py: clampI16(Math.round(y / POS_SCALE)),
          pz: clampI16(Math.round((z - ORIGIN_XZ) / POS_SCALE)),
          nx: clampI8(Math.round(norms[i * 3] * 127)),
          ny: clampI8(Math.round(norms[i * 3 + 1] * 127)),
          nz: clampI8(Math.round(norms[i * 3 + 2] * 127)),
          matId: it.matId, flags: it.flags,
        });
      }
      const pushIdx = (map, arr, fKey) => {
        if (!arr || !arr.length) return;
        let bucket = map.get(fKey);
        if (!bucket) { bucket = { matId: 0, flags: fKey, idx: [] }; map.set(fKey, bucket); }
        for (let j = 0; j < arr.length; j++) bucket.idx.push(vBase + arr[j]);
      };
      pushIdx(drawMap0, idxLod0, gKey);
      pushIdx(drawMap1, idxLod1, gKey);
      pushIdx(drawMap2, idxLod2, gKey);
      pushIdx(drawMapS, idxShadow, gKey & 1); // для теней важен только флаг крыши bit 0
      vBase += nV;
    }

    const sortDraws = (map) => Array.from(map.values()).sort((a, b) => a.flags - b.flags);
    const d0 = sortDraws(drawMap0), d1 = sortDraws(drawMap1), d2 = sortDraws(drawMap2), dS = sortDraws(drawMapS);
    totalDraws0 += d0.length; totalDraws1 += d1.length; totalDraws2 += d2.length; totalDrawsS += dS.length;
    const chIdxCount = [d0, d1, d2, dS].flat().reduce((s, d) => s + d.idx.length, 0);
    const chunkBaseVert = totalVerts;
    totalVerts += verts.length;
    totalIndices += chIdxCount;
    return { aabb: [minX, minY, minZ, maxX, maxY, maxZ], verts, d0, d1, d2, dS, baseVert: chunkBaseVert };
  });

  // 4. Запись V3D1 (.bin) с обратной совместимостью заголовка
  const HDR_BYTES = 44, CHUNK_BYTES = 40, DRAW_BYTES = 16, VERT_BYTES = 12;
  const totalDraws = totalDraws0 + totalDraws1 + totalDraws2 + totalDrawsS;
  const bufSize = HDR_BYTES + packedChunks.length * CHUNK_BYTES + totalDraws * DRAW_BYTES + totalVerts * VERT_BYTES + totalIndices * 2;
  const outBuf = Buffer.alloc(bufSize);

  let p = 0;
  outBuf.writeUInt32LE(0x31443356, 0);
  outBuf.writeUInt16LE(isAnc ? 2 : 1, 4);
  outBuf.writeUInt16LE(packedChunks.length, 6);
  outBuf.writeUInt32LE(totalDraws0, 8);
  outBuf.writeUInt32LE(totalDraws1, 12);
  outBuf.writeUInt32LE(totalDraws2, 16);
  outBuf.writeUInt32LE(totalDrawsS, 20);
  outBuf.writeUInt32LE(totalVerts, 24);
  outBuf.writeUInt32LE(totalIndices, 28);
  outBuf.writeFloatLE(ORIGIN_XZ, 32);
  outBuf.writeFloatLE(ORIGIN_XZ, 36);
  outBuf.writeFloatLE(POS_SCALE, 40);
  p = HDR_BYTES;

  const drawsList = [];
  let idxCursor = 0;
  for (const ch of packedChunks) {
    for (let k = 0; k < 6; k++) { outBuf.writeFloatLE(ch.aabb[k], p); p += 4; }
    const addDraws = (arr) => {
      const off = drawsList.length;
      for (const d of arr) {
        drawsList.push({ firstIndex: idxCursor, indexCount: d.idx.length, baseVertex: ch.baseVert, matId: d.matId, flags: d.flags, idx: d.idx });
        idxCursor += d.idx.length;
      }
      return [off, arr.length];
    };
    const [o0, c0] = addDraws(ch.d0);
    const [o1, c1] = addDraws(ch.d1);
    const [o2, c2] = addDraws(ch.d2);
    const [oS, cS] = addDraws(ch.dS);
    outBuf.writeUInt16LE(o0, p); p += 2; outBuf.writeUInt16LE(c0, p); p += 2;
    outBuf.writeUInt16LE(o1, p); p += 2; outBuf.writeUInt16LE(c1, p); p += 2;
    outBuf.writeUInt16LE(o2, p); p += 2; outBuf.writeUInt16LE(c2, p); p += 2;
    outBuf.writeUInt16LE(oS, p); p += 2; outBuf.writeUInt16LE(cS, p); p += 2;
  }

  for (const d of drawsList) {
    outBuf.writeUInt32LE(d.firstIndex, p); p += 4;
    outBuf.writeUInt32LE(d.indexCount, p); p += 4;
    outBuf.writeUInt32LE(d.baseVertex, p); p += 4;
    outBuf.writeUInt8(d.matId, p++);
    outBuf.writeUInt8(d.flags, p++);
    outBuf.writeUInt16LE(0, p); p += 2;
  }

  for (const ch of packedChunks) {
    for (const v of ch.verts) {
      outBuf.writeInt16LE(v.px, p); p += 2;
      outBuf.writeInt16LE(v.py, p); p += 2;
      outBuf.writeInt16LE(v.pz, p); p += 2;
      outBuf.writeInt8(v.nx, p++);
      outBuf.writeInt8(v.ny, p++);
      outBuf.writeInt8(v.nz, p++);
      outBuf.writeUInt8(v.matId, p++);
      outBuf.writeUInt8(v.flags, p++);
      outBuf.writeUInt8(0, p++);
    }
  }

  for (const d of drawsList) {
    for (let j = 0; j < d.idx.length; j++) {
      outBuf.writeUInt16LE(d.idx[j], p); p += 2;
    }
  }

  fs.writeFileSync(outBinPath, outBuf);
  report.chunks = packedChunks.length;
  report.verts = totalVerts;
  report.drawsLod0 = totalDraws0;
  report.drawsLod1 = totalDraws1;
  report.drawsLod2 = totalDraws2;
  report.drawsShadow = totalDrawsS;
  report.binBytes = outBuf.length;
  report.bounds = packedChunks.reduce((b, ch) => [
    Math.min(b[0], ch.aabb[0]), Math.min(b[1], ch.aabb[1]), Math.min(b[2], ch.aabb[2]),
    Math.max(b[3], ch.aabb[3]), Math.max(b[4], ch.aabb[4]), Math.max(b[5], ch.aabb[5])
  ], [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
  if (drawsList.length > 65535) throw new Error('drawsList > 65535');
  fs.writeFileSync(outReportPath, JSON.stringify({ summary: report, extra: job.auditSummary }, null, 2));
  console.log(`Packed ${mapName}: chunks=${report.chunks}, verts=${totalVerts}, LOD0=${report.lod0Tris} tris (${totalDraws0} dc), LOD1=${report.lod1Tris}, LOD2=${report.lod2Tris}, Shadow=${report.shadowTris}, size=${(outBuf.length / 1048576).toFixed(2)} MB`);
}

main().catch(err => { console.error(err); process.exit(1); });
