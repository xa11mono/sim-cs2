# HANDOFF — аудит производительности sim-cs2 (v649)

Состояние: **исследовательский этап завершён 07.12** (все артефакты записаны; код движка/сборок не изменялся; 8080 не тронута).

## Сделано
- Ревизия: v649 (CHANGELOG 06.12; mtime-проверка: дерево не менялось с 06.12 22:00).
- Инфраструктура: playwright@1.64 в `.tmp\node_modules` (не в проекте); инструментальные страницы v649 в `.tmp\audit\page-*.html` (build.py `--worker` вариант включён) + сервер 8791 (`_static.js`) + junction `.tmp\audit\data→data` (иначе world-бинари не грузятся по относительным путям); харнесс `_pf.js` (rAF/тики/CDP/GPU/WK_STAT/D3.stats, blackbox-режим для 8080), микро-бенч `_micro_node.js`, FP-сканеры `_fp_scan/_fp_live/_fp_probe2/_fp_toggle_steps/_fp_first_toggle`.
- Матрица: 14 строк STRESS_TEST_MATRIX (цепочка-3 с обязательным dc>0; цепочка-2 частично была 2D из-за R-1 — помечено).
- **Дефект владельца (FP «однотонная поверхность») — корень установлен**: mkMatchClean сбрасывает D3 (structuredClone не клонирует WebGL-контекст → D3 вне снимка → reset к literal): 3D гаснет на старте каждого матча, незавершённый fetch бинаря осиротевает. Демо: `_fp_toggle_steps.js`. Правка у хозяина: `g:D3.snap:"нет: UI"` в rebuild/state_classes.json + перегенерация MK_KEEP + обе пересборки. Полное: FP_OBSERVER_DEFECT.md, критерии: fp_occlusion.scenario.json.
- Главные числа: 3D live p50 5 мс (200 fps окно), p99 10–15, p999 60–90, max 130–255; первый кадр 3D на 8080 635–675 мс; тик p50 1.7–2.0, p99 8.7–22, max 117–245; rate 63.6–64.2 везде; GPU 35–38%; Worker-режим ровнее всех (p999 20) ценой mkUnpack 8.8% self и heap×1.5; soak — утечки нет (возврат 375→после матча), long tasks 40 на сменах матчей.
- Первопричины пиков: H-1 первый live-тик раунда 118–134 мс; H-2 nadeSolve 63.8 мс/вызов; H-3 снимок 215 мс/6.4 МБ; H-4 m3Cast 14–17% повторов; H-7 таблица.

## Артефакты (все в rebuild/perf-audit/)
PERFORMANCE_AUDIT.md · PERFORMANCE_METRICS.json · PERFORMANCE_HOTSPOTS.md · STRESS_TEST_MATRIX.md · RENDERING_AUDIT.md · MECHANICS_COMPLEXITY_AUDIT.md · OPTIMIZATION_ROADMAP.md · FP_OBSERVER_DEFECT.md · AUDIT_PROGRESS.md · report.html (итоговый интерактивный) · сырые прогоны p_*/b8080_*/m_* + .gpu.csv + chain3.log · скрипты _*.js.

## Следующие шаги (по порядку, из OPTIMIZATION_ROADMAP)
1. Правка R-1 (одна строка реестра + marks_build + dist/radar пересборки) — согласовать с владельцем/Antigravity; регресс `_fp_toggle_steps.js` + sim.js check + 22/22 + seed-парити.
2. Починка bake-цепочки nadeguess в main (из scratch/v649-worktree) — до любых правок физики гранат.
3. Этап 2 быстрых побед: m3Cast-мемо, grid pointInPoly, delta-кадры Worker, скрытие 2D под 3D, удаление мёртвых данных (pro.look, MCM-снимки).
4. Декомпозиция H-1 (k6-профиль тика 961) и событийный lookPlan — gate по seed-парити.
5. Индикатор загрузки геометрии + таймаут fetch; табы ников в FP (решение владельца).

## Не делать
- Не принимать прогоны цепочки-2 с меткой «3d» за 3D-данные (dc=0, это 2D из-за R-1).
- Не гонять параллельно несколько браузерных цепочек и вкладку приёмки владельца: однопоточные серверы (8080 python; 8791 node) при конкуренции дают «пустой 3D» — это наблюдаемый эффект, не баг движка (сам баг — R-1).
- Тяжёлые L1/L2 — только по согласованию.
