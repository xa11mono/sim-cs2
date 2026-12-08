"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");

test("Wave 4: парные причинные тесты 8 звеньев цепи (ТЗ 4) на Mirage & Ancient", () => {
  for (const map of ["mirage", "ancient"]) {
    const corePath = path.join(ROOT, `dist/core-${map}.js`);
    assert.ok(fs.existsSync(corePath), `Требуется собранный ${corePath}`);
    const EV = load(corePath);

    const r = EV(`(function(){
      var openPt = function(ox, oy, oz, dist){
        for(var ai = 0; ai < 16; ai++){
          var a = ai * Math.PI / 8, x = ox + Math.cos(a)*dist, y = oy + Math.sin(a)*dist;
          var nv = navAt(x, y, oz);
          if(nv && Math.abs(nv.z - oz) < 30 && hasLOS(ox, oy, x, y, oz, nv.z)) return {x:x, y:y, z:nv.z, a:a};
        }
        return null;
      };

      // --- ПАРА 1: Информация (hit) -> Интерпретация -> Память -> Угроза -> Приоритет -> Исполнение (разворот) ---
      freshMatch(21);
      while(roundState === "freeze") stepTick();
      stepTick(); stepTick();
      var az = (navAt(SITES.A.x, SITES.A.y) || {}).z || 0;
      var setupP1 = function(){
        var ct0 = bots.find(function(b){ return b.team === "CT"; });
        var t0 = bots.find(function(b){ return b.team === "T"; });
        ct0.alive = true; ct0.hp = 100; ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = az;
        ct0.curSpeed = 0; ct0.heading = 0; ct0._sawEnemy = false; ct0._visible = [];
        var fPt = openPt(ct0.x, ct0.y, az, 160) || {x: ct0.x + 160, y: ct0.y, z: az, a: 0};
        setPost(ct0, {x: ct0.x, y: ct0.y, z: az}, fPt, true, "anchor");
        ct0.atPost = true; ct0.facing = fPt.a; ct0._hand = null; ct0._lkW = null; ct0._sl = null;
        ct0._notice = {}; ct0._notice[t0.id] = {t: tick, ok: false};
        nadeSetThrowUntil(ct0, tick + 40);
        t0.alive = true; t0.x = ct0.x - Math.cos(fPt.a)*850; t0.y = ct0.y - Math.sin(fPt.a)*850; t0.z = az;
        return {ct0: ct0, t0: t0, fPt: fPt, snap: mkSnapshot()};
      };
      var p1 = setupP1();
      var wantAng = Math.atan2(p1.t0.y - p1.ct0.y, p1.t0.x - p1.ct0.x);
      // Вариант A (контроль): без сигнала hit при активном throwUntil
      var p1A_urg = lookUrgent(p1.ct0);
      for(var i1 = 0; i1 < 20; i1++){ tick++; lookTick(); }
      var p1A_diff = Math.abs(DM.wrapPi(wantAng - p1.ct0.facing));
      // Вариант B (воздействие): сигнал hit + throwUntil
      mkRestore(p1.snap);
      var ct1B = teamBot(p1.ct0.id), t1B = teamBot(p1.t0.id);
      knowSound(ct1B, {x: t1B.x, y: t1B.y, z: t1B.z, tick: tick, team: t1B.team, src: t1B.id, kind: "hit", occl: false}, "causal-hit");
      var p1B_urg = lookUrgent(ct1B), p1B_ignCleared = !ignoredShooter(ct1B, t1B.id);
      for(var i2 = 0; i2 < 20; i2++){ tick++; lookTick(); }
      var p1B_diff = Math.abs(DM.wrapPi(wantAng - ct1B.facing));
      var p1B_dlog = (typeof dlogOf === "function" ? dlogOf(ct1B, "*") : []).length;

      // --- ПАРА 2: Самоуязвимость + Обратная связь (hurtReactTick + voice) ---
      freshMatch(22);
      while(roundState === "freeze") stepTick();
      stepTick(); stepTick();
      var ctH = bots.find(function(b){ return b.team === "CT"; });
      var mateH = bots.find(function(b){ return b.team === "CT" && b !== ctH; });
      var hurtSpot = null, hurtSh = null;
      for(var si = 0; si < NAVAREAS.length && !hurtSpot; si += 4){
        var aN = NAVAREAS[si], pts = aN.points;
        if(!pts || !pts.length || Math.abs(aN.z - az) > 60) continue;
        var ax = pts.reduce(function(s,p){ return s + p.x; }, 0)/pts.length;
        var ay = pts.reduce(function(s,p){ return s + p.y; }, 0)/pts.length;
        var shC = openPt(ax, ay, aN.z, 260);
        if(!shC) continue;
        ctH.x = ax; ctH.y = ay; ctH.z = aN.z; ctH.walking = false;
        var spC = pickSpots("cHurt"+si, {x:ax, y:ay}, COVER_CANDS, {rMax: 350, minGap: 30, hideFrom: [shC]})
          .filter(function(q){ var nv = navAtLevel(q.x, q.y, aN.z); return !!nv && evalTravel(ctH, {x:q.x, y:q.y, z:nv.z}).sec <= DETOUR_MAX.hurt; });
        if(spC && spC.length){ hurtSpot = {x: ax, y: ay, z: aN.z}; hurtSh = shC; }
      }
      var p2A_repos = false, p2B_repos = false, p2B_secOk = false, p2B_voiceHit = false, p2B_sec = -1, p2B_secPost = -1;
      if(hurtSpot){
        ctH.alive = true; ctH.hp = 100; ctH.x = hurtSpot.x; ctH.y = hurtSpot.y; ctH.z = hurtSpot.z;
        ctH.curSpeed = 0; ctH._sawEnemy = false; ctH._visible = []; ctH._fc = false;
        setPost(ctH, hurtSpot, hurtSh, true, "anchorB");
        ctH.atPost = true; ctH._hurtDone = 0; ctH._hurtT = -9999; ctH.ears = [];
        var snapH = mkSnapshot();
        // A: без ранения
        hurtReactTick(ctH);
        p2A_repos = !!(ctH.post && ctH.post.tag === "repos:hurt");
        // B: с ранением + voice
        mkRestore(snapH);
        var ctHB = teamBot(ctH.id), tHB = bots.find(function(b){ return b.team === "T"; });
        applyDamage(tHB, ctHB, 20, "AK", {from: hurtSh});
        ctHB.ears = [{x: hurtSh.x, y: hurtSh.y, z: hurtSh.z, tick: tick, team: "T", kind: "hit", occl: false}];
        knowHearing(ctHB);
        teamNotice(ctHB);
        hurtReactTick(ctHB);
        p2B_repos = !!(ctHB.post && ctHB.post.tag === "repos:hurt");
        if(p2B_repos){
          var pS2 = (typeof postSrc === "function" ? postSrc(ctHB) : null) || ctHB.post;
          var srcZ = (navAtLevel(pS2.x, pS2.y, ctHB.z) || {}).z ?? ctHB.z;
          var dstZ = (navAtLevel(ctHB.post.x, ctHB.post.y, ctHB.z) || {}).z ?? ctHB.z;
          p2B_sec = evalTravel(ctHB, {x: pS2.x, y: pS2.y, z: srcZ}).sec;
          p2B_secPost = evalTravel(ctHB, {x: ctHB.post.x, y: ctHB.post.y, z: dstZ}).sec;
          p2B_secOk = p2B_sec <= DETOUR_MAX.hurt + 0.05;
        }
        p2B_voiceHit = !!(ctHB.voice && ctHB.voice.pending && ctHB.voice.pending.some(function(m){ return m.kind === "hear" && m.sound === "hit"; }));
      }

      // --- ПАРА 3: Оценка угроз -> Решение по гранатам (luPathUnsafe) ---
      freshMatch(23);
      while(roundState === "freeze") stepTick();
      stepTick();
      var t3 = bots.find(function(b){ return b.team === "T"; });
      var c3 = bots.find(function(b){ return b.team === "CT"; });
      t3.alive = true; t3.x = SITES.A.x; t3.y = SITES.A.y; t3.z = az;
      var from3 = openPt(t3.x, t3.y, az, 220) || {x: t3.x + 220, y: t3.y, z: az};
      var foe3 = openPt(from3.x, from3.y, from3.z, 300) || {x: from3.x + 200, y: from3.y, z: from3.z};
      var BL3 = kvLast("T"); for(var k3 in BL3) delete BL3[k3];
      smokes.length = 0;
      var p3A_safe = !luPathUnsafe(t3, from3);
      BL3[c3.id] = {x: foe3.x, y: foe3.y, z: foe3.z, tick: tick};
      var p3B_foeUnsafe = luPathUnsafe(t3, from3);
      delete BL3[c3.id];
      smokes.push({x: (t3.x + from3.x)*0.5, y: (t3.y + from3.y)*0.5, z: az, r: 120, team: "CT", born: simTime - 4, dur: 20, until: tick + 500});
      var p3B_smokeUnsafe = luPathUnsafe(t3, from3);
      smokes.length = 0;

      // --- ПАРА 4: Восприятие -> Командный план -> Исполнение переколла (siteAssess allyTook + tSetSite) ---
      var ts4 = bots.filter(function(b){ return b.team === "T"; });
      var cts4 = bots.filter(function(b){ return b.team === "CT"; });
      var bz = (navAt(SITES.B.x, SITES.B.y) || {}).z || 0;
      ts4.forEach(function(b){ b.alive = true; b._sawEnemy = false; b.x = T_SPAWN.x; b.y = T_SPAWN.y; b.z = T_SPAWN.z || 0; });
      cts4.forEach(function(b){ b.alive = true; delete BL3[b.id]; });
      var p4A_sa = siteAssess("T", "B");
      ts4[0].x = SITES.B.x; ts4[0].y = SITES.B.y; ts4[0].z = bz;
      var p4B_sa = siteAssess("T", "B");
      teamTac.T.site = "A"; teamTac.T._execPlan = {key:"k", site:"A", slotsAssigned:1, critCount:1};
      routeDrop(ts4[1], "test"); clearPost(ts4[1]);
      setPost(ts4[1], {x:SITES.A.x, y:SITES.A.y, z:az}, SITES.A, true, "default:A");
      tSetSite(teamTac.T, "B");
      var p4B_reset = !ts4[1].post && !teamTac.T._execPlan;

      // --- ПАРА 5: Интерпретация -> Приоритизация обороны CT (carrierTo vs confirmed plantHeard) ---
      freshMatch(24);
      while(roundState === "freeze") stepTick();
      stepTick();
      var BL_C = kvLast("CT"); for(var kc in BL_C) delete BL_C[kc];
      var tCar = bots.find(function(b){ return b.team === "T"; });
      bomb.state = "carried"; bomb.carrier = tCar; teamIntel.CT.carrierId = tCar.id;
      BL_C[tCar.id] = {x: SITES.A.x + (GEO.A.tStage.x - SITES.A.x)*0.85, y: SITES.A.y + (GEO.A.tStage.y - SITES.A.y)*0.85, z: 0, tick: tick - 6*TICK_HZ};
      teamTac.CT.call = null; teamTac.CT.bombDown = null; teamIntel.CT.plantHeard = null;
      ctBrainCall({ct: teamTac.CT, cts: bots.filter(function(b){ return b.team === "CT" && b.alive; }), res:{}, planted0:false});
      var p5A_probNotConf = !(teamTac.CT.call && teamTac.CT.call.bombSeen);
      teamTac.CT.call = null;
      teamIntel.CT.plantHeard = {site: "A", tick: tick, x: SITES.A.x, y: SITES.A.y};
      ctBrainCall({ct: teamTac.CT, cts: bots.filter(function(b){ return b.team === "CT" && b.alive; }), res:{}, planted0:false});
      var p5B_plantConf = !!(teamTac.CT.call && teamTac.CT.call.bombSeen);

      // --- ПАРА 6: 3D-физика (3D smoke z-slice, 3D flash orientation, VPK wallbang material penetration) ---
      smokes.length = 0;
      smokes.push({x: SITES.A.x, y: SITES.A.y, z: az, born: tick - 60, until: tick + 600, team: "T"});
      var p6_smokeSame = smokeBlocks(SITES.A.x - 100, SITES.A.y, SITES.A.x + 100, SITES.A.y, az + 40, az + 40);
      var p6_smokeOtherFloor = smokeBlocks(SITES.A.x - 100, SITES.A.y, SITES.A.x + 100, SITES.A.y, az + 160, az + 160);
      smokes.length = 0;

      var cFl = bots.find(function(b){ return b.team === "CT"; });
      var flBase = openPt(SITES.A.x, SITES.A.y, az, 0) || {x: SITES.A.x, y: SITES.A.y, z: az};
      cFl.alive = true; cFl.x = flBase.x; cFl.y = flBase.y; cFl.z = flBase.z; cFl._aimPitch = 0;
      var flAng = 0, flPt = {x: flBase.x + 120, y: flBase.y, z: flBase.z + VIS_EYE.stand, type: "flash"};
      for(var fa = 0; fa < 16; fa++){
        var ang = fa * Math.PI / 8;
        var candFl = {x: flBase.x + Math.cos(ang)*120, y: flBase.y + Math.sin(ang)*120, z: flBase.z + VIS_EYE.stand, type: "flash"};
        cFl.facing = ang;
        if(flashDirK(cFl, candFl) > 0.5){ flAng = ang; flPt = candFl; break; }
      }
      cFl.facing = flAng;
      var p6_flFront = flashDirK(cFl, flPt);
      cFl.facing = flAng + Math.PI;
      var p6_flBack = flashDirK(cFl, flPt);

      var p6_wbMono = false;
      var wbItems = wbList().filter(function(c){ return c.on; });
      for(var wi = 0; wi < wbItems.length && !p6_wbMono; wi++){
        var poly = covPts(wbItems[wi].poly);
        var cx = poly.reduce(function(s,p){ return s+p.x; }, 0)/poly.length;
        var cy = poly.reduce(function(s,p){ return s+p.y; }, 0)/poly.length;
        var wz = (navAt(cx, cy) || {}).z ?? 0;
        for(var ai = 0; ai < 16 && !p6_wbMono; ai++){
          var a = ai * Math.PI / 8;
          var rAk = wbTraceRay(cx - Math.cos(a)*110, cy - Math.sin(a)*110, wz, cx + Math.cos(a)*110, cy + Math.sin(a)*110, wz, "AK");
          var rGl = wbTraceRay(cx - Math.cos(a)*110, cy - Math.sin(a)*110, wz, cx + Math.cos(a)*110, cy + Math.sin(a)*110, wz, "GLOCK");
          if(rAk && rAk.ok && rAk.source === "vpk3d" && (!rGl || !rGl.ok || (rAk.mult > rGl.mult && rAk.penDmg > rGl.penDmg))) p6_wbMono = true;
        }
      }

      return {
        p1A_urg: p1A_urg, p1B_urg: p1B_urg, p1B_ignCleared: p1B_ignCleared,
        p1A_diff: +p1A_diff.toFixed(3), p1B_diff: +p1B_diff.toFixed(3), p1B_dlog: p1B_dlog,
        p2A_repos: p2A_repos, p2B_repos: p2B_repos, p2B_secOk: p2B_secOk, p2B_voiceHit: p2B_voiceHit,
        p2B_sec: +p2B_sec.toFixed(2), p2B_secPost: +p2B_secPost.toFixed(2),
        p3A_safe: p3A_safe, p3B_foeUnsafe: p3B_foeUnsafe, p3B_smokeUnsafe: p3B_smokeUnsafe,
        p4A_level: p4A_sa.level, p4B_level: p4B_sa.level, p4B_allyTook: p4B_sa.allyTook, p4B_reset: p4B_reset,
        p5A_probNotConf: p5A_probNotConf, p5B_plantConf: p5B_plantConf,
        p6_smokeSame: p6_smokeSame, p6_smokeOtherFloor: p6_smokeOtherFloor,
        p6_flFront: +p6_flFront.toFixed(3), p6_flBack: +p6_flBack.toFixed(3), p6_wbMono: p6_wbMono
      };
    })()`);

    assert.ok(r.p1A_urg < 2 && r.p1B_urg === 2 && r.p1B_ignCleared, `${map}: Пара 1 — hit снимает игнор и даёт urgent=2`);
    assert.ok(r.p1B_diff < r.p1A_diff - 0.5 && r.p1B_dlog > 0, `${map}: Пара 1 — реальный разворот к стрелку несмотря на throwUntil (${r.p1A_diff} -> ${r.p1B_diff})`);
    assert.equal(r.p2A_repos, false, `${map}: Пара 2A — без ранения уход не вызывается`);
    assert.ok(r.p2B_repos && r.p2B_secOk && r.p2B_voiceHit, `${map}: Пара 2B — ранение вызывает repos:hurt в <=3.5с и голосовой сигнал hit (${JSON.stringify({repos: r.p2B_repos, secOk: r.p2B_secOk, voice: r.p2B_voiceHit, sec: r.p2B_sec, secPost: r.p2B_secPost})})`);
    assert.ok(r.p3A_safe && r.p3B_foeUnsafe && r.p3B_smokeUnsafe, `${map}: Пара 3 — угроза в kvLast/дыме блокирует опасный маршрут гранаты`);
    assert.equal(r.p4A_level, "held", `${map}: Пара 4A — без союзника сайт held`);
    assert.ok(r.p4B_level === "empty" && r.p4B_allyTook && r.p4B_reset, `${map}: Пара 4B — союзник на B -> empty+allyTook и чистый переколл tSetSite`);
    assert.ok(r.p5A_probNotConf && r.p5B_plantConf, `${map}: Пара 5 — вероятностный carrierTo (false) vs подтверждённый плант (true)`);
    assert.ok(r.p6_smokeSame && !r.p6_smokeOtherFloor, `${map}: Пара 6 — 3D-дым изолирован по Z-высоте`);
    assert.ok(r.p6_flFront > r.p6_flBack * 2.5, `${map}: Пара 6 — отворот от флешки снижает эффект (${r.p6_flFront} vs ${r.p6_flBack})`);
    assert.equal(r.p6_wbMono, true, `${map}: Пара 6 — VPK прострел AK сильнее/шире GLOCK`);
  }
});
