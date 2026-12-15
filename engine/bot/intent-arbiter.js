// [хозяева: intentArbiterMode, intentCompat, intentConstraintAdd, intentConstraintHas, intentConstraintPrune, intentDiagnostics, intentMake, intentPropose, intentResetMatch, intentResetRound, intentResolveChannel]
// Контракты и единый арбитр намерений (Этап 8.0, IntentProposal).
// Все намерения и ограничения строго JSON-сериализуемы (никаких JS-замыканий, Map/Set или часов хоста).
var INTENT_MODE = "off"; // "off" (8.0.0) | "shadow" (8.0.1) | "active" (8.0.2+)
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
  st.lastDecisions = [];
  return st;
}

function intentResetMatch(){
  INTENT_STATE = null;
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
    shadowStats: st.shadowStats,
    activeConstraintsBots: Object.keys(st.constraints).length
  };
}
