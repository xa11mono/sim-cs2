# Итоговый отчёт по реализации Блока 7.5: жизненный цикл командных раскидок, `EXU`, арбитр задач и HUD «Раскидка»

- **Ветка:** `v654-team-intel-v6`
- **Базовый коммит аудита (BEFORE):** `5d615ff79c47466efcdd40f959fb9e70f3410572` (`v654 Block 7.4.2`)
- **Аудитный документ-источник:** `rebuild/v654-audit/match100/BLOCK7_5_NADE_LIFECYCLE_AUDIT.md` (не изменялся)
- **Сопутствующий read-only отчёт 7.7:** `rebuild/v654-audit/match100/BLOCK7_7_PERF_READONLY_BASELINE.md`

---

## 1. Реализованные изменения по шести направлениям Блока 7.5

1. **`REG-016C` ч.2 (`AUD-005` ч.2) — межраундовая чистота `EXU` и инвариантность снимков/HUD:**
   - В `engine/nades/exec-sync.js` добавлены `exuRoundReset()` (вызывается из `resetNades()` в `engine/nades/decide.js`, который вызывается из `resetRound()` в `engine/match/round.js`), `exuReadOnly()` и поддержка восстановления состояния в `mkSnapshot`/`mkRestore` (в т.ч. через чистый режим чтения HUD).
   - Убраны утечки записей предыдущего раунда во `freeze` R2+ и при смене сторон (`swapSides` / `freshMatch`).

2. **`REG-016E` — замена на альтернативный лайнап без ложного `exuFail`:**
   - В `engine/nades/exec-sync.js` добавлена `exuNoteAltReplace()` (с иммутабельным обновлением записи `EXU.items` через `Object.assign`, соблюдая контракт `owned_fields`).
   - В `engine/nades/throw-checks.js` реализован режим `replaceCurrent` в `assignNadeDo()` и двухэтапная замена перед `nadeTaskEnd`: `EXU.item` сохраняет жизненный цикл и не получает ложный `failed` `"замена на альтернативный лайнап"`; корректно обрабатываются отказ замены, двойная замена, потеря исполнителя и отсутствие двойного резервирования.

3. **Односайтовое переключение `tIglReplan` (`default -> exec/split`) и защита `_comboHist`:**
   - В `engine/nades/plan.js` добавлена `execReconcileSameSiteTactic()`, подключённая в `execPlanBuild()` и `tIglReplan()` (`engine/team/igl.js`). При смене плана в пределах того же сайта/эпохи совместимые и уже летящие/готовые слоты сохраняются, несовместимые отменяются явно через `exuCancelItem()`, ключи слотов (`uid` + `tacId`) остаются уникальными, `_execPlan.slots` не сбрасывается в `[]` при живых `EXU.items`. При смене сайта `tSetSite()` очищает `b.nadeQueue` и переводит старые слоты в `void`.
   - В `engine/team/tactics.js` (`mergeCnt()`) исправлен итератор, пропускающий массивы, чтобы не повреждать `_comboHist` (`{n:NaN,...}`), и добавлена защита `Array.isArray(rawHist)` в `execPickInitialCombo()` (`engine/nades/plan.js`), предотвращающая `TypeError: cHist.filter` при переходе между матчами (воспроизведено при аудите `Ancient#120 -> #121`).

4. **Разрешение конфликтов `plantspot` / `fetch` vs `lineup:exec` и устранение регрессии `REG-016F`:**
   - В `engine/bot/brain-t-phases.js` (`execRoleReady`) добавлено удержание старта планта для `carrier`/`igl`, пока не завершена назначенная командная граната при `!plantUrgent`.
   - В `engine/nades/throw-checks.js` (`updateNadeTask1`, `updateNadeTasks`) реализована немедленная передача или снятие отложенной задачи гранаты при доминирующих `plantspot`/`fetch`/`blockingTask` без многосотентикового зависания конфликта; добавлен контроль `exuTaskGone`.
   - В `engine/nades/exec-sync.js` (`exuBackup`, `exuTick`, `exuReassign`) добавлена проверка `roundState === "live"`, занятости получателя и фиксация `prevOwner`.
   - **Исправление регрессии `REG-016F` (`Ancient#120 t=2867 T4`):** завершение `smokeWait` в `smokeEdgeTick()` (`engine/team/endgame.js`) больше не восстанавливает устаревший `W.want` до прохода `tBrain(); ctBrain();`, а возвращает список `restores` для функции `smokeEdgeRestore(smRestores)`, вызываемой в `engine/bot/contact.js` сразу после `tBrain(); ctBrain();` (с проверкой `planEpoch` для `epochBound` задач). Это устранило тройную запись задачи за тик (`clearPost -> setPost(stageB:Dark) -> setPost(stageB:T Lower)`).

5. **Пост-плант смоки `"пост-плант: отрезать подход CT"` и разделение с execute-раскидкой:**
   - В `engine/nades/decide.js` (`tPostplantImprovSmoke`) добавлена предпроверка `postplantSmokeFeasible()` до вызова `assignNade` (учёт тактической необходимости, точной 3D-проверки `nadeTallWall`, неквантованного `nadeSolve`/`nadeAimLimit`, кулдаун повтора `tick + 48` и запись обоснованного отказа в статистику вместо серии срывов `"навесом не ложится"`).
   - В `engine/nades/exec-sync.js` (`exuIsExec`) исключены слоты `postplant_delay` (`T.pp.*`).

6. **HUD «Раскидка» и снимок ядра `teamTac.T._execHud`:**
   - В `engine/nades/exec-sync.js` (`exuBuildHudSnapshot`) и `engine/team/tactics.js` (`chooseTactic`) формируется единое состояние `_execHud` с расчётным временем выхода, фазой, статусом задержки/отмены и актуальными слотами `EXU.items` + `_execPlan.slots`.
   - В `view/hud/killfeed.js` (`ecBuildTacticState`, `ecFmtRoundClock`) и `view/page/style.html` (`.ec-cexec`, `.ec-cdet`, `.ec-cst.cancel`) реализован строго read-only интерфейс с таймером формата `M:SS` (идентично верхнему таймеру раунда), динамическим обновлением при задержке/смене плана, очисткой во `freeze` и отображением слотов даже при пустом `ep.slots`.

---

## 2. Сравнительные замеры BEFORE (`5d615ff`) vs AFTER (Блок 7.5)

Все прогоны снимались строго последовательно в Node без запущенного браузера единым инструментом `tools/dev/diag_block7_5_nades.js`.

### 2.1. Пять контрольных окон (`--mode=5win`)

Окна: `Mirage#100 (30500т)`, `Mirage#77 (15000т)`, `Mirage#120 (15000т)`, `Ancient#120 (20000т)`, `Ancient#77 (15000т)`. Все 5 окон ограничены `maxTicks` (незавершённые матчи).

| Показатель (знаменатель указан явно) | BEFORE (`5d615ff`) | AFTER (Блок 7.5) | Комментарий / сдвиг |
|---|---:|---:|---|
| Завершённых раундов / переходов `freeze R2+` | `11` / `11` | `13` / `13` | Сдвиг темпа после фиксов арбитра и раскидок |
| Утечки `EXU` во `freeze R2+` (`freezeExuLeaks / transitions`) | **`11 / 11`** (`100%`) | **`0 / 13`** (`0%`) | Полное устранение (`REG-016C`) |
| `throwNade` вызовов / успешных бросков (`ok`) / детонаций | `609` / `110` / `105` | `468` / `119` / `115` | Меньше холостых попыток (`-23%`), больше реальных бросков (`+8.2%`) |
| `EXU.items` всего (`ready` / `failed` / `void` / `flying` / `assigned`) | `32` (`12`/`18`/`1`/`1`/`0`) | `36` (`9`/`13`/`11`/`1`/`2`) | Снижение финальных провалов (`18 -> 13`), явный перевод отмен/переплана в `void` (`1 -> 11`) |
| Ложные `exuFail` при замене на альт-лайнап (`altFalseFails`) | **`2`** (`Mirage#100`, `Ancient#77`) | **`0`** | Полное устранение (`REG-016E`) |
| Односайтовые переключения / сбросы `_execPlan` (`sameSiteSwitch / Drops`) | `4` / `0` | `2` / `0` | `0` потерь при согласовании |
| Конфликты задач (`episodes / maxLenTicks`) | `2` / **`503` т** (`Mirage#120 R2 T3`, `Mirage#100` `96` т) | `1` / **`1` т** (`Mirage#100`) | Затяжные конфликты (96т / 503т) сведены к мгновенному `1`-тиковому переключению |
| Пост-плант смоки (`attempts / fails / declined`) | `5` / **`6`** (`4/4` на `Mirage#100`: `«навесом не ложится»`) / `0` | `0` / **`0`** / `0` | Устранена серия срывов; в изменённой траектории 5win пост-плант смок не потребовался (доп. проверка в fullmatch и `T5`) |

### 2.2. Полные матчи до `matchover` (`--mode=full --ticks=260000`)

Оба окна завершены естественно (`finishedMatch: true`):
- `Mirage#100`: BEFORE `138469` т, `18` раундов (`CT 13:5 T`); AFTER `140693` т, `17` раундов (`CT 13:4 T`).
- `Ancient#120`: BEFORE `143461` т, `17` раундов (`CT 4:13 T`); AFTER `132461` т, `20` раундов (`CT 7:13 T`).

| Показатель | Mirage BEFORE | Mirage AFTER | Ancient BEFORE | Ancient AFTER | Итого BEFORE | Итого AFTER |
|---|---:|---:|---:|---:|---:|---:|
| Переходы `freeze R2+` / утечки `EXU` | `17` / **`17`** | `16` / **`0`** | `16` / **`16`** | `19` / **`0`** | `33` / **`33`** | `35` / **`0`** |
| Успешных бросков / детонаций | — | — | — | — | `357` / `353` | `395` / `389` |
| `EXU.items` (`ready` / `failed` / `void` / прочие) | `64` (`21`/`40`/`3`/`0`) | `59` (`22`/`31`/`6`/`0`) | `51` (`18`/`30`/`3`/`0`) | `56` (`22`/`19`/`12`/`3`) | `115` (`39`/`70`/`6`/`0`) | `115` (`44`/`50`/`18`/`3`) |
| `combos` (`full` / `partial` / `failed` / `cancelled`) | — | — | — | — | `45` (`3`/`16`/`6`/`2`) | `62` (`7`/`19`/`5`/`1`) |
| Ложные `exuFail` альт-лайнапа (`altFalseFails`) | **`13`** | **`0`** | **`3`** | **`0`** | **`16`** | **`0`** |
| Натуральных замен на альт-лайнап (`altReplaceEvents`) | `0` | **`2`** | `0` | **`1`** | `0` | **`3`** |
| Односайтовые переключения / сбросы | `7` / `0` | `3` / `0` | `4` / `0` | `4` / `0` | `11` / `0` | `7` / `0` |
| Конфликты задач (`episodes / maxLenTicks`) | `2` / **`438` т** | `1` / **`1` т** | `3` / **`735` т** | `1` / **`8` т** | `5` / **`735` т** | `2` / **`8` т** |
| Пост-плант смоки (`attempts / ok / fails / declined`) | `8` / `1` / **`8`** | `2` / `0` / **`0`** / `0` | `3` / `1` / **`1`** | `0` / `0` / **`0`** / **`1`** | `11` / `2` / **`9`** / `0` | `2` / `0` / **`0`** / **`1`** |

*(Примечание по `failByCause` в fullmatch `Mirage#100` AFTER: сохранился `1` случай причины `"навесом не ложится"` в обычном раундовом слоте (не пост-плант, `ppSmokeFails === 0`), а также `15` отказов замены альт-лайнапа `"альтернативный лайнап отклонён: отсюда уже не долетела"` — это честная остановка замены с позиции, откуда альт-лайнап физически не долетает, вместо прежнего ложного `"замена на альтернативный лайнап"`.)*

### 2.3. Дополнительные независимые сиды (`BLOCK7_5_AFTER_EXTRA_SEEDS.json`, по `18000` тиков)

- `Mirage#101` (`CT 2:1 T`, `3` завершённых раунда, `3` `freeze R2+`): `freezeExuLeaks = 0`, `altFalseFails = 0`, `conflictEpisodes = 0`, `ppSmokeAttempts = 1`, `ppSmokeFails = 0`.
- `Ancient#101` (`CT 1:1 T`, `2` завершённых раунда, `2` `freeze R2+`): `freezeExuLeaks = 0`, `altFalseFails = 0`, `sameSiteSwitchCount = 1`, `sameSiteReplanDrops = 0`, `conflictEpisodes = 0`, `ppSmokeFails = 0`.

### 2.4. Разбор расхождения счётчиков `failEventsTotal` vs `finalFailedItems`

В диагностике различие между `failEventsTotal` и `finalFailedItems` (`21` vs `13` в AFTER `5win`, `69` vs `50` в AFTER `fullmatch`) обусловлено двумя легитимными сценариями жизненного цикла одного и того же `EXU.item`:
1. **Переназначение и восстановление (`exuReassign` -> `ready`/`void`):** слот получает событие `failed` (например, `контакт с врагом` или `перебито задачей fetch`), после чего `exuReassign` передаёт его свободному напарнику (в т.ч. `Ancient#120 R3 id=2` и `R17 id=1`, где переназначенная граната затем успешно долетела до `effect_active` / `ready`!).
2. **Закрытие/отмена в `void` после более раннего `failed`:** при смене сайта или завершении раунда ранее сорвавшийся слот переводится в конечное состояние `void`, поэтому событие `failed` в истории остаётся, а финальное состояние элемента уже не `failed`.

---

## 3. Верификация тестами, мутационной проверкой и Playwright

1. **Статическая проверка и целостность сборки:**
   - `node tools/sim.js check` — `0` ошибок (`owned_fields`: 104 поля, 0 записей в обход; `truth_reads`: 0 новых; `typecheck`: 0 ошибок; `doc_links`: 0).
   - Пересобраны все 7 артефактов (`dist/core-mirage.js`, `dist/core-ancient.js`, `dist/sim-mirage.html`, `dist/sim-ancient.html`, `dist/sim.html`, `mirage-radar.html`, `ancient-radar.html`) + `python tools/dev/build_manifest.py --check --save-audit` (`status: "ok"`).
   - `node tools/sim.js l0` — **`8/8 PASS`** (`17.1 с`).

2. **Целевые тесты Блока 7.5 + регрессия арбитра (`9/9 PASS`):**
   - `tools/tests/v654_block7_5_nade_lifecycle.test.js` (было `6/6 RED` на `5d615ff`, стало **`6/6 PASS`**: `T1`..`T6`, включая контролируемые A/B сценарии `REG-016C/E`, `tIglReplan` `Ancient#100`/`#77`, `Mirage#120 R2 T3` + контролируемый конфликт `plantspot`/`fetch`, `Mirage#100` пост-плант с позитивным контролем и read-only проверку HUD `M:SS`).
   - `tools/tests/v654_block7_2_arbiter.test.js` (**`3/3 PASS`**, включая `REG-016F`: `conflicting === 0` на `Mirage#100` 30500т и `Ancient#120` 6000т после исправления `smokeEdgeRestore`).

3. **Мутационная проверка (`tools/dev/verify_block7_5_mutations.js`, `5/5 KILLED`):**
   - `M1_REG016C_FREEZE_EXU_LEAK`: `killed: true` (`items: 1` во freeze R2).
   - `M2_REG016E_ALT_LINEUP_FALSE_FAIL`: `killed: true` (`altFails: 3`).
   - `M3_SAME_SITE_REPLAN_DROP`: `killed: true` (`keyMismatchAfterRec: true`, `b1ExuKeptInEp: false`).
   - `M4_PLANT_LINEUP_CONFLICT`: `killed: true` (`bPost: "plantspot"`, `bTaskStillActive: true`).
   - `M5_POSTPLANT_LOB_FAIL`: `killed: true` (`ppLobFails: 1`).

4. **Смежные регрессии, детерминизм и оверхед `simEvOn`:**
   - Сьюты `v654_block7_3_fow_know`, `v654_block7_4_look_threat`, `v654_block7_6_physics_nav`, `v654_block7_isolation`, `v654_determinism`, `v654_build_parity`, `v654_reg_suite`: **`34 PASS`, `0 FAIL`, `1 SKIP`** (штатный пропуск `Browser Main Thread (?worker=0)` в `v654_block7_isolation.test.js` без внешнего сервера на `:8081`; Worker-тест прошёл).
   - Паритет `simEvOn` (`diag_block7_5_nades.js --mode=parity`, `Mirage#100` 15k тиков): `parityMatch: true`. Замер оверхеда (10k тиков): `noSubsMs = 96569`, `withSubsMs = 95661` (`-0.94%`, в пределах шума).

5. **Playwright HUD Proof (`tools/page/v654_block7_5_hud_proof.js`, порт `18085`, `worker=1`):**
   - Отчёт `rebuild/v654-audit/match100/BLOCK7_5_HUD_PROOF.json` и скриншоты в `rebuild/v654-audit/match100/shots_block7_5/` на Mirage и Ancient подтверждают:
     - Отображение расчётного таймера формата `M:SS` (`Выход по таймеру: 1:07`, `0:54 · дефолт`), динамический сдвиг с причиной при задержке (`Выход отложен: 1:06 · готовим смоки комбо` -> `0:59`), обновление счётчика `0/2 -> 1/4 -> 4/5` и статусов слотов (`Закупка`, `План`, `Подготовка`, `Назначена`, `Брошена`, `Эффект`, `Ожидание`, `Срыв` с усечённой причиной в `.ec-cdet`).
     - На `ancient_05_r2_freeze_clean.png` (раунд 2, `0:14`, тик 3589) HUD показывает свежую тактику `Сплит A (мейн + донат)`, `0/2` и только `Закупка` / `Без гранат` / `Entry` без утечек из R1 и без `NaN`/`undefined`.
   - Честная оговорка: в режиме `?worker=1` прямая выборка `teamTac.T._execHud` со страницы недоступна (`null`, т.к. движок в Web Worker — паритет `_execHud` с DOM подтверждён в юнит-тесте `T1`/`T6` и `T1`), а на обеих картах в консоли зафиксирован 1 сторонний `404 Not Found` при `0` `pageerror`.

---

## 4. Read-Only диагностика производительности для Блока 7.7

После полной приёмки Блока 7.5 выполнен read-only базовый замер без каких-либо оптимизаций под 7.7 (`BLOCK7_7_PERF_READONLY_BASELINE.md`):
- **Node (`18000` т, `seed=120`):** Mirage `avg 4.243 мс`, `p99 17.49 мс`, `max 117.388 мс`, `mkSnapshot 110.17 мс`; Ancient `avg 3.958 мс`, `p99 15.769 мс`, `max 124.076 мс`, `mkSnapshot 62.662 мс`; `airStuck20 = 0`, `stuck64 = 0`, `errs = 0`.
- **Browser & GPU (`perf_browser_audit.js` + `WEBGL_debug_renderer_info`):** дефолтный headless запускает `SwiftShader` (`worker-3d` `3.9–4.9 FPS`, пауза `10149.6 мс` на Ancient), тогда как явный `--use-angle=d3d11 --ignore-gpu-blocklist` задействует `NVIDIA GeForce RTX 3070` (`worker-3d` `67.4 / 70.8 avg FPS`, `1% Low 53.7 / 59.5 FPS`, `over50 = 0`). Реальными целями Блока 7.7 остаются просадки `main-2d` (`low01Fps 7.1–8.0`, `maxWorkMs 108 мс`), `staleTickPct 16.5%–19.9%` в Worker-режимах, тяжёлые пики `tBrainMs`/`ctBrainMs`/`buildWaypointPath`/`hasLOS` и асинхронный `d3BuildShadow()`.
