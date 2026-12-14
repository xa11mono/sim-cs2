// [хозяева: d3Frame, d3Tag] ========== Кадр Tactical 3D Rendering v1.0 ==========
function d3LookHeight(bot, target){
  if(target.aimHeight!=null) return target.aimHeight;
  // Контакт уточняет только стойку уже выбранной цели; до контакта прицел держится на уровне головы стоящего противника.
  var contact = bot._sawEnemy && bot._visible?.find(function(o){ return o.x===target.x && o.y===target.y && o.z===target.z; });
  return contact ? (contact.crouching ? VIS_EYE.crouch : VIS_EYE.stand - 2) : (VIS_EYE.stand - 2);
}
function d3BlendPose(a,b,t){
  return {...b, x:a.x+(b.x-a.x)*t, y:a.y+(b.y-a.y)*t,
    z:a.z+(b.z-a.z)*t, fz:a.fz+(b.fz-a.fz)*t,
    facing:a.facing+DM.wrapPi(b.facing-a.facing)*t};
}
function d3WorkerPose(bot, pose, enabled){
  if(!enabled) return pose;
  var hist=D3.workerPose || (D3.workerPose={}), entry=hist[bot.id];
  if(!entry || !bot.alive || tick<entry.tick || tick-entry.tick > FRAME_CATCHUP_MS/TICK_MS){
    hist[bot.id]={tick:tick,since:nowTs,duration:0,from:pose,to:pose};
    return pose;
  }
  var t=entry.duration ? Math.min(1,Math.max(0,(nowTs-entry.since)/entry.duration)) : 1;
  var current=d3BlendPose(entry.from,entry.to,t);
  if(tick===entry.tick) return current;
  // Защита от телепорта (смерть/респаун/отмотка/перенос) — не интерполируем через карту
  if(Math.hypot(pose.x-current.x, pose.y-current.y) > 120 || Math.abs(pose.z-current.z) > 80){
    hist[bot.id]={tick:tick,since:nowTs,duration:0,from:pose,to:pose};
    return pose;
  }
  // Продолжаем от положения на текущем кадре, даже если с прошлого
  // пакета не было отрисовки. При 1-тиковом шаге сглаживаем джиттер доставки Worker.
  var stepTicks=tick-entry.tick, span=stepTicks*TICK_MS;
  var from=d3BlendPose(current,pose,1-TICK_MS/span);
  var dtArr=nowTs-entry.since;
  var dur=stepTicks===1 && dtArr>TICK_MS && dtArr<TICK_MS*2.2 ? (TICK_MS*0.5+dtArr*0.5) : TICK_MS;
  hist[bot.id]={tick:tick,since:nowTs,duration:dur,from:from,to:pose};
  return from;
}
function d3Frame(opt){
  if(!D3.on || !D3.gl) return;
  opt = opt || {};
  var prev = D3.timeline;
  if(!prev || prev.match !== matchNum || prev.round !== roundNum || tick < prev.tick){
    D3.hist = {}; D3.corpse = {}; D3.pose = {};
    D3.fpP = null; D3.workerPose = null;
  }
  D3.timeline = {match: matchNum, round: roundNum, tick: tick};
  if(D3.shadowJob && typeof d3ShadowStep === "function") d3ShadowStep(6);

  var gl = D3.gl, c = gl.canvas, r = c.getBoundingClientRect();
  var Q = D3.QUALS[D3.qual] || D3.QUALS.balanced;
  var dprLim = (typeof PERF_CFG !== "undefined" && PERF_CFG.dprCap && PERF_CFG.dprCap !== "auto") ? (+PERF_CFG.dprCap || Q.dprMax) : Q.dprMax;
  var dpr = Math.min(dprLim, window.devicePixelRatio || 1);
  var cw = opt.w || r.width, ch = opt.h || r.height;
  var Wc = Math.max(1, Math.round(cw*dpr)), Hc = Math.max(1, Math.round(ch*dpr));
  if(c.width !== Wc || c.height !== Hc){ c.width = Wc; c.height = Hc; D3.dirty = true; }

  var cx = (cv.width/2 - view.panX)/view.scale, cy = (cv.height/2 - view.panY)/view.scale;
  var a0 = typeof navAt === "function" ? navAt(cx, cy, D3.tz) : null, zt = a0 ? a0.z : (D3.tz == null ? 0 : D3.tz);
  var dtTz = zt - (D3.tz == null ? zt : D3.tz);
  D3.tz = D3.tz == null ? zt : D3.tz + dtTz*0.08;
  var mode = opt.w ? "view" : D3.cam;
  if(mode === "auto") mode = d3AutoCam();
  var focusId0 = opt.focus || OBS.lock || OBS.id || plSelected;
  D3.mode = mode;
  var shotPitch = new Map();
  tracers.forEach(function(q){
    var age = tick - (q.rt ?? q.tk ?? -Infinity);
    if(!q.sid || age < 0 || age >= 4 || !Number.isFinite(q.z2-q.z1)) return;
    shotPitch.set(q.sid, Math.atan2((q.z2-q.z1)*D3_KZ, Math.hypot(q.x2-q.x1, q.y2-q.y1)));
  });

  if(mode === "fly" && !D3.drag && !paused){ D3.yawT += 0.0016; D3.pitchT = 0.88 + 0.12*Math.sin(performance.now()/9000); }
  var ease = 0.16;
  var dyaw = D3.yawT - D3.yaw; D3.yaw += dyaw*ease;
  var pT = D3.top ? 1.5 : D3.pitchT, dpitch = pT - D3.pitch; D3.pitch += dpitch*ease;

  var visH = cv.height/view.scale, dist = visH/(2*Math.tan(D3_FOV/2))*0.92, fov = D3_FOV;
  var tgt = [cx, D3.tz*D3_KZ, cy], cp = Math.cos(D3.pitch), sp = Math.sin(D3.pitch);
  var eye = [tgt[0] + Math.sin(D3.yaw)*cp*dist, tgt[1] + sp*dist, tgt[2] + Math.cos(D3.yaw)*cp*dist];
  const recId = !opt.w && window.movementRecorder?.active && window.movementRecorder.botId;
  const recBot = recId ? bots.find(b=>b.id === recId && b.alive) : null;
  if(recBot && !D3.player) mode = D3.mode = "fp";
  var fpb = recBot || ((mode === "fp" || mode === "chase") ? d3FpBot() : null), near = Math.max(1.2, dist*0.012), far = Math.max(3600, dist*6.5);
  D3.fpId = fpb ? fpb.id : null;

  var workerPose=WK.on && !paused && !opt.w;
  if(!workerPose) D3.workerPose=null;
  // Единая функция расчёта высоты ног бота в координатах сцены (без повторного подъёма в прыжке)
  var d3BotPos = function(b, alStep){
    if(workerPose) alStep=1;
    var bx = b.px + (b.x - b.px)*alStep, by = b.py + (b.y - b.py)*alStep;
    var boostZ = (b._boost && b._boost.top ? (b._boost.lift || 0) : 0);
    var rawZ = (b.z != null && !(b._area == null && b.z === 0 && !b._pmotion && !b._fall && !b._climb)) ? b.z : d3FloorNear(bx, by, null);
    var baseZ = rawZ + boostZ;
    var fz0 = d3FloorBelow(bx, by, baseZ + 2)*D3_KZ, bz = baseZ*D3_KZ;
    var CL = b._climb, clAir = CL && CL.jump ? (CL.air || 0) : 0;
    if(clAir > 0 && clAir < 1 && !b._pmotion){
      var dzCl = CL.from && CL.to ? Math.abs((CL.to.z - CL.from.z)*D3_KZ) : 0;
      bz += Math.max(0, 18.0 - dzCl*0.45) * 4 * clAir * (1 - clAir);
    }
    var JC = b._jc, jq = 0;
    if(JC && !b._pmotion){
      var jDur = JC.run ? 49 : 38;
      jq = Math.max(0, Math.min(1, (tick + alStep - JC.t) / jDur));
      if(jq > 0 && jq < 1 && Math.abs(bz - fz0) < 2.5){
        bz += 4 * jq * (1 - jq) * (JC.run ? 42 : 57) * D3_KZ;
      }
    }
    var facing = (b._visFacing != null) ? b._visFacing : (b.facing || 0);
    return d3WorkerPose(b,{x:bx,y:by,z:bz,fz:fz0,clAir:clAir,jq:jq,facing:facing},workerPose);
  };

  if(fpb){
    var al0 = Math.max(0, Math.min(1, accumulator / TICK_MS)), fpP0 = d3BotPos(fpb, al0), fx = fpP0.x, fy = fpP0.y;
    var ff = fpP0.facing;
    var eh = (fpb.crouching ? 46.0 : 64.0)*D3_KZ, ez = fpP0.z + eh;
    var firingPitch = shotPitch.get(fpb.id);
    var hasAimP = fpb._aimPitch != null || firingPitch != null;
    var lt = fpb.lookTarget;
    var aimed = lt?.z != null && Math.abs(DM.wrapPi(DM.atan2(lt.y-fy,lt.x-fx)-ff)) < D3_FP_AIM;
    var nowP = (tick+al0)/TICK_HZ, FP = D3.fpP;
    var resetPitch = !FP || FP.id !== fpb.id || nowP < FP.t || nowP - FP.t > 0.5;
    var pD = resetPitch ? 0 : FP.target;
    if(hasAimP){
      var ap0 = fpb._prevAimPitch != null ? fpb._prevAimPitch : fpb._aimPitch;
      var apI = fpb._aimPitch != null ? (paused ? fpb._aimPitch : ap0 + (fpb._aimPitch - ap0)*al0) : null;
      var rawP = firingPitch != null ? firingPitch : (-apI * Math.PI / 180);
      pD = Math.max(-1.48, Math.min(1.48, rawP));
    } else if(aimed){
      pD = Math.atan2((lt.z+d3LookHeight(fpb,lt))*D3_KZ-ez, Math.max(8,Math.hypot(lt.x-fx,lt.y-fy)));
    }
    if(resetPitch){
      FP = D3.fpP = {id:fpb.id,p:pD,target:pD,velocity:0,t:nowP};
    } else if(hasAimP){
      if(nowP > FP.t) FP.velocity = (pD-FP.p)/(nowP-FP.t);
      FP.p=pD; FP.target=pD; FP.t=nowP;
    } else {
      var dtP=Math.min(0.1,nowP-FP.t), errorP=pD-FP.p;
      var posture = (fpb.curSpeed || 0)*PX_UNITS >= 130 ? "moving" : "still";
      var profile = MAP.turnmodel?.pitchMotion?.[posture];
      var turns = MAP.turnmodel?.pitchTurns?.[posture];
      if(turns?.length){
        var angle = Math.abs(errorP)*180/Math.PI;
        var high = turns.findIndex(function(row){ return row[0]>=angle; });
        if(high<0) high = turns.length-1;
        var upper = turns[high], lower = high>0 ? turns[high-1] : profile ? [0,profile[0],profile[1]] : upper;
        var mix = upper===lower ? 0 : Math.min(1,(angle-lower[0])/(upper[0]-lower[0]));
        profile = [lower[1]+(upper[1]-lower[1])*mix,lower[2]+(upper[2]-lower[2])*mix];
      }
      if(profile){
        var accel=profile[1]*Math.PI/180, cap=profile[0]*Math.PI/180;
        var wish=Math.sign(errorP)*Math.min(cap,Math.sqrt(2*accel*Math.abs(errorP)));
        var velocity=Math.max(-cap,Math.min(cap,FP.velocity));
        var rate=velocity+Math.max(-accel*dtP,Math.min(accel*dtP,wish-velocity));
        var offset=(velocity+rate)*0.5*dtP;
        var nextPitch=Math.max(-1.48,Math.min(1.48,FP.p+offset));
        FP.p=nextPitch; FP.velocity=nextPitch===1.48 || nextPitch===-1.48 ? 0 : rate;
      } else {
        var stP=D3_FP_PRATE*dtP, dP=errorP*Math.min(1,dtP*D3_FP_PEASE);
        FP.p+=Math.max(-stP,Math.min(stP,dP));
      }
      FP.target=pD; FP.t=nowP;
    }
    tgt = [fx + Math.cos(ff)*Math.cos(FP.p)*100, ez + Math.sin(FP.p)*100, fy + Math.sin(ff)*Math.cos(FP.p)*100];
    eye = [fx, ez, fy];
    if(mode === "chase"){
      var M3c = m3(), back = 70, up2 = 18;
      for(var sc = 0; sc < 5 && M3c; sc++){
        var exx = fx - Math.cos(ff)*back, eyy = fy - Math.sin(ff)*back;
        if(m3Line(M3c, fx, fy, ez/D3_KZ + 4, exx, eyy, (ez + up2)/D3_KZ, "sight")) break;
        back *= 0.6; up2 *= 0.6;
      }
      eye = [fx - Math.cos(ff)*back, ez + up2, fy - Math.sin(ff)*back];
      if(!aimed && !hasAimP) tgt = [fx + Math.cos(ff)*90, ez - 6, fy + Math.sin(ff)*90];
      fov = 62*Math.PI/180;
    } else {
      fov = ((fpb._fpFov || D3.fpFov || 74))*Math.PI/180;
      if(D3.cam === "fp" && (D3.fpYaw || D3.fpPitch)){
        var dx0 = tgt[0] - eye[0], dy0 = tgt[1] - eye[1], dz0 = tgt[2] - eye[2], hl = Math.hypot(dx0, dz0) || 1;
        var ya = Math.atan2(dz0, dx0) + D3.fpYaw, pa = Math.max(-1.45, Math.min(1.45, Math.atan2(dy0, hl) + D3.fpPitch));
        tgt = [eye[0] + Math.cos(ya)*Math.cos(pa)*100, eye[1] + Math.sin(pa)*100, eye[2] + Math.sin(ya)*Math.cos(pa)*100];
      }
    }
    near = 1.2; far = 3400; dist = 380;
    if(mode === "chase") fpb = null;
    D3.fpId = fpb ? fpb.id : null;
  }
  if(mode === "spawn"){ var SC = d3SpawnCam(); if(SC){ eye = SC.eye; tgt = SC.tgt; fov = 60*Math.PI/180; near = 1.2; far = 3600; dist = 300; } }
  if(mode === "flythru"){ var FC = d3FlyThru(); if(FC){ eye = FC.eye; tgt = FC.tgt; fov = 70*Math.PI/180; near = 1.2; far = 3600; dist = 420; } }
  if(mode === "nade"){ var NC = d3NadeCam(); if(NC){ eye = NC.eye; tgt = NC.tgt; fov = 60*Math.PI/180; near = 1.0; far = 3600; dist = 260; } }
  if(mode === "target" && D3.targetCam){
    var tc = D3.targetCam, tz0 = (tc.z != null ? tc.z : d3FloorNear(tc.x, tc.y, null)) * D3_KZ;
    var ta = D3.yaw || 0.45, tp = Math.max(0.28, Math.min(1.25, D3.pitch || 0.58)), td = Math.max(70, Math.min(260, tc.dist || 135));
    tgt = [tc.x, tz0 + 18 * D3_KZ, tc.y];
    eye = [tgt[0] + Math.sin(ta)*Math.cos(tp)*td, tgt[1] + Math.sin(tp)*td, tgt[2] + Math.cos(ta)*Math.cos(tp)*td];
    fov = 62*Math.PI/180; near = 1.0; far = 3600; dist = td;
  }

  var manual = !opt.w && D3.player;
  if(manual){
    var at=performance.now(), frameDt=Math.min(100, at-manual.last);
    d3PlayerAdvance(manual, at);
    manual.eyeZ += (manual.motion.z-manual.eyeZ)*(1-Math.exp(-frameDt/45));
    eye = [manual.radar[0], (manual.eyeZ + (manual.duck ? 46 : 64))*D3_KZ, manual.radar[1]];
    var horizontal = Math.cos(manual.pitch)*100;
    tgt = [eye[0]+Math.cos(manual.yaw)*horizontal, eye[1]+Math.sin(manual.pitch)*100, eye[2]+Math.sin(manual.yaw)*horizontal];
    mode = D3.mode = "fp";
    fov = manual.fov*Math.PI/180; near = 1.2; far = 3400;
  }
  var camSettled = Math.abs(dyaw) < 1e-4 && Math.abs(dpitch) < 1e-4 && Math.abs(dtTz) < 0.05;
  if(!opt.w){
    var CS = D3.cs;
    var rm = typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var jumpCut = CS && ((CS.mode !== mode && (mode === "fp" || CS.mode === "fp")) || Math.hypot(eye[0] - CS.eye[0], eye[2] - CS.eye[2]) > 700);
    if(CS && CS.mode !== mode && !rm && !jumpCut) D3._camBlend = 20;
    var inBlend = (D3._camBlend || 0) > 0;
    if(inBlend) D3._camBlend--;
    var baseK = (mode === "view" && D3.cam === "view") ? 1 : (mode === "nade" ? 0.14 : mode === "flythru" ? 0.16 : mode === "spawn" ? 0.08 : mode === "target" ? 0.16 : mode === "fp" ? 1 : 0.12);
    var k3 = (rm || jumpCut) ? 1 : (inBlend ? Math.min(baseK, 0.18) : baseK);
    if(jumpCut && !rm && D3.gl && D3.gl.canvas){
      D3._camBlend = 0;
      var cvCut = D3.gl.canvas;
      cvCut.classList.remove("v3-cut");
      requestAnimationFrame(function(){ if(cvCut) cvCut.classList.add("v3-cut"); });
    }
    if(!CS || ((CS.mode !== mode || jumpCut) && k3 === 1)){
      CS = D3.cs = {eye: eye.slice(), tgt: tgt.slice(), fov: fov, mode: mode};
    } else {
      for(var ci = 0; ci < 3; ci++){
        var dEye = eye[ci] - CS.eye[ci], dTgt = tgt[ci] - CS.tgt[ci];
        if(Math.abs(dEye) > 0.01 || Math.abs(dTgt) > 0.01) camSettled = false;
        CS.eye[ci] += dEye*k3; CS.tgt[ci] += dTgt*k3;
      }
      if(Math.abs(fov - CS.fov) > 1e-4) camSettled = false;
      CS.fov += (fov - CS.fov)*k3; CS.mode = mode;
    }
    eye = CS.eye.slice(); tgt = CS.tgt.slice(); fov = CS.fov;
  }

  if(!opt.w && window.movementRecorder?.active){
    const bot = bots.find(b=>b.id === window.movementRecorder.botId);
    const cam = {eye:[eye[0],eye[2],eye[1]/D3_KZ], target:[tgt[0],tgt[2],tgt[1]/D3_KZ], mode};
    const geom = m3();
    if(geom){
      const world=(x,y)=>m3Game(geom,x,y);
      let support=null, shotAim=null;
      if(bot && Number.isFinite(bot.z)){
        const [x,y]=world(bot.x,bot.y);
        const contact=m3NadeTrace(geom,[x,y,bot.z+18],[x,y,bot.z+14],16);
        support=bot._pmotion?.onGround ?? !!(contact && contact.n[2]>0.7 && !bot._jc && !bot._climb?.jump);
        const shot=tracers.findLast(q=>q.sid===bot.id && (q.rt??q.tk)===tick &&
          [q.x1,q.x2,q.y1,q.y2,q.z1,q.z2].every(Number.isFinite));
        if(shot){
          const from=world(shot.x1,shot.y1), to=world(shot.x2,shot.y2);
          shotAim=[Math.atan2(to[1]-from[1],to[0]-from[0]),Math.atan2(shot.z2-shot.z1,Math.hypot(to[0]-from[0],to[1]-from[1]))];
        }
      }
      const step=bot && typeof PROB !== "undefined" ? PROB.s[bot.id] : null;
      const attempt=step?.stepTick===tick ? {blocked:step.blocked || null,moving:step.moving} : null;
      window.movementRecorder.frame(tick,manual,bot,cam,world,D3.fpId,TICK_HZ,support,shotAim,attempt);
    }
  }
  D3.tgt = tgt;
  var V = d3Look(eye, tgt);
  var Pm = d3Persp(fov, Wc/Hc, near, far), VP = d3Mul(Pm, V);
  D3.VP = VP; D3.W = cw; D3.H = ch; D3.eye = eye; D3.dist = dist; D3.noTags = !!opt.noTags || mode === "fp";
  if(!opt.w){
    var xc = D3.crossEl || (D3.crossEl = document.getElementById("v3Cross"));
    if(xc){ var on3 = mode === "fp" && (!!D3.fpId || !!manual); if(xc.hidden === on3) xc.hidden = !on3; }
  }

  // Пропуск перерисовки WebGL на паузе при статичной камере и неизменной сцене
  var labSig = (typeof NAI_BENCH !== "undefined" && NAI_BENCH.active)
    ? ((NAI_BENCH.lu ? NAI_BENCH.lu.id : (NAI_BENCH.combo ? NAI_BENCH.combo.id : "")) + ":" + (NAI_BENCH.showRef ? 1 : 0) + ":" + (NAI_BENCH.showSim ? 1 : 0) + ":" + (NAI_BENCH.focusSlotIdx || 0) + ":" + (NAI_BENCH.frameIdx || 0)) : "";
  var sig = [
    Wc, Hc, mode, D3.qual, D3.roofs?1:0, D3.foliage!==false?1:0, D3.coll?1:0, D3.wire?1:0, D3.xray?1:0,
    D3.finOn?1:0, D3.origOnly?1:0, D3.finEnv?1:0, D3.finBase?1:0,
    D3.visualState, D3.finishState, D3.shadow?D3.shadow.size:0, tick, roundNum, matchNum,
    Math.round(eye[0]*10), Math.round(eye[1]*10), Math.round(eye[2]*10),
    Math.round(tgt[0]*10), Math.round(tgt[1]*10), Math.round(tgt[2]*10),
    Math.round(fov*1000), fires.length, smokes.length, nadesInAir.length,
    bomb ? bomb.state : "", focusId0 || "", labSig
  ].join("|");
  if(paused && !manual && !D3.dirty && !D3.drag && !opt.w && camSettled && tracers.length === 0 && !(bomb && bomb.state === "dropped") && sig === D3.lastSig){
    return;
  }
  D3.dirty = false;
  D3.lastSig = sig;

  var th = D3.theme || (D3.theme = d3Theme()), cfg = th.cfg;
  var isPovSky = (mode === "fp" || mode === "chase" || mode === "nade" || mode === "flythru");
  var fog = isPovSky ? [1450, 4300] : [Math.max(900, dist*2.0), Math.max(2400, dist*4.8)];
  var fogAmt = isPovSky ? 0.17 : 0.25;
  var L = th.sunDir;

  gl.viewport(0, 0, Wc, Hc);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.disable(gl.CULL_FACE);

  // 1. Фон / Небо (для POV — вертикальный градиент + диск солнца, для Overview — нейтральный тёмный фон)
  var pSky = D3.pSky;
  gl.useProgram(pSky.p);
  gl.depthMask(false); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  var fwS = [tgt[0]-eye[0], tgt[1]-eye[1], tgt[2]-eye[2]], flS = Math.hypot(fwS[0], fwS[1], fwS[2]) || 1;
  fwS = [fwS[0]/flS, fwS[1]/flS, fwS[2]/flS];
  var rgS = [fwS[1]*0 - fwS[2]*1, fwS[2]*0 - fwS[0]*0, fwS[0]*1 - fwS[1]*0];
  var rlS = Math.hypot(rgS[0], rgS[1], rgS[2]) || 1; rgS = [rgS[0]/rlS, rgS[1]/rlS, rgS[2]/rlS];
  var upS = [rgS[1]*fwS[2] - rgS[2]*fwS[1], rgS[2]*fwS[0] - rgS[0]*fwS[2], rgS[0]*fwS[1] - rgS[1]*fwS[0]];
  var thFov = Math.tan(fov*0.5), asp = Wc/Hc;
  gl.uniform3fv(pSky.u.uFwd, fwS);
  gl.uniform3fv(pSky.u.uRgt, [rgS[0]*thFov*asp, rgS[1]*thFov*asp, rgS[2]*thFov*asp]);
  gl.uniform3fv(pSky.u.uUp, [upS[0]*thFov, upS[1]*thFov, upS[2]*thFov]);
  gl.uniform3fv(pSky.u.uSunDir, L);
  gl.uniform3fv(pSky.u.uSunLin, th.sunLin);
  gl.uniform3fv(pSky.u.uHorLin, th.skyHorizonLin);
  gl.uniform3fv(pSky.u.uZenLin, th.skyZenithLin);
  gl.uniform3fv(pSky.u.uOvBgLin, th.overviewBgLin);
  gl.uniform3fv(pSky.u.uOvBgTop, th.ovBgTopLin);
  gl.uniform3fv(pSky.u.uOvBgBot, th.ovBgBotLin);
  gl.uniform1f(pSky.u.uGradOn, (D3.finOn && !D3.origOnly) ? 1.0 : 0.0);
  gl.uniform1f(pSky.u.uIsPov, isPovSky ? 1.0 : 0.0);
  d3Attr(gl, pSky.aP, D3.skyBuf, 2);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if(pSky.aP >= 0) gl.disableVertexAttribArray(pSky.aP);
  gl.enable(gl.DEPTH_TEST); gl.depthMask(true);

  // 2. Основная визуальная геометрия карты (чанки, frustum culling, LOD с гистерезисом, статические тени)
  var drawCalls = 0, trisDrawn = 0, lodCounts = [0, 0, 0], chunksVis = 0;
  var showRoofs = (mode === "fp" || mode === "chase" || mode === "nade" || mode === "flythru" || D3.roofs);
  var showFoliage = (mode === "fp" || mode === "chase" || mode === "nade" || mode === "flythru" || D3.foliage !== false);
  var finActive = !!(D3.finOn && !D3.origOnly && D3.finish && D3.finish.chunks.length);
  var Vvis = D3.visual;
  if(Vvis && Vvis.chunks.length){
    if((D3.shadow || D3.shadowJob) && (D3.shadowRoofs !== showRoofs || D3.shadowFinKey !== d3FinishShadowKey())) d3BuildShadow(showRoofs);
    var pVis = D3.pVis;
    gl.useProgram(pVis.p);
    gl.uniformMatrix4fv(pVis.u.uVP, false, VP);
    gl.uniform2f(pVis.u.uOrg, Vvis.orgX, Vvis.orgZ);
    gl.uniform1f(pVis.u.uSc, Vvis.posScale);
    gl.uniform3fv(pVis.u.uEye, eye);
    gl.uniform3fv(pVis.u.uPal, th.palFlat);
    gl.uniform3fv(pVis.u.uSunDir, L);
    gl.uniform3fv(pVis.u.uSunLin, th.sunLin);
    gl.uniform3fv(pVis.u.uSkyLin, th.skyLin);
    gl.uniform3fv(pVis.u.uGndLin, th.groundLin);
    gl.uniform3fv(pVis.u.uFogLin, th.fogLin);
    gl.uniform4fv(pVis.u.uEdgeMin, Vvis.edgeMin);
    gl.uniform4fv(pVis.u.uEdgeMax, Vvis.edgeMax);
    var edgeSpan = Math.max(1, Vvis.edgeSpan);
    var edgeFade = cfg.edgeFade || [0.015, 0.16];
    gl.uniform2f(pVis.u.uEdgeFade, edgeSpan*edgeFade[0], edgeSpan*edgeFade[1]);
    gl.uniform3fv(pVis.u.uBackdrop, th.overviewBgLin);
    gl.uniform3fv(pVis.u.uBackdropTop, th.ovBgTopLin);
    gl.uniform3fv(pVis.u.uBackdropBot, th.ovBgBotLin);
    gl.uniform3fv(pVis.u.uHorizon, th.skyHorizonLin);
    gl.uniform3fv(pVis.u.uZenith, th.skyZenithLin);
    gl.uniform2f(pVis.u.uViewport, Wc, Hc);
    gl.uniform1f(pVis.u.uSkyView, isPovSky ? 1 : 0);
    gl.uniform1f(pVis.u.uSkyGradient, D3.finOn && !D3.origOnly ? 1 : 0);
    gl.uniform1f(pVis.u.uAmbStr, cfg.ambientStrength);
    gl.uniform1f(pVis.u.uDirStr, cfg.directStrength);
    gl.uniform1f(pVis.u.uShStr, cfg.shadowStrength);
    gl.uniform2fv(pVis.u.uFog, fog);
    gl.uniform1f(pVis.u.uFogAmt, fogAmt);

    gl.activeTexture(gl.TEXTURE0);
    if(D3.shadow && D3.shadow.tex){
      gl.bindTexture(gl.TEXTURE_2D, D3.shadow.tex);
      gl.uniformMatrix4fv(pVis.u.uLightVP, false, D3.shadow.lightVP);
      gl.uniform1f(pVis.u.uShadowOn, 1.0);
      gl.uniform1f(pVis.u.uPcf, Q.pcf ? 1.0 : 0.0);
      gl.uniform1f(pVis.u.uTexel, 1.0 / D3.shadow.size);
    } else {
      gl.bindTexture(gl.TEXTURE_2D, D3.dummyTex);
      gl.uniformMatrix4fv(pVis.u.uLightVP, false, VP);
      gl.uniform1f(pVis.u.uShadowOn, 0.0);
      gl.uniform1f(pVis.u.uPcf, 0.0);
      gl.uniform1f(pVis.u.uTexel, 0.001);
    }
    gl.uniform1i(pVis.u.uShadowMap, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,Vvis.navDistance);
    gl.uniform1i(pVis.u.uNavDistance,1);
    gl.uniform4fv(pVis.u.uNavBounds,Vvis.navBounds);
    var navFade = cfg.navFade || [48,190];
    gl.uniform2f(pVis.u.uNavFade,navFade[0]*Vvis.navDistanceScale,navFade[1]*Vvis.navDistanceScale);
    gl.activeTexture(gl.TEXTURE0);

    var fr = d3ExtractFrustum(VP);
    var fovK = Math.tan(D3_FOV*0.5) / Math.max(0.05, Math.tan(fov*0.5));
    var t01 = 440 * Q.lodBias, t12 = 960 * Q.lodBias;

    for(var ck = 0; ck < Vvis.chunks.length; ck++){
      var ch = Vvis.chunks[ck], ab = ch.aabb;
      if(!d3AabbInFrustum(fr, ab)) continue;
      chunksVis++;
      var dxC = Math.max(0, Math.max(ab[0] - eye[0], eye[0] - ab[3]));
      var dyC = Math.max(0, Math.max(ab[1] - eye[1], eye[1] - ab[4]));
      var dzC = Math.max(0, Math.max(ab[2] - eye[2], eye[2] - ab[5]));
      var cd = Math.hypot(dxC, dyC, dzC) / fovK;

      var lod = D3.chunkLod[ck] || 0;
      if(lod === 0){ if(cd > t01*1.12) lod = cd > t12*1.12 ? 2 : 1; }
      else if(lod === 1){ if(cd < t01*0.88) lod = 0; else if(cd > t12*1.12) lod = 2; }
      else { if(cd < t12*0.88) lod = cd < t01*0.88 ? 0 : 1; }
      D3.chunkLod[ck] = lod;
      lodCounts[lod]++;

      var draws = (!showRoofs && ch.hasRoof) ? ch.d0 : (lod === 0 ? ch.d0 : (lod === 1 ? ch.d1 : ch.d2));
      if(!draws || !draws.length) draws = ch.d1.length ? ch.d1 : ch.d0;
      if(!draws.length) continue;

      gl.bindVertexArray(ch.vao);
      for(var di = 0; di < draws.length; di++){
        var dr = draws[di];
        if(!showRoofs && (dr.isRoof & 1)) continue;
        if(!showFoliage && (dr.isRoof & 2)) continue;
        gl.drawElements(gl.TRIANGLES, dr.indexCount, gl.UNSIGNED_SHORT, dr.firstIndex * 2);
        drawCalls++;
        trisDrawn += (dr.indexCount / 3) | 0;
      }
    }

    // 2b. Map Finishing Layer (V3F1: стены завершения, контурные крыши, VPK-окружение, основание)
    if(finActive){
      var Ffin = D3.finish;
      gl.uniform2f(pVis.u.uOrg, Ffin.orgX, Ffin.orgZ);
      gl.uniform1f(pVis.u.uSc, Ffin.posScale);
      gl.uniform3fv(pVis.u.uPal, th.finishPalFlat);
      for(var fck = 0; fck < Ffin.chunks.length; fck++){
        var fch = Ffin.chunks[fck];
        if(!d3AabbInFrustum(fr, fch.aabb)) continue;
        var fdraws = fch.d0;
        if(!fdraws || !fdraws.length) continue;
        gl.bindVertexArray(fch.vao);
        for(var fdi = 0; fdi < fdraws.length; fdi++){
          var fdr = fdraws[fdi], lid = fdr.layerId;
          if(lid === 1 || lid === 2 || (lid === 5 && (isPovSky || !showRoofs))) continue;
          if(lid === 3 && (!D3.finEnv || (!showFoliage && (fdr.isRoof & 2)))) continue;
          if(lid === 4 && !D3.finBase) continue;
          if(lid === 3) gl.uniform1f(pVis.u.uFogAmt, Math.min(0.65, fogAmt + 0.25));
          else gl.uniform1f(pVis.u.uFogAmt, fogAmt);
          gl.uniform1f(pVis.u.uPcf, (D3.shadow && Q.pcf && lid !== 4) ? 1.0 : 0.0);
          gl.drawElements(gl.TRIANGLES, fdr.indexCount, gl.UNSIGNED_SHORT, fdr.firstIndex * 2);
          drawCalls++;
          trisDrawn += (fdr.indexCount / 3) | 0;
        }
      }
    }
    gl.bindVertexArray(null);
  }

  // 3. Диагностические слои (коллизии m3() и каркас — ВЫКЛЮЧЕНЫ по умолчанию!)
  if(D3.coll){
    var CM = d3BuildColl();
    if(CM && CM.cnt){
      var pW = D3.pW; gl.useProgram(pW.p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(pW.u.uVP, false, VP); gl.uniform3fv(pW.u.uEye, eye); gl.uniform3fv(pW.u.uL, L);
      gl.uniform3fv(pW.u.uProp, [0.22, 0.85, 0.96]); gl.uniform3fv(pW.u.uRock, [0.95, 0.65, 0.25]); gl.uniform3fv(pW.u.uGround, [0.35, 0.78, 0.45]);
      gl.uniform1f(pW.u.uA, Vvis ? 0.35 : 0.92);
      d3Attr(gl, pW.aP, CM.p, 3); d3Attr(gl, pW.aK, CM.k, 1);
      gl.drawArrays(gl.TRIANGLES, 0, CM.cnt);
      drawCalls++; trisDrawn += (CM.cnt / 3) | 0;
      if(pW.aK >= 0) gl.disableVertexAttribArray(pW.aK);
      if(pW.aP >= 0) gl.disableVertexAttribArray(pW.aP);
    }
  }
  if(D3.wire){
    var WD = d3EnsureWire();
    if(WD && WD.cnt && Vvis){
      var pWr = D3.pWire; gl.useProgram(pWr.p);
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniformMatrix4fv(pWr.u.uVP, false, VP);
      gl.uniform2f(pWr.u.uOrg, Vvis.orgX, Vvis.orgZ);
      gl.uniform1f(pWr.u.uSc, Vvis.posScale);
      gl.uniform4f(pWr.u.uC, 0.92, 0.96, 0.90, 0.35);
      gl.bindBuffer(gl.ARRAY_BUFFER, WD.vbo);
      if(pWr.aP >= 0){ gl.enableVertexAttribArray(pWr.aP); gl.vertexAttribPointer(pWr.aP, 3, gl.SHORT, false, 0, 0); }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, WD.ibo);
      gl.drawElements(gl.LINES, WD.cnt, gl.UNSIGNED_INT, 0);
      drawCalls++;
      if(pWr.aP >= 0) gl.disableVertexAttribArray(pWr.aP);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);
    }
  }

  D3.stats.drawCalls = drawCalls;
  D3.stats.trisDrawn = trisDrawn;
  D3.stats.lodCounts = lodCounts;
  D3.stats.chunksVisible = chunksVis;

  // 4. Динамические объекты, игроки, тени, дым, огонь, траектории
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  var pM = D3.pM; gl.useProgram(pM.p);
  gl.uniformMatrix4fv(pM.u.uVP, false, VP);
  gl.uniform3fv(pM.u.uEye, eye);
  gl.uniform3fv(pM.u.uL, L);
  gl.uniform3fv(pM.u.uSunLin, th.sunLin);
  gl.uniform3fv(pM.u.uSkyLin, th.skyLin);
  gl.uniform3fv(pM.u.uGndLin, th.groundLin);
  gl.uniform3fv(pM.u.uFogLin, isPovSky ? th.skyHorizonLin : th.overviewBgLin);
  gl.uniform1f(pM.u.uAmbStr, cfg.ambientStrength);
  gl.uniform1f(pM.u.uDirStr, cfg.directStrength);
  gl.uniform2fv(pM.u.uFog, fog);
  gl.uniform1f(pM.u.uFogAmt, fogAmt);

  var I = d3Model(0, 0, 0, 1, 1, 1);
  var draw = function(m, M4, tint, lit, soft, shDisc){
    gl.uniform1f(pM.u.uSoft, soft || 0);
    gl.uniform1f(pM.u.uShDisc, shDisc ? 1.0 : 0.0);
    if(pM.u.uHn) gl.uniform1i(pM.u.uHn, 0);
    gl.uniformMatrix4fv(pM.u.uM, false, M4 || I);
    gl.uniform4fv(pM.u.uTint, tint || [1, 1, 1, 1]);
    gl.uniform1f(pM.u.uLit, lit == null ? 1 : lit);
    d3Attr(gl, pM.aP, m.p, 3); d3Attr(gl, pM.aN, m.n, 3); d3Attr(gl, pM.aC, m.c, 4);
    gl.drawArrays(gl.TRIANGLES, 0, m.cnt);
    D3.stats.drawCalls++;
  };

  var al = Math.max(0, Math.min(1, accumulator / TICK_MS)), sz = Math.max(1.1, Math.min(2.4, dist/650)), LN = [];
  var line = function(a, b, ca, cb){ LN.push(a[0], a[1], a[2], ca[0], ca[1], ca[2], ca[3], b[0], b[1], b[2], cb[0], cb[1], cb[2], cb[3]); };

  // Мягкая контактная тень под контурным основанием (1 draw call из 2 треугольников, без SSAO/blur)
  if(finActive && D3.finBase && !isPovSky && D3.quad){
    var fb = D3.finish.mapBox;
    var bcx = (fb[0] + fb[3])*0.5, bcz = (fb[2] + fb[5])*0.5;
    var bsx = Math.max(200, (fb[3] - fb[0])*0.66), bsz = Math.max(200, (fb[5] - fb[2])*0.66);
    gl.depthMask(false);
    draw(D3.quad, d3Model(bcx, fb[1] - 0.6, bcz, bsx, 1.0, bsz), [0, 0, 0, 0.34], 0, 0, 1);
    gl.depthMask(true);
  }

  // Огонь рисуется из текущего состояния симуляции, включая восстановленный кадр повтора.
  fires.forEach(function(fr){
    var age = tick - fr.born;
    if(age < 0 || tick >= fr.until) return;
    var hint = fr.z == null ? null : fr.z + 18;
    var fade = Math.min(1, (fr.until - tick)/40);
    var inc = nadeCanonType(fr.type) === "inc";
    var cells = fr.flames;
    if(!cells || !cells.length) cells = [{dx:0, dy:0, r:fireRadiusNow(fr)}];
    gl.depthMask(false);
    cells.forEach(function(cell, i){
      var localAge = age - (cell.delay || 0);
      if(localAge < 0 || cell.r <= 0) return;
      var x = fr.x + cell.dx, y = fr.y + cell.dy;
      var z = (cell.z ?? d3FloorBelow(x, y, hint))*D3_KZ;
      var ramp = Math.min(1, (localAge + 1)/12), opacity = fade*ramp;
      var seed = fr.born*0.53 + i*7.1, flicker = 0.5 + 0.5*Math.sin(tick*0.42 + seed);
      var flame = inc ? [0.98, 0.56 + flicker*0.24, 0.18, opacity*0.58] : [1, 0.32 + flicker*0.30, 0.07, opacity*0.62];
      var size = Math.min(6, cell.r*0.33), height = (7 + 7*flicker)*ramp;
      draw(D3.disc, d3Model(x, z + 0.35, y, cell.r*ramp, 1, cell.r*ramp), [0.94, 0.32, 0.08, opacity*0.23], 0);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      draw(D3.capsule, d3Model(x, z + height*0.5, y, size, height*0.5, size), flame, 0, 1);
      draw(D3.sphere, d3Model(x, z + height*0.22, y, size*0.6, height*0.28, size*0.6), [1, 0.83, 0.35, opacity*0.48], 0, 1);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      var rise = ((localAge + i*11) % 42)/42, plume = size*(1 + rise);
      draw(D3.sphere, d3Model(x + rise*size, z + height + rise*14, y, plume, plume, plume),
        [0.19, 0.17, 0.15, opacity*rise*(1 - rise)*0.55], 0);
    });
    gl.depthMask(true);
  });

  var d3DrawNadeShape = function(nx, nz, ny, type, sc, rot){
    var m0 = function(ox, oy, oz, sx2, sy2, sz2){ return rot ? d3Rot(nx + ox, nz + oy, ny + oz, rot, sx2, sy2, sz2) : d3Model(nx + ox, nz + oy, ny + oz, sx2, sy2, sz2); };
    if(type === "molly"){
      draw(D3.capsule, m0(0, 0, 0, 0.95*sc, 1.85*sc, 0.95*sc), [0.68, 0.32, 0.08, 1], 0.75);
      draw(D3.box, m0(0, 1.85*sc, 0, 0.10*sc, 0.45*sc, 0.10*sc), [0.92, 0.85, 0.65, 1], 0.4);
      draw(D3.sphere, m0(0, 2.45*sc, 0, 0.26*sc, 0.32*sc, 0.26*sc), [1, 0.58, 0.14, 0.95], 0, 1);
    } else if(type === "inc"){
      draw(D3.capsule, m0(0, 0, 0, 1.05*sc, 1.55*sc, 1.05*sc), [0.34, 0.54, 0.78, 1], 0.8);
      draw(D3.box, m0(0, 0.55*sc, 0, 0.27*sc, 0.28*sc, 0.27*sc), [0.95, 0.42, 0.15, 1], 0.5);
      draw(D3.box, m0(0, 1.50*sc, 0, 0.14*sc, 0.22*sc, 0.14*sc), [0.22, 0.28, 0.36, 1], 0.7);
    } else if(type === "smoke"){
      draw(D3.capsule, m0(0, 0, 0, 1.05*sc, 1.7*sc, 1.05*sc), [0.62, 0.66, 0.62, 1], 0.7);
      draw(D3.box, m0(0, 0.52*sc, 0, 0.27*sc, 0.24*sc, 0.27*sc), [0.88, 0.9, 0.88, 1], 0.4);
    } else if(type === "he"){
      draw(D3.sphere, m0(0, 0.6*sc, 0, 0.42*sc, 0.48*sc, 0.42*sc), [0.28, 0.36, 0.24, 1], 0.7);
      draw(D3.box, m0(0, 0.65*sc, 0, 0.44*sc, 0.14*sc, 0.44*sc), [0.85, 0.28, 0.24, 1], 0.4);
    } else {
      draw(D3.capsule, m0(0, 0, 0, 0.95*sc, 1.55*sc, 0.95*sc), [0.86, 0.88, 0.92, 1], 0.7);
      draw(D3.box, m0(0, 0.48*sc, 0, 0.25*sc, 0.22*sc, 0.25*sc), [0.28, 0.58, 0.95, 1], 0.5);
    }
  };

  if(typeof groundWeapons !== "undefined") groundWeapons.forEach(function(G, gi){
    var gz = d3FloorBelow(G.x, G.y, G.z != null ? G.z + 12 : null)*D3_KZ, ang = ((gi * 1.9 + (G.t || 0) * 0.13) % 6.28);
    var isSniper = G.key === "AWP" || G.key === "SSG", isSmg = G.key === "MAC10" || G.key === "MP9" || G.key === "UMP" || G.key === "MP7" || G.key === "P90";
    var len = (isSniper ? 7.2 : isSmg ? 4.2 : 5.5), colW = isSniper ? [0.28, 0.42, 0.28, 1] : [0.34, 0.37, 0.42, 1];
    draw(D3.box, d3Rot(G.x, gz + 0.55, G.y, ang, len, 0.65, 0.55), colW, 0.7);
    draw(D3.box, d3Rot(G.x + Math.cos(ang)*len*0.42, gz + 0.7, G.y + Math.sin(ang)*len*0.42, ang, len*0.42, 0.28, 0.28), [0.66, 0.70, 0.76, 1], 0.5);
    draw(D3.box, d3Rot(G.x - Math.cos(ang)*len*0.18, gz + 0.35, G.y - Math.sin(ang)*len*0.18, ang, 0.85, 0.80, 0.44), [0.52, 0.38, 0.24, 1], 0.6);
  });
  if(roundState === "freeze" && typeof FREEZE_FX !== "undefined" && FREEZE_FX.length) FREEZE_FX.forEach(function(F){
    if(F.kind !== "drop" || F.delivered) return;
    var durD = F.dur || 54, pD = Math.max(0, Math.min(1, (tick - F.t) / durD));
    if(pD >= 1) return;
    var x0 = F.fx != null ? F.fx : 0, y0 = F.fy != null ? F.fy : 0, x1 = F.tx != null ? F.tx : x0, y1 = F.ty != null ? F.ty : y0;
    var wx = x0 + (x1 - x0)*pD, wy = y0 + (y1 - y0)*pD;
    var gzD = d3FloorBelow(wx, wy, null)*D3_KZ + 3.4*Math.sin(pD * Math.PI);
    var angD = Math.atan2(y1 - y0, x1 - x0) + pD*3.14;
    var isSnD = F.key === "AWP" || F.key === "SSG", lenD = isSnD ? 7.2 : 5.5;
    draw(D3.box, d3Rot(wx, gzD + 1.2, wy, angD, lenD, 0.65, 0.55), isSnD ? [0.35, 0.52, 0.34, 1] : [0.85, 0.68, 0.34, 1], 0.7);
  });

  if(typeof groundItems !== "undefined") groundItems.forEach(function(G, gi){
    var gz = d3FloorBelow(G.x, G.y, G.z != null ? G.z + 12 : null)*D3_KZ, ang = ((gi * 2.4 + (G.t || 0) * 0.17) % 6.28);
    if(G.kind === "nade"){ d3DrawNadeShape(G.x, gz + 0.45, G.y, G.key, 1.0, ang); }
    else if(G.kind === "kit"){
      draw(D3.box, d3Rot(G.x, gz + 0.7, G.y, ang, 2.2, 0.8, 1.4), [0.22, 0.66, 0.98, 1], 0.6);
      draw(D3.box, d3Rot(G.x, gz + 1.2, G.y, ang + 0.6, 1.5, 0.3, 0.4), [0.92, 0.96, 1, 1], 0.4);
    } else {
      draw(D3.box, d3Rot(G.x, gz + 0.55, G.y, ang, 2.5, 0.55, 0.48), [0.46, 0.49, 0.54, 1], 0.7);
    }
  });

  // Бомба (постоянный мировой масштаб 1.0, увеличивается только тактическое кольцо подсветки)
  var cb = D3.cBomb || (D3.cBomb = d3Hex(d3Tok("--bomb", "#ff5a4c")));
  if(bomb && (bomb.state === "dropped" || bomb.state === "planted" || bomb.state === "defused")){
    var bz = d3FloorBelow(bomb.x, bomb.y, bomb.z)*D3_KZ, pu = bomb.state === "planted" ? 0.5 + 0.5*Math.sin(tick*0.25) : 0.6 + 0.4*Math.sin(nowTs*0.008);
    draw(D3.box, d3Model(bomb.x, bz, bomb.y, 3.2, 1.5, 2.2), [0.22, 0.24, 0.19, 1], 0.9);
    draw(D3.box, d3Model(bomb.x - 0.8, bz + 1.5, bomb.y, 1.15, 0.24, 1.25), [0.08, 0.1, 0.07, 1], 0.4);
    var lc = bomb.state === "defused" ? D3.cCT : bomb.state === "dropped" ? [1, 0.82, 0.3] : cb;
    draw(D3.sphere, d3Model(bomb.x + 1.4, bz + 1.8, bomb.y, 0.55, 0.55, 0.55), [lc[0], lc[1], lc[2], 0.6 + 0.4*pu], 0);
    if(bomb.state === "dropped"){ gl.depthMask(false); var dr2 = (7 + 4*pu)*sz; draw(D3.ring, d3Model(bomb.x, bz + 0.5, bomb.y, dr2, 1, dr2), [1, 0.82, 0.3, 0.6*pu], 0); gl.depthMask(true); }
    if(bomb.state === "planted"){ gl.depthMask(false); var pr = (8 + 14*(1 - pu))*sz; draw(D3.ring, d3Model(bomb.x, bz + 0.5, bomb.y, pr, 1, pr), [cb[0], cb[1], cb[2], 0.48*pu], 0); gl.depthMask(true); }
  }
  if(bomb && bomb.state === "exploded" && bomb.explodeTick > 0 && tick - bomb.explodeTick < 3*TICK_HZ){
    var ea = (tick - bomb.explodeTick)/(3*TICK_HZ), ez2 = d3FloorBelow(bomb.x, bomb.y, bomb.z)*D3_KZ, er = 20 + 260*Math.sqrt(ea);
    gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    draw(D3.sphere, d3Model(bomb.x, ez2 + er*0.35, bomb.y, er*0.55, er*0.45, er*0.55), [1, 0.62, 0.3, 0.5*(1 - ea)], 0, 1);
    draw(D3.ring, d3Model(bomb.x, ez2 + 1, bomb.y, er, 1, er), [1, 0.75, 0.45, 0.65*(1 - ea)], 0);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true);
  }

  // Игроки CS2: постоянный мировой масштаб (28.8 standing / 21.6 crouching px, глаза 25.6 / 18.4 px)
  // sz используется ТОЛЬКО для читаемости тактического кольца, стрелки взгляда и смещения DOM-подписи!
  var seen = {}, focusId = focusId0, am = D3.agentMeshes, mOut = D3._tmpM || (D3._tmpM = new Float32Array(16));
  var poseMap = D3.pose || (D3.pose = {});
  var indSz = Math.max(0.88, Math.min(2.1, dist / 680));
  bots.forEach(function(b){
    var bp = d3BotPos(b, al), x = bp.x, y = bp.y, fz = bp.fz, z = bp.z, clAir = bp.clAir, jq = bp.jq;
    var col = b.team === "CT" ? D3.cCT : D3.cT;

    d3Hist(b, x, y, z);
    if(b.alive && D3.corpse[b.id]) delete D3.corpse[b.id];
    if(!b.alive){ d3Corpse(b, draw, col, z); return; }
    if(b.id === D3.fpId) return;
    if(mode === "fp" && eye && (x - eye[0])*(x - eye[0]) + (y - eye[2])*(y - eye[2]) < 26*26 && Math.abs(z - eye[1]) < 45) return;

    var lift = Math.max(0, z - fz);
    var ps = poseMap[b.id] || (poseMap[b.id] = {cr: b.crouching ? 1 : 0, aim: 0, land: 0, wasAir: false, stride: 0, lastT: tick + al});
    var dtT = Math.max(0, Math.min(4, (tick + al) - ps.lastT)); ps.lastT = tick + al;

    var inAir = (clAir > 0.02 && clAir < 0.98) || (jq > 0.02 && jq < 0.98) || lift > 3.2;
    if(ps.wasAir && !inAir) ps.land = 1.0;
    else if(b._jump && !b._jump.up && tick - b._jump.t >= 0 && tick - b._jump.t < 8) ps.land = Math.max(ps.land, 1 - (tick - b._jump.t)/8);
    ps.wasAir = inAir;
    ps.land *= Math.pow(0.74, dtT);
    if(ps.land < 0.01) ps.land = 0;

    var tCr = b.crouching ? 1 : 0;
    ps.cr += (tCr - ps.cr) * Math.min(1, 0.35 * Math.max(1, dtT));
    if(paused) ps.cr = tCr;

    var tAim = (b._sawEnemy || b.holding || (tick - (b.lastShotTick || -1e9) < 24)) ? 1 : 0;
    ps.aim += (tAim - ps.aim) * Math.min(1, 0.35 * Math.max(1, dtT));
    if(paused) ps.aim = tAim;

    var spd = b.curSpeed || 0;
    if(!inAir && spd > 0.8 && !paused) ps.stride += spd * (b.walking ? 0.011 : 0.015) * dtT;
    var swing = (!inAir && spd > 0.8) ? Math.min(1, spd / 4.2) * (b.walking ? 0.35 : 0.65) : 0;

    var isThrow = !!(b.nadeTask && b.nadeTask.runPh) || (b.throwUntil && tick < b.throwUntil);
    var cr = ps.cr, aim = ps.aim, land = ps.land;
    var hBody = 28.8 * (1 - cr) + 21.6 * cr; // фактическая мировая высота модели 28.8 (стоя) или 21.6 (сидя)

    var blind = tick < b.blindUntil ? Math.min(1, (b.blindUntil - tick)/64*0.5)*0.75 : 0;
    var tc = [col[0] + (1 - col[0])*blind, col[1] + (1 - col[1])*blind, col[2] + (1 - col[2])*blind, 1];
    var pantCol = b.team === "CT" ? [0.22 + 0.5*blind, 0.27 + 0.5*blind, 0.34 + 0.5*blind, 1] : [0.30 + 0.5*blind, 0.25 + 0.5*blind, 0.20 + 0.5*blind, 1];

    // Мягкая контактная тень строго на полу + индикатор игрока (маркер читаемости)
    gl.depthMask(false);
    var shRad = (lift > 2 ? Math.max(4.0, 6.8 - lift*0.05) : 6.8);
    var shAlpha = lift > 2 ? Math.max(0.08, 0.25 - lift*0.005) : 0.25;
    draw(D3.quad, d3Model(x, fz + 0.20, y, shRad, 1, shRad), [0, 0, 0, shAlpha], 0, 0, 1);

    var rc = b.id === focusId ? [1, 1, 1, 0.9] : [tc[0], tc[1], tc[2], 0.58];
    if(mode !== "fp") draw(D3.ring, d3Model(x, fz + 0.34, y, 7.2*indSz, 1, 7.2*indSz), rc, 0);
    gl.depthMask(true);
    if(lift > 3){ var wl = [1, 1, 1, 0.5]; line([x, fz + 0.5, y], [x, z, y], wl, wl); }

    var vf = bp.facing;
    var legPhase = Math.sin(ps.stride) * swing;
    var kneeFwd = 2.6 * cr + 1.8 * land + (inAir ? 2.4 : 0);
    var hipY = 15.8 - 7.1 * cr - 1.5 * land + (inAir ? 0.6 : 0);
    var torsoPitch = -(0.16 * cr + 0.08 * land + (swing > 0.35 ? 0.09 : 0) + (inAir ? 0.12 : 0) + 0.05 * aim);

    if(am){
      // --- 1. Ноги (левая z=-1.75, правая z=+1.75) ---
      var footYL = (inAir ? 3.2 : Math.max(0, Math.sin(ps.stride)*0.9*swing)) + 0.42*cr;
      var footYR = (inAir ? 2.2 : Math.max(0, -Math.sin(ps.stride)*0.9*swing)) + 0.42*cr;
      var footXL = (inAir ? -1.4 : Math.sin(ps.stride)*4.2*swing) - 0.8*cr;
      var footXR = (inAir ?  1.0 : -Math.sin(ps.stride)*4.2*swing) - 0.8*cr;
      if(dist < 1100){
        var knXL = footXL*0.45 + kneeFwd + Math.max(0, footXL)*0.25, knYL = footYL + (hipY - footYL)*0.52;
        var knXR = footXR*0.45 + kneeFwd + Math.max(0, footXR)*0.25, knYR = footYR + (hipY - footYR)*0.52;
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, footXL, footYL, -1.75, knXL, knYL, -1.75, 2.05), pantCol, 1);
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, knXL,   knYL,   -1.75, 0,    hipY, -1.75, 2.40), pantCol, 1);
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, footXR, footYR,  1.75, knXR, knYR,  1.75, 2.05), pantCol, 1);
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, knXR,   knYR,    1.75, 0,    hipY,  1.75, 2.40), pantCol, 1);
      } else {
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, footXL, footYL, -1.75, 0, hipY, -1.75, 2.25), pantCol, 1);
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, footXR, footYR,  1.75, 0, hipY,  1.75, 2.25), pantCol, 1);
      }

      // --- 2. Торс + бронежилет ---
      draw(b.team === "CT" ? am.ctTorso : am.tTorso, d3M4Part(mOut, x, z, y, vf, 0, hipY, 0, torsoPitch, 1, 1, 1), tc, 1);

      // --- 3. Голова + шлем / бандана ---
      var snT = Math.sin(-torsoPitch), csT = Math.cos(-torsoPitch);
      var neckX = snT * 9.0, neckY = hipY + csT * 9.0;
      var headMesh = b.team === "CT" ? (b.helmet ? am.ctHeadH : am.ctHeadB) : am.tHead;
      var headPitch = (b._aimPitch != null ? Math.max(-0.45, Math.min(0.45, -b._aimPitch*Math.PI/180)) : torsoPitch*0.2);
      draw(headMesh, d3M4Part(mOut, x, z, y, vf, neckX, neckY, 0, headPitch, 1, 1, 1), tc, 1);

      // --- 4. Руки и компактное оружие / бросок гранаты ---
      var shX = snT * 7.6, shY = hipY + csT * 7.6;
      var recoil = (tick - (b.lastShotTick || -1e9) < 4) ? -0.45 : 0;
      var wk = b.weapon && b.weapon.key;
      var isPistol = wk === "USP" || wk === "GLOCK" || wk === "DEAGLE" || wk === "P250" || wk === "FIVE7" || wk === "TEC9";
      var isKnife = !wk || wk === "KNIFE";
      var gunMesh = (wk === "AWP" || wk === "SSG") ? am.sniper : (wk === "MAC10" || wk === "MP9" || wk === "UMP" || wk === "MP7" || wk === "P90") ? am.smg : isPistol ? am.pistol : isKnife ? am.knife : am.rifle;

      if(isThrow){
        // Поза броска гранаты: левая рука в балансе вперёд, правая рука замахнута вверх-вперёд с гранатой
        var thPr = (b.throwUntil && tick < b.throwUntil) ? 1.0 : 0.0;
        var rhX = shX + (thPr ? 4.5 : -1.5), rhY = shY + (thPr ? 2.8 : 4.2);
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, shX, shY, -3.9, shX + 3.8, shY - 1.5, -2.0, 1.42), tc, 1);
        draw(am.limb, d3M4Bone(mOut, x, z, y, vf, shX, shY,  3.9, rhX, rhY, 2.2, 1.42), tc, 1);
        var ca0 = Math.cos(vf), sa0 = Math.sin(vf), rx0 = -sa0, rz0 = ca0;
        var gType = (b.nadeTask && b.nadeTask.type) || "smoke";
        d3DrawNadeShape(x + ca0*rhX + rx0*2.2, z + rhY, y + sa0*rhX + rz0*2.2, gType, 0.72, vf);
      } else {
        var gX = shX + 3.4 + recoil + 0.8*aim, gY = shY - 2.4 + 0.9*aim, gZ = 1.2;
        var fgX = gX + (isPistol || isKnife ? 0.6 : 3.2), fgY = gY - (isPistol ? 0.4 : 0.1), fgZ = isPistol ? 0.6 : 0.4;
        if(dist < 1100){
          draw(am.limb, d3M4Bone(mOut, x, z, y, vf, shX, shY, -3.9, fgX, fgY, fgZ, 1.42), tc, 1);
          draw(am.limb, d3M4Bone(mOut, x, z, y, vf, shX, shY,  3.9, gX,  gY,  gZ,  1.42), tc, 1);
        }
        draw(gunMesh, d3M4Part(mOut, x, z, y, vf, gX, gY, gZ, shotPitch.get(b.id) ?? -0.06*aim, 1, 1, 1), [1, 1, 1, 1], 0.85);
      }

      if(bomb && bomb.state === "carried" && bomb.carrier === b){
        draw(D3.box, d3M4Part(mOut, x, z, y, vf, snT*4.8 - csT*2.6, hipY + csT*4.8 + snT*2.6, 0, torsoPitch, 0.75, 2.0, 1.5), [0.92, 0.65, 0.22, 1], 0.75);
      }
    }

    if(mode !== "fp" && vf !== undefined){
      var ca = Math.cos(vf), sa = Math.sin(vf), r0 = 7.8*indSz, len = 4.4*indSz;
      var Mc = new Float32Array([ca*len, 0, sa*len, 0, 0, 1, 0, 0, -sa*len*0.9, 0, ca*len*0.9, 0, x + ca*r0, fz + 0.55, y + sa*r0, 1]);
      draw(D3.cone, Mc, [rc[0], rc[1], rc[2], 0.85], 0);
    }
    seen[b.id] = 1; if(!D3.noTags) d3Tag(b, x, z + hBody + 3.2*indSz, y, col);
  });

  var fb = focusId && bots.filter(function(o){ return o.id === focusId; })[0], Hh = fb && D3.hist[fb.id];
  if(Hh && Hh.length > 1){
    var hc = fb.team === "CT" ? D3.cCT : D3.cT;
    for(var hi2 = 1; hi2 < Hh.length; hi2++){
      var q0 = Hh[hi2-1], q1 = Hh[hi2], ha = 0.15 + 0.72*hi2/Hh.length;
      line([q0[0], q0[2] + 1, q0[1]], [q1[0], q1[2] + 1, q1[1]], [hc[0], hc[1], hc[2], ha], [hc[0], hc[1], hc[2], ha]);
      if(hi2 % 8 === 0){
        var qf = d3FloorBelow(q1[0], q1[1], q1[2]/D3_KZ + 2)*D3_KZ;
        if(q1[2] - qf > 2) line([q1[0], qf, q1[1]], [q1[0], q1[2], q1[1]], [1, 1, 1, 0.25*ha], [1, 1, 1, 0.4*ha]);
      }
    }
  }
  for(var id in D3.tagEls) if(!seen[id] || D3.noTags) D3.tagEls[id].style.display = "none";

  // Дым: 14-16 мягких объёмных клубов, приглушённо-серовато-оливковых, масштабированных под smokeRadiusNow
  gl.useProgram(pM.p); gl.depthMask(false);
  smokes.forEach(function(sm){
    if(tick < sm.born || tick >= sm.until) return;
    var rr = smokeRadiusNow(sm); if(rr < 2) return;
    var z0 = d3FloorBelow(sm.x, sm.y, sm.z == null ? null : sm.z+18);
    var fade = Math.min(1, (sm.until - tick)/64), zz = z0*D3_KZ, seed = sm.born*0.37 + sm.x*0.013;
    if(D3.mode !== "fp" && D3.tgt){
      var dt3 = Math.hypot(D3.tgt[0] - sm.x, D3.tgt[2] - sm.y);
      fade *= Math.max(0.32, Math.min(1, (dt3 - rr*0.5)/(rr*0.9)));
    }
    var HL = (sm.bholes || []).filter(function(q){ return q.until > tick; }).slice(-8), HA = [], HB = [];
    HL.forEach(function(q){ HA.push(q.x1, (q.z1 || z0 + 60)*D3_KZ, q.y1); HB.push(q.x2, (q.z2 || z0 + 60)*D3_KZ, q.y2); });
    var hdraw = draw;
    if(HL.length){
      while(HA.length < 24){ HA.push(0); HB.push(0); }
      hdraw = function(m, M4, tint, lit, soft){
        gl.uniform1f(pM.u.uSoft, soft || 0); gl.uniform1f(pM.u.uShDisc, 0.0);
        gl.uniform1i(pM.u.uHn, HL.length); gl.uniform1f(pM.u.uHr, SMOKE_HOLE.r / ((typeof MAP !== "undefined" && MAP.pxUnits) || 2.5));
        gl.uniform3fv(pM.u.uHa, new Float32Array(HA)); gl.uniform3fv(pM.u.uHb, new Float32Array(HB));
        gl.uniformMatrix4fv(pM.u.uM, false, M4); gl.uniform4fv(pM.u.uTint, tint); gl.uniform1f(pM.u.uLit, lit);
        d3Attr(gl, pM.aP, m.p, 3); d3Attr(gl, pM.aN, m.n, 3); d3Attr(gl, pM.aC, m.c, 4);
        gl.drawArrays(gl.TRIANGLES, 0, m.cnt); D3.stats.drawCalls++;
      };
    }
    var rrB = rr;
    hdraw(D3.disc, d3Model(sm.x, zz + 0.4, sm.y, rrB * 0.96, 1, rrB * 0.96), [0.58, 0.62, 0.58, 0.22 * fade], 0.35, 0.4);
    hdraw(D3.sphere, d3Model(sm.x, zz + rrB*0.46, sm.y, rrB*0.86, rrB*0.62, rrB*0.86), [0.76, 0.78, 0.74, 0.90*fade], 0.58, 0.35);
    for(var q = 0; q < 14; q++){
      var tier = q >= 9 ? 2 : (q >= 4 ? 1 : 0);
      var qa = d3R(seed + q*1.7)*Math.PI*2 + (tick - sm.born)*0.0014*(q % 2 ? 1 : -1);
      var qd = rrB*(tier === 2 ? 0.28 : tier === 1 ? 0.56 : 0.44);
      var qr = rrB*(tier === 2 ? 0.46 : tier === 1 ? 0.44 : 0.50);
      var qy = zz + rrB*(tier === 2 ? 0.84 : tier === 1 ? 0.54 : 0.32) + rrB*0.08*d3R(seed + q);
      hdraw(D3.sphere, d3Model(sm.x + Math.cos(qa)*qd, qy, sm.y + Math.sin(qa)*qd, qr, qr*0.78, qr), [0.80, 0.82, 0.78, 0.44*fade], 0.62, 0.88);
    }
  });
  gl.depthMask(true);

  // Гранаты в полёте
  var manualNades = manual ? manual.projectiles.map(n=>({x:n.radar[0],y:n.radar[1],z:n.p[2],type:n.type,born:n.born,trail:n.trail})) : null;
  (manualNades ? nadesInAir.concat(manualNades) : nadesInAir).forEach(function(n){
    var nc = n.type === "smoke" ? [0.76, 0.79, 0.75, 1] : n.type === "flash" ? [0.95, 0.96, 1, 1] : n.type === "he" ? [0.91, 0.35, 0.3, 1] : n.type === "inc" ? [0.46, 0.76, 1, 1] : [0.96, 0.58, 0.24, 1];
    var nz = (n.z != null ? n.z : d3FloorNear(n.x, n.y, null) + 40)*D3_KZ;
    d3DrawNadeShape(n.x, nz, n.y, n.type, 1.3*sz, (tick - (n.born||0))*0.28);
    var tr = n.trail || [];
    for(var i = 1; i < tr.length; i++){
      var a = (i/tr.length)*0.55, pa = tr[i-1], pb = tr[i];
      line([pa[0], (pa[2] || 0)*D3_KZ, pa[1]], [pb[0], (pb[2] || 0)*D3_KZ, pb[1]], [nc[0], nc[1], nc[2], a*0.8], [nc[0], nc[1], nc[2], a]);
    }
  });

  // Трассеры
  var TRC = [];
  var tracerOn = typeof showTracers === "undefined" || showTracers.checked;
  tracers.forEach(function(t){
    var age = (t.tk == null ? nowTs - t.born : (tick - t.tk + al)*TICK_MS);
    if(age < 0 || age > 260 || (!tracerOn && (t.sil || age >= 2*TICK_MS))) return;
    var z1 = t.z1 ?? (d3FloorNear(t.x1, t.y1, null) + D3_TR_SHOT);
    var z2 = t.z2 ?? z1;
    var k = 1 - age/260, tc2 = t.team === "CT" ? [0.56, 0.75, 0.94] : [0.96, 0.75, 0.38];
    var A3 = [t.x1, z1*D3_KZ, t.y1], B3 = [t.x2, z2*D3_KZ, t.y2];
    TRC.push([A3, B3, [tc2[0], tc2[1], tc2[2], 0.85*k], t.hit, t.sil ? 0 : Math.max(0, 1-age/(2*TICK_MS)), t.wb ? {m: t.wbMat, i: t.wbIn, o: t.wbOut, a: k} : null]);
  });
  if(TRC.length){
    gl.useProgram(pM.p); gl.depthMask(false); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    TRC.forEach(function(q){
      var A3 = q[0], B3 = q[1], dx = B3[0]-A3[0], dy = B3[1]-A3[1], dz = B3[2]-A3[2], L3 = Math.hypot(dx, dy, dz) || 1;
      var ux = dx/L3, uy = dy/L3, uz = dz/L3, sxv = [-uz, 0, ux], sl = Math.hypot(sxv[0], sxv[2]) || 1; sxv = [sxv[0]/sl, 0, sxv[2]/sl];
      var up3 = [uy*sxv[2] - uz*sxv[1], uz*sxv[0] - ux*sxv[2], ux*sxv[1] - uy*sxv[0]], w3 = 0.42;
      if(tracerOn){
        var tm = D3._trMat || (D3._trMat = new Float32Array(16));
        tm[0]=ux*L3/2; tm[1]=uy*L3/2; tm[2]=uz*L3/2; tm[3]=0;
        tm[4]=up3[0]*w3; tm[5]=up3[1]*w3; tm[6]=up3[2]*w3; tm[7]=0;
        tm[8]=sxv[0]*w3; tm[9]=sxv[1]*w3; tm[10]=sxv[2]*w3; tm[11]=0;
        tm[12]=A3[0] + dx/2; tm[13]=A3[1] + dy/2 - w3*0.5; tm[14]=A3[2] + dz/2; tm[15]=1;
        draw(D3.box, tm, q[2], 0);
      }
      if(q[4] > 0) draw(D3.sphere, d3Model(A3[0]+ux*7, A3[1]+uy*7, A3[2]+uz*7, 2.4, 1.8, 2.4), [1, 0.67, 0.22, q[4]*0.55], 0, 1);
      if(tracerOn && q[3]) draw(D3.sphere, d3Model(B3[0], B3[1], B3[2], 1.5, 1.5, 1.5), [1, 0.35, 0.3, q[2][3]], 0);
      var wbFx = q[5];
      if(wbFx && wbFx.i){
        var wm3 = String(wbFx.m || "");
        var wc3 = (wm3.indexOf("wood") >= 0 || wm3.indexOf("plywood") >= 0) ? [0.95, 0.68, 0.32, wbFx.a*0.8] : (wm3.indexOf("metal") >= 0 ? [0.7, 0.9, 1.0, wbFx.a*0.85] : [0.85, 0.88, 0.92, wbFx.a*0.75]);
        draw(D3.sphere, d3Model(wbFx.i.x, (wbFx.i.z != null ? wbFx.i.z*D3_KZ : A3[1]), wbFx.i.y, 1.3, 1.3, 1.3), wc3, 0, 1);
        if(wbFx.o) draw(D3.sphere, d3Model(wbFx.o.x, (wbFx.o.z != null ? wbFx.o.z*D3_KZ : B3[1]), wbFx.o.y, 1.1, 1.1, 1.1), wc3, 0, 1);
      }
    });
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true);
  }

  // Вспышки привязаны к высоте детонации, пыль HE остаётся у ближайшего пола.
  gl.useProgram(pM.p); gl.depthMask(false);
  nadeFx.forEach(function(fx){
    var age = tick - fx.born;
    if(age < 0 || age > 40) return;
    if(fx.type !== "he" && fx.type !== "flash" && fx.type !== "decoy") return;
    var ground = d3FloorBelow(fx.x, fx.y, fx.z == null ? null : fx.z+18)*D3_KZ;
    var fz = fx.z == null ? ground : fx.z*D3_KZ;
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    if(fx.type === "he"){
      if(age < 12){
        var flare = 1 - age/12, spread = 8 + age*1.1;
        draw(D3.sphere, d3Model(fx.x, fz + 2, fx.y, spread, spread*0.7, spread), [1, 0.53, 0.13, 0.40*flare], 0, 1);
        for(var i = 0; i < 10; i++){
          var a = d3R(fx.born + i*11.7)*Math.PI*2, r = age*(1.4 + 0.8*d3R(fx.x+i));
          draw(D3.sphere, d3Model(fx.x + Math.cos(a)*r, fz + age*1.1, fx.y + Math.sin(a)*r, 0.7, 0.9, 0.7),
            [1, 0.7, 0.32, 0.7*flare], 0, 1);
        }
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      var dust = Math.min(1, age/9)*(1 - age/41), size = 8 + age*0.48;
      draw(D3.sphere, d3Model(fx.x, Math.max(ground, fz-12) + 3 + age*0.12, fx.y, size, size*0.52, size),
        [0.35, 0.31, 0.26, 0.42*dust], 0, 0.85);
    } else if(fx.type === "flash" && age < 8){
      var pulse = 1 - age/8, radius = 4 + age*1.5;
      draw(D3.sphere, d3Model(fx.x, fz, fx.y, radius, radius, radius), [1, 0.99, 0.93, 0.8*pulse], 0, 1);
    } else if(fx.type === "decoy" && age < 8){
      draw(D3.sphere, d3Model(fx.x, fz + 1.5, fx.y, 3, 3, 3), [1, 0.80, 0.44, 0.62*(1 - age/8)], 0, 1);
    }
  });
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(true);

  if(typeof NAI_BENCH !== "undefined" && NAI_BENCH.draw3d) NAI_BENCH.draw3d(LN, draw, D3, d3Model);
  if(LN.length){
    var pL = D3.pL;
    gl.useProgram(pL.p);
    gl.uniformMatrix4fv(pL.u.uVP, false, VP);
    gl.uniform3fv(pL.u.uEye, eye);
    gl.uniform2fv(pL.u.uFog, fog);
    gl.uniform1f(pL.u.uFogAmt, D3.xray ? 0.0 : fogAmt);
    if(D3.xray) gl.disable(gl.DEPTH_TEST);
    var LA = new Float32Array(LN), np = LA.length/7, Pp = new Float32Array(np*3), Pc = new Float32Array(np*4);
    for(var li = 0; li < np; li++){ Pp[li*3] = LA[li*7]; Pp[li*3+1] = LA[li*7+1]; Pp[li*3+2] = LA[li*7+2]; for(var cc = 0; cc < 4; cc++) Pc[li*4+cc] = LA[li*7+3+cc]; }
    gl.bindBuffer(gl.ARRAY_BUFFER, D3.lines.p); gl.bufferData(gl.ARRAY_BUFFER, Pp, gl.DYNAMIC_DRAW); d3Attr(gl, pL.aP, D3.lines.p, 3);
    gl.bindBuffer(gl.ARRAY_BUFFER, D3.lines.c); gl.bufferData(gl.ARRAY_BUFFER, Pc, gl.DYNAMIC_DRAW); d3Attr(gl, pL.aC, D3.lines.c, 4);
    gl.drawArrays(gl.LINES, 0, np);
    if(D3.xray) gl.enable(gl.DEPTH_TEST);
    D3.stats.drawCalls++;
  }

  // Viewmodel гранаты в руке (POV)
  if(fpb && fpb._vmNade && fpb._vmNade.phase !== "throw"){
    var vm = fpb._vmNade, ph = vm.phase || "aim", pk = vm.k != null ? vm.k : 1;
    var fw = [tgt[0] - eye[0], tgt[1] - eye[1], tgt[2] - eye[2]], fl = Math.hypot(fw[0], fw[1], fw[2]) || 1;
    fw = [fw[0]/fl, fw[1]/fl, fw[2]/fl];
    var rt = [-fw[2], 0, fw[0]], rl = Math.hypot(rt[0], rt[2]) || 1; rt = [rt[0]/rl, 0, rt[2]/rl];
    var upv = [rt[1]*fw[2] - rt[2]*fw[1], rt[2]*fw[0] - rt[0]*fw[2], rt[0]*fw[1] - rt[1]*fw[0]];
    var fwdD = ph === "pull" ? 3.55 - 0.35*pk : 3.85, rgtD = ph === "pull" ? 1.48 + 0.22*pk : 1.38;
    var upD = ph === "equip" ? -1.45 + 0.65*pk : ph === "pull" ? -0.78 - 0.12*pk : -0.88;
    var vx = eye[0] + fw[0]*fwdD + rt[0]*rgtD + upv[0]*upD;
    var vy = eye[1] + fw[1]*fwdD + rt[1]*rgtD + upv[1]*upD;
    var vz = eye[2] + fw[2]*fwdD + rt[2]*rgtD + upv[2]*upD;
    gl.useProgram(pM.p); gl.clear(gl.DEPTH_BUFFER_BIT); gl.depthMask(true);
    draw(D3.capsule, d3Model(vx + rt[0]*0.28 - upv[0]*0.30 - fw[0]*0.42, vy + rt[1]*0.28 - upv[1]*0.30 - fw[1]*0.42, vz + rt[2]*0.28 - upv[2]*0.30 - fw[2]*0.42, 0.36, 0.52, 0.36), [0.22, 0.25, 0.28, 1], 0.7);
    var oy = vm.type === "molly" ? -0.22 : -0.05;
    d3DrawNadeShape(vx + upv[0]*oy, vy + upv[1]*oy, vz + upv[2]*oy, vm.type || "smoke", 0.44, (ph === "pull" ? 0.35*pk : 0.15));
  }
}

function d3Proj(x, y, z){
  var m = D3.VP, X = m[0]*x + m[4]*y + m[8]*z + m[12], Y = m[1]*x + m[5]*y + m[9]*z + m[13], W = m[3]*x + m[7]*y + m[11]*z + m[15];
  if(W <= 0.01) return null; return [(X/W*0.5 + 0.5)*D3.W, (0.5 - Y/W*0.5)*D3.H];
}

function d3Tag(b, x, y, z, col){
  var el = D3.tagEls[b.id];
  if(!el){
    var host = document.getElementById("v3Lab");
    el = document.createElement("div"); el.className = "v3-tag " + (b.team === "CT" ? "ct" : "t");
    el.innerHTML = '<span class="v3-wp"></span><b></b>'; host.appendChild(el); D3.tagEls[b.id] = el;
  }
  var cls = "v3-tag " + (b.team === "CT" ? "ct" : "t") + (OBS.lock === b.id ? " sel" : "");
  if(el.className !== cls) el.className = cls;
  var nm = nick(b.id); if(el._nm !== nm){ el._nm = nm; el.lastChild.textContent = nm; }
  var wk = b.weapon && b.weapon.key;
  if(el._wk !== wk){ el._wk = wk; var ic = wk && KF_ICON[wk]; el.firstChild.innerHTML = ic ? '<svg viewBox="' + ic.vb + '">' + ic.svg + '</svg>' : ""; }
  var p = d3Proj(x, y, z);
  if(!p || p[0] < -60 || p[1] < -40 || p[0] > D3.W + 60 || p[1] > D3.H + 40){ el.style.display = "none"; return; }
  el.style.display = ""; el.style.transform = "translate(" + p[0].toFixed(1) + "px," + p[1].toFixed(1) + "px) translate(-50%,-100%)";
  var zi = String(1000 - Math.round(Math.hypot(x - D3.eye[0], y - D3.eye[1], z - D3.eye[2])/4));
  if(el.style.zIndex !== zi) el.style.zIndex = zi;
}

// ---------- Управление ----------
(function(){
  var c = document.getElementById("cv3"), btn = document.getElementById("btn3d"); if(!c || !btn) return;
  btn.addEventListener("click", function(){ d3Toggle(!D3.on); if(btn.blur) btn.blur(); });
  var setScale = function(f){
    var cx = (cv.width/2 - view.panX)/view.scale, cy = (cv.height/2 - view.panY)/view.scale;
    view.scale = Math.max(0.15, Math.min(12, view.scale*f));
    view.panX = cv.width/2 - cx*view.scale; view.panY = cv.height/2 - cy*view.scale;
    D3.dirty = true; obsManual();
  };
  c.addEventListener("contextmenu", function(e){ e.preventDefault(); });
  c.addEventListener("wheel", function(e){
    e.preventDefault();
    D3.dirty = true;
    if(D3.cam === "fp"){ D3.fpFov = Math.max(30, Math.min(100, (D3.fpFov || 74) + (e.deltaY < 0 ? -5 : 5))); return; }
    setScale(e.deltaY < 0 ? 1.1 : 1/1.1);
  }, {passive: false});
  c.addEventListener("pointerdown", function(e){ if(D3.player) return; D3.drag = {x: e.clientX, y: e.clientY, b: e.button, moved: false}; c.setPointerCapture(e.pointerId); });
  c.addEventListener("pointermove", function(e){
    var d = D3.drag; if(!d) return;
    var dx = e.clientX - d.x, dy = e.clientY - d.y;
    if(Math.abs(dx) + Math.abs(dy) > 3) d.moved = true;
    if(!d.moved) return;
    d.x = e.clientX; d.y = e.clientY; D3.dirty = true;
    if((d.b === 2 || e.shiftKey) && D3.cam === "fp"){ D3.fpYaw = (D3.fpYaw || 0) + dx*0.005; D3.fpPitch = Math.max(-1.2, Math.min(1.2, (D3.fpPitch || 0) - dy*0.005)); return; }
    if((d.b === 2 || e.shiftKey) && !D3.lock){ D3.yawT -= dx*0.006; D3.top = false; D3.pitchT = Math.max(0.35, Math.min(1.5, D3.pitchT + dy*0.005)); return; }
    var k = 1/Math.max(0.15, Math.sin(D3.pitch)), cy = Math.cos(D3.yaw), sy = Math.sin(D3.yaw);
    view.panX += (dx*cy + dy*sy*k); view.panY += (-dx*sy + dy*cy*k); obsManual();
  });
  c.addEventListener("pointerup", function(e){
    var d = D3.drag; D3.drag = null; if(D3.player || !D3.VP || !d || d.moved || d.b !== 0) return;
    var r = c.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, best = null, bd = 22;
    bots.forEach(function(b){ if(!b.alive) return; var p = d3Proj(b.x, (b.z || 0)*D3_KZ + 12, b.y); if(!p) return; var dd = Math.hypot(p[0] - mx, p[1] - my); if(dd < bd){ bd = dd; best = b; } });
    if(best && D3.cam === "fp"){ D3.fpLock = best.id; D3.fpYaw = 0; D3.fpPitch = 0; D3.dirty = true; return; }
    if(best){
      plSelected = (plSelected === best.id ? null : best.id);
      playersUpdate();
      if(OBS.on){ OBS.lock = plSelected; OBS.manualUntil = 0; }
      D3.cs = null;
    } else OBS.lock = null;
    D3.dirty = true;
  });

  var tb = function(id, f){ var el = document.getElementById(id); if(el) el.addEventListener("click", function(ev){ D3.dirty = true; f.call(this, ev); }); };
  tb("v3Lock", function(){ D3.lock = !D3.lock; this.classList.toggle("on", D3.lock); this.title = D3.lock ? "Угол закреплён — нажми, чтобы снова поворачивать (ПКМ)" : "Закрепить угол камеры"; });

  var rfB = document.getElementById("v3Roofs");
  var rfSet = function(on){
    D3.roofs = !!on;
    if(rfB){ rfB.classList.toggle("on", D3.roofs); rfB.title = D3.roofs ? "Обзор: полная геометрия с крышами (нажми — без крыш)" : "Обзор: без крыш (нажми — показать крыши)"; }
    try{ localStorage.setItem("sim-3d-roofs", D3.roofs ? "1" : "0"); }catch(e){}
  };
  var rs0 = null; try{ rs0 = localStorage.getItem("sim-3d-roofs"); }catch(e){}
  rfSet(rs0 !== "0");
  tb("v3Roofs", function(){ rfSet(!D3.roofs); });

  var bindFin = function(id, key, lsKey, defVal, inv){
    var el = document.getElementById(id);
    if(!el) return;
    var sv = null; try{ sv = localStorage.getItem(lsKey); }catch(e){}
    var on = sv != null ? (sv === "1") : defVal;
    D3[key] = inv ? !!on : !!on;
    el.checked = !!on;
    el.addEventListener("change", function(){
      D3[key] = !!el.checked;
      try{ localStorage.setItem(lsKey, D3[key] ? "1" : "0"); }catch(e){}
      if(D3.gl && D3.visual) d3BuildShadow(D3.shadowRoofs !== undefined ? D3.shadowRoofs : D3.roofs);
      D3.dirty = true;
    });
  };
  bindFin("chk3dFin", "finOn", "sim-3d-fin", true, false);
  bindFin("chk3dOrigOnly", "origOnly", "sim-3d-origonly", false, true);
  bindFin("chk3dEnv", "finEnv", "sim-3d-finenv", true, false);
  bindFin("chk3dBase", "finBase", "sim-3d-finbase", true, false);

  var flB = document.getElementById("v3Foliage");
  var flSet = function(on){
    D3.foliage = !!on;
    if(flB){ flB.classList.toggle("on", D3.foliage); flB.title = D3.foliage ? "Обзор: декоративная растительность показана (в POV всегда видна)" : "Обзор: декоративная растительность скрыта (в POV всегда видна)"; }
    try{ localStorage.setItem("sim-3d-foliage", D3.foliage ? "1" : "0"); }catch(e){}
  };
  var fs0 = null; try{ fs0 = localStorage.getItem("sim-3d-foliage"); }catch(e){}
  flSet(fs0 !== "0");
  tb("v3Foliage", function(){ flSet(!D3.foliage); });

  var stB = document.getElementById("v3Style"), QLIST = ["performance", "balanced", "high"];
  var qSet = function(qName){
    if(!D3.QUALS[qName]) qName = "balanced";
    D3.qual = qName; D3.dirty = true;
    var qi = D3.QUALS[qName];
    if(stB){ stB.dataset.q = qi.badge; stB.title = "Качество: " + qi.name + " (нажми — следующее)"; stB.classList.toggle("on", qName === "high"); }
    try{ localStorage.setItem("sim-3d-qual", qName); }catch(e){}
    if(typeof perfSyncQual === "function") perfSyncQual(qName);
    if(D3.gl && D3.visual) d3BuildShadow(D3.shadowRoofs !== undefined ? D3.shadowRoofs : D3.roofs);
  };
  D3.setQual = qSet;
  var qs0 = null; try{ qs0 = localStorage.getItem("sim-3d-qual"); }catch(e){}
  qSet(qs0 && D3.QUALS[qs0] ? qs0 : "balanced");
  tb("v3Style", function(){ qSet(QLIST[(QLIST.indexOf(D3.qual) + 1) % QLIST.length]); });

  var camB = document.getElementById("v3Cam"), CAMS = [["auto", "авто: закупка — облёт спавна, раунд — от первого лица, гранаты, иногда общий вид"], ["view", "обзор"], ["flythru", "пролёт по карте"], ["fly", "облёт"], ["chase", "за спиной"], ["nade", "за гранатой"], ["fp", "от первого лица (игрок закреплён, ПКМ — свободный взгляд)"]];
  var camSet = function(m){
    if(m === "fp" && D3.cam !== "fp"){ D3.fpLock = D3.fpLock || D3.fpId || OBS.lock || OBS.id || plSelected; D3.fpYaw = 0; D3.fpPitch = 0; }
    D3.cam = m; D3.cs = null; D3.dirty = true;
    var fpB = document.getElementById("v3Fp"); if(fpB) fpB.classList.toggle("on", m === "fp");
    var k = CAMS.map(function(q){ return q[0]; }).indexOf(m);
    if(camB && k >= 0){ camB.title = "Камера: " + CAMS[k][1] + " (нажми — следующая)"; camB.classList.toggle("on", m !== "auto"); }
    try{ localStorage.setItem("sim-3d-cam", m); }catch(e){}
  };
  D3.setCam = camSet;
  var cs0 = null; try{ cs0 = localStorage.getItem("sim-3d-cam"); }catch(e){}
  camSet(CAMS.some(function(q){ return q[0] === cs0; }) ? cs0 : "auto");
  tb("v3Cam", function(){ var k = CAMS.map(function(q){ return q[0]; }).indexOf(D3.cam); camSet(CAMS[(k + 1) % CAMS.length][0]); });

  var xrB = document.getElementById("v3Xray");
  var xrSet = function(on){
    D3.xray = !!on;
    if(xrB){ xrB.classList.toggle("on", D3.xray); xrB.title = D3.xray ? "Рентген: видно траектории насквозь (в т.ч. в POV)" : "Рентген выключен"; }
    try{ localStorage.setItem("sim-3d-xray", D3.xray ? "1" : "0"); }catch(e){}
  };
  var xs = null; try{ xs = localStorage.getItem("sim-3d-xray"); }catch(e){}
  xrSet(xs === "1");
  tb("v3Xray", function(){ xrSet(!D3.xray); });

  var clB = document.getElementById("v3Coll");
  tb("v3Coll", function(){ D3.coll = !D3.coll; this.classList.toggle("on", D3.coll); });
  var wrB = document.getElementById("v3Wire");
  tb("v3Wire", function(){
    D3.wire = !D3.wire; this.classList.toggle("on", D3.wire);
    if(!D3.wire && D3.wireData && D3.gl){
      D3.gl.deleteBuffer(D3.wireData.vbo); D3.gl.deleteBuffer(D3.wireData.ibo); D3.wireData = null;
    }
  });

  tb("v3Fp", function(){ camSet(D3.cam === "fp" ? "auto" : "fp"); });
  tb("v3In", function(){ setScale(1.25); }); tb("v3Out", function(){ setScale(1/1.25); });
  tb("v3Rot", function(){ if(D3.lock) return; D3.yawT = Math.round((D3.yawT - Math.PI/2)/(Math.PI/2))*(Math.PI/2); });
  tb("v3Top", function(){ if(D3.lock) return; D3.top = !D3.top; this.classList.toggle("on", D3.top); if(!D3.top && D3.pitchT > 1.3) D3.pitchT = 0.95; });

  var saved = null; try{ saved = localStorage.getItem("sim-3d"); }catch(e){}
  if(saved === "1") d3Toggle(true);
})();


// Ручной режим хранит движение отдельно от состояния ботов.
function d3PlayerAdvance(p, now){
  p.elapsed += now-p.last; p.last = now;
  const geom = m3(), tickMs = 1000/NADE_P.TICK;
  if(!geom) return;
  const trace = nadeTraceFn();
  while(p.elapsed >= tickMs){
    p.elapsed -= tickMs;
    const keys = {w:p.keys.has("KeyW"), a:p.keys.has("KeyA"), s:p.keys.has("KeyS"), d:p.keys.has("KeyD"),
      ctrl:p.keys.has("ControlLeft") || p.keys.has("ControlRight"), space:p.jump};
    const walk = p.keys.has("ShiftLeft") || p.keys.has("ShiftRight");
    window.NAI_EXEC.playerMoveTick(p.motion, keys, -p.yaw, trace, NADE_P, walk, physicalPlayerNeighbors(geom,p.radar[0],p.radar[1],null));
    p.motionTick++;
    p.jump=false;
    p.radar=m3Radar(geom,p.motion.x,p.motion.y); p.duck=p.motion.crouch;
    if(p.projectiles.length){
      for(let i=p.projectiles.length-1;i>=0;i--){
        const n=p.projectiles[i], result=nadeStep(n,trace);
        n.radar=m3Radar(geom,n.p[0],n.p[1]);
        n.trail.push([...n.radar,n.p[2]]); if(n.trail.length>40) n.trail.shift();
        if(result){ p.lastThrow=`${n.type} · ${n.t.toFixed(2)} с · отскоки ${n.bounces.length}`; p.projectiles.splice(i,1); }
      }
    }
  }
  p.readout.textContent = `${(Math.hypot(p.motion.vx,p.motion.vy)).toFixed(0)} ед./с · ${p.radar[0].toFixed(1)}, ${p.radar[1].toFixed(1)}, ${p.motion.z.toFixed(1)} · Vz ${p.motion.vz.toFixed(1)}${p.projectiles.length ? ` · в полёте ${p.projectiles.length}` : (p.lastThrow ? ` · ${p.lastThrow}` : "")}`;
}

function d3PlayerSetup(){
  if(!new URLSearchParams(location.search).has("player")) return;
  const panel = document.createElement("div");
  panel.style.cssText="position:fixed;left:1rem;bottom:1rem;z-index:1000;background:#191e19;color:#fff;padding:.6rem;display:flex;align-items:center;gap:.65rem";
  panel.innerHTML='<button type="button">Управление игроком</button><label>FOV <input type="number" min="55" max="100" value="74" style="width:4em"></label><label>Мышь <input type="number" min="0.1" max="5" step="0.1" value="1" style="width:4em"></label><label>Граната <select><option value="smoke">Smoke</option><option value="flash">Flashbang</option><option value="he">HE</option><option value="molly">Molotov</option><option value="inc">Incendiary</option></select></label><output></output>';
  document.body.append(panel);
  const canvas = document.getElementById("cv3");
  const [fov,sensitivity] = panel.querySelectorAll("input");
  const button = panel.querySelector("button");
  if(!window.NAI_EXEC?.playerMoveTick){
    const script = document.createElement("script");
    script.src="/tools/nades_ai/lineup_exec.js";
    script.setAttribute("id","naiExecScript");
    button.disabled=true;
    script.onload=()=>{ button.disabled=!window.NAI_EXEC?.playerMoveTick; };
    script.onerror=()=>{ panel.querySelector("output").textContent="Не загружена физика движения"; };
    document.head.append(script);
  }
  button.addEventListener("click",function(){
    if(D3.player){ document.exitPointerLock(); return; }
    const spawn = bots.find(b=>b.alive && navAt(b.x,b.y,b.z));
    const output = panel.querySelector("output");
    if(!spawn){ output.textContent="Точка старта ещё не загружена"; return; }
    if(!D3.on) d3Toggle(true);
    if(!D3.gl){ output.textContent="WebGL недоступен"; return; }
    const start = navAt(spawn.x,spawn.y,spawn.z), geom = m3();
    if(!geom){ output.textContent="Коллизии карты ещё не загружены"; return; }
    const [wx,wy]=m3Game(geom,spawn.x,spawn.y), trace=nadeTraceFn();
    const floor=trace([wx,wy,start.z+24],[wx,wy,start.z-2],16);
    const z=floor && floor.n[2]>0.7 ? start.z+8-26*floor.f : start.z;
    canvas.requestPointerLock();
    const motion={x:wx,y:wy,z,vx:0,vy:0,vz:0,onGround:!!floor};
    D3.player={radar:[spawn.x,spawn.y],eyeZ:z,motion,yaw:spawn.facing||0,pitch:0,
      fov:Math.max(55,Math.min(100,Number(fov.value)||74)),motionTick:0,jump:false,projectiles:[],keys:new Set(),elapsed:0,last:performance.now(),readout:output};
    this.textContent="Выйти из управления";
  });
  document.addEventListener("pointerlockchange",()=>{
    if(document.pointerLockElement === canvas || !D3.player) return;
    D3.player=null; D3.dirty=true;
    panel.querySelector("button").textContent="Управление игроком";
  });
  document.addEventListener("pointerlockerror",()=>{
    D3.player=null; D3.dirty=true;
    panel.querySelector("button").textContent="Управление игроком";
    panel.querySelector("output").textContent="Браузер не захватил мышь";
  });
  document.addEventListener("mousemove",e=>{
    if(document.pointerLockElement !== canvas || !D3.player) return;
    const k=0.0022*Math.max(0.1,Math.min(5,Number(sensitivity.value)||1));
    window.movementRecorder?.mouse(e.movementX,e.movementY);
    D3.player.yaw+=e.movementX*k;
    D3.player.pitch=Math.max(-1.48,Math.min(1.48,D3.player.pitch-e.movementY*k));
  });
  document.addEventListener("mouseup", e=>{
    const p=D3.player, geom=m3();
    if(!p || document.pointerLockElement!==canvas || !geom || (e.button!==0 && e.button!==2)) return;
    const {x,y,z}=p.motion, type=panel.querySelector("select").value;
    const toDegrees=180/Math.PI;
    const launch=nadeLaunch({pos:[x,y,z],yaw:-p.yaw*toDegrees,pitch:-p.pitch*toDegrees,
      vel:[p.motion.vx,p.motion.vy,p.motion.vz],duck:p.duck,strength:e.button===0?1:0},nadeTraceFn());
    const n=nadeState(type,launch.p,launch.v);
    n.radar=m3Radar(geom,n.p[0],n.p[1]); n.born=tick; n.trail=[];
    p.projectiles.push(n);
  });
  const input = e=>{
    if(document.pointerLockElement !== canvas || !D3.player || !/^(Key[WASD]|Space|Shift(Left|Right)|Control(Left|Right))$/.test(e.code)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if(e.type === "keydown"){
      D3.player.keys.add(e.code);
      if(e.code === "Space" && !e.repeat) D3.player.jump=true;
    } else D3.player.keys.delete(e.code);
  };
  window.addEventListener("keydown",input,true); window.addEventListener("keyup",input,true);
  window.addEventListener("blur",()=>{ if(D3.player) D3.player.keys.clear(); });
}
window.addEventListener("DOMContentLoaded",d3PlayerSetup);

window.addEventListener("DOMContentLoaded",()=>{
  const query = new URLSearchParams(location.search);
  if(!query.has("player") && !query.has("recorder")) return;
  const script = document.createElement("script");
  script.src="/tools/motion/movement_recorder.js";
  script.onload=()=>window.installMovementRecorder({
    map:d3MapId(), bots:()=>bots,
    follow:id=>{ if(!D3.on) d3Toggle(true); D3.fpLock=id; D3.cam="fp"; D3.cs=null; D3._camBlend=0; D3.fpYaw=0; D3.fpPitch=0; D3.dirty=true; }
  });
  document.head.append(script);
});
