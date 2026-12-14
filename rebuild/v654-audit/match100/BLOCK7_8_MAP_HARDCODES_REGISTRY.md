# Реестр хардкодов карт (A/B, SITES.A/B, GEO.A/B) — AUD-020

**Дата:** 2026-12-14  
**Область сканирования:** `engine/**/*.js`, `engine/**/*.ts`  
**Всего строк по шаблону (включая уже переведённые на `mapSiteKeys`):** 88

- **Уже переведено на `mapSiteKeys()` в Блоке 7.8.3a:** 10 мест в 6 файлах (`engine/map/sites-spots.js`, `engine/know/belief.js`, `engine/know/intel.js`, `engine/nades/smoke.js`, `engine/team/tactics.js`, `engine/match/round.js`).
- **Остаётся для Этапа 8.1 (3+ плентов / новые карты):** 78 строк.

## Как устроен переход в 7.8.3a → 8.1

1. В `engine/map/sites-spots.js` введён единый источник списка плентов карты: `mapSiteKeys()` (возвращает `Object.keys(SITES)`, при ранней инициализации — `Object.keys(MAP.zones.sites)`, запасной вариант `["A", "B"]`).
2. Безопасные общие циклы (`buildSites`, `defPosCatalog`, `pmRegion`, `intelPush.siteObs`, `recordNadeLand`, `memStart`, `coreMatchReset`) переведены на `mapSiteKeys()` без изменения поведения на Mirage и Ancient.
3. Бинарные переключатели (`"A" <-> "B"`), парные сравнения расстояний `dA vs dB` (`brain-ct.js`, `save-retake.js`, `roles.js`, `round.js`), схемы тактик/расстановок (`ct-early.js`, `ct-setup.js`, `tactics.js`, `plan.js`) и позиции `GEO.A/B` зафиксированы в таблице ниже для комплексного обобщения на Этапе 8.1.

## Полная таблица вхождений (88 строк)

| № | Файл и строка | Статус | Категория / заметка | Фрагмент кода |
|---:|---|---|---|---|
| 1 | `engine/bot/brain-ct-players.js:118` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var sc0 = {x:sx/sn, y:sy/sn}, kk = DM.hypot(b.x-SITES.A.x, b.y-SITES.A.y) < DM.hypot(b.x-S` |
| 2 | `engine/bot/brain-ct.js:111` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `{team: "CT", rMin:bwNear ? 0 : 150, rMax:bwNear ? 200 : 450, minGap:40, must:[bp], hideFro` |
| 3 | `engine/bot/brain-ct.js:122` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dBdA = DM.hypot(K.ct.bombDown.x - SITES.A.x, K.ct.bombDown.y - SITES.A.y);` |
| 4 | `engine/bot/brain-ct.js:123` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dBdB = DM.hypot(K.ct.bombDown.x - SITES.B.x, K.ct.bombDown.y - SITES.B.y);` |
| 5 | `engine/bot/brain-ct.js:126` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){` |
| 6 | `engine/bot/brain-ct.js:217` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var how = K.best.plant ? "слышно плант" : (K.best.nades >= 2 && !K.best.est.seen) ? "грана` |
| 7 | `engine/bot/brain-ct.js:263` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(k){` |
| 8 | `engine/bot/brain-ct.js:305` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dRA = DM.hypot(K.ct.bombDown.x - SITES.A.x, K.ct.bombDown.y - SITES.A.y);` |
| 9 | `engine/bot/brain-ct.js:306` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dRB = DM.hypot(K.ct.bombDown.x - SITES.B.x, K.ct.bombDown.y - SITES.B.y);` |
| 10 | `engine/bot/brain-ct.js:418` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(DM.hypot(eS.x-SITES.A.x, eS.y-SITES.A.y) < 800) zA++; else if(DM.hypot(eS.x-SITES.B.x, ` |
| 11 | `engine/bot/brain-ct.js:489` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(ksReq){` |
| 12 | `engine/bot/brain-t-phases.js:129` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var lk = [GEO.A.tEntry, GEO.B.tEntry, GEO.tMidLook].filter(Boolean).sort(function(a, c){ r` |
| 13 | `engine/bot/brain-t-phases.js:356` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var CS = MAP.tactics.plays.midTake.ctSide[K.tt.site === "A" ? "A" : "B"];   // куда выходя` |
| 14 | `engine/bot/brain-t-postplant.js:185` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dSite = Math.min(DM.hypot(c.x-SITES.A.x, c.y-SITES.A.y), DM.hypot(c.x-SITES.B.x, c.y-S` |
| 15 | `engine/bot/brain-t.js:20` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){ var e = intelEstimate("T", SITES[k].x, SITES[k].y, 450, 4*T` |
| 16 | `engine/bot/brain-t.js:26` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `K.other = K.tt.site === "A" ? "B" : "A";` |
| 17 | `engine/bot/brain-t.js:74` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(bomb.state === "carried" && bomb.carrier === b) return Math.min(evalTravel(b, SITES.A, ` |
| 18 | `engine/bot/brain-t.js:83` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var ks2 = K.tt.site && (canK(K.tt.site) \|\| bomb.state !== "carried") ? K.tt.site : (K.tt` |
| 19 | `engine/bot/brain-t.js:180` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var ancR = K.tt.site === "A" ? "anchorA" : "anchorB";` |
| 20 | `engine/bot/brain-t.js:360` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `K.site = SITES[K.tt.site]; K.g = GEO[K.tt.site]; K.other = K.tt.site === "A" ? "B" : "A";` |
| 21 | `engine/bot/brain-t.js:430` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `(!SITES.A \|\| DM.hypot(cTd.x - SITES.A.x, cTd.y - SITES.A.y) >= 480) && (!SITES.B \|\| DM` |
| 22 | `engine/bot/brain-t.js:437` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var hiddenTd = [GEO.ctMid, SITES.A, SITES.B].filter(Boolean).every(function(ref){` |
| 23 | `engine/bot/brain-t.js:450` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var key = Math.round(bomb.x)+","+Math.round(bomb.y); if(Bk.k !== key){ Bk.k = key; Bk.d = ` |
| 24 | `engine/bot/contact.js:349` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){` |
| 25 | `engine/bot/engagements.js:234` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(roleNowB === "anchorA") rt = GEO.A.ctEntry;` |
| 26 | `engine/bot/engagements.js:235` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `else if(roleNowB === "anchorB") rt = GEO.B.ctEntry;` |
| 27 | `engine/bot/move.js:76` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `if(canHear && bot.tRole === "lurker" && !(teamTac.T && teamTac.T.tac && teamTac.T.tac.styl` |
| 28 | `engine/bot/position.js:133` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(!s){ var p = zonePoint(nm, GEO.ctMid), cs = hold.length ? hold : ["A","B","M"], ref = {` |
| 29 | `engine/bot/position.js:175` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var TE = b.team === "CT" ? [GEO.A && GEO.A.tEntry, GEO.B && GEO.B.tEntry, GEO.tMid].filter` |
| 30 | `engine/debug/lab-chapters.js:14` | Отложено (Этап 8.1, debug/lab) | Диагностика и разметка стенда | `var site = function(x, y){ var a = SITES.A, b = SITES.B, m = typeof GEO !== "undefined" &&` |
| 31 | `engine/debug/lab-rec.js:120` | Отложено (Этап 8.1, debug/lab) | Диагностика и разметка стенда | `var site = function(x, y){ var a = SITES.A, b = SITES.B; return (x - a.x)*(x - a.x) + (y -` |
| 32 | `engine/know/belief.js:15` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `function pmRegion(pt){ var best = "M", bd = PM_SITE_R; (typeof mapSiteKeys === "function" ` |
| 33 | `engine/know/events.js:211` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `var left = ["A", "B"].filter(function(X){ var plantPts = sitePlantPro(X); if(!plantPts.len` |
| 34 | `engine/know/events.js:323` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(X){ if(SITES[X] && DM.hypot(vic.x-SITES[X].x, vic.y-SITES[X].y` |
| 35 | `engine/know/events.js:588` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(X){` |
| 36 | `engine/know/events.js:636` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].some(function(X){ return SITES[X] && DM.hypot(e.x-SITES[X].x, e.y-SITES[X].y) <` |
| 37 | `engine/know/intel.js:57` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `(typeof mapSiteKeys === "function" ? mapSiteKeys() : ["A", "B"]).forEach(function(sk){` |
| 38 | `engine/know/intel.js:250` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var C = [[SITES.A,"на A","с A"],[SITES.B,"на B","с B"],` |
| 39 | `engine/know/intel.js:251` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `[GEO.A&&GEO.A.tEntry,"у входа на A","со входа на A"],[GEO.B&&GEO.B.tEntry,"у входа на B","` |
| 40 | `engine/know/intel.js:252` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `[GEO.A&&GEO.A.tStage,"на подходе к A","с подхода к A"],[GEO.B&&GEO.B.tStage,"на подходе к ` |
| 41 | `engine/know/reach.js:34` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){` |
| 42 | `engine/map/sites-spots.js:3` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `function mapSiteKeys(){` |
| 43 | `engine/map/sites-spots.js:10` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `return ["A", "B"];` |
| 44 | `engine/map/sites-spots.js:89` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `mapSiteKeys().forEach(function(k){` |
| 45 | `engine/map/sites-spots.js:101` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `mapSiteKeys().forEach(function(k){` |
| 46 | `engine/map/sites-spots.js:121` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var ab = pathPts(SITES.A.x, SITES.A.y, SITES.B.x, SITES.B.y);` |
| 47 | `engine/map/sites-spots.js:130` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `A: (GEO.A && GEO.A.tEntry) \|\| SITES.A,` |
| 48 | `engine/map/sites-spots.js:131` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `B: (GEO.B && GEO.B.tEntry) \|\| SITES.B,` |
| 49 | `engine/map/sites-spots.js:156` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `mapSiteKeys().concat(["M"]).forEach(function(k){` |
| 50 | `engine/map/sites-spots.js:177` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `mapSiteKeys().concat(["M"]).forEach(function(k){` |
| 51 | `engine/match/bomb.js:138` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var other = tt.site === "A" ? "B" : "A", sMain = SITES[tt.site], sOther = SITES[other];` |
| 52 | `engine/match/round.js:115` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `var _nl0 = {}, _sk0 = typeof mapSiteKeys === "function" ? mapSiteKeys() : ["A", "B"];` |
| 53 | `engine/match/round.js:200` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var pdA = SITES.A ? DM.hypot(TI.plantHeard.x - SITES.A.x, TI.plantHeard.y - SITES.A.y) : I` |
| 54 | `engine/match/round.js:201` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var pdB = SITES.B ? DM.hypot(TI.plantHeard.x - SITES.B.x, TI.plantHeard.y - SITES.B.y) : I` |
| 55 | `engine/match/round.js:212` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dA = SITES.A ? DM.hypot(g.x - SITES.A.x, g.y - SITES.A.y) : Infinity;` |
| 56 | `engine/match/round.js:213` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dB = SITES.B ? DM.hypot(g.x - SITES.B.x, g.y - SITES.B.y) : Infinity;` |
| 57 | `engine/nades/decide.js:268` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(site2){` |
| 58 | `engine/nades/decide.js:299` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var anc = byRole(cts, call.site === "A" ? "anchorA" : "anchorB");` |
| 59 | `engine/nades/lineups.js:568` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(!GEO.A \|\| !GEO.B) return [];` |
| 60 | `engine/nades/lineups.js:570` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){` |
| 61 | `engine/nades/plan.js:19` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(!s){ var c = [["A", SITES.A], ["B", SITES.B], ["M", GEO.ctMid]].map(function(q){ return` |
| 62 | `engine/nades/plan.js:33` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var other = tac.site === "A" ? "B" : "A";` |
| 63 | `engine/nades/plan.js:99` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var oth = site === "A" ? "B" : "A";` |
| 64 | `engine/nades/smoke-react.js:55` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `var entry = ["A","B"].some(function(k){ var g = GEO[k];` |
| 65 | `engine/nades/smoke.js:94` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `(typeof mapSiteKeys === "function" ? mapSiteKeys() : ["A","B"]).forEach(function(k){` |
| 66 | `engine/team/ct-early.js:78` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `var CF = MAP.tactics.plays.ctFlank \|\| {route:{}, stage:{}}, fk = F.site === "A" ? "A" : ` |
| 67 | `engine/team/ct-early.js:152` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var kE = npZoneOf(b), gE = GEO[kE === "A" \|\| kE === "B" ? kE : (DM.hypot(b.x-SITES.A.x, ` |
| 68 | `engine/team/ct-early.js:158` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var zs = npZoneOf(b), k = zs === "A" \|\| zs === "B" ? zs : (DM.hypot(b.x-SITES.A.x, b.y-S` |
| 69 | `engine/team/ct-early.js:244` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(car && tick - car.tick < 8*TICK_HZ){ var dA = DM.hypot(car.x-SITES.A.x, car.y-SITES.A.y` |
| 70 | `engine/team/ct-early.js:253` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `if(DM.hypot(sq.x-SITES.A.x, sq.y-SITES.A.y) < DM.hypot(sq.x-SITES.B.x, sq.y-SITES.B.y)) nA` |
| 71 | `engine/team/ct-early.js:260` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(X){ if(!deathSite && DM.hypot(sD.x-SITES[X].x, sD.y-SITES[X].y` |
| 72 | `engine/team/ct-early.js:264` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `C.site = want \|\| (DM.hypot(b.x-SITES.A.x, b.y-SITES.A.y) < DM.hypot(b.x-SITES.B.x, b.y-S` |
| 73 | `engine/team/ct-early.js:291` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var k = DM.hypot(o.x-SITES.A.x, o.y-SITES.A.y) < DM.hypot(o.x-SITES.B.x, o.y-SITES.B.y) ? ` |
| 74 | `engine/team/ct-setup.js:51` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `var nearSite = function(i){ var c = BZ.cent[i]; return !c \|\| ["A","B"].some(function(k){` |
| 75 | `engine/team/ct-setup.js:138` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(k){` |
| 76 | `engine/team/ct-setup.js:477` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `var empty = ["A", "B"].filter(function(k){ return SITES[k] && S.roles["anchor"+k] && !bots` |
| 77 | `engine/team/endgame.js:88` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `if(cL) ["A","B"].forEach(function(k){ var dk = DM.hypot(cL.x-SITES[k].x, cL.y-SITES[k].y);` |
| 78 | `engine/team/endgame.js:142` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `var sitesO = ["A","B"].sort(function(p, q){ return DM.hypot(SITES[q].x-hunter.x, SITES[q].` |
| 79 | `engine/team/lurker.js:382` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){ if(POS[k]) (POS[k].tClear \|\| []).concat(POS[k].entries \|` |
| 80 | `engine/team/roles.js:152` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){` |
| 81 | `engine/team/roles.js:192` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var zA = bzOf(GEO.A.anchor.x, GEO.A.anchor.y), zB = bzOf(GEO.B.anchor.x, GEO.B.anchor.y);` |
| 82 | `engine/team/save-retake.js:83` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(k){` |
| 83 | `engine/team/save-retake.js:130` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `return ["A","B"].filter(function(k){` |
| 84 | `engine/team/save-retake.js:190` | Отложено (Этап 8.1) | Прямое обращение к `SITES.A/B` или `GEO.A/B` (в т.ч. 2-сайтовые сравнения) | `var dSite = Math.min(DM.hypot(c.x-SITES.A.x, c.y-SITES.A.y), DM.hypot(c.x-SITES.B.x, c.y-S` |
| 85 | `engine/team/tactics.js:115` | Переведено (7.8.3a) | Использует единый хелпер `mapSiteKeys()` | `var _sk = typeof mapSiteKeys === "function" ? mapSiteKeys() : ["A", "B"];` |
| 86 | `engine/team/tactics.js:168` | Отложено (Этап 8.1) | Бинарный переключатель `A <-> B` или ветвление под 2 плента | `["A","B"].forEach(function(k){ var o = k === "A" ? "B" : "A"; var n = last.filter(function` |
| 87 | `engine/team/tactics.js:265` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A","B"].forEach(function(k){ if(lost[k] >= 2 && !P.retake && P.avoid.indexOf("retake" + ` |
| 88 | `engine/team/tactics.js:468` | Отложено (Этап 8.1, кандидат на mapSiteKeys) | Итерация `["A","B"]` (унифицируется на 8.1 вместе со смежной 2-сайтовой логикой) | `["A", "B"].forEach(function(k){ if(SITES[k]) tg.push(SITES[k]); });` |
