# Реестр управления: интерфейс → ядро (генерируется: `node tools/rebuild/frame_contract.js`, по коду)

Класс — по тому, что обработчик делает (через функции показа до ядра, транзитивно): **только показ**; **меняет игру** (вызывает функции ядра, которые пишут игровое состояние по реестру, или пишет его сам); **настройки / данные карты** (входы, данные карты, хранилище браузера). Прямая запись в игру — граница нарушена (`rebuild/ui_boundary_known.json`, проверка `frame_contract.js --check`). Проверка: автотест — настоящий клик / клавиша в `tools/page/ui_state_check.js` или `worker_check.js` со сравнением полного состояния.

| файл:строка | элемент | событие / клавиши | класс | команды ядра | прямо пишет в игру | проверка |
|---|---|---|---|---|---|---|
| app.js:215 | window | error | меняет игру | showFatal |  | нет автотеста |
| app.js:296 | WK.w | error | меняет игру | showFatal |  | нет автотеста |
| app.js:513 | — | requestAnimationFrame | меняет игру | frame |  | автотест |
| app.js:557 | #btnFreshMatch | click | меняет игру | freshMatch, logEvent, seriesNew, warmStart |  | автотест |
| app.js:570 | — | requestAnimationFrame | меняет игру | frame |  | автотест |
| app.js:610 | #btnRestartRound | click | меняет игру | draw, logEvent, resetRound |  | автотест |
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
| lab.js:408 | g("labP") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:408 | g("labB1") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:408 | g("labF1") | click | меняет игру | labStep |  | нет автотеста |
| lab.js:408 | g("labF64") | click | меняет игру | labStep |  | нет автотеста |
| lab.js:409 | g(r[0]) | click | меняет игру | labBar |  | нет автотеста |
| lab.js:410 | g("lab2d") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:410 | g("lab3d") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:411 | g("labPov") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:412 | g("labFree") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:413 | g("labPl") | change | меняет игру | labBar |  | нет автотеста |
| lab.js:414 | c | change | меняет игру | labBar |  | нет автотеста |
| lab.js:415 | c | change | меняет игру | labBar |  | нет автотеста |
| lab.js:419 | g("labMore") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:420 | g("labMenuB") | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:421 | g("labTr") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:422 | g("labChP") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:423 | g("labChN") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:424 | g("labMain") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:425 | g("labOnly") | click | меняет игру | labBar, labSeek |  | нет автотеста |
| lab.js:426 | el | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:429 | tl | mousemove | меняет игру | labBar |  | нет автотеста |
| lab.js:430 | tl | mouseup | меняет игру | labBar, labSeek |  | нет автотеста |
| lab.js:431 | el | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:544 | g("labIsLink") | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:545 | g("labIsCom") | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:546 | g("labIsOrig") | click | меняет игру | labEpisode |  | нет автотеста |
| lab.js:547 | g("labIsCmp") | click | меняет игру | labBar, labRun |  | нет автотеста |
| lab.js:554 | g("labIsFix") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:555 | ab | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:567 | — | setTimeout | меняет игру | labEpisode |  | нет автотеста |
| lab.js:584 | #labImOk | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:588 | — | setTimeout | меняет игру | labInit |  | нет автотеста |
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
| map-cover.js:407 | cv | mousemove | меняет игру | draw |  | нет автотеста |
| map-cover.js:422 | cv | mousedown | меняет игру | draw |  | нет автотеста |
| map-cover.js:446 | #chkWallbang | change | меняет игру | draw |  | автотест |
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
| observer.js:633 | #btnWarmSkip | click | меняет игру | warmEnd |  | автотест |
| observer.js:637 | #chkWarm | change | меняет игру | warmEnd |  | автотест |
| observer.js:638 | #selSeries | change | меняет игру | seriesNew |  | автотест |
| replay-play.js:319 | — | setTimeout | меняет игру | rpGoto |  | нет автотеста |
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
| src/marks.js:412 | #btnBack10 | click | меняет игру | mkBack10 |  | автотест |
| src/marks.js:416 | #mkGo | click | меняет игру | mkSubmit |  | нет автотеста |
| src/marks.js:419 | mkEl(id) | keydown Enter | меняет игру | mkSubmit |  | нет автотеста |
| src/marks.js:431 | #mkItems | click | меняет игру | mkJump |  | нет автотеста |
| timeout.js:241 | #btnToTake | click | меняет игру | timeoutForce |  | автотест |
| timeout.js:243 | #btnRpGo | click | меняет игру | rpJump |  | нет автотеста |
| timeout.js:244 | #btnToGo | click | меняет игру | rpJump |  | нет автотеста |
| view3d-frame.js:940 | #btn3d | click | меняет игру | d3Toggle |  | автотест |
| view3d-frame.js:955 | #cv3 | pointermove | меняет игру |  | .x, .y | нет автотеста |
| view3d-frame.js:966 | #cv3 | pointerup | меняет игру | playersUpdate |  | нет автотеста |
| view3d-frame.js:1123 | button | click | меняет игру | d3Toggle |  | нет автотеста |
| view3d-frame.js:1180 | window | DOMContentLoaded | меняет игру | d3PlayerSetup |  | нет автотеста |
| view3d-frame.js:1182 | window | DOMContentLoaded | меняет игру | d3Toggle |  | нет автотеста |
| view3d-frame.js:1187 | script | load | меняет игру | d3Toggle |  | нет автотеста |
| app.js:186 | #sndVol | input | настройки / данные карты |  |  | автотест |
| app.js:188 | #btnSnd | click | настройки / данные карты |  |  | автотест |
| app.js:295 | WK.w | message | настройки / данные карты |  |  | нет автотеста |
| app.js:307 | L | message | настройки / данные карты |  |  | нет автотеста |
| app.js:506 | #pipClose | click | настройки / данные карты |  |  | нет автотеста |
| app.js:507 | #btnPerfReset | click | настройки / данные карты |  |  | нет автотеста |
| app.js:508 | #btnBlastPause | click | настройки / данные карты |  |  | нет автотеста |
| app.js:555 | #hlP | input | настройки / данные карты |  |  | автотест |
| killfeed.js:152 | #econ | pointerdown | настройки / данные карты |  |  | нет автотеста |
| killfeed.js:154 | #econ | keydown Enter   | настройки / данные карты |  |  | нет автотеста |
| lab.js:416 | g("labErr") | click | настройки / данные карты |  |  | нет автотеста |
| lab.js:451 | #labOutOk | click | настройки / данные карты |  |  | нет автотеста |
| lab.js:504 | #labErrOk | click | настройки / данные карты |  |  | нет автотеста |
| lineup-editor.js:119 | window | mouseup | настройки / данные карты |  |  | нет автотеста |
| observer.js:643 | #btnObsMap | click | настройки / данные карты |  |  | автотест |
| replay-play.js:316 | #chkRp | change | настройки / данные карты |  |  | автотест |
| replay-play.js:317 | #selRp | change | настройки / данные карты |  |  | автотест |
| scoreboard.js:529 | #chkBlastAds | change | настройки / данные карты |  |  | нет автотеста |
| view3d-frame.js:998 | el | change | настройки / данные карты |  |  | нет автотеста |
| app.js:180 | document | ev | только показ |  |  | нет автотеста |
| app.js:195 | — | setTimeout | только показ |  |  | нет автотеста |
| app.js:497 | e | change | только показ |  |  | нет автотеста |
| app.js:558 | — | setInterval | только показ |  |  | нет автотеста |
| app.js:575 | d | toggle | только показ |  |  | нет автотеста |
| app.js:576 | document | mousedown | только показ |  |  | нет автотеста |
| app.js:577 | document | keydown Escape | только показ |  |  | нет автотеста |
| app.js:579 | #btnPause | click | только показ |  |  | автотест |
| app.js:587 | #btnExportProject | click | только показ |  |  | нет автотеста |
| fx.js:20 | window | resize | только показ |  |  | автотест |
| killfeed.js:122 | — | setTimeout | только показ |  |  | нет автотеста |
| lab.js:188 | sc | error | только показ |  |  | нет автотеста |
| lab.js:195 | ex | error | только показ |  |  | нет автотеста |
| lab.js:274 | g("labSeedNew") | click | только показ |  |  | нет автотеста |
| lab.js:275 | g("labSeedCopy") | click | только показ |  |  | нет автотеста |
| lab.js:298 | — | setTimeout | только показ |  |  | нет автотеста |
| lab.js:416 | g("labIn") | click | только показ |  |  | нет автотеста |
| lab.js:417 | g("labMarks") | click | только показ |  |  | нет автотеста |
| lab.js:418 | g("labMark") | click | только показ |  |  | нет автотеста |
| lab.js:428 | tl | mousedown | только показ |  |  | нет автотеста |
| lab.js:485 | cb | change | только показ |  |  | нет автотеста |
| lab.js:486 | #labKnow | click | только показ |  |  | нет автотеста |
| lab.js:503 | #labErrNo | click | только показ |  |  | нет автотеста |
| lab.js:543 | g("labIsX") | click | только показ |  |  | нет автотеста |
| lab.js:574 | #labExC | click | только показ |  |  | нет автотеста |
| lab.js:575 | #labExX | click | только показ |  |  | нет автотеста |
| lab.js:576 | fb | click | только показ |  |  | нет автотеста |
| lab.js:583 | #labImX | click | только показ |  |  | нет автотеста |
| lineup-editor.js:71 | #warn | keydown | только показ |  |  | нет автотеста |
| lineup-editor.js:98 | #luBuiltinDet | toggle | только показ |  |  | нет автотеста |
| lineup-editor.js:207 | — | setTimeout | только показ |  |  | нет автотеста |
| look-debug.js:106 | #chkLookDbg | change | только показ |  |  | автотест |
| map-cover.js:58 | b | click | только показ |  |  | нет автотеста |
| map-cover.js:421 | cv | mouseleave | только показ |  |  | нет автотеста |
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
| observer.js:334 | rec.img | load | только показ |  |  | нет автотеста |
| observer.js:640 | #btnObs | click | только показ |  |  | автотест |
| observer.js:645 | cv | mousedown | только показ |  |  | нет автотеста |
| observer.js:645 | cv | wheel | только показ |  |  | нет автотеста |
| observer.js:653 | el | pointerdown | только показ |  |  | нет автотеста |
| observer.js:655 | cv | mousedown | только показ |  |  | нет автотеста |
| observer.js:656 | cv | mouseup | только показ |  |  | нет автотеста |
| observer.js:661 | window | keydown o O щ Щ | только показ |  |  | автотест |
| replay-play.js:310 | — | setTimeout | только показ |  |  | нет автотеста |
| replay-play.js:318 | #btnRpLast | click | только показ |  |  | автотест |
| replay.js:246 | RP_EL.skip | click | только показ |  |  | нет автотеста |
| replay.js:247 | window | keydown Escape Space | только показ |  |  | нет автотеста |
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
| src/marks.js:254 | f | change | только показ |  |  | нет автотеста |
| src/marks.js:303 | r | upgradeneeded | только показ |  |  | нет автотеста |
| src/marks.js:304 | r | success | только показ |  |  | нет автотеста |
| src/marks.js:305 | q | success | только показ |  |  | нет автотеста |
| src/marks.js:305 | q | error | только показ |  |  | нет автотеста |
| src/marks.js:305 | r | error | только показ |  |  | нет автотеста |
| src/marks.js:318 | — | setTimeout | только показ |  |  | нет автотеста |
| src/marks.js:410 | #mkToast | ev | только показ |  |  | нет автотеста |
| src/marks.js:411 | #btnMark | click | только показ |  |  | нет автотеста |
| src/marks.js:413 | #btnMarks | click | только показ |  |  | автотест |
| src/marks.js:414 | #mkLX | click | только показ |  |  | нет автотеста |
| src/marks.js:415 | #mkX | click | только показ |  |  | нет автотеста |
| src/marks.js:415 | #mkCancel | click | только показ |  |  | автотест |
| src/marks.js:417 | #mkFile | click | только показ |  |  | нет автотеста |
| src/marks.js:418 | #mkText | input | только показ |  |  | нет автотеста |
| src/marks.js:420 | #mkCopy | click | только показ |  |  | нет автотеста |
| src/marks.js:421 | #mkDlAll | click | только показ |  |  | нет автотеста |
| src/marks.js:421 | #mkImp | click | только показ |  |  | нет автотеста |
| src/marks.js:441 | cv | mousedown | только показ |  |  | нет автотеста |
| src/marks.js:449 | window | keydown m M ь Ь | только показ |  |  | автотест |
| src/marks.js:453 | #btnRestartRound | click | только показ |  |  | автотест |
| src/marks.js:454 | #btnFreshMatch | click | только показ |  |  | автотест |
| team.js:8 | chkTeamDbg | change | только показ |  |  | нет автотеста |
| timeout.js:30 | TS.el.skip | click | только показ |  |  | нет автотеста |
| timeout.js:240 | #btnToLast | click | только показ |  |  | автотест |
| view3d-frame.js:947 | #cv3 | contextmenu | только показ |  |  | нет автотеста |
| view3d-frame.js:948 | #cv3 | wheel | только показ |  |  | нет автотеста |
| view3d-frame.js:954 | #cv3 | pointerdown | только показ |  |  | нет автотеста |
| view3d-frame.js:978 | el | click | только показ |  |  | нет автотеста |
| view3d-frame.js:1119 | script | load | только показ |  |  | нет автотеста |
| view3d-frame.js:1120 | script | error | только показ |  |  | нет автотеста |
| view3d-frame.js:1141 | document | pointerlockchange | только показ |  |  | нет автотеста |
| view3d-frame.js:1146 | document | pointerlockerror | только показ |  |  | нет автотеста |
| view3d-frame.js:1151 | document | mousemove | только показ |  |  | нет автотеста |
| view3d-frame.js:1158 | document | mouseup | только показ |  |  | нет автотеста |
| view3d-frame.js:1177 | window | keydown | только показ |  |  | нет автотеста |
| view3d-frame.js:1177 | window | keyup | только показ |  |  | нет автотеста |
| view3d-frame.js:1178 | window | blur | только показ |  |  | нет автотеста |
| view3d.js:1048 | — | setTimeout | только показ |  |  | нет автотеста |
| voice-console.js:27 | window | keydown Backquote | только показ |  |  | нет автотеста |

Итого: обработчиков 285, с автотестом 43. Прямых записей показа в игру (функции и обработчики): 23.
