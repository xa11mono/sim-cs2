// [хозяева: intentArbiterMode, intentCancelNade, intentCompat, intentConstraintAdd, intentConstraintClear, intentConstraintHas, intentConstraintMeta, intentConstraintPrune, intentConstraintSet, intentConstraintUntil, intentDiagnostics, intentDropRoute, intentFlushTasks, intentMake, intentPropose, intentProposeFight, intentProposeMove, intentProposeNade, intentProposeRoute, intentProposeTask, intentProposeTeamPlan, intentReleaseFight, intentReleaseTask, intentResetMatch, intentResetRound, intentResolveChannel, intentShadowRecord, intentShadowResolveTick]
// Контракты и единый арбитр намерений (Этап 8.0, IntentProposal).
// Все намерения и ограничения строго JSON-сериализуемы (никаких JS-замыканий, Map/Set или часов хоста).
var INTENT_MODE = "active"; // "off" (8.0.0) | "shadow" (8.0.1) | "active" (8.0.2+)
var INTENT_CHANNELS = ["plan", "task", "nade", "move", "fight", "look"];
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
  plan:  { plan: false, task: true,  nade: true,  move: true,  fight: true,  look: true },
  task:  { plan: true,  task: false, nade: true,  move: true,  fight: true,  look: true },
  nade:  { plan: true,  task: true,  nade: false, move: true,  fight: true,  look: true },
  move:  { plan: true,  task: true,  nade: true,  move: false, fight: true,  look: true },
  fight: { plan: true,  task: true,  nade: true,  move: true,  fight: false, look: true },
  look:  { plan: true,  task: true,  nade: true,  move: true,  fight: true,  look: false }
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
        fightReleased: 0
      },
      shadowStats: {
        ticks: 0,
        botsChecked: 0,
        agreed: 0,
        disagreed: 0,
        seqCollapsed: 0,
        orderInvViolations: 0,
        rejectCount: 0,
        byChannel: {}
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
  st.lastDecisions = [];
  if(typeof INTENT_SHADOW_POOL !== "undefined" && INTENT_SHADOW_POOL){ INTENT_SHADOW_POOL.tick = -1; INTENT_SHADOW_POOL.len = 0; }
  return st;
}

function intentResetMatch(){
  INTENT_STATE = null;
  if(typeof INTENT_SHADOW_POOL !== "undefined" && INTENT_SHADOW_POOL){ INTENT_SHADOW_POOL.tick = -1; INTENT_SHADOW_POOL.len = 0; }
  return intentEnsureState();
}

function intentArbiterMode(mode){
  if(mode === "off" || mode === "shadow" || mode === "active") INTENT_MODE = mode;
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

  var pid = spec.id ? String(spec.id) : (ch + "|" + botId + "|" + src + "|" + kind);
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
  var raw = Array.isArray(opts.proposals) ? opts.proposals : ((st.proposals[bid] && st.proposals[bid][channel]) || []);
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
    return { ok: false, why: invalid.length ? "all_invalid" : "empty", winner: null, rejected: invalid };
  }

  valid.sort(_intentCompare);
  var winner = valid[0];
  var rejected = invalid.slice();
  for(var j = 1; j < valid.length; j++){
    rejected.push({ proposal: valid[j], why: "outranked_by:" + winner.id });
  }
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
    shadowStats: st.shadowStats,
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
function intentProposeTask(b, pt, look, hold, tag, opts){
  var o = (typeof opts === "number") ? { spreadIdx: opts } : (opts || {});
  var lv = typeof taskLevel === "function" ? taskLevel(tag) : 1;
  if(!b) return { ok: false, why: "нет бота", lv: lv };

  if(INTENT_MODE !== "active"){
    if(o.yield && typeof taskYieldAndSet === "function") return taskYieldAndSet(b, pt, look, hold, tag, o);
    if(o.renew && typeof setPostRenew === "function") return setPostRenew(b, o.renewWhy || "renew", pt, look, hold, tag);
    return typeof setPost === "function" ? setPost(b, pt, look, hold, tag, o.spreadIdx) : { ok: false, why: "no_setPost", lv: lv };
  }

  var st = intentEnsureState();
  var as = st.activeStats || (st.activeStats = { proposed: 0, committed: 0, rejected: 0, coalescedReleases: 0, flushedReleases: 0, staleEpochRejected: 0, contractRejected: 0 });
  as.proposed++;

  var tNow = _intentCurTick();
  var rNow = _intentCurRound();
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
    return { ok: false, why: mk.why, lv: lv };
  }

  var wasImmediate = b.post ? b.post.tag : null;
  var _ev = typeof simEvIn === "function" ? simEvIn("setPost", [b, pt, look, hold, tag, o.spreadIdx]) : null;
  var R = setPostDo(b, pt, look, hold, tag, o.spreadIdx);
  if(!R || !R.ok){
    as.rejected++;
    revertIfFailed();
    var rejRes = R || { ok: false, why: "rejected", lv: lv };
    _intentLogTaskResult(b, wasImmediate, tag, rejRes, pt, yieldActive ? "taskYieldAndSet" : "intentProposeTask");
    if(typeof simEvOut === "function"){
      simEvOut(_ev, false);
      simEvOut(simEvIn("setPostResult", [b, tag, rejRes]));
    }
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
  return R;
}

/**
 * Активное освобождение задачи (канал "task").
 * Снимает пост/задачу сразу (чтобы последующие проверки видели свободного бота и обнулённый путь),
 * а запись в DLOG.decTask/dlog откладывает до конца фазы/тика для схлопывания clear+set.
 */
function intentReleaseTask(b, why){
  if(!b) return false;
  if(INTENT_MODE !== "active"){
    return typeof clearPost === "function" ? clearPost(b) : false;
  }
  var st = intentEnsureState();
  var tNow = _intentCurTick();
  var rNow = _intentCurRound();
  var wasTag = b.post ? b.post.tag : (b._task ? b._task.tag : null);
  if(wasTag){
    var existing = st.pendingReleases && st.pendingReleases[b.id];
    if(!existing || existing.tick !== tNow || existing.round !== rNow){
      st.pendingReleases[b.id] = { tick: tNow, round: rNow, prevTag: String(wasTag), why: why ? String(why) : "release" };
    }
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
  if(INTENT_MODE !== "active") return;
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
  if(typeof startRouteDo === "function") return startRouteDo(b, names, key);
  if(typeof startRoute === "function") return startRoute(b, names, key);
  return false;
}

function intentDropRoute(b, done, opts){
  if(!b) return false;
  if(typeof routeDropDo === "function") return routeDropDo(b, done);
  if(typeof routeDrop === "function") return routeDrop(b, done);
  return false;
}

// ---- (Этап 8.0.1) Лёгкий переиспользуемый shadow-буфер без лишних аллокаций на hot-path ----
var INTENT_SHADOW_POOL = { tick: -1, len: 0, items: [] };

function intentShadowRecord(targetOrId, channel, kind, priority, source, accepted, why, subScore){
  if(INTENT_MODE === "active" && String(channel) === "task") return;
  if(INTENT_MODE !== "shadow" || !targetOrId) return;
  var botId = typeof targetOrId === "string" ? targetOrId : targetOrId.id;
  if(!botId) return;
  var tNow = _intentCurTick();
  if(INTENT_SHADOW_POOL.tick !== tNow){
    INTENT_SHADOW_POOL.tick = tNow;
    INTENT_SHADOW_POOL.len = 0;
  }
  var idx = INTENT_SHADOW_POOL.len++;
  var rec = INTENT_SHADOW_POOL.items[idx];
  if(!rec){
    rec = { id: "", botId: "", target: null, channel: "", kind: "", priority: 0, subScore: 0, source: "", accepted: false, why: "" };
    INTENT_SHADOW_POOL.items[idx] = rec;
  }
  rec.id = channel + "|" + botId + "|" + (source || "legacy") + "|" + kind + "#" + idx;
  rec.botId = String(botId);
  rec.target = (typeof targetOrId === "object") ? targetOrId : null;
  rec.channel = String(channel);
  rec.kind = String(kind || "");
  rec.priority = typeof priority === "number" && isFinite(priority) ? priority : 1;
  rec.subScore = typeof subScore === "number" && isFinite(subScore) ? subScore : (accepted ? 1 : 0);
  rec.source = String(source || "legacy");
  rec.accepted = !!accepted;
  rec.why = why ? String(why) : "";
}

function _shadowCmp(propA, propB){
  if(propB.priority !== propA.priority) return propB.priority - propA.priority;
  if(propB.subScore !== propA.subScore) return propB.subScore - propA.subScore;
  var ra = INTENT_SOURCE_RANK[propA.source] || 99;
  var rb = INTENT_SOURCE_RANK[propB.source] || 99;
  if(ra !== rb) return ra - rb;
  return propA.id < propB.id ? -1 : (propA.id > propB.id ? 1 : 0);
}

function _shadowActualWinner(botId, target, ch){
  if(botId === "TEAM:T"){
    return (typeof teamTac !== "undefined" && teamTac && teamTac.T) ? String(teamTac.T.phase || "") : null;
  }
  if(target){
    if(ch === "task") return target.post ? String(target.post.tag || "") : null;
    if(ch === "nade") return target.nadeTask ? String(target.nadeTask.type || "") : null;
    if(ch === "fight") return String(target.state || "");
    if(ch === "move") return (target.path && target.path.length) ? "path" : null;
  }
  return null;
}

function intentShadowResolveTick(phaseTag){
  if(INTENT_MODE !== "shadow") return;
  var tNow = _intentCurTick();
  if(INTENT_SHADOW_POOL.tick !== tNow || !INTENT_SHADOW_POOL.len) return;
  var st = intentEnsureState();
  var ss = st.shadowStats;
  ss.ticks++;
  var groups = {}, orderKeys = [];
  for(var i = 0; i < INTENT_SHADOW_POOL.len; i++){
    var r = INTENT_SHADOW_POOL.items[i];
    if(!r) continue;
    var gk = r.botId + "\t" + r.channel;
    var g = groups[gk];
    if(!g){
      g = groups[gk] = [];
      orderKeys.push(gk);
    }
    g.push(r);
  }
  for(var gi = 0; gi < orderKeys.length; gi++){
    var gk2 = orderKeys[gi], list = groups[gk2];
    if(!list || !list.length) continue;
    var ch = list[0].channel, bid = list[0].botId;
    var cb = ss.byChannel[ch] || (ss.byChannel[ch] = { agreed: 0, disagreed: 0, seqCollapsed: 0, totalGroups: 0 });
    cb.totalGroups++;
    if(list.length > 1){
      var collapsed = list.length - 1;
      cb.seqCollapsed += collapsed;
      ss.seqCollapsed += collapsed;
    }
    // Лучшее предложение среди принятых или наивысшее в буфере для проверки порядка
    var best = list[0], lastAcc = null;
    for(var li = 0; li < list.length; li++){
      var item = list[li];
      if(_shadowCmp(item, best) < 0) best = item;
      if(item.accepted) lastAcc = item;
    }
    // На каждом 64-м тике проверяем строгую инвариантность при обратном порядке обхода
    if(list.length >= 2 && (tNow & 63) === 0){
      var bestRev = list[list.length - 1];
      for(var ri = list.length - 2; ri >= 0; ri--){
        if(_shadowCmp(list[ri], bestRev) < 0) bestRev = list[ri];
      }
      if(bestRev.id !== best.id) ss.orderInvViolations++;
    }
    var actual = _shadowActualWinner(bid, list[0].target, ch);
    var agreed = lastAcc ? (best.kind === lastAcc.kind || actual === best.kind) : (actual === null || actual === best.kind);
    if(agreed){ ss.agreed++; cb.agreed++; }
    else {
      ss.disagreed++; cb.disagreed++;
      if(st.lastDecisions.length >= 64) st.lastDecisions.shift();
      st.lastDecisions.push({ t: tNow, ph: phaseTag || "", bot: bid, ch: ch, shadow: best.kind + ":" + best.priority, actual: actual });
    }
    ss.botsChecked++;
  }
  for(var ci0 = 0; ci0 < INTENT_SHADOW_POOL.len; ci0++){
    if(INTENT_SHADOW_POOL.items[ci0]) INTENT_SHADOW_POOL.items[ci0].target = null;
  }
  INTENT_SHADOW_POOL.len = 0;
}

// ---- (Этап 8.0.3) Единые активные каналы "nade", "move", "fight" ----

function intentProposeNade(b, type, target, why, opts){
  if(!b) return { ok: false, why: "нет гранаты" };
  if(INTENT_MODE !== "active"){
    return typeof assignNadeDo === "function" ? assignNadeDo(b, type, target, why, opts) : { ok: false, why: "no_assignNadeDo" };
  }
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
  var nPrio = isCriticalExec ? 8 : (o.npm === "retake" || o.npm === "postplant") ? 5 : 4;
  var mk = intentMake({
    botId: b.id,
    team: b.team,
    source: nSrc,
    channel: "nade",
    kind: String(type || "smoke"),
    priority: nPrio,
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
    return { ok: false, why: mk.why };
  }

  var R = typeof assignNadeDo === "function" ? assignNadeDo(b, type, target, why, opts) : { ok: false, why: "no_assignNadeDo" };
  var r = !!(R && R.ok);
  if(r){
    as.nadeCommitted = (as.nadeCommitted || 0) + 1;
    st.committed[b.id] = st.committed[b.id] || {};
    st.committed[b.id].nade = { id: mk.proposal.id, kind: String(type), priority: nPrio, tick: _intentCurTick(), source: nSrc };
  } else {
    as.nadeRejected = (as.nadeRejected || 0) + 1;
  }
  if(typeof dlog === "function"){
    dlog(b, "граната", (r ? "заказ " : "отказ в заказе ") + type + " — " + (why || "") + (r ? "" : (b.nadeTask ? " (занят: " + b.nadeTask.type + " — " + b.nadeTask.why + ")" : "")));
  }
  return R || { ok: false, why: "rejected" };
}

function intentCancelNade(b, why){
  if(!b) return false;
  var st = intentEnsureState();
  if(st.committed && st.committed[b.id] && st.committed[b.id].nade) st.committed[b.id].nade = null;
  if(typeof nadeCancelDo === "function") return nadeCancelDo(b, why);
  if(typeof nadeCancel === "function") return nadeCancel(b, why);
  return false;
}

function intentProposeMove(b, pts, why, idx){
  if(!b) return;
  if(INTENT_MODE === "active" && INTENT_STATE && INTENT_STATE.activeStats){
    INTENT_STATE.activeStats.moveProposed = (INTENT_STATE.activeStats.moveProposed || 0) + 1;
  }
  if(typeof movePathDo === "function") return movePathDo(b, pts, why, idx);
  if(typeof movePath === "function") return movePath(b, pts, why, idx);
}

function intentProposeFight(b, nextState, why){
  if(!b) return;
  var s = String(nextState || "");
  if(s !== "patrol" && s !== "hold" && s !== "engage" && s !== "retreat") return;
  var was = b.state;
  if(INTENT_MODE === "active" && INTENT_STATE){
    var as = INTENT_STATE.activeStats;
    if(as) as.fightProposed = (as.fightProposed || 0) + 1;
    var cb = INTENT_STATE.committed[b.id] || (INTENT_STATE.committed[b.id] = {});
    cb.fight = s;
  }
  var r = typeof fightStateDo === "function" ? fightStateDo(b, nextState, why) : undefined;
  if(nextState !== was && typeof dlog === "function"){
    dlog(b, "бой", (was || "-") + " → " + nextState + (why ? " — " + why : ""), "_dlog2");
  }
  return r;
}

function intentReleaseFight(b, mode, why){
  if(!b) return;
  if(INTENT_MODE === "active" && INTENT_STATE && INTENT_STATE.activeStats){
    INTENT_STATE.activeStats.fightReleased = (INTENT_STATE.activeStats.fightReleased || 0) + 1;
    if(mode === "reset" && INTENT_STATE.committed[b.id]) INTENT_STATE.committed[b.id].fight = "patrol";
  }
  if(mode === "reset"){
    if(typeof fightResetDo === "function") return fightResetDo(b);
    if(typeof fightReset === "function") return fightReset(b);
  } else {
    if(typeof fightHoldOffDo === "function") return fightHoldOffDo(b, why);
    if(typeof fightHoldOff === "function") return fightHoldOff(b, why);
  }
}

// ---- (Этап 8.0.4) Единый активный канал командных планов T/CT "plan" ----

function _intentPlanCommitT(k, p){
  var tt = (p && p.tt) || (typeof teamTac !== "undefined" && teamTac ? teamTac.T : null);
  if(k === "phase") return typeof tPhaseSetDo === "function" ? tPhaseSetDo(tt, p.phase, p.why) : { ok: false };
  if(k === "site") return typeof tSetSiteDo === "function" ? tSetSiteDo(tt, p.site) : { ok: false };
  if(k === "execute") return typeof tRequestExecuteDo === "function" ? tRequestExecuteDo(tt, p.why, p.opts) : { ok: false };
  return { ok: false, why: "unknown_plan_kind:" + k };
}

function _intentPlanCommitCT(k, p){
  var ct = (p && p.ct) || (typeof teamTac !== "undefined" && teamTac ? teamTac.CT : null);
  return typeof ctPlanCommitDo === "function" ? ctPlanCommitDo(ct, k, p) : false;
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
  if(INTENT_MODE === "active"){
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
    var mk = intentMake({
      botId: "TEAM:" + tm,
      team: tm,
      source: src,
      channel: "plan",
      kind: k,
      priority: prio,
      epoch: epSpec,
      ttl: 640,
      payload: { team: tm, kind: k, site: siteVal ? String(siteVal) : null },
      evidence: o.evidence != null ? o.evidence : null,
      requiresAck: false
    });
    if(!mk.ok){
      as.contractRejected = (as.contractRejected || 0) + 1;
      if(mk.why === "stale_epoch") as.staleEpochRejected = (as.staleEpochRejected || 0) + 1;
      as.planRejected = (as.planRejected || 0) + 1;
      return { ok: false, why: mk.why, deferred: false };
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
  if(hasFn) return { ok: false, why: "non_serializable_action", deferred: false };
  if(tm === "T") return _intentPlanCommitT(k, p);
  return _intentPlanCommitCT(k, p);
}
