// (29.11, владелец: «в лаборатории „Подготовка выхода“, хотя игроки уже в контакте и перестрелке»; 30.11, пакет
// exec-fix/CHATGPT: семантика уточнена — локальный бой НЕ завершает подготовку всей команды, контакт отмечается
// заметкой «контакт во время подготовки»; источник плановой раскидки — подтверждённый бросок purpose=exec
// до фактического execute; незакрытые участки — нейтральная глава «Участок записи», не выдуманная фаза)
// Регрессия labChapters (engine/debug/lab-chapters.js, только чтение фактов): выход команды — только по фазе плана.
// Запуск: python tools/node/core_build.py --map mirage .tmp/core.js && node tools/node/core_run.js .tmp/core.js @tools/node/lab_chapters_test.js
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }
  coreCmd({cmd: 'match', n: 7});
  var tac = (MAP.tactics.tTactics || []).filter(function(t){ return t.site === "A" && (t.style === "exec" || t.style === "split") && ((t.groups || [])[0] || {}).stage; })[0];
  ok('тактика A со стадией группы найдена', !!tac, tac && tac.id + '/' + tac.style);
  if(!tac){ console.log(out.join('\n')); process.exitCode = 1; return; }
  var gs = ((tac.groups || [])[0] || {}).stage || "T Ramp";
  var g0 = (tac.groups || [])[0] || {};
  var g0role = (g0.roles || ["entry"])[0];
  var pid = (bots.filter(function(b){ return b.team === "T" && b.tRole === g0role; })[0] || {id: "T0"}).id;
  var loadout = {T0:{team:"T"},T1:{team:"T"},T2:{team:"T"},T3:{team:"T"},T4:{team:"T"},CT0:{team:"CT"},CT1:{team:"CT"}};
  loadout[pid] = {team: "T"};
  function mkR(o){
    var ev = [{k:"live", t:100}];
    if(o.dmg != null) ev.push({k:"dmg", t:o.dmg, a:pid, v:"CT1", x:"A"});
    if(o.thr != null) ev.push({k:"throw", t:o.thr, a:"T1", x:"smoke", tx:SITES.A.x, ty:SITES.A.y, px:SITES.A.x-60, py:SITES.A.y, purpose: o.purpose != null ? o.purpose : "exec"});
    if(o.exec != null) ev.push({k:"phase", t:o.exec, a:"execute"});
    if(o.plant != null){ ev.push({k:"bomb", t:o.plant, a:"planting"}); ev.push({k:"bomb", t:o.plant+64, a:"planted"}); }
    return {t0: 50, tick: 1500, end: null, ev: ev, start: {tick: 50, loadout: loadout, tac: tac.id},
      path: (function(p){ p[pid] = [[o.stage != null ? o.stage : 80, gs]]; return p; })({T0: [[o.stage != null ? o.stage : 80, gs]]}), tk: {}};
  }
  var P = {tactic: {id: tac.id, style: tac.style, site: tac.site}, side: "T",
    groups: (tac.groups || []).map(function(g, i){ return {roles: g.roles, players: i === 0 ? [{id: pid}] : [{id: "T3"}]}; })};
  var prepKey = tac.style === "split" ? "gather" : "prep";
  var pick = function(C, k){ return C.chapters.filter(function(c){ return c.key === k; })[0]; };

  // A: контакт (300) раньше планового броска (700) и раньше execute (1000): подготовка НЕ закрывается контактом —
  // кончается подтверждённым броском, контакт только отмечен; выход — строго по фазе плана
  var C = labChapters(mkR({stage: 80, dmg: 300, thr: 700, exec: 1000, plant: 1200}), P);
  var ch = pick(C, prepKey), xch = pick(C, "exec"), uch = pick(C, "util");
  ok('A: подготовка кончается плановым броском, не контактом', !!ch && ch.from === 80 && ch.to === 700 && ch.status === "выполнена",
     ch && (ch.from + '→' + ch.to + ' · ' + ch.status));
  ok('A: контакт отмечен заметкой, не статусом', !!ch && /контакт во время подготовки/.test(ch.note) && ch.status !== "прервана контактом", ch && ch.note);
  ok('A: раскидка — отдельная глава до выхода', !!uch && uch.from === 700 && uch.to === 1000, uch && (uch.from + '→' + uch.to + ' · ' + uch.status));
  ok('A: выход — только по фазе плана (exec не сдвинут контактом)', !!xch && xch.from === 1000, xch && String(xch.from));

  // B1: бросок раньше контакта — глава кончается броском, заметки о контакте нет
  var C1 = labChapters(mkR({stage: 80, dmg: 900, thr: 400, exec: 1000, plant: 1200}), P);
  var ch1 = pick(C1, prepKey);
  ok('B1: бросок раньше контакта — глава кончается броском', !!ch1 && ch1.to === 400 && !/контакт/.test(ch1.note), ch1 && (ch1.to + ' · ' + ch1.status + ' · ' + ch1.note));

  // B2: контакта нет вовсе — глава кончается броском
  var C2 = labChapters(mkR({stage: 80, dmg: null, thr: 700, exec: 1000, plant: 1200}), P);
  var ch2 = pick(C2, prepKey);
  ok('B2: без контакта — поведение не изменилось', !!ch2 && ch2.to === 700 && ch2.status === "выполнена", ch2 && (ch2.to + ' · ' + ch2.status));

  // B3: контакт, планового броска и execute нет, раунд жив — подготовка «идёт» до конца записи с заметкой;
  // локальный бой не закрывает её и не рождает выдуманную фазу
  var C3 = labChapters(mkR({stage: 80, dmg: 300, thr: null, exec: null, plant: null}), P);
  var ch3 = pick(C3, prepKey), u3 = pick(C3, "util");
  ok('B3: контакт без броска — подготовка остаётся открытой («идёт») с заметкой', !!ch3 && ch3.from === 80 && ch3.status === "идёт" && /контакт во время подготовки/.test(ch3.note),
     ch3 && (ch3.to + ' · ' + ch3.status + ' · ' + ch3.note));
  ok('B3: главы раскидки нет (броска не было)', !u3 || u3.from == null, u3 && String(u3.from));

  // B4: защитный бросок (без purpose=exec) не открывает раскидку и не закрывает подготовку (влад. 29.11: «одиночный
  // защитный смок — не раскидка»)
  var C4 = labChapters(mkR({stage: 80, dmg: null, thr: 700, purpose: "def", exec: 1000, plant: 1200}), P);
  var ch4 = pick(C4, prepKey), u4 = pick(C4, "util");
  ok('B4: защитный бросок не считается раскидкой', (!u4 || u4.from == null) && !!ch4 && ch4.to === 1000, (ch4 && ch4.to) + ' / util=' + (u4 && String(u4.from)));

  // B5: таймлайн главы покрыт непрерывно: любой незакрытый интервал либо заполнен нейтральной
  // главой «Участок записи», либо отсутствует вовсе — «дыр» без объяснения быть не должно
  function holes(C, last){
    var cov = C.chapters.filter(function(c){ return c.from != null && c.to > c.from; }).sort(function(a, b){ return a.from - b.from; });
    var cur = null, h = [];
    cov.forEach(function(c){ if(cur == null){ cur = c.from; } else if(c.from > cur) h.push([cur, c.from]); cur = Math.max(cur, c.to); });
    if(cur != null && cur < last) h.push([cur, last]);
    return h;
  }
  ok('B5: нет невыявленных дыр в таймлайне', holes(C, 1500).length === 0 && holes(C4, 1500).length === 0,
     'A:' + JSON.stringify(holes(C, 1500)) + ' B4:' + JSON.stringify(holes(C4, 1500)));

  out.push('ИТОГ: проверок ' + (out.length - 1) + ', провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})();
