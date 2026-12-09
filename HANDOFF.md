# HANDOFF — SIM-CS2 (`v653-intelligence-audit`)

Дата обновления: 2026-12-09.
Текущий этап: **Фаза 5 полностью завершена и проверена**, точка перехода в **Фазу 6** (`AD-01`, остаток `AD-03`/`AD-04`/`AD-06`, `DEF-E08`, `RISK-03..12`, `LEG-02..08`, затем Фаза 7 — выполнение 4 ТЗ и приёмка всех 20 отметок).

## 1. Рабочая точка и правила изоляции

- **Ветка и каталог:** `v653-intelligence-audit` в `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit` (база Wave 4 — `11d1d9b`, затем коммит Фазы 0).
- **Сервер приёмки v653:** `http://127.0.0.1:8081` (фоновый демон `task-2785` запущен на `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`).
- **Запрещено до ручной приёмки:** менять ветку `v652-x20` (`C:\Projects\sim-cs2-v647a`), порт `8080` или `main`, а также делать merge в `main` / `v652-x20`.
- **Важно для pre-commit L0:** скрипт L0 (`tools/rebuild/doc_links.js`) проверяет каждый путь в обратных кавычках во всех `.md` файлах на существование на диске.

## 2. Результаты Фазы 0

1. **Worker / C4 / Звуки / HUD (`DEF-B01..B04`, `MARK-19`, `MARK-20`, `MARK-15` `NaN %`):**
   - `src/snapshot.js`, `view/app.js`, `engine/team/tactics.js`, `engine/nades/smoke-react.js`: исправлены в ядре и пересобраны в `mirage-radar.html` и `ancient-radar.html`.
   - Живая проверка Playwright на `8081` (`rebuild/perf-audit/v653_phase0_baseline/after_playwright.json`): звуки играют (`plays: 57` Mirage, `plays: 75` Ancient, `decoded: 108`, `ctxState: "running"`), C4 не мигает (`c4Flips: 0`, `newC4Seen: 0`), `econNaN: false`, `errs: []`.
2. **Полный сброс раунда (`DEF-E06`) и CI-гейты (`DEF-E09`, `LEG-01`):**
   - Сброс всех транзиентных полей ботов и глобалов вынесен в функции `*RoundReset` в файлах-владельцах каналов (28 файлов) с сохранением `owners.json` и `rebuild/field_writers.json`.
   - Все 35 `"не размечено"` в `rebuild/state_classes.json` размечены (0 неразмеченных), CI-гейты (`typecheck.js`, `meta_know.js`, `frame_contract.js`, `gen_maps.js`, `src/mkpub.py`, `tools/dev/verify_fast.py`) переведены в рабочий строгий режим.
   - `v653_phase0_transport_reset_ci.test.js`: `4/4 PASS` + `4/4 KILLED` в мутационной проверке (`rebuild/perf-audit/v653_phase0_baseline/mutation_check.json`).
   - `verify_fast.py --no-cache`: `8/8 PASS`; `inv_run.js --strict --ticks=4000` (Mirage и Ancient): EXIT 0.

## 3. Результаты Фазы 1B и точка продолжения — Фаза 2 (далее Фазы 3 → 7)

1. Закрыты `AD-02`, `DEF-C06`, `DEF-C07`, `DEF-C16`, `RISK-01`, базовый `ThreatModel` (`AD-06`, 4 потребителя): `v653_phase1b_tick_combat_threat.test.js` (`5/5 PASS`), мутации `4/4 KILLED`, `verify_fast.py --no-cache` `8/8 PASS`, `inv_run.js --strict --ticks=4000` (Mirage и Ancient) `EXIT 0`.
2. **Фаза 2A (завершена):** устранены 2D/3D-расщепления (`spotCache`, `ROUTE_ETA`, `bzOf`, `updatePost`, `setPostDo`, `bomb.z`), починены физика прыжков/лестниц (`flight.js` `duckAir`/потолок/перекрытые тела, 41/42 подъёмов Mirage включая `T Roof`/`Van->B Plat`/`Mid Boxes`, отсеяна фантомная стена `2060>1911`, 4/4 Ancient, `moveSpeedTick` на пологом склоне) и кэш `PATHQ` (`pathFireSig`). `v653_phase2a_physics_nav_3d.test.js` (`6/6 PASS`), мутации (`4/4 KILLED`), `verify_fast.py --no-cache` (`8/8 PASS`), `inv_run.js --strict --ticks=4000` (`EXIT 0`).
3. **Фаза 2B (завершена):** восстановлена полная 3D-цепочка прострелов (`bulletVictim` 3D `lz` + `visLine`, склейка `m3TraceSolids`, `b._spam.wb`/`urgent` вес `8`, смягчение `_fc` в `wallbangTick`), добавлен 3D-фильтр высоты в `fireSmoked`, полнокартный VPK-слой «Прострелы» в `view/editors/map-cover.js` (`752` Mirage / `362` Ancient, 2-колоночная легенда вне HUD, `Alt+клик` этажи) и точечные фиксы `DEF-E07` (`modes.js`, `lab-rec.js`, `dlogAfterTeamBrains`, `journal.js`, `self.js`). `v653_phase2b_wallbang_smoke3d_diag.test.js` (`5/5 PASS`), мутации (`4/4 KILLED`), `verify_fast.py --no-cache` (`8/8 PASS`), `inv_run.js --strict --ticks=4000` (`EXIT 0`).
4. **Фаза 3 (завершена):** перестроен конвейер взгляда (`lookArbiterR` → `lookApply(..., true)` → `lookFilter` с `_vis3d` → `throwHold` со сбросом `_hand` → единый `lookCommit`), починены 3D-кэш `lookVisible`, короткое прерываемое `landLook`, 3-секундное окно смерти тиммейта, мгновенный срыв `H.gap` при `slUrg >= 2`, `damageSetFlashDodge` через арбитр, `blind` в движении, `slHold`/`SL_THREAT=0.25`, `nbrThreat`/`recentThreatNear` (отметки 4, 5, 10) и `lookDbgDraw`. `v653_phase3_gaze_system.test.js` (`6/6 PASS`), мутации (`4/4 KILLED`), `verify_fast.py --no-cache` (`8/8 PASS`), `inv_run.js --strict --ticks=4000` (`EXIT 0`).
5. **Фаза 4A (завершена):** реализованы `planEpoch` (`tactics.js`, `task.js`, `igl.js`, `lurkResetPlan`/`tResetMidFlank`/`tResetSiteTasks`), формация C4 (`brain-t-phases.js`), `ctSiteCoverage`/`ctSiteCanLeave` + `ctRoleRead` и перенос жребия `probeInfo` (`ct-setup.js`, `ct-early.js`, `brain-ct.js`, `items.js`), конечный `rebal` (`R.until`) + `setPostRenew` в `roles.js`/`brain-ct-players.js`, перенос `ambush` на `lv=6` + запрет `knifeTick` в засаде + `ambSoloDef` (`assist.js`, `items.js`). `v653_phase4a_tasks_team_coord.test.js` (`6/6 PASS`), мутации (`5/5 KILLED`), `verify_fast.py --no-cache` (`8/8 PASS`), `inv_run.js --strict --ticks=4000` (`EXIT 0`).
6. **Фаза 4B (завершена):** закрыты `AD-07`, `DEF-D03` (`siteAssess` 3D дым/`tBrainSiteSwitch`/`lurkerBrain`), `DEF-D04` (`tt.defUntil`), `DEF-D07`/`RISK-09` (`tSaveWant`, 3D `retakeTick`/`retakePost`, `endgameBrain` меньшинство + `_egWait` + `b._egC.spot`, 3D `holdCands`/`holdSpot`, `holdGroup._hTask` только при `.ok`), `DEF-D08` (`TASK_PROP`, `setPostRenew` вместо `taskKeep(0)`, `Р-7` `93 -> 80`), `DEF-D13` (`ppProGroup` адаптация к огню/смертям, распределение `antidefuse`). `v653_phase4b_mapcontrol_postplant_retake.test.js` (`6/6 PASS`), мутации (`5/5 KILLED`), `verify_fast.py --no-cache` (`8/8 PASS`), `inv_run.js --strict --ticks=4000` (`EXIT 0`).
7. **Фаза 5 (завершена):** закрыты `AD-08`, `DEF-D09..D11` и гранатно-экономические механики отметок `2, 9, 15`: внедрён единый `UtilityCoordinator` (`utilityCoordTick`/`utilityEpochPrune` в `engine/nades/plan.js`, `lineupTick`), централизованный вход `assignNadeDo` с `goal`/`source`/`utilGoalDup`/`npCanUse` (`engine/nades/throw-checks.js`), удалены прямые записи `nadeTask` в `lineups.js`/`exec-sync.js` и дубль `execPlanBuild` в `decide.js`, закрыты все `13` непрочитанных `assignNade` (`Р-7` `80 -> 67`), починены `luPathUnsafe`/`luBehind` 3D, `NADE_SOLVE_PAID` в `throw.js`, безопасный `runupTick`, 3D `exuLanded` и адаптация `exuReassign`/`exuTick`, согласованы `economy.js` (`enemyEcoGuess.force`, `isSniper`, `teamDrops` на `force`/`half`, снятие потолков) + `smoke.js` + `teamNadeTopUp` + резерв `exec`-смоков, а также перебор `ctTake` в `decide.js` (устранена регрессия `T1A.1`). `v653_phase5_utility_economy.test.js` (`5/5 PASS`), мутации (`5/5 KILLED`), `verify_fast.py --no-cache` (`8/8 PASS`), `inv_run.js --strict --ticks=4000` (Mirage & Ancient `EXIT 0`).
8. Следующая задача (Фаза 6): завершение архитектурной миграции (`AD-01`, остаток `AD-03`/`AD-04`/`AD-06`, `DEF-E08`, `RISK-03, 04, 05, 07, 08, 10, 11, 12`, `LEG-02..08`). Далее — Фаза 7 (полная приёмка 4 ТЗ и 20 отметок).

## 4. Справочные документы аудита (2026-12-09)

Перед дальнейшими исправлениями выполнен полный read-only аудит архитектуры (`76/76` модулей `engine/`, `src/`, `tools/r7/`, `tools/rebuild/`, `view/`):
- `docs/reports/arch_audit_v653/ARCHITECTURE_COVERAGE_MATRIX.md` — пофайловая матрица покрытия и связности (`SCC-71`);
- `docs/reports/arch_audit_v653/ARCHITECTURE_DEFECT_REGISTRY.md` — `10` фундаментальных дефектов `AD-01..AD-10`, подтверждённые баги и `10` FoW-утечек, риски и `8` опровергнутых гипотез;
- `docs/reports/arch_audit_v653/ARCHITECTURE_CAUSAL_MAP.md` — схема архитектуры, потоки информации, владельцы полей и привязка ко всем 20 отметкам и 4 ТЗ;
- `docs/reports/arch_audit_v653/ARCHITECTURE_HISTORY_AUDIT.md` — аудит прошлых перестроек (`R1–R8`, `v649–v650`, `D3`, `Wave 0–4`), анализ обёрток `owners.json` и рекомендуемый план целевого хирургического рефакторинга (Вариант B, Фазы 0–6).
