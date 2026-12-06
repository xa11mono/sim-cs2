"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const url = require("node:url");
const zlib = require("node:zlib");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "..", "..");
const MIRAGE_SIM = path.resolve(process.env.SIM_MIRAGE || path.join(ROOT, "dist", "sim-mirage.html"));
const ANCIENT_SIM = path.resolve(process.env.SIM_ANCIENT || path.join(ROOT, "dist", "sim-ancient.html"));
const SNAPS = path.join(ROOT, "tools", "marks", "snaps");

function readGz(name) {
  return zlib.gunzipSync(fs.readFileSync(path.join(SNAPS, name))).toString("utf8");
}

async function openSim(br, simPath) {
  const pg = await br.newPage({ viewport: { width: 1280, height: 720 } });
  await pg.route(/^https?:/, r => r.abort());
  await pg.goto(url.pathToFileURL(simPath).href, { waitUntil: "domcontentloaded" });
  await pg.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 60000 });
  return pg;
}

function runGeneralAuditFn(maxTicks, matches = [1, 3, 5]) {
  return `(function(){
    clockPause(true); paused = true;
    var origSh = tryShoot;
    var shots = [], active = 0, nullLt = 0, missingZ = 0, headCnt = 0, chestCnt = 0;
    var elevN = 0, elevPitchSum = 0, elevZero = 0, stairsN = 0, stairsMissingZ = 0;
    var movingN = 0, movingPre = 0;
    tryShoot = function(sh, tgt, dist, ...rest){
      var prev = sh.lastShotTick;
      var r = origSh(sh, tgt, dist, ...rest);
      if (sh.lastShotTick === tick && prev !== tick && tgt && tgt.z != null && sh.z != null) {
        var fz0 = visFloorAt(sh.x, sh.y, sh.z), fz1 = visFloorAt(tgt.x, tgt.y, tgt.z);
        var ez = fz0 + (sh.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
        var hz = fz1 + (tgt.crouching ? VIS_EYE.crouch : VIS_EYE.stand - 2);
        var wantP = -Math.atan2((hz - ez) / PX_UNITS, Math.max(8, dist)) * 180 / Math.PI;
        if (sh._aimPitch != null) shots.push(Math.abs(sh._aimPitch - wantP));
      }
      return r;
    };
    var ms = ${JSON.stringify(matches)};
    for (var mi = 0; mi < ms.length; mi++) {
      freshMatch(ms[mi]);
      for (var i = 0; i < ${maxTicks}; i++) {
        stepTick();
        for (var bi = 0; bi < bots.length; bi++) {
          var b = bots[bi]; if (!b.alive) continue;
          active++;
          var lt = b.lookTarget;
          var mv = typeof lookMoving === "function" ? lookMoving(b) : b.curSpeed > 40;
          if (!lt) nullLt++;
          else {
            if (lt.z == null) missingZ++;
            if (b.lookReason !== "contact") {
              if ((lt.aimHeight || 0) >= 60) headCnt++; else chestCnt++;
            }
            var d2 = Math.hypot(lt.x - b.x, lt.y - b.y);
            if (lt.z != null && Math.abs(lt.z - b.z) >= 40 && d2 > 40 && d2 < 450) {
              elevN++;
              var ap = Math.abs(b._aimPitch || 0);
              elevPitchSum += ap;
              if (ap < 1.5) elevZero++;
            }
          }
          if (b.onStairs) {
            stairsN++;
            if (!lt || lt.z == null) stairsMissingZ++;
          }
          if (mv) {
            movingN++;
            if (b.lookReason === "corner" || b.lookReason === "look") movingPre++;
          }
        }
      }
    }
    return {
      active: active, nullLt: nullLt, missingZ: missingZ,
      headPct: +(100 * headCnt / Math.max(1, headCnt + chestCnt)).toFixed(2),
      elevN: elevN,
      elevMeanPitch: +(elevPitchSum / Math.max(1, elevN)).toFixed(2),
      elevZeroPct: +(100 * elevZero / Math.max(1, elevN)).toFixed(2),
      stairsN: stairsN, stairsMissingZ: stairsMissingZ,
      movingPrePct: +(100 * movingPre / Math.max(1, movingN)).toFixed(2),
      shotsN: shots.length,
      shotMeanErr: +(shots.reduce((a,c)=>a+c,0) / Math.max(1, shots.length)).toFixed(2)
    };
  })()`;
}

test("tactical aim and vertical placement regression suite", async (t) => {
  const br = await chromium.launch({ viewport: { width: 1280, height: 720 } });
  try {
    await t.test("M2 Mirage MAGIXX t=10354: aims down to 3D head height on Van, not 0 deg canopy", async () => {
      const pg = await openSim(br, MIRAGE_SIM);
      try {
        await pg.evaluate(s => window.__ev("clockPause(true); paused=true; mkOpenSnap")(s), readGz("mir_magixx_t10354_snap.json.gz"));
        const res = await pg.evaluate(() => window.__ev(`(function(){
          stepTick();
          var b = bots.find(o=>o.id==="T3");
          return {
            tick: tick, posZ: b.z, reason: b.lookReason,
            lt: b.lookTarget, aimPitch: b._aimPitch
          };
        })()`));
        assert.ok(res.lt && res.lt.z != null, "lookTarget.z must be defined");
        assert.ok(res.lt.z < -100, `expected lower-level Van z < -100, got ${res.lt.z}`);
        assert.ok((res.lt.aimHeight || 0) >= 60, `expected head-level aimHeight >= 60, got ${res.lt.aimHeight}`);
        assert.ok((res.aimPitch || 0) > 5, `expected downward aimPitch > 5 deg, got ${res.aimPitch}`);
      } finally {
        await pg.close();
      }
    });

    await t.test("M2 Mirage MAGIXX pre=8964..10354: keeps 3D head aim without null-Z fallback", async () => {
      const pg = await openSim(br, MIRAGE_SIM);
      try {
        await pg.evaluate(s => window.__ev("clockPause(true); paused=true; mkOpenSnap")(s), readGz("mir_magixx_t10354_pre.json.gz"));
        const res = await pg.evaluate(() => window.__ev(`(function(){
          var missingZ = 0, chest = 0, n = 0;
          while (tick < 10354) {
            stepTick();
            var b = bots.find(o=>o.id==="T3");
            if (b && b.alive && tick >= 9600 && b.lookTarget) {
              n++;
              if (b.lookTarget.z == null) missingZ++;
              if (b.lookReason !== "contact" && (b.lookTarget.aimHeight || 0) < 60) chest++;
            }
          }
          return { n: n, missingZ: missingZ, chest: chest };
        })()`));
        assert.ok(res.n > 100);
        assert.equal(res.missingZ, 0, "no target should lose Z coordinate");
        assert.equal(res.chest, 0, "non-contact targets must use head aimHeight");
      } finally {
        await pg.close();
      }
    });

    await t.test("M1 Mirage MAGIXX t=11310..11750: clears B Short at head height instead of Arches pillar", async () => {
      const pg = await openSim(br, MIRAGE_SIM);
      try {
        await pg.evaluate(s => window.__ev("clockPause(true); paused=true; mkOpenSnap")(s), readGz("mir_magixx_t11188_snap.json.gz"));
        const res = await pg.evaluate(() => window.__ev(`(function(){
          var n = 0, bad = 0, maxPitch = 0, badYaw = 0;
          while (tick < 11750) {
            stepTick();
            if (tick >= 11310 && tick <= 11750) {
              var b = bots.find(o=>o.id==="T3");
              if (!b || !b.alive) continue;
              n++;
              if (!b.lookReason || !b.lookTarget || b.lookTarget.z == null || (b.lookTarget.aimHeight || 0) < 60) bad++;
              var ap = Math.abs(b._aimPitch || 0);
              if (ap > maxPitch) maxPitch = ap;
              if (tick >= 11551) {
                var deg = ((b.facing * 180 / Math.PI) % 360 + 360) % 360;
                if (deg < 55 || deg > 92) badYaw++;
              }
            }
          }
          return { n: n, bad: bad, maxPitch: +maxPitch.toFixed(2), badYaw: badYaw };
        })()`));
        assert.equal(res.n, 441);
        assert.equal(res.bad, 0, "every tick must have valid 3D head-height target");
        assert.ok(res.maxPitch <= 3.0, `expected head-level pitch <= 3 deg, got ${res.maxPitch}`);
        assert.equal(res.badYaw, 0, "facing must stay aligned toward B Short (55..92 deg), not Arches pillar");
      } finally {
        await pg.close();
      }
    });

    for (const [mapName, simPath] of [["mirage", MIRAGE_SIM], ["ancient", ANCIENT_SIM]]) {
      await t.test(`Generalized ${mapName}: 3D pitch, head height, moving pre-aim, POV vs combat consistency`, async () => {
        const pg = await openSim(br, simPath);
        try {
          const r = await pg.evaluate(fn => window.__ev(fn), runGeneralAuditFn(2500));
          assert.equal(r.missingZ, 0, `${mapName}: 0 lookTargets may miss 3D z`);
          assert.ok(r.headPct >= 95, `${mapName}: non-contact head height rate >= 95%, got ${r.headPct}%`);
          assert.ok(r.elevN > 200, `${mapName}: enough elevation samples expected, got ${r.elevN}`);
          assert.ok(r.elevMeanPitch > 3, `${mapName}: mean |aimPitch| on elevation diffs must exceed 3 deg, got ${r.elevMeanPitch}`);
          assert.ok(r.elevZeroPct < 5, `${mapName}: flat 0-deg fallback rate on elevations must stay < 5%, got ${r.elevZeroPct}%`);
          assert.ok(r.movingPrePct >= 15, `${mapName}: moving corner/look pre-aim rate >= 15%, got ${r.movingPrePct}%`);
          if (r.shotsN > 0) {
            assert.ok(r.shotMeanErr < 2.5, `${mapName}: POV vs combat pitch mean diff < 2.5 deg, got ${r.shotMeanErr}`);
          }
        } finally {
          await pg.close();
        }
      });
    }
  } finally {
    await br.close();
  }
});
