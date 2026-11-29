# TESTS — фактические прогоны (29.11, слитое дерево)

Ядро: python tools/node/core_build.py --map mirage .tmp/core.js (esbuild предупреждения штатные).

| тест | результат | команда |
|---|---|---|
| exec_coordination_unit_test | 31/31 PASS | node tools/lab/exec_coordination_unit_test.js |
| buy_exec_nades_test | 18/18 | core_run .tmp/core.js @tools/node/buy_exec_nades_test.js |
| retake_walk_test | 11/11 | там же |
| save_spot_test | 6/6 | там же |
| reload_cover_test | 12/12 | там же |
| lab_triggers_test | 19/19 | там же |
| lab_rewind_test | 7/7 | там же |
| lab_chapters_test (обновлён) | 10/10 | там же |
| lineup_z_test (B обновлён) | 8/8 | там же |
| pause_sync_test | 3/3 | node tools/node/pause_sync_test.js |
| gen_maps --check | зелёный (истина: новых 0; писателей в обход 0; карточки 0 расхожд.) | node tools/rebuild/gen_maps.js --check |
| build.py --map mirage | зелёный (правил новых 0) | python src/build.py --map mirage |
| lab_acceptance (браузер) | запущен bg_c40f3195 | python tools/page/lab_acceptance.py |

Эпизодные прогоны (диагностика):
- .tmp/ep_timeline.js → seed 355236; .tmp/ep_arch.js → .tmp/arch_after_patch.txt;
- .tmp/qwen_main_ep.js (урон src, войс); .tmp/qwen_main_tick.js / _tick3.js — посекундно,
  355236 → .tmp/tick_355236_full.txt, seed 3 → .tmp/tick_seed3b.txt.

Планируемые (минимум): после каждой правки первопричины — наборы A (ошибочные эпизоды)
и B (похожие правильные) по fixing.md: 355236, seed 3, +1 seed раннего контакта,
+seed ограниченного закупа; целевые регрессии выше — целиком.
