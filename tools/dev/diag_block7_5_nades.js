#!/usr/bin/env node
"use strict";
// Унифицированная неинвазивная диагностика жизненного цикла командных раскидок (Блок 7.5).
// Режимы:
//   --mode=single  --map=mirage|ancient --seed=100 --ticks=30500 [--until-match-end] [--out=file.json]
//   --mode=5win    [--out=BLOCK7_5_BASELINE_5WIN.json]   (запускает 5 окон отдельными дочерними процессами)
//   --mode=full    [--ticks=260000] [--out=BLOCK7_5_BASELINE_FULLMATCH.json] (Mirage#100 и Ancient#120 до конца матча)
//   --mode=parity  [--map=mirage --seed=100 --ticks=15000] (проверяет нулевое влияние simEvOn на симуляцию)

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");

function fileSha256(absPath) {
  try {
    if (!fs.existsSync(absPath)) return null;
    return crypto.createHash("sha256").update(fs.readFileSync(absPath)).digest("hex");
  } catch (e) {
    return null;
  }
}

function parseArgs(argv) {
  const out = {
    mode: "single",
    map: "mirage",
    seed: 100,
    ticks: null,
    untilMatchEnd: false,
    coreDir: "dist",
    outPath: null
  };
  for (const a of argv) {
    if (a.startsWith("--mode=")) out.mode = a.slice(7);
    else if (a.startsWith("--map=")) out.map = a.slice(6);
    else if (a.startsWith("--seed=")) out.seed = parseInt(a.slice(7), 10) || 100;
    else if (a.startsWith("--ticks=")) out.ticks = Math.max(200, parseInt(a.slice(8), 10) || 30500);
    else if (a === "--until-match-end") out.untilMatchEnd = true;
    else if (a.startsWith("--core-dir=")) out.coreDir = a.slice(11);
    else if (a.startsWith("--out=")) out.outPath = a.slice(6);
  }
  if (out.ticks == null) out.ticks = out.mode === "full" ? 260000 : 30500;
  return out;
}

function getGitMeta() {
  try {
    const sha = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();
    const porcelain = execFileSync("git", ["status", "--porcelain"], { cwd: ROOT, encoding: "utf8" }).trim();
    const trackedDirty = porcelain.split(/\r?\n/).filter(l => l && !l.startsWith("??")).length > 0;
    return { gitSha: sha, gitDirty: trackedDirty };
  } catch (e) {
    return { gitSha: "unknown", gitDirty: null };
  }
}

function getManifestMeta(coreDir, mapHint) {
  const candidates = [
    path.join(ROOT, "rebuild", "v654-audit", "V654_BUILD_MANIFEST.json"),
    path.join(ROOT, "dist", "build-manifest.json"),
    path.join(ROOT, "rebuild", "gen", "build_manifest.json")
  ];
  let m = null;
  let manifestPath = null;
  for (const mp of candidates) {
    try {
      if (fs.existsSync(mp)) {
        m = JSON.parse(fs.readFileSync(mp, "utf8"));
        manifestPath = path.relative(ROOT, mp).replace(/\\/g, "/");
        break;
      }
    } catch (e) {}
  }
  const arts = (m && m.artifacts) || {};
  const coreMir = arts["dist/core-mirage.js"] || {};
  const coreAnc = arts["dist/core-ancient.js"] || {};
  const inputs = (m && m.inputs) || {};
  const mapCorePath = mapHint
    ? (path.isAbsolute(coreDir || "dist") ? path.join(coreDir, `core-${mapHint}.js`) : path.join(ROOT, coreDir || "dist", `core-${mapHint}.js`))
    : null;
  return {
    manifestPath,
    manifestGitSha: m && m.git ? m.git.commitShort : null,
    mkBuildSha: (coreMir.mkBuildSha || coreAnc.mkBuildSha || (m && (m.buildSha || m.sha || m.mkBuildSha)) || null),
    mapSha: {
      mirage: coreMir.mapSha || (inputs.mirage_nades_ai && inputs.mirage_nades_ai.sha256) || null,
      ancient: coreAnc.mapSha || (inputs.ancient_nades_ai && inputs.ancient_nades_ai.sha256) || null
    },
    wasmSha256: inputs.wasm ? inputs.wasm.sha256 : null,
    coreFileSha256: {
      mirage: coreMir.sha256 || fileSha256(path.join(ROOT, coreDir || "dist", "core-mirage.js")),
      ancient: coreAnc.sha256 || fileSha256(path.join(ROOT, coreDir || "dist", "core-ancient.js")),
      active: mapCorePath ? fileSha256(mapCorePath) : null
    }
  };
}

function loadCore(mapName, coreDir) {
  const fullPath = path.isAbsolute(coreDir)
    ? path.join(coreDir, `core-${mapName}.js`)
    : path.join(ROOT, coreDir, `core-${mapName}.js`);
  const src = fs.readFileSync(fullPath, "utf8");
  const ctx = {
    console, Math, Date, JSON, Array, Object, Number, String, Boolean, RegExp, Map, Set,
    Error, TypeError, RangeError, Float32Array, Float64Array, Int32Array, Uint8Array,
    Uint16Array, Uint32Array, Int16Array, Int8Array, ArrayBuffer, DataView, Buffer,
    structuredClone, TextEncoder, TextDecoder, URL, WebAssembly,
    atob: (s) => Buffer.from(s, "base64").toString("binary"),
    btoa: (s) => Buffer.from(s, "binary").toString("base64"),
    parseInt, parseFloat, isNaN, isFinite, Infinity, NaN, undefined,
    performance: { now: () => Date.now() },
    setTimeout: () => 0, clearTimeout: () => {}
  };
  ctx.window = ctx;
  ctx.self = ctx;
  ctx.globalThis = ctx;
  ctx.document = undefined;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return ctx.__ev;
}

function runParityCheck(mapName, seed, ticks, coreDir) {
  function runOnce(withSubs) {
    const ev = loadCore(mapName, coreDir);
    return JSON.parse(ev(`(function(){
      if(${withSubs ? "true" : "false"} && typeof simEvOn === "function"){
        window.__cnt = {th:0, det:0, exu:0, kf:0, vf:0};
        simEvOn("throwNade", function(ph, A, res){ if(ph === "out" && res) window.__cnt.th++; });
        simEvOn("detonate", function(ph){ if(ph === "in") window.__cnt.det++; });
        simEvOn("exuEv", function(ph){ if(ph === "in") window.__cnt.exu++; });
        simEvOn("feedKill", function(ph){ if(ph === "in") window.__cnt.kf++; });
        simEvOn("voiceFeed", function(ph){ if(ph === "in") window.__cnt.vf++; });
        simEvOn("endRound", function(ph){ if(ph === "in") window.__cnt.er = (window.__cnt.er||0)+1; });
      }
      freshMatch(${seed});
      var m0 = matchNum;
      for(var i = 0; i < ${ticks}; i++){
        stepTick();
        if(matchNum !== m0) break;
      }
      var snap = {
        tick: tick, matchNum: matchNum, roundNum: roundNum, roundState: roundState,
        score: Object.assign({}, score),
        exu: typeof EXU !== "undefined" && EXU ? {k: EXU.k, n: EXU.n, keys: Object.keys(EXU.items).length, ev: EXU.ev.length} : null,
        bots: bots.map(function(b){
          return {
            id: b.id, alive: b.alive, hp: b.hp, x: Math.round(b.x*1000), y: Math.round(b.y*1000),
            z: b.z != null ? Math.round(b.z*1000) : null, facing: Math.round((b.facing||0)*10000),
            money: b.money, kills: b.kills, deaths: b.deaths,
            post: b.post ? b.post.tag : null, nade: b.nadeTask ? b.nadeTask.type : null
          };
        }),
        cnt: window.__cnt || null
      };
      return JSON.stringify(snap);
    })()`));
  }
  const off = runOnce(false);
  const on = runOnce(true);
  const { cnt, ...onState } = on;
  const { cnt: _c0, ...offState } = off;
  const parityMatch = JSON.stringify(offState) === JSON.stringify(onState);
  return { map: mapName, seed, ticks, parityMatch, subsCounts: cnt, offState, onState };
}

function classifyCause(why) {
  const s = String(why || "");
  if (!s) return "unknown";
  if (/замена на альтернативный лайнап/.test(s)) return "tech:alt_lineup_false_fail";
  if (/навесом не ложится/.test(s)) return "tech:postplant_lob_fail";
  if (/нет события броска/.test(s)) return "tech:missing_throw_event";
  if (/перебито задачей/.test(s)) return "tech:task_conflict";
  if (/переколл|смена плана/.test(s)) return "plan:replan_or_recall";
  if (/исполнитель погиб|погиб|мёртв/.test(s)) return "game:executor_died";
  if (/контакт|враг рядом|перебито боем/.test(s)) return "game:combat_contact";
  if (/бомба уже заложена/.test(s)) return "game:bomb_planted";
  if (/сайт взят|точка позади/.test(s)) return "game:site_taken_or_behind";
  if (/дым уже стоит/.test(s)) return "game:smoke_already_up";
  if (/endround|конец раунда/.test(s)) return "game:round_ended";
  if (/не дошёл до точки броска|срок|не дойти/.test(s)) return "game:timeout_or_unreachable";
  if (/нет гранаты/.test(s)) return "game:no_nade";
  if (/уже переназначали|некому/.test(s)) return "game:no_backup";
  return "other:" + s;
}

function runSingle(mapName, seed, maxTicks, untilMatchEnd, coreDir) {
  const ev = loadCore(mapName, coreDir);
  const tStart = Date.now();
  const raw = JSON.parse(ev(`(function(){
    var STATS = {
      throwNadeCalls: 0, throwNadeOk: 0, throwByType: {},
      detonations: 0, detByType: {},
      voices: 0, kills: 0,
      exuEvTotal: 0, exuEvByKind: {},
      failEventsTotal: 0, failEventReasons: {},
      reassignEvents: 0, altReplaceEvents: 0, cancelEvents: 0, voidEvents: 0, dropEvents: 0,
      altLineupNoteEnds: 0,
      ppAttempts: 0, ppOk: 0, ppEndedNoThrow: 0, ppPending: 0,
      ppEndedReasons: {}, ppSmokeDeclined: 0,
      ppFails: [], ppSnapshots: []
    };
    var ppActiveTasks = {};
    if(typeof simEvOn === "function"){
      simEvOn("resetNades", function(ph, A){
        if(ph === "in" && A && A[0]){
          STATS.ppSmokeDeclined += (A[0].ppSmokeDeclined || 0);
        }
      });
      simEvOn("throwNade", function(ph, A, res){
        if(ph === "in"){ STATS.throwNadeCalls++; }
        if(ph === "out"){
          var tp = A && A[1];
          if(res){
            STATS.throwNadeOk++;
            STATS.throwByType[tp] = (STATS.throwByType[tp] || 0) + 1;
            var b = A && A[0];
            if(b && b.nadeTask && (/^T\\.pp\\./.test(String(b.nadeTask.bkey || "")) || b.nadeTask.goal === "postplant_delay" || A[5] === "пост-плант: отрезать подход CT")){
              var pkOk = roundNum + ":" + b.id + ":" + b.nadeTask.start;
              if(!ppPrevSeen[pkOk]){ ppPrevSeen[pkOk] = 1; STATS.ppAttempts++; }
              if(!ppActiveTasks[pkOk]) ppActiveTasks[pkOk] = { status: "ok" };
              else ppActiveTasks[pkOk].status = "ok";
              STATS.ppOk++;
            }
          }
        }
      });
      simEvOn("detonate", function(ph, A){
        if(ph === "in"){
          STATS.detonations++;
          var n = A && A[0];
          if(n && n.type) STATS.detByType[n.type] = (STATS.detByType[n.type] || 0) + 1;
        }
      });
      simEvOn("feedKill", function(ph){ if(ph === "in") STATS.kills++; });
      simEvOn("voiceFeed", function(ph){ if(ph === "in") STATS.voices++; });
      simEvOn("nadeTaskEnd", function(ph, A){
        if(ph !== "in") return;
        var b = A && A[0], why = A && A[1];
        if(why === "замена на альтернативный лайнап") STATS.altLineupNoteEnds++;
        if(b && b.nadeTask && (b.nadeTask.goal === "postplant_delay" || /^T\\.pp\\./.test(String(b.nadeTask.bkey || "")) || b.nadeTask.why === "пост-плант: отрезать подход CT")){
          var pkEnd = roundNum + ":" + b.id + ":" + b.nadeTask.start;
          var stEnd = ppActiveTasks[pkEnd];
          if(!stEnd || stEnd.status === "pending"){
            if(!ppPrevSeen[pkEnd]){ ppPrevSeen[pkEnd] = 1; STATS.ppAttempts++; }
            if(!stEnd) ppActiveTasks[pkEnd] = { status: "ended_no_throw", why: why || "unknown" };
            else { stEnd.status = "ended_no_throw"; stEnd.why = why || "unknown"; }
            STATS.ppEndedNoThrow++;
            var rKey = why || "unknown";
            STATS.ppEndedReasons[rKey] = (STATS.ppEndedReasons[rKey] || 0) + 1;
          }
          if(why === "навесом не ложится" || why === "нет точки броска" || why === "враг рядом" || why === "попытка в прямой видимости" || /не долетит/.test(String(why || ""))){
            var tgt = {x: b.nadeTask.x, y: b.nadeTask.y, z: b.nadeTask.z};
            var bz0 = b.z != null ? b.z : visFloorAt(b.x, b.y);
            var tz0 = tgt.z != null ? tgt.z : visFloorAt(tgt.x, tgt.y, bz0);
            STATS.ppFails.push({
              tick: tick, round: roundNum, bot: b.id, why: why,
              bx: Math.round(b.x), by: Math.round(b.y), bz: Math.round(bz0),
              tx: Math.round(tgt.x), ty: Math.round(tgt.y), tz: Math.round(tz0),
              dist: Math.round(DM.hypot(tgt.x - b.x, tgt.y - b.y)),
              hasLOS: !!hasLOS(b.x, b.y, tgt.x, tgt.y, bz0, tz0),
              crossesWall: typeof crossesWall === "function" ? !!crossesWall(b.x, b.y, tgt.x, tgt.y) : null,
              nadeLands: typeof nadeLands === "function" ? !!nadeLands("smoke", b.x, b.y, bz0, tgt.x, tgt.y) : null,
              nadeFailLast: typeof NADE_FAIL !== "undefined" ? NADE_FAIL : null,
              nadeFcLast: typeof NADE_FC !== "undefined" ? NADE_FC : null
            });
          }
        }
      });
      simEvOn("exuEv", function(ph, A){
        if(ph !== "in") return;
        var kind = A && A[0], it = A && A[1], extra = (A && A[2]) || {};
        STATS.exuEvTotal++;
        STATS.exuEvByKind[kind] = (STATS.exuEvByKind[kind] || 0) + 1;
        if(kind === "fail"){
          STATS.failEventsTotal++;
          var rw = extra.why || (it && it.failWhy) || "unknown";
          STATS.failEventReasons[rw] = (STATS.failEventReasons[rw] || 0) + 1;
        }
        if(kind === "reassign") STATS.reassignEvents++;
        if(kind === "alt_replace") STATS.altReplaceEvents++;
        if(kind === "cancel") STATS.cancelEvents++;
        if(kind === "void") STATS.voidEvents++;
        if(kind === "drop") STATS.dropEvents++;
        var eidKey = it && it.id != null ? (roundNum + ":" + it.id) : null;
        if(eidKey && exuRecs[eidKey]){
          exuRecs[eidKey].events.push({t: tick, kind: kind, owner: it.owner || null, state: it.state, stage: it.stage, why: extra.why || null});
        } else if(eidKey){
          pendingEvs[eidKey] = pendingEvs[eidKey] || [];
          pendingEvs[eidKey].push({t: tick, kind: kind, owner: it ? it.owner : null, state: it ? it.state : null, stage: it ? it.stage : null, why: extra.why || null});
        }
      });
    }

    var rounds = [];
    var freezeChecks = [];
    var exuRecs = {};
    var pendingEvs = {};
    var exuOrder = [];
    var comboRecs = {};
    var comboOrder = [];
    var conflictActive = {};
    var conflictEpisodes = [];
    var sameSiteSwitches = [];
    var altSameTickFails = [];
    var prevTacSnap = null;
    var prevRoundEndLogged = 0;

    function curRoundObj(r){
      while(rounds.length < r){
        var rn = rounds.length + 1;
        rounds.push({
          round: rn, completed: false, winner: null, reason: null,
          startTick: tick, endTick: null, siteInitial: null, tacInitial: null,
          tacSwitches: [], recalls: 0, ppSmokeDeclinedDelta: 0
        });
      }
      return rounds[r - 1];
    }

    if(typeof simEvOn === "function"){
      simEvOn("resetRound", function(ph){
        if(ph === "out" && roundNum >= 2){
          var exObj = (typeof EXU !== "undefined" && EXU) ? EXU : null;
          var itemIds = exObj && exObj.items ? Object.keys(exObj.items) : [];
          freezeChecks.push({
            round: roundNum,
            tick: tick,
            roundState: roundState,
            exuKey: exObj ? exObj.k : null,
            expectedKey: matchNum + ":" + roundNum,
            itemsCount: itemIds.length,
            evCount: exObj && exObj.ev ? exObj.ev.length : 0,
            leaked: !!(exObj && (itemIds.length > 0 || (exObj.ev && exObj.ev.length > 0) || (exObj.k !== matchNum + ":" + roundNum)))
          });
        }
        if(ph === "out"){
          var ro = curRoundObj(roundNum);
          ro.startTick = tick;
          ro.siteInitial = (typeof teamTac !== "undefined" && teamTac.T) ? teamTac.T.site : null;
          ro.tacInitial = (typeof teamTac !== "undefined" && teamTac.T && teamTac.T.tac) ? teamTac.T.tac.id : null;
          prevTacSnap = ro.tacInitial ? {round: roundNum, site: ro.siteInitial, tacId: ro.tacInitial, style: teamTac.T.tac.style, epoch: teamTac.T.planEpoch || 1} : null;
        }
      });
      simEvOn("endRound", function(ph, A){
        if(ph !== "in") return;
        var ro = curRoundObj(roundNum);
        ro.completed = true;
        ro.winner = A && A[0];
        ro.reason = A && A[1];
        ro.endTick = tick;
        prevRoundEndLogged = roundNum;
      });
    }

    freshMatch(${seed});
    var m0 = matchNum;
    curRoundObj(1).startTick = 0;
    curRoundObj(1).siteInitial = teamTac.T ? teamTac.T.site : null;
    curRoundObj(1).tacInitial = (teamTac.T && teamTac.T.tac) ? teamTac.T.tac.id : null;
    prevTacSnap = (teamTac.T && teamTac.T.tac) ? {round: 1, site: teamTac.T.site, tacId: teamTac.T.tac.id, style: teamTac.T.tac.style, epoch: teamTac.T.planEpoch || 1} : null;

    var tickDts = [];
    var executedTicks = 0;
    var ppPrevSeen = {};

    function snapshotExuAndCombos(){
      var kCur = matchNum + ":" + roundNum;
      var E = (typeof EXU !== "undefined" && EXU && EXU.k === kCur) ? EXU : null;
      var tt = typeof teamTac !== "undefined" ? teamTac.T : null;
      var ro = curRoundObj(roundNum);

      // Отслеживание пост-плант попыток
      bots.forEach(function(b){
        if(b.team === "T" && b.alive && b.nadeTask && (b.nadeTask.goal === "postplant_delay" || /^T\\.pp\\./.test(String(b.nadeTask.bkey || "")) || b.nadeTask.why === "пост-плант: отрезать подход CT")){
          var pk = roundNum + ":" + b.id + ":" + b.nadeTask.start;
          if(!ppPrevSeen[pk]){
            ppPrevSeen[pk] = 1;
            if(!ppActiveTasks[pk]) ppActiveTasks[pk] = { status: "pending" };
            STATS.ppAttempts++;
            var bz0 = b.z != null ? b.z : visFloorAt(b.x, b.y);
            var tz0 = b.nadeTask.z != null ? b.nadeTask.z : visFloorAt(b.nadeTask.x, b.nadeTask.y, bz0);
            STATS.ppSnapshots.push({
              tick: tick, round: roundNum, bot: b.id, site: tt ? tt.site : null,
              bx: Math.round(b.x), by: Math.round(b.y), bz: Math.round(bz0),
              tx: Math.round(b.nadeTask.x), ty: Math.round(b.nadeTask.y), tz: Math.round(tz0),
              hasLOS: !!hasLOS(b.x, b.y, b.nadeTask.x, b.nadeTask.y, bz0, tz0),
              crossesWall: typeof crossesWall === "function" ? !!crossesWall(b.x, b.y, b.nadeTask.x, b.nadeTask.y) : null,
              nadeLands: typeof nadeLands === "function" ? !!nadeLands("smoke", b.x, b.y, bz0, b.nadeTask.x, b.nadeTask.y) : null
            });
          }
        }
      });

      if(E && E.items){
        for(var idStr in E.items){
          var it = E.items[idStr];
          if(!it) continue;
          var key = roundNum + ":" + it.id;
          var rec = exuRecs[key];
          if(!rec){
            rec = exuRecs[key] = {
              key: key, round: roundNum, id: it.id, gid: it.grenade_instance_id || null,
              site: it.site, type: it.type, why: it.why, comboId: it.comboId || null,
              tacId: it.tacId || null, planEpoch: it.planEpoch != null ? it.planEpoch : 1,
              crit: !!it.crit, mode: it.mode || null,
              ownerInitial: it.owner, ownerFinal: it.owner,
              createdTick: it.at != null ? it.at : tick,
              finalState: it.state, finalStage: it.stage,
              voided: !!it.voided,
              voidAt: it.voidAt != null ? it.voidAt : null,
              voidWhy: it.voidWhy || null,
              prevStateBeforeVoid: it.prevStateBeforeVoid || null,
              re: it.re || 0, altCount: it.altCount || 0,
              failWhy: it.failWhy || null, goneWhy: it.goneWhy || null, cancelWhy: it.cancelWhy || null,
              thrownAt: it.thrownAt != null ? it.thrownAt : null,
              detAt: it.detAt != null ? it.detAt : null,
              effectAt: it.effectAt != null ? it.effectAt : null,
              usedAt: it.usedAt != null ? it.usedAt : null,
              initialFailCause: null,
              transitions: [],
              events: pendingEvs[key] || []
            };
            delete pendingEvs[key];
            exuOrder.push(key);
            rec.transitions.push({t: tick, state: it.state, stage: it.stage, voided: !!it.voided, owner: it.owner, luId: it.luId || null});
          } else {
            var last = rec.transitions[rec.transitions.length - 1];
            if(!last || last.state !== it.state || last.stage !== it.stage || last.voided !== !!it.voided || last.owner !== it.owner || last.luId !== (it.luId || null)){
              rec.transitions.push({t: tick, state: it.state, stage: it.stage, voided: !!it.voided, owner: it.owner, luId: it.luId || null, why: it.failWhy || it.cancelWhy || it.goneWhy || it.voidWhy || null});
            }
            rec.ownerFinal = it.owner;
            rec.finalState = it.state;
            rec.finalStage = it.stage;
            rec.voided = rec.voided || !!it.voided;
            if(it.voidAt != null) rec.voidAt = it.voidAt;
            if(it.voidWhy) rec.voidWhy = it.voidWhy;
            if(it.prevStateBeforeVoid) rec.prevStateBeforeVoid = it.prevStateBeforeVoid;
            if(it.planEpoch != null) rec.planEpoch = it.planEpoch;
            if(it.tacId) rec.tacId = it.tacId;
            rec.re = Math.max(rec.re, it.re || 0);
            rec.altCount = Math.max(rec.altCount, it.altCount || 0);
            if(it.failWhy && !rec.initialFailCause) rec.initialFailCause = it.failWhy;
            rec.failWhy = it.failWhy || rec.failWhy;
            rec.goneWhy = it.goneWhy || rec.goneWhy;
            rec.cancelWhy = it.cancelWhy || rec.cancelWhy;
            if(it.thrownAt != null) rec.thrownAt = it.thrownAt;
            if(it.detAt != null) rec.detAt = it.detAt;
            if(it.effectAt != null) rec.effectAt = it.effectAt;
            if(it.usedAt != null) rec.usedAt = it.usedAt;
          }
        }
      }

      if(tt && tt.tac){
        if(prevTacSnap && prevTacSnap.round === roundNum && tt.tac.id !== prevTacSnap.tacId){
          var sameSite = tt.site === prevTacSnap.site && (tt.planEpoch || 1) === prevTacSnap.epoch;
          var sw = {
            round: roundNum, tick: tick, site: tt.site, sameSite: sameSite,
            oldTac: prevTacSnap.tacId, newTac: tt.tac.id,
            oldStyle: prevTacSnap.style, newStyle: tt.tac.style,
            dropObserved: false, liveExuAtSwitch: 0, epSlotsAfter16: null
          };
          if(E && E.items){
            for(var kSw in E.items) if(E.items[kSw] && !E.items[kSw].voided && E.items[kSw].site === tt.site && E.items[kSw].state !== "void" && E.items[kSw].state !== "failed" && E.items[kSw].state !== "cancelled") sw.liveExuAtSwitch++;
          }
          ro.tacSwitches.push(sw);
          if(sameSite) sameSiteSwitches.push(sw);
          prevTacSnap = {round: roundNum, site: tt.site, tacId: tt.tac.id, style: tt.tac.style, epoch: tt.planEpoch || 1};
        }
        // Проверка потери слотов _execPlan в ближайшие 16-24 тиков после односайтового переключения
        for(var si = 0; si < sameSiteSwitches.length; si++){
          var ssw = sameSiteSwitches[si];
          if(ssw.round === roundNum && tick >= ssw.tick + 16 && tick <= ssw.tick + 24 && ssw.epSlotsAfter16 == null){
            var epNowS = tt._execPlan;
            var epLenS = (epNowS && Array.isArray(epNowS.slots)) ? epNowS.slots.length : 0;
            var liveExuS = 0;
            if(E && E.items) for(var ks2 in E.items) if(E.items[ks2] && !E.items[ks2].voided && E.items[ks2].site === tt.site && E.items[ks2].state === "assigned") liveExuS++;
            ssw.epSlotsAfter16 = epLenS;
            ssw.liveExuAfter16 = liveExuS;
            if(liveExuS > 0 && epLenS === 0) ssw.dropObserved = true;
          }
        }

        // Комбо-инстансы (уникальные по round + epoch + comboId + site)
        var ci = tt.comboIntent;
        var ep = tt._execPlan;
        var cid = (ep && ep.comboId) || (ci && ci.comboId) || null;
        if(cid){
          var ck = roundNum + ":" + (tt.planEpoch || 1) + ":" + tt.site + ":" + cid;
          var crec = comboRecs[ck];
          if(!crec){
            crec = comboRecs[ck] = {
              key: ck, round: roundNum, epoch: tt.planEpoch || 1, site: tt.site,
              tacId: tt.tac.id, tacStyle: tt.tac.style,
              comboId: cid, label: (ep && ep.label) || (ci && ci.label) || cid,
              mode: (ep && ep.mode) || (ci && ci.mode) || tt.tac.style,
              variant: (ep && ep.variant) || (ci && ci.variant) || "full",
              catalogSlots: (ep && ep.catalogSlots) || (ci && ci.catalogSlots) || (ci && ci.slots ? ci.slots.length : 0),
              targetSlots: (ep && ep.targetSlots) || (ci && ci.slots ? ci.slots.length : 0),
              requiredSlots: (ep && ep.requiredSlots != null) ? ep.requiredSlots : ((ci && ci.requiredSlots != null) ? ci.requiredSlots : 0),
              optionalSlots: (ep && ep.optionalSlots != null) ? ep.optionalSlots : ((ci && ci.optionalSlots != null) ? ci.optionalSlots : 0),
              plannedExecTick: tt.execTick != null ? tt.execTick : null,
              execStartTick: tt.execStart != null ? tt.execStart : null,
              epBuilt: !!(ep && ep.comboId === cid),
              maxEpSlots: (ep && ep.slots) ? ep.slots.length : 0,
              voided: false, cancelled: false
            };
            comboOrder.push(ck);
          } else {
            if(tt.execTick != null && crec.plannedExecTick == null) crec.plannedExecTick = tt.execTick;
            if(tt.execStart != null && crec.execStartTick == null) crec.execStartTick = tt.execStart;
            if(ep && ep.comboId === cid){
              crec.epBuilt = true;
              if(ep.variant) crec.variant = ep.variant;
              if(ep.catalogSlots) crec.catalogSlots = Math.max(crec.catalogSlots || 0, ep.catalogSlots);
              if(ep.targetSlots) crec.targetSlots = Math.max(crec.targetSlots || 0, ep.targetSlots);
              if(ep.requiredSlots != null && !crec.requiredSlots) crec.requiredSlots = ep.requiredSlots;
              if(ep.optionalSlots != null && !crec.optionalSlots) crec.optionalSlots = ep.optionalSlots;
              if(Array.isArray(ep.slots) && ep.slots.length > crec.maxEpSlots) crec.maxEpSlots = ep.slots.length;
            }
          }
        }
      }

      // Конкурирующие задачи (b.nadeTask.exec + несовместимый b.post.tag)
      bots.forEach(function(b){
        if(b.team !== "T" || !b.alive) {
          if(conflictActive[b.id]){ conflictEpisodes.push(conflictActive[b.id]); delete conflictActive[b.id]; }
          return;
        }
        var nt = b.nadeTask;
        var isExecN = !!(nt && (nt.exec || nt.comboId));
        var pt = b.post && b.post.tag ? String(b.post.tag) : "";
        var okPost = !pt || taskProp(pt, "lineupTask") || /^(utilWait|utilHold|smokeLine|bombWait|rushFollow|stage)/.test(pt);
        var isHardConflict = isExecN && pt && !okPost && /^(plantspot|fetch|flee|save|defuse|stopplant|antidefuse)$/.test(pt);
        if(isHardConflict){
          var ca = conflictActive[b.id];
          if(!ca || ca.postTag !== pt || ca.round !== roundNum || ca.exuId !== nt.exu){
            if(ca) conflictEpisodes.push(ca);
            conflictActive[b.id] = {
              round: roundNum, bot: b.id, postTag: pt, exuId: nt.exu,
              nadeWhy: nt.why || "", startTick: tick, endTick: tick, len: 1
            };
          } else {
            ca.endTick = tick;
            ca.len++;
          }
        } else if(conflictActive[b.id]){
          conflictEpisodes.push(conflictActive[b.id]);
          delete conflictActive[b.id];
        }
      });
    }

    for(var i = 0; i < ${maxTicks}; i++){
      var t0 = performance.now();
      stepTick();
      var t1 = performance.now();
      tickDts.push(t1 - t0);
      executedTicks++;
      if(matchNum !== m0 || roundState === "matchover"){ break; }
      snapshotExuAndCombos();
    }
    for(var ckClose in conflictActive){ conflictEpisodes.push(conflictActive[ckClose]); }

    var finishedMatch = (matchNum !== m0 || roundState === "matchover");
    var stoppedByCap = !finishedMatch && ${untilMatchEnd ? "true" : "false"};

    // Агрегация EXU.items
    var exuItems = exuOrder.map(function(k){
      var r = exuRecs[k];
      var ro = rounds[r.round - 1];
      r.incompleteRound = !(ro && ro.completed);
      var failEvs = r.events.filter(function(e){ return e.kind === "fail"; });
      r.failEventCount = failEvs.length;
      r.failEventReasonsList = failEvs.map(function(e){ return e.why; });
      if(!r.initialFailCause && failEvs.length) r.initialFailCause = failEvs[0].why;
      delete r.events; // компактнее в JSON; transitions остаётся
      return r;
    });

    // Финализируем счётчик отклонённых и незакрытых пост-плант смоков
    var curDecl = (typeof nadeFlags !== "undefined" && nadeFlags && nadeFlags.ppSmokeDeclined) ? nadeFlags.ppSmokeDeclined : 0;
    STATS.ppSmokeDeclined += curDecl;
    var ppPend = 0;
    for(var pkRem in ppActiveTasks){
      if(ppActiveTasks[pkRem] && ppActiveTasks[pkRem].status === "pending") ppPend++;
    }
    STATS.ppPending = ppPend;

    // Привязка EXU.items к комбо строго по (round, comboId, site, epoch)
    var naiComboCat = {};
    if(typeof naiCombosAll === "function"){
      try {
        (naiCombosAll() || []).forEach(function(nc){ if(nc && nc.id) naiComboCat[nc.id] = nc; });
      } catch(eNai) {}
    } else if(typeof MAP !== "undefined" && MAP && Array.isArray(MAP.naiCombos)){
      MAP.naiCombos.forEach(function(nc){ if(nc && nc.id) naiComboCat[nc.id] = nc; });
    }
    var combos = comboOrder.map(function(ck){
      var c = comboRecs[ck];
      var catEntry = naiComboCat[c.comboId] || null;
      var catalogN = c.catalogSlots || (catEntry && Array.isArray(catEntry.slots) ? catEntry.slots.length : 0) || c.targetSlots || 0;
      var targetN = c.targetSlots || catalogN;
      var reqN = c.requiredSlots || (catEntry && Array.isArray(catEntry.slots) ? catEntry.slots.filter(function(s){ return s && (s.req || s.crit || s.required || s.type === "smoke"); }).length : 0) || targetN;
      var optN = Math.max(0, catalogN - reqN);
      var items = exuItems.filter(function(it){
        return it.round === c.round && it.comboId === c.comboId && it.site === c.site && ((it.planEpoch || 1) === (c.epoch || 1));
      });
      var activeItems = items.filter(function(it){ return !it.voided; });
      var evalItems = activeItems.length > 0 ? activeItems : items;
      var thrownOrReady = evalItems.filter(function(it){ return it.thrownAt != null || it.finalState === "ready" || it.finalState === "forming" || it.finalState === "flying"; }).length;
      var readyCnt = evalItems.filter(function(it){ return it.finalState === "ready" || it.finalState === "forming"; }).length;
      var failedCnt = evalItems.filter(function(it){ return it.finalState === "failed"; }).length;
      var cancelledCnt = evalItems.filter(function(it){ return it.finalState === "cancelled" || it.finalState === "void"; }).length;
      var voidedCnt = items.filter(function(it){ return !!it.voided || it.finalState === "void"; }).length;
      var roC = rounds[c.round - 1];
      var incomplete = !(roC && roC.completed);
      var allVoidedByRecall = items.length > 0 && activeItems.length === 0;
      var outcome = "not_started";
      if(items.length === 0){
        outcome = incomplete ? "incomplete" : "not_started";
      } else if(allVoidedByRecall){
        outcome = thrownOrReady > 0 && failedCnt === 0 ? "partial" : "cancelled";
      } else if(thrownOrReady >= evalItems.length && failedCnt === 0 && cancelledCnt === 0){
        if(catalogN > 0 && thrownOrReady >= catalogN && c.variant === "full"){
          outcome = "full";
        } else if(thrownOrReady > 0){
          outcome = "reduced_ok";
        }
      } else if(thrownOrReady > 0){
        outcome = "partial";
      } else if(cancelledCnt === evalItems.length){
        outcome = "cancelled";
      } else if(failedCnt > 0){
        outcome = "failed";
      } else if(incomplete){
        outcome = "incomplete";
      }
      c.catalogSlots = catalogN;
      c.targetSlots = targetN;
      c.requiredSlots = reqN;
      c.optionalSlots = optN;
      c.itemCount = items.length;
      c.assignedSlots = evalItems.length;
      c.readySlots = readyCnt;
      c.thrownOrReady = thrownOrReady;
      c.readyCount = readyCnt;
      c.failedSlots = failedCnt;
      c.failedCount = failedCnt;
      c.cancelledSlots = cancelledCnt;
      c.cancelledCount = cancelledCnt;
      c.voidedSlots = voidedCnt;
      c.voided = voidedCnt > 0;
      c.outcome = outcome;
      c.incompleteRound = incomplete;
      return c;
    });

    // DLOG арбитра
    var arbViol = { conflicting: 0, sameTick: 0, oscABA: 0, staleEpoch: 0 };
    if(typeof DLOG !== "undefined" && DLOG){
      if(Array.isArray(DLOG.violations)){
        DLOG.violations.forEach(function(v){
          if(!v) return;
          if(v.type === "MULTI_TASK_WRITE_IN_TICK"){
            arbViol.sameTick++;
            if(v.conflicting) arbViol.conflicting++;
          }
          if(v.type === "TASK_OSC_ABA") arbViol.oscABA++;
          if(v.type === "STALE_EPOCH_TASK") arbViol.staleEpoch++;
        });
      }
    }

    // Расчёт перцентилей времени тика
    var sortedDt = tickDts.slice().sort(function(a, b){ return a - b; });
    var sumDt = 0; for(var di = 0; di < sortedDt.length; di++) sumDt += sortedDt[di];
    var p = function(q){ return sortedDt.length ? sortedDt[Math.min(sortedDt.length - 1, Math.floor(q * (sortedDt.length - 1)))] : 0; };

    return JSON.stringify({
      map: "${mapName}", seed: ${seed}, maxTicks: ${maxTicks},
      executedTicks: executedTicks, endTick: tick,
      finishedMatch: finishedMatch, stoppedByCap: stoppedByCap,
      score: Object.assign({}, score),
      roundsTotal: rounds.length,
      completedRounds: rounds.filter(function(r){ return r.completed; }).length,
      rounds: rounds,
      stats: STATS,
      ppSmokeDeclinedTotal: STATS.ppSmokeDeclined,
      coreIdentity: (typeof coreIdentity === "function" ? coreIdentity() : null),
      freezeChecks: freezeChecks,
      freezeExuLeaks: freezeChecks.filter(function(f){ return f.leaked; }).length,
      exuItems: exuItems,
      combos: combos,
      sameSiteSwitches: sameSiteSwitches,
      conflictEpisodes: conflictEpisodes,
      arbViol: arbViol,
      perf: {
        avgTickMs: sortedDt.length ? +(sumDt / sortedDt.length).toFixed(4) : 0,
        p95TickMs: +p(0.95).toFixed(4),
        p99TickMs: +p(0.99).toFixed(4),
        maxTickMs: +p(1).toFixed(4)
      }
    });
  })()`));

  // Постобработка в Node: группировки, причины и расхождение failEvents vs failedItems
  const byState = {};
  const voidedByPrevState = {};
  const voidedByFinalState = {};
  let voidedTotal = 0;
  const finalFailByCause = {};
  const failClassCounts = { game: 0, tech: 0, plan: 0, other: 0 };
  const multiFailItems = [];
  for (const it of raw.exuItems) {
    byState[it.finalState] = (byState[it.finalState] || 0) + 1;
    if (it.voided) {
      voidedTotal++;
      const ps = it.prevStateBeforeVoid || "unknown";
      voidedByPrevState[ps] = (voidedByPrevState[ps] || 0) + 1;
      voidedByFinalState[it.finalState] = (voidedByFinalState[it.finalState] || 0) + 1;
    }
    if (it.failEventCount >= 2 || (it.failEventCount >= 1 && it.finalState !== "failed")) {
      multiFailItems.push({
        round: it.round, id: it.id, why: it.why, re: it.re,
        finalState: it.finalState, failEventCount: it.failEventCount,
        failEventReasons: it.failEventReasonsList, transitions: it.transitions
      });
    }
    if (it.finalState === "failed") {
      const rw = it.failWhy || it.initialFailCause || "unknown";
      finalFailByCause[rw] = (finalFailByCause[rw] || 0) + 1;
      const cl = classifyCause(rw);
      if (cl.startsWith("game:")) failClassCounts.game++;
      else if (cl.startsWith("tech:")) failClassCounts.tech++;
      else if (cl.startsWith("plan:")) failClassCounts.plan++;
      else failClassCounts.other++;
    }
  }
  const altFalseFails = raw.exuItems.filter(it =>
    it.failEventReasonsList && it.failEventReasonsList.some(r => /замена на альтернативный лайнап/.test(String(r)))
  ).length;

  raw.wallMs = Date.now() - tStart;
  raw.summary = {
    exuItemsTotal: raw.exuItems.length,
    exuByFinalState: byState,
    exuVoidedSummary: {
      voidedTotal,
      byPrevState: voidedByPrevState,
      byFinalStateAfterVoid: voidedByFinalState
    },
    failEventsTotal: raw.stats.failEventsTotal,
    finalFailedItems: byState.failed || 0,
    failEventsVsItemsDiscrepancy: raw.stats.failEventsTotal - (byState.failed || 0),
    multiFailOrRecoveredItems: multiFailItems,
    finalFailByCause,
    failClassCounts,
    altFalseFails,
    altReplaceEvents: raw.stats.altReplaceEvents,
    altLineupNoteEnds: raw.stats.altLineupNoteEnds,
    sameSiteSwitchCount: raw.sameSiteSwitches.length,
    sameSiteReplanDrops: raw.sameSiteSwitches.filter(s => s.dropObserved).length,
    conflictEpisodesCount: raw.conflictEpisodes.length,
    conflictMaxLenTicks: raw.conflictEpisodes.reduce((m, c) => Math.max(m, c.len), 0),
    ppSmokeAttempts: raw.stats.ppAttempts,
    ppSmokeOk: raw.stats.ppOk,
    ppSmokeEndedNoThrow: raw.stats.ppEndedNoThrow,
    ppSmokePending: raw.stats.ppPending,
    ppSmokeEndedReasons: raw.stats.ppEndedReasons,
    ppSmokeFails: raw.stats.ppFails.length,
    ppSmokeDeclined: raw.ppSmokeDeclinedTotal,
    freezeExuLeaks: raw.freezeExuLeaks,
    freezeR2PlusTransitions: raw.freezeChecks.length
  };
  return raw;
}

function runChildSingle(map, seed, ticks, untilMatchEnd, coreDir) {
  const tmp = path.join(ROOT, "rebuild", "v654-audit", "match100", `_tmp_diag_${map}_${seed}.json`);
  const args = [__filename, "--mode=single", `--map=${map}`, `--seed=${seed}`, `--ticks=${ticks}`, `--core-dir=${coreDir}`, `--out=${tmp}`];
  if (untilMatchEnd) args.push("--until-match-end");
  execFileSync(process.execPath, args, { cwd: ROOT, stdio: "inherit", maxBuffer: 64 * 1024 * 1024 });
  const data = JSON.parse(fs.readFileSync(tmp, "utf8"));
  fs.unlinkSync(tmp);
  return data;
}

function aggregateRuns(runs, meta) {
  const tot = {
    windows: runs.length,
    completedRounds: 0,
    throwNadeCalls: 0, throwNadeOk: 0, detonations: 0,
    exuItemsTotal: 0, exuByFinalState: {},
    exuVoidedTotal: 0,
    failEventsTotal: 0, finalFailedItems: 0, failClassCounts: { game: 0, tech: 0, plan: 0, other: 0 },
    freezeExuLeaks: 0, freezeR2PlusTransitions: 0,
    altFalseFails: 0, altReplaceEvents: 0,
    sameSiteSwitchCount: 0, sameSiteReplanDrops: 0,
    conflictEpisodesCount: 0, conflictMaxLenTicks: 0,
    ppSmokeAttempts: 0, ppSmokeOk: 0, ppSmokeEndedNoThrow: 0, ppSmokePending: 0,
    ppSmokeEndedReasons: {}, ppSmokeFails: 0, ppSmokeDeclined: 0,
    combosTotal: 0, combosByOutcome: {}
  };
  for (const r of runs) {
    tot.completedRounds += r.completedRounds;
    tot.throwNadeCalls += r.stats.throwNadeCalls;
    tot.throwNadeOk += r.stats.throwNadeOk;
    tot.detonations += r.stats.detonations;
    tot.exuItemsTotal += r.summary.exuItemsTotal;
    tot.exuVoidedTotal += (r.summary.exuVoidedSummary && r.summary.exuVoidedSummary.voidedTotal) || 0;
    for (const [k, v] of Object.entries(r.summary.exuByFinalState)) tot.exuByFinalState[k] = (tot.exuByFinalState[k] || 0) + v;
    tot.failEventsTotal += r.summary.failEventsTotal;
    tot.finalFailedItems += r.summary.finalFailedItems;
    for (const k of Object.keys(tot.failClassCounts)) tot.failClassCounts[k] += r.summary.failClassCounts[k] || 0;
    tot.freezeExuLeaks += r.summary.freezeExuLeaks;
    tot.freezeR2PlusTransitions += r.summary.freezeR2PlusTransitions;
    tot.altFalseFails += r.summary.altFalseFails;
    tot.altReplaceEvents += r.summary.altReplaceEvents;
    tot.sameSiteSwitchCount += r.summary.sameSiteSwitchCount;
    tot.sameSiteReplanDrops += r.summary.sameSiteReplanDrops;
    tot.conflictEpisodesCount += r.summary.conflictEpisodesCount;
    tot.conflictMaxLenTicks = Math.max(tot.conflictMaxLenTicks, r.summary.conflictMaxLenTicks);
    tot.ppSmokeAttempts += r.summary.ppSmokeAttempts;
    tot.ppSmokeOk += r.summary.ppSmokeOk;
    tot.ppSmokeEndedNoThrow += r.summary.ppSmokeEndedNoThrow || 0;
    tot.ppSmokePending += r.summary.ppSmokePending || 0;
    for (const [rk, rv] of Object.entries(r.summary.ppSmokeEndedReasons || {})) {
      tot.ppSmokeEndedReasons[rk] = (tot.ppSmokeEndedReasons[rk] || 0) + rv;
    }
    tot.ppSmokeFails += r.summary.ppSmokeFails;
    tot.ppSmokeDeclined += r.summary.ppSmokeDeclined;
    tot.combosTotal += r.combos.length;
    for (const c of r.combos) tot.combosByOutcome[c.outcome] = (tot.combosByOutcome[c.outcome] || 0) + 1;
  }
  return { meta, totals: tot, runs };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const gitM = getGitMeta();
  const manM = getManifestMeta(args.coreDir, args.mode === "single" || args.mode === "parity" ? args.map : null);
  const meta = {
    tool: "tools/dev/diag_block7_5_nades.js",
    toolVersion: "7.5.1",
    mode: args.mode,
    args: process.argv.slice(2),
    gitSha: gitM.gitSha,
    gitDirty: gitM.gitDirty,
    manifestPath: manM.manifestPath,
    manifestGitSha: manM.manifestGitSha,
    mkBuildSha: manM.mkBuildSha,
    coreFileSha256: manM.coreFileSha256,
    mapSha: manM.mapSha,
    wasmSha256: manM.wasmSha256,
    coreDir: args.coreDir,
    timestamp: new Date().toISOString()
  };

  let res;
  if (args.mode === "parity") {
    res = { meta, parity: runParityCheck(args.map, args.seed, args.ticks, args.coreDir) };
  } else if (args.mode === "single") {
    res = runSingle(args.map, args.seed, args.ticks, args.untilMatchEnd, args.coreDir);
    res.meta = meta;
  } else if (args.mode === "5win") {
    const specs = [
      { map: "mirage", seed: 100, ticks: 30500 },
      { map: "mirage", seed: 77, ticks: 15000 },
      { map: "mirage", seed: 120, ticks: 15000 },
      { map: "ancient", seed: 120, ticks: 20000 },
      { map: "ancient", seed: 77, ticks: 15000 }
    ];
    const runs = specs.map(s => runChildSingle(s.map, s.seed, s.ticks, false, args.coreDir));
    res = aggregateRuns(runs, { ...meta, specs });
  } else if (args.mode === "full") {
    const specs = [
      { map: "mirage", seed: 100, ticks: args.ticks || 260000 },
      { map: "ancient", seed: 120, ticks: args.ticks || 260000 }
    ];
    const runs = specs.map(s => runChildSingle(s.map, s.seed, s.ticks, true, args.coreDir));
    res = aggregateRuns(runs, { ...meta, specs, untilMatchEnd: true });
  } else if (args.mode === "extra") {
    const specs = [
      { map: "mirage", seed: 101, ticks: 18000 },
      { map: "ancient", seed: 101, ticks: 18000 }
    ];
    const runs = specs.map(s => runChildSingle(s.map, s.seed, s.ticks, false, args.coreDir));
    res = aggregateRuns(runs, { ...meta, specs });
  } else {
    throw new Error("Unknown mode: " + args.mode);
  }

  const outJson = JSON.stringify(res, null, 2);
  if (args.outPath) {
    const absOut = path.isAbsolute(args.outPath) ? args.outPath : path.join(ROOT, args.outPath);
    fs.mkdirSync(path.dirname(absOut), { recursive: true });
    fs.writeFileSync(absOut, outJson, "utf8");
    console.log("WROTE:", path.relative(ROOT, absOut));
  }
  if (args.mode === "parity") {
    console.log("PARITY:", JSON.stringify({ parityMatch: res.parity.parityMatch, subsCounts: res.parity.subsCounts }));
  } else if (res.totals) {
    console.log("TOTALS:", JSON.stringify(res.totals));
  } else if (res.summary) {
    console.log("SUMMARY:", JSON.stringify(res.summary));
  }
}

main();
