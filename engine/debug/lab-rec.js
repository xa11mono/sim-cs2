// [хозяева: labRecStart, labRecTick, labRecStop, labRecReport, labZoneName, labStartReached] (28.11, Scenario Lab S-8 / S-10) запись сценария лаборатории — ТОЛЬКО НА ЧТЕНИЕ: события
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
    simEvOn("feedKill", function(ph, A){ if(ph === "in") put({t: tick, k: "kill", a: id(A[0]), v: id(A[1]), x: A[2] || null, hs: !!A[3]}); });
    simEvOn("applyDamage", function(ph, A, r){ if(ph === "out" && A[1]) put({t: tick, k: "dmg", a: id(A[0]), v: id(A[1]), x: Math.round(A[2] || 0), src: A[3] || null}); });
    simEvOn("throwNade", function(ph, A){ if(ph === "in" && A[0]) put({t: tick, k: "throw", a: id(A[0]), x: A[1], why: A[5] || null, tx: Math.round(A[2] || 0), ty: Math.round(A[3] || 0)}); });
    simEvOn("detonate", function(ph, A){ var n = A[0]; if(ph === "in" && n) put({t: tick, k: "det", a: n.owner || null, x: n.type, px: Math.round(n.x || 0), py: Math.round(n.y || 0)}); });
    simEvOn("voiceFeed", function(ph, A){ if(ph === "in") put({t: tick, k: "voice", a: A[1] || null, v: A[0], x: String(A[2] || "").slice(0, 160), kind: A[3] || null}); });
    simEvOn("tSetSite", function(ph, A){ if(ph === "in" && A[0] && A[1] && A[0].site !== A[1]) put({t: tick, k: "recall", a: A[0].site || null, v: A[1]}); });
    simEvOn("endRound", function(ph, A){ if(ph === "in") put({t: tick, k: "roundEnd", a: A[0], x: A[1] || null, r: roundNum}); });
  }
  return LABREC;
}
// после тика: изменения, которых нет в шине (фаза / тактика, расстановка CT, бомба, отклонённые переколы)
function labRecTick(){
  var R = LABREC; if(!R || !R.on) return;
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
  R.tick = tick;
}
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
// контакт (урон или убийство в записи) / после планта / клатч (у одной стороны один живой)
function labStartReached(st){ var T = teamTac && teamTac.T; st = st || "buy";
  if(st === "buy") return true;
  if(st === "setup") return roundState === "live" && !!T && T.phase !== "freeze";
  if(st === "execute") return !!T && T.phase === "execute";
  if(st === "contact") return !!LABREC && LABREC.ev.some(function(e){ return e.k === "dmg" || e.k === "kill"; });
  if(st === "plant") return !!bomb && bomb.state === "planted";
  if(st === "clutch") return roundState === "live" && (aliveCount("T") === 1 || aliveCount("CT") === 1);
  return true; }
