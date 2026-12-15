# Отчёт Этапа 8.0.4 — Командные планы T/CT (`"plan"`), удаление `_cbs`/`opts.onExecute` и FoW-аудит

Дата: 2026-12-15  
Ветка: `v654-team-intel-v6`  
База отката: `baseline/block7_8-fc50399` (`fc50399045baa116e1e9bb6ad23166df2c5f06bf`, сохранённая ветка `backup/block7_8-fc50399`)  
Режим арбитра: `INTENT_MODE = "active"` (все каналы: `plan`, `task`, `route`, `nade`, `move`, `fight`)

---

## 0. Ключевые архитектурные изменения
1. **Единый активный канал командных планов `"plan"` для T и CT** ([intent-arbiter.js](../../../engine/bot/intent-arbiter.js)):
   - Реализован `intentProposeTeamPlan(team, kind, payload, opts)` с разделением коммитов `_intentPlanCommitT` и `_intentPlanCommitCT`, проверкой контракта через `intentMake` (проверка сериализуемости `payload`/`evidence`/`action`/`onExecute`, проверка `epoch` против `teamTac[team].planEpoch`) и сохранением активного плана команды в `INTENT_STATE.committed["TEAM:T"/"TEAM:CT"].plan`.
   - Выделены физические коммитеры T ([igl.js](../../../engine/team/igl.js)): `tPhaseSetDo`, `tSetSiteDo` (с сохранением `simEvIn("tSetSite", ...)` для `lab-rec.js` и тестов), `tRequestExecuteDo`; удалён `intentShadowRecord` из `tPhaseSetDo`; переведены внутренние переходы в `tIglReplan` и `tPendingExecTick`; оставлены тонкие алиасы `tPhaseSet`/`tSetSite`/`tRequestExecute` до полного удаления в `8.0.5`.
   - Выделен коммитер CT `ctPlanCommitDo` ([brain-ct.js](../../../engine/bot/brain-ct.js)); все `14` переходов `K.ct.call`, `K.ct.playRetake`, `K.ct.saving`/`preSave`/`econDamage` и смены `K.ct.hypMain` переведены на `intentProposeTeamPlan("CT", ...)` (при сохранении штатного `teamBumpEpoch("CT", ...)` через `decisionGateTry`).
   - В [brain-t.js](../../../engine/bot/brain-t.js) и [brain-t-phases.js](../../../engine/bot/brain-t-phases.js) `tFastGo` и все `17` внешних вызовов `tPhaseSet`/`tSetSite`/`tRequestExecute` переведены на `intentProposeTeamPlan("T", ...)`.
2. **Полное удаление `_cbs` и замыканий `opts.onExecute`**:
   - Полностью удалены `tRequestExecute._cbs`, `cbId` и fallback-вызовы `opts.onExecute` в [igl.js](../../../engine/team/igl.js) и [brain-t.js](../../../engine/bot/brain-t.js); при попытке передать JS-функцию возвращается `{ ok: false, why: "non_serializable_action", deferred: false }`.
   - Удалена устаревшая запись `h:tRequestExecute._cbs` из [state_classes.json](../../../rebuild/state_classes.json); в [round.js](../../../engine/match/round.js) оставлена только очистка `delete tRequestExecute._cbs` на период перехода к `8.0.5`.
3. **Аудит FoW (`engine/bot/look.js:78`) и статическая изоляция `"plan"`**:
   - Проверен [look.js](../../../engine/bot/look.js#L73-L80): `BLr = kvLast(team)` содержит только легально увиденных врагов, на строке 78 для `eidr` из `BLr` читается только публичный признак киллфида `er.alive` (утечки скрытой истины нет).
   - В [truth_reads.js](../../../tools/rebuild/truth_reads.js) добавлено разделение литеральных вызовов `intentProposeTeamPlan("T"/"CT", ...)` в графе `brainOf()`, сохранившее полную строгость статической проверки FoW (`76` мест, новых `0`, `"истина"` `0`).
   - Обновлены [owners.json](../../../rebuild/owners.json), [cards.json](../../../rebuild/cards.json), [gen_maps.js](../../../tools/rebuild/gen_maps.js) (`EXU_BYPASS` `REG-004`) и [stage8_writer_census.js](../../../tools/dev/stage8_writer_census.js).

---

## 1. Перепись писателей и генератор карт ([STAGE8_0_4_WRITERS.json](./STAGE8_0_4_WRITERS.json))
- `ownersLocksCount`: **`0`** (`ownersLocks: []`).
- `intentProposeTeamPlan`: **`41` вызов в `4` файлах** ([igl.js](../../../engine/team/igl.js): `9`, [brain-t.js](../../../engine/bot/brain-t.js): `16`, [brain-t-phases.js](../../../engine/bot/brain-t-phases.js): `2`, [brain-ct.js](../../../engine/bot/brain-ct.js): `14`).
- Прямые вызовы `tPhaseSet`, `tSetSite`, `tRequestExecute`: **`0`**; `ctPlanCommitDo`: `1` (внутреннее определение).
- `node tools/rebuild/gen_maps.js --check`: `EXIT = 0`, `Единственный писатель: полей 101, записей в обход 0`, `реестр состояния: строк 1557, не размечено 0`, `карточки механик: файлов 116, расхождений 0`, `чтения истины врага: мест 76, новых 0; «истина» 0`, `Р-7 мест 0`, `snap_vars_test.js`: `1054 имён, пропущено 0`.

---

## 2. `fpdiff`, детерминизм, тесты `8.0.4`, FoW и `snapshot/restore`
- **Сборка 7/7 и манифест**: `python tools/dev/build_manifest.py --check --save-audit` → `"status": "ok"`, `"errors": []`, `MK_BUILD_SHA = 72b096c2ff28f8f5253418eaf004ab0cd70e72459d368e6985adaf4d62edce5b`.
- **`check_fpdiff.js` (против `fc50399`, [BASE_FC50399_FP.json](./BASE_FC50399_FP.json))**: **`fpdiff = 0` (`3/3` полных совпадений)**:
  - `mirage#100@18000`: `6029ad089a80042d3dffefd33c315a4a82ecc44016f5ae0d6d85c001e1168ff6`
  - `mirage#120@18000`: `71315f223de7b293486080e9a8fadf5cf7b9536c715e419b10cfccceaad50f60`
  - `ancient#120@18000`: `a6674df6ee8dcd3d4ed5dbfa302c40522eacd52c1a40f7b7114c20b241c3a5ef`
- **`test_stage8_0.js` (`stage804PlanAndNoClosures` + предыдущие наборы)**:
  - `contracts`: `12/12` отклонений, `6/6` перестановок победитель `"p_igl"` (`Mirage` и `Ancient` `ok: true`);
  - `stage804PlanAndNoClosures`:
    - `Mirage`: `ok: true`, `planProposed: 55`, `planCommitted: 53`, `ctEpoch: 3`, **`fnCount: 0`** (рекурсивная проверка `mkSnapshot()`, `teamTac`, `bots`, `EXU`, `INTENT_STATE` — ни одной JS-функции; `tRequestExecute._cbs === undefined`);
    - `Ancient`: `ok: true`, `planProposed: 47`, `planCommitted: 45`, `ctEpoch: 2`, **`fnCount: 0`**;
    - негативные проверки `tFastGo(..., fn)` и `intentProposeTeamPlan(..., { onExecute: fn })` → `non_serializable_action`, устаревший `epoch` → `stale_epoch`, CT `"plan"` + `planEpoch` + `mkSnapshot/mkRestore` → `ok: true`.
- **`v654_determinism.test.js`**: **`5/5 PASS`** (включая Тест 5: `_pendingExec` / `_fastGo` / отсутствие утечки `_cbs`).
- **Мультисид-детерминизм (`seeds = [19, 42, 77, 100, 120]`, `2×4000` тиков в изолированных `vm.createContext` + `digestSnap`)**: **`determinism5Seeds: true` (`0` расхождений во всех 10 парах)**.
- **FoW (`truth_reads.js --check` и `meta_know.js`)**:
  - `truth_reads.js --check`: `76` мест, новых `0`, `"истина"` `0`;
  - `meta_know.js --family=hp`: `dist/core-mirage.js` → `P=-1, K=-1, D=-1` (нет различий за окно); `dist/core-ancient.js` → `P=559, K=559, D=559` (чисто: различия только после законного входа).
- **`snapshot/restore` (`snap_check.js <dist/sim-*.html> --open=1`)**:
  - `sim-mirage.html`: `same: true, first_diff: null` (`snap_bytes: 4438155`);
  - `sim-ancient.html`: `same: true, first_diff: null` (`snap_bytes: 3496545`).

---

## 3. Производительность (Node и Chromium 2D/3D)

### Node (`perf_audit.js`, [STAGE8_0_4_PERF_NODE.json](./STAGE8_0_4_PERF_NODE.json), `seed=120`, `ticks=18000`)
| Карта | База `fc50399` avgMs / p99 / p99.9 / heap | `8.0.4` avgMs / p99 / p99.9 / heap | `fpHash` | `errs` / `stuck` |
|---|---|---|---|---|
| **Mirage** | `5.666` / `27.081` / `46.928` / `178.03 MB` | `4.339` / `16.614` / `29.113` / `229.89 MB` | `227e85c36503...` (= базе) | `0` / `0` |
| **Ancient** | `4.100` / `19.159` / `38.719` / `649.06 MB` | `3.517` / `15.079` / `31.448` / `51.29 MB` | `ac5ee903f76b...` (= базе) | `0` / `0` |

### Браузер Chromium 2D/3D (`perf_browser_audit.js`, [STAGE8_0_4_PERF_BROWSER.json](./STAGE8_0_4_PERF_BROWSER.json), `duration=15s`, `radar`)
| Карта / режим | База `fc50399` avgFps / 1% Low / heap | `8.0.4` avgFps / 1% Low / heap | `liveLow1Fps` | `realErrs` |
|---|---|---|---|---|
| **Mirage `worker-2d`** | `78.8` / `50.5` / `-11.34 MB` | `79.2` / `50.4` / `-7.29 MB` | `59.5` | `0` |
| **Mirage `worker-3d`** | `4.4` / `3.0` / `23.18 MB` | `5.1` / `3.3` / `25.52 MB` | — | `0` |
| **Ancient `worker-2d`** | `76.5` / `54.6` / `8.10 MB` | `76.3` / `46.9` / `15.47 MB` | `59.5` | `0` |
| **Ancient `worker-3d`** | `2.3` / `0.1` / `105.80 MB` | `4.2` / `0.1` / `105.92 MB` | — | `0` |

---

## 4. Регрессии (`reg_runner.js`)
- `reg_runner.js` выполнен (`EXIT = 0`; поскольку ключ `--out=` в `reg_runner.js` не переопределяет целевой файл, итоговая таблица зафиксирована по выводу запуска, а `REG_STATUS.json` возвращён к эталону `fc50399`; для `8.0.5` снимок `REG_STATUS.json` сохраняется в `STAGE8_0_5_REG.json` до отката):
  - **Контрольные сценарии**: **`15/15 PASS`**, `REG-REACH-1..7`: **`7/7 ok`** на Mirage (`REG-013A` ctrl `PASS`, `REG-014` `PASS`);
  - **Естественные матчи (`7 × 12 000` тиков)**: `PASS 11/15`, старые `KNOWN_FAIL` идентичны базе `fc50399` (`REG-001` `0.35%`, `REG-004` `12.5%`, `REG-006` `0.09%`, `REG-013B` `2.5%`), побитовый `fpdiff = 0`.
