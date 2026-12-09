# Кто пишет поля бота (генерируется: `tools/rebuild/gen_maps.js`, статический разбор кода)

Запись — присваивание `бот.поле = …` / `++` в функции (файл — номер); то же имя у другого объекта (бомба, редактор, смок выхода) — отдельно. Хозяин — по CLAUDE.md §7; у полей без хозяина его пока нет (назначит перенос каналов).
Живой ловец (кто пишет во время матча, со стеком) — `tools/measure/engine/field_watch.js`.

| поле | мест | функций | из них хозяин |
|---|---|---|---|
| `facing` | 11 | 7 | `lookFace · turn`, `lookTurnBy · turn`, `lookReset · turn`, `lookTick · turn`, `lookTrack · turn`, `handTurn · turn`, `freezeLookTick · turn` |
| `walking` | 4 | 4 | `moveWalk · move`, `moveWalkTick · move`, `moveSpeedTick · move`, `stepBot · tick-step` |
| `curSpeed` | 13 | 5 | `jumpFaceWait · levels`, `ladderTick · levels`, `moveSpeed · move`, `moveSpeedTick · move`, `stepBot · tick-step` |
| `post` | 3 | 3 | `setPostDo · task`, `clearPostDo · task`, `placeResetPost · task` |
| `_task` | 4 | 4 | `routeTick · task`, `setPostDo · task`, `clearPostDo · task`, `placeResetTask · task` |
| `_reposUntil` | 1 | 1 | `taskKeep · task` |
| `_waitPopUntil` | 1 | 1 | `moveWaitPop · move` |
| `_avoidPeekUntil` | 1 | 1 | `knowAvoidPeek · events` |
| `_tradeUntil` | 2 | 2 | `tradeAlertSet · intel`, `tradeEnd · intel` |
| `_tradeLock` | 1 | 1 | `tradeEnd · intel` |
| `state` | 2 | 2 | `fightStateDo · fight-state`, `fightReset · fight-state` |
| `nadeTask` | 11 | 8 | `(верх файла) · smoke`, `nadeAskFlash · plan`, `exuReassign · exec-sync`, `assignNadeDo · throw-checks`, `nadeQueueNext · throw-checks`, `lineupTick · lineups`, `nadeTaskEnd · decide`, `resetNades · decide` |
| `holding` | 5 | 4 | `fightReset · fight-state`, `fightHoldOff · fight-state`, `leaveHold · fight-state`, `engDecide · engagements` |
| `crouching` | 1 | 1 | `placeStance · task` |
| `path` | 11 | 7 | `fireRepath · levels`, `ladderTick · levels`, `navFollowFloor · levels`, `movePath · move`, `moveSpeedTick · move`, `navSnap · tick`, `stepBot · tick-step` |
| `phase` | 1 | 1 | `tPhaseSet · igl` |
| `lookReason` | 2 | 2 | `lookReasonSet · look-arbiter`, `lookApply · look-arbiter` |
| `_lookLvl` | 3 | 2 | `lookReasonSet · look-arbiter`, `lookApply · look-arbiter` |
| `heardSound` | 3 | 2 | `knowHear · knowledge`, `knowSound · knowledge` |
| `lastIntel` | 1 | 1 | `knowIntel · knowledge` |
| `planting` | 6 | 3 | `bombActReset · bomb`, `resetBomb · bomb`, `bombTick · bomb` |
| `defusing` | 5 | 3 | `bombActReset · bomb`, `resetBomb · bomb`, `bombTick · bomb` |
| `_route` | 6 | 4 | `startRoute · task`, `routeTick · task`, `routeDrop · task`, `setPostDo · task` |
| `_routeDone` | 3 | 2 | `routeTick · task`, `routeDrop · task` |
| `baseX` | 17 | 9 | `ladderTick · levels`, `resetRound · round`, `movePlace · move`, `navSnap · tick`, `stepBot · tick-step`, `warmSpawn · modes`, `warmTick · modes`, `sbPlace · modes`, `dvPlace · modes` |
| `baseY` | 17 | 9 | `ladderTick · levels`, `resetRound · round`, `movePlace · move`, `navSnap · tick`, `stepBot · tick-step`, `warmSpawn · modes`, `warmTick · modes`, `sbPlace · modes`, `dvPlace · modes` |
| `pathIdx` | 20 | 8 | `fireRepath · levels`, `ladderTick · levels`, `navFollowFloor · levels`, `movePath · move`, `movePathIdx · move`, `moveSpeedTick · move`, `navSnap · tick`, `stepBot · tick-step` |
| `_aimFix` | 1 | 1 | `lookSetAimFix · turn` |
| `_ammoFor` | 1 | 1 | `reloadSetAmmoFor · assist` |
| `_area` | 1 | 1 | `navSetArea · levels` |
| `_blind` | 1 | 1 | `soundSetBlind · sound` |
| `_blindBy` | 1 | 1 | `damageSetBlindBy · damage` |
| `_boost` | 1 | 1 | `jumpSetBoost · tick-jump` |
| `_climb` | 1 | 1 | `navSetClimb · levels` |
| `_contact` | 1 | 1 | `contactSetContact · contact` |
| `_covLog` | 1 | 1 | `fightSetCovLog · fight` |
| `_covT` | 1 | 1 | `fightSetCovT · fight` |
| `_detour` | 1 | 1 | `taskSetDetour · task` |
| `_dmgBy` | 1 | 1 | `damageSetDmgBy · damage` |
| `_drawUntil` | 1 | 1 | `equipmentSetDrawUntil · items` |
| `_egC` | 1 | 1 | `huntSetEgC · endgame` |
| `_fall` | 1 | 1 | `navSetFall · levels` |
| `_fc` | 1 | 1 | `fightSetFc · fight` |
| `_fillLock` | 1 | 1 | `taskSetFillLock · task` |
| `_fireExit` | 1 | 1 | `moveSetFireExit · move` |
| `_fireExitFire` | 1 | 1 | `moveSetFireExitFire · move` |
| `_fireIn` | 1 | 1 | `damageSetFireIn · damage` |
| `_flee` | 1 | 1 | `bombSetFlee · bomb` |
| `_heDone` | 2 | 2 | `nadeSetHeDone · self` |
| `_hold` | 1 | 1 | `moveSetHold · tick-step` |
| `_holdLog` | 1 | 1 | `holdSetHoldLog · ct-early` |
| `_huntArrive` | 1 | 1 | `huntSetHuntArrive · brain-t-postplant` |
| `_huntIdx` | 1 | 1 | `huntSetHuntIdx · brain-t-postplant` |
| `_jc` | 1 | 1 | `jumpSetJc · tick-jump` |
| `_jump` | 1 | 1 | `jumpSetJump · tick-jump` |
| `_knife` | 1 | 1 | `equipmentSetKnife · items` |
| `_landAt` | 1 | 1 | `navSetLandAt · levels` |
| `_lkC` | 1 | 1 | `lookSetLkC · look` |
| `_lkPt` | 1 | 1 | `lookSetLkPt · look` |
| `_lkTop` | 1 | 1 | `lookSetLkTop · look` |
| `_lkZ` | 1 | 1 | `lookSetLkZ · look` |
| `_lurkArr` | 1 | 1 | `lurkSetLurkArr · lurker` |
| `_lurkIdx` | 1 | 1 | `lurkSetLurkIdx · lurker` |
| `_lurkPh` | 1 | 1 | `lurkSetLurkPh · lurker` |
| `_mistakes` | 1 | 1 | `setupSetMistakes · ct-setup` |
| `_nadeNo` | 1 | 1 | `nadeSetNadeNo · throw-checks` |
| `_nadeT` | 1 | 1 | `nadeSetNadeT · throw-checks` |
| `_nearestEnemyBot` | 1 | 1 | `engagementSetNearestEnemyBot · engagements` |
| `_offNav` | 1 | 1 | `moveSetOffNav · tick-step` |
| `_onPistol` | 1 | 1 | `soundSetOnPistol · sound` |
| `_probe` | 1 | 1 | `lurkSetProbe · lurker` |
| `_probeLock` | 1 | 1 | `taskSetProbeLock · task` |
| `_reloading` | 1 | 1 | `reloadSetReloading · assist` |
| `_roamSoundHandled` | 1 | 1 | `roamSetRoamSoundHandled · fov` |
| `_roamSoundLockUntil` | 1 | 1 | `roamSetRoamSoundLockUntil · fov` |
| `_saveSpot` | 1 | 1 | `retakeSetSaveSpot · save-retake` |
| `_sawEnemy` | 1 | 1 | `engagementSetSawEnemy · engagements` |
| `_secAmmo` | 1 | 1 | `equipmentSetSecAmmo · items` |
| `_stabT` | 1 | 1 | `knifeSetStabT · assist` |
| `_stageInfo` | 1 | 1 | `stageSetStageInfo · igl` |
| `_stopPlantUntil` | 1 | 1 | `bombSetStopPlantUntil · bomb` |
| `_stopWhy` | 1 | 1 | `moveSetStopWhy · move` |
| `_ts` | 1 | 1 | `engagementSetTs · engagements` |
| `_unstickT` | 1 | 1 | `moveSetUnstickT · tick-step` |
| `alive` | 4 | 4 | `damageSetAlive · damage` |
| `ammo` | 1 | 1 | `shotSetAmmo · shoot` |
| `armor` | 1 | 1 | `damageSetArmor · damage` |
| `armorHp` | 1 | 1 | `damageSetArmorHp · damage` |
| `atPost` | 1 | 1 | `taskSetAtPost · task` |
| `blindUntil` | 1 | 1 | `damageSetBlindUntil · damage` |
| `burstCount` | 1 | 1 | `shotSetBurstCount · shoot` |
| `contactStreak` | 1 | 1 | `engagementSetContactStreak · engagements` |
| `deaths` | 1 | 1 | `damageSetDeaths · damage` |
| `decisionTick` | 1 | 1 | `engagementSetDecisionTick · engagements` |
| `forcedRetreat` | 1 | 1 | `engagementSetForcedRetreat · engagements` |
| `heading` | 1 | 1 | `moveSetHeading · tick-step` |
| `helmet` | 2 | 2 | `damageSetHelmet · damage` |
| `holdSinceTick` | 1 | 1 | `engagementSetHoldSinceTick · engagements` |
| `hp` | 1 | 1 | `damageSetHp · damage` |
| `kills` | 1 | 1 | `damageSetKills · damage` |
| `kit` | 3 | 2 | `equipmentSetKit · items` |
| `lastShotTick` | 1 | 1 | `shotSetLastShotTick · shoot` |
| `lastStepTick` | 1 | 1 | `moveSetLastStepTick · tick-step` |
| `lookTarget` | 1 | 1 | `lookSetLookTarget · turn` |
| `money` | 1 | 1 | `economySetMoney · economy` |
| `nadeQueue` | 1 | 1 | `nadeSetNadeQueue · decide` |
| `nades` | 1 | 1 | `nadeSetNades · throw-checks` |
| `nextShotTick` | 1 | 1 | `shotSetNextShotTick · shoot` |
| `onStairs` | 1 | 1 | `moveSetOnStairs · tick-step` |
| `pickTick` | 1 | 1 | `engagementSetPickTick · engagements` |
| `primary` | 1 | 1 | `equipmentSetPrimary · items` |
| `reloadUntil` | 1 | 1 | `reloadSetReloadUntil · assist` |
| `retakeRole` | 1 | 1 | `retakeSetRetakeRole · save-retake` |
| `roamCheckStart` | 1 | 1 | `roamSetRoamCheckStart · fov` |
| `roamCheckUntil` | 1 | 1 | `roamSetRoamCheckUntil · fov` |
| `roamChecking` | 1 | 1 | `roamSetRoamChecking · fov` |
| `roamIdx` | 1 | 1 | `roamSetRoamIdx · fov` |
| `roamLookPt` | 1 | 1 | `roamSetRoamLookPt · fov` |
| `roamPrevPt` | 1 | 1 | `roamSetRoamPrevPt · fov` |
| `roamTarget` | 1 | 1 | `roamSetRoamTarget · fov` |
| `roundDmg` | 1 | 1 | `damageSetRoundDmg · damage` |
| `roundKills` | 1 | 1 | `damageSetRoundKills · damage` |
| `secondary` | 1 | 1 | `equipmentSetSecondary · items` |
| `setupLook` | 1 | 1 | `taskSetSetupLook · task` |
| `stateSince` | 1 | 1 | `engagementSetStateSince · engagements` |
| `stuckTicks` | 1 | 1 | `moveSetStuckTicks · tick-step` |
| `throwUntil` | 1 | 1 | `nadeSetThrowUntil · throw-checks` |
| `weapon` | 1 | 1 | `equipmentSetWeapon · items` |
| `x` | 1 | 1 | `moveSetX · move` |
| `y` | 1 | 1 | `moveSetY · move` |
| `z` | 1 | 1 | `navSetZ · levels` |

## `facing`

- **хозяин** `handTurn · turn` — 3 (стр. 219, 226, 229)
- **хозяин** `lookTick · turn` — 2 (стр. 156, 171)
- **хозяин** `freezeLookTick · turn` — 2 (стр. 261, 277)
- **хозяин** `lookFace · turn` — 1 (стр. 9)
- **хозяин** `lookTurnBy · turn` — 1 (стр. 10)
- **хозяин** `lookReset · turn` — 1 (стр. 11)
- **хозяин** `lookTrack · turn` — 1 (стр. 196)

## `walking`

- **хозяин** `moveWalk · move` — 1 (стр. 38)
- **хозяин** `moveWalkTick · move` — 1 (стр. 124)
- **хозяин** `moveSpeedTick · move` — 1 (стр. 189)
- **хозяин** `stepBot · tick-step` — 1 (стр. 313)

## `curSpeed`

- **хозяин** `moveSpeedTick · move` — 5 (стр. 222, 224, 229, 230, 231)
- **хозяин** `stepBot · tick-step` — 5 (стр. 105, 135, 276, 291, 313)
- **хозяин** `jumpFaceWait · levels` — 1 (стр. 114)
- **хозяин** `ladderTick · levels` — 1 (стр. 287)
- **хозяин** `moveSpeed · move` — 1 (стр. 37)

## `post`

- **хозяин** `setPostDo · task` — 1 (стр. 462)
- **хозяин** `clearPostDo · task` — 1 (стр. 514)
- **хозяин** `placeResetPost · task` — 1 (стр. 523)

не бот (то же имя у другого объекта — в проверку владения не идёт): `labChapters · lab-chapters` (48 W)

## `_task`

- **хозяин** `routeTick · task` — 1 (стр. 66)
- **хозяин** `setPostDo · task` — 1 (стр. 409)
- **хозяин** `clearPostDo · task` — 1 (стр. 514)
- **хозяин** `placeResetTask · task` — 1 (стр. 524)

## `_reposUntil`

- **хозяин** `taskKeep · task` — 1 (стр. 261)

## `_waitPopUntil`

- **хозяин** `moveWaitPop · move` — 1 (стр. 24)

## `_avoidPeekUntil`

- **хозяин** `knowAvoidPeek · events` — 1 (стр. 514)

## `_tradeUntil`

- **хозяин** `tradeAlertSet · intel` — 1 (стр. 423)
- **хозяин** `tradeEnd · intel` — 1 (стр. 426)

не бот (то же имя у другого объекта — в проверку владения не идёт): `tradeStart · intel` (422 o)

## `_tradeLock`

- **хозяин** `tradeEnd · intel` — 1 (стр. 426)

не бот (то же имя у другого объекта — в проверку владения не идёт): `tradeStart · intel` (422 o)

## `state`

- **хозяин** `fightStateDo · fight-state` — 1 (стр. 4)
- **хозяин** `fightReset · fight-state` — 1 (стр. 13)

не бот (то же имя у другого объекта — в проверку владения не идёт): `dropBomb · bomb` (116 bomb), `bombTick · bomb` (289 bomb; 336 bomb; 366 bomb), `exuThrown · exec-sync` (70 it), `exuLanded · exec-sync` (82 it), `exuFail · exec-sync` (86 it), `exuReassign · exec-sync` (138 it), `exuTick · exec-sync` (160 it; 162 it; 166 it), `bombPassTick · sound` (125 bomb), `checkRoundEnd · round` (144 bomb), `dvTick · modes` (194 bomb; 195 bomb), `mapEdQueueSave · map-walls` (66 S; 67 S), `mapEdSaveNow · map-walls` (74 S; 81 S; 82 S)

## `nadeTask`

- **хозяин** `exuReassign · exec-sync` — 3 (стр. 128, 132, 133)
- **хозяин** `nadeQueueNext · throw-checks` — 2 (стр. 128, 130)
- **хозяин** `(верх файла) · smoke` — 1 (стр. 107)
- **хозяин** `nadeAskFlash · plan` — 1 (стр. 261)
- **хозяин** `assignNadeDo · throw-checks` — 1 (стр. 85)
- **хозяин** `lineupTick · lineups` — 1 (стр. 354)
- **хозяин** `nadeTaskEnd · decide` — 1 (стр. 308)
- **хозяин** `resetNades · decide` — 1 (стр. 317)

не бот (то же имя у другого объекта — в проверку владения не идёт): `execPlanBuild · plan` (405 pickB), `naiPickAndAssign · plan` (453 cand), `lineupTick · lineups` (288 solo)

## `holding`

- **хозяин** `engDecide · engagements` — 2 (стр. 145, 166)
- **хозяин** `fightReset · fight-state` — 1 (стр. 13)
- **хозяин** `fightHoldOff · fight-state` — 1 (стр. 14)
- **хозяин** `leaveHold · fight-state` — 1 (стр. 189)

не бот (то же имя у другого объекта — в проверку владения не идёт): `rpEnd · replay` (280 RP), `rpHold · replay` (287 RP)

## `crouching`

- **хозяин** `placeStance · task` — 1 (стр. 522)

## `path`

- **хозяин** `stepBot · tick-step` — 3 (стр. 291, 468, 485)
- **хозяин** `navFollowFloor · levels` — 2 (стр. 487, 526)
- **хозяин** `moveSpeedTick · move` — 2 (стр. 181, 188)
- **хозяин** `fireRepath · levels` — 1 (стр. 30)
- **хозяин** `ladderTick · levels` — 1 (стр. 288)
- **хозяин** `movePath · move` — 1 (стр. 26)
- **хозяин** `navSnap · tick` — 1 (стр. 69)

не бот (то же имя у другого объекта — в проверку владения не идёт): `hgtCache · map-heights` (16 HGT_C)

## `phase`

- **хозяин** `tPhaseSet · igl` — 1 (стр. 27)

## `lookReason`

- **хозяин** `lookReasonSet · look-arbiter` — 1 (стр. 201)
- **хозяин** `lookApply · look-arbiter` — 1 (стр. 203)

## `_lookLvl`

- **хозяин** `lookReasonSet · look-arbiter` — 2 (стр. 201, 201)
- **хозяин** `lookApply · look-arbiter` — 1 (стр. 203)

## `heardSound`

- **хозяин** `knowSound · knowledge` — 2 (стр. 122, 135)
- **хозяин** `knowHear · knowledge` — 1 (стр. 117)

## `lastIntel`

- **хозяин** `knowIntel · knowledge` — 1 (стр. 142)

## `planting`

- **хозяин** `bombTick · bomb` — 4 (стр. 274, 282, 288, 302)
- **хозяин** `bombActReset · bomb` — 1 (стр. 19)
- **хозяин** `resetBomb · bomb` — 1 (стр. 104)

## `defusing`

- **хозяин** `bombTick · bomb` — 3 (стр. 364, 366, 406)
- **хозяин** `bombActReset · bomb` — 1 (стр. 19)
- **хозяин** `resetBomb · bomb` — 1 (стр. 104)

## `_route`

- **хозяин** `routeTick · task` — 2 (стр. 58, 65)
- **хозяин** `routeDrop · task` — 2 (стр. 259, 260)
- **хозяин** `startRoute · task` — 1 (стр. 52)
- **хозяин** `setPostDo · task` — 1 (стр. 373)

## `_routeDone`

- **хозяин** `routeDrop · task` — 2 (стр. 259, 260)
- **хозяин** `routeTick · task` — 1 (стр. 65)

## `baseX`

- **хозяин** `stepBot · tick-step` — 6 (стр. 315, 316, 334, 348, 383, 467)
- **хозяин** `ladderTick · levels` — 3 (стр. 278, 282, 286)
- **хозяин** `warmTick · modes` — 2 (стр. 104, 107)
- **хозяин** `resetRound · round` — 1 (стр. 253)
- **хозяин** `movePlace · move` — 1 (стр. 23)
- **хозяин** `navSnap · tick` — 1 (стр. 69)
- **хозяин** `warmSpawn · modes` — 1 (стр. 34)
- **хозяин** `sbPlace · modes` — 1 (стр. 138)
- **хозяин** `dvPlace · modes` — 1 (стр. 201)

## `baseY`

- **хозяин** `stepBot · tick-step` — 6 (стр. 315, 316, 338, 348, 383, 467)
- **хозяин** `ladderTick · levels` — 3 (стр. 278, 282, 286)
- **хозяин** `warmTick · modes` — 2 (стр. 104, 107)
- **хозяин** `resetRound · round` — 1 (стр. 253)
- **хозяин** `movePlace · move` — 1 (стр. 23)
- **хозяин** `navSnap · tick` — 1 (стр. 69)
- **хозяин** `warmSpawn · modes` — 1 (стр. 34)
- **хозяин** `sbPlace · modes` — 1 (стр. 138)
- **хозяин** `dvPlace · modes` — 1 (стр. 201)

## `pathIdx`

- **хозяин** `stepBot · tick-step` — 7 (стр. 216, 291, 309, 316, 384, 468, 485)
- **хозяин** `ladderTick · levels` — 5 (стр. 288, 304, 313, 340, 378)
- **хозяин** `navFollowFloor · levels` — 2 (стр. 487, 526)
- **хозяин** `moveSpeedTick · move` — 2 (стр. 181, 188)
- **хозяин** `fireRepath · levels` — 1 (стр. 30)
- **хозяин** `movePath · move` — 1 (стр. 26)
- **хозяин** `movePathIdx · move` — 1 (стр. 36)
- **хозяин** `navSnap · tick` — 1 (стр. 69)

## `_aimFix`

- **хозяин** `lookSetAimFix · turn` — 1 (стр. 283)

## `_ammoFor`

- **хозяин** `reloadSetAmmoFor · assist` — 1 (стр. 351)

## `_area`

- **хозяин** `navSetArea · levels` — 1 (стр. 702)

## `_blind`

- **хозяин** `soundSetBlind · sound` — 1 (стр. 269)

## `_blindBy`

- **хозяин** `damageSetBlindBy · damage` — 1 (стр. 302)

## `_boost`

- **хозяин** `jumpSetBoost · tick-jump` — 1 (стр. 162)

## `_climb`

- **хозяин** `navSetClimb · levels` — 1 (стр. 704)

## `_contact`

- **хозяин** `contactSetContact · contact` — 1 (стр. 458)

## `_covLog`

- **хозяин** `fightSetCovLog · fight` — 1 (стр. 692)

## `_covT`

- **хозяин** `fightSetCovT · fight` — 1 (стр. 693)

## `_detour`

- **хозяин** `taskSetDetour · task` — 1 (стр. 568)

## `_dmgBy`

- **хозяин** `damageSetDmgBy · damage` — 1 (стр. 303)

## `_drawUntil`

- **хозяин** `equipmentSetDrawUntil · items` — 1 (стр. 374)

## `_egC`

- **хозяин** `huntSetEgC · endgame` — 1 (стр. 323)

## `_fall`

- **хозяин** `navSetFall · levels` — 1 (стр. 705)

## `_fc`

- **хозяин** `fightSetFc · fight` — 1 (стр. 694)

## `_fillLock`

- **хозяин** `taskSetFillLock · task` — 1 (стр. 569)

## `_fireExit`

- **хозяин** `moveSetFireExit · move` — 1 (стр. 238)

## `_fireExitFire`

- **хозяин** `moveSetFireExitFire · move` — 1 (стр. 239)

## `_fireIn`

- **хозяин** `damageSetFireIn · damage` — 1 (стр. 304)

## `_flee`

- **хозяин** `bombSetFlee · bomb` — 1 (стр. 418)

## `_heDone`

- `smokeHeTick · smoke-react` — 1 (стр. 210)
- **хозяин** `nadeSetHeDone · self` — 1 (стр. 303)

## `_hold`

- **хозяин** `moveSetHold · tick-step` — 1 (стр. 521)

## `_holdLog`

- **хозяин** `holdSetHoldLog · ct-early` — 1 (стр. 459)

## `_huntArrive`

- **хозяин** `huntSetHuntArrive · brain-t-postplant` — 1 (стр. 200)

## `_huntIdx`

- **хозяин** `huntSetHuntIdx · brain-t-postplant` — 1 (стр. 201)

## `_jc`

- **хозяин** `jumpSetJc · tick-jump` — 1 (стр. 163)

## `_jump`

- **хозяин** `jumpSetJump · tick-jump` — 1 (стр. 167)

## `_knife`

- **хозяин** `equipmentSetKnife · items` — 1 (стр. 376)

## `_landAt`

- **хозяин** `navSetLandAt · levels` — 1 (стр. 706)

## `_lkC`

- **хозяин** `lookSetLkC · look` — 1 (стр. 577)

## `_lkPt`

- **хозяин** `lookSetLkPt · look` — 1 (стр. 578)

## `_lkTop`

- **хозяин** `lookSetLkTop · look` — 1 (стр. 579)

## `_lkZ`

- **хозяин** `lookSetLkZ · look` — 1 (стр. 580)

## `_lurkArr`

- **хозяин** `lurkSetLurkArr · lurker` — 1 (стр. 430)

## `_lurkIdx`

- **хозяин** `lurkSetLurkIdx · lurker` — 1 (стр. 431)

## `_lurkPh`

- **хозяин** `lurkSetLurkPh · lurker` — 1 (стр. 432)

## `_mistakes`

- **хозяин** `setupSetMistakes · ct-setup` — 1 (стр. 563)

## `_nadeNo`

- **хозяин** `nadeSetNadeNo · throw-checks` — 1 (стр. 398)

## `_nadeT`

- **хозяин** `nadeSetNadeT · throw-checks` — 1 (стр. 399)

## `_nearestEnemyBot`

- **хозяин** `engagementSetNearestEnemyBot · engagements` — 1 (стр. 295)

## `_offNav`

- **хозяин** `moveSetOffNav · tick-step` — 1 (стр. 522)

## `_onPistol`

- **хозяин** `soundSetOnPistol · sound` — 1 (стр. 271)

## `_probe`

- **хозяин** `lurkSetProbe · lurker` — 1 (стр. 433)

## `_probeLock`

- **хозяин** `taskSetProbeLock · task` — 1 (стр. 570)

## `_reloading`

- **хозяин** `reloadSetReloading · assist` — 1 (стр. 352)

## `_roamSoundHandled`

- **хозяин** `roamSetRoamSoundHandled · fov` — 1 (стр. 89)

## `_roamSoundLockUntil`

- **хозяин** `roamSetRoamSoundLockUntil · fov` — 1 (стр. 90)

## `_saveSpot`

- **хозяин** `retakeSetSaveSpot · save-retake` — 1 (стр. 540)

## `_sawEnemy`

- **хозяин** `engagementSetSawEnemy · engagements` — 1 (стр. 296)

## `_secAmmo`

- **хозяин** `equipmentSetSecAmmo · items` — 1 (стр. 377)

## `_stabT`

- **хозяин** `knifeSetStabT · assist` — 1 (стр. 354)

## `_stageInfo`

- **хозяин** `stageSetStageInfo · igl` — 1 (стр. 292)

## `_stopPlantUntil`

- **хозяин** `bombSetStopPlantUntil · bomb` — 1 (стр. 419)

## `_stopWhy`

- **хозяин** `moveSetStopWhy · move` — 1 (стр. 241)

## `_ts`

- **хозяин** `engagementSetTs · engagements` — 1 (стр. 297)

## `_unstickT`

- **хозяин** `moveSetUnstickT · tick-step` — 1 (стр. 523)

## `alive`

- `knowRoundStart · knowledge` — 1 (стр. 357)
- `knowKill · events` — 1 (стр. 263)
- **хозяин** `damageSetAlive · damage` — 1 (стр. 313)
- `plCardUpdate · scoreboard` — 1 (стр. 428)

## `ammo`

- **хозяин** `shotSetAmmo · shoot` — 1 (стр. 495)

## `armor`

- **хозяин** `damageSetArmor · damage` — 1 (стр. 314)

## `armorHp`

- **хозяин** `damageSetArmorHp · damage` — 1 (стр. 315)

## `atPost`

- **хозяин** `taskSetAtPost · task` — 1 (стр. 571)

## `blindUntil`

- **хозяин** `damageSetBlindUntil · damage` — 1 (стр. 316)

## `burstCount`

- **хозяин** `shotSetBurstCount · shoot` — 1 (стр. 496)

## `contactStreak`

- **хозяин** `engagementSetContactStreak · engagements` — 1 (стр. 299)

## `deaths`

- **хозяин** `damageSetDeaths · damage` — 1 (стр. 317)

## `decisionTick`

- **хозяин** `engagementSetDecisionTick · engagements` — 1 (стр. 300)

## `forcedRetreat`

- **хозяин** `engagementSetForcedRetreat · engagements` — 1 (стр. 301)

## `heading`

- **хозяин** `moveSetHeading · tick-step` — 1 (стр. 524)

## `helmet`

- **хозяин** `damageSetHelmet · damage` — 1 (стр. 318)
- `buyFullKit · economy` — 1 (стр. 291)

## `holdSinceTick`

- **хозяин** `engagementSetHoldSinceTick · engagements` — 1 (стр. 302)

## `hp`

- **хозяин** `damageSetHp · damage` — 1 (стр. 319)

## `kills`

- **хозяин** `damageSetKills · damage` — 1 (стр. 320)

не бот (то же имя у другого объекта — в проверку владения не идёт): `hlKill · highlights` (22 H), `rpRecord · replay` (150 OBS_ST)

## `kit`

- `buyFullKit · economy` — 2 (стр. 271, 292)
- **хозяин** `equipmentSetKit · items` — 1 (стр. 378)

## `lastShotTick`

- **хозяин** `shotSetLastShotTick · shoot` — 1 (стр. 497)

## `lastStepTick`

- **хозяин** `moveSetLastStepTick · tick-step` — 1 (стр. 525)

## `lookTarget`

- **хозяин** `lookSetLookTarget · turn` — 1 (стр. 284)

## `money`

- **хозяин** `economySetMoney · economy` — 1 (стр. 469)

## `nadeQueue`

- **хозяин** `nadeSetNadeQueue · decide` — 1 (стр. 322)

## `nades`

- **хозяин** `nadeSetNades · throw-checks` — 1 (стр. 400)

## `nextShotTick`

- **хозяин** `shotSetNextShotTick · shoot` — 1 (стр. 498)

## `onStairs`

- **хозяин** `moveSetOnStairs · tick-step` — 1 (стр. 526)

## `pickTick`

- **хозяин** `engagementSetPickTick · engagements` — 1 (стр. 303)

## `primary`

- **хозяин** `equipmentSetPrimary · items` — 1 (стр. 379)

## `reloadUntil`

- **хозяин** `reloadSetReloadUntil · assist` — 1 (стр. 353)

## `retakeRole`

- **хозяин** `retakeSetRetakeRole · save-retake` — 1 (стр. 541)

## `roamCheckStart`

- **хозяин** `roamSetRoamCheckStart · fov` — 1 (стр. 92)

## `roamCheckUntil`

- **хозяин** `roamSetRoamCheckUntil · fov` — 1 (стр. 93)

## `roamChecking`

- **хозяин** `roamSetRoamChecking · fov` — 1 (стр. 91)

## `roamIdx`

- **хозяин** `roamSetRoamIdx · fov` — 1 (стр. 94)

## `roamLookPt`

- **хозяин** `roamSetRoamLookPt · fov` — 1 (стр. 95)

## `roamPrevPt`

- **хозяин** `roamSetRoamPrevPt · fov` — 1 (стр. 96)

## `roamTarget`

- **хозяин** `roamSetRoamTarget · fov` — 1 (стр. 97)

## `roundDmg`

- **хозяин** `damageSetRoundDmg · damage` — 1 (стр. 321)

## `roundKills`

- **хозяин** `damageSetRoundKills · damage` — 1 (стр. 322)

## `secondary`

- **хозяин** `equipmentSetSecondary · items` — 1 (стр. 380)

## `setupLook`

- **хозяин** `taskSetSetupLook · task` — 1 (стр. 572)

## `stateSince`

- **хозяин** `engagementSetStateSince · engagements` — 1 (стр. 304)

## `stuckTicks`

- **хозяин** `moveSetStuckTicks · tick-step` — 1 (стр. 527)

## `throwUntil`

- **хозяин** `nadeSetThrowUntil · throw-checks` — 1 (стр. 403)

## `weapon`

- **хозяин** `equipmentSetWeapon · items` — 1 (стр. 383)

## `x`

- **хозяин** `moveSetX · move` — 1 (стр. 242)

не бот (то же имя у другого объекта — в проверку владения не идёт): `applyZoneLayerToData · zones` (37 p), `resnapSpawns · zone-danger` (255 sp), `dropBomb · bomb` (116 bomb), `bombTick · bomb` (259 bomb; 289 bomb), `saveOppProfile · tactics` (130 o), `habitAdd · ct-setup` (552 c), `knowSources · knowledge` (424 q), `knowApply · events` (71 h), `knowKill · events` (283 B.hyps[0]), `knowRetakeDrift · events` (424 h), `infoGo · ct-early` (369 I), `endgameBrain · endgame` (85 ST), `contactTick · contact` (147 K), `exuScan · exec-sync` (54 it), `nadeSolve · throw` (45 r), `updateNadeTask1 · throw-checks` (297 t), `nadesTick · damage` (271 n), `bombPassTick · sound` (125 bomb), `dvTick · modes` (194 bomb), `(верх файла) · lineup-editor` (195 z.points[zsDrag]), `d3Corpse · view3d` (529 C), `(верх файла) · view3d-frame` (960 d), `rpDraw · replay-play` (31 P.cam), `tsCam · timeout` (230 P.cam)

## `y`

- **хозяин** `moveSetY · move` — 1 (стр. 243)

не бот (то же имя у другого объекта — в проверку владения не идёт): `applyZoneLayerToData · zones` (37 p), `resnapSpawns · zone-danger` (255 sp), `dropBomb · bomb` (116 bomb), `bombTick · bomb` (259 bomb; 289 bomb), `saveOppProfile · tactics` (130 o), `habitAdd · ct-setup` (552 c), `knowSources · knowledge` (424 q), `knowApply · events` (71 h), `knowRetakeDrift · events` (424 h), `infoGo · ct-early` (369 I), `endgameBrain · endgame` (85 ST), `contactTick · contact` (147 K), `exuScan · exec-sync` (54 it), `nadeSolve · throw` (45 r), `updateNadeTask1 · throw-checks` (297 t), `nadesTick · damage` (271 n), `bombPassTick · sound` (125 bomb), `dvTick · modes` (194 bomb), `(верх файла) · lineup-editor` (195 z.points[zsDrag]), `(верх файла) · view3d-frame` (960 d), `rpDraw · replay-play` (31 P.cam), `tsCam · timeout` (230 P.cam)

## `z`

- **хозяин** `navSetZ · levels` — 1 (стр. 707)

не бот (то же имя у другого объекта — в проверку владения не идёт): `applyNavTransform · zones` (241 q), `bombTick · bomb` (289 bomb), `hurtReactTick · contact` (424 q), `teamNadePlan · plan` (90 w), `nadesTick · damage` (271 n)
