# Блок 7.5 — Журнал непрерывности и прогресса

- **Ветка:** `v654-team-intel-v6`
- **Базовый коммит аудита:** `5d615ff79c47466efcdd40f959fb9e70f3410572` (`v654 Block 7.4.2`)
- **Статус:** **ЗАВЕРШЁН (Блок 7.5 + доводка и приёмка Блока 7.5.1)** (вкл. условную read-only диагностику производительности Блока 7.7)

## Таблица этапов

| Этап | Статус | Артефакты / результаты |
|---|---|---|
| 0. Baseline на `5d615ff` + Red Tests | DONE | `BLOCK7_5_BASELINE_5WIN.json`, `BLOCK7_5_BASELINE_FULLMATCH.json`, parity `true`, 6/6 RED до правок. |
| 1. Исправления ядра (5 дефектов + `REG-016F`) | DONE | `exec-sync.js`, `decide.js`, `throw-checks.js`, `plan.js`, `brain-t-phases.js`, `tactics.js`, `igl.js`, `endgame.js` (`smokeEdgeRestore`), `contact.js`. |
| 2. HUD «Раскидка» и `_execHud` | DONE | Расчётный таймер `M:SS`, синхронизация `EXU.items` и `ep.slots`, read-only `view/hud/killfeed.js`, `view/page/style.html`. |
| 3. Сборка, тесты, мутации, AFTER | DONE | 7 артефактов + `build_manifest --check` ok + `L0` 8/8 + `7.2`+`7.5` 9/9 + 5/5 мутаций + 34/34 смежных (1 skip оффлайн `?worker=0`) + `parityMatch: true` (`-0.94%`) + `BLOCK7_5_AFTER_5WIN.json`, `BLOCK7_5_AFTER_FULLMATCH.json`, `BLOCK7_5_AFTER_EXTRA_SEEDS.json`. |
| 4. Playwright визуальная проверка | DONE | Скриншоты `shots_block7_5/` и `BLOCK7_5_HUD_PROOF.json` на Mirage и Ancient (порт `18085`, `worker=1`). |
| 5. Read-only диагностика Блока 7.7 | DONE | `BLOCK7_7_PERF_NODE.json`, `BLOCK7_7_PERF_BROWSER.json`, `BLOCK7_7_PERF_BROWSER_D3D11_3D.json`, `BLOCK7_7_WEBGL_PROBE.json`, `BLOCK7_7_PERF_READONLY_BASELINE.json/.md` (0 правок кода под 7.7). |
| 6. Отчёты, `roadmap.html`, коммит | DONE | `BLOCK7_5_IMPLEMENTATION_REPORT.md`, обновлены `MATCH100_STATUS_TABLE.md`, `V654_BACKLOG.md`, `MATCH100_IMPLEMENTATION_PLAN.md`, `roadmap.html` (только `b75`, `IDEA-002` сохранён). |
| 7. Доводка Блока 7.5.1 (`3178eeb` → принят) | DONE | Строгий исход `full` vs `reduced_ok` `(round, comboId, site, epoch)`, разделение `voided` и `state`, закрыт `hasLOS===true` bypass + скорость `nadeBotVel(smb)` + `ppSmokeDeclined` (`4518`), `nadeFailedHere(opts.from)`, `airFlashOk`, `tCarrierPlantUrgent`, `REG-016F=0` (`lurker`/`task`/`assist`/`fight-state`), `.ec-cdet` hover + `.ec-cbadge`, `8/8` мутаций, `6/6` isolation (`?worker=0`), `29/29` смежных, `3/3` `7.2`, `8/8` `L0`, `recalc_block7_5_compare.js`, `BLOCK7_5_1_HUD_PROOF.json` (`realAsset4xx=0`, `/_api/marks` 404, парные BEFORE/AFTER), `BLOCK7_5_1_ACCEPTANCE_REPORT.md`. |

## Последнее обновление
- **Текущий шаг:** Блок 7.5 + 7.5.1 полностью завершён и принят автопроверками; read-only база Блока 7.7 зафиксирована.
