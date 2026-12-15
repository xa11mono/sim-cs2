# Кто пишет поля бота (генерируется: `tools/rebuild/gen_maps.js`, статический разбор кода)

Запись — присваивание `бот.поле = …` / `++` в функции (файл — номер); то же имя у другого объекта (бомба, редактор, смок выхода) — отдельно. Хозяин — по CLAUDE.md §7; у полей без хозяина его пока нет (назначит перенос каналов).
Живой ловец (кто пишет во время матча, со стеком) — `tools/measure/engine/field_watch.js`.

| поле | мест | функций | из них хозяин |
|---|---|---|---|
| `facing` | 2 | 2 | `faceWrite · turn`, `lookReset · turn` |
| `walking` | 4 | 4 | `moveWalk · move`, `moveWalkTick · move`, `moveSpeedTick · move`, `stepBot · tick-step` |
| `curSpeed` | 12 | 4 | `ladderTick · levels`, `moveSpeed · move`, `moveSpeedTick · move`, `stepBot · tick-step` |
| `post` | 5 | 5 | `setPostDo · task`, `clearPostDo · task`, `clearPostSoft · task`, `taskYieldRevert · task`, `placeResetPost · task` |
| `_task` | 7 | 7 | `routeTick · task`, `setPostDo · task`, `clearPostDo · task`, `clearPostSoft · task`, `taskYieldSoft · task`, `taskYieldRevert · task`, `placeResetTask · task` |
| `_reposUntil` | 0 | 0 | — |
| `_waitPopUntil` | 1 | 1 | `moveWaitPop · move` |
| `_avoidPeekUntil` | 0 | 0 | — |
| `_tradeUntil` | 0 | 0 | — |
| `_tradeLock` | 1 | 1 | `tradeEnd · intel` |
| `state` | 2 | 2 | `fightStateDo · fight-state`, `fightReset · fight-state` |
| `nadeTask` | 6 | 5 | `(верх файла) · smoke`, `assignNadeDo · throw-checks`, `nadeQueueNext · throw-checks`, `nadeTaskEnd · decide`, `resetNades · decide` |
| `holding` | 5 | 4 | `fightReset · fight-state`, `fightHoldOff · fight-state`, `leaveHold · fight-state`, `engDecide · engagements` |
| `crouching` | 1 | 1 | `placeStance · task` |
| `path` | 1 | 1 | `movePath · move` |
| `phase` | 1 | 1 | `tPhaseSet · igl` |
| `lookReason` | 2 | 2 | `lookReasonSet · look-arbiter`, `lookApply · look-arbiter` |
| `_lookLvl` | 3 | 2 | `lookReasonSet · look-arbiter`, `lookApply · look-arbiter` |
| `heardSound` | 3 | 2 | `knowHear · knowledge`, `knowSound · knowledge` |
| `lastIntel` | 1 | 1 | `knowIntel · knowledge` |
| `planting` | 6 | 3 | `bombActReset · bomb`, `resetBomb · bomb`, `bombTick · bomb` |
| `defusing` | 5 | 3 | `bombActReset · bomb`, `resetBomb · bomb`, `bombTick · bomb` |
| `_route` | 6 | 4 | `startRouteDo · task`, `routeTick · task`, `routeDropDo · task`, `setPostDo · task` |
| `_routeDone` | 4 | 2 | `routeTick · task`, `routeDropDo · task` |
| `baseX` | 17 | 9 | `ladderTick · levels`, `resetRound · round`, `movePlace · move`, `navSnap · tick`, `stepBot · tick-step`, `warmSpawn · modes`, `warmTick · modes`, `sbPlace · modes`, `dvPlace · modes` |
| `baseY` | 17 | 9 | `ladderTick · levels`, `resetRound · round`, `movePlace · move`, `navSnap · tick`, `stepBot · tick-step`, `warmSpawn · modes`, `warmTick · modes`, `sbPlace · modes`, `dvPlace · modes` |
| `pathIdx` | 11 | 4 | `ladderTick · levels`, `movePath · move`, `movePathIdx · move`, `stepBot · tick-step` |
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

- **хозяин** `faceWrite · turn` — 1 (стр. 5)
- **хозяин** `lookReset · turn` — 1 (стр. 23)

## `walking`

- **хозяин** `moveWalk · move` — 1 (стр. 44)
- **хозяин** `moveWalkTick · move` — 1 (стр. 133)
- **хозяин** `moveSpeedTick · move` — 1 (стр. 218)
- **хозяин** `stepBot · tick-step` — 1 (стр. 443)

## `curSpeed`

- **хозяин** `moveSpeedTick · move` — 5 (стр. 255, 257, 262, 263, 264)
- **хозяин** `stepBot · tick-step` — 5 (стр. 168, 198, 398, 415, 443)
- **хозяин** `ladderTick · levels` — 1 (стр. 299)
- **хозяин** `moveSpeed · move` — 1 (стр. 43)

## `post`

- **хозяин** `setPostDo · task` — 1 (стр. 674)
- **хозяин** `clearPostDo · task` — 1 (стр. 741)
- **хозяин** `clearPostSoft · task` — 1 (стр. 746)
- **хозяин** `taskYieldRevert · task` — 1 (стр. 756)
- **хозяин** `placeResetPost · task` — 1 (стр. 794)

не бот (то же имя у другого объекта — в проверку владения не идёт): `labChapters · lab-chapters` (48 W)

## `_task`

- **хозяин** `routeTick · task` — 1 (стр. 95)
- **хозяин** `setPostDo · task` — 1 (стр. 577)
- **хозяин** `clearPostDo · task` — 1 (стр. 741)
- **хозяин** `clearPostSoft · task` — 1 (стр. 743)
- **хозяин** `taskYieldSoft · task` — 1 (стр. 750)
- **хозяин** `taskYieldRevert · task` — 1 (стр. 755)
- **хозяин** `placeResetTask · task` — 1 (стр. 795)

## `_reposUntil`



## `_waitPopUntil`

- **хозяин** `moveWaitPop · move` — 1 (стр. 24)

## `_avoidPeekUntil`



## `_tradeUntil`



## `_tradeLock`

- **хозяин** `tradeEnd · intel` — 1 (стр. 578)

не бот (то же имя у другого объекта — в проверку владения не идёт): `tradeStart · intel` (569 o)

## `state`

- **хозяин** `fightStateDo · fight-state` — 1 (стр. 4)
- **хозяин** `fightReset · fight-state` — 1 (стр. 16)

не бот (то же имя у другого объекта — в проверку владения не идёт): `dropBomb · bomb` (119 bomb), `bombTick · bomb` (351 bomb; 409 bomb; 439 bomb), `exuMarkVoid · exec-sync` (81 it), `exuCancelItem · exec-sync` (94 it), `exuThrown · exec-sync` (334 it), `exuLanded · exec-sync` (365 it; 368 it), `exuFail · exec-sync` (375 it), `exuReassign · exec-sync` (476 it), `exuTick · exec-sync` (569 it; 576 it; 583 it), `bombPassTick · sound` (126 bomb), `checkRoundEnd · round` (180 bomb), `dvTick · modes` (203 bomb; 204 bomb), `mapEdQueueSave · map-walls` (66 S; 67 S), `mapEdSaveNow · map-walls` (74 S; 81 S; 82 S)

## `nadeTask`

- **хозяин** `nadeQueueNext · throw-checks` — 2 (стр. 354, 356)
- **хозяин** `(верх файла) · smoke` — 1 (стр. 107)
- **хозяин** `assignNadeDo · throw-checks` — 1 (стр. 305)
- **хозяин** `nadeTaskEnd · decide` — 1 (стр. 501)
- **хозяин** `resetNades · decide` — 1 (стр. 516)

## `holding`

- **хозяин** `engDecide · engagements` — 2 (стр. 195, 218)
- **хозяин** `fightReset · fight-state` — 1 (стр. 16)
- **хозяин** `fightHoldOff · fight-state` — 1 (стр. 17)
- **хозяин** `leaveHold · fight-state` — 1 (стр. 193)

не бот (то же имя у другого объекта — в проверку владения не идёт): `rpEnd · replay` (305 RP), `rpHold · replay` (312 RP)

## `crouching`

- **хозяин** `placeStance · task` — 1 (стр. 793)

## `path`

- **хозяин** `movePath · move` — 1 (стр. 31)

не бот (то же имя у другого объекта — в проверку владения не идёт): `hgtCache · map-heights` (16 HGT_C)

## `phase`

- **хозяин** `tPhaseSet · igl` — 1 (стр. 28)

## `lookReason`

- **хозяин** `lookReasonSet · look-arbiter` — 1 (стр. 314)
- **хозяин** `lookApply · look-arbiter` — 1 (стр. 316)

## `_lookLvl`

- **хозяин** `lookReasonSet · look-arbiter` — 2 (стр. 314, 314)
- **хозяин** `lookApply · look-arbiter` — 1 (стр. 316)

## `heardSound`

- **хозяин** `knowSound · knowledge` — 2 (стр. 132, 145)
- **хозяин** `knowHear · knowledge` — 1 (стр. 126)

## `lastIntel`

- **хозяин** `knowIntel · knowledge` — 1 (стр. 176)

## `planting`

- **хозяин** `bombTick · bomb` — 4 (стр. 336, 344, 350, 366)
- **хозяин** `bombActReset · bomb` — 1 (стр. 19)
- **хозяин** `resetBomb · bomb` — 1 (стр. 107)

## `defusing`

- **хозяин** `bombTick · bomb` — 3 (стр. 437, 439, 489)
- **хозяин** `bombActReset · bomb` — 1 (стр. 19)
- **хозяин** `resetBomb · bomb` — 1 (стр. 107)

## `_route`

- **хозяин** `routeTick · task` — 2 (стр. 87, 94)
- **хозяин** `routeDropDo · task` — 2 (стр. 304, 305)
- **хозяин** `startRouteDo · task` — 1 (стр. 80)
- **хозяин** `setPostDo · task` — 1 (стр. 514)

## `_routeDone`

- **хозяин** `routeTick · task` — 2 (стр. 94, 100)
- **хозяин** `routeDropDo · task` — 2 (стр. 304, 305)

## `baseX`

- **хозяин** `stepBot · tick-step` — 6 (стр. 445, 446, 464, 478, 513, 598)
- **хозяин** `ladderTick · levels` — 3 (стр. 290, 294, 298)
- **хозяин** `warmTick · modes` — 2 (стр. 113, 116)
- **хозяин** `resetRound · round` — 1 (стр. 308)
- **хозяин** `movePlace · move` — 1 (стр. 23)
- **хозяин** `navSnap · tick` — 1 (стр. 69)
- **хозяин** `warmSpawn · modes` — 1 (стр. 43)
- **хозяин** `sbPlace · modes` — 1 (стр. 147)
- **хозяин** `dvPlace · modes` — 1 (стр. 210)

## `baseY`

- **хозяин** `stepBot · tick-step` — 6 (стр. 445, 446, 468, 478, 513, 598)
- **хозяин** `ladderTick · levels` — 3 (стр. 290, 294, 298)
- **хозяин** `warmTick · modes` — 2 (стр. 113, 116)
- **хозяин** `resetRound · round` — 1 (стр. 308)
- **хозяин** `movePlace · move` — 1 (стр. 23)
- **хозяин** `navSnap · tick` — 1 (стр. 69)
- **хозяин** `warmSpawn · modes` — 1 (стр. 43)
- **хозяин** `sbPlace · modes` — 1 (стр. 147)
- **хозяин** `dvPlace · modes` — 1 (стр. 210)

## `pathIdx`

- **хозяин** `stepBot · tick-step` — 5 (стр. 245, 288, 439, 446, 514)
- **хозяин** `ladderTick · levels` — 4 (стр. 317, 326, 362, 404)
- **хозяин** `movePath · move` — 1 (стр. 31)
- **хозяин** `movePathIdx · move` — 1 (стр. 42)

## `_aimFix`

- **хозяин** `lookSetAimFix · turn` — 1 (стр. 357)

## `_ammoFor`

- **хозяин** `reloadSetAmmoFor · assist` — 1 (стр. 416)

## `_area`

- **хозяин** `navSetArea · levels` — 1 (стр. 749)

## `_blind`

- **хозяин** `soundSetBlind · sound` — 1 (стр. 278)

## `_blindBy`

- **хозяин** `damageSetBlindBy · damage` — 1 (стр. 308)

## `_boost`

- **хозяин** `jumpSetBoost · tick-jump` — 1 (стр. 183)

## `_climb`

- **хозяин** `navSetClimb · levels` — 1 (стр. 751)

## `_contact`

- **хозяин** `contactSetContact · contact` — 1 (стр. 511)

## `_covLog`

- **хозяин** `fightSetCovLog · fight` — 1 (стр. 762)

## `_covT`

- **хозяин** `fightSetCovT · fight` — 1 (стр. 763)

## `_detour`

- **хозяин** `taskSetDetour · task` — 1 (стр. 842)

## `_dmgBy`

- **хозяин** `damageSetDmgBy · damage` — 1 (стр. 309)

## `_drawUntil`

- **хозяин** `equipmentSetDrawUntil · items` — 1 (стр. 456)

## `_egC`

- **хозяин** `huntSetEgC · endgame` — 1 (стр. 387)

## `_fall`

- **хозяин** `navSetFall · levels` — 1 (стр. 752)

## `_fc`

- **хозяин** `fightSetFc · fight` — 1 (стр. 764)

## `_fillLock`

- **хозяин** `taskSetFillLock · task` — 1 (стр. 844)

## `_fireExit`

- **хозяин** `moveSetFireExit · move` — 1 (стр. 271)

## `_fireExitFire`

- **хозяин** `moveSetFireExitFire · move` — 1 (стр. 272)

## `_fireIn`

- **хозяин** `damageSetFireIn · damage` — 1 (стр. 310)

## `_flee`

- **хозяин** `bombSetFlee · bomb` — 1 (стр. 502)

## `_heDone`

- `smokeHeTick · smoke-react` — 1 (стр. 225)
- **хозяин** `nadeSetHeDone · self` — 1 (стр. 319)

## `_hold`

- **хозяин** `moveSetHold · tick-step` — 1 (стр. 662)

## `_holdLog`

- **хозяин** `holdSetHoldLog · ct-early` — 1 (стр. 552)

## `_huntArrive`

- **хозяин** `huntSetHuntArrive · brain-t-postplant` — 1 (стр. 264)

## `_huntIdx`

- **хозяин** `huntSetHuntIdx · brain-t-postplant` — 1 (стр. 265)

## `_jc`

- **хозяин** `jumpSetJc · tick-jump` — 1 (стр. 184)

## `_jump`

- **хозяин** `jumpSetJump · tick-jump` — 1 (стр. 188)

## `_knife`

- **хозяин** `equipmentSetKnife · items` — 1 (стр. 458)

## `_landAt`

- **хозяин** `navSetLandAt · levels` — 1 (стр. 753)

## `_lkC`

- **хозяин** `lookSetLkC · look` — 1 (стр. 826)

## `_lkPt`

- **хозяин** `lookSetLkPt · look` — 1 (стр. 827)

## `_lkTop`

- **хозяин** `lookSetLkTop · look` — 1 (стр. 828)

## `_lkZ`

- **хозяин** `lookSetLkZ · look` — 1 (стр. 829)

## `_lurkArr`

- **хозяин** `lurkSetLurkArr · lurker` — 1 (стр. 544)

## `_lurkIdx`

- **хозяин** `lurkSetLurkIdx · lurker` — 1 (стр. 545)

## `_lurkPh`

- **хозяин** `lurkSetLurkPh · lurker` — 1 (стр. 546)

## `_mistakes`

- **хозяин** `setupSetMistakes · ct-setup` — 1 (стр. 693)

## `_nadeNo`

- **хозяин** `nadeSetNadeNo · throw-checks` — 1 (стр. 420)

## `_nadeT`

- **хозяин** `nadeSetNadeT · throw-checks` — 1 (стр. 421)

## `_nearestEnemyBot`

- **хозяин** `engagementSetNearestEnemyBot · engagements` — 1 (стр. 347)

## `_offNav`

- **хозяин** `moveSetOffNav · tick-step` — 1 (стр. 663)

## `_onPistol`

- **хозяин** `soundSetOnPistol · sound` — 1 (стр. 280)

## `_probe`

- **хозяин** `lurkSetProbe · lurker` — 1 (стр. 547)

## `_probeLock`

- **хозяин** `taskSetProbeLock · task` — 1 (стр. 845)

## `_reloading`

- **хозяин** `reloadSetReloading · assist` — 1 (стр. 417)

## `_roamSoundHandled`

- **хозяин** `roamSetRoamSoundHandled · fov` — 1 (стр. 89)

## `_saveSpot`

- **хозяин** `retakeSetSaveSpot · save-retake` — 1 (стр. 350)

## `_sawEnemy`

- **хозяин** `engagementSetSawEnemy · engagements` — 1 (стр. 348)

## `_secAmmo`

- **хозяин** `equipmentSetSecAmmo · items` — 1 (стр. 459)

## `_stabT`

- **хозяин** `knifeSetStabT · assist` — 1 (стр. 419)

## `_stageInfo`

- **хозяин** `stageSetStageInfo · igl` — 1 (стр. 629)

## `_stopPlantUntil`

- **хозяин** `bombSetStopPlantUntil · bomb` — 1 (стр. 515)

## `_stopWhy`

- **хозяин** `moveSetStopWhy · move` — 1 (стр. 274)

## `_ts`

- **хозяин** `engagementSetTs · engagements` — 1 (стр. 349)

## `_unstickT`

- **хозяин** `moveSetUnstickT · tick-step` — 1 (стр. 664)

## `alive`

- `knowRoundStart · knowledge` — 1 (стр. 400)
- `knowKill · events` — 1 (стр. 303)
- **хозяин** `damageSetAlive · damage` — 1 (стр. 319)
- `plCardUpdate · scoreboard` — 1 (стр. 444)

## `ammo`

- **хозяин** `shotSetAmmo · shoot` — 1 (стр. 502)

## `armor`

- **хозяин** `damageSetArmor · damage` — 1 (стр. 320)

## `armorHp`

- **хозяин** `damageSetArmorHp · damage` — 1 (стр. 321)

## `atPost`

- **хозяин** `taskSetAtPost · task` — 1 (стр. 846)

## `blindUntil`

- **хозяин** `damageSetBlindUntil · damage` — 1 (стр. 322)

## `burstCount`

- **хозяин** `shotSetBurstCount · shoot` — 1 (стр. 503)

## `contactStreak`

- **хозяин** `engagementSetContactStreak · engagements` — 1 (стр. 351)

## `deaths`

- **хозяин** `damageSetDeaths · damage` — 1 (стр. 323)

## `decisionTick`

- **хозяин** `engagementSetDecisionTick · engagements` — 1 (стр. 352)

## `forcedRetreat`

- **хозяин** `engagementSetForcedRetreat · engagements` — 1 (стр. 353)

## `heading`

- **хозяин** `moveSetHeading · tick-step` — 1 (стр. 665)

## `helmet`

- **хозяин** `damageSetHelmet · damage` — 1 (стр. 324)
- `buyFullKit · economy` — 1 (стр. 370)

## `holdSinceTick`

- **хозяин** `engagementSetHoldSinceTick · engagements` — 1 (стр. 354)

## `hp`

- **хозяин** `damageSetHp · damage` — 1 (стр. 325)

## `kills`

- **хозяин** `damageSetKills · damage` — 1 (стр. 326)

не бот (то же имя у другого объекта — в проверку владения не идёт): `hlKill · highlights` (22 H), `rpRecord · replay` (175 OBS_ST)

## `kit`

- `buyFullKit · economy` — 2 (стр. 350, 371)
- **хозяин** `equipmentSetKit · items` — 1 (стр. 460)

## `lastShotTick`

- **хозяин** `shotSetLastShotTick · shoot` — 1 (стр. 504)

## `lastStepTick`

- **хозяин** `moveSetLastStepTick · tick-step` — 1 (стр. 666)

## `lookTarget`

- **хозяин** `lookSetLookTarget · turn` — 1 (стр. 358)

## `money`

- **хозяин** `economySetMoney · economy` — 1 (стр. 626)

## `nadeQueue`

- **хозяин** `nadeSetNadeQueue · decide` — 1 (стр. 521)

## `nades`

- **хозяин** `nadeSetNades · throw-checks` — 1 (стр. 422)

## `nextShotTick`

- **хозяин** `shotSetNextShotTick · shoot` — 1 (стр. 505)

## `onStairs`

- **хозяин** `moveSetOnStairs · tick-step` — 1 (стр. 667)

## `pickTick`

- **хозяин** `engagementSetPickTick · engagements` — 1 (стр. 355)

## `primary`

- **хозяин** `equipmentSetPrimary · items` — 1 (стр. 461)

## `reloadUntil`

- **хозяин** `reloadSetReloadUntil · assist` — 1 (стр. 418)

## `retakeRole`

- **хозяин** `retakeSetRetakeRole · save-retake` — 1 (стр. 351)

## `roamCheckStart`

- **хозяин** `roamSetRoamCheckStart · fov` — 1 (стр. 95)

## `roamCheckUntil`

- **хозяин** `roamSetRoamCheckUntil · fov` — 1 (стр. 96)

## `roamChecking`

- **хозяин** `roamSetRoamChecking · fov` — 1 (стр. 94)

## `roamIdx`

- **хозяин** `roamSetRoamIdx · fov` — 1 (стр. 97)

## `roamLookPt`

- **хозяин** `roamSetRoamLookPt · fov` — 1 (стр. 98)

## `roamPrevPt`

- **хозяин** `roamSetRoamPrevPt · fov` — 1 (стр. 99)

## `roamTarget`

- **хозяин** `roamSetRoamTarget · fov` — 1 (стр. 100)

## `roundDmg`

- **хозяин** `damageSetRoundDmg · damage` — 1 (стр. 327)

## `roundKills`

- **хозяин** `damageSetRoundKills · damage` — 1 (стр. 328)

## `secondary`

- **хозяин** `equipmentSetSecondary · items` — 1 (стр. 462)

## `setupLook`

- **хозяин** `taskSetSetupLook · task` — 1 (стр. 847)

## `stateSince`

- **хозяин** `engagementSetStateSince · engagements` — 1 (стр. 356)

## `stuckTicks`

- **хозяин** `moveSetStuckTicks · tick-step` — 1 (стр. 668)

## `throwUntil`

- **хозяин** `nadeSetThrowUntil · throw-checks` — 1 (стр. 425)

## `weapon`

- **хозяин** `equipmentSetWeapon · items` — 1 (стр. 465)

## `x`

- **хозяин** `moveSetX · move` — 1 (стр. 275)

не бот (то же имя у другого объекта — в проверку владения не идёт): `applyZoneLayerToData · zones` (47 p), `resnapSpawns · zone-danger` (255 sp), `dropBomb · bomb` (119 bomb), `bombTick · bomb` (321 bomb; 351 bomb), `saveOppProfile · tactics` (143 o), `habitAdd · ct-setup` (681 c), `knowSources · knowledge` (479 q), `knowApply · events` (94 h), `knowKill · events` (332 B.hyps[0]), `knowRetakeDrift · events` (540 h), `infoGo · ct-early` (356 I), `endgameBrain · endgame` (99 ST), `contactTick · contact` (175 K), `exuScan · exec-sync` (203 it), `nadeSolve · throw` (67 r), `updateNadeTask1 · throw-exec` (231 t), `nadesTick · damage` (277 n), `bombPassTick · sound` (126 bomb), `dvTick · modes` (203 bomb), `(верх файла) · lineup-editor` (195 z.points[zsDrag]), `d3Corpse · view3d` (555 C), `(верх файла) · view3d-frame` (988 d), `rpDraw · replay-play` (31 P.cam), `tsCam · timeout` (230 P.cam)

## `y`

- **хозяин** `moveSetY · move` — 1 (стр. 276)

не бот (то же имя у другого объекта — в проверку владения не идёт): `applyZoneLayerToData · zones` (47 p), `resnapSpawns · zone-danger` (255 sp), `dropBomb · bomb` (119 bomb), `bombTick · bomb` (321 bomb; 351 bomb), `saveOppProfile · tactics` (143 o), `habitAdd · ct-setup` (681 c), `knowSources · knowledge` (479 q), `knowApply · events` (94 h), `knowRetakeDrift · events` (540 h), `infoGo · ct-early` (356 I), `endgameBrain · endgame` (99 ST), `contactTick · contact` (175 K), `exuScan · exec-sync` (203 it), `nadeSolve · throw` (67 r), `updateNadeTask1 · throw-exec` (231 t), `nadesTick · damage` (277 n), `bombPassTick · sound` (126 bomb), `dvTick · modes` (203 bomb), `(верх файла) · lineup-editor` (195 z.points[zsDrag]), `(верх файла) · view3d-frame` (988 d), `rpDraw · replay-play` (31 P.cam), `tsCam · timeout` (230 P.cam)

## `z`

- **хозяин** `navSetZ · levels` — 1 (стр. 754)

не бот (то же имя у другого объекта — в проверку владения не идёт): `applyNavTransform · zones` (251 q), `bombTick · bomb` (351 bomb), `knowApply · events` (94 h), `hurtReactTick · contact` (471 q), `teamNadePlan · plan` (134 w), `nadesTick · damage` (277 n)
