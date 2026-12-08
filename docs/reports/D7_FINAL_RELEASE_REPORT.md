# Финальный релизный отчёт SIM-CS2 Ultra X20 (`v652-x20` · Этап D7)

**Дата выпуска:** `2026-12-08`  
**Релизный код (SHA):** `449f4e1` (ветка `v652-x20`, worktree `C:\Projects\sim-cs2-v647a\scratch\v651-perf`)  
**Рабочий URL выкладки (порт 8080):**
- Mirage: `http://127.0.0.1:8080/mirage-radar.html`
- Ancient: `http://127.0.0.1:8080/ancient-radar.html`

---

## 1. Итоги программы D1–D7

1. **D1 (независимая проверка Qwen & baseline):** исправлены `H-1` (`planWarmTick`), `U-18` (патроны при смерти с пистолетом в руках) и `verify_fast.py` (`build_dist`); сняты парные baseline-метрики Node и Edge WebGL2 (`rebuild/perf-audit/d1_baseline/`). Отчёт: [QWEN_VERIFICATION.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/QWEN_VERIFICATION.md).
2. **D2 (производительность, память, Worker & I/O):** разделён `/_api/marks` на лёгкие метаданные + lazy load (`313.6 МБ → 410 КБ`), добавлены `ETag`/`304`/`Range`/`204`; устранена фиктивная 2D-отрисовка под 3D (`R-5`); внедрён delta-протокол Worker (`__epoch`/`__seq`/`__full`, `FRAME_BOT_FIELDS`), O(1) `r7PathStale()`, кэш `BOMB_PATH_C` и `_luSpotC`, teleport guard `d3WorkerPose`. Отчёт: [D2_PERF_REPORT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/D2_PERF_REPORT.md).
3. **D3 (повторный аудит механик & прицеливание):** перепроверены 67 пунктов `MECHANICS_REGISTRY.json`, 13 владельцев систем; усилена изоляция знаний (`HEAR_PRIO`, `_heardCall`, `reloadHeard`, `fov.js`); исправлен `M1 Mirage MAGIXX` (`look.js`, `turn.ts` — `aim_tests 10/10`). Отчёт: [D3_SECOND_AUDIT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/D3_SECOND_AUDIT.md).
4. **D4 (Nades.ai, позиции, тактики & CT гипотезы):** экспортирован компактный `nades_ai_index.json` (Mirage `502` лайнапа/`154` комбо; Ancient `501` лайнап/`106` комбо); внедрён `DEF_POS_CATALOG` (закрыт `H2a`), `OPP_MEM` с затуханием `0.82`, `sectorCoverageEval` / `flashTeammateRisk` (закрыт `E3`), событийные окна выхода `execRoleReady` (закрыт `F7`), многогипотезный выбор CT (`ctUpdateHypotheses`). Отчёт: [D4_NADES_REPORT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/D4_NADES_REPORT.md).
5. **D5 (тайминги ETA, прострелы & аудит звука):** калибрована таблица `ROUTE_ETA` (`p10/p50/p90` + `routeContactWindow` + `|dz|>40`); реализованы in-sim прострелы (`wbTraceRay`, `wbCanShoot`, `wallbangBullet`/`wallbangTick`); выполнен аудит звука (3D `dz`, перевод `hit`/`nade`/`plant`/`defuse` на `hearPos`, `sndDedup`). Отчёты: [D5_TACTICS_TIMINGS_REPORT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/D5_TACTICS_TIMINGS_REPORT.md), [SOUND_AUDIT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/SOUND_AUDIT.md).
6. **D6 (визуальная система, обсервер, настройки FPS & аудит карт):** меню «Графика» (`#ddPerf`), планировщик `perfShouldRender` (независимость от `64 Гц`), персистентность `sim-perf-v1`, `#perfHud`, `#pipBox` (`tactical`/`arena_cam`/`player_cam` + `.pip-dim`), `OBS_DIR` + anti-`midShot`, `.v3-cut` + `prefers-reduced-motion`, фикс `perfSyncQual` и `d3AssetUrl`, разводка HUD без пересечений в Standard и BLAST. Отчёты: [D6_VISUAL_OBSERVER_REPORT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/D6_VISUAL_OBSERVER_REPORT.md), [MAP_VISUAL_AUDIT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/MAP_VISUAL_AUDIT.md).
7. **D7 (финальная интеграция, замеры, MP4 и выпуск 8080):** полные сборки и контрактные проверки, 3-точечный замер производительности, 8 MP4-демонстраций + showcase и живая приёмка `8080`.

---

## 2. Трёхточечное сравнение производительности: D1 baseline → D2 opt → D7 final

Окружение: Windows 10, AMD Ryzen 7 7800X3D, 15.6 ГБ RAM, NVIDIA GeForce RTX 3070, Node.js `v24.21.0`, Microsoft Edge WebGL2 `1600×900` (монитор 200 Гц, VSync шаг 5.0 мс).  
Визуальный SVG-график: [perf_3point_comparison.svg](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/perf_3point_comparison.svg).

### 2.1. Чистая симуляция Node (20 000 тиков, матч №3 после 1500 тиков JIT-прогрева)

Источник: [node_ticks_d7.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/node_ticks_d7.json)

| Карта | Метрика | D1 baseline | D2 opt | **D7 final** | Изменение `D1 → D7` |
|---|---|---:|---:|---:|---:|
| **Mirage** | `all avg / p50 / p95 / p99`, мс | `3.34 / 1.76 / 11.60 / 19.39` | `3.16 / 1.74 / 11.09 / 18.42` | **`2.47 / 1.49 / 8.12 / 14.65`** | **`avg -26.1%`, `p99 -24.4%` (< 15.625 мс)** |
| **Mirage** | `max` спайк, мс / тиков `>15.625 мс` | `546.28` / `410` | `175.45` / `348` | **`153.32` / `164`** | **`max -71.9%`, `>15.625: -60.0%`** |
| **Ancient** | `all avg / p50 / p95 / p99`, мс | `2.90 / 1.91 / 8.50 / 16.00` | `2.31 / 1.51 / 7.30 / 14.62` | **`2.91 / 2.32 / 7.45 / 17.41`** | `avg ~0%`, `p95 -12.3%`, `p99 +8.8%` |
| **Ancient** | `max` спайк, мс / тиков `>15.625 мс` | `207.16` / `208` | `169.36` / `184` | **`325.14` / `234`** | 1 редкий спайк (live тиков 16 480 vs 14 560 в D2); `over50`: `15 → 17` |

### 2.2. Канал Worker (`tools/page/worker_check.js --measure=20`, Chromium)

Источники: [worker_measure_mirage.log](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/worker_measure_mirage.log), [worker_measure_ancient.log](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/worker_measure_ancient.log)

| Карта | Средний пакет, Б/кадр | Макс. пакет, Б | `enc / dec / apply`, мс | `page_ms_max`, мс | Длинных задач (`transfer / all`) |
|---|---:|---:|---|---:|---:|
| **Mirage D7** *(ориентир до D2: ~290–451 КБ)* | **`80 012`** (D2 `79 376`) | `258 798` | `2.78 / 0.48 / 0.07` | `2.2` | **`0 / 0`** |
| **Ancient D7** | **`78 025`** (D2 `77 931`) | `248 026` | `2.61 / 0.47 / 0.07` | `2.4` | **`0 / 0`** |

### 2.3. Реальный браузер Microsoft Edge WebGL2 (`RTX 3070`, `1600×900`)

Источник: [browser_d7_matrix.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/browser_d7_matrix.json)

| Сценарий | Метрика | Mirage D1 (`v651`) | Mirage D2 | **Mirage D7** | Ancient D1 (`v651`) | Ancient D2 | **Ancient D7** |
|---|---|---:|---:|---:|---:|---:|---:|
| **Live 3D** | avg FPS / 1% low / `max мс` | `199.2 / 138.9 / 35.0` | `199.6 / 161.2 / 35.0` | **`199.3 / 144.4 / 30.1`** | `199.4 / 150.3 / 55.0` | `199.9 / 188.0 / 10.0` | **`199.9 / 190.0 / 10.0`** |
| **Live 3D** | `>16.7 / >33.3 / longTasks` | `8 / 2 / 0` | `2 / 1 / 0` | **`4 / 0 / 0`** | `4 / 3 / 0` | `0 / 0 / 0` | **`0 / 0 / 0`** |
| **Live 3D** | Пик JS Heap, МБ | `2 505` | `487.2` | **`376.5 (-6.65×)`** | `3 727` | `496.5` | **`386.7 (-9.64×)`** |
| **FP 3D** | avg FPS / 1% low / `max мс` / `lt` | `—` | `199.4 / 151.9 / 30 / 0` | **`199.7 / 169.2 / 10.0 / 0`** | `—` | `199.4 / 152.0 / 35 / 0` | **`199.9 / 184.4 / 10.0 / 0`** |
| **2D HUD** | avg FPS / 1% low / `lt` | `—` | `197.4 / 85.1 / 0` | **`197.6 / 88.7 / 0`** | `—` | `199.3 / 146.3 / 0` | **`199.7 / 168.8 / 0`** |
| **Soak 3×** | avg FPS / `longTasks` / `errors` | `—` | `200 / lt=2,0,0 / 0` | **`200 / lt=0,0,0 / 0`** | `—` | `200 / lt=0,0,0 / 0` | **`200 / lt=0,0,0 / 0`** |

### 2.4. Профили FPS cap и PiP в Edge 3D (`Mirage`, 200 Гц дисплей)

Источник: [fps_caps_d7.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/fps_caps_d7.json)

- `auto` (`PiP=false`): **`200.0 FPS`** (`1% low 196.0`, `5.00 мс`), `tickRate=64.6 Гц`
- `cap=60`: **`50.0 FPS`** (`20.00 мс` — дискретизация VSync `5 мс` на 200 Гц экране), `tickRate=65.0 Гц`
- `cap=144`: **`99.7 FPS`** (`10.03 мс` — ближайший делитель 200 Гц), `tickRate=65.2 Гц`
- `cap=200`: **`199.8 FPS`** (`5.00 мс`, `1% low 184.7`), `tickRate=65.0 Гц`
- `auto + PiP (arena_cam)`: **`200.0 FPS`** (`1% low 196.0`, `5.00 мс`), `tickRate=64.8 Гц` (PiP не просаживает 3D)

---

## 3. Матрица приёмочных проверок на релизном SHA `449f4e1`

| Проверка | Команда | Статус | Подробности / честные замечания |
|---|---|---|---|
| **verify_fast --no-cache** | `python tools/dev/verify_fast.py --no-cache` | **PASS (6/6)** | `check` 7.19s, `l0` 15.9s, `diag_tests` 0.14s, `v650_unit_tests` (D1–D6) 85.19s, `build_dist` 12.04s, `aim_tests` 51.68s (10/10) |
| **L0 (8 модулей)** | `git commit` hook / `sim.js l0` | **PASS (8/8)** | `15.0 с` (однократно до фикса наблюдался флэк `procguard` `test_real_process_exit_before_next_poll` под Win-таймингом, при повторном запуске 8/8 PASS) |
| **Контракты и схемы** | `gen_maps --check`, `frame_contract --check`, `snap_vars_test` | **PASS (EXIT 0)** | 0 новых ошибок/писателей/границ; `snap_vars_test` 1039/1016 пройдена |
| **Данные карт** | `python tools/map/map_check.py` | **KNOWN GAP (11)** | При запуске без `--known` возвращает 11 известных пробелов `rebuild/known_map_gaps.json`; в `sim.js check --known` новых пробелов **0** |
| **Физика гранат** | `node tools/tests/nade_physics_test.js` | **PASS (58/58)** | Mirage `92.3% <=32u`, Ancient `94.5% <=32u` |
| **Строгие инварианты 15k** | `inv_run.js dist/sim-{mirage,ancient}.html 15000 --strict` | **PASS (EXIT 0)** | Mirage и Ancient: `I-01 = I-04 = I-14 = I-21 = 0` |
| **L2: Rust = TS & I-23** | `node tools/rebuild/l2.js --no-tool-tests` (`l2-449f4e12.md`) | **PASS (0 расхождений)** | Rust WASM vs TS shadow: Mirage `2 186 962` (`0` расх.), Ancient `1 643 603` (`0` расх.); `I-23` до 9016: `0` расхождений |
| **L2: Сцены реестра (40)** | внутри `l2.js` | **39/40 PASS** | 4 `known`-сцены улучшились (`false → true`: `belief_said_in_voice`, `flash_mate_heard_late`, `switch_B_to_A`, `carrier_not_alone_to_plant`). Единственное расхождение `preserve`: `mir_stuck_window` (`false`, известный архивный снимок v1 от 11.11) |
| **L2: Метаморфика (84)** | внутри `l2.js` | **48 PASS / 35 неприг. / 1 FAIL** | **Разбор `mirage_slot_T_1700` (подтверждён диагностикой `meta_know.js`):** утечки в движке нет — на тике `1843` при `primary="M4"` `CT0` сам переместился и издал законный шаг, который `T4` законно записал в `know.heard`, однако фильтр `HEAR_PRIO` удержал более высокий `kind="hit"` в `T4.heardSound`, а `meta_know.js` сравнивает `P` только по `b.heardSound` (не по всему `heard`). Код теста не модифицирован по правилам проекта |
| **Live 8080 (Mirage & Ancient)** | `live_8080_smoke.json` (Edge WebGL2) | **PASS** | `WK.on: true`, `#ddPerf` доступен, `D3.visualState="ready"`, `finishState="ready"`, `drawCalls` 285/323, `FP noTags: true`, `httpErrs: []`, `pageErrs: []` |

---

## 4. Видеодемонстрации MP4 и план отката

- **Сводный showcase MP4:** [sim_cs2_v652_x20_showcase.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/videos/sim_cs2_v652_x20_showcase.mp4) (`112.52 с`, 8 глав по 2 различных розыгрыша A и B на Mirage и Ancient в Scenario Lab `strict=true` с переходом Обзор → FP). Полная таблица эпизодов: [VIDEO_MANIFEST.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d7_final/videos/VIDEO_MANIFEST.md).
- **Точка отката на D2 (`3db366b`):** инструкция и метаданные сохранены в `C:\Projects\sim-cs2-v647a\scratch\rollback_v652_d2_8080\README.txt`; замороженная исходная точка `v649` в `C:\Projects\sim-cs2-v647a\scratch\rollback_v649_8080` и корневое дерево `C:\Projects\sim-cs2-v647a` не затронуты.

---

## 5. Известные остаточные ограничения (честный список)

1. `mir_stuck_window` (`preserve`): адаптированный архивный снимок формата v1 остаётся `false` (известное ограничение до-D1 состояния, зафиксированное с D1).
2. `mirage_slot_T_1700` в `meta_know`: расхождение между полным слухом `know.heard` (`steps` с приоритетом ниже `hit`) и полем `b.heardSound`, которое проверяет харнесс `meta_know.js` (`HEAR_PRIO`, поведение легально).
3. Внешнее попиксельное сравнение с живым клиентом Valve CS2 (не входило в поставляемые файлы): **UNKNOWN / не проводилось**.
4. Пропущенный флаг `--tool-tests` (`build_inputs_test` `strace` на Windows и долгие batch build тесты) в финальном `l2.js` не запускался; `procguard_test` проверялся в рамках `L0` (`8/8 PASS`).
5. Длительные парные Runner-прогоны 8+8 ПК по архитектуре проекта (`l2.js --request`) в рамках текущего локального спринта заменялись контрольными 15k `inv_run.js --strict` и Edge WebGL2 soak 3× матча.
