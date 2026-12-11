// [хозяева: labRecStart, labRecTick, labRecStop, labRecReport, labZoneName, labStartReached, labSit, labTaskCat] (28.11, Scenario Lab S-8 / S-10) запись сценария лаборатории — ТОЛЬКО НА ЧТЕНИЕ: события
// симуляции через шину simEvOn (engine/match/journal.js: убийства, урон, броски и разрывы гранат, войс, смена сайта, конец раунда) и опрос
// состояния после тика (фаза и тактика T, расстановка CT, бомба — закладка / установлена / дефуз / взрыв, отклонённые переколы строгого
// режима). Пишет только свою переменную LABREC (класс «диагностика», вне снимка): решения, RNG и порядок исполнения не меняются
// (проверка — отпечаток с записью и без). labRecTick зовёт драйвер (страница лаборатории или tools/lab/run.js) после stepTick, игра его не
// зовёт. Перемотка восстанавливает игру снимком (src/snapshot.js mkGoTo) — запись на ней не пересобирается: события с тиком больше
// текущего при пересчёте не дублируются (ключ события — тик + вид + участники).
var LABREC = null, LABREC_HOOKED = false;   // подписка на шину — один раз за страницу
function labRecStart(meta){
  LABREC = {on: true, meta: meta || {}, t0: tick, round0: roundNum, match: matchNum, ev: [], keys: {}, last: {}, end: null, path: {}, start: null};
  if(!LABREC_HOOKED){ LABREC_HOOKED = true;
    var put = function(e){ var R = LABREC; if(!R || !R.on) return; var k = e.t + "|" + e.k + "|" + (e.a || "") + "|" + (e.v || "") + "|" + (e.x || "");
      if(R.keys[k]) return; R.keys[k] = 1; R.ev.push(e); };
    var id = function(b){ return b && b.id != null ? b.id : null; };
    simEvOn("feedKill", function(ph, A){ if(ph === "in") put({t: tick, k: "kill", a: id(A[0]), v: id(A[1]), x: A[2] || null, hs: !!A[3], px: A[1] ? Math.round(A[1].x) : null, py: A[1] ? Math.round(A[1].y) : null}); });
    simEvOn("applyDamage", function(ph, A, r){ if(ph === "out" && A[1]) put({t: tick, k: "dmg", a: id(A[0]), v: id(A[1]), x: Math.round(A[2] || 0), src: A[3] || null}); });
    simEvOn("throwNade", function(ph, A, res){ if(ph === "out" && res && A[0]) put({t: tick, k: "throw", a: id(A[0]), x: A[1], why: A[5] || null, tx: Math.round(A[2] || 0), ty: Math.round(A[3] || 0), px: A[0] ? Math.round(A[0].x) : null, py: A[0] ? Math.round(A[0].y) : null}); });
    simEvOn("detonate", function(ph, A){ var n = A[0]; if(ph === "in" && n) put({t: tick, k: "det", a: n.owner || (n.thrower && n.thrower.id) || n.by || null, x: n.type, px: Math.round(n.x || 0), py: Math.round(n.y || 0)}); });
    simEvOn("voiceFeed", function(ph, A){ if(ph === "in") put({t: tick, k: "voice", a: A[1] || null, v: A[0], x: String(A[2] || "").slice(0, 160), kind: A[3] || null}); });
    simEvOn("tSetSite", function(ph, A){ if(ph === "in" && A[0] && A[1] && A[0].site !== A[1]) put({t: tick, k: "recall", a: A[0].site || null, v: A[1]}); });
    simEvOn("endRound", function(ph, A){ if(ph === "in") put({t: tick, k: "roundEnd", a: A[0], x: A[1] || null, r: roundNum}); });
  }
  return LABREC;
}
// после тика: изменения, которых нет в шине (фаза / тактика, расстановка CT, бомба, отклонённые переколы)
function labRecTick(){
  var R = LABREC; if(!R || !R.on) return;
  if(!R.rs) R.rs = {}; if(!R.rm) R.rm = {};
  if(!(roundNum in R.rs)){ R.rs[roundNum] = tick; var av = function(t){ var L = bots.filter(function(b){ return b.team === t; }); return L.length ? L.reduce(function(s, b){ return s + (b.money || 0); }, 0)/L.length : 0; };
    R.rm[roundNum] = {T: av("T"), CT: av("CT"), side: (typeof SIDE_TEAM !== "undefined" && SIDE_TEAM) ? (SIDE_TEAM.T + "|" + SIDE_TEAM.CT) : bots.map(function(b){ return b.id + b.team; }).join(","), prob: typeof PROB !== "undefined" ? PROB.n.stall + PROB.n.nav : 0}; }
  var put = function(e){ var k = e.t + "|" + e.k + "|" + (e.a || "") + "|" + (e.v || "") + "|" + (e.x || ""); if(R.keys[k]) return; R.keys[k] = 1; R.ev.push(e); };
  var T = teamTac && teamTac.T, L = R.last;
  if(T){ var tac = T.tac && T.tac.id || null;
    if(T.phase !== L.phase || tac !== L.tac){ put({t: tick, k: "phase", a: T.phase || null, v: tac, x: T.site || null, r: roundNum}); L.phase = T.phase; L.tac = tac; }
    var nb = (T.labBlocked || []).length; if(nb > (L.nb || 0)){ T.labBlocked.slice(L.nb || 0).forEach(function(e){ put({t: tick, k: "blocked", a: e.from, v: e.to, x: e.kind, why: e.why, ph: e.phase}); }); }
    L.nb = nb; }
  var ct = typeof CTSET_DBG !== "undefined" && CTSET_DBG && CTSET_DBG.round === roundNum ? CTSET_DBG.pick : null;
  if(ct && ct !== L.ct){ put({t: tick, k: "ctSetup", a: ct, r: roundNum}); L.ct = ct; }
  var bs = bomb ? (bomb.state === "planted" && bots.some(function(b){ return b.alive && b.defusing; }) ? "defusing" : bomb.state) + (bots.some(function(b){ return b.alive && b.planting; }) ? "+planting" : "") : null;
  if(bs !== L.bomb){ put({t: tick, k: "bomb", a: bs, v: L.bomb || null, px: bomb && Math.round(bomb.x || 0), py: bomb && Math.round(bomb.y || 0)}); L.bomb = bs; }
  // маршрут по зонам: только смены зоны (раз в 8 тиков — дешевле, чем каждый тик; переход через зону короче 8 тиков может не попасть)
  if(tick % 8 === 0) bots.forEach(function(b){ var P = R.path[b.id] || (R.path[b.id] = []), z = b.alive ? labZoneName(b.x, b.y) : "†", L0 = P[P.length - 1];
    if(!L0 || L0[1] !== z) P.push([tick, z]); });
  // начало раунда (первый живой тик): роли, снаряжение, тактика и расстановка — для проверки закупки, ролей и направлений
  if(!R.start && roundState === "live") R.start = {tick: tick, tac: T && T.tac && T.tac.id, site: T && T.site, ct: ct, roles: bots.reduce(function(o, b){ o[b.id] = b.tRole || b.role || null; return o; }, {}),
    loadout: bots.reduce(function(o, b){ o[b.id] = {team: b.team, primary: b.primary || null, weapon: b.weapon && b.weapon.key || null, nades: JSON.parse(JSON.stringify(b.nades || {})), money: b.money}; return o; }, {})};
  // (S-20, главы и дорожки) начало раунда и смены вида занятия игроков (раз в 8 тиков): закупка, движение, ожидание, гранаты, бой, бомба, ретейк, сейв
  if(roundState === "live" && R.liveRound !== roundNum){ R.liveRound = roundNum; put0({t: tick, k: "live", r: roundNum}); }
  if(tick % 8 === 0){ if(!R.tk) R.tk = {}; bots.forEach(function(b){ var K = R.tk[b.id] || (R.tk[b.id] = []), c = b.alive ? labTaskCat(b) : "мёртв", L1 = K[K.length - 1];
    if(!L1 || L1[1] !== c) K.push([tick, c, b._task ? b._task.tag : (b.post ? b.post.tag : null)]); }); }
  R.tick = tick;
}
function put0(e){ var R = LABREC, k = e.t + "|" + e.k; if(!R || R.keys[k]) return; R.keys[k] = 1; R.ev.push(e); }
// вид занятия игрока по его задаче (TASK_LEVEL, engine/bot/task.js) — только для дорожек показа
function labTaskCat(b){ if(roundState !== "live") return "закупка"; var t = String(b._task ? b._task.tag : (b.post ? b.post.tag : ""));
  if(b.planting || b.defusing || /^(plantspot|defuse|stopplant|antidefuse|bombEscort|bombWait|coverplant|postplant|bombwatch)/.test(t)) return "бомба";
  if(/^(lineup|smokeWait|smokeLine|utilWait|utilHold)$/.test(t)) return "гранаты / ожидание";
  if(/^(contact|tradeR$|repos|ambush$|backstab$|earlyPeek|probe)/.test(t) || (b._visible || []).length) return "бой";
  if(/^retake/.test(t)) return "ретейк"; if(/^save/.test(t)) return "сейв"; if(/^(endhunt|hunt$|clutch)/.test(t)) return "охота / клатч";
  if(/^(route:|rotate|gather|fill$|fetch|shift$|rebal|flank)/.test(t) || (b._route && !b.atPost)) return "движение";
  return "позиция"; }
// зона по месту — прямой проход по многоугольникам набора карты (ZONEMAP), без кэшей игры
function labZoneName(x, y){ var Z = ZONEMAP && ZONEMAP.zones; if(!Z) return null;
  for(var i = 0; i < Z.length; i++) if(pointInPoly(x, y, Z[i].points)) return zoneMainName(ZONE_NAMES[Z[i].id]) || String(Z[i].id); return null; }
// отчёт о тактике по записи (S-5 / S-6 / S-10): наблюдения, а не вердикт — тактика, роли, закупка гранат, маршрут групп против
// предусмотренных направлений (via), броски, переколы (и отклонённые строгим режимом), плант, исход раунда; события конца (механика,
// тактика, раунд, запись); исход проверки — предложение: подтверждённую ошибку и «корректно» ставит разбор / владелец, не наблюдатель
function labRecReport(){
  var R = LABREC; if(!R) return null;
  var S = R.start || {}, tac = (MAP.tactics.tTactics || []).filter(function(t){ return t.id === S.tac; })[0] || null, norm = function(n){ return normZoneName(n || ""); };
  var byRole = function(roles){ return Object.keys(S.roles || {}).filter(function(id){ return roles.indexOf(S.roles[id]) >= 0 && (S.loadout[id] || {}).team === "T"; }); };
  var plant = R.ev.filter(function(e){ return e.k === "bomb" && e.a === "planted"; })[0] || null, end = R.ev.filter(function(e){ return e.k === "roundEnd"; })[0] || null;
  var until = plant ? plant.t : end ? end.t : R.tick;
  var groups = tac ? (tac.groups || []).map(function(g){ var ids = byRole(g.roles || []);
    return {roles: g.roles, via: g.via, players: ids.map(function(id){ var zs = (R.path[id] || []).filter(function(p){ return p[0] <= until; }).map(function(p){ return p[1]; }),
      want = (g.via || []).map(norm), seen = zs.map(norm), hit = want.filter(function(v){ return seen.indexOf(v) >= 0; });
      return {id: id, role: S.roles[id], zones: zs, viaReached: hit.length + " из " + want.length, missed: want.filter(function(v){ return seen.indexOf(v) < 0; })}; })}; }) : [];
  var inG = {}; groups.forEach(function(g){ g.players.forEach(function(p){ inG[p.id] = 1; }); });
  var others = Object.keys(S.roles || {}).filter(function(id){ return (S.loadout[id] || {}).team === "T" && !inG[id]; }).map(function(id){ return {id: id, role: S.roles[id], zones: (R.path[id] || []).filter(function(p){ return p[0] <= until; }).map(function(p){ return p[1]; })}; });
  var thrown = R.ev.filter(function(e){ return e.k === "throw"; }), bought = {};
  Object.keys(S.loadout || {}).forEach(function(id){ var N = S.loadout[id].nades || {}; Object.keys(N).forEach(function(k){ if(N[k] > 0) bought[id] = (bought[id] || []).concat([k + "×" + N[k]]); }); });
  var unused = Object.keys(bought).map(function(id){ var used = thrown.filter(function(e){ return e.a === id; }).length, have = Object.keys(S.loadout[id].nades).reduce(function(s, k){ return s + (S.loadout[id].nades[k] || 0); }, 0);
    return have > used ? {id: id, team: S.loadout[id].team, left: have - used} : null; }).filter(Boolean);
  var outcome = !S.tac ? "условие проверки не возникло" : !R.end ? "проверка не завершена" : R.end.reason === "manual" ? "проверка не завершена" : R.end.reason === "error" ? "техническая ошибка" : "недостаточно данных";
  return {tactic: tac ? {id: tac.id, name: tac.name, site: tac.site, style: tac.style, setupEnd: tac.setupEnd} : null, ctSetup: S.ct || null, strict: !!(LAB && LAB.strict), roles: S.roles || {},
    loadout: S.loadout || {}, groups: groups, others: others, nades: {bought: bought, thrown: thrown.length, byTeam: {T: thrown.filter(function(e){ return (S.loadout[e.a] || {}).team === "T"; }).length, CT: thrown.filter(function(e){ return (S.loadout[e.a] || {}).team === "CT"; }).length}, unused: unused},
    recalls: R.ev.filter(function(e){ return e.k === "recall"; }), blocked: R.ev.filter(function(e){ return e.k === "blocked"; }), phases: R.ev.filter(function(e){ return e.k === "phase"; }),
    ends: {mechanic: plant ? {tick: plant.t, what: "бомба установлена"} : null, tactic: plant ? {tick: plant.t, what: "выход завершён плантом"} : end ? {tick: end.t, what: "раунд закончился до планта"} : null,
      round: end ? {tick: end.t, winner: end.a, reason: end.x} : null, record: R.end},
    outcome: outcome};
}
// конец записи: причина (natural — раунд закончился, goal — цель механики, abandon — тактика обоснованно прекращена, impossible — исполнение
// невозможно, manual — остановил владелец, error — техническая ошибка); ручная остановка и ошибка успешной проверкой не считаются
function labRecStop(reason, note){
  var R = LABREC; if(!R) return null; R.on = false; R.end = {tick: tick, round: roundNum, reason: reason || "natural", note: note || ""}; return R;
}
// условие старта сценария (одно определение для страницы и tools/lab/run.js): закупка / после занятия карты / перед исполнением / первый
// контакт / после планта / клатч, и ситуации «sit:<вид>[:аргумент]» (labSit) — то, что лаборатория ищет при запуске
function labStartReached(st){ var T = teamTac && teamTac.T; st = st || "buy";
  if(st.indexOf("sit:") === 0) return !!labSit(st.slice(4));
  if(st === "buy") return true;
  if(st === "setup") return roundState === "live" && !!T && T.phase !== "freeze";
  if(st === "execute") return roundState === "live" && !!T && T.phase === "execute";
  if(st === "contact") return !!LABREC && LABREC.ev.some(function(e){ return e.k === "dmg" || e.k === "kill"; });
  if(st === "plant") return !!bomb && bomb.state === "planted";
  if(st === "clutch") return roundState === "live" && (aliveCount("T") === 1 || aliveCount("CT") === 1);
  return true; }
// (владелец 28.11: «запуск произвольного раунда за сценарий не выдавать») ситуации лаборатории — признаки по наблюдаемому состоянию игры и
// записи раунда (только чтение). Ответ — кто / где (истина) или ложь. Лаборатория ведёт игру по раундам, пока ситуация не возникнет сама:
// ботов ничего не заставляет делать. Один словарь для страницы и инструментов (tools/lab/coverage.js); названия — LAB_SIT_NAME.
var LAB_SIT_NAME = {contact: "первый контакт", kill: "первое убийство", trade: "размен", awp: "перестрелка с AWP", reload: "перезарядка под давлением", crossfire: "кроссфайр — двое видят одного",
  two: "два врага в поле зрения", behind: "враг за спиной", lowhp: "бой с малым HP", blind: "ослепление флешкой", nade: "разрыв гранаты", ladder: "лестница", jump: "прыжок",
  crouch: "бой из приседа", stall: "застревание", plant: "плант", planting: "закладка бомбы", defuse: "дефуз", retake: "ретейк", postplant: "постплант", clutch: "клатч", save: "сейв",
  rotate: "ротация CT", recall: "перекол T", blocked: "перекол не применён (строгий режим)", lurk: "лёркер в деле", hunt: "охота на последних", ambush: "засада / заход в спину",
  bombdrop: "бомба на земле", pickup: "подбор с земли", voice: "колл", timer: "конец времени", roundend: "конец раунда", explode: "взрыв бомбы", lineup: "ожидание / раскидка гранат",
  rebal: "перебаланс CT", probe: "ранний пик / поджим", eco: "эко-раунд", pistol: "пистолетный раунд", force: "форс", fullbuy: "фулл-бай", sideswitch: "смена сторон", execute: "выход T", setup: "занятие карты", buy: "закупка"};
function labSit(spec){ var p = String(spec || "").split(":"), k = p[0], arg = p[1] || null, R = LABREC, r0 = R && R.rs ? R.rs[roundNum] : null, m0 = R && R.rm ? R.rm[roundNum] : null;
  var live = roundState === "live", A = bots.filter(function(b){ return b.alive; }), ev = function(kind){ return R ? R.ev.filter(function(e){ return e.k === kind && (r0 == null || e.t >= r0); }) : []; };
  var task = function(re, team){ var b = A.filter(function(b){ return (!team || b.team === team) && b._task && re.test(b._task.tag); })[0]; return b ? b.id : false; };
  var site = function(x, y){ var a = SITES.A, b = SITES.B; return (x - a.x)*(x - a.x) + (y - a.y)*(y - a.y) <= (x - b.x)*(x - b.x) + (y - b.y)*(y - b.y) ? "A" : "B"; };
  var planted = !!bomb && bomb.state === "planted" && (!arg || site(bomb.x, bomb.y) === arg);
  switch(k){
    case "buy": return true;
    case "setup": case "execute": return labStartReached(k);
    case "contact": return ev("dmg").length > 0 || ev("kill").length > 0;
    case "kill": return ev("kill").length > 0;
    case "trade": var K = ev("kill"); for(var i = 1; i < K.length; i++) for(var j = 0; j < i; j++) if(K[i].v === K[j].a && K[i].t - K[j].t <= 5*TICK_HZ) return K[i].a; return false;
    case "awp": return ev("dmg").some(function(e){ return /awp/i.test(String(e.src)); });
    case "reload": var b1 = A.filter(function(b){ return b.reloadUntil > tick && ((b._visible || []).length || tick - (b._lastSawT || -1e9) < 2*TICK_HZ); })[0]; return b1 ? b1.id : false;
    case "crossfire": for(var x = 0; x < A.length; x++){ var e1 = A[x], n = A.filter(function(b){ return b.team !== e1.team && (b._visible || []).indexOf(e1) >= 0; }); if(n.length >= 2) return n[0].id + "+" + n[1].id + ">" + e1.id; } return false;
    case "two": var b2 = A.filter(function(b){ return (b._visible || []).length >= 2; })[0]; return b2 ? b2.id : false;
    case "behind": if(!live) return false; for(var y = 0; y < A.length; y++){ var b3 = A[y]; for(var z = 0; z < A.length; z++){ var e3 = A[z]; if(e3.team === b3.team) continue; if(b3.z != null && e3.z != null && !navSameFloorZ(b3.z, e3.z, 96)) continue; var dx = e3.x - b3.x, dy = e3.y - b3.y;
        if(dx*dx + dy*dy > 400*400) continue; var d = Math.abs(DM.wrapPi(DM.atan2(dy, dx) - (b3.facing || 0))); if(d > 2.3 && (b3._visible || []).indexOf(e3) < 0) return b3.id; } } return false;
    case "lowhp": var b4 = A.filter(function(b){ return b.hp <= 35 && (b._visible || []).length; })[0]; return b4 ? b4.id : false;
    case "blind": var b5 = A.filter(function(b){ return b.blindUntil > tick + TICK_HZ/2; })[0]; return b5 ? b5.id : false;
    case "nade": return ev("det").some(function(e){ return !arg || e.x === arg; });
    case "ladder": var b6 = A.filter(function(b){ return b.onLadder; })[0]; return b6 ? b6.id : false;
    case "jump": var b7 = A.filter(function(b){ return b._jumpPrep || (b._climb && b._climb.jump) || (b._jc && b._jc.run); })[0]; return b7 ? b7.id : false;
    case "crouch": var b8 = A.filter(function(b){ return b.crouching && (b._visible || []).length; })[0]; return b8 ? b8.id : false;
    case "stall": return !!m0 && typeof PROB !== "undefined" && PROB.n.stall + PROB.n.nav > m0.prob;
    case "plant": return planted;
    case "planting": var b9 = A.filter(function(b){ return b.planting; })[0]; return b9 ? b9.id : false;
    case "defuse": var c1 = A.filter(function(b){ return b.defusing; })[0]; return c1 ? c1.id : false;
    case "retake": return planted && task(/^retake/, "CT");
    case "postplant": return planted && aliveCount("T") > 0;
    case "clutch": if(!live) return false; var t = aliveCount("T"), c = aliveCount("CT"), one = t === 1 ? "T" : c === 1 ? "CT" : null; if(!one) return false;
      var vs = one === "T" ? c : t, side = /^(T|CT)/.exec(arg || ""); if(side && side[1] !== one) return false; var q = String(arg || "").replace(/^(T|CT)/, "");
      return q === "1v1" ? vs === 1 : q === "1vN" ? vs >= 2 : vs >= 1;
    case "save": return task(/^save/, arg);
    case "rotate": return task(/^rotate/, "CT");
    case "recall": return ev("recall").length > 0;
    case "blocked": return ev("blocked").length > 0;
    case "lurk": var T0 = teamTac && teamTac.T; return !!T0 && T0.phase === "execute" && A.some(function(b){ return b.team === "T" && b.tRole === "lurker"; });
    case "hunt": return task(/^(endhunt|hunt$)/);
    case "ambush": return task(/^(ambush$|backstab$)/);
    case "bombdrop": return !!bomb && bomb.state === "dropped";
    case "pickup": return task(/^(pickup$|fetch$)/);
    case "voice": return ev("voice").length > 0;
    case "timer": return live && (ROUND_TIME_SEC - (simTime - roundStartTime) < 12 || (!!bomb && bomb.state === "planted" && bombTimeLeftTicks() < 10*TICK_HZ));
    case "roundend": return ev("roundEnd").length > 0;
    case "explode": return !!bomb && bomb.state === "exploded";
    case "lineup": return task(/^(lineup|smokeWait|smokeLine|utilWait|utilHold)$/);
    case "rebal": return task(/^rebal/, "CT");
    case "probe": return task(/^(probe|earlyPeek)/);
    case "eco": return !!m0 && roundNum > 1 && Math.min(m0.T, m0.CT) < 2200;
    case "pistol": return roundNum === 1 || (!!R && !!R.rm[roundNum - 1] && !!m0 && R.rm[roundNum - 1].side !== m0.side);
    case "force": return !!m0 && roundNum > 1 && ((m0.T >= 2200 && m0.T < 3800) || (m0.CT >= 2200 && m0.CT < 3800));
    case "fullbuy": return !!m0 && Math.min(m0.T, m0.CT) >= 4500;
    case "sideswitch": return !!R && !!R.rm[roundNum - 1] && !!m0 && R.rm[roundNum - 1].side !== m0.side;
  }
  return false; }
