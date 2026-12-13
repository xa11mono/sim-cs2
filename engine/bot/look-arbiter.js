// [хозяева: jumpLook, lookApply, lookArbiter, lookArbiterR, lookClearLand, lookCommit, lookFilter, lookReasonSet, threatEntrances] (v273) разбор взгляда: какой бот выбран для показа (галочка «разбор взгляда» + клик по игроку). Только для записи —
// игру не меняет: при включённой галочке каждый бот пишет кандидаты взгляда с множителями, зоны с опасностью и этапы
// выбора (всем — чтобы на паузе можно было переключаться между игроками)
var LOOKDBG = {on: false};
function lookDbgId(){ return LOOKDBG.on && typeof plSelected !== "undefined" ? plSelected : null; }
// ======================= АРБИТР ВЗГЛЯДА (v381, М126 шаг 4) =======================
// Одно место выбора, куда смотрит бот (кроме «вижу врага» — это выше, в resolveEngagements). Механики только предлагают
// кандидатов {уровень, вид, точка, вес}; арбитр берёт верхний уровень таблицы LOOK_LEVEL, внутри уровня — больший вес (свежее,
// ближе, важнее). Кандидаты — только из того, что бот знает: свои уши, радар (что видят свои), войс, киллфид. Роль и ситуация в
// таблицу не входят — они только порождают кандидатов (роумер — точку проверки, пост — свой угол). После выбора — один общий
// шаг lookFilter (не в своего, не в стену, плавность). Порядок — ПРОЕКТНЫЙ (docs/ARCHITECTURE.md, «Арбитр взгляда»).
var LOOK_LEVEL = {
  enemy:  12,  // враг виден (resolveEngagements)
  fight:  11,  // бой: свой закреплённый контакт ≤ 1 с, спам в смок, тиммейт попросил держать второй угол
  sound:  10,  // свои уши ≤ 1 с (шаги, выстрел, граната рядом), убили тиммейта рядом ≤ 3 с (киллфид + радар)
  team:    9,  // команда знает сейчас (видят / слышат / сказали ≤ 1 с)
  lineup: 9.5, // прицеливание на установленной точке лайнапа (ниже прямого звука/боя — REG-009, выше инфы команды)
  jump:    6.5, // прыжок через щель/ящик ниже angle, не перебивает рабочий угол и не обходит lookWallClose
  angle:   7,  // мой угол: поручен задачей (роум-чек, фейк-дефуз, проверяемый проход) или выдан делёжом команды (lookPlan);
               // последняя позиция врага (1–8 с) и контакт старше 1 с — веса внутри дележа, чтобы чередовались с открытыми углами
  corner:  6,  // угол по пути, за которым может быть враг (prePeekTick)
  post:    4   // угол поста по сетапу (делёж ничего не выдал)
};
var LOOK_FRESH = 64;   // 1 с (TICK_HZ): «свежее» для уровней fight / sound / team — проектное число (задача шага 4: «свежий, ≤ 1 с»)
function lookContactFresh(b){
  // (отметка владельца 18.11, м5 р2 т6382, CT1: «он должен сосредоточиться на контакте, который перед ним») бот выходит на свой контакт
  // (задача контакта, lock — точка выхода выбрана, 350) — взгляд держит его, пока задача идёт, а не только 1 с: шаги за стеной не перебивают
  var K = b._contact; if(!K || tick >= K.until) return false;
  if(K.lock && b.post && K.tag && b.post.tag === K.tag) return true;
  return tick - Math.max(b._contactT || -1e9, b._lastSawT || -1e9) <= LOOK_FRESH;
}
// точка взгляда на знание «враг там» (звук, контакт, инфа): не сквозь стену, а туда, где он выйдет на линию
// (v520, отметка владельца 09.11 м200 р2 «лагает»: путь «враг → я» для взгляда строился каждый тик у каждого бота на каждое знание — 4949
// путей за 23 с, 2,3 с) путь от места знания до бота — один на участок навмеша, где бот стоит, и обстановку огня; живёт LKP_PATH_TTL тиков
// (проектное число): бот на бегу пересекает участок за доли секунды — путь «откуда враг зайдёт» за это время не меняется
var LKP_PATH = {k: null, m: {}}, LKP_PATH_TTL = 32;
function lookKnowPath(b, q){
  var a = navOwnArea(b, b.x, b.y), fs = fires.map(function(f){ return f.born; }).join(","), kk = matchNum+":"+roundNum;
  if(LKP_PATH.k !== kk || LKP_PATH.n > 20000){ LKP_PATH.n = 0; LKP_PATH.k = kk; LKP_PATH.m = {}; }
  // (отметка владельца 18.11, м5 р2 т6382: шаги в Underpath под B Short) путь — с настоящими высотами: было 0 — путь от звука снизу начинался
  // на верхнем полу, «рядом» по прямой
  var key = Math.round(q.x)+","+Math.round(q.y)+","+(q.z != null ? Math.round(q.z/40) : "")+"|"+(a ? a.id : Math.round(b.x/16)+","+Math.round(b.y/16))+"|"+fs, e = LKP_PATH.m[key];
  if(!e || tick - e.t >= LKP_PATH_TTL || tick < e.t){ LKP_PATH.n = (LKP_PATH.n||0) + 1; e = LKP_PATH.m[key] = {t: tick, p: buildWaypointPath(q.x, q.y, q.z != null ? q.z : null, b.x, b.y, b.z) || []}; }
  return e.p;
}
var MOVE_SEEN = 6, MOVE_MIN = 8, MOVE_FAR = 320;   // проектные числа: с; ед. карты — сдвиг между «видели», дальше линии не продлеваем
function lookMovePt(b, q){
  var S = (teamIntel[b.team] && teamIntel[b.team].sig) || [], last = null, prev = null;
  for(var i = S.length-1; i >= 0 && tick - S[i].tick <= MOVE_SEEN*TICK_HZ; i--){ var s = S[i]; if(s.type !== "spotted" || s.id !== q.id) continue;
    if(!last) last = s; else if(DM.hypot(s.x-last.x, s.y-last.y) >= MOVE_MIN){ prev = s; break; } }
  if(!last || !prev) return null;
  var dx = last.x-prev.x, dy = last.y-prev.y, L = DM.hypot(dx, dy); dx /= L; dy /= L;
  var z0 = last.z != null ? last.z : null;
  for(var d = 40; d <= MOVE_FAR; d += 20){ var x = last.x + dx*d, y = last.y + dy*d, a = navAt(x, y, z0); if(!a || (z0 != null && Math.abs(a.z - z0) > JUMP_UP)) break;
    var fz = navFloorZ(a, x, y); if(hasLOS(b.x, b.y, x, y, b.z, fz)) return {x: x, y: y}; }
  return null;
}
function lookKnowPt(b, q, zb, mates, moving){
  var maxD = (q.directHit || q.commit) ? 1600 : 700;
  var d = DM.hypot(q.x-b.x, q.y-b.y); if(d > maxD || d < 20) return null;
  // (v279, владелец 14.10: якорь B развернулся спиной к Ramp на бой на миде в 650 px) держит пост — дальняя инфа вне его угла не
  // отвлекает (holdRelevant: > 550 px и вне ±66° от угла поста)
  if(!q.commit && !q.directHit && !holdRelevant(b, q)) return null;
  var za = DM.atan2(q.y-b.y, q.x-b.x);
  // (Г2, 04.11, ответ владельца 2: «отходит от известного врага — контролирует направление его повторного появления, не смотрит в одну
  // точку, уходя в другую сторону») правило «на бегу за спину — только самый свежий (≤ 0,3 с) и близкий (≤ 250)» убрано: известный враг
  // за спиной — такой же кандидат; что важнее — решают вес и арбитр (свежесть, дистанция)
  // (v280) туда, где враг от шума появится (первая видимая точка его пути ко мне); (v287) видна с места бота — не пересчитывать
  // (Г2, 04.11, разбор отметок п.18: T4 стрелял сверху из B Apartments через окно, линия видна в обе стороны — CT1 смотрел «где он появится
  // по пути» в Kitchen, себе за спину) место знания видно отсюда (3D, с его высотой) — смотреть на само место; не видно — как раньше
  var qFloor = q.z != null ? visFloorAt(q.x, q.y, q.z) : null;
  var srcVis = !q.occl && (q.z == null || (typeof navSameFloorZ === "function" ? navSameFloorZ(qFloor, q.z, 48) : true)) && hasLOS(b.x, b.y, q.x, q.y, b.z, q.z);
  var apf = srcVis ? null : appearFrom(b, q);
  if(apf){
    var apfZ = visFloorAt(apf.x, apf.y, apf.z);
    var apfRaw = {x: apf.x, y: apf.y, z: apfZ != null ? apfZ : apf.z};
    var apfCtrl = typeof lookControlPoint === "function" ? lookControlPoint(b, apfRaw) : null;
    if(apfCtrl) apf = {x: apfCtrl.x, y: apfCtrl.y, z: apfCtrl.z, aimHeight: apfCtrl.aimHeight, _vis3d: true, vis: true};
    else if(hasLOS(b.x, b.y, apfRaw.x, apfRaw.y, b.z, apfRaw.z)) apf = {x: apfRaw.x, y: apfRaw.y, z: apfRaw.z, vis: true};
    else apf = null;
  }
  // (отметка владельца 18.11, м5 р2 т6916, CT1 на Catwalk: «смотреть, куда придёт враг», нарисовал — вниз-влево, куда T0 уходил под Catwalk)
  // свой контакт пропал из вида — сначала туда, где он покажется, если идёт дальше, куда шёл (два последних «видели» команды ≤ MOVE_SEEN с:
  // направление; первая видимая отсюда точка этой линии на его этаже). Его путь ко мне (appearFrom) — если такой точки нет
  var mvp = (!srcVis && q.commit && q.id) ? lookMovePt(b, q) : null;
  var pt = srcVis ? {x: q.x, y: q.y, z: qFloor != null ? qFloor : q.z, aimHeight: q.aimHeight} : (mvp || apf || cornerLook(b, q) || openToward(b, za, LOOK.sndOpen));
  if(q.rotateThreat && !srcVis && apf && _angOff(DM.atan2(apf.y - b.y, apf.x - b.x), za) > 1.7){
    var corR = cornerLook(b, q), opR = openToward(b, za, LOOK.sndOpen);
    if(corR && _angOff(DM.atan2(corR.y - b.y, corR.x - b.x), za) <= 1.7) pt = corR;
    else if(opR && _angOff(DM.atan2(opR.y - b.y, opR.x - b.x), za) <= 1.7) pt = opR;
    else if(d <= 700) pt = {x: q.x, y: q.y, z: qFloor != null ? qFloor : q.z};
  }
  // (v568, отметка владельца м3 р1 47 с, CT1: «смотрит вообще не туда, откуда стреляли») в перестрелке (_fc) враг выйдет на линию, через
  // которую стреляли, а не из прохода по пути пешком: точка по пути дальше CORNER_FIGHT_OFF от направления на него — смотреть по этой линии
  if(b._fc && pt && pt !== mvp && !srcVis && _angOff(DM.atan2(pt.y-b.y, pt.x-b.x), za) > CORNER_FIGHT_OFF){ var dl0 = Math.min(220, d); pt = {x: b.x + DM.cos(za)*dl0, y: b.y + DM.sin(za)*dl0};
    // (владелец 18.11: «всегда в сторону врага; стоит в упор к стенке — не в стенку, а чуть за край стенки, чтобы враг выходил под прицел»)
    if(lookWallClose(b, pt)){ var ce0 = cornerLook(b, q); if(ce0) pt = ce0; } }
  if(pt && !q.commit && lookPtFloorAim(b,pt)?.aimHeight === VIS_BODY.stand[0]){
    // У предполагаемого выхода видна только нижняя часть. Проверяем
    // соседний угол подхода на уровне головы, пока противник не виден.
    var edge = lookControlPoint(b,cornerLook(b,q));
    if(edge?.aimHeight === VIS_EYE.stand - 2 && _angOff(DM.atan2(edge.y - b.y, edge.x - b.x), za) <= 1.2) pt = edge;
  }
  // (v281) видимой точки нет — место, где враг на своём пути зайдёт в мою зону
  if(!pt){ var wq0 = lookKnowPath(b, q);
    for(var wi0 = 0; wi0 < wq0.length; wi0++){ if(bzOf(wq0[wi0][0], wq0[wi0][1]) === zb){ var ep = {x: wq0[wi0][0], y: wq0[wi0][1]}; if(DM.hypot(ep.x-b.x, ep.y-b.y) > 40) pt = ep; break; } } }
  // (v296, И37) враг рядом (≤ 250 px), а ни угла, ни точки появления — смотрим прямо на место, где он был; прямой обстрел — всегда
  if(!pt && (q.directHit || d <= 250)) pt = {x:q.x, y:q.y, z:q.z};
  if(!pt) return null;
  // (v277) враг от шума к боту сначала выйдет на тиммейта, стоящего на его пути, — угол закрыт им
  var cov = null;
  if(d >= 300 && !q.ignoreCov){ var wq = lookKnowPath(b, q);
    cov = mates.filter(function(o){ return wq.some(function(w){ return DM.hypot(w[0]-b.x, w[1]-b.y) > 150 && DM.hypot(w[0]-o.x, w[1]-o.y) <= 120; }); })[0] || null; }
  return {pt: pt, d: d, a: za, cov: cov};
}
// кандидаты уровней fight / sound / team: свежее знание
function lookKnowCands(b){
  var out = [], moving = lookMoving(b);
  var zb = (b.atPost && b.post) ? bzOf(b.post.x, b.post.y) : bzOf(b.x, b.y); if(zb < 0) zb = bzOf(b.x, b.y);
  var mates = bots.filter(function(o){ return o !== b && o.alive && o.team === b.team; });
  // (отметка владельца 18.11 м33, m0NESY; «чинить механику целиком») знание (звук, инфа команды, «где убили своего») берёт взгляд, только если
  // это место не дальше по пути, чем ближайший враг, известный команде (≤ BACK_KNOW с): дальнее — в общей оценке углов. Свой контакт — всегда
  var BLk = kvLast(b.team), kMin = Infinity;
  for(var ek in BLk){ var lk = BLk[ek], ok = teamBot(ek); if(!lk || !ok || !ok.alive || tick - lk.tick > BACK_KNOW*TICK_HZ) continue;
    var dk = polyLen(pathPts(lk.x, lk.y, b.x, b.y, null, b.z)); if(dk < kMin) kMin = dk; }
  var add = function(lvl, kind, q, k){
    var c = lookKnowPt(b, q, zb, mates, moving); if(!c || (c.cov && !q.commit && !q.directHit)) return;   // путь закрывает свой — угол его
    // (отметка владельца 18.11, м5 р2 т6382, CT1 на B Short: шаги T этажом ниже — по прямой 200, по пути 924 — перебили врага, убившего своего,
    // в 422 по пути) «близко» — по пути с высотами (сколько ему идти до меня), а не по прямой
    var dW = c.d; if(!q.commit && !q.directHit){ var wp = lookKnowPath(b, q); if(wp.length > 1) dW = Math.max(dW, polyLen(wp)); if(dW > kMin + KNOW_NEAR_SLACK) return; }
    var useLvl = lvl, useMul = k || 1;
    // Дедупликация непрямого командного колла (kind==="team"): если союзник рядом уже смотрит туда И у бота есть другая непокрытая угроза >= claimMin, уступаем её дележу
    if(useLvl === LOOK_LEVEL.team && kind === "team" && !q.directHit && !q.rotateThreat && typeof mateWatches === "function" && Array.isArray(b._lkC)){
      var watchedByMate = mates.some(function(o){ return DM.hypot(o.x - b.x, o.y - b.y) <= 500 && mateWatches(o, c.pt); });
      if(watchedByMate){
        var cAng = DM.atan2(c.pt.y - b.y, c.pt.x - b.x);
        var hasUncovAlt = b._lkC.some(function(a){
          return !a._dead && a.pt && a.sc >= LOOK.claimMin && DM.hypot(a.pt.x - c.pt.x, a.pt.y - c.pt.y) >= 220 && _angOff(a.a, cAng) > 0.6;
        });
        if(hasUncovAlt){ useLvl = LOOK_LEVEL.angle; useMul *= 0.4; }
      }
    }
    var decay = q.maxAge ? Math.max(0.15, 1 - q.age / (q.maxAge * 1.2)) : Math.max(0.05, 1 - q.age / 192);
    var nearMul = (!q.noNearBoost && dW < 300) ? 2 : 1;
    out.push({lvl: useLvl, kind: kind, pt: c.pt, sc: LOOK.contactW * nearMul / (1 + dW/700) * decay * useMul});
  };
  // бой: удержание направления ослеплённого (в т.ч. при отходе), запрос прикрыть второй угол, уклонение от флешки, спам в смок, свой контакт (v367)
  if(b._blind && tick < b._blind.until && b._blind.face && !b._sawEnemy) out.push({lvl: LOOK_LEVEL.fight, kind: "blind", pt: b._blind.face, sc: 3});
  if(b._flashDodge && tick < b._flashDodge.until && b._flashDodge.pt && !b._sawEnemy) out.push({lvl: LOOK_LEVEL.fight, kind: "flash-dodge", pt: b._flashDodge.pt, sc: 6});
  if(b._coverDir && tick < b._coverDir.until && !b._sawEnemy) out.push({lvl: LOOK_LEVEL.fight, kind: "cover", pt: cornerLook(b, b._coverDir.pt) || b._coverDir.pt, sc: 1});
  if(b._spam && tick < b._spam.until) out.push({lvl: LOOK_LEVEL.fight, kind: "spam", pt: b._spam.pt, sc: (b._spam.wb || b._spam.urgent) ? 10 : 8});
  if(lookContactFresh(b) && !(b._contact && b._contact.id && typeof teamBot === "function" && teamBot(b._contact.id) && !teamBot(b._contact.id).alive) && !ignoredShooter(b, b._contact.id)){
    var cAim = (b._lastEnemyAim && b._lastEnemyAim.id === b._contact.id && tick - b._lastEnemyAim.at <= LOOK_FRESH) ? b._lastEnemyAim.aimH : undefined;
    add(LOOK_LEVEL.fight, "contact", {x: b._contact.x, y: b._contact.y, z: b._contact.z, aimHeight: cAim, id: b._contact.id, age: 0, commit: true}, 3);
  }
  // свои уши ≤ 1 с; взрыв HE уже прошёл, а на ходу дальние выстрелы (>520 open / 360 wall) остаются в памяти и не срывают угол (corner/look)
  var hs = b.heardSound;
  var hsAlive = !hs || !hs.src || hs.src === "?" || (typeof teamBot !== "function" || !teamBot(hs.src) || teamBot(hs.src).alive);
  var hsShotOk = !hs || hs.kind !== "shots" || !moving || DM.hypot(hs.x - b.x, hs.y - b.y) <= (hs.occl ? 360 : 520);
  // прямой обстрел/попадание по боту (hit) и свежее ранение никогда не подавляются noticeShooter
  var hitHs = !!(hs && hs.kind === "hit");
  if(hs && hsAlive && !hearIsNadeObj(hs) && hsShotOk && tick - hs.tick <= LOOK_FRESH && !(hs.kind === "shots" && !noticeShooter(b, hs.src))){
    add(LOOK_LEVEL.sound, "sound", {x: hs.x, y: hs.y, z: hs.z, occl: !!hs.occl, age: tick - hs.tick, directHit: hitHs}, hitHs ? 3 : (hs.kind === "nade" ? LOOK.freshK : 1));
  }
  if(!(hitHs && tick - hs.tick <= LOOK_FRESH) && b._hurtT && tick - b._hurtT <= LOOK_FRESH && b._hurtFrom && b._hurtSrc !== "молотов" && b._hurtSrc !== "зажигательная"){
    add(LOOK_LEVEL.sound, "sound", {x: b._hurtFrom.x, y: b._hurtFrom.y, z: b._hurtFrom.z, occl: b._hurtFrom.occl !== undefined ? !!b._hurtFrom.occl : false, age: tick - b._hurtT, directHit: true}, 3);
  }
  // убили тиммейта рядом ≤ 3 с: только если убийца жив; при отсутствии координат убийцы — проверяем kvLast, и не смотрим в пустой видимый труп.
  var sg = teamIntel[b.team] && teamIntel[b.team].sig, DEATH_LOOK_TICKS = 3 * TICK_HZ;
  if(sg) for(var i = sg.length-1; i >= 0; i--){ var s = sg[i]; if(tick - s.tick > DEATH_LOOK_TICKS) break;
    if(s.type !== "died" || s.id === b.id) continue;
    var kbD = s.kid && typeof teamBot === "function" ? teamBot(s.kid) : null;
    if(kbD && !kbD.alive) continue;
    if(DM.hypot(s.x-b.x, s.y-b.y) >= FB.deathR) continue;
    var dpK = matchNum + ":" + roundNum + "|" + s.id + "@" + s.tick + "|" + Math.round(b.x/24) + "," + Math.round(b.y/24) + "," + Math.round((b.z||0)/24);
    var dpRoot = _POSL.__dpath || (_POSL.__dpath = {});
    var dpC = dpRoot[b.id] || (dpRoot[b.id] = {n: 0, m: {}});
    if(dpC.n > 32){ dpC = dpRoot[b.id] = {n: 0, m: {}}; }
    if(!(dpK in dpC.m)){ dpC.m[dpK] = polyLen(pathPts(b.x, b.y, s.x, s.y, b.z)); dpC.n++; }
    if(dpC.m[dpK] >= FB.deathR) continue;
    var txD = s.kx, tyD = s.ky, tzD = s.kz, hasKillerPos = (txD != null && tyD != null);
    if(!hasKillerPos && s.kid){
      var klD = BLk[s.kid];
      if(klD && tick - klD.tick <= 6 * TICK_HZ){ txD = klD.x; tyD = klD.y; tzD = klD.z; hasKillerPos = true; }
    }
    if(!hasKillerPos){
      var bEzD = visBotZ(b) + VIS_EYE.stand, sFzD = s.z != null ? s.z : visFloorAt(s.x, s.y, b.z);
      var visEmptyDeath = hasVision(b.x, b.y, s.x, s.y, bEzD, sFzD + VIS_EYE.stand) &&
        !(b._visible && b._visible.some(function(e){ return e && e.alive && DM.hypot(e.x - s.x, e.y - s.y) < 220; }));
      if(visEmptyDeath) continue;
      add(LOOK_LEVEL.angle, "death", {x: s.x, y: s.y, z: s.z, age: tick - s.tick, maxAge: DEATH_LOOK_TICKS, noNearBoost: true}, 0.65);
    } else {
      add(LOOK_LEVEL.team, "death", {x: txD, y: tyD, z: tzD, age: tick - s.tick, maxAge: DEATH_LOOK_TICKS});
    }
    break; }
  // команда знает сейчас: видят (радар) / слышали / сказали ≤ 1 с; в упор (≤ 250 px) — та же «свежая угроза», что у зоны
  var BL = kvLast(b.team);
  for(var eid in BL){ var lo = BL[eid]; if(!lo || tick - lo.tick > LOOK_FRESH) continue;
    var eb = bots.filter(function(o){ return o.id === eid; })[0]; if(!eb || !eb.alive) continue;
    add(LOOK_LEVEL.team, "team", {x: lo.x, y: lo.y, z: lo.z, age: tick - lo.tick}, lo.src === "spotted" && DM.hypot(lo.x-b.x, lo.y-b.y) <= 250 ? LOOK.freshK : 1); }
  // (REG-001) ротация с известным живым врагом в 3-4с окне: контроль направления угрозы независимо от тиммейтов и угла движения
  if(b.post && b.post.tag === "rotate"){
    for(var eidR in BL){
      var loR = BL[eidR]; if(!loR || tick - loR.tick > 4 * TICK_HZ) continue;
      var ebR = bots.filter(function(o){ return o.id === eidR; })[0]; if(!ebR || !ebR.alive) continue;
      var dR = DM.hypot(loR.x - b.x, loR.y - b.y);
      if(dR >= 1400) continue;
      var kDist = dR <= 700 ? (3.4 - 1.4 * dR / 700) : (dR < 900 ? (2.0 - 1.0 * (dR - 700) / 200) : 1.0);
      var kSrc = loR.src === "spotted" ? 1.0 : (dR <= 600 ? 0.95 : 0.72);
      add(LOOK_LEVEL.team, "rotate_threat", {
        x: loR.x, y: loR.y, z: loR.z, age: tick - loR.tick, maxAge: 4 * TICK_HZ,
        directHit: true, ignoreCov: true, rotateThreat: true
      }, kDist * kSrc);
    }
  }
  return out;
}
var KNOW_NEAR_SLACK = 60;
function fakeDefuseLookPt(b){
  var BL = typeof kvLast === "function" ? kvLast(b.team) : {};
  var bp = typeof ctBombPos === "function" ? ctBombPos() : null;
  var bestLo = null, bd = Infinity;
  for(var eid in BL){
    var lo = BL[eid], eb = typeof teamBot === "function" ? teamBot(eid) : null;
    if(!eb || !eb.alive || eb.team === b.team || tick - lo.tick > 10*TICK_HZ) continue;
    var db = bp ? DM.hypot(lo.x - bp.x, lo.y - bp.y) : 0;
    if(db > 950) continue;
    var dSelf = DM.hypot(lo.x - b.x, lo.y - b.y);
    if(dSelf < bd){ bd = dSelf; bestLo = lo; }
  }
  if(bestLo) return (typeof appearFrom === "function" && appearFrom(b, bestLo)) || {x: bestLo.x, y: bestLo.y, z: bestLo.z};
  if(bp && typeof threatEntrances === "function"){
    var ent = threatEntrances(b.team, bp, 500)[0];
    if(ent && ent.pt) return ent.pt;
  }
  return bp && bp.site && GEO[bp.site] ? GEO[bp.site].tEntry : null;
}
function lookAngleCand(b, moving){
  if(b.roamChecking && b.roamLookPt) return {lvl: LOOK_LEVEL.angle, kind: "roam", pt: b.roamLookPt, sc: 1};
  if(b.fakeHoldUntil && tick < b.fakeHoldUntil && bomb && bomb.site){
    var fPt = fakeDefuseLookPt(b);
    if(fPt) return {lvl: LOOK_LEVEL.angle, kind: "fake", pt: fPt, sc: 1};
  }
  if(b.post?.lookMoving && b.post.look){
    var check=lookControlPoint(b,b.post.look);
    if(check) return {lvl:LOOK_LEVEL.angle,kind:"post",pt:check,sc:1};
  }
  var freshNearSnd = typeof threatSounds === "function" && threatSounds(b, 2*TICK_HZ).some(function(sn){ return sn && DM.hypot(sn.x - b.x, sn.y - b.y) <= 600; });
  if(!moving && !freshNearSnd && b.atPost && b.post && (b.post.tag === "ambush" || b.post.tag === "probeHide") && b.post.look && (!b._lkPick || !b._lkPick.fresh)){
    var aCheck = lookResolvePt(b, b.post.look);
    if(aCheck && DM.hypot(aCheck.x - b.x, aCheck.y - b.y) >= 50) return {lvl: LOOK_LEVEL.angle, kind: "post", pt: aCheck, sc: 1};
  }
  if(!moving && !freshNearSnd && b.atPost && b.post?.setupLook && b.post.look && (!b._lkPick || (!b._lkPick.fresh && b._lkPick.sc < LOOK.claimMin))){
    var sCheck = lookControlPoint(b, b.post.look) || lookControlPoint(b, appearFrom(b, b.post.look)) || lookControlPoint(b, cornerLook(b, b.post.look));
    if(sCheck && DM.hypot(sCheck.x - b.x, sCheck.y - b.y) >= 75) return {lvl: LOOK_LEVEL.angle, kind: "post", pt: sCheck, sc: 1};
  }
  if(!b._lkPt) return null;
  // (отметка владельца 18.11, м1 р2, видео игрока 6: «почему жёлтая линия левее») на ходу угол из дележа весом меньше LOOK.claimMin (угрозы почти
  // нет: 0,00–0,03) взгляд не ведёт — смотрит по ходу и на углы по пути (cornerLook). Было: такие углы менялись каждые 0,25–0,5 с (Jungle → Vent →
  // Window → CT Spawn за 0,8 с), рука догоняла их на 90–180° и не успевала
  // (v259, В2) на быстром бегу вдали от поста не идёт спиной вперёд ради несрочного угла из дележа: смотрит, куда идёт.
  // Согласовано со сбросом в smoothLookFilter: отход (repos, flee, save), свежая угроза, подход к посту (< 100 px) и торможение — исключения.
  var nearPostLa = !!(b.post && DM.hypot(b.post.x - b.x, b.post.y - b.y) < 100);
  var slowTurnLa = (b.curSpeed || 0) < SPEED * 0.45;
  var activeThreatLa = !!(b._contact && tick < b._contact.until) || !!(b.heardSound && !hearIsNadeObj(b.heardSound) && tick - b.heardSound.tick < CAUTION_TICKS);
  if(moving && !(nearPostLa || slowTurnLa || activeThreatLa) && !(b.post && taskProp(b.post.tag, "lookAlongRetreat")) && !(b.lastIntel && tick - b.lastIntel.tick < CAUTION_TICKS) && !(b._lkPick && b._lkPick.fresh) &&
     _angOff(DM.atan2(b._lkPt.y-b.y, b._lkPt.x-b.x), lookHeading(b)) > 1.9) return null;
  // Пока бот контролирует ту же область, видимая точка удержания
  // остаётся кандидатом и при перестроении точки зоны из нового места.
  var held=b._sl, old=held?.pt;
  var retain=moving && held?.plan && held.key===b._lkPick?.j && old &&
    DM.hypot(old.x-b.x,old.y-b.y)>=60 && _angOff(DM.atan2(old.y-b.y,old.x-b.x),lookHeading(b))<=1.9;
  var pt=retain ? lookControlPoint(b,old) : null;
  var activeCheck=b._chk;
  // Снижение оценки не прерывает начатую визуальную проверку, пока
  // на том же направлении видна цель и проверка ещё не закончена.
  var finishing=pt && activeCheck?.moving && !activeCheck.done &&
    tick<activeCheck.until && activeCheck.j===held.key;
  if(moving && !(b._lkPick && b._lkPick.sc>=LOOK.claimMin) && !finishing){
    // Угол прямо по пути проверяем и при слабом весе дележа, если туда
    // уже мог добраться противник и команда давно не проверяла область.
    var j = b._lkPick?.j;
    if(typeof j !== "number" || j < 0 || j >= BZ.ids.length ||
       _angOff(lookHeading(b),b._lkPick.a)>SL.glMin ||
       !reachPossible(b.team,j) || uncheckedW(b.team,j)<1) return null;
  }
  if(!pt) pt=lookResolvePt(b,b._lkPt);
  if(pt && !(!moving && b.atPost && b.post && (b.post.tag === "ambush" || b.post.tag === "probeHide") && b.post.look && (!b._lkPick || !b._lkPick.fresh) &&
     _angOff(DM.atan2(pt.y-b.y, pt.x-b.x), DM.atan2(b.post.look.y-b.y, b.post.look.x-b.x)) > 1.65)){
    return {lvl:LOOK_LEVEL.angle,kind:"look",pt:pt,sc:1,plan:b._lkPick};
  }
  if(b._lkC && b._lkC.length){
    var ambAng = (!moving && b.atPost && b.post && (b.post.tag === "ambush" || b.post.tag === "probeHide") && b.post.look) ? DM.atan2(b.post.look.y-b.y, b.post.look.x-b.x) : null;
    var fbCands = b._lkC.slice().sort(function(a, c){ return c.sc - a.sc; });
    for(var fi = 0; fi < fbCands.length; fi++){
      var fc = fbCands[fi];
      if(!fc || !fc.pt || fc.sc < LOOK.minScore) continue;
      if(b._lkPick && fc.j === b._lkPick.j) continue;
      if(b._sl && b._sl.pt && fc.j === b._sl.key) continue;
      if(moving && !(nearPostLa || slowTurnLa) && _angOff(DM.atan2(fc.pt.y-b.y, fc.pt.x-b.x), lookHeading(b)) > 1.9) continue;
      if(ambAng != null && !fc.fresh && _angOff(DM.atan2(fc.pt.y-b.y, fc.pt.x-b.x), ambAng) > 1.65) continue;
      var fpt = lookResolvePt(b, fc.pt);
      if(fpt) return {lvl:LOOK_LEVEL.angle,kind:"look",pt:fpt,sc:1,plan:fc};
    }
  }
  return null;
}
// (Р3.2, канал «взгляд», шаг 1) заявки и ответ арбитра — отдельно от исполнения: lookArbiterR собирает заявки (кандидаты с уровнем
// LOOK_LEVEL) и отвечает {pt, lvl, kind, C} — ничего не пишет в бота; запись причины и уровня — lookApply (одно место, и для «враг виден», 275);
// lookArbiter — прежний ответ «точка» для старого вызова. Порядок заявок и выбор — дословно как было (Э1)
function lookArbiter(b){ return lookApply(b, lookArbiterR(b)); }
// (Р3.2, канал «взгляд», шаг 2) исполнение взгляда: причину пишут только lookApply (ответ арбитра) и lookReasonSet (фильтры 270 / этот файл
// меняют выбранный взгляд — glance / open / null — через интерфейс арбитра, а не записью поля); сброс раунда — lookReasonSet(b, null)
function lookReasonSet(b, kind, lvl){ b.lookReason = kind; if(kind === null) b._lookLvl = 0; else if(lvl != null) b._lookLvl = lvl; }
function lookApply(b, R, deferTrace){
  b._lookLvl = R.lvl; b.lookReason = R.kind;
  if(R.kind === "enemy" && R.pt && R.pt.id){
    var lea = b._lastEnemyAim;
    if(!lea || lea.id !== R.pt.id || (tick & 1) === 0){
      var vpE = typeof visParts === "function" ? visParts(b.x, b.y, b.crouching, R.pt.x, R.pt.y, R.pt.crouching, undefined, b.z, R.pt.z) : null;
      var eh = (vpE && !vpE.head && (vpE.body || vpE.side)) ? (R.pt.crouching ? VIS_BODY.crouch[0] : VIS_BODY.stand[0]) : (R.pt.crouching ? VIS_EYE.crouch : VIS_EYE.stand - 2);
      b._lastEnemyAim = {id: R.pt.id, at: tick, aimH: eh};
    } else {
      lea.at = tick;
    }
  }
  if(LOOKDBG.on) b._ldArb = R.C ? R.C.map(function(c){ return {lvl: c.lvl, kind: c.kind, sc: c.sc, pt: c.pt}; }) : null;
  if(!deferTrace && DLOG && DLOG.on) lookTrace(b, R);
  return R.pt;
}
function lookCommit(b, rawR, look, reason, lvl, heldOld){
  lookReasonSet(b, reason, lvl);
  if(DLOG && DLOG.on){
    lookTrace(b, {pt: look, lvl: b._lookLvl || 0, kind: b.lookReason, C: rawR ? rawR.C : null, heldOld: !!heldOld, rawKind: rawR ? rawR.kind : null});
  }
}
// (Р3.3, 27.11) след взгляда у хозяина: варианты (вид, уровень, вес), отсев (почему не выбран: уровень ниже / вес меньше / нет точки), выбор,
// перезапись (какой взгляд сменён). Только при включённом следе и только при смене выбора; игру не меняет (DLOG вне состояния)
function lookTrace(b, R){
  var plan=R.kind==="look" && b._lkPick, pt=R.pt;
  var area=pt ? calloutName(pt.x,pt.y) : null;
  var key=plan ? plan.j : area;
  var B = dlogBot(b), was = B.lkPrev;
  if(was && was.kind === R.kind && was.lvl === R.lvl && was.key===key) return;
  var C = R.C || [], cand = C.map(function(c){ return {kind:c.kind,lvl:c.lvl,sc:c.sc ?? null,pt:c.pt ? [c.pt.x,c.pt.y,c.pt.z] : null,
    out: c.pt && c.pt===pt ? null : !c.pt ? "нет видимой точки" : c.lvl < R.lvl ? "уровень ниже" : "вес меньше"}; });
  var zones=(b._lkC||[]).slice().sort(function(a,c){return c.sc-a.sc;}).slice(0,5).map(function(c){
    return {key:c.j,area:calloutName(c.pt.x,c.pt.y),score:c.sc,factors:c.f,
      outcome:plan && c.j===plan.j ? "выбран" : c.sc<LOOK.minScore ? "ниже порога угрозы" : "другой угол или уровень важнее"};
  });
  var line=pt ? "уровень цели неизвестен" : null;
  if(pt && lookWallClose(b,pt)) line="препятствие в пределах " + LOOK_WALL_CLOSE + " px по направлению";
  if(pt?.z!=null && b.z!=null && m3()){
    var eye=b.z+(b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
    line=visMarch(b.x,b.y,eye,pt.x,pt.y,pt.z+VIS_BODY.stand[0]) ?
      "линия от глаз к уровню груди свободна" : "линия от глаз к уровню груди перекрыта";
  }
  dlog(b, "взгляд", (R.kind || "по ходу") + " ур." + R.lvl + (was ? " вместо " + (was.kind || "по ходу") : "") + "; варианты: " +
    (cand.map(function(c){ return c.kind + ":" + c.lvl + (c.out ? " (" + c.out + ")" : ""); }).join(", ") || "нет"), "_dlogL",
    {chose:R.kind||null,lvl:R.lvl,replaced:was ? was.kind||null : null,task:b.post?.tag,area,
      target:pt ? [pt.x,pt.y,pt.z] : null,line,cand,zones});
  B.lkPrev = {kind:R.kind,lvl:R.lvl,key};
}
function lookResolve3D(b, pt){
  if(!pt || !b) return pt;
  if(pt._vis3d && (pt._lineupPitch != null || (pt.z != null && pt.aimHeight != null))) return pt;
  var ctrl = typeof lookControlPoint === "function" ? lookControlPoint(b, pt) : null;
  if(ctrl) return {x: ctrl.x, y: ctrl.y, z: ctrl.z, aimHeight: pt.aimHeight != null ? pt.aimHeight : ctrl.aimHeight, _vis3d: true};
  var z = pt.z;
  if(z == null){
    var M = typeof m3 === "function" ? m3() : null;
    if(M && b.z != null) z = m3FloorAt(M, pt.x, pt.y, b.z);
    if(z == null && typeof navOnlyZ === "function") z = navOnlyZ(pt.x, pt.y);
    if(z == null) z = b.z;
  }
  return {x: pt.x, y: pt.y, z: z, aimHeight: pt.aimHeight != null ? pt.aimHeight : (VIS_EYE.stand - 2), _vis3d: !!(pt._vis3d)};
}
function lookArbiterR(b){
  var moving = lookMoving(b);
  /** @type {any[]} */
  var C = lookKnowCands(b), ang = lookAngleCand(b, moving);
  if(ang) C.push(ang);
  else {
    // (v135) угол по пути, за которым может быть враг: прицел на край
    var P = b._pie; if(P && P.danger > 0 && tick - P.t < 16 && P.dist < 320 && hasLOS(b.x, b.y, P.pt.x, P.pt.y, b.z, P.pt.z)) C.push({lvl: LOOK_LEVEL.corner, kind: "corner", pt: P.pt, sc: P.danger});
    if(!moving && b.atPost && b.post?.look){
      var pp=b.post.look, postAim=lookControlPoint(b,pp) || lookControlPoint(b,appearFrom(b,pp)) || lookControlPoint(b,cornerLook(b,pp));
      C.push({lvl:LOOK_LEVEL.post,kind:"post",pt:postAim,sc:1,task:b.post.tag,requested:pp});
    }
  }
  var jl = jumpLook(b); if(jl) C.push(jl);
  if(!b._sawEnemy && b.nadeTask && b.nadeTask.from){
    var ntL = b.nadeTask;
    var hsL = b.heardSound;
    var nearEnemySound = !!(hsL && hsL.team && hsL.team !== b.team && !hearIsNadeObj(hsL) &&
      tick - hsL.tick <= 96 && DM.hypot(hsL.x - b.x, hsL.y - b.y) <= 550);
    var earlyNB = !!(ntL.notBefore && ntL.notBefore - tick > 44);
    var dLu = DM.hypot(ntL.from.x - b.baseX, ntL.from.y - b.baseY);
    var tolLu = (ntL.posTolPx > 0) ? Math.max(12, ntL.posTolPx) : LU_AT;
    var zLuOk = ntL.from.z == null || b.z == null || navSameFloorZ(b.z, ntL.from.z, 36);
    var atLu = !earlyNB && !nearEnemySound && zLuOk && (dLu <= tolLu || (b.atPost && b.post && taskProp(b.post.tag, "lineupTask") && dLu <= 24));
    if(atLu){
      var aimRad = ntL.aimYaw != null ? (-ntL.aimYaw * Math.PI / 180) : DM.atan2(ntL.y - b.y, ntL.x - b.x);
      var pitLu = ntL.aimPitch != null ? ntL.aimPitch : null;
      if(pitLu != null){ if(pitLu > 90) pitLu -= 360; else if(pitLu < -90) pitLu += 360; }
      C.push({
        lvl: LOOK_LEVEL.lineup, kind: "lineup", sc: 1,
        pt: { x: b.x + DM.cos(aimRad) * 300, y: b.y + DM.sin(aimRad) * 300, z: b.z, aimHeight: VIS_EYE.stand - 2, _vis3d: true, _lineupPitch: pitLu }
      });
    }
  }
  var best = null;
  C.forEach(function(c){ if(c.pt && (!best || c.lvl > best.lvl || c.lvl === best.lvl && c.sc > best.sc)) best = c; });
  var bestPt = best ? lookResolve3D(b, best.pt) : null;
  return {pt: bestPt, lvl: best ? best.lvl : 0, kind: best ? best.kind : null, C: C};
}
// (v548, владелец 10.11, скрины прыжка с фургона на B Apps: «разбег — смотрит на машину; запрыгивает — по дуге поворачивает к приземлению»)
// взгляд у прыжка через щель (NAV_GAPS, paths) — как у про (gaps_bake: yaw0 — при отталкивании, yaw1 — при приземлении, к направлению прыжка):
// у края (≤ JUMP_TURN_R до точки отталкивания, следующий шаг пути — прыжок) — доворот к yaw0; в полёте — плавно от yaw0 к yaw1.
// Про к отталкиванию уже смотрят почти по прыжку (фургон → B Apps: +5° → +11°). JUMP_TURN_R — проектное число
var JUMP_TURN_R = 40;
var LAND_HOLD = [10, 18, 32];   // короткое удержание взгляда после приземления (<= 36 тиков, прерывается угрозой)
function landLook(b){ b._land = {t: tick, a: b.facing, h: Math.min(36, Math.round(handQ(LAND_HOLD, hashRand(tick*71 + b.id.charCodeAt(b.id.length-1)*13), 0.6, 1.15)))}; }
function jumpLook(b){
  // (v549, владелец 11.11: «прыгает и не поворачивает») углы — на карте, из демок (climbs_bake / gaps_bake): при отталкивании (yaw0), на
  // промежуточной стоянке (yawM), при приземлении (yaw1); между ними — плавно, кратчайшим поворотом. Было (v548): угол к направлению «низ → верх» —
  // у подъёма оно случайное (низ и верх почти друг над другом)
  var R = Math.PI/180, lerp = function(a, c, q){ var d = DM.atan2(DM.sin(c - a), DM.cos(c - a)); return a + d*q; };   // (v560, В105) кратчайший поворот при любых углах: % в JS у отрицательных — отрицателен, был круг 360°
  var cand = function(a){ return {lvl: LOOK_LEVEL.jump, kind: "jump", pt: {x: b.x + DM.cos(a)*200, y: b.y + DM.sin(a)*200, z: b.z}, sc: 1}; };
  var C = b._climb, Y = C && C.jump ? (C.G || C.Y) : null;
  if(Y){ var ph = climbPhase(C), a0 = C.a0 != null ? C.a0 : Y.yaw0*R;   // (v550) по фазам подъёма (levels)
    var q = C.mid ? (ph.seg === 1 ? ph.q*0.5 : ph.seg === 0 ? 0.5 : 0.5 + ph.q*0.5) : ph.q;
    return cand(lerp(a0, Y.yaw1*R, q)); }
  // После приземления держим угол кратко (до 36 тиков) и с уровнем ниже угроз; при любой угрозе сразу сбрасываем
  var Ld = b._land;
  if(Ld){
    var threatNow = b._sawEnemy || (b._lkPick && b._lkPick.fresh) || (b.heardSound && !hearIsNadeObj(b.heardSound) && tick - b.heardSound.tick <= LOOK_FRESH) || (b._hurtT && tick - b._hurtT <= LOOK_FRESH);
    if(threatNow || tick - Ld.t > Ld.h) b._land = null;
    else return {lvl: LOOK_LEVEL.corner, kind: "land", pt: {x: b.x + DM.cos(Ld.a)*200, y: b.y + DM.sin(Ld.a)*200, z: b.z}, sc: 1.2};
  }
  var P = b._jumpPrep; if(P && tick - P.t <= 2) return cand(P.a);   // у края — доворот к прыжку (levels: jumpFaceWait, подход к подъёму)
  if(b.path && b.pathIdx < b.path.length){
    for(var i = b.pathIdx; i < Math.min(b.path.length, b.pathIdx + 3); i++){ var kk = navGapKey(b.path[i][0], b.path[i][1]), g = NAV_GAP_AT[kk];
      if(g && DM.hypot(g.a.x - b.x, g.a.y - b.y) <= JUMP_TURN_R) return cand(g.yaw0*R);
      // (В147) и подъём из демок впереди (CLIMB_AT — путь идёт через его верх): между прыжками цепочки взгляд остаётся на прыжке — у про между
      // прыжками поворот 4,7° (медиана, мерка формы air_between), у ботов был 27–31°: «осмотр углов» (42 %) и «по ходу» (29 %) между прыжками
      var cu = CLIMB_AT[kk]; if(cu && cu.Y && navLinkEndMatchesHeight(b.path[i][2], cu.hi.z) && DM.hypot(cu.lo.x - b.x, cu.lo.y - b.y) <= JUMP_TURN_R) return cand(cu.Y.yaw0*R); } }
  return null;
}
// общий шаг после выбора: не в спину своему, не в стену, плавный поворот (на бегу без цели — по ходу)
// (v583a, Д9, владелец 17.11: «в 3D боты смотрят в стенку рядом с окном, а не в проём») видна ли точка взгляда из глаз — кэш на бота: бот сдвинулся
// меньше 8 px и точка меньше 16 px — тот же ответ (CLAUDE.md §7: линия видимости на пару «бот — точка» один раз за решение)
function lookVisible(b, p){
  if(!p) return false;
  var bz = b.z != null ? b.z : null, pz = p.z != null ? p.z : null;
  var vg = typeof VIS_GEN !== "undefined" ? VIS_GEN : 0;
  var C = b._lvc;
  if(C && C.vg === vg && Math.abs(C.x-b.x) < 8 && Math.abs(C.y-b.y) < 8 && Math.abs(C.lx-p.x) < 16 && Math.abs(C.ly-p.y) < 16 &&
     ((C.bz == null && bz == null) || (C.bz != null && bz != null && Math.abs(C.bz - bz) < 16)) &&
     ((C.pz == null && pz == null) || (C.pz != null && pz != null && Math.abs(C.pz - pz) < 16))) return C.r;
  var r = hasLOS(b.x, b.y, p.x, p.y, bz, pz);
  b._lvc = {x: b.x, y: b.y, bz: bz, lx: p.x, ly: p.y, pz: pz, vg: vg, r: r};
  return r;
}
var LOOK_WALL_CLOSE = 72;
function lookWallClose(b, p){
  if(!b || !p) return false;
  var dl = DM.hypot(p.x - b.x, p.y - b.y);
  if(dl < 12) return true;
  var a = DM.atan2(p.y - b.y, p.x - b.x);
  var ez = visBotZ(b) + (b.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var rCheck = Math.min(LOOK_WALL_CLOSE, dl > 20 ? dl * 0.9 : dl);
  return !visLine(b.x, b.y, ez, b.x + DM.cos(a)*rCheck, b.y + DM.sin(a)*rCheck, ez, false);
}
function lookFilter(b, look, LD){
  // Точка за стеной (обычный взгляд) — переводится на видимый проход или открытое направление ДО окончательного 3D-коммита.
  var ordinary=b._lookLvl<=LOOK_LEVEL.angle && !b._sawEnemy;
  var teamOccl = b._lookLvl === LOOK_LEVEL.team && !b._sawEnemy && !b._fc && look && !look._vis3d && !lookVisible(b, look);
  if((ordinary || teamOccl) && look && !look._vis3d && !lookVisible(b, look)){
    var lkAng = DM.atan2(look.y - b.y, look.x - b.x);
    var apfRawL = appearFrom(b, look);
    var apfValidL = apfRawL && !(b.lookReason === "rotate_threat" && _angOff(DM.atan2(apfRawL.y - b.y, apfRawL.x - b.x), lkAng) > 1.7);
    var apL = (apfValidL ? lookControlPoint(b, apfRawL) : null) || lookControlPoint(b,cornerLook(b,look)) || (teamOccl && b.lookReason !== "rotate_threat" && b.atPost && b.post && b.post.look ? lookControlPoint(b, b.post.look) : null);
    if(apL){ apL._vis3d = true; look = apL; if(LD) LD.steps.push("точка за стеной — смотрю, откуда выйдет"); }
    else if(teamOccl){ var pOp = lookControlPoint(b, openDirNear(b, lkAng)); if(pOp && !(b.lookReason === "rotate_threat" && _angOff(DM.atan2(pOp.y - b.y, pOp.x - b.x), lkAng) > 1.7)){ pOp._vis3d = true; look = pOp; } }
  }
  if(look && ordinary && lookOnMate(b, look)){
    var keepSlMate = !!(b._sl && b._sl.pt && (b._sl.lvl || 0) <= LOOK_LEVEL.angle && tick - b._sl.since < 18 &&
      DM.hypot(b._sl.pt.x - b.x, b._sl.pt.y - b.y) >= 60 && !lookOnMate(b, b._sl.pt) &&
      !lookWallClose(b, b._sl.pt) && hasLOS(b.x, b.y, b._sl.pt.x, b._sl.pt.y, b.z, b._sl.pt.z));
    if(keepSlMate){
      look = b._sl.pt;
      if(b._sl.reason) lookReasonSet(b, b._sl.reason, b._sl.lvl);
    } else {
      var alt = lookControlPoint(b,openDirLook(b));
      if(alt){ alt._vis3d = true; look = alt; lookReasonSet(b, "open"); if(LD) LD.steps.push("на линии свой — взял другое открытое направление"); }
      // Направление движения и уже начатый поворот остаются у их хозяев.
      else { look = null; lookReasonSet(b, null); if(LD) LD.steps.push("на линии свой, рядом нет открытого направления"); }
    }
  }
  var olConfirmed = false;
  if(ordinary && look && !look._vis3d){
    var lw0 = look, open = openLook(b,look);
    look = lookControlPoint(b,open);
    if(look){ look._vis3d = true; olConfirmed = (open !== lw0 || DM.hypot(look.x - b.x, look.y - b.y) >= 60); }
    if(LD && open !== lw0) LD.steps.push(look ? "стена по взгляду — взял открытое направление рядом" : "открытая точка не видна с текущего этажа");
  }
  var wallClose = (!olConfirmed && ordinary && look) ? lookWallClose(b, look) : false;
  if(ordinary && (!look || !look._vis3d || wallClose)){
    var keepSlWall = !!(b._sl && b._sl.pt && (b._sl.lvl || 0) <= LOOK_LEVEL.angle && tick - b._sl.since < 20 &&
      DM.hypot(b._sl.pt.x - b.x, b._sl.pt.y - b.y) >= 60 && !lookWallClose(b, b._sl.pt) &&
      hasLOS(b.x, b.y, b._sl.pt.x, b._sl.pt.y, b.z, b._sl.pt.z));
    if(keepSlWall){
      look = b._sl.pt;
      if(b._sl.reason) lookReasonSet(b, b._sl.reason, b._sl.lvl);
    } else {
      var wla = look ? DM.atan2(look.y-b.y, look.x-b.x) : (!(b.curSpeed > 15*SPD_K) && b.facing !== undefined ? b.facing : null);
      if(wla !== null && (wallClose || (!look && lookWallClose(b, {x:b.x+DM.cos(wla)*120, y:b.y+DM.sin(wla)*120})) || flatWallAhead(b, wla, 72))){
        var wal = lookControlPoint(b,openDirNear(b,wla)) || (look ? lookControlPoint(b, cornerLook(b, look)) : null);
        if(wal) wal._vis3d = true;
        look = wal || null;
        var keepSlReason = !!(wal && b._sl && b._sl.pt && b._sl.reason && b._sl.lvl === b._lookLvl &&
          _angOff(DM.atan2(wal.y - b.y, wal.x - b.x), DM.atan2(b._sl.pt.y - b.y, b._sl.pt.x - b.x)) < 0.35);
        if(wal && !keepSlReason) lookReasonSet(b, b.lookReason && String(b.lookReason).indexOf("open") >= 0 ? b.lookReason : "open");
        if(LD) LD.steps.push(wal ? "стена в 72 px — повернул на открытое" : "стена в 72 px — открытого нет");
      }
    }
  }
  var urg = lookUrgent(b), lk0 = look, traceLength=LD?.steps.length;
  look = smoothLookFilter(b, look, urg, LD);
  var heldOld = !!(lk0 && look && b._sl && look === b._sl.pt && (Math.abs(look.x - lk0.x) > 2 || Math.abs(look.y - lk0.y) > 2));
  if(look) look = lookResolve3D(b, look);
  if(LD){ LD.urgent = urg; LD.heldOld = heldOld; if(look !== lk0 && traceLength===LD.steps.length) LD.steps.push(look ? "плавность: держит прежний угол ещё " + (b._sl ? Math.max(0, ((b._sl.hold || 0) - (tick - b._sl.since))/TICK_HZ).toFixed(1) : "?") + " с" : "плавность: пока смотрит по ходу");
    if(b.lookReason === "glance") LD.steps.push("на бегу мельком глянул на опасный угол сбоку"); }
  return {look: look, urgent: urg, heldOld: heldOld};
}

// Входы в район (вокруг center, радиус r), взвешенные по тому, сколько врагов
// вероятно за каждым из них. Для выбора позиции: смотреть на главный вход
// (или два), от остальных — закрыться стеной.
function threatEntrances(team, center, r){
  if(!BZ.portal) bzPortals();
  var inside = {}; BZ.cent.forEach(function(c, i){ if(c && DM.hypot(c.x-center.x, c.y-center.y) <= r) inside[i] = 1; });
  var zc = bzOf(center.x, center.y); if(zc >= 0) inside[zc] = 1;
  var E = [];
  Object.keys(inside).forEach(function(is){ var i = +is;
    BZ.nbr[i].forEach(function(nn){ if(inside[nn]) return; var p = BZ.portal[i][nn]; if(!p) return;
      var w = beliefZoneKnown(team, nn);
      // (18.11, «чинить механику целиком») соседи — той же nbrThreat, что во взгляде: враг, чей проход видит свой, — с весом watchedNbr
      BZ.nbr[nn].forEach(function(n2){ if(!inside[n2] && reachPossible(team, n2)) w += LOOK.nbrW * nbrThreat(team, nn, n2, zc); });
      if(reachPossible(team, nn)) w += 0.02;
      var m = E.filter(function(e){ return DM.hypot(e.pt.x-p.x, e.pt.y-p.y) < 120; })[0];
      if(m){ m.w += w; } else E.push({pt:p, w:w, z:nn}); }); });
  E.sort(function(a, b){ return b.w - a.w; });
  return E;
}
function lookClearLand(b){ b._land = null; }
function lookArbiterRoundReset(b){ lookReasonSet(b, null); b._lvc = null; b._land = null; b._lastEnemyAim = null; b._ldArb = null; if(typeof _POSL !== "undefined" && _POSL.__dpath) delete _POSL.__dpath[b.id]; if(typeof damageSetFlashDodge === "function") damageSetFlashDodge(b, null, 0); }


