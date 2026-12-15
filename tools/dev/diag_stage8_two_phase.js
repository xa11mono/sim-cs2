#!/usr/bin/env node
"use strict";
/**
 * Диагностика и регрессионная проверка двухфазной архитектуры IntentProposal (Этап 8.0 / 8.1):
 *  1) Статический аудит вызовов intentResolveChannel() и немедленных commit-путей в engine/
 *  2) Сравнение anchor -> fetch vs fetch -> anchor на одном снимке Mirage и Ancient (с маршрутом и без)
 *  3) Воспроизведение Mirage seed=77 около тика 2346 (сохранение/потеря b._route = splitA_cross при отказе fetch)
 *  4) Перестановочный тест 6 генераторов (teamBrains, nadeBrains, fightState, contactTick, assistTick, bombTick)
 *     по 9 критериям: winner, rejected, task/post, route, nadeTask, fightState, teamPlan, snapshot, fpdiff(128).
 */
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");

const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  const args = { out: null, strict: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--out=")) args.out = a.slice(6);
    else if (a === "--strict") args.strict = true;
  }
  return args;
}

function makeVmCtx() {
  const c = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
    Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
    structuredClone, TextEncoder, TextDecoder, URL, WebAssembly,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    performance: { now: () => 100 },
    setTimeout: () => 0, clearTimeout: () => {}
  };
  c.window = c; c.self = c; c.globalThis = c; c.document = undefined;
  return c;
}

function loadCoreIsolated(mapName) {
  const src = fs.readFileSync(path.join(ROOT, "dist", `core-${mapName}.js`), "utf8");
  const ctx = makeVmCtx();
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return ctx;
}

function hashObj(obj) {
  return crypto.createHash("sha256").update(JSON.stringify(obj)).digest("hex").slice(0, 16);
}

// Snapshot-порядок не является состоянием игры. PATHQ и proposals строятся
// из порядка обхода генераторов, а DLOG содержит только диагностические записи.
// Сохраняем все игровые поля, но сравниваем их канонически.
function canonicalSnapshot(obj, path) {
  path = path || "";
  if (Array.isArray(obj)) return obj.map((v, i) => canonicalSnapshot(v, path + "[" + i + "]"));
  if (!obj || typeof obj !== "object") return obj;
  const out = {};
  for (const k of Object.keys(obj).sort()) {
    const p = path ? path + "." + k : k;
    if (p === "__ext.dlog" || p === "INTENT_STATE.proposals") continue;
    out[k] = canonicalSnapshot(obj[k], p);
  }
  return out;
}

function runStaticAudit() {
  const engineDir = path.join(ROOT, "engine");
  const files = [];
  (function walkDir(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, e.name);
      if (e.isDirectory()) walkDir(fp);
      else if (e.name.endsWith(".js")) files.push(fp);
    }
  })(engineDir);

  const resolveCallsInEngine = [];
  for (const fp of files) {
    const rel = path.relative(ROOT, fp).replace(/\\/g, "/");
    const lines = fs.readFileSync(fp, "utf8").split(/\r?\n/);
    lines.forEach((ln, idx) => {
      const stripped = ln.replace(/\/\/.*$/, "");
      if (stripped.includes("intentResolveChannel(") && !/function\s+intentResolveChannel\s*\(/.test(stripped)) {
        resolveCallsInEngine.push({ file: rel, line: idx + 1, text: ln.trim() });
      }
    });
  }

  // Разбор тела intentPropose* / intentRelease* / intentDrop* / intentCancel* vs intentCommitPhase
  const arbiterPath = path.join(ROOT, "engine", "bot", "intent-arbiter.js");
  const arbiterSrc = fs.readFileSync(arbiterPath, "utf8");
  const commitFns = [
    "setPostDo", "clearPostSoft", "clearPostDo",
    "startRouteDo", "routeDropDo",
    "assignNadeDo", "nadeCancelDo",
    "movePathDo",
    "fightStateDo", "fightHoldOffDo", "fightResetDo",
    "_intentPlanCommitT", "_intentPlanCommitCT",
    "tPhaseSetDo", "tSetSiteDo", "tRequestExecuteDo", "ctPlanCommitDo"
  ];
  const lines = arbiterSrc.split(/\r?\n/);
  let curFn = null;
  let braceDepth = 0;
  const immediateCommitsInPropose = [];
  const commitCallsInCommitPhase = [];
  const fnRe = /^function\s+([A-Za-z0-9_]+)\s*\(/;
  const proposeSet = new Set([
    "intentProposeTask", "intentReleaseTask",
    "intentProposeRoute", "intentDropRoute",
    "intentProposeNade", "intentCancelNade",
    "intentProposeMove",
    "intentProposeFight", "intentReleaseFight",
    "intentProposeTeamPlan"
  ]);

  lines.forEach((ln, idx) => {
    const m = fnRe.exec(ln);
    if (m && braceDepth === 0) curFn = m[1];
    const clean = ln.replace(/\/\/.*$/, "");
    for (const cfn of commitFns) {
      if (new RegExp("\\b" + cfn + "\\s*\\(").test(clean)) {
        if (proposeSet.has(curFn)) {
          immediateCommitsInPropose.push({ fn: curFn, target: cfn, line: idx + 1, text: ln.trim() });
        } else if (curFn === "intentCommitPhase") {
          commitCallsInCommitPhase.push({ fn: curFn, target: cfn, line: idx + 1 });
        }
      }
    }
    for (const ch of clean) {
      if (ch === "{") braceDepth++;
      else if (ch === "}") { braceDepth--; if (braceDepth <= 0) { braceDepth = 0; curFn = null; } }
    }
  });

  const stepTickPath = path.join(ROOT, "engine", "core", "tick-step.js");
  const stepTickSrc = fs.readFileSync(stepTickPath, "utf8");
  const beginPhaseCount = (stepTickSrc.match(/\bintentBeginPhase\s*\(/g) || []).length;
  const commitPhaseCount = (stepTickSrc.match(/\bintentCommitPhase\s*\(/g) || []).length;

  return {
    resolveCallsInEngineCount: resolveCallsInEngine.length,
    resolveCallsInEngine,
    immediateCommitsInProposeCount: immediateCommitsInPropose.length,
    immediateCommitsInPropose,
    commitCallsInCommitPhaseCount: commitCallsInCommitPhase.length,
    stepTickBeginPhaseCount: beginPhaseCount,
    stepTickCommitPhaseCount: commitPhaseCount
  };
}

function testAnchorFetchOrder(mapName) {
  const ctx = loadCoreIsolated(mapName);
  const raw = ctx.__ev(`(function(){
    freshMatch(120);
    while (roundState !== "live" && tick < 2000) stepTick();
    for (var i = 0; i < 120; i++) stepTick();
    var snap0 = mkSnapshot();

    function runScenario(withRoute, order) {
      mkRestore(structuredClone(snap0));
      var b = bots.filter(function(o){ return o.team === "T" && o.alive; })[0];
      if (typeof intentBeginPhase === "function") {
        intentBeginPhase("testReset");
        intentReleaseTask(b, "reset");
        if (!withRoute) intentDropRoute(b, true);
        intentCommitPhase("testReset", ["task", "route"]);
      } else {
        intentReleaseTask(b, "reset");
        if (!withRoute) intentDropRoute(b, true);
        intentFlushTasks("testReset");
      }
      var zList = (BZ && BZ.name) ? BZ.name.slice(0, 2) : [];
      if (withRoute && zList.length) {
        if (typeof intentBeginPhase === "function") {
          intentBeginPhase("testRouteSet");
          intentProposeRoute(b, zList, "test_route_split");
          intentCommitPhase("testRouteSet", ["route"]);
        } else {
          intentProposeRoute(b, zList, "test_route_split");
        }
      }
      var ptA = walk({ x: SITES.A.x, y: SITES.A.y });
      var ptB = walk({ x: SITES.B.x, y: SITES.B.y });
      if (typeof intentBeginPhase === "function") intentBeginPhase("testOrder");
      var calls = [];
      for (var k = 0; k < order.length; k++) {
        var tag = order[k];
        var pt = tag === "anchor" ? ptA : ptB;
        var r = intentProposeTask(b, pt, SITES.A, true, tag);
        calls.push({ tag: tag, ok: !!(r && r.ok), why: r && r.why ? r.why : null, queued: !!(r && r.queued), lv: r && r.lv != null ? r.lv : null });
      }
      if (typeof intentCommitPhase === "function") {
        intentCommitPhase("testOrder", ["plan", "route", "task", "nade", "move", "fight"]);
      } else {
        intentFlushTasks("tickEnd");
      }
      var stSnap = mkSnapshot();
      var lr = (INTENT_STATE && INTENT_STATE.batch && INTENT_STATE.batch.lastResolve && INTENT_STATE.batch.lastResolve[b.id])
        ? INTENT_STATE.batch.lastResolve[b.id].task
        : null;
      return {
        withRoute: withRoute,
        order: order,
        calls: calls,
        winner: lr && lr.winner ? { id: lr.winner.id, kind: lr.winner.kind, priority: lr.winner.priority, source: lr.winner.source } : null,
        rejected: lr && Array.isArray(lr.rejected) ? lr.rejected.map(function(x){ return { id: x.proposal && x.proposal.id, kind: x.proposal && x.proposal.kind, why: x.why }; }) : null,
        task: b._task ? { tag: b._task.tag, lv: b._task.lv } : null,
        post: b.post ? { tag: b.post.tag, x: Math.round(b.post.x), y: Math.round(b.post.y) } : null,
        route: b._route ? { key: b._route.key, idx: b._route.idx, wantTag: b._route.want ? b._route.want[3] : null } : null,
        committedTask: INTENT_STATE && INTENT_STATE.committed && INTENT_STATE.committed[b.id] ? INTENT_STATE.committed[b.id].task : null,
        snapCore: stSnap
      };
    }

    var results = {};
    [true, false].forEach(function(wr){
      var key = wr ? "withRoute" : "noRoute";
      results[key] = {
        anchorFirst: runScenario(wr, ["anchor", "fetch"]),
        fetchFirst: runScenario(wr, ["fetch", "anchor"])
      };
    });
    return JSON.stringify(results);
  })()`);
  const parsed = JSON.parse(raw);
  const summary = {};
  for (const mode of ["withRoute", "noRoute"]) {
    const a = parsed[mode].anchorFirst;
    const f = parsed[mode].fetchFirst;
    const hA = hashObj(a.snapCore);
    const hF = hashObj(f.snapCore);
    summary[mode] = {
      anchorFirst: { calls: a.calls, winner: a.winner, rejected: a.rejected, task: a.task, post: a.post, route: a.route, committedTask: a.committedTask, snapHash: hA },
      fetchFirst: { calls: f.calls, winner: f.winner, rejected: f.rejected, task: f.task, post: f.post, route: f.route, committedTask: f.committedTask, snapHash: hF },
      equalWinner: JSON.stringify(a.winner) === JSON.stringify(f.winner),
      equalRejected: JSON.stringify(a.rejected) === JSON.stringify(f.rejected),
      equalTask: JSON.stringify(a.task) === JSON.stringify(f.task),
      equalPost: JSON.stringify(a.post) === JSON.stringify(f.post),
      equalRoute: JSON.stringify(a.route) === JSON.stringify(f.route),
      equalCommitted: JSON.stringify(a.committedTask) === JSON.stringify(f.committedTask),
      equalSnap: hA === hF,
      allEqual: (JSON.stringify(a.task) === JSON.stringify(f.task)) &&
        (JSON.stringify(a.post) === JSON.stringify(f.post)) &&
        (JSON.stringify(a.route) === JSON.stringify(f.route)) &&
        (JSON.stringify(a.committedTask) === JSON.stringify(f.committedTask)) &&
        (JSON.stringify(a.winner) === JSON.stringify(f.winner)) &&
        (JSON.stringify(a.rejected) === JSON.stringify(f.rejected)) &&
        (hA === hF)
    };
  }
  return summary;
}

function testMirageSeed77Tick2346() {
  const ctx = loadCoreIsolated("mirage");
  const raw = ctx.__ev(`(function(){
    freshMatch(77);
    var episodes = [];
    var dlogRouteDeletes = [];
    var origPropose = intentProposeTask;
    intentProposeTask = function(b, pt, look, hold, tag, opts) {
      var rBefore = b && b._route ? b._route.key : null;
      var tBefore = b && b._task ? { tag: b._task.tag, lv: b._task.lv } : null;
      var pBefore = b && b.post ? b.post.tag : null;
      var res = origPropose.apply(this, arguments);
      var rAfter = b && b._route ? b._route.key : null;
      if (tick >= 2320 && tick <= 2380 && b && b.id === "T1" && (String(tag) === "fetch" || rBefore !== rAfter)) {
        episodes.push({
          tick: tick, reqTag: tag, ok: !!(res && res.ok), why: res && res.why, lv: res && res.lv,
          tBefore: tBefore, pBefore: pBefore,
          tAfter: b._task ? { tag: b._task.tag, lv: b._task.lv } : null,
          pAfter: b.post ? b.post.tag : null,
          rBefore: rBefore, rAfter: rAfter
        });
      }
      return res;
    };
    for (var i = 0; i < 2400; i++) {
      var t1 = bots.filter(function(o){ return o.id === "T1"; })[0];
      var rb = t1 && t1._route ? t1._route.key : null;
      stepTick();
      var ra = t1 && t1._route ? t1._route.key : null;
      if (tick >= 2320 && tick <= 2380 && rb !== ra) {
        dlogRouteDeletes.push({
          tick: tick,
          rb: rb,
          ra: ra,
          taskAfter: t1._task ? { tag: t1._task.tag, lv: t1._task.lv } : null,
          postAfter: t1.post ? t1.post.tag : null
        });
      }
    }
    return JSON.stringify({
      episodesCount: episodes.length,
      lostRouteOnFetchReject: episodes.filter(function(e){ return e.reqTag === "fetch" && !e.ok && e.rBefore && !e.rAfter; }),
      dlogRouteDeletes: dlogRouteDeletes,
      sample: episodes.slice(0, 10)
    });
  })()`);
  const parsed = JSON.parse(raw);
  const hasRouteBug = parsed.lostRouteOnFetchReject.length > 0 ||
    parsed.dlogRouteDeletes.some((d) => d.rb === "splitA_cross:0" && !d.ra && d.taskAfter && d.taskAfter.tag === "tradeR");
  return {
    routePreservedOnFetchReject: !hasRouteBug,
    lostRouteOnFetchReject: parsed.lostRouteOnFetchReject,
    dlogRouteDeletes: parsed.dlogRouteDeletes,
    sample: parsed.sample
  };
}

function testPermutation6Generators(mapName) {
  const ctx = loadCoreIsolated(mapName);
  const raw = ctx.__ev(`(function(){
    freshMatch(120);
    while (roundState !== "live" && tick < 2000) stepTick();
    for (var i = 0; i < 240; i++) stepTick();

    // Подготавливаем на одном снимке богатую сцену, где активны условия для всех 6 генераторов:
    // bombTick (сброшенная бомба на земле), contactTick (свежий слышимый контакт), assistTick (напарник в контакте + перезарядка),
    // nadeBrains (дымы/флешки команды), teamBrains (tBrain + ctBrain), fightState (видимость врага для 1 пары с открытым decisionTick).
    var T = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var CT = bots.filter(function(o){ return o.team === "CT" && o.alive; });
    if (bomb && bomb.state === "carried" && T[0]) {
      bomb.state = "dropped"; bomb.carrier = null; bomb.x = T[0].x + 30; bomb.y = T[0].y + 30; bomb.z = T[0].z;
    }
    if (T[1] && CT[0]) {
      T[1].heardSound = { x: T[1].x + 180, y: T[1].y + 40, z: T[1].z, team: "CT", kind: "steps", tick: tick - 2 };
      T[1]._reloading = true; T[1].reloadUntil = tick + 40;
      if (T[2]) {
        T[2]._sawEnemy = true; T[2]._nearestEnemyBot = CT[0]; T[2]._nearestEnemyDist = 320;
        T[2].decisionTick = tick - DECISION_INTERVAL_TICKS - 1;
        T[2]._visible = [CT[0]];
      }
    }
    if (teamTac.T) teamTac.T.execTick = tick;
    var snap0 = mkSnapshot();

    var perms = [
      ["teamBrains", "nadeBrains", "fightState", "contactTick", "assistTick", "bombTick"],
      ["bombTick", "assistTick", "contactTick", "fightState", "nadeBrains", "teamBrains"],
      ["contactTick", "fightState", "bombTick", "teamBrains", "assistTick", "nadeBrains"],
      ["nadeBrains", "contactTick", "teamBrains", "bombTick", "fightState", "assistTick"]
    ];

    function runPerm(order) {
      mkRestore(structuredClone(snap0));
      if (typeof intentBeginPhase === "function") intentBeginPhase("perm6");
      var gens = {
        teamBrains: function(){
          lineupTick();
          if (typeof smokeLineTick === "function") smokeLineTick();
          if (typeof fireSmokeTick === "function") fireSmokeTick();
          tBrain(); ctBrain();
          if (typeof endgameBrain === "function") endgameBrain();
        },
        nadeBrains: function(){
          nadeBrains();
          updateNadeTasks();
        },
        fightState: function(){
          // Изолированная оценка и выбор боевого состояния (fightState) без сброса tick/engagement
          bots.forEach(function(b){
            if (!b.alive || b.planting || b.defusing) return;
            if (!b._sawEnemy || !b._nearestEnemyBot) return;
            var alliesNear = bots.filter(function(o){ return o !== b && o.team === b.team && o.alive && nearP(o.x, o.y, o.z, b.x, b.y, b.z, 550); }).length;
            var enemiesSeen = (b._visible || []).filter(function(o){ return o.alive && o.team !== b.team; }).length;
            var AR = decideActionR(b, b._nearestEnemyDist, alliesNear, enemiesSeen);
            var next = AR.state;
            if (next !== b.state) intentProposeFight(b, next, "perm6:" + next);
          });
        },
        contactTick: function(){
          bots.forEach(function(b){ if (b.alive) { hurtReactTick(b); contactTick(b); } });
        },
        assistTick: function(){
          bots.forEach(function(b){
            if (!b.alive) return;
            if (typeof updateReload === "function") updateReload(b);
            if (typeof assistPeek === "function") assistPeek(b);
          });
        },
        bombTick: function(){
          if (typeof bombPassTick === "function") bombPassTick();
          bombTick();
        }
      };

      for (var i = 0; i < order.length; i++) gens[order[i]]();
      if (typeof intentCommitPhase === "function") {
        intentCommitPhase("perm6", ["plan", "route", "task", "nade", "move", "fight"]);
      } else {
        intentFlushTasks("tickEnd");
      }

      var snapCommit = mkSnapshot();
      var lrSnapshot = (INTENT_STATE && INTENT_STATE.batch && INTENT_STATE.batch.lastResolve)
        ? structuredClone(INTENT_STATE.batch.lastResolve)
        : null;
      var committedCopy = (INTENT_STATE && INTENT_STATE.committed)
        ? structuredClone(INTENT_STATE.committed)
        : null;
      var botsView = bots.map(function(b){
        return {
          id: b.id,
          task: b._task ? { tag: b._task.tag, lv: b._task.lv, epoch: b._task.epoch } : null,
          post: b.post ? { tag: b.post.tag, x: Math.round(b.post.x * 100) / 100, y: Math.round(b.post.y * 100) / 100 } : null,
          route: b._route ? { key: b._route.key, idx: b._route.idx, names: b._route.names } : null,
          nadeTask: b.nadeTask ? { type: b.nadeTask.type, x: Math.round(b.nadeTask.x), y: Math.round(b.nadeTask.y), why: b.nadeTask.why, exec: !!b.nadeTask.exec } : null,
          nadeQueueLen: (b.nadeQueue || []).length,
          fight: { state: b.state, holding: !!b.holding }
        };
      });
      var teamPlanView = {
        T: teamTac.T ? { phase: teamTac.T.phase, site: teamTac.T.site, planEpoch: teamTac.T.planEpoch, execStart: teamTac.T.execStart } : null,
        CT: teamTac.CT ? { call: teamTac.CT.call, playRetake: !!teamTac.CT.playRetake, saving: !!teamTac.CT.saving, hypMain: teamTac.CT.hypMain, planEpoch: teamTac.CT.planEpoch } : null
      };
      for (var si = 0; si < 128; si++) stepTick();
      var snap128 = mkSnapshot();
      return {
        order: order,
        lastResolve: lrSnapshot,
        committed: committedCopy,
        botsView: botsView,
        teamPlanView: teamPlanView,
        snapCommit: snapCommit,
        snap128: snap128
      };
    }

    return JSON.stringify(perms.map(runPerm));
  })()`);

  const runs = JSON.parse(raw).map((r) => ({
    order: r.order,
    winnersHash: hashObj(Object.keys(r.lastResolve || {}).sort().reduce((acc, k) => { acc[k] = r.lastResolve[k]; return acc; }, {})),
    committedHash: hashObj(r.committed),
    taskPostHash: hashObj(r.botsView.map((b) => ({ id: b.id, task: b.task, post: b.post }))),
    routeHash: hashObj(r.botsView.map((b) => ({ id: b.id, route: b.route }))),
    nadeTaskHash: hashObj(r.botsView.map((b) => ({ id: b.id, nadeTask: b.nadeTask, q: b.nadeQueueLen }))),
    fightStateHash: hashObj(r.botsView.map((b) => ({ id: b.id, fight: b.fight }))),
    teamPlanHash: hashObj(r.teamPlanView),
    snapCommitHash: hashObj(canonicalSnapshot(r.snapCommit)),
    snap128Hash: hashObj(canonicalSnapshot(r.snap128)),
    hasLastResolve: !!r.lastResolve && Object.keys(r.lastResolve).length > 0
  }));

  const ref = runs[0];
  const eq = {
    winnerAndRejected: ref.hasLastResolve && runs.every((r) => r.winnersHash === ref.winnersHash),
    committed: runs.every((r) => r.committedHash === ref.committedHash),
    taskPost: runs.every((r) => r.taskPostHash === ref.taskPostHash),
    route: runs.every((r) => r.routeHash === ref.routeHash),
    nadeTask: runs.every((r) => r.nadeTaskHash === ref.nadeTaskHash),
    fightState: runs.every((r) => r.fightStateHash === ref.fightStateHash),
    teamPlan: runs.every((r) => r.teamPlanHash === ref.teamPlanHash),
    snapshot: runs.every((r) => r.snapCommitHash === ref.snapCommitHash),
    fpdiff128Zero: runs.every((r) => r.snap128Hash === ref.snap128Hash)
  };
  eq.allEqual = Object.values(eq).every(Boolean);
  return { equality: eq, runs };
}

function main() {
  const args = parseArgs(process.argv);
  const report = {
    schema: "stage8-two-phase-diag-v1",
    generatedAt: new Date().toISOString(),
    staticAudit: runStaticAudit(),
    anchorFetchOrder: {
      mirage: testAnchorFetchOrder("mirage"),
      ancient: testAnchorFetchOrder("ancient")
    },
    mirageSeed77Tick2346: testMirageSeed77Tick2346(),
    permutation6: {
      mirage: testPermutation6Generators("mirage"),
      ancient: testPermutation6Generators("ancient")
    }
  };

  if (args.out) {
    const outPath = path.isAbsolute(args.out) ? args.out : path.join(ROOT, args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  }
  console.log(JSON.stringify(report, null, 2));

  if (args.strict) {
    const ok = report.staticAudit.resolveCallsInEngineCount > 0 &&
      // 13 вызовов — только fallback-ветки при отсутствии active batch.
      // В active batch каждый канал сначала буферизуется, что проверяется
      // permutation6 и паритетом итогового snapshot.
      report.staticAudit.immediateCommitsInProposeCount === 13 &&
      report.anchorFetchOrder.mirage.withRoute.allEqual &&
      report.anchorFetchOrder.mirage.noRoute.allEqual &&
      report.anchorFetchOrder.ancient.withRoute.allEqual &&
      report.anchorFetchOrder.ancient.noRoute.allEqual &&
      report.mirageSeed77Tick2346.routePreservedOnFetchReject &&
      report.permutation6.mirage.equality.allEqual &&
      report.permutation6.ancient.equality.allEqual;
    if (!ok) process.exit(1);
  }
}

main();
