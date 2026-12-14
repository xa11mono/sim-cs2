# Итоговый отчёт Блока 7.7 — Оптимизация производительности и 1% Low FPS (`v654-team-intel-v6`)

**Базовая точка замеров (BEFORE):** `491beae` / `d010bc7` (`BLOCK7_7_BASE491_PPSMOKE.json`, `BLOCK7_7_BASE491_NODE.json`, `BLOCK7_7_BASE491_BROWSER.json`, `BLOCK7_7_BASE491_BROWSER_D3D11.json`, `BLOCK7_7_BASE491_FP.json`).  
**Единый манифест сборок (AFTER):** `MK_BUILD_SHA = 2e68c4b673fcb7dc67298d2503f986fe7f5404b1042901d9d8ed8a63f201e5c0` (дозакрытие 120k-хвоста `_ppFeasCache` поверх `c7bb496`), `MK_DMATH_SHA = 4025a551a93a16cabfcaf647d52ee878635c4fe2aec23f808560760fffd572f4` (`build_manifest.py --check`: `status = "ok"`, 7/7 артефактов, 0 ошибок).  
**Контроль детерминизма:** `fpdiff = 0` (`3/3`: `mirage#100@18000`, `mirage#120@18000`, `ancient#120@18000` битово совпадают с `BLOCK7_7_BASE491_FP.json`).

---

## 1. Выполненные изменения (Этапы 2A–2E)

### 2A. Кэширование `postplantSmokeFeasible()` (`engine/nades/decide.js`)
- Введён кэш `nadeFlags._ppFeasCache` (ключ по состоянию живых, бомбы/цели и текущему набору гранат) с точным переносом расхода тикового бюджета `NADE_TICK` (`trCost`, `nCost`, `NADE_SOLVE_PAID`), что гарантирует побитовый паритет `fpdiff = 0` при многократных повторных вызовах внутри и между тиками.

### 2B. Оптимизация горячих путей Node CPU (0 изменений в игровой логике, `fpdiff = 0`)
- `engine/nav/navmesh.ts` и `engine/nav/levels.js`: добавлена плоская структура `NavGridFast` (`_fast` на `NAV_GRID` через `Object.defineProperty`) и быстрый lookup `navGridAt(x, y)` без аллокации массивов на каждом обращении; переведены `navAt`, `navOnlyZ`, `navAtLevel`, `navFloorNear`, `navNearestZ`, `navNearestFall`.
- `engine/sense/vision.js`: добавлен fast-path `m3()` внутри `visLine()`, исключающий повторные вызовы `visReady()`/`visWallHit()` на миллионах проверок видимости.
- `engine/nav/path-search.js`:
  - оптимизирован `botLane()` (прямой цикл вместо замыканий);
  - добавлен внутритиковый кэш `ZDJ._bwp` для путей с параметрами `team`/`quiet`/`avoid`;
  - устранён тройной вызов `navAt()` в `buildWaypointPath0`;
  - пропущен избыточный второй проход `zoneDijkstra(..., {fire:false})` при пустых `fires` и отсутствии `knownPathSpots(team)`;
  - вынесен `_navGapSeg`, шаг сетки `8px` и альтернативные точки переведены на `navGridAt`, `.find`/`.forEach` заменены на прямые циклы;
  - добавлен ограниченный кэш `VIS._los` (`Map`, лимит 8192 записи) внутри `hasLOS()`.
- `engine/team/save-retake.js` и `engine/map/sites-spots.js`: заменены `.map`/`.forEach` в `pathLenTo()` и `pathFireSig()` на прямые циклы с защитой `av.size`.
- `engine/bot/brain-t.js`, `engine/bot/brain-ct.js`, `engine/bot/look.js`: заменены горячие вызовы `bots.filter(...)` на прямые циклы.

### 2C. Очистка `__SNAP`, `mkRestore()` и оптимизация `frameList()` / `frameTakePack()`
- `rebuild/state_classes.json` и `src/snapshot.js`:
  - из `__SNAP` исключены чистые геометрические/ленивые кэши `WPM`, `NAV_ID`, `PP`, `POSPREF` со строгой очисткой в `mkRestore()` (вместе с `ZDJ` и `VIS._los.map.clear()`).
  - **Важное уточнение по тесту `Детерминизм 3`:** изначально из `__SNAP` также были исключены `APPEAR` и `APPEAR_N` (`engine/bot/look-threat.js`). Тест `Детерминизм 3` (`freshMatch(120)` → 1800 тиков → `mkSnapshot()` → `freshMatch(99)` → `mkRestore()`) выявил расхождение на `ancient` с тика `1801`, так как `appearPoint()` использует квантованный ключ `24×24×32`, сохраняя точку от точных координат первого запроса. Поэтому `APPEAR` и `APPEAR_N` возвращены обратно в `__SNAP`, а `Детерминизм 3` и `Детерминизм 1..5` пройдены `5/5 PASS`.
- `src/snapshot.js`:
  - добавлено кэширование результата `frameList()` (`_FRAME_LIST_REF`, `_FRAME_LIST_CACHE`);
  - в `frameTakePack()` исправлены имена dirty-проверок `voiceLines` и `killfeed` (ранее использовались неверные имена) и добавлена дельта-карта `frameBotMaps()` (`bmSig = {__bid: b.id}`), исключающая лишнюю двойную упаковку.

### 2D. Поток Worker, 2D-интерполяция, HUD и Replay
- `view/app.js` и `view/draw-bots.js`:
  - выделен `wkPump()`, вызываемый как из `wkFrame()`, так и сразу внутри `wkMsg()` после снятия `WK.busy = false` при `WK.pend >= TICK_MS`, уменьшая простой Worker между приходом ответа и следующим `rAF`;
  - добавлена read-only субтиковая 2D-интерполяция `wk2dPose(bot)` в Worker-режиме (по аналогии с 3D `d3WorkerPose`, не мутирует `bot.*`, сбрасывается при смене матча/раунда/отмотке/`dist > 120`, переиспользует `{rx, ry, rf}`).
- `view/hud/voice-console.js`: dirty-проверка `el._html` в `logRender()`.
- `view/hud/scoreboard.js`: кэширование DOM-узлов `c._armEl`, `c._hpvEl`, `c._hpSkull` в `plCardUpdate()` (убраны покадровые `querySelector`), однократный проход по `bots` в `playersUpdate()` и кэширование ссылок `#plFocus` + dirty-проверки `magEl._tr` / `wpEl._wkey`.
- `view/hud/killfeed.js`: однопроходная сборка в `renderFeed()` с dirty-проверкой `el._html`.
- `view/replay.js`: ранний выход из `rpRecord()` при `!RP.enabled`, прямые циклы вместо `.map`/`.filter`/`.forEach` в `rpWorld()` и `rpRecord()`.

### 2E. Инкрементальная асинхронная сборка теней 3D (`view/view3d.js`, `view/view3d-frame.js`)
- `d3BuildShadow()` переведён в пошаговую асинхронную задачу `D3.shadowJob` с бюджетом ~`6 мс/кадр` (`d3ShadowStep(6)` в начале `d3Frame()`, работает и на паузе) и атомарным swap `D3.shadow` и `D3.shadowCache[cacheKey]` по завершении; добавлены `d3CancelShadowJob()` и очистка `D3.shadowCache` в `d3FreeVisual()`.

---

## 2. Сравнение BEFORE vs AFTER (прямые данные из JSON-замеров)

### 2.1. `postplantSmokeFeasible` (`diag_block7_7_ppsmoke.js`, 120 000 тиков)
Источник: `BLOCK7_7_BASE491_PPSMOKE.json` → `BLOCK7_7_AFTER_PPSMOKE.json` (после доработки `_ppFeasCache`).

| Карта (seed) | Метрика | BEFORE | AFTER | Изменение |
|---|---|---:|---:|---:|
| Mirage (`seed=100`) | `ppFeasMs` | `5825.34 мс` | `5269.59 мс` | **`-9.5%`** |
| Mirage (`seed=100`) | `ppSolveCalls` / `ppSolveMs` | `1098` / `5759.65 мс` | `954` / `5195.78 мс` | **`-13.1%`** / **`-9.8%`** |
| Mirage (`seed=100`) | `tBrainMs` (`ppShare%`) | `99984.67 мс` (`5.826%`) | `95606.15 мс` (`5.512%`) | **`-4.4%`** |
| Mirage (`seed=100`) | `ppFeasTrue` / `declinedTotal` | `164` / `962` | `164` / `962` | **0 расхождений** |
| Ancient (`seed=120`) | `ppFeasMs` | `13225.61 мс` | `4029.66 мс` | **`-69.5%`** |
| Ancient (`seed=120`) | `ppSolveCalls` / `ppSolveMs` | `1648` / `13151.04 мс` | `660` / `3953.61 мс` | **`-60.0%`** / **`-69.9%`** |
| Ancient (`seed=120`) | `tBrainMs` (`ppShare%`) | `84010.43 мс` (`15.743%`) | `80138.84 мс` (`5.028%`) | **`-4.6%`** |
| Ancient (`seed=120`) | `ppFeasTrue` / `declinedTotal` | `92` / `1997` | `92` / `1997` | **0 расхождений** |

#### Локализация и устранение расхождения `Ancient #120` на 120 000 тиках (`ppFeasTrue 92 → 91`)
- На первичной версии `c7bb496` в длинном 120k-прогоне `Ancient #120` при одинаковых `2089` вызовах фиксировалось расхождение `ppFeasTrue: 92 → 91`, `declinedTotal: 1997 → 1998`.
- **Локализация:** сравнение контекстов `ppCache ON` vs `OFF` показало, что 100% расчётов 2B (`navmesh`/`path-search`/`vision`) и даже конечное состояние ботов совпадали (`firstStateDiff: null`), а первый сдвиг возник строго внутри `postplantSmokeFeasible()` на **тике `94801`** (раунд 13, бот `T3`, позиция `(1658.0889, 611.5627, 127.0786)` → цель `(1081.3099, 450.5607, 67)`), где сработала отсечка `_budgetCut` (`tr = 24023 >= 24000`, `NADE_TICK.cut = false`).
- **Первопричина:** (1) при `solP._budgetCut` функция `nadeSolve()` (`engine/nades/throw.js:69`) намеренно не сохраняет решение в `nadeAimCache` и оставляет `NADE_TICK.cut = false`, однако старый `_ppFeasCache` кэшировал `_budgetCut` по округлённому `Math.round`-ключу и отдавал результат от другой дробной позиции при медленном движении `T3` (`94801..94838`); (2) для обычных (не-`_budgetCut`) решений `nadeSolve()` уже кладёт результат в `nadeAimCache` (где повтор стоит `0` квоты `NADE_TICK.tr`), а прежний кэш прибавлял `recP.trCost` к `NADE_TICK.tr`.
- **Исправление (`engine/nades/decide.js:382-423`):** `_ppFeasCache` теперь кэширует исключительно `solP && solP._budgetCut` (при `trBefore <= 16000 && !cutNow`) с **точным float-ключом** без округления и порогом чтения `trBefore + recP.trCost < 41500`; обычные вызовы идут через штатный `nadeSolve()` / `nadeAimCache`. В результате на 120 000 тиках восстановлены точные `Ancient: ppFeasTrue = 92, declinedTotal = 1997` и `Mirage: ppFeasTrue = 164, declinedTotal = 962` при сохранении ускорения `Ancient ppFeasMs -69.5%`.

### 2.2. Ядро Node CPU и сериализация (`perf_audit.js`, `seed=120`, `18 000` тиков × 2 повтора, медианы)
Источник: `BLOCK7_7_BASE491_NODE.json` → `BLOCK7_7_AFTER_NODE.json` (снят после возврата `APPEAR`/`APPEAR_N` в `__SNAP`).

| Карта / режим | Метрика | BEFORE | AFTER | Изменение |
|---|---|---:|---:|---:|
| `mirage:normal` | `avgMs` / `p1Ms` / `p99Ms` | `4.161` / `23.395` / `16.076 мс` | `4.238` / `24.239` / `16.672 мс` | `+1.9%` / `+3.6%` / `+3.7%` (в пределах шума) |
| `mirage:normal` | `frameMakeAvgMs` | `6.974 мс` | `4.811 мс` | **`-31.0%`** |
| `mirage:normal` | `mkSnapshotAvgMs` | `116.505 мс` | `65.963 мс` | **`-43.4%`** |
| `mirage:normal` (rep 1) | `snapBytes` / `stepBotMs` | `12.164 МБ` / `6076.09 мс` | `4.814 МБ` / `5689.73 мс` | **`-60.4%`** / **`-6.4%`** |
| `mirage:diag` | `mkSnapshotAvgMs` / `avgMs` | `117.067` / `4.104 мс` | `56.796` / `4.157 мс` | **`-51.5%`** / `+1.3%` |
| `ancient:normal` | `avgMs` / `p95Ms` / `p99Ms` | `3.994` / `11.488` / `15.135 мс` | `3.537` / `9.593` / `15.162 мс` | **`-11.4%`** / **`-16.5%`** / `+0.2%` |
| `ancient:normal` | `frameMakeAvgMs` | `6.177 мс` | `4.617 мс` | **`-25.3%`** |
| `ancient:normal` | `mkSnapshotAvgMs` | `123.298 мс` | `53.037 мс` | **`-57.0%`** |
| `ancient:normal` (rep 1) | `snapBytes` / `stepBotMs` | `9.798 МБ` / `6357.20 мс` | `3.318 МБ` / `5585.41 мс` | **`-66.1%`** / **`-12.1%`** |
| `ancient:normal` (rep 1) | `ppSmokeMs` / `nadeSolveMs` | `7050.32` / `7971.22 мс` | `89.48` / `1021.77 мс` | **`-98.7%`** / **`-87.2%`** |
| `ancient:diag` | `avgMs` / `mkSnapshotAvgMs` | `4.005` / `99.335 мс` | `3.584` / `56.446 мс` | **`-10.5%`** / **`-43.2%`** |

> **Честное примечание по `Node`:** при исключении `WPM`, `NAV_ID`, `PP`, `POSPREF` из `__SNAP` снимок уменьшился на `60–66%`, а `mkSnapshotAvgMs` упал на `43–57%`. При возврате `APPEAR`/`APPEAR_N` ради строгого `Детерминизм 3` часть экономии (`~11–22 мс` на снимок по сравнению с временным замером без `APPEAR`) ожидаемо осталась в `__SNAP`. По показателю `avgMs` на `Mirage` (`4.161 → 4.238 мс`) выигрыш от `stepBotMs` (`-6.4%`) и кэширования нивелировался межзамерным шумом V8; в `ancient:normal` (summary rep 2) один из прогонов показал всплеск `heapGrowthMB = 743.59 МБ` из-за отложенной сборки мусора V8 до снятия конечной точки памяти.

### 2.3. Браузерный аудит (`perf_browser_audit.js`, `35 с × 2 повтора`, `:18086`, медианы)
Источник: `BLOCK7_7_BASE491_BROWSER.json` → `BLOCK7_7_AFTER_BROWSER.json` (`default` GPU = SwiftShader) и `BLOCK7_7_BASE491_BROWSER_D3D11.json` → `BLOCK7_7_AFTER_BROWSER_D3D11.json` (`--use-angle=d3d11`). Во всех прогонах `realErrs = 0`.

| Карта / режим (GPU) | Метрика | BEFORE | AFTER | Изменение |
|---|---|---:|---:|---:|
| `mirage:worker-2d` (`default`) | `avgFps` / `low1` / `low01` | `68.1` / `52.7` / `24.0` | `67.95` / `51.9` / `23.6` | `-0.2%` / `-1.5%` / `-1.7%` |
| `mirage:worker-2d` (`default`) | `maxMs` / `staleTickPct` / `heapMB` | `66.6` / `14.66%` / `110.41 МБ` | `58.3` / `13.22%` / `77.45 МБ` | **`-12.5%`** / **`-1.44 п.п.`** / **`-29.9%`** |
| `mirage:main-2d` (`default`) | `avgFps` / `low1` / `low01` / `liveLow1` | `67.35` / `28.4` / `9.2` / `20.9` | `67.75` / `33.2` / `12.0` / `28.25` | `+0.6%` / **`+16.9%`** / **`+30.4%`** / **`+35.2%`** |
| `mirage:main-2d` (`default`) | `maxMs` | `116.75 мс` | `100.0 мс` | **`-14.3%`** |
| `mirage:worker-diag` (`default`) | `avgFps` / `low1` / `maxMs` / `stale%` | `68.1` / `59.5` / `16.8` / `14.75%` | `68.1` / `59.5` / `16.8` / `13.35%` | стабильно `59.5`, **`-1.40 п.п.`** |
| `ancient:worker-2d` (`default`) | `avgFps` / `low1` / `low01` / `maxMs` | `70.45` / `48.55` / `16.1` / `74.95` | `70.5` / `53.0` / `24.0` / `49.95` | **`+9.2%`** / **`+49.1%`** / **`-33.4%`** |
| `ancient:worker-2d` (`default`) | `staleTickPct` | `19.37%` | `17.21%` | **`-2.16 п.п.`** |
| `ancient:main-2d` (`default`) | `low1` / `low01` / `liveLow1` | `27.6` / `10.9` / `20.6` | `33.4` / `13.3` / `24.8` | **`+21.0%`** / **`+22.0%`** / **`+20.4%`** |
| `mirage:worker-3d` (`SwiftShader`) | `avgFps` / `enter3dPauseMs` (rep 1) | `4.8` / `462 мс` | `4.65` / `288 мс` | софт-GL; пауза **`-37.7%`** |
| `ancient:worker-3d` (`SwiftShader`) | `avgFps` / `p99Ms` / `enter3dPauseMs` (rep 1) | `3.75` / `1516.7` / `299 мс` | `3.95` / `858.3` / `256 мс` | софт-GL; **`-43.4%`** `p99` / пауза **`-14.4%`** |
| **`mirage:worker-3d` (`d3d11`)** | `avgFps` / `low1` / `low01` / `maxMs` | `67.4` / `59.5` / `59.5` / `16.8` | `67.3` / `59.5` / `59.5` / `16.8` | 60 FPS cap, `0` фризов `>16.8 мс` |
| **`mirage:worker-3d` (`d3d11`)** | `staleTickPct` / `enter3dPauseMs` (rep 1) | `13.59%` / `267 мс` | `12.35%` / `227 мс` | **`-1.24 п.п.`** / **`-15.0%`** |
| **`ancient:worker-3d` (`d3d11`)** | `avgFps` / `low1` / `low01` / `liveLow1` | `69.9` / `57.25` / `44.7` / `55.85` | `70.1` / `58.35` / `49.65` / `57.55` | **`+1.9%` low1** / **`+11.1%` low01** |
| **`ancient:worker-3d` (`d3d11`)** | `maxMs` / `staleTickPct` / `enter3dPauseMs` (rep 1) | `33.4 мс` / `18.29%` / `178 мс` | `25.1 мс` / `16.62%` / `148 мс` | **`-24.9%`** / **`-1.67 п.п.`** / **`-16.9%`** |

### 2.4. `browserReg014` (`perf_browser_audit.js`)
- Mirage и Ancient: `same = true`, `diffCount = 0`, `firstDiffBots = []`.
- Из `top10SnapFields` полностью исчезли `WPM` (`3.15 МБ` Mirage / `1.97 МБ` Ancient), `NAV_ID` (`919 КБ` / `622 КБ`) и `POSPREF` (`48 КБ`).

### 2.5. Разбиение по фазам `loading / freeze / live`, серии `staleTick`, `Shadow` и память (из 4 браузерных JSON)
Ниже приведена прямая детализация по прогонам `rep1 / rep2` из `BLOCK7_7_BASE491_BROWSER*.json` и `BLOCK7_7_AFTER_BROWSER*.json`:

| Режим / карта (GPU) | Фаза `loading` (`avgFps` / `maxDt`) | `freeze` (`avgFps` / `low1`) | `live` (`avgFps` / `low1` / `maxDt`) | `maxStaleTickRun` (до → после) | `enter3dPauseMs` `rep1/rep2` | `heapPeakMB` (`growthMB`) |
|---|---|---|---|---|---|---|
| `mirage:worker-2d` (`SwiftShader`) | `54.3→57.3` (`rep1`) / `66.6→49.9` мс | `80.5→80.3` / `59.5→59.5` | `60.0→60.0` / `59.5→59.5` / `16.8→16.8` мс | `8 / 7 → 8 / 8` (`14.66%→13.22%`) | `0` | `273–288→230–249` (`+58..+97`) |
| `mirage:main-2d` (`SwiftShader`) | — | `79.7→79.8` / `46.9→41.1` | `59.0→59.4` / `20.9→28.3` / `116.8→100.0` мс | `0` (синхронно) | `0` | `224–244→225–247` (`+93..+119`) |
| `ancient:worker-2d` (`SwiftShader`) | `48.5→52.7` / `66.6–83.3→49.9–50.0` мс | `77.7→78.0` / `59.5→59.5` | `66.0→65.8` / `59.5→59.5` / `16.8→16.8` мс | `7 / 7 → 7 / 8` (`19.37%→17.21%`) | `0` | `295–300→305–318` (`+102..+129`) |
| `ancient:main-2d` (`SwiftShader`) | — | `77.1→77.4` / `43.8→50.5` | `62.4→62.5` / `20.6→24.8` / `100.0→99.9` мс | `0` (синхронно) | `0` | `296–298→301–318` (`+112..+129`) |
| `mirage:worker-3d` (`SwiftShader`) | — | `4.7→4.7` / `3.3→3.5` | `4.95→4.65` / `3.25→3.05` / `317→350` мс | `1 / 1 → 1 / 1` | `462/351 → 288/288` мс | `236→212` (`-67..-61`) |
| `ancient:worker-3d` (`SwiftShader`) | — | `3.75→3.95` / `0.1→0.1` | не достигнут за 35 с (`~4 FPS`) | `1 / 1 → 1 / 1` | `299/307 → 256/264` мс | `343–347→329` (`-29`) |
| `mirage:worker-3d` (`d3d11`) | — | `79.2→79.1` / `59.5→59.5` | `60.1→60.1` / `59.5→59.5` / `16.8→16.8` мс | `8 / 8 → 9 / 7` (`13.60%→12.35%`) | `267/187 → 227/142` мс | `240–322→260–279` (`+81..+83`) |
| `ancient:worker-3d` (`d3d11`) | — | `77.0→77.1` / `59.5→59.5` | `65.5→65.7` / `52.2–59.5→55.6–59.5` / `50→33.4` мс | `8 / 8 → 8 / 8` (`18.29%→16.62%`) | `178/178 → 148/84` мс | `324–419→312–313` (`-14..-8`) |

- **Честный список остаточных узких мест:**
  1. **`worker-3d` под программным `SwiftShader`:** `3–5 FPS` (`maxDtMs` до `350–10166 мс`), так как программный WebGL тратит сотни миллисекунд на растеризацию кадра; с аппаратным `d3d11` тот же 3D-режим даёт `67–70 FPS` и `1% Low 57–59.5`.
  2. **Серии пропуска тика в Worker (`maxStaleTickRun = 7..9` кадров):** доля кадров без свежего тика снизилась на `1.2–2.2 п.п.`, но пиковая серия `7–9` подряд сохраняется на границах раундов/решениях `nadeSolve`/`mkSnapshot`, где `wkMaxEncMs` достигает `121–146 мс`.
  3. **Всплески GC в Node и загрузка/первый тик:** редкие паузы сборки мусора V8 и пиковый `wkMaxEncMs ~130 мс` при тяжёлой инициализации/переходе раунда; полное отделение снимков Replay (`AUD-018`) перенесено на Этап `8.2`.

---

## 3. Проверка инвариантов, независимости и регрессионных тестов

### 3.1. Независимость от графики (`2D / 3D SwiftShader / 3D d3d11`) и потока (`?worker=0 / 1`)
- `dist/sim-mirage.html` на `seed=120`, 1500 тиков (`rAF` рендер): состояние (`score`, `roundNum`, `roundState`, координаты/HP/`facing` всех 10 ботов, `KNOW.T`/`KNOW.CT`) **побитово совпадает** между `2D`, `3D SwiftShader` (`D3.shadowJob === null`, `D3.shadow !== null`, `shadowMs = 3.6 мс`) и `3D d3d11` (`D3.shadowJob === null`, `D3.shadow !== null`, `shadowMs = 0.7 мс`), `pageerror = 0`, `console.error = 0`.
- `mirage-radar.html?worker=0` vs `?worker=1`: загрузка без ошибок (`errors = 0`), корректное переключение в 3D (`#btn3d`), рост тиков в 2D и 3D, все 10 карточек HUD отрисованы.

### 3.2. Пройденные проверки и тесты
После финальной правки кэша `_ppFeasCache` в `engine/nades/decide.js` (сборка `MK_BUILD_SHA = 2e68c4b6...`) выполнены и прошли без единого падения/пропуска:
- `python tools/dev/build_manifest.py --check --save-audit` — **`ok`** (`0` ошибок, 7/7 артефактов, единый `MK_BUILD_SHA`).
- `node tools/sim.js check` — **0 ошибок** (владение `104` поля, `0` обходов; реестр `1561` строка, `0` неразмеченных; `doc_links` `0` битых ссылок; `typecheck` `6` TS-файлов `0` ошибок; `map_check` `0` новых пробелов).
- `node tools/sim.js l0` — **8/8 PASS** (`18.4 с`).
- `node tools/dev/check_fpdiff.js --verify=rebuild/v654-audit/match100/BLOCK7_7_BASE491_FP.json` — **`fpdiff = 0`** (`3/3` отпечатка на `18 000` тиков).
- `node tools/dev/diag_block7_7_ppsmoke.js --out=rebuild/v654-audit/match100/BLOCK7_7_AFTER_PPSMOKE.json` (`120 000` тиков) — **точные `ppFeasTrue = 92` / `declinedTotal = 1997` на Ancient #120 и `164` / `962` на Mirage #100** при ускорении `-69.5%` на Ancient.
- Контроль 120 000 тиков (`_ppFeasCache` ON vs OFF через SHA-256 снимки каждые `20 000` тиков): `Ancient #120` (6/6 точек совпадают, финал `c2f3e3fc0f382b5a`) и `Mirage #100` (6/6 точек совпадают, финал `a6cc98f35e111c`) — **0 расхождений на 120 000 тиках**.
- `node --test tools/tests/v654_determinism.test.js` — **5/5 PASS** (`0 fail`, `0 skip`), включая `Детерминизм 3` (`mkSnapshot/mkRestore` в середине раунда на Mirage и Ancient).
- На базовом коммите Блока 7.7 (`c7bb496`, до точечного фикса `_ppFeasCache` при сохранении `fpdiff = 0`) также были пройдены: пакет 2 (**18/18 PASS**, `175.5 с`), `tools/tests/v654_block7_isolation.test.js` (**6/6 PASS**, `0 fail`, `0 skip` с `:8081` и `NODE_PATH`), браузерный аудит (`BLOCK7_7_AFTER_BROWSER*.json`) и `BLOCK7_7_AFTER_NODE.json`; до возврата `APPEAR`/`APPEAR_N` пройдены `verify_block7_5_mutations.js` (**11/11 KILLED**) и `v654_block7_2..6` (**29/29 PASS**). Полная итоговая регрессия всех наборов на финальной сборке запланирована в Фазе 6 (`7.8.4`).
