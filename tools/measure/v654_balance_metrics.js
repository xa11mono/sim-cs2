#!/usr/bin/env node
/**
 * Сборщик оффлайн-метрик баланса и качества решений по Разделу 15 концепции v6.
 * Запуск:
 *   node tools/measure/v654_balance_metrics.js [--maps=mirage,ancient] [--seeds=7,19] [--ticks=4000] [--out=...]
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");
const args = Object.fromEntries(process.argv.slice(2).map((a) => {
  const s = a.replace(/^--/, "");
  const i = s.indexOf("=");
  return i < 0 ? [s, "1"] : [s.slice(0, i), s.slice(i + 1)];
}));

const MAPS = (args.maps || "mirage,ancient").split(",").map((s) => s.trim()).filter(Boolean);
const SEEDS = (args.seeds || "7,19").split(",").map((s) => +s.trim()).filter((n) => Number.isFinite(n));
const TICKS = Math.max(1000, +(args.ticks || 4000));

function collectForMap(mapName) {
  const EV = load(path.join(ROOT, `dist/core-${mapName}.js`));
  return EV(`(function(){
    var seeds = ${JSON.stringify(SEEDS)};
    var maxTicks = ${TICKS};
    var out = {
      map: ${JSON.stringify(mapName)},
      roundsFinished: 0,
      saveRetakeFreq: { plantedRounds: 0, ctSaveDecisions: 0, ctEconDamageDecisions: 0, ctRetakeAttempts: 0, ctDefStateCounts: { hold: 0, prep_support: 0, commit_rotate: 0 } },
      saveSuccess: { ctSaveRounds: 0, ctAliveSavedOnBombEnd: 0, savedGearTotal: 0, diedSaving: 0 },
      retakeSuccess: { retakeRounds: 0, retakeWins: 0, defused: 0 },
      clutches: { episodes: 0, wins: 0, rolesAndModes: {} },
      weaponPickups: { primarySwitchesLive: 0, econSavedPickups: 0 },
      decisionStability: { gateRecords: 0, tRecalls: 0, ctCallChanges: 0, maxBotPostSwitchesPerRound: 0 },
      threatModel: { intentSamples: 0, topIntents: {}, zoneLostSamples: 0, zoneEnemySamples: 0, zoneReachableChecks: 0, nanErrors: 0 }
    };
    for (var si = 0; si < seeds.length; si++) {
      freshMatch(seeds[si]);
      var prevRound = roundNum, prevRS = roundState;
      var prevPlanted = false, rSaved = false, rRetake = false, rSaveGearStart = 0;
      var prevScoreCT = score.CT, prevPrimary = {}, prevPost = {}, postSw = {};
      var prevCtCallSite = null, seenClutchKey = "";
      for (var t = 0; t < maxTicks && roundState !== "matchover"; t++) {
        stepTick();
        if (roundNum !== prevRound) {
          prevRound = roundNum; prevPlanted = false; rSaved = false; rRetake = false; rSaveGearStart = 0;
          prevPrimary = {}; prevPost = {}; postSw = {}; prevCtCallSite = null;
          prevScoreCT = score.CT;
        }
        if (roundState === "live") {
          if (bomb && bomb.state === "planted" && !prevPlanted) {
            prevPlanted = true;
            out.saveRetakeFreq.plantedRounds++;
          }
          if (teamTac.CT && teamTac.CT.defState && out.saveRetakeFreq.ctDefStateCounts[teamTac.CT.defState] != null && t % 16 === 0) {
            out.saveRetakeFreq.ctDefStateCounts[teamTac.CT.defState]++;
          }
          if (bomb && bomb.state === "planted" && teamTac.CT) {
            if (teamTac.CT.saving && !rSaved) {
              rSaved = true;
              out.saveRetakeFreq.ctSaveDecisions++;
              out.saveSuccess.ctSaveRounds++;
              bots.forEach(function(o){ if (o.team === "CT" && o.alive) rSaveGearStart += (typeof botGearValue === "function" ? botGearValue(o) : 0); });
            } else if (teamTac.CT.econDamage && t % 64 === 0) {
              out.saveRetakeFreq.ctEconDamageDecisions++;
            } else if (!teamTac.CT.saving && !rRetake) {
              rRetake = true;
              out.saveRetakeFreq.ctRetakeAttempts++;
              out.retakeSuccess.retakeRounds++;
            }
          }
          if (teamTac.CT && teamTac.CT.call && teamTac.CT.call.site !== prevCtCallSite) {
            if (prevCtCallSite !== null) out.decisionStability.ctCallChanges++;
            prevCtCallSite = teamTac.CT.call.site;
          }
          bots.forEach(function(o){
            if (!o || !o.alive) return;
            var curPr = o.primary || "";
            if (prevPrimary[o.id] !== undefined && prevPrimary[o.id] !== curPr && tick - roundStartTick > 64) {
              out.weaponPickups.primarySwitchesLive++;
              if (teamTac.CT && teamTac.CT.saving && o.team === "CT") out.weaponPickups.econSavedPickups++;
            }
            prevPrimary[o.id] = curPr;
            var curTag = o.post ? o.post.tag : "";
            if (prevPost[o.id] !== undefined && prevPost[o.id] !== curTag) {
              postSw[o.id] = (postSw[o.id] || 0) + 1;
              if (postSw[o.id] > out.decisionStability.maxBotPostSwitchesPerRound) {
                out.decisionStability.maxBotPostSwitchesPerRound = postSw[o.id];
              }
            }
            prevPost[o.id] = curTag;
          });
          if (typeof clutchInfo !== "undefined" && clutchInfo && clutchInfo.id) {
            var ck = matchNum + ":" + roundNum + ":" + clutchInfo.id;
            if (ck !== seenClutchKey) {
              seenClutchKey = ck;
              out.clutches.episodes++;
              var md = teamTac.CT && teamTac.CT.saving ? "save" : (teamTac.CT && teamTac.CT.econDamage ? "econ_damage" : "play");
              out.clutches.rolesAndModes[md] = (out.clutches.rolesAndModes[md] || 0) + 1;
            }
          }
          if (t % 32 === 0) {
            ["CT", "T"].forEach(function(tm){
              var hyp = typeof threatIntentHypotheses === "function" ? threatIntentHypotheses(tm) : null;
              if (hyp) {
                out.threatModel.intentSamples++;
                out.threatModel.topIntents[hyp.topIntent] = (out.threatModel.topIntents[hyp.topIntent] || 0) + 1;
                ["defendBomb","hunt","flank","hold","save"].forEach(function(k){
                  if (typeof hyp[k] !== "number" || !isFinite(hyp[k])) out.threatModel.nanErrors++;
                });
              }
            });
            var zs = typeof zoneStates === "function" ? zoneStates("CT") : {};
            var zKeys = Object.keys(zs);
            if (zKeys.length) {
              out.threatModel.zoneReachableChecks++;
              zKeys.forEach(function(zk){
                var st = zs[zk];
                if (st && st.flags) {
                  if (st.flags.lost) out.threatModel.zoneLostSamples++;
                  if (st.flags.enemy) out.threatModel.zoneEnemySamples++;
                }
              });
            }
          }
        }
        if (prevRS === "live" && (roundState === "ending" || roundState === "matchover")) {
          out.roundsFinished++;
          var ctWon = score.CT > prevScoreCT;
          if (rRetake && ctWon) out.retakeSuccess.retakeWins++;
          if (bomb && bomb.state === "defused") out.retakeSuccess.defused++;
          if (rSaved) {
            bots.forEach(function(o){
              if (o.team !== "CT") return;
              if (o.alive) {
                out.saveSuccess.ctAliveSavedOnBombEnd++;
                out.saveSuccess.savedGearTotal += (typeof botGearValue === "function" ? botGearValue(o) : 0);
              } else {
                out.saveSuccess.diedSaving++;
              }
            });
          }
          if (seenClutchKey && typeof clutchInfo !== "undefined" && clutchInfo && clutchInfo.team) {
            if ((clutchInfo.team === "CT" && ctWon) || (clutchInfo.team === "T" && !ctWon)) out.clutches.wins++;
          }
          if (teamTac.T && Array.isArray(teamTac.T.recalls)) out.decisionStability.tRecalls += teamTac.T.recalls.length;
          if (teamTac.T && teamTac.T._dg && teamTac.T._dg.m) out.decisionStability.gateRecords += Object.keys(teamTac.T._dg.m).length;
          if (teamTac.CT && teamTac.CT._dg && teamTac.CT._dg.m) out.decisionStability.gateRecords += Object.keys(teamTac.CT._dg.m).length;
        }
        prevRS = roundState;
      }
    }
    return out;
  })()`);
}

const byMap = {};
for (const m of MAPS) byMap[m] = collectForMap(m);
const result = { schema: "v654-balance-metrics-v1", seeds: SEEDS, ticksPerSeed: TICKS, maps: byMap };
const text = JSON.stringify(result, null, 2);
if (args.out) {
  const outPath = path.resolve(args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, text + "\n", "utf8");
}
console.log(text);
