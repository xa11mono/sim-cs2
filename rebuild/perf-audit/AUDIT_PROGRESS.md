# AUDIT_PROGRESS — аудит производительности sim-cs2 (v649, начат 07.12)

Ревизия: v649 (CHANGELOG 06.12; дерево не менялось с 06.12 22:00 — проверено 07.12 00:29). Целевая машина: эта (Ryzen 7 7800X3D / 16 GB / RTX 3070 / Win10) — числа ниже есть числа владельца, не облака.
Ограничения соблюдаются: 8080 не тронута (измерения blackbox через UI-клики); игровая логика не изменяется; инструментальные сборки — `.tmp/audit/page-*.html` (build.py с `NADEGUESS_BAKING=1`, injection nadeguess из data при старте); один Chromium за раз, тяжёлые прогоны последовательно.

## Опора (не повторять)
- `docs/reports/audit_2026-11-24/stage3/PERFORMANCE_PLAN.md` (24.11, код 334860d, облако): кандидаты К-1…К-10, базовые тики Ancient 5.4 / Mirage 7.9 мс (до v648 64-Гц!), «3D-вид не мерился».
- `rebuild/evidence/R6/*`: prof_share (К-доли), k6_tick_prof (одиночные тики), memrel/memgrow (память), r6_memory_speed.json (память после v640a: 99→118 МБ, triPl освобождён; скорость 5.4–5.6 мс/тик Node Ancient; m3Cast 14% повторов).
- `tools/measure/frame_prof.js`/`tick_prof.js` (М146) — метод обёрток; `procguard.py` — лимиты.
- Аудит механик 06.12 (`rebuild/mechanics-audit/`) — пересечения: П-01 подбор бросков (закрыт v649), H2a якорь-гранаты, К-9 3D.

## Инструмент
- `_pf.js` — харнесс: rAF-фреймы (p50/95/99/99.9/max, пороги 16.67/33.3/50/100), время тиков (полное распределение + фаза), GC/longtask observer, CDP Profiler (self/incl топ-40), CDP Performance метрики посекундно, D3.stats (drawCalls/tris/chunks/shadowMs), WK_STAT (передача Worker), nvidia-smi CSV-поллер, blackbox-режим для 8080 (только UI+внешние зонды).
- `_static.js` — сервер 8791 (корень проекта, только чтение).
- `_fp_scan.js/_fp_live.js/_fp_probe*.js` — FP-обход (дефект наблюдателя, см. FP_OBSERVER_DEFECT.md).

## Матрица прогонов (статус)
| # | Прогон | Файл результата | Статус |
|---|---|---|---|
| B1 | 2D live headless Mirage м3 25с | m_2d_headless.json | готово |
| B2 | 3D live headless (SwiftShader) Mirage | m_3d_headless.json | готово |
| B3 | 3D live GPU (Edge) Mirage м3 30с | m_3d_gpu.json + .gpu.csv | готово |
| F1–F4 | FP-сканы m3/m7/m11 + ancient | fp_scan_*.json | готовы |
| F5 | FP полные сканы 2 раунда + SMOKEIN | fp_scan_*_full.json | идёт |
| P1–P8, H1 | перемерено цепочкой-3 (dc>0 подтверждён); цепочка-2 с меткой 3d была 2D (следствие R-1) — помечено в матрице | STRESS_TEST_MATRIX.md | завершено |
| FP-дефект | корень: mkMatchClean-сброс D3; демо `_fp_toggle_steps.js` | FP_OBSERVER_DEFECT.md | завершено (правка не вносилась) |
| Итог | PERFORMANCE_AUDIT/METRICS/HOTSPOTS, RENDERING, COMPLEXITY, ROADMAP, report.html | — | готово |

## Найденное уже
- Дефект FP-обзора (однотонный экран) — зафиксирован как отдельная задача; механизм: у FP-глаза нет проверки коллизий (`view3d-frame.js:153`), принудительное помещение глаза в солид даёт ровно описанный кадр; в чистом профиле на матках 3/7/11 обеих карт INSIDE/WALL35/VIEWBLOCKED не всплывают — случай привязан к состоянию сессии владельца (нужна метка «Отметить момент»). Детали: FP_OBSERVER_DEFECT.md.
- Битая bake-цепочка nadeguess (из аудита механик) влияет на воспроизводимость сборок — инструментальные страницы собираются с NADEGUESS_BAKING=1 + runtime-инъекцией; для 8080 это не так (она собрана рабочим деревом-источником).
- 2D headless Mirage: тик p50 1.0/p95 5.8/p99 9.2/max 121 мс; кадры vsync-ровные (p999 83). 3D GPU: тик p50 1.5/p99 9.5; кадры p50 5(!) — rAF без vsync-ограничения в окне, p999 80, max 140 — анализ впереди.
