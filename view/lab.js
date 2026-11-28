// [хозяева: labInit, labOpen, labRun, labFrame, labSeek, labStep, labIssueAdd, labIssueStatus, labExport, labImport, labStateFp, labReportShow, labRegion, labFromHere, labEpisode, labHash] (28.11, Scenario Lab)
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
  player: "", sel: null, drag: null, store: null, inspect: "", knowView: false, thumbs: null};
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
    "#labMenu{position:fixed;inset:48px 16px 16px 16px;z-index:60;background:var(--panel);color:var(--t);border:1px solid var(--line-2);border-radius:var(--r-lg);box-shadow:var(--sh-pop);display:none;grid-template-columns:220px minmax(0,1fr) 380px;overflow:hidden}",
    "#labMenu.on{display:grid}#labMenu h3{margin:0 0 8px;font:600 15px/1.2 var(--cond,inherit)}#labMenu .col{overflow:auto;padding:12px;border-right:1px solid var(--line)}",
    ".labCat{display:block;width:100%;text-align:left;padding:7px 9px;margin:2px 0;border-radius:var(--r-sm);background:none;border:0;color:var(--t);cursor:pointer}.labCat.on,.labCat:hover{background:var(--panel-2)}",
    ".labGrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px}.labCard{position:relative;background:var(--panel-2);border:1px solid var(--line);border-radius:var(--r);padding:0 0 8px;cursor:pointer;overflow:hidden}",
    ".labCard.on{outline:2px solid var(--accent)}.labCard img,.labCard .ph{display:block;width:100%;height:96px;object-fit:cover;background:var(--panel-3)}.labCard b{display:block;padding:6px 8px 2px;font-size:13px}.labCard small{display:block;padding:0 8px;color:var(--text-dim)}",
    ".labInd{position:absolute;top:6px;right:6px;display:flex;gap:4px}.labInd i{font-style:normal;min-width:18px;height:18px;border-radius:9px;font:700 11px/18px sans-serif;text-align:center;color:#fff}",
    ".labInd .red{background:#d33}.labInd .warn{background:#e8a317;color:#111}.labInd .ok{background:#2a9d4b}",
    "#labMenu label{display:block;margin:6px 0 2px;color:var(--text-dim);font-size:12px}#labMenu select,#labMenu input,#labMenu textarea{width:100%;font-size:14px;background:var(--panel-3);color:var(--t);border:1px solid var(--line);border-radius:var(--r-sm);padding:5px}",
    "#labMenu .row{display:flex;gap:6px;align-items:center;margin:6px 0}#labMenu .row>*{flex:1}#labMenu button.go{background:var(--accent);color:var(--accent-ink);border:0;border-radius:var(--r-sm);padding:8px 10px;font-weight:700;cursor:pointer}",
    "#labMenu button.sec{background:var(--panel-3);color:var(--t);border:1px solid var(--line);border-radius:var(--r-sm);padding:6px 8px;cursor:pointer}.labF{font-size:13px;margin:4px 0}.labF em{color:var(--text-dim);font-style:normal;display:block;font-size:11px}",
    "#labBar{position:fixed;left:16px;right:16px;bottom:8px;z-index:55;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:6px 10px;display:none;color:var(--t);font-size:12px}#labBar.on{display:block}",
    "#labTl{position:relative;height:34px;background:var(--panel-2);border-radius:var(--r-sm);cursor:pointer;margin-top:4px;user-select:none}#labTl .m{position:absolute;top:2px;transform:translateX(-50%);font-size:13px;line-height:14px}",
    "#labTl .cur{position:absolute;top:0;bottom:0;width:2px;background:var(--accent)}#labTl .sel{position:absolute;top:0;bottom:0;background:rgba(233,163,23,.25);border:1px solid #e8a317}",
    "#labIns{position:fixed;right:16px;top:56px;width:340px;max-height:60vh;overflow:auto;z-index:56;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:8px 10px;display:none;color:var(--t);font-size:12px}#labIns.on{display:block}",
    "#labIns .ln{border-top:1px solid var(--line);padding:3px 0}#labBar button,#labIns button{background:var(--panel-3);color:var(--t);border:1px solid var(--line);border-radius:var(--r-sm);padding:3px 7px;cursor:pointer;margin-right:3px}"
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
function labIssuesOf(cardId){ return (LABV.store.issues || []).filter(function(x){ return x.scenario === cardId && x.status !== "архив"; }); }
function labInd(cardId){
  var L = labIssuesOf(cardId), open = L.filter(function(x){ return ["принято владельцем", "отклонено владельцем", "ожидает проверки владельцем"].indexOf(x.status) < 0; }).length,
    wait = L.filter(function(x){ return x.status === "ожидает проверки владельцем"; }).length, okN = L.filter(function(x){ return x.status === "принято владельцем"; }).length,
    again = L.filter(function(x){ return x.status === "повторное возникновение"; }).length;
  return (open ? "<i class=red title='открытые ошибки" + (again ? ", повторно возникших " + again : "") + "'>" + open + "</i>" : "") + (wait ? "<i class=warn title='исправление ждёт проверки владельцем'>!</i>" : "") +
    (okN && !open && !wait ? "<i class=ok title='зарегистрированные исправления приняты (не значит, что сценарий доказан целиком)'>✓</i>" : "");
}
// картинка карточки — схема района карты, нарисованная из набора карты (навмеш, сайты, спавны; не кадр игры): район — по тексту карточки, иначе по категории
function labRegion(c){ var t = (c.title + " " + c.f.situation + " " + c.f.roles).toLowerCase();
  if(/закуп|эконом|спавн|заморозк|freeze/.test(t)) return c.category === "09" ? "ctspawn" : "tspawn";
  if(/\bb\b|b site|b apartment|апартамент|b-сайт|на b\b/.test(t)) return "B";
  if(/\ba\b|a site|ramp|palace|tetris|на a\b/.test(t)) return "A";
  if(/мид|mid|connector|window|коннектор/.test(t)) return "mid";
  return {"09": "ctspawn", "14": "tspawn", "10": "A", "11": "B", "12": "A", "13": "A"}[c.category] || "mid"; }
function labThumb(card){ var k = labRegion(card), m = (MAP && MAP.name || "").toLowerCase(), T = LABV.thumbs || (LABV.thumbs = {});
  if(!T[m + k]) T[m + k] = labThumbDraw(k);
  return T[m + k] ? "<img alt='' src='" + T[m + k] + "'>" : "<div class=ph></div>"; }
// схема 320×180: проходимые области навмеша (выше этаж — светлее), сайты A / B, спавны T / CT, кольцо района; цвета — токены DESIGN.md
function labThumbDraw(k){
  var A = MAP && MAP.navmesh && MAP.navmesh.areas; if(!A || typeof SITES === "undefined") return null;
  var P = {A: SITES.A, B: SITES.B, mid: typeof GEO !== "undefined" && GEO.ctMid || {x: (SITES.A.x + SITES.B.x)/2, y: (SITES.A.y + SITES.B.y)/2}, tspawn: T_SPAWN, ctspawn: CT_SPAWN}, c = P[k];
  if(!c) return null;
  var W = 320, H = 180, sc = W / 1100, cv = document.createElement("canvas"); cv.width = W*2; cv.height = H*2; var g = cv.getContext("2d"); g.scale(2, 2);
  var X = function(x){ return W/2 + (x - c.x)*sc; }, Y = function(y){ return H/2 + (y - c.y)*sc; };
  var poly = function(pts){ g.beginPath(); pts.forEach(function(p, i){ g[i ? "lineTo" : "moveTo"](X(p.x), Y(p.y)); }); g.closePath(); };
  g.fillStyle = "#0c0f0b"; g.fillRect(0, 0, W, H);
  var zs = A.map(function(a){ return a.z; }).sort(function(p, q){ return p - q; }), z0 = zs[Math.floor(zs.length*0.05)], z1 = zs[Math.floor(zs.length*0.95)] || z0 + 1;
  A.slice().sort(function(p, q){ return p.z - q.z; }).forEach(function(a){
    var t = Math.max(0, Math.min(1, (a.z - z0) / (z1 - z0 || 1))), v = Math.round(38 + t*34);
    g.fillStyle = "rgb(" + v + "," + Math.round(v*1.12) + "," + Math.round(v*0.9) + ")"; poly(a.points); g.fill(); });
  ["A", "B"].forEach(function(s){ var S = SITES[s]; if(!S) return; if(S.poly){ g.fillStyle = "rgba(179,205,99," + (k === s ? 0.38 : 0.2) + ")"; poly(S.poly); g.fill(); }
    g.fillStyle = "#b3cd63"; g.font = "700 18px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(s, X(S.x), Y(S.y)); });
  [[T_SPAWN, "#d9a24a", "T"], [CT_SPAWN, "#5a9bd9", "CT"]].forEach(function(r){ if(!r[0]) return; g.fillStyle = r[1]; g.beginPath(); g.arc(X(r[0].x), Y(r[0].y), 7, 0, 7); g.fill();
    g.fillStyle = "#0c0f0b"; g.font = "700 8px sans-serif"; g.fillText(r[2], X(r[0].x), Y(r[0].y) + 0.5); });
  g.strokeStyle = "#e7c873"; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.arc(W/2, H/2, 34, 0, 7); g.stroke();
  try { return cv.toDataURL("image/png"); } catch(e){ return null; } }
function labOpen(on){
  var U = LABV.ui; if(!U) return; U.menu.classList.toggle("on", !!on); if(!on) return;
  var C = LAB_CATALOG, cat = LABV.cat || C.categories[0].id, map = (MAP && MAP.name || "").toLowerCase();
  var cards = C.cards.filter(function(c){ return c.category === cat; });
  var wait = (LABV.store.issues || []).filter(function(x){ return x.status === "ожидает проверки владельцем"; });
  var left = "<h3>Scenario Lab · " + labEsc(MAP && MAP.name || "") + "</h3>" + C.categories.map(function(k){ var n = k.cards.reduce(function(s, id){ return s + labIssuesOf(id).length; }, 0);
      return "<button class='labCat" + (k.id === cat ? " on" : "") + "' data-cat='" + k.id + "'>" + k.id + ". " + labEsc(k.title.replace(/^(Категория\s*)?\d+\.?\s*(—\s*)?/, "")) + (n ? " · " + n : "") + "</button>"; }).join("") +
    "<h3 style='margin-top:12px'>Проверка владельцем" + (wait.length ? " · " + wait.length : "") + "</h3>" + (wait.length ? wait.map(function(x){ return "<button class=labCat data-issue='" + x.id + "'>! " + labEsc(x.scenario) + " — " + labEsc(x.text.slice(0, 50)) + "</button>"; }).join("") : "<div class=labF>нет исправлений, ждущих проверки</div>") +
    "<h3 style='margin-top:12px'>История</h3>" + ((LABV.store.history || []).slice(-8).reverse().map(function(h, i){ return "<button class=labCat data-hist='" + i + "'>" + labEsc(h.scenario || "свободный") + " · seed " + h.seed + (h.cfg && h.cfg.tTac ? " · " + labEsc(h.cfg.tTac) : "") + (h.outcome ? " · " + labEsc(h.outcome) : "") + "</button>"; }).join("") || "<div class=labF>пусто</div>") +
    "<div class=row><button class=sec id=labExp>Экспорт</button><button class=sec id=labImp>Импорт</button></div><div class=labF><em>отметки — кнопка «Отметки» на панели; любую отметку можно открыть и зарегистрировать как ошибку</em></div>";
  var mid = "<div class=labGrid>" + cards.map(function(c){ var here = !c.maps.length || c.maps.indexOf(map) >= 0;
      return "<div class='labCard" + (LABV.card === c.id ? " on" : "") + "' data-card='" + c.id + "' style='" + (here ? "" : "opacity:.45") + "'>" + labThumb(c) + "<div class=labInd>" + labInd(c.id) + "</div><b>" + labEsc(c.id + " " + c.title) + "</b><small>" +
        labEsc(c.state + " · " + c.evidence + (c.autoGate.indexOf("нет") === 0 ? " · авто-вердикт выкл." : "") + (here ? "" : " · другая карта")) + "</small></div>"; }).join("") + "</div>";
  U.menu.innerHTML = "<div class=col>" + left + "</div><div class=col>" + mid + "</div><div class=col id=labSide>" + labSide() + "</div>";
  U.menu.querySelectorAll("[data-cat]").forEach(function(el){ el.onclick = function(){ LABV.cat = el.dataset.cat; labOpen(true); }; });
  U.menu.querySelectorAll("[data-card]").forEach(function(el){ el.onclick = function(){ LABV.card = el.dataset.card; labOpen(true); }; });
  U.menu.querySelectorAll("[data-issue]").forEach(function(el){ el.onclick = function(){ labIssueOpen(el.dataset.issue); }; });
  U.menu.querySelectorAll("[data-hist]").forEach(function(el){ el.onclick = function(){ var h = (LABV.store.history || []).slice(-8).reverse()[+el.dataset.hist]; if(h){ LABV.card = h.scenario; labRun(h.cfg, h.seed, h.scenario); } }; });
  var ex = document.getElementById("labExp"); if(ex) ex.onclick = labExport; var im = document.getElementById("labImp"); if(im) im.onclick = labImport;
  labSideBind();
}
function labCard(id){ return LAB_CATALOG.cards.filter(function(c){ return c.id === id; })[0] || null; }
function labOpts(list, cur, rnd){ return "<option value=''>" + rnd + "</option>" + list.map(function(x){ return "<option value='" + labEsc(x.id) + "'" + (x.id === cur ? " selected" : "") + ">" + labEsc(x.id + (x.name ? " — " + x.name : "")) + "</option>"; }).join(""); }
function labSide(){
  var c = labCard(LABV.card); if(!c) return "<div class=labF>Выберите сценарий. Карточка — смысл проверки (ситуация, варианты про, ошибка A, правильное B); условия и seed — ниже.</div>";
  var cfg = LABV.cfg || {}, T = MAP.tactics || {}, f = c.f, L = labIssuesOf(c.id);
  var F = function(k, n){ return f[k] ? "<div class=labF><em>" + n + "</em>" + labEsc(f[k]) + "</div>" : ""; };
  return "<h3>" + labEsc(c.id + " — " + c.title) + "</h3>" + F("situation", "Ситуация") + F("roles", "Места и роли") + F("start", "Старт") + F("knowledge", "Знание") + F("trigger", "Триггер") +
    F("variants", "Допустимые варианты") + F("errorA", "Ошибка (A)") + F("correctB", "Правильно (B)") + F("visual", "Что смотреть") +
    "<div class=labF><em>Механики</em>" + labEsc(c.mechanics.join(", ")) + (c.files.length ? " · " + labEsc(c.files.join(", ")) : "") + "</div><div class=labF><em>Авто-вердикт</em>" + labEsc(c.autoGate) + "</div>" +
    "<h3 style='margin-top:10px'>Условия</h3><label>Тактика T</label><select id=labTac>" + labOpts(T.tTactics || [], cfg.tTac, "случайно (по seed)") + "</select>" +
    "<label>Расстановка CT</label><select id=labCt>" + labOpts(T.ctSetups || [], cfg.ctSetup, "случайно (по seed)") + "</select>" +
    "<div class=row><label style='margin:0'><input type=checkbox id=labStrict style='width:auto'" + (cfg.strict ? " checked" : "") + "> Строгий режим тактики</label></div>" +
    "<div class=row><div><label>Раунд</label><input id=labRound type=number min=1 max=24 value='" + (cfg.round || 1) + "'></div><div><label>Старт</label><select id=labStart>" +
      LAB_START.map(function(o){ var cur = cfg.start || c.startDefault || "buy"; return "<option value=" + o[0] + (cur === o[0] ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select></div></div>" +
    (c.scenes.length ? "<div class=labF><em>автоматические сцены реестра (тот же смысл, снимок + проверка)</em>" + labEsc(c.scenes.join(", ")) + " — node tools/rebuild/scene_run.js &lt;id&gt; …</div>" : "") +
    "<label>Seed</label><div class=row><input id=labSeed value='" + (LABV.store.seed || 1) + "'><button class=sec id=labSeedNew title='новый случайный seed'>⟳</button><button class=sec id=labSeedCopy>копир.</button></div>" +
    "<div class=row><button class=go id=labGo>Запустить</button><button class=sec id=labAgain title='тот же seed'>Повтор</button><button class=sec id=labVar title='новый seed, те же закреплённые условия'>Вариация</button></div>" +
    (L.length ? "<h3 style='margin-top:10px'>Ошибки сценария</h3>" + L.map(function(x){ return "<button class=labCat data-issue2='" + x.id + "'>[" + labEsc(x.status) + "] " + labEsc(x.text.slice(0, 70)) + "</button>"; }).join("") : "");
}
function labSideBind(){
  var g = function(id){ return document.getElementById(id); }; if(!g("labGo")) return;
  var cfg = function(){ return {tTac: g("labTac").value || null, ctSetup: g("labCt").value || null, strict: g("labStrict").checked, round: Math.max(1, +g("labRound").value || 1), start: g("labStart").value}; };
  g("labSeedNew").onclick = function(){ g("labSeed").value = 1 + Math.floor(Math.random()*999999); };
  g("labSeedCopy").onclick = function(){ try{ navigator.clipboard.writeText(g("labSeed").value).then(function(){ mkToast("seed скопирован"); }, function(){}); }catch(e){} };
  g("labGo").onclick = function(){ labRun(cfg(), +g("labSeed").value || 1, LABV.card); };
  g("labAgain").onclick = function(){ labRun(LABV.cfg || cfg(), LABV.run ? LABV.run.seed : +g("labSeed").value, LABV.card); };
  g("labVar").onclick = function(){ var s = 1 + Math.floor(Math.random()*999999); g("labSeed").value = s; labRun(cfg(), s, LABV.card); };
  document.querySelectorAll("[data-issue2]").forEach(function(el){ el.onclick = function(){ labIssueOpen(el.dataset.issue2); }; });
}
// ---------- запуск: случайные (не закреплённые) условия выбирает игра сама по seed — те же хозяева выбора, что в матче
function labRun(cfg, seed, scenario, then){
  LABV.cmp = null; LABV.cmpTick = null; LABV.cfg = cfg; LABV.store.seed = seed; labOpen(false);
  wkToPage(function(){
    LABV.on = true; labSet({tTac: cfg.tTac, ctSetup: cfg.ctSetup, strict: cfg.strict});
    freshMatch(seed); clockPause(true);
    var meta = {scenario: scenario || null, seed: seed, cfg: cfg, map: MAP && MAP.name, build: typeof MK_BUILD_SHA !== "undefined" ? MK_BUILD_SHA : null, dmath: typeof MK_DMATH_SHA !== "undefined" ? MK_DMATH_SHA : null, started: Date.now()};
    var phaseOk = function(){ return labStartReached(cfg.start); };   // одно определение со CLI (engine/debug/lab-rec.js)
    var target = cfg.round || 1, rec = false, prog = document.getElementById("mkProg");
    (function ff(){ var t0 = performance.now();
      while(performance.now() - t0 < 60){
        if(!rec && roundNum >= target){ labRecStart(meta); rec = true; }
        if(rec && (roundNum > target || phaseOk())) break;
        stepTick(); if(rec) labRecTick(); }
      if(!(rec && (roundNum > target || phaseOk()))){ if(prog){ prog.style.display = "block"; prog.textContent = "Лаборатория: готовлю раунд " + target + "…"; } setTimeout(ff, 0); return; }
      if(prog) prog.style.display = "none";
      var noCond = !phaseOk();   // раунд кончился, а условие старта не возникло (нет планта, клатча…) — это исход «условие не возникло», не успех
      LABV.run = {seed: seed, scenario: scenario, cfg: cfg, round: target, startTick: LABREC.t0, viewFrom: tick};
      (LABV.store.history = LABV.store.history || []).push({scenario: scenario, seed: seed, cfg: cfg, at: Date.now(), build: meta.build}); if(LABV.store.history.length > 60) LABV.store.history.shift(); labSave();
      if(noCond){ LABV.store.history[LABV.store.history.length - 1].outcome = "условие проверки не возникло"; labSave(); mkToast("условие старта («" + (cfg.start || "") + "») в этом раунде не возникло — исход «условие проверки не возникло»; другой seed — «Вариация»"); }
      mkCheckpoint(); clockPause(!!noCond); labBar(); if(then) then(); })();
  }, "лаборатория");
}
// после тиков кадра (view/app.js): конец сценария — раунд закончился (естественный конец); запись остаётся доступной до нового запуска
function labFrame(){
  if(!LABV.on || !LABV.run || !LABREC) return;
  if(LABV.cmp && LABV.cmpTick && tick % 32 === 0) LABV.cmpTick();   // расхождение «до / после» уточняется по мере игры
  if(LABREC.on && roundNum > LABV.run.round){ labRecStop("natural"); clockPause(true); mkToast("Лаборатория: раунд закончился — запись сохранена; перемотка, таймлайн и регистрация ошибки доступны"); }
  labBar();
}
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
  U.bar.innerHTML = "<div>" +
    "<button id=labP>" + (paused ? "▶" : "❚❚") + "</button><button id=labB1 title='тик назад (пересчёт от снимка)'>◂1</button><button id=labF1 title='тик вперёд'>1▸</button><button id=labF64>+2с</button>" +
    "<button id=labR05>×0,5</button><button id=labR1>×1</button><button id=labR2>×2</button><button id=labR4>×4</button> · " +
    "<button id=lab2d>2D</button><button id=lab3d>3D</button><button id=labPov>POV</button><button id=labFree>своб. камера</button> · " +
    "<select id=labPl style='width:auto'><option value=''>все игроки</option>" + bots0 + "</select> " +
    Object.keys(LAB_EV).map(function(k){ return "<label style='display:inline'><input type=checkbox data-f='" + k + "'" + (LABV.filt[k] ? " checked" : "") + "> " + LAB_EV[k][0] + "</label>"; }).join(" ") +
    " · <button id=labIn>Инспектор</button><button id=labRep>Отчёт</button><button id=labErr>Ошибка…</button><button id=labMarks title='существующий список отметок'>Отметки</button><button id=labMark title='существующая «Отметить момент»'>Отметить</button><button id=labFromMk title='текущий момент (например, открытая отметка) — начало сценария лаборатории'>Сценарий отсюда</button><button id=labMenuB>Меню</button><button id=labStopB>Стоп</button><button id=labExitB>Выход</button>" +
    " <span style='color:var(--text-dim)'>" + labEsc((LABV.run && LABV.run.scenario || "") + " · seed " + (LABV.run && LABV.run.seed) + " · тик " + tick + (R.end ? " · конец: " + R.end.reason : "") + (LABV.cfg && LABV.cfg.strict ? " · строгий" : "")) + "</span></div>" +
    (LABV.cmp ? "<div style='margin-top:4px;color:var(--text-dim)'>до: " + labEsc(LABV.cmp.label) + (LABV.cmp.diverge != null ? " · первое расхождение — " + Math.round((LABV.cmp.diverge - t0)/TICK_HZ) + " с" : " · расхождений в событиях нет") + "</div><div id=labTl0 style='position:relative;height:22px;background:var(--panel-3);border-radius:var(--r-sm)'>" +
      LABV.cmp.ev.filter(function(e){ return LABV.filt[e.k] && (!LABV.player || e.a === LABV.player || e.v === LABV.player); }).map(function(e){ var tt = e.t - LABV.cmp.t0 + t0; return tt > t1 ? "" : "<span class=m data-t='" + tt + "' style='position:absolute;top:2px;transform:translateX(-50%);left:" + W(tt) + "' title='" + labEsc(labEvText(e)) + "'>" + LAB_EV[e.k][0] + "</span>"; }).join("") +
      (LABV.cmp.diverge != null ? "<div style='position:absolute;top:0;bottom:0;width:2px;background:#d33;left:" + W(LABV.cmp.diverge) + "'></div>" : "") + "</div>после (эта страница):" : "") +
    "<div id=labTl>" + sel + ev.map(function(e){ return "<span class=m data-t='" + e.t + "' style='left:" + W(e.t) + "' title='" + labEsc(labEvText(e)) + "'>" + LAB_EV[e.k][0] + "</span>"; }).join("") + "<div class=cur style='left:" + W(tick) + "'></div></div>";
  var g = function(id){ return document.getElementById(id); };
  g("labP").onclick = function(){ clockPause(!paused); labBar(); }; g("labB1").onclick = function(){ labSeek(tick - 1); }; g("labF1").onclick = function(){ labStep(1); }; g("labF64").onclick = function(){ labStep(2*TICK_HZ); };
  [["labR05", 0.5], ["labR1", 1], ["labR2", 2], ["labR4", 4]].forEach(function(r){ g(r[0]).onclick = function(){ LABV.rate = r[1]; }; });
  g("lab2d").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(false); }; g("lab3d").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(true); D3.cam = "view"; };
  g("labPov").onclick = function(){ if(!LABV.player) return mkToast("выберите игрока"); if(typeof d3Toggle === "function") d3Toggle(true); D3.cam = "fp"; D3.fpLock = LABV.player; };
  g("labFree").onclick = function(){ if(typeof d3Toggle === "function") d3Toggle(true); D3.cam = "view"; D3.fpLock = null; };
  g("labPl").onchange = function(){ LABV.player = this.value; if(LABV.player){ OBS.lock = LABV.player; } labBar(); labInspect(); };
  U.bar.querySelectorAll("[data-f]").forEach(function(c){ c.onchange = function(){ LABV.filt[c.dataset.f] = c.checked ? 1 : 0; labBar(); }; });
  g("labIn").onclick = function(){ U.ins.classList.toggle("on"); labInspect(); }; g("labRep").onclick = labReportShow; g("labErr").onclick = function(){ labIssueForm(); };
  g("labMarks").onclick = function(){ var b0 = document.getElementById("btnMarks"); if(b0) b0.click(); };
  g("labMark").onclick = function(){ var b0 = document.getElementById("btnMark"); if(b0) b0.click(); };
  g("labFromMk").onclick = labFromHere;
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
function labIssueForm(){
  if(!LABV.run || !LABREC) return mkToast("сначала запустите сценарий");
  var sel = LABV.sel && LABV.sel.a !== LABV.sel.b ? LABV.sel : null;
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:20%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(560px,92vw);color:var(--t)";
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
    state: {tick: tick, fp: labStateFp()}, status: "новая", history: [{t: now, status: "новая", by: "владелец", note: "зарегистрировано в лаборатории"}], comments: [], links: []};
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
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:10%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(640px,94vw);max-height:80vh;overflow:auto;color:var(--t)";
  var F = x.fix || null, A = x.analysis || null;
  box.innerHTML = "<b>" + labEsc(x.id) + " · " + labEsc(x.scenario || "свободный") + " · " + labEsc(x.status) + "</b><div class=labF><em>описание владельца (не меняется)</em>" + labEsc(x.text) + "</div>" +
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
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:15%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(640px,94vw);color:var(--t)";
  box.innerHTML = "<b>Экспорт библиотеки ошибок</b><div class=labF>скопируйте и передайте нейросети (файл → tools/lab/issues.js import)</div><textarea id=labExT rows=8 style='width:100%'></textarea><div class=row><button class=go id=labExC>Копировать</button><button class=sec id=labExX>Закрыть</button></div>";
  document.body.appendChild(box); document.getElementById("labExT").value = txt;
  document.getElementById("labExC").onclick = function(){ try{ navigator.clipboard.writeText(txt).then(function(){ mkToast("скопировано"); }, function(){ mkToast("копирование не разрешено — выделите текст"); }); }catch(e){} };
  document.getElementById("labExX").onclick = function(){ box.remove(); };
}
function labImport(){
  var box = labEl("div"); box.style.cssText = "position:fixed;left:50%;top:15%;transform:translateX(-50%);z-index:70;background:var(--panel);border:1px solid var(--line-2);border-radius:var(--r);padding:12px;width:min(640px,94vw);color:var(--t)";
  box.innerHTML = "<b>Импорт</b><textarea id=labImT rows=8 style='width:100%' placeholder='вставьте экспорт'></textarea><div class=row><button class=go id=labImOk>Импортировать</button><button class=sec id=labImX>Закрыть</button></div>";
  document.body.appendChild(box);
  document.getElementById("labImX").onclick = function(){ box.remove(); };
  document.getElementById("labImOk").onclick = function(){ try{ var d = JSON.parse(document.getElementById("labImT").value); var n = 0;
    (d.issues || []).forEach(function(x){ if(!LABV.store.issues.some(function(y){ return y.id === x.id; })){ LABV.store.issues.push(x); n++; } }); labSave(); mkToast("импортировано ошибок: " + n); box.remove(); labOpen(true); }
    catch(e){ mkToast("не JSON экспорта: " + e.message); } };
}
if(typeof document !== "undefined") setTimeout(labInit, 0);
