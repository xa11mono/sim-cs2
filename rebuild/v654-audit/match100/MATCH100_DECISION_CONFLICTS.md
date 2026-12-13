# Аудит конфликтов решений, арбитра задач и ротаций (Матч №100, `bfd1434`)

## 1. Количественная сводка `dlogViolations`

За `30500` тиков в `MATCH100_BASELINE_TRACE.json` зафиксировано `dlogTotalViols = 79` записей `MULTI_TASK_WRITE_IN_TICK`:
- `70` записей с `conflicting: false` (последовательные перезаписи в один тик);
- **`9` записей с `conflicting: true`** (реальные конфликты или обходы арбитра в рамках одного тика).

| Тик | R | Бот | Переходы в одном тике (`prev -> next`, источник) | Первопричина |
|---:|---:|---|---|---|
| `3045` | 1 | `T1` | `contact:swing -> null (clearPost) -> rushFollow (setPost) -> coverplant (setPost)` | `AUD-010` + `brain-t` / `fight-state` |
| `4394` | 1 | `CT1` | `repos:rlcover -> retake (setPost) -> repos:rlcover (setPost)` | Отсутствие защиты `t0===tick` для `rlcover` (`AUD-009`) |
| `9328` | 2 | `T0` | `repos:fallback -> stageB:Stove (setPost) -> pickup (setPost)` | Смена задачи + подбор в том же тике (`AUD-009`) |
| `10178` | 2 | `T3` | `lineup:exec -> null (clearPost) -> lineup:exec (setPost)` | `throw-checks.js:738-743` (`AUD-010`) |
| `12132` | 2 | `T3` | `plantspot -> null (clearPost) -> utilWait (setPost) -> bombWait (setPost)` | `clearPost` обнуляет `b._task` с `lv=11` (`AUD-010`) |
| `13051` | 2 | `CT2` | `repos:hurt -> anchor (setPost) -> repos:back (setPost)` | Конкуренция CT ротейта/якоря и low-HP отхода |
| `22538` | 4 | `T1` | `fetchCover -> null (clearPost) -> rushFollow (setPost) -> coverplant (setPost)` | `AUD-010` после смены носителя C4 |
| `22545` | 4 | `T2` | `plantspot -> null (clearPost) -> rushFollow (setPost) -> coverplant (setPost)` | `AUD-010` при отдаче C4 с `9 HP` (`t=22544`) |
| `26931` | 5 | `T2` | `lineup:exec -> null (clearPost) -> lineup:exec (setPost)` | Повторный `clearPost -> setPost` в `lineup:exec` |

---

## 2. Основные классы конфликтов (по `TASK_LEVEL` в `engine/bot/task.js:245-260`)

### 2.1. Паритет `fetch` и `lineup:exec`, доминирование `repos:hurt` и `plantspot`
- В `engine/bot/task.js:250-256` уровни приоритета заданы так:
  - `plantspot`: `lv = 11` (блокирует даже `lineup:exec` у носителя C4 — см. `EP06_box28184`, `t=28184`, отказ `T3`: `занят «plantspot» (уровень 11)`, а также `t=13245` у `T0`).
  - `fetch`: `lv = 8` (`task.js:251`), равен `lineup:exec` (`lv = 8`, строка `250`) и выше обычного `lineup` (`lv = 4`, строка `256`). Это позволяет подбору C4 конкурировать на равных с критичной гранатой выхода.
  - `repos:hurt`: `lv = 6` — блокирует отмену при переходе в плант/постплант в критических эпизодах (`EP03_climb4024`: `T3` на `4024` отклоняет `postplant:pro/hold`, хотя в логе пишется `уровень 8: нет — занято задачей уровня не ниже` из-за внутреннего `taskCanSet`; `EP17_22`: `T0` на `12393` отклоняет `clearB:B Plat`).
  - `pickup`: `lv = 3` — тем не менее вклинивается при `clearPost` или в конце раунда (`EP04`: `13481` `CT2` сразу после убийства с `13 HP`; `EP07`: `29210` `T2/T3` в `ending` вместо удержания/контроля, и `9328` `T0` поверх `stageB:Stove`).

### 2.2. Обходы `clearPost -> setPost` (`AUD-010`)
- Подтверждены все 6 мест вызова `clearPost(b)` непосредственно перед `setPost(b, ...)` (в `brain-t-phases.js`, `brain-t-postplant.js`, `throw-checks.js:741-743`, `fight-state.js`, `endgame.js:184-189`).
- Вызов `clearPost(b)` уничтожает `b._task` (уровень, `t0`, историю удержания `POST_DWELL`), позволяя следующей подсистеме тут же поставить задачу более низкого или конфликтного типа, как это произошло на `3045`, `12132`, `22538`, `22545`.
- В связке с `AUD-009` (6 разрозненных проверок `b._task.t0 === tick`) арбитр не имеет единого метода `taskYieldAndSet()` с явными правилами вытеснения.

### 2.3. Массовый спам и перерасчёт `rotateSpotsA` у CT (`EP18_19`, `EP20_25`)
- В `engine/bot/brain-ct-players.js:184-203` при смерти опорника (`EP18_19_splitA`, `t=16086`, смерть `CT4`) вызывается `rotateSpotsA`.
- В `EP20_25_mid_conn` (`t=27468..27481`) зафиксировано, что сразу 4 CT-бота (`CT1`, `CT2`, `CT3`, `CT4`) пересчитывают `«rotateSpotsA»: вариантов 261, отсев {"рядом со взятым":3..4}, выбрано 5 из 5` каждые `5–8` тиков (на `27468`, `27476`, `27481`), создавая нагрузку на CPU (`AUD-021`) и нестабильность якорей при перестрелках.
- Также подтверждён `AUD-015` (`brain-ct-players.js:229-230, 342-343`): проверка `zsPre.state === "lost"` всегда ложна, т.к. `zoneState()` возвращает `{ primary, flags }`, а не `.state`.

### 2.4. Быстрые переколы IGL (`t=17451`, `t=19245`) и тимкилл `t=22395` (`EP05_28`)
- В раунде 3 зафиксированы два встречных перекола команды T: `t=17451 (A -> B)` и `t=19245 (B -> A)`. Из-за `AUD-006` (`igl.js:351, 419` проверяют несуществующий `s.tick || tick` вместо `s.born`) защита от перекола под активным смоком (`< 15s`) в `tSiteTaking` и `tRecallGate` всегда вырождается в `0 < 960 = true`.
- На `t=22395` в раунде 4 при выходе/установке на `A Site` зафиксирован тимкилл: `T2 (TN1R)` убивает союзного носителя C4 `T3 (magixx)` выстрелом в голову из AK сквозь смок (`smoke: true, tk: true`), что вызывает мгновенную потерю бомбы, её подбор `T2` с `9 HP` (`t=22538`) и экстренную передачу `T0` (`t=22544`) с двойным конфликтом в `task.js`.

---

## 3. Инженерные цели для Блока 7.2

1. Заменить разрозненные проверки `AUD-009` и обходы `AUD-010` единым контрактом перехода/вытеснения в `engine/bot/task.js` (`taskYieldAndSet` + матрица приоритетов), сведя `conflicting=true` в `MULTI_TASK_WRITE_IN_TICK` к `0`.
2. Развести приоритеты `lineup:exec` > `fetch` > `pickup` (и запретить `pickup` в состоянии `ending`/под обстрелом), а также корректно разрешить вытеснение `repos:hurt` для планта/постпланта в критический момент и `lineup:exec` у не-несущего.
3. Исправить `AUD-006` (`s.born` вместо `s.tick`), `AUD-015` (`zsPre.flags.lost`), добавить кэширование/коалесинг `rotateSpots` по тику/эпохе и проверить проверку дружественного огня на линии при стрельбе в смок.
