#!/usr/bin/env node
"use strict";
const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const os = require("os");
const { chromium } = require("playwright");

const ROOT = path.resolve(__dirname, "../..");
const FF_EXE = "ffmpeg";

function getArg(name, defVal) {
  const idx = process.argv.indexOf(name);
  if (idx >= 0 && idx + 1 < process.argv.length) return process.argv[idx + 1];
  return defVal;
}

function runFfmpeg(args) {
  const winFf = "C:\\Users\\Mono\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\\ffmpeg-9.1-full_build\\bin\\ffmpeg.exe";
  const bin = fs.existsSync(winFf) ? winFf : FF_EXE;
  cp.execFileSync(bin, args, { stdio: "inherit" });
}

function renderChronologyMd(data) {
  const { meta, rec, exu, endSnap } = data;
  const lines = [];
  lines.push(`# Хронология раунда: ${meta.map} (seed=${meta.seed}, round=${meta.round}, mode=${meta.mode})`);
  lines.push("");
  lines.push("## 1. Выбранная тактика и комбинация");
  lines.push(`- **Тактика T:** \`${meta.tTac}\` (${meta.tTacName || ""}), стиль \`${meta.tTacStyle || ""}\`, целевой сайт \`${meta.site}\``);
  lines.push(`- **Комбо-план выхода:** ${meta.execPlan ? `\`${meta.execPlan.label || meta.execPlan.comboId}\` (mode=\`${meta.execPlan.mode}\`, variant=\`${meta.execPlan.variant}\`, slotsAssigned=${meta.execPlan.slotsAssigned}, critCount=${meta.execPlan.critCount})` : "нет (фолбэк/без комбо)"}`);
  lines.push(`- **Сетап CT:** \`${meta.ctSetup || "auto"}\``);
  lines.push("");
  lines.push("## 2. Закупленные гранаты и остаток денег (на момент старта live)");
  lines.push(`- **Экономика:** T=\`${meta.roundTypeT}\`, CT=\`${meta.roundTypeCT}\``);
  for (const b of meta.tLoadout) {
    lines.push(`  - \`${b.id}\` (${b.role}${b.c4 ? ", C4" : ""}): ${b.primary || b.secondary || "-"}, $${b.money}, гранаты: ${JSON.stringify(b.nades)}`);
  }
  lines.push("");
  lines.push("## 3. Роли игроков и носитель C4");
  for (const b of meta.tLoadout) {
    lines.push(`- \`${b.id}\`: роль=\`${b.role}\`, C4=${b.c4 ? "**ДА**" : "нет"}`);
  }
  lines.push("");
  lines.push("## 4. Готовность к выходу (точки подготовки / лайнапов)");
  if (rec.readySnapshots.length) {
    for (const rs of rec.readySnapshots) {
      lines.push(`- \`t=${rs.sec}s\`: ${rs.bot} (${rs.role}) — ${rs.msg}`);
    }
  } else {
    lines.push("- Точки подготовки/лайнапов фиксируются в фазе setup перед выходом.");
  }
  lines.push("");
  lines.push("## 5. Жизненный цикл каждой гранаты (назначение → готовность → бросок → детонация → эффект → использование)");
  if (exu && Object.keys(exu).length) {
    for (const k of Object.keys(exu)) {
      const it = exu[k];
      lines.push(`- **EXU#${it.id}** [${it.type}] \`${it.owner}\` (${it.why || ""}): stage=\`${it.stage}\`, state=\`${it.state}\`, crit=${it.crit}, stages=${JSON.stringify(it.stages || {})}${it.failWhy ? `, failWhy="${it.failWhy}"` : ""}`);
    }
  }
  lines.push(`- **Фактические броски (${rec.nades.length}):**`);
  for (const n of rec.nades) {
    lines.push(`  - \`t=${n.secSinceLive}s\`: [${n.team}] \`${n.bot}\` (${n.role}) бросил \`${n.type}\` — ${n.why || ""}`);
  }
  lines.push(`- **Детонации (${rec.detonates.length}):**`);
  for (const d of rec.detonates) {
    lines.push(`  - \`t=${d.secSinceLive}s\`: [${d.team}] \`${d.thrower || "?"}\` \`${d.type}\` at (${d.at.join(",")}) — ${d.why || ""}`);
  }
  lines.push("");
  lines.push("## 6. Начало продвижения игроков T");
  for (const mv of rec.tMoveStarts) {
    lines.push(`- \`t=${mv.sec}s\`: \`${mv.bot}\` (${mv.role}${mv.c4 ? ", C4" : ""}) -> \`${mv.post}\` (dSite=${mv.dSite})`);
  }
  lines.push("");
  lines.push("## 7. Положение носителя C4 относительно entry и сайта");
  for (const cp of rec.c4Samples) {
    lines.push(`- \`t=${cp.sec}s\` (${cp.phase}): C4=\`${cp.carrier}\` dSite=${cp.dCar}, живой entry=\`${cp.entry || "нет"}\` dSite=${cp.dEntry != null ? cp.dEntry : "-"}, post=\`${cp.carPost || "-"}\``);
  }
  lines.push("");
  lines.push("## 8. Реакция защиты CT");
  for (const cr of rec.ctReactions) {
    lines.push(`- \`t=${cr.secSinceLive}s\`: call=${JSON.stringify(cr.call)}, hypo=${JSON.stringify(cr.hypo)}`);
  }
  lines.push(`- Инциденты оголения 2-го сайта без кола: \`${rec.ctUncoveredTicks}\``);
  lines.push("");
  lines.push("## 9. Причины изменения маршрутов и решений (по игрокам)");
  lines.push(`- Счётчик смен постов: ${JSON.stringify(rec.routeChanges)}`);
  for (const tc of rec.taskSample.slice(0, 40)) {
    lines.push(`  - \`t=${tc.sec}s\` \`${tc.bot}\`: \`${tc.from || "-"}\` → \`${tc.to || "-"}\` (причина: ${tc.why || "-"})`);
  }
  lines.push("");
  lines.push("## 10. Оставшиеся гранаты (резерв) к завершению раунда");
  for (const b of endSnap.bots) {
    if (b.team === "T") {
      lines.push(`- \`${b.id}\` (${b.role}, alive=${b.alive}): ${JSON.stringify(b.nades)}`);
    }
  }
  lines.push("");
  lines.push("## 11. Итог исполнения тактического замысла");
  lines.push(`- **Победитель раунда:** \`${endSnap.winner || "?"}\`, причина: \`${endSnap.winReason || "?"}\``);
  lines.push(`- **Выход execute:** ${rec.execTickActual != null ? `t=${((rec.execTickActual - meta.rStart)/64).toFixed(2)}s` : "не перешли"}, **Плент:** ${rec.plantTick != null ? `t=${((rec.plantTick - meta.rStart)/64).toFixed(2)}s` : "не поставлена"}, **Первый контакт:** ${rec.firstContactTick != null ? `t=${((rec.firstContactTick - meta.rStart)/64).toFixed(2)}s` : "нет"}`);
  lines.push(`- **Фраги (${rec.kills.length}):** ${rec.kills.map(k => `${k.secSinceLive}s ${k.att}->${k.vic}(${k.weapon})`).join(", ") || "нет"}`);
  return lines.join("\n") + "\n";
}

(async () => {
  const map = getArg("--map", "mirage");
  const seed = Number(getArg("--seed", "19"));
  const roundArg = getArg("--round", "auto-full");
  const mode = getArg("--mode", "2d");
  const tactic = getArg("--tactic", "");
  const outMp4 = getArg("--out-mp4", path.join(ROOT, `rebuild/perf-audit/v653_visual_reaccept/${map}_s${seed}_${roundArg}_${mode}.mp4`));
  const outJson = getArg("--out-json", path.join(ROOT, `rebuild/perf-audit/v653_visual_reaccept/${map}_s${seed}_${roundArg}_${mode}.json`));
  const outMd = getArg("--out-md", path.join(ROOT, `rebuild/perf-audit/v653_visual_reaccept/${map}_s${seed}_${roundArg}_chronology.md`));
  const baseUrl = getArg("--url", "http://127.0.0.1:8081");
  const noVideo = process.argv.includes("--no-video");

  fs.mkdirSync(path.dirname(outMp4), { recursive: true });
  const tmpDir = noVideo ? null : fs.mkdtempSync(path.join(os.tmpdir(), `rec_${map}_${mode}_`));

  const browser = await chromium.launch({
    headless: true,
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${baseUrl}/dist/sim-${map}.html?worker=0`, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => typeof window.__ev === "function", null, { timeout: 30000 });

  const init = await page.evaluate(({ map, sd, roundArg, mode, tactic }) => window.__ev(`(function(){
    paused = true;
    if(typeof OBS !== "undefined") OBS.on = false;
    ["chkPaths", "chkWhy", "chkTracers"].forEach(function(c){ var el = document.getElementById(c); if(el) el.checked = true; });
    if("${tactic}") labSet({ tTac: "${tactic}", strict: true });
    freshMatch(${sd});
    var guard = 0;
    var wantAuto = "${roundArg}" === "auto-full";
    var targetRn = wantAuto ? 999 : Number("${roundArg}");
    while(guard++ < 70000 && roundState !== "matchover"){
      if(wantAuto){
        var tNadesCnt = bots.filter(function(b){ return b.team === "T"; }).reduce(function(s, b){
          return s + (b.nades ? Object.values(b.nades).reduce(function(a, v){ return a + (v|0); }, 0) : 0);
        }, 0);
        if(roundNum >= 3 && roundState === "live" && teamEco.T.roundType === "full" && tNadesCnt >= 4){
          break;
        }
      } else {
        if(roundNum === targetRn && roundState === "live") break;
      }
      stepTick();
    }
    var tgtSite = (teamTac.T && teamTac.T.site) || "A";
    var sPt = SITES[tgtSite] || SITES.A;
    var gS = GEO[tgtSite] || GEO.A;
    var focX = sPt && gS && gS.tEntry ? (sPt.x*0.65 + gS.tEntry.x*0.35) : (sPt ? sPt.x : cv.width/2);
    var focY = sPt && gS && gS.tEntry ? (sPt.y*0.65 + gS.tEntry.y*0.35) : (sPt ? sPt.y : cv.height/2);
    var zm = "${mode}" === "3d"
      ? ("${map}" === "mirage" ? 0.82 : 0.78)
      : ("${map}" === "mirage" ? 0.80 : 0.72);
    view.scale = zm; view.panX = 1280/2 - focX*zm; view.panY = 760/2 - focY*zm;
    window.__R_REC_VIEW = { focX: focX, focY: focY, zm: zm, mode: "${mode}", map: "${map}", site: tgtSite, seed: ${sd} };
    if("${mode}" === "3d" && typeof d3Toggle === "function"){
      d3Toggle(true);
      if(typeof D3 !== "undefined"){
        if(typeof D3.setQual === "function") D3.setQual("performance");
        else D3.qual = "performance";
        D3.cam = "view";
        D3.roofs = false;
        D3.top = false;
        D3.yawT = D3.yaw = tgtSite === "A" ? -2.35 : 0.45;
        D3.pitchT = D3.pitch = 0.88;
        D3.dirty = true;
      }
    } else if(typeof d3Toggle === "function"){
      d3Toggle(false);
    }
    window.__R_REC = {
      rStart: roundStartTick,
      nades: [], detonates: [], kills: [], ctReactions: [], timeline: [],
      readySnapshots: [], tMoveStarts: [], c4Samples: [], taskSample: [],
      routeChanges: {}, prevTags: {}, seenMoveStart: {}, seenReady: {},
      execTickActual: null, plantTick: null, firstContactTick: null,
      lastPhT: null, lastCtCall: null, ctUncoveredTicks: 0, bestExecPlan: null
    };
    simEvOn("throwNade", function(ph, A, res){
      if(ph !== "out" || res !== true || !A[0]) return;
      window.__R_REC.nades.push({
        tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2),
        bot: A[0].id, team: A[0].team, role: A[0].tRole || A[0].role,
        type: A[1], why: A[5] || null
      });
    });
    simEvOn("detonate", function(ph, A){
      if(ph !== "in" || !A[0]) return;
      window.__R_REC.detonates.push({
        tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2),
        type: A[0].type, team: A[0].team || null, thrower: A[0].thrower ? A[0].thrower.id : null,
        why: A[0].why || null, at: [Math.round(A[0].x), Math.round(A[0].y)]
      });
    });
    simEvOn("feedKill", function(ph, A){
      if(ph !== "out" || !A[0] || !A[1]) return;
      window.__R_REC.kills.push({
        tick: tick, secSinceLive: +((tick - roundStartTick)/64).toFixed(2),
        att: A[0].id, vic: A[1].id, weapon: A[2], hs: !!A[3]
      });
    });
    simEvOn("endRound", function(ph, A){
      if(ph !== "in") return;
      window.__R_REC.winner = A[0] || null;
      window.__R_REC.winReason = A[1] || null;
    });
    return {
      map: "${map}", seed: ${sd}, round: roundNum, mode: "${mode}", rStart: roundStartTick,
      roundTypeT: teamEco.T.roundType, roundTypeCT: teamEco.CT.roundType,
      tTac: teamTac.T && teamTac.T.tac ? teamTac.T.tac.id : null,
      tTacName: teamTac.T && teamTac.T.tac ? teamTac.T.tac.name : null,
      tTacStyle: teamTac.T && teamTac.T.tac ? teamTac.T.tac.style : null,
      site: tgtSite,
      ctSetup: teamTac.CT && teamTac.CT.setup ? teamTac.CT.setup.id : null,
      execPlan: teamTac.T ? teamTac.T._execPlan : null,
      tLoadout: bots.filter(function(b){ return b.team === "T"; }).map(function(b){
        return { id: b.id, role: b.tRole, c4: !!(bomb && bomb.carrier === b), primary: b.primary, secondary: b.secondary, money: b.money, nades: Object.assign({}, b.nades) };
      })
    };
  })()`), { map, sd: seed, roundArg, mode, tactic });

  if (mode === "3d") {
    await page.waitForFunction(
      () => window.__ev("typeof D3 !== 'undefined' && D3.visualState !== 'loading' && D3.finishState !== 'loading'"),
      null,
      { timeout: 30000 }
    );
  }

  let frameIdx = 0;
  let done = false;
  const maxFrames = 900;
  const skipRenderFlag = !!noVideo;
  const stepSrc = `(function(){
      var R = window.__R_REC;
      var startR = roundNum;
      for(var i = 0; i < 8; i++){
        if(roundNum !== startR || roundState === "ending" || roundState === "matchover") break;
        stepTick();
        var sec = +((tick - R.rStart)/64).toFixed(2);
        var tt = teamTac.T;
        if(tt && tt._execPlan && (!R.bestExecPlan || tt._execPlan.slotsAssigned >= (R.bestExecPlan.slotsAssigned||0))) R.bestExecPlan = JSON.parse(JSON.stringify(tt._execPlan));
        if(R.firstContactTick == null && bots.some(function(b){ return (b._visible && b._visible.length) || b._hurtT === tick; })) R.firstContactTick = tick;
        if(R.execTickActual == null && tt && tt.phase === "execute") R.execTickActual = tick;
        if(R.plantTick == null && bomb && bomb.state === "planted") R.plantTick = tick;
        if(R.lastPhT !== (tt && tt.phase)){
          R.lastPhT = tt && tt.phase;
          R.timeline.push({ tick: tick, sec: sec, kind: "phase", phase: R.lastPhT });
        }
        var ctCallObj = teamTac.CT && teamTac.CT.call ? teamTac.CT.call : null;
        var ctHypo = teamTac.CT ? (teamTac.CT.hypMain || teamTac.CT.hyp || null) : null;
        var ctSig = (ctCallObj ? [ctCallObj.site, !!ctCallObj.undefended, !!ctCallObj.bombSeen, Math.round(ctCallObj.count||0), ctCallObj.nades|0, ctCallObj.seen|0].join(":") : "") + "|" + (ctHypo || "");
        if(ctSig !== R.lastCtCall){
          R.lastCtCall = ctSig;
          R.ctReactions.push({ tick: tick, secSinceLive: sec, call: ctCallObj ? JSON.parse(JSON.stringify(ctCallObj)) : null, hypo: ctHypo });
        }
        if(tick % 16 === 0 && bomb && bomb.state === "carried" && teamTac.CT && !teamTac.CT.saving && !(teamTac.CT.call && (teamTac.CT.call.bombSeen || teamTac.CT.call.undefended || teamTac.CT.call.count >= 3)) && !teamTac.CT.bombDown){
          var cts = bots.filter(function(o){ return o.team === "CT" && o.alive; });
          if(cts.length >= 3 && (tick - roundStartTick) > 640){
            var cA = cts.some(function(o){ return Math.hypot(o.x - SITES.A.x, o.y - SITES.A.y) < 750 || (o.post && Math.hypot(o.post.x - SITES.A.x, o.post.y - SITES.A.y) < 750); });
            var cB = cts.some(function(o){ return Math.hypot(o.x - SITES.B.x, o.y - SITES.B.y) < 750 || (o.post && Math.hypot(o.post.x - SITES.B.x, o.post.y - SITES.B.y) < 750); });
            if(!cA || !cB) R.ctUncoveredTicks++;
          }
        }
        bots.forEach(function(o){
          var tg = o.post ? o.post.tag : "";
          if(R.prevTags[o.id] !== undefined && R.prevTags[o.id] !== tg){
            R.routeChanges[o.id] = (R.routeChanges[o.id] || 0) + 1;
            R.taskSample.push({ sec: sec, bot: o.id, from: R.prevTags[o.id], to: tg, why: o.post && o.post.why ? o.post.why : "" });
          }
          R.prevTags[o.id] = tg;
          if(o.team === "T" && o.alive){
            if(o.atPost && o.post && /^lineup/.test(String(o.post.tag)) && !R.seenReady[o.id + ":" + o.post.tag]){
              R.seenReady[o.id + ":" + o.post.tag] = 1;
              R.readySnapshots.push({ sec: sec, bot: o.id, role: o.tRole, msg: "на точке " + o.post.tag });
            }
            if(tt && tt.phase === "execute" && !R.seenMoveStart[o.id] && tg && !/^utilWait|^lineup|^bombWait/.test(tg)){
              R.seenMoveStart[o.id] = 1;
              var sPt = SITES[tt.site];
              R.tMoveStarts.push({ sec: sec, bot: o.id, role: o.tRole, c4: !!(bomb && bomb.carrier === o), post: tg, dSite: sPt ? Math.round(Math.hypot(o.x - sPt.x, o.y - sPt.y)) : null });
            }
          }
        });
        if(tick % 128 === 0 && tt && SITES[tt.site]){
          var car = bomb && bomb.state === "carried" ? bomb.carrier : null;
          var ent = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole === "entry" && o !== car; })[0];
          var sPt2 = SITES[tt.site];
          if(car){
            R.c4Samples.push({
              sec: sec, phase: tt.phase, carrier: car.id + (car.alive ? "" : "(dead)"),
              dCar: Math.round(Math.hypot(car.x - sPt2.x, car.y - sPt2.y)),
              entry: ent ? ent.id : null,
              dEntry: ent ? Math.round(Math.hypot(ent.x - sPt2.x, ent.y - sPt2.y)) : null,
              carPost: car.post ? car.post.tag : null
            });
          }
        }
      }

      if(!${skipRenderFlag}){
        var W = 1280, H = 760;
      var RV = window.__R_REC_VIEW || { focX: cv.width/2, focY: cv.height/2, zm: 0.8, mode: "2d", map: "mirage", site: "A" };
      var ttNow = teamTac.T || {};
      var siteId = ttNow.site || RV.site || "A";
      var sitePt = SITES[siteId] || SITES.A;
      var ep = R.bestExecPlan || ttNow._execPlan;
      var carB = bomb && bomb.state === "carried" ? bomb.carrier : null;
      var entB = bots.filter(function(o){ return o.team === "T" && o.alive && o.tRole === "entry" && o !== carB; })[0];
      var dCarTxt = carB && sitePt ? Math.round(Math.hypot(carB.x - sitePt.x, carB.y - sitePt.y)) : "-";
      var dEntTxt = entB && sitePt ? Math.round(Math.hypot(entB.x - sitePt.x, entB.y - sitePt.y)) : "-";
      var c4Status = bomb ? (bomb.state === "planted" ? "C4:PLANTED(" + bomb.site + ")" : bomb.state === "dropped" ? "C4:DROPPED" : (carB ? ("C4:" + carB.id + (carB.alive ? "" : "(dead)") + " dS=" + dCarTxt) : "C4:?")) : "C4:-";
      var secNow = ((tick - R.rStart)/64).toFixed(1);
      var comboLbl = ep ? ((ep.label || (ep.comboId || "").slice(-10)) + "/" + ep.mode) : "no-combo";
      var line1 = RV.map.toUpperCase() + " s=" + (RV.seed != null ? RV.seed : "-") + " r" + roundNum + " [" + RV.mode.toUpperCase() + "] · t=" + secNow + "s · " + (ttNow.tac ? ttNow.tac.id : "-") + " (" + comboLbl + ") · phase=" + (ttNow.phase || "-") + " · site=" + siteId;
      var tAlive = bots.filter(function(o){ return o.team === "T" && o.alive; }).length;
      var ctAlive = bots.filter(function(o){ return o.team === "CT" && o.alive; }).length;
      var line2 = "T=" + tAlive + " CT=" + ctAlive + " · smokes=" + smokes.length + " fires=" + fires.length + " · throws=" + R.nades.length + " dets=" + R.detonates.length + " · " + c4Status + " | entry=" + (entB ? entB.id : "-") + " dS=" + dEntTxt;

      function paintHudBar(c2d){
        c2d.save();
        c2d.fillStyle = "rgba(10,12,16,0.82)";
        c2d.fillRect(0, 0, W, 62);
        c2d.font = "bold 17px sans-serif";
        c2d.fillStyle = "#ffffff";
        c2d.fillText(line1, 14, 24);
        c2d.font = "14px sans-serif";
        c2d.fillStyle = "#ffd166";
        c2d.fillText(line2, 14, 48);
        c2d.restore();
      }

      var sv = { s: view.scale, x: view.panX, y: view.panY, w: cv.width, h: cv.height }, url = null;
      try {
        cv.width = W; cv.height = H;
        view.scale = RV.zm; view.panX = W/2 - RV.focX*RV.zm; view.panY = H/2 - RV.focY*RV.zm;
        if(RV.mode === "3d" && typeof D3 !== "undefined" && D3.on && D3.gl){
          D3.cam = "view"; D3.roofs = false; D3.top = false;
          D3.yaw = D3.yawT; D3.pitch = D3.pitchT; D3.dirty = true;
          d3Draw2D();
          d3Frame({ w: W, h: H });
          D3.gl.finish();
          var cv3El = document.getElementById("cv3");
          if(!window.__R_OFF){ window.__R_OFF = document.createElement("canvas"); }
          var off = window.__R_OFF;
          if(off.width !== W || off.height !== H){ off.width = W; off.height = H; }
          var octx = off.getContext("2d");
          octx.drawImage(cv3El, 0, 0, W, H);
          if(D3.VP && typeof d3Proj === "function"){
            octx.save();
            octx.font = "bold 12px sans-serif";
            octx.textAlign = "center";
            bots.forEach(function(o){
              if(!o.alive) return;
              var pr = d3Proj(o.x, (o.z || 0)*D3_KZ + 24, o.y);
              if(!pr || pr[0] < 0 || pr[0] > W || pr[1] < 64 || pr[1] > H) return;
              var isC4 = !!(bomb && bomb.state === "carried" && bomb.carrier === o);
              var lbl = o.id + (o.tRole ? ":" + o.tRole.slice(0,3) : (o.role ? ":" + o.role.slice(0,3) : "")) + (isC4 ? "[C4]" : "");
              var tw = octx.measureText(lbl).width + 8;
              octx.fillStyle = o.team === "T" ? "rgba(180,95,15,0.85)" : "rgba(35,95,180,0.85)";
              octx.fillRect(pr[0] - tw/2, pr[1] - 16, tw, 16);
              octx.fillStyle = isC4 ? "#ffe66d" : "#ffffff";
              octx.fillText(lbl, pr[0], pr[1] - 4);
            });
            octx.restore();
          }
          paintHudBar(octx);
          url = off.toDataURL("image/png");
        } else {
          draw();
          paintHudBar(ctx);
          url = cv.toDataURL("image/png");
        }
      } finally {
        cv.width = sv.w; cv.height = sv.h; view.scale = sv.s; view.panX = sv.x; view.panY = sv.y;
      }
      } else {
        url = null;
      }
      return {
        done: (roundNum !== startR || roundState === "ending" || roundState === "matchover" || (tick - R.rStart > 7200)),
        url: url
      };
    })()`;
  while (!done && frameIdx < maxFrames) {
    const step = await page.evaluate((s) => window.__ev(s), stepSrc);

    if (step.url && !noVideo) {
      fs.writeFileSync(path.join(tmpDir, `f${String(frameIdx).padStart(5, "0")}.png`), Buffer.from(step.url.split(",")[1], "base64"));
      frameIdx++;
    } else if (noVideo) {
      frameIdx++;
    }
    done = step.done;
  }

  const endData = await page.evaluate(() => window.__ev(`({
    rec: window.__R_REC,
    exu: typeof EXU !== 'undefined' && EXU ? EXU.items : null,
    execPlan: teamTac.T ? teamTac.T._execPlan : null,
    endSnap: {
      winner: window.__R_REC.winner || null,
      winReason: window.__R_REC.winReason || null,
      bots: bots.map(function(b){ return { id: b.id, team: b.team, role: b.tRole || b.role, alive: b.alive, nades: Object.assign({}, b.nades) }; })
    }
  })`));

  await browser.close();

  if (!noVideo) {
    runFfmpeg(["-y", "-loglevel", "error", "-framerate", "16", "-i", path.join(tmpDir, "f%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-vf", "scale=1280:-2", outMp4]);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  const metaFull = Object.assign({}, init, { execPlan: endData.rec.bestExecPlan || endData.execPlan || init.execPlan });
  const finalObj = { meta: metaFull, rec: endData.rec, exu: endData.exu, endSnap: endData.endSnap, frames: frameIdx };
  fs.writeFileSync(outJson, JSON.stringify(finalObj, null, 2));
  fs.writeFileSync(outMd, renderChronologyMd(finalObj));
  console.log(`Recorded ${map} [${mode}] seed=${seed} round=${init.round}: frames=${frameIdx}, nades=${endData.rec.nades.length}, dets=${endData.rec.detonates.length} -> ${outMp4}`);
})();
