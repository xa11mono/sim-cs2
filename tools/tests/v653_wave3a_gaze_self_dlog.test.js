"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function withBuiltCore(mapName, fn) {
  const tmpJs = path.join(os.tmpdir(), `core_w3a_${mapName}_${process.pid}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", mapName, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      (${fn.toString()})(EV);
    `;
    const r = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return JSON.parse(r.stdout.trim().split("\n").pop());
  } finally {
    try { fs.unlinkSync(tmpJs); } catch (e) {}
  }
}

test("Wave 3A: взгляд (setupLook/SL_MORE/throwUntil/portalWatched/claims), самоуязвимость и DLOG на Mirage & Ancient", () => {
  for (const map of ["mirage", "ancient"]) {
    const res = withBuiltCore(map, (EV) => {
      const out = EV(`(function(){
        freshMatch(11);
        while(roundState === "freeze") stepTick();
        stepTick(); stepTick();
        var ct0 = bots.find(function(b){ return b.team === "CT"; });
        var ct1 = bots.find(function(b){ return b.team === "CT" && b !== ct0; });
        var t0 = bots.find(function(b){ return b.team === "T"; });
        var az = (navAt(SITES.A.x, SITES.A.y) || {}).z || 0;
        var openPt = function(ox, oy, oz, dist){
          for(var ai = 0; ai < 16; ai++){
            var a = ai * Math.PI / 8, x = ox + Math.cos(a)*dist, y = oy + Math.sin(a)*dist;
            var nv = navAt(x, y, oz);
            if(nv && Math.abs(nv.z - oz) < 30 && hasLOS(ox, oy, x, y, oz, nv.z)) return {x:x, y:y, z:nv.z, a:a};
          }
          return null;
        };

        // --- 1. Mark 14: noticeShooter/lookKnowCands/lookUrgent/contactInfo/hurtReactTick/voice ---
        ct0.alive = true; ct0.hp = 100; ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = az;
        ct0.curSpeed = 0; ct0.heading = 0; ct0._sawEnemy = false; ct0._visible = [];
        var fPt = openPt(ct0.x, ct0.y, az, 160) || {x: ct0.x + 160, y: ct0.y, z: az, a: 0};
        setPost(ct0, {x: ct0.x, y: ct0.y, z: az}, fPt, true, "anchorA");
        ct0.atPost = true; ct0.facing = fPt.a;
        var shooterPos = {x: ct0.x - Math.cos(fPt.a)*850, y: ct0.y - Math.sin(fPt.a)*850, z: az};
        t0.alive = true; t0.x = shooterPos.x; t0.y = shooterPos.y; t0.z = shooterPos.z;
        ct0._notice = {}; ct0._notice[t0.id] = {t: tick, ok: false};
        var wasIgnored = ignoredShooter(ct0, t0.id);
        knowSound(ct0, {x: t0.x, y: t0.y, z: t0.z, tick: tick, team: t0.team, src: t0.id, kind: "hit", occl: false}, "test");
        var clearedIgnore = !ignoredShooter(ct0, t0.id);
        var candsHit = lookKnowCands(ct0);
        var hasHitCand = candsHit.some(function(c){ return c.kind === "sound"; });
        var urgHit = lookUrgent(ct0);
        var cInfoHit = contactInfo(ct0);
        var contactFarOk = !!(cInfoHit && cInfoHit.seen && cInfoHit.farHit);
        var angWantHit = Math.atan2(t0.y - ct0.y, t0.x - ct0.x);
        var angDiffBefore = Math.abs(DM.wrapPi(angWantHit - ct0.facing));
        for(var lt = 0; lt < 24; lt++){ tick++; lookTick(); }
        var angDiffAfter = Math.abs(DM.wrapPi(angWantHit - ct0.facing));
        var turnedToShooter = angDiffAfter < angDiffBefore - 0.3;

        // hurtReactTick: выбирает достижимое укрытие в пределах 380 px и DETOUR_MAX.hurt
        var hurtSpot = null, hurtShooter = shooterPos;
        for(var si = 0; si < NAVAREAS.length && !hurtSpot; si += 4){
          var aN = NAVAREAS[si], pts = aN.points;
          if(!pts || !pts.length || Math.abs(aN.z - az) > 60) continue;
          var ax = pts.reduce(function(s,p){ return s + p.x; }, 0)/pts.length;
          var ay = pts.reduce(function(s,p){ return s + p.y; }, 0)/pts.length;
          var shCand = openPt(ax, ay, aN.z, 260);
          if(!shCand) continue;
          ct1.x = ax; ct1.y = ay; ct1.z = aN.z; ct1.walking = false;
          var spC = pickSpots("tHurt"+si, {x:ax, y:ay}, COVER_CANDS, {rMax: 350, minGap: 30, hideFrom: [shCand]})
            .filter(function(q){ var nv = navAtLevel(q.x, q.y, aN.z); return !!nv && evalTravel(ct1, {x:q.x, y:q.y, z:nv.z}).sec <= DETOUR_MAX.hurt; });
          if(spC && spC.length){ hurtSpot = {x: ax, y: ay, z: aN.z}; hurtShooter = shCand; }
        }
        var hurtReacted = false;
        if(hurtSpot){
          ct1.alive = true; ct1.hp = 100; ct1.x = hurtSpot.x; ct1.y = hurtSpot.y; ct1.z = hurtSpot.z;
          ct1.curSpeed = 0; ct1._sawEnemy = false; ct1._visible = []; ct1._fc = false;
          setPost(ct1, {x: hurtSpot.x, y: hurtSpot.y, z: hurtSpot.z}, hurtShooter, true, "anchorB");
          ct1.atPost = true; ct1._hurtDone = 0;
          applyDamage(t0, ct1, 20, "AK", {from: hurtShooter});
          hurtReactTick(ct1);
          hurtReacted = !!(ct1.post && ct1.post.tag === "repos:hurt");
        }

        // Voice hit + teamHeardToIntel + REACH open
        var sigLenBefore = teamIntel.CT.sig.length;
        ct0.ears = [{x: t0.x, y: t0.y, z: t0.z, tick: tick, team: "T", kind: "hit", occl: false}];
        knowHearing(ct0);
        teamNotice(ct0);
        var pendingHit = (ct0.voice && ct0.voice.pending || []).some(function(m){ return m.kind === "hear" && m.sound === "hit"; });
        for(var vt = 0; vt < 260; vt++){ tick++; teamChannel(teamOf("CT")); }
        var sigHitEntry = teamIntel.CT.sig.slice(sigLenBefore).find(function(s){ return s.type === "sound" && s.kind === "hit"; });
        var sigHitAdded = !!sigHitEntry;
        var sigHitZone = sigHitEntry ? zoneIdAt(sigHitEntry.x, sigHitEntry.y) : null;
        var reachOpened = !!(sigHitZone && BZ.idx && BZ.idx[sigHitZone] !== undefined && REACH.CT && REACH.CT[BZ.idx[sigHitZone]] <= tick);

        // --- 2. Marks 4, 5, 10: setupLook, standing SL_MORE, throwUntil, portalWatched Z, lookPlan claims ---
        ct0.heardSound = null; ct0._hurtT = 0; ct0._contact = null; ct0._sawEnemy = false;
        setPost(ct0, {x: ct0.x, y: ct0.y, z: az}, fPt, true, "anchorA");
        ct0.atPost = true; ct0.post.setupLook = 1;
        ct0._lkPick = {j: 0, sc: 0.05, fresh: false};
        var setupAng = lookAngleCand(ct0, false);
        var setupLookOk = !!(setupAng && setupAng.kind === "post" && setupAng.lvl === LOOK_LEVEL.angle);

        // Standing SL_MORE (выбираем направление, отличное от fPt)
        var oppPt = null;
        for(var oi = 0; oi < 16 && !oppPt; oi++){
          var oa = oi * Math.PI / 8, ox = ct0.x + Math.cos(oa)*150, oy = ct0.y + Math.sin(oa)*150;
          var onv = navAt(ox, oy, az);
          if(onv && Math.abs(onv.z - az) < 30 && Math.abs(DM.wrapPi(oa - fPt.a)) > 0.6 && hasLOS(ct0.x, ct0.y, ox, oy, az, onv.z)){
            oppPt = {x: ox, y: oy, z: onv.z};
          }
        }
        if(!oppPt) oppPt = {x: ct0.x - (fPt.x - ct0.x), y: ct0.y - (fPt.y - ct0.y), z: az};
        var jOld = 10, jNew = 11;
        ct0._lkZ = jNew;
        ct0._lkPick = {j: jNew, pt: {x: oppPt.x, y: oppPt.y, z: oppPt.z}, sc: 1.8, fresh: false};
        ct0._lkC = [{j: jOld, pt: {x: fPt.x, y: fPt.y, z: az}, sc: 0.4}, {j: jNew, pt: {x: oppPt.x, y: oppPt.y, z: oppPt.z}, sc: 1.8}];
        ct0.lookReason = "look"; ct0._lookLvl = LOOK_LEVEL.angle;
        ct0._slAtPrev = true;
        ct0._sl = {pt: {x: fPt.x, y: fPt.y, z: az}, since: tick, hold: 180, key: jOld, plan: true, val: 0.4, lvl: LOOK_LEVEL.angle, post: ct0.post.id};
        ct0.facing = Math.atan2(fPt.y - ct0.y, fPt.x - ct0.x);
        var smOut = smoothLookFilter(ct0, {x: oppPt.x, y: oppPt.y, z: oppPt.z}, 0);
        var standSlMoreOk = !!(smOut && ct0._sl && ct0._sl.key === jNew);

        // throwUntil override when slUrg === 2 + throw label when slUrg < 2
        LOOKDBG.on = true;
        ct0._sl = null; ct0.throwUntil = tick + 25; ct0._sawEnemy = false;
        ct0.heardSound = null; ct0._hurtT = 0;
        tick++; lookTick();
        var throwLabelOk = !!(ct0._ld && ct0._ld.reasonFinal === "throw" && ct0._ld.final === null);
        knowSound(ct0, {x: t0.x, y: t0.y, z: t0.z, tick: tick, team: "T", src: t0.id, kind: "hit", occl: false}, "test2");
        ct0.throwUntil = tick + 25;
        tick++; lookTick();
        var throwOverrideOk = !!(ct0._ld && ct0._ld.reasonFinal !== "throw" && ct0._ld.final !== null);

        // portalWatched 3D Z test
        if(!BZ.portal) bzPortals();
        var pTest = null, piTest = -1, pjTest = -1;
        for(var pi = 0; pi < BZ.portal.length && !pTest; pi++){
          for(var pj in BZ.portal[pi]){
            var jj = +pj; if(jj <= pi) continue;
            var pp = BZ.portal[pi][jj];
            if(pp && pp.floor != null){ pTest = pp; piTest = pi; pjTest = jj; break; }
          }
        }
        var portalZRejected = false;
        if(pTest){
          bots.forEach(function(o){ if(o.team === "CT") o.alive = false; });
          ct1.alive = true; ct1.blindUntil = 0;
          ct1.x = pTest.x + 15; ct1.y = pTest.y; ct1.z = pTest.floor - 180;
          var Wz = portalWatched("CT");
          portalZRejected = !Wz[piTest + "," + pjTest];
        }

        // lookPlan claim exemption when _lookLvl >= LOOK_LEVEL.sound
        bots.forEach(function(o){ o.alive = true; o.blindUntil = 0; o._sawEnemy = false; });
        ct0._lookLvl = LOOK_LEVEL.fight;
        ct1._lookLvl = LOOK_LEVEL.angle;
        ct1.x = ct0.x + 50; ct1.y = ct0.y; ct1.z = ct0.z;
        // Inject shared zone candidate check
        var sharedCandOk = true;
        if(BZ.ids.length > 2){
          ct0.x = SITES.A.x; ct0.y = SITES.A.y; ct0.z = az;
          ct1.x = SITES.A.x + 40; ct1.y = SITES.A.y; ct1.z = az;
          lookPlan("CT");
          if(ct0._lkPick && ct0._lkPick.sc >= LOOK.claimMin && ct1._lkC){
            var sameOnCt1 = ct1._lkC.filter(function(c){ return c.j === ct0._lkPick.j; })[0];
            if(sameOnCt1 && sameOnCt1.f && sameOnCt1.f.some(function(x){ return String(x[0]).indexOf("угол держит " + ct0.id) === 0; })) sharedCandOk = false;
          }
        }

        // --- 3. DLOG all channels + PROB contract ---
        DLOG.on = true;
        dlog(ct0, "место", "тест места");
        dlog(ct0, "арбитр", "тест арбитра", "_dlogA");
        dlog(ct0, "знание", "тест знания", "_dlogK");
        dlog(ct0, "взгляд", "тест взгляда", "_dlogL");
        dlog(ct0, "оценка боя", "тест боя", "_dlogF");
        dlog(ct0, "граната", "тест гранаты", "_dlogG");
        dlog(ct0, "ход", "тест маршрута", "_dlogM");
        dlog(ct0, "ход", "тест скорости", "_dlog2");
        dlogTeam("CT", "план", "тест команды");
        var obsOnly = dlogOf(ct0, "_dlog").every(function(e){ return e[1] === "место" || e[1] === "взгляд"; });
        var obsArb = dlogOf(ct0, "_dlogA").some(function(e){ return e[2] === "тест арбитра"; });
        var lookOnly = dlogOf(ct0, "_dlogL").some(function(e){ return e[2] === "тест взгляда"; });
        var allCh = dlogOf(ct0, "*");
        var allTexts = allCh.map(function(e){ return e[1] + ":" + e[2]; });
        var allHasAll = ["тест места", "тест арбитра", "тест знания", "тест взгляда", "тест боя", "тест гранаты", "тест маршрута", "тест скорости", "тест команды"]
          .every(function(txt){ return allTexts.some(function(x){ return x.indexOf(txt) >= 0; }); });

        return {
          wasIgnored: wasIgnored,
          clearedIgnore: clearedIgnore,
          hasHitCand: hasHitCand,
          urgHit: urgHit,
          contactFarOk: contactFarOk,
          turnedToShooter: turnedToShooter,
          hurtSpotFound: !!hurtSpot,
          hurtReacted: hurtReacted,
          pendingHit: pendingHit,
          sigHitAdded: sigHitAdded,
          reachOpened: reachOpened,
          setupLookOk: setupLookOk,
          standSlMoreOk: standSlMoreOk,
          throwLabelOk: throwLabelOk,
          throwOverrideOk: throwOverrideOk,
          portalZRejected: portalZRejected,
          sharedCandOk: sharedCandOk,
          obsOnly: obsOnly,
          obsArb: obsArb,
          lookOnly: lookOnly,
          allHasAll: allHasAll
        };
      })()`);
      process.stdout.write(JSON.stringify(out) + "\n");
    });

    assert.equal(res.wasIgnored, true, `${map}: pre-ignore must exist`);
    assert.equal(res.clearedIgnore, true, `${map}: kind:hit must clear ignoredShooter`);
    assert.equal(res.hasHitCand, true, `${map}: far kind:hit must generate lookKnowCands sound candidate`);
    assert.equal(res.urgHit, 2, `${map}: kind:hit must elevate lookUrgent to 2`);
    assert.equal(res.contactFarOk, true, `${map}: far kind:hit must create farHit contact`);
    assert.equal(res.turnedToShooter, true, `${map}: bot must turn toward far shooter`);
    assert.equal(res.hurtSpotFound, true, `${map}: map must have cover spot`);
    assert.equal(res.hurtReacted, true, `${map}: hurtReactTick must move bot to repos:hurt cover`);
    assert.equal(res.pendingHit, true, `${map}: teamNotice must propose voice call for hit`);
    assert.equal(res.sigHitAdded, true, `${map}: teamHeardToIntel must push hit signal`);
    assert.equal(res.reachOpened, true, `${map}: teamHeardToIntel must open REACH zone`);
    assert.equal(res.setupLookOk, true, `${map}: setupLook must drive lookAngleCand`);
    assert.equal(res.standSlMoreOk, true, `${map}: standing bot must switch immediately on SL_MORE`);
    assert.equal(res.throwLabelOk, true, `${map}: throwUntil must label LD.reasonFinal="throw" when urgent < 2`);
    assert.equal(res.throwOverrideOk, true, `${map}: slUrg === 2 must override throwUntil`);
    assert.equal(res.portalZRejected, true, `${map}: portalWatched must reject wrong-floor bot even < 90 px`);
    assert.equal(res.sharedCandOk, true, `${map}: bot in fight/sound look must not steal claim from teammates`);
    assert.equal(res.obsOnly, true, `${map}: dlogOf(_dlog) must stay isolated for PROB`);
    assert.equal(res.obsArb, true, `${map}: dlogOf(_dlogA) must return arbiter log`);
    assert.equal(res.lookOnly, true, `${map}: dlogOf(_dlogL) must return look channel`);
    assert.equal(res.allHasAll, true, `${map}: dlogOf("*") must unify all bot and team channels`);
  }
});
