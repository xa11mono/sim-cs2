'use strict';
require('../dmath/global.js');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const DB = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'nades_ai', 'database.normalized.json'), 'utf8'));
const RES = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'nades_ai', 'physics_bench_results.json'), 'utf8'));

const inspectIds = [
  // Outliers to inspect
  ...RES.results.filter(r => r.det_err_3d_u > 100 && r.pre_mode !== 'estimated_runup_no_holds').map(r => r.id),
];

for (const id of inspectIds) {
  const lu = DB.lineups[id];
  const r = RES.results.find(x => x.id === id);
  console.log('\n====================================');
  console.log(id, '|', lu.technique, '|', lu.origin_callout, '->', lu.destination_callout);
  console.log('setup_z:', lu.setup_world_xyz.z.toFixed(1), 'release_z:', lu.release_world_xyz?.z, 'm3_floor_z:', r.nearest_m3_floor_z);
  console.log('pre_mode:', r.pre_mode, 'vel_used:', r.vel_used, 'jump:', r.jump, 'duck:', r.duck, 'str:', r.strength);
  console.log('yaw/pitch:', lu.aim_angles, '| err3d:', r.det_err_3d_u, 'how:', r.how, 't:', r.air_time_sim_s, '/', r.air_time_ref_s);
  console.log('expected dest:', r.expected_dest_world, '| sim det:', r.sim_det_world);
  console.log('ref bounces:', lu.bounce_path_world.slice(0, 4).map(b => [Math.round(b.x), Math.round(b.y), Math.round(b.z)]));
  console.log('sim bounces:', r.bounces_sim.slice(0, 4).map(b => [b.kind, ...b.world.map(Math.round), '@'+b.t]));
  if (lu.video_timing) {
    console.log('markers:', lu.video_timing.video_markers);
    console.log('holds:', JSON.stringify((lu.video_timing.video_input || {}).holds));
  }
}
