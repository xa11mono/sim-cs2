// [хозяева: m3Floors, m3Hit, m3Line, m3Solid, m3SolidHit, zInflate] ======================= А5 (20.10.2026): КАРТА ИЗ 3D-ГЕОМЕТРИИ ИГРЫ — MAP.map3d =======================
// Данные — data/maps/<карта>/map3d.json (сборка tools/map3d/columns.py → layers.py, устройство — docs/ARCHITECTURE.md,
// «Карта 3D»). Есть у карты — видимость (vision), «внутри стены» и «шаг сквозь стену» (paths, zone-danger) идут по геометрии
// игры, а стены радара (walls.json) — только рисование. Нет (Ancient до А6) — всё по-старому, по стенам радара и навмешу.
// Здесь же — чтение файла (zlib в base64, распаковка своя — синхронно, без DecompressionStream) и луч; образец и проверка
// в node — tools/map3d/map3d.js (берёт этот файл).
//   m3()                                  → загруженная геометрия (один раз, при первом вопросе) или null
//   m3Line(M, ax,ay,az, bx,by,bz, kind)   → true, если линия свободна ('sight' — взгляд и пули, 'nade' — гранаты)
//   m3Hit(M, …, 'nade')                   → первое попадание {t, nx, ny, nz, mat} или null
//   m3NadeTrace(M, A, B, r)               → ход кубика гранаты ±r в ед. игры: первое касание {f, n, mat} или null (физика гранаты, 385)
//   m3Floors(M, x, y) / m3FloorKinds      → этажи клетки (z по возрастанию; вид: 1 — пешком, 2 — прыжком, 3 — подсадкой)
//   m3Solid(x, y) / m3SolidHit(…)         → «внутри стены»: в клетке нет ни этажа геометрии, ни участка навмеша
// Координаты: x, y — радар 0..2048, z — ед. игры.
var MAP3D = (typeof MAP !== "undefined" && MAP.map3d) || null, M3 = null;
function m3(){
  if(M3 || !MAP3D) return M3;
  M3 = m3Load(MAP3D, zInflate);
  m3SolidFill(M3);
  return M3;
}
// (v469, п.8 владельца 29.10, снимок м1 р5 т24667: zont1x с Catwalk видел ноги NiKo сквозь Triple Box) у некоторых предметов геометрия
// столкновений — доски с щелями (Triple Box: полки −167…−163, −127…−104, −61…−55), а в игре ящик сплошной. Укрытие набора с пометкой
// MAP.sightSolid (id → почему) становится сплошным: доски одного ящика — блоки с одинаковыми боковыми гранями; из них — один блок от
// нижней доски до верхней (те же боковые грани). Блоки проверяет луч (m3Cast) сам, мимо столбиков — щели в столбиках пусты
function m3SolidFill(M){
  M.fill = [];
  var ids = MAP.sightSolid; if(!ids || typeof COVER === "undefined" || !COVER.items) return;
  var k2 = M.unit / M.cell, P = M.hullP, hb = M.hullBox;
  COVER.items.forEach(function(it){
    if(!ids[it.id] || !it.poly) return;
    var poly = it.poly.map(function(p){ return {x: M.X0 + p[0]*k2, y: M.Y0 - p[1]*k2}; }), G = {};
    for(var h = 0; h < M.hullFlag.length; h++){
      if(!(M.hullFlag[h] & 1)) continue;
      var cx = (hb[h*6] + hb[h*6+3])/2, cy = (hb[h*6+1] + hb[h*6+4])/2; if(!pointInPoly(cx, cy, poly)) continue;
      var side = [];
      for(var q = M.hullOff[h]; q < M.hullOff[h+1]; q++) if(Math.abs(P[q*4+2]) < 0.1) side.push([P[q*4], P[q*4+1], P[q*4+2], P[q*4+3]]);
      if(side.length < 3) continue;
      var key = side.map(function(s){ return Math.round(s[0]*50)+","+Math.round(s[1]*50)+","+Math.round(s[3]/2); }).sort().join(";");
      var g = G[key] || (G[key] = {side: side, z0: Infinity, z1: -Infinity, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, n: 0});
      g.n++; g.z0 = Math.min(g.z0, hb[h*6+2]); g.z1 = Math.max(g.z1, hb[h*6+5]);
      g.x0 = Math.min(g.x0, hb[h*6]); g.y0 = Math.min(g.y0, hb[h*6+1]); g.x1 = Math.max(g.x1, hb[h*6+3]); g.y1 = Math.max(g.y1, hb[h*6+4]);
    }
    for(var k in G){ var g = G[k]; if(g.n < 2) continue;   // одна доска — не стопка
      var pl = g.side.concat([[0, 0, 1, g.z1], [0, 0, -1, -g.z0]]);
      M.fill.push({p: pl, box: [g.x0, g.y0, g.z0, g.x1, g.y1, g.z1], id: it.id}); }
  });
}
function m3SegPlanesSpan(pl, ax, ay, az, dx, dy, dz){
  var t0 = 0, t1 = 1;
  for(var q = 0; q < pl.length; q++){ var n = pl[q], s = n[0]*ax + n[1]*ay + n[2]*az - n[3], v = n[0]*dx + n[1]*dy + n[2]*dz;
    if(v === 0){ if(s > 0) return null; continue; }
    var t = -s / v; if(v < 0){ if(t > t0) t0 = t; } else if(t < t1) t1 = t; if(t0 > t1) return null; }
  return {t0: t0, t1: t1};
}
function m3SegPlanes(pl, ax, ay, az, dx, dy, dz){   // как m3SegHull, по списку плоскостей [nx, ny, nz, d] → t входа или −1
  var sp = m3SegPlanesSpan(pl, ax, ay, az, dx, dy, dz);
  return sp ? sp.t0 : -1;
}
// ---------- распаковка zlib (RFC 1950/1951; заголовок 2 байта, хвост adler32 не проверяется) ----------
var ZI_LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258];
var ZI_LE = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
var ZI_DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
var ZI_DE = [0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
var ZI_ORD = [16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15];
function zInflate(src){
  var pos = 2, bb = 0, bc = 0, out = new Uint8Array(Math.max(1024, src.length * 4)), op = 0;
  function need(n){ if(op + n > out.length){ var o2 = new Uint8Array(Math.max(out.length * 2, op + n)); o2.set(out); out = o2; } }
  function bits(n){ while(bc < n){ bb |= src[pos++] << bc; bc += 8; } var v = bb & ((1 << n) - 1); bb >>>= n; bc -= n; return v; }
  function huff(lens, off, n){
    var cnt = new Uint16Array(16), sym = new Uint16Array(n), offs = new Uint16Array(16), i;
    for(i = 0; i < n; i++) cnt[lens[off + i]]++;
    cnt[0] = 0;
    for(i = 1; i < 16; i++) offs[i] = offs[i-1] + cnt[i-1];
    for(i = 0; i < n; i++) if(lens[off + i]) sym[offs[lens[off + i]]++] = i;
    return {cnt: cnt, sym: sym};
  }
  function dec(h){
    var code = 0, first = 0, index = 0;
    for(var len = 1; len < 16; len++){
      code |= bits(1); var c = h.cnt[len];
      if(code - c < first) return h.sym[index + (code - first)];
      index += c; first += c; first <<= 1; code <<= 1;
    }
    throw new Error("zInflate: плохой код");
  }
  var fixL = null, fixD = null, last = 0;
  while(!last){
    last = bits(1); var type = bits(2);
    if(type === 0){
      bb = 0; bc = 0;
      var len = src[pos] | (src[pos+1] << 8); pos += 4;
      need(len); out.set(src.subarray(pos, pos + len), op); op += len; pos += len;
      continue;
    }
    var L, D;
    if(type === 1){
      if(!fixL){ var fl = new Uint8Array(288), i;
        for(i = 0; i < 144; i++) fl[i] = 8; for(; i < 256; i++) fl[i] = 9; for(; i < 280; i++) fl[i] = 7; for(; i < 288; i++) fl[i] = 8;
        fixL = huff(fl, 0, 288); var fd = new Uint8Array(30).fill(5); fixD = huff(fd, 0, 30); }
      L = fixL; D = fixD;
    } else if(type === 2){
      var nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4, cl = new Uint8Array(19);
      for(var q = 0; q < nc; q++) cl[ZI_ORD[q]] = bits(3);
      var ch = huff(cl, 0, 19), lens = new Uint8Array(nl + nd), k = 0;
      while(k < nl + nd){
        var s = dec(ch);
        if(s < 16){ lens[k++] = s; continue; }
        var rep, val = 0;
        if(s === 16){ val = lens[k-1]; rep = 3 + bits(2); } else if(s === 17) rep = 3 + bits(3); else rep = 11 + bits(7);
        while(rep--) lens[k++] = val;
      }
      L = huff(lens, 0, nl); D = huff(lens, nl, nd);
    } else throw new Error("zInflate: плохой блок");
    for(;;){
      var sy = dec(L);
      if(sy < 256){ need(1); out[op++] = sy; continue; }
      if(sy === 256) break;
      sy -= 257; var ln = ZI_LB[sy] + bits(ZI_LE[sy]), ds = dec(D), dist = ZI_DB[ds] + bits(ZI_DE[ds]);
      need(ln); for(var c2 = 0; c2 < ln; c2++){ out[op] = out[op - dist]; op++; }
    }
  }
  return out.subarray(0, op);
}
// ---------- чтение map3d.json ----------
function m3Load(J, inflate){
  function arr(b64, T){
    // (Р5.5, 26.11) блок — строка base64 (набор карты в странице) или сами байты zlib (пакет карты .simmap, tools/map-pack) — дальше одинаково
    var u;
    if(b64 && b64.sab) return new T(b64.sab);   // (Р5.8) уже распакованный общий буфер (массовая симуляция, tools/node/mass_run.js --pack): только чтение
    if(b64 instanceof Uint8Array) u = b64;
    else { var bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
      u = new Uint8Array(bin.length); for(var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); }
    var raw = inflate(u); var buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
    return new T(buf);
  }
  function cols(c){
    var n = arr(c.n, Uint8Array), st = new Uint32Array(n.length + 1);
    for(var i = 0; i < n.length; i++) st[i+1] = st[i] + n[i];
    var o = {st: st, lo: arr(c.lo, Int16Array), hi: arr(c.hi, Int16Array)};
    if(c.mat) o.mat = arr(c.mat, Uint8Array);
    return o;
  }
  var M = {W: J.W, cell: J.cell, unit: J.unit, X0: J.pos_x, Y0: J.pos_y, mats: J.mats, J: J, cols: cols,
           sight: cols(J.sight), nade: null, sky: null, skyZ: null};   // гранаты и небо — при первом вопросе (m3Col)
  var fl = cols({n: J.floors.n, lo: J.floors.z, hi: J.floors.z}); M.floors = {st: fl.st, z: fl.lo, kind: arr(J.floors.kind, Uint8Array)};
  M.skyArr = function(){ if(!M.skyZ){ M.sky = cols(J.sky); M.skyZ = arr(J.sky_z, Int16Array); } return M.skyZ; };
  // точная геометрия → ед. игры
  var P = J.prims, V = arr(P.v, Int16Array), T = P.delta ? arr(P.tri, Int32Array) : arr(P.tri, P.tri32 ? Uint32Array : Uint16Array), tf = arr(P.tri_flag, Uint8Array), tm = arr(P.tri_mat, Uint8Array);
  if(P.delta){   // (А6) большая карта: номера вершин и вершины записаны разностями (tools/map3d/layers.py)
    for(var di = 1; di < T.length; di++) T[di] += T[di-1];
    for(di = 3; di < V.length; di++) V[di] += V[di-3];
  }
  var nt = tf.length, tri = new Float32Array(nt * 9);
  for(var k = 0; k < nt; k++) for(var a = 0; a < 3; a++){ var v = T[k*3 + a]; for(var q = 0; q < 3; q++) tri[k*9 + a*3 + q] = V[v*3 + q] / 4; }
  var hn = arr(P.hull_n, Uint8Array), hp = arr(P.hull_p, Float32Array), hb = arr(P.hull_box, Int16Array);
  var hoff = new Uint32Array(hn.length + 1); for(var h = 0; h < hn.length; h++) hoff[h+1] = hoff[h] + hn[h];
  // (А6) высоты треугольника (низ / верх) — быстрый отсев по высоте луча: у Ancient ~1 млн мелких треугольников рельефа
  var tz = new Float32Array(nt * 2);
  for(k = 0; k < nt; k++){ var z0 = tri[k*9+2], z1 = tri[k*9+5], z2 = tri[k*9+8]; tz[k*2] = Math.min(z0, z1, z2); tz[k*2+1] = Math.max(z0, z1, z2); }
  M.triZ = tz;
  M.tri = tri; M.triFlag = tf; M.triMat = tm; M.hullN = hn; M.hullP = hp; M.hullOff = hoff; M.hullBox = hb;
  M.hullFlag = arr(P.hull_flag, Uint8Array); M.hullMat = arr(P.hull_mat, Uint8Array);
  // корзины 4×4 клеток (А6: у Ancient треугольники мелкие и частые — меньше корзина, меньше лишних проверок): списки треугольников и блоков (по охвату XY)
  var B = 4, BN = Math.ceil(J.W / B), bt = [], bh = [];
  for(var g = 0; g < BN*BN; g++){ bt.push([]); bh.push([]); }
  function cellOf(x, y){ return [(x - M.X0) / M.unit, (M.Y0 - y) / M.unit]; }
  function put(list, idx, x0, y0, x1, y1){
    var a0 = cellOf(x0, y1), a1 = cellOf(x1, y0);
    var i0 = Math.max(0, Math.floor(a0[0] / B)), i1 = Math.min(BN-1, Math.floor(a1[0] / B));
    var j0 = Math.max(0, Math.floor(a0[1] / B)), j1 = Math.min(BN-1, Math.floor(a1[1] / B));
    for(var j = j0; j <= j1; j++) for(var i = i0; i <= i1; i++) list[j*BN + i].push(idx);
  }
  for(k = 0; k < nt; k++){
    var o = k*9, x0 = Math.min(tri[o], tri[o+3], tri[o+6]), x1 = Math.max(tri[o], tri[o+3], tri[o+6]);
    var y0 = Math.min(tri[o+1], tri[o+4], tri[o+7]), y1 = Math.max(tri[o+1], tri[o+4], tri[o+7]);
    put(bt, k, x0, y0, x1, y1);
  }
  for(h = 0; h < hn.length; h++) put(bh, h, hb[h*6], hb[h*6+1], hb[h*6+3], hb[h*6+4]);
  M.B = B; M.BN = BN; M.bTri = bt; M.bHull = bh; M.bSeen = new Uint32Array(BN*BN); M.bStamp = 0;
  return M;
}
function m3Col(M, kind){
  if(!M[kind]){ if(kind === "sky") M.skyArr(); else M[kind] = M.cols(M.J[kind]); }
  return M[kind];
}
// ---------- точные проверки (ед. игры) ----------
function m3SegTri(M, k, ax, ay, az, dx, dy, dz){   // отрезок A + t·D, t ∈ [0, 1] → t или -1 (Мёллер — Трумбор)
  var T = M.tri, o = k*9;
  var e1x = T[o+3]-T[o], e1y = T[o+4]-T[o+1], e1z = T[o+5]-T[o+2], e2x = T[o+6]-T[o], e2y = T[o+7]-T[o+1], e2z = T[o+8]-T[o+2];
  var px = dy*e2z - dz*e2y, py = dz*e2x - dx*e2z, pz = dx*e2y - dy*e2x, det = e1x*px + e1y*py + e1z*pz;
  if(det > -1e-9 && det < 1e-9) return -1;
  var inv = 1/det, sx = ax-T[o], sy = ay-T[o+1], sz = az-T[o+2], u = (sx*px + sy*py + sz*pz) * inv;
  if(u < 0 || u > 1) return -1;
  var qx = sy*e1z - sz*e1y, qy = sz*e1x - sx*e1z, qz = sx*e1y - sy*e1x, v = (dx*qx + dy*qy + dz*qz) * inv;
  if(v < 0 || u + v > 1) return -1;
  var t = (e2x*qx + e2y*qy + e2z*qz) * inv;
  return (t >= 0 && t <= 1) ? t : -1;
}
function m3SegHullSpan(M, h, ax, ay, az, dx, dy, dz){   // → {t0, t1, pl} (вход и выход в выпуклом блоке) или null
  var P = M.hullP, t0 = 0, t1 = 1, pl = -1;
  for(var q = M.hullOff[h]; q < M.hullOff[h+1]; q++){
    var nx = P[q*4], ny = P[q*4+1], nz = P[q*4+2], d = P[q*4+3];
    var s = nx*ax + ny*ay + nz*az - d, v = nx*dx + ny*dy + nz*dz;
    if(v === 0){ if(s > 0) return null; continue; }
    var t = -s / v;
    if(v < 0){ if(t > t0){ t0 = t; pl = q; } } else if(t < t1) t1 = t;
    if(t0 > t1) return null;
  }
  return {t0: t0, t1: t1, pl: pl};
}
function m3SegHull(M, h, ax, ay, az, dx, dy, dz){   // → [t входа, номер плоскости] или null
  var sp = m3SegHullSpan(M, h, ax, ay, az, dx, dy, dz);
  return sp ? [sp.t0, sp.pl] : null;
}
function m3TraceSolids(M, ax, ay, az, bx, by, bz, kind, maxHits, earlyStopThick){
  if(!M) return [];
  var dx = bx - ax, dy = by - ay, dz = bz - az;
  var k2 = M.unit / M.cell;
  var wax = M.X0 + ax * k2, way = M.Y0 - ay * k2, wdx = dx * k2, wdy = -dy * k2;
  var lenU = Math.sqrt(wdx*wdx + wdy*wdy + dz*dz);
  if(lenU < 1) return [];
  if(!m3Cast(M, ax, ay, az, bx, by, bz, kind || "sight", false)) return [];
  var epsT = Math.min(0.02, 0.35 / lenU), limit = maxHits || 12, out = [], tCur = 0;
  var maxThick = (typeof WB_RULES !== "undefined" && WB_RULES && WB_RULES.max_thick) || 90;
  function pt(t){ return {x: ax + dx*t, y: ay + dy*t, z: az + dz*t}; }
  function isThinTriMat(s){
    var m = String(s || "").toLowerCase();
    return m.indexOf("glass") >= 0 || m.indexOf("chainlink") >= 0 || m.indexOf("vent") >= 0 ||
      m.indexOf("wood") >= 0 || m.indexOf("cardboard") >= 0 || m.indexOf("sheetrock") >= 0 ||
      m.indexOf("plastic") >= 0 || m.indexOf("metalpanel") >= 0 ||
      m.indexOf("barrel") >= 0 || m.indexOf("ladder") >= 0;
  }
  for(var step = 0; step < limit && tCur < 1 - 1e-5; step++){
    var p0 = pt(tCur);
    var h = m3CastTS(M, p0.x, p0.y, p0.z, bx, by, bz, kind || "sight", true);
    if(!h || h.t == null) break;
    var tIn = tCur + h.t * (1 - tCur);
    if(h.hull !== undefined || h.fill !== undefined){
      var sp = h.hull !== undefined
        ? m3SegHullSpan(M, h.hull, wax, way, az, wdx, wdy, dz)
        : (M.fill && M.fill[h.fill] ? m3SegPlanesSpan(M.fill[h.fill].p, wax, way, az, wdx, wdy, dz) : null);
      var tOutH = sp ? Math.min(1, Math.max(tIn, sp.t1)) : Math.min(1, tIn + epsT * 8);
      var thH = Math.max(2, (tOutH - tIn) * lenU);
      var aP = pt(tIn), bP = pt(tOutH);
      out.push({t0: tIn, t1: tOutH, thickU: thH, mat: h.mat || "default", prim: h.hull !== undefined ? "hull" : "fill",
        x0: aP.x, y0: aP.y, z0: aP.z, x1: bP.x, y1: bP.y, z1: bP.z});
      if(earlyStopThick > 0 && thH > earlyStopThick) break;
      tCur = Math.max(tIn + epsT, tOutH + epsT);
      continue;
    }
    var tProbe = tIn + epsT;
    if(tProbe < 1 - 1e-5 && h.tri !== undefined){
      var pN = pt(tProbe);
      var h2 = m3CastTS(M, pN.x, pN.y, pN.z, bx, by, bz, kind || "sight", true);
      if(h2 && h2.t != null && h2.tri !== undefined){
        var tNext = tProbe + h2.t * (1 - tProbe);
        var gapU = (tNext - tIn) * lenU;
        var diffThinMat = isThinTriMat(h.mat) && h2.mat !== h.mat && gapU > 20;
        var midP = pt((tIn + tNext) * 0.5);
        var mf = m3Floors(M, midP.x, midP.y);
        var airGap = mf.some(function(fz){ return midP.z >= fz + 8 && midP.z <= fz + 76; });
        if(gapU >= 0.5 && gapU <= maxThick && !diffThinMat && !airGap){
          var aT = pt(tIn), bT = pt(tNext);
          var thT = Math.max(2, gapU);
          out.push({t0: tIn, t1: tNext, thickU: thT, mat: h.mat || "default", prim: "tri",
            x0: aT.x, y0: aT.y, z0: aT.z, x1: bT.x, y1: bT.y, z1: bT.z});
          if(earlyStopThick > 0 && thT > earlyStopThick) break;
          tCur = Math.max(tIn + epsT, tNext + epsT);
          continue;
        }
      }
    }
    var thin = isThinTriMat(h.mat);
    var leafThick = thin ? (String(h.mat || "").toLowerCase().indexOf("glass") >= 0 || String(h.mat || "").toLowerCase().indexOf("chainlink") >= 0 ? 2 : 8) : (maxThick + 2);
    var tLeafOut = Math.min(1, tIn + leafThick / lenU);
    var aS = pt(tIn), bS = pt(tLeafOut);
    out.push({t0: tIn, t1: tLeafOut, thickU: leafThick, mat: h.mat || "default", prim: h.fill !== undefined ? "fill" : "tri",
      x0: aS.x, y0: aS.y, z0: aS.z, x1: bS.x, y1: bS.y, z1: bS.z});
    if(earlyStopThick > 0 && leafThick > earlyStopThick) break;
    tCur = tIn + epsT;
  }
  return out;
}
// ---------- луч ----------
// 1) столбики (клетка 5 ед.): идём по клеткам линии, в каждой — z линии от входа до выхода против отрезков клетки; ни одного
// пересечения — свободно (столбики пишутся с запасом). 2) Есть пересечение — точная проверка: треугольники и выпуклые блоки
// «корзины» 4×4 клеток против всего отрезка. first: false — только «есть ли преграда», true — первое попадание с нормалью
// (Р7, 27.11) луч считает ядро Rust (tools/r7/kernels, WASM — в странице, Worker и Node одно и то же), бит в бит с эталоном m3CastTS
// (тело прежнее, остаётся); виды sight / nade / sky — ядро, иной вид или иная геометрия — эталон. Режимы — r7Mode
function m3Cast(M, ax, ay, az, bx, by, bz, kind, first){
  if(R7.mode !== "ts" && M === R7.M){ var k = R7_KIND[kind]; if(k !== undefined) return r7Cast(M, k, ax, ay, az, bx, by, bz, kind, first); }
  return m3CastTS(M, ax, ay, az, bx, by, bz, kind, first);
}
function m3CastTS(M, ax, ay, az, bx, by, bz, kind, first){
  var C = m3Col(M, kind), st = C.st, LO = C.lo, HI = C.hi, W = M.W, flag = kind === "nade" ? 2 : 1;
  var cx = ax / M.cell, cy = ay / M.cell, ex = bx / M.cell, ey = by / M.cell;
  var k2 = M.unit / M.cell, wax = M.X0 + ax * k2, way = M.Y0 - ay * k2, wdx = (bx - ax) * k2, wdy = -(by - ay) * k2, wdz = bz - az;
  var dx = ex - cx, dy = ey - cy, dz = bz - az;
  var i = Math.floor(cx), j = Math.floor(cy), ei = Math.floor(ex), ej = Math.floor(ey);
  var sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  var tdx = dx !== 0 ? Math.abs(1/dx) : Infinity, tdy = dy !== 0 ? Math.abs(1/dy) : Infinity;
  var tmx = dx !== 0 ? ((dx > 0 ? i + 1 - cx : cx - i) * tdx) : Infinity, tmy = dy !== 0 ? ((dy > 0 ? j + 1 - cy : cy - j) * tdy) : Infinity;
  var t0 = 0, stamp = ++M.bStamp, best = null, rzl = Math.min(az, bz) - 0.5, rzh = Math.max(az, bz) + 0.5;   // (А6) высоты всего отрезка
  if(stamp > 4e9){ M.bSeen.fill(0); M.bStamp = stamp = 1; }
  for(var guard = 0; guard < 4*W; guard++){
    var t1 = Math.min(tmx, tmy, 1);
    if(best && best.t < t0) break;
    if(i >= 0 && j >= 0 && i < W && j < W){
      var za = az + dz*t0, zb = az + dz*t1, zl = za < zb ? za : zb, zh = za < zb ? zb : za, c = j*W + i;
      for(var q = st[c]; q < st[c+1]; q++){
        if(LO[q] > zh || HI[q] < zl) continue;
        var b = Math.floor(j / M.B) * M.BN + Math.floor(i / M.B);
        if(M.bSeen[b] === stamp) break;
        M.bSeen[b] = stamp;
        var lt = M.bTri[b], lh = M.bHull[b];
        for(var n = 0; n < lt.length; n++){
          var k = lt[n]; if(!(M.triFlag[k] & flag) || M.triZ[k*2] > rzh || M.triZ[k*2+1] < rzl) continue;
          var t = m3SegTri(M, k, wax, way, az, wdx, wdy, wdz);
          if(t >= 0){ if(!first) return {t: t}; if(!best || t < best.t) best = {t: t, tri: k}; }
        }
        for(n = 0; n < lh.length; n++){
          var h = lh[n]; if(!(M.hullFlag[h] & flag)) continue;
          var r = m3SegHull(M, h, wax, way, az, wdx, wdy, wdz);
          if(r){ if(!first) return {t: r[0]}; if(!best || r[0] < best.t) best = {t: r[0], hull: h, plane: r[1]}; }
        }
        break;
      }
    }
    if((i === ei && j === ej) || t1 >= 1) break;
    if(tmx < tmy){ t0 = tmx; tmx += tdx; i += sx; } else { t0 = tmy; tmy += tdy; j += sy; }
  }
  // (v469) сплошные укрытия (m3SolidFill) — мимо столбиков, по отрезку целиком
  var FL = M.fill || [];
  for(var fi = 0; fi < FL.length; fi++){ var F = FL[fi], bx0 = F.box;
    if(Math.max(wax, wax + wdx) < bx0[0] || Math.min(wax, wax + wdx) > bx0[3] || Math.max(way, way + wdy) < bx0[1] || Math.min(way, way + wdy) > bx0[4] || rzh < bx0[2] || rzl > bx0[5]) continue;
    var tf = m3SegPlanes(F.p, wax, way, az, wdx, wdy, wdz);
    if(tf >= 0){ if(!first) return {t: tf}; if(!best || tf < best.t) best = {t: tf, fill: fi}; }
  }
  if(best && first){   // нормаль — в ед. игры (y игры противоположен y радара), навстречу лучу
    if(best.tri !== undefined){
      var T = M.tri, o = best.tri*9;
      var e1x = T[o+3]-T[o], e1y = T[o+4]-T[o+1], e1z = T[o+5]-T[o+2], e2x = T[o+6]-T[o], e2y = T[o+7]-T[o+1], e2z = T[o+8]-T[o+2];
      var nx = e1y*e2z - e1z*e2y, ny = e1z*e2x - e1x*e2z, nz = e1x*e2y - e1y*e2x, L = DM.hypot3(nx, ny, nz) || 1;
      if(nx*wdx + ny*wdy + nz*wdz > 0){ nx = -nx; ny = -ny; nz = -nz; }
      best.nx = nx/L; best.ny = ny/L; best.nz = nz/L; best.mat = M.mats[M.triMat[best.tri]];
    } else if(best.fill !== undefined){ best.nx = 0; best.ny = 0; best.nz = 1; best.mat = "wood"; }
    else {
      var P = M.hullP, p = best.plane < 0 ? M.hullOff[best.hull] : best.plane;
      best.nx = P[p*4]; best.ny = P[p*4+1]; best.nz = P[p*4+2]; best.mat = M.mats[M.hullMat[best.hull]];
    }
  }
  return best;
}
function m3Line(M, ax, ay, az, bx, by, bz, kind){ return !m3Cast(M, ax, ay, az, bx, by, bz, kind || "sight", false); }
function m3Hit(M, ax, ay, az, bx, by, bz, kind){ return m3Cast(M, ax, ay, az, bx, by, bz, kind || "nade", true); }
function m3Cell(M, x, y){ var i = Math.floor(x / M.cell), j = Math.floor(y / M.cell); return (i < 0 || j < 0 || i >= M.W || j >= M.W) ? -1 : j*M.W + i; }
function m3Floors(M, x, y){
  var c = m3Cell(M, x, y), F = M.floors, o = []; if(c < 0) return o;
  for(var q = F.st[c]; q < F.st[c+1]; q++) o.push(F.z[q]); return o;
}
function m3FloorKinds(M, x, y){
  var c = m3Cell(M, x, y), F = M.floors, o = []; if(c < 0) return o;
  for(var q = F.st[c]; q < F.st[c+1]; q++) o.push(F.kind[q]); return o;
}
function m3FloorAt(M, x, y, z){
  var f = m3Floors(M, x, y), best = null; for(var q = 0; q < f.length; q++) if(f[q] <= z + 18 && (best === null || f[q] > best)) best = f[q];
  return best;
}
// ---------- «внутри стены» по геометрии (вместо стен радара) ----------
// клетка твёрдая, если в ней нет ни одного этажа геометрии (пол, на котором можно стоять) и нет участка навмеша (по навмешу
// ходят — он главный: 0,55 % его точек у края стен попадают в клетку без этажа). Сетка — при первом вопросе.
var M3_SOLID = null;
function m3SolidGrid(){
  if(M3_SOLID) return M3_SOLID;
  var M = m3(), W = M.W, C = M.cell, F = M.floors, S = new Uint8Array(W*W);
  for(var c = 0; c < W*W; c++) S[c] = F.st[c+1] > F.st[c] ? 0 : 1;
  NAVAREAS.forEach(function(a){
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    a.points.forEach(function(p){ if(p.x < x0) x0 = p.x; if(p.y < y0) y0 = p.y; if(p.x > x1) x1 = p.x; if(p.y > y1) y1 = p.y; });
    var i0 = Math.max(0, Math.floor(x0/C)), i1 = Math.min(W-1, Math.floor(x1/C)), j0 = Math.max(0, Math.floor(y0/C)), j1 = Math.min(W-1, Math.floor(y1/C));
    for(var j = j0; j <= j1; j++) for(var i = i0; i <= i1; i++) if(S[j*W + i] && pointInPoly((i+0.5)*C, (j+0.5)*C, a.points)) S[j*W + i] = 0;
  });
  return (M3_SOLID = S);
}
function m3Solid(x, y){
  var M = m3(), c = m3Cell(M, x, y); if(c < 0) return true;
  return m3SolidGrid()[c] === 1;
}
// отрезок проходит через твёрдую клетку → край клетки, через который вошёл ([x1,y1,x2,y2] — как отрезок стены), иначе null.
// Для ходьбы и «откуда простреливается» (paths, zone-danger); гранаты с 30.10 — m3NadeTrace (раньше отскок гранаты шёл от этих краёв). Твёрдые клетки в начале отрезка не считаются: кто уже «в стене» (щель у края), выходит из неё
function m3SolidHit(ax, ay, bx, by){
  var M = m3(), S = m3SolidGrid(), W = M.W, C = M.cell;
  var cx = ax / C, cy = ay / C, ex = bx / C, ey = by / C, dx = ex - cx, dy = ey - cy;
  var i = Math.floor(cx), j = Math.floor(cy), ei = Math.floor(ex), ej = Math.floor(ey);
  var sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
  var tdx = dx !== 0 ? Math.abs(1/dx) : Infinity, tdy = dy !== 0 ? Math.abs(1/dy) : Infinity;
  var tmx = dx !== 0 ? ((dx > 0 ? i + 1 - cx : cx - i) * tdx) : Infinity, tmy = dy !== 0 ? ((dy > 0 ? j + 1 - cy : cy - j) * tdy) : Infinity;
  var out = !(i >= 0 && j >= 0 && i < W && j < W && S[j*W + i]);
  for(var guard = 0; guard < 4*W; guard++){
    if(i === ei && j === ej) return null;
    var vert = tmx < tmy;
    if(vert){ tmx += tdx; i += sx; } else { tmy += tdy; j += sy; }
    if(i < 0 || j < 0 || i >= W || j >= W) return null;
    if(!S[j*W + i]){ out = true; continue; }
    if(out){
      if(vert){ var xe = (sx > 0 ? i : i + 1) * C; return [xe, j*C, xe, (j+1)*C]; }
      var ye = (sy > 0 ? j : j + 1) * C; return [i*C, ye, (i+1)*C, ye];
    }
  }
  return null;
}
// ---------- радар ↔ ед. игры (физика гранаты считает в ед. игры: x, y игры; y игры противоположен y радара) ----------
function m3Game(M, x, y){ var k = M.unit / M.cell; return [M.X0 + x * k, M.Y0 - y * k]; }
function m3Radar(M, X, Y){ var k = M.cell / M.unit; return [(X - M.X0) * k, (M.Y0 - Y) * k]; }
// ---------- луч гранаты с размером — trace для физики гранаты (flight), всё в ед. игры ----------
// (физика гранат, 30.10) граната — кубик ±r (не точка): движение A → B кубика против геометрии маски 'nade' (треугольники, выпуклые
// блоки, сплошные укрытия). Как трасса кубика в Source: каждая плоскость препятствия отодвигается на опору кубика r·(|nx|+|ny|+|nz|),
// и отрезок центра режется о получившийся выпуклый объём. Блок — его плоскости + 6 плоскостей охвата («скосы», как у Source);
// треугольник — тонкая пластина: плоскость с двух сторон, 3 плоскости рёбер и 6 плоскостей охвата. Точно для граней и осевых
// рёбер, у косых рёбер — с запасом ≤ r·(√3 − 1) (кубик касается чуть раньше, не позже — сквозь не проходит).
// Сквозь тонкое не пролетает при любой скорости: режется весь отрезок хода, а не точки по тикам.
// Начало чуть внутри (≤ M3_SKIN — после прошлого касания) и движение внутрь — касание в t = 0; глубже — граната выходит
// (не застревает в геометрии, где оказалась не по своей вине). Неба нет (В2б: у Mirage небо ниже смоков про, у Ancient его нет).
// → null или {f: доля пути 0..1, n: [nx, ny, nz] нормаль навстречу ходу, mat, sky: false, prim: 'tri'|'hull'|'fill'}
var M3_SKIN = 0.25;
function m3NadeTrace(M, A, B, r, surface){
  r = r || 0;
  var ax = A[0], ay = A[1], az = A[2], dx = B[0] - ax, dy = B[1] - ay, dz = B[2] - az;
  // (этап 3, скорость) плоскости треугольника / блока считаются один раз и хранятся (M.nTriPl, M.nHullPl, F.pl): то же число, без
  // пересчёта и новых массивов на каждый ход каждой гранаты; ответ — бит в бит прежний
  if(!M.nTriSeen){ M.nTriSeen = new Uint32Array(M.triFlag.length); M.nHullSeen = new Uint32Array(M.hullFlag.length); M.nStamp = 0; M.nTriPl = new Map(); M.nHullPl = [];
    M.nDenseTri = []; M.nDenseTriCount = 0;
    var T0 = M.tri, nt = M.triFlag.length, XY = M.nTriXY = new Float32Array(nt*4);   // охват треугольника по x, y (один раз)
    for(var kk = 0; kk < nt; kk++){ var oo = kk*9; XY[kk*4] = Math.min(T0[oo], T0[oo+3], T0[oo+6]); XY[kk*4+1] = Math.max(T0[oo], T0[oo+3], T0[oo+6]);
      XY[kk*4+2] = Math.min(T0[oo+1], T0[oo+4], T0[oo+7]); XY[kk*4+3] = Math.max(T0[oo+1], T0[oo+4], T0[oo+7]); } }
  var stamp = ++M.nStamp; if(stamp > 4e9){ M.nTriSeen.fill(0); M.nHullSeen.fill(0); M.nStamp = stamp = 1; }
  var x0 = Math.min(ax, B[0]) - r, x1 = Math.max(ax, B[0]) + r, y0 = Math.min(ay, B[1]) - r, y1 = Math.max(ay, B[1]) + r;
  var z0 = Math.min(az, B[2]) - r, z1 = Math.max(az, B[2]) + r;
  var BU = M.unit * M.B, BN = M.BN;
  // Перекрывающиеся срезы по Z нужны только плотным корзинам. Срез
  // хранит кандидатов в исходном порядке, точный отсев остаётся ниже.
  var level = Math.floor(z0/32), slabLow = level*32, slabHigh = slabLow + 64, inSlab = z1 <= slabHigh;
  var i0 = Math.max(0, Math.floor((x0 - M.X0) / BU)), i1 = Math.min(BN - 1, Math.floor((x1 - M.X0) / BU));
  var j0 = Math.max(0, Math.floor((M.Y0 - y1) / BU)), j1 = Math.min(BN - 1, Math.floor((M.Y0 - y0) / BU));
  var best = null, hb = M.hullBox, xy = M.nTriXY, tz = M.triZ;
  var triSeen = M.nTriSeen, hullSeen = M.nHullSeen, triFlag = M.triFlag, hullFlag = M.hullFlag;
  for(var j = j0; j <= j1; j++) for(var i = i0; i <= i1; i++){
    var b = j*BN + i, lt = M.bTri[b], lh = M.bHull[b];
    if(inSlab && lt.length >= 128){
      var levels = M.nDenseTri[b], subset = levels?.get(level);
      if(!subset){
        if(M.nDenseTriCount >= 4096){ M.nDenseTri.length = 0; M.nDenseTriCount = 0; levels = null; }
        if(!levels) levels = M.nDenseTri[b] = new Map();
        subset = [];
        for(var s=0; s<lt.length; s++){
          var sk = lt[s];
          if((triFlag[sk] & 2) && tz[sk*2] <= slabHigh && tz[sk*2+1] >= slabLow) subset.push(sk);
        }
        levels.set(level,subset); M.nDenseTriCount++;
      }
      lt = subset;
    }
    for(var n = 0; n < lt.length; n++){
      var k = lt[n]; if(!(triFlag[k] & 2) || tz[k*2] > z1 || tz[k*2+1] < z0) continue;
      var k4 = k*4;
      if(xy[k4] > x1 || xy[k4+1] < x0 || xy[k4+2] > y1 || xy[k4+3] < y0) continue;
      // Границы одинаковы для всех корзин запроса. Метки нужны только
      // прошедшим отсев примитивам, чтобы не повторять отсечение плоскостями.
      if(triSeen[k] === stamp) continue;
      triSeen[k] = stamp;
      var tp = m3TriPl(M, k), h = tp ? m3BoxPlanes(tp, ax, ay, az, dx, dy, dz, r) : null;
      if(h && (!surface || h[3]*surface > 0.7) && (!best || h[0] < best.f)) best = {f: h[0], n: [h[1], h[2], h[3]], mat: M.mats[M.triMat[k]], sky: false, prim: "tri"};
    }
    for(n = 0; n < lh.length; n++){
      var hh = lh[n]; if(!(hullFlag[hh] & 2)) continue;
      var q6 = hh*6; if(hb[q6] > x1 || hb[q6+3] < x0 || hb[q6+1] > y1 || hb[q6+4] < y0 || hb[q6+2] > z1 || hb[q6+5] < z0) continue;
      if(hullSeen[hh] === stamp) continue;
      hullSeen[hh] = stamp;
      var pl = M.nHullPl[hh];
      if(!pl){ pl = []; for(var q = M.hullOff[hh]; q < M.hullOff[hh+1]; q++) pl.push(M.hullP[q*4], M.hullP[q*4+1], M.hullP[q*4+2], M.hullP[q*4+3]);
        m3BevelPush(pl, hb[q6], hb[q6+1], hb[q6+2], hb[q6+3], hb[q6+4], hb[q6+5]); M.nHullPl[hh] = pl; }
      var h2 = m3BoxPlanes(pl, ax, ay, az, dx, dy, dz, r);
      if(h2 && (!surface || h2[3]*surface > 0.7) && (!best || h2[0] < best.f)) best = {f: h2[0], n: [h2[1], h2[2], h2[3]], mat: M.mats[M.hullMat[hh]], sky: false, prim: "hull"};
    }
  }
  var FL = M.fill || [];
  for(var fi = 0; fi < FL.length; fi++){ var F = FL[fi], bx = F.box;
    if(bx[0] > x1 || bx[3] < x0 || bx[1] > y1 || bx[4] < y0 || bx[2] > z1 || bx[5] < z0) continue;
    var pf = F.pl; if(!pf){ pf = []; F.p.forEach(function(p){ pf.push(p[0], p[1], p[2], p[3]); }); m3BevelPush(pf, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5]); F.pl = pf; }
    var h3 = m3BoxPlanes(pf, ax, ay, az, dx, dy, dz, r);
    if(h3 && (!surface || h3[3]*surface > 0.7) && (!best || h3[0] < best.f)) best = {f: h3[0], n: [h3[1], h3[2], h3[3]], mat: "wood", sky: false, prim: "fill"};
  }
  return best;
}
function m3InsideHull(pl, ax, ay, az, r){
  for(var q = 0; q < pl.length; q += 4){
    var nx = pl[q], ny = pl[q+1], nz = pl[q+2], d = pl[q+3] + r*(Math.abs(nx) + Math.abs(ny) + Math.abs(nz));
    if(nx*ax + ny*ay + nz*az - d > -M3_SKIN) return false;
  }
  return true;
}
function m3InsideSolid(M, X, Y, Z, crouch){
  if(!M || !M.hullFlag) return false;
  var BU = M.unit * M.B, BN = M.BN, r = 16;
  var i0 = Math.max(0, Math.min(BN - 1, Math.floor((X - r - M.X0) / BU)));
  var i1 = Math.max(0, Math.min(BN - 1, Math.floor((X + r - M.X0) / BU)));
  var j0 = Math.max(0, Math.min(BN - 1, Math.floor((M.Y0 - (Y + r)) / BU)));
  var j1 = Math.max(0, Math.min(BN - 1, Math.floor((M.Y0 - (Y - r)) / BU)));
  var hb = M.hullBox, hullFlag = M.hullFlag, txy = M.triXY;
  var zPts = crouch ? [Z + 20, Z + 38] : [Z + 20, Z + 44, Z + 56];
  var checkedH = {}, checkedT = {};
  for(var jb = j0; jb <= j1; jb++) for(var ib = i0; ib <= i1; ib++){
    var bIdx = jb * BN + ib;
    var lh = M.bHull[bIdx] || [];
    for(var n = 0; n < lh.length; n++){
      var hh = lh[n]; if(checkedH[hh] || !(hullFlag[hh] & 2)) continue;
      checkedH[hh] = 1;
      var q6 = hh*6;
      if(hb[q6] > X + r || hb[q6+3] < X - r || hb[q6+1] > Y + r || hb[q6+4] < Y - r) continue;
      var pl = M.nHullPl && M.nHullPl[hh];
      if(!pl){ pl = []; for(var q = M.hullOff[hh]; q < M.hullOff[hh+1]; q++) pl.push(M.hullP[q*4], M.hullP[q*4+1], M.hullP[q*4+2], M.hullP[q*4+3]);
        m3BevelPush(pl, hb[q6], hb[q6+1], hb[q6+2], hb[q6+3], hb[q6+4], hb[q6+5]); if(M.nHullPl) M.nHullPl[hh] = pl; }
      for(var zi = 0; zi < zPts.length; zi++){
        if(zPts[zi] >= hb[q6+2] - r && zPts[zi] <= hb[q6+5] + r && m3InsideHull(pl, X, Y, zPts[zi], r)) return true;
      }
    }
    var lt = (M.bTri && M.bTri[bIdx]) || [];
    for(var ti = 0; ti < lt.length; ti++){
      var tk = lt[ti]; if(checkedT[tk]) continue;
      checkedT[tk] = 1;
      var k4 = tk * 4;
      if(txy && (txy[k4] > X + r || txy[k4+1] < X - r || txy[k4+2] > Y + r || txy[k4+3] < Y - r)) continue;
      var tp = m3TriPl(M, tk);
      if(!tp) continue;
      for(var zt = 0; zt < zPts.length; zt++){
        if(m3InsideHull(tp, X, Y, zPts[zt], r - 2)) return true;
      }
    }
  }
  var FL = M.fill || [];
  for(var fi = 0; fi < FL.length; fi++){
    var F = FL[fi], bx = F.box;
    if(bx[0] > X + r || bx[3] < X - r || bx[1] > Y + r || bx[4] < Y - r) continue;
    var pf = F.pl;
    if(!pf){ pf = []; F.p.forEach(function(p){ pf.push(p[0], p[1], p[2], p[3]); }); m3BevelPush(pf, bx[0], bx[1], bx[2], bx[3], bx[4], bx[5]); F.pl = pf; }
    for(var zf = 0; zf < zPts.length; zf++){
      if(zPts[zf] >= bx[2] - r && zPts[zf] <= bx[5] + r && m3InsideHull(pf, X, Y, zPts[zf], r)) return true;
    }
  }
  return false;
}
function m3BevelPush(pl, x0, y0, z0, x1, y1, z1){ pl.push(1, 0, 0, x1, -1, 0, 0, -x0, 0, 1, 0, y1, 0, -1, 0, -y0, 0, 0, 1, z1, 0, 0, -1, -z0); }
// отрезок центра A + t·D против выпуклого объёма (плоскости [nx, ny, nz, d] подряд, внутри — n·x ≤ d), каждая отодвинута на опору
// кубика r → [t, nx, ny, nz] (плоскость входа) или null
function m3BoxPlanes(pl, ax, ay, az, dx, dy, dz, r){
  var t0 = -Infinity, t1 = Infinity, e = -1, sE = 0;
  for(var q = 0; q < pl.length; q += 4){
    var nx = pl[q], ny = pl[q+1], nz = pl[q+2], d = pl[q+3] + r*(Math.abs(nx) + Math.abs(ny) + Math.abs(nz));
    var s = nx*ax + ny*ay + nz*az - d, v = nx*dx + ny*dy + nz*dz;
    if(v === 0){ if(s > 0) return null; continue; }
    var t = -s / v;
    if(v < 0){ if(t > t0){ t0 = t; e = q; sE = s; } } else if(t < t1) t1 = t;
    if(t0 > t1) return null;
  }
  if(e < 0 || t0 > 1 || t1 < 0) return null;
  if(t0 < 0){ if(sE < -M3_SKIN) return null; t0 = 0; }   // начало внутри: чуть — касание сейчас, глубоко — выходит
  return [t0, pl[e], pl[e+1], pl[e+2]];
}
// плоскости треугольника k (без опоры кубика) — из хранилища, первый раз — m3TriPlanes; null — вырожденный
// (Р6, 27.11) память между матчами: ленивые плоскости треугольников и блоков (nTriPl, nHullPl) — ответ функции от неизменяемой геометрии;
// новый матч начинает с пустых — куча возвращается к уровню после загрузки (Ancient: ~91 тыс. записей ≈ 100 МБ к 20 000 тикам, растёт до числа
// треугольников). Игра та же: m3TriPl / m3HullPl считают заново то же число (проверка — отпечатки, rebuild/R6_SPEED.md)
function m3MatchRelease(){ var M = typeof M3 !== "undefined" ? M3 : null; if(M && M.nTriPl){ M.nTriPl.clear(); M.nHullPl.length = 0; M.nDenseTri.length = 0; M.nDenseTriCount = 0; } if(M && M._fcCache) M._fcCache.clear(); }
// (Р6 К-10б, 27.11) рост памяти внутри матча: запись — 44 числа (~0,4 КБ), у Ancient к концу матча ~449 тыс. записей; хранилище ограничено
// M3_TRIPL_MAX записями (полное — очищается, как PATHQ). Плоскости — функция неизменного треугольника, пересчёт даёт те же биты: на игру
// предел не влияет (проектное число размера памяти, не поведения; отпечатки — rebuild/R6_R7.md)
var M3_TRIPL_MAX = 65536;
function m3TriPl(M, k){
  var p = M.nTriPl.get(k);
  if(p === undefined){
    p = m3TriPlanes(M.tri, k*9);
    if(M.nTriPl.size >= M3_TRIPL_MAX){
      var nDrop = 0;
      for(var dk of M.nTriPl.keys()){ M.nTriPl.delete(dk); if(++nDrop >= 8192) break; }
    }
    M.nTriPl.set(k, p);
  }
  return p;
}
// треугольник (вершины T[o..o+8]) как пластина: плоскость с двух сторон, рёбра, охват → как m3BoxPlanes
function m3BoxTri(T, o, ax, ay, az, dx, dy, dz, r){ var pl = m3TriPlanes(T, o); return pl ? m3BoxPlanes(pl, ax, ay, az, dx, dy, dz, r) : null; }
// Точный 13-осевой SAT для swept AABB (±r) против треугольника (v0, v1, v2):
// нормаль грани ±n, 3 мировые оси (через m3BevelPush) и до 9 пар перпендикуляров (ребро × мировая ось).
function m3TriPlanes(T, o){
  var px = T[o], py = T[o+1], pz = T[o+2], qx = T[o+3], qy = T[o+4], qz = T[o+5], wx = T[o+6], wy = T[o+7], wz = T[o+8];
  var e1x = qx-px, e1y = qy-py, e1z = qz-pz, e2x = wx-px, e2y = wy-py, e2z = wz-pz;
  var nx = e1y*e2z - e1z*e2y, ny = e1z*e2x - e1x*e2z, nz = e1x*e2y - e1y*e2x, L = DM.hypot3(nx, ny, nz);
  if(L < 1e-6) return null;
  nx /= L; ny /= L; nz /= L;
  var d = nx*px + ny*py + nz*pz, pl = [nx, ny, nz, d, -nx, -ny, -nz, -d];
  m3BevelPush(pl, Math.min(px, qx, wx), Math.min(py, qy, wy), Math.min(pz, qz, wz), Math.max(px, qx, wx), Math.max(py, qy, wy), Math.max(pz, qz, wz));
  var E = [e1x, e1y, e1z, wx-qx, wy-qy, wz-qz, px-wx, py-wy, pz-wz];
  for(var ei = 0; ei < 3; ei++){
    var ex = E[ei*3], ey = E[ei*3+1], ez = E[ei*3+2];
    for(var ai = 0; ai < 3; ai++){
      var ax = ai === 0 ? 0 : (ai === 1 ? -ez : ey);
      var ay = ai === 0 ? ez : (ai === 1 ? 0 : -ex);
      var az = ai === 0 ? -ey : (ai === 1 ? ex : 0);
      var al = DM.hypot3(ax, ay, az);
      if(al < 1e-6) continue;
      ax /= al; ay /= al; az /= al;
      var d0 = ax*px + ay*py + az*pz, d1 = ax*qx + ay*qy + az*qz, d2 = ax*wx + ay*wy + az*wz;
      pl.push(ax, ay, az, Math.max(d0, d1, d2), -ax, -ay, -az, -Math.min(d0, d1, d2));
    }
  }
  return pl;
}
if(typeof module !== "undefined" && module.exports) module.exports = {zInflate: zInflate, m3Load: m3Load, m3Line: m3Line, m3Hit: m3Hit,
  m3Floors: m3Floors, m3FloorKinds: m3FloorKinds, m3FloorAt: m3FloorAt, m3NadeTrace: m3NadeTrace, m3TraceSolids: m3TraceSolids, m3BoxPlanes: m3BoxPlanes,
  m3BoxTri: m3BoxTri, m3Cell: m3Cell, m3Game: m3Game, m3Radar: m3Radar};

// ---------- (Р7, 27.11) ядра Rust: загрузка и режимы ----------
// Одна библиотека tools/r7/kernels (Rust) → WASM: байты вставляет сборка на место метки (src/gamesrc.py, файл tools/r7/kernels/wasm/*.wasm,
// его воспроизводимость — задание ПК r7). Ядро подключается в конце загрузки (coreLoadEnd → r7Start): расчёты загрузки (прострелы, граф)
// остаются на TS — ядро там не принято (передача геометрии дороже выигрыша; замеры — rebuild/R6_R7.md). Режим R7.mode:
//   "speed"  — отвечает ядро (луч m3Cast, путь zoneDijkstra);
//   "shadow" — считают и ядро, и эталон на TS, игра идёт по эталону, расхождения — R7.bad / R7.first (проверка Э2 в любой среде);
//   "ts"     — только эталон (временный переключатель этапа Р7; среда без WebAssembly — тоже он).
// Вне состояния игры: ядро — функция данных карты и запроса; его память (метки обхода, продолжение поиска пути) повторяет кэши JS.
var R7_WASM = "@@R7WASM@@";
var R7 = {mode: "ts", K: null, M: null, out: null, n: 0, bad: 0, first: null};
var R7_KIND = {sight: 0, nade: 1, sky: 2};
function r7Start(){
  if(R7.K || typeof WebAssembly === "undefined" || R7_WASM.length < 64) return;
  var s = atob(R7_WASM), u = new Uint8Array(s.length);
  for(var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  R7.K = new WebAssembly.Instance(new WebAssembly.Module(u), {}).exports;
  R7.mode = "speed";
  r7GeoUp(m3());
}
// режим ("speed" | "shadow" | "ts"): команда инструментов и страницы (?r7=ts|shadow); счётчики расхождений — заново
function r7Mode(m){ if(m !== "ts" && !R7.K) return R7.mode; R7.mode = m; R7.bad = 0; R7.first = null; R7.n = 0; return R7.mode; }
function r7Put(u8){ var K = R7.K, p = K.r7_alloc(u8.byteLength); new Uint8Array(K.memory.buffer, p, u8.byteLength).set(u8); return p; }
function r7Set(f, a){ var u8 = new Uint8Array(a.buffer, a.byteOffset, a.byteLength), p = r7Put(u8); R7.K.r7_geo_set(f, p, u8.byteLength); R7.K.r7_free(p, u8.byteLength); }
function r7Flat(L){ var off = new Uint32Array(L.length + 1), n = 0, i, j, o = 0; for(i = 0; i < L.length; i++){ off[i] = n; n += L[i].length; } off[L.length] = n;
  var v = new Uint32Array(n); for(i = 0; i < L.length; i++) for(j = 0; j < L[i].length; j++) v[o++] = L[i][j]; return [off, v]; }
// геометрия карты — в ядро один раз (столбики всех видов, укрытия — те же ленивые данные, что строит m3Col / m3SolidFill)
function r7GeoUp(M){
  var K = R7.K; R7.M = null; if(!K || !M) return;
  m3Col(M, "sight"); m3Col(M, "nade"); m3Col(M, "sky"); if(!M.fill) m3SolidFill(M);
  K.r7_geo_init(M.W, M.cell, M.unit, M.X0, M.Y0, M.B, M.BN);
  var bt = r7Flat(M.bTri), bh = r7Flat(M.bHull);
  r7Set(0, M.tri); r7Set(1, M.triFlag); r7Set(2, M.triZ); r7Set(3, bt[0]); r7Set(4, bt[1]); r7Set(5, bh[0]); r7Set(6, bh[1]);
  r7Set(7, M.hullP); r7Set(8, M.hullOff); r7Set(9, M.hullFlag); r7Set(19, M.hullBox);
  [M.sight, M.nade, M.sky].forEach(function(c, k){ r7Set(10 + 3*k, c.st); r7Set(11 + 3*k, c.lo); r7Set(12 + 3*k, c.hi); });
  var F = M.fill || [], fv = [F.length];
  F.forEach(function(f){ fv.push.apply(fv, f.box); fv.push(f.p.length); f.p.forEach(function(q){ fv.push(q[0], q[1], q[2], q[3]); }); });
  var a = new Float64Array(fv), p = r7Put(new Uint8Array(a.buffer)); K.r7_geo_fill(p, a.length); K.r7_free(p, a.byteLength);
  K.r7_geo_ready(); R7.out = null; R7.M = M;
}
function r7CastK(M, k, ax, ay, az, bx, by, bz, first){
  var K = R7.K, v = K.r7_cast(k, ax, ay, az, bx, by, bz, first ? 1 : 0), o, r;
  if(v === 0) return null;
  if(!R7.out || R7.out.buffer !== K.memory.buffer) R7.out = new Float64Array(K.memory.buffer, K.r7_out(), 7);
  o = R7.out; if(v === 1) return {t: o[1]};
  if(v === 2){ r = {t: o[1], tri: o[2]}; if(first){ r.nx = o[4]; r.ny = o[5]; r.nz = o[6]; r.mat = M.mats[M.triMat[o[2]]]; } return r; }
  if(v === 3){ r = {t: o[1], hull: o[2], plane: o[3]}; if(first){ r.nx = o[4]; r.ny = o[5]; r.nz = o[6]; r.mat = M.mats[M.hullMat[o[2]]]; } return r; }
  r = {t: o[1], fill: o[2]}; if(first){ r.nx = 0; r.ny = 0; r.nz = 1; r.mat = "wood"; } return r;
}
function r7Cast(M, k, ax, ay, az, bx, by, bz, kind, first){
  if(R7.mode === "speed") return r7CastK(M, k, ax, ay, az, bx, by, bz, first);
  var a = m3CastTS(M, ax, ay, az, bx, by, bz, kind, first), b = r7CastK(M, k, ax, ay, az, bx, by, bz, first);
  r7Same(a, b, ["cast", ax, ay, az, bx, by, bz, kind, first]); return a;
}
// сверка ответов (режим shadow): биты чисел (−0, NaN), ключи и их порядок, типы
function r7Eq(a, b){
  if(a === null || b === null || typeof a !== "object" || typeof b !== "object") return Object.is(a, b);
  var ka = Object.keys(a), kb = Object.keys(b); if(ka.length !== kb.length) return false;
  for(var i = 0; i < ka.length; i++) if(ka[i] !== kb[i] || !r7Eq(a[ka[i]], b[kb[i]])) return false;
  return true;
}
function r7Same(a, b, q){ R7.n++; if(r7Eq(a, b)) return; R7.bad++; if(!R7.first) R7.first = {q: q, ts: a, kernel: b}; }
