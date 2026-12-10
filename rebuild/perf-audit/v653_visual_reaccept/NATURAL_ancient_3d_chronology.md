# Хронология раунда: ancient (seed=19, round=3, mode=3d)

## 1. Выбранная тактика и комбинация
- **Тактика T:** `defB` (Дефолт → B), стиль `default`, целевой сайт `B`
- **Комбо-план выхода:** `A CT smoke + Donut smoke + A Main flash` (mode=`split`, variant=`full`, slotsAssigned=3, critCount=2)
- **Сетап CT:** `retakeB`

## 2. Закупленные гранаты и остаток денег (на момент старта live)
- **Экономика:** T=`full`, CT=`full`
  - `T0` (entry): AK, $100, гранаты: {"smoke":1,"flash":2,"he":1,"molly":0,"inc":0}
  - `T1` (awp): AK, $100, гранаты: {"smoke":1,"flash":2,"he":1,"molly":0,"inc":0}
  - `T2` (support): AK, $100, гранаты: {"smoke":1,"flash":2,"he":1,"molly":0,"inc":0}
  - `T3` (igl, C4): AK, $50, гранаты: {"smoke":1,"flash":1,"he":0,"molly":0,"inc":0}
  - `T4` (lurker): AK, $500, гранаты: {"smoke":1,"flash":1,"he":1,"molly":1,"inc":0}

## 3. Роли игроков и носитель C4
- `T0`: роль=`entry`, C4=нет
- `T1`: роль=`awp`, C4=нет
- `T2`: роль=`support`, C4=нет
- `T3`: роль=`igl`, C4=**ДА**
- `T4`: роль=`lurker`, C4=нет

## 4. Готовность к выходу (точки подготовки / лайнапов)
- `t=3.38s`: T4 (lurker) — на точке lineup
- `t=7.44s`: T1 (awp) — на точке lineup
- `t=54.33s`: T2 (support) — на точке lineup:exec
- `t=57.08s`: T0 (entry) — на точке lineup
- `t=57.36s`: T1 (awp) — на точке lineup:exec

## 5. Жизненный цикл каждой гранаты (назначение → готовность → бросок → детонация → эффект → использование)
- **EXU#1** [smoke] `T1` (комбо «A CT smoke + Donut smoke + A Main flash» → A CT): stage=`failed`, state=`failed`, crit=false, stages={"planned":9541,"bought":9541,"assigned":13069,"ready_to_throw":14112,"failed":14176}, failWhy="не кинуть: не долетит: стена / потолок"
- **EXU#2** [smoke] `T2` (комбо «A CT smoke + Donut smoke + A Main flash» → Donut): stage=`failed`, state=`failed`, crit=true, stages={"planned":9541,"bought":9541,"assigned":13069,"ready_to_throw":13968,"thrown":13986,"failed":14122}, failWhy="другой этаж (dz=692)"
- **EXU#3** [flash] `T2` (комбо «A CT smoke + Donut smoke + A Main flash» → A Main): stage=`failed`, state=`failed`, crit=false, stages={"planned":9541,"bought":9541,"assigned":13069,"ready_to_throw":14108,"failed":14173}, failWhy="не кинуть: не долетит: стена / потолок"
- **Фактические броски (10):**
  - `t=3.42s`: [T] `T4` (lurker) бросил `smoke` — лайнап «про: смок Chamber Lane (сетап, B)»
  - `t=9.59s`: [CT] `CT1` (mid) бросил `he` — лайнап «про: HE Lower Mid (по времени)»
  - `t=10.02s`: [CT] `CT0` (rotator) бросил `he` — лайнап «про: HE T Lower (по времени)»
  - `t=16.27s`: [CT] `CT3` (roamer) бросил `flash` — лайнап «про: флешка Mid (по времени)»
  - `t=26.13s`: [CT] `CT2` (anchorB) бросил `smoke` — лайнап «про: смок Ramp (по времени)»
  - `t=28.39s`: [T] `T1` (awp) бросил `flash` — лайнап «про: флешка Mid (сетап, B)»
  - `t=29.48s`: [T] `T1` (awp) бросил `flash` — лайнап «про: флешка ? (сетап)»
  - `t=44.81s`: [CT] `CT4` (anchorA) бросил `flash` — флешка под выход на врага рядом
  - `t=54.45s`: [T] `T2` (support) бросил `smoke` — комбо «A CT smoke + Donut smoke + A Main flash» → Donut
  - `t=75.06s`: [T] `T1` (awp) бросил `smoke` — иду в бой — «Triple Box»
- **Детонации (10):**
  - `t=9.48s`: [T] `T4` `smoke` at (840,954) — лайнап «про: смок Chamber Lane (сетап, B)»
  - `t=11.25s`: [CT] `CT1` `he` at (780,1183) — лайнап «про: HE Lower Mid (по времени)»
  - `t=11.67s`: [CT] `CT0` `he` at (1487,1026) — лайнап «про: HE T Lower (по времени)»
  - `t=17.92s`: [CT] `CT3` `flash` at (1041,1085) — лайнап «про: флешка Mid (по времени)»
  - `t=29.14s`: [CT] `CT2` `smoke` at (1642,956) — лайнап «про: смок Ramp (по времени)»
  - `t=30.05s`: [T] `T1` `flash` at (929,996) — лайнап «про: флешка Mid (сетап, B)»
  - `t=31.14s`: [T] `T1` `flash` at (875,1214) — лайнап «про: флешка ? (сетап)»
  - `t=46.47s`: [CT] `CT4` `flash` at (609,618) — флешка под выход на врага рядом
  - `t=56.58s`: [T] `T2` `smoke` at (421,891) — комбо «A CT smoke + Donut smoke + A Main flash» → Donut
  - `t=83.11s`: [T] `T1` `smoke` at (623,720) — иду в бой — «Triple Box»

## 6. Начало продвижения игроков T
- `t=40.11s`: `T4` (lurker) -> `backstab` (dSite=279)
- `t=47.11s`: `T0` (entry) -> `clearA:Triple Box` (dSite=1035)
- `t=52.67s`: `T3` (igl, C4) -> `plantspot` (dSite=746)
- `t=57.38s`: `T2` (support) -> `siteholdA:Boost` (dSite=792)
- `t=60.36s`: `T1` (awp) -> `siteholdA:Def` (dSite=1316)

## 7. Положение носителя C4 относительно entry и сайта
- `t=1.92s` (setup): C4=`T3` dSite=1030, живой entry=`T0` dSite=997, post=`default:A Stairs`
- `t=3.92s` (setup): C4=`T3` dSite=992, живой entry=`T0` dSite=824, post=`default:A Stairs`
- `t=5.92s` (setup): C4=`T3` dSite=1002, живой entry=`T0` dSite=754, post=`default:A Stairs`
- `t=7.92s` (setup): C4=`T3` dSite=1011, живой entry=`T0` dSite=641, post=`default:A Stairs`
- `t=9.92s` (setup): C4=`T3` dSite=1087, живой entry=`T0` dSite=526, post=`default:A Stairs`
- `t=11.92s` (setup): C4=`T3` dSite=1112, живой entry=`T0` dSite=498, post=`default:A Stairs`
- `t=13.92s` (setup): C4=`T3` dSite=1107, живой entry=`T0` dSite=501, post=`default:A Stairs`
- `t=15.92s` (setup): C4=`T3` dSite=1110, живой entry=`T0` dSite=501, post=`default:A Stairs`
- `t=17.92s` (setup): C4=`T3` dSite=1108, живой entry=`T0` dSite=498, post=`default:A Stairs`
- `t=19.92s` (setup): C4=`T3` dSite=1109, живой entry=`T0` dSite=496, post=`default:A Stairs`
- `t=21.92s` (setup): C4=`T3` dSite=1108, живой entry=`T0` dSite=450, post=`default:A Stairs`
- `t=23.92s` (setup): C4=`T3` dSite=1111, живой entry=`T0` dSite=423, post=`default:A Stairs`
- `t=25.92s` (setup): C4=`T3` dSite=1115, живой entry=`T0` dSite=374, post=`default:A Stairs`
- `t=27.92s` (setup): C4=`T3` dSite=1108, живой entry=`T0` dSite=353, post=`default:A Stairs`
- `t=29.92s` (setup): C4=`T3` dSite=1115, живой entry=`T0` dSite=361, post=`stageB`
- `t=31.92s` (setup): C4=`T3` dSite=1084, живой entry=`T0` dSite=430, post=`stageB`
- `t=33.92s` (setup): C4=`T3` dSite=986, живой entry=`T0` dSite=403, post=`stageB`
- `t=35.92s` (setup): C4=`T3` dSite=997, живой entry=`T0` dSite=423, post=`stageB`
- `t=37.92s` (setup): C4=`T3` dSite=934, живой entry=`T0` dSite=410, post=`stageB`
- `t=39.92s` (setup): C4=`T3` dSite=923, живой entry=`T0` dSite=371, post=`stageB`
- `t=41.92s` (execute): C4=`T3` dSite=1016, живой entry=`T0` dSite=1035, post=`bombWait`
- `t=43.92s` (execute): C4=`T3` dSite=876, живой entry=`T0` dSite=1035, post=`bombWait`
- `t=45.92s` (execute): C4=`T3` dSite=743, живой entry=`T0` dSite=1035, post=`bombWait`
- `t=47.92s` (execute): C4=`T3` dSite=700, живой entry=`T0` dSite=1021, post=`bombWait`
- `t=49.92s` (execute): C4=`T3` dSite=752, живой entry=`T0` dSite=908, post=`bombWait`
- `t=51.92s` (execute): C4=`T3` dSite=757, живой entry=`T0` dSite=764, post=`bombWait`
- `t=53.92s` (execute): C4=`T3` dSite=672, живой entry=`T0` dSite=667, post=`plantspot`
- `t=55.92s` (execute): C4=`T3` dSite=537, живой entry=`T0` dSite=603, post=`plantspot`
- `t=57.92s` (execute): C4=`T3` dSite=504, живой entry=`T0` dSite=546, post=`repos:hurt`
- `t=59.92s` (execute): C4=`T3` dSite=450, живой entry=`T0` dSite=460, post=`repos:hurt`
- `t=61.92s` (execute): C4=`T3` dSite=454, живой entry=`T0` dSite=424, post=`repos:hurt`
- `t=63.92s` (execute): C4=`T3` dSite=459, живой entry=`T0` dSite=376, post=`plantspot`
- `t=65.92s` (execute): C4=`T3` dSite=489, живой entry=`T0` dSite=360, post=`plantspot`
- `t=67.92s` (execute): C4=`T3` dSite=411, живой entry=`T0` dSite=278, post=`plantspot`
- `t=69.92s` (execute): C4=`T3` dSite=266, живой entry=`T0` dSite=179, post=`plantspot`
- `t=71.92s` (execute): C4=`T3` dSite=143, живой entry=`T0` dSite=101, post=`plantspot`
- `t=73.92s` (execute): C4=`T3` dSite=53, живой entry=`T0` dSite=114, post=`plantspot`
- `t=75.92s` (execute): C4=`T3` dSite=53, живой entry=`T0` dSite=139, post=`plantspot`

## 8. Реакция защиты CT
- `t=0.02s`: call=null, hypo=null
- `t=26.8s`: call={"logged":1,"site":"B","count":1,"tick":12216,"evTick":12216,"since":12216,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="pressureB"
- `t=28.83s`: call={"logged":1,"site":"B","count":1.0203622413100675,"tick":12346,"evTick":12346,"since":12216,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":4}, hypo="pressureB"
- `t=35.94s`: call={"logged":1,"site":"B","count":1,"tick":12801,"evTick":12801,"since":12216,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="pressureB"
- `t=38.02s`: call={"logged":1,"site":"B","count":1,"tick":12931,"evTick":12933,"since":12216,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="wave1PauseWave2A"
- `t=40.02s`: call={"logged":1,"site":"B","count":0.9605880809947849,"tick":12931,"evTick":12933,"since":12216,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":3}, hypo="pressureA"
- `t=42.42s`: call={"logged":1,"site":"B","count":0.4989886821247637,"tick":12931,"evTick":12933,"since":12216,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="pressureA"
- `t=42.44s`: call={"logged":1,"site":"A","count":1,"tick":13217,"evTick":13217,"since":13217,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":4}, hypo="pressureA"
- `t=44.42s`: call=null, hypo="wave1PauseWave2B"
- `t=44.92s`: call={"logged":1,"site":"A","count":1.0380304954014719,"tick":13376,"evTick":13376,"since":13376,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":1,"nades":0,"unacc":4}, hypo="wave1PauseWave2B"
- `t=45.59s`: call=null, hypo="wave1PauseWave2B"
- `t=49.02s`: call=null, hypo="wave1PauseWave2A"
- `t=50.88s`: call={"logged":1,"site":"B","count":1,"tick":13757,"evTick":13757,"since":13757,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":3}, hypo="wave1PauseWave2A"
- `t=51.02s`: call={"logged":1,"site":"B","count":1,"tick":13757,"evTick":13766,"since":13757,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":3}, hypo="pressureB"
- `t=55.42s`: call={"logged":1,"site":"B","count":0.38391932025551795,"tick":14017,"evTick":14047,"since":13757,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="wave1PauseWave2A"
- `t=57.42s`: call={"logged":1,"site":"B","count":0.3616232007741928,"tick":14017,"evTick":14047,"since":13757,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="fakePivotA"
- `t=62.59s`: call={"logged":1,"site":"B","count":0.34994563781656324,"tick":14017,"evTick":14047,"since":13757,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="splitAttackA"
- `t=64.59s`: call={"logged":1,"site":"B","count":0.34994563781656324,"tick":14017,"evTick":14047,"since":13757,"sinceSite":"B","undefended":false,"bombSeen":false,"seen":0,"nades":0,"unacc":4}, hypo="wave1PauseWave2B"
- `t=65.42s`: call=null, hypo="wave1PauseWave2B"
- `t=66.59s`: call=null, hypo="wave1PauseWave2A"
- `t=74.95s`: call={"logged":2,"site":"A","count":2,"tick":15298,"evTick":15298,"since":15298,"sinceSite":"A","undefended":false,"bombSeen":true,"seen":0,"nades":0,"unacc":2}, hypo="wave1HitA"
- `t=79.95s`: call={"logged":2,"site":"A","count":0.7819884206299321,"tick":15558,"evTick":15617,"since":15298,"sinceSite":"A","undefended":false,"bombSeen":true,"seen":0,"nades":0}, hypo="wave1HitA"
- `t=83.11s`: call={"logged":2,"site":"A","count":0.4771322112192138,"tick":15820,"evTick":15820,"since":15298,"sinceSite":"A","undefended":false,"bombSeen":false,"seen":0,"nades":1}, hypo="pressureA"
- Инциденты оголения 2-го сайта без кола: `0`

## 9. Причины изменения маршрутов и решений (по игрокам)
- Счётчик смен постов: {"T4":11,"T1":20,"CT1":4,"CT2":8,"CT0":5,"CT3":19,"T2":16,"CT4":14,"T0":31,"T3":9}
  - `t=2.31s` `T4`: `route:Split` → `lineup` (причина: -)
  - `t=3.42s` `T4`: `lineup` → `-` (причина: -)
  - `t=3.44s` `T4`: `-` → `route:Split` (причина: -)
  - `t=5.81s` `T1`: `default:Lower Mid` → `lineup` (причина: -)
  - `t=6.7s` `CT1`: `mid` → `lineup` (причина: -)
  - `t=7.48s` `T1`: `lineup` → `-` (причина: -)
  - `t=7.5s` `T1`: `-` → `default:Lower Mid` (причина: -)
  - `t=7.88s` `T4`: `route:Split` → `lineup` (причина: -)
  - `t=8.2s` `CT2`: `anchor` → `lineup` (причина: -)
  - `t=9.2s` `CT0`: `set:rotator` → `lineup` (причина: -)
  - `t=9.59s` `CT1`: `lineup` → `-` (причина: -)
  - `t=9.61s` `CT1`: `-` → `mid` (причина: -)
  - `t=9.81s` `CT3`: `-` → `lineup` (причина: -)
  - `t=10.02s` `CT0`: `lineup` → `-` (причина: -)
  - `t=10.03s` `CT0`: `-` → `set:rotator` (причина: -)
  - `t=10.19s` `CT2`: `lineup` → `-` (причина: -)
  - `t=10.2s` `CT2`: `-` → `anchor` (причина: -)
  - `t=10.2s` `T1`: `default:Lower Mid` → `lineup` (причина: -)
  - `t=10.95s` `T4`: `lineup` → `-` (причина: -)
  - `t=10.97s` `T4`: `-` → `route:A Stairs` (причина: -)
  - `t=11.25s` `T1`: `lineup` → `repos:hurt` (причина: -)
  - `t=11.25s` `T2`: `default:Mid` → `repos:hurt` (причина: -)
  - `t=13.56s` `T1`: `repos:hurt` → `default:Lower Mid` (причина: -)
  - `t=14.33s` `T4`: `route:A Stairs` → `lurkStageA` (причина: -)
  - `t=15.2s` `T2`: `repos:hurt` → `default:Mid` (причина: -)
  - `t=16.27s` `CT3`: `lineup` → `-` (причина: -)
  - `t=16.28s` `T4`: `lurkStageA` → `ambush` (причина: -)
  - `t=21.81s` `CT1`: `mid` → `lineup` (причина: -)
  - `t=21.91s` `CT2`: `anchor` → `lineup` (причина: -)
  - `t=24.48s` `CT0`: `set:rotator` → `contact:hold` (причина: -)
  - `t=24.69s` `T2`: `default:Mid` → `repos:hurt` (причина: -)
  - `t=24.78s` `T1`: `default:Lower Mid` → `contact:hold` (причина: -)
  - `t=24.92s` `CT4`: `anchor` → `lineup` (причина: -)
  - `t=25.11s` `T0`: `default:Ruins` → `repos:flank` (причина: -)
  - `t=25.28s` `CT3`: `-` → `midcover:go` (причина: -)
  - `t=25.28s` `T1`: `contact:hold` → `default:Lower Mid` (причина: -)
  - `t=25.33s` `CT4`: `lineup` → `repos:mateDown` (причина: -)
  - `t=26.13s` `CT2`: `lineup` → `-` (причина: -)
  - `t=26.14s` `CT2`: `-` → `anchor` (причина: -)
  - `t=28.3s` `CT3`: `midcover:go` → `-` (причина: -)

## 10. Оставшиеся гранаты (резерв) к завершению раунда
- `T0` (entry, alive=true): {"smoke":1,"flash":2,"he":1,"molly":0,"inc":0}
- `T1` (awp, alive=true): {"smoke":0,"flash":0,"he":1,"molly":0,"inc":0}
- `T2` (support, alive=true): {"smoke":0,"flash":2,"he":1,"molly":0,"inc":0}
- `T3` (igl, alive=true): {"smoke":1,"flash":1,"he":0,"molly":0,"inc":0}
- `T4` (lurker, alive=false): {"smoke":0,"flash":0,"he":0,"molly":0,"inc":0}

## 11. Итог исполнения тактического замысла
- **Победитель раунда:** `?`, причина: `?`
- **Выход execute:** t=40.11s, **Плент:** t=76.91s, **Первый контакт:** t=11.25s
- **Фраги (4):** 25.27s T2->CT1(AK), 30s T0->CT0(AK), 45.58s CT3->T4(M4S), 56.55s T3->CT4(AK)
