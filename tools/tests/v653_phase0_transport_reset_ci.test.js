"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const vm = require("node:vm");
const { load } = require("../node/core_run.js");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function buildTmpCore(map, suffix) {
  const tmpJs = path.join(os.tmpdir(), `core_p0_${map}_${suffix}_${process.pid}_${Date.now()}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", map, tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  return tmpJs;
}

test("T0.1 + T0.2 + T0.4: Worker SHOW_Q, bomb.carrier/hot и DEFAULT_TAC_TEMPO", () => {
  const tmpJs = buildTmpCore("mirage", "worker");
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      const res = EV(\`(function(){
        freshMatch(3);
        while(roundState === "freeze") stepTick();
        stepTick();

        // T0.1: SHOW_Q не обнуляется до mkPack при frameTakePack
        frameResetDelta();
        var full = mkUnpack(frameTakePack(true));
        frameApply(full, true);

        soundEv("sndStep", 500, 500);
        showEv("banner", "TEST_PHASE0", null, 500);
        var qLenBefore = SHOW_Q.length;
        var delta1 = mkUnpack(frameTakePack(false));
        var qLenAfter = SHOW_Q.length;

        // T0.2: delta без изменения bomb сохраняет строгое bomb.carrier === bot
        var cBefore = bomb && bomb.carrier ? bomb.carrier.id : null;
        if(!bomb || !bomb.carrier){
          var tBot = bots.find(function(b){ return b.team === "T" && b.alive; });
          bomb.state = "carried"; bomb.carrier = tBot; cBefore = tBot.id;
        }
        var dNoBomb1 = mkUnpack(frameTakePack(false));
        frameApply(dNoBomb1, true);
        bots[0].x += 5;
        var dNoBomb2 = mkUnpack(frameTakePack(false));
        frameApply(dNoBomb2, true);
        var carrierStrict = !!(bomb && bomb.carrier && bots.indexOf(bomb.carrier) >= 0);

        var ftSrc = frameTakePack.toString();
        var hotDecl = (ftSrc.split("var hot =")[1] || "").split(";")[0];
        var hasHotBomb = hotDecl.includes("bomb:") || hotDecl.includes("bomb :");
        var hasHotNadesInAir = hotDecl.includes("nadesInAir:") || hotDecl.includes("nadesInAir :");
        var hasTypoNades = hotDecl.includes("nades:") || hotDecl.includes("nades :");

        // T0.4: DEFAULT_TAC_TEMPO (fast/mid/late для всех 5 типов раунда)
        var tempoChecks = {};
        ["pistol","eco","force","half","full"].forEach(function(k){
          var t = DEFAULT_TAC_TEMPO[k] || {};
          var sum = (t.fast || 0) + (t.mid || 0) + (t.late || 0);
          tempoChecks[k] = {
            fast: t.fast, mid: t.mid, late: t.late,
            ok: Number.isFinite(t.fast) && Number.isFinite(t.mid) && Number.isFinite(t.late) && t.fast > 0 && t.mid > 0 && t.late > 0 && Math.abs(sum - 1) <= 0.02
          };
        });

        return JSON.stringify({
          qLenBefore: qLenBefore,
          qLenAfter: qLenAfter,
          unpackedQ: Array.isArray(delta1.SHOW_Q) ? delta1.SHOW_Q.length : -1,
          cBefore: cBefore,
          carrierStrict: carrierStrict,
          hasHotBomb: hasHotBomb,
          hasHotNadesInAir: hasHotNadesInAir,
          hasTypoNades: hasTypoNades,
          tempoChecks: tempoChecks
        });
      })()\`);
      process.stdout.write(res);
    `;
    const run = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const out = JSON.parse(run.stdout);

    assert.ok(out.qLenBefore >= 2, "SHOW_Q должен содержать тестовые события до frameTakePack");
    assert.equal(out.qLenAfter, 0, "SHOW_Q должен очищаться после упаковки");
    assert.ok(out.unpackedQ >= 2, `SHOW_Q внутри delta-пакета не должен обнуляться до mkPack (получено ${out.unpackedQ})`);

    assert.equal(out.carrierStrict, true, "bomb.carrier обязан быть строгой ссылкой === на элемент bots после delta-кадра");
    assert.equal(out.hasHotBomb, true, "hot в frameTakePack должен содержать bomb");
    assert.equal(out.hasHotNadesInAir, true, "hot в frameTakePack должен содержать nadesInAir");
    assert.equal(out.hasTypoNades, false, "hot не должен содержать несуществующую переменную nades");

    for (const [k, v] of Object.entries(out.tempoChecks)) {
      assert.equal(v.ok, true, `DEFAULT_TAC_TEMPO.${k} некорректен: ${JSON.stringify(v)}`);
    }
  } finally {
    fs.rmSync(tmpJs, { force: true });
  }
});

test("T0.3 (DEF-B03): sndBody не тратит квоту SND_CAP.other на неизвестные ключи и бьёт только по CS2-базе", () => {
  const appSrc = fs.readFileSync(path.join(ROOT, "view/app.js"), "utf8");
  const sounds = JSON.parse(fs.readFileSync(path.join(ROOT, "data/sounds/sounds.json"), "utf8"));
  const m = appSrc.match(/function sndBody\([^)]*\)\{[\s\S]*?\n\}/);
  assert.ok(m, "функция sndBody не найдена в view/app.js");

  let gainCalls = 0, playCalls = 0;
  const ctx = {
    SND_R: { step: 200 },
    SND: { far: 0.1 },
    sndGain: () => { gainCalls++; return 0.5; },
    sndRec: (base) => {
      const matchKey = Object.keys(sounds).find(k => k === base || k.startsWith(base + "_"));
      assert.ok(matchKey, `ключ ${base} отсутствует в data/sounds/sounds.json`);
      return matchKey;
    },
    sndPlay: () => { playCalls++; }
  };
  vm.runInNewContext(m[0], ctx);

  ctx.sndBody("draw", 100, 100);
  ctx.sndBody("jump", 100, 100);
  ctx.sndBody("reload", 100, 100);
  assert.equal(gainCalls, 0, `неизвестные ключи не должны вызывать sndGain и тратить SND_CAP.other (было ${gainCalls})`);
  assert.equal(playCalls, 0);

  for (const valid of ["land", "burn", "kevlar", "body", "hshelm", "hs"]) {
    ctx.sndBody(valid, 100, 100);
  }
  assert.equal(gainCalls, 6);
  assert.equal(playCalls, 6);
});

test("T0.5 (DEF-E06): resetRound полностью сбрасывает транзиентные поля ботов и глобалы в R2 (Mirage и Ancient)", () => {
  for (const map of ["mirage", "ancient"]) {
    const tmpJs = buildTmpCore(map, "reset");
    try {
      const child = `
        const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
        const EV = load(${JSON.stringify(tmpJs)});
        const res = EV(\`(function(){
          freshMatch(3);
          while(roundNum < 2 && tick < 25000) stepTick();
          if(roundNum < 2) return JSON.stringify({error: "не дошёл до R2"});
          var dirty = [];
          var zeroFields = ["_stepDist","_hurtT","_hurtDone","_shotAtT","_heat","_ffFrac","_lookLvl","_reangleNext","_roamSoundLockUntil","_waitPopUntil","_ppWaitUntil","_avoidPeekUntil","_probeLock","_tradeUntil","reloadUntil","_defuseCont","_smokeWait","_nadeUseT","_dumpCd","_selfFlashCd","_retreatNade","_dumpVoice"];
          var nullFields = ["_badClimbs","_stepP","_tgt","_contact","_hurtFrom","_shotAtBy","_shoulderShot","_hand","_sl","_lvc","_land","_jumpPrep","_keys","_progPath","_np","_fire","_hitIn","_hitOut","_tradeLock","_fillLock","_tap","_detour","_coverDir","_spam","_pie","_chk","_gl","_amb","pfacing"];
          var falseFields = ["_aimTrk","_aimFix"];
          bots.forEach(function(b){
            zeroFields.forEach(function(f){ if((b[f] || 0) !== 0) dirty.push(b.id + "." + f + "=" + JSON.stringify(b[f])); });
            if((b._defuseHeard ?? -9999) !== -9999) dirty.push(b.id + "._defuseHeard=" + b._defuseHeard);
            nullFields.forEach(function(f){ if(b[f] != null) dirty.push(b.id + "." + f); });
            falseFields.forEach(function(f){ if(!!b[f]) dirty.push(b.id + "." + f + "=true"); });
            if(b.know && b.know.planted) dirty.push(b.id + ".know.planted");
            if(b.voice && b.voice.plantSaid) dirty.push(b.id + ".voice.plantSaid");
          });
          var natSoundPings = soundPings.length;
          var natBeepNext = typeof BEEP_NEXT !== "undefined" ? BEEP_NEXT : null;
          var natAwpCt = awpSmokeCd && awpSmokeCd.CT;
          var natAwpT = awpSmokeCd && awpSmokeCd.T;
          var natFlashAskN = typeof FLASH_ASK_N !== "undefined" && FLASH_ASK_N && typeof FLASH_ASK_N === "object" ? Object.keys(FLASH_ASK_N).length : (FLASH_ASK_N || 0);
          // Принудительная затравка перед resetRound() — не зависит от тайминга окончания R1
          soundPings.push({x: 100, y: 100, born: 1e12});
          if(typeof BEEP_NEXT !== "undefined") BEEP_NEXT = 9999;
          awpSmokeCd.CT = 777; awpSmokeCd.T = 888;
          if(typeof FLASH_ASK_N !== "undefined" && FLASH_ASK_N) FLASH_ASK_N["seed:chk"] = 1;
          bots[0]._stepDist = 42; bots[0]._shotAtT = 555;
          resetRound();
          if((bots[0]._stepDist || 0) !== 0) dirty.push("postSeed._stepDist=" + bots[0]._stepDist);
          if((bots[0]._shotAtT || 0) !== 0) dirty.push("postSeed._shotAtT=" + bots[0]._shotAtT);
          return JSON.stringify({
            map: ${JSON.stringify(map)},
            roundNum: roundNum,
            soundPings: Math.max(natSoundPings, soundPings.length),
            beepNext: Math.max(natBeepNext || 0, typeof BEEP_NEXT !== "undefined" ? BEEP_NEXT : 0),
            awpCdCT: Math.max(natAwpCt || 0, awpSmokeCd && awpSmokeCd.CT || 0),
            awpCdT: Math.max(natAwpT || 0, awpSmokeCd && awpSmokeCd.T || 0),
            flashAskN: Math.max(natFlashAskN, typeof FLASH_ASK_N !== "undefined" && FLASH_ASK_N && typeof FLASH_ASK_N === "object" ? Object.keys(FLASH_ASK_N).length : (FLASH_ASK_N || 0)),
            dirtyCount: dirty.length,
            dirtySample: dirty.slice(0, 25)
          });
        })()\`);
        process.stdout.write(res);
      `;
      const run = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
      assert.equal(run.status, 0, run.stderr || run.stdout);
      const out = JSON.parse(run.stdout);
      assert.equal(out.error, undefined, out.error);
      assert.equal(out.soundPings, 0, `${map}: soundPings должен очищаться в resetRound (было ${out.soundPings})`);
      assert.equal(out.beepNext, 0, `${map}: BEEP_NEXT должен сбрасываться в resetRound`);
      assert.equal(out.awpCdCT, 0, `${map}: awpSmokeCd.CT должен сбрасываться`);
      assert.equal(out.awpCdT, 0, `${map}: awpSmokeCd.T должен сбрасываться`);
      assert.equal(out.flashAskN, 0, `${map}: FLASH_ASK_N должен сбрасываться`);
      assert.equal(out.dirtyCount, 0, `${map}: в R2 остались незачищенные поля ботов: ${out.dirtySample.join(", ")}`);
    } finally {
      fs.rmSync(tmpJs, { force: true });
    }
  }
});

test("T0.6 (DEF-E09 + DEF-E05): typecheck --js, frame_contract --check без мутаций, state_classes 0 неразмеченных, meta_know EXIT!=0 на утечке, simEvIn wallbangBullet", () => {
  // 1. typecheck --js больше не прячет предупреждения на Windows
  const tc = cp.spawnSync(process.execPath, ["tools/rebuild/typecheck.js", "--js"], { cwd: ROOT, encoding: "utf8" });
  const mWarn = (tc.stdout || "").match(/предупреждений\s+(\d+)/);
  assert.ok(mWarn && Number(mWarn[1]) > 0, `typecheck --js должен находить реальные предупреждения, получено: ${tc.stdout}`);

  // 2. frame_contract --check не перезаписывает rebuild/gen/*
  const genFiles = ["rebuild/gen/frame.json", "rebuild/gen/ui.json", "rebuild/gen/ui_registry.md"].map(p => path.join(ROOT, p));
  const mtimeBefore = genFiles.map(f => fs.statSync(f).mtimeMs);
  const fc = cp.spawnSync(process.execPath, ["tools/rebuild/frame_contract.js", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(fc.status, 0, fc.stderr || fc.stdout);
  const mtimeAfter = genFiles.map(f => fs.statSync(f).mtimeMs);
  assert.deepEqual(mtimeAfter, mtimeBefore, "frame_contract.js --check не должен перезаписывать файлы rebuild/gen/*");

  // 3. state_classes.json содержит 0 "не размечено"
  const gm = cp.spawnSync(process.execPath, ["tools/rebuild/gen_maps.js", "--check"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(gm.status, 0, gm.stderr || gm.stdout);
  assert.match(gm.stdout, /не размечено 0\b/, `ожидается 'не размечено 0', получено: ${gm.stdout}`);

  // 4. meta_know.js падает с ненулевым кодом при утечке (мутация-проба во временном core)
  const tmpJs = buildTmpCore("mirage", "leakprobe");
  try {
    const srcRaw = fs.readFileSync(tmpJs, "utf8");
    const inj = ";(function(){ var orig = duelEval; duelEval = function(b){ if(b && b._fc && b._fc.e && b._fc.e.hp < 50) return {leak: 99}; return orig.apply(this, arguments); }; })();\ncoreLoadEnd();";
    assert.ok(srcRaw.includes("coreLoadEnd();"), "coreLoadEnd() должен присутствовать в tmpJs для инъекции внутрь замыкания");
    fs.writeFileSync(tmpJs, srcRaw.replace("coreLoadEnd();", inj));
    const mk = cp.spawnSync(process.execPath, ["tools/rebuild/meta_know.js", tmpJs, "--family=hp", "--probe", "--want=fclost", "--at=2000", "--observer=CT"], { cwd: ROOT, encoding: "utf8" });
    assert.ok(mk.stdout.includes("УТЕЧКА"), `проба утечки обязана явно обнаружить УТЕЧКУ: stdout=${mk.stdout} stderr=${mk.stderr}`);
    assert.notEqual(mk.status, 0, "meta_know.js обязан завершаться с ненулевым кодом при вердикте УТЕЧКА");
  } finally {
    fs.rmSync(tmpJs, { force: true });
  }

  // 5. wallbangBullet и blindBullet эмитят simEvOn (фикс wbShots=0)
  const tmpWb = buildTmpCore("mirage", "wbEv");
  try {
    const child = `
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpWb)});
      const res = EV(\`(function(){
        freshMatch(3);
        while(roundState === "freeze") stepTick();
        stepTick();
        var wbN = 0, blN = 0;
        simEvOn("wallbangBullet", function(ph){ if(ph === "in") wbN++; });
        simEvOn("blindBullet", function(ph){ if(ph === "in") blN++; });
        var b = bots.find(function(o){ return o.alive && o.team === "CT"; });
        b.weapon = WEAPONS.AK; b.ammo = 20;
        wallbangBullet(b, {x: b.x + 200, y: b.y, z: b.z}, {ok: true, mat: "wood", mult: 0.7, exit: {x: b.x + 80, y: b.y, z: b.z}});
        blindBullet(b, {x: b.x + 200, y: b.y, z: b.z});
        return JSON.stringify({wbN: wbN, blN: blN});
      })()\`);
      process.stdout.write(res);
    `;
    const run = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(run.status, 0, run.stderr || run.stdout);
    const out = JSON.parse(run.stdout);
    assert.equal(out.wbN, 1, "wallbangBullet обязан эмитить simEvIn");
    assert.equal(out.blN, 1, "blindBullet обязан эмитить simEvIn");
  } finally {
    fs.rmSync(tmpWb, { force: true });
  }
});
