# Реестр управления: интерфейс → ядро (генерируется: `node tools/rebuild/frame_contract.js`, по коду)

Класс — по тому, что обработчик делает (через функции показа до ядра, транзитивно): **только показ**; **меняет игру** (вызывает функции ядра, которые пишут игровое состояние по реестру, или пишет его сам); **настройки / данные карты** (входы, данные карты, хранилище браузера). Прямая запись в игру — граница нарушена (`rebuild/ui_boundary_known.json`, проверка `frame_contract.js --check`). Проверка: автотест — настоящий клик / клавиша в `tools/page/ui_state_check.js` или `worker_check.js` со сравнением полного состояния.

| файл:строка | элемент | событие / клавиши | класс | команды ядра | прямо пишет в игру | проверка |
|---|---|---|---|---|---|---|
| app.js:227 | window | error | меняет игру | showFatal |  | нет автотеста |
| app.js:281 | WK.w | error | меняет игру | showFatal |  | нет автотеста |
| app.js:355 | — | requestAnimationFrame | меняет игру | frame |  | автотест |
| app.js:394 | #btnFreshMatch | click | меняет игру | freshMatch, logEvent, seriesNew, warmStart |  | автотест |
| app.js:406 | — | requestAnimationFrame | меняет игру | frame |  | автотест |
| app.js:444 | #btnRestartRound | click | меняет игру | draw, logEvent, resetRound |  | автотест |
| demo.js:37 | DV_PANEL_EL | click | меняет игру | dvRender, dvStart, dvStop |  | нет автотеста |
| demo.js:57 | — | setInterval | меняет игру | dvRender |  | нет автотеста |
| demo.js:58 | #btnDemoView | click | меняет игру | dvToggle |  | автотест |
| fx.js:31 | — | requestAnimationFrame | меняет игру | hudTwStep |  | автотест |
| fx.js:40 | — | requestAnimationFrame | меняет игру | hudTwStep |  | автотест |
| lab.js:43 | — | setTimeout | меняет игру | labDbSync |  | нет автотеста |
| lab.js:119 | labBtn | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:169 | el | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:170 | el | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:171 | el | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:172 | el | click | меняет игру | labRun |  | нет автотеста |
| lab.js:173 | #labClose | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:216 | el | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:222 | g("labGo") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:223 | g("labAgain") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:224 | g("labVar") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:350 | g("labP") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:350 | g("labB1") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:350 | g("labF1") | click | меняет игру | labStep |  | нет автотеста |
| lab.js:350 | g("labF64") | click | меняет игру | labStep |  | нет автотеста |
| lab.js:351 | g(r[0]) | click | меняет игру | labBar |  | нет автотеста |
| lab.js:352 | g("lab2d") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:352 | g("lab3d") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:353 | g("labPov") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:354 | g("labFree") | click | меняет игру | d3Toggle |  | нет автотеста |
| lab.js:355 | g("labPl") | change | меняет игру | labBar |  | нет автотеста |
| lab.js:356 | c | change | меняет игру | labBar |  | нет автотеста |
| lab.js:357 | c | change | меняет игру | labBar |  | нет автотеста |
| lab.js:361 | g("labMore") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:362 | g("labMenuB") | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:363 | g("labTr") | click | меняет игру | labBar |  | нет автотеста |
| lab.js:364 | g("labChP") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:365 | g("labChN") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:366 | g("labMain") | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:367 | g("labOnly") | click | меняет игру | labBar, labSeek |  | нет автотеста |
| lab.js:368 | el | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:371 | tl | mousemove | меняет игру | labBar |  | нет автотеста |
| lab.js:372 | tl | mouseup | меняет игру | labBar, labSeek |  | нет автотеста |
| lab.js:373 | el | click | меняет игру | labSeek |  | нет автотеста |
| lab.js:476 | g("labIsLink") | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:477 | g("labIsCom") | click | меняет игру | labIssueOpen |  | нет автотеста |
| lab.js:478 | g("labIsOrig") | click | меняет игру | labEpisode |  | нет автотеста |
| lab.js:479 | g("labIsCmp") | click | меняет игру | labBar, labRun |  | нет автотеста |
| lab.js:486 | g("labIsFix") | click | меняет игру | labRun |  | нет автотеста |
| lab.js:487 | ab | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:499 | — | setTimeout | меняет игру | labEpisode |  | нет автотеста |
| lab.js:516 | #labImOk | click | меняет игру | labOpen |  | нет автотеста |
| lab.js:520 | — | setTimeout | меняет игру | labInit |  | нет автотеста |
| lineup-editor.js:58 | #warn | id === "luName" ? "input" : "c | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:93 | btn | click | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:96 | row | click | меняет игру | selectLineup |  | нет автотеста |
| lineup-editor.js:98 | btn | click | меняет игру | builtinCopy |  | нет автотеста |
| lineup-editor.js:99 | btn | click | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:103 | #luShowBuiltin | change | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:104 | #chkLineups | change | меняет игру | draw, refreshLineupList |  | автотест |
| lineup-editor.js:105 | document | keydown Escape | меняет игру | draw, refreshLineupList |  | нет автотеста |
| lineup-editor.js:106 | cv | mousemove | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:150 | — | setTimeout | меняет игру | applyZoneLayer, draw |  | нет автотеста |
| lineup-editor.js:152 | #chkZoneShape | change | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:155 | #zoneShapeReset | click | меняет игру | applyZoneLayerToData, draw, rebuildAfterZoneShape |  | нет автотеста |
| lineup-editor.js:185 | cv | mousemove | меняет игру | draw | .x, .y | нет автотеста |
| lineup-editor.js:190 | window | mouseup | меняет игру | saveZoneShape |  | нет автотеста |
| lineup-editor.js:208 | #btnZoneNameSave | click | меняет игру | saveZoneNameFromInput |  | нет автотеста |
| lineup-editor.js:209 | #btnZoneNameReset | click | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:210 | #btnZoneNameClose | click | меняет игру | draw |  | нет автотеста |
| lineup-editor.js:211 | #zoneNameInput2 | keydown Enter | меняет игру | saveZoneNameFromInput |  | нет автотеста |
| lineup-editor.js:212 | cv | mousedown | меняет игру | applyNavWarpChange, applyUserZones, lineupClick, openZoneName, saveUserZonesDebounced, zoneShapeMouseDown |  | нет автотеста |
| lineup-editor.js:338 | window | mousemove | меняет игру | applyNavTransform, applyUserZones, applyZoneLayer, saveUserZonesDebounced, scheduleNavRebuild |  | нет автотеста |
| lineup-editor.js:372 | window | mouseup | меняет игру | applyZoneLayer, rebuildNav |  | нет автотеста |
| lineup-editor.js:383 | cv | wheel | меняет игру | applyNavTransform, applyUserZones, applyZoneLayer, saveUserZonesDebounced, scheduleNavRebuild |  | нет автотеста |
| lineup-editor.js:415 | #warn | change | меняет игру | applyNavTransform, rebuildNav |  | нет автотеста |
| lineup-editor.js:423 | btnNavReset | click | меняет игру | applyNavTransform, rebuildNav |  | нет автотеста |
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
| nav-zones.js:116 | — | setTimeout | меняет игру | rebuildNav |  | нет автотеста |
| nav-zones.js:184 | #btnNavWarpUndo | click | меняет игру | applyNavWarpChange |  | нет автотеста |
| nav-zones.js:189 | #btnNavWarpClear | click | меняет игру | applyNavWarpChange |  | нет автотеста |
| nav-zones.js:235 | #btnZoneFinish | click | меняет игру | finishZoneDraw |  | нет автотеста |
| nav-zones.js:236 | #btnZoneDelete | click | меняет игру | applyUserZones, saveUserZonesDebounced |  | нет автотеста |
| nav-zones.js:270 | el | change | меняет игру | applyZoneLayer |  | нет автотеста |
| nav-zones.js:275 | #btnZlReset | click | меняет игру | applyZoneLayer |  | нет автотеста |
| observer.js:346 | #btnWarmSkip | click | меняет игру | warmEnd |  | автотест |
| observer.js:350 | #chkWarm | change | меняет игру | warmEnd |  | автотест |
| observer.js:351 | #selSeries | change | меняет игру | seriesNew |  | автотест |
| replay-play.js:308 | — | setTimeout | меняет игру | rpGoto |  | нет автотеста |
| sandbox.js:22 | el | click | меняет игру | draw, sbAi, sbRemove, sbRender, sbWalkNext |  | нет автотеста |
| sandbox.js:81 | cv | mousedown | меняет игру | draw, logEvent, sbOrder, sbRender, sbRevive |  | нет автотеста |
| sandbox.js:89 | window | mousemove | меняет игру | draw, sbPlace |  | нет автотеста |
| sandbox.js:97 | #btnSandbox | click | меняет игру | sbToggle |  | автотест |
| sandbox.js:98 | — | setInterval | меняет игру | sbRender |  | нет автотеста |
| scoreboard.js:244 | cv | mouseup | меняет игру | playersUpdate |  | нет автотеста |
| src/marks.js:377 | #btnBack10 | click | меняет игру | mkBack10 |  | автотест |
| src/marks.js:381 | #mkGo | click | меняет игру | mkSubmit |  | нет автотеста |
| src/marks.js:384 | mkEl(id) | keydown Enter | меняет игру | mkSubmit |  | нет автотеста |
| src/marks.js:388 | #mkItems | click | меняет игру | mkJump |  | нет автотеста |
| timeout.js:241 | #btnToTake | click | меняет игру | timeoutForce |  | автотест |
| timeout.js:243 | #btnRpGo | click | меняет игру | rpJump |  | нет автотеста |
| timeout.js:244 | #btnToGo | click | меняет игру | rpJump |  | нет автотеста |
| view3d-frame.js:294 | #btn3d | click | меняет игру | d3Toggle |  | автотест |
| view3d-frame.js:300 | #cv3 | pointermove | меняет игру |  | .x, .y | нет автотеста |
| view3d-frame.js:307 | #cv3 | pointerup | меняет игру | playersUpdate |  | нет автотеста |
| app.js:198 | #sndVol | input | настройки / данные карты |  |  | автотест |
| app.js:200 | #btnSnd | click | настройки / данные карты |  |  | автотест |
| app.js:280 | WK.w | message | настройки / данные карты |  |  | нет автотеста |
| app.js:292 | L | message | настройки / данные карты |  |  | нет автотеста |
| app.js:392 | #hlP | input | настройки / данные карты |  |  | автотест |
| killfeed.js:110 | #econ | pointerdown | настройки / данные карты |  |  | нет автотеста |
| killfeed.js:112 | #econ | keydown Enter   | настройки / данные карты |  |  | нет автотеста |
| lab.js:358 | g("labErr") | click | настройки / данные карты |  |  | нет автотеста |
| lab.js:393 | #labOutOk | click | настройки / данные карты |  |  | нет автотеста |
| lab.js:436 | #labErrOk | click | настройки / данные карты |  |  | нет автотеста |
| lineup-editor.js:112 | window | mouseup | настройки / данные карты |  |  | нет автотеста |
| observer.js:356 | #btnObsMap | click | настройки / данные карты |  |  | автотест |
| replay-play.js:305 | #chkRp | change | настройки / данные карты |  |  | автотест |
| replay-play.js:306 | #selRp | change | настройки / данные карты |  |  | автотест |
| app.js:192 | document | ev | только показ |  |  | нет автотеста |
| app.js:207 | — | setTimeout | только показ |  |  | нет автотеста |
| app.js:395 | — | setInterval | только показ |  |  | нет автотеста |
| app.js:411 | d | toggle | только показ |  |  | нет автотеста |
| app.js:412 | document | mousedown | только показ |  |  | нет автотеста |
| app.js:413 | document | keydown Escape | только показ |  |  | нет автотеста |
| app.js:415 | #btnPause | click | только показ |  |  | автотест |
| app.js:421 | #btnExportProject | click | только показ |  |  | нет автотеста |
| fx.js:16 | window | resize | только показ |  |  | автотест |
| killfeed.js:80 | — | setTimeout | только показ |  |  | нет автотеста |
| lab.js:220 | g("labSeedNew") | click | только показ |  |  | нет автотеста |
| lab.js:221 | g("labSeedCopy") | click | только показ |  |  | нет автотеста |
| lab.js:244 | — | setTimeout | только показ |  |  | нет автотеста |
| lab.js:358 | g("labIn") | click | только показ |  |  | нет автотеста |
| lab.js:359 | g("labMarks") | click | только показ |  |  | нет автотеста |
| lab.js:360 | g("labMark") | click | только показ |  |  | нет автотеста |
| lab.js:370 | tl | mousedown | только показ |  |  | нет автотеста |
| lab.js:417 | cb | change | только показ |  |  | нет автотеста |
| lab.js:418 | #labKnow | click | только показ |  |  | нет автотеста |
| lab.js:435 | #labErrNo | click | только показ |  |  | нет автотеста |
| lab.js:475 | g("labIsX") | click | только показ |  |  | нет автотеста |
| lab.js:506 | #labExC | click | только показ |  |  | нет автотеста |
| lab.js:507 | #labExX | click | только показ |  |  | нет автотеста |
| lab.js:508 | fb | click | только показ |  |  | нет автотеста |
| lab.js:515 | #labImX | click | только показ |  |  | нет автотеста |
| lineup-editor.js:64 | #warn | keydown | только показ |  |  | нет автотеста |
| lineup-editor.js:91 | #luBuiltinDet | toggle | только показ |  |  | нет автотеста |
| lineup-editor.js:200 | — | setTimeout | только показ |  |  | нет автотеста |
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
| nav-zones.js:80 | #cv | mousemove | только показ |  |  | нет автотеста |
| nav-zones.js:220 | #zoneKindSelect | change | только показ |  |  | нет автотеста |
| nav-zones.js:292 | #chkZoneEdit | change | только показ |  |  | автотест |
| nav-zones.js:293 | #chkZoneAlign | change | только показ |  |  | автотест |
| nav-zones.js:294 | #chkAlign | change | только показ |  |  | автотест |
| nav-zones.js:295 | #chkNavWarp | change | только показ |  |  | автотест |
| nav-zones.js:300 | #cv | contextmenu | только показ |  |  | нет автотеста |
| observer.js:353 | #btnObs | click | только показ |  |  | автотест |
| observer.js:358 | cv | mousedown | только показ |  |  | нет автотеста |
| observer.js:358 | cv | wheel | только показ |  |  | нет автотеста |
| observer.js:366 | el | pointerdown | только показ |  |  | нет автотеста |
| observer.js:368 | cv | mousedown | только показ |  |  | нет автотеста |
| observer.js:369 | cv | mouseup | только показ |  |  | нет автотеста |
| observer.js:374 | window | keydown o O щ Щ | только показ |  |  | автотест |
| replay-play.js:299 | — | setTimeout | только показ |  |  | нет автотеста |
| replay-play.js:307 | #btnRpLast | click | только показ |  |  | автотест |
| replay.js:240 | RP_EL.skip | click | только показ |  |  | нет автотеста |
| replay.js:241 | window | keydown Escape Space | только показ |  |  | нет автотеста |
| sandbox.js:96 | window | mouseup | только показ |  |  | нет автотеста |
| scoreboard.js:237 | el | pointerdown | только показ |  |  | нет автотеста |
| scoreboard.js:238 | el | keydown Enter   | только показ |  |  | нет автотеста |
| scoreboard.js:243 | cv | mousedown | только показ |  |  | нет автотеста |
| src/marks.js:94 | s | load | только показ |  |  | нет автотеста |
| src/marks.js:94 | s | error | только показ |  |  | нет автотеста |
| src/marks.js:109 | — | setTimeout | только показ |  |  | нет автотеста |
| src/marks.js:195 | f | load | только показ |  |  | нет автотеста |
| src/marks.js:195 | f | error | только показ |  |  | нет автотеста |
| src/marks.js:253 | f | change | только показ |  |  | нет автотеста |
| src/marks.js:274 | r | upgradeneeded | только показ |  |  | нет автотеста |
| src/marks.js:275 | r | success | только показ |  |  | нет автотеста |
| src/marks.js:276 | q | success | только показ |  |  | нет автотеста |
| src/marks.js:276 | q | error | только показ |  |  | нет автотеста |
| src/marks.js:276 | r | error | только показ |  |  | нет автотеста |
| src/marks.js:289 | — | setTimeout | только показ |  |  | нет автотеста |
| src/marks.js:375 | #mkToast | ev | только показ |  |  | нет автотеста |
| src/marks.js:376 | #btnMark | click | только показ |  |  | нет автотеста |
| src/marks.js:378 | #btnMarks | click | только показ |  |  | автотест |
| src/marks.js:379 | #mkLX | click | только показ |  |  | нет автотеста |
| src/marks.js:380 | #mkX | click | только показ |  |  | нет автотеста |
| src/marks.js:380 | #mkCancel | click | только показ |  |  | автотест |
| src/marks.js:382 | #mkFile | click | только показ |  |  | нет автотеста |
| src/marks.js:383 | #mkText | input | только показ |  |  | нет автотеста |
| src/marks.js:385 | #mkCopy | click | только показ |  |  | нет автотеста |
| src/marks.js:386 | #mkDlAll | click | только показ |  |  | нет автотеста |
| src/marks.js:386 | #mkImp | click | только показ |  |  | нет автотеста |
| src/marks.js:398 | cv | mousedown | только показ |  |  | нет автотеста |
| src/marks.js:406 | window | keydown m M ь Ь | только показ |  |  | автотест |
| src/marks.js:410 | #btnRestartRound | click | только показ |  |  | автотест |
| src/marks.js:411 | #btnFreshMatch | click | только показ |  |  | автотест |
| team.js:8 | chkTeamDbg | change | только показ |  |  | нет автотеста |
| timeout.js:30 | TS.el.skip | click | только показ |  |  | нет автотеста |
| timeout.js:240 | #btnToLast | click | только показ |  |  | автотест |
| view3d-frame.js:297 | #cv3 | contextmenu | только показ |  |  | нет автотеста |
| view3d-frame.js:298 | #cv3 | wheel | только показ |  |  | нет автотеста |
| view3d-frame.js:299 | #cv3 | pointerdown | только показ |  |  | нет автотеста |
| view3d-frame.js:313 | el | click | только показ |  |  | нет автотеста |
| voice-console.js:27 | window | keydown Backquote | только показ |  |  | нет автотеста |

Итого: обработчиков 247, с автотестом 43. Прямых записей показа в игру (функции и обработчики): 23.
