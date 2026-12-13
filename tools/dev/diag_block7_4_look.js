#!/usr/bin/env node
"use strict";
// Диагностика подсистемы взгляда и угроз зон до/после Блока 7.4 (уточнения №7 и №8).
// Запуск: node tools/dev/diag_block7_4_look.js [--out=path.json] [--ticks=4500]

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");

function parseArgs(argv) {
  let out = null;
  let ticks = 4500;
  for (const a of argv) {
    if (a.startsWith("--out=")) out = a.slice(6);
    else if (a.startsWith("--ticks=")) ticks = Math.max(1000, parseInt(a.slice(8), 10) || 4500);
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
      var T_WIN = 192; // 3 секунды вперёд (TICK_HZ * 3)
      var enemyZoneByTick = []; // [t] -> { T: Set/map зоны, CT: map }
      var spillover = { n: 0, thSum: 0, foeInZone: 0, foeInNbr: 0, closeK: 0, wonPlan: 0, inRear: 0, _pending: [] };
      var planEff = { total: 0, belKnown: 0, proactive: 0, _pending: [], emergedAll: 0, emergedKnown: 0, emergedProactive: 0 };
      var facingStats = { liveBotTicks: 0, aligned25: 0, withTarget: 0, wallClose: 0 };
      var contacts = { total: 0, warned35: 0, side60: 0, missed60: 0, bySeen: 0, byHurt: 0 };
      var teamOverlap = { totalPlanBots: 0, dupPairs600: 0, uncoveredAtDup: 0, oppTicks: 0 };
      var reg016c = { freezeBotsChecked: 0, leaksLd: 0, leaksArb: 0, leaksPlan: 0, leaksZones: 0 };
      var reg016d = { nullFinalLookReason: 0 };
      var m100t2005 = null;
      var prevSaw = {};

      for(var i = 0; i < ${ticks}; i++){
        stepTick();
        var t = tick;

        // Карта реальных зон живых игроков по командам (для проверки появления в следующие 3 с)
        var ez = { T: {}, CT: {} };
        for(var bi = 0; bi < bots.length; bi++){
          var bo = bots[bi];
          if(!bo.alive) continue;
          var bzIdx = bzOf(bo.x, bo.y, true, bo.z);
          if(bzIdx >= 0) ez[bo.team][bzIdx] = true;
        }
        enemyZoneByTick[t] = ez;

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

        // Индивидуальные метрики по живым ботам
        var byTeamAlive = { CT: [], T: [] };
        for(var li = 0; li < bots.length; li++){
          var b = bots[li];
          if(!b.alive) continue;
          byTeamAlive[b.team].push(b);
          var foeTeam = b.team === "CT" ? "T" : "CT";
          var foeMap = ez[foeTeam];
          var zb = bzOf(b.x, b.y, true, b.z);

          if(b._ld && b._ld.final === null && b._ld.reasonFinal === "look"){
            reg016d.nullFinalLookReason++;
          }
          if(b.facing != null && typeof lookWallClose === "function"){
            var lookPt = (b._ld && b._ld.final) ? b._ld.final : b.lookTarget;
            if(lookPt && lookPt.x != null && lookPt.y != null){
              facingStats.withTarget++;
              var wantA = DM.atan2(lookPt.y - b.y, lookPt.x - b.x);
              if(Math.abs(DM.wrapPi(b.facing - wantA)) <= 0.45) facingStats.aligned25++;
            }
            var aheadPt = { x: b.x + DM.cos(b.facing) * 120, y: b.y + DM.sin(b.facing) * 120 };
            if(!b._sawEnemy && lookWallClose(b, aheadPt)) facingStats.wallClose++;
            facingStats.liveBotTicks++;
          }

          // Контакты и пропущенные углы: первое обнаружение врага или получение выстрела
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

          // Срез каждые 8 тиков по _ldZones и _ldPlan (как в калибровке аудита)
          if(t % LOOK.planTicks === 0 && b._ldZones && zb >= 0){
            var D = b._ldZones;
            var ED = typeof enemySpawnDist === "function" ? enemySpawnDist(b.team) : null;
            var pickJ = b._ldPlan ? b._ldPlan.pick : null;
            var pickCand = (b._ldPlan && b._ldPlan.cands) ? b._ldPlan.cands.filter(function(c){ return c.j === pickJ; })[0] : null;

            for(var jKey in D){
              var j = +jKey;
              if(!isFinite(j) || j < 0 || j >= BZ.ids.length) continue;
              var zd = D[j];
              if(!zd || zd.skip) continue;
              if((zd.bel || 0) < 0.01 && (zd.th || 0) >= 0.25){
                spillover.n++;
                spillover.thSum += zd.th || 0;
                if(foeMap[j]) spillover.foeInZone++;
                if(BZ.nbr[j] && BZ.nbr[j].some(function(nn){ return !!foeMap[nn]; })) spillover.foeInNbr++;
                var dZone = BZ.cent[j] ? DM.hypot(BZ.cent[j].x - b.x, BZ.cent[j].y - b.y) : 9999;
                if(dZone < LOOK.closeR) spillover.closeK++;
                if(pickJ === j || pickJ === 1000 + j) spillover.wonPlan++;
                if(ED && ED[j] > ED[zb] + LOOK.rearMargin) spillover.inRear++;
                spillover._pending.push({ t0: t, t1: t + T_WIN, foeTeam: foeTeam, j: j });
              }
            }

            if(pickCand && typeof pickCand.j === "number" && pickCand.j >= 0){
              var pj = pickCand.j >= 1000 ? pickCand.j - 1000 : pickCand.j;
              if(pj >= 0 && pj < BZ.ids.length){
                var belP = (D[pj] && D[pj].bel) || beliefZoneKnown(b.team, pj) || 0;
                var isKnown = belP >= 0.05;
                planEff.total++;
                if(isKnown) planEff.belKnown++; else planEff.proactive++;
                planEff._pending.push({ t0: t, t1: t + T_WIN, foeTeam: foeTeam, j: pj, isKnown: isKnown });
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
                  var hasUncovered = [b1, b2].some(function(bx){
                    return bx._ldPlan && Array.isArray(bx._ldPlan.cands) && bx._ldPlan.cands.some(function(c){
                      var cj = typeof c.j === "number" ? (c.j >= 1000 ? c.j - 1000 : c.j) : -1;
                      return cj >= 0 && cj !== p1 && !covZ[cj] && c.sc >= LOOK.claimMin;
                    });
                  });
                  if(hasUncovered) teamOverlap.uncoveredAtDup++;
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
            m100t2005 = {
              x: +t3.x.toFixed(1), y: +t3.y.toFixed(1), z: +(t3.z || 0).toFixed(1),
              pick: t3._ldPlan ? t3._ldPlan.pick : null,
              candsTop: (t3._ldPlan && t3._ldPlan.cands ? t3._ldPlan.cands.slice().sort(function(a,c){return c.sc-a.sc;}).slice(0,5).map(function(c){
                var znm = typeof c.j === "number" ? (zoneUserName(BZ.ids[c.j>=1000?c.j-1000:c.j]) || c.j) : c.j;
                return { zone: znm, j: c.j, sc: +c.sc.toFixed(4), f: c.f };
              }) : []),
              zones: dump
            };
          }
        }
      }

      // Проверяем пост-фактум появление врага в окне [t0+1..t1] (<= 3 с)
      var emergedSpill = 0;
      for(var si = 0; si < spillover._pending.length; si++){
        var sp = spillover._pending[si];
        var hitS = false;
        for(var tt = sp.t0 + 1; tt <= sp.t1 && tt < enemyZoneByTick.length; tt++){
          var eMap = enemyZoneByTick[tt];
          if(eMap && eMap[sp.foeTeam] && eMap[sp.foeTeam][sp.j]){ hitS = true; break; }
        }
        if(hitS) emergedSpill++;
      }
      spillover.emerged3s = emergedSpill;
      delete spillover._pending;

      for(var pi = 0; pi < planEff._pending.length; pi++){
        var pe = planEff._pending[pi];
        var hitP = false;
        for(var tp = pe.t0 + 1; tp <= pe.t1 && tp < enemyZoneByTick.length; tp++){
          var eMapP = enemyZoneByTick[tp];
          if(eMapP && eMapP[pe.foeTeam] && eMapP[pe.foeTeam][pe.j]){ hitP = true; break; }
        }
        if(hitP){
          planEff.emergedAll++;
          if(pe.isKnown) planEff.emergedKnown++; else planEff.emergedProactive++;
        }
      }
      delete planEff._pending;

      return { seed: ${seed}, spillover, planEff, facingStats, contacts, teamOverlap, reg016c, reg016d, m100t2005 };
    })()`);
    perSeed.push(r);
  }
  return perSeed;
}

function agg(list) {
  const sum = {
    spillover: { n: 0, thSum: 0, foeInZone: 0, foeInNbr: 0, closeK: 0, wonPlan: 0, inRear: 0, emerged3s: 0 },
    planEff: { total: 0, belKnown: 0, proactive: 0, emergedAll: 0, emergedKnown: 0, emergedProactive: 0 },
    facingStats: { liveBotTicks: 0, aligned25: 0, withTarget: 0, wallClose: 0 },
    contacts: { total: 0, warned35: 0, side60: 0, missed60: 0, bySeen: 0, byHurt: 0 },
    teamOverlap: { totalPlanBots: 0, dupPairs600: 0, uncoveredAtDup: 0, oppTicks: 0 },
    reg016c: { freezeBotsChecked: 0, leaksLd: 0, leaksArb: 0, leaksPlan: 0, leaksZones: 0 },
    reg016d: { nullFinalLookReason: 0 }
  };
  for (const r of list) {
    for (const grp of Object.keys(sum)) {
      for (const k of Object.keys(sum[grp])) sum[grp][k] += (r[grp][k] || 0);
    }
  }
  const pct = (a, b) => b ? +((100 * a) / b).toFixed(2) : 0;
  return {
    counts: sum,
    rates: {
      spillAvgTh: sum.spillover.n ? +(sum.spillover.thSum / sum.spillover.n).toFixed(3) : 0,
      spillFoeInZonePct: pct(sum.spillover.foeInZone, sum.spillover.n),
      spillEmerged3sPct: pct(sum.spillover.emerged3s, sum.spillover.n),
      planEmergedAllPct: pct(sum.planEff.emergedAll, sum.planEff.total),
      planEmergedKnownPct: pct(sum.planEff.emergedKnown, sum.planEff.belKnown),
      planEmergedProactivePct: pct(sum.planEff.emergedProactive, sum.planEff.proactive),
      facingAligned25Pct: pct(sum.facingStats.aligned25, sum.facingStats.withTarget),
      facingWallClosePct: pct(sum.facingStats.wallClose, sum.facingStats.liveBotTicks),
      contactWarned35Pct: pct(sum.contacts.warned35, sum.contacts.total),
      contactSide60Pct: pct(sum.contacts.side60, sum.contacts.total),
      contactMissed60Pct: pct(sum.contacts.missed60, sum.contacts.total),
      dupUncoveredPct: pct(sum.teamOverlap.uncoveredAtDup, sum.teamOverlap.dupPairs600)
    },
    seeds: list
  };
}

const args = parseArgs(process.argv.slice(2));
const mirageSeeds = runMap("mirage", [100, 77, 120], args.ticks);
const ancientSeeds = runMap("ancient", [120, 77], args.ticks);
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
console.log("MIRAGE SUMMARY:", JSON.stringify(report.mirage.rates), "counts:", JSON.stringify({
  spill: report.mirage.counts.spillover,
  contacts: report.mirage.counts.contacts,
  overlap: report.mirage.counts.teamOverlap,
  reg016c: report.mirage.counts.reg016c,
  reg016d: report.mirage.counts.reg016d
}));
console.log("ANCIENT SUMMARY:", JSON.stringify(report.ancient.rates), "counts:", JSON.stringify({
  spill: report.ancient.counts.spillover,
  contacts: report.ancient.counts.contacts,
  overlap: report.ancient.counts.teamOverlap,
  reg016c: report.ancient.counts.reg016c,
  reg016d: report.ancient.counts.reg016d
}));
const t2005 = mirageSeeds.find(s => s.seed === 100)?.m100t2005;
if (t2005) console.log("Mirage#100 t=2005 T3:", JSON.stringify(t2005));
