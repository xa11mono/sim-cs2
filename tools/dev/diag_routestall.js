#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { createIsoCore } = require("./anomaly_detector.js");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "rebuild", "v654-audit", "DIAG_ROUTESTALL64_BLOCK6.json");

const MATCHES = [
  ["mirage", 120, 36000],
  ["mirage", 77, 12000],
  ["mirage", 19, 12000],
  ["mirage", 42, 12000],
  ["ancient", 120, 12000],
  ["ancient", 77, 12000],
  ["ancient", 42, 12000]
];

function classifyEpisode(ep) {
  if (ep.roundState === "freeze") return "freeze_time_wait";
  if (ep.nadeTaskWhy || /^lineup|^stage[AB]:lu/.test(ep.postTag || "")) return "nade_lineup_or_wait";
  if (ep.planting || ep.defusing) return "plant_or_defuse";
  if (ep.sawEnemy || /^contact:/.test(ep.postTag || "")) return "combat_or_contact_wait";
  if (/^stage[AB]/.test(ep.postTag || "")) return "execute_staging_wait";
  if (ep.nearAllyCount >= 1 && ep.distToWp0 <= 180) return "ally_bodyblock_or_queue";
  if (ep.inSmoke || ep.inFire) return "smoke_or_fire_block";
  if (ep.climb) return "climb_or_ladder_stall";
  if (ep.wp0 && ep.z != null && ep.wp0[2] != null && Math.abs(ep.wp0[2] - ep.z) > 24) return "vertical_level_stall";
  return "nav_geometry_or_stuck";
}

const allEpisodes = [];
const byMap = { mirage: 0, ancient: 0 };
const bySeed = {};
const byCause = {};
const byPostTag = {};
const byZone = {};
const reg13a = { el: 0, pass: 0, fail: 0, samples: [] };
let rawRegCount = 0;

for (const [mapName, seed, mTicks] of MATCHES) {
  const ev = createIsoCore(mapName);
  const res = JSON.parse(ev(`(function(){
    SIM_SHOW = false;
    freshMatch(${seed});
    var stallAnc = {}, openEp = {}, episodes = [], rawHits = 0;
    var r13a = { el: 0, pass: 0, fail: 0, samples: [] };
    for (var i = 0; i < ${mTicks}; i++) {
      stepTick();
      for (var bi = 0; bi < bots.length; bi++) {
        var b = bots[bi];
        if (!b.alive) {
          if (openEp[b.id]) {
            openEp[b.id].endTick = tick;
            openEp[b.id].durationTicks = tick - openEp[b.id].startTick;
            openEp[b.id].endedBy = "death_or_end";
            if (openEp[b.id].durationTicks >= 64) episodes.push(openEp[b.id]);
            delete openEp[b.id];
          }
          delete stallAnc[b.id];
          continue;
        }
        var cond = !b.atPost && b.path && b.path.length && b.pathIdx < b.path.length && !b.holding;
        if (cond) {
          var sa = stallAnc[b.id] || (stallAnc[b.id] = { x: b.x, y: b.y, t: tick });
          if (DM.hypot(b.x - sa.x, b.y - sa.y) >= 12) {
            if (openEp[b.id]) {
              openEp[b.id].endTick = tick;
              openEp[b.id].durationTicks = tick - openEp[b.id].startTick;
              openEp[b.id].endedBy = "moved";
              if (openEp[b.id].durationTicks >= 64) episodes.push(openEp[b.id]);
              delete openEp[b.id];
            }
            stallAnc[b.id] = { x: b.x, y: b.y, t: tick };
          } else if (tick - sa.t === 64) {
            rawHits++;
            var wp0 = b.path[b.pathIdx];
            var alliesNear = 0;
            for (var aj = 0; aj < bots.length; aj++) {
              var ob = bots[aj];
              if (ob !== b && ob.alive && ob.team === b.team && DM.hypot(ob.x - b.x, ob.y - b.y) < 60) alliesNear++;
            }
            var inSmk = typeof smokes !== "undefined" && smokes.some(function(s){ return DM.hypot(s.x - b.x, s.y - b.y) < smokeRadiusNow(s); });
            var inFr = typeof fires !== "undefined" && fires.some(function(f){ return DM.hypot(f.x - b.x, f.y - b.y) < (f.r || 90); });
            openEp[b.id] = {
              map: ${JSON.stringify(mapName)},
              seed: ${seed},
              round: roundNum,
              roundState: roundState,
              bot: b.id,
              team: b.team,
              startTick: sa.t,
              stall64Tick: tick,
              endTick: tick,
              durationTicks: 64,
              x: Math.round(b.x),
              y: Math.round(b.y),
              z: Math.round(b.z || 0),
              zone: typeof calloutName === "function" ? calloutName(b.x, b.y) : null,
              postTag: b.post && b.post.tag ? String(b.post.tag) : null,
              pathLen: b.path.length,
              pathIdx: b.pathIdx,
              wp0: wp0 ? [Math.round(wp0[0]), Math.round(wp0[1]), wp0[2] != null ? Math.round(wp0[2]) : null] : null,
              distToWp0: wp0 ? Math.round(DM.hypot(wp0[0] - b.x, wp0[1] - b.y)) : null,
              nadeTaskWhy: b.nadeTask ? (b.nadeTask.why || b.nadeTask.source || "active") : null,
              climb: !!b._climb,
              curSpeed: Math.round(b.curSpeed || 0),
              stuckTicks: b.stuckTicks || 0,
              nearAllyCount: alliesNear,
              sawEnemy: !!b._sawEnemy,
              inSmoke: inSmk,
              inFire: inFr,
              planting: !!b.planting,
              defusing: !!b.defusing
            };
          }
        } else {
          if (openEp[b.id]) {
            openEp[b.id].endTick = tick;
            openEp[b.id].durationTicks = tick - openEp[b.id].startTick;
            openEp[b.id].endedBy = b.atPost ? "atPost" : b.holding ? "holding" : "pathCleared";
            if (openEp[b.id].durationTicks >= 64) episodes.push(openEp[b.id]);
            delete openEp[b.id];
          }
          stallAnc[b.id] = { x: b.x, y: b.y, t: tick };
        }

        if ((tick & 3) === 0) {
          var zb = bzOf(b.x, b.y);
          if (zb >= 0 && !b._sawEnemy && LAST_CLEAR && LAST_CLEAR[b.team] && LAST_CLEAR[b.team][zb] === tick) {
            r13a.el++;
            if (REACH[b.team] && REACH[b.team][zb] > tick) r13a.pass++;
            else {
              r13a.fail++;
              if (r13a.samples.length < 5) r13a.samples.push({ map: ${JSON.stringify(mapName)}, seed: ${seed}, tick: tick, bot: b.id, zb: zb, reach: REACH[b.team] ? REACH[b.team][zb] : null });
            }
          }
        }
      }
    }
    for (var ok in openEp) {
      openEp[ok].endTick = tick;
      openEp[ok].durationTicks = tick - openEp[ok].startTick;
      openEp[ok].endedBy = "match_end";
      if (openEp[ok].durationTicks >= 64) episodes.push(openEp[ok]);
    }
    return JSON.stringify({ rawHits: rawHits, episodes: episodes, r13a: r13a });
  })()`));

  rawRegCount += res.rawHits;
  reg13a.el += res.r13a.el;
  reg13a.pass += res.r13a.pass;
  reg13a.fail += res.r13a.fail;
  reg13a.samples.push(...res.r13a.samples);

  for (const ep of res.episodes) {
    ep.cause = classifyEpisode(ep);
    allEpisodes.push(ep);
    byMap[ep.map] = (byMap[ep.map] || 0) + 1;
    const sk = `${ep.map}#${ep.seed}`;
    bySeed[sk] = (bySeed[sk] || 0) + 1;
    byCause[ep.cause] = (byCause[ep.cause] || 0) + 1;
    const pt = ep.postTag || "<null>";
    byPostTag[pt] = (byPostTag[pt] || 0) + 1;
    const zn = `${ep.map}:${ep.zone || "?"}`;
    byZone[zn] = (byZone[zn] || 0) + 1;
  }
}

const durations = allEpisodes.map(e => e.durationTicks).sort((a, b) => a - b);
const avgDur = durations.length ? +(durations.reduce((s, v) => s + v, 0) / durations.length).toFixed(1) : 0;
const maxDur = durations.length ? durations[durations.length - 1] : 0;
const p95Dur = durations.length ? durations[Math.min(durations.length - 1, Math.floor((durations.length - 1) * 0.95))] : 0;

const topMapCount = (obj, lim = 12) => Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, lim).map(([k, v]) => ({ key: k, count: v }));

const report = {
  schema: "v654-diag-routestall64-v1",
  generatedAt: new Date().toISOString(),
  rawRouteStall64Hits: rawRegCount,
  uniqueEpisodes: allEpisodes.length,
  durationTicksStats: { avg: avgDur, p95: p95Dur, max: maxDur },
  byMap,
  bySeed,
  byCause: topMapCount(byCause, 20),
  topPostTags: topMapCount(byPostTag, 15),
  topZones: topMapCount(byZone, 15),
  reg13aNaturalCheck: reg13a,
  episodes: allEpisodes
};

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n", "utf8");
console.log(JSON.stringify({
  out: path.relative(ROOT, OUT),
  rawRouteStall64Hits: rawRegCount,
  uniqueEpisodes: allEpisodes.length,
  durationTicksStats: report.durationTicksStats,
  byMap,
  bySeed,
  byCause: report.byCause,
  topPostTags: report.topPostTags,
  topZones: report.topZones,
  reg13aNaturalCheck: reg13a
}, null, 2));
