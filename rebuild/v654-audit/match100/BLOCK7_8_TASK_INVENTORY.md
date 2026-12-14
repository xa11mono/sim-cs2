# Инвентаризация источников задач и писателей состояний (`АРХ-01`, Блок 7.8.1)

**Ветка:** `v654-team-intel-v6` (`e079a07`)  
**Источники сверки:** `engine/**` (статический скан вызовов), [owners.json](../../../rebuild/owners.json), [modules.json](../../../rebuild/modules.json), [field_writers.json](../../../rebuild/field_writers.json).

---

## 1. Сводка входных интерфейсов и прямых писателей по каналам

| Канал | Изменяемые поля | Единственный писатель (owner) | Единый публичный вход | Вызовов / файлов в `engine/` | Остаточные исключения / замечания |
|---|---|---|---|---|---|
| **Место / Задача** (`task.js`) | `post`, `_task`, `crouching`, `_reposUntil` | `setPostDo`, `clearPostDo`, `taskYieldAndSet`, `placeStance`, `taskKeep` | `setPost`, `setPostRenew`, `taskYieldAndSet`, `clearPost`, `detourStart`, `taskKeep` | `setPost`: `135 / 24`; `taskYieldAndSet`: `7 / 4`; `clearPost`: `68 / 19`; `detourStart`: `5 / 4` | Запрещены `clearPost -> setPost`; `0` локальных `t0 === tick`; 3 замка (`_reposUntil`, `_tradeLock`, `_fillLock`) контролируются в `taskLocksTick` |
| **Гранаты** (`decide.js`, `throw-checks.js`, `exec-sync.js`, `plan.js`) | `nadeTask`, `nadeQueue`, `EXU.items` | `assignNadeDo`, `nadeTaskEnd`, `resetNades`, `exuReassign` | `assignNade`, `nadeCancel` (снаружи канала гранат) | `assignNade`: `58 / 14`; `nadeTaskEnd`: `33 / 3` (`decide.js`, `exec-sync.js`, `plan.js`, `throw-checks.js`) | В `task.js` синхронная уступка должна вызывать `nadeCancel` (`owners.json`); внутри `assignNadeDo`/`updateNadeTask1` устранены обходы `noNadeTask` |
| **Взгляд** (`turn.ts`, `look-arbiter.js`) | `facing`, `lookReason`, `_lookLvl` | `faceWrite`, `lookReset` | `lookArbiterR` → `faceWrite` | `lookArbiterR`: `1 / 1` (`turn.ts`); `faceWrite`: `5 / 1` (`turn.ts`) | Полная централизация (`LOOK_OWNER_CONFLICT = 0`, `MULTI_FACING_WRITE_CONFLICTING = 0`) |
| **Бой** (`fight-state.js`, `engagements.js`, `items.js`) | `state`, `holding`, `_fc` | `fightReset`, `fightHoldOff`, `fightSetFc` | `fightState`, `fightReset`, `fightHoldOff` | `fightState`: `3 / 2` (`engagements.js`, `items.js`) | `items.js:373` использует `fightState` при подборе; единый арбитраж целесообразен в Этапе `8.0` |
| **Ход / Движение** (`move.js`, `tick*.js`, `levels.js`) | `walking`, `curSpeed`, `path`, `_waitPopUntil` | `moveWalk`, `moveSpeed`, `movePath`, `moveWaitPop` | `movePath`, `moveWalk`, `moveSpeed`, `moveWaitPop` | `movePath`: `43 / 13`; `moveWalk`: `3 / 2`; `moveSpeed`: `10 / 6` | В `movePath` 13 вызывающих файлов (высокий приоритет для миграции в `IntentProposal` в Этапе `8.0`) |
| **План команды IGL** (`igl.js`, `brain-t.js`) | `teamTac.T` (`site`, `phase`, `planEpoch`, `comboIntent`) | `tSetSite`, `tRequestExecute`, `teamBumpEpoch` | `tRequestExecute`, `decisionGateTry`, `tRecallGate` | `tRequestExecute`: `6 / 2` (`brain-t.js`, `igl.js`) | Единая точка запуска выхода с проверкой `planEpoch` |

---

## 2. Детальная матрица вызовов по подсистемам (`АРХ-01`)

### 2.1. Позиционные задачи (`setPost` / `taskYieldAndSet` / `clearPost` / `detourStart`)
- **Ядро `engine/bot/task.js`:** `setPost`: `4`, `taskYieldAndSet`: `0` (определение), `clearPost`: `1`, `detourStart`: `1`.
- **Мозги CT/T:**
  - `engine/bot/brain-ct-players.js`: `setPost` `24`, `clearPost` `8`
  - `engine/bot/brain-t-phases.js`: `setPost` `18`, `taskYieldAndSet` `2`, `clearPost` `5`
  - `engine/bot/brain-t-postplant.js`: `setPost` `6`, `taskYieldAndSet` `1`, `clearPost` `4`
  - `engine/bot/brain-t.js`: `setPost` `5`, `clearPost` `8`
  - `engine/bot/brain-ct.js`: `clearPost` `1`
- **Командные координаторы CT/T:**
  - `engine/team/save-retake.js`: `setPost` `13`, `clearPost` `3`
  - `engine/team/ct-early.js`: `setPost` `12`, `clearPost` `4`
  - `engine/team/endgame.js`: `setPost` `12`, `clearPost` `7`
  - `engine/team/lurker.js`: `setPost` `9`, `clearPost` `2`
  - `engine/team/igl.js`: `setPost` `2`, `clearPost` `6`
  - `engine/team/roles.js`: `setPost` `2`
  - `engine/team/ct-setup.js`: `setPost` `1`
  - `engine/team/pro-positions.js`: `setPost` `1`
- **Бой / помощь / предметы / гранаты / режимы:**
  - `engine/nades/throw-checks.js`: `setPost` `5`, `taskYieldAndSet` `3`, `clearPost` `5`
  - `engine/bot/assist.js`: `setPost` `3`, `clearPost` `2`, `detourStart` `2`
  - `engine/bot/contact.js`: `setPost` `3`, `clearPost` `5`, `detourStart` `1`
  - `engine/match/items.js`: `setPost` `4`, `clearPost` `2`, `detourStart` `1`
  - `engine/bot/position.js`: `setPost` `3`
  - `engine/bot/fight-state.js`: `taskYieldAndSet` `1`, `clearPost` `2`
  - `engine/map/sites-spots.js`: `setPost` `2`
  - `engine/match/round.js`: `setPost` `2`
  - `engine/know/intel.js`: `setPost` `1`
  - `engine/core/modes.js`: `setPost` `1`, `clearPost` `1`
  - `engine/nades/exec-sync.js`: `setPost` `1`, `clearPost` `1`
  - `engine/nades/self.js`: `setPost` `1`
  - `engine/nades/decide.js`: `clearPost` `1`

### 2.2. Гранатные задачи (`assignNade` / `nadeTaskEnd`)
- **`assignNade` (`58` вызовов в `14` файлах):** `decide.js` (`20`), `self.js` (`7`), `save-retake.js` (`6`), `plan.js` (`5`), `lineups.js` (`4`), `contact.js` (`3`), `exec-sync.js` (`3`), `lurker.js` (`3`), `look-peek.js` (`2`), `intel.js` (`1`), `throw-checks.js` (`1`), `smoke-react.js` (`1`), `sound.js` (`1`), `endgame.js` (`1`).
- **`nadeTaskEnd` (`33` вызова в `3` файлах):** `throw-checks.js` (`30`), `plan.js` (`2`), `exec-sync.js` (`1`) — плюс определение в `decide.js`.

### 2.3. Все 10 унаследованных локальных замков (`_locks` в `rebuild/owners.json`)

| Замок (`_locks`) | Файл-владелец по `owners.json` | Фактические места записи / использования в `engine/` | Назначение | Статус для Этапа `8.0` |
|---|---|---|---|---|
| `_avoidPeekUntil` | `events` | `engine/know/events.js:680-681` (`knowAvoidPeek`) | Запрет повторного пика опасной точки (`6 с`) | Перенос в TTL предложения укрытия/позиции |
| `_drawUntil` | `items` | `engine/match/items.js:456`, чтение `engine/bot/shoot.js:74` | Анимация доставания оружия после смены | Состояние экипировки (`items`/`shoot`), не арбитр |
| `_exposedUntil` | `shoot` | `engine/bot/shoot.js:471` | Окно уязвимости после выстрела/отдачи | Таймер боевого состояния |
| `_noPlantUntil` | `bomb`, `move` | `engine/match/bomb.js:15,304,336,344` | Пауза после срыва/фейка планта C4 | Заменить на `IntentProposal` охлаждения C4 |
| `_ppWaitUntil` | `look-peek` | `engine/bot/look-peek.js:139,155,219,224,230,415` | Ожидание флешки при поп-пике | Заменить на условие готовности флешки/хода |
| `_reposUntil` | `task` | `engine/bot/task.js:278,298,302,728` | Срок удержания боевой перестановки (`taskKeep`) | Заменить на `ttl` предложения `IntentProposal` |
| `_roamSoundLockUntil` | `fov` | `engine/sense/fov.js:50,90` | Подавление повторной реакции на один звук в роуме | Перенос в обработчик звуковых триггеров |
| `_stopPlantUntil` | `bomb` | `engine/match/bomb.js:515`, чтение `fight-state.js:114`, `endgame.js:120,265` | Окно срыва планта при шуме/перестрелке | Объединить с состоянием C4 и боевым каналом |
| `_tradeUntil` | `intel` | `engine/know/intel.js:568,570` (`tradeAlertSet`, `tradeEnd`) | Окно доступности размена после смерти союзника | Перенос в приоритет/TTL предложения `tradeR` |
| `_waitPopUntil` | `move` | `engine/bot/move.js:24,47,152,166` (`moveWaitPop`) | Остановка перед входом до хлопка заказанной флешки | Объединить с каналом хода и `EXU` |

---

## 3. Аудит 5 остаточных конфликтных окон `fetch`/`plantspot` vs `nadeTask`

| Эпизод | Бот / задача | Граната и причина конфликта (подтверждено трассировкой) | Классификация |
|---|---|---|---|
| **Mirage #100 R11 (`79514–79526`, 13 т.)** | `T3` (`fetch`, `lv=8`) | На `79418` (`exu=1`, `T.exec.flash.B`, `opts.from=false`) и на `79514` (`exu=3`, `T.exec.cross.B`, `opts.from=false`) `assignNadeDo()` пропустил проверку `taskCanSet()` из-за `!opts.from`, повесив `nadeTask` поверх активного `fetch`; `exu` сменился `1 → 3` после срыва `1` на `79430` (`«не ложится с точки лайнапа»`), на `79526` `lineup:exec` (`lv=8`) перебил `fetch`, а на `79534` снова упал. Дополнительно в этом окне `fetchCover` ошибочно триггерил `/^fetch/` у `T0`/`T1`. | **Реальный конфликт** выдачи и конкуренции за `movePath` |
| **Mirage #100 R17 (`129779–129786`, 8 т.)** | `T3` (`fetch`, `lv=8`) | На `129779` поставлена задача `fetch` поверх `nadeTask` (`B Exec: 2 smokes`), но синхронного снятия `nadeTask` не было; `updateNadeTask1()` держал 8-тиковый таймер `_blkSince >= 8` (`throw-checks.js:637`) перед снятием. | **Задержка отмены** (8-тиковый конфликт) |
| **Mirage #100 R22 (`165369–165392`, 24 т.)** | `T3` (`plantspot`, `lv=11`) | На `165369` `setPost` выдал `plantspot` поверх `nadeTask` (`CT Jungle Exec` flash), но бот находился в радиусе `t.from` (`here === false`), и вся ветка снятия `throw-checks.js:631-639` стояла внутри `if(here)` и не срабатывала 24 тика до отхода с точки броска (`165393`). | **Реальный конфликт** цели движения (24 тика) |
| **Ancient #120 R12 (`87947`, 1 т.)** | `T3` (`plantspot`, `lv=11`) | На `87947` при переходе в `plantspot` `updateNadeTask1()` вызвал `nadeTaskEnd(..., 0, false)` с `queue=false`: `nadeQueueNext()` тут же вытолкнул из `b.nadeQueue` следующую гранату (`molly → Pillar`) на 1 конфликтный тик (`87947`), прежде чем она была снята на `87948`. | **Ложный 1-тиковый ре-поп очереди** |
| **Ancient #120 R20 (`150086`, 1 т.)** | `T2` (`plantspot`, `lv=11`) | На `150086` при переходе в `plantspot` `updateNadeTask1()` вызвал `nadeTaskEnd(..., 0, false)` с `queue=false` для `molly → Pillar`, а `nadeQueueNext()` вытолкнул `flash → B Cubby` на 1 конфликтный тик (`150086 → 150087`). | **Ложный 1-тиковый ре-поп очереди** |
