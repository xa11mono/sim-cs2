// [хозяева: nadeSolve, throwNade] ---------- бросок ----------
// (физика гранат, 30.10.2026) бросок — как у человека: поворот на цель, наклон и сила (ЛКМ / обе / ПКМ), подобранные НАСТОЯЩИМ
// полётом (flight: nadeAim — дуга, стены, крыши, отскоки, запал по геометрии игры, m3NadeTrace кубиком гранаты).
// Куда упадёт и долетит ли — решает только физика: прежние навес по прямой к цели (полёт и рисунок — разные дуги), «дуги под
// потолками» (nadeArc / nadeArcClear: у 62–73 % лайнапов про их дуга шла сквозь геометрию) и «упала на крышу» по точке цели удалены.
// Своя граната кидается, если физика доводит её к цели ближе NADE_AIM_OK ед. игры (флешке — вдвое), лайнап (trusted) — лучшим
// броском, если ближе NADE_AIM_OK × 4 (дальше — отсюда туда стоя не кинуть: у про был разбег / прыжок, данных о нём в лайнапе нет).
var NADE_AIM_OK = 100;   // ед. игры (≈ 40 px радара) — проектное число (ветка nades-v398, В3)
var NADE_AIM_DZ = {smoke: 0, molly: 0, inc: 0, flash: 80, he: 20};   // куда целиться по высоте над полом у цели, ед. (проектные числа, В3)
var FLASH_POP_DZ = 112;   // (v554) ед. над полом: медиана высоты разрыва флешек про (демки Mirage, 2960 разрывов, 3D-пол под точкой)
// кэш решений — внутри функции: снимок «Отметить момент» копирует глобальные var, а кэш ему не нужен (и большой)
var nadeAimCache = (function(){
  var C = {}, q = [], n = 0;
  return function(k, v){
    if(v === undefined) return C[k];
    if(!(k in C)){
      q.push(k); n++;
      if(n > 8000){
        for(var di = 0; di < 3000 && q.length; di++){ delete C[q.shift()]; n--; }
      }
    }
    return (C[k] = v);
  };
})();
function nadeTraceFn(){ var M = m3(); return function(A, B, r, surface){ return m3NadeTrace(M, A, B, r, surface); }; }
var NADE_SOLVE_PAID = {};
function nadeSolveRoundReset(){ NADE_SOLVE_PAID = {}; }
function nadeSolve(type, x, y, z, tx, ty, duck, wide, guess, vel, tz){
  var M = m3(); if(!M) return null;
  var trTickMax = 42000, trSolveMax = 24000;
  var qx = Math.round(x), qy = Math.round(y), qz = Math.round(z), qtx = Math.round(tx), qty = Math.round(ty);
  var key = type+"|"+qx+","+qy+","+qz+"|"+qtx+","+qty+(tz != null ? "|z"+Math.round(tz) : "")+(duck ? "d" : "")+(wide ? "w" : "")+(guess ? "|g"+guess.yaw+","+guess.pitch+","+guess.strength+(guess.jump ? "j" : "")+(guess.duck ? "gd" : "")+(guess.spawn ? "s"+guess.spawn : "")+(guess.exactZ ? "ez" : "") : "")+(vel ? "|v"+Math.round(vel[0])+","+Math.round(vel[1])+","+Math.round(vel[2]) : "");
  // (v560, В86: «отмотал — раунд сложился по-другому») кэш-хит в том же раунде после оплаты (NADE_SOLVE_PAID) не сжигает NADE_TICK.n;
  // после перемотки в кэше может лежать решение без NADE_SOLVE_PAID[key] в снимке — оно списывает бюджет ровно 1 раз.
  if(NADE_TICK.t !== tick){ NADE_TICK.t = tick; NADE_TICK.n = 0; NADE_TICK.tr = 0; NADE_TICK.cut = false; }
  var c0 = nadeAimCache(key);
  if(c0 !== undefined){
    if(!NADE_SOLVE_PAID[key]){
      NADE_TICK.n++;
      NADE_SOLVE_PAID[key] = 1;
    }
    return c0;
  }
  if((NADE_TICK.tr || 0) >= trTickMax){ NADE_TICK.cut = true; return null; }
  NADE_TICK.n++;
  NADE_SOLVE_PAID[key] = 1;
  var t0 = (typeof performance !== "undefined") ? performance.now() : 0;
  var F = m3Game(M, x, y), T = m3Game(M, tx, ty), fl = tz != null ? [tz] : nadeAimFloors(M, tx, ty), lv = nadeLandFloors(M, tx, ty), r = null;
  var trSolve = 0, cutAny = false;
  var trBudgetFn = function(A, B, r0, surface){ trSolve++; NADE_TICK.tr = (NADE_TICK.tr || 0) + 1; return m3NadeTrace(M, A, B, r0, surface); };
  var trCutFn = function(){ if(trSolve >= trSolveMax || (NADE_TICK.tr || 0) >= trTickMax){ cutAny = true; return true; } return false; };
  fl.forEach(function(fz){
    if(trCutFn()) return;
    // (v554, владелец 11.11: «флешка не слепит») своя флешка (не лайнап) — разрыв на высоте, как у про (FLASH_POP_DZ), и высота считается в подборе
    // полностью: было 80 ед. и ошибка по высоте вдвое мягче — разрыв выходил в среднем в 14 ед. над полом, за укрытием его не видно. Лайнап — как было
    var own = type === "flash" && !wide;
    var o = {duck: !!(duck || (guess && guess.duck)), spawn: (guess && guess.spawn) || 0, wz: type === "flash" && !own ? 0.5 : 1, wide: !!wide, vel: vel || null, traceCut: trCutFn};
    if(type === "smoke" || isFireNade(type)){ o.levels = lv; o.levelTol = NADE_LEVEL_TOL; }
    if(!wide) o.need = nadeAimLimit(type, false);   // (v502) своя граната — порог «долетит» (flight: шире поворот, если мимо)
    var scType = isFireNade(type) ? "molly" : type;
    if((type === "smoke" || isFireNade(type) || !wide) && NADE_AIM_SCATTER[scType]) o.robust = [nadeQuant(NADE_AIM_SCATTER[scType].yaw, NADE_ROBUST_Q), nadeQuant(NADE_AIM_SCATTER[scType].pitch, NADE_ROBUST_Q)];   // (v501) устойчивость (flight); (v505) и своя граната любого типа   // (этаж) смок и огонь — на полу у цели
    if(guess){ o.guess = guess; o.guessOk = guess.levelOk === false ? 0 : guess.e3 + NADE_GUESS_SLACK; o.wide = false; }   // уточнение не вышло — обычный (не широкий) перебор: дешевле
    var dzAim = (guess && guess.exactZ) ? 0 : (own ? FLASH_POP_DZ : (NADE_AIM_DZ[type] || 0));
    var q = nadeAim(type, [F[0], F[1], z], [T[0], T[1], fz + dzAim], trBudgetFn, o);
    if(q && (!r || q.e3 < r.e3)) r = q; });
  if(cutAny && !r){ NADE_TICK.cut = true; return null; }
  if(r){ var R = m3Radar(M, r.det[0], r.det[1]); r.x = R[0]; r.y = R[1]; }
  if(t0){ NADE_SOLVE_MS.push(performance.now() - t0); if(NADE_SOLVE_MS.length > 500) NADE_SOLVE_MS.shift(); }
  if(cutAny && r && r._budgetCut) return r;
  return nadeAimCache(key, r);
}
// (30.10, этап 2) разброс прицела про при повторе одного броска — децили |Δповорота| и |Δнаклона|, ° (0, 10, …, 100 %): демки Mirage +
// Ancient (throws.json), броски стоя с места в 8 ед. в одну клетку разрыва 96 ед., групп ≥ 3 (tools/nades/aim_scatter_pro.py; точность
// углов в демке — 0,1°). Разрыв про при этом: смок p50 7 / p90 33 ед., флешка 8 / 36, HE 5 / 20, молотов 6 / 24
var NADE_AIM_SCATTER = {"smoke":{"yaw":[0.0,0.0,0.0,0.1,0.1,0.1,0.2,0.25,0.4,0.7,4.3],"pitch":[0.0,0.0,0.0,0.1,0.1,0.2,0.2,0.4,0.6,1.2,5.0]},"flash":{"yaw":[0.0,0.0,0.05,0.1,0.2,0.3,0.4,0.65,1.0,1.6,4.6],"pitch":[0.0,0.0,0.1,0.15,0.3,0.45,0.7,1.0,1.45,2.25,5.0]},"he":{"yaw":[0.0,0,0.1,0.15,0.25,0.4,0.6,0.85,1.3,2,4.75],"pitch":[0.0,0.0,0.0,0.05,0.15,0.3,0.5,0.7,1.1,1.9,5.0]},"molly":{"yaw":[0.0,0.0,0.05,0.1,0.1,0.2,0.3,0.4,0.6,0.95,4.35],"pitch":[0,0.0,0.05,0.1,0.2,0.2,0.3,0.4,0.7,1.45,5.0]}};
NADE_AIM_SCATTER.inc = NADE_AIM_SCATTER.molly;
// (v501) устойчивость смока в подборе (flight, o.robust): сдвиг прицела — квантиль 0,8 разброса про (смок: поворот 0,4°, наклон 0,6°) — проектное число
var NADE_ROBUST_Q = 0.8;
function nadeQuant(D, u){ var x = u*10, i = Math.min(9, Math.floor(x)); return D[i] + (D[i+1] - D[i])*(x - i); }
var NADE_UTIL0 = null;   // средний множитель навыка (1,5 − util) по профилям — навык меняет разброс относительно среднего про
function nadeUtilMul0(){ if(NADE_UTIL0 == null){ var s = 0, n = 0; for(var k in PROFILES){ s += 1.5 - (PROFILES[k].util != null ? PROFILES[k].util : 0.5); n++; } NADE_UTIL0 = n ? s/n : 1; } return NADE_UTIL0; }
function nadeAimLimit(type, trusted){
  if(!trusted) return NADE_AIM_OK * (type === "flash" ? 2 : 1);
  var M = m3(), rad = isFireNade(type) ? fireRangePx(type) : (NADE[type] && NADE[type].radius ? NADE[type].radius : 0);
  var R = rad ? rad * (M ? M.unit / M.cell : 1) : 0;
  return R ? Math.min(NADE_AIM_OK * 4, Math.max(NADE_AIM_OK, R)) : NADE_AIM_OK * (type === "flash" ? 2 : 1);
}
var NADE_GUESS_SLACK = 16;
// (этап 3, скорость) решение для точки лайнапа (подсказка подбора из места бойца) — своё хранилище, не вытесняется общим кэшем (тот
// чистится целиком после 4000 решений); считается заранее во freeze-тайм (nadePrecalcTick, tick) — в раунде остаётся только уточнение
// из места бойца. Решение — то же самое (тот же nadeSolve, точное состояние): игра бит в бит та же, меняется только когда считается
// (v512, владелец: «первые секунды закупки после начала матча очень лагает» — подбор после v500–v505 до 170 мс, лимит NADE_PRECALC_MS
// проверялся только после него) решения посчитаны заранее при сборке (MAP.nadeguess, tools/nades/guess_bake.py; в MAP — только если
// отпечаток кода подбора и данных карты тот же, src/mapset.py) — те же значения, что посчитал бы nadePrecalcTick; нет — считает он
var nadeGuessStore = (function(){
  var C = {}, rtN = 0;
  var loadBaked = function(){ C = {}; rtN = 0; var G = MAP.nadeguess && MAP.nadeguess.g; if(G) for(var k in G) C[k] = G[k]; };
  loadBaked();
  var f = function(k, v){
    if(v === undefined) return C[k];
    if(!(k in C)){ rtN++; if(rtN > 8000) loadBaked(); }
    return (C[k] = v);
  };
  f.all = function(){ return C; };
  f.reset = function(){ loadBaked(); if(typeof nadeGuess !== "undefined" && nadeGuess && nadeGuess.rt) nadeGuess.rt = {}; };
  return f;
})();
// (v493) прицел про для точки лайнапа (MAP.luaim, tools/nades/luaim_bake.js: броски про стоя у точки, повторённые нашей физикой ≤ 32 ед.
// от цели) — вторая подсказка: подбор ищет ± 12° от направления на цель и не видит бросков со стены (Mirage «Jungle (выход, A)»: про —
// поворот на ~105°). Из двух решений — лучшее (nadeBetter): Mirage — 26 из 106 таких лайнапов обычный подбор кладёт дальше 32 ед.
var LU_AIM = null, NAI_AIM = null;
function luAimFor(type, x, y, tx, ty, fz, tz, luId){
  if(!LU_AIM){ LU_AIM = {}; var A = MAP.luaim || {};
    ((MAP.lineups && MAP.lineups.pro) || []).concat((MAP.lineups && MAP.lineups.proExtra) || []).forEach(function(l){
      if(A[l.id]) LU_AIM[nadeCanonType(l.type)+"|"+l.from.x+","+l.from.y+"|"+l.to.x+","+l.to.y] = A[l.id]; }); }
  if(!NAI_AIM){ NAI_AIM = { _byId: {} }; var NI = MAP.nades_ai_index && MAP.nades_ai_index.lineups || [];
    NI.forEach(function(l){
      if(l && !l.q && l.aim){
        var rec = {yaw:l.aim.yaw, pitch:l.aim.pitch, strength:l.aim.strength, jump:!!l.aim.jump, mechJump:!!l.aim.mechJump, duck:!!l.aim.duck, spawn:l.aim.spawn||0, err:l.err||0, levelOk:true, tf:l.tf||0, mv:l.mv||"none", fromZ:l.from.z, toZ:l.to.z, posTolPx:l.posTolPx||0};
        if(l.naiId) NAI_AIM._byId[l.naiId] = rec;
        if(l.id) NAI_AIM._byId[l.id] = rec;
        if(l.mv === "none"){
          var ct = nadeCanonType(l.type);
          var zf = Math.round((l.from.z||0)/32), zt = Math.round((l.to.z||0)/32);
          var key3 = ct+"|"+Math.round(l.from.x)+","+Math.round(l.from.y)+","+zf+"|"+Math.round(l.to.x)+","+Math.round(l.to.y)+","+zt;
          var key2 = ct+"|"+Math.round(l.from.x)+","+Math.round(l.from.y)+"|"+Math.round(l.to.x)+","+Math.round(l.to.y);
          if(!NAI_AIM[key3]) NAI_AIM[key3] = rec;
          if(!NAI_AIM[key2]) NAI_AIM[key2] = rec;
        }
      }
    }); }
  if(luId && NAI_AIM._byId[luId] && NAI_AIM._byId[luId].mv === "none") return NAI_AIM._byId[luId];
  var ct = nadeCanonType(type);
  var kExact = type+"|"+x+","+y+"|"+tx+","+ty;
  var k3d = (fz != null && tz != null) ? (ct+"|"+Math.round(x)+","+Math.round(y)+","+Math.round(fz/32)+"|"+Math.round(tx)+","+Math.round(ty)+","+Math.round(tz/32)) : null;
  var kRound = ct+"|"+Math.round(x)+","+Math.round(y)+"|"+Math.round(tx)+","+Math.round(ty);
  return LU_AIM[kExact] || (k3d && NAI_AIM[k3d]) || NAI_AIM[kRound] || (isFireNade(type) ? (LU_AIM["molly|"+x+","+y+"|"+tx+","+ty] || (k3d && NAI_AIM["molly|"+Math.round(x)+","+Math.round(y)+","+Math.round(fz/32)+"|"+Math.round(tx)+","+Math.round(ty)+","+Math.round(tz/32)]) || NAI_AIM["molly|"+Math.round(x)+","+Math.round(y)+"|"+Math.round(tx)+","+Math.round(ty)]) : null) || null;
}
// лучше: оба в 32 ед. (подбор: AIM_SAME) — смок быстрее; иначе — ближе (с этажом: «не тот этаж» хуже всего)
function nadeBetter(type, a, b){
  if(!a) return b; if(!b) return a;
  if((a.levelOk === false) !== (b.levelOk === false)) return a.levelOk === false ? b : a;
  if(type === "smoke" && a.e3 <= 32 && b.e3 <= 32) return b.t < a.t ? b : a;
  return b.e3 < a.e3 ? b : a;
}
function nadeGuessKey(type, x, y, z, tx, ty, duck, wide, tz){ return type+"|"+x+","+y+","+z+"|"+tx+","+ty+(tz != null ? ","+Math.round(tz/32) : "")+(duck ? "d" : "")+(wide ? "w" : ""); }
var NADE_GUESS_PAID = {};   // (v570) подсказки, цена которых уже списана в лимит тика (переменная — в снимке)
function nadeGuess(type, x, y, z, tx, ty, duck, wide, tz, luId){
  var k = nadeGuessKey(type, x, y, z, tx, ty, duck, wide, tz), g = nadeGuessStore(k);
  // (v560, В86) подсказка, посчитанная в игре (не из набора карты), стоит в счёте тика столько же подборов, сколько стоила в первый раз:
  // память подсказок вне снимка — после перемотки она уже есть, а счёт подборов тика должен выйти тем же
  // (v570, отметка владельца м1 р3 12,1 с, T1: «долго стоит на точке лайнапа и не кидает») — один раз, как будто её посчитали заново: было — при каждом
  // запросе, до проверки лимита тика, и бросок не проходил никогда («пауза: подбор броска» каждый тик). «Уже оплачена» — переменная игры
  // (в снимке): после перемотки цена снова списывается один раз, как в первый раз
  if(g === undefined){
    var baked = MAP.nadeguess?.pre?.[k];
    if(baked){
      // Дополнительные варианты экономят вычисление, сохраняя
      // прежнее списание бюджета первого запроса и после перемотки.
      g = baked[0]; nadeGuess.rt[k] = baked[1];
    } else {
      g = nadeSolve(type, x, y, z, tx, ty, duck, wide, null, null, tz);
      var A = luAimFor(type, x, y, tx, ty, z, tz, luId);
      if(A) g = nadeBetter(type, g, nadeSolve(type, x, y, z, tx, ty, duck, wide, {yaw: A.yaw, pitch: A.pitch, strength: A.strength, jump: A.jump, mechJump: !!A.mechJump, duck: !!A.duck, spawn: A.spawn||0, e3: A.err, levelOk: true, exactZ: A.toZ != null}, null, tz));
      nadeGuess.rt[k] = A ? 2 : 1; NADE_GUESS_PAID[k] = 1;
    }
    nadeGuessStore(k, g);
  }
  if(nadeGuess.rt[k] && !NADE_GUESS_PAID[k]){ if(NADE_TICK.t !== tick){ NADE_TICK.t = tick; NADE_TICK.n = 0; } NADE_TICK.n += nadeGuess.rt[k]; NADE_GUESS_PAID[k] = 1; }
  return g;
}
// ключ подсказки, посчитанной в игре → сколько подборов она стоила (В86). Свойство функции, а не переменная: живёт, как память подсказок,
// вне снимка (переменные страницы снимок восстанавливает — счёт откатился бы, а подсказки остались)
nadeGuess.rt = {};
// (v520, отметка владельца 09.11 м200 р3: снимок «до» не доходил до момента отметки — у владельца и в облаке разное) подсчёт лайнапов
// в freeze-тайм был ограничен 12 мс реального времени за тик: сколько успело посчитаться — зависело от скорости компьютера, а от этого —
// подсказка подбора и бюджет подборов в бою: матч расходился. Теперь — не больше NADE_PRECALC_N новых подборов за тик (проектное число;
// из кэша / MAP.nadeguess — не в счёт)
var NADE_PRECALC_I = 0, NADE_PRECALC_N = 1;
function nadePrecalcTick(){
  if(!m3() || typeof allLineups !== "function") return;
  var L = allLineups(), n = 0;
  while(NADE_PRECALC_I < L.length){
    var lu = L[NADE_PRECALC_I++]; if(!lu || !lu.from || !lu.to || !NADE[nadeCanonType(lu.type)]) continue;
    var na = navAt(lu.from.x, lu.from.y, null); if(!na) continue;
    var gk = nadeGuessKey(lu.type, lu.from.x, lu.from.y, na.z, lu.to.x, lu.to.y, false, true), had = nadeGuessStore(gk) !== undefined && !nadeGuess.rt[gk];   // (В86) посчитанная в игре — как новая
    nadeGuess(lu.type, lu.from.x, lu.from.y, na.z, lu.to.x, lu.to.y, false, true);
    if(!had && ++n >= NADE_PRECALC_N) break;
  }
}   // ед.: уточнённый бросок из места бойца не хуже решения точки лайнапа + столько — принят (проектное число)
// (Д3, фризы на гранатах; облако м7: 70 % подборов — без подсказки, 28–93 мс, «не долетает» → подбор с места + с разбега под тремя
// углами в одном тике — до 1,8 с) подборов не из кэша — не больше NADE_BUDGET_N за тик: исчерпано — бросок / разбег — в следующих тиках
// (задание остаётся, «пауза»). Счёт подборов, а не мс: v515 считала время — игра зависела от скорости компьютера (прогон 199 отменён).
// Проектное число. Сдвигает момент броска на тики — проверка прогоном, не бит в бит
var NADE_BUDGET_N = 1, NADE_BUDGET_EXEC = 3, NADE_TICK = {t: -1, n: 0, tr: 0, cut: false};
function nadeBudgetLeft(isExec){
  if(NADE_TICK.t === tick && (NADE_TICK.tr || 0) >= 42000) return false;
  var lim = isExec ? NADE_BUDGET_EXEC : NADE_BUDGET_N;
  return NADE_TICK.t !== tick || NADE_TICK.n < lim;
}
var NADE_SOLVE_MS = [];      // время последних 500 подборов, мс — только для проверки (tools/tests), игра не читает
// (30.10, этаж) где у цели может лечь смок / огонь: полы, куда можно дойти, в клетке цели; нет таких (цель лайнапа — только x, y,
// среднее разрывов про — бывает над верхом ящика: Mirage prx280 / prx282, в клетке только верх ящика −83 вида «подсадка», про — −166)
// — полы, куда можно дойти, в NADE_LEVEL_R px от цели. Соседние полы не берутся, если в клетке цели пол есть: у края спуска рядом
// нижний уровень (Mirage pro68 / pro103 / prx6 / prx47: цель −40, в 13 px — −166, молотов падал вниз, у про — −40). Крыш в полах нет
var NADE_LEVEL_R = 13, NADE_LEVEL_TOL = 64;   // px радара (32 ед. — порог совпадения с про, NADES.md); ед. — «ящик» (проектные числа)
function nadeLandFloors(M, tx, ty){
  var F = M.floors, c0 = m3Cell(M, tx, ty), o = [];
  if(c0 >= 0) for(var q = F.st[c0]; q < F.st[c0+1]; q++) if(F.kind[q] === 1) o.push(F.z[q]);
  if(o.length) return o;
  var n = Math.ceil(NADE_LEVEL_R / M.cell);
  for(var dj = -n; dj <= n; dj++) for(var di = -n; di <= n; di++){
    if(DM.hypot(di, dj)*M.cell > NADE_LEVEL_R) continue;
    var c = m3Cell(M, tx + di*M.cell, ty + dj*M.cell); if(c < 0) continue;
    for(q = F.st[c]; q < F.st[c+1]; q++) if(F.kind[q] === 1 && o.indexOf(F.z[q]) < 0) o.push(F.z[q]);
  }
  return o.length ? o : [visFloorAt(tx, ty)];
}
// полы у цели, куда можно дойти пешком (вид 1 геометрии; нет таких — верхний пол, как visFloorAt)
function nadeAimFloors(M, tx, ty){
  var c = m3Cell(M, tx, ty), F = M.floors, o = [];
  if(c >= 0) for(var q = F.st[c]; q < F.st[c+1]; q++) if(F.kind[q] === 1) o.push(F.z[q]);
  return o.length ? o : [visFloorAt(tx, ty)];
}
function nadeLands(type, x, y, z, tx, ty){
  var M = m3(); if(!M) return false;
  var qx = Math.round(x / 16) * 16, qy = Math.round(y / 16) * 16;
  var qtx = Math.round(tx / 16) * 16, qty = Math.round(ty / 16) * 16;
  var bz = z != null ? z : visFloorAt(qx, qy);
  var qz = Math.round(bz / 32) * 32;
  var ct = nadeCanonType(type);
  var wSig = (typeof WALLS_SIG !== "undefined" ? WALLS_SIG : "") + "|" + (MAP && MAP.name ? MAP.name : "");
  var lk = "lands|" + wSig + "|" + ct + "|" + qx + "," + qy + "," + qz + "|" + qtx + "," + qty;
  var cached = nadeAimCache(lk);
  if(cached !== undefined) return cached;
  var S = nadeSolve(type, qx, qy, qz, qtx, qty, false);
  var ok = !!S && S.levelOk !== false && S.e3 <= nadeAimLimit(type, false);
  return nadeAimCache(lk, ok);
}
// (v373) своя граната через стену — только так, как кидают про. Замер (tools/pro/nade_walls_pro.py, Mirage, 35 592 броска): у про 79 %
// бросков прямая «рука → разрыв» проходит сквозь стену радара (через крыши, над ящиками), толщиной — до 290 px у 10 % смоков;
// толщиной стены «можно / нельзя» не отличить (v370 — порог 100 px — резал броски: «стена на пути» — первая причина пропавших
// гранат у сторожа). Теперь: прямая без стен — можно; сквозь стену — если про кидали отсюда (≤ NADE_LANE_FROM) почти туда же
// (≤ NADE_LANE_TO): MAP.nadelanes (tools/map/nade_lanes_bake.py — все броски из демок карты). Радиусы — проектные числа
var NADE_LANE_FROM = 60, NADE_LANE_TO = 80, NADE_LANE_IDX = null;
function nadeLaneIdx(){
  if(NADE_LANE_IDX) return NADE_LANE_IDX;
  var L = (MAP.nadelanes && MAP.nadelanes.lanes) || [], ix = {};
  for(var i = 0; i + 3 < L.length; i += 4){ var k = Math.floor(L[i+2]/100)+","+Math.floor(L[i+3]/100); (ix[k] || (ix[k] = [])).push(i); }
  return (NADE_LANE_IDX = {L:L, ix:ix});
}
// места, откуда про кидали в точку (ex, ey) — концы бросков в NADE_LANE_TO
function nadeLaneFroms(ex, ey){
  var I = nadeLaneIdx(), L = I.L, out = [], gx = Math.floor(ex/100), gy = Math.floor(ey/100);
  for(var dx = -1; dx <= 1; dx++) for(var dy = -1; dy <= 1; dy++) (I.ix[(gx+dx)+","+(gy+dy)] || []).forEach(function(i){
    if(DM.hypot(L[i+2]-ex, L[i+3]-ey) <= NADE_LANE_TO) out.push({x:L[i], y:L[i+1]}); });
  return out;
}
// флешку, HE и молотов в точку, куда про не кидали, — можно через стену не толще, чем у 90 % бросков про этого типа
// (MAP.pro.nadeWallP90, tools/pro/nade_walls_pro.py: Mirage — флешка 233, HE 96, молотов 142 px); смок — только как про (лайнапы)
function nadeTallWall(x1, y1, x2, y2, type){
  if(!crossesWall(x1, y1, x2, y2)) return false;
  if(nadeLaneFroms(x2, y2).some(function(q){ return DM.hypot(q.x-x1, q.y-y1) <= NADE_LANE_FROM; })) return false;
  var P = (MAP.pro && MAP.pro.nadeWallP90) || {}, lim = type && type !== "smoke" ? P[type] : 0;
  // Для дыма под открытым небом разрешаем навес через тонкие/средние стенки: 3D-подбор в nadePickThrow проверит реальный перелёт
  if(type === "smoke" && !nadeCovered(x1, y1) && !nadeCovered(x2, y2)) lim = Math.max(P.molly || 140, 180);
  if(!lim) return true;
  // (v375, отметка владельца: «кинул гранату в стену, она залетела внутрь помещения») через стену навесом — только под открытое
  // небо: в помещение (крыша над целью) — через проход или как кидали про
  if(nadeCovered(x2, y2)) return true;
  var d = DM.hypot(x2-x1, y2-y1), n = Math.ceil(d/2), run = 0;
  for(var k = 1; k < n; k++){ var t = k/n; if(insideSolidWall(x1 + (x2-x1)*t, y1 + (y2-y1)*t)){ run += d/n; if(run > lim) return true; } else run = 0; }
  return false;
}
// (А5) по геометрии: над полом точки (верхний этаж, куда дойти пешком) есть преграда для гранат выше роста — крыша, балкон
function nadeCovered(x, y){
  var M = m3();
  if(M){ var c = m3Cell(M, x, y); if(c < 0) return false;
    var C = m3Col(M, "nade"), fz = visFloorAt(x, y);
    for(var q = C.st[c]; q < C.st[c+1]; q++) if(C.lo[q] > fz + 80) return true;
    return false; }
  visReady();
  var i = Math.floor(x / VIS_CELL), j = Math.floor(y / VIS_CELL);
  if(i >= 0 && j >= 0 && i < VIS.W && j < VIS.W && VIS.ceil[j*VIS.W + i] < Infinity) return true;
  if(!NAV_GRID) navGridBuild();
  var L = NAV_GRID[Math.floor(x/NAV_GRID_C)+","+Math.floor(y/NAV_GRID_C)] || [], lo = Infinity, hi = -Infinity;
  for(var k=0;k<L.length;k++){ var zn = NAVAREAS[L[k]]; if(NAV_BLOCKED[zn.id] || !pointInPoly(x, y, zn.points)) continue; if(zn.z < lo) lo = zn.z; if(zn.z > hi) hi = zn.z; }
  return hi - lo > 100;
}
// (v340, отметка владельца: «две гранаты одновременно» — kyousuke кинул HE и через 0,1 с флешку) между двумя гранатами одного
// игрока — не меньше NADE_GAP с: демки про Mirage, 20 539 пар бросков подряд — минимум 1,1 с (0,5-й процентиль), быстрее 1 с — 0 %
var NADE_GAP = Math.round(1.1*64);
function nadeReady(b){ return tick - (b._nadeT == null ? -1e9 : b._nadeT) >= NADE_GAP; }
var NADE_FAIL = null;   // (v369) почему последний бросок не состоялся — текст для журнала и инструментов
// (Р3.2 гранаты ш.2, Р-9, 26.11) решения читают код отказа NADE_FC, а не текст (правка формулировки не меняет поведение). Код → текст;
// группы — те же наборы текстов, что ловили прежние регулярки (сверено по всем текстам ниже): ждать — /пауза|свой/, пауза — /пауза/ и
// /^пауза/, далеко — /долетит/, геометрия — /стена|потолок|этаж/ (= /долетит|стена|этаж/, = /долетит|стена|потолок|этаж/), стена —
// /долетит|стена|потолок/ (без «этажа»)
var NADE_FAILS = {corpse: "в труп — врага там уже нет", noNade: "нет гранаты", pause: "пауза между гранатами", noEnemy: "врагов нет",
  smokeOut: "в дыму погаснет", ownFire: "потушит свой огонь", wall: "стена на пути", noGeo: "нет геометрии карты",
  budget: "пауза: подбор броска — в следующем тике", underFeet: "цель под ногами", floor: "не тот этаж / крыша",
  far: "не долетит: стена / потолок", ownZone: "свой в зоне", failedHere: "отсюда уже не долетела"};
var NADE_FAIL_CODE = {}; Object.keys(NADE_FAILS).forEach(function(k){ NADE_FAIL_CODE[NADE_FAILS[k]] = k; });
var NADE_FAIL_G = {wait: ["pause", "budget", "ownFire", "ownZone"], pause: ["pause", "budget"], far: ["far"],
  geo: ["wall", "floor", "far"], wallFar: ["wall", "far"]};
var NADE_FC = null;
// отказ: код (+ текст, если он не из таблицы: причина хозяина плана / своей гранаты); null — сброс перед попыткой
function nadeFail(c, text){ NADE_FC = c; NADE_FAIL = c === null ? null : text !== undefined ? text : NADE_FAILS[c]; }
function nadeFailIs(g){ return NADE_FC !== null && NADE_FAIL_G[g].indexOf(NADE_FC) >= 0; }
// from — (лайнап) точка броска из набора: навигация и подсказка подбора; бросок подбирается и летит из места, где боец стоит
// (v520, отметка владельца 09.11 м200 р2 «лагает»: zont1x на ходу («у меня 6 — кидаю всё») 94 раза подряд подбирал флешку в ту же цель —
// «не долетит: стена / потолок», полный 3D-подбор каждый тик, 3 с за 23 с игры) не долетевший бросок в ту же цель пересчитывается, только
// когда бот сместился на NADE_RETRY_D от места прошлой попытки (проектное число: на ходу это ≈ 6–8 тиков, а не каждый тик) — обстановка
// для полёта поменялась; до того — тот же отказ
var NADE_RETRY_D = 24;
function throwNadeDo(b, type, tx, ty, lob, why, trusted, from, task){
  type = nadeCanonType(type);
  if(isFireNade(type) && b && b.nades && !(b.nades[type] > 0)){ var owned = fireNadeOwned(b); if(owned) type = owned; }
  var M0 = b._tnMiss;
  var V0miss = nadeBotVel(b), movingMiss = !!(V0miss && DM.hypot(V0miss[0], V0miss[1]) > NADE_STILL_V);
  var retryD = (trusted && from) ? Math.min(NADE_RETRY_D, Math.max(1.5, (task && task.posTolPx) || 4)) : NADE_RETRY_D;
  if(M0 && M0.r === roundNum && M0.type === type && M0.tx === tx && M0.ty === ty && M0.lob === !!lob &&
     M0.trusted === !!trusted && M0.moving === movingMiss && DM.hypot(b.baseX-M0.x, b.baseY-M0.y) < retryD &&
     b.nades && b.nades[type] > 0 && nadeReady(b)){ nadeFail(NADE_FAIL_CODE[M0.why], M0.why); return false; }
  var allowCorpseExecT = !!(task && task.comboId && (!isFireNade(type) && type !== "he" || (typeof teamTac !== "undefined" && teamTac.T && teamTac.T.execStart != null && tick - teamTac.T.execStart <= 3*TICK_HZ)));
  if(type !== "smoke" && type !== "decoy" && !allowCorpseExecT && roundState === "live" && knowCorpseOnly(b.team, {x: tx, y: ty})){ nadeFail("corpse"); return false; }   // (22.11, Ж18) и прямые броски мимо задачи
  var ok = throwNadeTry(b, type, tx, ty, lob, why, trusted, from, task);
  b._tnMiss = (!ok && nadeFailIs("wallFar")) ? {r: roundNum, type: type, tx: tx, ty: ty, lob: !!lob, trusted: !!trusted, moving: movingMiss, x: b.baseX, y: b.baseY, why: NADE_FAIL} : null;
  return ok;
}
// (17.11, перестройка — модули) запись в журнал решений (trace) — здесь, у хозяина (было: 645 подменял функцию обёрткой)
function throwNade(b, type, tx, ty, lob, why){ var _ev = simEvIn("throwNade", arguments);
  var r = throwNadeDo.apply(this, arguments);
  if(b) dlog(b, "граната", (r ? "кинул " : "не кинул ") + type + " — " + (why || "") + (r ? "" : ": " + (NADE_FAIL || "?")));
  return simEvOut(_ev, r);
}
function throwNadeTry(b, type, tx, ty, lob, why, trusted, from, task){
  nadeFail(null);
  type = nadeCanonType(type);
  if(isFireNade(type) && b && b.nades && !(b.nades[type] > 0)){ var ownedF = fireNadeOwned(b); if(ownedF) type = ownedF; }
  if(!b.nades || b.nades[type] <= 0){ nadeFail("noNade"); return false; }
  if(!nadeReady(b)){ nadeFail("pause"); return false; }
  var allowRetreatContact = (b.state === "retreat" || (b.post && taskProp(b.post.tag, "escape"))) && (type === "smoke" || type === "flash") && !(typeof task !== "undefined" && task && task.lineup) && DM.hypot(tx - b.x, ty - b.y) <= NADE_THROW_RANGE;
  if(!allowRetreatContact && (b._sawEnemy || (!(typeof task !== "undefined" && task && task.here) && (b._hitIn || []).some(function(h){ return tick - h[0] < 32; })))){ nadeFail("pause", "враг / под огнём"); return false; }
  // (док 6, п.10: CT кидали флешку «ретейк» и смоки «иду в бой», когда живых T уже не было, — м1 р7, р10; у про 16 гранат из ~35 тыс.)
  // живых врагов нет (киллфид знают все) — гранату некуда и незачем: одно место для всех бросков
  if(roundState === "live" && aliveCount(b.team === "CT" ? "T" : "CT") === 0){ nadeFail("noEnemy"); return false; }
  // (v469, п.4/26 владельца 29.10, р3 м1: karrigan кинул лайнап-молотов в B Apps, где 5 с стоял смок — молотов сразу погас) дым и огонь
  // видно и слышно: молотов в дым — погаснет, не летит; смок на свой огонь — потушит свою задержку (ответ про-аналитика: тушить свой
  // молотов — ошибка; чужой на своём проходе — можно), не летит. Те же касания, что гасят огонь при срабатывании (damage)
  var _tk = (typeof task !== "undefined" && task) ? task : b.nadeTask;
  var _tz0 = _tk && _tk.z != null ? _tk.z : null;
  if(isFireNade(type) && smokes.some(function(sm){ return DM.hypot(sm.x-tx, sm.y-ty) < smokeRadiusNow(sm) + fireRangePx(type)*MOLLY_SMOKE_TOUCH && (_tz0 == null || sm.z == null || (_tz0 >= sm.z - 32 && _tz0 <= sm.z + 128)); })){ nadeFail("smokeOut"); return false; }
  if(type === "smoke" && fires.some(function(f){ return f.team === b.team && DM.hypot(f.x-tx, f.y-ty) < NADE.smoke.radius + fireRangePx(f.type)*MOLLY_SMOKE_TOUCH && (_tz0 == null || f.z == null || (typeof navSameFloorZ === "function" ? navSameFloorZ(_tz0, f.z, 72) : true)); })){ nadeFail("ownFire"); return false; }
  if(lob && !trusted && nadeTallWall(b.x, b.y, tx, ty, type)){ nadeFail("wall"); nadeNoteFail(b, type, tx, ty); return false; }   // (v373) сквозь стену — только как кидают про (MAP.nadelanes)
  var M = m3();
  if(!M){ nadeFail("noGeo"); return false; }
  var isExecThrow = !!(trusted || (task && (task.exec || task.lineup || task.comboId)) || (b && b.nadeTask && (b.nadeTask.exec || b.nadeTask.lineup)));
  if(!nadeBudgetLeft(isExecThrow)){ nadeFail("budget"); return false; }
  // (физика гранат) как кинуть — подбор физикой (nadeSolve) из ТОГО состояния, из которого граната полетит: место бойца (x, y),
  // его пол (z), присед. Лайнап: from — точка навигации и данных лайнапа, не место вылета (30.10, ошибка PR #2: бросок подбирался для
  // from, а летел из места бойца — до 36 px в стороне, лайнапы ложились в 183–185 px от цели); решение для from — только подсказка
  // (guess), с которой начинается подбор из места бойца. Не нашлось броска отсюда — отказ с причиной (задание снимается, назад не идёт)
  var bz = b.z != null ? b.z : visFloorAt(b.x, b.y), guess = null;
  var _exactA = (from && _tk && _tk.luId) ? luAimFor(type, from.x, from.y, tx, ty, bz, _tz0, _tk.luId) : null;
  if(_exactA && from && DM.hypot(b.x - from.x, b.y - from.y) <= Math.max(6, _exactA.posTolPx || 6)){
    guess = {yaw: _exactA.yaw, pitch: _exactA.pitch, strength: _exactA.strength, jump: !!_exactA.jump, mechJump: !!_exactA.mechJump, duck: !!_exactA.duck, spawn: _exactA.spawn||0, e3: _exactA.err, levelOk: true, exactZ: _exactA.toZ != null, exact: true};
  } else if(from){   // (v493) и стоя ровно в точке: решение точки лайнапа — с прицелом про (luAimFor), подбор с нуля его не находит
    // Подсказка относится к опоре в точке лайнапа. Высота бойца вдали
    // от неё выбирает этаж, но сама не задаёт высоту старта подсказки.
    var na = navAtLevel(from.x, from.y, bz), fz = (from.z != null && Math.abs(from.z - bz) <= JUMP_UP) ? from.z : (na ? na.z : m3FloorAt(M, from.x, from.y, bz));
    if(fz != null && Math.abs(fz-bz) <= JUMP_UP) guess = nadeGuess(type, from.x, from.y, fz, tx, ty, b.crouching, !!trusted, _tz0, _tk && _tk.luId);
  }
  // (разбег) бросок на ходу — подсказка подбора: эталон броска про (поворот, наклон, сила, прыжок на бинде), уточняется с фактической скоростью
  var RG = b.nadeTask && b.nadeTask.runPh === "go" ? runupFor(b.nadeTask) : null;
  if(RG) guess = {yaw: RG.yaw, pitch: RG.pitch, strength: RG.strength, jump: RG.jump, mechJump: !!RG.mechJump, duck: !!RG.duck, spawn: RG.spawn||0, e3: RG.err, levelOk: true, exactZ: true, exact: true};
  if(!nadeBudgetLeft(isExecThrow)){ nadeFail("budget"); return false; }
  var V = nadeBotVel(b);
  if(RG && RG.vz > 60 && !RG.jump) V = V ? [V[0], V[1], RG.vz] : [0, 0, RG.vz];
  var S = nadeSolve(type, b.x, b.y, bz, tx, ty, b.crouching, !!trusted, guess, V, _tz0);
  if(!S){ nadeFail(NADE_TICK.cut ? "budget" : "underFeet"); NADE_TICK.cut = false; return false; }
  // своя — ближе NADE_AIM_OK (флешке — вдвое); лайнап — и мимо, но не так, что отсюда туда не кинуть вовсе (× 4)
  // (30.10, этаж) смок / молотов, который отсюда ложится только на другой этаж или крышу, — не кидается (раньше проходил по 3D-ошибке ≤ 400 ед.)
  if(S.levelOk === false){ nadeFail("floor"); nadeNoteFail(b, type, tx, ty); return false; }
  // (этап 1б) лайнап — в пределах действия самой гранаты: дым, огонь, HE, сработавшие дальше своего радиуса от цели, цель не накрывают
  // (прогон 126, Mirage м53: молотов «T Ramp» с ошибкой подбора 378 ед. — в пределах прежних 400 — ударил в стену в 25 px и загорелся у
  // своего, тот застрял в огне: 30 «переносов»). Радиус — NADE (px радара → ед. игры); флешке радиуса нет — как было (× 4)
  var aimLim = nadeAimLimit(type, trusted);
  var exactGeoOk = !!(guess && guess.exact && S.levelOk !== false && DM.hypot(S.err || 0, S.dz || 0) <= aimLim * 0.5);
  if(S.e3 > aimLim && !exactGeoOk){ nadeFail("far"); nadeNoteFail(b, type, tx, ty); return false; }
  var a = DM.atan2(ty-b.y, tx-b.x), F = m3Game(M, b.x, b.y);
  // вылет — тот бросок, что подобрала физика (S): в полёте — состояние физики (ед. игры: p, v, t, касания — 385), x, y, z — где
  // граната сейчас (радар; z — ед. игры), tx, ty — где сработает по расчёту той же физики (другие решения смотрят туда)
  // лайнап не идеален: исполнение со своей ошибкой — ошибка прицела (поворот и наклон), куда граната с ней упадёт — решает физика.
  // (30.10, этап 2) величина — разброс прицела про при повторе одного броска (NADE_AIM_SCATTER, демки обеих карт, по типу гранаты) ×
  // навык (util: 1,5 − util к среднему по профилям) × BAL.lobErr (1 — как у про). Было: BAL.lobErr = 90 px
  // точки падения (придумано) → ≈ 4° поворота в медиане, в 10–40 раз больше, чем у про. Бросок прямо (цель видна) — без ошибки
  var tr = nadeTraceFn(), dYaw = 0, dPit = 0;
  var isStillExact = !!(_exactA && (!V || DM.hypot(V[0], V[1]) <= NADE_STILL_V) && ((_exactA.posTolPx || (_tk && _tk.posTolPx) || 8) <= 6));
  if(lob){
    var leMul = b.prof ? (1.5 - prof(b, "util")) / nadeUtilMul0() : 1;
    var SC = NADE_AIM_SCATTER[type], k0 = BAL.lobErr * leMul * (isStillExact ? 0.25 : 1), c0 = b.id.charCodeAt(0);
    dYaw = (hashRand(tick*13 + b.id.length*97) < 0.5 ? -1 : 1) * nadeQuant(SC.yaw, hashRand(tick*71 + c0*5)) * k0;
    dPit = (hashRand(tick*37 + c0*11) < 0.5 ? -1 : 1) * nadeQuant(SC.pitch, hashRand(tick*59 + c0*7)) * k0;
  }
  var launchDuck = !!((S.duck != null ? S.duck : (guess && guess.duck)) || (b.crouching && !(_exactA && !_exactA.duck)));
  var launchSpawn = S.spawn != null ? S.spawn : (guess && guess.spawn) || 0;
  var L = nadeLaunch({pos: [F[0], F[1], bz], yaw: S.yaw + dYaw, pitch: S.pitch + dPit, strength: S.strength, duck: launchDuck, jump: S.jump, spawn: launchSpawn, vel: V}, tr);
  var Fl = nadeFly(type, L.p, L.v, tr), PR = m3Radar(M, Fl.det[0], Fl.det[1]);
  if(isStillExact && S.levelOk !== false && (dYaw || dPit) && _tz0 != null && typeof navSameFloorZ === "function" && !navSameFloorZ(Fl.det[2], _tz0, 64)){
    dYaw = 0; dPit = 0;
    L = nadeLaunch({pos: [F[0], F[1], bz], yaw: S.yaw, pitch: S.pitch, strength: S.strength, duck: launchDuck, jump: S.jump, spawn: launchSpawn, vel: V}, tr);
    Fl = nadeFly(type, L.p, L.v, tr); PR = m3Radar(M, Fl.det[0], Fl.det[1]);
  }
  var _ez = (Fl && Fl.det && Fl.det[2] != null) ? Fl.det[2] : (_tz0 != null ? _tz0 : (typeof navOnlyZ === "function" ? navOnlyZ(PR[0], PR[1], bz) : null));
  if(type === "flash" && typeof flashTeammateRisk === "function"){
    var pkIdT = (_tk && _tk.peekFor) || null;
    var frFl = flashTeammateRisk(b, {x: PR[0], y: PR[1], z: _ez != null ? _ez : bz}, Math.max(12, Math.ceil(Fl.t * TICK_HZ)));
    if(frFl.severe && frFl.victims.some(function(v){ return v.inFight || v.id !== pkIdT || v.dist < 220; })){
      nadeFail("ownZone"); return false;
    }
  }
  if((type === "he" || isFireNade(type)) && bots.some(function(o){ var rr = isFireNade(type) ? fireRangePx(type) : NADE[type].radius; if(!o.alive || o.team !== b.team) return false;
      if(_ez != null && o.z != null && typeof navSameFloorZ === "function" && !navSameFloorZ(o.z, _ez, 80)) return false;
      return DM.hypot(o.x-tx, o.y-ty) < rr || DM.hypot(o.x-PR[0], o.y-PR[1]) < rr; })){ nadeFail("ownZone"); return false; }
  nadeChangeStock(b.nades, type, -1); nadeSetNadeT(b, tick); b._lastNade = {type:type, x:tx, y:ty, t:tick, self: /себе/.test(String(why || (b.nadeTask && b.nadeTask.why) || ""))};   // (v448) self — флешка себе под пик (контакт — 350)
  npUse(b, type, (b.nadeTask && b.nadeTask.type === type && b.nadeTask.npm) || npMomentNow(b), b.nadeTask && b.nadeTask.type === type && b.nadeTask.luL ? b.nadeTask.luL.grp : null);   // (v428) запись плана гранат снята
  var nd = Object.assign(nadeState(type, L.p, L.v), {type:type, x:b.x, y:b.y, z:L.p[2], tx:PR[0], ty:PR[1], tz:Fl.det[2], born:tick, thrower:b, team:b.team,
            trail:[], why:why||"", ox:b.x, oy:b.y, lob:!!lob, etaDet: tick + Math.ceil(Fl.t*TICK_HZ), aimX:tx, aimY:ty, exec:[+dYaw.toFixed(2), +dPit.toFixed(2)], plan:[S.x, S.y, S.det[2], S.e3], from0:[b.x, b.y, bz], vel0:V});   // exec — ошибка исполнения (поворот, наклон, °); plan — где сработает по подбору (радар x, y; z, ошибка e3); from0 — откуда кинул
  // кто может увернуться от этой флешки: видел бросающего или был рядом (слышит чеку)
  if(type === "flash"){
    nd.aware = {};
    // (v653) 3D-осознание летящей флешки: слышал бросок по 3D или увидел в конусе взгляда без дыма/стен
    var bEz = visBotZ(b) + VIS_EYE.stand;
    bots.forEach(function(o){
      if(!o.alive || o === b) return;
      var dA = DM.hypot(o.x-b.x, o.y-b.y), dzA = (o.z != null && b.z != null) ? Math.abs(o.z - b.z) : 0;
      var dEffA = dzA > 40 ? DM.hypot(dA, dzA * 0.85) : dA;
      var losA = dzA <= 70 && hasLOS(o.x, o.y, b.x, b.y, o.z, b.z);
      var heardA = dEffA <= (losA ? NADE_HEAR_R : NADE_HEAR_R * 0.40);
      var oEz = visBotZ(o) + VIS_EYE.stand;
      var seenA = tick >= (o.blindUntil||0) && inFov(o, b.x, b.y) && hasVision(o.x, o.y, b.x, b.y, oEz, bEz);
      if(heardA || seenA) nd.aware[o.id] = true;
    });
  }
  nadesInAir.push(nd); simEvOut(simEvIn("nadeLaunch", [nd])); soundEv("sndNade", "throw", b.x, b.y);
  b._thrownT = tick;   // (22.11, Ж23-П4) бросок слышно — бот знает, что мог себя выдать (220 knowMeRevealed)
  // (00_PLAN п.14) флешка под чужой пик (nadeTask.peekFor, 390) — выглядывающий ждёт её хлопка (tick: _waitPopKey), до срабатывания по полёту
  var pkT = b.nadeTask && b.nadeTask.type === type && b.nadeTask.peekFor, pkB = pkT && bots.filter(function(o){ return o.id === pkT && o.alive; })[0];
  if(pkB && type === "flash" && nd.etaDet > tick + 12){ moveWaitPop(pkB, Math.min(nd.etaDet - 10, tick + Math.round(1.3 * TICK_HZ)), "pop:"+nd.why, "peek-flash"); voiceLog(b.team, "pkfl"+b.id+roundNum, b.id, "флешу под пик "+pkB.id+" — выходи на хлопок"); }
  if(b.nadeTask){
    if(!b.nadeTask.exuThrown && b.nadeTask.throwVoice){
      voiceLog(b.team, b.nadeTask.throwVoice.key + "_" + roundNum, b.id, b.nadeTask.throwVoice.text);
    }
    b.nadeTask.exuThrown = true;
    if(b.nadeTask.goal === "postplant_delay" || /^T\.pp\.smoke\./.test(String(b.nadeTask.bkey || ""))) nadeFlags.ppSmoke = tick;
    if(b.nadeTask.luId) nadeFlags["luok"+b.nadeTask.luId] = true;
    if(b.nadeTask.luL && b.nadeTask.luL.id) nadeFlags["luok"+b.nadeTask.luL.id] = true;
  }
  exuThrown(b, nd);   // (тактика 30.10) граната выхода T: когда сработает — знает команда (exec-sync)
  if(type === "flash" && b.voice) teamPropose(b, {kind: "flash", nade: nd});
  nadeSetThrowUntil(b, tick + 18); // ~0.3с стоит на броске
  lookRequestThrowFace(b, a, "nade");   // (15.11, фаза 3; Блок 2 v654 REG-005) заявка в канал взгляда (turn.ts)
  logEvent(b.id+" кинул "+NADE[type].name+(why ? " — "+why : "")+(lob ? " (лайнап)" : ""));
  // раздел 11.1: бросок гранаты — тоже источник инфы о враге, не только выстрел/
  // шаги. Кто видел бросок — фиксирует позицию бросавшего как обычный "вижу"
  // (на миг открылся); кто не видел, но был достаточно близко — слышит
  // ЧЕКУ/бросок и понимает направление и примерную дистанцию, откуда кинули,
  // даже без визуального контакта.
  if(typeof teamIntel !== "undefined"){
    var enemyTeam = b.team === "CT" ? "T" : "CT";
    bots.forEach(function(o){
      if(!o.alive || o.team !== enemyTeam) return;
      var dd = DM.hypot(o.x-b.x, o.y-b.y);
      // (v242) видит бросок — только если смотрит туда (поле зрения); услышал — знает сам, команде скажет войс
      // (Б3, З9) «видит» — как радар: visParts (стены, укрытия, пол, стойка — 3D-геометрия игры) и дым; раньше hasVision
      // (стены радара + пол, без укрытий и стойки) — 8–19 % «видел бросок» без линии
      var vpN = visParts(o.x, o.y, o.crouching, b.x, b.y, b.crouching, true, o.z, b.z);
      var oEzN = visBotZ(o) + (o.crouching ? VIS_EYE.crouch : VIS_EYE.stand), bEzN = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
      if((vpN.head || vpN.body) && !smokeBlocks(o.x, o.y, b.x, b.y, oEzN, bEzN) && inFov(o, b.x, b.y) && tick >= (o.blindUntil||0)){
        intelPush(enemyTeam, {type:"spotted", x:b.x, y:b.y, z:b.z, id:b.id, by:o.id, conf:1});
        knowIntel(o, {x:b.x, y:b.y, z:b.z, tick:tick}, "seen-throw");
      } else {
        var dzN = (o.z != null && b.z != null) ? Math.abs(o.z - b.z) : 0;
        var dEffN = dzN > 40 ? DM.hypot(dd, dzN * 0.85) : dd;
        var occN = (dzN > 70) || !hasLOS(o.x, o.y, b.x, b.y, o.z, b.z);
        if(dEffN <= (occN ? NADE_HEAR_R * 0.75 : NADE_HEAR_R)){
          var hpN = hearPos(o, b.x, b.y, tick*23 + o.id.charCodeAt(0)*11 + (b.id.charCodeAt(b.id.length-1)||0)*7, occN, b.z) || {x:b.x, y:b.y};
          knowHear(o, {x:hpN.x, y:hpN.y, z:b.z, tick:tick, team:b.team, src:b.id, kind:"nade", occl:occN});
        }
      }
    });
  }
  return true;
}
