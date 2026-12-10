# Хронология раунда: mirage (seed=19, round=4, mode=3d)

## 1. Выбранная тактика и комбинация
- **Тактика T:** `splitA_tetris` (Сплит A: Ramp + Palace), стиль `split`, целевой сайт `A`
- **Комбо-план выхода:** `A Pop: Balcony + A Default flashes` (mode=`pop`, variant=`full`, slotsAssigned=1, critCount=0)
- **Сетап CT:** `ctRot_131`

## 2. Закупленные гранаты и остаток денег (на момент старта live)
- **Экономика:** T=`eco`, CT=`full`
  - `T0` (entry): TEC9, $3350, гранаты: {"smoke":0,"flash":1,"he":0,"molly":0,"inc":0}
  - `T1` (awp): GLOCK, $2500, гранаты: {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
  - `T2` (support): GLOCK, $3050, гранаты: {"smoke":0,"flash":1,"he":0,"molly":0,"inc":0}
  - `T3` (igl, C4): GALIL, $0, гранаты: {"smoke":0,"flash":1,"he":1,"molly":1,"inc":0}
  - `T4` (lurker): GLOCK, $3950, гранаты: {"smoke":1,"flash":0,"he":0,"molly":0,"inc":0}

## 3. Роли игроков и носитель C4
- `T0`: роль=`entry`, C4=нет
- `T1`: роль=`awp`, C4=нет
- `T2`: роль=`support`, C4=нет
- `T3`: роль=`igl`, C4=**ДА**
- `T4`: роль=`lurker`, C4=нет

## 4. Готовность к выходу (точки подготовки / лайнапов)
- `t=21.13s`: T0 (entry) — на точке lineup
- `t=23.33s`: T2 (support) — на точке lineup:exec
- `t=27s`: T3 (igl) — на точке lineup

## 5. Жизненный цикл каждой гранаты (назначение → готовность → бросок → детонация → эффект → использование)
- **EXU#1** [flash] `T2` (комбо «A Pop: Balcony + A Default flashes» → Balcony): stage=`effect_used`, state=`ready`, crit=true, stages={"planned":22065,"bought":22065,"assigned":24306,"ready_to_throw":24456,"thrown":24797,"detonated":24903,"effect_active":24903,"effect_used":24904}
- **Фактические броски (16):**
  - `t=8.13s`: [CT] `CT3` (anchorB) бросил `smoke` — nades.ai старт «CT Spawn → Palace»
  - `t=8.55s`: [CT] `CT0` (mid) бросил `he` — задержать: вход A
  - `t=9.8s`: [CT] `CT4` (anchorA) бросил `smoke` — лайнап «про: смок Mid (по времени)»
  - `t=18.73s`: [CT] `CT3` (anchorB) бросил `he` — лайнап «про: HE Stove (по времени)»
  - `t=23.88s`: [CT] `CT1` (roamer) бросил `inc` — лайнап «про: молотов B Apartments (по времени)»
  - `t=25.56s`: [T] `T3` (igl) бросил `molly` — комбо по CT4
  - `t=27.69s`: [T] `T2` (support) бросил `flash` — комбо «A Pop: Balcony + A Default flashes» → Balcony
  - `t=30.84s`: [T] `T0` (entry) бросил `flash` — под заход
  - `t=34.81s`: [CT] `CT0` (mid) бросил `smoke` — задержать: на «Palace Exit»
  - `t=36.23s`: [CT] `CT1` (roamer) бросил `he` — nades.ai колл «Window → Window»
  - `t=37.3s`: [CT] `CT2` (rotator) бросил `inc` — задержать: вход A
  - `t=39.86s`: [CT] `CT2` (rotator) бросил `flash` — себе под пик CT2
  - `t=68.31s`: [T] `T3` (igl) бросил `flash` — флешка под выход — по знанию на «CT»
  - `t=72.11s`: [CT] `CT3` (anchorB) бросил `inc` — комбо по T3
  - `t=72.73s`: [T] `T3` (igl) бросил `flash` — себе под пик T3
  - `t=75.53s`: [T] `T3` (igl) бросил `he` — по инфе — выкурить
- **Детонации (16):**
  - `t=10.2s`: [CT] `CT0` `he` at (1242,1390) — задержать: вход A
  - `t=13.33s`: [CT] `CT4` `smoke` at (1030,995) — лайнап «про: смок Mid (по времени)»
  - `t=14.39s`: [CT] `CT3` `smoke` at (1310,1601) — nades.ai старт «CT Spawn → Palace»
  - `t=20.39s`: [CT] `CT3` `he` at (855,412) — лайнап «про: HE Stove (по времени)»
  - `t=25.31s`: [CT] `CT1` `inc` at (636,381) — лайнап «про: молотов B Apartments (по времени)»
  - `t=27.58s`: [T] `T3` `molly` at (1273,1400) — комбо по CT4
  - `t=29.34s`: [T] `T2` `flash` at (1288,1543) — комбо «A Pop: Balcony + A Default flashes» → Balcony
  - `t=32.5s`: [T] `T0` `flash` at (1097,1523) — под заход
  - `t=37.89s`: [CT] `CT1` `he` at (809,986) — nades.ai колл «Window → Window»
  - `t=39s`: [CT] `CT2` `inc` at (1228,1437) — задержать: вход A
  - `t=41.52s`: [CT] `CT2` `flash` at (1283,1374) — себе под пик CT2
  - `t=42.02s`: [CT] `CT0` `smoke` at (1315,1567) — задержать: на «Palace Exit»
  - `t=69.97s`: [T] `T3` `flash` at (856,1645) — флешка под выход — по знанию на «CT»
  - `t=73.05s`: [CT] `CT3` `inc` at (1005,1618) — комбо по T3
  - `t=74.39s`: [T] `T3` `flash` at (743,1629) — себе под пик T3
  - `t=77.19s`: [T] `T3` `he` at (734,1644) — по инфе — выкурить

## 6. Начало продвижения игроков T
- `t=29.34s`: `T0` (entry) -> `repos:killmove` (dSite=378)
- `t=29.34s`: `T2` (support) -> `stageA:Palace` (dSite=355)
- `t=29.34s`: `T3` (igl, C4) -> `stageA:T Ramp` (dSite=686)
- `t=29.34s`: `T4` (lurker) -> `repos:reload` (dSite=357)

## 7. Положение носителя C4 относительно entry и сайта
- `t=0.23s` (setup): C4=`T3` dSite=1079, живой entry=`T0` dSite=1047, post=`route:T Ramp`
- `t=2.23s` (setup): C4=`T3` dSite=953, живой entry=`T0` dSite=911, post=`route:T Ramp`
- `t=4.23s` (setup): C4=`T3` dSite=841, живой entry=`T0` dSite=785, post=`route:T Ramp`
- `t=6.23s` (setup): C4=`T3` dSite=693, живой entry=`T0` dSite=604, post=`stageA:T Ramp`
- `t=8.23s` (setup): C4=`T3` dSite=547, живой entry=`T0` dSite=544, post=`stageA:T Ramp`
- `t=10.23s` (setup): C4=`T3` dSite=506, живой entry=`T0` dSite=510, post=`stageA:T Ramp`
- `t=12.23s` (setup): C4=`T3` dSite=509, живой entry=`T0` dSite=499, post=`stageA:T Ramp`
- `t=14.23s` (setup): C4=`T3` dSite=505, живой entry=`T0` dSite=521, post=`stageA:T Ramp`
- `t=16.23s` (setup): C4=`T3` dSite=506, живой entry=`T0` dSite=442, post=`stageA:T Ramp`
- `t=18.23s` (setup): C4=`T3` dSite=505, живой entry=`T0` dSite=375, post=`stageA:T Ramp`
- `t=20.23s` (setup): C4=`T3` dSite=523, живой entry=`T0` dSite=375, post=`stageA:T Ramp`
- `t=22.23s` (setup): C4=`T3` dSite=560, живой entry=`T0` dSite=397, post=`stageA:T Ramp`
- `t=24.23s` (setup): C4=`T3` dSite=615, живой entry=`T0` dSite=397, post=`stageA:T Ramp`
- `t=26.23s` (setup): C4=`T3` dSite=680, живой entry=`T0` dSite=393, post=`stageA:T Ramp`
- `t=28.23s` (setup): C4=`T3` dSite=688, живой entry=`T0` dSite=375, post=`stageA:T Ramp`
- `t=30.23s` (execute): C4=`T3` dSite=685, живой entry=`T0` dSite=351, post=`stageA:T Ramp`
- `t=32.23s` (execute): C4=`T3` dSite=684, живой entry=`T0` dSite=373, post=`stageA:T Ramp`
- `t=34.23s` (execute): C4=`T3` dSite=666, живой entry=`T0` dSite=372, post=`plantspot`
- `t=36.23s` (execute): C4=`T3` dSite=534, живой entry=`T0` dSite=280, post=`plantspot`
- `t=38.23s` (execute): C4=`T3` dSite=393, живой entry=`T0` dSite=250, post=`plantspot`
- `t=40.23s` (setup): C4=`T3` dSite=329, живой entry=`T0` dSite=241, post=`plantspot`
- `t=42.23s` (setup): C4=`T3` dSite=395, живой entry=`T0` dSite=258, post=`stageA:T Ramp`
- `t=44.23s` (setup): C4=`T3` dSite=448, живой entry=`T0` dSite=215, post=`stageA:T Ramp`
- `t=46.23s` (setup): C4=`T3` dSite=588, живой entry=`T0` dSite=240, post=`stageA:T Ramp`
- `t=48.23s` (execute): C4=`T3` dSite=661, живой entry=`T0` dSite=324, post=`plantspot`
- `t=50.23s` (execute): C4=`T3` dSite=528, живой entry=`T0` dSite=289, post=`plantspot`
- `t=52.23s` (execute): C4=`T3` dSite=384, живой entry=`T0` dSite=314, post=`plantspot`
- `t=54.23s` (execute): C4=`T3` dSite=245, живой entry=`T0` dSite=300, post=`plantspot`
- `t=56.23s` (execute): C4=`T3` dSite=74, живой entry=`T0` dSite=290, post=`plantspot`
- `t=58.23s` (execute): C4=`T3` dSite=60, живой entry=`T0` dSite=233, post=`plantspot`

## 8. Реакция защиты CT
- `t=0.02s`: call=null, hypo=null
- `t=21.5s`: call={"logged":1,"site":"A","count":1,"tick":24401,"evTick":24401,"since":24401,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="pressureA"
- `t=26.52s`: call={"logged":1,"site":"A","count":0.3239398869452998,"tick":24661,"evTick":24721,"since":24401,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="pressureA"
- `t=26.94s`: call=null, hypo="pressureA"
- `t=27.58s`: call={"logged":1,"site":"A","count":0.025143471750197932,"tick":24790,"evTick":24790,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":1,"unacc":4}, hypo="pressureA"
- `t=28.69s`: call={"logged":1,"site":"A","count":1,"tick":24861,"evTick":24861,"since":24790,"sinceSite":"A","undefended":true,"bombSeen":false,"seen":0,"nades":1,"unacc":3}, hypo="anchorLossA"
- `t=28.73s`: call={"logged":1,"site":"A","count":1,"tick":24861,"evTick":24864,"since":24790,"sinceSite":"A","undefended":true,"bombSeen":false,"seen":0,"nades":1,"unacc":3}, hypo="pressureA"
- `t=29.7s`: call={"logged":1,"site":"A","count":1,"tick":24926,"evTick":24926,"since":24790,"sinceSite":"A","undefended":true,"bombSeen":false,"seen":1,"nades":1,"unacc":3}, hypo="pressureA"
- `t=32.53s`: call={"logged":1,"site":"A","count":1,"tick":25056,"evTick":25107,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":1,"unacc":3}, hypo="pressureA"
- `t=33.77s`: call={"logged":1,"site":"A","count":1,"tick":25186,"evTick":25186,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":3}, hypo="pressureA"
- `t=34.98s`: call={"logged":2,"site":"A","count":1.6532742211129516,"tick":25264,"evTick":25264,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":2}, hypo="pressureA"
- `t=36.23s`: call={"logged":3,"site":"A","count":2.588447346468456,"tick":25344,"evTick":25344,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":2,"nades":0,"unacc":1}, hypo="pressureA"
- `t=36.69s`: call={"logged":3,"site":"A","count":2.588447346468456,"tick":25344,"evTick":25373,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":2,"nades":0,"unacc":1}, hypo="wave1HitA"
- `t=38.27s`: call={"logged":3,"site":"A","count":1.503781393985264,"tick":25474,"evTick":25474,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":1}, hypo="wave1HitA"
- `t=38.69s`: call={"logged":3,"site":"A","count":1.503781393985264,"tick":25474,"evTick":25501,"since":24790,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":1}, hypo="pressureA"
- `t=38.92s`: call=null, hypo="pressureA"
- `t=39.17s`: call={"logged":3,"site":"A","count":1,"tick":25532,"evTick":25532,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":1}, hypo="pressureA"
- `t=46.08s`: call={"logged":3,"site":"A","count":2,"tick":25974,"evTick":25974,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":0}, hypo="pressureA"
- `t=48.11s`: call={"logged":3,"site":"A","count":1.2883197631454095,"tick":26104,"evTick":26104,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":1}, hypo="pressureA"
- `t=51.16s`: call={"logged":3,"site":"A","count":1.046288097917568,"tick":26299,"evTick":26299,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":1}, hypo="pressureA"
- `t=56.06s`: call={"logged":3,"site":"A","count":0.4771142903380678,"tick":26429,"evTick":26485,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":2}, hypo="pressureA"
- `t=65.84s`: call={"logged":3,"site":"A","count":1,"tick":27239,"evTick":27239,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0}, hypo="pressureA"
- `t=70.86s`: call={"logged":3,"site":"A","count":0.37331006437016184,"tick":27499,"evTick":27559,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0}, hypo="pressureA"
- `t=72.23s`: call={"logged":3,"site":"A","count":1,"tick":27648,"evTick":27648,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0}, hypo="pressureA"
- `t=77.31s`: call={"logged":3,"site":"A","count":1,"tick":27973,"evTick":27973,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":1}, hypo="pressureA"
- `t=80.36s`: call={"logged":3,"site":"A","count":0,"tick":28168,"evTick":28168,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":1}, hypo="pressureA"
- `t=83.11s`: call={"logged":3,"site":"A","count":2,"tick":28344,"evTick":28344,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":true,"seen":0,"nades":1}, hypo="wave1HitA"
- `t=84.13s`: call={"logged":3,"site":"A","count":2,"tick":28409,"evTick":28409,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":true,"seen":0,"nades":0}, hypo="wave1HitA"
- `t=88.11s`: call={"logged":3,"site":"A","count":0.3,"tick":28604,"evTick":28663,"since":25532,"sinceSite":"A","undefended":false,"bombSeen":true,"seen":0,"nades":0}, hypo="wave1HitA"
- Инциденты оголения 2-го сайта без кола: `0`

## 9. Причины изменения маршрутов и решений (по игрокам)
- Счётчик смен постов: {"T2":12,"T4":8,"CT3":14,"T1":2,"T0":28,"T3":19,"CT0":17,"CT4":10,"CT1":26,"CT2":11}
  - `t=2.72s` `T2`: `route:Palace Entry` → `route:Palace` (причина: -)
  - `t=2.84s` `T4`: `route:Palace Entry` → `route:Palace` (причина: -)
  - `t=3.23s` `CT3`: `anchor` → `lineup` (причина: -)
  - `t=3.3s` `T1`: `route:T Ramp` → `stageA:T Ramp` (причина: -)
  - `t=4.16s` `T0`: `route:T Ramp` → `stageA:T Ramp` (причина: -)
  - `t=4.92s` `T3`: `route:T Ramp` → `stageA:T Ramp` (причина: -)
  - `t=6s` `CT0`: `mid` → `lineup` (причина: -)
  - `t=6.11s` `CT4`: `anchor` → `lineup` (причина: -)
  - `t=6.42s` `CT0`: `lineup` → `-` (причина: -)
  - `t=6.44s` `CT0`: `-` → `mid` (причина: -)
  - `t=7.56s` `T2`: `route:Palace` → `stageA:Palace` (причина: -)
  - `t=8.13s` `CT3`: `lineup` → `-` (причина: -)
  - `t=8.14s` `CT3`: `-` → `anchor` (причина: -)
  - `t=8.53s` `CT0`: `mid` → `contact:swing` (причина: -)
  - `t=8.53s` `T0`: `stageA:T Ramp` → `contact:swing` (причина: -)
  - `t=8.69s` `T4`: `route:Palace` → `stageA:Palace` (причина: -)
  - `t=9.8s` `CT4`: `lineup` → `-` (причина: -)
  - `t=9.81s` `CT4`: `-` → `anchor` (причина: -)
  - `t=11.23s` `CT0`: `contact:swing` → `repos:hurt` (причина: -)
  - `t=11.23s` `T0`: `contact:swing` → `repos:hurt` (причина: -)
  - `t=12.11s` `CT3`: `anchor` → `lineup` (причина: -)
  - `t=12.92s` `T0`: `repos:hurt` → `stageA:T Ramp` (причина: -)
  - `t=14.14s` `CT0`: `repos:hurt` → `mid` (причина: -)
  - `t=14.28s` `T0`: `stageA:T Ramp` → `probePairA:T Ramp` (причина: -)
  - `t=14.28s` `T1`: `stageA:T Ramp` → `probeA:T Ramp` (причина: -)
  - `t=17.16s` `T2`: `stageA:Palace` → `probeA:Palace` (причина: -)
  - `t=18.73s` `CT3`: `lineup` → `-` (причина: -)
  - `t=18.75s` `CT3`: `-` → `anchor` (причина: -)
  - `t=19.84s` `CT1`: `set:roamer` → `lineup` (причина: -)
  - `t=20s` `T0`: `probePairA:T Ramp` → `lineup` (причина: -)
  - `t=20s` `T2`: `probeA:Palace` → `lineup:exec` (причина: -)
  - `t=20.02s` `CT4`: `anchor` → `ambush` (причина: -)
  - `t=20.95s` `CT2`: `set:rotator` → `probeInfo` (причина: -)
  - `t=23.88s` `CT1`: `lineup` → `-` (причина: -)
  - `t=23.89s` `CT1`: `-` → `set:roamer` (причина: -)
  - `t=24.09s` `CT4`: `ambush` → `backstab` (причина: -)
  - `t=25s` `T0`: `lineup` → `-` (причина: -)
  - `t=25.02s` `T0`: `-` → `probePairA:T Ramp` (причина: -)
  - `t=25.42s` `CT2`: `probeInfo` → `rotate` (причина: -)
  - `t=25.42s` `CT4`: `backstab` → `anchor` (причина: -)

## 10. Оставшиеся гранаты (резерв) к завершению раунда
- `T0` (entry, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
- `T1` (awp, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
- `T2` (support, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
- `T3` (igl, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
- `T4` (lurker, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}

## 11. Итог исполнения тактического замысла
- **Победитель раунда:** `CT`, причина: `defuse`
- **Выход execute:** t=29.34s, **Плент:** t=59.58s, **Первый контакт:** t=8.42s
- **Фраги (8):** 26.19s CT4->T1(FAMAS), 28.67s T0->CT4(TEC9), 37.25s CT2->T4(M4), 38.91s CT0->T2(M4S), 39.8s T0->CT0(TEC9), 46.06s T0->CT2(TEC9), 65.14s CT1->T0(M4), 79.88s CT3->T3(M4S)
