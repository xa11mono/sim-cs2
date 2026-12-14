// [хозяева: dlog, dlogAfterTeamBrains, dlogBot, dlogOf, dlogTeam] ---- (v384) журнал решений бота для отметок владельца: последние DLOG_SEC с — смена задачи места (и отказ), заказ / бросок гранаты (и
// почему нет), смена причины взгляда. Только запись — игру не меняет.
// (Р3.3, 25.11) след решений — вне состояния игры: хранилище DLOG по номеру бота (было b._dlog / b._dlog2 / b._dlLook / b._dlMove — в
// объектах ботов, в снимке). DLOG.on управляет необязательным следом для отметок. Два журнала, нужные PROB, пишутся независимо
// и доступны наблюдателю через dlogOf(b[, ключ]). При перемотке назад записи «из будущего» отбрасываются.
// Запись: место (setPost / clearPost — 110), гранаты (assignNade / throwNade — 380), бой (fightState — 500) — у хозяев (17.11, модули: без
// подмены функций); взгляд и ход — обёртка над teamBrains (contact, не канал). Числа — проектные
var DLOG_SEC = 15, DLOG_MAX = 60, DLOG = {on: true, by: {}, observed: {}, dec: {on: false, max: 4000, buf: [], violations: [], tickId: -1, tickState: {}, lastTask: {}, lastLook: {}, prevLookSel: {}}};
DLOG.decReset = function(){
  var d = DLOG.dec;
  d.buf.length = 0; d.violations.length = 0; d.tickId = -1; d.tickState = {}; d.lastTask = {}; d.lastLook = {}; d.prevLookSel = {};
};
function dlogReset(){
  DLOG.by = {}; DLOG.observed = {};
  if(typeof DLOG.decReset === "function") DLOG.decReset();
}
DLOG._decTickSync = function(){
  var d = DLOG.dec;
  if(d.tickId !== tick){ d.tickId = tick; d.tickState = {}; }
};
DLOG._decPush = function(entry){
  var d = DLOG.dec;
  d.buf.push(entry);
  if(d.buf.length > d.max) d.buf.shift();
};
DLOG._decViol = function(v){
  var d = DLOG.dec;
  d.violations.push(v);
  if(d.violations.length > 1000) d.violations.shift();
};
DLOG.decTask = function(b, prevTag, reqTag, res, source){
  var d = DLOG.dec;
  if(!d || !d.on || !b) return;
  DLOG._decTickSync();
  var st = d.tickState[b.id] || (d.tickState[b.id] = {taskWrites: [], lookSel: null, lookWriters: [], lookWrites: 0});
  var ok = !!(res && res.ok);
  var newTag = (b.post && b.post.tag) || (ok ? reqTag : prevTag) || null;
  if(ok && newTag !== prevTag){
    st.taskWrites.push({prev: prevTag || null, next: newTag, source: source || null});
    if(st.taskWrites.length > 1){
      var ws = st.taskWrites.slice();
      var isSeqClearSet = ws.length === 2 && ws[0].source === "clearPost" && ws[1].source === "setPost" && ws[0].prev !== ws[1].next;
      DLOG._decViol({tick: tick, round: typeof roundNum !== "undefined" ? roundNum : 0, bot: b.id, team: b.team, type: "MULTI_TASK_WRITE_IN_TICK", conflicting: !isSeqClearSet, writes: ws});
    }
  }
  var lkKey = (prevTag || "") + "->" + (reqTag || "") + "|" + (ok ? 1 : 0) + "|" + (res && res.why ? res.why : "");
  if(ok && newTag !== prevTag || d.lastTask[b.id] !== lkKey){
    d.lastTask[b.id] = lkKey;
    DLOG._decPush({
      tick: tick, round: typeof roundNum !== "undefined" ? roundNum : 0, kind: "task",
      bot: b.id, team: b.team, source: source || null,
      prevTag: prevTag || null, reqTag: reqTag || null, ok: ok, lv: res && res.lv != null ? res.lv : null,
      why: res && res.why ? res.why : null, appliedTag: newTag
    });
  }
};
DLOG.decLook = function(b, phase, data){
  var d = DLOG.dec;
  if(!d || !d.on || !b) return;
  DLOG._decTickSync();
  var st = d.tickState[b.id] || (d.tickState[b.id] = {taskWrites: [], lookSel: null, lookWriters: [], lookWrites: 0});
  if(phase === "select"){
    st.lookSel = {kind: data.kind || null, lvl: data.lvl || 0, rawKind: data.rawKind || null, throwHold: !!data.throwHold, tick: tick};
    d.prevLookSel[b.id] = st.lookSel;
    var lkKey = (data.kind || "") + "|" + (data.lvl || 0) + "|" + (data.throwHold ? 1 : 0);
    if(d.lastLook[b.id] !== lkKey){
      d.lastLook[b.id] = lkKey;
      DLOG._decPush({
        tick: tick, round: typeof roundNum !== "undefined" ? roundNum : 0, kind: "look_select",
        bot: b.id, team: b.team, task: b.post && b.post.tag ? b.post.tag : null,
        selectedKind: data.kind || null, selectedLvl: data.lvl || 0, rawKind: data.rawKind || null,
        decisionOwner: "lookArbiter"
      });
    }
    return;
  }
  if(phase === "write"){
    var wr = data && data.writer ? data.writer : "unknown";
    st.lookWrites++;
    if(st.lookWriters.indexOf(wr) < 0) st.lookWriters.push(wr);
    var activeSel = st.lookSel || (d.prevLookSel[b.id] && (tick - d.prevLookSel[b.id].tick <= 2) ? d.prevLookSel[b.id] : null);
    var ownerConflict = (wr === "stepBot:move" && activeSel && activeSel.kind != null && activeSel.kind !== "move" && !activeSel.throwHold) ||
      (st.lookWriters.length > 1 && st.lookWriters.indexOf("stepBot:move") >= 0 && st.lookWriters.some(function(w){ return w !== "stepBot:move" && !(w === "turn:lookFace" && data && data.why === "init"); }));
    if(ownerConflict){
      DLOG._decViol({
        tick: tick, round: typeof roundNum !== "undefined" ? roundNum : 0, bot: b.id, team: b.team,
        type: "LOOK_OWNER_CONFLICT", selectedKind: activeSel ? activeSel.kind : null, selectedLvl: activeSel ? activeSel.lvl : 0,
        decisionOwner: "lookArbiter", writer: wr, writers: st.lookWriters.slice(), why: data && data.why ? data.why : null,
        task: b.post && b.post.tag ? b.post.tag : null
      });
    }
    if(st.lookWriters.length > 1 && !(st.lookWriters.length === 2 && st.lookWriters.indexOf("turn:lookFace") >= 0 && (data && data.why === "init"))){
      var isConflicting = st.lookWriters.indexOf("stepBot:move") >= 0 || st.lookWriters.some(function(w){ return w === "turn:lookFace"; });
      DLOG._decViol({
        tick: tick, round: typeof roundNum !== "undefined" ? roundNum : 0, bot: b.id, team: b.team,
        type: "MULTI_FACING_WRITE_IN_TICK", writers: st.lookWriters.slice(), conflicting: isConflicting,
        selectedKind: activeSel ? activeSel.kind : null, why: data && data.why ? data.why : null
      });
    }
  }
};
function dlogBot(b){ return DLOG.by[b.id] || (DLOG.by[b.id] = {}); }
function dlogOf(b, key){
  if(!b) return [];
  var k = key || "_dlog";
  if(k === "*"){
    var channels = [
      [DLOG.by[b.id] && DLOG.by[b.id]._dlogK, 0, false],
      [b.team && DLOG.by["team:" + b.team] && DLOG.by["team:" + b.team]._dlog, 1, true],
      [DLOG.observed[b.id] && DLOG.observed[b.id]._dlogA || (DLOG.by[b.id] && DLOG.by[b.id]._dlogA), 2, false],
      [DLOG.observed[b.id] && DLOG.observed[b.id]._dlog || (DLOG.by[b.id] && DLOG.by[b.id]._dlog), 3, false],
      [DLOG.by[b.id] && DLOG.by[b.id]._dlogL, 4, false],
      [DLOG.by[b.id] && DLOG.by[b.id]._dlogF, 5, false],
      [DLOG.by[b.id] && DLOG.by[b.id]._dlogG, 6, false],
      [DLOG.by[b.id] && DLOG.by[b.id]._dlogM, 7, false],
      [DLOG.by[b.id] && DLOG.by[b.id]._dlog2, 8, false]
    ];
    var out = [], seen = {};
    channels.forEach(function(ch){
      var L = ch[0], ord = ch[1], isTeam = ch[2]; if(!L || !L.length) return;
      L.forEach(function(e){
        if(!e || e[0] > tick || tick - e[0] > DLOG_SEC*TICK_HZ) return;
        var kind = isTeam ? "команда:" + e[1] : e[1];
        var dk = e[0] + "|" + kind + "|" + e[2];
        if(seen[dk]) return; seen[dk] = 1;
        out.push({row: e.length > 3 ? [e[0], kind, e[2], e[3]] : [e[0], kind, e[2]], ord: ord});
      });
    });
    out.sort(function(a, c){ return (a.row[0] - c.row[0]) || (a.ord - c.ord); });
    return out.map(function(x){ return x.row; });
  }
  var B = (k === "_dlog" || k === "_dlogA") ? (b.team ? DLOG.observed[b.id] : DLOG.by[b.id]) : DLOG.by[b.id];
  var L = (B && B[k]) || [];
  return L.length && L[L.length-1][0] > tick ? L.filter(function(e){ return e[0] <= tick; }) : L;
}
// (Р3.2, канал «команда») след решений команды (фаза плана и т. п.) — вне состояния игры, как след бота: dlogTeam("T", вид, текст)
function dlogTeam(side, kind, text){ if(!DLOG.on || !side) return; dlog({id: "team:" + side}, kind, text); }
// data — поля записи для инструментов (сторож PROB читает их, а не текст; Р-9)
function dlog(b, kind, text, key, data){
  if(!b) return;
  var k = key || "_dlog", required = b.team && (k === "_dlog" || k === "_dlogA");
  if(!DLOG.on && !required) return;
  var B = required ? DLOG.observed[b.id] || (DLOG.observed[b.id] = {}) : dlogBot(b);
  var L = B[k] || (B[k] = []);
  if(required && DLOG.on) dlogBot(b)[k] = L;
  while(L.length && L[L.length-1][0] > tick) L.pop();   // время назад (перемотка, новый матч) — записи «из будущего» не нужны
  var last = L[L.length-1];
  if(last && last[1] === kind && last[2] === text && tick - last[0] < TICK_HZ) return;   // то же — не чаще раза в секунду
  L.push(data ? [tick, kind, text, data] : [tick, kind, text]);
  while(L.length && (L.length > DLOG_MAX || tick - L[0][0] > DLOG_SEC*TICK_HZ)) L.shift();
}
function dlogAfterTeamBrains(){
  for(var i = 0; i < bots.length; i++){ var b = bots[i]; if(!b.alive) continue;
    var lr = b.lookReason || "";
    var B = dlogBot(b);
    if(lr !== B.look){ B.look = lr; if(lr) dlog(b, "взгляд", lr); }
    // (15.11, перестройка, фаза 2: разбор решения по каждому каналу) ход — почему шагом / бегом / стоит (move); отдельный журнал
    // _dlog2: _dlog читает счёт ошибок движения (problem-watch, «залип»), новые записи сдвинули бы его счёт
    var mv = (b.walking ? "шагом: " + (b._walkWhy || "?") : b._runWhy ? "бегом: " + b._runWhy : "бегом") + (b._stopWhy ? " · стоп: " + b._stopWhy : "");
    if(DLOG.on && mv !== B.move){ B.move = mv; dlog(b, "ход", mv, "_dlog2"); } }
}
