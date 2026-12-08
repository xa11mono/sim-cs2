# sim-cs2 v653-intelligence-audit — точка продолжения

## Волна 3B (09.12.2026) — ветка `v653-intelligence-audit`, порт `8081`

1. **Что выполнено и проверено:**
   - Экономика (`Mark 2`, `economy.js`, `smoke.js`, `plan.js`, `round.js`, `brain-t-phases.js`): `keepF` для `tier >= 5` (`GALIL`/`FAMAS`), докупка утилити на пистолетке (`T` до 3 / `CT` до 2 с приоритетом `he/flash/smoke`) — остатки R1 снизились с `$500–$600` до `$0–$150`, докупка на `force`/`half`, сброс `_tnp` после AWP/дропов, согласование `teamNadePlan` с тактикой, ожидание `exuGate` до `UTIL_WAIT` в `execRoleReady`.
   - `nades.ai` + лайнапы (`Marks 9, 12`, ТЗ 2 §4, `lineups.js`, `plan.js`, `throw.js`, `tactics.js`): `execStart = roundStartTick` на `rush`, `luPathUnsafe` (враг `kvLast` + вражеский дым/огонь) и `naiSafeAltLineup`, вызов `execPlanBuild` + `naiTacticalTickCT`/`naiTacticalTickT` до `allLineups()`, `naiPickAndAssign` (`taskCanSet`, `360/720 px`), `nadeTallWall` навес смока под открытым небом. `naiUsed`: Mirage `2 → 67/256`, Ancient `9 → 59/109`.
   - Координация, CT-оборона и пост-плант (`Marks 3, 6, 11, 12, 13`): полная очистка постов/хвостов в `tSetSite` и `lurkerBrain`, `w1Near` и анти-solo `plantspot` в `wave2`/`bombEscort`, `siteAssess` `allyTook`, `bombConf` отдельно от вероятностного `carrierTo`, защита `anchorB` в `ctRoleShift`/`ctBrainRotate`/`ctSpotPick` (радиус `<= 340 px` при `n=1`, отказ от отклонённого `CPk`), история раундов + аффинность оружия в `ppProGroup` и `choosePlant`.
   - Пройдены: `gen_maps.js --check` (`0` ошибок), `node --test v653_wave2 + v653_wave3a + v653_wave3b` (**3/3 PASS**), `verify_fast.py --no-cache` (**6/6 PASS**, `v650_unit_tests 90.56s`, `aim_tests 52.86s`), [v653_wave3b_metrics.json](rebuild/perf-audit/v653_baseline/v653_wave3b_metrics.json), и live Playwright на `http://127.0.0.1:8081/{mirage,ancient}-radar.html` (`0` ошибок).
2. **Точный следующий шаг — Волна 4 (финальная приёмка):**
   - Парные причинные тесты всех 8 звеньев цепи ТЗ 4 (в новом тесте Волны 4).
   - Запись `mirage_a_split_AFTER.mp4` ([v653_record_a_split.js](tools/diag/v653_record_a_split.js)) и количественное сравнение BEFORE vs AFTER.
   - Полная приёмка (`verify_fast.py --no-cache`, `inv_run.js --strict` Mirage/Ancient, `meta_know.js`, live-проверка 8081) и итоговый отчёт пользователю (без слияния в `v652-x20` / `main` до ручной приёмки).

---

## Волна 3A (09.12.2026) — ветка `v653-intelligence-audit`, порт `8081`

1. **Что выполнено и проверено:**
   - Взгляд и отладка (`look-arbiter.js`, `look-threat.js`, `look.js`, `turn.ts`, `look-debug.js`): подключён `setupLook`, добавлен 3D Z + `hasVision` в `bzPortals`/`portalWatched`, освобождён `LOOK.claim` для занятых боем ботов, разблокирован стоячий `SL_MORE`, `throwUntil` прерывается на `slUrg === 2`, уточнён показ жёлтого/белого/фактического луча + DLOG.
   - Самоуязвимость и войс (`knowledge.js`, `contact.js`, `task.js`, `voice.js`): сняты подавление `noticeShooter` и жёсткий предел `700 px` / `holdRelevant` для `hit`/`_hurtT`; `hurtReactTick` фильтрует укрытия по `evalTravel <= DETOUR_MAX.hurt` (`3.5` с), имеет retry и радиус `380 px`; `voice.js` транслирует `hit`/`hurt`, `teamHeardToIntel` открывает `REACH` и при `weight >= 0.35` передаёт `id` вместо `"?"`, `delayTarget` принимает голосовые коллы `sound`.
   - Единый след решений (`trace.js`, `lab.js`): `dlogOf(b, "*")` объединяет все каналы и команду без поломки `PROB`.
   - Пройдены: `gen_maps.js --check`, `v653_wave2_combat_physics.test.js` + `v653_wave3a_gaze_self_dlog.test.js` (**2/2 PASS**), `verify_fast.py --no-cache` (**6/6 PASS**, включая `v650_unit_tests 79.45s` и `aim_tests 51.45s`), `v653_marks_repro.js` -> [v653_wave3a_metrics.json](rebuild/perf-audit/v653_baseline/v653_wave3a_metrics.json), и live Playwright на `http://127.0.0.1:8081/mirage-radar.html` (`0` ошибок).
2. **Точный следующий шаг — Волна 3B:**
   - Экономика (`Mark 2`): `teamNadePlan` под выбранный `teamTac`/`execPlanBuild`, трата остатка `$500–600` на пистолетке, форс/хаф, `fullNeed` tier 5 `GALIL`/`FAMAS`, окно ожидания `execRoleReady`.
   - `nades.ai` + лайнапы (`Marks 9, 12` + `ТЗ 2 §4`): полный индекс (CT + mid/insta + `allLineups`), порядок тика `execPlanBuild` vs `lineupTick`, `npCanUse`, rush `execStart`, угроза/дым на маршруте, локальный fallback (`nadeTallWall`).
   - Координация, перепланирование, CT-оборона и пост-плант (`Marks 3, 6, 11, 12, 13`): `tSetSite` сброс `_lurkPlan`/`_shift`/`default`, анти-solo-C4 в `wave2`/`plantspot`, `siteAssess` `allyTookEmptySite`, `ctRoleShift` anchorB + `holdByHyp` + обратимый `ct.go.ids`, `ppProGroup`/`choosePlant` память раундов и соответствие оружию/роли.

---

## Волна 2 (09.12.2026) — ветка `v653-intelligence-audit`, порт `8081`

1. **Что выполнено и проверено:**
   - Реализованы все 5 блоков Волны 2: VPK 3D-прострелы + 2-точечная UI-проба (`geometry3d.js`, `walls-heights-cover.js`, `items.js`, `shoot.js`, `smoke-react.js`, `map-cover.js`), 3D-дымы с цилиндром `[z-16, z+128]` и clamped дырками (`smoke.js`, `draw-fx.js`, `view3d-frame.js`), флешки (`BAL.flashMax=4.2`, 3D pitch, отворот `lookFace`, `!moving` `b._blind.face`, частичный блайнд), 3D-слух (`GUN_HEAR_OPEN=920`, `GUN_HEAR_WALL=640`, `zoom/bounce/drop/he/hurt`, C4-бип, сохранение pre-aim `movingPrePct >= 15%`), и CS2 киллфид (`SSG` noscope, `suicide` vs `tk`, `dvTick` реальное оружие, порядок иконок `[att][+ as][blind][weapon][inair][noscope][smoke][wall][hs][vic]`).
   - Пересобраны `mirage-radar.html` / `ancient-radar.html` (`--map`), `nadeguess.json`, `rebuild/gen/*`, `dist/sim-{mirage,ancient}.html`.
   - Пройдены: `v653_wave2_combat_physics.test.js` (**1/1 PASS**), `v652_d5_timings_wb_sound.test.js` (**2/2 PASS**), `verify_fast.py --no-cache` (**6/6 PASS**, включая `v650_unit_tests` и `aim_tests`), `v653_marks_repro.js` -> [v653_wave2_metrics.json](rebuild/perf-audit/v653_baseline/v653_wave2_metrics.json), и живая проверка на `http://127.0.0.1:8081/mirage-radar.html`.
2. **Точный следующий шаг — Волна 3:**
   - Взгляд и белые/жёлтые линии (`look-debug.js`, `post.setupLook`, `lookApply`/`smoothLookFilter` `SL_MORE`, `turn.ts` `throwUntil`, `lookPlan` claim sharing, `portalWatched`).
   - Самозащита и реакция на огонь (`noticeShooter()` при `kind:"hit"`, снятие hard-cap `700 px` для прямых попаданий, `holdRelevant`, `hurtReactTick`, `teamNotice` + `intelPush` вместо `id:"?"`).
   - Разбор решений `dlogOf` (объединение `DLOG.by` каналов и `team:*`).
   - Экономика (`teamNadePlan`, пистолетка $500–600, форс/хаф, tier 5 `GALIL`/`FAMAS`, окно `execRoleReady`).
   - `nades.ai` + лайнапы + координация / контр-защита / пост-плант (отметки 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 14).

---

## Волна 0–1 (09.12.2026) — ветка `v653-intelligence-audit`, порт `8081`

1. **Что выполнено:**
   - Развёрнута изолированная ветка `v653-intelligence-audit` и сервер `http://127.0.0.1:8081/mirage-radar.html` (`v652-x20` и порт `8080` не тронуты).
   - Сняты базовые метрики [v652_baseline_metrics.json](rebuild/perf-audit/v653_baseline/v652_baseline_metrics.json), видео A Split BEFORE ([mirage_a_split_before.json](rebuild/perf-audit/v653_baseline/mirage_a_split_before.json)) и отчёт [V653_AUDIT_BASELINE_AND_GAPS.md](docs/reports/V653_AUDIT_BASELINE_AND_GAPS.md).
   - Волна 1: реальный crouch-jump CS2 (`DUCK_LIFT=18u`), проход `Hole`/`Vent` в приседе, исправление `ladderTick` / `evalTravel` / `knowEnemySpots(moved)` / `SP_ALIASES`, сброс `_pmotion`/`SHOW_Q` и удаление синтетического звука (`sndNoise`/`sndTone`/`SND_GUN`).
   - Метрики Волны 1 ([v653_wave1_metrics.json](rebuild/perf-audit/v653_baseline/v653_wave1_metrics.json)): Mirage `LADDERS` `18/57 → 49/57 (86.0%)`, Ancient `1/4 → 4/4 (100%)`, `NAV_GAPS` `16/16`, `holeWall=false`, `ventWall=false`, `CT0` `2401 px → 952 px (Hole -> Window)` (прибытие `тик 1460`), ранние звуки приземления `19 → 0`, `r2BEmptyTicks: 769 → 496`.
   - Многоэтажный слух (`lookKnowPt`, `hearPos`, `pathLenTo`, `contact.inSector`): исключён провал взгляда под бетонный пол на смещённых по слуху координатах; `verify_fast.py --no-cache` — **6/6 PASS**.
2. **Точный следующий шаг — Волна 2:** VPK 3D прострелы (`wallbangs`) + UI-слой, 3D дымы и дырки от пуль, флешки и отворот, 3D-слух, CS2 killfeed.

---

## Хотфикс 5 live-регрессий на порту 8080 (08.12.2026)

1. **Игроки на полу в 3D:** `warmSpawn`/`warmTick` (`engine/core/modes.js`) + fallback `d3BotPos` (`view/view3d-frame.js`) — боты стоят на полу в разминке и во фризтайме (`Mirage`/`Ancient`).
2. **Версия `652` и звуки CS2:** добавлена запись `(v652)` в `docs/DECISIONS.md`, релизные страницы пересобраны через `src/mkpub.py` (`версия 652, 08.12`, вшиты `108` звуков CS2 включая `pickup_weapon_1/2` и `pickup_grenade`).
3. **Вкладка `Гранаты · nades.ai`:** `tools/marks/serve.py` обслуживает `/data/nades_ai/*` с fallback в корневой `data/nades_ai` и JSON 404.
4. **Лаборатория сценариев и таймлайн:** `matchBegin()` (`engine/match/round.js`) сохраняет `LAB` через `mkMatchClean()`, `labStartReached("execute")` (`engine/debug/lab-rec.js`) ждёт `roundState === "live"`, `labChapters()` (`engine/debug/lab-chapters.js`) не допускает перекрытий глав, `view/lab.js` скрывает текст у узких сегментов `< 4.5%`.
5. **Сервер `8080` перезапущен** с новым `serve.py`, контрольные скриншоты сохранены и проверены в `rebuild/perf-audit/d7_final/hotfix_verify/`.

---

## Завершение этапа D7 и выпуск на 8080 (08.12.2026)

Активная ветка и worktree: **`v652-x20`** (`449f4e1`) в `C:\Projects\sim-cs2-v647a\scratch\v651-perf`.  
Боевой сервер `8080` переключён на `v652-x20`: `http://127.0.0.1:8080/mirage-radar.html` и `http://127.0.0.1:8080/ancient-radar.html`.  
Точки отката: D2 (`3db366b`) — `scratch/rollback_v652_d2_8080/README.txt`; исходная `v649` — `scratch/rollback_v649_8080/`. Корневой каталог `C:\Projects\sim-cs2-v647a` не модифицирован.

### 1. Что выполнено и проверено в D7 ([D7_FINAL_RELEASE_REPORT.md](docs/reports/D7_FINAL_RELEASE_REPORT.md))
- **Сборка и контракты:** релизные страницы `mirage-radar.html`, `ancient-radar.html` и сборки `dist/sim-{mirage,ancient}{-w,}.html`; пройдены `verify_fast --no-cache` (**6/6 PASS**), `gen_maps --check`, `frame_contract --check`, `snap_vars_test`, `nade_physics_test` (**58/58**), `inv_run --strict` 15k Mirage/Ancient (**EXIT 0**), `L2` (Rust=TS `0` расх. `2.19M`/`1.64M`, `I-23 = 0`, `39/40` сцен + `4` улучш. `known`).
- **3-точечный замер (`D1 → D2 → D7`):** график [perf_3point_comparison.svg](rebuild/perf-audit/d7_final/perf_3point_comparison.svg); Node 20k Mirage `avg 3.34 → 2.47 мс`, `p99 19.39 → 14.65 мс`, `max 546.3 → 153.3 мс`; Edge WebGL2 `199.3/199.9 FPS`, JS Heap `-6.65×`/`-9.64×` (`376.5`/`386.7 МБ`), `longTasks = 0`, `Worker` `80/78 КБ/кадр`.
- **Видео MP4 и live `8080`:** 8 уникальных MP4-эпизодов + общий [sim_cs2_v652_x20_showcase.mp4](rebuild/perf-audit/d7_final/videos/sim_cs2_v652_x20_showcase.mp4) ([VIDEO_MANIFEST.md](rebuild/perf-audit/d7_final/videos/VIDEO_MANIFEST.md)), live-приёмка на `8080` (`WK.on=true`, 3D `ready`, FP `noTags`, `0` ошибок).

### 2. Остаточные задачи (вне скоупа текущего релиза)
1. При необходимости адаптировать архивный снимок v1 `mir_stuck_window` (`preserve: false` с D1) и доработать сравнение `b.heardSound` vs `know.heard` в харнессе `meta_know.js` (из-за `HEAR_PRIO` на паре `mirage_slot_T_1700`).
2. При появлении удалённого раннера — опционально запустить `node tools/rebuild/l2.js --request` для 8+8 ПК.

---

## Завершение этапа D6 — визуальная система, обсервер-режиссёр, настройки FPS и аудит HUD/3D (08.12.2026)

Активная ветка и worktree: **`v652-x20`** в `C:\Projects\sim-cs2-v647a\scratch\v651-perf`.  
Демон `8080` (D2-сборка) и замороженные деревья (`v649`, `v650`, `v650a`) не затронуты.

### 1. Что выполнено и проверено в D6 ([D6_VISUAL_OBSERVER_REPORT.md](docs/reports/D6_VISUAL_OBSERVER_REPORT.md), [MAP_VISUAL_AUDIT.md](docs/reports/MAP_VISUAL_AUDIT.md))
- **Меню «Графика», FPS-лимитер и телеметрия (`markup.html`, `style.html`, `view/app.js`):** `#ddPerf` (`auto`/`0`/`30..240`/`custom`), `qual`, `dprCap`, `#perfHud`, `#btnPerfReset`, персистентность `sim-perf-v1`, независимость `64 Гц` симуляции от лимита FPS, `WK_VIEW` для Worker.
- **Обсервер и PiP (`view/observer.js`, `view/view3d-frame.js`, `view/view3d.js`):** `OBS_DIR` + защита `midShot`, `#pipBox` (`tactical` / `arena_cam` / `player_cam` + `.pip-dim`), `140ms` срез `.v3-cut`, `@media (prefers-reduced-motion: reduce)`, фикс раннего `perfSyncQual` и `d3AssetUrl()` для `/dist/`, разводка `#perfHud`/`#pipBox` в Standard и BLAST (`html[data-hud=blast]`).
- **Верификация D6:** 7 скриншотов в `rebuild/perf-audit/d6_visual/*.png` сняты через `playwright-cli.cmd` и осмотрены (`0` консольных ошибок, `overlaps: []`, Mirage 81 чанк / Ancient 165 чанков `ready`), `v652_d6_visual_hud_perf.test.js` (**4/4 PASS**), `verify_fast --no-cache` (**6/6 PASS**), `inv_run --strict` 15k Mirage/Ancient (**EXIT 0**).

### 2. Точный следующий шаг — переход к этапу D7 (финальная интеграция и приёмка)
1. Прогнать полный комплекс интеграционных проверок (`L2`, `snap_vars_test`, `frame_contract`, `gen_maps`, `verify_fast --no-cache`, `inv_run --strict`).
2. Провести 3-точечный замер производительности (D1 baseline -> D2 -> итоговая D7) и записать обязательные MP4-демонстрации этапа D7.
3. Подготовить финальный отчёт приёмки и переключить боевой сервер `8080` на проверенную финальную сборку `v652-x20`.

---

## Завершение этапа D5 — тайминги ETA, прострелы wallbang, аудит звука и приёмка D4/D5 (08.12.2026)

Активная ветка и worktree: **`v652-x20`** в `C:\Projects\sim-cs2-v647a\scratch\v651-perf`.  
Демон `8080` (D2-сборка) и замороженные деревья (`v649`, `v650`, `v650a`) не затронуты.

### 1. Что выполнено и проверено в D5 ([D5_TACTICS_TIMINGS_REPORT.md](docs/reports/D5_TACTICS_TIMINGS_REPORT.md), [SOUND_AUDIT.md](docs/reports/SOUND_AUDIT.md))
- **Калибровка ETA (`engine/know/reach.js`, `ct-early.js`, `brain-t.js`):** `ROUTE_ETA` (`p10/p50/p90` от `spawnearly` + `nav_geom`), `routeContactWindow()`, вертикальный учёт `|dz|>40` в `bzDist()`/`reachStepOne()`, отмена опоздавшего раннего пика и корректировка `K.midOpt` без чтения позиций врага.
- **Прострелы wallbangs (`walls-heights-cover.js`, `items.js`, `smoke-react.js`, `tick-step.js`):** `wbTraceRay()` / `wbCanShoot()` / `wallbangBullet()` / `wallbangTick()` и `bulletLineHit(..., {wallbang:true, dmgMul, wbExit})`. Подключены `mollyAreaEval().smokedOut` и `heAreaEval().allyRisk` в `throw-checks.js`.
- **Аудит звука (`sound.js`, `tick.js`, `shoot.js`, `throw.js`, `bomb.js`, `view/app.js`):** 3D-учёт этажей `dz`, перевод каналов `hit`/`nade`/`plant`/`defuse` на `hearPos(..., occl)`, запрет тихого дефуза через этаж (`dz > 95`), `sndDedup(E)` и охрана `!paused` при показе.
- **Верификация D4/D5:** `verify_fast --no-cache` — **6/6 PASS** (вкл. `v652_d4_nades_tactics` + `v652_d5_timings_wb_sound` и `aim_tests 10/10`), `nade_physics_test` — **58/58 PASS**, `inv_run --strict` 15k Mirage/Ancient — **EXIT 0**, `meta_know.js` — **6/6 чисто**, 12k Mirage/Ancient (`wbShots 9/0` и `20/3`, `stuckBotTicks=0`).

### 2. Точный следующий шаг — переход к этапу D6 (UI, HUD, 3D-камеры, анимации)
1. **Обязательно (§8.7 мастер-плана + глобальные правила):** прочитать и применять дизайн-скиллы `frontend-design`, `impeccable`, `reference-design`, `ui-motion`, `ui-styling`, `ui-ux-pro-max` и использовать `playwright-cli` для реальной визуальной проверки, сравнения композиции, читаемости и плавности без визуальных регрессий.
2. После D6 — **Этап D7** (финальная интеграция, 3-точечный замер производительности vs D1 baseline, запись MP4-демонстраций, приёмка на `8080`).

---

## Завершение этапа D4 — Nades.ai, геометрия гранат, тактики и CT гипотезы (08.12.2026)

Активная ветка и worktree: **`v652-x20`** в `C:\Projects\sim-cs2-v647a\scratch\v651-perf`.  
Демон `8080` (D2-сборка) и замороженные деревья (`v649`, `v650`, `v650a`) не затронуты.

### 1. Что выполнено и проверено в D4 ([D4_NADES_REPORT.md](docs/reports/D4_NADES_REPORT.md))
- **Минимальные зависимости D5 & `H2a` (`DEF_POS_CATALOG`, `OPP_MEM`, §6.7):**
  - `DEF_POS_CATALOG` и `siteDefCenter(k)` (`engine/map/sites-spots.js`) заменили все боевые и гранатные ссылки на `GEO.anchor` (`H2a` → `fixed-d4`).
  - `OPP_MEM` (`engine/team/tactics.js`, `ct-setup.js`, `round.js`): затухание `0.82`, честный сброс на смене сторон, мягкие модификаторы выбора.
  - `sectorCoverageEval`, `flashTeammateRisk`, `mollyAreaEval`, `heAreaEval` (`smoke.js`, `look-peek.js`, `decide.js`, `throw-checks.js`, `self.js`, `damage.js`) закрыли `E3` (`fixed-d4`).
- **Интеграция `nades.ai` (`tools/nades_ai/export_for_mapset.py`, `src/mapset.py`, `engine/nades/*`):**
  - `nades_ai_index.json`: Mirage `502/537` лайнапов и `154/154` комбо (`427.7 КБ`); Ancient `501/546` лайнапов и `106/107` комбо (`351.8 КБ`).
  - `NAI_AIM`, `naiIndex()`, `naiRunup`, оптимизация `nadeSolve()` (`flight.js`) и обновление `nadeguess.json`. `nade_physics_test.js` — **58/58 PASS**.
- **Планировщик, событийные окна (`F7`) и CT гипотезы (`plan.js`, `exec-sync.js`, `brain-t-phases.js`, `brain-ct.js`, `contact.js`):**
  - `execPlanBuild()` / `execPlanScoreCombo()` (полные/partial комбо, очистка в `exuTick()`, защита носителя C4 и `plantspot`), замена `DELAY` (`F7` → `fixed-d4`) на `execRoleReady(b, tt)`.
  - `ctUpdateHypotheses(K)` и `ctBrainRotate(K)` с анти-ping-pong гистерезисом и 100% контрфактической изоляцией CT.
- **Верификация D4:** `verify_fast --no-cache` — **6/6 PASS** (вкл. `v652_d4_nades_tactics.test.js` D4.1–D4.3 и `aim_tests 10/10`), `inv_run --strict` 15k Mirage/Ancient — **EXIT 0**, `meta_know.js` — **6/6 годных пар чисто**, 12k контрольный прогон ускорился до `32.0s` (Mirage, `-52.9%`) и `28.6s` (Ancient, `-71.4%`) при `prob.stall = 0`.

### 2. Точный следующий шаг — переход к этапу D5
1. Калибровка маршрутов ETA (`route_cal`), in-sim библиотека прострелов (`wallbangs`), независимый аудит звуковой системы (`SOUND_AUDIT.md`) и совместная приёмка связки D4+D5.
2. После D5 — этап D6 (обязательно загрузить дизайн-скиллы §8.7 + `playwright-cli`), затем D7 (финальная интеграция, 3-точечный perf, видео-демонстрация MP4 и выкладка `8080`).

---

## Завершение этапа D3 — повторный аудит механик, контракт знаний и 3D-взгляд (08.12.2026)

Активная ветка и worktree: **`v652-x20`** в `C:\Projects\sim-cs2-v647a\scratch\v651-perf`.  
Демон `8080` (D2-сборка) и замороженные деревья (`v649`, `v650`, `v650a`) не затронуты.

### 1. Что выполнено и проверено в D3 ([D3_SECOND_AUDIT.md](docs/reports/D3_SECOND_AUDIT.md))
- **Реестр `MECHANICS_REGISTRY.json` (67/67):** перепроверен весь код Qwen/Antigravity (25 `verified-v650`, 2 `verified-d1`, 1 `refuted-v650`, 17 `fixed-d3`, 21 `calibrated-keep`, 1 `deferred-d4`), включая подтверждение отсутствия `B3` (`hit-slowdown`) и разбор всех 13 владельцев.
- **Перцепция и изоляция (`knowledge.js`, `sound.js`, `intel.js`, `fov.js`, `contact.js`, `round.js`):**
  - Приоритеты `HEAR_PRIO` + `_heardCall`, защита свежего `heardSound`/`lastIntel`, передача `origin="fade"` (`I-16=0`).
  - `reloadHeard` без чтения скрытого `b.weapon.reload` и с голосовой задержкой `readyAt = 0.35*TICK_HZ`; `_fadeVoice[team]`; визуальное смещение в `intel.js`; окно слуха роумера `3*TICK_HZ` и взгляд по `threatEntrances`.
- **3D-взгляд, коридоры и посткилл (`look.js`, `turn.ts`):**
  - Фикс `checkExt` в `pickZonePt` для узких проходов `<200 px`, `ref` через портал соседней зоны, `LOOK.stick` только при `_angOff<0.9`, событийный `LOOK_REPLAN` в `smoothLookFilter`.
  - Удержание post-kill pitch в `lookWantPitchDeg` (`postKillJumps = 0`).
  - **`aim_tests` = 10/10 PASS (`M1 Mirage MAGIXX` впервые полностью зелёный: `badYaw=0`, `bad=0`, `maxPitch=1.52°`)!**
- **Бой, задачи, мёртвый код и не-гранатные якоря:**
  - Контекстный post-kill push/repeek/swing в `fight-state.js`; чистый геттер `taskKeepUntil` + `taskLocksTick` в `task.js`; таймаут/переназначение `fetchCover` в `brain-t.js`; чистка мёртвых веток в `brain-ct.js`/`brain-ct-players.js`; `BAL.stable2nd: true` в `tuning.js`; `siteDefCenter(k)` в `sites-spots.js`/`endgame.js`/`ct-early.js`.
- **Ворота и метаморфика:** `verify_fast --no-cache` — **6/6 PASS** (вкл. `v652_d3_mechanics.test.js`), `meta_know.js` Mirage/Ancient — **7/7 годных пар чисто**.

### 2. Точный следующий шаг — переход к этапу D4 (+ минимальные зависимости D5)
1. Сначала минимальные зависимости D5: каталог позиций обороны (реальные укрытия/LOS/отходы/кроссфаеры — заменить оставшийся гранатный `GEO.anchor`), семейства дефолтов, геометрия/покрытие эффектов гранат, модель памяти о сопернике.
2. Полноценный импорт `data/nades_ai/` в единый версионированный каталог + траекторный bake, физически валидируемый в том же ядре (броски со статики/разбега/прыжка).
3. Каузальный планировщик командных выходов, комбо гранат и многогипотезная реакция CT (без чтения скрытого плана T), событийная синхронизация волн выхода вместо `DELAY` (`F7`) + модель ослепляемых (`E3`).

---

## Завершение этапа D2 — производительность, память и выкладка 8080 (08.12.2026)

Активная ветка и worktree: **`v652-x20`** в `C:\Projects\sim-cs2-v647a\scratch\v651-perf`.  
Замороженное корневое дерево `C:\Projects\sim-cs2-v647a` (`v649`) не менялось; точка отката `v649` сохранена в `C:\Projects\sim-cs2-v647a\scratch\rollback_v649_8080\`.

### 1. Что выполнено и проверено в D2 (`docs/reports/D2_PERF_REPORT.md`)
- **HTTP `/_api/marks` и кэш ресурсов (`tools/marks/serve.py`, `src/marks.js`):** отдача списка сокращена в **764×** (`313.6 МБ → 410.7 КБ`, `6.5–7.1 мс`) с ленивой загрузкой `/_api/marks/<id>` (`99–108 мс`), добавлены `ETag`/`304`/`do_HEAD`/`Range`/`max-age=3600` для `.bin` и `204` на `/favicon.ico`. Пик JS Heap в Edge 3D снизился в **5.1–7.5×** (`2505 → 487.2 МБ` Mirage, `3727 → 496.5 МБ` Ancient).
- **`R-5` и `d3WorkerPose` (`view/draw-map.js`, `view/draw.js`, `view/view3d.js`, `view/view3d-frame.js`):** удалена скрытая 2D-отрисовка под 3D (`D3_NULLCTX`/`D3_NULLGRAD`), добавлен teleport guard (`>120 px` XY, `>80` Z, `!alive`) и сглаживание джиттера доставки Worker.
- **`H-3 / C-7` Worker delta-протокол (`src/snapshot.js`, `src/marks_build.py`, `tools/node/core_build.py`, `view/app.js`):** `__epoch`/`__seq`/`__full` + `resync`, проекция ботов по `FRAME_BOT_FIELDS` с сохранением ссылки `bomb.carrier`, пропуск двойного `mkPack` горячих полей. `worker_check.js --measure=20`: `79.4 / 77.9 КБ/кадр`, `dec 0.47 / 0.46 мс`, `long_by_transfer=0`.
- **Оптимизация тиковых пиков (`paths.js`, `levels.js`, `path-search.js`, `bomb.js`, `save-retake.js`, `lineups.js`, `tactics.js`, `sites-spots.js`):** O(1) `r7PathStale()` (`NAV_GRAPH_VER`/`navGraphBump()`), кэш `BOMB_PATH_C` + O(1)-фильтры в `pickSaveSpot`, `_luSpotC` + отсев по неравенству треугольника в `luBehind`, прогрев `ctProZones` и `spotExposureWarmTick` `3→12`. Mirage Node `max 546.3 → 175.4 мс` (`100%` бит-в-бит `hash9000`); Ancient `p99 all 16.00 → 14.62 мс` (< 15.625 мс).
- **Тесты и Edge WebGL2-матрица:** `v652_d2_perf.test.js` (`2/2 PASS`, в `verify_fast.py`), `sim.js check` (`0` ошибок), `sim.js l0` (`8/8`), `inv_run.js --strict` (`EXIT 0` Mirage/Ancient), Edge WebGL2 (RTX 3070): Mirage `199.6 FPS` (`1% low 161.2`), Ancient `199.9 FPS` (`1% low 188.0`, `max 10.0 мс`, `>16.7: 0`), `pageErrors=[]`, `consoleErrors=[]`.
- **Оценка §4.5 (Rust/Go):** переписывание `serve.py` / сима на Rust/Go отклонено — оптимизированный `ThreadingHTTPServer` + `r7` WASM уже закрыли узкие места end-to-end (`cargo`/`go` в `PATH` отсутствуют).
- **Мастер-план D6:** добавлен п. `8.7` с обязательным применением дизайн-скиллов (`frontend-design`, `impeccable`, `reference-design`, `ui-motion`, `ui-styling`, `ui-ux-pro-max`) и `playwright-cli`.

### 2. Точный следующий шаг — переход к этапу D3
1. Провести повторный аудит механик Qwen и Antigravity по `MECHANICS_REGISTRY.json` и пройти по всем владельцам (`perception`, `knowledge`, `communication`, `look`, `movement`, `decision/task`, `plan`, `fight`, `shoot`, `position`, `nades`, `economy`, `round`).
2. Разобрать и закрыть `mir_magixx_bshort` / `M1 Mirage MAGIXX` (`lookPlan`), оставшиеся синтетические `GEO.anchor`, каналы знаний `A8/B12`, плавность взгляда 3D и метаморфные тесты без всеведения.

---

## Завершение этапа D1 — проверка Qwen, baseline и P0-фиксы (08.12.2026)

Активная ветка и worktree: **`v652-x20`** в `C:\Projects\sim-cs2-v647a\scratch\v651-perf` (база: `v651` `5853796` поверх `v650` `5ba8d85`). Корневое дерево (`v649` `c102a20` / `613761d`) не изменялось. Серверы `8090`/`8091` остановлены после проверки.

### 1. Что выполнено и проверено в D1
- **Правила и план (`059e7cb`):** `docs/plans/SIM-CS2_ULTRA_X20_MASTER_PLAN.md` (rev. 2), раздел 4 (правила экономии разд. 10) в `AGENTS.md`.
- **Независимая проверка Qwen (`docs/reports/QWEN_VERIFICATION.md`):**
  - Подтверждён и исправлен баг **H-1** (`engine/team/tactics.js`, `planWarmTick`): `W.t0` никогда не сбрасывался, оставляя `WARMQ` непрогретой (`ct: 34..50, t: 23..25`). Переведено на детерминированный прогрев без `performance.now()` с разведением `knowSpotBase("CT")` и `knowSpotBase("T")` на разные тики фриза: `WARMQ = 0` перед 1-м live-тиком во всех раундах 1..5, `r1` Mirage `68.17 → 56.03 мс`, Ancient `72.77 → 56.45 мс`, `max` Ancient `296 → 196.8 мс`, битовый паритет `hash9000` (`3044987035` / `1798967314`) сохранён.
  - Подтверждён и исправлен баг **У-18** (`engine/match/items.js`, `engine/team/economy.js`): `reloadSetAmmoFor(b, null)` сбрасывал магазин поднятого оружия обратно в полный (`7 → 30`) на следующем тике в `assist.js:145`; при смерти на пистолете в дроп основного попадали патроны пистолета (`17` вместо `11`). Исправлено через `dropPrimAmmo`/`applyPickupAmmo`.
  - Подтверждено по коду: `C-5` (`decide.js` + `belief.js:60` без утечки), `C-4` (`ctx.avoid` → TS-эталон), `C-9` (`pro.look`/`MCM` удалены), `0f8fc88` (реорганизация без битых ссылок).
  - Выявлен и исправлен дефект методики **`verify_fast.py`**: добавлен кэшируемый шаг `build_dist` перед `aim_tests`, чтобы тесты никогда не гонялись на устаревшем `dist/` (как произошло в `v650`).
  - Разбор спорных сцен: `mir_magixx_bshort` / `M1 Mirage MAGIXX` (`v650 == v651`, легальные шаги `CT0`/`CT4`, выбор края сектора `(582, 594)` в `lookPlan` после сдвига `evalTravel`), `mir_stuck_window` (снимок v1, `CT1` вылез по Z на `121 px < 200`, `CT3` остался в Under).
- **Проверки `v652-x20`:**
  - `node tools/sim.js check`: **PASS** (0 ошибок).
  - `node tools/sim.js l0`: **PASS** (8/8, `15.8 с`).
  - `python tools/dev/verify_fast.py --no-cache`: `check`, `l0`, `diag_tests`, `v650_unit_tests` (включая новый `tools/tests/v652_d1_qwen_fixes.test.js`), `build_dist` — **PASS**; `aim_tests` — `9/10` (`M1 Mirage MAGIXX`, унаследовано от `v650 T4-P2b`).
  - `inv_run.js --strict` (`15 000` тиков): Mirage и Ancient `EXIT=0` (`I-01 = I-04 = I-14 = I-21 = 0`).
  - Smoke-test и парный baseline Edge WebGL2 (RTX 3070, `8090`/`8091`): `pageErrors=[]`, `dc>0`, FP/Worker/freshMatch/pause/back10/`_api/marks` — **OK** (`rebuild/perf-audit/d1_baseline/`).

### 2. Точный следующий шаг — переход к этапу D2
1. Оптимизация `GET /_api/marks` (`313.6 МБ` за запрос, `2.9 с`, пик `usedJSHeapSize 2.5–3.7 ГБ`) и `Cache-Control` для `.bin` в `tools/marks/serve.py` + `src/marks.js` (с сохранением совместимости контракта отметок).
2. Профилирование остатка 1-го live-тика (`38–56 мс`: `pickSpots` / `ct-early` / `igl`) и `nadeSolve` пиков; проектирование и проверка delta-кадров Worker (`mkUnpack 8.8%`) и плавной интерполяции бегущих ботов; устранение `404` при загрузке.
3. Парный замер D2 на `8090` vs D1 baseline, прогон матрицы стресс-тестов и промежуточная выкладка оптимизированного кандидата по шлюзу раздела 4.6 мастер-плана.

---

# sim-cs2 v650 — точка продолжения

## Итоговая контрольная точка программы T0–T6 (07.12.2026)

Программа `T0–T6` выполнена в полном объёме на ветке **`v650`** (рабочая копия `scratch/v649-unified`, код `4bcbd5f`). Корневой каталог `C:\Projects\sim-cs2-v647a` (`v649`, **`http://127.0.0.1:8080/`**, `PID 6852`) остаётся замороженным до явной приёмки и разрешения владельца.

### 1. Что завершено и проверено
- **Агентский контур (`T1a`):** `AGENTS.md`, `rebuild/gen/STATUS.json`, `rebuild/gen/symbols_index.json`, `tools/dev/verify_fast.py`.
- **Диагностика и P1-дефекты (`T2a`–`T2b`):** интеграция `v650a`, строгая приёмка `inv_run`/`l2`, устранение 4 P1-дефектов `v649`, очистка реестров (`task_kinds.json`, `build_rules_known.json`, `unread_results.json`), нормализация `b.facing = DM.wrapPi(...)` (`I-21: 0`), учёт наблюдаемого броска в `MK_SIG.P` (`meta_know.js`) и SHA `meta_know.js` в кэше `l2.js`.
- **Изоляция, архитектура и переносимость (`T4`):** `siteHeat`, `intelKnownKillerPos`, `dmgLo`, `lastShotTick`/`reloadUntil`, единый роумер/2-1-2, общий `evalTravel` и пороги `NAV_STEP_Z`/`FLOOR_TIER_Z`, переносимость `ctSeatRoles`/ретейков/per-map таблиц и `tools/map/map_contract.py`.
- **Механики без жребиев (`T5`):** контекстные сейв T, лёрк, форс/хаф, фейк-плант; снятие `_tagUntil`; контекстный `botLane`; отказ от пути сквозь стены при разрыве графа; фильтр дымов CT; Z в `hasLOS`.
- **3D-устойчивость и производительность (`T3`):** исправления `R-1` (`g:D3`), `R-2` (`#v3LoadNote` + retry), `R-3` (`D3.noTags` + отсечение в FP), `H-5` (`pointInPoly` AABB), прогрев `r7PathUp`, кэш `ctProZones`.
- **Стабилизация Git и очистка диска:** живой `.git` перенесён в `C:\Projects\sim-cs2-v647a\.git`, worktrees починены (`v649`, `v650`, `v650a`), создан проверенный `D:\sim-cs2-backup\2026-12-07\sim-cs2-v650.bundle` (`28` веток), свободно **`26.39 ГБ`** на `C:`.
- **Сводный отчёт и Obsidian:** `docs/reports/V650_FINAL_ACCEPTANCE.md` и `docs/reports/V650_OBSIDIAN_SUMMARY.md`.

### 2. Подтверждённые показатели проверок
- `python tools/dev/verify_fast.py --no-cache`: **PASS** (`check 6.60 с`, `l0 14.96 с`, `diag_tests 11/11`, `v650_unit_tests 19/19`, `aim_tests 10/10`, `availRAM 9231 MB`).
- `inv_run --strict` (`15 000` тиков Mirage/Ancient): **`I-01 = I-04 = I-14 = I-21 = 0`**.
- Headless Chromium (`Mirage`, `R-1/R-2/R-3`): `D3.on = true` и `visualState = "ready"` сохраняются после `freshMatch(3)` и `mkMatchClean()`, `D3.noTags = true` в FP, `pageerrors = []`.
- Полный `L2` (`4bcbd5f`, `807 с`): инварианты `0`, `I-23 = 0` до тика `9016`, Rust = TS (`0` расхождений на `2 007 423` + `1 358 078` проверках), метаморфный набор **`47/0/37`** (`0` утечек), тесты проверок `да`, сцены `38/40` (`mir_stuck_window` доисторически `false` на снимке v1; `mir_magixx_bshort` изменилась из-за честного `evalTravel` у `CT4` в `T4-P2b`).

### 3. Требует решения владельца (не выполнять автоматически)
1. **Визуальная приёмка `v650` и переключение `http://127.0.0.1:8080/`:** сейчас `8080` обслуживает замороженную `v649`. Выкладку `v650` в корень/на `8080` делать только после одобрения владельца.
2. **Опциональный прогон Runner 8+8 (`measure/v650-...`):** не отправлялся без явного согласия владельца.
3. **Реестр сцен `rebuild/scene_registry.json`:** согласовать обновление эталона/статуса для `mir_magixx_bshort` (эффект `T4-P2b`) и `mir_stuck_window` (адаптированный снимок v1).

---

## Контрольная точка для возобновления (06.12.2026, 21:35)

Объединённая версия **`v649`** (коммит кода **`613761d3387726b1e5ba9b72b14c7cbbbe6eaa6a`** на ветке `v649`, worktree `v649-unified`) развёрнута в основной каталог `C:\Projects\sim-cs2-v647a` и работает на **`http://127.0.0.1:8080/`** (`PID 6852`, бекап `v648` в `before-v649-8080`). Изолированный превью-сервер `sim-aim-work` на `8081` позже остановлен.

### 1. Что уже сделано и подтверждено (вплоть до `613761d`)
- Объединены: `35651a8` (`v649d` фризы/лайнапы/меши `world_visual.bin` + `world_finish.bin`), `sim-aim` + `6e5c0b3` (`v649c` 3D-прицеливание и плавность поворотов) и исправление системного застревания по отметке `mark-mirage-m1-t12926-1796573523313.simmark.json` (`move.js`, `levels.js`, `engagements.js`, `tick-step.js`).
- Проверки перед выкладкой и после выкладки на `8080`: `sim.js check` (`0` ошибок), `typecheck` (`0` ошибок), `sim.js l0` (`7/7`), `aim_regression` + `aim_invariants_edge` (`10/10` по матчам `[1, 3, 5]`), `mir_magixx_canopy`/`bshort` (`2/2`), `Under`/`B Apartments`, `t=12926`, `22/22` `preserve`-сцены реестра, `I-15`/`I-22`/`I-23`/`I-24`/`I-29`/нейтральность, 24 000-тиковое сравнение застреваний против `35651a8`, HTTP SHA-256 + `/_api/marks` + живой Worker/3D на `http://127.0.0.1:8080/`. Подробности — `docs/reports/V649_UNIFIED_ACCEPTANCE.md`.

### 2. Статус L0 / L1 / L2 и Runner на контрольной точке
- **L0:** пройден `7/7` (`14.7 с` на `613761d`).
- **L1:** после коммита `613761d` хук записал задание в `scratch/v648-followup/runner-filtered/.git/sim-l1/queue` (`21:27:42`), но фоновый отчёт `613761d*.md` ещё **не сформирован**.
- **L2:** полный `tools/sim.js l2` (все 40 сцен + полный метаморфный набор 84 пар + тесты проверок) для объединённого `613761d` **не запускался** (выборочно пройдены 22 `preserve`-сцены и спец-/нейтральные инварианты).
- **Runner (ПК / GitHub Actions):** прежний прогон `#371` (`598370e`, ветка `v649c` до `35651a8`) завершился ошибкой по 2-часовому таймауту (`1h 59m 10s`, один матч Ancient занимал ~`558.8 с`). Новая заявка 8+8 в `tools/measure/request.json` для объединённого `v649` (`613761d`) ещё **не регистрировалась и не отправлялась**.

### 3. Незавершённые требования
1. Финальная **визуальная приёмка** владельцем установленной сборки `v649` на `http://127.0.0.1:8080/` (включая `t=12926`, POV/Chase, 3D-прицеливание и крыши Mirage).
2. Прохождение полных **L1**, **L2** и (при необходимости перед релизом на main) финальной матрицы **Runner 8+8** на актуальном коммите ветки `v649`.
3. **Очистка диска `C:\Projects` (`~24,0–26,5 ГБ`) и наведение порядка с Git** после одобрения владельцем списка кандидатов.
4. Остановка временного превью-сервера `8081` (`PID 14972`) после приёмки.

### 4. План безопасной очистки диска и переноса Git (НЕ начинать без разрешения владельца)
- **Структура Git на текущий момент:** в `C:\Projects\sim-cs2-v647a\.git` и `scratch/visual-worktree/.git` лежат битые указатели на отсутствующий `C:/Projects/sim-cs2/.git/worktrees/...`. Единственный самодостаточный живой репозиторий (`1203,9 МБ`, `objects/info/alternates` отсутствует, содержит все ветки `v648`–`v649` и `34` worktree) — `C:\Projects\sim-cs2-v647a\scratch\v648-followup\runner-filtered\.git`.
- **Порядок безопасной очистки (~24,0–26,5 ГБ):**
  1. **Не удалять через `rmdir` напрямую `runner-filtered`!** Сначала отвязать устаревшие worktree командой `git worktree remove` из `scratch/v649-unified` (14 папок `v649-followup`: `6,51 ГБ`; 13 worktree `v648-followup`: `6,14 ГБ`; `v649-worktree`: `0,59 ГБ`).
  2. Перенести/интегрировать живой `.git` из `runner-filtered\.git` в `C:\Projects\sim-cs2-v647a\.git` (или оставить чистый worktree/репозиторий в корне без зависимости от `scratch/`), затем `git worktree prune`.
  3. Безопасно удалить дублирующие `preview-*`, временные профили/HTML (`v649-followup`: `~1,0 ГБ`, `v648-followup`: `~0,31 ГБ`), временные `l1_*`/`l2_*` (`1,90 ГБ`), архивы сырых `rec_*.json` в `run-362..371` (`~3,59 ГБ`, опционально оставив `run-368-published` и `run-370-published`), дубль `runner-repo` (`0,34 ГБ`), старые песочницы без активного Git (`movement-integration` `1,85 ГБ`, `visual-worktree` `1,06 ГБ`, `phase2` `0,73 ГБ`) и при подтверждении владельца — `rust-up`/`rust-cargo` (`1,07 ГБ`) и `C:\Projects\sim-cs2-player-mode` (`0,87 ГБ`).
  4. **Строго сохранить:** основной каталог `C:\Projects\sim-cs2-v647a` (`~1,04 ГБ`), `data/demos` (`110,4 МБ`), `tools/marks/saved`, `tools/marks/snaps`, `docs/reports/`, `CHANGELOG.md`, `00_PLAN.md`, `PROGRESS.md`, `HANDOFF.md` и бэкап `before-v649-8080` до окончательной приёмки.

### 5. Точная следующая операция
1. Показать пользователю текущее состояние и получить подтверждение визуальной приёмки `http://127.0.0.1:8080/` и точного перечня удаления из раздела 4.
2. По подтверждению — выполнить безопасную очистку через `git worktree remove` + перенос живого `.git` из `runner-filtered\.git` в `C:\Projects\sim-cs2-v647a` (не трогая сборку на `8080`).
3. При необходимости финальной верификации — выполнить `node tools/sim.js l1`, `node tools/sim.js l2` и зарегистрировать/прогнать финальную матрицу 8+8 Runner для коммита ветки `v649`.

## Итог объединённой интеграции (06.12.2026)

Объединённая версия **`v649`** (фризы `35651a8` + 3D-прицеливание `sim-aim` / `6e5c0b3` + исправление застреваний `mark-mirage-m1-t12926` `physical-detour` / `climb-blocked`) прошла приёмку на Mirage и Ancient, перенесена в основной каталог `C:\Projects\sim-cs2-v647a` и установлена на `http://127.0.0.1:8080/`.

- Рабочая ветка интеграции: `v649` (`scratch/v649-unified`).
- Основные отчёты: `docs/reports/V649_UNIFIED_ACCEPTANCE.md`, `docs/reports/V648_LIVE_MATCH_FOLLOWUP.md`.
- Установленные страницы и 3D-ресурсы в `C:\Projects\sim-cs2-v647a\`:
  - `mirage-radar.html`, `ancient-radar.html`;
  - `data/maps/mirage/world_visual.bin` (`3cbd4a64...`), `data/maps/ancient/world_visual.bin` (`49851841...`), `data/maps/mirage/world_finish.bin` (`f2f5cf6e...`).
- Сбой GitHub Actions `#371` (`598370e`, `b102ff7`) относился к промежуточному дереву `v649c` до оптимизации `35651a8` (тайм-аут `1h 59m 10s` на медленном Ancient).
- Незатронутые рабочие копии в `scratch/` сохранены до решения владельца по результатам аудита дискового пространства.

## Контрольная точка только по фризам

По указанию владельца интеграция прицеливания отложена до готового патча Antigravity. Объединённые опыты остаются в отдельной ветке `v649c`. Манифест `live-integration-final-run-manifest.json` помечен отложенным до регистрации нового задания. На 8080 работает `56b766d`.

Рабочая контрольная точка по фризам `35651a899d71d194015baa68134e25337c737c0c` в `v649d`, рабочая копия `scratch/v649-followup/freeze-only`, точное дерево `d0b7d85b0cd8c38721c6d68f14af89d5e3ccc049`, замороженная `frozen-35651a8`. Содержит `de27354`, прогрев без записи в `BZ.grid` и индекс плотных корзин трассировщика гранат. Файлы Antigravity в ветку не переносились. L0 7/7, включая procguard. Первая попытка до добавления геометрии упёрлась в лимит commit Windows, штатный повтор при достаточной памяти прошёл. Хук заказал L1, новую матрицу Runner для этой ветки не создавали.

Проверены 845 657 вызовов физической трассировки двух карт. Входы и результаты, а также контрольные игровые трассы совпали. Оба набора широких и узких подборов совпали со значениями `de27354`, обновились только отпечатки подготовки. Изолированные тесты с прогревом и без него совпали по `BZ.grid` и игровой трассе до 1600 в матчах 3 и 7 обеих карт. Доказательства `nade-broadphase-built-*.json`, `freeze-only-exposure-*.json`, `nade-trace-broadphase-timings.json`. Точный браузерный профиль `35651a8` выполняется в сессии 3997, итог `realtime-browser-summary-35651a8.json`.

Прогон 370 завершён успешно. У 371 (`47662983593`) при сверке терминального файла ещё не было. Его получает действующий `submit-and-wait.py`. L2 снимка `b102ff7` завершился кодом 1 по инвариантам Mirage (`b102ff7-l2.md`). До готовой передачи Antigravity этот снимок сохраняется для диагностики. После готового патча объединять с `35651a8` на отдельной ветке, повторить зависимую визуальную и полную регрессионную приёмку и только затем устанавливать на 8080. Ожидание Runner остаётся у одного контроллера.

## История прежней попытки интеграции

**Интеграция v649, актуально.** Runner 370 завершён успешно, Actions ID `47635186085`, запрос `50c967f0`, архив `d3e961f2` в `scratch/v649-followup/run-370-published`. Снимок `0d16948`. L2 прошёл обязательные сцены, I-23, метаморфные пары и procguard. Э1 дал 8+8, без переносов более 6 ед. и выходов за пределы карты. I-30 фиксирует тот же порядок T0/T1 на тике 1, что архив 368. Частота застоев выросла с 18,1 до 27,2 на 100 раундов Mirage и с 7,7 до 11,7 на Ancient. Итоговый отчёт 370 действителен для `0d16948`.

**Параллельная работа и новый кандидат.** Пакет `~/.gemini/antigravity/scratch/sim-aim-handoff` проверен по SHA-256. В ветке `v649c`, в `scratch/v649-followup/antigravity-merge`, коммит `71fe33a` объединил 3D-наведение и сценарии Antigravity с `de27354`. Интеграционные тесты выявили три тика с прицелом в грудь по командной информации. Трасса `integration-low-aim-trace.json` подтвердила закрытую линию головы. Коммит `bbfab7e3635145a2a595ee79a6eefcff58b2a7cc` выбирает доступный угол на уровне головы, сохраняет немедленный контакт и изолирует `BZ.grid` от прогрева геометрии, который в L1 `0d16948` менял кэш уже на первом тике. В `bbfab7e` L0 7/7. Сборка и целевые тесты запущены в сессии 34043, журнал `bbfab7e-aim-tests.log`. Основная проверка `bbfab7e` выполняется на `frozen-bbfab7e`.

**После `bbfab7e`.** Чистота `BZ.grid` при прогреве подтверждена на матчах 3 и 7 обеих карт до тика 1600. Все 10 браузерных тестов и Recorder прошли на `b102ff7`, включая 4058, 4228 и новые отметки. У `b102ff7` на снятом в браузере Under обнаружен дополнительный широкий перевод. Исправление `6e5c0b33446b09d69d849b14145dff73a6d01939` удерживает слабые спокойные заявки поста до подтверждения. Целевой повтор Under 145,3 → 2,18°, близких стен нет. B Apartments 12,59° в проверенном окне, CT2 удерживает второй угол 28 тиков. L0 7/7. Полная целевая проверка `6e5c0b3` в сессии 49666, подтверждение в `scratch/v649-followup/6e5c0b3-integration-ready.json`.

**Текущая очередь.** Прогон 371 для `b102ff7` (Actions `47662983593`, запрос `598370e5`) сохраняется. Его результат автоматически появится в `scratch/v648-followup/live649-integration-terminal.json` и `live649-integration-pc-evidence.json`. L2 этого снимка запущен в сессии 77197, `b102ff7-l2.md`. Заявка `a98da8249d6d952b908e38ece30e1fcde3063ebc` для `6e5c0b3` подготовлена в `measure/v649-live-integration-final`. Один автономный контроллер `submit-integration.py --final` в сессии 63767 отправит её после целевой приёмки и успешного терминального события 371, затем соберёт `scratch/v648-followup/live649-integration-final-terminal.json` и `live649-integration-final-pc-evidence.json`. L2 `6e5c0b3` в сессии 82826, итог `scratch/v649-followup/6e5c0b3-l2.md`.

**Следующая операция.** Использовать приёмку 371 для сравнения застоев с 370 и базой 368. Для `6e5c0b3` принять полные отчёты L1/L2 и отдельную финальную матрицу, сверить застывания, инварианты, Recorder и POV. После приёмки выполнить `python scratch/v649-followup/deploy-live.py 6e5c0b3`, затем прямую браузерную проверку 8080. Пока опубликован `56b766d`.

## Контрольные точки до прогона 370

**Доводка живого матча, 06.12.** Кандидат `0d1694818568e2f98e2d4d32b6ead11c7f6e4847`, ветка `v649a`, сборка `scratch/v649-followup/frozen-0d16948`, страницы `preview-0d16948`. L0 7/7. Хук заказал L1, локальный L2 в сессии 86293, результат `scratch/v649-followup/0d16948-l2.md`. Recorder на обеих страницах прошёл, журнал `0d16948-recorder.log`. На 8080 работает ранее принятая `56b766d`.

**Целевые доказательства.** Прежние отметки 4058 и 4228 пройдены на `d2100f0`. POV и Chase подтвердили игрока №3 и участки Under и B Apartments. Две ошибки L2 промежуточного `fcbbb7d` отсутствуют на подготовленных ядрах кандидата. `mirage_slot_T_1700` совпал по входам, знаниям и решениям на всех 900 тиках. `cornerlook_stale_point_at_feet` прошёл, 19 подходящих ботов, 0 углов под ногами. Сохранены `prepared-meta-slot-T-1700.json` и `prepared-corner-scene.json`. Стартовые трассы совпали до тика 1200 на двух картах, 472 узких подбора совпали с расчётом по запросу. Измерения и ограничения в `docs/reports/V648_LIVE_MATCH_FOLLOWUP.md`.

**Браузерный профиль с GPU.** Готов `scratch/v649-followup/realtime-browser-summary.json`. На Mirage максимум кадра при старте 452,6 → 20,3 мс. Около 6887 максимум задержки получения нового состояния 9458 → 145 мс. На Ancient записаны POV и Chase. Измерение выполнено на RTX 3070 при 1×, с одинаковыми ресурсами 3D для сравнения базового и нового движка. Доказательства в реестре. Дополнительный повтор этого замера перед приёмкой не нужен без изменения влияющих входов.

**Активный прогон 369 (`fcbbb7d`).** Actions ID `47629033535`, запрос `7bbc4e03586abedf2df534343db61280dfb7d191`, ветка `measure/v649-live`. `submit-and-wait.py` в сессии 60055. Терминальное событие в `scratch/v648-followup/live649-terminal.json`, файлы в `run-369/`. Локальный L2 этого снимка завершён с двумя указанными выше нарушениями.

**Итоговый запрос 8+8.** `50c967f04263de7aed4aec46de368eb567fdc0b5`, `measure/v649-live-performance`. Автомат `submit-dwell-after-369.py --performance` в сессии 53555 подтвердил ожидание 369 в `scratch/v649-followup/performance-controller-state.json`. После успешного 369 он передаст запрос и сам соберёт результаты. В `scratch/v648-followup/live649-performance-run.json` появятся номер и ID. Отложенные заявки `bca0eb8` и `d2100f0` помечены заменёнными до отправки.

**Следующая операция по событию завершения.** Открыть `scratch/v648-followup/live649-performance-terminal.json` и `scratch/v649-followup/live649-performance-pc-evidence.json`. Автомат выполняет `restore-run.py` и `accept-pc-results.py` с базой 368 из `run-368-published`. Сверить критерии 8+8, отпечатки, инварианты, профили и локальные L1/L2 `0d16948`. При ошибке открыть один соответствующий журнал. После полной приёмки выполнить `python scratch/v649-followup/deploy-live.py 0d16948` и прямую браузерную проверку localhost:8080. До терминального события использовать только запущенный автомат.

**Кандидатные файлы 3D для установки.** `scratch/v649-worktree/data/maps/mirage/world_visual.bin` SHA-256 `3cbd4a64b132c2d590b8d05f47bce3f7da16d123edd5ef051ea72ae6c6d1fad3`. `scratch/v649-worktree/data/maps/ancient/world_visual.bin` SHA-256 `498518410784f9113637103ed00d77c8455c44dc5ebf2a377289bcc62b8a575e`. `data/maps/mirage/world_finish.bin` в коммите, SHA-256 `f2f5cf6e5e5bebb4513351265d62624d382ec3ceef3f88a1fe4f4d975c9fd244`. Бинарные меши нужны при установке вместе со страницами. Observer 2.0 остаётся за пределами задачи.

**Итог 06.12.** Приёмка завершена. Рабочие страницы `56b766d` установлены на localhost:8080, результаты 368, L0/L1/L2 и прямой Playwright на обеих картах сверены. Проверочная ревизия `009fd5a` имеет те же диагностические HTML побайтно. Итоговый коммит документов `5c37f74`. Основные доказательства и ограничения — `docs/reports/V648_MOVEMENT_AND_GAZE.md`. История возобновления ниже оставлена для разбора процесса.

Рабочий каталог `C:/Projects/sim-cs2-v647a`. Для Git использовать `scratch/v648-followup/runner-filtered/.git` с существующими alternates. Корневой `.git` ссылается на отсутствующую рабочую копию. Опубликованные файлы и `main` не менялись.

**Текущая точка, 05.12.** Игровой снимок `56b766dcd1096d7ded55311438e4cd9891c23795`, ветка `v648b`, рабочая копия `final-worktree`, изолированная `frozen-climbturn`. `ba04c77` исправил лестницу и маршруты через огонь, `eabba0b` исправил входы двух сцен. Их диагностические HTML побайтно совпали на обеих картах. `56b766d` дополнительно устранил цикл ожидания у прыжка, поэтому 367 относится к предыдущему снимку.

По последнему успешному наблюдению 367 выполнил 14 из 16 базовых отпечатков. Зафиксированные PID: `13728` Runner.Worker, `4128` сборщик 367, `17204` ожидание 367, `9120` приёмка архива 367, `16916` отправка следующего запроса после 367, `18928` последовательные L1/L2 после финального Runner. Номер следующего прогона автоматически появится в `climbturn-run.json`. Эти сведения сохранены без нового опроса после указания владельца.

**Следующая операция по событию.** После окончания финальной матрицы открыть `climbturn-pc-evidence.json` и `runner-climbturn-summary.json`, сверить 8+8 и критерии приёмки из пункта 1. После окончания L1/L2 сверить `climbturn-levels-state.json` и отчёты из пункта 2. При успешной приёмке выполнить пункт 4. При ошибке открыть один журнал соответствующего процесса с суффиксом `.err` и продолжить с сохранённых результатов. Правила ожидания в §2 `AGENTS.md`. Пока сигнала нет, модель не опрашивает Runner и заканчивает ход.

1. **Runner.** Прогон 367 (`47553836178`, запрос `43beb28`, игра `ba04c77`) уже идёт. После оборванного HTTP-ответа отдельно переоткрыт `wait-for-result.py 47553836178 final`. Сборщик 367 и `accept-pc-results.py` оставались живы. Сигнал `final-terminal.json`, архив `run-367-published/`, сводки `runner-final-summary.json` и `final-pc-evidence.json`. Живой процесс `submit-climbturn-after-367.py` сам отправит следующий запрос на `56b766d` после успешного 367 и восстановления его результатов. Его артефакты `climbturn-run.json`, `climbturn-terminal.json`, `runner-climbturn-summary.json`, `climbturn-pc-evidence.json`. Дубликаты не запускать. После окончания проверить аномалии движения, стрельбу, гранаты, Э1, I-22/I-23/I-30 и профили.
2. **L0/L1/L2.** L0 7/7 на `ba04c77`, `eabba0b` и `56b766d`. L1 первых двух завершились без нарушений. После двух остановок `lowmem` Runner прежний локальный L2 снят, чтобы высвободить память. `levels-after-pc.ps1` живым процессом ждёт терминального сигнала финального запроса и последовательно выполняет L1/L2 `56b766d`, состояние `climbturn-levels-state.json`. Отчёты `runner-filtered/.git/sim-l1/56b766dc.md` и `l2-climbturn.md`. L2 на Windows штатно пропускает тест входов кэша, которому требуются Linux и strace.
3. **Снимки и браузер.** `known-climbturn.log` и `climbturn-preview-state.json` прошли, готовые страницы в `preview-climbturn/`. Прямой снимок 4058 подтвердил те же задачи и цели с безопасными путями, проверка имён задач полного повтора сохранена по умолчанию в `accept-known.py`. Исправление повторного застоя подтверждают `stall-m11-climbturn.json`, `known-climbturn-mirage-11-97341.json`, `stall-m11-valid-turn.json`. POV и тесты выбора области прошли на обоих кандидатах, файлы `camera-climbturn-*.json` и `gaze-scenes-climbturn-*.json`.
4. **Выкладка.** После приёмки перенести два файла из `preview-climbturn/` в `preview/` и применить `python scratch/v648-followup/deploy-local.py 56b766d`. Повторно проверить HTTP обоих HTML и API отметок, запустить живой Worker по реальному адресу без подмены ответа. Завершить отчёт, графики и план с фактическим номером финального прогона. На 8080 пока исходный v648, проверен `before-release-http.json`.

Для локальных команд `GIT_ALTERNATE_OBJECT_DIRECTORIES` = абсолютный `runner-repo/.git/objects`. `NODE_PATH` для Playwright и анализатора: `C:/Users/Mono/AppData/Roaming/npm/node_modules/@playwright/cli/node_modules` и корневой `tools/rebuild/node_modules`. `TEMP/TMP/TMPDIR` = абсолютный `scratch/v648-followup`.

**Обновление 06.12.** Оба прогона завершены. Финальный 368, ID `47566734398`, запрос `35e3308`, архив `run-368-published/`, игра `56b766d`. Матрица и I-22/I-23/I-30 сверены. L1 игры прошёл. В L2 упала только модель допуска на Windows. Ревизия теста `009fd5a` (`procguard-worktree`, замороженная `frozen-procguard`) прошла самостоятельный `procguard_test.py` 9/9 и L0 7/7. Диагностические страницы `009fd5a` и `56b766d` побайтно совпали на Mirage и Ancient. Полный повтор L2 идёт в командной сессии `68016`, итог `l2-procguard-final.md`. Runner больше не нужен для этой правки теста.

Дальше по результату L2. При коде 0 перенести `preview-climbturn/{mirage,ancient}-radar.html` в `preview/`, выполнить `python scratch/v648-followup/deploy-local.py 56b766d` и запустить `scratch/movement-integration/playwright-movement-live.cjs` с `MOVEMENT_PORT=8080`. Затем закрыть пункты v648 в `00_PLAN.md`, обновить отчёт, `CHANGELOG.md` и реестр. Графики 368 уже собраны.

Основной отчёт `docs/reports/V648_MOVEMENT_AND_GAZE.md`. Короткая карта причин в `PROGRESS.md`. Полные архивы прежних контрольных точек лежат в `scratch/v648-followup/history/`. Достаточно читать раздел, относящийся к следующей проверке.
