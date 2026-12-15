// [хозяева: intentArbiterMode, intentBeginPhase, intentCancelNade, intentCommitPhase, intentCompat, intentConstraintAdd, intentConstraintClear, intentConstraintHas, intentConstraintMeta, intentConstraintPrune, intentConstraintSet, intentConstraintUntil, intentDiagnostics, intentDropRoute, intentFlushTasks, intentMake, intentPropose, intentProposeFight, intentProposeMove, intentProposeNade, intentProposeRoute, intentProposeTask, intentProposeTeamPlan, intentReleaseFight, intentReleaseTask, intentResetMatch, intentResetRound, intentResolveChannel]
// Контракты и единый арбитр намерений (Этап 8.0 / 8.1, двухфазный IntentProposal).
// Все намерения и ограничения строго JSON-сериализуемы (никаких JS-замыканий, Map/Set или часов хоста).
var INTENT_MODE = "active";
var INTENT_CHANNELS = ["plan", "route", "task", "nade", "move", "fight", "look"];
var INTENT_SOURCE_RANK = {
  sandbox: 1,
  bomb: 2,
  fight: 3,
  igl: 4,
  exu: 5,
  tBrain: 6,
  ctBrain: 7,
  contact: 8,
  assist: 9,
  smoke: 10,
  nav: 11,
  lurker: 12,
  endgame: 13,
  role: 14
};
var INTENT_CHANNEL_COMPAT = {
  plan:  { plan: false, route: true,  task: true,  nade: true,  move: true,  fight: true,  look: true },
  route: { plan: true,  route: false, task: true,  nade: true,  move: true,  fight: true,  look: true },
  task:  { plan: true,  route: true,  task: false, nade: true,  move: true,  fight: true,  look: true },
  nade:  { plan: true,  route: true,  task: true,  nade: false, move: true,  fight: true,  look: true },
  move:  { plan: true,  route: true,  task: true,  nade: true,  move: false, fight: true,  look: true },
  fight: { plan: true,  route: true,  task: true,  nade: true,  move: true,  fight: false, look: true },
  look:  { plan: true,  route: true,  task: true,  nade: true,  move: true,  fight: true,  look: false }
};
var INTENT_CONSTRAINT_KEYS = {
  noNadeTask: true,
  avoidPeek: true,
  noPlant: true,
  stopPlant: true,
  waitPop: true,
  prePeekWait: true,
  roamSoundLock: true,
  weaponDraw: true,
  exposed: true,
  holdUntil: true,
  reposHold: true,
  tradeHold: true,
  fillHold: true,
  probeHold: true
};

var INTENT_STATE = null;

function intentEnsureState(){
  var tNow = typeof tick === "number" ? tick : 0;
  var rNow = typeof roundNum === "number" ? roundNum : 0;
  var mNow = typeof matchNum === "number" ? matchNum : 0;
  if(!INTENT_STATE || INTENT_STATE.match !== mNow){
    INTENT_STATE = {
      match: mNow,
      round: rNow,
      tick: tNow,
      seq: 0,
      proposals: {},
      constraints: {},
      committed: {},
      pendingReleases: {},
      batch: {
        active: false,
        phase: null,
        tick: tNow,
        round: rNow,
        releases: {},
        routeDrops: {},
        lastResolve: {}
      },
      activeStats: {
        proposed: 0,
        committed: 0,
        rejected: 0,
        coalescedReleases: 0,
        flushedReleases: 0,
        staleEpochRejected: 0,
        contractRejected: 0,
        nadeProposed: 0,
        nadeCommitted: 0,
        nadeRejected: 0,
        moveProposed: 0,
        fightProposed: 0,
        fightReleased: 0,
        planProposed: 0,
        planCommitted: 0,
        planRejected: 0
      },
      lastDecisions: []
    };
  }
  return INTENT_STATE;
}

function intentResetRound(){
  var st = intentEnsureState();
  st.round = typeof roundNum === "number" ? roundNum : 0;
  st.tick = typeof tick === "number" ? tick : 0;
  st.proposals = {};
  st.constraints = {};
  st.committed = {};
  st.pendingReleases = {};
  st.batch = {
    active: false,
    phase: null,
    tick: st.tick,
    round: st.round,
    releases: {},
    routeDrops: {},
    lastResolve: {}
  };
  st.lastDecisions = [];
  return st;
}

function intentResetMatch(){
  INTENT_STATE = null;
  return intentEnsureState();
}

function intentArbiterMode(){
  return INTENT_MODE;
}

function _intentHasFunction(val, depth){
  if(typeof val === "function") return true;
  if(!val || typeof val !== "object" || depth > 6) return false;
  if(Array.isArray(val)){
    for(var i = 0; i < val.length; i++){
      if(_intentHasFunction(val[i], depth + 1)) return true;
    }
    return false;
  }
  for(var k in val){
    if(Object.prototype.hasOwnProperty.call(val, k) && _intentHasFunction(val[k], depth + 1)) return true;
  }
  return false;
}

function _intentCurTick(){ return typeof tick === "number" ? tick : 0; }
function _intentCurRound(){ return typeof roundNum === "number" ? roundNum : 0; }

function _intentExpectedEpoch(botId, explicitTeam){
  var tm = explicitTeam || (/^T\d+$/.test(String(botId)) ? "T" : /^CT\d+$/.test(String(botId)) ? "CT" : (String(botId) === "TEAM:T" ? "T" : (String(botId) === "TEAM:CT" ? "CT" : null)));
  if(!tm || typeof teamTac === "undefined" || !teamTac || !teamTac[tm]) return null;
  return teamTac[tm].planEpoch != null ? teamTac[tm].planEpoch : 1;
}

/**
 * Создаёт и строго валидирует сериализуемое предложение IntentProposal.
 * При нарушении контракта возвращает { ok: false, why: "..." }.
 */
function intentMake(spec){
  if(!spec || typeof spec !== "object") return { ok: false, why: "invalid_spec" };
  var ch = String(spec.channel || "");
  if(INTENT_CHANNELS.indexOf(ch) < 0) return { ok: false, why: "invalid_channel:" + ch };
  var botId = spec.botId || spec.owner;
  if(!botId || typeof botId !== "string") return { ok: false, why: "missing_botId" };
  var kind = spec.kind;
  if(!kind || typeof kind !== "string") return { ok: false, why: "missing_kind" };
  var src = String(spec.source || "");
  if(!src) return { ok: false, why: "missing_source" };
  var pr = spec.priority;
  if(typeof pr !== "number" || !isFinite(pr)) return { ok: false, why: "invalid_priority" };

  if(_intentHasFunction(spec.payload, 0) || _intentHasFunction(spec.evidence, 0) || _intentHasFunction(spec.rejectAction, 0) || _intentHasFunction(spec.constraints, 0)){
    return { ok: false, why: "non_serializable_function" };
  }

  var tNow = _intentCurTick();
  var rNow = _intentCurRound();
  var createdTick = spec.createdTick != null ? +spec.createdTick : tNow;
  var ttl = spec.ttl != null ? +spec.ttl : null;
  var expiresTick = spec.expiresTick != null ? +spec.expiresTick : (ttl != null ? (createdTick + ttl) : (tNow + 96));
  if(ttl != null && ttl <= 0) return { ok: false, why: "expired_ttl" };
  if(expiresTick < tNow) return { ok: false, why: "expired_tick" };

  var roundVal = spec.round != null ? +spec.round : rNow;
  if(roundVal !== rNow) return { ok: false, why: "stale_round" };

  var expEp = spec.expectedEpoch != null ? spec.expectedEpoch : _intentExpectedEpoch(botId, spec.team);
  if(spec.epoch != null && expEp != null && spec.epoch !== expEp){
    return { ok: false, why: "stale_epoch" };
  }

  var subScore = typeof spec.subScore === "number" && isFinite(spec.subScore) ? spec.subScore : 0;
  var rejectAction = spec.rejectAction || null;
  if(rejectAction && (typeof rejectAction !== "object" || !rejectAction.kind || typeof rejectAction.kind !== "string")){
    return { ok: false, why: "invalid_rejectAction" };
  }
  var constraints = Array.isArray(spec.constraints) ? spec.constraints.slice() : [];
  for(var ci = 0; ci < constraints.length; ci++){
    var ck = String(constraints[ci]);
    if(!INTENT_CONSTRAINT_KEYS[ck]) return { ok: false, why: "unknown_constraint:" + ck };
  }

  var keyPart = "";
  if(!spec.id && spec.payload && typeof spec.payload === "object"){
    var kp = [];
    if(spec.payload.kind != null) kp.push(String(spec.payload.kind));
    if(spec.payload.site != null) kp.push(String(spec.payload.site));
    if(spec.payload.key != null) kp.push(String(spec.payload.key));
    if(spec.payload.tag != null && String(spec.payload.tag) !== String(kind)) kp.push(String(spec.payload.tag));
    if(spec.payload.pt && typeof spec.payload.pt.x === "number"){
      kp.push(Math.round(spec.payload.pt.x) + "," + Math.round(spec.payload.pt.y));
    }
    if(spec.payload.target && typeof spec.payload.target.x === "number"){
      kp.push(Math.round(spec.payload.target.x) + "," + Math.round(spec.payload.target.y));
    }
    if(spec.payload.exu != null) kp.push("exu:" + String(spec.payload.exu));
    if(spec.payload.luId != null) kp.push("lu:" + String(spec.payload.luId));
    if(spec.payload.bkey != null) kp.push("bk:" + String(spec.payload.bkey));
    if(ch === "move"){
      kp.push("n:" + (Array.isArray(spec.payload.pts) ? spec.payload.pts.length : 0));
      if(spec.payload.why != null) kp.push(String(spec.payload.why));
    }
    if(spec.payload.comboId != null) kp.push(String(spec.payload.comboId));
    if(kp.length) keyPart = "|" + kp.join(":");
  }
  var pid = spec.id ? String(spec.id) : (ch + "|" + botId + "|" + src + "|" + kind + keyPart);
  return {
    ok: true,
    proposal: {
      id: pid,
      owner: String(spec.owner || src),
      botId: botId,
      team: spec.team || null,
      source: src,
      channel: ch,
      kind: kind,
      priority: pr,
      subScore: subScore,
      epoch: spec.epoch != null ? spec.epoch : expEp,
      round: roundVal,
      createdTick: createdTick,
      expiresTick: expiresTick,
      ttl: ttl,
      evidence: spec.evidence || null,
      constraints: constraints,
      payload: spec.payload || null,
      requiresAck: !!spec.requiresAck,
      rejectAction: rejectAction
    }
  };
}

/**
 * Проверяет совместимость двух IntentProposal с учётом каналов, ограничений и эксклюзивности.
 * Возвращает { ok: boolean, why: string }.
 */
function intentCompat(propA, propB){
  if(!propA || !propB) return { ok: false, why: "null_proposal" };
  if(propA.botId !== propB.botId) return { ok: true, why: "different_targets" };
  if(propA.channel === propB.channel){
    return { ok: false, why: "same_channel:" + propA.channel };
  }
  var aC = propA.constraints || [], bC = propB.constraints || [];
  if((aC.indexOf("noNadeTask") >= 0 && propB.channel === "nade") || (bC.indexOf("noNadeTask") >= 0 && propA.channel === "nade")){
    return { ok: false, why: "constraint:noNadeTask" };
  }
  if((aC.indexOf("noPlant") >= 0 && propB.kind === "plantspot") || (bC.indexOf("noPlant") >= 0 && propA.kind === "plantspot")){
    return { ok: false, why: "constraint:noPlant" };
  }
  if((aC.indexOf("stopPlant") >= 0 && (propB.kind === "plantspot" || propB.kind === "defuse")) ||
     (bC.indexOf("stopPlant") >= 0 && (propA.kind === "plantspot" || propA.kind === "defuse"))){
    return { ok: false, why: "constraint:stopPlant" };
  }
  var row = INTENT_CHANNEL_COMPAT[propA.channel];
  if(!row || row[propB.channel] === false){
    return { ok: false, why: "channel_conflict:" + propA.channel + ":" + propB.channel };
  }
  return { ok: true, why: "compatible" };
}

function intentConstraintAdd(bOrId, key, untilTick, meta){
  if(!INTENT_CONSTRAINT_KEYS[String(key)]) return { ok: false, why: "unknown_constraint:" + key };
  if(_intentHasFunction(meta, 0)) return { ok: false, why: "non_serializable_meta" };
  var bid = typeof bOrId === "string" ? bOrId : (bOrId && bOrId.id);
  if(!bid) return { ok: false, why: "missing_botId" };
  var st = intentEnsureState();
  var tNow = _intentCurTick();
  var map = st.constraints[bid] || (st.constraints[bid] = {});
  map[key] = {
    key: String(key),
    until: untilTick != null ? +untilTick : (tNow + 64),
    round: _intentCurRound(),
    tick: tNow,
    meta: meta || null
  };
  return { ok: true, why: "added" };
}

function intentConstraintPrune(bOrId, tNow){
  var st = intentEnsureState();
  var nowT = tNow != null ? tNow : _intentCurTick();
  var rNow = _intentCurRound();
  var pruneId = function(bid){
    var map = st.constraints[bid];
    if(!map) return;
    for(var k in map){
      var c = map[k];
      if(!c || c.round !== rNow || nowT >= c.until) delete map[k];
    }
  };
  if(bOrId){
    var bid = typeof bOrId === "string" ? bOrId : bOrId.id;
    if(bid) pruneId(bid);
  } else {
    for(var id in st.constraints) pruneId(id);
  }
}

function intentConstraintHas(bOrId, key, tNow){
  var bid = typeof bOrId === "string" ? bOrId : (bOrId && bOrId.id);
  if(!bid) return false;
  var st = intentEnsureState();
  var map = st.constraints[bid];
  if(!map) return false;
  var c = map[String(key)];
  if(!c) return false;
  var nowT = tNow != null ? tNow : _intentCurTick();
  if(c.round !== _intentCurRound() || nowT >= c.until){
    delete map[String(key)];
    return false;
  }
  return true;
}

function intentConstraintSet(bOrId, key, untilTick, meta){
  var u = Number(untilTick) || 0;
  var tNow = _intentCurTick();
  if(!(u > tNow)){
    return intentConstraintClear(bOrId, key);
  }
  return intentConstraintAdd(bOrId, key, u, meta);
}

function intentConstraintUntil(bOrId, key, tNow){
  var bid = typeof bOrId === "string" ? bOrId : (bOrId && bOrId.id);
  if(!bid) return 0;
  var st = intentEnsureState();
  var map = st.constraints[bid];
  if(!map) return 0;
  var c = map[String(key)];
  if(!c) return 0;
  var nowT = tNow != null ? tNow : _intentCurTick();
  if(c.round !== _intentCurRound() || nowT >= c.until){
    delete map[String(key)];
    return 0;
  }
  return c.until;
}

function intentConstraintMeta(bOrId, key, tNow){
  var bid = typeof bOrId === "string" ? bOrId : (bOrId && bOrId.id);
  if(!bid) return null;
  var st = intentEnsureState();
  var map = st.constraints[bid];
  if(!map) return null;
  var c = map[String(key)];
  if(!c) return null;
  var nowT = tNow != null ? tNow : _intentCurTick();
  if(c.round !== _intentCurRound() || nowT >= c.until){
    delete map[String(key)];
    return null;
  }
  return c.meta || null;
}

function intentConstraintClear(bOrId, key){
  var bid = typeof bOrId === "string" ? bOrId : (bOrId && bOrId.id);
  if(!bid) return { ok: false, why: "missing_botId" };
  var st = intentEnsureState();
  var map = st.constraints[bid];
  if(map && Object.prototype.hasOwnProperty.call(map, String(key))){
    delete map[String(key)];
  }
  return { ok: true, why: "cleared" };
}

function intentPropose(targetOrSpec, maybeSpec){
  var spec = maybeSpec ? Object.assign({}, maybeSpec, { botId: typeof targetOrSpec === "string" ? targetOrSpec : (targetOrSpec && targetOrSpec.id) }) : targetOrSpec;
  var mk = intentMake(spec);
  if(!mk.ok) return mk;
  var st = intentEnsureState();
  var p = mk.proposal;
  var tNow = _intentCurTick();
  if(st.tick !== tNow){
    st.tick = tNow;
    st.proposals = {};
  }
  var byBot = st.proposals[p.botId] || (st.proposals[p.botId] = {});
  var arr = byBot[p.channel] || (byBot[p.channel] = []);
  arr.push(p);
  return { ok: true, id: p.id, queued: arr.length };
}

function _intentCompare(propA, propB){
  if(propB.priority !== propA.priority) return propB.priority - propA.priority;
  if(propB.subScore !== propA.subScore) return propB.subScore - propA.subScore;
  var ra = INTENT_SOURCE_RANK[propA.source] || 99;
  var rb = INTENT_SOURCE_RANK[propB.source] || 99;
  if(ra !== rb) return ra - rb;
  if(propA.kind !== propB.kind) return propA.kind < propB.kind ? -1 : 1;
  return propA.id < propB.id ? -1 : (propA.id > propB.id ? 1 : 0);
}

/**
 * Детерминированно выбирает победителя в канале для конкретного бота/команды.
 * Результат инвариантен к порядку поступления предложений в буфер тика.
 */
function intentResolveChannel(targetOrId, channel, opts){
  opts = opts || {};
  var bid = typeof targetOrId === "string" ? targetOrId : (targetOrId && targetOrId.id);
  if(!bid) return { ok: false, why: "missing_botId", winner: null, rejected: [] };
  var st = intentEnsureState();
  var tNow = opts.tick != null ? opts.tick : _intentCurTick();
  var rNow = opts.round != null ? opts.round : _intentCurRound();
  var raw = Array.isArray(opts.proposals) ? opts.proposals.slice() : ((st.proposals[bid] && st.proposals[bid][channel]) ? st.proposals[bid][channel].slice() : []);
  if(opts.incumbent) raw.push(opts.incumbent);
  var valid = [], invalid = [];

  for(var i = 0; i < raw.length; i++){
    var p = raw[i];
    if(!p){ continue; }
    if(p.round !== rNow){ invalid.push({ proposal: p, why: "stale_round" }); continue; }
    if(p.expiresTick < tNow){ invalid.push({ proposal: p, why: "expired_tick" }); continue; }
    var expEp = opts.expectedEpoch != null ? opts.expectedEpoch : _intentExpectedEpoch(bid, p.team);
    if(p.epoch != null && expEp != null && p.epoch !== expEp){
      invalid.push({ proposal: p, why: "stale_epoch" });
      continue;
    }
    valid.push(p);
  }

  if(!valid.length){
    invalid.sort(function(a, c){
      var ia = (a.proposal && a.proposal.id) || "", ic = (c.proposal && c.proposal.id) || "";
      return ia < ic ? -1 : (ia > ic ? 1 : 0);
    });
    return { ok: false, why: invalid.length ? "all_invalid" : "empty", winner: null, rejected: invalid };
  }

  valid.sort(_intentCompare);
  var winner = valid[0];
  var rejected = invalid.slice();
  for(var j = 1; j < valid.length; j++){
    rejected.push({ proposal: valid[j], why: "outranked_by:" + winner.id });
  }
  rejected.sort(function(a, c){
    var ia = (a.proposal && a.proposal.id) || "", ic = (c.proposal && c.proposal.id) || "";
    return ia < ic ? -1 : (ia > ic ? 1 : 0);
  });
  st.committed[bid] = st.committed[bid] || {};
  st.committed[bid][channel] = { id: winner.id, kind: winner.kind, priority: winner.priority, tick: tNow, source: winner.source };
  return { ok: true, why: "resolved", winner: winner, rejected: rejected, total: raw.length };
}

function intentDiagnostics(){
  var st = intentEnsureState();
  return {
    mode: INTENT_MODE,
    match: st.match,
    round: st.round,
    tick: st.tick,
    activeStats: st.activeStats,
    pendingReleases: st.pendingReleases ? Object.keys(st.pendingReleases).length : 0,
    activeConstraintsBots: Object.keys(st.constraints).length
  };
}

function _intentInferTaskSource(tag){
  var s = String(tag || "");
  if(/^(flee|defuse|stopplant|antidefuse|plantspot|fetch|fetchCover|bombWait|coverplant|bombEscort)$/.test(s)) return "bomb";
  if(s === "lineup:exec") return "exu";
  if(/^(lineup|smokeWait|smokeLine|utilWait|utilHold)/.test(s) || /^stage[AB]:lu$/.test(s)) return "smoke";
  if(/^(contact|tradeR|repos:|after:)/.test(s)) return "fight";
  if(/^(retake|gather|rotate|postplant|bombwatch|stage|fill|flank)/.test(s)) return "igl";
  if(/^lurk/.test(s)) return "lurker";
  if(/^(endhunt|hunt|clutch)/.test(s)) return "endgame";
  if(/^route:/.test(s)) return "nav";
  return "role";
}

function _intentLogTaskResult(b, wasTag, reqTag, R, pt, logSrc){
  if(!b) return;
  var r = !!(R && R.ok);
  var cur = b._task ? " (уровень " + b._task.lv + ")" : "";
  var actualTag = b.post ? b.post.tag : reqTag;
  if(r && actualTag !== wasTag && typeof dlog === "function"){
    dlog(b, "место", "задача «" + actualTag + "»" + cur + (wasTag ? " вместо «" + wasTag + "»" : "") + " — " + (pt ? calloutName(pt.x, pt.y) : "без точки"));
  } else if(!r && typeof dlog === "function"){
    var busy = String(b._task ? b._task.tag : (b.post && b.post.tag));
    dlog(b, "место", "отказ «" + reqTag + "»: занят «" + busy + "»" + cur, undefined, /^[^»]+$/.test(String(reqTag)) && /^[^»]+$/.test(busy) ? { ask: String(reqTag), busy: busy } : null);
  }
  if((!r || actualTag !== wasTag) && typeof dlog === "function"){
    dlog(b, "арбитр", "заявка «" + reqTag + "» ур. " + (R && R.lv) + ": " + (r ? "да" : "нет") + " — " + ((R && R.why) || "?"), "_dlogA");
  }
  if(typeof DLOG !== "undefined" && DLOG && DLOG.dec && DLOG.dec.on && DLOG.decTask){
    DLOG.decTask(b, wasTag, reqTag, R, logSrc || "intentProposeTask");
  }
}

/**
 * Активный арбитр задачи / поста бота (канал "task", Этап 8.0.2).
 * Схлопывает отложенное снятие задачи (pendingRelease) в единую атомарную смену prevTag -> newTag,
 * проверяет контракт IntentProposal (epoch, ttl, constraints, serializable) и коммитит через setPostDo.
 */
function _intentBuildTaskIncumbent(b){
  if(!b || !b._task || typeof taskAlive !== "function" || !taskAlive(b)) return null;
  var T = b._task;
  return {
    id: "incumbent|task|" + b.id + "|" + String(T.tag || ""),
    owner: "incumbent",
    botId: b.id,
    team: b.team,
    source: _intentInferTaskSource(T.tag),
    channel: "task",
    kind: String(T.tag || ""),
    priority: T.lv != null ? T.lv : 1,
    subScore: 1000,
    epoch: T.epoch != null ? T.epoch : null,
    round: T.round != null ? T.round : _intentCurRound(),
    createdTick: T.t0 != null ? T.t0 : _intentCurTick(),
    expiresTick: (T.t != null ? T.t : _intentCurTick()) + 96,
    ttl: 96,
    isIncumbent: true,
    payload: { tag: String(T.tag || ""), tb: T.tb }
  };
}

function _intentExecTaskAccept(b, prop){
  var pl = prop && prop.payload;
  var a = pl && pl.acceptAction;
  if(!a || !b) return;
  if(a.kind === "flankAccept"){
    if(typeof taskSetProbeLock === "function") taskSetProbeLock(b, 0);
    if(b.state === "hold" && typeof leaveHold === "function") leaveHold(b);
    if(typeof taskKeep === "function") taskKeep(b, a.keepUntil, "assist");
    if(typeof knowIntel === "function" && a.ep) knowIntel(b, { x: a.ep.x, y: a.ep.y, tick: tick, src: "call" });
    if(typeof flankClaim === "function" && a.eid) flankClaim(b, a.eid, true);
    b._flankE = a.eid || null;
    b._flankT = tick;
    if(a.voiceTxt && typeof voiceLog === "function") voiceLog(b.team, "flank" + b.id, b.id, a.voiceTxt);
  } else if(a.kind === "assistAccept"){
    if(typeof taskSetProbeLock === "function") taskSetProbeLock(b, 0);
    if(b.state === "hold" && typeof leaveHold === "function") leaveHold(b);
    if(typeof taskKeep === "function") taskKeep(b, a.keepUntil, "assist");
    if(typeof knowIntel === "function" && a.ep) knowIntel(b, { x: a.ep.x, y: a.ep.y, tick: tick, src: "call" });
    if(a.voiceTxt && (!b._assistVoice || tick - b._assistVoice > 4*TICK_HZ)){
      b._assistVoice = tick;
      if(typeof voiceLog === "function") voiceLog(b.team, "assist" + b.id, b.id, a.voiceTxt);
    }
  } else if(a.kind === "keep"){
    if(a.probeReset && typeof taskSetProbeLock === "function") taskSetProbeLock(b, 0);
    if(a.leaveHold && b.state === "hold" && typeof leaveHold === "function") leaveHold(b);
    if(typeof taskKeep === "function") taskKeep(b, a.until, a.why || "assist");
    if(a.lowHpNext != null) b._lowHpNext = a.lowHpNext;
    if(a.finId != null) b._finId = a.finId;
    if(a.know && typeof knowIntel === "function") knowIntel(b, { x: a.know.x, y: a.know.y, tick: tick, src: "call" });
    if(a.voiceKey && a.voiceTxt && typeof voiceLog === "function") voiceLog(b.team, a.voiceKey, b.id, a.voiceTxt);
    if(a.logTxt && typeof logEvent === "function") logEvent(a.logTxt);
  } else if(a.kind === "rlCoverAccept"){
    b._rlCoverT = tick;
    if(typeof taskKeep === "function") taskKeep(b, a.keepUntil, a.why || "fight");
    if(a.logTxt && typeof logEvent === "function") logEvent(a.logTxt);
  } else if(a.kind === "stopPlantAccept"){
    if(a.phTick != null && b._stopPlantLog !== a.phTick){
      b._stopPlantLog = a.phTick;
      if(a.voiceTxt && typeof voiceLog === "function") voiceLog(b.team, "stop" + b.id, b.id, a.voiceTxt);
    }
    if(typeof bombSetStopPlantUntil === "function") bombSetStopPlantUntil(b, a.until);
  } else if(a.kind === "postKeep"){
    if(typeof postKeep === "function") postKeep(b);
  } else if(a.kind === "ppProAccept"){
    if(b.post){
      b.post.ppAlt = 1;
      if(a.chk){
        if(typeof taskSetSetupLook === "function") taskSetSetupLook(b.post, 1);
        b.post.lookMoving = 1;
      }
    }
    var ppPr = b._ppPro;
    if(a.voiceTxt && ppPr && ppPr.key === a.ppKey && !ppPr.logged){
      ppPr.logged = true;
      if(typeof voiceLog === "function") voiceLog(b.team, "pppro" + b.id + "_" + roundNum, b.id, a.voiceTxt);
    }
  } else if(a.kind === "probeAccept"){
    b._shift = null;
    if(typeof taskSetProbeLock === "function") taskSetProbeLock(b, tick);
  } else if(a.kind === "probePairAccept"){
    if(typeof taskSetProbeLock === "function") taskSetProbeLock(b, tick);
    if(b.post && typeof taskSetSetupLook === "function") taskSetSetupLook(b.post, 1);
  } else if(a.kind === "ctProbeInfoAccept"){
    var ttPi = typeof teamTac !== "undefined" && teamTac ? teamTac[b.team] : null;
    var rPi = ttPi && ttPi._info;
    if(rPi && rPi.P && !rPi.P[b.id] && a.best && a.pt && typeof infoGo === "function"){
      var iObj = rPi.P[b.id] = { on: true, n: ++rPi.n, t0: tick };
      infoGo(iObj, b, { c: a.best.c, j: a.best.j, pt: a.pt });
      if(a.voicePre && typeof voiceLog === "function") voiceLog(b.team, "info" + b.id + roundNum + iObj.n, b.id, a.voicePre);
    }
  } else if(a.kind === "pickAccept"){
    if(a.claim && typeof pickClaimTake === "function") pickClaimTake(b, a.claim);
    if(a.pickGo) b._pickGo = { x: a.pickGo.x, y: a.pickGo.y, round: roundNum };
    if(a.savingNow){
      b._pickSave = roundNum;
      if(a.logTxt && typeof logEvent === "function") logEvent(a.logTxt);
    }
  } else if(a.kind === "contactAccept"){
    if(typeof contactSetContact === "function" && a.contact){
      contactSetContact(b, Object.assign({}, a.contact, { born: a.born != null ? a.born : tick }));
      b._contactT = tick;
    }
    if(typeof taskKeep === "function") taskKeep(b, 0, "contact");
    if(typeof taskSetProbeLock === "function") taskSetProbeLock(b, 0);
    if(typeof knowIntel === "function" && a.look) knowIntel(b, { x: a.look.x, y: a.look.y, tick: tick, src: "call" });
    if(a.voiceSk && a.voiceTxt){
      var SS = b._swSaid && b._swSaid.r === roundNum ? b._swSaid : (b._swSaid = { r: roundNum });
      if(!SS[a.voiceSk]){
        SS[a.voiceSk] = 1;
        if(typeof voiceLog === "function") voiceLog(b.team, "ct" + b.id + Math.round(tick/64), b.id, a.voiceTxt);
      }
    }
  } else if(a.kind === "hurtAccept"){
    b._hurtDone = a.evT;
    if(b._fc && typeof fcEnd === "function") fcEnd(b, "обстрел со стороны — уход за укрытие");
    if(b.state === "hold" && typeof leaveHold === "function") leaveHold(b);
    if(typeof taskKeep === "function") taskKeep(b, 0, "contact");
    if(typeof taskSetProbeLock === "function") taskSetProbeLock(b, 0);
    if(typeof DLOG !== "undefined" && DLOG && DLOG.on && typeof dlog === "function") dlog(b, "укрытие", a.dlogTxt, "_dlogK");
    if(a.logTxt && typeof logEvent === "function") logEvent(a.logTxt);
  } else if(a.kind === "fetchCoverAccept"){
    if(typeof taskSetProbeLock === "function") taskSetProbeLock(b, tick);
  } else if(a.kind === "ctBombRotAccept"){
    if(!a.wasBd){
      if(a.voiceTxt && typeof voiceLog === "function") voiceLog(b.team, "bdrot" + b.id + roundNum, b.id, a.voiceTxt);
      if(typeof safeRotate === "function" && a.pt) safeRotate(b, a.pt, a.kBomb);
    }
  }
}

function _intentExecTaskReject(b, rejAct, why){
  if(!rejAct || !b) return;
  var k = rejAct.kind;
  if(k === "contactReject"){
    if(typeof contactSetContact === "function" && rejAct.contact){
      contactSetContact(b, Object.assign({}, rejAct.contact, { lock: false, born: tick }));
      b._contactT = tick;
    }
  } else if(k === "fetchCoverReject"){
    var ttFc = typeof teamTac !== "undefined" && teamTac ? teamTac[b.team] : null;
    if(ttFc && ttFc.fetchCover && ttFc.fetchCover.id === b.id){
      ttFc.fetchCover.id = null;
      ttFc.fetchCover.retryAt = tick + (rejAct.retryTicks || 16);
    }
  } else if(k === "fetchReject"){
    var ttFr = typeof teamTac !== "undefined" && teamTac ? teamTac[b.team] : null;
    if(ttFr && ttFr.fetchId === b.id) ttFr.fetchId = null;
  } else if(k === "ambReject"){
    var ambSt = b._amb;
    if(rejAct.stage === "spot" && ambSt) ambSt.spot = null;
    else if(rejAct.stage === "via" && ambSt && why === "нет пути") ambSt.via = null;
    else if(rejAct.stage === "bs" && why === "нет пути" && typeof ambEnd === "function") ambEnd(b, "нет пути в спину");
    else if(typeof ambOn === "function" && typeof ambEnd === "function" && !ambOn(b)) ambEnd(b, "задача выше");
  } else if(k === "saveSpotClear"){
    if(why === "нет пути" && b._saveSpot && typeof retakeSetSaveSpot === "function") retakeSetSaveSpot(b, null);
  } else if(k === "afPtClear"){
    if(why === "нет пути") b._afPt = null;
  } else if(k === "ppProReject"){
    if(b._ppPro && b._ppPro.key === rejAct.ppKey) b._ppPro = null;
  } else if(k === "slwReject"){
    b._slw = { round: roundNum, t: tick, on: false };
  } else if(k === "probeReject"){
    if(typeof lurkProbeOff === "function") lurkProbeOff(b, rejAct.probeKey, rejAct.until);
  } else if(k === "mcvReject"){
    var ttMc = typeof teamTac !== "undefined" && teamTac ? teamTac[b.team] : null;
    if(ttMc) ttMc._mcv = null;
  } else if(k === "smokeWaitReject"){
    b._smokeWait = null;
    if(rejAct.logTxt && typeof logEvent === "function") logEvent(rejAct.logTxt);
  } else if(k === "lpReject"){
    b._lp = null;
  } else if(k === "egWaitReject"){
    b._egWait = null;
  }
}

function _intentBotById(bid){
  if(typeof bots === "undefined" || !Array.isArray(bots)) return null;
  for(var i = 0; i < bots.length; i++){
    if(bots[i] && bots[i].id === bid) return bots[i];
  }
  return null;
}

function intentBeginPhase(phaseTag){
  var st = intentEnsureState();
  var tNow = _intentCurTick();
  var rNow = _intentCurRound();
  st.tick = tNow;
  st.round = rNow;
  st.proposals = {};
  st.batch = {
    active: true,
    collectingMoves: false,
    phase: String(phaseTag || "phase"),
    tick: tNow,
    round: rNow,
    releases: {},
    routeDrops: {},
    nadeCancels: {},
    lastResolve: {}
  };
  return st.batch;
}

function _intentCommitRouteBot(bid, st, rNow, tNow){
  var b = _intentBotById(bid);
  var batchObj = st.batch;
  var dr = batchObj.routeDrops ? batchObj.routeDrops[bid] : null;
  var raw = (st.proposals[bid] && st.proposals[bid].route) ? st.proposals[bid].route.slice() : [];
  if(st.proposals[bid] && st.proposals[bid].route) delete st.proposals[bid].route;
  if(!b) return;
  if(dr){
    if((!dr.matchKey || (b._route && b._route.key === dr.matchKey)) && typeof routeDropDo === "function"){
      routeDropDo(b, dr.done);
    }
  }
  if(!raw.length) return;
  var res = intentResolveChannel(bid, "route", { proposals: raw, tick: tNow, round: rNow });
  batchObj.lastResolve[bid] = batchObj.lastResolve[bid] || {};
  batchObj.lastResolve[bid].route = {
    winner: res.winner ? { id: res.winner.id, kind: res.winner.kind, priority: res.winner.priority, source: res.winner.source } : null,
    rejected: (res.rejected || []).map(function(x){ return { id: x.proposal && x.proposal.id, kind: x.proposal && x.proposal.kind, why: x.why }; })
  };
  if(res.ok && res.winner){
    var pl = res.winner.payload || {};
    if(res.winner.kind === "drop"){
      if((!pl.matchKey || (b._route && b._route.key === pl.matchKey)) && typeof routeDropDo === "function"){
        routeDropDo(b, pl.done);
      }
    } else if(typeof startRouteDo === "function"){
      startRouteDo(b, pl.names, pl.key);
    }
  }
}

function _intentCommitTaskBot(bid, st, rNow, tNow){
  var b = _intentBotById(bid);
  var batchObj = st.batch;
  var as = st.activeStats || (st.activeStats = {});
  var rel = batchObj.releases ? batchObj.releases[bid] : null;
  var raw = (st.proposals[bid] && st.proposals[bid].task) ? st.proposals[bid].task.slice() : [];
  if(st.proposals[bid] && st.proposals[bid].task) delete st.proposals[bid].task;
  if(!b) return;

  if(rel){
    var curTagR = b.post ? b.post.tag : (b._task ? b._task.tag : null);
    if(!rel.onlyTag || curTagR === rel.onlyTag){
      var wasRelTag = curTagR || rel.prevTag;
      if(wasRelTag){
        var exP = st.pendingReleases && st.pendingReleases[bid];
        if(!exP || exP.tick !== tNow || exP.round !== rNow){
          st.pendingReleases[bid] = { tick: tNow, round: rNow, prevTag: String(wasRelTag), why: rel.why || "release" };
        }
      }
      if(rel.clearReposHold && typeof taskKeep === "function") taskKeep(b, 0, rel.why || "release");
      if(rel.unlockContact && typeof contactSetContact === "function"){
        contactSetContact(b, rel.unlockContact);
        b._contactT = tNow;
      }
      if(typeof clearPostSoft === "function") clearPostSoft(b);
      else if(typeof clearPostDo === "function") clearPostDo(b);
    }
  }
  if(!raw.length) return;

  var wasImmediate = b.post ? b.post.tag : null;
  var pendingRel = st.pendingReleases && st.pendingReleases[bid];
  var hasPendingRel = !!(pendingRel && pendingRel.tick === tNow && pendingRel.round === rNow);
  var eligible = [], blocked = [];

  for(var i = 0; i < raw.length; i++){
    var p = raw[i];
    var pl = p.payload || {};
    var evalOpts = {
      yield: !!pl.yield,
      expectedTags: pl.expectedTags,
      renew: !!pl.renew,
      detour: pl.detour
    };
    var ev = typeof taskEvalCandidate === "function"
      ? taskEvalCandidate(b, pl.pt, pl.look, pl.hold, pl.tag, evalOpts)
      : { ok: true, effLv: p.priority, effTag: pl.tag };
    if(!ev.ok){
      blocked.push({ proposal: p, why: ev.why });
      continue;
    }
    if(pl.customPrio == null && ev.effLv != null) p.priority = ev.effLv;
    pl.effTag = ev.effTag;
    pl.detourKind = ev.detourKind || null;
    pl.detSec = ev.detSec != null ? ev.detSec : null;
    eligible.push(p);
  }

  var incProp = _intentBuildTaskIncumbent(b);
  var res;
  if(!eligible.length){
    if(incProp){
      res = intentResolveChannel(bid, "task", { proposals: [incProp], tick: tNow, round: rNow });
      res.rejected = blocked.slice();
    } else {
      res = { ok: false, why: "all_blocked", winner: null, rejected: blocked.slice() };
    }
  } else {
    res = intentResolveChannel(bid, "task", { proposals: eligible, tick: tNow, round: rNow });
    if(blocked.length) res.rejected = (res.rejected || []).concat(blocked);
  }
  if(res.rejected && res.rejected.length > 1){
    res.rejected.sort(function(a, c){
      var ia = (a.proposal && a.proposal.id) || "", ic = (c.proposal && c.proposal.id) || "";
      return ia < ic ? -1 : (ia > ic ? 1 : 0);
    });
  }
  batchObj.lastResolve[bid] = batchObj.lastResolve[bid] || {};
  batchObj.lastResolve[bid].task = {
    winner: res.winner ? { id: res.winner.id, kind: res.winner.kind, priority: res.winner.priority, source: res.winner.source, isIncumbent: !!res.winner.isIncumbent } : null,
    rejected: (res.rejected || []).map(function(x){ return { id: x.proposal && x.proposal.id, kind: x.proposal && x.proposal.kind, why: x.why }; })
  };

  if(res.rejected && res.rejected.length){
    for(var ri = 0; ri < res.rejected.length; ri++){
      var rej = res.rejected[ri];
      if(!rej || !rej.proposal || rej.proposal.isIncumbent) continue;
      as.rejected = (as.rejected || 0) + 1;
      if(typeof _intentLogTaskResult === "function"){
        var rpl = rej.proposal.payload || {};
        _intentLogTaskResult(b, wasImmediate, rpl.tag || rej.proposal.kind, { ok: false, why: rej.why, lv: rej.proposal.priority }, rpl.pt, "intentProposeTask");
      }
      _intentExecTaskReject(b, rej.proposal.rejectAction, rej.why);
    }
  }

  var W = res.winner;
  if(!res.ok || !W || W.isIncumbent) return;

  var wpl = W.payload || {};
  var lv = W.priority;
  var yieldActive = false, prevTaskY = null, prevPostY = null, prevReposY = 0, prevDetourY = null;
  var prevTagY = (b._task && b._task.tag) || (b.post && b.post.tag) || (hasPendingRel ? pendingRel.prevTag : null) || null;
  if(wpl.yield){
    var allowYield = !wpl.expectedTags || !prevTagY || wpl.expectedTags.indexOf(prevTagY) >= 0;
    if(allowYield){
      yieldActive = true;
      prevTaskY = b._task;
      prevPostY = b.post;
      prevReposY = intentConstraintUntil(b, "reposHold");
      prevDetourY = b._detour;
      if(typeof taskYieldSoft === "function"){
        taskYieldSoft(b, wpl.resetKeep ? ("yield:" + String(wpl.tag)) : null);
      }
    }
  }
  var renewActive = false, prevReposR = 0, renewWhy = wpl.renewWhy || "renew";
  if(wpl.renew && !yieldActive){
    renewActive = true;
    prevReposR = intentConstraintUntil(b, "reposHold");
    if(typeof taskKeep === "function") taskKeep(b, 0, renewWhy);
  }
  var hadDetourBefore = b._detour;
  var startedDetour = false;
  if(wpl.detour && wpl.detour.kind && typeof detourStart === "function"){
    var detSec = wpl.detour.sec != null ? wpl.detour.sec : (typeof DETOUR_MAX !== "undefined" ? DETOUR_MAX[wpl.detour.kind] : 3);
    detourStart(b, wpl.detour.kind, wpl.detour.tag || wpl.tag, detSec);
    startedDetour = true;
  }

  var _ev = typeof simEvIn === "function" ? simEvIn("setPost", [b, wpl.pt, wpl.look, wpl.hold, wpl.tag, wpl.spreadIdx]) : null;
  var R = setPostDo(b, wpl.pt, wpl.look, wpl.hold, wpl.tag, wpl.spreadIdx);
  if(!R || !R.ok){
    as.rejected = (as.rejected || 0) + 1;
    if(startedDetour && typeof taskSetDetour === "function") taskSetDetour(b, hadDetourBefore || null);
    if(yieldActive && typeof taskYieldRevert === "function"){
      taskYieldRevert(b, prevTaskY, prevPostY, prevReposY, prevDetourY);
      if(wpl.fallbackClear && typeof clearPostSoft === "function") clearPostSoft(b);
    } else if(renewActive && typeof taskKeep === "function"){
      taskKeep(b, prevReposR, renewWhy + ": отказ — срок прежней задачи");
    }
    var rejRes = R || { ok: false, why: "rejected", lv: lv };
    _intentLogTaskResult(b, wasImmediate, wpl.tag, rejRes, wpl.pt, yieldActive ? "taskYieldAndSet" : "intentProposeTask");
    if(typeof simEvOut === "function"){
      simEvOut(_ev, false);
      simEvOut(simEvIn("setPostResult", [b, wpl.tag, rejRes]));
    }
    _intentExecTaskReject(b, W.rejectAction, rejRes.why);
    return;
  }

  var wasForLog = yieldActive ? prevTagY : wasImmediate;
  if(hasPendingRel){
    wasForLog = pendingRel.prevTag;
    delete st.pendingReleases[bid];
    as.coalescedReleases = (as.coalescedReleases || 0) + 1;
  }
  as.committed = (as.committed || 0) + 1;
  var actualTag = b.post ? b.post.tag : String(wpl.tag);
  st.committed[bid] = st.committed[bid] || {};
  st.committed[bid].task = { id: W.id, kind: actualTag, priority: R.lv != null ? R.lv : lv, tick: tNow, source: W.source };
  _intentLogTaskResult(b, wasForLog, wpl.tag, R, wpl.pt, yieldActive ? "taskYieldAndSet" : "intentProposeTask");
  if(typeof simEvOut === "function"){
    simEvOut(_ev, true);
    simEvOut(simEvIn("setPostResult", [b, wpl.tag, R]));
  }
  _intentExecTaskAccept(b, W);
}

function _intentMovePriority(why){
  var w = String(why || "");
  if(w === "bomb" || w === "climb-done" || w === "climb-blocked" || w === "climb-missed" ||
     w === "physical-step-up" || w === "physical-detour" || w === "nav-snap" ||
     w === "sandbox" || w === "reset" || w === "roam-routes") return 10;
  if(w === "fight" || w === "fire-exit" || w === "blind") return 9;
  if(w === "fire-repath" || w === "route-blocked" || w === "fall-repath" || w === "floor-change" ||
     w === "path-head-drop" || w === "progress-timeout" || w === "nav-rebuild" || w === "огонь погас — путь короче") return 8;
  if(w === "post") return 7;
  if(w === "drop-repath") return 6;
  if(w === "roam" || w === "patrol") return 4;
  return 5;
}

function _intentSerializeLuL(luL){
  if(!luL || typeof luL !== "object") return null;
  return {
    id: luL.id,
    naiId: luL.naiId || null,
    type: luL.type,
    team: luL.team,
    grp: luL.grp || null,
    pro: !!luL.pro,
    trigger: luL.trigger || null,
    site: luL.site || null,
    name: luL.name || null,
    posTolPx: luL.posTolPx || null,
    from: luL.from ? { x: luL.from.x, y: luL.from.y, z: luL.from.z != null ? luL.from.z : null } : null,
    to: luL.to ? { x: luL.to.x, y: luL.to.y, z: luL.to.z != null ? luL.to.z : null } : null,
    aim: luL.aim ? { yaw: luL.aim.yaw, pitch: luL.aim.pitch, duck: !!luL.aim.duck } : null
  };
}

function _intentSerializeNadeOpts(o){
  if(!o || typeof o !== "object") return {};
  return {
    now: !!o.now,
    here: !!o.here,
    lineup: !!o.lineup,
    from: o.from ? { x: o.from.x, y: o.from.y, z: o.from.z != null ? o.from.z : null } : null,
    until: o.until != null ? o.until : undefined,
    notBefore: o.notBefore != null ? o.notBefore : 0,
    lob: o.lob,
    range: o.range,
    exec: !!o.exec,
    npm: o.npm || undefined,
    eid: o.eid || null,
    forC: o.forC ? { by: o.forC.by, cid: o.forC.cid, tag: o.forC.tag } : null,
    bkey: o.bkey || null,
    comboId: o.comboId || null,
    site: o.site || null,
    naiRunup: o.naiRunup || null,
    luL: _intentSerializeLuL(o.luL),
    luId: o.luId || null,
    posTolPx: o.posTolPx || null,
    aimYaw: o.aimYaw != null ? o.aimYaw : null,
    aimPitch: o.aimPitch != null ? o.aimPitch : null,
    aimDuck: !!o.aimDuck,
    exu: o.exu != null ? o.exu : null,
    exuSlot: o.exuSlot != null ? o.exuSlot : null,
    peekFor: o.peekFor || null,
    throwVoice: o.throwVoice ? { key: o.throwVoice.key, text: o.throwVoice.text } : null,
    planEpoch: o.planEpoch != null ? o.planEpoch : undefined,
    plannedAt: o.plannedAt != null ? o.plannedAt : undefined,
    boughtAt: o.boughtAt != null ? o.boughtAt : undefined,
    _altTries: o._altTries || 0,
    _triedLuIds: Array.isArray(o._triedLuIds) ? o._triedLuIds.slice() : null,
    origLuId: o.origLuId || null,
    goal: o.goal || undefined,
    source: o.source || undefined,
    tag: o.tag || undefined,
    luZ: o.luZ !== undefined ? o.luZ : undefined,
    allowQueue: !!o.allowQueue,
    maxQueue: o.maxQueue,
    preempt: !!o.preempt,
    replaceCurrent: !!o.replaceCurrent,
    skipSelfWhy: !!o.skipSelfWhy,
    skipTaskCheck: !!o.skipTaskCheck,
    skipPlanOwner: !!o.skipPlanOwner,
    skipRouteCheck: !!o.skipRouteCheck,
    allowBehind: !!o.allowBehind,
    skipDupCheck: !!o.skipDupCheck
  };
}

function _intentExecNadeAccept(b, prop, res){
  var pl = prop && prop.payload;
  var actObj = pl && pl.acceptAction;
  if(!actObj || !b) return;
  if(actObj.nadeFlags && typeof nadeFlags !== "undefined" && nadeFlags){
    for(var fk in actObj.nadeFlags){
      if(Object.prototype.hasOwnProperty.call(actObj.nadeFlags, fk)) nadeFlags[fk] = actObj.nadeFlags[fk];
    }
  }
  if(actObj.proGroup && actObj.proGroup.grp && typeof PRO_GROUPS !== "undefined" && PRO_GROUPS[actObj.proGroup.grp]){
    PRO_GROUPS[actObj.proGroup.grp].forEach(function(px){
      if(px && px.id !== actObj.proGroup.lid && typeof nadeFlags !== "undefined" && nadeFlags) nadeFlags["lu" + px.id] = true;
    });
  }
  if(actObj.nadeCd != null) b._nadeCd = actObj.nadeCd;
  if(actObj.dumpVoice != null) b._dumpVoice = actObj.dumpVoice;
  if(actObj.ppFlash){
    b._ppFlashR = actObj.ppFlash.round;
    if(typeof intentConstraintSet === "function") intentConstraintSet(b, "prePeekWait", actObj.ppFlash.until, { why: "flash" });
    b._ppMate = null;
  }
  if(actObj.ppV != null) b._ppV = actObj.ppV;
  if(actObj.hurtEid && typeof teamIntel !== "undefined" && teamIntel[b.team] && teamIntel[b.team].hurt && teamIntel[b.team].hurt[actObj.hurtEid]){
    if(typeof nadeSetHeDone === "function") nadeSetHeDone(teamIntel[b.team].hurt[actObj.hurtEid], true);
  }
  if(actObj.awpSmokeCd != null && typeof awpSmokeCd !== "undefined" && awpSmokeCd) awpSmokeCd[b.team] = actObj.awpSmokeCd;
  if(actObj.nadeReactCd != null && typeof nadeReactCd !== "undefined" && nadeReactCd) nadeReactCd[b.team] = actObj.nadeReactCd;
  if(actObj.smokeHeKey && typeof smokeMarkHeDone === "function") smokeMarkHeDone(actObj.smokeHeKey, b.team);
  if(actObj.smokeWaitHe){
    var swObj = b._smokeWait;
    if(swObj) swObj.heDone = true;
  }
  if(actObj.lurkUtil && typeof lurkSetProbeUtil === "function"){
    var pbTarget = actObj.lurkUtil.pbId ? _intentBotById(actObj.lurkUtil.pbId) : b;
    if(pbTarget) lurkSetProbeUtil(pbTarget, actObj.lurkUtil.util);
  }
  if(actObj.popDone && typeof teamTac !== "undefined" && teamTac[b.team]){
    teamTac[b.team]._popDone = true;
    if(Array.isArray(actObj.waitPopIds) && typeof moveWaitPop === "function"){
      for(var wi = 0; wi < actObj.waitPopIds.length; wi++){
        var wb = _intentBotById(actObj.waitPopIds[wi]);
        if(wb) moveWaitPop(wb, actObj.waitPopUntil, actObj.waitPopKey, "trade");
      }
    }
  }
  if(actObj.kind === "exuReassignAccept" && typeof exuCommitReassign === "function"){
    exuCommitReassign(actObj.itemId, actObj);
  }
  if(actObj.voice && typeof voiceLog === "function"){
    voiceLog(b.team, actObj.voice.key, actObj.voice.senderId || b.id, actObj.voice.txt);
  }
  if(actObj.dlogTxt && typeof dlog === "function") dlog(b, actObj.dlogCh || "граната", actObj.dlogTxt);
  if(actObj.dlogTeamTxt && typeof dlogTeam === "function" && typeof DLOG !== "undefined" && DLOG && DLOG.on){
    dlogTeam(b.team, "гранаты", actObj.dlogTeamTxt);
  }
  if(actObj.logTxt && typeof logEvent === "function"){
    var lt = actObj.logQueuedTxt && res && res.queued ? actObj.logQueuedTxt : actObj.logTxt;
    logEvent(lt);
  }
}

function _intentExecNadeReject(b, rejAct, why){
  if(!rejAct || !b) return;
  if(rejAct.kind === "nadeCdReject"){
    b._nadeCd = rejAct.until;
  }
}

function _intentCommitNadeBot(bid, st, rNow, tNow){
  var b = _intentBotById(bid);
  var batchObj = st.batch;
  var as = st.activeStats || (st.activeStats = {});
  var can = batchObj.nadeCancels ? batchObj.nadeCancels[bid] : null;
  var raw = (st.proposals[bid] && st.proposals[bid].nade) ? st.proposals[bid].nade.slice() : [];
  if(st.proposals[bid] && st.proposals[bid].nade) delete st.proposals[bid].nade;
  if(!b) return;
  if(can){
    if(st.committed && st.committed[bid] && st.committed[bid].nade) st.committed[bid].nade = null;
    if(typeof nadeCancelDo === "function") nadeCancelDo(b, can.why);
  }
  if(!raw.length) return;

  var eligible = [], blocked = [];
  for(var i = 0; i < raw.length; i++){
    var propObj = raw[i];
    var pl = propObj.payload || {};
    var taskBusy = !!(b.planting || (b.post && typeof taskProp === "function" && taskProp(b.post.tag, "noNadeTask")));
    if(taskBusy){
      blocked.push({ proposal: propObj, why: "compat_blocked:noNadeTask" });
      continue;
    }
    var ev = typeof nadeEvalCandidate === "function"
      ? nadeEvalCandidate(b, pl.type, pl.target, pl.why, pl.opts)
      : { ok: true };
    if(!ev.ok){
      blocked.push({ proposal: propObj, why: ev.why });
      continue;
    }
    eligible.push(propObj);
  }

  var res = eligible.length
    ? intentResolveChannel(bid, "nade", { proposals: eligible, tick: tNow, round: rNow })
    : { ok: false, why: "all_blocked", winner: null, rejected: [] };
  if(blocked.length) res.rejected = (res.rejected || []).concat(blocked);
  if(res.rejected && res.rejected.length > 1){
    res.rejected.sort(function(a, c){
      var ia = (a.proposal && a.proposal.id) || "", ic = (c.proposal && c.proposal.id) || "";
      return ia < ic ? -1 : (ia > ic ? 1 : 0);
    });
  }
  batchObj.lastResolve[bid] = batchObj.lastResolve[bid] || {};
  batchObj.lastResolve[bid].nade = {
    winner: res.winner ? { id: res.winner.id, kind: res.winner.kind, priority: res.winner.priority, source: res.winner.source } : null,
    rejected: (res.rejected || []).map(function(x){ return { id: x.proposal && x.proposal.id, kind: x.proposal && x.proposal.kind, why: x.why }; })
  };

  var W = res.winner;
  var wOk = false;
  if(res.ok && W){
    var wpl = W.payload || {};
    var R = typeof assignNadeDo === "function" ? assignNadeDo(b, wpl.type, wpl.target, wpl.why, wpl.opts) : { ok: false, why: "no_assignNadeDo" };
    wOk = !!(R && R.ok);
    if(wOk){
      as.nadeCommitted = (as.nadeCommitted || 0) + 1;
      st.committed[bid] = st.committed[bid] || {};
      st.committed[bid].nade = { id: W.id, kind: String(wpl.type), priority: W.priority, tick: tNow, source: W.source };
      _intentExecNadeAccept(b, W, R);
    } else {
      as.nadeRejected = (as.nadeRejected || 0) + 1;
      _intentExecNadeReject(b, W.rejectAction, R && R.why);
    }
    if(typeof dlog === "function"){
      dlog(b, "граната", (wOk ? "заказ " : "отказ в заказе ") + wpl.type + " — " + (wpl.why || "") + (wOk ? "" : (b.nadeTask ? " (занят: " + b.nadeTask.type + " — " + b.nadeTask.why + ")" : "")));
    }
  }

  // Детерминированное до-поставление в очередь для проигравших с allowQueue (в порядке priority/subScore/id)
  if(res.rejected && res.rejected.length){
    var qCands = [];
    for(var ri = 0; ri < res.rejected.length; ri++){
      var rej = res.rejected[ri];
      if(!rej || !rej.proposal) continue;
      if(wOk && rej.proposal.payload && rej.proposal.payload.allowQueue && String(rej.why || "").indexOf("outranked_by:") === 0){
        qCands.push(rej.proposal);
      } else {
        as.nadeRejected = (as.nadeRejected || 0) + 1;
        _intentExecNadeReject(b, rej.proposal.rejectAction, rej.why);
      }
    }
    qCands.sort(_intentCompare);
    for(var qi = 0; qi < qCands.length; qi++){
      var qp = qCands[qi], qpl = qp.payload || {};
      var qR = typeof assignNadeDo === "function" ? assignNadeDo(b, qpl.type, qpl.target, qpl.why, qpl.opts) : { ok: false, why: "no_assignNadeDo" };
      if(qR && qR.ok){
        as.nadeCommitted = (as.nadeCommitted || 0) + 1;
        _intentExecNadeAccept(b, qp, qR);
      } else {
        as.nadeRejected = (as.nadeRejected || 0) + 1;
        _intentExecNadeReject(b, qp.rejectAction, qR && qR.why);
      }
    }
  }
}

function _intentExecFightAccept(b, prop){
  var pl = prop && prop.payload;
  var actObj = pl && pl.acceptAction;
  if(!actObj || !b) return;
  if(actObj.kind === "leaveHoldAccept"){
    if(typeof fightHoldSetDo === "function") fightHoldSetDo(b, false);
    if(typeof placeStance === "function") placeStance(b, false, "leave-hold");
    if(typeof engagementSetDecisionTick === "function") engagementSetDecisionTick(b, actObj.tick != null ? actObj.tick : tick);
  } else if(actObj.kind === "fightPatrolAccept"){
    if(typeof fightHoldSetDo === "function") fightHoldSetDo(b, false);
    if(actObj.forcedRetreat === false && typeof engagementSetForcedRetreat === "function") engagementSetForcedRetreat(b, false);
    if(actObj.stateSince != null && typeof engagementSetStateSince === "function") engagementSetStateSince(b, actObj.stateSince);
  } else if(actObj.kind === "fightHoldSync"){
    if(typeof fightHoldSetDo === "function") fightHoldSetDo(b, actObj.hold, actObj.holdSince);
  } else if(actObj.kind === "fightStateSince"){
    if(typeof engagementSetStateSince === "function") engagementSetStateSince(b, actObj.tick != null ? actObj.tick : tick);
  }
}

function _intentCommitFightBot(bid, st, rNow, tNow){
  var b = _intentBotById(bid);
  var batchObj = st.batch;
  var raw = (st.proposals[bid] && st.proposals[bid].fight) ? st.proposals[bid].fight.slice() : [];
  if(st.proposals[bid] && st.proposals[bid].fight) delete st.proposals[bid].fight;
  if(!b || !raw.length) return;
  var res = intentResolveChannel(bid, "fight", { proposals: raw, tick: tNow, round: rNow });
  batchObj.lastResolve[bid] = batchObj.lastResolve[bid] || {};
  batchObj.lastResolve[bid].fight = {
    winner: res.winner ? { id: res.winner.id, kind: res.winner.kind, priority: res.winner.priority, source: res.winner.source } : null,
    rejected: (res.rejected || []).map(function(x){ return { id: x.proposal && x.proposal.id, kind: x.proposal && x.proposal.kind, why: x.why }; })
  };
  if(!res.ok || !res.winner) return;
  var W = res.winner, wpl = W.payload || {};
  var was = b.state;
  if(W.kind === "reset"){
    if(typeof fightResetDo === "function") fightResetDo(b);
    st.committed[bid] = st.committed[bid] || {};
    st.committed[bid].fight = "patrol";
  } else if(W.kind === "holdOff"){
    if(typeof fightHoldOffDo === "function") fightHoldOffDo(b, wpl.why);
  } else {
    if(typeof fightStateDo === "function") fightStateDo(b, wpl.nextState, wpl.why);
    st.committed[bid] = st.committed[bid] || {};
    st.committed[bid].fight = wpl.nextState;
    if(wpl.nextState !== was && typeof dlog === "function"){
      dlog(b, "бой", (was || "-") + " → " + wpl.nextState + (wpl.why ? " — " + wpl.why : ""), "_dlog2");
    }
  }
  _intentExecFightAccept(b, W);
}

function _intentCommitMoveBot(bid, st, rNow, tNow){
  var b = _intentBotById(bid);
  var batchObj = st.batch;
  var raw = (st.proposals[bid] && st.proposals[bid].move) ? st.proposals[bid].move.slice() : [];
  if(st.proposals[bid] && st.proposals[bid].move) delete st.proposals[bid].move;
  if(!b || !raw.length) return;
  var res = intentResolveChannel(bid, "move", { proposals: raw, tick: tNow, round: rNow });
  batchObj.lastResolve[bid] = batchObj.lastResolve[bid] || {};
  batchObj.lastResolve[bid].move = {
    winner: res.winner ? { id: res.winner.id, kind: res.winner.kind, priority: res.winner.priority, source: res.winner.source } : null,
    rejected: (res.rejected || []).map(function(x){ return { id: x.proposal && x.proposal.id, kind: x.proposal && x.proposal.kind, why: x.why }; })
  };
  if(!res.ok || !res.winner) return;
  var pl = res.winner.payload || {};
  if(typeof movePathDo === "function") movePathDo(b, pl.pts || [], pl.why, pl.idx);
}

function intentCommitPhase(phaseTag, channels){
  var st = intentEnsureState();
  var batchObj = st.batch;
  if(!batchObj || !batchObj.active) return { ok: false, why: "no_active_batch" };
  batchObj.active = false;
  var chList = Array.isArray(channels) ? channels : ["plan", "route", "task", "nade", "fight", "move"];
  batchObj.collectingMoves = (chList.indexOf("move") >= 0);
  var tNow = _intentCurTick();
  var rNow = _intentCurRound();

  if(chList.indexOf("plan") >= 0){
    ["CT", "T"].forEach(function(tm){ _intentCommitPlanTeam(tm, st, rNow, tNow); });
  }

  if(chList.indexOf("route") >= 0){
    var rMap = {};
    for(var idR1 in (batchObj.routeDrops || {})) rMap[idR1] = 1;
    for(var idR2 in (st.proposals || {})) if(st.proposals[idR2] && st.proposals[idR2].route && st.proposals[idR2].route.length) rMap[idR2] = 1;
    Object.keys(rMap).sort().forEach(function(bid){ _intentCommitRouteBot(bid, st, rNow, tNow); });
    batchObj.routeDrops = {};
  }

  if(chList.indexOf("task") >= 0){
    var tMap = {};
    for(var idT1 in (batchObj.releases || {})) tMap[idT1] = 1;
    for(var idT2 in (st.proposals || {})) if(st.proposals[idT2] && st.proposals[idT2].task && st.proposals[idT2].task.length) tMap[idT2] = 1;
    Object.keys(tMap).sort().forEach(function(bid){ _intentCommitTaskBot(bid, st, rNow, tNow); });
    batchObj.releases = {};
  }

  if(chList.indexOf("nade") >= 0){
    var nMap = {};
    for(var idN1 in (batchObj.nadeCancels || {})) nMap[idN1] = 1;
    for(var idN2 in (st.proposals || {})) if(st.proposals[idN2] && st.proposals[idN2].nade && st.proposals[idN2].nade.length) nMap[idN2] = 1;
    Object.keys(nMap).sort().forEach(function(bid){ _intentCommitNadeBot(bid, st, rNow, tNow); });
    batchObj.nadeCancels = {};
  }

  if(chList.indexOf("fight") >= 0){
    var fMap = {};
    for(var idF in (st.proposals || {})) if(st.proposals[idF] && st.proposals[idF].fight && st.proposals[idF].fight.length) fMap[idF] = 1;
    Object.keys(fMap).sort().forEach(function(bid){ _intentCommitFightBot(bid, st, rNow, tNow); });
  }

  if(chList.indexOf("move") >= 0){
    batchObj.collectingMoves = false;
    var mMap = {};
    for(var idM in (st.proposals || {})) if(st.proposals[idM] && st.proposals[idM].move && st.proposals[idM].move.length) mMap[idM] = 1;
    Object.keys(mMap).sort().forEach(function(bid){ _intentCommitMoveBot(bid, st, rNow, tNow); });
  }
  batchObj.collectingMoves = false;

  return { ok: true, phase: batchObj.phase };
}

/**
 * Активный арбитр задачи / поста бота (канал "task", Этап 8.0 / 8.1).
 * В открытой фазе (intentBeginPhase) валидирует контракт, оценивает относительно входного incumbent
 * и складывает сериализуемый IntentProposal в буфер для единого intentResolveChannel() в intentCommitPhase().
 */
function intentProposeTask(b, pt, look, hold, tag, opts){
  var o = (typeof opts === "number") ? { spreadIdx: opts } : (opts || {});
  var lv = typeof taskLevel === "function" ? taskLevel(tag) : 1;
  if(!b) return { ok: false, why: "нет бота", lv: lv };

  var st = intentEnsureState();
  var as = st.activeStats || (st.activeStats = { proposed: 0, committed: 0, rejected: 0, coalescedReleases: 0, flushedReleases: 0, staleEpochRejected: 0, contractRejected: 0 });
  as.proposed++;

  var tNow = _intentCurTick();
  var rNow = _intentCurRound();

  if(st.batch && st.batch.active){
    if(st.tick !== tNow){
      st.tick = tNow;
      st.proposals = {};
    }
    var ev = typeof taskEvalCandidate === "function"
      ? taskEvalCandidate(b, pt, look, hold, tag, o)
      : { ok: !!pt, lv: lv, effLv: lv, effTag: String(tag || ""), detourKind: null, willCancelRoute: false, why: pt ? "ok" : "нет точки" };
    if(!pt || ev.why === "нет точки"){
      as.rejected++;
      return { ok: false, why: "нет точки", lv: lv };
    }
    var cListB = (typeof taskProp === "function" && taskProp(tag, "noNadeTask")) ? ["noNadeTask"] : [];
    var prioB = o.priority != null ? o.priority : (ev.effLv != null ? ev.effLv : lv);
    var mkB = intentMake({
      botId: b.id,
      team: b.team,
      source: o.source || _intentInferTaskSource(tag),
      channel: "task",
      kind: String(tag),
      priority: prioB,
      subScore: o.subScore != null ? o.subScore : 0,
      epoch: o.epoch,
      ttl: o.ttl != null ? o.ttl : (typeof TASK_STALE === "number" ? TASK_STALE : 96),
      constraints: cListB,
      payload: {
        pt: pt ? { x: pt.x, y: pt.y, z: pt.z != null ? pt.z : null, pro: pt.pro || undefined } : null,
        look: look ? { x: look.x, y: look.y, z: look.z != null ? look.z : null } : null,
        hold: !!hold,
        tag: String(tag),
        effTag: ev.effTag,
        spreadIdx: o.spreadIdx != null ? o.spreadIdx : undefined,
        yield: !!o.yield,
        expectedTags: Array.isArray(o.expectedTags) ? o.expectedTags.slice() : null,
        resetKeep: !!o.resetKeep,
        fallbackClear: !!o.fallbackClear,
        renew: !!o.renew,
        renewWhy: o.renewWhy ? String(o.renewWhy) : null,
        customPrio: o.priority != null ? o.priority : null,
        detour: o.detour || (ev.detourKind ? { kind: ev.detourKind, tag: ev.effTag, sec: ev.detSec != null ? ev.detSec : null } : null),
        acceptAction: o.acceptAction || null
      },
      rejectAction: o.rejectAction || null,
      requiresAck: true
    });
    if(!mkB.ok){
      as.rejected++;
      as.contractRejected++;
      if(mkB.why === "stale_epoch") as.staleEpochRejected++;
      _intentExecTaskReject(b, o.rejectAction, mkB.why);
      return { ok: false, why: mkB.why, lv: lv };
    }
    var byBotB = st.proposals[b.id] || (st.proposals[b.id] = {});
    var arrB = byBotB.task || (byBotB.task = []);
    arrB.push(mkB.proposal);
    if(!ev.ok){
      return { ok: false, queued: true, id: mkB.proposal.id, lv: lv, why: ev.why };
    }
    return { ok: true, queued: true, id: mkB.proposal.id, lv: ev.effLv != null ? ev.effLv : lv, why: "queued" };
  }

  var pendingRel = st.pendingReleases && st.pendingReleases[b.id];
  var hasPendingRel = !!(pendingRel && pendingRel.tick === tNow && pendingRel.round === rNow);

  // Режим yield (атомарная уступка ожидаемых тегов)
  var yieldActive = false, prevTaskY = null, prevPostY = null, prevReposY = 0, prevDetourY = null;
  var prevTagY = (b._task && b._task.tag) || (b.post && b.post.tag) || (hasPendingRel ? pendingRel.prevTag : null) || null;
  if(o.yield){
    var allowYield = !o.expectedTags || !prevTagY || o.expectedTags.indexOf(prevTagY) >= 0;
    if(allowYield){
      yieldActive = true;
      prevTaskY = b._task;
      prevPostY = b.post;
      prevReposY = intentConstraintUntil(b, "reposHold");
      prevDetourY = b._detour;
      if(typeof taskYieldSoft === "function"){
        taskYieldSoft(b, o.resetKeep ? ("yield:" + String(tag)) : null);
      }
    }
  }

  // Режим renew (обновление задачи со сбросом прежнего reposHold и восстановлением при отказе)
  var renewActive = false, prevReposR = 0, renewWhy = o.renewWhy || "renew";
  if(o.renew && !yieldActive){
    renewActive = true;
    prevReposR = intentConstraintUntil(b, "reposHold");
    if(typeof taskKeep === "function") taskKeep(b, 0, renewWhy);
  }

  var revertIfFailed = function(){
    if(yieldActive && typeof taskYieldRevert === "function"){
      taskYieldRevert(b, prevTaskY, prevPostY, prevReposY, prevDetourY);
      if(o.fallbackClear) intentReleaseTask(b, "yield-fallback");
    } else if(renewActive && typeof taskKeep === "function"){
      taskKeep(b, prevReposR, renewWhy + ": отказ — срок прежней задачи");
    }
  };

  // Контракт IntentProposal (сериализуемость, round, ttl, epoch, constraints)
  var cList = (typeof taskProp === "function" && taskProp(tag, "noNadeTask")) ? ["noNadeTask"] : [];
  var mk = intentMake({
    botId: b.id,
    team: b.team,
    source: o.source || _intentInferTaskSource(tag),
    channel: "task",
    kind: String(tag),
    priority: o.priority != null ? o.priority : lv,
    subScore: o.subScore != null ? o.subScore : 0,
    epoch: o.epoch,
    ttl: o.ttl != null ? o.ttl : (typeof TASK_STALE === "number" ? TASK_STALE : 96),
    constraints: cList,
    requiresAck: true
  });
  if(!mk.ok){
    as.rejected++;
    as.contractRejected++;
    if(mk.why === "stale_epoch") as.staleEpochRejected++;
    revertIfFailed();
    _intentExecTaskReject(b, o.rejectAction, mk.why);
    return { ok: false, why: mk.why, lv: lv };
  }

  var wasImmediate = b.post ? b.post.tag : null;
  var startedDetImm = false, hadDetImm = b._detour;
  if(o.detour && o.detour.kind && typeof detourStart === "function"){
    detourStart(b, o.detour.kind, o.detour.tag || tag, o.detour.sec != null ? o.detour.sec : (typeof DETOUR_MAX !== "undefined" ? DETOUR_MAX[o.detour.kind] : 3));
    startedDetImm = true;
  }
  var _ev = typeof simEvIn === "function" ? simEvIn("setPost", [b, pt, look, hold, tag, o.spreadIdx]) : null;
  var R = setPostDo(b, pt, look, hold, tag, o.spreadIdx);
  if(!R || !R.ok){
    as.rejected++;
    if(startedDetImm && typeof taskSetDetour === "function") taskSetDetour(b, hadDetImm || null);
    revertIfFailed();
    var rejRes = R || { ok: false, why: "rejected", lv: lv };
    _intentLogTaskResult(b, wasImmediate, tag, rejRes, pt, yieldActive ? "taskYieldAndSet" : "intentProposeTask");
    if(typeof simEvOut === "function"){
      simEvOut(_ev, false);
      simEvOut(simEvIn("setPostResult", [b, tag, rejRes]));
    }
    _intentExecTaskReject(b, o.rejectAction, rejRes.why);
    return rejRes;
  }

  // При успехе схлопываем pendingRelease текущего тика (если был) в 1 транзакцию prevTag -> newTag
  var wasForLog = yieldActive ? prevTagY : wasImmediate;
  if(hasPendingRel){
    wasForLog = pendingRel.prevTag;
    delete st.pendingReleases[b.id];
    as.coalescedReleases++;
  }
  as.committed++;
  var actualTag = b.post ? b.post.tag : String(tag);
  st.committed[b.id] = st.committed[b.id] || {};
  st.committed[b.id].task = { id: mk.proposal.id, kind: actualTag, priority: R.lv != null ? R.lv : lv, tick: tNow, source: mk.proposal.source };
  _intentLogTaskResult(b, wasForLog, tag, R, pt, yieldActive ? "taskYieldAndSet" : "intentProposeTask");
  if(typeof simEvOut === "function"){
    simEvOut(_ev, true);
    simEvOut(simEvIn("setPostResult", [b, tag, R]));
  }
  _intentExecTaskAccept(b, { payload: { acceptAction: o.acceptAction || null } });
  return R;
}

/**
 * Активное освобождение задачи (канал "task").
 */
function intentReleaseTask(b, why, opts){
  if(!b) return false;
  var st = intentEnsureState();
  var tNow = _intentCurTick();
  var rNow = _intentCurRound();
  var wasTag = b.post ? b.post.tag : (b._task ? b._task.tag : null);
  var o = opts || {};
  if(st.batch && st.batch.active){
    st.batch.releases[b.id] = {
      tick: tNow,
      round: rNow,
      prevTag: wasTag ? String(wasTag) : null,
      onlyTag: o.onlyTag ? String(o.onlyTag) : null,
      why: why ? String(why) : "release",
      clearReposHold: !!o.clearReposHold,
      unlockContact: o.unlockContact || null
    };
    return true;
  }
  if(o.onlyTag && wasTag !== o.onlyTag) return false;
  if(wasTag){
    var existing = st.pendingReleases && st.pendingReleases[b.id];
    if(!existing || existing.tick !== tNow || existing.round !== rNow){
      st.pendingReleases[b.id] = { tick: tNow, round: rNow, prevTag: String(wasTag), why: why ? String(why) : "release" };
    }
  }
  if(o.clearReposHold && typeof taskKeep === "function") taskKeep(b, 0, why || "release");
  if(o.unlockContact && typeof contactSetContact === "function"){
    contactSetContact(b, o.unlockContact);
    b._contactT = tNow;
  }
  if(typeof clearPostSoft === "function"){
    clearPostSoft(b);
  } else if(typeof clearPostDo === "function"){
    clearPostDo(b);
  }
  return true;
}

/**
 * Закрывает незамкнутые снятия задач (pendingReleases), к которым в текущем тике/фазе не пришла замена.
 */
function intentFlushTasks(phaseTag){
  var st = intentEnsureState();
  var pr = st.pendingReleases;
  if(!pr) return;
  var as = st.activeStats;
  for(var bid in pr){
    var rel = pr[bid];
    delete pr[bid];
    if(!rel) continue;
    var b = (typeof bots !== "undefined" && Array.isArray(bots)) ? bots.filter(function(o){ return o && o.id === bid; })[0] : null;
    if(!b || b.post) continue;
    if(as) as.flushedReleases++;
    if(typeof dlog === "function") dlog(b, "место", "снята задача «" + rel.prevTag + "»");
    if(typeof DLOG !== "undefined" && DLOG && DLOG.dec && DLOG.dec.on && DLOG.decTask){
      DLOG.decTask(b, rel.prevTag, null, { ok: true, why: rel.why || "intentReleaseTask" }, "clearPost");
    }
  }
}

function intentProposeRoute(b, names, key, opts){
  if(!b) return false;
  var st = intentEnsureState();
  var o = opts || {};
  if(st.batch && st.batch.active){
    var rPrio = o.priority != null ? o.priority : (/^saferot/.test(String(key)) ? 8 : /^midct/.test(String(key)) ? 7 : 5);
    var mk = intentMake({
      botId: b.id,
      team: b.team,
      source: o.source || (/^saferot/.test(String(key)) ? "fight" : "igl"),
      channel: "route",
      kind: "start",
      priority: rPrio,
      payload: { names: Array.isArray(names) ? names.slice() : [], key: String(key || "") }
    });
    if(!mk.ok) return false;
    var byB = st.proposals[b.id] || (st.proposals[b.id] = {});
    var arr = byB.route || (byB.route = []);
    arr.push(mk.proposal);
    return true;
  }
  if(typeof startRouteDo === "function") return startRouteDo(b, names, key);
  return false;
}

function intentDropRoute(b, done, opts){
  if(!b) return false;
  var st = intentEnsureState();
  var o = opts || {};
  if(st.batch && st.batch.active){
    if(o.resetOnly){
      st.batch.routeDrops[b.id] = { done: done, matchKey: o.matchKey || null };
      return true;
    }
    var mk = intentMake({
      botId: b.id,
      team: b.team,
      source: o.source || "igl",
      channel: "route",
      kind: "drop",
      priority: o.priority != null ? o.priority : (o.matchKey ? 5 : 7),
      payload: { done: done, matchKey: o.matchKey || null, key: o.matchKey ? ("drop:" + o.matchKey) : "drop" }
    });
    if(!mk.ok) return false;
    var byB = st.proposals[b.id] || (st.proposals[b.id] = {});
    var arr = byB.route || (byB.route = []);
    arr.push(mk.proposal);
    return true;
  }
  if(typeof routeDropDo === "function") return routeDropDo(b, done);
  return false;
}

// ---- (Этап 8.0.3) Единые активные каналы "nade", "move", "fight" ----

function intentProposeNade(b, type, target, why, opts){
  if(!b) return { ok: false, why: "нет гранаты" };
  var st = intentEnsureState();
  var as = st.activeStats || (st.activeStats = {});
  as.nadeProposed = (as.nadeProposed || 0) + 1;

  var o = opts || {};
  if(typeof target === "function" || (o && (typeof o.cb === "function" || typeof o.fn === "function"))){
    as.contractRejected = (as.contractRejected || 0) + 1;
    as.nadeRejected = (as.nadeRejected || 0) + 1;
    return { ok: false, why: "non_serializable_function" };
  }
  var isCriticalExec = !!(o.exec || o.comboId || o.bkey || o.source === "insta");
  var nSrc = o.source === "insta" ? "igl" : (o.exec || o.comboId) ? "exu" : o.bkey ? "igl" : "smoke";
  var nPrio = o.priority != null ? o.priority : (isCriticalExec ? 8 : (o.npm === "retake" || o.npm === "postplant") ? 5 : 4);
  var nSub = (o.preempt ? 100 : 0) + (o.exu != null ? (50 - Math.min(49, o.exu)) : 0) + ((o.exec || o.comboId) ? 10 : 0);

  if(st.batch && st.batch.active){
    var evN = typeof nadeEvalCandidate === "function" ? nadeEvalCandidate(b, type, target, why, o) : { ok: true, type: type };
    var serOpts = _intentSerializeNadeOpts(o);
    var mkB = intentMake({
      botId: b.id,
      team: b.team,
      source: nSrc,
      channel: "nade",
      kind: String((evN && evN.type) || type || "smoke"),
      priority: nPrio,
      subScore: nSub,
      epoch: o.planEpoch != null ? o.planEpoch : undefined,
      ttl: 640,
      payload: {
        type: String((evN && evN.type) || type || "smoke"),
        target: target ? { x: target.x, y: target.y, z: target.z != null ? target.z : null } : null,
        why: String(why || ""),
        site: o.site ? String(o.site) : null,
        comboId: o.comboId ? String(o.comboId) : null,
        exu: o.exu != null ? o.exu : null,
        luId: o.luId || null,
        bkey: o.bkey || null,
        allowQueue: !!o.allowQueue,
        preempt: !!o.preempt,
        opts: serOpts,
        acceptAction: o.acceptAction || null
      },
      rejectAction: o.rejectAction || null,
      requiresAck: true
    });
    if(!mkB.ok){
      as.contractRejected = (as.contractRejected || 0) + 1;
      if(mkB.why === "stale_epoch") as.staleEpochRejected = (as.staleEpochRejected || 0) + 1;
      as.nadeRejected = (as.nadeRejected || 0) + 1;
      _intentExecNadeReject(b, o.rejectAction, mkB.why);
      return { ok: false, why: mkB.why };
    }
    var byBotN = st.proposals[b.id] || (st.proposals[b.id] = {});
    var arrN = byBotN.nade || (byBotN.nade = []);
    arrN.push(mkB.proposal);
    if(!evN.ok) return { ok: false, queued: true, id: mkB.proposal.id, why: evN.why };
    return { ok: true, queued: !!((b.nadeTask && o.allowQueue) || (arrN.length > 1 && o.allowQueue)), id: mkB.proposal.id, why: evN.why || "заказ" };
  }

  var mk = intentMake({
    botId: b.id,
    team: b.team,
    source: nSrc,
    channel: "nade",
    kind: String(type || "smoke"),
    priority: nPrio,
    subScore: nSub,
    epoch: o.planEpoch != null ? o.planEpoch : undefined,
    ttl: 640,
    payload: {
      site: o.site ? String(o.site) : null,
      comboId: o.comboId ? String(o.comboId) : null
    },
    requiresAck: true
  });
  if(!mk.ok){
    as.contractRejected = (as.contractRejected || 0) + 1;
    if(mk.why === "stale_epoch") as.staleEpochRejected = (as.staleEpochRejected || 0) + 1;
    as.nadeRejected = (as.nadeRejected || 0) + 1;
    _intentExecNadeReject(b, o.rejectAction, mk.why);
    return { ok: false, why: mk.why };
  }

  var R = typeof assignNadeDo === "function" ? assignNadeDo(b, type, target, why, opts) : { ok: false, why: "no_assignNadeDo" };
  var r = !!(R && R.ok);
  if(r){
    as.nadeCommitted = (as.nadeCommitted || 0) + 1;
    st.committed[b.id] = st.committed[b.id] || {};
    st.committed[b.id].nade = { id: mk.proposal.id, kind: String(type), priority: nPrio, tick: _intentCurTick(), source: nSrc };
    _intentExecNadeAccept(b, { payload: { acceptAction: o.acceptAction || null } }, R);
  } else {
    as.nadeRejected = (as.nadeRejected || 0) + 1;
    _intentExecNadeReject(b, o.rejectAction, R && R.why);
  }
  if(typeof dlog === "function"){
    dlog(b, "граната", (r ? "заказ " : "отказ в заказе ") + type + " — " + (why || "") + (r ? "" : (b.nadeTask ? " (занят: " + b.nadeTask.type + " — " + b.nadeTask.why + ")" : "")));
  }
  return R || { ok: false, why: "rejected" };
}

function intentCancelNade(b, why){
  if(!b) return false;
  var st = intentEnsureState();
  if(st.batch && st.batch.active){
    st.batch.nadeCancels[b.id] = { why: String(why || "cancel") };
    return true;
  }
  if(st.committed && st.committed[b.id] && st.committed[b.id].nade) st.committed[b.id].nade = null;
  if(typeof nadeCancelDo === "function") return nadeCancelDo(b, why);
  return false;
}

function intentProposeMove(b, pts, why, idx){
  if(!b) return;
  var st = intentEnsureState();
  if(st.activeStats){
    st.activeStats.moveProposed = (st.activeStats.moveProposed || 0) + 1;
  }
  if(st.batch && (st.batch.active || st.batch.collectingMoves)){
    var wStr = String(why || "move");
    var mPrio = _intentMovePriority(wStr);
    var mSrc = (wStr === "fight" || wStr === "fire-exit") ? "fight" : (wStr === "bomb") ? "bomb" : (wStr === "post") ? "igl" : "nav";
    var mkM = intentMake({
      botId: b.id,
      team: b.team,
      source: mSrc,
      channel: "move",
      kind: wStr,
      priority: mPrio,
      payload: {
        pts: Array.isArray(pts) ? pts : [],
        why: why != null ? String(why) : null,
        idx: idx
      }
    });
    if(mkM.ok){
      var byBotM = st.proposals[b.id] || (st.proposals[b.id] = {});
      var arrM = byBotM.move || (byBotM.move = []);
      arrM.push(mkM.proposal);
    }
    return true;
  }
  if(typeof movePathDo === "function") return movePathDo(b, pts, why, idx);
}

function intentProposeFight(b, nextState, why, opts){
  if(!b) return;
  var s = String(nextState || "");
  if(s !== "patrol" && s !== "hold" && s !== "engage" && s !== "retreat") return;
  var o = opts || {};
  var st = intentEnsureState();
  if(st.activeStats) st.activeStats.fightProposed = (st.activeStats.fightProposed || 0) + 1;
  if(st.batch && st.batch.active){
    var fPrio = (s === "engage" || s === "retreat") ? 10 : (s === "hold" ? 8 : 6);
    var mkF = intentMake({
      botId: b.id,
      team: b.team,
      source: "fight",
      channel: "fight",
      kind: s,
      priority: fPrio,
      payload: {
        nextState: s,
        why: why != null ? String(why) : null,
        acceptAction: o.acceptAction || null
      }
    });
    if(mkF.ok){
      var byBotF = st.proposals[b.id] || (st.proposals[b.id] = {});
      var arrF = byBotF.fight || (byBotF.fight = []);
      arrF.push(mkF.proposal);
    }
    return true;
  }
  var was = b.state;
  var cb = st.committed[b.id] || (st.committed[b.id] = {});
  cb.fight = s;
  var r = typeof fightStateDo === "function" ? fightStateDo(b, nextState, why) : undefined;
  if(nextState !== was && typeof dlog === "function"){
    dlog(b, "бой", (was || "-") + " → " + nextState + (why ? " — " + why : ""), "_dlog2");
  }
  if(o.acceptAction) _intentExecFightAccept(b, { payload: { acceptAction: o.acceptAction } });
  return r;
}

function intentReleaseFight(b, mode, why, opts){
  if(!b) return;
  var o = opts || {};
  var st = intentEnsureState();
  if(st.activeStats) st.activeStats.fightReleased = (st.activeStats.fightReleased || 0) + 1;
  if(st.batch && st.batch.active){
    var isReset = mode === "reset";
    var mkRf = intentMake({
      botId: b.id,
      team: b.team,
      source: isReset ? "nav" : "fight",
      channel: "fight",
      kind: isReset ? "reset" : "holdOff",
      priority: isReset ? 12 : 5,
      payload: {
        mode: isReset ? "reset" : "holdOff",
        why: why != null ? String(why) : null,
        acceptAction: o.acceptAction || null
      }
    });
    if(mkRf.ok){
      var byBotRf = st.proposals[b.id] || (st.proposals[b.id] = {});
      var arrRf = byBotRf.fight || (byBotRf.fight = []);
      arrRf.push(mkRf.proposal);
    }
    return true;
  }
  if(mode === "reset" && st.committed[b.id]) st.committed[b.id].fight = "patrol";
  if(mode === "reset"){
    if(typeof fightResetDo === "function") return fightResetDo(b);
  } else {
    if(typeof fightHoldOffDo === "function") return fightHoldOffDo(b, why);
  }
}

// ---- (Этап 8.0.4) Единый активный канал командных планов T/CT "plan" ----

function _intentCloneSimple(v){
  if(v == null || typeof v !== "object") return v;
  try { return typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v)); } catch(e){ return null; }
}

function _intentPlanCommitT(k, p){
  var tt = (p && p.tt) || (typeof teamTac !== "undefined" && teamTac ? teamTac.T : null);
  if(!tt) return { ok: false, why: "no_tt" };
  var res;
  if(k === "phase"){
    res = typeof tPhaseSetDo === "function" ? tPhaseSetDo(tt, p.phase, p.why) : { ok: false };
    if(p.execStart !== undefined) tt.execStart = p.execStart;
    if(p.execTick != null) tt.execTick = p.execTick;
    return res || { ok: true };
  }
  if(k === "site"){
    res = typeof tSetSiteDo === "function" ? tSetSiteDo(tt, p.site) : { ok: false };
    if(p.nextPhase) _intentPlanCommitT("phase", { tt: tt, phase: p.nextPhase, why: p.nextPhaseWhy || "tSiteSwitch" });
    if(p.execStart !== undefined) tt.execStart = p.execStart;
    if(p.execTick != null) tt.execTick = p.execTick;
    if(p.afterExecute && p.afterExecute.why){
      var aEx = p.afterExecute;
      return _intentPlanCommitT("execute", { tt: tt, why: aEx.why, opts: aEx.opts });
    }
    return res || { ok: true };
  }
  if(k === "execute") return typeof tRequestExecuteDo === "function" ? tRequestExecuteDo(tt, p.why, p.opts) : { ok: false };
  return { ok: false, why: "unknown_plan_kind:" + k };
}

function _intentPlanCommitCT(k, p){
  var ct = (p && p.ct) || (typeof teamTac !== "undefined" && teamTac ? teamTac.CT : null);
  return typeof ctPlanCommitDo === "function" ? ctPlanCommitDo(ct, k, p) : false;
}

function _intentCommitPlanTeam(tm, st, rNow, tNow){
  var teamKey = "TEAM:" + tm;
  var raw = (st.proposals[teamKey] && st.proposals[teamKey].plan) ? st.proposals[teamKey].plan.slice() : [];
  if(st.proposals[teamKey] && st.proposals[teamKey].plan) delete st.proposals[teamKey].plan;
  if(!raw.length) return;
  var batchObj = st.batch;
  var as = st.activeStats || (st.activeStats = {});
  if(tm === "T"){
    var res = intentResolveChannel(teamKey, "plan", { proposals: raw, tick: tNow, round: rNow });
    batchObj.lastResolve[teamKey] = batchObj.lastResolve[teamKey] || {};
    batchObj.lastResolve[teamKey].plan = {
      winner: res.winner ? { id: res.winner.id, kind: res.winner.kind, priority: res.winner.priority, source: res.winner.source } : null,
      rejected: (res.rejected || []).map(function(x){ return { id: x.proposal && x.proposal.id, kind: x.proposal && x.proposal.kind, why: x.why }; })
    };
    if(res.rejected && res.rejected.length) as.planRejected = (as.planRejected || 0) + res.rejected.length;
    if(!res.ok || !res.winner) return;
    var W = res.winner, wp = W.payload || {};
    var tt = typeof teamTac !== "undefined" && teamTac ? teamTac.T : null;
    var rT = _intentPlanCommitT(W.kind, wp);
    if(rT && rT.why && String(rT.why).indexOf("unknown_plan_kind") === 0){
      as.planRejected = (as.planRejected || 0) + 1;
      return;
    }
    var cT = st.committed[teamKey] || (st.committed[teamKey] = {});
    cT.plan = {
      id: W.id,
      kind: W.kind,
      priority: W.priority,
      epoch: tt && tt.planEpoch != null ? tt.planEpoch : 1,
      tick: tNow,
      source: W.source,
      phase: tt ? tt.phase : null,
      site: tt ? tt.site : null,
      deferred: !!(rT && rT.deferred)
    };
    if(W.kind === "execute"){
      if((rT && rT.ok) || (rT && rT.deferred)) as.planCommitted = (as.planCommitted || 0) + 1;
      else as.planRejected = (as.planRejected || 0) + 1;
    } else {
      as.planCommitted = (as.planCommitted || 0) + 1;
    }
    return;
  }
  // Для CT независимые домены ("save", "playRetake", "call", "hypMain") арбитрируются каждый внутри своего вида
  var domainOrder = ["save", "playRetake", "call", "hypMain"];
  var groups = {};
  for(var i = 0; i < raw.length; i++){
    var gk = raw[i] ? String(raw[i].kind || "other") : "other";
    if(!groups[gk]) groups[gk] = [];
    groups[gk].push(raw[i]);
    if(domainOrder.indexOf(gk) < 0) domainOrder.push(gk);
  }
  var allRej = [], domWinners = {}, lastW = null;
  var ct = typeof teamTac !== "undefined" && teamTac ? teamTac.CT : null;
  for(var di = 0; di < domainOrder.length; di++){
    var dk = domainOrder[di], grp = groups[dk];
    if(!grp || !grp.length) continue;
    var resG = intentResolveChannel(teamKey, "plan", { proposals: grp, tick: tNow, round: rNow });
    if(resG.rejected && resG.rejected.length){
      as.planRejected = (as.planRejected || 0) + resG.rejected.length;
      for(var ri = 0; ri < resG.rejected.length; ri++){
        var rx = resG.rejected[ri];
        allRej.push({ id: rx.proposal && rx.proposal.id, kind: rx.proposal && rx.proposal.kind, why: rx.why });
      }
    }
    if(resG.ok && resG.winner){
      var wg = resG.winner, wgp = wg.payload || {};
      var okCt = _intentPlanCommitCT(wg.kind, wgp);
      if(okCt) as.planCommitted = (as.planCommitted || 0) + 1;
      else as.planRejected = (as.planRejected || 0) + 1;
      var wInfo = { id: wg.id, kind: wg.kind, priority: wg.priority, source: wg.source };
      domWinners[dk] = wInfo;
      lastW = wInfo;
      var cCT = st.committed[teamKey] || (st.committed[teamKey] = {});
      cCT.plan = {
        id: wg.id,
        kind: wg.kind,
        priority: wg.priority,
        epoch: ct && ct.planEpoch != null ? ct.planEpoch : 1,
        tick: tNow,
        source: wg.source,
        site: wgp.site ? String(wgp.site) : (ct && ct.call ? ct.call.site : null),
        saving: !!(ct && ct.saving),
        playRetake: !!(ct && ct.playRetake),
        hypMain: ct ? ct.hypMain : null
      };
    }
  }
  batchObj.lastResolve[teamKey] = batchObj.lastResolve[teamKey] || {};
  batchObj.lastResolve[teamKey].plan = { winner: lastW, byDomain: domWinners, rejected: allRej };
}

function intentProposeTeamPlan(team, kind, payload, opts){
  var tm = team === "CT" ? "CT" : "T";
  var k = String(kind || "");
  var p = payload || {};
  var o = opts || {};
  var op = p.opts || o;
  var hasFn = (typeof op.onExecute === "function") ||
    (op.action != null && (typeof op.action === "function" || _intentHasFunction(op.action, 0))) ||
    (o.evidence != null && _intentHasFunction(o.evidence, 0));
  var st = intentEnsureState();
  var as = st.activeStats || (st.activeStats = {});
  as.planProposed = (as.planProposed || 0) + 1;
  if(hasFn){
    as.contractRejected = (as.contractRejected || 0) + 1;
    as.planRejected = (as.planRejected || 0) + 1;
    return { ok: false, why: "non_serializable_action", deferred: false };
  }
  var prio = 5;
  if(k === "phase") prio = p.phase === "postplant" ? 10 : (p.phase === "execute" ? 8 : 6);
  else if(k === "execute") prio = 8;
  else if(k === "site") prio = 7;
  else if(k === "save") prio = p.saving ? 8 : 7;
  else if(k === "playRetake") prio = p.value ? 7 : 6;
  else if(k === "call") prio = p.call ? 6 : 5;
  else if(k === "hypMain") prio = 4;
  var src = o.source || (tm === "T" ? "igl" : "ctBrain");
  var epSpec = o.epoch != null ? o.epoch : (p.opts && p.opts.epoch != null ? p.opts.epoch : undefined);
  var siteVal = p.site || (p.call && p.call.site) || (p.value && p.value.site) || (p.opts && p.opts.action && p.opts.action.site) || (typeof teamTac !== "undefined" && teamTac && teamTac[tm] ? teamTac[tm].site : null) || null;
  var cleanP = { team: tm, kind: k, site: siteVal ? String(siteVal) : null };
  if(k === "phase"){
    cleanP.phase = p.phase || null;
    cleanP.why = p.why || null;
    if(p.execStart !== undefined) cleanP.execStart = p.execStart;
    if(p.execTick != null) cleanP.execTick = p.execTick;
  } else if(k === "site"){
    if(p.nextPhase) cleanP.nextPhase = String(p.nextPhase);
    if(p.nextPhaseWhy) cleanP.nextPhaseWhy = String(p.nextPhaseWhy);
    if(p.execTick != null) cleanP.execTick = p.execTick;
    if(p.execStart !== undefined) cleanP.execStart = p.execStart;
    if(p.afterExecute && typeof p.afterExecute === "object"){
      cleanP.afterExecute = { why: String(p.afterExecute.why || ""), opts: p.afterExecute.opts ? _intentCloneSimple(p.afterExecute.opts) : {} };
    }
  } else if(k === "execute"){
    cleanP.why = p.why || null;
    cleanP.opts = p.opts ? _intentCloneSimple(p.opts) : {};
  } else if(k === "call"){
    if(p.clear) cleanP.clear = true;
    if(p.clearGo) cleanP.clearGo = true;
    if(p.call) cleanP.call = _intentCloneSimple(p.call);
  } else if(k === "hypMain"){
    cleanP.hypMain = p.hypMain || null;
    if(p.switchSince != null) cleanP.switchSince = p.switchSince;
    if(p.hypScore != null) cleanP.hypScore = p.hypScore;
  } else if(k === "playRetake"){
    cleanP.value = p.value ? _intentCloneSimple(p.value) : null;
  } else if(k === "save"){
    if(p.saving !== undefined) cleanP.saving = !!p.saving;
    if(p.preSave !== undefined) cleanP.preSave = !!p.preSave;
    if(p.econDamage !== undefined) cleanP.econDamage = !!p.econDamage;
    if(p.cancelTrades) cleanP.cancelTrades = true;
    if(p.clearSaveSpots) cleanP.clearSaveSpots = true;
  }
  var mk = intentMake({
    botId: "TEAM:" + tm,
    team: tm,
    source: src,
    channel: "plan",
    kind: k,
    priority: prio,
    epoch: epSpec,
    ttl: 640,
    payload: cleanP,
    evidence: o.evidence != null ? o.evidence : null,
    requiresAck: false
  });
  if(!mk.ok){
    as.contractRejected = (as.contractRejected || 0) + 1;
    if(mk.why === "stale_epoch") as.staleEpochRejected = (as.staleEpochRejected || 0) + 1;
    as.planRejected = (as.planRejected || 0) + 1;
    return { ok: false, why: mk.why, deferred: false };
  }
  if(st.batch && st.batch.active){
    var teamSlot = "TEAM:" + tm;
    var byT = st.proposals[teamSlot] || (st.proposals[teamSlot] = {});
    var arrT = byT.plan || (byT.plan = []);
    arrT.push(mk.proposal);
    return { ok: true, id: mk.proposal.id, queued: true };
  }
  var res;
  if(tm === "T"){
    var tt = p.tt || (typeof teamTac !== "undefined" && teamTac ? teamTac.T : null);
    res = _intentPlanCommitT(k, p);
    if(res && res.why && String(res.why).indexOf("unknown_plan_kind") === 0) return res;
    var cT = st.committed["TEAM:T"] || (st.committed["TEAM:T"] = {});
    cT.plan = {
      id: mk.proposal.id,
      kind: k,
      priority: prio,
      epoch: tt && tt.planEpoch != null ? tt.planEpoch : 1,
      tick: _intentCurTick(),
      source: src,
      phase: tt ? tt.phase : null,
      site: tt ? tt.site : null,
      deferred: !!(res && res.deferred)
    };
    if(k === "execute"){
      if(res && res.ok) as.planCommitted = (as.planCommitted || 0) + 1;
      else if(!(res && res.deferred)) as.planRejected = (as.planRejected || 0) + 1;
      else as.planCommitted = (as.planCommitted || 0) + 1;
      return res;
    }
    as.planCommitted = (as.planCommitted || 0) + 1;
    return { ok: true, id: mk.proposal.id };
  } else {
    var ct = p.ct || (typeof teamTac !== "undefined" && teamTac ? teamTac.CT : null);
    res = _intentPlanCommitCT(k, p);
    var cCT = st.committed["TEAM:CT"] || (st.committed["TEAM:CT"] = {});
    cCT.plan = {
      id: mk.proposal.id,
      kind: k,
      priority: prio,
      epoch: ct && ct.planEpoch != null ? ct.planEpoch : 1,
      tick: _intentCurTick(),
      source: src,
      site: siteVal ? String(siteVal) : (ct && ct.call ? ct.call.site : null),
      saving: !!(ct && ct.saving),
      playRetake: !!(ct && ct.playRetake),
      hypMain: ct ? ct.hypMain : null
    };
    as.planCommitted = (as.planCommitted || 0) + 1;
    return { ok: !!res, id: mk.proposal.id };
  }
}
