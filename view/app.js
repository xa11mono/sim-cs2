// [хозяева: —] ======================= (v323, М40) ЗВУК — только показ, на игру не влияет =======================
// Синтез Web Audio (звуки Valve копировать нельзя): шум и тоны по типу события. Слышно то, что рядом с серединой экрана
// (там камера): громкость 0,15 + 0,85·(1 − d/R), R — дальность слышимости типа (ед. карты; шаги ~ бег 1100 ед. игры = 440). Бомба пикает
// чаще к концу (интервал 1 → 0,1 с — проектное число, как на слух в CS2). При быстрой перемотке — не больше SND_MAX звуков
// за 50 мс. Выключено, пока не нажать «Звук» (браузер не даёт играть звук без клика)
var SND = {on:false, ctx:null, noise:null, slot:0, n:0, buf:{}}, SND_MAX = 6;
// (v329, М46) записи (набор владельца, data/sounds/, вставляет src/mkpub.py) — выстрелы, гранаты, плант; чего нет — синтез ниже
var SND_DATA = null; /*@@SOUNDS@@*/
// (v331) записи по ключам: <ОРУЖИЕ>_1/_2 — варианты, <ОРУЖИЕ>_far — издалека; n_* — гранаты, c4_* — бомба, step_* — шаги
function sndRec(base, far){   // ключ записи: издалека (дальше 55 % слышимости) — дальний вариант, иначе случайный из ближних
  if(far > 0.55 && SND.buf[base+"_far"]) return base+"_far";
  var v = []; for(var i=1;i<=9;i++){ if(SND.buf[base+"_"+i]) v.push(base+"_"+i); else if(i > 2) break; }
  if(!v.length && SND.buf[base]) return base;
  return v.length ? v[Math.floor(Math.random()*v.length)] : null;   // случайность — только показ, на игру не влияет
}
function sndLoad(){
  if(!SND_DATA || !SND.ctx) return;
  Object.keys(SND_DATA).forEach(function(k){
    var bin = atob(SND_DATA[k]), u = new Uint8Array(bin.length); for(var i=0;i<bin.length;i++) u[i] = bin.charCodeAt(i);
    SND.ctx.decodeAudioData(u.buffer, function(b){ SND.buf[k] = b; }, function(){});
  });
}
// запись с громкостью g; вдали глуше (фильтр по расстоянию: far 0..1)
function sndPlay(key, g, far, delay){
  // (v518d) повтор идёт и в начале нового раунда (replay, RP_K.live): звуки живой игры под ним молчат, звучит только повтор
  if(typeof RP !== "undefined" && RP.on && !RP.sndOwn) return false;
  var B = SND.buf[key]; if(!B) return false;
  var c = SND.ctx, t0 = c.currentTime + (delay||0), src = c.createBufferSource(); src.buffer = B;
  var fl = c.createBiquadFilter(); fl.type = "lowpass"; fl.frequency.value = 18000 - 15000*Math.min(1, far||0);
  var gn = c.createGain(); gn.gain.value = g;
  src.connect(fl); fl.connect(gn); gn.connect(SND.master); src.start(t0);
  SND.lastSrc = src;
  return true;
}
var SND_R = {step:600, shot:2000, awp:2600, nade:1500, bomb:1200};   // (v326) дальше слышно
function sndInit(){
  if(SND.ctx) return;
  var C = window.AudioContext || window.webkitAudioContext; if(!C) return;
  SND.ctx = new C(); SND.master = SND.ctx.createGain(); SND.master.gain.value = SND.vol != null ? SND.vol : 0.85;
  var lim = SND.ctx.createDynamicsCompressor ? SND.ctx.createDynamicsCompressor() : null;
  if(lim){ lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.15; SND.master.connect(lim); lim.connect(SND.ctx.destination); }
  else SND.master.connect(SND.ctx.destination);
  sndLoad();
}
// (v333, М53, владелец: «каша из звуков в толпе») у каждого вида звука свой лимит за 50 мс: шаги — 3, выстрелы — 4, прочее — 3;
// шаги — только трёх ближайших к камере бегущих; громкое рядом (выстрел, взрыв ≤ 0,15 с назад) приглушает шаги вдвое.
// Числа — проектные (на слух)
var SND_CAP = {step:3, shot:4, other:3, fire:2, land:3};
function sndGain(x, y, R, cat){
  if(!SND.on || !SND.ctx || SND.muteBench || typeof cv === "undefined") return 0;
  cat = cat || "other";
  var t = performance.now(); if(t - SND.slot > 50){ SND.slot = t; SND.cnt = {}; }
  var r = cv.getBoundingClientRect(), c = navScreenToWorld(r.left + r.width/2, r.top + r.height/2);
  if(SND.replayAt) c = SND.replayAt;
  else if(!RP.on && typeof D3 !== "undefined" && D3.on && D3.eye) c = {x:D3.eye[0], y:D3.eye[2]};
  var d = Math.hypot(x - c.x, y - c.y);
  var k = 1 - d/R; if(k <= 0) return 0;
  if(cat === "fire") return 0.15 + 0.85*k;
  if(cat === "step"){
    var closer = 0; bots.forEach(function(o){ if(o.alive && o.curSpeed > 5 && !o.walking && Math.hypot(o.x - c.x, o.y - c.y) < d - 1) closer++; });
    if(closer >= 3) return 0;
  }
  SND.cnt = SND.cnt || {}; SND.cnt[cat] = (SND.cnt[cat]||0) + 1; if(SND.cnt[cat] > (SND_CAP[cat] || 3)) return 0;
  var g = 0.15 + 0.85*k; SND.far = 1 - k;
  if(cat !== "step" && g > 0.6) SND.loudT = t;
  if(cat === "step" && t - (SND.loudT||0) < 150) g *= 0.5;
  return g;
}
function sndStep(x, y){
  var g = sndGain(x, y, SND_R.step, "step"); if(!g) return;
  var sk = "step_0" + (1 + Math.floor(Math.random()*8));
  sndPlay(sk, 0.9*g, SND.far);
}
function sndLadder(x, y){
  var g = sndGain(x, y, SND_R.step*1.2, "other"); if(!g) return;
  var key = sndRec("ladder", 0);
  if(key) sndPlay(key, 0.9*g, SND.far);
}
// (v338, владелец прислал записи CS2) покупка и подбор: оружие — pickup_weapon_1/_2, граната — pickup_grenade. Слышно рядом
// с игроком (радиус шагов, проектное число); не больше 3 за 50 мс (закуп всей команды — не каша). Только показ.
// chat_talk — звук сообщения в чате: ключ в наборе есть, чата пока нет (добавим позже)
SND_CAP.buy = 3;
// (v339, владелец: «звуков закупок я не слышу») покупка — без расстояния (во фризтайм камера обычно не у спавна, и по радиусу
// шагов громкость была 0): тихо, как звук интерфейса, BUY_GAIN — проектное число. Подбор с земли — как был, там, где игрок
function sndPickup(b, kind, buy){
  if(!kind || !b) return;
  var g, far = 0;
  if(buy){
    if(!SND.on || !SND.ctx || SND.muteBench) return;
    var t = performance.now(); if(t - SND.slot > 50){ SND.slot = t; SND.cnt = {}; }
    SND.cnt = SND.cnt || {}; SND.cnt.buy = (SND.cnt.buy||0) + 1; if(SND.cnt.buy > SND_CAP.buy) return;
    g = BUY_GAIN;
  } else { g = sndGain(b.x, b.y, SND_R.step, "buy"); if(!g) return; g *= 0.6; far = SND.far; }
  var key = sndRec(kind === "nade" ? "pickup_grenade" : "pickup_weapon", 0); if(key) sndPlay(key, g, far);
}
var BUY_GAIN = 0.35;
// (v333, М55) звуки тела: приземление, попадание (в броню / в тело / в голову — с шлемом и без), горение. Только показ
function sndBody(kind, x, y, o){
  var base = {land:"b_land", burn:"b_burn", kevlar:"b_kevlar", body:"b_body", hshelm:"b_hshelm", hs:"b_hs"}[kind];
  if(!base) return;
  var g = sndGain(x, y, SND_R.step*1.6, kind === "land" ? "land" : "other"); if(!g) return;
  var key = sndRec(base, 0);
  if(key) sndPlay(key, (kind === "land" ? 1.0 : 0.7)*g, SND.far);
}
// огонь горит — тихий треск, пока горит (одна петля на огонь)
// (звуковые узлы держим в SND.fireMap, а не на объекте огня: огонь идёт в снимок отметок, узлы туда копировать нельзя — v325)
function sndFireTick(){
  if(!SND || !SND.ctx) return;
  var M = SND.fireMap || (SND.fireMap = new Map());
  // (v530, владелец 10.11: «звук молотова при паузе цикличен») на паузе треск огня замолкает, после паузы — снова
  var active = new Map();
  var benchPlay = typeof NAI_BENCH !== "undefined" && NAI_BENCH.active && NAI_BENCH.playing;
  if(SND.on && (!paused || benchPlay) && !RP.on && SND.buf.n_fireloop){
    fires.forEach(function(f){
      active.set([matchNum, f.born, f.x, f.y, f.z, f.thrower && f.thrower.id].join(":"), f);
    });
  }
  var audible = Array.from(active, function(pair){
    return {key:pair[0], gain:sndGain(pair[1].x, pair[1].y, SND_R.nade, "fire")};
  }).filter(function(entry){ return entry.gain > 0; }).sort(function(a,b){ return b.gain-a.gain; }).slice(0, SND_CAP.fire);
  var keys = new Set(audible.map(function(entry){ return entry.key; }));
  M.forEach(function(v, key){
    if(keys.has(key)) return;
    v.src.stop(); v.src.disconnect(); v.gain.disconnect(); M.delete(key);
  });
  audible.forEach(function(entry){
    var key = entry.key, g = 0.35*entry.gain, c = SND.ctx, loop = M.get(key);
    if(loop){
      if(Math.abs(loop.level-g) > 0.005){ loop.gain.gain.setTargetAtTime(g, c.currentTime, 0.06); loop.level = g; }
      return;
    }
    var src = c.createBufferSource(); src.buffer = SND.buf.n_fireloop; src.loop = true;
    var gn = c.createGain(); gn.gain.value = g; src.connect(gn); gn.connect(SND.master); src.start();
    M.set(key, {src:src, gain:gn, level:g});
  });
}
// (v327, владелец: «выстрелы громкие, нужно похоже на CS») выстрел — три слоя, как устроен звук выстрела: щелчок (2–3 мс,
// высокие), «хлопок» (полоса 1,5–3 кГц, 30–60 мс), «тело» (низкий тон с падением частоты) и хвост-эхо (низкий шум 0,2–0,6 с).
// Числа слоёв по оружию — на слух (проектные), сами звуки Valve копировать нельзя
function sndShot(w, x, y){
  var k = (w && w.key) || "", awp = k === "AWP", g = sndGain(x, y, awp ? SND_R.awp : SND_R.shot, "shot"); if(!g) return;
  g *= 0.6;
  var rk = sndRec(k, SND.far); if(rk) sndPlay(rk, 0.9*g, SND.far > 0.55 ? 0 : SND.far);
}
function sndNade(type, x, y){
  var g = sndGain(x, y, SND_R.nade); if(!g) return;
  var rt = (type === "inc" && !SND.buf.n_inc) ? "molly" : type;
  var rec = type === "extinguish" ? "n_extinguish" : sndRec("n_" + rt, SND.far);
  if(rec) sndPlay(rec, (type === "throw" || type === "bounce" ? 0.6 : 1)*g, SND.far > 0.55 ? 0 : SND.far);
}
function sndBombStopPlant(){
  if(SND.plantNodes){
    SND.plantNodes.forEach(function(s){ try{ s.stop(); }catch(e){} });
    SND.plantNodes = null;
  }
}
function sndRoundWin(winner){
  if(!SND.on || !SND.ctx || SND.muteBench || (typeof RP !== "undefined" && RP.on)) return;
  if(winner !== "CT" && winner !== "T") return;
  var rk = matchNum + ":" + roundNum;
  if(SND._winKey === rk) return;
  SND._winKey = rk;
  sndPlay(winner === "CT" ? "round_ctwin" : "round_twin", 0.55, 0);
}
function sndBomb(kind, x, y){
  if(kind === "stopPlant"){ sndBombStopPlant(); return; }
  var g = sndGain(x, y, SND_R.bomb); if(!g) return;
  var R = {beep:"c4_beep", planted:"c4_initiate", defuse:"c4_disarmstart", defused:"c4_disarmfinish", boom:"c4_explode", final:"c4_final"}[kind];
  if(kind === "planted" || kind === "boom" || kind === "defused") sndBombStopPlant();
  if(R){ sndPlay(R, (kind === "beep" ? 0.7 : 0.9)*g, SND.far); return; }
  if(kind === "plant"){
    sndBombStopPlant();
    SND.plantNodes = [];
    for(var i=0;i<7;i++){
      if(sndPlay("c4_key"+(i+1), 0.8*g, SND.far, i*0.32) && SND.lastSrc) SND.plantNodes.push(SND.lastSrc);
    }
  }
}
// писк бомбы — расписание в журнале матча (435 bombBeepTick, в тике); здесь — только звук и вспышка кромки (showSync)
(function(){
  var b = document.getElementById("btnSnd"); if(!b) return;
  // (v346, владелец: «сделай, чтобы звук был включён по умолчанию») звук включён сразу; браузер даёт звук только после действия
  // на странице — запускается при первом клике / клавише где угодно. Выключил кнопкой — запоминается в этом браузере
  var pref = null; try{ pref = localStorage.getItem("sndOff"); }catch(e){}
  SND.on = pref !== "1"; b.className = SND.on ? "on" : ""; b.textContent = "Звук"; b.title = b.title.replace(/ — (вкл|выкл)$/, "") + (SND.on ? " — вкл" : " — выкл");
  var wake = function(){ if(!SND.on) return; sndInit(); if(SND.ctx && SND.ctx.state !== "running") SND.ctx.resume().catch(function(){}); };
  ["pointerdown", "keydown"].forEach(function(ev){ document.addEventListener(ev, wake, {capture:true}); });
  // (v326) включил — сразу короткий сигнал (слышно, что звук работает); если браузер / страница не дали звук — пишем это на кнопке
  // (v425, владелец 25.10: «нужно добавить ползунок громкости звуков игры») общая громкость — SND.master; 0,85 — как было; запоминается
  var vol = document.getElementById("sndVol"), v0 = null; try{ v0 = localStorage.getItem("sndVol"); }catch(e){}
  SND.vol = v0 != null && !isNaN(+v0) ? Math.max(0, Math.min(1, +v0)) : 0.85;
  if(vol){ vol.value = Math.round(SND.vol*100); vol.style.setProperty("--v", vol.value+"%");   // (v430) --v — заполнение дорожки (только вид)
    vol.addEventListener("input", function(){ SND.vol = (+vol.value)/100; if(SND.master) SND.master.gain.value = SND.vol; vol.style.setProperty("--v", vol.value+"%");
      try{ localStorage.setItem("sndVol", String(SND.vol)); }catch(e){} }); }
  b.addEventListener("click", function(){
    sndInit(); if(!SND.ctx){ b.textContent = "Звук: браузер не умеет"; return; }
    SND.on = !SND.on; b.className = SND.on ? "on" : ""; b.textContent = "Звук"; b.title = b.title.replace(/ — (вкл|выкл)$/, "") + (SND.on ? " — вкл" : " — выкл");
    try{ localStorage.setItem("sndOff", SND.on ? "0" : "1"); }catch(e){}
    if(!SND.on) return;
    var go = function(){ if(SND.buf.chat_talk) sndPlay("chat_talk", 0.45, 0); };
    if(SND.ctx.state !== "running") SND.ctx.resume().then(go, function(){}); else go();
    setTimeout(function(){ if(SND.on && SND.ctx.state !== "running") b.textContent = "Звук: заблокирован (" + SND.ctx.state + ")"; }, 600);
  });
})();
var FRAME_CATCHUP_MS = 100;   // (v397, М146) проектное число: ≈ 6 тиков за кадр — при 10+ к/с игра ещё идёт в реальном времени
// (v397, М146) размер области радара — один раз в начале кадра, пока раскладка страницы чистая (до записей draw); обсервер и
// мини-карта берут его отсюда, а не читают заново после записей (тогда браузер пересчитывает раскладку всей страницы)
var frameWrapR = null;
function wrapRect(){ return frameWrapR || (frameWrapR = wrap.getBoundingClientRect()); }
// (v444, владелец 27.10: «симуляция зависла полностью, кнопки работают; свернул — чёрный экран») любая ошибка в тике или рисовании
// раньше обрывала цикл кадров навсегда (requestAnimationFrame — в конце frame): картинка стоит, кнопки живы. Теперь ошибка ставит
// игру на паузу и показывает себя на экране (что, матч, тик) — для скриншота; цикл кадров не умирает
var FATAL = null;
function showFatal(e){
  clockPause(true); var bp = document.getElementById("btnPause"); if(bp) bp.textContent = "Продолжить";
  if(FATAL) return; FATAL = e;
  var d = document.createElement("div"); d.id = "fatalBox";
  d.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:9999;max-width:80vw;padding:12px 16px;background:#3a0d0d;border:1px solid #e5484d;color:#ffd7d7;font:12px/1.45 monospace;white-space:pre-wrap;border-radius:6px";
  d.textContent = "Ошибка игры — сделай скриншот этого окна\nматч " + matchNum + " · раунд " + roundNum + " · тик " + tick + "\n" + String(e && e.message || e) + "\n" + String(e && e.stack || "").split("\n").slice(1, 6).join("\n");
  document.body.appendChild(d);
}
window.addEventListener("error", function(ev){ showFatal(ev.error || ev.message); });
// (15.11, перестройка: показ отдельно от симуляции) симуляция ставит отметки, кадр рисует
var WSK_EL = null;   // RC_HALF (надпись смены сторон — пишет ядро) — engine/core/modes.js (Р5)
function sndDispatch(E){
  var F = {sndBomb:sndBomb, sndNade:sndNade, sndBody:sndBody, sndShot:sndShot, sndPickup:sndPickup, sndStep:sndStep, sndLadder:sndLadder}[E[1]];
  if(F) F.apply(null, E.slice(5));
}
var SND_SEEN = {}, SND_SEEN_N = 0, SND_LAST_KEY = "", SND_LAST_TICK = -1;
function sndDedup(E){
  var rk = matchNum + ":" + roundNum;
  if(rk !== SND_LAST_KEY || tick < SND_LAST_TICK || SND_SEEN_N > 256){ SND_SEEN = {}; SND_SEEN_N = 0; SND_LAST_KEY = rk; }
  SND_LAST_TICK = tick;
  var sub = typeof E[5] === "string" ? E[5] : "";
  var xi = sub ? 6 : 5, yi = sub ? 7 : 6;
  var x = typeof E[xi] === "number" ? Math.round(E[xi]/16) : (E[xi] && typeof E[xi].x === "number" ? Math.round(E[xi].x/16) : 0);
  var y = typeof E[yi] === "number" ? Math.round(E[yi]/16) : (E[xi] && typeof E[xi].y === "number" ? Math.round(E[xi].y/16) : 0);
  var k = rk + ":" + E[2] + ":" + E[1] + ":" + sub + ":" + x + ":" + y;
  if(SND_SEEN[k]) return true;
  SND_SEEN[k] = 1; SND_SEEN_N++;
  return false;
}
function showSync(){
  // (17.11, перестройка) события игры для показа (journal: showEv / soundEv) — разбор раз в кадр; киллфид — по KF_DIRTY; писк бомбы — здесь
  if(KF_DIRTY){ KF_DIRTY = false; renderFeed(); }
  for(var qi = 0; qi < SHOW_Q.length; qi++){ var E = SHOW_Q[qi];
    try{
      if(E[0] === "snd"){
        if(!paused && SND.on && !RP.on && E[3] === matchNum && E[4] === roundNum && tick >= E[2] && tick-E[2] <= TICK_HZ/4 && !sndDedup(E)) sndDispatch(E);
      }
      else if(E[0] === "banner") showBanner(E[1], E[2], E[3]);
      else if(E[0] === "sideSwap"){ plSelected = null; showBanner(E[1], null, 3000); }
      else if(E[0] === "roundCard"){ showRoundCard(E[1], E[2], E[3]); if(E[1]) sndRoundWin(E[1]); }
      else if(E[0] === "bombBoom") hudBombBoom();
      else if(E[0] === "buyShow"){ if(typeof buyShowStart === "function") buyShowStart(E[1], E[2]); }
      else if(E[0] === "bombPulse") hudBombPulse(E[1]);
    }catch(err){}
  }
  SHOW_Q.length = 0;
  if(VOICE_DIRTY){ VOICE_DIRTY = false; renderVoice(); }
  if(LOG_DIRTY){ LOG_DIRTY = false; logRender(); }
  if(RC_HALF !== null){ var rh = document.getElementById("rcHalf"); if(rh) rh.textContent = RC_HALF; RC_HALF = null; }
  var sk = WSK_EL || (WSK_EL = document.getElementById("btnWarmSkip"));
  if(sk){ var skw = WARM.on ? "" : "none"; if(sk.style.display !== skw) sk.style.display = skw; }   // (Р5, 27.11) и показать — разминку включает ядро
}
// (Р5.2, 26.11) режим Worker (страница с ?worker=1, сборка src/build.py --worker): симуляция — ядро в Worker из Blob-URL (текст ядра — в
// странице, #simCore; data: на страницах-артефактах запрещён, Р0.2), показ — тот же код по кадру (frameApply, src/snapshot.js). Время копится,
// пока Worker занят (одна команда в пути). Команды — coreCmd ядра (tools/node/core_build.py).
// (Р5.2, режимы, 26.11) все режимы игры: управление, которое меняет игру (всё, кроме слоёв, звука, камеры, паузы — WK_VIEW), переводит
// симуляцию на страницу — снимок Worker (snap) → mkRestore (тот же код, что у отметок) — и только потом выполняется, как в обычной странице:
// разминка, песочница, демо, новый матч / раунд, отметка (M), перемотка, повтор, пауза-таймаут, серия, хайлайты. Ни один режим не идёт
// (WK_IDLE_MS подряд) — снимок страницы обратно в Worker (restore, со снимками перемотки). Редакторы карты, правки карты из базы страницы —
// меняют данные карты, которых нет в снимке: симуляция остаётся на странице до перезагрузки (WK.stay — причина)
var WK = {on: false, w: null, F: null, busy: false, pend: 0, cb: null, hand: false, after: [], stay: "", idle: 0, local: false, fresh: true, epoch: -1, seq: 0, resync: false, meta: null, metaOk: null, metaDiff: null, booted: false, onAutosave: null};
var WK_IDLE_MS = 1000;   // проектное число: пауза без режимов до возврата в Worker (чтобы цепочка «кнопка → режим» не возвращалась на полпути)
var WK_VIEW = /^(chk(Los|Tracers|Sound|Calls|Roam|Paths|Prob|Why|LookDbg|TeamDbg|Outline|Walls|Heights|Cover|Wallbang|Vis|Zones|Points|Danger|Navmesh|Portals|Rp|PerfHud|Pip|3dFin|3dOrigOnly|3dEnv|3dBase)|btnPause|inpMatchNum|inpFpsCustom|selRp|selHud|selFpsCap|selQual|selDprCap|selPipSrc|pipSel|pipClose|btnModeStd|btnModeBlast|btnBlastExit|btnBlastPause|btnBlastPerf|btnBlast3d|chkBlastAds|btnSnd|sndVol|btnObs|btnObsMap|btn3d|v3[A-Za-z]+|btnExportProject|btnPerfReset|btnMarks|btnAutosaveResume|btnAutosaveNew|btnAutosaveClose|mkLX|mkX)$/;
// хранилище браузера (настройки и правки, которые ядро читает при загрузке) — в Worker то же, что у страницы; запись ядра — странице (ls)
function wkLs(){ var D = {}; try{ for(var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); D[k] = localStorage.getItem(k); } }catch(e){} return D; }
function wkVerifyId(meta){
  if(!meta) return { ok: false, diff: ["missing_id"] };
  var diff = [];
  if(typeof MK_BUILD_SHA !== "undefined" && meta.build !== MK_BUILD_SHA) diff.push("build");
  if(typeof MK_DMATH_SHA !== "undefined" && meta.dmath !== MK_DMATH_SHA) diff.push("dmath");
  var pageMapSha = typeof globalThis !== "undefined" ? globalThis.__MAP_SHA : null;
  if(pageMapSha && meta.map !== pageMapSha) diff.push("map");
  WK.meta = meta;
  WK.metaOk = diff.length === 0;
  WK.metaDiff = diff;
  if(!WK.metaOk) showFatal(new Error("Рассинхрон сборок Worker/Local: " + diff.join(", ")));
  return { ok: WK.metaOk, diff: diff };
}
function wkMsg(d){
  if(d.id){ wkVerifyId(d.id); WK.booted = true; }
  if(d.booted){ WK.booted = true; return; }
  if(d.autosave){ if(WK.onAutosave) WK.onAutosave(d); return; }
  if(d.ls){ (Array.isArray(d.ls[0]) ? d.ls : [d.ls]).forEach(function(p){ try{ if(p[1] === null) localStorage.removeItem(p[0]); else localStorage.setItem(p[0], p[1]); }catch(e){} }); if(!d.F && !d.S && !d.B) return; }
  if(!d.F && !d.S && !d.B) return;
  if(d.S){ var f = WK.cb; WK.cb = null; if(f) f(d); return; }
  if(d.B){ var t0 = performance.now(); d.F = mkUnpack(new TextDecoder().decode(d.B)); wkStat(d.B.byteLength, d.enc, performance.now() - t0); }
  if(d.F && d.F.__frame && d.F.__seq != null){
    var fOk = d.F.__full || (d.F.__epoch === WK.epoch && d.F.__seq === WK.seq + 1);
    if(!fOk){
      WK.F = null; WK.busy = false;
      if(!WK.resync){ WK.resync = true; wkSend({cmd: "resync", now: nowTs}); }
      return;
    }
    WK.epoch = d.F.__epoch; WK.seq = d.F.__seq; WK.resync = false;
  }
  if(typeof d.tick === "number"){
    var wtNow = typeof performance !== "undefined" ? performance.now() : Date.now();
    if(WK_STAT._tTick >= 0 && d.tick > WK_STAT._tTick && wtNow > WK_STAT._tMs){
      var dtSecW = (wtNow - WK_STAT._tMs) / 1000;
      if(dtSecW >= 0.25){
        WK_STAT.simTps = Math.round((d.tick - WK_STAT._tTick) / dtSecW);
        WK_STAT._tTick = d.tick; WK_STAT._tMs = wtNow;
      }
    } else if(WK_STAT._tTick < 0 || d.tick < WK_STAT._tTick){
      WK_STAT._tTick = d.tick; WK_STAT._tMs = wtNow;
    }
  }
  if(d.enc != null) WK_STAT.lastEnc = d.enc;
  WK.F = d.F; WK.busy = false;
  if(!WK.hand && !WK.resync && typeof paused !== "undefined" && !paused && !(typeof rpHold === "function" && rpHold()) && WK.pend >= TICK_MS){
    wkApplyFrame();
    wkPump();
  }
}
// (Р5.2) замер передачи кадров: байт на кадр, мс упаковки (Worker), распаковки и применения (страница); длинная задача по вине передачи —
// распаковка + применение одного кадра дольше 50 мс (порог Long Tasks API)
var WK_STAT = {n: 0, bytes: 0, maxBytes: 0, enc: 0, dec: 0, apply: 0, maxMs: 0, long: 0, lastEnc: 0, simTps: 64, _tTick: -1, _tMs: 0};
function wkStat(b, enc, dec){ var S = WK_STAT; S.n++; S.bytes += b; S.maxBytes = Math.max(S.maxBytes, b); S.enc += enc || 0; S.dec += dec; S.lastDec = dec; }
function wkStatApply(ms){ var S = WK_STAT, all = ms + (S.lastDec || 0); S.apply += ms; S.maxMs = Math.max(S.maxMs, all); if(all > 50) S.long++; S.lastDec = 0; }
function wkStart(pre){
  var el = document.getElementById("simCore"); if(!el || typeof Worker === "undefined") return false;
  var ls = "(function(D){ var has = function(k){ return Object.prototype.hasOwnProperty.call(D, k); }; self.localStorage = {getItem: function(k){ return has(k) ? D[k] : null; },\n" +
    "  setItem: function(k, v){ D[k] = String(v); postMessage({ls: [k, String(v)]}); }, removeItem: function(k){ delete D[k]; postMessage({ls: [k, null]}); }}; })(" + JSON.stringify(wkLs()) + ");\n";
  WK.w = new Worker(URL.createObjectURL(new Blob([(pre || "") + ls + el.textContent], {type: "text/javascript"})));
  WK.w.onmessage = function(e){ wkMsg(e.data); };
  WK.w.onerror = function(e){ showFatal(new Error("Worker: " + (e.message || e))); };
  WK.on = true;
  WK.booted = false;
  if(el.getAttribute("data-pack") === "1" && typeof MAP !== "undefined"){
    WK.w.postMessage({ cmd: "boot", map: MAP, mapSha: (typeof globalThis !== "undefined" && globalThis.__MAP_SHA) || null });
  } else {
    WK.w.postMessage({ cmd: "identity" });
  }
  return true;
}
// (Р5.4, 26.11) локальный режим (?local=1, сервер tools/node/local_server.js): симуляция — процесс Node этого компьютера; тот же интерфейс,
// что у Worker (postMessage / message), поверх HTTP: команда — POST /cmd, ответ — кадр / снимок текстом (mkPack); снимки перемотки не ходят
function wkLocal(){
  var L = {h: [], onmessage: null, addEventListener: function(n, f){ L.h.push(f); }, removeEventListener: function(n, f){ L.h = L.h.filter(function(x){ return x !== f; }); },
    postMessage: function(m){ if(m.S) m = Object.assign({}, m, {S: mkPack(m.S), cp: null, dlog: m.dlog && mkPack(m.dlog)}); else if(m.cp) m = Object.assign({}, m, {cp: null});
      fetch("/cmd", {method: "POST", body: JSON.stringify(m)}).then(function(r){ return r.json(); }).then(function(d){
      var e = {data: {tick: d.tick, id: d.id, F: d.F && mkUnpack(d.F), S: d.S && mkUnpack(d.S), cp: null, dlog: d.dlog && mkUnpack(d.dlog), ls: d.ls}}; if(L.onmessage) L.onmessage(e); L.h.slice().forEach(function(f){ f(e); }); })
      .catch(function(e){ showFatal(new Error("локальный режим: " + e)); }); }, terminate: function(){} };
  WK.w = L; WK.local = true; L.onmessage = function(e){ wkMsg(e.data); }; WK.on = true;
  WK.busy = true; L.postMessage({cmd: "init", ls: wkLs(), now: nowTs}); return true;
}
function wkSend(m){ WK.busy = true; WK.w.postMessage(m); }
function wkApplyFrame(){
  if(!WK.F) return false;
  var t0 = performance.now();
  var F = WK.F;
  WK.F = null;
  frameApply(F, true);   // пакет уже распакован для этой страницы и больше нигде не хранится
  var _cld = typeof chkLookDbg !== "undefined" ? chkLookDbg : document.getElementById("chkLookDbg");
  if(_cld && typeof LOOKDBG !== "undefined" && LOOKDBG) LOOKDBG.on = !!_cld.checked;
  wkStatApply(performance.now() - t0);
  return true;
}
function wkPump(){
  if(!WK.on || WK.hand || WK.busy || WK.resync || (typeof paused !== "undefined" && paused) || (typeof rpHold === "function" && rpHold()) || WK.pend < TICK_MS) return;
  var batch = Math.min(WK.pend, FRAME_CATCHUP_MS);
  WK.pend -= batch; WK.fresh = false;
  var _cld = typeof chkLookDbg !== "undefined" ? chkLookDbg : document.getElementById("chkLookDbg");
  wkSend({cmd: "adv", ms: batch, now: nowTs, ldbg: !!(_cld && _cld.checked), sel: typeof plSelected !== "undefined" ? plSelected : null});
}
function wk2dPose(bot){
  if(!WK.on || (typeof paused !== "undefined" && paused) || (typeof RP !== "undefined" && RP.on) || !bot || !bot.alive) return null;
  var st = WK._pose;
  if(!st || st.match !== matchNum || st.round !== roundNum || tick < st.tick){
    st = WK._pose = {match: matchNum, round: roundNum, tick: tick, bots: {}};
  }
  st.tick = tick;
  var vf = bot._visFacing !== undefined ? bot._visFacing : bot.facing;
  var px = bot.x, py = bot.y;
  var entry = st.bots[bot.id];
  var out = WK._poseOut || (WK._poseOut = {rx: 0, ry: 0, rf: 0});
  if(!entry || tick < entry.tick || tick - entry.tick > FRAME_CATCHUP_MS / TICK_MS){
    st.bots[bot.id] = {tick: tick, since: nowTs, duration: 0, fx: px, fy: py, ff: vf, tx: px, ty: py, tf: vf};
    out.rx = px; out.ry = py; out.rf = vf;
    return out;
  }
  var t = entry.duration ? Math.min(1, Math.max(0, (nowTs - entry.since) / entry.duration)) : 1;
  var cx = entry.fx + (entry.tx - entry.fx) * t;
  var cy = entry.fy + (entry.ty - entry.fy) * t;
  var cf = entry.ff + DM.wrapPi(entry.tf - entry.ff) * t;
  if(tick === entry.tick){
    out.rx = cx; out.ry = cy; out.rf = cf;
    return out;
  }
  if(Math.hypot(px - cx, py - cy) > 120){
    st.bots[bot.id] = {tick: tick, since: nowTs, duration: 0, fx: px, fy: py, ff: vf, tx: px, ty: py, tf: vf};
    out.rx = px; out.ry = py; out.rf = vf;
    return out;
  }
  var stepTicks = tick - entry.tick, span = stepTicks * TICK_MS, frac = 1 - TICK_MS / span;
  var nx = cx + (px - cx) * frac;
  var ny = cy + (py - cy) * frac;
  var nf = cf + DM.wrapPi(vf - cf) * frac;
  var dtArr = nowTs - entry.since;
  var dur = stepTicks === 1 && dtArr > TICK_MS && dtArr < TICK_MS * 2.2 ? (TICK_MS * 0.5 + dtArr * 0.5) : TICK_MS;
  entry.tick = tick; entry.since = nowTs; entry.duration = dur;
  entry.fx = nx; entry.fy = ny; entry.ff = nf;
  entry.tx = px; entry.ty = py; entry.tf = vf;
  out.rx = nx; out.ry = ny; out.rf = nf;
  return out;
}
function wkFrame(ms){
  if(WK.hand) return;
  wkApplyFrame();
  // Ограничиваем долг FRAME_CATCHUP_MS (как в main-thread) и шлём в Worker только при >= 1 тика,
  // чтобы на 200 FPS не копить многосекундный catch-up и не гонять пустые 0-тиковые пакеты.
  WK.pend = Math.min(WK.pend + ms, FRAME_CATCHUP_MS);
  if(ms > 0) wkPump();
}
// симуляция — на страницу: снимок Worker (и снимки перемотки) → страница; then — когда страница уже ведёт игру
function wkToPage(then, why){
  if(why) WK.stay = why;
  if(!WK.on){ if(then) then(); return; }
  if(WK.hand){ if(then) WK.after.push(then); return; }
  WK.hand = true; WK.after = then ? [then] : [];
  WK.cb = function(d){
    // Кадр, который был в пути при передаче управления, уже забрал события у Worker.
    if(wkApplyFrame()){ rpRecord(); showSync(); }
    mkRestore(d.S);
    var _cld = typeof chkLookDbg !== "undefined" ? chkLookDbg : document.getElementById("chkLookDbg");
    if(_cld && typeof LOOKDBG !== "undefined" && LOOKDBG) LOOKDBG.on = !!_cld.checked;
    if(d.cp){ MK.cps = d.cp.cps; MK.cpMatch = d.cp.m; MK.lastCpTick = d.cp.t; } if(d.dlog) DLOG.by = d.dlog;   // журнал решений — вне снимка, с переходом
    WK.on = false; WK.hand = false; WK.F = null; WK.pend = 0; WK.idle = 0; WK.epoch = -1; WK.seq = 0; WK.resync = false; clockAcc(0);
    var A = WK.after; WK.after = []; A.forEach(function(f){ f(); }); };
  WK.w.postMessage({cmd: "snap", cp: !WK.local, now: nowTs});
}
// режим, которому нужна симуляция на странице (идёт сейчас)
function wkMode(){
  return WARM.on || SANDBOX.on || DEMOV.on || MK.busy || !!MK.cur || (typeof LABV !== "undefined" && LABV.on) ||   // (Scenario Lab) лаборатория — симуляция на странице
    !!(typeof MAPED !== "undefined" && MAPED.on) ||
    ["chkLineups", "chkZoneEdit", "chkZoneAlign", "chkAlign", "chkNavWarp", "chkZoneShape"].some(function(id){ var c = document.getElementById(id); return c && c.checked; });
}
// кадр страницы, пока симуляция на странице: редактор / правка карты — остаться; ни одного режима WK_IDLE_MS — обратно в Worker
function wkPageFrame(dt){
  if(!WK.w || WK.stay || !WK.booted) return;
  var edited = typeof MAPED !== "undefined" && Object.keys(MAPED.src || {}).some(function(k){ return MAPED.src[k] && MAPED.src[k].from === "page"; });
  if(edited || (typeof MAPED !== "undefined" && MAPED.on) || ["chkLineups", "chkZoneEdit", "chkZoneAlign", "chkAlign", "chkNavWarp", "chkZoneShape"].some(function(id){ var c = document.getElementById(id); return c && c.checked; })){
    WK.stay = edited ? "правки карты с этой страницы" : "редактор"; return; }
  if(wkMode()){ WK.idle = 0; return; }
  WK.idle += dt; if(WK.idle < WK_IDLE_MS) return;
  WK.on = true; WK.busy = true; WK.idle = 0; WK.pend = 0; WK.F = null; WK.fresh = false; WK.epoch = -1; WK.seq = 0; WK.resync = false;
  WK.w.postMessage({cmd: "restore", S: mkSnapshot(), cp: {cps: MK.cps, m: MK.cpMatch, t: MK.lastCpTick}, dlog: DLOG.by, now: nowTs});
}
// управление, которое меняет игру: событие задерживается, симуляция переходит на страницу, событие повторяется
function wkCtl(t){ for(; t && t !== document; t = t.parentNode){ if(t.id === "mkItems" || /^(INPUT|SELECT|BUTTON|TEXTAREA)$/.test(t.tagName)) return t; } return null; }
function wkCatch(e){
  if(!WK.on || e.wkAgain) return;
  var t, again;
  if(e.type === "keydown"){ var tg = e.target && e.target.tagName; if(tg === "INPUT" || tg === "TEXTAREA" || tg === "SELECT") return;
    if(!/^(m|M|ь|Ь)$/.test(e.key) || e.ctrlKey || e.metaKey || e.altKey) return;   // M — отметка (src/marks.js); остальные клавиши — показ
    var K = {key: e.key, code: e.code}; again = function(){ var k = new KeyboardEvent("keydown", K); k.wkAgain = true; window.dispatchEvent(k); }; }
  else { t = wkCtl(e.target); if(!t || WK_VIEW.test(t.id || "")) return;
    var tgt = e.target, typ = e.type;
    if(typ === "click") again = function(){ var c = new MouseEvent("click", {bubbles: true, cancelable: true}); c.wkAgain = true; tgt.dispatchEvent(c); };
    else again = function(){ var c = new Event(typ, {bubbles: true}); c.wkAgain = true; tgt.dispatchEvent(c); }; }
  e.preventDefault(); e.stopImmediatePropagation(); wkToPage(again);
}
if(typeof window !== "undefined") window.__wkCatch = wkCatch;   // слушатели — первыми на странице (view/page/markup.html)
// (D6 §8.5) Настройки производительности и независимый планировщик рендера (не влияет на 64 Гц тикрейт и RNG ядра)
var PERF_KEY = "sim-perf-v1";
var PERF_DEF = {fpsCap: "auto", customFps: 144, qual: "balanced", dprCap: "auto", perfHud: false, pip: false, pipSrc: "tactical"};
var PERF_CFG = {fpsCap: "auto", customFps: 144, qual: "balanced", dprCap: "auto", perfHud: false, pip: false, pipSrc: "tactical"};
var PERF_ST = {lastRender: 0, lastHud: 0, dts: [], rDts: [], fps: 0, low1: 0, avgMs: 0, hzEst: 0, capActive: 0};
function perfCfgLoad(){
  try{
    var raw = localStorage.getItem(PERF_KEY);
    if(!raw) return;
    var p = JSON.parse(raw);
    if(!p || typeof p !== "object") return;
    var caps = ["auto","0","30","60","90","120","144","165","200","240","custom"];
    if(caps.indexOf(String(p.fpsCap)) >= 0) PERF_CFG.fpsCap = String(p.fpsCap);
    var cf = +p.customFps;
    if(Number.isFinite(cf) && cf >= 24 && cf <= 360) PERF_CFG.customFps = Math.round(cf);
    if(["performance","balanced","high"].indexOf(p.qual) >= 0) PERF_CFG.qual = p.qual;
    if(["auto","1","1.25","1.5","2"].indexOf(String(p.dprCap)) >= 0) PERF_CFG.dprCap = String(p.dprCap);
    PERF_CFG.perfHud = !!p.perfHud;
    PERF_CFG.pip = !!p.pip;
    if(["tactical","arena_cam","player_cam"].indexOf(p.pipSrc) >= 0) PERF_CFG.pipSrc = p.pipSrc;
  }catch(e){ PERF_CFG = Object.assign({}, PERF_DEF); }
}
function perfCfgSave(){
  try{ localStorage.setItem(PERF_KEY, JSON.stringify(PERF_CFG)); }catch(e){}
}
function perfCapHz(){
  if(PERF_CFG.fpsCap === "auto" || PERF_CFG.fpsCap === "0") return 0;
  if(PERF_CFG.fpsCap === "custom") return Math.max(24, Math.min(360, +PERF_CFG.customFps || 144));
  return Math.max(0, +PERF_CFG.fpsCap || 0);
}
function perfShouldRender(ts){
  var cap = perfCapHz();
  PERF_ST.capActive = cap;
  if(cap <= 0 || !PERF_ST.lastRender) return true;
  var el = ts - PERF_ST.lastRender;
  if(el > 250) return true;   // возврат из фона — рендерим сразу без накопления долга
  return el >= (1000 / cap) - 0.35;
}
function perfSyncQual(qName){
  if(["performance","balanced","high"].indexOf(qName) < 0) return;
  if(!PERF_CFG) return;
  PERF_CFG.qual = qName; perfCfgSave();
  var sq = typeof document !== "undefined" && document.getElementById("selQual");
  if(sq && sq.value !== qName) sq.value = qName;
}
function perfApplyUi(){
  if(typeof document === "undefined") return;
  var sf = document.getElementById("selFpsCap"), rc = document.getElementById("rowFpsCustom"), ic = document.getElementById("inpFpsCustom");
  var sq = document.getElementById("selQual"), sd = document.getElementById("selDprCap"), ch = document.getElementById("chkPerfHud");
  var cp = document.getElementById("chkPip"), sp = document.getElementById("selPipSrc"), ps = document.getElementById("pipSel");
  var hud = document.getElementById("perfHud"), bp = document.getElementById("btnBlastPerf");
  if(sf) sf.value = PERF_CFG.fpsCap;
  if(rc) rc.hidden = PERF_CFG.fpsCap !== "custom";
  if(ic) ic.value = String(PERF_CFG.customFps);
  if(sq) sq.value = PERF_CFG.qual;
  if(sd) sd.value = PERF_CFG.dprCap;
  if(ch) ch.checked = !!PERF_CFG.perfHud;
  if(cp) cp.checked = !!PERF_CFG.pip;
  if(sp) sp.value = PERF_CFG.pipSrc;
  if(ps) ps.value = PERF_CFG.pipSrc;
  if(hud) hud.hidden = !PERF_CFG.perfHud;
  if(bp) bp.classList.toggle("on", !!PERF_CFG.perfHud);
  if(typeof D3 !== "undefined" && typeof D3.setQual === "function" && D3.qual !== PERF_CFG.qual) D3.setQual(PERF_CFG.qual);
  if(typeof D3 !== "undefined") D3.dirty = true;
}
function perfReset(){
  PERF_CFG = Object.assign({}, PERF_DEF);
  perfCfgSave();
  perfApplyUi();
}
function perfRecordRawDt(dt){
  if(!(dt > 0.5 && dt < 250)) return;
  PERF_ST.dts.push(dt);
  if(PERF_ST.dts.length > 120) PERF_ST.dts.shift();
  if(PERF_ST.dts.length >= 20){
    var s = PERF_ST.dts.slice().sort(function(a, b){ return a - b; });
    var p10 = s[Math.floor(s.length * 0.1)];
    if(p10 >= 3.2){
      var rawHz = 1000 / p10, std = [60, 75, 90, 120, 144, 165, 200, 240], bestHz = Math.round(rawHz);
      std.forEach(function(h){ if(Math.abs(rawHz - h) <= h * 0.08) bestHz = h; });
      PERF_ST.hzEst = bestHz;
    }
  }
}
function perfUpdateHud(ts){
  if(PERF_ST.lastRender){
    var rdt = ts - PERF_ST.lastRender;
    if(rdt > 0.5 && rdt < 500){
      PERF_ST.rDts.push(rdt);
      if(PERF_ST.rDts.length > 120) PERF_ST.rDts.shift();
    }
  }
  PERF_ST.lastRender = ts;
  if(ts - PERF_ST.lastHud < 250) return;
  PERF_ST.lastHud = ts;
  if(PERF_ST.rDts.length >= 4){
    var sum = 0; PERF_ST.rDts.forEach(function(v){ sum += v; });
    var avg = sum / PERF_ST.rDts.length;
    var sorted = PERF_ST.rDts.slice().sort(function(a, b){ return b - a; });
    var topK = Math.max(1, Math.min(sorted.length, Math.round(sorted.length * 0.015)));
    var topSum = 0; for(var ti = 0; ti < topK; ti++) topSum += sorted[ti];
    var top1 = topSum / topK;
    PERF_ST.avgMs = +avg.toFixed(1);
    PERF_ST.fps = Math.round(1000 / Math.max(1, avg));
    PERF_ST.low1 = Math.round(1000 / Math.max(1, top1));
  }
  if(typeof document === "undefined") return;
  var note = document.getElementById("perfCapNote");
  var cap = PERF_ST.capActive;
  var capLabel = cap > 0 ? ("cap " + cap + " FPS") : (PERF_CFG.fpsCap === "0" ? "без лимита" : "авто");
  var dispLabel = PERF_ST.hzEst > 0 ? ("~" + PERF_ST.hzEst + " Hz") : "оценка…";
  var wkNote = WK.on ? (" · sim " + (WK_STAT.simTps || 64) + " TPS (W " + (WK_STAT.lastEnc || 0).toFixed(1) + "мс)") : "";
  if(note) note.textContent = "sim 64 Hz · " + capLabel + " · дисплей " + dispLabel + wkNote;
  if(!PERF_CFG.perfHud) return;
  var elF = document.getElementById("phFps"), elL = document.getElementById("phLow1"), elM = document.getElementById("phMs"), elC = document.getElementById("phCap"), elO = document.getElementById("phObs");
  if(elF) elF.textContent = PERF_ST.fps ? String(PERF_ST.fps) : "—";
  if(elL) elL.textContent = PERF_ST.low1 ? String(PERF_ST.low1) : "—";
  if(elM) elM.textContent = PERF_ST.avgMs ? (PERF_ST.avgMs.toFixed(1) + " мс") : "— мс";
  if(elC) elC.textContent = "sim 64 Hz · " + capLabel + (PERF_ST.hzEst && PERF_ST.fps && cap === 0 && PERF_ST.fps <= PERF_ST.hzEst + 2 ? " (дисплей)" : "") + wkNote;
  if(elO && typeof OBS_DIR !== "undefined") elO.textContent = OBS.on ? ("Режиссёр [" + OBS_DIR.mode + "]: " + OBS_DIR.reason) : "Ручная камера";
}
function perfBindUi(){
  if(typeof document === "undefined") return;
  perfCfgLoad();
  var onCh = function(id, fn){ var e = document.getElementById(id); if(e) e.addEventListener("change", fn); };
  onCh("selFpsCap", function(){ PERF_CFG.fpsCap = this.value; perfCfgSave(); perfApplyUi(); });
  onCh("inpFpsCustom", function(){ var v = +this.value || 144; PERF_CFG.customFps = Math.max(24, Math.min(360, Math.round(v))); perfCfgSave(); perfApplyUi(); });
  onCh("selQual", function(){ PERF_CFG.qual = this.value; perfCfgSave(); perfApplyUi(); });
  onCh("selDprCap", function(){ PERF_CFG.dprCap = this.value; perfCfgSave(); perfApplyUi(); });
  onCh("chkPerfHud", function(){ PERF_CFG.perfHud = !!this.checked; perfCfgSave(); perfApplyUi(); });
  onCh("chkPip", function(){ PERF_CFG.pip = !!this.checked; perfCfgSave(); perfApplyUi(); });
  onCh("selPipSrc", function(){ PERF_CFG.pipSrc = this.value; perfCfgSave(); perfApplyUi(); });
  onCh("pipSel", function(){ PERF_CFG.pipSrc = this.value; perfCfgSave(); perfApplyUi(); });
  var pc = document.getElementById("pipClose"); if(pc) pc.addEventListener("click", function(){ PERF_CFG.pip = false; perfCfgSave(); perfApplyUi(); });
  var pr = document.getElementById("btnPerfReset"); if(pr) pr.addEventListener("click", perfReset);
  var bp = document.getElementById("btnBlastPerf"); if(bp) bp.addEventListener("click", function(){ PERF_CFG.perfHud = !PERF_CFG.perfHud; perfCfgSave(); perfApplyUi(); });
  perfApplyUi();
}
function frame(ts){
  try{ frameBody(ts); }catch(e){ showFatal(e); }
  requestAnimationFrame(frame);
}
function frameBody(ts){
  nowTs = ts; frameWrapR = null; wrapRect();
  if(typeof zoneDangerSync === "function") zoneDangerSync();   // (Р3.4) правка карты при остановленной игре — таблица для рисования
  var dt = clockFrameDt(ts);
  perfRecordRawDt(dt);
  if(WK.on && !WK.hand && wkMode()){ if(!WK.fresh) wkToPage(); else if(!WK.busy) WK.on = false; }   // (Р5.2) режим без кнопки (разминка при загрузке): Worker ещё не играл — состояние то же, снимок не нужен
  var _didTick = false;
  if(WK.on){ wkFrame(paused || rpHold() ? 0 : Math.min(dt, FRAME_CATCHUP_MS)); }   // (Р5.2) симуляция в Worker: время — туда, кадр — оттуда (повтор клатча ждёт — как ниже)
  else if(!paused && WARM.on){ var wdt = Math.min(0.1, dt/1000); if(warmTick(wdt, Math.random, warmFoe)) warmShow(false); clockAcc(0); }
  else if(!paused){
    // (v397, М146) догонять не больше FRAME_CATCHUP_MS за кадр: после скрытой вкладки или долгого кадра цикл раньше считал все
    // пропущенные тики разом (минута вкладки в фоне = ~3800 тиков в одном кадре — страница вставала на секунды, а следующий кадр
    // снова долгий — «снежный ком»). Теперь игра в такой момент идёт медленнее реального времени. Тики те же — игра не меняется
    clockAcc(accumulator + Math.min(dt, FRAME_CATCHUP_MS) * (LABV.on ? LABV.rate : 1));   // (Scenario Lab) скорость просмотра ×0,5…×4 — только в лаборатории
    // (v459) повтор клатча не успел до конца закупки — игра ждёт (те же тики потом, исход тот же)
    if(rpHold()) clockAcc(0);
    while(accumulator >= TICK_MS){ stepTick(); _didTick = true; if(LABV.on) labRecTick(); rpRecord(); clockAcc(accumulator - TICK_MS); }   // (Scenario Lab + тиковый Replay) запись на каждом тике
    mkAfterTicks(); labFrame();
  }
  if(!_didTick) rpRecord();   // (v459) запись для повтора клатча — только читает
  var _bpSync = typeof document !== "undefined" ? document.getElementById("btnPause") : null;
  if(_bpSync && _bpSync.classList.contains("active") !== !!paused && typeof mkPauseLabel === "function") mkPauseLabel();
  if(perfShouldRender(ts)){
    if(!rpFrame(ts) && !tsFrame(ts)){   // идёт повтор клатча или сцена паузы — они рисуют экран сами
      obsFrame(ts);
      // (v573) 3D включён — 2D-кадр без растра (табло, панели, киллфид — как обычно), поверх — 3D; выключен — как было
      if(typeof D3 !== "undefined" && D3.on && D3.gl){ d3Draw2D(); d3Frame(); }
      else { draw(); obsOverlay(); }
      miniDraw();
      if(typeof pipRender === "function") pipRender(ts);
    }
    perfUpdateHud(ts);
  }
  sndFireTick();   // (v333) после применения кадра: петля огня живёт до его исчезновения
  showSync();   // (15.11, перестройка) показ того, что симуляция отметила: войс, консоль, карточка, кнопка разминки
  if(!WK.on) wkPageFrame(dt);   // в снимок при возврате не попадают уже показанные события
  frameWrapR = null;   // вне кадра (клики, перемотка) — читать заново
}
// (15.11, перестройка: показ отдельно) перенесено из highlights — кнопки и ползунки живут в показе
// ползунок «хайлайты» (меню «Инструменты»): шанс в процентах на дуэль; сразу в игре, хранится в браузере
(function(){ if(typeof document === "undefined") return; var r = document.getElementById("hlP"), v = document.getElementById("hlPv"); if(!r) return;
  var show = function(){ v.textContent = Math.round(HL.p*100) + "%"; };
  r.value = Math.round(HL.p*100); show();
  r.addEventListener("input", function(){ HL.p = (+r.value || 0)/100; show(); try{ localStorage.setItem(HL_KEY, JSON.stringify({p: HL.p})); }catch(e){} });
})();
document.getElementById("btnFreshMatch").addEventListener("click", function(){ var n = Math.max(1, parseInt(document.getElementById("inpMatchNum").value, 10) || 1); var sel = document.getElementById("selSeries"), bo = sel ? +sel.value : 3; if(bo !== SERIES.bo || seriesDone()) seriesNew(bo); var cw = document.getElementById("chkWarm"); if(cw && !cw.checked) freshMatch(n); else { warmStart(n, Math.random); warmShow(true); } clockPause(false); var bp = document.getElementById("btnPause"); if(bp){ bp.textContent = "Пауза"; bp.classList.remove("active"); } logEvent("Матч №"+n+" с чистого листа (воспроизводимый)", true); });
setInterval(function(){ var el = document.getElementById("matchTick"); if(el) el.textContent = "матч "+matchNum+" · тик "+tick; }, 250);
// (Р5.2; Р8-решение владельца 27.11) режим симуляции: ?worker=1 — Worker; ?local=1 — процесс Node (Р5.4); ?worker=0 — главный поток; без
// параметра — Worker, если страница собрана с ним по умолчанию (simCore data-default, страницы для игроков); Worker недоступен — главный поток
(function(){ var q = /[?&]worker=([01])/.exec(location.search), el = document.getElementById("simCore");   // без общих переменных: снимок не меняется
  if(q && q[1] === "1") wkStart();
  else if(/[?&]local=1/.test(location.search)) wkLocal();
  else if(!q && el && el.getAttribute("data-default") === "1") wkStart(); })();
coreLoadEnd();   // (Р5, 26.11) конец загрузки ядра — на прежнем месте (после настроек страницы, до разминки): BOT_INIT, MK_LOAD (engine/match/round.js)
perfBindUi();
navWarnShow();   // (Р8, 27.11) баннер связности навмеша — по расчёту ядра (navLinkCheck в coreLoadEnd)
window.__ev=function(src){return eval(src);};
/*@@WARM_AUTO@@*/
requestAnimationFrame(frame);

// (v256) меню «Слои» и «Инструменты»: открыто одно, закрываются кликом мимо и Esc
(function(){
  var dds = Array.prototype.slice.call(document.querySelectorAll("#topbar details.dd"));
  dds.forEach(function(d){ d.addEventListener("toggle", function(){ if(d.open) dds.forEach(function(o){ if(o !== d) o.open = false; }); }); });
  document.addEventListener("mousedown", function(e){ dds.forEach(function(d){ if(d.open && !d.contains(e.target)) d.open = false; }); });
  document.addEventListener("keydown", function(e){ if(e.key === "Escape") dds.forEach(function(d){ d.open = false; }); });
})();
document.getElementById("btnPause").addEventListener("click", function(){
  clockPause(!paused);
  if(typeof mkPauseLabel === "function") mkPauseLabel();
  else {
    this.textContent = paused ? "Продолжить" : "Пауза";
    this.classList.toggle("active", paused);
    var bp = document.getElementById("btnBlastPause");
    if(bp){ bp.textContent = paused ? "Продолжить" : "Пауза"; bp.classList.toggle("active", paused); }
  }
  if(typeof LABV !== "undefined" && LABV.on && typeof labBar === "function") labBar();
  if(typeof D3 !== "undefined") D3.dirty = true;
});
window.addEventListener("keydown", function(e){
  if(e.code !== "Space" || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if(typeof D3 !== "undefined" && D3.player) return;
  var tag = (e.target && e.target.tagName) || "";
  if(/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(tag)) return;
  e.preventDefault();
  var bp0 = document.getElementById("btnPause");
  if(bp0) bp0.click();
});

document.getElementById("btnExportProject").addEventListener("click", function(){
  // всё состояние, которое живёт только в localStorage этого браузера
  var box = document.getElementById("projectExportBox");
  if(box.style.display === "block"){ box.style.display = "none"; return; }
  var data = {
    walls: WALL_POLYS,
    navAnchors: navAnchors,
    userZones: USER_ZONES.map(function(z){ return { name:z.name, kind:z.kind, points: zoneObjAbsPoints(z).map(function(p){ return {x:Math.round(p.x*10)/10, y:Math.round(p.y*10)/10}; }) }; }),
    navTransform: navTransform,
    zoneLayer: zoneLayer,
    zoneNames: ZONE_NAMES,
    lineups: USER_LINEUPS,
    zoneShapes: ZONE_SHAPES,
    oppProfile: OPP,
    builtinOff: BUILTIN_OFF
  };
  var ta = document.getElementById("projectExportArea");
  ta.value = JSON.stringify(data);
  box.style.display = "block";
  ta.focus(); ta.select();
  try{ document.execCommand("copy"); }catch(e){}
});

document.getElementById("btnRestartRound").addEventListener("click", function(){
  // manual escape hatch for stuck bots — resetRound() doesn't care what
  // roundState was (live/ending), it just respawns everyone and sets "live"
  logEvent("Раунд "+roundNum+" сброшен вручную");
  resetRound();
  draw();
});

// (Волна 5) Автосохранение текущего матча в IndexedDB + якорь в localStorage с проверкой MK_BUILD_SHA
(function(){
  if(typeof window === "undefined" || typeof document === "undefined" || typeof indexedDB === "undefined") return;
  if(/[?&](lab|test|nosave|demo|sandbox)(=|&|$)/i.test(location.search || "")) return;
  var bar = document.getElementById("autosaveBar");
  var infoEl = document.getElementById("asInfo");
  var btnResume = document.getElementById("btnAutosaveResume");
  var btnNew = document.getElementById("btnAutosaveNew");
  var btnClose = document.getElementById("btnAutosaveClose");
  if(!bar || !infoEl) return;
  var mapKey = (typeof MAP !== "undefined" && MAP && MAP.name) ? String(MAP.name) : "default";
  var buildSha = typeof MK_BUILD_SHA !== "undefined" ? String(MK_BUILD_SHA) : "";
  var DB_NAME = "sim-cs2-autosave", STORE = "saves", META_KEY = "sim_cs2_as_meta_" + mapKey;
  var dbP = null, asReady = false, cancelled = false, pausedByBoot = false;
  var lastWorkerSnap = null, lastSaveAt = 0, lastSavedRound = -1;

  function validMeta(m){
    return !!(m && m.map === mapKey && m.buildSha === buildSha && typeof m.tick === "number" && m.tick > 0 && !m.seriesDone);
  }
  function openDb(){
    if(dbP) return dbP;
    dbP = new Promise(function(resolve){
      try{
        var req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = function(ev){
          var db = ev.target.result;
          if(!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, {keyPath: "map"});
        };
        req.onsuccess = function(ev){ resolve(ev.target.result); };
        req.onerror = function(){ resolve(null); };
      }catch(e){ resolve(null); }
    });
    return dbP;
  }
  function idbGet(){
    return openDb().then(function(db){
      if(!db) return null;
      return new Promise(function(resolve){
        try{
          var tx = db.transaction(STORE, "readonly");
          var rq = tx.objectStore(STORE).get(mapKey);
          rq.onsuccess = function(){ resolve(rq.result || null); };
          rq.onerror = function(){ resolve(null); };
        }catch(e){ resolve(null); }
      });
    });
  }
  function idbPut(rec){
    return openDb().then(function(db){
      if(!db) return;
      try{
        var tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).put(rec);
      }catch(e){}
    });
  }
  function idbDel(){
    try{ localStorage.removeItem(META_KEY); }catch(e){}
    return openDb().then(function(db){
      if(!db) return;
      try{
        var tx = db.transaction(STORE, "readwrite");
        tx.objectStore(STORE).delete(mapKey);
      }catch(e){}
    });
  }
  function showBar(rec){
    infoEl.textContent = "Матч №" + (rec.matchNum || 1) + " · Раунд " + (rec.roundNum || 1) + " (" + (rec.scoreT || 0) + ":" + (rec.scoreCT || 0) + ") · тик " + (rec.tick || 0);
    bar.hidden = false;
  }
  function hideBar(){ bar.hidden = true; }
  function inSpecMode(){
    return (typeof SANDBOX !== "undefined" && SANDBOX.on) ||
           (typeof DEMOV !== "undefined" && DEMOV.on) ||
           (typeof LABV !== "undefined" && LABV.on) ||
           !!(typeof MAPED !== "undefined" && MAPED.on);
  }
  function canSaveNow(){
    return asReady && !(typeof WARM !== "undefined" && WARM.on) && !inSpecMode() && !wkMode() &&
      tick > 0 && !(typeof seriesDone === "function" && seriesDone());
  }
  function buildRecord(S, meta, tVal, packedIn){
    var mTick = tVal != null ? tVal : tick;
    var packed = packedIn != null ? packedIn : (typeof mkPack === "function" ? mkPack(S) : null);
    return {
      map: mapKey, buildSha: buildSha, tick: mTick,
      matchNum: meta.matchNum, roundNum: meta.roundNum,
      scoreT: meta.scoreT, scoreCT: meta.scoreCT,
      roundState: meta.roundState, seriesDone: !!meta.seriesDone,
      savedAt: Date.now(), packed: packed, S: packed ? null : S
    };
  }
  function persistMetaSync(rec){
    if(!rec || !(rec.tick > 0) || rec.seriesDone) return;
    try{
      localStorage.setItem(META_KEY, JSON.stringify({
        map: rec.map, buildSha: rec.buildSha, tick: rec.tick,
        matchNum: rec.matchNum, roundNum: rec.roundNum,
        scoreT: rec.scoreT, scoreCT: rec.scoreCT,
        seriesDone: rec.seriesDone, savedAt: rec.savedAt
      }));
    }catch(e){}
  }
  function persistRecord(rec, immediate){
    if(!rec || !(rec.tick > 0) || rec.seriesDone) return;
    persistMetaSync(rec);
    if(immediate){ idbPut(rec); return; }
    var doPut = function(){ idbPut(rec); };
    if(typeof requestIdleCallback === "function") requestIdleCallback(doPut, {timeout: 400});
    else setTimeout(doPut, 0);
  }
  WK.onAutosave = function(d){
    if(!asReady || !d || !(d.packed || d.S) || !d.meta) return;
    lastWorkerSnap = {packed: d.packed || null, S: d.packed ? null : d.S, meta: d.meta, tick: d.tick};
    if(d.meta.seriesDone){ idbDel(); return; }
    if(d.tick > 0 && !(typeof WARM !== "undefined" && WARM.on) && !inSpecMode() && !wkMode()){
      persistRecord(buildRecord(d.S, d.meta, d.tick, d.packed), false);
    }
  };
  var bgSavePend = false;
  function triggerSave(force){
    if(!canSaveNow()) return;
    var now = Date.now();
    if(!force && now - lastSaveAt < 12000 && roundNum === lastSavedRound) return;
    lastSaveAt = now; lastSavedRound = roundNum;
    if(WK.on && !WK.local && WK.w){
      if(!WK.hand && WK.booted) WK.w.postMessage({cmd: "autosave", now: nowTs});
      return;
    }
    if(!WK.on && typeof mkSnapshot === "function"){
      if(force){
        var S0 = mkSnapshot();
        var meta0 = {matchNum: matchNum, roundNum: roundNum, scoreT: score.T, scoreCT: score.CT, roundState: roundState, seriesDone: typeof seriesDone === "function" ? !!seriesDone() : false};
        persistRecord(buildRecord(S0, meta0, tick), true);
        return;
      }
      if(bgSavePend) return;
      bgSavePend = true;
      var runBg = function(){
        bgSavePend = false;
        if(!canSaveNow()) return;
        var S = mkSnapshot();
        var meta = {matchNum: matchNum, roundNum: roundNum, scoreT: score.T, scoreCT: score.CT, roundState: roundState, seriesDone: typeof seriesDone === "function" ? !!seriesDone() : false};
        persistRecord(buildRecord(S, meta, tick), false);
      };
      if(typeof requestIdleCallback === "function") requestIdleCallback(runBg, {timeout: 400});
      else setTimeout(runBg, 0);
    }
  }
  function flushOnLeave(){
    if(!canSaveNow()) return;
    if(!WK.on && typeof mkSnapshot === "function"){
      var S = mkSnapshot();
      var meta = {matchNum: matchNum, roundNum: roundNum, scoreT: score.T, scoreCT: score.CT, roundState: roundState, seriesDone: typeof seriesDone === "function" ? !!seriesDone() : false};
      persistRecord(buildRecord(S, meta, tick), true);
    } else if(WK.on){
      if(lastWorkerSnap && (lastWorkerSnap.packed || lastWorkerSnap.S) && lastWorkerSnap.meta && !lastWorkerSnap.meta.seriesDone){
        persistRecord(buildRecord(lastWorkerSnap.S, lastWorkerSnap.meta, lastWorkerSnap.tick, lastWorkerSnap.packed), true);
      }
      if(!WK.local && WK.w && !WK.hand && WK.booted) WK.w.postMessage({cmd: "autosave", now: nowTs});
    }
  }

  try{
    var rawA = localStorage.getItem(META_KEY);
    if(rawA){
      var anc = JSON.parse(rawA);
      if(validMeta(anc)){ pausedByBoot = true; if(typeof clockPause === "function") clockPause(true); }
    }
  }catch(e){}

  idbGet().then(function(rec){
    if(cancelled || inSpecMode()){
      if(pausedByBoot && typeof clockPause === "function") clockPause(false);
      asReady = true; return;
    }
    if(!rec || !validMeta(rec) || !(rec.packed || rec.S)){
      if(pausedByBoot && typeof clockPause === "function"){ clockPause(false); if(typeof mkPauseLabel === "function") mkPauseLabel(); }
      asReady = true; return;
    }
    function applySaved(){
      if(cancelled || inSpecMode()){ asReady = true; return; }
      var snapObj = rec.packed && typeof mkUnpack === "function" ? mkUnpack(rec.packed) : rec.S;
      if(!snapObj){ asReady = true; return; }
      if(typeof warmEnd === "function" && typeof WARM !== "undefined" && WARM.on) warmEnd();
      if(typeof warmShow === "function") warmShow(false);
      if(typeof mkRestore === "function") mkRestore(snapObj);
      if(typeof clockAcc === "function") clockAcc(0);
      if(typeof clockPause === "function") clockPause(true);
      if(typeof mkPauseLabel === "function") mkPauseLabel();
      if(typeof frameResetDelta === "function") frameResetDelta();
      if(typeof renderVoice === "function") renderVoice();
      if(typeof logRender === "function") logRender();
      if(typeof renderFeed === "function") renderFeed();
      if(typeof draw === "function") draw();
      lastSavedRound = rec.roundNum || roundNum;
      lastWorkerSnap = {S: snapObj, meta: {matchNum: rec.matchNum, roundNum: rec.roundNum, scoreT: rec.scoreT, scoreCT: rec.scoreCT, roundState: rec.roundState, seriesDone: !!rec.seriesDone}, tick: rec.tick};
      showBar(rec);
      asReady = true;
    }
    if(WK.on) wkToPage(applySaved);
    else applySaved();
  });

  if(btnResume) btnResume.addEventListener("click", function(){
    hideBar();
    if(typeof clockPause === "function") clockPause(false);
    if(typeof mkPauseLabel === "function") mkPauseLabel();
  });
  if(btnNew) btnNew.addEventListener("click", function(){
    cancelled = true; hideBar(); idbDel(); lastWorkerSnap = null; lastSavedRound = -1;
    var bf = document.getElementById("btnFreshMatch");
    if(bf) bf.click();
  });
  if(btnClose) btnClose.addEventListener("click", function(){ hideBar(); });
  var bfEl = document.getElementById("btnFreshMatch");
  if(bfEl) bfEl.addEventListener("click", function(){
    cancelled = true; hideBar(); idbDel(); lastWorkerSnap = null; lastSavedRound = -1;
  });
  ["btnSandbox", "btnDemoView"].forEach(function(bid){
    var el = document.getElementById(bid);
    if(el) el.addEventListener("click", function(){ if(!bar.hidden) hideBar(); });
  });

  setInterval(function(){
    if(!bar.hidden && typeof paused !== "undefined" && !paused) hideBar();
    if(typeof seriesDone === "function" && seriesDone()){ if(asReady) idbDel(); return; }
    triggerSave(false);
  }, 1000);

  document.addEventListener("visibilitychange", function(){ if(document.hidden) flushOnLeave(); });
  window.addEventListener("pagehide", flushOnLeave);
})();

})();
