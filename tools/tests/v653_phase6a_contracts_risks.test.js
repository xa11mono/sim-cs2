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
  const tmpJs = path.join(os.tmpdir(), `core_p6a_${mapName}_${process.pid}_${Math.random().toString(36).slice(2, 7)}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", mapName, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      (${fn.toString()})(EV, ${JSON.stringify(mapName)});
    `;
    const r = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return JSON.parse(r.stdout.trim().split("\n").pop());
  } finally {
    try { fs.unlinkSync(tmpJs); } catch (e) {}
  }
}

function listFiles(dir, extRe) {
  const out = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, ent.name);
    if (ent.isDirectory()) out.push(...listFiles(p, extRe));
    else if (extRe.test(ent.name)) out.push(p);
  }
  return out;
}

test("Фаза 6A: Контракты владения, границы AD-03/AD-06, риски RISK-03..11, DEF-E08, LEG-02..04", async (t) => {
  await t.test("T6A.1 (AD-04): единый владелец b.path (movePath), отсутствие прямых .path= в engine и реальный _moveWhy", async () => {
    const owners = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild", "owners.json"), "utf8"));
    assert.deepEqual(owners.path.files, ["move"], "owners.path.files должен содержать только ['move']");
    assert.deepEqual(owners.path.allow, ["movePath"], "owners.path.allow должен содержать только ['movePath']");

    const directWrites = [];
    for (const fp of listFiles(path.join(ROOT, "engine"), /\.js$/)) {
      const rel = path.relative(ROOT, fp).replace(/\\/g, "/");
      const lines = fs.readFileSync(fp, "utf8").split(/\r?\n/);
      lines.forEach((ln, idx) => {
        if (/^function\s+movePath\b/.test(ln.trim())) return;
        const code = ln.replace(/\/\/.*$/, "");
        if (/\.path\s*=[^=]/.test(code)) directWrites.push(`${rel}:${idx + 1}`);
      });
    }
    assert.deepEqual(directWrites, [], "Не должно оставаться прямых записей .path = вне movePath: " + directWrites.join(", "));

    const res = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        stepTick();
        var b0 = bots.find(function(b){ return b.alive && b.team === "T"; });
        // 1. fireRepath должен писать [] через movePath и выставлять _moveWhy
        movePath(b0, [[b0.baseX + 120, b0.baseY, b0.z]], "test-init", 0);
        fireRepath(b0.baseX + 40, b0.baseY, "molly");
        var afterFire = { len: (b0.path || []).length, why: b0._moveWhy };

        // 2. ladderTick при завершении (p >= 1) вызывает movePath
        var b1 = bots.find(function(b){ return b.alive && b.team === "CT"; });
        movePath(b1, [[b1.baseX + 80, b1.baseY, b1.z]], "climb-before", 0);
        navSetClimb(b1, { t0: tick - 1, from: {x: b1.baseX, y: b1.baseY, z: b1.z, area: b1._area}, to: {x: b1.baseX, y: b1.baseY, z: b1.z, area: b1._area}, dur: 1, p: 1, jump: false, linear: false });
        ladderTick(b1, 1);
        var afterLadder = { len: (b1.path || []).length, why: b1._moveWhy };

        // 3. navSnap при сдвиге чуть за край участка (< 40 px) переносит на пол и чистит путь через movePath
        var b2 = bots.find(function(b){ return b.alive && b.team === "T" && b !== b0; });
        movePath(b2, [[b2.baseX + 60, b2.baseY, b2.z]], "snap-before", 0);
        var ar2 = navArea(b2._area);
        if(ar2 && ar2.points && ar2.points.length >= 2){
          var cx2 = 0, cy2 = 0; ar2.points.forEach(function(r){ cx2 += r.x; cy2 += r.y; }); cx2 /= ar2.points.length; cy2 /= ar2.points.length;
          var p0 = ar2.points[0], p1 = ar2.points[1], mx = (p0.x + p1.x)/2, my = (p0.y + p1.y)/2;
          var ox = mx - cx2, oy = my - cy2, ol = DM.hypot(ox, oy) || 1;
          b2.baseX = moveSetX(b2, mx + ox/ol*12); b2.baseY = moveSetY(b2, my + oy/ol*12);
        }
        navSnap(b2);
        var afterSnap = { len: (b2.path || []).length, why: b2._moveWhy };

        return JSON.stringify({ afterFire, afterLadder, afterSnap });
      })()`);
      console.log(typeof out === "string" ? out : JSON.stringify(out));
    });

    assert.equal(res.afterFire.len, 0);
    assert.ok(res.afterFire.why && res.afterFire.why !== "test-init", "fireRepath должен обновлять _moveWhy через movePath");
    assert.equal(res.afterLadder.len, 0);
    assert.ok(res.afterLadder.why && res.afterLadder.why !== "climb-before", "ladderTick должен обновлять _moveWhy через movePath");
    assert.equal(res.afterSnap.len, 0);
    assert.ok(res.afterSnap.why && res.afterSnap.why !== "snap-before", "navSnap должен обновлять _moveWhy через movePath");
  });

  await t.test("T6A.2 (AD-03 + AD-06): 3D bombPassTick, без синтетики fade/call в физическом слухе, ThreatModel (threatPathSpots / look-threat / lineups)", async () => {
    const res = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        stepTick();
        var ts = bots.filter(function(b){ return b.alive && b.team === "T"; });
        var c = ts[0], mateSame = ts[1], mateDiffZ = ts[2];
        ts.slice(3).forEach(function(o){ o.baseX = moveSetX(o, c.x + 900); });

        // 1. bombPassTick: перенос C4 на одного этажа сохраняет z, а разница по z > 120 не проходит
        teamTac.T.phase = "setup";
        c.tRole = "entry"; c._sawEnemy = false; c.planting = false; c.hp = 100;
        mateSame.tRole = "support"; mateSame._sawEnemy = false; mateSame.hp = 100;
        mateDiffZ.tRole = "support"; mateDiffZ._sawEnemy = false; mateDiffZ.hp = 100;
        bomb.state = "carried"; bomb.carrier = c; c._passTried = null;
        mateDiffZ.baseX = moveSetX(mateDiffZ, c.x + 15); mateDiffZ.baseY = moveSetY(mateDiffZ, c.y); navSetZ(mateDiffZ, c.z + 200);
        mateSame.baseX = moveSetX(mateSame, c.x + 20); mateSame.baseY = moveSetY(mateSame, c.y); navSetZ(mateSame, c.z);
        tick = Math.ceil((tick + 1) / 16) * 16;
        bombPassTick();
        var pickedSameFloor = bomb.state === "dropped" && Math.abs(bomb.x - mateSame.baseX) < 5 && bomb.z === mateSame.z;

        // Если остался только mateDiffZ на другом этаже — пас не происходит
        bomb.state = "carried"; bomb.carrier = c; c._passTried = null;
        mateSame.baseX = moveSetX(mateSame, c.x + 900);
        tick += 16;
        bombPassTick();
        var skippedDiffZ = bomb.state === "carried";

        // 2. smokeFadeTick и onBlind не должны засорять heardSound / _soundBuf синтетикой "fade"/"call"
        var ct = bots.find(function(b){ return b.alive && b.team === "CT"; });
        var ctMate = bots.find(function(b){ return b.alive && b.team === "CT" && b !== ct; });
        ct.heardSound = null; ct._soundBuf = []; ct.lastIntel = null; ct._sawEnemy = false;
        ctMate.heardSound = null; ctMate._soundBuf = []; ctMate.lastIntel = null;
        smokes.length = 0;
        var t0 = bots.find(function(b){ return b.alive && b.team === "T"; });
        var fCands = pickSpots("t6afade", {x: ct.x, y: ct.y}, 8, {team: "CT", rMin: Math.ceil(NADE.smoke.radius) + 30, rMax: 320, minGap: 30, see: [{x: ct.x, y: ct.y}]});
        var fPt = fCands.find(function(q){ var d = DM.hypot(q.x - ct.x, q.y - ct.y); var qz = q.z != null ? q.z : visFloorAt(q.x, q.y, ct.z); return d > NADE.smoke.radius + 10 && d < 500 && hasLOS(ct.x, ct.y, q.x, q.y, ct.z, qz); }) || {x: ct.x + 150, y: ct.y, z: ct.z};
        var fDx = fPt.x - ct.x, fDy = fPt.y - ct.y, fLen = DM.hypot(fDx, fDy) || 1;
        lkpSet("CT", t0.id, fPt.x + fDx/fLen*120, fPt.y + fDy/fLen*120, "spotted", fPt.z != null ? fPt.z : ct.z);
        smokes.push({x: fPt.x, y: fPt.y, z: fPt.z != null ? fPt.z : ct.z, r: 70, team: "T", born: tick - 500, until: tick + 64});
        tick = Math.ceil((tick + 1) / 8) * 8;
        smokeFadeTick();
        var fadeNoSound = !(ct.heardSound && ct.heardSound.kind === "fade") && !(ct._soundBuf || []).some(function(s){ return s && s.kind === "fade"; });
        var fadeIntel = !!(ct.lastIntel && ct.lastIntel.src === "fade");

        moveSetX(ctMate, ct.x + 50); moveSetY(ctMate, ct.y); navSetZ(ctMate, ct.z);
        ctMate.heardSound = null; ctMate._soundBuf = []; ctMate.lastIntel = null;
        damageSetBlindUntil(ct, tick + 64);
        onBlind(ct, {x: ct.x + 300, y: ct.y, z: ct.z, tick: tick, src: "spotted"});
        var blindNoCallSound = !(ctMate.heardSound && ctMate.heardSound.kind === "call") && !(ctMate._soundBuf || []).some(function(s){ return s && s.kind === "call"; });
        var blindIntel = !!(ctMate.lastIntel && ctMate.lastIntel.src === "call");

        // 3. ThreatModel: threatPathSpots + knownPathSpots + freshThreatNear/recentThreatNear + luOpenToFoe
        var hasThreatPathSpots = typeof threatPathSpots === "function";
        lkpSet("T", ct.id, ct.x, ct.y, "spotted", ct.z);
        beliefBuild();
        var kp = knownPathSpots("T");
        var tp = hasThreatPathSpots ? threatPathSpots("T") : null;
        var ft = freshThreatNear("T", {x: ct.x, y: ct.y, z: ct.z});
        var luSrc = typeof luOpenToFoe === "function" ? luOpenToFoe.toString() : "";
        var lookThSrc = typeof freshThreatNear === "function" ? freshThreatNear.toString() : "";

        return JSON.stringify({
          pickedSameFloor, skippedDiffZ,
          fadeNoSound, fadeIntel,
          blindNoCallSound, blindIntel,
          hasThreatPathSpots,
          tpLen: tp ? tp.length : -1,
          kpEqTp: hasThreatPathSpots && JSON.stringify(kp) === JSON.stringify(tp),
          ft,
          usesThreatModelLook: /threatKnownEnemies/.test(lookThSrc),
          usesThreatModelLu: /threatKnownEnemies/.test(luSrc) || /threatZoneCount/.test(luSrc)
        });
      })()`);
      console.log(typeof out === "string" ? out : JSON.stringify(out));
    });

    assert.equal(res.pickedSameFloor, true, "bombPassTick должен выставлять bomb.z при пасе на одном этаже");
    assert.equal(res.skippedDiffZ, true, "bombPassTick не должен отдавать бомбу через разницу этажей");
    assert.equal(res.fadeNoSound, true, "smokeFadeTick не должен писать синтетический kind='fade' в физический слух");
    assert.equal(res.fadeIntel, true, "smokeFadeTick должен информировать через knowIntel");
    assert.equal(res.blindNoCallSound, true, "onBlind не должен писать синтетический kind='call' в физический слух");
    assert.equal(res.blindIntel, true, "onBlind должен информировать тиммейта через knowIntel");
    assert.equal(res.hasThreatPathSpots, true, "ThreatModel должен предоставлять threatPathSpots");
    assert.equal(res.kpEqTp, true, "knownPathSpots должен делегировать в threatPathSpots");
    assert.equal(res.ft, true, "freshThreatNear должен находить недавнюю угрозу");
    assert.equal(res.usesThreatModelLook, true, "look-threat должен использовать ThreatModel (threatKnownEnemies)");
    assert.equal(res.usesThreatModelLu, true, "luOpenToFoe должен учитывать ThreatModel");
  });

  await t.test("T6A.3 (RISK-03, 04, 05, 07, 08, 10): problem-watch, R7P stale, tuning/weapons, mkFp, PP shadowing, WARM_SNAP", async () => {
    const pwSrc = fs.readFileSync(path.join(ROOT, "engine/debug/problem-watch.js"), "utf8");
    assert.equal(/\bvar\s+paused\b/.test(pwSrc), false, "problem-watch.js не должен затенять глобальный paused");

    const tunSrc = fs.readFileSync(path.join(ROOT, "engine/core/tuning.js"), "utf8");
    assert.equal(/\bSPEED\s*=/.test(tunSrc), false, "tuning.js не должен перезаписывать SPEED из weapons-bots.js");

    const ppShadows = [];
    for (const fp of listFiles(path.join(ROOT, "engine"), /\.js$/)) {
      const rel = path.relative(ROOT, fp).replace(/\\/g, "/");
      if (rel === "engine/team/pro-positions.js") continue;
      const s = fs.readFileSync(fp, "utf8");
      if (/\bvar\s+PP\b/.test(s)) ppShadows.push(rel);
    }
    assert.deepEqual(ppShadows, [], "В engine не должно быть локального затенения var PP: " + ppShadows.join(", "));

    const frameJson = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild/gen/frame.json"), "utf8"));
    const frameText = JSON.stringify(frameJson);
    assert.equal(frameText.includes("WARM_SNAP"), false, "WARM_SNAP не должен попадать в rebuild/gen/frame.json");

    const res = withBuiltCore("mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        stepTick();

        // RISK-03: ожидание _waitPopUntil / _ppWaitUntil не должно создавать ложный stall
        PROB.s = {}; PROB.events = []; PROB.round = roundNum;
        var b0 = bots.find(function(b){ return b.alive && b.team === "T"; });
        setPost(b0, {x: b0.baseX + 500, y: b0.baseY, z: b0.z}, null, false, "test_hold");
        b0.atPost = false;
        b0._waitPopUntil = tick + (PROB_STALL_SEC + 2) * TICK_HZ;
        for(var ti = 0; ti < (PROB_STALL_SEC + 1) * TICK_HZ; ti++){
          tick++;
          probTick();
        }
        var stallOnWait = (PROB.events || []).some(function(e){ return e && e.kind === "stall" && e.bot === b0.id; });
        b0._waitPopUntil = 0;

        // RISK-04: мутация zoneGraph без ручного navGraphBump должна ловиться r7PathStale() на новом тике
        if(typeof r7PathUp === "function") r7PathUp();
        var gKey = Object.keys(zoneGraph).find(function(k){ return (zoneGraph[k] || []).length > 1; });
        var popped = zoneGraph[gKey].pop();
        tick++;
        var staleDetected = r7PathStale();
        zoneGraph[gKey].push(popped);
        var verBeforeCut = NAV_GRAPH_VER;
        navCutTall();
        var verBumped = NAV_GRAPH_VER > verBeforeCut;

        // RISK-07: mkFp должен отражать изменение HL.p и OPP
        var fp0 = mkFp();
        var oldHl = HL.p;
        HL.p = oldHl === 0.06 ? 0.12 : 0.06;
        var fp1 = mkFp();
        HL.p = oldHl;
        var oldOpp = OPP;
        OPP = { testKey: 123 };
        var fp2 = mkFp();
        OPP = oldOpp;

        // RISK-10: warmStart не кладёт snap внутрь WARM, warmEnd восстанавливает матч
        warmStart(2, Math.random);
        var warmHasSnap = ("snap" in WARM);
        var hasWarmSnapVar = !!WARM_SNAP && typeof WARM_SNAP === "object";
        var ended = warmEnd();

        return JSON.stringify({
          stallOnWait, staleDetected, verBumped,
          fpChangedHl: fp0 !== fp1, fpChangedOpp: fp0 !== fp2,
          warmHasSnap, hasWarmSnapVar, ended, speedVal: SPEED
        });
      })()`);
      console.log(typeof out === "string" ? out : JSON.stringify(out));
    });

    assert.equal(res.speedVal, 90);
    assert.equal(res.stallOnWait, false, "problem-watch не должен выдавать stall при активном _waitPopUntil");
    assert.equal(res.staleDetected, true, "r7PathStale должен отлавливать прямую мутацию zoneGraph без navGraphBump");
    assert.equal(res.verBumped, true, "navCutTall должен инкрементировать NAV_GRAPH_VER");
    assert.equal(res.fpChangedHl, true, "mkFp должен учитывать HL.p");
    assert.equal(res.fpChangedOpp, true, "mkFp должен учитывать OPP");
    assert.equal(res.warmHasSnap, false, "WARM не должен содержать поле snap");
    assert.equal(res.hasWarmSnapVar, true, "Снимок разминки должен храниться в отдельном WARM_SNAP");
    assert.equal(res.ended, true, "warmEnd должен успешно завершать разминку");
  });

  await t.test("T6A.4 (RISK-11, DEF-E08, LEG-02): безопасный strip_line_comments, синхронизация cast.rs и r7 shadow, 3D navOnlyZ и чистый typecheck", async () => {
    // 1. RISK-11: проверка strip_line_comments в src/mkpub.py на многострочном шаблонном литерале
    const pyCheck = cp.spawnSync(PY, ["-c", `
import sys; sys.path.insert(0, 'src')
import mkpub
sample = "var a = 1;\\n  // outer comment\\nvar s = \`line1\\n  // keep inside template\\nline2\`;\\n<style>\\n  // inside css\\n</style>\\n"
res = mkpub.strip_line_comments(sample)
assert "// outer comment" not in res, "outer comment must be stripped"
assert "// keep inside template" in res, "template literal comment must be preserved"
print("OK")
`], { cwd: ROOT, encoding: "utf8" });
    assert.equal(pyCheck.status, 0, pyCheck.stderr || pyCheck.stdout);
    assert.equal(pyCheck.stdout.trim(), "OK");

    // 2. DEF-E08: синхронизация cast.rs (13 SAT + surface)
    const castRs = fs.readFileSync(path.join(ROOT, "tools/r7/kernels/src/cast.rs"), "utf8");
    assert.ok(castRs.includes("surface: f64"), "cast.rs nade_trace должен принимать surface");
    assert.ok(castRs.includes("for ei in 0..3"), "cast.rs tri_planes должен строить 13-осевой SAT (рёбра x мировые оси)");

    // 3. LEG-02: 0 структурных ошибок typecheck --js в engine/
    const tc = cp.spawnSync("node", [path.join(ROOT, "tools/rebuild/typecheck.js"), "--js", "--list"], {
      cwd: ROOT, encoding: "utf8"
    });
    assert.equal(tc.status, 0, tc.stderr || tc.stdout);
    const engineFiles = new Set(listFiles(path.join(ROOT, "engine"), /\.(js|ts)$/).map((p) => path.basename(p)));
    const engineStructErrs = (tc.stdout + "\n" + tc.stderr).split(/\r?\n/).filter((l) => {
      const m = /^([^:]+):\d+\s+TS(1345|2322|2367|2403|2353|2739|2741|2362|2363|2554)\b/.exec(l);
      return m && engineFiles.has(m[1]);
    });
    assert.deepEqual(engineStructErrs, [], "Структурные TS-ошибки в engine/: " + engineStructErrs.join("; "));

    // 4. LEG-02 + DEF-E08 runtime: navOnlyZ с refZ на 2-этажной точке Mirage и r7Mode('shadow') без расхождений
    for (const mapName of ["mirage", "ancient"]) {
      const r = withBuiltCore(mapName, (EV, mName) => {
        const out = EV(`(function(){
          freshMatch(1);
          while(roundState === "freeze") stepTick();
          if(typeof r7Mode === "function") r7Mode("shadow");
          for(var i = 0; i < 200; i++) stepTick();
          var navZTest = null;
          if(${JSON.stringify(mName)} === "mirage"){
            // Ищем точку, где >= 2 этажа с перепадом > NAV_STEP_Z
            var multiPt = null;
            for(var x = 400; x <= 1400 && !multiPt; x += 25){
              for(var y = 600; y <= 1600 && !multiPt; y += 25){
                var ars = NAVAREAS.filter(function(a){ return !NAV_BLOCKED[a.id] && pointInPoly(x, y, a.points); });
                if(ars.length >= 2){
                  var zs = ars.map(function(a){ return a.z; });
                  if(Math.max.apply(null, zs) - Math.min.apply(null, zs) > NAV_STEP_Z){
                    multiPt = {x: x, y: y, lo: Math.min.apply(null, zs), hi: Math.max.apply(null, zs)};
                  }
                }
              }
            }
            if(multiPt){
              navZTest = {
                noRef: navOnlyZ(multiPt.x, multiPt.y),
                lowRef: navOnlyZ(multiPt.x, multiPt.y, multiPt.lo),
                highRef: navOnlyZ(multiPt.x, multiPt.y, multiPt.hi)
              };
            }
          }
          return JSON.stringify({
            bad: typeof R7 !== "undefined" ? R7.bad : 0,
            n: typeof R7 !== "undefined" ? R7.n : 0,
            navZTest
          });
        })()`);
        console.log(typeof out === "string" ? out : JSON.stringify(out));
      });
      assert.equal(r.bad, 0, `${mapName}: R7.bad должен быть 0 в shadow`);
      assert.ok(r.n > 0, `${mapName}: R7.n должен быть > 0 в shadow`);
      if (mapName === "mirage") {
        assert.ok(r.navZTest, "Должна найтись 2-этажная точка на Mirage");
        assert.equal(r.navZTest.noRef, null, "navOnlyZ без refZ на 2-этажной точке возвращает null");
        assert.ok(r.navZTest.lowRef != null && r.navZTest.highRef != null && r.navZTest.highRef - r.navZTest.lowRef > 18, "navOnlyZ с refZ должен различать нижний и верхний этажи");
      }
    }
  });

  await t.test("T6A.5 (LEG-03 + LEG-04): нулевой остаток unread_results (Р-7), 0 нарушений Р-1 и Р-3а, Р-16 против сеттеров", async () => {
    const unread = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild/unread_results.json"), "utf8"));
    assert.deepEqual(Object.keys(unread.known || {}), [], "unread_results.json (Р-7) должен быть пустым");

    const rulesKnown = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild/build_rules_known.json"), "utf8")).known || {};
    const r1 = Object.keys(rulesKnown).filter((k) => k.startsWith("Р-1 ·"));
    const r3a = Object.keys(rulesKnown).filter((k) => k.startsWith("Р-3а ·"));
    assert.deepEqual(r1, [], "Р-1 должен иметь 0 известных исключений: " + r1.join(", "));
    assert.deepEqual(r3a, [], "Р-3а должен иметь 0 известных исключений: " + r3a.join(", "));

    const br = cp.spawnSync("node", [path.join(ROOT, "tools/rebuild/build_rules.js")], { cwd: ROOT, encoding: "utf8" });
    assert.equal(br.status, 0, br.stdout + "\n" + br.stderr);

    const brSrc = fs.readFileSync(path.join(ROOT, "tools/rebuild/build_rules.js"), "utf8");
    assert.ok(brSrc.includes("reloadSetReloading") && brSrc.includes("reloadSetReloadUntil"), "Р-16 должен контролировать вызовы сеттеров перезарядки");
  });

  await t.test("T6A.6: интеграционный прогон Mirage и Ancient по 1200 тиков без исключений", async () => {
    for (const mapName of ["mirage", "ancient"]) {
      const r = withBuiltCore(mapName, (EV) => {
        const out = EV(`(function(){
          freshMatch(2);
          var fpStart = mkFp();
          for(var i = 0; i < 1200; i++) stepTick();
          var s = mkSnapshot();
          mkRestore(s);
          stepTick();
          return JSON.stringify({ tick: tick, fpSame: fpStart === mkFp(), roundNum: roundNum });
        })()`);
        console.log(typeof out === "string" ? out : JSON.stringify(out));
      });
      assert.ok(r.tick >= 1200);
      assert.equal(r.fpSame, true);
    }
  });
});
