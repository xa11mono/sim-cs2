# Отчёт Этапа 8.0.0 — Контракты `IntentProposal`, FoW-аудит, `snapshot/restore` и отрицательные тесты

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
База отката: `baseline/block7_8-fc50399` (`fc50399045baa116e1e9bb6ad23166df2c5f06bf`, сохранённая ветка `backup/block7_8-fc50399`)  
Режим арбитра: `INTENT_MODE = "off"` (внесение контрактов и сбросов без изменения поведения)

---

## 0. Ключевые изменения
1. Создан модуль контрактов [intent-arbiter.js](../../../engine/bot/intent-arbiter.js):
   - `INTENT_CHANNELS = ["plan", "task", "nade", "move", "fight", "look"]`;
   - `intentMake(spec)` — строгая валидация сериализуемости (запрет JS-замыканий в `payload`/`evidence`/`rejectAction`/`constraints`), `ttl`/`expiresTick`, `round`, `epoch`, приоритета, источников;
   - `intentCompat(propA, propB)` — матрица совместимости каналов и ограничений (`noNadeTask`, `noPlant`, `stopPlant` и др.);
   - `intentConstraintAdd/Has/Prune` — единое сериализуемое хранилище ограничений `INTENT_STATE.constraints` для поэтапной замены 10 `_locks`;
   - `intentPropose` / `intentResolveChannel` — детерминированное разрешение с инвариантной сортировкой `(priority desc, subScore desc, sourceRank asc, id asc)`.
2. Файл зарегистрирован в [files.json](../../../rebuild/files.json), [ARCHITECTURE.md](../../../docs/ARCHITECTURE.md), [cards.json](../../../rebuild/cards.json) и [state_classes.json](../../../rebuild/state_classes.json); подключён явный сброс `intentResetMatch()` в `coreMatchReset` и `intentResetRound()` в `resetRound` ([round.js](../../../engine/match/round.js)).
3. Созданы тесты [test_stage8_0.js](../../../tools/dev/test_stage8_0.js) и перепись писателей [stage8_writer_census.js](../../../tools/dev/stage8_writer_census.js).

---

## 1. `fpdiff` (против эталона `fc50399`)
- **Эталон**: [BASE_FC50399_FP.json](./BASE_FC50399_FP.json) (`mirage#100@18000`, `mirage#120@18000`, `ancient#120@18000`).
- **Результат проверки** (`node tools/dev/check_fpdiff.js --verify=rebuild/v654-audit/stage8_0/BASE_FC50399_FP.json`):
  - **`fpdiff = 0` (`3/3` полных совпадений)**:
    - `mirage#100@18000`: `6029ad089a80042d3dffefd33c315a4a82ecc44016f5ae0d6d85c001e1168ff6`
    - `mirage#120@18000`: `71315f223de7b293486080e9a8fadf5cf7b9536c715e419b10cfccceaad50f60`
    - `ancient#120@18000`: `a6674df6ee8dcd3d4ed5dbfa302c40522eacd52c1a40f7b7114c20b241c3a5ef`
- **Статус сборки и манифеста**: пересобраны все 7 артефактов, `python tools/dev/build_manifest.py --check --save-audit` → `"status": "ok"`, `"errors": []`, `MK_BUILD_SHA = 85c3202acc826a175377d3cbb5021190724cec3c7933c6eb896b95514359fdee`.

---

## 2. Детерминизм
- Проверено по 2 независимых прогона `freshMatch` (по 4000 тиков на каждый seed) на `dist/core-mirage.js` и `dist/core-ancient.js` для `seeds = [19, 42, 77, 100, 120]`: **`determinismOk = true` (`0` расхождений во всех 10 парах)**.
- Отрицательные тесты контрактов (`test_stage8_0.js`): `12/12` невалидных `IntentProposal` отклонены на обеих картах; тест инвариантности порядка (все 6 перестановок 3 предложений) выбрал идентичного победителя `"p_igl"` на обеих картах.

---

## 3. FoW (`truth_reads.js` и `meta_know.js`)
- В [truth_reads.js](../../../tools/rebuild/truth_reads.js) закрыты 3 слепые зоны из шапки `truth_known.json`: `ids.map(teamBot)`, циклы `for (...) if (bots[i].id === ...)`, агрегированные чтения `killer.*` и передача найденного бота во вспомогательные функции (`ambPassing.curSpeed,facing,heading,x,y`, `applyDamage.hp`).
- Проверка выявила 3 новых ключевых места — все три подтверждены как защищённые (`class: "восприятие"`):
  - `intel:intelKnownKillerPos:killer.x,y,z` ([intel.js](../../../engine/know/intel.js#L282-L291) — только при `saw || liveSaw`);
  - `intel:intelDeath:killer.weapon,x,y,z` ([intel.js](../../../engine/know/intel.js#L292-L372) — при `liveSaw`/`saw` + публичное оружие в киллфиде);
  - обновлён ключ `assist:ambushTick` с детализацией полей `ambPassing`/`applyDamage` ([assist.js](../../../engine/bot/assist.js#L401)).
- Итоговый `node tools/rebuild/truth_reads.js --check`: **`76` мест в решениях, новых `0`, нарушений `"истина"` `0`** (`EXIT=0`).
- Метаморфная проверка `meta_know.js --family=hp --match=3 --at=3000 --ticks=640`:
  - `dist/core-mirage.js`: `"нет различий за окно"` (`P=-1, K=-1, D=-1`);
  - `dist/core-ancient.js`: `"чисто: различия только после законного входа"` (`P=559, K=559, D=559`).

---

## 4. Производительность (Node и Chromium 2D/3D)

### Node (`perf_audit.js`, `seed=120`, `ticks=18000`, `diag=normal`)
| Карта | База `fc50399` avgMs / p99 / p99.9 / heap | `8.0.0` avgMs / p99 / p99.9 / heap | `fpHash` |
|---|---|---|---|
| **Mirage** | `5.666` / `27.081` / `46.928` / `178.03 MB` | `4.352` / `16.737` / `29.329` / `256.71 MB` | `227e85c36503...` (= базе) |
| **Ancient** | `4.100` / `19.159` / `38.719` / `649.06 MB` | `3.514` / `14.952` / `32.504` / `77.59 MB` | `ac5ee903f76b...` (= базе) |

### Браузер Chromium 2D/3D (`perf_browser_audit.js`, `duration=15s`, `radar`)
| Карта / режим | База `fc50399` avgFps / 1% Low / heapGrowthMB | `8.0.0` avgFps / 1% Low / heapGrowthMB | `realErrs` |
|---|---|---|---|
| **Mirage `worker-2d`** | `78.8` / `50.5` / `-11.34 MB` | `78.8` / `50.5` / `-15.70 MB` | `0` |
| **Mirage `worker-3d`** | `4.4` / `3.0` / `23.18 MB` | `5.0` / `3.5` / `25.33 MB` | `0` |
| **Ancient `worker-2d`** | `76.5` / `54.6` / `8.10 MB` | `76.3` / `46.9` / `17.24 MB` | `0` |
| **Ancient `worker-3d`** | `2.3` / `0.1` / `105.80 MB` | `3.4` / `0.1` / `102.50 MB` | `0` |

Регрессий производительности по `p99`/`avgFps` нет (`avgMs` ниже базы, `worker-2d` и `worker-3d` на уровне `fc50399`).

---

## 5. `snapshot/restore`
- `node tools/rebuild/snap_check.js dist/sim-mirage.html --match=3 --at=3000 --ticks=2000 --open=1` → `same: true, compared: 2000, first_diff: null`.
- `node tools/rebuild/snap_check.js dist/sim-ancient.html --match=3 --at=3000 --ticks=2000 --open=1` → `same: true, compared: 2000, first_diff: null`.
- `test_stage8_0.js` (`snapshotPendingExec` при активном `teamTac.T._pendingExec` и `teamTac.T._fastGo` + `INTENT_STATE`): `hasPending = true`, `hasFastGo = true`, `hasC = true` на Mirage и Ancient (при этом `_intentHasFunction(INTENT_STATE)` = `false`).

---

## 6. Регрессии и аномалии (`reg_runner.js`, [STAGE8_0_0_REG.json](./STAGE8_0_0_REG.json))
- **Контрольные сценарии**: `15/15 PASS`, `REG-REACH-1..7` на Mirage & Ancient: `7/7 ok`.
- **Естественные матчи (7 × 12 000 тиков)** — полная сохранность без регрессий (`PASS 11/15`):
  - Старые `KNOWN_FAIL` идентичны базе `fc50399`:
    - `REG-001`: `5 / 1430` (`0.35%`)
    - `REG-004`: `1 / 8` (`12.5%`)
    - `REG-006`: `69 / 80202` (`0.09%`)
    - `REG-013B`: `2 / 80` (`2.5%`)
- **Аномалии владения и дёрганий (сумма по 7 матчам)**:
  - `MULTI_TASK_WRITE_CONFLICTING`: **`0`**
  - `MULTI_TASK_WRITE_SEQUENTIAL`: **`183`** (сохраняется до этапа `8.0.2`, как и ожидается при `INTENT_MODE = "off"`)
  - `taskOscABA`: **`15`**
  - `gazeRapidFlips`: **`69`**
  - `routeStall64`: **`170`**
  - `staleEpochTasks`: **`0`**

---

## 7. Аудит `fetchCover`, игнорирования отказов и новые найденные особенности
- **Тест `fetchCoverReject` (`test_stage8_0.js`)**: в сценарии 2v2 без сейва на `dist/core-mirage.js` и `dist/core-ancient.js` подтверждено, что `brain-t.js:563-568` реально проверяет отказ `taskCanSet`/`setPost` для `fetchCover`, сбрасывает `FC.id = null` с `FC.retryAt = 1517`, а сборщик `T0` получает задачу `fetch` (в то время как старая запись `brain-t.js:423` в `unread_classified.json` относилась к до-рефакторной строке вызова).
- **Реально игнорируемые отказы из 37 мест `"потенциально ошибочное"` (`unread_classified.json`)**: подтверждён приоритет переноса на `8.0.2–8.0.3` для `brain-t-phases.js:322` (`bombEscort`, ставит `esc._probeLock` при необработанном отказе), `assist.js:170` и `fight.js:488` (`repos:rlcover`), `contact.js:138,246` (`assignNade` smoke/flash).
- **Архитектурное наблюдение по `modules.json`**: модули в `rebuild/modules.json` проходят tree-shaking в `tools/rebuild/mod_build.js`, поэтому невызываемые из ядра функции исключаются из контекста `eval`. Размещение `intent-arbiter.js` в `core` (рядом с `look-arbiter.js`, `igl.js`, `round.js`) решает это чисто при сохранении проверок `gen_maps.js --check` и `state_classes.json`.

---

## 8. Оставшиеся прямые писатели и `_locks` ([STAGE8_0_0_WRITERS.json](./STAGE8_0_0_WRITERS.json))
- `ownersLocksCount`: **`10`** (`_avoidPeekUntil`, `_drawUntil`, `_exposedUntil`, `_noPlantUntil`, `_ppWaitUntil`, `_reposUntil`, `_roamSoundLockUntil`, `_stopPlantUntil`, `_tradeUntil`, `_waitPopUntil`) + 3 task-замка (`_probeLock`, `_tradeLock`, `_fillLock`).
- Внешние вызовы по каналам (без изменений на этапе `8.0.0`):
  - `setPost`: **`136` / `24` файла** (`setPostRenew: 18/8`, `clearPost: 70/21`, `taskYieldAndSet: 7/4`)
  - `assignNade`: **`58` / `15` файлов** (`nadeCancel: 6/4`)
  - `movePath`: **`44` / `13` файлов**
  - `fightState`: **`4` / `3` файла**
  - `tPhaseSet`: **`9` / `3` файла**, `tRequestExecute`: **`6` / `2`**, `tSetSite`: **`11` / `3`**
