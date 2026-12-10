# Хронология раунда: mirage (seed=19, round=3, mode=2d)

## 1. Выбранная тактика и комбинация
- **Тактика T:** `splitA_tetris` (Сплит A: Ramp + Palace), стиль `split`, целевой сайт `A`
- **Комбо-план выхода:** `Stairs Jungle Exec: Balcony + 3 flashes` (mode=`split`, variant=`full`, slotsAssigned=1, critCount=0)
- **Сетап CT:** `ctRot_131`

## 2. Закупленные гранаты и остаток денег (на момент старта live)
- **Экономика:** T=`full`, CT=`full`
  - `T0` (entry): AK, $750, гранаты: {"smoke":1,"flash":1,"he":1,"molly":1,"inc":0}
  - `T1` (awp): AK, $200, гранаты: {"smoke":1,"flash":2,"he":0,"molly":0,"inc":0}
  - `T2` (support): AK, $2000, гранаты: {"smoke":1,"flash":2,"he":1,"molly":0,"inc":0}
  - `T3` (igl, C4): AK, $300, гранаты: {"smoke":1,"flash":2,"he":0,"molly":1,"inc":0}
  - `T4` (lurker): AK, $500, гранаты: {"smoke":1,"flash":2,"he":0,"molly":1,"inc":0}

## 3. Роли игроков и носитель C4
- `T0`: роль=`entry`, C4=нет
- `T1`: роль=`awp`, C4=нет
- `T2`: роль=`support`, C4=нет
- `T3`: роль=`igl`, C4=**ДА**
- `T4`: роль=`lurker`, C4=нет

## 4. Готовность к выходу (точки подготовки / лайнапов)
- `t=2.28s`: T4 (lurker) — на точке lineup
- `t=23.11s`: T1 (awp) — на точке lineup
- `t=27.17s`: T3 (igl) — на точке lineup:exec
- `t=28.61s`: T1 (awp) — на точке lineup:exec

## 5. Жизненный цикл каждой гранаты (назначение → готовность → бросок → детонация → эффект → использование)
- **EXU#1** [molly] `T3` (в любимый угол CT1): stage=`failed`, state=`failed`, crit=false, stages={"planned":11122,"bought":11122,"assigned":13795,"ready_to_throw":13795,"failed":13825}, failWhy="не кинуть: не долетит: стена / потолок"
- **EXU#2** [flash] `T4` (под пик): stage=`failed`, state=`failed`, crit=false, stages={"planned":11122,"bought":11122,"assigned":13795,"failed":14436}, failWhy="не дошёл до точки броска за срок"
- **EXU#3** [smoke] `T1` (nades.ai выход «T Roof → CT»): stage=`effect_used`, state=`ready`, crit=true, stages={"planned":11122,"bought":11122,"assigned":13809,"thrown":13809,"detonated":14337,"effect_active":14377,"effect_used":14377}
- **EXU#4** [smoke] `T2` (nades.ai выход «A Default → CT Spawn»): stage=`effect_used`, state=`ready`, crit=false, stages={"planned":11122,"bought":11122,"assigned":13809,"thrown":13876,"detonated":14270,"effect_active":14310,"effect_used":14310}
- **EXU#5** [flash] `T1` (комбо «Stairs Jungle Exec: Balcony + 3 flashes» → Ramp): stage=`failed`, state=`failed`, crit=false, stages={"planned":11122,"bought":11122,"assigned":13819,"ready_to_throw":13866,"failed":13917}, failWhy="не кинуть: не долетит: стена / потолок"
- **Фактические броски (16):**
  - `t=2.33s`: [T] `T4` (lurker) бросил `smoke` — лайнап «про: смок Catwalk (инста)»
  - `t=7.84s`: [CT] `CT0` (mid) бросил `smoke` — nades.ai старт «CT Spawn → Palace»
  - `t=9.84s`: [CT] `CT2` (rotator) бросил `flash` — nades.ai старт «Window → Mid»
  - `t=11.25s`: [CT] `CT1` (roamer) бросил `smoke` — лайнап «про: смок Underpath (по времени)»
  - `t=23.19s`: [T] `T1` (awp) бросил `flash` — лайнап «про: флешка Cross (сетап)»
  - `t=26.94s`: [T] `T2` (support) бросил `flash` — флешка под выход — типичное место на «Firebox»
  - `t=26.97s`: [CT] `CT3` (anchorB) бросил `smoke` — nades.ai колл «B Default → B Apartments»
  - `t=26.98s`: [T] `T1` (awp) бросил `smoke` — nades.ai выход «T Roof → CT»
  - `t=27.3s`: [T] `T3` (igl) бросил `smoke` — смок под плант — точку видно с на «A Site»
  - `t=28.03s`: [T] `T2` (support) бросил `smoke` — nades.ai выход «A Default → CT Spawn»
  - `t=28.69s`: [T] `T0` (entry) бросил `smoke` — лайнап «про: смок Cross (выход, A)»
  - `t=41.61s`: [T] `T4` (lurker) бросил `molly` — по инфе — выкурить
  - `t=41.64s`: [T] `T3` (igl) бросил `flash` — иду в бой — «A Site»
  - `t=43.78s`: [T] `T4` (lurker) бросил `flash` — флешка под выход — по знанию на «Van»
  - `t=50.16s`: [T] `T4` (lurker) бросил `flash` — флешка под выход — типичное место на «Bench»
  - `t=79.42s`: [T] `T3` (igl) бросил `flash` — флешка под выход — по знанию на «Kitchen»
- **Детонации (16):**
  - `t=8.41s`: [T] `T4` `smoke` at (1329,864) — лайнап «про: смок Catwalk (инста)»
  - `t=11.5s`: [CT] `CT2` `flash` at (867,935) — nades.ai старт «Window → Mid»
  - `t=14.13s`: [CT] `CT0` `smoke` at (1310,1600) — nades.ai старт «CT Spawn → Palace»
  - `t=15.48s`: [CT] `CT1` `smoke` at (897,775) — лайнап «про: смок Underpath (по времени)»
  - `t=24.84s`: [T] `T1` `flash` at (1024,1298) — лайнап «про: флешка Cross (сетап)»
  - `t=28.59s`: [T] `T2` `flash` at (1162,1583) — флешка под выход — типичное место на «Firebox»
  - `t=30.75s`: [CT] `CT3` `smoke` at (731,386) — nades.ai колл «B Default → B Apartments»
  - `t=33.14s`: [T] `T3` `smoke` at (1093,1554) — смок под плант — точку видно с на «A Site»
  - `t=34.19s`: [T] `T2` `smoke` at (698,1605) — nades.ai выход «A Default → CT Spawn»
  - `t=34.94s`: [T] `T0` `smoke` at (1034,1339) — лайнап «про: смок Cross (выход, A)»
  - `t=35.23s`: [T] `T1` `smoke` at (904,1661) — nades.ai выход «T Roof → CT»
  - `t=43.3s`: [T] `T3` `flash` at (857,1636) — иду в бой — «A Site»
  - `t=43.3s`: [T] `T4` `molly` at (402,492) — по инфе — выкурить
  - `t=45.44s`: [T] `T4` `flash` at (532,388) — флешка под выход — по знанию на «Van»
  - `t=51.81s`: [T] `T4` `flash` at (678,420) — флешка под выход — типичное место на «Bench»
  - `t=81.08s`: [T] `T3` `flash` at (632,930) — флешка под выход — по знанию на «Kitchen»

## 6. Начало продвижения игроков T
- `t=26.75s`: `T0` (entry) -> `repos:hurt` (dSite=371)
- `t=26.75s`: `T1` (awp) -> `siteholdA:Stairs` (dSite=539)
- `t=26.75s`: `T2` (support) -> `siteholdA:A Site` (dSite=200)
- `t=26.75s`: `T3` (igl, C4) -> `stageA:T Ramp` (dSite=682)
- `t=26.75s`: `T4` (lurker) -> `lurkStageB` (dSite=1162)

## 7. Положение носителя C4 относительно entry и сайта
- `t=1.22s` (setup): C4=`T3` dSite=1024, живой entry=`T0` dSite=945, post=`route:T Ramp`
- `t=3.22s` (setup): C4=`T3` dSite=937, живой entry=`T0` dSite=822, post=`route:T Ramp`
- `t=5.22s` (setup): C4=`T3` dSite=814, живой entry=`T0` dSite=671, post=`route:T Ramp`
- `t=7.22s` (setup): C4=`T3` dSite=662, живой entry=`T0` dSite=553, post=`stageA:T Ramp`
- `t=9.22s` (setup): C4=`T3` dSite=545, живой entry=`T0` dSite=546, post=`stageA:T Ramp`
- `t=11.22s` (setup): C4=`T3` dSite=505, живой entry=`T0` dSite=547, post=`stageA:T Ramp`
- `t=13.22s` (setup): C4=`T3` dSite=504, живой entry=`T0` dSite=546, post=`stageA:T Ramp`
- `t=15.22s` (setup): C4=`T3` dSite=509, живой entry=`T0` dSite=546, post=`stageA:T Ramp`
- `t=17.22s` (setup): C4=`T3` dSite=511, живой entry=`T0` dSite=547, post=`stageA:T Ramp`
- `t=19.22s` (setup): C4=`T3` dSite=512, живой entry=`T0` dSite=474, post=`stageA:T Ramp`
- `t=21.22s` (setup): C4=`T3` dSite=526, живой entry=`T0` dSite=398, post=`stageA:T Ramp`
- `t=23.22s` (setup): C4=`T3` dSite=590, живой entry=`T0` dSite=373, post=`stageA:T Ramp`
- `t=25.22s` (setup): C4=`T3` dSite=681, живой entry=`T0` dSite=372, post=`stageA:T Ramp`
- `t=27.22s` (execute): C4=`T3` dSite=687, живой entry=`T0` dSite=352, post=`-`
- `t=29.22s` (execute): C4=`T3` dSite=576, живой entry=`T0` dSite=330, post=`plantspot`
- `t=31.22s` (execute): C4=`T3` dSite=455, живой entry=`T0` dSite=332, post=`plantspot`
- `t=33.22s` (execute): C4=`T3` dSite=355, живой entry=`T0` dSite=272, post=`utilWait`
- `t=35.22s` (execute): C4=`T3` dSite=320, живой entry=`T0` dSite=252, post=`plantspot`
- `t=37.22s` (execute): C4=`T3` dSite=242, живой entry=`T0` dSite=198, post=`plantspot`
- `t=39.22s` (execute): C4=`T3` dSite=257, живой entry=`T0` dSite=203, post=`plantspot`
- `t=41.22s` (execute): C4=`T3` dSite=196, живой entry=`T0` dSite=180, post=`plantspot`
- `t=43.22s` (execute): C4=`T3` dSite=142, живой entry=`T0` dSite=226, post=`plantspot`
- `t=45.22s` (execute): C4=`T3` dSite=121, живой entry=`T0` dSite=126, post=`repos:hurt`
- `t=47.22s` (execute): C4=`T3` dSite=84, живой entry=`T0` dSite=106, post=`plantspot`
- `t=49.22s` (execute): C4=`T3` dSite=74, живой entry=`T0` dSite=71, post=`plantspot`

## 8. Реакция защиты CT
- `t=0.02s`: call=null, hypo=null
- `t=9.72s`: call=null, hypo="pressureA"
- `t=17.72s`: call=null, hypo="wave1PauseWave2A"
- `t=25.59s`: call={"logged":1,"site":"A","count":1,"tick":13720,"evTick":13720,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="pressureA"
- `t=25.72s`: call={"logged":2,"site":"A","count":1.5755035416223109,"tick":13728,"evTick":13728,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":3}, hypo="pressureA"
- `t=26.75s`: call={"logged":2,"site":"A","count":1.5447472836822271,"tick":13793,"evTick":13794,"since":13720,"sinceSite":"A","undefended":true,"bombSeen":false,"seen":0,"nades":0,"unacc":3}, hypo="anchorLossA"
- `t=27.31s`: call={"logged":2,"site":"A","count":2.1115236803889275,"tick":13808,"evTick":13830,"since":13720,"sinceSite":"A","undefended":true,"bombSeen":false,"seen":0,"nades":0,"unacc":3}, hypo="pressureA"
- `t=27.47s`: call={"logged":3,"site":"A","count":2.864011328201741,"tick":13840,"evTick":13840,"since":13720,"sinceSite":"A","undefended":true,"bombSeen":false,"seen":1,"nades":0,"unacc":2}, hypo="pressureA"
- `t=28.48s`: call={"logged":3,"site":"A","count":2.3756926999194548,"tick":13905,"evTick":13905,"since":13720,"sinceSite":"A","undefended":true,"bombSeen":false,"seen":1,"nades":0,"unacc":3}, hypo="pressureA"
- `t=31.06s`: call={"logged":3,"site":"A","count":1.9875403058249503,"tick":14035,"evTick":14070,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":3}, hypo="pressureA"
- `t=33.56s`: call={"logged":3,"site":"A","count":1.2916864923608955,"tick":14230,"evTick":14230,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":1,"unacc":4}, hypo="pressureA"
- `t=34.58s`: call={"logged":3,"site":"A","count":1.5173100418178365,"tick":14295,"evTick":14295,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":2,"unacc":3}, hypo="pressureA"
- `t=35.59s`: call={"logged":3,"site":"A","count":1.191569733491633,"tick":14360,"evTick":14360,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":4,"unacc":4}, hypo="pressureA"
- `t=35.97s`: call={"logged":3,"site":"A","count":2.0771974535891786,"tick":14384,"evTick":14384,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":2,"nades":4,"unacc":3}, hypo="wave1HitA"
- `t=36.98s`: call={"logged":3,"site":"A","count":1.074516481719911,"tick":14449,"evTick":14449,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":4,"unacc":3}, hypo="wave1HitA"
- `t=37.72s`: call={"logged":3,"site":"A","count":2.104202978371177,"tick":14496,"evTick":14496,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":2,"nades":4,"unacc":2}, hypo="wave1HitA"
- `t=38.97s`: call={"logged":3,"site":"A","count":3.1529285578872077,"tick":14576,"evTick":14576,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":4,"unacc":1}, hypo="wave1HitA"
- `t=39.98s`: call={"logged":3,"site":"A","count":3.1007425967836753,"tick":14641,"evTick":14641,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":3,"unacc":1}, hypo="wave1HitA"
- `t=40.95s`: call={"logged":3,"site":"A","count":3.1007425967836753,"tick":14641,"evTick":14703,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":3,"unacc":1}, hypo="pressureA"
- `t=41s`: call={"logged":3,"site":"A","count":2.9096609922125936,"tick":14706,"evTick":14706,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":1,"unacc":1}, hypo="pressureA"
- `t=42.02s`: call={"logged":3,"site":"A","count":2.6502816369757056,"tick":14771,"evTick":14771,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":1}, hypo="pressureA"
- `t=42.72s`: call={"logged":3,"site":"A","count":3.078905874863267,"tick":14816,"evTick":14816,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":2,"nades":0,"unacc":1}, hypo="pressureA"
- `t=46.78s`: call={"logged":3,"site":"A","count":2.226021075854078,"tick":15076,"evTick":15076,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":2,"nades":0,"unacc":2}, hypo="pressureA"
- `t=48.73s`: call={"logged":3,"site":"A","count":2.130736556602642,"tick":15141,"evTick":15201,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":2,"nades":0,"unacc":2}, hypo="anchorLossA"
- `t=48.81s`: call={"logged":3,"site":"A","count":2.0210486251162365,"tick":15206,"evTick":15206,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":2}, hypo="anchorLossA"
- `t=50.97s`: call={"logged":3,"site":"A","count":3.3449404515558854,"tick":15344,"evTick":15344,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0}, hypo="anchorLossA"
- `t=53s`: call={"logged":3,"site":"A","count":2.0752816998865455,"tick":15474,"evTick":15399,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0}, hypo="anchorLossA"
- `t=53.72s`: call={"logged":3,"site":"A","count":1.0990256932971534,"tick":15474,"evTick":15399,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0}, hypo="anchorLossA"
- `t=86.22s`: call={"logged":3,"site":"A","count":0.7077741354703904,"tick":15474,"evTick":15399,"since":13720,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":0}, hypo="pressureB"
- `t=88.22s`: call={"logged":0,"site":"B","count":2,"tick":17728,"evTick":17728,"since":17728,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":2,"nades":0}, hypo="wave1HitB"
- `t=88.72s`: call={"logged":0,"site":"B","count":2,"tick":17728,"evTick":17760,"since":17728,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":2,"nades":0}, hypo="pressureB"
- `t=89.23s`: call={"logged":0,"site":"B","count":1.1880428332369775,"tick":17793,"evTick":17793,"since":17728,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":1,"nades":0}, hypo="pressureB"
- `t=89.47s`: call={"logged":0,"site":"B","count":2,"tick":17808,"evTick":17808,"since":17728,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":2,"nades":0}, hypo="wave1HitB"
- Инциденты оголения 2-го сайта без кола: `0`

## 9. Причины изменения маршрутов и решений (по игрокам)
- Счётчик смен постов: {"T4":18,"CT0":5,"CT2":11,"T2":11,"T0":19,"T1":20,"T3":13,"CT1":11,"CT3":6,"CT4":2}
  - `t=0.31s` `T4`: `route:Side Alley` → `lineup` (причина: -)
  - `t=2.22s` `CT0`: `mid` → `lineup` (причина: -)
  - `t=2.22s` `CT2`: `set:rotator` → `lineup` (причина: -)
  - `t=2.33s` `T4`: `lineup` → `-` (причина: -)
  - `t=2.34s` `T4`: `-` → `route:Side Alley` (причина: -)
  - `t=2.66s` `T2`: `route:Palace Entry` → `route:Palace` (причина: -)
  - `t=3.63s` `T0`: `route:T Ramp` → `stageA:T Ramp` (причина: -)
  - `t=4.03s` `T1`: `route:T Ramp` → `stageA:T Ramp` (причина: -)
  - `t=5.14s` `T4`: `route:Side Alley` → `route:Apps Ramp` (причина: -)
  - `t=5.52s` `T3`: `route:T Ramp` → `stageA:T Ramp` (причина: -)
  - `t=7.06s` `T4`: `route:Apps Ramp` → `route:House` (причина: -)
  - `t=7.84s` `CT0`: `lineup` → `-` (причина: -)
  - `t=7.86s` `CT0`: `-` → `mid` (причина: -)
  - `t=8.2s` `CT1`: `set:roamer` → `lineup` (причина: -)
  - `t=8.22s` `T2`: `route:Palace` → `stageA:Palace` (причина: -)
  - `t=9.84s` `CT2`: `lineup` → `-` (причина: -)
  - `t=9.86s` `CT2`: `-` → `set:rotator` (причина: -)
  - `t=11s` `CT3`: `anchor` → `lineup` (причина: -)
  - `t=11.25s` `CT1`: `lineup` → `-` (причина: -)
  - `t=11.27s` `CT1`: `-` → `set:roamer` (причина: -)
  - `t=11.3s` `T4`: `route:House` → `route:T Apps` (причина: -)
  - `t=14.77s` `T4`: `route:T Apps` → `route:Stove` (причина: -)
  - `t=15.47s` `CT3`: `lineup` → `-` (причина: -)
  - `t=15.48s` `CT3`: `-` → `anchor` (причина: -)
  - `t=17.28s` `T0`: `stageA:T Ramp` → `probePairA:T Ramp` (причина: -)
  - `t=17.28s` `T1`: `stageA:T Ramp` → `probeA:T Ramp` (причина: -)
  - `t=18.41s` `T2`: `stageA:Palace` → `probeA:Palace` (причина: -)
  - `t=21.41s` `T1`: `probeA:T Ramp` → `lineup` (причина: -)
  - `t=22.36s` `T2`: `probeA:Palace` → `lineup` (причина: -)
  - `t=22.44s` `T0`: `probePairA:T Ramp` → `contact:swing` (причина: -)
  - `t=22.59s` `T4`: `route:Stove` → `route:B Apartments` (причина: -)
  - `t=22.7s` `CT2`: `set:rotator` → `ambush` (причина: -)
  - `t=23.19s` `T1`: `lineup` → `-` (причина: -)
  - `t=23.2s` `T1`: `-` → `stageA:T Ramp` (причина: -)
  - `t=23.91s` `T2`: `lineup` → `contact:hold` (причина: -)
  - `t=24.58s` `CT4`: `anchor` → `contact:hold` (причина: -)
  - `t=24.63s` `CT4`: `contact:hold` → `repos:lowhp` (причина: -)
  - `t=25.52s` `T4`: `route:B Apartments` → `lurkStageB` (причина: -)
  - `t=25.56s` `CT2`: `ambush` → `backstab` (причина: -)
  - `t=25.66s` `CT0`: `mid` → `repos:flank` (причина: -)

## 10. Оставшиеся гранаты (резерв) к завершению раунда
- `T0` (entry, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
- `T1` (awp, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
- `T2` (support, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}
- `T3` (igl, alive=true): {"smoke":0,"flash":0,"he":0,"molly":1,"inc":0}
- `T4` (lurker, alive=true): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}

## 11. Итог исполнения тактического замысла
- **Победитель раунда:** `T`, причина: `bomb`
- **Выход execute:** t=26.75s, **Плент:** t=50.77s, **Первый контакт:** t=22.16s
- **Фраги (5):** 26.73s T0->CT4(AK), 27.97s T2->CT0(AK), 36.63s CT2->T2(M4), 37.94s T0->CT2(AK), 43.83s T0->CT1(AK)
