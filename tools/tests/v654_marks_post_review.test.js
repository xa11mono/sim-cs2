"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");
const MARKS_DIR = path.resolve(ROOT, "..", "..", "tools", "marks", "saved");

function loadMirage() {
  return load(path.join(ROOT, "dist", "core-mirage.js"));
}

test("Mirage seed=290928 R1: BUY_PRE, баланс пистолетки, 0 фантомных гранат в LABREC, взгляд T0 и выход T3", () => {
  const ev = loadMirage();
  const t0Ms = Date.now();
  const res = ev(`(function(){
    freshMatch(290928);
    labRecStart({seed: 290928, round: 1});
    var buyPreOk = !!(BUY_PRE && BUY_PRE.k === "290928:1" && Array.isArray(BUY_PRE.pre) && BUY_PRE.pre.length === 10);
    var armors = bots.filter(function(b){ return b.team === "T" && b.armor; }).length;
    var entryArmor = bots.some(function(b){ return b.team === "T" && b.tRole === "entry" && b.armor; });
    var t0CycleResets = 0, t0PrevSl = null, t0MaxFacErr = 999;
    var realThrows = 0, rejectedThrows = 0;
    simEvOn("throwNade", function(ph, A, r){
      if(ph === "out" && roundNum === 1 && tick <= 1884){
        if(r) realThrows++;
        else rejectedThrows++;
      }
    });
    var throwsAt1884 = -1, detsAt1884 = -1, inAirAt1884 = 0, detsSettled = -1;
    var t3StuckBack = false, t3MinDistSite = 9999, t3Planted = false;
    for(var i = 0; i < 6500 && roundNum === 1; i++){
      stepTick();
      labRecTick();
      var t0 = bots.find(function(b){ return b.id === "T0"; });
      var t3 = bots.find(function(b){ return b.id === "T3"; });
      if(tick >= 1455 && tick <= 1500 && t0 && t0.alive){
        var curSl = t0._sl ? t0._sl.key : null;
        if(t0PrevSl === "pos:ct_cross_3" && curSl === null) t0CycleResets++;
        t0PrevSl = curSl;
        if(tick >= 1485){
          var angL = t0.lookTarget ? Math.atan2(t0.lookTarget.y - t0.y, t0.lookTarget.x - t0.x) : t0.facing;
          var dF = Math.abs(DM.wrapPi(angL - t0.facing));
          if(dF < t0MaxFacErr) t0MaxFacErr = dF;
        }
      }
      if(tick === 1884){
        throwsAt1884 = LABREC.ev.filter(function(e){ return e.k === "throw"; }).length;
        detsAt1884 = LABREC.ev.filter(function(e){ return e.k === "det"; }).length;
        inAirAt1884 = nadesInAir.length;
      }
      if(tick === 2150){
        detsSettled = LABREC.ev.filter(function(e){ return e.k === "det"; }).length;
      }
      if(bomb && bomb.state === "planted") t3Planted = true;
      if(tick >= 2000 && t3 && t3.alive && teamTac.T && SITES[teamTac.T.site]){
        if(t3._fc && t3._fc.ph === "back" && tick - t3._fc.until > 4*TICK_HZ) t3StuckBack = true;
        var sTgt = SITES[teamTac.T.site];
        var dSiteT3 = Math.hypot(t3.x - sTgt.x, t3.y - sTgt.y);
        if(dSiteT3 < t3MinDistSite) t3MinDistSite = dSiteT3;
      }
    }
    var throwsBeforeRej = LABREC.ev.filter(function(e){ return e.k === "throw"; }).length;
    var rejBot = bots.find(function(b){ return b.team === "T"; }) || bots[0];
    var rejRet = true;
    if(rejBot){
      var savedSm = rejBot.nades ? rejBot.nades.smoke : 0;
      if(rejBot.nades) rejBot.nades.smoke = 0;
      rejRet = !!throwNade(rejBot, "smoke", rejBot.x + 100, rejBot.y, null, "test_reject");
      if(rejBot.nades) rejBot.nades.smoke = savedSm;
    }
    var throwsAfterRej = LABREC.ev.filter(function(e){ return e.k === "throw"; }).length;
    var rejectedFilteredOk = !rejRet && throwsAfterRej === throwsBeforeRej;
    if (detsSettled < 0) detsSettled = LABREC.ev.filter(function(e){ return e.k === "det"; }).length;
    return {
      buyPreOk: buyPreOk, armors: armors, entryArmor: entryArmor,
      realThrows: realThrows, rejectedThrows: rejectedThrows, rejectedFilteredOk: rejectedFilteredOk,
      throwsAt1884: throwsAt1884, detsAt1884: detsAt1884, inAirAt1884: inAirAt1884, detsSettled: detsSettled, t0CycleResets: t0CycleResets,
      t0MaxFacErr: t0MaxFacErr, t3StuckBack: t3StuckBack, t3MinDistSite: Math.round(t3MinDistSite), t3Planted: t3Planted
    };
  })()`);
  const elapsed = Date.now() - t0Ms;
  assert.ok(elapsed < 45000, `Прогон seed=290928 R1 слишком медленный (${elapsed} мс)`);
  assert.equal(res.buyPreOk, true, "BUY_PRE должен сохраняться при старте фризтайма");
  assert.ok(res.armors >= 3 && res.entryArmor, `На пистолетке T должны брать >=3 брони и броню у entry (armors=${res.armors}, entry=${res.entryArmor})`);
  assert.equal(res.rejectedFilteredOk, true, "Отклонённый throwNade (res=false) не должен добавлять фантомное событие в LABREC");
  assert.equal(res.throwsAt1884, res.realThrows, `В LABREC не должно быть фантомных значков бросков (LABREC=${res.throwsAt1884}, real=${res.realThrows}, rejected=${res.rejectedThrows})`);
  assert.ok(res.detsAt1884 + res.inAirAt1884 >= res.realThrows && res.detsSettled >= res.realThrows, `Реальные броски до t=1884 должны подтверждаться детонацией (det1884=${res.detsAt1884}, inAir1884=${res.inAirAt1884}, detSettled=${res.detsSettled}, real=${res.realThrows})`);
  assert.equal(res.t0CycleResets, 0, "Взгляд T0 на pos:ct_cross_3 не должен сбрасываться в 16-тиковый цикл");
  assert.ok(res.t0MaxFacErr < 0.35, `Взгляд T0 должен успевать довернуться к цели (ошибка ${res.t0MaxFacErr})`);
  assert.equal(res.t3StuckBack, false, "T3 с C4 не должен застревать в _fc.ph === 'back'");
  assert.ok(res.t3Planted || res.t3MinDistSite < 450, `T3 должен реально продвигаться к целевому сайту или заложить C4 (minDist=${res.t3MinDistSite}, planted=${res.t3Planted})`);
});

test("warmEnd сохраняет BUY_PRE для постепенного показа закупки", () => {
  const ev = loadMirage();
  const res = ev(`(function(){
    warmStart(1, function(){ return 0.5; });
    for(var i = 0; i < 20; i++) warmTick(1/TICK_HZ, function(){ return 0.5; }, function(){ return null; });
    var ended = warmEnd();
    return {
      ended: ended,
      roundState: roundState,
      tick: tick,
      buyPreK: BUY_PRE && BUY_PRE.k,
      buyPreT0: BUY_PRE && BUY_PRE.t0,
      preLen: BUY_PRE && BUY_PRE.pre && BUY_PRE.pre.length
    };
  })()`);
  assert.equal(res.ended, true);
  assert.equal(res.roundState, "freeze");
  assert.equal(res.buyPreK, "1:1");
  assert.equal(res.preLen, 10);
});

test("Mirage R2: CT1 не стоит в стене Hole, T4 не ловит ambush от bounce, T3 с C4 не идёт соло на Мид", () => {
  const ev = loadMirage();
  const res = ev(`(function(){
    freshMatch(1);
    while(roundNum < 2 && tick < 12000) stepTick();
    while(roundState === "freeze" && roundNum === 2) stepTick();
    var ambBounce = false, soloC4Mid = false, ct1Wall = false, maxStill = 0, prevX = null, prevY = null, still = 0;
    for(var i = 0; i < 2500 && roundNum === 2; i++){
      stepTick();
      var ct0 = bots.find(function(b){ return b.id === "CT0"; });
      var ct1 = bots.find(function(b){ return b.id === "CT1"; });
      var t4 = bots.find(function(b){ return b.id === "T4"; });
      var cr = bomb && bomb.state === "carried" ? bomb.carrier : null;
      if(t4 && t4._amb && t4._amb.round === 2 && t4.heardSound && t4.heardSound.kind === "bounce") ambBounce = true;
      if(cr && cr.post && String(cr.post.tag||"").indexOf("default:Mid") >= 0) soloC4Mid = true;
      if(ct1 && ct1.alive && ct1.atPost && ct1.post && ct1.post.tag === "set:roamer"){
        if(ct1.post.look && !postSpotValid3D(ct1.post, ct1.post.look, ct1.z)){
          ct1Wall = {pos: [Math.round(ct1.x), Math.round(ct1.y)], reason: "postSpotValid3D=false"};
        } else if(ct1.lookTarget && !lookControlPoint(ct1, ct1.lookTarget)){
          ct1Wall = {pos: [Math.round(ct1.x), Math.round(ct1.y)], lt: ct1.lookTarget, reason: "lookControlPoint=null"};
        }
      }
      var ct0NearFire = fires && fires.some(function(f){ return Math.hypot(f.x - ct0.x, f.y - ct0.y) < 160; });
      var ct0PopWhy = (ct0 && ct0._stopWhy === "ждёт флешку своего" && ct0._waitPopKey && /^pop:/.test(ct0._waitPopKey)) ? ct0._waitPopKey.slice(4) : null;
      var ct0WaitLiveFlash = !!(ct0PopWhy && (
        bots.some(function(o){ return o.alive && o.team === "CT" && o.nadeTask && o.nadeTask.type === "flash" && o.nadeTask.why === ct0PopWhy; }) ||
        nadesInAir.some(function(n){ return n && n.team === "CT" && n.type === "flash" && n.why === ct0PopWhy; })
      ));
      if(ct0 && ct0.alive && ct0.path && ct0.path.length && !ct0.atPost && !ct0._sawEnemy && !ct0NearFire && !ct0WaitLiveFlash){
        if(prevX != null && Math.hypot(ct0.x - prevX, ct0.y - prevY) < 0.5 && (ct0.curSpeed||0) < 1) still++;
        else still = 0;
        prevX = ct0.x; prevY = ct0.y;
        if(still > maxStill) maxStill = still;
      } else still = 0;
    }
    return {ambBounce: ambBounce, soloC4Mid: soloC4Mid, ct1Wall: ct1Wall, maxStill: maxStill};
  })()`);
  assert.equal(res.ambBounce, false, "Засада T4 не должна срабатывать от отскока гранаты");
  assert.equal(res.soloC4Mid, false, "Носитель C4 не должен получать default:Mid в одиночку");
  assert.equal(res.ct1Wall, false, `CT1 roamer не должен вставать в упор к стене (${JSON.stringify(res.ct1Wall)})`);
  assert.ok(res.maxStill <= 55, `CT0 не должен надолго застревать при движении по пути (maxStill=${res.maxStill})`);
});

const marksExist = ["mark-mirage-m1-t8488-1796926606256.simmark.json", "mark-mirage-m1-t8960-1796926652974.simmark.json", "mark-mirage-m1-t9061-1796926671744.simmark.json", "mark-mirage-m1-t10327-1796926776437.simmark.json"]
  .every((f) => fs.existsSync(path.join(MARKS_DIR, f)));

if (marksExist) {
  test("Отметки m1 R2 (mkOpenSnap): регрессионная проверка точных сценариев t=8488, 8960, 9061, 10327", () => {
    const ev = loadMirage();
    globalThis.__SM8488 = JSON.parse(fs.readFileSync(path.join(MARKS_DIR, "mark-mirage-m1-t8488-1796926606256.simmark.json"), "utf8"));
    globalThis.__SM8960 = JSON.parse(fs.readFileSync(path.join(MARKS_DIR, "mark-mirage-m1-t8960-1796926652974.simmark.json"), "utf8"));
    globalThis.__SM9061 = JSON.parse(fs.readFileSync(path.join(MARKS_DIR, "mark-mirage-m1-t9061-1796926671744.simmark.json"), "utf8"));
    globalThis.__SM10327 = JSON.parse(fs.readFileSync(path.join(MARKS_DIR, "mark-mirage-m1-t10327-1796926776437.simmark.json"), "utf8"));

    const out = ev(`(function(){
      // 1) t=10327: CT0 выбирает видимый в 3D угол (Underpath), а не слепой known, и выбирается с (870.1, 862.9)
      mkOpenSnap(__SM10327.snapshot);
      var ct0 = bots.find(function(b){ return b.id === "CT0"; });
      var x0 = ct0.x, y0 = ct0.y;
      lookPlan("CT");
      stepTick();
      var ct0Pick = ct0._lkPick ? {j: ct0._lkPick.j, area: ct0._lkPick.pt ? calloutName(ct0._lkPick.pt.x, ct0._lkPick.pt.y) : null} : null;
      for(var i = 0; i < 180; i++) stepTick();
      var ct0Moved = Math.hypot(ct0.x - x0, ct0.y - y0);

      // 2) t=8960: T4 от bounce из pre не ставит _amb; при активной засаде не отворачивается спиной к A.last
      mkOpenSnap(__SM8960.pre);
      var t4p = bots.find(function(b){ return b.id === "T4"; });
      var t4AmbBounce = false;
      while(tick < 8960){
        stepTick();
        if(t4p._amb && t4p.heardSound && t4p.heardSound.kind === "bounce") t4AmbBounce = true;
      }
      mkOpenSnap(__SM8960.snapshot);
      var t4s = bots.find(function(b){ return b.id === "T4"; });
      lookPlan("T");
      for(var k = 0; k < 20; k++) stepTick();
      var ambLast = t4s._amb && t4s._amb.last;
      var angToAmb = ambLast ? Math.atan2(ambLast.y - t4s.y, ambLast.x - t4s.x) : 0;
      var t4BackAngle = ambLast ? Math.abs(DM.wrapPi(t4s.facing - angToAmb)) : 0;

      // 3) t=8488: сброс поста CT1 и перевыбор по ctSetupRole — больше не встаёт в Hole лицом в стену <56 px
      mkOpenSnap(__SM8488.snapshot);
      var ct1 = bots.find(function(b){ return b.id === "CT1"; });
      intentReleaseTask(ct1); CT_SPOTS_RES.k = null;
      ctSetupRole(ct1, "roamer", teamTac.CT);
      var ct1Wall = 200;
      if(ct1.post && ct1.post.look){
        var angP = Math.atan2(ct1.post.look.y - ct1.post.y, ct1.post.look.x - ct1.post.x);
        for(var d = 8; d <= 120; d += 8){
          if(!hasLOS(ct1.post.x, ct1.post.y, ct1.post.x+Math.cos(angP)*d, ct1.post.y+Math.sin(angP)*d, ct1.post.z, ct1.post.z)){ ct1Wall = d; break; }
        }
      }

      // 4) t=9061: при пересчёте defZ на R2 носитель C4 T3 не получает Mid Boxes
      mkOpenSnap(__SM9061.pre || __SM9061.snapshot);
      if(teamTac.T) teamTac.T._defZ = null;
      stepTick();
      var dz9061 = teamTac.T && teamTac.T._defZ && teamTac.T._defZ.z ? teamTac.T._defZ.z : {};
      var car9061 = bots.find(function(b){ return b.id === (teamTac.T && teamTac.T._carId); });
      var carZone9061 = car9061 ? dz9061[car9061.id] : null;

      return {
        ct0Pick: ct0Pick, ct0Moved: Math.round(ct0Moved * 10) / 10,
        t4AmbBounce: t4AmbBounce, t4BackAngle: Math.round(t4BackAngle * 100) / 100,
        ct1NewPost: ct1.post && {x: Math.round(ct1.post.x), y: Math.round(ct1.post.y), wall: ct1Wall},
        carZone9061: carZone9061, dz9061: dz9061
      };
    })()`);

    assert.notEqual(out.ct0Pick && out.ct0Pick.j, "known", "CT0 @ 10327 не должен выбирать слепой known в 3D");
    assert.ok(out.ct0Moved > 10, `CT0 @ 10327 должен сдвинуться с места в Underpath (сдвиг ${out.ct0Moved} px)`);
    assert.equal(out.t4AmbBounce, false, "T4 из pre не должен запускать засаду на bounce гранаты");
    assert.ok(out.t4BackAngle <= 1.75, `В активной засаде T4 не должен смотреть спиной к A.last (угол=${out.t4BackAngle} рад)`);
    assert.ok(out.ct1NewPost && out.ct1NewPost.wall >= 64, `CT1 @ 8488 после выбора роли не должен смотреть в стену (wall=${JSON.stringify(out.ct1NewPost)})`);
    assert.notEqual(out.carZone9061, "Mid Boxes", `Носитель C4 в дефолте не должен получать Mid Boxes (получено ${out.carZone9061}, map=${JSON.stringify(out.dz9061)})`);
  });
}

test("Пространственная привязка комбо по крыльям, резерв пистолетки и допуск entry в R1-R6 Mirage", () => {
  const ev = loadMirage();
  const res = ev(`(function(){
    var navDist = function(p1, p2){
      if(!p1 || !p2) return 0;
      return npNavDistPts(p1, p2, "T");
    };
    freshMatch(1);
    var r1Ci = teamTac.T && teamTac.T.comboIntent;
    var r1Owners = (r1Ci && r1Ci.slots || []).map(function(s){
      var b = bots.find(function(x){ return x.id === s.plannedOwner; });
      return {dest: s.dest, owner: s.plannedOwner, role: b && b.tRole};
    });
    var r1Armors = bots.filter(function(b){ return b.team === "T" && b.armor; }).length;
    var r1EntryArm = bots.some(function(b){ return b.team === "T" && b.tRole === "entry" && b.armor; });
    var r1Holders = bots.filter(function(b){ return b.team === "T" && nadeTotalCount(b.nades) > 0; }).length;

    var longSplits = [], entryNadeRounds = 0;
    for(var r = 1; r <= 6; r++){
      while(roundNum < r && tick < 50000) stepTick();
      if(roundNum !== r) break;
      var tt = teamTac.T;
      var ciSlots = (tt && tt.comboIntent && tt.comboIntent.slots) || [];
      var byBotCi = {};
      ciSlots.forEach(function(s){
        if(!s.plannedOwner || !s.from) return;
        (byBotCi[s.plannedOwner] = byBotCi[s.plannedOwner] || []).push(s.from);
      });
      Object.keys(byBotCi).forEach(function(bid){
        var pts = byBotCi[bid];
        for(var a = 0; a < pts.length; a++) for(var c = a + 1; c < pts.length; c++){
          var d = navDist(pts[a], pts[c]);
          if(d > 450) longSplits.push({kind: "intent", round: r, bot: bid, dist: Math.round(d)});
        }
      });
      var donk = bots.find(function(b){ return b.team === "T" && b.tRole === "entry"; });
      if(teamEco.T && teamEco.T.roundType !== "pistol" && teamEco.T.roundType !== "eco" && donk && nadeTotalCount(donk.nades) > 0){
        entryNadeRounds++;
      }
      var checkedEp = false;
      for(var k = 0; k < 4200 && roundNum === r; k++){
        stepTick();
        if(!checkedEp && tt._execPlan && tt._execPlan.slots && tt._execPlan.slots.length >= 2){
          checkedEp = true;
          var byBotEp = {};
          tt._execPlan.slots.forEach(function(s){
            var ln = s.lid ? naiLineupById(s.lid) : null;
            if(!s.owner || !ln || !ln.from) return;
            (byBotEp[s.owner] = byBotEp[s.owner] || []).push(ln.from);
          });
          Object.keys(byBotEp).forEach(function(bid){
            var pts = byBotEp[bid];
            for(var a = 0; a < pts.length; a++) for(var c = a + 1; c < pts.length; c++){
              var d = navDist(pts[a], pts[c]);
              if(d > 450) longSplits.push({kind: "exec", round: r, bot: bid, dist: Math.round(d)});
            }
          });
        }
      }
    }
    return {
      r1Owners: r1Owners,
      r1Armors: r1Armors,
      r1EntryArm: r1EntryArm,
      r1Holders: r1Holders,
      longSplits: longSplits,
      entryNadeRounds: entryNadeRounds
    };
  })()`);

  assert.equal(res.r1Owners.length, 2, `В R1 seed=1 должно быть 2 слота комбо (${JSON.stringify(res.r1Owners)})`);
  assert.notEqual(res.r1Owners[0].owner, res.r1Owners[1].owner, `Слоты Ramp и Balcony в R1 не должны висеть на одном игроке (${JSON.stringify(res.r1Owners)})`);
  assert.ok(res.r1Armors >= 3 && res.r1EntryArm, `В R1 нужно >=3 брони и броня у entry (armors=${res.r1Armors}, entryArm=${res.r1EntryArm})`);
  assert.ok(res.r1Holders >= 2, `В R1 минимум 2 игрока T должны иметь гранаты (${res.r1Holders})`);
  assert.deepEqual(res.longSplits, [], `Один бот не должен получать слоты с разных крыльев (>450 px по пути): ${JSON.stringify(res.longSplits)}`);
  assert.ok(res.entryNadeRounds >= 1, `В R2-R6 entry должен получать гранаты при наличии средств (раундов с гранатами: ${res.entryNadeRounds})`);
});
