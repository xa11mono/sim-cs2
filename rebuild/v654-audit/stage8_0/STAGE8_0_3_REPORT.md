# Отчёт Этапа 8.0.3 — Активный перенос `nade`/`move`/`fight`, удаление оставшихся 5 `_locks` (`0` замков) и разбор `REG-004`

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
База отката: `baseline/block7_8-fc50399` (`fc50399045baa116e1e9bb6ad23166df2c5f06bf`, сохранённая ветка `backup/block7_8-fc50399`)  
Режим арбитра: `INTENT_MODE = "active"` (активные каналы `task`, `route`, `nade`, `move`, `fight`)

---

## 0. Ключевые архитектурные изменения
1. **Активный перенос каналов `nade`, `move`, `fight`** ([intent-arbiter.js](../../../engine/bot/intent-arbiter.js)):
   - `intentProposeNade(b, type, target, why, opts)` — строгая валидация контракта через `intentMake` (проверка сериализуемости `payload`/`evidence`/`constraints` и `stale_epoch` против `teamTac[b.team].planEpoch`), делегирование в единый коммитер `assignNadeDo` ([throw-checks.js](../../../engine/nades/throw-checks.js)).
   - `intentCancelNade(b, why)` — делегирование в `nadeCancelDo` ([decide.js](../../../engine/nades/decide.js)).
   - `intentProposeMove(b, path, why, idx)` — единая точка записи маршрута движения `movePathDo` ([move.js](../../../engine/bot/move.js)), без лишних аллокаций в горячем тик-контуре (сохранена производительность без регрессий).
   - `intentProposeFight(b, next, why)` / `intentReleaseFight(b, mode, why)` — единые коммитеры `fightStateDo`, `fightHoldOffDo`, `fightResetDo` ([fight-state.js](../../../engine/bot/fight-state.js)).
   - Переведены `110` внешних вызовов в `30` файлах (`assignNade: 58`, внешние `movePath: 39`, `nadeCancel: 6`, `fightState: 4`, `fightHoldOff: 2`, `fightReset: 3`).
2. **Полное удаление оставшихся 5 `_locks` (`ownersLocksCount`: `5 → 0`)**:
   - `_waitPopUntil` → `"waitPop"` ([move.js](../../../engine/bot/move.js), [problem-watch.js](../../../engine/debug/problem-watch.js));
   - `_noPlantUntil` → `"noPlant"` ([bomb.js](../../../engine/match/bomb.js));
   - `_stopPlantUntil` → `"stopPlant"` ([bomb.js](../../../engine/match/bomb.js), [fight-state.js](../../../engine/bot/fight-state.js), [move.js](../../../engine/bot/move.js), [endgame.js](../../../engine/team/endgame.js));
   - `_drawUntil` → `"weaponDraw"` ([items.js](../../../engine/match/items.js), [shoot.js](../../../engine/bot/shoot.js));
   - `_exposedUntil` → `"exposed"` ([shoot.js](../../../engine/bot/shoot.js)).
   - Все поля удалены из [owners.json](../../../rebuild/owners.json) (`_locks: {}`) и [state_classes.json](../../../rebuild/state_classes.json); обновлены [cards.json](../../../rebuild/cards.json), [field_writers.json](../../../rebuild/field_writers.json), [truth_reads.js](../../../tools/rebuild/truth_reads.js), [gen_maps.js](../../../tools/rebuild/gen_maps.js), [stage8_writer_census.js](../../../tools/dev/stage8_writer_census.js) и [rebuild/gen/](../../../rebuild/gen/vars.md).
3. **Разбор остаточного `REG-004` (`ancient#42 R2 t=10909..11585`)**:
   - По трассировке эпизода: на тике `10909` погиб `T3`; единственный живой не-люркер со смоком `T1` был последовательно занят `fetch → repos:hurt → contact:hold` вплоть до `11585`.
   - В результате в `EXU.items` остался только слот флешки `T2`, и `exuGate` открылся без крит-смока (игровой баланс и правила `exuGate` в рамках `8.0.3` не изменялись).

---

## 1. Перепись писателей и генератор карт ([STAGE8_0_3_WRITERS.json](./STAGE8_0_3_WRITERS.json))
- `ownersLocksCount`: **`0`** (`ownersLocks: []` — все 10 `_locks` перенесены в `INTENT_STATE.constraints`).
- Распределение вызовов в переписи:
  - `intentProposeTask`: `161` (`28` файлов), `intentReleaseTask`: `72` (`22` файла);
  - `intentProposeMove`: `39` (`13` файлов);
  - `intentProposeNade`: `59` (`16` файлов), `intentCancelNade`: `7` (`5` файлов);
  - `intentProposeFight`: `4` (`3` файла), `intentReleaseFight`: `7` (`5` файлов).
- Внешние вызовы `assignNade`/`nadeCancel`/`movePath`/`fightState`/`fightHoldOff`/`fightReset`/`setPost`/`clearPost` вне собственных модулей и `intent-arbiter.js`: **`0`**.
- `node tools/rebuild/gen_maps.js --check`: `EXIT = 0`, `Единственный писатель: полей 101, записей в обход 0`, `не размечено 0`, `расхождений 0`, `чтения истины врага: мест 76, новых 0; «истина» 0`, `Р-7 мест 0`, `snap_vars_test.js`: `1054 имён, пропущено 0`.

---

## 2. `fpdiff`, детерминизм, тесты `8.0.3`, мутации и EXU, `snapshot/restore`, FoW
- **Сборка 7/7 и манифест**: `python tools/dev/build_manifest.py --check --save-audit` → `"status": "ok"`, `"errors": []`, `MK_BUILD_SHA = de4323308016fca18eb9deafe3361274584117e3064e9007a0539ca947ffc86b`.
- **`check_fpdiff.js` (против `fc50399`, [BASE_FC50399_FP.json](./BASE_FC50399_FP.json))**: **`fpdiff = 0` (`3/3` полных совпадений)**:
  - `mirage#100@18000`: `6029ad089a80042d3dffefd33c315a4a82ecc44016f5ae0d6d85c001e1168ff6`
  - `mirage#120@18000`: `71315f223de7b293486080e9a8fadf5cf7b9536c715e419b10cfccceaad50f60`
  - `ancient#120@18000`: `a6674df6ee8dcd3d4ed5dbfa302c40522eacd52c1a40f7b7114c20b241c3a5ef`
- **`test_stage8_0.js` (`stage803Channels` + `activeTaskMode` + контракты + `snapshotPendingExec` + `fetchCoverReject`)**:
  - `contracts`: `12/12` отклонений, `6/6` перестановок победитель `"p_igl"` (`Mirage` и `Ancient` `ok: true`);
  - `activeTaskMode`: `Mirage` `proposed: 42358, committed: 33758, rejected: 8600, coalescedReleases: 14, flushedReleases: 12, staleEpochRejected: 1, nadeProposed: 193, nadeCommitted: 9, moveProposed: 1457, fightProposed: 30, fightReleased: 10, multiViols: 0`; `Ancient` `proposed: 40761, committed: 34007, rejected: 6754, coalescedReleases: 11, flushedReleases: 11, staleEpochRejected: 1, nadeProposed: 449, nadeCommitted: 17, moveProposed: 386, fightProposed: 60, fightReleased: 10, multiViols: 0`;
  - `stage803Channels`: **`hasAll10: true`** (все 10 удалённых `_locks` покрыты контрактами и проверены, `contractRejected: 2`, `ok: true` на обеих картах).
- **Мутационная проверка EXU (`verify_block7_5_mutations.js`)**: **`allKilled: true`, `11/11 KILLED`**.
- **Диагностика раскидок (`diag_block7_5_nades.js --mode=5win`, [STAGE8_0_3_NADE_DIAG.json](./STAGE8_0_3_NADE_DIAG.json))**:
  - `windows: 5`, `completedRounds: 12`, `throwNadeCalls: 514`, `throwNadeOk: 118`, `detonations: 115`, `exuItemsTotal: 36`, `exuByFinalState: { failed: 16, ready: 19, assigned: 1 }`;
  - `freezeExuLeaks: 0/12`, `altFalseFails: 0`, `sameSiteReplanDrops: 0`, `conflictEpisodesCount: 0`, `ppSmokeAttempts: 1`, `ppSmokeOk: 1`, `ppSmokeFails: 0`.
- **FoW (`truth_reads.js --check` и `meta_know.js`)**:
  - `truth_reads.js --check`: `76` мест, новых `0`, `"истина"` `0`;
  - `meta_know.js --family=hp`: `dist/core-mirage.js` → `P=-1, K=-1, D=-1` (нет различий за окно); `dist/core-ancient.js` → `P=559, K=559, D=559` (чисто: различия только после законного входа).
- **`snapshot/restore` (`snap_check.js <dist/sim-*.html> --open=1`)**:
  - `sim-mirage.html`: `same: true, first_diff: null` (`snap_bytes: 4437906`);
  - `sim-ancient.html`: `same: true, first_diff: null` (`snap_bytes: 3496327`).

---

## 3. Производительность (Node и Chromium 2D/3D)

### Node (`perf_audit.js`, [STAGE8_0_3_PERF_NODE.json](./STAGE8_0_3_PERF_NODE.json), `seed=120`, `ticks=18000`)
| Карта | База `fc50399` avgMs / p99 / p99.9 / heap | `8.0.3` avgMs / p99 / p99.9 / heap | `fpHash` | `errs` / `stuck` |
|---|---|---|---|---|
| **Mirage** | `5.666` / `27.081` / `46.928` / `178.03 MB` | `4.358` / `16.878` / `29.825` / `211.95 MB` | `227e85c36503...` (= базе) | `0` / `0` |
| **Ancient** | `4.100` / `19.159` / `38.719` / `649.06 MB` | `3.526` / `14.818` / `32.454` / `57.43 MB` | `ac5ee903f76b...` (= базе) | `0` / `0` |

### Браузер Chromium 2D/3D (`perf_browser_audit.js`, [STAGE8_0_3_PERF_BROWSER.json](./STAGE8_0_3_PERF_BROWSER.json), `duration=15s`, `radar`)
| Карта / режим | База `fc50399` avgFps / 1% Low / heap | `8.0.3` avgFps / 1% Low / heap | `liveLow1Fps` | `realErrs` |
|---|---|---|---|---|
| **Mirage `worker-2d`** | `78.8` / `50.5` / `-11.34 MB` | `79.2` / `50.5` / `-7.60 MB` | `59.5` | `0` |
| **Mirage `worker-3d`** | `4.4` / `3.0` / `23.18 MB` | `4.7` / `3.3` / `24.59 MB` | — | `0` |
| **Ancient `worker-2d`** | `76.5` / `54.6` / `8.10 MB` | `76.3` / `46.9` / `16.57 MB` | `59.9` | `0` |
| **Ancient `worker-3d`** | `2.3` / `0.1` / `105.80 MB` | `3.8` / `0.1` / `102.83 MB` | — | `0` |

---

## 4. Регрессии и аномалии (`reg_runner.js`, [STAGE8_0_3_REG.json](./STAGE8_0_3_REG.json))
- **Контрольные сценарии**: **`15/15 PASS`**, `REG-REACH-1..7`: `7/7 ok` на Mirage и `PASS` на Ancient.
- **Естественные матчи (`7 × 12 000` тиков)**: `PASS 11/15`, прежние `KNOWN_FAIL` идентичны базе и `8.0.2` (`REG-001` `0.35%`, `REG-004` `12.5%`, `REG-006` `0.09%`, `REG-013B` `2.5%`).
- **Аномалии владения и переключений (сумма по 7 матчам)**:
  - `LOOK_OWNER_CONFLICT`: **`0`** (`= 0`);
  - `MULTI_TASK_WRITE_CONFLICTING`: **`0`** (`= 0`);
  - `MULTI_TASK_WRITE_SEQUENTIAL`: **`0`** (`= 0`, по сравнению со `183` в `fc50399`/`8.0.0`/`8.0.1`);
  - `taskOscABA`: **`15`** (`= 15`);
  - `gazeRapidFlips`: **`69`** (`= 69`);
  - `routeStall64`: **`170`** (`= 170`);
  - `staleEpochTasks`: **`0`** (`= 0`).
