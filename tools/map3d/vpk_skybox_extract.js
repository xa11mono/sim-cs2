/**
 * Вспомогательный экстрактор исключённой VPK-геометрии окружения (skybox на Ancient и др.)
 * для Map Finishing Layer (Decorative Environment, layerId = 3).
 * Использует тот же MeshoptDecoder / MeshoptSimplifier и генератор прокси-крон,
 * но не изменяет оригинальный world_visual.bin.
 */
'use strict';

const fs = require('fs');
const moptPath = process.env.MESHOPT_PATH ||
  'C:/Users/Mono/.gemini/antigravity/brain/bfa1b245-980c-47c8-ac8c-2984d5b2fa82/scratch/mopt/node_modules/meshoptimizer';
const { MeshoptDecoder, MeshoptSimplifier } = require(moptPath);

function applyMat3x4(x, y, z, m) {
  if (!m) return [x, y, z];
  return [
    m[0][0] * x + m[0][1] * y + m[0][2] * z + m[0][3],
    m[1][0] * x + m[1][1] * y + m[1][2] * z + m[1][3],
    m[2][0] * x + m[2][1] * y + m[2][2] * z + m[2][3],
  ];
}

function matDet3(m) {
  if (!m) return 1;
  return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
       - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
       + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
}

function buildFoliageClusters(tris) {
  if (!tris.length) return [];
  const n = tris.length;
  const parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[b] = a; };
  const CELL = 26;
  const cmap = new Map();
  for (let i = 0; i < n; i++) {
    const t = tris[i];
    const cx = (t[0] + t[3] + t[6]) / 3, cy = (t[1] + t[4] + t[7]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
    const gx = Math.floor(cx / CELL), gy = Math.floor(cy / CELL), gz = Math.floor(cz / CELL);
    let r = null;
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
      const p = cmap.get(`${gx + dx},${gy + dy},${gz + dz}`);
      if (p !== undefined) r = r === null ? p : (union(r, p), r);
    }
    if (r === null) r = i; else union(r, i);
    const k = `${gx},${gy},${gz}`;
    if (!cmap.has(k)) cmap.set(k, i);
  }
  const cl = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i), t = tris[i];
    let b = cl.get(r);
    if (!b) { b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; cl.set(r, b); }
    for (let k = 0; k < 3; k++) {
      const x = t[k * 3], y = t[k * 3 + 1], z = t[k * 3 + 2];
      if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (z < b[2]) b[2] = z;
      if (x > b[3]) b[3] = x; if (y > b[4]) b[4] = y; if (z > b[5]) b[5] = z;
    }
  }
  const out = [];
  const pushTri = (a, b, c) => out.push([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]]);
  for (const [mnX, mnY, mnZ, mxX, mxY, mxZ] of cl.values()) {
    const sx = mxX - mnX, sy = mxY - mnY, sz = mxZ - mnZ;
    if (Math.max(sx, sz) < 3.0 && sy < 3.0) continue;
    const cx = (mnX + mxX) * 0.5, cy = (mnY + mxY) * 0.5, cz = (mnZ + mxZ) * 0.5;
    const rx = Math.max(2.0, sx * 0.36), ry = Math.max(1.8, sy * 0.40), rz = Math.max(2.0, sz * 0.36);
    const rings = 6;
    const top = [cx, cy + ry * 0.88, cz], bot = [cx, cy - ry * 0.72, cz];
    const eq = [];
    for (let i = 0; i < rings; i++) {
      const a = (i / rings) * Math.PI * 2 + cx * 0.09;
      eq.push([cx + Math.cos(a) * rx, cy, cz + Math.sin(a) * rz]);
    }
    for (let i = 0; i < rings; i++) {
      const j = (i + 1) % rings;
      pushTri(top, eq[j], eq[i]);
      pushTri(bot, eq[i], eq[j]);
    }
  }
  return out;
}

function simplifyTris(rawTris, ratio, errBound) {
  if (!rawTris.length) return [];
  const qk = (v) => Math.round(v / 0.0625);
  const vMap = new Map(), posArr = [], rawIdx = [];
  for (let i = 0; i < rawTris.length; i++) {
    const t = rawTris[i];
    const ids = [];
    for (let k = 0; k < 3; k++) {
      const x = t[k * 3], y = t[k * 3 + 1], z = t[k * 3 + 2];
      const key = `${qk(x)},${qk(y)},${qk(z)}`;
      let id = vMap.get(key);
      if (id === undefined) { id = posArr.length / 3; vMap.set(key, id); posArr.push(x, y, z); }
      ids.push(id);
    }
    if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) rawIdx.push(ids[0], ids[1], ids[2]);
  }
  if (rawIdx.length < 3) return [];
  const posF32 = new Float32Array(posArr);
  const idxU32 = new Uint32Array(rawIdx);
  let outIdx = idxU32;
  if (ratio < 0.99 && idxU32.length >= 18) {
    const target = Math.max(6, Math.floor((idxU32.length / 3) * ratio) * 3);
    outIdx = MeshoptSimplifier.simplify(idxU32, posF32, 3, target, errBound, ['LockBorder']);
  }
  const res = [];
  for (let i = 0; i + 2 < outIdx.length; i += 3) {
    const a = outIdx[i] * 3, b = outIdx[i + 1] * 3, c = outIdx[i + 2] * 3;
    const ux = posF32[b] - posF32[a], uy = posF32[b + 1] - posF32[a + 1], uz = posF32[b + 2] - posF32[a + 2];
    const vx = posF32[c] - posF32[a], vy = posF32[c + 1] - posF32[a + 1], vz = posF32[c + 2] - posF32[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-4) continue;
    res.push([posF32[a], posF32[a + 1], posF32[a + 2], posF32[b], posF32[b + 1], posF32[b + 2], posF32[c], posF32[c + 1], posF32[c + 2]]);
  }
  return res;
}

async function main() {
  await MeshoptDecoder.ready;
  await MeshoptSimplifier.ready;
  const job = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const rawBin = fs.readFileSync(job.rawBinPath);
  const { X0, Y0, models, instances, outJsonPath } = job;

  const decoded = {};
  for (const [mName, m] of Object.entries(models)) {
    const vbufs = m.vbs.map(vb => {
      const s = rawBin.subarray(vb.off, vb.off + vb.len);
      const out = vb.comp ? (() => { const o = new Uint8Array(vb.count * vb.stride); MeshoptDecoder.decodeVertexBuffer(o, vb.count, vb.stride, s); return o; })() : s;
      return { dv: new DataView(out.buffer, out.byteOffset, out.byteLength), stride: vb.stride };
    });
    const ibufs = m.ibs.map(ib => {
      const s = rawBin.subarray(ib.off, ib.off + ib.len);
      const out = ib.comp ? (() => { const o = new Uint8Array(ib.count * ib.stride); MeshoptDecoder.decodeIndexBuffer(o, ib.count, ib.stride, s); return o; })() : s;
      return { dv: new DataView(out.buffer, out.byteOffset, out.byteLength), stride: ib.stride };
    });
    decoded[mName] = { vbufs, ibufs, drawCalls: m.drawCalls };
  }

  const outMeshes = [];
  for (const inst of instances) {
    const dm = decoded[inst.model];
    if (!dm) continue;
    const xform = inst.xform;
    const flip = matDet3(xform) < 0;
    const dcs = inst.dcIdx != null ? [dm.drawCalls[inst.dcIdx]] : dm.drawCalls;
    for (const dc of dcs) {
      if (!dc || dc.indexCount < 3) continue;
      const vb = dm.vbufs[dc.vbIdx], ib = dm.ibufs[dc.ibIdx];
      const baseV = dc.baseVertex || 0, startI = dc.startIndex || 0, cntI = dc.indexCount;
      const tris = [];
      for (let i = 0; i + 2 < cntI; i += 3) {
        let i0 = baseV + (ib.stride === 2 ? ib.dv.getUint16((startI + i) * 2, true) : ib.dv.getUint32((startI + i) * 4, true));
        let i1 = baseV + (ib.stride === 2 ? ib.dv.getUint16((startI + i + 1) * 2, true) : ib.dv.getUint32((startI + i + 1) * 4, true));
        let i2 = baseV + (ib.stride === 2 ? ib.dv.getUint16((startI + i + 2) * 2, true) : ib.dv.getUint32((startI + i + 2) * 4, true));
        if (flip) { const t = i1; i1 = i2; i2 = t; }
        const p0 = applyMat3x4(vb.dv.getFloat32(i0 * vb.stride, true), vb.dv.getFloat32(i0 * vb.stride + 4, true), vb.dv.getFloat32(i0 * vb.stride + 8, true), xform);
        const p1 = applyMat3x4(vb.dv.getFloat32(i1 * vb.stride, true), vb.dv.getFloat32(i1 * vb.stride + 4, true), vb.dv.getFloat32(i1 * vb.stride + 8, true), xform);
        const p2 = applyMat3x4(vb.dv.getFloat32(i2 * vb.stride, true), vb.dv.getFloat32(i2 * vb.stride + 4, true), vb.dv.getFloat32(i2 * vb.stride + 8, true), xform);
        const s0 = [(p0[0] - X0) * 0.4, p0[2] * 0.4, (Y0 - p0[1]) * 0.4];
        const s1 = [(p1[0] - X0) * 0.4, p1[2] * 0.4, (Y0 - p1[1]) * 0.4];
        const s2 = [(p2[0] - X0) * 0.4, p2[2] * 0.4, (Y0 - p2[1]) * 0.4];
        const cx = (s0[0] + s1[0] + s2[0]) / 3, cy = (s0[1] + s1[1] + s2[1]) / 3, cz = (s0[2] + s1[2] + s2[2]) / 3;
        if (cx < -760 || cx > 2900 || cz < -760 || cz > 2900 || cy < -200 || cy > 700) continue;
        tris.push([s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], s2[0], s2[1], s2[2]]);
      }
      if (!tris.length) continue;
      const finalTris = dc.isFoliage ? buildFoliageClusters(tris) : simplifyTris(tris, dc.ratio || 0.25, 1.4);
      if (finalTris.length) outMeshes.push({ matId: dc.matId, isFoliage: !!dc.isFoliage, tris: finalTris });
    }
  }
  fs.writeFileSync(outJsonPath, JSON.stringify({ meshes: outMeshes }));
}

main().catch(e => { console.error(e); process.exit(1); });
