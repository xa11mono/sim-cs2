# Блок 7.7 — Read-Only Базовая диагностика производительности (после Блока 7.5)

> **Статус:** Read-only базовый замер на завершённом Блоке 7.5 (без оптимизаций кода ядра или рендерера).  
> **Источники данных:**  
> - `rebuild/v654-audit/match100/BLOCK7_7_PERF_NODE.json` (`tools/dev/perf_audit.js --map both --ticks 18000`, `seed=120`)  
> - `rebuild/v654-audit/match100/BLOCK7_7_PERF_BROWSER.json` (`tools/page/perf_browser_audit.js`, временный HTTP-сервер `127.0.0.1:18086`, 40с на сценарий, default headless)  
> - `rebuild/v654-audit/match100/BLOCK7_7_PERF_BROWSER_D3D11_3D.json` (`tools/page/perf_browser_audit.js --modes worker-3d --gpu d3d11`)  
> - `rebuild/v654-audit/match100/BLOCK7_7_WEBGL_PROBE.json` (`WEBGL_debug_renderer_info` для `default`, `d3d11`, `swiftshader`)  
> - Агрегат: `rebuild/v654-audit/match100/BLOCK7_7_PERF_READONLY_BASELINE.json`

---

## 1. Производительность ядра Node (`18000` тиков, `seed=120`)

| Карта | Режим | avg (мс) | p1 (мс) | p95 (мс) | p99 (мс) | p99.9 (мс) | max (мс) | `>16.67` | `>33` | `>50` | `>100` | heapGrowth (MB) | `airStuck20`/`stuck64`/`errs` |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| Mirage | `normal` | `4.243` | `23.578` | `11.18` | `17.49` | `29.12` | `117.388` | `213` | `8` | `4` | `2` | `170.61` | `0` / `0` / `0` |
| Mirage | `diag` | `4.177` | `22.494` | `11.022` | `16.91` | `27.399` | `95.947` | `195` | `8` | `4` | `0` | `7.05` | `0` / `0` / `0` |
| Ancient | `normal` | `3.958` | `24.162` | `10.508` | `15.769` | `33.074` | `124.076` | `157` | `17` | `4` | `2` | `16.33` | `0` / `0` / `0` |
| Ancient | `diag` | `3.969` | `24.056` | `10.529` | `15.867` | `33.201` | `106.407` | `156` | `17` | `4` | `2` | `38.45` | `0` / `0` / `0` |

### Распределение по подсистемам и вызовам (`normal`, 18000 тиков)

| Метрика | Mirage (`normal`) | Ancient (`normal`) |
|---|---|---|
| `tBrainMs` | `13199.78 мс` (`14480` вызовов) | `18608.36 мс` (`13251` вызовов) |
| `ctBrainMs` | `8304.49 мс` (`14480` вызовов) | `9422.61 мс` (`13251` вызовов) |
| `stepBotMs` | `6235.4 мс` (`151180` вызовов) | `6171.42 мс` (`142080` вызовов) |
| `lookMs` | `2200.81 мс` (`lookPlan: 5082`) | `2265.66 мс` (`lookPlan: 4913`) |
| `beliefMs` | `670.6 мс` (`14480` вызовов) | `563.55 мс` (`13251` вызовов) |
| `frameMakeAvgMs` (`64` вызова) | `8.377 мс` | `2.016 мс` |
| `mkSnapshotAvgMs` (`8` вызовов) | `110.17 мс` | `62.662 мс` |
| `hasLOS` / `hasVision` | `5 648 355` / `558 546` | `3 448 392` / `356 158` |
| `buildWaypointPath` / `pathPts` | `96 891` / `222 726` | `78 905` / `182 147` |

- **Главные пики в Node:** `tick=960` (`Mirage 117.388 мс`, `Ancient 124.076 мс`, одновременно `mod4/8/16/32/64=true`, пик `tBrainMs` + `ctBrainMs` + `beliefMs` и `buildWaypointPath`), а также `tick=17059` на Mirage (`109.369 мс`, `ctBrainMs=68.265 мс`, `buildWaypointPath=751`) и `tick=13727`/`16047` на Ancient (`84.141`/`106.709 мс`).
- **Сериализация и память (`frameMake` / `mkSnapshot`):** стоимость `mkSnapshot` достигает `110.17 мс` (Mirage) и `62.662 мс` (Ancient); в браузерном прогоне `framePackedBytes = 295 738` (Mirage) / `295 977` (Ancient), причём основную долю `frame` составляют `bots` (~`166` / `161` KB), `TEAMK` (~`42` / `44` KB), `nadesInAir` (`40` KB на Ancient) и `SHOW_Q` (~`23` / `21` KB), а в snapshot доминируют `WPM` (`3.15` / `1.96` MB), `NAV_ID` (`919` / `622` KB) и `PLAYER_PHOTO` (`570` KB).

---

## 2. Браузерные режимы и сравнение WebGL Renderer (`default` vs `d3d11`)

### Проба `WEBGL_debug_renderer_info` (`BLOCK7_7_WEBGL_PROBE.json`)

| Конфигурация флагов Playwright Chromium | `unmaskedVendor` | `unmaskedRenderer` |
|---|---|---|
| `default` (`--enable-precise-memory-info`) | `Google Inc. (Google)` | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` |
| `d3d11_hw_flags` (`--use-gl=angle --use-angle=d3d11 --ignore-gpu-blocklist`) | `Google Inc. (NVIDIA)` | `ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11)` |
| `swiftshader_flags` (`--use-angle=swiftshader --enable-unsafe-swiftshader`) | `Google Inc. (Google)` | `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` |

### Результаты `perf_browser_audit.js` (40с окно, `1600x1000`)

| Карта | Режим | GPU | avg FPS | 1% Low FPS | 0.1% Low FPS | p99 (мс) | max (мс) | `>33` / `>50` | `staleTickPct` (`maxRun`) | heapGrowth (MB) |
|---|---|---|---:|---:|---:|---:|---:|---|---|---:|
| Mirage | `worker-2d` | `default` | `68.0` | `53.6` | `24.0` | `16.8` | `49.9` | `2` / `0` | `17.04%` (`21`) | `+4.05` |
| Mirage | `main-2d` | `default` | `66.8` | `20.5` | `8.0` | `16.8` | `133.3` | `12` / `7` | `0%` (`0`) | `+126.32` |
| Mirage | `worker-3d` | `default` (SwiftShader) | `4.9` | `3.2` | `3.2` | `300.0` | `316.6` | `176` / `176` | `12.06%` (`1`) | `-48.81` |
| Mirage | `worker-3d` | `d3d11` (RTX 3070) | `67.4` | `53.7` | `29.9` | `16.8` | `33.4` | `2` / `0` | `16.55%` (`23`) | `+13.06` |
| Mirage | `worker-diag` | `default` | `68.3` | `59.5` | `59.5` | `16.8` | `16.8` | `0` / `0` | `19.6%` (`10`) | `+107.69` |
| Ancient | `worker-2d` | `default` | `70.2` | `49.1` | `17.1` | `16.8` | `66.7` | `2` / `1` | `19.25%` (`11`) | `+152.88` |
| Ancient | `main-2d` | `default` | `70.1` | `20.7` | `7.1` | `16.8` | `166.7` | `19` / `8` | `0%` (`0`) | `+142.08` |
| Ancient | `worker-3d` | `default` (SwiftShader) | `3.9` | `0.1` | `0.1` | `949.9` | `10149.6` | `142` / `136` | `18.82%` (`1`) | `-39.89` |
| Ancient | `worker-3d` | `d3d11` (RTX 3070) | `70.8` | `59.5` | `59.5` | `16.8` | `16.8` | `0` / `0` | `19.29%` (`11`) | `-19.79` |
| Ancient | `worker-diag` | `default` | `70.6` | `59.5` | `59.5` | `16.8` | `16.8` | `0` / `0` | `19.91%` (`11`) | `+179.83` |

*(Примечание: во всех браузерных сценариях зафиксирована 1 посторонняя запись `console.error: Failed to load resource: the server responded with a status of 404 (Not Found)` при 0 `pageerror` и `browserReg014.same === true` с `diffCount: 0` на обеих картах).*

---

## 3. Ключевые выводы для планирования Блока 7.7

1. **Просадка `worker-3d` до `3.9–4.9 FPS` и `10.15с` паузы в дефолтном headless-прогоне обусловлена программным SwiftShader:** при явном включении аппаратного `d3d11` (`RTX 3070`) `worker-3d` выходит на `67.4` / `70.8 avg FPS` (`1% Low` `53.7` / `59.5 FPS`, `over50: 0`), хотя остаётся задача Блока 7.7 (`AUD-021`) по переводу синхронного `d3BuildShadow()` (`2048x2048`) в асинхронную/чанковую инициализацию (видную на `loading`/`freezeSpans maxMs ~176–197 мс`).
2. **Главные реальные проблемы в основном UI-потоке и Worker-конвейере:**
   - В `main-2d` (`?worker=0`): сильные провалы `1% Low FPS` (`20.5` / `20.7`) и `0.1% Low` (`8.0` / `7.1`, `maxMs 133.3–166.7 мс`) из-за тяжёлых тиков ядра (`maxWorkMs 108.2–108.6 мс` в `live`) и роста JS Heap (`+126..142 MB`).
   - В `worker-2d` и `worker-3d (d3d11)`: около **`16.5%–19.9%` кадров** имеют `staleTick` (последовательно до `10–23` кадров без обновления тика воркера), а `freezeSpans.maxMs` достигает `397–487 мс` в `worker-2d` (`heapGrowth +152.88 MB` на Ancient).
   - В ядре (Node): основные цели оптимизации — тяжелые пики `tBrainMs`/`ctBrainMs`, `buildWaypointPath` (`78–97k` вызовов за `18k` тиков), `hasLOS` (`3.45–5.65M` вызовов) и размер/стоимость `mkSnapshot` (`63–110 мс`, `WPM` + `NAV_ID` + `PLAYER_PHOTO`).
