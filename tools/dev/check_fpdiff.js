#!/usr/bin/env node
"use strict";
/**
 * Проверка fpdiff === 0 (Блок 7.7) против эталона 491beae.
 * Использование:
 *   node tools/dev/check_fpdiff.js --save=rebuild/v654-audit/match100/BLOCK7_7_BASE491_FP.json
 *   node tools/dev/check_fpdiff.js --verify=rebuild/v654-audit/match100/BLOCK7_7_BASE491_FP.json
 */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");
const CASES = [
  { map: "mirage", seed: 100, ticks: 18000 },
  { map: "mirage", seed: 120, ticks: 18000 },
  { map: "ancient", seed: 120, ticks: 18000 }
];

function collectFp() {
  const out = {};
  for (const c of CASES) {
    const ev = load(path.join(ROOT, "dist", `core-${c.map}.js`));
    const snap = JSON.parse(ev(`(function(){
      freshMatch(${c.seed});
      for (var i = 0; i < ${c.ticks}; i++) stepTick();
      var tk = {};
      if (typeof TEAMK !== "undefined" && TEAMK) {
        ["T","CT"].forEach(function(tm){
          var k = TEAMK[tm] && TEAMK[tm].last;
          tk[tm] = k ? Object.keys(k).sort().map(function(id){ return [id, k[id].tick, Math.round(k[id].x), Math.round(k[id].y)]; }) : [];
        });
      }
      return JSON.stringify({
        tick: tick, roundNum: roundNum, roundState: roundState,
        score: Object.assign({}, score),
        bomb: bomb ? { st: bomb.state, site: bomb.site, x: Math.round(bomb.x*100), y: Math.round(bomb.y*100), z: Math.round((bomb.z||0)*100), car: bomb.carrier ? bomb.carrier.id : null, pt: bomb.plantTick || null } : null,
        bots: bots.map(function(b){
          return {
            id: b.id, alive: b.alive, hp: b.hp, armor: b.armor,
            x: +b.x.toFixed(4), y: +b.y.toFixed(4), z: +((b.z || 0).toFixed(4)),
            vx: +((b.vx || 0).toFixed(4)), vy: +((b.vy || 0).toFixed(4)),
            f: +((b.facing || 0).toFixed(6)), st: b.state,
            post: b.post ? (b.post.tag + "@" + Math.round(b.post.x) + "," + Math.round(b.post.y)) : null,
            nt: b.nadeTask ? (b.nadeTask.type + ":" + (b.nadeTask.goal||"") + ":" + (b.nadeTask.exu||"")) : null,
            qLen: b.nadeQueue ? b.nadeQueue.length : 0,
            m: b.money, w: b.weapon ? b.weapon.key : null, k: b.kills, d: b.deaths, n: b.nades
          };
        }),
        tacT: teamTac && teamTac.T ? { s: teamTac.T.site, t: teamTac.T.tac && teamTac.T.tac.id, ph: teamTac.T.phase, ep: teamTac.T.planEpoch || 1 } : null,
        tacCT: teamTac && teamTac.CT ? { sv: !!teamTac.CT.saving, d: teamTac.CT.defMode || null } : null,
        tk: tk
      });
    })()`));
    const key = `${c.map}#${c.seed}@${c.ticks}`;
    const fpHash = crypto.createHash("sha256").update(JSON.stringify(snap)).digest("hex");
    out[key] = { ...c, fpHash, snap };
  }
  return out;
}

function main() {
  const argv = process.argv.slice(2);
  let savePath = null, verifyPath = null;
  for (const a of argv) {
    if (a.startsWith("--save=")) savePath = path.resolve(ROOT, a.slice(7));
    else if (a.startsWith("--verify=")) verifyPath = path.resolve(ROOT, a.slice(9));
  }
  const cur = collectFp();
  if (savePath) {
    fs.mkdirSync(path.dirname(savePath), { recursive: true });
    fs.writeFileSync(savePath, JSON.stringify({ generatedAt: new Date().toISOString(), cases: cur }, null, 2) + "\n", "utf8");
    console.log("SAVED FP:", path.relative(ROOT, savePath));
    for (const [k, v] of Object.entries(cur)) console.log(`  ${k}: ${v.fpHash}`);
  }
  if (verifyPath) {
    const base = JSON.parse(fs.readFileSync(verifyPath, "utf8")).cases;
    let fpdiff = 0;
    const diffs = [];
    for (const [k, v] of Object.entries(cur)) {
      const b = base[k];
      if (!b || b.fpHash !== v.fpHash) {
        fpdiff++;
        diffs.push({ case: k, baseHash: b ? b.fpHash : null, curHash: v.fpHash, baseSnap: b ? b.snap : null, curSnap: v.snap });
      }
    }
    console.log(JSON.stringify({ fpdiff, total: Object.keys(cur).length, hashes: Object.fromEntries(Object.entries(cur).map(([k, v]) => [k, v.fpHash])), diffs: diffs.map(d => ({ case: d.case, baseHash: d.baseHash, curHash: d.curHash })) }, null, 2));
    if (fpdiff > 0) process.exit(1);
  }
}

main();
