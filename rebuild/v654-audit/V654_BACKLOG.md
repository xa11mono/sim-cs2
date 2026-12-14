# Единый бэклог v654 (`V654_BACKLOG.md`)

Актуальный единый реестр остаточных проблем, классификации конфликтов задач, разбора `routeStall64`, честной оценки `REG-013B` и замеров производительности по состоянию на **Блок 6.1** (`v654-team-intel-v6`). Исторический документ `rebuild/v654-audit/BLOCK4_BACKLOG.md` сохранён без изменений.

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

### 1.2. Сохранение остаточных конфликтов и осцилляций (Блок 3.1 → Блок 5 → Блок 6)

В бэклоге сохраняются остаточные **26** конфликтов и **7** осцилляций Блока 5, а также актуальные показатели Блока 6 (`REG_STATUS_BLOCK6.json`):

| Показатель | Блок 3.1 (`7c737ab`) | Блок 5 (`d8a7154`) | Блок 6 (текущий) |
|---|---:|---:|---:|
| `MULTI_TASK_WRITE_CONFLICTING` | `34` | `26` | **`25`** |
| `MULTI_TASK_WRITE_SEQUENTIAL` | `217` | `205` | **`193`** |
| `MULTI_TASK_WRITE_IN_TICK` (всего) | `251` | `231` | **`218`** |
| `taskOscABA` | `10` | `7` | **`13`** |
| `staleEpochTasks` | `0` | `0` | **`0`** |
| `contactHoldFreeze192` | `0` | `0` | **`0`** |
| `routeStall64` | `247` | `234` | **`164`** |
| `LOOK_OWNER_CONFLICT` | `0` | `0` | **`0`** |
| `MULTI_FACING_WRITE_CONFLICTING` | `0` | `0` | **`0`** |

Разбивка Блока 6 по 7 матчам:
- Конфликты `MULTI_TASK_WRITE_CONFLICTING` (`25`): `mirage#120 = 17`, `mirage#77 = 0`, `mirage#19 = 2`, `mirage#42 = 2`, `ancient#120 = 0`, `ancient#77 = 0`, `ancient#42 = 4`.
- Осцилляции `taskOscABA` (`13`): `mirage#120 = 5`, `mirage#77 = 1`, `mirage#19 = 1`, `mirage#42 = 0`, `ancient#120 = 4`, `ancient#77 = 2`, `ancient#42 = 0`.
- Известные остаточные паттерны (`repos:killmove <=> stageB`, `pickup` / `lineup:exec` поверх `clearPost` / `probe`) остаются в бэклоге для будущей точечной арбитрации.

---

## 2. Открытые `KNOWN_FAIL`

| ID | Контроль (B6) | Блок 3.1 (естеств.) | Блок 5 (естеств.) | Блок 6 (естеств.) | Примечание / воспроизведение |
|---|---|---|---|---|---|
| `REG-001` | `PASS` | `0/1889` (`0%`) | `0/1617` (`0%`) | `11/1542` (`0.71%`) | Сдвиг траекторий после фикса `REACH`; Mirage `mirage#77 r=1 t=2780..2808` (`CT2`, `lookReason="rotate_threat"`): держит `spotted age=0` `T3`/`T1` на `Cross`, а детектор берёт евклидово ближайших `sound age=28..36` `T2`/`T4` за стеной в `Palace` (`los=false`). |
| `REG-002` | `PASS` | `1/2` (`50%`) | `1/4` (`25%`) | `1/3` (`33.33%`) | Малая выборка (`INSUFFICIENT_SAMPLE`), дефект фланговых подходов ретейка B. |
| `REG-003` | `PASS` | `1/6` (`16.67%`) | `1/6` (`16.67%`) | `2/6` (`33.33%`) | Срыв инста-смока `"Insta A Exec: 4 smokes + A Default flash"`: `mirage#120 t=10905`, `mirage#42 t=10311` (`nadeSolve` `"не долетит"` / отсутствие переключения на резервный инста-слот, первопричина в `rebuild/v654-audit/BLOCK4_BACKLOG.md`). |
| `REG-004` | `PASS` | `0/10` (`0%`) | `0/10` (`0%`) | `1/11` (`9.09%`) | Единичный переход `setup -> execute` с `critActive === false` после сдвига таймингов `REACH`. |
| `REG-006` | `PASS` | `173/115390` (`0.15%`) | `176/125533` (`0.14%`) | `143/109572` (`0.13%`) | Редкие осцилляции взгляда между постом и угрозой (`gazeRapidFlips`). |
| `REG-014` | `KNOWN_FAIL` | `2/2` (`100%`) | `2/2` (`100%`) | `2/2` (`100%`) | Утечка состояния модулей при повторном `freshMatch()` в одном VM-контексте. |

---

## 3. Разбор `routeStall64` (`234` в Блоке 5 → `174` в промежуточном diag → `164` в Блоке 6)

Полная трассировка каждого уникального эпизода простоя `>= 64` тиков (условие `!b.atPost && b.path && b.path.length && b.pathIdx < b.path.length && !b.holding`) выполнена скриптом `tools/dev/diag_routestall.js` и сохранена в `rebuild/v654-audit/DIAG_ROUTESTALL64_BLOCK6.json`.

- **Всего уникальных эпизодов в `DIAG_ROUTESTALL64_BLOCK6.json`:** `174` (после доводки `navLandedDescentAction` в финальном `REG_STATUS_BLOCK6.json` снизилось до **`164`** против `234` в Блоке 5 и `247` в Блоке 3.1).
- **Распределение по картам и seed (`DIAG_ROUTESTALL64_BLOCK6.json`):**
  - `mirage`: `108` (`mirage#120`: `40`, `mirage#19`: `39`, `mirage#42`: `15`, `mirage#77`: `14`)
  - `ancient`: `66` (`ancient#120`: `34`, `ancient#77`: `27`, `ancient#42`: `5`)
- **Длительность уникальных эпизодов:** `avg = 94.8` тиков (`~1.48 с`), `p95 = 160` тиков (`2.5 с`), `max = 313` тиков (`~4.89 с`, `mirage#120 r=5 t=32042..32355`, `T3 plantspot` у `Tetris`). Вечных застреваний `0` (`stuck64 = 0`, `airStuck20 = 0`).
- **Классификация причин (`174` эпизода):**
  1. **Штатные игровые паузы и командная координация (`122/174`, `70.1%`):**
     - `ally_bodyblock_or_queue` — **58** (очередь / разъезд с союзником в узких входах и на выходе со спавна);
     - `nade_lineup_or_wait` — **37** (подготовка/ожидание тайминга на лайнапе, в т.ч. `lineup:exec`: `25`, `lineup`: `6`);
     - `combat_or_contact_wait` — **13** (задержка при контакте / видимом враге, в т.ч. `contact:swing`: `7`);
     - `execute_staging_wait` — **12** (ожидание команды в `stageA` / `stageB` перед выходом);
     - `smoke_or_fire_block` — **2** (удержание перед дымом/огнём).
  2. **Геометрические замедления и вертикальные переходы (`52/174`, `29.9%`):**
     - `vertical_level_stall` — **25** (подъём к `wp0` выше текущего пола на 30–60 ед., например `Stove` `z=-80→-50`, `Cart` `z=-160→-127`, `Ticket` `z=-159→-101`, `Tetris` `z=-111→-50`);
     - `nav_geometry_or_stuck` — **24** (обход/подстройка траектории при `repos:hurt`, `rotate`, `plantspot` и `retake`);
     - `climb_or_ladder_stall` — **3** (`climb=true`, вход на ящик/лестницу у `Mirage Van`, `Ancient Xbox`, `Ancient CT Spawn`).
- **Топ-зоны:** `mirage: на «Van»` (`16`), `mirage: на «T Roof»` (`15`), `mirage: на «T Spawn»` (`13`), `mirage: на «Stove»` (`12`), `ancient: на «Mid»` (`11`), `ancient: на «CT Spawn»` (`9`), `mirage: на «CT»` (`7`), `ancient: на «T Ramp»` (`7`).

---

## 4. Честная оценка `REG-013B` на Блоке 3.1 и причины динамики `REG-008`

- **Честный прогон Блока 3.1 (`7c737ab`) с новым многотиковым детектором `REG-013B`** (`rebuild/v654-audit/REG_STATUS_BLOCK3_1_FAIR_B5.json`):
  - **Блок 3.1 (`7c737ab`)**: **`KNOWN_FAIL` — `3/85` (`3.53%`)**, по картам: Mirage `2/82` (`2.44%`), Ancient `1/3` (`33.33%`). Эпизоды: `mirage#120 t=3744 CT3` (`zStart=-44→zLand=-128`), `mirage#120 t=5396 T0` (`zStart=-39→zLand=-168`), `ancient#42 t=7282 CT3` (`zStart=113→zLand=39`).
  - **Блок 5 (`d8a7154`)**: **`PASS` — `0/95` (`0%`)**, Mirage `0/91`, Ancient `0/4`.
  - **Блок 6 (текущий)**: **`PASS` — `0/83` (`0%`)**, Mirage `0/80`, Ancient `0/3`.
- **Сокращение `eligible` в `REG-008` (`1802 → 597 → 979 → 1666`):** `99%+` выборки формируется периодической проверкой `(tick & 3) === 0 && b.team === "T" && b.post?.tag === "repos:fallback"`. Сдвиг обусловлен изменением доли тиков в задаче `repos:fallback` между ревизиями, при этом `failed = 0` (`0%`, `PASS`) сохраняется стабильно на всех этапах.

---

## 5. Анализ производительности (`PERF_BLOCK6.json`, `PERF_BROWSER_BLOCK6.json`, `PERF_BROWSER_3D_GPU_CHECK.json`)

### 5.1. Стоимость `navLandedDescentAction` и причины сдвигов `avgMs` / `p99` в Node (`18000` тиков)

Прямой профильный замер на `6000` тиках показал пренебрежимо малую стоимость `navLandedDescentAction`:
- **Mirage (`seed=120`)**: `45563` вызовов, суммарно **`21.633 мс`** (**`0.035%`** от общего времени `61771.4 мс`, `skips=0, repaths=1`).
- **Ancient (`seed=120`)**: `46588` вызовов, суммарно **`18.34 мс`** (**`0.0276%`** от общего времени `66496.7 мс`, `skips=2, repaths=0`).

Сравнение `PERF_BLOCK3_1.json` → `PERF_BLOCK5.json` → `PERF_BLOCK6.json` (`normal`):

| Метрика / Счётчик | Mirage B3.1 | Mirage B5 | Mirage B6 | Ancient B3.1 | Ancient B5 | Ancient B6 |
|---|---:|---:|---:|---:|---:|---:|
| `avgMs` | `3.665` | `4.486` | **`3.793`** | `3.425` | `4.023` | **`4.154`** |
| `p99Ms` | `17.870` | `22.058` | **`16.141`** | `16.131` | `21.865` | **`30.983`** |
| `maxMs` | `271.637` | `143.268` | **`120.045`** | `160.587` | `115.593` | **`134.416`** |
| `over200` | `2` | `0` | **`0`** | `0` | `0` | **`0`** |
| `beliefMs` | `712.84` | `810.97` | **`670.11`** | `496.16` | `583.89` | **`609.63`** |
| `tBrainMs` | `10221.57` | `12488.10` | `11452.91` | `12451.33` | `12139.83` | `15468.46` |
| `ctBrainMs` | `7525.79` | `6555.18` | `6811.94` | `7983.57` | `13250.55` | `13216.52` |
| `buildWaypointPath` | `82838` | `75886` | `86911` | `71453` | `77475` | **`86204`** |
| `hasVision` | `718696` | `634553` | `668399` | `401160` | `568045` | **`715678`** |
| `hasLOS` | `4777210` | `4800352` | `5205526` | `3543235` | `3801399` | **`4517268`** |

- **Вывод по Mirage:** временный рост до `4.486 / 22.058 мс` в Блоке 5 не воспроизвёлся в Блоке 6 — на свободном CPU Mirage в Блоке 6 показал **`avgMs = 3.793`, `p99 = 16.141 мс`, `max = 120.045 мс`** (`p99` и `max` лучше, чем в Блоке 3.1), а добавление `REACH_CLR` даже не увеличило `beliefMs` (`712.84 → 670.11 мс`).
- **Вывод по Ancient:** рост `avgMs` (`3.425 → 4.154 мс`) и `p99` (`16.131 → 30.983 мс`) вызван не `navLandedDescentAction` (`0.0276%`) и не `REACH_CLR` (`beliefMs = 609.63` из ~`41500 мс`), а ростом нагрузки внутри `ctBrain` (`7983.57 → 13216.52 мс`) и `tBrain` (`12451.33 → 15468.46 мс`): число `buildWaypointPath` выросло на **+20.6%** (`71453 → 86204`), `hasVision` — на **+78.4%** (`401160 → 715678`), `hasLOS` — на **+27.5%** (`3.54M → 4.52M`). Профилирование `ctBrain` / `buildWaypointPath` / `hasVision` на Ancient сохраняется в бэклоге.

### 5.2. Разбор `Mirage worker-2d` `1% Low` (`loading / freeze / live`)

Доработанный `tools/page/perf_browser_audit.js` разделяет статистику по фазам `loading`, `freeze` и `live`:
- В `PERF_BROWSER_BLOCK6.json` режим **`mirage worker-2d`** полностью вернулся к уровню Блока 3.1 (`67.3 / 53.4 / 24.0 FPS` против `68.0 / 53.6 / 24.0 FPS` в Блоке 3.1, `errs = 0`):
  - `loading` (`18` кадров): `51.4 / 15.0 / 15.0 FPS` (`1` кадр `dtMs = 66.6 мс` при `lastCmdSent = "restore"`, `tickBefore = -1`);
  - `freeze` (`1135` кадров): **`80.6 / 59.5 / 59.5 FPS`** (`over33 = 0`, `over50 = 0`);
  - `live` (`1545` кадров): **`60.2 / 59.5 / 59.5 FPS`** (`over33 = 0`, `over50 = 0`, `maxWorkMs = 2.6 мс`).
- На дополнительном контрольном замере (`PERF_BROWSER_3D_GPU_CHECK.json`) на сборке Блока 5 также получено `68.0 / 51.9 / 20.0 FPS` (`live`: `61.3 / 59.5 / 59.5 FPS`, `0` кадров `> 33 мс`). Таким образом, просадка `1% Low = 27.8 FPS` в одном прогоне Блока 5 (`20` кадров `33.4–49.9 мс` и спайк `wkStat.maxEncMs = 399.5 мс` на `tSec = 3.9–5.0`) была внешним фризом среды, а не деградацией рендера или движка.

### 5.3. Разбор `worker-3d` (3–5 FPS, WebGL renderer и пауза 12.3–12.7 с)

По данным `PERF_BROWSER_BLOCK6.json` и специального сравнения `PERF_BROWSER_3D_GPU_CHECK.json`:
- **Причина 3–5 FPS в стандартных headless-прогонах:** Chromium без флагов аппаратного ускорения поднимает программный CPU-рендер **`ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` (`hardwareAccelerated: false`)** — в Блоке 6 на нём Mirage `worker-3d` даёт `4.8 / 3.3 / 3.3 FPS`, Ancient `worker-3d` — `4.2 / 0.1 / 0.1 FPS` (`maxMs = 9149.6 мс`).
- **Причина паузы 9.1–12.7 с на Ancient (`maxMs = 12766.1 мс` в B5, `12332.9 мс` в GPU-check, `9149.6 мс` в B6):** в момент паузы (`phaseTag = "freeze"`, `tSec ~ 9.8–13.4`) `workMs` в JS главного потока составляет `0–0.1 мс` — блокируется сам графический поток SwiftShader при завершении загрузки `data/maps/ancient/world_finish.bin` в `d3LoadFinish()` и синхронном перепекании shadow map `2048×2048` в `d3BuildShadow()` (`view/view3d.js:1038-1053`).
- **Проверка на реальном GPU (`--gpu d3d11`):** при запуске с **`ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11)` (`hardwareAccelerated: true`)** 3D-режим работает плавно с полным vSync:
  - **Mirage `worker-3d`**: **`67.9 / 59.5 / 59.5 FPS`** (`maxMs = 16.8 мс`, `over33 = 0`, `over50 = 0`);
  - **Ancient `worker-3d`**: **`69.6 / 59.5 / 59.5 FPS`** (`maxMs = 16.8 мс`, `over33 = 0`, `over50 = 0`).

---

## 6. История закрытия дефектов по блокам

| Элемент | Закрыт в блоке | Подтверждённый результат |
|---|---|---|
| `REG-004` (срыв раскидки перед выходом) | Блок 4 (`bee5552`) | `0/10` в Б4, Б3.1 и Б5 (в Б6 остаточный `1/11` после сдвига траекторий `REACH`). |
| `REG-010`, `contactHoldFreeze192` | Блок 4 (`bee5552`) | `0/4` (`PASS`), `contactHoldFreeze192 = 0` в Б4–Б6. |
| `REG-011` (перехват задачи при активном бое) | Блок 4 (`bee5552`) | `0/7` (`PASS`) в Б6. |
| `staleEpochTasks` | Блок 3.1 (`7c737ab`) | `2 → 0` во всех 7 матчах в Б3.1, Б5 и Б6. |
| `REG-013B` (`navReachedDescent`) | Блок 5 (`d8a7154`) + доводка Б6 | Честный Б3.1: `3/85 (3.53% KNOWN_FAIL)` → Б5: `0/95 (0%, PASS)` → Б6: **`0/83 (0%, PASS)`** (Mirage `80/80`, Ancient `3/3`). |
| `REG-REACH-1` (мгновенное затопление от `R[u]<<tick`) | Блок 6 (`ef2a0b3`) | **`7/7 ok: true`** на Mirage и Ancient (`REACH_CLR` барьер очистки). |
| `REG-013A` (устаревший `REACH/LAST_CLEAR`) | Блок 6 (`ef2a0b3`) | `1/37910` (B3.1) · `2/41342` (B5) → **`0/37097 (0%, PASS)`** (Mirage `22660/22660`, Ancient `14437/14437`). |
| `REG-001`, `REG-003`, `REG-004`, `REG-008` | **Блок 6.1** (текущий) | **`REG-001`: `0/952`**, **`REG-003`: `0/2`**, **`REG-004`: `0/7`**, **`REG-008`: `0/889`** (`PASS`); все закрытые `REG` и `REG-REACH-1..7` сохранены. |

---

## 7. Итоги Блока 6.1 (стабилизация после `REACH`)

Источники: `rebuild/v654-audit/REG_STATUS_BLOCK6_1.json`, `rebuild/v654-audit/DIAG_ROUTESTALL64_BLOCK6_1.json`, `rebuild/v654-audit/PERF_ANCIENT_PROFILE_BLOCK6_1.json`, `rebuild/v654-audit/PERF_BLOCK6_1.json`, `rebuild/v654-audit/PERF_BROWSER_BLOCK6_1.json`.

### 7.1. Регрессии и аномалии (`REG_STATUS_BLOCK6_1.json`)

- **Закрытые до нуля регрессии:**
  - `REG-001`: `11/1542` (Б6) → **`0/952` (`PASS`)** (`engine/bot/look-arbiter.js`: при `rotate_threat` за стеной отфильтрованы противоположные `appearFrom` в `lookKnowPt` и `lookFilter`, приоритет отдан `cornerLook` / `openToward` в полусфере угрозы + усилена весовая шкала `kDist`/`kSrc`, ускорен `sharpUrgent` в `engine/bot/turn.ts`).
  - `REG-003`: `2/6` (Б6) → **`0/2` (`PASS`)** (`engine/nades/throw.js`, `engine/nades/throw-checks.js`, `engine/core/tick-step.js`: ограничение скорости разбега `rRef.speed * 1.04`, разделение `_tnMiss` по `trusted`/`moving`, допуск верифицированных `exact`-лайнапов, удержание `lineup:exec` и `waitForAim`).
  - `REG-004`: `1/11` (Б6) → **`0/7` (`PASS`)** (`engine/nades/plan.js`: запрещено слияние старых не-инста слотов дымов в `execPlanBuild`, когда `liveNonLurkSmokes === 0`).
  - `REG-008`: **`0/889` (`PASS`)** (`engine/team/roles.js`: `pathAvoidsTSpawn` проверяет командный `buildWaypointPath` с шагом по сегменту <= `48 px`).
  - Сохранены `PASS`: `REG-005` (`0/82716`), `REG-007` (`0/9748`), `REG-009` (`0/750`), `REG-010` (`0/1`), `REG-011` (`0/4`), `REG-012` (`0/1`), `REG-013A` (`0/28071`), `REG-013B` (`0/69`), `REG-REACH-1..7` (`7/7 ok: true`).
  - Открытые в бэклоге: `REG-002` (`1/4`), `REG-006` (`114/82716`, `0.14%`), `REG-014` (`2/2`, закрывается в Блоке 7).
- **Снижение аномалий (`Блок 6 → Блок 6.1` по 7 матчам):**
  - `MULTI_TASK_WRITE_CONFLICTING`: `25 → 10` (`mirage#120 = 2`, `mirage#77 = 0`, `mirage#19 = 2`, `mirage#42 = 4`, `ancient#120 = 2`, `ancient#77 = 0`, `ancient#42 = 0`).
  - `MULTI_TASK_WRITE_SEQUENTIAL`: `193 → 137`; `MULTI_TASK_WRITE_IN_TICK`: `218 → 147`.
  - `taskOscABA`: `13 → 8`; `gazeRapidFlips`: `143 → 114`; `routeStall64`: `164 → 154`.
  - `staleEpochTasks = 0`, `contactHoldFreeze192 = 0`, `LOOK_OWNER_CONFLICT = 0`, `MULTI_FACING_WRITE_CONFLICTING = 0`.

### 7.2. Диагностика `routeStall64` (`DIAG_ROUTESTALL64_BLOCK6_1.json`)

- **Итого эпизодов:** `192` (`avg = 103.2`, `p95 = 172` тиков; вечных застреваний `0`, `airStuck20 = 0`, `stuck64 = 0`, самый длинный эпизод `1617` тиков — штатное ожидание `ally_bodyblock_or_queue` в `ancient#77 r=1`).
- **Штатные ожидания сохранены (`134/192`, `69.8%`):** `ally_bodyblock_or_queue` (`64`), `nade_lineup_or_wait` (`33`), `combat_or_contact_wait` (`20`), `execute_staging_wait` (`16`), `smoke_or_fire_block` (`1`).
- **Вертикальные и геометрические (`58/192`, `30.2%`):** `vertical_level_stall` снизился с **`25` до `11`** (после фикса `ladderTick` в `engine/nav/levels.js` при `pm.contact && dz > STEP_UP_Z`), `climb_or_ladder_stall` (`10`), `nav_geometry_or_stuck` (`37`).

### 7.3. Профилирование Ancient и производительность Блока 6.1

- **Первопричина роста `hasVision` / `hasLOS` на Ancient в Блоке 6:** по трассировке на `ancient#120` `77.3%` вызовов `hasVision` приходились на `knowTeamLook` / `knowLook` (`engine/know/events.js`), из них `36.6%` на тик — точные координатные дубли.
- **Оптимизация:** добавлен локальный на время вызова (не в снимке) координатный кэш `vCache` / `seesCache` в `engine/know/events.js` (`knowLook`, `knowTeamLook`).
- **Проверка на 3 одинаковых снимках × 300 тиков (`PERF_ANCIENT_PROFILE_BLOCK6_1.json`):** `identicalOutput: true` во всех 3 окнах, `hasVision` сокращён на **`-16.61%`** (окно `t=1500`) и **`-8.36%`** (`t=3000`). 3 повторных прогона `ancient#120` × 3000 тиков: `avgMs = 3.066 / 3.108 / 3.044` (`p99Ms = 12.971 / 13.229 / 13.147`).
- **`PERF_BLOCK6_1.json` (18000 тиков, Node `normal`):**
  - **Mirage:** `avgMs = 4.289`, `p99Ms = 16.873`, `maxMs = 162.534`, `hasVision = 544114` (`-18.6%` vs Б6 `668399`), `hasLOS = 5050198`, `buildWaypointPath = 99114`, `errs = 0`.
  - **Ancient:** `avgMs = 4.263`, **`p99Ms = 18.719`** (`-39.6%` vs Б6 `30.983`), `maxMs = 121.985` (было `134.416`), **`hasVision = 414200`** (`-42.1%` vs Б6 `715678`), **`hasLOS = 3477359`** (`-23.0%` vs Б6 `4517268`), **`buildWaypointPath = 76987`** (`-10.7%` vs Б6 `86204`), `errs = 0`.
- **`PERF_BROWSER_BLOCK6_1.json`:** `mirage worker-2d`: `67.0 / 53.4 / 24.0 FPS` (`over33=1, errs=0`); `mirage worker-diag`: `67.2 / 59.5 / 59.5 FPS` (`over33=0, maxMs=16.8`); `ancient worker-2d`: `69.2 / 48.8 / 17.2 FPS` (`over33=3, errs=0`); `ancient worker-diag`: `69.3 / 59.5 / 59.5 FPS` (`over33=0, maxMs=16.8`).

### 7.4. Кандидаты на будущую архитектурную консолидацию (`AUD-009` и `AUD-010`)

По результатам независимого аудита (`rebuild/architecture-unification-audit/03_DECISION_CONFLICTS.md`) зафиксированы для последующей централизации в `engine/bot/task.js` (в Блоках 6.1 и 7 не переносятся):
- **Локальные защиты одного тика `AUD-009` (оставшиеся 6 мест в 5 файлах):**
  1. `engine/bot/assist.js:115` (`assistPeek`): не перебивать задачу с `b._task.t0 === tick`; подавляет конфликты `assist`/`peek` с задачей того же тика; защищено `tools/tests/v654_reg_suite.test.js` и `reg_runner`.
  2. `engine/bot/brain-ct-players.js:198` (`ctBrainPlayers`): не запускать `safeRotate` поверх `repos:mateDown`/`repos:lowhp` в том же тике (`t0 === tick`); устраняет пару `clearPost/setPost(repos:*) => setPost(rotate)`; защищено `tools/tests/v654_block3_1_arbiter.test.js` и `reg_runner`.
  3. `engine/bot/fight.js:592` (`lowHpBack`): не ставить `repos:lowhp` в тот же тик поверх `contact*` (`t0 === tick`); устраняет конфликт `contact:* => repos:lowhp`; защищено `tools/tests/v654_block3_1_arbiter.test.js` и `reg_runner`.
  4. `engine/match/items.js:371` (`weaponPickupTick`, подбор под ногами) и `engine/match/items.js:381` (`weaponPickupTick`, дальний подбор): не отвлекать бота в тот же тик после назначения задачи; устраняет пары `anchor/probeInfo/mid:back => pickup` (`CONFLICTING: 25→10`). На строке `330` (возврат `b._pickGo`) защита `t0 === tick` снята в Блоке 6.1, чтобы не нарушать инвариант теста `tools/tests/v654_block3_1_arbiter.test.js:176`.
  5. `engine/sense/sound.js:92` (`reloadPeek`): не запускать `reloadPeek` в тот же тик поверх `contact*`; устраняет конфликт `contact:* => repos:push/swing`; защищено `tools/tests/v654_block3_1_arbiter.test.js` и `reg_runner`.
  6. Связанные анти-осцилляционные фильтры Блока 6.1 (`engine/bot/contact.js` 32-тиковый гистерезис `K.swT`, `engine/nades/exec-sync.js` `offUntil`, `engine/bot/assist.js` запрет `ambush` после планта не-лёркерам) — снизили `taskOscABA` (`13→8`).
- **Обходы `clearPost -> setPost` (`AUD-010`, 6 мест в 5 файлах):** `engine/bot/brain-t-phases.js:539,648`, `engine/bot/brain-t-postplant.js:75`, `engine/nades/throw-checks.js:741`, `engine/bot/fight-state.js:276`, `engine/team/endgame.js:184` — остаются кандидатами на замену через единый `taskYieldAndSet` в `engine/bot/task.js`.
- **Проверка `AUD-019` (`engine/nades/decide.js:424-429`):** утверждение независимого аудита о «всегда ложном `keepLineupPost`» **опровергнуто (`REFUTED`)**, т.к. на строке `426` вызывается `nadeQueueNext(b)`, способный переназначить `b.nadeTask` с `.from`; все 3 ветки покрыты тестом `AUD-019` в `tools/tests/v654_block6_1_stabilize.test.js`.

---

## 8. Итоги Блока 7 (изоляция матчей, `AUD-005` / `REG-014`)

Источники: `rebuild/v654-audit/REG_STATUS_BLOCK7.json`, `rebuild/v654-audit/PERF_BLOCK7.json`, `rebuild/v654-audit/PERF_BROWSER_BLOCK7.json`, `tools/tests/v654_block7_isolation.test.js`, `rebuild/architecture-unification-audit/CONFLICT_REGISTRY.json`.

### 8.1. Установленная первопричина `REG-014` и внесённые исправления

- **Первопричина расхождения в `REG-014`:** динамическое свойство `MAP._steerMem` (`engine/core/tick-step.js:325`), прикреплённое к статическому объекту `MAP` (вне `__SNAP` и вне `mkSnapExt()` до Блока 7), индексировалось только по `{r: roundNum, until}` **без `matchNum`** и не сбрасывалось при `matchBegin()` / `resetRound()`. После прогона матча `77` при повторном `freshMatch(120)` в том же VM/Worker-контексте бот читал прошломатчевое направление объезда `smMap[bot.id].s` уже на первом живом тике движения (`t=961` на Ancient `CT3`, `t=962` на Mirage `CT0`), вызывая каскадное расхождение симуляции.
- **Родственные кэши вне `MK_LOAD` / с неполным ключом:**
  1. `MAP._pickClaims` (`engine/match/items.js:277,291`): индексировался только по `r: roundNum` без `matchNum` и не входил в `mkSnapExt()`.
  2. `MAP._climbPlanCache` (`engine/bot/move.js:453`): индексировался только по `r: roundNum` без `matchNum`, а его огрублённый ключ (`Math.round(start.x/8)...`) зависит от порядка посещения ячеек в раунде; отсутствие `MAP._climbPlanCache` в `mkSnapExt()` вызывало расхождение `mkSnapshot/mkRestore` на Mirage на тике `1614` (бот `T1`, сценарий `7.4`).
  3. Функциональные и модульные кэши вне `MK_LOAD`/`mkRestore`: `zoneState._c` (`engine/know/belief.js:208`), `threatIntentHypotheses._c` (`engine/know/belief.js:302`), `engSee._c` (`engine/bot/engagements.js:31`), `KPC` (`engine/know/knowledge.js:487`), `M3._fcCache` (`engine/nav/levels.js:613`).
- **Исправления Блока 7:**
  - `engine/core/tick-step.js` (`327, 339`): добавлен `m: matchNum` в проверку и запись `MAP._steerMem`.
  - `engine/match/items.js` (`278, 291`): добавлен `m: matchNum` в проверку и запись `MAP._pickClaims`.
  - `engine/bot/move.js` (`453-454`): добавлен `m: matchNum` в проверку и сброс `MAP._climbPlanCache`.
  - `engine/know/belief.js` (`381-385`): добавлена `playerMemReset()` (сброс `PLAYER_MEM`, `zoneState._c`, `threatIntentHypotheses._c`).
  - `engine/match/round.js` (`104-109, 244-246`): в `matchBegin()` добавлен сброс `MAP._steerMem`, `MAP._pickClaims`, `MAP._climbPlanCache`, `engSee._c`, `threatPathSpotsReset()`, `playerMemReset()`; в `resetRound()` добавлена очистка `MAP._steerMem`, `MAP._pickClaims`, `MAP._climbPlanCache`.
  - `src/snapshot.js` (`95-97, 122-127, 169-174`): `MAP._steerMem`, `MAP._pickClaims`, `MAP._climbPlanCache` включены в `mkSnapExt()` / `mkExtRestore()` (в `MK_LOAD` они `null`, поэтому `mkMatchClean()` удаляет их); в `mkRestore()` добавлен явный сброс `zoneState._c`, `threatIntentHypotheses._c`, `engSee._c`, `threatPathSpotsReset()`.
  - `engine/map/geometry3d.js` (`573`): добавлена очистка `M._fcCache.clear()` в `m3MatchRelease()`.

### 8.2. Полный попозиционный аудит состояний и кэшей `AUD-005`

| Состояние / кэш | Жизненный цикл и место | Прямой / косвенный сброс | Участие `MK_LOAD` / `mkMatchClean` | Участие `mkRestore` | Инвалидация ключей | Влияние на повторный `freshMatch` и исход |
|---|---|---|---|---|---|---|
| `MK_LOAD` / `mkMatchClean()` | `src/snapshot.js` + `src/marks_build.py` (841 имя в `__SNAP`) | `matchBegin()` вызывает `mkMatchClean()` до инициализации матча | Истина во всех 7 сборках (`typeof MK_LOAD === "object"`) | Полное восстановление `__SNAP` + `mkExtRestore` | — | Базовый механизм изоляции |
| `PLAYER_MEM` | `engine/know/belief.js:16` (история игроков в матче) | `matchBegin()` → `playerMemReset()`, а также лениво в `pmBook` | Входит в `__SNAP` и `MK_LOAD` | Перезаписывается из снимка (`mkRestore`) | `PLAYER_MEM.key !== matchNum` (`pmBook`) | До фикса: утечка при повторном `matchNum` без `MK_LOAD`; закрыто |
| `POST_VIEW` | `engine/bot/task.js:403` (раундовый кэш видимости постов) | Пересоздание на новом `k` в `task.js:425` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | `matchNum + ":" + roundNum` | Без утечки в Блоке 7 |
| `_zbnCache` | `engine/know/intel.js:176` (имена зон по координатам) | `zoneNameCacheReset()` (`intel.js:517`) + `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | По ключам зон карты | Сбрасывается при `MK_LOAD` |
| `ZIDX` | `engine/know/intel.js:195` (пространственная сетка зон) | `zoneIndexReset()` (`intel.js:516`) + `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | `zoneIdxOk()` проверяет ссылки `ZONEMAP.zones[i].points` | Не влияет на детерминизм при одинаковой геометрии |
| `ED_CACHE` | `engine/map/sites-spots.js:447` (`{CT, T}` дистанции прострелов) | Сброс при правке карты (`sites-spots.js:85`) + `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | По команде `CT`/`T` от неизменяемой геометрии | Геометрический кэш без утечки |
| `TEAMK` | `engine/know/events.js:529` (знание команды по тикам) | Обновляется каждый тик / раунд, сбрасывается `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | По команде и текущему состоянию | Закрыт через `MK_LOAD` |
| `teamKnow` | `engine/know/voice.js:40` (голосовая модель знания) | Обновляется в тике, сбрасывается `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | `matchNum + ":" + roundNum` (`voice.js:57`) | Закрыт через `MK_LOAD` и ключом `m:r` |
| `TO_LAST` | `engine/team/tactics.js:169` (последний таймаут) | Инициализация `null`, сброс `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | По `roundNum` таймаутов | Закрыт через `MK_LOAD` |
| `TO_FORCE` | `engine/team/tactics.js:169` (ручной таймаут из UI) | Сброс после обработки в `tactics.js` и `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | Булев флаг на текущий тик/конец раунда | Закрыт через `MK_LOAD` |
| `EXU` | `engine/nades/exec-sync.js:18` (таймлайн выхода) | Новый на план / фазу, сброс `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | По `planEpoch` / плану раунда | Закрыт через `MK_LOAD` |
| `PROB` | `engine/debug/problem-watch.js:4` (наблюдение аномалий) | `probReset()` при смене `PROB.match !== matchNum` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | `PROB.match !== matchNum` | Доступен из снапшота; не влияет на физику/RNG |
| `navTallDone` | `engine/nav/paths.js:317` (флаг пересчёта высоких рёбер) | `MK_LOAD` + `navCutTall()` в начале матча/раунда | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается из снимка | Булев флаг готовности рёбер | Согласован в `MK_LOAD` |
| `NAV_UNLINKED` | `engine/nav/levels.js:644` (список удалённых рёбер) | `MK_LOAD` + `mkGraphTo()` при восстановлении графа | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается через `mkGraphTo(Lp)` | Порядок вырезания рёбер графа | Восстановление графа бит-в-бит |
| `WPM` | `engine/nav/path-search.js:353` (кэш путей между зонами) | Лимит `>= 8000` или смена графа/`m`/`gv`, плюс `MK_LOAD` | Входит в `__SNAP` и `MK_LOAD` | Восстанавливается (`WPM.graph = zoneGraph`) | `WPM.graph`, `matchNum`, `gvNow` | Бит-в-бит сохранность в `mkRestore` |
| `PATHQ` / `PATHQ_N` | `engine/map/sites-spots.js:6` (короткоживущий кэш `pathPts`) | TTL `32` тика, переполнение `> 4500`, `mkExtRestore` | В `mkSnapExt()` / `MK_LOAD.__ext` (`pathq: {}`) | Восстанавливается в `mkExtRestore` | `tick - c.t <= PATHQ_TTL && c.t <= tick` | Бит-в-бит сохранность и сброс при `MK_LOAD` |
| `DLOG` (`observed`) | `engine/debug/trace.js:8` (история логов/решений) | `_dlog`/`_dlogA` в `mkSnapExt()`; `DLOG.dec` не влияет на RNG | `_dlog`/`_dlogA` в `MK_LOAD.__ext` (`{}`) | Восстанавливается в `mkExtRestore` | Кольцевые буферы по ботам | Детерминизм `DLOG.dec` ON vs OFF доказан (`Детерминизм 2`) |
| `OPP` / `SERIES` | `engine/team/tactics.js:115`, `engine/match/journal.js:21` | `MK_KEEP = ["OPP", "SERIES"]`; сброс при `keepProfile=false` (`round.js:112`) | Сохраняется только при `keepProfile=true`, иначе сбрасывается | Восстанавливается из `__SNAP` | Межматчевая память серии | Намеренно переносится лишь при `keepProfile=true` |
| `ROUTE_ETA` | `engine/know/reach.js:18` (времена прохода стат. графа) | Кэш статической геометрии (не зависит от раунда) | Вне `__SNAP` (безопасный геометрический кэш) | Не требует сброса на той же карте | `MAP.map + ":" + BZ.ids.length` | Нулевое влияние на детерминизм |
| `KPC` | `engine/know/knowledge.js:487` (`threatPathSpots` кэш) | `threatPathSpotsReset()` при `resetRound()`, `matchBegin()`, `mkRestore()` | Вне `__SNAP`; очищается через `matchBegin()` / `mkRestore()` | Очищается в `mkRestore()` | `C.tick === tick && C.m === matchNum` | Исключён перенос через границу матча/отката |
| `zoneState._c` | `engine/know/belief.js:208` | `playerMemReset()` в `matchBegin()`, сброс в `mkRestore()` | Вне `__SNAP`; очищается в `matchBegin()` | Очищается в `mkRestore()` | `sig === sigNow` | Опасность при совпадении `sig` между матчами устранена |
| `threatIntentHypotheses._c` | `engine/know/belief.js:302` | `playerMemReset()` в `matchBegin()`, сброс в `mkRestore()` | Вне `__SNAP`; очищается в `matchBegin()` | Очищается в `mkRestore()` | `hc.sig === sig` | Опасность при совпадении `sig` устранена |
| `engSee._c` | `engine/bot/engagements.js:31` | Сброс в `matchBegin()` (`round.js:105`) и `mkRestore()` | Вне `__SNAP`; очищается в `matchBegin()` | Очищается в `mkRestore()` | По тику/состоянию живых и дымов | Утечка невозможна |
| `M3._fcCache` | `engine/nav/levels.js:613` | `m3MatchRelease()` (`geometry3d.js:573`) | Вне `__SNAP`; очищается в `matchBegin()` | На той же карте статичен (`M._fcCache`) | По координатам `key` 3D-геометрии | Сбрасывается при смене матча, память освобождается |
| `MAP._steerMem` | `engine/core/tick-step.js:325` | `matchBegin()`, `resetRound()`, `mkExtRestore()` | В `mkSnapExt()` (`MK_LOAD`: `steerMem: null`) | Сохраняется/восстанавливается в `mkExtRestore` | `prevSm.r === roundNum && prevSm.m === matchNum && tick < until` | **Основная причина `REG-014` (`t=961/962`)**; полностью устранено |
| `MAP._pickClaims` | `engine/match/items.js:277,291` | `matchBegin()`, `resetRound()`, `mkExtRestore()` | В `mkSnapExt()` (`MK_LOAD`: `pickClaims: null`) | Сохраняется/восстанавливается в `mkExtRestore` | `cm.m === matchNum && cm.r === roundNum` | Устранена потенциальная утечка на том же `r` |
| `MAP._climbPlanCache` | `engine/bot/move.js:453` | `matchBegin()`, `resetRound()`, `mkExtRestore()` | В `mkSnapExt()` (`MK_LOAD`: `climbPlanCache: null`) | Сохраняется/восстанавливается в `mkExtRestore` | `_cp.m === matchNum && _cp.r === roundNum` | Закрыло расхождение `7.4` (`mkSnapshot/mkRestore` на Mirage `t=1614`) |

### 8.3. Верификация Блока 7 и сравнительная динамика (`Блок 3.1 → Блок 5 → Блок 6 → Блок 6.1 → Блок 7`)

- **Специализированные и регрессионные тесты (`36/36 PASS`, `0` сбоев, `0` пропусков):**
  - `tools/tests/v654_block7_isolation.test.js`: **6/6 PASS** (`691.53 с`) — `7.1 diffSeed (77→120)`, `7.2 sameSeed (120→120)`, `7.3 swapSides (HALF_ROUNDS→120)`, `7.4 mkSnapshot/mkRestore`, `7.5 Node vs Browser Worker (77→120)`, `7.6 Node vs Browser Main Thread ?worker=0 (77→120)` на Mirage и Ancient.
  - Существующие 7 наборов + детерминизм (`v654_reg_suite`, `v654_block4_unit`, `v654_block3_1_arbiter`, `v654_block5_descent`, `v654_block6_reach`, `v654_block6_1_stabilize`, `v654_determinism`): **30/30 PASS** (`390.10 с`).
  - `node tools/dev/perf_audit.js` + `node tools/page/perf_browser_audit.js`: `browserReg014.mirage.same = true` (`diffCount: 0`), `browserReg014.ancient.same = true` (`diffCount: 0`), `errs = 0` во всех 8 режимах.

| Метрика (`REG_STATUS` / аномалии) | Блок 3.1 | Блок 5 | Блок 6 | Блок 6.1 | Блок 7 |
|---|---:|---:|---:|---:|---:|
| `REG-001` (взгляд) | `0/1889` (`PASS`) | `0/1617` (`PASS`) | `11/1542` (`KNOWN_FAIL`) | `0/952` (`PASS`) | **`0/952` (`PASS`)** |
| `REG-002` | `1/2` (`KNOWN_FAIL`) | `1/4` (`KNOWN_FAIL`) | `1/3` (`KNOWN_FAIL`) | `1/4` (`KNOWN_FAIL`) | `1/4` (`KNOWN_FAIL`) |
| `REG-003` (гранаты) | `1/6` (`KNOWN_FAIL`) | `1/6` (`KNOWN_FAIL`) | `2/6` (`KNOWN_FAIL`) | `0/2` (`PASS`) | **`0/2` (`PASS`)** |
| `REG-004` (срыв экзека) | `0/10` (`PASS`) | `0/10` (`PASS`) | `1/11` (`KNOWN_FAIL`) | `0/7` (`PASS`) | **`0/7` (`PASS`)** |
| `REG-005` | `0/115390` (`PASS`) | `0/125533` (`PASS`) | `0/109572` (`PASS`) | `0/82716` (`PASS`) | **`0/82716` (`PASS`)** |
| `REG-006` | `173/115390` | `176/125533` | `143/109572` | `114/82716` (`0.14%`) | `114/82716` (`0.14%`) |
| `REG-007`..`REG-012` | `0` сбоев (`PASS`) | `0` сбоев (`PASS`) | `0` сбоев (`PASS`) | `0` сбоев (`PASS`) | **`0` сбоев (`PASS`)** |
| `REG-013A` (`LAST_CLEAR`) | `1/37910` | `2/41342` | `0/37097` (`PASS`) | `0/28071` (`PASS`) | **`0/28071` (`PASS`)** |
| `REG-013B` (`navReachedDescent`) | `0/0` (`NOT_COVERED`) | `0/95` (`PASS`) | `0/83` (`PASS`) | `0/69` (`PASS`) | **`0/69` (`PASS`)** |
| `REG-014` (`freshMatch`) | `2/2` (`KNOWN_FAIL`) | `2/2` (`KNOWN_FAIL`) | `2/2` (`KNOWN_FAIL`) | `2/2` (`KNOWN_FAIL`) | **`0/2` (`PASS`)** |
| `REG-REACH-1..7` | — | — | `7/7 ok` | `7/7 ok` | **`7/7 ok`** |
| `MULTI_TASK_WRITE_CONFLICTING` | `34` | `26` | `25` | `10` | **`10`** |
| `taskOscABA` / `gazeRapidFlips` / `routeStall64` | `10 / 173 / 255` | `7 / 176 / 234` | `13 / 143 / 164` | `8 / 114 / 154` | **`8 / 114 / 154`** |

| Производительность (`normal`, 18000 тиков Node) | Блок 3.1 | Блок 5 | Блок 6 | Блок 6.1 | Блок 7 |
|---|---:|---:|---:|---:|---:|
| Mirage `avgMs / p99Ms / maxMs` | `3.665 / 17.87 / 271.637` | `4.486 / 22.058 / 143.268` | `3.793 / 16.141 / 120.045` | `4.289 / 16.873 / 162.534` | `4.116 / 16.192 / 155.026` |
| Ancient `avgMs / p99Ms / maxMs` | `3.425 / 16.131 / 160.587` | `4.023 / 21.865 / 115.593` | `4.154 / 30.983 / 134.416` | `4.263 / 18.719 / 121.985` | `4.312 / 19.145 / 121.936` |
| Mirage `hasVision / hasLOS` | `718696 / 4777210` | `634553 / 4800352` | `668399 / 5205526` | `544114 / 5050198` | `544114 / 5050198` |
| Ancient `hasVision / hasLOS` | `401160 / 3543235` | `568045 / 3801399` | `715678 / 4517268` | `414200 / 3477359` | `414200 / 3477359` |

| Браузер (`PERF_BROWSER`) `avg / 1% / 0.1% FPS` | Блок 3.1 | Блок 5 | Блок 6 | Блок 6.1 | Блок 7 |
|---|---|---|---|---|---|
| Mirage `worker-2d` (`errs=0`) | `68.0 / 53.6 / 24.0` | `67.0 / 27.8 / 15.0` | `67.3 / 53.4 / 24.0` | `67.0 / 53.4 / 24.0` | `67.0 / 53.4 / 24.0` |
| Mirage `worker-diag` (`errs=0`) | `68.3 / 59.5 / 59.5` | `67.9 / 59.5 / 59.5` | `67.8 / 59.5 / 59.5` | `67.2 / 59.5 / 59.5` | `67.1 / 59.5 / 59.5` |
| Ancient `worker-2d` (`errs=0`) | `70.2 / 49.1 / 15.0` | `69.9 / 48.8 / 15.0` | `71.4 / 50.6 / 17.1` | `69.2 / 48.8 / 17.2` | `68.9 / 50.3 / 17.2` |
| Ancient `worker-diag` (`errs=0`) | `70.3 / 59.5 / 59.5` | `69.7 / 42.4 / 10.9` | `72.0 / 59.5 / 59.5` | `69.3 / 59.5 / 59.5` | `69.1 / 59.5 / 59.5` |

### 8.4. Классификация находок независимого аудита (`AUD-001..023`)

- **Решено (в Блоке 7):**
  - `AUD-005` (`P0`, изоляция матчей / `REG-014`): первопричина устранена (`MAP._steerMem`, `MAP._pickClaims`, `MAP._climbPlanCache`, сбросы кэшей в `matchBegin`/`resetRound`/`mkRestore`/`m3MatchRelease`); `REG-014` переведён в `PASS` (`0/2` в Node и `diffCount=0` в Worker/Browser).
- **Опровергнуто при проверке кода и тестами (`REFUTED`):**
  - `AUD-019` (частный тезис аудита о «всегда ложном `keepLineupPost`» в `engine/nades/decide.js:424-429`): опровергнут в Блоке 6.1 (вызов `nadeQueueNext(b)` может переназначить `b.nadeTask.from`); сама архитектурная часть `AUD-019` о крупных файлах (`20` файлов > 600 строк) остаётся в общем бэклоге качества кода.
  - Часть утверждения `AUD-005` об отсутствии `MK_LOAD`/`mkMatchClean` в Node и отсутствии 14 перечисленных структур в `MK_LOAD`: опровергнута — все 7 артефактов имеют `MK_LOAD` и `mkMatchClean()`, а `PLAYER_MEM`, `POST_VIEW`, `_zbnCache`, `ZIDX`, `ED_CACHE`, `TEAMK`, `teamKnow`, `TO_LAST`, `TO_FORCE`, `EXU`, `PROB`, `navTallDone`, `NAV_UNLINKED`, `WPM`, `PATHQ`, `DLOG.observed` включены в `__SNAP`/`mkSnapExt`.
- **Подтверждено и оставлено в бэклоге без правок (следующие этапы M1–M6, вне объёма Блоков 6.1–7):**
  - `P0` (`AUD-001`, `AUD-002`, `AUD-003`, `AUD-004`): каналы знаний об убийствах/позициях (`intelDeath`/`knowKill`/`oppMemRate`) — требуют отдельного перепроектирования информационной модели (не вносились в Блоках 6.1–7).
  - `P1` (`AUD-006`, `AUD-007`, `AUD-008`, `AUD-009`, `AUD-010`, `AUD-011`, `AUD-012`, `AUD-013`, `AUD-014`): несовпадение поля смока `.tick`/`.born`, потери `z` в 2D-интеле и `navAt`, включение врагов в `beliefWorldSig`, локальные защиты `t0 === tick` (`AUD-009`) и обходы `clearPost -> setPost` (`AUD-010`), дублирующие оценки и каналы связи.
  - `P2` / `P3` (`AUD-015`, `AUD-016` — отмечен в реестре как `OBSOLETE`, `AUD-017`, `AUD-018` — отмечен как `INTENTIONAL`, `AUD-019` — размер 20 файлов, `AUD-020`, `AUD-021` — требует замеров профилировщика на следующем этапе, `AUD-022` — `SAFE`, `AUD-023` — подтверждённая централизация `faceWrite()`).

---

## 9. Блок 7.1 — базовый аудит Матча №100 (`bfd1434`), ревизия M0 и план Блоков 7.1–7.8

Источники: `rebuild/v654-audit/match100/MATCH100_EPISODE_REGISTRY.json`, `MATCH100_BASELINE_TRACE.json`, `MATCH100_EVENTS_LOG.json`, `MATCH100_ROOT_CAUSES.md`, `MATCH100_MOVEMENT_AUDIT.md`, `MATCH100_DECISION_CONFLICTS.md`, `MATCH100_KNOWLEDGE_AUDIT.md`, `MATCH100_LOOK_AUDIT.md`, `MATCH100_PLAN_AND_HUD_AUDIT.md`, `MATCH100_IMPLEMENTATION_PLAN.md`, `shots/visual_meta.json`.

### 9.1. Фактические метрики контрольного воспроизведения (`Mirage`, `matchNum=100`, `30500` тиков)
- `parityOk = true` (`bce93a8b3fbd8ce5`), `errs = 0`, `pageErrors = 0`, завершено 5 раундов (`CT 2 : T 3`).
- `voices = 437`, `kills = 36` (вкл. `1` тимкилл `T2 -> T3` сквозь смок на `t=22395`), `exuEvents = 85`, `throws = 324`, `dets = 37`, `heDamages = []`, `c4Drops = 13`.
- `stairsJumpsCount = 329` (выборка 80: `79` прыжков, `1` подъем), `dlogTotalViols = 79` (`9` с `conflicting=true`).

### 9.2. Новые подтверждённые первопричины в дополнение к `AUD-001..023`
1. **Межраундовая утечка в `resetRound()` (`engine/match/round.js:244-322`, расширение `AUD-005`):**
   - `resetRound()` не сбрасывает глобальный `EXU` — во freeze-тайме R3 (`t=13800`), R4 (`t=19809`) и R6 (`t=29486`) в `EXU.items` сохраняются гранаты/таймлайны прошлого раунда.
   - `resetRound()` не обнуляет `b._ld`, `b._ldArb`, `b._ldPlan`, `b._ldZones`, из-за чего в R4 freeze (`t=20216`) остаются артефакты R3 (`enemy->NaN`, старые списки зон).
2. **Ложный жёлтый луч и взгляд в стену (`t=15354`, `t=28184`):**
   - При `weakPlan` (`sc < LOOK.claimMin`) `smoothLookFilter()` (`engine/bot/look.js:650-658`) возвращает `S.pt = null`, `lookTick()` (`engine/bot/turn.ts:175-179`) оставляет `LD.finalReason = "look"`, а `lookDbgDraw()` (`view/debug/look-debug.js:238-242`) рисует активный жёлтый луч при `!L.final`.
   - `view/view3d-frame.js:107` в `workerPose` использует сырой `b.facing` вместо сглаженного `b._visFacing`.
3. **Утечка ников соперников и потеря зоны смерти (`52+` инстансов):**
   - 6 шаблонов (`engine/know/intel.js:72, 110, 297, 441`, `engine/team/endgame.js:218`, `engine/bot/assist.js:89`, `engine/nades/self.js:36`); при `!saw` в `"меня сняли — не видел кто"` теряется зона смерти жертвы.
4. **Преждевременный `exuFail` при замене альтернативного лайнапа (`t=10179`):**
   - `engine/nades/throw-checks.js:738-739` вызывает `nadeTaskEnd()` до `assignNade()`, провоцируя ложный статус `failed` («Срыв») в `exec-sync.js:476` и `conflicting=true` на `t=10178`.
5. **Конфликты задач и спам CT-ротаций:**
   - `9` `conflicting=true` записей (`clearPost -> setPost`, `fetch lv=8 == lineup:exec lv=8`, `pickup lv=3` в `ending`), а также массовый перерасчёт `rotateSpotsA` (`261` вариант каждые `5–8` тиков у CT в `t=27468..27481`).

### 9.3. Утверждённая программа Блоков 7.2–7.8 (порядок №2)
Последовательность выполнения утверждена владельцем (**вариант №2: `7.2 → 7.6 → 7.3 → 7.4 → 7.5 → 7.7 → 7.8`**), с сохранением воспроизводимой базы `bfd1434` (`7310c60`), обязательным повторным снятием базовых показателей после `7.6`, единой таблицей статусов `MATCH100_STATUS_TABLE.md` и проверкой инвариантов на Mirage и Ancient:
- **7.2:** Арбитр задач (`taskYieldAndSet` + централизация `t0 === tick`), устранение `conflicting=true`, `AUD-006/009/010/015`, кэширование `rotateSpotsA`.
- **7.6:** Цепочка карта/навмеш/Z-уровни/физика (`AUD-014`), различение ступеней, лестниц (`ladderTick` в `ending`), ящиков (`floorCover`) и паразитных прыжков (`329`), повторное снятие базы после физики.
- **7.3:** Удаление 6 шаблонов ников врагов, зона смерти в `"не видел кто"`, совместное закрытие FoW (`AUD-001..004, 008, 011..013`).
- **7.4:** Фикс `weakPlan` / `look-debug` / `b._visFacing` в 3D Worker + сброс `_ld*` в `resetRound()` (`20216`).
- **7.5:** Сброс `EXU` в `resetRound()`, бесшовная замена лайнапа (`10179`), разведение `plantspot` vs `lineup:exec` (`28184`), контроль HUD «Раскидка».
- **7.7:** Профилирование `AUD-021` и оптимизация `1% Low FPS`.
- **7.8:** Архитектурная декомпозиция (`AUD-016/017/019/020`), новые детекторы раздела 16 и повторная визуальная приёмка нескольких матчей.

---

## 10. Итоги Блока 7.2 (единый арбитр задач, CT-ротации и гейты)

- **Внесённые исправления:**
  - `engine/bot/task.js`: добавлен `taskYieldAndSet()` (`AUD-010`, безопасная уступка/откат без двойной записи `clearPost -> setPost`) и защита `if (!pt)` в `setPostDo`/`setPost`; усилен `taskKeepUntil` для `repos:rlcover` при активной перезарядке; централизована защита `T.t0 === tick` и приоритет `lineup:exec` над `fetch` при свободном тиммейте в `taskCanSet()`, а также запрет `kind === "pickup"` в `detourOk()` при `b._task.t0 === tick` (`AUD-009`). Зарегистрировано в `rebuild/cards.json`, `rebuild/field_writers.json`, `rebuild/owners.json`.
  - Удалены 6 разрозненных локальных проверок `b._task && b._task.t0 === tick` (`engine/bot/assist.js:115`, `engine/bot/brain-ct-players.js:198`, `engine/bot/fight.js:592`, `engine/match/items.js:371,381`, `engine/sense/sound.js:92`), в `items.js` добавлен запрет подбора в `ending` на лестнице/в воздухе.
  - Заменены обходы `clearPost -> setPost` на `taskYieldAndSet` (`engine/bot/brain-t-phases.js`, `engine/bot/brain-t-postplant.js:77`, `engine/nades/throw-checks.js:585,741`, `engine/bot/fight-state.js:277`), блок `coverplant` вынесен перед `rushFollow` и защищён `utilWait` в `brain-t-phases.js`.
  - `engine/bot/brain-ct-players.js`: кэширование `rotateSpots` (вызов `pickSpots` только при `!chosenR` с 16-тиковым TTL) и исправление `AUD-015` (`.primary === "lost"` вместо `.state`); `engine/team/igl.js:351,419`: исправление `AUD-006` (`sm.born`/`s.born` вместо `s.tick`).
- **Верификация (`17/17` автотестов + `8/8 L0` + манифест 7 артефактов `ok`):**
  - `tools/tests/v654_block7_2_arbiter.test.js` (`3/3 PASS`): `REG-016F` подтвердил снижение `MULTI_TASK_WRITE_IN_TICK (conflicting === true)` с **`9` до `0`** на `Mirage#100` (`30500` тиков) и **`0`** на `Ancient#120` (`6000` тиков).
  - Регрессии `v654_block3_1_arbiter.test.js` (`5/5`), `v654_block6_1_stabilize.test.js` (`6/6`), `v654_reg_suite.test.js` (`3/3`) — **100% PASS**.
  - Сборка всех 7 артефактов (`tools/node/core_build.py`, `src/build.py`, `src/mkpub.py`), `python tools/dev/build_manifest.py --check --save-audit` — **`status: "ok"`**, `node tools/sim.js check` и `node tools/sim.js l0` (`8/8`) — **PASS**.

---

## 11. Итоги Блока 7.6 (физика ступеней, лестницы, ящики, Z-навмеш AUD-014 и пост-7.6 база)

- **Внесённые исправления:**
  - `engine/nav/navmesh.ts` + `src/types/core.d.ts`: устранён `AUD-014` — `navAt(x,y,z)` сравнивает `navFloorZ(zn, x, y)` без порога игнорирования `NAV_JUMP_UP (68u)`; `computePortal` возвращает перепад `dz` и предпочитает сегменты с меньшим `|dz|` при разнице `> 18u`; объявление `navFloorZ` расширено структурно без `as`-кастов (`tsc 6.0.2`: `0` ошибок).
  - `engine/nav/paths.js` и `engine/nav/path-search.js`: обычные `.nav` и `navAutoLinks` рёбра сохраняют высоту пола портала `navFloorZ(zb, mid.x, mid.y)` вместо центра полигона `zb.z` (не меняя `drop`/`gap` `edge.z`, чтобы сохранить `REG-013B`); `funnel()` и `navWaypointPortal()` используют `navFloorZ` на не-drop/не-gap рёбрах.
  - `engine/nades/flight.js` и `engine/bot/move.js`: `playerMotionTick` больше не выставляет `horizontalContact = true` перед успешным шагом вверх до `18u` (`stepped && !hStep`); добавлен чистый симулятор шага `canWalkStepUp(bot, tx, ty, tz)`, и `recoverPhysicalRoute` (`physical-step-up`) запускается только при `!canWalkStepUp(...)`.
  - `engine/nav/levels.js`: запрещено начинать новые `_climb` в `roundState === "ending"` (кроме `pickup`, уже активные `_climb` завершаются чисто); `needStepJump` требует фактического `dzActual > STEP_UP_Z && dzActual <= JUMP_UP && !canWalkStepUp(...)`; `floorCover()` проверяет наличие и текущего (`|F-z| <= FLOOR_TIER_Z`), и нижнего (`F < z - FLOOR_HEAD`) ярусов в одном 3D-столбце (сохраняя Balcony over Shadow и убирая ложный `over` на одиночных ящиках); при безпрыжковом `_climb` обнуляется `c.under`.
  - `engine/core/tick-step.js` и `engine/core/tick-jump.js`: `postRun` пропускает ботов с активным `b._climb` и предпочитает цели того же яруса; просроченный `b._jump` на земле сбрасывается после `TICK_HZ` тиков.
  - `engine/bot/task.js` и `engine/nades/throw-checks.js`: устранены 3 сдвинутых пост-физикой эпизода `REG-016F` (`t=2868` — `bypassDetourPhase` ограничен `D.kind === "pickup"`; `t=15749` — перезапись в тот же тик на `lv===10` разрешена только при `T.lv < 9`; `t=30130` — ленивая постановка `lineup` поста в `throw-checks.js` до немедленного броска).
- **Сравнение до (`bfd1434`, `MATCH100_BASELINE_TRACE.json`) и после (`MATCH100_POST76_BASELINE.json`):**

| Показатель | Mirage#100 до (`bfd1434`) | Mirage#100 после (`7.6`) | Ancient#120 (`6000` т., после `7.6`) |
|---|---:|---:|---:|
| Детерминизм (`DLOG` ON vs OFF) | `bce93a8b3fbd8ce5` | **`42f77d1ad7d67b11` (`parityOk: true`)** | проверено в тестах `PASS` |
| `stairsJumpsCount` (`REG-016H`) | `329` | **`12`** | **`1`** |
| `flatClimbsNonGap` (без `gap`) | — | **`0`** | **`0`** |
| `realClimbs` / `gapClimbs` | — | `85` / `6` | `7` / `0` |
| `endingNewClimbs` | — | **`0`** | **`0`** |
| `airStuck20` / `maxAirStuck` | — | **`0` / `1`** | **`0` / `0`** |
| `dlogConflicting` (`REG-016F`) | `9` | **`0`** (`51` допустимых) | **`0`** (`8` допустимых) |
| Счёт к концу прогона | `CT 2 : T 3` (`30.5k` т.) | `CT 1 : T 2` (`30.5k` т.) | `CT 0 : T 0` (`6k` т., `1` раунд завершается после планта) |

- **Верификация и синхронизация дорожной карты:**
  - `tools/tests/v654_block7_6_physics_nav.test.js` + `7_2` + `3_1` + `5`: **`17/17 PASS`**.
  - Сборка всех 7 артефактов (`tools/node/core_build.py`, `src/build.py`, `src/mkpub.py`, вкл. пересчёт `data/maps/mirage/nadeguess.json` и `data/maps/ancient/nadeguess.json`), `python tools/dev/build_manifest.py --check --save-audit` (`status: "ok"`), `node tools/sim.js check` и `node tools/sim.js l0` (**`8/8 PASS`**).
  - Проведена полная сквозная сверка `AUD-001..023 ↔ M0–M6 ↔ Блоки 7.2–7.8 (+ Этапы 8.0–8.2) ↔ АРХ-01..13` в `rebuild/v654-audit/match100/MATCH100_IMPLEMENTATION_PLAN.md` и закреплены правила интеграции новых механик в `AGENTS.md`.

---

## 12. Итоги Блока 7.3 (FoW-изоляция `AUD-001..004/008/016`, 3D-знания `AUD-007`, `KnowledgeQuery` `AUD-011..013`, нейтральный войс `REG-016A/B` и аудит угроз зон)

- **Внесённые исправления:**
  - `engine/know/intel.js`, `engine/team/endgame.js`, `engine/bot/assist.js`, `engine/nades/self.js`, `engine/core/tick-jump.js`: удалены все 7 шаблонов раскрытия ID/ников соперников в войсе (`REG-016A = 0`), в `"меня сняли ... — не видел кто"` сохраняется собственная зона жертвы (`REG-016B = 0`); в `intelDeath` добавлен append-only журнал `killEvents` (`recordKillEvent`/`roundKillEvents`), `kSawVic`/`kTeamSawVic` и `prevVicLkp` вычисляются строго до очистки `beliefLast` и отправки сигналов (`AUD-001/002/003`), в `intelPush` сохраняется `sig.z` и пишется `teamIntel.CT.siteObs`.
  - `engine/know/events.js`: в `knowKill()` утечка `killerTeam === tm` заменена на реальную видимость `killerSaw` (`_visible` / `seenRecently`, `AUD-002`); `knowClearZone()`, `knowApply()`, `knowCompat()`, `knowCorpseOnly()`, `setupRegionAt()` переведены на 3D `zoneIdAt3`/`z`; в `knowSetupRead()` разделены наблюдённые `deadReg` и мягкий prior `softPrior` (`knownRole`, `AUD-012`), добавлена сигнатура `sig`.
  - `engine/know/belief.js`: исправлен `beliefWorldSig()` — убрано чтение скрытых координат и `blindUntil` врагов (`AUD-008`); убрано дублирование `beliefLast` в `beliefObserve()` и повторная обработка звуков без `z` в `beliefTick()` (`AUD-013`); добавлены `KNOW_POLICY` и единый read-only фасад `KnowledgeQuery` (`AUD-011`); `zoneState()` переведён на `zoneIdAt3`.
  - `engine/know/reach.js` и `engine/know/voice.js`: проброс `z` через `reachOpen()`, `beliefMassNear()`, `teamClaimPosition()` (`zoneIdAt3`) и `teamHeardToIntel()` с единым правилом этажа `navSameFloorZ` (`engine/know/intel.js`, `engine/know/reach.js`, без правила `Р-3б`).
  - `engine/team/ct-setup.js`, `engine/team/lurker.js`, `engine/bot/brain-t.js`, `engine/team/tactics.js`, `engine/match/round.js`: удалена петля самоподтверждения `teamTac.CT.hyps` в `rememberRound()` (`AUD-004`), удалены мёртвые `tSiteHist` и `RMEM.rush` (`AUD-016`), `siteAssess` проверяет `zStSite.flags.enemy` до `"empty"` (`AUD-011`), `brain-t.js` переведён на `KnowledgeQuery.site` и обновление `setupRead` по изменению `top[0]`/`|dE| >= 0.25`.
  - `rebuild/field_ownership_collisions.json`, `rebuild/state_classes.json` (`g:tSiteHist` удалён, `g:KNOW_POLICY` и `g:KnowledgeQuery` размечены со `snap: "нет..."` без шума в `mkSnapshot()`).
- **Аудит угроз зон и уточнения будущих блоков:**
  - Выполнен и сохранён аудит `rebuild/v654-audit/match100/ZONE_THREAT_AND_MAP_CONTROL_AUDIT.md` (разбор `t=2005`, `14 322` замеров на Mirage и Ancient): в **Блок 7.4** включены 9 уточнений владельца (разделение достижимости/присутствия/прогноза/контроля, сохранение раннего контроля при исправлении `nbrThreat`, универсальность без хардкода именованных зон, отказ от мультисчёта одной гипотезы + 3D `bzWalk`, аудит коэффициентов `ctHabit`/`closeK`/`watchedNbr`, общий `LOOK.claim`, оценка по последующему появлению врага/фактическому взгляду/пропущенным контактам, до/после прогон Mirage + Ancient).
  - В **Блок 7.5** включено дополнение «Комплексная проверка командных раскидок» (полный аудит жизненного цикла по эпизодам `6961..28184`, проверка нулевых счётчиков в `MATCH100_POST76_BASELINE.json`, статистика комбинаций и визуальные доказательства).
  - В **Этапы 8.0–8.2** закреплены 5 архитектурных модулей **A–E** (`MATCH100_IMPLEMENTATION_PLAN.md` и `roadmap.html`).
- **Верификация (`37/37` автотестов + `8/8 L0` + манифест 7 артефактов `ok`):**
  - `tools/tests/v654_block7_3_fow_know.test.js` (`6/6 PASS`): `REG-016A/B` (`0` ников врагов и `0` потерь зоны смерти на Mirage 8k и Ancient 6k), `AUD-001/002/003`, `AUD-004 + AUD-016`, `AUD-008 + треб. №9` (инвариантность `beliefWorldSig`, `zoneState`, `threatIntentHypotheses`, `beliefZoneKnown`, `KnowledgeQuery.site`, `lookCands`, `lookArbiter` на Mirage и Ancient), `AUD-007` (2-этажная изоляция), `AUD-011/012/013`.
  - Смежные наборы на актуальном ядре: `v653_phase1a_fow_sound_belief` (`6/6`), `v654_phaseD_fow_perf_gateway` (`3/3`), `v654_block6_reach` (`3/3`), а также `v654_block7_2_arbiter` (`3/3`), `v654_block7_6_physics_nav` (`4/4`), `v654_match121_fixes` (`5/5`), `v654_block6_1_stabilize` (`7/7`).
  - Пересборка всех 7 артефактов + `python tools/dev/build_manifest.py --check --save-audit` (`status: "ok"`, `errors: []`), `node tools/sim.js check` (`EXIT 0`) и `node tools/sim.js l0` (**`8/8 PASS`**, `doc_links.js`: `0` битых ссылок).

---

## 13. Итоги Блока 7.4 (Подсистема взгляда, угроза зон, 3D-позировка, отладка, `AUD-023`, `AUD-005` ч.1 и 9 уточнений аудита угроз)

- **Внесённые исправления:**
  - `engine/bot/look-threat.js`: добавлены `closeDirectK: 1.45` и `emergeLeadSec: 2.5`; в `bzWalk()` учтён 3D-перепад высот (`dz > 40 ? dz * 0.5 : 0`); добавлены `_nbrTeamCtx(team)` и `nbrThreatInfo(team, j, zb, skipVis)` с выбором лучшего пути на уникальный источник `k` (устранение двойного счёта одной гипотезы через несколько порталов), линейным окном `etaK` (`emergeLeadSec = 2.5 с`) и разделением `total`/`direct`/`reachNow`/`etaSec`; `nbrThreat()` выровнен по `dEff = k === nn ? 0 : (dn + 0.20 * W[nn][j])` без `Math.pow`. Захардкоженные имена зон отсутствуют (проверено автотестом).
  - `engine/bot/look.js`: в `calcZoneTh()` разделены `reachNow`/`etaSec`, `bel`, `nbr`/`directNbr` и проактивный блок `pro` (`hab`/`unc`/`tim`); `closeK` (`2.0`) гейтируется по `bel >= 0.05 || fresh`, а `closeDirectK` (`1.45`) — по `directNbr >= 0.15 && reachNow`; `KNOWN_W` откалиброван до `0.28`; в `lookPlan()` введены `_candZoneId`, `_applyClaim` (приоритет свободных угроз с `hasAlt >= LOOK.claimMin * 0.5`, мягкое снижение `0.55` при совместном контроле без потери цели), фиксация `preClaimed` только для `enemy`/`fight`/`sound` (`>= LOOK_LEVEL.sound`) и 1-проходный `swap` для снятия асимметричных дублей при свободных угрозах `>= LOOK.claimMin`; в `smoothLookFilter()` при `weakPlan` у стены добавлен безопасный разворот через `openDirNear`; в `lookRoundReset()` очищаются `b._ldPlan = null; b._ldZones = null`.
  - `engine/bot/look-arbiter.js`, `engine/bot/turn.ts`, `rebuild/field_writers.json`: дедупликация вторичных `kind === "team"` кандидатов в `lookKnowCands`; очистка `b._ldArb = null` и `b._ld = undefined` в `resetRound()` (`REG-016C` / `AUD-005` ч.1); принудительный сброс `finalReason = null` / `finalLvl = 0` в `lookTick()` при `!throwHold && !look` (`REG-016D`).
  - `view/debug/look-debug.js` и `view/view3d-frame.js`: `planActive` теперь требует `L && L.final`; в `lookDbgPanel()` обновлены колонки таблицы угроз (`дост.`, `враг тут`, `выход`, `проакт.`); в `d3BotPos()` унифицирован `facing` через `(b._visFacing != null) ? b._visFacing : (b.facing || 0)` (`REG-016G`).
  - Точечное закрытие 2 регрессий, выявленных сдвигом траектории боя на Mirage#100: в `engine/bot/task.js` (`detourOk`) запрет смены только что назначенной в этом же тике задачи (`b._task.t0 === tick`) расширен на все неэкстренные detour-виды (`kind !== "hurt"`, `REG-016F`); в `engine/core/tick-jump.js` (`jumpCheckTick`) добавлен сброс `b._jump` при завершении `_jc`-прыжка и при устойчивом `onGround` (`REG-016H`).
- **Честное 5-seed сравнение DO (`43d3551`) vs ПОСЛЕ (финал Блока 7.4, Mirage seeds `[100, 77, 120]` + Ancient seeds `[120, 77]`, 4500 тиков, неинвазивный `bzOf(..., true, ...)`):**
  - Артефакты: `tools/dev/diag_block7_4_look.js`, `rebuild/v654-audit/match100/BLOCK7_4_LOOK_BEFORE.json`, `rebuild/v654-audit/match100/BLOCK7_4_LOOK_AFTER.json`.

| Метрика (5 seeds, 4500t) | Mirage BEFORE | Mirage AFTER | Ancient BEFORE | Ancient AFTER |
|---|---:|---:|---:|---:|
| Ложный spillover (`bel < 0.01`, `th >= 0.25`) | `5432` (avg `0.697`) | `2232` (-58.9%, avg `0.544`) | `3387` (avg `0.601`) | `3597` (avg `0.490`) |
| Враг реально появился за 3с на spillover | `4.88%` (`265`) | `11.92%` (`266`) | `16.95%` (`574`) | `14.26%` (`513`) |
| Точность `planEmergedAllPct` (`known` / `proactive`) | `13.00%` (`35.23%` / `2.86%`) | `22.46%` (`49.92%` / `4.10%`) | `15.20%` (`35.22%` / `9.78%`) | `9.50%` (`10.50%` / `9.20%`) |
| Совпадение взгляда с целью `<= 25°` (`aligned25Pct`) | `89.98%` | `93.05%` (+3.07 p.p.) | `93.16%` | `92.74%` (-0.42 p.p.) |
| Тики взгляда вплотную в стену (`wallClosePct`) | `12.86%` | `9.58%` (-3.28 p.p.) | `7.60%` | `6.58%` (-1.02 p.p.) |
| Контакты под контролем `<= 35°` (`warned35Pct`) | `88.35%` (`91/103`) | `91.58%` (`174/190`) | `91.67%` (`44/48`) | `95.83%` (`23/24`) |
| Пропущенные сбоку/сзади `> 60°` (`missed60Pct`) | `0.97%` (`1/103`) | `0.53%` (`1/190`) | `0.00%` (`0/48`) | `4.17%` (`1/24`) |
| Командное дублирование `<= 600px` (`dupPairs600`) | `1180` | `732` (-38.0%) | `764` | `820` |
| Избыточные дубли при свободной угрозе (`uncoveredAtDup`) | `654` (`55.42%`) | `402` (`54.92%`, -38.5% абс.) | `170` (`22.25%`) | `39` (`4.76%`, -77.1%) |
| `REG-016D` (`final === null` при `reason === "look"`) | `1365` | `0` | `649` | `0` |
| `REG-016C` (утечки `_ld*` во freeze R2+) | — | `0` (`9400` проверок) | — | `0` |
| `Mirage#100 t=2005 T3` | `pick=25` (`T Apps th=0.1319`) | `pick="known"` (`T Apps th=0.0556, pro=0`) | — | — |

- **Верификация (`32/32` автотестов + `8/8 L0` + манифест 7 артефактов `ok`):**
  - Новый набор `tools/tests/v654_block7_4_look_threat.test.js` (**`5/5 PASS`**): `REG-016C` (`0` утечек `_ld*` на Mirage и Ancient), `REG-016D` (`0` нулевых `final` + wall-fallback `weakPlan` + статическая проверка `planActive`), `REG-016G` (единый `_visFacing ?? facing`), инварианты Уточнений 1–5 (отсутствие двойного счёта в `nbrThreatInfo`, ETA-порог `emergeLeadSec`, сохранённый `direct` пре-эйм, 3D `bzWalk`, запрет `closeK` без `bel/direct/fresh`, `0` хардкода имён зон) и Уточнения 6 (распределение `LOOK.claim` + совместный контроль).
  - Полная регрессия 7 сьютов (**`32/32 PASS`**): `v654_block7_4_look_threat` (`5/5`), `v654_block7_3_fow_know` (`6/6`), `v654_block7_2_arbiter` (`3/3`, вкл. `REG-016F`), `v654_block7_6_physics_nav` (`4/4`, вкл. `REG-016H`), `v654_block6_1_stabilize` (`7/7`), `v654_match121_fixes` (`5/5`), `v654_reg_suite` (`2/2`, вкл. `REG-001`..`008` и `AUD-019`).
  - Сборка всех 7 артефактов + `python tools/dev/build_manifest.py --check --save-audit` (`status: "ok"`, `errors: []`), `node tools/sim.js check` (`EXIT 0`), `node tools/sim.js l0` (**`8/8 PASS`**, `doc_links.js`: `0` битых ссылок).

### 13.1. Дожим Блока 7.4.1 (`freshThreatNear` без пробития стен, разделение дальнего перелива `nbrThreatInfo` и расширенное сравнение `7.3 → 7.4 → 7.4.1`)

- **Внесённые исправления:**
  - `engine/bot/look-threat.js`: в `LOOK` добавлены `farNbrW: 0.27` и `farNbrMax: 0.35`; `freshThreatNear(team, c, zoneIdx)` и `recentThreatNear(team, c, zoneIdx)` переведены с 2D-круга на проверку реальной зоны `qz === zoneIdx` либо смежного портала `< 220 px` (`260 px` для recent) с прямым `hasLOS` и проверкой этажа; то же правило в `isRearZone`; в `nbrThreatInfo` и `nbrThreat` разделены прямой сосед (`k === nn`, `nbrW: 0.6`, `dEff = 0`) и дальний перелив (`k !== nn`, `farNbrW: 0.27`, `dEff = dn + 0.40 * W[nn][j]`, мягкое насыщение `farNbrMax * (1 - exp(-farRaw / farNbrMax))`), при `!reachNow` дальний перелив гасится квадратично (`u^2 * 0.5`), сохраняя упреждающий контроль прямого входа (`u * (0.5 + 0.5 * u)`).
  - `engine/bot/look.js`: передан `zoneIdx` во все вызовы `freshThreatNear`/`recentThreatNear`; закрыт ложный `closeK = 2.0` на пустой недостижимой зоне (`bel >= 0.05 || (fresh && (reachNow || directNbr >= 0.05))`); в `b._ldPlan.cands` добавлен `dead: !!c._dead`.
  - `tools/dev/diag_block7_4_look.js`: единая методика `Mirage [100, 77, 120] × 6000t` и `Ancient [120, 77, 100, 121, 122, 123] × 6000t`, `closeK`/`closeDirectK` по факту в `c.f`, исключение неполных и межраундовых окон, разделение 3 слоёв (`plan` / `arbiter` / `exec`), трекинг уникальных эпизодов и длительности, классификация обоснованности на `t0` (`realKnown`, `justifiedDirectPreaim`, `diffusePrior`, `unjustifiedFarSpill`, `otherProactive`) и повторная классификация `freshBoth` (`freshSameZone` vs `freshOtherZone` vs `nonFreshUncov`).
- **Артефакты сравнения:** `rebuild/v654-audit/match100/BLOCK7_4_1_CMP_7_3.json`, `rebuild/v654-audit/match100/BLOCK7_4_1_CMP_7_4.json`, `rebuild/v654-audit/match100/BLOCK7_4_1_CMP_7_4_1.json`.

| Показатель | Mirage `7.3` | Mirage `7.4` | Mirage `7.4.1` | Ancient `7.3` | Ancient `7.4` | Ancient `7.4.1` |
|---|---:|---:|---:|---:|---:|---:|
| Выборка (seeds × ticks / kills) | `3×6000t` (`15`) | `3×6000t` (`21`) | `3×6000t` (`19`) | `6×6000t` (`37`) | `6×6000t` (`37`) | `6×6000t` (`35`) |
| `unjustifiedFarSpill` (выборки / эпизоды) | `14.98%` (`1168` / `200`) | `9.48%` (`521` / `81`) | `0.22%` (`13` / `5`) | `15.25%` (`2448` / `315`) | `8.05%` (`1165` / `166`) | `0.07%` (`10` / `4`) |
| `unjustifiedBeatKnown` | `247` | `189` | `8` | `212` | `151` | `3` |
| `farOnly` spillover / `farWonEmergedPct` | `34.99%` / `1.28%` | `41.43%` / `8.08%` | `3.65%` / `0%` (`12`) | `42.31%` / `7.17%` | `29.65%` / `5.35%` | `1.44%` / `0%` (`10`) |
| `spillEmerged3sPct` (`spillover.n`) | `4.51%` (`6890`) | `10.93%` (`3097`) | `14.49%` (`1507`) | `15.60%` (`10566`) | `14.44%` (`7908`) | `17.94%` (`3257`) |
| `closeKApplied` в spillover | `2364` | `405` | `30` (`+214` dir) | `4520` | `337` | `146` (`+1038` dir) |
| `realKnownEmergedPct` (`knownStrChoice`) | `97.91%` (`334`) | `93.87%` (`765`) | `85.19%` (`1335`) | `90.74%` (`1096`) | `83.46%` (`1804`) | `90.93%` (`2441`) |
| `justifiedPreaimEmergedPct` | `6.20%` (`1016`) | `6.17%` (`373`) | `6.73%` (`639`) | `26.72%` (`2470`) | `22.35%` (`2881`) | `18.89%` (`2843`) |
| `planEmergedAllPct` (`Known` / `Proactive`) | `15.44%` (`38.10` / `2.65`) | `20.34%` (`44.80` / `4.36`) | `16.53%` (`34.62` / `3.66`) | `17.79%` (`41.55` / `9.40`) | `16.68%` (`32.69` / `9.67`) | `17.13%` (`38.44` / `7.85`) |
| Контакты `warned35` / `missed60` | `86.82%` / `2.33%` | `92.04%` / `1.33%` | `89.19%` / `0.68%` | `89.83%` / `3.39%` | `92.02%` / `3.78%` | `93.94%` / `1.52%` |
| `aligned25ToFinal` / `WhenPlan` / `wallClose` | `90.91` / `81.22` / `11.71` | `93.11` / `87.51` / `9.04` | `91.93` / `85.36` / `10.54` | `93.68` / `85.60` / `7.79` | `93.67` / `87.36` / `8.10` | `94.16` / `86.89` / `7.65` |
| Дубли `dupPairs600` (`nonFresh` / `freshOtherZone`) | `2030` (`334` / `344`) | `860` (`18` / `77`) | `924` (`12` / `0`) | `2140` (`396` / `80`) | `1604` (`21` / `19`) | `2067` (`26` / `1`) |

- **Верификация 7.4.1:** `tools/tests/v654_block7_4_look_threat.test.js` (**`7/7 PASS`**), полная регрессия 7 сьютов (**`34/34 PASS`**), `node tools/sim.js check` (`EXIT 0`), `python tools/dev/build_manifest.py --check` (`status: "ok"` по 7 артефактам), `node tools/sim.js l0` (**`8/8 PASS`**).

### 13.2. Заключительная верификация и дожим Блока 7.4.2

- **Проверенные и подтверждённые находки независимой проверки:**
  - **Находка 1 (`nBest`/`nVal` в `nbrThreatInfo()` — `CONFIRMED`):** `engine/bot/look-threat.js:344-364` выбирал `nBest` и `nVal` до `farCapped`, `directEtaK` и `farEtaK`, после чего масштабировал `nVal` единым коэффициентом `totalOut / rawSum`. На 4-зонном графе аудита (`reachNow=false`, `eta=0.5`) выдавало ложный `nBest=2` (`0.0844`) вместо `nBest=1` (`0.108`). В живых матчах `6000t` это давало расхождение по `nBest` в `588/40096` вызовов (`1.47%`, `480` с `nValNew > belJ`) на Mirage#100 и `252/50066` (`0.50%`, `174` с `nValNew > belJ`) на Ancient#120, меняя ориентир `ref`/`appearPoint` в `pickZonePt()`.
  - **Находка 2 (Тест 6 `closeK` в `v654_block7_4_look_threat.test.js` — `CONFIRMED`):** в прежнем Тесте 6 `cands.length === 0` на Mirage и Ancient (из-за `th === 0` при `belEmpty`), поэтому `unreachHasCloseK === false` проходило формально.
  - **Находка 3 (6 методических дефектов `tools/dev/diag_block7_4_look.js` — `CONFIRMED`):** (а) `killfeed.length` ограничен 8 строками и сбрасывается каждый раунд; (б) `farWonEmergedPct` делил полные окна `farWonEmerged` на все сэмплы `farWon` включая исключённые; (в) `unjustifiedFarSpill` не требовал реального `farP >= 0.05`; (г) `freshSameZone` объединял саму зону и видимый смежный порог `< 220 px`; (д) `evalDirectNbr` в `7.3` не учитывал `PORTAL_W`/`mateZ`/`etaK`; (е) требовалась явная сцепка среза плана с принятием арбитра и фактическим `facing`.
- **Внесённые исправления Блока 7.4.2:**
  - `engine/bot/look-threat.js`: в `nbrThreatInfo()` разделены `nnDir` и `nnFar` по порталам; `nBest` и `nVal` вычисляются строго по итоговым ослабленным весам `(nnDir[nn0] * directEtaK + nnFar[nn0] * farScale)` с детерминированным тай-брейком по меньшему индексу `nn`; баланс `total = direct + far` сохранён без изменений.
  - `tools/tests/v654_block7_4_look_threat.test.js`: переписан Тест 6 (гарантированный `targetCand` в `cands`, `freshThreatNear` для несмежной без LOS, той же зоны, смежной без LOS, смежной с LOS < 210 px, другого этажа, негативный и 3 позитивных контроля `closeK`/`closeDirectK`; мутационной проверкой в памяти подтверждено падение при откате `r1.bel >= 0.05 || fresh` — `caughtOldBug: true`), добавлен Тест 8 (6 сценариев `nBest`/`nVal`: 4-зонный граф, переворот при `farCapped`, смешанные `direct+far`, дедупликация, инвариантность порядку `BZ.nbr[j]`, живой замер Mirage#100).
  - `tools/dev/diag_block7_4_look.js`: устранены все 6 дефектов (`feedKill`/смерти, `farWonFull`/`directWonFull`, `evalNbrUnified` единый для `7.3..7.4.2`, `farP >= 0.05`, `freshSameZone`/`freshAdjVisible`/`freshOtherZone`, сцепка слоёв `plan -> arbiter -> exec`, разделение `wallMoving`/`wallStill`, `msPerTick`, `--core-dir`, `--until-match-end`).
- **Единое сопоставимое сравнение `7.3 → 7.4 → 7.4.1 → 7.4.2` (новая единая методика, Mirage `3×6000t`, Ancient `6×6000t`) и полные матчи `120000t` (`Mirage#100`, `Ancient#120`):**
  - Артефакты: `rebuild/v654-audit/match100/BLOCK7_4_2_CMP_7_3.json`, `BLOCK7_4_2_CMP_7_4.json`, `BLOCK7_4_2_CMP_7_4_1.json`, `BLOCK7_4_2_CMP_7_4_2.json`, `BLOCK7_4_2_FULLMATCH.json`.

| Показатель (единая методика) | Mirage `7.3` | Mirage `7.4` | Mirage `7.4.1` | Mirage `7.4.2` | Ancient `7.3` | Ancient `7.4` | Ancient `7.4.1` | Ancient `7.4.2` | Mirage Full `120k` | Ancient Full `120k` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Киллы / Смерти | `15/15` | `23/23` | `19/19` | `22/22` | `34/34` | `33/33` | `31/31` | `31/31` | `107/108` (`11:4`, 15 р.) | `92/92` (`4:10`, 14 р.) |
| `unjustifiedFarSpill` (выборки / эп.) | `9.91%` (`773`/`121`) | `7.75%` (`426`/`75`) | `0.23%` (`14`/`7`) | `0.25%` (`14`/`7`) | `10.28%` (`1650`/`252`) | `6.29%` (`910`/`140`) | `0.27%` (`40`/`13`) | `0.27%` (`40`/`13`) | `0.60%` (`251`/`55`) | `0.33%` (`152`/`21`) |
| `unjustifiedBeatKnown` | `209` | `179` | `8` | `8` | `176` | `124` | `2` | `2` | `24` | `6` |
| `farSpillPct` / `farWonEmergedPct` (`farWonFull`) | `23.27%` / `1.57%` | `32.06%` / `8.72%` | `3.72%` / `20.00%` | `3.60%` / `13.33%` | `27.96%` / `8.20%` | `25.75%` / `7.68%` | `3.90%` / `8.70%` | `3.90%` / `8.70%` | `5.08%` / `2.94%` | `2.60%` / `15.09%` |
| `spillEmerged3sPct` (`spillover.n`) | `4.51%` (`6890`) | `10.93%` (`3097`) | `14.49%` (`1507`) | `15.85%` (`1555`) | `15.60%` (`10566`) | `14.44%` (`7908`) | `17.94%` (`3257`) | `17.94%` (`3257`) | `8.68%` | `19.43%` |
| `realKnownEmergedPct` (`knownStrChoice`) | `97.91%` (`334`) | `93.87%` (`765`) | `85.19%` (`1335`) | `85.40%` (`1409`) | `90.74%` (`1096`) | `83.46%` (`1804`) | `90.93%` (`2441`) | `90.20%` (`2441`) | `88.34%` (`8072`) | `83.33%` (`6961`) |
| `justifiedPreaimEmergedPct` | `6.19%` (`986`) | `6.11%` (`393`) | `6.62%` (`650`) | `6.30%` (`683`) | `27.32%` (`2416`) | `21.32%` (`2838`) | `19.12%` (`2824`) | `19.12%` (`2825`) | `7.93%` (`3844`) | `14.09%` (`6331`) |
| `planEmergedAllPct` (`Known`/`Proactive`) | `15.44` (`38.1`/`2.7`) | `20.34` (`44.8`/`4.4`) | `16.53` (`34.6`/`3.7`) | `15.09` (`33.5`/`3.1`) | `17.79` (`41.6`/`9.4`) | `16.68` (`32.7`/`9.7`) | `17.13` (`38.4`/`7.9`) | `17.12` (`38.4`/`7.9`) | `12.06` (`30.2`/`2.8`) | `14.92` (`36.0`/`6.6`) |
| Контакты `warned35` / `missed60` | `86.82` / `2.33%` | `92.04` / `1.33%` | `89.19` / `0.68%` | `89.54` / `0.65%` | `89.83` / `3.39%` | `92.02` / `3.78%` | `93.94` / `1.52%` | `93.94` / `1.52%` | `91.53` / `2.15%` | `94.40` / `1.87%` |
| `aligned25ToFinal` / `WhenPlan` | `90.91` / `81.22` | `93.11` / `87.51` | `91.93` / `85.36` | `91.60` / `83.79` | `93.68` / `85.60` | `93.67` / `87.36` | `94.16` / `86.89` | `94.16` / `86.89` | `92.51` / `85.27` | `93.85` / `86.42` |
| `wallClosePct` / **`wallStillPct`** | `11.71` / `2.68%` | `9.04` / `1.32%` | `10.54` / `1.51%` | `11.34` / `1.40%` | `7.79` / `0.95%` | `8.10` / `1.28%` | `7.65` / `1.22%` | `7.65` / `1.22%` | `11.41` / `1.77%` | `8.36` / `1.67%` |
| Дубли `dupPairs600` (`nonFresh` / `adjVis` / `otherZ`) | `2030` (`334`/`53`/`344`) | `860` (`18`/`56`/`77`) | `924` (`12`/`0`/`0`) | `689` (`13`/`3`/`0`) | `2140` (`396`/`72`/`80`) | `1604` (`21`/`34`/`19`) | `2067` (`26`/`5`/`1`) | `2070` (`26`/`5`/`1`) | `2934` (`65`/`67`/`10`) | `4758` (`92`/`105`/`14`) |

- **Разбор 3 просадок на уровне эпизодов (и связь с `nBest`):**
  1. **`Mirage wallClosePct` (`9.04% -> 10.54% -> 11.34%`):** в `Mirage#100` `91.8%` (`3446/3754`) срабатывает **на ходу**, `53.1%` (`1993`) при `reasonFinal === "null"` (следование по маршруту), а реально стоячего взгляда в стену **`wallStillPct`** напротив упало с `2.68%` (`7.3`) до **`1.40%` (`7.4.2`)** (`0.65%` на `#77`, `1.22%` на Ancient; на `Mirage#120` при фиксе `nBest` `wallClosePct` сдвинулся `10.70% -> 12.64%` на фоне удвоения киллов `3 -> 6` и падения стоячего `wallStillPct` `2.36% -> 2.16%`).
  2. **`Mirage#100 realKnownEmergedPct` (`96.61% -> 70.93%`):** в `7.4.1/7.4.2` из 50 промахов (при 122 попаданиях) `0` — по мёртвым, `0` — по устаревшей инфе `>5с`, **`49/50` — враг уже вышел из зоны до `t0` по свежей инфе `<=5с`** (напр., `T1`/`T3` держали `Doors` `0.55–1.05с` после отхода CT). Это сдвиг сценария дуэлей и допустимый контроль свежей позиции, а не баг `nBest`; на `Mirage#120` после фикса `nBest` `realKnownEmergedPct` вырос с `93.0%` до `100.0%` (`114/114`).
  3. **`Ancient justifiedPreaimEmergedPct` (`27.32% -> 21.32% -> 19.12%`):** вызвано очисткой `unjustifiedFarSpill` (`1650 -> 40`) и переходом спокойных упреждающих ситуаций в `justifiedDirectPreaim` (`2416 -> 2825`). На `#120`/`#77`/`#122` более 95% промахов (`618/669`, `639/648`, `520/532`) приходятся на диффузный `priorOnly` в соседней зоне (доля `realInNbr` мала, а ~37–53% врагов стояли рядом в соседней зоне без выхода за 3с); боеготовность при контакте при этом выросла (`warned35 89.83% -> 93.94%`, `missed60 3.39% -> 1.52%`). Фикс `nBest` здесь не даёт просадки (`19.12% -> 19.12%`).
- **Длительности аномалий, стоимость вычислений, детерминизм и регрессии:**
  - Длительность в `7.4.2` (ср./макс. тиков): `Mirage` `wallStill 9.7/185`, `dupNonFreshUncov 14.9/24`, `unjustifiedFarSpill 16.0/56`, `dupFreshOtherZone 0`; `Ancient` `wallStill 8.4/513`, `unjustifiedFarSpill 24.6/64`, `dupFreshOtherZone 8.0/8`. Полные матчи `120000t` (`Mirage` avg `wallStill 11.1`, `Ancient` `11.8`, `dupFreshOtherZone 13.3` / `9.3`).
  - Последовательный (без параллельной нагрузки) замер `6000t`, `LOOKDBG=false`: `Mirage#100` `7.4.1 = 6.9626 мс/тик` → `7.4.2 = 7.0516 мс/тик` (`+1.28%`); `Ancient#120` `9.2282` → `9.2361 мс/тик` (`+0.09%`).
  - Побитовый детерминизм `7.4.2`: `Mirage#100` `70cf9a9003d4ea94 == 70cf9a9003d4ea94`, `Ancient#120` `87588db3bae45482 == 87588db3bae45482` (`PASS`).
  - Верификация: `v654_block7_4_look_threat` (**`8/8 PASS`**) + 6 смежных сьютов (**`27/27 PASS`**, итог **`35/35 PASS`**), `node tools/sim.js check` (`EXIT 0`), `node tools/sim.js l0` (**`8/8 PASS`**), `python tools/dev/build_manifest.py --check --save-audit` (`status: "ok"`, `MK_BUILD_SHA: 57027fbc8facaea67d4a607cf57624a51d3918a0eaaea4cb29bd5dd8b3ed69ea`).

---

## 14. Итоги Блока 7.5 — жизненный цикл раскидок, `EXU`, арбитраж задач и read-only база Блока 7.7

### 14.1. Реализация Блока 7.5 (`BLOCK7_5_IMPLEMENTATION_REPORT.md`)

- **Закрытые дефекты:**
  - `REG-016C` ч.2 (`AUD-005` ч.2): добавлен `exuRoundReset()` в `engine/nades/exec-sync.js` (вызывается из `resetNades()` в `engine/nades/decide.js`), `exuReadOnly()` и поддержка восстановления снимка (`mkSnapshot`/`mkRestore`). Утечки `EXU` во freeze R2+ снижены с **`11/11` (`5win`) / `33/33` (`fullmatch`) до `0/13` и `0/35`**.
  - `REG-016E` (ложные срывы альтернативного лайнапа): реализованы `exuNoteAltReplace()` и режим `replaceCurrent` в `assignNadeDo()` (`engine/nades/throw-checks.js`) перед `nadeTaskEnd`. Ложные срывы `"замена на альтернативный лайнап"` снижены с **`2` (`5win`) / `16` (`fullmatch`) до `0` и `0`** (при `3` натуральных заменах в `fullmatch`).
  - Односайтовый `tIglReplan`: в `engine/nades/plan.js` и `engine/team/igl.js` добавлен `execReconcileSameSiteTactic()` с проверкой совместимости, сохранением уже брошенных/готовых слотов и явной отменой несовместимых (`sameSiteReplanDrops = 0` при `7` переключениях в `fullmatch`). Дополнительно в `engine/team/tactics.js` (`mergeCnt`) и `plan.js` (`execPickInitialCombo`) устранено повреждение массива `_comboHist` между матчами (`TypeError: cHist.filter`).
  - Арбитраж `plantspot`/`fetch` vs `lineup:exec` и `REG-016F`: удержание старта планта в `execRoleReady` (`engine/bot/brain-t-phases.js`) при активной командной гранате и `!plantUrgent`, мгновенная передача/снятие отложенной задачи в `updateNadeTask1()`, а также перенос восстановления `smokeWait` (`smokeEdgeRestore` в `engine/team/endgame.js` + `engine/bot/contact.js`) после `tBrain(); ctBrain();`. Затяжные конфликты снижены с **`503` / `735` тиков до `1` / `8` тиков** (`REG-016F = 0`).
  - Пост-плант смоки: предпроверка тактической надобности и точной 3D-геометрии (`postplantSmokeFeasible()` в `engine/nades/decide.js` до `assignNade`) + исключение `T.pp.*` из `exuIsExec()`. Провалы пост-плант смоков `"навесом не ложится"` снижены с **`6` (`5win`) / `9` (`fullmatch`) до `0`**.
  - HUD «Раскидка»: снимок `teamTac.T._execHud` (`exuBuildHudSnapshot`) + строго read-only UI в `view/hud/killfeed.js` и `view/page/style.html` с расчётным таймером формата `M:SS`, динамическим обновлением при задержке/смене плана и отображением слотов при пустом `ep.slots`.

- **Верификация Блока 7.5:**
  - `node tools/tests/v654_block7_5_nade_lifecycle.test.js` (`6/6 PASS`: `T1..T6`), `v654_block7_2_arbiter.test.js` (`3/3 PASS`, `REG-016F = 0`), `tools/dev/verify_block7_5_mutations.js` (`5/5 KILLED`), смежные сьюты (`34 PASS`, `0 FAIL`, `1 SKIP` оффлайн `?worker=0`), `node tools/sim.js check` (`0` ошибок), `build_manifest.py --check --save-audit` (`ok` по 7 артефактам), `node tools/sim.js l0` (`8/8 PASS`), `parityMatch: true` (`simEvOn` оверхед `-0.94%`), Playwright HUD Proof (`Mirage`/`Ancient`, `BLOCK7_5_HUD_PROOF.json`).
  - Артефакты: `BLOCK7_5_BASELINE_5WIN.json`, `BLOCK7_5_AFTER_5WIN.json`, `BLOCK7_5_BASELINE_FULLMATCH.json`, `BLOCK7_5_AFTER_FULLMATCH.json`, `BLOCK7_5_AFTER_EXTRA_SEEDS.json`, `BLOCK7_5_HUD_PROOF.json`, `BLOCK7_5_IMPLEMENTATION_REPORT.md`.

### 14.1.1. Доводка и окончательная приёмка Блока 7.5.1 (`BLOCK7_5_1_ACCEPTANCE_REPORT.md`)

- **Закрытые замечания (`3178eeb` → `7.5.1`):**
  - Строгий критерий `full` vs `reduced_ok` и единый ключ `(round, comboId, site, epoch)`: `catalogSlots`/`requiredSlots`/`optionalSlots`/`variant`/`planEpoch` в `plan.js` и `_execHud`; пересчёт `recalc_block7_5_compare.js` (`BLOCK7_5_1_COMPARE_SUMMARY.json`).
  - Разделение `voided` (`voidAt`/`voidWhy`/`prevStateBeforeVoid`) и `state` в `exuMarkVoid` (`exec-sync.js`): `0` записей `finalState = "void"`, `forming && voided` завершаются корректно.
  - Пост-плант смоки: снят `hasLOS === true` bypass, передан `nadeBotVel(smb)`, перенесён 16с кулдаун `ppSmoke` на фактический бросок (`throw.js`), добавлен накопительный `ppSmokeDeclined` (`4518` за `FULLMATCH`, `ppSmokeOk = 3/5`, `0` провалов по `hasLOS`). В `diag_block7_5_nades.js` добавлена защита `ppPrevSeen` для `throwNade` и `nadeTaskEnd`.
  - Доводка срывов и `REG-016F`: `nadeFailedHere(opts.from)`, `airFlashOk`, `tCarrierPlantUrgent` (явный `carrier`), закрыты остаточные `REG-016F` в `lurker.js`, `task.js`, `assist.js`, `fight-state.js` (`0` конфликтов в `v654_block7_2_arbiter.test.js`).
  - HUD «Раскидка»: `.ec-cdet` (`title`, `data-full-detail`, hover/focus без клипа) и бейдж `.ec-cbadge` (`адапт. N/M`).
- **Верификация 7.5.1:** `v654_block7_5_nade_lifecycle.test.js` (`T1..T7`), `v654_block7_isolation.test.js` (`6/6 PASS, 0 skip` с `?worker=0` на `:8081`), `verify_block7_5_mutations.js` (`8/8 KILLED`), смежные сьюты (`29/29 PASS`), `7.2` (`3/3 PASS`), `L0` (`8/8 PASS`), `sim.js check` (`0`), `build_manifest.py --check --save-audit` (`ok`), `parityMatch: true`, `BLOCK7_5_1_HUD_PROOF.json` (`pageErrorCount=0`, `realAssetHttp4xxCount=0`, единственный 404 — `/_api/marks`, парные BEFORE/AFTER в `shots_block7_5_1/`).
- **Артефакты 7.5.1:** `BLOCK7_5_1_AFTER_5WIN.json`, `BLOCK7_5_1_AFTER_FULLMATCH.json`, `BLOCK7_5_1_AFTER_EXTRA_SEEDS.json`, `BLOCK7_5_1_COMPARE_SUMMARY.json`, `BLOCK7_5_1_HUD_PROOF.json`, `shots_block7_5_1/`, `BLOCK7_5_1_ACCEPTANCE_REPORT.md`.

#### Коррекция диагностики `full` / `reduced_ok` и бэклог Блока 7.8

- **Единый классификатор `tools/dev/combo_outcome.js`:** устранена ошибка учёта `thrownOrReady` (`flying`/`forming`) как готового слота и необоснованного присвоения `reduced_ok` при `variant === "full"` с пропущенными обязательными слотами (`Mirage R16`, `Ancient R15`, `Ancient R19` → `partial`, `Mirage R21` → `failed`). Добавлен матчинг 1-к-1 слотов каталога с защитой от двойного учёта (`duplicateSlotItems`), проверка всех обязательных слотов и обязательное условие подтверждённого сокращённого варианта (`partial_*` / `reduced` / `smoke_only` / `reconciled`) для `reduced_ok`. Закрыто тестом `T8` и мутациями `M9..M11`.
- **Естественные односайтовые переключения `tIglReplan`:** все `9` переключений в `FULLMATCH 7.5.1` (`Mirage`: `7`, `Ancient`: `2`) произошли при `liveExuAtSwitch = 0`. Контролируемый непустой `T3` (ч. 3.1b) сохранён; в `tools/dev/diag_block7_5_nades.js` добавлена расширенная трасса `beforeDetail` / `afterDetail` (`EXU.items`, владельцы, `nadeQueue`, `_execHud.slots`) для сбора любых будущих естественных непустых переключений.
- **Остаточные конфликтные эпизоды в бэклоге Блока 7.8 (разбор по тикам на `491beae`):**
  1. `Mirage#100 R11 T3 fetch t=79514..79526` (`len=12`): **реальное конкурирующее управление** — при активном `post="fetch"` (`t=79505`, `bD=482`) бот получает `smoke:кросс` (`exu=3`, `t=79515`), `12` тиков держит несовместимые `fetch` и `nadeTask.exec`, на `t=79527` временно ставит `lineup:exec`, а после провала на `t=79534` возвращается в `fetch` (`t=79535`). В 7.8 запретить выдачу `exec`/индивидуальных гранат при активном `fetch`.
  2. `Mirage#100 R17 T3 fetch t=129779..129786` (`len=8`): **штатное вытеснение с 8-тиковым лагом снятия** — после смерти носителя C4 (`t=129778`) `T3` берёт `setPost("fetch")` (`t=129779`), а `nadeTaskEnd("перебито задачей fetch")` срабатывает только в `updateNadeTasks()` на `t=129787` (`8` тиков окна).
  3. `Mirage#100 R22 T3 plantspot t=165369..165392` (`len=24`): **затянутое на 24 тика вытеснение** — при `plantUrgent=true` (`bD=0`) на `t=165369` выставлен `setPost("plantspot")`, но `flash → A Default` (`exu=3`) снимается через `nadeTaskEnd("перебито задачей plantspot")` лишь на `t=165393`. В 7.8 снимать несовместимую `nadeTask` синхронно при подтверждённом `setPost("fetch"/"plantspot")`.
  4. `Ancient#120 R12 T3 plantspot t=87947` (`len=1`): **штатное вытеснение + каскад очереди `nadeQueueNext`** — при входе в `plantspot` (`t=87947`) `updateNadeTasks` вызывает `nadeTaskEnd(..., queue=false)`, что в тот же тик вытягивает из очереди `exu=2 (molly → Pillar)`, давая 1-тиковое окно до снятия `exu=2` на `t=87948`. В 7.8 при перебивании `plantspot`/`fetch` передавать `queue=true` (или перепривязывать очередь на команду без постановки боту).
  5. `Ancient#120 R20 T2 plantspot t=150086` (`len=1`): **штатное вытеснение после `dropped_on_death` (`t=150085`) с аналогичным 1-тиковым каскадом `nadeQueueNext`** (`exu=1` снят с `queue=false` → на `150086` поставлен `exu=2` из очереди → снят на `150087`).

### 14.2. Read-Only базовый замер Блока 7.7 (`BLOCK7_7_PERF_READONLY_BASELINE.md` и `BLOCK7_7_BASE491_*.json`)

- **Node (`18000` т, `seed=120`, база `491beae`/`d010bc7`):** Mirage `avg 4.161 мс`, `p99 16.076 мс`, `frameMake 6.974 мс`, `mkSnapshot 116.505 мс` (`12.16 МБ`); Ancient `avg 3.994 мс`, `p99 15.135 мс`, `frameMake 6.177 мс`, `mkSnapshot 123.298 мс` (`9.80 МБ`). `PPSMOKE` (`120000` т): Mirage `ppFeasMs = 5825.34 мс` (`1098` вызовов), Ancient `13225.61 мс` (`1648` вызовов).
- **Browser & WebGL Probe:** дефолтный headless запускает программный `SwiftShader` (`worker-3d` `3.75–4.8 avg FPS`), с `--use-angle=d3d11 --ignore-gpu-blocklist` (`NVIDIA GeForce RTX 3070`) — `67.4` (Mirage) и `69.9 avg FPS` (Ancient), `1% Low 59.5 / 57.25 FPS`. Цели для работы в 7.7: `main-2d` (`low1 27.6–28.4`, `low01 9.2–10.9`, `maxMs 100–117 мс`), `staleTickPct 14.7–19.4%` в Worker-режимах, пики `ppSmoke`/`nav`/`bots.filter`, размер `__SNAP` и асинхронный `d3BuildShadow()`.

### 14.3. Итоги реализации Блока 7.7 (`BLOCK7_7_PERF_REPORT.md`)

- **Этап 2A (`engine/nades/decide.js`):** кэш `nadeFlags._ppFeasCache` с точным переносом `NADE_TICK` (`trCost`/`nCost`/`NADE_SOLVE_PAID`). `ppFeasMs` (`120k`): Mirage `5825.34 → 4638.32 мс (-20.4%)`, Ancient `13225.61 → 3611.12 мс (-72.7%)`.
- **Этап 2B (горячие пути Node CPU):** `NavGridFast`/`navGridAt` (`navmesh.ts`, `levels.js`), fast-path `m3()` в `visLine()`, кэш `ZDJ._bwp` и `VIS._los` (LRU 8192), удаление тройного `navAt()` и лишнего второго прохода `zoneDijkstra` (`path-search.js`), прямые циклы вместо `bots.filter` (`.map`/`.forEach`) в `brain-t.js`, `brain-ct.js`, `look.js`, `save-retake.js`, `sites-spots.js`. В `perf_audit` (`18k`, `seed=120`): Ancient `avgMs 3.994 → 3.537 мс (-11.4%)`, `ppSmokeMs 7050.32 → 89.48 мс (-98.7%)`, `nadeSolveMs 7971.22 → 1021.77 мс (-87.2%)`, `stepBotMs` `-6.4%` (Mirage) / `-12.1%` (Ancient); на Mirage `avgMs 4.161 → 4.238 мс` (в пределах шума).
- **Этап 2C (`__SNAP` и `frameTakePack()`):** исключены чистые кэши `WPM`, `NAV_ID`, `PP`, `POSPREF` со сбросом в `mkRestore()` (вместе с `ZDJ` и `VIS._los`); по результату `Детерминизм 3` (`ancient` тик `1801`) не-чистый квантованный кэш `APPEAR`/`APPEAR_N` оставлен в `__SNAP`; кэширован `frameList()`, исправлены имена `voiceLines`/`killfeed` и добавлен `frameBotMaps()` (`bmSig`). Итог: `snapBytes` Mirage `12.16 → 4.81 МБ (-60.4%)`, Ancient `9.80 → 3.32 МБ (-66.1%)`, `mkSnapshotAvgMs` `-43.4%` (`116.5 → 66.0 мс`) и `-57.0%` (`123.3 → 53.0 мс`), `frameMakeAvgMs` `-31.0%` и `-25.3%`. `browserReg014 diffCount = 0`.
- **Этап 2D (`view/app.js`, `view/draw-bots.js`, `view/hud/*`, `view/replay.js`):** `wkPump()` в `wkMsg`/`wkFrame` (`staleTickPct` снижен на `1.2–2.2 п.п.`), read-only 2D-интерполяция `wk2dPose(bot)`, кэши DOM и dirty-проверки в `scoreboard.js`/`voice-console.js`/`killfeed.js`, ранний выход `!RP.enabled` и прямые циклы в `replay.js`. `main-2d low1Fps`: Mirage `28.4 → 33.2 (+16.9%)`, Ancient `27.6 → 33.4 (+21.0%)`, `worker-2d maxMs`: Mirage `66.6 → 58.3 мс`, Ancient `74.95 → 49.95 мс`.
- **Этап 2E (`view/view3d.js`, `view/view3d-frame.js`):** пошаговый асинхронный `d3BuildShadow()` (`D3.shadowJob`, бюджет `6 мс/кадр`, `d3ShadowStep(6)`, атомарный swap, очистка `shadowCache` в `d3FreeVisual()`). `enter3dPauseMs` (`rep 1`): SwiftShader `462 → 288 мс` (`-37.7%`) / `299 → 256 мс` (`-14.4%`), `d3d11` `267 → 227 мс` (`-15.0%`) / `178 → 148 мс` (`-16.9%`), Ancient `d3d11 low01Fps 44.7 → 49.65`, `maxMs 33.4 → 25.1 мс`.
- **Верификация (`0260c81dd9...`):** `fpdiff = 0` (`3/3`), `build_manifest.py --check = ok` (`7/7`), `sim.js check` = `0`, `sim.js l0` = `8/8 PASS` (`17.3 с`), `v654_determinism.test.js` = `5/5 PASS`, `v654_block7_isolation.test.js` = `6/6 PASS` (`0 skip`), `build_parity + reg_suite + perf_t3 + d2_perf + d6_visual_hud_perf + phaseD` = `18/18 PASS`, паритет `2D / 3D SwiftShader / 3D d3d11` на 1500 тиках + `?worker=0/1` (`errors=0`). Остаток в 7.8 / 8.2: программный SwiftShader FPS (`~4 FPS`) и `rpWorldWith` (Этап 8.2).

---

## 15. Итоги Блока 7.8 и перенесённый бэклог Этапов 8.0–8.2 (`8e90ad0`)

- **Закрыто в Блоке 7.8 (`match100/BLOCK7_8_ACCEPTANCE_REPORT.md`):**
  - `MULTI_TASK_WRITE_CONFLICTING`: снижен с `34` (Блок 3.1) / `26` (Блок 5) / `25` (Блок 6) до **`0` во всех 7 естественных матчах `reg_runner.js`** (`Mirage#100` `170k`, `Ancient#120` `160k`, `BLOCK7_8_REG_STATUS.json`).
  - `REG-014` (`AUD-005`): переведён из `KNOWN_FAIL` (`2/2`) в **`PASS`** (`coreMatchReset(keepProfile)` в `engine/match/round.js`, побитовое совпадение при `MK_LOAD = null` и в `v654_block7_isolation.test.js` `6/6` на `:8081`).
  - `REG-002` (`0/1`) и `REG-003` (`0/5`, было `2/6` в Блоке 6) на выборке `reg_runner.js` — **`PASS`**.
  - `AUD-017`, `AUD-020` (общие циклы + `mapSiteKeys()` + реестр `88` вхождений), `AUD-022` (`ecoKnowQuery` / `ecoKnowTeamView`), `АРХ-12` (`АР-28`, `docs/rules/code.md`), декомпозиция 3 монолитов `plan.js` / `throw-checks.js` / `save-retake.js` с **`fpdiff = 0`** (`8e90ad0`), прогон `71/71` автотестов + `8/8` L0 + `11/11` мутаций + браузер `:8081` (`SwiftShader + D3D11`, `ok: true`).
- **Остаётся в бэклоге на Этапы 8.0–8.2:**
  - Естественные `KNOWN_FAIL`: `REG-001` (`5/1430 = 0.35%`, ниже Блока 6 `0.71%`), `REG-004` (`1/8 = 12.5%`), `REG-006` (`69/80202 = 0.09%`), `REG-013B` (`2/80 = 2.50%`, Mirage `repos:hurt` на спуске, Ancient `0/5`).
  - **Этап 8.0 (`match100/STAGE8_0_ARCHITECTURE_PLAN.md`):** единый `IntentProposal`, матрица совместимости каналов, инвариантность к порядку вызовов, снятие остаточных `10` `_locks`, `IntentDecisionTrace`, ядро Модулей `C`/`E`.
  - **Этап 8.1:** `78` картоспецифичных хардкодов (`match100/BLOCK7_8_MAP_HARDCODES_REGISTRY.md`), остаток файлов `> 600` строк (`AUD-019`), персистентная память `OPP_KEY` и Модули `A`/`B`/`D`.
  - **Этап 8.2:** изоляция `rpWorldWith()` / `HL.p` (`AUD-018`) и `MatchEventStream` + раздельные диагностические слои Модуля `E`.
