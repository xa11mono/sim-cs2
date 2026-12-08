# D2_PERF_REPORT — этап D2: производительность, память и отсутствие статтеров

**Дата:** 08.12.2026  
**Ветка и worktree:** `v652-x20` (`C:\Projects\sim-cs2-v647a\scratch\v651-perf`)  
**База сравнения:** `v650` (`5ba8d85`), `v651` Qwen (`5853796`), `v652-d1` (`9f7d232`), `v652-d2` (текущий кандидат)  
**Сырые артефакты замеров:**  
- D1 baseline: [rebuild/perf-audit/d1_baseline/](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d1_baseline/node_h1_v652.json) (`node_h1_v650_v651.json`, `node_h1_v652.json`, `browser_v650.json`, `browser_v651.json`, `browser_v652_smoke.json`)  
- D2 профиль и результаты: [profile_before.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d2_results/profile_before.json), [profile_after.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d2_results/profile_after.json), [node_ticks_d1_vs_d2.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d2_results/node_ticks_d1_vs_d2.json), [worker_measure_mirage.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d2_results/worker_measure_mirage.json), [worker_measure_ancient.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d2_results/worker_measure_ancient.json), [browser_d2_matrix.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d2_results/browser_d2_matrix.json)

---

## 1. Окружение и методика (P-01..P-12)

- **Железо (P-01):** Windows 10, AMD Ryzen 7 7800X3D, 15.6 ГБ RAM, NVIDIA GeForce RTX 3070 (`ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 (0x00002484) Direct3D11 vs_5_0 ps_5_0, D3D11)`).
- **Рантаймы:** Node.js `v24.21.0`, Python `3.10.6`, Microsoft Edge (`headless: false`, аппаратный WebGL2, 1600×900), Chromium Headless для `worker_check.js --measure=20` и `frame_apply_check.js`.
- **Разделение измерений (P-02..P-05):**
  1. **Ядро Node без показа и без оверхеда (`bench_node_clean.js` → `node_ticks_d1_vs_d2.json`):** матч №3 (`20 000` тиков после JIT-прогрева `1500` тиков на матче №1), раздельно `all`, `live`, `freeze` и первые live-тики раундов.
  2. **Инструментированный профиль (`prof_d2.js` → `profile_before.json` / `profile_after.json`):** разложение пиков `>20 мс` по функциям (`buildWaypointPath`, `r7PathStale`, `luBehind`, `bombPathLen`, `nadeSolve`).
  3. **Канал Worker → страница (`worker_check.js --measure=20`):** байт/кадр, `enc_ms_avg`, `dec_ms_avg`, `apply_ms_avg`, `page_ms_max`, `long_by_transfer`, `long_tasks_all`.
  4. **Реальный браузер Edge WebGL2 (`d2_browser_matrix.js`):** обязательные проверки `D3.on === true`, `drawCalls > 0`, `pageErrors === []`, `consoleErrors === []`; сценарии: холодная загрузка, тёплый reload, 45 с live 3D, 20 с FP, 20 с 2D, 3-матчевый soak (по 8 с на матч), пауза / `-10s` / `/_api/marks` + lazy load.

---

## 2. Реализованные оптимизации этапа D2

| Узел / проблема | Причина до D2 | Решение в D2 (`v652-x20`) |
|---|---|---|
| **HTTP `/_api/marks` и память браузера** | [serve.py](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/tools/marks/serve.py) при каждом открытии отдавал все 10 отметок целиком (`313 596 964` байт JSON, `~2.9 с`, двойная копия `doc+raw`), раздувая JS Heap до `2.5–3.7 ГБ`; все `.bin` шли с `Cache-Control: no-store`; `/favicon.ico` давал `404` | Кэш метаданных `_MARKS_META_CACHE` по `(mtime_ns, size)`; `GET /_api/marks` по умолчанию отдаёт только метаданные (`410 744` байт, без `raw`), добавлен `GET /_api/marks/<id>` с ленивой догрузкой в [marks.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/src/marks.js); добавлены `ETag`, `If-None-Match` (`304`), `do_HEAD`, `Range` и `Cache-Control: public, max-age=3600` для `.bin/.woff2/.png/.wasm`; `/favicon.ico` отдаёт `204` |
| **`R-5`: скрытая 2D-отрисовка под 3D** | `d3Draw2D()` в [view3d.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/view3d.js) создавала `Proxy`-заглушку холста (`D3_NULLCTX` / `D3_NULLGRAD`) и прогоняла весь 2D-контур ради обновления DOM HUD и `_visFacing` | Извлечены `countLiveContacts()` / `updateVisFacing()` ([draw-map.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/draw-map.js)) и `drawHud()` ([draw.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/draw.js)); `d3Draw2D()` обновляет только логику HUD без 2D-рисования |
| **`H-3 / C-7`: трафик Worker (`~290–451 КБ/кадр`)** | Worker пересылал каждый тик полный `frameTake()` (включая десятки неизменяемых таблиц `TEAM_LOGO`, `TEAMK`, `nadeFlags`, `REACH` и все ИИ-поля ботов) + лишний `structuredClone` | Версионированный delta-протокол в [snapshot.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/src/snapshot.js), [core_build.py](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/tools/node/core_build.py) и [app.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/app.js): `__epoch`, `__seq`, `__full` (keyframe каждые 128 кадров или при сбросе), проекция ботов по `FRAME_BOT_FIELDS` (137 полей вместо ~458) через `frameBotMap()` с сохранением ссылок `bomb.carrier === bots[i]`, авто-`resync` при пропуске `seq`, пропуск двойного `mkPack` для горячих полей |
| **`r7PathStale()` O(N) скан графа** | При каждом вызове `r7Path()` проверялось 2 544 узла `zoneGraph` на предмет мутации (20–34 мс на пиковых тиках при 900–1526 вызовах) | Введён инкрементный счётчик `NAV_GRAPH_VER` + сеттер `navGraphBump()` ([paths.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/nav/paths.js), [levels.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/nav/levels.js), [snapshot.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/src/snapshot.js)); `r7PathStale()` в [path-search.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/nav/path-search.js) работает за O(1) |
| **Шторм `luBehind` / `lineupTick` (`t=14992`, `571.8 мс`)** | В [lineups.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/nades/lineups.js) `luSpotFor()` пересчитывался без кэша внутри тика (726 вызовов `luBehind` → 1 526 `r7Path`), а `luBehind` всегда строил путь `F -> P` даже при заведомом переборе по прямой | Внутри `lineupTick()` добавлен по-тиковый кэш `_luSpotC`; в `luBehind()` добавлен математически точный быстрый отсев по неравенству треугольника (`mF + hypot(F, P) - mP > lim`) перед `buildWaypointPath(F -> P)` |
| **Шторм `bombPathLen` в `pickSaveSpot` (`t=15389/19518`, `195 мс`)** | [bomb.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/match/bomb.js) не кэшировал `bombPathLen` для знания CT (`src !== bomb`), а `pickSaveSpot` ([save-retake.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/team/save-retake.js)) звал `bombDamageAt` на всех ~650 точках до дешёвых проверок | Добавлен кэш `BOMB_PATH_C` по ключу `(matchNum, roundNum, NAV_GRAPH_VER, fireTick, src.xyz)` и перенесены O(1)-фильтры (`CT_SPAWN`, `evalTravel` по прямой, `dT < 500`, `hasLOS`) до `bombDamageAt` |
| **Остаток `t=961` и интерполяция 3D Worker** | В [sites-spots.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/map/sites-spots.js) `spotExposureWarmTick` грел по 3 узла/тик; `ctProZones` грелся только в бою; `d3WorkerPose` ([view3d-frame.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/view3d-frame.js)) мог интерполировать через телепорт при респауне/перемотке | Прогрев `spotExposureWarmTick` расширен `3 → 12`, добавлен пошаговый прогрев `W.pz` (`ctProZones`) в `planWarmTick("CT")` ([tactics.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/engine/team/tactics.js)); в `d3WorkerPose()` добавлен teleport guard (`>120 px` XY, `>80` Z, `!bot.alive`) и сглаживание джиттера доставки 1-тиковых пакетов |

---

## 3. Сводная таблица результатов (до / после)

### 3.1. Чистый профиль симуляции в Node (`20 000` тиков, матч №3, `node_ticks_d1_vs_d2.json` и `node_h1_*.json`)

> **Примечание по сопоставимости:** столбцы `v650` и `v651` взяты из замера D1 (`liveStats`, 5 раундов / 22.9–32.5 тыс. live-тиков), а парные `v652-d1` и `v652-d2` измерены идентичным скриптом `bench_node_clean.js` (ровно `20 000` тиков после 1500 тиков JIT-прогрева).

| Метрика (мс / шт.) | `v650` (D1 live) | `v651` Qwen (D1 live) | `v652-d1` (20k чистый) | **`v652-d2` (20k чистый)** | Изменение `d1 → d2` |
|---|---:|---:|---:|---:|---:|
| **Mirage:** `all avg / p50 / p95 / p99` | `— / 2.21 / 10.75 / 17.68` (live) | `— / 2.20 / 10.84 / 18.15` (live) | `3.34 / 1.76 / 11.60 / 19.39` | **`3.16 / 1.74 / 11.09 / 18.42`** | `avg -5.4%`, `p99 -5.0%` |
| **Mirage:** `max` (худший тик) | `583.80` | `531.63` | `546.28` | **`175.45`** | **−67.9% (в 3.1× ниже)** |
| **Mirage:** тиков `>15.625 / >50 / >100 мс` | `349 / — / —` | `354 / — / —` | `410 / 36 / 12` | **`348 / 31 / 10`** | `−15.1% / −13.9% / −16.7%` |
| **Mirage:** 1-й live тик `r1@961` / `t=14992` *(профиль)* | `65.03` / `—` | `68.17` / `—` | `56.93` / `571.80` | **`55.03` / `164.52`** | `−3.3%` / **−71.2%** |
| **Ancient:** `all avg / p50 / p95 / p99` | `— / 1.70 / 7.52 / 15.47` (live) | `— / 1.72 / 7.54 / 15.36` (live) | `2.90 / 1.91 / 8.50 / 16.00` | **`2.31 / 1.51 / 7.30 / 14.62`** | `avg -20.4%`, **`p99 < 15.625`** |
| **Ancient:** `max` (худший тик) | `296.70` | `295.82` | `207.16` | **`169.36`** | **−18.2%** |
| **Ancient:** тиков `>15.625 / >50 / >100 мс` | `317 / — / —` | `319 / — / —` | `208 / 15 / 4` | **`184 / 22 / 7`** | `>15.625: −11.5%` |
| **Ancient:** 1-й live тик `r1@961` | `77.94` | `72.77` | `59.12` | **`55.53`** | **−6.1%** |

*(Примечание: на Ancient на тиках >50 мс в `d2` отразились 2 раунда вместо частичной выборки из-за сдвига момента сброса `PATHQ_N > 6000` на тике `5789`, подробнее см. §5).*

### 3.2. Передача кадров Worker → страница (`worker_check.js --measure=20`)

| Карта | Кадров / с (FPS) | Тиков за 20 с | `bytes_avg` | `bytes_max` | `enc_ms_avg` | `dec_ms_avg` | `apply_ms_avg` | `page_ms_max` | `long_by_transfer` / `long_tasks_all` |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **Исторический ориентир (`v649/v650`)** | `—` | `—` | `~290–451 КБ` | `—` | `—` | `~8.8% self` | `—` | `—` | `—` |
| **Mirage `v652-d2`** | `59.0` (`1181`) | `1280` | **`79 376 Б` (77.5 КБ)** | `256 573 Б` | `2.76` | `0.47` | `0.06` | `1.8` | **`0` / `0`** |
| **Ancient `v652-d2`** | `59.5` (`1189`) | `1280` | **`77 931 Б` (76.1 КБ)** | `246 573 Б` | `2.49` | `0.46` | `0.07` | `1.9` | **`0` / `0`** |

### 3.3. Реальный браузер Microsoft Edge WebGL2 (`RTX 3070`, `1600×900`, `browser_d2_matrix.json` vs D1)

| Метрика | Mirage `v650` | Mirage `v651` | **Mirage `v652-d2`** | Ancient `v650` | Ancient `v651` | **Ancient `v652-d2`** |
|---|---:|---:|---:|---:|---:|---:|
| **GET `/_api/marks` (размер / мс)** | `313.6 МБ / 2949` | `313.6 МБ / 2945` | **`410.7 КБ / 7.1 мс` (meta)** | `313.6 МБ / 2852` | `313.6 МБ / 2842` | **`410.7 КБ / 6.5 мс` (meta)** |
| **Lazy load 1 метки (`/_api/marks/<id>`)** | `n/a` | `n/a` | **`108.0 мс`** | `n/a` | `n/a` | **`98.8 мс`** |
| **Холодная / тёплая 3D-готовность (`d3ReadyMs`)** | `166 / —` | `699 / —` | **`666 / 2 мс`** | `85 / —` | `594 / —` | **`591 / 1 мс`** |
| **Live 3D (45 с) avg FPS / 1% low / 0.1% low** | `198.9 / 128.9 / —` | `199.2 / 138.9 / —` | **`199.6 / 161.2 / 66.5`** | `198.3 / 105.6 / —` | `199.4 / 150.3 / —` | **`199.9 / 188.0 / 137.2`** |
| **Live 3D frametime `p50 / p95 / p99 / max` (мс)** | `5.0 / 5.1 / 5.1 / 50.0` | `5.0 / 5.1 / 5.1 / 35.0` | **`5.0 / 5.1 / 5.1 / 35.0`** | `5.0 / 5.1 / 5.1 / 115.1` | `5.0 / 5.1 / 5.1 / 55.0` | **`5.0 / 5.1 / 5.1 / 10.0`** |
| **Live 3D кадры `>16.7 / >33.3 / >50 / >100 мс`** | `8 / 3 / 0 / 0` | `8 / 2 / 0 / 0` | **`2 / 1 / 0 / 0`** | `7 / 5 / 3 / 1` | `4 / 3 / 1 / 0` | **`0 / 0 / 0 / 0`** |
| **Live 3D `tickRate` / `drawCalls avg` / `longTasks`** | `64.05 / 216 / 0` | `63.99 / 219 / 0` | **`64.08 / 224 / 0`** | `63.86 / 293 / 1 (61ms)` | `64.01 / 316 / 0` | **`64.06 / 328 / 0`** |
| **JS Heap Live 3D `start → max` (МБ)** | `1069 → 2076` | `1550 → 2505` | **`192.4 → 487.2 (−5.1×)`** | `832 → 2123` | `1293 → 3727` | **`323.1 → 496.5 (−7.5×)`** |
| **FP 3D (20 с): FPS / 1% low / `dc` / `max мс` / `lt`** | `—` | `—` | **`199.4 / 151.9 / 173 / 30 / 0`** | `—` | `—` | **`199.4 / 152.0 / 291 / 35 / 0`** |
| **2D (20 с): FPS / 1% low / `max мс` / `lt`** | `—` | `—` | `197.4 / 85.1 / 135 / 0` | `—` | `—` | `199.3 / 146.3 / 20 / 0` |
| **3-матчевый soak 3D (`d3Active`, `dc > 0`)** | `—` | `—` | **3/3 OK** *(m1 `lt=2` / m2-3 `lt=0`)* | `—` | `—` | **3/3 OK** *(`lt=0` во всех 3)* |
| **`pageErrors` / `consoleErrors`** | `[] / 2×404` | `[] / 2×404` | **`[] / []`** | `[] / 2×404` | `[] / 1×404` | **`[] / []`** |

---

## 4. Оценка целесообразности переноса на Rust / Go (§4.5 мастер-плана)

Проверены горячие подсистемы проекта по факту измерений и доступного инструментария:
1. **HTTP-сервер (`tools/marks/serve.py`):** исторически однопоточный Python-сервер тормозил из-за выдачи `313.6 МБ` JSON на `/_api/marks` и отсутствия HTTP-кэширования для `.bin`. После разделения метаданных/ленивой загрузки (`313.6 МБ → 410 КБ`, `6.5–7.1 мс`), `ETag`/`304`/`Range`/`do_HEAD` и `ThreadingTCPServer` узкое место I/O устранено полностью. При тёплой перезагрузке 3D поднимается за `1–2 мс`. Переписывание сервера на Go/Rust не даёт практического выигрыша при усложнении Windows-сборки (тем более `cargo` и `go` отсутствуют в `PATH` окружения).
2. **Пути и 3D-трассировка:** горячая подсистема поиска путей `zoneDijkstra` и трассировки `m3Cast`/`m3NadeTrace` уже перенесена в существующий Rust WASM-модуль `tools/r7/kernels`. Главной причиной тормозов были не вычисления WASM, а O(N)-проверка `r7PathStale` в JS и алгоритмические повторы (`luBehind`, `bombPathLen`, `pickSaveSpot`), которые устранены алгоритмически и кэшами с 100%-ным паритетом на Mirage.
3. **Вердикт §4.5:** оставляем текущий многопоточный Python `serve.py` + существующий Rust WASM `r7`; дополнительная миграция подсистем на Rust/Go отклонена как не оправданная end-to-end.

---

## 5. Честные замечания, паритет и остатки до D4

1. **Паритет вычислений:**
   - **Mirage:** 100% бит-в-бит совпадение `h9000` (`3186558985`) и `hEnd` (`2343616580`) на `15 000` тиках против D1 (`b0406a2`), при этом счётчик `PATHQ_N` сократился в 2.1× (`1733 → 823`).
   - **Ancient:** полное совпадение вплоть до тика `5788` (`772528621`); на тике `5789` происходит расхождение из-за того, что прогрев `ctProZones` во фризтайме (`tick 930`: `91 → 106` записей) сдвигает тик планового сброса `PATHQ_N > 6000` на 15k-матчевом отрезке. Строгие инварианты `inv_run.js --strict` (`15 000` тиков) на обеих картах пройдены (`EXIT=0`, `I-01 = I-04 = I-14 = I-21 = 0`).
2. **Worker (`--layers=1`) на Ancient:** `worker_check.js dist/sim-ancient-w.html` без `--layers=1` полностью совпадает попиксельно на тиках `3000` (`443494613`) и `9000` (`3496630247`). С флагом `--layers=1` выявляется pre-existing расхождение отладочных слоёв (`BZ`, `DLOG`, `GEO`, `MAP`, `SITES`), которое воспроизводится и в базовом `frame_apply_check.js` без delta-протокола.
3. **Остаточные пики `nadeSolve` (`160–236 мс` в Node):** по диагностике на Mirage (`task-611`) оставшиеся редкие спайки приходятся не на статические лайнапы, а на динамические броски с ненулевой скоростью игрока `vel` (68–198 мс, непредсказуемые на этапе офлайн-bake без сетки скоростей) и на редкие уточнения с иной высотой `z`. Эти случаи не маскируются в обход физики в D2 и переносятся на этап **D4** (расширение предрасчёта + база/индекс Nades.ai).
4. **Gate-проверки кандидата D2:** `sim.js check` — PASS (0 ошибок), `sim.js l0` — PASS (`8/8`, `14.9 с`), `v652_d2_perf.test.js` — PASS (`2/2`), `frame_apply_check.js` Mirage — PASS (`--layers=1`), `worker_check.js` Mirage (`--layers=1`, `--modes`, `--measure=20`) и Ancient (`--measure=20`, базовый parity) — PASS, `inv_run.js --strict` (Mirage & Ancient) — EXIT 0.
