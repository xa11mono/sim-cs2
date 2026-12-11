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
  if(typeof MK === "undefined" || !MK.db) return;
  try{ if(issue) MK.db.collection("lab-issues").doc(issue.id).set(JSON.parse(JSON.stringify(issue))).catch(function(e){ mkToast("ошибка " + issue.id + " не сохранилась в базе страницы: " + (e && e.message || e)); });
    MK.db.collection("lab-state").doc("history").set({items: (LABV.store.history || []).slice(-60), seed: LABV.store.seed || 1, lead: LABV.store.lead == null ? 10 : LABV.store.lead, at: Date.now()}).catch(function(){}); }catch(e){}
}
// (владелец 28.11: «сохранность истории в опубликованной сборке») база страницы — общий источник между устройствами и после очистки браузера:
// ошибки (lab-issues) и история запусков (lab-state/history) сливаются с локальными; решение владельца не теряется (история статусов — объединение)
function labDbSync(){
  if(typeof MK === "undefined" || !MK.db){ if((LABV.dbTry = (LABV.dbTry || 0) + 1) < 40) setTimeout(labDbSync, 500); return; }
  var S = LABV.store, merge = function(x){ var L = S.issues.filter(function(i){ return i.id === x.id; })[0];
    if(!L){ S.issues.push(x); return; }
    (x.history || []).forEach(function(h){ if(!L.history.some(function(y){ return y.t === h.t && y.status === h.status; })) L.history.push(h); });
    (x.links || []).forEach(function(k){ if((L.links = L.links || []).indexOf(k) < 0) L.links.push(k); });
    (x.comments || []).forEach(function(c){ if(!L.comments.some(function(y){ return y.t === c.t; })) L.comments.push(c); });
    L.history.sort(function(a, b){ return a.t - b.t; }); L.status = L.history[L.history.length - 1].status; };
  try{
    MK.db.collection("lab-issues").onSnapshot(function(snap){ snap.docs.forEach(function(d){ var x = d.data(); if(x && x.id) merge(x); });
      try{ localStorage.setItem("simlab-v1", JSON.stringify(S)); }catch(e){} LABV.dbOk = true; if(LABV.ui && LABV.ui.menu.classList.contains("on")) labOpen(true); }, function(){ LABV.dbOk = false; });
    MK.db.collection("lab-state").doc("history").get().then(function(d){ var h = d && d.exists !== false && d.data ? d.data() : null; if(!h || !h.items) return;
      var key = function(x){ return x.at + "|" + x.seed; }, have = {}; (S.history || []).forEach(function(x){ have[key(x)] = 1; });
      S.history = (S.history || []).concat(h.items.filter(function(x){ return !have[key(x)]; })).sort(function(a, b){ return a.at - b.at; }).slice(-60); }).catch(function(){});
  }catch(e){}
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
    "#labBar{position:fixed;left:50%;transform:translateX(-50%);bottom:8px;z-index:55;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);box-shadow:var(--sh-pop);padding:8px 10px;display:none;color:var(--text);font:400 12px/1.3 var(--ui)}#labBar.on{display:block}",
    "#labBar .tb{display:flex;align-items:center;gap:6px}#labBar .tb .sp{flex:1;min-width:0;color:var(--text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#labBar .seg{display:flex;gap:2px;background:var(--panel-3);border-radius:var(--r-sm);padding:2px}",
    "#labBar .seg button{border:0;background:none;height:24px}#labBar .seg button.on{background:var(--panel);color:var(--accent)}#labBar .time{font:500 12px var(--num);color:var(--text)}",
    "#labBar .more{position:absolute;right:0;bottom:calc(100% + 6px);width:320px;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);box-shadow:var(--sh-pop);padding:10px 12px;display:none}#labBar .more.on{display:block;animation:labIn var(--d2) var(--ease)}",
    "#labBar .more h4{margin:8px 0 4px;font:500 12px/1.2 var(--ui);color:var(--text-dim)}#labBar .more h4:first-child{margin-top:0}#labBar .more .g{display:flex;flex-wrap:wrap;gap:4px}#labBar .more label{display:inline-flex;align-items:center;gap:4px;margin-right:8px}",
    
    
    "#labIns{position:fixed;right:16px;bottom:120px;width:340px;max-height:50vh;overflow:auto;z-index:56;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);box-shadow:var(--sh-pop);padding:10px 12px;display:none;color:var(--text);font:400 12px/1.4 var(--ui)}#labIns.on{display:block}",
    "#labIns .ln{border-top:1px solid var(--line);padding:4px 0}#labBar button,#labIns button{height:28px;background:var(--panel-3);color:var(--text);border:1px solid var(--line-2);border-radius:var(--r-sm);padding:0 8px;cursor:pointer;font:500 12px var(--ui);transition:background var(--d2) var(--ease),transform var(--d1) var(--ease)}#labBar button:hover,#labIns button:hover{background:var(--panel-2)}#labBar button:active,#labIns button:active{transform:scale(.96)}",
    "#labBar button.pri{background:var(--accent);color:var(--accent-ink);border:0;font-weight:600}",
    // шкала глав (S-20): обёртка — главы, события, ось; указатель текущего момента и главный эпизод — поверх всех трёх
    "#labBar{width:min(1180px,calc(100vw - 32px))}#labBar .nav2{display:flex;align-items:center;gap:6px;margin-top:8px}#labBar .cph{display:flex;align-items:center;gap:6px;font:600 13px var(--ui);min-width:220px}#labBar .cph i{width:10px;height:10px;border-radius:2px}#labBar .cph small,#labBar .miss{font:400 12px var(--ui);color:var(--text-dim)}",
    "#labBar .miss{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:right}#labBar button.main{color:var(--mark);border-color:var(--mark)}#labBar button.on{color:var(--accent);border-color:var(--accent)}",
    "#labTlw{position:relative;margin-top:8px;padding-top:16px;cursor:pointer;user-select:none}#labCh{position:relative;height:38px}#labCh .ch{position:absolute;top:0;bottom:0;overflow:hidden;border-left:2px solid var(--c);border-radius:0 var(--r-sm) var(--r-sm) 0;transition:filter var(--d2) var(--ease)}",
    "#labCh .ch i{position:absolute;inset:0;background:var(--c);opacity:.3}#labCh .ch.on i{opacity:.5}#labCh .ch:hover{filter:brightness(1.25)}#labCh .ch span{position:relative;display:block;padding:3px 6px;font:600 12px/1.2 var(--ui);color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#labCh .ch small{display:block;font:500 11px var(--num);color:var(--text-dim)}",
    "#labTl{position:relative;height:30px;margin-top:4px;background:var(--panel-2);border-radius:var(--r-sm)}#labTl .m,#labTl0 .m,.tracks .m{position:absolute;top:50%;transform:translate(-50%,-50%);line-height:0}#labTl .m.lo{top:30%}",
    ".ico{width:auto;height:16px;display:inline-block;vertical-align:middle;fill:currentColor}.ico svg{width:14px;height:14px;fill:currentColor}#labTl .m .ico{height:18px}#labBar .gl{font:700 15px/1 var(--ui)}#labTl .dg{color:var(--mark);font-size:12px}#labTl .mk .flag{display:block;width:14px;height:14px;background:var(--mark);-webkit-mask:var(--i-flag) center/contain no-repeat;mask:var(--i-flag) center/contain no-repeat}",
    "#labTlw .ax{position:relative;height:16px;margin-top:2px;font:500 11px var(--num);color:var(--text-mute)}#labTlw .ax span{position:absolute;transform:translateX(-50%)}#labTlw .ax span:first-child{transform:none}#labTlw .ax span:last-child{transform:translateX(-100%)}",
    "#labTlw > .cur{position:absolute;top:10px;bottom:14px;width:3px;margin-left:-1px;background:var(--hud-hi);box-shadow:0 0 0 1px rgba(0,0,0,.6);border-radius:2px;pointer-events:none;z-index:3}",
    "#labTlw .mainep{position:absolute;top:0;bottom:14px;background:rgba(231,200,115,.16);border:1px dashed var(--mark);border-radius:var(--r-sm);pointer-events:none;z-index:0}#labCh,#labTl{z-index:1}#labCh .ch i{opacity:.22}#labTlw .mainep b{position:absolute;top:0;left:50%;transform:translateX(-50%);font:600 11px var(--ui);color:var(--mark);white-space:nowrap}",
    "#labTlw .sel{position:absolute;top:16px;bottom:14px;background:var(--accent-soft);border:1px solid var(--accent);z-index:1;pointer-events:none}#labTl0{position:relative;height:24px;background:var(--panel-3);border-radius:var(--r-sm);margin-top:4px}#labTl0 .dv{position:absolute;top:0;bottom:0;width:2px;background:var(--danger)}#labBar .cmp{margin-top:6px;color:var(--text-dim)}",
    "#labBar .trb{margin-top:8px;background:none;border:0;color:var(--text-dim);padding:0}#labBar .trb:hover{color:var(--text)}#labBar .tracks{max-height:34vh;overflow:auto;margin-top:6px}#labBar .grp{margin-bottom:8px}#labBar .gn{font:600 12px var(--ui);color:var(--text-dim);margin:4px 0}",
    "#labBar .pr{display:flex;align-items:center;gap:8px;height:22px}#labBar .pn{flex:0 0 110px;font:500 12px var(--ui);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#labBar .pt{position:relative;flex:1;height:16px;background:var(--panel-2);border-radius:2px}#labBar .pt i{position:absolute;top:2px;bottom:2px;opacity:.75;border-radius:2px}#labBar .pt .m .ico{height:14px}",
    "#labBar .leg{display:flex;flex-wrap:wrap;gap:10px;margin-top:6px;color:var(--text-dim)}#labBar .leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px}",
    "@media (prefers-reduced-motion:reduce){#labMenu.on,#labBar .more.on{animation:none}.labCat,.labCard,#labBar button,#labMenu button{transition:none}}"
  ].join("\n"); document.head.appendChild(st);
  var labBtn = labEl("button", null, "Лаборатория"); labBtn.setAttribute("id", "btnLab"); labBtn.title = "Scenario Lab: сценарии, запуск, разбор, ошибки";
  labBtn.onclick = function(){ labOpen(!(LABV.ui && LABV.ui.menu.classList.contains("on"))); };
  (document.getElementById("mkSlot") || document.body).appendChild(labBtn);
  var menu = labEl("div"); menu.setAttribute("id", "labMenu"); document.body.appendChild(menu);
  var bar = labEl("div"); bar.setAttribute("id", "labBar"); document.body.appendChild(bar);
  var ins = labEl("div"); ins.setAttribute("id", "labIns"); document.body.appendChild(ins);
  LABV.ui = {btn: labBtn, menu: menu, bar: bar, ins: ins};
  labDbSync();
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
  var sec = cat.indexOf("tac:") === 0 ? "tac" : cat.indexOf("mech:") === 0 ? "mech" : cat.indexOf("nai:") === 0 ? "nai" : "err";
  if(sec === "nai"){
    var bridge = {
      map: function(){ return MAP; },
      card: function(){ return LABV.card; },
      labv: function(){ return LABV; },
      labOpen: labOpen, wkToPage: wkToPage, freshMatch: freshMatch,
      clockPause: clockPause, clockTick: clockTick, roundSetState: roundSetState,
      nadeWorldSet: nadeWorldSet, damageSetAlive: damageSetAlive, damageSetHp: damageSetHp,
      moveSetX: moveSetX, moveSetY: moveSetY,
      nadesTick: nadesTick, nadeSpawnState: typeof nadeSpawnState === "function" ? nadeSpawnState : null, nadeLaunch: nadeLaunch, nadeState: nadeState, nadeThrow: nadeThrow,
      nadeTraceFn: nadeTraceFn, m3: m3, m3Radar: m3Radar,
      m3Floors: typeof m3Floors === "function" ? m3Floors : null,
      d3FloorBelow: typeof d3FloorBelow === "function" ? d3FloorBelow : null,
      soundEv: typeof soundEv === "function" ? soundEv : null,
      showSync: typeof showSync === "function" ? showSync : null,
      d3Toggle: typeof d3Toggle !== "undefined" ? d3Toggle : null,
      d3Frame: typeof d3Frame === "function" ? d3Frame : null,
      d3Draw2D: typeof d3Draw2D === "function" ? d3Draw2D : null,
      mkToast: mkToast,
      snap: function(){
        return {
          tick: tick, bots: bots, nadesInAir: nadesInAir, smokes: smokes, fires: fires, nadeFx: nadeFx,
          view: view, cv: cv,
          NADE: typeof NADE !== "undefined" ? NADE : null,
          SND: typeof SND !== "undefined" ? SND : null,
          D3: typeof D3 !== "undefined" ? D3 : null,
          OBS: typeof OBS !== "undefined" ? OBS : null,
          D3_KZ: typeof D3_KZ !== "undefined" ? D3_KZ : 1,
          NADE_P: typeof NADE_P !== "undefined" ? NADE_P : null
        };
      }
    };
    if(typeof NAI_BENCH !== "undefined" && NAI_BENCH.attach) NAI_BENCH.attach(bridge);
    else if(!document.getElementById("naiBenchScript")){
      var loadBench = function(){
        if(document.getElementById("naiBenchScript")) return;
        var sc = document.createElement("script"); sc.setAttribute("id", "naiBenchScript"); sc.setAttribute("src", "/tools/nades_ai/lab_bench.js");
        sc.onload = function(){ if(typeof NAI_BENCH !== "undefined" && NAI_BENCH.attach) NAI_BENCH.attach(bridge); if(U.menu.classList.contains("on")) labOpen(true); };
        sc.onerror = function(){ mkToast("Не удалось загрузить /tools/nades_ai/lab_bench.js"); };
        document.head.appendChild(sc);
      };
      if(typeof NAI_EXEC !== "undefined") loadBench();
      else if(!document.getElementById("naiExecScript")){
        var ex = document.createElement("script"); ex.setAttribute("id", "naiExecScript"); ex.setAttribute("src", "/tools/nades_ai/lineup_exec.js");
        ex.onload = loadBench;
        ex.onerror = function(){ mkToast("Не удалось загрузить /tools/nades_ai/lineup_exec.js"); };
        document.head.appendChild(ex);
      }
    }
  }
  var item = function(id, title, n, cls){ return "<button class='labCat" + (id === cat ? " on" : "") + (cls ? " " + cls : "") + "' data-cat='" + id + "'><span>" + labEsc(title) + "</span>" + (n != null ? "<i>" + n + "</i>" : "") + "</button>"; };
  var tabs = "<div class=tabs>" + [["tac", "Тактика", (TC[0] || {}).id], ["mech", "Механики", "mech:" + C.groups[0].id], ["nai", "Гранаты · nades.ai", "nai:sample"], ["err", "Ошибки" + (wait.length ? " · " + wait.length : ""), "err:wait"]].map(function(t){
    return "<button class='tab" + (sec === t[0] ? " on" : "") + "' data-cat='" + t[2] + "'>" + labEsc(t[1]) + "</button>"; }).join("") + "</div>";
  var nav = sec === "nai" ? (typeof NAI_BENCH !== "undefined" ? NAI_BENCH.renderNav(cat, map) : "<div class=labEmpty>Загрузка модуля nades.ai…</div>") :
    sec === "tac" ? TC.map(function(g){ return item(g.id, g.title, g.items.length, g.items.length ? "" : "dim"); }).join("") :
    sec === "mech" ? C.groups.map(function(g){ return item("mech:" + g.id, g.title, g.cards.length); }).join("") :
    item("err:wait", "Ждут вашей проверки", wait.length, wait.length ? "wait" : "") + item("err:all", "Все ошибки", issues.length) + item("err:hist", "История запусков", hist.length);
  var card = function(o){ return "<div class='labCard" + (LABV.card === o.id ? " on" : "") + (o.off ? " off" : "") + "' data-card='" + labEsc(o.id) + "'>" + labThumb(o) + "<div class=labInd>" + labInd(o.link || o.id) + "</div><b>" + labEsc(o.title) + "</b><small>" + labEsc(o.sub) + "</small></div>"; };
  var issueRow = function(x){ return "<button class=labCat data-issue='" + x.id + "'><span>" + labEsc(x.text.slice(0, 90)) + "<br><small style='color:var(--text-dim)'>" + labEsc(labIssueWhere(x)) + "</small></span><i>" + labEsc(x.status) + "</i></button>"; };
  var mid;
  if(sec === "nai"){ mid = typeof NAI_BENCH !== "undefined" ? NAI_BENCH.renderMid(cat, map) : "<div class=labEmpty>Загрузка стенда верификации nades.ai…</div>"; }
  else if(sec === "tac"){ var G = TC.filter(function(g){ return g.id === cat; })[0] || {items: []};
    mid = G.items.length ? "<div class=labGrid>" + G.items.map(function(o){ return card({id: o.id, link: o.link, scheme: o.scheme, title: o.title, sub: o.kind + " · событие: " + o.ev}); }).join("") + "</div>" :
      "<div class=labEmpty>На карте " + labEsc(MAP && MAP.name || "") + " нет реализованных розыгрышей этого вида.</div>"; }
  else if(sec === "mech"){ var gid = cat.slice(5), GR = C.groups.filter(function(g){ return g.id === gid; })[0] || {cards: []};
    mid = "<div class=labGrid>" + GR.cards.map(function(id){ var c = labCard(id); if(!c) return ""; var here = !c.maps.length || c.maps.indexOf(map) >= 0, resolved = labMechanicPlan(c);
      return card({id: c.id, title: labTitle(c), sub: !here ? "для другой карты" : resolved.sit ? "событие: " + labSitName(resolved.sit) : "запуск по отметке / инструментом", off: !here || !resolved.sit}); }).join("") + "</div>"; }
  else mid = cat === "err:hist" ? (hist.length ? hist.map(function(h, i){ return "<button class=labCat data-hist='" + i + "'><span>" + labEsc(labWhatName(h.scenario)) + (h.outcome ? " — " + labEsc(h.outcome) : "") + "</span><i>seed " + h.seed + "</i></button>"; }).join("") : "<div class=labEmpty>Запусков пока не было.</div>") :
    ((cat === "err:wait" ? wait : issues).map(issueRow).join("") || "<div class=labEmpty>" + (cat === "err:wait" ? "Исправлений, ждущих вашей проверки, нет." : "Ошибок пока не зарегистрировано: запустите сценарий и нажмите «Отметить ошибку».") + "</div>");
  var sideHtml = sec === "nai" ? (typeof NAI_BENCH !== "undefined" ? NAI_BENCH.renderSide(LABV.card, map) : "<div class=labEmpty>Загрузка…</div>") : labSide();
  U.menu.innerHTML = "<div class=hd><h2>Лаборатория сценариев · " + labEsc(MAP && MAP.name || "") + "</h2>" + tabs + "<button class=sec id=labExp>Экспорт</button><button class=sec id=labImp>Импорт</button><button class='sec x' id=labClose aria-label='Закрыть'>×</button></div>" +
    "<div class='col nav'>" + nav + "</div><div class=col>" + mid + "</div><div class=col id=labSide>" + sideHtml + "</div>";
  U.menu.querySelectorAll("[data-cat]").forEach(function(el){ el.onclick = function(){ LABV.cat = el.dataset.cat; labOpen(true); }; });
  U.menu.querySelectorAll("[data-card]").forEach(function(el){ el.onclick = function(){ LABV.card = el.dataset.card; labOpen(true); }; });
  U.menu.querySelectorAll("[data-issue]").forEach(function(el){ el.onclick = function(){ labIssueOpen(el.dataset.issue); }; });
  U.menu.querySelectorAll("[data-hist]").forEach(function(el){ el.onclick = function(){ var h = hist[+el.dataset.hist]; if(h){ LABV.card = h.scenario; labRun(h.cfg, h.seed, h.scenario); } }; });
  document.getElementById("labExp").onclick = labExport; document.getElementById("labImp").onclick = labImport; document.getElementById("labClose").onclick = function(){ labOpen(false); };
  if(sec === "nai" && typeof NAI_BENCH !== "undefined") NAI_BENCH.bindMenu(U.menu, function(){ labOpen(true); });
  else labSideBind();
}
function labCard(id){ return LAB_CATALOG.cards.filter(function(c){ return c.id === id; })[0] || null; }
function labTitle(c){ return c.title.replace(/\s*\(историческая отметка[^)]*\)/, ""); }
function labSitName(spec){ var p = String(spec || "").replace(/^sit:/, "").split(":"), n = LAB_SIT_NAME[p[0]] || p[0];
  return n + (p[1] ? " (" + ({smoke: "дым", flash: "флешка", he: "HE", molly: "молотов", inc: "зажигательная", "1v1": "1 на 1", "1vN": "1 на N", T1vN: "у T один", CT1vN: "у CT один", T: "T", CT: "CT"}[p[1]] || p[1]) + ")" : ""); }
// название того, что запускалось: розыгрыш / ситуация / карточка механики
function labWhatName(id){ var o = labTacItem(id), c = labCard(id); return o ? o.title : c ? labTitle(c) : id || "свободный запуск"; }
function labIssueWhere(x){ return [x.scenario].concat(x.links || []).filter(function(v, i, A){ return v && A.indexOf(v) === i; }).map(function(k){
  var m = /^(T|CT):(.+)$/.exec(k), T = MAP.tactics || {}; if(m){ var t = ((m[1] === "T" ? T.tTactics : T.ctSetups) || []).filter(function(z){ return z.id === m[2]; })[0]; return t ? t.name : k; }
  return labWhatName(k); }).join(" · ") + " · " + (x.map || ""); }
function labOpts(list, cur, rnd){ return "<option value=''>" + rnd + "</option>" + list.map(function(x){ return "<option value='" + labEsc(x.id) + "'" + (x.id === cur ? " selected" : "") + ">" + labEsc(x.name || x.id) + "</option>"; }).join(""); }
// что зафиксировано и что ищется — одна строка правды для панели и уведомления запуска
function labPlan(){ var o = labTacItem(LABV.card), c = !o && labCard(LABV.card); if(!o && !c) return null;
  return o ? {title: o.title, kind: o.kind, brief: o.brief, sit: o.sit, ev: o.ev, cfg: o.cfg, side: o.side, link: o.link, item: o} :
    Object.assign({title: labTitle(c), kind: c.id, brief: c.f.situation, ev: c.sit ? labSitName(c.sit) : null, card: c}, labMechanicPlan(c)); }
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
  if(LABV.playTo && tick >= LABV.playTo){ LABV.playTo = null; clockPause(true); mkToast("фаза закончилась — пауза"); }
  var R = LABREC, sig = [paused, R.ev.length, LABV.rate, !!R.end, LABV.more, LABV.cmp ? 1 : 0, LABV.tracks ? 1 : 0, LABV.playTo || 0].join();
  var CH = LABV.ch || [], cur = CH.filter(function(c){ return tick >= c.from && tick < c.to; }).pop() || null;
  if(sig !== LABV.barSig || !LABV.ui.bar.querySelector("#labTl") || cur !== LABV.curCh){ LABV.curCh = cur; return labBar(); }
  var t0 = R.t0, t1 = Math.max(R.end ? R.end.tick : R.tick || tick, tick, t0 + 1), c0 = LABV.ui.bar.querySelector("#labTlw > .cur"), tm = LABV.ui.bar.querySelector(".time");
  if(c0) c0.style.left = (100*(tick - t0)/(t1 - t0)).toFixed(3) + "%"; if(tm) tm.textContent = labClock(tick - t0) + " / " + labClock(t1 - t0);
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
// (владелец 28.11, S-20) шкала записи: главы фаз (engine/debug/lab-chapters.js), события иконками игры (NADE_ICON, C4, череп), главный эпизод,
// текущий момент, переходы между фазами, «только фаза», дорожки групп и игроков. Полная перерисовка — при смене состояния (labFrame — только курсор)
var LAB_CH_COL = {buy: "--text-mute", space: "--accent-dim", control: "--accent-dim", ctSetup: "--ct", hold: "--ct", decide: "--mark", fakePrep: "--t", fakeExec: "--t", rotate: "--line-2",
  prep: "--accent-dim", gather: "--accent-dim", util: "--hud-money", exec: "--t", rush: "--t", fight: "--danger", plant: "--bomb", post: "--site", retakePrep: "--ct-hi", retake: "--ct-hi", defuse: "--ct-hi", end: "--text-mute"};
var LAB_CAT_COL = {"закупка": "--text-mute", "позиция": "--line-2", "движение": "--accent-dim", "гранаты / ожидание": "--hud-money", "бой": "--danger", "бомба": "--bomb", "ретейк": "--ct-hi", "сейв": "--ct", "охота / клатч": "--mark", "мёртв": "--panel"};
var LAB_NADE_RU = {smoke: "дым", flash: "флешка", he: "HE", molly: "молотов", inc: "зажигательная"};
function labIco(kind, op, col){ var ic = kind === "C4" ? KF_ICON.C4 : kind === "skull" ? null : NADE_ICON[kind] || KF_ICON[kind];
  if(kind === "skull") return "<span class=ico style='color:" + (col || "var(--danger)") + "'>" + PL_SKULL + "</span>";
  return ic ? "<svg class=ico viewBox='" + ic.vb + "' style='opacity:" + (op == null ? 1 : op) + (col ? ";color:" + col + ";fill:" + col : "") + "'>" + ic.svg + "</svg>" : "•"; }
// событие записи → иконка, подпись наведения (игрок, событие, время, место, причина) или null (не показывается)
function labEvIcon(e, t0){ var who = function(id){ return id ? nick(id) : "?"; }, tm = labClock(e.t - t0), at = e.px != null ? " · " + labZoneName(e.px, e.py) : "", F = LABV.filt, NF = LABV.nf || {};
  var tip = function(s){ return labEsc(s + " · " + tm + at + (e.why ? " · причина: " + e.why : "")); };
  if(e.k === "kill" && F.kill) return {h: labIco("skull", 1, bots.some(function(b){ return b.id === e.v && b.team === "CT"; }) ? "var(--ct)" : "var(--t)"), tip: tip(who(e.a) + " убил " + who(e.v) + (e.x ? " (" + e.x + (e.hs ? ", в голову" : "") + ")" : ""))};
  if(e.k === "throw" && F.throw && NF[e.x] !== 0) return {h: labIco(e.x, 0.55), lo: 1, tip: tip(who(e.a) + " бросил " + (LAB_NADE_RU[e.x] || e.x))};
  if(e.k === "det" && F.det && NF[e.x] !== 0) return {h: labIco(e.x, 1, "var(--text)"), tip: tip((LAB_NADE_RU[e.x] || e.x) + " сработал" + (e.a ? " (бросал " + who(e.a) + ")" : ""))};
  if(e.k === "bomb" && F.bomb){ var A = e.a || "", m = /planting/.test(A) ? ["начало установки", 0.5, "var(--bomb)"] : A === "planted" ? ["бомба установлена", 1, "var(--bomb)"] : A === "defusing" ? ["начало дефуза", 0.5, "var(--ct)"] :
      A === "defused" ? ["бомба обезврежена", 1, "var(--ct)"] : A === "exploded" ? ["взрыв", 1, "var(--danger)"] : A === "dropped" ? ["бомба выпала", 0.6, "var(--mark)"] : null; return m ? {h: labIco("C4", m[1], m[2]), tip: tip(m[0])} : null; }
  if(e.k === "recall" && F.recall) return {h: "<b class=gl style='color:var(--mark)'>↺</b>", tip: tip("перекол T: " + (e.a || "?") + " → " + e.v)};
  if(e.k === "blocked" && F.blocked) return {h: "<b class=gl style='color:var(--mark)'>⊘</b>", tip: tip("перекол не применён (строгий режим): " + e.a + " → " + e.v + (e.x ? " · " + e.x : ""))};
  return null; }
function labBar(){
  var U = LABV.ui, R = LABREC; if(!U || !R) return; U.bar.classList.add("on");
  var ae = document.activeElement; if(ae && U.bar.contains(ae) && ae.tagName === "SELECT") return;   // не сбрасывать открытый список выбора
  var t0 = R.t0, t1 = Math.max(R.end ? R.end.tick : R.tick || tick, tick, t0 + 1), W = function(t){ return (100*(Math.max(t0, Math.min(t1, t)) - t0)/(t1 - t0)).toFixed(3) + "%"; }, Wd = function(a, b){ return (100*Math.max(0, Math.min(t1, b) - Math.max(t0, a))/(t1 - t0)).toFixed(3) + "%"; };
  LABV.barSig = [paused, R.ev.length, LABV.rate, !!R.end, LABV.more, LABV.cmp ? 1 : 0, LABV.tracks ? 1 : 0, LABV.playTo || 0].join();
  var C = labChapters(R), CH = (C && C.chapters || []).filter(function(c){ return c.from != null; }), miss = (C && C.chapters || []).filter(function(c){ return c.from == null; }); LABV.ch = CH;
  var cur = CH.filter(function(c){ return tick >= c.from && tick < c.to; }).pop() || null, ev = LABV.run && LABV.run.eventTick;
  var evCh = ev != null ? CH.filter(function(c){ return ev >= c.from && ev < c.to && /^(exec|rush|retake|post|plant|defuse|fight|fakeExec|util)$/.test(c.key); })[0] : null;
  LABV.main = ev == null ? null : evCh ? {from: evCh.from, to: evCh.to} : {from: Math.max(t0, ev - 3*TICK_HZ), to: Math.min(t1, ev + 7*TICK_HZ)};
  var bots0 = bots.map(function(b){ return "<option value='" + b.id + "'" + (LABV.player === b.id ? " selected" : "") + ">" + labEsc(nick(b.id)) + " (" + b.team + ")</option>"; }).join("");
  var spd = function(id, r, t){ return "<button id=" + id + (LABV.rate === r ? " class=on" : "") + ">" + t + "</button>"; };
  var evs = R.ev.filter(function(e){ return !LABV.player || e.a === LABV.player || e.v === LABV.player; }).map(function(e){ var o = labEvIcon(e, t0); return o ? "<span class='m" + (o.lo ? " lo" : "") + "' data-t='" + e.t + "' style='left:" + W(e.t) + "' title='" + o.tip + "'>" + o.h + "</span>" : ""; }).join("");
  var marks = (typeof MK !== "undefined" && MK.list || []).filter(function(m){ return m.match === R.match && m.tick >= t0 && m.tick <= t1; }).map(function(m){ return "<span class='m mk' data-t='" + m.tick + "' style='left:" + W(m.tick) + "' title='" + labEsc("отметка владельца · " + labClock(m.tick - t0) + (m.text ? " · " + String(m.text).slice(0, 80) : "")) + "'><i class=flag></i></span>"; }).join("");
  var diag = (typeof PROB !== "undefined" && PROB.ev || []).filter(function(p){ return p.tick >= t0 && p.tick <= t1 && LABV.filt.diag !== 0 && (!LABV.player || p.id === LABV.player); }).map(function(p){
    return "<span class='m dg' data-t='" + p.tick + "' style='left:" + W(p.tick) + "' title='" + labEsc("диагностика: " + p.kind + (p.sub ? " (" + p.sub + ")" : "") + " · " + nick(p.id) + " · " + labClock(p.tick - t0) + " · " + p.text + (p.why && p.why.task ? " · задача: " + p.why.task : "")) + "'>⚠</span>"; }).join("");
  var chips = CH.map(function(c, i){
    var frac = (Math.min(t1, c.to) - Math.max(t0, c.from)) / Math.max(1, t1 - t0);
    var lbl = frac >= 0.045 ? "<span>" + labEsc(c.name) + "<small>" + labClock(c.from - t0) + (c.status !== "выполнена" ? " · " + labEsc(c.status) : "") + (c.note ? " · ↺" : "") + "</small></span>" : "";
    return "<div class='ch" + (cur === c ? " on" : "") + "' data-ch='" + i + "' style='left:" + W(c.from) + ";width:" + Wd(c.from, c.to) + ";--c:var(" + (LAB_CH_COL[c.key] || "--line-2") + ")' title='" +
      labEsc(c.name + " · " + labClock(c.from - t0) + " — " + labClock(c.to - t0) + " · " + c.status + (c.note ? " · " + c.note : "")) + "'><i></i>" + lbl + "</div>";
  }).join("");
  var axis = [0, 0.25, 0.5, 0.75, 1].map(function(f){ return "<span style='left:" + (f*100) + "%'>" + labClock((t1 - t0)*f) + "</span>"; }).join("");
  var tracks = LABV.tracks && C ? C.groups.map(function(g){ return "<div class=grp><div class=gn>" + labEsc(g.name) + "</div>" + g.players.map(function(p){ var pe = R.ev.filter(function(e){ return e.a === p.id || e.v === p.id; });
      return "<div class=pr><span class=pn>" + labEsc(nick(p.id)) + "</span><div class=pt>" + p.segs.map(function(sg){ return "<i style='left:" + W(sg[0]) + ";width:" + Wd(sg[0], sg[1]) + ";background:var(" + (LAB_CAT_COL[sg[2]] || "--line-2") + ")' title='" + labEsc(nick(p.id) + " · " + sg[2] + (sg[3] ? " (" + sg[3] + ")" : "") + " · " + labClock(sg[0] - t0) + " — " + labClock(sg[1] - t0)) + "'></i>"; }).join("") +
        pe.map(function(e){ var o = labEvIcon(e, t0); return o ? "<span class=m data-t='" + e.t + "' style='left:" + W(e.t) + "' title='" + o.tip + "'>" + o.h + "</span>" : ""; }).join("") + "</div></div>"; }).join("") + "</div>"; }).join("") +
      "<div class=leg>" + Object.keys(LAB_CAT_COL).filter(function(k){ return k !== "мёртв"; }).map(function(k){ return "<span><i style='background:var(" + LAB_CAT_COL[k] + ")'></i>" + labEsc(k) + "</span>"; }).join("") + "</div>" : "";
  U.bar.innerHTML = "<div class=tb>" +
    "<button id=labP class=pri aria-label='" + (paused ? "играть" : "пауза") + "'>" + (paused ? "▶" : "❚❚") + "</button><button id=labB1 title='тик назад'>◂</button><button id=labF1 title='тик вперёд'>▸</button><button id=labF64 title='вперёд на 2 с'>+2 с</button>" +
    "<div class=seg>" + spd("labR05", 0.5, "×0,5") + spd("labR1", 1, "×1") + spd("labR2", 2, "×2") + spd("labR4", 4, "×4") + "</div><span class=time>" + labClock(tick - t0) + " / " + labClock(t1 - t0) + "</span>" +
    "<span class=sp>" + labEsc((LABV.run ? LABV.run.what || "" : "") + " · seed " + (LABV.run && LABV.run.seed) + (LABV.cfg && LABV.cfg.strict ? " · строгий" : " · свободный")) + "</span>" +
    "<button id=labErr>Отметить ошибку</button><button id=labMenuB>Сценарии</button><button id=labMore aria-expanded='" + !!LABV.more + "'>Ещё</button><button id=labExitB aria-label='выйти из лаборатории'>×</button>" +
    "<div class='more" + (LABV.more ? " on" : "") + "'><h4>Вид</h4><div class=g><button id=lab2d>2D</button><button id=lab3d>3D</button><button id=labPov>От игрока</button><button id=labFree>Свободная камера</button></div>" +
      "<h4>Игрок</h4><select id=labPl style='width:100%;height:28px'><option value=''>все игроки</option>" + bots0 + "</select>" +
      "<h4>События на шкале</h4><div class=g>" + [["kill", "убийства"], ["throw", "броски"], ["det", "срабатывания"], ["bomb", "бомба"], ["recall", "переколы"], ["blocked", "строгий режим"], ["diag", "диагностика"]].map(function(k){ return "<label><input type=checkbox data-f='" + k[0] + "'" + (LABV.filt[k[0]] !== 0 ? " checked" : "") + "> " + k[1] + "</label>"; }).join("") + "</div>" +
      "<h4>Гранаты</h4><div class=g>" + ["smoke", "flash", "he", "molly", "inc"].map(function(k){ return "<label><input type=checkbox data-nf='" + k + "'" + ((LABV.nf || {})[k] !== 0 ? " checked" : "") + "> " + labIco(k, 1, "var(--text)") + " " + LAB_NADE_RU[k] + "</label>"; }).join("") + "</div>" +
      "<h4>Разбор</h4><div class=g><button id=labIn>Инспектор</button><button id=labRep>Отчёт</button><button id=labMarks>Отметки</button><button id=labMark>Отметить момент</button><button id=labFromMk>Сценарий отсюда</button><button id=labStopB>Остановить запись</button></div></div>" +
    "</div><div class=nav2><span class=cph>" + (cur ? "<i style='background:var(" + (LAB_CH_COL[cur.key] || "--line-2") + ")'></i>" + labEsc(cur.name) + " <small>" + labClock(cur.from - t0) + " — " + labClock(cur.to - t0) + "</small>" : "<small>вне фаз</small>") + "</span>" +
    "<button id=labChP>⏮ Пред. фаза</button><button id=labChN>След. фаза ⏭</button>" + (LABV.main ? "<button id=labMain class=main>◎ Главный эпизод</button>" : "") +
    "<button id=labOnly" + (LABV.playTo ? " class=on" : "") + " title='воспроизвести только текущую фазу и остановиться'>▶ Только эта фаза</button>" +
    (miss.length ? "<span class=miss title='запланировано по виду розыгрыша, но не произошло'>" + labEsc(miss.map(function(c){ return c.name + " — " + c.status; }).join(" · ")) + "</span>" : "") + "</div>" +
    (LABV.cmp ? "<div class=cmp>до: " + labEsc(LABV.cmp.label) + (LABV.cmp.diverge != null ? " · первое расхождение — " + labClock(LABV.cmp.diverge - t0) : " · расхождений в событиях нет") + "</div><div id=labTl0>" +
      LABV.cmp.ev.map(function(e){ var tt = e.t - LABV.cmp.t0 + t0, o = tt > t1 ? null : labEvIcon(e, LABV.cmp.t0); return o ? "<span class=m data-t='" + tt + "' style='left:" + W(tt) + "' title='" + o.tip + "'>" + o.h + "</span>" : ""; }).join("") +
      (LABV.cmp.diverge != null ? "<div class=dv style='left:" + W(LABV.cmp.diverge) + "'></div>" : "") + "</div>" : "") +
    "<div class=tlw id=labTlw>" + (LABV.main ? "<div class=mainep style='left:" + W(LABV.main.from) + ";width:" + Wd(LABV.main.from, LABV.main.to) + "'><b>главный эпизод</b></div>" : "") +
      (LABV.sel ? "<div class=sel style='left:" + W(Math.min(LABV.sel.a, LABV.sel.b)) + ";width:" + Wd(Math.min(LABV.sel.a, LABV.sel.b), Math.max(LABV.sel.a, LABV.sel.b)) + "'></div>" : "") +
      "<div id=labCh>" + chips + "</div><div id=labTl>" + evs + marks + diag + "</div><div class=ax>" + axis + "</div><div class=cur style='left:" + W(tick) + "'></div></div>" +
    "<button id=labTr class=trb aria-expanded='" + !!LABV.tracks + "'>" + (LABV.tracks ? "▾" : "▸") + " Дорожки групп и игроков</button>" + (LABV.tracks ? "<div class=tracks>" + tracks + "</div>" : "");
  var g = function(id){ return document.getElementById(id); };
  g("labP").onclick = function(){ clockPause(!paused); if(typeof mkPauseLabel === "function") mkPauseLabel(); labBar(); }; g("labB1").onclick = function(){ labSeek(tick - 1); }; g("labF1").onclick = function(){ labStep(1); }; g("labF64").onclick = function(){ labStep(2*TICK_HZ); };
  [["labR05", 0.5], ["labR1", 1], ["labR2", 2], ["labR4", 4]].forEach(function(r){ g(r[0]).onclick = function(){ LABV.rate = r[1]; labBar(); }; });
  g("lab2d").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(false); }; g("lab3d").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(true); if(typeof D3 !== "undefined"){ if(D3.setCam) D3.setCam("view"); else D3.cam = "view"; D3.cs = null; D3.dirty = true; } };
  g("labPov").onclick = function(){ var pid = LABV.player || OBS.lock || (typeof plSelected !== "undefined" ? plSelected : null); if(!pid) return mkToast("выберите игрока"); LABV.player = pid; if(typeof d3Toggle === "function") d3Toggle(true); if(typeof D3 !== "undefined"){ D3.fpLock = pid; D3.fpYaw = 0; D3.fpPitch = 0; if(D3.setCam) D3.setCam("fp"); else D3.cam = "fp"; D3.cs = null; D3.dirty = true; } };
  g("labFree").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(true); if(typeof D3 !== "undefined"){ D3.fpLock = null; if(D3.setCam) D3.setCam("view"); else D3.cam = "view"; D3.cs = null; D3.dirty = true; } };
  g("labPl").onchange = function(){ LABV.player = this.value; plSelected = LABV.player || null; OBS.lock = LABV.player || null; if(LABV.player) OBS.on = true; if(typeof D3 !== "undefined"){ if(D3.cam === "fp") D3.fpLock = LABV.player || null; D3.autoFp = LABV.player ? {id: LABV.player, t0: tick} : null; D3.cs = null; D3.dirty = true; } if(typeof playersUpdate === "function") playersUpdate(); labBar(); labInspect(); };
  U.bar.querySelectorAll("[data-f]").forEach(function(c){ c.onchange = function(){ LABV.filt[c.dataset.f] = c.checked ? 1 : 0; labBar(); }; });
  U.bar.querySelectorAll("[data-nf]").forEach(function(c){ c.onchange = function(){ (LABV.nf = LABV.nf || {})[c.dataset.nf] = c.checked ? 1 : 0; labBar(); }; });
  g("labIn").onclick = function(){ U.ins.classList.toggle("on"); labInspect(); }; g("labRep").onclick = labReportShow; g("labErr").onclick = function(){ labIssueForm(); };
  g("labMarks").onclick = function(){ var b0 = document.getElementById("btnMarks"); if(b0) b0.click(); };
  g("labMark").onclick = function(){ var b0 = document.getElementById("btnMark"); if(b0) b0.click(); };
  g("labFromMk").onclick = labFromHere; g("labMore").onclick = function(){ LABV.more = !LABV.more; labBar(); };
  g("labMenuB").onclick = function(){ labOpen(true); }; g("labStopB").onclick = labStop; g("labExitB").onclick = labExit;
  g("labTr").onclick = function(){ LABV.tracks = !LABV.tracks; labBar(); };
  var ci = CH.indexOf(cur); g("labChP").onclick = function(){ var c = cur && tick - cur.from > TICK_HZ ? cur : CH[Math.max(0, ci - 1)] || CH[0]; if(c) labSeek(c.from); };
  g("labChN").onclick = function(){ var c = CH.filter(function(x){ return x.from > tick; })[0]; if(c) labSeek(c.from); };
  if(g("labMain")) g("labMain").onclick = function(){ LABV.playTo = null; labSeek(LABV.main.from); };
  g("labOnly").onclick = function(){ if(LABV.playTo){ LABV.playTo = null; return labBar(); } var c = cur || CH[0]; if(!c) return; LABV.playTo = c.to; if(tick >= c.to - 1 || tick < c.from) labSeek(c.from); clockPause(false); labBar(); };
  U.bar.querySelectorAll("[data-ch]").forEach(function(el){ el.onclick = function(ev){ ev.stopPropagation(); labSeek(CH[+el.dataset.ch].from); }; });
  var tl = g("labTlw"), tAt = function(ev){ var r = tl.getBoundingClientRect(); return Math.round(t0 + (t1 - t0)*Math.max(0, Math.min(1, (ev.clientX - r.left)/r.width))); };
  tl.onmousedown = function(ev){ if(ev.shiftKey){ LABV.drag = tAt(ev); LABV.sel = {a: LABV.drag, b: LABV.drag}; } };
  tl.onmousemove = function(ev){ if(LABV.drag != null){ LABV.sel.b = tAt(ev); labBar(); } };
  tl.onmouseup = function(ev){ if(LABV.drag != null){ LABV.drag = null; labBar(); return; } var el = ev.target.closest && ev.target.closest("[data-t]"); labSeek(el ? +el.dataset.t : tAt(ev)); };
  U.bar.querySelectorAll(".tracks [data-t]").forEach(function(el){ el.onclick = function(){ labSeek(+el.dataset.t); }; });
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
  var T = teamTac && teamTac[b.team], know = b.know || {}, L = typeof dlogOf === "function" ? dlogOf(b, "*") : [];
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
    (L.length ? L.slice(-24).reverse().map(function(e){
      var dt = e[3], extra = "";
      if(dt && typeof dt === "object"){
        var parts = [];
        if(dt.chose) parts.push("выбор: " + dt.chose);
        if(dt.area) parts.push(dt.area);
        if(dt.line) parts.push(dt.line);
        extra = parts.length ? " (" + parts.join(" · ") + ")" : "";
      }
      return "<div class=ln>" + Math.round((e[0] - (LABREC ? LABREC.t0 : 0))/TICK_HZ) + " с · <b>" + labEsc(e[1] || "") + "</b> · " + labEsc((e[2] || "") + extra) + "</div>";
    }).join("") : "<div class=ln>пусто</div>");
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
  var fb = labEl("button", "sec", "Сохранить файлом"); fb.onclick = function(){ mkSaveFile("simlab-" + String(MAP && MAP.name || "").toLowerCase() + "-" + new Date().toISOString().slice(0, 10) + ".json", txt).then(function(ok){ mkToast(ok ? "файл сохранён" : "файл не сохранён"); }); };
  document.getElementById("labExC").parentNode.insertBefore(fb, document.getElementById("labExX"));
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
