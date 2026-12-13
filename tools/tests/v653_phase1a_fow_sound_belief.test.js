"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function withMirageCore(fnStr) {
  const tmpJs = path.join(os.tmpdir(), `core_p1a_${process.pid}_${Date.now()}_${Math.random().toString(36).slice(2)}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", "mirage", tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      const res = EV(${JSON.stringify(fnStr)});
      process.stdout.write(String(res));
    `;
    const run = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, (run.stderr || "") + "\n" + (run.stdout || ""));
    return JSON.parse(run.stdout);
  } finally {
    fs.rmSync(tmpJs, { force: true });
  }
}

test("T1A.1 (DEF-A01): CT контр-граната не читает teamTac.T и проверяет 3D LOS по дыму", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var st = SITES.A;
    // Прячем CT за стеной (без LOS) на дистанции < 420 px от дыма, а T ставим execute на A
    teamTac.T.phase = "execute";
    teamTac.T.site = "A";
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    ct.nades = {smoke:0, flash:0, he:1, molly:0, inc:1};
    ct.nadeTask = null;
    // Помещаем CT на B Site — далеко, а другого CT ставим у точки за стеной < 420 px, если найдётся стена, иначе используем B->A проверку:
    // Смок кладём в точке st, ставим CT в соседней точке за стенкой в радиусе 250 px
    var wallPt = null;
    for(var a = 0; a < Math.PI*2; a += Math.PI/12){
      var wx = st.x + Math.cos(a)*260, wy = st.y + Math.sin(a)*260;
      if(!insideSolidWall(wx, wy) && navAt(wx, wy) && !hasLOS(wx, wy, st.x, st.y, visFloorAt(wx, wy), visFloorAt(st.x, st.y))){
        wallPt = {x: wx, y: wy, z: visFloorAt(wx, wy)}; break;
      }
    }
    bots.forEach(function(b){
      if(b.team === "CT" && b.alive){
        moveSetX(b, wallPt ? wallPt.x : SITES.B.x);
        moveSetY(b, wallPt ? wallPt.y : SITES.B.y);
        navSetZ(b, wallPt ? wallPt.z : visFloorAt(SITES.B.x, SITES.B.y));
        b.nadeTask = null;
      }
    });
    smokes.length = 0;
    smokes.push({x: st.x, y: st.y, z: visFloorAt(st.x, st.y), r: 140, team: "T", born: tick - 10, until: tick + 800});
    nadeFlagsReset();
    nadeBrains();
    var assignedWall = bots.some(function(b){ return b.team === "CT" && b.nadeTask; });

    // Позитив: ставим CT с реальным 3D LOS на дым при tt.phase = "default" (и открытым фронтом REACH на A как к моменту выхода)
    bots.forEach(function(b){ b.nadeTask = null; });
    nadeFlagsReset();
    teamTac.T.phase = "default";
    var tBot = bots.find(function(b){ return b.team === "T" && b.alive; });
    var gs2 = GEO.A;
    var takePt = {x: gs2.tEntry.x + (st.x-gs2.tEntry.x)*0.35, y: gs2.tEntry.y + (st.y-gs2.tEntry.y)*0.35};
    if(typeof reachOpen === "function" && tBot){
      reachOpen("CT", takePt.x, takePt.y, tBot.id);
      reachStep("CT", []);
      lkpSet("CT", tBot.id, takePt.x, takePt.y, "sound", visFloorAt(takePt.x, takePt.y));
    }
    var smZ = visFloorAt(st.x, st.y) + 24;
    var losPt = null;
    for(var rr = 140; rr <= 340 && !losPt; rr += 40){
      for(var aa = 0; aa < Math.PI*2; aa += Math.PI/12){
        var lx = st.x + Math.cos(aa)*rr, ly = st.y + Math.sin(aa)*rr, lz = visFloorAt(lx, ly);
        if(!insideSolidWall(lx, ly) && navAt(lx, ly) && hasLOS(lx, ly, st.x, st.y, lz + VIS_EYE.stand, smZ)){
          losPt = {x: lx, y: ly, z: lz}; break;
        }
      }
    }
    if(losPt){ moveSetX(ct, losPt.x); moveSetY(ct, losPt.y); navSetZ(ct, losPt.z); }
    nadeBrains();
    var assignedLos = bots.some(function(b){ return b.team === "CT" && b.nadeTask; });
    return JSON.stringify({wallPt: !!wallPt, assignedWall: assignedWall, assignedLos: assignedLos});
  })()`);
  assert.equal(out.assignedWall, false, "CT без 3D LOS на дым не должен бросать контр-гранату по скрытому tt.phase");
  assert.equal(out.assignedLos, true, "CT с 3D LOS на вражеский дым должен реагировать независимо от tt.phase");
});

test("T1A.2 (DEF-A02 + DEF-A03): невидимое попадание _hurtFrom и _shoulderShot без утечки координат и ссылки by", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });
    // Разносим далеко (через стену), ct._visible пуст
    moveSetX(ct, SITES.A.x); moveSetY(ct, SITES.A.y); navSetZ(ct, visFloorAt(SITES.A.x, SITES.A.y));
    moveSetX(t, SITES.B.x); moveSetY(t, SITES.B.y); navSetZ(t, visFloorAt(SITES.B.x, SITES.B.y));
    ct._visible = []; t._visible = [];
    ct.hp = 100; ct.armor = 0; ct.helmet = false;
    applyDamage(t, ct, 15, "bullet", {wkey: "AK"});
    var hf = ct._hurtFrom ? Object.assign({}, ct._hurtFrom) : null;
    var ci = contactInfo(ct);

    // DEF-A03: прямое создание/симуляция _shoulderShot без видимости и вызов fightCycleTick
    t.weapon = WEAPONS.AK; t.ammo = 20;
    // Переносим поближе, но за дым, чтобы visParts видел край и не было прямой видимости _visible
    var sx = ct.x + 180, sy = ct.y;
    moveSetX(t, sx); moveSetY(t, sy); navSetZ(t, visFloorAt(sx, sy));
    smokes.push({x: (ct.x + sx)/2, y: ct.y, z: visFloorAt(ct.x, ct.y), r: 120, team: "T", born: tick, until: tick + 500});
    ct._visible = [];
    // Вызовем прямой _shoulderShot как в shoot.js через tryShoot или проверим, остаётся ли SS.by
    ct.weapon = WEAPONS.AK; ct.ammo = 20;
    fightReset(ct); ct.state = "hold"; ct._sawEnemy = false;
    t._visible = [ct];
    // Эмулируем момент после реакции, проверяя формат _shoulderShot после вызова или напрямую через tryShoot
    // Сдвинем t в точку видимости плеча если нужно или вызовем tryShoot на 1 тик с aimSide
    var hadShoot = false;
    for(var dy = -40; dy <= 40; dy += 5){
      t.nextShotTick = tick;
      var vp = visParts(t.x, t.y, false, ct.x, ct.y, false, true, t.z, ct.z);
      if(vp.side){
        tryShoot(t, ct);
        hadShoot = !!ct._shoulderShot;
        if(hadShoot) break;
      }
      moveSetY(ct, ct.y + 5);
    }
    var ssHasBy = !!(ct._shoulderShot && ct._shoulderShot.by);
    return JSON.stringify({
      hf: hf,
      ciSeen: ci ? ci.seen : null,
      exactSame: hf ? (hf.x === t.x && hf.y === t.y) : false,
      ssHasBy: ssHasBy,
      hadShoot: hadShoot
    });
  })()`);
  assert.ok(out.hf, "должно заполняться _hurtFrom");
  assert.equal(out.hf.seen, false, "_hurtFrom от невидимого стрелка обязан иметь seen=false");
  assert.equal(out.ciSeen, false, "contactInfo не должен выдавать seen=true для невидимого попадания");
  assert.equal(out.exactSame, false, "_hurtFrom от невидимого стрелка должен шуметь через hearPos, а не выдавать точные t.x/t.y");
  assert.equal(out.ssHasBy, false, "_shoulderShot не должен хранить живую ссылку by на стрелка");
});

test("T1A.3 (DEF-A04 + DEF-C11): изоляция teamHeardDied и прохождение посмертного звукового кола через REACH_E", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var st = SITES.A;
    var zn = knowZoneAt(st.x, st.y);
    teamIntel.T.sig.push({type: "died", tick: tick, x: st.x, y: st.y});
    var leakDied = teamHeardDied("CT", {zone: zn, made: tick - 2});

    // После knowKill (легально для CT) teamHeardDied("CT", ...) обязан знать о смерти
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });
    moveSetX(t, st.x); moveSetY(t, st.y);
    ct._visible = [t];
    knowKill(ct, t);
    var legalDied = teamHeardDied("CT", {zone: zn, made: tick - 2});

    // DEF-C11: посмертный колл kind:"hear" от погибшего CT в окне TEAM.deadTalk (другая зона znB без недавнего kill в zn)
    var znB = knowZoneAt(SITES.B.x, SITES.B.y);
    var speaker = bots.find(function(b){ return b.team === "CT" && b !== ct && b.alive; });
    speaker.voice = {key: matchNum+":"+roundNum, pending: [], told: {}, heardAt: {}, plantSaid: false, diedAt: tick};
    damageSetAlive(speaker, false);
    speaker.voice.pending.push({kind: "hear", afterDeath: true, zone: znB, sound: "shots", count: 1, by: speaker.id, made: tick, ready: tick, text: "слышу B"});
    var Tct = teamOf("CT"); Tct.speaking = null; Tct.queue = [];
    teamChannel(Tct);
    var spokeAfterDeath = !!(Tct.speaking && Tct.speaking.msg && Tct.speaking.msg.by === speaker.id);

    // Проверка, что teamHeardToIntel("CT", ...) обновляет REACH_E["CT"] (не стирается на reachStep)
    reachReset();
    var idx = BZ.idx[znB];
    if(idx !== undefined){
      for(var eid in REACH_E.CT) REACH_E.CT[eid][idx] = 1e9;
      REACH.CT[idx] = 1e9;
    }
    teamHeardToIntel("CT", {kind: "hear", zone: znB, sound: "shots", count: 1, by: speaker.id});
    reachStep("CT", []);
    var keptAfterStep = idx !== undefined ? REACH.CT[idx] <= tick : true;

    return JSON.stringify({leakDied: leakDied, legalDied: legalDied, spokeAfterDeath: spokeAfterDeath, keptAfterStep: keptAfterStep});
  })()`);
  assert.equal(out.leakDied, false, "teamHeardDied не имеет права читать чужой teamIntel[foe].sig");
  assert.equal(out.legalDied, true, "после легального knowKill teamHeardDied должен сработать");
  assert.equal(out.spokeAfterDeath, true, "посмертный звуковой колл (kind:'hear', afterDeath) должен проходить в окне TEAM.deadTalk");
  assert.equal(out.keptAfterStep, true, "обновление фронта из teamHeardToIntel должно писать в REACH_E и переживать reachStep()");
});

test("T1A.4 (DEF-A05 + DEF-A08 + DEF-A09 + DEF-A10): срыв планта, pickup, physicalDetour, knownLastShotTick, aggrNote", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });

    // DEF-A05: плант без видимости/звука/попадания не срывается по координатам _shotAtBy
    bomb.state = "carried"; bomb.carrier = t;
    moveSetX(t, SITES.A.x); moveSetY(t, SITES.A.y); navSetZ(t, visFloorAt(SITES.A.x, SITES.A.y));
    moveSetX(ct, t.x + 200); moveSetY(ct, t.y);
    t._visible = []; t._hurtT = 0; knowSound(t, null);
    t.planting = true; t.plantUntil = tick + 120; t._noPlantUntil = 0;
    t._shotAtT = tick; t._shotAtBy = ct; t._plantAbort = null;
    bombTick();
    var abortedBlind = !!t._plantAbort;

    // Позитив DEF-A05: если слышит выстрел поблизости -> срыв допустим
    t.planting = true; t.plantUntil = tick + 120; t._noPlantUntil = 0; t._plantAbort = null;
    t._shotAtT = tick;
    knowHear(t, {x: t.x + 250, y: t.y, z: t.z, tick: tick, team: "CT", src: ct.id, kind: "shots", occl: true});
    bombTick();
    var abortedWithSound = !!t._plantAbort;

    // DEF-A08: weaponPickupTick при пустом groundWeapons не сбрасывает pickup сквозь стену
    groundWeapons.length = 0;
    t.planting = false;
    var farPt = {x: SITES.B.x, y: SITES.B.y};
    clearPost(t);
    setPost(t, farPt, null, true, "pickup");
    weaponPickupTick();
    var keptPickupBlind = !!(t.post && t.post.tag === "pickup");

    // DEF-A09: physicalPlayerNeighbors(forPlan=true) скрывает невидимого врага вне 36 px
    moveSetX(ct, t.x + 55); moveSetY(ct, t.y); navSetZ(ct, t.z);
    t._visible = [];
    var planBodies = physicalPlayerNeighbors(m3(), t.x, t.y, t, true);
    var seenHiddenInPlan = planBodies.some(function(bd){
      var rd = m3Radar(m3(), bd[0], bd[1]);
      return DM.hypot(rd[0] - ct.x, rd[1] - ct.y) < 15;
    });

    // DEF-A10: knownLastShotTick в первый тик видимости не раскрывает прошлый lastShotTick
    t._shotAtBy = null; t._shotAtT = 0; knowSound(t, null);
    ct.lastShotTick = tick - 20;
    t._visible = [ct];
    t._visSince = {}; t._visSince[ct.id] = tick;
    var leakedShotTick = knownLastShotTick(t, ct);

    return JSON.stringify({
      abortedBlind: abortedBlind,
      abortedWithSound: abortedWithSound,
      keptPickupBlind: keptPickupBlind,
      seenHiddenInPlan: seenHiddenInPlan,
      leakedShotTick: leakedShotTick
    });
  })()`);
  assert.equal(out.abortedBlind, false, "плант не должен срываться по скрытым координатам невидимого _shotAtBy");
  assert.equal(out.abortedWithSound, true, "при слышимом выстреле/попадании срыв планта должен сработать");
  assert.equal(out.keptPickupBlind, true, "weaponPickupTick не должен сбрасывать 'pickup' при пустом groundWeapons сквозь стену");
  assert.equal(out.seenHiddenInPlan, false, "physicalPlayerNeighbors(..., true) не должен передавать невидимых врагов в предиктор");
  assert.equal(out.leakedShotTick, -1, "knownLastShotTick не должен раскрывать старый lastShotTick в момент первого визуального контакта");
});

test("T1A.5 (DEF-A06 + DEF-A07): heDodgeTick (ослепление/дым) и фильтрация чужих летящих смоков", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    moveSetX(ct, SITES.A.x); moveSetY(ct, SITES.A.y); navSetZ(ct, visFloorAt(SITES.A.x, SITES.A.y));
    // HE летит прямо над CT, но CT полностью ослеплён (blindUntil > tick)
    ct.blindUntil = tick + 120;
    var he = {type: "he", x: ct.x + 120, y: ct.y, z: ct.z + 20, p: [0,0,0], v: [-200,0,0], t: 0.2, tx: ct.x, ty: ct.y, etaDet: tick + 75, team: "T", thrower: bots.find(function(b){return b.team==="T";})};
    nadesInAir.push(he);
    heDodgeTick();
    var blindDodged = !!(he._dz && he._dz[ct.id]);

    // DEF-A07: вражеский летящий смок CT на реальном отрезке обороны A не должен считаться покрытием для T, но считается для CT
    smokes.length = 0;
    nadesInAir.length = 0;
    var pList = typeof siteDefPositions === "function" ? siteDefPositions("A", {withLos: true}) : [];
    var p0 = pList[0] || {x: (GEO.A.anchor || SITES.A).x, y: (GEO.A.anchor || SITES.A).y, losEntries: [GEO.A.tEntry]};
    var ep0 = (p0.losEntries && p0.losEntries[0]) || GEO.A.tEntry;
    var mid = {x: (p0.x + ep0.x) * 0.5, y: (p0.y + ep0.y) * 0.5};
    nadesInAir.push({type: "smoke", team: "CT", x: SITES.A.x, y: SITES.A.y, tx: mid.x, ty: mid.y});
    var scov = sectorCoverageEval("A", "T");
    var scovCT = sectorCoverageEval("A", "CT");
    var foeSmkCov = smokeCovered(mid.x, mid.y, "T");
    var ownSmkCov = smokeCovered(mid.x, mid.y, "CT");
    return JSON.stringify({
      blindDodged: blindDodged,
      pendingCount: scov.pending.length,
      pendingCountCT: scovCT.pending.length,
      foeSmkCov: foeSmkCov,
      ownSmkCov: ownSmkCov
    });
  })()`);
  assert.equal(out.blindDodged, false, "ослеплённый бот не может увидеть летящую HE и уклониться");
  assert.equal(out.pendingCount, 0, "sectorCoverageEval('A', 'T') не должен засчитывать летящие смоки CT");
  assert.ok(out.pendingCountCT > 0, "позитивный контроль: CT должен видеть свой летящий смок в sectorCoverageEval");
  assert.equal(out.foeSmkCov, false, "smokeCovered(..., 'T') не должен блокироваться летящим вражеским смоком");
  assert.equal(out.ownSmkCov, true, "позитивный контроль: smokeCovered(..., 'CT') должен учитывать свой летящий смок");
});

test("T1A.6 (DEF-C08 + DEF-C09 + DEF-C10 + DEF-C12 + DEF-C14): бомба (писк/дефуз/dropZ/fakeDone), 3D clearAll, HEAR_PRIO, ignoredShooter", () => {
  const out = withMirageCore(`(function(){
    freshMatch(3);
    while(roundState === "freeze") stepTick();
    stepTick();
    var ct = bots.find(function(b){ return b.team === "CT" && b.alive; });
    var t = bots.find(function(b){ return b.team === "T" && b.alive; });

    // DEF-C10 dropBomb записывает bomb.z
    bomb.state = "carried"; bomb.carrier = t;
    moveSetX(t, SITES.A.x); moveSetY(t, SITES.A.y); navSetZ(t, visFloorAt(SITES.A.x, SITES.A.y));
    bomb.z = -9999;
    dropBomb(t);
    var dropZOk = Math.abs((bomb.z ?? -9999) - t.z) < 1;

    // DEF-C08: писк поставленной бомбы не затирает боевой слух CT
    bomb.state = "planted"; bomb.site = "A"; bomb.x = SITES.A.x; bomb.y = SITES.A.y; bomb.z = visFloorAt(SITES.A.x, SITES.A.y); bomb.explodeTick = tick + 2560;
    moveSetX(ct, bomb.x + 120); moveSetY(ct, bomb.y); navSetZ(ct, bomb.z);
    // Ставим между ботом и бомбой дым, чтобы hidB был true
    smokes.push({x: bomb.x + 60, y: bomb.y, z: bomb.z, r: 80, team: "T", born: tick, until: tick + 500});
    knowSound(ct, null);
    knowHear(ct, {x: ct.x - 200, y: ct.y, z: ct.z, tick: tick, team: "T", src: t.id, kind: "shots", occl: false});
    while(tick % 64 !== 0) tick++;
    bombTick();
    var heardAfterBeep = ct.heardSound ? ct.heardSound.kind : null;
    var hasBeepSlot = !!ct._bombBeep;

    // DEF-C09: повторный defuseSound через 64 тика не сбрасывает начало попытки дефуза в tDefuseGo
    var t0 = tick;
    moveSetX(ct, bomb.x + 5); moveSetY(ct, bomb.y); navSetZ(ct, bomb.z);
    moveSetX(t, bomb.x + 100); moveSetY(t, bomb.y); navSetZ(t, bomb.z);
    defuseSound(ct);
    tick = t0 + 64;
    defuseSound(ct);
    t._defuseCont = t0 + 80;
    var ts = bots.filter(function(o){ return o.team === "T" && o.alive; });
    var goRes = tDefuseGo(teamTac.T, ts);

    // DEF-C12: ослеплённый бот в beliefTick не должен очищать зоны рядом
    ct.blindUntil = tick + 120; ct._visible = [];
    reachReset();
    var zi = bzOf(ct.x, ct.y);
    if(zi >= 0){ REACH.CT[zi] = tick - 500; LAST_CLEAR.CT[zi] = 0; }
    while(tick % 16 !== 0) tick++;
    beliefTick();
    var clearedWhileBlind = zi >= 0 ? (LAST_CLEAR.CT[zi] === tick) : false;

    // DEF-C14: HEAR_PRIO.hurt и снятие ignoredShooter свежим kvLast
    var hurtPrio = HEAR_PRIO.hurt || 1;
    ct._notice = {}; ct._notice[t.id] = {t: tick - 10, ok: false};
    lkpSet("CT", t.id, t.x, t.y, "spotted");
    var stillIgnored = ignoredShooter(ct, t.id);

    return JSON.stringify({
      dropZOk: dropZOk,
      heardAfterBeep: heardAfterBeep,
      hasBeepSlot: hasBeepSlot,
      goRes: goRes,
      clearedWhileBlind: clearedWhileBlind,
      hurtPrio: hurtPrio,
      stillIgnored: stillIgnored
    });
  })()`);
  assert.equal(out.dropZOk, true, "dropBomb обязан сохранять bomb.z");
  assert.equal(out.heardAfterBeep, "shots", "писк поставленной бомбы не должен перезаписывать слышимые выстрелы в heardSound");
  assert.equal(out.hasBeepSlot, true, "писк бомбы должен записываться в отдельный канал _bombBeep");
  assert.equal(out.goRes, "all", "повторный defuseSound на +64т не должен срывать распознавание продолжающегося дефуза (_defuseCont)");
  assert.equal(out.clearedWhileBlind, false, "ослеплённый бот не может очищать зоны в beliefTick");
  assert.ok(out.hurtPrio >= 4, "HEAR_PRIO.hurt должен быть >= 4");
  assert.equal(out.stillIgnored, false, "свежая командная визуальная отметка spotted в kvLast должна снимать старый бан ignoredShooter");
});
