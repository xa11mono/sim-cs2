// [хозяева: npBought, npCanUse, npUse, npZoneOf, teamNadePlan, teamNadeTopUp, utilityCoordTick] ======================= КОМАНДНЫЙ ПЛАН ГРАНАТ (v428, PRINCIPLES М160) =======================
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
    return q && tick - q.tick <= SITE_SEEN_SEC*TICK_HZ && hasLOS(q.x, q.y, F.x, F.y, q.z != null ? q.z : visFloorAt(q.x, q.y), F.z != null ? F.z : visFloorAt(F.x, F.y)); }); };
  var LU = proLineups().filter(function(L){ return L.team === b.team && L.type === type && DM.hypot(L.to.x-pt.x, L.to.y-pt.y) <= lim; });
  var C = [];
  bots.forEach(function(o){
    if(o === b || !o.alive || o.team !== b.team || !o.nades || !(o.nades[type] > 0) || o.nadeTask || o._sawEnemy || (o.state !== "patrol" && o.state !== "hold") || o.planting || o.defusing) return;
    if(!taskCanSet(o, "lineup") || !npCanUse(o, type, npMomentNow(o), null)) return;
    if(seenBy(o) || (o.post && seenBy(o.post))) return;
    var oz0 = o.z != null ? o.z : visFloorAt(o.x, o.y), pz0 = pt.z != null ? pt.z : visFloorAt(pt.x, pt.y);
    var sameLvlFl = Math.abs(oz0 - pz0) <= 140;
    var coveredNoLos = typeof nadeCovered === "function" && nadeCovered(o.x, o.y) && !hasLOS(o.x, o.y, pt.x, pt.y, oz0, pz0);
    if(DM.hypot(o.x-pt.x, o.y-pt.y) <= FLASH_ASK_R && sameLvlFl && !coveredNoLos) C.push({o:o, t:fuse});
    LU.forEach(function(L){ var F = L.from, t = pathLenTo(o, F.x, F.y)/SPEED + fuse;
      if(t <= FLASH_ASK_WAIT && !luBehind(o, F) && !seenBy(F)) C.push({o:o, t:t, L:L}); });
  });
  C.sort(function(p, q){ return p.t - q.t; });
  // с места — бросает сразу (не долетает отсюда — просьба следующему); с лайнапа — идёт на точку броска (срок — FLASH_ASK_WAIT)
  var got = null;
  for(var i = 0; i < C.length && !got; i++){ var c = C[i], o = c.o;
    var askWaitS = Math.max(FLASH_ASK_WAIT, Math.min(5.0, c.t + 1.4));
    if(c.L){
      var aR = assignNade(o, type, c.L.to, why, {
        lineup: true, from: c.L.from, until: tick + Math.round(askWaitS*TICK_HZ), notBefore: 0, range: 4000, now: true,
        npm: npMomentNow(o), forC: forC || null, peekFor: fl ? b.id : null, skipSelfWhy: true, skipRouteCheck: true, source: "ask", goal: fl ? "flash_peek" : "he_smoke"
      });
      if(aR.ok){ c.waitS = askWaitS; got = c; }
    } else if(assignNade(o, type, pt, why, {
      now: true, here: true, range: FLASH_ASK_R, npm: npMomentNow(o), forC: forC || null, peekFor: fl ? b.id : null,
      skipSelfWhy: true, source: "ask", goal: fl ? "flash_peek" : "he_smoke"
    }).ok){
      c.waitS = askWaitS;
      got = c;
    }
  }
  if(!got) return null;
  FLASH_ASK_N[nk] = (FLASH_ASK_N[nk]||0) + 1;
  if(!fl){ voiceLog(b.team, "ask"+type+b.id+roundNum, b.id, "дайте HE "+calloutName(pt.x, pt.y).replace(/^на /, "")+" — "+got.o.id); return got.o; }
  moveWaitPop(b, tick + Math.round((got.waitS || FLASH_ASK_WAIT)*TICK_HZ), "pop:"+why, "flash-ask");
  voiceLog(b.team, "askfl"+b.id+roundNum, b.id, "накиньте флешку "+calloutName(pt.x, pt.y).replace(/^на /, "")+" — "+got.o.id+(got.L ? " с лайнапа" : "")+", выхожу на хлопок");
  return got.o;
}
function comboModeOf(combo, tac){
  var txt = String((combo && (combo.label || combo.name)) || "").toLowerCase();
  var st = (tac && tac.style) || "";
  if(/\bfake\b/.test(txt) || st === "fake") return "fake";
  if(/\bpop\b/.test(txt)) return "pop";
  if(/\btake\b/.test(txt)) return "take";
  if(/\bsplit\b/.test(txt) || st === "split") return "split";
  return "exec";
}
function carrierBackThrowSafe(bot, fromPt, sitePt){
  if(!bot || !fromPt) return false;
  if(typeof luPathUnsafe === "function" && luPathUnsafe(bot, fromPt)) return false;
  if(sitePt){
    if(onSite(sitePt, fromPt.x, fromPt.y)) return false;
    var dFromSite = DM.hypot(fromPt.x - sitePt.x, fromPt.y - sitePt.y);
    var lead = bots.filter(function(o){ return o !== bot && o.team === bot.team && o.alive && (o.tRole === "entry" || o.tRole === "support"); });
    var minLeadD = lead.length ? Math.min.apply(null, lead.map(function(o){ return DM.hypot(o.x - sitePt.x, o.y - sitePt.y); })) : 0;
    if(dFromSite < 520 && (!lead.length || dFromSite < minLeadD + 20)) return false;
  }
  if(typeof kvLast === "function"){
    var BL = kvLast(bot.team) || {};
    var fz = fromPt.z != null ? fromPt.z : visFloorAt(fromPt.x, fromPt.y, bot.z);
    for(var eid in BL){
      var f = BL[eid];
      if(!f || tick - f.tick > 6*TICK_HZ) continue;
      if(DM.hypot(f.x - fromPt.x, f.y - fromPt.y) < 1050 && hasLOS(f.x, f.y, fromPt.x, fromPt.y, f.z != null ? f.z : visFloorAt(f.x, f.y, fz), fz)) return false;
    }
  }
  return true;
}
function execPickInitialCombo(tac, team, rt){
  team = team || "T";
  rt = rt || (teamEco[team] && teamEco[team].roundType) || "full";
  var emptyNeed = { smoke: 0, flash: 0, molly: 0, he: 0 };
  if(!tac || !tac.site || rt === "eco" || tac.style === "rush"){
    return { mode: (tac && tac.style) || "exec", comboId: null, label: tac ? tac.name : "", needed: emptyNeed, slots: [], variant: "none", plannedAt: tick };
  }
  var combos = typeof naiCombosBy === "function" ? naiCombosBy(team, tac.site, tac.id) : [];
  if(!combos.length){
    return { mode: tac.style || "exec", comboId: null, label: tac.name, needed: emptyNeed, slots: [], variant: "none", plannedAt: tick };
  }
  var ps = bots.filter(function(o){ return o.team === team && o.tRole !== "lurker"; });
  var totalFree = 0, inv = { smoke: 0, flash: 0, molly: 0, he: 0 };
  ps.forEach(function(o){
    var n = o.nades || {};
    inv.smoke += n.smoke || 0; inv.flash += n.flash || 0;
    inv.molly += typeof fireNadeCount === "function" ? fireNadeCount(n) : ((n.molly || 0) + (n.inc || 0));
    inv.he += n.he || 0;
    var curT = o.primary && WEAPONS[o.primary] ? WEAPONS[o.primary].tier : -1;
    var hpA = typeof armorHpOf === "function" ? armorHpOf(o) : (o.armor ? 100 : 0);
    var mg = 0;
    if(rt === "full"){
      if(curT < 5) mg += WEAPONS[team === "CT" ? "FAMAS" : "GALIL"].price;
      if(hpA < ARMOR_REBUY.tight) mg += ARMOR_PRICE;
    } else if(rt === "force" || rt === "half"){
      if(curT < 4) mg += (typeof smgFor === "function" ? smgFor(team, o).price : 1250);
      if(hpA < ARMOR_REBUY.force) mg += ARMOR_PRICE;
    } else if(rt === "pistol"){
      mg = 400;
    }
    totalFree += Math.max(0, (o.money || 0) - mg);
  });
  var slotCost = function(slots){
    var need = { smoke: 0, flash: 0, molly: 0, he: 0 }, sumC = 0;
    slots.forEach(function(s){
      var tp = isFireNade(s.type) ? "molly" : s.type;
      need[tp] = (need[tp] || 0) + 1;
    });
    ["smoke", "flash", "molly", "he"].forEach(function(tp){
      var buyCnt = Math.max(0, need[tp] - (inv[tp] || 0));
      sumC += buyCnt * nadePrice(isFireNade(tp) ? fireNadeForTeam(team) : tp, team);
    });
    return { need: need, cost: sumC };
  };
  var buyTierOrd = { pistol: 0, eco: 1, half: 2, force: 2, full: 3 };
  var curOrd = buyTierOrd[rt] != null ? buyTierOrd[rt] : 3;
  var rawHist = (typeof tacMem !== "undefined" && tacMem) ? tacMem._comboHist : null;
  var cHist = Array.isArray(rawHist) ? rawHist : (tacMem ? (tacMem._comboHist = []) : []);
  var mHist = cHist.filter(function(h){ return h && h.m === matchNum && h.r < roundNum; });
  var last1 = mHist.length >= 1 ? mHist[mHist.length - 1].id : null;
  var last2 = mHist.length >= 2 ? mHist[mHist.length - 2].id : null;
  var last3 = mHist.length >= 3 ? mHist[mHist.length - 3].id : null;
  var best = null, bestScore = -1e9;
  combos.forEach(function(combo, comboIdx){
    if(!combo || !combo.slots || !combo.slots.length) return;
    if((buyTierOrd[combo.tier] || 0) > curOrd + 1) return;
    var cMode = comboModeOf(combo, tac);
    var variants = [{ slots: combo.slots, variant: "full", bonus: 8 }];
    if(Array.isArray(combo.partial)){
      for(var pi = combo.partial.length - 1; pi >= 0; pi--){
        var idxs = combo.partial[pi], sub = combo.slots.filter(function(s){ return idxs.indexOf(s.idx) >= 0; });
        if(sub.length >= 2) variants.push({ slots: sub, variant: "partial_" + sub.length, bonus: 3 });
      }
    }
    var repPen = (combo.id === last1 ? -7 : 0) + (combo.id === last2 ? -4 : 0) + (combo.id === last3 ? -2 : 0);
    var comboJit = hashRand(matchNum * 1301 + roundNum * 97 + comboIdx * 31) * 3.5;
    variants.forEach(function(vr){
      if(vr.slots.length >= 2 && ps.length < 2) return;
      var badLu = vr.slots.filter(function(s){
        var lu = typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
        return lu && (lu.q || (typeof luPhysicsValid === "function" && !luPhysicsValid(lu)));
      }).length;
      if(badLu >= vr.slots.length) return;
      var smAll = vr.slots.filter(function(s){ return s.type === "smoke"; });
      var smValid = smAll.filter(function(s){
        var lu = typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
        return !lu || (!lu.q && (typeof luPhysicsValid !== "function" || luPhysicsValid(lu)));
      }).length;
      if(smAll.length > 0 && smValid === 0) return;
      var scInfo = slotCost(vr.slots);
      if(scInfo.cost > totalFree) return;
      var tacMatch = ((combo.tactics || []).indexOf(tac.id) >= 0) || ((combo.setups || []).indexOf(tac.id) >= 0);
      var styleBonus = (tac.style === "split" && (cMode === "split" || cMode === "exec")) ? 5 :
        (tac.style === "fake" && cMode === "fake") ? 6 :
        (rt === "pistol" || rt === "half") && cMode === "pop" ? 4 : 0;
      var sc = vr.bonus + (tacMatch ? 8 : 0) + styleBonus + scInfo.need.smoke * 6 + scInfo.need.molly * 2.5 + scInfo.need.flash * 1.5 + repPen + comboJit;
      if(sc > bestScore){
        var meta0 = execComboSlotMeta(combo, vr.slots, vr.variant);
        bestScore = sc;
        best = {
          mode: cMode, site: tac.site, comboId: combo.id, label: combo.label || tac.name,
          needed: scInfo.need, slots: vr.slots.map(function(s){ return Object.assign({}, s); }),
          variant: meta0.variant, catalogSlots: meta0.catalogSlots,
          requiredSlots: meta0.requiredSlots, optionalSlots: meta0.optionalSlots,
          plannedAt: tick
        };
      }
    });
  });
  if(best && best.comboId && typeof tacMem !== "undefined" && tacMem){
    var chArr = tacMem._comboHist || (tacMem._comboHist = []);
    for(var ci = chArr.length - 1; ci >= 0; ci--){
      if(chArr[ci] && chArr[ci].m === matchNum && chArr[ci].r === roundNum) chArr.splice(ci, 1);
    }
    chArr.push({ m: matchNum, r: roundNum, id: best.comboId });
    if(chArr.length > 16) chArr.splice(0, chArr.length - 16);
  }
  return best || { mode: tac.style || "exec", site: tac.site, comboId: null, label: tac.name, needed: emptyNeed, slots: [], variant: "fallback", catalogSlots: 0, requiredSlots: 0, optionalSlots: 0, plannedAt: tick };
}
function execComboSlotMeta(combo, chosen, variant){
  var catN = (combo && Array.isArray(combo.slots)) ? combo.slots.length : (Array.isArray(chosen) ? chosen.length : 0);
  var targetN = Array.isArray(chosen) ? chosen.length : catN;
  var reqList = (combo && Array.isArray(combo.slots)) ? combo.slots.filter(function(s){
    return s && (s.req === true || s.crit === true || s.required === true || s.type === "smoke");
  }) : [];
  var reqN = reqList.length;
  if(reqN === 0 && catN > 0){
    var p0 = combo && Array.isArray(combo.partial) && combo.partial.length ? combo.partial[0] : null;
    reqN = (Array.isArray(p0) && p0.length > 0) ? p0.length : catN;
  }
  var optN = Math.max(0, catN - reqN);
  return {
    catalogSlots: catN,
    targetSlots: targetN,
    requiredSlots: reqN,
    optionalSlots: optN,
    variant: variant || (targetN >= catN ? "full" : "partial_" + targetN)
  };
}
function tCarrierPlantUrgent(b, siteName, carrier){
  if(!b || !b.alive || b.team !== "T" || !carrier || carrier !== b) return false;
  if(b.planting || (b.post && /^(plantspot|fetch|save)/.test(String(b.post.tag)))) return true;
  var sPt = siteName && typeof SITES !== "undefined" ? SITES[siteName] : null;
  if(!sPt) return false;
  var secUr = ROUND_TIME_SEC - (simTime - roundStartTime);
  var travelUr = (typeof evalTravel === "function") ? (evalTravel(b, sPt, {padSec: PLANT_TICKS/TICK_HZ + 5}).sec + 4) : 14;
  return (typeof inSiteControl === "function" && inSiteControl(siteName, b)) ||
    (typeof siteAssess === "function" && siteAssess("T", siteName).siteSafeToPlant) ||
    secUr <= travelUr || DM.hypot(b.x - sPt.x, b.y - sPt.y) < 260;
}
function execEvalAssign(bot, sl, useFrom, useLu, botChain, baseImpactTick, targetImpact, carrier, sitePt, mPath, mUnsafe){
  if(!bot || !useFrom) return null;
  var evSite = (typeof teamTac !== "undefined" && bot.team === "T" && teamTac.T) ? teamTac.T.site : null;
  if(carrier && carrier === bot && (tCarrierPlantUrgent(bot, evSite, carrier) || !carrierBackThrowSafe(bot, useFrom, sitePt))) return null;
  if(mUnsafe && mUnsafe(bot, useFrom)) return null;
  var realType = isFireNade(sl.type) ? fireNadeOwned(bot) : sl.type;
  if(!realType) return null;
  var spd = Math.max(1, SPEED * weaponSpeedMul(bot));
  var firstLegPx = mPath(bot, useFrom);
  var legTicks = 0, prevDoneTick = tick;
  if(!botChain || !botChain.length){
    legTicks = Math.ceil((firstLegPx / spd) * TICK_HZ);
  } else {
    var last = botChain[botChain.length - 1];
    var navBetween = npNavDistPts(last.from, useFrom, bot.team);
    var directBetween = DM.hypot(useFrom.x - last.from.x, useFrom.y - last.from.y);
    if((!isFinite(navBetween) && directBetween > 450) || (isFinite(navBetween) && navBetween > 450)) return null;
    var dBetween = Math.max(directBetween, isFinite(navBetween) ? navBetween : 0);
    legTicks = Math.ceil((dBetween / spd) * TICK_HZ);
    if(legTicks > Math.round(4.2 * TICK_HZ)) return null;
    prevDoneTick = last.throwTick + NADE_GAP;
  }
  var aimTicks = 22;
  var readyTick = prevDoneTick + legTicks + aimTicks;
  var flightT = execSlotFlightTicks(sl, useLu);
  var growT = realType === "smoke" ? SMOKE_GROW : 0;
  var syncThrowT = targetImpact - flightT - growT;
  var nbTick = Math.max(readyTick, syncThrowT);
  var arrivalImpact = nbTick + flightT + growT;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  var secUntilImpact = (arrivalImpact - tick) / TICK_HZ;
  if(secUntilImpact > Math.max(4, secLeft - 12)) return null;
  if(arrivalImpact > baseImpactTick + ((botChain && botChain.length > 0) ? 5 : 11) * TICK_HZ) return null;
  var nonLurkN = bots.filter(function(o){ return o.team === bot.team && o.alive && o.tRole !== "lurker"; }).length;
  var ttEp = typeof teamTac !== "undefined" && bot.team === "T" ? teamTac.T : null;
  var tEntPt = (ttEp && ttEp.site && GEO[ttEp.site] && GEO[ttEp.site].tEntry) ? GEO[ttEp.site].tEntry : sitePt;
  var farEntryFrom = !!(tEntPt && DM.hypot(useFrom.x - tEntPt.x, useFrom.y - tEntPt.y) > 220);
  if(nonLurkN >= 2 && bot.tRole === "entry" && (realType !== "flash" || firstLegPx > 120 || farEntryFrom || (botChain && botChain.length > 0))) return null;
  var freeTraders = nonLurkN >= 3 ? bots.filter(function(o){
    return o !== bot && o.team === bot.team && o.alive && o.tRole !== "lurker" && o.tRole !== "entry" && o !== carrier &&
      !o.nadeTask && !(o.nadeQueue && o.nadeQueue.length);
  }).length : 1;
  var entryRearPenalty = (nonLurkN >= 3 && (realType !== "flash" || firstLegPx > 120 || farEntryFrom || (botChain && botChain.length > 0))) ? 220 : (realType === "flash" ? 140 : 120);
  var tradePenalty = (nonLurkN >= 3 && freeTraders === 0 && bot !== carrier && bot.tRole !== "entry" && realType !== "flash" && firstLegPx > 120 && !(botChain && botChain.length)) ? 110 : 0;
  var roleBias = bot.tRole === "entry"
    ? entryRearPenalty
    : (bot.tRole === "support" ? -48 + tradePenalty : (carrier === bot ? 96 : tradePenalty));
  var plannedBonus = (sl && sl.plannedOwner === bot.id) ? -65 : 0;
  var chainCost = (botChain && botChain.length) ? (Math.max(0, readyTick - tick - Math.ceil((firstLegPx / spd) * TICK_HZ)) * 0.25 + botChain.length * 14) : 0;
  var score = (nbTick - tick) + roleBias + plannedBonus + chainCost;
  return {
    bot: bot,
    realType: realType,
    from: useFrom,
    lu: useLu,
    flightT: flightT,
    growT: growT,
    syncThrowT: syncThrowT,
    nbTick: nbTick,
    arrivalImpact: arrivalImpact,
    untilTick: Math.max(nbTick + 8 * TICK_HZ, tick + Math.ceil(firstLegPx / spd + 8) * TICK_HZ),
    score: score
  };
}
// (D4 §6.2, §6.3, §6.8 + v654 Фаза C) Сквозной командный планировщик без искусственных лимитов и с физико-временным оценщиком
function execPlanScoreCombo(combo, openSet, ts, carrier, team, tacticId, memo, opts){
  if(!combo || !combo.slots || combo.slots.length < 2) return null;
  var buyTierOrd = {pistol:0, eco:1, half:2, force:2, full:3};
  var curTier = (teamEco.T && teamEco.T.roundType) || "full";
  if((buyTierOrd[combo.tier] || 0) > (buyTierOrd[curTier] || 3) + 1) return null;
  var pool = ts.filter(function(b){ return b.alive && b.team === team && b.tRole !== "lurker" && !b.planting; });
  if(pool.length < 1) return null;
  var avail = {smoke:0, flash:0, he:0, molly:0, inc:0};
  pool.forEach(function(b){
    if(!b.nades) return;
    ["smoke","flash","he","molly","inc"].forEach(function(t){
      var cnt = b.nades[t] || 0;
      if(cnt > 0 && npCanUse(b, t, "exec", null, "*")) avail[t] += cnt;
    });
  });
  var fitsSlots = function(slots){
    var need = {smoke:0, flash:0, he:0, molly:0, inc:0};
    slots.forEach(function(s){
      var tp = s.type === "inc" ? "molly" : s.type;
      if(s.type === "inc" && avail.inc > need.inc) need.inc++;
      else need[tp] = (need[tp]||0) + 1;
    });
    return need.smoke <= avail.smoke && need.flash <= avail.flash && need.he <= avail.he && need.molly <= (avail.molly + avail.inc);
  };
  var chosen = null, variant = "full";
  if(fitsSlots(combo.slots)){
    chosen = combo.slots.slice();
  } else if(Array.isArray(combo.partial)){
    for(var pi = combo.partial.length - 1; pi >= 0; pi--){
      var idxs = combo.partial[pi], sub = combo.slots.filter(function(s){ return idxs.indexOf(s.idx) >= 0; });
      if(sub.length >= 2 && fitsSlots(sub)){ chosen = sub; variant = "partial_" + sub.length; break; }
    }
  }
  if(!chosen) return null;
  var siteK = teamTac.T && teamTac.T.site;
  var sitePt = siteK && SITES[siteK];
  var mPath = function(b, pt){
    var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y);
    if(memo && memo.p[k] !== undefined) return memo.p[k];
    var v = pathLenTo(b, pt.x, pt.y);
    if(memo) memo.p[k] = v;
    return v;
  };
  var mUnsafe = function(b, pt){
    if(typeof luPathUnsafe !== "function") return false;
    var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y);
    if(memo && memo.u[k] !== undefined) return memo.u[k];
    var v = !!luPathUnsafe(b, pt);
    if(memo) memo.u[k] = v;
    return v;
  };
  var mAlt = function(b, s, usedIds){
    if(!siteK || typeof naiSafeAltLineup !== "function") return null;
    return naiSafeAltLineup(b, team, siteK, "exec", s.type, s.to, usedIds);
  };
  var fastMode = !!(opts && opts.fast);
  var tEnt0 = (siteK && GEO[siteK] && GEO[siteK].tEntry) ? GEO[siteK].tEntry : sitePt;
  var canSlotUse = function(b, fromPt, tp, lu){
    if(!b || !fromPt || b._sawEnemy || b.defusing) return false;
    var farEnt0 = !!(tEnt0 && DM.hypot(fromPt.x - tEnt0.x, fromPt.y - tEnt0.y) > 220);
    if(pool.length >= 2 && b.tRole === "entry" && (tp !== "flash" || farEnt0 || DM.hypot(b.x - fromPt.x, b.y - fromPt.y) > 160)) return false;
    if(carrier && carrier === b && (tCarrierPlantUrgent(b, siteK, carrier) || !carrierBackThrowSafe(b, fromPt, sitePt))) return false;
    if(b.post && /^(plantspot|fetch|save|contact|tradeR)/.test(b.post.tag)) return false;
    if(lu && typeof luPhysicsValid === "function" && !luPhysicsValid(lu)) return false;
    if(b.nadeTask && !b.nadeTask.lineup) return false;
    if(lu && !naiBotCanThrow(b, lu)) return false;
    if(!tp || !b.nades || (b.nades[tp] || 0) <= 0 || !npCanUse(b, tp, "exec", null, "*")) return false;
    if(typeof taskCanSet === "function" && !taskCanSet(b, "lineup:exec")) return false;
    var reachLim = fastMode ? 720 : EXEC_REACH * 1.25;
    if(DM.hypot(b.x - fromPt.x, b.y - fromPt.y) > reachLim) return false;
    if(typeof luBehind === "function" && luBehind(b, fromPt)) return false;
    if(mPath(b, fromPt) > reachLim) return false;
    return !mUnsafe(b, fromPt);
  };
  var reachableSmokes = 0, usedPreview = {};
  var reachableSlots = chosen.filter(function(s){
    if(s.type === "smoke" && smokeCovered(s.to.x, s.to.y, team, s.to.z)) return false;
    var lu = typeof naiLineupById === "function" ? naiLineupById(s.naiId || s.lid) : null;
    if(lu && lu.q) return false;
    if(lu && lu.pickupOnly && !pool.some(function(o){ return naiBotCanThrow(o, lu); })) return false;
    var okS = pool.some(function(b){
      var tp = isFireNade(s.type) ? fireNadeOwned(b) : s.type;
      if(canSlotUse(b, s.from, tp, lu)){ if(lu && lu.naiId) usedPreview[lu.naiId] = 1; return true; }
      var alt = mAlt(b, s, usedPreview);
      if(alt && alt.from && canSlotUse(b, alt.from, tp, alt)){ if(alt.naiId) usedPreview[alt.naiId] = 1; return true; }
      return false;
    });
    if(okS && s.type === "smoke") reachableSmokes++;
    return okS;
  }).length;
  reachableSmokes = Math.min(reachableSmokes, avail.smoke);
  if(reachableSlots === 0) return null;
  var tacMatch = tacticId && (((combo.tactics || []).indexOf(tacticId) >= 0) || ((combo.setups || []).indexOf(tacticId) >= 0));
  var intentMatch = !!(teamTac.T && teamTac.T.comboIntent && teamTac.T.comboIntent.comboId === combo.id);
  var cMode = comboModeOf(combo, teamTac.T && teamTac.T.tac);
  var cScore = (variant === "full" ? 10 : 5) + (combo.st === "complete" ? 3 : 0) + (tacMatch ? 4 : 0) + (intentMatch ? 14 : 0) + reachableSlots * 2.5 + reachableSmokes * 10;
  if(fastMode && (cMode === "pop" || cMode === "take" || chosen.length <= 3)) cScore += 6;
  var smCount = 0;
  chosen.forEach(function(s){
    if(s.type === "smoke"){
      smCount++;
      var hitOpen = openSet.some(function(op){ return op.losEntries && op.losEntries.some(function(ep){ return segHitsCircle(op.x, op.y, ep.x, ep.y, s.to.x, s.to.y, NADE.smoke.radius); }); });
      cScore += hitOpen ? 6.5 : 3.0;
    } else if(s.type === "molly" || s.type === "inc") cScore += 1.5;
    else cScore += 1.0;
  });
  if(reachableSmokes === 0 && avail.smoke >= 1 && openSet.length > 0) cScore -= 22;
  else if(smCount === 0 && openSet.length > 0) cScore -= 3;
  var metaS = execComboSlotMeta(combo, chosen, variant);
  return {combo: combo, slots: chosen, variant: metaS.variant, catalogSlots: metaS.catalogSlots, requiredSlots: metaS.requiredSlots, optionalSlots: metaS.optionalSlots, mode: cMode, score: cScore};
}
function execSlotFlightTicks(sl, lu){
  if(lu && lu.tf > 0) return Math.max(32, Math.round(lu.tf * TICK_HZ));
  if(lu && lu.aim && lu.aim.t > 0) return Math.max(32, Math.round(lu.aim.t * TICK_HZ));
  if(sl.type === "smoke") return 240;
  if(sl.type === "molly" || sl.type === "inc") return 160;
  if(sl.type === "he") return 110;
  return Math.round((NADE_P.FUSE.flash || 1.6) * TICK_HZ);
}
/** Вычисляет целевой тик эффекта слота комбо относительно готовности смоков и подхода entry. */
function execSlotTargetImpact(slType, baseImpact, smokeReadyEta, entryTravelT){
  if(slType === "smoke") return baseImpact - 8;
  if(slType === "flash"){
    var openT = Math.max(smokeReadyEta || baseImpact, tick + (entryTravelT || Math.round(2.5 * TICK_HZ)));
    return openT - Math.round(0.22 * TICK_HZ);
  }
  var capSmoke = smokeReadyEta ? Math.min(smokeReadyEta, baseImpact + 3 * TICK_HZ) : baseImpact;
  return Math.max(baseImpact, capSmoke);
}
function execReconcileSameSiteTactic(tt, oldTac, newTac, reason, team, carrier){
  var own = team || "T";
  if(!tt || !newTac || !tt.site || bomb.state === "planted") return tt ? tt._execPlan : null;
  if(oldTac && oldTac.id === newTac.id && tt._execPlan && tt._execPlan.tacId === newTac.id && tt._execPlan.site === tt.site){
    if(typeof exuBuildHudSnapshot === "function") exuBuildHudSnapshot(tt);
    return tt._execPlan;
  }
  var epNum = tt.planEpoch || 1;
  var newKey = matchNum + ":" + roundNum + ":" + tt.site + ":" + newTac.id + ":" + epNum;
  var secLeft = ROUND_TIME_SEC - (simTime - roundStartTime);
  var E = (typeof exuReadOnly === "function") ? exuReadOnly() : ((typeof EXU !== "undefined" && EXU && EXU.k === matchNum + ":" + roundNum) ? EXU : null);
  var itemsMap = (E && E.items) ? E.items : {};
  var cancelReason = "смена плана: " + (newTac.name || newTac.id);
  var taskCompatible = function(ob, tk){
    if(!ob || !ob.alive || ob.team !== own || !tk) return false;
    if(tk.site && tk.site !== tt.site) return false;
    if(tk.type === "smoke" && typeof smokeCovered === "function" && smokeCovered(tk.x, tk.y, own, tk.z)) return false;
    if(ob.tRole === "lurker" || ob.planting) return false;
    if(tCarrierPlantUrgent(ob, tt.site, carrier)) return false;
    if(ob.post && /^(plantspot|fetch|save|flee|defuse|stopplant|antidefuse)$/.test(String(ob.post.tag))) return false;
    var tp = isFireNade(tk.type) ? (typeof fireNadeOwned === "function" ? fireNadeOwned(ob) : tk.type) : tk.type;
    if(!tp || !ob.nades || (ob.nades[tp] || 0) <= 0) return false;
    if(tk.from){
      if(typeof luPathUnsafe === "function" && luPathUnsafe(ob, tk.from)) return false;
      if(typeof luBehind === "function" && luBehind(ob, tk.from) && DM.hypot(tk.from.x - ob.baseX, tk.from.y - ob.baseY) > 120) return false;
      var dP = pathLenTo(ob, tk.from.x, tk.from.y);
      if(!isFinite(dP) || dP > 1280) return false;
      var etaSec = dP / (SPEED * (typeof weaponSpeedMul === "function" ? weaponSpeedMul(ob) : 1)) + 3;
      if(secLeft - etaSec < (typeof EXU_LATE === "number" ? EXU_LATE - 8 : 27) && dP > 200) return false;
    }
    return true;
  };
  var keptSlots = [];
  var keptExuIds = {};
  var botsById = {};
  bots.forEach(function(o){ if(o.team === own) botsById[o.id] = o; });
  // 1. Сначала фильтруем очереди ботов и снимаем несовместимые текущие задачи
  bots.forEach(function(ob){
    if(ob.team !== own || !ob.alive) return;
    if(Array.isArray(ob.nadeQueue) && ob.nadeQueue.length && typeof nadeSetNadeQueue === "function"){
      var nextQ = [];
      for(var qi = 0; qi < ob.nadeQueue.length; qi++){
        var qt = ob.nadeQueue[qi];
        if(!qt) continue;
        var isExecQ = !!(qt.exec || qt.comboId || qt.bkey) && qt.goal !== "postplant_delay";
        if(isExecQ && !taskCompatible(ob, qt)){
          if(qt.exu != null && itemsMap[qt.exu] && typeof exuCancelItem === "function"){
            exuCancelItem(itemsMap[qt.exu], cancelReason, "cancelled_replan");
          }
          continue;
        }
        var qtKeep = isExecQ
          ? Object.assign({}, qt, { until: Math.max(qt.until || 0, (tt.execTick || tick) + 7 * TICK_HZ) })
          : qt;
        if(isExecQ && qtKeep.exu != null) keptExuIds[qtKeep.exu] = 1;
        nextQ.push(qtKeep);
      }
      nadeSetNadeQueue(ob, nextQ.length ? nextQ : null);
    }
    var curTk = ob.nadeTask;
    if(curTk && (curTk.exec || curTk.comboId || curTk.bkey) && curTk.goal !== "postplant_delay"){
      if(!taskCompatible(ob, curTk)){
        if(curTk.exu != null && itemsMap[curTk.exu] && typeof exuCancelItem === "function"){
          exuCancelItem(itemsMap[curTk.exu], cancelReason, "cancelled_replan");
        }
        if(typeof nadeTaskEnd === "function") nadeTaskEnd(ob, cancelReason, 1, false);
      } else {
        curTk.until = Math.max(curTk.until || 0, (tt.execTick || tick) + 7 * TICK_HZ);
        if(curTk.exu != null) keptExuIds[curTk.exu] = 1;
      }
    }
  });
  // 2. Все совместимые assigned + уже летящие/раскрывшиеся EXU.items переносим в keptSlots
  for(var ek in itemsMap){
    var it = itemsMap[ek];
    if(!it || it.voided || it.site !== tt.site) continue;
    var activeFx = (it.state === "flying" || it.state === "forming" || it.state === "ready");
    if(activeFx || (it.state === "assigned" && keptExuIds[it.id])){
      var obIt = botsById[it.owner];
      if(it.state === "assigned" && (!obIt || !obIt.alive)){
        if(typeof exuCancelItem === "function") exuCancelItem(it, cancelReason, "cancelled_replan");
        continue;
      }
      var stSl = it.state === "ready" || it.state === "forming" ? "effect" : (it.state === "flying" ? "thrown" : (it.stage === "ready_to_throw" ? "ready" : "assigned"));
      keptSlots.push({
        uid: "exu:" + it.id,
        exuId: it.id,
        type: it.type,
        dest: String(it.why || "").replace(/^.*→\s*/, "") || it.type,
        lid: it.luId || null,
        owner: it.owner,
        from: it.from ? {x: it.from.x, y: it.from.y, z: it.from.z} : null,
        to: {x: it.x, y: it.y, z: it.ez},
        syncThrowTick: it.at || tick,
        impactTick: it.useAt || it.eta || (tick + 120),
        status: stSl,
        thrownTick: it.thrownAt != null ? it.thrownAt : null,
        effectTick: it.effectAt != null ? it.effectAt : null
      });
    } else if(it.state === "assigned" && !keptExuIds[it.id]){
      if(typeof exuCancelItem === "function") exuCancelItem(it, cancelReason, "cancelled_replan");
    }
  }
  // 3. Обновляем comboIntent и _execPlan под newTac, не теряя keptSlots
  var rtNow = (teamEco.T && teamEco.T.roundType) || "full";
  var nextIntent = execPickInitialCombo(newTac, "T", rtNow);
  var prevEp = tt._execPlan;
  var chosenComboId = (nextIntent && nextIntent.comboId) || (prevEp && prevEp.comboId) || (tt.comboIntent && tt.comboIntent.comboId) || null;
  var chosenLabel = (nextIntent && nextIntent.comboId ? nextIntent.label : null) || (prevEp && prevEp.label) || newTac.name;
  var critCnt = keptSlots.filter(function(s){ return s.type === "smoke"; }).length;
  var sameRecCombo = !!(nextIntent && nextIntent.comboId && ((prevEp && prevEp.comboId === nextIntent.comboId) || (tt.comboIntent && tt.comboIntent.comboId === nextIntent.comboId)));
  var targCnt = Math.max(keptSlots.length, (nextIntent && Array.isArray(nextIntent.slots) && nextIntent.slots.length) || (prevEp && prevEp.targetSlots) || keptSlots.length || 4);
  var catSlotsR = (sameRecCombo && nextIntent && nextIntent.catalogSlots) || (prevEp && prevEp.catalogSlots) || (tt.comboIntent && tt.comboIntent.catalogSlots) || (nextIntent && nextIntent.catalogSlots) || targCnt;
  var reqSlotsR = (sameRecCombo && nextIntent && nextIntent.requiredSlots != null) ? nextIntent.requiredSlots : (prevEp && prevEp.requiredSlots != null ? prevEp.requiredSlots : critCnt || targCnt);
  var optSlotsR = Math.max(0, catSlotsR - reqSlotsR);
  tt._execPlan = {
    key: newKey, site: tt.site, tacId: newTac.id, planEpoch: epNum,
    mode: (nextIntent && nextIntent.mode) || newTac.style || "exec",
    comboId: chosenComboId, label: chosenLabel, variant: keptSlots.length ? "reconciled" : ((nextIntent && nextIntent.variant) || "reconciled"),
    catalogSlots: catSlotsR, requiredSlots: reqSlotsR, optionalSlots: optSlotsR,
    targetSlots: targCnt, slotsAssigned: keptSlots.length, critCount: critCnt,
    slots: keptSlots, builtAt: tick - 24
  };
  if(nextIntent && nextIntent.comboId){
    var mergedIntentSlots = keptSlots.map(function(ks){
      return { type: ks.type, dest: ks.dest, lid: ks.lid, plannedOwner: ks.owner, from: ks.from, to: ks.to, uid: ks.uid };
    });
    (nextIntent.slots || []).forEach(function(ns, ni){
      if(!ns) return;
      var nUid = "i:" + ni + ":" + (ns.naiId || ns.lid || ns.type);
      if(!mergedIntentSlots.some(function(ms){ return (ns.naiId || ns.lid) && ms.lid === (ns.naiId || ns.lid); })){
        mergedIntentSlots.push(Object.assign({}, ns, { uid: nUid }));
      }
    });
    tt.comboIntent = Object.assign({}, nextIntent, { site: tt.site, slots: mergedIntentSlots });
  }
  if(critCnt > 0) nadeFlags.tExecSm = true;
  if(typeof exuSyncPlanSlots === "function") exuSyncPlanSlots(tt);
  if(typeof exuBuildHudSnapshot === "function") exuBuildHudSnapshot(tt);
  return tt._execPlan;
}
function execPlanBuild(tt, carrier, team, opts){
  team = team || "T";
  opts = opts || {};
  if(!tt || !tt.site || roundState !== "live" || bomb.state === "planted") return null;
  var siteGeo = GEO[tt.site];
  var tsLive = bots.filter(function(b){ return b.team === team && b.alive; });
  var leadCands = tsLive.filter(function(o){ return o.tRole === "entry" || o.tRole === "support"; });
  if(siteGeo && siteGeo.tEntry && leadCands.length > 1){
    leadCands.sort(function(a, c){
      var dA = DM.hypot(a.x - siteGeo.tEntry.x, a.y - siteGeo.tEntry.y) + (a.tRole === "entry" ? -40 : 0);
      var dC = DM.hypot(c.x - siteGeo.tEntry.x, c.y - siteGeo.tEntry.y) + (c.tRole === "entry" ? -40 : 0);
      return dA - dC;
    });
  }
  var entryBot = leadCands[0] || tsLive.filter(function(o){ return o.tRole !== "lurker" && o !== carrier; })[0] || null;
  var entryTravelT = (entryBot && siteGeo && siteGeo.tEntry && typeof evalTravel === "function")
    ? Math.ceil((evalTravel(entryBot, siteGeo.tEntry, {path: true}).sec || 2.5) * TICK_HZ)
    : Math.round(2.5 * TICK_HZ);
  var epNum = tt.planEpoch || 1;
  var key = matchNum + ":" + roundNum + ":" + tt.site + ":" + (tt.tac ? tt.tac.id : "") + ":" + epNum;
  var ep = tt._execPlan;
  if(team === "T" && ep && ep.key !== key && ep.site === tt.site && ep.tacId && tt.tac && ep.tacId !== tt.tac.id && Number(ep.key.split(":")[4] || 1) === epNum){
    ep = execReconcileSameSiteTactic(tt, { id: ep.tacId, name: ep.tacId, site: ep.site, style: ep.mode }, tt.tac, "execPlanBuild: смена тактики на одном сайте", team, carrier);
  }
  if(ep && ep.key === key){
    if(ep.slotsAssigned >= (ep.targetSlots || 4) && (ep.critCount > 0 || nadeFlags.tExecSm)) return ep;
    var winOpen = (tt.phase === "setup" || (tt.execStart != null && tick - tt.execStart <= 3 * TICK_HZ));
    if(ep.slotsAssigned >= 1 && ep.comboId && ep.slotsAssigned < (ep.targetSlots || 4)){
      var canTopUp = (tick - (ep.builtAt || 0) >= 16) && winOpen;
      if(!canTopUp) return ep;
      // Добор незакрытых слотов текущего комбо позже (когда тиммейты вышли из контакта/репозиции)
      var combosTu = typeof naiCombosBy === "function" ? naiCombosBy(team, tt.site, tt.tac && tt.tac.id) : [];
      var curCombo = combosTu.filter(function(c){ return c && c.id === ep.comboId; })[0];
      if(curCombo && Array.isArray(curCombo.slots)){
        var tsTu = bots.filter(function(o){ return o.team === team && o.alive; });
        if(tsTu.length >= 2){
          var memoTu = { p: {}, u: {} };
          var memoPathTu = function(b, pt){ var mk = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memoTu.p[mk] !== undefined ? memoTu.p[mk] : (memoTu.p[mk] = pathLenTo(b, pt.x, pt.y)); };
          var memoUnsafeTu = function(b, pt){ if(typeof luPathUnsafe !== "function") return false; var mk = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memoTu.u[mk] !== undefined ? memoTu.u[mk] : (memoTu.u[mk] = !!luPathUnsafe(b, pt)); };
          var fastLimTu = opts.fast ? 520 : 1180;
          var sitePtTu = SITES[tt.site];
          var spotOkTu = function(candBot, pt0, lu0){
            if(!pt0) return false;
            if(carrier && carrier === candBot && !carrierBackThrowSafe(candBot, pt0, sitePtTu)) return false;
            if(lu0 && typeof luPhysicsValid === "function" && !luPhysicsValid(lu0)) return false;
            if(lu0 && !naiBotCanThrow(candBot, lu0)) return false;
            if(typeof luBehind === "function" && luBehind(candBot, pt0)) return false;
            if(DM.hypot(candBot.x - pt0.x, candBot.y - pt0.y) > fastLimTu) return false;
            if(memoPathTu(candBot, pt0) > fastLimTu) return false;
            if(sitePtTu && !opts.fast){
              var dBsTu = DM.hypot(candBot.x - sitePtTu.x, candBot.y - sitePtTu.y), dPsTu = DM.hypot(pt0.x - sitePtTu.x, pt0.y - sitePtTu.y);
              if(dBsTu < 750 && dPsTu > dBsTu + 450 && memoPathTu(candBot, pt0) > 880) return false;
            }
            return !memoUnsafeTu(candBot, pt0);
          };
          var safeSpotForTu = function(candBot, sl0, lu0, usedIds){
            var luKey = lu0 && (lu0.naiId || lu0.id);
            if(lu0 && (!usedIds || !usedIds[luKey]) && (!lu0.mv || lu0.mv === "none") && spotOkTu(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
            var alt = typeof naiSafeAltLineup === "function" ? naiSafeAltLineup(candBot, team, tt.site, "exec", sl0.type, sl0.to, usedIds) : null;
            if(alt && (!alt.mv || alt.mv === "none") && spotOkTu(candBot, alt.from, alt)) return {from: alt.from, lu: alt};
            if((!usedIds || !usedIds[luKey]) && spotOkTu(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
            return (alt && spotOkTu(candBot, alt.from, alt)) ? {from: alt.from, lu: alt} : null;
          };
          var botChainsTu = {}, usedNaiIdsTu = {}, coveredKey = {};
          (ep.slots || []).forEach(function(es){
            if(!es || es.status === "cancelled" || es.status === "void") return;
            if(es.lid) usedNaiIdsTu[es.lid] = 1;
            coveredKey[(isFireNade(es.type) ? "molly" : es.type) + "|" + (es.dest || "")] = 1;
          });
          tsTu.forEach(function(ob){
            [ob.nadeTask].concat(ob.nadeQueue || []).forEach(function(tk){
              if(!tk) return;
              if(tk.luId) usedNaiIdsTu[tk.luId] = 1;
              if(tk.lineup && tk.from){
                var ch0 = botChainsTu[ob.id] || (botChainsTu[ob.id] = []);
                ch0.push({ from: tk.from, throwTick: tk.notBefore || tick });
              }
            });
          });
          var slotPriTu = function(t){ return t === "smoke" ? 0 : (t === "molly" || t === "inc" ? 1 : 2); };
          var missingSlots = curCombo.slots.filter(function(sl){
            var slLid = sl.naiId || sl.lid;
            var slKey = (isFireNade(sl.type) ? "molly" : sl.type) + "|" + (sl.dest || "");
            return !(slLid && usedNaiIdsTu[slLid]) && !coveredKey[slKey];
          }).sort(function(p1, p2){
            return (slotPriTu(p1["type"]) - slotPriTu(p2["type"])) || (p1.clk - p2.clk) || (p1.idx - p2.idx);
          });
          var cModeTu = ep.mode || comboModeOf(curCombo, tt.tac);
          var baseImpactTu = (tt.phase === "setup" && tt.execTick) ? Math.max(tick + 120, tt.execTick) : (tick + (cModeTu === "pop" ? 120 : 180));
          var smokeEtaTu = 0;
          (ep.slots || []).forEach(function(es){
            if(es && es.type === "smoke" && es.impactTick != null) smokeEtaTu = Math.max(smokeEtaTu, es.impactTick);
          });
          var intentMapTu = {};
          if(tt.comboIntent && tt.comboIntent.comboId === curCombo.id && Array.isArray(tt.comboIntent.slots)){
            tt.comboIntent.slots.forEach(function(cs){
              if(!cs || !cs.plannedOwner) return;
              if(cs.idx != null) intentMapTu["i:" + cs.idx] = cs.plannedOwner;
              var clid = cs.naiId || cs.lid; if(clid) intentMapTu["l:" + clid] = cs.plannedOwner;
              intentMapTu["k:" + (isFireNade(cs.type) ? "molly" : cs.type) + "|" + (cs.dest || "")] = cs.plannedOwner;
            });
          }
          missingSlots.forEach(function(sl){
            var lu = typeof naiLineupById === "function" ? naiLineupById(sl.naiId || sl.lid) : null;
            if(lu && lu.pickupOnly && !tsTu.some(function(o){ return o.team === team && naiBotCanThrow(o, lu); })) return;
            if(sl.type === "smoke" && smokeCovered(sl.to.x, sl.to.y, team, sl.to.z)) return;
            var targetImpact = execSlotTargetImpact(sl.type, baseImpactTu, smokeEtaTu, entryTravelT);
            var slOwnTu = sl.plannedOwner || intentMapTu["i:" + sl.idx] || intentMapTu["l:" + (sl.naiId || sl.lid)] || intentMapTu["k:" + (isFireNade(sl.type) ? "molly" : sl.type) + "|" + (sl.dest || "")] || null;
            var slEvalTu = slOwnTu ? Object.assign({}, sl, { plannedOwner: slOwnTu }) : sl;
            var evals = [];
            var nonLurkTuN = tsTu.filter(function(o){ return o.tRole !== "lurker"; }).length;
            var tEntTu = (tt.site && GEO[tt.site] && GEO[tt.site].tEntry) ? GEO[tt.site].tEntry : sitePtTu;
            tsTu.forEach(function(ob){
              if(ob.team !== team || ob.tRole === "lurker" || ob.planting || ob.defusing || ob._sawEnemy) return;
              if(tCarrierPlantUrgent(ob, tt.site, carrier)) return;
              if(nonLurkTuN >= 2 && ob.tRole === "entry" && (sl.type !== "flash" || (tEntTu && DM.hypot(sl.from.x - tEntTu.x, sl.from.y - tEntTu.y) > 220) || DM.hypot(ob.x - sl.from.x, ob.y - sl.from.y) > 120)) return;
              if(ob.post && /^(plantspot|fetch|save|contact|tradeR)/.test(ob.post.tag)) return;
              if(typeof taskCanSet === "function" && !taskCanSet(ob, "lineup:exec")) return;
              if(sitePtTu && onSite(sitePtTu, ob.x, ob.y) && DM.hypot(sl.from.x - sitePtTu.x, sl.from.y - sitePtTu.y) > DM.hypot(ob.x - sitePtTu.x, ob.y - sitePtTu.y) + 180) return;
              var tp = isFireNade(sl.type) ? fireNadeOwned(ob) : sl.type;
              if(!tp || !ob.nades) return;
              var canonTp = isFireNade(tp) ? "molly" : tp;
              var sameCanon = function(tp0){ return canonTp === "molly" ? isFireNade(tp0) : tp0 === tp; };
              var busyCnt = (ob.nadeTask && sameCanon(ob.nadeTask.type) ? 1 : 0) + (ob.nadeQueue || []).filter(function(q){ return sameCanon(q.type); }).length;
              var ownedCnt = canonTp === "molly" ? fireNadeCount(ob.nades) : (ob.nades[tp] || 0);
              if(ownedCnt - busyCnt <= 0) return;
              if(!npCanUse(ob, tp, "exec", null, "*")) return;
              if(ob.nadeTask && !ob.nadeTask.lineup) return;
              var sp = safeSpotForTu(ob, sl, lu, usedNaiIdsTu);
              if(!sp) return;
              var ev = execEvalAssign(ob, slEvalTu, sp.from, sp.lu, botChainsTu[ob.id] || [], baseImpactTu, targetImpact, carrier, sitePtTu, memoPathTu, memoUnsafeTu);
              if(ev) evals.push(ev);
            });
            evals.sort(function(p1, p2){ return p1.score - p2.score; });
            for(var ci = 0; ci < evals.length; ci++){
              var pickEv = evals[ci], pickB = pickEv.bot, useFrom = pickEv.from, useLu = pickEv.lu, realType = pickEv.realType;
              var nbTick = Math.max(tick, pickEv.nbTick);
              var untilTick = Math.max(pickEv.untilTick, nbTick + 7*TICK_HZ);
              var whyTxt = "комбо «" + (curCombo.label || sl.dest || realType) + "» → " + (sl.dest || "");
              var goalTag = realType === "smoke" ? "exec_isolate" : isFireNade(realType) ? "clear_angle" : realType === "flash" ? "flash_peek" : "tactical";
              var canonKey = isFireNade(realType) ? "molly" : realType;
              var npHit = (pickB._nplan || []).filter(function(x){ return x && (isFireNade(x.t) ? canonKey === "molly" : x.t === realType) && x.boughtAt != null; })[0];
              var res = assignNade(pickB, realType, sl.to, whyTxt, {
                lineup: true, from: useFrom, until: untilTick, notBefore: nbTick,
                exec: true, npm: "exec", bkey: "T.exec.combo." + sl.idx,
                comboId: curCombo.id, site: tt.site, planEpoch: epNum,
                luId: (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid || null,
                posTolPx: (useLu && useLu.posTolPx) ? useLu.posTolPx : null,
                aimYaw: (useLu && useLu.aim && useLu.aim.yaw != null) ? useLu.aim.yaw : null,
                aimPitch: (useLu && useLu.aim && useLu.aim.pitch != null) ? useLu.aim.pitch : null,
                aimDuck: !!(useLu && useLu.aim && useLu.aim.duck),
                naiRunup: (useLu && useLu.runup) ? useLu.runup : null,
                plannedAt: (tt.comboIntent && tt.comboIntent.plannedAt != null) ? tt.comboIntent.plannedAt : tick,
                boughtAt: npHit ? npHit.boughtAt : null,
                peekFor: (realType === "flash" && entryBot && entryBot !== pickB) ? entryBot.id : null,
                allowQueue: true, maxQueue: 4, skipSelfWhy: true, skipRouteCheck: true,
                source: "combo", goal: goalTag
              });
              if(res.ok){
                var ch = botChainsTu[pickB.id] || (botChainsTu[pickB.id] = []);
                ch.push({ from: useFrom, throwTick: nbTick });
                var uId = (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid;
                if(uId) usedNaiIdsTu[uId] = 1;
                coveredKey[(isFireNade(realType) ? "molly" : realType) + "|" + (sl.dest || "")] = 1;
                if(realType === "smoke") smokeEtaTu = Math.max(smokeEtaTu, pickEv.arrivalImpact);
                ep.slots.push({
                  uid: "sl:" + epNum + ":" + (sl.idx != null ? sl.idx : ep.slots.length) + ":" + (uId || realType) + ":" + pickB.id,
                  type: realType, dest: sl.dest || "", lid: uId || null,
                  owner: pickB.id, flightTicks: pickEv.flightT, growTicks: pickEv.growT,
                  from: useFrom ? {x: useFrom.x, y: useFrom.y, z: useFrom.z} : null,
                  to: sl.to ? {x: sl.to.x, y: sl.to.y, z: sl.to.z} : null,
                  syncThrowTick: nbTick, impactTick: pickEv.arrivalImpact,
                  status: "assigned", thrownTick: null, effectTick: null
                });
                ep.slotsAssigned = ep.slots.length;
                if(realType === "smoke"){ ep.critCount = (ep.critCount || 0) + 1; nadeFlags.tExecSm = true; }
                if(realType === "flash" && !nadeFlags.peekFlashPlanned) nadeFlags.peekFlashPlanned = tick;
                break;
              }
            }
          });
          if(tt.comboIntent){
            var mTu = ep.slots.slice();
            (tt.comboIntent.slots || []).forEach(function(ps){
              if(ps && !mTu.some(function(ms){ return ms.type === ps.type && ms.dest === ps.dest; })) mTu.push(ps);
            });
            tt.comboIntent.slots = mTu;
          }
        }
      }
      ep.builtAt = tick;
      return ep;
    }
    var canRetry = ep.variant !== "late_skip" && (tick - (ep.builtAt || 0) >= 24) && winOpen;
    if(!canRetry) return ep;
  }
  if(!opts.fast && tt.phase === "execute" && tt.execStart != null && tick - tt.execStart > 3 * TICK_HZ && (!tt._execPlan || tt._execPlan.slotsAssigned === 0)){
    tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, mode: (tt.tac && tt.tac.style) || "exec", slotsAssigned: 0, critCount: 0, variant: "late_skip", slots: [], builtAt: tick};
    return tt._execPlan;
  }
  var ts = bots.filter(function(b){ return b.team === team && b.alive; });
  if(ts.length < 2){ tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, mode: (tt.tac && tt.tac.style) || "exec", slotsAssigned: 0, critCount: 0, variant: "none", slots: [], builtAt: tick}; return tt._execPlan; }
  var cov = typeof sectorCoverageEval === "function" ? sectorCoverageEval(tt.site, team) : {open:[]};
  var combos = typeof naiCombosBy === "function" ? naiCombosBy(team, tt.site, tt.tac && tt.tac.id) : [];
  var memo = { p: {}, u: {} };
  var memoPath = function(b, pt){ var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memo.p[k] !== undefined ? memo.p[k] : (memo.p[k] = pathLenTo(b, pt.x, pt.y)); };
  var memoUnsafe = function(b, pt){ if(typeof luPathUnsafe !== "function") return false; var k = b.id + "|" + Math.round(pt.x) + "|" + Math.round(pt.y); return memo.u[k] !== undefined ? memo.u[k] : (memo.u[k] = !!luPathUnsafe(b, pt)); };
  var scoredCombos = [];
  combos.forEach(function(c){
    var ev = execPlanScoreCombo(c, cov.open || [], ts, carrier, team, tt.tac && tt.tac.id, memo, opts);
    if(ev) scoredCombos.push(ev);
  });
  scoredCombos.sort(function(a, b){ return b.score - a.score; });
  if(!scoredCombos.length){
    tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, mode: (tt.tac && tt.tac.style) || "exec", slotsAssigned: 0, critCount: 0, variant: "fallback", slots: [], builtAt: tick};
    return tt._execPlan;
  }
  if(tt._execPlan && tt._execPlan.comboId && scoredCombos[0].combo.id !== tt._execPlan.comboId && tt._execPlan.slotsAssigned > 0){
    if(typeof decisionGateTry === "function" && !decisionGateTry(team, "execCombo", { commitmentTicks: 96, gain: scoredCombos[0].score, switchingCost: 8, reason: "пересмотр комбо" }).ok){
      return tt._execPlan;
    }
  }
  var best = scoredCombos[0], assigned = 0, critCount = 0, assignedSlots = [], flashAssigned = false;
  var fastLim = opts.fast ? 760 : 1280;
  var sitePt = SITES[tt.site];
  var spotOk = function(candBot, pt0, lu0){
    if(!pt0) return false;
    if(carrier && carrier === candBot && (tCarrierPlantUrgent(candBot, tt.site, carrier) || !carrierBackThrowSafe(candBot, pt0, sitePt))) return false;
    if(lu0 && typeof luPhysicsValid === "function" && !luPhysicsValid(lu0)) return false;
    if(lu0 && !naiBotCanThrow(candBot, lu0)) return false;
    if(typeof luBehind === "function" && luBehind(candBot, pt0)) return false;
    if(DM.hypot(candBot.x - pt0.x, candBot.y - pt0.y) > fastLim) return false;
    if(memoPath(candBot, pt0) > fastLim) return false;
    if(sitePt && !opts.fast){
      var dBs = DM.hypot(candBot.x - sitePt.x, candBot.y - sitePt.y), dPs = DM.hypot(pt0.x - sitePt.x, pt0.y - sitePt.y);
      if(dBs < 750 && dPs > dBs + 450 && memoPath(candBot, pt0) > 880) return false;
    }
    return !memoUnsafe(candBot, pt0);
  };
  var safeSpotFor = function(candBot, sl0, lu0, usedIds){
    var luKey = lu0 && (lu0.naiId || lu0.id);
    if(lu0 && (!usedIds || !usedIds[luKey]) && (!lu0.mv || lu0.mv === "none") && spotOk(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
    var alt = typeof naiSafeAltLineup === "function" ? naiSafeAltLineup(candBot, team, tt.site, "exec", sl0.type, sl0.to, usedIds) : null;
    if(alt && (!alt.mv || alt.mv === "none") && spotOk(candBot, alt.from, alt)) return {from: alt.from, lu: alt};
    if((!usedIds || !usedIds[luKey]) && spotOk(candBot, sl0.from, lu0)) return {from: sl0.from, lu: lu0};
    return (alt && spotOk(candBot, alt.from, alt)) ? {from: alt.from, lu: alt} : null;
  };
  var runComboPlan = function(cand, commit){
    var cModeL = cand.mode || "exec";
    var lAssigned = 0, lCrit = 0, lSlots = [], lFlash = false, lSmokeEta = 0;
    var usedStock = {}, botChains = {}, usedNaiIds = {};
    ts.forEach(function(ob){
      [ob.nadeTask].concat(ob.nadeQueue || []).forEach(function(tk){
        if(!tk) return;
        if(tk.luId) usedNaiIds[tk.luId] = 1;
        if(tk.lineup && tk.from){
          var ch0 = botChains[ob.id] || (botChains[ob.id] = []);
          ch0.push({ from: tk.from, throwTick: tk.notBefore || tick });
        }
      });
    });
    var slotPri = function(t){ return t === "smoke" ? 0 : (t === "molly" || t === "inc" ? 1 : 2); };
    var sortedSlots = cand.slots.slice().sort(function(a, b){
      return (slotPri(a["type"]) - slotPri(b["type"])) || (a.clk - b.clk) || (a.idx - b.idx);
    });
    var intentMap = {};
    if(tt.comboIntent && tt.comboIntent.comboId === cand.combo.id && Array.isArray(tt.comboIntent.slots)){
      tt.comboIntent.slots.forEach(function(cs){
        if(!cs || !cs.plannedOwner) return;
        if(cs.idx != null) intentMap["i:" + cs.idx] = cs.plannedOwner;
        var clid = cs.naiId || cs.lid; if(clid) intentMap["l:" + clid] = cs.plannedOwner;
        intentMap["k:" + (isFireNade(cs.type) ? "molly" : cs.type) + "|" + (cs.dest || "")] = cs.plannedOwner;
      });
    }
    var baseImpactTick = (tt.phase === "setup" && tt.execTick) ? Math.max(tick + 120, tt.execTick) : (tick + (cModeL === "pop" ? 120 : 180));
    sortedSlots.forEach(function(sl){
      var lu = typeof naiLineupById === "function" ? naiLineupById(sl.naiId || sl.lid) : null;
      var luKeyI = (lu && (lu.naiId || lu.id)) || sl.naiId || sl.lid || null;
      if(lu && lu.trigger === "insta"){
        var instaDone = !!(luKeyI && nadeFlags["naiInsta_" + luKeyI]) || (sl.type === "smoke" && smokeCovered(sl.to.x, sl.to.y, team, sl.to.z));
        if(instaDone){
          var iOwner = (tt.comboIntent && Array.isArray(tt.comboIntent.slots) && tt.comboIntent.slots.filter(function(cs){ return cs && (cs.naiId || cs.lid) === luKeyI && cs.plannedOwner; })[0]);
          lAssigned++;
          if(sl.type === "smoke") lCrit++;
          if(sl.type === "flash") lFlash = true;
          lSlots.push({
            type: sl.type, dest: sl.dest || "", lid: luKeyI,
            owner: (iOwner && iOwner.plannedOwner) || sl.plannedOwner || null,
            from: sl.from ? {x: sl.from.x, y: sl.from.y, z: sl.from.z} : null,
            to: sl.to ? {x: sl.to.x, y: sl.to.y, z: sl.to.z} : null,
            flightTicks: execSlotFlightTicks(sl, lu), growTicks: sl.type === "smoke" ? SMOKE_GROW : 0,
            syncThrowTick: roundStartTick, impactTick: roundStartTick + execSlotFlightTicks(sl, lu),
            status: "effect", thrownTick: roundStartTick, effectTick: tick
          });
          return;
        }
      }
      if(lu && lu.pickupOnly && !ts.some(function(o){ return o.team === team && naiBotCanThrow(o, lu); })) return;
      if(sl.type === "smoke" && smokeCovered(sl.to.x, sl.to.y, team, sl.to.z)) return;
      var targetImpact = execSlotTargetImpact(sl.type, baseImpactTick, lSmokeEta, entryTravelT);
      var slOwn = sl.plannedOwner || intentMap["i:" + sl.idx] || intentMap["l:" + (sl.naiId || sl.lid)] || intentMap["k:" + (isFireNade(sl.type) ? "molly" : sl.type) + "|" + (sl.dest || "")] || null;
      var slEval = slOwn ? Object.assign({}, sl, { plannedOwner: slOwn }) : sl;
      var evals = [];
      var nonLurkInitN = ts.filter(function(o){ return o.tRole !== "lurker"; }).length;
      var tEntInit = (tt.site && GEO[tt.site] && GEO[tt.site].tEntry) ? GEO[tt.site].tEntry : sitePt;
      ts.forEach(function(b){
        if(b.team !== team || b.tRole === "lurker" || b.planting || b.defusing || b._sawEnemy) return;
        if(tCarrierPlantUrgent(b, tt.site, carrier)) return;
        if(nonLurkInitN >= 2 && b.tRole === "entry" && (sl.type !== "flash" || (tEntInit && DM.hypot(sl.from.x - tEntInit.x, sl.from.y - tEntInit.y) > 220) || DM.hypot(b.x - sl.from.x, b.y - sl.from.y) > 120)) return;
        if(b.post && /^(plantspot|fetch|save|contact|tradeR)/.test(b.post.tag)) return;
        if(typeof taskCanSet === "function" && !taskCanSet(b, "lineup:exec")) return;
        if(sitePt && onSite(sitePt, b.x, b.y) && DM.hypot(sl.from.x - sitePt.x, sl.from.y - sitePt.y) > DM.hypot(b.x - sitePt.x, b.y - sitePt.y) + 180) return;
        var tp = isFireNade(sl.type) ? fireNadeOwned(b) : sl.type;
        if(!tp || !b.nades) return;
        var canonB = isFireNade(tp) ? "molly" : tp;
        var sameCanon = function(tp0){ return canonB === "molly" ? isFireNade(tp0) : tp0 === tp; };
        var busyExisting = (b.nadeTask && sameCanon(b.nadeTask.type) ? 1 : 0) + (b.nadeQueue || []).filter(function(q){ return sameCanon(q.type); }).length;
        if((b.nades[tp] || 0) - busyExisting - (usedStock[b.id + "|" + tp] || 0) <= 0) return;
        if(!npCanUse(b, tp, "exec", null, "*")) return;
        if(b.nadeTask && !b.nadeTask.lineup) return;
        var sp = safeSpotFor(b, sl, lu, usedNaiIds);
        if(!sp) return;
        var ev = execEvalAssign(b, slEval, sp.from, sp.lu, botChains[b.id] || [], baseImpactTick, targetImpact, carrier, sitePt, memoPath, memoUnsafe);
        if(ev) evals.push(ev);
      });
      evals.sort(function(a, c){ return a.score - c.score; });
      for(var ci = 0; ci < evals.length; ci++){
        var pickEv = evals[ci], pickB = pickEv.bot, useFrom = pickEv.from, useLu = pickEv.lu, realType = pickEv.realType;
        var nbTick = Math.max(tick, pickEv.nbTick);
        var untilTick = Math.max(pickEv.untilTick, nbTick + 7*TICK_HZ);
        var okSlot = true;
        if(commit){
          var whyTxt = "комбо «" + (cand.combo.label || sl.dest || realType) + "» → " + (sl.dest || "");
          var goalTag = realType === "smoke" ? "exec_isolate" : isFireNade(realType) ? "clear_angle" : realType === "flash" ? "flash_peek" : "tactical";
          var canonKey = isFireNade(realType) ? "molly" : realType;
          var npHit = (pickB._nplan || []).filter(function(x){ return x && (isFireNade(x.t) ? canonKey === "molly" : x.t === realType) && x.boughtAt != null; })[0];
          var res = assignNade(pickB, realType, sl.to, whyTxt, {
            lineup: true, from: useFrom, until: untilTick, notBefore: nbTick,
            exec: true, npm: "exec", bkey: "T.exec.combo." + sl.idx,
            comboId: cand.combo.id, site: tt.site, planEpoch: epNum,
            luId: (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid || null,
            posTolPx: (useLu && useLu.posTolPx) ? useLu.posTolPx : null,
            aimYaw: (useLu && useLu.aim && useLu.aim.yaw != null) ? useLu.aim.yaw : null,
            aimPitch: (useLu && useLu.aim && useLu.aim.pitch != null) ? useLu.aim.pitch : null,
            aimDuck: !!(useLu && useLu.aim && useLu.aim.duck),
            naiRunup: (useLu && useLu.runup) ? useLu.runup : null,
            plannedAt: (tt.comboIntent && tt.comboIntent.plannedAt != null) ? tt.comboIntent.plannedAt : tick,
            boughtAt: npHit ? npHit.boughtAt : null,
            peekFor: (realType === "flash" && entryBot && entryBot !== pickB) ? entryBot.id : null,
            allowQueue: true, maxQueue: 4, skipSelfWhy: true, skipRouteCheck: true,
            source: "combo", goal: goalTag
          });
          okSlot = !!res.ok;
        }
        if(okSlot){
          if(!commit) usedStock[pickB.id + "|" + realType] = (usedStock[pickB.id + "|" + realType] || 0) + 1;
          var ch = botChains[pickB.id] || (botChains[pickB.id] = []);
          ch.push({ from: useFrom, throwTick: nbTick });
          var uId = (useLu && (useLu.naiId || useLu.id)) || sl.naiId || sl.lid;
          if(uId) usedNaiIds[uId] = 1;
          lAssigned++;
          if(realType === "smoke"){ lCrit++; lSmokeEta = Math.max(lSmokeEta, pickEv.arrivalImpact); }
          if(realType === "flash") lFlash = true;
          lSlots.push({
            uid: "sl:" + epNum + ":" + (sl.idx != null ? sl.idx : lSlots.length) + ":" + (uId || realType) + ":" + pickB.id,
            type: realType, dest: sl.dest || "", lid: uId || null,
            owner: pickB.id, flightTicks: pickEv.flightT, growTicks: pickEv.growT,
            from: useFrom ? {x: useFrom.x, y: useFrom.y, z: useFrom.z} : null,
            to: sl.to ? {x: sl.to.x, y: sl.to.y, z: sl.to.z} : null,
            syncThrowTick: nbTick, impactTick: pickEv.arrivalImpact,
            status: "assigned", thrownTick: null, effectTick: null
          });
          break;
        }
      }
    });
    return { assigned: lAssigned, critCount: lCrit, flashAssigned: lFlash, slots: lSlots };
  };
  var bestPick = null, bestPickEval = -1e9;
  var aliveNonLurk = ts.filter(function(o){ return o.tRole !== "lurker"; }).length;
  var liveNonLurkSmokes = ts.reduce(function(acc, o){
    return acc + ((o.tRole !== "lurker" && o.nades) ? (o.nades.smoke || 0) : 0);
  }, 0);
  var oldHasNonInstaSmoke = !!(tt.comboIntent && Array.isArray(tt.comboIntent.slots) &&
    tt.comboIntent.slots.some(function(s){ return s && s.type === "smoke" && s.trigger !== "insta"; }));
  for(var kIdx = 0; kIdx < Math.min(5, scoredCombos.length); kIdx++){
    var cand = scoredCombos[kIdx];
    var dry = runComboPlan(cand, false);
    if(dry.assigned <= 0) continue;
    var singleStubPen = (dry.assigned === 1 && cand.slots.length >= 2 && aliveNonLurk >= 2) ? -18 : 0;
    var intentBonus = (tt.comboIntent && tt.comboIntent.comboId === cand.combo.id && dry.assigned >= 2) ? 6 : 0;
    var evScore = dry.critCount * 10 + (dry.flashAssigned ? 4 : 0) + dry.assigned * 3 + intentBonus + singleStubPen + cand.score * 0.1;
    if(evScore > bestPickEval){ bestPickEval = evScore; bestPick = cand; }
  }
  if(bestPick){
    best = bestPick;
    var applied = runComboPlan(best, true);
    assigned = applied.assigned; critCount = applied.critCount;
    assignedSlots = applied.slots; flashAssigned = applied.flashAssigned;
  }
  if(assigned > 0){
    if(critCount > 0) nadeFlags.tExecSm = true;
    if(flashAssigned && !nadeFlags.peekFlashPlanned) nadeFlags.peekFlashPlanned = tick;
    logEvent("T: командный план выхода на " + tt.site + " [" + (best.mode || "exec") + "] — комбо «" + best.combo.label + "» (" + best.variant + ", слотов: " + assigned + ")");
  }
  var keepOldMulti = !!(assigned === 1 && aliveNonLurk >= 2 && tt.comboIntent && tt.comboIntent.site === tt.site && Array.isArray(tt.comboIntent.slots) && tt.comboIntent.slots.length >= 2 && tt.phase === "setup" && (!oldHasNonInstaSmoke || liveNonLurkSmokes > 0));
  var planComboId = keepOldMulti ? tt.comboIntent.comboId : best.combo.id;
  var planLabel = keepOldMulti ? tt.comboIntent.label : best.combo.label;
  var planCatSlots = (keepOldMulti && tt.comboIntent.catalogSlots) ? tt.comboIntent.catalogSlots : (best.catalogSlots || (best.combo && Array.isArray(best.combo.slots) ? best.combo.slots.length : best.slots.length));
  var planReqSlots = (keepOldMulti && tt.comboIntent.requiredSlots != null) ? tt.comboIntent.requiredSlots : (best.requiredSlots != null ? best.requiredSlots : critCount || best.slots.length);
  var planOptSlots = Math.max(0, planCatSlots - planReqSlots);
  tt._execPlan = {key: key, site: tt.site, tacId: tt.tac ? tt.tac.id : null, planEpoch: epNum, mode: best.mode || "exec", comboId: planComboId, label: planLabel, variant: best.variant, catalogSlots: planCatSlots, requiredSlots: planReqSlots, optionalSlots: planOptSlots, targetSlots: best.slots.length, slotsAssigned: assigned, critCount: critCount, slots: assignedSlots, builtAt: tick};
  var prevIntent = (tt.comboIntent && tt.comboIntent.comboId === planComboId) ? tt.comboIntent : null;
  var prevSlots = (prevIntent && Array.isArray(prevIntent.slots)) ? prevIntent.slots : [];
  var wingConflict = function(list, ownerId, fromPt){
    if(!ownerId || !fromPt) return false;
    return list.some(function(ms){
      if(!ms || (ms.plannedOwner || ms.owner) !== ownerId || !ms.from) return false;
      var nd = typeof npNavDistPts === "function" ? npNavDistPts(ms.from, fromPt, "T") : DM.hypot(ms.from.x - fromPt.x, ms.from.y - fromPt.y);
      return !isFinite(nd) || nd > 450;
    });
  };
  var mergedSlots = [];
  assignedSlots.forEach(function(as){
    var matchP = prevSlots.filter(function(ps){ return ps && ps.type === as.type && ps.dest === as.dest; })[0];
    var candAs = (matchP && matchP.plannedOwner && !as.plannedOwner && !wingConflict(mergedSlots, matchP.plannedOwner, as.from))
      ? Object.assign({}, as, { plannedOwner: matchP.plannedOwner })
      : as;
    mergedSlots.push(candAs);
  });
  prevSlots.forEach(function(ps){
    if(!ps) return;
    if(liveNonLurkSmokes === 0 && ps.type === "smoke" && ps.trigger !== "insta") return;
    if(!mergedSlots.some(function(ms){ return ms.type === ps.type && ms.dest === ps.dest; })){
      var keepOwner = ps.plannedOwner && !wingConflict(mergedSlots, ps.plannedOwner, ps.from) ? ps.plannedOwner : null;
      mergedSlots.push(keepOwner === ps.plannedOwner ? ps : Object.assign({}, ps, { plannedOwner: null }));
    }
  });
  var countNeededSlots = function(slotList){
    return slotList.reduce(function(acc, s){
      var k = isFireNade(s.type) ? "molly" : s.type;
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {smoke:0, flash:0, molly:0, he:0});
  };
  var calcNeeded = (prevIntent && prevIntent.needed && !(liveNonLurkSmokes === 0 && oldHasNonInstaSmoke))
    ? prevIntent.needed
    : countNeededSlots((liveNonLurkSmokes === 0 && oldHasNonInstaSmoke) ? mergedSlots : best.combo.slots);
  tt.comboIntent = Object.assign({}, tt.comboIntent || {}, { site: tt.site, mode: best.mode || "exec", comboId: planComboId, label: planLabel, needed: calcNeeded, slots: mergedSlots });
  return tt._execPlan;
}
function naiPickAndAssign(team, pool, lu, whyPrefix, execFlag, npmOpt, luZOpt, isInsta){
  if(!lu || !lu.from || !lu.to) return null;
  var npm = npmOpt || (execFlag ? "exec" : "now");
  var luZ = luZOpt !== undefined ? luZOpt : ((npm === "now" || npm === "exec") ? (team === "CT" ? npZoneAt(lu.from.x, lu.from.y) : npZoneAt(lu.to.x, lu.to.y)) : null);
  var canonT = typeof nadeCanonType === "function" ? nadeCanonType(lu.type) : lu.type;
  if(typeof utilGoalDup === "function" && utilGoalDup(team, canonT, lu.to, {lineup: true})) return null;
  if(lu.type === "smoke" && smokeCovered(lu.to.x, lu.to.y, team, lu.to.z)) return null;
  var maxD = execFlag ? 720 : (isInsta ? 540 : 360), distMap = {};
  if(typeof luPhysicsValid === "function" && !luPhysicsValid(lu)) return null;
  var reqTag = (execFlag || isInsta) ? "lineup:exec" : "lineup";
  var cands = pool.filter(function(o){
    if(o.nadeTask || (o.nadeQueue && o.nadeQueue.length) || o._sawEnemy || o.planting || o.defusing) return false;
    if(execFlag && o.post && /^(plantspot|fetch|save|contact|tradeR)/.test(o.post.tag)) return false;
    if(DM.hypot(o.x - lu.from.x, o.y - lu.from.y) > maxD) return false;
    if(!taskCanSet(o, reqTag)) return false;
    if(!naiBotCanThrow(o, lu)) return false;
    var nt = isFireNade(lu.type) ? (fireNadeOwned(o) || lu.type) : lu.type;
    if(!npCanUse(o, nt, npm, isInsta ? null : luZ, execFlag ? "*" : (isInsta ? "insta" : null))) return false;
    if(!isInsta && typeof luBehind === "function" && luBehind(o, lu.from)) return false;
    if(lu.type === "flash" && typeof flashTeammateRisk === "function" && flashTeammateRisk(o, lu.to, 96).severe) return false;
    if(isFireNade(nt) || nt === "he"){
      var rad = (isFireNade(nt) ? fireRangePx(nt) : NADE[nt].radius) + 40;
      if(bots.some(function(a){
        if(a.team !== team) return false;
        return a.alive && (DM.hypot(a.x - lu.to.x, a.y - lu.to.y) < rad || (a.post && DM.hypot(a.post.x - lu.to.x, a.post.y - lu.to.y) < rad));
      })) return false;
    }
    var d = pathLenTo(o, lu.from.x, lu.from.y);
    if(d > maxD) return false;
    if(typeof luPathUnsafe === "function" && luPathUnsafe(o, lu.from)) return false;
    distMap[o.id] = d;
    return true;
  }).sort(function(a, c){
    return distMap[a.id] - distMap[c.id];
  });
  for(var ci = 0; ci < cands.length; ci++){
    var cand = cands[ci];
    var realT = isFireNade(lu.type) ? (fireNadeOwned(cand) || lu.type) : lu.type;
    var tSec = distMap[cand.id] / (SPEED * weaponSpeedMul(cand));
    var whyTxt = whyPrefix + " «" + (lu.origin ? lu.origin + " → " : "") + (lu.dest || LU_TYPE[realT] || realT) + "»";
    var res = assignNade(cand, realT, lu.to, whyTxt, {
      lineup: true, from: lu.from, until: tick + Math.max(8, Math.ceil(tSec + 5)) * TICK_HZ, notBefore: 0,
      exec: !!execFlag, tag: reqTag, npm: npm, luZ: isInsta ? null : luZ,
      site: (execFlag || isInsta) ? ((team === "T" && teamTac.T) ? teamTac.T.site : (lu.site || null)) : ((lu.site && lu.site !== "any") ? lu.site : null),
      planEpoch: ((execFlag || isInsta) && team === "T" && teamTac.T) ? teamTac.T.planEpoch : null,
      luId: lu.naiId || lu.id || null,
      posTolPx: lu.posTolPx || null,
      aimYaw: lu.aim && lu.aim.yaw != null ? lu.aim.yaw : null,
      aimPitch: lu.aim && lu.aim.pitch != null ? lu.aim.pitch : null,
      aimDuck: !!(lu.aim && lu.aim.duck),
      naiRunup: lu.runup || null, allowBehind: !!isInsta, skipSelfWhy: true, skipRouteCheck: true, source: isInsta ? "insta" : "nades_ai",
      goal: execFlag ? "exec_isolate" : (npm === "retake" ? "retake" : "block_los")
    });
    if(res.ok){
      logEvent(cand.id + ": " + whyTxt);
      return cand;
    }
  }
  return null;
}
// Тактический выбор лайнапов nades.ai для CT (старт/мид/колл/ретейк) и T (инста мид + добор открытых секторов на выходе)
function naiTacticalTickCT(ct, since){
  var team = "CT";
  if(roundState !== "live" || tick % 16 !== 0) return;
  if(typeof naiIndex !== "function" || !naiIndex().lineups.length) return;
  var cts = bots.filter(function(o){
    if(o.team !== team) return false;
    return o.alive;
  });
  // 1. CT старт/инста/тайминг (мид и сайты) через комбо или одиночные nades.ai
  if(!nadeFlags.naiCtStart && bomb.state !== "planted" && since >= 0 && since <= 18*TICK_HZ && cts.length >= 2){
    var setupId = ct && ct.setup && ct.setup.id;
    var assignedCt = 0, usedLuCt = {};
    ["mid", "A", "B"].forEach(function(sk){
      if(assignedCt >= 2) return;
      var instaCt = naiLineupsBy(team, sk, "insta", null);
      var timedCt = since >= 2*TICK_HZ ? naiLineupsBy(team, sk, "timed", null) : [];
      var cands = instaCt.concat(timedCt).filter(function(lu){
        if(usedLuCt[lu.id] || (lu.pickupOnly && !cts.some(function(o){
          if(o.team !== team) return false;
          return naiBotCanThrow(o, lu);
        }))) return false;
        if(lu.trigger === "insta" && !cts.some(function(o){ return DM.hypot(o.x - lu.from.x, o.y - lu.from.y) <= 220; })) return false;
        if(typeof luOpenToFoe === "function" && luOpenToFoe(lu)) return false;
        if(lu.type !== "flash" && typeof npFoeMaybe === "function" && !npFoeMaybe(team, lu.to)) return false;
        return true;
      }).sort(function(a, c){
        var ia = a.trigger === "insta" ? 0 : 1, ic = c.trigger === "insta" ? 0 : 1;
        if(ia !== ic) return ia - ic;
        var ord = {smoke:0, inc:1, molly:1, he:2, flash:3};
        var sA = (ord[a.type] != null ? ord[a.type] : 4), sC = (ord[c.type] != null ? ord[c.type] : 4);
        return sA - sC;
      });
      var cbList = since >= 2*TICK_HZ && setupId ? naiCombosBy(team, sk, setupId) : [];
      if(cbList.length && cbList[0].slots){
        var cbLu = [];
        cbList[0].slots.forEach(function(sl){ var l0 = naiLineupById(sl.naiId || sl.lid); if(l0 && !l0.q) cbLu.push(l0); });
        cands = cbLu.concat(cands);
      }
      for(var i = 0; i < cands.length && assignedCt < 2; i++){
        if(usedLuCt[cands[i].id]) continue;
        var pk = naiPickAndAssign(team, cts, cands[i], cands[i].trigger === "insta" ? "nades.ai инста" : "nades.ai старт", false, "now", npZoneAt(cands[i].from.x, cands[i].from.y), cands[i].trigger === "insta");
        if(pk){ usedLuCt[cands[i].id] = 1; assignedCt++; break; }
      }
    });
    if(assignedCt >= 2 || since >= 12*TICK_HZ) nadeFlags.naiCtStart = true;
  }
  // 2. CT реакция на колл / ретейк через nades.ai
  var ctCallSite = ct && ct.call && ct.call.count >= 2 && ct.call.site;
  if(bomb.state === "planted" && !nadeFlags.naiCtRetake && cts.length >= 1){
    var rSite = typeof ctBombSite === "function" ? ctBombSite() : ctCallSite;
    if(rSite && !(ct && ct.saving)){
      var retCands = naiLineupsBy(team, rSite, "retake", null).concat(naiLineupsBy(team, rSite, "timed", null).filter(function(l){ return l && l.type !== "smoke"; }));
      var gotR = false;
      for(var ri = 0; ri < retCands.length && !gotR; ri++){
        var rl = retCands[ri];
        if(rl && rl.type === "smoke" && typeof retakeSmokeLineRelevant === "function" && !retakeSmokeLineRelevant(rl.to, rSite)) continue;
        if(naiPickAndAssign(team, cts, rl, "nades.ai ретейк", false, "retake", null)) gotR = true;
      }
      if(gotR || since >= 70*TICK_HZ) nadeFlags.naiCtRetake = true;
    }
  } else if(ctCallSite && !nadeFlags.naiCtCall && bomb.state !== "planted" && cts.length >= 2){
    var callCands = naiLineupsBy(team, ctCallSite, "timed", null).filter(function(lu){
      return lu.type === "smoke" || lu.type === "inc" || lu.type === "he" || lu.type === "flash";
    });
    var gotC = false;
    for(var ci = 0; ci < callCands.length && !gotC; ci++){
      if(naiPickAndAssign(team, cts, callCands[ci], "nades.ai колл", false, "call", null)) gotC = true;
    }
    if(gotC) nadeFlags.naiCtCall = true;
  }
}
function naiTacticalTickT(tt, carrier, since){
  var team = "T";
  var fastInstaWin = !nadeFlags.naiTInsta && since >= 0 && since <= 2 * TICK_HZ && (since <= 4 || tick % 4 === 0);
  if(roundState !== "live" || !tt || (tick % 16 !== 0 && !fastInstaWin)) return;
  if(typeof naiIndex !== "function" || !naiIndex().lineups.length) return;
  var ts = bots.filter(function(o){
    if(o.team !== team) return false;
    return o.alive;
  });
  // 3. T инста (со спавна под выбранное комбо или ранний мид/сайт контроль) при не-раш тактике
  if(!nadeFlags.naiTInsta && tt.tac && tt.tac.style !== "rush" && tt.phase === "setup" && bomb.state !== "planted" && since >= 0 && since <= 8*TICK_HZ && ts.length >= 3){
    var ciInstaSlots = (tt.comboIntent && Array.isArray(tt.comboIntent.slots)) ? tt.comboIntent.slots.filter(function(sl){
      if(!sl || !sl.from) return false;
      var luS = naiLineupById(sl.naiId || sl.lid);
      return (luS && luS.trigger === "insta") || sl.trigger === "insta";
    }) : [];
    if(ciInstaSlots.length){
      var comboInstaCount = 0;
      ciInstaSlots.forEach(function(sl){
        var luS = naiLineupById(sl.naiId || sl.lid);
        if(!luS) return;
        var lidKey = luS.naiId || luS.id;
        if(nadeFlags["naiInsta_" + lidKey]){ comboInstaCount++; return; }
        // Кандидаты по спавну: #1 кто стоит прямо на этой точке спавна (<= 80u, даже entry/carrier), #2 plannedOwner, #3 ближайший T (<= 520u)
        var poolI = ts.filter(function(o){
          var dSp = DM.hypot(o.x - luS.from.x, o.y - luS.from.y);
          if(dSp <= 80) return true;
          if(o.tRole === "lurker" || (carrier && carrier === o)) return false;
          return dSp <= 520;
        }).sort(function(a, c){
          var da = DM.hypot(a.x - luS.from.x, a.y - luS.from.y), dc = DM.hypot(c.x - luS.from.x, c.y - luS.from.y);
          var sa = da <= 80 ? 0 : (sl.plannedOwner === a.id ? 1 : 2);
          var sc = dc <= 80 ? 0 : (sl.plannedOwner === c.id ? 1 : 2);
          return (sa - sc) || (da - dc);
        });
        for(var pi = 0; pi < poolI.length; pi++){
          var pickC = naiPickAndAssign(team, [poolI[pi]], luS, "nades.ai инста", false, "now", null, true);
          if(pickC){
            nadeFlags["naiInsta_" + lidKey] = 1;
            sl.plannedOwner = pickC.id;
            sl.owner = pickC.id;
            sl.status = "assigned";
            comboInstaCount++;
            break;
          }
        }
      });
      if(comboInstaCount >= ciInstaSlots.length || since >= 7*TICK_HZ) nadeFlags.naiTInsta = true;
    } else {
      var instaPool = ts.filter(function(o){
        return o.tRole !== "lurker" && !(carrier && carrier === o);
      });
      var iCands = naiLineupsBy(team, "mid", "insta", "smoke").concat(naiLineupsBy(team, tt.site, "insta", "smoke")).concat(naiLineupsBy(team, "mid", "insta", null));
      var gotI = 0;
      for(var ii = 0; ii < iCands.length && gotI < 2; ii++){
        var pickI = naiPickAndAssign(team, instaPool, iCands[ii], "nades.ai инста", false, "now", null, true);
        if(pickI){
          nadeFlags["naiInsta_" + (iCands[ii].naiId || iCands[ii].id)] = 1;
          gotI++;
        }
      }
      if(gotI >= 2 || since >= 7*TICK_HZ) nadeFlags.naiTInsta = true;
    }
  }
  if(tick % 16 !== 0) return;
  // 4. T добор открытых секторов на выходе, если комбо не закрыло минимум 2 критичных смока
  var preExNow = typeof preExecNow === "function" && preExecNow(tt);
  if(!nadeFlags.naiTExecFill && (!tt.tac || tt.tac.style !== "rush") && (tt.phase === "execute" || preExNow) && bomb.state !== "planted" && ts.length >= 2){
    var ep = tt._execPlan;
    if(!ep || ep.critCount < 2){
      var covE = typeof sectorCoverageEval === "function" ? sectorCoverageEval(tt.site, team) : {open:[]};
      var openE = covE.open || [];
      var nonLurkFillN = ts.filter(function(o){ return o.tRole !== "lurker"; }).length;
      var execPool = ts.filter(function(o){ return o.tRole !== "lurker" && (nonLurkFillN < 2 || o.tRole !== "entry") && !(carrier && carrier === o) && !tCarrierPlantUrgent(o, tt.site, carrier); });
      var eCands = naiLineupsBy(team, tt.site, "exec", "smoke").concat(naiLineupsBy(team, tt.site, "exec", "molly")).sort(function(a, c){
        var tpA = a.type === "smoke" ? 0 : 1, tpC = c.type === "smoke" ? 0 : 1;
        if(tpA !== tpC) return tpA - tpC;
        var minDist = function(l0){
          if(!openE.length) return 0;
          var bestD = 1e9;
          openE.forEach(function(op){ var d = DM.hypot(op.x - l0.to.x, op.y - l0.to.y); if(d < bestD) bestD = d; });
          return bestD;
        };
        return minDist(a) - minDist(c);
      });
      var fillAdded = 0;
      for(var ei = 0; ei < eCands.length && fillAdded < 2; ei++){
        var pickedBot = naiPickAndAssign(team, execPool, eCands[ei], "nades.ai выход", eCands[ei].type === "smoke", eCands[ei].type === "smoke" ? "exec" : "now", null);
        if(pickedBot){
          fillAdded++;
          if(eCands[ei].type === "smoke" && ep && ep.site === tt.site && Array.isArray(ep.slots)){
            var flT = execSlotFlightTicks({ type: "smoke" }, eCands[ei]);
            ep.slots.push({
              type: "smoke", dest: eCands[ei].dest || "",
              lid: eCands[ei].naiId || eCands[ei].id || null,
              owner: pickedBot.id, flightTicks: flT, growTicks: SMOKE_GROW,
              syncThrowTick: tick, impactTick: tick + flT + SMOKE_GROW
            });
            ep.slotsAssigned = ep.slots.length;
            ep.critCount = (ep.critCount || 0) + 1;
          }
        }
      }
      if(fillAdded > 0) nadeFlags.tExecSm = true;
      if(fillAdded > 0 || (tt.phase === "execute" && tt.execStart != null && tick - tt.execStart > 3*TICK_HZ)) nadeFlags.naiTExecFill = true;
    } else {
      nadeFlags.naiTExecFill = true;
    }
  }
}
function utilityEpochPrune(team, curEpoch){
  bots.forEach(function(b){
    if(b.team !== team) return;
    if(!b.alive) return;
    if(b.nadeTask && b.nadeTask.planEpoch && b.nadeTask.planEpoch !== curEpoch){
      if(typeof nadeTaskEnd === "function") nadeTaskEnd(b, "смена эпохи плана", 1, true);
    }
  });
}
function utilityCoordTick(tt, ct, carrier){
  if(roundState !== "live") return;
  var curEpoch = tt && tt.planEpoch ? tt.planEpoch : 1;
  utilityEpochPrune("T", curEpoch);
  if(tt && (!tt.tac || tt.tac.style !== "rush") && (tt.phase === "execute" || (typeof preExecNow === "function" && preExecNow(tt)) || (typeof preExecWalk === "function" && preExecWalk(tt)))){
    execPlanBuild(tt, carrier || null, "T");
  }
  var since = tick - roundStartTick;
  naiTacticalTickCT(ct, since);
  naiTacticalTickT(tt, carrier || null, since);
}
function planRoundReset(){ FLASH_ASK_N = {}; }
