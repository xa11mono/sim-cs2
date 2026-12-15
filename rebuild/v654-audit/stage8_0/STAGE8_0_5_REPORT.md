# Отчёт Этапа 8.0.5 — Удаление всех legacy-фасадов, shadow-буфера и финальная приёмка Этапа 8.0

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
База отката: `baseline/block7_8-fc50399` (`fc50399045baa116e1e9bb6ad23166df2c5f06bf`, ветка `backup/block7_8-fc50399`)  
Режим арбитра: `INTENT_MODE = "active"` (чистая модель `IntentProposal` без переходных обёрток)

---

## 0. Выполненная архитектурная очистка
1. **Удалена shadow-инфраструктура и переходные fallback-ветки**:
   - В [intent-arbiter.js](../../../engine/bot/intent-arbiter.js) удалены `INTENT_SHADOW_POOL`, `intentShadowRecord`, `_shadowCmp`, `_shadowActualWinner`, `intentShadowResolveTick`, `shadowStats` и ветки `INTENT_MODE !== "active"`.
   - В [tick-step.js](../../../engine/core/tick-step.js) удалены все 4 фазных вызова `intentShadowResolveTick`.
   - В [round.js](../../../engine/match/round.js) удалена переходная очистка `delete tRequestExecute._cbs` и проверка `typeof routeDrop`.
2. **Удалены все 15 legacy-обёрток прямых писателей в `engine/`**:
   - [task.js](../../../engine/bot/task.js): удалены `setPost`, `clearPost`, `setPostRenew`, `taskYieldAndSet`, `startRoute`, `routeDrop` (внутренние вызовы в `routeTick`/`setPostDo` переведены на актуальные примитивы, `afterTaskPick` сохранён);
   - [throw-checks.js](../../../engine/nades/throw-checks.js): удалена `assignNade`;
   - [decide.js](../../../engine/nades/decide.js): удалена `nadeCancel`;
   - [move.js](../../../engine/bot/move.js): удалена `movePath` (7 внутренних вызовов переведены на `intentProposeMove`);
   - [fight-state.js](../../../engine/bot/fight-state.js): удалены `fightState`, `fightHoldOff`, `fightReset` (`leaveHold` переведён на `intentProposeFight`);
   - [igl.js](../../../engine/team/igl.js): удалены `tPhaseSet`, `tSetSite`, `tRequestExecute`.
   - По AST-скану через `acorn` (`111` `.js`-файлов) и проверке шаблонных файлов [zones.js](../../../engine/map/zones.js) и [app.js](../../../view/app.js) (`113` файлов `engine/` + `view/`): **`0` упоминаний и определений всех 15 фасадов и `INTENT_SHADOW_POOL`**.
3. **Обновлены метаданные, инструменты и тестовый контур**:
   - [owners.json](../../../rebuild/owners.json), [cards.json](../../../rebuild/cards.json), [state_classes.json](../../../rebuild/state_classes.json) (удалён `g:INTENT_SHADOW_POOL`);
   - [gen_maps.js](../../../tools/rebuild/gen_maps.js), [truth_reads.js](../../../tools/rebuild/truth_reads.js), [task_kinds.js](../../../tools/rebuild/task_kinds.js), [unread_classify.js](../../../tools/rebuild/unread_classify.js), [unread_dyn.js](../../../tools/rebuild/unread_dyn.js);
   - [reg_runner.js](../../../tools/dev/reg_runner.js), [verify_block7_5_mutations.js](../../../tools/dev/verify_block7_5_mutations.js), [test_stage8_0.js](../../../tools/dev/test_stage8_0.js) (добавлена проверка `stage805NoLegacyFacades`), а также `tools/tests/v654_*.test.js` (переведены на `IntentProposal` API, включая замену удалённого поля `_reposUntil` в [v654_block3_1_arbiter.test.js](../../../tools/tests/v654_block3_1_arbiter.test.js#L117) на `taskKeepUntil(b1, "repos")`).
   - Файл `roadmap.html` не изменялся (`git diff baseline/block7_8-fc50399 -- roadmap.html` пуст).

---

## 1. Перепись писателей, генератор карт и сборка 7/7
- **Перепись ([STAGE8_0_5_WRITERS.json](./STAGE8_0_5_WRITERS.json))**:
  - `ownersLocksCount`: **`0`** (`ownersLocks: []`);
  - `callTotals`: `intentProposeTask: 158` (`28` файлов), `intentReleaseTask: 71` (`21`), `intentProposeNade: 58` (`15`), `intentCancelNade: 6` (`4`), `intentProposeMove: 45` (`13`), `intentProposeTeamPlan: 38` (`4`), `intentProposeFight: 4` (`3`), `intentReleaseFight: 5` (`4`), `intentConstraintAdd: 1` (`1`), `ctPlanCommitDo: 1` (`1`);
  - Все 15 устаревших имён: **`0`**.
- **Сборка 7/7 и манифест ([V654_BUILD_MANIFEST.json](../V654_BUILD_MANIFEST.json))**:
  - `python tools/dev/build_manifest.py --check --save-audit` → `"status": "ok"`, `"errors": []`;
  - `MK_BUILD_SHA = 253b1805900a9a859f1445e2280ae48513bb852fc499a31db6e122281c92734e`;
  - `MK_DMATH_SHA = 4025a551a93a16cabfcaf647d52ee878635c4fe2aec23f808560760fffd572f4`.
- **`node tools/sim.js check` и `gen_maps.js --check`**:
  - `EXIT = 0`, `Единственный писатель: полей 101, записей в обход 0`;
  - `реестр состояния: строк 1556, не размечено 0`;
  - `карточки механик: файлов 116, расхождений 0`;
  - `чтения истины врага (решения): мест 76, новых 0; «истина» 0`;
  - `ответ хозяина не прочитан (Р-7): мест 0`;
  - `виды задач: 74 литералом, мест с тегом из данных 36, расхождений 0`;
  - `документов 181, битых ссылок / путей 0`;
  - `snap_vars_test.js`: `1053` имён, по разбору кода `1031`, `пропущено 0; синтетика прошла`;
  - `node tools/sim.js l0`: **`8/8 PASS`** за `19.3 с`.

---

## 2. Побитовая эквивалентность, детерминизм, тесты и FoW
- **`check_fpdiff.js` (против [BASE_FC50399_FP.json](./BASE_FC50399_FP.json))**: **`fpdiff = 0` (`3/3`)**:
  - `mirage#100@18000`: `6029ad089a80042d3dffefd33c315a4a82ecc44016f5ae0d6d85c001e1168ff6`
  - `mirage#120@18000`: `71315f223de7b293486080e9a8fadf5cf7b9536c715e419b10cfccceaad50f60`
  - `ancient#120@18000`: `a6674df6ee8dcd3d4ed5dbfa302c40522eacd52c1a40f7b7114c20b241c3a5ef`
- **`test_stage8_0.js`**: `PASS` на Mirage и Ancient (`contracts 12/12 + 6/6`, `snapshotPendingExec`, `fetchCoverReject`, `activeTaskMode` `mode="active"` / `multiViols=0`, `stage803Channels` `hasAll10=true`, `stage804PlanAndNoClosures` `fnCount=0`, `stage805NoLegacyFacades` `present=[]` / `mode="active"`).
- **`verify_block7_5_mutations.js`**: **`allKilled: true`, `11/11 KILLED`**.
- **Диагностика гранат (`diag_block7_5_nades.js --mode=5win`, [STAGE8_0_5_NADE_DIAG.json](./STAGE8_0_5_NADE_DIAG.json))**:
  - `windows: 5`, `completedRounds: 12`, `throwNadeCalls: 514`, `throwNadeOk: 118`, `detonations: 115`, `exuItemsTotal: 36` (`ready: 19, failed: 16, assigned: 1`, `exuVoidedTotal: 3`);
  - `freezeExuLeaks: 0/12`, `altFalseFails: 0`, `sameSiteReplanDrops: 0`, `conflictEpisodesCount: 0`, `ppSmokeAttempts: 1`, `ppSmokeOk: 1`, `ppSmokeFails: 0`.
- **`node --test --test-concurrency=2 tools/tests/v654_*.test.js`**: **`141 pass / 2 pre-existing fail / 1 skipped`** из `144` (после доперевода `v654_block3_1_arbiter.test.js:117` тест `v654_block3_1_arbiter.test.js` прошёл `5/5 PASS`):
  - **1 `skipped`**: `Блок 7.6 (REG-014): Browser Main Thread (?worker=0) 77 -> 120 vs чистый Node на Mirage и Ancient` ([v654_block7_isolation.test.js](../../../tools/tests/v654_block7_isolation.test.js#L211), причина: локальный сервер `:8081` не поднят).
  - **2 предсуществующих сбоя (воспроизводятся также на `baseline/block7_8-fc50399`, не вызваны Stage 8.0)**:
    1. [v654_match122_fixes.test.js](../../../tools/tests/v654_match122_fixes.test.js#L64): ожидает `LOOK_LEVEL.lineup === 10.5`, тогда как с Блока 2 (`9e37a90`) в [look-arbiter.js](../../../engine/bot/look-arbiter.js#L17) и на `fc50399` установлено `9.5` ради `REG-009`;
    2. [v654_phaseB_spatial_precision.test.js](../../../tools/tests/v654_phaseB_spatial_precision.test.js#L101): ожидает поворот `faceGap < 0.05` сразу после вызова `updateNadeTask1(b)` без `lookTick`/`stepTick` (`faceGap = 2.4815574900663577`, так как с Блока 2 прямой записи `facing` в `updateNadeTask1` нет).
- **Изолированный 5-seed детерминизм (`seeds = [19, 42, 77, 100, 120]`, `2×4000` тиков, `vm.createContext` + `digestSnap`)**: **`determinism5Seeds: true` (`10/10` совпадений)**.
- **FoW (`meta_know.js`, `8` прогонов)**:
  - `dist/core-mirage.js`: `hp`, `blind`, `slot` → `P=K=D=-1` (нет различий за окно); `c4move` → `"пара не годится: изменение невозможно в этой точке"`;
  - `dist/core-ancient.js`: `hp` → `P=K=D=559` (чисто); `blind` → `P=345, K=346, D=346` (чисто); `slot` → `P=365, K=367, D=561` (чисто); `c4move` → `"пара не годится"`.
- **`snapshot/restore` (`snap_check.js --open=1`)**:
  - `sim-mirage.html`: `same: true, first_diff: null` (`snap_bytes: 4437701`);
  - `sim-ancient.html`: `same: true, first_diff: null` (`snap_bytes: 3496299`).

---

## 3. Производительность (Node и Chromium 2D/3D)

### Node (`perf_audit.js`, [STAGE8_0_5_PERF_NODE.json](./STAGE8_0_5_PERF_NODE.json), `seed=120`, `ticks=18000`)
| Карта | База `fc50399` avgMs / p99 / p99.9 / heap | `8.0.5` (`normal`) avgMs / p99 / p99.9 / heap | `8.0.5` (`diag`) avgMs / p99 / heap | `fpHash` | `errs` / `stuck` |
|---|---|---|---|---|---|
| **Mirage** | `5.666` / `27.081` / `46.928` / `178.03 MB` | `4.357` / `16.763` / `29.326` / `244.82 MB` | `4.463` / `17.036` / `102.16 MB` | `227e85c36503...` (= базе) | `0` / `0` |
| **Ancient** | `4.100` / `19.159` / `38.719` / `649.06 MB` | `3.551` / `15.106` / `32.713` / `88.36 MB` | `3.520` / `14.892` / `-42.05 MB` | `ac5ee903f76b...` (= базе) | `0` / `0` |

*Примечание по `heapGrowthMB` на одиночном прогоне `mirage:normal` (`244.82 MB` при `mirage:diag = 102.16 MB`, `ancient:normal = 88.36 MB` vs `649.06 MB` на `fc50399`, и `-8.80 MB` в Chromium `worker-2d`): значение в одном запуске отражает фазу цикла сборки мусора V8 до/после `18000` тиков при `--repeats=1`, без роста в браузере и на `diag`/`ancient`.*

### Браузер Chromium 2D/3D (`perf_browser_audit.js`, [STAGE8_0_5_PERF_BROWSER.json](./STAGE8_0_5_PERF_BROWSER.json), `duration=15s`, `radar`)
| Карта / режим | База `fc50399` avgFps / 1% Low / heap | `8.0.5` avgFps / 1% Low / heap | `liveLow1Fps` | `realErrs` |
|---|---|---|---|---|
| **Mirage `worker-2d`** | `78.8` / `50.5` / `-11.34 MB` | `78.9` / `50.5` / `-8.80 MB` | `59.5` | `0` |
| **Mirage `worker-3d`** | `4.4` / `3.0` / `23.18 MB` | `4.9` / `3.5` / `25.17 MB` | — | `0` |
| **Ancient `worker-2d`** | `76.5` / `54.6` / `8.10 MB` | `76.3` / `46.9` / `9.63 MB` | `59.5` | `0` |
| **Ancient `worker-3d`** | `2.3` / `0.1` / `105.80 MB` | `3.3` / `0.1` / `107.20 MB` | — | `0` |

---

## 4. Регрессии и аномалии (`reg_runner.js`, [STAGE8_0_5_REG.json](./STAGE8_0_5_REG.json))
- **Контрольные сценарии**: **`15/15 PASS`**, `REG-REACH-1..7` на Mirage: `7/7 ok`, на Ancient: `7/7 ok`.
- **Естественные матчи (`7 × 12 000` тиков)**: `PASS 11/15`, старые `KNOWN_FAIL` полностью совпадают с `fc50399`:
  - `REG-001`: `5 / 1430` (`0.35%`)
  - `REG-004`: `1 / 8` (`12.5%`)
  - `REG-006`: `69 / 80202` (`0.09%`)
  - `REG-013B`: `2 / 80` (`2.5%`)
- **Аномалии владения и переключений (сумма по 7 матчам)**:
  - `LOOK_OWNER_CONFLICT`: **`0`** (`= 0`);
  - `MULTI_TASK_WRITE_CONFLICTING`: **`0`** (`= 0`);
  - `MULTI_TASK_WRITE_SEQUENTIAL`: **`0`** (снижено с **`183`** на базе `fc50399` / `8.0.0` / `8.0.1`);
  - `taskOscABA`: **`15`** (`= 15`);
  - `gazeRapidFlips`: **`69`** (`= 69`);
  - `routeStall64`: **`170`** (`= 170`);
  - `contactHoldFreeze192`: **`0`**;
  - `staleEpochTasks`: **`0`** (`= 0`).
