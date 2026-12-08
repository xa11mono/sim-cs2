# Отчёт по этапу D4 — Nades.ai, геометрия гранат, тактики и CT гипотезы (+ мин. зависимости D5)

- **Дата:** 08.12.2026
- **Ветка и worktree:** `v652-x20` (`C:\Projects\sim-cs2-v647a\scratch\v651-perf`)
- **Основание:** `docs/plans/SIM-CS2_ULTRA_X20_MASTER_PLAN.md` § 6 (D4) и § 7 (минимальные зависимости D5)

---

## 1. Минимальные зависимости D5 (§7 → D4) и закрытие `H2a`

### 1.1 Каталог позиций обороны (`DEF_POS_CATALOG`, `engine/map/sites-spots.js`)
- Добавлены `DEF_POS_CATALOG`, `defPosCatalog()`, `siteDefPositions()`, `siteDefSector()` и доработан `siteDefCenter(k)`: выбор валидированных 3D-позиций опорников по навмешу и LOS-проверкам, с поддержкой `crossWith` (кроссфайр-связок) и `fallbackId`.
- Полностью заменены боевые и гранатные обращения к синтетическому `GEO.anchor` (`H2a` закрыт в статусе `fixed-d4`) в:
  - `engine/nades/decide.js`
  - `engine/nades/lineups.js`
  - `engine/team/ct-setup.js`
  - `engine/team/ct-early.js`
  - `engine/bot/brain-ct-players.js`
  - `engine/bot/brain-t-phases.js`
- Совместимость с `tools/tests/portability_p3.test.js` и `tools/tests/roles_p2.test.js` сохранена (**4/4 PASS**).

### 1.2 Контекстная память соперника (`OPP_MEM`, `engine/team/tactics.js`, `ct-setup.js`, `round.js`)
- Реализована честная посторонняя память без всеведения:
  - константа затухания `OPP_MEM_DECAY = 0.82`;
  - API: `oppMemReset()`, `oppMemNewRound()`, `oppMemObserve()`, `oppMemRate()`, `oppMemExplain()`, `memSnapshot()`/`memRestore()`/`memStart()`;
  - дедупликация наблюдений в пределах одного раунда (`trials == 1`), отсутствие фейковых процентов в `oppMemExplain()`, сброс при смене сторон (`afterSwap.trials == 0`);
  - легальная фиксация по итогам раунда в `rememberRound()`, вызов `oppMemNewRound()` в `resetRound()`, мягкие модификаторы выбора в `chooseTactic()` и `chooseCtSetup()`.

### 1.3 Оценка геометрии и времени гранат (§6.7) и закрытие `E3`
- В `engine/nades/smoke.js`, `engine/bot/look-peek.js`, `engine/nades/decide.js`, `engine/nades/throw-checks.js`, `engine/nades/self.js` и `engine/match/damage.js` реализованы:
  - `smokeRemainingSec`, `sectorCoverageEval`, `flashTeammateRisk`, `mollyAreaEval`, `heAreaEval`.
- **Закрыт пункт `E3` (`fixed-d4`):** при планировании флеша «под пик» и в `assignNadeDo()` проверяются видимость цели и риск тяжёлого ослепления союзников (`flashTeammateRisk().severe`), а предупреждённые тиммейты выполняют превентивный отворот.

---

## 2. Интеграция базы `nades.ai` и физика бросков (`D4.1`)

### 2.1 Экспорт runtime-индексов (`tools/nades_ai/export_for_mapset.py`)
По данным валидированных отчётов `data/maps/mirage/_nades_ai_export_report.json` и `data/maps/ancient/_nades_ai_export_report.json`:

| Карта | Размер `nades_ai_index.json` | Лайнапы (всего → оставлено) | Движение (`moving`) | `pickup_only` | Отброшено (причины) | Комбо (всего → оставлено) | Отброшено комбо |
|---|---:|---:|---:|---:|---|---:|---|
| **Mirage** | `427 726` байт (`427.7 КБ`) | `537 → 502` | `157` | `3` | `tactical_miss: 25`, `tactical_blocked_los: 3`, `dedup_duplicate: 7` (итого `35`) | `154 → 154` | `0` |
| **Ancient** | `351 843` байт (`351.8 КБ`) | `546 → 501` | `196` | `0` | `tactical_miss: 41`, `tactical_blocked_los: 2`, `dedup_duplicate: 2` (итого `45`) | `107 → 106` | `fully_effective: 1` |

- `nades_ai_index.json` подключён в `src/mapset.py` и `tools/map/map_manifest.json` с сохранением контракта (`map_contract.py`).
- В `engine/nades/lineups.js`, `throw.js`, `throw-checks.js`, `flight.js` добавлены `NAI_AIM`, `naiIndex()`, `naiLineupsBy()`, `naiCombosBy()`, `naiLineupById()`, `naiBotCanThrow()`, поддержка разбега `naiRunup`, нормализация формата `nades-ai-normalized-v1.0` в `luNormalizeEntry()`.
- Оптимизирован динамический солвер `nadeSolve()` (`engine/nades/flight.js`), пересчитан `nadeguess.json` для Mirage и Ancient (`build.py`).
- Проверка физики: `node tools/tests/nade_physics_test.js` — **58/58 PASS** (`mirage: 92.3% <= 32u` (с отскоком `90.6%`), `ancient: 94.5% <= 32u` (с отскоком `92.3%`)).

---

## 3. Причинный планировщик атак, событийная синхронизация (`F7`) и CT гипотезы

- **Планировщик `execPlanBuild` / `execPlanScoreCombo` (`engine/nades/plan.js`, `exec-sync.js`):**
  - подбор полных и частичных вариантов комбо (`variant: "full"` / `"partial_*"`) с учётом доступной утилиты и экономики, ETA до точек броска и ролей;
  - очистка устаревших задач `comboId` в `exuTick()` при переколле/смене сайта (`leftoverA = 0`);
  - защита от отрыва носителя бомбы, игроков на позиции `plantspot` и поздних перебросов в середине `execute` (сохранён фикс `M2 Mirage MAGIXX t=10354`).
- **Закрыт пункт `F7` (`fixed-d4`):** статическая таблица `DELAY` в `engine/bot/brain-t-phases.js` заменена на событийную готовность `execRoleReady(b, tt)` по состоянию `EXU` и фактической готовности выхода.
- **Многогипотезная реакция CT (`engine/bot/brain-ct.js`, `contact.js`, `decide.js`):**
  - добавлена `ctUpdateHypotheses(K)` строго по легальным наблюдениям CT с анти-ping-pong гистерезисом (`2s`, порог `1.35x + 0.4`), интеграция в `ctBrainRotate(K)` и сохранение контр-утилити (`ctDelayNade`).
  - подтверждена **100% контрфактическая изоляция CT** (при одинаковых легальных входах CT решения идентичны при скрытых `exec A`, `fake B` и `rush B`).
- **Схемы состояния (`rebuild/state_classes.json`, `rebuild/field_writers.json`):** добавлены `g:DEF_POS_CATALOG`, `g:NAI_AIM`, `g:NAI_IDX`, `g:OPP_MEM_DECAY`, `g:OPP_MEM`, актуализирован `exuTick`, удалены 5 устаревших записей `b:*`.

---

## 4. Итоги верификации D4 и контрольный прогон 12 000 тиков

| Проверка | Команда / Область | Результат |
|---|---|---|
| Статический анализ + типы + границы | `node tools/sim.js check` | **PASS** (`0` ошибок, `tsc 6.0.2` 0 ошибок, `0` новых `truth_reads`/`field_writers`/`ui_boundary`) |
| Быстрый конвейер (`--no-cache`) | `python tools/dev/verify_fast.py --no-cache` | **PASS 6/6** (`check` 7.39s, `l0` 15.93s, `diag_tests` 0.14s, `v650_unit_tests` 57.88s вкл. `v652_d4_nades_tactics.test.js` D4.1–D4.3, `build_dist` 11.97s, `aim_tests` 49.34s 10/10 вкл. `M2 Mirage MAGIXX t=10354`) |
| Физика гранат на геометрии карт | `node tools/tests/nade_physics_test.js` | **PASS 58/58** (`Mirage 92.3% <=32u`, `Ancient 94.5% <=32u`) |
| Инварианты 15 000 тиков (`--strict`) | `node tools/measure/inv_run.js dist/sim-{mirage,ancient}.html --match=3 --ticks=15000 --strict` | **EXIT 0** на обеих картах (`I-01 = I-04 = I-14 = I-21 = 0`) |
| Метаморфная изоляция знаний | `node tools/rebuild/meta_know.js dist/core-{mirage,ancient}.js` | **6/6 годных пар чисто** (`mirage hp`, `ancient hp`, `ancient blind`, `mirage blind`, `mirage slot`, `mirage c4move --probe`; `aa: A = A`, `diff: []`, 0 утечек) |

### Контрольный прогон 12 000 тиков (`match=3`, `scratch/d4_work/after_d4.json` vs `scratch/d3_work/after_d3.json`)

| Карта | Время 12k (D3 → D4) | Раунды / Пленты | Kills / Shots / Hits / HS | `hsPct` (D3 → D4) | Гранаты T (`smoke/flash/he/molly`) | Гранаты CT (`smoke/flash/he/inc`) | `nadeSolve` (`count`, p50 / p95 / max мс) | `prob.stall` / `stuckBotTicks` |
|---|---:|---:|---:|---:|---|---|---|---:|
| **Mirage** | `67 996 → 32 023` мс (`−52.9%`) | `1` / `0` (`CT 1:0`) | `11` / `120` / `12` / `4` | `26.2% → 33.3%` | `3 / 1 / 0 / 0` | `3 / 2 / 0 / 0` | `35` (`12.14 / 39.51 / 96.05`) | `0` / `0` |
| **Ancient** | `99 879 → 28 586` мс (`−71.4%`) | `2` / `2` (`T 2:0`) | `15` / `120` / `31` / `7` | `22.5% → 22.6%` | `4 / 1 / 0 / 1` | `2 / 1 / 1 / 0` | `17` (`15.77 / 93.77 / 93.77`) | `0` / `0` |

- Общее число брошенных гранат строго укладывается в ориентиры `MAP.pro.nadesBy` (отсутствует гранатный спам).
- За счёт индекса `nades.ai` и оптимизации `nadeSolve()` время 12k-прогона на Node ускорилось в **2.1–3.5×** при нуле застреваний (`prob.stall = 0`, `stuckBotTicks = 0`).

---

## 5. Закрытие пунктов `MECHANICS_REGISTRY.json` в D4
- `E3`: `deferred-d4` → **`fixed-d4`** (модель ослепляемых союзников `flashTeammateRisk` + LOS цели + превентивный отворот).
- `F7`: `calibrated-keep` → **`fixed-d4`** (замена `DELAY` на событийную готовность `execRoleReady`).
- `H2a`: `fixed-d3` → **`fixed-d4`** (полная замена оставшихся гранатных и боевых ссылок `GEO.anchor` на `DEF_POS_CATALOG` / `siteDefCenter`).
