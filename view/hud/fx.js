// [хозяева: —] ---------- (v430) движение HUD — одно место: масштаб HUD под окно, «прокрутка» чисел, вспышки ----------
// Только вид: игру не читает и не меняет (кроме того, что ей передали). Анимации — transform / opacity через Web Animations
// (без пересчёта раскладки страницы). При «уменьшить движение» в системе — числа сразу, без вспышек
var HUD_REDUCED = false;
try { HUD_REDUCED = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch(e){}
// масштаб HUD (табло, панели игроков, мини-радар, киллфид…): под окно 1600×900 — 1; меньше — уменьшаем, чтобы панели не налезали
// друг на друга и на карту; больше — чуть крупнее. CSS: zoom:var(--k)
var HUD_K = 1, HUD_BK = 1;
function hudScale(){
  if(typeof window === "undefined" || !document.documentElement) return;
  var k = Math.min(window.innerWidth/1600, window.innerHeight/900);
  k = Math.max(0.62, Math.min(1.3, k));
  k = Math.round(k*100)/100;
  if(k !== HUD_K || !hudScale._set){ HUD_K = k; hudScale._set = true; document.documentElement.style.setProperty("--k", String(k)); }
  var bk = Math.min(window.innerWidth/1396, window.innerHeight/781);
  bk = Math.max(0.5, Math.min(2.5, bk));
  bk = Math.round(bk*10000)/10000;
  if(bk !== HUD_BK || !hudScale._bset){ HUD_BK = bk; hudScale._bset = true; document.documentElement.style.setProperty("--bk", String(bk)); }
}
if(typeof window !== "undefined"){ hudScale(); window.addEventListener("resize", hudScale); }
// анимация элемента (Web Animations); нет поддержки или «уменьшить движение» — ничего
function hudAnim(el, frames, opts){
  if(!el || HUD_REDUCED || typeof el.animate !== "function") return null;
  try { return el.animate(frames, opts); } catch(e){ return null; }
}
// число «прокручивается» к новому значению (деньги, фраги): ~450 мс, ease-out. Один общий цикл кадров на все числа
var HUD_TW = [], HUD_TW_ON = false;
function hudNum(el, to, fmt, instant){
  if(!el) return;
  to = +to || 0; fmt = fmt || String;
  if(instant || el._nv === undefined || HUD_REDUCED || typeof requestAnimationFrame === "undefined"){ el._nv = to; el._nTo = to; domText(el, fmt(to)); return; }
  if(el._nTo === to) return;
  el._nTo = to; el._nFrom = el._nv; el._nT0 = performance.now(); el._nFmt = fmt;
  if(HUD_TW.indexOf(el) < 0) HUD_TW.push(el);
  if(!HUD_TW_ON){ HUD_TW_ON = true; requestAnimationFrame(hudTwStep); }
}
function hudTwStep(ts){
  for(var i = HUD_TW.length - 1; i >= 0; i--){
    var el = HUD_TW[i], p = Math.min(1, (ts - el._nT0)/450), e = 1 - Math.pow(1 - p, 3);
    el._nv = p >= 1 ? el._nTo : Math.round(el._nFrom + (el._nTo - el._nFrom)*e);
    domText(el, el._nFmt(el._nv));
    if(p >= 1) HUD_TW.splice(i, 1);
  }
  if(HUD_TW.length) requestAnimationFrame(hudTwStep); else HUD_TW_ON = false;
}
// значение сменилось — цифра «выкатывается» сверху (счёт табло, живые)
function hudRoll(el, v){
  if(!el) return;
  v = String(v);
  if(el.textContent === v) return;
  var first = el._rolled === undefined; el._rolled = true;
  el.textContent = v;
  if(!first) hudAnim(el, [{transform:"translateY(-55%) scale(1.15)", opacity:0}, {transform:"none", opacity:1}], {duration:380, easing:"cubic-bezier(.34,1.5,.64,1)"});
}
// значок бомбы в табло / войсе / экономике — SVG вместо эмодзи 💣 (эмодзи рисуется по-разному на разных системах)
function hudC4(cls){
  var ic = typeof KF_ICON !== "undefined" && KF_ICON && KF_ICON.C4;
  return ic ? '<svg class="'+(cls||"")+'" viewBox="'+ic.vb+'" aria-label="бомба">'+ic.svg+'</svg>' : "C4";
}
// пауза — «живая» точка у названия карты гаснет
function hudPaused(on){
  var b = document.body; if(!b) return;
  if(!!b._paused !== !!on){ b._paused = !!on; b.classList.toggle("is-paused", !!on); }
}
// бомба стоит — по краю экрана слабая красная кромка (CSS body.bomb-on #bombEdge); класс меняется только при смене состояния
function hudBombEdge(on){
  var b = document.body; if(!b) return;
  if(!!b._bomb !== !!on){ b._bomb = !!on; b.classList.toggle("bomb-on", !!on); }
}
// (v437, владелец 27.10) вспышка кромки в такт писку бомбы: вызывает bombBeepTick (app) на каждом писке; вспышка короче
// промежутка до следующего писка — к концу таймера мигает чаще, как пищит. Яркость 0,5 — проектное число («слабо, не резать глаз»)
// (v437) взрыв бомбы — кромка вспыхивает в полную силу и гаснет за 1,4 с (вместе с волной на карте, 620)
function hudBombBoom(){
  var el = typeof document !== "undefined" && document.getElementById("bombEdge"); if(!el) return;
  if(el._pulse) try { el._pulse.cancel(); } catch(e){}
  el._pulse = hudAnim(el, [{opacity:1}, {opacity:0}], {duration:1400, easing:"ease-out"});
}
function hudBombPulse(gapSec){
  var el = typeof document !== "undefined" && document.getElementById("bombEdge"); if(!el) return;
  if(el._pulse) try { el._pulse.cancel(); } catch(e){}
  // (v448, док владельца 28.10 №4: «подсветка не мигает с тиками бомбы») вспышка — сигнал, не украшение: не выключается системной настройкой
  // «меньше анимации» (hudAnim её глушил, HUD_REDUCED) и ярче (0,75 — проектное число; было 0,5 — на экране владельца не видно)
  if(typeof el.animate === "function") try { el._pulse = el.animate([{opacity:0.75}, {opacity:0.12}], {duration: Math.max(90, Math.min(700, gapSec*1000*0.8)), easing:"ease-out"}); } catch(e){}
}
// единая палитра команд в режиме показа (Standard: оливково-золотой/голубой; BLAST: красный/королевский синий)
function hudTeamArr(t){
  var bl = typeof isBlastHud === "function" ? isBlastHud() : (typeof HUD_STYLE !== "undefined" && HUD_STYLE === "blast");
  return bl ? (t === "CT" ? [41, 86, 246] : [244, 28, 68]) : (t === "CT" ? [90, 155, 217] : [217, 162, 74]);
}
function hudTeamRgb(t){ var c = hudTeamArr(t); return c[0] + "," + c[1] + "," + c[2]; }
function hudTeamHex(t){
  var bl = typeof isBlastHud === "function" ? isBlastHud() : (typeof HUD_STYLE !== "undefined" && HUD_STYLE === "blast");
  return bl ? (t === "CT" ? "#2956f6" : "#f41c44") : (t === "CT" ? "#5a9bd9" : "#d9a24a");
}
