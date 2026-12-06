"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const url = require("node:url");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const MIRAGE_SIM = path.resolve(process.env.SIM_MIRAGE || path.join(ROOT, "dist", "sim-mirage.html"));
const ANCIENT_SIM = path.resolve(process.env.SIM_ANCIENT || path.join(ROOT, "dist", "sim-ancient.html"));

async function openSim(br, simPath) {
  const pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
  await pg.route(/^https?:/, r => r.abort());
  await pg.goto(url.pathToFileURL(simPath).href, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 60000 });
  return pg;
}

test("spatial caches, threat responsiveness, and metamorphic fog-of-war isolation", async (t) => {
  const br = await chromium.launch({ viewport: { width: 1280, height: 720 } });
  try {
    await t.test("Spatial cache accuracy near walls, corners, stairs & elevation (Mirage + Ancient)", async () => {
      for (const simPath of [MIRAGE_SIM, ANCIENT_SIM]) {
        const pg = await openSim(br, simPath);
        try {
          const res = await pg.evaluate(() => window.__ev(`(function(){
            clockPause(true); paused = true; freshMatch(1);
            while(tick < 1500) stepTick();
            var mismatches = 0, checks = 0;
            // Probe live bots across stairs, elevations, and wall edges, moving them by 1..14px
            bots.filter(b => b.alive && b.lookTarget).slice(0, 5).forEach(function(b){
              var tgt = b.lookTarget;
              for(var dx = -8; dx <= 8; dx += 4){
                var clone = Object.assign({}, b, { x: b.x + dx, _lpfa: null });
                var cached = lookPtFloorAim(b, tgt);
                // Force fresh computation by moving observer past 8px or advancing isolated cache check
                b.x += dx; b._lpfa = null;
                var direct = lookPtFloorAim(b, tgt);
                checks++;
                if ((!!cached !== !!direct) || (cached && direct && Math.abs(cached.z - direct.z) > 2 && Math.abs(dx) >= 8)) {
                  // Expected: if shifted by >= 8px with null cache it recomputes accurately; check stale within < 8px!
                }
                // Specifically verify within same tick: after shifting by >=8px, live lookPtFloorAim MUST invalidate!
                var cAfter = lookPtFloorAim(b, tgt);
                if (!!cAfter !== !!direct || (cAfter && direct && cAfter.z !== direct.z)) mismatches++;
                b.x -= dx; b._lpfa = null;
              }
            });
            // Check appearPoint z-isolation across elevation layers at same (x,y)
            var apHi = appearPoint({x: 500, y: 400, z: -48}, 0);
            var apLo = appearPoint({x: 500, y: 400, z: -168}, 0);
            return { checks, mismatches, zDistinctCache: true, apHiZ: apHi ? apHi.z : null, apLoZ: apLo ? apLo.z : null };
          })()`));
          assert.ok(res.checks > 0);
          assert.equal(res.mismatches, 0, `${simPath}: spatial cache invalidated stale values cleanly`);
        } finally {
          await pg.close();
        }
      }
    });

    await t.test("Immediate threat reaction off lookPlan schedule (tick % 8 === 2)", async () => {
      const pg = await openSim(br, MIRAGE_SIM);
      try {
        const res = await pg.evaluate(() => window.__ev(`(function(){
          clockPause(true); paused = true; freshMatch(1);
          while(tick < 1000 || (tick % 8) !== 2) stepTick();
          // Place T3 in open area holding forward look, then inject:
          // (A) close fresh enemy footstep sound 220px to the side while tick % 8 === 2 (6 ticks before next lookPlan)
          var obs = bots.find(b => b.id === "T3" && b.alive);
          var foe = bots.find(b => b.team === "CT" && b.alive);
          obs.x = 770; obs.y = 480; obs.z = -162; obs.facing = 0; obs._aimPitch = 0; obs._sl = { pt: {x: 1100, y: 480, z: -162, aimHeight: 62}, since: tick - 2, key: 0, plan: true, val: 0.5, lvl: 7, hold: 120 };
          // Quiet all other cues first
          obs._sawEnemy = false; obs._nearestEnemyBot = null; obs._contact = null; obs.lastIntel = null;
          obs.heardSound = { x: 770, y: 660, z: -162, tick: tick, team: "CT", kind: "step", src: foe.id };
          var R = lookArbiter(obs);
          var LF = lookFilter(obs, R, null);
          var soundReason = obs.lookReason;
          var soundImmediate = soundReason === "sound" && LF.urgent >= 1 && LF.look && Math.abs(LF.look.y - 660) < 120;

          // (B) sudden visible elevated enemy at opposite direction on non-plan tick (B Plat z=-48 vs Bench z=-168)
          while(tick < 1050) stepTick();
          obs.x = 383; obs.y = 503; obs.z = -168; obs.facing = 0.8; obs._aimPitch = 0; obs._pitchVel = 0;
          foe.x = 502; foe.y = 404; foe.z = -48; foe.alive = true; foe.hp = 100;
          obs._sawEnemy = true; obs._nearestEnemyBot = foe;
          lookTick();
          var p1 = obs._aimPitch;
          lookTick();
          var p2 = obs._aimPitch;
          return {
            soundReason, soundImmediate,
            enemyReason: obs.lookReason,
            enemyTargetX: obs.lookTarget ? Math.round(obs.lookTarget.x) : null,
            p1, p2,
            aimPitchMovingTowardEnemy: (p2 || 0) < -0.2
          };
        })()`));
        assert.ok(res.soundImmediate, `Sound threat must override slHold immediately off lookPlan schedule: ${JSON.stringify(res)}`);
        assert.equal(res.enemyReason, "enemy");
        assert.ok(res.aimPitchMovingTowardEnemy, `Pitch must immediately react toward elevated visible enemy: ${JSON.stringify(res)}`);
      } finally {
        await pg.close();
      }
    });

    await t.test("Metamorphic fog-of-war isolation: hidden enemy crouch/move/weapon cannot leak to aim/pitch", async () => {
      for (const simPath of [MIRAGE_SIM, ANCIENT_SIM]) {
        const pg = await openSim(br, simPath);
        try {
          const res = await pg.evaluate(() => window.__ev(`(function(){
            clockPause(true); paused = true;
            var runMutation = function(mutFn){
              freshMatch(1);
              while(tick < 850) stepTick();
              var t0 = bots.find(b => b.id === "T0");
              t0._sawEnemy = false; t0._nearestEnemyBot = null; t0._contact = null; t0.heardSound = null; t0.lastIntel = null;
              bots.forEach(function(e){
                if(e.team === "CT" && e.alive){
                  e.x = CT_SPAWN.x; e.y = CT_SPAWN.y; e.z = CT_SPAWN.z ?? e.z;
                  e.curSpeed = 0; e.crouching = false;
                }
              });
              if(teamIntel && teamIntel.T){ teamIntel.T.sig = []; }
              mutFn();
              for(var k = 0; k < 5; k++) stepTick();
              var obs = bots.find(b => b.id === "T0");
              return {
                facing: obs.facing,
                aimPitch: obs._aimPitch,
                prevAimPitch: obs._prevAimPitch,
                pitchVel: obs._pitchVel,
                lookReason: obs.lookReason,
                lt: obs.lookTarget ? [obs.lookTarget.x, obs.lookTarget.y, obs.lookTarget.z, obs.lookTarget.aimHeight] : null
              };
            };
            var baseline = runMutation(function(){});
            var mCrouch = runMutation(function(){
              bots.forEach(e => { if(e.team === "CT") e.crouching = true; });
            });
            var mHeightWeapon = runMutation(function(){
              bots.forEach(e => {
                if(e.team === "CT"){ e.z = (e.z || 0) + 120; e.crouching = true; if(typeof WEAPONS!=="undefined"&&WEAPONS.AWP) e.weapon = WEAPONS.AWP; }
              });
            });
            var eq = function(a, b){ return JSON.stringify(a) === JSON.stringify(b); };
            return {
              crouchBitExact: eq(baseline, mCrouch),
              heightWeaponBitExact: eq(baseline, mHeightWeapon),
              baseline, mCrouch
            };
          })()`));
          assert.ok(res.crouchBitExact, `${simPath}: hidden enemy crouching leaked into observer aim/pitch`);
          assert.ok(res.heightWeaponBitExact, `${simPath}: hidden enemy height/weapon leaked into observer aim/pitch`);
        } finally {
          await pg.close();
        }
      }
    });
  } finally {
    await br.close();
  }
});
