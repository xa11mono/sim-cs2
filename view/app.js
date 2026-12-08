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
  src.connect(fl); fl.connect(gn); gn.connect(SND.master); src.start(t0); return true;
}
var SND_R = {step:600, shot:2000, awp:2600, nade:1500, bomb:1200};   // (v326) дальше слышно
function sndInit(){
  if(SND.ctx) return;
  var C = window.AudioContext || window.webkitAudioContext; if(!C) return;
  SND.ctx = new C(); SND.master = SND.ctx.createGain(); SND.master.gain.value = SND.vol != null ? SND.vol : 0.85;
  // (v469, п.11 владельца 29.10: «когда много звуков в один момент — сильный перегруз») за 50 мс могло сойтись до ~18 звуков (SND_CAP), их сумма
  // шла прямо в выход громкостью 0,85 и обрезалась (клиппинг). Теперь общий канал — через компрессор-ограничитель: тихие звуки как были,
  // пики прижимаются, а не обрезаются. Числа — обычные для ограничителя (порог −10 дБ, сильное сжатие, быстрая атака) — проектные
  var lim = SND.ctx.createDynamicsCompressor ? SND.ctx.createDynamicsCompressor() : null;
  if(lim){ lim.threshold.value = -10; lim.knee.value = 6; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.15; SND.master.connect(lim); lim.connect(SND.ctx.destination); }
  else SND.master.connect(SND.ctx.destination);   // (v325) громче по просьбе владельца; (v326) соединение с колонками было закомментировано по ошибке — звука не было вовсе
  var len = SND.ctx.sampleRate, buf = SND.ctx.createBuffer(1, len, SND.ctx.sampleRate), d = buf.getChannelData(0), sd = 12345;
  for(var i=0;i<len;i++){ sd = (sd*1103515245 + 12345) & 0x7fffffff; d[i] = sd/0x3fffffff - 1; }
  SND.noise = buf;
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
function sndNoise(g, dur, type, f, q, delay){
  var c = SND.ctx, t0 = c.currentTime + (delay||0), src = c.createBufferSource(); src.buffer = SND.noise;
  var fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1;
  var gn = c.createGain(); gn.gain.setValueAtTime(g, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  src.connect(fl); fl.connect(gn); gn.connect(SND.master); src.start(t0, Math.random()*0.5); src.stop(t0 + dur + 0.02);
}
function sndTone(g, dur, f, type, delay, f2){
  var c = SND.ctx, t0 = c.currentTime + (delay||0), o = c.createOscillator(); o.type = type || "sine"; o.frequency.setValueAtTime(f, t0);
  if(f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
  var gn = c.createGain(); gn.gain.setValueAtTime(g, t0); gn.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  o.connect(gn); gn.connect(SND.master); o.start(t0); o.stop(t0 + dur + 0.02);
}
function sndStep(x, y){   // (v327) шаг как в CS — «тук-тук» пяткой и носком по камню: два коротких щелчка + глухой стук (было 500 Гц и тихо — не слышно)
  var g = sndGain(x, y, SND_R.step, "step"); if(!g) return;
  var sk = "step_0" + (1 + Math.floor(Math.random()*8)); if(sndPlay(sk, 0.9*g, SND.far)) return;   // (v331) запись шага по бетону
  sndNoise(0.75*g, 0.03, "bandpass", 1600, 1.5); sndTone(0.4*g, 0.05, 160, "triangle", 0, 80);
  sndNoise(0.5*g, 0.025, "bandpass", 2100, 1.5, 0.07);
}
// (v552, владелец 11.11: «звука подъёма по лестнице нету») перекладина лестницы — записи владельца (v553, 11.11), без них — синтез; свой лимит («other»), не теряется среди шагов бегущих. Только показ
function sndLadder(x, y){
  var g = sndGain(x, y, SND_R.step*1.2, "other"); if(!g) return;
  var key = sndRec("ladder", 0); if(key && sndPlay(key, 0.9*g, SND.far)) return;   // (v553) записи владельца ladder_1…5 (data/sounds/extra); нет — синтез
  sndTone(0.5*g, 0.09, 620, "square", 0, 540); sndTone(0.3*g, 0.12, 1240, "triangle", 0.005, 1100);
  sndNoise(0.35*g, 0.04, "bandpass", 3200, 4);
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
  var g = sndGain(x, y, SND_R.step*1.6, kind === "land" ? "land" : "other"); if(!g) return;   // (v335) приземление — свой лимит, не «три ближайших бегущих»
  var base = {reload:"b_reload", draw:"b_draw", jump:"b_jump", land:"b_land", burn:"b_burn", kevlar:"b_kevlar", body:"b_body", hshelm:"b_hshelm", hs:"b_hs"}[kind];
  var key = base && sndRec(base, 0);
  if(key && sndPlay(key, (kind === "land" ? 1.0 : 0.7)*g, SND.far)) return;
  if(kind === "reload"){ sndNoise(g*0.22, 0.065, "bandpass", 2100, 0.8); sndNoise(g*0.19, 0.045, "bandpass", 3100, 1.1, 0.19); }
  else if(kind === "draw") sndNoise(g*0.16, 0.07, "bandpass", 1700, 1.1);
  else if(kind === "jump") sndNoise(g*0.14, 0.05, "lowpass", 650, 0.8);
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
var SND_GUN = {
  rifle:  {crack:0.30, cf:2200, body:0.32, bf:150, tail:0.16, tl:0.35},
  ak:     {crack:0.30, cf:1800, body:0.40, bf:120, tail:0.18, tl:0.40},
  pistol: {crack:0.26, cf:2800, body:0.18, bf:220, tail:0.08, tl:0.20},
  deagle: {crack:0.34, cf:2000, body:0.40, bf:110, tail:0.18, tl:0.45},
  smg:    {crack:0.22, cf:2600, body:0.20, bf:190, tail:0.08, tl:0.22},
  awp:    {crack:0.40, cf:1600, body:0.55, bf:90,  tail:0.26, tl:0.80},
  sil:    {crack:0.10, cf:3200, body:0.12, bf:260, tail:0.03, tl:0.10}
};
function sndShot(w, x, y){
  var k = (w && w.key) || "", awp = k === "AWP", g = sndGain(x, y, awp ? SND_R.awp : SND_R.shot, "shot"); if(!g) return;
  var P = w && w.silenced ? SND_GUN.sil : awp ? SND_GUN.awp : /AK|GALIL/.test(k) ? SND_GUN.ak : /DEAGLE|R8/.test(k) ? SND_GUN.deagle :
          /USP|GLOCK|P2000|P250|FIVE|TEC|CZ|DUAL/.test(k) ? SND_GUN.pistol : /MP|MAC|UMP|P90|BIZON/.test(k) ? SND_GUN.smg : SND_GUN.rifle;
  g *= 0.6;   // общий уровень выстрелов — ниже шагов не опускается, но не оглушает
  var rk = sndRec(k, SND.far); if(rk && sndPlay(rk, 0.9*g, SND.far > 0.55 ? 0 : SND.far)) return;   // (v331) есть запись — она (дальняя уже глухая)
  sndNoise(P.crack*1.4*g, 0.004, "highpass", 5000, 0.7);
  sndNoise(P.crack*g, 0.05, "bandpass", P.cf, 0.9);
  sndTone(P.body*g, 0.09, P.bf, "sine", 0, P.bf*0.45);
  sndNoise(P.tail*g, P.tl, "lowpass", 600, 0.5, 0.02);
}
function sndNade(type, x, y){
  var g = sndGain(x, y, SND_R.nade); if(!g) return;
  var rt = (type === "inc" && !SND.buf.n_inc) ? "molly" : type;
  var rec = type === "extinguish" ? "n_extinguish" : sndRec("n_" + rt, SND.far);   // (v331) n_smoke, n_flash, n_he, n_molly, n_throw, n_bounce
  if(rec && sndPlay(rec, (type === "throw" || type === "bounce" ? 0.6 : 1)*g, SND.far > 0.55 ? 0 : SND.far)) return;
  if(type === "smoke"){ sndTone(0.2*g, 0.05, 900, "square"); sndNoise(0.35*g, 1.6, "highpass", 2500, 0.5, 0.03); }
  else if(type === "flash"){ sndNoise(0.8*g, 0.12, "highpass", 1500, 0.7); sndTone(0.12*g, 1.2, 3200, "sine", 0.05); }
  else if(type === "he"){ sndNoise(1.0*g, 0.7, "lowpass", 300, 0.8); sndTone(0.6*g, 0.5, 70, "sine", 0, 35); }
  else if(type === "molly" || type === "inc"){ sndTone(0.25*g, 0.12, 2400, "triangle", 0, 1800); sndNoise(0.5*g, 0.9, "bandpass", 900, 0.5, 0.05); }
  else if(type === "throw"){ sndNoise(0.15*g, 0.12, "bandpass", 700, 2); }
  else if(type === "bounce"){ sndTone(0.15*g, 0.04, 1300, "triangle"); }
}
function sndBomb(kind, x, y){
  var g = sndGain(x, y, SND_R.bomb); if(!g) return;
  // (v331) записи: c4_beep, c4_key1..7, c4_initiate, c4_disarmstart, c4_disarmfinish, c4_explode; нет записи — синтез
  var R = {beep:"c4_beep", planted:"c4_initiate", defuse:"c4_disarmstart", defused:"c4_disarmfinish", boom:"c4_explode", final:"c4_final"}[kind];   // (v553) final — запись владельца «бомба вот-вот взорвётся»
  if(R && sndPlay(R, (kind === "beep" ? 0.7 : 0.9)*g, SND.far)) return;
  if(kind === "beep") sndTone(0.25*g, 0.09, 2800, "sine");
  else if(kind === "plant"){ var rk = !!SND.buf.c4_key1; for(var i=0;i<7;i++){ if(!rk || !sndPlay("c4_key"+(i+1), 0.8*g, SND.far, i*0.32)) sndTone(0.18*g, 0.07, 1500 + (i%3)*250, "square", i*0.32); } }
  else if(kind === "planted") sndTone(0.3*g, 0.3, 2000, "sine", 0, 1600);
  else if(kind === "defuse"){ sndNoise(0.3*g, 0.06, "bandpass", 3000, 2); for(var j=0;j<4;j++) sndTone(0.12*g, 0.04, 2200, "square", 0.15 + j*0.12); }
  else if(kind === "boom"){ sndNoise(1.0*g, 2.2, "lowpass", 220, 0.6); sndTone(0.8*g, 1.4, 55, "sine", 0, 25); }
  else if(kind === "defused") sndTone(0.25*g, 0.5, 1200, "sine", 0, 2400);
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
    var go = function(){ sndTone(0.35, 0.12, 880, "sine"); sndTone(0.35, 0.12, 1320, "sine", 0.13); };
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
  var x = typeof E[5] === "number" ? Math.round(E[5]/16) : (E[5] && typeof E[5].x === "number" ? Math.round(E[5].x/16) : 0);
  var y = typeof E[6] === "number" ? Math.round(E[6]/16) : (E[5] && typeof E[5].y === "number" ? Math.round(E[5].y/16) : 0);
  var k = rk + ":" + E[2] + ":" + E[1] + ":" + x + ":" + y;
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
      else if(E[0] === "roundCard") showRoundCard(E[1], E[2], E[3]);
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
var WK = {on: false, w: null, F: null, busy: false, pend: 0, cb: null, hand: false, after: [], stay: "", idle: 0, local: false, fresh: true, epoch: -1, seq: 0, resync: false};
var WK_IDLE_MS = 1000;   // проектное число: пауза без режимов до возврата в Worker (чтобы цепочка «кнопка → режим» не возвращалась на полпути)
var WK_VIEW = /^(chk(Los|Tracers|Sound|Calls|Roam|Paths|Prob|Why|LookDbg|TeamDbg|Outline|Walls|Heights|Cover|Wallbang|Vis|Zones|Points|Danger|Navmesh|Portals|Rp|PerfHud|Pip)|btnPause|inpMatchNum|inpFpsCustom|selRp|selHud|selFpsCap|selQual|selDprCap|selPipSrc|pipSel|pipClose|btnModeStd|btnModeBlast|btnBlastExit|btnBlastPause|btnBlastPerf|chkBlastAds|btnSnd|sndVol|btnObs|btnObsMap|btn3d|v3[A-Za-z]+|btnExportProject|btnPerfReset|btnMarks|mkLX|mkX)$/;
// хранилище браузера (настройки и правки, которые ядро читает при загрузке) — в Worker то же, что у страницы; запись ядра — странице (ls)
function wkLs(){ var D = {}; try{ for(var i = 0; i < localStorage.length; i++){ var k = localStorage.key(i); D[k] = localStorage.getItem(k); } }catch(e){} return D; }
function wkMsg(d){
  if(d.ls){ (Array.isArray(d.ls[0]) ? d.ls : [d.ls]).forEach(function(p){ try{ if(p[1] === null) localStorage.removeItem(p[0]); else localStorage.setItem(p[0], p[1]); }catch(e){} }); if(!d.F && !d.S && !d.B) return; }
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
  WK.F = d.F; WK.busy = false;
}
// (Р5.2) замер передачи кадров: байт на кадр, мс упаковки (Worker), распаковки и применения (страница); длинная задача по вине передачи —
// распаковка + применение одного кадра дольше 50 мс (порог Long Tasks API)
var WK_STAT = {n: 0, bytes: 0, maxBytes: 0, enc: 0, dec: 0, apply: 0, maxMs: 0, long: 0};
function wkStat(b, enc, dec){ var S = WK_STAT; S.n++; S.bytes += b; S.maxBytes = Math.max(S.maxBytes, b); S.enc += enc || 0; S.dec += dec; S.lastDec = dec; }
function wkStatApply(ms){ var S = WK_STAT, all = ms + (S.lastDec || 0); S.apply += ms; S.maxMs = Math.max(S.maxMs, all); if(all > 50) S.long++; S.lastDec = 0; }
function wkStart(pre){
  var el = document.getElementById("simCore"); if(!el || typeof Worker === "undefined") return false;
  var ls = "(function(D){ var has = function(k){ return Object.prototype.hasOwnProperty.call(D, k); }; self.localStorage = {getItem: function(k){ return has(k) ? D[k] : null; },\n" +
    "  setItem: function(k, v){ D[k] = String(v); postMessage({ls: [k, String(v)]}); }, removeItem: function(k){ delete D[k]; postMessage({ls: [k, null]}); }}; })(" + JSON.stringify(wkLs()) + ");\n";
  WK.w = new Worker(URL.createObjectURL(new Blob([(pre || "") + ls + el.textContent], {type: "text/javascript"})));
  WK.w.onmessage = function(e){ wkMsg(e.data); };
  WK.w.onerror = function(e){ showFatal(new Error("Worker: " + (e.message || e))); };
  WK.on = true; return true;
}
// (Р5.4, 26.11) локальный режим (?local=1, сервер tools/node/local_server.js): симуляция — процесс Node этого компьютера; тот же интерфейс,
// что у Worker (postMessage / message), поверх HTTP: команда — POST /cmd, ответ — кадр / снимок текстом (mkPack); снимки перемотки не ходят
function wkLocal(){
  var L = {h: [], onmessage: null, addEventListener: function(n, f){ L.h.push(f); }, removeEventListener: function(n, f){ L.h = L.h.filter(function(x){ return x !== f; }); },
    postMessage: function(m){ if(m.S) m = Object.assign({}, m, {S: mkPack(m.S), cp: null, dlog: m.dlog && mkPack(m.dlog)}); else if(m.cp) m = Object.assign({}, m, {cp: null});
      fetch("/cmd", {method: "POST", body: JSON.stringify(m)}).then(function(r){ return r.json(); }).then(function(d){
      var e = {data: {tick: d.tick, F: d.F && mkUnpack(d.F), S: d.S && mkUnpack(d.S), cp: null, dlog: d.dlog && mkUnpack(d.dlog), ls: d.ls}}; if(L.onmessage) L.onmessage(e); L.h.slice().forEach(function(f){ f(e); }); })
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
  wkStatApply(performance.now() - t0);
  return true;
}
function wkFrame(ms){
  if(WK.hand) return;
  wkApplyFrame();
  WK.pend += ms;
  if(ms>0 && !WK.busy && !WK.resync && WK.pend > 0){
    var batch = Math.min(WK.pend, FRAME_CATCHUP_MS);
    WK.pend -= batch; WK.fresh = false;
    wkSend({cmd: "adv", ms: batch, now: nowTs});
  }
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
    mkRestore(d.S); if(d.cp){ MK.cps = d.cp.cps; MK.cpMatch = d.cp.m; MK.lastCpTick = d.cp.t; } if(d.dlog) DLOG.by = d.dlog;   // журнал решений — вне снимка, с переходом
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
  if(!WK.w || WK.stay) return;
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
    var top1 = sorted[0];
    PERF_ST.avgMs = +avg.toFixed(1);
    PERF_ST.fps = Math.round(1000 / Math.max(1, avg));
    PERF_ST.low1 = Math.round(1000 / Math.max(1, top1));
  }
  if(typeof document === "undefined") return;
  var note = document.getElementById("perfCapNote");
  var cap = PERF_ST.capActive;
  var capLabel = cap > 0 ? ("cap " + cap + " FPS") : (PERF_CFG.fpsCap === "0" ? "без лимита" : "авто");
  var dispLabel = PERF_ST.hzEst > 0 ? ("~" + PERF_ST.hzEst + " Hz") : "оценка…";
  if(note) note.textContent = "sim 64 Hz · " + capLabel + " · дисплей " + dispLabel;
  if(!PERF_CFG.perfHud) return;
  var elF = document.getElementById("phFps"), elL = document.getElementById("phLow1"), elM = document.getElementById("phMs"), elC = document.getElementById("phCap"), elO = document.getElementById("phObs");
  if(elF) elF.textContent = PERF_ST.fps ? String(PERF_ST.fps) : "—";
  if(elL) elL.textContent = PERF_ST.low1 ? String(PERF_ST.low1) : "—";
  if(elM) elM.textContent = PERF_ST.avgMs ? (PERF_ST.avgMs.toFixed(1) + " мс") : "— мс";
  if(elC) elC.textContent = "sim 64 Hz · " + capLabel + (PERF_ST.hzEst && PERF_ST.fps && cap === 0 && PERF_ST.fps <= PERF_ST.hzEst + 2 ? " (дисплей)" : "");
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
  if(WK.on){ wkFrame(paused || rpHold() ? 0 : Math.min(dt, FRAME_CATCHUP_MS)); }   // (Р5.2) симуляция в Worker: время — туда, кадр — оттуда (повтор клатча ждёт — как ниже)
  else if(!paused && WARM.on){ var wdt = Math.min(0.1, dt/1000); if(warmTick(wdt, Math.random, warmFoe)) warmShow(false); clockAcc(0); }
  else if(!paused){
    // (v397, М146) догонять не больше FRAME_CATCHUP_MS за кадр: после скрытой вкладки или долгого кадра цикл раньше считал все
    // пропущенные тики разом (минута вкладки в фоне = ~3800 тиков в одном кадре — страница вставала на секунды, а следующий кадр
    // снова долгий — «снежный ком»). Теперь игра в такой момент идёт медленнее реального времени. Тики те же — игра не меняется
    clockAcc(accumulator + Math.min(dt, FRAME_CATCHUP_MS) * (LABV.on ? LABV.rate : 1));   // (Scenario Lab) скорость просмотра ×0,5…×4 — только в лаборатории
    // (v459) повтор клатча не успел до конца закупки — игра ждёт (те же тики потом, исход тот же)
    if(rpHold()) clockAcc(0);
    while(accumulator >= TICK_MS){ stepTick(); if(LABV.on) labRecTick(); clockAcc(accumulator - TICK_MS); }   // (Scenario Lab) запись — только чтение
    mkAfterTicks(); labFrame();
  }
  rpRecord();   // (v459) запись для повтора клатча — только читает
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
  this.textContent = paused ? "Продолжить" : "Пауза";
  this.classList.toggle("active", paused);
  var bp = document.getElementById("btnBlastPause");
  if(bp){ bp.textContent = paused ? "Продолжить" : "Пауза"; bp.classList.toggle("active", paused); }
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

})();
