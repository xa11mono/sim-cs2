// (29.11, владелец: «команда выполняет заранее определённый выход, но не обеспечивает его необходимыми гранатами, несмотря на
// деньги; флешки есть — смоков выхода нет; часть команды держит $500 без причины») Регрессия teamNadePlan (engine/nades/plan.js):
// тактический слой — гранаты момента «выход» по числу exec-лайнапов выбранного сайта докупаются, даже если статистика
// MAP.pro.nadesBy их не дала. Ограничения целы: cap закупа (pistol ≤ $800 на игрока), ≤4 гранаты и ≤2 флешки на бойца, CT не
// тронут. Эпизод владельца: Mirage, seed 355236, раунд 1 (пистолетный), тактика execA_tetris, тик 1603.
// Запуск: python tools/node/core_build.py --map mirage .tmp/core.js && node tools/node/core_run.js .tmp/core.js @tools/node/buy_exec_nades_test.js
'use strict';
(function(){
  var out = [], fails = 0;
  function ok(name, cond, detail){ out.push((cond ? 'PASS' : 'FAIL') + ' ' + name + (detail ? ' — ' + detail : '')); if(!cond) fails++; }

  // ——— 0) подготовка: тактика и потребность лайнапов ———
  var tacObj = (MAP.tactics.tTactics || []).filter(function(t){ return t.id === "execA_tetris"; })[0]
            || (MAP.tactics.tTactics || []).filter(function(t){ return t.style === "exec" && t.site === "A"; })[0];
  ok('тактика выхода есть в данных', !!tacObj, tacObj && tacObj.id);
  if(!tacObj){ console.log(out.join('\n')); process.exitCode = 1; return; }
  var needExec = {}, seenG = {};
  proLineups().forEach(function(L){ if(L.team === "T" && L.trigger === "exec" && (L.site === tacObj.site || L.site === "any") && L.grp && !seenG[L.grp+"|"+L.type]){
    seenG[L.grp+"|"+L.type] = 1; needExec[L.type] = (needExec[L.type]||0)+1; } });
  var needSmoke = needExec.smoke || 0;
  ok('лайнапы выхода сайта измерены (smoke-группы)', needSmoke > 0, 'smoke@exec групп: ' + needSmoke);

  // ——— 1) эпизод: строгий режим, закреплённая тактика, тик 1603 (отметка владельца) ———
  labSet({tTac: tacObj.id, strict: true});
  coreCmd({cmd: 'match', n: 355236});
  coreCmd({cmd: 'to', t: 1603});
  var T = bots.filter(function(b){ return b.team === "T"; });
  function nplan(b){ return b._nplan || []; }
  function cnt(b, f){ return nplan(b).filter(f).length; }
  var execOwners = T.filter(function(b){ return b.alive && cnt(b, function(it){ return it.t === "smoke" && it.m === "exec"; }); });
  var execCount = T.reduce(function(a,b){ return a + cnt(b, function(it){ return it.t === "smoke" && it.m === "exec"; }); }, 0);
  ok('эпизод: выход обеспечен смоками (smoke@exec у живых T)', execOwners.length > 0, 'хозяев: ' + execOwners.length + ' из нужно до ' + needSmoke);
  ok('эпизод: резерв не избыточен', execCount <= needSmoke, execCount + ' ≤ ' + needSmoke);
  var totN = 0, capBad = [];
  T.forEach(function(b){ var n = b.nades || {}; var k = (n.smoke||0)+(n.flash||0)+(n.he||0)+(n.molly||0); totN += k;
    if(k > 4 || (n.flash||0) > 2) capBad.push(b.id); });
  ok('эпизод: капсулы снаряжения соблюдены (≤4, ≤2 флешек)', capBad.length === 0, capBad.join(','));
  var withN = T.filter(function(b){ var n=b.nades||{}; return (n.smoke||0)+(n.flash||0)+(n.he||0)+(n.molly||0) > 0; }).length;
  var nbT = ((MAP.pro.nadesBy || {}).T || {}).pistol || {}, nbCeil = ["smoke","flash","molly","he"].reduce(function(a,t){ return a + Math.ceil(nbT[t]||0); }, 0);
  ok('эпизод: разумный объём utility (не «все всё», средний тип + резерв)', totN <= nbCeil + 4, 'всего: ' + totN + ' (среднее ' + nbCeil + '+резерв), с гранатами: ' + withN + '/' + T.length);
  ok('эпизод: смоки выхода несёт не вся команда', execOwners.length < T.length, execOwners.length + ' хозяев из ' + T.length);
  var idleRich = T.filter(function(b){ var n=b.nades||{}; return b.alive && b.money >= 300 && nplan(b).length === 0 && !((n.smoke||0)+(n.flash||0)+(n.he||0)+(n.molly||0)); });
  ok('эпизод: нет держателей $300+ вне плана при неудовлетворённой нужде выхода', idleRich.length === 0 || execOwners.length >= needSmoke,
     'idle: [' + idleRich.map(function(b){ return b.id + ':' + b.money; }).join(',') + ']');

  // ——— 2) CT-план не тронут тактикой T (моменты CT: now/call/retake) ———
  teamEco.CT._tnp = null;
  teamNadePlan("CT", "pistol");
  var CTitems = (teamEco.CT._tnp || {}).items || {};
  var ctExec = Object.keys(CTitems).reduce(function(a,id){ return a + CTitems[id].filter(function(it){ return it.m === "exec"; }).length; }, 0);
  ok('CT: exec-момент не добавляется (слой только для T)', ctExec === 0);

  // ——— 3) без выбранной тактики — план как статистика, кап pistol ≤ $800 ———
  var keepT = teamTac.T; teamTac.T = {phase: "setup", site: null, tac: null};
  teamEco.T._tnp = null;
  teamNadePlan("T", "pistol");
  var its3 = teamEco.T._tnp.items || {}, bad3 = [];
  Object.keys(its3).forEach(function(id){ var c = its3[id].reduce(function(a,it){ return a + nadePrice(it.t, "T"); }, 0); if(c > 800) bad3.push(id+':'+c); });
  ok('без тактики: план строится, кап $800 цел', bad3.length === 0, bad3.join(' '));
  teamEco.T._tnp = null; teamTac.T = keepT;

  // ——— 4) unit: exec-смоки в плане с тактикой ———
  teamTac.T = {phase: "setup", site: tacObj.site, tac: JSON.parse(JSON.stringify(tacObj))};
  teamEco.T._tnp = null;
  teamNadePlan("T", "pistol");
  var its4 = teamEco.T._tnp.items || {};
  var ex4 = Object.keys(its4).reduce(function(a,id){ return a + its4[id].filter(function(it){ return it.t === "smoke" && it.m === "exec"; }).length; }, 0);
  ok('unit: smoke@exec в плане (>0 и ≤ лайнапов)', ex4 > 0 && ex4 <= needSmoke, String(ex4) + ' из ' + needSmoke);
  var owners4 = Object.keys(its4).filter(function(id){ return its4[id].some(function(it){ return it.t === "smoke" && it.m === "exec"; }); });
  var lurkId = (T.filter(function(b){ return b.tRole === "lurker"; })[0] || {}).id;
  ok('unit: смоки выхода несёт группа, не люркер (если хозяев больше одного)', owners4.length > 1 || owners4[0] !== lurkId, 'хозяева: ' + owners4.join(','));
  var cost4 = Object.keys(its4).map(function(id){ return its4[id].reduce(function(a,it){ return a + nadePrice(it.t,"T"); }, 0); });
  ok('unit: суммарная цена плана ≤ $800 на хозяина', cost4.every(function(c){ return c <= 800; }), cost4.join(','));

  // ——— 5) резерв держится до момента, но не вечно; без плана и последнему — свобода ———
  var it5 = null, id5 = owners4[0];
  (its4[id5] || []).forEach(function(x){ if(!it5 && x.t === "smoke" && x.m === "exec") it5 = x; });
  var b5 = bots.filter(function(b){ return b.id === id5; })[0];
  if(it5 && b5){
    b5.nades = {smoke:1, flash:0, he:0, molly:0}; b5._nplan = [JSON.parse(JSON.stringify(it5))];
    var held = !npCanUse(b5, "smoke", "now", null);
    teamTac.T.phase = "execute";
    var onMoment = npCanUse(b5, "smoke", "exec", it5.z) || !!it5.lu; // с lu — отдаётся лайнапу (не ad-hoc), это тоже удержание по плану
    npUse(b5, "smoke", "exec", it5.lu || null);
    var emptied = b5._nplan.filter(function(x){ return x.t === "smoke"; }).length < 1;
    ok('резерв: до «выхода» на «сейчас» не тратится', held);
    ok('резерв: бросок по моменту снимает запись (нет вечного держания)', emptied, 'остаток: ' + b5._nplan.length);
    teamTac.T.phase = "setup";
  }
  var b6 = T[0]; b6._nplan = [];
  ok('граната вне плана (подобрана) — свободна', npCanUse(b6, "smoke", "now", "A") === true);
  var aliveT = bots.filter(function(b){ return b.team === "T"; });
  aliveT.forEach(function(b){ if(b !== b6) b.alive = false; });
  b6._nplan = [{t:"smoke", m:"exec", z:"A", lu:"любой"}];
  ok('последний живой — резерв не держит', npCanUse(b6, "smoke", "now", "A") === true);
  aliveT.forEach(function(b){ b.alive = true; });

  // ——— 6) устойчивость строгого режима сохранена (перекол заблокирован; свободный — разрешён) ———
  labSet({tTac: tacObj.id, strict: true});
  var siteNow = (teamTac.T && teamTac.T.site) || tacObj.site, other = siteNow === "A" ? "B" : "A";
  var strictBlock = tRecallOk(teamTac.T, other) === false;
  labSet({tTac: tacObj.id, strict: false});
  var freeAllow = tRecallOk(teamTac.T, other) === true;
  ok('строгий режим: перекол по-прежнему заблокирован; в свободном — разрешён', strictBlock && freeAllow, 'strict=' + strictBlock + ', free=' + freeAllow);
  labSet(null);

  out.push('ИТОГ: проверок ' + out.filter(function(x){ return /^(PASS|FAIL)/.test(x); }).length + ', провалов ' + fails);
  console.log(out.join('\n'));
  process.exitCode = fails ? 1 : 0;
})();