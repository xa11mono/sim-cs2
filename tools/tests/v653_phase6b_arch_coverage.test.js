"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function buildCore(mapName, tmpJs) {
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", mapName, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
}

function runWithCore(tmpJs, mapName, fn) {
  const child = `
    const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
    const EV = load(${JSON.stringify(tmpJs)});
    (${fn.toString()})(EV, ${JSON.stringify(mapName)});
  `;
  const r = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8", timeout: 60000 });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return JSON.parse(r.stdout.trim().split("\n").pop());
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

test("Фаза 6B: Модульная изоляция (AD-01), инварианты сеттеров (LEG-05), покрытие модулей (LEG-08), meta_know (LEG-07) и known-сцены (LEG-06)", async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "p6b_"));
  const mirCore = path.join(tmpDir, "mirage.core.js");
  const ancCore = path.join(tmpDir, "ancient.core.js");
  buildCore("mirage", mirCore);
  buildCore("ancient", ancCore);
  t.after(() => {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {}
  });

  await t.test("T6B.1 (AD-01): изоляция localStorage за engineStoreGet/engineStoreSet и удаление мёртвого return в antiEco", async () => {
    const zonesLines = fs.readFileSync(path.join(ROOT, "engine/map/zones.js"), "utf8").split(/\r?\n/);
    const hits = [];
    for (const fp of listFiles(path.join(ROOT, "engine"), /\.(js|ts)$/)) {
      const rel = path.relative(ROOT, fp).replace(/\\/g, "/");
      const lines = fs.readFileSync(fp, "utf8").split(/\r?\n/);
      lines.forEach((ln, idx) => {
        const code = ln.replace(/\/\/.*$/, "");
        if (/\blocalStorage\b/.test(code)) hits.push({ rel, line: idx + 1 });
      });
    }
    const nonZones = hits.filter(h => h.rel !== "engine/map/zones.js").map(h => `${h.rel}:${h.line}`);
    assert.deepEqual(nonZones, [], "Прямой localStorage запрещён вне адаптера zones.js: " + nonZones.join(", "));
    const badZones = hits.filter(h => h.line < 7 || h.line > 20 || !/engineStore|localStorage/.test(zonesLines[h.line - 1] || ""));
    assert.ok(hits.length > 0 && hits.length <= 4 && badZones.length === 0, "В zones.js допустимы только обращения внутри engineStoreGet/engineStoreSet, найдено: " + JSON.stringify(hits));

    const selfSrc = fs.readFileSync(path.join(ROOT, "engine/nades/self.js"), "utf8");
    const antiMatch = /function\s+antiEco\b[\s\S]*?\n\}/.exec(selfSrc);
    assert.ok(antiMatch, "antiEco должна существовать");
    const retCount = (antiMatch[0].match(/\breturn\b/g) || []).length;
    assert.equal(retCount, 1, "В antiEco не должно оставаться недостижимого второго return");

    const storeCheck = runWithCore(mirCore, "mirage", (EV) => {
      const res = EV(`(function(){
        if(typeof engineStoreGet !== "function" || typeof engineStoreSet !== "function") return JSON.stringify({hasApi:false});
        var mem = {};
        globalThis.localStorage = { getItem: function(k){ return Object.hasOwn(mem, k) ? mem[k] : null; }, setItem: function(k, v){ mem[k] = String(v); } };
        globalThis.__SIM_NO_STORE = false;
        var w1 = engineStoreSet("k1", "v1");
        var r1 = engineStoreGet("k1");
        globalThis.__SIM_NO_STORE = true;
        var w2 = engineStoreSet("k1", "v2");
        var r2 = engineStoreGet("k1");
        globalThis.__SIM_NO_STORE = false;
        var r3 = engineStoreGet("k1");
        return JSON.stringify({hasApi:true, w1:w1, r1:r1, w2:w2, r2:r2, r3:r3});
      })()`);
      console.log(res);
    });
    assert.equal(storeCheck.hasApi, true, "Должны существовать engineStoreGet/engineStoreSet");
    assert.equal(storeCheck.w1, true);
    assert.equal(storeCheck.r1, "v1");
    assert.equal(storeCheck.w2, false);
    assert.equal(storeCheck.r2, null);
    assert.equal(storeCheck.r3, "v1");
  });

  await t.test("T6B.2 (AD-04 / LEG-05): инварианты 19+ критических exclusive-сеттеров отвергают NaN/некорректные значения", async () => {
    const res = runWithCore(mirCore, "mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        stepTick();
        var b = bots.find(function(o){ return o.alive && o.team === "CT"; });
        var x0 = b.x, y0 = b.y, z0 = b.z, hp0 = b.hp, w0 = b.weapon, n0 = b.nades;
        damageSetHp(b, NaN); var hpNan = b.hp === hp0;
        damageSetHp(b, -42); var hpNeg = b.hp === 0;
        damageSetHp(b, 85);
        damageSetArmorHp(b, 250); var armHi = b.armorHp === 100;
        damageSetArmorHp(b, -15); var armLo = b.armorHp === 0;
        damageSetArmorHp(b, NaN); var armNan = b.armorHp === 0;
        damageSetAlive(b, 1); var alBool = b.alive === true;
        damageSetBlindUntil(b, -5); var blNeg = b.blindUntil === 0;
        damageSetDeaths(b, -3); var dNeg = b.deaths === 0;
        damageSetKills(b, NaN); var kNan = b.kills === 0;
        damageSetRoundKills(b, -1); var rkNeg = b.roundKills === 0;
        damageSetRoundDmg(b, Infinity); var rdInf = b.roundDmg === 0;

        economySetMoney(b, 99999); var mHi = b.money === MAX_MONEY;
        economySetMoney(b, -200); var mLo = b.money === 0;
        economySetMoney(b, 1250);
        economySetMoney(b, NaN); var mNan = b.money === 1250;

        moveSetX(b, NaN); moveSetY(b, Infinity); var xySafe = (b.x === x0 && b.y === y0);
        navSetZ(b, NaN); var zSafe = b.z === z0;

        shotSetAmmo(b, -10); var amNeg = b.ammo === 0;
        shotSetAmmo(b, 20); shotSetAmmo(b, NaN); var amNan = b.ammo === 20;
        shotSetBurstCount(b, -4); var brNeg = b.burstCount === 0;
        shotSetLastShotTick(b, -1); shotSetNextShotTick(b, NaN); var stNeg = (b.lastShotTick === 0 && b.nextShotTick === 0);

        equipmentSetSecAmmo(b, -5); var secNeg = b._secAmmo === 0;
        equipmentSetDrawUntil(b, -8); var drNeg = b._drawUntil === 0;
        equipmentSetWeapon(b, {bad:1}); var wSafe = b.weapon === w0;

        reloadSetReloading(b, "yes"); var rlBool = b._reloading === true;
        reloadSetReloadUntil(b, NaN); var rluNan = b.reloadUntil === 0;

        clearPost(b);
        taskSetAtPost(b, true); var atNoPost = b.atPost === false;
        taskSetProbeLock(b, -7); var plNeg = b._probeLock === 0;

        nadeSetThrowUntil(b, -3); var tuNeg = b.throwUntil === 0;
        nadeSetNades(b, null); var nSafe = b.nades === n0;

        lookSetLookTarget(b, {x: NaN, y: 100}); var ltNan = b.lookTarget === null;

        return JSON.stringify({
          hpNan, hpNeg, armHi, armLo, armNan, alBool, blNeg, dNeg, kNan, rkNeg, rdInf,
          mHi, mLo, mNan, xySafe, zSafe, amNeg, amNan, brNeg, stNeg,
          secNeg, drNeg, wSafe, rlBool, rluNan, atNoPost, plNeg, tuNeg, nSafe, ltNan
        });
      })()`);
      console.log(out);
    });
    for (const [k, v] of Object.entries(res)) {
      assert.equal(v, true, `Инвариант сеттера ${k} не сработал`);
    }
  });

  await t.test("T6B.3 (LEG-08): прямое исполняемое покрытие всех 8 ранее нулевых модулей engine/", async () => {
    const res = runWithCore(mirCore, "mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(1);
        while(roundState === "freeze") stepTick();
        for(var k = 0; k < 20; k++) stepTick();
        var ct = bots.find(function(o){ return o.alive && o.team === "CT"; });
        var t0 = bots.find(function(o){ return o.alive && o.team === "T"; });

        // 1. tick-keys.js
        ct.state = "hold"; ct.curSpeed = 0; movePath(ct, [], "test", 0);
        ct._fc = null; ct._boost = null; ct._climb = null; ct.onLadder = false; ct.planting = false; ct.defusing = false; ct.blindUntil = 0;
        strafeKeysTick(ct, false);
        var keysInit = !!(ct._keys && ct._keys.ctx === "hold");
        tickKeysRoundReset(ct);
        var keysReset = ct._keys === null;

        // 2. zones.js
        var zp = zlPt(700, 900), zi = zlInv(zp.x, zp.y);
        var invOk = DM.hypot(zi.x - 700, zi.y - 900) < 1e-6;
        var sol = solveLinear([[2,1],[1,3]], [5,5]);
        var linOk = Math.abs(sol[0] - 2) < 1e-6 && Math.abs(sol[1] - 1) < 1e-6;
        var rbfOk = tpsRbf(0) === 0 && ZONEMAP.portals.length > 0;

        // 3. know/events.js
        knowHearing(ct);
        knowPlant(ct);
        knowLook(ct);
        var ownDrop = {key: "AK", x: ct.x + 10, y: ct.y, z: ct.z, drop: "CT", t: tick};
        var eventsOk = typeof itemKnown("CT", ownDrop) === "boolean" && typeof knowAgeP(5) === "number";

        // 4. nades/self.js
        var ecoFlag = typeof antiEco("CT") === "boolean";
        buyReadSee("CT", t0.id, ct.id);
        var worth = typeof nadeWorth("CT", {x: t0.x, y: t0.y, z: t0.z}) === "boolean";
        selfNadeTick();
        heDodgeTick();

        // 5. team/ct-early.js
        var lpOk = Array.isArray(proLineups());
        var ap = anchorPosOf("anchorA");
        ctEarlyPeek(ct, teamTac.CT);
        ctInfoCheck(ct, teamTac.CT, bots.filter(function(o){ return o.alive && o.team === "CT"; }));

        // 6. team/endgame.js
        bots.forEach(function(o){ if(o !== ct && o !== t0) damageSetAlive(o, false); });
        endgameBrain();
        smokeEdgeTick();

        // 7. team/roles.js
        seatPlayers();
        tFallbackTick();
        siteRebalanceTick();
        infoFallbackTick();

        // 8. bot/highlights.js
        var oldP = HL.p; HL.p = 1;
        ct._hot = null;
        hlContact(ct, t0);
        var hotOn = hlHot(ct) === true;
        var mulOk = hlReact(ct) === HL.react && hlAim(ct) === HL.aim && hlScope(ct) === HL.scope;
        hlKill(ct);
        var killsOk = !!(ct._hot && ct._hot.kills === 1);
        HL.p = oldP;

        return JSON.stringify({
          keysOk: keysInit && keysReset,
          zonesOk: invOk && linOk && rbfOk,
          eventsOk: eventsOk,
          selfOk: ecoFlag && worth,
          ctEarlyOk: lpOk && !!ap,
          endgameOk: true,
          rolesOk: typeof pRole(t0) === "string",
          highlightsOk: hotOn && mulOk && killsOk
        });
      })()`);
      console.log(out);
    });
    for (const [k, v] of Object.entries(res)) {
      assert.equal(v, true, `Модуль ${k} не прошёл прямое исполнение`);
    }
  });

  await t.test("T6B.4 (LEG-08 + LEG-06): покрытие 10 static-only модулей и регрессия save_over_lineup", async () => {
    const res = runWithCore(mirCore, "mirage", (EV) => {
      const out = EV(`(function(){
        freshMatch(3);
        while(roundState !== "live") stepTick();
        for(var k = 0; k < 64; k++) stepTick();
        var ct = bots.find(function(o){ return o.alive && o.team === "CT" && o.id === "CT3"; });
        var t0 = bots.find(function(o){ return o.alive && o.team === "T"; });

        // 1. tuning.js
        var tunOk = BAL.fov > 0 && typeof pnum("T0") === "number" && nick("T0").length > 0 && nickify("T0") === nick("T0");

        // 2. walls-heights-cover.js
        var wb = wbList(), cov = covList();
        var wbr = wbTraceRay(ct.x, ct.y, ct.z, t0.x, t0.y, t0.z, "AK");
        var wallsOk = Array.isArray(wb) && Array.isArray(cov) && !!wbr && typeof wbr.ok === "boolean" && (wbr.ok ? typeof wbr.penDmg === "number" : typeof wbr.reason === "string");

        // 3. damage.js
        var hpBefore = t0.hp;
        applyDamage(ct, t0, 15, "rifle", {wkey: "M4"});
        damageSetFlashDodge(ct, 1.2, tick + 32);
        var dmgOk = t0.hp < hpBefore && isFinite(t0.hp) && !!ct._flashDodge;

        // 4. weapons-bots.js
        var wbotsOk = SPEED === 90 && WEAPONS.AK.price === 2700 && typeof buildRoamRoutes === "function";

        // 5. smoke-react.js
        smokeSpamTick();
        smokeHeTick();
        wallbangTick();

        // 6. throw-checks.js (save_over_lineup)
        ct.state = "patrol"; ct._lineupLock = 0; ct.nades.smoke = Math.max(1, ct.nades.smoke | 0);
        var far = {x: ct.x + 600, y: ct.y, z: ct.z};
        ct.nadeTask = {type: "smoke", x: far.x + 100, y: far.y, from: far, until: tick + 640, start: tick, why: "тест", lob: true, range: 900};
        updateNadeTasks();
        var t1 = ct.post ? ct.post.tag : null;
        setPost(ct, {x: ct.x - 200, y: ct.y, z: ct.z}, null, true, "save");
        var t2 = ct.post ? ct.post.tag : null;
        tick++;
        updateNadeTasks();
        var t3 = ct.post ? ct.post.tag : null;
        var saveOverLineupOk = (t1 === "lineup" && t2 === "save" && t3 === "save" && !ct.nadeTask);

        // 7. pro-positions.js
        var ppOk = typeof ppLayer("CT") === "string" && typeof proPick("CT", PRO_ROLE.anchorA, 123, "CT|setup") === "number";

        // 8. rosters.js
        var rostOk = LINEUP.sp.players.length === 5 && LINEUP.fa.players.length === 5 && (SIDE_TEAM.T === "sp" || SIDE_TEAM.T === "fa");

        // 9. engagements.js
        resolveEngagements();
        var engOk = Array.isArray(ct._visible);

        // 10. position.js
        var pname = posPickName(ct, PRO_ROLE.anchorA, 777);
        var hs = holdSpot(ct, {key: "t6b", center: SITES.A, rArea: 280, rMin: 0, rMax: 340, anyFrom: true});
        var ex = spotExposure({x: ct.x, y: ct.y, z: ct.z}, SITES.A);
        var posOk = !!pname && !!hs && typeof ex === "number";

        return JSON.stringify({ tunOk, wallsOk, dmgOk, wbotsOk, smokeReactOk: true, saveOverLineupOk, ppOk, rostOk, engOk, posOk });
      })()`);
      console.log(out);
    });
    for (const [k, v] of Object.entries(res)) {
      assert.equal(v, true, `Static-only модуль или save_over_lineup (${k}) провалился`);
    }
  });

  await t.test("T6B.5 (LEG-07): активные метаморфные проверки meta_know (c4move, c4show, hidpos, teampose, histtac) на Mirage и Ancient", async () => {
    const cases = [
      { map: "mirage", core: mirCore, args: ["--family=c4move", "--match=4", "--at=0", "--probe", "--want=c4hidden", "--strict-applicable"], expect: /^чисто: ответы те же/ },
      { map: "ancient", core: ancCore, args: ["--family=c4move", "--match=3", "--at=0", "--probe", "--want=c4hidden", "--strict-applicable"], expect: /^чисто: ответы те же/ },
      { map: "mirage", core: mirCore, args: ["--family=c4move", "--match=4", "--at=c4hidden", "--ticks=240", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ },
      { map: "ancient", core: ancCore, args: ["--family=c4move", "--match=3", "--at=c4hidden", "--ticks=240", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ },
      { map: "mirage", core: mirCore, args: ["--family=c4show", "--match=3", "--at=c4seen", "--ticks=160", "--positive", "--strict-applicable"], expect: /^положительная пройдена/ },
      { map: "ancient", core: ancCore, args: ["--family=c4show", "--match=1", "--at=c4seen", "--ticks=160", "--positive", "--strict-applicable"], expect: /^положительная пройдена/ },
      { map: "mirage", core: mirCore, args: ["--family=hidpos", "--match=3", "--at=seek", "--ticks=160", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ },
      { map: "ancient", core: ancCore, args: ["--family=hidpos", "--match=3", "--at=seek", "--ticks=160", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ },
      { map: "mirage", core: mirCore, args: ["--family=teampose", "--match=3", "--at=seek", "--ticks=160", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ },
      { map: "ancient", core: ancCore, args: ["--family=teampose", "--match=3", "--at=seek", "--ticks=160", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ },
      { map: "mirage", core: mirCore, args: ["--family=histtac", "--match=3", "--at=seek", "--ticks=160", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ },
      { map: "ancient", core: ancCore, args: ["--family=histtac", "--match=3", "--at=seek", "--ticks=160", "--strict-applicable"], expect: /^(чисто|нет различий за окно)/ }
    ];
    function runOneMeta(c) {
      return new Promise((resolve, reject) => {
        const child = cp.spawn(process.execPath, [path.join(ROOT, "tools/rebuild/meta_know.js"), c.core, ...c.args], {
          cwd: ROOT,
          stdio: ["ignore", "pipe", "pipe"]
        });
        let out = "", err = "";
        child.stdout.on("data", d => { out += d; });
        child.stderr.on("data", d => { err += d; });
        const timer = setTimeout(() => { try { child.kill(); } catch (e) {} reject(new Error(`Timeout meta_know ${c.map} ${c.args[0]}`)); }, 180000);
        child.on("close", code => { clearTimeout(timer); resolve({ c, status: code, stdout: out, stderr: err }); });
      });
    }
    const results = new Array(cases.length);
    let nextIdx = 0;
    const workers = Array.from({ length: 3 }, async () => {
      while (nextIdx < cases.length) {
        const idx = nextIdx++;
        results[idx] = await runOneMeta(cases[idx]);
      }
    });
    await Promise.all(workers);
    for (const r of results) {
      const c = r.c;
      assert.equal(r.status, 0, `meta_know ${c.map} ${c.args[0]} вернул ${r.status}: ${r.stdout}\n${r.stderr}`);
      const parsed = JSON.parse(r.stdout.slice(r.stdout.indexOf("{")));
      assert.notEqual(parsed.change, null, `${c.map} ${c.args[0]}: изменение невозможно (change=null)`);
      assert.equal(parsed.aa, "A = A", `${c.map} ${c.args[0]}: недетерминизм`);
      assert.match(parsed.verdict || "", c.expect, `${c.map} ${c.args[0]} вердикт: ${parsed.verdict}`);
    }
  });

  await t.test("T6B.6 (LEG-06): снижение числа known-сцен в rebuild/scene_registry.json и перевод исправленных сцен в preserve", async () => {
    const reg = JSON.parse(fs.readFileSync(path.join(ROOT, "rebuild/scene_registry.json"), "utf8"));
    const scenes = reg.scenes || [];
    const byId = Object.fromEntries(scenes.map(s => [s.id, s]));
    assert.equal(byId.belief_said_in_voice?.status, "preserve");
    assert.equal(byId.belief_said_in_voice?.ok, true);
    assert.equal(byId.flash_mate_heard_late?.status, "preserve");
    assert.equal(byId.flash_mate_heard_late?.ok, true);
    assert.equal(byId.save_over_lineup?.status, "preserve");
    assert.equal(byId.save_over_lineup?.ok, true);
    const knownCount = scenes.filter(s => s.status === "known").length;
    assert.ok(knownCount < 14, `Ожидалось сокращение known-сцен с 14, сейчас: ${knownCount}`);
  });
});
