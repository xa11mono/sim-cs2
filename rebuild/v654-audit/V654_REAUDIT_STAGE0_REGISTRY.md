# Этап 0. Реестр воспроизведения контрольных эпизодов и BEFORE-база V654 (`5abe10d`)

Дата фиксации: 2026-12-10 / 2026-12-11.  
Базовое состояние: ветка `v654-team-intel-v6`, коммит `5abe10d` (до внесения каких-либо исправлений повторного аудита).  
Контрольное воспроизведение: **Mirage, `seed=290928`** (обычный режим `normal` и строгий режим `strict` с фиксированной тактикой `splitA_tetris`), плюс 78 естественных и строгих раундов на **Mirage** и **Ancient**.

---

## 1. Разделение наблюдений, подтверждённых дефектов и допустимого поведения

| ID эпизода | Раунд / Тик / Игровое время | Игрок и XYZ | Тактика / Эпоха / Задача | Известная игроку и команде информация | Каналы (движение / взгляд / бой / гранаты) | Классификация и первопричина |
|---|---|---|---|---|---|---|
| `EP-01` (Этап 1) | `strict` R1, `t=1491–1509` (8.3–8.6 с live) | `P5 (CT0, mid)` `(1046, 1386, -180)` на «Cross» | `mid` / ep=1 / `mid@1085,1331` (`hold`) | Угроза входа A Ramp; на `t=1505` визуально замечает `P0 (T0)` на `(1586,1287)` | `move`: `spd=0` (`MOVE_STOP[6]`); `look`: `'throw'`; `combat`: не стреляет (`throwUntil=1509`); `nade`: HE в `(1242,1401)` | **Подтверждённый дефект + допустимое в части `HE`**: задержка HE на Cross может быть оправдана, но 1) `throwUntil=tick+18` остаётся после `b.nadeTask=null`, 2) `updateNadeTask1` выходит до проверки `throwUntil` (`engine/nades/throw-checks.js`), 3) `MOVE_STOP[6]` (`engine/bot/move.js`) и `engine/bot/shoot.js` замораживают бота на открытом пространстве при `saw=true` |
| `EP-02` (Этап 2, R1) | `strict` R1, `live=960` | `T2 (support)`, `T3 (igl)` | `splitA_tetris` (`Ramp+Balcony` 2 флешки) / ep=1 | Командный закуп: `T2` (`1S, 2F`), `T3` (`2F, 1M`) | В `execPlanFinal` попал только 1 слот (`T3 flash`, `failed`); `T2` получил `reassign` флешку, 4 отказа `2539..2601`, выход без поддержки | **Подтверждённый дефект**: `assignNadeDo` (`engine/nades/throw-checks.js`) не выдаёт `luOwnGrp="*"` для `source:"reassign"` → резерв не используется; комбо-флешки в `split` получают `exec:false` (`engine/nades/plan.js`) и срываются при 1-м тике контакта |
| `EP-03` (Этап 2, R2) | `strict` R2, `live=6259` | `T0 (donk)`, `T1 (sh1ro)`, `T3 (magixx)`, `T4 (zont1x)` | `splitA_tetris`, стартовый `comboIntent`: `Insta A Exec (4 smokes + A Default)` | Вся команда уходит со спавна в `setup`; у `T4` резерв (`1S,1F,1HE,1M`) | В таблице `#econ` `donk` выведен дважды (`Smoke + Flash`); `T3 Top Mid` и `T1 flash` сорваны; брошен только `T1 Stairs` | **Разделение**: назначение 2+ гранат одному игроку — **допустимо**; дублирование строки ника в карточке `#econ` — **дефект UI** (`view/hud/killfeed.js` рендерит `1 tr` на слот); выбор `Insta`-комбо (клики со спавна) в `preExecWalk` и срыв флешек/Top Mid при `exec=false` — **подтверждённые дефекты** (`engine/nades/plan.js`, `engine/nades/exec-sync.js`) |
| `EP-04` (Этап 2/8, R3) | `strict` R3, `live=12450`, `t=14011→14690` | `T3` на `(1784.6, 1136.2, -255.4)`, `P0 (T0 entry)` | `splitA_tetris`, `Full A Exec: Balcony, Ramp + Balcony` | Вражеский смок `CT4` на `T Ramp` (`det=13767`) | `T3` кидает `Stairs` `nai_6a9f361f5473d2c665aecf7f`, попадает в `z=-165.9` (`failed`); `T0` стоит `spd=0` в `smokeLine`/`contact:swing` на `1498,1314` до `14919` | **Подтверждённый дефект (физика/2D-3D + ожидание)**: у `nai_6a9f361f5473d2c665aecf7f` отклонение по yaw `+0.3°` сбрасывает смок с узкого выступа Stairs `-38` вниз в Sandwich `-165.9`; в 2D `view/draw-fx.js` не показывает разницу этажей; `T0` в `execute` стоит перед дымом до его конца, игнорируя свои флешки (`engine/nades/exec-sync.js`, `engine/bot/brain-t-phases.js`) |
| `EP-05` (Этап 3) | `strict` R2, `t=7742–7920` (1:29) & `normal` R2 | `P2 (T2)` `(1477..1372, 1601..1627, -40)` | `Palace` → `E Stairs` / выход A | Слышны выстрелы на `E Stairs` (`1084,1309`) | На `t=7742` `P2` кидает `ad-hoc` флешку из Palace `(1537,1596)` в `(1351,1456)`, взрыв `(1410,1472,-25)` в угол стены рядом со своими | **Подтверждённый дефект**: `throwNadeTry` (`engine/nades/throw.js`) проверяет `ownZone` по фактической `Fl.det` только для `he`/`molly`, но НЕ для `flash`; `assignNadeDo` пропускает `flashTeammateRisk` для `под выход`/`forC` |
| `EP-06` (Этап 3) | `strict` R3, `t=14850–14920` | `P2 (T2)` `(1401→1378, 1597..1605, -40)` | `execute`, `Palace Exit` | Слышны шаги на A (`1293,1388`) | `post = contact:swing@1271,1432` (lv 9), при этом на боте висит `nt = reassign flash` (`компенсация смока`) без броска | **Подтверждённый дефект**: арбитр задач держит `contact:swing` выше `lineup` (lv 4/8), задача гранаты висит неисполненной и не переходит на бросок с безопасной точки и не сдаётся в `EXU` для переназначения (`engine/nades/throw-checks.js`) |
| `EP-07` (Этап 4) | `strict` R2, `t=10000–11080` (`39.1..22.2s` до взрыва) | `T4 (lurker)` `(792,1108,-168)` → `CT Spawn` `(648,1187,-261)` | Постплент A `1v2`, 1 на 2 | `t=10594`: звук `defuse` + свой войс «не успеваем — сейв»; `t=10661`: крик «дефузят!» | `T4` идёт на **Shift (`walk=true, spd=48`)** до `10594`; затем стоит в `save@640,1168` (`spd=0`) до `10880` (`4.4 с`!), потом переходит на Shift `postplant:time:CT`, и только на `10978` в `antidefuse` | **Подтверждённый дефект**: `K.tt._defLate` (`engine/bot/brain-t-postplant.js`) считает по киту 5 с и блокирует `antiDef` без пересмотра на новом звуке и без `clearPost(b)`; `tDefuseGo` (`engine/match/bomb.js`) игнорирует войс `know.defuseT`; `moveWalkWhy`/`dangerWalk`/`pieSlowAllowed` (`engine/bot/move.js`, `engine/bot/fight.js`, `engine/bot/look-peek.js`) форсируют Shift для `lurker`/`postplant` |
| `EP-08` (Этап 5) | `strict` R2, `t=10288–10928` | `CT1` `(1107,1524)`, `CT3` `(1052,1579)` | CT-ретейк + дефьюз на A | `t=10288`: CT1 кричит «A Site чисто, T4 ушёл»; CT знают шаги в Hole/CT Spawn | `t=10415` CT1 кидает смок в Ramp `(1242,1401)` (`det=10505`); `CT3` до `10960` смотрит в этот смок Ramp `[1272,1380]`; `t=10928` войс CT «отбой колла на A: давно тихо, там вероятно пусто» | **Подтверждённый дефект**: 4 источника ретейк-смоков (`engine/team/save-retake.js`, `engine/nades/decide.js`, `engine/nades/plan.js`, `engine/nades/lineups.js`) игнорируют `kvLast`/`belief`; `retakeClear` ставит всем CT одинаковый `look=bp`, а `LOOK.claim=0.2` уводит 2-го CT смотреть в смок (`engine/bot/look.js`); `ctBrainRotate` (`engine/bot/brain-ct.js`) не проверяет `!K.planted0` перед снятием колла по тишине |
| `EP-09` (Этап 6) | `strict` R3, `t=14528–14548` | `P3 (T3)` `(1630,1100,-252)`, `P2 (T2)` `(1504,1561,-40)` | `setup`: `stageA:T Ramp` и `stageA:Palace` | Шаги CT вдалеке | `P3` смотрит `lpt=[1742,1093]` (`fac=-0.07` — назад в сторону T Spawn/стены); `P2` прижат к колонне Palace и смотрит `[1311,1617]` через неё | **Подтверждённый дефект**: `LOOK.claim=0.2 < LOOK.behindHold=0.5` (`engine/bot/look.js`) разворачивает 2-го бота на точке сбора в тыл без проверки открытости фланга (`engine/bot/look-peek.js`); `pickSpots`/`setPostDo`/`postSpotValid3D` (`engine/map/sites-spots.js`, `engine/bot/task.js`) не проверяют клиренс от колонн с реальным 3D-лучом |
| `EP-10` (Этап 7) | По всему матчу | Все боты T и CT | Различные | Звуки `he` и `bounce` | `P3` на `t=14528` держит `snd: {t:13532, k:'he', x:1301, y:1339}` | **Подтверждённый дефект**: `nadeBounceHear` и `detonate(he)` (`engine/match/damage.js`) передают координаты гранаты; `HEAR_PRIO` (`engine/know/knowledge.js`) ставит `he:4, bounce:2`; `knowHearing` пишет точку падения в `know.enemies`/`_belOwn`, и 11+ потребителей (включая `lookKnowCands`, `contactInfo`, `bombTick` дефьюз, `smkEvidence0`) реагируют на гранату как на игрока |
| `EP-11` (Этап 9) | Ситуации HE по дыму | Удерживающие дым боты | Взаимодействие с дымом | HE временно сжимает дым (`holeUntil > tick`) | `smokeWait` обрывается, `holeUntil` никем не читается в AI | **Подтверждённый дефект**: `smokeEdgeTick` (`engine/team/endgame.js`) требует `smokeRadiusNow(sm) > 30`, сбрасывая ожидание как раз при пробитии окна HE (`21 < 30`), а AI-модули вообще не используют `holeUntil` |
| `EP-12` (Этап 10–11) | UI Лаборатория / 2D / 3D / `#econ` / `LABREC` | `donk`, `OBS`, `#labBar`, `#cv3` | Переходы раундов, 3D POV/Overview, левое меню | Клиентское состояние DOM и `view3d`/`app`/`lab` | `#btnPause` и `#labP` расходятся; клик HUD не меняет `D3.fpLock`; `d3AutoCam` сбивает ручного игрока; `sim-perf-v1` перетирает `sim-3d-qual`; рваная геометрия; `k:"det"` с `a:null` | **Подтверждённые дефекты**: нет единого синхронизатора паузы (`engine/core/tick.js`, `view/app.js`, `view/lab.js`), выбора игрока (`view/observer.js`, `view/view3d.js`, `view/view3d-frame.js`), левого меню и Worker `WK_VIEW`; `cloth_thin` режется по `isRoof`, `VIS_FS` затирает Z при `alpha→0` без `discard`, `.v3-cut` просвечивает `#cv`; `view/hud/killfeed.js` плодит дубли `<tr>` и теряет резерв; `engine/debug/lab-rec.js` читает `n.owner` вместо `n.thrower` |
| `EP-13` (Дополнение) | `normal` `Mirage s=7 R3`, `Ancient s=105 R3`, `rushA` `s=290928 R2` | Вся команда T | `tBrainSiteSwitch`, `rushA`, `execPlanBuild` | Переколы / старт раунда | В `normal` переколы зацикливаются **112–196 раз за раунд** (`igl.js:304` сбрасывает `_clrReb`/`rebound`); комбо-флешки хлопают не в момент угла (`4.9%` в окне `[0..64]t`); на `rushA` `entry` сидит в лайнапе `639` тиков | **Критичный подтверждённый дефект**: `tSetSite` (`engine/team/igl.js`) обнуляет одноразовые флаги перекола внутри самого перекола; `execPlanBuild` (`engine/nades/plan.js`) не учитывает время хода `entry` до опасного угла (`evalTravel`) и реальный ETA смоков, не ставит `peekFor`, обрезает `notBefore` и забирает `ad-hoc` ресурсами комбо (`16–23%` краж) |

---

## 2. Сводная BEFORE-метрика 78 раундов (`5abe10d`, Mirage + Ancient)

| Показатель (BEFORE, `5abe10d`) | Mirage `normal` (30 r / 29 clean) | Ancient `normal` (30 r / 29 clean) | Mirage `strict_splitA` (11 r) | Mirage `strict_only` (7 r) |
|---|---|---|---|---|
| **EXU всего / `void` / `failed`** | 206 (`105`) / 130 (`30`) / **50** | 204 (`89`) / 136 (`22`) / **36** | 37 / 0 / **23** | 21 / 0 / **12** |
| **Системные `failed` EXU (без смертей)** | **50 / 50 (100.0%)** | **35 / 36 (97.2%)** | **22 / 23 (95.7%)** | **12 / 12 (100.0%)** |
| **Флешки в окне `[0..64]` т до открытия угла `entry`** | **0 / 22 (0.0%)** | **2 / 18 (11.1%)** | **1 / 14 (7.1%)** | **0 / 7 (0.0%)** |
| **Флешки в «мёртвом» окне `>128` т или `<0` (после угла)** | 21 / 22 (95.5%) | 15 / 18 (83.3%) | 12 / 14 (85.7%) | 7 / 7 (100.0%) |
| **Ложные `exuUsed` у смоков (при `smDef3D=0`)** | **10 / 17 (58.8%)** | **15 / 18 (83.3%)** | **3 / 7 (42.9%)** | **3 / 5 (60.0%)** |
| **`entry` в лайнапе на `execStart`** | **12 / 24 (50.0%)** | **11 / 23 (47.8%)** | 0 / 7 | **3 / 5 (60.0%)** |
| **`support` в лайнапе на `execStart`** | **9 / 19 (47.4%)** | **9 / 18 (50.0%)** | **8 / 11 (72.7%)** | **3 / 5 (60.0%)** |
| **Свободный разменщик в `272 px` при открытии угла** | **12 / 24 (50.0%)** | **13 / 22 (59.1%)** | **2 / 7 (28.6%)** | **1 / 4 (25.0%)** |
| **`ad-hoc` украли нужную комбо-гранату** | **17 / 107 (15.9%)** | **28 / 137 (20.4%)** | **12 / 52 (23.1%)** | **7 / 34 (20.6%)** |
| **Макс. переколов за 1 раунд (пинг-понг `igl.js`)** | **196** (`s=7 R3`) | **112** (`s=105 R3`) | 0 (заблок.) | 0 (заблок.) |

---

## 3. Итоговые AFTER-метрики 78 раундов (Волна 5, `MK_BUILD_SHA: 12fb7ce05cc865`)

Полная финальная перепроверка на тех же 78 раундах (`mirage_normal`: 30 r, `ancient_normal`: 30 r, `mirage_strict_splitA`: 11 r, `mirage_strict_only`: 7 r):

| Показатель (`BEFORE 5abe10d` → `AFTER Волна 5`) | Mirage `normal` (30 r) | Ancient `normal` (30 r) | Mirage `strict_splitA` (11 r) | Mirage `strict_only` (7 r) |
|---|---|---|---|---|
| **EXU всего / `void` / `failed`** | 206/130/50 → **102 / 11 / 54** | 204/136/36 → **71 / 12 / 30** | 37/0/23 → **33 / 0 / 19** | 21/0/12 → **28 / 0 / 14** |
| **Не-`death` `failed` EXU** | 50/50 (100.0%) → **40/54 (74.1%)** | 35/36 (97.2%) → **25/30 (83.3%)** | 22/23 (95.7%) → **17/19 (89.5%)** | 12/12 (100.0%) → **11/14 (78.6%)** |
| **Чисто боевые/объективные отмены в `failed`** | 0 → **29** (контакт 12, смерть 14, цель убита 2, дым 1) | 1 → **13** (контакт 6, смерть 5, цель убита 1, дым 1) | 1 → **5** (контакт 2, смерть 2, цель убита 1) | 0 → **5** (смерть 3, контакт 2) |
| **Системные отказы `точка позади` / `стена` / `другой этаж`** | 18 / 18 / 3 → **3 / 0 / 0** | 15 / 7 / 2 → **1 / 3 / 0** | 10 / 8 / 1 → **1 / 3 / 0** | 4 / 3 / 2 → **1 / 1 / 0** |
| **Флешки в «слишком раннем» окне `>128` т** | 10/22 → **6/18** | 7/18 → **7/16** | 3/14 → **1/6** | 4/7 → **0/4 (0.0%)** |
| **Ложные `exuUsed` у смоков (при `smDef3D=0`)** | 10/17 (58.8%) → **2/14 (14.3%)** | 15/18 (83.3%) → **3/10 (30.0%)** | 3/7 (42.9%) → **1/4 (25.0%)** | 3/5 (60.0%) → **0/2 (0.0%)** |
| **`entry` в лайнапе на `execStart`** | 12/24 (50.0%) → **0/27 (0.0%)** | 11/23 (47.8%) → **1/21 (4.8%)** | 0/7 → 2/8 | 3/5 (60.0%) → **0/5 (0.0%)** |
| **`ad-hoc` украли нужную комбо-гранату** | 17/107 (15.9%) → **12/103 (11.7%)** | 28/137 (20.4%) → **23/140 (16.4%)** | 12/52 (23.1%) → **3/28 (10.7%)** | 7/34 (20.6%) → **1/24 (4.2%)** |
| **Макс. переколов за 1 раунд (`igl.js`)** | **196** (`s=7 R3`) → **0** (общ. макс **2**) | **112** (`s=105 R3`) → **1** (общ. макс **2**) | 0 (заблок.) | 0 (заблок.) |

### Контрольный `Mirage seed=290928` (`BEFORE 5abe10d` → `AFTER Волна 5`)

- `normal` R1 (`splitA_tetris`): `recalls 1 → 0`, `exuDet 1 → 2` (команда не срывается на B без повода и доводит раскидку).
- `normal` R3 (`splitA_tetris`): `recalls 2 → 1`, `exuDet 1 → 2`.
- `normal` R5 (`splitA_tetris`): `exuDet 0 → 1`, `throwsCombo 0 → 1`.
- `strict_splitA` R1–R2: `exuDet 0/1 → 2/2`, `throwsCombo 0/1 → 1/2`.
- `strict_only` R3 (`splitA_tetris`): `exuDet 0 → 4`, `exuFail 3 → 1`, `throwsCombo 1 → 4`.

---

## 4. Статусы закрытия эпизодов `EP-01..EP-13` (Волны 1–5)

| ID | Подсистема / первопричина | Внесённые исправления и волны | Подтверждение / статус |
|---|---|---|---|
| `EP-01` | Контактные гранаты P5/P0 (`throw-checks.js`, `move.js`, `shoot.js`) | Волна 2: `nadeContactSafe`, снятие `throwUntil` после `nadeTask=null`, исключение `MOVE_STOP[6]` при `saw` | `Phase 7.5 PASS`, `Phase B.2 PASS`, **CLOSED** |
| `EP-02` | Срыв `reassign` флешек и `exec:false` (`plan.js`, `throw-checks.js`) | Волны 2, 5: `luOwnGrp="*"`, `luZ`/`T.exec.*`, `npPickup`/`boughtAt`, `exuReassign` | `Phase C.2–C.6 PASS`, `T5.2 PASS`, **CLOSED** |
| `EP-03` | UI дубли в `#econ` и `Insta` со спавна (`killfeed.js`, `plan.js`) | Волны 2, 4: «1 игрок = 1 блок» в `#econ`, резерв в той же ячейке, коррекция `preExecWalk`/`execPickInitialCombo` | `V654 Re-audit 4 PASS`, Playwright `:8081` (`tacRows: 5`, `overlap: false`), **CLOSED** |
| `EP-04` | Физика `Smoke Stairs` и ожидание дыма (`lineups.js`, `brain-t-phases.js`, `draw-fx.js`) | Волны 2, 5: точность `tz`, `err2D <= 35 px`, вывод этажа в 2D, `npCanUse` и `luGrp="*"` | `V654 Re-audit 2 PASS` (`err2D = 17.45`), **CLOSED** |
| `EP-05` | Поздние `ad-hoc` флешки у стены (`throw.js`, `throw-checks.js`) | Волна 2: 3D `flashTeammateRisk` и проверка `ownZone` | `T5.2 PASS`, `stoleCombo` снижен до `4.2–16.4%`, **CLOSED** |
| `EP-06` | Приоритет `contact:swing` vs `lineup` (`throw-checks.js`, `task.js`) | Волна 2: немедленная сдача в `EXU` при сбое, `t.until` в `setup`, `maxAfter` | `Phase B.2 PASS`, `Phase C.4 PASS`, **CLOSED** |
| `EP-07` | Постплент, сейв, Shift, антидефуз (`brain-t-postplant.js`, `bomb.js`, `save-retake.js`) | Волны 1, 5: `remDefuseEst`, `canContestDefuse`, сброс `saving` при новом звуке/инфе, `tSaveEvaluate` для 3v5 | `Phase E.3–E.4 PASS`, `T5.5 PASS`, `contextual_t5p1 PASS`, **CLOSED** |
| `EP-08` | CT-ретейк, ретейк-смок, снятие колла (`save-retake.js`, `brain-ct.js`, `look.js`) | Волны 1, 5: `retakeSmokeTarget`, `!K.planted0` в `ctBrainRotate`, сектора `retakeClear`, штраф взгляда в свой дым | `Phase E.2–E.4 PASS`, `Wave 3B PASS`, **CLOSED** |
| `EP-09` | Взгляд и 3D-позиция у стен/колонн (`look-peek.js`, `look-arbiter.js`, `task.js`, `sites-spots.js`, `position.js`) | Волна 3: `LOOK_WALL_CLOSE=72`, 3D `lookWallClose`/`openLook`/`flatWallAhead`, `behindHold=0.18`, `postSpotValid3D`, кольца `18–42 px` в `postViewPoint` | `Phase B.6 PASS`, `verify_wave3_walls` (`wall40Pct 1.26–5.14%`), **CLOSED** |
| `EP-10` | Утечка координат из звуков `he`/`bounce` (`knowledge.js`, `intel.js`, `fight.js`, потребители) | Волны 1, 5: `KNOW.soundL` без `he`/`bounce`, `HEAR_PRIO=1`, `hearIsNadeObj`, изоляция в `threatSounds`/`intelKnownKillerPos`/`knownLastShotTick` | `V654 Re-audit 1 PASS`, `isolation_p1 3/3`, `T1B.5 PASS`, `Wave 2 PASS`, **CLOSED** |
| `EP-11` | `smokeEdgeTick` при `holeUntil` (`smoke-react.js`, `endgame.js`) | Волна 2: корректная обработка `holeUntil` и 3D-дымов | `Phase A.4 PASS`, **CLOSED** |
| `EP-12` | UI пауза/`Space`/выбор/3D-крыши/`lab-rec`/`items` (`app.js`, `marks.js`, `snapshot.js`, `view3d*.js`, `lab-rec.js`, `items.js`) | Волна 4: `mkPauseLabel()`, `VIS_FS discard`, клон `chunkLod`, `hasRoof`, `.v3-cut`, `#econ` блок, `det.a`, `dropped_on_death` vs `lost_on_death` | `V654 Re-audit 3–4 PASS`, `:8081` live + Playwright PNG/видео (0 ошибок, чистый overview без крыш), **CLOSED** |
| `EP-13` | Пинг-понг переколов и рассинхрон таймлайнов (`igl.js`, `plan.js`, `exec-sync.js`) | Волны 2, 5: `tRecallGate`, блок far-флешек `entry`, `peekFor: entry !== owner`, `exuHoldEta`, `comboIntent.site` | `Phase 7.5 PASS`, 78-раундовый AFTER (`recalls: 196/112 -> <= 2`, `entryInLineup: 0–4.8%`), **CLOSED** |
