// [хозяева: nadeBrains, nadeCancelDo, nadeSetNadeQueue, nadeTaskEnd, nadeUseTick]
var FLASH_EXIT_MAX = 413;   // px: 90 % флешек «под свой выход» у про (pro_nades.csv, purpose flash_exit)
function nadeUsePick(b, pts, R){
  var I = nadeLaneIdx(), L = I.L, best = null, bd = Infinity;
  pts.forEach(function(p){
    nadeLaneFroms(p.x, p.y).forEach(function(q){ var dF = DM.hypot(q.x-b.x, q.y-b.y); if(dF <= NADE_LANE_FROM && dF < bd){ bd = dF; best = {x:p.x, y:p.y}; } });
    if(!best && DM.hypot(p.x-b.x, p.y-b.y) <= NADE_THROW_RANGE && !crossesWall(b.x, b.y, p.x, p.y)) best = {x:p.x, y:p.y}; });
  return best;
}
function nadeUseTick(b){
  if(!b.alive || !b.nades || b.nadeTask || b.planting || b.defusing || !nadeReady(b) || roundState !== "live") return;
  if(tick - (b._nadeUseT || -1e9) < NADE_USE_GAP || teamSaving(b.team)) return;
  // (v519, пак 09.11 п.14; А-30: «некоторые боты во время стрельбы кидают гранаты, вместо того чтобы стреляться») видит врага / на линии перестрелки —
  // своя граната не берётся: пока летит рука с гранатой, он не стреляет (shoot). Срочные гранаты боя (флешка под выход, смок на врага у бомбы) —
  // в своих местах (contact), не здесь
  if(b._sawEnemy || (b._fc && b._fc.ph === "line")) return;
  var fireT = fireNadeOwned(b);
  var have = function(t){ return t === "molly" ? !!fireT : b.nades[t] > 0; };
  if(!have("smoke") && !have("flash") && !have("he") && !fireT) return;
  var foe = b.team === "T" ? "CT" : "T", BL = kvLast(b.team), known = [];
  for(var e in BL){ var q = BL[e]; if(q && tick - q.tick <= 4*TICK_HZ && bots.some(function(o){ return o.id === e && o.alive; })) known.push({x:q.x, y:q.y}); }
  var mateNear = function(p){ return bots.some(function(o){ return o !== b && o.alive && o.team === b.team && DM.hypot(o.x-p.x, o.y-p.y) < 160; }); };
  var tt = teamTac.T, why = null, plan = null;
  var tag = b.post ? String(b.post.tag) : "", toPost = b.post ? DM.hypot(b.post.x-b.x, b.post.y-b.y) : 0;
  // (v375, отметка владельца: «граната врезалась в стену и взорвалась перед своими» — на раше в начале раунда T флешили точки
  // маршрута у своего спавна) в бой — только туда, где враг может быть: выход на контакт/размен/ретейк/зачистка или выход T к
  // самому сайту (≤ 600 от него); точки маршрута — не бой; и рядом с точкой нет своих (mateNear)
  var siteT = tt && SITES[tt.site];
  var entering = b.post && toPost > 120 && toPost < 800 && !/^route/.test(tag) && (taskProp(tag, "nadeFight") ||
    (b.team === "T" && tt && tt.phase === "execute" && b.tRole !== "lurker" && siteT && DM.hypot(b.post.x-siteT.x, b.post.y-siteT.y) < 600));
  var canNp = (b.team !== "T" || (bomb && bomb.state === "planted") || typeof npCanUse !== "function")
    ? function(){ return true; }
    : function(tp){ return npCanUse(b, tp, npMomentNow(b), null); };
  if(entering){
    var area = {x:b.post.x, y:b.post.y}, ents = threatEntrances(b.team, area, 260).slice(0, 3).map(function(E){ return E.pt; });
    if(mateNear(area)) area = null;
    var spots = known.filter(function(k){ return DM.hypot(k.x-b.post.x, k.y-b.post.y) < 500; }).concat(ents).filter(function(p){ return !mateNear(p); });
    // какую — по долям про у этой стороны и типа раунда (MAP.pro.nadesBy), из тех, что есть и для которых есть цель
    // (было: всегда флешка первой — флешек стало 6,0 на команду в фулле против 4,0 у про, дыма — 2,9 против 4,1)
    var NBu = ((MAP.pro.nadesBy || {})[b.team] || {})[({pistol:"pistol", eco:"eco", force:"force", half:"force"})[(teamEco[b.team]||{}).roundType] || "full"] || {};
    var opts = [];
    if(have("flash") && canNp("flash") && (area || spots.length)) opts.push({t:"flash", pts:(area ? [area] : []).concat(spots), w:NBu.flash || 1});
    if(fireT && canNp(fireT) && spots.length) opts.push({t:fireT, pts:spots, w:NBu.molly || 1});
    if(have("he") && canNp("he") && spots.length) opts.push({t:"he", pts:spots, w:NBu.he || 0.5});
    var allowImprovSmoke = !(b.team === "T" && tt && tt.comboIntent && tt.comboIntent.comboId && !known.length);
    if(allowImprovSmoke && have("smoke") && canNp("smoke") && ents.length) opts.push({t:"smoke", pts:ents, w:NBu.smoke || 1});
    // (v554, владелец 11.11: «кидают рандомно — нет оценки полезности»; 300 ед. «инфа у цели» — проектное число) не жребий, а лучшая: доля про этого вида (как часто про кидают её в таком
    // раунде) × сколько свежей инфы о врагах у её целей (+1 — сама цель: вход, место выхода); пользу и время проверяет assignNade (nadeSelfWhyNot)
    opts.forEach(function(o){ o.sc = o.w*(1 + o.pts.filter(function(p){ return known.some(function(k){ return DM.hypot(k.x-p.x, k.y-p.y) < 300; }); }).length); });
    opts.forEach(function(o){ if(!plan || o.sc > plan.sc) plan = o; });
    why = "иду в бой — "+calloutName(b.post.x, b.post.y).replace(/^на /, "");
  } else if(bomb.state === "planted" && b.team === "T"){
    var BKnu = bombKnownFor(b);
    if(BKnu && (tDefuseKnow([b]).on || known.some(function(k){ return DM.hypot(k.x-BKnu.x, k.y-BKnu.y) < 700; }))){
      if(fireT) plan = {t:fireT, pts:[{x:BKnu.x, y:BKnu.y, z:BKnu.z}]}; else if(have("he")) plan = {t:"he", pts:[{x:BKnu.x, y:BKnu.y, z:BKnu.z}]};
      why = "на бомбу — их слышно у неё";
    }
  } else if(known.length && (b.atPost || b.state === "hold")){
    var tgt = known.filter(function(k){ var d = DM.hypot(k.x-b.x, k.y-b.y); return d > 150 && d < 900 && !hasLOS(b.x, b.y, k.x, k.y, b.z) && !mateNear(k); });
    if(tgt.length){ var tp = fireT || (have("he") ? "he" : (have("flash") ? "flash" : null)); if(tp) plan = {t:tp, pts:tgt}; }
    why = "по инфе — туда, где они";
  }
  // (v519, пак 09.11 п.14; Р-8: «кинул флеш на Palace Exit — внутрь здания, не там, где был враг», Р-14: «в Андере под себя — это тоннель») флешка
  // «иду в бой» — туда, где хлопок будет видно с точки, куда бот выходит (3D-видимость с его этажа): иначе она никого не слепит и не помогает выходу
  if(plan && plan.t === "flash" && entering) plan.pts = plan.pts.filter(function(p){ return hasLOS(b.post.x, b.post.y, p.x, p.y, b.z, null); });
  if(!plan || !plan.pts.length) return;
  b._nadeUseT = tick;
  var pt = nadeUsePick(b, plan.pts); if(!pt) return;
  // (v469, п.18 владельца 29.10, отметка м1 р8 т47249: TN1R из House кинул флешку «иду в бой» на Vent — до своей точки B Short ещё далеко,
  // своих там нет, флешка никому не помогла) флешка под свой выход — пока сам рядом и выйдет следом: у про (2543 «flash_exit», демки Ancient,
  // data/pro/pro_nades.csv) от бросающего до места флешки 175 / 304 / 413 px (10 / 50 / 90 %); дальше — не кидает, подойдёт ближе
  if(plan.t === "flash" && entering && DM.hypot(pt.x-b.x, pt.y-b.y) > FLASH_EXIT_MAX){ b._nadeUseT = 0; return; }
  if(plan.t === "smoke" && smokeCovered(pt.x, pt.y, b.team)) return;
  if(!canNp(plan.t)) return;
  if(typeof nadeContactSafe === "function" && !nadeContactSafe(b, plan.t, pt, {now:true}).ok) return;
  if(!intentProposeNade(b, plan.t, pt, why, {
    now: true,
    goal: entering && plan.t === "flash" ? "flash_exit" : undefined,
    acceptAction: { logTxt: b.id + ": " + NADE[plan.t].name + " — " + why }
  }).ok) return;
}
function nadeBrains(){
  bots.forEach(function(b){ if((tick + b.id.charCodeAt(b.id.length-1)*7) % 32 === 0) nadeUseTick(b); });   // (v374) граната — часть действия
  var tt = teamTac.T; if(!tt) return;
  var g = GEO[tt.site], site = SITES[tt.site];
  var ts = bots.filter(function(b){ return b.team==="T" && b.alive; });
  var cts = bots.filter(function(b){ return b.team==="CT" && b.alive; });
  function byRole(list, r){ return list.filter(function(b){ return b.tRole===r; })[0]; }
  // (v294, Г-пункт, владелец 14.10: «кидают гранаты на рандом») «инстасмок мид» (план §7) убран: у про его нет (в 1654 лайнапах про
  // инста-смок T — Sniper Nest, Chamber Lane, Lamp Room), а у ботов он был 32 % смоков T и рвался рядом с врагом в 9 % случаев
  // (10) AWP CT в прошлых раундах стрелял с одной точки — смок на его линию,
  // когда кто-то из T проходит рядом (один раз за раунд, запас смоков на выход не трогаем)
  if(tt.phase === "setup" && !nadeFlags.antiAwp && tick - roundStartTick > 6*TICK_HZ){
    var egAw = (teamEco.T && teamEco.T.enemyGuess) || (typeof enemyEcoGuess === "function" ? enemyEcoGuess("T") : null);
    if((tt.comboIntent && tt.comboIntent.comboId) || (egAw && egAw.awpProb < 0.3)){
      nadeFlags.antiAwp = true;
    } else {
      var aw = rmemRecent(RMEM.awp, 3).filter(function(q){ return q.seenT; });   // (изоляция, M-B) только AWP, которого T видели
      if(aw.length){
        var A0 = aw[aw.length-1];
        var smA = ts.filter(function(b){ return b.tRole !== "lurker" && b.nades.smoke > 0 && !b.nadeTask && DM.hypot(b.x-A0.x, b.y-A0.y) < 1250 && DM.hypot(b.x-A0.x, b.y-A0.y) > 350; })
          .sort(function(a, c){ return DM.hypot(a.x-A0.x, a.y-A0.y) - DM.hypot(c.x-A0.x, c.y-A0.y); })[0];
        if(smA){
          var spAw = {x: A0.x + (smA.x-A0.x)*0.3, y: A0.y + (smA.y-A0.y)*0.3};
          if(!intentProposeNade(smA, "smoke", spAw, "смок на линию AWP", {
            now: true,
            range: 1300,
            acceptAction: {
              nadeFlags: { antiAwp: true },
              voice: { key: "antiawp", senderId: smA.id, txt: "их AWP в прошлых раундах бил " + calloutName(A0.x, A0.y) + " — смок на его линию" }
            }
          }).ok) { /* rejected */ }
        } else if(tick - roundStartTick > 25*TICK_HZ) nadeFlags.antiAwp = true;
      } else nadeFlags.antiAwp = true;
    }
  }
  // раздел 12: фейк — смок на вход CT и флешка на фейковый сайт, чтобы звучало
  // и выглядело как настоящий выход
  if(tt.fakeOn && !nadeFlags.fakeNades && tt.phase === "setup"){
    var gf = GEO[tt.tac.fake], fsite = SITES[tt.tac.fake];
    var fakers = ts.filter(function(b){ return b.tRole === "support" || b.tRole === "lurker"; });
    var fs1 = fakers.filter(function(b){ return b.nades.smoke > 0; })[0];
    // (этап B, М4) «гранаты фейка розданы» — когда хоть один заказ принят (или кидать некому); оба отказа — попытка на следующем тике
    var fkOk = false;
    if(fs1 && intentProposeNade(fs1, "smoke", gf.ctEntry, "фейк-смок", {bkey:"T.fake.smoke."+tt.tac.fake, acceptAction: { nadeFlags: { fakeNades: true } }}).ok) fkOk = true;
    var ff1 = fakers.filter(function(b){ return b !== fs1 && b.nades.flash > 0; })[0] || (fs1 && fs1.nades.flash > 0 ? fs1 : null);
    if(ff1 && intentProposeNade(ff1, "flash", {x:gf.tEntry.x + (fsite.x-gf.tEntry.x)*0.4, y:gf.tEntry.y + (fsite.y-gf.tEntry.y)*0.4}, "фейк-флешка", {bkey:"T.fake.flash."+tt.tac.fake, acceptAction: { nadeFlags: { fakeNades: true } }}).ok) fkOk = true;
    if(!fs1 && !ff1) nadeFlags.fakeNades = true;
  }
  // T: выход — два смока (вход CT, линия опорника), флешка ПОД ПИК энтри от
  // поддержки (синхронизация двух ботов: энтри ждёт хлопка), молотов на опорника
  var preEx = preExecNow(tt);
  if((tt.phase === "execute" || preEx) && (!tt.tac || tt.tac.style !== "rush") && !nadeFlags.tExecSm){
    var hasExecSm = ts.some(function(o){ return o.nadeTask && o.nadeTask.type === "smoke"; }) ||
      nadesInAir.some(function(n){ return n.team === "T" && n.type === "smoke"; }) ||
      smokes.some(function(s){ return s.team === "T" && DM.hypot(s.x - site.x, s.y - site.y) < 700; });
    if(hasExecSm){
      nadeFlags.tExecSm = true;
    } else {
      var exAge = (tt.phase === "execute" && tt.execStart != null) ? (tick - tt.execStart) : 0;
      var allowImprov = !npHasExecSmoke(tt.site) || (tt.phase === "execute" && exAge >= Math.round(1.5 * TICK_HZ));
      if(allowImprov){
        var carB = bomb.state === "carried" ? bomb.carrier : null;
        var smokers = ts.filter(function(b){ return !b.nadeTask && b.nades.smoke > 0 && b.tRole !== "lurker" && !(typeof tCarrierPlantUrgent === "function" && tCarrierPlantUrgent(b, tt.site, carB)); })
          .sort(function(a, c){
            var pA = (a === carB ? 2 : (a.tRole === "entry" ? 1 : 0));
            var pC = (c === carB ? 2 : (c.tRole === "entry" ? 1 : 0));
            return pA - pC;
          });
        var defCtr = siteDefCenter(tt.site);
        var cross = {x:(defCtr.x+g.ctEntry.x)/2, y:(defCtr.y+g.ctEntry.y)/2};
        var eo = {now:true, range:1300, exec:true, npm:"exec", site:tt.site, goal:"exec_isolate", source:"exec_improv", acceptAction: { nadeFlags: { tExecSm: true }, logTxt: preEx ? ("T: гранаты выхода на " + tt.site + " — заранее, до пика") : null }};
        var ok0 = !!(smokers[0] && intentProposeNade(smokers[0], "smoke", g.ctEntry, "вход CT", Object.assign({bkey:"T.exec.ctEntry."+tt.site}, eo)).ok);
        var ok1 = !!(smokers[1] && intentProposeNade(smokers[1], "smoke", cross, "кросс", Object.assign({bkey:"T.exec.cross."+tt.site}, eo)).ok);
        if(!smokers.length || exAge >= 5 * TICK_HZ) nadeFlags.tExecSm = true;
      }
    }
  }
  var hasComboFlash = !!(tt._execPlan && tt._execPlan.site === tt.site && Array.isArray(tt._execPlan.slots) &&
    tt._execPlan.slots.some(function(s){
      if(!s || s.type !== "flash" || s.status === "failed" || s.status === "cancelled") return false;
      if(s.status === "flying" || s.status === "detonated" || s.status === "used") return true;
      return ts.some(function(o){
        return (o.nadeTask && o.nadeTask.type === "flash" && o.nadeTask.comboId) ||
          (o.nadeQueue || []).some(function(q){ return q && q.type === "flash" && q.comboId; });
      });
    }));
  var entRushCk = byRole(ts, "entry");
  var rushExecReady = !(tt.tac && tt.tac.style === "rush") || (entRushCk && g && g.tEntry && DM.hypot(entRushCk.x - g.tEntry.x, entRushCk.y - g.tEntry.y) <= 550);
  if(tt.phase === "execute" && !nadeFlags.tExec && !hasComboFlash && rushExecReady){
    var ent = byRole(ts, "entry");
    var fx = g.tEntry.x + (site.x-g.tEntry.x)*0.35, fy = g.tEntry.y + (site.y-g.tEntry.y)*0.35;
    // (D4, E3) Выбор точки флешки выхода по модели ослепляемых: стремимся слепить открытые позиции защиты при низком риске для своих
    var flTarget = {x:fx, y:fy};
    var covFl = typeof sectorCoverageEval === "function" ? sectorCoverageEval(tt.site, "T") : null;
    if(covFl && covFl.open && covFl.open.length){
      var fCands = [flTarget];
      covFl.open.slice(0, 3).forEach(function(op){
        var mx = g.tEntry.x + (op.x - g.tEntry.x) * 0.45, my = g.tEntry.y + (op.y - g.tEntry.y) * 0.45;
        if(!insideSolidWall(mx, my) && hasVision(op.x, op.y, mx, my)) fCands.push({x:mx, y:my});
      });
      var flWho = ts.filter(function(b){ return b !== ent && !b.nadeTask && b.nades.flash > 0 && (b.tRole === "support" || b.tRole === "awp" || b.tRole === "igl"); })[0] || ent;
      if(flWho && typeof flashTeammateRisk === "function"){
        var bFc = fCands[0], bSc = -Infinity;
        fCands.forEach(function(fc){
          var rk = flashTeammateRisk(flWho, fc, 96);
          var blindCnt = covFl.open.filter(function(op){ return DM.hypot(op.x - fc.x, op.y - fc.y) < 950 && hasVision(op.x, op.y, fc.x, fc.y); }).length;
          var sc = blindCnt * 1.2 - rk.risk * 3.0 - (rk.severe ? 5 : 0);
          if(sc > bSc){ bSc = sc; bFc = fc; }
        });
        flTarget = bFc;
      }
    }
    var flashers = ts.filter(function(b){ return b !== ent && !b.nadeTask && !(bomb.state === "carried" && bomb.carrier === b) && b.nades.flash > 0; }).sort(function(a, c){
      var pA = (a.tRole === "support" || a.tRole === "awp") ? 0 : (a.tRole === "igl" ? 1 : 2);
      var pC = (c.tRole === "support" || c.tRole === "awp") ? 0 : (c.tRole === "igl" ? 1 : 2);
      return pA - pC;
    });
    var flOk = false;
    if(ent){
      for(var fi = 0; fi < flashers.length && !flOk; fi++){
        if(intentProposeNade(flashers[fi], "flash", flTarget, "под пик", {now:true, bkey:"T.exec.flash."+tt.site, npm:"exec", site:tt.site, peekFor:ent.id, goal:"flash_peek", acceptAction: { nadeFlags: { peekFlashPlanned: tick, tExec: true } }}).ok){
          flOk = true;
        }
      }
      if(!flOk && !ent.nadeTask && ent.nades.flash > 0){
        if(intentProposeNade(ent, "flash", flTarget, "под заход", {bkey:"T.exec.flash."+tt.site, npm:"exec", site:tt.site, peekFor:ent.id, goal:"flash_peek", acceptAction: { nadeFlags: { tExec: true } }}).ok) flOk = true;
      }
    }
    var carBM = bomb.state === "carried" ? bomb.carrier : null;
    var mollies = ts.filter(function(b){ return !b.nadeTask && fireNadeCount(b.nades) > 0 && npCanUse(b, fireNadeOwned(b), "exec", null) && !(typeof tCarrierPlantUrgent === "function" && tCarrierPlantUrgent(b, tt.site, carBM)); }).sort(function(a, c){
      var cA = (bomb.state === "carried" && bomb.carrier === a) ? 1 : 0;
      var cC = (bomb.state === "carried" && bomb.carrier === c) ? 1 : 0;
      return cA - cC;
    });
    var molT = siteDefCenter(tt.site), molWhy = "выжечь опорника", molEid = null;
    {
      // (C-5, v651, по указанию владельца: знаниевая цель вместо синтетической) приоритет цели: где врага видели свежим
      // (командное знание kvLast этой стороны, не истина) > любимый угол из памяти привычек > синтетическая точка опорника.
      var seen = null, seenId = null;
      bots.forEach(function(o){
        if(o.team !== "CT") return;
        if(!o.alive) return;
        var q = kvLast("T")[o.id]; if(!q || tick - q.tick > 10*TICK_HZ) return;
        if(DM.hypot(q.x-site.x, q.y-site.y) > 520) return;
        if(!seen || q.tick > seen.tick){ seen = q; seenId = o.id; }
      });
      if(seen){ molT = {x:seen.x, y:seen.y}; molWhy = "по виденному на сайте"; molEid = seenId; }
      if(!seen) bots.forEach(function(o){
        if(o.team !== "CT") return;
        if(!o.alive) return;
        var h = habitTop(o.id, 2, "T"); if(!h || DM.hypot(h.x-site.x, h.y-site.y) > 380) return;
        molT = {x:h.x, y:h.y}; molWhy = "в любимый угол "+o.id; molEid = o.id;
      });
      if(molWhy !== "выжечь опорника") logEvent("T: молотов выхода — "+molWhy+" ("+(zoneUserName(zoneIdAt(molT.x, molT.y))||"сайт "+tt.site)+")");
    }
    var molOk = false;
    for(var mi = 0; mi < mollies.length && !molOk; mi++){
      if(intentProposeNade(mollies[mi], fireNadeOwned(mollies[mi]), molT, molWhy, {bkey:"T.exec.molly."+tt.site, now:true, range:1200, npm:"exec", site:tt.site, eid:molEid, goal:"clear_angle", acceptAction: { nadeFlags: { tExec: true } }}).ok) molOk = true;
    }
    var noFreeUtil = !ts.some(function(b){ return !b.nadeTask && b.tRole !== "lurker" && (b.nades.flash > 0 || fireNadeCount(b.nades) > 0); });
    if(noFreeUtil || (tt.execStart != null && tick - tt.execStart > 3*TICK_HZ)) nadeFlags.tExec = true;
  }
  // (7) молотов "на всякий" в угол: на выходе, не зная, есть ли там кто, —
  // выжечь ближний угол сайта, куда обычно встают CT (из списка позиций сайта),
  // пока он ещё не виден. По одному на раунд, последний молотов — на пост-плант
  if(tt.phase === "execute" && !nadeFlags.molClear && tick - (tt.execStart != null ? tt.execStart : tick) < 10*TICK_HZ){
    var carB2 = bomb.state === "carried" ? bomb.carrier : null;
    var mc = ts.filter(function(b){ return fireNadeCount(b.nades) > 0 && !b.nadeTask && DM.hypot(b.x-site.x, b.y-site.y) < 750 && !(bomb.state === "carried" && bomb.carrier === b) && !(typeof tCarrierPlantUrgent === "function" && tCarrierPlantUrgent(b, tt.site, carB2)) && (typeof npCanUse !== "function" || npCanUse(b, fireNadeOwned(b), npMomentNow(b), null)); })[0];
    var molLeft = ts.reduce(function(a, b){ return a + fireNadeCount(b.nades); }, 0);
    if(mc && (molLeft >= 2 || aliveCount("CT") <= 1)){
      var cands = POS[tt.site].ctHold.map(function(n){ return zonePoint(n, site); }).filter(function(q){ return q && DM.hypot(q.x-mc.x, q.y-mc.y) < 650 && DM.hypot(q.x-mc.x, q.y-mc.y) > 160 && !hasLOS(mc.x, mc.y, q.x, q.y, mc.z, q.z != null ? q.z : visFloorAt(q.x, q.y, mc.z)) && !fires.some(function(f){ return DM.hypot(f.x-q.x, f.y-q.y) < 120; }); })
        .sort(function(a, c){ return DM.hypot(a.x-mc.x, a.y-mc.y) - DM.hypot(c.x-mc.x, c.y-mc.y); });
      var mcZone = cands[0] ? (zoneUserName(zoneIdAt(cands[0].x, cands[0].y)) || "углу") : "углу";
      if(cands[0] && intentProposeNade(mc, fireNadeOwned(mc), cands[0], "выжечь угол «"+(zoneUserName(zoneIdAt(cands[0].x, cands[0].y)) || "угол")+"»", {now:true, range:700, acceptAction: { nadeFlags: { molClear: true }, logTxt: mc.id+": не знаю, есть ли кто в «"+mcZone+"», — выжигаю перед заходом" }}).ok){
        /* committed on phase end */ }
      else if(tick - (tt.execStart != null ? tt.execStart : tick) > 6*TICK_HZ) nadeFlags.molClear = true;
    } else if(!mc) {} else nadeFlags.molClear = true;
  }
  // T пост-плант: CT дефузит — молотов на бомбу
  if(bomb && bomb.state === "planted"){
    // (v244) дефуз знают, только если услышали сами или им сказали «дефузят!» (K.defuseT — знание бота)
    var mts = nadeFlags.antiDef ? [] : ts.filter(function(b){
      return !b.nadeTask && b.know && b.know.defuseT !== undefined && tick - b.know.defuseT <= TICK_HZ &&
        fireNadeCount(b.nades) > 0 && DM.hypot(b.x-bomb.x, b.y-bomb.y) < NADE_THROW_RANGE;
    });
    for(var mti = 0; mti < mts.length; mti++){
      var mt = mts[mti];
      if(intentProposeNade(mt, fireNadeOwned(mt), {x:bomb.x, y:bomb.y}, "на дефуз — слышим дефуз", {bkey:"T.pp.molly."+bomb.site, until: tick + 4*TICK_HZ, goal:"anti_defuse", acceptAction: { nadeFlags: { antiDef: true } }}).ok){
        break;
      }
    }
    tPostplantImprovSmoke(ts);
  }
  // CT: T закрыли сайт смоком на выходе — не дать спокойно занять позиции за
  // ним: HE/молотов в точки, куда T встают первыми (вход и первые углы сайта)
  ["A", "B"].forEach(function(site2){
    if(nadeFlags["ctTake"+site2]) return;
    var gs2 = GEO[site2], sT = SITES[site2];
    if(!gs2 || !sT) return;
    var smokeOn = smokes.some(function(sm){
      if(sm.team === "CT" || tick - sm.born >= 3*TICK_HZ) return false;
      if(DM.hypot(sm.x-gs2.ctEntry.x, sm.y-gs2.ctEntry.y) >= 260 && DM.hypot(sm.x-sT.x, sm.y-sT.y) >= 300) return false;
      var smZ = (sm.z != null ? sm.z : visFloorAt(sm.x, sm.y)) + 24;
      return cts.some(function(b){ return tick >= (b.blindUntil||0) && hasLOS(b.x, b.y, sm.x, sm.y, visBotZ(b) + VIS_EYE.stand, smZ); });
    });
    if(smokeOn){
      nadeFlags["ctTake"+site2] = true;
      var near = cts.filter(function(b){ return !b.nadeTask && DM.hypot(b.x-sT.x, b.y-sT.y) < 700 && (b.nades.he > 0 || fireNadeCount(b.nades) > 0); });
      var takePt = {x: gs2.tEntry.x + (sT.x-gs2.tEntry.x)*0.35, y: gs2.tEntry.y + (sT.y-gs2.tEntry.y)*0.35};
      var takeCnt = 0;
      for(var ni = 0; ni < near.length && takeCnt < 2; ni++){
        var nb = near[ni], tp = takeCnt === 0 ? takePt : gs2.tEntry, ok = false;
        if(nb.nades.he > 0 && intentProposeNade(nb, "he", tp, "в смок — не дать занять сайт", {now:true, bkey:"CT.take.he."+site2}).ok) ok = true;
        if(!ok && fireNadeCount(nb.nades) > 0 && intentProposeNade(nb, fireNadeOwned(nb), tp, "в смок — не дать занять сайт", {now:true, bkey:"CT.take.he."+site2}).ok) ok = true;
        if(ok) takeCnt++;
      }
      if(takeCnt > 0) logEvent("CT: T закрыли смоком "+site2+" — гранаты туда, где они встают");
    }
  });
  // CT: колл по сайту — ротатор перекрывает вход смоком. (v419) молотов / HE опорника «задержать выход» отсюда убраны — задержка
  // гранатой одна, ctDelayNade (contact): опорник кидает, когда сам знает, что группа идёт на него, и только с места
  var call = teamTac.CT && teamTac.CT.call;
  if(call && !nadeFlags["ct"+call.site]){
    var hm = teamTac.CT.hypMain || "";
    var saveForWave2 = (/^(wave1PauseWave2|fakePivot)/.test(hm)) && !call.seen && !call.bombSeen;
    if(!saveForWave2){
      var anc = byRole(cts, call.site === "A" ? "anchorA" : "anchorB");
      var ge = GEO[call.site];
      var rot = byRole(cts, "rotator");
      var callOk = false, nfCtCall = {}; nfCtCall["ct"+call.site] = true;
      if(rot && !rot.nadeTask && rot.nades.smoke > 0 && intentProposeNade(rot, "smoke", ge.tEntry, "перекрыть вход", {bkey:"CT.call.smoke."+call.site, npm:"call", acceptAction: { nadeFlags: nfCtCall }}).ok) callOk = true;
      if(anc && !anc.nadeTask && anc.nades.smoke > 0 && (call.count >= 2 || call.bombSeen) && intentProposeNade(anc, "smoke", ge.tEntry, "перекрыть вход", {bkey:"CT.call.smoke."+call.site, npm:"call", acceptAction: { nadeFlags: nfCtCall }}).ok) callOk = true;
      if(!callOk){
        var fallbackSm = cts.filter(function(b){ return !b.nadeTask && b.nades && b.nades.smoke > 0; }).sort(function(a, c){
          return DM.hypot(a.x - ge.tEntry.x, a.y - ge.tEntry.y) - DM.hypot(c.x - ge.tEntry.x, c.y - ge.tEntry.y);
        });
        for(var fsi = 0; fsi < fallbackSm.length && !callOk; fsi++){
          if(intentProposeNade(fallbackSm[fsi], "smoke", ge.tEntry, "перекрыть вход", {bkey:"CT.call.smoke."+call.site, npm:"call", acceptAction: { nadeFlags: nfCtCall }}).ok) callOk = true;
        }
      }
      if(!cts.some(function(b){ return !b.nadeTask && b.nades && b.nades.smoke > 0; })) nadeFlags["ct"+call.site] = true;
    }
  }
  // раздел 11.1: гранатный комбо — не одна граната по инфе от одного бота, а
  // несколько РАЗНЫХ типов от РАЗНЫХ тиммейтов синхронно по одному только что
  // замеченному защитнику, чтобы сдвинуть/выбить его перед проходом
  nadeCombos();
  // план §7: молотов/HE по СВЕЖЕЙ инфе — враг только что был виден и ушёл за
  // укрытие → выкурить его оттуда. Не чаще раза в 8с на бота, не туда, где уже
  // горит, и не туда, где рядом свои.
  bots.forEach(function(b){
    if(!b.alive || b._sawEnemy || b.nadeTask || b.planting || b.defusing) return;
    if(tick < (b._nadeCd||0) || !b.lastIntel) return;
    var age = tick - b.lastIntel.tick;
    if(age < 26 || age > 160) return;
    var type = fireNadeOwned(b) || (b.nades.he > 0 ? "he" : null);
    if(!type) return;
    var L = b.lastIntel, dd = DM.hypot(L.x-b.x, L.y-b.y);
    if(dd > NADE_THROW_RANGE || dd < 120) return;
    if(fires.some(function(f){ return DM.hypot(f.x-L.x, f.y-L.y) < 100; })) return;
    if(bots.some(function(o){
      if(o.team !== b.team) return false;
      return o.alive && DM.hypot(o.x-L.x, o.y-L.y) < 130;
    })) return;
    if(!nadeRevealOk(b)) return;   // (22.11, Ж23-П4) не нашли — себя гранатой не выдаёт без толку (throw)
    if(!intentProposeNade(b, type, {x:L.x, y:L.y}, "по инфе — выкурить", {
      now: true,
      eid: L.id || null,
      acceptAction: { nadeCd: tick + 8*TICK_HZ },
      rejectAction: { kind: "nadeCdReject", until: tick + 2*TICK_HZ }
    }).ok) b._nadeCd = tick + 2*TICK_HZ;
  });
  nadeReact();
  selfNadeTick();
  // план §7: граната на отходе — проигрывает дуэль и уходит: смок между собой
  // и врагом (или флешка в него), чтобы выйти живым. Реакция, а не план.
  bots.forEach(function(b){
    if(!b.alive || b.state !== "retreat" || b._retreatNade === roundNum || b.nadeTask) return;
    var foe = b._nearestEnemyBot; if(!foe || !b._sawEnemy || !b._visible || b._visible.indexOf(foe) < 0) return;
    var fPos = (kvLast(b.team) || {})[foe.id]; if(!fPos) return;
    var mid = {x:b.x + (fPos.x-b.x)*0.35, y:b.y + (fPos.y-b.y)*0.35};
    if(b.nades.smoke > 0 && !smokeCovered(mid.x, mid.y, b.team) && npCanUse(b, "smoke", npMomentNow(b), null) &&
       (typeof nadeContactSafe !== "function" || nadeContactSafe(b, "smoke", mid, {here:true, range:NADE_THROW_RANGE}).ok) &&
       throwNade(b, "smoke", mid.x, mid.y, false, "на отходе")){
      b._retreatNade = roundNum;
    } else if(b.nades.flash > 0 && npCanUse(b, "flash", npMomentNow(b), null) &&
       (typeof flashTeammateRisk !== "function" || !flashTeammateRisk(b, {x:fPos.x, y:fPos.y}, 48).severe) &&
       (typeof nadeContactSafe !== "function" || nadeContactSafe(b, "flash", fPos, {here:true, range:NADE_THROW_RANGE}).ok) &&
       throwNade(b, "flash", fPos.x, fPos.y, false, "на отходе")){
      b._retreatNade = roundNum;
    }
  });
  // CT ретейк: перед заходом — флешка на сайт
  if(bomb && bomb.state === "planted" && !(teamTac.CT && teamTac.CT.saving) && !nadeFlags.retakeFlash && bomb.retake && bomb.retake.phase === "go"){
    var BPr = ctBombPos(), gs = BPr && GEO[BPr.site];   // (изоляция, 27.11; аудит C4-C) бомба и сайт — по знанию CT
    // заходим — флешка на бомбу с точки сбора, смок на подход T (отрезать подмогу)
    var flCands = cts.filter(function(b){ return !b.nadeTask && b.nades.flash > 0; });
    for(var rfi = 0; rfi < flCands.length && BPr && !nadeFlags.retakeFlash; rfi++){
      if(intentProposeNade(flCands[rfi], "flash", {x:BPr.x, y:BPr.y}, "ретейк", {bkey:"CT.retake.flash."+BPr.site, npm:"retake", goal:"retake", acceptAction: { nadeFlags: { retakeFlash: true } }}).ok) break;
    }
    var smTgtD = typeof retakeSmokeTarget === "function" ? retakeSmokeTarget(BPr) : (gs && gs.tEntry);
    var smr = smTgtD ? cts.filter(function(b){ return !b.nadeTask && b.nades.smoke > 0; })[0] : null;
    if(smr && !nadeFlags.retakeSmoke && retakeCutUseful() && !intentProposeNade(smr, "smoke", smTgtD, "отрезать угрозу T", {bkey:"CT.retake.smoke."+BPr.site, npm:"retake", goal:"retake", acceptAction: { nadeFlags: { retakeSmoke: true } }}).ok) { /* rejected */ }
  }
}
function postplantSmokeFeasible(smb, ptSm){
  if(!smb || !ptSm || !smb.nades || (smb.nades.smoke || 0) <= 0) return false;
  if(typeof nadeFailedHere === "function" && nadeFailedHere(smb, "smoke", ptSm.x, ptSm.y)) return false;
  var zB = smb.z != null ? smb.z : visFloorAt(smb.x, smb.y);
  var zT = ptSm.z != null ? ptSm.z : visFloorAt(ptSm.x, ptSm.y, zB);
  var hasLosDirect = (typeof hasLOS === "function" && hasLOS(smb.x, smb.y, ptSm.x, ptSm.y, zB, zT));
  if(!hasLosDirect && typeof nadeTallWall === "function" && nadeTallWall(smb.x, smb.y, ptSm.x, ptSm.y, "smoke")) return false;
  if(typeof m3 === "function" && m3() && typeof nadeSolve === "function"){
    var velP = typeof nadeBotVel === "function" ? nadeBotVel(smb) : null;
    // (Блок 7.7) Точный кэш исхода _budgetCut для postplant-смока: при !solP._budgetCut сам nadeSolve кладёт решение
    // в nadeAimCache (0 трассировок на повторе), а при _budgetCut кэшируем строго по точным float-координатам
    // без округления и без искажения NADE_TICK.tr на обычных хитах (fpdiff === 0 на 120k тиках).
    var ppCache = (typeof nadeFlags !== "undefined" && nadeFlags) ? (nadeFlags._ppFeasCache || (nadeFlags._ppFeasCache = {})) : null;
    var ppKey = ppCache ? (smb.x + "," + smb.y + "," + zB + "|" +
      ptSm.x + "," + ptSm.y + "|" + zT + "|" +
      (smb.crouching ? 1 : 0) + (velP ? ("|v" + velP[0] + "," + velP[1] + "," + velP[2]) : "")) : null;
    var hasTickObj = (typeof NADE_TICK !== "undefined" && NADE_TICK);
    var trBefore = (hasTickObj && NADE_TICK.t === tick) ? (NADE_TICK.tr || 0) : 0;
    if(ppCache && ppKey in ppCache){
      var recP = ppCache[ppKey];
      if(trBefore + recP.trCost < 41500){
        if(hasTickObj){
          if(NADE_TICK.t !== tick){ NADE_TICK.t = tick; NADE_TICK.n = 0; NADE_TICK.tr = 0; NADE_TICK.cut = false; }
          if(recP.paidKey && typeof NADE_SOLVE_PAID !== "undefined" && NADE_SOLVE_PAID && !NADE_SOLVE_PAID[recP.paidKey]){
            NADE_SOLVE_PAID[recP.paidKey] = 1;
            NADE_TICK.n += 1;
          } else {
            NADE_TICK.n += recP.nCost;
          }
          NADE_TICK.tr += recP.trCost;
        }
        return recP.ok;
      }
    }
    var nBefore = (hasTickObj && NADE_TICK.t === tick) ? (NADE_TICK.n || 0) : 0;
    var solP = nadeSolve("smoke", smb.x, smb.y, zB, ptSm.x, ptSm.y, !!smb.crouching, false, null, velP, zT);
    var limP = typeof nadeAimLimit === "function" ? nadeAimLimit("smoke", false) : NADE.smoke.radius;
    var okP = !(!solP || solP.levelOk === false || solP.e3 > limP);
    var cutNow = (hasTickObj && NADE_TICK.t === tick && NADE_TICK.cut);
    if(ppCache && solP && solP._budgetCut && trBefore <= 16000 && !cutNow){
      var paidK = "smoke|" + Math.round(smb.x) + "," + Math.round(smb.y) + "," + Math.round(zB) + "|" +
        Math.round(ptSm.x) + "," + Math.round(ptSm.y) + "|z" + Math.round(zT) +
        (smb.crouching ? "d" : "") + (velP ? ("|v" + Math.round(velP[0]) + "," + Math.round(velP[1]) + "," + Math.round(velP[2])) : "");
      ppCache[ppKey] = {
        ok: okP,
        trCost: hasTickObj ? ((NADE_TICK.tr || 0) - trBefore) : 0,
        nCost: hasTickObj ? ((NADE_TICK.n || 0) - nBefore) : 0,
        paidKey: paidK
      };
    }
    if(!okP) return false;
  }
  return true;
}
function tPostplantImprovSmoke(ts){
  if(!ts || !ts.length || typeof bombKnownFor !== "function") return;
  var BKt = bombKnownFor(ts[0]);
  if(!BKt || BKt.state !== "planted" || !BKt.site) return;
  if((nadeFlags.ppSmoke && tick - nadeFlags.ppSmoke <= 16*TICK_HZ) || (nadeFlags.ppSmokeTry && tick < nadeFlags.ppSmokeTry) || aliveCount("CT") <= 0) return;
  if(bombTimeLeftTicks() <= 8*TICK_HZ || tick - (BKt.plantTick || 0) < 1.5*TICK_HZ) return;
  var fleeKey = roundNum + ":" + BKt.plantTick;
  var smTs = ts.filter(function(b){ return b.alive && !b.nadeTask && !b._sawEnemy && !(b._flee && b._flee.active === fleeKey) && b.nades && b.nades.smoke > 0; });
  if(!smTs.length) return;
  nadeFlags.ppSmokeTry = tick + 16;
  var bRef = {x: BKt.x, y: BKt.y}, ppCands = [];
  if(typeof threatEntrances === "function"){
    threatEntrances("T", bRef, 650).forEach(function(E){
      if(!E || !E.pt) return;
      if((E.w || 0) >= 0.05){
        ppCands.push({x: E.pt.x, y: E.pt.y, z: E.pt.z, w: E.w});
      }
    });
  }
  ppCands.sort(function(a, c){ return c.w - a.w; });
  var hadInfeasible = false;
  for(var ci = 0; ci < ppCands.length; ci++){
    var ptSm = ppCands[ci];
    if(smokeCovered(ptSm.x, ptSm.y, "T", ptSm.z)) continue;
    if(DM.hypot(ptSm.x - bRef.x, ptSm.y - bRef.y) < 150) continue;
    for(var bi = 0; bi < smTs.length; bi++){
      var smb = smTs[bi], dB = DM.hypot(ptSm.x - smb.x, ptSm.y - smb.y);
      if(dB < 110 || dB > NADE_THROW_RANGE * 0.9) continue;
      if(typeof nadeBudgetLeft === "function" && !nadeBudgetLeft(false)){
        nadeFlags.ppSmokeTry = tick + 1;
        return;
      }
      if(!postplantSmokeFeasible(smb, ptSm)){
        if(typeof NADE_TICK !== "undefined" && NADE_TICK && NADE_TICK.cut){
          nadeFlags.ppSmokeTry = tick + 1;
          return;
        }
        hadInfeasible = true;
        dlog(smb, "граната", "пост-плант смок отклонён до назначения: не ложится с позиции");
        nadeFlags.ppSmokeDeclined = (nadeFlags.ppSmokeDeclined || 0) + 1;
        continue;
      }
      if(intentProposeNade(smb, "smoke", ptSm, "пост-плант: отрезать подход CT", {bkey: "T.pp.smoke." + BKt.site, now: true, here: true, until: tick + 4*TICK_HZ, goal: "postplant_delay", acceptAction: { nadeFlags: { ppSmokeTry: tick + 4*TICK_HZ } }}).ok){
        return;
      }
    }
  }
  if(hadInfeasible) nadeFlags.ppSmokeTry = tick + 48;
}
// смок "отрезать вход T" на ретейке нужен, только если кто-то из T может
// прийти на подмогу снаружи; если все T по инфе уже на сайте — смок пустой
function retakeCutUseful(){
  if(teamTac.CT && teamTac.CT.saving) return false;
  var BP = ctBombPos(); if(!BP) return true;   // (изоляция) бомба — по знанию CT
  var ts = bots.filter(function(o){ return o.alive && o.team === "T"; });
  var L = kvLast("CT"), outside = 0;
  ts.forEach(function(t){ var e = L[t.id]; if(!e || tick - e.tick > 12*TICK_HZ){ outside++; return; } if(DM.hypot(e.x-BP.x, e.y-BP.y) > 260) outside++; });
  return outside > 0;
}
// (15.11, перестройка, фаза 3 — канал гранат, шаг 1) задачу гранаты бота (nadeTask, очередь nadeQueue) пишут только файлы гранат 360–420;
// остальные — через интерфейс nadeCancel(b, причина): смена сайта IGL (igl), смерть (applyDamage, damage). Причина — b._nadeWhy.
// (Р3.2 гранаты ш.2, Р-6) конец задания гранаты — только здесь: причина (в след решений), связанный пост — post: 0 не трогать, 1 — снять
// пост «лайнап», 2 — снять любой; queue — и очередь гранат. Порядок записей — прежний (задание, очередь, пост)
function nadeTaskObserved(b){ simEvOut(simEvIn("nadeTaskObserved", arguments)); }
function nadeTaskEnd(b, why, post, queue){
  var _ev = simEvIn("nadeTaskEnd", arguments);
  if(b.nadeTask && b.nadeTask.exu != null && typeof exuNoteEnd === "function") exuNoteEnd(b.nadeTask, why);
  if(queue && Array.isArray(b.nadeQueue) && b.nadeQueue.length && typeof exuNoteEnd === "function"){
    for(var qi = 0; qi < b.nadeQueue.length; qi++){
      if(b.nadeQueue[qi] && b.nadeQueue[qi].exu != null) exuNoteEnd(b.nadeQueue[qi], why);
    }
  }
  b.nadeTask = null; if(queue) nadeSetNadeQueue(b, null);
  dlog(b, "граната", "задание снято: " + why, "_dlogG");   // свой ключ следа: общий _dlog читает сторож PROB
  if(!queue && b.alive && b.nadeQueue && b.nadeQueue.length && typeof nadeQueueNext === "function") nadeQueueNext(b);
  var keepLineupPost = !!(post === 1 && b.nadeTask && b.nadeTask.from && b.post && taskProp(b.post.tag, "lineupTask"));
  if(post === 2 || (post === 1 && !keepLineupPost && b.post && taskProp(b.post.tag, "lineupTask"))) intentReleaseTask(b);
  simEvOut(_ev);
}
function nadeCancelDo(b, why){ nadeTaskEnd(b, why, 1, true); b._nadeWhy = why; }
function resetNades(){
  if(typeof simEvIn === "function" && typeof simEvOut === "function"){
    simEvOut(simEvIn("resetNades", [{round: roundNum, ppSmokeDeclined: (typeof nadeFlags !== "undefined" && nadeFlags) ? (nadeFlags.ppSmokeDeclined || 0) : 0}]));
  }
  nadesInAir.length = 0; smokes.length = 0; fires.length = 0; nadeFx.length = 0; nadeFlagsReset(); groundWeapons.length = 0; groundItems.length = 0;
  comboCdReset(); planRoundReset(); if(typeof nadeSolveRoundReset === "function") nadeSolveRoundReset();
  if(typeof exuRoundReset === "function") exuRoundReset();
  bots.forEach(function(b){ intentDropRoute(b); b.nadeTask = null; nadeSetNadeQueue(b, null); damageSetBlindUntil(b, 0); nadeSetThrowUntil(b, 0); b._fireAcc = 0; damageSetFireIn(b, null); b._nadeCd = 0; b._nadeUseT = 0; b._retreatNade = 0; smokeReactRoundReset(b); selfNadeRoundReset(b); if(!b.nades) nadeSetNades(b, emptyNades()); });
}


// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function nadeSetNadeQueue(bot, value){ return bot.nadeQueue = value; }
function nadeAppendQueued(queue, task){ queue.push(task); }
function nadePrependQueued(queue, task){ queue.unshift(task); }
function nadeShiftQueued(queue){ return queue.shift(); }
