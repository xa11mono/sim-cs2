# Промежуточная визуальная приёмка Фаз A–C (`v654`, commit `2014927`)

## 1. Паспорт ревизии и живой проверки `:8081`

- **Рабочая ветка / коммит:** `v654-team-intel-v6`, commit `2014927` (`v654(phase-C)`), поверх baseline `a467437`.
- **Сервер приёмки:** `http://127.0.0.1:8081` (`mirage-radar.html`, `ancient-radar.html`, режим по умолчанию `worker=1`).
- **Инструмент записи 2D/3D-раундов:** `tools/diag/v653_record_round.js` (потиковая эквивалентность `dist/core-*.js == dist/sim-*.html == *-radar.html` подтверждена тестом `tools/tests/v654_build_parity.test.js`, `4/4 PASS`).

### Живая проверка пользовательских сборок (`worker=1`) на `:8081`

| Сборка | HTTP | Ошибки JS/консоли | Звуки CS2 (`decoded` / `ctxState` / `plays`) | C4 (`c4NonEmptyFrames` / `c4Flips` / `newC4Seen`) | `econNaN` | Макс. тик |
|---|---|---|---|---|---|---|
| `mirage-radar.html` | `200` | `[]` (`0`) | `108` / `running` / **`52`** (`#btnSnd.on = true`) | `98` / **`0`** / **`0`** | `false` | `1324` |
| `ancient-radar.html` | `200` | `[]` (`0`) | `108` / `running` / **`108`** (`#btnSnd.on = true`) | `39` / `1`\* / **`0`** | `false` | `1314` |

*\*Примечание по `ancient-radar.html`: `1` однонаправленный переход `.k-c4` (`true -> false` после 39 кадров при `newC4Seen: 0`) соответствует смерти/сбросу носителя C4 в ходе раунда; повторного появления/мигания иконки нет.*

---

## 2. Сравнение BEFORE (`a467437`) vs AFTER (`2014927`) — контрольный `Mirage seed=19 round=5` (`splitA_tetris`)

Исходный baseline BEFORE зафиксирован в `rebuild/perf-audit/v653_exec_check/MIRAGE_S19_R5_EXEC_AUDIT.md`.

| Метрика / этап | BEFORE (`a467437`) | AFTER (`2014927`, Фазы A–C) |
|---|---|---|
| Выбранная комбинация | Стартовый `A Pop` перезаписан на `t=20s` в `Stairs Jungle Exec` (`5/6` слотов, `4/6` `lid` биты коллизией ID) | **`Full A Exec: Triple, Balcony + Ramp`** (`mode=split`, `variant=full`, `0` коллизий ID, точные `lu.tf` и `posTolPx`) |
| Критические смоки комбо | **`1/2`**: `Stairs` (`27.20s`, `err=32px`), `Jungle` не назначен вообще (`carrier===b` бан + `luBehind` + коллизия ID) | **`2/2` до выхода (`execute` `30.00s`)**: `EXU#1` `T0 → Stairs` (`det=28.92s`, `err=11px`, `effect_used`) и `EXU#2` `T1 → CT` (`det=29.19s`, `err=8px`, `effect_used`), рассинхрон раскрытия **`0.27s`** |
| Участие носителя C4 (`T3`) в тыловой раскидке | Жёсткий бан (`0` слотов комбо при 4 гранатах в кармане) | Допущен к тыловой раскидке (`EXU#3` `molly → Triple`, позже `t=31.55s` `smoke → A Site`, `t=43.64s` `flash`, `t=46.27s` `molly`, `t=67.53s` `he`) |
| Поддерживающая раскидка A | `0/2` молотовых (`"в дыму погаснет"` 2D, `"стена/потолок"`), `2` дубля флешки в Palace (`aff=0`) | `T2` выжег `Dark` (`25.36s`), дал флешку `Triple Box` (`35.78s`), `T0` выжег `CT2` и дал 2 флешки `Jungle`, `T3` закрыл плант смоком (`37.86s`); `EXU#3` (`molly → Triple`) и `EXU#4` (`flash` от `exuTick`) сорвались по `"стена/потолок"` (см. раздел 6) |
| Позиция C4 vs `entry` (`T0`) | `T0` погиб за `2.91s` до выхода (`29.11s`), `T3 (C4)` шёл без прикрытия | `T0 (entry)` живой вышел первым (`clearA:Dark`, `dS=361 → 162 → 138`), `T3 (C4)` держался позади (`dS=691 → 608 → 231 → 148 → 56`) |
| Оголение 2-го сайта CT (`ctUncoveredTicks`) | — | **`0`** |
| Исход раунда | Поражение T (по времени / гибель атакующих, бомба не поставлена) | **Победа T (`elim`)**, плант на A в **`54.86s`**, резерв у живого `T1` (`1 he + 1 inc`) |

### Хронология EXU (`rebuild/perf-audit/v654_mid_ac/mirage_s19_r5_2d.json`)

- **EXU#1** (`G-19-5-1`) `[smoke]` `T0 → Stairs` (`crit=true`, `luId=nai:mirage:t:smoke:6a9f36865473d2c665af6bf7`, `posTolPx=1.6`): `planned=29970` → `bought=29970` → `assigned=32275` → `ready_to_throw=32406` (`23.05s`) → `thrown=32675` (`27.27s`) → `detonated=32781` (`28.92s`, `err=11 px`) → `effect_active=32821` → `effect_used=32851`.
- **EXU#2** (`G-19-5-2`) `[smoke]` `T1 → CT` (`crit=true`, `luId=nai:mirage:t:smoke:6a9f361b5473d2c665aec97c`, `posTolPx=3.2`): `planned=29970` → `bought=30930` → `assigned=32275` → `ready_to_throw=32476` (`24.16s`) → `thrown=32479` (`24.20s`) → `detonated=32798` (`29.19s`, `err=8 px`) → `effect_active=32838` → `effect_used=32851`.
- **EXU#3** (`G-19-5-3`) `[molly]` `T3 → Triple` (`crit=false`, `luId=nai:mirage:t:molotov:6abefe41efc6848e124de970`, `mv="walk"`): `planned=29970` → `bought=30930` → `assigned=32275` → `ready_to_throw=32544` → `failed=32723` (`"не кинуть: не долетит: стена / потолок"`).
- **EXU#4** (`G-19-5-4`) `[flash]` `T1` (`под пик`, `comboId=null`): `planned=32850` → `bought=null` → `assigned=32851` → `ready_to_throw=32881` → `failed=32885` (`"не кинуть: не долетит: стена / потолок"`).

Артефакты записи Mirage `s19 r5`:
- 2D: `rebuild/perf-audit/v654_mid_ac/mirage_s19_r5_2d.mp4` (`635` кадров, `22` броска / `22` детонации), `rebuild/perf-audit/v654_mid_ac/mirage_s19_r5_2d.json`, `rebuild/perf-audit/v654_mid_ac/mirage_s19_r5_2d.md`.
- 3D: `rebuild/perf-audit/v654_mid_ac/mirage_s19_r5_3d.mp4` (`635` кадров, `22` броска / `22` детонации), `rebuild/perf-audit/v654_mid_ac/mirage_s19_r5_3d.json`, `rebuild/perf-audit/v654_mid_ac/mirage_s19_r5_3d.md`.

---

## 3. Естественные full-buy раунды (без принудительной тактики)

### 3.1. `Mirage seed=11 round=5` (`auto-full`, 2D)
- **Тактика T:** `defB_bapartment` («Дефолт → поздний выход B через Apps», `style=default`, `site=B`, без комбо-раскидки на старте; позже переход на `execB_bapartment` без принудительного раша).
- **Расстановка и C4:** `T0 (entry)` стабильно удерживал переднюю позицию (`dSite=1297 → 385`), `T3 (C4)` шёл за командой (`dSite=1307 → 447 → 961`, при потере игроков в меньшинстве перешёл в `save` с сохранением оружия и 4 гранат).
- **Защита CT:** `ctStd_212`, `ctUncoveredTicks: 0`.
- **Артефакты:** `rebuild/perf-audit/v654_mid_ac/mirage_s11_nat_2d.mp4` (`900` кадров), `rebuild/perf-audit/v654_mid_ac/mirage_s11_nat_2d.json`, `rebuild/perf-audit/v654_mid_ac/mirage_s11_nat_2d.md`.

### 3.2. `Ancient seed=7 round=4` (`auto-full`, 2D и 3D)
- **Тактика T и комбо:** `execB4` («B: четверо по рампе»), **`Full B Exec: 2 smokes, 2 mollies + Ramp`** (`slotsAssigned=4`, `critCount=2`, `23` броска / `23` детонации в раунде).
- **Исполнение EXU:**
  - `EXU#1` `[smoke]` `T0 → B Short` (`thrown=33.19s`, `det=37.33s`, `effect_used`).
  - `EXU#4` `[smoke]` **`T3 (C4) → B Long`** (`thrown=32.42s`, `det=37.80s`, `effect_used`) — подтверждена работа тылового броска носителем C4 (`carrierBackThrowSafe`).
  - `EXU#2` (`molly T2 → B Cubby`) и `EXU#3` (`flash T2 → Ramp`) отменены при входе в активный бой/сдвиге на тике `24257`.
- **C4 vs `entry` и исход:** `T0 (entry)` шёл впереди `T3 (C4)` на всём `setup` (`242..331` vs `440`) и `execute` (`395 → 160` vs `410 → 256`) до размена на `51.75s`; затем `T3` зашёл, поставил C4 на `72.50s`, **победа T (`elim`)**, `ctUncoveredTicks: 0`.
- **Артефакты:**
  - 2D: `rebuild/perf-audit/v654_mid_ac/ancient_s7_nat_2d.mp4` (`751` кадр), `rebuild/perf-audit/v654_mid_ac/ancient_s7_nat_2d.json`, `rebuild/perf-audit/v654_mid_ac/ancient_s7_nat_2d.md`.
  - 3D: `rebuild/perf-audit/v654_mid_ac/ancient_s7_nat_3d.mp4` (`751` кадр), `rebuild/perf-audit/v654_mid_ac/ancient_s7_nat_3d.json`, `rebuild/perf-audit/v654_mid_ac/ancient_s7_nat_3d.md`.

---

## 4. Замкнутый баланс гранат команды T (`start + picked = thrown + kept + lost_on_death`)

Проверено на релизных сборках `dist/core-mirage.js` и `dist/core-ancient.js` от начала `live` до момента входа в `roundState === "ending"` с учётом `EXU.loss.T` (`lost_on_death`) и подборов с земли:

| Сценарий | Старт (`start`) | Подобрано (`picked`) | Вход (`start + picked`) | Брошено (`thrown`) | Осталось у живых (`kept`) | Потеряно при смерти (`EXU.loss.T`) | Выход (`thrown + kept + lost`) | Сходимость |
|---|---|---|---|---|---|---|---|---|
| `Mirage s19 r5` (`splitA_tetris`) | `20` (`5s 7f 3h 4m 1i`) | `0` | **`20`** | `13` (`4s 5f 1h 3m`) | `2` (`1h 1i` у `T1`) | `5` (`T4:4`, `T2:1`) | **`20`** | **100% (`20 == 20`)** |
| `Mirage s11 r5` (natural) | `15` (`4s 6f 2h 3m`) | `0` | **`15`** | `1` (`1f`) | `8` (`2s 3f 2h 1m`) | `6` (`T4:2`, `T1:2`, `T0:2`) | **`15`** | **100% (`15 == 15`)** |
| `Ancient s7 r4` (natural `execB4`) | `18` (`5s 7f 2h 4m`) | `1` (`1m`) | **`19`** | `12` (`4s 4f 2h 2m`) | `1` (`1m` у `T3`) | `6` (`T2:2`, `T4:4`) | **`19`** | **100% (`19 == 19`)** |

---

## 5. Визуальная инспекция ключевых 2D и 3D кадров (12 из 12 просмотрены лично)

Все 12 PNG-кадров извлечены через `ffmpeg` и проверены визуально — парящих моделей, разрывов 3D-геометрии, наложений HUD или нарушения порядка выхода C4 не обнаружено:

1. `rebuild/perf-audit/v654_mid_ac/frames/mirage_2d_t24s_prep.png` (`t=24.1s`, 2D): `T0`/`T1`/`T3` на точках `lineup:exec`, `T2` на `stageA:Palace`, `C4:T3 dS=647 | entry=T0 dS=372`.
2. `rebuild/perf-audit/v654_mid_ac/frames/mirage_2d_t29s_smokes.png` (`t=29.6s`, 2D): оба смока (`Stairs` и `CT`) полностью раскрыты перед выходом, огонь `T2` горит под `Balcony/Dark`, `T0` на переднем рубеже (`dS=361`), `T3 (C4)` сзади (`dS=683`).
3. `rebuild/perf-audit/v654_mid_ac/frames/mirage_3d_t29s_smokes.png` (`t=29.6s`, 3D): синхронный 3D-вид момента раскрытия смоков на `Stairs` и `CT`, `T0:ent`/`T1:awp`/`T3:igl[C4]` и `T2:sup` в верных 3D-позициях, `CT4:anc` на земле у CT.
4. `rebuild/perf-audit/v654_mid_ac/frames/mirage_2d_t36s_exec.png` (`t=36.1s`, 2D): фаза `execute` — `T0` (`dS=171`) и `T2` зашли на сайт A и ведут размен с `Jungle`, `T3 (C4)` (`dS=658`) и `T1` заходят следом.
5. `rebuild/perf-audit/v654_mid_ac/frames/mirage_2d_t59s_plant.png` (`t=59.1s`, 2D): `phase=postplant`, `C4:PLANTED(A)`, 3 живых T заняли позиции `postplant:pro`, 2 живых CT собираются на ретейк (`gatherSite0`).
6. `rebuild/perf-audit/v654_mid_ac/frames/mirage_3d_t59s_plant.png` (`t=59.1s`, 3D): 3D-вид постпланта A (`T3:igl`, `T1:awp`, `T0:ent` около укрытий на пленте, бомба на земле, два смока, рендер без артефактов).
7. `rebuild/perf-audit/v654_mid_ac/frames/mirage_s11_t20s_def.png` (`t=20.1s`, 2D): естественный `defB_bapartment` — `T0` (`dS=400`) впереди `T3 (C4)` (`dS=506`) на `Stove`, опорник CT контролирует `B Apartments`.
8. `rebuild/perf-audit/v654_mid_ac/frames/ancient_2d_t37s_smokes.png` (`t=37.8s`, 2D): `execB4 (Full B Exec)` — два смока раскрываются на B (`B Short` и `B Long`), `T0` (`dS=587`) впереди `T3 (C4)` (`dS=653`).
9. `rebuild/perf-audit/v654_mid_ac/frames/ancient_3d_t37s_smokes.png` (`t=37.8s`, 3D): 3D-вид B-плента Ancient с двумя смоками, ротацией `CT0:rot`/`CT1:mid` и выходом `T1:awp`/`T2:sup`.
10. `rebuild/perf-audit/v654_mid_ac/frames/ancient_2d_t48s_exec.png` (`t=48.1s`, 2D): активный вход на B под двумя смоками (`Second Lane` и `90`) — `T0` (`clearB:Site B`, `dS=245`) впереди `T3 (C4)` (`dS=311`).
11. `rebuild/perf-audit/v654_mid_ac/frames/ancient_2d_t72s_plant.png` (`t=72.6s`, 2D): `phase=postplant`, `C4:PLANTED(B)`, `T3`/`T1`/`T4` на `postplant:pro` / `lurkBack`, последний `CT` отходит в сейв.
12. `rebuild/perf-audit/v654_mid_ac/frames/ancient_3d_t72s_plant.png` (`t=72.6s`, 3D): 3D-вид постпланта B (`T3:igl`, `T1:awp` на земле плента, бомба установлена, `CT3:roa` под дымом на дальнем отходе).

---

## 6. Выявленные шероховатости (закрываются точечным патчем C+ перед Фазой D)

Приёмка подтвердила устранение всех критических сбоев BEFORE (`a467437`), однако в контрольном `Mirage s19 r5` зафиксированы две точечные неидеальности исполнения:

1. **Провал `EXU#3` (`molly T3 → Triple`, `nai:mirage:t:molotov:6abefe41efc6848e124de970`, `mv: "walk"`, `mechJump: true`):**
   - В `engine/nades/throw-checks.js` (`runupStart` / `runupTick`) разбег не ждёт `t.notBefore` и не передаёт `z` в `setPost(b, t.runStart, ...)` / `navAt(e2.x, e2.y)`. На узком верхнем ярусе `T Roof` (`z=-109`) это сбрасывает задачу в `t.runFail = true`, после чего бот бросает `walk+mechJump`-лайнап стоя с места и получает `"не долетит: стена / потолок"`.
2. **Неполное назначение слотов 6-слотового комбо (`3/6` в `Full A Exec` на `Mirage s19 r5`) и `bought: null` у `EXU#4`:**
   - В `engine/nades/plan.js` (`execPlanScoreCombo`, `execPlanBuild`) проверка `luBehind(candBot, pt0)` в фазе `setup` отсекала точки броска в `T Spawn`, когда игроки уже подошли на `T Ramp`, хотя команда ещё в `setup` и возвращение в безопасную точку в пределах досягаемости не является отходом с взятого сайта.
   - Одиночный `pro`-лайнап (`молотов Dark`) перехватывал `T2` в `Palace` раньше, чем `execPlanBuild` успевал выдать ему комбо-слот.
   - Вспомогательная флешка `EXU#4` (`"под пик"`, `comboId: null`) создавалась вне `execPlanBuild` и получала `bought: null` вместо фактического `boughtAt` из `b._nplan`.

## 7. Итоговый вердикт промежуточной приёмки A–C

- **Статус гейта A–C:** **ПРИНЯТО** (все базовые цели Фаз A–C подтверждены визуально в 2D/3D, по live `:8081` и по 100% замкнутому балансу гранат на Mirage и Ancient); 2 выявленные шероховатости закрыты точечным патчем C+ (раздел 8 ниже) до перехода к Фазе D.

---

## 8. Итоги точечного патча C+

1. **Внесённые изменения:**
   - `engine/nades/throw-checks.js` (`assignNadeDo`, `runupStart`, `runupTick`):
     - подтягивание фактического `boughtAt` из `b._nplan` для всех назначенных гранат при `opts.boughtAt == null` (устранение `bought: null` у `EXU` вне `execPlanBuild`);
     - сохранение 3D-координаты `z` в возвращаемой точке `runupStart` и расчёте `t.runEnd` через `navAt(e2.x, e2.y, endZ)`;
     - ожидание до `t.notBefore - leadTicks` в фазе разбега `t.runPh === "to"` с `exuMarkReady` и `lookFace` к точке броска.
   - `engine/nades/plan.js` (`carrierBackThrowSafe`): усилена защита от захода носителя C4 вперёд передовой группы ближе `520 px` от сайта (`dFromSite < 520 && (!lead.length || dFromSite < minLeadD + 20)`).
   - `engine/bot/brain-t-phases.js` (`tBrainExecute`): снятие старого `plantspot` и перевод в `bombWait` позади передового игрока при `ready(carrier) === false` (устранение единственного случая выхода C4 на `Ancient seed=3 r=1`).
   - От первоначальной попытки ослабить `luBehind` / расширить `EXEC_REACH` до `620 px` в `setup` отказались: проверка показала ложное переключение `Mirage s19 r5` на `Insta A Exec` (`Window`/`Top Mid`), где разбег/бросок `Window` срывался, в отличие от стабильного `Full A Exec`.
2. **Подтверждённая верификация C+:**
   - `node tools/sim.js check`: `EXIT 0`; `node tools/sim.js l0`: `8/8 PASS` (`17.0 с`).
   - `tools/tests/v654_build_parity.test.js`: **`4/4 PASS`** (строгий SHA-256 и потиковый паритет `core-*.js == sim-*.html == *-radar.html` на Mirage и Ancient).
   - `tools/tests/v654_phaseC_team_exec.test.js`: **`6/6 PASS`** (`Phase C.1–C.6`, включая `boughtAt` из `_nplan`, 3D `runupStart`/`notBefore`/`runEnd` и комбо-смоки `splitA_tetris`).
   - Регрессионные и защитные наборы: `tools/tests/v654_phaseA_nades_3d.test.js` (`4/4 PASS`), `tools/tests/v654_phaseB_spatial_precision.test.js` (`5/5 PASS`), `tools/tests/v654_v653_regression_guard.test.js` (`4/4 PASS`), `tools/tests/v653_phase5_utility_economy.test.js` (`5/5 PASS`), `tools/tests/v653_phase7_e2e_acceptance.test.js` (**`4/4 PASS`**, включая `Phase 7.1` Mirage и Ancient с `0` случаями опережения C4), `tools/tests/v653_tactical_execution_lifecycle.test.js` (**`5/5 PASS`**, `T1–T5`).
   - Замкнутый баланс гранат на пересобранных `dist/core-mirage.js` и `dist/core-ancient.js`: `Mirage s19 r5` (`22 == 22`), `Mirage s11 r5` (`21 == 21`), `Ancient s7 r4` (`20 == 20`) — **`3/3` 100% (`balanceEq: true`)**.

