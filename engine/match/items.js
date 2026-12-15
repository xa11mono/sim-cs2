// [хозяева: bulletVictim, dropWeaponOnDeath, equipmentSetDrawUntil, equipmentSetKit, equipmentSetKnife, equipmentSetPrimary, equipmentSetSecAmmo, equipmentSetSecondary, equipmentSetWeapon, itemPickupTick, knifeTick]
var tracers = [];
// (v151) как выглядит выстрел у разного оружия: пистолет — тонкий короткий след и
// маленькая вспышка; ПП — частые тонкие; винтовка — как было; AWP — толстый
// мгновенный луч с ореолом, большая вспышка, след висит дольше
var TRACER_STYLE = {
  pistol:{life:130, travel:55, core:1.2, trailW:0.8, trailA:0.22, tail:0.35, fr:2, fg:2.5, fl:40},
  deagle:{life:210, travel:45, core:1.9, trailW:1.1, trailA:0.3,  tail:0.3,  fr:3, fg:5,   fl:60},
  smg:   {life:110, travel:50, core:1.1, trailW:0.7, trailA:0.18, tail:0.4,  fr:2, fg:2.5, fl:35},
  rifle: {life:170, travel:70, core:1.9, trailW:1.0, trailA:0.32, tail:0.3,  fr:3, fg:4,   fl:55},
  scout: {life:300, travel:30, core:2.3, trailW:1.4, trailA:0.45, tail:0.15, fr:4, fg:6,   fl:70},
  awp:   {life:450, travel:22, core:3.0, trailW:2.0, trailA:0.55, tail:0.05, fr:6, fg:9,   fl:90, glow:7}
};
function tracerClass(w){
  if(!w) return "rifle";
  if(w.key === "AWP") return "awp";
  if(w.key === "SSG") return "scout";
  if(w.key === "DEAGLE") return "deagle";
  if(w.slot === "secondary") return "pistol";
  if(w.tier === 4) return "smg";
  return "rifle";
}
var soundPings = []; // {x,y,team,born,radius} — footstep events, visual only (hearing itself is handled via bot.heardSound)
var nowTs = 0;

var SPRAY_RESET_TICKS = 32; // ~0.5с без выстрела — отдача "вернулась"
var PX_UNITS = MAP.pxUnits;   // юнитов CS2 в 1px радара (scale карты × 1024 / 2048; у Ancient 2.5)
var BODY_HALF = 6.4;  // полуширина модели, px (32 юнита)
var HEAD_HALF = 2.2;  // полуразмер головы, px (~11 юнитов)
// (v263, Б1) первый живой игрок на пути пули от стрелка до (ex, ey), кроме skip: тело ближе полуширины модели
// (BODY_HALF, 32 юнита CS2) к линии и стрелку его видно (не за стеной/укрытием)
function bulletVictim(sh, ex, ey, skip, wbExit, ez){
  var dx = ex-sh.x, dy = ey-sh.y, L = DM.hypot(dx, dy); if(L < 1) return null;
  var ux = dx/L, uy = dy/L, best = null, bt = L;
  var shZ = visBotZ(sh), tgtZ = ez != null ? ez : (skip && skip.z != null ? visBotZ(skip) : shZ);
  var lx0 = wbExit ? wbExit.x : sh.x, ly0 = wbExit ? wbExit.y : sh.y;
  var minT = wbExit ? DM.hypot(wbExit.x - sh.x, wbExit.y - sh.y) : 0;
  for(var i=0;i<bots.length;i++){
    var m = bots[i]; if(m === sh || m === skip || !m.alive) continue;
    var px = m.x-sh.x, py = m.y-sh.y, t = px*ux + py*uy;
    if(t <= minT || t >= bt) continue;
    if(Math.abs(px*uy - py*ux) > BODY_HALF) continue;
    if(m.z != null && sh.z != null){ var lz = shZ + (tgtZ - shZ)*(t/L); if(typeof navSameFloorZ === "function" ? !navSameFloorZ(visBotZ(m), lz, 76) : Math.abs(visBotZ(m) - lz) > 76) continue; }
    var losOk = (wbExit && wbExit.z != null && typeof visLine === "function")
      ? visLine(lx0, ly0, wbExit.z, m.x, m.y, visBotZ(m) + (m.crouching ? VIS_BODY.crouch[0] : VIS_BODY.stand[0]), false)
      : hasLOS(lx0, ly0, m.x, m.y, (wbExit && wbExit.z != null) ? wbExit.z - 44 : sh.z, m.z);
    if(!losOk) continue;
    best = m; bt = t;
  }
  return best;
}
// (Г1, 04.11, разбор отметок п.5) пуля, которая летит дальше (промах, прострел дыма), попадает в первого на линии — одно место для обоих
// (раньше прострел дыма урона не считал вовсе: трассер проходил сквозь игрока). Зона попадания — те же доли, что у промаха без хитбоксов;
// урон — оружия на дистанции до него. Возвращает того, в кого попала, — или null
function bulletLineHit(sh, ex, ey, skip, seed, note, opts){
  var o = opts || {};
  var sv = bulletVictim(sh, ex, ey, skip, o.wbExit, o.ez); if(!sv) return null;
  var w = sh.weapon, sd = DM.hypot(sv.x-sh.x, sv.y-sh.y), sz = hashRand(seed);
  var isHead = !!(w && w.key !== "AWP" && sz >= 0.88);
  var sm = isHead ? 4.0 : (sz < 0.22 ? 0.75 : (sz < 0.42 ? 1.25 : 1.0));
  var armored = isHead ? sv.helmet : (sz >= 0.22 && sv.armor);
  var sdmg = w.dmg * DM.pow(w.rm, sd*PX_UNITS/500) * sm * (o.dmgMul != null ? o.dmgMul : 1);
  if(sdmg < 1) return null;
  sv._hitFx = {t:nowTs, head:isHead};
  var shZ = visBotZ(sh) + (sh.crouching ? VIS_EYE.crouch : VIS_EYE.stand);
  var svZ = visBotZ(sv) + (sv.crouching ? VIS_EYE.crouch : VIS_EYE.stand) - (isHead ? 2 : 18);
  var mods = {blind: tick < (sh.blindUntil||0), smoke: !!smokeBlocks(sh.x, sh.y, sv.x, sv.y, shZ, svZ)};
  if(o.wallbang || o.wall) mods.wall = true;
  if(sh._pmotion && !sh._pmotion.onGround) mods.inair = true;
  if(isHead) soundEv("sndBody", sv.helmet ? "hshelm" : "hs", sv.x, sv.y);
  applyDamage(sh, sv, sdmg, "bullet", {armorRatio: armored ? w.armorPen : null, wkey:w.key, hs:isHead, reward:w.killReward||300, note:(isHead?" (в голову)":"")+" ("+note+", дист. "+Math.round(sd)+")", mods: mods});   // (v554) значки киллфида
  return sv;
}
// (v519, пак 09.11 п.15; Р-2: «трассеры проходят через укрытия») пуля мимо — летит по 3D-геометрии карты (та же, что видимость: ящики, укрытия,
// уступы), а не только до плоских стен редактора: от глаз стрелка к точке на высоте корпуса цели (tz — пол цели, ед. игры) и дальше по той же прямой;
// где упёрлась — там конец трассера и шальной пули (bulletVictim ищет только до этой точки)
// (v583a, Д7, владелец 17.11: «стреляют в пол — трассеры в пол»; р3 м302: у обоих видна только голова, промах летел на грудь за краем этажа и
// упирался в край пола) headOnly — видна только голова: линия промаха — на высоте головы цели, а не груди
function bulletClip3(sh, ex, ey, tgt, headOnly){
  var c = rayClipWalls(sh.x, sh.y, ex, ey), M = typeof m3 === "function" ? m3() : null; if(!M || !tgt) return c;
  var az = visBotZ(sh) + (sh.crouching ? VIS_EYE.crouch : VIS_EYE.stand), tz = visBotZ(tgt) + (headOnly ? (tgt.crouching ? VIS_EYE.crouch : VIS_EYE.stand) - 2 : 40);
  var dT = DM.hypot(tgt.x-sh.x, tgt.y-sh.y) || 1, L = DM.hypot(c.x-sh.x, c.y-sh.y), bz = az + (tz - az)*L/dT;
  var h = m3Cast(M, sh.x, sh.y, az, c.x, c.y, bz, "sight", true);
  return h && h.t < 1 ? {x: sh.x + (c.x-sh.x)*h.t, y: sh.y + (c.y-sh.y)*h.t, wall: true, z: az + (bz-az)*h.t} : {x:c.x, y:c.y, wall:c.wall, z:bz};
}
function rayClipWalls(x1, y1, x2, y2){
  var best = 1, hit = false;
  for(var i=0;i<MANUAL_WALLS.length;i++){
    var w = MANUAL_WALLS[i];
    var rx = x2-x1, ry = y2-y1, sx = w[2]-w[0], sy = w[3]-w[1];
    var den = rx*sy - ry*sx; if(Math.abs(den) < 1e-9) continue;
    var t = ((w[0]-x1)*sy - (w[1]-y1)*sx)/den, u = ((w[0]-x1)*ry - (w[1]-y1)*rx)/den;
    if(t > 0.001 && t < best && u >= 0 && u <= 1){ best = t; hit = true; }
  }
  return {x: x1 + (x2-x1)*best, y: y1 + (y2-y1)*best, wall: hit};
}
// раздел 14: магазин/перезарядка. Пустой магазин — перезарядка сразу; неполный
// (<35%) — перезаряжается, когда секунду нет стрельбы и врага не видно
// ---- оружие на земле: убитый роняет основное оружие, его может подобрать любой
// (в CS так поднимают AWP/AK у убитого и уносят в следующий раунд) ----
var groundWeapons = [];
// (v271) что выпадает при смерти — как на серверах CS2 по умолчанию (mp_death_drop_gun 1,
// mp_death_drop_grenade, mp_death_drop_defuser 1): самое ценное оружие (основное, а без него —
// пистолет), самая ценная граната (молотов > дым > HE > флешка) и кит. Основное — groundWeapons
// (подбор — ниже, как был); пистолет, граната, кит — groundItems: поднимает тот, кто прошёл по ним.
var groundItems = [];
var NADE_DROP_ORDER = ["molly","inc","smoke","he","flash"];
function dropPrimAmmo(b){
  if(b._onPistol && b._onPistol.prim === b.primary) return b._onPistol.ammo;
  if(b.weapon === WEAPONS[b.primary] && b._ammoFor === b.primary) return b.ammo;
  return null;
}
function applyPickupAmmo(b, wKey, ammo){
  if(ammo == null){ reloadSetAmmoFor(b, null); return; }
  reloadSetAmmoFor(b, wKey);
  shotSetAmmo(b, Math.min(WEAPONS[wKey].mag, Math.max(0, ammo)));
  reloadSetReloading(b, false);
  reloadSetReloadUntil(b, 0);
}
function dropWeaponOnDeath(b){
  var baseAng = hashRand(tick*7 + groundItems.length) * Math.PI * 2;
  var j = function(slotIdx){
    var ang = baseAng + (slotIdx || 0) * 2.1;
    var dist = 14 + hashRand(tick*13 + (slotIdx || 0)*31 + groundItems.length) * 8;
    return dropOnFloor(b.x + DM.cos(ang)*dist, b.y + DM.sin(ang)*dist, b.z);
  };   // (00_PLAN) на пол (bomb)
  var w0 = dropOnFloor(b.x, b.y, b.z);
  // (У-18, v651 / fix v652-x20) дроп несёт фактический магазин основного оружия (включая случай смерти с пистолетом в руках)
  if(b.primary && WEAPONS[b.primary]) groundWeapons.push({key:b.primary, x:w0.x, y:w0.y, z:w0.z, t:tick, from:b.id, ammo:dropPrimAmmo(b)});
  else if(b.secondary && WEAPONS[b.secondary]){ var p0 = j(0); groundItems.push({kind:"pistol", key:b.secondary, x:p0.x, y:p0.y, t:tick, from:b.id, ammo:b.weapon === WEAPONS[b.secondary] && b._ammoFor === b.secondary ? b.ammo : null}); }
  var N = b.nades || {}, nt = NADE_DROP_ORDER.filter(function(k){ return (N[k]||0) > 0; })[0];
  if(nt){ var p1 = j(1); groundItems.push({kind:"nade", key:nt, x:p1.x, y:p1.y, t:tick, from:b.id}); }
  if(b.team === "CT" && b.kit){ var p2 = j(2); groundItems.push({kind:"kit", key:"kit", x:p2.x, y:p2.y, t:tick, from:b.id}); }
  return nt || null;
}
// пройти по предмету — подобрать, если нужен (как в CS: пистолет — только лучше своего, гранаты — в пределах
// лимита 4, флешек 2, огненных 1 с сохранением типа molly/inc, кит — CT без кита)
function itemPickupTick(){
  if(!groundItems.length || (roundState !== "live" && roundState !== "ending")) return;   // (v564, В89) и после конца раунда, до рестарта
  bots.forEach(function(b){
    if(!b.alive) return;
    for(var i = groundItems.length-1; i >= 0; i--){
      var G = groundItems[i];
      if(DM.hypot(G.x-b.x, G.y-b.y) > 38) continue;
      var N = b.nades;
      if(G.kind === "kit"){ if(b.team !== "CT" || b.kit) continue; equipmentSetKit(b, true); }
      else if(G.kind === "nade"){
        var k = nadeCanonType(G.key), tot = nadeTotalCount(N);
        if(tot >= 4 || (k === "flash" ? N.flash >= 2 : isFireNade(k) ? fireNadeCount(N) >= 1 : N[k] >= 1)) continue;
        nadeAddToStock(N, k);
        if(typeof npPickup === "function") npPickup(b, k);
      }
      else if(G.kind === "pistol"){
        if(!b.secondary || WEAPONS[G.key].tier <= WEAPONS[b.secondary].tier) continue;
        var held = b.weapon === WEAPONS[b.secondary];
        groundItems.push({kind:"pistol", key:b.secondary, x:b.x, y:b.y, t:tick, from:b.id, ammo:held && b._ammoFor === b.secondary ? b.ammo : null});
        equipmentSetSecondary(b, G.key); equipmentSetSecAmmo(b, null); if(held){ equipmentSetWeapon(b, WEAPONS[G.key]); applyPickupAmmo(b, G.key, G.ammo); }   // (У-18, v651 / fix v652-x20)
      } else continue;
      groundItems.splice(i, 1);
      logEvent(b.id+" подобрал "+(G.kind === "kit" ? "кит" : G.kind === "nade" ? NADE[nadeCanonType(G.key)].name : WEAPONS[G.key].name)+(G.from ? " ("+G.from+")" : ""));
      if(G.kind !== "kit") soundEv("sndPickup", b, G.kind === "nade" ? "nade" : "w");   // (v338) звук подбора — только показ
    }
  });
}
// скорость бега по оружию, CS2 (юниты/с): пистолеты 240 (Deagle 230), MAC-10/MP9 240,
// Galil 215, FAMAS 220, AK 215, M4A4 225, AWP 200 (в прицеле 100). Считаем от M4 (=SPEED),
// чтобы средняя скорость команды почти не изменилась
var WSPEED = {UMP:230, MP7:220, P90:230, SSG:230, M4S:225, AUG:220, SG:210, GLOCK:240, USP:240, P250:240, ELITE:240, TEC9:240, FIVE7:240, DEAGLE:230, MAC10:240, MP9:240, GALIL:215, FAMAS:220, AK:215, M4:225, AWP:200};
// (10) нож в руках. (v269) Как у про (88 демок Ancient, tools/measure/plan_bake.py): нож держат тем чаще, чем дальше
// ближайший враг и чем быстрее идут. Доля с ножом при дистанции < 400 / 400–600 / 600–900 / 900–1200 / дальше, px:
// стоит 2 / 4 / 5 / 6 / 23 %, шагом 5 / 9 / 12 / 12 / 44 %, бежит (> 65 px/с) 12,5 / 31 / 49 / 73 / 83 %; в целом 19 % времени
// (у ботов до v269 — 5 %: только длинная пробежка > 450 px, где врага по таймингу быть не может). Бот не знает, где враг на
// самом деле: берёт свою оценку — ближайшее место, где враг может быть по гипотезам знания (не среднее: среднее
// было слишком оптимистичным — с ножом при враге ближе 600 px 18 % против 8 % у про); про кого не знает ничего —
// ближайшая зона, куда тот уже мог дойти (REACH). Жребий один на отрезок «без контакта» (не мерцает). Увидел врага / в бою —
// достаёт оружие (~0,4 с без выстрела)
var KNIFE_D = [400, 600, 900, 1200, Infinity];
var KNIFE_P = {stand: [0.020, 0.038, 0.046, 0.061, 0.227], walk: [0.050, 0.094, 0.116, 0.119, 0.439], run: [0.125, 0.312, 0.489, 0.729, 0.829]};
function knifeEnemyDist(b){
  var K = b.know, g = knowGraph(), best = Infinity, unknown = false;
  bots.forEach(function(e){
    if(e.team === b.team || !e.alive) return;
    var B = K && K.enemies ? K.enemies[e.id] : null, sw = 0, sd = 0;
    if(B && B.hyps) B.hyps.forEach(function(h){ var p = h.type === "held" ? h : (h.zone && g.c[h.zone]); if(!p || !(h.weight > 0)) return; sw += h.weight; sd = Math.min(sd || Infinity, DM.hypot(p.x-b.x, p.y-b.y)); });
    if(sw > 0) best = Math.min(best, sd); else unknown = true;
  });
  if(unknown) for(var j = 0; j < BZ.cent.length; j++) if(reachPossible(b.team, j)){ var d = DM.hypot(BZ.cent[j].x-b.x, BZ.cent[j].y-b.y); if(d < best) best = d; }
  return best;
}
// (v555, владелец 11.11, отметка м300 р3: «дефузит в смоке — T зажимает обойму; не убил, дефуз идёт — идёт резать: два удара спереди — смерть,
// в спину — один; иногда легче сразу пойти резать») T слышит дефуз (≤ 1 с) и дефузящий рядом: магазин пуст / перезарядка / очередь в дым
// кончилась (или он уже вплотную) — нож и к нему (та же задача «сбить дефуз»), в KNIFE_REACH — удар раз в KNIFE_GAP
var KNIFE_REACH = 20, KNIFE_GAP = 64, KNIFE_STAB = 55, KNIFE_BACK = 180, KNIFE_GO = 300;   // проектные: ед. карты, тики, урон (слова владельца: 2 спереди, 1 в спину)
function knifeDefuseTick(b){
  if(b.team !== "T" || !bomb || bomb.state !== "planted" || tick - (b._defuseHeard || -9999) >= TICK_HZ || b._sawEnemy || b.planting) return false;
  // (изоляция, 27.11; аудит C4-D) решение идти с ножом и куда — по знанию этого T (видит дефузера или слышит звук дефуза: tDefusePt);
  // сам удар — физика: того, кто реально дефузит в досягаемости ножа
  var P = tDefusePt(b); if(!P) return false;
  var d = DM.hypot(P.x-b.x, P.y-b.y); if(d > KNIFE_GO) return false;
  if(!(b.ammo <= 0 || b._reloading || !b._spam || d <= 3*KNIFE_REACH)) return false;
  equipmentSetKnife(b, true); b._knDef = P.id || "heard";   // точку «к нему» даёт задача «сбить дефуз» (tBrain, brain-t); очередь в дым снимает её хозяин (smoke-react)
  if(d > KNIFE_REACH) return true;
  var D = bots.filter(function(o){ return o.alive && o.defusing && DM.hypot(o.x-b.x, o.y-b.y) <= KNIFE_REACH; })[0]; if(!D) return true;
  if(tick < (b._stabT || 0)) return true;
  knifeSetStabT(b, tick + KNIFE_GAP);
  var back = D.facing !== undefined && _angOff(DM.atan2(b.y-D.y, b.x-D.x), D.facing) > 2*Math.PI/3;
  applyDamage(b, D, back ? KNIFE_BACK : KNIFE_STAB, "knife", {wkey:"KNIFE_T", reward:1500, note:" (нож"+(back ? ", в спину" : "")+")"});
  knowSound(D, {x:b.x, y:b.y, z:b.z, tick:tick, team:b.team, src:b.id, kind:"hit"});
  return true;
}
function knifeTick(b){
  if(b.alive && roundState === "live" && knifeDefuseTick(b)) return;
  var tExecKnifeBan = b.team === "T" && teamTac && teamTac.T && teamTac.T.phase === "execute" && (
    (b.post && /^(clear|sitehold|bombEscort|trade|coverplant|plantspot)/.test(b.post.tag)) ||
    (SITES[teamTac.T.site] && DM.hypot(b.x - SITES[teamTac.T.site].x, b.y - SITES[teamTac.T.site].y) < 950)
  );
  var ok = b.alive && roundState === "live" && !tExecKnifeBan && (b.state === "patrol" || b.state === "hold") && !b._sawEnemy && !b.planting && !b.defusing &&
           !b.nadeTask && !(bomb && bomb.state === "carried" && bomb.carrier === b) && !(b._fc) && !b._reloading &&
           !(typeof ambOn === "function" && ambOn(b)) && !(b._amb && b._amb.round === roundNum);   // в засаде/заходе нож не достаём
  if(!ok){ b._knU = null; }
  else if(b._knU == null) b._knU = hashRand(roundNum*7919 + tick*13 + b.id.charCodeAt(0)*31 + b.id.length*101);   // жребий на отрезок
  var want = false;
  if(ok){
    var sp = b.curSpeed || 0, row = sp > 65*SPD_K ? KNIFE_P.run : sp >= 15*SPD_K ? KNIFE_P.walk : KNIFE_P.stand;
    var d = knifeEnemyDist(b), pk = 0; for(var i = 0; i < KNIFE_D.length; i++){ if(d < KNIFE_D[i]){ pk = row[i]; break; } }
    want = b._knU < pk;
  }
  if(want && !b._knife){ equipmentSetKnife(b, true); }
  else if(!want && b._knife){ equipmentSetKnife(b, false); equipmentSetDrawUntil(b, tick + Math.round(0.4*TICK_HZ)); }
}
function weaponSpeedMul(b){
  if(b._knife) return 250/225;
  if(!b.weapon) return 1;
  var v = WSPEED[b.weapon.key] || 225, m = v/225;
  if(b.weapon.key === "AWP" && (b._sawEnemy || b.state === "engage" || b.state === "hold")) m *= 0.5; // в прицеле
  return m;
}
function weaponValue(k){ return k ? (WEAPONS[k].tier + (k === "AWP" ? 1.5 : 0) + (k === "AK" ? 0.5 : 0)) : -1; }
// (v334, М60, владелец: «часто подбирают две AWP, хотя лучше АК, если есть деньги на AWP — это для T; для CT почти всегда лучше АК»)
// ценность подбора для этого игрока: вторая AWP у команды — ниже АК; T с деньгами на AWP — АК лучше (AWP купит сам);
// CT — АК выше своей M4 и AWP (кроме снайпера команды без AWP)
function pickValue(b, k){
  var v = weaponValue(k); if(!k) return v;
  if(k === "AWP"){
    var teamAwp = bots.some(function(o){ return o !== b && o.alive && o.team === b.team && o.primary === "AWP"; });
    if(teamAwp) return weaponValue("AK") - 1;
    var ecoSlack = typeof teamNextRoundEcoSlack === "function" ? teamNextRoundEcoSlack(b.team) : 2000;
    var needAwpNext = ecoSlack < 2500 && !teamAwp && ((typeof teamSaving === "function" && teamSaving(b.team)) || (roundState === "ending"));
    if(needAwpNext) return weaponValue("AK") + 1.0;
    if(b.team === "T" && b.money >= WEAPONS.AWP.price) return weaponValue("AK") - 0.5;
    if(b.team === "CT" && !isSniper(b)) return weaponValue("AK") - 0.5;
  }
  if(k === "AK" && b.team === "CT") v += 0.6;
  return v;
}
// AWP с винтовкой в руках берёт только снайпер/мидер — пока у команды есть свой
// живой снайпер или AWP у кого-то; нет — поднимает любой (AWP не бросают)
function awpAllowed(b){
  if(isSniper(b)) return true;   // (v519) AWP — снайперу команды (было: роль «awp» или «мид» — у CT «мид» переходит по расстановке)
  return !bots.some(function(o){ return o.alive && o.team === b.team && o !== b && (o.primary === "AWP" || isSniper(o)); });
}
// (v518a, пак 09.11 п.1; владелец: «оружие заметно лучше — взять без опасного отклонения от позиции», «бомба взорвётся через 6 с …
// у него есть время подобрать», «по пути пропустил калаш, который мог безопасно подобрать») задача ниже подбора — можно сразу; выше —
// отклонение (detourOk, task): цена — сколько крюк до оружия добавит к пути до своей точки задачи
var PICK_ECO_K = 2;   // (v559) проектное число
function pickDetour(b, G){
  if(taskCanSet(b, "pickup")) return true;
  var P = b.post, toG = pathLenTo(b, G.x, G.y), cost = toG;
  if(P){ var back = polyLen(pathPts(G.x, G.y, P.x, P.y, b.z)); cost = toG + back - pathLenTo(b, P.x, P.y); }
  cost = Math.max(0, cost)/SPEED + 0.3;
  if(!detourOk(b, "pickup", cost)) return false;
  detourStart(b, "pickup", "pickup", toG/SPEED + 1.5);
  return true;
}
function pickClaimFree(b, pt){
  if(!b || !pt) return true;
  var cm = MAP._pickClaims;
  if(!cm || cm.m !== matchNum || cm.r !== roundNum) return true;
  var list = cm[b.team] || [];
  for(var i = 0; i < list.length; i++){
    var c = list[i];
    if(!c || c[0] === b.id || c[3] <= tick) continue;
    if(DM.hypot(c[1] - pt.x, c[2] - pt.y) >= 44) continue;
    var ob = bots.filter(function(o){ return o.id === c[0] && o.alive; })[0];
    if(ob && DM.hypot(ob.x - pt.x, ob.y - pt.y) <= DM.hypot(b.x - pt.x, b.y - pt.y) + 90) return false;
  }
  return true;
}
function pickClaimTake(b, pt){
  if(!b || !pt) return;
  if(!MAP._pickClaims || MAP._pickClaims.m !== matchNum || MAP._pickClaims.r !== roundNum) MAP._pickClaims = { m: matchNum, r: roundNum, CT: [], T: [] };
  var list = MAP._pickClaims[b.team] || (MAP._pickClaims[b.team] = []);
  var prev = list.filter(function(c){ return c && c[0] === b.id; })[0];
  if(prev){ prev[1] = pt.x; prev[2] = pt.y; prev[3] = tick + 4*TICK_HZ; }
  else list.push([b.id, pt.x, pt.y, tick + 4*TICK_HZ]);
}
function weaponPickupTick(){
  if((roundState !== "live" && roundState !== "ending")) return;   // (v564, В89) и после конца раунда, до рестарта
  var postEnd = roundState === "ending";
  bots.forEach(function(b){
    if(!b.alive || b.planting || b.defusing) return;
    var clearedPick = false;
    var cur = pickValue(b, b.primary);
    var pSrc = (b.post && b.post.tag === "pickup") ? (b._pickGo || postSrc(b)) : null;
    var postItemStillThere = !!(pSrc && (groundWeapons.some(function(G){ return DM.hypot(G.x-pSrc.x, G.y-pSrc.y) < 40; }) ||
      (postEnd && groundItems.some(function(G){ return DM.hypot(G.x-pSrc.x, G.y-pSrc.y) < 40; }))));
    // оружие уже подобрал кто-то другой — пост "за оружием" снять только при видимости места (без дыма и стены)
    if(b.post && b.post.tag === "pickup" && !postItemStillThere && tick >= (b.blindUntil||0) && hasVision(b.x, b.y, pSrc.x, pSrc.y, visBotZ(b), visFloorAt(pSrc.x, pSrc.y, b.z))){ intentReleaseTask(b); b._pickGo = null; clearedPick = true; }
    // идёт за оружием — держим блок каждый тик: раньше блок жил 1 тик, и через
    // тик пост роли и "за оружием" перебивали друг друга (путь пересчитывался)
    else if(b.post && b.post.tag === "pickup" && b.state === "patrol" && (!b._sawEnemy || postEnd)){
      // но не вечно: дошёл и не поднял (не положено по правилам/не лучше) или
      // идёт дольше 6с — бросить затею, вернуться к своей задаче
      if(!b._pickT || b._pickT.x !== b.post.x || b._pickT.y !== b.post.y) b._pickT = {x:b.post.x, y:b.post.y, t:tick};
      // (v136) раньше таймер сбрасывался при смене цели: два оружия рядом — бот
      // метался между ними и стоял на месте (путь пересчитывался). Общий лимит
      // на "хожу за оружием" — 7с, потом 8с не отвлекается на ганы
      if(!b._pickSince || tick - b._pickSeen > 4) b._pickSince = tick; b._pickSeen = tick;
      // (п.10 владельца 29.10, м1 р4 т24280: m0NESY 3,3 с стоял у края молотова на Mid, и «идёт дольше 6 с» сняло затею за 215 ед. до
      // оружия) ждёт, пока погаснет огонь на пути (tick: fireWait), — это не «иду слишком долго»: сроки на это время стоят
      if(b._fireWaitT != null && tick - b._fireWaitT <= 1){ b._pickT.t++; b._pickSince++; }
      var pickTooLong = tick - b._pickSince > (b._pickSave === roundNum ? 12 : 7)*TICK_HZ;   // (v334) на сейве идёт шагом — дольше
      if((b.atPost && tick - b._pickT.t > TICK_HZ) || tick - b._pickT.t > (b._pickSave === roundNum ? 12 : 6)*TICK_HZ || pickTooLong){ b._pickIgnore = {x:b.post.x, y:b.post.y, round:roundNum}; if(pickTooLong) b._pickBan = tick + 8*TICK_HZ; intentReleaseTask(b); b._pickGo = null; b._pickSince = 0; clearedPick = true; }
      else postKeep(b);   // идёт за оружием — затея ещё идёт (арбитр места)
    }
    // (v378) за оружием шёл, но задача важнее его увела (арбитр места) — помнит, где лежит, и вернётся, когда та кончится
    else if(b._pickGo && b._pickGo.round === roundNum && !(b.post && b.post.tag === "pickup")){
      var PG = b._pickGo;
      if(!groundWeapons.some(function(G){ return DM.hypot(G.x-PG.x, G.y-PG.y) < 40; }) && tick >= (b.blindUntil||0) && inFov(b, PG.x, PG.y) && hasVision(b.x, b.y, PG.x, PG.y, visBotZ(b), visFloorAt(PG.x, PG.y, b.z))) b._pickGo = null;   // (изоляция, I-A) пусто — когда видно в FOV, без дыма и ослепления
      else if(b.state === "patrol" && !b._sawEnemy && !(bomb.state === "carried" && bomb.carrier === b) && !(b.post && b.post.tag === "coverplant") && pickDetour(b, PG) && intentProposeTask(b, {x:PG.x, y:PG.y}, null, true, "pickup", { acceptAction: { kind: "pickAccept", pickGo: {x:PG.x, y:PG.y} } }).ok){
        logEvent(b.id+": возвращаюсь за оружием"); return; }
    }
    // подобрать под ногами
    for(var i=0;i<groundWeapons.length;i++){
      var G = groundWeapons[i];
      if(DM.hypot(G.x-b.baseX, G.y-b.baseY) > 38 || pickValue(b, G.key) <= cur) continue; // 38 ≥ радиуса "дошёл" (34), иначе стоял рядом и не поднимал
      if(G.key === "AWP" && !awpAllowed(b) && cur >= 5) continue; // снайпу — снайперу
      groundWeapons.splice(i, 1);
      if(b.primary && !sellItem(b, b.primary)) groundWeapons.push({key:b.primary, x:b.x, y:b.y, z:b.z, t:tick, from:b.id, ammo:dropPrimAmmo(b)});   // (v334 / У-18 fix v652-x20)
      equipmentSetPrimary(b, G.key); equipmentSetWeapon(b, WEAPONS[G.key]);
      if(b._onPistol) soundSetOnPistol(b, null);
      applyPickupAmmo(b, G.key, G.ammo);   // (У-18, v651 / fix v652-x20) поднятое оружие — с магазином владельца; полный — только если уронить не успели
      b._pickGo = null;
      logEvent(b.id+" подобрал "+WEAPONS[G.key].name+(G.from ? " ("+G.from+")" : ""));
      soundEv("sndPickup", b, "w");   // (v338) звук подбора — только показ
      return;
    }
    // (9) в бою: с пистолетом/ПП, рядом (≤170px) лежит винтовка/AWP убитого, врага
    // сейчас не видно ~0.5с — быстро поднять (как в CS: "подобрал АК и дальше")
    if(clearedPick) return;
    if(!b._sawEnemy && (b.state === "hold" || b.state === "engage" || b.state === "patrol") && tick - (b._lastSawT||0) > 32 &&
       !(bomb.state === "carried" && bomb.carrier === b) && b._fpT !== tick){
      // не срывается ради гана с важной позиции: после планта (ретейк/пост-плант)
      // и когда рядом свежая инфа о враге — только если ган почти под ногами
      var LKf = kvLast(b.team), foeNear = false;
      for(var eF in LKf){ if(tick - LKf[eF].tick < 3*TICK_HZ && DM.hypot(LKf[eF].x-b.x, LKf[eF].y-b.y) < 900){ foeNear = true; break; } }
      // (v518a) после планта — как везде; терпит ли это главная задача — pickDetour (цена по пути), а не «бомба стоит — только под ногами»
      // (v559, В76 ч.2) цель раунда «на следующий закуп» (эко) — винтовка убитого и есть цель: идёт за ней дальше (×PICK_ECO_K, проектное число)
      var gBest = null, gd = (foeNear ? 80 : 170)*(roundGoal(b.team) === "economy" || roundGoal(b.team) === "hero" ? PICK_ECO_K : 1);
      var bFlG = visBotZ(b);
      groundWeapons.forEach(function(G){
        if(pickValue(b, G.key) < cur + 2) return;
        if(G.key === "AWP" && !awpAllowed(b) && cur >= 5) return;
        if(b._pickIgnore && b._pickIgnore.round === roundNum && DM.hypot(G.x-b._pickIgnore.x, G.y-b._pickIgnore.y) < 40) return;
        if(tick < (b.blindUntil || 0)) return;
        var gZ = G.z != null ? G.z : visFloorAt(G.x, G.y, bFlG);
        var dG = DM.hypot(G.x-b.x, G.y-b.y);
        if(dG < gd && (inFov(b, G.x, G.y) || (!foeNear && itemKnown(b.team, G))) && hasVision(b.x, b.y, G.x, G.y, bFlG, gZ)){ gd = dG; gBest = G; } });
      // (этап B, B-10) выйти из боя за оружием — только если арбитр места пустит подбор (было: бой переключался до ответа, при отказе бот
      // оставался «в патруле с ножом» без поста подбора)
      if(gBest && (b.state !== "patrol" || intelEstimate(b.team, gBest.x, gBest.y, 450, 3*TICK_HZ).n > 0) && pickDetour(b, gBest) && taskCanSet(b, "pickup")){
        b._fpT = tick;
        if(b.state !== "patrol"){ intentProposeFight(b, "patrol", "нож"); intentReleaseFight(b, "holdOff", "knife"); engagementSetStateSince(b, tick); }
        if(intentProposeTask(b, {x:gBest.x, y:gBest.y}, null, true, "pickup", { acceptAction: { kind: "pickAccept", pickGo: {x:gBest.x, y:gBest.y} } }).ok){ /* acceptAction */ }
        if(!b._fpV || tick - b._fpV > 5*TICK_HZ){ b._fpV = tick; logEvent(b.id+": в бою — подбираю "+WEAPONS[gBest.key].name); }
        return;
      }
    }
    // сходить за ним: рядом, заметно лучше своего, не в бою, без свежей инфы о враге рядом (в постраунде — свободно, но не в воздухе/на лестнице)
    if(postEnd && (b._climb || (b._pmotion && !b._pmotion.onGround))) return;
    if(!postEnd && (b.state !== "patrol" || b._sawEnemy || (bomb.state === "carried" && bomb.carrier === b))) return;
    // (v518a, пак 09.11 п.1) было: «бомба стоит — не ходить» и отдельная ветка сейва, которую арбитр не пускал (сейв 10 > подбор 3).
    // Теперь одно правило для всех задач: ниже подбора — идёт, как было; выше — если главная задача терпит крюк (pickDetour, ниже)
    var savingNow = !postEnd && b.team === "CT" && teamTac.CT && teamTac.CT.saving;
    if(tick < (b._pdT || 0)) return;   // крюк по пути — не чаще раза в 0,25 с на бота (путь на пару «бот — оружие» — раз за решение)
    if(b.post && b.post.tag === "pickup") return;
    if(!postEnd){
      var LKp = kvLast(b.team), phaseP = taskAlive(b) && b._task.lv >= 7;
      if(!phaseP) for(var eP in LKp){ if(tick - LKp[eP].tick < 3*TICK_HZ && DM.hypot(LKp[eP].x-b.x, LKp[eP].y-b.y) < 1200/MAP.pxUnits) return; }
      var rPick = typeof ctRoleRead === "function" ? ctRoleRead(b) : b.tRole;
      if((rPick === "anchorA" || rPick === "anchorB") && b.primary && WEAPONS[b.primary].tier >= 5 &&
         !groundWeapons.some(function(G){ return (G.key === "AK" || (G.key === "AWP" && awpAllowed(b))) && itemKnown(b.team, G) && DM.hypot(G.x-b.x, G.y-b.y) < 350; })) return;
      if(b._pickBan > tick) return;
    }
    var best = null, bd = postEnd ? 750 : 650;
    groundWeapons.forEach(function(G){
      if(!postEnd && b._pickIgnore && b._pickIgnore.round === roundNum && DM.hypot(G.x-b._pickIgnore.x, G.y-b._pickIgnore.y) < 40) return;
      if(!postEnd && !itemKnown(b.team, G)) return;   // (изоляция, I-A) идёт только за тем, о чём команда знает (видели / своё); в постраунде знает всё на глазах/карте
      if(!pickClaimFree(b, G)) return;
      if(pickValue(b, G.key) < cur + (1) && !(G.key === "AWP" && awpAllowed(b) && pickValue(b, G.key) > cur)) return; // своя AWP — за второй не ходит (раньше шёл и стоял над ней)
      if(G.key === "AWP" && !awpAllowed(b) && cur >= 5) return;
      var d = DM.hypot(G.x-b.x, G.y-b.y);
      if(postEnd && d > 180 && !hasVision(b.x, b.y, G.x, G.y, visBotZ(b), G.z != null ? G.z : visFloorAt(G.x, G.y, b.z)) && !pathPts(b.baseX, b.baseY, G.x, G.y, b.z).length) return;
      if(d < bd){ bd = d; best = G; }
    });
    if(!best && postEnd){
      var bestIt = null, bdIt = 650, N0 = b.nades || {};
      groundItems.forEach(function(G){
        if(b._pickIgnore && b._pickIgnore.round === roundNum && DM.hypot(G.x-b._pickIgnore.x, G.y-b._pickIgnore.y) < 40) return;
        var need = false;
        if(G.kind === "kit") need = (b.team === "CT" && !b.kit);
        else if(G.kind === "nade"){
          var nk = nadeCanonType(G.key), tot = nadeTotalCount(N0);
          need = tot < 4 && (nk === "flash" ? N0.flash < 2 : isFireNade(nk) ? fireNadeCount(N0) < 1 : (N0[nk] || 0) < 1);
        } else if(G.kind === "pistol"){
          need = !!(b.secondary && WEAPONS[G.key] && WEAPONS[b.secondary] && WEAPONS[G.key].tier > WEAPONS[b.secondary].tier);
        }
        if(!need) return;
        var dIt = DM.hypot(G.x-b.x, G.y-b.y);
        if(dIt < bdIt){ bdIt = dIt; bestIt = G; }
      });
      if(bestIt){
        b._pdT = tick + 16;
        if(!intentProposeTask(b, {x:bestIt.x, y:bestIt.y, z:bestIt.z}, null, true, "pickup", { acceptAction: { kind: "pickAccept", pickGo: {x:bestIt.x, y:bestIt.y} } }).ok) return;
        return;
      }
    }
    if(!best) return;
    if(!postEnd){
      if(savingNow && bomb && bomb.state === "planted"){
        var bpPick = typeof ctBombPos === "function" ? ctBombPos() : null;
        if(bpPick && bombDamageAt(best.x, best.y, bpPick) > 0 && bombTimeLeftTicks()/TICK_HZ < 9) return;
      }
      var ziG = typeof bzOf === "function" ? bzOf(best.x, best.y, true, best.z) : -1;
      var belRisk = (ziG >= 0 && typeof beliefCount === "function") ? beliefCount(b.team, [ziG]) : 0;
      var danger = intelEstimate(b.team, best.x, best.y, 450, (savingNow ? 5 : 3)*TICK_HZ).n > 0 || (savingNow && belRisk >= 0.65);
      if(danger) return;
    }
    b._pdT = tick + 16;
    if(!postEnd && !pickDetour(b, best)) return;
    if(!postEnd && !navAt(best.x, best.y, best.z)){
      var naBk = navFloorNear(best.x, best.y, 40, function(a){ return b.z == null || Math.abs(a.z - b.z) <= JUMP_UP; });
      if(naBk){
        var cqBk = navClampInto(naBk, best.x, best.y);
        if(DM.hypot(cqBk.x - best.x, cqBk.y - best.y) > 36){ b._pickIgnore = {x:best.x, y:best.y, round:roundNum}; return; }
      }
    }
    if(intentProposeTask(b, {x:best.x, y:best.y}, null, true, "pickup", {
      acceptAction: {
        kind: "pickAccept",
        claim: {x:best.x, y:best.y},
        pickGo: {x:best.x, y:best.y},
        savingNow: savingNow,
        logTxt: savingNow ? (b.id + ": сейв — по пути подбираю " + WEAPONS[best.key].name) : null
      }
    }).ok){ /* acceptAction */ }
  });
}

// Запись состояния канала. Вызовы выполняются в исходной точке тика.
function equipmentSetDrawUntil(bot, value){
  if(typeof value !== "number" || !isFinite(value) || value < 0) value = 0;
  if(typeof intentConstraintSet === "function") intentConstraintSet(bot, "weaponDraw", value);
  return value;
}
function equipmentSetKnife(bot, value){ return bot._knife = value; }
function equipmentSetSecAmmo(bot, value){ if(typeof value !== "number" || !isFinite(value)) return bot._secAmmo; value = Math.max(0, Math.floor(value)); return bot._secAmmo = value; }
function equipmentSetKit(bot, value){ return bot.kit = value; }
function equipmentSetPrimary(bot, value){ return bot.primary = value; }
function equipmentSetSecondary(bot, value){ return bot.secondary = value; }
function equipmentSetWeapon(bot, value){
  if(value != null && (typeof value !== "object" || !value.key)) return bot.weapon;
  return bot.weapon = value;
}
