#!/usr/bin/env node
"use strict";
// Единый пересчёт и сравнение 5d615ff (baseline), 3178eeb (7.5) и 7.5.1 по сохранённым JSON-артефактам.
// Старые JSON-файлы НЕ изменяются и НЕ перезаписываются (Strict Read-Only on 5d615ff/3178eeb).

const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const MATCH_DIR = path.join(ROOT, "rebuild", "v654-audit", "match100");
const OUT_FILE = path.join(MATCH_DIR, "BLOCK7_5_1_COMPARE_SUMMARY.json");

function loadCatalog(mapName) {
  const p = path.join(ROOT, "data", "maps", mapName, "nades_ai_index.json");
  const idx = JSON.parse(fs.readFileSync(p, "utf8"));
  const out = {};
  for (const c of idx.combos || []) {
    if (!c || !c.id) continue;
    const slots = Array.isArray(c.slots) ? c.slots : [];
    const req = slots.filter(s => s && (s.req === true || s.crit === true || s.required === true || s.type === "smoke")).length;
    out[c.id] = {
      comboId: c.id,
      label: c.label || c.id,
      catalogSlots: slots.length,
      requiredSlots: req || slots.length,
      optionalSlots: Math.max(0, slots.length - (req || slots.length))
    };
  }
  return out;
}

const CATALOGS = {
  mirage: loadCatalog("mirage"),
  ancient: loadCatalog("ancient")
};

function reclassifyCombo(c, exuItems, rounds, catalogMap) {
  const cat = catalogMap[c.comboId] || null;
  const catalogN = c.catalogSlots || (cat ? cat.catalogSlots : 0) || c.targetSlots || 0;
  const items = (exuItems || []).filter(it => {
    if (it.round !== c.round || it.comboId !== c.comboId) return false;
    if (c.site && it.site && it.site !== c.site) return false;
    if (c.epoch != null && it.planEpoch != null && it.planEpoch !== c.epoch) return false;
    return true;
  });
  const active = items.filter(it => !it.voided && it.finalState !== "void");
  const evalItems = active.length > 0 ? active : items;
  const thrownOrReady = evalItems.filter(it => it.thrownAt != null || it.finalState === "ready" || it.finalState === "forming" || it.finalState === "flying").length;
  const readyCnt = evalItems.filter(it => it.finalState === "ready" || it.finalState === "forming").length;
  const failedCnt = evalItems.filter(it => it.finalState === "failed").length;
  const cancelledCnt = evalItems.filter(it => it.finalState === "cancelled" || it.finalState === "void").length;
  const voidedCnt = items.filter(it => !!it.voided || it.finalState === "void").length;
  const roC = (rounds || [])[c.round - 1];
  const incomplete = !(roC && roC.completed);
  const allVoided = items.length > 0 && active.length === 0;
  const variant = c.variant || ((c.maxEpSlots > 0 && catalogN > 0 && c.maxEpSlots < catalogN) ? "partial" : "full");

  let outcome = "not_started";
  if (items.length === 0) {
    outcome = incomplete ? "incomplete" : "not_started";
  } else if (allVoided) {
    outcome = (thrownOrReady > 0 && failedCnt === 0) ? "partial" : "cancelled";
  } else if (thrownOrReady >= evalItems.length && failedCnt === 0 && cancelledCnt === 0) {
    if (catalogN > 0 && thrownOrReady >= catalogN && variant === "full") outcome = "full";
    else outcome = "reduced_ok";
  } else if (thrownOrReady > 0) {
    outcome = "partial";
  } else if (cancelledCnt === evalItems.length) {
    outcome = "cancelled";
  } else if (failedCnt > 0) {
    outcome = "failed";
  } else if (incomplete) {
    outcome = "incomplete";
  }

  return {
    round: c.round,
    site: c.site,
    epoch: c.epoch || 1,
    comboId: c.comboId,
    label: c.label,
    catalogSlots: catalogN,
    targetSlots: c.targetSlots || catalogN,
    itemCount: items.length,
    thrownOrReady,
    readyCnt,
    failedCnt,
    cancelledCnt,
    voidedCnt,
    legacyOutcome: c.outcome,
    recalcOutcome: outcome
  };
}

function summarizeRun(r) {
  const cat = CATALOGS[r.map] || {};
  const exuItems = r.exuItems || [];
  const rounds = r.rounds || [];
  const combosRecalc = (r.combos || []).map(c => reclassifyCombo(c, exuItems, rounds, cat));

  const byState = {};
  const voidedByPrev = {};
  let voidedTotal = 0;
  const failByCause = {};
  const fourCauses = {
    altRejectFromHere: 0,      // "альтернативный лайнап отклонён: отсюда уже не долетела"
    missFromLineup: 0,         // "не ложится с точки лайнапа"
    plantspotOverride: 0,      // "перебито задачей plantspot"
    wrongFloor: 0              // "другой этаж (dz=...)"
  };

  for (const it of exuItems) {
    byState[it.finalState] = (byState[it.finalState] || 0) + 1;
    if (it.voided || it.finalState === "void") {
      voidedTotal++;
      const ps = it.prevStateBeforeVoid || (it.voided ? it.finalState : "legacy_void");
      voidedByPrev[ps] = (voidedByPrev[ps] || 0) + 1;
    }
    const cause = it.failWhy || it.initialFailCause || "";
    if (it.finalState === "failed" || (it.finalState === "void" && it.failWhy)) {
      const rw = cause || "unknown";
      failByCause[rw] = (failByCause[rw] || 0) + 1;
    }
    if (/отсюда уже не долетела/.test(cause)) fourCauses.altRejectFromHere++;
    if (/не ложится с точки лайнапа/.test(cause)) fourCauses.missFromLineup++;
    if (/перебито задачей plantspot/.test(cause)) fourCauses.plantspotOverride++;
    if (/другой этаж/.test(cause)) fourCauses.wrongFloor++;
  }

  const combosLegacy = {};
  const combosUnified = {};
  const outcomeShifts = [];
  for (const c of combosRecalc) {
    combosLegacy[c.legacyOutcome] = (combosLegacy[c.legacyOutcome] || 0) + 1;
    combosUnified[c.recalcOutcome] = (combosUnified[c.recalcOutcome] || 0) + 1;
    if (c.legacyOutcome !== c.recalcOutcome) {
      outcomeShifts.push({
        map: r.map, seed: r.seed, round: c.round, site: c.site, epoch: c.epoch,
        comboId: c.comboId, label: c.label,
        catalogSlots: c.catalogSlots, targetSlots: c.targetSlots, itemCount: c.itemCount,
        from: c.legacyOutcome, to: c.recalcOutcome
      });
    }
  }

  const stats = r.stats || {};
  const sum = r.summary || {};
  return {
    map: r.map,
    seed: r.seed,
    executedTicks: r.executedTicks || null,
    completedRounds: r.completedRounds || 0,
    score: r.score || null,
    throwNadeCalls: stats.throwNadeCalls || 0,
    throwNadeOk: stats.throwNadeOk || 0,
    detonations: stats.detonations || 0,
    exuItemsTotal: exuItems.length,
    exuByFinalState: byState,
    exuVoidedTotal: voidedTotal,
    voidedByPrev,
    failEventsTotal: stats.failEventsTotal || 0,
    finalFailedItems: byState.failed || 0,
    altFalseFails: sum.altFalseFails != null ? sum.altFalseFails : exuItems.filter(it => (it.failEventReasonsList || []).some(x => /замена на альтернативный лайнап/.test(String(x)))).length,
    altReplaceEvents: stats.altReplaceEvents || 0,
    freezeExuLeaks: r.freezeExuLeaks != null ? r.freezeExuLeaks : (sum.freezeExuLeaks || 0),
    sameSiteSwitchCount: (r.sameSiteSwitches || []).length,
    sameSiteNonEmptySwitches: (r.sameSiteSwitches || []).filter(s => (s.liveExuAtSwitch || 0) > 0).length,
    sameSiteReplanDrops: (r.sameSiteSwitches || []).filter(s => s.dropObserved).length,
    conflictEpisodesCount: (r.conflictEpisodes || []).length,
    conflictMaxLenTicks: (r.conflictEpisodes || []).reduce((m, c) => Math.max(m, c.len || 0), 0),
    ppSmokeAttempts: stats.ppAttempts || 0,
    ppSmokeOk: stats.ppOk || 0,
    ppSmokeEndedNoThrow: stats.ppEndedNoThrow != null ? stats.ppEndedNoThrow : null,
    ppSmokePending: stats.ppPending != null ? stats.ppPending : null,
    ppSmokeEndedReasons: stats.ppEndedReasons || null,
    ppSmokeFails: (stats.ppFails || []).length,
    ppSmokeDeclined: r.ppSmokeDeclinedTotal != null ? r.ppSmokeDeclinedTotal : (sum.ppSmokeDeclined || 0),
    combosTotal: combosRecalc.length,
    combosLegacy,
    combosUnified,
    outcomeShifts,
    fourCauses,
    failByCause,
    perf: r.perf || null
  };
}

function mergeGroup(items) {
  const acc = {
    windows: items.length,
    completedRounds: 0,
    throwNadeCalls: 0,
    throwNadeOk: 0,
    detonations: 0,
    exuItemsTotal: 0,
    exuByFinalState: {},
    exuVoidedTotal: 0,
    voidedByPrev: {},
    failEventsTotal: 0,
    finalFailedItems: 0,
    altFalseFails: 0,
    altReplaceEvents: 0,
    freezeExuLeaks: 0,
    sameSiteSwitchCount: 0,
    sameSiteNonEmptySwitches: 0,
    sameSiteReplanDrops: 0,
    conflictEpisodesCount: 0,
    conflictMaxLenTicks: 0,
    ppSmokeAttempts: 0,
    ppSmokeOk: 0,
    ppSmokeEndedNoThrow: 0,
    ppSmokePending: 0,
    ppSmokeEndedReasons: {},
    ppSmokeFails: 0,
    ppSmokeDeclined: 0,
    combosTotal: 0,
    combosLegacy: {},
    combosUnified: {},
    fourCauses: { altRejectFromHere: 0, missFromLineup: 0, plantspotOverride: 0, wrongFloor: 0 },
    failByCause: {},
    outcomeShifts: []
  };
  let hasEndedNoThrow = false;
  for (const s of items) {
    acc.completedRounds += s.completedRounds;
    acc.throwNadeCalls += s.throwNadeCalls;
    acc.throwNadeOk += s.throwNadeOk;
    acc.detonations += s.detonations;
    acc.exuItemsTotal += s.exuItemsTotal;
    acc.exuVoidedTotal += s.exuVoidedTotal;
    for (const [k, v] of Object.entries(s.exuByFinalState)) acc.exuByFinalState[k] = (acc.exuByFinalState[k] || 0) + v;
    for (const [k, v] of Object.entries(s.voidedByPrev)) acc.voidedByPrev[k] = (acc.voidedByPrev[k] || 0) + v;
    acc.failEventsTotal += s.failEventsTotal;
    acc.finalFailedItems += s.finalFailedItems;
    acc.altFalseFails += s.altFalseFails;
    acc.altReplaceEvents += s.altReplaceEvents;
    acc.freezeExuLeaks += s.freezeExuLeaks;
    acc.sameSiteSwitchCount += s.sameSiteSwitchCount;
    acc.sameSiteNonEmptySwitches += s.sameSiteNonEmptySwitches;
    acc.sameSiteReplanDrops += s.sameSiteReplanDrops;
    acc.conflictEpisodesCount += s.conflictEpisodesCount;
    acc.conflictMaxLenTicks = Math.max(acc.conflictMaxLenTicks, s.conflictMaxLenTicks);
    acc.ppSmokeAttempts += s.ppSmokeAttempts;
    acc.ppSmokeOk += s.ppSmokeOk;
    if (s.ppSmokeEndedNoThrow != null) {
      hasEndedNoThrow = true;
      acc.ppSmokeEndedNoThrow += s.ppSmokeEndedNoThrow;
      acc.ppSmokePending += (s.ppSmokePending || 0);
      for (const [rk, rv] of Object.entries(s.ppSmokeEndedReasons || {})) {
        acc.ppSmokeEndedReasons[rk] = (acc.ppSmokeEndedReasons[rk] || 0) + rv;
      }
    }
    acc.ppSmokeFails += s.ppSmokeFails;
    acc.ppSmokeDeclined += s.ppSmokeDeclined;
    acc.combosTotal += s.combosTotal;
    for (const [k, v] of Object.entries(s.combosLegacy)) acc.combosLegacy[k] = (acc.combosLegacy[k] || 0) + v;
    for (const [k, v] of Object.entries(s.combosUnified)) acc.combosUnified[k] = (acc.combosUnified[k] || 0) + v;
    for (const k of Object.keys(acc.fourCauses)) acc.fourCauses[k] += s.fourCauses[k];
    for (const [k, v] of Object.entries(s.failByCause)) acc.failByCause[k] = (acc.failByCause[k] || 0) + v;
    acc.outcomeShifts.push(...s.outcomeShifts);
  }
  if (!hasEndedNoThrow) {
    acc.ppSmokeEndedNoThrow = null;
    acc.ppSmokePending = null;
    acc.ppSmokeEndedReasons = null;
  }
  return acc;
}

function analyzeDataset(relName) {
  const full = path.join(MATCH_DIR, relName);
  if (!fs.existsSync(full)) return { file: relName, missing: true };
  const data = JSON.parse(fs.readFileSync(full, "utf8"));
  const runSummaries = (data.runs || []).map(summarizeRun);
  const mirage = runSummaries.filter(r => r.map === "mirage");
  const ancient = runSummaries.filter(r => r.map === "ancient");
  return {
    file: relName,
    missing: false,
    meta: data.meta || null,
    all: mergeGroup(runSummaries),
    byMap: {
      mirage: mergeGroup(mirage),
      ancient: mergeGroup(ancient)
    },
    runs: runSummaries
  };
}

function main() {
  const report = {
    generatedAt: new Date().toISOString(),
    methodology: "v7.5.1 unified combo outcome (full vs reduced_ok, key=(round,comboId,site,epoch)), separated voided vs execution state, natural runs only",
    datasets: {
      fiveWin: {
        baseline_5d615ff: analyzeDataset("BLOCK7_5_BASELINE_5WIN.json"),
        after_3178eeb: analyzeDataset("BLOCK7_5_AFTER_5WIN.json"),
        after_7_5_1: analyzeDataset("BLOCK7_5_1_AFTER_5WIN.json")
      },
      fullMatch: {
        baseline_5d615ff: analyzeDataset("BLOCK7_5_BASELINE_FULLMATCH.json"),
        after_3178eeb: analyzeDataset("BLOCK7_5_AFTER_FULLMATCH.json"),
        after_7_5_1: analyzeDataset("BLOCK7_5_1_AFTER_FULLMATCH.json")
      },
      extraSeeds: {
        after_3178eeb: analyzeDataset("BLOCK7_5_AFTER_EXTRA_SEEDS.json"),
        after_7_5_1: analyzeDataset("BLOCK7_5_1_AFTER_EXTRA_SEEDS.json")
      }
    }
  };
  fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2), "utf8");
  console.log("WROTE:", path.relative(ROOT, OUT_FILE));
  for (const [grpName, grp] of Object.entries(report.datasets)) {
    for (const [ver, ds] of Object.entries(grp)) {
      if (ds.missing) {
        console.log(`${grpName}.${ver}: MISSING (${ds.file})`);
      } else {
        console.log(`${grpName}.${ver}: rounds=${ds.all.completedRounds} exu=${ds.all.exuItemsTotal} fails=${ds.all.finalFailedItems} combos=${JSON.stringify(ds.all.combosUnified)} shifts=${ds.all.outcomeShifts.length} 4causes=${JSON.stringify(ds.all.fourCauses)}`);
      }
    }
  }
}

main();
