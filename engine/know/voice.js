// [хозяева: teamChannel, teamDeath, teamHeardToIntel, teamNotice, teamTick, teamVoiceFlushPlan] ======================= ВОЙС КОМАНДЫ (v241, из переделки 12_team.js) =======================
// Одно место на «что команда сказала друг другу» (docs/BRAIN.md (историческое, дизайн Этапа 2), раздел 3; шаг 3 PROMPTS.md).
// Слияние знания ботов — ТОЛЬКО через произнесённое: бот решает сказать по своему b.know
// (09_knowledge.js), фраза ждёт реакции и своей очереди в канале, звучит какое-то время, и
// лишь когда договорена — тиммейты получают её (knowCall → их собственное b.know).
// Чужое b.know здесь не читается и не пишется.
//
// Что говорят (повод — своё восприятие, без правил под ситуации):
//   see    — увидел врага (или того же — в новой зоне): «один A Main», «двое Mid, один с AWP»;
//   hear   — услышал шаги/стрельбу, которые не объясняет то, что команде уже сказано: «шаги Cave»; сколько их
//            по слуху (knowSources, зона и соседние) — «двое, шаги Cave»; стало больше — говорит снова (v226;
//            ProSettings: «слышишь одного — так и скажи, двоих — скажи ровно это»);
//   plant  — CT услышал/увидел плант: «ставят B!» (срочно);
//   defuse — T услышал дефуз: «дефузят!» (срочно);
//   death  — убили, а убийцу видел: «убили с Mid, AWP» (срочно; мёртвый успевает сказать ~2 с);
// Неточность как у человека: место — зона колл-аута (не точка), «один/двое/несколько»,
// из оружия — только AWP; содержимое фиксируется при решении сказать и к моменту, когда
// договорено, уже немного устарело. Задержка: реакция + время произнесения.
// Без повторов: доска threats — что команде уже сказано (по зонам); фраза, которую доска
// покрывает, не произносится — проверка при решении и ещё раз, когда подошла очередь.
// Канал один на команду: говорят по очереди, срочное — вне очереди; устаревшее выкидывается;
// при толпе в очереди неважное может не прозвучать (это разброс, не баг).
//
// В v166 план команды и коллы IGL — свои (tBrain / ctBrain), здесь только инфа о врагах.
// Случайность — своя (hashRand от тика и ника), игровой генератор не трогается: войс на
// бой и движение пока не влияет, отпечаток матча тот же.

var TEAM = {   // проектные числа переделки (BRAIN 1: фраза 0,5–2 с)
  react:    [0.3, 0.8],  // от события до начала фразы, с (зависит от того, кто и когда)
  sayBase:  0.4,         // время произнесения: база + на слово, с …
  sayWord:  0.15,
  sayMax:   2.0,         //   … не дольше (BRAIN 1: 0,5–2 с)
  stale:    3.0,         // фраза, ждавшая очереди дольше, — уже не актуальна, не говорится
  crowd:    3,           // столько и больше в очереди — неважное (hear) выкидывается
  board:    6.0,         // сколько сказанное о зоне считается «команда знает», с
  reTell:   2.0,         // того же видимого врага в новой зоне — не чаще, с (перестрелка на границе зон)
  deadTalk: 2.0          // мёртвый ещё договаривает, с
};
var TEAM_PRIO = {death: 2, plant: 2, defuse: 2, igl: 2, flash: 2, see: 1, script: 1, hear: 0};
var teamKnow = {};       // T / CT → teamKnowledge
function teamKnowReset(){ teamKnow = {}; }

function teamNew(team){
  return {
    key: matchNum + ":" + roundNum, team: team,
    threats: {},            // зона → {count, awp, tick, by, kind} — что команде уже сказано
    claimedPositions: {},   // botId → {corner, since} — заполнит позиционирование (шаг 5)
    openRequests: {},       // requestId → {askerId, target, responders: {botId: 'yes'|'no'|null}}
    planState: {type: "default", site: null, declaredAt: null, activeSetupId: null, label: null},
    planLog: [],            // смены плана за раунд: {tick, from, to, why}
    roundPick: null, roundSite: null, callMade: false,   // выбор на раунд (для памяти IGL), колл уже был
    queue: [],              // ждут своей очереди в канале
    speaking: null,         // кто говорит сейчас: {msg, end}
    seq: 0
  };
}
function teamOf(side){
  var key = matchNum + ":" + roundNum, T = teamKnow[side];
  // тик пошёл назад — матч начат заново («Сыграть» тот же номер): прошлое сказанное не в счёт
  if(!T || T.key !== key || T.at > tick) T = teamKnow[side] = teamNew(side);
  T.at = tick;
  return T;
}
function teamBot(id){ for(var i = 0; i < bots.length; i++) if(bots[i].id === id) return bots[i]; return null; }
function teamRand(b, salt){ return hashRand(tick*977 + (b.id.charCodeAt(b.id.length-1)||0)*131 + (b.id.charCodeAt(0)||0)*29 + salt); }
function teamSec(t){ return t*TICK_HZ; }
// одно и то же место для колла: та же зона или тот же бомбсайт (на сайте несколько мелких зон)
function teamSamePlace(a, b){ var g = knowGraph(); return a === b || (!!g.site[a] && g.site[a] === g.site[b]); }
function teamNear(z){ var g = knowGraph(); return [z].concat(g.adj[z] || []); }   // зона и соседние

// ---------- текст фразы ----------
function teamText(m){
  var z = m.zone ? knowZoneName(m.zone) : "";
  if(m.kind === "plant") return "ставят " + m.site + "!";
  if(m.kind === "defuse") return "дефузят!";
  if(m.kind === "death") return "убили с " + z + (m.awp ? ", AWP" : "");
  if(m.kind === "flash") return "флешу!";
  if(m.kind === "hear") return (m.count >= 3 ? "несколько, " : m.count === 2 ? "двое, " : "") + (m.sound === "hit" ? "стреляют по мне " : m.sound === "hurt" ? "ранение " : m.sound === "shots" ? "стреляют " : m.sound === "water" ? "шаги в воде " : m.sound === "nade" ? "граната с " : "шаги ") + z;
  var n = m.count >= 3 ? "несколько" : m.count === 2 ? "двое" : "один";
  if(m.awp && m.count === 1) return "AWP " + z;
  return n + " " + z + (m.awp ? ", один с AWP" : "");
}

// ---------- доска: покрывает ли уже сказанное эту фразу ----------
function teamCovered(T, m){
  if(m.kind === "plant" || m.kind === "defuse") return !!T.threats[m.kind];
  if(m.kind === "death" || m.kind === "igl" || m.kind === "script" || m.kind === "flash") return false;   // про своего убийцу / колл / свою гранату — всегда новость
  // звук — место понятно грубо: сказанное про эту зону или соседнюю — уже не новость
  // («двое» там, где сказано про одного, — новость)
  if(m.kind === "hear") return teamNear(m.zone).some(function(z){ var t = T.threats[z]; return t && tick - t.tick <= teamSec(TEAM.board) && (t.count || 0) >= (m.count || 1) && (m.sound !== "hit" || t.sound === "hit"); });
  var t = T.threats[m.zone];
  if(!t || tick - t.tick > teamSec(TEAM.board)) return false;
  return t.count >= m.count && (!m.awp || t.awp);    // «шаги там» (count 0) не покрывает «вижу одного»
}

// ---------- решить сказать: своя фраза уходит в канал после реакции ----------
function teamPropose(b, m){
  var T = teamOf(b.team);
  if(teamCovered(T, m)) return;
  // своя ещё не сказанная фраза о той же зоне — дополняется (успел увидеть второго)
  var V = b.voice; if(!V) return;
  for(var i = 0; i < V.pending.length; i++){
    var p = V.pending[i];
    if(p.kind === m.kind && p.zone === m.zone && p.kind !== "hear" && p.kind !== "igl" && p.kind !== "script" && p.kind !== "flash"){
      p.count = Math.max(p.count || 0, m.count || 0); p.awp = p.awp || m.awp; p.text = teamText(p);
      (m.ids || []).forEach(function(id){ if(p.ids.indexOf(id) < 0) p.ids.push(id); });
      return;
    }
  }
  m.by = b.id; m.made = tick; m.id = ++T.seq;
  var r = TEAM.react[0] + (TEAM.react[1]-TEAM.react[0])*teamRand(b, m.id);
  m.ready = m.kind === "flash" ? tick : tick + Math.round(teamSec(r));   // «флешу!» — своё действие, замечать нечего: говорит сразу
  m.text = teamText(m);
  V.pending.push(m);
}

// ---------- поводы: по своему b.know ----------
function teamNotice(b){
  var K = b.know, V = b.voice; if(!K) return;
  // see: видимые САМИМ враги по зонам. (v432, М167, м1 Mirage р11: TN1R со спавна давал «один A Trash», «один Ticket» — их видел sh1ro)
  // в знании «видим» — это радар команды; говорит тот, кто видит сам, остальные и так знают по радару
  var byZone = {};
  for(var id in K.enemies){
    var B = K.enemies[id]; if(!B.visible || !B.mine) continue;
    var z = B.last.zone; if(!z) continue;
    (byZone[z] = byZone[z] || []).push(B);
  }
  for(var z2 in byZone){
    var L = byZone[z2], fresh = false, awp = false;
    L.forEach(function(B){
      var t = V.told[B.id];
      if(!t || (!teamSamePlace(t.zone, z2) && tick - t.tick > teamSec(TEAM.reTell))) fresh = true;
      if(B.last.weapon === "AWP") awp = true;
    });
    if(!fresh) continue;
    L.forEach(function(B){ V.told[B.id] = {zone: z2, tick: tick}; });
    teamPropose(b, {kind: "see", zone: z2, count: L.length, awp: awp, ids: L.map(function(B){ return B.id; })});
  }
  // hear: свои новые звуки этого тика (K.heard — уже с ошибкой «на слух»)
  for(var i = K.heard.length-1; i >= 0 && K.heard[i].tick === tick; i--){
    var s = K.heard[i];
    if(s.kind === "plant" && b.team === "CT"){ teamPropose(b, {kind: "plant", site: knowNearestSite(s.x, s.y)}); continue; }
    if(s.kind === "defuse" && b.team === "T"){ teamPropose(b, {kind: "defuse"}); continue; }
    // (док 6, п.19: р15 T закинули с B Apartments смок, флешку и HE — «прилетела из B Apartments» было только надписью, знание команды
    // не менялось, ротации не было) откуда кинули гранату — тоже «слышу врага там»: говорится в войс и идёт в знание команды
    if(s.kind !== "steps" && s.kind !== "water" && s.kind !== "shots" && s.kind !== "nade" && s.kind !== "hit" && s.kind !== "hurt") continue;
    if(!s.zone) continue;
    // шумит тот, кого я вижу или видит радар команды — про него уже есть «see»
    var vis = (b._visible || []).some(function(e){ return DM.hypot(e.x-s.x, e.y-s.y) <= s.err + 30; });
    if(!vis && K && K.enemies){
      for(var vid in K.enemies){
        var Bv = K.enemies[vid];
        if(Bv && Bv.visible && Bv.last && DM.hypot(Bv.last.x - s.x, Bv.last.y - s.y) <= s.err + 120 &&
           (Bv.last.z == null || s.z == null || typeof navSameFloorZ !== "function" || navSameFloorZ(Bv.last.z, s.z, 128))){
          vis = true; break;
        }
      }
    }
    if(vis) continue;
    // тот же шум продолжается (стрельба, бег) — сказал один раз; снова — только после
    // паузы TEAM.board без звуков в этой зоне — или когда по слуху их стало больше; обстрел себя (hit) — всегда срочно
    var near = teamNear(s.zone), quietFor = Infinity, told = 0;
    var vt0 = V.heardAt[s.zone]; if(vt0 !== undefined){ quietFor = Math.min(quietFor, tick - vt0.tick); told = Math.max(told, vt0.n); }
    // считаем разные источники именно в s.zone (или на границе перехода <= 160 px), не плюсуя далёкие соседние зоны
    var n = Math.min(aliveCount(b.team === "CT" ? "T" : "CT"), knowSources(K, function(h){
      return h.zone === s.zone || (near.indexOf(h.zone) >= 0 && DM.hypot(h.x - s.x, h.y - s.y) <= 160);
    }, KNOW.srcSec).length);
    if(n <= 0 && s.kind === "hit") n = 1;
    if(n <= 0) continue;
    var again = quietFor < teamSec(TEAM.board);
    V.heardAt[s.zone] = {tick: tick, n: again ? Math.max(told, n) : n};
    if(again && n <= told && s.kind !== "hit") continue;
    teamPropose(b, {kind: "hear", zone: s.zone, sound: s.kind, count: n});
  }
  // plant: видел, как ставят (CT)
  // plant: видел, как ставят, — или узнал, где бомба (писк, увидел бомбу): говорит команде (CT)
  var pSite = K.plantSeen || (K.planted && !K.plantGuess && K.plantSite);   // (v409) догадку «там никого не было — значит там» не говорит
  if(b.team === "CT" && pSite && !V.plantSaid){ V.plantSaid = true; teamPropose(b, {kind: "plant", site: pSite}); }
}

// ---------- смерть (feedKill, 20_hud.js): видел убийцу — успевает сказать, откуда ----------
function teamDeath(att, vic){
  if(roundState !== "live" || !att || att.team === vic.team || !vic.know || !vic.voice) return;
  // остальное недосказанное мёртвый уже не скажет
  vic.voice.pending = [];
  var B = vic.know.enemies[att.id];
  // (00_PLAN, аудит 2.2) не видел убийцу — по попаданиям / звуку выстрела понятно, откуда стреляли, примерно (±90 px, как было в 190):
  // «стреляли с …» — фраза «слышу» (как шаги), доходит до команды, когда договорена
  if(!B || !B.visible){
    var hs = vic.heardSound;
    if(!hs || hs.src !== att.id || hearIsNadeObj(hs) || tick - hs.tick > 4*TICK_HZ) return;
    var zS = knowZoneAt(hs.x, hs.y); if(!zS) return;
    vic.voice.diedAt = tick; teamPropose(vic, {kind: "hear", afterDeath: true, zone: zS, sound: "shots", count: 1}); return;
  }
  vic.voice.diedAt = tick;
  teamReleasePosition(vic);
  teamPropose(vic, {kind: "death", zone: B.last.zone, enemy: att.id, awp: B.last.weapon === "AWP"});
}

// (v654 Фаза E, Разделы 6/8) Учёт занятых позиций и открытых запросов помощи внутри команды
function teamClaimPosition(b, pt, tag){
  if(!b || !b.team || !pt) return null;
  var T = teamOf(b.team);
  if(!T.claimedPositions) T.claimedPositions = {};
  var ptZ = pt.z != null ? pt.z : b.z;
  var zn = typeof zoneIdAt3 === "function" ? zoneIdAt3(pt.x, pt.y, ptZ) : (typeof zoneIdAt === "function" ? zoneIdAt(pt.x, pt.y) : null);
  T.claimedPositions[b.id] = { x: pt.x, y: pt.y, z: ptZ, zone: zn, tag: String(tag || ""), since: tick };
  return T.claimedPositions[b.id];
}
function teamReleasePosition(b){
  if(!b || !b.team) return;
  var T = teamOf(b.team);
  if(T && T.claimedPositions && T.claimedPositions[b.id]) delete T.claimedPositions[b.id];
}
function teamRequestHelp(b, kind, target, urgency){
  if(!b || !b.alive || !b.team) return null;
  var T = teamOf(b.team);
  if(!T.openRequests) T.openRequests = {};
  var kStr = String(kind || "support"), tStr = String(target || "site");
  var reqId = b.id + ":" + kStr + ":" + tStr;
  var ex = T.openRequests[reqId];
  if(ex && tick - ex.tick < 8 * TICK_HZ){
    ex.urgency = Math.max(ex.urgency || 0, Number(urgency) || 0);
    return reqId;
  }
  T.openRequests[reqId] = { id: reqId, askerId: b.id, kind: kStr, target: tStr, urgency: +(Number(urgency) || 0.5).toFixed(2), tick: tick, ttl: 8 * TICK_HZ, responders: {} };
  return reqId;
}
function teamRespondHelp(b, reqId, answer){
  if(!b || !b.alive || !b.team || !reqId) return false;
  var T = teamOf(b.team), req = T && T.openRequests && T.openRequests[reqId];
  if(!req) return false;
  if(!req.responders) req.responders = {};
  req.responders[b.id] = answer === "yes" ? "yes" : "no";
  return true;
}
function teamOpenRequests(team){
  var T = teamOf(team), out = [];
  if(!T || !T.openRequests) return out;
  Object.keys(T.openRequests).forEach(function(id){
    var r = T.openRequests[id], ab = teamBot(r.askerId);
    if(!ab || !ab.alive || tick - r.tick > (r.ttl || 8 * TICK_HZ)){ delete T.openRequests[id]; return; }
    out.push(r);
  });
  return out;
}

// ---------- канал команды ----------
function teamHeardDied(team, n){
  var c = knowGraph().c[n.zone]; if(!c) return false;
  var fd = teamIntel && teamIntel[team] && teamIntel[team].foeDied;
  return !!(fd && fd.some(function(g){ return g.tick >= n.made && DM.hypot(g.x-c.x, g.y-c.y) <= 300; }));
}
function teamChannel(T){
  var mates = bots.filter(function(b){ return b.team === T.team; });
  if(T.openRequests){
    Object.keys(T.openRequests).forEach(function(rid){
      var rq = T.openRequests[rid], ab = teamBot(rq.askerId);
      if(!ab || !ab.alive || tick - rq.tick > (rq.ttl || 8 * TICK_HZ)) delete T.openRequests[rid];
    });
  }
  if(T.claimedPositions){
    Object.keys(T.claimedPositions).forEach(function(bid){
      var cb = teamBot(bid);
      if(!cb || !cb.alive) delete T.claimedPositions[bid];
    });
  }
  // готовые фразы — в очередь
  mates.forEach(function(b){
    var V = b.voice; if(!V) return;
    V.pending = V.pending.filter(function(m){
      if(m.ready > tick) return true;
      T.queue.push(m); return false;
    });
  });
  // договорил — все живые свои получили
  var S = T.speaking;
  if(S && tick >= S.end){
    T.speaking = null;
    var m = S.msg;
    var deadIds = m.ids && m.ids.length && !m.ids.some(function(id){ var e = teamBot(id); return e && e.alive; });
    var deadHear = m.kind === "hear" && m.zone && teamHeardDied(T.team, m);
    if(!deadIds && !deadHear){
      if(m.kind === "plant" || m.kind === "defuse") T.threats[m.kind] = {tick: tick, by: m.by};
      else if(m.zone && m.kind !== "death" && m.kind !== "script"){   // «дым там» — не угроза на доске
        var t = T.threats[m.zone], fresh = t && tick - t.tick <= teamSec(TEAM.board);
        T.threats[m.zone] = {count: Math.max(m.count || 0, fresh ? t.count || 0 : 0), awp: !!m.awp || (fresh && t.awp),
                             tick: tick, by: m.by, kind: m.kind, sound: m.sound || (fresh && t.sound) || null};
      }
      // (этап 3, P2-2) «флешу!» — кто дослушал до хлопка, знает и отворачивается (detonate)
      if(m.kind === "flash" && m.nade){ m.nade.warned = m.nade.warned || {}; mates.forEach(function(o){ if(o.alive && o.id !== m.by) m.nade.warned[o.id] = tick; }); }
      mates.forEach(function(o){ if(o.alive && o.id !== m.by) knowCall(o, m); });
      knowCall(teamAgent(T.team), m);   // (этап 2, P1-2) договорённое — в знание команды
      teamHeardToIntel(T.team, m);
      if(m.kind !== "death" && (typeof aliveCount !== "function" || aliveCount(T.team) > 1)){
        voiceFeed(T.team, m.by, m.text, VOICE_KIND[m.kind] || "plan");
      }
    }
  }
  if(T.speaking || !T.queue.length) return;
  // кто следующий: срочное — первым, дальше по порядку
  var prioOf = function(q){ return (q.kind === "hear" && q["sound"] === "hit") ? 1 : TEAM_PRIO[q.kind]; };
  T.queue.sort(function(a, b){ var pb = (b.kind === "hear" && b["sound"] === "hit") ? 1 : TEAM_PRIO[b.kind]; return (pb - prioOf(a)) || (a.ready - b.ready) || (a.id - b.id); });
  while(T.queue.length){
    var crowd = T.queue.length >= TEAM.crowd;
    var n = T.queue.shift(), sp = teamBot(n.by), why = null;
    if(tick - n.ready > teamSec(TEAM.stale)) why = "устарело";
    else if(teamCovered(T, n)) why = "уже сказано";
    // про кого хотел сказать — уже в киллфиде (смерть видят все): говорить не о ком
    else if(n.ids && !n.ids.some(function(id){ var e = teamBot(id); return e && e.alive; })) why = "враг уже убит";
    // (п.15 владельца 29.10, м1 р4: «слышу гранату с B Short» сказано через 1,5 с после того, как бросившего убили там же, — ушло в инфу
    // как враг за дымом) звук без имени: после него в этой зоне убит враг (киллфид) — это был он; правило v273 (knowKill: свой звук
    // ≤ 300 px от места фрага, полученный до него, забывается) — и для колла, который ещё не прозвучал
    else if(n.kind === "hear" && n.zone && teamHeardDied(T.team, n)) why = "враг уже убит";
    else if(crowd && prioOf(n) === 0) why = "не до того — в канале толпа";
    else if(!sp || (!sp.alive && !((n.kind === "death" || (n.kind === "hear" && n.afterDeath)) && tick - sp.voice.diedAt <= teamSec(TEAM.deadTalk)))) why = "говорящий погиб";
    if(why) continue;   // не прозвучало (устарело / уже сказано / враг убит / толпа / говорящий погиб)
    var words = n.text.split(/\s+/).length;
    var dur = Math.min(TEAM.sayMax, Math.max(0.5, TEAM.sayBase + TEAM.sayWord*words));
    T.speaking = {msg: n, end: tick + Math.round(teamSec(dur))};
    break;
  }
}

// договорённое в войсе — в память команды (teamIntel): без утечки правды, по гипотезам знания команды teamAgent
function teamHeardToIntel(team, m){
  var g = knowGraph();
  if(m.kind === "plant" && SITES[m.site]){
    var st = SITES[m.site];
    if(typeof reachOpen === "function" && typeof REACH_E !== "undefined" && REACH_E[team] && typeof BZ !== "undefined" && BZ.idx){
      var zP = typeof zoneIdAt3 === "function" ? zoneIdAt3(st.x, st.y, st.z) : (typeof zoneIdAt === "function" ? zoneIdAt(st.x, st.y) : null), ziP = zP ? BZ.idx[zP] : undefined;
      if(ziP !== undefined){
        var bestP = null, bestEt = Infinity;
        for(var pid in REACH_E[team]){ var pe = REACH_E[team][pid]; if(pe && pe[ziP] < bestEt){ bestEt = pe[ziP]; bestP = pid; } }
        if(bestP) reachOpen(team, st.x, st.y, bestP, st.z);
      }
    }
    intelPush(team, {type:"sound", x:st.x, y:st.y, z:st.z, id:"?", by:m.by, kind:"plant", conf:0.9});
    teamIntel[team].plantHeard = {site:m.site, tick:tick, x:st.x, y:st.y, z:st.z};
    return;
  }
  if(m.kind !== "hear" || !g.c[m.zone]) return;
  var mz = (typeof ZONE_Z !== "undefined" && ZONE_Z[m.zone] != null) ? ZONE_Z[m.zone] : null;
  var cf = m.sound === "hit" ? 0.7 : 0.4, cands = [], TA = typeof teamAgent === "function" ? teamAgent(team) : null;
  if(TA && TA.know && TA.know.enemies){
    for(var eid in TA.know.enemies){
      var B = TA.know.enemies[eid]; if(!B || B.visible) continue;
      var bestH = null;
      (B.hyps || []).forEach(function(h){
        if(h.heard && h.voice && h.zone === m.zone && h.htick === tick && h.weight >= 0.35 && (!bestH || h.weight > bestH.weight)) bestH = h;
      });
      if(bestH) cands.push({id: eid, w: bestH.weight, x: bestH.x != null ? bestH.x : g.c[m.zone].x, y: bestH.y != null ? bestH.y : g.c[m.zone].y, z: bestH.z != null ? bestH.z : mz});
    }
  }
  if(cands.length){
    cands.sort(function(a, b){ return b.w - a.w; });
    var lim = Math.min(cands.length, Math.max(1, m.count || 1));
    for(var ci = 0; ci < lim; ci++){
      var c = cands[ci];
      intelPush(team, {type:"sound", x:c.x, y:c.y, z:c.z != null ? c.z : mz, id:c.id, by:m.by, kind:m.sound, conf:cf, count:m.count});
    }
    return;
  }
  if(typeof reachOpen === "function" && typeof REACH_E !== "undefined" && REACH_E[team] && typeof BZ !== "undefined" && BZ.idx && BZ.idx[m.zone] !== undefined){
    var ziH = BZ.idx[m.zone], bestHId = null, bestHEt = Infinity;
    for(var hid in REACH_E[team]){ var he = REACH_E[team][hid]; if(he && he[ziH] < bestHEt){ bestHEt = he[ziH]; bestHId = hid; } }
    if(bestHId) reachOpen(team, g.c[m.zone].x, g.c[m.zone].y, bestHId, mz);
  }
  intelPush(team, {type:"sound", x:g.c[m.zone].x, y:g.c[m.zone].y, z:mz, id:"?", by:m.by, kind:m.sound, conf:cf, count:m.count});
}
// ---------- раз в тик, после knowTick ----------
function teamTick(){
  if(roundState !== "live") return;
  var key = matchNum + ":" + roundNum;
  bots.forEach(function(b){
    if(!b.voice || b.voice.key !== key) b.voice = {key: key, pending: [], told: {}, heardAt: {}, plantSaid: false, diedAt: null};
    if(b.alive) teamNotice(b);
  });
  teamChannel(teamOf("T"));
  teamChannel(teamOf("CT"));
}
function teamVoiceFlushPlan(team){
  var T = teamOf(team);
  if(T && Array.isArray(T.queue)){
    for(var qi = T.queue.length - 1; qi >= 0; qi--){
      var m = T.queue[qi];
      if(m && (m.kind === "igl" || m.kind === "script")) T.queue.splice(qi, 1);
    }
  }
  bots.forEach(function(b){
    if(b.team !== team || !b.voice || !Array.isArray(b.voice.pending)) return;
    for(var pi = b.voice.pending.length - 1; pi >= 0; pi--){
      var pm = b.voice.pending[pi];
      if(pm && (pm.kind === "igl" || pm.kind === "script")) b.voice.pending.splice(pi, 1);
    }
  });
}
function voiceRoundReset(b){ b.voice = null; }

