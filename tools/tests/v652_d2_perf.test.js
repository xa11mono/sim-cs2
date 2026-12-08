"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const cp = require("node:child_process");
const vm = require("node:vm");

const ROOT = path.resolve(__dirname, "..", "..");
const PY = process.platform === "win32" ? "python" : "python3";

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function httpGet(urlStr, headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.get(urlStr, { headers }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({
        status: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks)
      }));
    });
    req.on("error", reject);
  });
}

test("D2 H-3 / Pathing / BombCache / NAV_GRAPH_VER / d3WorkerPose", () => {
  // 1. Тест функций ядра на собранном core
  const tmpJs = path.join(os.tmpdir(), `core_d2_${process.pid}.js`);
  const built = cp.spawnSync(PY, [path.join(ROOT, "tools/node/core_build.py"), "--map", "mirage", tmpJs], {
    cwd: ROOT,
    encoding: "utf8"
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  try {
    const child = `
      const fs = require("node:fs");
      const vm = require("node:vm");
      const { load } = require(${JSON.stringify(path.join(ROOT, "tools/node/core_run.js"))});
      const EV = load(${JSON.stringify(tmpJs)});
      const out = EV(\`(function(){
        freshMatch(3);
        while(roundState === "freeze") stepTick();
        stepTick();

        // A. frameTakePack delta-протокол + FRAME_BOT_FIELDS + bomb.carrier identity + resync
        frameResetDelta();
        var p1 = frameTakePack(false);
        var u1 = mkUnpack(p1);
        stepTick();
        var p2 = frameTakePack(false);
        var u2 = mkUnpack(p2);
        var p3 = frameTakePack(true);
        var u3 = mkUnpack(p3);

        // Проверка проекции полей бота: неслужебные поля ИИ не тащатся в кадр
        var bot0 = u1.bots[0];
        var forbidden = ["_progPath", "_lkC", "_kwl", "_lpfa", "_tgt"];
        var leaked = forbidden.filter(function(f){ return f in bot0; });

        // Применяем p1 и p2 в чистой копии через frameApply
        frameApply(mkUnpack(p1), true);
        frameApply(mkUnpack(p2), true);
        var carrierLinked = !!(bomb && bomb.carrier && bots.indexOf(bomb.carrier) >= 0);

        // B. NAV_GRAPH_VER и O(1) r7PathStale()
        r7PathUp();
        var staleBefore = r7PathStale();
        navGraphBump();
        var staleAfter = r7PathStale();
        r7PathUp();
        var staleRestored = r7PathStale();

        // C. BOMB_PATH_C кэш для точки знания CT (!own)
        var fakeSrc = {x: SITES.A.x, y: SITES.A.y, z: 0};
        var l1 = bombPathLen(SITES.A.x + 120, SITES.A.y + 80, fakeSrc);
        var keys1 = Object.keys(BOMB_PATH_C.m).length;
        var l2 = bombPathLen(SITES.A.x + 120, SITES.A.y + 80, fakeSrc);
        var keys2 = Object.keys(BOMB_PATH_C.m).length;
        var fakeSrcMoved = {x: SITES.B.x, y: SITES.B.y, z: 0};
        bombPathLen(SITES.B.x + 100, SITES.B.y + 60, fakeSrcMoved);
        var resetOnMove = Object.keys(BOMB_PATH_C.m).length === 1;

        // D. luBehind быстрый отсев по неравенству треугольника согласован с полным расчётом
        var b = bots.find(function(o){ return o.alive && o.post && !o.atPost; }) || bots[0];
        b.post = b.post || {x: SITES.B.x, y: SITES.B.y};
        b.atPost = false;
        var lbFar = luBehind(b, {x: T_SPAWN.x, y: T_SPAWN.y});
        var lbSame = luBehind(b, {x: b.post.x, y: b.post.y});

        return JSON.stringify({
          p1Full: u1.__full, p1Seq: u1.__seq, len1: p1.length,
          p2Full: u2.__full, p2Seq: u2.__seq, len2: p2.length,
          p3Full: u3.__full, p3Seq: u3.__seq, len3: p3.length,
          epochSame: u1.__epoch === u2.__epoch,
          hasTeamLogoDelta: "TEAM_LOGO" in u2,
          leaked: leaked,
          carrierLinked: carrierLinked,
          staleBefore: staleBefore,
          staleAfter: staleAfter,
          staleRestored: staleRestored,
          bpcSame: l1 === l2 && keys1 === 1 && keys2 === 1 && resetOnMove,
          lbTypes: [typeof lbFar, typeof lbSame]
        });
      })()\`);
      process.stdout.write(out);
    `;
    const r = cp.spawnSync(process.execPath, ["-e", child], { cwd: ROOT, encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    const res = JSON.parse(r.stdout.trim().split("\n").pop());

    assert.equal(res.p1Full, 1);
    assert.equal(res.p2Full, 0);
    assert.equal(res.p3Full, 1);
    assert.equal(res.p1Seq, 1);
    assert.equal(res.p2Seq, 2);
    assert.equal(res.p3Seq, 3);
    assert.equal(res.epochSame, true);
    assert.equal(res.hasTeamLogoDelta, false, "неизменённые тяжелые переменные должны пропускаться в delta-кадре");
    assert.ok(res.len2 < res.len1, `delta (${res.len2}) должен быть меньше keyframe (${res.len1})`);
    assert.deepEqual(res.leaked, []);
    assert.equal(res.carrierLinked, true);

    assert.equal(res.staleBefore, false);
    assert.equal(res.staleAfter, true);
    assert.equal(res.staleRestored, false);
    assert.equal(res.bpcSame, true);
    assert.deepEqual(res.lbTypes, ["boolean", "boolean"]);
  } finally {
    try { fs.unlinkSync(tmpJs); } catch (e) {}
  }

  // 2. Проверка wkMsg resync из реального view/app.js
  const appSrc = fs.readFileSync(path.join(ROOT, "view/app.js"), "utf8");
  const wkBlockMatch = appSrc.match(/var WK = \{[\s\S]*?\nfunction wkStat/);
  assert.ok(wkBlockMatch, "не найден блок WK/wkMsg в view/app.js");
  const sentCmds = [];
  const wkCtx = vm.createContext({
    WK: undefined,
    nowTs: 1000,
    mkUnpack: (x) => x,
    wkStat: () => {},
    wkSend: (m) => sentCmds.push(m),
    TextDecoder: class { decode(b) { return b; } },
    performance: { now: () => 0 }
  });
  vm.runInContext(wkBlockMatch[0].replace(/\nfunction wkStat$/, "") + "\n", wkCtx);
  wkCtx.wkMsg({ F: { __frame: 1, __full: 1, __epoch: 1, __seq: 1, tick: 100 } });
  assert.equal(wkCtx.WK.epoch, 1);
  assert.equal(wkCtx.WK.seq, 1);
  wkCtx.wkMsg({ F: { __frame: 1, __full: 0, __epoch: 1, __seq: 2, tick: 101 } });
  assert.equal(wkCtx.WK.seq, 2);
  // Пропуск кадра seq=4 -> должен запросить resync и не применять кадр
  wkCtx.wkMsg({ F: { __frame: 1, __full: 0, __epoch: 1, __seq: 4, tick: 103 } });
  assert.equal(wkCtx.WK.seq, 2);
  assert.equal(wkCtx.WK.resync, true);
  assert.equal(sentCmds.length, 1);
  assert.equal(sentCmds[0].cmd, "resync");

  // 3. Проверка d3WorkerPose (сглаживание + teleport guard) из view/view3d-frame.js
  const v3fSrc = fs.readFileSync(path.join(ROOT, "view/view3d-frame.js"), "utf8");
  const poseMatch = v3fSrc.match(/function d3BlendPose[\s\S]*?\nfunction d3Frame/);
  assert.ok(poseMatch, "не найден d3WorkerPose в view/view3d-frame.js");
  const poseCode = poseMatch[0].replace(/\nfunction d3Frame$/, "");
  const pCtx = vm.createContext({
    D3: {},
    DM: { wrapPi: (a) => Math.atan2(Math.sin(a), Math.cos(a)) },
    TICK_MS: 1000 / 64,
    FRAME_CATCHUP_MS: 250,
    tick: 100,
    nowTs: 1000,
    Math
  });
  vm.runInContext(poseCode, pCtx);
  const bot = { id: "CT0", alive: true };
  pCtx.d3WorkerPose(bot, { x: 100, y: 100, z: 0, fz: 0, facing: 0 }, true);
  pCtx.tick = 101;
  pCtx.nowTs = 1018; // джиттер доставки > TICK_MS (15.625)
  pCtx.d3WorkerPose(bot, { x: 104, y: 100, z: 0, fz: 0, facing: 0 }, true);
  assert.ok(pCtx.D3.workerPose.CT0.duration > pCtx.TICK_MS, "джиттер должен мягко растягивать duration");
  // Телепорт > 120 px XY должен сбрасывать без интерполяции
  pCtx.tick = 102;
  pCtx.nowTs = 1034;
  const snapped = pCtx.d3WorkerPose(bot, { x: 400, y: 400, z: 0, fz: 0, facing: 1 }, true);
  assert.equal(snapped.x, 400);
  assert.equal(pCtx.D3.workerPose.CT0.duration, 0);
  // Смерть бота тоже делает snap
  pCtx.tick = 103;
  pCtx.nowTs = 1050;
  bot.alive = false;
  pCtx.d3WorkerPose(bot, { x: 405, y: 400, z: 0, fz: 0, facing: 1 }, true);
  assert.equal(pCtx.D3.workerPose.CT0.duration, 0);
});

test("D2 HTTP serve.py: метаданные /_api/marks, ETag/304 и /favicon.ico 204", async () => {
  const port = await getFreePort();
  const marksTmp = fs.mkdtempSync(path.join(os.tmpdir(), "d2_marks_"));
  // Кладём тестовую отметку с большим raw-снимком
  fs.writeFileSync(path.join(marksTmp, "test-mark-1.simmark.json"), JSON.stringify({
    format: "sim-cs2/mark-export",
    id: "test-mark-1",
    doc: { id: "test-mark-1", title: "D2 test", created: 123456 },
    snap: { big: "x".repeat(5000) }
  }));
  const srv = cp.spawn(PY, [path.join(ROOT, "tools/marks/serve.py"), "--port", String(port), "--marks-dir", marksTmp], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "pipe"]
  });
  try {
    await new Promise((resolve, reject) => {
      const to = setTimeout(() => reject(new Error("serve.py timeout")), 8000);
      srv.stdout.on("data", (d) => {
        if (String(d).includes("listening on")) { clearTimeout(to); resolve(); }
      });
      srv.on("exit", (code) => { clearTimeout(to); reject(new Error("serve.py exited " + code)); });
    });

    const base = `http://127.0.0.1:${port}`;
    const fav = await httpGet(base + "/favicon.ico");
    assert.equal(fav.status, 204);

    const metaRes = await httpGet(base + "/_api/marks");
    assert.equal(metaRes.status, 200);
    const metaJson = JSON.parse(metaRes.body.toString("utf8"));
    assert.equal(metaJson.marks.length, 1);
    assert.equal("raw" in metaJson.marks[0], false, "метаданные /_api/marks не должны содержать raw");
    assert.equal(metaJson.marks[0].serverId, "test-mark-1");

    const oneRes = await httpGet(base + "/_api/marks/test-mark-1");
    assert.equal(oneRes.status, 200);
    const oneJson = JSON.parse(oneRes.body.toString("utf8"));
    assert.equal(oneJson.snap.big.length, 5000);

    const binPath = "/data/maps/mirage/world_visual.bin";
    if (fs.existsSync(path.join(ROOT, binPath.slice(1)))) {
      const r1 = await new Promise((resolve, reject) => {
        http.request(base + binPath, { method: "HEAD" }, (res) => resolve({ status: res.statusCode, headers: res.headers })).on("error", reject).end();
      });
      assert.equal(r1.status, 200);
      assert.ok(r1.headers.etag, "для .bin должен быть ETag");
      assert.ok(String(r1.headers["cache-control"] || "").includes("max-age="));
      const r304 = await httpGet(base + binPath, { "If-None-Match": r1.headers.etag });
      assert.equal(r304.status, 304);
    }
  } finally {
    srv.kill();
    try { fs.rmSync(marksTmp, { recursive: true, force: true }); } catch (e) {}
  }
});
