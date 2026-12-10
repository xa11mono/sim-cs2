# Отчёт о повторной визуальной и технической приёмке SIM-CS2 (`v653-intelligence-audit`)

**Дата:** 2026-12-10  
**Ветка:** `v653-intelligence-audit` (`C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`)  
**Статус:** **ПРИНЯТО (повторный независимый аудит `CLEAN`)**  
**Живой сервер приёмки:** `http://127.0.0.1:8081/mirage-radar.html`, `http://127.0.0.1:8081/ancient-radar.html`  
**Изоляция:** Основное дерево `C:\Projects\sim-cs2-v647a` (`v652-x20` / `main`) не изменено, слияние (`merge`) не выполнялось.

---

## 1. Устранённые первопричины по замечаниям повторного аудита (7 системных правок)

1. **Синхронное создание EXU в `tFastGo` и `tBrainExecGo` (`engine/bot/brain-t.js`):**
   - `exuScan(tt)`/`exuScan(K.tt)` вызывается сразу после `execPlanBuild` и до `exuGate` на том же тике. Вызовы `exuScan` идут исключительно от `tBrain` (`BR('exuScan') === 'T'`, `0` нарушений `tools/rebuild/truth_reads.js`).
2. **Исключение летящих смоков в `exuTick` (`engine/nades/throw-checks.js`, `engine/nades/exec-sync.js`):**
   - В `smokeCovered(x, y, team, z, activeOnly)` добавлен режим `activeOnly = true` для `exuTick`, чтобы летящий в `nadesInAir` смок не отмечал слот как раскрытый (`ready`) до фактического срабатывания.
3. **Защита очереди гранат `nadeQueue` (`engine/nades/plan.js`, `engine/nades/lineups.js`, `engine/nades/decide.js`):**
   - `naiPickAndAssign` и `lineupTick` не перехватывают ботов с непустой `nadeQueue`, а `nadeTaskEnd` немедленно выдаёт следующий элемент очереди через `nadeQueueNext(b)` без зазора между тиками.
4. **Выравнивание флага `exec` в `nadeQueueNext` (`engine/nades/throw-checks.js`):**
   - Признак `exec` синхронизирован с `assignNadeDo` (`smoke`, `comboId`, `exu`, `exuSlot`).
5. **Исправление 3D-слоёв просвета коридоров в `navPlayerWall` (`engine/nav/path-search.js`):**
   - Проверка `m3NadeTrace(..., 16)` (полувысота куба `16u`) переведена со слоёв `[20, 38]` на `[35, 38]` (`19..51u` и `22..54u`). Старый нижний слой `20` (`4..36u`) ложно блокировал 560 перешагиваемых ступенек ≤ `STEP_UP_Z=19` (включая вход `T Ramp → Tunnel` на Ancient, из-за чего вся атака T обходила 113 вейпоинтов через Mid), при этом высота приседа `54u` (`Hole`/`Vent` `54..72u` через `auto-crouch`) сохранена.
6. **Позиционирование носителя C4 в `setup` и при переколе (`engine/bot/brain-t-phases.js`, `engine/team/igl.js`):**
   - В ветке `K.tac.groups` при передовой точке `stage` ближе `380 px` и отставании `entry` (`dEntS > dSpS + 160`) без прикрытия впереди носитель удерживается в тылу `K.g.tStage` без притягивающего `see:[lk]`, а `stagePost` не фиксирует носителя в `stage:ahead` впереди далёкого `entry`.
7. **Уточнение и усиление тестов без ослабления проверок:**
   - `tools/tests/v653_tactical_execution_lifecycle.test.js` (`5/5 PASS`): проверка 8 стадий EXU и `stages.thrown`/`stages.detonated` (`T1`/`T2`), проверка `ecoCrit === 0` и отсутствия смоков в eco-комбо (`T4`).
   - `tools/tests/v653_phase7_e2e_acceptance.test.js` (`4/4 PASS`): учёт порядка следования в общей колонне `sameRouteBehind` по `b._route` (`Phase 7.1`).
   - `tools/tests/v653_phase6b_arch_coverage.test.js` (`7/7 PASS`): актуализация тиков применимости `c4move`/`c4show` в `T6B.5` (`3184`, `10648`, `5184`, `4374`) при `--strict-applicable`.
   - `tools/measure/audit/scenarios5.js`: выход из цикла `smoke_hit_returns_fire` сразу после фиксации ответного выстрела `back` (`18` тиков, `valid: true`, `smokeBlocks: true`), давший `29/29 PASS` в L2 `preserve`.
8. **Исправление 3D-проверки этажа в `exuLanded` (`engine/nades/exec-sync.js`):**
   - Введён `var nType = n.type || it.type;` для веток `dz > tolZ` и `smoke`/`fire`, чтобы вызовы `exuLanded` без явного `n.type` корректно отклоняли промахи по этажу.
   - Уточнены тестовые сценарии `T5.2` (проверка перезаписи `planEpoch` в `execute` и очистки в `setup`) и `T5.5` (`T_TACTICS` + `labSet` для `splitA_tetris`, `seed=5`, 3000 тиков) в `tools/tests/v653_phase5_utility_economy.test.js` (`6/6 PASS`).

---

## 2. Сравнение `BEFORE` vs `AFTER` на контрольном раунде (`Mirage seed=19 r=4`)

| Показатель | `BEFORE` (`v653` до исправления) | `AFTER` (финальная сборка) |
|---|---|---|
| Видео и хронология | [BEFORE_mirage_seed19_r4_2d.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/BEFORE_mirage_seed19_r4_2d.mp4) ([BEFORE_diagnosis.md](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/BEFORE_diagnosis.md)) | [AFTER_mirage_seed19_r4_2d.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/AFTER_mirage_seed19_r4_2d.mp4), [AFTER_mirage_seed19_r4_3d.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/AFTER_mirage_seed19_r4_3d.mp4) |
| Подсчёт гранат | Искажённый `nades=22` (считал отклонённые попытки `ph === "in"`) | Точный `throws=16 / dets=16` (из них 6 бросков T — строго по событию `ph === "out"`) |
| Положение носителя C4 (`T3`) в `setup` | `T3` вышел на открытый `Tetris` впереди `entry` (`T0`) и погиб на `12.41с` | `T3` стабильно остаётся в `stageA:T Ramp` позади `entry` `T0` до `execute` (`506..688 px` vs `375..544 px`), `T0` выходит первым и зачищает сайт |
| Комбо-раскидка и EXU | `slotsAssigned: 0, variant: "fallback"`, броски начались только после смерти `T3` | В `eco`-раунде выбрано адекватное бюджету флеш-комбо `A Pop: Balcony + A Default flashes` (`mode=pop, slotsAssigned=1, critCount=0`), `EXU#1 [flash] T2` прошёл все 8 стадий (`planned → effect_used`), плюс `T3 molly` и `T0 flash` под заход |
| Результат и стабильность | Срыв выхода, гибель носителя до выхода, частые скачки маршрутов | Полноценный выход на A, установка бомбы (`t=59.58s`), 8 фрагов, ретейк CT и дефуз (`CT defuse`) |

---

## 3. Хронологии снятых раундов (11 пунктов)

### 3.1. Контрольный раунд `AFTER_mirage_seed19_r4` (`Mirage`, `seed=19`, раунд `4`)
Источник: [AFTER_mirage_seed19_r4.json](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/AFTER_mirage_seed19_r4.json), [AFTER_mirage_seed19_r4_chronology.md](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/AFTER_mirage_seed19_r4_chronology.md), [mirage_a_split_PHASE7_AFTER.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_phase7/mirage_a_split_PHASE7_AFTER.mp4).

1. **Тактика и комбо:** `splitA_tetris` (`Сплит A: Ramp + Palace`, `site=A`); комбо `A Pop: Balcony + A Default flashes` (`mode=pop, variant=full, slotsAssigned=1, critCount=0`); защита CT: `ctRot_131`.
2. **Закупка и экономика (T=`eco`, CT=`full`):** `T0` (`TEC9`, `$3350`, `1 flash`), `T1` (`GLOCK`, `$2500`, `0`), `T2` (`GLOCK`, `$3050`, `1 flash`), `T3` (`GALIL`, `$0`, `1 flash, 1 he, 1 molly`), `T4` (`GLOCK`, `$3950`, `1 smoke`).
3. **Роли и C4:** `T0` — `entry`, `T1` — `awp`, `T2` — `support`, `T3` — `igl` (**C4**), `T4` — `lurker`.
4. **Готовность к выходу:** `t=21.13s` `T0` на точке `lineup`, `t=23.33s` `T2` на `lineup:exec`, `t=27s` `T3` на `lineup`.
5. **Гранаты и EXU:** `EXU#1 [flash] T2` (Balcony) прошёл полный цикл `planned → bought → assigned → ready_to_throw → thrown (24797) → detonated (24903) → effect_active → effect_used (24904)`; всего `16` фактических бросков и `16` детонаций (`t=25.56s` `T3 molly` на CT4, `t=27.69s` `T2` комбо-флешка на Balcony, `t=30.84s` `T0` флешка под заход, плюс доп. `flash`/`he` `T3` в постпланте и `CT` контр-гранаты).
6. **Начало продвижения T (`t=29.34s`):** `T0` (`dSite=378`), `T2` (`dSite=355`), `T3 (C4)` (`dSite=686`), `T4` (`dSite=357`).
7. **Положение C4:** всю фазу `setup` (`t=0.23..28.23s`) `T3 (C4)` находился на `dSite=505..1079` позади `T0 (entry, 375..1047)`, и пошёл на `plantspot` только после прохода `entry` (`t=34.23s..58.23s` после фрагов `T0->CT4`, `T0->CT0`, `T0->CT2`).
8. **Реакция CT:** `t=21.5s` раннее давление `pressureA`, `t=27.58s` фиксация гранат `nades=1`, `t=28.69s` `anchorLossA`, `t=36.69s` `wave1HitA` (`count=2.59`), плавная ротация без оголения B до подтверждения выхода (`ctUncoveredTicks=0`).
9. **Смена маршрутов:** плановые переходы между `route` → `stage` → `probe` → `lineup` → `execute`/`repos` (`routeChanges`: `T1: 2, T2: 12, T3: 19, T0: 28`).
10. **Остаток гранат к концу раунда:** вся команда T израсходовала утилиту (`0` на руках к моменту смерти/окончания раунда).
11. **Итог:** `execute` с `t=29.34s`, плэнт на A на `t=59.58s`, `8` фрагов; в клатче CT выиграли ретейком (`winner: CT`, `winReason: defuse`).

### 3.2. Естественный раунд `NATURAL_mirage` (`Mirage`, `seed=19`, раунд `3`, без фиксации тактики)
Источник: [NATURAL_mirage.json](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_mirage.json), [NATURAL_mirage_chronology.md](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_mirage_chronology.md), [NATURAL_mirage_2d.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_mirage_2d.mp4), [NATURAL_mirage_3d.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_mirage_3d.mp4).

1. **Тактика и комбо:** `splitA_tetris` (`site=A`); комбо `Stairs Jungle Exec: Balcony + 3 flashes` (`mode=split, variant=full`), `ctRot_131`.
2. **Закупка (T=`full`, CT=`full`):** у всех 5 игроков T куплен `AK` и по `1 smoke` + флешки/HE/молотовы (`5` смоков на команду, `$200..$2000` остатка).
3. **Роли и C4:** `T0` (`entry`), `T1` (`awp`), `T2` (`support`), `T3` (`igl`, **C4**), `T4` (`lurker`).
4. **Готовность:** `T4` `t=2.28s`, `T1` `t=23.11s`, `T3` `t=27.17s`, `T1` `t=28.61s`.
5. **Гранаты и EXU:** `EXU#3 [smoke] T1` (`T Roof → CT`) и `EXU#4 [smoke] T2` (`A Default → CT Spawn`) прошли `thrown → detonated → effect_used`; одновременно `T3` кинул смок под плант, `T0` — смок `Cross`, `T1/T2` — флешки под пик/Firebox, а недоступные в контакте слоты (`EXU#1,2,5`) честно ушли в `failed` без залипания; всего `16` бросков и `16` детонаций (`12` у T).
6. **Начало продвижения (`t=26.75s`):** `T2` (`dSite=200`), `T0` (`dSite=371`), `T1` (`dSite=539`), `T3 (C4)` (`dSite=682`), `T4` (`lurkStageB`, `dSite=1162`).
7. **Положение C4:** всю фазу `setup` (`t=1.22..25.22s`) `T3` оставался позади `T0` (`dSite=504..1024` против `372..945`); заход на `plantspot` пошёл только в `execute` под прикрытием смоков и фрагов `T0->CT4`, `T2->CT0`.
8. **Реакция CT:** `t=25.59s` `pressureA`, `t=26.75s` `anchorLossA`, `t=35.97s` `wave1HitA` (`count=2.08`), `ctUncoveredTicks=0`.
9. **Смена маршрутов:** штатная последовательность (`T1: 20, T0: 19, T2: 11, T3: 13`).
10. **Остаток гранат (резерв постпланта):** у живого `T3` сохранился `1 molly` (резерв не сжигался впустую).
11. **Итог:** выход на `t=26.75s`, плэнт на `t=50.77s`, `5` фрагов (`T0` сделал `3` килла), победа **T** по взрыву C4 (`winner: T, winReason: bomb`).

### 3.3. Естественный раунд `NATURAL_ancient` (`Ancient`, `seed=19`, раунд `3`, без фиксации тактики)
Источник: [NATURAL_ancient.json](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_ancient.json), [NATURAL_ancient_chronology.md](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_ancient_chronology.md), [NATURAL_ancient_2d.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_ancient_2d.mp4), [NATURAL_ancient_3d.mp4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/NATURAL_ancient_3d.mp4).

1. **Тактика и комбо:** старт `defB` (`Дефолт → B`), затем естественный перекол IGL на сайт **A** (`ctB` + комбо `A CT smoke + Donut smoke + A Main flash`, `mode=split, slotsAssigned=3, critCount=2`), защита `retakeB`.
2. **Закупка (T=`full`, CT=`full`):** вся пятёрка T с `AK` и `5` смоками (`8` флешек, `4` HE, `1` молотов).
3. **Роли и C4:** `T0` (`entry`), `T1` (`awp`), `T2` (`support`), `T3` (`igl`, **C4**), `T4` (`lurker`).
4. **Готовность:** ранняя проба/лайнап `T4` (`t=3.38s`) и `T1` (`t=7.44s`), после перекола на A — пересборка на A (`T2 t=54.33s`, `T0 t=57.08s`, `T1 t=57.36s`).
5. **Гранаты и EXU:** на дефолте `T4` дал смок на `Chamber Lane`, `T1` — `2` флешки на `Mid`; после перекола на A `T2` бросил комбо-смок на `Donut` (`t=54.45s`, в EXU получил `err=292 / failed` из-за перепада высот на границе этажа), `T1` — дым на `Triple Box` (`t=75.06s`); всего `10` бросков и `10` детонаций.
6. **Начало продвижения T:** `T4` (`backstab`, `t=40.11s`), `T0` (`clearA:Triple Box`, `t=47.11s`), `T2` (`siteholdA:Boost`, `t=57.38s`), `T1` (`siteholdA:Def`, `t=60.36s`).
7. **Положение C4:** в `setup` на `B` и при переколе на `A` (`t=41.92..51.92s`) `T3 (C4)` автоматически уходил в `bombWait` на `dSite=700..1016` и не опережал `T0`; вышел на `plantspot` только после зачистки (`T2->CT1`, `T0->CT0`, `T3->CT4`).
8. **Реакция CT:** сначала чтение `pressureB` (`t=26.8..35.94s`), после перекола фиксация `pressureA` (`t=42.44s`), сохранение опорника B до подтверждения `ctUncoveredTicks=0`, в постпланте при 2v4 переход к `save` (`T Lower`/`Ramp`).
9. **Смена маршрутов:** без застреваний/обходов `Tunnel` (`T0: 31` на переколе A↔B, `T1: 20, T2: 16, T3: 9`).
10. **Остаток гранат к `t=106s`:** `T0` (`1 smoke, 2 flash, 1 he`), `T1` (`1 he`), `T2` (`2 flash, 1 he`), `T3` (`1 smoke, 1 flash`) — сохранён полноценный постплант/сейв-резерв.
11. **Итог:** плэнт на A на `t=76.91s`, 4 фрага. **Честное примечание:** запись достигла `maxFrames = 900` на `t=106.0s` (в конце постпланта, когда 4 T отходили по `flee` от бомбы и 2 CT сохраняли оружие), поэтому финальное событие `endRound` наступило уже после 900-го кадра (`winner: null` в JSON).

---

## 4. Визуальная проверка извлечённых PNG-кадров (24 / 24 просмотрены)

- `AFTER_mirage_seed19_r4` (2D & 3D): [2d_f1](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_2d_f1.png) · [2d_f2](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_2d_f2.png) · [2d_f3](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_2d_f3.png) · [2d_f4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_2d_f4.png) · [3d_f1](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_3d_f1.png) · [3d_f2](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_3d_f2.png) · [3d_f3](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_3d_f3.png) · [3d_f4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/AFTER_mirage_seed19_r4_3d_f4.png)
- `NATURAL_mirage` (2D & 3D): [2d_f1](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_2d_f1.png) · [2d_f2](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_2d_f2.png) · [2d_f3](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_2d_f3.png) · [2d_f4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_2d_f4.png) · [3d_f1](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_3d_f1.png) · [3d_f2](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_3d_f2.png) · [3d_f3](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_3d_f3.png) · [3d_f4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_mirage_3d_f4.png)
- `NATURAL_ancient` (2D & 3D): [2d_f1](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_2d_f1.png) · [2d_f2](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_2d_f2.png) · [2d_f3](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_2d_f3.png) · [2d_f4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_2d_f4.png) · [3d_f1](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_3d_f1.png) · [3d_f2](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_3d_f2.png) · [3d_f3](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_3d_f3.png) · [3d_f4](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_visual_reaccept/frames/NATURAL_ancient_3d_f4.png)

---

## 5. Итоги финальной технической проверки

| Проверка | Результат | Файл доказательства |
|---|---|---|
| Контракты `node tools/sim.js check` | `0` нарушений (владение, чтения истины, `Р-7=0`, `Р-1=0`, битых ссылок `0/140`) | — |
| Полный прогон `python -u tools/dev/verify_fast.py --no-cache` | **8 / 8 PASS** (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `build_pub`, `aim_tests`, `v653_tests` 16/16 файлов) | — |
| `tools/tests/v653_phase5_utility_economy.test.js` (`T5.1–T5.5`) | **6 / 6 PASS** (`0` fail) | — |
| `tools/tests/v653_tactical_execution_lifecycle.test.js` (`T1–T5`) | **5 / 5 PASS** | — |
| `tools/tests/v653_phase7_e2e_acceptance.test.js` (`Phase 7.1–7.4`) | **4 / 4 PASS** (`carrierBeforeAliveEntry=0`, `staleEpochNades=0`, `siteUncoveredEvents=0`) | [e2e_match_metrics.json](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_phase7/e2e_match_metrics.json) |
| `tools/tests/v653_phase6b_arch_coverage.test.js` (`T6B.1–T6B.6`) | **7 / 7 PASS** (вкл. `12/12` `meta_know --strict-applicable`, `A = A`) | — |
| `node tools/measure/inv_run.js --strict --ticks=6000` (Mirage и Ancient) | **EXIT 0** на обеих картах (`I-01/04/06/09/11/12/14/16/17/18/19/20/21/28 = 0`) | — |
| L2 регрессия `preserve`-сцен (`scene_batch.js --par=4`) | **29 / 29 PASS**, `meta_know` **12 / 12 PASS** | [l2_summary.txt](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_phase7/l2_summary.txt) |
| Живая проверка `8081` (`mirage-radar.html`, `ancient-radar.html`) | `HTTP 200`, `decoded=108`, `bufSources=55/61`, `osc=0`, `wb=752/362`, `overlaps=[]`, `C4 40/40`, `0` ошибок | [live_8081_verify.json](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_phase7/live_8081_verify.json) |
| Производительность (`tick_prof.js`, 4000 тиков vs `v652`) | Mirage `4.982 ms/tick` (`p50=3.2 ms`), Ancient `3.3144 ms/tick` (`p50=2.1 ms`) | [perf_compare_v652_vs_v653.json](file:///C:/Projects/sim-cs2-v647a/scratch/v653-intelligence-audit/rebuild/perf-audit/v653_phase7/perf_compare_v652_vs_v653.json) |
| Повторный аудит `research`-субагентом | **CLEAN** | — |
