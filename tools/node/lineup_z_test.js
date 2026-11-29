// (29.11, архитектурная приёмка from.z) сквозной тест на реальном эпизоде (Mirage, seed 355236, р1, execA_tetris, strict):
// A — движок со всеми правками: ранний контакт (~11 с) → тот же тик сдвигает execTick (_forcedExec) → задача лайнапа
//     назначается сразу → исполнитель поднимается на этаж про (from.z) → бросок до/на переключении фазы → раскрытие
//     в допуске. B — тот же прогон, но z снят у всех exec-смоков (старый формат данных): бросок с чужого этажа
//     не ложится (geo) — контраст A/B доказывает связь отсутствующей высоты с отказом из отметки t2041.
// Запуск: node tools/node/core_run.js <ядро> @tools/node/lineup_z_test.js
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }
  function sec(t){ return t == null ? "—" : ((t - roundStartTick)/64).toFixed(1); }

  function run(strip, seed){
    labSet({tTac: "execA_tetris", strict: true});
    coreCmd({cmd: 'match', n: seed});
    var LS = proLineups().filter(function(x){ return x.type === "smoke" && x.trigger === "exec" && x.site === "A" && /E Stairs/.test(String(x.name||"")); });
    var L = LS[0]; if(!L) return null;
    var saved = LS.map(function(x){ return x.from.z; });
    if(strip) proLineups().forEach(function(x){ if(x.type === "smoke" && x.from) x.from.z = null; });
    var R = {assign: null, throwT: null, detT: null, err: null, switchT: null, atThrow: null, thrower: null, taskZ: null};
    var guard = 0, wasLive = false;
    labRecStart({z: 1});
    while(guard++ < 64*80 && (!wasLive || roundState === "live")){
      stepTick(); labRecTick();
      if(roundState === "live") wasLive = true;
      if(R.assign === null){ var tk = bots.filter(function(b){ return b.team === "T" && b.nadeTask && /E Stairs/.test(String(b.nadeTask.why||"")); })[0];
        if(tk){ R.assign = tick; R.thrower = tk.id; R.taskZ = tk.nadeTask.from && tk.nadeTask.from.z; } }
      if(R.switchT === null && teamTac.T.phase === "execute") R.switchT = tick;
      var th = LABREC && LABREC.ev.filter(function(e){ return e.k === "throw" && /E Stairs/.test(String(e.why||"")); })[0];
      if(R.throwT === null && th){ R.throwT = th.t; R.thrower = th.a; var tb = bots.filter(function(b){ return b.id === th.a; })[0];
        R.atThrow = tb ? tb.z : null; }
      var d = LABREC && LABREC.ev.filter(function(e){ return e.k === "det" && e.x === "smoke" && R.throwT !== null && e.t >= R.throwT; })[0];
      if(R.detT === null && d){ R.detT = d.t; R.err = Math.round(DM.hypot(d.px - L.to.x, d.py - L.to.y)); }
      if(R.detT !== null && (R.switchT !== null || roundState !== "live")) break;
    }
    if(strip) LS.forEach(function(x, i){ x.from.z = saved[i]; });
    labSet(null);
    R.L = L;
    return R;
  }

  var A = run(false, 3);
  ok('эпизод проигран (A, seed 3 — чистый плановый выход)', !!A, !A ? "нет лайнапа" : "");
  if(A){
    ok('A: задача лайнапа выдана до переключения фазы (подготовка заранее)', A.assign != null && A.switchT != null && A.assign <= A.switchT,
       "assign=" + sec(A.assign) + "с, switch=" + sec(A.switchT) + "с");
    ok('A: задача несёт from.z', A.taskZ != null, "taskZ=" + A.taskZ);
    ok('A: бросок состоялся', A.throwT != null, "бросок " + sec(A.throwT) + "с");
    ok('A: в момент броска исполнитель на этаже про', !!A && A.atThrow != null && A.L.from.z != null && Math.abs(A.atThrow - A.L.from.z) < 40,
       "этаж " + A.atThrow + " против " + A.L.from.z);
    ok('A: смок лёг в допуске лайнапа', A.detT != null && A.err <= NADE_AIM_OK * 4, "err=" + A.err + " (допуск " + (NADE_AIM_OK*4) + ")");
    ok('A: раскрытие не позже +6 с после переключения', A.detT != null && A.switchT != null && A.detT <= A.switchT + 6*64,
       "det=" + sec(A.detT) + "с против switch+6=" + sec(A.switchT + 6*64) + "с");

    // (30.11, пакет exec-fix) после исправления выбора исполнителя seed 355236 укладывается в допуск и без z —
    // геометрический контраст «старого формата» больше не воспроизводится. Оставшееся обязательство: бросок без
    // данных высоты законен только если исполнитель реально стоит на этаже про (иначе — отказ или промах).
    var B = run(true, 355236);
    ok('B: без z (seed 355236) — нет фантомного прицела: не лёг, либо исполнитель на этаже про', !!B && (B.detT === null || B.err > NADE_AIM_OK * 4 ||
       (B.atThrow != null && B.L.from.z != null && Math.abs(B.atThrow - B.L.from.z) < 40)),
       B ? (B.detT === null ? "не долетел — как в отметке t2041" : "err=" + B.err + ", этаж " + B.atThrow + " против " + B.L.from.z) : "прогон B не удался");
  }

  out.push('ИТОГ: проверок ' + out.filter(function(x){ return /^(PASS|FAIL)/.test(x); }).length + ', провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})()
