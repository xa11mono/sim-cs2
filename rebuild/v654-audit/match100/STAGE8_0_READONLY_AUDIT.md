# Read-only аудит готовности и архитектурный план Этапа 8.0 (`SIM-CS2`)

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
Проверяемый `HEAD`: `fc50399045baa116e1e9bb6ad23166df2c5f06bf` (`fc50399`)  
Финальная кодовая сборка (`engine/` + `dist/` + `*-radar.html`): `8e90ad0` (поверх `bd4d893` Блока 7.8 и `e079a07` хвоста Блока 7.7)  
Режим проведения: **строгий read-only аудит** (без правок кода симуляции, без пересборки артефактов, без изменений в `engine/`, `view/`, `src/`, `data/`, `tools/`, `roadmap.html`, `rebuild/*.json`).

---

## 0. Верификация финальной сборки, коммитов и отчётов Блока 7.8

### 0.1. Проверка цепочки коммитов, диффа и манифеста сборок

1. **Соответствие `HEAD` и финальной сборки (`8e90ad0` → `fc50399`)**:
   - `git rev-parse HEAD` подтверждает `fc50399045baa116e1e9bb6ad23166df2c5f06bf`.
   - `git diff --stat 8e90ad0..fc50399` подтверждает **ноль изменений** в `engine/`, `view/`, `src/`, `data/`, `dist/` и `*-radar.html` после сплита модулей `8e90ad0` (изменены только документация/отчёты и добавлен `tools/dev/verify_block7_5_mutations.js`).
2. **Проверка бинарного и математического манифеста**:
   - Команда `python tools/dev/build_manifest.py --check` завершилась со статусом `"status": "ok"`, `"version": 654`, `"errors": []`.
   - Хеши сборки и детерминированной математики на диске совпадают с [V654_BUILD_MANIFEST.json](../V654_BUILD_MANIFEST.json):
     - `MK_BUILD_SHA = 01eb5033fb0d1b8ee8f05133d4eda021e80f0f3a739a60d94c29fe8edc746a30`
     - `MK_DMATH_SHA = 4025a551a93a16cabfcaf647d52ee878635c4fe2aec23f808560760fffd572f4`
     - `mirageMapSha = 2db0bd0d6f3cd00215cdd797f8ee1b38d8b0b82a674863439c91e5d8df79a59c`
     - `ancientMapSha = 16925b491de640be450960cebb8c5ad4527fe3c6355255a2a6b7f7f0eba3b488`
   - Все 7 собранных артефактов на диске (`dist/core-mirage.js`, `dist/core-ancient.js`, `dist/sim-mirage.html`, `dist/sim-ancient.html`, `dist/sim.html`, `mirage-radar.html`, `ancient-radar.html`) по SHA-256 идентичны манифесту и совпадают с `coreFileSha256` в [BLOCK7_8_NADE_DIAG.json](./BLOCK7_8_NADE_DIAG.json).
3. **Зафиксированные расхождения метаданных (не влияют на бинарную идентичность сборки, но важны для трассируемости)**:
   - В [V654_BUILD_MANIFEST.json](../V654_BUILD_MANIFEST.json) записан `git.commitShort = "bd4d893"` (`generatedAt: "2026-12-14T21:34:17+00:00"`), поскольку `--save-audit` выполнялся непосредственно перед коммитом `8e90ad0`. Фактические хеши 7 артефактов в нём принадлежат финальной сборке `8e90ad0` (что подтверждает `BLOCK7_8_NADE_DIAG.json`, снятый на `gitSha: "8e90ad0"` при `manifestGitSha: "bd4d893"`).
   - Артефакт [BLOCK7_8_SAMESITE_REPLAN.json](./BLOCK7_8_SAMESITE_REPLAN.json) (`runs: 16`, `r7All: true`, `18` свитчей) снят `2026-12-14T20:40:16.706Z` на `bd4d893` (до сплита файлов в `8e90ad0`). Его валидность для `8e90ad0` опирается на прогон `fpdiff = 0` (`3 × 18k` после сплита), а не на прямой повторный прогон `16 × 60k`.
   - Файл `rebuild/gen/STATUS.json` содержит устаревшую отметку эпохи `v652-x20` (`449f4e1`), в то время как [vars.md](../../gen/vars.md), [fields.md](../../gen/fields.md) и [tick.md](../../gen/tick.md) актуальны.

### 0.2. Чёткое разделение статусов утверждений из отчётов 7.2–7.8

| Категория | Что к ней относится (подтверждённая база) | Источник / основание |
|---|---|---|
| **Подтверждено тестами и артефактами финальной сборки `8e90ad0`** | Бинарная целостность 7/7 артефактов (`build_manifest.py --check`: `ok`); 0 `LOOK_OWNER_CONFLICT`, 0 `MULTI_FACING_WRITE_CONFLICTING`, 0 `MULTI_TASK_WRITE_CONFLICTING`, 0 `staleEpochTasks`, 0 `contactHoldFreeze192` в 7 прогонах [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json); 11/15 `REG-*` в `PASS` + `7/7 REG-REACH-*` `ok` на Mirage и Ancient; отсутствие изменений кода после `8e90ad0`; паритет `ppCache ON vs OFF` на `8e90ad0` (`Ancient #120`, 120000 тиков, `exactParity: true`). | [V654_BUILD_MANIFEST.json](../V654_BUILD_MANIFEST.json), [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json), `diag_block7_7_ppsmoke` / прямой прогон `ON vs OFF` на `8e90ad0`. |
| **Заявлено в отчётах (требует учёта ограничений прогона)** | Полный эквивалент `BLOCK7_8_SAMESITE_REPLAN.json` (`16 × 60k`) на `8e90ad0` (снят на `bd4d893`, перенесён через `fpdiff = 0` на `3 × 18k`); закрытие `KNOWN_FAIL` с малой выборкой (`REG-002`: 1 проверка на Mirage и 0 `NOT_COVERED` на Ancient; `REG-014`: 2; `REG-012`: 3; `REG-003`/`REG-011`: 5); отсутствие скрытых FoW-чтений сверх `truth_known.json` (проверялось старым детектором со слепыми зонами). | [BLOCK7_8_ACCEPTANCE_REPORT.md](./BLOCK7_8_ACCEPTANCE_REPORT.md), [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json), [truth_known.json](../../truth_known.json). |
| **Непроверенные гипотезы** | Что введение единого `IntentProposal` без дополнительной расчистки 183 `MULTI_TASK_WRITE_SEQUENTIAL` не изменит скрытые последовательные зависимости в `teamBrains()` / `stepBot()`; что все 37 `"потенциально ошибочное"` мест из `unread_classified.json` безопасны; что 1-тиковый лаг обновления `b._sawEnemy` в `resolveEngagements()` после `teamBrains()` не создаёт редких рассинхронов при арбитраже. | [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json), [unread_classified.json](../../unread_classified.json), [tick-step.js](../../../engine/core/tick-step.js). |
| **Открытые вопросы (требуют решения в 8.0 / 8.1 / приёмке)** | 1) Ручная визуальная приёмка Блока 7.8 владельцем; 2) Сроки и порядок исправления 4 оставшихся `KNOWN_FAIL` (`REG-001`, `REG-004`, `REG-006`, `REG-013B`); 3) Перевод единственной `"подтверждённая ошибка"` из `unread_classified.json` (`brain-t.js:423` `fetchCover`); 4) Граница очистки `78` хардкодов карт (Этап 8.1) и 19 файлов `engine/` > 600 строк. | [BLOCK7_8_MAP_HARDCODES_REGISTRY.md](./BLOCK7_8_MAP_HARDCODES_REGISTRY.md), [V654_BACKLOG.md](../V654_BACKLOG.md), [HANDOFF.md](../../../HANDOFF.md). |

---

## 1. Цели и границы Этапа 8.0

### 1.1. Главная цель Этапа 8.0
Перевести принятие решений ботов и командных подсистем от императивных прямых перезаписей и 10 защитных костылей-блокировок (`_locks`) к **единому контуру арбитража намерений (`IntentProposal`)**:
- модули предлагают намерения (`propose`), а не принудительно перезаписывают поля состояния бота;
- один явный арбитр сопоставляет приоритеты, совместимость каналов, `planEpoch` и активный жизненный цикл (`assign -> execute -> release/handoff`), снимая необходимость обходных `_locks`;
- результат решений зависит от данных и контракта приоритетов, а не от случайного порядка вызовов в `teamBrains()` и `stepBot()`.

### 1.2. Жёсткие границы Этапа 8.0 (что НЕ входит в 8.0)

| Область | Относится к 8.0? | Где выполняется | Причина разделения |
|---|---|---|---|
| Единый интерфейс `IntentProposal`, арбитраж задач/взгляда/движения/гранат/боя, вывод 10 `_locks`, отказ от `_cbs` замыканий | **Да (ядро 8.0)** | `8.0.0–8.0.5` | Архитектурная унификация без изменения игровой физики и баланса. |
| Закрытие слепых зон FoW-детектора и трассировка причин решений (`DLOG.dec`) | **Да (подготовительный `8.0.0`)** | `8.0.0` | Необходимо до миграции арбитража, чтобы не сломать изоляцию знаний и детерминизм. |
| Рефакторинг 78 оставшихся хардкодов именованных зон/карт (`Mirage`/`Ancient`) | **Нет** | **Этап 8.1** | См. [BLOCK7_8_MAP_HARDCODES_REGISTRY.md](./BLOCK7_8_MAP_HARDCODES_REGISTRY.md): в `7.8.3` перенесены `10` (через `mapSiteKeys()`), `78` отложены в 8.1 во избежание смешения рисков. |
| Перестройка реплей-режима и `rpWorldWith` подмены глобалов (`modes.js:250-278`) | **Нет (только контракт `DLOG.observed` и защита от ломки)** | **Этап 8.2** | `rpWorldWith` временно подменяет глобалы симулятора; 8.0 не должен добавлять несериализуемых замыканий или новых глобальных хранилищ. |
| Доработки Observer / 2D-3D UI / новых визуальных режимов | **Нет** | **Этап 8.3** | `view/` (`view3d.js` 1523, `view3d-frame.js` 1224, `app.js` 974, `observer.js` 777, `scoreboard.js` 620) не меняется до стабилизации контрактов ядра. |
| Поведенческая балансировка весов `look-threat` / экономика / новые тактики | **Нет** | По решению владельца отдельно | В 8.0 действует принцип инвариантности (`shadow-mode` с `fpdiff=0` на первом шаге, затем минимальные контролируемые дельты). |

---

## 2. Независимые источники решений, которые ещё существуют в коде

Анализ [tick-step.js](../../../engine/core/tick-step.js) (`stepTick`, `stepBot`) и [contact.js](../../../engine/bot/contact.js) (`teamBrains`) показывает последовательный каскад независимых генераторов решений в одном тике:

1. **Этапы `stepTick()` (`engine/core/tick-step.js:101-130`)**:
   - **Знания до мозга команды**: обновление слуха, инфы, бомбы и зонных гипотез (`teamKnowledge` / `belief`), но **без** обновления визуальных пар `_sawEnemy` текущего тика.
   - **`teamBrains()` (`engine/bot/contact.js:488-507`)** — внутри одного вызова последовательно работают:
     1. `bombTick()` (сброс/таймеры/урон бомбы);
     2. `routeTick()` (`engine/bot/task.js` — продвижение маршрутных шагов, `proSnap`, тайминги сбора);
     3. `bots.forEach(hurtReactTick; contactTick)` (`contact.js` — реакция на выстрелы, смоки, гранаты, контакты, локальные `assignNade` и `setPost`);
     4. `bots.forEach(ctDelayNade)` — CT анти-раш / задержка гранат;
     5. Периодические `lowHpBack` (`tick % 8 === 2`), `finishPush` (`tick % 8 === 4`), `endgameBrain()`;
     6. `lineupTick(); smokeEdgeTick(); smokeLineTick(); fireSmokeTick();` — независимые корректировщики позиций/гранат до IGL;
     7. `tBrain(); ctBrain();` — командные стратегические решения (включая `tBrainSetup`, `tBrainExecute`, `tBrainPostplant`, `tIglReplan`, `tRequestExecute`, `ctBrainCall`, `ctBrainRotate`);
     8. Условный повторный `lineupTick()` сразу после перехода фазы в `execute`;
     9. `smokeEdgeRestore()`, `weaponPickupTick()`, `itemPickupTick()`, `reloadPeek`, `assistPeek`, `smokeFadeTick()`, `awpSmokeTick()`, `bombPassTick()`.
   - **`nadeBrains()` и `updateNadeTasks()`** (`engine/nades/`) — планирование раскидки, `EXU`, `tPostplantImprovSmoke`, `assignNade`, подготовка и отсчёт броска.
   - **`tClearCalls()`** (каждые 16 тиков) и **`stepBot(b)`** (индивидуальное исполнение: `updatePost`, `updateReload`, `updateRoamer`, `floorViewTick`, `moveWalkTick`, `knifeTick`, `prePeekTick`, `exposedShiftTick`, `jumpCheckTick`, `moveSpeedTick`, `fightCycleTick`, `navLandedDescentAction`, `ladderTick`, шаговое движение).
   - **`resolveEngagements()` (`engine/bot/engagements.js:14-22`)**:
     - `engSee()` → `engTarget()` → `engDecide()` → `engRetreatCheck()` → **`lookTick()`** → `engShoot(pairs)`.
     - **Критическая зависимость порядка**: `_sawEnemy` и `_nearestEnemyBot` обновляются в `resolveEngagements()` **после** `teamBrains()`, `nadeBrains()` и `stepBot()`. Вся стратегическая логика начала тика читает визуальный контакт **прошлого тика** (лаг 1 тик).
   - **Пост-боевые подсистемы**: `smokeSpamTick()`, `wallbangTick()`, `infoFallbackTick()`, `smokeHeTick()`, `checkRoundEnd()`, `probTick()`.

---

## 3. Полная матрица текущих писателей

Источники: [owners.json](../../owners.json), [fields.md](../../gen/fields.md), [vars.md](../../gen/vars.md), [BLOCK7_8_TASK_INVENTORY.md](./BLOCK7_8_TASK_INVENTORY.md), [state_classes.json](../../state_classes.json).

| Канал / состояние | Основные писатели (файлы / функции) | Масштаб вызовов / записей | Текущий механизм защиты |
|---|---|---|---|
| **Задачи и посты (`post`, `_task`, `_taskT`)** | [task.js](../../../engine/bot/task.js) (`setPost` / `taskArbiter`), [brain-t.js](../../../engine/bot/brain-t.js), [brain-t-phases.js](../../../engine/bot/brain-t-phases.js), [brain-ct.js](../../../engine/bot/brain-ct.js), `assist.js`, `contact.js`, `ct-early.js`, `endgame.js`, `smoke-react.js` | `setPost`: **135 вызовов в 24 файлах**; `_task` инкапсулирован через интерфейс `task.js` | `TASK_LEVEL`, защита от дёрганья + **10 `_locks`**, проверяемых вручную (`_probeLock`, `_postLock`, `_replanLock`, `_earlyLock`, `_smokeLock`, `_avoidPeekUntil`, `_pushLock`, `_fillLock`, `_execLock`, `_exuLock`) |
| **Взгляд (`facing`, `lookTarget`, `lookReason`, `_aimPitch`)** | [look-arbiter.js](../../../engine/bot/look-arbiter.js) (`lookArbiter`), [turn.js](../../../engine/bot/turn.ts) (`lookTick`), [look.js](../../../engine/bot/look.js) (`lookCands`) | Пишет единый арбитр `lookArbiter` / `lookTick`, заявки формируют ~8 подсистем (бой, угрозы, пост, путь, гранаты, додж флешки, бомба) | Единый владелец `facing` работает (`0 LOOK_OWNER_CONFLICT` и `0 MULTI_FACING_WRITE_CONFLICTING`), но нестабильность `LOOK_LEVEL.angle` вызывает `REG-006` |
| **Маршрут и движение (`path`, `pathIdx`, `walking`, `curSpeed`, `baseX/Y`, `_climb`)** | [move.js](../../../engine/bot/move.js) (`movePath`, `moveWalkWhy`, `moveRunWhy`), [path-search.js](../../../engine/nav/path-search.js) (`navLandedDescentAction`), [levels.js](../../../engine/nav/levels.js), [fight.js](../../../engine/bot/fight.js) (`fightCycleTick`) | `movePath`: **43 вызова в 13 файлах**; `fightCycleTick` может перехватывать `curSpeed`/`walking` поверх маршрута | Частичные проверки `moving`/фаз, отсутствие единого контракта с боевым циклом и гранатами |
| **Гранаты (`nadeTask`, `EXU`, бросок)** | `engine/nades/` (`assignNade`, [exec-sync.js](../../../engine/nades/exec-sync.js), [decide.js](../../../engine/nades/decide.js)), [contact.js](../../../engine/bot/contact.js) (`contactTick`, `ctDelayNade`), `postplant` | `assignNade`: **58 вызовов в 14 файлах**; `EXU.items` с `verify_block7_5_mutations.js` | Проверки занятости `b.nadeTask` + частичная защита `exuIsExec`; **конфликт между индивидуальными `contactTick` и командным планом EXU** (см. `REG-004`) |
| **Боевой режим (`state`, `holding`, `_fc`)** | [fight-state.js](../../../engine/bot/fight-state.js) (`fightState`, `decideActionR`), [engagements.js](../../../engine/bot/engagements.js) (`engDecide`, `engRetreatCheck`) | `fightState`: **3 вызова в 2 файлах**; обнуление `_fc` только в `fcEnd` | Централизация писателя уже выполнена; решения зависят от `b._sawEnemy` прошлого тика и перекрывают скорость движения |
| **Память, знания и угрозы (`KNOW`, `CLEARZ`, `belief`, `REACH`, `teamIntel`, `ecoKnow`, `playerMem`)** | [knowledge.js](../../../engine/know/knowledge.js), [look-threat.js](../../../engine/bot/look-threat.js), `team-knowledge`, [economy.js](../../../engine/team/economy.js) | Чтение/обновление на шагах знаний до `teamBrains()` + на смерти/звуке (`exuOnDeath`, `intelDeath`, `hearReal`) | `truth_known.json` (73 записи), `ecoKnowQuery`, `playerMemSnapshot`; сохраняется риск устаревания якорей и дублирования угроз при плохих входах |
| **Тактические планы и бомба (`teamTac`, `bomb`)** | [igl.js](../../../engine/team/igl.js) (`tPhaseSet`, `tRequestExecute`, `tPendingExecTick`, `tIglReplan`), [brain-t.js](../../../engine/bot/brain-t.js), [brain-ct.js](../../../engine/bot/brain-ct.js), [ct-setup.js](../../../engine/team/ct-setup.js), [bomb.js](../../../engine/match/bomb.js) (`bombActAbort`, `bombFleePoint`) | Единый `tPhaseSet` и `tRequestExecute` с `planEpoch` у T; CT — набор разрозненных флагов в `ctBrain*` (`ctBrainCall`, `ctBrainRotate`, `ctBrainSave`) | `tRequestExecute` сериализует `action.kind`, но сохраняет реестр замыканий `_cbs.m[cbId]`; CT не имеет единого аналога `planEpoch`/`ctRequestPlan` |
| **Межмодульные глобалы** | Сводный реестр [vars.md](../../gen/vars.md) | **79 кросс-файловых глобальных переменных из 1047** пишутся вне файла-объявления | `coreMatchReset`, [owners.json](../../owners.json), правила Р-1..Р-17 (`build_rules_known.json`) |

---

## 4. Точки перезаписей, устаревших решений, конфликтующих намерений и потери контекста

По данным [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json), [BLOCK7_8_TASK_INVENTORY.md](./BLOCK7_8_TASK_INVENTORY.md), [unread_classified.json](../../unread_classified.json) и [state_classes.json](../../state_classes.json) на финальной сборке зафиксированы следующие структурные проблемы:

1. **Многократная запись задач в одном тике (`MULTI_TASK_WRITE_SEQUENTIAL`)**:
   - В 7 прогонах по 12k тиков в [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json) насчитано **183** случая `MULTI_TASK_WRITE_SEQUENTIAL` (`27 + 19 + 21 + 32 + 25 + 22 + 37`) при **0** `MULTI_TASK_WRITE_CONFLICTING`.
   - Это значит, что конфликты не выходят за пределы правил детектора, но в одном и том же тике задача с более высоким приоритетом или следующий этап `teamBrains()` затирает решение предыдущего слоя (вместо единого выбора победителя по набору предложений).
2. **Осцилляции задач (`taskOscABA`: 15 эпизодов в 7 матчах) и 5 типовых окон конфликтов**:
   - Типовые окна конфликта между подсистемами (по [BLOCK7_8_TASK_INVENTORY.md](./BLOCK7_8_TASK_INVENTORY.md)): (1) `probe` ↔ `nadeTask`, (2) ранняя смена сайта / `tBrainSiteSwitch` ↔ активный `tBrainSetup`/`EXU`, (3) `tBrainBomb` / прикрытие сброшенной бомбы (`fetchCover`) ↔ боевые и позиционные посты, (4) `contactTick` / уход от гранаты или выстрела ↔ `EXU` лайнап, (5) `CT` ротация ↔ удержание угла / поджим.
3. **Игнорируемые отказы арбитра (`unread_classified.json`)**:
   - Из 124 проанализированных мест, не читающих ответ `setPost`/`assignNade`: **71** — намеренное, **15** — недостаточно данных, **37** — потенциально ошибочное и **1** — **подтверждённая ошибка** (`brain-t.js:423`, `tBrainBomb -> setPost("fetchCover")`: **13 194 отказа из 36 885 вызовов**, арбитр отказывает прикрывающему из-за задачи уровня >= 6, отказ не проверяется, сборщик ждёт несуществующего прикрывающего — бомба остаётся лежать).
4. **Потенциальная потеря контекста при смене раунда / `newMatch` / `snapshot`**:
   - В [state_classes.json](../../state_classes.json) из **1 566** записей состояния **236** полей бота помечены классом `"матч"` (без автоматического сброса в `resetRound`, очищаются только в `BOT_INIT` при `freshMatch()`). При сохранении артефакта/серии или рестарте раунда такие поля являются скрытыми источниками устаревших флагов, пока не привязаны к `epoch` / `roundNum` или явному сбросу.
   - В `tRequestExecute` ([igl.js:60,78,93-95](../../../engine/team/igl.js)) по-прежнему остаётся ветка реестра JS-замыканий `_cbs.m[cbId]`: если вызов передал `opts.onExecute`, замыкание живёт вне JSON-снимка и теряется/залипает при `mkSnapExt`/`mkExtRestore` (сериализуемый `tExecRunAction` закрывает только ветки с `action.kind`).
5. **Крупноразмерные монолиты (> 600 строк)**:
   - В `engine/` насчитывается **19** файлов длиннее 600 строк (топ: `exec-sync.js` — 952, `move.js` — 861, `look.js` — 830, `brain-t-phases.js` — 828, `task.js` — 808, `fight.js` — 772, `path-search.js` — 759, `levels.js` — 756, `ct-setup.js` — 694, `events.js` — 684, `geometry3d.js` — 683, `tick-step.js` — 662, `flight.js` — 656, `knowledge.js` — 651, `sites-spots.js` — 629, `economy.js` — 627, `igl.js` — 623, `brain-ct.js` — 610, `plan.js` — 605), в `view/` — **5** файлов (`view3d.js` — 1523, `view3d-frame.js` — 1224, `app.js` — 974, `observer.js` — 777, `scoreboard.js` — 620). В 8.0 их не нужно переписывать целиком, но интерфейс предложений `IntentProposal` должен отделить генерацию намерений от арбитража внутри ключевых точек (`task.js`, `igl.js`, `exec-sync.js`, `contact.js`, `move.js`).

---

## 5. Целевая модель предложений действий (`IntentProposal`) и единого жизненного цикла

Базовый черновик [STAGE8_0_ARCHITECTURE_PLAN.md](./STAGE8_0_ARCHITECTURE_PLAN.md) задаёт правильное направление (`IntentProposal`, матрица 6 каналов, снятие 10 `_locks`, отказ от порядка вызовов). Для реального внедрения в `engine/` его необходимо уточнить следующими обязательными элементами:

### 5.1. Расширенная схема `IntentProposal`
```js
IntentProposal = {
  id,            // детерминированный ключ источника + цели (без Math.random)
  botId,         // id бота (или "TEAM:T" / "TEAM:CT" для командного плана)
  source,        // "igl" | "tBrain" | "ctBrain" | "exu" | "contact" | "fight" | "bomb" | "assist" | "nav"
  channel,       // "plan" | "task" | "nade" | "move" | "look" | "stance" | "fight"
  kind,          // семантика ("fetchCover", "lineup:exec", "retreat", "rotate", ...)
  priority,      // уровень (аналог TASK_LEVEL / LOOK_LEVEL) + детерминированный tie-break по score/sourceOrder
  epoch,         // teamTac[team].planEpoch (обязателен для командных и exec намерений)
  round,         // roundNum (защита от утечки через границу раунда)
  ttl,           // срок жизни в тиках или tick-метка истечения
  lockMask,      // битовая/строковая маска занятости ("exu:crit", "bomb:plant", "combat:duel", ...)
  requiresAck,   // обязан ли инициатор обрабатывать отказ арбитра (для парных вроде fetchCover/bombEscort)
  payload,       // данные канала: { pt, look, pathOpt, nadeSlot, actionKind, ... } (только JSON-сериализуемые!)
  why,           // строка причины для DLOG.dec / IntentDecisionTrace
  onReject       // код/реакция отмены (ТОЛЬКО сериализуемый actionKind, никаких JS-замыканий!)
}
```

### 5.2. Единый жизненный цикл намерения (внутри тика и между тиками)
1. **`propose`** — каждая подсистема в своей фазе формирует `IntentProposal` и складывает в буфер тика `bot._intents` (или командный буфер), **не** мутируя `post`, `nadeTask`, `facing`, `curSpeed`, `path` напрямую.
2. **`validate`** — отсеивает предложения с устаревшим `epoch !== teamTac[team].planEpoch`, неверным `round`, невыполнимыми гео/физическими ограничениями (`hasPath`, доступность гранаты, запреты `navReachedDescent`).
3. **`arbitrate`** — единый арбитр на канале (с учётом матрицы совместимости между каналами) выбирает победителя строго по детерминированному ключу `(priority, subScore, sourcePrecedence, id)`, **независимо от порядка** поступления предложений в буфер.
4. **`commit`** — записывает состояние единственному владельцу поля и фиксирует отказ проигравших в `DLOG.dec` / `IntentDecisionTrace`. Если у проигравшего/отменённого предложения `requiresAck === true` (например `fetchCover` при падении арбитража), парное намерение (`fetchBomb` / `escort`) немедленно получает сериализуемый сигнал `reject:cover_denied`, чтобы не висеть в бесконечном ожидании.
5. **`execute`** — движение, прицеливание и физика (`stepBot`, `move`, `turn`, `engagements`) исполняют только зафиксированное решение текущего тика.
6. **`release / handoff`** — при смерти, падении `epoch`, переколе или завершении EXU-гранаты активное намерение явно закрывается и освобождает связанные слоты (или передаёт backup-исполнителю).

### 5.3. Замена 10 `_locks` контрактами арбитра

| Существующий lock (`owners.json`) | Текущий хак | Целевая замена в 8.0 |
|---|---|---|
| `_probeLock`, `_postLock`, `_pushLock`, `_fillLock`, `_earlyLock` | Подсистема ставит таймер на боте и проверяет его вручную | Декларативный `priority` + минимальный `holdUntil` (с правом прерывания при появлении угрозы более высокого приоритета `combat`/`evade`/`bomb`). |
| `_replanLock`, `_execLock`, `_exuLock` | Ручная защита задач EXU/перекола от перезаписи | Проверка `epoch === tt.planEpoch` + канал `"nade:exec"` совместим с `"move"`/`"look"` ровно по правилам EXU-слота. |
| `_smokeLock`, `_avoidPeekUntil` | Блокировка выхода/взгляда после смока или урона | Канал `"move"` / `"look"` принимает отрицательное ограничение (`constraint`) в арбитр вместо прямой блокировки `setPost`. |

---

## 6. Разрешённые данные на каждом этапе принятия решения

| Этап тика | Что разрешено читать | Что разрешено писать | Что строго запрещено |
|---|---|---|---|
| **1. Восприятие (`Perception`)** | Геометрия карты, 3D-физика, дымы, `visParts`, звук, события смерти/выстрела | Поля восприятия текущего бота (`_visible`, `heardSound`, `hurtFrom`) | Принимать тактические решения, менять `post` / `facing` / `nadeTask` |
| **2. Знания и модель мира (`Knowledge / World Model`)** | События восприятия команды, история раундов (`ecoKnow`, `playerMem`), граф зон `BZ` | `KNOW`, `TEAMK`, `belief`, `REACH`, `CLEARZ`, `zoneThreat` | Читать истинные поля живых/невидимых врагов (`truth_known` бан) |
| **3. Командный план (`Team Plan / IGL / EXU`)** | Командные знания `TEAMK`, живые/роль тиммейтов, экономика, таймер раунда, `bombKnownFor` | `teamTac`, `planEpoch`, командные слоты `EXU` и командные `IntentProposal` | Прямое вмешательство в физику движения или обход арбитра задач игрока |
| **4. Генерация предложений (`Intent Generation`)** | Командный план, локальная модель угроз, собственное состояние бота и инвентарь | Только объекты `IntentProposal` в буфер арбитра (плюс локальные счётчики cooldown) | Прямая запись `post`, `_task`, `facing`, `path`, `nadeTask`, чужих `_locks` |
| **5. Единый арбитр (`Arbitration`)** | Все валидные `IntentProposal` тика, текущее зафиксированное состояние, матрица совместимости | Единственная запись состояния-владельца + запись в `DLOG.dec` + уведомление `onReject` | Выбор побеждающего намерения в зависимости от порядка вызова генераторов |
| **6. Исполнение и физика (`Actuation / Nav / Combat`)** | Зафиксированные цели каналов, локальная геометрия/коллизии/лестницы, баллистика гранат | Физические координаты, скорость, угол обзора, выстрелы, детонации | Пересмотр стратегических планов или тихое переключение тактики команды |

---

## 7. Сохранение информационной изоляции и запрет скрытой истины

1. **Текущее состояние (по [truth_known.json](../../truth_known.json))**:
   - В реестре `truth_known.json` учтены `73` места обращений: **`55` — `"свои"`**, **`10` — `"движок"`**, **`8` — `"восприятие"`**, **`0` — `"истина"`**.
2. **Подтверждённые слепые зоны текущего детектора `truth_reads.js` (прямо перечислены в шапке `truth_known.json`)**:
   - детектор сейчас отслеживает только: (1) обходы `bots` с фильтром врага по стороне, (2) чтение `bomb` в коде `ctBrain`, (3) `var o = teamBot(id)` и передачу объекта в функцию;
   - **НЕ охвачены детектором**: (а) `ids.map(teamBot)` и косвенные циклы поиска (`for (...) if (bots[i].id === eid)`), (б) чтение полей `killer` в событиях, (в) чтение истинных полей врага внутри вызванных вспомогательных функций.
   - Пример реального кода, требующего проверки в рамках `8.0.0`: в [look.js:78](../../../engine/bot/look.js#L78) цикл `for(var eri = 0; eri < bots.length; eri++){ if(bots[eri].id === eidr){ er = bots[eri]; break; } } if(!er || !er.alive) continue;` фильтрует кандидатов по фактическому `er.alive` вместо командного знания команды о смерти врага.
3. **Требование к Этапу 8.0**:
   - В `8.0.0` (до рефакторинга логики) расширить `tools/rebuild/truth_reads.js` на все три непокрытых шаблона и вынести все допустимые движковые чтения (например `engSee`, физику урона) в явные разделы, а генераторы `IntentProposal` принудительно перевести на чтение через фасад `knowFor(bot)` / `beliefAsBot(bot)`.

---

## 8. Защита детерминизма, производительности и `snapshot`/`restore`

По [tick-step.js](../../../engine/core/tick-step.js), [snapshot.js](../../../src/snapshot.js), [modes.js](../../../engine/core/modes.js#L250-L278) и замерам производительности Блока 7.7/7.8:

1. **Детерминизм (`fpdiff = 0`)**:
   - Никаких `Math.random()`, `Date.now()`, `performance.now()` и обхода несортированных `Set`/`Object` без стабильного порядка (всегда сортировать по `(priority desc, subScore desc, sourceOrder asc, proposal.id asc)`).
   - На этапах `8.0.0–8.0.1` (`shadow-mode`) арбитр собирает и логирует предложения **без изменения итоговых полей**, контрольный прогон обязан давать `fpdiff = 0` против базовой сборки `8e90ad0`.
2. **Сериализуемость `snapshot`/`restore` (`MK_LOAD` / `mkSnapExt` / `mkExtRestore`)**:
   - Полная ликвидация реестра замыканий `tRequestExecute._cbs` ([igl.js:60](../../../engine/team/igl.js#L60)) и запрет хранения функций внутри `IntentProposal` и `bots`/`teamTac`/`EXU`.
   - Любое активное отложенное намерение в снимке хранится только как чистые данные (`epoch`, `kind`, `until`, `payload`), а `coreMatchReset` очищает все буферы предложений.
3. **`rpWorldWith` (`modes.js:250-278`) и `DLOG.observed`**:
   - В наблюдательской песочнице / `rpWorldWith` подменяются глобалы мира (и включается режим анализа `DLOG.observed`). Все структуры буфера предложений `IntentProposal` не должны заводиться вне контекста мира/VM или кешироваться через замыкания модулей.
4. **Производительность (бюджет тика, `p99` / `p99.9` и GC/`heapGrowth`)**:
   - Запрещено создавать `O(bots × subsystems)` новых длинноживущих массивов/объектов с замыканиями на каждом тике без переиспользования буфера (`intents.length = 0` на фиксированных слотах ботов / команд) или при нулевом размере пакета Worker (`mkSnapshot` не должен сериализовать полный debug-буфер предложений в live Worker-кадры, если выключен диагностический слой `DLOG.dec`).

---

## 9. Безопасный пошаговый порядок миграции (инкрементальная стратегия `8.0.0–8.0.5`)

1. **`8.0.0` — Контракты, диагностика и страховки (поведение не меняется, `fpdiff = 0`)**:
   - Закрыть слепые зоны `truth_reads.js`; добавить негативный тест `snapExt -> restore -> tRequestExecute` при активном `_pendingExec`/`_fastGo`; стабилизировать отчётную инфраструктуру (`STATUS.json`, пересъём `SAMESITE_REPLAN` на актуальной сборке).
2. **`8.0.1` — Shadow-режим единого реестра предложений (`IntentProposal`, `fpdiff = 0`)**:
   - Завести структуру `IntentProposal`, буфер предложений на тик и трассировщик расхождений (`legacyWinner vs arbiterWinner`) в `DLOG.dec`. Код поведения ещё полностью старый; проверяется только полнота покрытия и отсутствие просадок FPS / `heapGrowth`.
3. **`8.0.2` — Перевод канала задач (`setPost`) и ликвидация первой группы `_locks`**:
   - Перевести `brain-t`, `brain-t-phases`, `brain-ct`, `assist`, `contact` на публикацию предложений задач; включить обязательную обработку отказов (`requiresAck`) начиная с `fetchCover` (`brain-t.js:423`); вывести первые 5 `_locks` (`_probeLock`, `_postLock`, `_pushLock`, `_fillLock`, `_earlyLock`).
4. **`8.0.3` — Интеграция `assignNade`, `movePath` и `fightState` через матрицу совместимости каналов**:
   - Перевести `contactTick` vs `EXU` гранаты (`assignNade`) на общую таблицу совместимости (ликвидация перехвата/блокировки слотов комбо индивидуальными гранатами); связать `movePath` и `fightCycleTick` (`curSpeed`, отход/сближение) и вывести оставшиеся 5 `_locks` (`_replanLock`, `_execLock`, `_exuLock`, `_smokeLock`, `_avoidPeekUntil`).
5. **`8.0.4` — Унификация командных планов `T` и `CT` + полная сериализация `tRequestExecute`**:
   - Заменить `tRequestExecute._cbs` на чистый `action.kind`; ввести симметричный `ctRequestPlan` с `planEpoch` для `ctBrainCall`/`ctBrainRotate`/`ctBrainSave` (устранение гонок ротаций и фейк-колов CT).
6. **`8.0.5` — Зачистка обходов арбитра, рефакторинг монолитов > 600 строк по границе интерфейсов и финальная приёмка**:
   - Удаление устаревших ветвей прямого перезаписывания; обновление `owners.json`, `vars.md`, `state_classes.json`; полный прогон матрицы регрессий, аномалий, производительности и детерминизма `fpdiff = 0`.

---

## 10. Критерии приёмки, негативные тесты, регрессии и откат

| Подэтап | Критерии приёмки | Негативные / пограничные тесты | Условия отката |
|---|---|---|---|
| **`8.0.0`** | `truth_reads.js` без слепых зон (`0` новых `"истина"`); `build_manifest.py --check: ok`; `fpdiff = 0` | Восстановление snapshot в середине `_pendingExec` и `_fastGo`; двойной `freshMatch()` (`REG-014`) | Откат коммита `8.0.0`, если раскроется ложное массовое падение сборки до перевода. |
| **`8.0.1`** | `fpdiff = 0` на `6×12k`; p99 тика и `heapGrowth` в пределах ±5% от `8e90ad0`; shadow-лог покрывает `100%` вызовов `setPost`/`assignNade` | Перестановка порядка вызовов внутри `teamBrains()` в тестовом прогоне: shadow-арбитр даёт идентичного победителя | Отключение shadow-сборщика флагом / откат без влияния на игру. |
| **`8.0.2`** | `0` `MULTI_TASK_WRITE_CONFLICTING`; снижение `MULTI_TASK_WRITE_SEQUENTIAL` >= 70%; `taskOscABA = 0`; `brain-t.js:423` (`fetchCover`) переведён с `"подтверждённая ошибка"` | Отказ прикрывающего (`fetchCover` / `bombEscort`) не вешает сборщика бомбы; снятые 5 `_locks` не возвращают дёрганье задач | Возврат к shadow-маршруту для канала задач на уровне ветки `8.0.2`. |
| **`8.0.3`** | `0` конфликтов `probe ↔ nadeTask`; все закрытые `REG-*` остаются `PASS` (`0` регрессий); контроль `REG-004` | Одновременная заявка `contactTick` и критического EXU-слота; прерывание `fight` при необходимости уйти от бомбы/огня | Переключение `assignNade`/`movePath` обратно на прямой режим по фича-флагу этапа. |
| **`8.0.4`** | Полное отсутствие `_cbs.m` в `tRequestExecute`; сохранность `sameSiteReplan` и `planEpoch` при `snapshot`/`restore`; `REG-008` `PASS` | Инъекция `stale-epoch` события; срыв CT-перекола при одновременной инфе на двух плентах | Откат патча `igl.js`/`brain-ct.js` до состояния `8.0.3`. |
| **`8.0.5`** | Все обязательные `REG-001..014` и `REG-REACH-1..7` в `PASS` (или явно зафиксированный прогресс по `KNOWN_FAIL`); 0 несанкционированных писателей в `owners.json`; perf без регрессий | Стресс-прогон `ancient#120` и `mirage#120` по 120k тиков + реплей `rpWorldWith` | Запрет мерджа до прохождения полного `reg_runner` + `perf` + `build_manifest --check`. |

---

## 11. Что уже реализовано в Блоках 7.2–7.8 и переиспользуется без переписывания

1. **Единый исполнитель и арбитр взгляда** (`lookArbiter` в [look-arbiter.js](../../../engine/bot/look-arbiter.js), `LOOK_OWNER_CONFLICT = 0`, `MULTI_FACING_WRITE_CONFLICTING = 0`) — переносится целиком, требуется лишь уточнить генерацию кандидатов под каналом взгляда (против осцилляций `REG-006`).
2. **Точка входа `setPost` и матрица `TASK_LEVEL`** в [task.js](../../../engine/bot/task.js) — остаётся исполнительным слоем арбитра задач при замене императивных перезаписей на `IntentProposal`.
3. **Модель синхронизации выхода `EXU`, `exuGate`, `tRequestExecute` + `planEpoch` + `tExecRunAction` + `tPendingExecTick`** ([exec-sync.js](../../../engine/nades/exec-sync.js), [igl.js](../../../engine/team/igl.js)) и защитные контракты (`verify_block7_5_mutations.js`) — переиспользуются как канонический образец `epoch`-арбитража.
4. **Модель `belief` + `REACH` + `CLEARZ`** с набором доказательных регрессий `REG-REACH-1..7` — остаётся базой допустимых знаний для Этапа 8.0.
5. **Массовая инфраструктура верификации**: `coreMatchReset`, `DLOG.dec` и `anomaly_detector.js` (`LOOK_OWNER_CONFLICT`, `MULTI_TASK_WRITE_*`, `taskOscABA`, `gazeRapidFlips`, `routeStall64`, `contactHoldFreeze192`, `staleEpochTasks`), `tools/dev/reg_runner.js`, `tools/dev/build_manifest.py` (`MK_BUILD_SHA` / `MK_DMATH_SHA`), `mapSiteKeys()` из `7.8.3`.

---

## 12. Что запрещено менять до ручной визуальной проверки владельца

До явного подтверждения владельца по итогам ручного просмотра сборки Блока 7.8 **категорически запрещено**:
- менять любые файлы в `engine/`, `view/`, `src/`, `data/`, `tools/` и тестах;
- пересобирать или перезаписывать `dist/*`, `*-radar.html` и [V654_BUILD_MANIFEST.json](../V654_BUILD_MANIFEST.json);
- исправлять в коде 4 оставшихся `KNOWN_FAIL` (`REG-001`, `REG-004`, `REG-006`, `REG-013B`) или `brain-t.js:423` (`fetchCover`), менять баланс, веса угроз/боя, тайминги тактик или лайнапы;
- запускать реализацию шагов `8.0.0–8.0.5` или трогать `roadmap.html` / `IDEA-002`.

---

## 13. Разбор 4 оставшихся `KNOWN_FAIL` (`BLOCK7_8_REG_STATUS.json`)

Все приведённые ниже метрики взяты из [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json) (7 естественных матчей по 12 000 тиков, контрольные сценарии всех четырёх тестов при этом в `PASS`).

### 13.1. `REG-001` — Ротация с известной угрозой сбоку (взгляд спиной к врагу)
- **Статистика `natural`**: `5` сбоев из `1 430` (`0.35%`, тренд `DEGRADED`); Mirage: `5 / 812` (`0.62%`), Ancient: `0 / 618` (`0%`, `PASS`).
- **Наблюдаемый эпизод и первопричина**: на `mirage#19 t=5218..5236` (`CT1` с задачей `rotate`, `lookReason: "rotate_threat"`, `vis: []`) бот осознанно смотрит (`facing = -2.31`) на **свежий** звук врага `T0` (`age = 38..42` тика, `d = 251`, угловое отклонение `0.57` рад). Детектор [reg_runner.js:839-851](../../../tools/dev/reg_runner.js#L839-L851) выбирает ближайшего по Евклиду `T3` (`d = 212`, **устаревший** звук `age = 164..180` тика, `los = false`, отклонение `2.52..2.59`), игнорируя давность сигнала и закрытость геометрии, а `look-arbiter.js:202-215` в `rotate_threat` также использует `kDist * kSrc` без веса свежести звука.
- **Уровень уверенности**: **Высокий (подтверждено кодом и трассой `mirage#19 t=5218..5236`)** — расхождение между приоритетом свежего звука у арбитра и чисто евклидовым порогом без учёта возраста/LOS в `reg_runner.js` доказано; при этом проверка 4 других фейлов `mirage` позволит исключить реальные повороты спиной к равноценному свежему врагу.
- **Влияние на 8.0 / приоритет / момент исправления**: Низкое влияние на архитектуру 8.0 (канал взгляда уже единый), но средний приоритет гигиены метрик (`тренд DEGRADED`). **Исправлять**: точечной сверкой `reg_runner.js` и возраста звука в `look-arbiter.js` **после** ручной приёмки владельца (в пакете `8.0.0` как выравнивание критерия тестов до миграции, или сразу при доводке 7.8 перед 8.0).

### 13.2. `REG-004` — Преждевременный выход `exec` без смоков комбо
- **Статистика `natural`**: `1` сбой из `8` (`12.5%`, тренд `DEGRADED`); Mirage: `0 / 5` (`PASS`), Ancient: `1 / 3` (`33.33%`, `KNOWN_FAIL`).
- **Наблюдаемый эпизод и первопричина**: прямой прогон выявил единственный эпизод — **`ancient#42`, Раунд 2, тик `11585`** (`tac: "execA"`, `site: "A"`, `comboIntent.slots: [flash Mid, smoke A CT, molly A Boost]`):
  - на `t=10909` погиб `T3` с 1 смоком и 2 флешками (`lost_on_death`), а из живых не-лёркеров дым оставался у `T1` (`awp`), занятого индивидуальным броском `nt: "под пик"`;
  - в `EXU.items` попал **только один** слот (`id: 1, type: "flash", crit: true, owner: "T2", why: "комбо «Top Mid he + Mid flash + Jungle molotov» → Mid"`), при **нуле** критических смок-элементов в `EXU.items`;
  - когда `T2` кинул свою флешку на `t=11556`, `exuGate` на `t=11585` не видел критичного дыма в `EXU.items` и открыл выход (`setup -> execute`), хотя у `T1` (`awp`) оставался смок, а в `comboIntent.slots` всё ещё числился слот `{type: "smoke", dest: "A CT"}`.
- **Уровень уверенности**: **Высокий** по факту состава `EXU` vs `comboIntent` в `ancient#42 R2 t=11585` (`task-36098`); требуется лишь 1 точечная проверка `execPlanBuild` на `t=11099`, почему слот `smoke A CT` не получил `EXU`-задание (перебило `nt: "под пик"` у `T1` или несинхронное обновление `comboIntent.slots` vs `EXU.items`).
- **Влияние на 8.0 / приоритет / момент исправления**: **Высокое влияние на Этап 8.0 (канал гранат `8.0.3`)** — иллюстрирует именно то, что решает `8.0.3`: конфликт между индивидуальной гранатой (`"под пик"` / `assignNade`), резервом EXU и пересчётом слотов при потере исполнителя (`T3`). **Исправлять**: либо точечно до 8.0 (если владелец потребует после приёмки), либо системно в `8.0.3` при переводе `assignNade` и `EXU` на общий арбитр намерений.

### 13.3. `REG-006` — Осцилляция взгляда между постом и угрозой (`gazeRapidFlips`)
- **Статистика `natural`**: `69` сбоев из `80 202` (`0.09%`, тренд `UNCHANGED`); Mirage: `40 / 43 471` (`0.09%`), Ancient: `29 / 36 731` (`0.08%`).
- **Наблюдаемые классы и первопричина**: в окнах по 48 тиков без видимого врага (`!_sawEnemy`) подтверждены два источника резких (> 0.35 рад) перебросов взгляда:
  1. частые переключения `LOOK_LEVEL.angle` между уровнями `post <-> look <-> open <-> corner` с интервалом 2–16 тиков (`CT4 anchor`, `T0 repos:push`, `T4 lurk0`);
  2. скачки цели между соседними углами внутри `contact(rotate)` / `contact(stageB:Dark)` или на сдвиге `look` ↔ `team/sound` (`repos:assist/rlcover`).
- **Уровень уверенности**: **Высокий (два класса подтверждены трассировкой эпизодов в `mirage#120` и `ancient#120`)**.
- **Влияние на 8.0 / приоритет / момент исправления**: Среднее — сам `lookArbiter` уже централизован, но гистерезис удержания цели / фильтрация мелких перепадов уровней `LOOK_LEVEL` естественно ложится либо в отдельную полировку `look-arbiter.js`/`look.js`, либо на границу `8.0.2–8.0.3`. Приоритет: средний (`0.09%`, не блокирует запуск `8.0.0–8.0.1`).

### 13.4. `REG-013B` — Возврат к пройденному вейпоинту после падения со спуска
- **Статистика `natural`**: `2` сбоя из `80` (`2.5%`, тренд `DEGRADED`); Mirage: `2 / 75` (`2.67%`), Ancient: `0 / 5` (`0%`, `PASS`).
- **Оба эпизода локализованы и объяснены на 100%**:
  1. **`mirage#120`, Раунд 2, `t=11744..11758`, бот `T2`**: после падения на `t=11744` (`z = -168`, перепад `dropZ = 113`) горизонтальная дистанция до `wp0` составляла `distWp0 = 81 > 72`. Порог `<= 72` в `navLandedDescentAction` ([path-search.js:284](../../../engine/nav/path-search.js#L284)) вернул `null` на `t=11744..11756`, и `repath` сработал только на `t=11758` (`distWp0 = 71`), когда детектор [reg_runner.js:772](../../../tools/dev/reg_runner.js#L772) (который сам проверяет радиус `< 160` и `dw.revTicks >= 6`) уже зафиксировал сбой.
  2. **`mirage#77`, `t=4504..4505`, бот `T4`** (установлено в `task-36098`): `T4` упал в зону `area.id = 1947` (`bPos: [1230.47, 1524.87, -168]`, `ca.z = -164`), тогда как `wpA = [1278.2, 1546.2, -34.67]` (`distWp0 = 52 <= 72`, перепад `dropZ = 129`). Однако `cuA = null` (`CLIMB_AT[keyA]` отсутствует), `gA = null` (`NAV_GAP_AT[keyA]` отсутствует) и `ladDist = 121` (превышает радиус привязки лестницы), поэтому `navLandedDescentAction(b)` вернул `null` и не перестроил маршрут вовсе.
- **Уровень уверенности**: **Максимальный (100% обоих эпизодов воспроизведены и разобраны по координатам и полям `path-search.js`)**.
- **Влияние на 8.0 / приоритет / момент исправления**: Независимый навигационно-геометрический дефект уровня `path-search.js` (не требует архитектуры `IntentProposal`), не блокирует `8.0.0–8.0.2`, но по приоритету стоит высоко из-за реального застревания/возврата (`T4`) и несогласованного порога `72` vs `160` (`T2`). **Исправлять**: точечным фиксом `navLandedDescentAction` после приёмки 7.8 владельцем.

### 13.5. Примечание о тестах с недостаточной выборкой в `natural`
В [BLOCK7_8_REG_STATUS.json](./BLOCK7_8_REG_STATUS.json) у ряда формально зелёных тестов критически малая выборка (`REG-002`: `1` на Mirage, `0 NOT_COVERED` на Ancient; `REG-014`: `2`; `REG-012`: `3`; `REG-003`: `5`; `REG-011`: `5`). При планировании `8.0.0` их покрытие должно быть расширено за счёт целевых/стресс-сценариев, чтобы отсутствие сбоев не было артефактом малой выборки.

---

## 14. Статус вопроса Блока 7.7: `Ancient #120` на 120 000 тиков

- **Исходная проблема (докладывалась к коммиту `c7bb496`)**: при кэшировании `postplantSmokeFeasible` (`_ppFeasCache`) на длинном прогоне `Ancient #120` за `120 000` тиков наблюдалось расхождение `ppFeasTrue: 92 -> 91`, `declinedTotal: 1997 -> 1998` при `2089` вызовах.
- **Что показала проверка коммита `e079a07` (хвост Блока 7.7)**: после уточнения ключа `_budgetCut` и условий `trBefore + recP.trCost < 41500` / `solP._budgetCut && trBefore <= 16000 && !cutNow` ([decide.js:394,413](../../../engine/nades/decide.js#L394-L413)) прогон `BLOCK7_7_AFTER_PPSMOKE.json` точно совпал с базой [BLOCK7_7_BASE491_PPSMOKE.json](./BLOCK7_7_BASE491_PPSMOKE.json): `ppFeasCalls = 2089`, `ppFeasTrue = 92`, `declinedTotal = 1997` (`ppSolveCalls` снизились с `1648` до `660`).
- **Что показала прямая проверка на финальной сборке `8e90ad0` (`dist/core-ancient.js`, `Ancient #120`, `120 000` тиков)**:
  1. Поведенческие правки Блока `7.8.1` закономерно сдвинули траектории и количество раундов на длинном 120k-прогоне (`roundNum = 17`, счёт `9:7`), поэтому абсолютные счётчики по сравнению с эпохой 7.7 теперь другие: `ppFeasCalls = 3317`, `ppFeasTrue = 162`, `declinedTotal = 3155`, `nadeCutInPpTick = 0`, `otherNadeBlockedByPpCut = 0`.
  2. Прямое парное сравнение **`_ppFeasCache ON` против `_ppFeasCache OFF`** (принудительный сброс `nadeFlags._ppFeasCache = null` перед каждым вызовом `postplantSmokeFeasible`) на финальной сборке `8e90ad0` за все `120 000` тиков с чекпоинтами на `30k`, `60k`, `90k` и `120k` дало:
     - **`exactParity = true`** (`firstDiffCheckpointIdx = -1`);
     - на обоих прогонах (`ON` и `OFF`) полностью идентичны `botsHash` во всех четырёх контрольных точках, счёт (`T: 9, CT: 7`), номер раунда (`17`), `ppFeasCalls = 3317`, `ppFeasTrue = 162`, `declinedTotal = 3155`, `ppSolveCalls = 9856`.
- **Итоговый честный вердикт по вопросу 7.7 `Ancient #120` (120 000 тиков)**: **ЗАКРЫТО**. Ошибка ключа кэша `_ppFeasCache` (случай `92->91` на `c7bb496`) устранена в `e079a07`, а на финальной сборке `8e90ad0` эквивалентность работы кэша (`ON` ≡ `OFF`) подтверждена прямым 120 000-тиковым прогоном без расхождений.
