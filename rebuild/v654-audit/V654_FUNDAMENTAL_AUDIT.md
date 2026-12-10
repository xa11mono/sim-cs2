# Отчёт о фундаментальном аудите `SIM-CS2` (`a467437`) перед переработкой `v654`

- **Объект аудита:** рабочее дерево `v653-intelligence-audit`, commit `a467437` (строго read-only срез).
- **Эталонная концепция:** `SIM-CS2_TEAM_INTELLIGENCE_v6_fixed.md` (разделы `0–22`) + дополнения пользователя по пространственным целям, точности лайнапов и распределению гранат без искусственных лимитов.
- **Исходные контрольные материалы:**
  - `rebuild/perf-audit/v653_exec_check/MIRAGE_S19_R5_EXEC_AUDIT.md`
  - `rebuild/perf-audit/v653_exec_check/mirage_s19_r5_full_diag.json`
  - `rebuild/perf-audit/v653_exec_check/mirage_s19_r5_2d.mp4` и `rebuild/perf-audit/v653_exec_check/mirage_s19_r5_3d.mp4`
  - База и стенд `nades.ai`: `data/maps/mirage/nades_ai_index.json`, `data/maps/ancient/nades_ai_index.json`, `tools/nades_ai/physics_bench.js`, `tools/nades_ai/lineup_exec.js`, `tools/nades_ai/export_for_mapset.py`, `tools/nades_ai/audit_combos_instas.js`.

---

## 1. Системное подтверждение 6 направлений раскидки (`Mirage` и `Ancient`)

Контрольный разбор `Mirage seed=19 round=5` (`splitA_tetris` + `Stairs Jungle Exec: Sandwich + 2 flashes`) вскрыл **не случайный баг одного раунда, а 6 сквозных архитектурных дефектов**, действующих на обеих картах:

1. **Массовая коллизия 12-символьного `id` + потеря `jump_throw` + игнорирование `lu.tf`:**
   - В `tools/nades_ai/export_for_mapset.py:189` поле `id` режется до `'nai_' + str(provider_id)[:12]` (первые 12 hex ObjectId — это timestamp и prefix без уникального счётчика), а `engine/nades/plan.js:525,643,812` резолвит слоты комбо через `naiLineupById(s.lid)` вместо уникального `s.naiId`.
   - Итог: на **Mirage** `183` из `502` лайнапов перезаписаны при индексации (`319` уникальных `id`), **`110/154` (71.4%)** комбо и **`235/515` (45.6%)** слотов резолвятся в чужой лайнап (`4/4` CT-комбо и `106/150` T-комбо); на **Ancient** `172/501` перезаписано (`329` уникальных `id`), **`87/106` (82.1%)** комбо и **`145/307` (47.2%)** слотов битые. По `s.naiId` на обеих картах резолв составляет **100%** (`515/515` и `307/307`).
   - В `tools/nades_ai/export_for_mapset.py:175,209` при экспорте из стенда скопировано поле `pb.jump = False` (стенд для некоторых режимов кодировал прыжок через `vel_used[2] > 0`, оставляя `pb.jump = False`), из-за чего **`273/273` (100%)** jump-throw на Mirage и **`363/364` (99.7%)** на Ancient потеряли `aim.jump` в `nades_ai_index.json`!
   - `execSlotFlightTicks` (`engine/nades/plan.js:560-566`) проверяет несуществующее поле `lu.aim.t` вместо `lu.tf` → на `100%` базы тайминги синхронизации строятся по хардкоду (`240/160/110/104`).
2. **Разорванное распределение ролей и искусственные ограничения (`plan.js`, `tactics.js`, `lineups.js`):**
   - `chooseTactic` (`engine/team/tactics.js:403`) ставит `initIntent = initCombos[0]` без связи с закупкой и `execPlanBuild` (`engine/nades/plan.js:722`), который молча перезаписывает замысел на `t=20s`.
   - Жёсткий бан носителя C4 `carrier === b` (`plan.js:454,653`, `exec-sync.js:146`, `lineups.js:274`) при наличии мёртвого кода в сортировке (`plan.js:672`), асимметрия `luBehind` (`lineups.js:498-514`), лимит очереди `EXEC_QUEUE_N = 3`, штраф `qA = 1.5` и конкуренция 4 источников гранат (`execPlanBuild`, `naiTacticalTickT`, `lineupTick`, `nadeUseTick`) привели в `s19 r5` к тому, что `T3 (C4)` с 4 гранатами остался с `0` слотами, `T0 (entry)` взял критичный смок `Stairs` и погиб на открытой линии AWP на `29.11s`, а `T2` получил `3` слота сразу с одинаковым `syncThrowTick`.
3. **2D-проверки взаимодействия гранат (`throw.js`, `smoke.js`, `damage.js`):**
   - Проверка `"в дыму погаснет"` (`engine/nades/throw.js:298`) проверяет только 2D-дистанцию без `Z` — из-за этого в **`23/24`** комбо-пар `smoke+molly` на Mirage (`Stairs z=-38` vs `Sandwich z=-168`, `dz=130u`) и **`9/10`** пар на Ancient возникает ложный 2D-конфликт (только по 1 реальному 3D-конфликту на карте!).
   - Аналогичные 2D-проверки без `Z` найдены в `throw.js:299,354`, `damage.js:117-118` (HE разгоняет дым другого этажа), `smoke.js:244,318,386`, 11/13 вызовов `smokeCovered`, плюс двойной `+ VIS_EYE.stand` в `smoke.js:365` и потеря `tz` в `nadeSolve` (`throw.js:42-55`).
4. **2D-подбор альтернатив (`naiSafeAltLineup`, `engine/nades/lineups.js:470-485`):**
   - Подбор по `DM.hypot <= 170 px (425u)` без проверки `Z`, без `callout/goal` и без исключения занятых `naiId` подменил воздушную поп-флешку `A Default (z=+569.5)` на флешку внутри Palace (`z=-20.5`, `dz=590u`, дубль `EXU#4` и `EXU#5`). При этом в `tools/nades_ai/audit_combos_instas.js:58-70` правильный 3D-алгоритм `checkAltCompatibility` уже написан, но не перенесён в runtime.
5. **Отсутствие адаптации и продвижение C4 по таймеру (`exec-sync.js`, `brain-t-phases.js`):**
   - `exuBackup`/`exuReassign` ограничены только `type === "smoke"` (`re < 1`); срыв 2 молотовых и гибель `entry` до `execute` не вызывают пересборки/паузы/перекола; `wave2` (`engine/bot/brain-t-phases.js:326`) пускает C4 через 48 тиков после смерти `entry` независимо от фактического контроля пространства.
6. **Недостоверность EXU и баланса гранат (`exec-sync.js`, `round.js`, `items.js`, `v653_record_round.js`):**
   - Подтверждены все 6 аномалий таблицы Раздела 21: рассинхрон `it.state`/`it.stage`; синтетические `planned`/`bought`; скачок в `effect_active` без броска по ветке `covered`; фиктивный `effect_used` за 1 тик по условию `dSite < 620 px` (`EXU#5` при `aff=0` за стеной в Palace); учёт отказов броска в `engine/match/round.js:322`; исчезновение гранат погибшего без `lost_on_death`; `routeChanges` в `tools/diag/v653_record_round.js:270-276`, считающий любой сброс `post.tag` в `""` (`+3` на 1 бросок).

---

## 2. Аудит 1083 лайнапов, 4-уровневая проверка и чувствительность к позиции

- **Уровень 1A (эталон `database.normalized.json` + `lineup_exec.js` + физика `v653`):**
  - **Mirage (`537` всего / `502` в runtime):** `501 effective`, `9 partial`, `27` нерабочих (`26 miss + 1 blocked_los`). В runtime `nades_ai_index.json` с ложным `st="effective"` лежат **`20`** нерабочих на актуальной физике (`17` по снимку стенда `physics_bench_results.json`), из них `14 walk`, `4 run`, `2 none`.
  - **Ancient (`546` всего / `501` в runtime):** `488 effective`, `11 partial`, `47` нерабочих (`42 miss + 5 blocked_los`). В runtime лежат **`27`**, из них `7 walk`, `14 run`, `6 none`.
  - Причина попадания нерабочих гранат в runtime: `nades_ai_index.json` экспортирован ещё из `scratch/v651-perf`, а в движке нет единого реестра карантина (Раздел 22).
- **Уровень 1B (runtime поля `nades_ai_index.json` на физике `v653`):**
  - Без правок экспорта на Level 1B падают **`258/474` (Mirage)** и **`340/463` (Ancient)** эталонно эффективных лайнапов — в первую очередь из-за потери `jump` и кинематики релиза.
- **Уровень 2 (достижение позиции, `noNavAt` и эксперимент чувствительности):**
  - У **`371/502` (73.9%)** точек на Mirage и **`363/501` (72.5%)** на Ancient `navAt(from.x, from.y, from.z) === null` (точки уперты в стены).
  - В `engine/nades/throw-checks.js:455-462` стоит 2D-допуск **`atLim = 38 px (95u)`** без `Z` + бросок с ходу `here=true`, а в `engine/bot/task.js:574` 90-тиковый таймаут `24 px (60u)`.
  - Экспериментальный прогон смещений для всех статических эффективных лайнапов (`1348` бросков Mirage + `1164` броска Ancient):
    - `0u (0.0 px)` → `100.0% eff` / `0% fail`
    - `4u (1.6 px)` → `91.2% eff` / `7.1% fail` (Mirage), `94.1% eff` / `3.9% fail` (Ancient)
    - `10u (4.0 px)` → `74.1% eff` / `21.7% fail` (Mirage), `82.0% eff` / `14.3% fail` (Ancient)
    - `20u (8.0 px)` → `50.8% eff` / `44.4% fail` (Mirage), `61.9% eff` / `32.3% fail` (Ancient)
    - `48u (19.2 px)` → `28.9% eff` / `65.0% fail` (Mirage), `32.6% eff` / `60.1% fail` (Ancient)
    - `72u (28.8 px)` → `21.6% eff` / `71.5% fail` (Mirage), `23.3% eff` / `68.0% fail` (Ancient)
  - Это доказывает необходимость индивидуального допуска `posTolPx` (от `~1.6–2 px`) и отдельного контроллера точной доводки вместо единого `38 px`.

---

## 3. Пространственная корректность якорей (`Раздел 19`), устойчивость, FoW и сборки

- **3D-аудит статических якорей (`ctspots.json`, `postplant.json`):** ни `ctspots`, ни `postplant` не хранят `z`; при 9-лучевой проверке `90° FOV` из глаз стоя (`z + 64u`):
  - **Mirage `ctspots` (`236`):** `54` (22.9%) центр в стену `<50u`, **`23` (9.7%) `>=78%` (3/4 экрана) перекрыто `<60u`** (`postplant`: `6/131` = `4.6%`).
  - **Ancient `ctspots` (`267`):** `45` (16.9%) центр в стену `<50u`, **`15` (5.6%) `>=78%` FOV перекрыто `<60u`** (`postplant`: `4/129`).
  - Причина: `ct-setup.js:305-308` при провале `hasLOS` выставляет `q.pro = 1`, что в `task.js:408,418` превращается в `exact = true` и отключает даже коррекцию взгляда/точки (кейс CT Palace), а `lookFilter`/`openLook`/`flatWallAhead` работают по 2D `MANUAL_WALLS`.
- **Единый шлюз, частоты, кэши и 6 FoW-утечек:**
  - Задокументированы в `rebuild/v654-audit/V654_DEFECT_REGISTRY.md` (`DEF-V6-13..15`) и `rebuild/v654-audit/V654_COVERAGE_MATRIX.md`.
- **Единство сборок (Раздел 20):**
  - В `a467437` `dist/sim.html` устарел (`MK_BUILD_SHA = a24a7b9d` против актуального `9333966e`); `ancient-radar.html` раздут до `31.26 МБ` из-за двойного встраивания `MAP`; в `*-radar.html` утекает `globalThis.__ev` через `<script id="simCore">`; `simVersion` захардкожен как `версия 317, 15.10` в `dist/sim-*.html` и отстаёт как `версия 652` в `*-radar.html`; отсутствует `build-manifest.json` и runtime-проверка хешей.

---

## 4. Полный попозиционный и базовый индекс артефактов

- Паспорт baseline: `rebuild/v654-audit/V654_BASELINE_A467437.json`
- Матрица 22 разделов: `rebuild/v654-audit/V654_COVERAGE_MATRIX.md`
- Реестр системных дефектов: `rebuild/v654-audit/V654_DEFECT_REGISTRY.md`
- Попозиционный реестр `1083` лайнапов и `260` комбо: `rebuild/v654-audit/V654_LINEUPS_COMBOS_REGISTRY.json`
