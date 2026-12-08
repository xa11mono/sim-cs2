# Прогресс пострелизного аудита `v653` (`v653-intelligence-audit`)

**Текущая стадия:** Все этапы Wave 0–4 завершены и верифицированы; ветка `v653-intelligence-audit` готова к ручной приёмке пользователем.
**Изолированная рабочая копия:** `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit` (сервер `http://127.0.0.1:8081`, стабильный `v652-x20` на порту `8080` не затронут).

## Выполненные волны

- [x] **Wave 0–1 (`1295dd3`)**: бейзлайн `v652_baseline_metrics.json`, запись `mirage_a_split_BEFORE.mp4`, физика crouch-jump CS2, исправление переходов `Hole`/`Vent`, калибровка `ROUTE_ETA`/`evalTravel`/`knowEnemySpots`, удаление звуковой синтетики (108 реальных звуков CS2), многоэтажный слух/LOS.
- [x] **Wave 2 (`b10b7b3`)**: VPK 3D-прострелы (`wbTraceRay`, `m3TraceSolids`, `wbVpkMat`), 3D-дымы по Z, 3D-флешки и уворот, 3D-слух, CS2 killfeed.
- [x] **Wave 3A (`a013505`)**: аудит приоритетов взгляда (`setupLook`, `SL_MORE`, `throwUntil`, `portalWatched`, `lookDbgDraw`), самоуязвимость `hurtReactTick` + голос `hit`, единый `dlogOf`.
- [x] **Wave 3B (`9148cba`)**: экономика тира 5 и пистолеток, инъекция `nades.ai` (`naiTacticalTickT`/`naiTacticalTickCT`), `luPathUnsafe`, сброс задач `tSetSite`, `siteAssess` (`empty+allyTook`), анти-соло C4, подтверждённый `bombConf` CT, якорение анкоров `<= 340 px`, пост-плант `RMEM`.
- [x] **Wave 4**: парные причинные тесты `tools/tests/v653_wave4_causal_chain.test.js` (`4/4 PASS` по всему набору `v653_wave*`), запись `mirage_a_split_AFTER.mp4` и сравнение `BEFORE` vs `AFTER`, `inv_run.js --strict` (`EXIT 0` на Mirage и Ancient), `meta_know.js` (0 утечек FoW), `verify_fast.py --no-cache` (`6/6 PASS`), live Playwright `8081`, итоговый отчёт `docs/reports/V653_FINAL_AUDIT_REPORT.md`.
