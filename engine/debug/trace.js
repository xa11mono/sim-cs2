// [хозяева: dlog, dlogBot, dlogOf, dlogTeam] ---- (v384) журнал решений бота для отметок владельца: последние DLOG_SEC с — смена задачи места (и отказ), заказ / бросок гранаты (и
// почему нет), смена причины взгляда. Только запись — игру не меняет.
// (Р3.3, 25.11) след решений — вне состояния игры: хранилище DLOG по номеру бота (было b._dlog / b._dlog2 / b._dlLook / b._dlMove — в
// объектах ботов, в снимке). DLOG.on управляет необязательным следом для отметок. Два журнала, нужные PROB, пишутся независимо
// и доступны наблюдателю через dlogOf(b[, ключ]). При перемотке назад записи «из будущего» отбрасываются.
// Запись: место (setPost / clearPost — 110), гранаты (assignNade / throwNade — 380), бой (fightState — 500) — у хозяев (17.11, модули: без
// подмены функций); взгляд и ход — обёртка над teamBrains (contact, не канал). Числа — проектные
var DLOG_SEC = 15, DLOG_MAX = 60, DLOG = {on: true, by: {}, observed: {}};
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
(function(){
  var tb = teamBrains;
  teamBrains = function(){
    var r = tb.apply(this, arguments);
    for(var i = 0; i < bots.length; i++){ var b = bots[i]; if(!b.alive) continue;
      var lr = b.lookReason || "";
      var B = dlogBot(b);
      if(lr !== B.look){ B.look = lr; if(lr) dlog(b, "взгляд", lr); }
      // (15.11, перестройка, фаза 2: разбор решения по каждому каналу) ход — почему шагом / бегом / стоит (move); отдельный журнал
      // _dlog2: _dlog читает счёт ошибок движения (problem-watch, «залип»), новые записи сдвинули бы его счёт
      var mv = (b.walking ? "шагом: " + (b._walkWhy || "?") : b._runWhy ? "бегом: " + b._runWhy : "бегом") + (b._stopWhy ? " · стоп: " + b._stopWhy : "");
      if(DLOG.on && mv !== B.move){ B.move = mv; dlog(b, "ход", mv, "_dlog2"); } }
    return r; };
})();
