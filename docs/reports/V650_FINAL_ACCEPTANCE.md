# Итоговый отчёт приёмки программы T0–T6 (`v650`)

**Дата:** 07.12.2026  
**Ветка разработки:** `v650` (рабочая копия `scratch/v649-unified`, базовый коммит `c102a20`, актуальный код `4bcbd5f` + финальный коммит документации)  
**Замороженная витрина:** `http://127.0.0.1:8080/` (`PID 6852`, корень `C:\Projects\sim-cs2-v647a`, ветка `v649`, не изменялась)

---

## 1. Сводка этапов T0–T6 и коммитов

1. **T1a (`18e6f1a`):** Компактная система правил и индексов для агентов (`AGENTS.md`, `rebuild/gen/STATUS.json`, `rebuild/gen/symbols_index.json`), кеширующий раннер `tools/dev/verify_fast.py`, кроссплатформенный `python`/`NODE_PATH` в `tools/`.
2. **T2a (`8c63d71`, `3dfac64`):** Интеграция диагностики `v650a` — исправление `I-10`/`PROB` (ревизия WATCH), строгая машинная проверка JSON, ошибок наблюдателя `evErrs` и критических инвариантов (`I-01`, `I-04`, `I-14`, `I-21`) в `tools/measure/inv_run.js` и `tools/rebuild/checks_lib.js`, валидация булевых ответов сцен в `tools/rebuild/l2.js` (`tools/tests/diagnostics_regression.test.js` `11/11`).
3. **T2b (`ecc5dec`):** Устранение 4 P1-дефектов `v649` — учёт высоты пола (`z`) в `engine/bot/look-peek.js`, `engine/bot/look-threat.js`, `engine/bot/move.js`, единый `navSameFloorZ`/`_progBest`, единая высота прицела/выстрела (`visBotZ`/`firingPitch`/фильтр коридора), проверка стен/огня для `clReady` (`tools/tests/v649_p1_fixes.test.js` `3/3`).
4. **T4-P1 (`ea3f56f`):** Изоляция знаний ИИ — `siteHeat` только по наблюдениям CT (`ctObserveSiteHeat`), `intelKnownKillerPos`/`teamDeath`/`voice` без истинных координат скрытого убийцы, `dmgLo` в `engine/bot/fight.js` и `engine/bot/contact.js` вместо точного `_hitOut`, изоляция `lastShotTick` и `reloadUntil` (`tools/tests/isolation_p1.test.js` `3/3`).
5. **T4-P2a (`b91404c`):** Унификация роумера (`ctRoleRead`, `isRoamer` по `teamTac.CT._roleTake`) и перестроения 2-1-2 без привязки к слоту `CT4`, исправление `.githooks/pre-commit` через `tools/sim.js l0` (`tools/tests/roles_p2.test.js` `2/2`).
6. **T4-P2b (`c84533a`):** Единая оценка времени перехода `evalTravel(actor, target, opts)` (`engine/nav/path-search.js`), миграция `engine/core/tick.js`, `engine/bot/move.js`, `engine/bot/task.js`, `engine/match/bomb.js`, `engine/team/save-retake.js`, `engine/team/lurker.js`, `engine/team/igl.js`, `engine/bot/brain-ct-players.js`, `engine/bot/brain-t.js`, `engine/bot/brain-t-phases.js`, `engine/bot/brain-t-postplant.js`, `engine/bot/assist.js`, `engine/bot/contact.js`; унификация порогов этажей `NAV_STEP_Z = 18`, `FLOOR_TIER_Z = 40`, `CLIMB_FLOOR_TOL = NAV_FLOOR_TOL`, `engine/nav/navmesh.ts` (`> NAV_JUMP_UP`, `<= NAV_STEP_Z`) и `navSameFloorZ` (`tools/tests/travel_p2b.test.js` `3/3`).
7. **T4-P3 (`c6eba56`):** Переносимость карт и проверка схемы данных — работа `ctSeatRoles` (`engine/team/ct-setup.js`) с неполными ролями через `TEAM_ROLES.CT` + `CT_SETUPS` + `POS`, поддержка ретейк-взвешивания на Mirage (`ctSetupHasExplicitRetake`, `ctSetupSiteLoad`, `ctSetupIsRetake`), приоритет per-map таблиц в `engine/team/tactics.js` и `engine/team/economy.js`, предупреждения переносимости в `tools/map/map_contract.py` (`tools/tests/portability_p3.test.js` `2/2` на Mirage и Ancient).
8. **T5-P1 (`f52529c`):** Замена слепых жребиев на контекстные решения и удаление мёртвого кода — `tSaveEvaluate`/`tBestPlantSec` (`engine/team/save-retake.js`), контекстный `fastHit`/`lurkOn` (`engine/bot/brain-t.js`), `wantForce` (`engine/team/economy.js`), контекстный фейк-плант (`engine/match/bomb.js`), исправление порядка объявления `midMass` в `engine/bot/brain-ct.js`, удаление недостижимого постплант-блока и дубля в `engine/bot/brain-t-postplant.js` и `engine/bot/brain-t.js` (`tools/tests/contextual_t5p1.test.js` `2/2`).
9. **T5-P2 (`4ef065d`):** Снятие искусственного hit-slowdown `_tagUntil`/`shotSetTagUntil`, динамический `botLane` по ближайшим союзникам (`engine/nav/path-search.js`), отказ от прямого фолбэка сквозь стены (`buildWaypointPath` возвращает `[]`, `pathLenTo` — `Infinity`), ограничение допуска флешки `nadeAimLimit("flash", true) <= 200`, фильтр вражеских дымов в `engine/nades/decide.js`, передача Z цели в `hasLOS` (`engine/bot/look.js`, `engine/bot/fight.js`, `engine/bot/fight-state.js`), очистка фантомных `BAL.*` (`tools/tests/mechanics_t5p2.test.js` `2/2`).
10. **T3 (`1dbc753`):** Исправление критических дефектов 3D и оптимизация hot-path по аудиту Qwen:
    - `R-1`: исключение `g:D3` из сброса при `mkMatchClean()` (`rebuild/state_classes.json`: `snap = "нет: UI"`);
    - `R-2`: индикатор загрузки `#v3LoadNote`, таймаут 60 с и повтор в `d3LoadVisual` (`view/view3d.js`);
    - `R-3`: `D3.noTags = true` и скрытие моделей союзников ближе `26 px` в режиме `"fp"` (`view/view3d-frame.js`);
    - `H-5`: `WeakMap` AABB-префильтр в `pointInPoly` (`engine/nav/navmesh.ts`), прогрев `r7PathUp()` во фризе (`engine/map/sites-spots.js`), кэш статической геометрии `_CTPZ_CACHE` в `ctProZones` (`engine/team/ct-setup.js`); (`tools/tests/perf_t3.test.js` `2/2`).
11. **Финальная стабилизация проверок (`fe80132`, `53f4f0d`, `7e3ef12`, `4bcbd5f`):**
    - очистка `rebuild/task_kinds.json`, `rebuild/build_rules_known.json`, `rebuild/unread_results.json` (0 предупреждений `check`);
    - расширение `tools/dev/verify_fast.py` на все `v650`-тесты;
    - нормализация `b.facing = DM.wrapPi(...)` в `engine/bot/turn.ts` и учёт перехода через ±π в `freezeLookTick`, что полностью устранило инвариант `I-21` (`43 334 → 0` на Mirage, `52 592 → 0` на Ancient); добавлен тест на `1200` тиков в `tools/tests/mechanics_t5p2.test.js`;
    - добавление наблюдаемого броска гранаты `e.throwUntil > tick` в `MK_SIG.P` (`tools/rebuild/meta_know.js`) и SHA `meta_know.js` в ключ кэша `metaTask` (`tools/rebuild/l2.js`).

---

## 2. Подтверждённые результаты проверок (после финальных правок кода)

### Быстрый контур (`L0` + `verify_fast`)
- `python tools/dev/verify_fast.py --no-cache` на `53f4f0d`:
  - `check`: **PASS** (`6.60 с`) — `0` ошибок границ, `0` новых писателей полей, `0` новых `truth_reads`, `typecheck .ts`: `0` ошибок (`tsc 6.0.2`), `doc_links`: `0` битых ссылок;
  - `l0`: **PASS** (`14.96 с`, `8/8` проверок, включая `procguard`);
  - `diag_tests`: **PASS** (`0.13 с`, `11/11`);
  - `v650_unit_tests`: **PASS** (`12.86 с`, `19/19` тестов по пакетам T2b..T5/T3);
  - `aim_tests`: **PASS** (`47.43 с`, `10/10`);
  - `availRAM = 9231 MB`.
- `node tools/sim.js l0` на `4bcbd5f`: **PASS** (`8/8` за `14.8 с`).

### Производительность `T3` (3000 тиков Node-ядра относительно `4ef065d`)
- **Mirage:** точное побитовое совпадение траектории (хэш `1735978932`), суммарное время `9226 → 8941 мс`, живой тик `liveAvg 4.274 → 4.12 мс`.
- **Ancient:** точное побитовое совпадение траектории (хэш `1933856422`), `totalMs = 7366 мс`, `liveAvg = 3.387 мс`.

### Проверка 3D и HUD в headless Chromium (`R-1` / `R-2` / `R-3`, Mirage)
- После клика `#btn3d`: `D3.on = true`, `D3.visualState = "ready"`, элемент `#v3LoadNote` создан и скрывается (`hidden = true`) после загрузки `world_visual.bin`.
- После `freshMatch(3)` и `mkMatchClean()`: `D3.on = true`, `D3.visualState = "ready"` сохраняются без сброса (`R-1` подтверждён).
- После активации `#v3Fp`: `D3.cam = "fp"`, `D3.mode = "fp"`, `D3.noTags = true` (`R-3` подтверждён), `pageerrors = []`.

### Строгие инварианты на `15 000` тиков (`tools/measure/inv_run.js --strict`, матч 3)
- **Mirage:** `I-01 = 0`, `I-04 = 0`, `I-14 = 0`, `I-21 = 0` (exit `0`).
- **Ancient:** `I-01 = 0`, `I-04 = 0`, `I-14 = 0`, `I-21 = 0` (exit `0`).

### Полный прогон `L2` (`4bcbd5f`, `--par=4`, `807 с`)
- **Инварианты:** Mirage код `0`, Ancient код `0`.
- **I-23:** Mirage и Ancient расхождений нет до тика `9016` (проверка каждые 64 тика, код `0`).
- **Ядро Rust = эталон TS:** Mirage `2 007 423` сверки (`0` расхождений), Ancient `1 358 078` сверок (`0` расхождений).
- **Метаморфный набор знания (`84` пары):** **пройдено `47`, провалено `0`**, непригодно `37` (`0` утечек).
- **Тесты системы проверок:** `build_batch_test.py`, `build_line_endings_test.py` (`1690` файлов), `procguard_test.py`, `build_variants.py --variant-b` (`17 223 КБ`) — **да** (`build_inputs_test.py` штатно пропускается на Windows без `strace`).
- **Реестр сцен (`40` сцен):** `38/40` без нарушений; `known` сцена `molly_path_through_own_fire` перешла в `ok: true`; `2` `preserve`-сцены дали `false` (`mir_stuck_window`, `mir_magixx_bshort`) — подробный разбор ниже.

---

## 3. Разбор двух оставшихся сцен `preserve` (`mir_stuck_window`, `mir_magixx_bshort`)

1. **`mir_stuck_window` (доисторический статус):** подтверждено по архиву L1, что сцена возвращала `false` ещё на `35651a8`, `56b766d`, `0d16948`, `de27354`, `6e5c0b3`, `d2100f0` и `c102a20`. Используется старый снимок формата 1 (`m1794418230042` через переходник `MK_SNAP_UP[1]`), в текущей диагностике застреваний нет (`stalls: []`), оба бота заняли посты ретейка (`CT1` в `120.7 px` с `post: "retakeCover"`, `CT3` с `post: "retakeEntry"`).
2. **`mir_magixx_bshort` (намеренное поведение `T4-P2b`, бисекция `b91404c → c84533a`):**
   - На тике `11210` у `CT4` (Mid, `GALIL`, без кита) оставалось `35.5 с` до взрыва.
   - Старый расчёт по прямой сквозь стены оценивал пеший путь как `24.03 с <= 35.5 с` (`CT4` шёл шагом).
   - Честный `evalTravel` по навмешу с учётом оружия дал `39.46 с > 35.5 с`: `CT4` обоснованно перешёл на бег (`"на шифте не успеть к дефузу"`), издал реальный звук шагов у Window на тике `11527`, что переключило фокус `T3` (`MAGIXX`) с угла B Short (`55–92°`) на свежую угрозу (`148°`).
   - Ошибок 3D-прицеливания нет: `bad = 0` (`lookTarget.z` не терялся), `maxP = 0.91° <= 3°`. Статус сцены в `rebuild/scene_registry.json` не ослаблялся до решения владельца.

---

## 4. Восстановление Git и безопасная очистка диска

- В `D:\sim-cs2-backup\2026-12-07\sim-cs2-v650.bundle` создана и проверена (`git bundle verify` — OK) полная резервная копия всех `28` веток и истории (дополнительно сохранены `sim-cs2-all.bundle` и мелкие уникальные скрипты из удалённых песочниц).
- Живой репозиторий перенесён из `runner-filtered\.git` в корень `C:\Projects\sim-cs2-v647a\.git` (битый 57-байтный указатель удалён). Корень переведён на ветку `v649` через `git symbolic-ref HEAD` + `git reset --mixed` без изменения файлов рабочей копии (`http://127.0.0.1:8080/` не затронут и отвечает `200 OK`).
- Связи worktree восстановлены командой `git worktree repair`:
  - `C:/Projects/sim-cs2-v647a` `[v649]`
  - `C:/Projects/sim-cs2-v647a/scratch/v649-unified` `[v650]`
  - `C:/Projects/sim-cs2-v647a/scratch/v650a-diagnostics` `[v650a]`
- Удалены устаревшие песочницы/временные каталоги (`v649-worktree`, `visual-worktree`, `movement-integration`, `phase2`, `simbuild_*`/`tmp*`/`playwright*` в `v648-followup`, временные `Temp\l2_*`/`t2a_*`), сохранены `run-368-published`, `run-370-published`, `before-v649-8080`, `before-56b766d-8080`, `data/demos/`, `tools/marks/snaps/`, `plot-deps`, `rust-*` и каталоги аудитов Qwen (`8791`).
- Свободное место на диске `C:` выросло до **`26.39 ГБ`** (суммарно с `T1a` освобождено более `25 ГБ`).

---

## 5. Ограничения и следующие действия (требуют решения владельца)

1. На `http://127.0.0.1:8080/` по-прежнему заморожена сборка `v649` (`c102a20`). Пересборка и выкладка `v650` на `8080` не выполнялись до приёмки владельца.
2. Тяжёлый прогон **Runner 8+8** (`tools/measure/request.json` в ветке `measure/…`) и интеграция `v650 → main` не запускались без отдельного подтверждения владельца.
3. Требуется решение владельца по обновлению ожидаемого ответа `mir_magixx_bshort` (и исторической `mir_stuck_window`) в `rebuild/scene_registry.json`.
