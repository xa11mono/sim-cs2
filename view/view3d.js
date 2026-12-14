// [хозяева: d3Build] ========== Tactical 3D Rendering v1.0 — только показ ==========
// Симуляцию не затрагивает: читает только bots, smokes, fires, nadesInAir, tracers, bomb, view, MAP.
// Мировые оси сцены: worldUp = +Y (единицы CS2 * 0.4), X и Z = координаты радара 0..2048.
// Азимут солнца az (в градусах, от +Z к +X) и высота el задают мировое направление на солнце:
//   L = normalize([sin(az)*cos(el), sin(el), cos(az)*cos(el)])
var D3_FP_AIM = 0.26, D3_FP_PRATE = 87*Math.PI/180, D3_FP_PEASE = 6;
var D3_TR_SHOT = 58;
var D3_KZ = 0.4;
var D3_CUT = 150;
var D3_FOV = 38 * Math.PI/180;
var D3_LOW = 28;
var D3_HIDE = {"default": 1};
var D3_SOFT = {rock:1, grass:1, mud:1, dirt:1, sand:1, boulder:1, Wood_Tree:1, foliage:1, gravel:1, snow:1};

var D3_STYLES = [{id: "solid", name: "макет", a: 1, ea: 0.25}];
var D3_CUTF = "", D3_ELVS = "", D3_ELFS = "";

var D3 = {
  on: false, xray: false, roofs: true, foliage: true, coll: false, wire: false,
  finOn: true, origOnly: false, finEnv: true, finBase: true,
  qual: "balanced", style: 0, cam: "auto",
  corpse: {}, mode: "view", tgt: null, nadeLast: null, hist: {}, fpId: null, noTags: false,
  gl: null, built: false, failed: null,
  yaw: 0, pitch: 0.95, yawT: 0, pitchT: 0.95, top: false, lock: false,
  tz: null, drag: null, tagEls: {},
  visual: null, visualState: "idle", finish: null, finishState: "idle",
  shadow: null, shadowFinKey: "", collMesh: null, wireData: null,
  chunkLod: null, dirty: true, lastSig: "", theme: null,
  stats: {drawCalls: 0, trisDrawn: 0, lodCounts: [0, 0, 0], chunksVisible: 0, chunksTotal: 0, shadowMs: 0, loadMs: 0, finishLoadMs: 0, finishTris: 0},
  QUALS: {
    performance: {id: "performance", name: "Performance", badge: "P", shadowSize: 0, pcf: 0, lodBias: 0.62, dprMax: 1.0},
    balanced:    {id: "balanced",    name: "Balanced",    badge: "B", shadowSize: 2048, pcf: 1, lodBias: 1.0,  dprMax: 1.5},
    high:        {id: "high",        name: "High",        badge: "H", shadowSize: 4096, pcf: 1, lodBias: 1.45, dprMax: 2.0}
  },
  MAPS: {
    mirage: {
      palette: ["#DEC39B", "#C8AD82", "#B8986E", "#8C6746", "#5E6B74", "#4A748B", "#5B7A4B", "#524941"],
      finishPalette: ["#DEC39B", "#D1B997", "#E1C5A0", "#C5AE8E", "#A99177", "#C2AA89", "#AD9675", "#5B7A4B"],
      sunAzDeg: 135, sunElDeg: 55, sunColor: "#FFF1D6",
      ambientStrength: 0.52, directStrength: 0.75,
      skyColor: "#D8E6F3", groundColor: "#B6A18B", shadowStrength: 0.56,
      overviewBg: "#28333C", overviewBgTop: "#3B4B57", overviewBgBot: "#1F2830", skyHorizon: "#D4E1E5", skyZenith: "#91B6D2", fogColor: "#C2CFD6", edgeFade: [-0.036, 0.125]
    },
    ancient: {
      palette: ["#B9B49E", "#A49F89", "#A49E80", "#76664C", "#6A706C", "#56727A", "#63834C", "#59584B"],
      finishPalette: ["#B9B49E", "#C5C0A9", "#A49F89", "#8A8E7C", "#767A68", "#7D826E", "#656A58", "#63834C"],
      sunAzDeg: 135, sunElDeg: 58, sunColor: "#FFF4E4",
      ambientStrength: 0.60, directStrength: 0.75,
      skyColor: "#E4ECE7", groundColor: "#7D995C", shadowStrength: 0.50,
      overviewBg: "#26302B", overviewBgTop: "#36453E", overviewBgBot: "#1C2420", skyHorizon: "#D4E3DF", skyZenith: "#8DB2C2", fogColor: "#BECECA"
    },
    nuke: {
      palette: ["#D0D6DC", "#8F99A3", "#646E78", "#7E6750", "#4A6178", "#3B7AA8", "#537049", "#363D44"],
      finishPalette: ["#D0D6DC", "#BCC4CC", "#DCE2E8", "#A5AEB8", "#7A848E", "#8A929A", "#6A727A", "#537049"],
      sunAzDeg: 130, sunElDeg: 58, sunColor: "#F5F7FA",
      ambientStrength: 0.50, directStrength: 0.72,
      skyColor: "#DCE8F2", groundColor: "#8A929A", shadowStrength: 0.62,
      overviewBg: "#222A32", overviewBgTop: "#33404D", overviewBgBot: "#1B2228", skyHorizon: "#D6E2EC", skyZenith: "#8DB1CF", fogColor: "#C2CFD9"
    },
    inferno: {
      palette: ["#DBC2A0", "#BDA486", "#9E7E5F", "#875D3E", "#5A636A", "#4A7892", "#587647", "#483E37"],
      finishPalette: ["#DBC2A0", "#CEB392", "#E2CBAE", "#BC9F7E", "#967B5F", "#AE977E", "#8D7760", "#587647"],
      sunAzDeg: 140, sunElDeg: 52, sunColor: "#FFEED2",
      ambientStrength: 0.48, directStrength: 0.74,
      skyColor: "#DCE6EE", groundColor: "#AA937B", shadowStrength: 0.64,
      overviewBg: "#2A2B30", overviewBgTop: "#3B3E46", overviewBgBot: "#1E2025", skyHorizon: "#D8E0E4", skyZenith: "#94B4CD", fogColor: "#C5CED4"
    },
    anubis: {
      palette: ["#DEC89D", "#C7AE80", "#AA8E61", "#856242", "#58666E", "#48818D", "#587849", "#463F36"],
      finishPalette: ["#DEC89D", "#D3BC90", "#E5D0A8", "#C2A87C", "#9E845A", "#B7A282", "#9A876A", "#587849"],
      sunAzDeg: 135, sunElDeg: 62, sunColor: "#FFF3DA",
      ambientStrength: 0.50, directStrength: 0.76,
      skyColor: "#DCE9F2", groundColor: "#B39E81", shadowStrength: 0.62,
      overviewBg: "#252F35", overviewBgTop: "#38464F", overviewBgBot: "#1C2429", skyHorizon: "#D8E4E6", skyZenith: "#8DB4D0", fogColor: "#C4D1D4"
    },
    cache: {
      palette: ["#B9BEC0", "#8A908D", "#6F7671", "#7D664B", "#4F5B63", "#49798F", "#506D46", "#393F3C"],
      finishPalette: ["#B9BEC0", "#A6ACAE", "#C5CACB", "#8F9698", "#6C7274", "#868B83", "#6E736B", "#506D46"],
      sunAzDeg: 135, sunElDeg: 50, sunColor: "#F6F1E6",
      ambientStrength: 0.52, directStrength: 0.68,
      skyColor: "#D6E0E6", groundColor: "#8A8F86", shadowStrength: 0.58,
      overviewBg: "#23292C", overviewBgTop: "#343D42", overviewBgBot: "#1B2023", skyHorizon: "#CDD8DC", skyZenith: "#8CA5B5", fogColor: "#BCC7CC"
    },
    dust2: {
      palette: ["#E2C99E", "#CCB083", "#B49567", "#8D6846", "#606B70", "#4A7D95", "#5C7A4C", "#4B4239"],
      finishPalette: ["#E2C99E", "#D5BC91", "#EAD4AC", "#C4A87C", "#A0855D", "#BC9F79", "#9C8464", "#5C7A4C"],
      sunAzDeg: 135, sunElDeg: 58, sunColor: "#FFF1D4",
      ambientStrength: 0.48, directStrength: 0.76,
      skyColor: "#DCE7F2", groundColor: "#B8A286", shadowStrength: 0.64,
      overviewBg: "#29323A", overviewBgTop: "#3A4752", overviewBgBot: "#1E262D", skyHorizon: "#D8E2E4", skyZenith: "#92B6D1", fogColor: "#C6D1D6"
    }
  }
};

function d3Hex(s, a){
  s = (s || "").trim();
  var m = /^#([0-9a-f]{6})$/i.exec(s);
  var n = m ? parseInt(m[1], 16) : 0x808080;
  return [(n>>16&255)/255, (n>>8&255)/255, (n&255)/255, a == null ? 1 : a];
}
function d3Lin(s){
  var c = typeof s === "string" ? d3Hex(s, 1) : s;
  return [Math.pow(c[0], 2.2), Math.pow(c[1], 2.2), Math.pow(c[2], 2.2)];
}
function d3Tok(name, def){ try{ var v = getComputedStyle(document.documentElement).getPropertyValue(name); return v && v.trim() ? v.trim() : def; }catch(e){ return def; } }

function d3MapId(){
  var m = (typeof MAP !== "undefined" && MAP && (MAP.id || MAP.name)) || document.title || "mirage";
  m = String(m).toLowerCase();
  for(var k in D3.MAPS) if(m.indexOf(k) >= 0) return k;
  return "mirage";
}

function d3Theme(){
  var id = d3MapId(), cfg = D3.MAPS[id] || D3.MAPS.mirage;
  var az = cfg.sunAzDeg * Math.PI / 180, el = cfg.sunElDeg * Math.PI / 180;
  var sx = Math.sin(az) * Math.cos(el), sy = Math.sin(el), sz = Math.cos(az) * Math.cos(el);
  var sl = Math.hypot(sx, sy, sz) || 1;
  var palFlat = new Float32Array(24), finishPalFlat = new Float32Array(24);
  var fpal = cfg.finishPalette || cfg.palette;
  for(var i = 0; i < 8; i++){
    var lc = d3Lin(cfg.palette[i]);
    palFlat[i*3] = lc[0]; palFlat[i*3+1] = lc[1]; palFlat[i*3+2] = lc[2];
    var fc = d3Lin(fpal[i] || cfg.palette[i]);
    finishPalFlat[i*3] = fc[0]; finishPalFlat[i*3+1] = fc[1]; finishPalFlat[i*3+2] = fc[2];
  }
  return {
    id: id, cfg: cfg,
    sunDir: [sx/sl, sy/sl, sz/sl],
    sunLin: d3Lin(cfg.sunColor),
    skyLin: d3Lin(cfg.skyColor),
    groundLin: d3Lin(cfg.groundColor),
    overviewBg: d3Hex(cfg.overviewBg, 1),
    overviewBgLin: d3Lin(cfg.overviewBg),
    ovBgTopLin: d3Lin(cfg.overviewBgTop || cfg.overviewBg),
    ovBgBotLin: d3Lin(cfg.overviewBgBot || cfg.overviewBg),
    skyHorizonLin: d3Lin(cfg.skyHorizon),
    skyZenithLin: d3Lin(cfg.skyZenith),
    fogLin: d3Lin(cfg.fogColor),
    palFlat: palFlat,
    finishPalFlat: finishPalFlat
  };
}

// ---------- Матрицы (столбцами) ----------
function d3Persp(f, a, n, fa){
  var t = 1/Math.tan(f/2), o = new Float32Array(16);
  o[0] = t/a; o[5] = t; o[10] = (fa+n)/(n-fa); o[11] = -1; o[14] = 2*fa*n/(n-fa);
  return o;
}
function d3Ortho(l, r, b, t, n, f){
  var o = new Float32Array(16);
  o[0] = 2/(r-l); o[5] = 2/(t-b); o[10] = -2/(f-n);
  o[12] = -(r+l)/(r-l); o[13] = -(t+b)/(t-b); o[14] = -(f+n)/(f-n); o[15] = 1;
  return o;
}
function d3Look(e, c){
  var zx = e[0]-c[0], zy = e[1]-c[1], zz = e[2]-c[2], l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  var xx = zz, xy = 0, xz = -zx; l = Math.hypot(xx, xz) || 1; xx /= l; xz /= l;
  var yx = zy*xz - zz*xy, yy = zz*xx - zx*xz, yz = zx*xy - zy*xx;
  return new Float32Array([xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx*e[0]+xy*e[1]+xz*e[2]), -(yx*e[0]+yy*e[1]+yz*e[2]), -(zx*e[0]+zy*e[1]+zz*e[2]), 1]);
}
function d3Mul(a, b){
  var o = new Float32Array(16);
  for(var i = 0; i < 4; i++) for(var j = 0; j < 4; j++){
    var s = 0; for(var k = 0; k < 4; k++) s += a[k*4+j]*b[i*4+k]; o[i*4+j] = s;
  }
  return o;
}
function _d3MatTmp(){
  var pool = D3._matPool;
  if(!pool){
    pool = D3._matPool = [];
    for(var pi = 0; pi < 512; pi++) pool.push(new Float32Array(16));
    D3._matPi = 0;
  }
  var m = pool[D3._matPi];
  D3._matPi = (D3._matPi + 1) & 511;
  return m;
}
function d3Model(x, y, z, sx, sy, sz){
  var m = _d3MatTmp();
  m[0]=sx; m[1]=0; m[2]=0; m[3]=0;
  m[4]=0; m[5]=sy; m[6]=0; m[7]=0;
  m[8]=0; m[9]=0; m[10]=sz; m[11]=0;
  m[12]=x; m[13]=y; m[14]=z; m[15]=1;
  return m;
}
function d3Rot(x, y, z, f, lx, ly, lz){
  var c = Math.cos(f), s = Math.sin(f), m = _d3MatTmp();
  m[0]=c*lx; m[1]=0; m[2]=s*lx; m[3]=0;
  m[4]=0; m[5]=ly; m[6]=0; m[7]=0;
  m[8]=-s*lz; m[9]=0; m[10]=c*lz; m[11]=0;
  m[12]=x; m[13]=y; m[14]=z; m[15]=1;
  return m;
}
// Zero-alloc матрица трансформации части тела: M = T(px,py,pz) * Ry(yaw) * Rz(pitchZ) * T(ox,oy,oz) * S(sx,sy,sz)
// Локальные оси модели: +X вперёд, +Y вверх, +Z вправо; поворот вперёд/назад — вокруг Z (pitchZ)
function d3M4Part(out, px, py, pz, yaw, ox, oy, oz, pitchZ, sx, sy, sz){
  var cy = Math.cos(yaw), sy2 = Math.sin(yaw);
  var cp = Math.cos(pitchZ), sp = Math.sin(pitchZ);
  // M_local = Rz(pitchZ) (x' = x*cp - y*sp, y' = x*sp + y*cp) -> Ry(-yaw)? В нашей d3Rot: (x*c - z*s, y, x*s + z*c)
  // То есть направление yaw: +X_loc -> (cos(yaw), 0, sin(yaw)), +Z_loc -> (-sin(yaw), 0, cos(yaw))
  var fx = cy, fz = sy2, rx = -sy2, rz = cy;
  var lx0x = fx*cp, lx0y = sp, lx0z = fz*cp;
  var ly0x = -fx*sp, ly0y = cp, ly0z = -fz*sp;
  out[0] = lx0x*sx; out[1] = lx0y*sx; out[2]  = lx0z*sx; out[3]  = 0;
  out[4] = ly0x*sy; out[5] = ly0y*sy; out[6]  = ly0z*sy; out[7]  = 0;
  out[8] = rx*sz;   out[9] = 0;       out[10] = rz*sz;   out[11] = 0;
  out[12] = px + fx*ox + rx*oz;
  out[13] = py + oy;
  out[14] = pz + fz*ox + rz*oz;
  out[15] = 1;
  return out;
}
function d3M4Bone(out, px, py, pz, yaw, x0, y0, z0, x1, y1, z1, r){
  var fx = Math.cos(yaw), fz = Math.sin(yaw), rx = -fz, rz = fx;
  var wx0 = px + fx*x0 + rx*z0, wy0 = py + y0, wz0 = pz + fz*x0 + rz*z0;
  var wx1 = px + fx*x1 + rx*z1, wy1 = py + y1, wz1 = pz + fz*x1 + rz*z1;
  var dx = wx1 - wx0, dy = wy1 - wy0, dz = wz1 - wz0, len = Math.hypot(dx, dy, dz) || 1e-4;
  var ux = dx/len, uy = dy/len, uz = dz/len;
  // Ориентируем локальную X в сторону взгляда агента (или вверх если смотрит вертикально)
  var refX = Math.abs(ux*fx + uz*fz) > 0.92 ? 0 : fx, refY = Math.abs(ux*fx + uz*fz) > 0.92 ? 1 : 0, refZ = Math.abs(ux*fx + uz*fz) > 0.92 ? 0 : fz;
  var zx = uy*refZ - uz*refY, zy = uz*refX - ux*refZ, zz = ux*refY - uy*refX;
  var zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  var xx = zy*uz - zz*uy, xy = zz*ux - zx*uz, xz = zx*uy - zy*ux;
  out[0] = xx*r; out[1] = xy*r; out[2] = xz*r; out[3] = 0;
  out[4] = dx;   out[5] = dy;   out[6] = dz;   out[7] = 0;
  out[8] = zx*r; out[9] = zy*r; out[10] = zz*r; out[11] = 0;
  out[12] = wx0; out[13] = wy0; out[14] = wz0; out[15] = 1;
  return out;
}
function d3R(n){ var v = Math.sin(n)*43758.5453; return v - Math.floor(v); }

// ---------- Frustum culling ----------
function d3ExtractFrustum(m){
  var p = new Float32Array(24);
  var setP = function(idx, a, b, c, d){
    var l = Math.hypot(a, b, c) || 1;
    p[idx*4] = a/l; p[idx*4+1] = b/l; p[idx*4+2] = c/l; p[idx*4+3] = d/l;
  };
  setP(0, m[3]+m[0], m[7]+m[4], m[11]+m[8],  m[15]+m[12]);
  setP(1, m[3]-m[0], m[7]-m[4], m[11]-m[8],  m[15]-m[12]);
  setP(2, m[3]+m[1], m[7]+m[5], m[11]+m[9],  m[15]+m[13]);
  setP(3, m[3]-m[1], m[7]-m[5], m[11]-m[9],  m[15]-m[13]);
  setP(4, m[3]+m[2], m[7]+m[6], m[11]+m[10], m[15]+m[14]);
  setP(5, m[3]-m[2], m[7]-m[6], m[11]-m[10], m[15]-m[14]);
  return p;
}
function d3AabbInFrustum(fr, aabb){
  for(var i = 0; i < 6; i++){
    var nx = fr[i*4], ny = fr[i*4+1], nz = fr[i*4+2], d = fr[i*4+3];
    var px = nx >= 0 ? aabb[3] : aabb[0];
    var py = ny >= 0 ? aabb[4] : aabb[1];
    var pz = nz >= 0 ? aabb[5] : aabb[2];
    if(nx*px + ny*py + nz*pz + d < 0) return false;
  }
  return true;
}

// ---------- WebGL2 Шейдеры (Linear Lighting + sRGB output) ----------
D3.SHADERS = {
  VIS_VS: "#version 300 es\n" +
  "in vec3 aP; in vec3 aN; in vec2 aA;\n" +
  "uniform mat4 uVP, uLightVP; uniform vec2 uOrg; uniform float uSc; uniform vec3 uEye;\n" +
  "out vec3 vN, vShN, vWorld; flat out float vMat; out float vD; out vec4 vSh;\n" +
  "void main(){\n" +
  "  vec3 pos = vec3(uOrg.x, 0.0, uOrg.y) + aP * uSc;\n" +
  "  vWorld = pos; vN = normalize(aN); vMat = aA.x; vD = distance(pos, uEye);\n" +
  "  vSh = uLightVP * vec4(pos, 1.0);\n" +
  "  vShN = mat3(uLightVP) * vN;\n" +
  "  gl_Position = uVP * vec4(pos, 1.0);\n" +
  "}",
  VIS_FS: "#version 300 es\nprecision highp float;\n" +
  "in vec3 vN, vShN, vWorld; flat in float vMat; in float vD; in vec4 vSh;\n" +
  "uniform vec3 uPal[8], uSunDir, uSunLin, uSkyLin, uGndLin, uFogLin;\n" +
  "uniform float uAmbStr, uDirStr, uShStr, uShadowOn, uPcf, uTexel, uFogAmt;\n" +
  "uniform vec2 uFog; uniform vec4 uEdgeMin, uEdgeMax; uniform vec2 uEdgeFade; uniform vec3 uBackdrop, uBackdropTop, uBackdropBot, uHorizon, uZenith, uEye; uniform vec2 uViewport; uniform float uSkyView, uSkyGradient; uniform sampler2D uShadowMap, uNavDistance; uniform vec4 uNavBounds; uniform vec2 uNavFade;\n" +
  "out vec4 o;\n" +
  "void main(){\n" +
  "  int mi = int(clamp(vMat + 0.5, 0.0, 7.0));\n" +
  "  vec3 albedo = uPal[mi];\n" +
  "  vec3 N = normalize(vN); if(!gl_FrontFacing) N = -N;\n" +
  "  float hemi = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);\n" +
  "  vec3 amb = mix(uGndLin, uSkyLin, hemi) * uAmbStr;\n" +
  "  float ndl = max(dot(N, uSunDir), 0.0);\n" +
  "  float sh = 1.0;\n" +
  "  if(uShadowOn > 0.5 && ndl > 0.002){\n" +
  "    vec3 shOff = (gl_FrontFacing ? vShN : -vShN) * (0.45 + 1.55 * (1.0 - ndl));\n" +
  "    vec3 sc = (vSh.xyz + shOff) * 0.5 + 0.5;\n" +
  "    if(sc.x > 0.001 && sc.x < 0.999 && sc.y > 0.001 && sc.y < 0.999 && sc.z > 0.0 && sc.z < 1.0){\n" +
  "      float bias = max(0.0004, 0.0012 * (1.0 - ndl)) + uTexel * 0.75;\n" +
  "      float d = sc.z - bias;\n" +
  "      if(uPcf > 0.5){\n" +
  "        float s = 0.0;\n" +
  "        for(int ox = -1; ox <= 1; ox++){\n" +
  "          for(int oy = -1; oy <= 1; oy++){\n" +
  "            s += (d <= texture(uShadowMap, sc.xy + vec2(float(ox), float(oy)) * uTexel).r) ? 1.0 : 0.0;\n" +
  "          }\n" +
  "        }\n" +
  "        sh = s / 9.0;\n" +
  "      } else {\n" +
  "        sh = (d <= texture(uShadowMap, sc.xy).r) ? 1.0 : 0.0;\n" +
  "      }\n" +
  "    }\n" +
  "  }\n" +
  "  vec3 diff = uSunLin * uDirStr * ndl * mix(1.0 - uShStr, 1.0, sh);\n" +
  "  vec3 col = albedo * (amb + diff);\n" +
  "  float f = smoothstep(uFog.x, uFog.y, vD);\n" +
  "  vec4 p = vec4(vWorld.x, vWorld.z, (vWorld.x+vWorld.z)*0.707107, (vWorld.x-vWorld.z)*0.707107);\n" +
  "  vec4 outside = max(uEdgeMin-p, p-uEdgeMax);\n" +
  "  float boundary = max(max(outside.x, outside.y), max(outside.z, outside.w));\n" +
  "  float alpha = 1.0 - smoothstep(uEdgeFade.x, uEdgeFade.y, boundary);\n" +
  "  vec2 navUV = (vWorld.xz-uNavBounds.xy)*uNavBounds.zw;\n" +
  "  float navDist = texture(uNavDistance, navUV).r;\n" +
  "  float peripheral = smoothstep(-uEdgeFade.y, 0.0, boundary);\n" +
  "  alpha = min(alpha, 1.0-peripheral*smoothstep(uNavFade.x, uNavFade.y, navDist));\n" +
  "  if(uSkyView > 0.5) alpha = mix(1.0, alpha, smoothstep(140.0, 600.0, vD));\n" +
  "  if(alpha < 0.04) discard;\n" +
  "  col = mix(col, uFogLin, f * uFogAmt);\n" +
  "  if(alpha < 1.0){\n" +
  "    vec2 ndc = 2.0 * gl_FragCoord.xy / uViewport - 1.0;\n" +
  "    vec3 bg = uSkyGradient > 0.5 ? mix(uBackdropBot, uBackdropTop, smoothstep(-0.85, 0.95, ndc.y) * (1.0 - 0.18 * dot(ndc, ndc))) : uBackdrop;\n" +
  "    if(uSkyView > 0.5){\n" +
  "      vec3 dir = normalize(vWorld-uEye); float sd = max(dot(dir, uSunDir), 0.0);\n" +
  "      bg = mix(uHorizon, uZenith, pow(clamp(dir.y, 0.0, 1.0), 0.65));\n" +
  "      bg += uSunLin * (smoothstep(0.9982, 0.9994, sd) * 0.85 + pow(sd, 36.0) * 0.14);\n" +
  "    }\n" +
  "    col = mix(bg, col, alpha);\n" +
  "  }\n" +
  "  o = vec4(pow(max(col, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);\n" +
  "}",
  SH_VS: "#version 300 es\nin vec3 aP; uniform mat4 uLightVP; uniform vec2 uOrg; uniform float uSc;\n" +
  "void main(){ vec3 pos = vec3(uOrg.x, 0.0, uOrg.y) + aP * uSc; gl_Position = uLightVP * vec4(pos, 1.0); }",
  SH_FS: "#version 300 es\nprecision mediump float; void main(){}",
  SKY_VS: "#version 300 es\nin vec2 aP; out vec2 vNdc; void main(){ vNdc = aP; gl_Position = vec4(aP, 0.9999, 1.0); }",
  SKY_FS: "#version 300 es\nprecision highp float;\n" +
  "in vec2 vNdc;\n" +
  "uniform vec3 uFwd, uRgt, uUp, uSunDir, uSunLin, uHorLin, uZenLin, uOvBgLin, uOvBgTop, uOvBgBot;\n" +
  "uniform float uIsPov, uGradOn;\n" +
  "out vec4 o;\n" +
  "void main(){\n" +
  "  if(uIsPov < 0.5){\n" +
  "    vec3 bg = uGradOn > 0.5 ? mix(uOvBgBot, uOvBgTop, smoothstep(-0.85, 0.95, vNdc.y) * (1.0 - 0.18 * dot(vNdc, vNdc))) : uOvBgLin;\n" +
  "    o = vec4(pow(max(bg, vec3(0.0)), vec3(1.0/2.2)), 1.0); return;\n" +
  "  }\n" +
  "  vec3 dir = normalize(uFwd + vNdc.x * uRgt + vNdc.y * uUp);\n" +
  "  float t = pow(clamp(dir.y, 0.0, 1.0), 0.65);\n" +
  "  vec3 sky = mix(uHorLin, uZenLin, t);\n" +
  "  float sd = max(dot(dir, uSunDir), 0.0);\n" +
  "  sky += uSunLin * (smoothstep(0.9982, 0.9994, sd) * 0.85 + pow(sd, 36.0) * 0.14);\n" +
  "  o = vec4(pow(max(sky, vec3(0.0)), vec3(1.0 / 2.2)), 1.0);\n" +
  "}",
  WIRE_VS: "#version 300 es\nin vec3 aP; uniform mat4 uVP; uniform vec2 uOrg; uniform float uSc; void main(){ vec3 p = vec3(uOrg.x, 0.0, uOrg.y) + aP*uSc; gl_Position = uVP*vec4(p, 1.0); gl_Position.z -= 0.0003*gl_Position.w; }",
  WIRE_FS: "#version 300 es\nprecision mediump float; uniform vec4 uC; out vec4 o; void main(){ o = uC; }"
};

var D3_VS = "#version 300 es\nin vec3 aP; in vec3 aN; in vec4 aC; uniform mat4 uVP, uM; uniform vec4 uTint; uniform vec3 uEye;\n" +
  "out vec3 vN, vV, vLoc; out vec4 vC; out float vD; void main(){ vec4 w = uM*vec4(aP,1.0); vN = mat3(uM)*aN; vC = aC*uTint; vLoc = aP; vV = uEye - w.xyz; vD = length(vV); gl_Position = uVP*w; }";
var D3_FS = "#version 300 es\nprecision highp float;\n" +
  "in vec3 vN, vV, vLoc; in vec4 vC; in float vD;\n" +
  "uniform vec3 uL, uSunLin, uSkyLin, uGndLin, uFogLin, uEye; uniform vec2 uFog;\n" +
  "uniform float uAmbStr, uDirStr, uLit, uSoft, uHr, uFogAmt, uShDisc; uniform int uHn; uniform vec3 uHa[8], uHb[8]; out vec4 o;\n" +
  "void main(){\n" +
  "  if(uShDisc > 0.5){\n" +
  "    float r2 = dot(vLoc.xz, vLoc.xz); if(r2 > 1.0) discard;\n" +
  "    float a = vC.a * exp(-r2 * 3.0) * (1.0 - r2);\n" +
  "    o = vec4(0.0, 0.0, 0.0, a); return;\n" +
  "  }\n" +
  "  vec3 n = normalize(vN); if(!gl_FrontFacing) n = -n;\n" +
  "  vec3 base = pow(max(vC.rgb, vec3(0.0)), vec3(2.2));\n" +
  "  float ndl = max(dot(n, uL), 0.0), h = clamp(0.5 + 0.5*n.y, 0.0, 1.0);\n" +
  "  vec3 lightCol = mix(uGndLin, uSkyLin, h) * uAmbStr + uSunLin * uDirStr * ndl;\n" +
  "  vec3 c = base * mix(vec3(1.0), lightCol, uLit);\n" +
  "  c = mix(c, uFogLin, smoothstep(uFog.x, uFog.y, vD) * uFogAmt);\n" +
  "  float a = vC.a * mix(1.0, pow(clamp(abs(dot(n, normalize(vV))), 0.0, 1.0), 1.5), uSoft);\n" +
  "  vec3 w = uEye - vV; for(int i = 0; i < 8; i++){ if(i >= uHn) break; vec3 ab = uHb[i] - uHa[i]; float t = clamp(dot(w - uHa[i], ab)/max(1e-3, dot(ab, ab)), 0.0, 1.0);\n" +
  "    a *= smoothstep(uHr*0.45, uHr, distance(w, uHa[i] + ab*t)); }\n" +
  "  o = vec4(pow(max(c, vec3(0.0)), vec3(1.0/2.2)), a);\n" +
  "}";

var D3_LVS = "#version 300 es\nin vec3 aP; in vec4 aC; uniform mat4 uVP; uniform vec3 uEye; out vec4 vC; out float vD;\n" +
  "void main(){ vC = aC; vD = distance(aP, uEye); gl_Position = uVP*vec4(aP,1.0); gl_Position.z -= 0.0005*gl_Position.w; }";
var D3_LFS = "#version 300 es\nprecision mediump float; in vec4 vC; in float vD; uniform vec2 uFog; uniform float uFogAmt; out vec4 o;\n" +
  "void main(){ o = vec4(vC.rgb, vC.a*(1.0 - smoothstep(uFog.x, uFog.y, vD)*uFogAmt)); }";

var D3_WVS = "#version 300 es\nin vec3 aP; in float aK; uniform mat4 uVP; out vec3 vW; out float vK; void main(){ vW = aP; vK = aK; gl_Position = uVP*vec4(aP,1.0); }";
var D3_WFS = "#version 300 es\nprecision highp float; in vec3 vW; in float vK; uniform vec3 uEye, uL, uProp, uRock, uGround; uniform float uA; out vec4 o;\n" +
  "void main(){ vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if(dot(n, uEye - vW) < 0.0) n = -n;\n" +
  " vec3 base = vK > 1.5 ? uGround : mix(uProp, uRock, vK);\n" +
  " float d = max(dot(n, uL), 0.0), hm = 0.5 + 0.5*n.y;\n" +
  " o = vec4(base*(0.38 + 0.34*hm + 0.45*d), uA); }";

function d3Prog(gl, vs, fs){
  function sh(t, s){
    var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o);
    if(!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o));
    return o;
  }
  var p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  var u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for(var i = 0; i < n; i++){
    var nm = gl.getActiveUniform(p, i).name;
    u[nm.replace(/\[0\]$/, "")] = gl.getUniformLocation(p, nm);
  }
  var at = {};
  var na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for(var j = 0; j < na; j++){
    var am = gl.getActiveAttrib(p, j).name;
    at[am] = gl.getAttribLocation(p, am);
  }
  return {p: p, u: u, aP: at.aP == null ? -1 : at.aP, aN: at.aN == null ? -1 : at.aN, aC: at.aC == null ? -1 : at.aC, aK: at.aK == null ? -1 : at.aK, aA: at.aA == null ? -1 : at.aA};
}

function d3Mesh(gl, P, N, C){
  function buf(a){ var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); return b; }
  return {
    p: buf(P instanceof Float32Array ? P : new Float32Array(P)),
    n: buf(N instanceof Float32Array ? N : new Float32Array(N)),
    c: buf(C instanceof Float32Array ? C : new Float32Array(C)),
    cnt: P.length/3
  };
}
function d3Attr(gl, loc, b, sz){
  if(loc < 0) return;
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, sz, gl.FLOAT, false, 0, 0);
}
function d3Acc(){
  var P = [], N = [], C = [];
  return {P: P, N: N, C: C,
    tri: function(a, b, c, col){
      var ux = b[0]-a[0], uy = b[1]-a[1], uz = b[2]-a[2], vx = c[0]-a[0], vy = c[1]-a[1], vz = c[2]-a[2];
      var nx = uy*vz - uz*vy, ny = uz*vx - ux*vz, nz = ux*vy - uy*vx, l = Math.hypot(nx, ny, nz);
      if(l < 1e-9) return false;
      nx /= l; ny /= l; nz /= l;
      P.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      N.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
      var c0 = Array.isArray(col[0]) ? col : null;
      for(var i = 0; i < 3; i++){ var q = c0 ? c0[i] : col; C.push(q[0], q[1], q[2], q[3]); }
      return true;
    }};
}

// ---------- Пол и высоты игры (для персонажей, теней, FX) ----------
function d3FloorNear(x, y, zh){
  var M = m3();
  if(M){
    var c = m3Cell(M, x, y);
    if(c >= 0){
      var st = M.floors.st, fz = M.floors.z, best = null;
      for(var q = st[c]; q < st[c+1]; q++){
        var z = fz[q];
        if(zh == null ? (best === null || z > best) : (best === null || Math.abs(z - zh) < Math.abs(best - zh))) best = z;
      }
      if(best !== null && (zh == null || Math.abs(best - zh) < 120)) return best;
    }
  }
  var a = typeof navAt === "function" ? navAt(x, y, zh) : null;
  return a ? (typeof navFloorZ === "function" ? navFloorZ(a, x, y) : a.z) : (zh != null ? zh : 0);
}

function d3FloorBelow(x, y, z){
  var M = m3();
  if(M){
    var c = m3Cell(M, x, y);
    if(c >= 0){
      var st = M.floors.st, fz = M.floors.z, best = null, lo = null;
      for(var q = st[c]; q < st[c+1]; q++){
        var v = fz[q];
        if(lo === null || v < lo) lo = v;
        if((z == null || v <= z + 2) && (best === null || v > best)) best = v;
      }
      if(best !== null) return best;
      if(lo !== null) return lo;
    }
  }
  return d3FloorNear(x, y, z);
}

function d3ReplayFrame(P, W, H){
  var live = D3;
  if(!P.d3 || P.d3Segment !== P.si){
    P.d3 = Object.assign({}, live, {corpse: {}, hist: {}, tagEls: {}, tz: null, timeline: null, chunkLod: live.chunkLod ? new Int8Array(live.chunkLod.length) : null});
    P.d3Segment = P.si;
  }
  try{
    D3 = P.d3;
    d3Frame({w: W, h: H, noTags: true, focus: bots[P.ci] && bots[P.ci].id});
    ctx.setTransform(1,0,0,1,0,0);
    ctx.drawImage(D3.gl.canvas, 0, 0, W, H);
  } finally { D3 = live; }
}

function d3Hist(b, x, y, z){
  var H = D3.hist[b.id] || (D3.hist[b.id] = []);
  if(!b.alive){ if(H.length) H.length = 0; return; }
  if(H.length && H[H.length-1][3] === tick) return;
  H.push([b.x, b.y, z, tick]);
  while(H.length > 4*TICK_HZ || (H.length && tick - H[0][3] > 4*TICK_HZ)) H.shift();
}

function d3FpBot(){
  if(D3.cam === "fp" && D3.fpLock){
    var L0 = bots.filter(function(o){ return o.id === D3.fpLock; })[0];
    if(L0 && L0.alive) return L0;
    var nx = bots.filter(function(o){ return o.alive && L0 && o.team === L0.team; })
      .sort(function(a, c){ return Math.hypot(a.x - L0.x, a.y - L0.y) - Math.hypot(c.x - L0.x, c.y - L0.y); })[0];
    if(nx){ D3.fpLock = nx.id; return nx; }
  }
  var lockId = OBS.lock || (typeof plSelected !== "undefined" ? plSelected : null);
  var Lck = lockId && bots.filter(function(o){ return o.id === lockId && o.alive; })[0];
  if(D3.cam === "auto" && OBS.on && Lck) return Lck;
  if(D3.cam === "auto" && D3.autoFp){
    var A0 = bots.filter(function(o){ return o.id === D3.autoFp.id && o.alive; })[0];
    if(A0) return A0;
  }
  var id = OBS.lock || OBS.id || plSelected, b = id && bots.filter(function(o){ return o.id === id && o.alive; })[0];
  if(b) return b;
  var cx = (cv.width/2 - view.panX)/view.scale, cy = (cv.height/2 - view.panY)/view.scale, bd = Infinity;
  bots.forEach(function(o){ if(!o.alive) return; var d = Math.hypot(o.x - cx, o.y - cy); if(d < bd){ bd = d; b = o; } });
  return b || null;
}

function d3Corpse(b, draw, col, z){
  var C = D3.corpse[b.id], H = D3.hist[b.id], M = m3();
  if(!C){
    var ang = (b._visFacing !== undefined ? b._visFacing : (b.facing || 0)) + Math.PI;
    var kb = b._killedBy && b._killedBy.x != null ? b._killedBy : null;
    if(kb) ang = Math.atan2(b.y - kb.y, b.x - kb.x);
    ang += (d3R(tick*0.37 + b.x) - 0.5)*0.8;
    var h = 28.8;   // постоянный мировой масштаб стоящего агента CS2 (72 * 0.4)
    C = D3.corpse[b.id] = {t: tick, dx: Math.cos(ang), dz: Math.sin(ang), th: 0.05, w: 0, x: b.x, y: z, zz: b.y, h: h, landed: false,
      head: null, v: [Math.cos(ang)*14, 0, Math.sin(ang)*14]};
    if(H) H.length = 0;
  }
  var steps = Math.min(16, Math.max(0, tick - (C.tk || C.t))); C.tk = tick;
  var DT = 1/TICK_HZ, G = 320;
  var wallOk = function(x0, z0, x1, z1, y){
    if(!M) return true;
    var a = m3Game(M, x0, z0), c = m3Game(M, x1, z1);
    return m3Line(M, a[0], a[1], y/D3_KZ + 8, c[0], c[1], y/D3_KZ + 8, "sight");
  };
  for(var i = 0; i < steps; i++){
    if(!C.landed){
      C.w += (G/(C.h*0.55))*Math.sin(C.th)*DT; C.th += C.w*DT;
      var nx = C.x + C.v[0]*DT, nz = C.zz + C.v[2]*DT;
      if(wallOk(C.x, C.zz, nx, nz, C.y)){ C.x = nx; C.zz = nz; } else { C.v[0] *= -0.3; C.v[2] *= -0.3; }
      C.v[0] *= 0.96; C.v[2] *= 0.96;
      if(C.th >= Math.PI/2){
        C.th = Math.PI/2; C.landed = true;
      }
    }
  }
  var am = D3.agentMeshes, dc = [col[0]*0.65, col[1]*0.65, col[2]*0.65, 1];
  var yaw = Math.atan2(C.dz, C.dx), pz = -C.th;
  var fl = d3FloorBelow(C.x, C.zz, C.y/D3_KZ + 2)*D3_KZ;
  var baseY = Math.max(fl, C.y) + (C.landed ? 2.1 : 0.3);
  if(am){
    var mOut = D3._tmpM || (D3._tmpM = new Float32Array(16));
    // Тело падает целиком в мировом масштабе 1.0 (ноги 0..15.8, торс 15.8..24.8, голова 24.8..28.8)
    var legCol = [0.22, 0.24, 0.26, 1];
    draw(am.limb, d3M4Part(mOut, C.x, baseY, C.zz, yaw, 0, 0, -1.75, pz, 2.1, 15.8, 2.1), legCol, 1);
    draw(am.limb, d3M4Part(mOut, C.x, baseY, C.zz, yaw, 0, 0,  1.75, pz, 2.1, 15.8, 2.1), legCol, 1);
    var sn = Math.sin(C.th), cs = Math.cos(C.th);
    draw(b.team === "CT" ? am.ctTorso : am.tTorso, d3M4Part(mOut, C.x, baseY, C.zz, yaw, sn*15.8, cs*15.8, 0, pz, 1, 1, 1), dc, 1);
    var hMesh = b.team === "CT" ? (b.helmet ? am.ctHeadH : am.ctHeadB) : am.tHead;
    draw(hMesh, d3M4Part(mOut, C.x, baseY, C.zz, yaw, sn*24.8, cs*24.8, 0, pz, 1, 1, 1), dc, 1);
  }
}

function d3NadeCam(){
  var fid = OBS.lock || OBS.id || plSelected, L = nadesInAir.filter(function(n){ return n.z != null; }), n = null;
  var wantWhy = (typeof NAI_BENCH !== "undefined" && NAI_BENCH.active && NAI_BENCH.focusNadeWhy) ? NAI_BENCH.focusNadeWhy : null;
  if(wantWhy) n = L.filter(function(q){ return q.why === wantWhy; }).slice(-1)[0];
  if(!n && fid) n = L.filter(function(q){ return q.thrower && q.thrower.id === fid; }).slice(-1)[0];
  if(!n) n = L.slice(-1)[0];
  if(n){
    var tr = n.trail || [], lookBack = Math.min(tr.length, 6), pr = tr.length ? tr[tr.length - lookBack] : [n.x - 1, n.y, n.z];
    var dx = n.x - pr[0], dy = n.y - pr[1], dz = (n.z != null && pr[2] != null) ? (n.z - pr[2]) * D3_KZ : 0;
    var l = Math.hypot(dx, dy);
    if(l < 0.05){
      var th = (tick * 0.02) % (Math.PI * 2);
      dx = Math.cos(th); dy = Math.sin(th); l = 1;
    }
    var P = [n.x, n.z*D3_KZ, n.y], ux = dx/l, uy = dy/l;
    var sideX = -uy, sideY = ux, distB = 64;
    var M3n = typeof m3 === "function" ? m3() : null;
    if(M3n && typeof m3Line === "function"){
      for(var scN = 0; scN < 4; scN++){
        var exN = P[0] - ux*distB + sideX*12, eyN = P[2] - uy*distB + sideY*12, ezW = (P[1] + 20)/D3_KZ;
        if(m3Line(M3n, P[0], P[2], P[1]/D3_KZ + 2, exN, eyN, ezW, "sight")) break;
        distB *= 0.62;
      }
    }
    var eye = [P[0] - ux*distB + sideX*12, P[1] + Math.max(10, distB*0.33) - Math.max(-8, Math.min(8, dz*0.2)), P[2] - uy*distB + sideY*12];
    var tgt = [P[0] + ux*34, P[1] - 3, P[2] + uy*34];
    D3.nadeLast = {eye: eye, p: P, ux: ux, uy: uy, t: tick};
    return {eye: eye, tgt: tgt};
  }
  if(D3.nadeLast && tick - D3.nadeLast.t < 2.8*TICK_HZ){
    var age = (tick - D3.nadeLast.t) / TICK_HZ;
    var ang = age * 0.55, rOrb = 66 + age * 14, P0 = D3.nadeLast.p;
    var bx = D3.nadeLast.ux || 1, by = D3.nadeLast.uy || 0;
    var ax = bx*Math.cos(ang) - by*Math.sin(ang), ay = bx*Math.sin(ang) + by*Math.cos(ang);
    return {eye: [P0[0] - ax*rOrb, P0[1] + 28 + age*5, P0[2] - ay*rOrb], tgt: [P0[0], P0[1] + 6, P0[2]]};
  }
  if(typeof NAI_BENCH !== "undefined" && NAI_BENCH.active && NAI_BENCH.caster && NAI_BENCH.caster.alive){
    var b = NAI_BENCH.caster, ff = b._visFacing !== undefined ? b._visFacing : (b.facing || 0);
    var bz = ((b.z || 0) + (b.crouching ? 46 : 64)) * D3_KZ;
    var pt = -(b._aimPitch || 0) * Math.PI / 180;
    var cx0 = Math.cos(ff), cy0 = Math.sin(ff), cp0 = Math.cos(pt), sp0 = Math.sin(pt);
    return {
      eye: [b.x - cx0*26 - cy0*10, bz + 12, b.y - cy0*26 + cx0*10],
      tgt: [b.x + cx0*cp0*90, bz + sp0*90, b.y + cy0*cp0*90]
    };
  }
  return null;
}

var D3_FP_HOLD = 1.5, D3_SPAWN_SEC = 8, D3_OVER_EVERY = 25, D3_OVER_SEC = 5;
function d3Fighting(b){ return b && b.alive && (b._visible || []).some(function(o){ return o.alive && o.team !== b.team; }); }

function d3AutoCam(){
  if(typeof TO_NOW !== "undefined" && TO_NOW && roundState === "freeze" && TO_NOW.round === roundNum) return "flythru";
  if(roundState === "freeze" || roundState === "ending"){ D3.autoFp = null; D3.overT = tick; return "spawn"; }
  var oid = OBS.lock || OBS.id || (typeof plSelected !== "undefined" ? plSelected : null), ob = oid && bots.filter(function(o){ return o.id === oid; })[0];
  if(nadesInAir.some(function(n){ return n.z != null && n.thrower && n.thrower.id === (D3.autoFp ? D3.autoFp.id : oid); }) || (D3.nadeLast && tick - D3.nadeLast.t < 1.2*TICK_HZ)) return "nade";
  if(D3.overT == null) D3.overT = tick;
  var anyFight = bots.some(d3Fighting);
  if(!anyFight && obsPickBest(null).s >= OBS_K.soon) anyFight = true;
  if(!anyFight && !(OBS.on && OBS.lock) && tick - D3.overT > D3_OVER_EVERY*TICK_HZ){
    if(tick - D3.overT < (D3_OVER_EVERY + D3_OVER_SEC)*TICK_HZ) return "view";
    D3.overT = tick;
  }
  var A = D3.autoFp, cur = A && bots.filter(function(o){ return o.id === A.id; })[0];
  var nb = OBS.on && ob && ob.alive ? ob : obsPickBest(null).b;
  if(cur && cur.alive && nb && nb !== cur && tick - A.t0 < D3_FP_HOLD*TICK_HZ && !(OBS.on && ob === nb)) nb = cur;
  if(!OBS.on && cur && cur.alive && nb && nb !== cur && obsScore(nb) < obsScore(cur)*OBS_K.more) nb = cur;
  if(nb){ if(!A || A.id !== nb.id) D3.autoFp = {id: nb.id, t0: tick}; return "fp"; }
  return "view";
}

function d3SpawnCam(){
  var segLen = D3_SPAWN_SEC*TICK_HZ, seg = Math.floor(tick / segLen), u = (tick % segLen) / segLen;
  var side = seg % 2 ? "CT" : "T", P = bots.filter(function(o){ return o.alive && o.team === side; });
  if(!P.length) return null;
  var cx = 0, cy = 0, cz = 0; P.forEach(function(o){ cx += o.x; cy += o.y; cz += (o.z || 0); });
  cx /= P.length; cy /= P.length; cz = cz/P.length*D3_KZ;
  var shot = Math.floor(seg / 2) % 3, eye, tgt;
  if(shot === 0){
    var a = u*1.2 + seg*1.7;
    eye = [cx + Math.cos(a)*150, cz + 70, cy + Math.sin(a)*150]; tgt = [cx, cz + 12, cy];
  } else if(shot === 1){
    var S = P.slice().sort(function(p, q){ return (p.x - cx)*(q.y - cy) > 0 ? p.x - q.x : p.y - q.y; }), A0 = S[0], B0 = S[S.length-1];
    var dx = B0.x - A0.x, dy = B0.y - A0.y, L = Math.hypot(dx, dy) || 1, nx = -dy/L, ny = dx/L, px = A0.x + dx*u, py = A0.y + dy*u;
    eye = [px + nx*45, cz + 26, py + ny*45];
    var nb = P.slice().sort(function(p, q){ return Math.hypot(p.x - px, p.y - py) - Math.hypot(q.x - px, q.y - py); })[0];
    tgt = [nb.x, (nb.z || 0)*D3_KZ + 20, nb.y];
  } else {
    var h = P[seg % P.length], f = h._visFacing !== undefined ? h._visFacing : (h.facing || 0), aa = f + (u - 0.5)*0.7, hz = (h.z || 0)*D3_KZ;
    eye = [h.x + Math.cos(aa)*55, hz + 14, h.y + Math.sin(aa)*55]; tgt = [h.x, hz + 26, h.y];
  }
  var M = m3();
  if(M) for(var k = 0; k < 4; k++){
    if(m3Line(M, tgt[0], tgt[2], tgt[1]/D3_KZ, eye[0], eye[2], eye[1]/D3_KZ, "sight")) break;
    eye = [tgt[0] + (eye[0] - tgt[0])*0.65, tgt[1] + (eye[1] - tgt[1])*0.65, tgt[2] + (eye[2] - tgt[2])*0.65];
  }
  return {eye: eye, tgt: tgt};
}

function d3FlyThru(){
  var F = D3.flyP, now = performance.now();
  var zc = D3.zoneC || (D3.zoneC = ZONEMAP.zones.map(function(z){ var cx = 0, cy = 0; z.points.forEach(function(p){ cx += p.x; cy += p.y; }); return [cx/z.points.length, cy/z.points.length]; })
    .filter(function(c){ return typeof navAt !== "function" || navAt(c[0], c[1]); }));
  if(!zc.length) return null;
  if(!F || F.s >= F.L - 40){
    var st = F ? F.end : zc[Math.floor(d3R(tick*0.37 + 1) * zc.length)], end = null;
    for(var tr = 0; tr < 12 && !end; tr++){
      var c = zc[Math.floor(d3R(tick*0.71 + tr*3.1 + (F ? F.n : 0)) * zc.length)];
      if(Math.hypot(c[0] - st[0], c[1] - st[1]) > 600) end = c;
    }
    if(!end) end = zc[0];
    var W = buildWaypointPath(st[0], st[1], 0, end[0], end[1], 0, null, null, true) || [];
    var P = [[st[0], st[1]]].concat(W.map(function(q){ return [q[0], q[1]]; }));
    if(P.length < 2) P.push([end[0], end[1]]);
    var pts = P.map(function(q){ return [q[0], (d3FloorBelow(q[0], q[1], null) + 120)*D3_KZ, q[1]]; }), Lc = [0];
    for(var k = 1; k < pts.length; k++) Lc.push(Lc[k-1] + Math.hypot(pts[k][0] - pts[k-1][0], pts[k][2] - pts[k-1][2]));
    F = D3.flyP = {pts: pts, Lc: Lc, L: Lc[Lc.length-1], s: 0, t: now, end: end, n: (F ? F.n : 0) + 1};
  }
  var dt = Math.min(0.1, (now - F.t)/1000); F.t = now;
  if(!paused) F.s += 150*dt;
  var at = function(s){
    s = Math.max(0, Math.min(F.L, s)); var k = 1; while(k < F.Lc.length - 1 && F.Lc[k] < s) k++;
    var a = F.pts[k-1], b = F.pts[k], f = (s - F.Lc[k-1]) / Math.max(1e-3, F.Lc[k] - F.Lc[k-1]);
    return [a[0] + (b[0]-a[0])*f, a[1] + (b[1]-a[1])*f, a[2] + (b[2]-a[2])*f];
  };
  var e = at(F.s), t = at(F.s + 90); t[1] -= 10;
  return {eye: e, tgt: t};
}

// (R-5, v652-x20) при активном 3D 2D-радар скрыт — обновляем только _visFacing и DOM HUD без прогона draw() через Proxy
function d3Draw2D(){
  if(typeof updateVisFacing === "function") updateVisFacing();
  if(typeof drawHud === "function" && typeof draw !== "undefined" && !draw.noHud){
    drawHud(typeof countLiveContacts === "function" ? countLiveContacts() : 0);
  }
}

// ---------- Загрузка оптимизированного визуального меша (V3D1) ----------
function d3FreeBinMesh(M){
  var gl = D3.gl;
  if(!gl || !M) return;
  if(M.chunks) M.chunks.forEach(function(ch){
    if(ch.vao) gl.deleteVertexArray(ch.vao);
    if(ch.shVao) gl.deleteVertexArray(ch.shVao);
  });
  if(M.vbo) gl.deleteBuffer(M.vbo);
  if(M.ibo) gl.deleteBuffer(M.ibo);
}

function d3FreeFinish(){
  d3FreeBinMesh(D3.finish);
  D3.finish = null;
}

function d3CancelShadowJob(){
  var gl = D3.gl, job = D3.shadowJob;
  if(!job) return;
  if(gl){
    if(job.tex) gl.deleteTexture(job.tex);
    if(job.fbo) gl.deleteFramebuffer(job.fbo);
  }
  D3.shadowJob = null;
}

function d3FreeVisual(){
  var gl = D3.gl;
  if(!gl) return;
  d3CancelShadowJob();
  if(D3.visual && D3.visual.navDistance) gl.deleteTexture(D3.visual.navDistance);
  d3FreeBinMesh(D3.visual);
  D3.visual = null;
  if(D3.shadowCache){
    Object.keys(D3.shadowCache).forEach(function(ck){
      var s = D3.shadowCache[ck];
      if(s){ if(s.tex) gl.deleteTexture(s.tex); if(s.fbo) gl.deleteFramebuffer(s.fbo); }
    });
    D3.shadowCache = {};
  }
  if(D3.shadow && D3.shadow.tex){
    // на случай тени вне shadowCache (не удалена циклом выше)
    D3.shadow = null;
  }
  D3.shadow = null;
  if(D3.wireData){
    if(D3.wireData.vbo) gl.deleteBuffer(D3.wireData.vbo);
    if(D3.wireData.ibo) gl.deleteBuffer(D3.wireData.ibo);
    D3.wireData = null;
  }
  D3.chunkLod = null;
}

function d3ParseChunkedMesh(buf, expectedMagic, errLabel){
  var gl = D3.gl;
  if(!gl) return null;
  var dv = new DataView(buf);
  if(dv.byteLength < 44 || dv.getUint32(0, true) !== expectedMagic) throw new Error("Неверный формат " + errLabel);
  var numChunks = dv.getUint16(6, true);
  var d0Cnt = dv.getUint32(8, true), d1Cnt = dv.getUint32(12, true), d2Cnt = dv.getUint32(16, true), dSCnt = dv.getUint32(20, true);
  var numVerts = dv.getUint32(24, true), numIndices = dv.getUint32(28, true);
  var orgX = dv.getFloat32(32, true), orgZ = dv.getFloat32(36, true), posScale = dv.getFloat32(40, true);
  var totalDraws = d0Cnt + d1Cnt + d2Cnt + dSCnt;

  var p = 44;
  var chunksMeta = [];
  var mapBox = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for(var c = 0; c < numChunks; c++){
    var aabb = [
      dv.getFloat32(p, true), dv.getFloat32(p+4, true), dv.getFloat32(p+8, true),
      dv.getFloat32(p+12, true), dv.getFloat32(p+16, true), dv.getFloat32(p+20, true)
    ];
    mapBox[0] = Math.min(mapBox[0], aabb[0]); mapBox[1] = Math.min(mapBox[1], aabb[1]); mapBox[2] = Math.min(mapBox[2], aabb[2]);
    mapBox[3] = Math.max(mapBox[3], aabb[3]); mapBox[4] = Math.max(mapBox[4], aabb[4]); mapBox[5] = Math.max(mapBox[5], aabb[5]);
    var offs = [];
    for(var k = 0; k < 8; k++) offs.push(dv.getUint16(p + 24 + k*2, true));
    chunksMeta.push({aabb: aabb, o0: offs[0], c0: offs[1], o1: offs[2], c1: offs[3], o2: offs[4], c2: offs[5], oS: offs[6], cS: offs[7]});
    p += 40;
  }

  var draws = new Array(totalDraws);
  for(var d = 0; d < totalDraws; d++){
    draws[d] = {
      firstIndex: dv.getUint32(p, true),
      indexCount: dv.getUint32(p+4, true),
      baseVertex: dv.getUint32(p+8, true),
      matId: dv.getUint8(p+12),
      isRoof: dv.getUint8(p+13),
      layerId: dv.getUint8(p+14)
    };
    p += 16;
  }

  var vertBytes = numVerts * 12;
  var vertSlice = new Uint8Array(buf, p, vertBytes); p += vertBytes;
  var idxSlice = new Uint16Array(buf, p, numIndices);

  var vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, vertSlice, gl.STATIC_DRAW);

  var ibo = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idxSlice, gl.STATIC_DRAW);

  var pVis = D3.pVis, pSh = D3.pSh;
  var chunks = chunksMeta.map(function(cm){
    var sliceD = function(off, cnt){ return cnt > 0 ? draws.slice(off, off + cnt) : []; };
    var d0 = sliceD(cm.o0, cm.c0), d1 = sliceD(cm.o1, cm.c1), d2 = sliceD(cm.o2, cm.c2), dS = sliceD(cm.oS, cm.cS);
    var refD = d0[0] || d1[0] || d2[0] || dS[0];
    var baseV = refD ? refD.baseVertex : 0;
    var bo = baseV * 12;

    var vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    if(pVis.aP >= 0){ gl.enableVertexAttribArray(pVis.aP); gl.vertexAttribPointer(pVis.aP, 3, gl.SHORT, false, 12, bo); }
    if(pVis.aN >= 0){ gl.enableVertexAttribArray(pVis.aN); gl.vertexAttribPointer(pVis.aN, 3, gl.BYTE, true, 12, bo + 6); }
    if(pVis.aA >= 0){ gl.enableVertexAttribArray(pVis.aA); gl.vertexAttribPointer(pVis.aA, 2, gl.UNSIGNED_BYTE, false, 12, bo + 9); }

    var shVao = gl.createVertexArray();
    gl.bindVertexArray(shVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    if(pSh.aP >= 0){ gl.enableVertexAttribArray(pSh.aP); gl.vertexAttribPointer(pSh.aP, 3, gl.SHORT, false, 12, bo); }

    gl.bindVertexArray(null);
    return {aabb: cm.aabb, vao: vao, shVao: shVao, d0: d0, d1: d1, d2: d2, dS: dS, baseVertex: baseV, hasRoof: d0.some(function(x){ return (x.isRoof & 1) !== 0; })};
  });

  return {
    vbo: vbo, ibo: ibo, chunks: chunks, orgX: orgX, orgZ: orgZ, posScale: posScale,
    mapBox: mapBox, binBytes: buf.byteLength, numVerts: numVerts, numIndices: numIndices
  };
}

// Расстояние до игровой области в планировке карты, в пределах 255 пикселей маски.
function d3NavDistance(M){
  var gl = D3.gl, box = M.mapBox, size = 256;
  var x0 = box[0], y0 = box[2], sx = size/Math.max(1, box[3]-x0), sy = size/Math.max(1, box[5]-y0);
  var cvMask = document.createElement("canvas");
  cvMask.width = cvMask.height = size;
  var ctxMask = cvMask.getContext("2d", {willReadFrequently:true});
  NAVAREAS.forEach(function(area){
    if(area.points.length < 3) return;
    ctxMask.beginPath();
    area.points.forEach(function(pt, i){
      if(i) ctxMask.lineTo((pt.x-x0)*sx, (pt.y-y0)*sy);
      else ctxMask.moveTo((pt.x-x0)*sx, (pt.y-y0)*sy);
    });
    ctxMask.closePath(); ctxMask.fill();
  });
  var rgba = ctxMask.getImageData(0,0,size,size).data;
  var dist = new Uint8Array(size*size);
  var hasNav = false;
  for(var i=0;i<dist.length;i++){ if(rgba[i*4+3]) hasNav=true; else dist[i]=255; }
  if(!hasNav) dist.fill(0);
  // Два прохода по восьми соседям. Ортогональ 2, диагональ 3.
  for(var pass=0;pass<2;pass++){
    var dir = pass ? -1 : 1, start = pass ? size-1 : 0, end = pass ? -1 : size;
    for(var y=start;y!==end;y+=dir) for(var x=start;x!==end;x+=dir){
      var j = y*size+x, xp = x-dir, yp = y-dir;
      if(xp>=0 && xp<size) dist[j]=Math.min(dist[j],dist[y*size+xp]+2);
      if(yp<0 || yp>=size) continue;
      dist[j]=Math.min(dist[j],dist[yp*size+x]+2);
      if(xp>=0 && xp<size) dist[j]=Math.min(dist[j],dist[yp*size+xp]+3);
      if(x+dir>=0 && x+dir<size) dist[j]=Math.min(dist[j],dist[yp*size+x+dir]+3);
    }
  }
  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,size,size,0,gl.RED,gl.UNSIGNED_BYTE,dist);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D,null);
  M.navDistance=tex;
  M.navBounds=[x0,y0,sx/size,sy/size];
  M.navDistanceScale=Math.min(sx,sy)*2/255;
}

function d3ParseVisual(buf){
  var M = d3ParseChunkedMesh(buf, 0x31443356, "world_visual.bin");
  if(!M) return M;
  D3.chunkLod = new Int8Array(M.chunks.length);
  // Огибающая навигации — только для цвета на экране. Четыре оси охватывают и диагональные границы.
  var lo = [Infinity, Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity, -Infinity];
  NAVAREAS.forEach(function(area){
    area.points.forEach(function(point){
      var x = point.x, y = point.y, axes = [x, y, (x+y)*Math.SQRT1_2, (x-y)*Math.SQRT1_2];
      for(var i = 0; i < axes.length; i++){
        lo[i] = Math.min(lo[i], axes[i]); hi[i] = Math.max(hi[i], axes[i]);
      }
    });
  });
  var bounds = M.mapBox;
  if(!Number.isFinite(lo[0])){
    lo = [bounds[0], bounds[2], (bounds[0]+bounds[2])*Math.SQRT1_2, (bounds[0]-bounds[5])*Math.SQRT1_2];
    hi = [bounds[3], bounds[5], (bounds[3]+bounds[5])*Math.SQRT1_2, (bounds[3]-bounds[2])*Math.SQRT1_2];
  }
  M.edgeMin = lo; M.edgeMax = hi;
  M.edgeSpan = Math.min(hi[0]-lo[0], hi[1]-lo[1]);
  d3NavDistance(M);
  return M;
}

function d3FinishShadowKey(){
  if(!D3.finish || !D3.finOn || D3.origOnly) return "off";
  return D3.finBase ? "base" : "off";
}

function d3ShadowStep(budgetMs){
  var job = D3.shadowJob, gl = D3.gl;
  if(!job || !gl || job.V !== D3.visual){
    if(job) d3CancelShadowJob();
    return false;
  }
  var t0 = performance.now();
  var limit = budgetMs > 0 ? budgetMs : 6;
  var V = job.V, F = job.F, sz = job.sz, pSh = D3.pSh;
  var prevVp = gl.getParameter(gl.VIEWPORT);
  gl.bindFramebuffer(gl.FRAMEBUFFER, job.fbo);
  gl.viewport(0, 0, sz, sz);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.colorMask(false, false, false, false);
  gl.disable(gl.CULL_FACE);
  gl.enable(gl.POLYGON_OFFSET_FILL);
  gl.polygonOffset(1.8, 3.0);

  gl.useProgram(pSh.p);
  gl.uniformMatrix4fv(pSh.u.uLightVP, false, job.lightVP);
  gl.uniform2f(pSh.u.uOrg, V.orgX, V.orgZ);
  gl.uniform1f(pSh.u.uSc, V.posScale);

  while(job.ci < V.chunks.length){
    var ch = V.chunks[job.ci++], ds = ch.dS;
    if(ds && ds.length){
      gl.bindVertexArray(ch.shVao);
      for(var di = 0; di < ds.length; di++){
        if(!job.shRoofs && (ds[di].isRoof & 1)) continue;
        gl.drawElements(gl.TRIANGLES, ds[di].indexCount, gl.UNSIGNED_SHORT, ds[di].firstIndex * 2);
      }
    }
    if(limit < 1e8 && performance.now() - t0 >= limit) break;
  }

  if(job.ci >= V.chunks.length && job.finOn && F && F === D3.finish && (limit >= 1e8 || performance.now() - t0 < limit)){
    gl.uniform2f(pSh.u.uOrg, F.orgX, F.orgZ);
    gl.uniform1f(pSh.u.uSc, F.posScale);
    while(job.fci < F.chunks.length){
      var fch = F.chunks[job.fci++], fds = fch.dS;
      if(fds && fds.length){
        gl.bindVertexArray(fch.shVao);
        for(var fdi = 0; fdi < fds.length; fdi++){
          var fdr = fds[fdi];
          if(fdr.layerId !== 4 || !job.finBase) continue;
          gl.drawElements(gl.TRIANGLES, fdr.indexCount, gl.UNSIGNED_SHORT, fdr.firstIndex * 2);
        }
      }
      if(limit < 1e8 && performance.now() - t0 >= limit) break;
    }
  }

  gl.bindVertexArray(null);
  gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.colorMask(true, true, true, true);
  gl.disable(gl.CULL_FACE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.useProgram(null);
  gl.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]);

  job.elapsed += performance.now() - t0;
  var done = job.ci >= V.chunks.length && (!job.finOn || !F || F !== D3.finish || job.fci >= F.chunks.length);
  if(done){
    var sh = {tex: job.tex, fbo: job.fbo, size: sz, lightVP: job.lightVP};
    D3.shadow = sh;
    if(!D3.shadowCache) D3.shadowCache = {};
    D3.shadowCache[job.cacheKey] = sh;
    D3.stats.shadowMs = +(job.elapsed).toFixed(2);
    D3.shadowJob = null;
    D3.dirty = true;
    return true;
  }
  D3.dirty = true;
  return false;
}

function d3BuildShadow(includeRoofs, sync){
  var gl = D3.gl, V = D3.visual, F = D3.finish, th = D3.theme || (D3.theme = d3Theme());
  var q = D3.QUALS[D3.qual] || D3.QUALS.balanced;
  var shRoofs = includeRoofs !== undefined ? !!includeRoofs : !!D3.roofs;
  D3.shadowRoofs = shRoofs;
  D3.shadowFinKey = d3FinishShadowKey();
  var cacheKey = (V && V.id ? V.id : "m") + "|" + shRoofs + "|" + q.shadowSize + "|" + D3.shadowFinKey;
  var sc = D3.shadowCache || (D3.shadowCache = {});
  if(V && q.shadowSize && sc[cacheKey]){
    d3CancelShadowJob();
    D3.shadow = sc[cacheKey];
    D3.dirty = true;
    return;
  }
  if(!V || !q.shadowSize){
    d3CancelShadowJob();
    D3.shadow = null; D3.stats.shadowMs = 0; D3.dirty = true;
    return;
  }
  if(D3.shadowJob && D3.shadowJob.cacheKey === cacheKey){
    if(sync) d3ShadowStep(1e9);
    return;
  }
  d3CancelShadowJob();
  Object.keys(sc).forEach(function(ck){
    if(ck.indexOf("|" + q.shadowSize + "|") < 0 || ck.indexOf((V && V.id ? V.id : "m") + "|") !== 0){
      var old = sc[ck];
      if(old){
        if(D3.shadow === old) D3.shadow = null;
        if(old.tex) gl.deleteTexture(old.tex);
        if(old.fbo) gl.deleteFramebuffer(old.fbo);
      }
      delete sc[ck];
    }
  });

  var t0 = performance.now();
  var sz = q.shadowSize;
  var tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, sz, sz, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  var fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tex, 0);
  if(gl.drawBuffers) gl.drawBuffers([gl.NONE]);
  if(gl.readBuffer) gl.readBuffer(gl.NONE);

  var st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if(st !== gl.FRAMEBUFFER_COMPLETE){
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteTexture(tex); gl.deleteFramebuffer(fbo);
    D3.shadow = null; D3.dirty = true;
    return;
  }

  // Ортографическая матрица солнца плотно охватывает игровой AABB карты
  var b = V.mapBox;
  var cx = (b[0] + b[3])*0.5, cy = (b[1] + b[4])*0.5, cz = (b[2] + b[5])*0.5;
  var sd = th.sunDir;
  var sunPos = [cx + sd[0]*2400, cy + sd[1]*2400, cz + sd[2]*2400];
  var lightView = d3Look(sunPos, [cx, cy, cz]);
  var lminX = 1e9, lminY = 1e9, lminZ = 1e9, lmaxX = -1e9, lmaxY = -1e9, lmaxZ = -1e9;
  for(var xi = 0; xi < 2; xi++) for(var yi = 0; yi < 2; yi++) for(var zi = 0; zi < 2; zi++){
    var wx = b[xi ? 3 : 0], wy = b[yi ? 4 : 1], wz = b[zi ? 5 : 2];
    var vx = lightView[0]*wx + lightView[4]*wy + lightView[8]*wz + lightView[12];
    var vy = lightView[1]*wx + lightView[5]*wy + lightView[9]*wz + lightView[13];
    var vz = lightView[2]*wx + lightView[6]*wy + lightView[10]*wz + lightView[14];
    if(vx < lminX) lminX = vx; if(vx > lmaxX) lmaxX = vx;
    if(vy < lminY) lminY = vy; if(vy > lmaxY) lmaxY = vy;
    if(vz < lminZ) lminZ = vz; if(vz > lmaxZ) lmaxZ = vz;
  }
  var near = Math.max(10, -lmaxZ - 80), far = -lminZ + 80;
  var lightProj = d3Ortho(lminX - 24, lmaxX + 24, lminY - 24, lmaxY + 24, near, far);
  var lightVP = d3Mul(lightProj, lightView);

  var prevVp = gl.getParameter(gl.VIEWPORT);
  gl.viewport(0, 0, sz, sz);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  gl.disable(gl.BLEND);
  gl.colorMask(false, false, false, false);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.colorMask(true, true, true, true);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(prevVp[0], prevVp[1], prevVp[2], prevVp[3]);

  D3.shadowJob = {
    cacheKey: cacheKey, shRoofs: shRoofs, finOn: !!(F && D3.finOn && !D3.origOnly), finBase: !!D3.finBase,
    sz: sz, tex: tex, fbo: fbo, lightVP: lightVP, V: V, F: F, ci: 0, fci: 0,
    elapsed: performance.now() - t0
  };
  if(sync) d3ShadowStep(1e9);
  else D3.dirty = true;
}

function d3AssetUrl(rel){
  if(typeof location !== "undefined" && /\/dist\/[^/]*$/.test(location.pathname)) return "../" + rel;
  return rel;
}

function d3LoadFinish(){
  if(D3.finishState === "loading" || D3.finishState === "ready") return;
  D3.finishState = "loading";
  var t0 = performance.now(), id = d3MapId();
  fetch(d3AssetUrl("data/maps/" + id + "/world_finish.bin")).then(function(r){
    if(!r.ok) throw new Error("HTTP " + r.status);
    return r.arrayBuffer();
  }).then(function(buf){
    if(!D3.gl) return;
    d3FreeFinish();
    D3.finish = d3ParseChunkedMesh(buf, 0x31463356, "world_finish.bin");
    D3.finishState = "ready";
    D3.stats.finishLoadMs = +(performance.now() - t0).toFixed(1);
    D3.stats.finishTris = D3.finish ? D3.finish.chunks.reduce(function(s, ch){ return s + ch.d0.reduce(function(a, d){ return a + ((d.indexCount / 3) | 0); }, 0); }, 0) : 0;
    if(D3.visual && D3.gl) d3BuildShadow(D3.shadowRoofs);
    D3.dirty = true;
  }).catch(function(){
    D3.finishState = "none";
    D3.dirty = true;
  });
}

function d3LoadBadge(msg, show){
  if(typeof document === "undefined") return;
  var el = D3.loadEl || document.getElementById("v3LoadNote");
  if(!show){ if(el) el.hidden = true; return; }
  if(!el){
    var c = document.getElementById("cv3"), p = c && c.parentElement;
    if(!p) return;
    el = document.createElement("div");
    el.setAttribute("id", "v3LoadNote");
    el.style.cssText = "position:absolute;top:12px;left:50%;transform:translateX(-50%);padding:6px 12px;border-radius:6px;background:rgba(15,20,28,0.82);color:#e6edf3;font:13px/1.3 sans-serif;pointer-events:none;z-index:20;";
    p.appendChild(el);
    D3.loadEl = el;
  }
  el.textContent = msg || "Загрузка 3D-геометрии…";
  el.hidden = false;
}

function d3LoadVisual(attempt){
  var tr = attempt || 0;
  if(!tr && (D3.visualState === "loading" || D3.visualState === "ready")) return;
  D3.visualState = "loading";
  d3LoadBadge("Загрузка 3D-геометрии…", !!D3.on);
  var t0 = performance.now(), id = d3MapId();
  var url = d3AssetUrl("data/maps/" + id + "/world_visual.bin");
  var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, 60000) : null;
  fetch(url, ctrl ? {signal: ctrl.signal} : undefined).then(function(r){
    if(!r.ok) throw new Error("HTTP " + r.status);
    return r.arrayBuffer();
  }).then(function(buf){
    if(timer) clearTimeout(timer);
    if(!D3.gl){ d3LoadBadge("", false); return; }
    d3FreeVisual();
    D3.visual = d3ParseVisual(buf);
    D3.visualState = "ready";
    d3LoadBadge("", false);
    D3.stats.loadMs = +(performance.now() - t0).toFixed(1);
    D3.stats.chunksTotal = D3.visual.chunks.length;
    d3BuildShadow();
    D3.dirty = true;
  }).catch(function(err){
    if(timer) clearTimeout(timer);
    if(tr < 1 && D3.gl){ d3LoadVisual(tr + 1); return; }
    D3.visualState = "fallback";
    D3.coll = true;
    d3LoadBadge("", false);
    if(typeof logEvent === "function") logEvent("Загружен fallback-режим коллизий 3D: " + (err && err.message || err));
    D3.dirty = true;
  });
}

function d3EnsureWire(){
  if(D3.wireData || D3.wireLoading || !D3.visual || !D3.gl) return D3.wireData;
  D3.wireLoading = true;
  var gl = D3.gl, V = D3.visual, url = d3AssetUrl("data/maps/" + d3MapId() + "/world_visual.bin");
  fetch(url).then(function(r){ return r.arrayBuffer(); }).then(function(buf){
    D3.wireLoading = false;
    if(!D3.gl || !D3.wire) return;
    var dv = new DataView(buf), numChunks = dv.getUint16(6, true);
    var d0 = dv.getUint32(8, true), d1 = dv.getUint32(12, true), d2 = dv.getUint32(16, true), dS = dv.getUint32(20, true);
    var numV = dv.getUint32(24, true), numI = dv.getUint32(28, true);
    var vOff = 44 + numChunks*40 + (d0+d1+d2+dS)*16, iOff = vOff + numV*12;
    var verts = new Int16Array(numV*3), idx = new Uint16Array(buf, iOff, numI);
    for(var v = 0; v < numV; v++){
      var vp = vOff + v*12;
      verts[v*3] = dv.getInt16(vp, true); verts[v*3+1] = dv.getInt16(vp+2, true); verts[v*3+2] = dv.getInt16(vp+4, true);
    }
    var lines = [];
    for(var c = 0; c < V.chunks.length; c++){
      var draws = V.chunks[c].d2.length ? V.chunks[c].d2 : V.chunks[c].d1;
      for(var di = 0; di < draws.length; di++){
        var dr = draws[di], bv = dr.baseVertex;
        for(var t = 0; t + 2 < dr.indexCount; t += 3){
          var i0 = bv + idx[dr.firstIndex + t], i1 = bv + idx[dr.firstIndex + t + 1], i2 = bv + idx[dr.firstIndex + t + 2];
          lines.push(i0, i1, i1, i2, i2, i0);
        }
      }
    }
    var vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    var ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(lines), gl.STATIC_DRAW);
    D3.wireData = {vbo: vbo, ibo: ibo, cnt: lines.length};
    D3.dirty = true;
  }).catch(function(){ D3.wireLoading = false; });
  return D3.wireData;
}

// ---------- Диагностическая сборка коллизий m3() (только по запросу / fallback) ----------
var D3_FB = null;
function d3FloorBlocks(M){
  if(D3_FB) return D3_FB;
  var BS = 4, BN = Math.ceil(M.W / BS), L = new Array(BN*BN), st = M.floors.st, fz = M.floors.z, fk = M.floors.kind;
  for(var j = 0; j < M.W; j++) for(var i = 0; i < M.W; i++){
    var c = j*M.W + i;
    for(var q = st[c]; q < st[c+1]; q++){
      if(fk[q] !== 1) continue;
      var z = fz[q], bi = (i / BS) | 0, bj = (j / BS) | 0;
      for(var dj = -1; dj <= 1; dj++) for(var di = -1; di <= 1; di++){
        var x = bi+di, y = bj+dj; if(x < 0 || y < 0 || x >= BN || y >= BN) continue;
        var k = y*BN + x, A = L[k] || (L[k] = []), dup = false;
        for(var t = 0; t < A.length; t++) if(Math.abs(A[t] - z) < 6){ dup = true; break; }
        if(!dup) A.push(z);
      }
    }
  }
  return (D3_FB = {BS: BS, BN: BN, L: L});
}

function d3BuildColl(){
  if(D3.collMesh || !D3.gl) return D3.collMesh;
  var gl = D3.gl, M = m3();
  if(!M) return (D3.collMesh = {cnt: 0, ecnt: 0});
  var P = [], K = [], E = [], mats = M.mats || [];
  var push = function(a, b, c, kind){
    var ra = m3Radar(M, a[0], a[1]), rb = m3Radar(M, b[0], b[1]), rc = m3Radar(M, c[0], c[1]);
    P.push(ra[0], a[2]*D3_KZ, ra[1], rb[0], b[2]*D3_KZ, rb[1], rc[0], c[2]*D3_KZ, rc[1]);
    K.push(kind, kind, kind);
  };
  var T = M.tri, tf = M.triFlag, tm = M.triMat;
  for(var k = 0; k < tf.length; k++){
    if(!(tf[k] & 1)) continue;
    if(D3_HIDE[mats[tm[k]]]) continue;
    var o = k*9;
    push([T[o], T[o+1], T[o+2]], [T[o+3], T[o+4], T[o+5]], [T[o+6], T[o+7], T[o+8]], D3_SOFT[mats[tm[k]]] ? 1 : 0);
  }
  var Em = new Map();
  for(var ti = 0; ti < P.length/9; ti++){
    var a9 = ti*9;
    for(var e = 0; e < 3; e++){
      var ia = a9 + e*3, ib = a9 + ((e+1)%3)*3;
      var ka = Math.round(P[ia]*4) + "," + Math.round(P[ia+1]*4) + "," + Math.round(P[ia+2]*4);
      var kb = Math.round(P[ib]*4) + "," + Math.round(P[ib+1]*4) + "," + Math.round(P[ib+2]*4);
      var kk = ka < kb ? ka + "|" + kb : kb + "|" + ka;
      if(!Em.has(kk)){ Em.set(kk, 1); E.push(P[ia], P[ia+1], P[ia+2], P[ib], P[ib+1], P[ib+2]); }
    }
  }
  var buf = function(a){ var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); return b; };
  D3.collMesh = {p: buf(new Float32Array(P)), k: buf(new Float32Array(K)), cnt: P.length/3, e: buf(new Float32Array(E)), ecnt: E.length/3};
  return D3.collMesh;
}

function d3Build(){
  var gl = D3.gl, t0 = performance.now();
  var th = D3.theme = d3Theme();
  D3.cBg = th.overviewBg;
  D3.cFloor = d3Hex(th.cfg.palette[1]);
  D3.cProp = d3Hex(th.cfg.palette[0]);
  D3.cRock = d3Hex(th.cfg.palette[2]);
  D3.cT = d3Hex(d3Tok("--t", "#d9a24a"));
  D3.cCT = d3Hex(d3Tok("--ct", "#5a9bd9"));

  D3.capsule = d3Shape(gl, "capsule");
  D3.ring = d3Shape(gl, "ring");
  D3.sphere = d3Shape(gl, "sphere");
  D3.disc = d3Shape(gl, "disc");
  D3.quad = d3Shape(gl, "quad");
  D3.box = d3Shape(gl, "box");
  D3.cone = d3Shape(gl, "cone");
  D3.agentMeshes = d3BuildAgentMeshes(gl);
  D3._tmpM = new Float32Array(16);

  var skyBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 3,-1, -1,3]), gl.STATIC_DRAW);
  D3.skyBuf = skyBuf;
  var dt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dt);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 1, 1, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, new Uint32Array([0xffffffff]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  D3.dummyTex = dt;
  D3.lines = {p: gl.createBuffer(), c: gl.createBuffer()};

  D3.built = true;
  D3.stat = {tri: 0, edges: 0, ms: Math.round(performance.now() - t0)};
  d3LoadVisual();
  d3LoadFinish();
}

function d3Shape(gl, kind){
  var A = d3Acc(), wh = [1, 1, 1, 1], S = 18, i, j;
  var ring = function(y, r){ var o = []; for(var k = 0; k <= S; k++){ var a = k/S*Math.PI*2; o.push([Math.cos(a)*r, y, Math.sin(a)*r]); } return o; };
  if(kind === "capsule" || kind === "sphere"){
    var R = kind === "sphere" ? 1 : 0.24, H = kind === "sphere" ? 0 : 1 - 2*R, rows = [], ST = 8;
    for(i = 0; i <= ST; i++){ var th = -Math.PI/2 + i/ST*Math.PI/2; rows.push(ring((kind === "sphere" ? 0 : R) + Math.sin(th)*R, Math.cos(th)*R)); }
    for(i = 0; i <= ST; i++){ th = i/ST*Math.PI/2; rows.push(ring((kind === "sphere" ? 0 : R + H) + Math.sin(th)*R, Math.cos(th)*R)); }
    for(i = 0; i + 1 < rows.length; i++) for(j = 0; j < S; j++){ A.tri(rows[i][j], rows[i+1][j], rows[i+1][j+1], wh); A.tri(rows[i][j], rows[i+1][j+1], rows[i][j+1], wh); }
    for(i = 0; i < A.P.length; i += 3){
      var x = A.P[i], y = A.P[i+1], z = A.P[i+2], cy = kind === "sphere" ? 0 : Math.max(R, Math.min(R + H, y)), l = Math.hypot(x, y - cy, z) || 1;
      A.N[i] = x/l; A.N[i+1] = (y - cy)/l; A.N[i+2] = z/l;
    }
  } else if(kind === "ring"){
    var ro = ring(0, 1), ri = ring(0, 0.8);
    for(j = 0; j < S; j++){ A.tri(ri[j], ro[j+1], ro[j], wh); A.tri(ri[j], ri[j+1], ro[j+1], wh); }
  } else if(kind === "disc"){
    var rg = ring(0, 1); for(j = 0; j < S; j++) A.tri([0, 0, 0], rg[j+1], rg[j], wh);
  } else if(kind === "quad"){
    A.tri([-1,0,-1], [1,0,-1], [1,0,1], wh); A.tri([-1,0,-1], [1,0,1], [-1,0,1], wh);
  } else if(kind === "cone"){
    A.tri([1, 0, 0], [0, 0, 0.5], [0, 0, -0.5], wh);
  } else {
    var c = [[-1,0,-1],[1,0,-1],[1,0,1],[-1,0,1],[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]];
    [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]].forEach(function(f){ A.tri(c[f[0]], c[f[1]], c[f[2]], wh); A.tri(c[f[0]], c[f[2]], c[f[3]], wh); });
  }
  return d3Mesh(gl, A.P, A.N, A.C);
}

// ---------- Low-Poly модели агентов CS2 и оружия (локальный масштаб = px сцены, D3_KZ = 0.4) ----------
function d3BuildAgentMeshes(gl){
  var wh = [1, 1, 1, 1];
  var addBox = function(A, x0, y0, z0, x1, y1, z1, col, topScale){
    var s = topScale == null ? 1 : topScale;
    var mx = (x0 + x1)*0.5, mz = (z0 + z1)*0.5, hx = (x1 - x0)*0.5, hz = (z1 - z0)*0.5;
    var tx0 = mx - hx*s, tx1 = mx + hx*s, tz0 = mz - hz*s, tz1 = mz + hz*s;
    var v = [
      [x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],
      [tx0,y1,tz0],[tx1,y1,tz0],[tx1,y1,tz1],[tx0,y1,tz1]
    ];
    [[0,1,2,3],[4,7,6,5],[0,4,5,1],[1,5,6,2],[2,6,7,3],[3,7,4,0]].forEach(function(f){
      A.tri(v[f[0]], v[f[1]], v[f[2]], col);
      A.tri(v[f[0]], v[f[2]], v[f[3]], col);
    });
  };
  var addPrism = function(A, cx, y0, cz, rx0, rz0, rx1, rz1, y1, sides, col){
    var b0 = [], b1 = [];
    for(var i = 0; i <= sides; i++){
      var a = (i / sides) * Math.PI * 2 + Math.PI / sides;
      var ca = Math.cos(a), sa = Math.sin(a);
      b0.push([cx + ca*rx0, y0, cz + sa*rz0]);
      b1.push([cx + ca*rx1, y1, cz + sa*rz1]);
    }
    for(var j = 0; j < sides; j++){
      A.tri(b0[j], b1[j], b1[j+1], col); A.tri(b0[j], b1[j+1], b0[j+1], col);
      A.tri([cx, y0, cz], b0[j+1], b0[j], col);
      A.tri([cx, y1, cz], b1[j], b1[j+1], col);
    }
  };

  // Конечность (единичная длина 0..1 по Y, более плотная и с лёгким сужением к суставу)
  var limbA = d3Acc();
  addPrism(limbA, 0, 0, 0, 0.56, 0.56, 0.46, 0.46, 1.0, 8, wh);

  // Торс + бронежилет CT/T (локальный Y = 0 на тазе -> 9.0 до шеи)
  var mkTorso = function(isCT){
    var A = d3Acc();
    var baseCol = isCT ? [0.78, 0.84, 0.90, 1] : [0.88, 0.78, 0.64, 1];
    var vestCol = isCT ? [0.22, 0.28, 0.36, 1] : [0.34, 0.27, 0.20, 1];
    var darkCol = isCT ? [0.16, 0.20, 0.26, 1] : [0.24, 0.19, 0.14, 1];
    // Таз + пояс (плотно прикрывает верх бедер)
    addBox(A, -1.85, -0.4, -3.1, 1.85, 2.2, 3.1, darkCol, 0.96);
    // Основной торс (широкие плечи)
    addBox(A, -1.75, 2.2, -2.95, 1.75, 8.6, 2.95, baseCol, 1.32);
    // Упрощённый бронежилет
    addBox(A, -2.35, 2.3, -2.85, 2.35, 7.7, 2.85, vestCol, 1.05);
    if(isCT){
      addBox(A, -1.9, 7.5, -2.3, 1.5, 8.6, 2.3, vestCol, 0.9);
      addBox(A, -3.2, 2.7, -2.1, -2.2, 7.3, 2.1, darkCol, 0.92);
    } else {
      addBox(A, 1.95, 2.4, -2.3, 2.55, 4.7, 2.3, darkCol, 0.95);
    }
    // Шея
    addPrism(A, 0, 8.4, 0, 1.10, 1.10, 0.98, 0.98, 9.4, 6, baseCol);
    return d3Mesh(gl, A.P, A.N, A.C);
  };

  // Голова + каска CT / бандана T (локальный Y = 0 на основании шеи 24.8 px -> макушка ровно +4.0 = 28.8 px!)
  var mkHead = function(isCT, withHelmet){
    var A = d3Acc();
    var skin = [0.85, 0.72, 0.62, 1];
    var mask = isCT ? [0.24, 0.28, 0.34, 1] : [0.30, 0.24, 0.19, 1];
    var gear = isCT ? [0.20, 0.26, 0.35, 1] : [0.78, 0.42, 0.22, 1];
    // Базовая гранёная голова (0.0 .. 3.7 px, глаза около 1.0..1.4)
    addPrism(A, 0.15, 0.1, 0, 1.35, 1.25, 1.42, 1.32, 2.1, 8, mask);
    addPrism(A, 0.10, 2.1, 0, 1.42, 1.32, 1.08, 1.02, 3.65, 8, skin);
    // Забрало/очки или полоса глаз на +0.9..+1.8 (25.7..26.6 px ≈ 64u глаза)
    addBox(A, 1.20, 1.15, -0.95, 1.56, 1.75, 0.95, isCT ? [0.12, 0.16, 0.20, 1] : skin, 1.0);
    if(isCT && withHelmet){
      // Тактический шлем CT (верх ровно +4.0 px => 28.8 px = 72u!)
      addPrism(A, -0.05, 1.85, 0, 1.72, 1.65, 1.58, 1.52, 3.3, 8, gear);
      addPrism(A, -0.05, 3.3, 0, 1.58, 1.52, 0.85, 0.82, 4.0, 8, gear);
      addBox(A, 0.8, 2.15, -1.35, 1.95, 2.55, 1.35, gear, 0.9); // козырёк
    } else if(isCT){
      // Кепка CT без шлема
      addPrism(A, 0, 2.2, 0, 1.48, 1.38, 1.12, 1.05, 3.9, 8, gear);
      addBox(A, 0.8, 2.2, -1.1, 2.1, 2.5, 1.1, gear, 0.85);
    } else {
      // T: бандана/шапка облегающая (без объёмной каски) + узел сзади
      addPrism(A, 0.05, 1.95, 0, 1.50, 1.40, 1.12, 1.06, 3.85, 8, mask);
      addPrism(A, 0.05, 2.0, 0, 1.54, 1.44, 1.54, 1.44, 2.65, 8, gear);
      addBox(A, -1.9, 1.85, -0.45, -1.25, 2.55, 0.45, gear, 0.8); // узел банданы
    }
    return d3Mesh(gl, A.P, A.N, A.C);
  };

  // Компактное оружие (реальный размер CS2 * 0.4; начало в руке 0,0,0, ствол вдоль +X)
  var mkGun = function(kind){
    var A = d3Acc();
    var steel = [0.16, 0.18, 0.20, 1], wood = [0.46, 0.28, 0.14, 1], scope = [0.10, 0.12, 0.14, 1];
    if(kind === "sniper"){
      addBox(A, -3.2, -0.4, -0.42, 4.8, 0.75, 0.42, [0.22, 0.34, 0.22, 1]);
      addBox(A, 4.8, 0.15, -0.18, 12.2, 0.50, 0.18, steel);
      addBox(A, 0.2, 0.75, -0.26, 3.2, 1.35, 0.26, scope);
      addBox(A, 0.6, -1.1, -0.24, 1.8, -0.4, 0.24, steel);
    } else if(kind === "rifle"){
      addBox(A, -3.0, -0.35, -0.38, 0.2, 0.55, 0.38, wood);
      addBox(A, 0.0, -0.30, -0.40, 4.4, 0.72, 0.40, steel);
      addBox(A, 4.4, 0.10, -0.16, 9.0, 0.42, 0.16, steel);
      addBox(A, 1.6, -1.5, -0.22, 2.7, -0.3, 0.22, [0.24, 0.20, 0.16, 1]);
    } else if(kind === "smg"){
      addBox(A, -1.5, -0.3, -0.36, 3.6, 0.65, 0.36, steel);
      addBox(A, 3.6, 0.08, -0.15, 6.0, 0.38, 0.15, steel);
      addBox(A, 1.4, -1.4, -0.20, 2.2, -0.3, 0.20, steel);
    } else if(kind === "pistol"){
      addBox(A, -0.6, -0.9, -0.22, 0.5, 0.1, 0.22, steel);
      addBox(A, -0.6, 0.0, -0.22, 2.6, 0.52, 0.22, steel);
    } else {
      addBox(A, -0.6, -0.2, -0.16, 0.6, 0.2, 0.16, wood);
      addBox(A, 0.6, -0.05, -0.08, 2.2, 0.25, 0.08, [0.72, 0.75, 0.78, 1]);
    }
    return d3Mesh(gl, A.P, A.N, A.C);
  };

  return {
    limb: d3Mesh(gl, limbA.P, limbA.N, limbA.C),
    ctTorso: mkTorso(true),
    tTorso: mkTorso(false),
    ctHeadH: mkHead(true, true),
    ctHeadB: mkHead(true, false),
    tHead: mkHead(false, false),
    rifle: mkGun("rifle"),
    sniper: mkGun("sniper"),
    smg: mkGun("smg"),
    pistol: mkGun("pistol"),
    knife: mkGun("knife")
  };
}

// ---------- Включение ----------
function d3Init(){
  if(D3.gl || D3.failed) return !!D3.gl;
  var c = document.getElementById("cv3");
  if(c && !c._d3CtxBound){
    c._d3CtxBound = true;
    c.addEventListener("webglcontextlost", function(e){
      if(e && e.preventDefault) e.preventDefault();
      D3.ctxLost = true; D3.gl = null;
      if(typeof logEvent === "function") logEvent("WebGL-контекст 3D потерян");
    });
    c.addEventListener("webglcontextrestored", function(){
      D3.ctxLost = false; D3.gl = null; D3.failed = null;
      if(D3.on){ d3Init(); D3.dirty = true; }
    });
  }
  try{
    var gl = c.getContext("webgl2", {antialias: true, alpha: false, premultipliedAlpha: false});
    if(!gl) throw new Error("браузер не даёт WebGL2");
    D3.gl = gl;
    D3.pM = d3Prog(gl, D3_VS, D3_FS);
    D3.pL = d3Prog(gl, D3_LVS, D3_LFS);
    D3.pW = d3Prog(gl, D3_WVS, D3_WFS);
    D3.pVis = d3Prog(gl, D3.SHADERS.VIS_VS, D3.SHADERS.VIS_FS);
    D3.pSh = d3Prog(gl, D3.SHADERS.SH_VS, D3.SHADERS.SH_FS);
    D3.pSky = d3Prog(gl, D3.SHADERS.SKY_VS, D3.SHADERS.SKY_FS);
    D3.pWire = d3Prog(gl, D3.SHADERS.WIRE_VS, D3.SHADERS.WIRE_FS);
    d3Build();
  }catch(e){
    D3.failed = String(e && e.message || e);
    D3.gl = null;
    if(typeof logEvent === "function") logEvent("3D-вид не включился: " + D3.failed);
    return false;
  }
  return true;
}

function d3Toggle(on){
  if(on && (D3.failed || D3.ctxLost)){ D3.failed = null; D3.gl = null; D3.ctxLost = false; }
  if(on && !d3Init()){
    on = false;
    if(typeof showBanner === "function" && D3.failed) showBanner("3D-вид недоступен: " + D3.failed, "warn", 3500);
  }
  D3.on = on;
  D3.dirty = true;
  ["cv3", "v3Lab", "v3Tools"].forEach(function(id){ var el = document.getElementById(id); if(el) el.hidden = !on; });
  d3LoadBadge("Загрузка 3D-геометрии…", on && D3.visualState === "loading");
  if(!on){ var xc0 = document.getElementById("v3Cross"); if(xc0) xc0.hidden = true; }
  var b = document.getElementById("btn3d");
  if(b){ b.classList.toggle("on", on); b.title = D3.failed ? "3D-вид недоступен: " + D3.failed : b.title; }
  var bb3 = document.getElementById("btnBlast3d");
  if(bb3){ bb3.classList.toggle("on", on); bb3.title = D3.failed ? "3D-вид недоступен: " + D3.failed : "Переключить 2D / 3D"; }
  try{ localStorage.setItem("sim-3d", on ? "1" : "0"); }catch(e){}
}
