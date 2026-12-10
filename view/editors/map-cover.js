// [хозяева: —] =========================== вкладка «укрытия» редактора карты ===========================
var MED_C = { tool: "select", sel: null, rect: null };
function medCSel(){ var L = covList(); return L.filter(function(c){ return c.id === MED_C.sel || c.ownId === MED_C.sel; })[0] || null; }
// поставить укрытию категорию или число; совпало с автоматическим — правка убирается
function medCApply(cat, h){
  var c = medCSel(); if(!c) return;
  mapEdDo(function(){
    var id = c.ownId || c.id, o = COV_OWN[id] || {pt: [c.pt[0], c.pt[1]]};
    if(c.poly && c.byOwner) o.poly = c.poly;
    delete o.cat; delete o.h;
    if(h !== null && h !== undefined) o.h = h; else o.cat = cat;
    var same = !c.byOwner && ((o.h !== undefined && o.h === c.autoH) || (o.cat !== undefined && c.autoH === null && o.cat === c.autoCat));
    if(same) delete COV_OWN[id]; else COV_OWN[id] = o;
    MED_C.sel = id;
  });
  mapEdRefresh();
}
function medCAuto(){
  var c = medCSel(); if(!c || !c.own || c.byOwner) return;
  var id = c.ownId;
  mapEdDo(function(){ delete COV_OWN[id]; });
  MED_C.sel = c.id; mapEdRefresh();
}
function medCDelete(){
  var c = medCSel(); if(!c || !c.byOwner) return;
  mapEdDo(function(){ delete COV_OWN[c.id]; });
  MED_C.sel = null; mapEdRefresh();
}
var MED_C_HINTS = {
  select: "<b>Выбор.</b><ul><li>Клик по укрытию — выделить (жёлтое), видна его высота.</li><li>Кнопки или клавиши: 1 — выше головы, 2 — по грудь, 3 — низкое; или впиши высоту числом (единицы игры: рост 72, присев 54).</li><li>Правая кнопка — двигать карту. Esc — снять выделение.</li></ul>",
  rect: "<b>Новый кусок.</b><ul><li>Протяни прямоугольник по части стены, которая ниже остальной (выступ, бортик), — появится отдельное укрытие, ему можно поставить высоту.</li><li>Удалить такой кусок — кнопка «Удалить кусок».</li></ul>"
};
mapEdAddTab({
  id: "cover", label: "укрытия", doc: "cover",
  get: function(){ return COV_OWN; },
  set: function(d){ COV_OWN = mapEdClone(d); visInvalidate(); },
  code: function(){ return mapEdClone(COV_OWN_CODE); },
  toDoc: function(d){ return {own: covOwnToList(d)}; },
  fromDoc: function(b){
    var L = b && b.own;
    if(!Array.isArray(L)) return null;
    var num = function(v){ return typeof v === "number" && isFinite(v); };
    var ok = L.every(function(e){
      return e && typeof e.id === "string" && Array.isArray(e.pt) && num(e.pt[0]) && num(e.pt[1]) &&
        (e.cat === undefined || COV_CAT[e.cat]) && (e.h === undefined || (num(e.h) && e.h >= 0 && e.h <= 400)) &&
        (e.poly === undefined || (Array.isArray(e.poly) && e.poly.length >= 3 && e.poly.every(function(q){ return Array.isArray(q) && num(q[0]) && num(q[1]); })));
    });
    return ok ? covOwnFromList(L) : null;
  },
  reset: function(){ MED_C.rect = null; },
  render: function(body){
    body.innerHTML = '<div class="med-tools"><button data-t="select">Выбор</button><button data-t="rect">+ Кусок (прямоугольник)</button></div>' +
      '<div class="med-hint" id="medCHint"></div>' +
      '<div class="med-info" id="medCInfo"></div>' +
      '<div class="med-lv"><span>Высота:</span><button data-c="high">выше головы</button><button data-c="chest">по грудь</button><button data-c="low">низкое</button>' +
      '<input id="medCH" type="number" min="0" max="400" step="1" title="высота над полом, единицы игры (рост 72, присев 54)"> ед.</div>' +
      '<div class="med-row"><button id="medCAuto" title="Убрать правку выделенного укрытия — вернуть то, что посчитано автоматически">Как посчитано автоматически</button><button id="medCDel">Удалить кусок</button></div>';
    body.querySelectorAll("[data-t]").forEach(function(b){ b.addEventListener("click", function(){ MED_C.tool = b.getAttribute("data-t"); MED_C.rect = null; mapEdRefresh(); }); });
    body.querySelectorAll("[data-c]").forEach(function(b){ b.addEventListener("click", function(){ medCApply(b.getAttribute("data-c"), null); }); });
    mapEdEl("medCH").addEventListener("change", function(){ var v = Math.round(+this.value); if(this.value !== "" && isFinite(v) && v >= 0 && v <= 400) medCApply(null, v); });
    mapEdEl("medCAuto").addEventListener("click", medCAuto);
    mapEdEl("medCDel").addEventListener("click", medCDelete);
  },
  refresh: function(){
    var body = mapEdEl("mapEdBody"); if(!body || !mapEdEl("medCHint")) return;
    body.querySelectorAll("[data-t]").forEach(function(b){ b.className = b.getAttribute("data-t") === MED_C.tool ? "on" : ""; });
    mapEdEl("medCHint").innerHTML = MED_C_HINTS[MED_C.tool];
    var c = medCSel(), L = covList(), n = {high: 0, chest: 0, low: 0};
    L.forEach(function(k){ n[k.cat]++; });
    var txt = c ? c.name + ": " + COV_CAT[c.cat].name + ", высота " + covHText(c) +
      (c.own && !c.byOwner ? " (правка; автоматически: " + COV_CAT[c.autoCat].name + (c.autoH !== null ? ", " + Math.round(c.autoH) + " ед." : "") + ")" : "") +
      (c.byOwner ? " (кусок нарисован на странице)" : "") : "Ничего не выделено.";
    mapEdEl("medCInfo").textContent = txt + " Укрытий: " + L.length + " (выше головы " + n.high + ", по грудь " + n.chest + ", низких " + n.low + "), правок: " +
      Object.keys(COV_OWN).length + (COV_C.lost ? ", правок без укрытия (стену удалили): " + COV_C.lost : "") + ".";
    body.querySelectorAll("[data-c]").forEach(function(b){ b.disabled = !c; b.className = c && c.h === null && c.cat === b.getAttribute("data-c") ? "on" : ""; });
    var inp = mapEdEl("medCH"); inp.disabled = !c; if(document.activeElement !== inp) inp.value = c && c.h !== null && c.h !== undefined ? Math.round(c.h) : "";
    mapEdEl("medCAuto").disabled = !(c && c.own && !c.byOwner);
    mapEdEl("medCDel").disabled = !(c && c.byOwner);
  },
  down: function(w, e){
    if(MED_C.tool === "rect"){ MED_C.rect = {x0: w.x, y0: w.y, x1: w.x, y1: w.y}; return true; }
    var c = covAt(w.x, w.y);
    MED_C.sel = c ? (c.ownId || c.id) : null; mapEdRefresh();
    return !!c;
  },
  move: function(w){ if(MED_C.rect){ MED_C.rect.x1 = w.x; MED_C.rect.y1 = w.y; } },
  up: function(){
    var r = MED_C.rect; if(!r) return; MED_C.rect = null;
    var R1 = function(v){ return Math.round(v*10)/10; };
    var x0 = R1(Math.min(r.x0, r.x1)), x1 = R1(Math.max(r.x0, r.x1)), y0 = R1(Math.min(r.y0, r.y1)), y1 = R1(Math.max(r.y0, r.y1));
    if(x1 - x0 >= 3 && y1 - y0 >= 3){
      var id = "o" + Math.round((x0 + x1)/2) + "_" + Math.round((y0 + y1)/2);
      mapEdDo(function(){ COV_OWN[id] = {pt: [R1((x0 + x1)/2), R1((y0 + y1)/2)], cat: "high", poly: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]}; });
      MED_C.sel = id; MED_C.tool = "select";
    }
    mapEdRefresh();
  },
  key: function(e){
    if(e.key === "Escape"){ MED_C.sel = null; MED_C.rect = null; mapEdRefresh(); return true; }
    if(!medCSel()) return false;
    var k = {"1": "high", "2": "chest", "3": "low"}[e.key];
    if(k){ medCApply(k, null); return true; }
    if(e.key === "Delete" && medCSel().byOwner){ medCDelete(); return true; }
    return false;
  },
  draw: function(){
    // сам слой укрытий рисует covDraw (он включён, пока открыта вкладка); здесь — правки и выделение
    var S = view.scale, L = covList();
    ctx.setLineDash([3/S, 3/S]); ctx.strokeStyle = "rgba(255,255,255,0.95)"; ctx.lineWidth = 1.4/S;
    L.forEach(function(c){ if(c.own || c.byOwner){ covPath(c.poly); ctx.stroke(); } });
    ctx.setLineDash([]);
    var c = medCSel();
    if(c){ covPath(c.poly); ctx.fillStyle = "rgba(255,215,90,0.35)"; ctx.fill(); ctx.strokeStyle = "rgba(255,215,90,1)"; ctx.lineWidth = 2.5/S; ctx.stroke(); }
    if(MED_C.rect){ var r = MED_C.rect; ctx.setLineDash([6/S, 4/S]); ctx.strokeStyle = "rgba(120,230,140,1)"; ctx.lineWidth = 2/S;
      ctx.strokeRect(Math.min(r.x0, r.x1), Math.min(r.y0, r.y1), Math.abs(r.x1 - r.x0), Math.abs(r.y1 - r.y0)); ctx.setLineDash([]); }
  }
});

var chkWallbang = document.getElementById("chkWallbang");
function wbLayerOn(){ return chkWallbang.checked || (mapEdOn() && MAPED.tab === "wallbang"); }
function wbColor(mat, a){ var c = (WB_MAT[mat] || WB_MAT.wood).col; return "rgba(" + c[0] + "," + c[1] + "," + c[2] + "," + a + ")"; }
var WB_VPK_C = {key: null, list: [], mats: {}, ak: 0, awpOnly: 0};
var WB_VPK_HOVER = null;
function wbVpkScan(){
  var key = (typeof MAP !== "undefined" && MAP && MAP.map ? MAP.map : "") + "|" + WALLS_SIG + "|" + JSON.stringify(WB_OWN);
  if(WB_VPK_C.key === key) return WB_VPK_C.list;
  var M = typeof m3 === "function" ? m3() : null;
  if(!M || typeof wbTraceRay !== "function" || typeof NAVAREAS === "undefined"){
    WB_VPK_C = {key: key, list: [], mats: {}, ak: 0, awpOnly: 0};
    return WB_VPK_C.list;
  }
  var pts = [], seenPt = {}, cell = 80, grid = {};
  for(var ni = 0; ni < NAVAREAS.length; ni++){
    var ar = NAVAREAS[ni];
    if(NAV_BLOCKED[ar.id] || !(zoneGraph[ar.id] || []).length) continue;
    var c = zoneCentroid(ar);
    var fz = navFloorZ(ar, c.x, c.y);
    var pk = Math.round(c.x / 28) + "," + Math.round(c.y / 28) + "," + Math.round(fz / 48);
    if(seenPt[pk]) continue;
    seenPt[pk] = 1;
    var idx = pts.length;
    pts.push({x: c.x, y: c.y, z: fz});
    var gk = Math.floor(c.x / cell) + "," + Math.floor(c.y / cell);
    (grid[gk] || (grid[gk] = [])).push(idx);
  }
  var hitsMap = {};
  for(var i = 0; i < pts.length; i++){
    var a = pts[i], gx0 = Math.floor(a.x / cell), gy0 = Math.floor(a.y / cell);
    for(var dx = -2; dx <= 2; dx++){
      for(var dy = -2; dy <= 2; dy++){
        var bucket = grid[(gx0 + dx) + "," + (gy0 + dy)];
        if(!bucket) continue;
        for(var bi = 0; bi < bucket.length; bi++){
          var j = bucket[bi];
          if(j <= i) continue;
          var b = pts[j];
          if(!navSameFloorZ(a.z, b.z, 64)) continue;
          var d = DM.hypot(b.x - a.x, b.y - a.y);
          if(d < 45 || d > 195) continue;
          if(typeof hasLOS === "function" && hasLOS(a.x, a.y, b.x, b.y, a.z, b.z)) continue;
          var rAwp = wbTraceRay(a.x, a.y, a.z, b.x, b.y, b.z, "AWP");
          if(!rAwp || !rAwp.ok || rAwp.source !== "vpk3d" || !rAwp.hits || !rAwp.hits.length) continue;
          var h0 = rAwp.hits[0];
          var mx = (h0.x0 + h0.x1) * 0.5, my = (h0.y0 + h0.y1) * 0.5, mz = (h0.z0 + h0.z1) * 0.5;
          var rAk = wbTraceRay(a.x, a.y, a.z, b.x, b.y, b.z, "AK");
          var akOk = !!(rAk && rAk.ok);
          var hk = Math.round(mx / 14) + "," + Math.round(my / 14) + "," + Math.round(mz / 48);
          var prev = hitsMap[hk];
          if(!prev || (akOk && !prev.akOk) || (akOk === prev.akOk && rAwp.penDmg > prev.awpDmg)){
            var rM4 = wbTraceRay(a.x, a.y, a.z, b.x, b.y, b.z, "M4");
            hitsMap[hk] = {
              x0: h0.x0, y0: h0.y0, z0: h0.z0, x1: h0.x1, y1: h0.y1, z1: h0.z1,
              mx: mx, my: my, mz: mz,
              ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z,
              mat: rAwp.mat, vpkMat: rAwp.vpkMat || rAwp.mat, thick: rAwp.thick,
              akOk: akOk, akDmg: akOk ? rAk.penDmg : 0,
              m4Ok: !!(rM4 && rM4.ok), m4Dmg: (rM4 && rM4.ok) ? rM4.penDmg : 0,
              awpDmg: rAwp.penDmg,
              prim: h0.prim,
              callout: typeof calloutName === "function" ? calloutName(mx, my) : ""
            };
          }
        }
      }
    }
  }
  var list = Object.keys(hitsMap).map(function(k){ return hitsMap[k]; });
  var mats = {}, akCnt = 0, awpOnly = 0;
  list.forEach(function(it){
    mats[it.mat] = (mats[it.mat] || 0) + 1;
    if(it.akOk) akCnt++; else awpOnly++;
  });
  WB_VPK_C = {key: key, list: list, mats: mats, ak: akCnt, awpOnly: awpOnly};
  return list;
}
function wbVpkAt(x, y){
  var list = wbVpkScan(); if(!list.length) return null;
  var rMax = Math.min(18, Math.max(8, 14 / Math.max(0.25, view.scale))), best = null, bd = rMax;
  for(var i = 0; i < list.length; i++){
    var it = list[i], d = distToSeg(x, y, [it.x0, it.y0, it.x1, it.y1]);
    var dm = DM.hypot(it.mx - x, it.my - y), dd = Math.min(d, dm);
    if(dd < bd){ bd = dd; best = it; }
  }
  return best;
}
function wbProbeDraw(S){
  var st = chkWallbang._wbProbe;
  if(!st || !st.a) return;
  ctx.save();
  if(!st.b){
    ctx.fillStyle = "#5eead4"; ctx.beginPath(); ctx.arc(st.a.x, st.a.y, 4.5 / S, 0, Math.PI * 2); ctx.fill();
    ctx.restore(); return;
  }
  var r = st.cache;
  if(!r && typeof wbTraceRay === "function"){
    var az = st.a.floorZ != null ? st.a.floorZ : (typeof visFloorAt === "function" ? visFloorAt(st.a.x, st.a.y) : 0);
    var bz = st.b.floorZ != null ? st.b.floorZ : (typeof visFloorAt === "function" ? visFloorAt(st.b.x, st.b.y) : az);
    var wkList = ["AK", "AWP", "M4", "DEAGLE", "GLOCK"], byW = {};
    wkList.forEach(function(wk){ byW[wk] = wbTraceRay(st.a.x, st.a.y, az, st.b.x, st.b.y, bz, wk); });
    r = st.cache = {a: {x: st.a.x, y: st.a.y, z: az}, b: {x: st.b.x, y: st.b.y, z: bz}, byW: byW};
  }
  if(!r){ ctx.restore(); return; }
  var ak = r.byW.AK || {}, awp = r.byW.AWP || {};
  var col = ak.ok ? "#4ade80" : (awp.ok ? "#facc15" : "#f87171");
  ctx.strokeStyle = col; ctx.lineWidth = 2.4 / S; ctx.beginPath(); ctx.moveTo(r.a.x, r.a.y); ctx.lineTo(r.b.x, r.b.y); ctx.stroke();
  [r.a, r.b].forEach(function(p){ ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, 4 / S, 0, Math.PI * 2); ctx.fill(); });
  var hits = (ak.ok && ak.hits) ? ak.hits : (awp.ok && awp.hits ? awp.hits : []);
  hits.forEach(function(h){
    ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.arc(h.x0, h.y0, 3 / S, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#38bdf8"; ctx.beginPath(); ctx.arc(h.x1, h.y1, 3 / S, 0, Math.PI * 2); ctx.fill();
  });
  var mx = (r.a.x + r.b.x) * 0.5, my = (r.a.y + r.b.y) * 0.5;
  var zTag = "z " + Math.round(r.a.z) + "→" + Math.round(r.b.z);
  var summary = ak.ok
    ? ("VPK " + (ak.vpkMat || ak.mat) + " · " + ak.thick + "u · " + zTag + " | AK:" + Math.round(ak.penDmg) + " AWP:" + (awp.ok ? Math.round(awp.penDmg) : 0))
    : (awp.ok ? ("VPK " + (awp.vpkMat || awp.mat) + " · " + awp.thick + "u · " + zTag + " | только AWP:" + Math.round(awp.penDmg)) : ("не пробивается (" + (ak.reason || "solid") + ", " + zTag + ")"));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  var sp = typeof navWorldToScreen === "function" ? navWorldToScreen(mx, my) : {x: mx * S + view.panX, y: my * S + view.panY};
  ctx.font = "600 11px 'IBM Plex Sans',sans-serif";
  var tw = ctx.measureText(summary).width + 12;
  ctx.fillStyle = "rgba(10,14,9,0.92)"; ctx.fillRect(sp.x - tw * 0.5, sp.y - 24, tw, 18);
  ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.strokeRect(sp.x - tw * 0.5, sp.y - 24, tw, 18);
  ctx.fillStyle = "#eef2e6"; ctx.textAlign = "center"; ctx.fillText(summary, sp.x, sp.y - 11);
  ctx.restore();
}
function wbDraw(){
  if(!wbLayerOn()) return;
  var S = view.scale, ed = mapEdOn() && MAPED.tab === "wallbang";
  var vpkList = wbVpkScan();
  vpkList.forEach(function(it){
    var len = DM.hypot(it.x1 - it.x0, it.y1 - it.y0);
    ctx.lineCap = "round";
    if(len >= 1.5){
      ctx.strokeStyle = wbColor(it.mat, it.akOk ? 0.92 : 0.7);
      ctx.lineWidth = Math.max(3, 5 / S);
      ctx.beginPath(); ctx.moveTo(it.x0, it.y0); ctx.lineTo(it.x1, it.y1); ctx.stroke();
    }
    var r = Math.max(2.6, 4.2 / S);
    ctx.fillStyle = wbColor(it.mat, it.akOk ? 0.9 : 0.72);
    ctx.beginPath(); ctx.arc(it.mx, it.my, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = Math.max(1, 1.4 / S);
    ctx.strokeStyle = it.akOk ? "rgba(255,255,255,0.9)" : "rgba(250,204,21,0.95)";
    if(!it.akOk) ctx.setLineDash([2.5 / S, 2 / S]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "butt";
  });
  if(WB_VPK_HOVER){
    var hv = WB_VPK_HOVER;
    ctx.save();
    ctx.strokeStyle = hv.akOk ? "#4ade80" : "#facc15";
    ctx.lineWidth = 2.2 / S;
    ctx.beginPath(); ctx.moveTo(hv.ax, hv.ay); ctx.lineTo(hv.bx, hv.by); ctx.stroke();
    ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.arc(hv.x0, hv.y0, 3.6 / S, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#38bdf8"; ctx.beginPath(); ctx.arc(hv.x1, hv.y1, 3.6 / S, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  wbList().slice().sort(function(a, b){ return covPolyArea(b.poly) - covPolyArea(a.poly); }).forEach(function(c){
    if(!ed && !c.own && !c.byOwner && vpkList.length) return;
    if(!c.on && !ed) return;
    covPath(c.poly);
    if(c.on){ ctx.fillStyle = wbColor(c.mat, 0.75); ctx.fill(); }
    else { ctx.fillStyle = "rgba(120,120,120,0.35)"; ctx.fill(); }
    ctx.lineJoin = "round"; ctx.lineWidth = 2/S; ctx.strokeStyle = c.on ? "rgba(255,255,255,0.95)" : "rgba(200,200,200,0.8)";
    ctx.setLineDash(c.on ? [] : [4/S, 3/S]); ctx.stroke(); ctx.setLineDash([]); ctx.lineJoin = "miter";
    if(c.on){
      var r = Math.max(4, 7/S);
      ctx.strokeStyle = "rgba(20,14,8,0.9)"; ctx.lineWidth = 1.6/S;
      for(var k = -1; k <= 1; k++){ ctx.beginPath(); ctx.moveTo(c.pt[0] - r, c.pt[1] + k*r*0.6); ctx.lineTo(c.pt[0] + r, c.pt[1] + k*r*0.6); ctx.stroke(); }
    }
  });
  wbProbeDraw(S);
  wbLegend();
  chkWallbang._wbVpkSummary = {
    total: vpkList.length,
    ak: WB_VPK_C.ak,
    awpOnly: WB_VPK_C.awpOnly,
    first: vpkList[0] ? {
      mx: vpkList[0].mx, my: vpkList[0].my,
      mat: vpkList[0].mat, vpkMat: vpkList[0].vpkMat,
      sp: typeof navWorldToScreen === "function" ? navWorldToScreen(vpkList[0].mx, vpkList[0].my) : {x: vpkList[0].mx * S + view.panX, y: vpkList[0].my * S + view.panY}
    } : null
  };
}
function wbLegend(){
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  var cvRect = cv.getBoundingClientRect();
  var ec = document.getElementById("econ"), sb = document.getElementById("scoreboard"), vc = document.getElementById("voice");
  var plT = document.getElementById("plT"), plCT = document.getElementById("plCT"), pf = document.getElementById("plFocus"), ph = document.getElementById("pfPhoto");
  var leftMin = 20 + (hgtLayerOn() ? 332 : 0) + (covLayerOn() ? 332 : 0);
  if(plT){ var rL = plT.getBoundingClientRect(); if(rL.width > 0) leftMin = Math.max(leftMin, Math.ceil(rL.right - cvRect.left + 12)); }
  if(ec && ec.offsetHeight){ var rE = ec.getBoundingClientRect(); if(rE.width > 0 && rE.left - cvRect.left < cv.width * 0.4) leftMin = Math.max(leftMin, Math.ceil(rE.right - cvRect.left + 12)); }
  var rightMax = cv.width - 16;
  if(plCT){ var rR = plCT.getBoundingClientRect(); if(rR.width > 0) rightMax = Math.min(rightMax, Math.floor(rR.left - cvRect.left - 12)); }
  var vpkMats = WB_VPK_C.mats || {};
  var used = {};
  Object.keys(vpkMats).forEach(function(k){ if(vpkMats[k] > 0) used[k] = 1; });
  if(!Object.keys(used).length) wbList().forEach(function(c){ if(c.on) used[c.mat] = 1; });
  var mats = Object.keys(WB_MAT).filter(function(k){ return used[k]; });
  var twoCol = mats.length > 4 && (rightMax - leftMin) >= 400;
  var w = twoCol ? Math.min(440, rightMax - leftMin - 16) : Math.min(340, Math.max(220, rightMax - leftMin - 16));
  var x0 = leftMin + 8;
  if(x0 + w + 8 > rightMax) x0 = Math.max(8, rightMax - w - 8);
  var rows = twoCol ? Math.ceil(mats.length / 2) : mats.length;
  var h = 84 + rows * 19;
  var by = cv.height - 10;
  var xOver = function(r){ return r && r.width > 0 && r.height > 0 && (x0 - 8) < (r.right - cvRect.left) && (x0 + w + 8) > (r.left - cvRect.left); };
  if(ec && ec.offsetHeight){ var rE2 = ec.getBoundingClientRect(); if(xOver(rE2)) by = Math.min(by, rE2.top - cvRect.top - 10); }
  if(vc && vc.offsetHeight){ var rV2 = vc.getBoundingClientRect(); if(xOver(rV2)) by = Math.min(by, rV2.top - cvRect.top - 10); }
  [pf, ph].forEach(function(el){
    if(!el || !el.offsetHeight) return;
    var rF = el.getBoundingClientRect();
    if(!xOver(rF)) return;
    var rx = Math.ceil(rF.right - cvRect.left + 12);
    var vLeft = (vc && vc.offsetHeight) ? (vc.getBoundingClientRect().left - cvRect.left - 10) : Infinity;
    if(rx + w + 8 <= Math.min(rightMax, vLeft)) x0 = Math.max(x0, rx);
    else by = Math.min(by, Math.floor(rF.top - cvRect.top - 10));
  });
  var topMin = 12;
  if(sb && sb.offsetHeight){ var rS = sb.getBoundingClientRect(); if(rS.width > 0) topMin = Math.max(topMin, Math.ceil(rS.bottom - cvRect.top + 8)); }
  var y0 = Math.max(topMin + 26, by - h + 26);
  ctx.fillStyle = "rgba(10,14,9,0.92)"; ctx.fillRect(x0 - 8, y0 - 26, w + 16, h);
  ctx.strokeStyle = "rgba(120,140,100,0.6)"; ctx.lineWidth = 1; ctx.strokeRect(x0 - 8.5, y0 - 26.5, w + 17, h + 1);
  chkWallbang._wbLegendRect = {x: x0 - 8, y: y0 - 26, w: w + 16, h: h};
  ctx.font = "600 11px 'IBM Plex Sans',sans-serif"; ctx.fillStyle = "#e8ecdd"; ctx.textAlign = "left";
  var title = WB_VPK_C.list.length
    ? ("VPK-прострелы: " + WB_VPK_C.list.length + " мест (AK/M4: " + WB_VPK_C.ak + ", только AWP: " + WB_VPK_C.awpOnly + ")")
    : "Прострелы: куски стен, которые пробивает пуля";
  ctx.fillText(title, x0, y0 - 9, w);
  var y = y0 + 8;
  var colW = twoCol ? Math.floor((w - 10) / 2) : w;
  for(var mi = 0; mi < mats.length; mi++){
    var k = mats[mi], m = WB_MAT[k], cnt = vpkMats[k] || 0;
    var col = twoCol ? (mi % 2) : 0, row = twoCol ? Math.floor(mi / 2) : mi;
    var cx = x0 + col * (colW + 10), cy = y + row * 19;
    ctx.fillStyle = wbColor(k, 0.9); ctx.fillRect(cx, cy - 9, 16, 12);
    ctx.strokeStyle = "#fff"; ctx.lineWidth = 1.5; ctx.strokeRect(cx + .5, cy - 8.5, 15, 11);
    ctx.fillStyle = "#e8ecdd"; ctx.font = "600 11px 'IBM Plex Sans',sans-serif";
    ctx.fillText(m.name + (cnt ? " (" + cnt + ")" : ""), cx + 22, cy, colW - (twoCol ? 24 : 92));
    if(!twoCol){
      var ak = wbAfter(2, 36, k, 8);
      ctx.font = "11px 'IBM Plex Sans',sans-serif"; ctx.fillStyle = "#c9cfbd";
      ctx.fillText("AK 8u: " + (ak >= 1 ? Math.round(ak) + "/36" : "нет"), cx + colW - 68, cy, 68);
    }
  }
  var fy = y + rows * 19;
  ctx.font = "11px 'IBM Plex Sans',sans-serif";
  ctx.fillStyle = "#c9cfbd";
  ctx.fillText("Сплошной — AK/M4 · Пунктир — только AWP (толщ. > 90u не пробивает)", x0, fy, w);
  ctx.fillText("Наведи на прострел — материал VPK, толщина и урон.", x0, fy + 14, w);
  ctx.fillStyle = "#9fd89a";
  ctx.fillText("Shift+клик ×2 — проба VPK · Alt+клик — этаж точки · ПКМ сброс.", x0, fy + 28, w);
  ctx.restore();
}

// ---------- подсказка при наведении ----------
var wbTip = document.getElementById("wbTip");
function wbR(v){ return Math.round(v); }
function wbTipText(x, y){
  var v = wbVpkAt(x, y);
  WB_VPK_HOVER = v || null;
  if(v){
    var m = WB_MAT[v.mat] || {name: v.mat};
    var t = [];
    t.push("<b>" + (v.callout || "Прострел VPK") + "</b> · VPK");
    t.push("VPK: <code>" + v.vpkMat + "</code> (" + m.name + ") · толщина <b>" + v.thick + " u</b> · z " + Math.round(v.mz));
    t.push("AK-47: " + (v.akOk ? ("<b>" + Math.round(v.akDmg) + "</b> ед.") : "<b>не пробивает</b>") +
      " · M4: " + (v.m4Ok ? ("<b>" + Math.round(v.m4Dmg) + "</b> ед.") : "нет") +
      " · AWP: <b>" + Math.round(v.awpDmg) + "</b> ед.");
    t.push("<span style='opacity:.75'>VPK 3D · wbTraceRay (" + (v.prim || "tri") + ")</span>");
    return t.join("<br>");
  }
  var c = wbAt(x, y, mapEdOn() && MAPED.tab === "wallbang"); if(!c) return null;
  var m = WB_MAT[c.mat], t = [];
  t.push("<b>" + c.name + "</b>" + (c.own ? " (правка)" : ""));
  if(!c.on){ t.push("не простреливается (правка владельца)"); return t.join("<br>"); }
  t.push(m.name + " · толщина " + c.t + " ед." + (c.radarT ? " <span style='opacity:.6'>(стена на радаре ~" + c.radarT + " ед.)</span>" : ""));
  [["AK", "AK-47"], ["AWP", "AWP"]].forEach(function(r){
    var d = wbChest(r[0], c.mat, c.t), w = WEAPONS[r[0]];
    t.push(r[1] + " в грудь: " + (d[0] >= 1 ? "<b>" + wbR(d[0]) + "</b> из " + w.dmg + ", в броне " + wbR(d[1]) : "<b>не пробивает</b>"));
  });
  var yes = [], no = [];
  Object.keys(WEAPONS).forEach(function(k){
    var d = wbChest(k, c.mat, c.t); if(!d) return;
    (d[0] >= 1 ? yes : no).push(WEAPONS[k].name + (d[0] >= 1 ? " " + wbR(d[1]) : ""));
  });
  t.push("<span style='opacity:.85'>пробивает (в грудь, в броне): " + (yes.join(", ") || "ничего") + "</span>");
  if(no.length) t.push("<span style='opacity:.85'>не пробивает: " + no.join(", ") + "</span>");
  if(c.own && !c.byOwner && (c.mat !== c.autoMat || c.t !== c.autoT)) t.push("автоматически: " + WB_MAT[c.autoMat].name + ", " + c.autoT + " ед.");
  if(c.note) t.push(c.note);
  if(c.sure) t.push("<span style='color:#9fd89a'>из источников:</span> " + c.sure);
  if(c.guess) t.push("<span style='color:#f0c060'>предположение:</span> " + c.guess);
  t.push("<span style='opacity:.6'>урон в упор, без падения с дистанцией · " + c.callout + " · " + c.id + "</span>");
  return t.join("<br>");
}
cv.addEventListener("mousemove", function(e){
  if(!wbLayerOn()){ WB_VPK_HOVER = null; wbTip.style.display = "none"; return; }
  var prevH = WB_VPK_HOVER;
  var w = navScreenToWorld(e.clientX, e.clientY), txt = wbTipText(w.x, w.y);
  if(prevH !== WB_VPK_HOVER) draw();
  if(!txt){ wbTip.style.display = "none"; return; }
  hgtTip.style.display = "none"; covTip.style.display = "none";   // над простреливаемым куском его подсказка главнее
  var r = cv.getBoundingClientRect();
  wbTip.innerHTML = txt; wbTip.style.display = "block";
  var px = e.clientX - r.left + 16, py = e.clientY - r.top + 14;
  if(px + wbTip.offsetWidth > r.width - 4) px = e.clientX - r.left - wbTip.offsetWidth - 12;
  if(py + wbTip.offsetHeight > r.height - 4) py = Math.max(4, e.clientY - r.top - wbTip.offsetHeight - 10);
  wbTip.style.left = px + "px"; wbTip.style.top = py + "px";
});
cv.addEventListener("mouseleave", function(){ WB_VPK_HOVER = null; wbTip.style.display = "none"; });
cv.addEventListener("mousedown", function(e){
  if(!wbLayerOn()) return;
  var st = chkWallbang._wbProbe || (chkWallbang._wbProbe = {a: null, b: null, cache: null});
  if(e.button === 2 && st.a){ st.a = null; st.b = null; st.cache = null; draw(); return; }
  if(e.button === 0 && e.altKey && st.a && typeof m3 === "function" && typeof m3Floors === "function"){
    var wAlt = navScreenToWorld(e.clientX, e.clientY), M = m3();
    var targetPt = (!st.b || DM.hypot(wAlt.x - st.a.x, wAlt.y - st.a.y) <= DM.hypot(wAlt.x - st.b.x, wAlt.y - st.b.y)) ? st.a : st.b;
    var fl = M ? m3Floors(M, targetPt.x, targetPt.y) : [];
    if(fl.length > 1){
      var curZ = targetPt.floorZ != null ? targetPt.floorZ : fl[fl.length - 1];
      var idx = 0, bestDz = Infinity;
      for(var fi = 0; fi < fl.length; fi++){ var dz = Math.abs(fl[fi] - curZ); if(dz < bestDz){ bestDz = dz; idx = fi; } }
      targetPt.floorZ = fl[(idx + 1) % fl.length];
      st.cache = null;
      draw();
    }
    return;
  }
  if(e.button !== 0 || !e.shiftKey) return;
  var w = navScreenToWorld(e.clientX, e.clientY);
  if(!st.a || (st.a && st.b)){ st.a = {x: w.x, y: w.y}; st.b = null; st.cache = null; }
  else { st.b = {x: w.x, y: w.y}; st.cache = null; }
  draw();
});
chkWallbang.addEventListener("change", function(){ if(!this.checked){ WB_VPK_HOVER = null; wbTip.style.display = "none"; } draw(); });

