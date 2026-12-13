#!/usr/bin/env node
"use strict";
// Расширенная сравнительная диагностика подсистемы взгляда (7.3 -> 7.4 -> 7.4.1).
// Единая неинвазивная методика (readOnly bzOf): разделение 3 слоёв (plan / arbiter / exec),
// фактический closeK, исключение неполных/межраундовых окон, учёт эпизодов и длительности,
// классификация обоснованности по информации на момент t0 и переклассификация freshBoth.
// Запуск: node tools/dev/diag_block7_4_look.js [--out=path.json] [--ticks=6000]

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  let out = null;
  let ticks = 6000;
  for (const a of argv) {
    if (a.startsWith("--out=")) out = a.slice(6);
    else if (a.startsWith("--ticks=")) ticks = Math.max(1000, parseInt(a.slice(8), 10) || 6000);
  }
  return { out, ticks };
}

function loadCore(mapName) {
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
  return ctx.__ev;
}

function runMap(mapName, seeds, ticks) {
  const ev = loadCore(mapName);
  const perSeed = [];
  for (const seed of seeds) {
    const r = ev(`(function(){
      freshMatch(${seed});
      LOOKDBG.on = true;
      var T_WIN = 192; // 3 с вперёд (TICK_HZ * 3)
      var enemyZoneByTick = [];
      var roundByTick = [];
      var stateByTick = [];
      var prevSaw = {};
      var kills = 0, prevKills = 0, roundsFinished = 0, prevRound = 1;

      var spillover = { n: 0, thSum: 0, foeInZone: 0, foeInNbr: 0, closeKApplied: 0, closeDirectApplied: 0, wonPlan: 0, inRear: 0, direct: 0, farOnly: 0, farWon: 0, farWonEmerged: 0, directWon: 0, directWonEmerged: 0, emerged3s: 0, excludedWindows: 0, _pending: [], _pf: [], _pd: [] };
      var planEff = { total: 0, belKnown: 0, proactive: 0, pickKnownStr: 0, closeKInPick: 0, closeDirectInPick: 0, emergedAll: 0, emergedKnown: 0, emergedProactive: 0, excludedWindows: 0, _pending: [] };
      var basis = {
        realKnown: { total: 0, emerged3s: 0, excluded: 0 },
        diffusePrior: { total: 0, emerged3s: 0, excluded: 0 },
        justifiedDirectPreaim: { total: 0, emerged3s: 0, excluded: 0 },
        unjustifiedFarSpill: { total: 0, emerged3s: 0, excluded: 0, beatKnown: 0 },
        otherProactive: { total: 0, emerged3s: 0, excluded: 0 },
        knownStrChoice: { total: 0 }
      };
      var layers = {
        plan: { total: 0, zoneNum: 0, knownStr: 0, posStr: 0, postStr: 0, otherStr: 0, none: 0 },
        arbiter: { liveTicks: 0, byReason: {}, planAdopted: 0, nullFinalLookReason: 0 },
        exec: { withFinal: 0, aligned25ToFinal: 0, planAdoptedTicks: 0, aligned25WhenPlan: 0, wallClose: 0, liveBotTicks: 0 }
      };
      var contacts = { total: 0, warned35: 0, side60: 0, missed60: 0, bySeen: 0, byHurt: 0 };
      var teamOverlap = { totalPlanBots: 0, dupPairs600: 0, uncoveredAtDup: 0, freshSameZone: 0, freshOtherZone: 0, nonFreshUncov: 0, oppTicks: 0 };
      var reg016c = { freezeBotsChecked: 0, leaksLd: 0, leaksArb: 0, leaksPlan: 0, leaksZones: 0 };
      var reg016d = { nullFinalLookReason: 0 };
      var m100t2005 = null;

      var epTracker = {};
      function epRec(bucket, key, tickNow, stepMax){
        var m = epTracker[bucket] || (epTracker[bucket] = { samples: 0, episodes: 0, totalDur: 0, maxDur: 0, active: {} });
        m.samples++;
        var cur = m.active[key];
        if(cur && (tickNow - cur.last) <= stepMax){
          cur.last = tickNow;
        } else {
          if(cur){
            var dur = cur.last - cur.start + stepMax;
            m.episodes++; m.totalDur += dur; if(dur > m.maxDur) m.maxDur = dur;
          }
          m.active[key] = { start: tickNow, last: tickNow };
        }
      }
      function epFlush(){
        var out = {};
        for(var bk in epTracker){
          var m = epTracker[bk];
          for(var k in m.active){
            var cur = m.active[k], dur = cur.last - cur.start + cur.stepMaxSafe;
            if(!cur.stepMaxSafe) dur = cur.last - cur.start + (bk === "wallClose" ? 1 : 8);
            m.episodes++; m.totalDur += dur; if(dur > m.maxDur) m.maxDur = dur;
          }
          out[bk] = { samples: m.samples, episodes: m.episodes, totalDurTicks: m.totalDur, avgDurTicks: m.episodes ? +(m.totalDur / m.episodes).toFixed(1) : 0, maxDurTicks: m.maxDur };
        }
        return out;
      }

      // Проверка реальной свежести угрозы в самой зоне p1 (без ложного 2D-радиуса за стеной)
      function isRealFreshInZone(b, zoneIdx){
        if(zoneIdx < 0 || typeof threatKnownEnemies !== "function") return false;
        var list = threatKnownEnemies(b.team, {maxAge: 3*TICK_HZ, maxDist: 9000, includeSounds: false});
        var cZ = BZ.cent[zoneIdx];
        for(var li = 0; li < list.length; li++){
          var q = list[li];
          if(cZ && cZ.z != null && q.z != null && typeof navSameFloorZ === "function" && !navSameFloorZ(cZ.z, q.z, FLOOR_TIER_Z)) continue;
          var qz = bzOf(q.x, q.y, true, q.z);
          if(qz === zoneIdx) return true;
          if(BZ.nbr[zoneIdx] && BZ.nbr[zoneIdx].indexOf(qz) >= 0 && cZ && DM.hypot(q.x - cZ.x, q.y - cZ.y) < 220 && hasLOS(q.x, q.y, cZ.x, cZ.y, q.z, cZ.z)) return true;
        }
        return false;
      }

      // Оценка прямого соседа (работает одинаково в 7.3 без directNbr и в 7.4/7.4.1)
      function evalDirectNbr(team, pj, zd){
        if(zd && zd.directNbr != null) return zd.directNbr;
        if(!BZ.nbr[pj]) return 0;
        var sum = 0;
        for(var ni = 0; ni < BZ.nbr[pj].length; ni++){
          var nn = BZ.nbr[pj][ni];
          if(typeof reachPossible === "function" && !reachPossible(team, nn)) continue;
          sum += (beliefZoneKnown(team, nn) || 0) * LOOK.nbrW;
        }
        return sum;
      }

      var maxTickSeen = 0;
      for(var i = 0; i < ${ticks}; i++){
        stepTick();
        var t = tick;
        if(t > maxTickSeen) maxTickSeen = t;
        if(roundNum > prevRound){ roundsFinished += (roundNum - prevRound); prevRound = roundNum; }
        if(killfeed.length > prevKills){ kills += (killfeed.length - prevKills); prevKills = killfeed.length; }

        var ez = { T: {}, CT: {} };
        for(var bi = 0; bi < bots.length; bi++){
          var bo = bots[bi];
          if(!bo.alive) continue;
          var bzIdx = bzOf(bo.x, bo.y, true, bo.z);
          if(bzIdx >= 0) ez[bo.team][bzIdx] = true;
        }
        enemyZoneByTick[t] = ez;
        roundByTick[t] = roundNum;
        stateByTick[t] = roundState;

        if(roundState === "freeze" && roundNum >= 2){
          for(var fi = 0; fi < bots.length; fi++){
            var fb = bots[fi];
            reg016c.freezeBotsChecked++;
            if(fb._ld != null) reg016c.leaksLd++;
            if(fb._ldArb != null) reg016c.leaksArb++;
            if(fb._ldPlan != null) reg016c.leaksPlan++;
            if(fb._ldZones != null) reg016c.leaksZones++;
          }
          prevSaw = {};
          continue;
        }
        if(roundState !== "live"){
          prevSaw = {};
          continue;
        }

        var byTeamAlive = { CT: [], T: [] };
        for(var li2 = 0; li2 < bots.length; li2++){
          var b = bots[li2];
          if(!b.alive) continue;
          byTeamAlive[b.team].push(b);
          var foeTeam = b.team === "CT" ? "T" : "CT";
          var foeMap = ez[foeTeam];
          var zb = bzOf(b.x, b.y, true, b.z);

          // Слой 2 (финальный арбитр) и Слой 3 (исполнение) — каждый live-тик
          layers.arbiter.liveTicks++;
          var rf = b._ld ? (b._ld.reasonFinal || "null") : (b.lookReason || "null");
          layers.arbiter.byReason[rf] = (layers.arbiter.byReason[rf] || 0) + 1;
          if(rf === "look") layers.arbiter.planAdopted++;
          if(b._ld && b._ld.final === null && b._ld.reasonFinal === "look"){
            reg016d.nullFinalLookReason++;
            layers.arbiter.nullFinalLookReason++;
          }

          if(b.facing != null && typeof lookWallClose === "function"){
            var lookPt = (b._ld && b._ld.final) ? b._ld.final : b.lookTarget;
            if(lookPt && lookPt.x != null && lookPt.y != null){
              layers.exec.withFinal++;
              var wantA = DM.atan2(lookPt.y - b.y, lookPt.x - b.x);
              if(Math.abs(DM.wrapPi(b.facing - wantA)) <= 0.45) layers.exec.aligned25ToFinal++;
            }
            if(rf === "look" && b._lkPt && b._lkPt.x != null){
              layers.exec.planAdoptedTicks++;
              var planA = DM.atan2(b._lkPt.y - b.y, b._lkPt.x - b.x);
              if(Math.abs(DM.wrapPi(b.facing - planA)) <= 0.45) layers.exec.aligned25WhenPlan++;
            }
            var aheadPt = { x: b.x + DM.cos(b.facing) * 120, y: b.y + DM.sin(b.facing) * 120 };
            if(!b._sawEnemy && lookWallClose(b, aheadPt)){
              layers.exec.wallClose++;
              epRec("wallClose", b.id + ":" + roundNum, t, 1);
            }
            layers.exec.liveBotTicks++;
          }

          // Контакты (первое обнаружение врага или получение выстрела)
          var wasSaw = !!prevSaw[b.id];
          var nowSaw = !!b._sawEnemy;
          var newHurt = b._hurtT === t && b._hurtSrc !== "молотов" && b._hurtSrc !== "зажигательная" && b._hurtFrom && b._hurtFrom.x != null;
          if((!wasSaw && nowSaw && b._nearestEnemyBot) || newHurt){
            var tgt = (!wasSaw && nowSaw && b._nearestEnemyBot) ? b._nearestEnemyBot : b._hurtFrom;
            if(b.facing != null && tgt && tgt.x != null && DM.hypot(tgt.x - b.x, tgt.y - b.y) > 20){
              var aToFoe = DM.atan2(tgt.y - b.y, tgt.x - b.x);
              var degErr = Math.abs(DM.wrapPi(b.facing - aToFoe)) * 180 / Math.PI;
              contacts.total++;
              if(!wasSaw && nowSaw) contacts.bySeen++; else contacts.byHurt++;
              if(degErr <= 35) contacts.warned35++;
              else if(degErr <= 60) contacts.side60++;
              else contacts.missed60++;
            }
          }
          prevSaw[b.id] = nowSaw;

          // Слой 1 (план взгляда каждые 8 тиков)
          if(t % LOOK.planTicks === 0 && b._ldZones && zb >= 0){
            var D = b._ldZones;
            var ED = typeof enemySpawnDist === "function" ? enemySpawnDist(b.team) : null;
            var cands = (b._ldPlan && b._ldPlan.cands) ? b._ldPlan.cands : [];
            var pickJ = b._ldPlan ? b._ldPlan.pick : null;
            var pickCand = cands.filter(function(c){ return c.j === pickJ; })[0] || null;
            var candByZone = {};
            for(var ci = 0; ci < cands.length; ci++){
              var cc = cands[ci];
              if(typeof cc.j === "number"){
                var cz = cc.j >= 1000 ? cc.j - 1000 : cc.j;
                if(!candByZone[cz] || cc.sc > candByZone[cz].sc) candByZone[cz] = cc;
              }
            }

            // Инвентаризация выбора плана
            layers.plan.total++;
            if(pickJ == null) layers.plan.none++;
            else if(typeof pickJ === "number") layers.plan.zoneNum++;
            else if(pickJ === "known") layers.plan.knownStr++;
            else if(String(pickJ).indexOf("pos:") === 0) layers.plan.posStr++;
            else if(String(pickJ).indexOf("post") === 0) layers.plan.postStr++;
            else layers.plan.otherStr++;

            if(pickJ === "known"){
              basis.knownStrChoice.total++;
            }

            // Проверяем, есть ли в cands сильный известный кандидат
            var knCand = cands.filter(function(c){ return c.j === "known" && !c.dead; })[0] || null;
            var hasStrongKnown = !!(knCand && knCand.sc > 0.05);
            var BL = kvLast(b.team);
            var hasRealZoneInCands = false;
            var realZoneMap = {};
            for(var eid in BL){
              var lr = BL[eid];
              if(lr && t - lr.tick <= 12 * TICK_HZ){
                var rbz = bzOf(lr.x, lr.y, true, lr.z);
                if(rbz >= 0){ realZoneMap[rbz] = true; if(candByZone[rbz] && candByZone[rbz].sc > 0.05) hasRealZoneInCands = true; }
              }
            }

            for(var jKey in D){
              var j = +jKey;
              if(!isFinite(j) || j < 0 || j >= BZ.ids.length) continue;
              var zd = D[j];
              if(!zd || zd.skip) continue;
              if((zd.bel || 0) < 0.01 && (zd.th || 0) >= 0.25){
                var czCand = candByZone[j];
                var hasCloseK = !!(czCand && czCand.f && czCand.f.some(function(it){ return it[0] === "близко"; }));
                var hasCloseDir = !!(czCand && czCand.f && czCand.f.some(function(it){ return it[0] === "близкий выход"; }));
                var dirNbr = evalDirectNbr(b.team, j, zd);
                var isDir = dirNbr >= 0.05;
                var won = (pickJ === j || pickJ === 1000 + j);

                spillover.n++;
                spillover.thSum += zd.th || 0;
                if(foeMap[j]) spillover.foeInZone++;
                if(BZ.nbr[j] && BZ.nbr[j].some(function(nn){ return !!foeMap[nn]; })) spillover.foeInNbr++;
                if(hasCloseK) spillover.closeKApplied++;
                if(hasCloseDir) spillover.closeDirectApplied++;
                if(isDir) spillover.direct++; else spillover.farOnly++;
                if(won){
                  spillover.wonPlan++;
                  if(isDir){
                    spillover.directWon++;
                    epRec("directSpillWon", b.id + ":" + roundNum + ":" + j, t, 8);
                    spillover._pd.push({ t0: t, t1: t + T_WIN, r0: roundNum, foeTeam: foeTeam, j: j });
                  } else {
                    spillover.farWon++;
                    epRec("farSpillWon", b.id + ":" + roundNum + ":" + j, t, 8);
                    spillover._pf.push({ t0: t, t1: t + T_WIN, r0: roundNum, foeTeam: foeTeam, j: j });
                  }
                  if(hasStrongKnown || hasRealZoneInCands) epRec("spillBeatKnown", b.id + ":" + roundNum + ":" + j, t, 8);
                }
                if(ED && ED[j] > ED[zb] + LOOK.rearMargin) spillover.inRear++;
                spillover._pending.push({ t0: t, t1: t + T_WIN, r0: roundNum, foeTeam: foeTeam, j: j });
              }
            }

            if(pickCand && typeof pickCand.j === "number" && pickCand.j >= 0){
              var pj = pickCand.j >= 1000 ? pickCand.j - 1000 : pickCand.j;
              if(pj >= 0 && pj < BZ.ids.length){
                var dzP = D[pj] || null;
                var belP = (dzP && dzP.bel) || beliefZoneKnown(b.team, pj) || 0;
                var isKnown = belP >= 0.05;
                var hasRealP = !!realZoneMap[pj];
                var reachNowP = dzP && dzP.reach != null ? !!dzP.reach : (typeof reachPossible === "function" ? reachPossible(b.team, pj) : true);
                var etaP = dzP && dzP.eta != null ? dzP.eta : (REACH[b.team] && isFinite(REACH[b.team][pj]) ? Math.max(0, (REACH[b.team][pj] - t) / TICK_HZ) : 999);
                var dirP = evalDirectNbr(b.team, pj, dzP);
                var thP = dzP ? (dzP.th || 0) : 0;

                if(pickCand.f && pickCand.f.some(function(it){ return it[0] === "близко"; })) planEff.closeKInPick++;
                if(pickCand.f && pickCand.f.some(function(it){ return it[0] === "близкий выход"; })) planEff.closeDirectInPick++;

                var basisCat = "otherProactive";
                var beatKnFlag = false;
                if(hasRealP) basisCat = "realKnown";
                else if(isKnown) basisCat = "diffusePrior";
                else if(dirP >= 0.05 && reachNowP) basisCat = "justifiedDirectPreaim";
                else if(belP < 0.01 && dirP < 0.05 && (thP >= 0.25 || (!reachNowP && etaP > 0.25 && thP >= 0.20))){
                  basisCat = "unjustifiedFarSpill";
                  if(hasStrongKnown || hasRealZoneInCands) beatKnFlag = true;
                  epRec("unjustifiedFarSpill", b.id + ":" + roundNum + ":" + pj, t, 8);
                }

                planEff._pending.push({ t0: t, t1: t + T_WIN, r0: roundNum, foeTeam: foeTeam, j: pj, isKnown: isKnown, basisCat: basisCat, beatKn: beatKnFlag });
              }
            }
          }
        }

        // Командное перекрытие внимания (<= 600 px) каждые 8 тиков
        if(t % LOOK.planTicks === 0){
          ["CT", "T"].forEach(function(tm){
            var arr = byTeamAlive[tm];
            if(arr.length < 2) return;
            teamOverlap.oppTicks++;
            var covZ = {};
            for(var ai = 0; ai < arr.length; ai++){
              var ba = arr[ai];
              var pjA = ba._ldPlan && typeof ba._ldPlan.pick === "number" ? (ba._ldPlan.pick >= 1000 ? ba._ldPlan.pick - 1000 : ba._ldPlan.pick) : -1;
              if(pjA >= 0) covZ[pjA] = true;
              else if(ba._sawEnemy || (ba._lookLvl || 0) >= LOOK_LEVEL.sound){
                var cPt = (ba._sawEnemy && ba._nearestEnemyBot) ? ba._nearestEnemyBot : ba.lookTarget;
                if(cPt && cPt.x != null){ var az = bzOf(cPt.x, cPt.y, true, cPt.z); if(az >= 0) covZ[az] = true; }
              }
            }
            for(var i1 = 0; i1 < arr.length; i1++){
              var b1 = arr[i1];
              var p1 = b1._ldPlan && typeof b1._ldPlan.pick === "number" ? (b1._ldPlan.pick >= 1000 ? b1._ldPlan.pick - 1000 : b1._ldPlan.pick) : -1;
              if(p1 < 0) continue;
              teamOverlap.totalPlanBots++;
              for(var i2 = i1 + 1; i2 < arr.length; i2++){
                var b2 = arr[i2];
                if(DM.hypot(b1.x - b2.x, b1.y - b2.y) > 600) continue;
                var p2 = b2._ldPlan && typeof b2._ldPlan.pick === "number" ? (b2._ldPlan.pick >= 1000 ? b2._ldPlan.pick - 1000 : b2._ldPlan.pick) : -1;
                if(p2 === p1){
                  teamOverlap.dupPairs600++;
                  var pairKey = [b1.id, b2.id].sort().join("+") + ":" + roundNum + ":" + p1;
                  epRec("dupAll", pairKey, t, 8);
                  var hasUncovered = [b1, b2].some(function(bx){
                    var liveC = bx._lkC || [];
                    return bx._ldPlan && Array.isArray(bx._ldPlan.cands) && bx._ldPlan.cands.some(function(c, cIdx){
                      if(c.dead || (liveC[cIdx] && liveC[cIdx]._dead)) return false;
                      var cj = typeof c.j === "number" ? (c.j >= 1000 ? c.j - 1000 : c.j) : -1;
                      return cj >= 0 && cj !== p1 && !covZ[cj] && c.sc >= LOOK.claimMin;
                    });
                  });
                  if(hasUncovered){
                    teamOverlap.uncoveredAtDup++;
                    var pk1 = b1._ldPlan.cands.filter(function(c){ return c.j === b1._ldPlan.pick; })[0];
                    var pk2 = b2._ldPlan.cands.filter(function(c){ return c.j === b2._ldPlan.pick; })[0];
                    var bothFresh = !!(pk1 && pk1.fresh) && !!(pk2 && pk2.fresh);
                    if(!bothFresh){
                      teamOverlap.nonFreshUncov++;
                      epRec("dupNonFreshUncov", pairKey, t, 8);
                    } else {
                      if(isRealFreshInZone(b1, p1) && isRealFreshInZone(b2, p1)){
                        teamOverlap.freshSameZone++;
                        epRec("dupFreshSameZone", pairKey, t, 8);
                      } else {
                        teamOverlap.freshOtherZone++;
                        epRec("dupFreshOtherZone", pairKey, t, 8);
                      }
                    }
                  }
                }
              }
            }
          });
        }

        // Адресный срез Mirage seed=100, t=2005 (T3)
        if("${mapName}" === "mirage" && ${seed} === 100 && t === 2005){
          var t3 = bots.filter(function(o){ return o.id === "T3"; })[0] || bots.filter(function(o){ return o.team === "T"; })[3];
          if(t3){
            var dzT3 = t3._ldZones || {};
            var dump = {};
            for(var dk in dzT3){
              var jIdx = +dk;
              if(!isFinite(jIdx) || jIdx < 0 || jIdx >= BZ.ids.length) continue;
              var nm = zoneUserName(BZ.ids[jIdx]) || BZ.ids[jIdx];
              if(/T Spawn|Side Alley|Top Mid|T Ramp|Apps/.test(nm) || (t3._ldPlan && (t3._ldPlan.pick === jIdx || t3._ldPlan.pick === 1000 + jIdx))){
                dump[nm] = dzT3[dk];
              }
            }
            for(var ek = 0; ek < BZ.ids.length; ek++){
              var enm = zoneUserName(BZ.ids[ek]) || BZ.ids[ek];
              if(/T Spawn|Side Alley|T Apps/.test(enm) && !dump[enm]){
                var niE = typeof nbrThreatInfo === "function" ? nbrThreatInfo("T", ek, bzOf(t3.x, t3.y, true, t3.z), null) : null;
                dump[enm] = { reach: typeof reachPossible === "function" ? reachPossible("T", ek) : null, eta: REACH.T && isFinite(REACH.T[ek]) ? +Math.max(0, (REACH.T[ek] - t)/TICK_HZ).toFixed(2) : null, bel: beliefZoneKnown("T", ek), nbr: niE ? +niE.total.toFixed(4) : 0, directNbr: niE ? +niE.direct.toFixed(4) : 0, farNbr: niE && niE.far != null ? +niE.far.toFixed(4) : null, absentFromCands: true };
              }
            }
            m100t2005 = {
              x: +t3.x.toFixed(1), y: +t3.y.toFixed(1), z: +(t3.z || 0).toFixed(1),
              pick: t3._ldPlan ? t3._ldPlan.pick : null,
              candsTop: (t3._ldPlan && t3._ldPlan.cands ? t3._ldPlan.cands.slice().sort(function(a,c){return c.sc-a.sc;}).slice(0,5).map(function(c){
                var znm = typeof c.j === "number" ? (zoneUserName(BZ.ids[c.j>=1000?c.j-1000:c.j]) || c.j) : c.j;
                return { zone: znm, j: c.j, sc: +c.sc.toFixed(4), fresh: !!c.fresh, f: c.f };
              }) : []),
              zones: dump
            };
          }
        }
      }

      // Проверка полного окна (исключаем обрезанные хвостом симуляции или переходом между раундами)
      function isFullWindow(t0, t1, r0){
        if(t1 > maxTickSeen) return false;
        for(var tt = t0 + 1; tt <= t1; tt++){
          if(roundByTick[tt] !== r0 || stateByTick[tt] !== "live") return false;
        }
        return true;
      }
      function checkEmerged(arr, onHit, onExcl){
        for(var ai = 0; ai < arr.length; ai++){
          var q = arr[ai];
          if(!isFullWindow(q.t0, q.t1, q.r0)){ if(onExcl) onExcl(q); continue; }
          var hit = false;
          for(var tt = q.t0 + 1; tt <= q.t1; tt++){
            var em = enemyZoneByTick[tt];
            if(em && em[q.foeTeam] && em[q.foeTeam][q.j]){ hit = true; break; }
          }
          onHit(q, hit);
        }
      }

      checkEmerged(spillover._pending, function(q, hit){ if(hit) spillover.emerged3s++; }, function(){ spillover.excludedWindows++; });
      checkEmerged(spillover._pd, function(q, hit){ if(hit) spillover.directWonEmerged++; }, null);
      checkEmerged(spillover._pf, function(q, hit){ if(hit) spillover.farWonEmerged++; }, null);
      delete spillover._pending; delete spillover._pd; delete spillover._pf;

      checkEmerged(planEff._pending, function(q, hit){
        planEff.total++;
        if(q.isKnown) planEff.belKnown++; else planEff.proactive++;
        if(hit){
          planEff.emergedAll++;
          if(q.isKnown) planEff.emergedKnown++; else planEff.emergedProactive++;
        }
        var bCat = basis[q.basisCat];
        bCat.total++;
        if(hit) bCat.emerged3s++;
        if(q.beatKn) bCat.beatKnown++;
      }, function(q){
        planEff.excludedWindows++;
        basis[q.basisCat].excluded++;
      });
      delete planEff._pending;

      return {
        seed: ${seed}, kills, roundsFinished,
        spillover, planEff, basis, layers, contacts, teamOverlap,
        episodes: epFlush(), reg016c, reg016d, m100t2005
      };
    })()`);
    perSeed.push(r);
  }
  return perSeed;
}

function agg(list) {
  const sum = {
    kills: 0, roundsFinished: 0,
    spillover: { n: 0, thSum: 0, foeInZone: 0, foeInNbr: 0, closeKApplied: 0, closeDirectApplied: 0, wonPlan: 0, inRear: 0, direct: 0, farOnly: 0, farWon: 0, farWonEmerged: 0, directWon: 0, directWonEmerged: 0, emerged3s: 0, excludedWindows: 0 },
    planEff: { total: 0, belKnown: 0, proactive: 0, pickKnownStr: 0, closeKInPick: 0, closeDirectInPick: 0, emergedAll: 0, emergedKnown: 0, emergedProactive: 0, excludedWindows: 0 },
    basis: {
      realKnown: { total: 0, emerged3s: 0, excluded: 0 },
      diffusePrior: { total: 0, emerged3s: 0, excluded: 0 },
      justifiedDirectPreaim: { total: 0, emerged3s: 0, excluded: 0 },
      unjustifiedFarSpill: { total: 0, emerged3s: 0, excluded: 0, beatKnown: 0 },
      otherProactive: { total: 0, emerged3s: 0, excluded: 0 },
      knownStrChoice: { total: 0 }
    },
    layers: {
      plan: { total: 0, zoneNum: 0, knownStr: 0, posStr: 0, postStr: 0, otherStr: 0, none: 0 },
      arbiter: { liveTicks: 0, byReason: {}, planAdopted: 0, nullFinalLookReason: 0 },
      exec: { withFinal: 0, aligned25ToFinal: 0, planAdoptedTicks: 0, aligned25WhenPlan: 0, wallClose: 0, liveBotTicks: 0 }
    },
    contacts: { total: 0, warned35: 0, side60: 0, missed60: 0, bySeen: 0, byHurt: 0 },
    teamOverlap: { totalPlanBots: 0, dupPairs600: 0, uncoveredAtDup: 0, freshSameZone: 0, freshOtherZone: 0, nonFreshUncov: 0, oppTicks: 0 },
    episodes: {},
    reg016c: { freezeBotsChecked: 0, leaksLd: 0, leaksArb: 0, leaksPlan: 0, leaksZones: 0 },
    reg016d: { nullFinalLookReason: 0 }
  };
  for (const r of list) {
    sum.kills += r.kills || 0;
    sum.roundsFinished += r.roundsFinished || 0;
    for (const grp of ["spillover", "planEff", "contacts", "teamOverlap", "reg016c", "reg016d"]) {
      for (const k of Object.keys(sum[grp])) sum[grp][k] += (r[grp][k] || 0);
    }
    for (const bk of Object.keys(sum.basis)) {
      for (const k of Object.keys(sum.basis[bk])) sum.basis[bk][k] += (r.basis[bk][k] || 0);
    }
    for (const lk of ["plan", "exec"]) {
      for (const k of Object.keys(sum.layers[lk])) sum.layers[lk][k] += (r.layers[lk][k] || 0);
    }
    sum.layers.arbiter.liveTicks += r.layers.arbiter.liveTicks || 0;
    sum.layers.arbiter.planAdopted += r.layers.arbiter.planAdopted || 0;
    sum.layers.arbiter.nullFinalLookReason += r.layers.arbiter.nullFinalLookReason || 0;
    for (const rk of Object.keys(r.layers.arbiter.byReason || {})) {
      sum.layers.arbiter.byReason[rk] = (sum.layers.arbiter.byReason[rk] || 0) + r.layers.arbiter.byReason[rk];
    }
    for (const ek of Object.keys(r.episodes || {})) {
      const src = r.episodes[ek];
      const dst = sum.episodes[ek] || (sum.episodes[ek] = { samples: 0, episodes: 0, totalDurTicks: 0, avgDurTicks: 0, maxDurTicks: 0 });
      dst.samples += src.samples; dst.episodes += src.episodes; dst.totalDurTicks += src.totalDurTicks;
      if (src.maxDurTicks > dst.maxDurTicks) dst.maxDurTicks = src.maxDurTicks;
      dst.avgDurTicks = dst.episodes ? +(dst.totalDurTicks / dst.episodes).toFixed(1) : 0;
    }
  }
  const pct = (a, b) => b ? +((100 * a) / b).toFixed(2) : 0;
  const fullSpill = Math.max(0, sum.spillover.n - sum.spillover.excludedWindows);
  return {
    counts: sum,
    rates: {
      spillAvgTh: sum.spillover.n ? +(sum.spillover.thSum / sum.spillover.n).toFixed(3) : 0,
      spillFoeInZonePct: pct(sum.spillover.foeInZone, sum.spillover.n),
      spillEmerged3sPct: pct(sum.spillover.emerged3s, fullSpill),
      farSpillPct: pct(sum.spillover.farOnly, sum.spillover.n),
      farWonEmergedPct: pct(sum.spillover.farWonEmerged, sum.spillover.farWon),
      planEmergedAllPct: pct(sum.planEff.emergedAll, sum.planEff.total),
      planEmergedKnownPct: pct(sum.planEff.emergedKnown, sum.planEff.belKnown),
      planEmergedProactivePct: pct(sum.planEff.emergedProactive, sum.planEff.proactive),
      realKnownEmergedPct: pct(sum.basis.realKnown.emerged3s, sum.basis.realKnown.total),
      justifiedPreaimEmergedPct: pct(sum.basis.justifiedDirectPreaim.emerged3s, sum.basis.justifiedDirectPreaim.total),
      unjustifiedFarSpillPct: pct(sum.basis.unjustifiedFarSpill.total, sum.planEff.total),
      planAdoptedByArbiterPct: pct(sum.layers.arbiter.planAdopted, sum.layers.arbiter.liveTicks),
      facingAligned25Pct: pct(sum.layers.exec.aligned25ToFinal, sum.layers.exec.withFinal),
      facingAligned25WhenPlanPct: pct(sum.layers.exec.aligned25WhenPlan, sum.layers.exec.planAdoptedTicks),
      facingWallClosePct: pct(sum.layers.exec.wallClose, sum.layers.exec.liveBotTicks),
      contactWarned35Pct: pct(sum.contacts.warned35, sum.contacts.total),
      contactSide60Pct: pct(sum.contacts.side60, sum.contacts.total),
      contactMissed60Pct: pct(sum.contacts.missed60, sum.contacts.total),
      dupUncoveredPct: pct(sum.teamOverlap.uncoveredAtDup, sum.teamOverlap.dupPairs600),
      dupNonFreshUncovPct: pct(sum.teamOverlap.nonFreshUncov, sum.teamOverlap.dupPairs600),
      dupFreshOtherZonePct: pct(sum.teamOverlap.freshOtherZone, sum.teamOverlap.dupPairs600)
    },
    seeds: list
  };
}

const args = parseArgs(process.argv.slice(2));
const mirageSeeds = runMap("mirage", [100, 77, 120], args.ticks);
const ancientSeeds = runMap("ancient", [120, 77, 100, 121, 122, 123], args.ticks);
const report = {
  ticksPerSeed: args.ticks,
  mirage: agg(mirageSeeds),
  ancient: agg(ancientSeeds)
};

if (args.out) {
  const outAbs = path.resolve(ROOT, args.out);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(outAbs, JSON.stringify(report, null, 2), "utf8");
  console.log("Saved:", outAbs);
}
console.log("MIRAGE RATES:", JSON.stringify(report.mirage.rates));
console.log("MIRAGE BASIS:", JSON.stringify(report.mirage.counts.basis), "OVERLAP:", JSON.stringify(report.mirage.counts.teamOverlap));
console.log("ANCIENT RATES:", JSON.stringify(report.ancient.rates));
console.log("ANCIENT BASIS:", JSON.stringify(report.ancient.counts.basis), "OVERLAP:", JSON.stringify(report.ancient.counts.teamOverlap));
const t2005 = mirageSeeds.find(s => s.seed === 100)?.m100t2005;
if (t2005) console.log("Mirage#100 t=2005 T3 pick:", JSON.stringify(t2005.pick), "zones:", JSON.stringify(t2005.zones));
