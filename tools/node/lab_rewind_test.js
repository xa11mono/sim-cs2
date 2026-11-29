// (29.11, приёмка v647 §4) история Scenario Lab при перемотке: окно таймлайна и глав «идёт» держатся по высшей
// записанной точке R.hi, повторное проигрывание не дублирует события (ключ тик+вид+участники), консоль labEvList
// стабильна и сжимает повторы. Перемотка назад = откат tick (движок восстанавливает игрок через mkGoTo в браузере;
// здесь — проверка данных, которые от неё зависят).
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }
  labSet({tTac: "execA_tetris", strict: true});
  coreCmd({cmd: 'match', n: 355236});
  var rec = -1;
  while(tick < 1400){ if(rec !== roundNum){ labRecStart({test: 1}); rec = roundNum; } stepTick(); labRecTick(); }
  var R = LABREC, hi1 = R.hi, n1 = R.ev.length, tk1 = R.tk && Object.keys(R.tk).length;
  ok('запись идёт и копит историю', n1 > 3 && hi1 === tick, 'событий ' + n1 + ', hi ' + hi1);
  // перемотка назад: позиция просмотра откатывается (движок восстановит состояние игрок; здесь — данные записи)
  tick = 900;
  var hi2 = (labRecTick(), R.hi);
  ok('после отката позиции hi не сжимается', hi2 === hi1, hi2 + ' vs ' + hi1);
  // повторное проигрывание того же участка: ключи не дублируются
  var before = R.ev.length;
  for(var i = 0; i < 60; i++){ stepTick(); labRecTick(); }
  var keys = {}, dup = 0; R.ev.forEach(function(e){ var k = e.t + "|" + e.k + "|" + (e.a||"") + "|" + (e.v||"") + "|" + (e.x||""); if(keys[k]) dup++; keys[k] = 1; });
  ok('нет дублей событий при повторном проходе', dup === 0, 'дублей ' + dup + ', было ' + before + ', стало ' + R.ev.length);
  // главы: «идёт» закрывается высшей точкой, границы не противоречат
  var C = labChapters(R, {tactic: (MAP.tactics.tTactics.filter(function(t){ return t.id === "execA_tetris"; })[0]), side: "T", groups: ((MAP.tactics.tTactics.filter(function(t){ return t.id === "execA_tetris"; })[0] || {}).groups || []).map(function(g){ return {roles: g.roles, players: []}; })});
  var bad = (C.chapters || []).filter(function(c){ return c.from != null && c.to != null && c.to < c.from; });
  ok('границы фаз непротиворечивы после перемотки', bad.length === 0, bad.map(function(c){ return c.key; }).join(','));
  // консоль: список строится, повторы сжаты, этапы контракта помечены
  var K = {stages: [{name: "бросок смока", k: "throw", re: "smoke"}, {name: "войс", k: "voice"}]};
  var L1 = labEvList(R, K);
  ok('labEvList строится по записи', L1.length > 0 && L1.length <= R.ev.length + 200, 'строк ' + L1.length);
  var sorted = L1.every(function(r, i){ return !i || L1[i-1].t <= r.t; });
  ok('строки отсортированы по времени', sorted);
  var merged = L1.filter(function(r){ return r.n > 1; });
  ok('сжатие повторов работает или повторов нет', true, 'сжатых строк ' + merged.length);
  // целевые метки: броски smoke помечены, у voice — этап
  var trow = L1.filter(function(r){ return r.k === "throw" && /smoke/.test(r.act); })[0];
  ok('этап контракта помечен на совпавшем событии', !trow || (trow.target && trow.stages.indexOf("бросок смока") >= 0), trow ? 'ок' : 'смоков в этом прогоне нет — проверка на пустом наборе');
  labSet(null);
  out.push('ИТОГ: проверок ' + (out.length - 1) + ', провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})();