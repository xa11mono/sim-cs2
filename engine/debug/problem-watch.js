// [хозяева: probTick] Диагностика движения. Источники: выполненный шаг, исправление навигации и действующая задача.
// PROB.all — журнал матча. PROB.ev — короткое окно для рисования, не источник итогов.
var PROB_STALL_SEC = 5, PROB_STALL_MOVE = 25, PROB_TUG_SEC = 2, PROB_SHOW_SEC = 4, PROB_BLOCK_SEC = 8;
var PROB = {n: {stall: 0, nav: 0, tug: 0}, ev: [], s: {}, round: -1, match: -1};
function probReset(){
  PROB.n = {stall: 0, nav: 0, tug: 0}; PROB.sub = {}; PROB.ep = 0; PROB.seq = 0; PROB.all = []; PROB.ev = [];
  PROB.routeResets = [];
  PROB.s = {}; PROB.round = -1; PROB.match = -1; PROB.revision = 3;
}
function probTrace(b){
  var A = (typeof dlogOf === "function" ? dlogOf(b, "_dlogA") : []), a = A[A.length-1];
  return {task: b._task ? b._task.tag + " ур. " + b._task.lv : (b.post ? b.post.tag : null), walk: b._walkWhy || null, stop: b._stopWhy || null,
    look: b.lookReason || null, state: b.state, arb: a ? [a[0], a[2]] : null};
}
function probSync(){
  if(PROB.match !== matchNum || PROB.revision !== 3){ probReset(); PROB.match = matchNum; }
}
function probEvent(kind, b, text, sub, facts){
  var ep = kind === "stall" ? ++PROB.ep : null;
  var seq = PROB.seq || 0; PROB.seq = seq + 1;
  var row = {kind:kind, id:b.id, x:Math.round(b.baseX), y:Math.round(b.baseY), tick:tick, round:roundNum,
    text:text, sub:kind + "." + sub, ep:ep, why:probTrace(b), seq:seq, facts:facts};
  PROB.all.push(row); PROB.ev.push(row);
  if(PROB.all.length > 2500) PROB.all.splice(0, 500);
  if(PROB.ev.length > 400) PROB.ev.shift();
  PROB.n[kind]++;
  PROB.sub[row.sub] = (PROB.sub[row.sub] || 0) + 1;
  return row.seq;
}
function probState(b){ return PROB.s[b.id] || (PROB.s[b.id] = {round:roundNum}); }
// Ход сообщает попытку в точке, где уже известны результат и пройденное расстояние.
function probStep(b, blocked, target, fromX, fromY, fromZ){
  if(probTick.on === false || roundState !== "live") return;
  probSync();
  var s = probState(b);
  if(s.round !== roundNum) s = PROB.s[b.id] = {round:roundNum};
  s.stepTick = tick; s.blocked = blocked; s.progress = 0;
  // Точка detour служит обходу препятствия. Для продвижения сравниваем ноги с ближайшей точкой исходного пути.
  var goal = target;
  if(goal[3] === "detour"){
    var i = b.pathIdx;
    while(i < b.path.length && b.path[i][3] === "detour") i++;
    goal = b.path[i];
  }
  if(goal && (fromX !== b.baseX || fromY !== b.baseY || fromZ !== b.z)){
    var fromHeight = goal[2] == null || fromZ == null ? 0 : (fromZ-goal[2])/PX_UNITS;
    var toHeight = goal[2] == null || b.z == null ? 0 : (b.z-goal[2])/PX_UNITS;
    s.progress = DM.hypot3(fromX-goal[0],fromY-goal[1],fromHeight) -
      DM.hypot3(b.baseX-goal[0],b.baseY-goal[1],toHeight);
  }
  if(blocked){
    var at = s.stepTarget || (s.stepTarget = []);
    at[0] = target[0]; at[1] = target[1]; at[2] = target[2];
  }
}
function probNav(b, reason, from){
  if(probTick.on === false || roundState !== "live") return;
  var to = [b.baseX,b.baseY,b.z,b._area];
  if(from[0] === to[0] && from[1] === to[1] && from[2] === to[2]) return;
  probSync();
  probEvent("nav", b, "коррекция навигации: " + reason, reason, {from:from, to:to});
}
// I-10 читает сбросы непустого пути отдельно от эпизодов stall.
function probRouteReset(b, reason){
  if(probTick.on === false || roundState !== "live" || !b.path.length) return;
  probSync();
  PROB.routeResets.push({id:b.id, tick:tick, round:roundNum, reason:reason});
  if(PROB.routeResets.length > 2500) PROB.routeResets.splice(0, 500);
}
function probClose(s, reason){
  var row = s.stallRow || (s.stallSeq != null ? PROB.all[s.stallSeq] : null);
  if(row && row.facts){
    var facts = row.facts, f = s.samples;
    facts.bounds = [f.minX,f.minY,f.maxX,f.maxY];
    facts.activeTicks = f.activeTicks;
    facts.endTick = tick; facts.end = reason;
  }
  s.stallSeq = null; s.stallRow = null; s.samples = null;
}
// Три смены поста — описательное наблюдение. Контакт, бой и реальный бросок объясняют временное переключение.
function probReversal(b, s, busy){
  var p = b.post, tag = p && p.tag, prev = s.tags || (s.tags = []);
  if(!tag){ prev.length = 0; return; }
  var lastPost = prev[prev.length-1];
  if(!lastPost || lastPost.tag !== tag || lastPost.point[0] !== p.x || lastPost.point[1] !== p.y || lastPost.point[2] !== p.z){
    lastPost = {tag:tag, tick:tick, point:[p.x,p.y,p.z], interrupted:busy || /^contact(?::|$)/.test(tag)};
    prev.push(lastPost);
    var a = prev[0], mid = prev[1];
    if(prev.length === 3 && a.tag === tag && a.point[0] === p.x && a.point[1] === p.y && a.point[2] === p.z &&
       tick-mid.tick <= PROB_TUG_SEC*TICK_HZ &&
       !a.interrupted && !mid.interrupted && !lastPost.interrupted &&
       !(b._lastNade && b._lastNade.t >= mid.tick)){
      probEvent("tug", b, a.tag + " → " + mid.tag + " → " + tag, "postReversal", {posts:prev.map(function(x){ return {tag:x.tag, tick:x.tick, point:x.point}; })});
      prev.length = 0; prev.push(lastPost);
    } else if(prev.length === 3) prev.shift();
  } else if(busy) lastPost.interrupted = true;
}
function probTick(){
  if(probTick.on === false) return;
  probSync();
  if(PROB.round !== roundNum || roundState !== "live"){
    Object.keys(PROB.s).forEach(function(id){
      var s = PROB.s[id];
      if(roundState !== "live" || s.round !== roundNum){ probClose(s, "round"); delete PROB.s[id]; }
    });
    PROB.round = roundNum;
    if(roundState !== "live") return;
  }
  bots.forEach(function(b){
    var s = probState(b);
    if(!b.alive){ probClose(s, "death"); delete PROB.s[b.id]; return; }
    var busy = b.planting || b.defusing || b._climb || b._fall || b._jc || b._boost || b._sawEnemy || b._fc ||
      tick < (b.blindUntil||0) || tick < (b.throwUntil||0) || b._fireWaitT === tick ||
      (typeof intentConstraintHas === "function" && intentConstraintHas(b, "waitPop")) || (typeof intentConstraintHas === "function" && intentConstraintHas(b, "prePeekWait")) || tick < (b._smokeWait||0) || tick < (b._utilW||0);
    probReversal(b, s, !!busy);
    var p = b.post;
    if(!p || b.atPost){
      if(s.samples) probClose(s, "intent-ended");
      return;
    }
    var stallPaused = busy || b.state !== "patrol" || b.holding || (b._sbOff && !b._sbGo) ||
      DM.hypot(p.x-b.baseX,p.y-b.baseY) <= 40 || (s.stepTick === tick && s.blocked === "fire");
    var x = b.baseX, y = b.baseY, z = b.z, f = s.samples;
    if(f){
      f.minX = Math.min(f.minX,x); f.maxX = Math.max(f.maxX,x);
      f.minY = Math.min(f.minY,y); f.maxY = Math.max(f.maxY,y);
      if(s.stepTick === tick && f.lastTick !== tick) f.progress += s.progress;
      if(f.progress >= PROB_STALL_MOVE){
        probClose(s, "progress");
        f = null;
      }
    }
    if(stallPaused){
      if(f) f.lastTick = tick;
      return;
    }
    if(!f) f = s.samples = {tick:tick,lastTick:tick,activeTicks:0,progress:0,x:x,y:y,z:z,minX:x,maxX:x,minY:y,maxY:y,tasks:[],firstBlock:null};
    if(f.lastTick !== tick) f.activeTicks++;
    f.lastTick = tick;
    var last = f.tasks[f.tasks.length-1];
    if(!last || last[1] !== p.tag || last[2] !== p.x || last[3] !== p.y || last[4] !== p.z) f.tasks.push([tick,p.tag,p.x,p.y,p.z]);
    if(!f.firstBlock && s.stepTick === tick && s.blocked){
      f.firstBlock = {tick:tick, reason:s.blocked, target:s.stepTarget.slice(0,3), point:[x,y,z]};
    }
    if(s.stallSeq == null && f.activeTicks >= PROB_STALL_SEC*TICK_HZ){
      var block = f.firstBlock;
      s.stallSeq = probEvent("stall", b, block ? "нет продвижения: " + block.reason : "нет продвижения к посту; причина не подтверждена",
        block ? "blockedStep" : "unexplained", {fromTick:f.tick,endTick:null,from:[f.x,f.y,f.z], tasks:f.tasks,
          firstBlock:block, activeTicks:f.activeTicks, pathIdx:b.pathIdx, bounds:[f.minX,f.minY,f.maxX,f.maxY]});
      s.stallRow = PROB.all[PROB.all.length - 1];
    }
  });
}
