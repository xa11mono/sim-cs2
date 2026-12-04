/**
 * Единый детерминированный исполнитель пре-броскового движения (64 Hz CS2 PM_Move + TryPlayerMove)
 * и расчёта состояния выпуска гранаты для physics_bench.js (Node CLI) и lab_bench.js (Grenade Lab UI).
 * Без эвристик подгонки траектории или заглядывания в время/точку детонации.
 */
(function (root) {
  'use strict';

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

  function strengthVal(s) {
    if (s === 'left' || s === 1 || s === 'full') return 1;
    if (s === 'both' || s === 'middle' || s === 0.5 || s === 'half') return 0.5;
    if (s === 'right' || s === 0 || s === 'low') return 0;
    return 1;
  }

  function getLocalFloor(W, x, y, z) {
    if (!W) return null;
    var rad = W.toRadar ? W.toRadar(x, y) : null;
    var fl = (rad && W.floors) ? W.floors(rad[0], rad[1]) : null;
    var near = null, diff = null;
    if (fl && fl.length) {
      near = fl[0];
      for (var i = 1; i < fl.length; i++) {
        if (Math.abs(fl[i] - z) < Math.abs(near - z)) near = fl[i];
      }
      diff = z - near;
    }
    if ((diff == null || Math.abs(diff) > 20) && W.trace) {
      var hit = W.trace([x, y, z + 4], [x, y, z - 64], 1);
      if (hit && hit.n && hit.n[2] > 0.7) {
        var pz = z + 4 - 68 * hit.f;
        if (near == null || Math.abs(z - pz) < Math.abs(diff)) near = pz;
      }
    }
    return near;
  }

  function pickThrowHold(holds, tRel) {
    var cands = holds.filter(function (h) {
      return (h.key === 'mouse1' || h.key === 'mouse2') &&
        (h.startMs || 0) <= tRel &&
        (h.endMs == null || h.endMs <= tRel + 32);
    });
    var full = cands.filter(function (h) {
      return h.endMs != null && h.endMs <= tRel - 32 && (h.endMs - (h.startMs || 0)) >= 120;
    }).sort(function (a, b) { return b.endMs - a.endMs; });
    if (full.length) return full[0];
    return cands.sort(function (a, b) { return (b.endMs || 0) - (a.endMs || 0); })[0] || null;
  }

  function hasKey(keys, k) { return !!keys[k]; }

  function playerMoveTick(state, keys, yawRad, trace, P, walk, bodies) {
    var fwd = +hasKey(keys, 'w') - +hasKey(keys, 's');
    var side = +hasKey(keys, 'd') - +hasKey(keys, 'a');
    var len = Math.hypot(fwd, side) || 1, cy = Math.cos(yawRad), sy = Math.sin(yawRad);
    var crouch = hasKey(keys, 'ctrl');
    var move = root.playerMotionTick || require('../../engine/nades/flight').playerMotionTick;
    var next = move(state, {x:(fwd*cy+side*sy)/len,y:(fwd*sy-side*cy)/len,
      speed:crouch ? 85 : walk ? 130 : 245,crouch:crouch,jump:hasKey(keys, 'space'),bodies:bodies},trace,P);
    Object.assign(state,next);
    return next.jumped;
  }

  function simHoldsPM(holds, tWinStart, tRel, yawRad, startPos, isWalk, releaseShiftByHolds, W, P, opts) {
    P = P || {};
    var TICK = P.TICK || 64;
    var dtMs = 1000 / TICK;
    var trace = W && W.trace ? W.trace : null;
    var recSteps = !!(opts && opts.recordSteps);

    var state = {x:startPos[0], y:startPos[1], z:startPos[2], vx:0, vy:0, vz:0, onGround:true};
    var spStart = null;
    var steps = [];

    var hasShiftHold = releaseShiftByHolds && holds.some(function (h) {
      return h.key === 'shift' && (h.endMs == null || h.endMs >= tWinStart) && (h.startMs || 0) <= tRel;
    });

    for (var t = tWinStart; t < tRel; t += dtMs) {
      var tm = t + dtMs * 0.5;
      var keys = {};
      for (var i = 0; i < holds.length; i++) {
        var hd = holds[i];
        if ((hd.startMs || 0) <= tm && (hd.endMs == null || hd.endMs >= tm)) keys[hd.key] = true;
      }

      if (playerMoveTick(state, keys, yawRad, trace, P, hasKey(keys, 'shift') || (!hasShiftHold && isWalk))) spStart = t;

      if (recSteps) {
        steps.push({
          x: state.x, y: state.y, z: state.z,
          dx: state.x - startPos[0], dy: state.y - startPos[1],
          spd: Math.hypot(state.vx, state.vy),
          airborne: !state.onGround,
          crouch: state.crouch,
          pull: hasKey(keys, 'mouse1') || hasKey(keys, 'mouse2')
        });
      }
    }

    return {
      pos: [state.x, state.y, state.z],
      vel: [state.vx, state.vy, state.onGround ? 0 : state.vz],
      dx: state.x - startPos[0],
      dy: state.y - startPos[1],
      airborne: !state.onGround,
      tAir: spStart != null ? Math.max(0, (tRel - spStart) / 1000) : 0,
      spStart: spStart,
      steps: steps
    };
  }

  /**
   * Полная реконструкция состояния игрока перед выпуском гранаты из данных лайнапа.
   * Возвращает: { mode, confirmed_inputs, confirmed, pos, vel, dir, floorZ, jump, duck, spawn, release_err_u, relErrU, holds_used, traceSteps }
   */
  function executeLineup(lu, W, P, opts) {
    P = P || {};
    var TICK = P.TICK || 64;
    var JUMP_V = P.JUMP_V || 301.993;
    var JUMP_SPAWN = P.JUMP_SPAWN || 6.68;
    var trace = W && W.trace ? W.trace : null;
    var setup = lu.setup_world_xyz;
    var rel = lu.release_world_xyz || setup;
    var mech = lu.mechanics || {};
    var duck = mech.stance === 'crouching';
    var yawRad = (lu.aim_angles.yaw || 0) * Math.PI / 180;
    var dirAim = [Math.cos(yawRad), Math.sin(yawRad)];

    var baseZ = setup.z;
    if (!mech.jump_throw && trace) {
      var h1 = trace([setup.x, setup.y, setup.z + 2], [setup.x, setup.y, setup.z - 20], 1);
      if (h1 && h1.n && h1.n[2] > 0.7 && h1.n[2] < 0.995) {
        var sz = setup.z + 2 - 22 * h1.f;
        if (setup.z - sz > 2.5 && setup.z - sz <= 10) baseZ = sz;
      }
    }

    function finish(obj) {
      var flZ = W ? getLocalFloor(W, obj.pos[0], obj.pos[1], obj.pos[2]) : null;
      var relErr = +Math.hypot(obj.pos[0] - rel.x, obj.pos[1] - rel.y).toFixed(1);
      obj.floorZ = flZ != null ? flZ : obj.pos[2];
      obj.confirmed = obj.confirmed_inputs;
      obj.release_err_u = relErr;
      obj.relErrU = relErr;
      if (!obj.dir) obj.dir = dirAim;
      if (!obj.traceSteps) obj.traceSteps = [];
      if (!obj.holds_used) obj.holds_used = [];
      return obj;
    }

    var vt = lu.video_timing;
    var holds = (vt && vt.video_input && Array.isArray(vt.video_input.holds)) ? vt.video_input.holds : null;
    var vm = vt ? vt.video_markers : null;
    var refDxy = Math.hypot(rel.x - setup.x, rel.y - setup.y);

    // 1. Стационарные броски (movement === 'none') — точно из setup_world_xyz (прыжок через CS2 JUMP_SPAWN = 6.68t)
    if (mech.movement === 'none') {
      return finish({
        mode: vt ? 'stationary_with_video_markers' : 'stationary_exact',
        confirmed_inputs: true,
        pos: [setup.x, setup.y, baseZ],
        vel: [0, 0, 0],
        jump: !!mech.jump_throw,
        duck: duck,
        spawn: mech.jump_throw ? JUMP_SPAWN : 0
      });
    }

    // 2. Движущиеся броски с подтверждёнными videoInput.holds
    if (holds && refDxy < 250) {
      var tRel = (vm && vm.releaseMs != null) ? vm.releaseMs : null;
      var tBtnRel = null, m1 = null;
      if (tRel != null) {
        m1 = pickThrowHold(holds, tRel);
        tBtnRel = (m1 && m1.endMs != null) ? m1.endMs : (tRel - Math.round(JUMP_SPAWN * 1000 / TICK));
      } else {
        var mc = holds.filter(function (h) {
          return (h.key === 'mouse1' || h.key === 'mouse2') && h.endMs != null && (h.endMs - (h.startMs || 0)) >= 120;
        });
        if (mc.length) {
          m1 = mc[0]; tBtnRel = m1.endMs; tRel = tBtnRel + Math.round(JUMP_SPAWN * 1000 / TICK);
        }
      }

      if (tRel != null) {
        var isLateRel = !!(m1 && m1.endMs != null && tRel - m1.endMs > 140);
        var useTRel = tRel;
        if (isLateRel) {
          var spHold = holds.find(function (h) {
            return h.key === 'space' && (h.startMs || 0) <= tRel && (h.endMs == null || h.endMs >= m1.endMs - 200);
          });
          var tTrig = (spHold && (spHold.startMs || 0) > m1.endMs && (spHold.startMs || 0) <= tRel - 60)
            ? spHold.startMs
            : m1.endMs;
          useTRel = tTrig + Math.round(JUMP_SPAWN * 1000 / TICK);
        }

        var hasAimWin = !!(vm && vm.aimPauseEndMs != null && vm.aimPauseEndMs < useTRel);
        var tWinStart = hasAimWin ? vm.aimPauseEndMs : Math.max(0, tBtnRel - (refDxy < 60 ? 550 : 950));
        // Если перед финальным нажатием движения есть полная пауза WASD >= 140 мс, начинаем разбег с конца паузы (без порога по дистанции)
        var mvScanFrom = hasAimWin ? vm.aimPauseEndMs : tWinStart;
        var mvH = holds.filter(function (h) {
          return (h.key === 'w' || h.key === 'a' || h.key === 's' || h.key === 'd') &&
            (h.startMs || 0) <= useTRel && (h.endMs == null || h.endMs >= mvScanFrom);
        });
        var gapEnd = mvScanFrom;
        for (var tg = mvScanFrom; tg <= useTRel - 140; tg += 16) {
          var busy = mvH.some(function (h) { return (h.startMs || 0) <= tg + 140 && (h.endMs == null || h.endMs >= tg); });
          if (!busy) gapEnd = tg + 140;
        }
        var hasPrior = mvH.some(function (h) { return (h.startMs || 0) < gapEnd - 140; });
        var hasAfter = mvH.some(function (h) { return (h.endMs == null || h.endMs >= gapEnd) && (h.startMs || 0) <= useTRel; });
        var usedGap = (hasPrior && hasAfter && gapEnd > mvScanFrom && gapEnd < useTRel - 16);

        // Если та же финальная клавиша движения зажата ещё до aimPauseEndMs без паузы (упор при прицеливании),
        // берём фактический момент схода с места по видео-трекингу cueTrack, если там есть плато > aimPauseEndMs + 40 мс
        var cueMoveMs = null;
        if (hasAimWin && !usedGap && Array.isArray(vm.cueTrack) && vm.cueTrack.length >= 3) {
          var sameKeyBefore = mvH.some(function (h) {
            return (h.startMs || 0) < vm.aimPauseEndMs - 80 && (h.endMs == null || h.endMs >= tBtnRel - 64);
          });
          if (sameKeyBefore) {
            var c0 = vm.cueTrack[0];
            for (var ci = 1; ci < vm.cueTrack.length; ci++) {
              if (Math.hypot(vm.cueTrack[ci].offsetX - c0.offsetX, vm.cueTrack[ci].offsetY - c0.offsetY) > 1e-4) {
                cueMoveMs = vm.cueTrack[ci - 1].ms;
                break;
              }
            }
          }
        }
        if (cueMoveMs != null && cueMoveMs > vm.aimPauseEndMs + 40 && cueMoveMs < useTRel - 32) {
          tWinStart = cueMoveMs;
        } else {
          if (hasAimWin && refDxy >= 60) {
            var mvA = holds.filter(function (h) {
              return (h.key === 'w' || h.key === 'a' || h.key === 's' || h.key === 'd') &&
                (h.startMs || 0) < vm.aimPauseEndMs - 80 &&
                (h.endMs == null || h.endMs >= vm.aimPauseEndMs);
            });
            if (mvA.length) tWinStart = Math.max(0, Math.min(tWinStart, tBtnRel - 950));
          }
          if (usedGap && gapEnd > tWinStart) tWinStart = gapEnd;
        }

        var isWalk = mech.movement === 'walk' && lu.technique !== 'w_throw' && !(refDxy > 12 && lu.technique === 'w_jump_throw');
        var releaseShiftByHolds = lu.technique === 'walk_jump_throw' || lu.technique === 'walk_throw';
        var simHolds = holds.slice();
        var hasSp = simHolds.some(function (h) {
          return h.key === 'space' && (h.startMs || 0) <= useTRel && (h.endMs == null || h.endMs >= tWinStart);
        });
        if (!hasSp && mech.jump_throw) {
          simHolds.push({ key: 'space', startMs: tBtnRel, endMs: useTRel });
        }

        var sim = simHoldsPM(simHolds, tWinStart, useTRel, yawRad, [setup.x, setup.y, baseZ], isWalk, releaseShiftByHolds, W, P, opts);
        var used = simHolds.filter(function (h) {
          return (h.endMs == null || h.endMs >= tWinStart) && (h.startMs || 0) <= useTRel;
        });

        var traceSteps = (opts && opts.recordSteps && sim.steps.length) ? sim.steps.map(function (s) {
          return { x: s.x, y: s.y, z: s.z, spd: s.spd, airborne: s.airborne, crouch: s.crouch, pull: s.pull };
        }) : [];

        if (mech.jump_throw && !sim.airborne) {
          return finish({
            mode: (vm && vm.releaseMs != null) ? 'video_holds_replayed' : 'video_holds_inferred_marker',
            confirmed_inputs: true,
            pos: sim.pos,
            vel: [sim.vel[0], sim.vel[1], 0],
            jump: true,
            duck: duck,
            spawn: JUMP_SPAWN,
            holds_used: used,
            traceSteps: traceSteps
          });
        }
        return finish({
          mode: (vm && vm.releaseMs != null) ? 'video_holds_replayed' : 'video_holds_inferred_marker',
          confirmed_inputs: true,
          pos: sim.pos,
          vel: sim.vel,
          jump: false,
          duck: duck,
          spawn: 0,
          holds_used: used,
          traceSteps: traceSteps
        });
      }
    }

    // 3. Fallback без holds или длинный криволинейный разбег (>= 250 u) без истории поворотов
    var dx = rel.x - setup.x, dy = rel.y - setup.y, d = Math.hypot(dx, dy);
    var useYaw = (lu.stand_sim_radar && lu.stand_sim_radar.anchor === 'release') || d >= 150 || d <= 1;
    var dirX = useYaw ? Math.cos(yawRad) : dx / d;
    var dirY = useYaw ? Math.sin(yawRad) : dy / d;
    var isWTap = (lu.technique === 'w_jump_throw' && d <= 18) || (lu.technique === 'w_throw' && d <= 5);
    var isWalkF = mech.movement === 'walk' && !((lu.technique === 'w_jump_throw' || lu.technique === 'w_throw') && d > 18);
    var spdF = isWTap ? 30 : (duck ? 85 : isWalkF ? 130 : 245);
    var rz = rel.z != null ? rel.z : baseZ;
    var locRel = W ? getLocalFloor(W, rel.x, rel.y, rz) : null;
    var baseRelZ = (locRel != null && Math.abs(locRel - rz) <= 60) ? locRel : baseZ;
    if (mech.jump_throw) {
      var GRAV_P = P.GRAV_P || 800;
      var tRelB3 = (vm && vm.releaseMs != null) ? vm.releaseMs : null;
      var spB3 = (holds && tRelB3 != null) ? holds.filter(function (h) {
        return h.key === 'space' && (h.startMs || 0) <= tRelB3 && (h.endMs == null || h.endMs >= tRelB3 - 600);
      }).sort(function (a, b) { return (b.startMs || 0) - (a.startMs || 0); })[0] : null;
      if (spB3) {
        var dtSpB3 = (tRelB3 - (spB3.startMs || 0)) / 1000;
        if (dtSpB3 >= 0.08 && dtSpB3 <= 0.70) {
          var vzB3 = Math.max(0, JUMP_V - GRAV_P * dtSpB3);
          return finish({
            mode: 'reconstructed_execution_no_holds',
            confirmed_inputs: false,
            pos: [rel.x, rel.y, rz],
            vel: [dirX * spdF, dirY * spdF, vzB3],
            dir: [dirX, dirY],
            jump: false,
            duck: duck,
            spawn: 0
          });
        }
      }
      if (rz - baseRelZ <= 8) {
        return finish({
          mode: 'reconstructed_execution_no_holds',
          confirmed_inputs: false,
          pos: [rel.x, rel.y, baseRelZ],
          vel: [dirX * spdF, dirY * spdF, 0],
          dir: [dirX, dirY],
          jump: true,
          duck: duck,
          spawn: JUMP_SPAWN
        });
      }
      var tA = (JUMP_V - Math.sqrt(Math.max(0, JUMP_V * JUMP_V - 2 * GRAV_P * clamp(rz - baseRelZ, 0, 57)))) / GRAV_P;
      return finish({
        mode: 'reconstructed_execution_no_holds',
        confirmed_inputs: false,
        pos: [rel.x, rel.y, rz],
        vel: [dirX * spdF, dirY * spdF, JUMP_V - GRAV_P * tA],
        dir: [dirX, dirY],
        jump: false,
        duck: duck,
        spawn: 0
      });
    }

    return finish({
      mode: 'reconstructed_execution_no_holds',
      confirmed_inputs: false,
      pos: [rel.x, rel.y, rz],
      vel: [dirX * spdF, dirY * spdF, 0],
      dir: [dirX, dirY],
      jump: false,
      duck: duck,
      spawn: 0
    });
  }

  var api = {
    strengthVal: strengthVal,
    getLocalFloor: getLocalFloor,
    pickThrowHold: pickThrowHold,
    playerMoveTick: playerMoveTick,
    simHoldsPM: simHoldsPM,
    executeLineup: executeLineup
  };
  if (typeof window !== 'undefined') window.NAI_EXEC = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
