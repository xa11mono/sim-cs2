# Реестр управления: интерфейс → ядро (генерируется: `node tools/rebuild/frame_contract.js`, по коду)

Класс — по тому, что обработчик делает (через функции показа до ядра, транзитивно): **только показ**; **меняет игру** (вызывает функции ядра, которые пишут игровое состояние по реестру, или пишет его сам); **настройки / данные карты** (входы, данные карты, хранилище браузера). Прямая запись в игру — граница нарушена (`rebuild/ui_boundary_known.json`, проверка `frame_contract.js --check`). Проверка: автотест — настоящий клик / клавиша в `tools/page/ui_state_check.js` или `worker_check.js` со сравнением полного состояния.

| файл:строка | элемент | событие / клавиши | класс | команды ядра | прямо пишет в игру | проверка |
|---|---|---|---|---|---|---|
| app.js:249 | window | error | меняет игру | showFatal |  | нет автотеста |
| app.js:309 | WK.w | error | меняет игру | showFatal |  | нет автотеста |
| app.js:391 | — | requestAnimationFrame | меняет игру | frame |  | автотест |
| app.js:430 | #btnFreshMatch | click | меняет игру | freshMatch, logEvent, seriesNew, warmStart |  | автотест |
| app.js:442 | — | requestAnimationFrame | меняет игру | frame |  | автотест |
| app.js:482 | #btnRestartRound | click | меняет игру | draw, logEvent, resetRound |  | автотест |
| demo.js:37 | DV_PANEL_EL | click | меняет игру | dvRender, dvStart, dvStop |  | нет автотеста |
| demo.js:57 | — | setInterval | меняет игру | dvRender |  | нет автотеста |
| demo.js:58 | #btnDemoView | click | меняет игру | dvToggle |  | автотест |
| fx.js:35 | — | requestAnimationFrame | меняет игру | hudTwStep |  | автотест |
| fx.js:44 | — | requestAnimationFrame | меняет игру | hudTwStep |  | автотест |
| lab.js:43 | — | setTimeout | меняет игру | labDbSync |  | нет автотеста |
| lab.js:119 | labBtn | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:187 | sc | load | меняет игру | labOpen |  | нет автотеста |
| lab.js:222 | el | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:223 | el | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:224 | el | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:225 | el | click | меняет игру | labRun |  | нет автотеста |
| lab.js:226 | #labClose | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:270 | el | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:276 | g("labGo") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:277 | g("labAgain") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:278 | g("labVar") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:404 | g("labP") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:404 | g("labB1") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:404 | g("labF1") | click | меняет игру | labStep |  | нет автотеста |
| lab.js:404 | g("labF64") | click | меняет игру | labStep |  | нет автотеста |
| lab.js:405 | g(r[0]) | click | меняет игру | labBar |  | нет автотеста |
| lab.js:406 | g("lab2d") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:406 | g("lab3d") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:407 | g("labPov") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:408 | g("labFree") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:409 | g("labPl") | change | меняет игру | labBar |  | нет автотеста |
| lab.js:410 | c | change | меняет игру | labBar |  | нет автотеста |
| lab.js:411 | c | change | меняет игру | labBar |  | нет автотеста |
| lab.js:415 | g("labMore") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:416 | g("labMenuB") | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:417 | g("labTr") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:418 | g("labChP") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:419 | g("labChN") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:420 | g("labMain") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:421 | g("labOnly") | click | меняет игру | labBar, labSeek |  | нет автотеста |
| lab.js:422 | el | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:425 | tl | mousemove | меняет игру | labBar |  | нет автотеста |
| lab.js:426 | tl | mouseup | меняет игру | labBar, labSeek |  | нет автотеста |
| lab.js:427 | el | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:530 | g("labIsLink") | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:531 | g("labIsCom") | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:532 | g("labIsOrig") | click | меняет игру | labEpisode |  | нет автотеста |
| lab.js:533 | g("labIsCmp") | click | меняет игру | labBar, labRun |  | нет автотеста |
| lab.js:540 | g("labIsFix") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:541 | ab | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:553 | — | setTimeout | меняет игру | labEpisode |  | нет автотеста |
| lab.js:570 | #labImOk | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:574 | — | setTimeout | меняет игру | labInit |  | нет автотеста |
| lineup-editor.js:65 | #warn | id === "luName" ? "input" : "c | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:100 | btn | click | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:103 | row | click | меняет игру | selectLineup |  | нет автотеста |
| lineup-editor.js:105 | btn | click | меняет игру | builtinCopy |  | нет автотеста |
| lineup-editor.js:106 | btn | click | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:110 | #luShowBuiltin | change | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:111 | #chkLineups | change | меняет игру | draw, refreshLineupList |  | автотест |
| lineup-editor.js:112 | document | keydown Escape | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:113 | cv | mousemove | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:157 | — | setTimeout | меняет игру | applyZoneLayer, draw |  | нет автотеста |
| lineup-editor.js:159 | #chkZoneShape | change | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:162 | #zoneShapeReset | click | меняет игру | applyZoneLayerToData, draw, rebuildAfterZoneShape |  | нет автотеста |
| lineup-editor.js:192 | cv | mousemove | меняет игру | draw | .x, .y | нет автотеста |
| lineup-editor.js:197 | window | mouseup | меняет игру | saveZoneShape |  | нет автотеста |
| lineup-editor.js:215 | #btnZoneNameSave | click | меняет игру | saveZoneNameFromInput |  | нет автотеста |
| lineup-editor.js:216 | #btnZoneNameReset | click | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:217 | #btnZoneNameClose | click | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:218 | #zoneNameInput2 | keydown Enter | меняет игру | saveZoneNameFromInput |  | нет автотеста |
| lineup-editor.js:219 | cv | mousedown | меняет игру | applyNavWarpChange, applyUserZones, lineupClick, openZoneName, saveUserZonesDebounced, zoneShapeMouseDown |  | нет автотеста |
| lineup-editor.js:345 | window | mousemove | меняет игру | applyNavTransform, applyUserZones, applyZoneLayer, saveUserZonesDebounced, scheduleNavRebuild |  | нет автотеста |
| lineup-editor.js:379 | window | mouseup | меняет игру | applyZoneLayer, rebuildNav |  | нет автотеста |
| lineup-editor.js:390 | cv | wheel | меняет игру | applyNavTransform, applyUserZones, applyZoneLayer, saveUserZonesDebounced, scheduleNavRebuild |  | нет автотеста |
| lineup-editor.js:422 | #warn | change | меняет игру | applyNavTransform, rebuildNav |  | нет автотеста |
| lineup-editor.js:430 | btnNavReset | click | меняет игру | applyNavTransform, rebuildNav |  | нет автотеста |
| look-debug.js:89 | cv | mousedown | меняет игру | draw |  | нет автотеста |
| look-debug.js:99 | window | keydown Escape | меняет игру | draw |  | нет автотеста |
| look-debug.js:100 | #chkVis | change | меняет игру | draw |  | автотест |
| map-cover.js:59 | b | click | меняет игру | medCApply |  | нет автотеста |
| map-cover.js:60 | #medCH | change | меняет игру | medCApply |  | нет автотеста |
| map-cover.js:61 | #medCAuto | click | меняет игру | medCAuto |  | нет автотеста |
| map-cover.js:62 | #medCDel | click | меняет игру | medCDelete |  | нет автотеста |
| map-cover.js:209 | #chkWallbang | change | меняет игру | draw |  | автотест |
| map-heights.js:151 | cv | mousemove | меняет игру | hgtTipText |  | нет автотеста |
| map-heights.js:210 | b | click | меняет игру | medHApply |  | нет автотеста |
| map-heights.js:211 | b | click | меняет игру | medHApply |  | нет автотеста |
| map-heights.js:212 | #medHLv | change | меняет игру | medHApply |  | нет автотеста |
| map-heights.js:213 | #medHAuto | click | меняет игру | medHAutoSel |  | нет автотеста |
| map-wallbang.js:77 | b | click | меняет игру | medBApply |  | нет автотеста |
| map-wallbang.js:78 | #medBMat | change | меняет игру | medBApply |  | нет автотеста |
| map-wallbang.js:79 | #medBT | change | меняет игру | medBApply |  | нет автотеста |
| map-wallbang.js:80 | #medBAuto | click | меняет игру | medBAuto |  | нет автотеста |
| map-wallbang.js:81 | #medBDel | click | меняет игру | medBDelete |  | нет автотеста |
| map-walls.js:69 | — | setTimeout | меняет игру | mapEdSaveNow |  | нет автотеста |
| map-walls.js:236 | #medWDel | click | меняет игру | medWDelete |  | нет автотеста |
| map-walls.js:344 | window | keydown KeyZ z я | меняет игру | mapEdUndo |  | нет автотеста |
| map-walls.js:354 | #mapEdUndo | click | меняет игру | mapEdUndo |  | нет автотеста |
| map-walls.js:355 | #mapEdReset | click | меняет игру | mapEdResetToCode |  | нет автотеста |
| nav-zones.js:119 | — | setTimeout | меняет игру | rebuildNav |  | нет автотеста |
| nav-zones.js:187 | #btnNavWarpUndo | click | меняет игру | applyNavWarpChange |  | нет автотеста |
| nav-zones.js:192 | #btnNavWarpClear | click | меняет игру | applyNavWarpChange |  | нет автотеста |
| nav-zones.js:238 | #btnZoneFinish | click | меняет игру | finishZoneDraw |  | нет автотеста |
| nav-zones.js:239 | #btnZoneDelete | click | меняет игру | applyUserZones, saveUserZonesDebounced |  | нет автотеста |
| nav-zones.js:273 | el | change | меняет игру | applyZoneLayer |  | нет автотеста |
| nav-zones.js:278 | #btnZlReset | click | меняет игру | applyZoneLayer |  | нет автотеста |
| observer.js:617 | #btnWarmSkip | click | меняет игру | warmEnd |  | автотест |
| observer.js:621 | #chkWarm | change | меняет игру | warmEnd |  | автотест |
| observer.js:622 | #selSeries | change | меняет игру | seriesNew |  | автотест |
| replay-play.js:317 | — | setTimeout | меняет игру | rpGoto |  | нет автотеста |
| sandbox.js:22 | el | click | меняет игру | draw, sbAi, sbRemove, sbRender, sbWalkNext |  | нет автотеста |
| sandbox.js:81 | cv | mousedown | меняет игру | draw, logEvent, sbOrder, sbRender, sbRevive |  | нет автотеста |
| sandbox.js:89 | window | mousemove | меняет игру | draw, sbPlace |  | нет автотеста |
| sandbox.js:97 | #btnSandbox | click | меняет игру | sbToggle |  | автотест |
| sandbox.js:98 | — | setInterval | меняет игру | sbRender |  | нет автотеста |
| scoreboard.js:518 | #selHud | change | меняет игру | hudStyleSet |  | нет автотеста |
| scoreboard.js:520 | #btnModeStd | click | меняет игру | hudStyleSet |  | нет автотеста |
| scoreboard.js:521 | #btnModeBlast | click | меняет игру | hudStyleSet |  | нет автотеста |
| scoreboard.js:522 | #btnBlastExit | click | меняет игру | hudStyleSet |  | нет автотеста |
| scoreboard.js:542 | window | keydown b B и И | меняет игру | hudStyleSet |  | нет автотеста |
| scoreboard.js:562 | cv | mouseup | меняет игру | playersUpdate |  | нет автотеста |
| src/marks.js:405 | #btnBack10 | click | меняет игру | mkBack10 |  | автотест |
| src/marks.js:409 | #mkGo | click | меняет игру | mkSubmit |  | нет автотеста |
| src/marks.js:412 | mkEl(id) | keydown Enter | меняет игру | mkSubmit |  | нет автотеста |
| src/marks.js:424 | #mkItems | click | меняет игру | mkJump |  | нет автотеста |
| timeout.js:241 | #btnToTake | click | меняет игру | timeoutForce |  | автотест |
| timeout.js:243 | #btnRpGo | click | меняет игру | rpJump |  | нет автотеста |
| timeout.js:244 | #btnToGo | click | меняет игру | rpJump |  | нет автотеста |
| view3d-frame.js:928 | #btn3d | click | меняет игру | d3Toggle |  | автотест |
| view3d-frame.js:943 | #cv3 | pointermove | меняет игру |  | .x, .y | нет автотеста |
| view3d-frame.js:954 | #cv3 | pointerup | меняет игру | playersUpdate |  | нет автотеста |
| view3d-frame.js:1109 | button | click | меняет игру | d3Toggle |  | нет автотеста |
| view3d-frame.js:1166 | window | DOMContentLoaded | меняет игру | d3PlayerSetup |  | нет автотеста |
| view3d-frame.js:1168 | window | DOMContentLoaded | меняет игру | d3Toggle |  | нет автотеста |
| view3d-frame.js:1173 | script | load | меняет игру | d3Toggle |  | нет автотеста |
| app.js:220 | #sndVol | input | настройки / данные карты |  |  | автотест |
| app.js:222 | #btnSnd | click | настройки / данные карты |  |  | автотест |
| app.js:308 | WK.w | message | настройки / данные карты |  |  | нет автотеста |
| app.js:320 | L | message | настройки / данные карты |  |  | нет автотеста |
| app.js:428 | #hlP | input | настройки / данные карты |  |  | автотест |
| killfeed.js:148 | #econ | pointerdown | настройки / данные карты |  |  | нет автотеста |
| killfeed.js:150 | #econ | keydown Enter   | настройки / данные карты |  |  | нет автотеста |
| lab.js:412 | g("labErr") | click | настройки / данные карты |  |  | нет автотеста |
| lab.js:447 | #labOutOk | click | настройки / данные карты |  |  | нет автотеста |
| lab.js:490 | #labErrOk | click | настройки / данные карты |  |  | нет автотеста |
| lineup-editor.js:119 | window | mouseup | настройки / данные карты |  |  | нет автотеста |
| observer.js:627 | #btnObsMap | click | настройки / данные карты |  |  | автотест |
| replay-play.js:314 | #chkRp | change | настройки / данные карты |  |  | автотест |
| replay-play.js:315 | #selRp | change | настройки / данные карты |  |  | автотест |
| scoreboard.js:529 | #chkBlastAds | change | настройки / данные карты |  |  | нет автотеста |
| view3d-frame.js:986 | el | change | настройки / данные карты |  |  | нет автотеста |
| app.js:214 | document | ev | только показ |  |  | нет автотеста |
| app.js:229 | — | setTimeout | только показ |  |  | нет автотеста |
| app.js:431 | — | setInterval | только показ |  |  | нет автотеста |
| app.js:447 | d | toggle | только показ |  |  | нет автотеста |
| app.js:448 | document | mousedown | только показ |  |  | нет автотеста |
| app.js:449 | document | keydown Escape | только показ |  |  | нет автотеста |
| app.js:451 | #btnPause | click | только показ |  |  | автотест |
| app.js:459 | #btnExportProject | click | только показ |  |  | нет автотеста |
| fx.js:20 | window | resize | только показ |  |  | автотест |
| killfeed.js:118 | — | setTimeout | только показ |  |  | нет автотеста |
| lab.js:188 | sc | error | только показ |  |  | нет автотеста |
| lab.js:195 | ex | error | только показ |  |  | нет автотеста |
| lab.js:274 | g("labSeedNew") | click | только показ |  |  | нет автотеста |
| lab.js:275 | g("labSeedCopy") | click | только показ |  |  | нет автотеста |
| lab.js:298 | — | setTimeout | только показ |  |  | нет автотеста |
| lab.js:412 | g("labIn") | click | только показ |  |  | нет автотеста |
| lab.js:413 | g("labMarks") | click | только показ |  |  | нет автотеста |
| lab.js:414 | g("labMark") | click | только показ |  |  | нет автотеста |
| lab.js:424 | tl | mousedown | только показ |  |  | нет автотеста |
| lab.js:471 | cb | change | только показ |  |  | нет автотеста |
| lab.js:472 | #labKnow | click | только показ |  |  | нет автотеста |
| lab.js:489 | #labErrNo | click | только показ |  |  | нет автотеста |
| lab.js:529 | g("labIsX") | click | только показ |  |  | нет автотеста |
| lab.js:560 | #labExC | click | только показ |  |  | нет автотеста |
| lab.js:561 | #labExX | click | только показ |  |  | нет автотеста |
| lab.js:562 | fb | click | только показ |  |  | нет автотеста |
| lab.js:569 | #labImX | click | только показ |  |  | нет автотеста |
| lineup-editor.js:71 | #warn | keydown | только показ |  |  | нет автотеста |
| lineup-editor.js:98 | #luBuiltinDet | toggle | только показ |  |  | нет автотеста |
| lineup-editor.js:207 | — | setTimeout | только показ |  |  | нет автотеста |
| look-debug.js:106 | #chkLookDbg | change | только показ |  |  | автотест |
| map-cover.js:58 | b | click | только показ |  |  | нет автотеста |
| map-cover.js:196 | cv | mousemove | только показ |  |  | нет автотеста |
| map-cover.js:208 | cv | mouseleave | только показ |  |  | нет автотеста |
| map-heights.js:162 | cv | mouseleave | только показ |  |  | нет автотеста |
| map-heights.js:163 | #chkHeights | change | только показ |  |  | автотест |
| map-heights.js:209 | b | click | только показ |  |  | нет автотеста |
| map-heights.js:330 | cv | mousemove | только показ |  |  | нет автотеста |
| map-heights.js:342 | cv | mouseleave | только показ |  |  | нет автотеста |
| map-heights.js:343 | #chkCover | change | только показ |  |  | автотест |
| map-wallbang.js:76 | b | click | только показ |  |  | нет автотеста |
| map-walls.js:135 | b | click | только показ |  |  | нет автотеста |
| map-walls.js:234 | b | click | только показ |  |  | нет автотеста |
| map-walls.js:338 | cv | mousedown | только показ |  |  | нет автотеста |
| map-walls.js:342 | window | mousemove | только показ |  |  | нет автотеста |
| map-walls.js:343 | window | mouseup | только показ |  |  | нет автотеста |
| map-walls.js:351 | #chkMapEdit | change | только показ |  |  | автотест |
| nav-zones.js:5 | img | load | только показ |  |  | нет автотеста |
| nav-zones.js:6 | img | error | только показ |  |  | нет автотеста |
| nav-zones.js:18 | window | resize | только показ |  |  | автотест |
| nav-zones.js:83 | #cv | mousemove | только показ |  |  | нет автотеста |
| nav-zones.js:223 | #zoneKindSelect | change | только показ |  |  | нет автотеста |
| nav-zones.js:295 | #chkZoneEdit | change | только показ |  |  | автотест |
| nav-zones.js:296 | #chkZoneAlign | change | только показ |  |  | автотест |
| nav-zones.js:297 | #chkAlign | change | только показ |  |  | автотест |
| nav-zones.js:298 | #chkNavWarp | change | только показ |  |  | автотест |
| nav-zones.js:303 | #cv | contextmenu | только показ |  |  | нет автотеста |
| observer.js:318 | rec.img | load | только показ |  |  | нет автотеста |
| observer.js:624 | #btnObs | click | только показ |  |  | автотест |
| observer.js:629 | cv | mousedown | только показ |  |  | нет автотеста |
| observer.js:629 | cv | wheel | только показ |  |  | нет автотеста |
| observer.js:637 | el | pointerdown | только показ |  |  | нет автотеста |
| observer.js:639 | cv | mousedown | только показ |  |  | нет автотеста |
| observer.js:640 | cv | mouseup | только показ |  |  | нет автотеста |
| observer.js:645 | window | keydown o O щ Щ | только показ |  |  | автотест |
| replay-play.js:308 | — | setTimeout | только показ |  |  | нет автотеста |
| replay-play.js:316 | #btnRpLast | click | только показ |  |  | автотест |
| replay.js:248 | RP_EL.skip | click | только показ |  |  | нет автотеста |
| replay.js:249 | window | keydown Escape Space | только показ |  |  | нет автотеста |
| sandbox.js:96 | window | mouseup | только показ |  |  | нет автотеста |
| scoreboard.js:126 | — | setTimeout | только показ |  |  | нет автотеста |
| scoreboard.js:329 | an | finish | только показ |  |  | нет автотеста |
| scoreboard.js:330 | — | setTimeout | только показ |  |  | нет автотеста |
| scoreboard.js:361 | — | setTimeout | только показ |  |  | нет автотеста |
| scoreboard.js:447 | — | setTimeout | только показ |  |  | нет автотеста |
| scoreboard.js:524 | #btnBlastPause | click | только показ |  |  | нет автотеста |
| scoreboard.js:535 | window | mousemove | только показ |  |  | нет автотеста |
| scoreboard.js:539 | — | setTimeout | только показ |  |  | нет автотеста |
| scoreboard.js:555 | #hbVeto | pointerdown | только показ |  |  | нет автотеста |
| scoreboard.js:556 | #hbVeto | keydown Enter   | только показ |  |  | нет автотеста |
| scoreboard.js:561 | cv | mousedown | только показ |  |  | нет автотеста |
| src/marks.js:94 | s | load | только показ |  |  | нет автотеста |
| src/marks.js:94 | s | error | только показ |  |  | нет автотеста |
| src/marks.js:109 | — | setTimeout | только показ |  |  | нет автотеста |
| src/marks.js:195 | f | load | только показ |  |  | нет автотеста |
| src/marks.js:195 | f | error | только показ |  |  | нет автотеста |
| src/marks.js:253 | f | change | только показ |  |  | нет автотеста |
| src/marks.js:302 | r | upgradeneeded | только показ |  |  | нет автотеста |
| src/marks.js:303 | r | success | только показ |  |  | нет автотеста |
| src/marks.js:304 | q | success | только показ |  |  | нет автотеста |
| src/marks.js:304 | q | error | только показ |  |  | нет автотеста |
| src/marks.js:304 | r | error | только показ |  |  | нет автотеста |
| src/marks.js:317 | — | setTimeout | только показ |  |  | нет автотеста |
| src/marks.js:403 | #mkToast | ev | только показ |  |  | нет автотеста |
| src/marks.js:404 | #btnMark | click | только показ |  |  | нет автотеста |
| src/marks.js:406 | #btnMarks | click | только показ |  |  | автотест |
| src/marks.js:407 | #mkLX | click | только показ |  |  | нет автотеста |
| src/marks.js:408 | #mkX | click | только показ |  |  | нет автотеста |
| src/marks.js:408 | #mkCancel | click | только показ |  |  | автотест |
| src/marks.js:410 | #mkFile | click | только показ |  |  | нет автотеста |
| src/marks.js:411 | #mkText | input | только показ |  |  | нет автотеста |
| src/marks.js:413 | #mkCopy | click | только показ |  |  | нет автотеста |
| src/marks.js:414 | #mkDlAll | click | только показ |  |  | нет автотеста |
| src/marks.js:414 | #mkImp | click | только показ |  |  | нет автотеста |
| src/marks.js:434 | cv | mousedown | только показ |  |  | нет автотеста |
| src/marks.js:442 | window | keydown m M ь Ь | только показ |  |  | автотест |
| src/marks.js:446 | #btnRestartRound | click | только показ |  |  | автотест |
| src/marks.js:447 | #btnFreshMatch | click | только показ |  |  | автотест |
| team.js:8 | chkTeamDbg | change | только показ |  |  | нет автотеста |
| timeout.js:30 | TS.el.skip | click | только показ |  |  | нет автотеста |
| timeout.js:240 | #btnToLast | click | только показ |  |  | автотест |
| view3d-frame.js:935 | #cv3 | contextmenu | только показ |  |  | нет автотеста |
| view3d-frame.js:936 | #cv3 | wheel | только показ |  |  | нет автотеста |
| view3d-frame.js:942 | #cv3 | pointerdown | только показ |  |  | нет автотеста |
| view3d-frame.js:966 | el | click | только показ |  |  | нет автотеста |
| view3d-frame.js:1105 | script | load | только показ |  |  | нет автотеста |
| view3d-frame.js:1106 | script | error | только показ |  |  | нет автотеста |
| view3d-frame.js:1127 | document | pointerlockchange | только показ |  |  | нет автотеста |
| view3d-frame.js:1132 | document | pointerlockerror | только показ |  |  | нет автотеста |
| view3d-frame.js:1137 | document | mousemove | только показ |  |  | нет автотеста |
| view3d-frame.js:1144 | document | mouseup | только показ |  |  | нет автотеста |
| view3d-frame.js:1163 | window | keydown | только показ |  |  | нет автотеста |
| view3d-frame.js:1163 | window | keyup | только показ |  |  | нет автотеста |
| view3d-frame.js:1164 | window | blur | только показ |  |  | нет автотеста |
| view3d.js:1048 | — | setTimeout | только показ |  |  | нет автотеста |
| voice-console.js:27 | window | keydown Backquote | только показ |  |  | нет автотеста |

Итого: обработчиков 280, с автотестом 43. Прямых записей показа в игру (функции и обработчики): 23.
