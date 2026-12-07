/**
 * Изолированный стенд физической верификации лайнапов nades.ai внутри Scenario Lab.
 * Использует реальную физику sim-cs2 (nadeLaunch / nadeStep / nadesTick / m3NadeTrace),
 * штатный 3D POV (D3.cam="fp" с точными yaw/pitch) и оригинальную звуковую систему SND.
 */
(function(){
  if(window.NAI_BENCH && window.NAI_BENCH._inited) return;

  var H = null;
  var SLOT_COLORS = ["#74cc6c", "#38d9f5", "#ffb067", "#c48cff", "#ff7494"];
  var NADE_TAC = { smoke: 175, molly: 150, inc: 110, he: 350, flash: 350 };
  var B = {
    _inited: true,
    ready: false,
    loading: false,
    err: null,
    sample: null,
    resultsById: {},
    incompatIds: {},
    mappingById: {},
    db: null,
    filterSide: "all",
    filterType: "all",
    filterTech: "all",
    filterDest: "all",
    filterStatus: "all",
    sortBy: "default",
    instaSide: "all",
    instaSpawnIdx: "all",
    search: "",
    active: false,
    playing: false,
    speed: 1,
    cleanHud: true,
    lu: null,
    pre: null,
    sim: null,
    caster: null,
    casterId: null,
    combo: null,
    comboAlts: {},
    comboTimingMode: "sync",
    focusSlotIdx: 0,
    focusNadeWhy: null,
    timer: null,
    rafId: null,
    frames: [],
    frameIdx: 0,
    releaseFrameIdx: 0,
    totalTicks: 120,
    showRef: true,
    showSim: true,
    showTac: true,
    userToggledRef: false,
    userToggledSim: false,
    fpFov: 90,
    showCmp: false,
    refImgUrl: null,
    keysBound: false
  };

  function injectCss(){
    if(document.getElementById("naiCss")) return;
    var st = document.createElement("style");
    st.id = "naiCss";
    st.textContent = [
      ".naiTop{display:flex;gap:6px;align-items:center;margin-bottom:8px;flex-wrap:wrap}",
      ".naiTop input{flex:1 1 200px;min-width:160px}.naiTop select{width:auto!important;min-width:118px;max-width:165px}",
      ".naiChips{display:flex;gap:4px;align-items:center;flex-wrap:wrap;margin-bottom:8px}",
      ".naiChip{height:24px;padding:0 8px;border-radius:999px;border:1px solid var(--line);background:var(--panel-2);color:var(--text-dim);font:500 11px var(--ui);cursor:pointer;transition:background var(--d1) var(--ease),border-color var(--d1) var(--ease),color var(--d1) var(--ease)}",
      ".naiChip:hover{color:var(--text);border-color:var(--line-2)}.naiChip.on{background:var(--accent-soft);color:var(--accent);border-color:rgba(179,205,99,.55)}",
      ".naiStatBar{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;font:500 11.5px var(--num);color:var(--text-dim)}",
      ".naiCard{position:relative;background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r);padding:10px 12px;cursor:pointer;transition:border-color var(--d1) var(--ease),transform var(--d1) var(--ease)}",
      ".naiCard:hover{border-color:var(--line-2)}.naiCard:active{transform:scale(.99)}.naiCard.on{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}",
      ".naiRow{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:6px}",
      ".naiTag{display:inline-block;padding:2px 6px;border-radius:4px;font:600 10px/1.3 var(--num);letter-spacing:.3px;text-transform:uppercase;font-variant-numeric:tabular-nums}",
      ".nai-smoke{background:rgba(190,200,210,.18);color:#dce4ec}.nai-flash{background:rgba(255,244,180,.2);color:#fff2a6}",
      ".nai-he{background:rgba(235,90,75,.22);color:#ff8a7a}.nai-molly{background:rgba(255,150,55,.22);color:#ffb067}.nai-inc{background:rgba(95,180,255,.22);color:#85ccff}.nai-combo{background:rgba(179,205,99,.2);color:var(--accent)}.nai-insta{background:rgba(56,217,245,.18);color:#6fe4fa}",
      ".naiBadge{padding:2px 6px;border-radius:4px;font:600 10px/1.3 var(--num);font-variant-numeric:tabular-nums;white-space:nowrap}",
      ".naiBadge.ok{background:rgba(116,204,108,.2);color:#8be384}.naiBadge.warn{background:rgba(240,180,75,.2);color:#ffd070}.naiBadge.bad{background:rgba(235,88,78,.2);color:#ff8c84}.naiBadge.mute{background:rgba(140,155,170,.16);color:var(--text-dim)}",
      ".naiTitle{font:600 13px/1.35 var(--ui);color:var(--text);margin-bottom:3px}",
      ".naiSub{font:400 11px/1.35 var(--num);color:var(--text-dim);font-variant-numeric:tabular-nums}",
      ".naiKv{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:8px 0}",
      ".naiKv>div{background:var(--panel-2);border-radius:var(--r-sm);padding:6px 8px;font:500 11px/1.35 var(--num);font-variant-numeric:tabular-nums}",
      ".naiKv em{display:block;font-style:normal;font:500 10px/1.2 var(--ui);color:var(--text-dim);margin-bottom:2px}",
      ".naiBtns{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}",
      ".naiSlotList{display:flex;flex-direction:column;gap:6px;margin:8px 0}",
      ".naiSlotItem{background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r-sm);padding:7px 9px}",
      ".naiSlotItem select{margin-top:5px;height:26px!important;font-size:11px!important}",
      ".naiSpawnGrid{display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px;padding:8px;background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r)}",
      ".naiSpBtn{min-width:56px;padding:4px 7px;border-radius:var(--r-sm);border:1px solid var(--line-2);background:var(--panel-3);color:var(--text);font:600 11px/1.2 var(--num);cursor:pointer;display:flex;flex-direction:column;align-items:center;gap:2px}",
      ".naiSpBtn small{font:500 9.5px var(--num);color:var(--text-dim)}.naiSpBtn.on{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}",
      "#naiHud{position:fixed;left:50%;transform:translateX(-50%);bottom:10px;z-index:65;width:min(1140px,calc(100vw - 24px));background:rgba(15,19,16,.94);border:1px solid var(--line-2);border-radius:var(--r-lg);box-shadow:0 16px 40px rgba(0,0,0,.62);padding:10px 14px;color:var(--text);font:400 12px/1.35 var(--ui);display:none;backdrop-filter:blur(10px)}",
      "#naiHud.on{display:block;animation:labIn var(--d2) var(--ease)}",
      "#naiHud .nhTop{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}",
      "#naiHud .nhTitle{font:600 13.5px/1.3 var(--ui);display:flex;align-items:center;gap:7px;flex-wrap:wrap}",
      "#naiHud .nhMetrics{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px;font-variant-numeric:tabular-nums}",
      "#naiHud .nhPill{background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r-sm);padding:2px 7px;font:500 11px/1.3 var(--num)}",
      "#naiHud .nhPill em{color:var(--text-dim);font-style:normal;margin-right:4px;font-family:var(--ui)}",
      "#naiHud .nhTimeline{display:flex;align-items:center;gap:8px;margin-top:7px}",
      "#naiHud .nhPhaseTxt{min-width:118px;font:600 11px var(--ui);color:var(--accent);white-space:nowrap}",
      "#naiHud .nhTrack{position:relative;flex:1;height:20px;display:flex;align-items:center}",
      "#naiHud .nhTrack input[type=range]{width:100%;margin:0;accent-color:var(--accent);cursor:pointer;height:5px;position:relative;z-index:2}",
      "#naiHud .nhMarks{position:absolute;left:0;right:0;top:50%;height:10px;transform:translateY(-50%);pointer-events:none;z-index:1}",
      "#naiHud .nhMarks i{position:absolute;top:0;width:2px;height:10px;border-radius:2px;transform:translateX(-50%);opacity:.85}",
      "#naiHud .nhClock{min-width:74px;text-align:right;font:600 11px var(--num);color:var(--text-dim);font-variant-numeric:tabular-nums}",
      "#naiHud .nhSlots{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}",
      "#naiHud .nhSlotBtn{height:24px;padding:0 8px;border-radius:var(--r-sm);border:1px solid var(--line);background:var(--panel-2);color:var(--text);font:500 11px var(--ui);cursor:pointer;display:inline-flex;align-items:center;gap:5px}",
      "#naiHud .nhSlotBtn i{width:7px;height:7px;border-radius:50%;display:inline-block}",
      "#naiHud .nhSlotBtn.on{border-color:var(--accent);background:var(--accent-soft);color:var(--accent)}",
      "#naiHud .nhCtrl{display:flex;flex-wrap:wrap;gap:5px;margin-top:7px;align-items:center}",
      "#naiHud .nhGrp{display:inline-flex;gap:2px;background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r-sm);padding:2px}",
      "#naiHud .nhGrp button{border:0;background:transparent;height:24px;padding:0 8px}",
      "#naiHud .nhGrp button.on{background:var(--panel-3);color:var(--accent)}",
      "#naiHud button{height:28px;border-radius:var(--r-sm);padding:0 9px;border:1px solid var(--line-2);background:var(--panel-3);color:var(--text);font:500 11.5px var(--ui);cursor:pointer;position:relative;z-index:2;pointer-events:auto;white-space:nowrap;transition:background var(--d1) var(--ease),border-color var(--d1) var(--ease),transform var(--d1) var(--ease)}",
      "#nhPlay{min-width:112px;text-align:center}",
      "#naiHud button:hover{background:var(--panel-2)}#naiHud button:active{transform:scale(.97)}#naiHud button.pri{background:var(--accent);color:var(--accent-ink);border:0;font-weight:600}#naiHud button.on{border-color:var(--accent);color:var(--accent)}",
      "#naiHud label.nhChk{display:inline-flex;align-items:center;gap:4px;font:500 11px var(--ui);color:var(--text-dim);background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r-sm);padding:0 8px;height:28px;cursor:pointer;position:relative;z-index:2;pointer-events:auto}",
      "#naiHud label.nhChk input{accent-color:var(--accent);margin:0}",
      "#naiLeg{display:flex;gap:10px;margin-left:auto;font:500 11px var(--ui);color:var(--text-dim);align-items:center}",
      "#naiLeg span{display:inline-flex;align-items:center;gap:4px}#naiLeg i{width:10px;height:3px;display:inline-block;border-radius:2px}",
      "#naiCmpPanel{position:fixed;right:14px;top:96px;z-index:66;width:360px;max-height:68vh;overflow:auto;background:rgba(15,19,26,.95);border:1px solid var(--line-2);border-radius:var(--r);padding:10px 12px;color:var(--text);font:400 11.5px/1.4 var(--ui);display:none;box-shadow:0 10px 28px rgba(0,0,0,.6)}",
      "#naiCmpPanel.on{display:block}#naiCmpPanel h4{margin:0 0 6px;font:600 13px var(--ui);display:flex;justify-content:space-between;align-items:center}",
      "#naiCmpPanel img{width:100%;border-radius:4px;border:1px solid var(--line);margin-top:6px}#naiCmpPanel .ncRow{display:flex;justify-content:space-between;border-top:1px solid var(--line);padding:4px 0;font-family:var(--num)}",
      "@media (prefers-reduced-motion:reduce){#naiHud.on{animation:none}.naiCard,.naiChip,#naiHud button{transition:none}}"
    ].join("\n");
    document.head.appendChild(st);
  }

  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }

  var dataWaiters = [];
  function ensureData(onDone){
    if(B.ready){ if(onDone) onDone(); return; }
    if(onDone) dataWaiters.push(onDone);
    if(B.loading) return;
    B.loading = true;
    var j = function(u){ return fetch(u).then(function(r){ return r.ok ? r.json() : null; }).catch(function(){ return null; }); };
    var flush = function(){ var list = dataWaiters.splice(0, dataWaiters.length); list.forEach(function(fn){ try{ fn(); }catch(_){} }); };
    Promise.all([
      j("/data/nades_ai/verification_sample.json"),
      j("/data/nades_ai/physics_bench_results.json"),
      j("/data/nades_ai/physics_bench_full_after.json"),
      j("/data/nades_ai/stage2_audit_coords_tech.json"),
      j("/data/nades_ai/lineup_mapping.json"),
      fetch("/data/nades_ai/database.normalized.json").then(function(r){ return r.json(); })
    ]).then(function(res){
      B.sample = res[0];
      B.resultsById = {};
      ((res[2] && res[2].results) || []).forEach(function(row){ B.resultsById[row.id] = row; });
      ((res[1] && res[1].results) || []).forEach(function(row){ B.resultsById[row.id] = row; });
      B.benchSummary = (res[1] && res[1].summary) || (res[2] && res[2].summary) || null;
      B.incompatIds = {};
      if(res[3]){
        (res[3].incompat_40_list || []).forEach(function(x){ B.incompatIds[x.id] = x.flags || x.reasons || ["potentially_incompatible"]; });
        (res[3].far_7_instas || []).forEach(function(x){ var lid = x.lineup_id || x.id; B.incompatIds[lid] = (B.incompatIds[lid] || []).concat(["insta_far_" + x.nearest_sim_dist_px + "px"]); });
      }
      B.mappingById = {};
      if(res[4] && Array.isArray(res[4].items)){
        res[4].items.forEach(function(it){ B.mappingById[it.id] = it; });
      }
      B.db = res[5];
      B.ready = true;
      B.loading = false;
      flush();
    }).catch(function(e){
      B.loading = false;
      B.err = e && e.message ? e.message : String(e);
      flush();
    });
  }

  var CAT_LABELS = {
    physically_confirmed: "физ. подтв.",
    tactical_ok_small_delta: "такт. ОК",
    partially_usable: "частично",
    reconstructed_usable: "реконстр. ОК",
    insufficient_data: "нет holds",
    geometry_error: "ошиб. геом.",
    physics_error: "ошиб. физ.",
    coord_error: "ошиб. коорд.",
    unverified: "не проверен"
  };
  var CAUSE_LABELS = {
    match_within_48u: "Точное попадание <= 48 u",
    small_deviation_tactical_effective: "Малое отклонение, цель закрыта",
    secondary_bounce_divergence: "Расхождение вторичных отскоков",
    early_geometry_or_bounce0_divergence: "Расхождение 1-го отскока / ранней геометрии",
    target_blocked_by_geometry: "Препятствие или стена по траектории/у цели",
    unexpected_wall_or_floor_hit_in_map3d: "Неожиданное столкновение с геометрией map3d",
    z_height_or_floor_mismatch: "Расхождение высоты Z или этажа",
    jump_or_run_velocity_timing_delta: "Тайминг прыжка или скорости разбега",
    physics_or_angle_mismatch: "Отклонение физики / углов броска",
    missing_video_holds_for_moving_throw: "Нет videoInput.holds для броска в движении",
    launch_blocked_in_spawn_trace: "Траектория перекрыта в точке выпуска",
    missing_or_corrupt_coords: "Некорректные или неполные координаты"
  };

  function hasVideo(lu){ return !!(lu.video_timing && (lu.video_timing.video_input || lu.video_timing.video_markers)); }
  function isFlagged(lu){ return !!B.incompatIds[lu.id] || (Array.isArray(lu.compatibility_flags) && lu.compatibility_flags.indexOf("potentially_incompatible") >= 0); }
  function isPassedRes(r){ return !!(r && (r.category === "physically_confirmed" || r.category === "tactical_ok_small_delta" || r.category === "partially_usable")); }
  function isReconRes(r){ return !!(r && r.category === "reconstructed_usable"); }
  function isProblemRes(r, lu){ return r ? (r.category === "geometry_error" || r.category === "physics_error" || r.category === "coord_error" || r.category === "insufficient_data" || r.category === "unverified") : isFlagged(lu); }

  function mapLineups(mapName){
    if(!B.db || !B.db.lineups) return [];
    var m = (mapName || "").toLowerCase(), all = [], L = B.db.lineups;
    Object.keys(L).forEach(function(id){ if(L[id].map === m) all.push(L[id]); });
    return all;
  }

  function sampleLineups(mapName){
    if(!B.sample || !B.sample.items || !B.db) return [];
    var m = (mapName || "").toLowerCase();
    return B.sample.items.filter(function(it){ return it.map === m; }).map(function(it){ return B.db.lineups[it.id]; }).filter(Boolean);
  }

  function mapCombos(mapName){
    if(!B.db || !B.db.combos) return [];
    var m = (mapName || "").toLowerCase(), out = [], C = B.db.combos;
    Object.keys(C).forEach(function(id){ if(C[id].map === m) out.push(C[id]); });
    return out;
  }

  function mapInstas(mapName){
    if(!B.db || !B.db.instas) return [];
    var m = (mapName || "").toLowerCase(), out = [], I = B.db.instas;
    Object.keys(I).forEach(function(id){ if(I[id].map === m) out.push(I[id]); });
    return out;
  }

  function resolveSlotLineupId(combo, slot){
    var mapAlts = B.comboAlts[combo.id];
    if(mapAlts && mapAlts[slot.slot_index]) return mapAlts[slot.slot_index];
    return slot.lineup_id;
  }

  function findSlotAlternatives(combo, slot){
    if(!B.db || !B.db.lineups) return [];
    var dest = (slot.destination_callout || "").toLowerCase();
    var m = combo.map, side = combo.side, nt = slot.sim_nade_type;
    var arr = [];
    Object.keys(B.db.lineups).forEach(function(id){
      var lu = B.db.lineups[id];
      if(lu.map === m && lu.side === side && lu.sim_nade_type === nt && (lu.destination_callout || "").toLowerCase() === dest){
        var r = B.resultsById[id];
        var ok = r && r.tactical_coverage && (r.tactical_coverage.verdict === "effective" || r.tactical_coverage.verdict === "partial");
        if(ok || id === slot.lineup_id) arr.push({ lu: lu, r: r, err: r ? r.det_err_3d_u : 9999 });
      }
    });
    arr.sort(function(a, b){ return (a.lu.id === slot.lineup_id ? -1 : 0) - (b.lu.id === slot.lineup_id ? -1 : 0) || a.err - b.err; });
    return arr.slice(0, 15);
  }

  function comboHealth(combo){
    var slots = combo.slots || [], eff = 0, part = 0, bad = 0;
    slots.forEach(function(s){
      var lid = resolveSlotLineupId(combo, s), r = B.resultsById[lid];
      var v = r && r.tactical_coverage ? r.tactical_coverage.verdict : "";
      if(v === "effective") eff++;
      else if(v === "partial") part++;
      else bad++;
    });
    return { total: slots.length, eff: eff, part: part, bad: bad, allOk: bad === 0 };
  }

  function filterCommonLineups(arr){
    if(B.filterSide !== "all") arr = arr.filter(function(lu){ return lu.side === B.filterSide; });
    if(B.filterType !== "all") arr = arr.filter(function(lu){ return lu.sim_nade_type === B.filterType; });
    if(B.filterTech !== "all") arr = arr.filter(function(lu){ return lu.technique === B.filterTech; });
    if(B.filterDest !== "all") arr = arr.filter(function(lu){ return lu.destination_callout === B.filterDest; });
    if(B.filterStatus !== "all"){
      arr = arr.filter(function(lu){
        var r = B.resultsById[lu.id];
        if(B.filterStatus === "ok") return !!(r && r.det_err_3d_u <= 48 && r.tactical_coverage && r.tactical_coverage.verdict === "effective");
        if(B.filterStatus === "tac") return !!(r && r.tactical_coverage && (r.tactical_coverage.verdict === "effective" || r.tactical_coverage.verdict === "partial"));
        if(B.filterStatus === "holds") return hasVideo(lu);
        if(B.filterStatus === "prob") return isProblemRes(r, lu);
        return true;
      });
    }
    var q = B.search.trim().toLowerCase();
    if(q) arr = arr.filter(function(lu){
      var r = B.resultsById[lu.id];
      var extra = r ? ((r.category || "") + " " + (r.cause || "") + " " + (CAUSE_LABELS[r.cause] || "")) : "";
      return (lu.origin_callout + " " + lu.destination_callout + " " + lu.id + " " + lu.technique + " " + extra).toLowerCase().indexOf(q) >= 0;
    });
    if(B.sortBy === "err_asc") arr.sort(function(a, b){ return (B.resultsById[a.id] ? B.resultsById[a.id].det_err_3d_u : 9e9) - (B.resultsById[b.id] ? B.resultsById[b.id].det_err_3d_u : 9e9); });
    else if(B.sortBy === "err_desc") arr.sort(function(a, b){ return (B.resultsById[b.id] ? B.resultsById[b.id].det_err_3d_u : -1) - (B.resultsById[a.id] ? B.resultsById[a.id].det_err_3d_u : -1); });
    else if(B.sortBy === "air") arr.sort(function(a, b){ return (B.resultsById[a.id] ? B.resultsById[a.id].air_time_sim_s : 99) - (B.resultsById[b.id] ? B.resultsById[b.id].air_time_sim_s : 99); });
    return arr;
  }

  function listForCat(cat, mapName){
    if(cat === "nai:combos"){
      var cs = mapCombos(mapName);
      if(B.filterSide !== "all") cs = cs.filter(function(c){ return c.side === B.filterSide; });
      if(B.filterStatus === "ok") cs = cs.filter(function(c){ return comboHealth(c).allOk; });
      else if(B.filterStatus === "prob") cs = cs.filter(function(c){ return !comboHealth(c).allOk; });
      if(B.filterType !== "all") cs = cs.filter(function(c){ return (c.slots || []).some(function(s){ return s.sim_nade_type === B.filterType; }); });
      var qC = B.search.trim().toLowerCase();
      if(qC) cs = cs.filter(function(c){
        return (c.title + " " + (c.site_focus || "") + " " + c.id + " " + (c.slots || []).map(function(s){ return s.origin_callout + " " + s.destination_callout; }).join(" ")).toLowerCase().indexOf(qC) >= 0;
      });
      return cs;
    }
    if(cat === "nai:instas"){
      var ins = mapInstas(mapName);
      if(B.instaSide !== "all") ins = ins.filter(function(x){ return x.side === B.instaSide; });
      if(B.instaSpawnIdx !== "all") ins = ins.filter(function(x){ return String(x.spawn_index_nades_ai) === String(B.instaSpawnIdx); });
      if(B.filterStatus === "ok") ins = ins.filter(function(x){ var r = B.resultsById[x.lineup_id]; return r && r.tactical_coverage && (r.tactical_coverage.verdict === "effective" || r.tactical_coverage.verdict === "partial"); });
      else if(B.filterStatus === "prob") ins = ins.filter(function(x){ var r = B.resultsById[x.lineup_id]; return !r || !r.tactical_coverage || (r.tactical_coverage.verdict !== "effective" && r.tactical_coverage.verdict !== "partial"); });
      var qI = B.search.trim().toLowerCase();
      if(qI) ins = ins.filter(function(x){
        var lu = B.db.lineups[x.lineup_id];
        return ((lu ? lu.origin_callout + " " + lu.destination_callout : "") + " sp" + x.spawn_index_nades_ai + " " + x.id).toLowerCase().indexOf(qI) >= 0;
      });
      ins.sort(function(a, b){ return (a.side < b.side ? -1 : a.side > b.side ? 1 : 0) || (a.spawn_index_nades_ai - b.spawn_index_nades_ai); });
      return ins;
    }
    var all = mapLineups(mapName), arr;
    if(cat === "nai:sample") arr = sampleLineups(mapName);
    else if(cat === "nai:passed") arr = all.filter(function(lu){ return isPassedRes(B.resultsById[lu.id]); });
    else if(cat === "nai:reconstructed") arr = all.filter(function(lu){ return isReconRes(B.resultsById[lu.id]); });
    else if(cat === "nai:problem") arr = all.filter(function(lu){ return isProblemRes(B.resultsById[lu.id], lu); });
    else if(cat === "nai:video") arr = all.filter(hasVideo);
    else if(cat === "nai:stationary") arr = all.filter(function(lu){ return lu.mechanics && lu.mechanics.movement === "none"; });
    else if(cat === "nai:moving") arr = all.filter(function(lu){ return lu.mechanics && lu.mechanics.movement !== "none" && !(lu.video_timing && lu.video_timing.video_input); });
    else if(cat === "nai:flagged") arr = all.filter(isFlagged);
    else arr = all;
    return filterCommonLineups(arr);
  }

  function statusBadge(lu){
    var r = B.resultsById[lu.id];
    if(r){
      var catTxt = CAT_LABELS[r.category] || r.category || "";
      if(r.category === "physically_confirmed" || r.category === "tactical_ok_small_delta") return {cls: "ok", text: catTxt + " · " + r.det_err_3d_u + "u"};
      if(r.category === "reconstructed_usable" || r.category === "partially_usable") return {cls: "warn", text: catTxt + " · " + r.det_err_3d_u + "u"};
      return {cls: "bad", text: catTxt + " · " + r.det_err_3d_u + "u"};
    }
    if(isFlagged(lu)) return {cls: "bad", text: "проблемн."};
    if(hasVideo(lu)) return {cls: "ok", text: "video holds"};
    if(lu.mechanics && lu.mechanics.movement === "none") return {cls: "mute", text: "статич."};
    return {cls: "warn", text: "без holds"};
  }

  function nadeLabel(t){ return {smoke:"SMOKE", flash:"FLASH", he:"HE", molly:"MOLLY", inc:"INC"}[t] || String(t || "").toUpperCase(); }
  function strengthVal(s){ return s === "right" ? 0.0 : (s === "both" || s === "left+right" || s === "medium") ? 0.5 : typeof s === "number" ? s : 1.0; }

  // Единое преобразование CS2 yaw (градусы) -> 2D/3D facing симулятора (у радара ось +Y направлена вверх = -radarY!)
  function cs2YawToSimRad(yawDeg){ return -(yawDeg || 0) * Math.PI / 180; }

  // Выбор этажа с учётом исходной высоты Z (никогда не опускает верхний уровень на нижний пол)
  function pickFloorZ(M, rx, ry, hintZ){
    if(H && H.m3Floors && M){
      var fl = H.m3Floors(M, rx, ry) || [];
      var best = null, bd = 1e9;
      for(var i = 0; i < fl.length; i++){
        var f = fl[i];
        if(hintZ != null && f > hintZ + 18) continue;
        var d = hintZ != null ? Math.abs(f - hintZ) : 0;
        if(best === null || d < bd){ bd = d; best = f; }
      }
      if(best !== null) return best;
      if(fl.length) return fl[fl.length - 1];
    }
    return hintZ != null ? hintZ : 0;
  }

  function replayPreThrowMovement(lu){
    var sn = H ? H.snap() : {};
    var M = H && H.m3 ? H.m3() : null;
    var tr = H && H.nadeTraceFn ? H.nadeTraceFn() : null;
    var P = sn.NADE_P || {TICK:64, GRAV:320, GRAV_P:800, R:2.0, JUMP_V:301.993, JUMP_SPAWN:6.68, JUMP_Z:273.1, AIR_VZ:60};
    var W = {
      M: M,
      trace: tr,
      floors: function(rx, ry){ return (H && H.m3Floors && M) ? H.m3Floors(M, rx, ry) : null; },
      toRadar: function(wx, wy){ return (H && H.m3Radar && M) ? H.m3Radar(M, wx, wy) : [0, 0]; }
    };
    var ex = window.NAI_EXEC.executeLineup(lu, W, P, {recordSteps: true});
    var rr = (H && H.m3Radar && M) ? H.m3Radar(M, ex.pos[0], ex.pos[1]) : [0, 0];
    ex.floorZ = pickFloorZ(M, rr[0], rr[1], ex.pos[2]);
    return ex;
  }

  // Строим полную временную дорожку подготовки -> разбега/прицеливания -> перед выпуском -> после броска
  function buildPreFrames(lu, pre, M){
    var frames = [];
    var simType = lu.sim_nade_type || "smoke";
    var yaw0 = (lu.aim_angles.yaw || 0), pitch0 = (lu.aim_angles.pitch || 0);
    var duck0 = !!(lu.mechanics && lu.mechanics.stance === "crouching");
    var sr = lu.setup_sim_radar;
    var hasShortRun = !(pre.traceSteps && pre.traceSteps.length) && lu.runup_world_units >= 12;
    var longAnchorRel = hasShortRun && ((lu.stand_sim_radar && lu.stand_sim_radar.anchor === "release") || lu.runup_world_units >= 150);

    // Определяем точку старта разбега: при малых дистанциях (<150u) идём от setup, при длинных — от безопасной точки с trace-проверкой за release
    var rx0 = sr.x, ry0 = sr.y, z0 = lu.setup_world_xyz.z;
    var rx1 = H.m3Radar(M, pre.pos[0], pre.pos[1])[0], ry1 = H.m3Radar(M, pre.pos[0], pre.pos[1])[1], z1 = pre.pos[2];
    if(pre.traceSteps && pre.traceSteps.length){
      var sr0 = H.m3Radar(M, pre.traceSteps[0].x, pre.traceSteps[0].y);
      rx0 = sr0[0]; ry0 = sr0[1]; z0 = pickFloorZ(M, rx0, ry0, pre.traceSteps[0].z);
    } else if(longAnchorRel){
      var dxR = pre.dir ? pre.dir[0] : Math.cos(yaw0 * Math.PI / 180), dyR = pre.dir ? pre.dir[1] : Math.sin(yaw0 * Math.PI / 180);
      var backU = 95, tr = H.nadeTraceFn ? H.nadeTraceFn() : null, floor1 = pre.floorZ != null ? pre.floorZ : z1;
      if(tr){
        var hit = tr([pre.pos[0], pre.pos[1], floor1 + 46], [pre.pos[0] - dxR * backU, pre.pos[1] - dyR * backU, floor1 + 46], 4);
        if(hit) backU = Math.max(12, backU * hit.f - 18);
      }
      var sx = pre.pos[0] - dxR * backU, sy = pre.pos[1] - dyR * backU;
      var srBack = H.m3Radar(M, sx, sy);
      rx0 = srBack[0]; ry0 = srBack[1]; z0 = pickFloorZ(M, rx0, ry0, floor1);
    }

    // 1. Подготовка (доставание гранаты ~14 тиков)
    for(var i = 0; i < 14; i++){
      var k = i / 13;
      frames.push({
        phase: "equip",
        rx: rx0, ry: ry0, z: z0,
        yaw: yaw0, pitch: pitch0 * (0.35 + 0.65 * k),
        crouch: duck0 && k > 0.5,
        vm: {type: simType, phase: "equip", k: k},
        snd: i === 0 ? "pickup" : null
      });
    }
    // 2. Разбег и прицеливание
    if(pre.traceSteps && pre.traceSteps.length){
      pre.traceSteps.forEach(function(st, idx){
        var rr = H.m3Radar(M, st.x, st.y);
        frames.push({
          phase: idx >= pre.traceSteps.length - 8 ? "pull" : "aim",
          rx: rr[0], ry: rr[1], z: st.z,
          yaw: yaw0, pitch: pitch0,
          crouch: st.crouch,
          vm: {type: simType, phase: idx >= pre.traceSteps.length - 8 ? "pull" : "aim", k: Math.min(1, idx / Math.max(1, pre.traceSteps.length - 1))},
          snd: (st.spd > 100 && !st.airborne && idx % 18 === 6) ? "step" : null
        });
      });
    } else if(hasShortRun){
      var nRun = longAnchorRel ? 28 : Math.max(24, Math.min(72, Math.round(lu.runup_world_units / 4.2)));
      var lastAir = false;
      for(var r = 0; r < nRun; r++){
        var u = r / Math.max(1, nRun - 1);
        var inPull = r >= nRun - 10;
        var air = !!(pre.jump && r >= nRun - 4);
        var jLift = (air && Math.abs(z1 - (pre.floorZ != null ? pre.floorZ : z1)) < 15) ? Math.sin((r - (nRun - 4)) / 4 * Math.PI * 0.5) * 18 : 0;
        frames.push({
          phase: inPull ? "pull" : "aim",
          rx: rx0 + (rx1 - rx0) * u, ry: ry0 + (ry1 - ry0) * u, z: z0 + (z1 - z0) * u + jLift,
          yaw: yaw0, pitch: pitch0,
          crouch: duck0,
          vm: {type: simType, phase: inPull ? "pull" : "aim", k: inPull ? (r - (nRun - 10)) / 9 : u},
          snd: (!air && r % 18 === 4) ? "step" : (lastAir && !air ? "land" : null)
        });
        lastAir = air;
      }
    } else {
      for(var a = 0; a < 14; a++){
        frames.push({
          phase: "aim", rx: sr.x, ry: sr.y, z: lu.setup_world_xyz.z,
          yaw: yaw0, pitch: pitch0, crouch: duck0,
          vm: {type: simType, phase: "aim", k: a / 13}, snd: null
        });
      }
      var hasLiftZ = Math.abs(z1 - lu.setup_world_xyz.z) > 6 && !!(lu.mechanics && lu.mechanics.jump_throw);
      for(var p = 0; p < 10; p++){
        var jFrac = hasLiftZ && p >= 2 ? Math.pow((p - 1) / 8, 0.82) : 0;
        frames.push({
          phase: "pull", rx: sr.x, ry: sr.y, z: lu.setup_world_xyz.z + (z1 - lu.setup_world_xyz.z) * jFrac,
          yaw: yaw0, pitch: pitch0, crouch: duck0,
          vm: {type: simType, phase: "pull", k: p / 9}, snd: null
        });
      }
    }
    return frames;
  }

  function syncCleanHudClass(){
    if(typeof document === "undefined" || !document.body) return;
    document.body.classList.toggle("nai-lab-active", !!B.active);
    document.body.classList.toggle("nai-lab-clean", !!(B.active && B.cleanHud));
  }

  function getActiveCaster(){
    if(B.combo && B.combo.slots && B.combo.slots.length){
      var sl = B.combo.slots[B.focusSlotIdx] || B.combo.slots[0];
      if(sl && sl.casterId && H){
        var foundC = (H.snap().bots || []).filter(function(o){ return o.id === sl.casterId; })[0];
        if(foundC) sl.caster = foundC;
      }
      return sl ? sl.caster : null;
    }
    if(!H) return B.caster;
    var bots = H.snap().bots || [];
    if(B.casterId){
      var found = bots.filter(function(o){ return o.id === B.casterId; })[0];
      if(found) B.caster = found;
    }
    return B.caster;
  }

  function getCaster(){ return getActiveCaster(); }

  function applyPreFrameTo(c, fr, silent){
    if(!H || !c || !fr) return;
    var sn = H.snap();
    H.moveSetX(c, fr.rx);
    H.moveSetY(c, fr.ry);
    c.px = fr.rx; c.py = fr.ry;
    c.z = fr.z;
    c.crouching = !!fr.crouch;
    c.facing = cs2YawToSimRad(fr.yaw);
    c._visFacing = c.facing;
    c._aimPitch = fr.pitch;
    c._fpFov = B.fpFov;
    c._vmNade = fr.vm;
    delete c.lookTarget;
    if(sn.D3 && sn.D3.cam === "fp" && sn.D3.fpLock === c.id && sn.view && sn.cv){
      sn.view.panX = sn.cv.width / 2 - c.x * sn.view.scale;
      sn.view.panY = sn.cv.height / 2 - c.y * sn.view.scale;
    }
    if(!silent && fr.snd && H.soundEv){
      if(fr.snd === "pickup") H.soundEv("sndPickup", c, "nade");
      else if(fr.snd === "step") H.soundEv("sndStep", c.x, c.y);
      else if(fr.snd === "land") H.soundEv("sndBody", "land", c.x, c.y);
    }
  }

  function applyPreFrame(fr, silent){ applyPreFrameTo(getActiveCaster(), fr, silent); }

  function spawnProjectileFor(lu, pre, caster, silent, labelWhy){
    if(!H || !lu || !pre) return;
    var sn = H.snap(), M = H.m3(), tr = H.nadeTraceFn();
    var simType = lu.sim_nade_type || "smoke";
    var strength = strengthVal(lu.mechanics && lu.mechanics.throw_strength);
    var launchOpts = {
      type: simType, pos: pre.pos, yaw: lu.aim_angles.yaw, pitch: lu.aim_angles.pitch,
      strength: strength, duck: pre.duck, vel: pre.vel, jump: pre.jump,
      spawn: pre.spawn != null ? pre.spawn : 0
    };
    var L = H.nadeLaunch(H.nadeSpawnState ? H.nadeSpawnState(launchOpts) : launchOpts, tr);
    var relR = H.m3Radar(M, L.p[0], L.p[1]);
    var nd = Object.assign(H.nadeState(simType, L.p, L.v), {
      type: simType, x: relR[0], y: relR[1], z: L.p[2],
      tx: lu.destination_sim_radar.x, ty: lu.destination_sim_radar.y,
      born: sn.tick, thrower: caster, team: lu.side === "CT" ? "CT" : "T",
      trail: [[relR[0], relR[1], L.p[2]]],
      why: labelWhy || (lu.origin_callout + " -> " + lu.destination_callout)
    });
    sn.nadesInAir.push(nd);
    if(caster){
      delete caster._vmNade;
      if(pre.jump) caster.z = pre.pos[2] + 18;
    }
    if(!silent && H.soundEv) H.soundEv("sndNade", "throw", relR[0], relR[1]);
  }

  function spawnProjectileNow(silent){ spawnProjectileFor(B.lu, B.pre, getActiveCaster(), silent); }

  function withMutedSeek(fn){
    var sn = H ? H.snap() : null;
    if(sn && sn.SND) sn.SND.muteBench = true;
    try { fn(); }
    finally {
      if(H && H.showSync) H.showSync();
      if(sn && sn.SND) sn.SND.muteBench = false;
    }
  }

  function focusRegion(lu, sim){
    if(!H) return;
    var sn = H.snap(), view = sn.view, cv = sn.cv;
    if(sn.OBS) sn.OBS.on = false;
    if(!view || !cv) return;
    var focC = getActiveCaster();
    if(sn.D3 && sn.D3.cam === "fp" && focC){
      view.scale = 1.8;
      view.panX = cv.width / 2 - focC.x * view.scale;
      view.panY = cv.height / 2 - focC.y * view.scale;
      return;
    }
    var pts = [];
    if(B.combo && B.combo.slots && B.combo.slots.length){
      B.combo.slots.forEach(function(sl){
        if(sl.lu.setup_sim_radar) pts.push(sl.lu.setup_sim_radar);
        if(sl.lu.destination_sim_radar) pts.push(sl.lu.destination_sim_radar);
        if(sl.sim && sl.sim.detRadar) pts.push({x: sl.sim.detRadar[0], y: sl.sim.detRadar[1]});
      });
    } else if(lu){
      pts.push(lu.setup_sim_radar, lu.destination_sim_radar);
      if(sim && sim.detRadar) pts.push({x: sim.detRadar[0], y: sim.detRadar[1]});
    }
    var minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    pts.forEach(function(p){ if(p){ minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); } });
    if(minX > maxX) return;
    var cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    var span = Math.max(260, maxX - minX + 180, maxY - minY + 180);
    var sc = Math.max(0.75, Math.min(2.4, Math.min(cv.width, cv.height) / span));
    view.scale = sc;
    view.panX = cv.width / 2 - cx * sc;
    view.panY = cv.height / 2 - cy * sc;
    if(sn.D3){
      sn.D3.dist = Math.max(260, Math.min(950, span * 0.9));
      if(lu && lu.setup_world_xyz && lu.destination_world_xyz) sn.D3.tz = (lu.setup_world_xyz.z + lu.destination_world_xyz.z) / 2;
    }
  }

  function stopTimer(){
    if(B.timer){ clearInterval(B.timer); B.timer = null; }
    if(B.rafId){ cancelAnimationFrame(B.rafId); B.rafId = null; }
    B.playing = false;
  }

  function advanceTick(silent){
    if(!B.active || !H) return false;
    var sn = H.snap();
    if(B.combo && B.combo.slots){
      var slots = B.combo.slots, f = B.frameIdx, anyPre = false;
      for(var i = 0; i < slots.length; i++){
        var sl = slots[i], lf = f - sl.startFrame;
        if(lf >= 0 && lf < sl.frames.length){
          applyPreFrameTo(sl.caster, sl.frames[lf], silent);
          anyPre = true;
        }
        if(f === sl.releaseFrameIdx && !sl.spawned){
          sl.spawned = true;
          spawnProjectileFor(sl.lu, sl.pre, sl.caster, silent, sl.why);
        }
      }
      var anySpawned = slots.some(function(s){ return s.spawned; });
      if(anySpawned || !anyPre || f >= B.releaseFrameIdx){
        H.clockTick();
        H.nadesTick();
      }
      for(var j = 0; j < slots.length; j++){
        var sl2 = slots[j], lz = sl2.pre.floorZ != null ? sl2.pre.floorZ : sl2.pre.pos[2];
        if(f >= sl2.releaseFrameIdx && sl2.caster && sl2.pre.jump && sl2.caster.z > lz){
          var dz2 = Math.max(lz, sl2.caster.z - 2.2);
          var hitG2 = dz2 <= lz && sl2.caster.z > lz;
          sl2.caster.z = dz2;
          if(hitG2 && !silent && H.soundEv) H.soundEv("sndBody", "land", sl2.caster.x, sl2.caster.y);
        }
      }
      B.frameIdx++;
      var maxRel = B.combo.maxReleaseFrame || 0;
      return B.frameIdx <= maxRel || sn.nadesInAir.length > 0 || sn.smokes.length > 0 || sn.fires.length > 0 || sn.nadeFx.length > 0 || B.frameIdx < B.totalTicks;
    }

    if(B.frameIdx < B.releaseFrameIdx){
      applyPreFrame(B.frames[B.frameIdx], silent);
      B.frameIdx++;
      if(B.frameIdx === B.releaseFrameIdx){
        spawnProjectileNow(silent);
      }
      return true;
    }
    H.clockTick();
    H.nadesTick();
    var landZ = (B.pre && B.pre.floorZ != null) ? B.pre.floorZ : (B.pre ? B.pre.pos[2] : 0);
    if(B.caster && B.pre && B.pre.jump && B.caster.z > landZ){
      var dz = Math.max(landZ, B.caster.z - 2.2);
      var hitG = dz <= landZ && B.caster.z > landZ;
      B.caster.z = dz;
      if(hitG && !silent && H.soundEv) H.soundEv("sndBody", "land", B.caster.x, B.caster.y);
    }
    B.frameIdx++;
    return sn.nadesInAir.length > 0 || sn.smokes.length > 0 || sn.fires.length > 0 || sn.nadeFx.length > 0;
  }

  function syncSceneNow(){
    var sn = H ? H.snap() : null;
    if(H && H.d3Draw2D) H.d3Draw2D();
    if(sn && sn.D3 && sn.D3.on && sn.D3.gl){
      sn.D3.dirty = true;
      if(H.d3Frame) H.d3Frame();
    }
  }

  function stepOne(){
    if(!B.active || !H) return;
    stopTimer();
    withMutedSeek(function(){ advanceTick(true); });
    syncSceneNow();
    updateHud();
  }

  function seekToTick(targetTick){
    if(!B.active || !H) return;
    targetTick = Math.max(0, Math.min(B.totalTicks || 1600, Math.round(targetTick)));
    stopTimer();
    withMutedSeek(function(){
      H.nadeWorldSet([], [], [], []);
      B.frameIdx = 0;
      if(B.combo && B.combo.slots){
        B.combo.slots.forEach(function(sl){
          sl.spawned = false;
          if(sl.frames.length) applyPreFrameTo(sl.caster, sl.frames[0], true);
        });
      }
      var g = 0;
      while(B.frameIdx < targetTick && g++ < 2200) advanceTick(true);
      if(!B.combo && B.frames.length && targetTick < B.releaseFrameIdx){
        applyPreFrame(B.frames[Math.min(targetTick, B.frames.length - 1)], true);
      }
    });
    syncSceneNow();
    updateHud();
  }

  function seekToPhase(phase){
    if(!B.active || !H) return;
    if(B.combo && B.combo.slots){
      var slF = B.combo.slots[B.focusSlotIdx] || B.combo.slots[0];
      if(phase === "equip") return seekToTick(slF.startFrame + 4);
      if(phase === "aim") return seekToTick(Math.max(0, slF.releaseFrameIdx - 8));
      if(phase === "pre") return seekToTick(Math.max(1, slF.releaseFrameIdx - 1));
      if(phase === "post") return seekToTick(slF.releaseFrameIdx + 12);
      return seekToTick(B.totalTicks);
    }
    if(!B.lu) return;
    if(phase === "equip") return seekToTick(4);
    if(phase === "aim") return seekToTick(Math.min(B.releaseFrameIdx - 2, Math.max(15, Math.floor(B.releaseFrameIdx * 0.7))));
    if(phase === "pre") return seekToTick(Math.max(1, B.releaseFrameIdx - 1));
    if(phase === "post") return seekToTick(B.releaseFrameIdx + 12);
    if(phase === "end") return seekToTick(B.totalTicks);
  }

  function seekToDetonation(){ seekToPhase("end"); }

  function startPlay(){
    if(!H) return;
    stopTimer();
    B.playing = true;
    var lastTs = performance.now(), acc = 0, stepMs = 1000 / 64;
    var loop = function(now){
      if(!B.active || !B.playing){ B.rafId = null; return; }
      var dt = Math.min(80, Math.max(0, now - lastTs));
      lastTs = now;
      acc += dt * (B.speed || 1);
      var stepped = false, guard = 0;
      while(acc >= stepMs && guard++ < 6){
        acc -= stepMs;
        stepped = true;
        var keep = advanceTick(false);
        if(!keep){ stopTimer(); updateHud(); return; }
      }
      if(stepped){
        syncSceneNow();
        updateHud();
      }
      if(B.playing) B.rafId = requestAnimationFrame(loop);
    };
    B.rafId = requestAnimationFrame(loop);
    updateHud();
  }

  function computeLineupExec(lu, M, tr){
    var pre = replayPreThrowMovement(lu);
    var simType = lu.sim_nade_type || "smoke";
    var strength = strengthVal(lu.mechanics && lu.mechanics.throw_strength);
    var res = H.nadeThrow({
      type: simType, pos: pre.pos, yaw: lu.aim_angles.yaw, pitch: lu.aim_angles.pitch,
      strength: strength, duck: pre.duck, vel: pre.vel, jump: pre.jump, spawn: pre.spawn != null ? pre.spawn : 0
    }, tr, { path: true });
    var detR = H.m3Radar(M, res.det[0], res.det[1]);
    var relR = H.m3Radar(M, res.p0[0], res.p0[1]);
    var destW = lu.destination_world_xyz || {x: 0, y: 0, z: 0};
    var err3d = Math.hypot(res.det[0] - destW.x, res.det[1] - destW.y, res.det[2] - destW.z);
    var errPx = Math.hypot(detR[0] - lu.destination_sim_radar.x, detR[1] - lu.destination_sim_radar.y);
    var dz = res.det[2] - (destW.z || 0);
    var refAir = (lu.video_timing && lu.video_timing.video_markers && lu.video_timing.video_markers.detonationMs != null && lu.video_timing.video_markers.releaseMs != null)
      ? +((lu.video_timing.video_markers.detonationMs - lu.video_timing.video_markers.releaseMs) / 1000).toFixed(3)
      : (lu.stats_canonical && lu.stats_canonical.avg_air_time_s != null ? +lu.stats_canonical.avg_air_time_s.toFixed(3) : null);
    var sim = {
      detWorld: res.det, detRadar: detR, relRadar: relR, p0World: res.p0, how: res.how,
      firstBounce: (res.bounces && res.bounces[0]) ? { world: res.bounces[0].slice(0, 3), kind: res.bounces[0][3], t: +res.bounces[0][9].toFixed(3) } : null,
      t: +res.t.toFixed(3), refAir: refAir, err3d: +err3d.toFixed(1), errPx: +errPx.toFixed(1), dz: +dz.toFixed(1),
      bouncesSim: (res.bounces || []).map(function(b){ var r = H.m3Radar(M, b[0], b[1]); return {x:r[0], y:r[1], z:b[2], kind:b[3], t:+b[9].toFixed(3)}; }),
      pathRadar: (res.path || []).map(function(pt){ var r = H.m3Radar(M, pt[0], pt[1]); return [r[0], r[1], pt[2]]; })
    };
    return { pre: pre, res: res, sim: sim, frames: buildPreFrames(lu, pre, M) };
  }

  function launch(luId, opts){
    opts = opts || {};
    if(!H) return;
    var lu = B.db && B.db.lineups && B.db.lineups[luId];
    if(!lu){ H.mkToast("Лайнап не найден: " + luId); return; }
    var MAP = H.map();
    var curMap = (MAP && MAP.name ? MAP.name : "").toLowerCase();
    if(lu.map !== curMap){ H.mkToast("Этот лайнап для карты " + lu.map + " (откройте " + lu.map + "-radar.html)"); return; }

    var doRun = function(){
      stopTimer();
      withMutedSeek(function(){
        H.labOpen(false);
        var lv = H.labv(); if(lv) lv.on = false;
        H.freshMatch(1);
        H.clockPause(true);
        H.roundSetState("live");
        H.nadeWorldSet([], [], [], []);

        var sn = H.snap(), M = H.m3(), tr = H.nadeTraceFn();
        var ex = computeLineupExec(lu, M, tr);
        var team = lu.side === "CT" ? "CT" : "T";
        var bots = sn.bots || [];
        var caster = bots.filter(function(o){ return o.team === team; })[0] || bots[0];
        bots.forEach(function(o){ H.damageSetAlive(o, o === caster); });
        if(caster){ H.damageSetHp(caster, 100); }

        B.active = true; B.combo = null; B.focusSlotIdx = 0; B.focusNadeWhy = null;
        B.lu = lu; B.pre = ex.pre; B.caster = caster; B.casterId = caster ? caster.id : null;
        B.frames = ex.frames;
        B.releaseFrameIdx = ex.frames.length;
        B.frameIdx = 0;
        B.totalTicks = ex.frames.length + Math.max(36, Math.round((ex.sim.t || 2) * 64) + 32);
        B.sim = ex.sim;
        syncCleanHudClass();
        applyPreFrame(B.frames[0], true);
      });

      if(opts.view) setView(opts.view);
      else focusRegion(lu, B.sim);

      if(opts.phase) seekToPhase(opts.phase);
      else if(opts.instant) seekToDetonation();
      else startPlay();
      updateHud();
    };

    H.wkToPage(doRun, "стенд nades.ai");
  }

  function launchCombo(comboId, opts){
    opts = opts || {};
    if(!H || !B.db || !B.db.combos) return;
    var combo = B.db.combos[comboId];
    if(!combo){ H.mkToast("Комбинация не найдена"); return; }
    var MAP = H.map();
    var curMap = (MAP && MAP.name ? MAP.name : "").toLowerCase();
    if(combo.map !== curMap){ H.mkToast("Комбо для карты " + combo.map); return; }

    var doRun = function(){
      stopTimer();
      withMutedSeek(function(){
        H.labOpen(false);
        var lv = H.labv(); if(lv) lv.on = false;
        H.freshMatch(1);
        H.clockPause(true);
        H.roundSetState("live");
        H.nadeWorldSet([], [], [], []);

        var sn = H.snap(), M = H.m3(), tr = H.nadeTraceFn();
        var team = combo.side === "CT" ? "CT" : "T";
        var teamBots = (sn.bots || []).filter(function(o){ return o.team === team; });
        var rawSlots = (combo.slots || []).slice().sort(function(a, b){ return a.slot_index - b.slot_index; });
        var baseClk = rawSlots.length && rawSlots[0].usual_clock_seconds != null ? rawSlots[0].usual_clock_seconds : 0;
        var built = [], maxEnd = 80, maxRel = 0;
        var usedBots = {};

        rawSlots.forEach(function(sl, idx){
          var lid = resolveSlotLineupId(combo, sl);
          var lu = B.db.lineups[lid] || B.db.lineups[sl.lineup_id];
          if(!lu) return;
          var ex = computeLineupExec(lu, M, tr);
          var delaySec = 0;
          if(B.comboTimingMode === "sync"){
            if(sl.usual_clock_seconds != null) delaySec = Math.max(0, Math.min(18, sl.usual_clock_seconds - baseClk));
            else if(idx > 0 && sl.from_previous_seconds && sl.from_previous_seconds.seconds != null){
              var prevD = built.length ? (built[built.length - 1].delaySec || 0) : 0;
              delaySec = Math.min(18, prevD + Math.min(8, Math.max(1.2, sl.from_previous_seconds.seconds)));
            }
          }
          var caster = teamBots[idx % Math.max(1, teamBots.length)] || (sn.bots || [])[idx] || null;
          if(caster) usedBots[caster.id] = true;
          var relFrame = Math.round(delaySec * 64) + ex.frames.length;
          if(idx === 0 && delaySec === 0){
            var firstRel = ex.frames.length;
          }
          var startFrame = Math.max(0, relFrame - ex.frames.length);
          var detTick = relFrame + Math.round((ex.sim.t || 2) * 64) + 32;
          if(detTick > maxEnd) maxEnd = detTick;
          if(relFrame > maxRel) maxRel = relFrame;
          built.push({
            idx: idx, slot: sl, lu: lu, pre: ex.pre, sim: ex.sim, frames: ex.frames,
            caster: caster, casterId: caster ? caster.id : null,
            delaySec: delaySec, startFrame: startFrame, releaseFrameIdx: relFrame,
            spawned: false, color: SLOT_COLORS[idx % SLOT_COLORS.length],
            why: "#" + (idx + 1) + " " + lu.origin_callout + " -> " + lu.destination_callout
          });
        });

        (sn.bots || []).forEach(function(o){
          var alive = !!usedBots[o.id];
          H.damageSetAlive(o, alive);
          if(alive) H.damageSetHp(o, 100);
        });

        B.active = true;
        B.combo = { data: combo, slots: built, maxReleaseFrame: maxRel };
        B.focusSlotIdx = 0;
        B.focusNadeWhy = built[0] ? built[0].why : null;
        B.lu = built[0] ? built[0].lu : null;
        B.pre = built[0] ? built[0].pre : null;
        B.sim = built[0] ? built[0].sim : null;
        B.caster = built[0] ? built[0].caster : null;
        B.casterId = B.caster ? B.caster.id : null;
        B.frames = built[0] ? built[0].frames : [];
        B.releaseFrameIdx = maxRel;
        B.frameIdx = 0;
        B.totalTicks = maxEnd;
        syncCleanHudClass();
        built.forEach(function(sl){ if(sl.frames.length) applyPreFrameTo(sl.caster, sl.frames[0], true); });
      });

      if(opts.view) setView(opts.view);
      else focusRegion(B.lu, B.sim);
      if(opts.instant) seekToDetonation();
      else startPlay();
      updateHud();
    };

    H.wkToPage(doRun, "комбо nades.ai");
  }

  function setFocusSlot(idx){
    if(!B.combo || !B.combo.slots || !B.combo.slots[idx]) return;
    B.focusSlotIdx = idx;
    var sl = B.combo.slots[idx];
    B.lu = sl.lu; B.pre = sl.pre; B.sim = sl.sim;
    B.caster = sl.caster; B.casterId = sl.casterId;
    B.focusNadeWhy = sl.why;
    var sn = H ? H.snap() : null, d3 = sn && sn.D3;
    if(d3 && d3.on){
      if(d3.cam === "fp" && sl.caster){ d3.fpLock = sl.caster.id; d3.fpYaw = 0; d3.fpPitch = 0; }
      else if(d3.cam === "target" && sl.sim){
        d3.targetCam = { x: sl.sim.detRadar[0], y: sl.sim.detRadar[1], z: sl.sim.detWorld[2], dist: 145 };
      }
    }
    syncSceneNow();
    updateHud();
  }

  function setView(mode){
    if(!H) return;
    var sn = H.snap(), d3 = sn.D3;
    if(mode === "2d"){
      if(H.d3Toggle) H.d3Toggle(false);
      if(!B.userToggledRef) B.showRef = true;
      if(!B.userToggledSim) B.showSim = true;
    } else {
      if(H.d3Toggle) H.d3Toggle(true);
      if(d3){
        var focC = getActiveCaster();
        if(mode === "3d"){
          d3.cam = "view"; d3.fpLock = null; d3.top = false; d3.pitchT = 0.68; d3.yawT = 0.45;
          if(!B.userToggledRef) B.showRef = true;
          if(!B.userToggledSim) B.showSim = true;
          if(B.lu) focusRegion(B.lu, B.sim);
        } else if(mode === "nade"){
          d3.cam = "nade"; d3.fpLock = null;
          if(!B.userToggledRef) B.showRef = true;
          if(!B.userToggledSim) B.showSim = true;
        } else if(mode === "target" && B.sim){
          d3.cam = "target"; d3.fpLock = null;
          d3.targetCam = { x: B.sim.detRadar[0], y: B.sim.detRadar[1], z: B.sim.detWorld[2], dist: B.combo ? 210 : 145 };
          if(!B.userToggledRef) B.showRef = true;
          if(!B.userToggledSim) B.showSim = true;
        } else if(mode === "pov" && focC){
          d3.cam = "fp"; d3.fpLock = focC.id; d3.fpYaw = 0; d3.fpPitch = 0;
          if(!B.userToggledRef) B.showRef = false;
          if(!B.userToggledSim) B.showSim = false;
          if(sn.view && sn.cv){
            sn.view.panX = sn.cv.width / 2 - focC.x * sn.view.scale;
            sn.view.panY = sn.cv.height / 2 - focC.y * sn.view.scale;
          }
        }
      }
    }
    syncSceneNow();
    updateHud();
  }

  function ensureEl(id){
    var el = document.getElementById(id);
    if(el) return el;
    el = document.createElement("div"); el.id = id; document.body.appendChild(el); return el;
  }

  function phaseName(){
    if(B.frameIdx < 14) return "1. Подготовка";
    if(B.frameIdx < B.releaseFrameIdx - 2) return "2. Прицел / разбег";
    if(B.frameIdx < B.releaseFrameIdx) return "3. Перед вылетом";
    var sn = H ? H.snap() : null;
    if(sn && sn.nadesInAir.length) return "4. В полёте";
    return "4. После броска";
  }

  function getDiag(){
    if(!B.lu || !B.pre || !B.sim || !H) return null;
    var sn = H.snap(), M = H.m3 ? H.m3() : null, lu = B.lu, pre = B.pre, c = getCaster();
    var feetZ = c && c.z != null ? c.z : pre.pos[2];
    var stanceDuck = c ? !!c.crouching : !!pre.duck;
    var eyeOff = stanceDuck ? 46.04 : 64.06;
    var d3 = sn.D3, kz = sn.D3_KZ || 0.4;
    var camEyeWorldZ = (d3 && d3.eye) ? +(d3.eye[1] / kz).toFixed(2) : null;
    var floorsRel = (H.m3Floors && M && lu.release_sim_radar) ? H.m3Floors(M, lu.release_sim_radar.x, lu.release_sim_radar.y) : [];
    return {
      id: lu.id,
      phase: phaseName(),
      setup_world_xyz: lu.setup_world_xyz,
      release_world_xyz: lu.release_world_xyz,
      feet_world_z: +feetZ.toFixed(2),
      eye_world_z: +(feetZ + eyeOff).toFixed(2),
      cam_eye_world_z: camEyeWorldZ,
      expected_release_world_xyz: lu.release_world_xyz,
      sim_release_p0_world: B.sim.p0World ? B.sim.p0World.map(function(x){ return +x.toFixed(2); }) : null,
      player_vel: pre.vel ? pre.vel.map(function(x){ return +x.toFixed(1); }) : [0, 0, 0],
      floor_z: pre.floorZ,
      floors_at_rel: floorsRel,
      stance: stanceDuck ? "crouching" : "standing",
      jump: !!pre.jump,
      aim_angles: lu.aim_angles,
      cam_pitch_yaw: c ? { pitch: c._aimPitch, yaw_deg: +( (-c.facing) * 180 / Math.PI ).toFixed(2) } : null,
      first_bounce: B.sim.firstBounce
    };
  }

  function ensureCmpDom(){
    var p = ensureEl("naiCmpPanel");
    if(p._built) return p;
    p.innerHTML =
      "<h4><span>Сверка кадра с nades.ai</span><button class=sec id=ncClose>×</button></h4>" +
      "<div class=ncRow><span>Стадия</span><b id=ncPh></b></div>" +
      "<div class=ncRow><span>pitch / yaw (nades.ai)</span><b id=ncRefAng></b></div>" +
      "<div class=ncRow><span>Камера FP pitch / yaw</span><b id=ncCamAng></b></div>" +
      "<div class=ncRow><span>Ноги Z / Глаз Z / Этаж</span><b id=ncEyeZ></b></div>" +
      "<div class=ncRow><span>Сила / стойка / прыжок</span><b id=ncMech></b></div>" +
      "<div class=ncRow><span>Входные данные</span><b id=ncInp></b></div>" +
      "<div id=ncLinkWrap style='margin-top:6px'><a id=ncLink target='_blank' style='color:var(--accent)'>Открыть на nades.ai ↗</a></div>" +
      "<label style='display:block;margin-top:8px;color:var(--text-dim)'>Приложить кадр из nades.ai для сверки:<input type=file id=ncFile accept='image/*' style='margin-top:4px;width:100%'></label>" +
      "<img id=ncImg alt='nades.ai ref' style='display:none'>";
    p._built = true;
    p._els = {
      ph: document.getElementById("ncPh"), refAng: document.getElementById("ncRefAng"),
      camAng: document.getElementById("ncCamAng"), eyeZ: document.getElementById("ncEyeZ"),
      mech: document.getElementById("ncMech"), inp: document.getElementById("ncInp"),
      linkWrap: document.getElementById("ncLinkWrap"), link: document.getElementById("ncLink"),
      img: document.getElementById("ncImg")
    };
    document.getElementById("ncClose").onclick = function(){ B.showCmp = false; updateHud(); };
    document.getElementById("ncFile").onchange = function(ev){
      var f = ev.target.files && ev.target.files[0]; if(!f) return;
      if(B.refImgUrl) URL.revokeObjectURL(B.refImgUrl);
      B.refImgUrl = URL.createObjectURL(f);
      updateCmpPanel();
    };
    return p;
  }

  function updateCmpPanel(){
    var p = ensureCmpDom();
    if(!B.active || !B.showCmp || !B.lu || !B.pre){ p.classList.remove("on"); return; }
    p.classList.add("on");
    var e = p._els, lu = B.lu, pre = B.pre, c = getCaster();
    var feetZ = c && c.z != null ? c.z : pre.pos[2];
    var crouchNow = c ? !!c.crouching : !!pre.duck;
    var eyeZ = (feetZ + (crouchNow ? 46.04 : 64.06)).toFixed(1);
    var setT = function(el, txt){ if(el.textContent !== txt) el.textContent = txt; };
    setT(e.ph, phaseName());
    setT(e.refAng, lu.aim_angles.pitch.toFixed(2) + "° / " + lu.aim_angles.yaw.toFixed(2) + "°");
    setT(e.camAng, (c && c._aimPitch != null ? c._aimPitch.toFixed(2) : "—") + "° / " + (c ? ((-c.facing) * 180 / Math.PI).toFixed(1) : "—") + "°");
    setT(e.eyeZ, feetZ.toFixed(1) + " / " + eyeZ + " u (пол " + (pre.floorZ != null ? pre.floorZ : "—") + ") · FOV " + B.fpFov + "°");
    setT(e.mech, lu.mechanics.throw_strength + " / " + lu.mechanics.stance + " / " + (pre.jump ? "да" : "нет"));
    setT(e.inp, pre.confirmed ? "подтверждённые" : "реконструир.");
    if(lu.canonical_path){
      e.linkWrap.style.display = "";
      var url = "https://nades.ai" + lu.canonical_path;
      if(e.link.getAttribute("href") !== url) e.link.setAttribute("href", url);
    } else e.linkWrap.style.display = "none";
    if(B.refImgUrl){
      e.img.style.display = "";
      if(e.img.getAttribute("src") !== B.refImgUrl) e.img.setAttribute("src", B.refImgUrl);
    } else {
      e.img.style.display = "none";
    }
  }

  function bindLabHotkeys(){
    if(B.keysBound || typeof window === "undefined") return;
    B.keysBound = true;
    window.addEventListener("keydown", function(e){
      if(!B.active || !H) return;
      var t = e.target;
      if(t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) return;
      if(e.code === "Space"){
        e.preventDefault();
        if(B.playing){ stopTimer(); updateHud(); }
        else if(B.frameIdx >= B.totalTicks - 2){
          if(B.combo) launchCombo(B.combo.data.id, { view: currentViewMode() });
          else if(B.lu) launch(B.lu.id, { view: currentViewMode() });
        } else startPlay();
      } else if(e.code === "ArrowRight"){ e.preventDefault(); stepOne(); }
      else if(e.code === "ArrowLeft"){ e.preventDefault(); seekToTick(Math.max(0, B.frameIdx - 2)); }
      else if(e.key === "1") setView("2d");
      else if(e.key === "2") setView("3d");
      else if(e.key === "3") setView("nade");
      else if(e.key === "4") setView("pov");
      else if(e.key === "5") setView("target");
      else if(e.key === "r" || e.key === "R"){
        if(B.combo) launchCombo(B.combo.data.id, { view: currentViewMode() });
        else if(B.lu) launch(B.lu.id, { view: currentViewMode() });
      }
    });
  }

  function currentViewMode(){
    if(!H) return "3d";
    var sn = H.snap(), d3 = sn.D3, d3On = !!(d3 && d3.on), cam = d3 ? d3.cam : "view";
    return !d3On ? "2d" : (cam === "nade" ? "nade" : cam === "fp" ? "pov" : cam === "target" ? "target" : "3d");
  }

  function ensureHudDom(){
    bindLabHotkeys();
    var el = ensureEl("naiHud");
    if(el._built) return el;
    el.innerHTML =
      "<div class=nhTop>" +
        "<div class=nhTitle>" +
          "<span id=nhTag class=naiTag></span>" +
          "<span id=nhCall></span>" +
          "<span id=nhTech class=naiBadge></span>" +
        "</div>" +
        "<div id=naiLeg>" +
          "<span><i style='background:#38d9f5'></i>Эталон</span>" +
          "<span><i style='background:#74cc6c'></i>Факт</span>" +
          "<span><i style='background:#ff6b5c'></i>Δ</span>" +
          "<button id=nhCmp>⇄ Сверка</button>" +
          "<button id=nhBack>← Каталог</button>" +
          "<button id=nhClose title='Закрыть стенд'>✕</button>" +
        "</div>" +
      "</div>" +
      "<div class=nhMetrics>" +
        "<div class=nhPill><em>Откл. 3D:</em><b id=nhErr class=naiBadge></b></div>" +
        "<div class=nhPill><em>ΔZ:</em><span id=nhDz></span></div>" +
        "<div class=nhPill><em>Полёт:</em><span id=nhAir></span></div>" +
        "<div class=nhPill><em>Отскоки:</em><span id=nhBnc></span></div>" +
        "<div class=nhPill><em>Углы:</em><span id=nhAng></span></div>" +
        "<div class=nhPill><em>Статус:</em><span id=nhCause></span></div>" +
      "</div>" +
      "<div id=nhSlots class=nhSlots style='display:none'></div>" +
      "<div class=nhTimeline>" +
        "<span id=nhPhLbl class=nhPhaseTxt></span>" +
        "<div class=nhTrack>" +
          "<div id=nhMarks class=nhMarks></div>" +
          "<input type=range id=nhScrub min=0 max=120 step=1 value=0 aria-label='Шкала броска'>" +
        "</div>" +
        "<span id=nhClock class=nhClock>0.00с</span>" +
      "</div>" +
      "<div class=nhCtrl>" +
        "<button class=pri id=nhPlay></button>" +
        "<div class=nhGrp>" +
          "<button id=nhPh1 title='Доставание'>Подгот.</button>" +
          "<button id=nhPh2 title='Прицел и разбег'>Разбег</button>" +
          "<button id=nhPh3 title='Перед выпуском'>Выпуск</button>" +
          "<button id=nhEnd title='К детонации'>Финал</button>" +
        "</div>" +
        "<button id=nhStepBack title='Назад 4 тика'>-4</button>" +
        "<button id=nhStep title='Вперёд 1 тик'>+1</button>" +
        "<div class=nhGrp id=nhSpeedGrp>" +
          "<button data-spd='0.25'>0.25×</button>" +
          "<button data-spd='0.5'>0.5×</button>" +
          "<button data-spd='1' class=on>1×</button>" +
          "<button data-spd='2'>2×</button>" +
        "</div>" +
        "<div class=nhGrp>" +
          "<button id=nh2d title='Клавиша 1'>2D</button>" +
          "<button id=nh3d title='Клавиша 2'>3D</button>" +
          "<button id=nhNade title='Клавиша 3'>Граната</button>" +
          "<button id=nhPov title='Клавиша 4'>POV</button>" +
          "<button id=nhTgt title='Клавиша 5: камера у цели'>Цель</button>" +
        "</div>" +
        "<button id=nhFov></button>" +
        "<label class=nhChk><input type=checkbox id=nhChkRef>Эталон</label>" +
        "<label class=nhChk><input type=checkbox id=nhChkSim>Факт</label>" +
        "<label class=nhChk><input type=checkbox id=nhChkClean>Фокус</label>" +
      "</div>";
    el._built = true;
    var g = function(id){ return document.getElementById(id); };
    el._els = {
      tag: g("nhTag"), call: g("nhCall"), tech: g("nhTech"),
      err: g("nhErr"), dz: g("nhDz"), air: g("nhAir"), bnc: g("nhBnc"), ang: g("nhAng"), cause: g("nhCause"),
      slots: g("nhSlots"), phLbl: g("nhPhLbl"), marks: g("nhMarks"), scrub: g("nhScrub"), clock: g("nhClock"),
      play: g("nhPlay"), b2d: g("nh2d"), b3d: g("nh3d"), bnade: g("nhNade"), bpov: g("nhPov"), btgt: g("nhTgt"),
      fov: g("nhFov"), chkRef: g("nhChkRef"), chkSim: g("nhChkSim"), chkClean: g("nhChkClean"), cmp: g("nhCmp")
    };
    g("nhPlay").onclick = function(){
      if(B.playing){ stopTimer(); updateHud(); return; }
      if(B.frameIdx >= (B.totalTicks || 120) - 2){
        if(B.combo) launchCombo(B.combo.data.id, { view: currentViewMode() });
        else if(B.lu) launch(B.lu.id, { view: currentViewMode() });
      } else {
        startPlay();
      }
    };
    g("nhScrub").oninput = function(e){ seekToTick(+e.target.value); };
    g("nhPh1").onclick = function(){ seekToPhase("equip"); };
    g("nhPh2").onclick = function(){ seekToPhase("aim"); };
    g("nhPh3").onclick = function(){ seekToPhase("pre"); };
    g("nhEnd").onclick = function(){ seekToDetonation(); };
    g("nhStepBack").onclick = function(){ seekToTick(Math.max(0, B.frameIdx - 4)); };
    g("nhStep").onclick = function(){ stepOne(); };
    g("nhSpeedGrp").querySelectorAll("[data-spd]").forEach(function(btn){
      btn.onclick = function(){
        B.speed = +btn.dataset.spd || 1;
        g("nhSpeedGrp").querySelectorAll("[data-spd]").forEach(function(b2){ b2.classList.toggle("on", +b2.dataset.spd === B.speed); });
      };
    });
    g("nh2d").onclick = function(){ setView("2d"); };
    g("nh3d").onclick = function(){ setView("3d"); };
    g("nhNade").onclick = function(){ setView("nade"); };
    g("nhPov").onclick = function(){ setView("pov"); };
    g("nhTgt").onclick = function(){ setView("target"); };
    g("nhFov").onclick = function(){
      B.fpFov = B.fpFov === 90 ? 74 : 90;
      var c = getActiveCaster(); if(c) c._fpFov = B.fpFov;
      syncSceneNow(); updateHud();
    };
    g("nhChkRef").onchange = function(e){ B.userToggledRef = true; B.showRef = !!e.target.checked; syncSceneNow(); };
    g("nhChkSim").onchange = function(e){ B.userToggledSim = true; B.showSim = !!e.target.checked; syncSceneNow(); };
    g("nhChkClean").onchange = function(e){ B.cleanHud = !!e.target.checked; syncCleanHudClass(); };
    g("nhCmp").onclick = function(){ B.showCmp = !B.showCmp; updateHud(); };
    g("nhBack").onclick = function(){ stopTimer(); H.labOpen(true); };
    g("nhClose").onclick = function(){ closeBench(); };
    return el;
  }

  function updateHud(){
    var el = ensureHudDom();
    if(!B.active || !B.lu || !B.sim || !H){
      el.classList.remove("on"); ensureEl("naiCmpPanel").classList.remove("on");
      syncCleanHudClass();
      return;
    }
    el.classList.add("on");
    syncCleanHudClass();
    var e = el._els, sn = H.snap(), lu = B.lu, s = B.sim, pre = B.pre;
    var errCls = s.err3d <= 48 ? "ok" : s.err3d <= 96 ? "warn" : "bad";
    var d3 = sn.D3, d3On = !!(d3 && d3.on), cam = d3 ? d3.cam : "view";
    var setT = function(node, txt){ if(node && node.textContent !== txt) node.textContent = txt; };
    var setC = function(node, cls){ if(node && node.className !== cls) node.className = cls; };
    if(B.combo && B.combo.data){
      setC(e.tag, "naiTag nai-combo");
      setT(e.tag, "COMBO · " + B.combo.slots.length);
      setT(e.call, B.combo.data.title + " · [#" + (B.focusSlotIdx + 1) + "] " + lu.origin_callout + " → " + lu.destination_callout);
    } else {
      setC(e.tag, "naiTag nai-" + lu.sim_nade_type);
      setT(e.tag, nadeLabel(lu.sim_nade_type));
      setT(e.call, lu.side + " · " + lu.origin_callout + " → " + lu.destination_callout);
    }
    setC(e.tech, "naiBadge " + (pre.confirmed ? "ok" : "warn"));
    setT(e.tech, lu.technique + " · " + phaseName());
    setC(e.err, "naiBadge " + errCls);
    setT(e.err, s.err3d + " u (" + s.errPx + " px)");
    setT(e.dz, (s.dz >= 0 ? "+" : "") + s.dz + " u");
    setT(e.air, s.t + "с / ref " + (s.refAir != null ? s.refAir + "с" : "—"));
    setT(e.bnc, s.bouncesSim.length + " / " + (lu.bounce_path_sim || []).length);
    setT(e.ang, lu.aim_angles.pitch.toFixed(1) + "° / " + lu.aim_angles.yaw.toFixed(1) + "°");
    var resRow = B.resultsById[lu.id];
    var causeTxt = resRow ? ((CAT_LABELS[resRow.category] || resRow.category) + " · " + (CAUSE_LABELS[resRow.cause] || resRow.cause || "")) : (pre.confirmed ? "подтв. ввод" : "реконструкция");
    setT(e.cause, causeTxt);

    // Слоты комбо
    if(B.combo && B.combo.slots && B.combo.slots.length > 1){
      var sKey = B.combo.data.id + ":" + B.focusSlotIdx;
      e.slots.style.display = "";
      if(e.slots._key !== sKey){
        e.slots._key = sKey;
        e.slots.innerHTML = B.combo.slots.map(function(sl, i){
          return "<button class='nhSlotBtn" + (i === B.focusSlotIdx ? " on" : "") + "' data-sidx='" + i + "'>" +
            "<i style='background:" + sl.color + "'></i>#" + (i + 1) + " " + nadeLabel(sl.lu.sim_nade_type) +
            " · " + esc(sl.lu.destination_callout) + " (" + sl.sim.err3d + "u, +" + sl.delaySec.toFixed(1) + "с)</button>";
        }).join("");
        e.slots.querySelectorAll("[data-sidx]").forEach(function(btn){
          btn.onclick = function(){ setFocusSlot(+btn.dataset.sidx); };
        });
      }
    } else {
      e.slots.style.display = "none";
      e.slots._key = "";
    }

    // Таймлайн и маркеры
    var maxT = Math.max(1, B.totalTicks || 120);
    if(+e.scrub.max !== maxT) e.scrub.max = maxT;
    var curT = Math.max(0, Math.min(maxT, B.frameIdx));
    if(document.activeElement !== e.scrub && +e.scrub.value !== curT) e.scrub.value = curT;
    setT(e.phLbl, phaseName());
    setT(e.clock, (curT / 64).toFixed(2) + " / " + (maxT / 64).toFixed(2) + "с");
    var mkKey = (B.combo ? B.combo.data.id : lu.id) + ":" + maxT + ":" + B.focusSlotIdx;
    if(e.marks._key !== mkKey){
      e.marks._key = mkKey;
      var marksHtml = "";
      if(B.combo && B.combo.slots){
        B.combo.slots.forEach(function(sl){
          var pRel = Math.min(99, (sl.releaseFrameIdx / maxT) * 100);
          var pDet = Math.min(99, ((sl.releaseFrameIdx + Math.round((sl.sim.t || 2) * 64)) / maxT) * 100);
          marksHtml += "<i style='left:" + pRel.toFixed(1) + "%;background:" + sl.color + "'></i>";
          marksHtml += "<i style='left:" + pDet.toFixed(1) + "%;background:#e7c873'></i>";
        });
      } else {
        var pR = Math.min(99, (B.releaseFrameIdx / maxT) * 100);
        marksHtml += "<i style='left:" + pR.toFixed(1) + "%;background:#38d9f5'></i>";
        (s.bouncesSim || []).forEach(function(b){
          var pB = Math.min(99, ((B.releaseFrameIdx + Math.round((b.t || 0) * 64)) / maxT) * 100);
          marksHtml += "<i style='left:" + pB.toFixed(1) + "%;background:#ffb067'></i>";
        });
        var pD = Math.min(99, ((B.releaseFrameIdx + Math.round((s.t || 2) * 64)) / maxT) * 100);
        marksHtml += "<i style='left:" + pD.toFixed(1) + "%;background:#74cc6c'></i>";
      }
      e.marks.innerHTML = marksHtml;
    }

    setT(e.play, B.playing ? "⏸ Пауза" : (curT >= maxT - 2 ? "↻ Повтор" : "▶ Повтор полёта"));
    e.b2d.classList.toggle("on", !d3On);
    e.b3d.classList.toggle("on", d3On && cam === "view");
    e.bnade.classList.toggle("on", d3On && cam === "nade");
    e.bpov.classList.toggle("on", d3On && cam === "fp");
    if(e.btgt) e.btgt.classList.toggle("on", d3On && cam === "target");
    setT(e.fov, "FOV " + B.fpFov + "°");
    if(e.chkRef.checked !== B.showRef) e.chkRef.checked = B.showRef;
    if(e.chkSim.checked !== B.showSim) e.chkSim.checked = B.showSim;
    if(e.chkClean && e.chkClean.checked !== B.cleanHud) e.chkClean.checked = B.cleanHud;
    e.cmp.classList.toggle("on", B.showCmp);
    updateCmpPanel();
  }

  function closeBench(){
    stopTimer();
    withMutedSeek(function(){
      if(H && H.nadeWorldSet) H.nadeWorldSet([], [], [], []);
    });
    var sn = H ? H.snap() : null;
    if(sn && sn.D3 && (sn.D3.cam === "fp" || sn.D3.cam === "nade" || sn.D3.cam === "target")){
      sn.D3.fpLock = null;
      sn.D3.cam = "view";
      sn.D3.dirty = true;
    }
    B.active = false;
    B.showCmp = false;
    B.combo = null;
    B.focusNadeWhy = null;
    syncCleanHudClass();
    if(B.refImgUrl){ URL.revokeObjectURL(B.refImgUrl); B.refImgUrl = null; }
    if(B.caster) delete B.caster._vmNade;
    B.frames = []; B.lu = null; B.pre = null; B.sim = null;
    ensureEl("naiHud").classList.remove("on");
    ensureEl("naiCmpPanel").classList.remove("on");
    syncSceneNow();
  }

  function activeEntriesForDraw(){
    if(B.combo && B.combo.slots && B.combo.slots.length){
      return B.combo.slots.map(function(sl){ return { lu: sl.lu, sim: sl.sim, color: sl.color, idx: sl.idx, focus: sl.idx === B.focusSlotIdx }; });
    }
    return (B.lu && B.sim) ? [{ lu: B.lu, sim: B.sim, color: "#74cc6c", idx: 0, focus: true }] : [];
  }

  function hexToRgba(hex, a){
    var m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || "#74cc6c");
    if(!m) return [0.45, 0.80, 0.42, a];
    return [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255, a];
  }

  function draw2d(ctx){
    if(!B.active || !H) return;
    var entries = activeEntriesForDraw();
    if(!entries.length) return;
    var sn = H.snap();
    var sc = (sn.view && sn.view.scale) || 1;
    var lw = function(px){ return Math.max(0.6, px / sc); };
    ctx.save();
    if(sn.view) ctx.setTransform(sc, 0, 0, sc, sn.view.panX || 0, sn.view.panY || 0);

    var dot = function(x, y, r, fill, stroke, lbl){
      ctx.beginPath(); ctx.arc(x, y, lw(r), 0, Math.PI * 2);
      if(fill){ ctx.fillStyle = fill; ctx.fill(); }
      if(stroke){ ctx.strokeStyle = stroke; ctx.lineWidth = lw(1.8); ctx.stroke(); }
      if(lbl){ ctx.font = "600 " + lw(10) + "px 'IBM Plex Mono', monospace"; ctx.fillStyle = stroke || fill; ctx.fillText(lbl, x + lw(r + 4), y + lw(3)); }
    };

    entries.forEach(function(ent){
      var lu = ent.lu, s = ent.sim, col = ent.color, pref = entries.length > 1 ? ("#" + (ent.idx + 1) + " ") : "";
      if(B.showRef && (!B.combo || ent.focus)){
        var refPts = [];
        if(lu.setup_sim_radar) refPts.push([lu.setup_sim_radar.x, lu.setup_sim_radar.y]);
        if(lu.release_sim_radar) refPts.push([lu.release_sim_radar.x, lu.release_sim_radar.y]);
        (lu.bounce_path_sim || []).forEach(function(b){ refPts.push([b.x, b.y]); });
        if(lu.destination_sim_radar) refPts.push([lu.destination_sim_radar.x, lu.destination_sim_radar.y]);
        if(refPts.length > 1){
          ctx.beginPath(); ctx.setLineDash([lw(6), lw(4)]);
          ctx.strokeStyle = "rgba(56, 217, 245, 0.82)"; ctx.lineWidth = lw(1.8);
          ctx.moveTo(refPts[0][0], refPts[0][1]);
          for(var i = 1; i < refPts.length; i++) ctx.lineTo(refPts[i][0], refPts[i][1]);
          ctx.stroke(); ctx.setLineDash([]);
        }
      }
      if(B.showSim && s.pathRadar && s.pathRadar.length > 1){
        ctx.beginPath(); ctx.strokeStyle = col; ctx.globalAlpha = ent.focus ? 0.92 : 0.62; ctx.lineWidth = lw(ent.focus ? 2.2 : 1.5);
        ctx.moveTo(s.pathRadar[0][0], s.pathRadar[0][1]);
        for(var j = 1; j < s.pathRadar.length; j++) ctx.lineTo(s.pathRadar[j][0], s.pathRadar[j][1]);
        ctx.stroke(); ctx.globalAlpha = 1;
        (s.bouncesSim || []).forEach(function(b, bi){
          dot(b.x, b.y, 2.8, "#ffb067", "#0b1117", ent.focus && bi < 3 ? ("b" + bi) : null);
        });
      }
      if(B.showTac && s.detRadar){
        var tacPx = (NADE_TAC[lu.sim_nade_type] || 175) / 2.5;
        ctx.beginPath(); ctx.setLineDash([lw(4), lw(3)]);
        ctx.strokeStyle = col; ctx.globalAlpha = 0.35; ctx.lineWidth = lw(1.2);
        ctx.arc(s.detRadar[0], s.detRadar[1], tacPx, 0, Math.PI * 2);
        ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
      }
      if(B.showRef && B.showSim && lu.destination_sim_radar && s.detRadar && (!B.combo || ent.focus)){
        ctx.beginPath(); ctx.setLineDash([lw(3), lw(3)]);
        ctx.strokeStyle = "rgba(255, 107, 92, 0.9)"; ctx.lineWidth = lw(1.8);
        ctx.moveTo(lu.destination_sim_radar.x, lu.destination_sim_radar.y);
        ctx.lineTo(s.detRadar[0], s.detRadar[1]); ctx.stroke(); ctx.setLineDash([]);
      }
      if(lu.setup_sim_radar) dot(lu.setup_sim_radar.x, lu.setup_sim_radar.y, 4.2, "#38d9f5", "#0b1117", pref + "SETUP");
      if(lu.release_sim_radar && Math.hypot(lu.release_sim_radar.x - lu.setup_sim_radar.x, lu.release_sim_radar.y - lu.setup_sim_radar.y) > 2){
        dot(lu.release_sim_radar.x, lu.release_sim_radar.y, 3.2, "#ffd070", "#0b1117", ent.focus ? "REL" : null);
      }
      if(B.showRef && lu.destination_sim_radar && (!B.combo || ent.focus)) dot(lu.destination_sim_radar.x, lu.destination_sim_radar.y, 6.5, "rgba(56,217,245,0.18)", "#38d9f5", "REF");
      if(B.showSim && s.detRadar) dot(s.detRadar[0], s.detRadar[1], 5.5, col, "#0b1117", pref + s.err3d + "u");
    });
    ctx.restore();
  }

  function draw3d(LN, drawFn, d3Obj, d3ModelFn){
    if(!B.active || !H) return;
    if(!B.showRef && !B.showSim) return;
    var entries = activeEntriesForDraw();
    if(!entries.length) return;
    var sn = H.snap(), kz = sn.D3_KZ || 1;
    var inFp = !!(sn.D3 && sn.D3.mode === "fp"), xray = !!(sn.D3 && sn.D3.xray);
    if(inFp && !xray) return;

    var dist = (sn.D3 && sn.D3.dist) || 450;
    var alphaK = inFp ? 0.45 : 0.92;
    var beamW = inFp ? 0.22 : Math.max(0.32, Math.min(0.72, dist * 0.0012));

    var addSeg = function(A3, B3, c, w){
      LN.push(A3[0], A3[1], A3[2], c[0], c[1], c[2], c[3], B3[0], B3[1], B3[2], c[0], c[1], c[2], c[3]);
      if(drawFn && d3Obj && d3Obj.box){
        var dx = B3[0] - A3[0], dy = B3[1] - A3[1], dz = B3[2] - A3[2], L3 = Math.hypot(dx, dy, dz);
        if(L3 < 0.15) return;
        var ux = dx / L3, uy = dy / L3, uz = dz / L3;
        var sxv = [-uz, 0, ux], sl = Math.hypot(sxv[0], sxv[2]);
        if(sl < 1e-4) sxv = [1, 0, 0]; else { sxv[0] /= sl; sxv[2] /= sl; }
        var up3 = [uy * sxv[2] - uz * sxv[1], uz * sxv[0] - ux * sxv[2], ux * sxv[1] - uy * sxv[0]];
        var w3 = w || beamW;
        drawFn(d3Obj.box, new Float32Array([
          ux*L3/2, uy*L3/2, uz*L3/2, 0, up3[0]*w3, up3[1]*w3, up3[2]*w3, 0, sxv[0]*w3, sxv[1]*w3, sxv[2]*w3, 0,
          A3[0]+dx/2, A3[1]+dy/2, A3[2]+dz/2, 1
        ]), c, 0, 0);
      }
    };

    var addBeam = function(a, b, c, w){ addSeg([a[0], a[2] * kz, a[1]], [b[0], b[2] * kz, b[1]], c, w); };
    var addDashedBeam = function(a, b, c, w){
      var A3 = [a[0], a[2] * kz, a[1]], B3 = [b[0], b[2] * kz, b[1]];
      var dx = B3[0] - A3[0], dy = B3[1] - A3[1], dz = B3[2] - A3[2], L = Math.hypot(dx, dy, dz);
      if(L < 0.2) return;
      var step = 12, dash = 7;
      for(var t = 0; t < L; t += step){
        var t0 = t / L, t1 = Math.min(L, t + dash) / L;
        addSeg([A3[0] + dx*t0, A3[1] + dy*t0, A3[2] + dz*t0], [A3[0] + dx*t1, A3[1] + dy*t1, A3[2] + dz*t1], c, w);
      }
    };

    var colRef = [0.208, 0.733, 0.847, alphaK];
    var colErr = [1.000, 0.384, 0.384, alphaK];
    var colBounce = [1.000, 0.690, 0.400, alphaK];

    entries.forEach(function(ent){
      var lu = ent.lu, s = ent.sim, cSim = hexToRgba(ent.color, ent.focus ? alphaK : alphaK * 0.65);
      if(B.showRef && (!B.combo || ent.focus)){
        var refPts = [];
        if(lu.release_sim_radar && lu.release_world_xyz) refPts.push([lu.release_sim_radar.x, lu.release_sim_radar.y, lu.release_world_xyz.z]);
        (lu.bounce_path_sim || []).forEach(function(b, idx){ var bw = (lu.bounce_path_world || [])[idx]; if(bw) refPts.push([b.x, b.y, bw.z]); });
        if(lu.destination_sim_radar && lu.destination_world_xyz) refPts.push([lu.destination_sim_radar.x, lu.destination_sim_radar.y, lu.destination_world_xyz.z]);
        for(var i = 1; i < refPts.length; i++) addDashedBeam(refPts[i - 1], refPts[i], colRef, beamW * 0.9);
        if(drawFn && d3Obj && d3Obj.sphere){
          for(var bi = 1; bi < refPts.length - 1; bi++){
            var bp = refPts[bi];
            drawFn(d3Obj.sphere, d3ModelFn(bp[0], bp[2] * kz, bp[1], 1.7, 1.7, 1.7), colRef, 0, 0);
          }
        }
      }
      if(B.showSim){
        var sp = s.pathRadar || [];
        for(var j = 1; j < sp.length; j++) addBeam(sp[j - 1], sp[j], cSim, ent.focus ? beamW : beamW * 0.78);
        if(drawFn && d3Obj && d3Obj.sphere){
          (s.bouncesSim || []).forEach(function(b){
            drawFn(d3Obj.sphere, d3ModelFn(b.x, b.z * kz, b.y, 1.5, 1.5, 1.5), colBounce, 0, 0);
          });
        }
      }
      if(B.showRef && B.showSim && lu.destination_sim_radar && lu.destination_world_xyz && s.detRadar && s.detWorld && (!B.combo || ent.focus)){
        addBeam([lu.destination_sim_radar.x, lu.destination_sim_radar.y, lu.destination_world_xyz.z], [s.detRadar[0], s.detRadar[1], s.detWorld[2]], colErr, beamW * 0.95);
      }
      if(drawFn && d3Obj && d3ModelFn){
        var mr = inFp ? 1.8 : 2.6;
        if(B.showRef && lu.destination_sim_radar && lu.destination_world_xyz && (!B.combo || ent.focus)){
          drawFn(d3Obj.sphere, d3ModelFn(lu.destination_sim_radar.x, lu.destination_world_xyz.z * kz, lu.destination_sim_radar.y, mr, mr, mr), colRef, 0, 0);
        }
        if(B.showSim && s.detRadar && s.detWorld){
          drawFn(d3Obj.sphere, d3ModelFn(s.detRadar[0], s.detWorld[2] * kz, s.detRadar[1], mr * 0.9, mr * 0.9, mr * 0.9), cSim, 0, 0);
          if(B.showTac && d3Obj.ring && !inFp){
            var tacPx3 = (NADE_TAC[lu.sim_nade_type] || 175) / 2.5;
            var tacCol = [cSim[0], cSim[1], cSim[2], 0.36];
            drawFn(d3Obj.ring, d3ModelFn(s.detRadar[0], s.detWorld[2] * kz + 0.5, s.detRadar[1], tacPx3, 1, tacPx3), tacCol, 0);
          }
        }
      }
    });
  }

  B.attach = function(bridge){ H = bridge; };

  B.renderNav = function(cat, mapName){
    injectCss();
    if(!B.ready) return "<div class=labEmpty>" + (B.err ? "Ошибка: " + esc(B.err) : "Загрузка базы nades.ai…") + "</div>";
    var all = mapLineups(mapName), combos = mapCombos(mapName), instas = mapInstas(mapName);
    var mkCat = function(c){
      return "<button class='labCat" + (c[0] === cat ? " on" : "") + "' data-cat='" + c[0] + "'><span>" + esc(c[1]) + "</span><i>" + c[2] + "</i></button>";
    };
    var lineupsCats = [
      ["nai:sample", "Эталонная выборка", sampleLineups(mapName).length],
      ["nai:passed", "Подтверждённые OK", all.filter(function(l){ return isPassedRes(B.resultsById[l.id]); }).length],
      ["nai:reconstructed", "Реконструир. OK", all.filter(function(l){ return isReconRes(B.resultsById[l.id]); }).length],
      ["nai:video", "С video holds", all.filter(hasVideo).length],
      ["nai:stationary", "Неподвижные", all.filter(function(l){ return l.mechanics && l.mechanics.movement === "none"; }).length],
      ["nai:moving", "Движение без holds", all.filter(function(l){ return l.mechanics && l.mechanics.movement !== "none" && !(l.video_timing && l.video_timing.video_input); }).length],
      ["nai:problem", "Проблемные", all.filter(function(l){ return isProblemRes(B.resultsById[l.id], l); }).length],
      ["nai:all", "Все лайнапы карты", all.length]
    ];
    var execCats = [
      ["nai:combos", "Комбинации / Execs", combos.length],
      ["nai:instas", "Instas со спавнов", instas.length]
    ];
    return "<h3>Тактика и спавны</h3>" + execCats.map(mkCat).join("") +
      "<h3>Одиночные лайнапы</h3>" + lineupsCats.map(mkCat).join("") +
      "<div class=labF style='padding:8px 4px;font-size:11px;color:var(--text-dim)'>Карта: <b>" + esc((mapName || "").toUpperCase()) + "</b> (" + all.length + ")<br>" +
      "<a href='/mirage-radar.html' style='color:var(--accent)'>Mirage</a> · <a href='/ancient-radar.html' style='color:var(--accent)'>Ancient</a></div>";
  };

  function collectDests(mapName){
    var m = {};
    mapLineups(mapName).forEach(function(lu){ if(lu.destination_callout) m[lu.destination_callout] = 1; });
    return Object.keys(m).sort();
  }

  B.renderMid = function(cat, mapName){
    if(!B.ready) return "<div class=labEmpty>" + (B.err ? "Ошибка загрузки: " + esc(B.err) : "Загрузка данных…") + "</div>";
    var items = listForCat(cat, mapName), curCard = H ? H.card() : null;
    var chip = function(cls, attr, val, cur, lbl){
      return "<button type=button class='naiChip" + (cur === val ? " on" : "") + "' " + attr + "='" + esc(val) + "'>" + esc(lbl) + "</button>";
    };

    if(cat === "nai:combos"){
      var topC = "<div class=naiTop><input id=naiSearch placeholder='Поиск комбинации, сайта или callout…' value='" + esc(B.search) + "'>" +
        "<select id=naiType>" + [["all","Все гранаты"],["smoke","Smoke"],["flash","Flash"],["he","HE"],["molly","Molly"],["inc","Inc"]].map(function(o){
          return "<option value='" + o[0] + "'" + (B.filterType === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
        }).join("") + "</select></div>" +
        "<div class=naiChips>" +
          chip("", "data-nside", "all", B.filterSide, "Все стороны") +
          chip("", "data-nside", "T", B.filterSide, "T") +
          chip("", "data-nside", "CT", B.filterSide, "CT") +
          chip("", "data-nst", "all", B.filterStatus, "Все статусы") +
          chip("", "data-nst", "ok", B.filterStatus, "Все слоты OK") +
          chip("", "data-nst", "prob", B.filterStatus, "Требуют замены") +
        "</div><div class=naiStatBar><span>Комбинаций: " + items.length + "</span><span>Клик по карточке → выбор слотов и альтернатив</span></div>";
      var listC = items.slice(0, 300).map(function(c){
        var hl = comboHealth(c);
        var bCls = hl.allOk ? "ok" : (hl.eff + hl.part > 0 ? "warn" : "bad");
        var bTxt = hl.allOk ? ("OK · " + hl.total + "/" + hl.total) : ((hl.eff + hl.part) + "/" + hl.total + " OK");
        var slotPills = (c.slots || []).map(function(s){ return nadeLabel(s.sim_nade_type) + "→" + s.destination_callout; }).join(" + ");
        return "<div class='naiCard" + (curCard === c.id ? " on" : "") + "' data-card='" + esc(c.id) + "'>" +
          "<div class=naiRow><span class='naiTag nai-combo'>COMBO · " + esc(c.side) + " · " + esc(c.kind || "exec") + "</span><span class='naiBadge " + bCls + "'>" + esc(bTxt) + "</span></div>" +
          "<div class=naiTitle>" + esc(c.title) + "</div>" +
          "<div class=naiSub>" + esc(slotPills) + (c.total_cost_usd ? " · $" + c.total_cost_usd : "") + "</div></div>";
      }).join("");
      return topC + (items.length ? "<div class=labGrid>" + listC + "</div>" : "<div class=labEmpty>Подходящих комбинаций нет.</div>");
    }

    if(cat === "nai:instas"){
      var allIns = mapInstas(mapName), spGroups = {};
      allIns.forEach(function(x){
        if(B.instaSide !== "all" && x.side !== B.instaSide) return;
        var k = x.side + ":" + x.spawn_index_nades_ai;
        if(!spGroups[k]) spGroups[k] = { side: x.side, idx: x.spawn_index_nades_ai, n: 0, ok: 0 };
        spGroups[k].n++;
        var rr = B.resultsById[x.lineup_id];
        if(rr && rr.tactical_coverage && (rr.tactical_coverage.verdict === "effective" || rr.tactical_coverage.verdict === "partial")) spGroups[k].ok++;
      });
      var spKeys = Object.keys(spGroups).sort(function(a, b){ return (spGroups[a].side < spGroups[b].side ? -1 : spGroups[a].side > spGroups[b].side ? 1 : 0) || (spGroups[a].idx - spGroups[b].idx); });
      var spMatrix = "<div class=naiSpawnGrid>" +
        "<button type=button class='naiSpBtn" + (B.instaSpawnIdx === "all" ? " on" : "") + "' data-spidx='all'><span>Все</span><small>" + allIns.length + "</small></button>" +
        spKeys.map(function(k){
          var g = spGroups[k], active = String(B.instaSpawnIdx) === String(g.idx) && (B.instaSide === "all" || B.instaSide === g.side);
          return "<button type=button class='naiSpBtn" + (active ? " on" : "") + "' data-spidx='" + g.idx + "' data-spside='" + g.side + "'><span>" + g.side + " #" + g.idx + "</span><small>" + g.ok + "/" + g.n + " OK</small></button>";
        }).join("") + "</div>";
      var topI = "<div class=naiTop><input id=naiSearch placeholder='Поиск по цели или номеру спавна (напр. sp7, Elbow)…' value='" + esc(B.search) + "'></div>" +
        "<div class=naiChips>" +
          chip("", "data-iside", "all", B.instaSide, "Все стороны") +
          chip("", "data-iside", "T", B.instaSide, "T спавны") +
          chip("", "data-iside", "CT", B.instaSide, "CT спавны") +
          chip("", "data-nst", "all", B.filterStatus, "Все") +
          chip("", "data-nst", "ok", B.filterStatus, "Рабочие OK") +
          chip("", "data-nst", "prob", B.filterStatus, "Проблемные") +
        "</div>" + spMatrix +
        "<div class=naiStatBar><span>Instas: " + items.length + "</span><span>Спавны сверены с координатами spawnSpots карты</span></div>";
      var listI = items.map(function(ins){
        var lu = B.db.lineups[ins.lineup_id];
        if(!lu) return "";
        var bd = statusBadge(lu), spPx = ins.nearest_sim_spawn_dist_px != null ? ins.nearest_sim_spawn_dist_px + "px" : "—";
        var uCan = ins.usage_by_spawn_canonical;
        var share = uCan && uCan.eligible ? (" · " + Math.round((uCan.thrown / uCan.eligible) * 100) + "% про") : "";
        return "<div class='naiCard" + (curCard === ins.id ? " on" : "") + "' data-card='" + esc(ins.id) + "'>" +
          "<div class=naiRow><span class='naiTag nai-insta'>" + esc(ins.side) + " SPAWN #" + ins.spawn_index_nades_ai + "</span><span class='naiBadge " + bd.cls + "'>" + esc(bd.text) + "</span></div>" +
          "<div class=naiTitle>" + esc(lu.origin_callout + " → " + lu.destination_callout) + "</div>" +
          "<div class=naiSub>" + esc(lu.technique) + " · Δspawn=" + spPx + esc(share) + "</div></div>";
      }).join("");
      return topI + (items.length ? "<div class=labGrid>" + listI + "</div>" : "<div class=labEmpty>Подходящих Instas нет.</div>");
    }

    var destOpts = collectDests(mapName);
    var topBar = "<div class=naiTop><input id=naiSearch placeholder='Поиск по позиции, id, технике или причине…' value='" + esc(B.search) + "'>" +
      "<select id=naiType>" + [["all","Все гранаты"],["smoke","Дым (smoke)"],["flash","Флешка"],["he","HE"],["molly","Молотов"],["inc","Зажигательная"]].map(function(o){
        return "<option value='" + o[0] + "'" + (B.filterType === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
      }).join("") + "</select>" +
      "<select id=naiTech>" + [["all","Все техники"],["standing_throw","standing"],["jump_throw","jump"],["w_jump_throw","w_jump"],["walk_jump_throw","walk_jump"],["run_jump_throw","run_jump"],["run_throw","run"],["crouch_throw","crouch"],["crouch_jump_throw","crouch_jump"]].map(function(o){
        return "<option value='" + o[0] + "'" + (B.filterTech === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
      }).join("") + "</select>" +
      "<select id=naiDest><option value='all'>Все цели (" + destOpts.length + ")</option>" + destOpts.map(function(d){
        return "<option value='" + esc(d) + "'" + (B.filterDest === d ? " selected" : "") + ">" + esc(d) + "</option>";
      }).join("") + "</select>" +
      "<select id=naiSort>" + [["default","Сортировка"],["err_asc","Точнее 3D ↑"],["err_desc","Больше откл. ↓"],["air","Быстрее полёт"]].map(function(o){
        return "<option value='" + o[0] + "'" + (B.sortBy === o[0] ? " selected" : "") + ">" + o[1] + "</option>";
      }).join("") + "</select></div>" +
      "<div class=naiChips>" +
        chip("", "data-nside", "all", B.filterSide, "Все стороны") +
        chip("", "data-nside", "T", B.filterSide, "T") +
        chip("", "data-nside", "CT", B.filterSide, "CT") +
        chip("", "data-nst", "all", B.filterStatus, "Все статусы") +
        chip("", "data-nst", "ok", B.filterStatus, "Точные <=48u") +
        chip("", "data-nst", "tac", B.filterStatus, "Такт. OK") +
        chip("", "data-nst", "holds", B.filterStatus, "Есть holds") +
        chip("", "data-nst", "prob", B.filterStatus, "Проблемные") +
      "</div><div class=naiStatBar><span>Найдено: " + items.length + "</span><span>Показано до 600 карточек</span></div>";
    var list = items.slice(0, 600).map(function(lu){
      var bd = statusBadge(lu);
      return "<div class='naiCard" + (curCard === lu.id ? " on" : "") + "' data-card='" + esc(lu.id) + "'>" +
        "<div class=naiRow><span class='naiTag nai-" + esc(lu.sim_nade_type) + "'>" + esc(nadeLabel(lu.sim_nade_type)) + " · " + esc(lu.side) + "</span><span class='naiBadge " + bd.cls + "'>" + esc(bd.text) + "</span></div>" +
        "<div class=naiTitle>" + esc(lu.origin_callout + " → " + lu.destination_callout) + "</div>" +
        "<div class=naiSub>" + esc(lu.technique) + " · Δ=" + (+lu.runup_world_units.toFixed(0)) + "u · " + esc(lu.id.split(":").pop().slice(0, 8)) + "</div></div>";
    }).join("");
    return topBar + (items.length ? "<div class=labGrid>" + list + "</div>" : "<div class=labEmpty>Подходящих лайнапов нет.</div>");
  };

  function renderSideCombo(combo){
    var hl = comboHealth(combo);
    var slotsHtml = (combo.slots || []).map(function(sl){
      var curId = resolveSlotLineupId(combo, sl), r = B.resultsById[curId], lu = B.db.lineups[curId];
      var v = r && r.tactical_coverage ? r.tactical_coverage.verdict : "—";
      var errTxt = r ? (r.det_err_3d_u + "u") : "—";
      var cls = (v === "effective") ? "ok" : (v === "partial" ? "warn" : "bad");
      var alts = findSlotAlternatives(combo, sl);
      var altSel = alts.length > 1
        ? "<select class=naiAltSel data-cid='" + esc(combo.id) + "' data-sidx='" + sl.slot_index + "'>" +
          alts.map(function(a){
            var lbl = (a.lu.id === sl.lineup_id ? "[ориг.] " : "[альт.] ") + a.lu.origin_callout + " (" + a.lu.technique + ", " + (a.r ? a.r.det_err_3d_u + "u" : "?") + ")";
            return "<option value='" + esc(a.lu.id) + "'" + (a.lu.id === curId ? " selected" : "") + ">" + esc(lbl) + "</option>";
          }).join("") + "</select>" : "";
      var clk = sl.usual_clock_seconds != null ? ("t+" + sl.usual_clock_seconds + "с") : (sl.from_previous_seconds ? ("+" + sl.from_previous_seconds.seconds + "с") : "t+0с");
      return "<div class=naiSlotItem>" +
        "<div class=naiRow><span class='naiTag nai-" + esc(sl.sim_nade_type) + "'>#" + (sl.slot_index + 1) + " " + esc(nadeLabel(sl.sim_nade_type)) + " · " + clk + "</span>" +
        "<span class='naiBadge " + cls + "'>" + esc(v + " · " + errTxt) + "</span></div>" +
        "<div class=naiTitle>" + esc((lu ? lu.origin_callout : sl.origin_callout) + " → " + sl.destination_callout) + "</div>" +
        altSel + "</div>";
    }).join("");
    return "<h2>" + esc(combo.title) + "</h2>" +
      "<div class=kind>" + esc(combo.id) + "</div>" +
      "<div class=naiKv>" +
        "<div><em>Сторона / Тип</em>" + esc(combo.side + " / " + (combo.kind || "exec")) + "</div>" +
        "<div><em>Состояние слотов</em>" + hl.eff + " точн. + " + hl.part + " част. из " + hl.total + "</div>" +
        "<div><em>Фокус / Стоимость</em>" + esc((combo.site_focus || "—") + (combo.total_cost_usd ? " · $" + combo.total_cost_usd : "")) + "</div>" +
        "<div><em>Синхронизация</em><select id=naiComboMode style='height:24px'><option value='sync'" + (B.comboTimingMode === "sync" ? " selected" : "") + ">По таймингам про</option><option value='burst'" + (B.comboTimingMode === "burst" ? " selected" : "") + ">Одновременный залп</option></select></div>" +
      "</div>" +
      "<div class=naiSlotList>" + slotsHtml + "</div>" +
      "<button class=go id=naiComboGo3d>▶ Запустить комбо в 3D</button>" +
      "<div class=naiBtns>" +
        "<button class=sec id=naiComboGo2d>▶ В 2D</button>" +
        "<button class=sec id=naiComboGoEnd>⏭ Сразу финал</button>" +
        "<button class=sec id=naiComboGoNade>3D за гранатой</button>" +
        "<button class=sec id=naiComboGoTgt>Камера на цель</button>" +
      "</div>";
  }

  B.renderSide = function(cardId){
    if(!B.ready) return "<div class=labEmpty>Ожидание данных…</div>";
    if(cardId && B.db && B.db.combos && B.db.combos[cardId]) return renderSideCombo(B.db.combos[cardId]);
    var insObj = (cardId && B.db && B.db.instas && B.db.instas[cardId]) ? B.db.instas[cardId] : null;
    var lu = B.db && B.db.lineups && B.db.lineups[insObj ? insObj.lineup_id : cardId];
    if(!lu) return "<div class=labEmpty>Выберите лайнап, комбинацию или Insta слева для запуска в 2D/3D/POV.</div>";
    var pre = replayPreThrowMovement(lu), res = B.resultsById[lu.id], mp = B.mappingById[lu.id] || {};
    var holdsN = (lu.video_timing && lu.video_timing.video_input && lu.video_timing.video_input.holds || []).length;
    var reasons = (B.incompatIds[lu.id] || []).concat(lu.compatibility_flags || []).filter(function(v, i, a){ return a.indexOf(v) === i; }).join(", ");
    var catName = res ? (CAT_LABELS[res.category] || res.category) : "—";
    var causeName = res ? (CAUSE_LABELS[res.cause] || res.cause || "—") : "—";
    var tac = res && res.tactical_coverage;
    var tacDist = tac && (tac.dist_u != null ? tac.dist_u : tac.xy_err_u);
    var tacTxt = tac ? (tac.verdict + (tacDist != null ? " (" + tacDist + "u)" : "")) : "—";
    var instaInfo = insObj ? ("<div class=what><em>Insta-спавн #" + insObj.spawn_index_nades_ai + " (" + insObj.side + ")</em>Дистанция до точки карты: <b>" + insObj.nearest_sim_spawn_dist_px + " px</b>" +
      (insObj.usage_by_spawn_canonical && insObj.usage_by_spawn_canonical.eligible ? (" · Про-броски со спавна: <b>" + insObj.usage_by_spawn_canonical.thrown + "/" + insObj.usage_by_spawn_canonical.eligible + "</b>") : "") + "</div>") : "";
    return "<h2>" + esc(lu.origin_callout + " → " + lu.destination_callout) + "</h2>" +
      "<div class=kind>" + esc(lu.id) + "</div>" +
      instaInfo +
      "<div class=naiKv>" +
        "<div><em>Граната / Сторона</em>" + esc(nadeLabel(lu.sim_nade_type) + " (" + lu.grenade_type + ") / " + lu.side) + "</div>" +
        "<div><em>Техника</em>" + esc(lu.technique + " (" + (lu.mechanics && lu.mechanics.throw_strength) + ")") + "</div>" +
        "<div><em>Углы pitch / yaw</em>" + lu.aim_angles.pitch.toFixed(2) + "° / " + lu.aim_angles.yaw.toFixed(2) + "°</div>" +
        "<div><em>Разбег setup↔release</em>" + lu.runup_world_units.toFixed(1) + " u (" + lu.runup_sim_px.toFixed(1) + " px)</div>" +
        "<div><em>Видео holds</em>" + (holdsN ? holdsN + " событий (" + esc(pre.mode) + ")" : (lu.mechanics.movement === "none" ? "не требуются (статич.)" : "отсутствуют (реконстр.)")) + "</div>" +
        "<div><em>Сопоставление</em>" + esc(mp.category || "—") + (mp.matched_existing_count ? " (" + mp.matched_existing_count + ")" : "") + "</div>" +
      "</div>" +
      (res ? "<div class=what><em>Полная проверка (1083)</em>Категория: <b>" + esc(catName) + "</b> · Тактика: <b>" + esc(tacTxt) + "</b><br>Откл. 3D: <b>" + res.det_err_3d_u + " u (" + res.det_err_sim_px + " px)</b> · ΔZ: " + res.floor_z_diff_u + " u<br>Полёт: " + res.air_time_sim_s + "с / ref " + (res.air_time_ref_s != null ? res.air_time_ref_s + "с" : "—") + "<br>Причина: <b>" + esc(causeName) + "</b></div>" : "") +
      (reasons ? "<div class=what><em>Флаги совместимости</em>" + esc(reasons) + "</div>" : "") +
      "<button class=go id=naiGo>▶ Бросить в 3D Обзоре</button>" +
      "<div class=naiBtns>" +
        "<button class=sec id=naiGoPov>▶ Смотреть в POV</button>" +
        "<button class=sec id=naiGoNade>3D за гранатой</button>" +
        "<button class=sec id=naiGoEnd>⏭ Сразу финал</button>" +
        "<button class=sec id=naiGo2d>2D Радар</button>" +
      "</div>";
  };

  B.bindMenu = function(menuEl, refreshFn){
    if(!B.ready){ ensureData(function(){ if(menuEl.classList.contains("on")) refreshFn(); }); return; }
    var g = function(i){ return document.getElementById(i); };
    var sr = g("naiSearch");
    if(sr) sr.oninput = function(){ B.search = sr.value; refreshFn(); var s2 = g("naiSearch"); if(s2){ s2.focus(); s2.setSelectionRange(s2.value.length, s2.value.length); } };
    if(g("naiType")) g("naiType").onchange = function(e){ B.filterType = e.target.value; refreshFn(); };
    if(g("naiTech")) g("naiTech").onchange = function(e){ B.filterTech = e.target.value; refreshFn(); };
    if(g("naiDest")) g("naiDest").onchange = function(e){ B.filterDest = e.target.value; refreshFn(); };
    if(g("naiSort")) g("naiSort").onchange = function(e){ B.sortBy = e.target.value; refreshFn(); };
    menuEl.querySelectorAll("[data-nside]").forEach(function(el){ el.onclick = function(){ B.filterSide = el.dataset.nside; refreshFn(); }; });
    menuEl.querySelectorAll("[data-nst]").forEach(function(el){ el.onclick = function(){ B.filterStatus = el.dataset.nst; refreshFn(); }; });
    menuEl.querySelectorAll("[data-iside]").forEach(function(el){ el.onclick = function(){ B.instaSide = el.dataset.iside; B.instaSpawnIdx = "all"; refreshFn(); }; });
    menuEl.querySelectorAll("[data-spidx]").forEach(function(el){
      el.onclick = function(){
        B.instaSpawnIdx = el.dataset.spidx;
        if(el.dataset.spside) B.instaSide = el.dataset.spside;
        refreshFn();
      };
    });
    if(g("naiComboMode")) g("naiComboMode").onchange = function(e){ B.comboTimingMode = e.target.value; };
    menuEl.querySelectorAll(".naiAltSel").forEach(function(sel){
      sel.onchange = function(){
        var cid = sel.dataset.cid, sidx = sel.dataset.sidx;
        if(!B.comboAlts[cid]) B.comboAlts[cid] = {};
        B.comboAlts[cid][sidx] = sel.value;
        refreshFn();
      };
    });
    var id = H ? H.card() : null;
    var combo = (id && B.db && B.db.combos && B.db.combos[id]) ? B.db.combos[id] : null;
    if(combo){
      if(g("naiComboGo3d")) g("naiComboGo3d").onclick = function(){ launchCombo(combo.id, {view:"3d"}); };
      if(g("naiComboGo2d")) g("naiComboGo2d").onclick = function(){ launchCombo(combo.id, {view:"2d"}); };
      if(g("naiComboGoEnd")) g("naiComboGoEnd").onclick = function(){ launchCombo(combo.id, {view:"3d", instant:true}); };
      if(g("naiComboGoNade")) g("naiComboGoNade").onclick = function(){ launchCombo(combo.id, {view:"nade"}); };
      if(g("naiComboGoTgt")) g("naiComboGoTgt").onclick = function(){ launchCombo(combo.id, {view:"target"}); };
    } else {
      var insObj = (id && B.db && B.db.instas && B.db.instas[id]) ? B.db.instas[id] : null;
      var luId = insObj ? insObj.lineup_id : id;
      if(g("naiGo")) g("naiGo").onclick = function(){ launch(luId, {view:"3d"}); };
      if(g("naiGoPov")) g("naiGoPov").onclick = function(){ launch(luId, {view:"pov"}); };
      if(g("naiGoNade")) g("naiGoNade").onclick = function(){ launch(luId, {view:"nade"}); };
      if(g("naiGoEnd")) g("naiGoEnd").onclick = function(){ launch(luId, {view:"3d", instant:true}); };
      if(g("naiGo2d")) g("naiGo2d").onclick = function(){ launch(luId, {view:"2d"}); };
    }
  };

  B.ensureData = ensureData;
  B.launch = launch;
  B.launchCombo = launchCombo;
  B.setFocusSlot = setFocusSlot;
  B.seekToTick = seekToTick;
  B.seekToPhase = seekToPhase;
  B.seekToDetonation = seekToDetonation;
  B.setView = setView;
  B.close = closeBench;
  B.diag = getDiag;
  B.draw2d = draw2d;
  B.draw3d = draw3d;
  window.NAI_BENCH = B;
})();
