// [хозяева: npBought, npCanUse, npUse, npZoneOf, teamNadePlan, teamNadeTopUp] ======================= КОМАНДНЫЙ ПЛАН ГРАНАТ (v428, PRINCIPLES М160) =======================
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
// Навигационная длина пути между двумя точками карты с локальным мемо на время планирования
function npNavDistPts(p1, p2, team, memo){
  if(!p1 || !p2) return Infinity;
  var d0 = DM.hypot(p1.x - p2.x, p1.y - p2.y);
  var z1 = p1.z != null ? p1.z : (typeof visFloorAt === "function" ? visFloorAt(p1.x, p1.y, 0) : 0);
  var z2 = p2.z != null ? p2.z : (typeof visFloorAt === "function" ? visFloorAt(p2.x, p2.y, z1) : 0);
  if(d0 <= 32 && Math.abs(z1 - z2) <= 48) return d0;
  var mk = (team || "") + "|" + Math.round(p1.x) + "," + Math.round(p1.y) + "," + Math.round(z1) + ">" + Math.round(p2.x) + "," + Math.round(p2.y) + "," + Math.round(z2);
  if(memo && memo[mk] !== undefined) return memo[mk];
  var wp = typeof buildWaypointPath === "function" ? buildWaypointPath(p1.x, p1.y, z1, p2.x, p2.y, z2, team || "T") : null;
  var res = Infinity;
  if(wp && wp.length){
    res = 0;
    var cx = p1.x, cy = p1.y;
    for(var wi = 0; wi < wp.length; wi++){
      res += DM.hypot(wp[wi][0] - cx, wp[wi][1] - cy);
      cx = wp[wi][0]; cy = wp[wi][1];
    }
  }
  if(memo) memo[mk] = res;
  return res;
}
function npBotStagePt(b, tt){
  var tac = tt && tt.tac, site = (tt && tt.site) || (tac && tac.site);
  if(!site || !SITES[site]) return b ? {x: b.x, y: b.y, z: b.z} : null;
  if(b && b.tRole === "lurker"){
    var oth = site === "A" ? "B" : "A";
    return SITES[oth] || SITES[site];
  }
  var groups = (tac && tac.groups) || [];
  var G = b ? groups.filter(function(g){ return g && g.roles && g.roles.indexOf(b.tRole) >= 0; })[0] : null;
  if(G && G.stage){
    if(G.stage === "TMID") return (GEO && (GEO.tMid || GEO.mid)) || SITES[site];
    if(typeof zonePoint === "function"){
      var zp = zonePoint(G.stage, SITES[site]);
      if(zp) return zp;
    }
  }
  if(tac && tac.style === "split" && b){
    if(b.tRole === "entry" || b.tRole === "igl") return (GEO[site] && GEO[site].tEntry) || SITES[site];
    return (GEO && (GEO.tMid || GEO.mid)) || SITES[site];
  }
  return (GEO[site] && GEO[site].tStage) || (GEO[site] && GEO[site].tEntry) || SITES[site];
}
// план гранат команды команды на раунд: сколько — MAP.pro.nadesBy[team][rt]; каждая граната — момент и зона по долям про (MAP.nadeplan);
// её покупает боец этой зоны / крыла (меньше гранат в плане, больше денег), в зоне некому — кому угодно, тогда и зона — его.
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
  // Согласование с выбранной тактикой T / комбо выхода (comboIntent): целевой сайт получает гранаты плана + резерв и пространственные слоты
  var dMemo = {}, wingCount = 0;
  var targetSite = team === "T" && teamTac.T && teamTac.T.site;
  var intent = team === "T" && teamTac.T && teamTac.T.comboIntent;
  if(team === "T" && targetSite){
    var needObj = (intent && intent.needed) || null;
    var needSm = needObj ? (needObj.smoke || 0) : (rt === "eco" ? 0 : (rt === "full" ? 2 : 1));
    var needFl = needObj ? (needObj.flash || 0) : (rt === "eco" ? 0 : (rt === "full" ? 2 : 1));
    var needMol = needObj ? (needObj.molly || 0) : 0;
    var needHe = needObj ? (needObj.he || 0) : 0;
    var combosT = typeof naiCombosBy === "function" ? naiCombosBy("T", targetSite, tac && tac.id) : [];
    if(!needObj && rt === "full" && combosT.length){
      var maxFullSm = 0;
      combosT.forEach(function(cb){
        if(!cb || !cb.slots) return;
        if(cb.tier === "full" || cb.slots.length >= 3){
          var cnt = cb.slots.filter(function(s){ return s.type === "smoke"; }).length;
          if(cnt > maxFullSm) maxFullSm = cnt;
        }
      });
      if(maxFullSm > needSm) needSm = maxFullSm;
    }
    var ensureTacNade = function(nType, needN){
      if(rt === "eco"){
        for(var we = 0; we < want.length; we++){
          var sameTpE = isFireNade(nType) ? isFireNade(want[we].t) : want[we].t === nType;
          if(sameTpE && want[we].m !== "fake" && (want[we].z !== targetSite || want[we].m !== "exec")){
            want[we] = {t: want[we].t, m: "exec", z: targetSite};
          }
        }
        return;
      }
      if(needN <= 0) return;
      var sameTp = function(x){ return isFireNade(nType) ? isFireNade(x) : x === nType; };
      var haveTarget = want.filter(function(x){ return sameTp(x.t) && x.z === targetSite && x.m === "exec"; }).length;
      if(haveTarget >= needN) return;
      for(var wi = 0; wi < want.length && haveTarget < needN; wi++){
        if(sameTp(want[wi].t) && want[wi].m !== "fake" && (want[wi].z !== targetSite || want[wi].m !== "exec")){
          want[wi] = {t: want[wi].t, m: "exec", z: targetSite}; haveTarget++;
        }
      }
      while(haveTarget < needN && !(rt === "pistol" && want.length >= 4)){
        want.push({t: nType, m: "exec", z: targetSite});
        haveTarget++;
      }
    };
    ensureTacNade("smoke", needSm);
    ensureTacNade("molly", needMol);
    ensureTacNade("flash", needFl);
    ensureTacNade("he", needHe);
    // Привязываем конкретные слоты комбо (с их from, триггером insta/exec и comboSlotIdx) и считаем крылья для выбора исполнителей
    if(intent && Array.isArray(intent.slots) && intent.slots.length){
      var slotClusters = [];
      var spOrigin = team === "CT" ? (typeof CT_SPAWN !== "undefined" ? CT_SPAWN : null) : (typeof T_SPAWN !== "undefined" ? T_SPAWN : null);
      intent.slots.forEach(function(sl, idx){
        if(!sl) return;
        var sTp = isFireNade(sl.type) ? "molly" : sl.type;
        var luSl = typeof naiLineupById === "function" ? naiLineupById(sl.naiId || sl.lid) : null;
        var isInstaSl = !!(luSl && luSl.trigger === "insta") || !!(sl.trigger === "insta") || !!(sl.from && spOrigin && DM.hypot(sl.from.x - spOrigin.x, sl.from.y - spOrigin.y) < 380);
        var slMoment = isInstaSl ? "now" : "exec";
        var matchTp = function(x){ return isFireNade(sTp) ? isFireNade(x) : x === sTp; };
        var hitIdx = -1;
        for(var wi3 = 0; wi3 < want.length; wi3++){
          if(want[wi3].comboSlotIdx == null && matchTp(want[wi3].t) && want[wi3].m === slMoment && want[wi3].z === targetSite){ hitIdx = wi3; break; }
        }
        if(hitIdx < 0){
          for(var wi4 = 0; wi4 < want.length; wi4++){
            if(want[wi4].comboSlotIdx == null && matchTp(want[wi4].t) && want[wi4].m !== "fake"){ hitIdx = wi4; break; }
          }
        }
        var hit = {
          t: hitIdx >= 0 ? want[hitIdx].t : sTp, m: slMoment, z: targetSite,
          from: sl.from ? {x: sl.from.x, y: sl.from.y, z: sl.from.z} : null,
          dest: sl.dest || "", comboSlotIdx: idx, isInsta: isInstaSl,
          luId: (luSl && (luSl.naiId || luSl.id)) || sl.naiId || sl.lid || null
        };
        if(isInstaSl) sl.trigger = "insta";
        if(hitIdx >= 0) want[hitIdx] = hit; else want.push(hit);
        if(sl.from && !isInstaSl){
          var placed = false;
          for(var ci = 0; ci < slotClusters.length; ci++){
            if(npNavDistPts(slotClusters[ci][0].from, sl.from, team, dMemo) <= 620){ slotClusters[ci].push(sl); placed = true; break; }
          }
          if(!placed) slotClusters.push([sl]);
        }
      });
      wingCount = slotClusters.length;
    }
    if(rt === "full"){
      // Сохранение рационального резерва на постплант/повторный выход, не сжимая слоты самой комбинации
      var smExecList = want.filter(function(x){ return x.t === "smoke" && x.m === "exec" && x.comboSlotIdx == null; });
      if(smExecList.length > Math.max(0, needSm - want.filter(function(x){ return x.t === "smoke" && x.comboSlotIdx != null; }).length)){
        smExecList[smExecList.length - 1].m = "postplant";
      }
      var hasPpMol = want.some(function(x){ return x.m === "postplant" && isFireNade(x.t); });
      if(!hasPpMol){
        for(var wi2 = want.length - 1; wi2 >= 0; wi2--){
          if(want[wi2].comboSlotIdx == null && isFireNade(want[wi2].t) && want[wi2].m !== "fake" && want[wi2].m !== "exec"){
            want[wi2] = {t: want[wi2].t, m: "postplant", z: targetSite}; hasPpMol = true; break;
          }
        }
      }
    }
  }
  // Слоты комбо (сначала insta со спавна, затем пространственные exec) и резервы
  var wantPrio = function(it){
    var slotP = it.isInsta ? -2 : (it.comboSlotIdx != null ? 0 : 10);
    var tpP = (it.m === "exec" ? (it.t === "smoke" ? 0 : 1) : it.m === "fake" ? 2 : 3);
    return slotP + tpP;
  };
  want.sort(function(a, c){ return wantPrio(a) - wantPrio(c); });
  var ps = bots.filter(function(o){ return o.team === team; }), zone = {}, plan = {}, items = {}, cost = {}, carry = {}, minGear = {}, freeBud = {}, botFroms = {};
  var stagePt = {};
  var nextInc = typeof nextLossIncome === "function" ? nextLossIncome(team) : 1400;
  var bonusHalf = !!(E && E.bonus);
  ps.forEach(function(o){
    zone[o.id] = npZoneOf(o);
    if(team === "T" && teamTac.T) stagePt[o.id] = npBotStagePt(o, teamTac.T);
    carry[o.id] = {
      smoke: (o.nades && o.nades.smoke) || 0,
      flash: (o.nades && o.nades.flash) || 0,
      molly: typeof fireNadeCount === "function" ? fireNadeCount(o.nades) : 0,
      he: (o.nades && o.nades.he) || 0
    };
    var hpA = typeof armorHpOf === "function" ? armorHpOf(o) : (o.armor ? 100 : 0);
    var curT = o.primary && WEAPONS[o.primary] ? WEAPONS[o.primary].tier : -1;
    var mg = 0;
    if(rt === "full"){
      if(curT < 5) mg += WEAPONS[team === "CT" ? "FAMAS" : "GALIL"].price;
      if(hpA < ARMOR_REBUY.tight) mg += ARMOR_PRICE;
    } else if(rt === "force"){
      if(curT < 4) mg += (typeof smgFor === "function" ? smgFor(team, o).price : 1250);
      if(hpA < ARMOR_REBUY.force) mg += ARMOR_PRICE;
    } else if(rt === "half" && !bonusHalf){
      mg = Math.max(0, fullNeed(o) - nextInc);
    }
    minGear[o.id] = mg;
    freeBud[o.id] = rt === "full" ? (o.money - fullNeed(o)) : (o.money - mg);
  });
  var cap = rt === "pistol" ? function(o){ return 800; } : function(o){ return Math.max(0, o.money - (minGear[o.id]||0)); };
  var pistolMaxHolders = rt === "pistol" ? Math.max(2, Math.min(3, Math.max(wingCount, Math.ceil(want.length / 2)))) : 5;
  var pistolPrio = team === "T" ? {support: 0, igl: 1, lurker: 2, awp: 3, entry: 4} : {rotator: 0, roamer: 1, mid: 2, anchorA: 3, anchorB: 4};
  var spawnD = {};
  want.forEach(function(it){
    var pr = nadePrice(it.t, team), slotKey = isFireNade(it.t) ? "molly" : it.t;
    var effectivePrice = function(o){ return (carry[o.id][slotKey] || 0) > 0 ? 0 : pr; };
    var fitsBase = function(o, checkWing){
      var have = plan[o.id] || [];
      var maxSlots = rt === "pistol" ? 3 : 4;
      if(rt === "pistol" && !have.length && Object.keys(plan).length >= pistolMaxHolders) return false;
      if(checkWing && it.from && botFroms[o.id] && botFroms[o.id].length){
        var legSpd = Math.max(1, SPEED * (typeof weaponSpeedMul === "function" ? weaponSpeedMul(o) : 0.9));
        if(botFroms[o.id].some(function(pf){ var nd = npNavDistPts(pf, it.from, team, dMemo); return !isFinite(nd) || nd > 450 || (nd / legSpd) > 3.6; })) return false;
      }
      return (cost[o.id]||0) + effectivePrice(o) <= cap(o) && have.length < maxSlots && have.filter(function(x){ return isFireNade(it.t) ? isFireNade(x) : x === it.t; }).length < (it.t === "flash" ? 2 : 1);
    };
    var ok = ps.filter(function(o){ return fitsBase(o, true); });
    if(!ok.length && it.from && it.comboSlotIdx == null) ok = ps.filter(function(o){ return fitsBase(o, false); });
    if(it.isInsta && it.from){
      ps.forEach(function(o){ spawnD[o.id] = DM.hypot(o.x - it.from.x, o.y - it.from.y); });
      // На инста-спавн берем того, кто реально заспавнился на этой точке (<= 64u), иначе исключаем люрка
      var atInsta = ok.filter(function(o){ return spawnD[o.id] <= 64; });
      if(atInsta.length) ok = atInsta;
      else {
        var nonLurkI = ok.filter(function(o){ return o.tRole !== "lurker"; });
        if(nonLurkI.length) ok = nonLurkI;
      }
    } else if(team === "T" && it.m === "exec"){
      var nonLurk = ok.filter(function(o){ return o.tRole !== "lurker"; });
      if(nonLurk.length) ok = nonLurk;
      if(it.t !== "flash"){
        var nonEntry = ok.filter(function(o){ return o.tRole !== "entry"; });
        if(nonEntry.length) ok = nonEntry;
      }
    }
    var stageD = {}, minSd = Infinity;
    if(it.from && !it.isInsta && team === "T" && teamTac.T){
      ok.forEach(function(o){
        var sd = npNavDistPts(stagePt[o.id], it.from, "T", dMemo);
        stageD[o.id] = sd;
        if(sd < minSd) minSd = sd;
      });
    }
    var inZ = it.isInsta ? ok : ok.filter(function(o){ return !it.z || zone[o.id] === it.z; }), pool = inZ.length ? inZ : ok;
    if(!pool.length) return;
    if(it.from && !it.isInsta && team === "T" && teamTac.T && isFinite(minSd)){
      var nearWing = pool.filter(function(o){ return stageD[o.id] <= Math.max(450, minSd + 180); });
      if(nearWing.length) pool = nearWing;
    }
    pool.sort(function(a, c){
      if(it.isInsta && it.from){
        var sa = spawnD[a.id] != null ? spawnD[a.id] : 9999, sc = spawnD[c.id] != null ? spawnD[c.id] : 9999;
        var ba = sa <= 64 ? 0 : (sa <= 240 ? 1 : 2), bc = sc <= 64 ? 0 : (sc <= 240 ? 1 : 2);
        if(ba !== bc) return ba - bc;
        if(Math.abs(sa - sc) > 16) return sa - sc;
      }
      if(it.from && !it.isInsta && team === "T" && isFinite(minSd)){
        var wa = stageD[a.id] <= 450 ? 0 : 1, wc = stageD[c.id] <= 450 ? 0 : 1;
        if(wa !== wc) return wa - wc;
      }
      if(rt === "pistol"){
        var la = (plan[a.id]||[]).length, lc = (plan[c.id]||[]).length;
        var ah = la ? 0 : 1, ch = lc ? 0 : 1;
        if(ah !== ch) return ah - ch;
        if(la !== lc) return la - lc;
        var pa = pistolPrio[a.tRole] != null ? pistolPrio[a.tRole] : 5, pc = pistolPrio[c.tRole] != null ? pistolPrio[c.tRole] : 5;
        if(pa !== pc) return pa - pc;
        return (isFinite(stageD[a.id]) && isFinite(stageD[c.id])) ? (stageD[a.id] - stageD[c.id]) : 0;
      }
      var af = (freeBud[a.id] - (cost[a.id]||0) >= effectivePrice(a)) ? 0 : 1;
      var cf = (freeBud[c.id] - (cost[c.id]||0) >= effectivePrice(c)) ? 0 : 1;
      if(af !== cf) return af - cf;
      var lenDiff = (plan[a.id]||[]).length - (plan[c.id]||[]).length;
      if(lenDiff) return lenDiff;
      if(it.from && isFinite(stageD[a.id]) && isFinite(stageD[c.id]) && Math.abs(stageD[a.id] - stageD[c.id]) > 140){
        return stageD[a.id] - stageD[c.id];
      }
      return (freeBud[c.id] - (cost[c.id]||0)) - (freeBud[a.id] - (cost[a.id]||0));
    });
    var o = pool[0], ep = effectivePrice(o);
    if(ep === 0) carry[o.id][slotKey]--;
    (plan[o.id] = plan[o.id] || []).push(it.t); (items[o.id] = items[o.id] || []).push({t:it.t, m:it.m, z:it.z || zone[o.id], isInsta:!!it.isInsta});
    cost[o.id] = (cost[o.id]||0) + ep;
    if(it.from){ (botFroms[o.id] = botFroms[o.id] || []).push(it.from); }
    if(it.comboSlotIdx != null && intent && intent.slots && intent.slots[it.comboSlotIdx]){
      intent.slots[it.comboSlotIdx].plannedOwner = o.id;
      if(it.isInsta) intent.slots[it.comboSlotIdx].trigger = "insta";
    }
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
    var ks = Object.keys(G); ks.forEach(function(k){ tot += G[k]; }); if(!tot) return;
    var r = hr(300 + gi++) * tot, pick = ks[ks.length-1];
    for(var i = 0; i < ks.length; i++){ r -= G[ks[i]]; if(r <= 0){ pick = ks[i]; break; } }
    it.lu = pick; taken[pick] = 1;
  }); });
  E._tnp = {k:key, plan:plan, items:items};
  return plan;
}
// (v429) лайнап этой группы запланирован командой на раунд — у кого-то из живых граната с этой целью
// (v511) есть ли у карты лайнап про T со смоком выхода на сайт (тогда смоки выхода — только из лайнапов, 420)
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
function npResolveExtra(b, t){
  var fire = isFireNade(t), defM = "now", defZ = npZoneOf(b);
  if(b.team === "T"){
    var tt = teamTac.T, site = tt && tt.site, rush = tt && tt.tac && tt.tac.style === "rush";
    if(site && !rush && b.tRole !== "lurker"){
      var execSm = 0, execFl = 0, execFire = 0, ppFire = 0;
      bots.forEach(function(o){
        if(o.team !== b.team) return;
        if(!o.alive || o.tRole === "lurker") return;
        (o._nplan || []).forEach(function(it){
          if(it.m === "exec"){
            if(it.t === "smoke") execSm++;
            else if(it.t === "flash") execFl++;
            else if(isFireNade(it.t)) execFire++;
          } else if(it.m === "postplant" && isFireNade(it.t)) ppFire++;
        });
      });
      if(t === "smoke" && execSm < 2){ defM = "exec"; defZ = site; }
      else if(t === "flash" && execFl < 2){ defM = "exec"; defZ = site; }
      else if(fire && execFire < 1){ defM = "exec"; defZ = site; }
      else if(fire && ppFire < 1){ defM = "postplant"; defZ = site; }
    }
  } else {
    var hasNow = (b._nplan || []).some(function(it){ return it.m === "now"; });
    var hasCall = (b._nplan || []).some(function(it){ return it.m === "call"; });
    if(hasNow) defM = hasCall ? "retake" : "call";
  }
  return {t: t, m: defM, z: defZ};
}
// перед закупом: гранаты, оставшиеся с прошлого раунда, привязываются к резерву команды или умному дефолту
function npRoundStart(b){
  b._nplan = [];
  if(!b.nades) return;
  ["smoke","flash","molly","inc","he"].forEach(function(t){
    for(var i = 0; i < (b.nades[t]||0); i++) npBought(b, t, true);
  });
}
// куплена граната t — у бойца появляется запись плана (момент и зона); не из плана — распределяется под тактический момент, а не слепо в "now"
function npBought(b, t, fromCarry){
  var bt = fromCarry ? roundStartTick : tick;
  var E = teamEco[b.team] || {}, cur = E._tnp && E._tnp.k.indexOf(matchNum+":"+roundNum+":") === 0;
  var L = (cur && E._tnp.items && E._tnp.items[b.id]) || [], i, fire = isFireNade(t);   // (v429) только план этого раунда (после смены сторон висел прошлый)
  for(i = 0; i < L.length; i++) if((L[i].t === t || (fire && isFireNade(L[i].t))) && !L[i].got){ L[i].got = true; (b._nplan = b._nplan || []).push({t:t, m:L[i].m, z:L[i].z, lu:L[i].lu, isInsta:!!L[i].isInsta, boughtAt: bt}); return; }
  var ex = npResolveExtra(b, t); ex.boughtAt = bt;
  (b._nplan = b._nplan || []).push(ex);
}
function npPickup(b, t){
  if(!b || !t) return;
  (b._nplan = b._nplan || []).push({ t: t, m: "now", z: null, lu: null, boughtAt: tick });
}
function teamNadeTopUp(team, type){
  if(team !== "T" || type === "eco") return 0;
  var tt = teamTac.T, site = tt && tt.site;
  if(!site || (tt.tac && tt.tac.style === "rush")) return 0;
  var needSm = type === "full" ? 2 : 1, needFl = 1, extraSpent = 0;
  var attackers = bots.filter(function(o){
    if(o.team !== team) return false;
    return o.alive && o.tRole !== "lurker";
  });
  var countExec = function(tp){
    var n = 0;
    attackers.forEach(function(o){ (o._nplan || []).forEach(function(it){ if(it.t === tp && it.m === "exec") n++; }); });
    return n;
  };
  // 1. Гарантируем минимальный резерв exec-смоков (конвертация m:"now" -> докуп)
  var smHave = countExec("smoke");
  if(smHave < needSm){
    attackers.slice().sort(function(a, c){
      var pa = (a.tRole === "support" || a.tRole === "igl") ? 0 : 1;
      var pc = (c.tRole === "support" || c.tRole === "igl") ? 0 : 1;
      return pa - pc;
    }).forEach(function(o){
      if(smHave >= needSm) return;
      var npArr = o._nplan || [];
      for(var ni = 0; ni < npArr.length && smHave < needSm; ni++){
        if(npArr[ni].t === "smoke" && npArr[ni].m === "now" && !npArr[ni].isInsta){ npArr[ni] = {t: npArr[ni].t, m: "exec", z: site, lu: null}; smHave++; }
      }
    });
  }
  var keepMin = type === "half" && !(teamEco[team] && teamEco[team].bonus) ? function(o){ return Math.max(0, fullNeed(o) - nextLossIncome(team)); } : function(){ return 0; };
  var buyExtra = function(nt, needCount, haveCount){
    var pr = nadePrice(nt, team);
    var cands = attackers.slice().sort(function(a, c){
      var pa = (a.tRole === "support" || a.tRole === "igl") ? 0 : 1;
      var pc = (c.tRole === "support" || c.tRole === "igl") ? 0 : 1;
      return (pa - pc) || (c.money - a.money);
    });
    for(var i = 0; i < cands.length && haveCount < needCount; i++){
      var o = cands[i];
      if(!o.nades) nadeSetNades(o, emptyNades());
      var slotOk = nt === "flash" ? o.nades.flash < 2 : o.nades[nt] < 1;
      if(!slotOk || nadeTotalCount(o.nades) >= 4 || o.money - pr < keepMin(o) || o.money < pr) continue;
      economySetMoney(o, o.money - pr);
      nadeChangeStock(o.nades, nt, 1);
      (o._nplan = o._nplan || []).push({t: nt, m: "exec", z: site});
      extraSpent += pr;
      haveCount++;
    }
    return haveCount;
  };
  if(smHave < needSm) smHave = buyExtra("smoke", needSm, smHave);
  var flHave = countExec("flash");
  if(flHave < needFl){
    attackers.forEach(function(o){
      if(flHave >= needFl) return;
      var npArr = o._nplan || [];
      for(var ni = 0; ni < npArr.length && flHave < needFl; ni++){
        if(npArr[ni].t === "flash" && npArr[ni].m === "now"){ npArr[ni] = {t: npArr[ni].t, m: "exec", z: site, lu: null}; flHave++; }
      }
    });
    if(flHave < needFl) buyExtra("flash", needFl, flHave);
  }
  return extraSpent;
}
// можно ли бойцу кинуть гранату t на момент m в зону z (z = null — зона не важна): есть граната, отложенная не на более поздний
// момент (и в своей зоне, если зона задана); последний живой — что угодно; граната вне плана (подобрал) — свободна
function npCanUse(b, t, m, z, luGrp){
  var fire = isFireNade(t);
  if(aliveCount(b.team) === 1) return true;
  if(b.team === "T" && luGrp !== "*" && !(bomb && bomb.state === "planted") && b.state !== "retreat"){
    var ttN = typeof teamTac !== "undefined" ? teamTac.T : null;
    var comboHasUnthrown = !!(typeof EXU !== "undefined" && EXU && EXU.items && Object.keys(EXU.items).some(function(ek){
      var it = EXU.items[ek];
      return it && it.comboId && it.state === "assigned" && (fire ? isFireNade(it.type) : it.type === t);
    }));
    var exAgeNp = (ttN && ttN.execStart != null) ? (tick - ttN.execStart) : 0;
    var comboLive = !!(ttN && ttN.comboIntent && ttN.comboIntent.comboId && (!ttN.comboIntent.site || ttN.comboIntent.site === ttN.site) &&
      (ttN.phase === "setup" || comboHasUnthrown || (ttN.phase === "execute" && exAgeNp <= 7 * TICK_HZ)));
    if(comboLive && m !== "postplant" && m !== "fake" && luGrp !== "insta"){
      var cKey = fire ? "molly" : t;
      var intentNeed = (ttN.comboIntent.needed && ttN.comboIntent.needed[cKey]) || 0;
      var planSlots = (ttN._execPlan && Array.isArray(ttN._execPlan.slots) && ttN._execPlan.slots.length) ? ttN._execPlan.slots : (ttN.comboIntent.slots || []);
      var activeNeed = 0, botReserved = 0, spentCombo = 0;
      if(planSlots.length){
        planSlots.forEach(function(sl){
          if(!sl) return;
          var sKey = isFireNade(sl.type) ? "molly" : sl.type;
          if(sKey !== cKey) return;
          if(sl.status === "thrown" || sl.status === "effect" || sl.status === "flying" || sl.thrownTick != null){ spentCombo++; return; }
          if(sl.status === "failed" || sl.status === "cancelled") return;
          activeNeed++;
          if(sl.owner === b.id || sl.plannedOwner === b.id) botReserved++;
        });
      }
      var resNeed = Math.max(activeNeed, Math.max(0, intentNeed - spentCombo));
      if(resNeed > 0){
        var bHave = fire ? (typeof fireNadeCount === "function" ? fireNadeCount(b.nades) : 0) : ((b.nades && b.nades[t]) || 0);
        if(botReserved > 0 && bHave <= botReserved) return false;
        var teamHave = 0;
        bots.forEach(function(o){
          if(o.alive && o.team === b.team && o.tRole !== "lurker" && o.nades){
            teamHave += fire ? (typeof fireNadeCount === "function" ? fireNadeCount(o.nades) : 0) : (o.nades[t] || 0);
          }
        });
        if(teamHave <= resNeed) return false;
      }
    }
  }
  var L = (b._nplan || []).filter(function(it){ return fire ? isFireNade(it.t) : it.t === t; });
  if(!L.length) return true;
  var O = NP_ORDER[b.team];
  // (Г3, 04.11, разбор отметок п.9: T3 бросил запланированный смок Connector «себе» в бою — цель осталась без хозяина, её отдали лёркеру
  // за 1300 ед.) граната, закреплённая за целью лайнапа (lu), до конца своего момента — только для этой цели (её кидает лайнап, 390)
  return L.some(function(it){ return (O[it.m] <= O[m] || luGrp === "insta") && (!z || !it.z || it.z === z || luGrp === "*" || luGrp === "insta") && !(it.lu && luGrp !== "*" && luGrp !== "insta" && (!luGrp || it.lu !== luGrp) && O[it.m] === O[m] && npLuOpen(it.lu)); });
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
  if(L0.team === "T" && L0.trigger === "exec") return !teamTac.T || teamTac.T.phase !== "execute" || teamTac.T.execStart == null || (tick - teamTac.T.execStart) < Math.round(1.5 * TICK_HZ);
  return true;
}
// почему нельзя — для лога: на какой момент она отложена
function npWhyNot(b, t){ var fire = isFireNade(t); var it = (b._nplan || []).filter(function(q){ return fire ? isFireNade(q.t) : q.t === t; })[0]; return it ? "бережёт на «"+(NP_LABEL[it.m] || it.m)+"»" : ""; }
// граната брошена — запись плана снята: той, что на этот момент, иначе самой ранней из доступных
function npUse(b, t, m, lu){
  var L = b._nplan || [], O = NP_ORDER[b.team], best = -1, fire = isFireNade(t), sameT = function(q){ return fire ? isFireNade(q.t) : q.t === t; };
  // (Г3) брошен лайнап цели lu — снимается её запись; иначе — запись без цели (закреплённые за целью не тратятся на другое)
  if(lu) for(var j = 0; j < L.length; j++) if(sameT(L[j]) && L[j].lu === lu){ L.splice(j, 1); return; }
  // (00_PLAN п.7) цель lu кинул не её хозяин — граната хозяина больше не закреплена за ней (остаётся ему на свой момент)
  if(lu) bots.forEach(function(o){ if(o !== b && o.team === b.team) (o._nplan || []).forEach(function(it){ if(it.lu === lu) it.lu = null; }); });
  for(var i = 0; i < L.length; i++){ if(!sameT(L[i]) || L[i].lu) continue; if(L[i].m === m){ best = i; break; } if(O[L[i].m] <= O[m] && (best < 0 || O[L[i].m] < O[L[best].m])) best = i; }
  if(best < 0) for(i = 0; i < L.length; i++){ if(!sameT(L[i])) continue; if(L[i].m === m){ best = i; break; } if(O[L[i].m] <= O[m] && (best < 0 || O[L[i].m] < O[L[best].m])) best = i; }
  if(best < 0) for(i = 0; i < L.length; i++) if(sameT(L[i])){ best = i; break; }
  if(best >= 0) L.splice(best, 1);
}
