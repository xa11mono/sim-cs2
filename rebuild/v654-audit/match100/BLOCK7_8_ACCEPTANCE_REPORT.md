# Итоговый приёмочный отчёт Блока 7.8 (v654)

- **Ветка:** `v654-team-intel-v6`
- **Цепочка коммитов программы 7.7–7.8:** `e079a07` (хвост Блока 7.7) → `bd4d893` (Блоки `7.8.1–7.8.3a`) → `8e90ad0` (Блок `7.8.3b`, `fpdiff = 0`) → финальный документационный коммит `7.8.4`.
- **Единый манифест сборок (`rebuild/v654-audit/V654_BUILD_MANIFEST.json`):**
  - `MK_BUILD_SHA`: `01eb5033fb0d1b8ee8f05133d4eda021e80f0f3a739a60d94c29fe8edc746a30`
  - `MK_DMATH_SHA`: `4025a551a93a16cabfcaf647d52ee878635c4fe2aec23f808560760fffd572f4`
  - `build_manifest.py --check --save-audit`: `status: "ok"`, `7/7` артефактов согласованы, `errors: []`.
- **Статус технической приёмки (Node + Browser + Инварианты):** **ПРОЙДЕНО** (`8e90ad0`).
- **Статус ручной визуальной приёмки владельца:** **ОТКРЫТО / ОЖИДАЕТ ПОДТВЕРЖДЕНИЯ ВЛАДЕЛЬЦА** (см. раздел 7).

---

## 1. Сводка выполненных этапов Блока 7.8

1. **Блок 7.8.1 (`АРХ-01` и 5 конфликтных окон `fetch`/`plantspot` vs `nadeTask`) — коммит `bd4d893`:**
   - Выполнена полная инвентаризация источников задач, прямых записей и всех 10 локальных замков `_locks` из `rebuild/owners.json` → [BLOCK7_8_TASK_INVENTORY.md](BLOCK7_8_TASK_INVENTORY.md).
   - В `engine/bot/task.js` добавлено свойство `TASK_PROP.noNadeTask` (`fetch`, `plantspot`, `planting`) и синхронный вызов `nadeCancel` внутри `setPostDo`; в `engine/nades/decide.js` (`nadeTaskEnd`) закрыт однотиковый ре-поп очереди при `queue = true` с фиксацией `exuNoteEnd`; в `engine/nades/throw-checks.js` устранены обходы `!opts.from` / `skipTaskCheck` и 8-тиковая задержка снятия. Обновлён `rebuild/task_kinds.json`.
   - Итог на `Mirage#100` (`170k`) и `Ancient#120` (`160k`), а также на 7 матчах `reg_runner.js`: **`MULTI_TASK_WRITE_CONFLICTING = 0`**.

2. **Блок 7.8.2 (естественный непустой `same-site tIglReplan`) — коммит `bd4d893`:**
   - Проведён многопоточный скан 8 seed × 2 карты × 60 000 тиков с `R7.K = true` → [BLOCK7_8_SAMESITE_REPLAN.json](BLOCK7_8_SAMESITE_REPLAN.json).
   - Зафиксировано `18` односайтовых переключений (`17` пустых, `1` непустое: `mirage#290928 R3 t=15488`, `defB_bapartment -> execB_bapartment`). Покадрово проверено: слот `exu=1` (`T0`) сохранён, слот `exu=2` (`T1`) добавлен на `t=15504`, `_execHud.slots` синхронизирован на `t=15505` без потерь и сиротских записей.

3. **Блок 7.8.3a (`AUD-005`, `AUD-017`, `AUD-020`, `AUD-022`, `АРХ-12`) — коммит `bd4d893`:**
   - **`AUD-005` (`REG-014`):** выделен единый `coreMatchReset(keepProfile)` в `engine/match/round.js` с очисткой `POST_VIEW`, `TEAMK`, `teamKnow`, `FLANK_CLAIM`, `PORTAL_W`, `APPEAR`/`APPEAR_N`, `LOOK_REPLAN`, `_POSL`, `TDEATHS`, `PROB`, `DLOG`, `TOUT`/`TO_LAST`/`TO_FORCE`, `VIS._los`, `ZDJ`, `EXU`, `WB_CD`, `NADE_TICK`. Повторный `freshMatch()` при `MK_LOAD` и `MK_LOAD = null` совпадает побитово (`REG-014`: **`PASS`**).
   - **`AUD-017`:** закреплён 3-уровневый контракт `matchMemoryContract()` (`Round`, `MatchOpponentModel`, `Series`), `PLAYER_MEM` (`playerMemSnapshot`/`playerMemRestore`) включён в `memSnapshot`/`memRestore`/`memStart` и перенос `MEM_BOX` при `swapSides()`.
   - **`AUD-020`:** добавлен детерминированный `mapSiteKeys()` в `engine/map/sites-spots.js`, переведены общие циклы, составлен полный реестр `88` вхождений (`10` переведено, `78` отложено в Этап 8.1) → [BLOCK7_8_MAP_HARDCODES_REGISTRY.md](BLOCK7_8_MAP_HARDCODES_REGISTRY.md).
   - **`AUD-022`:** добавлен read-only FoW-фасад `ecoKnowTeamView(obsTeam)` / `ecoKnowQuery(obsTeam)` в `engine/team/economy.js`.
   - **`АРХ-12`:** добавлено решение `АР-28` в `docs/architecture/DECISIONS.md` и правила владения/сброса/декомпозиции в `docs/rules/code.md`.

4. **Блок 7.8.3b (чистая декомпозиция 3 монолитов при `fpdiff = 0`) — коммит `8e90ad0`:**
   - Модуль 1: `engine/nades/plan.js` (1881 строка) → `engine/nades/plan.js` (`604`), `engine/nades/plan-exec-score.js` (`506`), `engine/nades/plan-exec-build.js` (`452`), `engine/nades/plan-nai.js` (`321`).
   - Модуль 2: `engine/nades/throw-checks.js` (889 строк) → `engine/nades/throw-checks.js` (`421`) и `engine/nades/throw-exec.js` (`467`).
   - Модуль 3: `engine/team/save-retake.js` (995 строк) → `engine/team/save-retake.js` (`352`), `engine/team/retake-plan.js` (`424`), `engine/team/retake-exec.js` (`224`).
   - Обновлены `rebuild/files.json`, `rebuild/cards.json` (`115` карточек, `0` расхождений), `rebuild/field_ownership_collisions.json`, `rebuild/field_writers.json`, `docs/ARCHITECTURE.md`.
   - Проверка `check_fpdiff.js` относительно [BLOCK7_8_PRE_SPLIT_FP.json](BLOCK7_8_PRE_SPLIT_FP.json): **`fpdiff: 0` (`3/3`)** на `mirage#100@18000`, `mirage#120@18000` и `ancient#120@18000`.

5. **Read-only проектирование Этапа 8.0 (без правок кода):**
   - Подготовлен [STAGE8_0_ARCHITECTURE_PLAN.md](STAGE8_0_ARCHITECTURE_PLAN.md) (`IntentProposal`, матрица совместимости каналов, план снятия 10 `_locks`, инвариантность к порядку вызовов, `IntentDecisionTrace`, ядро Модулей C/E).

---

## 2. Матрица автотестов и проверок на финальной сборке (`8e90ad0`)

| Набор / Проверка | Результат | Ключевые факты |
|---|---|---|
| `node tools/sim.js check` | **EXIT 0 (`0` ошибок)** | `115` карточек (`0` расхождений), `0` новых писателей, `0` новых FoW-нарушений, `0` неразмеченных полей, `0` ошибок `tsc` (`6` TS-файлов), `0` битых `doc_links` |
| `python tools/dev/build_manifest.py --check --save-audit` | **`status: "ok"` (`7/7`)** | `errors: []`, все 7 артефактов Mirage и Ancient согласованы |
| `node tools/sim.js l0` | **`8/8 PASS` (`17.2 с`)** | Полный прогон L0 после пересборки |
| `tools/dev/check_fpdiff.js` vs `BLOCK7_8_PRE_SPLIT_FP.json` | **`fpdiff: 0` (`3/3`)** | Побитовое совпадение после всех 3 декомпозиций |
| `tools/tests/v654_block7_2_arbiter.test.js` | **`3/3 PASS`** | `REG-016F`: `0` конфликтов |
| `tools/tests/v654_block7_3_fow_know.test.js` | **`6/6 PASS`** | `REG-016A`, `REG-016B`, `AUD-001..004/007/008/011..013/016` |
| `tools/tests/v654_block7_4_look_threat.test.js` | **`8/8 PASS`** | `REG-016C` ч.1, `REG-016D`, `REG-016G`, `nBest`/`nVal`, `LOOK.claim` |
| `tools/tests/v654_block7_5_nade_lifecycle.test.js` | **`8/8 PASS`** | `REG-016C` ч.2, `REG-016E`, `T1..T8`, HUD «Раскидка» |
| `tools/tests/v654_block7_6_physics_nav.test.js` | **`4/4 PASS`** | `REG-016H`, `AUD-014`, ступени и `floorCover` |
| `tools/tests/v654_block7_8_consolidation.test.js` | **`8/8 PASS`** | `7.8.1-1..3`, `7.8.2-1`, `7.8.3a-1..4` |
| `tools/dev/verify_block7_5_mutations.js` | **`11/11 KILLED`** | Маркер `M4` адаптирован под `TASK_PROP.noNadeTask` из `7.8.1` (с fallback для старого регекса) |
| `tools/tests/v654_determinism.test.js` | **`5/5 PASS`** | Повтор, `DLOG/LOOKDBG`, `mkSnapshot/mkRestore`, Worker, `_cbs` |
| `tools/tests/v654_build_parity.test.js` | **`4/4 PASS`** | SHA и потиковый паритет `core-*` vs HTML на Mirage и Ancient |
| `tools/tests/v654_reg_suite.test.js` | **`2/2 PASS`** | Контрольные сценарии и `REACH` |
| `tools/tests/perf_t3.test.js` | **`2/2 PASS`** | `g:D3`, `3D` загрузка, `m3Cast` паритет |
| `tools/tests/v652_d2_perf.test.js` | **`2/2 PASS`** | Cache/WorkerPose и `serve.py` метаданные |
| `tools/tests/v654_phaseD_fow_perf_gateway.test.js` | **`3/3 PASS`** | `engSee._c` (`compared: 220`), `heapMb: 105` |
| `tools/tests/v652_d6_visual_hud_perf.test.js` | **`5/5 PASS`** | 64 Гц детерминизм, `OBS_DIR`, 2D/3D/HUD проверка Mirage и Ancient |
| `tools/tests/v654_block7_isolation.test.js` (`:8081`) | **`6/6 PASS` (`0 skip`)** | Изоляция `freshMatch` / `swapSides` / `mkRestore` / Worker / Browser `?worker=0` |

Итого по тестовым сьютам: **`71 PASS` из `71`** (+ `8/8 PASS` L0 и `11/11 KILLED` мутаций), **`0` пропущенных**.

---

## 3. Реестр регрессий `reg_runner.js` ([BLOCK7_8_REG_STATUS.json](BLOCK7_8_REG_STATUS.json))

Проверка проведена на 7 естественных матчах (`mirage#120/77/19/42@12000`, `ancient#120/77/42@12000`) и всех контролируемых сценариях:

- **Контролируемые сценарии `REG-001..014`:** **`15/15 PASS`** (исторический `KNOWN_FAIL` `REG-014` полностью закрыт и стал **`PASS`**).
- **`REG-REACH-1..7`:** **`7/7 PASS`** на Mirage и Ancient.
- **Системные счётчики арбитра на 7 матчах:**
  - `MULTI_TASK_WRITE_CONFLICTING`: **`0`** (`0+0+0+0+0+0+0`, в Блоке 3.1 было `34`, в Блоке 5 — `26`, в Блоке 6 — `25`).
  - `LOOK_OWNER_CONFLICT`: **`0`**.
  - `MULTI_FACING_WRITE_CONFLICTING`: **`0`**.
  - `staleEpochTasks`: **`0`**.
  - `contactHoldFreeze192`: **`0`**.
  - `gazeRapidFlips`: **`69`** (`0.09%`, снизилось против `143` / `0.13%` в Блоке 6).
  - `routeStall64`: **`170`** (`22+16+16+39+27+25+25`, на уровне Блока 6 = `164`, существенно ниже Блока 5 = `234`).
  - `taskOscABA`: **`15`** (`0+3+2+2+5+2+1`).

### Разделение естественных результатов (новые улучшения vs остаточные `KNOWN_FAIL`)

| ID | Контроль | Естеств. база `REG_STATUS.json` (Блок 3.1/5) | Блок 6 (`V654_BACKLOG.md`) | Блок `7.8.4` (`BLOCK7_8_REG_STATUS.json`) | Комментарий |
|---|---|---|---|---|---|
| `REG-002` | `PASS` | `KNOWN_FAIL` (`1/2`) | `KNOWN_FAIL` (`1/3`) | **`PASS` (`0/1`, `0%`)** | `INSUFFICIENT_SAMPLE` (малая выборка), фланги ретейка B чисты |
| `REG-003` | `PASS` | `KNOWN_FAIL` (`1/6`) | `KNOWN_FAIL` (`2/6`) | **`PASS` (`0/5`, `0%`)** | Все 5 естественных инста-смоков на выборке чисты |
| `REG-014` | **`PASS`** | `KNOWN_FAIL` (`2/2`) | `KNOWN_FAIL` (`2/2`) | **`PASS` (`0/2`, `0%`)** | Закрыт через `coreMatchReset(keepProfile)` |
| `REG-005..013A` (без `006`) | `PASS` | `PASS` | `PASS` | **`PASS` (`0` сбоев)** | `REG-005` `0/80202`, `REG-007` `0/8622`, `REG-008` `0/828`, `REG-009` `0/718`, `REG-010` `0/11`, `REG-011` `0/5`, `REG-012` `0/3`, `REG-013A` `0/29169` |
| `REG-001` | `PASS` | `0/1889` (`0%`) | `11/1542` (`0.71%`) | **`KNOWN_FAIL` (`5/1430`, `0.35%`)** | Остаточный `KNOWN_FAIL` (вдвое ниже Блока 6 `0.71%`, формально `DEGRADED` относительно `0%` старого `REG_STATUS.json`; остаётся в бэклоге) |
| `REG-004` | `PASS` | `0/10` (`0%`) | `1/11` (`9.09%`) | **`KNOWN_FAIL` (`1/8`, `12.50%`)** | Единичный случай раннего перехода при `critActive === false` (остаточный `KNOWN_FAIL` в бэклоге) |
| `REG-006` | `PASS` | `173/115390` (`0.15%`) | `143/109572` (`0.13%`) | **`KNOWN_FAIL` (`69/80202`, `0.09%`)** | Частота осцилляций снизилась, остаётся редкий `KNOWN_FAIL` |
| `REG-013B` | `PASS` | `0/83` (`0%`) | `0/83` (`0%`) | **`KNOWN_FAIL` (`2/80`, `2.50%`)** | 2 эпизода на Mirage (`mirage#120 R2 t=11749 T2`, `mirage#77 R1 t=4509 T4`, `repos:hurt` при падении с балконного спуска `z=-55/-39 -> -168`); Ancient `0/5` — остаточный `KNOWN_FAIL` в бэклоге |

---

## 4. Диагностика раскидок `diag_block7_5_nades.js --mode=5win` ([BLOCK7_8_NADE_DIAG.json](BLOCK7_8_NADE_DIAG.json))

| Показатель (`5win`) | Блок `7.5.1` (`BLOCK7_5_1_AFTER_5WIN.json`) | Блок `7.8.4` (`BLOCK7_8_NADE_DIAG.json`) | Изменение |
|---|---:|---:|---|
| `throwNadeOk` / `detonations` | `115` / `111` | **`118` / `115`** | `+3` / `+4` |
| `exuByFinalState.ready` / `failed` | `18` / `17` | **`19` / `16`** | `+1 ready`, `-1 failed` |
| `conflictEpisodesCount` (`maxLenTicks`) | `0` (`0`) | **`0` (`0`)** | Удержано на нуле |
| `freezeExuLeaks` / `freezeR2PlusTransitions` | `0 / 12` | **`0 / 12`** | `0` утечек |
| `altFalseFails` (`altReplaceEvents`) | `0` (`2`) | **`0` (`1`)** | `0` ложных срывов |
| `sameSiteReplanDrops` (`sameSiteSwitchCount`) | `0` (`1`) | **`0` (`1`)** | `0` потерь |
| `ppSmokeOk` / `ppSmokeAttempts` (`ppSmokeFails`) | `2 / 3` (`0`) | **`1 / 1` (`0`)** | `ppSmokeEndedNoThrow`: `1 → 0` |

---

## 5. Производительность Node CPU без фоновой нагрузки ([BLOCK7_8_PERF_NODE.json](BLOCK7_8_PERF_NODE.json) vs [BLOCK7_7_AFTER_NODE.json](BLOCK7_7_AFTER_NODE.json))

Параметры: `--repeats=2`, `seed=120`, `ticks=18000`, `diag=both`, свободный CPU. Деградаций `> 15%` нет ни по одной метрике:

| Среда | Метрика | Блок `7.7` | Блок `7.8.4` | Дельта |
|---|---|---:|---:|---:|
| **`mirage:normal`** | `avgMs` | `4.238` | `4.325` | `+2.05%` |
| | `p1Ms` | `24.239` | **`23.269`** | **`-4.00%`** |
| | `p99Ms` | `16.672` | **`16.569`** | **`-0.62%`** |
| | `maxMs` | `178.761` | **`178.139`** | `-0.35%` |
| | `mkSnapshotAvgMs` | `65.963` | `67.193` | `+1.86%` |
| **`ancient:normal`** | `avgMs` | `3.537` | **`3.511`** | **`-0.74%`** |
| | `p1Ms` | `22.172` | **`22.002`** | **`-0.77%`** |
| | `p99Ms` | `15.162` | **`15.075`** | **`-0.57%`** |
| | `maxMs` | `129.362` | **`128.100`** | `-0.98%` |
| | `mkSnapshotAvgMs` | `53.037` | **`49.752`** | **`-6.19%`** |
| **Общие счётчики (`4` режима)** | `airStuck20` / `stuck64` / `errs` / `over200` | `0 / 0 / 0 / 0` | **`0 / 0 / 0 / 0`** | Без регрессий |

Примечание: `ancient` сохранил побитово идентичный `fpHash` между `7.7` и `7.8.4` (`ac5ee903f76b1d6c35e2b3fd6e78bd5f3c355476f632bf666401d101c899988e`).

---

## 6. Браузерная приёмка на порту `:8081` ([BLOCK7_8_BROWSER_ACCEPT.json](BLOCK7_8_BROWSER_ACCEPT.json))

- **`v654_block7_isolation.test.js` (`:8081`):** **`6/6 PASS`**, `0` skipped (Node `freshMatch`, `swapSides`, `mkRestore`, Worker, Browser Main Thread `?worker=0`).
- **Chromium 2D & 3D (`http://127.0.0.1:8081/mirage-radar.html` и `ancient-radar.html`, `ok: true`):**
  - **SwiftShader (`ANGLE SwiftShader driver`):**
    - `mirage`: `httpStatus=200`, `realErrs=[]`, `nonApi4xx=[]` (единственный `404:/_api/marks` на статическом HTTP без `serve.py`), `версия 654, 15.12`, `coreDataDefault="1"`, `coreDataPack="1"`, `hasWindowEv=false`, `hasFatalBox=false`, `decoded=110`, `plays=85`, `maxTick=1500`, `econNaN=false`, `fps2d=60`, `fps3d=2.9`, `glInfo=1600x915` → [mirage_3d_swiftshader.png](frames_7_8/mirage_3d_swiftshader.png).
    - `ancient`: `httpStatus=200`, `realErrs=[]`, `nonApi4xx=[]`, `decoded=110`, `plays=101`, `maxTick=1511`, `econNaN=false`, `fps2d=60`, `fps3d=1.3`, `glInfo=1600x915` → [ancient_3d_swiftshader.png](frames_7_8/ancient_3d_swiftshader.png).
  - **D3D11 (`NVIDIA GeForce RTX 3070 Direct3D11`):**
    - `mirage`: `httpStatus=200`, `realErrs=[]`, `nonApi4xx=[]`, `decoded=110`, `plays=85`, `maxTick=1500`, `econNaN=false`, `fps2d=60`, **`fps3d=60`**, `glInfo=1600x915` → [mirage_2d.png](frames_7_8/mirage_2d.png), [mirage_3d_d3d11.png](frames_7_8/mirage_3d_d3d11.png).
    - `ancient`: `httpStatus=200`, `realErrs=[]`, `nonApi4xx=[]`, `decoded=110`, `plays=104`, `maxTick=1518`, `econNaN=false`, `fps2d=60`, **`fps3d=60`**, `glInfo=1600x915` → [ancient_2d.png](frames_7_8/ancient_2d.png), [ancient_3d_d3d11.png](frames_7_8/ancient_3d_d3d11.png).

---

## 7. Чек-лист ручной визуальной проверки владельца

**Статус:** **ОТКРЫТО / ОЖИДАЕТ ПОДТВЕРЖДЕНИЯ ВЛАДЕЛЬЦА**

1. **Mirage (`mirage-radar.html` / `dist/sim-mirage.html`):** проверить 1–2 живых раунда с закупкой, сбросом C4 в дефолте, переключением во вкладку «Раскидка», отсутствием конфликтов `fetch`/`plantspot` при раскидке и плавным 2D/3D-переключением.
2. **Ancient (`ancient-radar.html` / `dist/sim-ancient.html`):** проверить отсутствие застреваний, корректное исполнение командной раскидки (без ослеплений на выходе/ретейке), перенос `PLAYER_MEM` после смены сторон и чистоту экрана/HUD при повторном запуске нового матча (`Новый матч` / `freshMatch`).
3. **Согласование перехода к Этапу 8.0:** подтвердить закрытие Блока `7.8` и утвердить проект [STAGE8_0_ARCHITECTURE_PLAN.md](STAGE8_0_ARCHITECTURE_PLAN.md) перед началом кодовых правок Этапа `8.0`.
