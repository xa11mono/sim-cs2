// [хозяева: exuBackup, exuCommitReassign, exuGate, exuLanded, exuReassign, exuThrown, exuTick] ======================= СИНХРОНИЗАЦИЯ ВЫХОДА T С ГРАНАТАМИ (одно место; тактика, 30.10) =======================
// Одно место на вопрос «можно ли команде T выходить на сайт, или ждём гранаты выхода»: раньше этот вопрос решали три
// несвязанных таймера — команда ждала смоки «пока летят», но не дольше 5 с от первого броска и 5 с от тайминга (brain-t); боец у выхода
// ждал гранаты в воздухе ≤ 7 с (brain-t, utilWait); никто не ждал, пока дым раскроется, и никто не проверял, лёг ли смок туда, куда надо.
// Смок, летящий 5–10 с (лайнапы, тактика 30.10: медиана 5,05 с, до 10,5 с у ботов), выход не дожидался.
//
// Здесь у каждой гранаты выхода (смок с меткой exec: 420 — «вход CT», «кросс»; 390 — лайнапы «(выход, сайт)») — жизненный цикл:
//   assigned (задание у исполнителя) → flying (брошена; когда сработает — знает физика броска, 380: n.etaDet) → forming (сработала
//   у цели, дым раскрывается — SMOKE_GROW тиков, та же модель, что smokeRadiusNow) → ready (дым закрыл место)
//   или failed: исполнитель погиб / нет гранаты / задание снято / легла не туда (дальше радиуса дыма от цели) / на крышу.
// Что знает команда — то, что знают игроки: кто идёт кидать (войс), что граната брошена (видно / «смок пошёл»), где встал дым (видно).
// Критичная граната — смок, который закрывает CT вид на вход T на сайт (из точки смока виден вход GEO.tEntry или вход набора
// pos.entries): без него энтри выходит под открытый угол — выход его ждёт. Остальные (поддерживающие) выход не задерживают.
// Не вышло — по порядку PRO_PLAY 6ж: (1) переназначить — резервный исполнитель (выбран заранее, при назначении; проверка на провале:
// жив, есть смок, не энтри / носитель / лёркер, точка броска не позади, успевает до конца раунда); (2) нет резервного — выход без
// этого смока под флешки (войс), а не слепое ожидание. Переназначение — один раз на гранату (не бегать за гранатами без конца).
// Журнал — EXU.ev (для замеров: tools/measure/exec_sync.js) и консоль.
var EXU = null;
var EXU_LATE = 35;   // с до конца раунда: позже — не ждём и не переназначаем (тот же порог, что «поздно — выходим» в tBrain, 170)
function exuCur(){
  var k = matchNum+":"+roundNum;
  if(!EXU || EXU.k !== k) EXU = {k:k, n:0, items:{}, ev:[], loss:{T:0, CT:0}};
  return EXU;
}
function exuReadOnly(){
  var k = matchNum+":"+roundNum;
  return (EXU && EXU.k === k) ? EXU : null;
}
function exuRoundReset(){
  EXU = {k: matchNum + ":" + roundNum, n: 0, items: {}, ev: [], loss: {T: 0, CT: 0}};
  if(typeof teamTac !== "undefined" && teamTac && teamTac.T) teamTac.T._execHud = null;
}
function exuMarkImpact(exuId, kind, info){
  if(exuId == null || !EXU) return;
  var it = EXU.items[exuId]; if(!it) return;
  if(kind === "flash") it.flashAff = (it.flashAff || 0) + 1;
  else if(kind === "he_smoke") it.clearedSmoke = true;
  else if(kind === "he_dmg") it.heDmg = (it.heDmg || 0) + ((info && info.dmg) || 1);
  else if(kind === "fire_dmg") it.fireDmg = (it.fireDmg || 0) + ((info && info.dmg) || 1);
}
function exuOnDeath(b, att, droppedNt){
  if(!b || !b.nades) return;
  var E = exuCur();
  var rem = { smoke: b.nades.smoke || 0, flash: b.nades.flash || 0, molly: b.nades.molly || 0, inc: b.nades.inc || 0, he: b.nades.he || 0 };
  var dk = droppedNt ? nadeCanonType(droppedNt) : null;
  if(dk && rem[dk] > 0){
    rem[dk]--;
    E.dropped = E.dropped || { T: 0, CT: 0 };
    E.dropped[b.team] = (E.dropped[b.team] || 0) + 1;
    exuEv("dropped_on_death", null, { bot: b.id, team: b.team, killer: att && att.id ? att.id : null, type: dk });
  }
  var tot = rem.smoke + rem.flash + rem.molly + rem.inc + rem.he;
  if(tot <= 0) return;
  E.loss = E.loss || { T: 0, CT: 0 };
  E.loss[b.team] = (E.loss[b.team] || 0) + tot;
  exuEv("lost_on_death", null, { bot: b.id, team: b.team, killer: att && att.id ? att.id : null, total: tot, nades: rem });
}
function exuEv(kind, it, extra){ var _ev = simEvIn("exuEv", arguments);
  var E = exuCur(), e = {t:tick, kind:kind, id:it ? it.id : null, crit:it ? it.crit : null, owner:it ? it.owner : null};
  if(extra) for(var q in extra) e[q] = extra[q];
  E.ev.push(e);
 simEvOut(_ev);}
// смок закрывает вид на вход T на сайт: из точки смока виден один из входов (если не видно ни одного — он о другом)
function exuCritical(site, x, y){
  var g = GEO[site], ents = (g && g.tEntry ? [g.tEntry] : []).concat(entryPts(site) || []);
  return ents.some(function(q){ return q && hasLOS(x, y, q.x, q.y, visFloorAt(x, y, q.z), q.z != null ? q.z : visFloorAt(q.x, q.y)); });
}
// (v561, этап 4 docs/tasks/PLAN_TACTICS_V2.md; В91 «промазал смоком — замены не было»; PRO_PLAY §6з: «граната засчитана, если сделала задачу»)
// следим за всеми смоками плана команды (bkey), а не только за смоками выхода: сорвался — один раз ищем замену; ждёт выход только критичных
function exuIsExec(t){
  return !!(t && !t._isPostplant && t.goal !== "postplant_delay" && !/^T\.pp\./.test(String(t.bkey || "")) && (t.exec || t.comboId || t.bkey));
}
function exuMarkVoid(it, why){
  if(!it || it.voided) return false;
  var prevSt = it.state || "assigned";
  it.voided = true;
  it.voidAt = tick;
  it.voidWhy = String(why || "перекол").replace(/"{2,}/g, '"');
  it.prevStateBeforeVoid = prevSt;
  if(prevSt === "assigned"){
    it.state = "cancelled";
    it.cancelWhy = it.voidWhy;
    it.cancelAt = tick;
    it.done = true;
  }
  exuSlotStage(it, "void");
  exuEv("void", it, {why: it.voidWhy, prevState: prevSt});
  return true;
}
function exuCancelItem(it, why, stageTag){
  if(!it) return false;
  if(stageTag === "void") return exuMarkVoid(it, why || "перекол");
  if(it.state !== "assigned") return false;
  it.state = "cancelled";
  exuSlotStage(it, stageTag || "cancelled_replan");
  it.cancelWhy = String(why || "смена плана").replace(/"{2,}/g, '"');
  it.cancelAt = tick;
  it.done = true;
  exuEv("cancel", it, {why: it.cancelWhy});
  return true;
}
function exuNoteAltReplace(oldT, b, newT, altLu){
  if(!newT || newT.exu == null || !EXU) return;
  var prev = EXU.items[newT.exu];
  if(!prev) return;
  var oldLu = oldT ? oldT.luId : prev.luId;
  var hist = (prev.altHistory || []).slice();
  var ownerId = b ? b.id : prev.owner;
  var newLuId = newT.luId || prev.luId;
  hist.push({tick: tick, bot: ownerId, fromLu: oldLu || null, toLu: newLuId || null});
  var it = EXU.items[newT.exu] = Object.assign({}, prev, {
    luId: newLuId,
    x: newT.x,
    y: newT.y,
    ez: newT.z != null ? newT.z : prev.ez,
    from: newT.from ? {x: newT.from.x, y: newT.from.y, z: newT.from.z != null ? newT.from.z : null} : prev.from,
    aimYaw: newT.aimYaw != null ? newT.aimYaw : prev.aimYaw,
    aimPitch: newT.aimPitch != null ? newT.aimPitch : prev.aimPitch,
    aimDuck: !!newT.aimDuck,
    posTolPx: newT.posTolPx != null ? newT.posTolPx : prev.posTolPx,
    owner: ownerId,
    state: "assigned",
    stage: "assigned",
    goneWhy: null,
    failWhy: null,
    altCount: (prev.altCount || 0) + 1,
    altHistory: hist
  });
  exuEv("alt_replace", it, {bot: it.owner, oldLuId: oldLu || null, newLuId: it.luId || null, dest: altLu && altLu.dest ? altLu.dest : null});
  var tt = (typeof teamTac !== "undefined" && teamTac) ? teamTac.T : null;
  if(tt && tt._execPlan && Array.isArray(tt._execPlan.slots)){
    for(var si = 0; si < tt._execPlan.slots.length; si++){
      var sl = tt._execPlan.slots[si];
      if(!sl) continue;
      if((sl.exuId != null && sl.exuId === it.id) || (oldLu && sl.lid === oldLu && sl.owner === it.owner)){
        sl.exuId = it.id;
        sl.lid = it.luId || sl.lid;
        if(it.from) sl.from = {x: it.from.x, y: it.from.y, z: it.from.z};
        sl.to = {x: it.x, y: it.y, z: it.ez};
        sl.altReplaced = true;
        break;
      }
    }
  }
}
function exuSlotStage(it, st){
  if(!it) return;
  it.stage = st;
  if(!it.stages) it.stages = {};
  if(it.stages[st] == null) it.stages[st] = tick;
}
function exuMarkReady(ob, t){
  if(!t || t.exu == null || !EXU) return;
  var it = EXU.items[t.exu];
  if(!it || it.state !== "assigned") return;
  if(it.stage !== "ready_to_throw"){
    exuSlotStage(it, "ready_to_throw");
    it.readyAt = tick;
    exuEv("ready_throw", it, {bot: ob && ob.id});
  }
}
// задания гранат выхода у живых T (текущее и очередь) → записи; новые получают id и резервного исполнителя
function exuScan(tt){
  var E = exuCur(), seen = {};
  var mode = (tt._execPlan && tt._execPlan.mode) || (tt.tac && tt.tac.style) || "exec";
  bots.forEach(function(b){
    if(b.team !== "T" || !b.alive) return;
    [b.nadeTask].concat(b.nadeQueue || []).forEach(function(t){
      if(!exuIsExec(t)) return;
      var it = t.exu != null ? E.items[t.exu] : null;
      if(!it){
        var tz = t.z != null ? t.z : (typeof navOnlyZ === "function" ? navOnlyZ(t.x, t.y) : null);
        var isCrit = t.type === "smoke" ? (((!!(t.comboId || t.exec)) && t.source !== "insta") || exuCritical(tt.site, t.x, t.y)) : !!(t.comboId && t.type === "flash" && (mode === "pop" || !!t.peekFor));
        var nextId = ++E.n;
        it = {
          id: nextId,
          grenade_instance_id: "G-" + matchNum + "-" + roundNum + "-" + nextId,
          type: t.type, x: t.x, y: t.y, ez: tz,
          from: t.from ? {x: t.from.x, y: t.from.y, z: t.from.z} : null,
          luId: t.luId || null,
          posTolPx: t.posTolPx || null,
          aimYaw: t.aimYaw != null ? t.aimYaw : null,
          aimPitch: t.aimPitch != null ? t.aimPitch : null,
          aimDuck: !!t.aimDuck,
          comboId: t.comboId || null,
          tacId: t.tacId || (tt && tt.tac && tt.tac.id) || null,
          planEpoch: t.planEpoch != null ? t.planEpoch : ((tt && tt.planEpoch) || 1),
          peekFor: t.peekFor || null,
          why: t.why, site: tt.site, owner: b.id, crit: isCrit, mode: mode,
          state: "assigned", stage: "assigned", voided: false,
          stages: {
            planned: t.plannedAt != null ? t.plannedAt : tick,
            bought: t.boughtAt != null ? t.boughtAt : null,
            assigned: tick
          },
          at: tick, re: 0
        };
        E.items[it.id] = it; t.exu = it.id;
        var bk = (t.type === "smoke" || !!t.comboId) ? exuBackup(it, tt, b) : null;
        it.backup = bk ? bk.id : null;
        exuEv("assign", it, {why:t.why, backup:it.backup, gid: it.grenade_instance_id});
      }
      it.owner = b.id; it.x = t.x; it.y = t.y;
      if(t.peekFor) it.peekFor = t.peekFor;
      if(t.z != null) it.ez = t.z;
      if(t.from) it.from = {x:t.from.x, y:t.from.y, z:t.from.z};   // цель лайнапа могла смениться (throw: luSpotFor)
      seen[it.id] = 1;
    });
  });
  return seen;
}
// задание гранаты выхода снято без броска (throw: updateNadeTasks) — причина: последняя неудачная попытка броска или срок / смерть / нет гранаты
function exuNoteEnd(t, why){
  var it = t && t.exu != null && EXU ? exuCur().items[t.exu] : null;
  if(it && it.state === "assigned" && why && why !== "попытка из точки") it.goneWhy = why;
}
function exuTaskGone(t, b){
  var it = exuCur().items[t.exu]; if(!it || it.state !== "assigned") return;
  it.goneWhy = !b.alive ? "исполнитель погиб" : !b.nades || b.nades[t.type] <= 0 ? "нет гранаты" :
    it.goneWhy ? it.goneWhy :
    (b._nadeWhy && b._nadeWhy !== "попытка из точки") ? b._nadeWhy :
    NADE_FAIL ? "не кинуть: "+NADE_FAIL :
    tick > t.until ? "не дошёл до точки броска за срок" : "задание снято (точка позади / сайт взят / перебито)";
}
// граната вышла из рук (throw: throwNade) — запись знает, когда она сработает (полёт той же физикой, что летит)
function exuSlotMatch(sl, q){
  if(!sl || !q) return false;
  if(sl.lid && q.luId && sl.lid === q.luId) return true;
  if(sl.exuId != null && (q.id === sl.exuId || q.exu === sl.exuId)) return true;
  return sl.owner === (q.owner || (q.bot && q.bot.id)) && sl.type === q.type && (!sl.dest || !q.why || String(q.why).indexOf(sl.dest) >= 0);
}
function exuSyncPlanSlots(tt, items){
  var ep = tt && tt._execPlan;
  if(!ep || !Array.isArray(ep.slots) || !ep.slots.length) return;
  var E = items || (typeof EXU !== "undefined" && EXU && EXU.items) || {};
  var itemList = Object.keys(E).map(function(k){ return E[k]; });
  ep.slots.forEach(function(sl){
    var matchIt = null;
    for(var i = 0; i < itemList.length; i++){
      var it = itemList[i];
      if(!it || it.voided || it.site !== tt.site) continue;
      if((sl.exuId != null && it.id === sl.exuId) || (sl.lid && it.luId && sl.lid === it.luId && it.type === sl.type)){
        matchIt = it; break;
      }
    }
    if(matchIt){
      sl.exuId = matchIt.id;
      sl.owner = matchIt.owner || sl.owner;
      if(matchIt.state === "ready" || matchIt.stage === "effect_active" || matchIt.stage === "effect_used"){
        sl.status = "effect"; if(sl.effectTick == null) sl.effectTick = matchIt.effectAt || tick;
        if(sl.thrownTick == null && matchIt.thrownAt != null) sl.thrownTick = matchIt.thrownAt;
      } else if(matchIt.state === "forming"){
        sl.status = "effect"; if(sl.effectTick == null) sl.effectTick = matchIt.detAt || tick;
        if(sl.thrownTick == null && matchIt.thrownAt != null) sl.thrownTick = matchIt.thrownAt;
      } else if(matchIt.state === "flying"){
        sl.status = "thrown"; if(sl.thrownTick == null) sl.thrownTick = matchIt.thrownAt || tick;
      } else if(matchIt.state === "failed"){
        sl.status = "failed";
      } else if(matchIt.state === "cancelled" || matchIt.state === "void"){
        sl.status = "cancelled";
      } else if(matchIt.stage === "ready_to_throw"){
        sl.status = "ready";
      } else {
        var ob = bots.filter(function(o){ return o.id === sl.owner; })[0];
        if(ob && ob.nadeTask && ((sl.lid && ob.nadeTask.luId === sl.lid) || ob.nadeTask.exu === matchIt.id)){
          sl.status = ob.atPost ? "ready" : "prep";
        } else {
          sl.status = "assigned";
        }
      }
      return;
    }
    if(sl.status === "thrown" || sl.status === "effect" || sl.status === "failed" || sl.status === "cancelled") return;
    var ob0 = bots.filter(function(o){ return o.id === sl.owner; })[0];
    if(!ob0 || !ob0.alive){ sl.status = "failed"; return; }
    if(ob0.nadeTask && sl.lid && ob0.nadeTask.luId === sl.lid){
      sl.status = ob0.atPost ? "ready" : "prep";
    } else if((ob0.nadeQueue || []).some(function(q){ return sl.lid && q.luId === sl.lid; })){
      sl.status = "assigned";
    } else if(tt.phase === "execute" && !(ob0.nades && ob0.nades[sl.type] > 0) && sl.thrownTick == null){
      sl.status = "failed";
    } else {
      sl.status = "assigned";
    }
  });
}
function exuThrown(b, nd){
  var t = b.nadeTask;
  var tt = (b && b.team === "T" && typeof teamTac !== "undefined") ? teamTac.T : null;
  if(tt && tt._execPlan && Array.isArray(tt._execPlan.slots)){
    for(var si = 0; si < tt._execPlan.slots.length; si++){
      var sl = tt._execPlan.slots[si];
      if(sl.owner === b.id && sl.type === nd.type && sl.status !== "effect" && sl.status !== "failed" &&
         ((t && sl.lid && t.luId === sl.lid) || (t && t.exu != null && sl.exuId === t.exu))){
        sl.status = "thrown"; sl.thrownTick = tick; break;
      }
    }
  }
  if(exuIsExec(t) && t.exu == null && b && b.team === "T"){
    var E0 = exuCur(), foundIt = null;
    for(var ek in E0.items){
      var exIt = E0.items[ek];
      if(exIt && exIt.state === "assigned" && exIt.owner === b.id && exIt.type === t.type &&
         ((t.luId && exIt.luId === t.luId) || (!t.luId && DM.hypot(exIt.x - t.x, exIt.y - t.y) < 40))){
        foundIt = exIt; break;
      }
    }
    if(!foundIt){
      var nextId0 = ++E0.n, tz0 = t.z != null ? t.z : (typeof navOnlyZ === "function" ? navOnlyZ(t.x, t.y) : null);
      var mode0 = (tt && tt._execPlan && tt._execPlan.mode) || (tt && tt.tac && tt.tac.style) || "exec";
      var site0 = t.site || (tt && tt.site) || null;
      var isCrit0 = t.type === "smoke" ? (((!!(t.comboId || t.exec)) && t.source !== "insta") || (site0 ? exuCritical(site0, t.x, t.y) : true)) : !!(t.comboId && t.type === "flash" && (mode0 === "pop" || !!t.peekFor));
      foundIt = {
        id: nextId0, grenade_instance_id: "G-" + matchNum + "-" + roundNum + "-" + nextId0,
        type: t.type, x: t.x, y: t.y, ez: tz0,
        from: t.from ? {x: t.from.x, y: t.from.y, z: t.from.z} : null,
        luId: t.luId || null, posTolPx: t.posTolPx || null,
        aimYaw: t.aimYaw != null ? t.aimYaw : null, aimPitch: t.aimPitch != null ? t.aimPitch : null, aimDuck: !!t.aimDuck,
        comboId: t.comboId || null,
        tacId: t.tacId || (tt && tt.tac && tt.tac.id) || null,
        planEpoch: t.planEpoch != null ? t.planEpoch : ((tt && tt.planEpoch) || 1),
        peekFor: t.peekFor || null,
        why: t.why, site: site0, owner: b.id, crit: isCrit0, mode: mode0,
        state: "assigned", stage: "assigned", voided: false,
        stages: {planned: t.plannedAt != null ? t.plannedAt : tick, bought: t.boughtAt != null ? t.boughtAt : null, assigned: tick},
        at: tick, re: 0, backup: null
      };
      E0.items[foundIt.id] = foundIt;
    }
    t.exu = foundIt.id;
  }
  if(!exuIsExec(t) || t.exu == null || t.type !== nd.type) return;
  var it = exuCur().items[t.exu]; if(!it) return;
  nd.exu = it.id; it.state = "flying"; exuSlotStage(it, "thrown"); it.thrownAt = tick; it.eta = nd.etaDet; it.owner = b.id;
  exuEv("throw", it, {eta:nd.etaDet});
}
// граната сработала (damage: detonate) или легла на крышу / погашена дымом (damage: nadesTick)
function exuLanded(n, failTag){
  if(n.exu == null || !EXU) return;
  var it = EXU.items[n.exu]; if(!it || it.state !== "flying") return;
  var err = DM.hypot(n.x - it.x, n.y - it.y);
  it.detAt = tick; it.err = Math.round(err);
  if(failTag === true) return exuFail(it, "на крыше");
  if(typeof failTag === "string") return exuFail(it, failTag);
  var tz = it.ez != null ? it.ez : (it.z != null ? it.z : (typeof navOnlyZ === "function" ? navOnlyZ(it.x, it.y) : null));
  var nz = n.z != null ? n.z : visFloorAt(n.x, n.y);
  var dz = (tz != null && nz != null) ? Math.abs(nz - tz) : 0;
  var tolZ = typeof NADE_LEVEL_TOL !== "undefined" ? NADE_LEVEL_TOL : 64;
  var nType = n.type || it.type;
  if(nType === "smoke" || isFireNade(nType)){
    if(dz > tolZ) return exuFail(it, "другой этаж (dz="+Math.round(dz)+")");
    var maxR = nType === "smoke" ? NADE.smoke.radius : (fireRangePx(nType) + 60);
    if(err > maxR) return exuFail(it, "легла не туда ("+Math.round(err)+" px от цели)");
  } else {
    var flZ = typeof visFloorAt === "function" ? visFloorAt(n.x, n.y, nz) : (typeof navOnlyZ === "function" ? navOnlyZ(n.x, n.y) : null);
    var tzFl = (typeof visFloorAt === "function" && tz != null) ? visFloorAt(it.x, it.y, tz) : tz;
    var sameFloor = (flZ != null && tzFl != null) ? Math.abs(flZ - tzFl) <= tolZ * 1.5 : false;
    var airFlashOk = nType === "flash" && sameFloor && nz >= (flZ - 24) && nz <= (flZ + 320) &&
      (typeof hasLOS !== "function" || hasLOS(n.x, n.y, it.x, it.y, nz, (tz != null ? tz : tzFl) + 48));
    if(dz > tolZ * 1.5 && !airFlashOk) return exuFail(it, "другой этаж (dz="+Math.round(dz)+")");
    if(err > NADE_AIM_OK * 4) return exuFail(it, "легла не туда ("+Math.round(err)+" px от цели)");
  }
  exuSlotStage(it, "detonated");
  if(nType === "smoke"){
    it.state = "forming"; it.useAt = tick + SMOKE_GROW;
    exuEv("det", it, {err:it.err, useAt:it.useAt});
  } else {
    it.state = "ready"; it.useAt = tick; it.effectAt = tick;
    it.effectUntil = tick + (isFireNade(nType) ? fireDef(nadeCanonType(nType)).life : Math.round(1.8 * TICK_HZ));
    exuSlotStage(it, "effect_active");
    exuEv("ready", it, {err:it.err});
  }
}
function exuFail(it, why){
  it.state = "failed"; exuSlotStage(it, "failed"); it.failWhy = why; it.failAt = tick;
  exuEv("fail", it, {why:why});
  logEvent("T: граната выхода не вышла — «"+it.why+"»: "+why);
}
// резервный исполнитель: кто может и успевает (PRO_PLAY 6ж: не обязательно ближайший, не энтри / носитель / лёркер без нужды)
function exuUsedIdsMap(){
  var m = {};
  bots.forEach(function(o){
    if(o.team !== "T") return;
    [o.nadeTask].concat(o.nadeQueue || []).forEach(function(t){
      if(t && t.luId) m[t.luId] = 1;
    });
  });
  return m;
}
function exuBackup(it, tt, excl){
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime), F = it.from || {x:it.x, y:it.y};
  var busy = function(o, tpMatch){
    var n = 0, fMatch = isFireNade(tpMatch);
    [o.nadeTask].concat(o.nadeQueue || []).forEach(function(t){
      if(t && (fMatch ? isFireNade(t.type) : t.type === tpMatch)) n++;
    });
    return n;
  };
  var usedIds = exuUsedIdsMap();
  var safeAltFor = function(o){
    return (tt && tt.site && typeof naiSafeAltLineup === "function") ? naiSafeAltLineup(o, "T", tt.site, "exec", it.type, {x:it.x, y:it.y, z:it.ez}, usedIds) : null;
  };
  var C = bots.filter(function(o){
    if(o.team !== "T" || o === excl || !o.alive || o.planting) return false;
    var needTp = isFireNade(it.type) ? (typeof fireNadeOwned === "function" ? fireNadeOwned(o) : null) : it.type;
    if(!needTp || !o.nades || (o.nades[needTp] || 0) - busy(o, needTp) <= 0) return false;
    if(o.tRole === "lurker") return false;
    var isCar = bomb.state === "carried" && bomb.carrier === o;
    if(o.nadeTask && exuIsExec(o.nadeTask)) return false;
    if(o.nadeTask && !exuIsExec(o.nadeTask) && o.nadeTask.lineup) return false;
    if(o.post && /^(plantspot|fetch|save|flee|defuse|stopplant|antidefuse|contact|tradeR)/.test(String(o.post.tag))) return false;
    if(typeof taskCanSet === "function" && !taskCanSet(o, "lineup:exec")) return false;
    var unsafeOrig = it.from && ((typeof luBehind === "function" && luBehind(o, it.from)) || (typeof luPathUnsafe === "function" && luPathUnsafe(o, it.from)));
    var alt = safeAltFor(o);
    var candFrom = (!unsafeOrig && it.from) ? it.from : (alt ? alt.from : null);
    if(it.from && !candFrom) return false;
    if(isCar && candFrom && typeof carrierBackThrowSafe === "function" && !carrierBackThrowSafe(o, candFrom, SITES[tt.site])) return false;
    return true;
  }).map(function(o){
    var unsafeOrig = it.from && ((typeof luPathUnsafe === "function" && luPathUnsafe(o, it.from)) || (typeof luBehind === "function" && luBehind(o, it.from)));
    var alt = unsafeOrig ? safeAltFor(o) : null;
    var useF = alt ? alt.from : F;
    var d = it.from ? pathLenTo(o, useF.x, useF.y) : Math.max(0, pathLenTo(o, it.x, it.y) - NADE_THROW_RANGE);
    var isCar = bomb.state === "carried" && bomb.carrier === o;
    return {o:o, d:d, alt:alt, c:d + (o.tRole === "entry" ? ((it.type === "flash" && d <= 320) ? 40 : 160) : isCar ? 450 : o.tRole === "awp" ? 300 : 0)};
  }).filter(function(c){
    var fl = it.eta && it.thrownAt ? (it.eta - it.thrownAt)/TICK_HZ : NADE_P.FUSE.flash;
    return c.d/SPEED + fl + (it.type === "smoke" ? SMOKE_GROW/TICK_HZ : 0) < secLeft - EXU_LATE;
  }).sort(function(a, c){ return a.c - c.c; });
  var pre = it.backup && C.filter(function(c){ return c.o.id === it.backup; })[0];
  return pre ? pre.o : C.length ? C[0].o : null;
}
// почему резервного нет — для журнала: сколько T с нужной гранатой и кто чем занят
function exuNoBackupWhy(it){
  var w = bots.filter(function(o){ return o.team === "T" && o.alive && o.id !== it.owner; }).map(function(o){
    var needTp = isFireNade(it.type) ? (typeof fireNadeOwned === "function" ? fireNadeOwned(o) : null) : it.type;
    return o.id+(!o.nades || !needTp || o.nades[needTp] <= 0 ? ":нет "+it.type : o.tRole === "lurker" ? ":лёркер" :
      o.nadeTask && o.nadeTask.lineup ? ":свой лайнап" : it.from && luBehind(o, it.from) ? ":точка позади" : ":не успеть / занят"); });
  return w.join(" ");
}
function exuReassign(it, tt){
  var b = exuBackup(it, tt, bots.filter(function(o){ return o.id === it.owner; })[0] || null);
  if(!b) return false;
  var useTp = isFireNade(it.type) ? (fireNadeOwned(b) || it.type) : it.type;
  var why = it.why+" (вместо "+it.owner+")";
  var useFrom = it.from ? {x:it.from.x, y:it.from.y, z:it.from.z} : null, useRunup = null;
  var useLuId = it.luId || null, useTol = it.posTolPx || null, useYaw = it.aimYaw, usePitch = it.aimPitch, useDuck = !!it.aimDuck;
  var usedIds = exuUsedIdsMap();
  if(useFrom && ((typeof luPathUnsafe === "function" && luPathUnsafe(b, useFrom)) || (typeof luBehind === "function" && luBehind(b, useFrom)) ||
     (bomb.state === "carried" && bomb.carrier === b && typeof carrierBackThrowSafe === "function" && !carrierBackThrowSafe(b, useFrom, SITES[tt.site])))){
    var alt = (tt && tt.site && typeof naiSafeAltLineup === "function") ? naiSafeAltLineup(b, "T", tt.site, "exec", it.type, {x:it.x, y:it.y, z:it.ez}, usedIds) : null;
    if(!alt) return false;
    useFrom = {x: alt.from.x, y: alt.from.y, z: alt.from.z};
    useRunup = alt.runup || null;
    useLuId = alt.naiId || alt.id || useLuId;
    useTol = alt.posTolPx || useTol;
    useYaw = alt.aim && alt.aim.yaw != null ? alt.aim.yaw : useYaw;
    usePitch = alt.aim && alt.aim.pitch != null ? alt.aim.pitch : usePitch;
    useDuck = !!(alt.aim && alt.aim.duck);
  }
  var sec = useFrom ? Math.ceil(pathLenTo(b, useFrom.x, useFrom.y)/(SPEED*weaponSpeedMul(b)) + LU_REACH_PAD) : 10;
  var okRes = intentProposeNade(b, useTp, {x:it.x, y:it.y, z:(it.ez != null ? it.ez : it.z)}, why, {
    lineup: !!useFrom, from: useFrom, until: tick + Math.max(7, sec)*TICK_HZ,
    range: useFrom ? 4000 : 1300, now: true, exec: (useTp === "smoke" || !!it.crit), npm: "exec",
    exu: it.id, site: tt ? tt.site : it.site, planEpoch: tt ? tt.planEpoch : null,
    comboId: it.comboId || null, luId: useLuId, posTolPx: useTol, aimYaw: useYaw, aimPitch: usePitch, aimDuck: useDuck,
    naiRunup: useRunup, preempt: true, skipSelfWhy: !!(useFrom || it.comboId), skipDupCheck: true,
    allowBehind: false, source: "reassign", goal: useTp === "smoke" ? "exec_isolate" : isFireNade(useTp) ? "clear_angle" : "flash_peek",
    bkey: useFrom ? null : ("T.exec.re." + it.id),
    acceptAction: {
      kind: "exuReassignAccept",
      itemId: it.id,
      botId: b.id,
      useTp: useTp,
      luId: useLuId,
      useFrom: useFrom ? { x: useFrom.x, y: useFrom.y, z: useFrom.z } : null
    }
  });
  return !!okRes.ok;
}
function exuCommitReassign(itemId, assignData){
  var E = EXU;
  if(!E || !E.items || !assignData) return false;
  var it = E.items[itemId];
  if(!it) return false;
  if(assignData.useFrom) it.from = { x: assignData.useFrom.x, y: assignData.useFrom.y, z: assignData.useFrom.z };
  it.luId = assignData.luId || it.luId;
  var was = it.owner;
  it.prevOwner = was;
  it.re++; it.state = "assigned"; it.stage = "assigned"; it.owner = assignData.botId; it.at = tick; it.failWhy = null;
  exuEv("reassign", it, { from: was, to: assignData.botId, gid: it.grenade_instance_id });
  var bObj = typeof teamBot === "function" ? teamBot(assignData.botId) : null;
  var tm = (bObj && bObj.team) || (teamTac.T ? "T" : "CT");
  voiceLog(tm, "exure" + it.id, assignData.botId, assignData.useTp + " «" + String(it.why).replace(/^лайнап /, "") + "» — на мне, вместо " + was);
  logEvent("T: граната выхода (" + assignData.useTp + ") переназначена " + was + " → " + assignData.botId + " («" + it.why + "»)");
  return true;
}
function exuImpactUsed(it, tt){
  if(!it || it.thrownAt == null || it.detAt == null || !tt || !tt.site) return false;
  if(tt.phase !== "execute") return false;
  var S0 = SITES[tt.site], gS = GEO[tt.site];
  if(!S0) return false;
  var attackersNear = bots.filter(function(ob){
    if(ob.team !== "T" || !ob.alive || ob.tRole === "lurker") return false;
    if(ob.post && /^utilWait/.test(String(ob.post.tag))) return false;
    return DM.hypot(ob.x - S0.x, ob.y - S0.y) < 620 || ob._sawEnemy;
  });
  if(!attackersNear.length) return false;
  var iz = it.ez != null ? it.ez : visFloorAt(it.x, it.y, S0.z);
  if(it.type === "flash"){
    if((it.flashAff || 0) > 0) return true;
    if(tick - it.detAt <= 96){
      return attackersNear.some(function(ob){
        if(!ob._sawEnemy && !(ob.lastIntel && tick - ob.lastIntel.tick <= 48 && ob.lastIntel.src == null)) return false;
        var tgt = ob.lastIntel || (gS && gS.ctEntry) || S0;
        var tz = tgt.z != null ? tgt.z : visFloorAt(tgt.x, tgt.y, iz);
        return DM.hypot(tgt.x - it.x, tgt.y - it.y) < 950 && hasLOS(tgt.x, tgt.y, it.x, it.y, tz + VIS_EYE.stand, iz + VIS_EYE.stand);
      });
    }
    return false;
  }
  if(it.type === "smoke"){
    var activeNear = smokes.some(function(sm){
      return DM.hypot(sm.x - it.x, sm.y - it.y) <= 72 && (sm.z == null || iz == null || navSameFloorZ(sm.z, iz, 72));
    });
    if(!activeNear && (it.effectAt == null || tick - it.effectAt > 8)) return false;
    var entPts = (gS && gS.tEntry ? [gS.tEntry] : []).concat(entryPts(tt.site) || []).concat(attackersNear.slice(0, 3)).filter(Boolean);
    var kvT = typeof kvLast === "function" ? kvLast("T") : {};
    var defPts = typeof siteDefPositions === "function" ? siteDefPositions(tt.site, {withLos: true}) : [];
    var checkPts = defPts.slice();
    for(var eid in kvT){
      var lq = kvT[eid];
      if(lq && tick - lq.tick <= 10*TICK_HZ && (!S0 || DM.hypot(lq.x - S0.x, lq.y - S0.y) < 1100)) checkPts.push(lq);
    }
    return checkPts.some(function(q){
      if(!q || DM.hypot(q.x - it.x, q.y - it.y) > 1200) return false;
      var qz = q.z != null ? q.z : visFloorAt(q.x, q.y, iz);
      var qEnts = (q.losEntries && q.losEntries.length) ? q.losEntries : entPts;
      return qEnts.some(function(ep){
        var ez = ep.z != null ? ep.z : visFloorAt(ep.x, ep.y, iz);
        if(segPtDist(it.x, it.y, q.x, q.y, ep.x, ep.y) > NADE.smoke.radius + 16) return false;
        if(iz != null && !navSameFloorZ(iz, (qz + ez) * 0.5, 110)) return false;
        if(typeof hasLOS === "function" && !hasLOS(q.x, q.y, ep.x, ep.y, qz, ez)) return false;
        return typeof smokeBlocks === "function" ? smokeBlocks(q.x, q.y, ep.x, ep.y, qz + VIS_EYE.stand, ez + VIS_EYE.stand) : true;
      });
    });
  }
  if(isFireNade(it.type)){
    if((it.fireDmg || 0) > 0) return true;
    var rFire = fireRangePx(it.type) + 60;
    var kvF = typeof kvLast === "function" ? kvLast("T") : {};
    for(var fid in kvF){
      var fq = kvF[fid];
      if(!fq || tick - fq.tick > 4 * TICK_HZ) continue;
      var fz = fq.z != null ? fq.z : visFloorAt(fq.x, fq.y, iz);
      if(DM.hypot(fq.x - it.x, fq.y - it.y) <= rFire && (iz == null || navSameFloorZ(iz, fz, 72))) return true;
    }
    return false;
  }
  if(it.type === "he"){
    return (it.heDmg || 0) > 0 || !!it.clearedSmoke;
  }
  return false;
}
// каждый тик (из tBrain): задания → записи; пропавшее задание без броска — провал (с причиной); провал критичной до выхода — переназначение
function exuTick(tt){
  if(!tt || !tt.site || roundState !== "live") return;
  // (D4 §6.3) При переколле / смене сайта очищаем устаревшие комбо-задания и отложенные ожидания
  var gateNow = exuGate(tt);
  bots.forEach(function(b){
    if(b.team !== "T" || !b.alive) return;
    if(b.nadeTask && b.nadeTask.comboId && b.nadeTask.site && b.nadeTask.site !== tt.site){
      nadeTaskEnd(b, "переколл — отмена комбо", 1, true);
    }
    if(tt.phase === "execute" && gateNow.go && b.nadeTask && b.nadeTask.notBefore && b.nadeTask.notBefore > tick + 2*TICK_HZ){
      b.nadeTask.notBefore = tick + 2*TICK_HZ;
    }
  });
  var E = exuCur(), seen = exuScan(tt), secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  Object.keys(E.items).forEach(function(k){
    var it = E.items[k];
    if(it.site !== tt.site && !it.voided) exuMarkVoid(it, "перекол");
    if(it.voided){
      if(it.state === "forming" && tick >= it.useAt){
        if(it.thrownAt != null){ it.state = "ready"; it.effectAt = tick; it.effectUntil = tick + NADE.smoke.life - SMOKE_GROW; }
        else exuFail(it, "нет события броска");
      }
      return;
    }
    if(it.state === "assigned" && !seen[it.id]){
      if(it.type === "smoke" && smokeCovered(it.x, it.y, "T", it.ez != null ? it.ez : it.z, true)){
        it.state = "cancelled"; exuSlotStage(it, "cancelled_covered"); exuEv("covered", it); return;
      }
      var o = bots.filter(function(q){ return q.id === it.owner; })[0];
      exuFail(it, !o || !o.alive ? "исполнитель погиб" : !o.nades || o.nades[it.type] <= 0 ? "нет гранаты" : it.goneWhy || "задание снято");
    }
    if(it.state === "forming" && tick >= it.useAt){
      if(it.thrownAt != null){
        it.state = "ready"; it.effectAt = tick; it.effectUntil = tick + NADE.smoke.life - SMOKE_GROW;
        exuSlotStage(it, "effect_active"); exuEv("ready", it);
      } else {
        exuFail(it, "нет события броска");
      }
    }
    if(it.stage === "effect_active" && (it.effectUntil == null || tick <= it.effectUntil)){
      if(exuImpactUsed(it, tt)){ exuSlotStage(it, "effect_used"); it.usedAt = tick; exuEv("used", it); }
    }
    if(it.state === "failed" && !it.done){
      var allowRe = roundState === "live" && (it.type === "smoke" || !!it.comboId) && bomb.state !== "planted" && secLeft > EXU_LATE && it.re < 1 &&
        (tt.phase === "setup" || (tt.phase === "execute" && tt.execStart != null && tick - tt.execStart <= 5 * TICK_HZ));
      if(allowRe && exuReassign(it, tt)) return;
      it.done = true;
      exuEv("drop", it, {why: !allowRe ? (it.re >= 1 ? "уже переназначали" : secLeft <= EXU_LATE ? "поздно" : "выход уже идёт") : "некому: "+exuNoBackupWhy(it)});
      if(it.crit && bomb.state !== "planted"){
        var adaptOk = typeof decisionGateTry !== "function" || decisionGateTry("T", "execAdapt:" + it.id, { commitmentTicks: 48, gain: 3, switchingCost: 1, reason: "срыв критичной " + it.type }).ok;
        if(adaptOk){
          if(tt.phase === "setup") voiceLog("T", "exudrop"+it.id, voiceSpeaker("T", it.botId), (it.type === "flash" ? "флешки" : "смока")+" «"+String(it.why).replace(/^лайнап /, "")+"» не будет — кину запасную флешку");
          var car = bomb && bomb.state === "carried" ? bomb.carrier : null;
          var gS = GEO[tt.site], sPt = SITES[tt.site];
          var flTgt = gS && sPt ? {x: gS.tEntry.x + (sPt.x - gS.tEntry.x)*0.4, y: gS.tEntry.y + (sPt.y - gS.tEntry.y)*0.4} : {x: it.x, y: it.y};
          var compCands = bots.filter(function(ob){
            if(ob.team !== "T") return false;
            return ob.alive && !ob.nadeTask && !ob.planting && !ob._sawEnemy && ob.tRole !== "lurker" && ob !== car && ob.nades && ob.nades.flash > 0;
          }).sort(function(a, c){
            var pa = a.tRole === "support" || a.tRole === "igl" ? 0 : 1;
            var pc = c.tRole === "support" || c.tRole === "igl" ? 0 : 1;
            return (pa - pc) || (DM.hypot(a.x - flTgt.x, a.y - flTgt.y) - DM.hypot(c.x - flTgt.x, c.y - flTgt.y));
          });
          for(var ci = 0; ci < compCands.length; ci++){
            if(intentProposeNade(compCands[ci], "flash", flTgt, "компенсация смока — флеш на выход", {
              now: true, npm: "exec", site: tt.site, planEpoch: tt.planEpoch, skipSelfWhy: true, source: "reassign", goal: "flash_exit"
            }).ok) break;
          }
        }
      }
    }
  });
  exuSyncPlanSlots(tt, E.items);
  exuBuildHudSnapshot(tt, gateNow);
}
function exuBuildHudSnapshot(tt, gateCached){
  if(!tt || !tt.tac) return null;
  var ep = tt._execPlan, ci = tt.comboIntent;
  var E = exuReadOnly();
  var itemsMap = (E && E.items) ? E.items : {};
  var gateNow = gateCached || { go: true, eta: 0, why: null };
  var estTick = null, estState = "unconfirmed", estWhy = null;
  if(roundState === "ending" || roundState === "matchover"){
    estState = "ended";
  } else if((bomb && bomb.state === "planted") || tt.phase === "postplant"){
    estState = "postplant";
  } else if(tt.phase === "execute"){
    if(!gateNow.go && gateNow.eta && gateNow.eta > tick){
      estState = "delayed"; estTick = gateNow.eta; estWhy = gateNow.why || "ждём гранаты выхода";
    } else {
      estState = "executing";
    }
  } else if(tt.phase === "setup"){
    var baseT = (tt.execTick != null && tt.execTick >= roundStartTick) ? tt.execTick : null;
    if(tt._pendingExec){
      estTick = Math.max(baseT || 0, tt._pendingExec.until || 0, (gateNow && gateNow.eta) || 0) || null;
      estState = estTick ? "delayed" : "unconfirmed";
      estWhy = (gateNow && gateNow.why) || "ожидание гранат";
    } else if(baseT != null){
      estTick = baseT;
      if(tt.regroup){ estWhy = "перегруппировка"; }
      else if(tt.defUntil && tick < tt.defUntil){ estWhy = "дефолт"; }
      else if(tt._rpFast){ estWhy = "ускорение"; }
      else if(tt._upSlow){ estWhy = "без спешки"; }
      if(!gateNow.go && gateNow.eta && gateNow.eta > estTick){
        estTick = gateNow.eta; estState = "delayed"; estWhy = gateNow.why || estWhy;
      } else {
        estState = "countdown";
      }
    }
  }
  var botsById = {};
  bots.forEach(function(o){ if(o.team === "T") botsById[o.id] = o; });
  var allExuIds = Object.keys(itemsMap), usedExu = {}, hudSlots = [];
  var detailForItem = function(it, st){
    var parts = [];
    if(it.re > 0 && it.prevOwner){
      var pn = typeof nick === "function" ? nick(it.prevOwner) : it.prevOwner;
      parts.push("от " + pn);
    }
    if(it.altCount > 0) parts.push("альт. лайнап");
    if(st === "cancelled") parts.push(String(it.cancelWhy || it.voidWhy || "отменена").replace(/"{2,}/g, '"'));
    else if(st === "failed") parts.push(String(it.failWhy || it.goneWhy || "срыв").replace(/"{2,}/g, '"'));
    else if(st === "delayed"){
      var obD = botsById[it.owner];
      var tkD = obD && obD.nadeTask;
      if(tkD && tkD._pkWaitT0 != null) parts.push("ждёт энтри");
      else parts.push("ждёт тайминг");
    }
    return parts.length ? parts.join(" · ") : null;
  };
  var mapExuStatus = function(it){
    if(it.state === "ready" || it.state === "forming") return "effect";
    if(it.state === "flying") return "thrown";
    if(it.state === "failed") return "failed";
    if(it.state === "cancelled" || it.state === "void") return "cancelled";
    var ob = botsById[it.owner];
    var tk = ob && ob.nadeTask;
    var isCur = !!(tk && ((tk.exu != null && tk.exu === it.id) || (it.luId && tk.luId === it.luId)));
    if(it.stage === "ready_to_throw"){
      if(isCur && ((tk.notBefore && tick < tk.notBefore) || tk._pkWaitT0 != null)) return "delayed";
      return "ready";
    }
    if(isCur) return ob.atPost ? "ready" : "prep";
    return "assigned";
  };
  var pushFromIt = function(it, uidOverride, fallbackDest){
    usedExu[it.id] = 1;
    var tp = (it.type === "molly" || it.type === "inc") ? "molly" : it.type;
    var st = mapExuStatus(it);
    var dest = fallbackDest || String(it.why || "").replace(/^.*→\s*/, "").replace(/^лайнап\s+/, "").replace(/^"+|"+$/g, "").trim() || tp;
    var det = detailForItem(it, st);
    hudSlots.push({
      uid: uidOverride || ("exu:" + it.id),
      origin: "active",
      type: tp,
      dest: dest,
      owner: it.owner || null,
      prevOwner: it.prevOwner || null,
      status: st,
      detail: det,
      from: it.from ? {x: it.from.x, y: it.from.y, z: it.from.z} : null,
      to: it.x != null ? {x: it.x, y: it.y, z: it.ez} : null,
      exuId: it.id,
      lid: it.luId || null
    });
  };
  if(ep && Array.isArray(ep.slots) && ep.slots.length){
    ep.slots.forEach(function(sl, si){
      if(!sl) return;
      var matchIt = (sl.exuId != null && itemsMap[sl.exuId] && !usedExu[sl.exuId]) ? itemsMap[sl.exuId] : null;
      if(!matchIt){
        for(var ii = 0; ii < allExuIds.length; ii++){
          var cIt = itemsMap[allExuIds[ii]];
          if(!cIt || cIt.voided || usedExu[cIt.id] || cIt.site !== tt.site) continue;
          if(sl.lid && cIt.luId === sl.lid && cIt.type === sl.type){ matchIt = cIt; break; }
        }
      }
      if(matchIt){
        pushFromIt(matchIt, sl.uid || ("e:" + si + ":" + (sl.lid || sl.type)), sl.dest);
      } else {
        var tpS = (sl.type === "molly" || sl.type === "inc") ? "molly" : sl.type;
        hudSlots.push({
          uid: sl.uid || ("e:" + si + ":" + (sl.lid || tpS)),
          origin: (sl.status === "thrown" || sl.status === "effect" || sl.status === "ready" || sl.status === "prep") ? "active" : "planned",
          type: tpS, dest: sl.dest || tpS, owner: sl.owner || null, prevOwner: null,
          status: sl.status || "assigned", detail: sl.altReplaced ? "альт. лайнап" : null,
          from: sl.from || null, to: sl.to || null, exuId: sl.exuId || null, lid: sl.lid || null
        });
      }
    });
  }
  for(var ri = 0; ri < allExuIds.length; ri++){
    var remIt = itemsMap[allExuIds[ri]];
    if(!remIt || remIt.voided || usedExu[remIt.id] || remIt.site !== tt.site) continue;
    pushFromIt(remIt, "exu:" + remIt.id, null);
  }
  var voidedCnt = 0;
  for(var vi = 0; vi < allExuIds.length; vi++){
    var vIt = itemsMap[allExuIds[vi]];
    if(vIt && vIt.voided) voidedCnt++;
  }
  if(!hudSlots.length && ci && Array.isArray(ci.slots) && ci.slots.length){
    ci.slots.forEach(function(cs, csi){
      if(!cs) return;
      var tpC = (cs.type === "molly" || cs.type === "inc") ? "molly" : cs.type;
      hudSlots.push({
        uid: cs.uid || ("i:" + csi + ":" + (cs.naiId || cs.lid || tpC)),
        origin: "planned",
        type: tpC, dest: cs.dest || tpC, owner: cs.plannedOwner || cs.owner || null, prevOwner: null,
        status: "planned", detail: null,
        from: cs.from || null, to: cs.to || null, exuId: null, lid: cs.naiId || cs.lid || null
      });
    });
  }
  return tt._execHud = {
    match: matchNum, round: roundNum, site: tt.site, phase: tt.phase,
    planEpoch: tt.planEpoch || 1,
    tacId: tt.tac.id,
    comboId: (ep && ep.comboId) || (ci && ci.comboId) || null,
    comboTitle: (ep && ep.label) || (ci && ci.label) || "Без комбинации гранат",
    variant: (ep && ep.variant) || (ci && ci.variant) || "full",
    catalogSlots: (ep && ep.catalogSlots) || (ci && ci.catalogSlots) || hudSlots.length,
    targetSlots: (ep && ep.targetSlots) || hudSlots.length,
    requiredSlots: (ep && ep.requiredSlots != null) ? ep.requiredSlots : ((ci && ci.requiredSlots != null) ? ci.requiredSlots : hudSlots.length),
    optionalSlots: (ep && ep.optionalSlots != null) ? ep.optionalSlots : ((ci && ci.optionalSlots != null) ? ci.optionalSlots : 0),
    voidedCount: voidedCnt,
    estExecTick: estTick,
    estExecState: estState,
    estExecWhy: estWhy,
    execStartTick: tt.execStart != null ? tt.execStart : null,
    slots: hudSlots
  };
}
// можно ли выходить: критичные смоки этого сайта — готовы, или не будут (провал без замены). Ждём, пока критичная граната назначена
// (исполнитель идёт), летит или раскрывается. Ответ {go, why, eta: когда будет готов последний из летящих / раскрывающихся}
function exuGate(tt){
  var E = exuCur(), wait = null, eta = 0;
  var mode = (tt._execPlan && tt._execPlan.mode) || (tt.tac && tt.tac.style) || "exec";
  var hasIntentNades = !!(tt && tt.comboIntent && tt.comboIntent.comboId && Array.isArray(tt.comboIntent.slots) && tt.comboIntent.slots.some(function(cs){ return cs && cs.trigger !== "insta"; }));
  var hasComboSmokeIntent = !!(tt && tt.comboIntent && tt.comboIntent.comboId && Array.isArray(tt.comboIntent.slots) && tt.comboIntent.slots.some(function(cs){ return cs && cs.type === "smoke" && cs.trigger !== "insta"; }));
  var liveTeamSmoke = bots.some(function(b){ return b.team === "T" && b.alive && b.tRole !== "lurker" && b.nades && b.nades.smoke > 0; });
  var notRush = !tt || !tt.tac || tt.tac.style !== "rush";
  var inSetupWait = !!(tt && tt.phase === "setup" && (tt.execTick == null || tick - tt.execTick < 4 * TICK_HZ));
  var hasAnyExuSmoke = Object.keys(E.items).some(function(k){
    var itS = E.items[k];
    return itS && !itS.voided && itS.site === tt.site && itS.type === "smoke" && itS.state !== "failed" && itS.state !== "cancelled";
  });
  if(hasIntentNades && (!tt._execPlan || !tt._execPlan.slots || !tt._execPlan.slots.length)){
    var exAgeWait = tt.execStart != null ? (tick - tt.execStart) : 0;
    if(notRush && (inSetupWait || ((tt.phase === "execute" || (typeof preExecNow === "function" && preExecNow(tt))) && exAgeWait < Math.round(2.5 * TICK_HZ)))){
      return {go: false, why: "готовим раскидку перед выходом", eta: tick + TICK_HZ};
    }
  }
  if(hasComboSmokeIntent && liveTeamSmoke && !hasAnyExuSmoke){
    var exAgeSm = tt.execStart != null ? (tick - tt.execStart) : 0;
    if(notRush && (inSetupWait || ((tt.phase === "execute" || (typeof preExecNow === "function" && preExecNow(tt))) && exAgeSm < Math.round(2.5 * TICK_HZ)))){
      return {go: false, why: "готовим смоки комбо", eta: tick + 2 * TICK_HZ};
    }
  }
  var minSmokeRem = Infinity, activeSmokeCount = 0;
  Object.keys(E.items).forEach(function(k){
    var it = E.items[k]; if(!it || it.voided || !it.crit || it.site !== tt.site) return;
    if(it.type === "smoke" && (it.state === "ready" || it.stage === "effect_active" || it.stage === "effect_used" || it.done) && it.useAt != null){
      var expTick = it.useAt + (NADE && NADE.smoke ? NADE.smoke.life : 18*TICK_HZ) - SMOKE_GROW;
      if(expTick > tick){ activeSmokeCount++; minSmokeRem = Math.min(minSmokeRem, expTick - tick); }
    }
  });
  if(activeSmokeCount >= 1 && minSmokeRem <= 11 * TICK_HZ){
    return {go: true, why: "смоки уже раскрылись — выходим до рассеивания", eta: 0};
  }
  Object.keys(E.items).forEach(function(k){
    var it = E.items[k]; if(!it || it.voided || !it.crit || it.site !== tt.site) return;
    if(it.type === "flash"){
      if(mode === "pop" || it.peekFor){
        var exAgeG = tt.execStart != null ? (tick - tt.execStart) : 0;
        if(it.state === "assigned" && (it.stage === "ready_to_throw" || exAgeG < 5*TICK_HZ)){
          wait = wait || "поп-флешка «"+it.why+"» — "+it.owner+" готовит бросок";
          eta = Math.max(eta, tick + Math.round((NADE_P.FUSE.flash || 1.6) * TICK_HZ));
        }
        else if(it.state === "flying" && it.eta != null && it.eta - tick > 18){
          wait = wait || "поп-флешка «"+it.why+"» летит";
          eta = Math.max(eta, Math.max(tick, it.eta - 18));
        }
        else if(it.state === "failed" && !it.done && mode === "pop"){ wait = wait || "поп-флешка «"+it.why+"» не вышла"; }
      }
      return;
    }
    if(it.state === "assigned"){ wait = wait || "смок «"+it.why+"» — "+it.owner+" идёт на точку"; eta = Math.max(eta, tick + 2*TICK_HZ); }
    else if(it.state === "flying"){ wait = wait || "смок «"+it.why+"» летит"; eta = Math.max(eta, (it.eta || tick) + SMOKE_GROW); }
    else if(it.state === "forming"){ wait = wait || "смок «"+it.why+"» раскрывается"; eta = Math.max(eta, it.useAt); }
    else if(it.state === "failed" && !it.done){ wait = wait || "смок «"+it.why+"» не вышел — ищем замену"; }
  });
  return {go: !wait, why: wait, eta: eta};
}
// (v510) быстрый выход (сняли CT на сайте, их ≤ 2, там соло) — не ждёт смоков, которые ещё не брошены, но брошенный критичный смок
// (летит / раскрывается) дожидается: ответ — тик, когда раскроется последний (0 — ждать нечего)
function exuHoldEta(tt){
  var E = exuCur(), eta = 0;
  Object.keys(E.items).forEach(function(k){ var it = E.items[k]; if(!it || it.voided || !it.crit || it.site !== tt.site) return;
    if(it.type === "flash"){
      if(it.state === "flying" && it.eta != null && it.eta - tick > 14) eta = Math.max(eta, it.eta - 14);
      return;
    }
    if(it.state === "flying") eta = Math.max(eta, (it.eta || tick) + SMOKE_GROW);
    else if(it.state === "forming") eta = Math.max(eta, it.useAt); });
  return eta > tick ? eta : 0;
}
// (00_PLAN п.8, ответ владельца 5, 05.11: «мидер ждёт смок, перекрывающий опасную линию на его пути — Mirage Window; смоки синхронно»)
// До выхода (сетап / дефолт) T не выходит на линию, которую закроет свой смок, ещё не вставший: смок назначен (тиммейт идёт кидать —
// войс), летит или раскрывается, а с обычного места CT (KNOW_POSITIONS) на точку бойца есть вид, и линия проходит через место смока
// (≤ радиуса дыма). Ждёт там, где стоит, если оттуда этого места CT не видно (уже на виду — ждать незачем). Ждать перестаёт, когда смок
// встал или его не будет (задание снято, кидающий погиб) — по тем же признакам, что знает команда. Своя граната, контакт, носитель — не ждут
var SLW_R = 1100;   // ед.: места CT дальше — не в счёт (тот же радиус, что проверка мест «пусто», posClearTick 150)
function smokeLinePending(team){
  var L = [];
  bots.forEach(function(o){ if(o.team !== team || !o.alive) return;
    [o.nadeTask].concat(o.nadeQueue || []).forEach(function(t){ if(t && t.type === "smoke" && t.x != null) L.push({x:t.x, y:t.y, owner:o.id, st:"assigned"}); }); });
  nadesInAir.forEach(function(n){ if(n.team === team && n.type === "smoke") L.push({x:n.aimX != null ? n.aimX : n.x, y:n.aimY != null ? n.aimY : n.y, owner:n.thrower ? n.thrower.id : null, st:"flying"}); });
  smokes.forEach(function(s){ if(s.team === team && smokeRadiusNow(s) < NADE.smoke.radius) L.push({x:s.x, y:s.y, owner:null, st:"forming"}); });
  return L;
}
function smokeLineWait(b, P, S){
  if(!S.length) return null;
  var R = NADE.smoke.radius, Q = enemyPositions(b.team);
  var checkPts = [{x: P.x, y: P.y, z: P.z}];
  if(b.path && b.path.length){
    var accSl = 0, pxSl = b.baseX, pySl = b.baseY;
    for(var si = b.pathIdx || 0; si < b.path.length && accSl < 260; si++){
      var qp = b.path[si];
      accSl += DM.hypot(qp[0] - pxSl, qp[1] - pySl);
      pxSl = qp[0]; pySl = qp[1];
      if(accSl >= 40) checkPts.push({x: qp[0], y: qp[1], z: qp[2]});
    }
  }
  for(var ci = 0; ci < checkPts.length; ci++){
    var cp = checkPts[ci];
    for(var i = 0; i < Q.length; i++){ var q = Q[i];
      if(DM.hypot(q.x-cp.x, q.y-cp.y) > SLW_R) continue;
      var s = S.filter(function(s){ return s.owner !== b.id && segPtDist(s.x, s.y, q.x, q.y, cp.x, cp.y) <= R; })[0]; if(!s) continue;
      var qz = q.z != null ? q.z : visFloorAt(q.x, q.y, b.z), pz = cp.z != null ? cp.z : visFloorAt(cp.x, cp.y, qz);
      if(!hasLOS(q.x, q.y, cp.x, cp.y, qz, pz) || hasLOS(q.x, q.y, b.x, b.y, qz, b.z)) continue;
      return {s:s, q:q};
    }
  }
  return null;
}
function smokeLineTick(){
  var tt = teamTac.T; if(!tt || tt.phase === "execute" || tt.phase === "postplant" || bomb.state === "planted") return;
  var S = null;
  bots.forEach(function(b){
    var W = b._slw && b._slw.round === roundNum ? b._slw : null, on = !!(W && W.on);
    var stop = function(){ if(on && b.post && b.post.tag === "smokeLine") intentReleaseTask(b); b._slw = {round:roundNum, t:tick, on:false, offUntil: tick + 48}; };
    if(b.team !== "T" || !b.alive) return;
    // (v562) граната с места (нет точки броска или она рядом, ≤ LU_NEAR) ожидание не снимает — бросок и так с этого места; снимает — если за
    // броском надо идти (было: любой бросок «под пробу» на миг снимал ожидание, бот шёл на точку подготовки и тут же возвращался)
    var ntGo = b.nadeTask && b.nadeTask.from && DM.hypot(b.nadeTask.from.x-b.baseX, b.nadeTask.from.y-b.baseY) > LU_NEAR;
    if(ntGo || b._sawEnemy || (bomb.carrier === b && b.planting)){ if(on) stop(); return; }
    if(b.nadeTask){ if(on) postKeep(b); return; }
    if(!on && W && W.offUntil && tick < W.offUntil) return;
    if(W && tick - W.t < 16){ if(on) postKeep(b); return; }   // пересмотр раз в 0,25 с (BELIEF_STEP)
    var P = on ? W.dest : b.post; if(!P){ if(on) stop(); return; }   // ждущий — проверяется точка, куда шёл
    if(on && b.post && b.post.tag !== "smokeLine"){ b._slw = {round:roundNum, t:tick, on:false}; return; }   // пост перебила задача важнее
    if(S === null) S = smokeLinePending("T");
    // (v562, прогон 208: «ждёт смок ↔ маршрут» на Mirage 17 → 83 за 8 матчей — ждущий терял свой смок, когда тот ложился (точка прицела → место падения), и на миг шёл дальше; и каждые 0,25 с заново решал, видит ли его путь место CT,
    // а оценка мест CT колеблется) начал ждать конкретный смок — ждёт, пока этот смок не встанет или его не будет (нет в списке назначенных /
    // летящих / раскрывающихся), а не пересчитывает причину
    var w = on && W.s ? (S.some(function(q){ return DM.hypot(q.x-W.s.x, q.y-W.s.y) < NADE.smoke.radius; }) ? {s:W.s, q:W.q} : null) : smokeLineWait(b, P, S);
    if(!w){ if(on) logEvent(b.id+": смок встал / его не будет — идёт дальше"); stop(); return; }
    if(!on){
      if(!intentProposeTask(b, {x:b.x, y:b.y}, {x:w.q.x, y:w.q.y}, true, "smokeLine", { rejectAction: { kind: "slwReject" } }).ok){ b._slw = {round:roundNum, t:tick, on:false}; return; }   // держит задача важнее
      logEvent(b.id+": ждёт смок у "+calloutName(w.s.x, w.s.y).replace(/^на /, "")+" — не выходит на линию с "+calloutName(w.q.x, w.q.y).replace(/^на /, "")); }
    else postKeep(b);
    b._slw = {round:roundNum, t:tick, on:true, dest:on ? W.dest : {x:P.x, y:P.y}, s:{x:w.s.x, y:w.s.y}, q:{x:w.q.x, y:w.q.y}};
  });
}
// (00_PLAN, владелец 05.11: «тушат смоком, когда готовится выход: в коридоре — банан на Inferno, Ramp на Mirage — кинули молотов; T не бегут
// через разгоревшийся молотов и не отдают позицию — тушат лишним смоком») готовится выход (сетап / выход до планта) и путь кого-то из T
// проходит через огонь соперника — смок на этот огонь кидает ближайший T с лишним смоком (не отложенным на выход планом гранат — npCanUse),
// один на огонь. Огонь гаснет по физике (damage). У про — 3,6 % смоков на огне соперника (tools/nades/smoke_on_fire_pro.py), у ботов было 0
function fireSmokeTick(){
  var tt = teamTac.T; if(!tt || !fires.length || bomb.state === "planted" || (tt.phase !== "setup" && tt.phase !== "execute")) return;
  if(tick % 16) return;   // раз в 0,25 с (BELIEF_STEP)
  var ts = bots.filter(function(b){ return b.team === "T" && b.alive; });
  fires.forEach(function(f){
    if(f.team === "T" || f._smk) return;
    var onPath = ts.some(function(b){ var P = b.path || [], px = b.baseX, py = b.baseY;
      for(var i = b.pathIdx || 0; i < P.length; i++){ var q = P[i]; if(fireTouches(f, q[0], q[1], q[2]) || fireOnSegF(f, px, py, q[0], q[1], b.z)) return true; px = q[0]; py = q[1]; }
      return false; });
    if(!onPath) return;
    // (владелец 05.11: «если не критично подождать — можно не тушить») на выходе ждать нельзя — тушат; на сетапе — только если огонь прогорит
    // позже, чем назначен выход (tt.execTick); погаснет раньше — ждут, смок не тратят
    if(tt.phase === "setup" && !(tt.execTick && f.until > tt.execTick)) return;
    var c = ts.filter(function(b){ return b.nades && b.nades.smoke > 0 && !b.nadeTask && !b._sawEnemy && !b.planting && DM.hypot(b.x-f.x, b.y-f.y) <= NADE_THROW_RANGE &&
      npCanUse(b, "smoke", npMomentNow(b), null); }).sort(function(a, d){ return DM.hypot(a.x-f.x, a.y-f.y) - DM.hypot(d.x-f.x, d.y-f.y); })[0];
    if(!c || !intentProposeNade(c, "smoke", {x:f.x, y:f.y}, "потушить молотов на пути выхода", {now:true}).ok) return;
    f._smk = tick;
    voiceLog("T", "fsmk"+c.id+tick, c.id, "тушу молотов "+calloutName(f.x, f.y).replace(/^на /, "")+" — проходим");
  });
}
function fireOnSegF(f, x1, y1, x2, y2, z){ var n = Math.max(1, Math.ceil(DM.hypot(x2-x1, y2-y1)/8));
  for(var i = 1; i <= n; i++) if(fireTouches(f, x1 + (x2-x1)*i/n, y1 + (y2-y1)*i/n, z)) return true; return false; }
