// [хозяева: labInit, labOpen, labRun, labFrame, labSeek, labStep, labIssueAdd, labIssueStatus, labExport, labImport, labStateFp, labReportShow, labFromHere, labEpisode, labHash] (28.11, Scenario Lab)
// Лаборатория сценариев — режим страницы поверх существующих систем: каталог (view/lab-catalog.js из docs/scenarios и rebuild/scenario-lab),
// условия сценария (labSet — вход игры: тактика T, расстановка CT, строгий режим), seed = номер матча (freshMatch), запись — наблюдатель
// engine/debug/lab-rec.js (только чтение), перемотка — снимки и пересчёт (src/snapshot.js mkGoTo: точное состояние, а не похожее), просмотр —
// обычный кадр страницы со spectator, 2D / 3D / POV (D3.cam "fp" + D3.fpLock) / свободная камера (D3.cam "view"), отметки — src/marks.js,
// след решений — DLOG (engine/debug/trace.js). Симуляция в режиме лаборатории — на странице (wkMode, как отметки и песочница).
// Ошибки — библиотека: localStorage «simlab-v1» + база страницы (коллекция lab-issues, как отметки) + экспорт / импорт JSON; ошибки из
// репозитория (с разбором и исправлением) — view/lab-issues.js (tools/lab/issues.js). Статус «принято владельцем» ставит только кнопка
// владельца на странице. Игру не меняет: показ зовёт функции ядра как команды (граница показ → игра).
var LAB_STATUSES = ["новая", "требуется разбор", "недостаточно данных", "причина подтверждена", "исправление в работе", "исправление реализовано",
  "автоматические проверки выполнены", "ожидает проверки владельцем", "принято владельцем", "отклонено владельцем", "повторное возникновение", "архив"];
var LAB_OUTCOMES = ["подтверждённая ошибка", "корректное поведение", "условие проверки не возникло", "недостаточно данных", "проверка не завершена", "техническая ошибка"];
var LAB_EV = {kill: ["☠", "убийства"], dmg: ["·", "урон"], throw: ["◆", "броски"], det: ["✸", "разрывы гранат"], bomb: ["💣", "бомба"], phase: ["▮", "фазы и тактика"],
  recall: ["↻", "переколы"], blocked: ["⊘", "перекол не применён (строгий)"], ctSetup: ["▣", "расстановка CT"], voice: ["“", "войс"], roundEnd: ["⚑", "конец раунда"]};
// старт по умолчанию — у карточки (startDefault: tools/lab/catalog.js, из поля «Старт» категории); точки старта:
// 02, 03, 05 стартуют со снимка отметки или выставленной позиции — сцены реестра (rebuild/scene_registry.json) и отметки (кнопка «Отметки»)
var LAB_START = [["buy", "закупка"], ["setup", "после занятия карты"], ["execute", "перед исполнением"], ["contact", "первый контакт"], ["plant", "после планта"], ["clutch", "клатч (один живой)"]];
var LABV = {on: false, ui: null, cat: null, card: null, cfg: null, run: null, rate: 1, filt: {kill: 1, throw: 1, det: 1, bomb: 1, phase: 1, recall: 1, blocked: 1, ctSetup: 1, roundEnd: 1},
  player: "", sel: null, drag: null, store: null, inspect: "", knowView: false, thumbs: null, more: false};
function labEl(t, cls, html){ var e = document.createElement(t); if(cls) e.className = cls; if(html != null) e.innerHTML = html; return e; }
function labEsc(t){ return String(t == null ? "" : t).replace(/[&<>"']/g, function(c){ return {"&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;"}[c]; }); }
// ---------- хранилище: localStorage + база страницы (если есть) + ошибки из репозитория
function labLoad(){
  var S = null; try{ S = JSON.parse(localStorage.getItem("simlab-v1") || "null"); }catch(e){}
  S = S || {issues: [], history: [], seedSeen: false};
  var repo = typeof LAB_REPO_ISSUES !== "undefined" ? LAB_REPO_ISSUES : [];
  repo.forEach(function(r){ var L = S.issues.filter(function(x){ return x.id === r.id; })[0];
    if(!L) S.issues.push(JSON.parse(JSON.stringify(r)));
    else { L.fix = r.fix || L.fix; L.analysis = r.analysis || L.analysis;   // разбор и исправление — из репозитория; решение владельца — своё
      (r.history || []).forEach(function(h){ if(!L.history.some(function(x){ return x.t === h.t && x.status === h.status; })) L.history.push(h); });
      L.history.sort(function(a, b){ return a.t - b.t; }); var last = L.history[L.history.length - 1]; if(last) L.status = last.status; } });
  LABV.store = S; return S;
}
function labSave(issue){
  try{ localStorage.setItem("simlab-v1", JSON.stringify(LABV.store)); }catch(e){ mkToast("лаборатория: localStorage недоступен — используйте экспорт"); }
  if(issue && typeof MK !== "undefined" && MK.db){ try{ MK.db.collection("lab-issues").doc(issue.id).set(issue).catch(function(){}); }catch(e){} }
}
// ---------- меню
function labInit(){
  if(LABV.ui || typeof document === "undefined") return;
  labLoad();
  var st = labEl("style"); st.textContent = [
    // (владелец 28.11: «нагромождено, накладывается, ничего не понятно») окно — заголовок, навигация, карточки, панель запуска; значения — DESIGN.md
    "#labMenu{position:fixed;inset:56px 24px 24px;z-index:60;background:var(--panel);color:var(--text);font:400 13px/1.45 var(--ui);border:1px solid var(--line-2);border-radius:var(--r-lg);box-shadow:var(--sh-pop);display:none;grid-template-columns:220px minmax(0,1fr) 360px;grid-template-rows:auto minmax(0,1fr);overflow:hidden}",
    "#labMenu.on{display:grid;animation:labIn var(--d3) var(--ease)}@keyframes labIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}",
    "#labMenu .hd{grid-column:1/-1;display:flex;align-items:center;gap:8px;padding:10px 12px 10px 16px;border-bottom:1px solid var(--line)}#labMenu .hd h2{margin:0;font:600 15px/1.2 var(--ui);flex:1}",
    "#labMenu .col{overflow:auto;padding:12px 16px;min-height:0}#labMenu .col+.col{border-left:1px solid var(--line)}#labMenu .nav{padding:12px 8px}",
    "#labMenu h3{margin:16px 8px 6px;font:500 12px/1.2 var(--ui);color:var(--text-dim)}#labMenu .nav h3:first-child{margin-top:0}",
    ".labCat{display:flex;align-items:center;gap:8px;width:100%;text-align:left;padding:6px 8px;margin:0;border-radius:var(--r-sm);background:none;border:0;color:var(--text);font:400 13px/1.35 var(--ui);cursor:pointer;transition:background var(--d2) var(--ease),transform var(--d1) var(--ease)}",
    ".labCat span{flex:1}.labCat i{font:500 12px/1 var(--num);font-style:normal;color:var(--text-mute)}.labCat:hover{background:var(--panel-2)}.labCat.on{background:var(--accent-soft);color:var(--text)}.labCat.on i{color:var(--accent)}.labCat:active{transform:scale(.98)}",
    ".labCat.wait{color:var(--mark)}",
    ".labGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}",
    "#labMenu .tabs{display:flex;gap:2px;background:var(--panel-3);border-radius:var(--r-sm);padding:2px;margin-right:auto}#labMenu .tab{height:30px;padding:0 16px;border:0;border-radius:var(--r-sm);background:none;color:var(--text-dim);font:500 13px var(--ui);cursor:pointer;transition:background var(--d2) var(--ease),color var(--d2) var(--ease)}",
    "#labMenu .tab:hover{color:var(--text)}#labMenu .tab.on{background:var(--panel);color:var(--text);box-shadow:var(--sh-1)}#labMenu .hd h2{flex:0 0 auto;margin-right:16px}.labCat.dim span{color:var(--text-mute)}",
    "#labTl .ev{position:absolute;top:0;bottom:0;width:2px;background:var(--mark)}#labTl .evl{position:absolute;top:-1px;transform:translateX(-50%);font:500 10px var(--ui);color:var(--mark);white-space:nowrap;pointer-events:none}",
    ".labCard{position:relative;background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r);cursor:pointer;overflow:hidden;transition:border-color var(--d2) var(--ease),transform var(--d1) var(--ease)}.labCard:hover{border-color:var(--line-2)}.labCard:active{transform:scale(.985)}",
    ".labCard.on{border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}.labCard.off{opacity:.45}.labCard img,.labCard .ph{display:block;width:100%;aspect-ratio:16/9;height:auto;background:var(--panel-3)}",
    ".labCard b{display:block;padding:10px 12px 2px;font:600 15px/1.3 var(--ui)}.labCard small{display:block;padding:0 12px 12px;color:var(--text-dim);font:400 13px/1.4 var(--ui)}",
    ".labInd{position:absolute;top:8px;right:8px;display:flex;gap:4px}.labInd i{font-style:normal;min-width:18px;height:18px;padding:0 4px;border-radius:var(--r-sm);font:600 11px/18px var(--num);text-align:center;color:var(--hud-ink)}",
    ".labInd .red{background:var(--bomb)}.labInd .warn{background:var(--mark)}.labInd .ok{background:var(--accent)}",
    "#labSide h2{margin:0 0 4px;font:600 15px/1.3 var(--ui)}#labSide .kind{color:var(--text-dim);margin:0 0 12px}#labSide .what{background:var(--panel-2);border-radius:var(--r);padding:10px 12px;margin:0 0 16px}",
    "#labSide .what em{display:block;font:500 12px/1.2 var(--ui);font-style:normal;color:var(--text-dim);margin-bottom:4px}#labSide .ab{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 16px}#labSide .ab>div{background:var(--panel-2);border-radius:var(--r);padding:8px 10px}",
    "#labSide .ab em{display:block;font:500 12px/1.2 var(--ui);font-style:normal;margin-bottom:4px}#labSide .ab .a em{color:var(--danger)}#labSide .ab .b em{color:var(--accent)}",
    "#labMenu label{display:block;margin:10px 0 4px;color:var(--text-dim);font:500 12px/1.2 var(--ui)}#labMenu select,#labMenu input,#labMenu textarea{width:100%;box-sizing:border-box;height:32px;font:400 13px var(--ui);background:var(--panel-3);color:var(--text);border:1px solid var(--line-2);border-radius:var(--r-sm);padding:0 8px}#labMenu textarea{height:auto;padding:8px}",
    "#labMenu input[type=checkbox]{width:16px;height:16px;margin:0;accent-color:var(--accent)}#labMenu .chk{display:flex;align-items:center;gap:8px;color:var(--text);margin:12px 0 0}",
    "#labMenu .row{display:flex;gap:8px;align-items:center;margin:8px 0 0}#labMenu .row>*{flex:1}#labMenu .row>.sq{flex:0 0 32px;padding:0}",
    "#labMenu button.go,#labMenu button.sec{height:32px;border-radius:var(--r-sm);padding:0 12px;font:500 13px var(--ui);cursor:pointer;transition:background var(--d2) var(--ease),transform var(--d1) var(--ease)}#labMenu button.go:active,#labMenu button.sec:active{transform:scale(.97)}",
    "#labMenu button.go{background:var(--accent);color:var(--accent-ink);border:0;font-weight:600;height:40px;width:100%;margin-top:16px}#labMenu button.go:hover{filter:brightness(1.08)}",
    "#labMenu button.sec{background:var(--panel-3);color:var(--text);border:1px solid var(--line-2)}#labMenu button.sec:hover{background:var(--panel-2)}#labMenu .x{flex:0 0 32px;width:32px;padding:0;font-size:16px}",
    "#labMenu details{margin:16px 0 0;border-top:1px solid var(--line);padding-top:8px}#labMenu summary{cursor:pointer;color:var(--text-dim);font:500 12px/1.2 var(--ui);padding:4px 0}#labMenu summary:hover{color:var(--text)}",
    ".labF{margin:8px 0}.labF em{color:var(--text-dim);font-style:normal;display:block;font:500 12px/1.2 var(--ui);margin-bottom:2px}.labEmpty{color:var(--text-dim);padding:24px 8px}",
    "#labBar{position:fixed;left:50%;transform:translateX(-50%);width:min(960px,calc(100vw - 32px));bottom:8px;z-index:55;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);box-shadow:var(--sh-pop);padding:8px 10px;display:none;color:var(--text);font:400 12px/1.3 var(--ui)}#labBar.on{display:block}",
    "#labBar .tb{display:flex;align-items:center;gap:6px}#labBar .tb .sp{flex:1;min-width:0;color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#labBar .seg{display:flex;gap:2px;background:var(--panel-3);border-radius:var(--r-sm);padding:2px}",
    "#labBar .seg button{border:0;background:none;height:24px}#labBar .seg button.on{background:var(--panel);color:var(--accent)}#labBar .time{font:500 12px var(--num);color:var(--text)}",
    "#labBar .more{position:absolute;right:0;bottom:calc(100% + 6px);width:320px;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);box-shadow:var(--sh-pop);padding:10px 12px;display:none}#labBar .more.on{display:block;animation:labIn var(--d2) var(--ease)}",
    "#labBar .more h4{margin:8px 0 4px;font:500 12px/1.2 var(--ui);color:var(--text-dim)}#labBar .more h4:first-child{margin-top:0}#labBar .more .g{display:flex;flex-wrap:wrap;gap:4px}#labBar .more label{display:inline-flex;align-items:center;gap:4px;margin-right:8px}",
    "#labTl{position:relative;height:30px;background:var(--panel-2);border-radius:var(--r-sm);cursor:pointer;margin-top:8px;user-select:none}#labTl .m{position:absolute;top:7px;transform:translateX(-50%);font-size:13px;line-height:14px}",
    "#labTl .cur{position:absolute;top:0;bottom:0;width:2px;background:var(--accent)}#labTl .sel{position:absolute;top:0;bottom:0;background:var(--accent-soft);border:1px solid var(--mark)}",
    "#labIns{position:fixed;right:16px;bottom:120px;width:340px;max-height:50vh;overflow:auto;z-index:56;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);box-shadow:var(--sh-pop);padding:10px 12px;display:none;color:var(--text);font:400 12px/1.4 var(--ui)}#labIns.on{display:block}",
    "#labIns .ln{border-top:1px solid var(--line);padding:4px 0}#labBar button,#labIns button{height:28px;background:var(--panel-3);color:var(--text);border:1px solid var(--line-2);border-radius:var(--r-sm);padding:0 8px;cursor:pointer;font:500 12px var(--ui);transition:background var(--d2) var(--ease),transform var(--d1) var(--ease)}#labBar button:hover,#labIns button:hover{background:var(--panel-2)}#labBar button:active,#labIns button:active{transform:scale(.96)}",
    "#labBar button.pri{background:var(--accent);color:var(--accent-ink);border:0;font-weight:600}",
    "@media (prefers-reduced-motion:reduce){#labMenu.on,#labBar .more.on{animation:none}.labCat,.labCard,#labBar button,#labMenu button{transition:none}}"
  ].join("\n"); document.head.appendChild(st);
  var labBtn = labEl("button", null, "Лаборатория"); labBtn.setAttribute("id", "btnLab"); labBtn.title = "Scenario Lab: сценарии, запуск, разбор, ошибки";
  labBtn.onclick = function(){ labOpen(!(LABV.ui && LABV.ui.menu.classList.contains("on"))); };
  (document.getElementById("mkSlot") || document.body).appendChild(labBtn);
  var menu = labEl("div"); menu.setAttribute("id", "labMenu"); document.body.appendChild(menu);
  var bar = labEl("div"); bar.setAttribute("id", "labBar"); document.body.appendChild(bar);
  var ins = labEl("div"); ins.setAttribute("id", "labIns"); document.body.appendChild(ins);
  LABV.ui = {btn: labBtn, menu: menu, bar: bar, ins: ins};
  labHash();
  if(!LABV.store.seedSeen){ LABV.store.seed = 1 + Math.floor(Math.random()*999999); LABV.store.seedSeen = true; labSave(); }   // первый запуск — случайный seed
}
// ошибки сценария: своя (scenario) и связанные (links: карточки механик, розыгрыши T:<id>, расстановки CT:<id>, ситуации S:<вид>) — одна запись на ошибку
function labIssuesOf(key){ return (LABV.store.issues || []).filter(function(x){ return x.status !== "архив" && (x.scenario === key || (x.links || []).indexOf(key) >= 0); }); }
function labInd(cardId){
  var L = labIssuesOf(cardId), open = L.filter(function(x){ return ["принято владельцем", "отклонено владельцем", "ожидает проверки владельцем"].indexOf(x.status) < 0; }).length,
    wait = L.filter(function(x){ return x.status === "ожидает проверки владельцем"; }).length, okN = L.filter(function(x){ return x.status === "принято владельцем"; }).length,
    again = L.filter(function(x){ return x.status === "повторное возникновение"; }).length;
  return (open ? "<i class=red title='открытые ошибки" + (again ? ", повторно возникших " + again : "") + "'>" + open + "</i>" : "") + (wait ? "<i class=warn title='исправление ждёт проверки владельцем'>!</i>" : "") +
    (okN && !open && !wait ? "<i class=ok title='зарегистрированные исправления приняты (не значит, что сценарий доказан целиком)'>✓</i>" : "");
}
// картинка карточки — своя схема ситуации поверх района карты (view/lab-schemes.js: LAB_SCHEMES, labSchemeDraw), рисуется один раз на карту
function labThumb(card){ var m = (MAP && MAP.name || "").toLowerCase(), T = LABV.thumbs || (LABV.thumbs = {}), k = m + ":" + card.id;
  if(!(k in T)) T[k] = labSchemeDraw(card);
  return T[k] ? "<img alt='' src='" + T[k] + "'>" : "<div class=ph></div>"; }
// (владелец 28.11) три раздела: «Тактика» — розыгрыши выбранной карты (view/lab-tactics.js, из MAP.tactics); «Механики» — группы владельца над
// каталогом из 117 семейств (rebuild/scenario-lab/owner_view.json → LAB_CATALOG.groups, идентификаторы SL-… — в «Подробнее»); «Ошибки» —
// ждут проверки, все ошибки, история запусков. Выбор — карточка; справа — что произойдёт, какое событие ищется и когда начнётся показ.
function labOpen(on){
  var U = LABV.ui; if(!U) return; U.menu.classList.toggle("on", !!on); if(!on) return;
  var C = LAB_CATALOG, TC = labTacCats(), map = (MAP && MAP.name || "").toLowerCase(), cat = LABV.cat || (TC[0] && TC[0].id) || "err:wait";
  var issues = (LABV.store.issues || []).filter(function(x){ return x.status !== "архив"; }), wait = issues.filter(function(x){ return x.status === "ожидает проверки владельцем"; }), hist = (LABV.store.history || []).slice(-30).reverse();
  var sec = cat.indexOf("tac:") === 0 ? "tac" : cat.indexOf("mech:") === 0 ? "mech" : "err";
  var item = function(id, title, n, cls){ return "<button class='labCat" + (id === cat ? " on" : "") + (cls ? " " + cls : "") + "' data-cat='" + id + "'><span>" + labEsc(title) + "</span>" + (n != null ? "<i>" + n + "</i>" : "") + "</button>"; };
  var tabs = "<div class=tabs>" + [["tac", "Тактика", (TC[0] || {}).id], ["mech", "Механики", "mech:" + C.groups[0].id], ["err", "Ошибки" + (wait.length ? " · " + wait.length : ""), "err:wait"]].map(function(t){
    return "<button class='tab" + (sec === t[0] ? " on" : "") + "' data-cat='" + t[2] + "'>" + labEsc(t[1]) + "</button>"; }).join("") + "</div>";
  var nav = sec === "tac" ? TC.map(function(g){ return item(g.id, g.title, g.items.length, g.items.length ? "" : "dim"); }).join("") :
    sec === "mech" ? C.groups.map(function(g){ return item("mech:" + g.id, g.title, g.cards.length); }).join("") :
    item("err:wait", "Ждут вашей проверки", wait.length, wait.length ? "wait" : "") + item("err:all", "Все ошибки", issues.length) + item("err:hist", "История запусков", hist.length);
  var card = function(o){ return "<div class='labCard" + (LABV.card === o.id ? " on" : "") + (o.off ? " off" : "") + "' data-card='" + labEsc(o.id) + "'>" + labThumb(o) + "<div class=labInd>" + labInd(o.link || o.id) + "</div><b>" + labEsc(o.title) + "</b><small>" + labEsc(o.sub) + "</small></div>"; };
  var issueRow = function(x){ return "<button class=labCat data-issue='" + x.id + "'><span>" + labEsc(x.text.slice(0, 90)) + "<br><small style='color:var(--text-dim)'>" + labEsc(labIssueWhere(x)) + "</small></span><i>" + labEsc(x.status) + "</i></button>"; };
  var mid;
  if(sec === "tac"){ var G = TC.filter(function(g){ return g.id === cat; })[0] || {items: []};
    mid = G.items.length ? "<div class=labGrid>" + G.items.map(function(o){ return card({id: o.id, link: o.link, scheme: o.scheme, title: o.title, sub: o.kind + " · событие: " + o.ev}); }).join("") + "</div>" :
      "<div class=labEmpty>На карте " + labEsc(MAP && MAP.name || "") + " нет реализованных розыгрышей этого вида.</div>"; }
  else if(sec === "mech"){ var gid = cat.slice(5), GR = C.groups.filter(function(g){ return g.id === gid; })[0] || {cards: []};
    mid = "<div class=labGrid>" + GR.cards.map(function(id){ var c = labCard(id); if(!c) return ""; var here = !c.maps.length || c.maps.indexOf(map) >= 0;
      return card({id: c.id, title: labTitle(c), sub: !here ? "для другой карты" : c.sit ? "событие: " + labSitName(c.sit) : "запуск по отметке / инструментом", off: !here || !c.sit}); }).join("") + "</div>"; }
  else mid = cat === "err:hist" ? (hist.length ? hist.map(function(h, i){ return "<button class=labCat data-hist='" + i + "'><span>" + labEsc(labWhatName(h.scenario)) + (h.outcome ? " — " + labEsc(h.outcome) : "") + "</span><i>seed " + h.seed + "</i></button>"; }).join("") : "<div class=labEmpty>Запусков пока не было.</div>") :
    ((cat === "err:wait" ? wait : issues).map(issueRow).join("") || "<div class=labEmpty>" + (cat === "err:wait" ? "Исправлений, ждущих вашей проверки, нет." : "Ошибок пока не зарегистрировано: запустите сценарий и нажмите «Отметить ошибку».") + "</div>");
  U.menu.innerHTML = "<div class=hd><h2>Лаборатория сценариев · " + labEsc(MAP && MAP.name || "") + "</h2>" + tabs + "<button class=sec id=labExp>Экспорт</button><button class=sec id=labImp>Импорт</button><button class='sec x' id=labClose aria-label='Закрыть'>×</button></div>" +
    "<div class='col nav'>" + nav + "</div><div class=col>" + mid + "</div><div class=col id=labSide>" + labSide() + "</div>";
  U.menu.querySelectorAll("[data-cat]").forEach(function(el){ el.onclick = function(){ LABV.cat = el.dataset.cat; labOpen(true); }; });
  U.menu.querySelectorAll("[data-card]").forEach(function(el){ el.onclick = function(){ LABV.card = el.dataset.card; labOpen(true); }; });
  U.menu.querySelectorAll("[data-issue]").forEach(function(el){ el.onclick = function(){ labIssueOpen(el.dataset.issue); }; });
  U.menu.querySelectorAll("[data-hist]").forEach(function(el){ el.onclick = function(){ var h = hist[+el.dataset.hist]; if(h){ LABV.card = h.scenario; labRun(h.cfg, h.seed, h.scenario); } }; });
  document.getElementById("labExp").onclick = labExport; document.getElementById("labImp").onclick = labImport; document.getElementById("labClose").onclick = function(){ labOpen(false); };
  labSideBind();
}
function labCard(id){ return LAB_CATALOG.cards.filter(function(c){ return c.id === id; })[0] || null; }
function labTitle(c){ return c.title.replace(/\s*\(историческая отметка[^)]*\)/, ""); }
function labSitName(spec){ var p = String(spec || "").replace(/^sit:/, "").split(":"), n = LAB_SIT_NAME[p[0]] || p[0];
  return n + (p[1] ? " (" + ({smoke: "дым", flash: "флешка", he: "HE", molly: "молотов", "1v1": "1 на 1", "1vN": "1 на N", T1vN: "у T один", CT1vN: "у CT один", T: "T", CT: "CT"}[p[1]] || p[1]) + ")" : ""); }
// название того, что запускалось: розыгрыш / ситуация / карточка механики
function labWhatName(id){ var o = labTacItem(id), c = labCard(id); return o ? o.title : c ? labTitle(c) : id || "свободный запуск"; }
function labIssueWhere(x){ return [x.scenario].concat(x.links || []).filter(function(v, i, A){ return v && A.indexOf(v) === i; }).map(function(k){
  var m = /^(T|CT):(.+)$/.exec(k), T = MAP.tactics || {}; if(m){ var t = ((m[1] === "T" ? T.tTactics : T.ctSetups) || []).filter(function(z){ return z.id === m[2]; })[0]; return t ? t.name : k; }
  return labWhatName(k); }).join(" · ") + " · " + (x.map || ""); }
function labOpts(list, cur, rnd){ return "<option value=''>" + rnd + "</option>" + list.map(function(x){ return "<option value='" + labEsc(x.id) + "'" + (x.id === cur ? " selected" : "") + ">" + labEsc(x.name || x.id) + "</option>"; }).join(""); }
// что зафиксировано и что ищется — одна строка правды для панели и уведомления запуска
function labPlan(){ var o = labTacItem(LABV.card), c = !o && labCard(LABV.card); if(!o && !c) return null;
  return o ? {title: o.title, kind: o.kind, brief: o.brief, sit: o.sit, ev: o.ev, cfg: o.cfg, side: o.side, link: o.link, item: o} :
    {title: labTitle(c), kind: c.id, brief: c.f.situation, sit: c.sit, ev: c.sit ? labSitName(c.sit) : null, cfg: {}, card: c, noSit: c.noSit}; }
function labSide(){
  var P = labPlan(); if(!P) return "<div class=labEmpty>Выберите карточку: что хотите проверить.</div>";
  var cfg = LABV.cfg || {}, T = MAP.tactics || {}, c = P.card, f = c ? c.f : {}, L = labIssuesOf(P.link || LABV.card);
  var F = function(k, n){ return f[k] ? "<div class=labF><em>" + n + "</em>" + labEsc(f[k]) + "</div>" : ""; };
  var go = P.sit ? labLeadSel(P.ev) + labSeedRow() + "<button class=go id=labGo>▶ Запустить</button><div class=row><button class=sec id=labAgain title='тот же seed'>Повтор</button><button class=sec id=labVar title='новый seed, те же условия'>Другой seed</button></div>" :
    "<div class=what><em>Запуск из лаборатории недоступен</em>" + labEsc(P.noSit || "у этой проверки нет признака ситуации в игре") + "</div>";
  return "<h2>" + labEsc(P.title) + "</h2><div class=kind>" + labEsc(P.kind) + "</div>" +
    (P.brief ? "<div class=what><em>Что произойдёт</em>" + labEsc(P.brief) + "</div>" : "") +
    (P.sit ? "<div class=what><em>Проверяемое событие</em>" + labEsc(P.ev) + " — лаборатория играет раунды, пока оно не случится само (ботам ничего не подсказывается), и начинает показ до него</div>" : "") +
    (f.errorA || f.correctB ? "<div class=ab><div class=a><em>Ошибка</em>" + labEsc(f.errorA || "—") + "</div><div class=b><em>Правильно</em>" + labEsc(f.correctB || "—") + "</div></div>" : "") + go +
    (P.sit ? "<details><summary>Настройки условий</summary>" +
      (P.side !== "T" ? "<label>Розыгрыш T</label><select id=labTac>" + labOpts(T.tTactics || [], cfg.tTac, "случайно (по seed)") + "</select>" : "") +
      (P.side !== "CT" ? "<label>Расстановка CT (противодействие)</label><select id=labCt>" + labOpts(T.ctSetups || [], cfg.ctSetup, "случайно (по seed)") + "</select>" : "") +
      "<label class=chk><input type=checkbox id=labStrict" + (cfg.strict ? " checked" : "") + "> Строгий режим: T не меняют розыгрыш</label>" +
      "<div class=row><div><label>С раунда</label><input id=labRound type=number min=1 max=24 value='" + (cfg.round || 1) + "'></div><div><label>Искать раундов</label><input id=labMaxR type=number min=1 max=24 value='" + (cfg.maxRounds || 8) + "'></div></div></details>" : "") +
    "<details><summary>Подробнее (исследование, идентификаторы, код)</summary>" + (c ? "<div class=labF><em>Семейство</em>" + labEsc(c.id + " — " + c.title) + "</div>" + F("roles", "Места и роли") + F("start", "Старт") + F("knowledge", "Знание") + F("trigger", "Триггер") + F("variants", "Допустимые варианты") + F("visual", "Что смотреть") +
      "<div class=labF><em>Механики и файлы</em>" + labEsc(c.mechanics.join(", ") + (c.files.length ? " · " + c.files.join(", ") : "")) + "</div><div class=labF><em>Состояние</em>" + labEsc(c.state + " · " + c.evidence + " · авто-вердикт: " + c.autoGate) + "</div>" +
      (c.scenes.length ? "<div class=labF><em>Сцены реестра</em>" + labEsc(c.scenes.join(", ")) + "</div>" : "") : "<div class=labF><em>Ключ</em>" + labEsc(LABV.card) + "</div>") +
      (P.sit ? "<div class=labF><em>Признак ситуации</em>" + labEsc(P.sit) + " (engine/debug/lab-rec.js labSit)</div>" : "") + "</details>" + labIssueList(L);
}
function labIssueList(L){ return L.length ? "<details open><summary>Ошибки · " + L.length + "</summary>" + L.map(function(x){ return "<button class=labCat data-issue2='" + x.id + "'><span>" + labEsc(x.text.slice(0, 70)) + "</span><i>" + labEsc(x.status) + "</i></button>"; }).join("") + "</details>" : ""; }
function labSeedRow(){ return "<label>Seed (один seed — одна и та же игра)</label><div class=row><input id=labSeed value='" + (LABV.store.seed || 1) + "'><button class='sec sq' id=labSeedNew title='случайный seed' aria-label='случайный seed'>⟳</button><button class='sec sq' id=labSeedCopy title='скопировать' aria-label='скопировать seed'>⧉</button></div>"; }
function labLeadSel(ev){ var cur = LABV.store.lead != null ? LABV.store.lead : 10;
  return "<label>Начать показ</label><select id=labLead>" + [[-1, "с начала раунда"], [5, "за 5 с до события"], [10, "за 10 с до события"], [20, "за 20 с до события"], [30, "за 30 с до события"]].map(function(o){
    return "<option value=" + o[0] + (o[0] === cur ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>"; }
function labSideBind(){
  var g = function(id){ return document.getElementById(id); }; document.querySelectorAll("[data-issue2]").forEach(function(el){ el.onclick = function(){ labIssueOpen(el.dataset.issue2); }; });
  if(!g("labGo")) return; var P = labPlan(), val = function(id){ var e = g(id); return e ? e.value || null : null; };
  var cfg = function(){ var lead = +g("labLead").value; LABV.store.lead = lead; labSave();
    return {tTac: P.cfg.tTac || val("labTac"), ctSetup: P.cfg.ctSetup || val("labCt"), strict: !!(g("labStrict") && g("labStrict").checked), round: Math.max(1, +(val("labRound") || 1)), maxRounds: Math.max(1, Math.min(24, +(val("labMaxR") || 8))), start: P.sit, lead: lead}; };
  g("labSeedNew").onclick = function(){ g("labSeed").value = 1 + Math.floor(Math.random()*999999); };
  g("labSeedCopy").onclick = function(){ try{ navigator.clipboard.writeText(g("labSeed").value).then(function(){ mkToast("seed скопирован"); }, function(){}); }catch(e){} };
  g("labGo").onclick = function(){ labRun(cfg(), +g("labSeed").value || 1, LABV.card); };
  g("labAgain").onclick = function(){ labRun(LABV.cfg || cfg(), LABV.run ? LABV.run.seed : +g("labSeed").value, LABV.card); };
  g("labVar").onclick = function(){ var s = 1 + Math.floor(Math.random()*999999); g("labSeed").value = s; labRun(cfg(), s, LABV.card); };
}
// ---------- запуск: случайные (не закреплённые) условия выбирает игра сама по seed — те же хозяева выбора, что в матче
function labRun(cfg, seed, scenario, then){
  LABV.cmp = null; LABV.cmpTick = null; cfg = JSON.parse(JSON.stringify(cfg || {})); LABV.cfg = cfg; LABV.store.seed = seed; labOpen(false);
  var what = labWhatName(scenario), lead = cfg.lead == null ? -1 : cfg.lead, st = cfg.start || "buy", evn = st.indexOf("sit:") === 0 ? labSitName(st) : labStartName(st);
  mkToast("Запускаю: " + what + " · seed " + seed + " · ищу событие «" + evn + "»; показ " + (lead < 0 ? "с начала раунда" : "за " + lead + " с до него"));
  wkToPage(function(){
    LABV.on = true; labSet({tTac: cfg.tTac, ctSetup: cfg.ctSetup, strict: cfg.strict});
    freshMatch(seed); clockPause(true);
    var meta = {scenario: scenario || null, seed: seed, cfg: cfg, map: MAP && MAP.name, build: typeof MK_BUILD_SHA !== "undefined" ? MK_BUILD_SHA : null, dmath: typeof MK_DMATH_SHA !== "undefined" ? MK_DMATH_SHA : null, started: Date.now()};
    var hit = function(){ return labStartReached(st); };   // одно определение со CLI (engine/debug/lab-rec.js labSit)
    // (владелец 28.11) событие ищется в игре: раунды с cfg.round, не больше cfg.maxRounds; запись — с начала раунда, где событие случилось
    var first = cfg.round || 1, last = first + (cfg.maxRounds || 1) - 1, rec = -1, prog = document.getElementById("mkProg");
    (function ff(){ var t0 = performance.now();
      while(performance.now() - t0 < 60){
        if(roundNum >= first && rec !== roundNum){ if(roundNum > last) break; labRecStart(meta); rec = roundNum; }
        if(rec >= 0 && hit()) break;
        stepTick(); if(rec >= 0) labRecTick(); }
      var found = rec >= 0 && roundNum === rec && hit();
      if(!found && roundNum <= last){ if(prog){ prog.style.display = "block"; prog.textContent = "Лаборатория: ищу «" + evn + "» — раунд " + roundNum + " из " + first + "–" + last + "…"; } setTimeout(ff, 0); return; }
      if(prog) prog.style.display = "none";
      if(found) cfg.round = roundNum, cfg.maxRounds = 1;   // повтор того же: тот же seed, раунд события — та же игра
      LABV.run = {seed: seed, scenario: scenario, cfg: cfg, round: rec, startTick: LABREC.t0, viewFrom: tick, eventTick: found ? tick : null, ev: evn, what: what};
      (LABV.store.history = LABV.store.history || []).push({scenario: scenario, seed: seed, cfg: cfg, at: Date.now(), build: meta.build}); if(LABV.store.history.length > 60) LABV.store.history.shift();
      if(!found){ LABV.store.history[LABV.store.history.length - 1].outcome = "событие не возникло"; labSave(); labRecStop("impossible", "событие «" + evn + "» не возникло за раунды " + first + "–" + last);
        mkCheckpoint(); clockPause(true); labBar(); mkToast("«" + evn + "» не возникло за раунды " + first + "–" + last + " (seed " + seed + "). Это исход проверки, а не успех: попробуйте «Другой seed» или больше раундов."); return; }
      labSave(); mkCheckpoint();
      // показ — за lead с до события (по умолчанию 10 с) или с начала раунда; отмотка тем же путём, что перемотка таймлайна (снимок + пересчёт)
      var from = then ? null : lead < 0 ? LABREC.t0 : Math.max(LABREC.t0, tick - lead*TICK_HZ), evT = tick;
      if(from != null && from < tick){ mkGoTo(LABREC.match, from, function(){ clockPause(false); labBar();
        mkToast(what + ": «" + evn + "» через " + Math.round((evT - tick)/TICK_HZ) + " с (отмечено на шкале)"); }); return; }
      clockPause(false); labBar(); if(then) then(); })();
  }, "лаборатория");
}
function labStartName(st){ var o = LAB_START.filter(function(x){ return x[0] === (st || "buy"); })[0]; return st === "execute" ? "выход T на сайт" : o ? o[1] : String(st); }
// после тиков кадра (view/app.js): конец сценария — раунд закончился (естественный конец); запись остаётся доступной до нового запуска
function labFrame(){
  if(!LABV.on || !LABV.run || !LABREC) return;
  if(LABV.cmp && LABV.cmpTick && tick % 32 === 0) LABV.cmpTick();   // расхождение «до / после» уточняется по мере игры
  if(LABREC.on && roundNum > LABV.run.round){ labRecStop("natural"); clockPause(true); mkToast("Лаборатория: раунд закончился — запись сохранена; перемотка, таймлайн и регистрация ошибки доступны"); }
  var R = LABREC, sig = [paused, R.ev.length, LABV.rate, !!R.end, LABV.more, LABV.cmp ? 1 : 0].join();
  if(sig !== LABV.barSig || !LABV.ui.bar.querySelector("#labTl")) return labBar();
  var t0 = R.t0, t1 = Math.max(R.end ? R.end.tick : R.tick || tick, tick, t0 + 1), cur = LABV.ui.bar.querySelector("#labTl .cur"), tm = LABV.ui.bar.querySelector(".time");
  if(cur) cur.style.left = (100*(tick - t0)/(t1 - t0)).toFixed(3) + "%"; if(tm) tm.textContent = labClock(tick - t0) + " / " + labClock(t1 - t0);
}
function labClock(dt){ var v = Math.max(0, Math.round(dt/TICK_HZ)); return Math.floor(v/60) + ":" + ("0" + v % 60).slice(-2); }
function labSeek(t){ if(!LABV.run) return; mkGoTo(LABREC.match, Math.max(LABREC.t0, t), function(){ labBar(); labInspect(); }); }
function labStep(n){ clockPause(true); for(var i = 0; i < n; i++){ stepTick(); labRecTick(); } labBar(); labInspect(); }
function labStop(){ if(LABREC && LABREC.on) labRecStop("manual", "остановил владелец"); clockPause(true); labBar(); }
function labExit(){ labStop(); LABV.on = false; labSet(null); LABV.ui.bar.classList.remove("on"); LABV.ui.ins.classList.remove("on"); }
// сценарий с текущего момента (открытая отметка, песочница, любой матч): запись — отсюда; перемотка — снимками отметок (MK.cps)
function labFromHere(){
  wkToPage(function(){ LABV.on = true; clockPause(true);
    var meta = {scenario: LABV.card || null, seed: matchNum, cfg: {start: "mark", round: roundNum}, map: MAP && MAP.name, build: typeof MK_BUILD_SHA !== "undefined" ? MK_BUILD_SHA : null, mark: MK.cur ? MK.cur.id || null : null, from: "текущий момент"};
    labRecStart(meta); LABV.cfg = meta.cfg; LABV.run = {seed: matchNum, scenario: meta.scenario, cfg: meta.cfg, round: roundNum, startTick: tick, viewFrom: tick, mark: meta.mark};
    (LABV.store.history = LABV.store.history || []).push({scenario: meta.scenario, seed: matchNum, cfg: meta.cfg, at: Date.now(), build: meta.build, mark: meta.mark}); labSave();
    mkCheckpoint(); labBar(); mkToast("Лаборатория: сценарий с этого момента (тик " + tick + ")"); }, "лаборатория");
}
// ---------- таймлайн и управление
function labBar(){
  var U = LABV.ui, R = LABREC; if(!U || !R) return; U.bar.classList.add("on");
  var t0 = R.t0, t1 = Math.max(R.end ? R.end.tick : R.tick || tick, tick, t0 + 1), W = function(t){ return (100*(t - t0)/(t1 - t0)).toFixed(3) + "%"; };
  var ev = R.ev.filter(function(e){ return LABV.filt[e.k] && (!LABV.player || e.a === LABV.player || e.v === LABV.player); });
  var bots0 = bots.map(function(b){ return "<option value='" + b.id + "'" + (LABV.player === b.id ? " selected" : "") + ">" + labEsc(nick(b.id)) + " (" + b.team + ")</option>"; }).join("");
  var sel = LABV.sel ? "<div class=sel style='left:" + W(Math.min(LABV.sel.a, LABV.sel.b)) + ";width:" + (100*Math.abs(LABV.sel.b - LABV.sel.a)/(t1 - t0)).toFixed(3) + "%'></div>" : "";
  // (владелец 28.11) одна строка управления (воспроизведение, скорость, время, главное действие), остальное — во всплывающем «Ещё»
  var ae = document.activeElement; if(ae && U.bar.contains(ae) && ae.tagName === "SELECT") return;   // не сбрасывать открытый список выбора
  var sec = function(t){ return labClock(t - t0); };
  LABV.barSig = [paused, R.ev.length, LABV.rate, !!R.end, LABV.more, LABV.cmp ? 1 : 0].join();
  var name = LABV.run ? LABV.run.what || labWhatName(LABV.run.scenario) : "";
  var spd = function(id, r, t){ return "<button id=" + id + (LABV.rate === r ? " class=on" : "") + ">" + t + "</button>"; };
  U.bar.innerHTML = "<div class=tb>" +
    "<button id=labP class=pri aria-label='" + (paused ? "играть" : "пауза") + "'>" + (paused ? "▶" : "❚❚") + "</button><button id=labB1 title='тик назад'>◂</button><button id=labF1 title='тик вперёд'>▸</button><button id=labF64 title='вперёд на 2 с'>+2 с</button>" +
    "<div class=seg>" + spd("labR05", 0.5, "×0,5") + spd("labR1", 1, "×1") + spd("labR2", 2, "×2") + spd("labR4", 4, "×4") + "</div>" +
    "<span class=time>" + sec(tick) + " / " + sec(t1) + "</span><span class=sp>" + labEsc(name + " · seed " + (LABV.run && LABV.run.seed) + (R.end ? " · раунд окончен" : "") + (LABV.cfg && LABV.cfg.strict ? " · строгий" : "")) + "</span>" +
    "<button id=labErr>Отметить ошибку</button><button id=labMenuB>Сценарии</button><button id=labMore aria-expanded='" + !!LABV.more + "'>Ещё</button><button id=labExitB aria-label='выйти из лаборатории'>×</button>" +
    "<div class='more" + (LABV.more ? " on" : "") + "'><h4>Вид</h4><div class=g><button id=lab2d>2D</button><button id=lab3d>3D</button><button id=labPov>От игрока</button><button id=labFree>Свободная камера</button></div>" +
      "<h4>Игрок</h4><select id=labPl style='width:100%;height:28px'><option value=''>все игроки</option>" + bots0 + "</select>" +
      "<h4>События на шкале</h4><div class=g>" + Object.keys(LAB_EV).map(function(k){ return "<label><input type=checkbox data-f='" + k + "'" + (LABV.filt[k] ? " checked" : "") + "> " + LAB_EV[k][0] + " " + labEsc(LAB_EV[k][1] || "") + "</label>"; }).join("") + "</div>" +
      "<h4>Разбор</h4><div class=g><button id=labIn>Инспектор</button><button id=labRep>Отчёт</button><button id=labMarks>Отметки</button><button id=labMark>Отметить момент</button><button id=labFromMk>Сценарий отсюда</button><button id=labStopB>Остановить запись</button></div></div>" +
    "</div>" +
    (LABV.cmp ? "<div style='margin-top:4px;color:var(--text-dim)'>до: " + labEsc(LABV.cmp.label) + (LABV.cmp.diverge != null ? " · первое расхождение — " + Math.round((LABV.cmp.diverge - t0)/TICK_HZ) + " с" : " · расхождений в событиях нет") + "</div><div id=labTl0 style='position:relative;height:22px;background:var(--panel-3);border-radius:var(--r-sm)'>" +
      LABV.cmp.ev.filter(function(e){ return LABV.filt[e.k] && (!LABV.player || e.a === LABV.player || e.v === LABV.player); }).map(function(e){ var tt = e.t - LABV.cmp.t0 + t0; return tt > t1 ? "" : "<span class=m data-t='" + tt + "' style='position:absolute;top:2px;transform:translateX(-50%);left:" + W(tt) + "' title='" + labEsc(labEvText(e)) + "'>" + LAB_EV[e.k][0] + "</span>"; }).join("") +
      (LABV.cmp.diverge != null ? "<div style='position:absolute;top:0;bottom:0;width:2px;background:#d33;left:" + W(LABV.cmp.diverge) + "'></div>" : "") + "</div>после (эта страница):" : "") +
    "<div id=labTl>" + sel + (LABV.run && LABV.run.eventTick ? "<div class=ev style='left:" + W(LABV.run.eventTick) + "'></div><span class=evl style='left:" + W(LABV.run.eventTick) + "'>" + labEsc(LABV.run.ev || "событие") + "</span>" : "") + ev.map(function(e){ return "<span class=m data-t='" + e.t + "' style='left:" + W(e.t) + "' title='" + labEsc(labEvText(e)) + "'>" + LAB_EV[e.k][0] + "</span>"; }).join("") + "<div class=cur style='left:" + W(tick) + "'></div></div>";
  var g = function(id){ return document.getElementById(id); };
  g("labP").onclick = function(){ clockPause(!paused); labBar(); }; g("labB1").onclick = function(){ labSeek(tick - 1); }; g("labF1").onclick = function(){ labStep(1); }; g("labF64").onclick = function(){ labStep(2*TICK_HZ); };
  [["labR05", 0.5], ["labR1", 1], ["labR2", 2], ["labR4", 4]].forEach(function(r){ g(r[0]).onclick = function(){ LABV.rate = r[1]; labBar(); }; });
  g("lab2d").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(false); }; g("lab3d").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(true); D3.cam = "view"; };
  g("labPov").onclick = function(){ if(!LABV.player) return mkToast("выберите игрока"); if(typeof d3Toggle === "function") d3Toggle(true); D3.cam = "fp"; D3.fpLock = LABV.player; };
  g("labFree").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(true); D3.cam = "view"; D3.fpLock = null; };
  g("labPl").onchange = function(){ LABV.player = this.value; if(LABV.player){ OBS.lock = LABV.player; } labBar(); labInspect(); };
  U.bar.querySelectorAll("[data-f]").forEach(function(c){ c.onchange = function(){ LABV.filt[c.dataset.f] = c.checked ? 1 : 0; labBar(); }; });
  g("labIn").onclick = function(){ U.ins.classList.toggle("on"); labInspect(); }; g("labRep").onclick = labReportShow; g("labErr").onclick = function(){ labIssueForm(); };
  g("labMarks").onclick = function(){ var b0 = document.getElementById("btnMarks"); if(b0) b0.click(); };
  g("labMark").onclick = function(){ var b0 = document.getElementById("btnMark"); if(b0) b0.click(); };
  g("labFromMk").onclick = labFromHere;
  g("labMore").onclick = function(){ LABV.more = !LABV.more; labBar(); };
  g("labMenuB").onclick = function(){ labOpen(true); }; g("labStopB").onclick = labStop; g("labExitB").onclick = labExit;
  var tl = g("labTl"), tAt = function(ev){ var r = tl.getBoundingClientRect(); return Math.round(t0 + (t1 - t0)*Math.max(0, Math.min(1, (ev.clientX - r.left)/r.width))); };
  tl.onmousedown = function(ev){ if(ev.shiftKey){ LABV.drag = tAt(ev); LABV.sel = {a: LABV.drag, b: LABV.drag}; } };
  tl.onmousemove = function(ev){ if(LABV.drag != null){ LABV.sel.b = tAt(ev); labBar(); } };
  tl.onmouseup = function(ev){ if(LABV.drag != null){ LABV.drag = null; labBar(); return; } var m = ev.target.dataset && ev.target.dataset.t; labSeek(m ? +m : tAt(ev)); };
}
function labEvText(e){ var n = function(id){ return id ? nick(id) : "?"; }, s = Math.round((e.t - (LABREC ? LABREC.t0 : 0))/TICK_HZ);
  var T = {kill: n(e.a) + " → " + n(e.v) + " (" + (e.x || "") + (e.hs ? ", HS" : "") + ")", dmg: n(e.a) + " → " + n(e.v) + " " + e.x, throw: n(e.a) + ": " + e.x + (e.why ? " (" + e.why + ")" : ""), det: e.x + " (" + n(e.a) + ")",
    bomb: "бомба: " + e.a, phase: "T: фаза " + e.a + ", тактика " + e.v + ", сайт " + e.x, recall: "перекол " + e.a + " → " + e.v, blocked: "строгий режим: перекол " + e.a + " → " + e.v + " не применён — " + e.x + (e.why ? ": " + e.why : ""),
    ctSetup: "расстановка CT: " + e.a, voice: e.v + " " + n(e.a) + ": " + e.x, roundEnd: "раунд: " + e.a + " (" + (e.x || "") + ")"}[e.k] || e.k;
  return s + " с · " + T; }
// ---------- отчёт о тактике (engine/debug/lab-rec.js labRecReport): наблюдения по записи + исход проверки, который ставит владелец
function labReportShow(){
  var P = labRecReport(); if(!P) return; var n = function(id){ return nick(id); }, s = function(t){ return Math.round((t - LABREC.t0)/TICK_HZ) + " с"; };
  var h = "<b>Отчёт · " + labEsc(LABV.run && LABV.run.scenario || "") + "</b>" +
    "<div class=ln>тактика: " + labEsc(P.tactic ? P.tactic.name + " (" + P.tactic.id + ", " + P.tactic.style + ", сайт " + P.tactic.site + ")" : "не выбрана") + " · CT: " + labEsc(P.ctSetup || "—") + (P.strict ? " · строгий режим" : "") + "</div>" +
    P.groups.map(function(g){ return "<div class=ln><b>группа " + labEsc(g.roles.join("/")) + "</b> — направления: " + labEsc(g.via.join(" → ")) + "<br>" + g.players.map(function(p){ return labEsc(n(p.id) + " (" + p.role + "): пройдено " + p.viaReached + (p.missed.length ? ", не был: " + p.missed.join(", ") : "") + " · путь: " + p.zones.slice(0, 14).join(" → ")); }).join("<br>") + "</div>"; }).join("") +
    (P.others.length ? "<div class=ln><b>вне групп тактики</b><br>" + P.others.map(function(p){ return labEsc(n(p.id) + " (" + (p.role || "—") + "): " + p.zones.slice(0, 14).join(" → ")); }).join("<br>") + "</div>" : "") +
    "<div class=ln>гранаты: брошено T " + P.nades.byTeam.T + ", CT " + P.nades.byTeam.CT + (P.nades.unused.length ? " · не использовали: " + labEsc(P.nades.unused.map(function(u){ return n(u.id) + " " + u.left; }).join(", ")) : "") + "</div>" +
    "<div class=ln>переколы: " + (P.recalls.length ? labEsc(P.recalls.map(function(e){ return s(e.t) + " " + e.a + "→" + e.v; }).join("; ")) : "нет") + (P.blocked.length ? " · не применены (строгий): " + labEsc(P.blocked.map(function(e){ return s(e.t) + " " + e.a + "→" + e.v + " — " + e.x + (e.why ? ": " + e.why : ""); }).join("; ")) : "") + "</div>" +
    "<div class=ln>конец механики: " + labEsc(P.ends.mechanic ? s(P.ends.mechanic.tick) + " " + P.ends.mechanic.what : "—") + " · тактики: " + labEsc(P.ends.tactic ? s(P.ends.tactic.tick) + " " + P.ends.tactic.what : "—") +
      " · раунда: " + labEsc(P.ends.round ? s(P.ends.round.tick) + " " + P.ends.round.winner + " (" + (P.ends.round.reason || "") + ")" : "—") + " · записи: " + labEsc(P.ends.record ? P.ends.record.reason : "идёт") + "</div>" +
    "<div class=ln>исход проверки (предложение: " + labEsc(P.outcome) + "; результат раунда — не оценка поведения): <select id=labOut style='width:auto'>" + LAB_OUTCOMES.map(function(o){ return "<option" + (o === P.outcome ? " selected" : "") + ">" + o + "</option>"; }).join("") + "</select> <button id=labOutOk>Записать</button></div>";
  LABV.ui.ins.innerHTML = h; LABV.ui.ins.classList.add("on");
  document.getElementById("labOutOk").onclick = function(){ var H = LABV.store.history, last = H && H[H.length - 1]; if(last){ last.outcome = document.getElementById("labOut").value; last.report = {tactic: P.tactic && P.tactic.id, ends: P.ends}; labSave(); mkToast("исход записан"); } };
}
// ---------- инспектор игрока: задача, роль, фаза, взгляд, знание (своё / объективно), след решений на этом тике (после перемотки — пересчитан)
function labInspect(){
  var U = LABV.ui; if(!U || !U.ins.classList.contains("on")) return;
  var b = LABV.player ? teamBot(LABV.player) : null;
  if(!b){ U.ins.innerHTML = "<b>Инспектор</b><div class=ln>выберите игрока на панели таймлайна</div>"; return; }
  var T = teamTac && teamTac[b.team], know = b.know || {}, L = typeof dlogOf === "function" ? dlogOf(b) : [];
  var foes = bots.filter(function(o){ return o.team !== b.team && o.alive; });
  var vis = (b._visible || []).map(function(o){ return nick(o.id || o); });
  var kv = typeof kvLast === "function" ? kvLast(b.team) : {};
  var rows = [
    ["игрок", nick(b.id) + " · " + b.team + " · HP " + Math.round(b.hp || 0) + (b.alive ? "" : " · мёртв")], ["роль", (b.tRole || b.role || "—")],
    ["фаза / тактика", T ? (T.phase || "—") + " · " + (T.tac && T.tac.id || "—") + " · сайт " + (T.site || "—") : "—"], ["задача", b.post ? (b.post.tag || "") + (b.atPost ? " (на месте)" : "") : "нет"],
    ["состояние", b.state || "—"], ["взгляд", (b.lookReason || "—")], ["видит", vis.join(", ") || "никого"],
    [LABV.knowView ? "знание команды (kvLast)" : "объективно: враги", LABV.knowView ? Object.keys(kv).map(function(id){ var e = kv[id]; return nick(id) + " " + Math.round((tick - e.tick)/TICK_HZ) + " с назад"; }).join("; ") || "ничего"
      : foes.map(function(o){ return nick(o.id) + " (" + Math.round(o.x) + ", " + Math.round(o.y) + ")"; }).join("; ")]];
  U.ins.innerHTML = "<b>Инспектор · тик " + tick + "</b> <button id=labKnow>" + (LABV.knowView ? "объективно" : "знание игрока") + "</button>" +
    rows.map(function(r){ return "<div class=ln><span style='color:var(--text-dim)'>" + labEsc(r[0]) + ":</span> " + labEsc(r[1]) + "</div>"; }).join("") +
    "<div class=ln><b>След решений</b> (восприятие → знание → варианты → решение → арбитр → исполнение; DLOG, последние " + (typeof DLOG_SEC !== "undefined" ? DLOG_SEC : "?") + " с)</div>" +
    (L.length ? L.slice(-14).reverse().map(function(e){ return "<div class=ln>" + Math.round((e[0] - (LABREC ? LABREC.t0 : 0))/TICK_HZ) + " с · " + labEsc(Array.isArray(e) ? e.slice(1).map(function(x){ return typeof x === "object" ? JSON.stringify(x) : x; }).join(" · ") : JSON.stringify(e)) + "</div>"; }).join("") : "<div class=ln>пусто</div>");
  // слои отладки — те же флажки панели «Слои» (без копий): включаются здесь для выбранного игрока (обсервер следит за ним)
  var L0 = [].slice.call(document.querySelectorAll("input[id^=chk]")).filter(function(c){ return c.parentNode && /label/i.test(c.parentNode.tagName); });
  U.ins.insertAdjacentHTML("beforeend", "<div class=ln><b>Слои</b> " + L0.map(function(c){ return "<label style='display:inline-block;margin-right:6px'><input type=checkbox data-layer='" + c.id + "'" + (c.checked ? " checked" : "") + "> " + labEsc(c.parentNode.textContent.trim()) + "</label>"; }).join("") + "</div>");
  U.ins.querySelectorAll("[data-layer]").forEach(function(cb){ cb.onchange = function(){ var o = document.getElementById(cb.dataset.layer); if(o){ o.checked = cb.checked; o.dispatchEvent(new Event("change", {bubbles: true})); } }; });
  var k = document.getElementById("labKnow"); if(k) k.onclick = function(){ LABV.knowView = !LABV.knowView; labInspect(); };
}
// ---------- ошибки: момент / промежуток / весь сценарий; запись, версия, seed, тики, след — привязываются сами
// одна ошибка — несколько связей: карточка запуска, её розыгрыш T и расстановка CT (ключи T:<id> / CT:<id> — видны во всех разделах с этим розыгрышем)
function labIssueLinks(){ var r = LABV.run || {}, c = r.cfg || {}, o = labTacItem(r.scenario), L = [r.scenario, o && o.link, c.tTac && "T:" + c.tTac, c.ctSetup && "CT:" + c.ctSetup];
  return L.filter(function(v, i){ return v && L.indexOf(v) === i; }); }
function labIssueLinkKey(){ var o = labTacItem(LABV.card); return o ? o.link : LABV.card; }
function labIssueForm(){
  if(!LABV.run || !LABREC) return mkToast("сначала запустите сценарий");
  var sel = LABV.sel && LABV.sel.a !== LABV.sel.b ? LABV.sel : null;
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:20%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(560px,92vw);color:var(--text);font:400 13px/1.45 var(--ui)";
  box.innerHTML = "<b>Ошибка в сценарии</b><div class=labF>" + labEsc((LABV.run.scenario || "свободный") + " · seed " + LABV.run.seed) + "</div>" +
    "<label><input type=radio name=lk value=moment" + (sel ? "" : " checked") + "> в моменте (тик " + tick + ")</label> <label><input type=radio name=lk value=range" + (sel ? " checked" : "") + (sel ? "" : " disabled") + "> на промежутке" + (sel ? " " + Math.min(sel.a, sel.b) + "–" + Math.max(sel.a, sel.b) : " (Shift + протянуть по таймлайну)") + "</label> <label><input type=radio name=lk value=all> весь сценарий</label>" +
    "<textarea id=labErrT rows=4 style='width:100%;margin-top:6px' placeholder='Что не понравилось — своими словами'></textarea><div class=labF><em>игроки (необязательно)</em>" +
    bots.map(function(b){ return "<label style='display:inline;margin-right:6px'><input type=checkbox data-pl='" + b.id + "'" + (LABV.player === b.id ? " checked" : "") + "> " + labEsc(nick(b.id)) + "</label>"; }).join("") + "</div>" +
    "<div class=row><button class=go id=labErrOk>Сохранить</button><button class=sec id=labErrNo>Отмена</button></div>";
  document.body.appendChild(box);
  document.getElementById("labErrNo").onclick = function(){ box.remove(); };
  document.getElementById("labErrOk").onclick = function(){
    var t = document.getElementById("labErrT").value.trim(); if(!t) return mkToast("опишите ошибку");
    var k = (box.querySelector("[name=lk]:checked") || {}).value || "moment", pl = [].map.call(box.querySelectorAll("[data-pl]:checked"), function(c){ return c.dataset.pl; });
    labIssueAdd({text: t, kind: k, at: k === "moment" ? {tick: tick} : k === "range" ? {from: Math.min(sel.a, sel.b), to: Math.max(sel.a, sel.b)} : {from: LABREC.t0, to: LABREC.end ? LABREC.end.tick : tick}, players: pl});
    box.remove(); };
}
function labIssueAdd(o){
  var R = LABREC, now = Date.now(), id = "LI-" + now.toString(36);
  var issue = {id: id, created: now, scenario: LABV.run.scenario || null, map: MAP && MAP.name, text: o.text, kind: o.kind, at: o.at, players: o.players || [],
    mark: LABV.run.mark || null, record: {seed: LABV.run.seed, cfg: LABV.run.cfg, build: R.meta.build, dmath: R.meta.dmath, match: R.match, round: R.round0, t0: R.t0, end: R.end, events: R.ev.slice(0, 4000)},
    // точность воспроизведения: эпизод восстанавливается по сборке + условиям + seed (детерминизм); отпечаток состояния на тике — чтобы
    // разбор проверил, что воспроизвёл именно этот момент (полный снимок — мегабайты, в хранилище браузера не помещается и не нужен)
    state: {tick: tick, fp: labStateFp()}, status: "новая", history: [{t: now, status: "новая", by: "владелец", note: "зарегистрировано в лаборатории"}], comments: [], links: labIssueLinks()};
  (LABV.store.issues = LABV.store.issues || []).push(issue); labSave(issue); mkToast("ошибка " + id + " сохранена (оригинал не меняется)"); return issue;
}
// отпечаток состояния (места, здоровье, взгляд, счёт) — тот же, что короткий отпечаток L1 (tools/rebuild/l1.js)
function labStateFp(){ var s = JSON.stringify([score, bots.map(function(b){ return [b.id, b.x, b.y, b.z, b.hp, b.alive, b.facing]; })]), x = 2166136261 >>> 0;
  for(var i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 16777619) >>> 0; return x; }
function labIssueStatus(id, status, note, by){
  var x = (LABV.store.issues || []).filter(function(i){ return i.id === id; })[0]; if(!x) return;
  x.status = status; x.history.push({t: Date.now(), status: status, by: by || "владелец", note: note || ""}); labSave(x);
}
function labIssueOpen(id){
  var x = (LABV.store.issues || []).filter(function(i){ return i.id === id; })[0]; if(!x) return;
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:10%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(640px,94vw);max-height:80vh;overflow:auto;color:var(--text);font:400 13px/1.45 var(--ui)";
  var F = x.fix || null, A = x.analysis || null;
  box.innerHTML = "<b>" + labEsc(x.id) + " · " + labEsc(x.scenario || "свободный") + " · " + labEsc(x.status) + "</b><div class=labF><em>описание владельца (не меняется)</em>" + labEsc(x.text) + "</div>" +
    "<div class=labF><em>связано с</em>" + labEsc(labIssueWhere(x)) + (LABV.card && labIssueLinkKey() && (x.links || []).indexOf(labIssueLinkKey()) < 0 && x.scenario !== labIssueLinkKey() ? " <button class=sec id=labIsLink>+ связать с «" + labEsc(labWhatName(LABV.card)) + "»</button>" : "") + "</div>" +
    "<div class=labF><em>эпизод</em>" + labEsc((x.map || "") + " · seed " + x.record.seed + " · " + (x.at.tick != null ? "тик " + x.at.tick : "тики " + x.at.from + "–" + x.at.to) + (x.players.length ? " · игроки " + x.players.map(nick).join(", ") : "")) + "</div>" +
    (A ? "<div class=labF><em>первопричина (разбор)</em>" + labEsc(A.cause || "") + (A.level ? " · доказанность: " + labEsc(A.level) : "") + "</div>" : "") +
    (F && (F.beforeUrl || F.afterUrl) ? "<div class=labF><em>полный просмотр версий (перемотка, POV, диагностика — в своей сборке)</em>" + (F.beforeUrl ? "<a href='" + labEsc(F.beforeUrl) + "#" + labEsc(x.id) + "' target=_blank>исходная версия</a> " : "") + (F.afterUrl ? "<a href='" + labEsc(F.afterUrl) + "#" + labEsc(x.id) + "' target=_blank>исправленная версия</a>" : "") + "</div>" : "") +
    (F ? "<div class=labF><em>исправление " + labEsc(F.version || "") + "</em>" + labEsc(F.summary || "") + (F.checks ? "<br>проверки: " + labEsc(F.checks) : "") + (F.limits ? "<br>ограничения: " + labEsc(F.limits) : "") + "</div>" : "") +
    "<div class=labF><em>история</em>" + x.history.map(function(h){ return labEsc(new Date(h.t).toLocaleString() + " — " + h.status + " (" + h.by + ")" + (h.note ? ": " + h.note : "")); }).join("<br>") + "</div>" +
    (x.comments.length ? "<div class=labF><em>комментарии</em>" + x.comments.map(function(c){ return labEsc(c.text); }).join("<br>") + "</div>" : "") +
    "<div class=row><button class=go id=labIsOrig>Исходный эпизод</button><button class=sec id=labIsCmp title='та же конфигурация и seed на этой версии; записанный эпизод — дорожкой «до»'>Сравнить до / после</button>" + (F ? "<button class=sec id=labIsFix>Исправленный эпизод</button>" : "") + "</div>" +
    (x.status === "ожидает проверки владельцем" ? "<div class=row><button class=go data-act='принято владельцем'>Принять исправление</button><button class=sec data-act='повторное возникновение'>Ошибка осталась</button><button class=sec data-act='исправление в работе'>Исправлено частично</button></div><div class=row><button class=sec data-act='new'>Обнаружена новая проблема</button><button class=sec data-act='later'>Отложить проверку</button></div>" : "") +
    "<textarea id=labIsC rows=2 style='width:100%' placeholder='комментарий'></textarea><div class=row><button class=sec id=labIsCom>Добавить комментарий</button><button class=sec id=labIsX>Закрыть</button></div>";
  document.body.appendChild(box);
  var g = function(i){ return document.getElementById(i); }, com = function(){ var t = g("labIsC").value.trim(); if(t){ x.comments.push({t: Date.now(), by: "владелец", text: t}); } return t; };
  g("labIsX").onclick = function(){ box.remove(); };
  if(g("labIsLink")) g("labIsLink").onclick = function(){ (x.links = x.links || []).push(labIssueLinkKey()); x.history.push({t: Date.now(), status: x.status, by: "владелец", note: "связано с " + labIssueLinkKey()}); labSave(x); box.remove(); labIssueOpen(id); };
  g("labIsCom").onclick = function(){ if(com()){ labSave(x); box.remove(); labIssueOpen(id); } };
  g("labIsOrig").onclick = function(){ box.remove(); labEpisode(x); };
  g("labIsCmp").onclick = function(){ box.remove(); var ev0 = x.record.events || [], other = x.record.build && typeof MK_BUILD_SHA !== "undefined" && x.record.build !== MK_BUILD_SHA;
    labRun(x.record.cfg, x.record.seed, x.scenario, function(){
      // первое расхождение: первое событие записи «до», которого нет «после» в тот же тик (сдвиг начала записи учтён)
      var sh = LABREC.t0 - x.record.t0, cur = function(){ return LABREC.ev; };
      LABV.cmp = {ev: ev0, t0: x.record.t0, label: "запись " + x.id + (other ? " — другая сборка (" + String(x.record.build).slice(0, 10) + "), развитие может отличаться закономерно" : " — та же сборка"), diverge: null};
      var tick0 = function(){ var d = null; ev0.some(function(e){ var ok = cur().some(function(f){ return f.t === e.t + sh && f.k === e.k && f.a === e.a && f.v === e.v; }); if(!ok && e.t + sh <= (LABREC.tick || tick)){ d = e.t + sh; return true; } return false; }); LABV.cmp.diverge = d; };
      LABV.cmpTick = tick0; tick0(); labBar(); }); };
  if(F && g("labIsFix")) g("labIsFix").onclick = function(){ box.remove(); mkToast("исправленный эпизод — сборка " + (F.version || "?") + (MK_BUILD_SHA && F.build && F.build !== MK_BUILD_SHA ? " (страница — другая версия: открыть её сборку)" : "")); labRun(F.cfg || x.record.cfg, F.seed || x.record.seed, x.scenario); };
  box.querySelectorAll("[data-act]").forEach(function(ab){ ab.onclick = function(){ var a = ab.dataset.act, note = com();
    if(a === "later"){ x.comments.push({t: Date.now(), by: "владелец", text: "проверка отложена"}); labSave(x); }
    else if(a === "new"){ labIssueStatus(id, "ожидает проверки владельцем", "владелец: обнаружена новая проблема — " + note); var n = JSON.parse(JSON.stringify(x)); Object.assign(n, {id: "LI-" + Date.now().toString(36)}); n.text = note || "новая проблема после исправления " + x.id; n.status = "новая";
      n.history = [{t: Date.now(), status: "новая", by: "владелец", note: "из проверки " + x.id}]; n.links = [x.id]; n.fix = null; n.analysis = null; LABV.store.issues.push(n); x.links.push(n.id); labSave(n); }
    else labIssueStatus(id, a, note);
    box.remove(); labOpen(true); }; });
}
// эпизод ошибки в этой сборке: та же конфигурация и seed, перемотка к моменту (за 5 с до); другая сборка — сказать (развитие может отличаться)
function labEpisode(x){ var at = x.at.tick != null ? x.at.tick : x.at.from;
  if(x.record.build && typeof MK_BUILD_SHA !== "undefined" && x.record.build !== MK_BUILD_SHA) mkToast("эпизод записан в другой сборке (" + String(x.record.build).slice(0, 10) + ") — здесь развитие может отличаться; полная исходная версия — ссылкой в карточке ошибки");
  labRun(x.record.cfg, x.record.seed, x.scenario, function(){ labSeek(Math.max(LABREC.t0, at - 5*TICK_HZ)); }); }
// страница открыта со ссылкой #LI-… (ссылки версий из карточки ошибки): сразу эпизод этой ошибки
function labHash(){ var h = (location.hash || "").slice(1); if(!/^LI-/.test(h)) return; var x = (LABV.store.issues || []).filter(function(i){ return i.id === h; })[0]; if(x) setTimeout(function(){ labEpisode(x); }, 1500); }
// ---------- экспорт / импорт (передача нейросети: tools/lab/issues.js import <файл>)
function labExport(){
  var txt = JSON.stringify({schema: "simlab-export-v1", exported: Date.now(), map: MAP && MAP.name, build: typeof MK_BUILD_SHA !== "undefined" ? MK_BUILD_SHA : null, issues: LABV.store.issues, history: LABV.store.history});
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:15%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(640px,94vw);color:var(--text);font:400 13px/1.45 var(--ui)";
  box.innerHTML = "<b>Экспорт библиотеки ошибок</b><div class=labF>скопируйте и передайте нейросети (файл → tools/lab/issues.js import)</div><textarea id=labExT rows=8 style='width:100%'></textarea><div class=row><button class=go id=labExC>Копировать</button><button class=sec id=labExX>Закрыть</button></div>";
  document.body.appendChild(box); document.getElementById("labExT").value = txt;
  document.getElementById("labExC").onclick = function(){ try{ navigator.clipboard.writeText(txt).then(function(){ mkToast("скопировано"); }, function(){ mkToast("копирование не разрешено — выделите текст"); }); }catch(e){} };
  document.getElementById("labExX").onclick = function(){ box.remove(); };
}
function labImport(){
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:15%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(640px,94vw);color:var(--text);font:400 13px/1.45 var(--ui)";
  box.innerHTML = "<b>Импорт</b><textarea id=labImT rows=8 style='width:100%' placeholder='вставьте экспорт'></textarea><div class=row><button class=go id=labImOk>Импортировать</button><button class=sec id=labImX>Закрыть</button></div>";
  document.body.appendChild(box);
  document.getElementById("labImX").onclick = function(){ box.remove(); };
  document.getElementById("labImOk").onclick = function(){ try{ var d = JSON.parse(document.getElementById("labImT").value); var n = 0;
    (d.issues || []).forEach(function(x){ if(!LABV.store.issues.some(function(y){ return y.id === x.id; })){ LABV.store.issues.push(x); n++; } }); labSave(); mkToast("импортировано ошибок: " + n); box.remove(); labOpen(true); }
    catch(e){ mkToast("не JSON экспорта: " + e.message); } };
}
if(typeof document !== "undefined") setTimeout(labInit, 0);
