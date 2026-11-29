// [хозяева: labEvToggle, labEvRender] (29.11, переработка §6 + 3-я партия §2) консоль «События сценария» — слой инспектора
// (те же токены и панели, что войс-разбор/отчёт). Данные — только labEvList (LABREC + задачи + диагностика): ничего, чего нет
// в записи, не выдумывается. v2: человекочитаемые действия (tech-тумблер показывает исходные идентификаторы), цвета команд
// у игроков, целевые события выделены рамкой, компактные фильтры, понятная легенда.
var LABEV = {filt: "all", q: "", tech: false};
var LABEV_T = {smoke: "дым", flash: "флешка", he: "граната", molly: "молотов"};
function labEvHuman(r){ var a = String(r.act), m;
  if((m = /^задача: route:(.+)/.exec(a))) return "направляется к " + m[1];
  if((m = /^задача: repos:(.+)/.exec(a))) return "смещается к " + m[1];
  if((m = /^задача: contact:(\w+)/.exec(a))) return m[1] === "swing" ? "вступает в бой" : m[1] === "hold" ? "держит бой" : "бой: " + m[1];
  if(/^задача: lineup/.test(a)) return "готовит раскидку";
  if(/^задача: (smokeWait|smokeLine|utilWait|utilHold)/.test(a)) return "ждёт раскидку";
  if(/^задача: plantspot/.test(a)) return "идёт ставить бомбу";
  if(/^задача: defuse/.test(a)) return "идёт обезвреживать";
  if(/^задача: retake/.test(a)) return "на ретейк";
  if(/^задача: save/.test(a)) return "на сейв";
  if(/^задача: gather/.test(a)) return "собирается на выход";
  if(/^задача: rotate/.test(a)) return "ротация";
  if(/^задача: lurk/.test(a)) return "разведывает фланг";
  if(/^задача: clear/.test(a)) return "зачищает сайт";
  if(/^задача: (shift|fill)/.test(a)) return "меняет позицию";
  if(/^задача: probe/.test(a)) return "разведка боем";
  if(/^задача: earlyPeek/.test(a)) return "ранний пик";
  if(/^задача: flank/.test(a)) return "фланговый обход";
  if(/^задача: hunt|^задача: endhunt/.test(a)) return "охота";
  if((m = /^бросок: (\w+)/.exec(a))) return "бросает " + (LABEV_T[m[1]] || m[1]);
  if((m = /^раскрытие: (\w+)/.exec(a))) return (LABEV_T[m[1]] || m[1]) + " раскрылся";
  if(/^перезарядка: start/.test(a)) return "перезаряжается";
  if(/^перезарядка: end/.test(a)) return "перезарядка готова";
  if((m = /^фаза плана: (\w+)/.exec(a))) return m[1] === "execute" ? "команда объявила выход" : m[1] === "setup" ? "команда в подготовке" : m[1] === "postplant" ? "постплант" : "фаза: " + m[1];
  if(/^перекол сайта/.test(a)) return "смена сайта атаки";
  if(/^перекол не применён/.test(a)) return "смена сайта отклонена (строгий режим)";
  if(/^расстановка/.test(a)) return "расстановка CT";
  if((m = /^бомба: (.+)/.exec(a))) return ({planted: "бомба установлена", defusing: "обезвреживание началось", dropped: "бомба выпала", exploded: "взрыв бомбы", defused: "бомба обезврежена", carried: "бомба у носителя"}[m[1]] || (/planting/.test(m[1]) ? "закладка бомбы" : "бомба: " + m[1]));
  if(/^убил/.test(a)) return "убил";
  if((m = /^урон (\d+)/.exec(a))) return "нанёс " + m[1] + " урона";
  if(/^войс/.test(a)) return "говорит";
  return a; }
function labEvToggle(){
  var U = LABV && LABV.ui; if(!U) return;
  if(!LABV.evOpen){ U.ins.classList.remove("on"); return; }
  U.ins.classList.add("on"); labEvRender();
}
function labEvRender(){
  var U = LABV && LABV.ui, R = LABREC; if(!U) return;
  if(!LABV.evOpen) return;
  if(!R){ U.ins.innerHTML = "<b>События сценария</b><div class=ln>записи нет — запустите сценарий</div>"; return; }
  var K = null; try{ var cc = (typeof LAB_CATALOG !== "undefined" && LAB_CATALOG.cards || []).filter(function(c){ return c.id === LABV.card; })[0]; K = cc && cc.contract || null; }catch(e){}
  var rows = labEvList(R, K);
  var F = LABEV.filt, q = (LABEV.q || "").toLowerCase();
  rows = rows.filter(function(row){
    if(LABV.player && row.who !== LABV.player) return false;
    if(F === "target" && !row.target) return false;
    if(F === "decide" && row.cls !== "decide") return false;
    if(F === "comm" && row.k !== "voice") return false;
    if(F === "nade" && row.k !== "throw" && row.k !== "det" && row.k !== "exu") return false;
    if(F === "fight" && row.k !== "kill" && row.k !== "dmg") return false;
    if(F === "move" && !(row.k === "task" || row.k === "reload")) return false;
    if(F === "diag" && row.cls !== "bad") return false;
    if(q){ var hay = (String(row.act) + " " + String(row.why || "") + " " + String(row.tgt || "") + " " + (row.who ? nick(row.who) : "")).toLowerCase();
      if(hay.indexOf(q) < 0 && labEvHuman(row).toLowerCase().indexOf(q) < 0) return false; }
    return true; });
  var DOT = {target: "var(--mark)", decide: "var(--ct-hi)", exec: "var(--site)", bad: "var(--danger)", norm: "var(--text-mute)"};
  var firstTarget = rows.filter(function(row){ return row.target; })[0] || null;
  var chip = function(id, t, on){ return "<button " + (id ? "id=" + id + " " : "") + "style='font-size:11px;padding:2px 8px;margin:1px 3px 1px 0" + (on ? ";background:var(--accent-soft);border-color:var(--accent)" : "") + "'>" + t + "</button>"; };
  var h = "<b>События сценария</b> " + chip("labEvInsp", "Инспектор", false) + "<button id=labEvX aria-label='закрыть'>×</button>" +
    "<div style='margin:6px 0 2px'>" + [["target", "целевые"], ["decide", "решения"], ["comm", "связь"], ["nade", "гранаты"], ["fight", "бой"], ["move", "перемещение"], ["diag", "диагностика"], ["all", "все"]].map(function(f){
      return "<button data-f='" + f[0] + "' style='font-size:11px;padding:2px 8px;margin:1px 3px 1px 0" + (LABEV.filt === f[0] ? ";background:var(--accent-soft);border-color:var(--accent)" : "") + "'>" + f[1] + "</button>"; }).join("") +
    chip("labEvTech", "технический вид", LABEV.tech) + (firstTarget ? "<button data-f='__first' style='font-size:11px;padding:2px 8px'>⤒ первое целевое</button>" : "") +
    "<input id=labEvQ placeholder='поиск' value='" + labEsc(LABEV.q || "") + "' style='width:120px;height:22px;font-size:12px;margin-left:4px'></div>" +
    "<div style='color:var(--text-mute);font-size:11px;margin:2px 0 6px'>■ целевое · ■ решение/связь · ■ исполнение · ■ нарушение · обычное — серым; клик по строке — переход к моменту</div>";
  h += rows.length ? rows.map(function(row){
    var cls = row.target ? "target" : row.cls, who = row.who ? nick(row.who) : (row.team === "T" ? "команда T" : row.team === "CT" ? "команда CT" : "все");
    var col = row.team === "CT" ? "var(--ct)" : row.team === "T" ? "var(--t)" : "var(--text)";
    var act = LABEV.tech ? row.act : labEvHuman(row);
    var tgt = row.tgt ? (row.k === "kill" ? (typeof row.tgt === "string" && row.tgt.length < 4 ? nick(row.tgt) : row.tgt) : String(row.tgt)) : null;
    return "<div class='ln evrow" + (row.t > tick ? " fut" : "") + "' data-t='" + row.t + "' data-who='" + (row.who || "") + "'" +
      (row.target ? " style='cursor:pointer;border-left:3px solid var(--mark);padding-left:7px;background:var(--accent-soft)'" : " style='cursor:pointer'") + ">" +
      "<span style='color:var(--num);font-size:11px'>" + labClock(row.t - R.t0) + "</span> " +
      "<span style='color:" + DOT[cls] + "' title='" + (row.target ? "целевое: " + labEsc((row.stages || []).join(", ")) : cls) + "'>■</span> " +
      "<b style='color:" + col + "'>" + labEsc(who) + "</b> — " + labEsc(act) + (tgt ? " → " + labEsc(tgt) : "") + (row.n > 1 ? " <b>×" + row.n + "</b>" : "") +
      (row.why ? "<div style='color:var(--text-dim);margin-left:44px;font-size:11px'>" + labEsc(String(row.why)).slice(0, 200) + "</div>" : "") + "</div>"; }).join("")
    : "<div class=ln style='color:var(--text-mute)'>нет событий под фильтр</div>";
  U.ins.innerHTML = h;
  var g = function(id){ return document.getElementById(id); };
  if(g("labEvX")) g("labEvX").onclick = function(){ LABV.evOpen = false; U.ins.classList.remove("on"); labBar(); };
  if(g("labEvInsp")) g("labEvInsp").onclick = function(){ labInspect(); };
  if(g("labEvTech")) g("labEvTech").onclick = function(){ LABEV.tech = !LABEV.tech; labEvRender(); };
  var inp = g("labEvQ"); if(inp) inp.oninput = function(){ LABEV.q = inp.value; var sel = inp.selectionStart; labEvRender(); var i2 = g("labEvQ"); if(i2){ i2.focus(); try{ i2.setSelectionRange(sel, sel); }catch(e){} } };
  U.ins.querySelectorAll("[data-f]").forEach(function(btn){ btn.addEventListener("click", function(){ var v = btn.getAttribute("data-f");
    if(v === "__first"){ if(firstTarget) labEvJump(firstTarget); return; } LABEV.filt = v; labEvRender(); }); });
  U.ins.querySelectorAll(".evrow").forEach(function(el){ el.addEventListener("click", function(){ labEvJump({t: +el.getAttribute("data-t"), who: el.getAttribute("data-who") || null}); }); });
}
// переход к событию: перемотка (пауза и вид кнопок — общий синхронизатор кадров), выделение игрока;
// повторный переход к той же точке — с снимка (labSeek ставит checkpoint на цели)
function labEvJump(r){
  LABV.playTo = null;
  labSeek(r.t);
  if(r.who) LABV.player = r.who;
}
