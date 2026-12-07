'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const args = process.argv.slice(2);
const bIdx = args.indexOf('--bench');
const benchPath = bIdx >= 0 && args[bIdx + 1] ? args[bIdx + 1] : 'data/nades_ai/physics_bench_full_after.json';
const db = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/nades_ai/database.normalized.json'), 'utf8'));
const bench = JSON.parse(fs.readFileSync(path.isAbsolute(benchPath) ? benchPath : path.join(ROOT, benchPath), 'utf8'));

const resById = {};
for (const r of bench.results) resById[r.id] = r;

function isStrictEffective(r) {
  return !!(r && r.tactical_coverage && r.tactical_coverage.verdict === 'effective');
}
function isPartial(r) {
  return !!(r && r.tactical_coverage && r.tactical_coverage.verdict === 'partial');
}
function isUsable(r) {
  return isStrictEffective(r) || isPartial(r);
}
function isConfirmedEffective(r) {
  return !!(r && r.confirmed_inputs && isStrictEffective(r));
}

const sameDestMap = new Map();
for (const rel of db.relations || []) {
  if (rel.kind === 'same_destination' && rel.from_id && rel.to_id) {
    if (!sameDestMap.has(rel.from_id)) sameDestMap.set(rel.from_id, new Set());
    if (!sameDestMap.has(rel.to_id)) sameDestMap.set(rel.to_id, new Set());
    sameDestMap.get(rel.from_id).add(rel.to_id);
    sameDestMap.get(rel.to_id).add(rel.from_id);
  }
}

const byDestKey = new Map();
for (const [id, lu] of Object.entries(db.lineups || {})) {
  const key = `${lu.map}|${lu.side}|${lu.sim_nade_type}|${(lu.destination_callout || '').toLowerCase()}`;
  if (!byDestKey.has(key)) byDestKey.set(key, []);
  byDestKey.get(key).push(id);
}

// Check 5-criteria tactical/route/origin/timing/inventory compatibility of an alternative lineup `aid` replacing `slot` in combo `c`
function checkAltCompatibility(c, slotIdx, aid) {
  const slots = c.slots || [];
  const origSlot = slots[slotIdx];
  const origLu = db.lineups[origSlot.lineup_id];
  const candLu = db.lineups[aid];
  const candR = resById[aid];
  if (!origLu || !candLu || !candR || !isUsable(candR)) return { ok: false, reason: 'not_usable' };

  // 1. Инвентарь / тип гранаты / сторона
  const sameNade = candLu.sim_nade_type === origLu.sim_nade_type && candLu.side === origLu.side;
  if (!sameNade) return { ok: false, reason: 'inventory_or_side_mismatch' };

  // 2. Фактическое тактическое покрытие и 3D близость цели (а не только имя callout!)
  const od = origLu.destination_world_xyz, cd = candLu.destination_world_xyz;
  const destDelta2d = Math.hypot(od.x - cd.x, od.y - cd.y);
  const destDeltaZ = Math.abs((od.z || 0) - (cd.z || 0));
  const destMatch = destDelta2d <= 120 && destDeltaZ <= 64 && isStrictEffective(candR);
  if (!destMatch) {
    return {
      ok: false,
      reason: isStrictEffective(candR) ? 'dest_3d_too_far_same_callout' : 'only_partial_coverage',
      destDelta2d: +destDelta2d.toFixed(1),
      destDeltaZ: +destDeltaZ.toFixed(1),
    };
  }

  // 3. Исходная позиция + маршрут исполнителя (role_variants + throw_sequence / from_previous_seconds)
  const os = origLu.setup_world_xyz, cs = candLu.setup_world_xyz;
  const originDelta = Math.hypot(os.x - cs.x, os.y - cs.y);
  // Check if same player throws consecutive slots (role_variants share >= 0.35 or solo kind)
  const rv = (c.role_variants && c.role_variants[0] && c.role_variants[0].groups) || [];
  const sameGroup = rv.find(g => (g.slots || []).includes(slotIdx));
  const isSolo = c.kind === 'solo' || c.min_executors === 1 || (sameGroup && sameGroup.slots.length > 1);

  let routeOk = true, routeReason = 'independent_origin_ok', reqMoveSec = null, availSec = null;
  if (origSlot.is_insta) {
    // Insta slot requires spawn-consistent origin (cannot replace with non-spawn far lineup)
    if (originDelta > 150) { routeOk = false; routeReason = 'insta_origin_incompatible'; }
  } else if (isSolo && sameGroup) {
    const posInGrp = sameGroup.slots.indexOf(slotIdx);
    if (posInGrp > 0) {
      const prevIdx = sameGroup.slots[posInGrp - 1];
      const prevLu = db.lineups[slots[prevIdx].lineup_id];
      const prevRel = (prevLu && prevLu.release_world_xyz) || (prevLu && prevLu.setup_world_xyz);
      const runDist = prevRel ? Math.hypot(cs.x - prevRel.x, cs.y - prevRel.y) : originDelta;
      availSec = (origSlot.from_previous_seconds && origSlot.from_previous_seconds.seconds) || ((slots[slotIdx].usual_clock_seconds || 0) - (slots[prevIdx].usual_clock_seconds || 0)) || 6;
      reqMoveSec = +(runDist / 245 + 1.8).toFixed(1);
      if (originDelta > 260 && reqMoveSec > Math.max(availSec * 1.15, availSec + 1.5)) {
        routeOk = false; routeReason = 'route_time_exceeds_interval';
      }
    }
    if (routeOk && posInGrp + 1 < sameGroup.slots.length) {
      const nextIdx = sameGroup.slots[posInGrp + 1];
      const nextLu = db.lineups[slots[nextIdx].lineup_id];
      const candRel = candLu.release_world_xyz || cs;
      const runDistN = nextLu ? Math.hypot(nextLu.setup_world_xyz.x - candRel.x, nextLu.setup_world_xyz.y - candRel.y) : originDelta;
      const availN = (slots[nextIdx].from_previous_seconds && slots[nextIdx].from_previous_seconds.seconds) || ((slots[nextIdx].usual_clock_seconds || 0) - (origSlot.usual_clock_seconds || 0)) || 6;
      const reqN = +(runDistN / 245 + 1.8).toFixed(1);
      if (originDelta > 260 && reqN > Math.max(availN * 1.15, availN + 1.5)) {
        routeOk = false; routeReason = 'next_slot_route_exceeds_interval';
      }
    }
  } else if (originDelta > 650) {
    routeOk = false; routeReason = 'origin_zone_too_far';
  }

  // 4. Тайминг полёта
  const airOrig = (origLu.stats_canonical && origLu.stats_canonical.avg_air_time_s) || 0;
  const airCand = candR.air_time_sim_s || 0;
  const airDiff = Math.abs(airOrig - airCand);
  const timingOk = !airOrig || airDiff <= 3.5;
  if (routeOk && !timingOk) { routeOk = false; routeReason = 'air_time_delta_gt_3.5s'; }

  return {
    ok: routeOk,
    reason: routeReason,
    confirmed_inputs: !!candR.confirmed_inputs,
    category: candR.category,
    originDeltaU: +originDelta.toFixed(1),
    destDelta2dU: +destDelta2d.toFixed(1),
    airDiffS: +airDiff.toFixed(2),
    reqMoveSec,
    availSec,
  };
}

// 1. Аудит 261 комбо
const comboReport = {
  total: 0,
  by_map: {
    mirage: { total: 0, strict_48u: 0, fully_effective: 0, fully_usable_incl_partial: 0, compatible_alt_confirmed: 0, compatible_alt_incl_recon: 0, incompatible_alt: 0, no_alt: 0 },
    ancient: { total: 0, strict_48u: 0, fully_effective: 0, fully_usable_incl_partial: 0, compatible_alt_confirmed: 0, compatible_alt_incl_recon: 0, incompatible_alt: 0, no_alt: 0 }
  },
  fully_strict_48u: 0,
  fully_tactically_effective: 0,
  fully_usable_incl_partial: 0,
  contains_problematic_lineups: 0,
  callout_alt_pool_count: 0,
  compatible_alt_confirmed: 0,
  compatible_alt_incl_recon: 0,
  callout_matched_but_incompatible: 0,
  no_alt_found: 0,
  unreproducible_without_extra_holds: 0,
  alt_rejection_reasons: {},
  details: []
};

for (const [cid, c] of Object.entries(db.combos || {})) {
  comboReport.total++;
  const slots = c.slots || [];
  let allStrict = true, allEff = true, allUsable = true, hasInsufficient = false;
  let hasCalloutAlt = true, hasCompatConf = true, hasCompatInclRecon = true;
  const badSlots = [];

  for (let i = 0; i < slots.length; i++) {
    const s = slots[i], lid = s.lineup_id, r = resById[lid], lu = db.lineups[lid];
    if (!(r && r.det_err_3d_u <= 48 && isStrictEffective(r))) allStrict = false;
    if (!isStrictEffective(r)) allEff = false;
    if (!isUsable(r)) {
      allUsable = false;
      if (r && r.category === 'insufficient_data') hasInsufficient = true;
      const dKey = lu ? `${lu.map}|${lu.side}|${lu.sim_nade_type}|${(lu.destination_callout || '').toLowerCase()}` : '';
      const calAlts = (byDestKey.get(dKey) || []).filter(aid => aid !== lid && isUsable(resById[aid]));
      if (!calAlts.length) hasCalloutAlt = false;

      const evals = calAlts.map(aid => ({ aid, ...checkAltCompatibility(c, i, aid) }));
      const okAll = evals.filter(e => e.ok);
      const okConf = okAll.filter(e => e.confirmed_inputs);
      if (!okConf.length) hasCompatConf = false;
      if (!okAll.length) {
        hasCompatInclRecon = false;
        for (const e of evals) comboReport.alt_rejection_reasons[e.reason] = (comboReport.alt_rejection_reasons[e.reason] || 0) + 1;
      }

      badSlots.push({
        slot_index: s.slot_index,
        lineup_id: lid,
        callout: `${s.origin_callout} -> ${s.destination_callout}`,
        category: r ? r.category : 'missing',
        cause: r ? r.cause : 'missing',
        err_u: r ? r.det_err_3d_u : null,
        callout_usable_alts: calAlts.length,
        compat_confirmed_alts: okConf.length,
        compat_incl_recon_alts: okAll.length,
        best_compat: okAll[0] || evals[0] || null
      });
    }
  }

  const m = c.map, bm = comboReport.by_map[m];
  if (bm) bm.total++;
  if (allStrict) { comboReport.fully_strict_48u++; if (bm) bm.strict_48u++; }
  if (allEff) { comboReport.fully_tactically_effective++; if (bm) bm.fully_effective++; }
  if (allUsable) { comboReport.fully_usable_incl_partial++; if (bm) bm.fully_usable_incl_partial++; }
  else {
    comboReport.contains_problematic_lineups++;
    if (hasCalloutAlt) comboReport.callout_alt_pool_count++;
    if (hasCompatConf) { comboReport.compatible_alt_confirmed++; if (bm) bm.compatible_alt_confirmed++; }
    if (hasCompatInclRecon) { comboReport.compatible_alt_incl_recon++; if (bm) bm.compatible_alt_incl_recon++; }
    else if (hasCalloutAlt) { comboReport.callout_matched_but_incompatible++; if (bm) bm.incompatible_alt++; }
    else { comboReport.no_alt_found++; if (bm) bm.no_alt++; }
    if (hasInsufficient) comboReport.unreproducible_without_extra_holds++;
  }

  comboReport.details.push({
    id: cid, map: c.map, side: c.side, title: c.title, kind: c.kind, slots_count: slots.length,
    status: allEff ? 'fully_effective' : allUsable ? 'partial_only' : hasCompatConf ? 'compat_alt_confirmed' : hasCompatInclRecon ? 'compat_alt_recon' : hasCalloutAlt ? 'incompat_alt' : 'unrecoverable',
    bad_slots: badSlots
  });
}

// 2. Аудит 111 инста-смоков vs актуальные spawnSpots на картах
const mapSpawns = {};
for (const mName of ['mirage', 'ancient']) {
  const mPath = path.join(ROOT, 'data/maps', mName, 'map.json');
  const mj = JSON.parse(fs.readFileSync(mPath, 'utf8'));
  mapSpawns[mName] = { T: (mj.spawnSpots && mj.spawnSpots.T) || [], CT: (mj.spawnSpots && mj.spawnSpots.CT) || [], radar: mj.radar };
}

const instaReport = {
  total: 0,
  by_map: {
    mirage: { total: 0, spawn_le_15px: 0, strict_48u: 0, effective: 0, partial: 0, problem: 0 },
    ancient: { total: 0, spawn_le_15px: 0, strict_48u: 0, effective: 0, partial: 0, problem: 0 }
  },
  spawn_le_15px: 0,
  spawn_gt_15px: 0,
  strict_48u: 0,
  within_96u: 0,
  effective: 0,
  partial: 0,
  usable_incl_partial: 0,
  problem_count: 0,
  by_category: {},
  problem_by_category: {},
  problem_by_cause: {},
  far_from_spawn_list: [],
  problem_list: []
};

for (const [iid, ins] of Object.entries(db.instas || {})) {
  instaReport.total++;
  const r = resById[ins.lineup_id];
  const m = ins.map;
  const spList = mapSpawns[m] && mapSpawns[m][ins.side] ? mapSpawns[m][ins.side] : [];
  let minCurPx = ins.nearest_sim_spawn_dist_px;
  if (spList.length && ins.spawn_sim_radar) {
    minCurPx = +Math.min(...spList.map(sp => Math.hypot((sp[0] ?? sp.x) - ins.spawn_sim_radar.x, (sp[1] ?? sp.y) - ins.spawn_sim_radar.y))).toFixed(2);
  }
  const spawnOk = minCurPx <= 15;
  const eff = isStrictEffective(r);
  const part = isPartial(r);
  const usable = eff || part;
  const cat = r ? r.category : 'missing';

  instaReport.by_category[cat] = (instaReport.by_category[cat] || 0) + 1;
  if (spawnOk) instaReport.spawn_le_15px++; else instaReport.spawn_gt_15px++;
  if (r && r.det_err_3d_u <= 48 && eff) instaReport.strict_48u++;
  if (r && r.det_err_3d_u <= 96) instaReport.within_96u++;
  if (eff) instaReport.effective++;
  if (part) instaReport.partial++;
  if (usable) instaReport.usable_incl_partial++;
  else {
    instaReport.problem_count++;
    instaReport.problem_by_category[cat] = (instaReport.problem_by_category[cat] || 0) + 1;
    const cause = r ? r.cause : 'missing';
    instaReport.problem_by_cause[cause] = (instaReport.problem_by_cause[cause] || 0) + 1;
    instaReport.problem_list.push({
      id: iid, lineup_id: ins.lineup_id, map: m, side: ins.side,
      spawn_idx: ins.spawn_index_nades_ai, nearest_spawn_px: minCurPx, spawn_ok: spawnOk,
      technique: ins.technique, pre_mode: r ? r.pre_mode : null,
      category: cat, cause, det_err_3d_u: r ? r.det_err_3d_u : null,
      b0_err_u: r ? r.first_bounce_err_u : null, title: r ? r.title : ''
    });
  }

  const bm = instaReport.by_map[m];
  if (bm) {
    bm.total++;
    if (spawnOk) bm.spawn_le_15px++;
    if (r && r.det_err_3d_u <= 48 && eff) bm.strict_48u++;
    if (eff) bm.effective++;
    else if (part) bm.partial++;
    else bm.problem++;
  }

  if (!spawnOk) {
    instaReport.far_from_spawn_list.push({
      id: iid, lineup_id: ins.lineup_id, map: m, side: ins.side,
      spawn_index_nades_ai: ins.spawn_index_nades_ai,
      nearest_recorded_px: ins.nearest_sim_spawn_dist_px, nearest_current_px: minCurPx,
      nearest_world_u: +(minCurPx * 2.5).toFixed(1),
      technique: ins.technique, category: cat, det_err_3d_u: r ? r.det_err_3d_u : null
    });
  }
}

const out = { generated_at: new Date().toISOString(), combos: comboReport, instas: instaReport };
fs.writeFileSync(path.join(ROOT, 'data/nades_ai/combo_insta_audit_after.json'), JSON.stringify(out, null, 2));

console.log('=== COMBOS (261) ===');
console.log(JSON.stringify({ ...comboReport, details: undefined }, null, 2));
console.log('\n=== INSTAS (111) ===');
console.log(JSON.stringify({ ...instaReport, problem_list: undefined }, null, 2));
