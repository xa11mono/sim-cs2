#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const { load } = require(path.resolve(__dirname, "../node/core_run.js"));

const ROOT = path.resolve(__dirname, "../..");
const outPath = process.argv[2] || path.join(ROOT, "rebuild/perf-audit/v653_baseline/v652_baseline_metrics.json");

function benchJumps(EV, mapName) {
  return EV(`(function(){
    freshMatch(1);
    while(roundState !== "live") stepTick();
    if(typeof laddersBuild === "function" && (!LADDERS || !LADDERS.length)) laddersBuild();
    var geom = m3(), trace = nadeTraceFn();
    // 1. LADDERS (climbs.json)
    var lad = (typeof LADDERS !== "undefined" && LADDERS) ? LADDERS.filter(function(L){ return L && L.up; }) : [];
    var ladOk = 0, ladFail = [];
    for(var i = 0; i < lad.length; i++){
      var L = lad[i];
      var b = bots[0];
      var fz = m3FloorAt(geom, L.lo.x, L.lo.y, L.lo.z + 18);
      var startZ = fz != null ? fz : L.lo.z;
      b.x = b.baseX = b.px = L.lo.x; b.y = b.baseY = b.py = L.lo.y; b.z = startZ;
      b._pmotion = null; b.walking = false; b.crouching = false; b.nadeTask = null; b.planting = false; b.defusing = false;
      var st = physicalMotionStart(b, geom, trace);
      var first = st && st.onGround ? planPhysicalJump(b, st, L.mid || L.hi, geom, trace) : null;
      var second = (first && L.mid) ? planPhysicalJump(b, first.land, L.hi, geom, trace) : null;
      var ok = !!(first && (!L.mid || second));
      if(ok) ladOk++;
      else ladFail.push({
        from: L.lo.area, to: L.hi.area,
        dz: +(L.hi.z - startZ).toFixed(1),
        onGround: !!(st && st.onGround),
        step1: !!first,
        step2: L.mid ? !!second : null
      });
    }
    // 2. NAV_GAPS (run vs walk)
    var gaps = (typeof NAV_GAPS !== "undefined" && NAV_GAPS) ? NAV_GAPS : [];
    var gapRunOk = 0, gapWalkOk = 0, gapFailRun = [];
    for(var g = 0; g < gaps.length; g++){
      var G = gaps[g];
      if(!G || !G.a || !G.b) continue;
      var b = bots[0];
      var fzG = m3FloorAt(geom, G.a.x, G.a.y, G.a.z + 18);
      var sZG = fzG != null ? fzG : G.a.z;
      for(var w = 0; w < 2; w++){
        b.x = b.baseX = b.px = G.a.x; b.y = b.baseY = b.py = G.a.y; b.z = sZG;
        b._pmotion = null; b.walking = !!w; b.crouching = false; b.nadeTask = null;
        var stG = physicalMotionStart(b, geom, trace);
        var gp = stG && stG.onGround ? planPhysicalJump(b, stG, G.b, geom, trace) : null;
        if(w === 0){ if(gp) gapRunOk++; else gapFailRun.push({ from: G.a.area, to: G.b.area, dz: +(G.b.z - sZG).toFixed(1) }); }
        else { if(gp) gapWalkOk++; }
      }
    }
    // 3. Test Hole & Vent crouch clearance if mirage
    var holeWall = null, ventWall = null;
    if(typeof navPlayerWall === "function" && "${mapName}" === "mirage"){
      holeWall = navPlayerWall(745, 1075, -164, 768, 1075, -164);
      ventWall = navPlayerWall(830, 750, -52, 830, 820, -52);
    }
    // 4. Test jump with active nadeTask on step-up edge (mark 12)
    var srcMove = typeof recoverPhysicalRoute === "function" ? recoverPhysicalRoute.toString() : "";
    var srcLevels = typeof ladderTick === "function" ? ladderTick.toString() : "";
    var nadeClimbBlocked = srcLevels.indexOf("!bot.nadeTask&&") >= 0 || srcLevels.indexOf("!bot.nadeTask ") >= 0 || srcMove.indexOf("!bot.nadeTask") >= 0;
    return {
      laddersTotal: lad.length, laddersOk: ladOk, laddersFailSample: ladFail.slice(0, 10),
      gapsTotal: gaps.length, gapRunOk: gapRunOk, gapWalkOk: gapWalkOk, gapFailRun: gapFailRun.slice(0, 8),
      holeWall: holeWall, ventWall: ventWall,
      nadeTaskBlocksStepJump: nadeClimbBlocked
    };
  })()`);
}

function runMirageMatch1Marks(EV) {
  return EV(`(function(){
    function pLen(sx, sy, path, idx){
      if(!path || !path.length) return 0;
      var s = 0, x0 = sx, y0 = sy;
      for(var i = idx || 0; i < path.length; i++){
        var dx = path[i][0] - x0, dy = path[i][1] - y0;
        s += Math.hypot(dx, dy);
        x0 = path[i][0]; y0 = path[i][1];
      }
      return s;
    }
    freshMatch(1);
    var earlyLandSounds = [];
    var totalLandSounds = 0;
    var ct0Snap = null, r1ExecTick = null, r1FirstContactTick = null, r1NadesThrown = [];
    var t3Solo = null, t4LurkBug = null;
    var markChecks = {};
    var origSoundEv = typeof soundEv === "function" ? soundEv : null;
    var soundHooks = 0;
    if(typeof SHOW_Q !== "undefined"){
      var _origPush = SHOW_Q.push;
      SHOW_Q.push = function(){
        for(var qi = 0; qi < arguments.length; qi++){
          var E = arguments[qi];
          if(Array.isArray(E) && E[0] === "snd" && E[1] === "sndBody" && E[5] === "land"){
            totalLandSounds++;
            var rt = tick - roundStartTick;
            if(roundState === "live" && rt >= 0 && rt <= 32){
              earlyLandSounds.push({ round: roundNum, tick: tick, rt: rt, x: Math.round(E[6]), y: Math.round(E[7]) });
            }
          }
        }
        return _origPush.apply(this, arguments);
      };
    }
    if(typeof simEvOn === "function"){
      simEvOn("throwNade", function(ph, A, res){
        if(ph === "out" && res && roundNum === 1 && A[0]){
          r1NadesThrown.push({ tick: tick, id: A[0].id, team: A[0].team, type: A[1], why: A[5] });
        }
      });
    }
    var ct0WinArriveTick = null;
    var ct0PathInit = null;
    var r2BEmptyTicks = 0, r2CTBMin = 99;
    var climbBlockedCount = 0;
    while(tick < 14700){
      stepTick();
      if(roundNum === 1){
        var ct0 = bots[0];
        if(tick === roundStartTick + 1){
          ct0PathInit = {
            tick: tick, len: ct0.path ? Math.round(pLen(ct0.x, ct0.y, ct0.path, 0)) : 0,
            zones: (ct0.path || []).map(function(p){ return typeof labZoneName === "function" ? labZoneName(p[0], p[1]) : null; }).filter(Boolean).filter(function(v,i,a){ return i===0 || a[i-1]!==v; })
          };
        }
        if(ct0WinArriveTick == null && roundState === "live" && ct0.alive && typeof labZoneName === "function"){
          var zn = labZoneName(ct0.x, ct0.y);
          if(zn === "Window" || zn === "Mid" || zn === "Underpath") ct0WinArriveTick = { tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2), zone: zn };
        }
        if(r1ExecTick == null && teamTac.T && teamTac.T.phase === "execute") r1ExecTick = tick;
        if(r1FirstContactTick == null && bots.some(function(b){ return b.team === "T" && (!b.alive || (b._visible && b._visible.length)); })) r1FirstContactTick = tick;
        if(tick === 1416){
          markChecks.t1416 = {
            ct0Pos: [Math.round(ct0.x), Math.round(ct0.y), Math.round(ct0.z)],
            ct0PathRem: ct0.path ? Math.round(pLen(ct0.x, ct0.y, ct0.path, ct0.pathIdx || 0)) : 0,
            tLeftoverMoney: bots.filter(function(b){ return b.team === "T"; }).map(function(b){ return { id: b.id, money: b.money, nades: b.nades }; })
          };
        }
        if(tick === 1672){
          markChecks.t1672 = {
            r1ExecTick: r1ExecTick, r1FirstContactTick: r1FirstContactTick,
            tNadesThrownBefore1672: r1NadesThrown.filter(function(n){ return n.team === "T"; }).length,
            tLeftoverMoney: bots.filter(function(b){ return b.team === "T"; }).map(function(b){ return { id: b.id, alive: b.alive, money: b.money, nades: b.nades }; })
          };
        }
        if(tick === 2886 || tick === 3290 || tick === 3980){
          markChecks["t" + tick] = {
            site: teamTac.T && teamTac.T.site, phase: teamTac.T && teamTac.T.phase,
            bots: bots.map(function(b){ return { id: b.id, alive: b.alive, pos: [Math.round(b.x), Math.round(b.y), Math.round(b.z)], task: b._task && b._task.tag, lookR: b.lookReason }; })
          };
        }
      }
      if(roundNum === 2 && roundState === "live"){
        var ctOnB = bots.filter(function(b){ return b.team === "CT" && b.alive && b.y < 800; }).length;
        if(ctOnB < r2CTBMin) r2CTBMin = ctOnB;
        if(ctOnB === 0 && tick > roundStartTick + 320) r2BEmptyTicks++;
      }
      bots.forEach(function(b){ if(b._climb === null && b._stopWhy === "climb-blocked") climbBlockedCount++; });
    }
    return {
      earlyLandSounds: earlyLandSounds, totalLandSounds: totalLandSounds,
      ct0PathInit: ct0PathInit, ct0WinArriveTick: ct0WinArriveTick,
      r2CTBMin: r2CTBMin, r2BEmptyTicks: r2BEmptyTicks,
      markChecks: markChecks
    };
  })()`);
}

function measureSubsystemStats(EV, mapName, maxTicks) {
  return EV(`(function(){
    var wbShots = 0, smokeShots = 0, blindHits = 0, kills = 0, kfWall = 0, kfSmoke = 0, kfHs = 0, kfBlind = 0, kfNoscope = 0, kfFlashAss = 0;
    var naiUsed = 0, proUsed = 0, lineupsTotal = 0;
    var plantSpotsBySeed = [];
    if(typeof simEvOn === "function"){
      simEvOn("wallbangBullet", function(ph){ if(ph === "in") wbShots++; });
      simEvOn("blindBullet", function(ph){ if(ph === "in") smokeShots++; });
      simEvOn("feedKill", function(ph, A){
        if(ph !== "out") return;
        kills++;
      });
      simEvOn("throwNade", function(ph, A, res){
        if(ph === "out" && res){
          lineupsTotal++;
          var w = String(A[5] || "");
          if(w.indexOf("комбо") >= 0 || w.indexOf("nades.ai") >= 0) naiUsed++;
          else if(w.indexOf("лайнап") >= 0) proUsed++;
        }
      });
    }
    var rnds = 0, earlyLands = 0;
    for(var sd = 1; sd <= 3; sd++){
      freshMatch(sd);
      var seenPlant = false;
      var t0 = 0;
      while(t0 < ${Math.floor(maxTicks / 3)}){
        stepTick(); t0++;
        if(roundState === "live" && tick - roundStartTick <= 32){
          bots.forEach(function(b){ if(b._landAt === tick) earlyLands++; });
        }
        if(!seenPlant && bomb && bomb.state === "planted"){
          seenPlant = true;
          plantSpotsBySeed.push({
            seed: sd, round: roundNum, site: bomb.site,
            tSpots: bots.filter(function(b){ return b.team === "T" && b.alive && b.post; }).map(function(b){ return { id: b.id, x: Math.round(b.x), y: Math.round(b.y), tag: b.post.tag }; })
          });
        }
        if(roundState === "ending") seenPlant = false;
      }
      killfeed.forEach(function(k){
        if(k.wall) kfWall++;
        if(k.smoke) kfSmoke++;
        if(k.hs) kfHs++;
        if(k.blind) kfBlind++;
        if(k.noscope) kfNoscope++;
        if(k.asFlash) kfFlashAss++;
      });
    }
    return {
      map: "${mapName}", kills: kills, wbShots: wbShots, smokeShots: smokeShots,
      kfFlags: { wall: kfWall, smoke: kfSmoke, hs: kfHs, blind: kfBlind, noscope: kfNoscope, flashAss: kfFlashAss },
      nades: { total: lineupsTotal, naiUsed: naiUsed, proUsed: proUsed },
      earlyLandTicks: earlyLands,
      plantSpotsBySeed: plantSpotsBySeed.slice(0, 6)
    };
  })()`);
}

function main() {
  const mirageCore = path.join(ROOT, "dist/core-mirage.js");
  const ancientCore = path.join(ROOT, "dist/core-ancient.js");
  const EV_M = load(mirageCore);
  const EV_A = load(ancientCore);

  const report = {
    generatedAt: new Date().toISOString(),
    gitHead: require("child_process").execSync("git rev-parse --short HEAD", { cwd: ROOT, encoding: "utf8" }).trim(),
    mirage: {
      jumps: benchJumps(EV_M, "mirage"),
      match1Marks: runMirageMatch1Marks(EV_M),
      stats: measureSubsystemStats(EV_M, "mirage", 12000)
    },
    ancient: {
      jumps: benchJumps(EV_A, "ancient"),
      stats: measureSubsystemStats(EV_A, "ancient", 12000)
    }
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log("Saved report:", outPath);
  console.log("Mirage jumps:", JSON.stringify(report.mirage.jumps));
  console.log("Mirage match1 marks summary:", JSON.stringify({
    earlyLandSoundsCount: report.mirage.match1Marks.earlyLandSounds.length,
    earlyLandSample: report.mirage.match1Marks.earlyLandSounds.slice(0, 5),
    ct0PathInit: report.mirage.match1Marks.ct0PathInit,
    ct0WinArriveTick: report.mirage.match1Marks.ct0WinArriveTick,
    r2CTBMin: report.mirage.match1Marks.r2CTBMin,
    r2BEmptyTicks: report.mirage.match1Marks.r2BEmptyTicks,
    t1672: report.mirage.match1Marks.markChecks.t1672
  }, null, 2));
  console.log("Ancient jumps:", JSON.stringify(report.ancient.jumps));
  console.log("Stats Mirage/Ancient:", JSON.stringify({ mirage: report.mirage.stats, ancient: report.ancient.stats }, null, 2));
}

main();
