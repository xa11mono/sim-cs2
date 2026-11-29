// [хозяева: labChapters] (владелец 28.11, S-20) Главы записи лаборатории — смысловые фазы раунда ПО ФАКТИЧЕСКИМ СОБЫТИЯМ записи (LABREC):
// начало раунда (live), фазы плана T (phase: setup / execute / postplant — хозяин tPhaseSet), броски гранат и их цель (какой сайт), маршруты
// игроков по зонам, переколы (recall), закладка / плант / дефуз (bomb), первый контакт, конец раунда. План фаз — по виду розыгрыша
// (style тактики: fake / split / exec / fast / rush / default) и по стороне карточки (CT-расстановки, ретейк); одной общей последовательности
// нет. У каждой запланированной фазы — фактические начало и конец или статус: пропущена (события нет, а следующие фазы были), не наступила
// (раунд кончился раньше), прервана (раунд / команда кончились посреди фазы), изменена переколом. Только чтение: игру не меняет.
var LAB_CH_NAME = {buy: "Закупка", space: "Занятие пространства", control: "Контроль карты", decide: "Решение капитана", fakePrep: "Подготовка фейка", fakeExec: "Раскидка и фейк",
  rotate: "Перегруппировка и ротация", prep: "Подготовка выхода", gather: "Выход групп на исходные", util: "Раскидка", exec: "Выход", rush: "Раш", fight: "Бой на сайте",
  plant: "Установка бомбы", post: "Постплант", ctSetup: "Расстановка CT", hold: "Удержание", retakePrep: "Сбор на ретейк", retake: "Ретейк", defuse: "Дефуз", end: "Завершение раунда"};
function labChapters(R, P){
  if(!R) return null; P = P || (typeof labRecReport === "function" ? labRecReport() : {}) || {};
  var tac = P.tactic || null, style = tac ? tac.style : null, real = tac ? tac.site : null, fake = tac && tac.style === "fake" ? (MAP.tactics.tTactics.filter(function(t){ return t.id === tac.id; })[0] || {}).fake || (real === "A" ? "B" : "A") : null;
  var team = function(id){ var L = (R.start && R.start.loadout) || {}; return L[id] ? L[id].team : null; };
  var site = function(x, y){ var a = SITES.A, b = SITES.B, m = typeof GEO !== "undefined" && GEO.ctMid, d = function(p){ return p ? (x - p.x)*(x - p.x) + (y - p.y)*(y - p.y) : Infinity; };
    var L = [["A", d(a)], ["B", d(b)], ["mid", d(m)]].sort(function(p, q){ return p[1] - q[1]; }); return L[0][0]; };
  var E = R.ev, first = function(f){ for(var i = 0; i < E.length; i++) if(f(E[i])) return E[i].t; return null; }, lastOf = function(f){ for(var i = E.length - 1; i >= 0; i--) if(f(E[i])) return E[i].t; return null; };
  var t0 = R.t0, live = first(function(e){ return e.k === "live"; }) || (R.start ? R.start.tick : null), endT = first(function(e){ return e.k === "roundEnd"; }), last = R.end ? R.end.tick : R.hi || R.tick || t0;   // (29.11, приёмка H) «идёт» закрывается высшей записанной точкой, не текущей после перемотки
  var ph = function(n){ return first(function(e){ return e.k === "phase" && e.a === n; }); };
  var RC = E.filter(function(e){ return e.k === "recall"; }), siteAt = function(t){ var s0 = real; RC.forEach(function(e){ if(e.t <= t) s0 = e.v; }); return s0; };
  var thr = function(s, team0){ return function(e){ return e.k === "throw" && team(e.a) === (team0 || "T") && site(e.tx, e.ty) === (s === "real" ? siteAt(e.t) : s) && (s !== "real" || e.purpose === "exec" && (execT == null || e.t < execT)); }; };
  // Плановая раскидка: первый подтверждённый бросок выхода до фактического execute.
  var utilW = function(from, ex){ if(from == null || ex != null && from >= ex) return [null, null];
    // Без выхода запись ещё не доказывает момент конца раскидки. До конца раунда/записи глава остаётся открытой.
    return [from, ex != null && ex > from ? ex : null]; };
  var planting = first(function(e){ return e.k === "bomb" && /planting/.test(e.a || ""); }), planted = first(function(e){ return e.k === "bomb" && e.a === "planted"; });
  var defusing = first(function(e){ return e.k === "bomb" && e.a === "defusing"; }), contact = first(function(e){ return e.k === "dmg" || e.k === "kill"; }), recall = first(function(e){ return e.k === "recall"; });
  // первый игрок стороны в районе сайта (по маршруту зон)
  var arrive = function(s, side){ var best = null; Object.keys(R.path || {}).forEach(function(id){ if(team(id) !== side) return; (R.path[id] || []).some(function(p){ var c = p[1] !== "†" && typeof zonePoint === "function" ? zonePoint(p[1], SITES[s]) : null;
    if(c && site(c.x, c.y) === s && DM.hypot(c.x - SITES[s].x, c.y - SITES[s].y) < 260){ if(best == null || p[0] < best) best = p[0]; return true; } return false; }); }); return best; };
  var execT = ph("execute"), plan, W = {};
  W.buy = [t0, live]; W.end = [endT, last];
  if(P.side === "CT" || P.ctFocus){ plan = ["buy", "ctSetup", "hold", "retakePrep", "retake", "defuse", "end"]; var ctIn = planted != null ? arrive(planted && E.filter(function(e){ return e.t === planted && e.k === "bomb"; }).map(function(e){ return site(e.px, e.py); })[0] || real || "A", "CT") : null;
    W.ctSetup = [live, contact]; W.hold = [contact, planted]; W.retakePrep = [planted, ctIn != null && ctIn > planted ? ctIn : null]; W.retake = [W.retakePrep[1], defusing]; W.defuse = [defusing, endT]; }
  else if(style === "fake"){ plan = ["buy", "space", "fakePrep", "fakeExec", "rotate", "prep", "util", "exec", "plant", "post", "end"];
    var fp = arrive(fake, "T"), f1 = first(thr(fake)), f2 = lastOf(thr(fake)), r1 = first(function(e){ return thr("real")(e) && (f2 == null || e.t > f2); }), sg = labGroupStage(R, P, f2);
    // подготовка фейка: первый T, вставший на раскидку (задача lineup / ожидание гранат) или пришедший к сайту фейка до первого броска на него
    var lu = null; Object.keys(R.tk || {}).forEach(function(id){ if(team(id) !== "T") return; (R.tk[id] || []).some(function(k){ if(k[1] === "гранаты / ожидание" && live != null && k[0] >= live && (f1 == null || k[0] < f1)){ if(lu == null || k[0] < lu) lu = k[0]; return true; } return false; }); });
    var fs0 = [lu, fp != null && (f1 == null || fp < f1) ? fp : null].filter(function(v){ return v != null; }), fpS = fs0.length ? Math.min.apply(null, fs0) : null;
    W.space = [live, fpS != null ? fpS : f1]; W.fakePrep = [fpS, f1]; W.fakeExec = [f1, f2 != null && f2 > f1 ? f2 : (f1 != null ? f1 + 2*TICK_HZ : null)];
    W.rotate = [W.fakeExec[1], sg.first != null ? sg.first : (r1 != null ? r1 : execT)]; W.prep = [sg.first, r1 != null ? r1 : execT]; W.util = utilW(r1, execT); W.exec = [execT, planting]; }
  else if(style === "rush"){ plan = ["buy", "rush", "fight", "plant", "post", "end"]; W.rush = [live, contact != null ? contact : arrive(real, "T")]; W.fight = [W.rush[1], planting]; }
  else if(style === "default"){ plan = ["buy", "control", "decide", "util", "exec", "plant", "post", "end"]; var u1 = first(function(e){ return thr("real")(e) && (recall == null || e.t > recall); });
    W.control = [live, recall != null ? recall : (u1 != null ? u1 : execT)]; W.decide = [recall, recall != null ? recall + TICK_HZ : null]; W.util = utilW(u1, execT); W.exec = [execT, planting]; }
  else { plan = style === "split" ? ["buy", "space", "gather", "util", "exec", "plant", "post", "end"] : ["buy", "space", "prep", "util", "exec", "plant", "post", "end"];
    var u = first(thr("real")), st = labGroupStage(R, P);
    if(execT != null && u != null && u >= execT) u = null;
    var prepEnd = u != null ? u : execT, prepStart = st.first;
    if(prepStart != null && prepEnd != null && prepStart > prepEnd) prepStart = null;
    // Локальный бой не завершает подготовку всей команды. Его отмечаем отдельно, не создавая дырку до броска/выхода.
    // Источник раскидки — подтверждённое назначение успешного броска (purpose=exec), не география сама по себе.
    var prepKey = style === "split" ? "gather" : "prep";
    var earlyC = contact != null && (u == null || contact < u) && (execT == null || contact < execT);
    W.space = [live, prepStart != null ? prepStart : prepEnd];
    W[prepKey] = [prepStart, prepEnd]; W.util = utilW(u, execT); W.exec = [execT, planting];
    W._early = earlyC ? (prepStart != null && contact >= prepStart ? prepKey : "space") : null; }
  if(!W.plant) W.plant = [planting, planted]; if(!W.post) W.post = [planted, endT];
  var out = [], seen = false;
  plan.forEach(function(k, i){ var w = W[k] || [null, null], from = w[0], to = w[1], st = "выполнена", note = "";
    if(from == null){ var later = plan.slice(i + 1).some(function(k2){ return k2 !== "end" && W[k2] && W[k2][0] != null; }); st = later ? "пропущена" : "не наступила"; }
    else if(to == null || to < from){ to = endT != null ? endT : last; st = k === "end" ? "выполнена" : (endT != null ? "прервана концом раунда" : "идёт"); }
    if(recall != null && from != null && recall >= from && recall <= to && k !== "decide") note = "перекол на " + ((E.filter(function(e){ return e.k === "recall"; })[0] || {}).v || "?");
    if(W._early === k && from != null && contact >= from && contact <= to) note = (note ? note + "; " : "") + "контакт во время подготовки";
    out.push({key: k, name: LAB_CH_NAME[k] || k, from: from, to: from == null ? null : to, status: st, note: note}); });
  // Не выдаём неизвестный участок записи за игровую фазу; заполняем реальные пробелы нейтральной главой.
  var covered = out.filter(function(c){return c.from != null && c.to > c.from;}).slice().sort(function(a,b){return a.from-b.from;});
  var cursor=t0, gaps=[];
  covered.forEach(function(c){if(c.from>cursor) gaps.push({key:"unknown",name:"Участок записи",from:cursor,to:Math.min(c.from,last),status:"не классифицирован",note:"нет подтверждённой командной фазы"}); cursor=Math.max(cursor,c.to);});
  if(cursor<last) gaps.push({key:"unknown",name:"Участок записи",from:cursor,to:last,status:"не классифицирован",note:"нет подтверждённой командной фазы"});
  out=out.concat(gaps.filter(function(c){return c.to>c.from;}));
  out.sort(function(a,b){return (a.from == null ? Infinity : a.from)-(b.from == null ? Infinity : b.from);});
  return {plan: plan, chapters: out, groups: labGroupTracks(R, P), style: style, real: real, fake: fake};
}
// исходные групп: первый / последний момент, когда группа розыгрыша дошла до своей точки сбора (stage) — по маршруту зон
function labGroupStage(R, P, after){ var T = [], G = (P.groups || []);
  G.forEach(function(g){ var stg = (MAP.tactics.tTactics.filter(function(t){ return P.tactic && t.id === P.tactic.id; })[0] || {}).groups, gs = stg && stg[G.indexOf(g)] ? stg[G.indexOf(g)].stage : null; if(!gs) return;
    var tt = null; (g.players || []).forEach(function(p){ (R.path[p.id] || []).some(function(z){ if(z[1] === gs && (after == null || z[0] > after)){ if(tt == null || z[0] < tt) tt = z[0]; return true; } return false; }); }); if(tt != null) T.push(tt); });
  return {first: T.length ? Math.min.apply(null, T) : null, last: T.length ? Math.max.apply(null, T) : null}; }
// дорожки: группы розыгрыша (по ролям) → игроки → смены занятия (R.tk); у группы — приход на исходную и первый заход на сайт
function labGroupTracks(R, P){ var G = (P.groups || []), stg = (MAP.tactics.tTactics.filter(function(t){ return P.tactic && t.id === P.tactic.id; })[0] || {}).groups || [], inG = {};
  var tr = function(id){ var K = (R.tk || {})[id] || [], end = R.end ? R.end.tick : R.hi || R.tick; return K.map(function(k, i){ return [k[0], i + 1 < K.length ? K[i + 1][0] : end, k[1], k[2]]; }).filter(function(s){ return s[1] > R.t0; }); };
  var out = G.map(function(g, i){ var s = stg[i] || {}; (g.players || []).forEach(function(p){ inG[p.id] = 1; });
    return {name: "Группа " + (s.stage || (s.via || [])[0] || (i + 1)) + " · " + (g.roles || []).join(", "), stage: s.stage || null, players: (g.players || []).map(function(p){ return {id: p.id, segs: tr(p.id)}; })}; });
  var rest = Object.keys((R.start && R.start.loadout) || {}).filter(function(id){ return !inG[id]; }), side = function(t){ return rest.filter(function(id){ return R.start.loadout[id].team === t; }); };
  if(side("T").length) out.push({name: G.length ? "Остальные T" : "T", players: side("T").map(function(id){ return {id: id, segs: tr(id)}; })});
  if(side("CT").length) out.push({name: "CT", players: side("CT").map(function(id){ return {id: id, segs: tr(id)}; })});
  return out; }
