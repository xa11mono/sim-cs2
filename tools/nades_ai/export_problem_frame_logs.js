'use strict';
/**
 * Формирует дедуплицированный реестр проблемных гранат (problem_lineups.json / .csv)
 * и подробные покадровые логи (64-tick) прыжка, выпуска и полёта (problem_frame_logs.json).
 */
require('../dmath/global.js');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const G = require(path.join(ROOT, 'engine', 'map', 'geometry3d.js'));
const NP = require(path.join(ROOT, 'engine', 'nades', 'flight.js'));
const P = NP.NADE_P;

const DB = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'nades_ai', 'database.normalized.json'), 'utf8'));
const BENCH = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'nades_ai', 'physics_bench_results.json'), 'utf8'));
const AUDIT = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'nades_ai', 'combo_insta_audit_after.json'), 'utf8'));

const worldCache = {};
function getWorld(mapName) {
  if (!worldCache[mapName]) {
    const J = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'maps', mapName, 'map3d.json'), 'utf8'));
    const M = G.m3Load(J, G.zInflate);
    worldCache[mapName] = { trace: (A, B, r) => G.m3NadeTrace(M, A, B, r) };
  }
  return worldCache[mapName];
}

function detectWallClip(setup, dx, dy, distXY, trace) {
  if (!trace || distXY < 1.5 || distXY >= 12) return null;
  const cx = Math.abs(dx) < 0.4 && Math.abs(dy) >= 1.5;
  const cy = Math.abs(dy) < 0.4 && Math.abs(dx) >= 1.5;
  const zRef = setup.z + 24;
  if (cx || cy) {
    const kx = cx ? [1, -1].some(sg => { const h = trace([setup.x, setup.y, zRef], [setup.x + sg * 16, setup.y, zRef], 16); return h && Math.abs(h.n[0]) > 0.7 && h.f * 16 <= 3; }) : false;
    const ky = cy ? [1, -1].some(sg => { const h = trace([setup.x, setup.y, zRef], [setup.x, setup.y + sg * 16, zRef], 16); return h && Math.abs(h.n[1]) > 0.7 && h.f * 16 <= 3; }) : false;
    return (kx || ky) ? { x: kx, y: ky } : null;
  }
  const ux = dx / distXY, uy = dy / distXY, px = -uy, py = ux;
  for (const sg of [1, -1]) {
    const h = trace([setup.x, setup.y, zRef], [setup.x + sg * px * 16, setup.y + sg * py * 16, zRef], 16);
    if (h && Math.abs(h.n[2]) < 0.3 && h.f * 16 <= 3) return { nx: h.n[0], ny: h.n[1] };
  }
  return null;
}

function buildJumpFrames(lu, r) {
  const setup = lu.setup_world_xyz || { x: 0, y: 0, z: 0 };
  const rel = lu.release_world_xyz || setup;
  const vt = lu.video_timing || {};
  const vm = vt.video_markers || {};
  const holds = (vt.video_input && Array.isArray(vt.video_input.holds)) ? vt.video_input.holds : [];
  const frames = [];
  if (!holds.length || vm.releaseMs == null) {
    const dh = +((rel.z - setup.z).toFixed(2));
    return {
      source: r.pre_mode,
      t_win_start_ms: null,
      t_release_ms: vm.releaseMs != null ? vm.releaseMs : null,
      frames: [{ tick: 0, t_ms: 0, keys: [], dh_u: dh, vx: r.vel_used[0], vy: r.vel_used[1], vz: r.vel_used[2], airborne: !!lu.mechanics.jump_throw }]
    };
  }
  const W = getWorld(lu.map);
  const tRel = vm.releaseMs;
  const m1Cands = holds.filter(h => (h.key === 'mouse1' || h.key === 'mouse2') && (h.startMs || 0) <= tRel && (h.endMs == null || h.endMs <= tRel + 32));
  const m1 = m1Cands.filter(h => h.endMs != null && h.endMs <= tRel - 32 && (h.endMs - (h.startMs || 0)) >= 120).sort((a, b) => b.endMs - a.endMs)[0]
    || m1Cands.sort((a, b) => (b.endMs || 0) - (a.endMs || 0))[0] || null;
  const tBtnRel = (m1 && m1.endMs != null) ? m1.endMs : (tRel - Math.round(P.SPAWN * 1000 / P.TICK));
  const dx0 = rel.x - setup.x, dy0 = rel.y - setup.y, distXY = Math.hypot(dx0, dy0);
  const tWinStart = (vm.aimPauseEndMs != null && vm.aimPauseEndMs < tRel) ? vm.aimPauseEndMs : Math.max(0, tBtnRel - (distXY < 60 ? 550 : 950));
  const clipAxes = detectWallClip(setup, dx0, dy0, distXY, W.trace);
  let simHolds = holds;
  const hasSpaceHold = holds.some(h => h.key === 'space' && (h.startMs || 0) <= tRel && (h.endMs == null || h.endMs >= tWinStart));
  if (!hasSpaceHold && lu.mechanics.jump_throw && rel.z != null && (rel.z - setup.z) > 18 && (rel.z - setup.z) <= 57) {
    const dh0 = rel.z - setup.z;
    const tInferS = (P.JUMP_V - Math.sqrt(Math.max(0, P.JUMP_V * P.JUMP_V - 1600 * dh0))) / 800;
    simHolds = holds.concat([{ key: 'space', startMs: Math.round(tRel - tInferS * 1000), endMs: tRel, inferred: true }]);
  }
  const dt = 1 / P.TICK, dtMs = 1000 / P.TICK, yawRad = lu.aim_angles.yaw * Math.PI / 180;
  const isWalk = lu.mechanics.movement === 'walk' && lu.technique !== 'w_throw' && !(distXY > 12 && lu.technique === 'w_jump_throw');
  const releaseShift = lu.technique === 'walk_jump_throw' || lu.technique === 'walk_throw';
  const hasShiftHold = releaseShift && simHolds.some(h => h.key === 'shift' && (h.endMs == null || h.endMs >= tWinStart) && (h.startMs || 0) <= tRel);
  let vx = 0, vy = 0, vz = 0, airborne = false, dx = 0, dy = 0, dh = 0, tick = 0;
  for (let t = tWinStart; t < tRel; t += dtMs) {
    const tm = t + dtMs * 0.5;
    const keys = simHolds.filter(h => (h.startMs || 0) <= tm && (h.endMs == null || h.endMs >= tm)).map(h => h.key);
    const kset = new Set(keys);
    if (kset.has('space') && !airborne) { airborne = true; vz = P.JUMP_V; }
    if (!airborne) {
      const sp = Math.hypot(vx, vy);
      if (sp > 0.1) { const nsp = Math.max(0, sp - (sp < 80 ? 80 : sp) * 5.2 * dt); vx *= nsp / sp; vy *= nsp / sp; }
      else { vx = 0; vy = 0; }
    }
    let fwd = (kset.has('w') ? 1 : 0) - (kset.has('s') ? 1 : 0);
    let side = (kset.has('d') ? 1 : 0) - (kset.has('a') ? 1 : 0);
    const len = Math.hypot(fwd, side);
    if (len > 0) {
      fwd /= len; side /= len;
      const spd = kset.has('ctrl') ? 85 : (kset.has('shift') || (!hasShiftHold && isWalk)) ? 130 : 245;
      const wishSpd = airborne ? Math.min(spd, 30) : spd;
      const accel = airborne ? 12 : (kset.has('ctrl') ? 5.5 : 5.5 * (245 / 250));
      const dirX = fwd * Math.cos(yawRad) + side * Math.sin(yawRad);
      const dirY = fwd * Math.sin(yawRad) - side * Math.cos(yawRad);
      const addSpd = wishSpd - (vx * dirX + vy * dirY);
      if (addSpd > 0) { const acc = Math.min(addSpd, accel * spd * dt); vx += acc * dirX; vy += acc * dirY; }
      if (!airborne) { const sp = Math.hypot(vx, vy); if (sp > spd) { vx *= spd / sp; vy *= spd / sp; } }
      if (clipAxes) {
        if (clipAxes.nx != null) { const d = vx * clipAxes.nx + vy * clipAxes.ny; if (d < 0) { vx -= d * clipAxes.nx; vy -= d * clipAxes.ny; } }
        else { if (clipAxes.x) vx = 0; if (clipAxes.y) vy = 0; }
      }
      dx += vx * dt; dy += vy * dt;
    }
    if (airborne) { dh += vz * dt; vz -= 800 * dt; if (dh < 0) { dh = 0; vz = 0; } }
    frames.push({
      tick: tick++,
      t_ms: +t.toFixed(1),
      dt_to_rel_ms: +(t - tRel).toFixed(1),
      keys,
      dx_u: +dx.toFixed(2),
      dy_u: +dy.toFixed(2),
      dh_u: +dh.toFixed(2),
      vx: +vx.toFixed(2),
      vy: +vy.toFixed(2),
      vz: +vz.toFixed(2),
      airborne
    });
  }
  return { source: r.pre_mode, t_win_start_ms: tWinStart, t_btn_rel_ms: tBtnRel, t_release_ms: tRel, clip_axes: clipAxes, frames };
}

function buildFlightLog(lu, r) {
  const W = getWorld(lu.map);
  const pos = r.actual_release_pos_world;
  const yaw = lu.aim_angles.yaw, pitch = lu.aim_angles.pitch;
  const fly = NP.nadeThrow({
    type: lu.sim_nade_type,
    pos: [pos[0], pos[1], pos[2]],
    yaw, pitch,
    strength: r.strength,
    duck: !!r.duck,
    vel: r.vel_used,
    jump: !!r.jump,
    spawn: r.jump ? P.SPAWN : 0,
  }, W.trace, { path: true });

  const bpExp = lu.bounce_path_world || [];
  let firstDiv = null;
  for (let i = 0; i < Math.max(fly.bounces.length, bpExp.length); i++) {
    const sb = fly.bounces[i], eb = bpExp[i];
    if (sb && eb) {
      const dist = +Math.hypot(sb[0] - eb.x, sb[1] - eb.y, sb[2] - eb.z).toFixed(1);
      if (dist > 25) {
        firstDiv = { stage: `bounce_${i}`, sim_t_s: +sb[9].toFixed(3), sim_xyz: [+sb[0].toFixed(1), +sb[1].toFixed(1), +sb[2].toFixed(1)], exp_xyz: [+eb.x.toFixed(1), +eb.y.toFixed(1), +eb.z.toFixed(1)], err_u: dist, kind: sb[3], normal: [+sb[4].toFixed(2), +sb[5].toFixed(2), +sb[6].toFixed(2)] };
        break;
      }
    } else if (sb || eb) {
      firstDiv = { stage: sb ? `extra_sim_bounce_${i}` : `missing_sim_bounce_${i}`, sim_t_s: sb ? +sb[9].toFixed(3) : null, sim_xyz: sb ? [+sb[0].toFixed(1), +sb[1].toFixed(1), +sb[2].toFixed(1)] : null, exp_xyz: eb ? [+eb.x.toFixed(1), +eb.y.toFixed(1), +eb.z.toFixed(1)] : null };
      break;
    }
  }
  if (!firstDiv) {
    firstDiv = { stage: 'flight_or_detonation', sim_t_s: +fly.t.toFixed(3), sim_xyz: fly.det.map(v => +v.toFixed(1)), exp_xyz: [lu.destination_world_xyz.x, lu.destination_world_xyz.y, lu.destination_world_xyz.z], err_u: r.det_err_3d_u };
  }

  return {
    release_state: {
      pos: pos,
      vel_player: r.vel_used,
      duck: !!r.duck,
      jump_bind: !!r.jump,
      spawn_ticks: r.jump ? P.SPAWN : 0,
      p0_nade: fly.p0.map(v => +v.toFixed(2)),
      v0_nade: fly.v0.map(v => +v.toFixed(2)),
      aim_angles: lu.aim_angles,
      strength: r.strength
    },
    det_sim: fly.det.map(v => +v.toFixed(1)),
    det_how: fly.how,
    t_sim_s: +fly.t.toFixed(3),
    first_divergence: firstDiv,
    bounces_sim: fly.bounces.map(b => ({ t_s: +b[9].toFixed(3), kind: b[3], xyz: [+b[0].toFixed(1), +b[1].toFixed(1), +b[2].toFixed(1)], normal: [+b[4].toFixed(2), +b[5].toFixed(2), +b[6].toFixed(2)], v_in: +b[7].toFixed(1), v_out: +b[8].toFixed(1) })),
    bounces_exp: bpExp.map(b => ({ x: +b.x.toFixed(1), y: +b.y.toFixed(1), z: +b.z.toFixed(1) })),
    // Compact tick-by-tick flight trajectory: [tick, t_s, x, y, z] (full 64-tick resolution for problematic nades)
    flight_frames: (fly.path || []).map((pt, idx) => [idx, +(idx / P.TICK).toFixed(3), +pt[0].toFixed(2), +pt[1].toFixed(2), +pt[2].toFixed(2)])
  };
}

// Индексы для флагов комбо и инст
const combosByLineup = {};
for (const c of Object.values(DB.combos || {})) {
  for (const s of (c.slots || [])) (combosByLineup[s.lineup_id] = combosByLineup[s.lineup_id] || []).push(c.id);
}
const instasByLineup = {};
for (const ins of Object.values(DB.instas || {})) {
  (instasByLineup[ins.lineup_id] = instasByLineup[ins.lineup_id] || []).push(ins.id);
}
const probInstas = new Set(((AUDIT.instas && AUDIT.instas.problem_list) || []).map(x => x.id));

const problemItems = [];
const overlapCounts = {
  err_gt_48u: 0,
  tactical_partial: 0,
  tactical_miss: 0,
  tactical_blocked_los: 0,
  moving_no_holds: 0,
  reconstructed_inputs: 0,
  problem_insta: 0,
  insta_err_gt_48u: 0,
};
const byMap = { ancient: 0, mirage: 0 };
const byCause = {};

const frameLogs = [];
for (const r of BENCH.results) {
  const lu = DB.lineups[r.id];
  const flags = [];
  if (r.det_err_3d_u > 48) { flags.push('err_gt_48u'); overlapCounts.err_gt_48u++; }
  if (r.tactical_coverage.verdict === 'partial') { flags.push('tactical_partial'); overlapCounts.tactical_partial++; }
  if (r.tactical_coverage.verdict === 'miss') { flags.push('tactical_miss'); overlapCounts.tactical_miss++; }
  if (r.tactical_coverage.verdict === 'blocked_los') { flags.push('tactical_blocked_los'); overlapCounts.tactical_blocked_los++; }
  if (lu.mechanics.movement !== 'none' && !r.has_video_holds) { flags.push('moving_no_holds'); overlapCounts.moving_no_holds++; }
  if (!r.confirmed_inputs) { flags.push('reconstructed_inputs'); overlapCounts.reconstructed_inputs++; }
  const iids = instasByLineup[r.id] || [];
  if (iids.some(iid => probInstas.has(iid))) { flags.push('problem_insta'); overlapCounts.problem_insta++; }
  if (iids.length && r.det_err_3d_u > 48) { flags.push('insta_err_gt_48u'); overlapCounts.insta_err_gt_48u++; }
  if (!flags.length) continue;

  byMap[r.map] = (byMap[r.map] || 0) + 1;
  byCause[r.cause] = (byCause[r.cause] || 0) + 1;

  const comboCount = (combosByLineup[r.id] || []).length;
  const instaCount = iids.length;
  const url = lu.source_url || (lu.canonical_path ? 'https://nades.ai' + lu.canonical_path : '');
  const needFix = !r.confirmed_inputs ? 'reimport_missing_holds'
    : (r.tactical_coverage.verdict === 'effective' || r.tactical_coverage.verdict === 'partial') ? 'none_needed_if_tactically_usable'
    : 'physics_or_geometry_audit';

  problemItems.push({
    id: r.id,
    provider_id: lu.provider_id,
    url,
    map: r.map,
    side: r.side,
    grenade_type: r.grenade_type,
    sim_nade_type: r.sim_nade_type,
    title: lu.origin_callout + ' -> ' + lu.destination_callout,
    technique: r.technique,
    mechanics: lu.mechanics,
    det_err_3d_u: r.det_err_3d_u,
    first_bounce_err_u: r.first_bounce_err_u,
    tactical_verdict: r.tactical_coverage.verdict,
    category: r.category,
    has_holds: r.has_video_holds,
    confirmed_inputs: r.confirmed_inputs,
    combo_count: comboCount,
    insta_count: instaCount,
    problem_flags: flags,
    confirmed_cause: r.cause,
    needed_data_or_fix: needFix,
  });

  // Экспортируем полные покадровые логи прыжка, выпуска и полёта для всех записей с ошибкой > 48u или тактическим сбоем
  if (r.det_err_3d_u > 48 || r.tactical_coverage.verdict === 'miss' || r.tactical_coverage.verdict === 'blocked_los') {
    const jumpLog = buildJumpFrames(lu, r);
    const flightLog = buildFlightLog(lu, r);
    frameLogs.push({
      id: r.id,
      url,
      map: r.map,
      side: r.side,
      grenade_type: r.sim_nade_type,
      technique: r.technique,
      mechanics: lu.mechanics,
      setup_world_xyz: lu.setup_world_xyz,
      release_world_xyz: lu.release_world_xyz,
      destination_world_xyz: lu.destination_world_xyz,
      det_err_3d_u: r.det_err_3d_u,
      first_bounce_err_u: r.first_bounce_err_u,
      tactical_verdict: r.tactical_coverage.verdict,
      confirmed_cause: r.cause,
      jump_log: jumpLog,
      flight_log: flightLog,
    });
  }
}

const outProblems = {
  generated_at: new Date().toISOString(),
  stage: 'final_physics_and_kinematics_closure',
  total_lineups: BENCH.results.length,
  unique_problem_count: problemItems.length,
  by_map: byMap,
  category_overlap_counts: overlapCounts,
  by_confirmed_cause: byCause,
  items: problemItems,
};
fs.writeFileSync(path.join(ROOT, 'data', 'nades_ai', 'problem_lineups.json'), JSON.stringify(outProblems, null, 2));

const escCsv = v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
const csvLines = ['id,provider_id,url,map,side,grenade_type,technique,det_err_3d_u,first_bounce_err_u,tactical_verdict,has_holds,confirmed_inputs,combo_count,insta_count,problem_flags,confirmed_cause,needed_data_or_fix'];
for (const it of problemItems) {
  csvLines.push([
    it.id, it.provider_id, it.url, it.map, it.side, it.grenade_type, it.technique,
    it.det_err_3d_u, it.first_bounce_err_u == null ? '' : it.first_bounce_err_u, it.tactical_verdict,
    it.has_holds, it.confirmed_inputs, it.combo_count, it.insta_count,
    it.problem_flags.join('|'), it.confirmed_cause, it.needed_data_or_fix
  ].map(escCsv).join(','));
}
fs.writeFileSync(path.join(ROOT, 'data', 'nades_ai', 'problem_lineups.csv'), csvLines.join('\n') + '\n');

const outFrames = {
  generated_at: new Date().toISOString(),
  total_logged_nades: frameLogs.length,
  tick_rate: P.TICK,
  flight_frame_columns: ['tick', 't_s', 'x', 'y', 'z'],
  items: frameLogs,
};
fs.writeFileSync(path.join(ROOT, 'data', 'nades_ai', 'problem_frame_logs.json'), JSON.stringify(outFrames));

console.log('Exported problem_lineups:', problemItems.length, 'byMap:', byMap, 'overlaps:', overlapCounts);
console.log('Exported problem_frame_logs:', frameLogs.length, 'bytes:', fs.statSync(path.join(ROOT, 'data', 'nades_ai', 'problem_frame_logs.json')).size);
