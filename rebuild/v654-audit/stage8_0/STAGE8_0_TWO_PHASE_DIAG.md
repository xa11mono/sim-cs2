# Диагностика текущего арбитра `IntentProposal` на `da3a6ec` (до двухфазного переноса)

Дата: 2026-12-15  
Базовая версия: `da3a6ec` (ветка `v654-team-intel-v6`, точка отката `baseline/block7_8-fc50399`)  
Артефакт измерений: [STAGE8_0_TWO_PHASE_DIAG.json](./STAGE8_0_TWO_PHASE_DIAG.json)  
Инструмент: [diag_stage8_two_phase.js](../../../tools/dev/diag_stage8_two_phase.js)

---

## 1. Статический аудит `intentResolveChannel()` и немедленных commit-путей
- **Вызовов `intentResolveChannel(` в `engine/` (исключая определение функции)**: **`0`**.
- **Подключённых фаз `intentBeginPhase()` / `intentCommitPhase()` в [tick-step.js](../../../engine/core/tick-step.js)**: **`0` / `0`**.
- **Немедленных commit-путей внутри `intentPropose*` / `intentRelease*` / `intentDrop*` / `intentCancel*` в [intent-arbiter.js](../../../engine/bot/intent-arbiter.js)**: **`13`** (не считая отсутствие функции `intentCommitPhase`):
  - `intentProposeTask` → `setPostDo` (строка `532`);
  - `intentReleaseTask` → `clearPostSoft` / `clearPostDo` (`582`, `584`);
  - `intentProposeRoute` → `startRouteDo` (`613`), `intentDropRoute` → `routeDropDo` (`619`);
  - `intentProposeNade` → `assignNadeDo` (`662`), `intentCancelNade` → `nadeCancelDo` (`681`);
  - `intentProposeMove` → `movePathDo` (`690`);
  - `intentProposeFight` → `fightStateDo` (`704`), `intentReleaseFight` → `fightResetDo` / `fightHoldOffDo` (`718`, `720`);
  - `intentProposeTeamPlan` → `_intentPlanCommitT` / `_intentPlanCommitCT` (`789`, `813`).

Вывод: `intentResolveChannel()` на `da3a6ec` не участвует в обычном игровом цикле; арбитраж сводится к немедленной мутации состояния при каждом вызове `intentPropose*`.

---

## 2. Тест порядка `anchor → fetch` vs `fetch → anchor` (Mirage и Ancient)
Проверено на одном снимке (`mkSnapshot`/`mkRestore`, `seed=120`, тик `1080`) в двух режимах: с активным маршрутом `b._route` (`withRoute`) и со сброшенным маршрутом (`noRoute`).

| Карта / режим | `anchor → fetch` (итог `post` / `lv`) | `fetch → anchor` (итог `post` / `lv`) | `equalTask` | `equalPost` | `equalCommitted` | `equalSnap` |
|---|---|---|---|---|---|---|
| **Mirage (`withRoute`)** | `route:Palace` (`lv=2`), `fetch` отклонён (`T.t0 === tick`) | `fetch` (`lv=8`), `anchor` отклонён | `false` | `false` | `false` | `false` (`efbb0ce9...` vs `478cabe1...`) |
| **Mirage (`noRoute`)** | `anchor` (`lv=1`), `fetch` отклонён (`T.t0 === tick`) | `fetch` (`lv=8`), `anchor` отклонён | `false` | `false` | `false` | `false` (`0f3c594f...` vs `af5fb626...`) |
| **Ancient (`withRoute`)** | `route:Tunnel` (`lv=2`), `fetch` отклонён (`T.t0 === tick`) | `fetch` (`lv=8`), `anchor` отклонён | `false` | `false` | `false` | `false` (`dbf48531...` vs `6e864cb8...`) |
| **Ancient (`noRoute`)** | `anchor` (`lv=1`), `fetch` отклонён (`T.t0 === tick`) | `fetch` (`lv=8`), `anchor` отклонён | `false` | `false` | `false` | `false` (`605a3ade...` vs `fc454456...`) |

**Первопричина**: немедленный commit внутри `intentProposeTask` сразу записывает `b._task.t0 = tick`, после чего правило `T.t0 === tick && lv < 11` в `taskCanSet` ([task.js](../../../engine/bot/task.js#L341-L352)) блокирует более приоритетную заявку `fetch` (`lv=8`), поступившую второй в том же тике.

---

## 3. Естественный эпизод Mirage `seed=77` около тика `2346`
- **Наблюдение**: на тике `2346` у `T1` активна задача `tradeR` (`lv=9`) и активный маршрут `b._route.key = "splitA_cross:0"`.
- **Побочный дефект**: вызов `intentProposeTask(T1, ..., "fetch")` (`lv=8`) получает ожидаемый отказ `"занято задачей уровня не ниже"`, `tradeR` остаётся активной, но `b._route` обнуляется (`rBefore = "splitA_cross:0"` → `rAfter = null`).
- **Первопричина**: в `setPostDo` ([task.js](../../../engine/bot/task.js#L500-L512)) проверка `if(lv >= TASK_ROUTE_CANCEL) b._route = null;` выполняется **ДО** проверки `taskCanSet(b, tag)` / `detourOk`. Поскольку `lv(fetch) = 8 >= TASK_ROUTE_CANCEL`, любая отклонённая заявка уровня `>= 8` уничтожает чужой маршрут!

---

## 4. Базовый тест перестановки 6 генераторов (`teamBrains`, `nadeBrains`, `fightState`, `contactTick`, `assistTick`, `bombTick`)
Прогон 4 перестановок на одном снимке Mirage и Ancient выявил прямую зависимость исхода от порядка вызова генераторов (`allEqual = false` на обеих картах):

| Критерий | Mirage (`4` перестановки) | Ancient (`4` перестановки) | Причина на `da3a6ec` |
|---|---|---|---|
| `winnerAndRejected` (`intentResolveChannel`) | `false` (`hasLastResolve=false`) | `false` (`hasLastResolve=false`) | `intentResolveChannel()` не вызывается |
| `committed` | `true` (`bec041612c704102`) | `false` (`86327590a0ed88d7` vs `bea998f3ca110f36`) | немедленные записи `task`/`route` |
| `taskPost` | `true` | `false` (`463cea88...` vs `3d66c28a...`) | порядок `contactTick`/`bombTick`/`teamBrains` |
| `route` | `true` | `false` (`a443c681...` vs `2c707e2e...`) | порядок сбоев/сброса `b._route` |
| `nadeTask` | `false` (`af01c597...` vs `f7463104...`) | `true` | немедленный `assignNadeDo` и побочные мутации `post`/`nadeFlags` |
| `fightState` | `true` | `true` | единичный переход на выбранной сцене |
| `teamPlan` | `true` | `true` | стабильный план на выбранной сцене |
| `snapshot` | `false` (`3` разных хеша) | `false` (`3` разных хеша) | мгновенные побочные эффекты генераторов |
| `fpdiff128Zero` (128 тиков) | `false` (`b005d347...` vs `50420c4e...`) | `false` (`fecd6385...` vs `99101f4e...`) | расхождение снимка растёт за 128 тиков |
