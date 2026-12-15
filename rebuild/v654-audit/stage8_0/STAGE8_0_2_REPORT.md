# Отчёт Этапа 8.0.2 — Активный перенос `task`/`post`/`route` на `IntentProposal` и удаление первых 5 `_locks`

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
База отката: `baseline/block7_8-fc50399` (`fc50399045baa116e1e9bb6ad23166df2c5f06bf`, сохранённая ветка `backup/block7_8-fc50399`)  
Режим арбитра: `INTENT_MODE = "active"` (активный арбитраж и коммит канала `task`/`route`)

---

## 0. Ключевые архитектурные изменения
1. **Единый активный арбитр задач и маршрутов** ([intent-arbiter.js](../../../engine/bot/intent-arbiter.js)):
   - Включён `INTENT_MODE = "active"` с сериализуемым состоянием `pendingReleases` и `activeStats` в `INTENT_STATE` (автоматически попадает в `mkSnapshot/mkRestore`).
   - Реализованы:
     - `intentProposeTask(b, pt, look, hold, tag, opts)` — строгая валидация через `intentMake` (`round`, `epoch` против `teamTac[b.team].planEpoch`, `ttl`, отсутствие JS-замыканий, ограничения `constraints`), режимы `renew` и `yield`, арбитраж против incumbent `b._task` и фиксация через единый коммитер `setPostDo`;
     - `intentReleaseTask(b, why)` — мягкое снятие поста/задачи (`clearPostSoft`) с отложенным закрытием в `pendingReleases` до конца тика (`intentFlushTasks("tickEnd")` в [tick-step.js](../../../engine/core/tick-step.js)) или атомарным схлопыванием `prevTag -> newTag` при поступлении следующей `intentProposeTask` в том же тике;
     - `intentProposeRoute(b, names, key, opts)` / `intentDropRoute(b, done, opts)`;
     - сериализуемое API ограничений: `intentConstraintSet`, `intentConstraintUntil`, `intentConstraintMeta`, `intentConstraintClear`.
2. **Единые физические коммитеры** ([task.js](../../../engine/bot/task.js)): добавлены `clearPostSoft`, `taskYieldSoft`, `taskYieldRevert`, `startRouteDo`, `routeDropDo`; legacy-обёртки сохранены до 8.0.5 только для совместимости внешних тестов.
3. **Массовый перевод вызывающих модулей (`32` файла, `247` мест)**:
   - Внешние вызовы `setPost` (`132`), `clearPost` (`70`), `setPostRenew` (`18`), `routeDrop` (`13`), `startRoute` (`7`), `taskYieldAndSet` (`7`) в `engine/` и `view/sandbox.js` переведены на `intentProposeTask`, `intentReleaseTask`, `intentProposeRoute`, `intentDropRoute`.
   - Проверка `intentProposeTask` включена в статические анализаторы [truth_reads.js](../../../tools/rebuild/truth_reads.js), [task_kinds.js](../../../tools/rebuild/task_kinds.js) и правило Р-7 [gen_maps.js](../../../tools/rebuild/gen_maps.js), что сразу выявило и закрыло 2 ранее скрытых необработанных отказа в [fight-state.js](../../../engine/bot/fight-state.js#L278-L286) (`setPostRenewSafe`) и [throw-exec.js](../../../engine/nades/throw-exec.js#L230-L237) (`updateNadeTask1`).
4. **Удалены первые 5 `_locks` (`ownersLocksCount`: `10 → 5`)**:
   - `_reposUntil` → `"reposHold"` ([task.js](../../../engine/bot/task.js));
   - `_tradeUntil` → `"tradeHold"` ([intel.js](../../../engine/know/intel.js));
   - `_avoidPeekUntil` → `"avoidPeek"` ([events.js](../../../engine/know/events.js));
   - `_ppWaitUntil` → `"prePeekWait"` ([look-peek.js](../../../engine/bot/look-peek.js), [move.js](../../../engine/bot/move.js), [problem-watch.js](../../../engine/debug/problem-watch.js));
   - `_roamSoundLockUntil` → `"roamSoundLock"` ([fov.js](../../../engine/sense/fov.js)).
   - Поля удалены из [owners.json](../../../rebuild/owners.json) и [state_classes.json](../../../rebuild/state_classes.json); обновлены [cards.json](../../../rebuild/cards.json), [field_writers.json](../../../rebuild/field_writers.json) и [rebuild/gen/](../../../rebuild/gen/vars.md).

---

## 1. Перепись писателей ([STAGE8_0_2_WRITERS.json](./STAGE8_0_2_WRITERS.json))
- `ownersLocksCount`: **`5`** (остались только `_drawUntil`, `_exposedUntil`, `_noPlantUntil`, `_stopPlantUntil`, `_waitPopUntil` — плановое удаление в `8.0.3`).
- `intentProposeTask`: **`161` вызовов в `28` файлах**.
- Внешних вызовов `setPost`, `setPostRenew`, `clearPost`, `taskYieldAndSet` вне `task.js`/`intent-arbiter.js` (с учётом тестовых/legacy-алиасов): **`0`** (`setPost: 5`, `clearPost: 2`, `setPostRenew: 1`, `taskYieldAndSet: 1` только внутри `task.js`/`intent-arbiter.js`).

---

## 2. `fpdiff`, детерминизм, тесты `8.0.2`, FoW и `snapshot/restore`
- **Сборка 7/7 и манифест**: `python tools/dev/build_manifest.py --check --save-audit` → `"status": "ok"`, `MK_BUILD_SHA = a3b61fa73e095ee2e8e706eea3bd4bfe423db945a2b933e9c153f0d25b2f430c`.
- **`check_fpdiff.js` (против `fc50399`, [BASE_FC50399_FP.json](./BASE_FC50399_FP.json))**: **`fpdiff = 0` (`3/3` полных совпадений)**:
  - `mirage#100@18000`: `6029ad089a80042d3dffefd33c315a4a82ecc44016f5ae0d6d85c001e1168ff6`
  - `mirage#120@18000`: `71315f223de7b293486080e9a8fadf5cf7b9536c715e419b10cfccceaad50f60`
  - `ancient#120@18000`: `a6674df6ee8dcd3d4ed5dbfa302c40522eacd52c1a40f7b7114c20b241c3a5ef`
- **`test_stage8_0.js` (`activeTaskMode` + 5 constraints + откат `stale_epoch` + схлопывание без `MULTI_TASK_WRITE_IN_TICK`)**:
  - Mirage: `ok: true`, `proposed: 42358`, `committed: 33758`, `rejected: 8600`, `coalescedReleases: 14`, `flushedReleases: 12`, `staleEpochRejected: 1`, `multiViols: 0`;
  - Ancient: `ok: true`, `proposed: 40761`, `committed: 34007`, `rejected: 6754`, `coalescedReleases: 11`, `flushedReleases: 11`, `staleEpochRejected: 1`, `multiViols: 0`.
  - Контракты (`12/12` негативных, 6 перестановок), `snapshotPendingExec` и `fetchCoverReject` — `PASS` на обеих картах.
- **Мультисид-детерминизм** (`mirage` и `ancient`, `seeds = [19, 42, 77, 100, 120]`, `2×4000` тиков): **`determinismOk = true`**.
- **FoW (`truth_reads.js --check` и `meta_know.js`)**: `76` мест, новых **`0`**, `"истина"` **`0`**; `meta_know.js --family=hp` — Mirage чисто, Ancient законный вход (`P=K=D=559`).
- **`snapshot/restore` (`snap_check.js --open=1`)**:
  - Mirage: `same: true, first_diff: null` (`snap_bytes: 4436785`);
  - Ancient: `same: true, first_diff: null` (`snap_bytes: 3495480`).
- **Инспекция `mirage#120@12000`**: `MULTI_TASK_WRITE_IN_TICK` снизился с **`27` до `0`** (`conflicting: 0`, `sequential: 0`, `coalescedReleases: 27`).

---

## 3. Производительность (Node и Chromium 2D/3D)

### Node (`perf_audit.js`, [STAGE8_0_2_PERF_NODE.json](./STAGE8_0_2_PERF_NODE.json), `seed=120`, `ticks=18000`)
| Карта | База `fc50399` avgMs / p99 / p99.9 / heap | `8.0.2` avgMs / p99 / p99.9 / heap | `fpHash` | `errs` / `stuck` |
|---|---|---|---|---|
| **Mirage** | `5.666` / `27.081` / `46.928` / `178.03 MB` | `4.378` / `16.678` / `29.529` / `232.04 MB` | `227e85c36503...` (= базе) | `0` / `0` |
| **Ancient** | `4.100` / `19.159` / `38.719` / `649.06 MB` | `3.533` / `14.884` / `32.736` / `0.02 MB` | `ac5ee903f76b...` (= базе) | `0` / `0` |

### Браузер Chromium 2D/3D (`perf_browser_audit.js`, [STAGE8_0_2_PERF_BROWSER.json](./STAGE8_0_2_PERF_BROWSER.json), `duration=15s`, `radar`)
| Карта / режим | База `fc50399` avgFps / 1% Low / heap | `8.0.2` avgFps / 1% Low / heap | `liveLow1Fps` | `realErrs` |
|---|---|---|---|---|
| **Mirage `worker-2d`** | `78.8` / `50.5` / `-11.34 MB` | `78.8` / `50.5` / `-5.53 MB` | `59.5` | `0` |
| **Mirage `worker-3d`** | `4.4` / `3.0` / `23.18 MB` | `5.0` / `3.5` / `25.33 MB` | — | `0` |
| **Ancient `worker-2d`** | `76.5` / `54.6` / `8.10 MB` | `76.7` / `47.0` / `12.76 MB` | `59.5` | `0` |
| **Ancient `worker-3d`** | `2.3` / `0.1` / `105.80 MB` | `4.1` / `0.1` / `100.94 MB` | — | `0` |

---

## 4. Регрессии и аномалии (`reg_runner.js`, [STAGE8_0_2_REG.json](./STAGE8_0_2_REG.json))
- **Контрольные сценарии**: **`15/15 PASS`**, `REG-REACH-1..7`: `7/7 ok` на Mirage и `PASS` на Ancient.
- **Естественные матчи (7 × 12 000 тиков)**: `PASS 11/15`, старые `KNOWN_FAIL` идентичны базе (`REG-001` `0.35%`, `REG-004` `12.5%`, `REG-006` `0.09%`, `REG-013B` `2.5%`).
- **Аномалии владения и дёрганий (сумма по 7 матчам)**:
  - `MULTI_TASK_WRITE_CONFLICTING`: **`0`** (`= 0`);
  - `MULTI_TASK_WRITE_SEQUENTIAL`: **`0`** (**было `183` в `fc50399`/`8.0.0`/`8.0.1` → полное устранение `183 → 0` на всех 7 матчах**);
  - `taskOscABA`: **`15`** (`= 15`);
  - `gazeRapidFlips`: **`69`** (`= 69`);
  - `routeStall64`: **`170`** (`= 170`);
  - `staleEpochTasks`: **`0`** (`= 0`).
