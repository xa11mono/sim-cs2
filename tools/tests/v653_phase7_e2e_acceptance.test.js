"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const cp = require("node:child_process");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_DIR = path.join(ROOT, "rebuild/perf-audit/v653_phase7");
const OUT_JSON = path.join(OUT_DIR, "e2e_match_metrics.json");

function runNaturalMatches(map, seeds, ticksPerMatch) {
  const corePath = path.join(ROOT, `dist/core-${map}.js`);
  assert.ok(fs.existsSync(corePath), `Требуется собранный ${corePath}`);
  const EV = load(corePath);

  return EV(`(function(){
    var seeds = ${JSON.stringify(seeds)};
    var TICKS = ${ticksPerMatch};
    freshMatch(seeds[0]);
    if(!LADDERS) laddersBuild();
    var ladUp = (LADDERS || []).filter(function(L){ return L.up; });
    var ladDups = 0;
    for(var li = 0; li < ladUp.length; li++){
      for(var lj = li + 1; lj < ladUp.length; lj++){
        var aL = ladUp[li], bL = ladUp[lj];
        if(aL.lo.area === bL.lo.area && aL.hi.area === bL.hi.area &&
           Math.hypot(aL.lo.x - bL.lo.x, aL.lo.y - bL.lo.y) < 15 &&
           Math.hypot(aL.hi.x - bL.hi.x, aL.hi.y - bL.hi.y) < 15 &&
           Math.abs(aL.hi.z - bL.hi.z) < 20){
          ladDups++;
        }
      }
    }
    var metrics = {
      map: ${JSON.stringify(map)},
      laddersTotal: ladUp.length,
      laddersDups: ladDups,
      laddersPhys: !!LADDERS_PHYS,
      roundsTotal: 0,
      pistolRounds: 0,
      fullRounds: 0,
      winsT: 0,
      winsCT: 0,
      plants: 0,
      defuses: 0,
      pistolIdleRich0Nade: 0,
      fullSmokesSumT: 0,
      fullSmokesRoundsT: 0,
      fullNadesSumT: 0,
      fullNadesSumCT: 0,
      fullNadesRoundsCT: 0,
      totalNadesT: 0,
      totalNadesCT: 0,
      naiUsedT: 0,
      naiUsedCT: 0,
      executeCount: 0,
      executeWithNades: 0,
      carrierBeforeAliveEntry: 0,
      recallsCount: 0,
      staleEpochNades: 0,
      siteUncoveredEvents: 0,
      postplantsCount: 0,
      postplantSpotKeys: [],
      antidefuseAllViolations: 0,
      ambushTicks: 0,
      ambushKnifeViolations: 0,
      floorMismatchAtPost: 0,
      earlyLandSounds: 0,
      hurtReactCount: 0,
      landLookOver40: 0,
      wbShots: 0,
      killsTotal: 0,
      kfWall: 0,
      kfSmoke: 0,
      kfBlind: 0,
      kfHs: 0,
      ct0PathLenM1: null,
      ct0ZonesM1: [],
      m1_t1416_idleRich: null,
      m1_t1672_nades: null,
      carrierViolationsList: []
    };

    var postSpotsSet = {};
    var roundRecorded = -1;
    var curExec = null;
    var curPostSpotsRecorded = false;
    var uncoveredStreak = 0;

    if(typeof simEvOn === "function"){
      simEvOn("endRound", function(ph, A){
        if(ph !== "in") return;
        if(A[0] === "T") metrics.winsT++; else if(A[0] === "CT") metrics.winsCT++;
        if(A[1] === "взорвана" || A[1] === "bomb") metrics.plants++;
        if(A[1] === "обезврежена" || A[1] === "defuse") metrics.defuses++;
      });
      simEvOn("throwNade", function(ph, A, res){
        if(ph !== "out" || res === false || !A[0] || roundState !== "live") return;
        var b = A[0], why = String(A[5] || (b.nadeTask && b.nadeTask.why) || "");
        if(b.team === "T") metrics.totalNadesT++; else metrics.totalNadesCT++;
        var isNai = !!(A[6] || A[7] || (b.nadeTask && (b.nadeTask.source === "nai" || b.nadeTask.source === "combo" || b.nadeTask.nai || b.nadeTask.id)) || /nai|nades\.ai|комбо|индекс|базы/i.test(why));
        if(isNai){
          if(b.team === "T") metrics.naiUsedT++; else metrics.naiUsedCT++;
        }
        if(curExec && b.team === "T") curExec.nades++;
      });
      simEvOn("tSetSite", function(ph, A){
        if(ph !== "in" || roundState !== "live") return;
        var tt = A[0], nextS = A[1];
        if(tt && tt.site && nextS && tt.site !== nextS) metrics.recallsCount++;
      });
      simEvOn("feedKill", function(ph, A){
        if(ph !== "out" || !A[1]) return;
        var last = killfeed[0];
        if(!last || last.kind !== "kill") return;
        metrics.killsTotal++;
        if(last.wall) metrics.kfWall++;
        if(last.smoke) metrics.kfSmoke++;
        if(last.blind) metrics.kfBlind++;
        if(last.hs) metrics.kfHs++;
      });
      simEvOn("soundEv", function(ph, A){
        if(ph !== "in") return;
        var kind = A[0], key = A[1];
        if(kind === "sndBody" && key === "land" && roundState === "live" && (tick - roundStartTick) <= 8){
          metrics.earlyLandSounds++;
        }
      });
    }

    for(var si = 0; si < seeds.length; si++){
      var seed = seeds[si];
      freshMatch(seed);
      roundRecorded = -1;
      curExec = null;
      curPostSpotsRecorded = false;
      uncoveredStreak = 0;
      var landStreak = {};
      var hurtSeenTick = {};
      var ct0Captured = (seed !== 1);
      var lastRoundSeen = roundNum;
      var wasPlantedThisRound = false;

      for(var t = 0; t < TICKS && roundState !== "matchover"; t++){
        stepTick();

        if(roundNum !== lastRoundSeen){
          lastRoundSeen = roundNum;
          curExec = null;
          curPostSpotsRecorded = false;
          uncoveredStreak = 0;
          wasPlantedThisRound = false;
        }

        if(seed === 1 && !ct0Captured && roundNum === 1 && roundState === "live"){
          var ct0 = bots.find(function(b){ return b.id === "CT0" || b.team === "CT"; });
          if(ct0 && ct0.post){
            var pts = (ct0.path && ct0.path.length) ? ct0.path : buildWaypointPath(ct0.x, ct0.y, ct0.z, ct0.post.x, ct0.post.y, ct0.post.z, "CT");
            if(pts && pts.length){
              var gx = function(p){ return Array.isArray(p) ? p[0] : p.x; };
              var gy = function(p){ return Array.isArray(p) ? p[1] : p.y; };
              var plen = Math.hypot(gx(pts[0]) - ct0.x, gy(pts[0]) - ct0.y);
              var zMap = {}, zArr = [];
              for(var pi = 0; pi < pts.length; pi++){
                var px = gx(pts[pi]), py = gy(pts[pi]);
                if(pi > 0) plen += Math.hypot(px - gx(pts[pi-1]), py - gy(pts[pi-1]));
                var zn = typeof calloutName === "function" ? calloutName(px, py) : "";
                if(zn && !zMap[zn]){ zMap[zn] = 1; zArr.push(zn); }
              }
              metrics.ct0PathLenM1 = Math.round(plen);
              metrics.ct0ZonesM1 = zArr;
              ct0Captured = true;
            }
          }
        }

        if(seed === 1 && roundNum === 1){
          if(tick === 1416){
            metrics.m1_t1416_idleRich = bots.filter(function(b){ return b.team === "T" && b.money >= 500 && nadeTotalCount(b.nades) === 0; }).length;
          }
          metrics.m1_t1672_nades = metrics.totalNadesT + metrics.totalNadesCT;
        }

        if(roundState === "live" && roundRecorded !== roundNum){
          roundRecorded = roundNum;
          metrics.roundsTotal++;
          var tType = teamEco.T.roundType, ctType = teamEco.CT.roundType;
          if(roundNum === 1 || roundNum === 13 || tType === "pistol"){
            metrics.pistolRounds++;
            metrics.pistolIdleRich0Nade += bots.filter(function(b){ return b.money >= 500 && nadeTotalCount(b.nades) === 0; }).length;
          }
          if(tType === "full" || tType === "buy"){
            metrics.fullRounds++;
            metrics.fullSmokesRoundsT++;
            metrics.fullSmokesSumT += bots.filter(function(b){ return b.team === "T"; }).reduce(function(s, b){ return s + (b.nades ? (b.nades.smoke|0) : 0); }, 0);
            metrics.fullNadesSumT += bots.filter(function(b){ return b.team === "T"; }).reduce(function(s, b){ return s + nadeTotalCount(b.nades); }, 0);
          }
          if(ctType === "full" || ctType === "buy"){
            metrics.fullNadesRoundsCT++;
            metrics.fullNadesSumCT += bots.filter(function(b){ return b.team === "CT"; }).reduce(function(s, b){ return s + nadeTotalCount(b.nades); }, 0);
          }
        }

        if(roundState !== "live") continue;

        // Проверка setup: носитель C4 не должен выходить к целевому сайту впереди живого entry при не-fake тактике
        if(teamTac.T && teamTac.T.phase === "setup" && teamTac.T.tac && teamTac.T.tac.style !== "fake" && bomb && bomb.state === "carried" && bomb.carrier && bomb.carrier.alive && (!curExec || !curExec.setupViolRecorded)){
          var sSt = SITES[teamTac.T.site];
          var cb = bomb.carrier;
          var entS = bots.filter(function(o){ return o.team === "T" && o.alive && o !== cb && o.tRole === "entry"; })[0];
          var isEndhS = bots.some(function(o){ return o.team === "T" && o.alive && o.post && o.post.tag === "endhunt"; });
          var siteEmpS = typeof siteAssess === "function" ? siteAssess("T", teamTac.T.site).level === "empty" : false;
          var entRetreat = !!(entS && entS.post && /^repos:(fallback|flank|lowhp)/.test(String(entS.post.tag)));
          var carBusy = !!(cb.post && /^(bombWait|repos:hurt)/.test(String(cb.post.tag)));
          if(sSt && entS && !isEndhS && !siteEmpS && !cb._sawEnemy && !entRetreat && !carBusy){
            var dCarS = Math.hypot(cb.x - sSt.x, cb.y - sSt.y), dEntS = Math.hypot(entS.x - sSt.x, entS.y - sSt.y);
            var mateAhead = bots.some(function(o){ return o.team === "T" && o.alive && o !== cb && o.tRole !== "lurker" && Math.hypot(o.x - sSt.x, o.y - sSt.y) <= dCarS + 20; });
            var carExposure = (dCarS < 320 || onSite(sSt, cb.x, cb.y)) || (cb.post && /^(plantspot|route:)/.test(String(cb.post.tag)) && dCarS < 420);
            var sameRouteBehind = !!(
              cb._route && entS._route && cb._route.key === entS._route.key &&
              !onSite(sSt, cb.x, cb.y) && dCarS >= 320 &&
              (cb._route.idx < entS._route.idx ||
                (cb._route.idx === entS._route.idx && cb._route.pts && cb._route.pts[cb._route.idx] &&
                  Math.hypot(cb.x - cb._route.pts[cb._route.idx].x, cb.y - cb._route.pts[cb._route.idx].y) >
                  Math.hypot(entS.x - entS._route.pts[entS._route.idx].x, entS.y - entS._route.pts[entS._route.idx].y)))
            );
            if(!mateAhead && !sameRouteBehind && carExposure && dCarS + 80 < dEntS){
              if(!curExec) curExec = { seed: seed, round: roundNum, site: teamTac.T.site, startTick: tick, nades: 0, w1EnteredTick: null, carrierEnteredTick: null, countedWithNades: false };
              curExec.setupViolRecorded = true;
              metrics.carrierBeforeAliveEntry++;
              metrics.carrierViolationsList.push({seed: seed, round: roundNum, tick: tick, phase: "setup", site: teamTac.T.site, carrier: cb.id, role: cb.tRole, dSite: Math.round(dCarS), dEntry: Math.round(dEntS)});
            }
          }
        }

        // Проверка execute и C4 формации
        if(teamTac.T && teamTac.T.phase === "execute"){
          if(!curExec){
            metrics.executeCount++;
            curExec = {
              seed: seed, round: roundNum, site: teamTac.T.site,
              startTick: tick, nades: 0, w1EnteredTick: null, carrierEnteredTick: null,
              countedWithNades: false
            };
          }
          if(curExec.nades > 0 && !curExec.countedWithNades){
            curExec.countedWithNades = true;
            metrics.executeWithNades++;
          }
          var sitePt = SITES[teamTac.T.site];
          var aliveW1Bots = bots.filter(function(b){ return b.team === "T" && b.alive && b !== bomb.carrier && (b.tRole === "entry" || b.tRole === "support") && (!b.post || b.post.tag !== "endhunt"); });
          var aliveW1 = aliveW1Bots.length > 0;
          var isEndhunt = bots.some(function(b){ return b.team === "T" && b.alive && b.post && b.post.tag === "endhunt"; });
          var siteEmptyNow = typeof siteAssess === "function" ? siteAssess("T", teamTac.T.site).level === "empty" : false;
          if(sitePt){
            var minW1D = aliveW1 ? Math.min.apply(null, aliveW1Bots.map(function(o){ return Math.hypot(o.x - sitePt.x, o.y - sitePt.y); })) : 1e9;
            bots.forEach(function(b){
              if(b.team !== "T" || !b.alive) return;
              var dS = Math.hypot(b.x - sitePt.x, b.y - sitePt.y);
              if(b !== bomb.carrier && (b.tRole === "entry" || b.tRole === "support" || b.tRole === "awp") && (onSite(sitePt, b.x, b.y) || dS < 450) && curExec.w1EnteredTick === null){
                curExec.w1EnteredTick = tick;
              }
              var carLeadPlant = !!(b.post && b.post.tag === "plantspot" && dS < 450 && dS <= minW1D);
              if(bomb.carrier === b && curExec.carrierEnteredTick === null && (onSite(sitePt, b.x, b.y) || carLeadPlant) && !(b.post && b.post.tag === "bombWait")){
                curExec.carrierEnteredTick = tick;
                if(!siteEmptyNow && !isEndhunt && aliveW1 && curExec.w1EnteredTick === null){
                  if(!curExec.violRecorded){
                    curExec.violRecorded = true;
                    metrics.carrierBeforeAliveEntry++;
                    metrics.carrierViolationsList.push({seed: seed, round: roundNum, tick: tick, site: teamTac.T.site, carrier: b.id, role: b.tRole, dSite: Math.round(dS)});
                  }
                }
              }
            });
          }
        }

        // Проверка ботов на каждом тике
        for(var bi = 0; bi < bots.length; bi++){
          var b = bots[bi];
          if(!b.alive) continue;
          if(b._spam && b._spam.wb && b.lastShotTick === tick) metrics.wbShots++;
          if(b.nadeTask && b.nadeTask.planEpoch != null && teamTac[b.team] && b.nadeTask.planEpoch !== teamTac[b.team].planEpoch){
            metrics.staleEpochNades++;
          }
          if((b._amb && b._amb.round === roundNum) || (b._task && b._task.tag === "ambush")){
            metrics.ambushTicks++;
            if(b._knife){
              var inBackstabRange = b._amb && b._amb.ph === "go" && bots.some(function(e){ return e.alive && e.team !== b.team && Math.hypot(e.x - b.x, e.y - b.y) <= 3 * KNIFE_REACH + 10; });
              if(!inBackstabRange) metrics.ambushKnifeViolations++;
            }
          }
          if(b.atPost && b.post && b.post.z != null && b._pmotion && b._pmotion.onGround){
            if(Math.hypot(b.x - b.post.x, b.y - b.post.y) < 35 && Math.abs(visBotZ(b) - b.post.z) > 64){
              metrics.floorMismatchAtPost++;
            }
          }
          if(b.post && b.post.tag === "repos:hurt" && hurtSeenTick[b.id] !== roundNum){
            hurtSeenTick[b.id] = roundNum;
            metrics.hurtReactCount++;
          }
          if(b.lookReason === "land" || (b._task && b._task.tag === "land")){
            landStreak[b.id] = (landStreak[b.id] || 0) + 1;
            if(landStreak[b.id] === 41) metrics.landLookOver40++;
          } else {
            landStreak[b.id] = 0;
          }
        }

        // Проверка постпланта и SiteCoverageGuard (раз в 8 тиков)
        if(tick % 8 === 0){
          if(bomb.state === "planted"){
            if(!wasPlantedThisRound){
              wasPlantedThisRound = true;
              metrics.postplantsCount++;
            }
            if(!curPostSpotsRecorded && bomb.plantTick != null && (tick - bomb.plantTick) > 64){
              curPostSpotsRecorded = true;
              bots.forEach(function(b){
                if(b.team === "T" && b.alive && b.post){
                  var key = Math.round(b.post.x / 60) + ":" + Math.round(b.post.y / 60);
                  postSpotsSet[key] = 1;
                }
              });
            }
            var aliveT = bots.filter(function(b){ return b.team === "T" && b.alive; });
            if(aliveT.length >= 3 && typeof teamTac.T !== "undefined"){
              var adN = aliveT.filter(function(b){ return b.post && b.post.tag === "antidefuse"; }).length;
              if(adN === aliveT.length) metrics.antidefuseAllViolations++;
            }
          } else if(bomb.state === "carried" && teamTac.CT && !teamTac.CT.saving && !(teamTac.CT.call && (teamTac.CT.call.bombSeen || teamTac.CT.call.undefended || teamTac.CT.call.count >= 3)) && !teamTac.CT.bombDown){
            var aliveCT = bots.filter(function(b){ return b.team === "CT" && b.alive; });
            if(aliveCT.length >= 3){
              var covA = aliveCT.some(function(b){ return Math.hypot(b.x - SITES.A.x, b.y - SITES.A.y) < 750 || (b.post && Math.hypot(b.post.x - SITES.A.x, b.post.y - SITES.A.y) < 750); });
              var covB = aliveCT.some(function(b){ return Math.hypot(b.x - SITES.B.x, b.y - SITES.B.y) < 750 || (b.post && Math.hypot(b.post.x - SITES.B.x, b.post.y - SITES.B.y) < 750); });
              if((!covA || !covB) && (tick - roundStartTick) > 640){
                uncoveredStreak++;
                if(uncoveredStreak === 4) metrics.siteUncoveredEvents++;
              } else {
                uncoveredStreak = 0;
              }
            }
          }
        }
      }
    }

    metrics.postplantSpotKeys = Object.keys(postSpotsSet);
    metrics.uniquePostplantSpots = metrics.postplantSpotKeys.length;
    metrics.avgFullSmokesT = metrics.fullSmokesRoundsT ? +(metrics.fullSmokesSumT / metrics.fullSmokesRoundsT).toFixed(2) : 0;
    metrics.avgFullNadesT = metrics.fullSmokesRoundsT ? +(metrics.fullNadesSumT / metrics.fullSmokesRoundsT).toFixed(2) : 0;
    metrics.avgFullNadesCT = metrics.fullNadesRoundsCT ? +(metrics.fullNadesSumCT / metrics.fullNadesRoundsCT).toFixed(2) : 0;
    return metrics;
  })()`);
}

function runASplitSeed(seed) {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  return EV(`(function(){
    labSet({ tTac: "splitA_tetris", strict: true });
    freshMatch(${seed});
    var guard = 0, tested = 0, totalCarViol = 0, best = null, seenRounds = {};
    var curThrowsT = 0, curDetsT = 0, activeRn = -1;
    simEvOn("throwNade", function(ph, A, r){
      if(roundNum === activeRn && ph === "out" && r === true && A[0] && A[0].team === "T") curThrowsT++;
    });
    simEvOn("detonate", function(ph, A){
      if(roundNum === activeRn && ph === "in" && A[0] && A[0].team === "T") curDetsT++;
    });
    while(guard++ < 60000 && tested < 3 && roundState !== "matchover"){
      while(guard++ < 60000 && roundState !== "matchover"){
        if(roundNum >= 3 && !seenRounds[roundNum] && roundState === "live" && (teamEco.T.roundType === "full" || teamEco.T.roundType === "buy") && bots.filter(function(b){ return b.team==="T" && b.nades && b.nades.smoke > 0; }).length >= 1) break;
        stepTick();
      }
      if(roundState === "matchover" || guard >= 60000) break;
      seenRounds[roundNum] = 1;
      tested++;
      var execPlan = null, nadesT = [], smokesThrown = 0, firstW1 = null, carViol = 0, execSmAssigned = 0, seenNt = {};
      var rStart = roundNum; activeRn = rStart; curThrowsT = 0; curDetsT = 0;
      for(var t = 0; t < 4800 && roundNum === rStart && roundState === "live"; t++){
        stepTick();
        if(teamTac.T && teamTac.T._execPlan && teamTac.T._execPlan.slotsAssigned > 0 && (!execPlan || teamTac.T._execPlan.critCount > execPlan.critCount)) execPlan = JSON.parse(JSON.stringify(teamTac.T._execPlan));
        var siteEmptyNow = typeof siteAssess === "function" ? siteAssess("T", "A").level === "empty" : false;
        var isEndhunt = bots.some(function(o){ return o.team === "T" && o.alive && o.post && o.post.tag === "endhunt"; });
        var aliveW1Bots = bots.filter(function(o){ return o.team === "T" && o.alive && o !== bomb.carrier && (o.tRole === "entry" || o.tRole === "support") && (!o.post || o.post.tag !== "endhunt"); });
        var aliveW1 = aliveW1Bots.length > 0;
        var minW1D = aliveW1 ? Math.min.apply(null, aliveW1Bots.map(function(o){ return Math.hypot(o.x - SITES.A.x, o.y - SITES.A.y); })) : 1e9;
        bots.forEach(function(b){
          if(b.team !== "T" || !b.alive) return;
          if(b.nadeTask && nadesT.indexOf(b.nadeTask.type) < 0) nadesT.push(b.nadeTask.type);
          if(b.nadeTask && b.nadeTask.type === "smoke" && (b.nadeTask.exec || b.nadeTask.source === "combo" || b.nadeTask.source === "pro_lineup")){
            var nk = b.id + ":" + b.nadeTask.start;
            if(!seenNt[nk]){ seenNt[nk] = 1; execSmAssigned++; }
          }
          var dA = Math.hypot(b.x - SITES.A.x, b.y - SITES.A.y);
          if(teamTac.T.phase === "setup"){
            if(bomb.carrier === b && !(b.post && b.post.tag === "bombWait") && !siteEmptyNow && !isEndhunt && aliveW1 && dA < 420 && dA + 80 < minW1D){
              carViol++;
            }
          }
          if(teamTac.T.phase === "execute"){
            if(b !== bomb.carrier && (b.tRole === "entry" || b.tRole === "support" || b.tRole === "awp") && (onSite(SITES.A, b.x, b.y) || dA < 450) && firstW1 === null) firstW1 = tick;
            var carLeadPlant = !!(b.post && b.post.tag === "plantspot" && (dA < 450 || dA <= minW1D));
            if(bomb.carrier === b && (onSite(SITES.A, b.x, b.y) || carLeadPlant) && !(b.post && b.post.tag === "bombWait") && !siteEmptyNow && !isEndhunt && aliveW1 && firstW1 === null){
              carViol++;
            }
          }
        });
        smokesThrown = Math.max(smokesThrown, smokes.filter(function(s){ return s.team === "T"; }).length);
      }
      totalCarViol += carViol;
      var finalPlan = execPlan || (teamTac.T && teamTac.T._execPlan) || null;
      var cur = {
        seed: ${seed}, round: rStart, roundTypeT: teamEco.T.roundType,
        finalPlan: finalPlan, smokesThrown: smokesThrown, execSmAssigned: execSmAssigned,
        throwsT: curThrowsT, detsT: curDetsT,
        nadesT: nadesT, carViol: totalCarViol, testedRounds: tested
      };
      var curScore = (finalPlan && finalPlan.slotsAssigned > 0 ? 10 : 0) + (finalPlan && finalPlan.critCount > 0 ? 100 : 0) + (smokesThrown > 0 ? 20 : 0) + (curDetsT > 0 ? 15 : 0);
      var bestScore = !best ? -1 : ((best.finalPlan && best.finalPlan.slotsAssigned > 0 ? 10 : 0) + (best.finalPlan && best.finalPlan.critCount > 0 ? 100 : 0) + (best.smokesThrown > 0 ? 20 : 0) + ((best.detsT||0) > 0 ? 15 : 0));
      if(curScore > bestScore) best = cur;
      if(finalPlan && finalPlan.slotsAssigned > 0 && finalPlan.critCount >= 1 && smokesThrown >= 1 && curThrowsT >= 1 && curDetsT >= 1) break;
    }
    if(best) best.carViol = totalCarViol;
    return best || { seed: ${seed}, round: roundNum, roundTypeT: teamEco.T.roundType, finalPlan: null, smokesThrown: 0, execSmAssigned: 0, nadesT: [], carViol: totalCarViol, testedRounds: tested };
  })()`);
}

if (process.argv.includes("--worker-map")) {
  const map = process.argv[process.argv.indexOf("--worker-map") + 1];
  const seeds = map === "ancient" ? [1, 3, 7, 11, 19] : [1, 3, 7, 19];
  const res = runNaturalMatches(map, seeds, 20000);
  process.stdout.write(JSON.stringify(res));
  process.exit(0);
}
if (process.argv.includes("--worker-asplit")) {
  const seed = Number(process.argv[process.argv.indexOf("--worker-asplit") + 1]);
  process.stdout.write(JSON.stringify(runASplitSeed(seed)));
  process.exit(0);
}

test("Phase 7.1: Обычные матчи Mirage и Ancient (TZ1–TZ4, экономика, гранаты, C4, CT-покрытие, постплант, прострелы, физика)", async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const runChild = (map) => new Promise((resolve, reject) => {
    const p = cp.spawn(process.execPath, [__filename, "--worker-map", map], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", d => out += d);
    p.stderr.on("data", d => err += d);
    p.on("close", code => {
      if (code !== 0) reject(new Error(`${map} worker exited ${code}: ${err}`));
      else resolve(JSON.parse(out));
    });
  });

  const [mirageRes, ancientRes] = await Promise.all([runChild("mirage"), runChild("ancient")]);
  const results = { mirage: mirageRes, ancient: ancientRes };
  fs.writeFileSync(OUT_JSON, JSON.stringify(results, null, 2));

  for (const map of ["mirage", "ancient"]) {
    const m = results[map];
    assert.ok(m.roundsTotal >= 8, `${map}: слишком мало раундов (${m.roundsTotal})`);
    if (map === "mirage") {
      assert.ok(m.laddersTotal >= 41 && m.laddersDups === 0 && m.laddersPhys === true, `Mirage лестницы total=${m.laddersTotal}, dups=${m.laddersDups}, phys=${m.laddersPhys}`);
      assert.ok(m.ct0PathLenM1 !== null && m.ct0PathLenM1 < 1200, `Mirage CT0 длинный путь ${m.ct0PathLenM1}`);
      assert.equal(m.m1_t1416_idleRich, 0, `MARK-02: деньги остались без гранат на t=1416: ${m.m1_t1416_idleRich}`);
      assert.ok(m.m1_t1672_nades >= 1, `MARK-02: нет ранней раскидки до t=1672 (${m.m1_t1672_nades})`);
    } else {
      assert.ok(m.laddersTotal >= 3 && m.laddersDups === 0 && m.laddersPhys === true, `Ancient лестницы total=${m.laddersTotal}, dups=${m.laddersDups}, phys=${m.laddersPhys}`);
    }

    assert.equal(m.pistolIdleRich0Nade, 0, `${map}: боты на пистолетке с $500+ и 0 гранат`);
    assert.ok(m.fullRounds >= 1, `${map}: недостаточно full/buy раундов T (${m.fullRounds})`);
    assert.ok(m.avgFullSmokesT >= 2.5, `${map}: мало смоков у T на full (${m.avgFullSmokesT})`);
    assert.ok(m.avgFullNadesT >= 8, `${map}: низкий фулл-закуп гранат T=${m.avgFullNadesT}`);
    assert.ok(m.fullNadesRoundsCT >= 1, `${map}: недостаточно full/buy раундов CT (${m.fullNadesRoundsCT})`);
    assert.ok(m.avgFullNadesCT >= 8, `${map}: низкий фулл-закуп гранат CT=${m.avgFullNadesCT}`);
    assert.ok(m.naiUsedT > 0 && m.naiUsedCT > 0, `${map}: nades.ai не используется обеими сторонами T=${m.naiUsedT}, CT=${m.naiUsedCT}`);
    assert.ok(m.executeCount > 0 && m.executeWithNades > 0, `${map}: нет выходов execute с гранатами (${m.executeWithNades}/${m.executeCount})`);
    assert.equal(m.carrierBeforeAliveEntry, 0, `${map}: носитель C4 вошёл на плент раньше 1-й волны (${JSON.stringify(m.carrierViolationsList)})`);
    assert.equal(m.staleEpochNades, 0, `${map}: устаревший planEpoch у nadeTask (${m.staleEpochNades})`);
    assert.equal(m.siteUncoveredEvents, 0, `${map}: CT оголили сайт без подтверждённого кола (${m.siteUncoveredEvents})`);
    assert.equal(m.antidefuseAllViolations, 0, `${map}: все живые T (>=3) сорвались на antidefuse`);
    assert.equal(m.ambushKnifeViolations, 0, `${map}: бот достал нож в засаде ambush вне ближней спины (${m.ambushKnifeViolations})`);
    assert.equal(m.floorMismatchAtPost, 0, `${map}: atPost зафиксирован на неверном этаже (${m.floorMismatchAtPost})`);
    assert.equal(m.earlyLandSounds, 0, `${map}: ранние звуки приземления на спавне (${m.earlyLandSounds})`);
    assert.equal(m.landLookOver40, 0, `${map}: залипание landLook > 40 тиков (${m.landLookOver40})`);
    assert.ok(m.hurtReactCount > 0, `${map}: не зафиксировано реакций hurtReactTick в матчах`);
    assert.ok(m.wbShots > 0 || m.kfWall > 0, `${map}: в обычных матчах не зафиксировано ни одного прострела (wbShots=${m.wbShots}, kfWall=${m.kfWall})`);
    if (m.postplantsCount >= 2) {
      assert.ok(m.uniquePostplantSpots >= 3, `${map}: однообразный постплант (${m.uniquePostplantSpots} спотов на ${m.postplantsCount} плантов)`);
    }
  }
});

test("Phase 7.2: Все поддерживаемые признаки Killfeed (wall, smoke, noscope, blind, inair, hs, asFlash) и их комбинации", () => {
  for (const map of ["mirage", "ancient"]) {
    const EV = load(path.join(ROOT, `dist/core-${map}.js`));
    const res = EV(`(function(){
      freshMatch(5);
      while(roundState === "freeze") stepTick();
      stepTick();
      var ct0 = bots.find(function(b){ return b.team === "CT"; });
      var ct1 = bots.find(function(b){ return b.team === "CT" && b !== ct0; });
      var ts = bots.filter(function(b){ return b.team === "T"; });
      var az = (navAt(SITES.A.x, SITES.A.y) || {}).z || 0;
      killfeed.length = 0;

      // 1. Комбо wall + smoke + hs через bulletLineHit с дымом на линии (по открытому углу hasLOS)
      smokes.length = 0;
      var openAng = 0;
      for(var oa = 0; oa < 16; oa++){
        var angO = oa * Math.PI / 8, pxO = SITES.A.x + Math.cos(angO)*140, pyO = SITES.A.y + Math.sin(angO)*140;
        var oz = (navAt(pxO, pyO) || {}).z;
        if(oz != null && Math.abs(oz - az) < 30 && hasLOS(SITES.A.x, SITES.A.y, pxO, pyO, az, oz)){ openAng = angO; break; }
      }
      var ux = Math.cos(openAng), uy = Math.sin(openAng);
      ct0.alive = true; ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = az; ct0.weapon = WEAPONS.AK; ct0.blindUntil = 0; ct0.crouching = false;
      ts[0].alive = true; ts[0].hp = 3; ts[0].armor = false; ts[0].helmet = false;
      ts[0].x = SITES.A.x + ux*100; ts[0].y = SITES.A.y + uy*100; ts[0].z = (navAt(ts[0].x, ts[0].y) || {}).z ?? az; ts[0].crouching = false;
      smokes.push({x: SITES.A.x + ux*50, y: SITES.A.y + uy*50, z: az, r: 100, team: "CT", born: tick - 60, until: tick + 500});
      bulletLineHit(ct0, ts[0].x + ux*50, ts[0].y + uy*50, null, 7, "тест-кф1", {wallbang: true, dmgMul: 0.6});
      var kWallSmoke = Object.assign({}, killfeed[0]);

      // 2. Комбо noscope + blind + inair + hs + asFlash через applyDamage + реальный blindBy ассист
      smokes.length = 0;
      ct0.blindUntil = tick + 100;
      ct0.weapon = WEAPONS.AWP;
      ct0._pmotion = {onGround: false};
      ts[1].alive = true; ts[1].hp = 5; ts[1]._dmgBy = {}; ts[1]._blindBy = ct1.id; ts[1].blindUntil = tick + 60;
      applyDamage(ct0, ts[1], 100, "bullet", {wkey: "AWP", hs: true, mods: {blind: true, noscope: true, inair: true}});
      var kNoscopeBlindAirAs = Object.assign({}, killfeed[0]);

      // 3. Одиночный suicide и tk
      ts[2].alive = true; ts[2].hp = 5;
      applyDamage(ts[2], ts[2], 50, "fall", {});
      var kSuicide = Object.assign({}, killfeed[0]);

      ts[3].alive = true; ts[3].hp = 5; ts[4].alive = true;
      applyDamage(ts[4], ts[3], 80, "bullet", {wkey: "AK"});
      var kTk = Object.assign({}, killfeed[0]);

      smokes.length = 0;
      return { kWallSmoke: kWallSmoke, kNoscopeBlindAirAs: kNoscopeBlindAirAs, kSuicide: kSuicide, kTk: kTk };
    })()`);

    assert.equal(res.kWallSmoke.wall, true, `${map}: wall в bulletLineHit`);
    assert.equal(res.kWallSmoke.smoke, true, `${map}: smoke в bulletLineHit`);
    assert.equal(res.kNoscopeBlindAirAs.noscope, true, `${map}: noscope`);
    assert.equal(res.kNoscopeBlindAirAs.blind, true, `${map}: blind`);
    assert.equal(res.kNoscopeBlindAirAs.inair, true, `${map}: inair`);
    assert.equal(res.kNoscopeBlindAirAs.hs, true, `${map}: hs`);
    assert.equal(res.kNoscopeBlindAirAs.asFlash, true, `${map}: asFlash (flash-assist)`);
    assert.equal(res.kSuicide.suicide, true, `${map}: suicide`);
    assert.equal(res.kTk.tk, true, `${map}: tk`);
  }
});

test("Phase 7.3: Mirage A Split (splitA_tetris) — комбо со смоками, slotsAssigned > 0 и C4 формация на 3 full-buy сидах", async () => {
  const runSeed = (seed) => new Promise((resolve, reject) => {
    const p = cp.spawn(process.execPath, [__filename, "--worker-asplit", String(seed)], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", d => out += d);
    p.stderr.on("data", d => err += d);
    p.on("close", code => {
      if (code !== 0) reject(new Error(`asplit seed=${seed} exited ${code}: ${err}`));
      else resolve(JSON.parse(out));
    });
  });
  const all = await Promise.all([19, 3, 11].map(runSeed));
  for (const res of all) {
    assert.ok(res.finalPlan && res.finalPlan.slotsAssigned > 0, `seed=${res.seed}: execPlan slotsAssigned=0 (${JSON.stringify(res.finalPlan)})`);
    assert.ok(res.throwsT >= 1 && res.detsT >= 1, `seed=${res.seed}: A Split без реальных бросков/детонаций T (throwsT=${res.throwsT}, detsT=${res.detsT})`);
    assert.ok(res.smokesThrown >= 1, `seed=${res.seed}: A Split без выброшенных смоков (${res.smokesThrown})`);
    assert.ok(res.finalPlan.critCount > 0 || res.execSmAssigned > 0, `seed=${res.seed}: A Split без критичного/выходного смока (plan=${JSON.stringify(res.finalPlan)}, execSm=${res.execSmAssigned})`);
    if (res.seed === 19) {
      assert.ok(res.finalPlan.critCount >= 1, `seed=19: контрольный A Split должен иметь critCount >= 1 (${JSON.stringify(res.finalPlan)})`);
    }
    assert.equal(res.carViol, 0, `seed=${res.seed}: носитель C4 вошёл на занятый сайт раньше 1-й волны (${res.carViol})`);
  }
});

test("Phase 7.4: Регрессии аудита (nadeQueueNext, knownLastShotTick FoW, _shoulderShot.at FoW, bzOf 3D)", () => {
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var t0 = bots.find(function(b){ return b.team === "T"; });
    var ct0 = bots.find(function(b){ return b.team === "CT"; });
    t0.alive = true; ct0.alive = true;
    t0.nades.smoke = 2;
    nadeSetNadeQueue(t0, [{
      type: "smoke", x: 1050, y: 980, z: 42,
      from: {x: t0.x, y: t0.y, z: t0.z},
      notBefore: tick + 10, site: "A",
      naiRunup: {dx: 1, dy: 0, ticks: 5},
      planEpoch: 7, goal: "exec_isolate", source: "combo",
      bkey: "T.exec.combo.0", comboId: "c_test", peekFor: null, exec: true
    }]);
    t0.nadeTask = null;
    nadeQueueNext(t0);
    var nq = t0.nadeTask;

    // knownLastShotTick: невидимый промах без свежего звука/урона не раскрывает ct0.lastShotTick
    ct0.lastShotTick = tick - 1;
    t0._visible = [];
    t0._shotAtBy = ct0; t0._shotAtT = tick - 1; t0._hurtT = tick - 100;
    t0._soundBuf = []; t0.heardSound = null;
    t0.know = {}; t0.lastIntel = {};
    var kHidden = knownLastShotTick(t0, ct0);
    t0._hurtT = tick - 1;
    var kHurt = knownLastShotTick(t0, ct0);

    // bzOf: различение этажей между близкими зонами разных уровней (в т.ч. в !inAny и при пересечении полигонов)
    if(!BZ.ids.length) beliefBuild();
    var zDiff = false, checkedOverlap = false;
    for(var i = 0; i < ZONEMAP.zones.length && !zDiff; i++){
      for(var j = i + 1; j < ZONEMAP.zones.length && !zDiff; j++){
        var zi = ZONEMAP.zones[i], zj = ZONEMAP.zones[j];
        var zAi = ZONE_Z[zi.id] || 0, zAj = ZONE_Z[zj.id] || 0;
        if(Math.abs(zAi - zAj) < 40) continue;
        var ci = BZ.cent[i], cj = BZ.cent[j];
        if(!ci || !cj || DM.hypot(ci.x - cj.x, ci.y - cj.y) > 400) continue;
        var mx = (ci.x + cj.x) / 2, my = (ci.y + cj.y) / 2;
        checkedOverlap = true;
        if(bzOf(mx, my, false, zAi) !== bzOf(mx, my, false, zAj)){ zDiff = true; break; }
      }
    }

    // _shoulderShot.at при ssVis === false через реальный tryShoot с частичной видимостью плеча (visParts.side !== 0)
    t0._shoulderShot = null;
    t0._visible = [];
    var pair = null;
    bots.forEach(function(o){ if(o !== ct0 && o !== t0) o.alive = false; });
    ct0.alive = true; ct0.weapon = WEAPONS.AK; ct0.ammo = 30; ct0._reloading = false;
    ct0._knife = false; ct0._drawUntil = 0; ct0.nextShotTick = 0; ct0.curSpeed = 0;
    ct0._fc = null; ct0._sbOff = false; ct0.blindUntil = 0; ct0.throwUntil = 0;
    ct0._smkParts = null; ct0._aimPitch = null; ct0._keys = {}; ct0._jc = null;
    ct0._tap = null; ct0._heat = 0; ct0.lastShotTick = -100; ct0.crouching = false;
    t0.alive = true; t0.hp = 100; t0.crouching = false; t0._visible = [];
    for(var r1 = 80; r1 <= 240 && !t0._shoulderShot; r1 += 40){
      for(var a1 = 0; a1 < 24 && !t0._shoulderShot; a1++){
        var ang1 = a1 * Math.PI / 12;
        var ax = SITES.A.x + Math.cos(ang1)*r1, ay = SITES.A.y + Math.sin(ang1)*r1;
        var arA = navAt(ax, ay); if(!arA) continue;
        var az = navFloorZ(arA, ax, ay);
        for(var a2 = 0; a2 < 24 && !t0._shoulderShot; a2++){
          var ang2 = a2 * Math.PI / 12;
          var bx = SITES.A.x + Math.cos(ang2)*r1, by = SITES.A.y + Math.sin(ang2)*r1;
          if(Math.hypot(bx - ax, by - ay) < 60) continue;
          var arB = navAt(bx, by); if(!arB) continue;
          var bz = navFloorZ(arB, bx, by);
          var vp = visParts(ax, ay, false, bx, by, false, undefined, az, bz, 0, 0);
          if(vp && vp.side){
            pair = {ax: ax, ay: ay, az: az, bx: bx, by: by, bz: bz};
            t0.x = bx; t0.y = by; t0.z = bz; t0._visible = []; t0.hp = 100;
            ct0.x = ax; ct0.y = ay; ct0.z = az; ct0.nextShotTick = 0;
            ct0._ts = {}; ct0._ts[t0.id] = 100;
            ct0.facing = Math.atan2(by - ay, bx - ax);
            tryShoot(ct0, t0, Math.hypot(bx - ax, by - ay));
          }
        }
      }
    }
    var ss = t0._shoulderShot;

    return {
      nq: nq ? { z: nq.z, notBefore: nq.notBefore, site: nq.site, hasRunup: !!nq.naiRunup, planEpoch: nq.planEpoch, goal: nq.goal, source: nq.source, bkey: nq.bkey, comboId: nq.comboId, exec: nq.exec } : null,
      kHidden: kHidden, kHurt: kHurt,
      checkedOverlap: checkedOverlap, zDiff: zDiff,
      foundPair: !!pair,
      ss: ss ? { by: ss.by, byId: ss.byId, at: ss.at ? { z: ss.at.z, weapon: ss.at.weapon } : null } : null
    };
  })()`);

  assert.ok(res.nq, "Phase 7.4: nadeQueueNext не восстановил задачу");
  assert.equal(res.nq.z, 42);
  assert.equal(res.nq.site, "A");
  assert.equal(res.nq.hasRunup, true);
  assert.equal(res.nq.planEpoch, 7);
  assert.equal(res.nq.goal, "exec_isolate");
  assert.equal(res.nq.source, "combo");
  assert.equal(res.nq.bkey, "T.exec.combo.0");
  assert.equal(res.nq.comboId, "c_test");
  assert.equal(res.nq.exec, true);
  assert.equal(res.kHidden, -1, "knownLastShotTick раскрыл тик при невидимом промахе без звука/урона");
  assert.ok(res.kHurt >= 0, "knownLastShotTick не учёл прямое попадание");
  assert.equal(res.checkedOverlap, true, "Phase 7.4: не найдена пара перекрывающихся зон ZONEMAP на Mirage");
  assert.equal(res.zDiff, true, "bzOf(x, y, false, z) не разделил этажи перекрывающихся зон");
  assert.equal(res.foundPair, true, "Phase 7.4: не найдена пара точек с visParts.side !== 0 у SITES.A");
  assert.ok(res.ss && res.ss.at, "Phase 7.4: _shoulderShot.at не записан в tryShoot");
  assert.equal(res.ss.by, undefined, "_shoulderShot не должен содержать прямую ссылку на врага");
  assert.equal(res.ss.at.weapon, null, "_shoulderShot.at не должен содержать скрытое оружие при ssVis=false");
  assert.ok(Number.isFinite(res.ss.at.z), "_shoulderShot.at.z должен быть числом");
});

test("Phase 7.5 (V654 guard): анти-пинг-понг переколов (tRecallGate) и запрет самоубийственных бросков под прямым огнём", () => {
  const { load } = require("../node/core_run.js");
  const EV = load(path.join(ROOT, "dist/core-mirage.js"));
  const res = EV(`(function(){
    labSet(null);
    freshMatch(290928);
    while (roundState !== "live" && tick < 2000) stepTick();
    var t0 = bots.filter(function(b){ return b.team === "T" && b.alive; })[0];
    var ct0 = bots.filter(function(b){ return b.team === "CT" && b.alive; })[0];
    t0.nades.flash = 1;
    t0._sawEnemy = true;
    t0._nearestEnemyBot = ct0;
    t0.baseX = SITES.A.x; t0.baseY = SITES.A.y; t0.x = SITES.A.x; t0.y = SITES.A.y;
    ct0.x = SITES.A.x + 120; ct0.y = SITES.A.y; ct0.baseX = ct0.x; ct0.baseY = ct0.y;
    var unsafeRes = nadeContactSafe(t0, "flash", { x: SITES.B.x, y: SITES.B.y, z: SITES.B.z }, { now: true });

    var altSite = teamTac.T.site === "A" ? "B" : "A";
    var g1 = tRecallGate(teamTac.T, altSite, "switch", "тест 1");
    var g2 = tRecallGate(teamTac.T, teamTac.T.site, "switch", "тест 2 подряд");
    return JSON.stringify({
      unsafeOk: unsafeRes ? unsafeRes.ok : null,
      g1Ok: !!g1,
      g2Ok: !!g2
    });
  })()`);
  const parsed = JSON.parse(res);
  assert.equal(parsed.unsafeOk, false, "nadeContactSafe должен блокировать дальнюю гранату при прямом контакте с близким врагом");
  assert.equal(parsed.g1Ok, true, "первый обоснованный перекол tRecallGate должен проходить");
  assert.equal(parsed.g2Ok, false, "немедленный второй перекол должен блокироваться tRecallGate против пинг-понга");
});
