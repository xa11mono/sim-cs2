#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(ROOT, "rebuild", "v654-audit", "match100");
fs.mkdirSync(OUT_DIR, { recursive: true });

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

// 1. Проверка нулевого влияния DLOG.dec + LOOKDBG на детерминизм (2000 тиков)
const cOff = loadCore("mirage");
cOff.ev(`freshMatch(100); DLOG.dec.on = false; LOOKDBG.on = false; for(var i = 0; i < 2000; i++) stepTick();`);
const hOff = digestState(cOff.ev);

const { ev } = loadCore("mirage");
ev(`freshMatch(100); DLOG.dec.on = true; LOOKDBG.on = true; for(var i = 0; i < 2000; i++) stepTick();`);
const hOn = digestState(ev);
if (hOff !== hOn) {
  console.error("PARITY_ERROR: DLOG.dec/LOOKDBG altered simulation!", { hOff, hOn });
  process.exit(1);
}

// Продолжаем с перезапуска на том же ядре 0..30500 в один прогон
const { ev: runEv } = loadCore("mirage");
const result = runEv(`(function(){
  freshMatch(100);
  DLOG.dec.on = true;
  DLOG.dec.max = 8000;
  LOOKDBG.on = true;

  var TARGET_TICKS = {
    1217:1, 1300:1, 1500:1, 1700:1, 2005:1, 3992:1, 4024:1, 4100:1, 4620:1, 4660:1, 4700:1,
    6961:1, 7248:1, 8357:1, 8820:1, 8900:1, 8950:1, 10000:1, 10600:1, 12250:1, 12393:1,
    13021:1, 13263:1, 13494:1, 15354:1, 16086:1, 16120:1, 19746:1, 20216:1,
    22000:1, 22294:1, 22691:1, 27397:1, 27482:1, 27600:1, 27736:1, 28184:1, 29050:1, 29168:1, 29200:1
  };
  var WINDOWS = [
    ["EP01_stairs", 1210, 1710, 15],
    ["EP02_air2005", 1995, 2020, 1],
    ["EP03_climb4024", 3985, 4110, 5],
    ["EP04_pickup4600", 4595, 4705, 5],
    ["EP10_11_nades", 6950, 7265, 10],
    ["EP12_15_swap_idle", 8345, 8960, 15],
    ["EP16_fetch_flash", 9980, 10620, 20],
    ["EP17_22_postplant", 12230, 12410, 10],
    ["EP23_26_look_molly", 13010, 13510, 10],
    ["EP24_wall15354", 15340, 15370, 2],
    ["EP18_19_splitA", 16070, 16220, 10],
    ["EP27_endhunt_pick", 19730, 20230, 15],
    ["EP05_28_save_he", 21990, 22710, 20],
    ["EP20_25_mid_conn", 27380, 27750, 15],
    ["EP06_box28184", 28170, 28200, 2],
    ["EP07_stuck29168", 28990, 29210, 10]
  ];

  var rounds = [];
  var curRoundRec = null;
  var prevRound = -1;
  var firstPlantCaptured = false;
  var firstPlantTick = null;
  var windowSamples = {};
  WINDOWS.forEach(function(w){ windowSamples[w[0]] = []; });
  windowSamples.FIRST_PLANT = [];

  var voiceEvents = [];
  var killEvents = [];
  var c4Drops = [];
  var stairsJumps = [];
  var prevC4State = null;
  var prevC4Carrier = null;
  var prevPosts = {};
  var prevTasks = {};
  var seenVoiceLen = 0;
  var seenKfLen = 0;

  function roundTimerStr(){
    if(roundState === "freeze"){
      var leftF = Math.max(0, roundStartTime - simTime);
      return "FREEZE " + leftF.toFixed(1) + "s";
    }
    var rem = roundState === "live" && bomb && bomb.state === "planted"
      ? Math.max(0, (bomb.explodeTick - tick) / TICK_HZ)
      : Math.max(0, ROUND_TIME_SEC - (simTime - roundStartTime));
    var mm = Math.floor(rem / 60), ss = Math.floor(rem % 60);
    return mm + ":" + (ss < 10 ? "0" : "") + ss + " (" + rem.toFixed(2) + "s)";
  }

  function compactBot(b, fullDbg){
    var p = pnum(b.id);
    var zn = typeof zoneNameAt === "function" ? zoneNameAt(b.x, b.y, b.z) : null;
    var zn2 = typeof zoneNameAt === "function" ? zoneNameAt(b.x, b.y) : null;
    var na = typeof navAt === "function" ? navAt(b.x, b.y, b.z) : null;
    var na2 = typeof navAt === "function" ? navAt(b.x, b.y) : null;
    var nextNode = (b.path && b.pathIdx < b.path.length) ? b.path[b.pathIdx] : null;
    var out = {
      id: b.id, pnum: p, nick: nick(b.id), team: b.team, role: b.tRole, alive: b.alive, hp: b.hp,
      xyz: [+b.x.toFixed(2), +b.y.toFixed(2), +b.z.toFixed(2)],
      baseXY: b.baseX != null ? [+b.baseX.toFixed(2), +b.baseY.toFixed(2)] : null,
      vel: b._pmotion ? [+b._pmotion.vx.toFixed(1), +b._pmotion.vy.toFixed(1), +b._pmotion.vz.toFixed(1)] : [0,0,0],
      spd: +(b.curSpeed || 0).toFixed(1),
      onGround: b._pmotion ? !!b._pmotion.onGround : null,
      pmContact: b._pmotion ? !!b._pmotion.contact : null,
      crouch: !!b.crouching, walk: !!b.walking, onStairs: !!b.onStairs,
      underV: b._underV != null ? +b._underV.toFixed(2) : null,
      overV: b._overV != null ? +b._overV.toFixed(2) : null,
      zone3: zn, zone2: zn2,
      nav3: na ? {id: na.id, z: +na.z.toFixed(1)} : null,
      nav2: na2 ? {id: na2.id, z: +na2.z.toFixed(1)} : null,
      pathLen: b.path ? b.path.length : 0, pathIdx: b.pathIdx,
      nextNode: nextNode ? (Array.isArray(nextNode) ? nextNode.map(function(v){ return typeof v === "number" ? +v.toFixed(1) : v; }) : nextNode) : null,
      climb: b._climb ? { t0: b._climb.t0, jump: !!b._climb.jump, ph: b._climb.physical ? b._climb.physical.phase : null, air: b._climb.air != null ? +b._climb.air.toFixed(2) : null, from: b._climb.from, to: b._climb.to } : null,
      jump: b._jump || null, fall: b._fall || null,
      post: b.post ? { tag: b.post.tag, x: +b.post.x.toFixed(1), y: +b.post.y.toFixed(1), z: b.post.z != null ? +b.post.z.toFixed(1) : null, dist: +DM.hypot(b.x - b.post.x, b.y - b.post.y).toFixed(1) } : null,
      atPost: !!b.atPost,
      task: b._task ? { kind: b._task.kind, lv: b._task.lv, t0: b._task.t0, ep: b._task.epoch, src: b._task.src } : null,
      nadeTask: b.nadeTask ? { id: b.nadeTask.id, kind: b.nadeTask.kind, dest: b.nadeTask.dest, ph: b.nadeTask.ph, runPh: b.nadeTask.runPh, exu: b.nadeTask.exu, from: b.nadeTask.from } : null,
      nadeQ: b.nadeQueue ? b.nadeQueue.length : 0,
      nades: b.nades ? Object.assign({}, b.nades) : null,
      weapon: b.weapon && b.weapon.key,
      facing: b.facing != null ? +(b.facing * 180 / Math.PI).toFixed(1) : null,
      visFacing: b._visFacing != null ? +(b._visFacing * 180 / Math.PI).toFixed(1) : null,
      aimPitch: b._aimPitch != null ? +b._aimPitch.toFixed(1) : null,
      lookReason: b.lookReason,
      lookTgt: b.lookTarget ? [+b.lookTarget.x.toFixed(1), +b.lookTarget.y.toFixed(1)] : null,
      state: b.state, stuckTicks: b.stuckTicks || 0
    };
    if(fullDbg){
      out.ld = b._ld ? { reason: b._ld.reason, reasonFinal: b._ld.reasonFinal, heldOld: !!b._ld.heldOld, urgent: b._ld.urgent, final: b._ld.final, steps: b._ld.steps } : null;
      out.ldArb = b._ldArb ? b._ldArb.slice(0, 6) : null;
      out.ldPlan = b._ldPlan ? { tick: b._ldPlan.tick, pick: b._ldPlan.pick, why: b._ldPlan.why, cands: b._ldPlan.cands.slice().sort(function(x,y){ return y.sc - x.sc; }).slice(0, 5) } : null;
      out.heard = b.heardSound || null;
      out.lastIntel = b.lastIntel || null;
      out.dlog = typeof dlogOf === "function" ? dlogOf(b, "*").slice(-6) : null;
      var K = TEAMK[b.team] && TEAMK[b.team].know;
      if(K){
        out.teamFoeDied = K.foeDied ? Object.keys(K.foeDied) : null;
        out.teamSeen = K.seen ? K.seen.map(function(s){ return {id:s.id, x:+s.x.toFixed(0), y:+s.y.toFixed(0), t:s.tick}; }) : null;
      }
    }
    return out;
  }

  function compactTac(){
    var tt = teamTac.T;
    if(!tt) return null;
    var exuItems = EXU && EXU.items ? Object.keys(EXU.items).map(function(k){
      var it = EXU.items[k];
      return { id: k, slot: it.slot, type: it.type, dest: it.dest, owner: it.owner, st: it.status || it.st, why: it.why, thrownAt: it.thrownAt, landedAt: it.landedAt };
    }) : null;
    var ep = tt.execPlan;
    return {
      name: tt.tac && tt.tac.name, site: tt.site, phase: tt.phase,
      tempo: typeof tacTempoNow === "function" ? tacTempoNow(tt) : tt.tempo,
      epoch: tt.epoch, execTick: tt.execTick, setupEnd: tt.tac && tt.tac.setupEnd,
      recalls: tt.recalls || [], read: tt.read || null,
      exuState: EXU ? { phase: EXU.phase, goTick: EXU.goTick, waitWhy: EXU.waitWhy } : null,
      epLabel: ep && ep.label,
      epSlots: ep && ep.slots ? ep.slots.map(function(s){ return { tp: s.type, dest: s.dest, owner: s.owner, st: s.status || s.st, why: s.why }; }) : null,
      exuItems: exuItems
    };
  }

  function snapFrame(fullDbg, reason){
    return {
      tick: tick, roundNum: roundNum, timer: roundTimerStr(), roundState: roundState, reason: reason,
      score: Object.assign({}, score),
      bomb: bomb ? { state: bomb.state, site: bomb.site, x: +bomb.x.toFixed(1), y: +bomb.y.toFixed(1), z: bomb.z != null ? +bomb.z.toFixed(1) : null, carrier: bomb.carrier ? bomb.carrier.id : null, plantTick: bomb.plantTick, explodeTick: bomb.explodeTick, tacDrop: !!bomb.tacticalDrop } : null,
      tacT: compactTac(),
      smokes: smokes.map(function(s){ return { x:+s.x.toFixed(0), y:+s.y.toFixed(0), z:s.z, born:s.born, until:s.until }; }),
      fires: fires.map(function(f){ return { x:+f.x.toFixed(0), y:+f.y.toFixed(0), z:f.z, born:f.born, until:f.until }; }),
      bots: bots.map(function(b){ return compactBot(b, fullDbg); })
    };
  }

  for(var stepI = 0; stepI < 30500; stepI++){
    stepTick();
    if(roundNum !== prevRound){
      if(curRoundRec){
        curRoundRec.endTick = tick - 1;
        curRoundRec.winner = score;
        rounds.push(curRoundRec);
      }
      prevRound = roundNum;
      curRoundRec = {
        roundNum: roundNum, startTick: tick,
        sides: Object.assign({}, SIDE_TEAM),
        tacName: teamTac.T && teamTac.T.tac ? teamTac.T.tac.name : null,
        site: teamTac.T ? teamTac.T.site : null,
        tempo: teamTac.T && typeof tacTempoNow === "function" ? tacTempoNow(teamTac.T) : null,
        plantTick: null, recalls: [], firstExu: null
      };
    }
    if(curRoundRec && teamTac.T && teamTac.T.recalls && teamTac.T.recalls.length > curRoundRec.recalls.length){
      curRoundRec.recalls = teamTac.T.recalls.slice();
    }
    if(curRoundRec && EXU && !curRoundRec.firstExu && EXU.items && Object.keys(EXU.items).length){
      curRoundRec.firstExu = compactTac();
    }
    if(bomb && bomb.state === "planted" && curRoundRec && !curRoundRec.plantTick){
      curRoundRec.plantTick = tick;
      if(!firstPlantCaptured){
        firstPlantCaptured = true;
        firstPlantTick = tick;
      }
    }

    // Новые голосовые/киллфид события
    if(typeof VOICE_FEED !== "undefined" && VOICE_FEED.length > seenVoiceLen){
      for(var vi = seenVoiceLen; vi < VOICE_FEED.length; vi++){
        var ve = VOICE_FEED[vi];
        voiceEvents.push({ tick: ve.tick || tick, r: roundNum, by: ve.by, pnum: ve.by ? pnum(ve.by) : null, nick: ve.by ? nick(ve.by) : null, team: ve.team, txt: ve.text || ve.t || ve.msg });
      }
      seenVoiceLen = VOICE_FEED.length;
    }
    if(typeof KF_FEED !== "undefined" && KF_FEED.length > seenKfLen){
      for(var ki = seenKfLen; ki < KF_FEED.length; ki++){
        var ke = KF_FEED[ki];
        killEvents.push({ tick: ke.tick || tick, r: roundNum, k: ke.k, v: ke.v, w: ke.w, wall: !!ke.wall, smoke: !!ke.smoke, blind: !!ke.blind });
      }
      seenKfLen = KF_FEED.length;
    }

    // Сбросы бомбы
    var c4Id = bomb && bomb.carrier ? bomb.carrier.id : null;
    var c4St = bomb ? bomb.state : null;
    if((prevC4Carrier !== c4Id || prevC4State !== c4St) && roundState === "live"){
      c4Drops.push({ tick: tick, r: roundNum, from: prevC4Carrier, to: c4Id, prevSt: prevC4State, st: c4St, tacDrop: !!(bomb && bomb.tacticalDrop), x: bomb ? +bomb.x.toFixed(0) : null, y: bomb ? +bomb.y.toFixed(0) : null });
    }
    prevC4Carrier = c4Id; prevC4State = c4St;

    // Прыжки по лестницам / ступеням
    bots.forEach(function(b){
      if(b.alive && b.onStairs && (b._jump || (b._climb && b._climb.jump))){
        if(stairsJumps.length === 0 || stairsJumps[stairsJumps.length - 1].bot !== b.id || tick - stairsJumps[stairsJumps.length - 1].tick > 32){
          stairsJumps.push({ tick: tick, r: roundNum, bot: b.id, pnum: pnum(b.id), nick: nick(b.id), z: +b.z.toFixed(1), climb: !!b._climb, jump: !!b._jump, pathIdx: b.pathIdx });
        }
      }
    });

    // Точечные окна и плант
    var isTarget = !!TARGET_TICKS[tick];
    for(var wi = 0; wi < WINDOWS.length; wi++){
      var W = WINDOWS[wi];
      if(tick >= W[1] && tick <= W[2]){
        if(isTarget || tick === W[1] || tick === W[2] || (tick - W[1]) % W[3] === 0){
          windowSamples[W[0]].push(snapFrame(isTarget, isTarget ? "exact_tick" : "window_step"));
        }
      }
    }
    if(firstPlantTick && tick >= firstPlantTick - 15 && tick <= firstPlantTick + 15){
      if(tick === firstPlantTick - 15 || tick === firstPlantTick - 1 || tick === firstPlantTick || tick === firstPlantTick + 2 || tick === firstPlantTick + 15){
        windowSamples.FIRST_PLANT.push(snapFrame(false, "first_plant"));
      }
    }
  }
  if(curRoundRec){ curRoundRec.endTick = tick; rounds.push(curRoundRec); }

  return {
    meta: {
      matchNum: 100, endTick: tick, parityOk: true, parityHash: "${hOn}",
      players: bots.map(function(b, i){ return { idx: i, id: b.id, team: b.team, pnum: pnum(b.id), nick: nick(b.id) }; }),
      dlogViolations: DLOG.dec.violations.slice(0, 200),
      dlogTotalViols: DLOG.dec.violations.length,
      probSummary: typeof PROB !== "undefined" ? { n: PROB.n, sub: PROB.sub, totalEv: PROB.ev ? PROB.ev.length : 0, evSample: PROB.ev ? PROB.ev.slice(0, 60) : [] } : null
    },
    rounds: rounds,
    voiceEvents: voiceEvents,
    killEvents: killEvents,
    c4Drops: c4Drops,
    stairsJumpsCount: stairsJumps.length,
    stairsJumpsSample: stairsJumps.slice(0, 80),
    windows: windowSamples
  };
})()`);

const outPath = path.join(OUT_DIR, "MATCH100_BASELINE_TRACE.json");
fs.writeFileSync(outPath, JSON.stringify(result, null, 2));
console.log(JSON.stringify({
  saved: path.relative(ROOT, outPath),
  sizeKB: Math.round(fs.statSync(outPath).size / 1024),
  rounds: result.rounds.length,
  firstPlantTick: result.windows.FIRST_PLANT.length ? result.windows.FIRST_PLANT.map(x => x.tick) : [],
  voiceCount: result.voiceEvents.length,
  killCount: result.killEvents.length,
  c4Transitions: result.c4Drops.length,
  stairsJumps: result.stairsJumpsCount,
  dlogViols: result.meta.dlogTotalViols
}, null, 2));
