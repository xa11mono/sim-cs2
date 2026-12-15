# Итоговое сравнение Этапа 8.0: `baseline/block7_8-fc50399` vs `8.0.0–8.0.5`

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
База сравнения и отката: `baseline/block7_8-fc50399` (`fc50399045baa116e1e9bb6ad23166df2c5f06bf`, сохранённая ветка `backup/block7_8-fc50399`)

---

## 1. Сводная дорожная карта подэтапов Этапа 8.0

| Подэтап | Коммит | Режим арбитра | Ключевое изменение |
|---|---|---|---|
| **База 7.8** | `fc50399` | — (до 8.0) | Монолитные прямые писатели (`15` API), `10` ручных `_locks`, `tRequestExecute._cbs`/`onExecute` |
| **8.0.0** | `227ca9d` | `"off"` | Контракты `IntentProposal` ([intent-arbiter.js](../../../engine/bot/intent-arbiter.js)), расширение `truth_reads.js`, отрицательные тесты, сбросы |
| **8.0.1** | `62c1960` | `"shadow"` | Shadow-mode резолвер (`INTENT_SHADOW_POOL`), `orderInvViolations=0`, диагноз роли incumbent `b._task` |
| **8.0.2** | `96663e9` | `"active"` | Канал `task`/`route` (`247` вызовов в `32` файлах), удаление `5` `_locks` (`10→5`), `MULTI_TASK_WRITE_SEQUENTIAL: 183→0` |
| **8.0.3** | `3729df6` | `"active"` | Каналы `nade`/`move`/`fight` (`110` вызовов в `30` файлах), удаление оставшихся `5` `_locks` (`5→0`), разбор `REG-004` |
| **8.0.4** | `e13c9d4` | `"active"` | Канал `"plan"` T/CT (`41` вызов `intentProposeTeamPlan`), полное удаление `_cbs`/`onExecute`, FoW-аудит `look.js:78` |
| **8.0.5** | см. лог ветки | `"active"` | Удаление всех `15` legacy-фасадов и `INTENT_SHADOW_POOL` (`0` legacy в AST `engine/`+`view/`), перевод тестов/утилит, финальная приёмка |

---

## 2. Сравнение ключевых архитектурных и поведенческих метрик

| Показатель | `fc50399` | `8.0.0` | `8.0.1` | `8.0.2` | `8.0.3` | `8.0.4` | `8.0.5` |
|---|---|---|---|---|---|---|---|
| **`ownersLocksCount` (`_locks`)** | `10` | `10` | `10` | `5` | `0` | `0` | **`0`** |
| **Legacy-фасады в `engine/` + `view/`** | `15` API | `15` API | `15` API | `9` внеш. (алиасы) | `3` (алиасы) | `0` внеш. (`plan`) | **`0` (удалены)** |
| **JS-замыкания `_cbs` / `onExecute` в стейте** | да (`_cbs`) | да | да | да | да | `0` (`fnCount=0`) | **`0` (удалены)** |
| **Записи в обход владельцев (`gen_maps`)** | `0` | `0` | `0` | `0` | `0` | `0` | **`0`** |
| **FoW `truth_reads.js` (`мест / новых / истина`)** | `76/0/0` (до реформ 8.0.0) | `76 / 0 / 0` | `76 / 0 / 0` | `76 / 0 / 0` | `76 / 0 / 0` | `76 / 0 / 0` | **`76 / 0 / 0`** |
| **`fpdiff` против `BASE_FC50399_FP.json` (`3×18k`)** | `0` (`3/3`) | `0` (`3/3`) | `0` (`3/3`) | `0` (`3/3`) | `0` (`3/3`) | `0` (`3/3`) | **`0` (`3/3`)** |
| **Детерминизм 5 seed (`2×4000`, `10` пар)** | `10/10` | `10/10` | `10/10` | `10/10` | `10/10` | `10/10` | **`10/10`** |
| **`snap_check.js --open=1` (Mirage / Ancient)** | `same: true` | `same: true` | `same: true` | `same: true` | `same: true` | `same: true` | **`same: true`** |
| **`reg_runner` контрольные + `REG-REACH`** | `15/15` + `7/7` | `15/15` + `7/7` | `15/15` + `7/7` | `15/15` + `7/7` | `15/15` + `7/7` | `15/15` + `7/7` | **`15/15` + `7/7`** |
| **`MULTI_TASK_WRITE_CONFLICTING` (7 матчей)** | `0` | `0` | `0` | `0` | `0` | `0` | **`0`** |
| **`MULTI_TASK_WRITE_SEQUENTIAL` (7 матчей)** | `183` | `183` | `183` | **`0`** | **`0`** | **`0`** | **`0`** |
| **`LOOK_OWNER_CONFLICT` / `staleEpochTasks`** | `0` / `0` | `0` / `0` | `0` / `0` | `0` / `0` | `0` / `0` | `0` / `0` | **`0` / `0`** |
| **`taskOscABA` / `gazeRapidFlips` / `routeStall64`** | `15` / `69` / `170` | `15` / `69` / `170` | `15` / `69` / `170` | `15` / `69` / `170` | `15` / `69` / `170` | без изменений | **`15` / `69` / `170`** |

---

## 3. Сравнение производительности (Node и Chromium 2D/3D)

### Node (`perf_audit.js`, `seed=120`, `ticks=18000`, `diag=normal`)

| Этап | Mirage `avgMs` | Mirage `p99` | Mirage `p99.9` | Ancient `avgMs` | Ancient `p99` | Ancient `p99.9` | `fpHash` vs `fc50399` |
|---|---:|---:|---:|---:|---:|---:|---|
| **`fc50399`** | `5.666` | `27.081` | `46.928` | `4.100` | `19.159` | `38.719` | эталон |
| **`8.0.0`** | `4.352` | `16.737` | `29.329` | `3.514` | `14.952` | `32.504` | `=` |
| **`8.0.1`** | `4.369` | `16.873` | `29.689` | `3.551` | `15.091` | `32.768` | `=` |
| **`8.0.2`** | `4.378` | `16.678` | `29.529` | `3.533` | `14.884` | `32.736` | `=` |
| **`8.0.3`** | `4.358` | `16.878` | `29.825` | `3.526` | `14.818` | `32.454` | `=` |
| **`8.0.4`** | `4.339` | `16.614` | `29.113` | `3.517` | `15.079` | `31.448` | `=` |
| **`8.0.5`** | **`4.357`** (`-23.1%`) | **`16.763`** (`-38.1%`) | **`29.326`** (`-37.5%`) | **`3.551`** (`-13.4%`) | **`15.106`** (`-21.2%`) | **`32.713`** (`-15.5%`) | **`=` (`0` расхождений)** |

### Chromium 2D/3D (`perf_browser_audit.js`, `duration=15s`, `radar`)

| Этап | Mirage `2D` avg / 1% Low | Mirage `3D` avg / 1% Low | Ancient `2D` avg / 1% Low | Ancient `3D` avg / 1% Low | `realErrs` |
|---|---|---|---|---|---|
| **`fc50399`** | `78.8` / `50.5` | `4.4` / `3.0` | `76.5` / `54.6` | `2.3` / `0.1` | `0` |
| **`8.0.0`** | `78.8` / `50.5` | `5.0` / `3.5` | `76.3` / `46.9` | `3.4` / `0.1` | `0` |
| **`8.0.1`** | `78.9` / `50.5` | `5.0` / `3.5` | `76.7` / `46.9` | `4.2` / `0.1` | `0` |
| **`8.0.2`** | `78.8` / `50.5` | `5.0` / `3.5` | `76.7` / `47.0` | `4.1` / `0.1` | `0` |
| **`8.0.3`** | `79.2` / `50.5` | `4.7` / `3.3` | `76.3` / `46.9` | `3.8` / `0.1` | `0` |
| **`8.0.4`** | `79.2` / `50.4` | `5.1` / `3.3` | `76.3` / `46.9` | `4.2` / `0.1` | `0` |
| **`8.0.5`** | **`78.9` / `50.5`** | **`4.9` / `3.5`** | **`76.3` / `46.9`** | **`3.3` / `0.1`** | **`0`** |

---

## 4. Полный перечень удалённых legacy-компонентов (этапы `8.0.2–8.0.5`)

1. **Удалённые 15 legacy-обёрток прямых писателей (`engine/`)**:
   - Задачи и маршруты (`task.js`): `setPost`, `clearPost`, `setPostRenew`, `taskYieldAndSet`, `startRoute`, `routeDrop` → заменены на `intentProposeTask`, `intentReleaseTask`, `intentProposeRoute`, `intentDropRoute`.
   - Гранаты (`throw-checks.js`, `decide.js`): `assignNade`, `nadeCancel` → заменены на `intentProposeNade`, `intentCancelNade`.
   - Движение (`move.js`): `movePath` → заменён на `intentProposeMove`.
   - Бой (`fight-state.js`): `fightState`, `fightHoldOff`, `fightReset` → заменены на `intentProposeFight`, `intentReleaseFight`.
   - Командные планы (`igl.js`): `tPhaseSet`, `tSetSite`, `tRequestExecute` → заменены на `intentProposeTeamPlan` (и `ctPlanCommitDo` для CT).
2. **Удалённые 10 ручных `_locks` (перенесены в сериализуемое хранилище `INTENT_STATE.constraints`)**:
   - В `8.0.2`: `_reposUntil` (`reposHold`), `_tradeUntil` (`tradeHold`), `_avoidPeekUntil` (`avoidPeek`), `_ppWaitUntil` (`prePeekWait`), `_roamSoundLockUntil` (`roamSoundLock`).
   - В `8.0.3`: `_waitPopUntil` (`waitPop`), `_noPlantUntil` (`noPlant`), `_stopPlantUntil` (`stopPlant`), `_drawUntil` (`weaponDraw`), `_exposedUntil` (`exposed`).
3. **Удалённая transition-инфраструктура и замыкания**:
   - `tRequestExecute._cbs`, `cbId` и `opts.onExecute` в `igl.js`/`brain-t.js`/`round.js`/`state_classes.json`;
   - `INTENT_SHADOW_POOL`, `intentShadowRecord`, `_shadowCmp`, `_shadowActualWinner`, `intentShadowResolveTick` и ветки `INTENT_MODE !== "active"` в `intent-arbiter.js`/`tick-step.js`/`state_classes.json`.

---

## 5. Неизменность `roadmap.html` и инструкция отката

- **Проверка `roadmap.html`**: `git diff baseline/block7_8-fc50399 -- roadmap.html` — **`0` различий** (`IDEA-002` и пользовательские планы не затронуты).
- **Быстрый откат к неизменяемой базе `fc50399`**:
  - Переключение на сохранённую ветку: `git checkout backup/block7_8-fc50399`
  - Или сброс текущей ветки на тег отката с последующей пересборкой `7/7`:
    ```powershell
    git reset --hard baseline/block7_8-fc50399
    node tools/rebuild/build.js
    ```
