# sim-cs2 v650 — сводка для Obsidian (T0–T6)

- **Статус:** программа `T0–T6` завершена на ветке `v650` (`scratch/v649-unified`, актуальный код `4bcbd5f`); витрина `http://127.0.0.1:8080/` оставлена на замороженной `v649` до приёмки владельцем.
- **Инфраструктура агентов (T1a):** компактный `AGENTS.md`, машинно-читаемые `rebuild/gen/STATUS.json` и `symbols_index.json`, кэширующий раннер `tools/dev/verify_fast.py`, кроссплатформенный `python`/`NODE_PATH`.
- **Диагностика и P1-фиксы v649 (T2a–T2b):** интеграция `v650a`, строгая проверка JSON/`evErrs`/инвариантов (`I-01`, `I-04`, `I-14`, `I-21`), 4 P1-исправления `v649` (`look-peek`/`look-threat`/`move` floor Z, `navSameFloorZ`/`_progBest`, единая `visBotZ`/`firingPitch`, `clReady` стены/огонь).
- **Изоляция знаний (T4-P1):** `siteHeat` переведён на наблюдения CT (`ctObserveSiteHeat`), скрыта позиция невидимого убийцы (`intelKnownKillerPos`), дуэль/контакт читают `dmgLo`, изолированы `lastShotTick` и `reloadUntil`.
- **Роли, единая кинематика перехода и переносимость карт (T4-P2..P3):** унификация роумера и 2-1-2 без привязки к `CT4`, общий `evalTravel` (`path-search.js`), единые допуски этажей `NAV_STEP_Z=18` / `FLOOR_TIER_Z=40`, фолбэк `ctSeatRoles` и ретейков на Ancient и Mirage, приоритет per-map таблиц и проверка схемы в `tools/map/map_contract.py`.
- **Контекстные решения и очистка искусственных механик (T5-P1..P2):** замена монеток сейва T, лёрка, форс/хаф и фейк-планта; снятие `_tagUntil` (0.4×SPEED), контекстный `botLane`, отказ от пути сквозь стены при разрыве графа, фильтр команды дымов в `decide.js`, Z в `hasLOS`, нормализация `b.facing = DM.wrapPi(...)` в `engine/bot/turn.ts` (`I-21`: `43 334 / 52 592 → 0`).
- **3D-устойчивость и производительность (T3):** фикс сброса 3D при рестарте матча `g:D3` (`R-1`), индикатор `#v3LoadNote` и повтор загрузки (`R-2`), `D3.noTags` + отсечение союзников в FP (`R-3`), AABB кэш `pointInPoly` (`H-5`), прогрев `r7PathUp` и кэш `ctProZones` — побитовая трасса `3000` тиков (`Mirage 9226 → 8941 мс`, `Ancient 7366 мс`).
- **Ключевые проверки:**
  - `verify_fast --no-cache`: **PASS** (`check 6.6s`, `l0 14.96s`, `diag_tests 11/11`, `v650_unit_tests 19/19`, `aim_tests 10/10`);
  - `inv_run --strict` (15 000 тиков, Mirage/Ancient): **`0` критических нарушений**;
  - `L2` (`4bcbd5f`, `807 с`): **инварианты 0**, **I-23 до 9016 = 0**, **Rust = TS (0 расхождений)**, **метаморфный набор 47/0/37 (`0` утечек)**, **сцены 38/40** (остались `mir_stuck_window` pre-existing и `mir_magixx_bshort` из-за честного `evalTravel` у `CT4` в `T4-P2b`).
- **Git и диск:** создан `D:\sim-cs2-backup\2026-12-07\sim-cs2-v650.bundle` (`28` веток, verified), `.git` перенесён в `C:\Projects\sim-cs2-v647a\.git`, удалены лишние песочницы/temp, свободно **`26.39 ГБ`** на `C:`.
- **Полный отчёт:** `docs/reports/V650_FINAL_ACCEPTANCE.md`.
