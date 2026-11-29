// [хозяева: npBought, npCanUse, npUse, npZoneOf, teamNadePlan] ======================= КОМАНДНЫЙ ПЛАН ГРАНАТ (v428, PRINCIPLES М160) =======================
// Одно место: какие гранаты команда покупает на раунд, у кого какая и на какой момент — и можно ли бойцу кинуть её сейчас.
// Владелец 25.10: «каждый покупает гранаты своей зоны и кидает их в своей зоне (ретейк, выбивание, помощь — исключение); часть
// оставляет на ретейк; у команды общая картина гранат». Данные (Mirage, 33 тыс. бросков про): с сайта на сайт про почти не кидают
// (CT до контакта 1 %, T 0 %); у CT до контакта 9,5 гранаты за раунд, по коллу 0,65, на ретейке 0,34 — у ботов было 5,5 / 2,2 / 0,05.
//   сколько каких гранат на раунд — MAP.pro.nadesBy (tools/pro/nades_pro.py: брошено за раунд на команду по типу раунда);
//   на какой момент и в какую зону — MAP.nadeplan (tools/map/nadeplan_bake.py: доли бросков про «момент|зона» для каждого типа).
//   момент: CT — now (до контакта) → call (увидели T) → retake;  T — now (сетап) → exec (выход) → postplant.
//   зона: A / B / mid — сторона карты (posSideOf, position): у CT — сторона его места в расстановке, у T — сайт его группы в тактике.
// План строится в закупе — после выбора тактики и расстановки (buyPhase, round): команда знает план раунда и покупает под него.
// Гранату на поздний момент раньше не кидают (её берегут) — кроме последнего живого; на свой момент и позже — можно.
// (v429) у T — ещё «фейк»: гранаты на другой сайт до настоящего выхода (тактика-фейк), тратятся там специально
var NP_ORDER = {CT: {now: 0, call: 1, retake: 2}, T: {now: 0, fake: 1, exec: 2, postplant: 3}};
var NP_LABEL = {now: "сейчас", call: "колл", retake: "ретейк", fake: "фейк", exec: "выход", postplant: "после планта"};

// зона места на карте: A / B / mid (сторона зоны — posSideOf)
function npZoneAt(x, y){
  var nm = zoneUserName(zoneIdAt(x, y)), s = nm ? posSideOf(nm) : null;
  if(!s){ var c = [["A", SITES.A], ["B", SITES.B], ["M", GEO.ctMid]].map(function(q){ return [q[0], DM.hypot(x-q[1].x, y-q[1].y)]; }).sort(function(a, d){ return a[1]-d[1]; }); s = c[0][0]; }
  return s === "M" ? "mid" : s;
}
// зона бойца в этом раунде — из плана раунда: CT — сторона мест его роли в расстановке; T — сайт его группы тактики (мид — TMID),
// лёркер — другой сайт (lurkerBrain), без группы — как раздаёт tBrain по стилю тактики
function npZoneOf(b){
  if(b.team === "CT"){
    var S = teamTac.CT && teamTac.CT.setup, R = S && S.roles && S.roles[b.tRole];
    var names = (R && R.pos) || (R && R.early && R.early.pos) || [], c = {};
    names.forEach(function(nm){ var s = posSideOf(nm); if(s) c[s] = (c[s]||0) + 1; });
    var s = Object.keys(c).sort(function(a, d){ return c[d] - c[a]; })[0] || (b.tRole === "anchorA" ? "A" : b.tRole === "anchorB" ? "B" : "M");
    return s === "M" ? "mid" : s;
  }
  var tt = teamTac.T, tac = tt && tt.tac; if(!tac) return "mid";
  var other = tac.site === "A" ? "B" : "A";
  if(b.tRole === "lurker") return tac.style === "fake" ? tac.fake : other;
  if(tac.style === "rush") return tac.site;
  var G = (tac.groups || []).filter(function(g){ return (g.roles || []).indexOf(b.tRole) >= 0; })[0];
  if(tac.style === "fake" && b.tRole === "support") return tac.fake;   // фейкеры (decide: поддержка и лёркер) — на фейковом сайте
  if(G) return G.stage === "TMID" ? "mid" : tac.site;
  if(tac.groups && tac.style !== "fake") return "mid";
  if(tac.style === "default") return (b.tRole === "entry" || b.tRole === "support") ? other : b.tRole === "awp" ? "mid" : tac.site;
  if(tac.style === "split") return (b.tRole === "entry" || b.tRole === "igl") ? tac.site : "mid";
  return b.tRole === "support" ? "mid" : tac.site;   // exec, fake: поддержка — мид / фейк, остальные — у цели
}
// момент плана гранат у лайнапа про (по его триггеру) — одно место для 320 (группы) и 390 (кто кидает)
function npMomentOfLineup(L){
  return L.team === "CT" ? ({timed:"now", call:"call", retake:"retake"}[L.trigger] || "now")
                         : ({insta:"now", setup:"now", exec:"exec", postplant:"postplant"}[L.trigger] || "now");
}
// (v430, М167) зоны мест роли CT в расстановке и соседние (граф знания, 210): лайнап «по времени» кидает тот, у чьих мест точка броска.
// Было — только сторона карты: опорник B с Van шёл в Hole / B Short кинуть HE в мид (700 ед. от поста). Нет расстановки — null (любой)
function npRoleZones(b){
  var S = teamTac.CT && teamTac.CT.setup, R = S && S.roles && S.roles[b.tRole];
  var names = (R && R.pos) || (R && R.early && R.early.pos) || []; if(!names.length) return null;
  var g = knowGraph(), set = {};
  names.forEach(function(nm){ var p = zonePoint(nm, GEO.ctMid); if(!p) return; var z = knowZoneAt(p.x, p.y); if(z == null) return;
    set[z] = 1; (g.adj[z] || []).forEach(function(a){ set[a] = 1; }); });
  return set;
}
// момент раунда для команды бойца сейчас
function npMomentNow(b){
  if(b.team === "CT"){ if(bomb && bomb.state === "planted") return "retake"; var ct = teamTac.CT; return (ct && ct.call && ct.call.count >= 1) ? "call" : "now"; }
  if(bomb && bomb.state === "planted") return "postplant";
  var tt = teamTac.T; if(tt && (tt.phase === "execute" || preExecNow(tt))) return "exec";
  return (tt && tt.fakeOn && tt.phase === "setup") ? "fake" : "now";
}
// доля «момент|зона» → выбор по случайному числу u
function npPick(sh, u){
  var ks = Object.keys(sh || {}); if(!ks.length) return ["now", null];
  var tot = ks.reduce(function(a, k){ return a + sh[k]; }, 0), r = u*tot;
  for(var i = 0; i < ks.length; i++){ r -= sh[ks[i]]; if(r <= 0) return ks[i].split("|"); }
  return ks[ks.length-1].split("|");
}
// план гранат команды на раунд: сколько — MAP.pro.nadesBy[team][rt]; каждая граната — момент и зона по долям про (MAP.nadeplan);
// её покупает боец этой зоны (меньше гранат в плане, больше денег), в зоне некому — кому угодно, тогда и зона — его.
// Возвращает {id: [типы]} (для закупа); у плана — items {id: [{t, m, z}]}: хозяин гранаты получает их при покупке (npBought)
function teamNadePlan(team, rt){
  var E = teamEco[team] || (teamEco[team] = {}), key = matchNum+":"+roundNum+":"+rt;
  if(E._tnp && E._tnp.k === key) return E._tnp.plan;
  var hr = function(n){ return hashRand(matchNum*131 + roundNum*17 + (team === "CT" ? 7 : 3) + n*29); };
  var NB = ((MAP.pro.nadesBy || {})[team] || {})[rt] || {}, SH = (MAP.nadeplan || {})[team] || {}, want = [], n = 0;
  ["smoke", "flash", "molly", "he"].forEach(function(t, ti){
    var e = NB[t] || 0, k = Math.floor(e) + (hr(ti+1) < e - Math.floor(e) ? 1 : 0);
    for(var i = 0; i < k; i++){ var mz = npPick(SH[t], hr(50 + n++)); want.push({t:t, m:mz[0], z:mz[1] === "mid" || mz[1] === "A" || mz[1] === "B" ? mz[1] : null}); }
  });
  // (v429) тактика-фейк: гранаты фейка — сколько про кидают на другой сайт до планта (MAP.nadeplan.fakeBy), из гранат «сейчас»
  var tac = team === "T" && teamTac.T && teamTac.T.tac;
  if(tac && tac.style === "fake" && tac.fake){
    var FB = (MAP.nadeplan || {}).fakeBy || {};
    ["smoke", "flash", "molly", "he"].forEach(function(t, ti){ var e = FB[t] || 0, k = Math.floor(e) + (hr(80+ti) < e - Math.floor(e) ? 1 : 0);
      for(var i = 0; i < k; i++){ var w = want.filter(function(x){ return x.t === t && x.m === "now"; })[0] || (want.push({t:t}), want[want.length-1]); w.m = "fake"; w.z = tac.fake; } });
  }
  // (29.11, владелец: «команда выполняет заранее определённый выход, но не обеспечивает его необходимыми гранатами, несмотря на
  // деньги») тактический слой поверх статистики: гранаты момента «выход» выбранного сайта — потребность этого раунда, условная
  // к выходу (MAP-лайнапы, измерена с демок). MAP.pro.nadesBy отвечает на «сколько в среднем бросают в таком раунде» — это
  // калибровка общего объёма, а не основание оставить выход без смоков (методика владельца 29.11, docs/PRINCIPLES.md): чего
  // не хватает из статистики того же типа и момента — добирается по числу лайнапов выхода (группа = одна граната). Хозяева и
  // покупка — обычные ограничения (cap, ≤4 на бойца, ≤2 флешек); что не влезло в бюджет — просто не покупается. CT не тронут
  var tT = team === "T" && teamTac.T && teamTac.T.tac;
  if(tT && tT.site){
    var needE = {}, seenG = {};
    proLineups().forEach(function(L){ if(L.team === "T" && L.trigger === "exec" && (L.site === tT.site || L.site === "any") && L.grp && !seenG[L.grp + "|" + L.type]){
      seenG[L.grp + "|" + L.type] = 1; needE[L.type] = (needE[L.type] || 0) + 1; } });
    Object.keys(needE).forEach(function(t){
      var have = want.filter(function(x){ return x.t === t && x.m === "exec"; }).length, miss = needE[t] - have; if(miss <= 0) return;
      var ofTeam = want.filter(function(x){ return x.t === t; }).length;
      var add = Math.min(miss, Math.max(0, Math.ceil(NB[t] || 0) - ofTeam));   // в пределах среднего типа — не разбираем запас моментa
      if(have === 0 && add < 1) add = 1;   // статистика не дала ни одной на «выход» — резервируется одна измеренного типа лайнапа (смок мид-контроля сохраняется)
      for(var i = 0; i < add; i++) want.push({t:t, m:"exec", z:tT.site});
    });
  }
  // При прямом exec без группы мида статистический жребий не должен отдавать несколько смоков
  // в now|mid, оставляя один смок на весь сайт. Сохраняем один смок контроля мида (инста/подход),
  // а лишние уже предусмотренные закупкой смоки переводим на ещё не обеспеченные критичные цели выхода.
  // Не увеличиваем количество, не отнимаем смоки у настоящей мид-группы, фейка или сплита.
  if(tT && tT.site && tT.style === "exec" && tT.groups && tT.groups.length &&
     !tT.groups.some(function(g){return g.stage === "TMID" || (g.via || []).some(function(n){return posSideOf(n) === "M";});})){
    var critG = {};
    proLineups().forEach(function(L){if(L.team === "T" && L.type === "smoke" && L.trigger === "exec" && L.grp && (L.site === tT.site || L.site === "any") && exuCritical(tT.site,L.to.x,L.to.y)) critG[L.grp]=true;});
    var missing = Object.keys(critG).length - want.filter(function(w){return w.t === "smoke" && w.m === "exec";}).length;
    var mid = want.filter(function(w){return w.t === "smoke" && w.m === "now" && w.z === "mid";});
    for(var mi=1;mi<mid.length && missing>0;mi++,missing--){mid[mi].m="exec";mid[mi].z=tT.site;}
  }
  // Выходная граната T должна относиться к выбранному сайту, а не к случайной зоне из маргинальной статистики.
  if(tT && tT.site) want.forEach(function(it){ if(it.m === "exec") it.z = tT.site; });
  var ps = bots.filter(function(o){ return o.team === team; }), zone = {}, plan = {}, items = {}, cost = {};
  ps.forEach(function(o){ zone[o.id] = npZoneOf(o); });
  var cap = rt === "pistol" ? function(o){ return 800; } : function(o){ return o.money; };
  want.forEach(function(it){
    var pr = nadePrice(it.t, team);
    var fits = function(o){ var have = plan[o.id] || []; return (cost[o.id]||0) + pr <= cap(o) && have.length < 4 && have.filter(function(x){ return x === it.t; }).length < (it.t === "flash" ? 2 : 1); };
    var ok = ps.filter(fits), inZ = ok.filter(function(o){ return !it.z || zone[o.id] === it.z; }), pool = inZ.length ? inZ : ok;
    if(!pool.length) return;
    pool.sort(function(a, c){ return ((plan[a.id]||[]).length - (plan[c.id]||[]).length) || (c.money - a.money); });
    var o = pool[0];
    // (док 6, п.1: «мид взяли без гранат» — у про 61 % смоков T «сейчас|мид», у ботов в м1 18 %) граната остаётся в зоне плана, даже если
    // её купил боец другой зоны (в зоне плана некому); раньше она получала зону хозяина — и смоки в мид у T с группами A/B пропадали
    (plan[o.id] = plan[o.id] || []).push(it.t); (items[o.id] = items[o.id] || []).push({t:it.t, m:it.m, z:it.z || zone[o.id]});
    cost[o.id] = (cost[o.id]||0) + pr;
  });
  // (v429) у гранаты «сейчас» и «выход» — конкретная цель из демок: лайнап про этой зоны на этот момент (группа одной цели, 320),
  // по долям про; одна цель — одна граната. Хозяин кинет её, когда придёт время лайнапа (lineups: розыгрыш лайнапа — по плану)
  var taken = {}, gi = 0;
  Object.keys(items).forEach(function(id){ var ob = bots.filter(function(o){ return o.id === id; })[0], RZ = team === "CT" && ob ? npRoleZones(ob) : null;
    items[id].forEach(function(it){
    var trig = team === "CT" ? (it.m === "now" ? ["timed"] : null) : (it.m === "now" ? ["insta","setup"] : it.m === "exec" ? ["exec"] : null);
    if(!trig) return;
    var site = team === "T" && teamTac.T && teamTac.T.site, G = {}, tot = 0;
    proLineups().forEach(function(L){
      if(L.team !== team || L.type !== it.t || trig.indexOf(L.trigger) < 0 || taken[L.grp]) return;
      if(team === "T" && L.site !== "any" && L.site !== site) return;
      // зона цели — зона хозяина: CT — откуда бросок, T — куда падает (и «сейчас», и выход; v430: у T «сейчас» не сверялась — entry группы B
      // получал смок на Stairs и шёл назад к T Ramp, м1 Mirage р8). CT — ещё и у мест своей роли (npRoleZones)
      if(it.z && npZoneAt(team === "CT" ? L.from.x : L.to.x, team === "CT" ? L.from.y : L.to.y) !== it.z) return;
      if(RZ && !RZ[knowZoneAt(L.from.x, L.from.y)]) return;
      G[L.grp] = (G[L.grp] || 0) + L.prob;
    });
    var ks = Object.keys(G);
    if(team === "T" && it.t === "smoke" && it.m === "exec" && site){
      var ck=ks.filter(function(k){return (PRO_GROUPS[k] || []).some(function(L){return exuCritical(site,L.to.x,L.to.y);});});
      if(ck.length) ks=ck;
    }
    ks.forEach(function(k){ tot += G[k]; }); if(!tot) return;
    var r = hr(300 + gi++) * tot, pick = ks[ks.length-1];
    for(var i = 0; i < ks.length; i++){ r -= G[ks[i]]; if(r <= 0){ pick = ks[i]; break; } }
    it.lu = pick; taken[pick] = 1;
  }); });
  E._tnp = {k:key, plan:plan, items:items};
  return plan;
}
// (v429) лайнап этой группы запланирован командой на раунд — у кого-то из живых граната с этой целью
// (v511) есть ли у карты лайнап про T со смоком выхода на сайт (тогда смоки выхода — только из лайнапов, 420)
// Только владелец плана освобождает сорванную цель. Не меняет запас или другие моменты.
function npReleaseExecSmoke(grp){
  bots.forEach(function(b){ if(b.team === "T") (b._nplan || []).forEach(function(it){ if(it.t === "smoke" && it.m === "exec" && it.lu === grp) it.lu = null; }); });
}
// Резервный вариант — другая измеренная цель выхода, а не произвольная координата из геометрии.
// Существующий план получает группу; назначение/физика остаются у lineupTick/throwNade.
function npBindExecSmoke(tt){
  if(!tt || tt.phase !== "setup" || tt.saving || !preExecWalk(tt)) return false;
  if(!bots.some(function(b){return b.team === "T" && b.alive && b.nades && b.nades.smoke > 0 && !b.nadeTask && (b._nplan || []).some(function(it){return it.t === "smoke" && it.m === "exec" && !it.lu;});})) return false;
  var E = exuCur(), used = {}, bound = false;
  Object.keys(E.items).forEach(function(k){ var it = E.items[k]; if(it.site === tt.site && it.grp) used[it.grp] = true; });
  bots.forEach(function(b){ if(b.team === "T") (b._nplan || []).forEach(function(it){ if(it.lu) used[it.lu] = true; }); });
  bots.forEach(function(b){
    if(!b.alive || b.team !== "T" || b.tRole === "lurker" || !b.nades || b.nades.smoke <= 0 || b.nadeTask || (b.nadeQueue || []).some(function(t){return t.type === "smoke";}) || b._sawEnemy || b.state === "engage" || b.state === "retreat" || b.planting || bomb.carrier === b || !taskCanSet(b,"lineup")) return;
    var p = (b._nplan || []).filter(function(it){return it.t === "smoke" && it.m === "exec" && !it.lu;})[0]; if(!p) return;
    var best = null, dist = Infinity;
    proLineups().forEach(function(L){
      if(L.team !== "T" || L.type !== "smoke" || L.trigger !== "exec" || (L.site !== tt.site && L.site !== "any") || used[L.grp] || nadeFlags["lu"+L.id] || exuSmokeCovered(L.to.x,L.to.y) || !exuCritical(tt.site,L.to.x,L.to.y) || luBehind(b,L.from)) return;
      if(DM.hypot(b.x-L.from.x,b.y-L.from.y) >= EXEC_REACH) return;
      if(Object.keys(E.items).some(function(k){var it=E.items[k]; return it.site === tt.site && /^(planned|assigned|flying|forming|ready)$/.test(it.state) && DM.hypot(it.x-L.to.x,it.y-L.to.y) < NADE.smoke.radius;})) return;
      var d=pathLenTo(b,L.from.x,L.from.y);
      if(d < EXEC_REACH && d < dist){best=L;dist=d;}
    });
    if(best){p.lu=best.grp; used[best.grp]=true; bound=true; logEvent("T: резервный лайнап выхода — "+best.name+" ("+b.id+")");}
  });
  return bound;
}
function npHasExecSmoke(site){ return proLineups().some(function(L){ return L.team === "T" && L.trigger === "exec" && L.type === "smoke" && (L.site === site || L.site === "any"); }); }
function npPlanned(L){ return bots.some(function(o){ return o.alive && o.team === L.team && (o._nplan || []).some(function(it){ return it.lu === L.grp; }); }); }
function npOwner(b, L){ return (b._nplan || []).some(function(it){ return it.lu === L.grp; }); }
// (v429) может ли враг быть у точки — по тому, что команда знает: все живые враги недавно (≤ 4 с) замечены далеко (> 900) — нет.
// Граната на тайминг «на всякий случай» в место, где врага точно нет, не летит (остаётся на потом). Как smokeEnemyPossible (smoke-react)
function npFoeMaybe(team, pt){
  var foe = team === "CT" ? "T" : "CT", BL = kvLast(team), alive = 0, away = 0;
  bots.forEach(function(e){ if(e.team !== foe || !e.alive) return; alive++; var L = BL[e.id]; if(L && tick - L.tick < 4*TICK_HZ && DM.hypot(L.x-pt.x, L.y-pt.y) > 900) away++; });
  return alive > away;
}
// (v429) флешка — только под пик: рядом с точкой (≤ 700) свой собирается выглянуть (ранний пик CT, проба T) или команда ждёт там врага
// (00_PLAN п.14, ответ 7А, 05.11) флешка под пик — под конкретного выглядывающего, не того, кто кидает: свой, кто уже выглядывает (ранний
// пик, проба) в ЗОНУ хлопка (куда смотрит его пик — post.look). Раньше — любой пик в 700 ед. от точки: флешку «на мид» оправдывал пик CT4
// в сторону A (разбор отметок п.14), и под неё никто не выходил. Кто выходит под флешку, если в эту зону никто не выглядывает, и откуда —
// вопрос владельцу (ранний пик мидера ведёт на Top Mid — так не надо). Ответ — выглядывающий или null; он ждёт хлопка (throw: _waitPopKey)
function npPeekReady(team, pt, thrower){
  var Z = npZoneAt(pt.x, pt.y), best = null, bd = Infinity;
  bots.forEach(function(o){ if(o === thrower || !o.alive || o.team !== team || !o.post || !/^(earlyPeek|probe)/.test(o.post.tag)) return;
    var lk = o.post.look || o.post; if(npZoneAt(lk.x, lk.y) !== Z) return;
    var d = DM.hypot(o.post.x-pt.x, o.post.y-pt.y); if(d < bd){ bd = d; best = o; } });
  return best;
}
// перед закупом: гранаты, оставшиеся с прошлого раунда, — без плана (кидать можно в любой момент)
function npRoundStart(b){ b._nplan = []; if(b.nades) ["smoke","flash","molly","he"].forEach(function(t){ for(var i = 0; i < (b.nades[t]||0); i++) b._nplan.push({t:t, m:"now", z:null}); }); }
// куплена граната t — у бойца появляется запись плана (момент и зона); не из плана — «сейчас», своя зона
function npBought(b, t){
  var E = teamEco[b.team] || {}, cur = E._tnp && E._tnp.k.indexOf(matchNum+":"+roundNum+":") === 0;
  var L = (cur && E._tnp.items && E._tnp.items[b.id]) || [], i;   // (v429) только план этого раунда (после смены сторон висел прошлый)
  for(i = 0; i < L.length; i++) if(L[i].t === t && !L[i].got){ L[i].got = true; (b._nplan = b._nplan || []).push({t:t, m:L[i].m, z:L[i].z, lu:L[i].lu}); return; }
  (b._nplan = b._nplan || []).push({t:t, m:"now", z:npZoneOf(b)});
}
// можно ли бойцу кинуть гранату t на момент m в зону z (z = null — зона не важна): есть граната, отложенная не на более поздний
// момент (и в своей зоне, если зона задана); последний живой — что угодно; граната вне плана (подобрал) — свободна
function npCanUse(b, t, m, z){
  var L = (b._nplan || []).filter(function(it){ return it.t === t; });
  if(!L.length || aliveCount(b.team) === 1) return true;
  var O = NP_ORDER[b.team];
  // (Г3, 04.11, разбор отметок п.9: T3 бросил запланированный смок Connector «себе» в бою — цель осталась без хозяина, её отдали лёркеру
  // за 1300 ед.) граната, закреплённая за целью лайнапа (lu), до конца своего момента — только для этой цели (её кидает лайнап, 390)
  return L.some(function(it){ return O[it.m] <= O[m] && (!z || !it.z || it.z === z) && !(it.lu && O[it.m] === O[m] && npLuOpen(it.lu)); });
}
// (В142, v580) закреплённая за целью лайнапа граната держится за ней, пока окно этой цели открыто: CT по времени — до at + 12 с (lineups:
// окно броска), T «сейчас» (инста / сетап) — пока идёт сетап. Окно прошло, лайнап не полетел — граната свободна (задержать, своя).
// Было: закреплена до конца момента «сейчас» — у CT весь раунд до колла; облако v579a2 м7 + м13: 60 из 154 гранат с лайнапом не брошены,
// прогон 240: CT погибают с 5,2 гранатами за раунд
function npLuOpen(grp){
  var G = PRO_GROUPS[grp]; if(!G || !G.length) return true;
  var L0 = G[0], since = tick - roundStartTick;
  if(L0.team === "CT" && L0.trigger === "timed") return G.some(function(L){ return since < ((L.at || 0) + 12)*TICK_HZ; });
  if(L0.team === "T" && (L0.trigger === "insta" || L0.trigger === "setup")) return !teamTac.T || teamTac.T.phase === "setup";
  return true;
}
// почему нельзя — для лога: на какой момент она отложена
function npWhyNot(b, t){ var it = (b._nplan || []).filter(function(q){ return q.t === t; })[0]; return it ? "бережёт на «"+(NP_LABEL[it.m] || it.m)+"»" : ""; }
// граната брошена — запись плана снята: той, что на этот момент, иначе самой ранней из доступных
function npUse(b, t, m, lu){
  var L = b._nplan || [], O = NP_ORDER[b.team], best = -1;
  // (Г3) брошен лайнап цели lu — снимается её запись; иначе — запись без цели (закреплённые за целью не тратятся на другое)
  if(lu) for(var j = 0; j < L.length; j++) if(L[j].t === t && L[j].lu === lu){ L.splice(j, 1); return; }
  // (00_PLAN п.7) цель lu кинул не её хозяин — граната хозяина больше не закреплена за ней (остаётся ему на свой момент)
  if(lu) bots.forEach(function(o){ if(o !== b && o.team === b.team) (o._nplan || []).forEach(function(it){ if(it.lu === lu) it.lu = null; }); });
  for(var i = 0; i < L.length; i++){ if(L[i].t !== t || L[i].lu) continue; if(L[i].m === m){ best = i; break; } if(O[L[i].m] <= O[m] && (best < 0 || O[L[i].m] < O[L[best].m])) best = i; }
  if(best < 0) for(i = 0; i < L.length; i++){ if(L[i].t !== t) continue; if(L[i].m === m){ best = i; break; } if(O[L[i].m] <= O[m] && (best < 0 || O[L[i].m] < O[L[best].m])) best = i; }
  if(best < 0) for(i = 0; i < L.length; i++) if(L[i].t === t){ best = i; break; }
  if(best >= 0) L.splice(best, 1);
}
// (00_PLAN п.14, владелец 05.11: «он говорит — накиньте мне флешку; ближайший, если рядом лайнап, бежит на лайнап, не подставляясь под
// другие позиции и не теряя свою; иначе кидает оттуда, где стоит; контакт не перебивает; хлопок — он пикает») одно место «попросить
// флешку под пик» — для любого выглядывающего (prePeekTick 250, ранний пик CT 320). Помогает свой с флешкой, без задания гранаты, не в бою,
// кому сейчас можно взять задачу «гранаты» (taskCanSet — важнее задачи не перебиваются) и у кого флешка не отложена на другой момент (план).
// Как: (1) лайнап флешки про своей стороны, хлопок которого — у точки (≤ порога «долетит» флешки, nadeAimLimit), точка броска по пути
// (luBehind) и не видна тем, кого команда видела / слышала за SITE_SEEN_SEC; (2) с места — точка в FLASH_ASK_R. Из возможных — кто раньше
// хлопнет (дорога + запал); позже FLASH_ASK_WAIT — никто (выглядывающий не ждёт дольше). Ответ — помощник или null; выглядывающий ждёт хлопка
var FLASH_ASK_WAIT = 3.5, FLASH_ASK_R = 700;   // с, ед. — те же проектные числа, что в «флешу под пик» v506 (look-peek)
// (владелец 05.11: «за шесть раундов хотя бы в трёх-четырёх, не при каждом случае») — одна просьба на команду за раунд: проектное число из
// слов владельца (замер облака до предела: м7 — 10 просьб в 6 раундах из 10, м11 — 18 в 8 из 8; из 28 хлопнули 9)
var FLASH_ASK_PER_ROUND = 1, FLASH_ASK_N = {};
function nadeAskFlash(b, pt, why, type, forC){   // (22.11, Ж23) forC — заказ под задачу просящего (380 nadeOwnerOk): умерла задача — флешку не кидают
  // (v554) type — «he»: HE в смок (smokeHeTick, smoke-react) просит того, у кого она есть; лимит на раунд — свой у каждого типа
  type = type || "flash"; var fl = type === "flash";
  var nk = matchNum+":"+roundNum+":"+b.team+(fl ? "" : ":"+type); if((FLASH_ASK_N[nk]||0) >= FLASH_ASK_PER_ROUND) return null;
  var foe = b.team === "CT" ? "T" : "CT", BL = kvLast(b.team), fuse = (NADE[type].fuse || NADE.flash.fuse)/TICK_HZ, lim = nadeAimLimit(type, false);
  var seenBy = function(F){ return bots.some(function(e){ if(e.team !== foe || !e.alive) return false; var q = BL[e.id];
    return q && tick - q.tick <= SITE_SEEN_SEC*TICK_HZ && hasLOS(q.x, q.y, F.x, F.y); }); };
  var LU = proLineups().filter(function(L){ return L.team === b.team && L.type === type && DM.hypot(L.to.x-pt.x, L.to.y-pt.y) <= lim; });
  var C = [];
  bots.forEach(function(o){
    if(o === b || !o.alive || o.team !== b.team || !o.nades || !(o.nades[type] > 0) || o.nadeTask || o._sawEnemy || o.state !== "patrol" || o.planting || o.defusing) return;
    if(!taskCanSet(o, "lineup") || !npCanUse(o, type, npMomentNow(o), null)) return;
    // (владелец 05.11: «если стрелялся, прикрывал, держал важный угол или знал, что там вот-вот будет враг — понятно; а если может уйти и точно
    // ничего не произойдет — почему бы не кинуть») бой и задачи важнее гранаты (прикрыть, подпушить, ретейк…) отсекает taskCanSet; держит угол,
    // на который вот-вот выйдут: враг, которого команда видела / слышала за SITE_SEEN_SEC, видит его или его пост — не отвлекается
    if(seenBy(o) || (o.post && seenBy(o.post))) return;
    if(DM.hypot(o.x-pt.x, o.y-pt.y) <= FLASH_ASK_R) C.push({o:o, t:fuse});
    LU.forEach(function(L){ var F = L.from, t = pathLenTo(o, F.x, F.y)/SPEED + fuse;
      if(t <= FLASH_ASK_WAIT && !luBehind(o, F) && !seenBy(F)) C.push({o:o, t:t, L:L}); });
  });
  C.sort(function(p, q){ return p.t - q.t; });
  // с места — бросает сразу (не долетает отсюда — просьба следующему); с лайнапа — идёт на точку броска (срок — FLASH_ASK_WAIT)
  var got = null;
  for(var i = 0; i < C.length && !got; i++){ var c = C[i], o = c.o;
    if(c.L){ o.nadeTask = {type:type, x:c.L.to.x, y:c.L.to.y, from:{x:c.L.from.x, y:c.L.from.y}, until: tick + FLASH_ASK_WAIT*TICK_HZ, why:why, start:tick, lob:true, range:4000, now:true, lineup:true, npm:npMomentNow(o), forC: forC || null}; nadeTaskObserved(o); got = c; }
    else if(throwNade(o, type, pt.x, pt.y, true, why)) got = c;
  }
  if(!got) return null;
  FLASH_ASK_N[nk] = (FLASH_ASK_N[nk]||0) + 1;
  if(!fl){ voiceLog(b.team, "ask"+type+b.id+roundNum, b.id, "дайте HE "+calloutName(pt.x, pt.y).replace(/^на /, "")+" — "+got.o.id); return got.o; }
  moveWaitPop(b, tick + Math.round(FLASH_ASK_WAIT*TICK_HZ), "pop:"+why, "flash-ask");
  voiceLog(b.team, "askfl"+b.id+roundNum, b.id, "накиньте флешку "+calloutName(pt.x, pt.y).replace(/^на /, "")+" — "+got.o.id+(got.L ? " с лайнапа" : "")+", выхожу на хлопок");
  return got.o;
}
