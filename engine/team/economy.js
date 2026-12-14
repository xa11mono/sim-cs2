// [хозяева: buyForPlayer, decideRoundType0, economySetMoney, smgFor] ---------- rounds ----------
var roundNum = 1, score = {CT:0, T:0};
var roundState = "live";
var roundEndTime = -1;
var ROUND_RESTART_DELAY_SEC = 5;   // (v564, В89) с до следующего раунда — владелец: «бегают ещё ~5 с» (было 3,5; в CS2 — 7)

var ROUND_TIME_SEC = 115;   // 1:55, как в CS2 (бомбы пока нет — по времени выигрывают CT)
var roundStartTime = 0;
var MATCH_WIN = 13, HALF_ROUNDS = 12; // MR12
// овертайм CS2: MR3 (половины по 3 раунда), $10000 в начале каждой половины,
// побеждает первый до 16 (затем 19, 22…); 15:15 — ещё овертайм
var OT_MONEY = 10000, OT_HALF = 3, OT_MAX = 4;
function regRounds(){ return HALF_ROUNDS*2; }
function otIndex(r){ r = r || roundNum; return r > regRounds() ? Math.floor((r - regRounds() - 1)/(OT_HALF*2)) : -1; }
function matchWinTarget(){ var oi = otIndex(); return oi < 0 ? MATCH_WIN : MATCH_WIN + OT_HALF*(oi+1); }
function lastOfHalfNow(){ if(roundNum === HALF_ROUNDS || roundNum === regRounds()) return true; return roundNum > regRounds() && (roundNum - regRounds()) % OT_HALF === 0; }
var matchNum = 1;

// ---------- экономика и закуп (шаг 3, план §4) ----------
// Считается ДО того, как боты начинают двигаться: по деньгам каждого и всей
// команды выбирается тип раунда, из него — что каждый покупает. Правила CS2:
//  • победа — $3250 каждому (по времени у CT тоже 3250);
//  • поражение — loss bonus 1400/1900/2400/2900/3400. Счётчик поражений
//    стартует с 1 (первое поражение сразу даёт 1900, как в CS2), растёт на 1
//    за поражение до 4, а победа уменьшает его на 1, а не обнуляет;
//  • T, проигравшие по времени, которые остались живы — $0 (не пытались
//    выиграть раунд, классическое правило);
//  • килл — награда оружия (SMG 600, винтовки/пистолеты 300, AWP 100);
//  • потолок $16000; погибший теряет оружие и броню, выживший сохраняет.
var LOSS_BONUS = [1400, 1900, 2400, 2900, 3400];
var WIN_REWARD = 3250;
var ARMOR_PRICE = 650, HELMET_UPGRADE = 350; // кевлар 650, кевлар+шлем 1000
var teamEco = {
  CT: {lossLevel: 1, roundType: "pistol", lastIncome: 0},
  T:  {lossLevel: 1, roundType: "pistol", lastIncome: 0}
};
var ROUND_TYPE_LABEL = {pistol:"пистолетный", eco:"эко", force:"форс-бай", half:"хаф-бай", full:"фулл-бай"};

function payRoundEconomy(winner, reason){
  ["CT","T"].forEach(function(team){
    var te = teamEco[team];
    var won = team === winner;
    var income = won ? ((reason === "bomb" || reason === "defuse") ? 3500 : WIN_REWARD) : LOSS_BONUS[Math.min(4, te.lossLevel)];
    // T проиграли, но успели заложить бомбу — каждому +$600 к loss bonus (CS2, с 23.05.2024; было $800)
    if(!won && team === "T" && bomb && (bomb.state === "planted" || bomb.state === "defused")) income += 600;
    var obsTeam = team === "CT" ? "T" : "CT", sumEst = 0, cntEst = 0;
    bots.forEach(function(b){ if(b.team === team){ sumEst += ecoKnowRow(obsTeam, b.id).m; cntEst++; } });
    var teamAvgEst = cntEst ? sumEst / cntEst : START_MONEY;
    bots.forEach(function(b){
      if(b.team !== team) return;
      var inc = income;
      if(!won && team === "T" && reason === "time" && b.alive) inc = 0;
      economySetMoney(b, Math.min(MAX_MONEY, b.money + inc));
      // (Г1) то же — в подсчёте соперника: калиброванные траты и доход по публичным правилам без чтения скрытых полей b
      var R = ecoKnowRow(obsTeam, b.id), spend = 0;
      if(roundNum === 1 || roundNum === HALF_ROUNDS + 1){
        spend = Math.min(R.m, Math.max(R.pistol && WEAPONS[R.pistol] ? WEAPONS[R.pistol].price : 0, 650));
      } else {
        if(R.gun && R.gun !== R.carry && WEAPONS[R.gun]) spend += WEAPONS[R.gun].price;
        if(R.pistol && WEAPONS[R.pistol]) spend += WEAPONS[R.pistol].price;
        if(R.gun){
          if(!R.armorEst && R.m - spend >= 650) spend += (team === "T" ? Math.min(1000, R.m - spend) : Math.min(850, R.m - spend));
          if(R.m - spend >= 500) spend += Math.min(team === "CT" ? 800 : 700, Math.round((R.m - spend) * 0.35));
        } else if(!R.gun && !R.pistol && !b.alive){
          if(teamAvgEst >= 3800 && R.m >= 3800) spend += Math.min(R.m, team === "CT" ? 4100 : 3700);
          else if(teamAvgEst >= 2400 && R.m >= 2400) spend += Math.min(R.m, 1800);
        } else if(R.pistol && !R.armorEst && R.m - spend >= 650 && teamAvgEst >= 2300){
          spend += 650;
        }
      }
      R.m = Math.min(MAX_MONEY, Math.max(0, R.m - spend) + inc);
      R.carry = b.alive ? (R.gun || R.carry) : null;
      R.armorEst = !!(b.alive && (R.armorEst || R.gun));
      R.gun = null; R.pistol = null;
    });
    te.lastIncome = income;
    if(roundNum === 1 || roundNum === HALF_ROUNDS+1) te.wonPistol = won;
    te.lossLevel = won ? Math.max(0, te.lossLevel-1) : Math.min(4, te.lossLevel+1);
  });
}

function sideOk(w, team){ return w.side === "both" || w.side === team; }
function rifleFor(team, b){
  if(team !== "CT") return WEAPONS.AK;
  // (7) у каждого CT своя винтовка: примерно половина играет с M4A1-S
  if(b && hashRand(pHash(b.id)*7 + 3) < 0.5) return WEAPONS.M4S;
  return WEAPONS.M4;
}
// (v271) какое ПП берут — доли у про на форсах (tools/pro/buy_pro.py, data/pro/buys.json): CT — MP9 90%, MP7 7%;
// T — MAC-10 87%, MP7 10%, UMP 2% (было: UMP 25%, MP7 20% у всех — у про UMP почти не берут)
function smgFor(team, b){
  if(b){ var h = hashRand(pHash(b.id)*11 + roundNum*3 + 5);
    if(team === "CT"){ if(h < 0.07) return WEAPONS.MP7; }
    else { if(h < 0.10) return WEAPONS.MP7; if(h < 0.12) return WEAPONS.UMP; } }
  return team === "CT" ? WEAPONS.MP9 : WEAPONS.MAC10;
}
// (v271, Т4-P3) пистолет на эко/форсе: сначала данные карты MAP.pro.pistol, фолбэк — общая про-таблица (tools/pro/buy_pro.py)
var DEFAULT_PRO_PISTOL = {
  eco:   {CT:[["FIVE7",0.32],["DEAGLE",0.21],["P250",0.06]], T:[["TEC9",0.34],["DEAGLE",0.255],["P250",0.08]]},
  force: {CT:[["FIVE7",0.44],["DEAGLE",0.21],["P250",0.03]], T:[["TEC9",0.42],["DEAGLE",0.24],["P250",0.06]]}
};
var PRO_PISTOL = (MAP.pro && MAP.pro.pistol) || DEFAULT_PRO_PISTOL;
function proPistol(b, kind, salt){
  var L = PRO_PISTOL[kind][b.team], h = hashRand(pHash(b.id)*17 + roundNum*7 + matchNum*3 + salt), acc = 0;
  for(var i = 0; i < L.length; i++){ acc += L[i][1]; if(h < acc) return L[i][0]; }
  return null;
}
function pHash(id){ var h = 0; for(var i=0;i<id.length;i++) h = (h*31 + id.charCodeAt(i)) % 100003; return h; }
// сколько не хватает до полного закупа (винтовка + кевлар/шлем) с учётом того, что уже есть
function fullNeedU(b){ return fullNeed(b) + (b.team === "CT" ? 500 : 300); } // + гранаты
function fullNeed(b){
  var need = 0;
  var cur = b.primary ? WEAPONS[b.primary] : null;
  if(!cur || cur.tier < 6) need += rifleFor(b.team).price;
  var ahp = armorHpOf(b);   // (v357) прочность ниже тесного порога — броню докупать
  if(ahp < ARMOR_REBUY.tight) need += ARMOR_PRICE + (b.helmet ? 0 : HELMET_UPGRADE);
  else if(!b.helmet) need += HELMET_UPGRADE + (ahp < 100 ? ARMOR_PRICE : 0);
  return need;
}
function nextLossIncome(team){ return LOSS_BONUS[Math.min(4, teamEco[team].lossLevel)]; }

// (Г1, 04.11, внешний аудит — проверено: читались настоящие деньги и оружие соперника с шумом ±$500) оценка денег соперника — из того,
// что команда знает, как про: старт половины $800; доход по правилам игры (победа / бонус за поражения / плант / T, доживший до конца
// времени, — 0; всё это видно по ходу матча); награды за убийства — из киллфида; траты — оружие, с которым врага видели в этом раунде
// (если не принёс его из прошлого, дожив). Броню и гранаты команда не видит — их в тратах нет (оценка денег поэтому чуть завышена).
// Сохранённые винтовки — у тех, кто дожил до конца раунда с увиденной у него винтовкой
var ECO_KNOW = {CT:{}, T:{}, _start: START_MONEY};   // команда → id врага → {m: деньги по подсчёту, gun: лучшее увиденное в раунде, carry: дожил с ним}
function ecoKnowReset(startMoney){ ECO_KNOW = {CT:{}, T:{}, _start: startMoney != null ? startMoney : START_MONEY}; }
function ecoKnowRow(team, id){ var K = ECO_KNOW[team], m0 = ECO_KNOW._start != null ? ECO_KNOW._start : START_MONEY; return K[id] || (K[id] = {m: m0, gun: null, carry: null, pistol: null, armorEst: false, hadAwpR: -99}); }
function ecoKnowSeeTick(){
  bots.forEach(function(b){ if(!b.alive || !b._visible) return;
    // (изоляция, P-C) видимое основное (seenPrimary) и пистолет (seenSecondary), а не скрытый слот
    b._visible.forEach(function(e){
      var R = ecoKnowRow(b.team, e.id);
      var k = seenPrimary(e, b), W = k && WEAPONS[k];
      if(W){ if(!R.gun || W.price > WEAPONS[R.gun].price) R.gun = k; if(k === "AWP") R.hadAwpR = roundNum; }
      var pk = typeof seenSecondary === "function" ? seenSecondary(e, b) : null, PW = pk && WEAPONS[pk];
      if(PW && (!R.pistol || PW.price > WEAPONS[R.pistol].price)) R.pistol = pk;
    });
  });
}
function ecoKnowKill(killer, reward, wkey){
  if(!killer) return;
  var R = ecoKnowRow(killer.team === "CT" ? "T" : "CT", killer.id);
  R.m = Math.min(MAX_MONEY, R.m + reward);
  var W = wkey && WEAPONS[wkey];
  if(W){
    if(W.slot === "primary"){ if(!R.gun || W.price > WEAPONS[R.gun].price) R.gun = wkey; if(wkey === "AWP") R.hadAwpR = roundNum; }
    else if(W.slot === "secondary" && W.price > 0){ if(!R.pistol || W.price > WEAPONS[R.pistol].price) R.pistol = wkey; }
  }
}
function ecoKnowBonus(b, amount){
  if(!b || !amount) return;
  var R = ecoKnowRow(b.team === "CT" ? "T" : "CT", b.id);
  R.m = Math.min(MAX_MONEY, R.m + amount);
}
function enemyEcoGuess(team){
  var en = team === "CT" ? "T" : "CT", ms = bots.filter(function(b){ return b.team === en; });
  var avg = ms.reduce(function(a, b){ return a + ecoKnowRow(team, b.id).m; }, 0) / Math.max(1, ms.length);
  var guns = ms.filter(function(b){ var R = ecoKnowRow(team, b.id), c = R.carry || R.gun; return c && WEAPONS[c].tier >= 5; }).length; // винтовки (видели или сохранили)
  var halfGuns = ms.filter(function(b){ var R = ecoKnowRow(team, b.id), c = R.carry || R.gun; return c && WEAPONS[c].tier === 4; }).length; // ПП/FAMAS/GALIL — признак half/force
  var awpCarried = ms.filter(function(b){ return ecoKnowRow(team, b.id).carry === "AWP"; }).length;
  var richPlayers = ms.filter(function(b){ return ecoKnowRow(team, b.id).m >= 4750; }).length;
  var canFullCnt = ms.filter(function(b){ var R = ecoKnowRow(team, b.id), c = R.carry || R.gun; return (c && WEAPONS[c].tier >= 5) || R.m >= (en === "CT" ? 4200 : 3900); }).length;
  var full = canFullCnt >= 3 || guns >= 3 || avg >= 4200;
  var eco = !full && guns <= 1 && halfGuns <= 1 && avg < 2350;
  var half = !full && !eco && (avg >= 3100 || guns >= 2 || canFullCnt >= 2 || (halfGuns >= 2 && avg >= 2300));
  var force = !full && !eco && !half;
  var type = full ? "full" : (half ? "half" : (force ? "force" : "eco"));
  var awpProb = 0;
  if(!(roundNum === 1 || roundNum === HALF_ROUNDS + 1)){
    if(awpCarried > 0){
      awpProb = 0.95;
    } else {
      var awpSeenRec = ms.some(function(b){ return roundNum - (ecoKnowRow(team, b.id).hadAwpR || -99) <= 3; }) ||
        (team === "T" && typeof rmemRecent === "function" && rmemRecent(RMEM.awp, 3).some(function(q){ return q.seenT; }));
      if(full && richPlayers >= 1) awpProb = Math.min(0.92, 0.45 + 0.15 * Math.min(2, richPlayers - 1) + (awpSeenRec ? 0.25 : 0));
      else if(half && richPlayers >= 1) awpProb = awpSeenRec ? 0.35 : 0.2;
      else awpProb = 0.05;
    }
  }
  return {avg:avg, type:type, full:full, half:half, force:force, eco:eco, guns:guns, awpProb:awpProb, awpCarried:awpCarried, richPlayers:richPlayers};
}
// (AUD-022) Чистый read-only фасад экономики соперника без чтения скрытых полей врага и без утечки ссылок на внутренний объект
function ecoKnowTeamView(obsTeam){
  var en = obsTeam === "CT" ? "T" : "CT";
  var out = {};
  var K = (typeof ECO_KNOW !== "undefined" && ECO_KNOW && ECO_KNOW[obsTeam]) ? ECO_KNOW[obsTeam] : {};
  var m0 = (typeof ECO_KNOW !== "undefined" && ECO_KNOW && ECO_KNOW._start != null) ? ECO_KNOW._start : START_MONEY;
  bots.forEach(function(b){
    if(b.team !== en) return;
    var r = K[b.id];
    out[b.id] = r
      ? { m: r.m, gun: r.gun || null, carry: r.carry || null, pistol: r.pistol || null, armorEst: !!r.armorEst, hadAwpR: r.hadAwpR != null ? r.hadAwpR : -99 }
      : { m: m0, gun: null, carry: null, pistol: null, armorEst: false, hadAwpR: -99 };
  });
  return out;
}
function ecoKnowQuery(obsTeam){
  var est = enemyEcoGuess(obsTeam);
  return Object.assign({}, est, { obsTeam: obsTeam, rows: ecoKnowTeamView(obsTeam) });
}
// (v559, В76 ч.2, владелец 11.11: «у раунда своя цель — не всегда выиграть; цель меняется по событиям») цель раунда команды — из того, что
// она знает: свой закуп, закуп соперника по увиденному оружию (antiEco, 410: читается по первым контактам — меняется по ходу раунда).
// Источники — ответы двух ИИ, сверенные с демками (PRO_PLAY §4): эко — на следующий закуп (забрать оружие, урон по дорогим, плант +$800);
// у нас закуп, у них эко — выиграть, не отдав винтовок; форс — всё в этот раунд. Не хранится: считается, когда спрашивают
var GOAL_NAME = {hero:"вокруг одной винтовки: размен ему, не отдать её", win:"выиграть раунд", economy:"на следующий закуп: оружие, урон по дорогим, плант", keepGuns:"выиграть, не отдав винтовок", allin:"всё в этот раунд"};
// «хиро»: единственный живой с винтовкой / AWP в команде на эко (null — нет такого или их несколько)
function heroOf(team){ var H = bots.filter(function(o){ return o.alive && o.team === team && o.primary && WEAPONS[o.primary].tier >= 5; }); return H.length === 1 ? H[0] : null; }
function roundGoal(team){
  var me = teamEco[team], rt = me && me.roundType;
  // (v559, В76 ч.4) эко, но у одного живого — винтовка / AWP (сохранил, подобрал, дропнули): играют вокруг него (у про 27 % эко — демки Ancient)
  if(rt === "eco" && heroOf(team)) return "hero";
  if(rt === "eco") return "economy";
  if(antiEco(team)) return "keepGuns";
  if(rt === "force") return "allin";
  return "win";
}
function decideRoundType(team){
  var base = decideRoundType0(team);
  if(base === "pistol") return base;
  var E = enemyEcoGuess(team), te = teamEco[team];
  te.enemyGuess = E; // оценка ДО закупа — по ней CT потом решают "играем против эко"
  var mates = bots.filter(function(b){ return b.team === team; });
  var avg = mates.reduce(function(a, b){ return a + b.money; }, 0) / mates.length;
  var lastOfHalf = lastOfHalfNow();
  te.ecoWhy = "";
  // у них эко, у нас "эко/хаф" — берём SMG: $600 за килл и почти гарантированный раунд
  if(E.eco && (base === "eco" || base === "half") && avg >= 1500){ te.antiEcoSmg = true; te.ecoWhy = "у них эко — берём SMG"; return "force"; }
  // (v560, В94) «у них фулл — эко, копим на полный» и «у них фулл — хаф-бай не берём» убраны: у про против фулла с теми же деньгами форс / хаф — треть раундов (доля — в FORCE_SHARE)
  return base;
}
var DEFAULT_FORCE_SHARE = {CT: 0.46, T: 0.39};
var FORCE_SHARE = (MAP.pro && MAP.pro.forceShare) || DEFAULT_FORCE_SHARE, FORCE_MIN = 2000;   // доля форса / хафа по карте или общий про-фолбэк (демки, В94)
function decideRoundType0(team){
  // (v566) причина решения — для «Разбора команды» (team), игру не меняет
  var BW = function(r, why){ teamEco[team].buyWhy = why; return r; };
  var mates = bots.filter(function(b){ return b.team === team; });
  if(roundNum === 1 || roundNum === HALF_ROUNDS+1) return BW("pistol", "пистолетка");
  // второй раунд после выигранной пистолетки — классический "бонус": не
  // винтовки на последние деньги, а SMG + броня с запасом на следующий раунд
  teamEco[team].bonus = false;
  if((roundNum === 2 || roundNum === HALF_ROUNDS+2) && teamEco[team].wonPistol){ teamEco[team].bonus = true; return BW("half", "выиграли пистолетку — бонус: SMG + броня"); }
  var canFull = mates.filter(function(b){ return b.money >= fullNeedU(b); }).length;
  // проиграли пистолетку — иногда форсят второй раунд (ПП + броня), а не эко
  var teamMoney0 = mates.reduce(function(a,b){ return a+b.money; }, 0);
  if((roundNum === 2 || roundNum === HALF_ROUNDS+2) && !teamEco[team].wonPistol && teamMoney0/mates.length >= 1700 &&
     hashRand(roundNum*97 + matchNum*13 + (team === "CT" ? 1 : 2)) < 0.45) return BW("force", "проиграли пистолетку — форс второго раунда (45 % раз)");
  // с учётом дропа: общая сумма команды покрывает полный закуп всех?
  var teamMoney = mates.reduce(function(a,b){ return a+b.money; }, 0);
  var teamNeed = mates.reduce(function(a,b){ return a+fullNeedU(b); }, 0);
  if(canFull >= 4 || (canFull >= 3 && teamMoney >= teamNeed)) return BW("full", "хватает на полный закуп ("+canFull+" из 5)");
  // сэкономим — хватит ли на полный закуп с гранатами в следующем раунде (даже при поражении)?
  var nextInc = nextLossIncome(team);
  var canFullNext = mates.filter(function(b){ return b.money + nextInc >= fullNeedU(b); }).length;
  var lastOfHalf = lastOfHalfNow();
  var enemy = team === "CT" ? "T" : "CT";
  var matchPoint = score[enemy] === matchWinTarget()-1;
  if(lastOfHalf || matchPoint) return BW("force", lastOfHalf ? "последний раунд половины — копить незачем" : "матч-пойнт соперника — копить незачем");          // копить уже незачем
  // (v251) на винтовки и броню хватает четверым, не хватает только на гранаты —
  // про заходят в фулл, гранаты на остаток (CT после проигранного фулла снова
  // в фулле 55 %, в эко 21 %, tools/ct/ct_cmp.py). Раньше эта проверка стояла после
  // «копим на следующий раунд» и не срабатывала никогда: кому хватает сейчас,
  // тому хватит и после эко.
  var canBare = mates.filter(function(b){ return b.money >= fullNeed(b); }).length;
  if(canBare >= 4) return BW("full", "на винтовки и броню хватает — гранаты на остаток");
  // (Т5-P1, D6/X7) контекстное решение о форс/хаф-бае вместо жребия FORCE_SHARE:
  // форс/хаф оправдан при хорошей подушке лосс-бонуса/денег (avgM >= 2900 или lossLevel >= 3), при отставании по счёту/угрозе матч-пойнта,
  // или когда соперник по нашей оценке не на комфортном фулле
  if(canFullNext >= 4){
    var avgM = teamMoney / mates.length, te = teamEco[team];
    var eRead = typeof enemyEcoGuess === "function" ? enemyEcoGuess(team) : {};
    var behindScore = score[enemy] - score[team] >= 2 || score[enemy] >= matchWinTarget() - 2;
    var cushionOk = avgM >= 2900 || (te && te.lossLevel >= 3);
    var foeWeak = !!(eRead.eco || eRead.force);
    var wantForce = avgM >= FORCE_MIN && (behindScore || foeWeak || (cushionOk && canFull >= 2));
    if(wantForce) return BW(canFull >= 2 ? "half" : "force", "контекстный форс/хаф (деньги $"+Math.round(avgM)+(behindScore ? ", счёт" : foeWeak ? ", соперник без фулла" : ", подушка бонуса")+")");
    return BW("eco", "копим: после эко хватит на полный закуп");
  }
  // даже после эко на полный не хватит — копить бессмысленно, покупаем что можем
  var avg = teamMoney / mates.length;
  return avg >= 2000 ? BW("force", "даже после эко на полный не хватит — берём что можем") : BW("eco", "денег мало ($"+Math.round(avg)+" в среднем)");
}

// (v321, М14) что видно в закупку: дропы своим, старое оружие на земле, боты смотрят по сторонам
var FREEZE_FX = [];
// (v334, М59, владелец) продать можно только то, что сам купил в этом раунде, в закупку и ещё SELL_SEC с после неё — за полную цену
// (как в CS2). Купленное в этом раунде — b._bought {ключ: раунд}
var SELL_SEC = 20;
function canSell(b, key){
  if(!key || !b._bought || b._bought[key] !== roundNum) return false;
  if(roundState === "freeze") return true;
  var sp = b.team === "T" ? T_SPAWN : CT_SPAWN;   // и только в зоне закупа (у своего спавна, 350 ед. карты — проектное число)
  return roundState === "live" && simTime - roundStartTime <= SELL_SEC && sp && DM.hypot(b.x-sp.x, b.y-sp.y) < 350;
}
function sellItem(b, key){
  if(!canSell(b, key)) return false;
  economySetMoney(b, b.money + (WEAPONS[key].price)); delete b._bought[key];
  if(roundState === "freeze") FREEZE_FX.push({kind:"sell", from:b.id, key:key, t:tick});
  logEvent(b.id+" продал "+WEAPONS[key].name+" (+$"+WEAPONS[key].price+")");
  return true;
}
function buyItem(b, key){
  var w = WEAPONS[key];
  if(b.money < w.price) return false;
  economySetMoney(b, b.money - (w.price));
  // купил основное поверх старого: купленное в этом раунде — продаёт, иначе старое падает под ноги (как в CS2)
  if(w.slot === "primary" && b.primary && b.primary !== key && WEAPONS[b.primary] && !sellItem(b, b.primary)){
    groundWeapons.push({key:b.primary, x:b.x + 6, y:b.y + 6, t:tick, from:b.id, ammo:(b._onPistol && b._onPistol.prim === b.primary) ? b._onPistol.ammo : (b.weapon === WEAPONS[b.primary] && b._ammoFor === b.primary ? b.ammo : null)});   // (У-18, v651 / fix v652-x20) выброшенное при покупке — со своим магазином
    FREEZE_FX.push({kind:"throw", from:b.id, key:b.primary, t:tick});
  }
  if(w.slot === "primary") equipmentSetPrimary(b, key); else equipmentSetSecondary(b, key);
  (b._bought || (b._bought = {}))[key] = roundNum;
  return true;
}
// (v357) броня с прочностью: выжил — броня и каска остаются с тем, что осталось. Докупка — всегда $650 до 100 (частичной нет),
// если прочность ниже порога ARMOR_REBUY (оценка аналитики: фулл 90, тесный фулл 60, форс/хаф 40; на эко не докупают).
// Каска $350 — только к целой (sites-spots) броне, иначе сначала докупка (источники расходятся; так в вики CS)
var ARMOR_REBUY = {full:90, tight:60, force:40, half:40, eco:0, pistol:1};
function armorHpOf(b){ if(b.armorHp == null) damageSetArmorHp(b, b.armor ? 100 : 0); return b.armorHp; }
function buyArmor(b, withHelmet, below){
  var hp = armorHpOf(b); if(below == null) below = 1;
  if((hp < below || (withHelmet && !b.helmet && hp < 100)) && b.money >= ARMOR_PRICE){ economySetMoney(b, b.money - (ARMOR_PRICE)); damageSetArmor(b, true); damageSetArmorHp(b, 100); }
  if(withHelmet && b.armor && b.armorHp >= 100 && !b.helmet && b.money >= HELMET_UPGRADE){ economySetMoney(b, b.money - (HELMET_UPGRADE)); damageSetHelmet(b, true); }
}
// каска по таблице (ответ Claude, JSON helmet_decision_table): T на фулле — всегда (M4 в каску с одного выстрела не убивает);
// на форсе/хафе против фулла CT — без каски. CT против фулла T (AK в голову убивает и в каске) — на фулле берут, но каску
// режут раньше гранат и кита, на форсе/хафе — без; против эко/форса T — всегда (пистолеты и ПП без каски убивают в голову)
function helmetWanted(b, type){
  var eg = teamEco[b.team].enemyGuess || {};
  if(type === "eco" || type === "pistol") return false;
  if(teamEco[b.team].antiEcoSmg) return true;
  if(type === "force" || type === "half") return !eg.full;
  return true;
}
// (v357) фулл-бай: набор роли целиком (оружие, броня, каска, кит, гранаты); денег не хватает — режем по порядку из JSON
// cut_priority (сначала то, без чего раунд играется легче всего): T — HE, вторая флешка (у энтри — после молотова), молотов,
// AK → Galil, каска, первая флешка, смок; кевлар не режется. CT — HE, вторая флешка, каска (против фулла T), кит третьему и
// дальше, зажигалка (не у опорника), M4 → FAMAS, первая флешка, смок, первые 2 кита, каска (против эко), зажигалка опорника
function buyFullKit(b, idx){
  var T = b.team === "T", eg = teamEco[b.team].enemyGuess || {}, mates = bots.filter(function(m){ return m.team === b.team; });
  var hp = armorHpOf(b), cur = b.primary ? WEAPONS[b.primary] : null;
  // (В142, v578) AWP здесь не покупается — только teamAwp (одно место: снайпер команды, доля по закупу из демок)
  var rifle = rifleFor(b.team, b), cheap = WEAPONS[T ? "GALIL" : "FAMAS"];
  var P = {weapon: cur && cur.tier >= 6 ? null : rifle, refill: hp < ARMOR_REBUY.tight, top: hp >= ARMOR_REBUY.tight && hp < ARMOR_REBUY.full,
           helmet: !b.helmet, kit: false, nades: []};
  var kitN = mates.filter(function(m){ return m !== b && m.kit; }).length;
  // (v469, п.17 владельца 29.10: «покупают не все дефузы — 2, 1, 3») ответ про-аналитика 29.10: в фулле 2–3 кита — опорник A, опорник B,
  // третий — ротатор или мидер (без AWP); кит — на сдачу, после оружия, брони и гранат (срезается первым); у остальных — нет
  P.kit = !T && !b.kit && b.primary !== "AWP" && (b.tRole === "anchorA" || b.tRole === "anchorB" || ((b.tRole === "rotator" || b.tRole === "mid") && !mates.some(function(m){ return m !== b && (m.tRole === "rotator" || m.tRole === "mid") && m.kit; })));
  var have = {smoke:b.nades.smoke, flash:b.nades.flash, molly:fireNadeCount(b.nades), he:b.nades.he}, fN = 0;
  // (v428) гранаты фулла — из плана команды (plan: гранаты своей зоны на нужный момент), а не набор роли (NADE_WISH_PRO)
  var NPL = teamNadePlan(b.team, "full")[b.id] || [];
  NPL.forEach(function(t0){
    var slot = isFireNade(t0) ? "molly" : t0, t = isFireNade(t0) ? fireNadeForTeam(b.team) : t0;
    var tag = t0 === "flash" ? (++fN === 1 ? "flash1" : "flash2") : slot;
    if(have[slot] > 0){ have[slot]--; return; }
    P.nades.push({t:t, tag:tag});
  });
  var cost = function(){ var c = (P.weapon ? P.weapon.price : 0) + (P.refill || P.top ? ARMOR_PRICE : 0);
    if(P.helmet) c += HELMET_UPGRADE + (!(P.refill || P.top) && hp < 100 ? ARMOR_PRICE : 0);
    if(P.kit) c += 400; P.nades.forEach(function(n){ c += nadePrice(n.t, b.team); }); return c; };
  var dropN = function(tag){ for(var i = P.nades.length-1; i >= 0; i--) if(P.nades[i].tag === tag){ P.nades.splice(i, 1); return true; } return false; };
  var anchor = b.tRole === "anchorA" || b.tRole === "anchorB";
  var cuts = T ? ["top","he", b.tRole === "entry" ? "molly" : "flash2", b.tRole === "entry" ? "flash2" : "molly","awp","rifle","helmet","flash1","smoke"]
               : ["top","kit","he","flash2", eg.full ? "helmet" : null, anchor ? null : "molly","awp","rifle","flash1","smoke","helmet","molly"];
  for(var ci = 0; ci < cuts.length && cost() > b.money; ci++){
    var c = cuts[ci]; if(!c) continue;
    if(c === "top") P.top = false;
    else if(c === "helmet") P.helmet = false;
    else if(c === "kit") P.kit = false;
    else if(c === "awp"){ if(P.weapon === WEAPONS.AWP) equipmentSetWeapon(P, cur && cur.tier >= 6 ? null : rifle); }
    else if(c === "rifle"){ if(P.weapon === rifle && !(cur && cur.tier >= 5)) equipmentSetWeapon(P, cheap); }
    else dropN(c);
  }
  // покупка: оружие, броня, каска, кит, гранаты — что по деньгам (если и после всех срезов не хватает — по порядку)
  if(P.weapon && b.money >= P.weapon.price) buyItem(b, P.weapon.key);
  if(!b.primary || WEAPONS[b.primary].tier < 5){ var bp = bestPrimary(b, 99999, ARMOR_PRICE); if(bp) buyItem(b, bp.key); }
  buyArmor(b, P.helmet, P.refill || P.top ? 101 : 1);
  if(P.kit && b.money >= 400){ economySetMoney(b, b.money - (400)); equipmentSetKit(b, true); }
  P.nades.forEach(function(n){ var pr = nadePrice(n.t, b.team), tot = nadeTotalCount(b.nades);
    var can = isFireNade(n.t) ? fireNadeCount(b.nades) < 1 : (n.t === "flash" ? b.nades.flash < 2 : b.nades[n.t] < 1);
    if(tot < 4 && b.money >= pr && can){ economySetMoney(b, b.money - (pr)); nadeChangeStock(b.nades, n.t, 1); npBought(b, n.t); } });
  // срезанное, на что после замены оружия (AK → Galil) хватает остатка, — докупает по тому же плану
  NPL.forEach(function(t){ var nt = isFireNade(t) ? fireNadeForTeam(b.team) : t, pr = nadePrice(nt, b.team), tot = nadeTotalCount(b.nades);
    var need = NPL.filter(function(x){ return isFireNade(t) ? isFireNade(x) : x === t; }).length;
    var curN = isFireNade(t) ? fireNadeCount(b.nades) : b.nades[nt];
    if(tot < 4 && b.money >= pr && curN < need){ economySetMoney(b, b.money - (pr)); nadeChangeStock(b.nades, nt, 1); npBought(b, nt); } });
  // (v438, док владельца 27.10: «куча денег, а гранаты до конца не закупают»; замер: 1,7–2,1 гранаты на игрока) план — это сколько про
  // БРОСАЮТ за раунд (MAP.pro.nadesBy); покупают больше: полный закуп «с гранатами» — ≈ $5000 T / $6000 CT (ProSettings, гайд по экономике
  // CS2; docs/PRO_PLAY.md) — после оружия, брони и кита это ≈ 4 гранаты. Остаток денег сверх того, что нужно на фулл в следующем раунде
  // при поражении, — до 4 гранат по набору роли (NADE_WISH_PRO), без плана (момент «сейчас», своя зона: npBought)
  var curW = b.primary ? WEAPONS[b.primary] : null;
  var keepF = (curW && curW.tier >= 5 && armorHpOf(b) >= ARMOR_REBUY.tight) ? 0 : Math.max(0, fullNeed(b) - nextLossIncome(b.team));
  var wishF = NADE_WISH_PRO[b.tRole] || NADE_WISH[b.tRole] || [];
  wishF.forEach(function(t){ var nt = isFireNade(t) ? fireNadeForTeam(b.team) : t, pr = nadePrice(nt, b.team), tot = nadeTotalCount(b.nades);
    var can = isFireNade(nt) ? fireNadeCount(b.nades) < 1 : (nt === "flash" ? b.nades.flash < 2 : b.nades[nt] < 1);
    if(tot < 4 && b.money - pr >= keepF && can){ economySetMoney(b, b.money - (pr)); nadeChangeStock(b.nades, nt, 1); npBought(b, nt); } });
  b._fullKit = roundNum;
}
// лучшая основная, которую можно купить, оставив `keep` денег; не ниже того, что уже есть
function bestPrimary(b, maxPrice, keep){
  var cur = b.primary ? WEAPONS[b.primary].tier : -1;
  var best = null;
  for(var k in WEAPONS){
    var w = WEAPONS[k];
    if(w.slot !== "primary" || !sideOk(w, b.team) || k === "AWP" || w.special) continue;
    if(w.price > maxPrice || b.money - w.price < keep) continue;
    if(w.tier <= cur) continue;
    if(!best || w.tier > best.tier) best = w;
  }
  return best;
}

// (v428) план гранат команды (teamNadePlan) — в plan.js: какие гранаты, у кого, на какой момент и для какой зоны
function buyForPlayer(b, type, idx){
  var before = b.money;
  if(type === "pistol"){
    // (v271) у про: CT — USP 75%, Dual Berettas 24%; T — Glock 92%, P250 7%, Tec-9 почти никогда
    // (tools/pro/buy_pro.py). Кто не взял пистолет — кевлар; остальное — гранаты
    var hP = hashRand(pHash(b.id)*19 + matchNum*5 + roundNum);
    if(b.team === "CT" && hP < 0.24) buyItem(b, "ELITE");
    else if(b.team === "T" && hP < 0.07) buyItem(b, "P250");
    // (v293, Э-пункт, владелец 14.10: «на пистолетке не покупают гранаты») кому команда отдала гранату — берёт её вместо кевлара
    var PN = teamNadePlan(b.team, "pistol")[b.id];
    if(PN && PN.length){ if(!b.nades) nadeSetNades(b, emptyNades()); PN.forEach(function(t){ var nt = isFireNade(t) ? fireNadeForTeam(b.team) : t, pr = nadePrice(nt, b.team), tot = nadeTotalCount(b.nades); var slotOk = nt === "flash" ? b.nades.flash < 2 : isFireNade(nt) ? fireNadeCount(b.nades) < 1 : b.nades[nt] < 1; if(tot < 4 && slotOk && b.money >= pr){ economySetMoney(b, b.money - (pr)); nadeChangeStock(b.nades, nt, 1); npBought(b, nt); } }); }
    else if(!b.secondary || b.secondary === (b.team === "CT" ? "USP" : "GLOCK")) buyArmor(b, false, ARMOR_REBUY.pistol);
    // Докупаем утилити на остаток денег после кевлара/плана пистолетки, чтобы не оставлять $500–$600 неиспользованными
    if(b.money >= 200){
      if(!b.nades) nadeSetNades(b, emptyNades());
      var pCap = 4;
      var pOrder = b.team === "T" ? ["smoke", "flash", "he", "flash", "molly"] : ["he", "flash", "smoke", "flash"];
      for(var pi = 0; pi < pOrder.length && b.money >= 200 && nadeTotalCount(b.nades) < pCap; pi++){
        var pRaw = pOrder[pi], pNt = isFireNade(pRaw) ? fireNadeForTeam(b.team) : pRaw, pPr = nadePrice(pNt, b.team);
        var pSlot = pNt === "flash" ? b.nades.flash < 2 : isFireNade(pNt) ? fireNadeCount(b.nades) < 1 : b.nades[pNt] < 1;
        if(!pSlot || b.money < pPr) continue;
        if(isFireNade(pNt) && nadeTotalCount(b.nades) >= 2 && b.money < pPr + 200) continue;
        economySetMoney(b, b.money - pPr); nadeChangeStock(b.nades, pNt, 1); npBought(b, pNt);
      }
    }
  } else if(type === "full"){
    if(!b.nades) nadeSetNades(b, emptyNades());
    buyFullKit(b, idx);
  } else if(type === "force" && teamEco[b.team].antiEcoSmg){
    // против эко: броня + SMG ($600 за килл), винтовку — только если и так богат
    buyArmor(b, false, ARMOR_REBUY.force);
    var sm = smgFor(b.team, b), cA = b.primary ? WEAPONS[b.primary].tier : -1;
    if(cA < 4){ if(b.money >= rifleFor(b.team, b).price + 1500) buyItem(b, rifleFor(b.team, b).key); else if(b.money >= sm.price) buyItem(b, sm.key); }
    buyArmor(b, true, ARMOR_REBUY.force);
  } else if(type === "force"){
    // форс: кевлар + что тянет — винтовка, если хватает; нет — ПП (MAC-10 / MP9:
    // дёшево, $600 за килл, сильны вблизи); совсем мало — дигл
    buyArmor(b, false, ARMOR_REBUY.force);
    var cur0 = b.primary ? WEAPONS[b.primary].tier : -1, rf = rifleFor(b.team, b), smg = smgFor(b.team, b);
    // (7) снайпер на форсе — скаут (дёшево, ваншот в голову, точен на ходу)
    var sniperRole = typeof isSniper === "function" ? isSniper(b) : (b.tRole === "awp" || (b.team === "CT" && b.tRole === "mid"));
    if(cur0 < 5 && sniperRole && b.money < rf.price + 300 && b.money >= WEAPONS.SSG.price + ARMOR_PRICE) buyItem(b, "SSG");
    if(cur0 < 4 && !(b.primary === "SSG")){
      // (v271) дешёвая винтовка вместо ПП — доли у про на форсе (tools/pro/buy_pro.py): T Galil 22% против ПП 20%,
      // CT FAMAS 5% против ПП 35% (было 0.35 для обеих сторон)
      var wantRifle = b.money >= rf.price + 300 || (b.money >= WEAPONS[b.team === "CT" ? "FAMAS" : "GALIL"].price + 200 && hashRand(roundNum*53 + idx*7 + matchNum) < (b.team === "CT" ? 0.13 : 0.52));
      if(b.money >= rf.price + 300) buyItem(b, rf.key);
      else if(wantRifle) buyItem(b, b.team === "CT" ? "FAMAS" : "GALIL");
      else if(b.money >= smg.price) buyItem(b, smg.key);
    }
    if(!b.primary && (!b.secondary || WEAPONS[b.secondary].tier < 2)){ var fp = proPistol(b, "force", 1); if(fp && b.money >= WEAPONS[fp].price) buyItem(b, fp); }
    buyArmor(b, helmetWanted(b, "force"), ARMOR_REBUY.force);
    // (v469, п.17) на форсе — один кит на команду: тот, у кого больше всех денег (ответ про-аналитика 29.10); раньше — каждый второй
    if(b.team === "CT" && !b.kit && b.money >= 400 && !bots.some(function(o){ return o.team === "CT" && o !== b && o.kit; }) &&
       !bots.some(function(o){ return o.team === "CT" && o !== b && o.money > b.money; })){ economySetMoney(b, b.money - (400)); equipmentSetKit(b, true); }
  } else if(type === "half"){
    // хаф-бай: броня + SMG/дешёвая винтовка, но оставляем деньги на следующий раунд
    var keep = teamEco[b.team].bonus ? 0 : Math.max(0, fullNeed(b) - nextLossIncome(b.team));
    if(b.money - ARMOR_PRICE >= keep) buyArmor(b, false, ARMOR_REBUY.half);
    // хаф-бай — чаще ПП (как в CS: MP9/MAC-10 + броня), иногда дешёвая винтовка
    var smgH = smgFor(b.team, b);
    var hp = (hashRand(roundNum*41 + idx*13 + matchNum*7) < 0.4 && b.money - smgH.price >= keep && (!b.primary || WEAPONS[b.primary].tier < 4)) ? smgH : bestPrimary(b, 2100, keep);
    if(hp) buyItem(b, hp.key);
  } else if(type === "eco"){
    // эко: копим; максимум дешёвый пистолет, если он не ломает следующий закуп
    var keepE = fullNeed(b) - nextLossIncome(b.team);
    var ep = WEAPONS[b.secondary].tier < 1 ? proPistol(b, "eco", 2) : null;   // (v271) что берут про на эко
    if(ep && b.money - WEAPONS[ep].price >= keepE) buyItem(b, ep);
    else if(ep && ep !== "P250" && b.money - 300 >= keepE) buyItem(b, "P250");
  }
  if(!b.nades) nadeSetNades(b, emptyNades());
  buyNades(b, type);
  equipmentSetWeapon(b, WEAPONS[b.primary || b.secondary]);
  return before - b.money;
}

// дроп (план §4, "решение по команде, не по одному"): в фулл-бай богатый
// тиммейт покупает винтовку тому, кому на неё не хватает
// (v469, п.20 владельца 29.10, р9 м1: TN1R подобрал AWP, а снайпер sh1ro остался с AK — «должны поменяться») AWP у не-снайпера, а снайпер
// команды без неё — на закупке меняются: снайпер отдаёт свою винтовку, получает AWP (как дроп в CS; ответ про-аналитика 29.10: AWP —
// снайперу). Снайпер — роль awp у T, мидер у CT (как awpAllowed, 450)
function freezeDropApply(d){
  if(!d || d.done) return;
  d.done = true;
  if(d.fx) d.fx.delivered = true;
  var toB = bots.filter(function(o){ return o.id === d.toId; })[0];
  if(!toB) return;
  equipmentSetPrimary(toB, d.key);
  if(toB.alive) equipmentSetWeapon(toB, WEAPONS[d.key]);
  soundEv("sndPickup", toB, "w");
}
function freezeDropTick(){
  if(typeof teamTac === "undefined") return;
  ["CT", "T"].forEach(function(team){
    var tt = teamTac[team], q = tt && tt._freezeDrops;
    if(!q || !q.length) return;
    q.forEach(function(d){ if(!d.done && tick >= d.deliverT) freezeDropApply(d); });
    tt._freezeDrops = q.filter(function(d){ return !d.done; });
  });
}
function freezeDropFinalizeAll(){
  if(typeof teamTac === "undefined") return;
  ["CT", "T"].forEach(function(team){
    var tt = teamTac[team], q = tt && tt._freezeDrops;
    if(!q || !q.length) return;
    q.forEach(freezeDropApply);
    tt._freezeDrops = [];
  });
}
function freezeQueueDrop(team, fromB, toB, wKey, reqMsg, ansMsg){
  if(reqMsg && typeof voiceLog === "function") voiceLog(team, "dropreq:"+toB.id+":"+roundNum, toB.id, reqMsg);
  if(ansMsg && typeof voiceLog === "function") voiceLog(team, "dropans:"+fromB.id+":"+toB.id+":"+roundNum, fromB.id, ansMsg);
  if(roundState !== "freeze"){
    equipmentSetPrimary(toB, wKey);
    FREEZE_FX.push({kind:"drop", from:fromB.id, to:toB.id, key:wKey, t:tick, dur:1, fx:fromB.x, fy:fromB.y, tx:toB.x, ty:toB.y, delivered:true});
    return;
  }
  var dur = Math.round(0.85 * TICK_HZ);
  var fxObj = {kind:"drop", from:fromB.id, to:toB.id, key:wKey, t:tick, dur:dur, fx:fromB.x, fy:fromB.y, tx:toB.x, ty:toB.y, delivered:false};
  FREEZE_FX.push(fxObj);
  var tt = typeof teamTac !== "undefined" ? teamTac[team] : null;
  if(tt){
    var q = tt._freezeDrops || (tt._freezeDrops = []);
    q.push({team:team, fromId:fromB.id, toId:toB.id, key:wKey, startT:tick, deliverT:tick + dur, fx:fxObj, done:false});
  } else freezeDropApply({toId:toB.id, key:wKey, fx:fxObj});
}
function awpSwap(team){
  var mates = bots.filter(function(b){ return b.team === team; });
  var isSn = function(b){ return typeof isSniper === "function" ? isSniper(b) : (b.tRole === "awp" || (team === "CT" && b.tRole === "mid")); };
  var sn = mates.filter(function(b){ return isSn(b) && b.primary !== "AWP"; })[0];
  var hold = mates.filter(function(b){ return b !== sn && b.primary === "AWP" && !isSn(b); })[0];
  if(!sn || !hold) return;
  var give = sn.primary || null;
  if(roundState !== "freeze") equipmentSetPrimary(hold, give);
  else equipmentSetPrimary(hold, null);
  equipmentSetPrimary(sn, null);
  freezeQueueDrop(team, hold, sn, "AWP", "мне бы AWP, у тебя в руках", "меняемся — бросаю AWP");
  if(give) freezeQueueDrop(team, sn, hold, give, null, null);
  logEvent(hold.id+" отдал AWP "+sn.id+(give ? ", взял "+WEAPONS[give].name : ""));
}
function teamDrops(team, type){
  type = type || "full";
  var mates = bots.filter(function(b){ return b.team === team; });
  if(type === "full"){
    mates.forEach(function(poor){
      var rifle = rifleFor(team, poor);
      var cur = poor.primary ? WEAPONS[poor.primary].tier : -1;
      // (v442, док владельца 27.10, р7: у TN1R 3500 — «на AK хватает», купил броню и Galil, у magixx осталось 9650) хватает ли — на винтовку
      // с бронёй (fullNeed), а не на одну винтовку
      if(cur >= 6 || poor.money >= fullNeed(poor)) return;
      var rich = mates.filter(function(m){ return m !== poor && m.money - rifle.price >= fullNeed(m); })
                      .sort(function(a,b){ return b.money - a.money; })[0];
      if(!rich) return;
      economySetMoney(rich, rich.money - (rifle.price));
      logEvent(rich.id+" дропнул "+rifle.name+" → "+poor.id);
      freezeQueueDrop(team, rich, poor, rifle.key, "денег нет — скиньте " + rifle.name, "скидываю " + rifle.name);
    });
    return;
  }
  if(type === "force" || type === "half"){
    var nextInc = nextLossIncome(team), bonus = !!(teamEco[team] && teamEco[team].bonus);
    mates.forEach(function(poor){
      var cur = poor.primary ? WEAPONS[poor.primary].tier : -1;
      var smg = smgFor(team, poor);
      if(cur >= 4 || poor.money >= smg.price + ARMOR_PRICE) return;
      var cheapW = WEAPONS[team === "CT" ? "FAMAS" : "GALIL"];
      var reserveFor = function(m){
        var baseKeep = (type === "half" && !bonus) ? Math.max(0, fullNeed(m) - nextInc) : 0;
        var hasGun = m.primary && WEAPONS[m.primary] && WEAPONS[m.primary].tier >= 4;
        var selfGun = hasGun ? 0 : smgFor(team, m).price;
        var selfArm = armorHpOf(m) >= ARMOR_REBUY[type] ? 0 : ARMOR_PRICE;
        return baseKeep + selfGun + selfArm + 400;
      };
      var richCheap = mates.filter(function(m){ return m !== poor && m.money - cheapW.price >= reserveFor(m) + 1200; })
                           .sort(function(a,b){ return b.money - a.money; })[0];
      var dropW = richCheap ? cheapW : smg;
      var rich = richCheap || mates.filter(function(m){ return m !== poor && m.money - dropW.price >= reserveFor(m); })
                                   .sort(function(a,b){ return b.money - a.money; })[0];
      if(!rich) return;
      economySetMoney(rich, rich.money - dropW.price);
      logEvent(rich.id+" дропнул "+dropW.name+" → "+poor.id+" ("+type+")");
      freezeQueueDrop(team, rich, poor, dropW.key, "скиньте пушку на раунд", "бросаю " + dropW.name);
    });
  }
}

// AWP: у каждой команды свой снайпер (у T — роль AWP, у CT — мидер). Раньше
// AWP брал только второй по списку и только имея $5750 (AWP + полная броня) —
// у T такие деньги почти не набирались, и T не брали AWP никогда. Теперь:
// снайпер покупает сам, если хватает на AWP + кевлар; не хватает — богатый
// тиммейт покупает и скидывает ему (как в CS)
// (В142, v578) брать ли AWP в этом раунде — доля про по стороне и закупу (MAP.pro.awpBy, tools/map/awp_bake.py: Mirage — T фулл 49 %, форс 15 %;
// CT фулл 75 %, форс 20 %); раньше снайпер брал AWP всегда, когда хватало денег, только на фулле: у ботов T 62 % раундов с AWP (про 39 %), CT 46 % (про 63 %)
function teamAwp(team, type){
  var AB = MAP.pro && MAP.pro.awpBy && MAP.pro.awpBy[team];
  if(AB){ if(!(hashRand(matchNum*1931 + roundNum*71 + (team === "CT" ? 13 : 29)) < (AB[type] || 0))) return; }
  else if(type !== "full") return;   // данных карты нет — как было: только на фулле
  var mates = bots.filter(function(b){ return b.team === team; });
  var awper = mates.filter(isSniper)[0] || (team === "T" ? mates.filter(function(b){ return b.tRole === "awp"; })[0] : mates[1]);   // (v519) снайпер команды
  if(!awper || awper.primary === "AWP") return;
  if(mates.some(function(m){ return m.primary === "AWP"; })) return;   // (v271) AWP у команды уже есть (подобрал) — вторую не берут: у про две AWP в 1% закупов
  var P = WEAPONS.AWP.price;
  if(awper.money >= P + ARMOR_PRICE){ economySetMoney(awper, awper.money - (P)); equipmentSetPrimary(awper, "AWP"); return; }
  var rich = mates.filter(function(m){ return m !== awper && m.money - P >= fullNeed(m); })
                  .sort(function(a,b){ return b.money - a.money; })[0];
  if(rich){ economySetMoney(rich, rich.money - (P)); logEvent(rich.id+" скинул AWP → "+awper.id); freezeQueueDrop(team, rich, awper, "AWP", "дропните AWP, не хватает", "дропаю AWP"); }
}
var BUY_SHOW_FIRST = [1.05, 2, 4.27, 8.5, 12.92], BUY_SHOW_GAP = 0.35;   // (v323, М28) числа закупа по очереди — описание у buyShowStart

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function economySetMoney(bot, value){ if(typeof value !== "number" || !isFinite(value)) return bot.money; var cap = typeof MAX_MONEY === "number" ? MAX_MONEY : 16000; value = Math.max(0, Math.min(cap, Math.round(value))); return bot.money = value; }
