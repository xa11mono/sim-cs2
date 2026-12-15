// [хозяева: lineupTick] ======================= СВОИ ЛАЙНАПЫ =======================
var LINEUPS_BAKED = MAP.lineups.baked; // из «Экспорт проекта» (зашиты в код); (v294) «инстасмок мид» убран — см. nadeBrains
var LINEUPS_KEY = MAP.store + "-lineups-v1";
var USER_LINEUPS = [];
function luNormalizeEntry(L){
  if(!L || typeof L !== "object") return L;
  var rawT = L.type || L.grenade || L.nadeType || L.sim_nade_type || L.grenade_type || L.weapon;
  var tp = (rawT && typeof nadeCanonType === "function") ? nadeCanonType(String(rawT).toLowerCase()) : L.type;
  var tm = (L.side && !L.team) ? (String(L.side).toUpperCase() === "CT" ? "CT" : "T") : L.team;
  var fr = (!L.from && L.setup_sim_radar) ? {x: L.setup_sim_radar.x, y: L.setup_sim_radar.y, z: L.setup_sim_radar.z} : L.from;
  var to = (!L.to && L.destination_sim_radar) ? {x: L.destination_sim_radar.x, y: L.destination_sim_radar.y, z: L.destination_sim_radar.z} : L.to;
  var am = (!L.aim && L.aim_angles) ? {yaw: L.aim_angles.yaw, pitch: L.aim_angles.pitch, strength: 1, jump: !!(L.mechanics && L.mechanics.jump_throw), duck: !!(L.mechanics && L.mechanics.stance === "crouching")} : L.aim;
  var po = (L.cross_side_pickup_flag !== undefined && L.pickupOnly === undefined) ? !!L.cross_side_pickup_flag : L.pickupOnly;
  return Object.assign({}, L, {type: tp, team: tm, from: fr, to: to, aim: am, pickupOnly: po});
}
var NAI_IDX = null;
function naiIndex(){
  if(NAI_IDX && NAI_IDX.src === MAP.nades_ai_index) return NAI_IDX;
  var src = MAP && MAP.nades_ai_index;
  var byTeamSite = {}, byId = {}, byNaiId = {}, combosBy = {};
  var lineups = (src && Array.isArray(src.lineups)) ? src.lineups : [];
  lineups.forEach(function(l){
    if(!l || l.q) return;
    byId[l.id] = l;
    if(l.naiId) byNaiId[l.naiId] = l;
    var k = l.team + "|" + (l.site || "any");
    (byTeamSite[k] || (byTeamSite[k] = [])).push(l);
  });
  var combos = (src && Array.isArray(src.combos)) ? src.combos : [];
  combos.forEach(function(c){
    var k = c.team + "|" + (c.site || "any");
    (combosBy[k] || (combosBy[k] = [])).push(c);
  });
  NAI_IDX = {src: src, lineups: lineups, combos: combos, byTeamSite: byTeamSite, byId: byId, byNaiId: byNaiId, combosBy: combosBy};
  return NAI_IDX;
}
function naiLineupsBy(team, site, trigger, type){
  var I = naiIndex(), list = (I.byTeamSite[team + "|" + site] || []).concat(site !== "any" ? (I.byTeamSite[team + "|any"] || []) : []);
  return list.filter(function(l){ return (!trigger || l.trigger === trigger) && (!type || l.type === type); });
}
function naiCombosBy(team, site, tacticId){
  var I = naiIndex(), list = I.combosBy[team + "|" + site] || [];
  if(!tacticId) return list;
  var matched = [], rest = [];
  list.forEach(function(c){
    if((c.tactics || []).indexOf(tacticId) >= 0 || (c.setups || []).indexOf(tacticId) >= 0) matched.push(c);
    else rest.push(c);
  });
  return matched.concat(rest);
}
function naiLineupById(id){
  if(!id) return null;
  var I = naiIndex();
  var L = I.byNaiId[id] || I.byId[id] || null;
  return (L && !L.q) ? L : null;
}
function naiBotCanThrow(b, l){
  if(!b || !b.alive || !b.nades || !l) return false;
  if(l.pickupOnly){
    if((b.team === "CT" && l.type === "molly" && (b.nades.molly||0) <= 0) ||
       (b.team === "T" && l.type === "inc" && (b.nades.inc||0) <= 0)) return false;
  }
  return isFireNade(l.type) ? fireNadeCount(b.nades) > 0 : (b.nades[l.type]||0) > 0;
}
function importNadeAiLineups(arr){
  if(!Array.isArray(arr)) return [];
  return arr.map(function(raw, idx){
    var n = luNormalizeEntry(raw);
    return Object.assign({}, n, {
      team: n.team ? (String(n.team).toUpperCase() === "CT" ? "CT" : "T") : n.team,
      id: n.id || ("lu" + Date.now().toString(36) + "_" + idx)
    });
  });
}
try{ var _lu = JSON.parse(engineStoreGet(LINEUPS_KEY)||"null"); if(Array.isArray(_lu)) USER_LINEUPS = _lu.map(luNormalizeEntry); }catch(e){}
function saveLineups(){ engineStoreSet(LINEUPS_KEY, JSON.stringify(USER_LINEUPS)); engineStoreSet(BUILTIN_OFF_KEY, JSON.stringify(BUILTIN_OFF)); }
// встроенные гранаты: выключенные и заменённые своими (replaces: ключ встроенной)
var BUILTIN_OFF_BAKED = MAP.lineups.builtinOff, BUILTIN_OFF_KEY = MAP.store + "-builtin-off-v1", BUILTIN_OFF = {};
(function(){ for(var k in BUILTIN_OFF_BAKED) BUILTIN_OFF[k] = BUILTIN_OFF_BAKED[k]; try{ var o = JSON.parse(engineStoreGet(BUILTIN_OFF_KEY)||"null"); if(o) for(var k2 in o) BUILTIN_OFF[k2] = o[k2]; }catch(e){} })();
function builtinAllowed(key){
  if(BUILTIN_OFF[key]) return false;
  if(proCovers(key)) return false;
  // заменена своим лайнапом — встроенная не летит, если свой в этом раунде назначен
  // кому-то (или ещё ждёт своего момента); если свой не нашёл бросающего — летит встроенная
  var rep = allLineups().filter(function(L){ return L.replaces === key; });
  if(!rep.length) return true;
  return rep.every(function(L){ return nadeFlags["lu"+L.id] && !nadeFlags["luok"+L.id]; });
}
function luBadMark(id){ if(id) nadeFlags["_badLu"+id] = 1; }
function luPhysicsValid(L){
  if(!L || !L.from || !L.to || L.q) return false;
  var keyId = L.naiId || L.id;
  if(nadeFlags["_badLu"+L.id] || (keyId && nadeFlags["_badLu"+keyId])) return false;
  if(L.mv && L.mv !== "none" && !L.runup) return false;
  var tp = typeof nadeCanonType === "function" ? nadeCanonType(L.type) : L.type;
  var aim = typeof luAimFor === "function" ? luAimFor(tp, L.from.x, L.from.y, L.to.x, L.to.y, L.from.z, L.to.z, keyId) : null;
  if(aim && aim.levelOk === false) return false;
  return true;
}
function allLineups(){ var L = LINEUPS_BAKED.concat(USER_LINEUPS); return L.concat(proLineups()); }
var LU_TRIG = {insta:"инста", setup:"сетап T", exec:"выход T", postplant:"пост-плант", call:"колл CT", retake:"ретейк"};
var LU_TYPE = {smoke:"смок", flash:"флешка", molly:"молотов", inc:"зажигательная", he:"HE"};
// (14) гранаты выхода раньше: смоки/молотов летят за ~4с до выхода (пока
// группа стоит на точках), а не в момент выхода — раньше энтри уже пикал,
// а смок ещё летел или его вообще не успевали кинуть
// (v428) запас гранат на выход / после планта / ретейк — в плане гранат команды (plan, npCanUse в assignNade и лайнапах);
// было отдельное правило «смоки на выход — последние два не тратить» (tSmokeReserveOk)
// (v583a, Д27, владелец 18.11: «как поступали бы живые игроки» — за 5–10 с до выхода тот, кто кидает смок, уже стоит на точке лайнапа и ждёт колл)
// гранаты выхода раздаются за PRE_EXEC_WALK с до тайминга: бросающий идёт на точку броска и ждёт там (задание notBefore — 380), кидает — как
// раньше, с preExecNow (за 4 с). Прогон 276: «не дошёл до точки броска за срок» — смок выхода давали T в 250–800 ед. от точки в момент выхода.
// PRE_EXEC_WALK — проектное число: EXEC_REACH (1000 ед.) бегом ≈ 4 с + запас
var PRE_EXEC_WALK = 9;
function preExecWalk(tt){
  if(!tt || tt.phase !== "setup" || !tt.execTick || tt.rebound && tick - (tt._rbT||0) < 2*TICK_HZ) return false;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  return tick >= tt.execTick - PRE_EXEC_WALK*TICK_HZ && secLeft > 30 && !(tt.tac && (tt.tac.style === "rush" || tt.tac.style === "fake"));
}
function preExecNow(tt){
  if(!tt || tt.phase !== "setup" || !tt.execTick || tt.rebound && tick - (tt._rbT||0) < 2*TICK_HZ) return false;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  return tick >= tt.execTick - 4*TICK_HZ && secLeft > 30 && !(tt.tac && (tt.tac.style === "rush" || tt.tac.style === "fake"));
}
// (v359, отметка владельца р6: «почему не кидают гранаты на Connector, когда идут по Short — ситуация общая») про-смок кидается
// с вероятностью, как у про, и в этом раунде его могло не выпасть — тогда T шли по открытому месту под Connector / Window без
// смока. Теперь смок из лайнапов про кидается и вне своей вероятности, если свой T сейчас пойдёт по месту, которое видно из
// точки смока (путь на ближайших шагах), а там по знанию команды может быть CT (≥ CROSS_BELIEF), и рядом с точкой броска есть
// кто-то со смоком. Не больше CROSS_MAX (проектные числа) за раунд; смоки на выход (резерв) не трогаются
var CROSS_BELIEF = 0.3, CROSS_MAX = 2, CROSS_NEAR = 650;
function tCrossSmoke(L){
  if(L.team !== "T" || L.type !== "smoke" || roundState !== "live" || bomb.state === "planted") return false;
  var ttX = teamTac.T;
  if(ttX && ttX.site && L.site && L.site !== ttX.site && L.site !== "M") return false;
  if((nadeFlags._xsN||0) >= CROSS_MAX || smokeCovered(L.to.x, L.to.y, L.team, L.to.z)) return false;
  if(tick % 16) return false;
  // CT там могут быть: по знанию команды (≥ CROSS_BELIEF) или это место, где CT держат (pos.ctHold набора карты — по демкам про) и
  // его не чекали пустым последние 10 с
  var zid = zoneIdAt(L.to.x, L.to.y), zi = BZ.idx[zid]; if(zi == null) return false;
  var checkSites = (ttX && ttX.site && POS[ttX.site]) ? [ttX.site] : Object.keys(POS);
  var held = checkSites.some(function(k){ return (POS[k].ctHold || []).indexOf(zoneUserName(zid)) >= 0; });
  var clr = CLEARZ.T[zid] && tick - CLEARZ.T[zid].tick < 10*TICK_HZ;
  if(beliefCount("T", [zi]) < CROSS_BELIEF && !(held && !clr && aliveCount("CT") >= 2)) return false;
  var thrower = bots.some(function(b){ return b.team === "T" && b.alive && b.nades && b.nades.smoke > 0 && !b.nadeTask && DM.hypot(b.x-L.from.x, b.y-L.from.y) < CROSS_NEAR; });
  if(!thrower) return false;
  var crossing = bots.some(function(b){
    if(b.team !== "T" || !b.alive || !b.path || !b.path.length) return false;
    for(var i = b.pathIdx||0; i < Math.min(b.path.length, (b.pathIdx||0) + 4); i++){ var q = b.path[i];
      var ltz = L.to.z != null ? L.to.z : visFloorAt(L.to.x, L.to.y, b.z);
      if(!hasLOS(b.x, b.y, L.to.x, L.to.y, b.z, ltz) && hasLOS(q[0], q[1], L.to.x, L.to.y, q[2] != null ? q[2] : b.z, ltz) && DM.hypot(q[0]-b.x, q[1]-b.y) < 500) return true; }
    return false; });
  if(!crossing) return false;
  nadeFlags._xsN = (nadeFlags._xsN||0) + 1;
  logEvent("T: смок «"+(L.name||"")+"» — свои идут по месту, которое оттуда видно");
  return true;
}
// (v362) раскидчик раунда: с вероятностью SOLO_SHARE (демки Mirage — доля выходов, где один бросил ≥ 60 % гранат) — саппорт или
// IGL (не энтри, не AWP, не носитель бомбы, не лёркер) с наибольшим числом гранат; решение одно на раунд
var SOLO_SHARE = 0.36;
function tSoloThrower(){
  var F = nadeFlags._solo;
  if(F === undefined){
    F = null;
    if(hashRand(roundNum*6007 + matchNum*131 + 17) < SOLO_SHARE){
      var C = bots.filter(function(b){ return b.team === "T" && b.alive && b.nades && b.tRole !== "entry" && b.tRole !== "awp" && b.tRole !== "lurker" && !(bomb.state === "carried" && bomb.carrier === b); })
        .map(function(b){ var S = teamTac.T && SITES[teamTac.T.site], dS = S ? DM.hypot(b.x-S.x, b.y-S.y) : 0;
          var n = nadeTotalCount(b.nades);
          // кто ближе к сайту выхода (точки броска гранат выхода — там же), тот и раскидчик: дальний не успеет
          return {b:b, n:n, s:n + (b.tRole === "support" ? 0.5 : b.tRole === "igl" ? 0.25 : 0) - dS/800}; })
        .filter(function(c){ var S = teamTac.T && SITES[teamTac.T.site]; return c.n >= 3 && !(S && (onSite(S, c.b.x, c.b.y) || (teamTac.T.phase !== "setup" && DM.hypot(c.b.x-S.x, c.b.y-S.y) < 240))); })   // уже на сайте — назад за гранатами не пойдёт
        .sort(function(a, c){ return c.s - a.s; })[0];
      if(C){ F = C.b.id; voiceLog("T", "solonade"+roundNum, C.b.id, "раскид на мне — пикайте под гранаты"); }
    }
    nadeFlags._solo = F;
  }
  var b = F && teamBot(F);
  return b && b.alive ? b : null;
}
var SOLO_LU_PATH = 900;   // px пути (≈ 6 с бега) — проектное число
function lineupTick(){
  if(roundState !== "live" || !teamTac.T) return;
  var tt = teamTac.T, ct = teamTac.CT, since = tick - roundStartTick, _luSpotC = {};
  if(typeof utilityCoordTick === "function"){
    utilityCoordTick(tt, ct, bomb && bomb.state === "carried" ? bomb.carrier : null);
  } else {
    if((!tt.tac || tt.tac.style !== "rush") && (tt.phase === "execute" || preExecNow(tt) || preExecWalk(tt)) && typeof execPlanBuild === "function"){
      execPlanBuild(tt, bomb && bomb.state === "carried" ? bomb.carrier : null, "T");
    }
    if(typeof naiTacticalTickCT === "function") naiTacticalTickCT(ct, since);
    if(typeof naiTacticalTickT === "function") naiTacticalTickT(tt, bomb && bomb.state === "carried" ? bomb.carrier : null, since);
  }
  allLineups().forEach(function(L){
    var key = "lu"+L.id; if(nadeFlags[key]) return;
    if(L.team === "T" && L.trigger === "exec" && tt._execPlan && tt._execPlan.site === tt.site && tt._execPlan.slotsAssigned > 0){
      if(L.type === "smoke" && tt._execPlan.critCount >= 2){ nadeFlags[key] = true; return; }
      if(L.type === "flash" && Array.isArray(tt._execPlan.slots) && tt._execPlan.slots.some(function(s){ return s && s.type === "flash" && s.status !== "failed" && s.status !== "cancelled"; })){
        nadeFlags[key] = true; return;
      }
      if(bots.some(function(o){
        if(o.team !== L.team) return false;
        return o.alive && o.nadeTask && o.nadeTask.comboId && o.nadeTask.type === L.type && DM.hypot(o.nadeTask.x - L.to.x, o.nadeTask.y - L.to.y) < 180;
      })){
        nadeFlags[key] = true; return;
      }
    }
    // (v150) про-лайнап: в этом раунде кидается с вероятностью, как у про
    // (v423, 3в) кубик — на цель (группу лайнапов одной цели, proRollGroup), а не на каждое место броска
    if(L.pro && nadeFlags["pr"+L.id] === undefined) proRollGroup(L);
    if(L.pro && !nadeFlags["pr"+L.id] && tCrossSmoke(L)) nadeFlags["pr"+L.id] = true;
    if(L.pro && !nadeFlags["pr"+L.id]){ if(!(L.team === "T" && L.type === "smoke")) nadeFlags[key] = true; return; }
    var siteOk = function(k){ return L.site === "any" || L.site === k; };
    var go = false;
    if(L.trigger === "insta") go = since >= (L.at != null ? L.at : 1)*TICK_HZ;   // (п.7, 05.11) время броска про из демок (L.at, Mirage — 0,5 с); было 1 с всем
    else if(L.trigger === "timed") go = bomb.state !== "planted" && since >= (L.at||0)*TICK_HZ && since < ((L.at||0)+12)*TICK_HZ;
    else if(L.pro && L.team === "T" && L.trigger === "setup") go = tt.phase === "setup" && since >= Math.max(1, (L.at||12)-1)*TICK_HZ && siteOk(tt.site);
    else if(L.team === "T" && L.trigger === "setup") go = tt.phase === "setup" && since > 12*TICK_HZ && siteOk(tt.site);
    else if(L.team === "T" && L.trigger === "exec") go = (!tt.tac || tt.tac.style !== "rush") && (tt.phase === "execute" || preExecNow(tt) || preExecWalk(tt)) && siteOk(tt.site);
    else if(L.team === "T" && L.trigger === "postplant") go = bomb.state === "planted" && siteOk(bomb.site);
    else if(L.team === "CT" && L.trigger === "call") go = ct && ct.call && ct.call.count >= 2 && siteOk(ct.call.site);
    else if(L.team === "CT" && L.trigger === "retake") go = bomb.state === "planted" && siteOk(ctBombSite()) && (L.type !== "smoke" || typeof retakeSmokeLineRelevant !== "function" || retakeSmokeLineRelevant(L.to, ctBombSite()));   // (изоляция) сайт — по знанию CT; смок — по актуальной угрозе
    // (v294) флешки T на сетапе из лайнапов про — только если команда ждёт врага у точки: про кидают их под пик, а боты — по часам
    // (рвались рядом с врагом в 50 % против 88 % у про)
    if(go && L.pro && L.team === "T" && L.trigger === "setup" && L.type === "flash" && !nadeWorth("T", L.to)) go = false;
    // (v429) флешка CT на тайминг — только под пик: рядом с точкой свой собирается выглянуть (ранний пик); нет — остаётся на потом
    // (В142, v579) или под тех, кто открыт этой точке: свой (и сам бросающий) стоит или встанет (пост) на линии с точкой флешки — у про
    // самая частая флешка CT (Chair, Mirage, 55 % раундов, 5,4 с) — под проход / удержание мида, а не под пик; облако v579 м7+м13:
    // 32 из 72 не брошенных гранат плана CT — флешки «нет выглядывающего»
    if(go && L.pro && L.team === "CT" && L.trigger === "timed" && L.type === "flash" && !npPeekReady("CT", L.to, null) &&
       !bots.some(function(o){ if(!o.alive || o.team !== "CT") return false; var ltz = L.to.z != null ? L.to.z : visFloorAt(L.to.x, L.to.y, o.z); return hasLOS(o.x, o.y, L.to.x, L.to.y, o.z, ltz) || (o.post && hasLOS(o.post.x, o.post.y, L.to.x, L.to.y, o.post.z != null ? o.post.z : o.z, ltz)); })) go = false;
    // (В142, v580) граната CT на тайминг — пока T не могли дойти до её цели (REACH, reach), если с цели видно точку броска: потом идти на эту
    // точку — выходить под прицел (прогон 240: в 18 раундах первым T заметили CT, шедшего на лайнап; у A на 10–12-й с с T Ramp — 8 убиты;
    // у про этот молотов в T Ramp летит на 4,3-й с). Известных T потом задерживает ctDelayNade (contact). Запас LU_REACH_MARGIN — на дорогу
    if(go && L.pro && L.team === "CT" && L.trigger === "timed" && luOpenToFoe(L)) go = false;
    // (v429) граната на тайминг «на всякий случай» — не туда, где врага точно нет (все живые враги недавно замечены далеко)
    if(go && L.pro && L.type !== "flash" && ((L.team === "CT" && L.trigger === "timed") || (L.team === "T" && L.trigger === "setup")) && !npFoeMaybe(L.team, L.to)) go = false;
    // (v438) цель уже закрыта смоком (свой смок рядом — облака перекрылись бы, smokeCovered) — второй туда не летит, лайнап закрыт
    if(go && L.type === "smoke" && smokeCovered(L.to.x, L.to.y, L.team, L.to.z)){ nadeFlags[key] = true; return; }
    var lt = nadeCanonType(L.type);
    if(go && typeof utilGoalDup === "function" && utilGoalDup(L.team, lt, L.to, {lineup: true})) return;
    // (v438, док владельца 27.10: m0NESY 5 с стоял с молотовом на точке — в 57 ед. от места падения стоял kyousuke) HE / молотов — не туда,
    // где стоит или куда идёт свой: ждёт, пока место освободится (момент лайнапа держит своё окно)
    if(go && (isFireNade(lt) || lt === "he")){ var Rk = (isFireNade(lt) ? fireRangePx(lt === "molly" && L.team === "CT" ? "inc" : lt) : NADE[lt].radius) + 40;
      if(bots.some(function(o){ return o.alive && o.team === L.team && (DM.hypot(o.x-L.to.x, o.y-L.to.y) < Rk || (o.post && DM.hypot(o.post.x-L.to.x, o.post.y-L.to.y) < Rk)); })) go = false; }
    if(!go) return;
    if(!luPhysicsValid(L)){ nadeFlags[key] = true; return; }
    // кто кидает: ближайший к точке броска, но не энтри (он заходит первым) и не
    // носитель бомбы; в горячих фазах (выход, колл, ретейк, пост-плант) — только
    // тот, кому до точки броска недалеко, иначе он бросит свою задачу и уйдёт назад
    var hot = L.trigger !== "insta" && L.trigger !== "setup";
    var maxD = hot ? (650) : 1600;
    // (v355, владелец: «на выходе закрывают максимум один-два выхода, у про много смоков, флешек, молотов») гранаты выхода T
    // берёт тот, кому до точки броска до EXEC_REACH (проектное число) — группа на выходе стоит шире 650
    var execT = L.team === "T" && L.trigger === "exec";
    if(execT) maxD = EXEC_REACH;
    // (v150) про-лайнапы кидает тот, кто и так рядом: сетап — в пределах ~7 м,
    // "по времени" — ~4 м (не бросать позицию ради гранаты)
    if(L.pro && L.trigger === "setup") maxD = 1100;
    // (v583a, Д29 п.2, владелец 18.11 по видео: CT1 с Triple Box на 10-й с пошёл через сайт на Mid Bench (571 ед.) кидать молотов «Mid Boxes» и встретил
    // T посреди сайта) гранату на тайминг кидает тот, кто рядом: у про бросающий за 8 с до броска — в 165 ед. от точки (медиана), дальше 500 — 6 %
    // (см. ниже, док 6 п.1/15). Было 850 — шли через полкарты
    if(L.pro && L.trigger === "timed"){ maxD = 500; hot = true; }
    // (v438, док владельца 27.10: TN1R из Ramp шёл к T Roof «538 по прямой» — 1500 по пути, через спавн) до точки броска — по пути
    // (док 6, п.1/15: kyousuke на B Short получил молотов в Underpass с Connector — путь 704, а с B Short — 239; T1 на T Ramp — смок Stairs
    // с T Roof через спавн, 732, а с T Ramp — 50; у про за 8 с до броска сетапа бросающий в 165 ед. от точки, дальше 500 — 6 %) у цели про
    // несколько точек броска: боец кидает с той, до которой ему ближе по пути (luSpotFor). Можно — с точки зоны его гранаты по плану, с точки
    // зоны, где он сейчас стоит (CT: «кидаю, откуда стою»), а хозяину цели по плану — с любой. Раньше точку давал тот лайнап группы, чьё
    // время наступило первым
    var luM = npMomentOfLineup(L);
    var spotOf = function(b){
      if(!(L.pro && L.grp)) return L;
      var sk = b.id + "|" + L.team + "|" + L.type + "|" + L.grp + "|" + luM;
      return sk in _luSpotC ? _luSpotC[sk] : (_luSpotC[sk] = luSpotFor(b, L, luM));
    };
    var cost = function(b){ var F = spotOf(b).from; return pathLenTo(b, F.x, F.y) + (b.tRole === "entry" ? (L.type === "flash" ? 40 : 140) : 0) + nadeRoleCost(b); };
    var luHasStock = function(b, need){ need = need || 1; if(!b.nades) return false; if(lt === "inc" && !L.pro) return b.nades.inc >= need; if(isFireNade(lt)) return (L.pro || L.team === "CT") ? fireNadeCount(b.nades) >= need : b.nades.molly >= need; return b.nades[lt] >= need; };
    var luRealType = function(b){ return isFireNade(lt) ? (fireNadeOwned(b) || lt) : lt; };
    // (v428, PRINCIPLES М160; заменяет «опорник — не дальше 300 от поста» v285 и «лайнап сетапа по пути, крюк 300» v424) кидает хозяин
    // гранаты по плану команды (plan): граната этого типа отложена на этот момент или раньше и — до контакта / на сетапе / на выходе —
    // для зоны лайнапа (CT — где стоит бросающий, T — куда падает граната; как в tools/map/nadeplan_bake.py). Колл, ретейк, после
    // планта — помощь: зона не важна, кидает ближайший, у кого есть
    // зона лайнапа — до контакта / на сетапе / на выходе (CT — откуда бросок, T — куда падает); колл, ретейк, после планта — помощь, зона
    // не важна. (v430) у T на сетапе зона снова проверяется: в v428 её сняли, думая, что из-за неё просел сетап, — причина была в другом
    // (v429, гранаты на потом); без неё лайнапы сетапа доставались кому угодно (м1 Mirage: 500–1000 ед. назад за гранатой)
    var luZ = luM === "now" || luM === "exec" ? (L._npz || (L._npz = L.team === "CT" ? npZoneAt(L.from.x, L.from.y) : npZoneAt(L.to.x, L.to.y))) : null;
    var okBot = function(b){ if(!(b.team === L.team && b.alive && luHasStock(b, 1) &&
      !b.planting && !b.defusing && !(bomb.state === "carried" && bomb.carrier === b))) return false;
      if(execT && b.tRole === "entry" && L.type !== "flash" && bots.some(function(o){ return o.alive && o.team === b.team && o.tRole !== "lurker" && o.tRole !== "entry"; })) return false;
      var S = spotOf(b); if(!S || (!(L.pro && L.grp) && !npCanUse(b, luRealType(b), luM, luZ))) return false;
      var F = S.from; return DM.hypot(b.x-F.x, b.y-F.y) < maxD && pathLenTo(b, F.x, F.y) < maxD && !luBehind(b, F) && !luPathUnsafe(b, F); };
    // (v359, р7) кто уже стоит на сайте T (взял его) — с сайта за гранатой назад не уходит
    var onTSite = function(b){ var S = L.team === "T" && tt && SITES[tt.site]; return !!S && (onSite(S, b.x, b.y) || (tt.phase !== "setup" && DM.hypot(b.x-S.x, b.y-S.y) < 240)) && DM.hypot(L.from.x-S.x, L.from.y-S.y) > DM.hypot(b.x-S.x, b.y-S.y) + 200; };
    var cand = bots.filter(function(b){
      if(!okBot(b) || b.nadeTask || (b.nadeQueue && b.nadeQueue.length) || onTSite(b)) return false;
      if(L.type === "flash" && typeof flashTeammateRisk === "function" && flashTeammateRisk(b, L.to, 96).severe) return false;
      return true;
    }).sort(function(a, b2){ return cost(a) - cost(b2); })[0];
    // (v429) запланированную цель кидает её хозяин по плану гранат. (00_PLAN п.7, ответ владельца 5, 05.11: «кидает тот, у кого есть граната,
    // бросок и маршрут не ломается, успевает») хозяин сейчас не может (занят, далеко, не по пути) — кидает тот, кто может (есть граната,
    // точка броска рядом и по пути — okBot), если его граната этого типа не закреплена за другой целью на этот момент; раньше ждали хозяина
    // (разбор отметок п.7: на точке броска стоял не хозяин, хозяин был далеко — граната полетела поздно)
    if(L.pro && L.grp && bots.some(function(o){ return o.alive && o.team === L.team && npOwner(o, L); })){
      var candO = bots.filter(function(b){ return okBot(b) && !b.nadeTask && !(b.nadeQueue && b.nadeQueue.length) && !onTSite(b) && npOwner(b, L); }).sort(function(a, b2){ return cost(a) - cost(b2); })[0];
      cand = candO || (cand && npCanUse(cand, luRealType(cand), luM, luZ) ? cand : null);
    }
    // (v355) свободного нет — граната выхода встаёт в очередь тому, кто уже идёт на лайнап рядом (точки броска ≤ EXEC_QUEUE_R):
    // кинет вторую следом (через NADE_GAP), как про кидают смок + флешку с одной точки. Раньше: одно задание на бойца — лайнап сгорал
    // (v359, владелец: «один и тот же игрок кидает несколько гранат по очереди; обычно гранаты дают одному — чтобы другие пикали не
    // одни, но бывает и несколько») граната выхода, которую взял бы энтри или AWP, — в очередь саппорту/IGL, если он уже идёт на
    // лайнап (точка броска ≤ EXEC_QUEUE_R): раскид кидает он, энтри и AWP остаются на своих углах; очередь — до EXEC_QUEUE_N
    var utilRole = function(b){ return b.tRole === "support" || b.tRole === "igl"; };
    // (v362, владелец: «чередовать с типом, где один в соло всё кидает») в части раундов раскид выхода — на одном игроке
    // (tSoloThrower): все гранаты выхода, которые у него есть, кидает он по очереди, где бы ни была точка броска; чего у него нет —
    // остальные, как обычно. Демки Mirage (352 выхода, гранаты T за 15 с до планта): один игрок бросил ≥ 60 % — в 36 % раундов
    var solo = execT ? tSoloThrower() : null;
    if(solo){
      var sTp = luRealType(solo);
      var busyN = (solo.nadeTask && (solo.nadeTask.type === sTp || (isFireNade(lt) && isFireNade(solo.nadeTask.type))) ? 1 : 0) + (solo.nadeQueue||[]).filter(function(q){ return q.type === sTp || (isFireNade(lt) && isFireNade(q.type)); }).length;
      // (v519, пак 09.11 п.14; Р-23: «игрока тащит с другого конца карты кинуть гранату») раскид одним — только из точек броска в пределах
      // SOLO_LU_PATH по пути от него; дальше — кидает тот, кому ближе (как обычно)
      if(luHasStock(solo, busyN + 1) && !solo.planting && (solo.nadeQueue||[]).length < 4 && !onTSite(solo) && !luPathUnsafe(solo, L.from) && pathLenTo(solo, L.from.x, L.from.y) <= SOLO_LU_PATH){
        var sP = Math.max(7, Math.ceil(pathLenTo(solo, L.from.x, L.from.y)/SPEED + LU_REACH_PAD));
        var sNB = tt.phase === "setup" && !preExecNow(tt) ? tt.execTick - 4*TICK_HZ : 0; if(sNB) sP = Math.max(sP, Math.ceil((sNB - tick)/TICK_HZ) + LU_REACH_PAD);   // (Д27)
        var sFlags = {}; sFlags[key] = true; sFlags["luAss"+L.id] = true;
        var sRes = intentProposeNade(solo, sTp, L.to, "лайнап «"+(L.name||LU_TYPE[sTp])+"»", {
          allowQueue: true, maxQueue: 4, lineup: true, from: L.from, until: tick + sP*TICK_HZ, notBefore: sNB,
          exec: lt === "smoke", npm: luM, luZ: luZ, luL: L, luId: L.naiId || L.id, posTolPx: L.posTolPx || null,
          aimYaw: L.aim && L.aim.yaw != null ? L.aim.yaw : null, aimPitch: L.aim && L.aim.pitch != null ? L.aim.pitch : null, aimDuck: !!(L.aim && L.aim.duck),
          site: tt && tt.site, skipSelfWhy: true, skipRouteCheck: true, source: L.pro ? "pro_lineup" : "lineup",
          acceptAction: {
            nadeFlags: sFlags,
            proGroup: (L.pro && L.grp) ? { grp: L.grp, lid: L.id } : null,
            logTxt: solo.id + ": раскид — идёт на «" + (L.name||LU_TYPE[sTp]) + "»",
            logQueuedTxt: solo.id + ": раскид — следом «" + (L.name||LU_TYPE[sTp]) + "»"
          }
        });
        if(sRes.ok) return;
      }
    }
    if(execT && cand && L.type !== "flash" && (cand.tRole === "entry" || cand.tRole === "awp") && bots.some(function(b){ return okBot(b) && utilRole(b) && b.nadeTask && b.nadeTask.lineup; })) cand = null;
    if(!cand && execT){
      var qb = bots.filter(function(b){ var t = b.nadeTask; if(!okBot(b) || !t || !t.lineup || !t.from || (b.nadeQueue||[]).length >= EXEC_QUEUE_N) return false;
        var qt = luRealType(b), need = ((t.type === qt || (isFireNade(lt) && isFireNade(t.type))) ? 1 : 0) + (b.nadeQueue||[]).filter(function(q){ return q.type === qt || (isFireNade(lt) && isFireNade(q.type)); }).length + 1;
        return luHasStock(b, need) && DM.hypot(t.from.x-L.from.x, t.from.y-L.from.y) < EXEC_QUEUE_R; })
        .sort(function(a, b2){ return (utilRole(a) ? 0 : 400) + cost(a) - (utilRole(b2) ? 0 : 400) - cost(b2); })[0];
      if(qb){
        var qTp = luRealType(qb);
        var qFlags = {}; qFlags[key] = true; qFlags["luAss"+L.id] = true;
        var qRes = intentProposeNade(qb, qTp, L.to, "лайнап «"+(L.name||LU_TYPE[qTp])+"»", {
          allowQueue: true, lineup: true, from: L.from, exec: lt === "smoke", npm: luM, luZ: luZ, luL: L, luId: L.naiId || L.id,
          posTolPx: L.posTolPx || null, aimYaw: L.aim && L.aim.yaw != null ? L.aim.yaw : null, aimPitch: L.aim && L.aim.pitch != null ? L.aim.pitch : null, aimDuck: !!(L.aim && L.aim.duck),
          site: tt && tt.site, skipSelfWhy: true, skipRouteCheck: true, source: L.pro ? "pro_lineup" : "lineup",
          acceptAction: {
            nadeFlags: qFlags,
            proGroup: (L.pro && L.grp) ? { grp: L.grp, lid: L.id } : null,
            logTxt: qb.id+": следом кинет «"+(L.name||LU_TYPE[qTp])+"»"
          }
        });
        if(qRes.ok) return;
      }
    }
    // (В142, v579) CT: хозяин цели по плану занят своим лайнапом (идёт кидать другую гранату) — эта встаёт ему в очередь, если её точка броска
    // рядом с точкой текущей (≤ EXEC_QUEUE_R): кинет следом, как про CT кидают молотов + флешку с одной точки. Раньше одно задание на бойца —
    // вторая и третья граната плана сгорали (облако, v579 м7: 41 из 80 запланированных гранат CT с лайнапом не брошены; у хозяина 2–3 цели подряд)
    if(!cand && L.pro && L.grp && L.team === "CT" && L.trigger === "timed"){
      var ow = bots.filter(function(b){ var t = b.nadeTask; if(!npOwner(b, L) || !okBot(b) || !t || !t.lineup || !t.from || (b.nadeQueue||[]).length >= EXEC_QUEUE_N) return false;
        var ot = luRealType(b), need = ((t.type === ot || (isFireNade(lt) && isFireNade(t.type))) ? 1 : 0) + (b.nadeQueue||[]).filter(function(q){ return q.type === ot || (isFireNade(lt) && isFireNade(q.type)); }).length + 1, F = spotOf(b).from;
        return luHasStock(b, need) && DM.hypot(t.from.x-F.x, t.from.y-F.y) < EXEC_QUEUE_R; })[0];
      if(ow){
        var OS = spotOf(ow), oTp = luRealType(ow);
        var oFlags = {}; oFlags[key] = true; oFlags["luAss"+L.id] = true;
        var oRes = intentProposeNade(ow, oTp, OS.to, "лайнап «"+(OS.name||LU_TYPE[oTp])+"»", {
          allowQueue: true, lineup: true, from: OS.from, exec: false, npm: luM, luZ: luZ, luL: L, luId: OS.naiId || OS.id,
          posTolPx: OS.posTolPx || null, aimYaw: OS.aim && OS.aim.yaw != null ? OS.aim.yaw : null, aimPitch: OS.aim && OS.aim.pitch != null ? OS.aim.pitch : null, aimDuck: !!(OS.aim && OS.aim.duck),
          skipSelfWhy: true, skipPlanOwner: true, skipRouteCheck: true, source: "pro_lineup",
          acceptAction: {
            nadeFlags: oFlags,
            proGroup: (L.pro && L.grp) ? { grp: L.grp, lid: L.id } : null,
            logTxt: ow.id+": следом кинет «"+(OS.name||LU_TYPE[oTp])+"»"
          }
        });
        if(oRes.ok) return;
      }
    }
    // раньше флаг "готово" ставился ДО проверки кандидата — если в момент
    // срабатывания триггера рядом с точкой броска никого не было, лайнап
    // считался выполненным навсегда и боец, который должен был его кинуть,
    // просто стоял без дела весь раунд. Теперь пробуем каждый тик, пока не
    // найдётся боец в радиусе, или пока не истечёт время триггера (~10с для
    // горячих фаз, иначе до конца раунда для сетапа/инсты)
    if(!cand){
      // (v355) граната выхода ждёт бросающего весь выход (пока бомба не стоит, до EXEC_WAIT_SEC — проектное число), а не 10 с
      var luWait = (execT && bomb.state !== "planted" ? EXEC_WAIT_SEC : 10)*TICK_HZ;
      if(!hot || since - (nadeFlags["_lu0"+L.id] || since) < luWait){
        if(nadeFlags["_lu0"+L.id] === undefined) nadeFlags["_lu0"+L.id] = since;
        return;
      }
      if(DLOG.on) dlogTeam(L.team, "гранаты", "лайнап «" + (L.name||LU_TYPE[L.type]) + "»: некому бросить (нет бойца с гранатой рядом с точкой, по пути) — снят");   // (Р3.3) отсев
      nadeFlags[key] = true; return; // так и не нашли, кто бросит — сдаёмся
    }
    // (v340, отметка владельца: sh1ro шёл на смок Connector, задание сгорело у уступа — развернулся, «отталкивает») срок — не
    // меньше дороги до точки броска по пути + LU_REACH_PAD с (проектное число); раньше только 7 / 12 / 20 с
    var LS = spotOf(cand), cTp = luRealType(cand);
    var fzCand = typeof navOnlyZ === "function" ? navOnlyZ(LS.from.x, LS.from.y, cand.z) : 0;
    var luBase = hot ? ((L.trigger === "timed") ? 12 : 7) : 20, luP = buildWaypointPath(cand.baseX, cand.baseY, cand.z, LS.from.x, LS.from.y, fzCand), luLen = 0, luX = cand.baseX, luY = cand.baseY;
    luP.forEach(function(q){ luLen += DM.hypot(q[0]-luX, q[1]-luY); luX = q[0]; luY = q[1]; });
    var luSec = Math.max(luBase, Math.ceil(luLen/(SPEED*weaponSpeedMul(cand)) + LU_REACH_PAD));
    var luNB = execT && tt.phase === "setup" && !preExecNow(tt) ? tt.execTick - 4*TICK_HZ : 0;   // (Д27) раздали заранее — ждёт на точке до preExecNow
    if(luNB) luSec = Math.max(luSec, Math.ceil((luNB - tick)/TICK_HZ) + LU_REACH_PAD);
    var pkr = (L.pro && L.team === "CT" && L.trigger === "timed" && lt === "flash") ? npPeekReady("CT", L.to, cand) : null;
    var cFlags = {}; cFlags[key] = true; cFlags["luAss"+L.id] = true;
    var cRes = intentProposeNade(cand, cTp, LS.to, "лайнап «"+(LS.name||LU_TYPE[cTp])+"»", {
      lineup: true, from: LS.from, until: tick + luSec*TICK_HZ, notBefore: luNB,
      exec: execT && lt === "smoke", npm: luM, luZ: luZ, luL: L.pro && L.grp ? L : null, luId: LS.naiId || LS.id,
      posTolPx: LS.posTolPx || null, aimYaw: LS.aim && LS.aim.yaw != null ? LS.aim.yaw : null, aimPitch: LS.aim && LS.aim.pitch != null ? LS.aim.pitch : null, aimDuck: !!(LS.aim && LS.aim.duck),
      site: tt && tt.site, peekFor: pkr ? pkr.id : null, skipSelfWhy: true, skipPlanOwner: true, skipRouteCheck: true,
      source: L.pro ? "pro_lineup" : "lineup",
      acceptAction: {
        nadeFlags: cFlags,
        proGroup: (L.pro && L.grp) ? { grp: L.grp, lid: L.id } : null,
        dlogTeamTxt: "лайнап «" + (L.name||LU_TYPE[cTp]) + "»: бросает " + cand.id + (L.pro && L.grp && npOwner(cand, L) ? " (хозяин по плану)" : L.pro && L.grp ? " (вместо хозяина по плану)" : ""),
        logTxt: cand.id+": идёт на лайнап «"+(LS.name||LU_TYPE[cTp])+"»"
      }
    });
    if(!cRes.ok) return;
  });
}
var LU_REACH_PAD = 3;
var LU_REACH_MARGIN = 2;   // с — проектное число: столько CT идёт до точки броска рядом
function luOpenToFoe(L){
  var fz = L.from.z != null ? L.from.z : (typeof navOnlyZ === "function" ? navOnlyZ(L.from.x, L.from.y) : null);
  var tz = L.to.z != null ? L.to.z : (typeof navOnlyZ === "function" ? navOnlyZ(L.to.x, L.to.y) : null);
  if(fz == null) fz = visFloorAt(L.from.x, L.from.y);
  if(tz == null) tz = visFloorAt(L.to.x, L.to.y, fz);
  if(typeof threatKnownEnemies === "function"){
    var th = threatKnownEnemies("CT", {maxAge: 6*TICK_HZ, maxDist: 9000, includeSounds: false});
    for(var ti = 0; ti < th.length; ti++){
      var q = th[ti];
      if(DM.hypot(q.x - L.from.x, q.y - L.from.y) <= 500 && hasLOS(L.from.x, L.from.y, q.x, q.y, fz, q.z != null ? q.z : fz)) return true;
    }
  }
  var R = REACH.CT, zi = bzOf(L.to.x, L.to.y, false, tz); if(!R || zi < 0) return false;
  if(R[zi] > tick + LU_REACH_MARGIN*TICK_HZ) return false;
  if(L._los === undefined) L._los = hasLOS(L.from.x, L.from.y, L.to.x, L.to.y, fz, tz) ? 1 : 0;
  return !!L._los;
}
// Маршрут к точке броска проходит через известного врага (только kvLast) или вражеский дым/огонь — в 3D по реальным точкам пути (Mark 9)
function luPathUnsafe(b, fromPt){
  if(!b || !fromPt) return false;
  if(DM.hypot(b.x - fromPt.x, b.y - fromPt.y) <= 70) return false;
  var bz = b.z != null ? b.z : visFloorAt(b.x, b.y);
  var fz = fromPt.z != null ? fromPt.z : (typeof navOnlyZ === "function" ? navOnlyZ(fromPt.x, fromPt.y, bz) : visFloorAt(fromPt.x, fromPt.y));
  var Q = PATHQ_Q;
  var wp = (typeof pathQ === "function" && typeof buildWaypointPath === "function")
    ? pathQ("lpu"+b.team+"|"+Math.round(b.x/Q)+","+Math.round(b.y/Q)+","+Math.round(bz/32)+">"+Math.round(fromPt.x/Q)+","+Math.round(fromPt.y/Q)+","+Math.round(fz/32),
        function(){ return buildWaypointPath(b.x, b.y, bz, fromPt.x, fromPt.y, fz, b.team); })
    : [];
  var samples = [], segs = [];
  if(wp && wp.length){
    var px = b.x, py = b.y, pz = bz;
    for(var wi = 0; wi < wp.length; wi++){
      var q = wp[wi], qz = q[2] != null ? q[2] : (typeof navOnlyZ === "function" ? navOnlyZ(q[0], q[1], pz) : pz);
      segs.push({x1: px, y1: py, z1: pz, x2: q[0], y2: q[1], z2: qz});
      px = q[0]; py = q[1]; pz = qz;
    }
    [0.25, 0.5, 0.75].forEach(function(fr){
      var sIdx = Math.min(wp.length - 1, Math.floor(wp.length * fr));
      var pt = wp[sIdx], ptz = pt[2] != null ? pt[2] : (typeof navOnlyZ === "function" ? navOnlyZ(pt[0], pt[1], bz) : bz);
      samples.push({x: pt[0], y: pt[1], z: ptz});
    });
  } else {
    var mx = (b.x + fromPt.x) * 0.5, my = (b.y + fromPt.y) * 0.5;
    var mz = (bz + fz) * 0.5;
    samples.push({x: mx, y: my, z: mz});
    segs.push({x1: b.x, y1: b.y, z1: bz, x2: fromPt.x, y2: fromPt.y, z2: fz});
  }
  var BL = kvLast(b.team);
  for(var eid in BL){
    var rec = BL[eid];
    if(!rec || tick - rec.tick > 5 * TICK_HZ) continue;
    var rz = rec.z != null ? rec.z : visFloorAt(rec.x, rec.y);
    if(DM.hypot(rec.x - fromPt.x, rec.y - fromPt.y) < 950 && !smokeBlocks(rec.x, rec.y, fromPt.x, fromPt.y, rz, fz) && hasLOS(rec.x, rec.y, fromPt.x, fromPt.y, rz, fz)) return true;
    for(var si = 0; si < samples.length; si++){
      var mp = samples[si];
      if(DM.hypot(rec.x - mp.x, rec.y - mp.y) < 850 && !smokeBlocks(rec.x, rec.y, mp.x, mp.y, rz, mp.z) && hasLOS(rec.x, rec.y, mp.x, mp.y, rz, mp.z) && !hasLOS(rec.x, rec.y, b.x, b.y, rz, bz)) return true;
    }
  }
  if(DM.hypot(b.x - fromPt.x, b.y - fromPt.y) > 140){
    var hitSmoke = segs.some(function(sg){
      var midZ = (sg.z1 + sg.z2) * 0.5;
      return smokes.some(function(s){
        var r = smokeRadiusNow(s);
        if(r <= 12 || s.team === b.team) return false;
        if(s.z != null && Math.abs(midZ - s.z) > 128) return false;
        return areaSegHits(s, r, sg.x1, sg.y1, sg.x2, sg.y2);
      });
    });
    if(hitSmoke) return true;
  }
  if(fires.length && segs.some(function(sg){ return fireOnSeg(sg.x1, sg.y1, sg.x2, sg.y2, (sg.z1 + sg.z2) * 0.5); })) return true;
  return false;
}
function naiSafeAltLineup(b, team, site, trigger, type, destPt, usedIds){
  var cands = naiLineupsBy(team, site, trigger, type);
  var dZ = destPt && destPt.z != null ? destPt.z : (destPt && typeof navOnlyZ === "function" ? navOnlyZ(destPt.x, destPt.y) : null);
  var dZone = destPt && typeof knowZoneAt === "function" ? knowZoneAt(destPt.x, destPt.y) : null;
  var best = null, bd = Infinity;
  for(var i = 0; i < cands.length; i++){
    var alt = cands[i];
    if(!luPhysicsValid(alt)) continue;
    if(usedIds && ((alt.naiId && usedIds[alt.naiId]) || (alt.id && usedIds[alt.id]))) continue;
    if(DM.hypot(alt.to.x - destPt.x, alt.to.y - destPt.y) > 170) continue;
    if(dZ != null && alt.to && alt.to.z != null && !navSameFloorZ(alt.to.z, dZ, 72)) continue;
    if(dZone && alt.to && typeof knowZoneAt === "function"){
      var altZ = knowZoneAt(alt.to.x, alt.to.y);
      if(altZ && altZ !== dZone && DM.hypot(alt.to.x - destPt.x, alt.to.y - destPt.y) > 110) continue;
    }
    if(!naiBotCanThrow(b, alt)) continue;
    if(typeof luBehind === "function" && luBehind(b, alt.from)) continue;
    if(luPathUnsafe(b, alt.from)) continue;
    var d = pathLenTo(b, alt.from.x, alt.from.y);
    var sc = d + (alt.mv && alt.mv !== "none" ? 350 : 0);
    if(d <= EXEC_REACH && sc < bd){ bd = sc; best = alt; }
  }
  return best;
}
// (док 6) точка броска цели L для бойца b: среди лайнапов той же цели (группа про, 320) своей стороны и сайта — ближайшая по пути из тех,
// откуда ему можно: хозяину цели по плану гранат — любая; остальным — в зоне его гранаты (npCanUse) или (CT) в зоне, где он сейчас стоит.
// Зона точки — как у плана: CT — откуда бросок, T — куда падает; колл, ретейк, после планта — зона не важна. Нет такой — null
// (п.6 владельца 29.10, м1 р3 т15885: kyousuke шёл в Short, пробежал Window — и получил HE Cart с Window, назад 460 ед.; «почему он не мог
// дойти до точки изначальной… если по таймингу должен был кинуть, то тогда её надо было кидать игроку 6, а это уже его проблема, что не
// купил гранаты») точка броска не по пути: бот идёт к своей точке (пост не достигнут), а дорога через точку броска — в основном крюк
// — эту гранату ему не дают
var LU_DETOUR_K = 0.5;   // проектное число: доля дороги до точки броска, которая может быть крюком
// (В142, v579) крюк до LU_DETOUR_MIN ед. (≈ 1 с бега; проектное число) — всегда по пути. Раньше мерка была только долей дороги до точки:
// у близкой точки любая разница путей больше половины — облако, v578 м7: точка в 66 ед. от хозяина отброшена (крюк 123), так 32 %
// запланированных гранат CT с лайнапом остались без точки броска
var LU_DETOUR_MIN = 250;
function luBehind(b, F){
  if(b && F && b.team === "T" && typeof teamTac !== "undefined" && teamTac.T && SITES[teamTac.T.site] && !(bomb && bomb.state === "planted")){
    var Sx = SITES[teamTac.T.site], dB = DM.hypot(b.x - Sx.x, b.y - Sx.y);
    var inSitePush = onSite(Sx, b.x, b.y) || (teamTac.T.phase !== "setup" && dB < 240);
    if(inSitePush && DM.hypot(F.x - Sx.x, F.y - Sx.y) > dB + 200) return true;
  }
  var P = b.post;
  if(P && /^stage/.test(P.tag) && P.tag.indexOf(":lu") < 0 && b.team === "T" && typeof teamTac !== "undefined" && teamTac.T && SITES[teamTac.T.site] && !(bomb && bomb.state === "planted")){
    var SxS = SITES[teamTac.T.site], dBS = DM.hypot(b.x - SxS.x, b.y - SxS.y);
    if(pathLenTo(b, F.x, F.y) > 650 && DM.hypot(F.x - SxS.x, F.y - SxS.y) > dBS + 260) return true;
  }
  if(!P || b.atPost || taskProp(P.tag, "lineupTask")) return false;
  var mF = pathLenTo(b, F.x, F.y), mP = pathLenTo(b, P.x, P.y);
  var lim = Math.max(LU_DETOUR_MIN, LU_DETOUR_K*mF);
  var dFP = DM.hypot(F.x - P.x, F.y - P.y);
  if(mF + dFP - mP > lim) return true;
  if(dFP === 0) return mF - mP > lim;
  var bz = b.z != null ? b.z : visFloorAt(b.x, b.y);
  var fz = F.z != null ? F.z : (typeof navOnlyZ === "function" ? navOnlyZ(F.x, F.y, bz) : 0);
  var pz = P.z != null ? P.z : (typeof navOnlyZ === "function" ? navOnlyZ(P.x, P.y, bz) : 0);
  // обе длины — одной меркой: путь команды (цена за известных врагов), от бота — с его реального 3D этажа (раньше 0 вводил на другой уровень)
  var Q = PATHQ_Q, fp = pathQ("lb"+b.team+"|"+Math.round(F.x/Q)+","+Math.round(F.y/Q)+","+Math.round(fz/32)+">"+Math.round(P.x/Q)+","+Math.round(P.y/Q)+","+Math.round(pz/32), function(){ return buildWaypointPath(F.x, F.y, fz, P.x, P.y, pz, b.team); });
  var L = 0, px = F.x, py = F.y; fp.forEach(function(q){ L += DM.hypot(q[0]-px, q[1]-py); px = q[0]; py = q[1]; });
  // «не по пути»: крюк (до точки броска + от неё до своей точки − прямо) больше половины дороги до точки броска (½ — проектное число).
  // На снимке п.6: до Window 662, от Window до Short 861, от бота до Short 868 — крюк 655 из 662
  return mF + L - mP > lim;
}
function luSpotFor(b, L, luM){
  var tt = teamTac.T, best = null, bl = Infinity, own = npOwner(b, L), myZ = L.team === "CT" ? npZoneAt(b.x, b.y) : null;
  (PRO_GROUPS[L.grp] || [L]).forEach(function(M){
    if(M.team !== L.team || (L.team === "T" && M.site !== "any" && tt && M.site !== tt.site)) return;
    if(!own){ var z = luM === "now" || luM === "exec" ? (M.team === "CT" ? npZoneAt(M.from.x, M.from.y) : npZoneAt(M.to.x, M.to.y)) : null;
      if(!npCanUse(b, L.type, luM, z) && !(myZ && z === myZ && npCanUse(b, L.type, luM, null))) return; }
    if(luBehind(b, M.from)) return;   // (п.6) точка этой цели позади по ходу — берётся другая из группы, если есть
    var d = pathLenTo(b, M.from.x, M.from.y); if(d < bl){ bl = d; best = M; } });
  return best;
}
var CLR_REB_SEC = 12, EXEC_REACH = 1000, EXEC_QUEUE_R = 600, EXEC_QUEUE_N = 3, EXEC_WAIT_SEC = 20;   // (v355) проектные числа
// (17.11, перестройка) перенесено из 560 (редактор) — ими пользуются лайнапы CT (ct-early)
// встроенные гранаты — то, что боты кидают сами (цели считаются так же, как в
// nadeBrains/комбо); "откуда" — примерная точка, где обычно стоит бросающий
function builtinLineups(){
  if(!GEO.A || !GEO.B) return [];
  var out = [], mid = function(a, b2, f){ f = f == null ? 0.5 : f; return {x:a.x+(b2.x-a.x)*f, y:a.y+(b2.y-a.y)*f}; };
  ["A","B"].forEach(function(k){
    var g = GEO[k], st = SITES[k], dc = siteDefCenter(k);
    out.push({key:"T.exec.ctEntry."+k, team:"T", type:"smoke", trigger:"exec", site:k, name:"вход CT", from:g.tStage, to:g.ctEntry});
    out.push({key:"T.exec.cross."+k, team:"T", type:"smoke", trigger:"exec", site:k, name:"кросс", from:g.tStage, to:mid(dc, g.ctEntry)});
    out.push({key:"T.exec.flash."+k, team:"T", type:"flash", trigger:"exec", site:k, name:"под пик энтри", from:g.tStage, to:mid(g.tEntry, st, 0.35)});
    out.push({key:"T.exec.molly."+k, team:"T", type:"molly", trigger:"exec", site:k, name:"выжечь опорника / любимый угол", from:g.tStage, to:dc});
    out.push({key:"T.fake.smoke."+k, team:"T", type:"smoke", trigger:"setup", site:k, name:"фейк-смок (фейк на "+k+")", from:g.tStage, to:g.ctEntry});
    out.push({key:"T.fake.flash."+k, team:"T", type:"flash", trigger:"setup", site:k, name:"фейк-флешка (фейк на "+k+")", from:g.tStage, to:mid(g.tEntry, st, 0.4)});
    out.push({key:"T.pp.molly."+k, team:"T", type:"molly", trigger:"postplant", site:k, name:"на дефуз", from:g.tEntry, to:st.plant || st});
    out.push({key:"CT.call.smoke."+k, team:"CT", type:"smoke", trigger:"call", site:k, name:"перекрыть вход", from:dc, to:g.tEntry});
    out.push({key:"CT.take.he."+k, team:"CT", type:"he", trigger:"exec", site:k, name:"в смок — не дать занять сайт", from:dc, to:mid(g.tEntry, st, 0.35)});
    out.push({key:"CT.retake.flash."+k, team:"CT", type:"flash", trigger:"retake", site:k, name:"ретейк", from:g.ctEntry, to:st.plant || st});
    out.push({key:"CT.retake.smoke."+k, team:"CT", type:"smoke", trigger:"retake", site:k, name:"отрезать вход T", from:g.ctEntry, to:g.tEntry});
  });
  return out;
}
