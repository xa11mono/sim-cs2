// [хозяева: labRecStart, labRecTick, labRecStop] (28.11, Scenario Lab S-8 / S-10) запись сценария лаборатории — ТОЛЬКО НА ЧТЕНИЕ: события
// симуляции через шину simEvOn (engine/match/journal.js: убийства, урон, броски и разрывы гранат, войс, смена сайта, конец раунда) и опрос
// состояния после тика (фаза и тактика T, расстановка CT, бомба — закладка / установлена / дефуз / взрыв, отклонённые переколы строгого
// режима). Пишет только свою переменную LABREC (класс «диагностика», вне снимка): решения, RNG и порядок исполнения не меняются
// (проверка — отпечаток с записью и без). labRecTick зовёт драйвер (страница лаборатории или tools/lab/run.js) после stepTick, игра его не
// зовёт. Перемотка восстанавливает игру снимком (src/snapshot.js mkGoTo) — запись на ней не пересобирается: события с тиком больше
// текущего при пересчёте не дублируются (ключ события — тик + вид + участники).
var LABREC = null, LABREC_HOOKED = false;   // подписка на шину — один раз за страницу
function labRecStart(meta){
  LABREC = {on: true, meta: meta || {}, t0: tick, round0: roundNum, match: matchNum, ev: [], keys: {}, last: {}, end: null};
  if(!LABREC_HOOKED){ LABREC_HOOKED = true;
    var put = function(e){ var R = LABREC; if(!R || !R.on) return; var k = e.t + "|" + e.k + "|" + (e.a || "") + "|" + (e.v || "") + "|" + (e.x || "");
      if(R.keys[k]) return; R.keys[k] = 1; R.ev.push(e); };
    var id = function(b){ return b && b.id != null ? b.id : null; };
    simEvOn("feedKill", function(ph, A){ if(ph === "in") put({t: tick, k: "kill", a: id(A[0]), v: id(A[1]), x: A[2] || null, hs: !!A[3]}); });
    simEvOn("applyDamage", function(ph, A, r){ if(ph === "out" && A[1]) put({t: tick, k: "dmg", a: id(A[0]), v: id(A[1]), x: Math.round(A[2] || 0), src: A[3] || null}); });
    simEvOn("throwNade", function(ph, A){ if(ph === "in" && A[0]) put({t: tick, k: "throw", a: id(A[0]), x: A[1], why: A[5] || null, tx: Math.round(A[2] || 0), ty: Math.round(A[3] || 0)}); });
    simEvOn("detonate", function(ph, A){ var n = A[0]; if(ph === "in" && n) put({t: tick, k: "det", a: n.owner || null, x: n.type, px: Math.round(n.x || 0), py: Math.round(n.y || 0)}); });
    simEvOn("voiceFeed", function(ph, A){ if(ph === "in") put({t: tick, k: "voice", a: A[1] || null, v: A[0], x: String(A[2] || "").slice(0, 160), kind: A[3] || null}); });
    simEvOn("tSetSite", function(ph, A){ if(ph === "in" && A[0] && A[1] && A[0].site !== A[1]) put({t: tick, k: "recall", a: A[0].site || null, v: A[1]}); });
    simEvOn("endRound", function(ph, A){ if(ph === "in") put({t: tick, k: "roundEnd", a: A[0], x: A[1] || null, r: roundNum}); });
  }
  return LABREC;
}
// после тика: изменения, которых нет в шине (фаза / тактика, расстановка CT, бомба, отклонённые переколы)
function labRecTick(){
  var R = LABREC; if(!R || !R.on) return;
  var put = function(e){ var k = e.t + "|" + e.k + "|" + (e.a || "") + "|" + (e.v || "") + "|" + (e.x || ""); if(R.keys[k]) return; R.keys[k] = 1; R.ev.push(e); };
  var T = teamTac && teamTac.T, L = R.last;
  if(T){ var tac = T.tac && T.tac.id || null;
    if(T.phase !== L.phase || tac !== L.tac){ put({t: tick, k: "phase", a: T.phase || null, v: tac, x: T.site || null, r: roundNum}); L.phase = T.phase; L.tac = tac; }
    var nb = (T.labBlocked || []).length; if(nb > (L.nb || 0)){ T.labBlocked.slice(L.nb || 0).forEach(function(e){ put({t: tick, k: "blocked", a: e.from, v: e.to, x: e.kind, why: e.why, ph: e.phase}); }); }
    L.nb = nb; }
  var ct = typeof CTSET_DBG !== "undefined" && CTSET_DBG && CTSET_DBG.round === roundNum ? CTSET_DBG.pick : null;
  if(ct && ct !== L.ct){ put({t: tick, k: "ctSetup", a: ct, r: roundNum}); L.ct = ct; }
  var bs = bomb ? (bomb.state === "planted" && bots.some(function(b){ return b.alive && b.defusing; }) ? "defusing" : bomb.state) + (bots.some(function(b){ return b.alive && b.planting; }) ? "+planting" : "") : null;
  if(bs !== L.bomb){ put({t: tick, k: "bomb", a: bs, v: L.bomb || null, px: bomb && Math.round(bomb.x || 0), py: bomb && Math.round(bomb.y || 0)}); L.bomb = bs; }
  R.tick = tick;
}
// конец записи: причина (natural — раунд закончился, goal — цель механики, abandon — тактика обоснованно прекращена, impossible — исполнение
// невозможно, manual — остановил владелец, error — техническая ошибка); ручная остановка и ошибка успешной проверкой не считаются
function labRecStop(reason, note){
  var R = LABREC; if(!R) return null; R.on = false; R.end = {tick: tick, round: roundNum, reason: reason || "natural", note: note || ""}; return R;
}
