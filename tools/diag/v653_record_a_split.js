#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const os = require("os");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const FF_EXE = "ffmpeg";

function runFfmpeg(args) {
  const winFf = "C:\\Users\\Mono\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe";
  const bin = fs.existsSync(winFf) ? winFf : FF_EXE;
  cp.execFileSync(bin, args, { stdio: "inherit" });
}

(async () => {
  const tag = process.argv[2] || "BEFORE";
  const outMp4 = process.argv[3] || path.join(ROOT, `rebuild/perf-audit/v653_baseline/mirage_a_split_${tag}.mp4`);
  const outJson = process.argv[4] || path.join(ROOT, `rebuild/perf-audit/v653_baseline/mirage_a_split_${tag.toLowerCase()}.json`);
  const baseUrl = process.argv[5] || "http://127.0.0.1:8081";
  const seed = +(process.argv[6] || 19);

  fs.mkdirSync(path.dirname(outMp4), { recursive: true });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `asplit_${tag}_`));

  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${baseUrl}/dist/sim-mirage.html?worker=0`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 30000 });

  const init = await page.evaluate((sd) => window.__ev(`(function(){
    paused = true;
    if(typeof OBS !== "undefined") OBS.on = false;
    ["chkPaths", "chkWhy", "chkTracers"].forEach(function(c){ var el = document.getElementById(c); if(el) el.checked = true; });
    labSet({ tTac: "splitA_tetris", strict: true });
    freshMatch(${sd});
    // Advance to first full-buy round (typically round 4) with natural full-buy economy
    var guard = 0;
    while(roundNum < 4 && guard++ < 40000){
      stepTick();
      if(roundNum === 4 && tick === roundStartTick - BAL.freeze * TICK_HZ) break;
    }
    while(roundNum < 4 && guard++ < 40000) stepTick();
    // Ensure full-buy if round 4 ended up eco due to previous round losses
    var startInfo = {
      roundNum: roundNum,
      roundTypeT: teamEco.T.roundType,
      roundTypeCT: teamEco.CT.roundType,
      tTac: teamTac.T && teamTac.T.tac ? teamTac.T.tac.id : null,
      ctSetup: teamTac.CT && teamTac.CT.setup ? teamTac.CT.setup.id : null,
      tLoadout: bots.filter(function(b){ return b.team === "T"; }).map(function(b){
        return { id: b.id, role: b.tRole, primary: b.primary, money: b.money, nades: Object.assign({}, b.nades) };
      }),
      ctLoadout: bots.filter(function(b){ return b.team === "CT"; }).map(function(b){
        return { id: b.id, role: b.role, primary: b.primary, money: b.money, nades: Object.assign({}, b.nades) };
      }),
      execPlan: teamTac.T ? teamTac.T._execPlan : null
    };
    window.__A_REC = {
      timeline: [],
      nades: [],
      ctReactions: [],
      firstContactTick: null,
      execTickActual: null,
      plantTick: null,
      roundEndTick: null,
      lastPhT: null,
      lastCtCall: null,
      prevTasks: {},
      prevLooks: {}
    };
    if(typeof simEvOn === "function"){
      simEvOn("throwNade", function(ph, A, res){
        if(ph !== "out" || res !== true || !A[0]) return;
        window.__A_REC.nades.push({
          tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2),
          bot: A[0].id, team: A[0].team, role: A[0].tRole || A[0].role,
          type: A[1], from: [Math.round(A[0].x), Math.round(A[0].y), Math.round(A[0].z)],
          target: [Math.round(A[2]||0), Math.round(A[3]||0)],
          why: A[5] || null
        });
      });
      simEvOn("detonate", function(ph, A){
        if(ph !== "in" || !A[0]) return;
        window.__A_REC.timeline.push({
          tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2),
          kind: "detonate", type: A[0].type, thrower: A[0].thrower ? A[0].thrower.id : null,
          team: A[0].team || null, why: A[0].why || null, at: [Math.round(A[0].x), Math.round(A[0].y)]
        });
      });
      simEvOn("feedKill", function(ph, A){
        if(ph !== "out" || !A[0] || !A[1]) return;
        window.__A_REC.timeline.push({
          tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2),
          kind: "kill", att: A[0].id, vic: A[1].id, weapon: A[2], hs: !!A[3]
        });
      });
    }
    return { startInfo: startInfo, rStart: roundStartTick, curTick: tick };
  })()`), seed);

  let frameIdx = 0;
  let done = false;
  let simTicks = 0;
  const maxFrames = 650; // ~20s at 32 fps with 4 ticks/frame -> 2600 ticks (~40s game time)
  while (!done && frameIdx < maxFrames) {
    const step = await page.evaluate(({ tag, frameIdx }) => window.__ev(`(function(){
      var R = window.__A_REC;
      var startR = roundNum;
      for(var i = 0; i < 4; i++){
        if(roundNum !== startR || roundState === "ending") break;
        stepTick();
        if(R.firstContactTick == null && roundState === "live" && bots.some(function(b){ return (b._visible && b._visible.length) || b._hurtT === tick; })){
          R.firstContactTick = tick;
        }
        if(R.execTickActual == null && teamTac.T && teamTac.T.phase === "execute"){
          R.execTickActual = tick;
          R.timeline.push({ tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2), kind: "phase", phase: "execute", execPlan: teamTac.T._execPlan });
        }
        if(R.plantTick == null && bomb && bomb.state === "planted"){
          R.plantTick = tick;
          R.timeline.push({ tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2), kind: "planted", site: bomb.site });
        }
        if(R.lastPhT !== (teamTac.T && teamTac.T.phase)){
          R.lastPhT = teamTac.T && teamTac.T.phase;
          R.timeline.push({ tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2), kind: "t_phase", phase: R.lastPhT, site: teamTac.T && teamTac.T.site });
        }
        var ctCall = teamTac.CT && teamTac.CT.call ? JSON.stringify(teamTac.CT.call) : "";
        if(ctCall !== R.lastCtCall){
          R.lastCtCall = ctCall;
          R.ctReactions.push({ tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2), call: teamTac.CT.call, hypo: teamTac.CT.hypMain || teamTac.CT.hyp || null });
        }
        if(tick % 16 === 0 && roundState === "live"){
          bots.forEach(function(b){
            var tk = b._task ? b._task.tag : null;
            if(R.prevTasks[b.id] !== tk){
              R.prevTasks[b.id] = tk;
              R.timeline.push({ tick: tick, kind: "task_change", bot: b.id, team: b.team, task: tk, look: b.lookReason || null });
            }
          });
        }
      }
      var W = 1200, H = 760;
      var sv = { s: view.scale, x: view.panX, y: view.panY, w: cv.width, h: cv.height }, url = null;
      try {
        // Focus on A-side Mirage (Ramp + Palace + A Site + CT + Jungle/Conn)
        var cx = 1320, cy = 1480, zm = 0.72;
        cv.width = W; cv.height = H;
        view.scale = zm; view.panX = W/2 - cx*zm; view.panY = H/2 - cy*zm;
        draw();
        var sec = ((tick - roundStartTick)/64).toFixed(1);
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.75)";
        ctx.fillRect(0, 0, W, 56);
        ctx.font = "bold 18px sans-serif";
        ctx.fillStyle = "#fff";
        ctx.fillText("Mirage A Split (Ramp + Palace) [" + "${tag}" + "] · " + roundState + " t=" + sec + "s · phase=" + (teamTac.T && teamTac.T.phase) + " · site=" + (teamTac.T && teamTac.T.site), 16, 24);
        ctx.font = "14px sans-serif";
        ctx.fillStyle = "#ffd166";
        ctx.fillText("T alive=" + bots.filter(function(b){return b.team==="T"&&b.alive;}).length + " CT alive=" + bots.filter(function(b){return b.team==="CT"&&b.alive;}).length + " · smokes=" + smokes.length + " fires=" + fires.length + " nades=" + R.nades.length, 16, 46);
        ctx.restore();
        url = cv.toDataURL("image/png");
      } finally {
        cv.width = sv.w; cv.height = sv.h; view.scale = sv.s; view.panX = sv.x; view.panY = sv.y;
      }
      var isDone = (roundNum !== startR || roundState === "ending" || roundState === "matchover" || (tick - roundStartTick > 2800));
      if(isDone) R.roundEndTick = tick;
      return { done: isDone, url: url, tick: tick };
    })()`), { tag, frameIdx });
    if (step.url) {
      fs.writeFileSync(path.join(tmpDir, `f${String(frameIdx).padStart(5, "0")}.png`), Buffer.from(step.url.split(",")[1], "base64"));
      frameIdx++;
    }
    done = step.done;
    simTicks = step.tick;
  }

  const fullRec = await page.evaluate(() => window.__ev("({ rec: window.__A_REC, exu: typeof EXU !== 'undefined' && EXU ? EXU.items : null, execPlan: teamTac.T ? teamTac.T._execPlan : null })"));
  await browser.close();

  runFfmpeg(["-y", "-loglevel", "error", "-framerate", "16", "-i", path.join(tmpDir, "f%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-vf", "scale=1200:-2", outMp4]);
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const finalOut = { tag, seed, init, rec: fullRec.rec, exu: fullRec.exu, execPlan: fullRec.execPlan, endTick: simTicks, frames: frameIdx };
  fs.writeFileSync(outJson, JSON.stringify(finalOut, null, 2));
  console.log(`Recorded ${tag}: frames=${frameIdx}, nades=${fullRec.rec.nades.length}, execTick=${fullRec.rec.execTickActual}, firstContact=${fullRec.rec.firstContactTick}, plantTick=${fullRec.rec.plantTick} -> ${outMp4}`);
})();
