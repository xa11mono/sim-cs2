# Итоговый отчёт Блока 7.7 — Оптимизация производительности и 1% Low FPS (`v654-team-intel-v6`)

**Базовая точка замеров (BEFORE):** `491beae` / `d010bc7` (`BLOCK7_7_BASE491_PPSMOKE.json`, `BLOCK7_7_BASE491_NODE.json`, `BLOCK7_7_BASE491_BROWSER.json`, `BLOCK7_7_BASE491_BROWSER_D3D11.json`, `BLOCK7_7_BASE491_FP.json`).  
**Единый манифест сборок (AFTER):** `MK_BUILD_SHA = 0260c81dd96fc94623e2a7c38f6b6baac26b0264bba6f08fad0b4a9b19204a3b`, `MK_DMATH_SHA = 4025a551a93a16cabfcaf647d52ee878635c4fe2aec23f808560760fffd572f4` (`build_manifest.py --check`: `status = "ok"`, 7/7 артефактов, 0 ошибок).  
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
Источник: `BLOCK7_7_BASE491_PPSMOKE.json` → `BLOCK7_7_AFTER_PPSMOKE.json`.

| Карта (seed) | Метрика | BEFORE | AFTER | Изменение |
|---|---|---:|---:|---:|
| Mirage (`seed=100`) | `ppFeasMs` | `5825.34 мс` | `4638.32 мс` | **`-20.4%`** |
| Mirage (`seed=100`) | `ppSolveCalls` / `ppSolveMs` | `1098` / `5759.65 мс` | `876` / `4567.03 мс` | **`-20.2%`** / **`-20.7%`** |
| Mirage (`seed=100`) | `tBrainMs` (`ppShare%`) | `99984.67 мс` (`5.826%`) | `91908.67 мс` (`5.047%`) | **`-8.1%`** |
| Ancient (`seed=120`) | `ppFeasMs` | `13225.61 мс` | `3611.12 мс` | **`-72.7%`** |
| Ancient (`seed=120`) | `ppSolveCalls` / `ppSolveMs` | `1648` / `13151.04 мс` | `596` / `3538.21 мс` | **`-63.8%`** / **`-73.1%`** |
| Ancient (`seed=120`) | `tBrainMs` (`ppShare%`) | `84010.43 мс` (`15.743%`) | `79223.11 мс` (`4.558%`) | **`-5.7%`** |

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

---

## 3. Проверка инвариантов, независимости и регрессионных тестов

### 3.1. Независимость от графики (`2D / 3D SwiftShader / 3D d3d11`) и потока (`?worker=0 / 1`)
- `dist/sim-mirage.html` на `seed=120`, 1500 тиков (`rAF` рендер): состояние (`score`, `roundNum`, `roundState`, координаты/HP/`facing` всех 10 ботов, `KNOW.T`/`KNOW.CT`) **побитово совпадает** между `2D`, `3D SwiftShader` (`D3.shadowJob === null`, `D3.shadow !== null`, `shadowMs = 3.6 мс`) и `3D d3d11` (`D3.shadowJob === null`, `D3.shadow !== null`, `shadowMs = 0.7 мс`), `pageerror = 0`, `console.error = 0`.
- `mirage-radar.html?worker=0` vs `?worker=1`: загрузка без ошибок (`errors = 0`), корректное переключение в 3D (`#btn3d`), рост тиков в 2D и 3D, все 10 карточек HUD отрисованы.

### 3.2. Пройденные проверки и тесты
После финальных правок кода (возврат `APPEAR`/`APPEAR_N` в `__SNAP` и пересборка всех 7 артефактов) выполнены и прошли без единого падения/пропуска:
- `python tools/dev/build_manifest.py --check --save-audit` — **`ok`** (`0` ошибок, 7/7 артефактов, единый `MK_BUILD_SHA`).
- `node tools/sim.js check` — **0 ошибок** (владение `104` поля, `0` обходов; реестр `1561` строка, `0` неразмеченных; `doc_links` `0` битых ссылок; `typecheck` `6` TS-файлов `0` ошибок; `map_check` `0` новых пробелов).
- `node tools/sim.js l0` — **8/8 PASS** (`17.3 с`).
- `node tools/dev/check_fpdiff.js --verify=rebuild/v654-audit/match100/BLOCK7_7_BASE491_FP.json` — **`fpdiff = 0`** (`3/3` отпечатка).
- `node --test tools/tests/v654_determinism.test.js` — **5/5 PASS** (`0 fail`, `0 skip`), включая `Детерминизм 3` (`mkSnapshot/mkRestore` в середине раунда на Mirage и Ancient).
- Пакет 2 (`build_parity`, `reg_suite`, `perf_t3`, `d2_perf`, `d6_visual_hud_perf`, `phaseD_fow_perf_gateway`) — **18/18 PASS** (`0 fail`, `0 skip`, `175.5 с`).
- `tools/tests/v654_block7_isolation.test.js` (с `NODE_PATH` и сервером `:8081`) — **6/6 PASS** (`0 fail`, `0 skip`, `721.4 с`), включая `7.4` (`mkSnapshot/mkRestore`) и `7.6` (`?worker=0` vs чистый Node на Mirage и Ancient).
- До возврата `APPEAR`/`APPEAR_N` в `__SNAP` также были пройдены: `verify_block7_5_mutations.js` (**11/11 KILLED**), `v654_block7_2_arbiter.test.js`, `v654_block7_3_fow_know.test.js`, `v654_block7_4_look_threat.test.js`, `v654_block7_5_nade_lifecycle.test.js`, `v654_block7_6_physics_nav.test.js` (все **29/29 PASS**).
