#!/usr/bin/env node
"use strict";
/**
 * Счётчик писателей, вызовов интерфейсов каналов и ручных _locks для аудита Этапа 8.0.
 * Использует acorn + acorn-walk (как tools/rebuild/owned_fields.js и truth_reads.js).
 *
 * Запуск:
 *   node tools/dev/stage8_writer_census.js [--out=rebuild/v654-audit/stage8_0/BASE_FC50399_WRITERS.json]
 */
const fs = require("node:fs");
const path = require("node:path");
const acorn = require("acorn");
const walk = require("acorn-walk");

const ROOT = path.resolve(__dirname, "..", "..");
const SRC = require(path.join(ROOT, "tools", "rebuild", "game_src.js"));
const OWN = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild", "owners.json"), "utf8"));

const CALL_TARGETS = [
  "setPost", "setPostRenew", "clearPost", "taskYieldAndSet",
  "assignNade", "nadeCancel",
  "movePath",
  "fightState", "fightReset", "fightHoldOff",
  "tPhaseSet", "tSetSite", "tRequestExecute",
  "ctRequestPlan", "ctPlanCommitDo",
  "intentPropose", "intentProposeTask", "intentReleaseTask", "intentProposeNade", "intentCancelNade", "intentProposeMove", "intentProposeFight", "intentReleaseFight", "intentProposeTeamPlan", "intentProposePlan",
  "intentFlush", "intentConstraintAdd"
];

const FIELD_WRITES = [
  "post", "_task", "_route", "nadeTask", "path", "state", "holding", "walking", "curSpeed", "facing", "phase"
];

const LOCK_KEYS = Object.keys(OWN._locks || {}).concat(["_probeLock", "_tradeLock", "_fillLock"]);

function scanEngineFile(relFile) {
  const id = SRC.fileId(relFile);
  const src = SRC.readGame(relFile).replace(/@@[A-Z_]+@@/g, m => "0".padEnd(m.length, " "));
  let ast;
  try {
    ast = acorn.parse(src, { ecmaVersion: "latest", allowReturnOutsideFunction: true, locations: true });
  } catch (e) {
    return { relFile, id, parseError: e.message };
  }

  const calls = {};
  const writes = {};
  const lockRefs = {};

  function addCount(map, key, loc) {
    if (!map[key]) map[key] = { count: 0, lines: [] };
    map[key].count++;
    if (map[key].lines.length < 30 && loc) map[key].lines.push(loc.start.line);
  }

  function propName(m) {
    if (!m || m.type !== "MemberExpression") return null;
    if (!m.computed && m.property.type === "Identifier") return m.property.name;
    if (m.computed && m.property.type === "Literal" && typeof m.property.value === "string") return m.property.value;
    return null;
  }

  walk.ancestor(ast, {
    CallExpression(node) {
      if (node.callee.type === "Identifier" && CALL_TARGETS.includes(node.callee.name)) {
        addCount(calls, node.callee.name, node.loc);
      }
    },
    AssignmentExpression(node) {
      const p = propName(node.left);
      if (p && FIELD_WRITES.includes(p)) {
        addCount(writes, p, node.loc);
      }
      if (p && LOCK_KEYS.includes(p)) {
        addCount(lockRefs, p + ":write", node.loc);
      }
    },
    MemberExpression(node, anc) {
      const p = propName(node);
      if (!p || !LOCK_KEYS.includes(p)) return;
      const parent = anc[anc.length - 2];
      if (parent && parent.type === "AssignmentExpression" && parent.left === node) return;
      addCount(lockRefs, p + ":read", node.loc);
    }
  });

  return { relFile, id, calls, writes, lockRefs };
}

function summarize() {
  const meta = SRC.gameMeta();
  const files = SRC.gameFiles().filter(f => /\.(js|ts)$/.test(f) && meta[f] && /^engine(\/|$)/.test(meta[f].dir));
  const perFile = [];
  const callTotals = {};
  const callFiles = {};
  const fieldTotals = {};
  const lockTotals = {};

  for (const f of files) {
    const relF = (meta[f].dir + "/" + f).replace(/\\/g, "/");
    const res = scanEngineFile(f);
    res.relFile = relF;
    perFile.push(res);
    if (res.parseError) continue;
    for (const [fn, info] of Object.entries(res.calls)) {
      callTotals[fn] = (callTotals[fn] || 0) + info.count;
      (callFiles[fn] = callFiles[fn] || []).push({ file: relF, id: res.id, count: info.count, lines: info.lines });
    }
    for (const [fld, info] of Object.entries(res.writes)) {
      if (!fieldTotals[fld]) fieldTotals[fld] = { total: 0, byFile: [] };
      fieldTotals[fld].total += info.count;
      fieldTotals[fld].byFile.push({ file: relF, id: res.id, count: info.count, lines: info.lines });
    }
    for (const [lr, info] of Object.entries(res.lockRefs)) {
      if (!lockTotals[lr]) lockTotals[lr] = { total: 0, byFile: [] };
      lockTotals[lr].total += info.count;
      lockTotals[lr].byFile.push({ file: relF, id: res.id, count: info.count });
    }
  }

  const ownLocks = Object.keys(OWN._locks || {});
  const lockKeySummary = {};
  for (const lk of LOCK_KEYS) {
    const r = lockTotals[lk + ":read"] || { total: 0, byFile: [] };
    const w = lockTotals[lk + ":write"] || { total: 0, byFile: [] };
    lockKeySummary[lk] = {
      inOwnersJson: ownLocks.includes(lk),
      reads: r.total,
      writes: w.total,
      files: [...new Set(r.byFile.concat(w.byFile).map(x => x.file))].sort()
    };
  }

  return {
    schema: "stage8-writer-census-v1",
    generatedAt: new Date().toISOString(),
    ownersLocksCount: ownLocks.length,
    ownersLocks: ownLocks,
    callTotals,
    callFileCounts: Object.fromEntries(Object.entries(callFiles).map(([k, v]) => [k, v.length])),
    callFiles,
    fieldTotals,
    lockKeySummary
  };
}

function main() {
  const argv = process.argv.slice(2);
  let outPath = null;
  for (const a of argv) {
    if (a.startsWith("--out=")) outPath = path.resolve(ROOT, a.slice(6));
  }
  const rep = summarize();
  if (outPath) {
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(rep, null, 2) + "\n", "utf8");
  }
  console.log(JSON.stringify({
    ownersLocksCount: rep.ownersLocksCount,
    callTotals: rep.callTotals,
    callFileCounts: rep.callFileCounts,
    fieldTotals: Object.fromEntries(Object.entries(rep.fieldTotals).map(([k, v]) => [k, { total: v.total, files: v.byFile.length }])),
    activeLockKeys: Object.fromEntries(Object.entries(rep.lockKeySummary).filter(([, v]) => v.reads + v.writes > 0 || v.inOwnersJson).map(([k, v]) => [k, { reads: v.reads, writes: v.writes, inOwnersJson: v.inOwnersJson }]))
  }, null, 2));
}

main();
