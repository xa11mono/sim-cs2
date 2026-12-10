/**
 * Isolated physics verification bench for nades.ai lineups using REAL sim-cs2 engine:
 *   - engine/map/geometry3d.js (m3Load, m3NadeTrace, m3Floors, m3Radar, m3Game)
 *   - engine/nades/flight.js (nadeLaunch, nadeState, nadeStep, nadeFly, nadeThrow, NADE_P)
 *
 * Usage:
 *   node tools/nades_ai/physics_bench.js --sample data/nades_ai/verification_sample.json
 *   node tools/nades_ai/physics_bench.js --id nai:mirage:t:smoke:...
 *   node tools/nades_ai/physics_bench.js --map ancient --limit 20
 */
'use strict';
require('../dmath/global.js');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const G = require(path.join(ROOT, 'engine', 'map', 'geometry3d.js'));
const NP = require(path.join(ROOT, 'engine', 'nades', 'flight.js'));
const EXEC = require(path.join(__dirname, 'lineup_exec.js'));
const P = NP.NADE_P;

// Точные тактические константы гранат из engine/nades/smoke.js (NADE) и engine/core/tuning.js (BAL)
const PX_UNITS = 2.5;
const NADE_TAC = {
  smoke: { radiusU: 70 * PX_UNITS, coreU: 35 * PX_UNITS, maxDzU: 112 },
  molly: { radiusU: 150, coreU: 75, maxDzU: 72 },
  inc: { radiusU: 110, coreU: 55, maxDzU: 72 },
  he: { radiusU: 140 * PX_UNITS, coreU: 120 },
  flash: { radiusU: 700, coreU: 350 },
};

function evalTacticalCoverage(W, simType, det, destW, err3d, err2d, dz) {
  const c = NADE_TAC[simType] || NADE_TAC.smoke;
  if (simType === 'he' || simType === 'flash') {
    const tgtZ = (destW.z || 0) + (simType === 'he' ? 6 : 0);
    const hit = W.trace([det[0], det[1], det[2] + (simType === 'he' ? 6 : 0)], [destW.x, destW.y, tgtZ], 0);
    const los = !hit;
    const verdict = !los ? 'blocked_los' : err3d <= c.coreU ? 'effective' : err3d <= c.radiusU ? 'partial' : 'miss';
    return {
      verdict,
      los_clear: los,
      radius_u: c.radiusU,
      dist_u: +err3d.toFixed(1),
      blocked_at_u: hit ? +(hit.f * err3d).toFixed(1) : null,
    };
  }
  const absDz = Math.abs(dz);
  let wallSeparated = false;
  if (simType === 'smoke') {
    const hit16 = W.trace([det[0], det[1], det[2] + 16], [destW.x, destW.y, (destW.z || 0) + 16], 0);
    const hit36 = W.trace([det[0], det[1], det[2] + 36], [destW.x, destW.y, (destW.z || 0) + 36], 0);
    wallSeparated = !!(hit16 && hit36);
  } else {
    wallSeparated = !!W.trace([det[0], det[1], det[2] + 20], [destW.x, destW.y, (destW.z || 0) + 20], 0);
  }
  const verdict = wallSeparated
    ? (err2d <= 24 && absDz <= c.maxDzU ? 'partial' : 'miss')
    : (err2d <= c.coreU && absDz <= c.maxDzU) ? 'effective'
    : (err2d <= c.radiusU && absDz <= c.maxDzU) ? 'partial' : 'miss';
  return {
    verdict,
    los_clear: !wallSeparated,
    wall_separated: wallSeparated,
    radius_u: c.radiusU,
    dist_2d_u: +err2d.toFixed(1),
    abs_dz_u: +absDz.toFixed(1),
  };
}

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };

const DEFAULT_NADES_DIR = fs.existsSync(path.join(ROOT, 'data', 'nades_ai', 'database.normalized.json'))
  ? path.join(ROOT, 'data', 'nades_ai')
  : 'C:\\Projects\\sim-cs2-v647a\\data\\nades_ai';
const NADES_DIR = arg('--nades-dir', DEFAULT_NADES_DIR);

const DB = JSON.parse(fs.readFileSync(path.join(NADES_DIR, 'database.normalized.json'), 'utf8'));
const LUS = DB.lineups;

const worldCache = {};
function getWorld(mapName) {
  if (!worldCache[mapName]) {
    const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'maps', mapName, 'map3d.json'), 'utf8'));
    const M = G.m3Load(J, G.zInflate);
    worldCache[mapName] = {
      M,
      trace: (A, B, r, surface) => G.m3NadeTrace(M, A, B, r, surface),
      floors: (sx, sy) => G.m3Floors(M, sx, sy),
      toRadar: (X, Y) => G.m3Radar(M, X, Y),
    };
  }
  return worldCache[mapName];
}

const strengthVal = EXEC.strengthVal;

function replayPreThrowMovement(lu, W) {
  return EXEC.executeLineup(lu, W, P, { recordSteps: false });
}

function closestDistToPath(pt, pathArr) {
  if (!pathArr || !pathArr.length) return null;
  let bd = Infinity;
  for (const q of pathArr) {
    const d = Math.hypot(pt[0] - q[0], pt[1] - q[1], pt[2] - q[2]);
    if (d < bd) bd = d;
  }
  return +bd.toFixed(1);
}

function diagnose(lu, res, floorDiff, pre) {
  const err3 = res.det_err_3d_u;
  if (err3 <= 48 && !res.tactical_coverage.wall_separated && res.tactical_coverage.los_clear !== false) return 'match_within_48u';
  if (res.tactical_coverage.wall_separated || res.tactical_coverage.los_clear === false) return 'target_blocked_by_geometry';
  if (floorDiff != null && Math.abs(floorDiff) > 20) return 'z_height_or_floor_mismatch';
  if (!pre.confirmed_inputs && lu.mechanics.movement !== 'none') return 'missing_video_holds_for_moving_throw';
  if (res.bounces_sim.length > 0 && lu.bounce_path_world.length > 0) {
    const b0 = res.bounces_sim[0];
    const ref0 = lu.bounce_path_world[0];
    const d0 = Math.hypot(b0.world[0] - ref0.x, b0.world[1] - ref0.y, b0.world[2] - ref0.z);
    if (d0 > 80) return 'early_geometry_or_bounce0_divergence';
    return 'secondary_bounce_divergence';
  }
  if (res.bounces_sim.length > 0 && lu.bounce_path_world.length === 0) return 'unexpected_wall_or_floor_hit_in_map3d';
  if (lu.technique === 'w_jump_throw' || lu.technique === 'run_jump_throw') return 'jump_or_run_velocity_timing_delta';
  return 'physics_or_angle_mismatch';
}

const INCOMPAT_SET = (() => {
  const s = new Set();
  try {
    const c = JSON.parse(fs.readFileSync(path.join(NADES_DIR, 'audit_conflicts_exact.json'), 'utf8'));
    (c.incompat_40_list || []).forEach(x => s.add(x.id));
    (c.far_7_instas || []).forEach(x => s.add(x.lineup_id || x.id));
  } catch (_) {}
  return s;
})();

function classifyResult(lu, res, floorDiff, pre) {
  const err3 = res.det_err_3d_u;
  const tac = res.tactical_coverage.verdict;
  const isTacOk = tac === 'effective' || tac === 'partial';
  const incompatFlag = INCOMPAT_SET.has(lu.id) || (Array.isArray(lu.compatibility_flags) && lu.compatibility_flags.includes('potentially_incompatible'));

  // Реконструированные движения (confirmed_inputs=false) никогда не получают physically_confirmed.
  // Частично пригодные (tac === 'partial') никогда не смешиваются с полностью эффективными.
  if (pre.confirmed_inputs && err3 <= 48 && tac === 'effective') return 'physically_confirmed';
  if (pre.confirmed_inputs && err3 <= 96 && tac === 'effective') return 'tactical_ok_small_delta';
  if (pre.confirmed_inputs && isTacOk) return 'partially_usable';
  if (!pre.confirmed_inputs && isTacOk) return 'reconstructed_usable';
  if (incompatFlag && err3 > 48) return 'map_version_incompat';
  if (!pre.confirmed_inputs && lu.mechanics.movement !== 'none') return 'insufficient_data';
  if (floorDiff != null && Math.abs(floorDiff) > 20) return 'coord_error';
  if (res.cause === 'target_blocked_by_geometry' || res.cause === 'early_geometry_or_bounce0_divergence' || res.cause === 'unexpected_wall_or_floor_hit_in_map3d') return 'geometry_error';
  if (res.cause === 'jump_or_run_velocity_timing_delta' || (pre.release_err_u != null && pre.release_err_u > 20)) return 'execution_error';
  if (res.cause === 'secondary_bounce_divergence' || res.cause === 'physics_or_angle_mismatch') return 'physics_error';
  return 'cause_unknown';
}

function verifyOne(luId) {
  const lu = LUS[luId];
  if (!lu) throw new Error('Unknown lineup id: ' + luId);
  const W = getWorld(lu.map);

  // Check m3Floors at setup position + fallback physical VPK surface trace (e.g. non-walkable roof ledges like Mirage T Roof)
  const fl = W.floors(lu.setup_sim_radar.x, lu.setup_sim_radar.y);
  let nearestFloorZ = null, floorDiff = null, floorSource = 'none';
  if (fl && fl.length) {
    nearestFloorZ = fl.reduce((a, b) => Math.abs(b - lu.setup_world_xyz.z) < Math.abs(a - lu.setup_world_xyz.z) ? b : a);
    floorDiff = +(lu.setup_world_xyz.z - nearestFloorZ).toFixed(2);
    floorSource = 'm3Floors';
  }
  if (floorDiff == null || Math.abs(floorDiff) > 20) {
    const sx = lu.setup_world_xyz.x, sy = lu.setup_world_xyz.y, sz = lu.setup_world_xyz.z;
    const hit = W.trace([sx, sy, sz + 4], [sx, sy, sz - 18], 1);
    if (hit && hit.n && hit.n[2] > 0.7) {
      const physZ = sz + 4 - 22 * hit.f;
      if (Math.abs(sz - physZ) <= 12) {
        nearestFloorZ = +physZ.toFixed(2);
        floorDiff = +(sz - physZ).toFixed(2);
        floorSource = 'm3NadeTrace_surface';
      }
    }
  }

  const pre = replayPreThrowMovement(lu, W);
  const simType = lu.sim_nade_type; // smoke | flash | he | molly | inc
  const strength = strengthVal(lu.mechanics.throw_strength);
  const destW = lu.destination_world_xyz || { x: 0, y: 0, z: 0 };

  // Базовый ("исходный") прогон до доработки: бросок прямо из setup_world_xyz без предразбега, spawn = P.SPAWN
  const rBase = NP.nadeThrow({
    type: simType,
    pos: [lu.setup_world_xyz.x, lu.setup_world_xyz.y, lu.setup_world_xyz.z],
    yaw: lu.aim_angles.yaw,
    pitch: lu.aim_angles.pitch,
    strength,
    duck: lu.mechanics.stance === 'crouching',
    vel: [0, 0, 0],
    jump: !!lu.mechanics.jump_throw,
    spawn: P.SPAWN,
  }, W.trace);
  const baseErr3d = Math.hypot(rBase.det[0] - destW.x, rBase.det[1] - destW.y, rBase.det[2] - destW.z);
  const baseErr2d = Math.hypot(rBase.det[0] - destW.x, rBase.det[1] - destW.y);

  // Основной прогон из точки выпуска (spawn=0 при физическом release, либо P.SPAWN при старте с пола)
  let r0 = NP.nadeThrow({
    type: simType,
    pos: pre.pos,
    yaw: lu.aim_angles.yaw,
    pitch: lu.aim_angles.pitch,
    strength,
    duck: pre.duck,
    vel: pre.vel,
    jump: pre.jump,
    spawn: pre.spawn != null ? pre.spawn : 0,
  }, W.trace, { path: true });

  const err3d = Math.hypot(r0.det[0] - destW.x, r0.det[1] - destW.y, r0.det[2] - destW.z);
  const err2d = Math.hypot(r0.det[0] - destW.x, r0.det[1] - destW.y);
  const dz = r0.det[2] - destW.z;
  const detRadar = W.toRadar(r0.det[0], r0.det[1]);
  const tac = evalTacticalCoverage(W, simType, r0.det, destW, err3d, err2d, dz);

  // Экспериментальный допуск позиционирования по чувствительности траектории (в юнитах CS2)
  let posTolU = 4;
  if (tac.verdict === 'effective') {
    const tolSteps = [4, 8, 12, 16, 24, 32];
    posTolU = 4;
    for (const off of tolSteps) {
      let okAll = true;
      for (const [dx, dy] of [[off, 0], [-off, 0], [0, off], [0, -off]]) {
        const rs = NP.nadeThrow({
          type: simType,
          pos: [pre.pos[0] + dx, pre.pos[1] + dy, pre.pos[2]],
          yaw: lu.aim_angles.yaw,
          pitch: lu.aim_angles.pitch,
          strength,
          duck: pre.duck,
          vel: pre.vel,
          jump: pre.jump,
          spawn: pre.spawn != null ? pre.spawn : 0,
        }, W.trace);
        const e3 = Math.hypot(rs.det[0] - destW.x, rs.det[1] - destW.y, rs.det[2] - destW.z);
        const e2 = Math.hypot(rs.det[0] - destW.x, rs.det[1] - destW.y);
        const evs = evalTacticalCoverage(W, simType, rs.det, destW, e3, e2, rs.det[2] - destW.z);
        if (evs.verdict !== 'effective') { okAll = false; break; }
      }
      if (okAll) posTolU = off;
      else break;
    }
  }

  const refAir = (lu.video_timing && lu.video_timing.video_markers && lu.video_timing.video_markers.detonationMs != null && lu.video_timing.video_markers.releaseMs != null)
    ? +((lu.video_timing.video_markers.detonationMs - lu.video_timing.video_markers.releaseMs) / 1000).toFixed(3)
    : (lu.stats_canonical && lu.stats_canonical.avg_air_time_s != null ? +lu.stats_canonical.avg_air_time_s.toFixed(3) : null);

  const bouncesSim = r0.bounces.map(b => {
    const rd = W.toRadar(b[0], b[1]);
    return {
      kind: b[3],
      world: [+b[0].toFixed(1), +b[1].toFixed(1), +b[2].toFixed(1)],
      sim_radar: [+rd[0].toFixed(1), +rd[1].toFixed(1)],
      t: +b[9].toFixed(3),
    };
  });

  // Check first bounce match against reference bounce_path_world
  let firstBounceErrU = null;
  if (bouncesSim.length > 0 && lu.bounce_path_world && lu.bounce_path_world.length > 0) {
    const b0 = bouncesSim[0].world, rb0 = lu.bounce_path_world[0];
    firstBounceErrU = +Math.hypot(b0[0] - rb0.x, b0[1] - rb0.y, b0[2] - rb0.z).toFixed(1);
  }

  const expectedTrajRadar = [];
  if (lu.release_sim_radar && lu.release_world_xyz) {
    expectedTrajRadar.push([lu.release_sim_radar.x, lu.release_sim_radar.y, +lu.release_world_xyz.z.toFixed(1)]);
  }
  (lu.bounce_path_sim || []).forEach((b, idx) => {
    const bw = (lu.bounce_path_world || [])[idx];
    if (bw) expectedTrajRadar.push([b.x, b.y, +bw.z.toFixed(1)]);
  });
  if (lu.destination_sim_radar && lu.destination_world_xyz) {
    expectedTrajRadar.push([lu.destination_sim_radar.x, lu.destination_sim_radar.y, +lu.destination_world_xyz.z.toFixed(1)]);
  }

  const confirmedData = {
    input_status: pre.confirmed_inputs ? 'confirmed' : 'incomplete_missing_video_holds',
    has_video_holds: !!(lu.video_timing && lu.video_timing.video_input),
    setup_world_xyz: lu.setup_world_xyz,
    release_world_xyz: lu.release_world_xyz || null,
    aim_angles: lu.aim_angles,
    mechanics: lu.mechanics,
    release_pos_world: pre.confirmed_inputs ? pre.pos.map(v => +v.toFixed(2)) : null,
    release_vel_world: pre.confirmed_inputs ? pre.vel.map(v => +v.toFixed(2)) : null,
  };
  const reconstructedData = pre.confirmed_inputs ? null : {
    warning: 'missing_video_holds_reconstructed_velocity',
    pos_source: 'release_world_xyz',
    vel_source: 'nominal_direction_setup_to_release',
    release_pos_world: pre.pos.map(v => +v.toFixed(2)),
    release_vel_world: pre.vel.map(v => +v.toFixed(2)),
  };

  const res = {
    id: lu.id,
    title: lu.origin_callout + ' -> ' + lu.destination_callout,
    map: lu.map,
    side: lu.side,
    grenade_type: lu.grenade_type,
    sim_nade_type: simType,
    technique: lu.technique,
    origin_callout: lu.origin_callout,
    destination_callout: lu.destination_callout,
    setup_world_xyz: [ +lu.setup_world_xyz.x.toFixed(1), +lu.setup_world_xyz.y.toFixed(1), +lu.setup_world_xyz.z.toFixed(1) ],
    actual_release_pos_world: pre.pos.map(v => +v.toFixed(1)),
    has_video_holds: !!(lu.video_timing && lu.video_timing.video_input),
    pre_mode: pre.mode,
    confirmed_inputs: pre.confirmed_inputs,
    confirmed_data: confirmedData,
    reconstructed_data: reconstructedData,
    release_err_u: pre.release_err_u,
    setup_z: +lu.setup_world_xyz.z.toFixed(2),
    nearest_m3_floor_z: nearestFloorZ,
    floor_z_diff_u: floorDiff,
    floor_source: floorSource,
    aim_angles: lu.aim_angles,
    strength,
    jump: pre.jump,
    jump_mech: !!(lu.mechanics && lu.mechanics.jump_throw),
    spawn_used: pre.spawn != null ? pre.spawn : 0,
    duck: pre.duck,
    pos_used: pre.pos.map(v => +v.toFixed(2)),
    vel_used: pre.vel.map(v => +v.toFixed(1)),
    pos_tol_u: posTolU,
    holds_used: (pre.holds_used || []).map(h => ({ k: h.key, s: h.startMs || 0, e: h.endMs })),
    expected_dest_world: [ +destW.x.toFixed(1), +destW.y.toFixed(1), +(destW.z || 0).toFixed(1) ],
    expected_dest_sim: [ lu.destination_sim_radar.x, lu.destination_sim_radar.y ],
    expected_trajectory_radar: expectedTrajRadar,
    sim_det_world: r0.det.map(v => +v.toFixed(1)),
    sim_det_radar: detRadar.map(v => +v.toFixed(1)),
    how: r0.how,
    baseline_det_err_3d_u: +baseErr3d.toFixed(1),
    baseline_det_err_sim_px: +(baseErr2d / 2.5).toFixed(1),
    det_err_3d_u: +err3d.toFixed(1),
    det_err_2d_u: +err2d.toFixed(1),
    det_err_sim_px: +(err2d / 2.5).toFixed(1),
    delta_err_3d_u: +(err3d - baseErr3d).toFixed(1),
    dz_u: +dz.toFixed(1),
    tactical_coverage: tac,
    status: err3d <= 48 ? 'pass' : (tac.verdict === 'effective' || tac.verdict === 'partial' ? 'tactical_ok' : 'divergent'),
    air_time_sim_s: +r0.t.toFixed(3),
    air_time_ref_s: refAir,
    air_time_err_s: refAir != null ? +(r0.t - refAir).toFixed(3) : null,
    ref_bounces_count: lu.bounce_path_world.length,
    sim_bounces_count: bouncesSim.length,
    first_bounce_err_u: firstBounceErrU,
    bounces_sim: bouncesSim,
    path_sample_sim: r0.path.filter((_, idx) => idx % 4 === 0 || idx === r0.path.length - 1).map(pt => {
      const rd = W.toRadar(pt[0], pt[1]);
      return [+rd[0].toFixed(1), +rd[1].toFixed(1), +pt[2].toFixed(1)];
    }),
  };
  res.cause = diagnose(lu, res, floorDiff, pre);
  res.category = classifyResult(lu, res, floorDiff, pre);
  return res;
}

function main() {
  const quiet = args.includes('--quiet');
  let ids = [];
  if (args.includes('--all')) {
    const mp = arg('--map');
    ids = Object.keys(LUS).filter(k => !mp || LUS[k].map === mp);
  } else if (arg('--id')) {
    ids = [arg('--id')];
  } else if (arg('--sample')) {
    const smp = JSON.parse(fs.readFileSync(path.resolve(ROOT, arg('--sample')), 'utf8'));
    ids = smp.items.map(x => x.id);
  } else {
    const mp = arg('--map');
    const lim = +(arg('--limit', 20));
    ids = Object.keys(LUS).filter(k => !mp || LUS[k].map === mp).slice(0, lim);
  }

  const results = ids.map(verifyOne);
  const outPath = arg('--out', path.join(NADES_DIR, 'physics_bench_results.json'));

  const causes = {};
  const tacCounts = {};
  const categories = {};
  const byMap = {};
  const byTech = {};
  results.forEach(r => {
    causes[r.cause] = (causes[r.cause] || 0) + 1;
    tacCounts[r.tactical_coverage.verdict] = (tacCounts[r.tactical_coverage.verdict] || 0) + 1;
    categories[r.category] = (categories[r.category] || 0) + 1;
    if (!byMap[r.map]) byMap[r.map] = { total: 0, within48: 0, within96: 0, tacOk: 0, categories: {}, errs: [] };
    const bm = byMap[r.map]; bm.total++; bm.errs.push(r.det_err_3d_u);
    if (r.det_err_3d_u <= 48) bm.within48++;
    if (r.det_err_3d_u <= 96) bm.within96++;
    if (r.tactical_coverage.verdict === 'effective' || r.tactical_coverage.verdict === 'partial') bm.tacOk++;
    bm.categories[r.category] = (bm.categories[r.category] || 0) + 1;

    if (!byTech[r.technique]) byTech[r.technique] = { total: 0, within48: 0, within96: 0, tacOk: 0, errs: [] };
    const bt = byTech[r.technique]; bt.total++; bt.errs.push(r.det_err_3d_u);
    if (r.det_err_3d_u <= 48) bt.within48++;
    if (r.det_err_3d_u <= 96) bt.within96++;
    if (r.tactical_coverage.verdict === 'effective' || r.tactical_coverage.verdict === 'partial') bt.tacOk++;
  });
  const baseErrs = results.map(r => r.baseline_det_err_3d_u).sort((a, b) => a - b);
  const errs = results.map(r => r.det_err_3d_u).sort((a, b) => a - b);
  const statErrs = results.filter(r => r.pre_mode.startsWith('stationary')).map(r => r.det_err_3d_u).sort((a, b) => a - b);
  const vidErrs = results.filter(r => r.pre_mode === 'video_holds_replayed').map(r => r.det_err_3d_u).sort((a, b) => a - b);
  const q = (arr, p) => arr.length ? arr[Math.floor(p * (arr.length - 1))] : null;
  for (const bm of Object.values(byMap)) { bm.errs.sort((a, b) => a - b); bm.p50_u = q(bm.errs, 0.5); bm.p75_u = q(bm.errs, 0.75); delete bm.errs; }
  for (const bt of Object.values(byTech)) { bt.errs.sort((a, b) => a - b); bt.p50_u = q(bt.errs, 0.5); bt.p75_u = q(bt.errs, 0.75); delete bt.errs; }

  const summary = {
    total: results.length,
    baseline_within_48u: results.filter(r => r.baseline_det_err_3d_u <= 48).length,
    baseline_p50_u: q(baseErrs, 0.5),
    within_48u: results.filter(r => r.det_err_3d_u <= 48).length,
    within_96u: results.filter(r => r.det_err_3d_u <= 96).length,
    within_150u: results.filter(r => r.det_err_3d_u <= 150).length,
    tactical_effective_count: tacCounts.effective || 0,
    tactical_partial_count: tacCounts.partial || 0,
    tactical_blocked_los_count: tacCounts.blocked_los || 0,
    tactical_miss_count: tacCounts.miss || 0,
    tactical_effective_or_partial: results.filter(r => r.tactical_coverage.verdict === 'effective' || r.tactical_coverage.verdict === 'partial').length,
    tactical_counts: tacCounts,
    categories,
    by_map: byMap,
    by_technique: byTech,
    stationary_count: statErrs.length,
    stationary_p50_u: q(statErrs, 0.5),
    stationary_within_48u: statErrs.filter(e => e <= 48).length,
    video_holds_count: vidErrs.length,
    video_holds_p50_u: q(vidErrs, 0.5),
    video_holds_within_48u: vidErrs.filter(e => e <= 48).length,
    all_p50_u: q(errs, 0.5),
    all_p75_u: q(errs, 0.75),
    all_p90_u: q(errs, 0.9),
    causes,
  };

  fs.writeFileSync(outPath, JSON.stringify({ summary, results }, null, 2));
  console.log('SUMMARY:', JSON.stringify(summary, null, 2));
  if (!quiet) {
    console.log('\nROWS:');
    for (const r of results) {
      console.log(
        `${r.map.padEnd(7)} ${r.side.padEnd(4)} ${r.grenade_type.padEnd(10)} ${r.technique.padEnd(17)} ` +
        `before=${String(r.baseline_det_err_3d_u).padStart(6)}u after=${String(r.det_err_3d_u).padStart(6)}u ` +
        `tac=${r.tactical_coverage.verdict.padEnd(11)} cat=${r.category.padEnd(23)} cause=${r.cause} | ${r.origin_callout} -> ${r.destination_callout}`
      );
    }
  }
}

main();
