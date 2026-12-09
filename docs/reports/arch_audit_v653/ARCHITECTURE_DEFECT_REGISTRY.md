# Реестр архитектурных дефектов и проблем реализации SIM-CS2 (`v653-intelligence-audit`)

Дата аудита: 2026-12-09. База: `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`, `HEAD = 11d1d9b` (Wave 4 v653).
Методика: три независимых прохода (первичное исследование тремя агентами + перекрёстная проверка и аудит ранее «тихих» модулей + контроль сходимости и рекурсивный скан).

Каждый пункт классифицирован по статусу доказательности:
- **Раздел I (`AD-01`..`AD-10`)** — подтверждённые фундаментальные архитектурные дефекты;
- **Раздел II (`DEF-*`)** — подтверждённые конкретные дефекты реализации по группам (A–E) с указанием точных файлов, функций, строк и вида устранения («Локальный фикс» / «Точечный рефакторинг» / «Архитектурное преобразование»);
- **Раздел III (`RISK-01`..`RISK-12`)** — подтверждённые потенциальные риски;
- **Раздел IV (`REF-01`..`REF-08`)** — опровергнутые или скорректированные в перекрёстной проверке гипотезы.

---

## Раздел I. Фундаментальные архитектурные дефекты (`AD-01` .. `AD-10`)

### `AD-01` — Монолитный цикл в едином глобальном IIFE (SCC = 71/76) и 96% нетипизированный JS
- **Доказательства:**
  - `src/gamesrc.py:34-46, 121-126` склеивает **114** файлов (`76` файлов `engine/`, `33` файла `view/`, `5` HTML-кусков) в единый `<script>` IIFE с общими `var` и `function`: `2 687` объявлений верхнего уровня (`2 100` в `engine/`: `770 var + 1 330 function`).
  - `rebuild/state_classes.json` насчитывает `1 038` общих глобальных переменных (`83` из них мутируются из чужих файлов; `53` глобала `engine/` пишутся из других файлов).
  - Точный scope-граф зависимостей `engine/`: **71 из 76 файлов (93.4%) образуют одну неразрывную сильно связную компоненту (SCC)**; с `view/` главный SCC = **97 из 109 файлов**. Вне цикла `engine/` только 5 файлов: `engine/core/dmath.ts`, `engine/map/zones.js`, `engine/nades/flight.js`, `engine/debug/lab-rec.js`, `engine/debug/lab-chapters.js`.
  - Внутри `engine/` зафиксировано `42` двусторонних цикла между 10 подкаталогами (из `45` возможных пар!) и `200+` прямых 2-циклов между парами файлов (`bot/move.js` ↔ `nav/levels.js`, `nav/path-search.js` ↔ `nav/paths.js`, `nades/lineups.js` ↔ `nades/plan.js`, `team/ct-setup.js` ↔ `team/tactics.js`, `bot/task.js` ↔ `bot/contact.js`, `bot/look-arbiter.js` ↔ `bot/look.js` и др.).
  - Псевдомодульность `rebuild/modules.json` + `tools/rebuild/mod_build.js:43-95` через `esbuild` обратно свёртывается в IIFE, лишь запрещая прямую перезапись top-level `var`, но не изолируя мутации полей глобальных объектов.
  - На TypeScript (`strict`) переведены только **3 из 76 файлов** `engine/` (`3.9%`: `dmath.ts`, `navmesh.ts`, `turn.ts`).
  - В `engine/` найдено **16** прямых обращений к `localStorage` (`bot/highlights.js:11`, `know/intel.js:140,142`, `map/zone-danger.js:93,165,170,187`, `map/zones.js:22,30,128,131`, `nades/lineups.js:72,73,76`, `team/tactics.js:116,133`).
  - Только **2 из 76 файлов** (`engine/nades/flight.js:549`, `engine/map/geometry3d.js:546`) имеют `module.exports` и пригодны к изолированным unit-тестам; 24 из 36 JS-тестов вынуждены собирать весь монолит.
- **Первопричина:** историческая эволюция симулятора от монолитного HTML-файла и жёсткое сохранение обратной совместимости по глобалам в R1–R8.
- **Масштаб влияния:** весь движок и тестовый контур.
- **Связанные механики:** любая правка порядка тика/файлов, детерминизм Node vs Browser, тестируемость, Worker/Snapshot.
- **Серьёзность:** Критичная (архитектурный корневой фактор).
- **Рекомендуемый способ устранения:** **Поэтапный частичный рефакторинг (архитектурные швы)** без одномоментного переписывания: вынос чистых read-only сервисов (угрозы, 3D-геометрия/Z-утилиты, оценка маршрутов) в модули без побочных эффектов и передача явной модели мира (в перспективе — явный `SimWorld`).

### `AD-02` — Перевёрнутый и разорванный игровой тик (`Decisions → Movement → Vision/Aim/Shoot → World Model`)
- **Доказательства:**
  - В `engine/core/tick-step.js:6-79` и `engine/bot/contact.js:426-439`:
    - **Этап 4 (`tick-step.js:35-40`):** `teamBrains()`, `nadeBrains()`, `updateNadeTasks()`, `nadesTick()` принимают все тактические и гранатные решения по `_visible`, `_sawEnemy`, `heardSound`, `_hurtT`, `_shotAtT` **прошлого тика** и `belief` давностью до **16 тиков**.
    - **Этап 5 (`tick-step.js:62, 88-504`):** `stepBot` обновляет посты, перезарядку, шаг/бег, `prePeekTick`, `exposedShiftTick`, `jumpCheckTick`, `moveSpeedTick`, `fightCycleTick`, движение и `lookTurnBy(bot, ..., "move")` (`:395`) — всё по восприятию и `lookTarget` прошлого тика.
    - **Этап 6 (`tick-step.js:66-70`):** только здесь `resolveEngagements()` вызывает `engSee()` (`engagements.js:24-62`), обновляя зрение текущего тика, далее `engDecide()`, `lookTick()` (`turn.ts:119-204`), `engShoot()` (`217-288`), и уже **после** перестрелок вызываются `smokeSpamTick()`, `wallbangTick()`, `infoFallbackTick()` (`roles.js:137`) и `smokeHeTick()`.
    - **Этап 7 (`tick-step.js:71-75`):** `teamInfoTick()` → `posTick()` → `knowTick()` → `teamTick()` → `beliefTick()` обновляют знания, войс и `belief` **в самом конце тика**.
  - Разрозненные периоды дискретизации: `lookPlan` (8 тиков), `teamInfoTick` (8), `engDecide` (12), `beliefTick`/`lkpTick`/`posTick`/`tClearCalls` (16 тиков = 250 мс) гарантируют постоянную рассинхронизацию решений и картины мира.
  - Зависимость от порядка массива `bots`: `moveSoundEmit` (`tick-step.js:157`) внутри `bots.forEach` немедленно пишет `knowHear`; `engShoot` (`engagements.js:222-223`) всегда вызывает `tryShoot(p.ct, p.t)` раньше `tryShoot(p.t, p.ct)` (структурный перевес CT в 1-тиковых дуэлях `О-02`), а при убийстве прямо внутри цикла `afterKillMove`/`intelDeath` меняет состояния других живых ботов.
  - Гарантированная задержка реакции на обстрел/урон минимум на 8 тиков (125 мс): `hurtReactTick` (`contact.js:381, 403`) работает в этапе 4.1, а пулевой урон/обстрел пишется в этапе 6.1 (и HE/огонь в 4.3), поэтому `tick === evT` недостижим, а `(T+1 - T) % 8 === 1 !== 0` сжигает тики `T+1..T+7`.
  - Многократная перезапись за 1 тик: `b.facing` до 4 раз, `b.curSpeed` до 5 раз, `b.path` до 6 раз, `b.post` до 8 раз.
- **Первопричина:** при выносе `stepTick` в `R3–R4` порядок фаз был заморожен дословно ради побайтного совпадения Э1.
- **Масштаб влияния:** реакция на обстрел, взгляд, бой, гранаты, координация, честность разменов.
- **Связанные механики:** восприятие, модель мира, арбитраж взгляда, `hurtReactTick`, `infoFallbackTick`, стрельба.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Архитектурное преобразование конвейера тика** (выравнивание фаз `Sensors(t) → WorldModel(t) → Team/Utility/Bot Decisions(t) → Arbiters(t) → Motion/Combat Actuators(t) → Deferred Side-Effects`, устраняющее сдвиги на 1/8/16 тиков и порядок `bots`).

### `AD-03` — Отсутствие границы `Perception → World Model → Decisions` и физического FoW-барьера (`DecisionWorldView`)
- **Доказательства:**
  - Восприятие, события урона и исполнители напрямую командуют телом и тактикой: `damage.js:85-96,104-126,158,213` (телепорт `lookFace("flash-dodge")`, `onBlind`, `smokeShiftOnDetonate`, `fireRepath`, `intelDeath`); `know/intel.js:320-411` (`intelDeath` ставит посты `tradeR`/`fill`, выдаёт `assignNade`, ставит `moveWaitPop`, подмешивает синтетический звук `"call"`); `sense/sound.js:86-252` содержит 6 тактических/исполнительных механик (`reloadPeek`, `bombPassTick`, `finishPush`, `awpSmokeTick`, `smokeFadeTick`, `onBlind`); `bot/shoot.js:355,368` меняет посты и стойку прямо в выстреле; `bot/look-peek.js:213-225` ставит гранаты, `_coverDir` союзнику и замораживает ноги `_ppWaitUntil`; `core/tick-jump.js:131-133` напрямую шлёт `intelPush` и `landLook`.
  - Зарегистрировано **8** телепатических обходов очереди `voice.js` (`sound.js:228`, `assist.js:81,123,137`, `intel.js:254,332,409`, `tick-jump.js:131`, `throw.js:388`, `look-peek.js:220`, `shoot.js:337`, `intel.js:22` `commSend`).
  - Отсутствие физического барьера `DecisionWorldView` (решения имеют доступ к глобальным `bots[]`, `bomb`, `groundWeapons`, `teamTac.T`, `teamIntel`, `nadesInAir`) породило **10 подтверждённых FoW-утечек** (Группа A в Разделе II), все из которых проходят L0 (`truth_reads.js`).
- **Первопричина:** изоляция в `ISO`/`v650`/`D3` делалась как прополка известных мест и синтаксический regex/AST-фильтр (`truth_reads.js`), без изоляции объектов восприятия от истины мира.
- **Масштаб влияния:** честность Fog of War, достоверность тактических и гранатных решений, метаморфная проверка.
- **Связанные механики:** `sense/*`, `know/*`, `damage.js`, `voice.js`, `nades/*`, `team/*`, `bot/*`.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Архитектурное преобразование** — перенос реакций из `sense/`/`damage.js`/`intelDeath`/`shoot.js` в фазу `Decisions`, запрет прямого чтения `bots[]`/`teamTac[foe]`/`n.tx`/`groundWeapons` в решениях через единый интерфейс доступа `PerceptionView` / `TeamKnowledgeView`.

### `AD-04` — Формальное владение (101/104 голых сеттера) и 4 конфликтующих автомата тела
- **Доказательства:**
  - В `rebuild/owners.json` из `104` `exclusive: true` полей **101 (97.1%)** — однострочные пасс-тру сеттеры без проверок и инвариантов (`taskSetProbeLock` вызывается из **10** файлов в **23** местах, `retakeSetSaveSpot` — из **6** файлов, `x/y/z/_area/_reloading/ammo/nades/weapon` — из **5** файлов каждый). `owned_fields.js` проверяет лишь синтаксическое расположение `=` внутри файла-владельца.
  - В `rebuild/owners.json:126-173` для `path`, `curSpeed`, `walking` разрешена прямая запись из **6** файлов, что позволяет обходить `movePath`/`moveTrace` и оставлять несогласованным `b._moveWhy` (10 точек прямого обхода `b.path`).
  - Несогласованные **4 автомата бота**: `b.post`/`b._task` (`setPost` из 26 файлов) ↔ `b.state`/`b.holding` (`state` пишется в 11 файлах) ↔ `b._fc` (`fight.js` перебивает `curSpeed` в `tick-step.js:124` и глушит `hurtReactTick`) ↔ `b.path`/`b.curSpeed`/`b._waitPopUntil`/`b._ppWaitUntil` (заморозка ног из 8 файлов без уведомления владельца `post`).
  - **18** прямых обнулений чужих сроков `taskKeep(b, 0, ...)`, **96** игнорируемых отказов арбитра (`rebuild/unread_results.json`), **64–70** таймеров/замков на боте вне 10 полей `owners.json._locks`.
- **Первопричина:** формальное закрытие пунктов R3–R4 ради побайтности Э1.
- **Масштаб влияния:** конфликты задач и движения, зависания ботов, обнуление замков.
- **Связанные механики:** `task.js`, `fight.js`, `fight-state.js`, `engagements.js`, `move.js`, `assist.js`, `roles.js`, `lurker.js`, `throw-checks.js`.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Архитектурный рефакторинг контракта `Intent / Task`** + обязательная обработка `{ok, why}` (убрать обнуления `taskKeep(0)` и прямые перезаписи `b.path`).

### `AD-05` — Многоголовый псевдо-арбитр взгляда (5 конкурирующих слоёв)
- **Доказательства:**
  - `lookArbiter` (`engine/bot/look-arbiter.js:257-279`) не является финальным арбитром — фактически работают 5 слоёв + визуальный слой:
    1. `lookPlan` (`look.js:300-378`, раз в 8 тиков) → пишет `b._lkPt` (**жёлтая линия** в `view/debug/look-debug.js:214-222`).
    2. `lookArbiterR` (`look-arbiter.js:257-279`) или прямой обход `"enemy"` в `turn.ts:134` → вызывает `lookResolve3D` (`:243-256`), всегда задающий `pt.z`, и пишет `DLOG`/`lookReason`/`_lookLvl` **до фильтров**.
    3. Пост-фильтр `lookFilter` (`look-arbiter.js:312-355`) → `smoothLookFilter` (`look.js:435-571`) выступает **теневым арбитром**: отменяет/заменяет цель арбитра (`S.proposal` на 16 тиков, удержание `S.pt`, `glance`/`lookRearThreat`, `b._lkC`-fallback) → пишет `b.lookTarget` (**белая сплошная линия** `L.final`). При этом все 3 анти-стеновые проверки в `lookFilter` (`:326, 336, 341`) мертвы, так как проверяют `look.z == null`, тогда как `lookResolve3D` уже заполнил `z`!
    4. Исполнитель `turn.ts`: `throwHold` (`:138-142`) обнуляет `lookTarget`, **не сбрасывая `b._hand`**, и старая рука докручивает `b.facing` на `:200`; `H.gap` (`:236-237`) блокирует старт нового поворота на врага (а при `H.end === 0` запускает паузу прямо в момент контакта!); `pitchTurnStep` (`:41-117`) живёт по отдельной иерархии. Результат — **белая пунктирная линия** (`b.facing`).
    5. Прямые обходы `b.facing` вне `lookTick`: `tick-step.js:395` (`"move"`), `throw.js:370` (`"nade"`), `damage.js:86,95` (`"flash-dodge"`) без сброса `b._hand`. Сверху `view/draw-map.js:214-244` добавляет собственную интерполяцию `b._visFacing`.
- **Первопричина:** историческое наращивание фильтров (`smoothLookFilter`, `throwHold`, `H.gap`, `flash-dodge`) поверх `lookArbiter` вместо интеграции внутрь него.
- **Масштаб влияния:** расхождение жёлтой и белой линий, разворот спиной к угрозе, дёрганье прицела, пропуск срочных угроз.
- **Связанные механики:** `look.js`, `look-arbiter.js`, `look-threat.js`, `look-peek.js`, `turn.ts`, `damage.js`, `throw.js`, `tick-step.js`, `look-debug.js`.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Архитектурный рефакторинг конвейера взгляда**: `Candidates (с 3D visibility filter ДО выбора) → Single Arbiter (гистерезис и throwHold внутри) → Single Commit (lookTarget + lookReason + _lookLvl + DLOG один раз) → Hand Actuator (мгновенное прерывание H.gap и сброс _hand на срочных событиях, без внешних lookFace-телепортов)`.

### `AD-06` — Фрагментация модели угроз (14–15 контуров) и однослотовый слух с синтетикой
- **Доказательства:**
  - Зафиксировано **14–15** независимых контуров оценки угроз (`69` функций) с несовместимыми радиусами и окнами давности (`ZONE_DANGER`, `look-threat`, `lookKnowCands`, `contactInfo`/`calm`, `fight`/`fight-state` с 5 порогами внутри, `position`, `brain-ct` + сырой `teamIntel.sig` в `brain-ct-players`, `brain-t`/`lurker`, `nades/self` напрямую читает `b.know.enemies[].hyps`, `paths.knownSegCost`, `lineups.luOpenToFoe`, `smoke` 4 эвалюатора, `endgame.enemyBeyondSmoke`, `bomb.ctDefuseThreat`, межраундовая триада `TDEATHS`/`nadeLandHistory`/`OPP`).
  - Однослотовый `b.heardSound` (`knowSound` в `knowledge.js:106-119`): `HEAR_PRIO = {hit:5, plant:4, defuse:4, shots:3, reload:3, nade:3, steps:2, water:2, zoom:2, call:1, fade:1}` (отсутствуют `"hurt"`, `"he"`, `"bounce"`, `"drop"` → приоритет `1`). Писк поставленной бомбы `bomb.js:332-345` каждую секунду ставит `kind:"plant"` (prio 4), затирая `shots`(3) и `steps`(2) на 64 тика, запуская прострел стены в `wallbangTick` / спам смока в `smokeSpamTick` и накидывая фантомного живого T весом `0.9` в знания CT (`knowledge.js:390-393`). Туда же вбрасываются синтетические `"fade"` и `"call"`.
  - При провале `noticeShooter` (40–56%) `ignoredShooter` (`knowledge.js:71-96`) банит врага на `192` тика (3 с), что блокирует даже свежую командную визуальную инфу в `kvLast` (`contact.js:63`, `look-arbiter.js:122,147`, `look.js:194`).
- **Первопричина:** отсутствие единого сервиса `ThreatField` и разделения буфера физических звуков от командных коллов/триггеров.
- **Масштаб влияния:** выбор углов, реакция на шаги/обстрел/дефуз, оценка сайтов T/CT, подбор гранат и маршрутов.
- **Связанные механики:** `knowledge.js`, `belief.js`, `events.js`, `bomb.js`, `look*.js`, `fight*.js`, `brain-*.js`, `nades/*`.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Архитектурное преобразование** — разделение `PhysicalSoundBuffer` (очередь по источникам/типам, без `"plant"`-писка и без `"call"`/`"fade"`) + единый сервис `ThreatModel` (единые окна, 3D-координаты, единый источник вместо 15 дублей и прямого чтения `hyps`/`sig`).

### `AD-07` — Плоская 12-уровневая шкала строковых тегов `TASK_LEVEL` без жизненного цикла и контекста плана
- **Доказательства:**
  - `engine/bot/task.js` хранит приоритеты как 12 уровней по 12 регуляркам `TASK_LEVEL` (`:213-227`) и 47 регуляркам `TASK_PROP` (`:145-199`), плюс `115` прямых строковых проверок `post.tag` по `engine/`.
  - `rebuild/task_kinds.json` и `task_kinds.js` не заменяют этот механизм, а лишь снимают с него снимок.
  - Нет объектов задачи с `planEpoch`, владельцем, квотой покрытия сайта, формацией выхода и колбэками завершения/прерывания (`clearPostDo` не уведомляет владельцев; `TASK_STALE = 96` тиков держит мёртвые задачи 1.5 с; `TASK_PROP` имеет критические дыры для `antidefuse`, `stopplant`, `ambush`, `backstab`, `bombwatch`, `clutch`, `endhunt`).
  - Это напрямую порождает ключевые провалы координации: `ambush`/`backstab` (`lv=9`) выше `retake`/`rotate`/`postplant` (`lv=8`) и якоря (`lv=1`); `rebal` с `taskKeepUntil === Infinity` (`task.js:244` + `roles.js:105`); неполная зачистка перекола `tSetSite` (`igl.js:214-251`); носитель бомбы с `plantspot` (`lv=11`) обгоняет команду и игнорирует `rushFollow` (`lv=1`); уход CT с B (`b.tRole` вместо `ctRoleNow`, отсутствие квоты покрытия); уход лёркера с занятого пустого B (`lurker.js:20-34`); фантомная бронь в `holdGroup` (`position.js:431-435`); статический постплант (`position.js:344-404`, `brain-t-postplant.js:49-96`).
- **Первопричина:** попытка заменить иерархию «Командная директива (с версией плана) → Роль/формация → Микродействие» одной одномерной шкалой приоритетов строк.
- **Масштаб влияния:** вся командная игра T и CT, все переходы фаз, защита плентов, постплант, переколы.
- **Связанные механики:** `task.js`, `igl.js`, `brain-t*.js`, `brain-ct*.js`, `roles.js`, `lurker.js`, `assist.js`, `position.js`, `save-retake.js`, `endgame.js`.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Архитектурное преобразование** — `planEpoch` на `teamTac` (автоинвалидация задач/очередей/флагов при смене фазы/сайта), разделение «Командная роль + директива фазы» и «Локальное микродействие» (запрет `ambush`/`probeInfo`/`repos` срывать покрытие сайта/директиву фазы), явная формация выхода для C4 и `SiteCoverageGuard` для CT, возврат статуса прерывания владельцу.

### `AD-08` — Расщеплённая гранатная система (9 параллельных контуров) и разрыв с экономикой
- **Доказательства:**
  - В один и тот же слот `b.nadeTask` / `b.nades` / `throwNade` независимо пишут **9 контуров**: квоты `teamNadePlan`/`b._nplan`, `nades.ai` комбо `execPlanBuild` (вызывается **дважды за тик** — из `lineups.js:164` и `decide.js:111`, и пишет `nadeTask` напрямую мимо `assignNade`!), `naiPickAndAssign` (`plan.js:420-457` вообще **не вызывает `npCanUse`** и пишет напрямую мимо `assignNade`), `lineupTick` (`pro`/`baked`/`user` — дедупликация с `nades.ai` только для `T exec`, не для `insta`/`timed`/`retake`/`call`), скриптовые ветки `nadeBrains` в `decide.js` (часть через прямой `throwNade`, без проверки `!b.nadeTask`), индивидуальный `nadeUseTick`, реактивный `self.js` (прямой `throwNade`), ситуативные вставки в 6 внешних модулях (`contact`, `ct-early`, `lurker`, `endgame`, `smoke-react`, `exec-sync`, `save-retake`), и `exec-sync.js` (`exuReassign` тоже пишет `b.nadeTask` напрямую!).
  - Критерии критичности не согласованы: `execPlanBuild` использует `sectorCoverageEval` (где `smoke.js:306` содержит `|| true`, отключая фильтр команды!), `exuGate` проверяет `exuCritical` (видимость `tEntry`), `naiTacticalTickT` ставит `exec: false` на инста-смоки, а `lineups.js:292,307` ставит `exec: true` всем гранатам в очереди.
  - Все 10 ботов делят общий тиковый бюджет `NADE_BUDGET_N = 1` (`throw.js:149`), который сгорает **даже на кэш-хите `nadeAimCache`** (`throw.js:28-30`)!
  - В экономике `teamNadePlan` (`plan.js:119`, `economy.js:274-319`) считается **до** покупки оружия/брони; докупленные сверх плана гранаты получают `m: "now"` и немедленно сжигаются до выхода; роль `awp` ограничена 2 гранатами (`smoke.js:126`), а `half`/`force`/`pistol` имеют искусственные потолки (`economy.js:346-361`, `smoke.js:133-158`).
  - При провале критичной гранаты `exec-sync` либо ждёт до `UTIL_WAIT = 6 с`, либо сбрасывает смок (`drop`), а тактический план команды на это не реагирует.
- **Первопричина:** добавление `nades.ai` (`plan.js`), `exec-sync.js` и про-лайнапов поверх старых `decide.js` и `self.js` без удаления дублей и без единого координатора утилиты.
- **Масштаб влияния:** пустые выходы без раскидки, сжигание смоков в первые секунды, рассинхрон Mirage A Split, неиспользованные деньги.
- **Связанные механики:** `nades/plan.js`, `lineups.js`, `decide.js`, `exec-sync.js`, `self.js`, `smoke.js`, `throw.js`, `throw-checks.js`, `economy.js`.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Архитектурное преобразование (единый `UtilityCoordinator`)** + **локальные фиксы** (`npCanUse` в `naiPickAndAssign`, убрать `|| true` в `smoke.js:306`, перенести `teamNadePlan` после оценки бюджета оружия, исправить `NADE_TICK.n++` после cache-check, раздельный бюджет для `exec`).

### `AD-09` — 2D/3D расщепление (5 моделей пространства), двойная физика прыжков/лестниц и разрыв прострелов
- **Доказательства:**
  - Одновременно сосуществуют 5 несогласованных представлений карты: 2D радар `(x,y)` без `z`, `.nav` полигоны (`NAVAREAS` + `navUnlinkBlocked`), 3D VPK (`MAP3D` + `m3SolidFill`), ручные 2D-зоны (`bzOf` квантованием `16×16` без `z`) и 2D-стены (`MANUAL_WALLS`, `WALL_POLYS`, `wbList`).
  - Систематическая потеря `z`: `lkpSet` (`intel.js:42`), `beliefObserve` (`belief.js:9,73`), `pickSpots`/`spotCache` (`sites-spots.js:389-430`), `holdSpot`/`ppProGroup` (`position.js:264,395`), `lookVisible` (`look-arbiter.js:311-314`), `luBehind` (`lineups.js:421`), `luPathUnsafe` (`lineups.js:380-381`, 5-арг. `hasLOS`), `exuLanded` (`exec-sync.js:77`), `smokeBlocks` при 4 аргументах (`smoke.js:191` превращает дым в бесконечный вертикальный столб!), `fireSmoked` (`smoke.js:69-84`), `heDodgeTick` (`self.js:194,199`), `knowLook`/`posClearTick` (`events.js`, `lurker.js`), `updatePost` (`task.js:533-536` `canView` и отсутствие `postArrivalFloorMatches` для `plantspot`/`defuse`/`lineup`). Всего в движке **63** 4-аргументных `hasLOS`, **46** 5-аргументных `hasLOS` без `z2`, **52+** ручных `Math.abs(z1-z2)`.
  - Двойная физика движения и 8 непроходимых лестниц Mirage (`49/57`):
    - `laddersBuild` (`levels.js:122,173`) пускает подъёмы с `CLIMB_MAX_STEP = 76 u` (+ допуск `24 u`), а физика `playerMotionTick` (`flight.js:434-447`) даёт `57.0 u` без `DUCK_LIFT` и макс `75 u` с `DUCK_LIFT` (причём режим `[true,true]` прыжка из приседа вообще сломан условием `!state.crouch` на `flight.js:447`), и без `air-strafe` в `planPhysicalJump`.
    - `planPhysicalJump` (`move.js:372-420`) симулирует прыжок **без `bodies`**, а `stepPhysicalClimb` (`445`) исполняет **с `bodies`** → союзник в воздухе срывает подъём → 10-секундный бан в `_badClimbs` → отключение WASM `r7Path` (`path-search.js:5`) → JS Дейкстра.
    - Линейные лестницы (`levels.js:241-273`) двигают бота интерполяцией в обход `playerMotionTick`, оставляя устаревшее `bot._pmotion` внизу лестницы.
    - `ROUTE_ETA` (`reach.js:61-138`) строится по 2D-графу центроидов с хардкодом `SP_ALIASES` (Mirage) в общем ядре.
  - Прострелы: в `view/editors/map-cover.js:164` отображается устаревший 2D `wbList()` (`9`/`5` позиций) вместо VPK `wbTraceRay`; в бою прострелы глушатся багами: `bulletVictim` (`items.js:35,43-44` отключает 3D проверку `lz` при `skip=null` и передаёт `sh.z` вместо `wbExit.z`), `m3TraceSolids` (`geometry3d.js:258,270,276` склеивает воздух ≤90u и ставит 92u), конфликт `b._spam` (`sc=2`) vs `contact` (`sc=2..7.2`) в `look-arbiter.js:116,121-125`, писк бомбы провоцирует прострел (`smoke-react.js:269`), а `v653_marks_repro.js:182-183` всегда показывает `wbShots=0` из-за отсутствия `simEvIn` в `wallbangBullet`/`blindBullet`.
- **Первопричина:** незавершённая миграция с 2D-радара и `.nav` на 3D VPK (`map3d`) и `playerMotionTick`.
- **Масштаб влияния:** застревания (`T1` на `T Roof`), провал 8 подъёмов Mirage, ложные `atPost`, длинные маршруты (`CT0`), нерабочий слой и боевые прострелы.
- **Связанные механики:** `nav/*`, `map/geometry3d.js`, `map/walls-heights-cover.js`, `map/sites-spots.js`, `bot/move.js`, `nades/flight.js`, `nades/smoke*.js`, `items.js`.
- **Серьёзность:** Критичная.
- **Рекомендуемый способ устранения:** **Точечные фиксы + архитектурный рефакторинг слоя пространства** (единые `hasLOS3D`/3D `smokeBlocks` с обязательными `z`, фикс `duckAir` и калибровка `laddersBuild` под реальный коллайдер, `ladderTick` через `playerMotionTick`, VPK-прострелы в UI и исправление `m3TraceSolids`/`bulletVictim`/`b._spam`).

### `AD-10` — Неполный жизненный цикл раунда/матча, хрупкость Worker/Snapshot и слепые CI-гейты
- **Доказательства:**
  - `resetRound()` (`engine/match/round.js:223-283`) + `lookReset` (`turn.ts:11`) сбрасывают лишь **63 из 486** полей бота: живой дамп Раунда 2 подтвердил **178 незачищенных полей ботов на Mirage / 169 на Ancient** (`~105` без защиты `round === roundNum`, включая будущие тики в `_badClimbs`, `_stepP`, `_tgt`, `_hand`, `_land`, `_keys`, `_ffFrac`, `_heat`, `know.planted`), а также несбрасываемые глобалы (`65` старых кругов `soundPings`, `BEEP_NEXT`, `nadeReactCd`, `awpSmokeCd`, растущий `FLASH_ASK_N`).
  - `src/snapshot.js:200, 209, 220, 223` (регрессия Worker/релиза):
    1. `hot` сохраняет прямую ссылку `o.SHOW_Q = SHOW_Q` (`209`), затем `SHOW_Q.length = 0` (`220`) очищает её до `mkPack(o, bm)` (`223`) → **100% потеря звуков CS2 и баннеров в Worker-релизах**;
    2. В `hot` отсутствует `bomb: 1` → на дельта-кадрах обновляются объекты `bots`, а `bomb.carrier` указывает на старый объект бота (`bomb.carrier !== bot`) → **мигание C4 у носителя** и повтор `.k-c4.new`;
    3. Опечатка `nades: 1` (в игре `nadesInAir`) вызывает двойной `mkPack` дымов/огней/гранат каждый кадр.
  - `src/build.py` (тестовые сборки, в т.ч. `verify_fast.py`) ≠ `src/mkpub.py` (релиз для пользователя: Worker + звуки + `warmStart`, но **без `check_ownership()`**!).
  - Слепые гейты: `typecheck.js --js` сломан на Windows (`\` vs `/`: выдаёт `0` вместо `1 028` предупреждений); `meta_know.js` всегда выходит с `EXIT 0` даже при `УТЕЧКА` и пропустил `c4move`/`c4show` как непригодные пары; `state_classes.json` молча пропускает `35` `"не размечено"`; `frame_contract.js --check` мутирует `rebuild/gen/*`; `build_rules.js` (`Р-16`) ослеплён сеттерами и держит `192` замороженных исключения; `inv_run.js --strict` проверяет только **4 из 32** инвариантов; `scene_registry.json` держит **14/40 (35%)** сцен в `known`; все 4 теста `v653_wave*` и 20/76 модулей ядра выпадают из `verify_fast.py`.
- **Первопричина:** отсутствие единого `BotRoundState` / явной границы снимка и постепенное ослабление/обход CI-проверок.
- **Масштаб влияния:** потеря всех звуков CS2 и мигание C4 на 8081, утечки состояния из раунда 1 в раунд 2, ложное ощущение «зелёного CI».
- **Связанные механики:** `round.js`, `turn.ts`, `snapshot.js`, `view/app.js`, `build.py`, `mkpub.py`, `tools/rebuild/*`, `tools/dev/verify_fast.py`.
- **Серьёзность:** Блокирующая / Критичная.
- **Рекомендуемый способ устранения:** **Точечные фиксы (срочные P0) + системная чистка сброса/гейтов** (клонировать `SHOW_Q` до очистки, добавить `bomb`/`nadesInAir` в `hot` + ресинк ссылки `bomb.carrier`, починить `sndBody`, очистку в `resetRound`, включить реальные провалы `meta_know.js`, `typecheck --js` и `v653_wave*` в пайплайн).

---

## Раздел II. Подтверждённые дефекты реализации (по группам)

### Группа A — Подтверждённые утечки Fog of War (10 каналов)

| ID | Файл и строки | Механизм утечки | Серьёзность | Способ устранения |
|---|---|---|---|---|
| **DEF-A01** | `engine/nades/decide.js:211-217` | В контр-гранатах CT читает `tt.phase === "execute"`, `tt.site`, `sm.team === "CT"` и дистанцию `< 420` без `hasLOS` — CT отличают фейк от настоящего выхода и сразу бьют в истинный `tt.site`. | Критичный | Архитектурный барьер (`AD-03`) + локальная замена на знание CT |
| **DEF-A02** | `engine/match/damage.js:182` ← `shoot.js:334`, `items.js:68` → `contact.js:76-78,392,404`, `look-arbiter.js:134-136` | Пулевые вызовы не передают `o.from` → `b._hurtFrom` хранит точные `{foe.x, foe.y, foe.z}` сквозь дым/стену/шальную пулю; `hurtReactTick` всегда и `contactInfo`/`lookKnowCands` в fallback читают их как `seen:true` / `occl:false` до 1600 px. | Критичный | Локальный фикс (`hearPos` / `o.from` для невидимых пуль) + `AD-03` |
| **DEF-A03** | `engine/bot/shoot.js:277` → `engine/bot/fight.js:273-297` | `target._shoulderShot` передаёт точные `{x, y, z, weapon}` (без ошибки слуха) и живую ссылку `by: shooter`; `fight.js:276,290` читает актуальные `SS.by.x/y/z/crouching` спустя `reactionTicks` без `inFov`/`smokeBlocks`/`blindUntil`. | Критичный | Локальный фикс (убрать живую ссылку `by`, прогнать через `hearPos`/перцепцию) |
| **DEF-A04** | `engine/know/voice.js:188-192` | `teamHeardDied` напрямую читает `teamIntel[foe].sig` (разведданные врага!) для получения истинных координат смерти врага. | Критичный | Локальный фикс (удалить чтение чужого `teamIntel[foe]`) |
| **DEF-A05** | `engine/match/bomb.js:266-270` | При срыве планта напрямую читает истинные `sh.x, sh.y, sh.alive` невидимого `c._shotAtBy`. | Высокий | Локальный фикс (только легальная перцепция) |
| **DEF-A06** | `engine/nades/self.js:187-204` | `heDodgeTick` читает предвычисленные `n.tx, n.ty, n.etaDet` до отскока и проверяет `hasVision` в 2D без `inFov`, `smokeBlocks` и `b.blindUntil`. | Высокий | Локальный фикс (трассировка по `n.x/y/z`, фильтр зрения/дыма/ослепления) |
| **DEF-A07** | `engine/nades/smoke.js:306,321` + `throw-checks.js:8` | `|| true` в `sectorCoverageEval:306` отключает фильтр `team`, считывая летящий вражеский смок по `na.tx, na.ty`; `smokeCovered` в `throw-checks.js:8` аналогично читает `n.tx/ty` всех летящих смоков. | Высокий | Локальный фикс (убрать `|| true`, фильтровать незамеченные летящие гранаты) |
| **DEF-A08** | `engine/match/items.js:259, 316-320` | `!groundWeapons.length` снимает `"pickup"` у всех ботов сквозь стены; в бою подбор оружия по 2D `hasLOS` без `itemKnown`, `smokeBlocks`, `inFov`, `G.z`, `blindUntil`. | Высокий | Локальный фикс |
| **DEF-A09** | `engine/bot/move.js:264, 290-298` | `physicalDetour` через `for..of bots` прогоняет 18-тиковую предикцию обхода по истинным координатам и стойке (`crouching`) невидимых врагов в 80 px. | Высокий | Локальный фикс (фильтровать невидимых врагов вне контакта в предикторе) |
| **DEF-A10** | `engine/bot/fight.js:185` + `ct-setup.js:490,543-549` / `engagements.js:157` | `knownLastShotTick` раскрывает `enemy.lastShotTick` в первый тик видимости; общий `aggrObs[id]` инкрементируется на внутреннем переключении `"engage"` без проверки видимости врагом и читается в `decideActionR`. | Средний | Локальный фикс |

---

### Группа B — Релиз-блокеры Worker / Audio / HUD (пользовательские отметки 15, 18, 19, 20)

| ID | Файл и строки | Суть дефекта | Серьёзность | Способ устранения |
|---|---|---|---|---|
| **DEF-B01** | `src/snapshot.js:209, 220, 223` + `view/app.js:238, 273-277` | `o.SHOW_Q` ссылается на `SHOW_Q`, который очищается `SHOW_Q.length = 0` до `mkPack` → **100% звуков CS2 и баннеров теряются в Worker-релизах `mkpub.py`** (дополнительно теряются при `resync` на `273-277` и лаге > 250 мс на `238`). | Блокер | Локальный фикс (`SHOW_Q.slice()` до очистки, защищённая очередь событий) |
| **DEF-B02** | `src/snapshot.js:200` + `scoreboard.js:233`, `draw-bots.js:97`, `killfeed.js:181` | В `hot` отсутствует `bomb: 1`: на дельта-кадрах `bots` пересоздаются, а `bomb.carrier` указывает на старый объект бота → `bomb.carrier === bot` становится `false` (10 миганий и 9 повторов `.k-c4.new` за 500 тиков на `T3`). Там же опечатка `nades` вместо `nadesInAir` вызывает двойной `mkPack` каждый кадр. | Блокер | Локальный фикс (добавить `bomb`, `nadesInAir`, `smokes`, `fires` в `hot` + резолв `carrier` по `id`) |
| **DEF-B03** | `view/app.js:98-102` vs `items.js:368,377`, `tick-jump.js:166`, `sound.js:57` | Ключи `"draw"`, `"jump"`, `"reload"` отсутствуют в `sndBody` — звуки не звучат, но сжигают квоту `SND_CAP.other = 3`, глуша реальные звуки. | Высокий | Локальный фикс |
| **DEF-B04** | `engine/team/tactics.js:277` + `view/hud/killfeed.js:173` | В `DEFAULT_TAC_TEMPO` отсутствуют поля `mid` и `late`, из-за чего в HUD выводится `NaN %`. | Высокий | Локальный фикс |
| **DEF-B05** | `view/editors/map-cover.js:115-262` | Слой «Прострелы» рисует устаревший 2D `wbList()` (9/5 точек) вместо полнокартных VPK-лучей `wbTraceRay`, проба использует `visFloorAt(st.a)` без выбора этажа, а `wbLegend()` (`x0=20`) перекрывает левую панель игроков. | Высокий | Точечный рефакторинг слоя карты (`view/` + кешированный 3D-скан `wbTraceRay`) |

---

### Группа C — Бой, взгляд, слух, обстрел, бомба

| ID | Файл и строки | Суть дефекта | Серьёзность | Способ устранения |
|---|---|---|---|---|
| **DEF-C01** | `engine/bot/look-arbiter.js:253,272,326,336,341` | `lookResolve3D` всегда выставляет `z`, поэтому все 3 анти-стеновые проверки `lookFilter` (`look.z == null`) являются мёртвым кодом. | Высокий | Архитектурный рефакторинг (`AD-05`) |
| **DEF-C02** | `engine/bot/look-arbiter.js:311-314` | Кэш `lookVisible` (`b._lvc`) не включает `b.z`, `p.z`, `VIS_GEN` и вызывает `hasLOS` без `p.z`. | Высокий | Локальный фикс |
| **DEF-C03** | `engine/bot/look-arbiter.js:280-298`, `look.js:383` | `landLook` удерживает старый угол на уровне `jump` (`8`, выше `angle`/`corner`/`post`) с `urgent=2` до `189` тиков (`2.95 с`) после любого прыжка; не чистится в `lookReset`. | Высокий | Локальный фикс |
| **DEF-C04** | `engine/bot/look-arbiter.js:137-139` | Реакция взгляда на смерть тиммейта обрывается по `LOOK_FRESH` (`64` тика = 1 с) вместо 3 с. | Средний | Локальный фикс |
| **DEF-C05** | `engine/bot/turn.ts:138-142, 161, 198-202, 236-237` | `throwHold` не сбрасывает `b._hand` (рука продолжает вращать `facing` на броске); `H.gap` блокирует разворот на нового врага, а при `H.end === 0` запускает паузу в момент контакта. | Высокий | Локальный фикс / `AD-05` |
| **DEF-C06** | `engine/bot/contact.js:394, 403` | `hurtReactTick` на этапе 4.1 из-за `(tick - evT) % 8 !== 0` откладывает реакцию на каждый выстрел на 8 тиков (125 мс) и полностью отключается при активном `b._fc` (до 1.62 с). | Критичный | Рефакторинг порядка тика (`AD-02`) + локальный фикс `b._fc` |
| **DEF-C07** | `engine/bot/look-peek.js:235` | `exposedShiftTick` отключается при реальном ранении (`!(b._hurtT && ...)`), отдавая раненого бота сломанному `hurtReactTick`. | Высокий | Локальный фикс |
| **DEF-C08** | `engine/match/bomb.js:332-345`, `knowledge.js:106,390-393`, `smoke-react.js:152,269` | Писк **поставленной** бомбы (`kind:"plant"`, `HEAR_PRIO=4`) раз в 1 с вытесняет `shots`(3)/`steps`(2), дёргает взгляд CT на бомбу, вызывает ложный `smokeSpamTick` и `wallbangTick` в стену, и добавляет фантомного живого T весом `0.9`. | Критичный | Локальный фикс (разделить `bombBeep` от боевого слуха `heardSound`) |
| **DEF-C09** | `engine/match/bomb.js:351` vs `153, 213-226` + `brain-t-postplant.js:70` | Ежесекундный `defuseSound` перезаписывает `o._defuseHeard = tick`, сдвигая `h0`: условие `cont` в `tDefuseGo` рвётся каждую секунду, сжигая `BAIT_MAX`, а `remT` откатывается на 5 с, срывая отход в сейв. | Критичный | Локальный фикс |
| **DEF-C10** | `engine/match/bomb.js:392, 116` | `bomb.fakeDone = true` сжигается до проверки угроз; `dropBomb` не пишет `bomb.z`. | Средний | Локальный фикс |
| **DEF-C11** | `engine/know/voice.js:177-182` vs `237`; `:252,260` | Посмертный колл по звуку шлёт `kind:"hear"`, но `teamChannel` пропускает для мёртвого только `kind:"death"` (100% мёртвый код); `teamHeardToIntel` пишет в `REACH` мимо `REACH_E` и теряет `z`. | Высокий | Локальный фикс |
| **DEF-C12** | `engine/know/belief.js:9, 73, 90-104`, `events.js:140,154,240,438`, `intel.js:42,57` | `clearAll` зачищает зоны сквозь дым, ослепление (`blindUntil`) и стены/спину (`FOV_NEAR*2`, 2D `ZONE_DANGER`); `beliefObserve` и `lkpSet` теряют `z`; `knowLook`/`lkpTick` вызывают 2D `hasVision`. | Критичный | Локальный фикс + переход на 3D |
| **DEF-C13** | `engine/bot/assist.js:339` vs `engine/match/items.js:201-214`; `assist.js:234-264` | В `backstab` `ambushTick` (этап 4) берёт нож, `knifeTick` (этап 5) тут же убирает его с `_drawUntil = tick + 26` (0.4 с запрета огня). В `assist.js:234-264` опорник сайта (`hideSite`) уходит в `ambush` (`lv=9`) по шагам и не стреляет (`ambushHoldFire`), пропуская врагов. | Критичный | Локальный фикс + иерархия задач (`AD-07`) |
| **DEF-C14** | `engine/know/knowledge.js:71-96, 106` | `ignoredShooter` на 3 с блокирует реакцию на врага даже по свежей визуальной инфе `kvLast`; в `HEAR_PRIO` отсутствуют `"hurt"`, `"he"`, `"bounce"`, `"drop"`. | Высокий | Локальный фикс |
| **DEF-C15** | `engine/match/damage.js:85-96, 104` + `sense/sound.js:209-241` vs `look-arbiter.js:119` | `flash-dodge` телепортирует `b.facing` мимо арбитра; `onBlind` запускает движение, отключая `!moving`-удержание угла `b._blind.face` в `look-arbiter.js:119`. | Высокий | Локальный фикс / `AD-05` |
| **DEF-C16** | `engine/engagements.js:222-223`, `shoot.js:154,359`, `damage.js:104`, `sense/sound.js` | Структурный приоритет CT в `engShoot` (`О-02`); `updateReload`/`afterKillMove`/`pistolSwap` мутируют мир внутри цикла пар `CT × T`. | Средний | Рефакторинг тика (`AD-02`) |

---

### Группа D — Командный ИИ, задачи, экономика, гранаты

| ID | Файл и строки | Суть дефекта | Серьёзность | Способ устранения |
|---|---|---|---|---|
| **DEF-D01** | `engine/team/ct-early.js:450-452` | `setPost(..., "probeInfo")` вызывается **до** жребия `hashRand > INFO_GO` → при отказе на боте остаётся висячий пост `probeInfo` (lv 5). | Высокий | Локальный фикс |
| **DEF-D02** | `engine/bot/brain-ct.js:252,401-432,445-447`, `ct-early.js:137-180,428`, `items.js:345` | Читают исходный `b.tRole` вместо `ctRoleNow(b)` → сменивший роль ротатор/роумер бросает B без защиты; `ctSpotPick` (`ct-setup.js:358-366`) и `ctRoleShift` (`:453`) не считают реальное живое покрытие сайта. | Критичный | Локальный фикс (`ctRoleNow`) + `SiteCoverageGuard` (`AD-07`) |
| **DEF-D03** | `engine/bot/brain-t.js:278` + `engine/team/lurker.js:20-34, 390-396` | Жёсткий порог `bO < 0.9` блокирует перекол на подтверждённо пустой B (`confirmed: true`); при переколе `lurkerBrain` уводит занявшего пустой B игрока на противоположный сайт; `siteAssess:394` ставит `confirmed:true` без проверки скрытых углов за дымом. | Критичный | Архитектурный рефакторинг (`AD-07` — `MapControl`) |
| **DEF-D04** | `engine/team/igl.js:214-251` + `brain-t-phases.js:30,50,193` | `tSetSite` не пересобирает `tt.tac`, не сбрасывает `tt.defUntil`, `_shift`, `_lurkPlan`, `_clr`, `_takeAt`, `taskSetProbeLock(b, 0)`, чистит лишь 11 строковых префиксов тегов; в `inDef` при пустом `P` (`!P.length`) бот с B отправляется в Palace/T-подступы, а `tBrainSetup:193` забывает `MF.site === K.tt.site`. | Критичный | Локальный фикс + `planEpoch` (`AD-07`) |
| **DEF-D05** | `engine/bot/brain-t-phases.js:210-211,353-387` + `move.js:153-160` + `contact.js:223` | Носитель бомбы выходит первым: `if(rush) return true` обходит порядок; `rushFollow` (`lv=1`) всегда проигрывает `plantspot` (`lv=11`); сопровождение проверяет `nearP` (круг без «кто ближе к сайту по пути»); `entry` с бомбой игнорирует `wave2`. | Критичный | Формация выхода (`AD-07`) |
| **DEF-D06** | `engine/team/roles.js:32, 52-54, 105, 178-180` + `task.js:244` | `rebal*` висит до конца раунда (`Infinity` + `R.fwd===false → true`); мёртвый гард `roles.js:32` позволяет откатывать носителя бомбы; `taskKeep(+640)` вешается на чужую задачу при отказе `setPost` в `tFallbackTick`/`infoFallbackTick`. | Критичный | Локальный фикс + жизненный цикл задач (`AD-07`) |
| **DEF-D07** | `engine/team/save-retake.js:77,151,450`; `endgame.js:16,48,196,259`; `position.js:431-435`; `lurker.js:239` | `tSaveWant` отменяет сейв при `unknown===0` даже без времени; `retakePost` оценивает готовность по 2D-прямой; `endhunt` течёт при меньшинстве; `egWaitPartner` не сбрасывает `_egWait`; `holdGroup` бронирует спот при отказе `setPost`; `lurker.js:239` вешает `_probeLock` без `.ok`; 86 отказов `setPost` и 10 `assignNade` игнорируются. | Высокий | Локальные фиксы + `Result`-контракт (`AD-04`, `AD-07`) |
| **DEF-D08** | `engine/bot/task.js:145-199` (`TASK_PROP`, `TASK_LEVEL`) + `roles.js`/`contact.js`/`sound.js` | `antidefuse`/`stopplant` нет в `blindCoverBusy`; `ambush`/`backstab`/`bombwatch`/`clutch`/`endhunt` отсутствуют в защитных списках (`shiftHoldBusy`, `holdStrafeSkip`, `pieBusy`, `blindCoverBusy`); 18 вызовов `taskKeep(b, 0)` сбрасывают чужие замки. | Высокий | Локальный фикс + рефакторинг иерархии (`AD-07`) |
| **DEF-D09** | `engine/nades/plan.js:420-457, 519`, `lineups.js:183, 371-386, 421`, `decide.js:111,152-163,241,282` | `naiPickAndAssign` не вызывает `npCanUse` и сжигает зарезервированные смоки на старте раунда вместе с `pro` `insta`; `execPlanBuild` зовётся дважды и пишет `nadeTask` мимо `assignNade`; `tExec` в `decide.js` не фильтрует `!b.nadeTask`; `luBehind` строит путь с `z=0`; `luPathUnsafe` проверяет 3 точки по прямой и 5-арг. `hasLOS`. | Критичный | Локальный фикс + `UtilityCoordinator` (`AD-08`) |
| **DEF-D10** | `engine/nades/throw.js:28-30, 149`, `throw-checks.js:249,252,265`, `exec-sync.js:77,124-130` | `NADE_BUDGET_N = 1` списывается даже при cache-хите `nadeAimCache`; `runupTick` делает безусловный `clearPost` поверх чужих задач; `exuLanded` проверяет смок без `z`; `exuReassign` пишет `b.nadeTask` в обход контрактов. | Высокий | Локальный фикс + `UtilityCoordinator` (`AD-08`) |
| **DEF-D11** | `engine/team/economy.js:196,274-319,420-443` + `nades/smoke.js:126,142-158` | `teamNadePlan` считается до покупки оружия/брони; докупленные гранаты получают `m:"now"` и сжигаются сразу; AWP ограничен 2 гранатами; `force`/`half`/`pistol` режут закупку при лишних деньгах; `teamDrops` только на `full`; `enemyEcoGuess` не возвращает `.force`; `awpSwap` конфликтует с `isSniper`. | Высокий | Локальный фикс + согласование экономики и утилиты (`AD-08`) |
| **DEF-D12** | `engine/map/sites-spots.js:389-436` (`spotCache`, У-12) | Ключ кэша `pickSpots` не включает `10` параметров `o` (`hideFrom`, `see`, `must`, `avoidNades`, `rMin`, `rMax`, `minGap`, `reach`, `seeW`, `cross.pt`) + все 5 `hasLOS` в 2D без `z`. | Критичный | Локальный фикс (полный ключ или удаление опасного кэша + 3D `z`) |
| **DEF-D13** | `engine/bot/position.js:264,344-404`, `brain-t-postplant.js:49-96` | Постплант-позиции (`ppProGroup`) вычисляются одноразово без адаптации к ретейку/составу/утилите, `holdSpot` полностью 2D без `z`; при не-фейк дефузе все T жёстко фиксируются в `antidefuse` (`dfGo === "all"`). | Высокий | Архитектурный рефакторинг постпланта (`AD-07`) |

---

### Группа E — Физика, навигация, 3D, прострелы, жизненный цикл раунда, диагностика и CI

| ID | Файл и строки | Суть дефекта | Серьёзность | Способ устранения |
|---|---|---|---|---|
| **DEF-E01** | `engine/nades/flight.js:104-109, 126-145, 410, 447, 476-494` | `duckAir` не работает при прыжке из приседа (`!state.crouch`); `step-up` без проверки потолка; `playerBodyCollision` пропускает перекрытые тела; молотов в воздухе роняет огонь на пол (`2000u`), отскок от `sky` с `0.45`. | Высокий | Локальный фикс в `flight.js` (`AD-09`) |
| **DEF-E02** | `engine/nav/levels.js:122,158-173,219-273,604-617` + `move.js:199-202,372-462` | **8 непроходимых лестниц Mirage** (`49/57`) + дубль `2345→2312`: `CLIMB_MAX_STEP = 76` шире реального прыжка `playerMotionTick` (`57–75u`); `planPhysicalJump` симулирует без `bodies` → 10-с `_badClimbs` → отключение WASM `r7Path`; `moveSpeedTick` тормозит при подъёме на `T Roof`; линейные лестницы не обновляют `bot._pmotion`. | Критичный | Точечные фиксы + единая физика лестниц (`AD-09`) |
| **DEF-E03** | `engine/bot/task.js:336, 520-559` + `sites-spots.js:429` | В `updatePost` `canView` вызывает `hasLOS` без `z`, `plantspot`/`defuse`/`lineup` не проверяют `postArrivalFloorMatches`, гистерезис 8/9 px vs 80 px (10×) и ложный 90-тиковый fallback `atPost = true` (в т.ч. на `T Roof`!). | Критичный | Локальный фикс |
| **DEF-E04** | `engine/know/reach.js:61-151` + `look-threat.js:187` | `ROUTE_ETA` по грубому 2D-графу с хардкодом `SP_ALIASES` Mirage; `bzOf` 2D склеивает перекрывающиеся этажи; `BZ.portal` пришит извне и не сбрасывается в `beliefBuild()`. | Высокий | Точечный рефакторинг маршрутных оценок (`AD-09`) |
| **DEF-E05** | `engine/match/items.js:35,43-44` + `geometry3d.js:251-277` + `look-arbiter.js:116,121-125` + `smoke-react.js:126,257-289` + `tools/diag/v653_marks_repro.js:182-183` | Комплексный сбой боевых прострелов: `bulletVictim` с `skip=null` отключает 3D-высоту `lz` и передаёт `sh.z` вместо `wbExit.z`; `m3TraceSolids` склеивает воздух ≤90u и даёт 92u; `b._spam` (`sc=2`) проигрывает `contact` (`sc=2..7.2`) и блокирует выстрел; `v653_marks_repro.js` всегда даёт `wbShots=0` (нет `simEvIn`). | Высокий | Локальный фикс (вся цепочка прострелов) |
| **DEF-E06** | `engine/match/round.js:223-283` + `turn.ts:11` + `smoke.js:311-315` | Неполный сброс раунда: **178 незачищенных полей ботов на Mirage / 169 на Ancient**, `soundPings` (65 кругов в R2), `_stepP`, `_badClimbs`, `_tgt`, `_hand`, `_land`, `_keys`, `_ffFrac`, `_reangleNext`, `reloadUntil`, `pfacing`, `BEEP_NEXT`, `nadeReactCd`, `awpSmokeCd`, `FLASH_ASK_N`. | Критичный | Системный рефакторинг сброса `BotRoundState` (`AD-10`) |
| **DEF-E07** | `engine/core/modes.js:116,192-200`, `debug/lab-rec.js:30,132,138,166,169`, `debug/trace.js:59-72`, `match/journal.js:151`, `nades/self.js:219` | `sbTick` не двигает `roundStartTick`; `dvPlace` теряет `q[3]` (`z`); `labSit("sideswitch")` и 2-я пистолетка всегда `false`; runtime monkey-patching `teamBrains` в `trace.js`; `roundClutchResult` печатает ID вместо ника; `_dumpVoice` срабатывает 1 раз за матч. | Средний | Локальный фикс |
| **DEF-E08** | `tools/r7/kernels/src/cast.rs:49-128` vs `geometry3d.js:422-545`; `geometry3d.js:235,254`; `path-search.js:5,455` | `r7_nade` в `.wasm` рассинхронизирован (11 vs 13 SAT плоскостей, нет `surface`) и не вызывается (12.2 млн вызовов `m3NadeTrace` идут в JS); `m3TraceSolids` и `ctx.avoid` (7.8%/5.1%) обходят WASM. | Средний | Точечный рефакторинг (после замеров) или очистка обходов |
| **DEF-E09** | `tools/rebuild/typecheck.js:77`, `meta_know.js:170,190`, `frame_contract.js:85,179,198`, `build_rules.js:20,36`, `inv_run.js:73`, `src/build.py` vs `mkpub.py`, `tools/dev/verify_fast.py:132` | Сломан `--js` на Windows (`0` вместо `1028`); `meta_know` всегда `EXIT 0`; `frame_contract --check` мутирует файлы; `Р-16` ослеплено сеттерами; `inv_run --strict` ловит 4/32 инвариантов; `verify_fast` не запускает `v653_wave*` и тестирует не-Worker сборку. | Критичный | Локальный фикс инструментов CI |

---

## Раздел III. Потенциальные риски (`RISK-01` .. `RISK-12`)

1. **`RISK-01` (Средний):** чтение `b._nearestEnemyBot` в этапах 4–5 (`assist.js:109`, `contact.js:51,115`, `damage.js:100`, `sound.js:245`, `endgame.js:175`) с 1-тиковым лагом относительно `engSee` — при перемещении/скрытии врага на текущем тике возможна микро-рассинхронизация.
2. **`RISK-02` (Высокий):** кэш маршрутов `PATHQ` (`sites-spots.js:6-20`, `TTL=32`) в `pathLenTo` не включает `fires`, `_badClimbs`, `b.walking` и `knownPathSpots` в ключ — до 0.5 с возвращается устаревший маршрут; сброс при `PATHQ_N > 6000` даёт статтер.
3. **`RISK-03` (Средний):** в `engine/debug/problem-watch.js:108,116` локальное `var paused` затеняет глобальный `paused`, `busy` не включает `_waitPopUntil`/`_ppWaitUntil`/`_smokeWait`/`_utilW` (риск ложных `stall`), а `PROB` включён в игровой `__SNAP`.
4. **`RISK-04` (Средний):** `r7PathStale` (`path-search.js:458-460`) опирается только на ручной `navGraphBump()` — любое забытое обновление `zoneGraph` оставит WASM на старом графе.
5. **`RISK-05` (Низкий/Средний):** `tuning.js:44` перезаписывает `SPEED`/`ACCEL` из `weapons-bots.js:56-57` при загрузке — хрупкость к порядку `rebuild/files.json`.
6. **`RISK-06` (Средний):** `bomb.js:374` не проверяет `Math.abs(b.z - bomb.z)` при старте дефуза (риск дефуза с другого уровня).
7. **`RISK-07` (Высокий):** `bot/highlights.js:11` и `team/tactics.js:116` читают `localStorage` без включения `HL`/`OPP` в отпечаток чекпоинтов `mkFp()` (`src/snapshot.js:290`) — скрытый дрейф детерминизма Browser vs Node.
8. **`RISK-08` (Низкий):** затенение глобального `var PP` локальными `var PP = sitePlantPro(...)` в `events.js:178`, `sites-spots.js:220`, `save-retake.js:183`.
9. **`RISK-09` (Низкий):** в `endgame.js:196` нет защитной проверки `b._egC.spot` перед `setPost` (в отличие от строк `120,150,183`).
10. **`RISK-10` (Низкий/Средний):** `WARM.snap` (`modes.js:52`) хранит полный снимок матча внутри переменной `WARM` из `FRAME_VARS`.
11. **`RISK-11` (Средний):** `src/mkpub.py:44` вырезает комментарии `^\s*//` до сборки (риск повредить многострочные литералы и сдвинуть хэш), а версия парсится только 3-значной регуляркой `\(v(\d{3})`.
12. **`RISK-12` (Высокий):** `20 из 76` модулей `engine/` без прямых исполняемых тестов (`12` static-text + `8` нулевых) и `14/40` (`35%`) сцен `scene_registry.json` в `known` скрывают регрессии при будущих правках.

---

## Раздел IV. Опровергнутые и скорректированные гипотезы (`REF-01` .. `REF-08`)

| ID | Исходная гипотеза | Фактический вердикт по коду / прогону |
|---|---|---|
| **REF-01** | «Наблюдатель `problem-watch.js` мутирует глобальный `paused` из `tick.js:6`» | **ОПРОВЕРГНУТО:** на `problem-watch.js:116` объявлена локальная переменная `var paused = ...` внутри коллбека `bots.forEach` (опасное затенение имени, но не мутация глобала). |
| **REF-02** | «Глобальный `PP` (`pro-positions.js:11`) мутируется из 3 чужих файлов» | **ОПРОВЕРГНУТО:** глобальный `PP` мутируется только в `pro-positions.js:26,38,45`; в `events.js`, `sites-spots.js`, `save-retake.js` объявлены локальные `var PP`. |
| **REF-03** | «Паритет активных WASM-ядер `r7Cast`/`r7Path` нарушен правками v649–v653» | **ОПРОВЕРГНУТО:** прогон `r7Mode("shadow")` (12 000 тиков, 11.9 млн сверок на Mirage и Ancient) показал **`R7.bad = 0`**. Реальный рассинхрон касается только невызываемого `r7_nade` (`cast.rs`). |
| **REF-04** | «Звуки CS2 в Worker теряются в основном из-за перезатирания `WK.F = d.F` в `view/app.js:281`» | **СКОРРЕКТИРОВАНО:** в штатном цикле `WK.busy` сериализует кадры, поэтому `WK.F` не перезатирается; реальная причина 100% потери звуков — `src/snapshot.js:209→220→223` (`SHOW_Q.length = 0` очищает `o.SHOW_Q` по ссылке **до** `mkPack`). |
| **REF-05** | «Писк лежащей (`dropped`) бомбы в `bomb.js:333` заглушает слух CT» | **ОПРОВЕРГНУТО ДЛЯ `dropped`:** ветка `bomb.js:332-345` выполняется только для **поставленной** бомбы (`bomb.state === "planted"`). |
| **REF-06** | «`assist.js:109` (`m._nearestEnemyBot`) раскрывает невидимого врага тиммейту» | **СКОРРЕКТИРОВАНО:** `m._sawEnemy` на `:107` гарантирует видимость для `m` на прошлом тике; реальный дефект — телепатический обход `voice.js` с точными `E.x/y/z`, 1-тиковый лаг и отсутствие проверки `b.blindUntil`. |
| **REF-07** | «Тесты `v653_wave*` целиком декоративные (не исполняют движок)» | **ОПРОВЕРГНУТО:** все 4 набора `v653_wave*` реально собирают `core_build.py` и исполняют `core_run.js`; проблема в том, что они не включены в `verify_fast.py`/`l0`/`l2` (а 100% статический тест без исполнения — `roles_p2.test.js`). |
| **REF-08** | «В `BAL` (`tuning.js`) есть неиспользуемые ручки и в `tick-keys.js:49` перепутан знак стрейфа» | **ОПРОВЕРГНУТО:** все 23 ключа `BAL` читаются в `engine/`; знак `(vx*ux - vy*uy)` в `tick-keys.js:49` идентичен `fight.js:162` и согласован с инверсией Y. |
