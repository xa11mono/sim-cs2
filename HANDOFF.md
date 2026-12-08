# Передача состояния (`HANDOFF.md`) — аудит `v653`

## Где находятся изменения и сервер

- Рабочая копия: `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`
- Ветка git: `v653-intelligence-audit` (ответвлена от `v652-x20` `6ed1d3a`)
- Экспериментальный сервер `v653`: `http://127.0.0.1:8081` (`/mirage-radar.html`, `/ancient-radar.html`, `/dist/sim-mirage.html`, `/dist/sim-ancient.html`)
- Стабильная ветка `v652-x20` (порт `8080`) и ветка `main` не изменялись. Слияние НЕ выполнялось — ожидает ручной приёмки пользователя.

## Ключевые артефакты приёмки Wave 4

- Итоговый отчёт: `docs/reports/V653_FINAL_AUDIT_REPORT.md`
- Парные причинные тесты: `tools/tests/v653_wave4_causal_chain.test.js` (`v653_wave*`: `4/4 PASS`)
- Сравнение `Mirage A Split`:
  - `rebuild/perf-audit/v653_baseline/mirage_a_split_before.json` и `rebuild/perf-audit/v653_baseline/mirage_a_split_BEFORE.mp4`
  - `rebuild/perf-audit/v653_baseline/mirage_a_split_after.json` и `rebuild/perf-audit/v653_baseline/mirage_a_split_AFTER.mp4`
- Замеры по волнам: `rebuild/perf-audit/v653_baseline/v652_baseline_metrics.json` .. `rebuild/perf-audit/v653_baseline/v653_wave3b_metrics.json`

## Последние подтверждённые проверки перед коммитом Wave 4

- `node --test tools/tests/v653_wave2_combat_physics.test.js tools/tests/v653_wave3a_gaze_self_dlog.test.js tools/tests/v653_wave3b_eco_nades_coord.test.js tools/tests/v653_wave4_causal_chain.test.js`: `4/4 PASS`
- `node tools/measure/inv_run.js dist/sim-mirage.html --ticks=15000 --strict`: `EXIT 0`
- `node tools/measure/inv_run.js dist/sim-ancient.html --ticks=15000 --strict`: `EXIT 0`
- `node tools/rebuild/meta_know.js` (`dist/core-mirage.js` & `dist/core-ancient.js`, `--match=3 --ticks=640`): `EXIT 0`, 0 утечек тумана войны
- `python tools/dev/verify_fast.py --no-cache`: `6/6 PASS` (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `aim_tests`)
- Live Playwright проверка на `http://127.0.0.1:8081`: `/mirage-radar.html` & `/ancient-radar.html` — `HTTP 200`, `canvasN: 6`, `0` ошибок

## Следующее действие

- После ручного просмотра пользователем на `http://127.0.0.1:8081` и сравнения видео `BEFORE`/`AFTER` принять решение о слиянии `v653-intelligence-audit` в `v652-x20` и `main`.
