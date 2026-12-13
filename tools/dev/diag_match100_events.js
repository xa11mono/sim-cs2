#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_PATH = path.join(ROOT, "rebuild", "v654-audit", "match100", "MATCH100_EVENTS_LOG.json");

function loadCore(mapName = "mirage") {
  const src = fs.readFileSync(path.join(ROOT, "dist", `core-${mapName}.js`), "utf8");
  const ctx = {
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
  ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx; ctx.document = undefined;
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: `core-${mapName}.js` });
  return { ev: ctx.__ev, ctx };
}

function digestState(ev) {
  const snap = ev(`(function(){ return { tick: tick, roundNum: roundNum, bots: bots.map(function(b){ return [b.id, b.x, b.y, b.z, b.facing, b.hp, b.state, b.post && b.post.tag]; }) }; })()`);
  return crypto.createHash("sha256").update(JSON.stringify(snap)).digest("hex").slice(0, 16);
}

// 1. Check parity with SIM_SHOW = true vs false at t=2000
const cBase = loadCore("mirage");
cBase.ev(`freshMatch(100); DLOG.dec.on = false; LOOKDBG.on = false; SIM_SHOW = false; for(var i = 0; i < 2000; i++) stepTick();`);
const hBase = digestState(cBase.ev);

const cShow = loadCore("mirage");
cShow.ev(`freshMatch(100); DLOG.dec.on = false; LOOKDBG.on = false; SIM_SHOW = true; for(var i = 0; i < 2000; i++) stepTick();`);
const hShow = digestState(cShow.ev);

const paritySimShow = (hBase === hShow);
console.log("SIM_SHOW parity:", { hBase, hShow, paritySimShow });

// 2. Run 0..30500 capturing all simEvOn events + EXU state at round boundaries + ecBuildTacticState
const { ev } = loadCore("mirage");
const eventsLog = ev(`(function(){
  freshMatch(100);
  DLOG.dec.on = false;
  LOOKDBG.on = false;
  SIM_SHOW = ${paritySimShow ? "true" : "false"};

  var voices = [];
  var kills = [];
  var logs = [];
  var exuEvents = [];
  var recalls = [];
  var throws = [];
  var dets = [];
  var heDamages = [];
  var roundExuSnaps = [];
  var tick8357Snap = null;
  var firstPlantSnap = null;

  simEvOn("voiceFeed", function(ph, A){
    if(ph !== "in") return;
    var team = A[0], who = A[1], text = A[2], kind = A[3];
    voices.push({
      tick: tick, r: roundNum, state: roundState,
      team: team, who: who, whoNick: who ? (typeof nick === "function" ? nick(who) : who) : null,
      rawText: String(text || ""),
      shownText: typeof nickify === "function" ? nickify(String(text || "")) : String(text || ""),
      kind: kind || null
    });
  });

  simEvOn("feedKill", function(ph, A){
    if(ph !== "in") return;
    var att = A[0], vic = A[1], w = A[2], hs = A[3], mods = A[4] || {};
    kills.push({
      tick: tick, r: roundNum,
      att: att ? att.id : null, attNick: att ? nick(att.id) : null, attTeam: att ? att.team : null,
      vic: vic ? vic.id : null, vicNick: vic ? nick(vic.id) : null, vicTeam: vic ? vic.team : null,
      weapon: String(w || ""), hs: !!hs,
      vicXyz: vic ? [+vic.x.toFixed(1), +vic.y.toFixed(1), +vic.z.toFixed(1)] : null,
      smoke: !!mods.smoke, wall: !!(mods.wall || mods.wallbang), blind: !!mods.blind, inair: !!mods.inair, tk: !!mods.tk
    });
  });

  simEvOn("logEvent", function(ph, A){
    if(ph !== "in") return;
    logs.push({ tick: tick, r: roundNum, st: roundState, text: nickify(String(A[0] || "")), isKill: !!A[1] });
  });

  simEvOn("exuEv", function(ph, A){
    if(ph !== "in") return;
    var kind = A[0], it = A[1], extra = A[2];
    exuEvents.push({
      tick: tick, r: roundNum, st: roundState, kind: kind,
      id: it ? it.id : null, slot: it ? it.slot : null, type: it ? it.type : null,
      dest: it ? it.dest : null, owner: it ? it.owner : null,
      status: it ? (it.status || it.st) : null,
      why: it ? it.why : null, thrownAt: it ? it.thrownAt : null,
      extra: extra != null ? extra : null
    });
  });

  simEvOn("tSetSite", function(ph, A){
    if(ph !== "in" && A[0]) return;
    recalls.push({ tick: tick, r: roundNum, from: A[0] ? A[0].site : null, to: A[1] });
  });

  simEvOn("throwNade", function(ph, A, res){
    if(ph === "out" && A[0]){
      throws.push({
        tick: tick, r: roundNum, bot: A[0].id, type: A[1], ok: !!res,
        tx: Math.round(A[2]||0), ty: Math.round(A[3]||0), lob: !!A[4], why: A[5] || null
      });
    }
  });

  simEvOn("detonate", function(ph, A){
    var n = A[0];
    if(ph === "in" && n){
      dets.push({
        tick: tick, r: roundNum, type: n.type,
        owner: n.owner || (n.thrower && n.thrower.id) || null,
        xyz: [+(n.x||0).toFixed(1), +(n.y||0).toFixed(1), +(n.z||0).toFixed(1)],
        why: n.why || null
      });
    }
  });

  simEvOn("applyDamage", function(ph, A, res){
    var att = A[0], vic = A[1], dmg = A[2], src = A[3];
    if(ph === "out" && vic && (src === "HE" || (src && String(src).indexOf("HE") >= 0) || (tick >= 22600 && tick <= 22750))){
      heDamages.push({
        tick: tick, r: roundNum, att: att ? att.id : null, vic: vic.id,
        dmg: +(+dmg||0).toFixed(1), src: src,
        vicXyz: [+vic.x.toFixed(1), +vic.y.toFixed(1), +vic.z.toFixed(1)],
        vicHpAfter: vic.hp
      });
    }
  });

  var lastR = -1, lastTacName = null, lastExuHash = "";
  function snapExuState(tag){
    var tt = typeof teamTac !== "undefined" ? teamTac.T : null;
    var ex = typeof EXU !== "undefined" ? EXU : null;
    var ep = tt && tt.execPlan;
    return {
      tag: tag, tick: tick, r: roundNum, state: roundState,
      tacT: tt ? {
        name: tt.tac && tt.tac.name, site: tt.site, phase: tt.phase,
        tempo: typeof tacTempoNow === "function" ? tacTempoNow(tt) : tt.tempo,
        execTick: tt.execTick, epoch: tt.epoch, read: tt.read || null,
        epLabel: ep && ep.label,
        epSlots: ep && ep.slots ? ep.slots.map(function(s){ return { tp: s.type, dest: s.dest, owner: s.owner, st: s.status || s.st, why: s.why }; }) : null
      } : null,
      exu: ex ? {
        phase: ex.phase, goTick: ex.goTick, waitWhy: ex.waitWhy,
        items: ex.items ? Object.keys(ex.items).map(function(k){
          var x = ex.items[k];
          return {
            id: k, slot: x.slot, type: x.type, dest: x.dest, owner: x.owner,
            status: x.status || x.st || null, thrownAt: x.thrownAt || null,
            landedAt: x.landedAt || null, why: x.why || null
          };
        }) : []
      } : null
    };
  }

  for(var t = 0; t < 30500; t++){
    stepTick();
    var tt = typeof teamTac !== "undefined" ? teamTac.T : null;
    var tName = tt && tt.tac ? tt.tac.name : null;
    if(roundNum !== lastR){
      lastR = roundNum;
      lastTacName = tName;
      roundExuSnaps.push(snapExuState("roundStart_t" + tick));
    } else if(tName !== lastTacName){
      lastTacName = tName;
      roundExuSnaps.push(snapExuState("tacChange_t" + tick));
    }
    if(tick === 8300 || tick === 8357 || tick === 8360 || tick === 8400){
      if(!tick8357Snap) tick8357Snap = [];
      tick8357Snap.push(snapExuState("w8357_t" + tick));
    }
    if(EXU && EXU.items){
      var curH = JSON.stringify(Object.keys(EXU.items).map(function(k){ var x = EXU.items[k]; return [k, x.owner, x.status||x.st, x.thrownAt]; }));
      if(curH !== lastExuHash){
        lastExuHash = curH;
        if(roundNum === 2 && tick >= 7000 && tick <= 9500){
          if(!tick8357Snap) tick8357Snap = [];
          tick8357Snap.push(snapExuState("exuDiff_t" + tick));
        }
      }
    }
    if(!firstPlantSnap && bomb && bomb.state === "planted"){
      firstPlantSnap = {
        tick: tick, r: roundNum, planter: bomb.planter || null,
        xyz: [+(bomb.x||0).toFixed(1), +(bomb.y||0).toFixed(1), +(bomb.z||0).toFixed(1)],
        bots: bots.map(function(b){ return {id:b.id, team:b.team, alive:b.alive, x:+b.x.toFixed(1), y:+b.y.toFixed(1), z:+b.z.toFixed(1), post:b.post&&b.post.tag}; })
      };
    }
  }

  return {
    meta: { matchNum: 100, endTick: tick, paritySimShow: ${paritySimShow}, simEvErrs: simEvIn.errs || [] },
    voicesCount: voices.length,
    killsCount: kills.length,
    logsCount: logs.length,
    exuEventsCount: exuEvents.length,
    throwsCount: throws.length,
    detsCount: dets.length,
    roundExuSnaps: roundExuSnaps,
    tick8357Snap: tick8357Snap,
    firstPlantSnap: firstPlantSnap,
    recalls: recalls,
    heDamages: heDamages,
    voices: voices,
    kills: kills,
    logs: logs,
    exuEvents: exuEvents,
    throws: throws,
    dets: dets
  };
})()`);

fs.writeFileSync(OUT_PATH, JSON.stringify(eventsLog, null, 2), "utf8");
console.log("Saved", OUT_PATH, {
  voices: eventsLog.voicesCount,
  kills: eventsLog.killsCount,
  logs: eventsLog.logsCount,
  exuEvents: eventsLog.exuEventsCount,
  throws: eventsLog.throwsCount,
  dets: eventsLog.detsCount,
  heDamages: eventsLog.heDamages.length,
  roundExuSnaps: eventsLog.roundExuSnaps.length,
  errs: eventsLog.meta.simEvErrs
});
