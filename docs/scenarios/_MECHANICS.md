# Индекс механик Mxx (из `MECHANICS_INVENTORY.md`, коммит аудита 334860d, база каталога cd7d56f)

Сжатая выжимка инвентаря: ID → название → где в коде → владелец → статус → тесты. Нужна карточкам
сценариев, чтобы ставить `связанные механики` и `источники чисел` без пересказа инвентаря.
**Проверять перед реализацией:** инвентарь снят 24.11 (v586), каталог — с базы `cd7d56f` (v638a); в текущей
ветке номера строк и часть имён могли сдвинуться. Сверка — `grep -n` по имени функции в `engine/` и `view/`.

| ID | механика | где (файл: функции) | владелец | статус | тесты |
|---|---|---|---|---|---|
| M00 | Цикл тика и порядок систем | **540**: `stepTick`; **350**: `teamBrains` | 540 / 350 | реализована | fingerprint.sh / fingerprint.js — отпечаток матча бит в бит |
| M01 | Загрузка набора карты и зоны | **010**: `applyZoneLayerToData`, `autoPortals`, `rebuildNavWarp`, `navMapPoint`, `applyNavTransform`; **020**: `zoneOf`, `pointInPoly` | 010/020 (мир) | реализована | — |
| M02 | Навмеш: сетка, участок под точкой | **020**: `navGridBuild`, `navAt`, `navOnlyZ` | 020 (мир) | реализована | — |
| M03 | Стены радара, высоты, укрытия, прострелы | **030**: `applyWalls`, `hgtInfo`, `covList`, `covAt`, `wbList`, `wbAt`, `wbAfter`, `wbChest` | 030 (мир) | реализована | — |
| M04 | 3D-геометрия (map3d) | **035**: `m3`, `m3Load`, `m3Cast`, `m3Line`, `m3Floors`, `m3FloorAt`, `m3Solid`, `m3SolidHit`, `m3NadeTrace`, `m3SegTri`, `m3SegHull` | 035 (мир) | реализована (m3Hit, m3BoxTri — только для tools) | tools/tests/nade_physics_test.js (58 проверок, проходят) |
| M05 | Кто кого видит (3D) | **040**: `visBuild`, `visFloorAt`, `visWallHit`, `visMarch`, `visLine`, `levelBlocked`, `visParts`, `visInvalidate` | 040 (мир) | реализована | audit/scenarios.js fov_second_enemy_behind (ok) |
| M06 | hasLOS — плоская/3D линия для решений | **050**: `hasLOS`, `segIntersect`, `ccw`, `distToSeg` | 050 | реализована | — |
| M07 | Таблица «откуда простреливается» зон | **060**: `computeZoneDanger`, `sampleZone`, `zoneMapCentroid`, `applyZoneLayer` | 060 | реализована | — |
| M08 | Дым: перекрытие обзора, дыры от пуль, ван-вей | **360**: `segHitsCircle`, `smokeBlocks`, `smokeBulletHole`, `smokeHolePass`, `smokeHoleParts`, `smokeRadiusNow`, `oneWaySees`, `hasVision` | 360 (гранаты) | реализована | — |
| M10 | Перестройка навмеша и граф участков | **050**: `rebuildNav`, `navCutTall`, `navGapsAdd`, `navEdgeDz`, `makeHeap`, `zoneSideMap` | 050 | реализована | — |
| M100 | Реакция на урон | **350**: `hurtReactTick` | 350 | реализована | — |
| M101 | Нож, предметы, подбор оружия | **450**: `tracerClass`, `bulletVictim`, `bulletLineHit`, `bulletClip3`, `rayClipWalls`, `dropWeaponOnDeath`, `itemPickupTick`, `knifeEnemyDist`, `knifeDefuseTick`, `knifeTick`, `weaponSpeedMul`, `weaponValue`, `pickValue`, `awpAllowed`, `pickDetour`, `weaponPickupTick` | 450 | реализована | — |
| M102 | Урон и смерть | **400**: `armorSoak`, `applyDamage` | 400 | реализована | — |
| M103 | Ситуации: перезарядка врага, добить, смок уходит, AWP-смок, ослеплён, пистолет | **460**: `reloadHeard`, `reloadPeek`, `finishPush`, `smokeFadeTick`, `awpSmokeTick`, `onBlind`, `pistolSwap`, `pistolBack` | 460 | реализована | — |
| M104 | Хайлайты (множители реакции) | **495**: `hlHot`, `hlContact`, `hlKill`, `hlReact`, `hlAim`, `hlScope` | 495 | реализована | — |
| M11 | Поиск пути (Дейкстра + воронка) | **050**: `buildWaypointPath`, `buildWaypointPath0`, `zoneDijkstra`, `funnel`, `navJumpCost`, `navJumpCost0`, `knownPathSpots`, `knownSegCost`, `botLane`, `laneShift`, `navClampInto`, `navSegNoDrop` | 050 | реализована | — |
| M110 | Закуп гранат и план гранат команды | **360**: `recordNadeLand`, `enemyNadeSpots`, `emptyNades`, `nadePrice`, `buyNades`; **365**: `npZoneAt`, `npZoneOf`, `npMomentOfLineup`, `npRoleZones`, `npMomentNow`, `npPick`, `teamNadePlan`, `npHasExecSmoke`, `npPlanned`, `npOwner`, `npFoeMaybe`, `npPeekReady`, `npRoundStart`, `npBought`, `npCanUse`, `npLuOpen`, `npWhyNot`, `npUse` | 365 | реализована | — |
| M111 | Решения гранат | **420**: `nadeUsePick`, `nadeUseTick`, `nadeBrains`, `retakeCutUseful`; **410**: `antiEco`, `buyReadSee`, `nadeCombos`, `nadeWorth`, `selfHyps`, `selfPlantSmoke`, `selfExitFlash`, `selfNadeTick`, `heDodgeTick`, `nadeReact` | 420/410 | реализована | audit/scenarios.js no_nade_on_teammate (FAIL — не разбиралось) |
| M112 | Задание гранаты (жизненный цикл) | **380**: `assignNade`, `assignNadeDo`, `nadeRevealOk`, `nadeOwnerOf`, `nadeOwnerOk`, `nadeQueueNext`, `updateNadeTasks`, `updateNadeTask1`, `nadeThrowSpot`, `nadeSelfWhyNot`, `nadeNoteFail`, `nadeFailedHere`; **420**: `nadeCancel`, `resetNades` | 380 (nadeTask — 10 функций в 6 файлах канала) | реализована; 4 места снимают задание без поста (П-03), управление по тексту NADE_FAIL (Д-09) | tools/tests/nade_task_mark.js (по снимку), exu_reassign_test.js |
| M113 | Подбор броска (физика) | **380**: `nadeTraceFn`, `nadeSolve`, `nadeQuant`, `nadeAimLimit`, `luAimFor`, `nadeBetter`, `nadeGuessKey`, `nadeGuess`, `nadePrecalcTick`, `nadeBudgetLeft`, `nadeLandFloors`, `nadeAimFloors`, `nadeLands`, `nadeLaneIdx`, `nadeLaneFroms`, `nadeTallWall`, `nadeCovered`, `nadeReady`, `throwNade`, `throwNadeDo`, `throwNadeTry`, `smokeCovered` | 380 | реализована; ДЕФЕКТ производительности — см. SYSTEMIC_ERRORS П-01 | tools/tests/nade_launch_state_test.js, nade_solve_perf.js |
| M114 | Бросок с разбега | **380**: `runupFor`, `nadeRunPlan`, `runupStart`, `runupTick`, `nadeVelTrack`, `nadeBotVel` | 380 | реализована | tools/tests/runup_test.js |
| M115 | Полёт гранаты (физика 3D) | **400**: `nadeOnRoof`, `nadeOrigin` | 385 | реализована | tools/tests/nade_physics_test.js |
| M116 | Срабатывание и эффекты | **400**: `detonate`, `flashDirK`, `flashSeen`, `nadesTick` | 400 | реализована | audit/scenarios2 flash_teammate_record (только запись) |
| M117 | Лайнапы | **390**: `saveLineups`, `builtinAllowed`, `allLineups`, `preExecWalk`, `preExecNow`, `tCrossSmoke`, `tSoloThrower`, `lineupTick`, `luOpenToFoe`, `luBehind`, `luSpotFor`, `builtinLineups` | 390 | реализована | — |
| M118 | Синхронизация выхода T со смоками (EXU) | **366**: `exuCur`, `exuEv`, `exuCritical`, `exuIsExec`, `exuScan`, `exuTaskGone`, `exuThrown`, `exuLanded`, `exuFail`, `exuBackup`, `exuNoBackupWhy`, `exuReassign`, `exuTick`, `exuGate`, `exuHoldEta` | 366 (EXU) | реализована | tools/tests/exu_reassign_test.js |
| M119 | Смок-линия и смок на огонь | **366**: `smokeLinePending`, `smokeLineWait`, `smokeLineTick`, `fireSmokeTick`, `fireOnSegF` | 366 | реализована | — |
| M12 | Кэш запросов пути и «рядом по пути» | **100**: `pathQ`, `pathPts`, `nearP`, `polyLen`, `pathCacheReset`; **180**: `pathLenTo` | 100 (PATHQ) | реализована | — |
| M120 | CT задерживает гранатой | **350**: `delaySafe`, `flashSafeFor`, `delayCanThrow`, `delayTarget`, `ctDelayNade` | 350 | реализована | — |
| M121 | Реакция на дым: прострел, HE в дым, сдвиг при дыме | **290**: `smkKey`, `smkActive`, `smokeEnemyPossible`, `smkEvidence`, `smkEvidence0`, `smokeHoleFlight`, `blindBullet`, `smokeSpamTick`, `smokeHeTick`, `smokeShiftOnDetonate` | 290 | реализована | tools/tests/smoke_spam_mark.js |
| M122 | Просьба о флешке | **365**: `nadeAskFlash` | 365 | реализована | — |
| M13 | Уровни, этажи, пол под ботом | **370**: `navAtLevel`, `navLinked2`, `navJumpLinked`, `navLinked`, `navPlane`, `navFloorZ`, `navStepDz`, `navFloorNear`, `navNearLevel`, `navSegOnLevel`, `navNearestZ`, `navOnFloor`, `navNearestFall`, `navFollowFloor`, `navFloorDist`, `navOwnArea`, `heightBlocked`, `offNavStep` | 370 | реализована | — |
| M130 | Бомба: плант, дефуз, взрыв, бегство | **120**: `bombPathLen`, `bombDamageAt`, `bombSightLen`, `bombFleePoint`, `resetBomb`, `dropOnFloor`, `dropBomb`, `defuseEta`, `defuseSees`, `defuseSound`, `defuseContTick`, `ctDefuseThreat`, `tDefuseGo`, `tDefuseBaiter`, `bombTimeLeftTicks`, `plantBlock`, `bombTick`; **540**: `defuseWalk` | 120 (bomb; planting/defusing пишут ещё 400, 535) | реализована | — |
| M131 | Пас бомбы | **460**: `bombPassTick` | 460 | реализована | — |
| M132 | Экономика и закуп | **520**: `regRounds`, `otIndex`, `matchWinTarget`, `lastOfHalfNow`, `payRoundEconomy`, `sideOk`, `rifleFor`, `smgFor`, `proPistol`, `pHash`, `fullNeedU`, `fullNeed`, `nextLossIncome`, `heroOf`, `roundGoal`, `decideRoundType`, `decideRoundType0`, `canSell`, `sellItem`, `buyItem`, `armorHpOf`, `buyArmor`, `helmetWanted`, `buyFullKit`, `bestPrimary`, `buyForPlayer`, `awpSwap`, `teamDrops`, `teamAwp` | 520 | реализована | — |
| M133 | Раунд, стороны, матч | **530**: `buyPhase`, `startHalf`, `matchOverWith`, `sideSwapNow`, `swapSides`, `freshMatch`, `newMatch`, `checkRoundEnd`, `endRound`, `resetRound`, `roundSetState`, `roundSetStart`, `simTimeSet`, `freezeFxReset` | 530 | реализована | fingerprint.sh (бит в бит) |
| M134 | Журнал матча и события показа | **435**: `showEv`, `soundEv`, `voiceKind`, `voiceFeed`, `logEvent`, `killAssist`, `feedKill`, `feedBombKill`, `feedEvent`, `checkClutch`, `roundClutchResult`, `bombBeepTick` | 435 | реализована | — |
| M135 | Журнал решений бота | **645**: `dlog` | 645 | реализована | — |
| M14 | Лестницы и подъёмы из демок | **370**: `laddersBuild`, `ladderFor`, `navDropTo`, `ladderTick`, `climbPhase`, `jumpFaceWait`, `laddersReset` | 370 | реализована | rebuild/scenarios.json mir_stuck_window, mir_jump360 |
| M140 | Сторож ошибок движения (PROB) | **545**: `probReset`, `probEvent`, `probStallWhy`, `probTick` | 545 | реализована; часть stall — ложные (см. FREEZE_AUDIT Б-2) | — |
| M141 | Песочница | **677**: `sbTick`, `sbOrderPoint`, `sbPlace`, `sbRevive`, `sbRemove` | 677 | реализована | — |
| M142 | Раунд из демки | **678**: `dvRounds`, `dvAt`, `dvStart`, `dvStop`, `dvTick`, `dvPlace`, `dvHearShot`, `dvDiff` | 678 | реализована | — |
| M143 | Часы симуляции | **540**: `clockPause`, `clockSet`, `clockAcc`, `clockFrameDt` | 540 | реализована | — |
| M146 | Детерминированный генератор случайности | **060**: `hashRand` | 060 | реализована | fingerprint.sh |
| M15 | Прыжки на ходу, подсадка, клавиши в полёте | **540**: `jumpCheckTick`, `boostLift`, `boostEnd`, `airKeysPlan`, `pathTurnAhead`, `pathAheadDir`, `landSound` | 540 | реализована (airKey — мёртвая функция) | rebuild/scenarios.json mir_jump360 |
| M16 | Огонь (молотов) в навигации | **370**: `fireGoneRepath`, `fireRepath`, `fireCommit`, `fireSafe`, `fireRadiusNow`, `fireTouches`, `fireOnSeg`, `inFire`, `fireDamageFor` | 370 + 535 | реализована | — |
| M17 | Шаг и столкновения | **370**: `stepWall`, `stepBlocked`; **060**: `crossesWall`; **050**: `insideSolidWall`, `segCrossesManualWalls`, `snapToWalkable` | 540/370 | реализована | — |
| M18 | Застревание и самоисправление | **540**: `navSnap`; **510**: `escapeWallLine`; **370**: `navUnlinkBlocked` | 540 (локально в stepTick) | реализована (помечена в коде «заплатка», 540:55, 540:613) | — |
| M19 | Режим хода: шагом / бегом / стоять | **535**: `moveWaitPop`, `movePath`, `moveSpeed`, `moveWalk`, `moveWalkWhy`, `moveRunWhy`, `moveWalkTick`, `moveSpeedTick` | 535 (+ правки скорости в 540, 470, 370) | реализована; «таблица важности» причин — только в комментарии 535:8 | — |
| M20 | Следование за своим (FOLLOW_GAP) | **540**: `stepTick` | 540 (inline) | реализована | — |
| M21 | Звук шагов и воды | **540**: `moveSoundEmit`; **460**: `inWater`, `emitSound`, `hearPos` | 540/460 | реализована | — |
| M22 | Цель пути без поста | **510**: `assignNewDestination` | 510 (пишет path через movePath) | реализована | — |
| M23 | Роумер | **070**: `makeTeam`, `buildAutoRoamRoute`, `buildRoamRoutes`, `initRoam`; **430**: `updateRoamer`, `inFov` | 430/070 | реализована | — |
| M24 | Стрейф-клавиши вне боя (качание) | **540**: `strafeKeysTick`, `keysRand` | 540 | реализована | — |
| M25 | Под / над этажом | **370**: `floorCover`, `floorViewTick` | 370 | реализована (влияет на показ; в решениях не найдено чтения — не проверено) | — |
| M30 | Арбитр места (TASK_LEVEL) | **110**: `setPost`, `setPostDo`, `taskLevel`, `taskAlive`, `taskCanSet`, `taskKeep`, `taskKeepUntil`, `taskTagB`, `postKeep`, `clearPost`, `clearPostDo`, `placeResetPost`, `placeResetTask` | 110 — post, _task, _reposUntil | реализована; результат setPost читают ≈ 24 из 130 вызовов (SYSTEMIC_ERRORS Б-3) | audit/scenarios.js save_over_lineup (FAIL: lineup→save), anchor_pick_stable (ok) |
| M31 | Свойства задач (TASK_PROP) | **110**: `taskProp` | 110 | реализована; сведение свойств — только план (110:173) | — |
| M32 | Отклонение с возвратом | **110**: `taskSlackSec`, `detourOk`, `taskDetourKind`, `taskCanTry`, `detourStart` | 110 (_detour; пишет и 350) | реализована | — |
| M33 | «Дошёл» до поста и путь к посту | **110**: `updatePost`; **370**: `fireSafe` | 110 (atPost; пишут ещё 530, 535) | реализована | — |
| M34 | Сдвиг поста: обзор, своя линия, раздвигание, место про | **110**: `postViewPoint`, `proSnap`, `proSpotLook`, `proLookRay`, `spreadBlast`, `postSrc`; **350**: `spotTaken` | 110 | реализована | — |
| M35 | После временной задачи | **110**: `afterTaskPick` | 110 (_aft) | реализована | — |
| M36 | Маршруты раша (route) | **110**: `routeZones`, `routeIn`, `routeAim`, `routeSetAim`, `startRoute`, `routeTick` | 110 (_route; пишут ещё 150,160,170,420) | реализована | — |
| M37 | Срок «дойти и сделать» | **110**: `taskWalkOn`, `taskDeadline` | 110 | реализована | — |
| M38 | Стойка (присед) | **110**: `placeStance`; **510**: `duckDecide` | 110 (crouching) | реализована | — |
| M39 | Где встать по почерку / оружию / прошлому раунду | **280**: `posWeaponClass`, `wpnKillDist`, `wpnRangeFit`, `posTable`, `posAt`, `posPairLift`, `posPref`, `posHalf`, `posTick`, `posRoundEnd`, `posOwnZones`, `posSideOf`, `posNamesOwn`, `spawnEarlyK`, `posPickName` | 280 | реализована | — |
| M40 | Держать район (holdSpot / holdGroup) | **280**: `holdCands`, `holdSpot`, `ppProZone`, `ppCheckStep`, `ppProGroup`, `holdGroup` | 280 | реализована | — |
| M41 | Сайты, точки планта, pickSpots | **100**: `buildSites`, `onSite`, `sitePlantOptions`, `choosePlant`, `canPlantAt`, `sitePlantPro`, `sitePlantSpot`, `spotExposure`, `pickSpots`, `weightedPick`, `groupPost` | 100 | реализована | — |
| M42 | Позиции по названиям, расстановки CT | **140**: `namedSpot`, `entryPts`, `sightBlockedByAlly`, `outwardLook`, `lookFrom`, `ctShareW`, `chooseCtSetup`, `ctSeatRoles`, `ctSetupRole`, `ctSideOf`, `ctRolePt`, `ctSpotPick`, `ctProZones`, `ctRoleNow`, `ctSideThreat`, `ctRoleShift` | 140 | реализована | audit/scenarios.js anchor_pick_stable (ok) |
| M43 | Про-позиции (сетка демок) | **310**: `ppLayer`, `ppGrid`, `proAt`, `ppZoneCells`, `proZoneShare`, `proPick`, `proRolePost` | 310 | реализована | — |
| M44 | Память раунда и привычки соперника | **140**: `rememberRound`, `noteMistake`, `aggrNote`, `aggrRate`, `habitAdd`, `habitTop`; **190**: `rmemSet`, `rmemRecent`, `knownRole`, `tSideZone` | 140/190 (aggrObs, RMEM) | реализована | — |
| M45 | Профили игроков и составы | **090**: `seatPlayers`, `isSniper`, `prof`, `centroidOf`; **080**: `nick`, `nickify`, `pnum` | 090/080 | реализована | — |
| M50 | Выбор тактики T и память матча | **130**: `memSnapshot`, `memRestore`, `memStart`, `resetMatchMemory`, `oppNorm`, `oppFor`, `saveOppProfile`, `loadOppProfile`, `weightedChoice`, `readCT`, `tacUsesZone`, `setupUsesZone`, `tacById`, `setupById`, `chooseTactic`, `roundTempo` | 130 (teamTac, OPP) | реализована | — |
| M51 | Тактические паузы и план тренера | **130**: `timeoutsReset`, `timeoutCheck`, `timeoutWant`, `coachPlan` | 130 (TOUT) | реализована | — |
| M52 | Мозг T (фазы setup → execute → postplant) | **170**: `tBrain`, `tFastGo` | 170 (teamTac.T.phase — пишут 170 и 160) | реализована (1065 строк, одна функция); дефект Б-3 — сборщик бомбы ждёт прикрывающего, получившего отказ (SYSTEMIC_ERRORS Б-3) | audit/scenarios.js site_switch_clears_old (ok); scenarios2 switch_no_old_staging (ok) |
| M53 | IGL: перекол и продолжения | **160**: `iglTake`, `carrierAtSite`, `tIglReplan`, `fl2idx`, `bStageFix`, `stagePost`, `tSiteTaking`, `tSetSite`, `ppTimeNamed` | 160 (phase, site) | реализована | tools/tests/recall_posts_mark.js (по снимку) |
| M54 | Лёркер, пробы T, «проверено — пусто» | **150**: `lurkGoNow`, `lurkerBrain`, `tDeathAdd`, `tDeathsNear`, `tDeathSpots`, `tProbes`, `probeViewPoint`, `enemyPositions`, `posClearValid`, `posClearTick`, `tClearCalls`, `zoneSeenAll`, `markClear`, `siteAssess`, `siteConfirmed`, `iglReads`, `soloMayWalk` | 150 (_probe, _probeLock) | реализована | — |
| M55 | Мозг CT | **340**: `ctBrain`, `ctPlantGuessOnly`, `ctSiteD`, `ctHeardToward`, `ctUnknownT`, `ctNearSite` | 340 | реализована (715 строк, одна функция) | — |
| M56 | Ранний пик CT, мид, второй на сайте, флаги про-лайнапов | **320**: `proLineups`, `proRollGroup`, `proGroupDone`, `proCovers`, `flankPost`, `secondOnSite`, `ctEarlyPeek`, `ctClutch`, `midCoverPick`, `midCoverPost`, `anchorPosOf`, `infoBehind`, `infoPoint`, `infoGo`, `infoNext`, `ctInfoCheck` | 320 | реализована | audit/scenarios5 (ct_early) |
| M57 | Эндгейм и клатч | **330**: `egWaitPartner`, `egCutPoint`, `endgameBrain`, `segPtDist`, `smokePushReason`, `sigFoeDead`, `enemyBeyondSmoke`, `smokeEdgeTick`, `ctLandPunish` | 330 | реализована | — |
| M58 | Роли и откат, ребаланс сайта, инфо-откат | **300**: `pRole`, `nadeRoleCost`, `tFallbackTick`, `rebalTarget`, `rebalLookOf`, `rebalSpot`, `siteRebalanceTick`, `infoFallbackTick` | 300 | реализована | — |
| M59 | Сейв | **180**: `pickSaveSpot`, `tSaveRoll`, `tSaveWant`, `tPlantChance`, `tSaveHold`, `pickSaveSpotT`, `saveCancelTrades`, `teamSaving`; **530**: `saveWorth`, `roundResetsGear` | 180 (_saveSpot — пишут 170,180,340,500,530) | реализована | audit/scenarios.js save_over_lineup (FAIL) |
| M60 | Ретейк | **180**: `pathLenTo`, `ctBombPos`, `computeApproaches`, `gTag`, `updateRetake`, `retakeEntryPick`, `retakeUtil`, `retakePost`, `retakeKitFor`, `retakeClear`, `retakeDefGo` | 180 (bomb.retake) | реализована | — |
| M70 | Память команды v166 (радар, LKP, коллы) | **190**: `commSend`, `resetTeamIntel`, `intelPush`, `lkpReset`, `lkpSet`, `lkpTick`, `lkpNear`, `teamInfoTick`, `intelEstimate`, `intelDeathsNear`, `intelDeath`, `intelCallLog` | 190 (teamIntel) | реализована | audit/scenarios.js team_lkp_without_voice — тест сломан (LKP не определена) |
| M71 | Размен (trade) — окно и тревога | **190**: `tradeStart`, `tradeAlertSet`, `tradeGoing`, `tradeAlert`, `tradeEnd` | 190 (_tradeLock/_tradeUntil) | реализована | — |
| M72 | Названия зон и коллы | **190**: `saveZoneNames`, `zoneById`, `zoneMainName`, `normZoneName`, `zoneAliases`, `zonesByName`, `zonePoint`, `zoneUserName`, `zoneLabel`, `zoneIdxOk`, `zoneIdxBuild`, `zoneIdAt`, `calloutName` | 190 | реализована | — |
| M73 | Тайминги «мог ли там уже быть враг» (reach) | **200**: `beliefBuild`, `bzDist`, `bzOf`, `beliefReset`, `reachFrom`, `reachMin`, `reachReset`, `reachOpen`, `reachPossible`, `reachStep`, `reachStepOne`, `beliefMassNear` | 200 | реализована | — |
| M74 | Знание бота о врагах: гипотезы | **210**: `noticeShooter`, `ignoredShooter`, `hearReal`, `knowGraph`, `navZoneBuild`, `zoneIdAt3`, `knowZoneAt`, `knowNearestSite`, `knowValue`, `knowEnemySpots`, `knowBuild`, `knowWindows`, `knowNorm`, `knowHyp`, `knowTrace`, `knowNewBelief`, `knowSpotBase`, `knowRoundStart`, `knowVision`, `knowHearing`, `knowSources` | 210 | реализована | audit/scenarios2 belief_* (часть FAIL — не разбиралось) |
| M75 | События знания | **220**: `knowCall`, `knowClearZone`, `knowApply`, `knowCompat`, `knowTrim`, `knowWindowsTick`, `knowLook`, `knowPlant`, `knowPlantShift`, `knowShiftPut`, `knowSiteShift`, `knowBombSeen`, `knowKill`, `setupRegions`, `setupRegionAt`, `knowSetupRead`, `knowTick`, `knowAgeP`, `knowAge`, `knowMeRevealed`, `knowSeenByFoe`, `knowSeenByAny`, `knowCorpseOnly`, `knowRetakeDrift`, `teamAgent`, `teamAgents`, `knowTeamLook`, `knowHypZoneId`, `knowHypZone`, `knowHypSpread`, `knowAvoidPeek`, `knowAvoidPeekNear` | 220 | реализована | — |
| M76 | Войс команды | **230**: `teamNew`, `teamOf`, `teamBot`, `teamRand`, `teamSec`, `teamSamePlace`, `teamNear`, `teamText`, `teamCovered`, `teamPropose`, `teamNotice`, `teamDeath`, `teamHeardDied`, `teamChannel`, `teamHeardToIntel`, `teamTick` | 230 (teamKnow) | реализована | audit/scenarios2 belief_said_in_voice (ok) |
| M77 | Карта команды belief | **240**: `beliefObserve`, `pmRegion`, `pmBook`, `pmNote`, `pmWeight`, `beliefKnowQ`, `beliefTick`, `beliefMass`, `beliefCount`; **260**: `beliefAsBot`, `beliefZoneKnown`, `beliefZoneKnownB` | 240/260 | реализована | audit/scenarios2 belief_radar_seen (FAIL), belief_heard_not_said (FAIL) — не разбиралось |
| M78 | Экономика соперника по виденному | **520**: `ecoKnowReset`, `ecoKnowRow`, `ecoKnowSeeTick`, `ecoKnowKill`, `enemyEcoGuess` | 520 | реализована | — |
| M80 | Арбитр взгляда (LOOK_LEVEL) | **270**: `lookArbiter`, `lookAngleCand`, `lookAssigned`, `lookKnowCands`, `lookKnowPt`, `lookKnowPath`, `lookMovePt`, `lookContactFresh` | 270 (lookReason, _lookLvl) | реализована | tools/tests/look_reasons_mark.js, face_shooter_mark.js (по снимку) |
| M81 | Делёж углов команды | **270**: `lookCands`, `lookCands0`, `lookPtFloor`, `mateOnLevel`, `lookMateAhead`, `knownWayLook`, `lookPlan`, `lookUrgent`, `slHold`, `slKey`, `slSub`, `slVal`, `slNew`, `lookRearThreat`, `smoothLookFilter` | 270 | реализована | — |
| M82 | Поворот (рука, ведение, фриз) | **275**: `lookFace`, `lookTurnBy`, `lookReset`, `lookTick`, `lookTrack`, `handQ`, `handTurn`, `freezePick`, `freezeLookTick` | 275 (facing — enforce) | реализована | — |
| M83 | Пики до контакта и углы | **250**: `smokeEdge`, `lookOnMate`, `openDirLook`, `holdRelevant`, `aheadCorner`, `pieAllowed`, `pieBusy`, `prePeekTick`, `prePeekDecide`, `exposedShiftTick`, `appearFrom`, `appearFromCalc`, `flatWallAhead`, `openDirNear`, `cornerLook`, `cornerLook0`, `openLook` | 250 (_pie, _ppWaitUntil) | реализована | — |
| M84 | Угрозы, входы, тыл | **260**: `freshThreatNear`, `enemySpawnDist`, `uncheckedW`, `mateWatches`, `isRearZone`, `enemywardLook`, `appearPoint`, `proLookAt`, `bzPortalPt`, `bzPortals`, `portalWatched`, `bzWalk`, `nbrThreat`, `openToward`; **270**: `threatEntrances` | 260/270 | реализована | — |
| M85 | Взгляд в прыжке и фильтр взгляда | **270**: `landLook`, `jumpLook`, `lookVisible`, `lookWallClose`, `lookFilter`, `lookHeading` | 270 | реализована | rebuild/scenarios.json mir_jump360 |
| M90 | Перестрелки: видимость пар и цель | **510**: `resolveEngagements`; **500**: `seenRecently` | 510 (_sawEnemy, holding) | реализована | audit/scenarios.js reaction_first_contact (FAIL — не разбиралось), scenarios2 *_target (FAIL) |
| M91 | Стрельба | **490**: `aimSigma`, `shotSpread`, `fireVAcc`, `awpNoscope`, `fireReady`, `saveShootOk`, `tryShoot`, `duelContext`; **480**: `sprayPat` | 490 | реализована | — |
| M92 | Режим боя (state) | **500**: `fightStateDo`, `fightState`, `fightReset`, `fightHoldOff`, `decideAction`, `leaveHold` | 500 (state — enforce) | реализована | — |
| M93 | Цикл перестрелки (пик/укрытие) | **470**: `peekQ`, `fightPathFree`, `fightMateAt`, `fightCover`, `fightSeen`, `fightBetter`, `fightBetterAway`, `fightClearSpot`, `fightShoulderPt`, `csDecel`, `csTicksTo`, `fcSwingGo`, `fightStrafe`, `fightRand`, `fightPush`, `fcWhy`, `fcEnd`, `fightCycleTick` | 470 (_fc) | реализована | — |
| M94 | Оценка размена (дуэль) | **470**: `duelHits`, `duelTTK`, `duelBalance`, `duelOdds`, `duelEval` | 470 | реализована | — |
| M95 | После фрага | **500**: `postKillDecide`, `afterKillMove`, `killMoveCover`, `afterKillReact`, `shiftHold`, `findCover` | 500 | реализована | — |
| M96 | Укрытия и перезарядка | **470**: `exposedTo`, `spotSeen`, `coverThreats`, `coverSafe`, `coverPick`, `coverZ`, `rlSeen`, `coverForReload`; **480**: `rlFracOf`, `updateReload` | 470/480 (reloadUntil, _reloading — 5 файлов) | реализована | — |
| M97 | Мало HP, безопасная ротация, опасное место | **470**: `pathDanger`, `densify`, `safeRotate`, `ninjaOk`, `lowHpBack`, `STEP_HEAR_R`, `dangerWalk` | 470 | реализована | — |
| M98 | Дабл-пик, фланг, засада | **480**: `flankSpot`, `flankClaim`, `flankAssist`, `assistEdgeSpot`, `assistPeek`, `ambSeenBy`, `ambAt`, `ambGoalSite`, `ambFoes`, `ambPassing`, `ambOn`, `ambushHoldFire`, `ambEnd`, `ambushStartBack`, `ambushTick` | 480 | реализована | — |
| M99 | Реакция на контакт (без видимого врага) | **350**: `contactInfo`, `contactCritical`, `spotTaken`, `contactMateFight`, `contactTick` | 350 (_contact) | реализована | — |

## Зависимости (кто от кого зависит по данным инвентаря)

Полные списки — в `_MECHANICS_DEPS.md`; здесь только счёт, чтобы видеть хабы.

| ID | зависит от её результата | влияет на неё |
|---|---|---|
| M00 | 10 | 10 |
| M01 | 10 | 1 |
| M02 | 7 | 3 |
| M03 | 8 | 3 |
| M04 | 1 | 1 |
| M05 | 10 | 5 |
| M06 | 1 | 1 |
| M07 | 10 | 1 |
| M08 | 1 | 5 |
| M10 | 10 | 6 |
| M100 | 2 | 10 |
| M101 | 10 | 10 |
| M102 | 10 | 7 |
| M103 | 10 | 10 |
| M104 | 1 | 4 |
| M11 | 2 | 10 |
| M110 | 8 | 10 |
| M111 | 8 | 10 |
| M112 | 10 | 10 |
| M113 | 10 | 10 |
| M114 | 10 | 6 |
| M115 | 1 | 4 |
| M116 | 10 | 10 |
| M117 | 10 | 10 |
| M118 | 10 | 10 |
| M119 | 1 | 10 |
| M12 | 1 | 3 |
| M120 | 1 | 10 |
| M121 | 10 | 10 |
| M122 | 1 | 7 |
| M13 | 4 | 10 |
| M130 | 10 | 10 |
| M131 | 10 | 10 |
| M132 | 10 | 10 |
| M133 | 10 | 10 |
| M134 | 2 | 10 |
| M135 | 1 | 3 |
| M14 | 10 | 10 |
| M140 | 1 | 10 |
| M141 | 10 | 10 |
| M142 | 10 | 10 |
| M143 | 10 | 1 |
| M146 | 1 | 1 |
| M15 | 6 | 10 |
| M16 | 1 | 10 |
| M17 | 1 | 3 |
| M18 | 4 | 2 |
| M19 | 10 | 10 |
| M20 | 10 | 10 |
| M21 | 10 | 8 |
| M22 | 2 | 10 |
| M23 | 7 | 10 |
| M24 | 2 | 10 |
| M25 | 1 | 3 |
| M30 | 10 | 10 |
| M31 | 1 | 1 |
| M32 | 1 | 10 |
| M33 | 10 | 10 |
| M34 | 1 | 10 |
| M35 | 1 | 9 |
| M36 | 9 | 10 |
| M37 | 1 | 3 |
| M38 | 1 | 4 |
| M39 | 1 | 10 |
| M40 | 3 | 10 |
| M41 | 10 | 10 |
| M42 | 10 | 10 |
| M43 | 2 | 10 |
| M44 | 10 | 10 |
| M45 | 5 | 1 |
| M50 | 10 | 10 |
| M51 | 3 | 10 |
| M52 | 10 | 10 |
| M53 | 10 | 10 |
| M54 | 8 | 10 |
| M55 | 10 | 10 |
| M56 | 10 | 10 |
| M57 | 10 | 10 |
| M58 | 1 | 10 |
| M59 | 7 | 10 |
| M60 | 10 | 10 |
| M70 | 10 | 10 |
| M71 | 1 | 3 |
| M72 | 1 | 6 |
| M73 | 10 | 10 |
| M74 | 5 | 10 |
| M75 | 10 | 10 |
| M76 | 10 | 10 |
| M77 | 10 | 10 |
| M78 | 1 | 1 |
| M80 | 4 | 10 |
| M81 | 7 | 10 |
| M82 | 7 | 10 |
| M83 | 2 | 10 |
| M84 | 10 | 10 |
| M85 | 3 | 10 |
| M90 | 10 | 10 |
| M91 | 10 | 10 |
| M92 | 8 | 10 |
| M93 | 10 | 10 |
| M94 | 1 | 10 |
| M95 | 10 | 10 |
| M96 | 9 | 10 |
| M97 | 1 | 10 |
| M98 | 10 | 10 |
| M99 | 10 | 10 |
