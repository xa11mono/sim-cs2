#!/usr/bin/env node
// Этап 3 — генератор входных данных бенчмарка (детерминированный).
// Читает данные карты из data/maps/<карта>/, распаковывает map3d.json (zlib) и пишет
// один бинарный набор (bundle.bin) для всех реализаций: JS (реальный код), оптимизированный JS,
// Rust Native, Rust WASM. Все числа — little-endian.
//
// Запуск:  node bench/stage3/tools/gen_data.js [ancient|mirage|all]
// Выход:   bench/stage3/data/<карта>/bundle.bin
//          bench/stage3/data/<карта>/CHECKSUMS.sha256   (sha256 исходных данных карты и bundle)
//          bench/stage3/data/<карта>/gen_meta.json      (состав пакетов, команды)
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '../../..');
const OUT = path.resolve(__dirname, '../data');

// ---- детерминированный ГПСЧ (mulberry32): один и тот же набор на любой машине ----
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dec = (b64) => zlib.inflateSync(Buffer.from(b64, 'base64'));

function readM3(map) {
  const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', map, 'map3d.json'), 'utf8'));
  const P = J.prims;
  const V = new Int16Array(dec(P.v).buffer.slice(0));
  let T = P.delta ? new Int32Array(dec(P.tri).buffer.slice(0)) : (P.tri32 ? new Uint32Array(dec(P.tri).buffer.slice(0)) : new Uint16Array(dec(P.tri).buffer.slice(0)));
  const tf = dec(P.tri_flag), tm = dec(P.tri_mat);
  if (P.delta) {
    for (let i = 1; i < T.length; i++) T[i] += T[i - 1];
    for (let i = 3; i < V.length; i++) V[i] += V[i - 3];
  }
  const nt = tf.length;
  const tri = new Float32Array(nt * 9);
  for (let k = 0; k < nt; k++) for (let a = 0; a < 3; a++) {
    const v = T[k * 3 + a];
    for (let q = 0; q < 3; q++) tri[k * 9 + a * 3 + q] = V[v * 3 + q] / 4;
  }
  const triz = new Float32Array(nt * 2);
  for (let k = 0; k < nt; k++) {
    const z0 = tri[k * 9 + 2], z1 = tri[k * 9 + 5], z2 = tri[k * 9 + 8];
    triz[k * 2] = Math.min(z0, z1, z2); triz[k * 2 + 1] = Math.max(z0, z1, z2);
  }
  const hn = dec(P.hull_n);
  const hullp = new Float32Array(dec(P.hull_p).buffer.slice(0));
  const hullbox = new Int16Array(dec(P.hull_box).buffer.slice(0));
  const hullflag = dec(P.hull_flag), hullmat = dec(P.hull_mat);
  const hulloff = new Uint32Array(hn.length + 1);
  for (let h = 0; h < hn.length; h++) hulloff[h + 1] = hulloff[h] + hn[h];
  const col = (c) => {
    const n = dec(c.n), st = new Uint32Array(n.length + 1);
    for (let i = 0; i < n.length; i++) st[i + 1] = st[i] + n[i];
    return { st, lo: new Int16Array(dec(c.lo).buffer.slice(0)), hi: new Int16Array(dec(c.hi).buffer.slice(0)) };
  };
  const sight = col(J.sight);
  const floors = { st: col({ n: J.floors.n, lo: J.floors.z, hi: J.floors.z }).st, z: new Int16Array(dec(J.floors.z).buffer.slice(0)), kind: dec(J.floors.kind) };
  return { J, W: J.W, cell: J.cell, unit: J.unit, X0: J.pos_x, Y0: J.pos_y, mats: J.mats, tri, triz, triflag: tf, trimat: tm,
    hullp, hullbox, hullflag, hullmat, hulloff, sight, floors, nt, nh: hn.length };
}

function pointInPoly(x, y, poly) {
  let c = false;
  for (let i = 0, n = poly.length, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x, yi = poly[i].y, xj = poly[j].x, yj = poly[j].y;
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) c = !c;
  }
  return c;
}

// Повтор m3SolidFill (035_map3d.js:25-47) для карт, у которых есть MAP.sightSolid.
function buildFill(map, M) {
  const mj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', map, 'map.json'), 'utf8'));
  const ids = mj.sightSolid;
  if (!ids) return { planes: [], offs: [0], boxes: [] };
  const cov = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', map, 'cover.json'), 'utf8'));
  const k2 = M.unit / M.cell, P = M.hullp, hb = M.hullbox, out = [];
  (cov.items || []).forEach((it) => {
    if (!ids[it.id] || !it.poly) return;
    const poly = it.poly.map((p) => ({ x: M.X0 + p[0] * k2, y: M.Y0 - p[1] * k2 }));
    const G = {};
    for (let h = 0; h < M.hullflag.length; h++) {
      if (!(M.hullflag[h] & 1)) continue;
      const cx = (hb[h * 6] + hb[h * 6 + 3]) / 2, cy = (hb[h * 6 + 1] + hb[h * 6 + 4]) / 2;
      if (!pointInPoly(cx, cy, poly)) continue;
      const side = [];
      for (let q = M.hulloff[h]; q < M.hulloff[h + 1]; q++) if (Math.abs(P[q * 4 + 2]) < 0.1) side.push([P[q * 4], P[q * 4 + 1], P[q * 4 + 2], P[q * 4 + 3]]);
      if (side.length < 3) continue;
      const key = side.map((s) => Math.round(s[0] * 50) + ',' + Math.round(s[1] * 50) + ',' + Math.round(s[3] / 2)).sort().join(';');
      const g = G[key] || (G[key] = { side, z0: Infinity, z1: -Infinity, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: 0 });
      g.n++; g.z0 = Math.min(g.z0, hb[h * 6 + 2]); g.z1 = Math.max(g.z1, hb[h * 6 + 5]);
      g.x0 = Math.min(g.x0, hb[h * 6]); g.y0 = Math.min(g.y0, hb[h * 6 + 1]); g.x1 = Math.max(g.x1, hb[h * 6 + 3]); g.y1 = Math.max(g.y1, hb[h * 6 + 4]);
    }
    for (const k in G) {
      const g = G[k];
      if (g.n < 2) continue;
      const pl = g.side.concat([[0, 0, 1, g.z1], [0, 0, -1, -g.z0]]);
      out.push({ p: pl, box: [g.x0, g.y0, g.z0, g.x1, g.y1, g.z1] });
    }
  });
  const planes = [], offs = [0], boxes = [];
  out.forEach((F) => { F.p.forEach((q) => planes.push(...q)); offs.push(planes.length / 4); boxes.push(...F.box); });
  return { planes, offs, boxes };
}

function readNav(map) {
  const nav = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/maps', map, 'navmesh.json'), 'utf8'));
  const A = nav.areas;
  const byId = new Map();
  A.forEach((a) => byId.set(a.id, a));
  const zones = A.map((a) => {
    let x = 0, y = 0;
    a.points.forEach((p) => { x += p.x; y += p.y; });
    return { id: a.id, x: x / a.points.length, y: y / a.points.length, z: a.z, a };
  });
  const zidx = new Map(zones.map((z, i) => [z.id, i]));
  // середина портала: общее ребро двух полигонов (допуск 0.5); нет — середина между центрами
  function portalMid(za, zb) {
    const P = za.a.points, Q = zb.a.points;
    for (let i = 0, n = P.length; i < n; i++) {
      const p0 = P[i], p1 = P[(i + 1) % n];
      for (let j = 0, m = Q.length; j < m; j++) {
        const q0 = Q[j], q1 = Q[(j + 1) % m];
        const same = (a, b) => Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5;
        if ((same(p0, q0) && same(p1, q1)) || (same(p0, q1) && same(p1, q0))) return { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      }
    }
    return { x: (za.x + zb.x) / 2, y: (za.y + zb.y) / 2 };
  }
  const edges = [];
  zones.forEach((z0) => (z0.a.conn || []).forEach((cid) => {
    const z1 = zones[zidx.get(cid)];
    if (!z1 || z0.id > z1.id) return;
    const m0 = portalMid(z0, z1);
    edges.push([zidx.get(z0.id), zidx.get(z1.id), m0.x, m0.y, (z0.z + z1.z) / 2]);
  }));
  return { zones, edges, zidx };
}

function chooseZones(zones, rnd, n, minD, maxD) {
  const out = [];
  for (let i = 0; i < n; i++) {
    for (let t = 0; t < 64; t++) {
      const a = zones[(rnd() * zones.length) | 0], b = zones[(rnd() * zones.length) | 0];
      if (a === b) continue;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d < minD || d > maxD) continue;
      out.push([a, b]); break;
    }
  }
  return out;
}

function writeBundle(file, sections) {
  const names = Object.keys(sections);
  const bufs = names.map((k) => {
    const v = sections[k];
    if (Buffer.isBuffer(v)) return v;
    return Buffer.from(v.buffer, v.byteOffset, v.byteLength);
  });
  const head = [];
  const m = Buffer.alloc(4); m.write('BND3');
  head.push(m);
  const cnt = Buffer.alloc(4); cnt.writeUInt32LE(names.length); head.push(cnt);
  names.forEach((n, i) => {
    const nb = Buffer.from(n, 'ascii');
    const l = Buffer.alloc(4); l.writeUInt32LE(nb.length); head.push(l, nb);
    const s = Buffer.alloc(8); s.writeBigUInt64LE(BigInt(bufs[i].length)); head.push(s);
  });
  fs.writeFileSync(file, Buffer.concat([...head, ...bufs]));
}

function sha256File(f) { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex'); }

function buildMap(map) {
  const M = readM3(map);
  const fill = buildFill(map, M);
  const nav = readNav(map);
  const rnd = rng(0x5EED3 + map.length * 7919);
  const sightPairs = chooseZones(nav.zones, rnd, 1200, 60, 2600);
  const nadePairs = chooseZones(nav.zones, rnd, 900, 40, 1800);
  const navPairs = chooseZones(nav.zones, rnd, 400, 200, 3000);
  const throwZones = chooseZones(nav.zones, rnd, 48, 50, 1500);

  const sightRays = [], nadeRays = [];
  sightPairs.forEach(([a, b]) => sightRays.push(a.x, a.y, a.z + 64.06, b.x, b.y, b.z + 44));
  // Гранаты живут в координатах игры (в 380 nadeLaunch получает точку набора карты): радар -> ед. игры,
  // x = X0 + x*unit/cell, y = Y0 - y*unit/cell — тем же множителем m3Cast переводит луч взгляда.
  const k2 = M.unit / M.cell;
  const gx = (z) => M.X0 + z.x * k2, gy = (z) => M.Y0 - z.y * k2;
  nadePairs.forEach(([a], i) => {
    // Как в игре: ход кубика — один тик полёта (~10–20 ед.), а не через всю карту.
    // Начало — точка на навмеше в координатах игры, ход — вниз-вбок на 40 ед. (пол почти всегда рядом).
    const ang = rnd() * Math.PI * 2, len = 8;
    const x0 = gx(a), y0 = gy(a), z0 = a.z + 20;
    nadeRays.push(x0, y0, z0, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len, z0 - 40 + (rnd() - 0.5) * 4, i % 3 === 0 ? 2 : 0);
  });

  // Броски: точка/цель — зоны; наклон и сила — из детерминированного набора (нужен только для полёта).
  const throwRec = [], throwType = [];
  const types = ['smoke', 'flash', 'he', 'molly'];
  throwZones.forEach(([a, b], i) => {
    const yaw = Math.atan2(gy(b) - gy(a), gx(b) - gx(a)) * 180 / Math.PI;
    const pitch = [-8, 0, 6, 14, 24][i % 5];
    const strength = [1, 0.5, 0, 1, 1][i % 5];
    const duck = i % 7 === 0 ? 1 : 0;
    const jump = i % 11 === 0 ? 1 : 0;
    throwRec.push(gx(a), gy(a), a.z, yaw, pitch, strength, duck, 0, 0, 0, jump);
    throwType.push(types.indexOf(types[i % 4]));
  });

  const nzz = nav.zones.length, ne = nav.edges.length;
  const navZones = new Float32Array(nzz * 3);
  nav.zones.forEach((z, i) => { navZones[i * 3] = z.x; navZones[i * 3 + 1] = z.y; navZones[i * 3 + 2] = z.z; });
  const navEdges = new Float32Array(ne * 5);
  nav.edges.forEach((e, i) => { for (let q = 0; q < 5; q++) navEdges[i * 5 + q] = e[q]; });
  const navPairArr = new Uint32Array(navPairs.length * 2);
  navPairs.forEach(([a, b], i) => { navPairArr[i * 2] = nav.zidx.get(a.id); navPairArr[i * 2 + 1] = nav.zidx.get(b.id); });

  const dir = path.join(OUT, map);
  fs.mkdirSync(dir, { recursive: true });
  const bundle = path.join(dir, 'bundle.bin');
  writeBundle(bundle, {
    geo: new Float64Array([M.W, M.cell, M.unit, M.X0, M.Y0, fill.offs.length - 1, M.mats.length]),
    tri: M.tri, triz: M.triz, triflag: M.triflag, trimat: M.trimat,
    hullp: M.hullp, hulloff: M.hulloff, hullbox: M.hullbox, hullflag: M.hullflag, hullmat: M.hullmat,
    sight_st: M.sight.st, sight_lo: M.sight.lo, sight_hi: M.sight.hi,
    fillof: new Uint32Array(fill.offs), fillpl: new Float64Array(fill.planes), fillbox: new Float64Array(fill.boxes),
    sightrays: new Float64Array(sightRays), naderays: new Float64Array(nadeRays),
    navzones: navZones, navedges: navEdges, navpairs: navPairArr,
    throwrec: new Float64Array(throwRec), throwtype: new Uint8Array(throwType)
  });

  const sums = [];
  const addSum = (kind, f) => sums.push(`${sha256File(f)}  ${kind}  ${path.relative(ROOT, f).replace(/\\/g, '/')}`);
  addSum('bundle', bundle);
  [['map3d', 'map3d.json'], ['navmesh', 'navmesh.json'], ['map', 'map.json'], ['cover', 'cover.json']].forEach(([k, f]) => {
    const p = path.join(ROOT, 'data/maps', map, f);
    if (fs.existsSync(p)) addSum(k, p);
  });
  fs.writeFileSync(path.join(dir, 'CHECKSUMS.sha256'), sums.join('\n') + '\n');

  const stat = fs.statSync(bundle);
  const meta = {
    map, seed: '0x5EED3', bundleBytes: stat.size, sha256: sha256File(bundle),
    counts: {
      triangles: M.nt, hulls: M.nh, navZones: nzz, navEdges: ne, sightRays: sightPairs.length,
      nadeRays: nadePairs.length, navPairs: navPairs.length, throws: throwZones.length, fillBlocks: fill.offs.length - 1
    },
    commands: [
      'node bench/stage3/tools/gen_data.js ' + map,
      'node bench/stage3/tools/run_js_real.js ' + map,
      'node bench/stage3/tools/run_jsopt.js ' + map,
      'bench/stage3/rust/target/release/stage3_bench ' + map,
      'node bench/stage3/tools/run_wasm.js ' + map
    ]
  };
  fs.writeFileSync(path.join(dir, 'gen_meta.json'), JSON.stringify(meta, null, 2) + '\n');
  console.log(map, JSON.stringify(meta.counts), 'bundle MB', (stat.size / 1048576).toFixed(1));
}

const arg = (process.argv[2] || 'all').toLowerCase();
['ancient', 'mirage'].forEach((m) => { if (arg === 'all' || arg === m) buildMap(m); });
