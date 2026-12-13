// [хозяева: nadeAim, nadeLaunch, nadeStep] Физика гранаты — ОДИН модуль на полёт гранаты: бросок → дуга → касания → покой → срабатывание.
// История: В2–В3 (21.10.2026, ветка nades-v398) — откачено в v400; возвращено 30.10.2026 («физика гранат», отчёт —
// docs/reports/GRENADE_PHYSICS_IMPLEMENTATION.md) с размером гранаты: касания — кубиком ±R (m3NadeTrace, geometry3d), а не точкой.
// В игре: бросок — throw (nadeSolve → nadeAim, выпуск — nadeLaunch); полёт — damage (nadeStep
// каждый тик); луч — m3NadeTrace (geometry3d); рисование — draw (n.x, n.y, n.z и след — те же точки физики).
// Здесь нет карты и нет рисования: всё, что модуль знает о мире, — функция trace(A, B) (см. nadeStep). Тот же файл
// берут проверки в node (tools/nades/check.js, tools/tests/nade_physics_test.js).
//
// Откуда числа (подробно — docs/reports/NADES.md, «Числа физики», и GRENADE_PHYSICS_IMPLEMENTATION.md):
//  * устройство броска и полёта — исходники CS:GO (weapon_basecsgrenade.cpp: ThrowGrenade; basecsgrenade_projectile.cpp:
//    ResolveFlyCollisionCustom; baseentity: PhysicsToss / PhysicsAddGravityMove; molotov_projectile.cpp); в CS2 так же,
//    кроме вертикали от игрока (прыжок) и задержки вылета — они из демок;
//  * каждое число проверено бросками про (tools/nades/check.js: точка и время разрыва, 75 тыс. бросков) — помечено «демки»;
//    чего в исходниках нет — подогнано по демкам и помечено «проектное число».
// Единицы — как в игре: ед. (inch), секунды; ось z вверх; yaw/pitch — градусы как в демке (pitch вниз = +).
(function (root) {
  'use strict';
  var P = {
    TICK: 64,              // тиков в секунду (CS2, демки)
    GRAV: 320,             // ед/с²: sv_gravity 800 × гравитация гранаты 0,4 (исходники; демки подтверждают — NADES.md)
    SPEED: 675,            // скорость броска: throw velocity 750 × 0,9 (исходники; демки подтверждают)
    STR_MIN: 0.3,          // сила: скорость × (0,3 + 0,7 × strength); strength 1 — ЛКМ, 0,5 — обе, 0 — ПКМ
    PVEL: 1.25,            // коэффициент наследования скорости игрока по горизонтали X, Y (Source 2)
    GRAV_P: 800,           // sv_gravity игрока (прыжок и полёт игрока до выпуска гранаты)
    JUMP_V: 301.993,       // sv_jump_impulse: начальная вертикальная скорость прыжка
    JUMP_SPAWN: 6.68,      // тиков от +jump до выпуска гранаты (CS2 subtick windup ≈ 104 мс)
    JUMP_Z: 273.1,         // CS2 Jump-Throw Consistency: вертикальная прибавка в восходящем прыжке (PVEL × (JUMP_V − GRAV_P·6.68/64))
                           // на склонах (на земле) и при падении (vz <= 0) CS2 даёт 0
    AIR_VZ: 60,            // порог восходящей вертикальной скорости прыжка (на скатах/при падении <= 0 или o.air=false → 0)
    EYE: 64.06, EYE_DUCK: 46.04,   // высота глаз от ног: стоя / присев (CS2; демки: 63)
    SRC_DZ: 12,            // рука ниже глаз на 12 × (1 − strength) (исходники: vecSrc.z += strength·12 − 12)
    SRC_FWD: 22, SRC_BACK: 6,      // точка вылета: луч от глаз вперёд на 22, граната — на 6 ближе (≈ 16 перед глазами)
    PITCH_LIFT: 10,        // наклон поднимается на (90 − |pitch|) × 10/90 (исходники)
    ELAST: 0.45,           // упругость гранаты (исходники; демки 0,44–0,49); отскок: v ← (v − 2(v·n)n) × elast
    ELAST_HI_V: 690,       // порог скорости удара о пол (u/s), выше которого крутой удар гасится (CS2 DESIGN.md)
    ELAST_HI_COS: 0.5,     // минимальный cos угла к нормали (|v·n|/|v| > 0.5): el = ELAST * (1.5 - cos)
    STOP_V: 30,            // медленнее 30 ед/с после удара — остановилась (на полу) / прилипла (о стену); демки 29–37
    FLOOR_NZ: 0.7,         // «пол» — нормаль круче 0,7 вверх
    FUSE: { flash: 1.627, he: 1.627 }, // запал от вылета, с (демки: 104,15 тика полёта; разрыв через 110–111 тиков после броска)
    MOLLY_NZ: 0.866,       // молотов рвётся о пол не круче 30° (weapon_molotov_maxdetonateslope 30)
    MOLLY_MAX: 2.0,        // молотов, не коснувшийся пола, рвётся в воздухе через 2 с (molotov_throw_detonate_time)
    SPAWN: 6.3,            // тиков от weapon_fire до вылета (демки: 110,4 − 104,15; молотов в воздухе — через 135–136 ≈ 6 + 2 с)
    R: 2,                  // полуразмер гранаты (кубик ±2 ед.): исходники CS:GO (ThrowGrenade — TraceHull ±2 от глаз к руке; снаряд —
                           // размер ±2); демки: см. GRENADE_PHYSICS_IMPLEMENTATION.md (сравнение R 0 / 2 на бросках про)
    PUSH: 0.05,            // после удара граната отодвигается от поверхности на столько (ед.)
    MAXT: 25,              // дольше не считаем (смок, который всё катится)
  };

  var D2R = Math.PI / 180;

  // Подъём игрока при одновременном +jump за время windup (tauJ) с проверкой потолка.
  function nadeJumpState(o, trace) {
    var pv = o.vel || [0, 0, 0];
    var spJ = (o.spawn !== undefined && o.spawn > 0) ? Math.min(o.spawn, P.JUMP_SPAWN) : P.JUMP_SPAWN;
    var tauJ = spJ / P.TICK;
    var dz = P.JUMP_V * tauJ - 0.5 * P.GRAV_P * tauJ * tauJ;
    if (trace && dz > 0) {
      var eyeZ = o.pos[2] + (o.duck ? P.EYE_DUCK : P.EYE);
      var hc = trace([o.pos[0], o.pos[1], eyeZ], [o.pos[0], o.pos[1], eyeZ + dz], 4);
      if (hc && hc.n && hc.n[2] < -0.5 && hc.f < 1) dz = Math.max(0, dz * hc.f);
    }
    return {
      pos: [o.pos[0], o.pos[1], o.pos[2] + dz],
      vel: [pv[0], pv[1], P.JUMP_V - P.GRAV_P * tauJ]
    };
  }

  // Бросок: откуда и с какой скоростью вылетает граната.
  // o: {pos:[x,y,z] ноги, yaw, pitch, duck, vel:[vx,vy,vz] игрока, strength 0..1, jump?:bool, air?:bool, spawn?:тики};
  function nadeLaunch(o, trace) {
    var pos = o.pos, pv = o.vel || [0, 0, 0];
    var isJump = !!o.jump;
    if (isJump) {
      var js = nadeJumpState(o, trace);
      pos = js.pos; pv = js.vel;
    }
    var s = Math.max(0, Math.min(1, o.strength));
    var pit = o.pitch; if (pit > 90) pit -= 360; else if (pit < -90) pit += 360;
    pit -= (90 - Math.abs(pit)) * P.PITCH_LIFT / 90;
    var cp = DM.cos(pit * D2R), yw = o.yaw * D2R;
    var f = [cp * DM.cos(yw), cp * DM.sin(yw), -DM.sin(pit * D2R)];
    var eye = [pos[0], pos[1], pos[2] + (o.duck ? P.EYE_DUCK : P.EYE) + P.SRC_DZ * (s - 1)];
    var end = [eye[0] + f[0] * P.SRC_FWD, eye[1] + f[1] * P.SRC_FWD, eye[2] + f[2] * P.SRC_FWD];
    var h = trace ? trace(eye, end, P.R) : null, k = (h ? P.SRC_FWD * h.f : P.SRC_FWD) - P.SRC_BACK;
    if (k < 0) k = 0;
    var p = [eye[0] + f[0] * k, eye[1] + f[1] * k, eye[2] + f[2] * k];
    var sp = P.SPEED * (P.STR_MIN + (1 - P.STR_MIN) * s);
    var vzp = isJump ? (pv[2] * P.PVEL) : (o.air !== false && pv[2] > P.AIR_VZ) ? P.JUMP_Z : 0;
    var v = [f[0] * sp + pv[0] * P.PVEL, f[1] * sp + pv[1] * P.PVEL, f[2] * sp + vzp];
    return { p: p, v: v };
  }

  // Состояние гранаты в полёте и один тик полёта (игра зовёт nadeStep каждый тик, nadeFly — весь полёт сразу).
  // type: smoke | flash | he | molotov (в игре — molly). trace(A, B) → null (чисто) или {f: доля пути 0..1, n: [nx,ny,nz]
  // нормаль навстречу полёту, sky: bool}. st.how после разрыва: fuse | floor | air | stop | lost | maxt.
  function nadeState(type, p, v) {
    return { type: type, molly: type === 'molotov' || type === 'molly' || type === 'inc' || type === 'incgrenade' || type === 'weapon_incgrenade' || type === 'incendiary' || type === 'weapon_molotov',
             p: p.slice(), v: v.slice(), t: 0, rest: false, bounces: [], how: null };
  }
  function nadeStep(st, trace) {
    var dt = 1 / P.TICK, fuse = P.FUSE[st.type], p = st.p, v = st.v;
    // запал — до шага: граната рвётся там, где она есть в этот тик
    if (fuse !== undefined && st.t >= fuse - 1e-9) return (st.how = 'fuse');
    if (st.molly && st.t >= P.MOLLY_MAX - 1e-9) {
      // разрыв в воздухе: огонь падает на пол под гранатой (inferno_startburn — на полу)
      var hd = trace(p, [p[0], p[1], p[2] - 2000], P.R);
      if (hd) st.p = [p[0], p[1], p[2] - 2000 * hd.f];
      return (st.how = 'air');
    }
    if (st.type === 'smoke' && st.rest) return (st.how = 'stop');
    if (st.rest) { st.t += dt; return st.t >= P.MAXT ? (st.how = 'maxt') : null; }
    // ход с гравитацией: средняя скорость за тик (PhysicsAddGravityMove)
    var vz1 = v[2] - P.GRAV * dt;
    var mv = [v[0] * dt, v[1] * dt, (v[2] + vz1) / 2 * dt];
    v[2] = vz1;
    var frac = 1, guard = 0;
    while (frac > 1e-6 && guard++ < 4) {
      var B = [p[0] + mv[0] * frac, p[1] + mv[1] * frac, p[2] + mv[2] * frac];
      var h = trace(p, B, P.R);
      if (!h) { p = B; break; }
      var v0 = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]);
      var f = Math.max(0, h.f);
      p = [p[0] + (B[0] - p[0]) * f + h.n[0] * P.PUSH, p[1] + (B[1] - p[1]) * f + h.n[1] * P.PUSH, p[2] + (B[2] - p[2]) * f + h.n[2] * P.PUSH];
      var floor = h.n[2] > P.FLOOR_NZ;
      // касание — для проверок и разбора: где, что (пол / стена), нормаль, скорость до и после, когда (с от вылета)
      var hit = [p[0], p[1], p[2], h.sky ? 'sky' : floor ? 'floor' : 'wall', h.n[0], h.n[1], h.n[2], v0, 0, st.t + dt * (1 - frac + frac * f)];
      st.bounces.push(hit);
      if (st.molly && !h.sky && h.n[2] >= P.MOLLY_NZ) { st.p = p; st.v = v; st.t += dt * (1 - frac + frac * f); return (st.how = 'floor'); }
      // отскок (ResolveFlyCollisionCustom): отражение × упругость
      // (демки: отдельная упругость вдоль поверхности 0,41–0,43 и по материалу 0,9–1,0 ничего не дают — одна на всё)
      var dn = v[0] * h.n[0] + v[1] * h.n[1] + v[2] * h.n[2];
      var avn = Math.abs(dn);
      var el = P.ELAST;
      if (floor && v0 > P.ELAST_HI_V && v0 > 1e-6) {
        var cosA = avn / v0;
        if (cosA > P.ELAST_HI_COS) el = P.ELAST * (1.5 - cosA);
      }
      v = [(v[0] - 2 * dn * h.n[0]) * el, (v[1] - 2 * dn * h.n[1]) * el, (v[2] - 2 * dn * h.n[2]) * el];
      var sp2 = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
      hit[8] = Math.sqrt(sp2);
      if (sp2 < P.STOP_V * P.STOP_V) {
        hit[8] = 0;
        v = [0, 0, 0];
        if (floor) st.rest = true;
        break;
      }
      frac = frac * (1 - f);        // остаток хода в этот тик доигрывается с новой скоростью
      mv = [v[0] * dt, v[1] * dt, v[2] * dt];
    }
    st.p = p; st.v = v; st.t += dt;
    if (p[2] < -20000) return (st.how = 'lost');
    if (st.t >= P.MAXT) return (st.how = 'maxt');
    return null;
  }
  // Полёт до разрыва целиком. opt: {path: true — точки по тикам}.
  // Ответ: {det: [x,y,z], t: с от вылета, how, bounces: [[x,y,z,'floor'|'wall'|'sky', nx,ny,nz, |v| до, |v| после, t]], path}
  function nadeFly(type, p, v, trace, opt) {
    var st = nadeState(type, p, v), path = opt && opt.path ? [st.p.slice()] : null;
    while (!nadeStep(st, trace)) if (path) path.push(st.p.slice());
    return { det: st.p.slice(), t: st.t, how: st.how, bounces: st.bounces, path: path };
  }

  // Сдвиг состояния игрока (weapon_fire) на время задержки вылета гранаты (spawn тиков).
  function nadeSpawnState(o) {
    var spawn = o.spawn !== undefined ? o.spawn : P.SPAWN;
    if (!spawn) return o;
    var tau = spawn / P.TICK, pv = o.vel || [0, 0, 0];
    if (o.jump) {
      return Object.assign({}, o, { pos: [o.pos[0] + pv[0] * tau, o.pos[1] + pv[1] * tau, o.pos[2]] });
    }
    var air = o.air !== undefined ? !!o.air : Math.abs(pv[2]) > P.AIR_VZ;
    var dz = air ? (pv[2] * tau - 0.5 * P.GRAV_P * tau * tau) : 0;
    var vz = air ? (pv[2] - P.GRAV_P * tau) : pv[2];
    return Object.assign({}, o, {
      pos: [o.pos[0] + pv[0] * tau, o.pos[1] + pv[1] * tau, o.pos[2] + dz],
      vel: [pv[0], pv[1], vz],
      spawn: 0
    });
  }

  // Бросок целиком: o — как у nadeLaunch (+ type); ответ nadeFly + t от weapon_fire (с учётом задержки вылета)
  function nadeThrow(o, trace, opt) {
    var spawn = o.spawn !== undefined ? o.spawn : P.SPAWN;
    var L = nadeLaunch(nadeSpawnState(o), trace);
    var r = nadeFly(o.type, L.p, L.v, trace, opt);
    r.tFire = r.t + spawn / P.TICK;
    r.p0 = L.p; r.v0 = L.v;
    return r;
  }

  // Как кинуть, чтобы граната разорвалась у цели (бот целится так, как целился бы человек: поворот на цель, наклон и сила).
  // from — ноги [X, Y, Z]; aim — точка [X, Y, Z] (смок / молотов — пол у цели; флешка / HE — над целью); o: {duck, vel, noJump, wz, wide, guess, guessOk, levels, levelTol}.
  // Перебор: наклон от −75° до +45° шагом AIM_STEP при каждой силе (ЛКМ, обе, ПКМ), каждый — настоящим полётом (nadeThrow:
  // стены, отскоки, запал, качение); лучший — уточняется наклоном. Не вышло ближе AIM_JUMP_IF — то же с прыжком на бинде
  // (так про кидают дальние смоки); и всё ещё мимо — поворот в сторону на AIM_YAW (В4: «с разбега» удалено — разбег только у
  // записанных лайнапов, и бот его делает сам, 380: nadeRecTick)
  // (обход края, отскок от стены). Ответ — лучший бросок {yaw, pitch, strength, jump, det, t, how, err: ед. по горизонтали,
  // dz, bounces}; null — только если цель на месте бросающего.
  // o.wide (лайнап набора, физика гранат 30.10) — поворот вбок чаще (AIM_YAW_WIDE) и при всех силах: место лайнапа — среднее мест
  // про (±60 ед.), прицел «прямо на цель» оттуда часто не тот; на лайнапах набора доля ≤ 32 ед. 38 → 45 %, решение ≈ 0,1 с (одно на
  // лайнап — кэш, 380). Своя граната — как раньше (быстрее)
  var AIM_STEP = 4, AIM_FINE = [2, 1, 0.5], AIM_JUMP_IF = 48, AIM_YAW = [-3, 3, -7, 7, -12, 12];   // градусы, ед. — проектные числа (скорость ≈ 10 мс на бросок)
  var AIM_YAW_WIDE = [-1, 1, -2, 2, -3, 3, -4, 4, -6, 6, -9, 9, -12, 12];   // градусы — проектные числа
  var AIM_LEVEL_MISS = 10000;   // ед.: «не тот этаж» всегда хуже нужного этажа (не порог, а порядок выбора)
  var AIM_WALL_PEN = 60;   // (v560) ед. к ошибке за каждое касание стены / потолка до разрыва — проектное число
  var AIM_LOCAL_YAW = 3, AIM_LOCAL_PIT = 4;   // градусы — проектные числа (уточнение у готового броска, o.guess)
  var AIM_FAST_NEAR = 160, AIM_FAST_N = 6;   // ед., штук — проектные числа (≈ 40 полётов на подбор смока)
  // ед.: «то же место» для смока — порог совпадения физики с про (NADES.md). Пробовал 80 (разброс одного лайнапа у самих про — до 23–79 ед.):
  // смоки лайнапов быстрее про на 0,3–0,7 с, но медиана промаха 5 → 22 px, в 32 ед. — 45 → 18 из 54 (Ancient): не взято
  var AIM_SAME = 32;
  // с, ед.: 99 % смоков про летят не дольше 8,1 с (throws.json: Mirage 8,06, Ancient 8,13; 11 тыс. смоков на карту); 90 % бросков одного
  // лайнапа у про — в 23–79 ед. (NADES.md)
  var AIM_SLOW = 8.1, AIM_SAME_PRO = 80;
  var AIM_BANK = 40;   // ° — поворот перебора «своя граната не долетает» (проектное число: перебор прогона 152 — найденные до ± 36°)
  var AIM_ROBUST_N = 16;   // штук — сколько бросков проверить на устойчивость (проектное число: ≤ 64 полёта)
  function nadeAim(type, from, aim, trace, o) {
    o = o || {};
    var dx = aim[0] - from[0], dy = aim[1] - from[1];
    if (DM.hypot(dx, dy) < 1) return null;
    var yaw0 = DM.atan2(dy, dx) / D2R, yaw = yaw0, best = null;
    var vel = o.vel, traceCut = o.traceCut || null, _cut = false;
    function isCut(){ if(_cut) return true; if(traceCut && traceCut()){ _cut = true; return true; } return false; }
    function score(r) {
      // (физика гранат, 30.10) ошибка — по месту в 3D (высота — с весом o.wz, по умолчанию 1): раньше высота шла с весом 0,5 и
      // смок «на крышу над целью» выигрывал у смока на пол цели рядом
      var exy = DM.hypot(r.det[0] - aim[0], r.det[1] - aim[1]), dz = r.det[2] - aim[2], sc = DM.hypot(exy, dz * (o.wz != null ? o.wz : 1));
      // (30.10, этаж) o.levels — высоты полов у цели: граната должна сработать на одном из них (± o.levelTol), иначе бросок «не тот
      // этаж / крыша» — хуже любого броска на нужный этаж (+ AIM_LEVEL_MISS к ошибке); levelOk — в ответе
      var lvOk = !o.levels || o.levels.some(function (z) { return Math.abs(r.det[2] - z) <= o.levelTol; });
      if (!lvOk) sc += AIM_LEVEL_MISS;
      // (v560, В91, разбор владельца 11.11: «промазал простым смоком, гранаты часто во что-то врезаются») каждое касание стены / потолка до
      // разрыва — к ошибке AIM_WALL_PEN: бросок «круто вверх, 5 отскоков от навеса T Spawn» по расчёту ложился в 27 ед., а настоящий вылет —
      // в T Spawn (отскоки неустойчивы: малейшая разница — и граната в другом месте). Пол (качение) — не штраф
      var nw = 0; for (var bi = 0; bi < r.bounces.length; bi++) if (r.bounces[bi][3] !== 'floor') nw++;
      sc += nw * AIM_WALL_PEN;
      return { exy: exy, dz: dz, sc: sc, lvOk: lvOk };
    }
    function tryOne(pitch, s, jump) {
      var r = nadeThrow({ type: type, pos: from, yaw: yaw, pitch: pitch, strength: s, duck: o.duck, vel: vel, jump: jump, spawn: o.spawn || 0 }, trace);
      var Q = score(r), exy = Q.exy, dz = Q.dz, sc = Q.sc, lvOk = Q.lvOk;
      if (pool && sc <= ROB_OK) pool.push({ yaw: yaw, pitch: pitch, s: s, jump: !!jump, t: r.t, sc: sc });
      var ceil = r.bounces.some(function (q) { return q[3] === 'wall' && q[6] < -0.5; });
      if (!ceil && sc <= (o.need || AIM_SAME_PRO) && (!clean || sc < clean.sc)) clean = { yaw: yaw, pitch: pitch, s: s, jump: !!jump, t: r.t, sc: sc };
      // (тактика 30.10) смок: из бросков, что ложатся в «то же место» (≤ AIM_SAME), — самый быстрый. Раньше брался самый точный, а
      // точнее всех ложится крутая «свеча» без качения: на ровном полу 600 ед. — 4,9 с вместо 2,0 с, 1200 ед. — 7,6 с (опыт
      // tools/nades/smoke_time.js); точность внутри 32 ед. смоку не нужна (радиус дыма ≈ 144 ед.). Флешка / HE рвутся по запалу — им
      // время всё равно; молотов — как было
      var fast = type === 'smoke' && best && sc <= AIM_SAME && best.sc <= AIM_SAME;
      // самый быстрый смок в пределах разброса про (AIM_SAME_PRO) — запасной ответ, если лучший в AIM_SAME дольше AIM_SLOW (см. ниже)
      if (type === 'smoke' && sc <= AIM_SAME_PRO && (!alt || r.t < alt.t)) alt = { pitch: pitch, s: s, jump: !!jump, yaw: yaw, t: r.t };
      if (!best || (fast ? r.t < best.t : sc < best.sc)) best = { yaw: yaw, pitch: pitch, strength: s, jump: !!jump, det: r.det, t: r.t, how: r.how, err: exy, dz: dz,
                                          e3: sc, levelOk: lvOk, bounces: r.bounces.length, land: r.bounces.length ? r.bounces[0].slice(0, 3) : r.det, sc: sc, ceil: ceil };
      if (coarse) coarse.push({ pitch: pitch, s: s, jump: !!jump, t: r.t, sc: sc });
      return sc;
    }
    // (тактика 30.10) смок: сетка наклонов в 4° у пологих бросков почти никогда не попадает в 32 ед. (качение чувствительно к наклону), и
    // лучшей оставалась «свеча». Уточнение — у самых быстрых бросков сетки, что легли не дальше AIM_FAST_NEAR (до AIM_FAST_N штук):
    // наклон ±2, ±1, ±0,5° к лучшему из них; попал в AIM_SAME — он быстрее и становится ответом (tryOne)
    var coarse = type === 'smoke' ? [] : null, alt = null;
    // (тактика 30.10) смок, который и в AIM_SAME ложится только «свечой» дольше AIM_SLOW (так долго у про не летает 99 % смоков), — берётся
    // самый быстрый из легших в разброс самих про (AIM_SAME_PRO): игрок кинул бы так. Ответ — тем же tryOne (с полями лучшего)
    // (v501) устойчивость: o.robust = [поворот, наклон], ° — разброс прицела про (throw: NADE_ROBUST_Q, квантиль NADE_AIM_SCATTER). Бросок
    // устойчив, если и со сдвигом прицела на столько в каждую сторону смок ложится в разброс про (AIM_SAME_PRO). Выбранный неустойчив —
    // берётся первый устойчивый из легших в AIM_SAME_PRO (сначала в AIM_SAME, по времени полёта; не дольше выбранного или AIM_SLOW);
    // устойчивых нет — выбранный. Прогон 150: смоки с подбором ≤ 32 ед. — 20–23 % легли дальше 60 px (разброс на отскоках «на лезвии»:
    // Mirage, B Apps → B, сдвиг на 0,5° — 22 → 300 ед.)
    // (v505) и своя граната любого типа (o.need — порог «долетит», 380): устойчива, если со сдвигом прицела ложится в тот же порог; из
    // кандидатов — сначала точнее (не смок). Сцена v504 (свои броски отказов прогона 152): молотов / HE с подбором ≤ 100 ед. после
    // разброса прицела — до 500–1200 px от цели
    // (00_PLAN п.25, 05.11) и молотов лайнапа: на границе MOLLY_MAX (2 с) со сдвигом прицела летит дольше и рвётся в воздухе (не на полу
    // цели — «не тот этаж», неустойчив) — подбор берёт другой бросок
    var isFire = type === 'molly' || type === 'molotov' || type === 'inc' || type === 'incgrenade';
    var pool = o.robust && (type === 'smoke' || isFire || o.need) ? [] : null, ROB_OK = type === 'smoke' ? AIM_SAME_PRO : (o.need || AIM_SAME_PRO);
    function steady(c) {
      var dY = o.robust[0], dP = o.robust[1];
      return [[dY, 0], [-dY, 0], [0, dP], [0, -dP]].every(function (d) {
        var r = nadeThrow({ type: type, pos: from, yaw: c.yaw + d[0], pitch: c.pitch + d[1], strength: c.s, duck: o.duck, vel: vel, jump: c.jump, spawn: o.spawn || 0 }, trace);
        return score(r).sc <= ROB_OK; });
    }
    function forceBest(c) { var keep = AIM_SAME, pl = pool; AIM_SAME = -1; pool = null; yaw = c.yaw; best = null; tryOne(c.pitch, c.s, c.jump); AIM_SAME = keep; pool = pl; }
    // (00_PLAN п.20, 05.11: HE «под ноги» — дуга задела потолок в ~90 ед. перед бойцом и докатилась до цели) из бросков, что ложатся в
    // порог «долетит» (o.need, иначе разброс про), — сначала без касания потолка; через потолок — только если других нет
    var clean = null;
    function finish() {
      if (!best) return null;
      if (best && best.ceil && clean && type !== 'smoke' && !isCut()) forceBest(clean);
      if (type === 'smoke' && best && alt && best.t > AIM_SLOW && alt.t < best.t && !isCut()) forceBest(alt);
      if (pool && best && pool.length && !isCut() && !steady({ yaw: best.yaw, pitch: best.pitch, s: best.strength, jump: best.jump })) {
        var tMax = Math.max(best.t, AIM_SLOW), seen = {}, n = 0, pick = null;
        var C = type === 'smoke' ? pool.filter(function (c) { return c.t <= tMax; }).sort(function (a, b) { return ((a.sc > AIM_SAME ? 1 : 0) - (b.sc > AIM_SAME ? 1 : 0)) || a.t - b.t; })
              : pool.slice().sort(function (a, b) { return a.sc - b.sc; });
        for (var i = 0; i < C.length && n < AIM_ROBUST_N && !pick; i++) {
          if (isCut()) break;
          var c = C[i], key = c.yaw.toFixed(1) + '|' + c.pitch.toFixed(1) + '|' + c.s + '|' + c.jump;
          if (seen[key]) continue; seen[key] = 1; n++;
          if (steady(c)) pick = c;
        }
        if (pick && !isCut()) forceBest(pick);
      }
      delete best.sc; delete best.ceil; if (_cut) best._budgetCut = true; return best;
    }
    function refineFast() {
      if (!coarse || !best || !coarse.length || isCut()) return;
      var C = coarse.filter(function (c) { return c.t < best.t && c.sc <= AIM_FAST_NEAR; }).sort(function (a, b) { return a.t - b.t; }).slice(0, AIM_FAST_N);
      coarse = null;   // уточнение — один раз
      C.forEach(function (c) {
        if (isCut()) return;
        var cur = c.pitch, csc = c.sc;
        AIM_FINE.forEach(function (st) { [-st, st].forEach(function (dp) { if (isCut()) return; var q = tryOne(cur + dp, c.s, c.jump); if (q < csc) { csc = q; cur += dp; } }); });
      });
    }
    function search(jump) {
      [1, 0.5, 0].forEach(function (s) { for (var pt = -75; pt <= 45; pt += AIM_STEP) { if (isCut()) return; tryOne(pt, s, jump); } });
      if (isCut() || !best) return;
      AIM_FINE.forEach(function (st) {
        var b0 = best;
        if (!b0 || b0.jump !== !!jump || isCut()) return;
        [-st, st].forEach(function (dp) { if (!isCut()) tryOne(b0.pitch + dp, b0.strength, jump); });
      });
      refineFast();
    }
    // (физика гранат, 30.10) o.guess — готовый бросок из соседней точки (лайнап: решение для точки лайнапа): сначала уточняется рядом с
    // ним — поворот ±AIM_LOCAL_YAW, наклон ±AIM_LOCAL_PIT шагом 0,5° при той же силе и прыжке (≈ 0,2 тыс. полётов вместо ≈ 2–6 тыс.);
    // вышло не хуже o.guessOk — это и есть ответ, иначе — полный перебор (он может только улучшить найденное)
    if (o.guess) {
      var g = o.guess, locY = vel ? 2 : AIM_LOCAL_YAW, locP = vel ? 3 : AIM_LOCAL_PIT, locStep = vel ? 1 : 0.5;
      if (g.exact) {
        yaw = g.yaw;
        tryOne(g.pitch, g.strength, g.jump);
        yaw = yaw0;
        if (best && best.sc <= (o.guessOk != null ? o.guessOk : AIM_JUMP_IF)) return finish();
      }
      for (var gy = -locY; gy <= locY + 1e-9; gy += locStep) { yaw = g.yaw + gy;
        for (var gp = -locP; gp <= locP + 1e-9; gp += locStep) { if (isCut()) break; tryOne(g.pitch + gp, g.strength, g.jump); } if (isCut()) break; }
      yaw = yaw0;
      if (isCut() || o.guessOnly || (best && best.sc <= (o.guessOk != null ? o.guessOk : AIM_JUMP_IF))) return finish();
    }
    search(false);
    // (тактика 30.10) смок — и в прыжке, даже если без прыжка попал: дальний смок про кидают в прыжке — он ниже и быстрее «свечи» (из
    // попавших в AIM_SAME берётся самый быстрый, tryOne)
    if (!isCut() && (!best || best.sc > AIM_JUMP_IF || (type === 'smoke' && best.sc <= AIM_SAME)) && !o.noJump) { if (type === 'smoke') coarse = []; search(true); }
    // (тактика 30.10) лайнап смока (o.wide; решение одно на лайнап — кэш, 380) попал — ещё поворот вбок ради более быстрого броска: у про
    // дальние смоки часто — пологий бросок в прыжке с отскоком от стены на 1–3° в сторону от цели (Ancient «First Lane»: про 5,2–5,5 с,
    // прямо на цель — только «свеча» 10,8 с). ЛКМ (у про 86–90 % совпавших бросков — NADES.md), с прыжком и без; уточнение — refineFast
    if (!isCut() && type === 'smoke' && o.wide && best && best.sc <= AIM_SAME) AIM_YAW_WIDE.forEach(function (dy_) {
      if (isCut()) return;
      yaw = yaw0 + dy_; coarse = [];
      [false, true].forEach(function (jb) { if (jb && o.noJump) return; for (var pt = -75; pt <= 45; pt += AIM_STEP) { if (isCut()) return; tryOne(pt, 1, jb); } });
      refineFast();
    });
    if (!best) return null;
    yaw = best.yaw;
    // всё ещё мимо — поворот чуть в сторону (обойти край стены, отскок от стены), наклон — шагом вдвое крупнее
    if (!isCut() && best.sc > AIM_JUMP_IF) (o.wide ? AIM_YAW_WIDE : AIM_YAW).forEach(function (dy_) {
      if (isCut()) return;
      yaw = yaw0 + dy_;
      if (o.wide) { var jb = best.jump; [1, 0.5, 0].forEach(function (s) { for (var pt = -75; pt <= 45; pt += AIM_STEP) { if (isCut()) return; tryOne(pt, s, jb); } }); }
      else for (var pt = -75; pt <= 45; pt += 2 * AIM_STEP) { if (isCut()) return; tryOne(pt, best.strength, best.jump); }
    });
    yaw = best.yaw;
    if (!isCut() && best.yaw !== yaw0) AIM_FINE.forEach(function (st) { var b0 = best; [-st, st].forEach(function (dp) { if (!isCut()) tryOne(b0.pitch + dp, b0.strength, b0.jump); }); });
    // (v500) смок, который ложится только «свечой» дольше AIM_SLOW, — и поворот вбок (AIM_YAW_WIDE) ради быстрого броска в разброс про
    // (AIM_SAME_PRO, ответ — finish). Раньше поворот перебирался только у лайнапа (o.wide) или если мимо: прогон 149, Mirage — смок T
    // «под плант» из B Apps в точку B: подбор 11,2 с (73 ед.), а в 80 ед. есть бросок 5,4 с поворотом на 4° (tools/nades, перебор
    // ± 30° шагом 1°); такие смоки — 116 из 1568 смоков Mirage > 8,1 с, предсказание подбора = полёт в игре
    // (v502) своя граната всё ещё дальше порога игры (o.need, 380: nadeAimLimit) — поворот шире (± AIM_BANK, шагом 4°, у лучшего ± 2°: броски от
    // стены и в обход угла) на полной силе (перебор прогона 152: все найденные — сила 1), наклон шагом AIM_STEP, затем уточнение
    // наклона у лучшего. Прогон 152: из отказов «не долетит» подбор пропускал бросок в 13 / 7 из 120 (Mirage / Ancient; перебор ± 40°)
    if (!isCut() && o.need && best.sc > o.need) {
      var bankStepY = vel ? 6 : 4, bankStepP = vel ? 6 : AIM_STEP;
      for (var by = -AIM_BANK; by <= AIM_BANK; by += bankStepY) { if (by === 0) continue; if (isCut()) break; yaw = yaw0 + by;
        for (var pt = -75; pt <= 45; pt += bankStepP) { if (isCut()) break; tryOne(pt, 1, best.jump); } }
      var yb = best.yaw, pb = best.pitch; if (!isCut()) [-2, 2].forEach(function (d) { yaw = yb + d; for (var q = -8; q <= 8; q += 2) { if (isCut()) break; tryOne(pb + q, 1, best.jump); } });
      yaw = best.yaw;
      if (!isCut()) AIM_FINE.forEach(function (st) { var b0 = best; [-st, st].forEach(function (dp) { if (!isCut()) tryOne(b0.pitch + dp, b0.strength, b0.jump); }); });
    }
    if (!isCut() && type === 'smoke' && best.t > AIM_SLOW && !(alt && alt.t <= AIM_SLOW)) {
      AIM_YAW_WIDE.forEach(function (dy_) {
        if (isCut()) return;
        yaw = yaw0 + dy_; coarse = [];
        [false, true].forEach(function (jb) { if (jb && o.noJump) return; for (var pt = -75; pt <= 45; pt += AIM_STEP) { if (isCut()) return; tryOne(pt, 1, jb); } });
        refineFast();
      });
      yaw = best.yaw;
    }
    return finish();
  }

  // Интегрирование скорости игрока применяется и при подготовке броска, и при исполнении навигации.
  function playerHorizontalVelocity(vx, vy, dirX, dirY, speed, ground, crouch, dt, accelerationSpeed = speed) {
    var carried = 0;
    if (ground) {
      var before = DM.hypot(vx, vy);
      carried = before > 0.1 ? Math.max(0, before - Math.max(80, before)*5.2*dt) : 0;
      var scale = carried > 0 ? carried/before : 0;
      vx *= scale; vy *= scale;
    }
    if (dirX || dirY) {
      var wish = ground ? speed : Math.min(speed, 30);
      var accel = !ground ? 12 : crouch ? 5.5 : 5.5*(245/250);
      var delta = Math.min(wish-vx*dirX-vy*dirY, accel*accelerationSpeed*dt);
      if (delta > 0) { vx += delta*dirX; vy += delta*dirY; }
      if (ground) {
        var after = DM.hypot(vx,vy);
        var limit = Math.max(speed,carried);
        if (after > limit) { vx *= limit/after; vy *= limit/after; }
      }
    }
    return [vx,vy];
  }

  function playerBodyCollision(A, B, r, bodies, surface) {
    var hit=null;
    for (var body of bodies) {
      var min=[body[0]-16-r,body[1]-16-r,body[2]-r];
      var max=[body[0]+16+r,body[1]+16+r,body[2]+body[3]+r];
      var enter=-Infinity, exit=1, normal=[0,0,0];
      for (var axis=0;axis<3;axis++) {
        var d=B[axis]-A[axis];
        if(!d){ if(A[axis]<=min[axis] || A[axis]>=max[axis]){ exit=-1;break; } continue; }
        var ta=(min[axis]-A[axis])/d, tb=(max[axis]-A[axis])/d;
        if(Math.min(ta,tb)>enter){ enter=Math.min(ta,tb);normal=[0,0,0];normal[axis]=-Math.sign(d); }
        exit=Math.min(exit,Math.max(ta,tb));
      }
      if(enter>=0 && enter<exit && (!surface || normal[2]*surface>0.7) && (!hit || enter<hit.f)) hit={f:enter,n:normal};
      else if(enter<0 && exit>0){
        if(!surface && A[2]>min[2] && A[2]<max[2]){
          var px=Math.min(A[0]-min[0],max[0]-A[0]), py=Math.min(A[1]-min[1],max[1]-A[1]);
          var outN=px<=py ? [A[0]<body[0] ? -1 : 1, 0, 0] : [0, A[1]<body[1] ? -1 : 1, 0];
          if((B[0]-A[0])*outN[0]+(B[1]-A[1])*outN[1] < 0 && (!hit || 0<hit.f)) hit={f:0,n:outN};
        } else if(surface===1 && B[2]<A[2] && A[2]>=body[2]+body[3]-4 && (!hit || 0<hit.f)){
          hit={f:0,n:[0,0,1]};
        }
      }
    }
    return hit;
  }

  function tracePlayerXY(trace, x, y, z, nx, ny, crouch) {
    var bestH = null;
    for (var i = 0; i < (crouch ? 2 : 3); i++) {
      var zo = i === 0 ? 20 : crouch ? 38 : i === 1 ? 44 : 56; // +-16 покрывает [z+4..z+60] без трения о ровный пол
      var h = trace([x, y, z + zo], [nx, ny, z + zo], 16);
      if (h && (!bestH || h.f < bestH.f)) bestH = h;
    }
    return bestH;
  }

  function playerMotionTick(state, intent, trace, P) {
    var worldTrace = trace;
    if(intent.bodies?.length){
      trace=function(a,b,r,surface){
        var terrain=worldTrace ? worldTrace(a,b,r,surface) : null;
        var body=playerBodyCollision(a,b,r,intent.bodies,surface);
        return body && (!terrain || body.f<terrain.f) ? body : terrain;
      };
    }
    var dt = 1 / (P.TICK || 64), JUMP_V = P.JUMP_V || 301.993, GRAV_P = P.GRAV_P || 800, DUCK_LIFT = P.DUCK_LIFT || 18;
    var x = state.x, y = state.y, z = state.z;
    var vx = state.vx, vy = state.vy, vz = state.vz, onGround = state.onGround;
    var duckAir = !!state.duckAir && !onGround;
    var jumped = intent.jump && onGround;
    if (jumped) { onGround = false; vz = JUMP_V; }
    var crouch = !!intent.crouch;
    // Проверка потолка при вставании из приседа (нельзя встать внутри проёма 54..72u)
    if (!crouch && state.crouch && trace) {
      var hcStand = trace([x, y, z + 38], [x, y, z + 56], 16, -1);
      if (hcStand && hcStand.n[2] < -0.7) crouch = true;
    }
    // CS2 duck-in-air (crouch-jump): переход в присед в воздухе или прыжок из приседа подтягивает ноги на DUCK_LIFT (18u)
    if (!onGround && crouch && !duckAir && (!state.crouch || jumped)) {
      var canLift = true;
      if ((state.crouch || jumped) && trace) {
        var topLift = state.crouch ? 38 : 56;
        var hcLift = trace([x, y, z + topLift], [x, y, z + topLift + DUCK_LIFT], 16, -1);
        if (hcLift && hcLift.n[2] < -0.5) canLift = false;
      }
      if (canLift) {
        z += DUCK_LIFT;
        duckAir = true;
      }
    } else if (!onGround && !crouch && duckAir) {
      var hdStandAir = trace ? trace([x, y, z + 38], [x, y, z + 56], 16, -1) : null;
      if (hdStandAir && hdStandAir.n[2] < -0.5) {
        crouch = true;
      } else {
        var hdDuck = trace ? trace([x, y, z + 16], [x, y, z + 16 - DUCK_LIFT], 16) : null;
        if (hdDuck && hdDuck.n[2] > 0.7) {
          z -= DUCK_LIFT * Math.max(0, hdDuck.f);
          vz = 0;
          onGround = true;
        } else if (hdDuck && hdDuck.n[2] > 0.05) {
          z -= DUCK_LIFT * Math.max(0, hdDuck.f);
          duckAir = false;
        } else {
          z -= DUCK_LIFT;
        }
        duckAir = false;
      }
    }
    var horizontal;
    if(intent.brake && onGround && (vx || vy)){
      var momentum=DM.hypot(vx,vy);
      horizontal=playerHorizontalVelocity(vx,vy,-vx/momentum,-vy/momentum,intent.speed,true,crouch,dt,intent.accelerationSpeed);
      if(horizontal[0]*vx+horizontal[1]*vy <= 0) horizontal=[0,0];
    } else horizontal=playerHorizontalVelocity(vx,vy,intent.x,intent.y,intent.speed,onGround,crouch,dt,intent.accelerationSpeed);
    vx = horizontal[0]; vy = horizontal[1];
    // Мягкое соскальзывание с головы не-буст игрока, чтобы боты на дропе не зависали друг на друге
    if (intent.bodies?.length && (onGround || vz <= 0)) {
      for (var bi = 0; bi < intent.bodies.length; bi++) {
        var bd = intent.bodies[bi];
        if (bd[4]) continue;
        var bTop = bd[2] + bd[3];
        if (z < bTop - 6 || z > bTop + 6 || Math.abs(x - bd[0]) >= 32 || Math.abs(y - bd[1]) >= 32) continue;
        var sx = x - bd[0], sy = y - bd[1], sd = DM.hypot(sx, sy);
        if (sd < 0.5) {
          sx = Math.abs(intent.x) + Math.abs(intent.y) > 0.1 ? -intent.y : 1;
          sy = Math.abs(intent.x) + Math.abs(intent.y) > 0.1 ? intent.x : 0;
          sd = DM.hypot(sx, sy) || 1;
        }
        var nxB = sx / sd, nyB = sy / sd, slideSpd = 180, curProj = vx * nxB + vy * nyB;
        if (curProj < slideSpd) { vx += (slideSpd - curProj) * nxB; vy += (slideSpd - curProj) * nyB; }
      }
    }

    // 3D TryPlayerMove (XY slide + 18u step-up / slope walk)
    var rem = 1.0, horizontalContact = false, travel = DM.hypot(vx,vy)*dt, stepped = false;
    for (var it = 0; it < 3 && rem > 1e-4 && travel>0; it++) {
      var nx = x + vx * dt * rem, ny = y + vy * dt * rem;
      var h = trace ? tracePlayerXY(trace, x, y, z, nx, ny, crouch) : null;
      if (!h) { x = nx; y = ny; break; }
      if (onGround && !stepped) {
        var hStep = tracePlayerXY(trace, x, y, z + 18, nx, ny, crouch);
        if (!hStep || hStep.f > h.f + 0.05) {
          var sx = hStep ? x + (nx - x) * hStep.f : nx;
          var sy = hStep ? y + (ny - y) * hStep.f : ny;
          var hDown = trace([sx, sy, z + 18 + 16], [sx, sy, z + 16 - 2], 16, 1);
          if (hDown && hDown.n[2] > 0.7) {
            var zNew = (z + 18 + 16) - 20 * hDown.f - 16;
            if (zNew >= z - 2 && zNew <= z + 18.5) {
              var topOffStep = crouch ? 38 : 56, dzUp = zNew - z;
              var hcUp1 = dzUp > 0.1 ? trace([x, y, z + topOffStep], [x, y, z + topOffStep + dzUp], 16, -1) : null;
              var hcUp2 = dzUp > 0.1 && !hcUp1 ? trace([sx, sy, z + topOffStep], [sx, sy, z + topOffStep + dzUp], 16, -1) : null;
              if (!(hcUp1 && hcUp1.n[2] < -0.7) && !(hcUp2 && hcUp2.n[2] < -0.7)) {
                x = sx; y = sy; z = zNew; stepped = true;
                if (!hStep) break;
                horizontalContact = true;
                rem *= (1 - hStep.f);
                var dotS = vx * hStep.n[0] + vy * hStep.n[1];
                if (dotS < 0) { vx -= dotS * hStep.n[0]; vy -= dotS * hStep.n[1]; }
                continue;
              }
            }
          }
        }
      }
      horizontalContact = true;
      var f = Math.max(0, h.f);
      x += (nx - x) * f + h.n[0] * 0.05;
      y += (ny - y) * f + h.n[1] * 0.05;
      rem *= (1 - f);
      var dot = vx * h.n[0] + vy * h.n[1];
      if (dot < 0) { vx -= dot * h.n[0]; vy -= dot * h.n[1]; }
    }

    // Vertical & 3D solid floor tracking (CS2 AABB height: 54u crouching, 72u standing)
    if (!onGround) {
      var vz1 = vz - GRAV_P * dt;
      var dz = 0.5 * (vz + vz1) * dt;
      vz = vz1;
      if (trace && dz > 0) {
        var topOff = crouch ? 38 : 56;
        var hc = trace([x, y, z + topOff], [x, y, z + topOff + dz], 16, -1);
        if (hc && hc.n[2] < -0.7) { z += dz * Math.max(0, hc.f); vz = 0; }
        else z += dz;
      } else if (trace && dz < 0) {
        var terHf = worldTrace ? worldTrace([x, y, z + 16], [x, y, z + 16 + dz], 16) : null;
        var bodyHf = intent.bodies?.length ? playerBodyCollision([x, y, z + 16], [x, y, z + 16 + dz], 16, intent.bodies, 1) : null;
        var hf = bodyHf && (!terHf || bodyHf.f < terHf.f) ? bodyHf : terHf;
        // На подъёме после горизонтального подшага ноги уже могут быть
        // ниже склона. Тогда вертикальный луч начинается внутри пола.
        if (!hf && (x !== state.x || y !== state.y)) {
          var ramp = worldTrace ? worldTrace([state.x, state.y, z + 16], [x, y, z + 16 + dz], 16) : null;
          if (ramp && ramp.n[2] > 0.05) {
            x = state.x + (x - state.x) * ramp.f;
            y = state.y + (y - state.y) * ramp.f;
            hf = ramp;
          }
        }
        if (hf && hf.n[2] > 0.7) { z += dz * Math.max(0, hf.f); vz = 0; onGround = true; }
        else if (hf && hf.n[2] > 0.05) {
          var zStepS = dz * Math.max(0, hf.f);
          z += zStepS;
          var vnS = vx * hf.n[0] + vy * hf.n[1] + vz * hf.n[2];
          if (vnS < 0) { vx -= vnS * hf.n[0]; vy -= vnS * hf.n[1]; vz -= vnS * hf.n[2]; }
          var pSx = x + hf.n[0] * 0.45, pSy = y + hf.n[1] * 0.45;
          if (!tracePlayerXY(trace, x, y, z, pSx, pSy, crouch)) { x = pSx; y = pSy; }
          var dzSlope = z - state.z;
          if (dzSlope > -0.05 && dzSlope < 0.05 && vz >= 0) vz = -Math.max(40, GRAV_P * dt);
          horizontalContact = true;
        }
        else if (hf) {
          // Боковая грань при падении: отталкиваемся от грани по нормали, НЕ обнуляем vz и продолжаем падение вниз
          var nLen = DM.hypot(hf.n[0], hf.n[1]) || 1;
          var pNx = x + (hf.n[0] / nLen) * 0.75, pNy = y + (hf.n[1] / nLen) * 0.75;
          if (!tracePlayerXY(trace, x, y, z, pNx, pNy, crouch)) { x = pNx; y = pNy; }
          var hf2 = worldTrace ? worldTrace([x, y, z + 16], [x, y, z + 16 + dz], 16) : null;
          if (hf2 && hf2.n[2] > 0.7) { z += dz * Math.max(0, hf2.f); vz = 0; onGround = true; }
          else if (hf2 && hf2.n[2] > 0.05) { z += dz * Math.max(0, hf2.f); horizontalContact = true; }
          else if (!hf2) z += dz;
          else z += dz * Math.max(0.25, hf.f);
          horizontalContact = true;
        }
        else z += dz;
      } else {
        z += dz;
      }
    } else if (trace) {
      var hg = trace([x, y, z + 18], [x, y, z + 14], 16, 1);
      if (hg && hg.n[2] > 0.7) {
        var fz = (z + 18) - 4 * hg.f - 16;
        z = fz;
      } else {
        var hd = trace([x, y, z + 16], [x, y, z - 2], 16, 1);
        if (hd && hd.n[2] > 0.7) z = (z + 16) - 18 * hd.f - 16;
        else onGround = false;
      }
    }

    var airStuck = 0;
    if (!onGround) {
      var movedAir = (x > state.x ? x - state.x : state.x - x) + (y > state.y ? y - state.y : state.y - y) + (z > state.z ? z - state.z : state.z - z);
      airStuck = movedAir < 0.25 ? ((state.airStuck || 0) + 1) : 0;
      if (airStuck >= 6 && worldTrace) {
        var asDirs = [[0.9, 0], [0, 0.9], [-0.9, 0], [0, -0.9]];
        for (var asI = 0; asI < 4; asI++) {
          var asX = x + asDirs[asI][0], asY = y + asDirs[asI][1];
          if (!worldTrace([x, y, z + 20], [asX, asY, z + 20], 16) && !worldTrace([asX, asY, z + 16], [asX, asY, z + 12], 16)) {
            x = asX; y = asY; z -= 0.4; break;
          }
        }
      }
    }

    if (onGround) duckAir = false;
    var outPM = {x:x,y:y,z:z,vx:vx,vy:vy,vz:vz,onGround:onGround,crouch:crouch,jumped:jumped,contact:horizontalContact,travel:travel};
    if (duckAir) outPM.duckAir = true;
    if (airStuck > 0) outPM.airStuck = airStuck;
    return outPM;
  }

  var api = { playerMotionTick: playerMotionTick, playerHorizontalVelocity: playerHorizontalVelocity, NADE_P: P, nadeSpawnState: nadeSpawnState, nadeLaunch: nadeLaunch, nadeState: nadeState, nadeStep: nadeStep, nadeFly: nadeFly, nadeThrow: nadeThrow, nadeAim: nadeAim };
  for (var k in api) root[k] = api[k];   // игра — глобальные имена
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
