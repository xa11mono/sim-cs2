// [хозяева: huntSetEgC] ---- эндгейм: у врага 1–2 живых, и известно, где он ----
// Раньше каждый продолжал стоять на своей точке по роли и чекать углы, где
// врага уже быть не может. Теперь: кто рядом (≤650) — держит угол на него,
// кто далеко — подтягивается к нему, на линию, откуда его видно. Носитель
// бомбы T продолжает ставить; после планта — обычная логика (ретейк/пост-плант).
// (v157) у про последнего добивают вдвоём: ведущий ждёт за углом, пока
// напарник подойдёт, и выходят вместе (у ботов шли по одному — последний
// забирал их по очереди: клатч 9% против 2% у про)
function egWaitPartner(b, mine, kp){
  var dMe = DM.hypot(kp.x-b.x, kp.y-b.y);
  var part = mine.filter(function(o){ return o !== b && o.alive && !o.planting && !o.defusing && nearP(o.x, o.y, o.z, b.x, b.y, b.z, 700); })
    .sort(function(a, c){ return DM.hypot(a.x-b.x, a.y-b.y) - DM.hypot(c.x-b.x, c.y-b.y); })[0];
  if(!part) return false;
  var dP = DM.hypot(kp.x-part.x, kp.y-part.y);
  if(dP - dMe < 180 || DM.hypot(part.x-b.x, part.y-b.y) < 160) { b._egWait = null; return false; } // напарник рядом или впереди — идём
  if(b._egWait && tick - b._egWait.t > 6*TICK_HZ){ b._egWait = null; return false; }            // ждём не дольше 6с
  if(!b._egWait || b._egWait.round !== roundNum){
    var wp = pickSpots("egw"+b.id, {x:b.x, y:b.y}, 3, {noCache:true, rMax:140, minGap:30, hideFrom:[kp]})
      .filter(function(q){ var kpZ = kp.z != null ? kp.z : visFloorAt(kp.x, kp.y, b.z); return !hasLOS(q.x, q.y, kp.x, kp.y, q.z != null ? q.z : visFloorAt(q.x, q.y, b.z), kpZ); })[0];
    if(!wp) return false;
    b._egWait = {round:roundNum, t:tick, pt:wp};
    voiceLog(b.team, "egw"+b.id+roundNum, b.id, "жду "+part.id+", заходим вдвоём");
  }
  if(!intentProposeTask(b, b._egWait.pt, {x:kp.x, y:kp.y}, true, "endhunt", { rejectAction: { kind: "egWaitReject" } }).ok){ b._egWait = null; return false; }
  return true;
}
// (v560, В93) точка обхода по зонам карты: зона в 1–2 шагах от зоны врага, с другой стороны от ведущего (угол к врагу > 100°), куда этот CT
// дойдёт не дольше, чем 1,6 пути ведущего (проектные числа) — заходит оттуда, смотрит на врага. Нет — null
function egCutPoint(b, lead, kp){
  var kz = bzOf(kp.x, kp.y); if(kz < 0) return null;
  var near = {}; near[kz] = 1; (BZ.nbr[kz] || []).forEach(function(j){ near[j] = 1; (BZ.nbr[j] || []).forEach(function(q){ near[q] = 1; }); });
  var la = DM.atan2(lead.y-kp.y, lead.x-kp.x), lL = pathLenTo(lead, kp.x, kp.y), best = null;
  Object.keys(near).forEach(function(js){ var j = +js, c = BZ.cent[j]; if(!c || j === kz) return;
    var a = Math.abs(DM.atan2(DM.sin(DM.atan2(c.y-kp.y, c.x-kp.x) - la), DM.cos(DM.atan2(c.y-kp.y, c.x-kp.x) - la)));
    if(a < 100*Math.PI/180) return;
    var L = pathLenTo(b, c.x, c.y); if(L > 1.6*lL + 300) return;
    if(!best || a - L/2000 > best.s) best = {s: a - L/2000, x: c.x, y: c.y}; });
  return best ? walk({x: best.x, y: best.y}) : null;
}
var EG_BOMB_SITE_R = 700;   // (v555) проектное число: ед. — носитель, замеченный ближе к центру сайта, идёт ставить туда
function endgameBrain(){
  // (v146) после планта охоты нет: у T — пост-плант, у CT — ретейк/сейв
  if(bomb && bomb.state === "planted") bots.forEach(function(o){ if(o.alive && o.post && o.post.tag === "endhunt"){ huntSetEgC(o, null); intentReleaseTask(o); } });
  if(roundState !== "live" || (bomb && bomb.state === "planted")) return;
  var egSig = aliveCount("CT") + "|" + aliveCount("T") + "|" + (teamIntel.CT && teamIntel.CT.sig ? teamIntel.CT.sig.length : 0) + "|" + (teamIntel.T && teamIntel.T.sig ? teamIntel.T.sig.length : 0);
  var egSt = endgameBrain._st || (endgameBrain._st = { m: -1, r: -1, sig: "" });
  var egChanged = egSt.m !== matchNum || egSt.r !== roundNum || egSt.sig !== egSig;
  if(!egChanged && (tick % 4 !== 0)) return;
  egSt.m = matchNum; egSt.r = roundNum; egSt.sig = egSig;
  ["CT","T"].forEach(function(team){
    var foe = team === "CT" ? "T" : "CT";
    var nFoe = aliveCount(foe), mine = bots.filter(function(b){ return b.team === team && b.alive; });
    if(nFoe === 0 || nFoe > 2 || mine.length < nFoe){
      mine.forEach(function(o){ if(o.post && o.post.tag === "endhunt"){ huntSetEgC(o, null); intentReleaseTask(o); } });
      return;
    }
    // (v561, этап 7 docs/tasks/PLAN_TACTICS_V2.md; В99 «в клатчах спешат»; PRO_PLAY §6з: «главное — кому выгодно время») до планта время на
    // стороне CT: без перевеса (1 на 1, 2 на 2) CT не ищут последних по карте, а держат подходы к сайтам — роль / клатч CT (ctClutch, ct-early);
    // охота — только большинством. T время против них — им идти, как было
    // охоту, начатую с перевесом, снимает тот же хозяин, когда перевеса нет (прогон 208, Ancient: «охота не пускает» другие задачи CT 8–15 с)
    if(team === "CT" && mine.length <= nFoe){ mine.forEach(function(o){ if(o.post && o.post.tag === "endhunt"){ huntSetEgC(o, null); intentReleaseTask(o); } }); return; }
    if(team === "CT" && teamTac.CT && teamTac.CT.saving) return;
    var sig = teamIntel[team].sig, K = null;
    for(var i=sig.length-1; i>=0; i--){
      var sg = sig[i]; if(tick - sg.tick > 6*TICK_HZ) break;
      if(sg.type !== "spotted" && sg.type !== "sound") continue;
      var alive = bots.some(function(o){ return o.id === sg.id && o.alive; });
      if(!alive) continue;
      if(!K || (sg.type === "spotted" && K.type !== "spotted")) K = sg;
      if(K.type === "spotted") break;
    }
    // (15) нет свежего сигнала 6с — раньше эндгейм сразу отпускал, боты
    // возвращались на роль (якорь), новый звук — снова "все на него": качели
    // туда-обратно. Теперь помним последнюю точку ещё до 12с
    var TT0 = teamTac[team] || {};
    if(K) TT0._egLast = {id:K.id, x:K.x, y:K.y, type:K.type, tick:tick};
    else if(TT0._egLast && tick - TT0._egLast.tick < 12*TICK_HZ && bots.some(function(o){ return o.id === TT0._egLast.id && o.alive; })) K = TT0._egLast;
    // (v555, отметка владельца м300 р3: «последний с бомбой на A, а опорник B ждёт»; «для всех: есть инфа по бомбе — скорее всего пойдёт туда,
    // перекол навряд ли») CT знают носителя (видели с бомбой, teamIntel.carrierId) и где его видели последний раз: он у сайта (≤ EG_BOMB_SITE_R) —
    // сайт бомбы. Тогда все CT идут туда: охотник — на него, без предела свежести инфы; остальные — на этот сайт, а не держат дальний
    var bSite = null, cId = team === "CT" && nFoe <= 2 && !(bomb && bomb.state === "planted") ? teamIntel.CT.carrierId : null;
    // носитель погиб — бомба выпала там, где его последний раз видели с ней (teamIntel.carrier): её поднимет кто-то из оставшихся
    var cAlive = cId && bots.some(function(o){ return o.id === cId && o.alive; });
    var bDown = !!(teamTac.CT && teamTac.CT.bombDown);
    var cL = cId ? (cAlive ? kvLast("CT")[cId] : (teamIntel.CT.carrierLast || teamIntel.CT.carrier)) : null;
    var cMaxAge = (cAlive ? 10 : 6) * TICK_HZ;
    if(cL && !bDown && (cL.tick == null || tick - cL.tick > cMaxAge)) cL = null;
    if(cL) ["A","B"].forEach(function(k){ var dk = DM.hypot(cL.x-SITES[k].x, cL.y-SITES[k].y); if(dk <= EG_BOMB_SITE_R && (!bSite || dk < DM.hypot(cL.x-SITES[bSite].x, cL.y-SITES[bSite].y))) bSite = k; });
    if(!K && bSite){ var kId = cAlive ? cId : (bots.filter(function(o){ return o.team === foe && o.alive; })[0] || {}).id; if(kId) K = {id:kId, x:cL.x, y:cL.y, type:"spotted", tick:cL.tick}; }
    if(!K){
      mine.forEach(function(o){ if(o.post && o.post.tag === "endhunt"){ huntSetEgC(o, null); intentReleaseTask(o); } });
      return;
    }
    // цель держится хотя бы ~2с: раньше при двух врагах цель менялась каждый
    // тик (свежий сигнал то от одного, то от другого) — и все дёргались между
    // двумя точками, не доходя ни до одной
    var TT = teamTac[team] || {}, ST = TT._egStick;
    if(ST && tick < ST.until && bots.some(function(o){ return o.id === ST.id && o.alive; })){
      if(K.id === ST.id){ ST.x = K.x; ST.y = K.y; }
      K = {id:ST.id, x:ST.x, y:ST.y, type:K.type};
    } else if(teamTac[team]) teamTac[team]._egStick = {id:K.id, x:K.x, y:K.y, until: tick + 2*TICK_HZ};
    var kp = {x:K.x, y:K.y}, gk = Math.round(kp.x/80)+","+Math.round(kp.y/80);
    var egId = K.id + "|" + nFoe;
    if(teamTac[team] && teamTac[team]._egKey !== egId){
      teamTac[team]._egKey = egId;
      voiceLog(team, "eg"+gk, mine[0].id, (nFoe === 1 ? "последний " : "двое ")+calloutName(kp.x, kp.y).replace(/^на /, "")+"!");
    }
    // (00_PLAN п.11, ответ владельца 6Б, 05.11: «двое CT не выбегают на одного T одновременно: один контролирует T, второй — альтернативную
    // линию, выход или ротацию; если T отходит — не оба преследуют; главное — не дать безопасно поставить») CT против последнего T до планта:
    // на него — ближайший по пути; остальные держат сайт, который тот не прикрывает (дальний от него), — место опорника, взгляд на T
    var hunter = null;
    if(team === "CT" && nFoe === 1 && mine.length >= 2 && !(bomb && bomb.state === "planted")){
      // роли — один раз на раунд и расклад (пока охотник жив): каждый тик заново охотник менялся (CT1 ↔ CT3) и с ним — сайт второго
      var ER = TT0._egRoles;
      if(ER && ER.key === roundNum+":"+mine.length && mine.some(function(m){ return m.id === ER.hunter; })) hunter = mine.filter(function(m){ return m.id === ER.hunter; })[0];
      else { var bdH = Infinity; mine.forEach(function(m){ var dl = pathLenTo(m, kp.x, kp.y); if(dl < bdH){ bdH = dl; hunter = m; } });
        if(hunter) TT0._egRoles = {key: roundNum+":"+mine.length, hunter: hunter.id, line: {}}; }
    }
    mine.forEach(function(b){
      if(b.planting || b.defusing || b._sawEnemy || (typeof intentConstraintHas === "function" && intentConstraintHas(b, "stopPlant"))) return;
      if(b._reloading || (b.ammo <= 0 && !b._onPistol && b.weapon)) return;
      if(team === "T" && b.nadeTask && (b.nadeTask.exec || b.nadeTask.comboId || b.nadeTask.source === "insta")) return;
      if(team === "CT" && teamTac.CT && teamTac.CT.bombWatch && teamTac.CT.bombWatch.id === b.id) return;
      if(team === "CT" && teamTac.CT && teamTac.CT.call && !(bomb && bomb.state === "planted") && SITES[teamTac.CT.call.site] &&
         DM.hypot(b.x - SITES[teamTac.CT.call.site].x, b.y - SITES[teamTac.CT.call.site].y) > 550) return;
      if(team === "T" && bomb && bomb.state === "carried" && bomb.carrier === b) return; // носитель ставит
      // (v521, отметка владельца 10.11) бомбу ставят — остальные прикрывают плант (brain-t, coverplant: держат входы вокруг точки планта), не охотятся
      var BC = team === "T" && bomb && bomb.state === "carried" ? bomb.carrier : null;
      if(BC && BC.alive && (BC.planting || (BC.post && taskProp(BC.post.tag, "plantSpot") && DM.hypot(BC.x-BC.post.x, BC.y-BC.post.y) < 90)) && DM.hypot(b.x-BC.x, b.y-BC.y) < 550) return;
      if(hunter && b !== hunter){
        // (v519, пак 09.11 п.7; А-10: «идут всей толпой через одну позицию, не пытаются закрыть с двух сторон») остальные — не все на одну точку:
        // ближайший по пути (после охотника) — альтернативная линия на T с другой стороны от охотника (flankSpot, как заход тиммейту), ответ
        // владельца 6Б: «второй — альтернативную линию»; следующие — сайты по очереди (дальний от охотника, потом ближний). Роли — раз на расклад
        var ERl = TT0._egRoles.line;
        if(!TT0._egRoles.ord){ TT0._egRoles.ord = mine.filter(function(m){ return m !== hunter; }).sort(function(p, q){ return pathLenTo(p, kp.x, kp.y) - pathLenTo(q, kp.x, kp.y); }).map(function(m){ return m.id; }); }
        var oi = TT0._egRoles.ord.indexOf(b.id);
        if(oi === 0){
          if(!b._egF || b._egF.gk !== gk || b._egF.round !== roundNum){ b._egF = {gk:gk, round:roundNum, spot: flankSpot(b, hunter, kp)}; }
          if(b._egF.spot){ if(intentProposeTask(b, b._egF.spot, {x:kp.x, y:kp.y}, true, "endhunt").ok && b._egFv !== roundNum){ b._egFv = roundNum;
            voiceLog(team, "egfl"+b.id+roundNum, b.id, "захожу на него с другой стороны — "+hunter.id+" держит"); } return; }
        }
        var sitesO = ["A","B"].sort(function(p, q){ return DM.hypot(SITES[q].x-hunter.x, SITES[q].y-hunter.y) - DM.hypot(SITES[p].x-hunter.x, SITES[p].y-hunter.y); });
        var kL = (bDown || mine.length <= 2 ? bSite : null) || ERl[b.id] || (ERl[b.id] = sitesO[Math.max(0, oi - 1) % 2]);
        var lp = siteDefCenter(kL);
        if(intentProposeTask(b, lp, {x:kp.x, y:kp.y}, true, "endhunt").ok && !(b._egL && b._egL.round === roundNum && b._egL.k === kL)){ b._egL = {round:roundNum, k:kL};
          voiceLog(team, "egline"+b.id+roundNum, b.id, "держу "+kL+" — "+hunter.id+" на нём, не дадим поставить"); }
        return;
      }
      var d = DM.hypot(kp.x-b.x, kp.y-b.y);
      // (v146) по демкам: у про при перевесе до планта T в 77% идут ставить (≈8с),
      // а не ищут последних; CT — время на их стороне. Добивать идёт только тот,
      // кто рядом со СВЕЖИМ врагом (≤3с, ≤700px) — остальные играют свою задачу
      var klo = (kvLast(team))[K.id], kAge = klo ? tick - klo.tick : 1e9;
      if(klo && DM.hypot(klo.x-kp.x, klo.y-kp.y) > 300) kAge = Math.min(kAge, K.tick != null ? tick - K.tick : kAge);
      // (v297, И41, владелец 14.10: T4 шёл на пик в Cave, на 3,1 с инфы охоту отпустило — за тик развернуло на точку лёрка)
      // начать охоту — враг свежий (≤ 3 с, демки); продолжить начатую — пока инфе ≤ 6 с (окно сигнала выше). Отпустило, а до точки
      // пика < 100 px (проектное число) — доходит и смотрит туда же (≤ 1,5 с), а не разворачивается за тик
      var hunting = b.post && b.post.tag === "endhunt", BS = null;
      // (v519, А-10: «идут очень поздно — про него знали ещё до того, как он убил тиммейта») охотник (ближайший по пути, выбран выше) идёт по
      // знанию, и дальше 700 px по прямой — 700 px оставлено для остальных (2 на 2)
      if(bSite && b !== hunter && (kAge > (hunting ? 6 : 3)*TICK_HZ || d > 700)){   // (v555) сайт бомбы известен — туда, а не своя роль
        // (v560, В93, разбор владельца 11.11: «никто не идёт окружать / обходить — все в одну зону») против двоих: ближайший по пути к ним —
        // на них (охота ниже), второй — заходит с другой стороны (точка захода, как у фланга охотнику), остальные — на сайт бомбы
        var bsKey = roundNum+":"+mine.length+":"+K.id+":"+Math.round(kp.x/96)+","+Math.round(kp.y/96);
        var BS = TT0._egBS && TT0._egBS.key === bsKey ? TT0._egBS : (TT0._egBS = {key: bsKey,
          ord: mine.slice().sort(function(p, q){ return pathLenTo(p, kp.x, kp.y) - pathLenTo(q, kp.x, kp.y); }).map(function(m){ return m.id; }), fl: {}});
        var bi = !hunter ? BS.ord.indexOf(b.id) : -1, lead = bi > 0 ? mine.filter(function(m){ return m.id === BS.ord[0]; })[0] : null;
        if(bi === 0) kAge = 0;   // ведущий — на них, без предела свежести (как охотник)
        else if(bi === 1 && lead){ if(BS.fl[b.id] === undefined) BS.fl[b.id] = flankSpot(b, lead, kp) || egCutPoint(b, lead, kp);
          if(BS.fl[b.id] && intentProposeTask(b, BS.fl[b.id], {x:kp.x, y:kp.y}, true, "endhunt").ok){ if(!(b._egL && b._egL.round === roundNum && b._egL.k === "fl")){ b._egL = {round:roundNum, k:"fl"};
            voiceLog(team, "egbf"+b.id+roundNum, b.id, "захожу на них с другой стороны"); } return; } }
      }
      if(bSite && b !== hunter && !(BS && BS.ord.indexOf(b.id) === 0) && (kAge > (hunting ? 6 : 3)*TICK_HZ || d > 700)){
        var koEg = bSite === "A" ? "B" : "A";
        var ctCall = teamTac.CT && teamTac.CT.call;
        var confSite = bDown || !!(ctCall && (ctCall.bombSeen || ctCall.count >= 3));
        if(team === "CT" && mine.length >= 3 && !confSite){
          var hasKo = mine.some(function(o){
            if(o === b) return false;
            return DM.hypot(o.x - SITES[koEg].x, o.y - SITES[koEg].y) < 750 ||
              (o.post && o.post.tag !== "endhunt" && DM.hypot(o.post.x - SITES[koEg].x, o.post.y - SITES[koEg].y) < 750);
          });
          if(!hasKo){
            if(hunting){ huntSetEgC(b, null); intentReleaseTask(b); }
            return;
          }
        }
        var sp = siteDefCenter(bSite);
        if(intentProposeTask(b, sp, {x:kp.x, y:kp.y}, true, "endhunt").ok && !(b._egL && b._egL.round === roundNum && b._egL.k === bSite)){ b._egL = {round:roundNum, k:bSite};
          voiceLog(team, "egbs"+b.id+roundNum, b.id, "бомба "+bSite+", иду"); }
        return;
      }
      if(kAge > (hunting ? 6 : 3)*TICK_HZ && !(bSite && b === hunter) || (d > 700 && b !== hunter)){
        if(hunting){
          var sp0 = b.post, nearSp = DM.hypot(sp0.x-b.x, sp0.y-b.y) < 100;
          if(nearSp && !b.atPost && (!b._egEnd || b._egEnd.round !== roundNum || tick - b._egEnd.t < 1.5*TICK_HZ)){
            if(!b._egEnd || b._egEnd.round !== roundNum) b._egEnd = {round:roundNum, t:tick};
            postKeep(b); return;
          }
          huntSetEgC(b, null); b._egEnd = null; intentReleaseTask(b);
        }
        return;
      }
      b._egEnd = null;
      // точка выбирается один раз на "клетку" цели (80px), а не каждый тик
      // заново от текущей позиции бота — иначе пост менялся на ходу
      // (v292, И33, владелец 14.10: раунд 1, тик 3865 — игрок 6 стоял в Connector и ждал пика, пока игрок 9 стрелялся с T2 в
      // 200 px от него) тиммейт уже в перестрелке с целью — не ждать пика, а заходить с другой стороны (та же точка, что у flankAssist)
      var mC = d < 650 && b.hp > LOW_HP ? mine.filter(function(m){ return m !== b && m._sawEnemy && m._nearestEnemyBot && m._nearestEnemyBot.id === K.id && (m.contactStreak||0) >= 20; })[0] : null;
      if(mC && !(b._egC && b._egC.round === roundNum && b._egC.fl === K.id) && !flankClaim(b, K.id)) mC = null;
      // (v359, «упал FPS»: точки захода не нашлось — раньше искал заново каждый тик, по пути до каждой точки) повтор через 0,5 с
      if(mC && b._fsFail && b._fsFail.id === K.id && tick - b._fsFail.t < 32 && b._fsFail.t <= tick) mC = null;
      if(mC && !(b._egC && b._egC.round === roundNum && b._egC.fl === K.id)){
        var fsp = flankSpot(b, mC, kp);
        if(!fsp) b._fsFail = {id: K.id, t: tick};
        if(fsp) flankClaim(b, K.id, true);
        if(fsp){ huntSetEgC(b, {gk:gk, round:roundNum, spot:fsp, look:{x:kp.x, y:kp.y}, fl:K.id});
          voiceLog(team, "flank"+b.id, b.id, "захожу с фланга "+calloutName(kp.x, kp.y, false, kp.z)); }
      }
      if(b._egC && b._egC.round === roundNum && b._egC.fl === K.id && mC){
        var rF = intentProposeTask(b, b._egC.spot, {x:kp.x, y:kp.y}, true, "endhunt");
        if(!rF.ok && rF.why === "нет пути"){ b._fsFail = {id: K.id, t: tick}; huntSetEgC(b, null); }
        else return;
      }
      if(!b._egC || b._egC.gk !== gk || b._egC.round !== roundNum || b._egC.fl){
        // (v521, отметка владельца 10.11: двое стояли на Tetris — «рядом» с врагом (490 px по прямой), точка «держать угол на него» бралась рядом с
        // собой и без вида на него) рядом — точка рядом, только если оттуда его видно; нет такой — подтягивается к нему, как дальний
        var maxPathLim = Math.max(900, d * 1.8);
        var farC = walk({x: kp.x + (b.x-kp.x)*Math.min(0.9, 420/Math.max(1, d)), y: kp.y + (b.y-kp.y)*Math.min(0.9, 420/Math.max(1, d))});
        if(!farC || pathLenTo(b, farC.x, farC.y) > maxPathLim){
          var egPts = pathPts(b.x, b.y, kp.x, kp.y, b.z), egLen = polyLen(egPts);
          if(egPts.length >= 2 && egLen > 60) farC = walk(pointAtDist(egPts, Math.max(0, egLen - 420)));
        }
        var spots = d < 650 ? pickSpots("eg:"+b.id+":"+gk, {x:b.x, y:b.y}, 3, {rMax:120, minGap:40, see:[kp]}).filter(function(q){ var kpZ = kp.z != null ? kp.z : visFloorAt(kp.x, kp.y, b.z); return hasLOS(q.x, q.y, kp.x, kp.y, q.z != null ? q.z : visFloorAt(q.x, q.y, b.z), kpZ) && pathLenTo(b, q.x, q.y) <= maxPathLim; }) : [];
        if(!spots.length){
          spots = pickSpots("egf:"+b.id+":"+gk, farC || {x:b.x, y:b.y}, 3, {rMax:200, minGap:40, see:[kp]})
            .filter(function(q){ return pathLenTo(b, q.x, q.y) <= maxPathLim; });
          if(!spots.length && farC) spots = [farC];
        }
        huntSetEgC(b, {gk:gk, round:roundNum, spot:spots[0], look:{x:kp.x, y:kp.y}});
      }
      if(BAL.egPair && egWaitPartner(b, mine, kp)) return;
      if(b._egC && b._egC.spot){ var rE = intentProposeTask(b, b._egC.spot, b._egC.look, true, "endhunt"); if(!rE.ok && rE.why === "нет пути") huntSetEgC(b, null); }
    });
  });
}
// ---- смок на пути: ждать или пушить ----
// Если на пути к посту стоит смок, а за ним по инфе враг — без причины в дым
// не лезут: ждут у края (до ~9с или пока дым не сойдёт). С причиной — пушат
// сквозь дым: выход T, время на исходе, ретейк/бомба на сайте у CT, добить
// последнего, или тиммейт рядом уже пушит — идут вместе.
function segPtDist(px, py, x1, y1, x2, y2){
  var dx = x2-x1, dy = y2-y1, L = dx*dx + dy*dy, t = L ? Math.max(0, Math.min(1, ((px-x1)*dx + (py-y1)*dy)/L)) : 0;
  return DM.hypot(px - (x1 + t*dx), py - (y1 + t*dy));
}
function smokePushReason(b, S){
  var tt = teamTac.T, ct = teamTac.CT, secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  if(b.post && b.post.tag === "endhunt") return "добить последнего";
  if(b.team === "T"){
    if(bomb.state === "carried" && bomb.carrier === b && secLeft < 40) return "время — надо ставить";
    if(secLeft < 30 && bomb.state !== "planted") return "время на исходе";
    if(tt && tt.phase === "execute" && b.tRole !== "lurker") return "выход";
  } else {
    if(bomb.state === "planted") return "ретейк — бомба стоит";
    if(typeof intentConstraintHas === "function" && intentConstraintHas(b, "stopPlant")) return "сбить плант";
    if(ct && ct.call && ct.call.bombSeen && ct.rot && ct.rot[b.id]) return "бомба на сайте";
    // идёт на помощь, а на сайте своих почти нет — ждать у дыма некогда
    if(ct && ct.call && ct.rot && ct.rot[b.id]){
      var sc = SITES[ct.call.site];
      var def = bots.filter(function(o){ return o.team === "CT" && o.alive && o !== b && DM.hypot(o.x-sc.x, o.y-sc.y) < 450; }).length;
      if(def === 0) return "на сайте никого — надо успеть";
    }
  }
  var mate = bots.some(function(o){ return o !== b && o.alive && o.team === b.team && o._smokePush && tick < o._smokePush.until && DM.hypot(o.x-b.x, o.y-b.y) < 220; });
  if(mate) return "пушим вместе";
  return null;
}
// (п.15 владельца 29.10: «стреляет в смок, хотя только что убил оттуда врага») сигнал про врага, который уже убит, — не повод: смерть
// видна всем в киллфиде (так же lkpTick стирает метку убитого). Раньше «видели / слышали CT1» 2,4 / 1,5 с назад держали прострел дыма
// после его смерти. Неопознанный звук («?») — не про кого-то, остаётся
function sigFoeDead(g){ var id = g && g.id; if(!id || id === "?") return false; var o = teamBot(id); return !!(o && !o.alive); }
function enemyBeyondSmoke(b, S, r){
  var sig = teamIntel[b.team].sig, ax = S.x - b.x, ay = S.y - b.y;
  for(var i=sig.length-1; i>=0; i--){
    var g = sig[i]; if(tick - g.tick > 6*TICK_HZ) break;
    if(g.type !== "spotted" && g.type !== "sound") continue;
    if(sigFoeDead(g)) continue;
    if(DM.hypot(g.x-S.x, g.y-S.y) > r + 350) continue;
    if((g.x-b.x)*ax + (g.y-b.y)*ay > 0) return true;   // по ту сторону, куда идём
  }
  var zi = bzOf(S.x, S.y); if(zi < 0) return false;
  var m = beliefZoneKnownB(b, zi); (BZ.nbr[zi]||[]).forEach(function(n){ m += 0.5*beliefZoneKnownB(b, n); });
  return m > 0.6;
}
function smokeEdgeTick(){
  var restores = [];
  if(!smokes.length && !bots.some(function(b){ return b._smokeWait; })) return restores;
  bots.forEach(function(b){
    if(!b.alive) return;
    var W = b._smokeWait;
    if(W){
      var holeOpen = !!(W.S.holeUntil && tick < W.S.holeUntil);
      var still = smokes.indexOf(W.S) >= 0 && (smokeRadiusNow(W.S) > 30 || holeOpen);
      var why = still && !holeOpen ? smokePushReason(b, W.S) : null;
      if(!still || why || tick - W.start > 9*TICK_HZ || b.state !== "patrol" || b.planting || b.defusing){
        b._smokeWait = null;
        if(still && (why || tick - W.start > 9*TICK_HZ)){ b._smokePush = {until: tick + 4*TICK_HZ, reason: why || "долго ждать нельзя"}; logEvent(b.id+": пушит в смок — "+b._smokePush.reason); }
        if(b.post && b.post.tag === "smokeWait"){ intentReleaseTask(b); if(W.want && W.want[0]) restores.push({ b: b, want: W.want, epoch: W.epoch || 0 }); }   // ожидание кончилось — отложенное восстановление после tBrain/ctBrain
        return;
      }
      // ждёт у дыма, за ним враг — HE в дым: и урон, и дыра, через которую видно
      if(b.nades && b.nades.he > 0 && !b.nadeTask && !W.heDone && tick - W.start > 20){
        if(intentProposeNade(b, "he", {x:W.S.x, y:W.S.y}, "HE в смок — разогнать", {
          now: true,
          acceptAction: { smokeWaitHe: true, voice: { key: "hesm"+b.id, senderId: b.id, txt: "кидаю HE в смок — разгоню и посмотрю" } }
        }).ok) ;   // (этап B, М4) только принятый заказ
      }
      // (v378) задача важнее ожидания (арбитр места) — ожидание снимается: бот идёт по той задаче, а не «пушит срочно»
      if(!intentProposeTask(b, W.edge, {x:W.S.x, y:W.S.y}, true, "smokeWait", { rejectAction: { kind: "smokeWaitReject", logTxt: b.id + ": ожидание у смока снято — задача важнее" } }).ok){ b._smokeWait = null; logEvent(b.id+": ожидание у смока снято — задача важнее"); }
      return;
    }
    if(b.state !== "patrol" || !b.post || b.atPost || b.planting || b.defusing || b._sawEnemy) return;
    if(b._smokePush && tick < b._smokePush.until) return;
    if(!taskCanSet(b, "smokeWait")) return;   // (v378) идёт по задаче важнее ожидания — арбитр места
    var px = b.post.x, py = b.post.y;
    var bEzE = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
    var pEzE = (b.post.z != null ? b.post.z : visFloorAt(px, py, b.z)) + VIS_EYE.stand;
    for(var i=0;i<smokes.length;i++){
      var S = smokes[i], r = smokeRadiusNow(S); if(r < 30) continue;
      if(typeof smokeSegHit3D === "function" && !smokeSegHit3D(S, r*0.9, b.x, b.y, bEzE, px, py, pEzE, false)) continue;
      var dS = DM.hypot(S.x-b.x, S.y-b.y);
      if(dS < r + 5 || dS > r + 140) continue;                     // уже в дыму / ещё далеко
      if((S.x-b.x)*(px-b.x) + (S.y-b.y)*(py-b.y) <= 0) continue;    // дым не впереди
      if(segPtDist(S.x, S.y, b.x, b.y, px, py) > r*0.9) continue;    // путь его не пересекает
      if(DM.hypot(px-S.x, py-S.y) < r) continue;                   // пост прямо в дыму — не наш случай
      var why2 = smokePushReason(b, S);
      if(why2){
        b._smokePush = {until: tick + 4*TICK_HZ, reason: why2};
        if(b._smokeLog !== S.born){ b._smokeLog = S.born; logEvent(b.id+": пушит в смок — "+why2); }
        return;
      }
      if(!enemyBeyondSmoke(b, S, r)) return;                        // за дымом никого — просто идёт
      var ux = (b.x-S.x)/dS, uy = (b.y-S.y)/dS;
      var edge = walk({x: S.x + ux*(r+45), y: S.y + uy*(r+45)});
      b._smokeWait = {S:S, start:tick, edge:edge, want:[{x:px, y:py}, b.post.look, b.post.hold, b.post.tag], epoch: teamTac[b.team] ? teamTac[b.team].planEpoch : 0};
      if(b._smokeLog !== -S.born){ b._smokeLog = -S.born; logEvent(b.id+": ждёт у смока — за ним враг, причины лезть нет"); }
      if(!intentProposeTask(b, edge, {x:S.x, y:S.y}, true, "smokeWait", { rejectAction: { kind: "smokeWaitReject" } }).ok) b._smokeWait = null;
      return;
    }
  });
  return restores;
}
function smokeEdgeRestore(list){
  if(!list || !list.length || roundState !== "live") return;
  for(var i = 0; i < list.length; i++){
    var it = list[i], b = it.b, w = it.want;
    if(!b || !b.alive || b.post || !w || !w[0]) continue;
    var tt = teamTac[b.team];
    if(it.epoch && tt && tt.planEpoch !== it.epoch && taskProp(w[3], "epochBound")) continue;
    var rSm = intentProposeTask(b, w[0], w[1], w[2], w[3]);
    if(!rSm.ok && rSm.why === "нет пути") intentDropRoute(b);
  }
}
// (v343, отметка владельца: zont1x спрыгнул с B Apps в 150 ед. от kyousuke, тот слышал, но остался на посту и не выпикнул)
// CT услышал приземление ОДНОГО врага рядом (≤ LAND_PUNISH_R ед. карты, свежее LAND_PUNISH_FRESH с), не видит его, HP ≥ 50 —
// выходит на точку приземления (до LAND_PUNISH_SEC с; увидел — дальше обычный бой). Выходит не каждый: вероятность — агрессия
// из профиля. Источника с числами нет — все числа проектные (приземлившийся в CS2 первые мгновения стреляет неточно)
var LAND_PUNISH_R = 250, LAND_PUNISH_FRESH = 1.5, LAND_PUNISH_SEC = 4;
function ctLandPunish(b){
  var P = b._lp;
  if(P && (P.round !== roundNum || tick > P.until || b._sawEnemy)){ b._lp = null; P = null; }
  if(P){ if(intentProposeTask(b, P.pt, P.pt, true, "repos:land").ok) return true; b._lp = null; return false; }   // (v547) отказали (задача важнее) — не «сделал»: мозг идёт дальше
  var h = b.heardSound;
  if(!h || !h.land || h.team === b.team || tick - h.tick > LAND_PUNISH_FRESH*TICK_HZ || b._lpDone === h.tick) return false;
  b._lpDone = h.tick;
  if(DM.hypot(h.x-b.x, h.y-b.y) > LAND_PUNISH_R || hasLOS(b.x, b.y, h.x, h.y, b.z) || b.hp < 50) return false;
  // один: другого известного врага рядом с точкой команда не знает (свежая инфа за 3 с; безымянный звук — тот же игрок)
  var others = (teamIntel.CT && teamIntel.CT.sig || []).filter(function(q){ return q && q.x != null && q.id && q.id !== "?" && q.id !== h.src && tick - q.tick < 3*TICK_HZ && DM.hypot(q.x-h.x, q.y-h.y) < 400; }).length;
  if(others) return false;
  var go = hashRand(h.tick*13 + b.id.charCodeAt(b.id.length-1)*7 + roundNum) < (b.prof ? prof(b, "aggr") : 0.5);
  if(!go) return false;
  b._lp = {round: roundNum, pt: {x:h.x, y:h.y}, until: tick + LAND_PUNISH_SEC*TICK_HZ};
  if(!intentProposeTask(b, b._lp.pt, b._lp.pt, true, "repos:land").ok){ b._lp = null; return false; }
  voiceLog("CT", "lp"+b.id+h.tick, b.id, "спрыгнул один — "+calloutName(h.x, h.y)+", выхожу на него");
  return true;
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function huntSetEgC(bot, value){ return bot._egC = value; }
function endgameRoundReset(b){ b._smokeWait = 0; }
