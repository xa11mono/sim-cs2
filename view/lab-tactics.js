// [хозяева: —] (владелец 28.11) Тактические сценарии лаборатории — пользовательское представление ДАННЫХ КАРТЫ (MAP.tactics: tTactics, ctSetups),
// а не отдельный каталог: категории для владельца (выходы на A / B, контроль мида, дефолты, расстановки и стаки CT, отдача сайта, ретейки,
// постпланты, клатчи, фейки и переколы, сейвы и концовки); внутри — реальные розыгрыши выбранной карты. Любая карта с тем же набором полей
// получает разделы сама: сайт — поле site, вид — style (rush / exec / split / fast / default / fake), CT — rot («stack») и kind, если есть.
// Карточка: что зафиксировано (розыгрыш T / расстановка CT), какое событие ищется (labSit, engine/debug/lab-rec.js) и что увидит владелец.
// Ботов ничего не заставляет: закрепляется только выбор плана (как в матче — хозяин выбора chooseTactic / ct-setup с LAB), остальное решает ИИ.
var LAB_KIND = {rush: "Раш — все сразу на сайт", exec: "Выход", split: "Сплит — заход с двух сторон", "default": "Дефолт — сначала контроль карты, выход позже", fake: "Фейк — сначала показ на другой сайт", fast: "Быстрый выход"};
var LAB_ROLE = {entry: "энтри", awp: "AWP", igl: "капитан", support: "поддержка", lurker: "люркер", mid: "мид", rotator: "ротатор", roamer: "роумер"};
// A named mechanic fixes an existing map plan; it never substitutes a random
// round for a missing tactic. The same resolver is used by coverage.js.
function labMechanicPlan(c){
  var out = {cfg: {}, sit: c.sit, noSit: c.noSit};
  if(!c.launch || !c.sit) return out;
  var list = ((MAP.tactics || {}).tTactics || []).filter(function(t){ return Object.keys(c.launch).every(function(k){ return t[k] === c.launch[k]; }); });
  if(!list.length){ out.sit = null; out.noSit = "В наборе карты нет розыгрыша для этой ситуации"; return out; }
  var selected = LABV.cfg && LABV.cfg.tTac, t = list.filter(function(t){ return t.id === selected; })[0] || list[0];
  out.cfg.tTac = t.id; out.side = "T"; out.brief = labPlayBrief({side: "T", t: t}); return out;
}
function labRole(r){ return LAB_ROLE[r] || String(r).replace(/^anchor(.*)$/, "опорник $1").trim(); }
// район зоны карты по её центру: A, B или мид (ближайшее из SITES и центра мида) — только для раскладки по разделам
function labZoneArea(name, site){ var c = typeof zonePoint === "function" ? zonePoint(name, site && SITES[site] || null) : null; if(!c) return null;
  var mid = typeof GEO !== "undefined" && GEO.ctMid || {x: (SITES.A.x + SITES.B.x)/2, y: (SITES.A.y + SITES.B.y)/2}, d = function(p){ return p ? (c.x - p.x)*(c.x - p.x) + (c.y - p.y)*(c.y - p.y) : Infinity; };
  var L = [["A", d(SITES.A)], ["B", d(SITES.B)], ["mid", d(mid)], ["tspawn", d(T_SPAWN)], ["ctspawn", d(CT_SPAWN)]].sort(function(a, b){ return a[1] - b[1]; }); return L[0][0]; }
// контроль мида — группа розыгрыша стоит (stage) в миде, а не просто проходит через него
function labViaMid(t){ return (t.groups || []).some(function(g){ return !!g.stage && labZoneArea(g.stage, t.site) === "mid"; }); }
function labCtKind(c){ if(c.kind) return c.kind; var n = String(c.name || "") + " " + c.id;
  if(/ретейк|retake/i.test(n)) return "retake"; if(c.rot === "stack" || /стак|stack|агресс|aggr|пуш|push|пик |pick|за инфой/i.test(n)) return "stack"; return "std"; }
// мид-тяжёлая расстановка: в схеме «A-мид-B» (имя «x-y-z» или поле rot) в миде двое и больше, или мид назван в имени (кроме подписи «A-мид-B»)
function labCtMid(c){ var n = String(c.name || ""), d = /(\d)-(\d)-(\d)/.exec(n) || /^(\d)(\d)(\d)$/.exec(String(c.rot)); return (!!d && +d[2] >= 2) || /мид|mid/i.test(n.replace(/\(A-мид-B\)/, "")); }
// пункты раздела: {id, link (ключ ошибок: T:<розыгрыш> / CT:<расстановка>), title, kind, brief, scheme, cfg, sit, ev, pick (розыгрыши T на выбор по seed)}
function labTacCats(){ var m = (MAP && MAP.name || "").toLowerCase(); LABV.tacCache = LABV.tacCache || {}; if(LABV.tacCache[m]) return LABV.tacCache[m];
  var T = MAP && MAP.tactics || {}, TT = T.tTactics || [], CT = T.ctSetups || [], sites = [], out = [];
  TT.forEach(function(t){ if(t.site && sites.indexOf(t.site) < 0) sites.push(t.site); }); sites.sort();
  var tItem = function(cat, t, sit, ev, pre){ return {id: cat + "|T:" + t.id, link: "T:" + t.id, side: "T", t: t, title: (pre || "") + (t.name || t.id), kind: pre ? "после розыгрыша T" : labPlayKind(t, "T"),
      brief: labPlayBrief({side: "T", t: t}), scheme: labPlaySchemeSrc({side: "T", t: t}), cfg: {tTac: t.id}, sit: sit, ev: ev}; };
  var cItem = function(cat, c, sit, ev){ return {id: cat + "|CT:" + c.id, link: "CT:" + c.id, side: "CT", t: c, title: c.name || c.id, kind: "защита: где стоят CT", brief: labPlayBrief({side: "CT", t: c}),
      scheme: labPlaySchemeSrc({side: "CT", t: c}), cfg: {ctSetup: c.id}, sit: sit, ev: ev}; };
  var sItem = function(cat, key, title, brief, sit, ev, scheme, pick){ return {id: cat + "|S:" + key, link: "S:" + key, side: null, title: title, kind: "ситуация (ищется в игре)", brief: brief, scheme: scheme, cfg: {}, sit: sit, ev: ev, pick: pick || null}; };
  sites.forEach(function(s){ out.push({id: "tac:exec" + s, title: "Выходы на " + s, items: TT.filter(function(t){ return t.site === s && ["rush", "exec", "split", "fast"].indexOf(t.style) >= 0; }).map(function(t){ return tItem("tac:exec" + s, t, "sit:execute", "выход T на сайт"); })}); });
  out.push({id: "tac:mid", title: "Контроль мида", items: TT.filter(labViaMid).map(function(t){ return tItem("tac:mid", t, "sit:setup", "занятие карты (мид)"); }).concat(CT.filter(labCtMid).map(function(c){ return cItem("tac:mid", c, "sit:contact", "первый контакт"); }))});
  out.push({id: "tac:default", title: "Контроль карты и дефолты", items: TT.filter(function(t){ return t.style === "default"; }).map(function(t){ return tItem("tac:default", t, "sit:execute", "поздний выход после дефолта"); })});
  out.push({id: "tac:ct", title: "Расстановки CT", items: CT.filter(function(c){ return labCtKind(c) === "std"; }).map(function(c){ return cItem("tac:ct", c, "sit:contact", "первый контакт"); })});
  out.push({id: "tac:stack", title: "Стаки и агрессия CT", items: CT.filter(function(c){ return labCtKind(c) === "stack"; }).map(function(c){ return cItem("tac:stack", c, "sit:contact", "первый контакт"); })});
  out.push({id: "tac:retakeSetup", title: "Отдача сайта и игра от ретейка", items: CT.filter(function(c){ return labCtKind(c) === "retake"; }).map(function(c){ return cItem("tac:retakeSetup", c, "sit:retake", "ретейк после планта"); })});
  var R = [], P = [];
  sites.forEach(function(s){ TT.filter(function(t){ return t.site === s && t.style !== "fake"; }).forEach(function(t){
    R.push(tItem("tac:retake", t, "sit:retake:" + s, "CT заходят на " + s + " после планта", "Ретейк " + s + " · "));
    P.push(tItem("tac:post", t, "sit:plant:" + s, "бомба установлена на " + s, "Постплант " + s + " · ")); }); });
  out.push({id: "tac:retake", title: "Ретейки A и B", items: R});
  out.push({id: "tac:post", title: "Постпланты A и B", items: P});
  out.push({id: "tac:clutch", title: "Клатчи", items: [
    sItem("tac:clutch", "c1v1", "Дуэль 1 на 1", "В раунде остаётся по одному живому с каждой стороны — последний бой раунда.", "sit:clutch:1v1", "остался 1 на 1", "T B:-50,0; C B:30,10; E B:-50,0 B:30,10; L 1 на 1"),
    sItem("tac:clutch", "cT", "Клатч T: один против нескольких", "У T один живой против двух и больше CT.", "sit:clutch:T1vN", "у T остался один", "T A:-40,0; C A:30,-25; C A:30,25; L клатч T"),
    sItem("tac:clutch", "cCT", "Клатч CT: один против нескольких", "У CT один живой против двух и больше T.", "sit:clutch:CT1vN", "у CT остался один", "C A:30,0; T A:-50,-30; T A:-50,30; L клатч CT")]});
  out.push({id: "tac:fake", title: "Фейки и переколы", items: TT.filter(function(t){ return t.style === "fake"; }).map(function(t){ return tItem("tac:fake", t, "sit:execute", "настоящий выход после фейка"); }).concat([
    sItem("tac:fake", "recall", "Перекол T во время раунда", "T меняют сайт по ходу раунда (после контакта или информации) — смотрим, как команда перестраивается.", "sit:recall", "T переколились", "t tspawn A:-80,0; t A:-100,6 mid B:-50,0; L перекол"),
    sItem("tac:fake", "blocked", "Перекол в строгом режиме", "Строгий режим: T хотят перекол, но план закреплён — предложение записывается, а не применяется.", "sit:blocked", "перекол не применён", "t tspawn A:-60,0; tf A:-80,0 B:-40,0; Q A:-80,-16 ✕; L строгий режим", null)])});
  out.push({id: "tac:save", title: "Сейвы и концовки раунда", items: [
    sItem("tac:save", "saveCT", "Сейв CT", "CT решают не идти в безнадёжный ретейк и сохраняют оружие.", "sit:save:CT", "CT уходят в сейв", "B A; C A:80,0; c A:80,0 ctspawn; L сейв CT"),
    sItem("tac:save", "saveT", "Сейв T", "T сохраняют оружие в проигранном раунде.", "sit:save:T", "T уходят в сейв", "T A:-60,0; t A:-60,0 tspawn; L сейв T"),
    sItem("tac:save", "hunt", "Охота на последних", "Сторона с перевесом ищет последних живых соперников.", "sit:hunt", "началась охота", "T B:0,0; t B:0,0 mid:20,0 ctspawn:20,0; C ctspawn; L охота"),
    sItem("tac:save", "timer", "Последние секунды", "Конец времени раунда или таймера бомбы — решения на последних секундах.", "sit:timer", "меньше 12 с до конца", "B A; R A 70; Q A:0,-22 0:10; L последние секунды"),
    sItem("tac:save", "explode", "Взрыв бомбы", "Бомба взрывается — кто успел уйти, кто остался.", "sit:explode", "взрыв", "B A; R A 70; C ctspawn; L взрыв"),
    sItem("tac:save", "after", "После конца раунда", "Раунд закончился — что делают живые до следующего.", "sit:roundend", "конец раунда", "T mid:-20,0; C mid:30,0; Q mid:5,-25 раунд окончен; L после раунда")]});
  // ретейк, постплант и клатч без закреплённого розыгрыша T: розыгрыш выбирается по seed из подходящих (pick), чтобы плант случился на нужном сайте
  return (LABV.tacCache[m] = out); }
function labTacItem(id){ var C = labTacCats(); for(var i = 0; i < C.length; i++) for(var j = 0; j < C[i].items.length; j++) if(C[i].items[j].id === id) return C[i].items[j]; return null; }
function labPlayKind(t, side){ return side === "CT" ? "защита: где стоят CT" : (LAB_KIND[t.style] || "Выход") + (t.setupEnd ? " · выход по плану ≈ " + t.setupEnd + " с" : ""); }
// кратко, что должно произойти — из данных розыгрыша
function labPlayBrief(P){ var t = P.t;
  if(P.side === "CT") return "CT встают так: " + (Object.keys(t.roles || {}).map(function(r){ var x = t.roles[r]; return labRole(r) + " — " + ((x.pos || [])[0] || "по своей роли"); }).join("; ") || "по стандартным ролям") +
    (t.rot ? " (схема " + t.rot + ")" : "") + ". T выбирают розыгрыш сами (по seed).";
  var head = t.style === "fake" ? "Сначала показ на " + (t.fake || "другой сайт") + ", затем выход на " + t.site + "." : t.style === "rush" ? "Все сразу идут на " + t.site + "." :
    t.style === "default" ? "Сначала T занимают карту, затем выход на " + t.site + "." : "Выход на " + t.site + ".";
  var n = 0, G = (t.groups || []).map(function(g){ var v = []; (g.via || []).forEach(function(z){ if(v[v.length-1] !== z) v.push(z); }); n += (g.roles || []).length;
    return (g.roles || []).map(labRole).join(", ") + " — через " + v.join(" → "); });
  return head + (G.length ? " " + G.join("; ") + "." : "") + (n && n < 5 ? " Остальные — по своим ролям." : "") + " CT — случайная расстановка (по seed), если не выбрана.";
}
// схема розыгрыша для картинки: пути групп к сайту (через мид — если маршрут идёт через мид), показ (фейк) пунктиром
function labPlaySchemeSrc(P){ var t = P.t, s = t.site === "B" ? "B" : "A", o = s === "A" ? "B" : "A";
  var zp = function(z, near){ var c = typeof zonePoint === "function" ? zonePoint(z, near || null) : null; return c ? "@" + Math.round(c.x) + "," + Math.round(c.y) : null; };
  if(P.side === "CT"){ var R = t.roles || {}, L0 = Object.keys(R).map(function(r, i){ var a = /A$/.test(r) ? "A" : /B$/.test(r) ? "B" : "mid", z = (R[r].pos || [])[0], q = z && zp(z, SITES[a] || null);
      return "C " + (q || a + ":" + (20 + 8*i) + "," + (i % 2 ? 18 : -18)) + (R[r].lookPt ? "; E " + (q || a) + " @" + Math.round(R[r].lookPt[0]) + "," + Math.round(R[r].lookPt[1]) : ""); });
    if(!L0.length) L0 = ["C A:20,0", "C mid:30,0", "C B:20,0"]; return L0.join("; ") + "; L " + (t.name || t.id).slice(0, 28); }
  // маршруты групп — зоны розыгрыша (via) точками карты, по порядку; группа — своя линия, игроки — у точки сбора (stage)
  var L = [], f = t.fake === "A" || t.fake === "B" ? t.fake : o, G = t.groups && t.groups.length ? t.groups : [];
  if(t.style === "fake") L.push("tf tspawn " + f + ":-40,0", "S " + f + ":-10,0");
  G.forEach(function(g){ var pts = ["tspawn"]; (g.via || []).forEach(function(z){ var q = zp(z, SITES[s]); if(q && pts[pts.length - 1] !== q) pts.push(q); });
    if(pts.length < 2) pts.push(s + ":-30,0"); L.push((t.style === "default" ? "tf " : "t ") + pts.join(" "));
    var st = g.stage && zp(g.stage, SITES[s]); (g.roles || []).forEach(function(r, i){ L.push("T " + (st || pts[pts.length - 1]) ); }); });
  if(!G.length) L.push("t tspawn " + s + ":-30,0", "T " + s + ":-30,0");
  if(t.style === "split" || t.style === "exec" || t.style === "fast") L.push("S " + s + ":15,0");
  return L.concat(["L " + (t.name || t.id).slice(0, 28)]).join("; ");
}
