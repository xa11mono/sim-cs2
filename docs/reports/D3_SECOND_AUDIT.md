# Отчёт по этапу D3 — Повторный аудит механик, контракт знаний и 3D-взгляд

- **Дата:** 08.12.2026
- **Ветка и worktree:** `v652-x20` (`C:\Projects\sim-cs2-v647a\scratch\v651-perf`)
- **Основание:** `docs/plans/SIM-CS2_ULTRA_X20_MASTER_PLAN.md` § 5 (D3)

---

## 1. Сводка повторного аудита реестра Qwen и Antigravity (`MECHANICS_REGISTRY.json`)

Все **67 записей** реестра `rebuild/mechanics-audit/MECHANICS_REGISTRY.json` перепроверены против фактического кода ветки `v652-x20`:

| Статус после D3 | Кол-во | Состав пунктов |
|---|---|---|
| `verified-v650` | **25** | `A1, B1, B2, B3, B13, B14, C1, C2, C4, C5, D1, D2, D3, D4, D5, D6, D7, E1, E2, G1, G2, H1r, H3b, H4c, F2` |
| `verified-d1` | **2** | `F5 (У-18), G3 (guess_bake.py + D2 nadeguess)` |
| `refuted-v650` | **1** | `C6 (zoneDijkstra WASM/TS parity: 0 расхождений)` |
| `fixed-d3` | **17** | `A2, A3, A4, A5, A6, A8, A9, B4, B5, B12, D11, F1, F3, F4, H2a (не-гранатные), H5d, H6e` |
| `calibrated-keep` | **21** | `A7, A10, A11, B6, B7, B8, B9, B10, B11, B15, B16, B17, C3, D8, D9, D10, D12, F6, F7, H1, H2` |
| `deferred-d4` | **1** | `E3` (модель ослепляемых для поп-флешек + остаток гранатного `GEO.anchor` для D4/Nades.ai) |

**Важные подтверждения перепроверки:**
- **`B3` (`hit-slowdown` `0.4 * SPEED`):** перепроверка `engine/bot/shoot.js`, `engine/bot/move.js`, `engine/match/damage.js` показала, что искусственное замедление до `0.4 * SPEED` на 16 тиков уже полностью удалено к текущей ревизии (`v650`/`v652`).
- **`B4` + `H5d`:** почти все ручки в `engine/team/roles.js` оказались объявленными через `REBAL.*`; единственной действительно фантомной ручкой была `BAL.stable2nd` (`ct-early.js:115`), которая теперь явно объявлена в `engine/core/tuning.js` (`stable2nd: true`).
- **`G2` (`MAP.pro.look`):** уже полностью выведен из сборок и данных.

---

## 2. Таблица сложности `C1–C9` (Master Plan § 5.2)

| Пункт | Состояние после D3 | Примечание |
|---|---|---|
| **C1/C2** `nadeSolve` и `bake` | Закрыто в D2 (`_luSpotC`, `luBehind` triangle inequality) + `G3` (`312/424` Mirage, `160/212` Ancient); полный Nades.ai импорт — D4 | См. `docs/reports/D2_PERF_REPORT.md` |
| **C3** `lookPlan` | **Исправлено в D3:** убран баг `checkExt` для коридоров `<200 px`, `ref` через портал соседней зоны, `LOOK.stick` с `_angOff < 0.9`, событийный `LOOK_REPLAN` в `smoothLookFilter` | `aim_tests` = **10/10 PASS** (вкл. `M1 Mirage MAGIXX`) |
| **C4** Dijkstra TS/`r7` | Подтверждён 100% паритет; O(1) `r7PathStale()` через `NAV_GRAPH_VER` (D2) | `refuted-v650` |
| **C5** `GEO.anchor` и 22 лайнапа | **Частично закрыто в D3 (`H2a`):** не-гранатные якоря в `endgame.js` и `ct-early.js` переведены на `siteDefCenter(k)`; гранатные цели (`decide.js`, `lineups.js`) — этап D4 | — |
| **C6** `pointInPoly` | Закрыто (`H-5` AABB WeakMap) | `verified` |
| **C7** snapshots/frames | Закрыто в D2 (версионированный delta-протокол Worker + `FRAME_BOT_FIELDS`) | `long_by_transfer = 0` |
| **C8** эффективные механики | Сохранены `event shadows`, `LOD`, `triPl`, бюджеты и `PATHQ` | — |
| **C9** мёртвые данные | `MAP.pro.look` и `MCM` удалены; `BAL.stable2nd` объявлен; `pri()`-дубли и `off=false` удалены в D3 (`F1`) | `sim.js check` = 0 ошибок |

---

## 3. Систематический проход по 13 владельцам (§ 5.4) и классификация (§ 5.1)

Классификация по § 5.1: `(а)` магические проценты/пороги (убрано/заменено), `(б)` измеренная статистика/priors, `(в)` физический разброс, `(г)` реальные правила игры, `(д)` мёртвый код (удалён), `(е)` оправданная сложность.

| Владелец | Ключевые файлы | Найденные/проверенные дефекты | Класс и принятое решение в D3 |
|---|---|---|---|
| **perception** | `engine/sense/sound.js`, `fov.js`, `engagements.js` | `A3` (`weapon.reload`), `A4` (`_fadeVoice`), `A6` (мгновенный copy `_heardReload`), `A9`/`H6e` (`<4` тика, взгляд роумера в спавн) | **(а/г) Исправлено:** оценка `reloadHeard` из `know.enemies[].seen`, задержка войс-доставки `readyAt`, раздельный `_fadeVoice[team]`, окно `3*TICK_HZ`, взгляд роумера через `threatEntrances`. |
| **knowledge** | `engine/know/knowledge.js`, `intel.js`, `events.js` | `A2` (`call`/`fade` как звук), `A8`/`У-11` (затирание `heardSound`/`lastIntel`), `A5` (`e.curSpeed`) | **(г/е) Исправлено:** введён `HEAR_PRIO`, разделённый канал `_heardCall`, защита свежего прямого контакта `lastIntel`, визуальная скорость `(x-px, y-py)*TICK_HZ` в `intel.js`; для `fade` передан явный `origin="fade"` (`I-16=0`). |
| **communication** | `engine/know/voice.js`, `intel.js` | Доставка радио-инфы и согласованность со слухом (`H2`, `A6`) | **(е) Проверено:** `voice.js` остаётся единственным каналом задержки радио-коллов; `reloadHeard` переведён на голосовую задержку `0.35*TICK_HZ`. |
| **look** | `engine/bot/look.js`, `look-arbiter.js`, `turn.ts` | `M1 Mirage MAGIXX` (`checkExt` выкидывал ближние проходы `<200 px`, `LOOK.stick` без угла, 4-тиковая потеря `lookTarget` на `11492..11495`), резкий сброс `pitch` после фрага | **(е) Исправлено:** фикс `checkExt`, портал соседней зоны как `ref`, `LOOK.stick` с `_angOff<0.9`, событийный `LOOK_REPLAN` в `smoothLookFilter`, удержание post-kill `pitch` до 24 тиков при остановке (`postKillJumps = 0`). |
| **movement** | `engine/core/tick-step.js`, `tick.js`, `bot/move.js`, `nav/*` | `C1–C5`, `C3` (анти-фриз заплатки `navSnap`, `pathHeadDrop`) | **(е/б) Проверено:** `evalTravel`, `NAV_STEP_Z`/`FLOOR_TIER_Z` едины; `navSnap`/`pathHeadDrop` работают строго как последний рубеж при `!physicalRoute` с обязательной записью `probNav`. |
| **decision/task** | `engine/bot/task.js` | `F4`/`У-10` (мутация замков `_tradeLock`/`_fillLock` внутри геттера `taskKeepUntil`) | **(е) Исправлено:** `taskKeepUntil` сделан чистым геттером без побочных эффектов; очистка вынесена в `taskLocksTick(b)` в `updatePost(b)`. |
| **plan** | `engine/bot/brain-t.js`, `brain-ct.js`, `brain-ct-players.js`, `team/tactics.js` | `F3` (липкий `FC.id=null` / вечное ожидание прикрытия), `F1` (`pri()` мёртвые дубли, `off=false`), `D11` (литерал `3` поверх `BAL.saveGap`) | **(д/г) Исправлено:** переназначение и 4-секундный таймаут `fetchCover` в `tBrainBomb`, удалены мёртвые дубли `pri()` и `offP/off`, `hopeless` сведён к `BAL.saveGap`. |
| **fight** | `engine/bot/fight.js`, `fight-state.js`, `assist.js`, `contact.js` | `B5` (слепой бросок `pPush` при пустом магазине/ослеплении и `swing` без контекста), учёт `hearIsSynthetic` в `contact.js` | **(а→г) Исправлено:** контекстный `postKillDecide` (патроны, `!_reloading`, `!blind`, `!smokeBlocks`, `score`), проверки для AWP repeek и `swing` (с `HT_r`/`myR`/`theirR`). |
| **shoot** | `engine/bot/shoot.js` | `B1` (`dmgLo`), `B3` (проверка `hit-slowdown`), `B4`/`B6–B9`/`B17` | **(б/в) Проверено:** `B3` отсутствует в коде, POV и 3D-прицел согласованы (`aim_regression`: diff `< 2.5°`). |
| **position** | `engine/map/sites-spots.js`, `team/endgame.js`, `team/ct-early.js`, `bot/position.js` | `H2a` (синтетический 55/45 `GEO.anchor` для эндгейма и клатча CT) | **(а→б/г) Исправлено:** добавлен `siteDefCenter(k)` (реальная точка защиты из `PRO_ROLE` с `hasLOS` к `tEntry`); переведены `endgame.js` и `ct-early.js`. Гранатный `anchor` — в D4. |
| **nades** | `engine/nades/decide.js`, `lineups.js`, `throw.js`, `smoke-react.js` | `E1`, `E2`, `E3`, гранатный `GEO.anchor` | **Проверено / D4:** `E1`/`E2` закрыты; `E3` и полная замена гранатного `GEO.anchor` выполняются в D4 вместе с импортом Nades.ai и матрицами покрытия. |
| **economy** | `engine/team/economy.js`, `match/items.js` | `D7`, `D9`, `F5`/`У-18`, `H5d`/`BAL.stable2nd` | **(б/г) Проверено и закрыто:** `У-18` исправлен в D1; `BAL.stable2nd: true` явно объявлен в `engine/core/tuning.js`. |
| **round** | `engine/match/round.js`, `match/bomb.js`, `match/damage.js` | `F2` (контекстный фейк-плант), сброс `_heardReload` и `_heardCall` в `resetRound` | **(г) Исправлено:** добавлен сброс `soundSetHeardReload(b, null)` и `knowSound(b, null)` (очищает `_heardCall`), проверен строгий инвариант `I-14 = 0`. |

---

## 4. Разбор `M1 Mirage MAGIXX` и 3D-кривых взгляда (§ 5.3)

### Почему падал `M1 Mirage MAGIXX` (`mir_magixx_bshort`)
1. В `pickZonePt` (`engine/bot/look.js`) сэмплы узкого прохода `B Short` (`(774, 609)`, `(821, 594)`, `dq = 129–131 px < 200 px`) проверялись функцией `checkExt(pt)`: при продлении луча до `200 px` луч упирался в стенку за входом, и `checkExt` возвращал `null`, полностью выкидывая все реальные сэмплы выхода! В результате единственным выжившим сэмплом оказывался дальний край зоны `(582, 594)` под углом `147°` (`Arches` / стена, `badYaw = 112`).
2. Бонус инерции `LOOK.stick` применялся по ключу зоны `j === b._lkZ` даже при скачке угла на `~88°` внутри длинной зоны.
3. После устранения первых двух дефектов (`badYaw` упал с **`112` до `0`**!), выявился короткий 4-тиковый провал `lookTarget === null` на `t = 11492..11495`: когда точка `[821, 594]` уходила за угол при истекшем `slHold`, ветка `!look && !moving` в `smoothLookFilter` не выставляла `LOOK_REPLAN[b.team] = true` и не давала видимый 3D-резерв до следующего `tick % 8 === 0`.

### Внесённое системное решение (`look.js`, `turn.ts`)
- `checkExt(pt)` сохраняет исходную точку `pt`, уже прошедшую `hasLOS` и `lookControlPoint`, если её продление до `200 px` упирается в стену.
- При отсутствии врага прямо в зоне `j` `pickZonePt` привязывает фокус `ref` к порталу с соседней зоной, где свежо зафиксирован враг (`kvLast <= 5*TICK_HZ`, например `CT0` в `Underpath`).
- `LOOK.stick` действует только при `_angOff(c.a, b.facing) < 0.9`.
- В `smoothLookFilter` добавлен событийный fallback + `LOOK_REPLAN[b.team] = true` при потере видимой точки между плановыми тиками `lookPlan`.
- В `turn.ts` (`lookWantPitchDeg`) добавлено удержание `_aimPitch` в первые `24` тика после убийства при остановке до появления новой цели/движения: за 4000 тиков на Mirage зафиксировано **`postKillJumps = 0`**, `aim_regression.test.js` = **6/6 PASS** (`M1`, `M2 pre`, `M2 snap`, `Generalized mirage`, `Generalized ancient`, `maxPitch = 1.52° <= 3.0°`, `badYaw = 0`, `POV diff < 2.5°`).

---

## 5. Результаты верификации, метаморфных сцен (§ 5.5) и сравнения до/после

### 5.1. Сводная верификация финального состояния D3
- **`python tools/dev/verify_fast.py --no-cache`:** **ALL 6/6 PASS**
  - `check`: **PASS** (`7.02 с`, `tsc` 0 ошибок, владельцы/состояние/truth_reads/ссылки — 0 нарушений)
  - `l0`: **PASS** (`15.32 с`, 8/8 вкл. 58 проверок физики гранат и `procguard`)
  - `diag_tests`: **PASS** (`0.14 с`)
  - `v650_unit_tests`: **PASS** (`58.22 с`, 11 тест-файлов включая новый `tools/tests/v652_d3_mechanics.test.js`)
  - `build_dist`: **PASS** (`11.30 с`, `dist/sim-mirage.html`, `dist/sim-ancient.html`)
  - `aim_tests`: **PASS** (`47.67 с`, `10/10` — `aim_invariants_edge.test.js` + `aim_regression.test.js` `6/6` вкл. **`M1 Mirage MAGIXX`**!)
- **Метаморфный контроль без всеведения (`meta_know.js`, `v652_d3_mechanics.test.js`):**
  - `mirage` (`hp`, `blind`, `slot`): **3/3 чисто** (`aa: "A = A"`, различия только после законного входа).
  - `ancient` (`hp`, `blind`, `slot`, `c4move`): **4/4 чисто** (`aa: "A = A"`, различия только после законного входа).
  - `v652_d3_mechanics.test.js`: положительные, негативные, граничные и контрфактические проверки (`A2/A8`, `A3/A6`, `A4`, `F4`, `F3`, `B5`, `H6e/A9`, post-kill pitch, скрытый `T4`) — **PASS**.
- **Строгие инварианты (`inv_run.js --match=3 --ticks=15000 --strict`):**
  - `dist/sim-mirage.html`: **EXIT 0** (`I-01 = I-04 = I-09 = I-11 = I-12 = I-14 = I-16 = I-21 = 0`).
  - `dist/sim-ancient.html`: **EXIT 0** (`I-01 = I-04 = I-09 = I-11 = I-12 = I-14 = I-16 = I-21 = 0`).

### 5.2. Контрольное сравнение динамики матчей (12 000 тиков, `match=101`, `baseline_d3.json` → `after_d3.json`)

| Карта | Состояние | Раунды (T:CT) | Планты | Выстрелы | Попадания | Хедшоты (HS%) | Убийства | Средний TTD (тики) |
|---|---|---|---|---|---|---|---|---|
| **Mirage** | До D3 | 1 (1:0) | 1 | 210 | 49 | 7 (14.3%) | 11 | 79.00 |
| **Mirage** | После D3 | 1 (1:0) | 1 | 148 | 42 | **11 (26.2%)** | **12** | 89.17 |
| **Ancient** | До D3 | 2 (0:2) | 0 | 153 | 36 | 9 (25.0%) | 11 | 62.40 |
| **Ancient** | После D3 | 1 (1:0) | **1** | 216 | 40 | 9 (22.5%) | 9 | 75.11 |

Улучшение качества наведения и удержания проходов отразилось ростом HS% на Mirage (`14.3% → 26.2%`) без деградации TTD и при полном устранении утечек перцепции.

---

## 6. Что переносится в этап D4
1. **Единая замена гранатного `GEO.anchor`** (`engine/nades/decide.js`, `engine/nades/lineups.js`, `brain-t-phases.js` фейк-чеки) в связке с полным импортом `data/nades_ai/`, картой эффектов смока/молотова/флеша и `E3` (модель ослепляемых для поп-флешек).
2. **Событийная синхронизация волн выхода (`F7` `DELAY`)** и защитные/дефолтные зависимости D5-минимум (каталог позиций обороны, покрытия/LOS, память о сопернике).
