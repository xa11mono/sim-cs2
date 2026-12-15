# Отчёт Этапа 8.0.1 — Shadow-mode резолвер `IntentProposal` (`fpdiff = 0`)

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
База отката: `baseline/block7_8-fc50399` (`fc50399045baa116e1e9bb6ad23166df2c5f06bf`, сохранённая ветка `backup/block7_8-fc50399`)  
Режим арбитра: `INTENT_MODE = "shadow"` (параллельный арбитраж без изменения записи состояния)

---

## 0. Ключевые изменения
1. В [intent-arbiter.js](../../../engine/bot/intent-arbiter.js) добавлен переиспользуемый буфер тика `INTENT_SHADOW_POOL` и функции `intentShadowRecord(...)`, `_shadowCmp(...)`, `_shadowActualWinner(...)`, `intentShadowResolveTick(phaseTag)`; сброс буфера включён в `intentResetRound()` и `intentResetMatch()`.
2. Инструментированы 5 ключевых точек записи в разных каналах:
   - `task`: `setPost` ([task.js](../../../engine/bot/task.js#L689-L701));
   - `nade`: `assignNade` ([throw-checks.js](../../../engine/nades/throw-checks.js#L319-L331));
   - `move`: `movePath` ([move.js](../../../engine/bot/move.js#L26-L34));
   - `fight`: `fightState` ([fight-state.js](../../../engine/bot/fight-state.js#L6-L9));
   - `plan`: `tPhaseSet` ([igl.js](../../../engine/team/igl.js)).
3. В [tick-step.js](../../../engine/core/tick-step.js) подключены 4 фазных вызова `intentShadowResolveTick`: `teamBrains`, `nades`, `stepBot`, `fight`.
4. В [cards.json](../../../rebuild/cards.json) и [state_classes.json](../../../rebuild/state_classes.json) зарегистрирован `g:INTENT_SHADOW_POOL`.
5. В [test_stage8_0.js](../../../tools/dev/test_stage8_0.js#L191-L206) добавлен тест `assertShadowModeTest` для Mirage и Ancient.

---

## 1. Статистика shadow-mode (`test_stage8_0.js`)
| Метрика (6000 шагов `stepTick`) | Mirage | Ancient |
|---|---:|---:|
| `ticks` (вызовов `intentShadowResolveTick`) | `7372` | `6091` |
| `botsChecked` | `40876` | `40460` |
| `agreed` | `35315` (`86.39%`) | `34814` (`86.05%`) |
| `disagreed` | `5561` (`13.61%`) | `5646` (`13.95%`) |
| `seqCollapsed` (потенциально схлопываемые записи в фазе) | `3146` | `1180` |
| `orderInvViolations` | **`0`** | **`0`** |

### Причина расхождений (`disagreed`) и вывод для 8.0.2
- Около `95%` расхождений `disagreed` возникает в канале `task`, когда фоновый модуль вызывает `setPost(...)` с низкоприоритетной задачей (например, `stageB:ahead:1`, `clutch:B:7`), а legacy-логика отклоняет её, потому что у бота уже активна текущая задача `b._task` с более высоким уровнем/защитой (`repos:killmove:6`, `repos:hurt:6`, `rotate` с `POST_DWELL` или активный `DETOUR`).
- В `shadowMode` сравнивались только входящие предложения без включения текущего **incumbent (`b._task`)** как равноправного кандидата.
- **Архитектурный вывод для 8.0.2**: в активном резолвере канала `task` текущая живая задача `b._task` (с `TASK_LEVEL`, `DETOUR`, `POST_DWELL` и ограничением `"reposHold"`) обязательно должна участвовать в сравнении кандидатов.

---

## 2. `fpdiff` (против эталона `fc50399`)
- **Эталон**: [BASE_FC50399_FP.json](./BASE_FC50399_FP.json) (`mirage#100@18000`, `mirage#120@18000`, `ancient#120@18000`).
- **Результат (`check_fpdiff.js`)**: **`fpdiff = 0` (`3/3` полных совпадений)**:
  - `mirage#100@18000`: `6029ad089a80042d3dffefd33c315a4a82ecc44016f5ae0d6d85c001e1168ff6`
  - `mirage#120@18000`: `71315f223de7b293486080e9a8fadf5cf7b9536c715e419b10cfccceaad50f60`
  - `ancient#120@18000`: `a6674df6ee8dcd3d4ed5dbfa302c40522eacd52c1a40f7b7114c20b241c3a5ef`
- **Сборка 7/7 и манифест**: `python tools/dev/build_manifest.py --check --save-audit` → `"status": "ok"`, `MK_BUILD_SHA = 1ffb952eafecb803d86ae6c12a8aa010581173d7e7356ff922814f511447ca10` (после удаления чтения show-поля `_moveWhy` в `intent-arbiter.js:409` и повторного подтверждения `fpdiff = 0` + `test_stage8_0.js` + L0 `gen_maps --check`).

---

## 3. Детерминизм, `snapshot/restore`, FoW и перепись писателей
- **Мультисид-детерминизм** (`mirage` и `ancient`, `seeds = [19, 42, 77, 100, 120]`, по `2×4000` тиков): **`determinismOk = true` (`0` расхождений)**.
- **Генератор карт и переменные состояния**:
  - `node tools/rebuild/gen_maps.js --check` → `EXIT = 0` (`0` обходов, `0` неразмеченных, `0` отличий карт, `0` новых FoW);
  - `node tools/rebuild/snap_vars_test.js` → `0` пропущенных переменных.
- **`snapshot/restore` (`snap_check.js --open=1`)**:
  - Mirage: `same: true, first_diff: null` (`snap_bytes: 4447450`);
  - Ancient: `same: true, first_diff: null` (`snap_bytes: 3506231`).
- **FoW (`truth_reads.js --check` и `meta_know.js`)**:
  - `truth_reads.js --check`: **`76` мест, новых `0`, `"истина"` `0`**;
  - `meta_know.js --family=hp`: Mirage — чисто, Ancient — только после законного входа (`P=K=D=559`).
- **Перепись писателей ([STAGE8_0_1_WRITERS.json](./STAGE8_0_1_WRITERS.json))**: ожидаемо без изменений в shadow-режиме (`ownersLocksCount = 10`, `setPost = 136/24`, `assignNade = 58/15`, `movePath = 44/13`, `fightState = 4/3`, `tPhaseSet = 9/3`).

---

## 4. Производительность (Node и Chromium 2D/3D)

### Node (`perf_audit.js`, [STAGE8_0_1_PERF_NODE.json](./STAGE8_0_1_PERF_NODE.json), `seed=120`, `ticks=18000`)
| Карта | База `fc50399` avgMs / p99 / p99.9 / heap | `8.0.1` avgMs / p99 / p99.9 / heap | `fpHash` | `errs` / `stuck` |
|---|---|---|---|---|
| **Mirage** | `5.666` / `27.081` / `46.928` / `178.03 MB` | `4.369` / `16.873` / `29.689` / `244.31 MB` | `227e85c36503...` (= базе) | `0` / `0` |
| **Ancient** | `4.100` / `19.159` / `38.719` / `649.06 MB` | `3.551` / `15.091` / `32.768` / `73.33 MB` | `ac5ee903f76b...` (= базе) | `0` / `0` |

### Браузер Chromium 2D/3D (`perf_browser_audit.js`, [STAGE8_0_1_PERF_BROWSER.json](./STAGE8_0_1_PERF_BROWSER.json), `duration=15s`, `radar`)
| Карта / режим | База `fc50399` avgFps / 1% Low / heap | `8.0.1` avgFps / 1% Low / heap | `liveLow1Fps` | `realErrs` |
|---|---|---|---|---|
| **Mirage `worker-2d`** | `78.8` / `50.5` / `-11.34 MB` | `78.9` / `50.5` / `-9.42 MB` | `59.5` | `0` |
| **Mirage `worker-3d`** | `4.4` / `3.0` / `23.18 MB` | `5.0` / `3.5` / `25.45 MB` | — | `0` |
| **Ancient `worker-2d`** | `76.5` / `54.6` / `8.10 MB` | `76.7` / `46.9` / `11.54 MB` | `59.5` | `0` |
| **Ancient `worker-3d`** | `2.3` / `0.1` / `105.80 MB` | `4.2` / `0.1` / `107.10 MB` | — | `0` |

Деградаций по `avgMs`/`p99`/`worker-2d`/`worker-3d` нет; `fpHash` полностью совпадает с `fc50399`.

---

## 5. Регрессии и аномалии (`reg_runner.js`, [STAGE8_0_1_REG.json](./STAGE8_0_1_REG.json))
- **Контрольные сценарии**: **`15/15 PASS`**, `REG-REACH-1..7` на Mirage (`7/7 ok`) и Ancient (`PASS`).
- **Естественные матчи (7 × 12 000 тиков)**: идентичны базе `fc50399` и Этапу `8.0.0`:
  - `PASS 11/15`, старые `KNOWN_FAIL` без изменений:
    - `REG-001`: `5 / 1430` (`0.35%`)
    - `REG-004`: `1 / 8` (`12.5%`)
    - `REG-006`: `69 / 80202` (`0.09%`)
    - `REG-013B`: `2 / 80` (`2.5%`)
- **Аномалии владения и дёрганий (сумма по 7 матчам)**:
  - `MULTI_TASK_WRITE_CONFLICTING`: **`0`**
  - `MULTI_TASK_WRITE_SEQUENTIAL`: **`183`** (ожидаемо до активного переноса в `8.0.2`)
  - `taskOscABA`: **`15`**
  - `gazeRapidFlips`: **`69`**
  - `routeStall64`: **`170`**
  - `staleEpochTasks`: **`0`**
