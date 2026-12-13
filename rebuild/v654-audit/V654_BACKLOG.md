# Единый бэклог v654 (`V654_BACKLOG.md`)

Актуальный единый реестр остаточных проблем, классификации конфликтов арбитра задач и замеров производительности по состоянию на **Блок 5** (`v654-team-intel-v6`). Исторический документ `rebuild/v654-audit/BLOCK4_BACKLOG.md` сохранён без изменений.

---

## 1. Классификация `MULTI_TASK_WRITE_CONFLICTING` и `taskOscABA`

### 1.1. Базовая классификация Блока 3.1 (`7c737ab`)

В Блоке 3.1 общее число множественных записей задач за тик `MULTI_TASK_WRITE_IN_TICK = 251` разделено на **217** допустимых последовательных переходов (`MULTI_TASK_WRITE_SEQUENTIAL`: `clearPost(X) → setPost(Y)`) и **34** реальных конфликта владения (`MULTI_TASK_WRITE_CONFLICTING`), а осцилляции `taskOscABA` составили **10**.

Детальная разбивка по парам источников/тегов на контрольной выборке Блока 3.1 (`7c737ab`):

- **`mirage#120@36000`** (`12` конфликтов `MULTI_TASK_WRITE_CONFLICTING`, `7` `taskOscABA`):
  - Конфликты:
    - `clearPost(null) => setPost(lineup:exec)`: **4**
    - `clearPost(null) => setPost(rotate) => setPost(repos:reload)`: **1**
    - `setPost(contact:swing) => clearPost(null)`: **1**
    - `setPost(contact:hold) => clearPost(null)`: **1**
    - `setPost(stageA:Connector) => setPost(probeA:Connector)`: **1**
    - `clearPost(null) => setPost(rushFollow) => setPost(coverplant)`: **1**
    - `clearPost(null) => setPost(mid:back) => setPost(pickup)`: **1**
    - `setPost(anchor) => setPost(pickup)`: **1**
    - `setPost(probeInfo) => setPost(pickup)`: **1**
  - Осцилляции `taskOscABA`:
    - `probeA:Connector → stageA:Connector → probeA:Connector`: **2**
    - `tradeA → lineup → tradeA`: **1**
    - `contact:hold → contact:swing → contact:hold`: **1**
    - `default:T Roof → lineup → default:T Roof`: **1**
    - `route:Connector → lineup → route:Connector`: **1**
    - `anchor → smokeWait → anchor`: **1**
- **`mirage#19@12000`** (`11` записей `MULTI_TASK_WRITE_CONFLICTING`, `1` `taskOscABA`):
  - Конфликты:
    - Цепочки переключения `repos:killmove <=> stageB:Stove` (до 7 записей за один тик): **6**
    - `setPost(endhunt) => setPost(rotate)`: **2**
    - `setPost(ambush) => setPost(endhunt)`: **1**
    - `setPost(ambush) => setPost(endhunt) => setPost(rotate)`: **1**
    - `setPost(tmid) => setPost(pickup)`: **1**
  - Осцилляции `taskOscABA`:
    - `anchor → lineup → anchor`: **1**
- **`ancient#77@12000`** (`2` конфликта `MULTI_TASK_WRITE_CONFLICTING`, `0` `taskOscABA`):
  - `setPost(stageA) => setPost(repos:rlcover)`: **1**
  - `setPost(contact:swing) => setPost(repos:rlcover)`: **1**
- Остальные 4 матча матрицы (`mirage#77`, `mirage#42`, `ancient#120`, `ancient#42`): суммарно **9** конфликтов и **2** `taskOscABA`.

### 1.2. Динамика в Блоке 5 (`REG_STATUS_BLOCK5.json`)

| Показатель | Блок 3.1 (`7c737ab`) | Блок 5 | Изменение |
|---|---:|---:|---:|
| `MULTI_TASK_WRITE_CONFLICTING` | `34` | `26` | `-23.5%` |
| `MULTI_TASK_WRITE_SEQUENTIAL` | `217` | `205` | `-5.5%` |
| `MULTI_TASK_WRITE_IN_TICK` (всего) | `251` | `231` | `-8.0%` |
| `taskOscABA` | `10` | `7` | `-30.0%` |
| `staleEpochTasks` | `0` | `0` | `0` |
| `contactHoldFreeze192` | `0` | `0` | `0` |
| `routeStall64` | `247` | `234` | `-5.3%` |
| `LOOK_OWNER_CONFLICT` | `0` | `0` | `0` |
| `MULTI_FACING_WRITE_CONFLICTING` | `0` | `0` | `0` |

Разбивка Блока 5 по 7 матчам:
- Конфликты `MULTI_TASK_WRITE_CONFLICTING` (`26`): `mirage#120 = 6`, `mirage#77 = 3`, `mirage#19 = 11`, `mirage#42 = 3`, `ancient#120 = 0`, `ancient#77 = 1`, `ancient#42 = 2`.
- Осцилляции `taskOscABA` (`7`): `mirage#120 = 1`, `mirage#77 = 0`, `mirage#19 = 1`, `mirage#42 = 0`, `ancient#120 = 3`, `ancient#77 = 1`, `ancient#42 = 1`.
- Главный остаточный очаг конфликтов на `mirage#19` (`11`) — переключение между `repos:killmove` и `stageB:Stove`, а также перехваты `pickup` и `lineup:exec` поверх активного `clearPost` / `probe` / `contact` — остаётся кандидатом на архитектурную доводку в последующих блоках.

---

## 2. Открытые дефекты `KNOWN_FAIL` (`REG-002`, `REG-003`, `REG-006`, `REG-013A`, `REG-014`)

| ID | Контроль | Блок 3.1 (естеств.) | Блок 5 (естеств.) | Тренд | Примечание / воспроизведение |
|---|---|---|---|---|---|
| `REG-002` | `PASS` | `1/2` (`50%`) | `1/4` (`25%`) | `INSUFFICIENT_SAMPLE` | Сверхбыстрые/резкие срывы при разворотах/боях; малая выборка (`4`). |
| `REG-003` | `PASS` | `1/6` (`16.67%`) | `1/6` (`16.67%`) | `UNCHANGED` | `mirage#120`, `tick=11111`, комбо `"Insta A Exec: 4 smokes + A Default flash"`. |
| `REG-006` | `PASS` | `173/115390` (`0.15%`) | `176/125533` (`0.14%`) | `UNCHANGED` | Редкие расхождения порогов укрытия/прицела. |
| `REG-013A` | `KNOWN_FAIL` | `1/37910` (`0.00264%`) | `2/41342` (`0.00484%`) | `UNCHANGED` | Перехват/пересчёт при подъёмах (`CLIMB_AT`). |
| `REG-014` | `KNOWN_FAIL` | `2/2` (`100%`) | `2/2` (`100%`) | `INSUFFICIENT_SAMPLE` | Утечка глобального состояния модуля при повторном `freshMatch()` в одном VM-контексте (дополнительно `REG-REACH-1` = `false`: сосед со старым `R[u]<<tick` за 16 тиков затапливает очищенную зону). |

### Детализация по ключевым открытым пунктам

1. **`REG-003` (`1/6`, `16.67%`) — срыв инста-смока:**
   - Воспроизведение в Блоке 5: `mirage#120`, `tick = 11111`, комбо `"Insta A Exec: 4 smokes + A Default flash"`.
   - Первопричина (зафиксированная в `rebuild/v654-audit/BLOCK4_BACKLOG.md`): при попытке расчёта `run-jump` броска с фактической геометрии точки спавна `nadeSolve` возвращает отказ `"не долетит"`, а запасное переключение на достижимый инста-лайнап или переназначение другому игроку в окне `0–9 с` не срабатывает.
2. **`REG-002` (`1/4`, `25%`) и `REG-006` (`176/125533`, `0.14%`):**
   - Сохраняются на уровне фона из Блока 3.1 при стабильно зелёных контрольных сценариях (`PASS`). Требуют профильного разбора после закрытия навигации/гранат/перезапуска состояния.
3. **`REG-014` (`2/2`, `100%`):**
   - Повторный вызов `freshMatch()` в том же VM-контексте (и в Node, и в браузерном `browserReg014`) даёт рассинхрон состояния (например, на Mirage первые отличия по `T0–T3` в `PERF_BROWSER_BLOCK3_1.json` возникают около тика `~16759–18268`). Остаётся плановой целью Блока 6 / изоляции состояния.

---

## 3. Причина сокращения `eligible` в `REG-008` (`1802 → 597 → 979`)

При аудите трассировки и кода `tools/dev/reg_runner.js` на базе Блока 3.1 (`7c737ab`) установлено:

1. **99%+ всех попаданий в `REG-008.eligible`** генерируются веткой периодической проверки `(tick & 3) === 0 && b.team === "T" && b.post?.tag === "repos:fallback"`.
2. **Фактические счётчики источников `eligible` на `7c737ab`:**
   - `mirage#120@36000`: `reg8Fallback = 198`, `reg8Voice = 0`.
   - `mirage#19@12000`: `reg8Fallback = 76`, `reg8Voice = 1`.
3. **Причина колебания `eligible` (`1802` до Блока 3.1 → `597` в Блоке 3.1 → `979` в Блоке 5):**
   - Стабилизация арбитра задач и `tSetSite` в Блоке 3.1 существенно уменьшила длительность удержания и число зависаний T-ботов в задаче `repos:fallback` (~3-кратное падение времени нахождения в `repos:fallback`), тогда как проверка голосовых переколов (`reg8Voice`) и жёсткость самого критерия не ослаблялись.
   - В Блоке 5 выборка `eligible` составила `979` при `failed = 0` (`0%`, **`PASS`**).

---

## 4. Просадки `0.1% Low` на Ancient в браузерном тесте (`PERF_BROWSER_BLOCK3_1.json` → `PERF_BROWSER_BLOCK5.json`)

Сравнение по `rebuild/v654-audit/PERF_BROWSER_BLOCK3_1.json` и `rebuild/v654-audit/PERF_BROWSER_BLOCK5.json`:

| Карта / Режим | Блок 3.1 (`avg / 1% / 0.1%`) | Блок 5 (`avg / 1% / 0.1%`) | `errs` | `wkStat.maxEncMs` (B3.1 → B5) |
|---|---:|---:|---:|---:|
| `ancient worker-2d` | `70.2 / 49.1 / 15.0` | `69.9 / 48.8 / 15.0` | `0` | `137.7 → 182.9` (`over50: 7 → 10`) |
| `ancient main-2d` | `68.1 / 23.8 / 8.0` | `68.4 / 24.9 / 7.5` | `0` | `—` |
| `ancient worker-diag` | `70.3 / 59.5 / 59.5` | `69.7 / 42.4 / 10.9` | `0` | `138.1 → 152.4` (`over50: 6 → 5`) |
| `ancient worker-3d` | `4.1 / 0.1 / 0.1` | `3.5 / 0.1 / 0.1` | `0` | `maxFrameMs: 12766.1 мс` (B5) |
| `mirage worker-2d` | `68.0 / 53.6 / 24.0` | `67.0 / 27.8 / 15.0` | `0` | `129.5 → 399.5` (`over50: 7 → 96`) |

**Установленные причины:**

1. **Просадки `0.1% Low = 15.0 FPS` в `ancient worker-2d` (`48.8 / 15.0`):** по данным `top20HeavyFrames` в `PERF_BROWSER_BLOCK5.json` все 3 тяжёлых кадра приходятся **на стартовую фазу `"loading"`** (`tickBefore = -1`): `dtMs = 83.3 мс` (`tSec = 0.11`, `lastCmdSent = "boot"`), `dtMs = 50.0 мс` (`tSec = 0.367`, `restore`) и `workMs = 53.7 мс` (`tSec = 0.362`, `restore`). Во время живого матча (`phaseTag = "live"`) кадров тяжелее 25 мс в `ancient worker-2d` не зафиксировано.
2. **Внутренние спайки WebWorker на Ancient:** несмотря на плавный 2D `rAF`, статистика воркера показывает редкие задержки сериализации/шага (`wkStat.maxEncMs = 182.9 мс`, `over50 = 10` против `7` в Блоке 3.1) и `staleTick` (`22.95%` в Блоке 5, `maxStaleTickRun = 27`).
3. **Главный поток (`main-2d`, `low01Fps = 7.5`, `maxMs = 150 мс`) и `worker-3d` (`avgFps = 3.5`, `low01Fps = 0.1`, `maxMs = 12766.1 мс`):** в `main-2d` просадки связаны с выполнением симуляции в UI-потоке (также проявляется при инициализации/тяжёлых тиках), а в `worker-3d` софт-рендер 3D на Ancient остаётся главным узким местом производительности для будущей оптимизации рендера.

---

## 5. История закрытия дефектов по блокам

| Элемент | Закрыт в блоке | Подтверждённый результат |
|---|---|---|
| `REG-004` (срыв раскидки перед выходом) | Блок 4 (`bee5552`) | `0/10` (`0%`, **`PASS`** в Б4, Б3.1 и Б5). |
| `REG-010`, `contactHoldFreeze192` | Блок 4 (`bee5552`) | `0/12` (`0%`, **`PASS`**), `contactHoldFreeze192 = 0`. |
| `REG-011` (перехват задачи при активном бое) | Блок 4 (`bee5552`) | `0/8` (`0%`, **`PASS`**). |
| `staleEpochTasks` | Блок 3.1 (`7c737ab`) | `2 → 0` во всех 7 матчах матрицы. |
| `REG-013B` (`navReachedDescent`) | **Блок 5** (текущий) | Естественное покрытие `0/0 (NOT_COVERED) → 95/95 (0%, PASS)` (Mirage `91/91`, Ancient `4/4`), контрольный **`PASS`**. |
