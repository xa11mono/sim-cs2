# Финальный отчёт о приёмке `SIM-CS2 v654` (`v654-team-intel-v6`)

- **Дата:** 2026-12-10
- **Рабочая ветка:** `v654-team-intel-v6` (базовый commit `BEFORE`: `a467437` ветки `v653-intelligence-audit`)
- **Спецификация:** `SIM-CS2_TEAM_INTELLIGENCE_v6_fixed.md` (разделы `0–22`) + дополнения по пространственным целям, точности лайнапов и распределению гранат
- **Реестры и документы проекта:**
  - Манифест сборок: `rebuild/v654-audit/V654_BUILD_MANIFEST.json` (`dist/build-manifest.json`)
  - Реестр дефектов: `rebuild/v654-audit/V654_DEFECT_REGISTRY.md` (**`18/18` `VERIFIED`**)
  - Матрица покрытия: `rebuild/v654-audit/V654_COVERAGE_MATRIX.md` (**`22/22` `VERIFIED`**)
  - Баланс-метрики §15: `rebuild/v654-audit/V654_FINAL_BALANCE_METRICS.json`
  - Живой отчёт `:8081`: `rebuild/perf-audit/v654_final/live_8081_report.json`
- **Публичные ссылки приёмки:**
  - http://127.0.0.1:8081/mirage-radar.html
  - http://127.0.0.1:8081/ancient-radar.html
- **Границы изоляции:** стабильная ветка `v652-x20`, порт `8080` и ветка `main` не изменялись; слияние (`git merge`) не выполнялось и ожидает ручной приёмки.

---

## 1. Сводка `BEFORE (a467437) vs AFTER (v654)`

| Направление | `BEFORE (a467437)` | `AFTER (v654)` |
|---|---|---|
| Резолв ID / комбо `nades.ai` (Фаза A) | Усечение ID `[:12]`; коллизии `183/502` Mirage, `172/501` Ancient; битые слоты комбо `45.6%` / `47.2%` | Полные 24-hex ID (`0` коллизий); резолв комбо `153/153` Mirage (`100%`), `107/107` Ancient (`100%`) |
| Кинематика и Level 1B паритет `nades.ai` (Фаза A) | Потеря `jump` у `273/273` Mirage и `363/364` Ancient; Level 1B: `51.4%` / `67.9%`; нет карантина для `44–47` битых лайнапов | Сохранены `jump`/`mechJump`/`duck`/`spawn`/`tf`/`holds`/`posTolPx`; `data/maps/lineup_quarantine.json` (`989 verified`, `20 uncertain`, `74 quarantined`); Level 1B в `dist/core`: `503/503` (`100.0%`) Mirage, `497/498` (`99.8%`) Ancient |
| 3D-физика гранат и конфликт эффектов (Фаза A) | Ложные 2D-конфликты `smoke+molly` на разных этажах (`23/24` Mirage, `9/10` Ancient); разгон дыма HE другого этажа | Протянут `tz`, `navSameFloorZ` в `smokeHoleParts`/`smokeCovered`/разгоне HE/`ownFire`/`ownZone`; `0` ложных 2D-конфликтов |
| Пространственная точность и пригодность постов (Фаза B) | Единый 2D радиус `38 px (95u)` + `here=true`, смещение стеновых точек (`73%`), `>=78%` перекрытия обзора на `9.7%` `ctspots` Mirage и `5.6%` Ancient | Разделены `isLuPost` (`fineApproach`, `posTolPx 1.6..12 px`, `m3FloorAt`, `aimDuck`, `aimYaw`) и `isFuncPost` (`postSpotValid3D` из глаз, 3D `openLook`, прерывание под врагом, `routeAim` 3D) |
| Командный выход, гранаты, C4, EXU (Фаза C) | Жёсткий бан `carrier`, потолок `EXEC_QUEUE_N`, 2D `naiSafeAltLineup`, задержка `wave2`, опережение C4 на выходе и после фрага, 6 аномалий EXU | `execPickInitialCombo → buyPhase → execPlanBuild`, `carrierBackThrowSafe`, `execEvalAssign` без жёстких лимитов, 3D переназначение всех типов, `grenade_instance_id`, честный `exuImpactUsed`, `carrierForwardUnsafe` + `setPostRenewSafe` в `engine/bot/fight-state.js` |
| FoW-изоляция, кэши, производительность и шлюз (Фаза D) | `6` FoW-утечек + общие `ctHabit`/`aggrObs`; рост памяти до **`706–778 MB`** за 15к тиков; нет единого `DecisionGateway` для CT | Закрыты `6/6` FoW-утечек (`meta_know.js` `0` утечек); `decisionGateTry`/`teamBumpEpoch` для T и CT; `engSee._c` (`220/220` паритет), `WPM`/`spotCache`/`PROB` с лимитами и сбросом по `NAV_GRAPH_VER`; память за 15к тиков (`--expose-gc`): Mirage `heapUsed 151.58 МБ` (`54.01 с`, `277.7 тик/с`), Ancient `heapUsed 211.06 МБ` (`52.36 с`, `286.5 тик/с`) |
| Модель зон, CT FSM, постплант, ретейк/сейв/клатч (Фаза E) | `smoke=safe`, слепой 16с таймер постпланта, жёсткие пороги сейва (`BAL.saveGap=3`), статичные подходы, игнор будущей экономики | 7 состояний зон `zoneState` (вкл. `lost`), `threatIntentHypotheses`, 3-уровневая CT FSM (`hold`/`prep_support`/`commit_rotate`), совместный `choosePlant`, контекстный `ctRetakeDecisionEval` (`DM.exp`) + `PROFILES` + `econDamage` |
| Единство сборок, безопасность HTML, Replay (Фаза F) | Устаревший `dist/sim.html` (`a24a7b9d`), двойной `MAP` в `*-radar.html` (`31.26 МБ`), утечка `globalThis.__ev`, версия `317`/`652`, нет сверки Worker/Local, `Replay` по `rAF` | Единый `dist/build-manifest.json` и `version: 654` (`версия 654, 10.12`); размер: `mirage-radar.html` `13 038 060` байт, `ancient-radar.html` `19 283 275` байт (`-38%`); `__ev: 0`, `MAP: 1`; Worker-boot `--pack --no-eval --worker-boot` + `wkVerifyId`; `rpAdvance`/`rpStepTicks`; исправлен спавн `warmSpawn` в `engine/core/modes.js` |

---

## 2. Идентичность 7 артефактов (`V654_BUILD_MANIFEST.json`)

Все 7 точек входа собраны из единого кода с одинаковым `MK_BUILD_SHA` и `MK_DMATH_SHA`:
- **`MK_BUILD_SHA`:** `2e068eca1cf78f0cbc22dbfff4b8505e0ccd2e74bb3714d9ef77adfc46d3fb46`
- **`MK_DMATH_SHA`:** `4025a551a93a16cabfcaf647d52ee878635c4fe2aec23f808560760fffd572f4`
- **`mirageMapSha`:** `e7eda415f4132740a5c7383980d6bb6655d213e29145e0dbf2972cfe535a680b`
- **`ancientMapSha`:** `ae325f16f5eedd444c764f4d6636f914a616934a6d20f879097f70b325f18090`

| Артефакт | Размер (байт) | SHA-256 (префикс) | `simVersion` | `hasEvalLeak` | `mapShaCount` |
|---|---|---|---|---|---|
| `dist/core-mirage.js` | `8 419 551` | `64cebcc33453475f` | `null` | `true` (Node-only) | `1` |
| `dist/core-ancient.js` | `14 357 948` | `0f0921721dbff8cf` | `null` | `true` (Node-only) | `1` |
| `dist/sim-mirage.html` | `10 703 209` | `b61e9f7454341259` | `версия 654, 10.12` | `true` (debug HTML) | `1` |
| `dist/sim.html` | `10 703 209` | `b61e9f7454341259` | `версия 654, 10.12` | `true` (debug HTML) | `1` |
| `dist/sim-ancient.html` | `16 652 322` | `2e749bdd02428732` | `версия 654, 10.12` | `true` (debug HTML) | `1` |
| `mirage-radar.html` | `13 038 060` | `6ebf02db02f01aa7` | `версия 654, 10.12` | **`false`** (`simCore` + `data-pack`) | `1` |
| `ancient-radar.html` | `19 283 275` | `0fff3632fee2c409` | `версия 654, 10.12` | **`false`** (`simCore` + `data-pack`) | `1` |

---

## 3. Результаты финальных проверок (выполнены после последних правок кода)

1. **`python tools/dev/verify_fast.py --no-cache` — `8/8 PASS` (`availRAM=9835MB`):**
   - `check`: `PASS` (`9.0 s`) — `0` обходов сеттеров, `0` неразмеченных полей (`1554`), `0` новых чтений истины (`75`), `0` нарушений `Р-7`/`Р-1`/`Р-3а`/`Р-16`, `0` ошибок `tsc 6.0.2`, `0` битых ссылок;
   - `l0`: `PASS` (`18.21 s`);
   - `diag_tests`: `PASS` (`0.16 s`);
   - `v650_unit_tests`: `PASS` (`148.06 s`, все `14` файлов `33/33`);
   - `build_dist`: `PASS` (`20.98 s`);
   - `build_pub`: `PASS` (`22.60 s`);
   - `aim_tests`: `PASS` (`85.65 s`);
   - `v653_tests`: `PASS` (`585.01 s`, все `16` наборов `v653_*`, вкл. `Phase 7.3` `seed=19,3,11` и `T6B.1–T6B.6`).
2. **Полный комплект `v654_*` (`8` тестовых наборов, `--test-concurrency=4`) — `36/36 PASS` (`347.41 с`):**
   - `tools/tests/v654_build_parity.test.js`: `4/4 PASS` (вкл. потиковый паритет `dist/core` vs `*-radar.html` `simCore coreCmd`);
   - `tools/tests/v654_phaseA_nades_3d.test.js`: `4/4 PASS`;
   - `tools/tests/v654_phaseB_spatial_precision.test.js`: `5/5 PASS`;
   - `tools/tests/v654_phaseC_team_exec.test.js`: `6/6 PASS`;
   - `tools/tests/v654_phaseD_fow_perf_gateway.test.js`: `3/3 PASS`;
   - `tools/tests/v654_phaseE_ct_postplant_retake_save.test.js`: `5/5 PASS`;
   - `tools/tests/v654_phaseF_builds_replay.test.js`: `5/5 PASS`;
   - `tools/tests/v654_v653_regression_guard.test.js`: `4/4 PASS`.
3. **Живая браузерная приёмка на `http://127.0.0.1:8081` (`tools/page/v654_live_accept.js` → `rebuild/perf-audit/v654_final/live_8081_report.json`) — `ok: true`:**
   - **Mirage:** `httpStatus: 200`, `errs: []`, `simVersion: "версия 654, 10.12"`, `hasWindowEv: false`, `hasFatalBox: false`, `coreDataDefault: "1"`, `coreDataPack: "1"`, `decoded: 108`, `plays: 82`, `ctxStates: ["running"]`, `maxTick: 1610`, `c4Flips: 0`, `newC4Seen: 0`, `econNaN: false`.
   - **Ancient:** `httpStatus: 200`, `errs: []`, `simVersion: "версия 654, 10.12"`, `hasWindowEv: false`, `hasFatalBox: false`, `coreDataDefault: "1"`, `coreDataPack: "1"`, `decoded: 108`, `plays: 92`, `ctxStates: ["running"]`, `maxTick: 1612`, `c4Flips: 0`, `newC4Seen: 0`, `econNaN: false`.
4. **Инварианты симуляции (`node tools/sim.js inv` на `4000` тиков):**
   - `dist/sim-mirage.html`: `EXIT 0`;
   - `dist/sim-ancient.html`: `EXIT 0`.
5. **Активные метаморфные FoW-проверки (`tools/rebuild/meta_know.js`, `8/8` сценариев `--strict-applicable`):**
   - Mirage (`hp`, `blind`, `slot` на `--at=seek`; `c4move` на `--at=c4hidden`, `match=4` `C4 1128,1500 → 1050,1586`): `aa: "A = A"`, `first: {P: -1, K: -1, D: -1}`, `0` утечек.
   - Ancient (`hp`, `blind`, `slot` на `--at=seek`; `c4move` на `--at=c4hidden`, `match=4` `C4 562,557 → 644,559`): `aa: "A = A"`, `first: {P: -1, K: -1, D: -1}`, `0` утечек.
6. **Метрики баланса и решений Раздела 15 (`tools/measure/v654_balance_metrics.js --ticks=6000 --seeds=7,19` → `rebuild/v654-audit/V654_FINAL_BALANCE_METRICS.json`):**
   - `mirage`: `ctDefStateCounts: {hold: 256, prep_support: 49, commit_rotate: 310}`, `intentSamples: 616`, `zoneLostSamples: 291`, `gateRecords: 3`, `tRecalls: 0`, `nanErrors: 0`.
   - `ancient`: `ctDefStateCounts: {hold: 255, prep_support: 20, commit_rotate: 355}`, `intentSamples: 632`, `zoneLostSamples: 170`, `ctCallChanges: 3`, `tRecalls: 0`, `nanErrors: 0`.
7. **Профиль памяти и производительности (`node --expose-gc`, `15 000` тиков):**
   - `dist/core-mirage.js`: `54.01 с` (`277.7 тик/с`), `rss: 308.82 -> 521.42 МБ`, `heapUsed: 90.23 -> 151.58 МБ`, `heapTotal: 220.16 -> 320.61 МБ`.
   - `dist/core-ancient.js`: `52.36 с` (`286.5 тик/с`), `rss: 720.27 -> 698.46 МБ`, `heapUsed: 124.37 -> 211.06 МБ`, `heapTotal: 338.02 -> 378.72 МБ`.
