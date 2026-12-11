# PROGRESS — SIM-CS2 (`v654-team-intel-v6`)

Последнее обновление: 2026-12-11 (Начат **Повторный фундаментальный аудит V654**, Этапы 0–12 + дополнение по таймлайнам на базе коммита `5abe10d`).

## 0. Повторный аудит V654 (Этапы 0–12 + Дополнение по таймлайнам)

- **Текущая фаза:** **Все Волны (1–5) повторного фундаментального аудита V654 завершены и приняты** (`MK_BUILD_SHA: 12fb7ce05cc865dc947b671a85d72829234f7547980b4f037e63e6e0c28830a4`).
- **Итоги Волны 1 (Этапы 7, 4, 5):**
  - *Этап 7 (звук гранат vs шаги/выстрелы):* в `engine/know/knowledge.js` разделены `KNOW.soundL`, `HEAR_PRIO` (`he: 1, bounce: 1`) и `hearIsNadeObj(s)`, закрыта перезапись шагов/выстрелов звуком гранат в `hearReal`/`knowHearing`/`threatSounds`; отфильтрованы `nadeObj` во всех потребителях взгляда, боя, движения, роуминга, засады, звонков/интела и бомбы (`engine/bot/look-arbiter.js`, `engine/bot/look.js`, `engine/bot/look-threat.js`, `engine/bot/contact.js`, `engine/bot/move.js`, `engine/sense/fov.js`, `engine/match/bomb.js`, `engine/nades/smoke-react.js`, `engine/bot/fight.js`, `engine/bot/assist.js`, `engine/know/voice.js`, `engine/know/intel.js`).
  - *Этап 4 (постплент, сейв, антидефуз, Shift):* в `engine/bot/brain-t-postplant.js` добавлены `remDefuseEst` и `canContestDefuse` с пересмотром `K.tt._defLate` и `clearPost(b)`; в `engine/match/bomb.js` учтён командный вызов `b.know.defuseT` и сброс `teamTac.T.saving` при планте; в `engine/bot/move.js`, `engine/bot/fight.js` и `engine/bot/look-peek.js` убрано принудительное замедление `лёркер`/`pie`/`dangerWalk` при тикающем дефузе или дальнем последнем T (с соблюдением тумана войны через `bombKnownFor(...)`).
  - *Этап 5 (ретейк CT, направление смока, колл «пусто»):* в `engine/bot/brain-ct.js` защищён `!K.planted0` в `ctBrainRotate`; в `engine/team/lurker.js` `siteAssess` не ставит `empty`/`confirmed:true` при `unknown >= 2` или `smokedApproaches > 0`; в `engine/team/ct-early.js` `ctInfoCheck` передаёт `false` в `markClear`; в `engine/team/save-retake.js`, `engine/nades/decide.js`, `engine/nades/plan.js` и `engine/nades/lineups.js` внедрены `retakeSmokeTarget`/`retakeSmokeLineRelevant` и распределение направлений `retakeClear` с проверкой `CT.saving`; в `engine/bot/look.js` усилен штраф взгляда в свой слепой дым.
- **Итоги Волны 2 (Этапы 1, 2, 3, 8, 9 + дополнение по таймлайнам, вкл. доводку Wave 2.7):**
  - *Пинг-понг переколлов IGL (`engine/team/igl.js`, `engine/bot/brain-t.js`):* добавлены `tRecallGate` и `_recallCount` (`MaxRecalls`: `196 -> 2` Mirage, `112 -> 2` Ancient; на `seed=290928` в строгом и обычном режиме R1 `recalls: 0`).
  - *Безопасность гранат при контакте (`engine/nades/throw-checks.js`, `engine/bot/shoot.js`, `engine/bot/move.js`, `engine/nades/throw.js`, `engine/nades/self.js`, `engine/nades/decide.js`):* внедрён `nadeContactSafe` и очистка `throwUntil` при угрозе (эпизод P5/P0 закрыт); добавлен единый барьер `npCanUse` в `assignNadeDo`, `npMomentNow` в `molClear` и отмена чтения `"exec"` для добора молотова в `naiTacticalTickT`.
  - *Командная раскидка, флешки, C4 и `rush` (`engine/nades/plan.js`, `engine/nades/exec-sync.js`, `engine/nades/lineups.js`, `engine/bot/task.js`):* исключены цепные и дальние комбо-флешки для `entry` при `>= 2` не-lurker, защищены `peekFor: entryBot !== pickB` и `t.peekFor !== b.id` от self-deadlock, добавлены сохранение `plannedOwner` в `tt.comboIntent`, эшелонирование второй летящей комбо-флешки, учёт летящей флешки в `exuHoldEta`, исключение `knowCorpseOnly` для `comboId || exec` в `engine/nades/throw.js` и `engine/nades/throw-checks.js`, продление `t.until` в `setup`, допуск краткого контакта для `t.exec` и расширение `maxAfter`, фильтрация `exuImpactUsed` только по 3D-позициям обороны сайта и свежей `kvT <= 10s`.
  - *Физика лайнапов и дым (`Smoke Stairs`, `holeUntil`, 2D-слои):* в `engine/nades/lineups.js`, `engine/nades/throw-checks.js`, `engine/nades/throw.js`, `engine/nades/smoke-react.js`, `engine/bot/look.js`, `engine/team/endgame.js`, `view/draw-fx.js` уточнён расчёт высоты и траектории `Smoke Stairs` (`nai_6a9f361f5473d2c665aecf7f`: `err2D = 17.45 px`, `tz = -37.95`) и проверка дыма на этаже.
  - *Контрольная проверка Волны 2 (после пересборки `dist/core-mirage.js` и `dist/core-ancient.js`):* `node tools/sim.js l0` (`8/8 PASS` за `16.3 с`), `run_wave2_check` + срез `20` раундов Mirage/Ancient (`selfDeadlockT0 = 0`, `tooEarly_gt128 = 0`, `stoleCombo = 3 / 100 = 3%`, `smokesFPUsed = 2 / 12`, системный не-death `EXU failRate = 38.8%` с учётом контакта и сейва).
- **Реестр воспроизведения Этапа 0:** `rebuild/v654-audit/V654_REAUDIT_STAGE0_REGISTRY.md` (`EP-01..EP-13`, ключевые BEFORE-числа: системный `EXU failRate` `95.7–100%`, флешки в `[0..64]` т до угла `4.9%`, `ad-hoc stoleCombo` `15.9–23.1%`, ложные `exuUsed` смоков `58.8–83.3%`, пинг-понг переколов `196/112` в `engine/team/igl.js`).
- **Порядок волн:**
  - **Волна 1 (завершена):** Этап 7 (звук гранат) + Этап 4 (постплент, `save`/`antidefuse`, Shift) + Этап 5 (CT-ретейк, выбор смока, колл «пусто»);
  - **Волна 2 (завершена):** пинг-понг переколлов + Этапы 1, 2, 3, 8, 9 + дополнение (безопасность гранат, таймлайн флешки под открытие угла, `rush`, защита `comboIntent`, `Smoke Stairs`, `holeUntil`);
  - **Волна 3 (завершена):** Этап 6 + дополнение — в `engine/bot/look-peek.js` (`flatWallAhead`, `openDirNear`, `openLook`), `engine/bot/look-arbiter.js` (`LOOK_WALL_CLOSE = 72`, 3D `lookWallClose`, `lookFilter`), `engine/bot/look-threat.js` (`behindHold: 0.18`), `engine/bot/look.js` (фильтр слабых тыловых угроз), `engine/bot/task.js` (`postSpotValid3D` + локальные кольца `18–42 px` в `postViewPoint` + `navSameFloorZ`), `engine/map/sites-spots.js` (`pickSpots` топ-N проверка 3D-обзора) и `engine/bot/position.js` (`holdSpot` пост-валидация и резервный кандидат) исправлен взгляд в стены/края стен/колонны. Проверка: `node tools/sim.js l0` (`8/8 PASS`), пересобраны `dist/core-mirage.js` и `dist/core-ancient.js`, скан стен на Mirage (`seed=290928`, `seed=7`) и Ancient (`seed=7`, `seed=19`): `wall40Pct = 1.26–5.14%`, `avoidablePct = 3.48–6.73%`, `217–282 TPS` (ср. `252.8 TPS`), эпизод `EP-09` закрыт.
  - **Волна 4 (завершена):** Этапы 10, 11 — в `view/app.js`, `src/marks.js`, `src/snapshot.js`, `view/lab.js`, `view/observer.js`, `view/hud/scoreboard.js` и `view/view3d-frame.js` синхронизированы пауза (включая `Space` и `mkPauseLabel()`), выбор игрока и 3D POV/камеры; в `view/view3d.js`, `view/view3d-frame.js` и `view/page/style.html` добавлен `discard` в `VIS_FS` при `alpha < 0.04`, разделён `chunkLod` в `d3ReplayFrame`, принудительный `d0` при `!showRoofs && ch.hasRoof` и убрана прозрачность `.v3-cut` на `#cv`; в `view/hud/killfeed.js` и `view/page/style.html` карточка `#econ` перестроена на формат «1 игрок = 1 блок»; в `engine/debug/lab-rec.js` исправлен `det.a` (`n.owner || n.thrower.id`), а в `engine/match/items.js`, `engine/match/damage.js` и `engine/nades/exec-sync.js` исключён двойной учёт дропнутых на смерти гранат (`dropped_on_death` vs `lost_on_death`). Проверка: `node tools/sim.js l0` (`8/8 PASS` за `16.3 с`).
  - **Волна 5 (завершена):** Этап 12 — добавлены `npPickup`/`roundStartTick` для `boughtAt` (`engine/nades/plan.js`, `engine/match/items.js`, `engine/nades/throw-checks.js`, `rebuild/field_writers.json`), исправлены самодостаточность `hearIsNadeObj` (`engine/know/intel.js`, `engine/bot/fight.js`), 6-аргументный вызов `nadeLands` и `luZ`/`luOwnGrp` для `T.exec.*` (`engine/nades/throw-checks.js`, `engine/nades/decide.js`, `engine/nades/plan.js`), `tSaveEvaluate` для 3v5 (`engine/team/save-retake.js`), `safeTakeEmpty`/`confirmed` в `siteAssess` (`engine/team/lurker.js`), окно `25000` для `c4hidden` в `tools/rebuild/meta_know.js`, а также тесты `tools/tests/v654_reaudit_acceptance.test.js` и `--test-concurrency=4` в `tools/dev/verify_fast.py`. Пересобраны все 7 артефактов (`tools/dev/build_manifest.py --check --save-audit` → `status: ok`, `errors: []`), пройдены: `check`, `sim.js l0` (`8/8 PASS`), `diag_tests`, `v650_unit_tests` (`33/33 PASS`), `aim_tests`, `v653_tests` (`76/76 PASS`), `v654_tests` (`41/41 PASS`), `tools/rebuild/frame_contract.js --check`, `sim.js inv` (Mirage & Ancient), `tools/rebuild/meta_know.js`, `tools/rebuild/doc_links.js` (`152` документов, `0` битых ссылок), финальный 78-раундовый BEFORE/AFTER аудит (`rebuild/v654-audit/V654_REAUDIT_STAGE0_REGISTRY.md`) и живая приёмка с 2D/3D видео и PNG-инспекцией на `http://127.0.0.1:8081` (`errs: []`).

## 1. Состояние репозитория и окружения

- Рабочее дерево: `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`
- Рабочая ветка: `v654-team-intel-v6` (от базового commit `a467437` ветки `v653-intelligence-audit`, с базой `5abe10d`)
- Стабильная ветка `v652-x20` (`C:\Projects\sim-cs2-v647a`, порт 8080) и `main`: не изменены, слияние запрещено до отдельного разрешения пользователя
- Сервер приёмки и визуальной проверки: `http://127.0.0.1:8081` (`tools/marks/serve.py --port 8081 --marks-dir C:\Projects\sim-cs2-v647a\tools\marks\saved`)

## 3f. Итоги Фазы F и Финальной приёмки `v654` (единый пайплайн сборок, `Replay`, фиксы финала — завершена)

1. **Единство сборок, безопасность публичных HTML и тиковый `Replay` (`DEF-V6-18`, Разделы 15 и 20):**
   - `tools/dev/build_manifest.py`: генерирует `dist/build-manifest.json` и `rebuild/v654-audit/V654_BUILD_MANIFEST.json`, проверяет единый `MK_BUILD_SHA` (`2e068eca1cf78f0cbc22dbfff4b8505e0ccd2e74bb3714d9ef77adfc46d3fb46`) и `MK_DMATH_SHA` во всех 7 артефактах (`dist/core-*.js`, `dist/sim*.html`, `*-radar.html`).
   - `src/gamesrc.py`, `src/build.py`, `src/mkpub.py`, `tools/node/core_build.py`, `tools/node/local_server.js`: внедрены `--pack --no-eval --worker-boot` для встроенного `simCore` в публичных HTML (`mirage-radar.html` `13 038 060` байт, `ancient-radar.html` `19 283 275` байт, 1 копия `MAP`, `0` `window.__ev`, актуальная подпись `версия 654, 10.12`).
   - `view/app.js`, `view/replay.js`: добавлены `wkVerifyId(meta)` (`WK.meta`/`metaOk`/`metaDiff`), вызов `rpRecord()` внутри fixed-step цикла `while(accumulator >= TICK_MS)` и детерминированное воспроизведение `rpAdvance`/`rpStepTicks` независимо от FPS.
2. **Финальные исправления по результатам полного регрессионного прогона:**
   - `engine/bot/fight-state.js`, `engine/bot/brain-t.js`: добавлены `K.tt._carId`, `carrierForwardUnsafe` и `setPostRenewSafe`, блокирующие смещение носителя C4 вперёд 1-й волны к занятому сайту после фрага (вкл. сдвиг в `postViewPoint`/`setPostDo`, устранено `Phase 7.3 seed=11 carViol: 92 -> 0`).
   - `engine/core/modes.js`: исправлен `warmSpawn` (выбор точки внутри валидного `navAt` до 8 попыток + fallback, устранены `area: null` и `warmStart spawn Z dz=16..22` → `maxDz=10.5`, `ge12=0`).
   - `tools/rebuild/meta_know.js`: скорректированы выбор `c4move` (`> 80 px`), `WANT.c4hidden` и перебор матчей при `--probe`, исключающий ложные таймауты.
3. **Итоговая верификация после всех правок:**
   - `python tools/dev/verify_fast.py --no-cache`: **`8/8 PASS`** (`check 9.0s`, `l0 18.21s`, `diag_tests 0.16s`, `v650_unit_tests 148.06s`, `build_dist 20.98s`, `build_pub 22.6s`, `aim_tests 85.65s`, `v653_tests 585.01s`).
   - Все 8 наборов `v654_*`: **`36/36 PASS`** (`347.41 с`, вкл. `v654_phaseF_builds_replay.test.js` `5/5`).
   - Живая браузерная приёмка на `http://127.0.0.1:8081` (`tools/page/v654_live_accept.js` → `rebuild/perf-audit/v654_final/live_8081_report.json`): **`ok: true`**, `errs: []`, `decoded: 108`, `plays: 82/92`, `c4Flips: 0`, `econNaN: false`, `simVersion: "версия 654, 10.12"`.
   - `tools/measure/v654_balance_metrics.js`: `rebuild/v654-audit/V654_FINAL_BALANCE_METRICS.json` (`7` групп метрик, `nanErrors: 0`).
   - `tools/rebuild/meta_know.js` (`hp`, `blind`, `slot`, `c4move` на Mirage и Ancient): `8/8` чисто (`0` утечек).
   - `node tools/sim.js inv` (`4000` тиков Mirage и Ancient): **`EXIT 0`**.
   - Профиль памяти `--expose-gc` за 15 000 тиков: Mirage `heapUsed 151.58 МБ` (`54.01 с`, `277.7 тик/с`), Ancient `heapUsed 211.06 МБ` (`52.36 с`, `286.5 тик/с`) против `706–778 MB` в `a467437`.
   - Сводный отчёт: `rebuild/v654-audit/V654_FINAL_ACCEPTANCE_REPORT.md`.

## 3e. Итоги Фазы E (модель знаний 7 состояний, защита CT FSM, постплант, ретейк/сейв/клатч, добор комбо — завершена)

1. **Единая FoW-модель 7 состояний, «дым ≠ безопасность» и гипотезы угроз (`DEF-V6-16`):**
   - `engine/know/belief.js`: добавлены `zoneState(team, zid)` и `zoneStates(team)` (7 сочетающихся состояний: `unknown`, `controlled`, `cleared`, `suspected`, `isolated`, `enemy`, `lost`) и динамические FoW-гипотезы намерений `threatIntentHypotheses(team)` (`defendBomb`, `hunt`, `flank`, `hold`, `save`) с тиковыми кэшами `zoneState._c` и `threatIntentHypotheses._c` на базе `beliefWorldSig(team)` (официально размечены в `rebuild/state_classes.json`).
   - `engine/team/lurker.js`, `engine/nades/smoke.js`: убрано приравнивание дыма к безопасности в `siteConfirmed`, `siteAssess` (`smokedApproaches`, `siteCompromised`) и `sectorCoverageEval` (`residualRisk > 0` при задымлении).
   - `engine/know/voice.js`, `engine/bot/task.js`, `engine/bot/brain-ct.js`: оживлены `claimedPositions` и `openRequests`, исправлены циклы `kvLast("CT")` с проверкой `ob && ob.alive`, внедрена 3-уровневая CT FSM (`hold` → `prep_support` → `commit_rotate`) с активацией `pressure`/`wave1Hit`.
   - `engine/map/sites-spots.js`, `engine/team/igl.js`, `engine/bot/brain-t-postplant.js`: перестроен `choosePlant` для совместного выбора планта и `postPlan` с учётом `kvLast("T")`, огня, времени и антиповтора; 16-секундный таймер смены спота заменён на контекстный пересмотр через `decisionGateTry` и `threatIntentHypotheses`.
2. **Контекстный ретейк, сейв, экономика CT, `PROFILES` и дефуз (`DEF-V6-17`):**
   - `engine/team/save-retake.js`, `engine/bot/brain-ct.js`, `engine/bot/brain-ct-players.js`, `engine/match/items.js`, `engine/team/ct-early.js`: реализованы `ctRetakeDecisionEval` (через `DM.exp`), `teamNextRoundEcoSlack` (с полным закупом для мёртвых), `botGearValue`, `ctAwpShouldSave`, режим `econDamage` (охота за оружием), интеграция `beliefCount`/`reachPossible`/`zoneState` в `pickSaveSpot`/`pickSaveSpotT` и `PROFILES` в ретейке, сейве и клатче.
   - `engine/team/save-retake.js`, `engine/match/bomb.js`, `engine/bot/look-arbiter.js`: в `computeApproaches` разрешены `sameZoneDual`, в `retakeUtil` добавлены независимые огонь и HE без обязательной флешки, дефузер ждёт раскрытия своего смока при запасе времени, `fakeDefuseLookPt` наводит прицел через `ctBombPos()`.
3. **Устранение регрессий `D4.3` (Ancient) и `T1` (`seed=19 r=3`):**
   - `engine/nades/lineups.js`, `engine/nades/throw-checks.js`: ложный отсев точек позади в фазе `setup` (`dB < 450`) исправлен на `onSite(Sx, b.x, b.y) || (teamTac.T.phase !== "setup" && dB < 240)` (закрыто падение `D4.3` на тесном Ancient).
   - `engine/nades/throw-checks.js`, `engine/nades/plan.js`: допущен `opts.goal === "flash_peek"` при не сражающихся союзниках; в `execPlanBuild` внедрён инкрементальный `topUp` недостающих слотов комбо при `slotsAssigned === 1`; выходной смок из `naiTacticalTickT` регистрируется в `ep.slots`.
   - `tools/tests/v654_phaseD_fow_perf_gateway.test.js`: добавлен честный Major GC через `v8`+`vm` в `Phase D.2` (`heapMb = 111 MB < 280 MB`).
4. **Верификация Фазы E и пересборка всех 7 артефактов:**
   - `node tools/sim.js check`: `EXIT 0` (`не размечено 0`, `записей в обход 0`, `новых писателей 0`, `новых чтений истины 0`, `Р-7 = 0`, `битых ссылок 0`, `ошибок tsc 0`).
   - `tools/tests/v654_phaseE_ct_postplant_retake_save.test.js`: **`5/5 PASS`** (`81.8 с`, вкл. все 8 сценариев §18 на Mirage и Ancient).
   - Полные регрессии после финальной правки: `v652_d4_nades_tactics` **`3/3`**, `v654_build_parity` **`4/4`**, `v654_phaseA` **`4/4`**, `v654_phaseB` **`5/5`**, `v654_phaseC` **`6/6`**, `v654_phaseD` **`3/3`** (`111 MB`, `220/220` паритет), `v654_v653_regression_guard` **`4/4`** (итого `29/29 PASS` за `346.7 с`), а также `v653_tactical_execution_lifecycle` **`5/5 PASS`** (`T1–T4` `155.7 с`, `T5` `553.0 с`).
   - `node tools/sim.js l0`: **`8/8 PASS`** (`16.9 с`).
   - `tools/rebuild/meta_know.js`: `hp`, `blind`, `slot`, `c4move` (`match=7 --probe --want=c4hidden`, `diff=[]`) = **`0` утечек**.
   - `node tools/sim.js inv` (`4000` тиков Mirage & Ancient): **`EXIT 0`**.
5. **Следующий шаг:** Фаза F (`DEF-V6-18` — Разделы 15, 20: единый `build-manifest.json`, удаление дубля `MAP` и `__ev` из публичных HTML, runtime-сверка хешей Worker/Local, актуальная версия HUD, тиковый `Replay`) и Финальная приёмка `v654`.

## 3d. Итоги Фазы D (FoW-изоляция, производительность/память, `DecisionGateway` и пересмотр сейва — завершена)

1. **Закрытие оставшихся 4 FoW-утечек и разделение наблюдателя (`DEF-V6-14`):**
   - `engine/know/events.js` (`knowKill`): стирание `b.heardSound` и `b.lastIntel` после убийства врага выполняется только относительно `knownPosByTeam[b.team]`, а не истинных `vic.x, vic.y`.
   - `engine/know/intel.js` (`commSend`, `resetTeamIntel`, `teamInfoTick`, `intelDeath`): добавлена очередь `pend` в `teamIntel[team]`; при `!liveSaw && saw` (только убитый видел убийцу) в `died` не передаётся мгновенная позиция `kx/ky/kz`, а `spotted` отправляется с задержкой `24` тика (`0.375 с`) и фильтром живого врага на приёме; перед `habitAdd` в `intelDeath` добавлена проверка `kSawVic` (убийца реально видел жертву без дыма и спины).
   - `engine/team/ct-setup.js`, `engine/know/intel.js`, `engine/bot/look.js`, `engine/nades/decide.js`, `engine/bot/engagements.js`, `engine/bot/fight-state.js`: `ctHabit` и `aggrObs` разделены по стороне наблюдателя (`obsTeam`).
   - `engine/match/items.js` (`weaponPickupTick`): очистка `b._pickGo` переведена с 2D `hasLOS` на `tick >= (b.blindUntil||0) && inFov(...) && hasVision(...)` с 3D-высотой.
2. **Производительность, кэши, память и регистрация (`DEF-V6-15`):**
   - `engine/map/sites-spots.js` и 25 динамических вызовов `pickSpots` (`engine/bot/assist.js`, `engine/bot/fight-state.js`, `engine/bot/fight.js`, `engine/know/intel.js`, `engine/sense/sound.js`, `engine/team/ct-early.js`, `engine/team/endgame.js`, `engine/team/roles.js`): убран `+tick`, передан `noCache: true`, добавлено ограничение `spotCache.__n <= 2048`.
   - `engine/nav/path-search.js`, `engine/nav/paths.js`, `engine/nades/throw.js`, `engine/match/round.js`: добавлена инвалидация `WPM`/`ZDJ` по `NAV_GRAPH_VER`, снижен лимит `WPM.n < 8000`, добавлены `nadeGuessStore.reset()` и сброс `pathCacheReset()` в `resetRound()` / `matchBegin()`.
   - `engine/debug/problem-watch.js`: `PROB.all` и `PROB.routeResets` ограничены `<= 2500` со ссылкой `stallRow` для безопасного `probClose`.
   - `engine/bot/engagements.js`, `engine/team/endgame.js`, `engine/team/lurker.js`, `rebuild/state_classes.json`: добавлены пер-парный 3D-кэш `engSee._c` и событийно-чекпойнтные делители `endgameBrain._st`, `tProbes._st` (официально размечены в `rebuild/state_classes.json`).
3. **Завершение `DecisionGateway`, экстренные снятия и пересмотр пути сейва (`DEF-V6-13`):**
   - `engine/bot/task.js`: `epochBound` в `taskAlive` и `setPostDo` расширен на ОБЕ команды (T и CT), добавлен `emergencyOverride` для `POST_DWELL` при `b._sawEnemy` или свежем уроне (`< 16` тиков).
   - `engine/bot/engagements.js`: 160-тиковый замок `retreat` экстренно снимается при контакте в упор (`< 160`), `planting`/`defusing` или `< 8с` до взрыва (без FoW-чтения `.hp`).
   - `engine/bot/brain-ct.js`, `engine/team/save-retake.js`, `engine/bot/brain-ct-players.js`: вечный `_noResave` заменён на `decisionGateTry("CT", "ctSaveToggle", ...)`; добавлен `saveRouteBlockedByEnemy(b)` по `kvLast` для динамического пересмотра маршрута сейва в обеих командах через `decisionGateTry(..., { commitmentTicks: 64 })`.
   - `engine/nades/lineups.js`: `luBehind` синхронизирован с проверкой `throw-checks.js` («сайт взят, точка позади»), устраняя расхождение между планировщиком комбо и исполнителем.
4. **Верификация Фазы D и пересборка всех 7 артефактов:**
   - `node tools/sim.js check`: `EXIT 0` (`не размечено 0`, `записей в обход 0`, `битых ссылок 0`, `ошибок tsc 0`).
   - `node tools/sim.js l0`: **`8/8 PASS`** (`15.9 с`).
   - `tools/tests/v654_phaseD_fow_perf_gateway.test.js`: **`3/3 PASS`** (`Phase D.1–D.3`, вкл. `220/220` совпадений `engSee._c` vs `engSee._bypass`).
   - `tools/tests/v654_build_parity.test.js`: **`4/4 PASS`**; `tools/tests/v654_phaseC_team_exec.test.js`: **`6/6 PASS`**; `tools/tests/v654_v653_regression_guard.test.js`: **`4/4 PASS`**; `tools/tests/v653_tactical_execution_lifecycle.test.js`: **`5/5 PASS`** (`T1–T5`); остальные регрессии `v654_phaseA/B`, `diagnostics_regression`, `v653_phase0..6b` пройдены.
   - `tools/rebuild/meta_know.js`: `hp`, `blind`, `slot`, `c4move` (`match=7 --probe --want=c4hidden diff=[]`) = `0` утечек.
   - `node tools/sim.js inv` (`4000` тиков Mirage & Ancient): `EXIT 0`.
   - Профиль памяти `--expose-gc` за 15 000 тиков: **Mirage `149.9 MB`** (`+59.8 MB`, `3.34 ms/tick`), **Ancient `189.6 MB`** (`+80.8 MB`, `3.39 ms/tick`) против **`706–778 MB`** в baseline `a467437`.
5. **Следующий шаг:** Фаза E (`DEF-V6-16` — 7 состояний зон, дым ≠ безопасность, 3-уровневая CT FSM, совместный плант/постплант, гипотезы `hunt/flank/save`; `DEF-V6-17` — контекстный ретейк/сейв/клатч, экономика CT, `PROFILES`, 8 сценариев Раздела 18).

## 3c. Итоги Фазы C (`DecisionGateway`/эпохи, `comboIntent` → закупка, физико-временной подбор без квот, C4-защита, 3D-альтернативы, достоверный `EXU` — завершена)

1. **`DecisionGateway` и эпохи для T/CT (`DEF-V6-13`, `engine/team/igl.js`, `engine/team/ct-setup.js`, `engine/bot/brain-ct.js`):**
   - В `engine/team/igl.js` реализованы `teamBumpEpoch(team, why)` (поддержка T и CT, очистка `nadeQueue` старой эпохи, отмена просроченного `nadeTask`, снятие `epochBound`-постов и `lineupTask`, сброс `b._sl` через `slNew(b, null)`, установка `LOOK_REPLAN[team] = true`, вызов из `tSetSite`) и `decisionGateTry(team, key, opts)` (внутри `teamTac[team]._dg`: `commitmentTicks`, `hysteresis`, `switchingCost`, `gain`, `emergency`, `depsOk`, `epochBump`).
   - В `engine/team/ct-setup.js` добавлен `planEpoch: 1` в `teamTac.CT`; в `engine/bot/brain-ct.js` смена `K.ct.playRetake` пропущена через `decisionGateTry("CT", "ctPlayRetake", ...)` с `emergency: !!K.ct.call.bombSeen`.
2. **Сквозной план `тактика → comboIntent → закупка с резервом → исполнение` (`DEF-V6-09`, `engine/team/tactics.js`, `engine/nades/plan.js`):**
   - В `engine/team/tactics.js` реализован `execPickInitialCombo(tac, team, rt)` (оценка бюджета и стиля до закупки, адаптация к `eco`/`pistol`, формирование `comboIntent.needed`).
   - В `engine/nades/plan.js` согласован `teamNadePlan` с `comboIntent.needed` и резервом на `postplant`; сохраняется фактический `boughtAt` внутри `b._nplan` (`npBought`); активное комбо защищено через `+14` к `comboIntent.comboId` и `decisionGateTry("T", "execCombo", ...)` при смене.
3. **Снятие искусственных лимитов/бана C4 и защита выхода C4 (`DEF-V6-10`, `engine/nades/plan.js`, `engine/nades/throw-checks.js`, `engine/bot/assist.js`, `engine/know/intel.js`, `engine/bot/brain-t-phases.js`, `rebuild/truth_known.json`):**
   - В `engine/nades/plan.js` и `engine/nades/exec-sync.js` снят жёсткий бан тыловых бросков носителя C4 (`carrier === b` -> проверка `carrierBackThrowSafe`), удалены потолок `EXEC_QUEUE_N`, штраф `qA = 1.5` и мёртвый код в `plan.js`; в `engine/nades/throw-checks.js` `EXEC_QUEUE_N` увеличен до `4`, проброшены `plannedAt`/`boughtAt`, в `nadeQueueNext` сохранён запас до `(q.notBefore || 0) + 6 * TICK_HZ`.
   - Внедрён физико-временной оценщик `execEvalAssign` (учёт `botChains` + активных задач, последовательный `nbTick >= prevDoneTick + NADE_GAP`, защита роли `entry`).
   - В `engine/bot/assist.js`, `engine/know/intel.js` (с записью `assist:flankAssist:bomb.carrier` в `rebuild/truth_known.json`) и `engine/bot/brain-t-phases.js` запрещён выход носителя C4 впереди передовой группы через `repos:flank` и передовой `tradeR` в `setup`, а `wave2` привязана к фактическому продвижению первой волны (`dCarS > minW1D + 60`).
4. **3D-альтернативы, достоверный `EXU` и учёт гранат (`DEF-V6-11`, `DEF-V6-12`, `engine/nades/lineups.js`, `engine/nades/exec-sync.js`, `engine/match/damage.js`, `engine/match/round.js`):**
   - В `engine/nades/lineups.js` функция `naiSafeAltLineup` получила 7-й аргумент `usedIds`, проверку этажа `navSameFloorZ(alt.to.z, dZ, 72)` и тактической зоны `knowZoneAt`.
   - В `engine/nades/exec-sync.js` добавлены `grenade_instance_id`, честные `plannedAt`/`boughtAt`, `exuBackup`/`exuReassign` для всех типов комбо-гранат (`smoke`/`molly`/`inc`/`flash`/`he`) через `decisionGateTry` с `skipSelfWhy`, `cancelled_covered`, запрет `effect_active`/`effect_used` без `thrownAt`/`detAt`, честный `exuImpactUsed`/`exuMarkImpact` (вызовы в `engine/match/damage.js` для `flash`/`HE`/`fire`) и `exuOnDeath` (`lost_on_death`).
   - В `engine/match/round.js` исправлен слушатель `simEvOn("throwNade", ...)` по `ph === "out"`.
   - В `tools/tests/v653_tactical_execution_lifecycle.test.js` убрана утечка `labSet` между Частью А и Частью Б в тесте `T2`.
5. **Верификация Фазы C (после последней правки и пересборки всех 7 артефактов + `nadeguess.json`):**
   - `node tools/sim.js check`: `EXIT 0`; `node tools/sim.js l0`: **`8/8 PASS`** (`17.3 с`).
   - `tools/tests/v654_phaseC_team_exec.test.js`: **`5/5 PASS`** (`Phase C.1–C.5`).
   - `tools/tests/v654_phaseA_nades_3d.test.js`: **`4/4 PASS`**; `tools/tests/v654_phaseB_spatial_precision.test.js`: **`5/5 PASS`**; `tools/tests/v654_build_parity.test.js`: **`4/4 PASS`**; `tools/tests/v654_v653_regression_guard.test.js`: **`4/4 PASS`**.
   - `tools/tests/v653_phase4a_tasks_team_coord.test.js`: **`6/6 PASS`**; `tools/tests/v653_phase5_utility_economy.test.js`: **`5/5 PASS`**; `tools/tests/v653_phase7_e2e_acceptance.test.js`: **`4/4 PASS`** (`Phase 7.1 Mirage + Ancient` PASS без опережения C4, `7.2–7.4` PASS); `tools/tests/v653_tactical_execution_lifecycle.test.js`: **`5/5 PASS`** (`T1–T5`); `tools/tests/v652_d6_visual_hud_perf.test.js`: **`5/5 PASS`**.
6. **Промежуточная визуальная приёмка A–C и точечный патч C+ (завершены):** оформлен отчёт `rebuild/v654-audit/MID_ACCEPTANCE_AC_REPORT.md` (разделы 1–8). Подтверждены: live `:8081` (`mirage-radar.html` `plays=52`, `c4Flips=0`, `errs=[]`; `ancient-radar.html` `plays=108`, `newC4Seen=0`, `errs=[]`, `decoded=108`, `econNaN=false`), визуальный просмотр 12 PNG-кадров 2D/3D Mirage/Ancient, замкнутый баланс гранат (`22==22`, `21==21`, `20==20`). В рамках C+ исправлены `boughtAt` из `_nplan` и 3D `z`/`notBefore` в `runupStart`/`runupTick` (`engine/nades/throw-checks.js`), `carrierBackThrowSafe` `520 px` (`engine/nades/plan.js`) и снятие `plantspot` при `ready(carrier) === false` (`engine/bot/brain-t-phases.js`); подтверждены `v654_build_parity` (`4/4 PASS`), `v654_phaseC_team_exec` (`6/6 PASS`), `v654_phaseA` (`4/4`), `v654_phaseB` (`5/5`), `v654_v653_regression_guard` (`4/4`), `v653_phase5` (`5/5`), `v653_phase7` (`4/4`, вкл. `Phase 7.1` Mirage & Ancient), `v653_tactical_execution_lifecycle` (`5/5`).
7. **Следующий шаг:** Фаза D (`DEF-V6-14` оставшиеся 4 FoW-утечки в `events.js`/`intel.js`/`items.js`, `DEF-V6-15` частоты тиков/кэши/память, остаток `DEF-V6-13` таймеры и шлюз пересмотра).

## 3b. Итоги Фазы B (пространственная точность лайнапов, прерывание под угрозой, 3D-пригодность постов/путей и FoW `assist.js` — завершена)

1. **Точность позиции `Lineup` и прерывание под угрозой (`DEF-V6-06`, `DEF-V6-07`):**
   - `engine/nades/throw-checks.js`, `engine/nades/plan.js`, `engine/nades/lineups.js`: передаются `luId`, `posTolPx`, `aimYaw`, `aimPitch`, `aimDuck`; порог подхода уменьшен до индивидуального `posTolPx` (`1.6..12 px`) с проверкой этажа `zOk`, запрещён преждевременный `here=true` / `LU_NEAR` для `combo` и `nades_ai`, добавлено удержание `aimDuck` (`placeStance`), поворот на `-aimYaw * Math.PI / 180` и ожидание доворота до `0.14 rad` (`<= 24` тика), а также немедленное прерывание подготовки/броска при `b._sawEnemy` и свежем уроне (`< 32` тиков, сброс `lineupTask`-поста и `throwUntil`; то же в `engine/nades/throw.js`).
   - `engine/bot/task.js`, `engine/bot/move.js`: в `setPostDo` стеновые точки `lineupTask` в `16 px` от навмеша с подтверждением `m3FloorAt(m3(), ...)` сохраняют точные `(x, y)` без сдвига `navClampInto`; в `moveSpeedTick` включена плавная доводка `fineApproach` (`<= 24 px`), в `botPathMotion` — 3D-опора до `16 px` у края и удержание `crouching` при `aimDuck`; в `updatePost` разделены `isLuPost` (`luTol`, потеря `luTol + 4`) и `isFuncPost` (`d <= 22 && postSpotValid3D`).
2. **3D-пригодность постов, взгляда, маршрутов и `assist.js` FoW (`DEF-V6-08`, часть `DEF-V6-14`):**
   - `engine/bot/task.js`, `engine/team/ct-setup.js`: внедрена `postSpotValid3D(pt, look, botZ)` (3D-лучи `visLine` из глаз), фильтрация слепых `ctspots` в `ctSetupRole` и смещение невалидных в `setPostDo` без мутации `.z` (паритет `levels.navSetZ`), а также 3D `routeAim` с проверкой `kvLast`.
   - `engine/bot/look-peek.js`: `openLook` переведён на `visLine` и учитывает `z`/`crouching` в `_olK`.
   - `engine/nav/paths.js`, `engine/nav/path-search.js`: добавлен 3D-фильтр этажей `navSameFloorZ(..., 128)` в `knownSegCost` и `zoneDijkstraTS`, обход `r7Path` при разноэтажных `knownPathSpots` (при сохранении `R7` parity `T6A.4` PASS).
   - `engine/bot/assist.js`: закрыты 2 FoW-утечки (`assistPeek` читает `kvLast`, `ambushTick` использует `ambAt`).
3. **Верификация Фазы B (после последней правки и полной пересборки):**
   - Пересчитаны `data/maps/{mirage,ancient}/nadeguess.json` и пересобраны `dist/core-*.js`, `dist/sim*.html`, `mirage-radar.html`, `ancient-radar.html`.
   - `node tools/sim.js check`: `EXIT 0`; `node tools/rebuild/doc_links.js`: `0` битых ссылок; `node tools/sim.js l0`: **`8/8 PASS`** (`16.5 с`).
   - `tools/tests/v654_phaseB_spatial_precision.test.js`: **`5/5 PASS`** (`Phase B.1–B.5`); `tools/tests/v654_phaseA_nades_3d.test.js`: **`4/4 PASS`**; `tools/tests/v654_build_parity.test.js`: **`4/4 PASS`**; `tools/tests/v654_v653_regression_guard.test.js`: **`4/4 PASS`**.
   - Регрессионные наборы (с `NODE_PATH` и `--test-concurrency=4`): `tools/tests/v653_phase2a_physics_nav_3d.test.js` (`6/6`), `tools/tests/v653_phase3_gaze_system.test.js` (`6/6`), `tools/tests/v653_phase5_utility_economy.test.js` (`5/5`), `tools/tests/v653_phase6a_contracts_risks.test.js` (`6/6`, вкл. `T6A.4`), `v650_unit_tests` (`14/14` файлов, `34/34` с `D1..D6` = `40/40 PASS` вместе с `phase3`); `tools/tests/v653_phase7_e2e_acceptance.test.js`: `Phase 7.2`, `7.3`, `7.4` PASS, `Phase 7.1` Mirage PASS, в `Phase 7.1` Ancient зафиксирован `1` случай опережения носителя C4 (`T3`, `post: "tradeR"`, тик `19319` `setup` в `seed=19 r=3`) — проявление `DEF-V6-10`, закрывается в Фазе C.
4. **Следующий шаг:** Фаза C (`DEF-V6-09..13` — `DecisionGateway` и эпохи для T/CT, сквозной план до закупки, снятие искусственных лимитов гранат и защита C4 вкл. `repos:flank`/`tradeR`/`wave2`, 3D-альтернативы, достоверный EXU/баланс гранат и `round.js:322`), затем Промежуточная визуальная приёмка A–C.

## 3a. Итоги Фазы A (`nades.ai` целостность ID, кинематика, карантин и 3D-физика гранат — завершена)

1. **Оффлайн-конвейер, ID и карантин (`DEF-V6-01`, `DEF-V6-02`, `DEF-V6-04`):**
   - `tools/nades_ai/physics_bench.js`: добавлен расчёт экспериментальной чувствительности `pos_tol_u`, экспорт `jump_mech`, `spawn_used`, `pos_used`, `holds_used`; прогон `1083` лайнапов: `989 eff`, `20 partial`, `6 blocked_los`, `68 miss` (`Mirage p50=5.4u`, `Ancient p50=9.8u`). Подтверждено на 7 проблемных лайнапах, что промах воспроизводится и из эталонного `release_world_xyz` (без подгонки физики → честный карантин).
   - `tools/nades_ai/export_for_mapset.py`: устранена обрезка `[:12]` (полный 24-hex ObjectId → `0` коллизий), добавлены `from.z/32` и `to.z/32` в `dkey`, сохранены `aim.{jump,mechJump,duck,spawn}`, `posTolPx`, `runup.{vz,mechJump,duck,spawn,relW,holds}`, `setup_z`, сформирован `data/maps/lineup_quarantine.json` (`1083`: `989 verified`, `20 uncertain`, `74 quarantined`), выполнена 3D-эквивалентная замена слотов комбо и отсев неполноценных (`Mirage 503 active / 27 quarantined / 153 combos`, `Ancient 498 active / 47 quarantined / 107 combos`, `0` ложных `conflict3d`).
2. **Рантайм гранат и 3D-физика (`DEF-V6-03`, `DEF-V6-05`):**
   - `engine/nades/lineups.js`: приоритет `byNaiId`, исключение `L.q` на входе индекса `naiIndex()`, в `naiLineupById()` и `luPhysicsValid()`, передача `L.to.z` и `L.naiId`.
   - `engine/nades/plan.js`: `naiLineupById(sl.naiId || sl.lid)`, фильтр `lu.q`, `execSlotFlightTicks` читает `lu.tf`, передача `z` в `smokeCovered`.
   - `engine/nades/flight.js`, `engine/nades/throw.js`: сохранение `spawn`/`duck` и `exact` 1-выстрельного `guess` в `nadeAim`; перенос `NAI_AIM._byId` внутрь `NAI_AIM` без новой глобальной переменной; сквозное `tz` в `nadeGuess`/`nadeSolve`/`throwNadeTry`/`nadesInAir`; 3D-проверки `smokeOut`, `ownFire`, `ownZone` через `navSameFloorZ` (Р-3б); коррекция `vz` для динамических `w_jump_throw` через `holds`.
   - `engine/nades/smoke.js`, `engine/nades/throw-checks.js`, `engine/match/damage.js`: 3D-фильтры по Z для `smokeHoleParts`, `sectorCoverageEval`, `mollyAreaEval`, исправление двойного `+ VIS_EYE.stand` в `flashTeammateRisk`, 3D-разгон дыма от HE, сохранение `from.z` и `navAt(..., t.from.z)` в `runupStart`.
   - Пересчитаны `data/maps/mirage/nadeguess.json` (`424` precomputed) и `data/maps/ancient/nadeguess.json` (`212` precomputed), пересобраны `dist/sim-*.html`, `dist/core-*.js`, `mirage-radar.html`, `ancient-radar.html`.
3. **Верификация Фазы A:**
   - `node tools/sim.js check`: `EXIT 0` (`0` нарушений `owners.json`, `0` новых Р-1..Р-17, `0` FoW, `0` ошибок TS).
   - `tools/tests/v654_phaseA_nades_3d.test.js`: **`4/4 PASS`** (0 коллизий, 100% резолв `153`/`107` комбо, 0 карантинных в рандоме, `lu.tf`, Level 1B в `dist/core` Mirage `503/503` = `100.0%` и Ancient `497/498` = `99.8%`, 3D дым/молотов/HE).
   - `tools/tests/v654_build_parity.test.js`: **`4/4 PASS`**; `tools/tests/v654_v653_regression_guard.test.js`: **`4/4 PASS`**.
   - Обновлены тесты `tools/tests/v652_d4_nades_tactics.test.js` (`3/3 PASS`, схема `nades-ai-runtime-v2` и новый размер с `holds`/`quarantined`), `tools/tests/v653_phase6b_arch_coverage.test.js` (`T6B.5`: `--at=c4hidden`/`--at=c4seen` и `--want=c4hidden`) и mock `_windows_memory` в `tools/measure/runner-validation/test_runner.py` (`node tools/sim.js l0`: `8/8 PASS` за `16.6 с`).
   - Все `14/14` файлов `v650_unit_tests` (`33/33 PASS`), `diag_tests`, `aim_tests`, и все `16/16` файлов `v653_tests` (`75/75 PASS` при `--test-concurrency=4`) подтверждены зелёными.
4. **Следующий шаг:** Фаза B (`DEF-V6-06..08`, FoW `assist.js`: точность позиции `Lineup`, прерывание под угрозой `b._sawEnemy`, 3D-пригодность постов `postSpotValid3D`, 3D `openLook`, `routeAim` и 3D `knownSegCost`).

## 3. Итоги Фазы A0 (подготовка, baseline `a467437`, реестры и защитные тесты — завершена)

1. **Ветка и baseline:** создана ветка `v654-team-intel-v6` от `a467437`; зафиксирован паспорт baseline `rebuild/v654-audit/V654_BASELINE_A467437.json` (SHA-256 всех 7 артефактов, `MK_BUILD_SHA`, `MK_DMATH_SHA`, `__MAP_SHA`, `wasm`, `nades_ai_index`, ссылки на `rebuild/perf-audit/v653_exec_check/*` и `v653_phase7/*`).
2. **Аудит и реестры:** сохранены `rebuild/v654-audit/V654_FUNDAMENTAL_AUDIT.md`, `rebuild/v654-audit/V654_COVERAGE_MATRIX.md` (все 22 раздела концепции v6), `rebuild/v654-audit/V654_DEFECT_REGISTRY.md` (`DEF-V6-01..18`) и полный попозиционный реестр `rebuild/v654-audit/V654_LINEUPS_COMBOS_REGISTRY.json` (`1083` лайнапа и `260` комбо, вкл. экспериментальную чувствительность `posTol`).
3. **Защитные тесты и контроль эквивалентности сборок:**
   - `tools/tests/v654_build_parity.test.js`: **`4/4 PASS`** (`core-*.js == sim-*.html == *-radar.html` по SHA и потиковому состоянию на Mirage и Ancient).
   - `tools/tests/v654_v653_regression_guard.test.js`: **`4/4 PASS`** (контракты `tools/sim.js check`, `SND_DATA`, `SiteCoverageGuard` + `coverPick` + `voice.js`, защита C4 в спокойном `setup`; выявлен и занесён в `DEF-V6-10` случай `Ancient seed=7 r=1` с `T3 repos:flank`).
   - `node tools/rebuild/doc_links.js`: `0` битых ссылок / путей.
4. **Следующий шаг:** Фаза A — исправление `export_for_mapset.py` (полные ID, `jump`/`rel`, `posTolPx`, `z` в `dkey`), перепрогон `1083` лайнапов `physics_bench.js`, единый карантин (новый файл данных), `lu.tf` в `execSlotFlightTicks`, сквозное `tz` и 3D-физика гранат (`throw.js`, `smoke.js`, `damage.js`, `throw-checks.js`).

## 2k. Итоги Фазы 7 и повторной визуальной приёмки (завершена)

1. **Устранённые системные дефекты финального цикла (7 правок):**
   - `engine/bot/brain-t.js` (`tFastGo`, `tBrainExecGo`): синхронный вызов `exuScan` после `execPlanBuild` до `exuGate` (`BR('exuScan') === 'T'`, 0 нарушений `truth_reads`).
   - `engine/nades/throw-checks.js`, `engine/nades/exec-sync.js`: добавлен `activeOnly = true` в `smokeCovered` для `exuTick`, исключающий ложное `ready` от летящего в воздухе смока.
   - `engine/nades/plan.js`, `engine/nades/lineups.js`, `engine/nades/decide.js`: защита ботов с непустой `nadeQueue` от перехвата одиночными лайнапами и мгновенная выдача следующей гранаты в `nadeTaskEnd`.
   - `engine/nades/throw-checks.js` (`nadeQueueNext`): выравнивание флага `exec` с `assignNadeDo`.
   - `engine/nav/path-search.js` (`navPlayerWall`): перевод 3D-проверки со слоёв `[20, 38]` на `[35, 38]` (`19..54u`), устранивший ложную блокировку 560 перешагиваемых ступенек ≤ `STEP_UP_Z=19` (вкл. `T Ramp -> Tunnel` на Ancient) при сохранении `auto-crouch` в `Hole`/`Vent`.
   - `engine/bot/brain-t-phases.js`, `engine/team/igl.js`: удержание носителя C4 в тыловой точке `K.g.tStage` (и без `see:[lk]`) в `setup`, когда передовая `stage` ближе `380 px` и `entry`/прикрытие ещё далеко.
   - `engine/nades/exec-sync.js` (`exuLanded`): добавлен `var nType = n.type || it.type;` для веток `dz > tolZ` и `smoke`/`fire` при вызове без явного `n.type`; исправлены тестовые сценарии `T5.2` и `T5.5` в `tools/tests/v653_phase5_utility_economy.test.js`.
   - Тесты и сценарии: усилены `T1`/`T2`/`T4` (`tools/tests/v653_tactical_execution_lifecycle.test.js`), добавлен `sameRouteBehind` в `Phase 7.1` (`tools/tests/v653_phase7_e2e_acceptance.test.js`), актуализированы тики `c4move`/`c4show` в `T6B.5` (`tools/tests/v653_phase6b_arch_coverage.test.js`), исправлено раннее завершение замера `back` в `smoke_hit_returns_fire` (`tools/measure/audit/scenarios5.js`).
2. **Верификация финальной сборки:**
   - `node tools/sim.js check`: `0` нарушений контрактов; `node tools/rebuild/doc_links.js`: `документов 140, битых ссылок / путей 0`.
   - `python -u tools/dev/verify_fast.py --no-cache`: **`8 / 8 PASS`** (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `build_pub`, `aim_tests`, `v653_tests` 16/16 файлов).
   - `v653_phase5_utility_economy.test.js`: `6/6 PASS`; `v653_tactical_execution_lifecycle.test.js`: `5/5 PASS`; `v653_phase7_e2e_acceptance.test.js`: `4/4 PASS` (`rebuild/perf-audit/v653_phase7/e2e_match_metrics.json`); `v653_phase6b_arch_coverage.test.js`: `7/7 PASS` (вкл. `12/12` `meta_know --strict-applicable`).
   - `node tools/measure/inv_run.js --strict --ticks=6000` (Mirage и Ancient): **EXIT 0** на обеих картах.
   - L2 `preserve`: `29/29 PASS`, `meta_know`: `12/12 PASS` (`rebuild/perf-audit/v653_phase7/l2_summary.txt`).
   - Пересняты 6 контрольных видео (2D/3D) и 24 PNG-кадра (`rebuild/perf-audit/v653_visual_reaccept/`), обновлён `rebuild/perf-audit/v653_phase7/mirage_a_split_PHASE7_AFTER.mp4`.
   - Живая проверка `http://127.0.0.1:8081` (`rebuild/perf-audit/v653_phase7/live_8081_verify.json`): `HTTP 200`, `decoded=108`, `bufSources=55/61`, `osc=0`, `wb=752/362`, `overlaps=[]`, `C4 40/40`, `0` ошибок.
   - Профиль производительности (`rebuild/perf-audit/v653_phase7/perf_compare_v652_vs_v653.json`): Mirage `4.982 ms/tick`, Ancient `3.3144 ms/tick`.
   - Повторный независимый аудит `research`-субагентом: **`CLEAN`**. Полный отчёт: `docs/reports/V653_VISUAL_REACCEPTANCE_REPORT.md`.

## 2j. Итоги Фазы 6B (завершена)

1. **Что исправлено и подтверждено:**
   - **Изоляция браузерного хранения (`AD-01`):** в `engine/map/zones.js` реализованы `engineStoreGet`/`engineStoreSet` с поддержкой флага `__SIM_NO_STORE`; все `16` обращений к `localStorage` в 6 файлах `engine/` (`engine/map/zones.js`, `engine/map/zone-danger.js`, `engine/know/intel.js`, `engine/nades/lineups.js`, `engine/team/tactics.js`, `engine/bot/highlights.js`) переведены на единый адаптер; удалён недостижимый второй `return` в `antiEco` (`engine/nades/self.js`).
   - **Инварианты `exclusive`-сеттеров (`AD-04` / `LEG-05`):** добавлена реальная проверка значений (`isFinite`, диапазоны CS2 `[0..MAX_MONEY]` и `[0..100]`, приведение булевых флагов, проверка `bot.post` в `taskSetAtPost`, `weapon.key` в `equipmentSetWeapon`, валидных `(x, y)` в `lookSetLookTarget`) в `25` критических `exclusive`-сеттеров по `10` файлам (`engine/match/damage.js`, `engine/team/economy.js`, `engine/bot/move.js`, `engine/nav/levels.js`, `engine/bot/shoot.js`, `engine/match/items.js`, `engine/bot/assist.js`, `engine/bot/task.js`, `engine/nades/throw-checks.js`, `engine/bot/turn.ts`).
   - **Закрытие `known`-сцен (`LEG-06`):** в `updateNadeTask1` (`engine/nades/throw-checks.js`) добавлено снятие отложенного `nadeTask` при активной директиве `save`; в Chromium через `tools/rebuild/scene_run.js` подтверждены `ok: true` для `belief_said_in_voice`, `flash_mate_heard_late` и `save_over_lineup` — все 3 переведены в `rebuild/scene_registry.json` из `known` в `preserve` (число `known` снижено с `14` до `11`).
   - **Активные метаморфные проверки FoW (`LEG-07`):** в `tools/rebuild/meta_know.js` добавлены 3D-условия `hasVision` в `c4move`/`c4show`, 3 новых FoW-семейства (`hidpos`, `teampose`, `histtac`) и режимы поиска точки снимка `c4hidden`/`c4seen`/`seek`; найдены быстрые ранние точки применимости на обеих картах (`c4move`: Mirage `m=2, t=6744`, Ancient `m=4, t=4000`; `c4show`: Mirage `m=1, t=4552`, Ancient `m=1, t=4528`); добавлены `10` активных пар в `rebuild/meta_suite.json`.
   - **Прямое покрытие непокрытых модулей (`LEG-08`, `RISK-12`):** в `tools/tests/v653_phase6b_arch_coverage.test.js` (`T6B.3`, `T6B.4`) покрыты прямым исполнением в Node все `8` ранее нулевых модулей и `10` static-only модулей `engine/`, а также тест включён в `tools/dev/verify_fast.py`.
2. **Какие старые механизмы удалены или изолированы:**
   - Изолированы все прямые вызовы `localStorage` в `engine/` за адаптером `engineStoreGet`/`engineStoreSet` (`__SIM_NO_STORE = true` полностью отключает веб-хранилище в headless/Node-режиме).
   - Удалён мёртвый недостижимый `return` в `antiEco` (`engine/nades/self.js`).
   - Заменены `25` пустых однострочных пасс-тру присваиваний в ключевых `exclusive`-сеттерах на проверяющие контракты.
3. **Какие новые архитектурные гарантии введены:**
   - Автоматический L0-гейт в `tools/rebuild/gen_maps.js`: любая попытка прямого обращения к `localStorage` в `engine/` вне `engineStoreGet`/`engineStoreSet` срывает сборку (`EXIT 1`).
   - На уровне точек записи `owners.json` гарантирована защита от `NaN`/`Infinity`, отрицательных таймеров/патронов, выхода денег/брони за пределы правил CS2 и выставления `atPost = true` при `post === null`.
   - Активный метаморфный контроль FoW теперь охватывает перенос C4 (`c4move`/`c4show`), скрытое смещение врага (`hidpos`), скрытую позу (`teampose`) и скрытую тактику противника (`histtac`) на обеих картах.
4. **Чем доказано соблюдение этих гарантий:**
   - `rebuild/perf-audit/v653_phase6b/before_test_fail.txt` (`6` fail / `1` pass BEFORE) → `rebuild/perf-audit/v653_phase6b/after_test_pass.txt` (`7` pass / `0` fail AFTER в `tools/tests/v653_phase6b_arch_coverage.test.js`, `88.09 s`).
   - Мутационная проверка `rebuild/perf-audit/v653_phase6b/mutation_check.json` (в изолированной временной копии): `5/5` мутаций (`M6B.1..M6B.5`) перехвачены тестами и `meta_know.js` (`all_killed: true`).
   - `node tools/sim.js check` (`EXIT 0`), `node tools/rebuild/typecheck.js` (`EXIT 0`), `node tools/rebuild/doc_links.js` (`0` битых ссылок).
   - `python -u tools/dev/verify_fast.py --no-cache`: `8/8 PASS` (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `build_pub`, `aim_tests`, `v653_tests` включая Фазу 6B).
   - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` и `dist/sim-ancient.html --strict --ticks=4000`: оба `EXIT 0`.
5. **Какие регрессии обнаружены и устранены:**
   - При первичной настройке мутации `M6B.4` установлено, что перестановка `ctBombPos()` до тика `6744` сдвигает весь ранний ход матча и меняет применимость точки `6744`; честный прогон мутанта через `--at=c4hidden` стабильно перехватил реальную утечку на `match=1, at=5040` (`УТЕЧКА`, `EXIT 1`).
6. **Какие требования остаются открытыми:**
   - `AD-01` в части полного разрыва монолита `SCC-71` в класс `SimWorld` сознательно не выполняется в Варианте B (относится к Варианту C); `DEF-E08` в части пересборки `.wasm` ожидает установки `cargo`.
   - **Фаза 7:** полноценное выполнение всех 4 исходных ТЗ на обеих картах (`pistol`/`eco`/`force`/`full`, переколы, контргранаты CT, размены, постпланты, 3D-прострелы, все флаги Killfeed, слух и взгляд), запись и проверка контрольного видео Mirage A Split, живая проверка на `http://127.0.0.1:8081`, независимый повторный аудит субагентами и финальная приёмка всех 20 отметок (`MARK-01..20`).

## 2. Итоги Фазы 0 (завершена)

- **Что исправлено и подтверждено:**
  - Worker-транспорт (`src/snapshot.js`): `SHOW_Q` клонируется (`v.slice()`) и упаковывается в `mkPack(o, bm)` до очистки; `hot` расширен до `{bots, tick, simTime, SHOW_Q, tracers, soundPings, nadesInAir, smokes, fires, nadeFx, bomb}` (убрана опечатка `nades`); в `frameApply` добавлен защитный ресинк `bomb.carrier` по `.id`.
  - Звук и HUD (`view/app.js`, `engine/team/tactics.js`): в `sndBody` проверка `base` перенесена до `sndGain` (не тратится квота `SND_CAP.other` на неизвестные ключи); в `DEFAULT_TAC_TEMPO` восстановлены `mid` и `late` для всех 5 типов раунда.
  - Телеметрия прострелов (`engine/nades/smoke-react.js`): `blindBullet` и `wallbangBullet` обёрнуты в `simEvIn`/`simEvOut`.
  - Полный сброс раунда (`DEF-E06`, `engine/match/round.js` + 27 файлов-владельцев): добавлены и расширены `*RoundReset` во всех каналах с соблюдением `owners.json`, `cards.json` и `rebuild/field_writers.json` (`0` грязных полей в R2 на Mirage и Ancient).
  - CI и реестры: классифицированы все 35 полей `"не размечено"` в `rebuild/state_classes.json` (осталось `0`), перегенерированы контракты `rebuild/gen/frame.json`, `rebuild/gen/ui.json`, `rebuild/gen/ui_registry.md`; исправлены `tools/rebuild/typecheck.js` (Windows `/`), `tools/rebuild/frame_contract.js` (`--check` без записи), `tools/rebuild/gen_maps.js` (`un > 0`), `tools/rebuild/meta_know.js` (`EXIT != 0` на утечке/провале), `src/mkpub.py` (`check_ownership(required=True)` и 4-значная версия), `tools/dev/verify_fast.py` (добавлены `build_pub` и `v653_tests`).
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase0_baseline/before_test_fail.txt` (`4/4` fail BEFORE) -> `rebuild/perf-audit/v653_phase0_baseline/after_test_pass.txt` (`4/4` pass AFTER, EXIT 0).
  - Мутационная проверка `rebuild/perf-audit/v653_phase0_baseline/mutation_check.json`: `4/4` мутации (`M1`–`M4`) перехвачены (`KILLED: true`).
  - Live Playwright на `http://127.0.0.1:8081` (`rebuild/perf-audit/v653_phase0_baseline/playwright_before.json` -> `rebuild/perf-audit/v653_phase0_baseline/after_playwright.json`):
    - `mirage-radar.html`: `errs: []`, `plays: 0 -> 57`, `decoded: 108`, `ctxState: "running"`, `c4Flips: 7 -> 0`, `newC4Seen: 3 -> 0`, `econNaN: true -> false` (тик 1421);
    - `ancient-radar.html`: `errs: []`, `plays: 75`, `decoded: 108`, `ctxState: "running"`, `c4Flips: 0`, `newC4Seen: 0`, `econNaN: false` (тик 1421).
  - `python tools/dev/verify_fast.py --no-cache`: `8/8 PASS` (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `build_pub`, `aim_tests`, `v653_tests`).
  - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` и `dist/sim-ancient.html --strict --ticks=4000`: оба EXIT 0.

## 2b. Итоги Фазы 1A (завершена)

- **Что исправлено и подтверждено:**
  - Закрыты все 10 FoW-утечек (`DEF-A01..DEF-A10`): 3D `hasLOS` и фильтр `blindUntil`/`smokeCovered(b.team)` в контр-гранатах `decide.js` (без чтения `teamTac.T`); передача невидимого `_hurtFrom` через `hearPos` в `damage.js`/`contact.js`/`look-arbiter.js`; удаление живой ссылки `SS.by` из `_shoulderShot` (`shoot.js`/`fight.js`); изоляция `teamHeardDied` через легальный `teamIntel[tm].foeDied` (`events.js`/`voice.js`); легальная перцепция при срыве планта (`bomb.js`); 3D-видимость/конус/ослепление + трассировка `(n.p, n.v)` в `heDodgeTick` (`self.js`); удаление `|| true` в `smoke.js` и фильтрация по команде в `smokeCovered` (`throw-checks.js` + вызывающие); легальный подбор оружия без глобального сброса сквозь стены (`items.js`); фильтрация невидимых врагов вне 36 px в `physicalPlayerNeighbors(..., true)` (`move.js`); трекинг `b._visSince` и `aggrNote` только при наблюдении (`engagements.js`/`fight.js`).
  - Разделение слуха и 3D-фильтры (`DEF-C08..DEF-C12`, `DEF-C14`, часть `AD-06`): кольцевой буфер физических звуков `b._soundBuf` (≤ 8) и расширение `HEAR_PRIO` (`hurt`, `he`, `bounce`, `drop`); отдельный канал `knowBombBeep` (`_bombBeep`); сохранённое время старта попытки дефуза `o._defuseStart` и запись `navSetZ(bomb, b.z)` / отложенный `bomb.fakeDone`; прохождение посмертного `kind: "hear", afterDeath: true` через `teamChannel` и `REACH_E`; 3D `hasVision` + `blindUntil` + `smokeBlocks` в `clearAll`, `knowLook` и `lkpTick`; снятие `ignoredShooter` свежей визуальной `kvLast`.
  - Контракты и CI: `rebuild/state_classes.json` (классифицированы 4 новых поля `_soundBuf`, `_bombBeep`, `_defuseStart`, `_visSince`), `rebuild/field_writers.json`, `rebuild/build_rules_known.json` (уменьшение нарушений на 4), `tools/rebuild/meta_know.js` (добавлен физический `_soundBuf` в законные входы `P`), `tools/tests/v653_wave2_combat_physics.test.js` (обновлён под выделенный `_bombBeep`), включён `v653_phase1a_fow_sound_belief.test.js` в `tools/dev/verify_fast.py`.
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase1a/before_test_fail.txt` (`6/6` fail BEFORE) -> `rebuild/perf-audit/v653_phase1a/after_test_pass.txt` (`6/6` pass AFTER, EXIT 0).
  - Мутационная проверка `rebuild/perf-audit/v653_phase1a/mutation_check.json`: `3/3` мутации (`M1A.1..M1A.3`) перехвачены (`KILLED: true`).
  - `meta_know.js` (`--observer=CT`, семейства `hp`, `blind`, `slot`): 3/3 чисто (`EXIT 0`).
  - `python tools/dev/verify_fast.py --no-cache`: `8/8 PASS`; `node tools/measure/inv_run.js --strict --ticks=4000` (Mirage и Ancient): оба `EXIT 0`.
- **Следующий шаг:** Фаза 1B (`AD-02` перестройка `stepTick`, мгновенный `hurtReactTick` `DEF-C06`, `exposedShiftTick` `DEF-C07`, симметричный `engShoot` `DEF-C16`, устранение 1-тикового лага `RISK-01`, базовый `ThreatModel` `AD-06`).

## 2c. Итоги Фазы 1B (завершена)

- **Что исправлено и подтверждено:**
  - Конвейер тика (`AD-02`, `RISK-01`, `engine/core/tick-step.js`, `engine/know/belief.js`, `engine/bot/contact.js`): фазы перестроены в `nadesTick/bombBeepTick → engSee + WorldModel (ecoKnowSeeTick, teamInfoTick, posTick, knowTick, teamTick, beliefTick, lkpTick) → teamBrains/nadeBrains/updateNadeTasks → stepBot(..., stepSounds) → deferred moveSoundEmit → resolveEngagements + smokeSpamTick/wallbangTick/infoFallbackTick/smokeHeTick`; `beliefTick` обновляется и на 1-м тике раунда (`roundStartTick + 1`), дубль `lkpTick` в `teamBrains` удалён.
  - Реакции на обстрел/ранение (`DEF-C06`, `DEF-C07`): в `hurtReactTick` (`engine/bot/contact.js`) удалена задержка `(tick - evT) % 8` (введён `b._hurtTry`, зарегистрированный в `rebuild/state_classes.json`), разрешено пробитие устаревшего/флангового `b._fc` с вызовом `fcEnd`; в `exposedShiftTick` (`engine/bot/look-peek.js`) восстановлена реакция при реальном ранении (`b._hurtDone !== b._hurtT`).
  - Симметрия дуэлей (`DEF-C16`, `engine/bot/engagements.js`, `engine/bot/shoot.js`): в `engShoot` порядок пар и право первого выстрела (`CT` vs `T`) чередуются детерминированно по `(tick + roundNum + idx) & 1`; пост-килл и AWP `pistolSwap` вынесены в `shootApplyPostKill` / `shootFlushDeferred(deferQ)` после завершения всего цикла пар; карточка `shoot.js` в `rebuild/cards.json` и `rebuild/build_rules_known.json` обновлены.
  - Базовый сервис `ThreatModel` (`AD-06`, `engine/know/knowledge.js`): реализованы `threatSounds`, `threatKnownEnemies`, `threatZoneCount`, сброс `o._soundBuf = null` в `knowSound(o, null)`; переведены 4 потребителя (`selfHyps` в `engine/nades/self.js`, `reangleHolder` в `engine/bot/brain-ct-players.js`, `smokeSpamTick` и `wallbangTick` в `engine/nades/smoke-react.js`, `contactInfo` в `engine/bot/contact.js`).
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase1b/before_test_fail.txt` (`5/5` fail BEFORE) -> `rebuild/perf-audit/v653_phase1b/after_test_pass.txt` (`5/5` pass AFTER, EXIT 0).
  - Мутационная проверка `rebuild/perf-audit/v653_phase1b/mutation_check.json`: `4/4` мутации (`M1B.1..M1B.4`) перехвачены (`KILLED: true`).
  - `python tools/dev/verify_fast.py --no-cache`: `8/8 PASS` (включая `v653_phase1b_tick_combat_threat.test.js`); `node tools/measure/inv_run.js --strict --ticks=4000` (Mirage и Ancient): оба `EXIT 0`.
- **Следующий шаг:** Фаза 2 (`AD-09`, `DEF-B05`, `DEF-D12`, `DEF-E01..E05`, `DEF-E07`, `RISK-02`, `RISK-06` — 8 непроходимых лестниц Mirage + `T Roof`, 3D-навигация и полная цепочка прострелов + UI-слой «Прострелы»).

## 2d. Итоги Фазы 2A (завершена)

- **Что исправлено и подтверждено:**
  - Физика тела и прыжков (`DEF-E01`, `engine/nades/flight.js`): разрешён `duckAir` при прыжке из приседа с проверкой потолка, добавлена проверка потолка на `step-up`, исправлено разрешение перекрытых тел в `playerBodyCollision`; баллистика `nadeStep` не изменялась (`58/58` проверок CS2).
  - Лестницы, подъёмы и торможение (`DEF-E02`, `engine/nav/levels.js`, `engine/bot/move.js`, `engine/match/round.js`): дедупликация подъёмов по `(lo.area, hi.area)`, `planTwoLegJump` + калибровка `LADDERS_PHYS` (`coreLoadEnd` запускает `laddersReset(); navCutTall(); pathCacheReset();`, Mirage `41/42` с прохождением `306>283`, обоих `Van->B Plat` `2070>1940`/`2111>1960`, `2485>2484` и отсевом фантомной стены `2060>1911`; Ancient `4/4`), ожидание `_climbWait` на `blocked-body`, сброс `_pmotion` после линейных лестниц, торможение `moveSpeedTick` по оставшейся длине пути `remLen < BRAKE_RADIUS` без прыжковых ступенек и на одном этаже (`FLOOR_TIER_Z`).
  - Посты, 3D-высоты и кэши (`DEF-E03`, `DEF-D12`, `DEF-E04`, `RISK-02`, `RISK-06`, `engine/bot/task.js`, `engine/map/sites-spots.js`, `engine/team/save-retake.js`, `engine/know/reach.js`, `engine/bot/look-threat.js`, `engine/match/bomb.js`): `pickSpotsKey` со всеми 10 параметрами `o`, 3D `hasLOS(..., cz, ...)` и `z: cz` на выходе; 3D `canView`, обязательный `postArrivalFloorMatches`, ограниченный fallback `atPost` и пересчёт `pz` при сдвиге `(x, y)` в `setPostDo`; `pathFireSig()` + `NAV_GRAPH_VER`/`avSig`/`kpSig` в `PATHQ`; 3D `bzOf(..., z)`, `routeEtaTable` по `pathPts` без хардкода `SP_ALIASES`, сброс `BZ.portal`/`BZ_WALK` через `bzPortalReset`; проверка `FLOOR_TIER_Z` при дефузе и подборе C4.
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase2a/before_test_fail.txt` (`6/6` fail BEFORE) -> `rebuild/perf-audit/v653_phase2a/after_test_pass.txt` (`6/6` pass AFTER, EXIT 0).
  - Мутационная проверка `rebuild/perf-audit/v653_phase2a/mutation_check.json`: `4/4` мутации (`M2A.1..M2A.4`) перехвачены (`KILLED: true`).
  - `tools/tests/nade_physics_test.js` (`58/58 PASS`), `tools/tests/player_move_test.js` (`OK`).
  - `python tools/dev/verify_fast.py --no-cache`: `8/8 PASS` (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `build_pub`, `aim_tests`, `v653_tests`).
  - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` и `dist/sim-ancient.html --strict --ticks=4000`: оба `EXIT 0`.
- **Следующий шаг:** Фаза 2B (`AD-09` полная 3D-цепочка прострелов `DEF-E05`, 3D-дым `fireSmoked`, UI-слой «Прострелы» `DEF-B05` / `MARK-18`, точечные фиксы диагностики `DEF-E07`).

## 2e. Итоги Фазы 2B (завершена)

- **Что исправлено и подтверждено:**
  - 3D-цепь прострелов и 3D-огонь/дым (`DEF-E05`, `AD-09`, `engine/match/items.js`, `engine/nades/smoke-react.js`, `engine/map/geometry3d.js`, `engine/bot/look-arbiter.js`, `engine/nades/smoke.js`): `bulletVictim` всегда проверяет `lz` по 3D-высоте (даже при `skip === null`, с fallback при изолированном `vm`) и проверяет луч от `wbExit.z` через `visLine`; `blindBullet`/`wallbangBullet` передают `ez` и не блокируются мягким `b._fc` (запрет только при `forcedRetreat` или `ph === "cover"`); `m3TraceSolids` разрешает склейку только при реальном треугольнике `h2.tri !== undefined`, без тонких материалов на разрыве `> 20 u` и без air-gap с полом внутри разрыва; `b._spam.wb`/`urgent` имеет вес `8` в арбитре (выше максимума `contact` `7.2`, не перебивает видимого врага); `fireSmoked` учитывает 3D-высоту дыма (`flZ < sm.z - 24 || flZ > sm.z + 128`).
  - UI-слой «Прострелы» (`DEF-B05`, `MARK-18`, `view/editors/map-cover.js`): добавлен кэшированный полнокартный VPK-скан `wbVpkScan()` (**752** VPK-прострела Mirage: `362 AK/M4 + 390 AWP-only`; **362** Ancient: `174 AK/M4 + 188 AWP-only`), луч наведения `WB_VPK_HOVER`, 2-колоночная легенда `wbLegend` без перекрытия `#plT`/`#plCT`/`#econ`/`#scoreboard`/`#voice`, выбор этажей `Alt+клик` в пробе.
  - Точечные фиксы диагностики и режимов (`DEF-E07`, `engine/core/modes.js`, `engine/debug/lab-rec.js`, `engine/debug/trace.js`, `engine/core/tick-step.js`, `engine/match/journal.js`, `engine/nades/self.js`): `sbTick` ведёт `roundStartTick`, `dvPlace`/`dvTick` сохраняют `z`, починены `labSit("sideswitch")` (`SIDE_TEAM.T + "|" + SIDE_TEAM.CT`) и 3D `behind`/прыжок, удалён runtime monkey-patch `teamBrains` (явная `dlogAfterTeamBrains()` в `tick-step.js`), `roundClutchResult` использует `nick(clutchInfo.id)`, `_dumpVoice !== roundNum`.
  - Контракты и публикации: `rebuild/state_classes.json` (`g:WB_VPK_C`, `g:WB_VPK_HOVER`, `не размечено 0`), `rebuild/gen/*`, `tools/dev/verify_fast.py` (включён `v653_phase2b_wallbang_smoke3d_diag.test.js`), пересобраны `mirage-radar.html`, `ancient-radar.html` и оба `data/maps/{mirage,ancient}/nadeguess.json`.
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase2b/before_test_fail.txt` (`5/5` fail BEFORE) -> `rebuild/perf-audit/v653_phase2b/after_test_pass.txt` (`5/5` pass AFTER + `v649_p1_fixes.test.js` `3/3` pass, EXIT 0).
  - Визуальные скриншоты `rebuild/perf-audit/v653_phase2b/mirage_wallbang_layer.png` и `ancient_wallbang_layer.png`: полные VPK-прострелы и 2-колоночная легенда по центру снизу без наложения HUD.
  - Мутационная проверка `rebuild/perf-audit/v653_phase2b/mutation_check.json`: `4/4` мутации (`M2B.1..M2B.4`) перехвачены (`KILLED: true`).
  - `node tools/sim.js check` (`EXIT 0`), `python src/mkpub.py` (`EXIT 0`), `python tools/dev/verify_fast.py --no-cache` (`8/8 PASS`).
  - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` и `dist/sim-ancient.html --strict --ticks=4000`: оба `EXIT 0`.
- **Следующий шаг:** Фаза 3 (`AD-05` единый конвейер взгляда, `DEF-C01..C05`, `DEF-C15`, отметки 4, 5, 10).

## 2f. Итоги Фазы 3 (завершена)

- **Что исправлено и подтверждено:**
  - Единый конвейер взгляда (`AD-05`, `engine/bot/turn.ts`, `engine/bot/look-arbiter.js`, `view/debug/look-debug.js`): `lookArbiterR` → `lookApply(..., deferTrace=true)` → `lookFilter` → `throwHold` → единый `lookCommit` (однократная запись `lookReason`, `_lookLvl` и финального `DLOG` после всех фильтров); `lookDbgDraw` честно помечает перебитые/удержанные планы `(удержан прежний)`/`(перебит)`.
  - 3D-фильтры и кэши (`DEF-C01`, `DEF-C02`, `engine/bot/look-arbiter.js`): добавлен флаг `_vis3d` в `lookResolve3D`/`lookFilter` (убрана мёртвая проверка `look.z == null`); `lookVisible` кэширует `(bz, pz, VIS_GEN)` и вызывает 6-аргументный `hasLOS`.
  - Приземление и смерть тиммейта (`DEF-C03`, `DEF-C04`, `engine/bot/look-arbiter.js`): `landLook` ограничен до `<= 36` тиков на уровне `corner` с `urgent = 0` и немедленным сбросом при появлении угрозы (и в `lookReset` через `lookClearLand`); окно реакции на смерть тиммейта расширено до `DEATH_LOOK_TICKS = 3 * TICK_HZ`.
  - Исполнение руки и уклонение от флешки (`DEF-C05`, `DEF-C15`, `engine/bot/turn.ts`, `engine/match/damage.js`): `throwHold` и `lookFace` сбрасывают `b._hand`/`_aimTrk`; `slUrg >= 2` мгновенно прерывает устаревший рывок и паузу `H.gap`; прямой `lookFace(..., "flash-dodge")` заменён заявкой `damageSetFlashDodge` уровня `LOOK_LEVEL.fight` в арбитре; сохранено удержание `b._blind.face` в движении.
  - Отметки 4, 5, 10 (`engine/bot/look.js`, `engine/bot/look-threat.js`): ограничен потолок `slHold` (`48/96/180` тиков), `SL_THREAT` снижен до `0.25`; в `nbrThreat` учтён контроль союзников на пути потока `k → nn`, добавлен `recentThreatNear` (3–10 с), снято ложное `closeK = 2.0` для пустой зоны с `bel < 0.05`.
  - Типы и реестры: `src/types/core.d.ts`, `src/types/types.ts`, `rebuild/state_classes.json` (`b:_flashDodge`, `не размечено 0`), `rebuild/cards.json`, `rebuild/field_writers.json`, подключён `v653_phase3_gaze_system.test.js` в `tools/dev/verify_fast.py`.
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase3/before_test_fail.txt` (`6/6` fail BEFORE) -> `rebuild/perf-audit/v653_phase3/after_test_pass.txt` (`6/6` pass AFTER, EXIT 0).
  - Мутационная проверка `rebuild/perf-audit/v653_phase3/mutation_check.json`: `4/4` мутации (`M3.1..M3.4`) перехвачены целевыми тестами (`KILLED: true`).
  - `python tools/dev/verify_fast.py --no-cache`: `8/8 PASS` (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `build_pub`, `aim_tests`, `v653_tests`).
  - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` и `dist/sim-ancient.html --strict --ticks=4000`: оба `EXIT 0` (Mirage: `I-05: 1`, `I-31: 2`).
- **Следующий шаг:** Фаза 4B (`AD-07` остаток, `DEF-D03`, `DEF-D04` `defUntil`, `DEF-D07`, `DEF-D08`, `DEF-D13`, `RISK-09`, отметки 12, 13).

## 2f. Итоги Фазы 4A (завершена)

- **Что исправлено и подтверждено:**
  - Версионирование плана (`AD-07`, `DEF-D04`, `DEF-D05`, отметка 3): добавлен `teamTac.T.planEpoch` (`engine/team/tactics.js`), `TASK_PROP.epochBound`, проверка `epoch` в `taskAlive`/`setPostDo` (`engine/bot/task.js`), полный сброс при `tSetSite` (`engine/team/igl.js`) через легальных владельцев (`lurkResetPlan` в `lurker.js`, `tResetMidFlank` в `brain-t.js`, `tResetSiteTasks` в `brain-t-phases.js`) и учёт `epoch` в `_defZ`/`_midFlank`/`_shift`/`_lurkPlan`.
  - Формация C4 (`DEF-D05`, отметка 6): защищены `execRoleReady` и `tBrainExecute` (`engine/bot/brain-t-phases.js`) — носитель С4 не выходит сольно впереди `entry` в `rush` и до `wave2` при `!rush` (сокращён сольный `plantspot` по `cLeft > cWalk + 2`).
  - Покрытие сайтов CT и `probeInfo` (`DEF-D01`, `DEF-D02`, отметка 11): реализованы `ctSiteCoverage()` и `ctSiteCanLeave()` в `engine/team/ct-setup.js` (интегрированы в `ctRoleShift` и `ctBrainRotate`); все чистые чтения ролей переведены на `ctRoleRead`; в `ctEarlyPeek` жребий `INFO_GO` перенесён до `setPost(..., "probeInfo")` (`engine/team/ct-early.js`, `engine/bot/brain-ct.js`, `engine/match/items.js`).
  - Ребаланс, fallback и засада (`DEF-C13`, `DEF-D06`, `DEF-D08`, отметка 17): убран вечный `Infinity` в `taskKeepUntil("rebal*")` + добавлен срок `R.until` в `siteRebalanceTick`, переведены `tFallbackTick`, `infoFallbackTick` и `ctBrainPlayers` на `setPostRenew` с сохранением `_fbRound`/`taskSetProbeLock` только при `.ok` (`engine/team/roles.js`, `engine/bot/brain-ct-players.js`); `ambush|backstab` вынесены из `lv=9` на `lv=6`, `knifeTick` запрещён при активной засаде (`engine/match/items.js`), добавлена защита единственного опорника `ambSoloDef` в `ambushHoldFire`/`ambushTick` (`engine/bot/assist.js`).
  - Реестры и контракты: обновлены `rebuild/field_writers.json`, `rebuild/task_kinds.json`, `rebuild/unread_results.json` (закрыты `roles` и уменьшен счётчик `brain-ct-players`); `node tools/sim.js check` -> EXIT 0 (`0` расхождений, `0` новых писателей, `0` новых FoW, `0` ошибок `tsc`); тест `v653_phase4a_tasks_team_coord.test.js` подключён в `tools/dev/verify_fast.py`.
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase4a/before_test_fail.txt` (`6/6` fail BEFORE) -> `rebuild/perf-audit/v653_phase4a/after_test_pass.txt` (`6/6` pass AFTER, EXIT 0).
  - Мутационная проверка `rebuild/perf-audit/v653_phase4a/mutation_check.json`: `5/5` мутаций (`M4A.1..M4A.5`) перехвачены целевыми тестами (`KILLED: true`).
  - `python tools/dev/verify_fast.py --no-cache`: `8/8 PASS` (`v653_tests` 120.67s).
  - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` (`I-05: 1`, `I-31: 3`) и `dist/sim-ancient.html --strict --ticks=4000` (`I-05: 0`, `I-31: 0`): оба `EXIT 0`.
- **Следующий шаг:** Фаза 4B (`DEF-D03`, `DEF-D04` `defUntil`, `DEF-D07`, `DEF-D08` `TASK_PROP`/`taskKeep(0)`, `DEF-D13`, `RISK-09`, отметки 12, 13).

## 2g. Итоги Фазы 4B (завершена)

- **Что исправлено и подтверждено:**
  - `MapControl` и перекол на пустой сайт (`DEF-D03`, отметка 12): в `siteAssess` (`engine/team/lurker.js`) учтены 3D `smokeBlocks` и запрет `confirmed: true` при `!smokeCovered`; в `tBrainSiteSwitch` (`engine/bot/brain-t.js`) перекол открыт при `CR.confirmed || (CR.allyTook && CR.near === 0)` (и сброс `_lurkR` при нахождении лёрка на занятом сайте); в `lurkerBrain` добавлено удержание занятого сайта после перекола вместо увода на противоположный сайт.
  - Остаток `DEF-D04`, `DEF-D08` и сокращение `unread_results`: в `tSetSite` (`engine/team/igl.js`) добавлен сброс `tt.defUntil = null`; закрыты свойства `TASK_PROP` (`pieBusy`, `blindCoverBusy`, `shiftHoldBusy`, `holdStrafeSkip` в `engine/bot/task.js`); `11` мест с `taskKeep(0)` перед `setPost` в `sound.js`, `assist.js`, `fight-state.js`, `fight.js` переведены на `setPostRenew`; добавлена проверка `.ok` перед `taskSetProbeLock` в `lurker.js:tProbes` и в `lurkerBrain`; число непрочитанных ответов `Р-7` в `rebuild/unread_results.json` снижено с `93` до `80`.
  - Сейв, эндгейм, 3D ретейк и постплант (`DEF-D07`, `DEF-D13`, `RISK-09`, отметка 13): в `tSaveWant` (`engine/team/save-retake.js`) отмена сейва по `unknown === 0` выполняется только если `bestPlantSec <= secLeft`, а в `retakeTick`/`retakePost` добавлены `navSameFloorZ` + сравнение реальной длины пути; в `endgame.js` добавлены сброс `b._egWait = null`, снятие `endhunt` у команды в меньшинстве и гард `b._egC.spot` (`RISK-09`); в `engine/bot/position.js` `holdCands`/`holdSpot` переведены в 3D (координата `z` и 3D `hasLOS`), `holdGroup` записывает `_hTask` и `chosen` только при `setPost(...).ok`, а `ppProGroup` переназначает при огне `ppSpotFire` и штрафует недавние смерти; в `engine/bot/brain-t-postplant.js` при `dfGo === "all"` и >=3 живых T отправляются `1–2` ближайших анти-дефузера, остальные остаются на прикрытии.
  - Реестры и CI: `rebuild/task_kinds.json`, `rebuild/field_writers.json` (`_ppPro`), `rebuild/unread_results.json` (`80`), подключён `v653_phase4b_mapcontrol_postplant_retake.test.js` в `tools/dev/verify_fast.py`; `node tools/sim.js check` -> EXIT 0.
- **Доказательства BEFORE/AFTER и верификация:**
  - `rebuild/perf-audit/v653_phase4b/before_test_fail.txt` (`5/6` целевых провалов BEFORE) -> `rebuild/perf-audit/v653_phase4b/after_test_pass.txt` (`6/6` pass AFTER, EXIT 0).
  - Мутационная проверка `rebuild/perf-audit/v653_phase4b/mutation_check.json` (+ повторная проверка `M4B.1` после согласования `Wave 3B`): `5/5` мутаций (`M4B.1..M4B.5`) перехвачены целевыми тестами (`KILLED: true`).
  - `python tools/dev/verify_fast.py --no-cache`: `8/8 PASS` (`v653_tests` 115.52s, включая все тесты 4A, 4B и Wave 3B).
  - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` (`I-05: 1`, `I-31: 3`) и `dist/sim-ancient.html --strict --ticks=4000` (`I-05: 2`, `I-31: 61`): оба `EXIT 0`.
- **Следующий шаг:** Фаза 6B (`AD-01`, `RISK-12`, `LEG-05..08`) и Фаза 7 (полная приёмка 4 ТЗ и 20 отметок).

## 2i. Итоги Фазы 6A (завершена)

1. **Что исправлено и подтверждено:**
   - **Единый владелец `b.path` (`AD-04`):** все `10` прямых записей `.path =` переведены на `movePath(...)` (`engine/bot/move.js`, `engine/core/tick-step.js`, `engine/core/tick.js`, `engine/nav/levels.js`); `rebuild/owners.json` сужен на `path.files: ["move"]`, `path.allow: ["movePath"]`.
   - **Граница слуха/восприятия и единый `ThreatModel` (`AD-03`, `AD-06`):** `bombPassTick` переведён на 3D `nearP` + `navSameFloorZ` + `navSetZ(bomb, to.z)`, удалена синтетика `knowSound(..., kind:"fade"/"call")` в `smokeFadeTick`/`onBlind`/`intelDeath` (переведено на `knowIntel`), убран последний `taskKeep(0)` в `intel.js` (`setPostRenew`), добавлена 6-арг 3D `hasLOS` в `awpSmokeTick` и `onBlind`; в `engine/know/knowledge.js` добавлены `threatPathSpots`/`threatPathSpotsReset` и строковый режим команды `"CT"`/`"T"` в `threatKnownEnemies`, подключены `engine/nav/paths.js` (`knownPathSpots`), `engine/bot/look-threat.js` и `engine/nades/lineups.js` (`luOpenToFoe`).
   - **Закрытие рисков `RISK-03,04,05,07,08,10,11` и `DEF-E08`:** убран shadowing `var paused` (`var stallPaused`) и добавлены `_waitPopUntil`/`_ppWaitUntil`/`_smokeWait`/`_utilW` в `engine/debug/problem-watch.js`; добавлены `navGraphBump()` в `rebuildNav`, построчная сверка `R7P.ids/arr/len` раз в тик в `r7PathStale()` и сброс `BZ._edgeTicks` в `beliefBuild()`; вынесен единый `SPEED = 90` / `SPD_K` / `ACCEL` в `engine/match/weapons-bots.js`; добавлены `HL.p` и `OPP` в `mkFp()`; убран shadowing `var PP` (`plantPts`) в `engine/know/events.js`, `engine/map/sites-spots.js`, `engine/team/save-retake.js`; `WARM.snap` вынесен в `WARM_SNAP` (`engine/core/modes.js`, `rebuild/state_classes.json`, `rebuild/gen/frame.json`); в `src/mkpub.py` внедрён `strip_line_comments`, сохраняющий многострочные шаблонные литералы и `<style>`; `tools/r7/kernels/src/cast.rs` и `tools/r7/kernels/src/lib.rs` синхронизированы (13-осевой SAT + `surface: f64`).
   - **Закрытие `LEG-02,03,04` (`typecheck`, `Р-1`, `Р-3а`, `Р-7`, `Р-16`):** добавлен `navOnlyZ(x, y, refZ?)` (`engine/nav/navmesh.ts`), исправлены все `12` структурных TS-ошибок в `engine/`, переведены на `evalTravel` все `4` места `Р-1` (`engine/bot/fight.js`, `engine/team/lurker.js`, `engine/know/reach.js` с `path: false`, `engine/team/save-retake.js`), переведены на 6-арг 3D `hasLOS` все `46` мест `Р-3а` и исправлен `Р-3б` в `engine/bot/look-threat.js`, усилен `Р-16` на `reloadSetReloading`/`reloadSetReloadUntil` в `tools/rebuild/build_rules.js`, и закрыты все оставшиеся `67` мест `unread_results` (`Р-7` `setPost`) с корректной обработкой `.ok`/`.why` и без обхода владельцев (`tResetMidFlank`, `routeDrop`).
2. **Какие старые механизмы удалены или изолированы:**
   - Удалены прямые `.path =` вне `movePath`, локальный кэш `KPC` в `engine/nav/paths.js`, дубль `SPEED`/`ACCEL` в `engine/core/tuning.js`, теневой `WARM.snap` в `FRAME_VARS`, `taskKeep(0)` в `engine/know/intel.js`, локальный shadowing `paused`/`PP` и слепой regex комментариев в `src/mkpub.py`, а также все записи в `rebuild/unread_results.json` (`known: {}`) и списки исключений `Р-1`/`Р-3а` в `rebuild/build_rules_known.json`.
3. **Какие новые архитектурные гарантии введены:**
   - Единственный писатель `b.path` (`movePath`), `0` непрочитанных результатов `setPost`/`assignNade` (`Р-7 = 0`), `0` 4-арг вызовов `hasLOS` (`Р-3а = 0`), `0` `evalTravel`-обходов (`Р-1 = 0`), `0` структурных ошибок `typecheck --js` в `engine/`, автоматическая детекция мутаций `zoneGraph` в `r7PathStale()` раз в тик и изоляция `WARM_SNAP` вне кадрового снимка.
4. **Чем доказано соблюдение этих гарантий:**
   - `rebuild/perf-audit/v653_phase6a/before_test_fail.txt` (`T6A.1..T6A.5` fail BEFORE) → `rebuild/perf-audit/v653_phase6a/after_test_pass.txt` (`T6A.1..T6A.6` PASS AFTER, `pass 7 / fail 0` в `tools/tests/v653_phase6a_contracts_risks.test.js`).
   - Мутационная проверка `rebuild/perf-audit/v653_phase6a/mutation_check.json`: `5/5` мутаций (`M6A.1..M6A.5`) перехвачены целевыми тестами (`ALL_KILLED: true`).
   - `node tools/sim.js check` (`EXIT 0`), `node tools/rebuild/typecheck.js` (`EXIT 0`, `.ts` `0` ошибок, структурных в `engine/` `0`), `python -u tools/dev/verify_fast.py --no-cache` (`8/8 PASS`, включая `aim_tests` и `v653_tests`).
   - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` и `dist/sim-ancient.html --strict --ticks=4000`: оба `EXIT 0`.
5. **Какие регрессии обнаружены и устранены:**
   - При первичной замене `Р-1` в `reachStepOne` (`engine/know/reach.js`) вызов `evalTravel(..., {noWeapon: true, targetZ: zv})` с `path: true` завысил время переходов `BZ.nbr` на 9 рёбрах Ancient в `1.5–2.9×`, из-за чего в `tools/tests/aim_regression.test.js` показатель `movingPrePct` просел с `15.31%` до `12.35% < 15%`. Заменой на `evalTravel(..., {noWeapon: true, path: false, targetZ: zv})` нижняя оценка `REACH` восстановлена, `movingPrePct` вырос до `16.33%` (Ancient) и `19.19%` (Mirage), `aim_tests` прошёл.
   - При закрытии `Р-7` выявлен риск ложного `clearPost` / `routeDrop` при отказе `why === "занят выше"`, а также просачивания `bombPassTick` сквозь этажи в радиусе `NEAR_P_SAME` (`40` px). Обе регрессии исправлены (`clearPost`/`routeDrop` только при `why === "нет пути"` и совпадении своего тега; в `bombPassTick` добавлена проверка `navSameFloorZ`).
6. **Какие требования остаются открытыми:**
   - Фаза 6B: декомпозиция швов и модульные границы (`AD-01`), покрытие `20/76` модулей `engine/` и сцен `known` (`RISK-12`, `LEG-06`, `LEG-08`), развязка формальных сеттеров `LEG-05` (`AD-04`), активный `meta_know` (`c4move`/`c4show`, `LEG-07`), пересборка `.wasm` при наличии `cargo` (`DEF-E08`).
   - Фаза 7: полноценное выполнение 4 исходных ТЗ и независимая повторная приёмка всех 20 пользовательских отметок (`MARK-01..20`) на Mirage и Ancient, включая контрольный Mirage A Split и живую проверку на `8081`.

## 2h. Итоги Фазы 5 (завершена)

1. **Что исправлено и подтверждено:**
   - **Экономика, закупка и резерв раскидки (`DEF-D11`, отметки 2 и 15):** в `engine/team/economy.js` добавлено поле `.force` в `enemyEcoGuess(team)`, `awpSwap(team)` и подбор `SSG` в `buyForPlayer` переведены на единую `isSniper(b)`, `teamDrops(team, type)` расширена на `force` и `half`, на `pistol` снят потолок `pCap = 4`; в `engine/nades/smoke.js` `NADE_WISH_PRO.awp` увеличен с 2 до 4 гранат, в `buyNades` сняты потолки `2`/`3` на `half`/`force` и лишний `+ 200` поверх `keepHF`; в `engine/match/round.js` `buyPhase()` вызывает `teamDrops` на `full`/`force`/`half` и `teamNadeTopUp` после закупки игроков; в `engine/nades/plan.js` `teamNadePlan` учитывает `maxFullSm`, ставит `m === "exec"` смоки первыми с исключением `lurker` и учётом реального бюджета `minGear`/`freeBud` и сохранённых `carry`, добавлены `npResolveExtra` и `teamNadeTopUp`.
   - **Единый `UtilityCoordinator`, централизация `assignNade` и 3D-проверки (`AD-08`, `DEF-D09`, отметка 9):** в `engine/nades/throw-checks.js` реализованы 3D `smokeCovered(x, y, team, z)`, `inferNadeGoal`, `utilGoalDup` и единый вход `assignNadeDo` с полями `goal`, `source`, `planEpoch`, очередью/перебитием и проверками `luBehind`/`luPathUnsafe`/`npCanUse`/`utilGoalDup`; в `engine/nades/plan.js` реализованы `utilityEpochPrune(team, curEpoch)` и `utilityCoordTick(tt, ct, carrier)`, переведены `nadeAskFlash`/`execPlanBuild`/`naiPickAndAssign` строго на `assignNade`, в `naiPickAndAssign` добавлен обязательный вызов `npCanUse` и `utilGoalDup`, в `naiTacticalTickT` `insta` привязана к `npm = "now"`; в `engine/nades/lineups.js` `lineupTick` вызывает `utilityCoordTick`, добавлена 3D-проверка пути по навмешу с 6-аргументным `hasLOS` и высотой дыма `|midZ - s.z| <= 128` в `luPathUnsafe`, 3D `luBehind` и `navOnlyZ`; в `engine/nades/decide.js`, `engine/bot/contact.js`, `engine/team/lurker.js`, `engine/team/ct-early.js` перебираются свободные кандидаты и обрабатывается `.ok` (закрыты все 13 непрочитанных `assignNade` в `rebuild/unread_results.json`, `80 -> 67`).
   - **Бюджет `nadeSolve`, `runupTick` и 3D `exec-sync` (`DEF-D10`):** в `engine/nades/throw.js` добавлены `NADE_SOLVE_PAID`, `nadeSolveRoundReset`, `NADE_BUDGET_EXEC = 3`, `nadeBudgetLeft`, при cache-хите `nadeSolve` не тратится `NADE_TICK.n` при сохранении детерминизма; в `engine/nades/throw-checks.js` `runupTick` и `updateNadeTask1` проверяют `.ok` у `setPost`, а сброс поста разрешён только при `b.post.tag === "lineup"`; в `engine/nades/exec-sync.js` добавлены координата `ez` и 3D проверка `dz > tolZ` в `exuLanded`, поиск запасного лайнапа `naiSafeAltLineup` в `exuBackup`/`exuReassign` и компенсирующая флешка выхода в `exuTick`.
   - **Реестры и публикации:** обновлены `rebuild/cards.json`, `rebuild/state_classes.json` (удалены `b:exec`/`b:exu`, добавлены `g:NADE_BUDGET_EXEC`/`g:NADE_SOLVE_PAID`, `не размечено 0`), `rebuild/field_writers.json`, `rebuild/unread_results.json` (`80 -> 67`), `rebuild/build_rules_known.json`, `rebuild/gen/frame.json`, пересчитаны `data/maps/mirage/nadeguess.json` (`312` подборов) и `data/maps/ancient/nadeguess.json` (`160` подборов), пересобраны `mirage-radar.html` и `ancient-radar.html`, тест Фазы 5 включён в `tools/dev/verify_fast.py`.
2. **Какие старые механизмы удалены или изолированы:**
   - Удалены прямые записи `b.nadeTask = ...` / `b.nadeTask = null` вне `assignNadeDo`/`nadeTaskEnd` в `engine/nades/lineups.js` и `engine/nades/exec-sync.js` (писателей `nadeTask` сокращено до `5` законных мест).
   - Удалён дублирующий вызов `execPlanBuild` из `engine/nades/decide.js` (остался единый вход через `utilityCoordTick`).
   - Сняты жёсткие старые потолки гранат `2`/`3`/`4` на `half`/`force`/`pistol` в `smoke.js`/`economy.js` и потолок `2` гранат для `awp`; удалён безусловный `clearPost` из `runupTick` и устаревшая отметка закупленного докупа как `m: "now"`.
3. **Какие новые архитектурные гарантии введены:**
   - Единственный вход назначения гранат `assignNadeDo` с обязательными полями `goal` и `source`, дедупликацией `utilGoalDup`, проверкой резерва `npCanUse`, 3D-безопасностью маршрута и чтением результата `{ok, why}` во всех вызывающих (`0` непрочитанных `assignNade`).
   - Единый координатор `utilityCoordTick` + `utilityEpochPrune` синхронизирует время жизни гранатных задач с `teamTac.T.planEpoch` при переколах.
   - Согласованный цикл `economy.js` (`enemyEcoGuess.force`, единый `isSniper`, `teamDrops` и на `force`/`half`) → `buyNades` → `teamNadeTopUp` гарантирует наличие `exec`-смоков и утилиты при достаточном бюджете.
4. **Чем доказано соблюдение этих гарантий:**
   - `rebuild/perf-audit/v653_phase5/before_test_fail.txt` (`0/5` pass BEFORE) → `rebuild/perf-audit/v653_phase5/after_test_pass.txt` (`5/5` pass AFTER в `tools/tests/v653_phase5_utility_economy.test.js`, Mirage & Ancient).
   - Мутационная проверка `rebuild/perf-audit/v653_phase5/mutation_check.json`: `5/5` мутаций (`M5.1..M5.5`) перехвачены целевыми тестами (`KILLED: true`).
   - `node tools/sim.js check` (`EXIT 0`), `python -u tools/dev/verify_fast.py --no-cache` (`8/8 PASS`).
   - `node tools/measure/inv_run.js dist/sim-mirage.html --strict --ticks=4000` и `dist/sim-ancient.html --strict --ticks=4000`: оба `EXIT 0`.
5. **Какие регрессии обнаружены и устранены:**
   - После изменения инвентаря CT экономикой Фазы 5 проявился скрытый дефект в `engine/nades/decide.js` (`ctTake`), приводивший к провалу `T1A.1`: при наличии у ближайшего CT и `he`, и `inc`, отказ `assignNade(..., "he")` по `heAreaEval` (`риск HE по союзнику`) не передавал попытку на `fireNadeOwned`, а `near.slice(0, 2)` отсекал остальных кандидатов. Исправлено на цикл по `near` до `takeCnt < 2` с переходом на `fireNadeOwned(nb)`; после правки пройдены `T1A.1..T1A.6` (`6/6 PASS`), `T5.1..T5.5` (`5/5 PASS`) и полный `verify_fast.py --no-cache` (`8/8 PASS`).
6. **Какие требования остаются открытыми:**
   - Фаза 6: `AD-01`, остаток `AD-03`/`AD-04`/`AD-06`, `DEF-E08`, `RISK-03, 04, 05, 07, 08, 10, 11, 12`, `LEG-02..08`.
   - Фаза 7: полноценное выполнение 4 исходных ТЗ и независимая повторная приёмка всех 20 пользовательских отметок (`MARK-01..20`) на Mirage и Ancient, включая контрольный Mirage A Split, живую проверку на `8081` и активный `meta_know` (`c4move`/`c4show`).

## 2a. Что уже выполнено и подтверждено (Wave 0–4)

- Wave 0–4 зафиксированы в ветке `v653-intelligence-audit` до коммита `11d1d9b` (`docs/reports/V653_FINAL_AUDIT_REPORT.md`, `docs/reports/V653_AUDIT_BASELINE_AND_GAPS.md`).
- Пакет волновых тестов (`tools/tests/v653_wave2_combat_physics.test.js`, `tools/tests/v653_wave3a_gaze_self_dlog.test.js`, `tools/tests/v653_wave3b_eco_nades_coord.test.js`, `tools/tests/v653_wave4_causal_chain.test.js`): 4/4 PASS (fail 0).
- Записан промежуточный ролик `rebuild/perf-audit/v653_baseline/mirage_a_split_AFTER.mp4` (`1691394` байт, `650` кадров) и `rebuild/perf-audit/v653_baseline/mirage_a_split_after.json` (пользователем не принят).
- `inv_run.js --strict` (`15000` тиков) на Mirage и Ancient: EXIT 0.
- `meta_know.js` (`--match=3 --ticks=640`): `hp`/`blind`/`slot` — EXIT 0, 0 утечек FoW; `c4move`/`c4show` — вернули `"пара не годится: изменение невозможно в этой точке"` (включая `--at=plant`), активная проверка `c4move`/`c4show` остаётся обязательной к закрытию.
- `verify_fast.py --no-cache`: 6/6 PASS.
- Live Playwright на `http://127.0.0.1:8081` (`/mirage-radar.html`, `/ancient-radar.html`): HTTP 200, 0 консольных ошибок.
- Pre-commit L0: 8/8 PASS (`15.2s`).

## 3. Инвентаризация пользовательских отметок (20 отметок)

1. **12 сохранённых отметок от 2026-12-08** в `C:\Projects\sim-cs2-v647a\tools\marks\saved` (`t1416`, `t1672`, `t2886`, `t2954`, `t3290`, `t3980`, `t8570`, `t8673`, `t11194`, `t11520`, `t13331`, `t14562`, помимо 10 более старых отметок от 1–6 декабря).
2. **2 звуковые отметки** из исходного ТЗ (№ 7, 8 — инвентаризация звуков, удаление искусственных звуков, странный звук прыжка/приземления на старте раунда).
3. **4 отметки после контрольного видео и по слою прострелов** (№ 15–18):
   - № 15: Mirage A Split — закуплен только один смок и не хватает гранат, `NaN %` в темпе тактики;
   - № 16: игрок 1 (`T1`) на 30-й секунде не может зайти на `T Roof`, стоит рядом, но получает ложный `atPost`;
   - № 17: работа `ambush` / якоря (`CT4` пропускает врагов спереди);
   - № 18: слой «Прострелы» отображает неполный/случайный набор прострелов.
4. **2 срочные live-отметки от 2026-12-09** (№ 19–20):
   - № 19: пропали звуки CS2 на 8081;
   - № 20: моргает иконка бомбы у игрока 3 (`T3`).

## 4. Подтверждённые первопричины (read-only аудит, исправления ещё не вносились)

- **Отметка 19 (звуки CS2):**
  - В `data/sounds/sounds.json` (`1707318` байт, `108` ключей) и в `mirage-radar.html` / `ancient-radar.html` (`SND_DATA`) звуки встроены и декодируются (`decoded: 108`, `AudioContext: "running"`). Примечание: в `dist/sim-mirage.html` `SND_DATA = null` (`src/mkpub.py` подставляет `@@SOUNDS@@`, а `src/build.py` — нет).
  - Живой прогон Playwright на `http://127.0.0.1:8081/mirage-radar.html` в режиме по умолчанию (`worker=1`): до `tick 1159` — **`plays: 0`**. В режиме `mirage-radar.html?worker=0` до `tick 1149` — **`plays: 19`**. Причина в передаче/обработке `SHOW_Q` (`snd`) между Worker и страницей (`src/snapshot.js`, `view/app.js`).
- **Отметка 20 (моргает бомба у `T3`):**
  - Воспроизведено в Playwright: `flips: 10`, `newC4Count: 9` за тики `97..577`.
  - В `src/snapshot.js` (`frameTakePack`, строка `200`): `hot = {bots: 1, tick: 1, simTime: 1, SHOW_Q: 1, tracers: 1, soundPings: 1, nades: 1}` не включает `bomb`. На дельта-кадрах `bots` пересоздаётся через `frameApply`, а `bomb.carrier` продолжает ссылаться на старый объект бота из предыдущего кадра. Строгое сравнение `bomb.carrier === bot` в `view/hud/scoreboard.js` (строка `233`), `view/draw-bots.js` (строка `97`) и `view/hud/killfeed.js` (строка `181`) становится `false` до следующего обновления `bomb`, вызывая мигание и повтор `.k-c4.new`.
- **Отметка 15 (Mirage A Split: один смок, `NaN %`):**
  - `naiTacticalTickT` (`engine/nades/plan.js`, строка `519`) и `pro` `insta` (`engine/nades/lineups.js`, строка `183`) сжигают 2 смока на `Window` и `Top Mid` в первые 4 секунды во время `splitA_tetris` (хотя группы Mid нет). Затем `execPlanScoreCombo` выбирает `Insta A Exec`/`Full A Exec`, чьи точки броска `[1778, 692]` / `[1788, 1137]` не проходят `luBehind(b, sp.from)` (`engine/nades/plan.js`, строка `371`) после выхода ботов на `T Ramp`.
  - В `engine/team/tactics.js` (строка `277`) в `DEFAULT_TAC_TEMPO` отсутствуют поля `mid` и `late`, из-за чего в `view/hud/killfeed.js` (строка `173`) выводится `обычно NaN % / поздно NaN %`.
- **Отметка 16 (`T1` не заходит на `T Roof`, ложный `atPost`):**
  - `pickSpots` (`engine/map/sites-spots.js`, строка `429`) не задаёт `z`; `zonePoint` (`engine/know/intel.js`, строка `160`) вызывает `walk`, теряя `z` (`onlyZ: null` в `T Roof`).
  - `moveSpeedTick` (`engine/bot/move.js`, строки `199-202`) сбрасывает скорость `T1` (`stopWhy="тормозит у конца пути"`, `spd=12..19`) при подъёме на `T Roof` (`-261 -> -204 -> -148 -> -106`), приводя к соскальзыванию на `sec=5..9.52` при `wp[2]=-148` (`dz=102 > JUMP_UP`).
  - `navStartJumpLink` (`engine/nav/levels.js`, строки `225-230`) ставит 10-секундный бан `_badClimbs` и обнуляет `path`, а fallback в `updatePost` (`engine/bot/task.js`, строка `545`) выставляет ложный `atPost = true`.
- **Отметка 17 (`ambush` / якорь на 30с):**
  - `hideSite = holdsSite && !knowMeRevealed` открывает ветку `lurkNow` (`engine/bot/assist.js`, строка `263`), переводя опорника плента в `ambush` (`ph="wait"`, `TASK_LEVEL=9`) по звуку шагов.
  - `ambushHoldFire` (`engine/bot/assist.js`, строки `234-239`, `engine/core/tick-step.js`, строка `122`) запрещает стрельбу по врагу, пока тот не увидит бота (`knowSeenByAny`); состояния `ph="wait"` и `A.goal` в `backstab` могут зацикливаться, а `_waitPopUntil` (`engine/bot/move.js`, строки `131, 144`) блокирует движение даже в бою/засаде.
- **Отметка 18 (слой «Прострелы»):**
  - `wbDraw()` (`view/editors/map-cover.js`, строка `164`) рисует только устаревший список `wbList()` (`9` точек на Mirage, `5` B-точек на Ancient), а `wbLegend()` (`x0=20`) перекрывает левую панель игроков/экономики HUD. При этом сканирование проходимой сетки через `wbTraceRay` на `m3()` (`45ms` Mirage / `19ms` Ancient) уже находит `91` AK + `105` AWP-only VPK-лучей (`56` уникальных пар зон) на Mirage и `15` AK + `36` AWP-only лучей на Ancient.
- **Независимый аудит (Агент 1..3):**
  - Агент 1 (восприятие, память, слух, взгляд, угрозы, утечки) завершил read-only аудит; полный отчёт сохранён в `C:\Users\Mono\.gemini\antigravity\brain\ab38a44e-a034-40cf-8874-5c4e7e25c03f\.system_generated\logs\transcript_full.jsonl` (не прочитан лишь финальный хвост ~8 КБ таблицы раздела 4).
  - Агенты 2 и 3 были остановлены при постановке на паузу — их нужно запустить при возобновлении.

## 5. Что осталось сделать после снятия паузы

1. Дочитать хвост отчёта Агента 1 и провести read-only аудиты Агента 2 (командный интеллект, гранаты, экономика, выход с бомбой, постплант, защита CT) и Агента 3 (8 непроходимых лестниц Mirage, физика, `wbShots=0`, дым, флеш, Killfeed, TS/Rust/WASM, активные `c4move`/`c4show`).
2. Составить единую матрицу требований (все 4 ТЗ + все 20 отметок с атомарными ID и статусами `NOT_STARTED` / `PARTIAL` / `IMPLEMENTED` / `VERIFIED` / `FAILED` / `BLOCKED`).
3. Исправить подтверждённые регрессии и недоделки в приоритетном порядке (сначала live-регрессии Worker — звуки CS2 и мигание C4, затем физика/навигация, взгляд/восприятие/угрозы, экономика/гранаты/командная координация, прострелы/дым/флеш/слух/Killfeed), проверяя на уровнях A–F.
4. Провести независимую перепроверку, финальную техническую приёмку (полный `verify_fast.py`, строгие инварианты Mirage/Ancient, регрессия L2, соответствие TS/Rust/WASM, активный `meta_know.js` с `c4move`/`c4show`, сравнение производительности с `v652-x20`, видео/телеметрия выходов и A Split), выкатить на `8081` и запросить ручную приёмку.

## 6. Независимый архитектурный аудит v653 (2026-12-09, 3 прохода)

Проведён полный read-only архитектурный аудит в 3 прохода с перекрёстной проверкой тремя субагентами (сходимость достигнута, `0` неразрешённых противоречий, код не изменялся):
- Покрытие: `76 / 76` модулей `engine/` (`71 / 76` в одном SCC), `src/`, `tools/r7/`, `tools/rebuild/`, стык `view/`, `39` тестов, `486` полей бота, `1 038` глобалов, `64–70` таймеров вне `owners.json._locks`.
- Реестры аудита сохранены в:
  - `docs/reports/arch_audit_v653/ARCHITECTURE_COVERAGE_MATRIX.md`
  - `docs/reports/arch_audit_v653/ARCHITECTURE_DEFECT_REGISTRY.md`
  - `docs/reports/arch_audit_v653/ARCHITECTURE_CAUSAL_MAP.md`
  - `docs/reports/arch_audit_v653/ARCHITECTURE_HISTORY_AUDIT.md`
