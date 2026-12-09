# Матрица полного покрытия архитектуры SIM-CS2 (`v653-intelligence-audit`)

Дата аудита: 2026-12-09. База: `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`, `HEAD = 11d1d9b` (Wave 4 v653).

---

## 1. Сводка полноты покрытия (10 из 10 критериев)

| Критерий | Охват и статус |
|---|---|
| Модули ядра `engine/` | **`76 / 76` (100%)**, `26 206` строк, `1 914` top-level символов, проверены в 3 проходах (`П1/П2/П3`). |
| Связность и SCC ядра | Главный цикл `SCC-71`: **`71 / 76` файлов `engine/` (93.4%)** (`97 / 109` с `view/`); вне SCC ровно 5 файлов (`dmath.ts`, `zones.js`, `flight.js`, `lab-rec.js`, `lab-chapters.js`); `42/45` двусторонних связей слоёв. |
| Стык `src/` и Worker/Snapshot | **`6 / 6`** модулей (`gamesrc.py`, `snapshot.js`, `marks_build.py`, `build.py`, `mkpub.py`, `mapset.py`). |
| Rust WASM (`tools/r7/`) | `cast.rs`, `path.rs`, `lib.rs` + `sim_r7_kernels.wasm` (эмпирический паритет в `shadow`: `11 906 052` сверок, `R7.bad = 0` для `r7Cast`/`r7Path`; выявлен рассинхрон невызываемого `r7_nade`). |
| Автоматические проверки L0/L1/L2 | Проверены все скрипты `tools/rebuild/` (`gen_maps.js`, `owned_fields.js`, `truth_reads.js`, `build_rules.js`, `task_kinds.js`, `frame_contract.js`, `typecheck.js`, `meta_know.js`, `mod_build.js`, `l0.js`, `l1.js`, `l2.js`), `tools/measure/inv_run.js`, `tools/dev/verify_fast.py`. |
| Стык `view/` ↔ `engine/` | Проверены 8 ключевых модулей UI (`app.js`, `draw-map.js`, `draw-bots.js`, `look-debug.js`, `scoreboard.js`, `killfeed.js`, `map-cover.js`, `view3d-frame.js`). |
| Тестовое покрытие | Все `39` файлов `tools/tests/` + `rebuild/scene_registry.json` (`40` сцен) + `rebuild/meta_suite.json` (`84` пары). Выявлено: `20 / 76` модулей ядра без прямых исполняемых тестов (`12` static-text + `8` нулевых). |
| Потоки информации и владельцы | Трассированы все `6` ключевых потоков, `486` полей бота (`104` `exclusive` + `34` общих контракта + `64–70` таймеров вне `owners.json._locks`), `1 038` глобальных переменных. |
| Контуры угроз и приоритеты | Инвентаризованы `14–15` контуров угроз (`69` функций), `9` контуров гранат, `77+` видов задач и `5` слоёв взгляда. |
| Сходимость | **Достигнута в Проходе 3.** Необъяснённых противоречий между агентами: `0`; все расхождения (SCC `71/76`, `PP` shadowing, `WK.F` цикл vs `SHOW_Q`, `paused` shadowing, `"dropped"` vs `"planted"`) разрешены. |

---

## 2. Полная пофайловая матрица 76 модулей `engine/`

### 2.1. `engine/core/` (7 файлов)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/core/dmath.ts` | 323 | **ВНЕ SCC** | Детерминированная математика `DM` (libm + `hypot`) | П1, П2 | Исполняемый (`l0`, Э2) | — (чистый лист) | ПРОВЕРЕНО |
| `engine/core/modes.js` | 266 | `SCC-71` | `WARM`, `SANDBOX`, `DEMOV`, `LAB`, `RC_HALF`, `rpWorldWith` | П1, П2 | Исполняемый (`replay_*`) | `AD-10`, `DEF-E07`, `RISK-10` | ПРОВЕРЕНО |
| `engine/core/tick-jump.js` | 168 | `SCC-71` | Прыжки на бегу, чеки прыжком, подсадки + прямой `intelPush` и `landLook` (смешение слоёв) | П1, П2 | Исполняемый (`v653_wave2`) | `AD-03`, `DEF-B03` (`"jump"`), `DEF-C03` | ПРОВЕРЕНО |
| `engine/core/tick-keys.js` | 52 | `SCC-71` | Микрострейфы A/D стоя на угле (`strafeKeysTick`) | П2 | **НУЛЕВОЕ** | `DEF-E06` (`b._keys` не сбрасывается), `REF-08` | ПРОВЕРЕНО |
| `engine/core/tick-step.js` | 515 | `SCC-71` | Оркестратор тика `stepTick` / `stepBot`: 8-этапный цикл, смешение шага движения и прямого `lookTurnBy("move")` | П1, П2 | Исполняемый | `AD-02`, `AD-04`, `AD-05` | ПРОВЕРЕНО |
| `engine/core/tick.js` | 70 | `SCC-71` | Часы тика, `moveSoundEmit`, `defuseWalk`, заплатка `navSnap` (смешаны часы, звук, бомба и телепорт навмеша) | П1, П2 | Исполняемый | `AD-02`, `AD-09` (`navSnap`) | ПРОВЕРЕНО |
| `engine/core/tuning.js` | 62 | `SCC-71` | Ручки `BAL`, `NICKS`/`TEAM_ROLES`; побочная перезапись `SPEED`/`ACCEL` и запись `roleSetT` | П2 | Только static-text | `RISK-05`, `REF-08` | ПРОВЕРЕНО |

### 2.2. `engine/map/` (5 файлов)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/map/geometry3d.js` | 610 | `SCC-71` | 3D VPK лучи (`m3Cast`, `m3NadeTrace`, `m3TraceSolids`, `m3Floors`, `m3FloorAt`), WASM-обёртка | П1, П2, П3 | Исполняемый (`module.exports`) | `AD-09`, `DEF-E05`, `DEF-E08` | ПРОВЕРЕНО |
| `engine/map/sites-spots.js` | 458 | `SCC-71` | Позиции сайтов, `PATHQ` кэш маршрутов, `pickSpots`/`spotCache`, мёртвый `siteDefSector` | П1, П2, П3 | Исполняемый | `AD-09`, `DEF-D12` (У-12), `RISK-02`, `RISK-08` | ПРОВЕРЕНО |
| `engine/map/walls-heights-cover.js` | 422 | `SCC-71` | 2D-стены радара, укрытия, высоты, `wbList` и 3D/2D `wbTraceRay` | П1, П2 | Только static-text | `AD-09`, `DEF-B05`, `DEF-E05` | ПРОВЕРЕНО |
| `engine/map/zone-danger.js` | 265 | `SCC-71` | Смешаны: `ZONE_DANGER`, `mapBoot`, `crossesWall`, `hashRand` PRNG, редактор `USER_ZONES` + `localStorage` | П2 | Исполняемый | `AD-01` (`localStorage`), `AD-06` | ПРОВЕРЕНО |
| `engine/map/zones.js` | 245 | **ВНЕ SCC** | Корневой поставщик данных карты (`MAP`, `ZONEMAP`, `NAVAREAS`), `autoPortals` (2D), редактор `localStorage` | П2, П3 | **НУЛЕВОЕ** | `AD-01` (`localStorage`), `AD-09` (2D `autoPortals`) | ПРОВЕРЕНО |

### 2.3. `engine/nav/` (4 файла)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/nav/levels.js` | 690 | `SCC-71` | Подъёмы/спуски `laddersBuild`, линейные лестницы, `_badClimbs`, `navFollowFloor`, `navUnlinkBlocked` | П1, П2, П3 | Исполняемый (`v653_wave2`) | `AD-09`, `DEF-E02` (8 лестниц + дубль + `_pmotion`) | ПРОВЕРЕНО |
| `engine/nav/navmesh.ts` | 157 | `SCC-71` | Поиск полигона `navAt`, `zoneOf` (2D fallback через `MANUAL_WALLS`), `computePortal` (2D) | П1, П2, П3 | Исполняемый (`typecheck`, `v653_wave2`) | `AD-09`, `AD-01` (`3` `// тип:`) | ПРОВЕРЕНО |
| `engine/nav/path-search.js` | 538 | `SCC-71` | `zoneDijkstra` / WASM `r7Path`, `r7PathStale`, `hasLOS`, `evalTravel` | П1, П2 | Исполняемый | `DEF-E08` (`ctx.avoid`, мёртвый `R7P.arr`), `RISK-04` | ПРОВЕРЕНО |
| `engine/nav/paths.js` | 424 | `SCC-71` | 2D/3D выбор ветки стенок, `buildWaypointPath`, funnel, `knownPathSpots`/`knownSegCost` | П1, П2 | Исполняемый | `AD-06`, `AD-09` | ПРОВЕРЕНО |

### 2.4. `engine/sense/` (3 файла)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/sense/fov.js` | 97 | `SCC-71` | Конус `inFov` (2D) + смешение: `buildSites()` и весь роумер (`updateRoamer` с `teamIntel.sig` и `ROAM_ROUTES`) | П1, П2 | Исполняемый (`aim_*`) | `AD-03`, `AD-09`, `DEF-E06` (`_roamSoundLockUntil`) | ПРОВЕРЕНО |
| `engine/sense/sound.js` | 272 | `SCC-71` | Акустика `hearPos`/`emitSound` + смешение 6 чужих механик (`reloadPeek`, `bombPassTick`, `finishPush`, `smokeFadeTick`, `awpSmokeTick`, `onBlind`, `pistolSwap`) | П1, П2, П3 | Исполняемый (`v653_wave2`) | `AD-03`, `AD-06`, `DEF-B03`, `DEF-C15` | ПРОВЕРЕНО |
| `engine/sense/vision.js` | 300 | `SCC-71` | `visFloorAt`, `visBotZ`, `visMarch`, `visLine`, `visParts`, `zoneDangerSync` | П1, П2 | Исполняемый (`v652_d5`) | `AD-09` (`visFloorAt` без `z` → верхний этаж) | ПРОВЕРЕНО |

### 2.5. `engine/know/` (6 файлов)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/know/belief.js` | 129 | `SCC-71` | Поле вероятностей `belief[team]`, `beliefObserve`, `clearAll` (`REACH`/`LAST_CLEAR`) | П1, П2, П3 | Исполняемый (`v652_d4`) | `AD-02` (`16` тиков), `DEF-C12` (зачистка сквозь дым/слепоту/стены, потеря `z`) | ПРОВЕРЕНО |
| `engine/know/events.js` | 502 | `SCC-71` | `knowVision`, `knowHearing`, `knowPlant`, `knowLook` (2D `hasVision`), `knowRetakeDrift` | П1, П2 | **НУЛЕВОЕ** | `AD-09` (2D `hasVision` в `knowLook`/`knowTeamLook`), `RISK-08` | ПРОВЕРЕНО |
| `engine/know/intel.js` | 430 | `SCC-71` | `commSend`, `intelPush`, `lkpSet`, `lkpTick`, + смешение тактики в `intelDeath` (посты/гранаты/остановка/звук) + `localStorage` | П1, П2, П3 | Исполняемый | `AD-03`, `DEF-C12` (`lkpSet` без `z`) | ПРОВЕРЕНО |
| `engine/know/knowledge.js` | 411 | `SCC-71` | Единые точки записи `knowHear`/`knowSound`, `noticeShooter`/`ignoredShooter`, фильтр фантомного T от писка бомбы | П1, П2 | Исполняемый (`v653_wave3a`) | `AD-06`, `DEF-C08`, `DEF-C14` | ПРОВЕРЕНО |
| `engine/know/reach.js` | 254 | `SCC-71` | Граф `BZ`, `ROUTE_ETA`, `SP_ALIASES` (хардкод Mirage), `bzOf` (2D), фронты `REACH` | П1, П2 | Исполняемый (`v652_d5`) | `AD-09`, `DEF-E04` (`BZ.portal` без сброса) | ПРОВЕРЕНО |
| `engine/know/voice.js` | 295 | `SCC-71` | Очередь войса `teamChannel`, `teamDeath`, `teamHeardDied`, `teamHeardToIntel` | П1, П2, П3 | Исполняемый (`v653_wave3a`) | `DEF-A04` (`teamIntel[foe]`), `DEF-C11` (мёртвый посмертный колл, `REACH`) | ПРОВЕРЕНО |

### 2.6. `engine/match/` (6 файлов)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/match/bomb.js` | 414 | `SCC-71` | Жизненный цикл C4, плант/дефуз, `bombBeep`, `defuseSound`, `tDefuseGo` | П1, П2, П3 | Исполняемый (`meta_suite`) | `DEF-A05`, `DEF-C08`, `DEF-C09`, `DEF-C10`, `RISK-06` | ПРОВЕРЕНО |
| `engine/match/damage.js` | 315 | `SCC-71` | Полёт/взрыв гранат `nadesTick`/`detonate`, урон `applyDamage` + прямые тактические/взглядные команды | П1, П2 | Только static-text | `AD-03`, `DEF-A02` (`_hurtFrom`), `DEF-C15` (`flash-dodge`) | ПРОВЕРЕНО |
| `engine/match/items.js` | 379 | `SCC-71` | `bulletVictim`, подбор оружия/предметов, `knifeTick` (конфликт с `ambushTick`), сеттеры экипировки | П1, П2, П3 | Исполняемый (`v652_d1`) | `DEF-A08`, `DEF-B03` (`"draw"`), `DEF-C13`, `DEF-E05` | ПРОВЕРЕНО |
| `engine/match/journal.js` | 170 | `SCC-71` | Шина `simEv*`, `SHOW_Q`, `feedKill`, клатчи, `bombBeepTick`, `SERIES` | П1, П2 | Исполняемый (`diag_*`) | `DEF-E07` (`clutchInfo.id` вместо ника) | ПРОВЕРЕНО |
| `engine/match/round.js` | 319 | `SCC-71` | Жизненный цикл раунда/матча `resetRound`, `matchBegin`, `swapSides`, `checkRoundEnd` | П1, П2, П3 | Исполняемый | `AD-10`, `DEF-E06` (178 полей + `soundPings`) | ПРОВЕРЕНО |
| `engine/match/weapons-bots.js` | 175 | `SCC-71` | Таблица `WEAPONS`, спавн `makeTeam`, `buildRoamRoutes` (только CT) | П2 | Только static-text | `DEF-E07` (CT-only `buildRoamRoutes`, мёртвый `weapon`), `RISK-05` | ПРОВЕРЕНО |

### 2.7. `engine/nades/` (10 файлов)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/nades/decide.js` | 322 | `SCC-71` | Контур 5–6 гранат (`nadeBrains`, `nadeUseTick`), контр-смоки, `antiAwp` | П1, П2, П3 | Исполняемый (`v653_wave3b`) | `DEF-A01` (`teamTac.T` в CT), `DEF-D09`, 2D/сброс | ПРОВЕРЕНО |
| `engine/nades/exec-sync.js` | 275 | `SCC-71` | Контур 9: синхронизация выхода `EXU`, `smokeLineTick`, `fireSmokeTick` | П1, П2, П3 | Исполняемый (`exu_reassign_test`) | `AD-08`, `DEF-D10` (`exuLanded` без `z`, `exuReassign` мимо `assignNade`) | ПРОВЕРЕНО |
| `engine/nades/flight.js` | 551 | **ВНЕ SCC** | Смешаны 2 физических ядра: баллистика гранат (`nadeStep`/`nadeAim`) и движение игроков `playerMotionTick` | П1, П2, П3 | Исполняемый (`module.exports`, `nade_physics`, `player_move`) | `AD-09`, `DEF-E01` (`duckAir`, `step-up`, `playerBodyCollision`, молотов в воздухе) | ПРОВЕРЕНО |
| `engine/nades/lineups.js` | 460 | `SCC-71` | Контур 4 (`lineupTick`: `pro` + `baked` + `user`), `luPathUnsafe`, `luBehind`, `localStorage` | П1, П2 | Исполняемый (`v653_wave3b`) | `AD-08`, `DEF-D09` (`luPathUnsafe` 5-арг. `hasLOS`, `luBehind` `z=0`) | ПРОВЕРЕНО |
| `engine/nades/plan.js` | 556 | `SCC-71` | Контуры 1–3: квоты `teamNadePlan`/`b._nplan`, `execPlanBuild`, `naiPickAndAssign` | П1, П2 | Исполняемый (`v653_wave3b`) | `AD-08`, `DEF-D09` (`naiPickAndAssign` без `npCanUse`, двойной `execPlanBuild`), `DEF-D11` | ПРОВЕРЕНО |
| `engine/nades/self.js` | 296 | `SCC-71` | Контур 7 (`selfNadeTick`, `nadeReact`, `heDodgeTick`, `nadeCombos`), мёртвый `antiEco` | П1, П2, П3 | **НУЛЕВОЕ** | `DEF-A06` (`heDodgeTick`), `DEF-E07` (`_dumpVoice`), фантомный `moveWaitPop`, 2D | ПРОВЕРЕНО |
| `engine/nades/smoke-react.js` | 290 | `SCC-71` | Стрельба в дым `smokeSpamTick`, HE в дым `smokeHeTick`, прострелы стен `wallbangTick` | П1, П2, П3 | Только static-text | `DEF-C08` (прострел на писк бомбы), `DEF-E05` (нет `simEvIn`, конфликт `b._spam`) | ПРОВЕРЕНО |
| `engine/nades/smoke.js` | 404 | `SCC-71` | Геометрия дыма/огня, `sectorCoverageEval` + **закупка `buyNades` (чужой домен!)** | П1, П2, П3 | Исполняемый (`v652_d4`) | `DEF-A07` (`|| true`), `DEF-D11` (`buyNades`), `allyDanger=false`, 2D дыры | ПРОВЕРЕНО |
| `engine/nades/throw-checks.js` | 403 | `SCC-71` | Управление задачей `updateNadeTasks`, `assignNade`, `runupTick` | П1, П2 | Только static-text | `DEF-A07` (`smokeCovered`), `DEF-D10` (чужой `clearPost` в `runupTick`), `unread_results` | ПРОВЕРЕНО |
| `engine/nades/throw.js` | 402 | `SCC-71` | `nadeSolve`, `nadeAimCache`, `throwNade`, `NADE_BUDGET_N = 1` + прямой `lookFace`/`intelPush` | П1, П2 | Исполняемый (`runup_test`) | `AD-08`, `DEF-D10` (`NADE_TICK.n++` до cache hit), 2D проверки | ПРОВЕРЕНО |

### 2.8. `engine/team/` (11 файлов)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/team/ct-early.js` | 459 | `SCC-71` | Ранние пики/проверки инфы CT, фланги, клатч + прямой `throwNade` | П1, П2 | **НУЛЕВОЕ** | `DEF-D01` (`probeInfo` до жребия), `DEF-D02` (`b.tRole`) | ПРОВЕРЕНО |
| `engine/team/ct-setup.js` | 563 | `SCC-71` | Рассадка CT, `ctRoleNow`/`ctRoleShift` + `rememberRound`/`aggrObs` | П1, П2, П3 | Исполняемый (`roles_p2`, `v652_d3`) | `DEF-A10` (`aggrObs`), `DEF-D02` | ПРОВЕРЕНО |
| `engine/team/economy.js` | 469 | `SCC-71` | Деньги раунда, `buyPhase`/`buyFullKit`/`teamDrops`, `ecoKnowSeeTick` | П1, П2, П3 | Исполняемый (`v653_wave3b`) | `DEF-D11`, мёртвый `.force` (`:196`) и `kitN` | ПРОВЕРЕНО |
| `engine/team/endgame.js` | 323 | `SCC-71` | `endgameBrain` (`endhunt`), `egWaitPartner`, `smokeEdgeTick` | П1, П2, П3 | **НУЛЕВОЕ** | `DEF-D07` (висящий `endhunt`, `_egWait`), `RISK-09` | ПРОВЕРЕНО |
| `engine/team/igl.js` | 292 | `SCC-71` | `tPhaseSet`, `tSetSite` (перекол), смена фаз T, `nadeCancel` | П1, П2 | Исполняемый (`v653_wave3b`) | `AD-07`, `DEF-D04` (`tSetSite` без `planEpoch`, забытый `_probeLock`) | ПРОВЕРЕНО |
| `engine/team/lurker.js` | 433 | `SCC-71` | `lurkerBrain`, `tProbes`, `posClearTick`, `siteAssess`, `tDeathsNear` | П1, П2 | Исполняемый (`v653_wave3b`) | `DEF-D03` (увод с пустого B), `DEF-D07` (`_probeLock` без `.ok`), 2D/мёртвый `_lurkIdx` | ПРОВЕРЕНО |
| `engine/team/pro-positions.js` | 85 | `SCC-71` | Глобальная сетка `PP` и отбор про-позиций | П2 | Только static-text | `REF-02` (сам `PP` чист; риск затенения в 3 др. файлах) | ПРОВЕРЕНО |
| `engine/team/roles.js` | 186 | `SCC-71` | `tFallbackTick`, `siteRebalanceTick`, `infoFallbackTick`, `seatPlayers` | П1, П2, П3 | **НУЛЕВОЕ** | `DEF-D06` (вечный `rebal` `Infinity`, `taskKeep(+640)` на чужой пост, мёртвый `:32`) | ПРОВЕРЕНО |
| `engine/team/rosters.js` | 68 | `SCC-71` | Данные составов и профилей игроков | П2 | Только static-text | — | ПРОВЕРЕНО |
| `engine/team/save-retake.js` | 533 | `SCC-71` | Решения сейва T (`tSaveWant`) и ретейка CT (`retakeBrain`/`retakePost`/`retakeUtil`) | П1, П2, П3 | Исполняемый (`v652_d4`) | `DEF-D07` (`tSaveWant` при `unknown===0`, 2D `retakePost`, русский флаг) | ПРОВЕРЕНО |
| `engine/team/tactics.js` | 457 | `SCC-71` | Выбор тактики/сетапа, `OPP`/`OPP_MEM`, `DEFAULT_TAC_TEMPO`, `planWarmTick`, мёртвый `oppMemExplain` | П1, П2, П3 | Исполняемый (`v652_d4`) | `DEF-B04` (`NaN %`), `RISK-07` (`localStorage`), мёртвый блок `setupSec` | ПРОВЕРЕНО |

### 2.9. `engine/bot/` (20 файлов)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/bot/assist.js` | 354 | `SCC-71` | Размен/помощь `assistPeek`, `flankAssist`, засада `ambushTick`/`ambushHoldFire` | П1, П2 | Исполняемый (`v653_wave4`) | `AD-03` (`assistPeek` обход `voice`), `DEF-C13` (`ambush` lv 9 vs `knifeTick`), `REF-06` | ПРОВЕРЕНО |
| `engine/bot/brain-ct-players.js` | 329 | `SCC-71` | Назначение постов каждому CT (`reangle` по сырому `sig`, якоря, подстраховка) | П1, П2 | Исполняемый (`roles_p2` static + `v652`) | `AD-04` (15 `unread_results`), `AD-06` (сырой `sig`), `DEF-D02` | ПРОВЕРЕНО |
| `engine/bot/brain-ct.js` | 523 | `SCC-71` | `ctBrain`, `ctUpdateHypotheses`, `ctBrainRotate`, `ctBrainFlank` | П1, П2 | Исполняемый (`v653_wave3b`) | `DEF-D02` (`b.tRole` вместо `ctRoleNow`), `AD-06` | ПРОВЕРЕНО |
| `engine/bot/brain-t-phases.js` | 498 | `SCC-71` | `tBrainSetup` (`inDef`), `tBrainExecute` (выход, `execRoleReady`, `rushFollow`) | П1, П2, П3 | Исполняемый (`v653_wave3b`) | `DEF-D04`, `DEF-D05` (носитель первым), 11 `unread_results`, 2D | ПРОВЕРЕНО |
| `engine/bot/brain-t-postplant.js` | 201 | `SCC-71` | Постплант T, сбивание дефуза (`_adCommit`, `dfGo === "all"`), `remT` | П1, П2, П3 | Исполняемый (`v653_wave3b`) | `DEF-C09` (поломка `remT`), `DEF-D13`, 6 `unread_results` | ПРОВЕРЕНО |
| `engine/bot/brain-t.js` | 451 | `SCC-71` | Корневой `tBrain`, переколы `tBrainSiteSwitch`, удержание/мид `tBrainMidTake`, `tBrainBomb` | П1, П2 | Исполняемый (`v653_wave3b`) | `DEF-D03` (`bO < 0.9` против пустого B), `AD-07` | ПРОВЕРЕНО |
| `engine/bot/contact.js` | 443 | `SCC-71` | Диспетчер `teamBrains()`, `contactTick`, `ctDelayNade`, `hurtReactTick`, `contactInfo` | П1, П2 | Исполняемый (`v653_wave3a`, `wave4`) | `DEF-A02`, `DEF-C06` (`hurtReactTick` +8 тиков и `_fc`), `AD-07` (`ambushTick` первым) | ПРОВЕРЕНО |
| `engine/bot/engagements.js` | 288 | `SCC-71` | `resolveEngagements`: `engSee`, `engTarget`, `engDecide`, `engRetreatCheck`, `engShoot` | П1, П2 | Только static-text | `AD-02` (`DECISION_INTERVAL=12`, CT-первый `О-02`), `DEF-A10` (`aggrObs`), мёртвое `pickTick` | ПРОВЕРЕНО |
| `engine/bot/fight-state.js` | 374 | `SCC-71` | `fightState`, `decideActionR`, оценка баланса дуэли, `leaveHold` | П1, П2 | Исполняемый (`v652_d3`, `v653_wave4`) | `AD-04`, `AD-06` (сырой `aggrObs`), обнуление `taskKeep(0)` | ПРОВЕРЕНО |
| `engine/bot/fight.js` | 698 | `SCC-71` | `fightCycleTick`, `knownLastShotTick`, `pathDanger`, `dangerWalk`, `lowHpBack` | П1, П2 | Исполняемый (`v652_d3`, `v653_wave2`) | `DEF-A03` (`_shoulderShot`), `DEF-A10` (`lastShotTick`), 5 разных порогов угроз | ПРОВЕРЕНО |
| `engine/bot/highlights.js` | 28 | `SCC-71` | Механика «в ударе» `HL` + прямое чтение `localStorage` | П2 | **НУЛЕВОЕ** | `RISK-07` (`localStorage` не входит в `mkFp()`) | ПРОВЕРЕНО |
| `engine/bot/look-arbiter.js` | 373 | `SCC-71` | Арбитр кандидатов `lookArbiterR`, `lookFilter`, `lookVisible`, `lookKnowCands`, `landLook` | П1, П2 | Исполняемый (`v653_wave3a`, `aim_*`) | `AD-05`, `DEF-A02`, `DEF-C01..C04`, `DEF-E05` | ПРОВЕРЕНО |
| `engine/bot/look-peek.js` | 369 | `SCC-71` | `prePeekTick` (прямо ставит гранаты/`_coverDir`/`_ppWaitUntil`), `exposedShiftTick` | П1, П2 | Исполняемый (`v653_wave3a`) | `AD-03`, `AD-04` (`_ppWaitUntil`), `DEF-C07` (`exposedShiftTick` гасится ранением) | ПРОВЕРЕНО |
| `engine/bot/look-threat.js` | 251 | `SCC-71` | Угрозы для взгляда, `nbrThreat`, ленивая пришивка `BZ.portal` | П1, П2 | Исполняемый (`v653_wave3a`) | `AD-06`, `DEF-E04` (`BZ.portal` без сброса) | ПРОВЕРЕНО |
| `engine/bot/look.js` | 577 | `SCC-71` | `lookPlan` (мутирует `PORTAL_W` и `POSCLR`), `smoothLookFilter` (теневой арбитр!), `lookRearThreat`, мёртвое `_lkTop` | П1, П2 | Исполняемый (`aim_*`, `v653_wave3a`) | `AD-05`, `S.proposal` (16 тиков) | ПРОВЕРЕНО |
| `engine/bot/move.js` | 577 | `SCC-71` | `moveWalkWhy`, `moveSpeedTick`, `botPathMotion`, `planPhysicalJump`, `stepPhysicalClimb`, `physicalDetour` | П1, П2 | Исполняемый (`v653_wave2`, `player_move`) | `DEF-A09` (`physicalDetour`), `DEF-E02`, прямые записи `path`/`curSpeed` | ПРОВЕРЕНО |
| `engine/bot/position.js` | 438 | `SCC-71` | `holdSpot`, `ppProGroup`, `ppCheckStep`, `holdGroup`, `posTick`, `spotExposure` | П1, П2, П3 | Только static-text | `DEF-D07` (фантомная бронь), `DEF-D13`, 2D `holdSpot`, мутация `KNOW_POSITIONS` | ПРОВЕРЕНО |
| `engine/bot/shoot.js` | 473 | `SCC-71` | `tryShoot`: точность, спрей, `_shoulderShot`, `afterKillMove`, `edgeWallbang` | П1, П2 | Исполняемый (`v653_wave2`) | `DEF-A02`, `DEF-A03`, `DEF-C16`, потеря `z` (`kvLast`), неполный сброс `_tap` | ПРОВЕРЕНО |
| `engine/bot/task.js` | 567 | `SCC-71` | Арбитр постов `setPost`/`clearPost`, 12 регулярок `TASK_LEVEL`, 47 регулярок `TASK_PROP`, `updatePost` | П1, П2, П3 | Исполняемый (`v653_wave3b`) | `AD-04`, `AD-07`, `DEF-D06`, `DEF-D08`, `DEF-E03` | ПРОВЕРЕНО |
| `engine/bot/turn.ts` | 298 | `SCC-71` | `lookTick`, `handTurn`, `pitchTurnStep`, `freezeLookTick`, `lookReset` | П1, П2 | Исполняемый (`typecheck`, `aim_*`) | `AD-05`, `DEF-C05`, `DEF-E06` (неполный `lookReset`), `12` `// тип:` | ПРОВЕРЕНО |

### 2.10. `engine/debug/` (4 файла)

| Файл | Строк | SCC | Фактическая ответственность (и смешения) | Проходы | Тестовое покрытие | Ключевые дефекты | Статус |
|---|---|---|---|---|---|---|---|
| `engine/debug/lab-chapters.js` | 76 | **ВНЕ SCC** | Разбиение записи `LABREC` на главы/дорожки (read-only) | П2 | Исполняемый (`v652_d6`) | Неиспользуемый `seen`, сравнение без `normZoneName` | ПРОВЕРЕНО |
| `engine/debug/lab-rec.js` | 171 | **ВНЕ SCC** | Запись Scenario Lab и детекторы `labSit` (read-only) | П2 | Исполняемый (`v652_d6`) | `DEF-E07` (`labSit("sideswitch")` и 2-я пистолетка всегда `false`) | ПРОВЕРЕНО |
| `engine/debug/problem-watch.js` | 147 | `SCC-71` | Счётчик ошибок движения `PROB` (`stall`/`nav`/`tug`) | П2 | Исполняемый (`diagnostics_*`) | `RISK-03` (`var paused` shadowing, ложный `stall` на `_waitPopUntil`), `REF-01` | ПРОВЕРЕНО |
| `engine/debug/trace.js` | 72 | `SCC-71` | Журнал `DLOG`, runtime-обёртка `teamBrains` | П2 | Исполняемый (`v653_wave3a`) | `DEF-E07` (runtime monkey-patching, запись `"взгляд"` при `DLOG.on=false`) | ПРОВЕРЕНО |

---

## 3. Покрытие слоёв вне `engine/` (`src/`, `tools/r7/`, `tools/rebuild/`, `view/`)

| Контур | Проверенные файлы и артефакты | Ключевые установленные факты |
|---|---|---|
| **Сборка и транспорт (`src/`)** | `src/gamesrc.py`, `src/snapshot.js`, `src/marks_build.py`, `src/build.py`, `src/mkpub.py`, `src/mapset.py` | Конкатенация 114 файлов в единый IIFE; баг `SHOW_Q.length = 0` до `mkPack` (`snapshot.js:209→220→223`); отсутствие `bomb` и опечатка `nades` в `hot`; `mkpub.py` (Worker + звуки, без `check_ownership`) ≠ `build.py` (не-Worker). |
| **Rust WASM (`tools/r7/`)** | `tools/r7/kernels/src/cast.rs`, `path.rs`, `lib.rs`, `sim_r7_kernels.wasm` | Эмпирически: `11.9 млн` сверок в `shadow` на обеих картах → `R7.bad = 0` для `r7Cast`/`r7Path` (включая `18.3 тыс.` с огнём). `r7_nade` рассинхронизирован (11 vs 13 SAT, нет `surface`) и не вызывается; `ctx.avoid` (`7.75%`/`5.10%`) и `m3TraceSolids` уходят в JS. |
| **Контракты и CI (`tools/rebuild/`, `tools/measure/`, `tools/dev/`)** | `gen_maps.js`, `owned_fields.js`, `truth_reads.js`, `build_rules.js`, `task_kinds.js`, `frame_contract.js`, `typecheck.js`, `meta_know.js`, `mod_build.js`, `l0.js`, `l1.js`, `l2.js`, `inv_run.js`, `verify_fast.py` | `typecheck --js` сломан на Windows (`0` вместо `1 028`); `meta_know.js` всегда `EXIT 0`; `frame_contract --check` мутирует файлы; `Р-16` ослеплено сеттерами; `state_classes` пропускает `35` `"не размечено"`; `inv_run --strict` ловит `4/32`; `v653_wave*` вне `verify_fast.py`; `14/40` сцен в `known`. |
| **Стык `view/` ↔ `engine/`** | `view/app.js`, `view/draw-map.js`, `view/draw-bots.js`, `view/debug/look-debug.js`, `view/hud/scoreboard.js`, `view/hud/killfeed.js`, `view/editors/map-cover.js`, `view/view3d-frame.js` | `sndBody` глотает `"draw"/"jump"/"reload"`; `updateVisFacing` мутирует `bots`; `drawRays`/`smokeIn`/`vtSees` 2D без `z`; `scoreboard` симулирует фриз-покупки; `killfeed` выводит `NaN %`; `map-cover.js` рисует `wbList()` и перекрывает HUD. |

---

## 4. Сводное покрытие сквозных систем

- **9 критических информационных каналов:** визуальный контакт (`_visible`/`engSee`), 3D-лучи (`hasLOS`/`visParts`/`smokeBlocks`), слух (`b.heardSound`/`b.ears`), командный войс (`voice.js`), обстрел/урон (`_hurtT`/`_hurtFrom`/`_shotAtT`/`_shoulderShot`), модель мира (`belief`/`REACH`/`kvLast`/`teamIntel.sig`), экономика (`ECO_KNOW`), бомба (`ctBombKnow`/`tDefuseKnow`), межраундовая память (`OPP_MEM`/`TDEATHS`/`nadeLandHistory`) — все трассированы от источника до потребителя.
- **6 систем приоритетов и арбитража:** `TASK_LEVEL`/`TASK_PROP` (`77+` видов задач), `LOOK_LEVEL` + `smoothLookFilter` + `handTurn`, `HEAR_PRIO`, `fight.js`/`fight-state.js` (`state`/`_fc`/`holding`), `MOVE_STOP` (`curSpeed`), 9 контуров гранат.
- **14–15 контуров оценки угроз (`69` функций)** с несовместимыми окнами, радиусами и размерностью (`2D` vs `3D`).
- **486 полей бота / `1 038` глобальных переменных / `64–70` таймеров вне `owners.json._locks`** — полностью проинвентаризированы.
