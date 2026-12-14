# Итоговый приёмочный отчёт Блока 7.5.1 (жизненный цикл раскидок, достоверность EXU/диагностики и HUD «Раскидка»)

- **Ветка:** `v654-team-intel-v6`
- **Базовый аудит / отправные версии:** `5d615ff` (baseline 7.5) → `3178eeb` (предварительная реализация 7.5) → текущее состояние Блока `7.5.1` (доводка и приёмка).
- **Утверждённый порядок программы:** `7.2 → 7.6 → 7.3 → 7.4 → 7.5 (7.5.1) → 7.7 → 7.8`.

---

## 1. Ключевые исправления Блока 7.5.1

1. **Строгая семантика `full` vs `reduced_ok` и единый ключ комбинации `(round, comboId, site, epoch)`**
   - `engine/nades/plan.js` (`execComboSlotMeta`, `execPickInitialCombo`, `execPlanScoreCombo`, `execReconcileSameSiteTactic`, `execPlanBuild`) и `engine/nades/exec-sync.js` (`exuBuildHudSnapshot`): сохранены метаданные `catalogSlots`, `requiredSlots`, `optionalSlots`, `variant`, `planEpoch`; на элементах `EXU.items` фиксируются `planEpoch` и `tacId`.
   - `tools/dev/diag_block7_5_nades.js`: ключ комбинации унифицирован как `round + ":" + epoch + ":" + site + ":" + comboId`, статус `outcome = "full"` выставляется **только** при `variant === "full"` и `readyCount >= catalogSlots`, а полное исполнение урезанного по ресурсам состава выделено в самостоятельный исход `outcome = "reduced_ok"`.
   - Зафиксирован перекол через сравнительный скрипт `tools/dev/recalc_block7_5_compare.js`, пересчитавший по единой методике наборы `5d615ff`, `3178eeb` и `7.5.1`.

2. **Разделение аннулирования (`voided`) и жизненного цикла исполнения (`state`)**
   - `engine/nades/exec-sync.js` (`exuMarkVoid(it, why)`): перекол / смена сайта больше не затирает терминальные статусы `ready` / `failed` / `cancelled` / `flying` / `forming` на искусственный `"void"`. Поля `voided = true`, `voidAt`, `voidWhy`, `prevStateBeforeVoid` ведутся раздельно; в `cancelled` переводятся только ещё не брошенные `assigned`, а уже запущенные `forming && voided` гранаты корректно дорабатывают свой физический цикл в `exuTick()`.
   - В `FULLMATCH` `7.5.1`: `exuVoidedTotal = 15` (`prevStateBeforeVoid`: `ready: 4`, `failed: 6`, `assigned: 5`), при этом `finalState = "void"` больше не используется (`0`).

3. **Пост-плант смоки (`postplantSmokeFeasible`, `tPostplantImprovSmoke`) и счётчики отклонений**
   - `engine/nades/decide.js`: убрана лазейка `if (hasLOS === true) return true;`, в `nadeSolve` передаётся фактическая скорость `nadeBotVel(smb)`, добавлены проверки `nadeBudgetLeft` и `NADE_TICK.cut`. Преблокировка `ppSmokeTry = tick + 4*TICK_HZ` ставится на попытку, а полный 16-секундный кулдаун `nadeFlags.ppSmoke` (`engine/nades/throw.js`) — только при фактическом броске (`throwNadeDo`).
   - В `resetNades()` через `simEvIn("resetNades", [{ round, ppSmokeDeclined }])` передаётся аккумулируемый за матч счётчик отклонённых предпроверок `ppSmokeDeclinedTotal` (`4518` за 46 раундов `FULLMATCH` / `98.22` за раунд, `0` скрытых провалов до `assignNade`).
   - В `tools/dev/diag_block7_5_nades.js` добавлена защита `ppPrevSeen` в обработчиках `throwNade` и `nadeTaskEnd` для точного учёта задач, созданных и завершившихся в одном и том же тике.

4. **Устранение остаточных причин срыва, защита срочного планта и `REG-016F`**
   - `engine/nades/throw-checks.js` (`nadeFailedHere`): проверка отказа идёт по `opts.from` (радиус `16px`), а не по текущим `(b.x, b.y)` (устраняет ложное тиражирование отказа, когда бот шёл в другую точку `from`); `throw.js`: `retryD` масштабируется на `posTolPx` для проверенных `from`-лайнапов.
   - `engine/nades/exec-sync.js` (`exuLanded`): добавлен допуск `airFlashOk` для воздушных флешек с одинакового этажа при `hasLOS` к цели, устранивший ложные срывы поп-флешек `"другой этаж"`.
   - `engine/nades/plan.js` (`tCarrierPlantUrgent`): носителю C4 при срочном планте (`carrier.hasBomb`) не назначаются новые гранаты комбо (`carrier` передаётся явно из вызывающих слоёв, соблюдая правила `truth_known.json`).
   - Закрыты 2 новых однотиковых конфликта `REG-016F` после сдвига траекторий:
     - `engine/team/lurker.js`: сохраняется `wasProbe` до `setPost("probe" + key)` для исключения мгновенной очистки в тот же тик (`t=20136`);
     - `engine/bot/task.js` (`allowRlSameTick`) + `engine/bot/assist.js` (`needRlCover` retry на `t0 + 1` без дублирования `hashRand`): исключена перезапись свежей задачи `repos:rlcover` на `t0 === tick` (`t=8225`);
     - `engine/bot/fight-state.js` (`killMoveCover`): фильтрация `!spotTaken(sh, q)` и `if (sh._task && sh._task.t0 === tick) break;` (`t=18365`).
     - Итог проверки в `v654_block7_2_arbiter.test.js`: `conflicting === 0` на `Mirage#100` (`30500` т) и `Ancient#120` (`6000` т).

5. **UI / HUD «Раскидка»**
   - `view/hud/killfeed.js` и `view/page/style.html`: добавлены полные подсказки `title`, `data-full-detail` и раскрытие усечённого `.ec-cdet` при `:hover` / `:focus` / `:active` (`white-space: normal; overflow: visible`), а также бейдж адаптированного состава `.ec-cbadge` (`адапт. N/M`), когда `totalN < catalogSlots`.

---

## 2. Единое сопоставление по картам (`Mirage` и `Ancient` раздельно)

Данные получены единым пересчётом `tools/dev/recalc_block7_5_compare.js` (`BLOCK7_5_1_COMPARE_SUMMARY.json`) на основе естественных прогонов без принудительного управления ботами (`5win`: 5 окон по сценарию `diag_block7_5_nades.js`, `fullmatch`: 2 полных матча до конца на `Mirage#100` и `Ancient#120`, `extra_seeds`: `Mirage#101` + `Ancient#101`).

### 2.1. `5WIN` (5 коротких окон: Mirage 100/77/120 + Ancient 120/77)

| Показатель | Mirage `5d615ff` | Mirage `3178eeb` | Mirage `7.5.1` | Ancient `5d615ff` | Ancient `3178eeb` | Ancient `7.5.1` |
|---|---:|---:|---:|---:|---:|---:|
| Завершённых раундов | 7 | 8 | **9** | 4 | 5 | **3** |
| EXU-элементов (`на раунд`) | 21 (`3.00/р`) | 21 (`2.63/р`) | **23 (`2.56/р`)** | 11 (`2.75/р`) | 15 (`3.00/р`) | **13 (`4.33/р`)** |
| `finalState = ready` (`%`) | 10 (`47.62%`) | 9 (`42.86%`) | **13 (`56.52%`)** | 2 (`18.18%`) | 0 (`0.00%`) | **5 (`38.46%`)** |
| `finalState = failed` (`%`) | 9 (`42.86%`) | 11 (`52.38%`) | **9 (`39.13%`)** | 9 (`81.82%`) | 2 (`13.33%`) | **8 (`61.54%`)** |
| `finalState = void` / `voided` | `1` / `1` | `0` / `0` | **`0` / `1`** (`ready:1`) | `0` / `0` | `11` / `11` | **`0` / `2`** (`failed:1,ready:1`) |
| Утечки EXU во freeze R2+ | 7 | 0 | **0** | 4 | 0 | **0** |
| Ложные срывы альт-лайнапа | 1 | 0 | **0** | 1 | 0 | **0** |
| Натуральные альт-замены (`altReplaceEvents`) | 0 | 0 | **2** | 0 | 0 | **0** |
| Односайтовые `tIglReplan` (дропы) | 2 (0) | 1 (0) | **1 (0)** | 2 (0) | 1 (0) | **0 (0)** |
| Конфликтные эпизоды (`max`, т) | 2 (`503`) | 1 (`1`) | **0 (`0`)** | 0 (`0`) | 0 (`0`) | **0 (`0`)** |
| Комбо `full` / `reduced_ok` / `partial` / `failed` | `0 / 0 / 6 / 1` | `0 / 0 / 4 / 0` | **`1 / 0 / 4 / 1`** | `0 / 0 / 1 / 2` | `0 / 0 / 2 / 0` | **`0 / 0 / 2 / 0`** |
| 4 причины (`altRej / miss / ps / wf`) | `0 / 0 / 0 / 0` | `3 / 1 / 1 / 0` | **`0 / 2 / 1 / 0`** | `0 / 0 / 0 / 0` | `0 / 2 / 0 / 0` | **`0 / 0 / 0 / 0`** |
| Post-plant smoke: попытки / ok / noThrow / decl (`на р`) | `4 / 0 / — / 0` | `0 / 0 / — / 0` | **`3 / 2 / 1 / 1204 (133.78/р)`** | `1 / 0 / — / 0` | `0 / 0 / — / 0` | **`0 / 0 / 0 / 678 (226.00/р)`** |

### 2.2. `FULLMATCH` (полные матчи до победы: `Mirage#100`, `Ancient#120`)

| Показатель | Mirage `5d615ff` | Mirage `3178eeb` | Mirage `7.5.1` | Ancient `5d615ff` | Ancient `3178eeb` | Ancient `7.5.1` |
|---|---:|---:|---:|---:|---:|---:|
| Завершённых раундов | 18 | 17 | **22** | 17 | 20 | **24** |
| EXU-элементов (`на раунд`) | 64 (`3.56/р`) | 59 (`3.47/р`) | **83 (`3.77/р`)** | 51 (`3.00/р`) | 56 (`2.80/р`) | **55 (`2.29/р`)** |
| Не аннулированных (`nonVoid`) | 61 | 53 | **76** | 48 | 44 | **47** |
| `finalState = ready` (`% от EXU`) | 21 (`32.81%`) | 22 (`37.29%`) | **43 (`51.81%`)** | 18 (`35.29%`) | 22 (`39.29%`) | **20 (`36.36%`)** |
| `finalState = failed` (`% от EXU`) | 40 (`62.50%`) | 31 (`52.54%`) | **40 (`48.19%`)** | 30 (`58.82%`) | 19 (`33.93%`) | **30 (`54.55%`)** |
| `finalState = cancelled` / `void` / `voided` | `0 / 3 / 3` | `0 / 6 / 6` | **`0 / 0 / 7`** (`r:2, f:5`) | `0 / 3 / 3` | `1 / 12 / 12` | **`5 / 0 / 8`** (`a:5, r:2, f:1`) |
| Утечки EXU во freeze R2+ | 17 | 0 | **0** | 16 | 0 | **0** |
| Ложные срывы альт-лайнапа | 13 | 0 | **0** | 3 | 0 | **0** |
| Натуральные альт-замены (`altReplaceEvents`) | 0 | 2 | **21** | 0 | 1 | **2** |
| Односайтовые `tIglReplan` (дропы) | 7 (0) | 3 (0) | **7 (0)** | 4 (0) | 4 (0) | **2 (0)** |
| Конфликтные эпизоды (`max`, т) | 2 (`438`) | 1 (`1`) | **4 (`24`)** | 3 (`735`) | 1 (`8`) | **2 (`1`)** |
| Комбо всего (`started`) | 23 (`15`) | 30 (`16`) | **37 (`20`)** | 22 (`12`) | 32 (`16`) | **29 (`14`)** |
| Комбо `full` / `reduced_ok` | `0 / 0` | `1 / 0` | **`2 / 0`** | `0 / 0` | `1 / 0` | **`0 / 0`** |
| Комбо `partial` / `failed` / `cancelled` | `11 / 3 / 1` | `11 / 2 / 2` | **`11 / 6 / 1`** | `8 / 3 / 1` | `9 / 3 / 3` | **`9 / 4 / 1`** |
| Броски `throwNadeOk / Calls` (`%`) | 156/964 (`16.18%`) | 157/917 (`17.12%`) | **228/1486 (`15.34%`)** | 201/1207 (`16.65%`) | 238/1175 (`20.26%`) | **281/1427 (`19.69%`)** |
| 4 причины (`altRej`, `% EXU`) | — | 19 (`32.20%`) | **10 (`12.05%`)** | — | 5 (`8.93%`) | **5 (`9.09%`)** |
| 4 причины (`missFromLineup`, `% EXU`) | — | 1 (`1.69%`) | **9 (`10.84%`)** | — | 5 (`8.93%`) | **6 (`10.91%`)** |
| 4 причины (`plantspotOverride`, `% EXU`) | — | 3 (`5.08%`) | **3 (`3.61%`)** | — | 1 (`1.79%`) | **5 (`9.09%`)** |
| 4 причины (`wrongFloor`, `% EXU`) | — | 2 (`3.39%`) | **2 (`2.41%`)** | — | 2 (`3.57%`) | **1 (`1.82%`)** |
| Post-plant: `att / ok / noThrow / pend / decl` | `8 / 1 / — / — / 0` | `2 / 0 / — / — / 0` | **`3 / 2 / 1 / 0 / 2073`** | `3 / 1 / — / — / 0` | `0 / 0 / — / — / 1` | **`2* / 1 / 2 / 0 / 2445`** |

*\* Примечание к Ancient R13 (`ppSmokeAttempts = 2` vs `ppOk + ppEndedNoThrow = 1 + 2 = 3`): на `Ancient R13` тик `94838` задача `T3` с пост-плант смоком (`враг рядом`) была создана и завершилась в пределах одного интервала `stepTick` до пост-тикового снимка `snapshotExuAndCombos()`, поэтому `ppPrevSeen` не успел зарегистрировать её до события завершения (`5` по сумме обеих карт против `3 + 3 = 6`). В `tools/dev/diag_block7_5_nades.js` добавлен добор `ppAttempts` прямо в `throwNade` и `nadeTaskEnd`, чтобы в последующих прогонах расхождение исключалось автоматически.*

### 2.3. `EXTRA_SEEDS` (`Mirage#101` + `Ancient#101`, независимые seed'ы)

| Показатель | Mirage `3178eeb` | Mirage `7.5.1` | Ancient `3178eeb` | Ancient `7.5.1` |
|---|---:|---:|---:|---:|
| Раундов / EXU | 3 / 5 (`1.67/р`) | **2 / 5 (`2.50/р`)** | 2 / 8 (`4.00/р`) | **2 / 9 (`4.50/р`)** |
| `ready` / `failed` / `assigned` | `4 / 1 / 0` | **`1 / 1 / 3`** | `2 / 4 / 0` (`void:2`) | **`6 / 3 / 0`** |
| Утечки во freeze / ложные альт-срывы | `0 / 0` | **`0 / 0`** | `0 / 0` | **`0 / 0`** |
| Натуральные альт-замены (`altRepl`) | 0 | **1** | 0 | **0** |
| Односайтовые переключения (дропы) | 0 (0) | **1 (0)** | 1 (0) | **1 (0)** |
| Конфликты | 0 | **0** | 0 | **0** |
| Комбо `full` / `partial` / `failed` | `0 / 1 / 0` | **`0 / 0 / 1`** | `0 / 2 / 0` | **`1 / 2 / 0`** |
| 4 причины (`altRej / miss / ps / wf`) | `0 / 0 / 0 / 0` | **`0 / 0 / 0 / 0`** | `1 / 2 / 0 / 0` | **`0 / 0 / 1 / 0`** |

---

## 3. Разбор конкретных замечаний и остаточных причин

### 3.1. Замечание №1: ложный `outcome = "full"` в `3178eeb` (`Mirage R8/R9`, `Ancient R4/R16`) vs `7.5.1`
- **`3178eeb`:**
  - **Mirage R8** (`A Exec: Jungle, Balcony + Jungle flash`, перекол `B → A`, `epoch=2`, `targetSlots=2`): создан только `itemCount=1` (`ready=1`), прежний диагност ошибочно ставил `outcome="full"`.
  - **Mirage R9** (`CT Jungle Exec: Sandwich + A Default`, перекол `B → A`, `epoch=2`, `targetSlots=6`): создан `itemCount=1` (`ready=1`) → ложный `outcome="full"`.
  - **Ancient R4** (`Jaguar smoke + Donut smoke + Top Mid he + Jungle molotov + Elbow flash`, `epoch=2`, `targetSlots=5`): создан `itemCount=1` (`ready=1`) → ложный `outcome="full"`.
  - **Ancient R16** (`Donut flash + A CT smoke`, `epoch=1`, `targetSlots=2`): создан `itemCount=1` (`ready=1`) → ложный `outcome="full"`.
- **`7.5.1` (скорректированный единый классификатор `tools/dev/combo_outcome.js`):** при строгой проверке `variant === "full"`, готовности **только `finalState === "ready"`** всех уникальных слотов каталога 1-к-1 (исключая `flying`/`forming` и двойной учёт) и обязательных слотов, а также требования подтверждённого сокращённого варианта (`variant = partial_* / reduced / smoke_only / reconciled`) для `reduced_ok`:
  - Чистый **`full`**: **Mirage R3** (`A Exec: Stairs, Jungle + Apex flash`: `3/3 ready`), **Mirage R19** (`A Pop: Stairs smoke + Tetris flash`: `2/2 ready`), а также **Ancient#101 (`extra_seeds`)** (`full: 1`).
  - **Mirage R16** (`2/4` при `variant="full"`, отсутствует обязательный смок `Market Window`), **Ancient R15** (`1/2` при `variant="full"`, отсутствует обязательный смок `B Short`) и **Ancient R19** (`1/2` при `variant="full"`, отсутствует обязательный смок `Donut`) корректно переклассифицированы из ложного `reduced_ok` в **`partial`**.
  - **Mirage R21** (`1/2`, все брошенные слоты провалились `failed`) переклассифицирован из `partial` в **`failed`**.
  - **Mirage R8** (`6/6`, `4 ready`, `2 failed`) и **Mirage R9** (`4/6`, `3 ready`, `1 failed`) сохраняют **`partial`**.
  - **Покрытие:** добавлен тест `T8` (позитивные/негативные/двойной учёт/реальные Mirage R16 & Ancient R15, R19) и мутации `M9..M11` (`11/11 KILLED`); все 9 односайтовых переключений `FULLMATCH` прошли при `liveExuAtSwitch = 0` (расширен сбор `beforeDetail/afterDetail` для будущих естественных непустых переключений).

### 3.2. Анализ 4 остаточных причин срыва EXU в `FULLMATCH` `7.5.1`
1. **`altRejectFromHere` (`24 → 15`, доля `20.87% → 10.87%`, Mirage `19→10`, Ancient `5→5`):**
   - Наиболее заметное улучшение (особенно на Mirage, наряду с ростом реальных альт-замен `3 → 23`). Остаточные 15 случаев возникают, когда `naiSafeAltLineup` подбирает альтернативу, чья `from`-позиция находится менее чем в `16px` от проваленной точки броска (`Mirage R6 t=40062`, `T3`: `dist(from) = 2.7px < 16px`), и `nadeFailedHere(opts.from)` обоснованно отклоняет повтор.
2. **`wrongFloor` (`4 → 3`, доля `3.48% → 2.17%`):**
   - `0` срывов на комбо поп-флешках (закрыто допуском `airFlashOk`). Остаются реальные межуровневые случаи: `Mirage R21` молотов `Ticket` (`dz = 68`) и `Ancient R16` импровизированная флеш `"под пик"` (`dz = 241`).
3. **`missFromLineup` (`6 → 15`, доля `5.22% → 10.87%`):**
   - Рост числа объясняется снятием ложного преждевременного блокирования на `altRejectFromHere` и увеличением количества переназначений/замен (`altRepl: 3 → 23`, `EXU: 115 → 138`): больше ботов физически доходят до точки альтернативного броска `altG.from`, где срабатывает точная баллистическая проверка `nadeSolve` (препятствия, потолок, прижим к укрытию).
4. **`plantspotOverride` (`4 → 8`, доля `3.48% → 5.80%`):**
   - Участилось вследствие общего увеличения активного времени в живых раундах и ситуаций, когда носитель C4 подбирает бомбу или выходит на точку закладки уже после выдачи слота раскидки (`tCarrierPlantUrgent` обоснованно отдаёт приоритет закладке бомбы при заходе на сайт).

### 3.3. Пост-плант смоки (`ppSmokeDeclined` и `ppEndedReasons`)
- Отказы до назначения (`ppSmokeDeclinedTotal`): `Mirage = 2073` (`94.23/р`), `Ancient = 2445` (`101.88/р`), всего `4518` превентивных отсечений (невидимый/перекрытый прострел и отсутствие траектории от текущей позиции бота), предотвративших заведомо невозможные броски.
- Фактические попытки (`ppAttempts = 5`, реально созданных задач `6` с учётом `Ancient R13`): **`ppOk = 3`** (`Mirage 2`, `Ancient 1`), **`ppEndedNoThrow = 3`** (`"навесом не ложится": 2` — в т.ч. `Ancient R24 t=184010` из-за движения/потолка после назначения, `"враг рядом": 1` — `Ancient R13 t=94838`).

---

## 4. Естественные vs контролируемые проверки и покрытие тестами

### 4.1. Разделение методологии проверки
- **Естественные прогоны (без принудительных вызовов `labSet` / `assignNade`):** `5WIN`, `FULLMATCH`, `EXTRA_SEEDS`, `v654_block7_2_arbiter.test.js` (`REG-016F`), `T1` (`freshMatch`/раундовые сбросы), `T3` ч.3.1 (`Ancient#101` R1), `T5` (проверка естественных попыток), а также живая часть `?worker=1` в `BLOCK7_5_1_HUD_PROOF.json`.
- **Контролируемые прогоны (воспроизведение конкретных веток и пограничных условий):** `T2` (`replaceCurrent`, отказ альт-лайнапа), `T3` ч.3.1b/3.2–3.5 (`defA` / `slowA`, смена сайта, 2 слота одного типа, идемпотентность), `T4` (`plantspot`/`fetch` vs `lineup:exec`), `T5` (негативные и позитивные кейсы с `belief.T[cb.id]`), `T7` (`nadeFailedHere(opts.from)`, `voided` vs `state`, `airFlashOk`, `tCarrierPlantUrgent`), мутационный набор `M1..M8`, `?worker=0` паритет и парные эпизоды HUD Proof.

### 4.2. Сводка результатов верификации (актуальная сборка Блока `7.5.1`)
- **Пересборка и целостность сборки:** пересобраны все 7 артефактов (`sim-mirage.html`, `sim-ancient.html`, `sim.html`, `dist/core-mirage.js`, `dist/core-ancient.js`, `mirage-radar.html`, `ancient-radar.html`), `python tools/dev/build_manifest.py --check --save-audit` — **`status: ok`**, `node tools/sim.js check` — **`0` нарушений** (`truth_known.json` и `build_rules_known.json` соблюдены), `node tools/sim.js l0` — **`8/8 PASS`**.
- **Тест жизненного цикла 7.5 (`tools/tests/v654_block7_5_nade_lifecycle.test.js`):** **`8/8 PASS`** (`T1..T8`, включая коррекцию `full`/`reduced_ok` в `T8`, 0 fail, 0 skipped).
- **Арбитр `REG-016F` (`tools/tests/v654_block7_2_arbiter.test.js`):** **`3/3 PASS`** (`conflicting === 0` на `Mirage#100` и `Ancient#120`).
- **Смежные сьюты (`7.3`, `7.4`, `7.6`, детерминизм, parity, reg):** **`29/29 PASS`** (`0` fail, `0` skipped, `420.1 с`).
- **Изоляция и `?worker=0` (`tools/tests/v654_block7_isolation.test.js` на `127.0.0.1:8081`):** **`6/6 PASS, 0 skipped`** (`Блок 7.6 Browser Main Thread (?worker=0) 77 -> 120 vs чистый Node` за `52.4 с` — PASS на Mirage и Ancient).
- **Паритет `simEvOn` (`diag_block7_5_nades.js --mode=parity`):** `parityMatch: true` (`Mirage#100`, `15000` т).
- **Мутационная проверка (`tools/dev/verify_block7_5_mutations.js`):** **`11/11 KILLED`** (`allKilled: true`, включая `M9_COMBO_THROWN_AS_FULL`, `M10_COMBO_UNCONFIRMED_REDUCED_OK`, `M11_COMBO_DOUBLE_COUNT_SLOT`).

### 4.3. Playwright HUD Proof (`BLOCK7_5_1_HUD_PROOF.json` и `shots_block7_5_1/`)
- **Чистота браузера и точный источник HTTP `404`:**
  - `pageErrorCount = 0`, `realAssetHttp4xxCount = 0` (реальные HTML/JS/CSS/JSON ассеты грузятся без единого `404`).
  - Единственный HTTP `404` на статическом тестовом сервере (`4/4` в логе `httpFailures` и `consoleErrorCount = 4` — по одному на страницу): **`GET /_api/marks`** (API отметок отсутствует на временном статическом сервере `:18085` и `:8081`).
- **Парные BEFORE/AFTER скриншоты в рамках одного раунда и эпизода (`shots_block7_5_1/`):**
  - `timer_countdown`: живой отсчёт и смена таймера на `Mirage#120 R2` (`pair_mirage120_r2_timer_BEFORE/AFTER.png`, `0:51 → 1:18` и убывание в `?worker=1`).
  - `reassign`: `Mirage#120 R2` (`t=10786 → 10794`, передача `smoke Balcony` от `TN1R` к `donk`, `pair_mirage120_r2_reassign_BEFORE/AFTER.png`).
  - `alt_replace`: `Mirage#120 R2` (`t=11418 → 11426`, `sh1ro A Default` — отказ альтернативного лайнапа из-за риска ослепить своего в бою, `pair_mirage120_r2_alt_BEFORE/AFTER.png`).
  - `same_site_replan`: `Ancient#101 R1` (`t=2680 → 2688`, естественное односайтовое переключение `slowRampB → ramp3caveB` в одном раунде, `pair_ancient101_r1_replan_BEFORE/AFTER.png`).
  - `cancelled`: `Ancient#120 R11` (`t=78360 → 78368`, перекол `B → A`, 3 слота `EXU` отменены с `cancelWhy: "перекол B→A"`, HUD переключён на A-комбинацию, `pair_ancient120_r11_cancelled_BEFORE/AFTER.png`).
  - `.ec-cbadge`: бейдж адаптированного состава (`Mirage#101 R3`: `"адапт. 5/6"` для `5/6`, `Ancient#120 R10`: `"адапт. 3/5"` для `3/5`).
  - `.ec-cdet`: проверка hover/focus на усечённой строке (`Mirage#120 R2 t=10618`, `"альт. лайнап · ждёт т..."`, `scrollWidth 137 > clientWidth 115`, `height 12.5px → 25px`, `whiteSpace: nowrap → normal`, `overflow: hidden → visible`, `expandedNoClip = true`).

---

## 5. Готовность к Блоку 7.7 и рекомендации

- Поведенческие и диагностические критерии **Блока 7.5 + 7.5.1** выполнены полностью; read-only базовый профиль **Блока 7.7** уже зафиксирован (`BLOCK7_7_PERF_READONLY_BASELINE.md`), можно переходить к оптимизации производительности в **Блоке 7.7**.
- На следующий цикл (после 7.7 или в 7.8):
  - рассмотреть подбор альтернативных лайнапов в `naiSafeAltLineup` с минимальным отступом от проваленного `from` (`> 16px`), чтобы дополнительно снизить остаточные `altRejectFromHere`;
  - проверить граничные `wrongFloor` на импровизированных бросках между разновысотными зонами (`dz > 200`);
  - в статическом dev/test-сервере при необходимости возвращать пустой JSON `[]` на `/_api/marks` для нулевых консольных шумов при оффлайн-проверках HUD.
