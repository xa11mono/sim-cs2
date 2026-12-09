# Карта потоков информации, конфликтов владельцев и причинно-следственных связей (`v653-intelligence-audit`)

Дата аудита: 2026-12-09. База: `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`, `HEAD = 11d1d9b`.

---

## 1. Схема фактической архитектуры

### 1.1. Реальный граф зависимостей слоёв (`SCC-71`) vs целевая архитектура

```mermaid
flowchart TD
    subgraph SCC["Монолитная циклическая компонента SCC-71 (71 из 76 файлов engine/ + view/)"]
        CORE["engine/core/* (6 из 7)<br/>часы, режимы, stepTick/stepBot"]
        TEAM["engine/team/* (11)<br/>tactics, igl, ct-setup, roles, economy"]
        BOT["engine/bot/* (20)<br/>brains, task, look*, fight*, move, shoot"]
        NADES["engine/nades/* (9 из 10)<br/>9 контуров: plan, lineups, decide, self, throw*"]
        KNOW["engine/know/* (6)<br/>belief, events, intelDeath, voice, reach"]
        SENSE["engine/sense/* (3)<br/>fov+roamer, sound+6 реакций, vision"]
        MATCH["engine/match/* (6)<br/>bomb, damage, items, round, journal"]
        NAV["engine/nav/* (4) и engine/map/* (4 из 5)<br/>levels, path-search, geometry3d, sites-spots"]
        CORE <--> BOT
        TEAM <--> BOT
        TEAM <--> NADES
        BOT <--> KNOW
        BOT <--> MATCH
        MATCH <--> NADES
        MATCH <--> SENSE
        SENSE <--> KNOW
        NAV <--> BOT
        NAV <--> TEAM
    end

    DMATH["engine/core/dmath.ts (ВНЕ SCC)"]
    ZONES["engine/map/zones.js (ВНЕ SCC)"]
    FLIGHT["engine/nades/flight.js (ВНЕ SCC)"]
    LAB["engine/debug/lab-rec.js + lab-chapters.js (ВНЕ SCC)"]

    ZONES --> DMATH
    FLIGHT --> DMATH
    SCC --> DMATH
    SCC --> ZONES
    SCC --> FLIGHT
    LAB --> SCC
```

### 1.2. Фактический порядок одного тика `stepTick` (`engine/core/tick-step.js:6-79`) и инверсии

```mermaid
flowchart LR
    S0["Этапы 0-3<br/>часы, freeze/ending, modes"] --> S41["Этап 4.1 teamBrains()<br/>ambushTick, contactTick, hurtReactTick(+8т!),<br/>tBrain, ctBrain, endgame, reload/assist/finish"]
    S41 --> S42["Этап 4.2<br/>nadeBrains(), updateNadeTasks()<br/>прямой lookFace(nade)"]
    S42 --> S43["Этап 4.3 nadesTick()<br/>detonate: lookFace(flash-dodge), onBlind,<br/>smokeShift, applyDamage -> intelDeath"]
    S43 --> S5["Этап 5 bots.forEach(stepBot)<br/>moveSpeedTick, fightCycleTick(_fc),<br/>moveSoundEmit(порядок bots!), ladderTick,<br/>motion, lookTurnBy(move по старому lookTarget)"]
    S5 --> S61["Этап 6.1 resolveEngagements()<br/>engSee(зрение t), engDecide(раз в 12т),<br/>lookTick(8т), engShoot(CT первый!)"]
    S61 --> S62["Этап 6.2<br/>smokeSpamTick, wallbangTick,<br/>infoFallbackTick(ДО WorldModel!)"]
    S62 --> S7["Этап 7 World Model (в КОНЦЕ тика)<br/>teamInfoTick, posTick(16т), knowTick,<br/>teamTick, beliefTick(раз в 16т)"]
    S7 --> S8["Этап 8<br/>checkRoundEnd, probTick"]
```

**Зафиксированные инверсии и многократные перезаписи за 1 тик:**
1. Этапы **4–5** исполняют тактику, гранаты, пики и движение по `_visible` / `_sawEnemy` / `lookTarget` **прошлого тика** и `belief` давностью до **16 тиков** (`250 мс`).
2. **Инверсия обстрела (`hurtReactTick`):** урон пишется в `4.3` и `6.1`, а `hurtReactTick` идёт в `4.1` → на первом доступном тике `T+1` условие `(tick - evT) % 8 !== 0` (`contact.js:403`) гарантированно сжигает 7 тиков (`+125 мс`).
3. **Инверсия ножа (`ambushTick` vs `knifeTick`):** в `4.1` `ambushTick` (`assist.js:339`) берёт нож, в `5` `knifeTick` (`items.js:214`) снимает его с `_drawUntil = tick + 26`.
4. **Инверсия ребаланса (`infoFallbackTick`):** работает в `6.2` — **после** перестрелок, но **до** обновления `knowTick`/`teamInfoTick`/`beliefTick` в этапе `7`.
5. **Зависимость от порядка массива `bots`:** `moveSoundEmit` (`tick-step.js:157`) внутри `bots.forEach` и `engShoot` (`engagements.js:222-223`, CT всегда первый — `О-02`) + мутации постов прямо на килле в `tryShoot`.
6. **Многократные перезаписи за 1 тик:** `b.facing` до **4** раз (`throwNade` → `detonate` → `stepBot "move"` → `lookTick`), `b.curSpeed` до **5** раз, `b.path` до **6** раз, `b.post` до **8** раз.

---

## 2. Карта потоков информации и проверка принципа `Perception → World Model → Decisions → Execution → Feedback`

**Фактический вердикт:** заявленный принцип **НЕ соблюдается**. Реально в ядре действует обратный конвейер `Decisions(t-1) → Motion(t-1) → Sensors(t) + Side-Effect Commands → WorldModel(t)`.

| Поток | Источник (Sensor) | Промежуточное искажение / разрыв | Модель мира / Задержка | Потребитель и обходы |
|---|---|---|---|---|
| **1. Зрение** | `engSee` (`engagements.js:24-62`), дубль `visParts` в `tick-jump.js:128` | `hasLOS` только на высоте `VIS_EYE.stand`; 63 вызова 4-арг. и 46 5-арг. `hasLOS` без `z`; `smokeBlocks` без `z` превращает дым в столб на все этажи; `lookVisible` кэширует без `z` и `VIS_GEN`. | Записывается в этапе 6.1, попадает в `teamInfoTick`/`knowVision` в этапе 7; `lkpSet` и `beliefObserve` **теряют `z`**, `belief` пересчитывается раз в `16` тиков; `clearAll` зачищает зоны сквозь дым/слепоту/стены. | В этапах 4–5 решения читают прошлый тик; `b._nearestEnemyBot` течёт из `t-1` с живыми координатами цели. |
| **2. Слух и взрывы** | `tick-step.js:157`, `shoot.js`, `sound.js:emitSound`, `bomb.js:332,351` | Однослотовый `b.heardSound` с `HEAR_PRIO`: `bombBeep` (`kind:"plant"`, prio `4`) каждую секунду глушит `shots`(`3`)/`steps`(`2`); отсутствуют `"hurt"/"he"/"bounce"/"drop"` (`prio=1`); примесь синтетики `"call"` и `"fade"`; `defuseSound` каждые 64 тика срывает `tDefuseGo` и `remT`. | `ears` считываются в `knowHearing` в конце тика (этап 7); `noticeShooter` при провале вешает 3-с `ignoredShooter`, блокирующий даже визуальную `kvLast`. | При писке бомбы СТ срывают взгляд в стену (`look-arbiter:131`), стреляют в смок (`smokeSpamTick:152`) и в стену (`wallbangTick:269`). |
| **3. Обстрел и урон** | `damage.js:182` (`_hurtT`/`_hurtFrom`), `shoot.js:244,277` (`_shotAtT`/`_shoulderShot`) | Пулевые вызовы не передают `o.from` → в `b._hurtFrom` точные `{foe.x, foe.y, foe.z}`; `_shoulderShot` передаёт живую ссылку `SS.by` и точное оружие/присед в `fight.js:276`. | `hurtReactTick` в этапе `4.1` пропускает тики `T+1..T+7` (`% 8 !== 0`) и отключается при `b._fc`; `exposedShiftTick` отключается при реальном ранении (`_hurtT`). | Жертва либо не реагирует (во время `_fc` или в окне 125 мс), либо получает **нелегальные точные 3D-координаты** стрелка через дым/стену (`DEF-A02`, `DEF-A03`). |
| **4. Командный войс** | `voice.js` (`teamChannel`), + `8` телепатических обходов | Посмертный колл без видимости (`kind:"hear"` на `:181`) **всегда** дропается на `:237` (`говорящий погиб`); `teamHeardDied` (`:191`) читает чужой `teamIntel[foe].sig`; `teamHeardToIntel` пишет в `REACH` мимо `REACH_E` и теряет `z`. | `8` мест обходят задержку войса (`0.3–0.8 с`), напрямую инжектируя `knowIntel`/`knowSound`/`_coverDir` (в т.ч. `assistPeek` по `E.x,E.y,E.z` и `onBlind`). | Десинхронизация знаний между ботом и командой, мгновенная телепатическая реакция рядом со слепым/убитым. |
| **5. Гранаты и экономика** | `economy.js`, `plan.js`, `lineups.js`, `decide.js`, `self.js`, `exec-sync.js`, `throw*.js` | `teamNadePlan` до покупки оружия; докупка помечается `m:"now"`; `naiPickAndAssign` пропускает `npCanUse`; `decide.js:211-217` читает `tt.phase`/`tt.site` у врага; `heDodgeTick` читает `n.tx/etaDet`; `sectorCoverageEval` имеет `|| true`; `NADE_BUDGET_N=1` тратится на cache-хите. | 9 контуров пишут `b.nadeTask`/`throwNade` с несовместимыми критериями `exec`/`exuCritical` и `z=0` в `luBehind`/`exuLanded`. | Смоки сжигаются до выхода, на A Split доходит 1 смок, `runupTick` сносит чужие посты, тактика не перестраивается при срыве гранаты. |
| **6. Движок → Worker → UI** | `src/snapshot.js`, `view/app.js`, `view/*`, `src/mkpub.py` | В `frameTakePack` `o.SHOW_Q` ссылается на `SHOW_Q`, который чистится `SHOW_Q.length=0` **до** `mkPack` (`209→220→223`); в `hot` нет `bomb` (рвётся `bomb.carrier === bot`) и опечатка `nades`; `sndBody` теряет `"draw"/"jump"/"reload"`; `mkpub.py` ≠ `build.py`. | В Worker-релизах `mkpub.py` звуки CS2 и баннеры `SHOW_Q` обнуляются, иконка C4 у `T3` моргает, слой «Прострелы» рисует `wbList()`, `DEFAULT_TAC_TEMPO` даёт `NaN %`. | Пользователь на `8081` слышит тишину, видит мигающую бомбу, `NaN %` и неполный слой прострелов, хотя не-Worker тесты проходят. |

---

## 3. Реестр конфликтующих владельцев состояния

| Состояние / Поле | Официальный «владелец» (`owners.json`) | Реальная картина записи и конфликтов |
|---|---|---|
| **Взгляд:** `b.facing`, `b.lookTarget`, `b.lookReason`, `b._lookLvl`, `b._hand`, `b._sl`, `b._lkPt` | `turn.ts`, `look-arbiter.js`, `lookApply`, `lookReasonSet` | **5 конкурирующих слоёв:** `lookPlan` (жёлтая `_lkPt`) → `lookArbiterR` / обход `enemy` → теневой `smoothLookFilter` (переписывает `lookTarget` и `lookReason`, убитый фильтр `look.z == null`) → `throwHold` / `b._hand` / `H.gap` / `pitchTurnStep` → прямые `lookFace`/`lookTurnBy` из `damage.js` (`flash-dodge`), `throw.js` (`nade`), `tick-step.js` (`move`). `b.lookReason` переписывается до 3 раз за тик. |
| **Задача и пост:** `b.post`, `b._task`, `b._reposUntil`, `b._probeLock`, `b.atPost` | `task.js` (`setPost`, `clearPost`, `taskKeep`, `taskSetProbeLock`) | Заявки из **26** файлов (**123** вызова `setPost`); **86** отказов `{ok:false}` игнорируются; **18** обнулений `taskKeep(b, 0)`; `taskSetProbeLock` (формально `exclusive`) зовётся из **10 файлов / 23 мест**; `rebal*` висит `Infinity`; `ambush` (`lv=9`) выше `retake`/`rotate`/`postplant` (`lv=8`); `clearPostDo` не уведомляет владельцев. |
| **Бой:** `b.state`, `b.holding`, `b._fc` | `fight-state.js` (`files: fight, assist, shoot, fight-state, engagements`) | `b.state` реально пишется в **11** файлах (`bomb`, `exec-sync`, `throw-checks`, `items`, `sound`, `round`, `move`, `modes`, `trace` и др.). Параллельно `b._fc` (`fight.js`) перебивает `curSpeed` в `tick-step.js:124` и глушит `hurtReactTick` в `contact.js:394`. |
| **Движение и остановка:** `b.path`, `b.pathIdx`, `b.curSpeed`, `b.walking`, `b._waitPopUntil`, `b._ppWaitUntil` | `move.js`, `tick-step.js`, `levels.js` (6 файлов в `owners.json`) | `b.path` переписывается **10** раз напрямую в обход `movePath`/`moveTrace`; `curSpeed` пишется в `move.js`, `tick-step.js`, `levels.js`; заморозки `_waitPopUntil`/`_ppWaitUntil` ставятся из **8** файлов без отмены/уведомления владельца `b.post`. |
| **Гранаты:** `b.nadeTask`, `b._nplan`, `nadeFlags` | `nades/*` (10 файлов в `owners.json`, `nadeCancel`) | **9** контуров; `execPlanBuild`, `naiPickAndAssign`, `lineupTick`, `exuReassign` пишут `b.nadeTask` в обход `assignNade`; `naiPickAndAssign` обходит `npCanUse`; `throwNade` вызывается напрямую из `decide.js`, `self.js`, `ct-early.js`; `nadeFlags` мутируется из **6** чужих файлов. |
| **Командный план и роли:** `teamTac.T`, `teamTac.CT`, `b.tRole` vs `ctRoleNow`, `bomb` | `tPhaseSet` (`igl.js`), `ct-setup.js`, `bomb.js` | `tSetSite` не сбрасывает весь контекст тактики и ролей; `brain-ct`/`ct-early` игнорируют `ctRoleNow` и читают `b.tRole`; `bomb.*` напрямую мутируется из `modes.js` и `sound.js:125`; `PP` затенён в 3 файлах; `BZ` мутируется из 4 файлов. |
| **Слух и знания:** `b.heardSound`, `b.lastIntel`, `b._hurtFrom`, `b._shoulderShot` | `knowledge.js` (`knowHear`, `knowSound`), `events.js` | Единый слот `heardSound` переписывается писком бомбы (`plant`) и синтетикой `"call"`/`"fade"`; `b._hurtFrom` (`damage.js:182`) и `b._shoulderShot` (`shoot.js:277`) передают точные координаты врага мимо `hearPos`; `lkpSet`/`beliefObserve` теряют `z`. |
| **Кэши и таймеры:** `spotCache`, `PATHQ`, `b._lvc`, `64–70` таймеров вне `_locks` | Частичный реестр `owners.json._locks` (только `10` полей) | `spotCache` пропускает `10` параметров `pickSpots`; `PATHQ` не включает `fires`/`_badClimbs`/`z`; `lookVisible` кэширует без `z`/`VIS_GEN`; **64–70** таймеров на боте не контролируются, **178** полей не сбрасываются в `resetRound`. |

---

## 4. Причинно-следственная карта: Архитектурные дефекты → Пользовательские проблемы (все 20 отметок и 4 ТЗ)

| Пользовательская проблема / Отметка / Требование ТЗ | Корневые архитектурные дефекты (`AD-*`) и конкретные дефекты (`DEF-*`) | Почему повторяется после прежних фиксов |
|---|---|---|
| **Отметка 1 (`CT0` шёл в обход 2401 px вместо CT Spawn → Hole → Window)** | `AD-09`, `DEF-E02`, `DEF-E04`, `RISK-02`: 2D-оценка `ROUTE_ETA`, `PATHQ` TTL 32 без учёта динамики и `_badClimbs` (10-с бан + откат на JS-Дейкстру). | Исправляли лишь `navPlayerWall` у `Hole`/`Vent`, оставив рассогласованные оценки `ROUTE_ETA` / `PATHQ`. |
| **Отметки 3, 12, 16 (сломаны прыжки на ящики, Car→B, Window, `T1` на `T Roof`, ложный `atPost`)** | `AD-09`, `DEF-E01`, `DEF-E02`, `DEF-E03`: `duckAir` `!state.crouch` (`flight.js:447`), `CLIMB_MAX_STEP=76` > реального прыжка (8 лестниц Mirage), `planPhysicalJump` без `bodies` → 10-с бан `_badClimbs`, торможение `moveSpeedTick` на `T Roof`, `updatePost` без `postArrivalFloorMatches` и с 90-тиковым фолбэком `atPost`. | Подкручивали физику или 1 ребро отдельно от `laddersBuild`, `moveSpeedTick` и 3D-валидации `updatePost`. |
| **Отметки 3, 6, 11, 17 (перекол на B → идёт в Palace; носитель бомбы первым; CT оголяют B; T не используют пустой B; `ambush` пропускает врагов)** | `AD-04`, `AD-07`, `DEF-C13`, `DEF-D01`..`DEF-D06`, `DEF-D08`: плоский `TASK_LEVEL`, нет `planEpoch` в `tSetSite`, `b.tRole` вместо `ctRoleNow`, `probeInfo` до жребия, `rushFollow` проигрывает `plantspot`, `bO < 0.9` блокирует перекол, `lurker` уходит с пустого B, `ambush` (`lv=9`) + `ambushHoldFire` + конфликт с `knifeTick`. | В `tSetSite` вручную дописывали строки тегов (забыв `inDef` и `_probeLock`), а `ambush`/роли настраивали локальными порогами поверх `TASK_LEVEL`. |
| **Отметки 4, 5, 10 (взгляд в `Jungle` при живом напарнике на Mid; жёлтая vs белая линия; развороты спиной)** | `AD-02`, `AD-05`, `AD-06`, `DEF-C01`..`DEF-C05`, `DEF-C15`: 5-слойный пайплайн взгляда (`lookPlan` vs `lookArbiter` vs `smoothLookFilter` vs `H.gap`/`throwHold` vs `lookFace`), мёртвые проверки `look.z == null`, 16-тиковый лаг `belief`, `landLook` до 2.95 с, `lookVisible` без `z`. | Чинили отдельные коэффициенты (`LOOK.stick`, `setupLook`, `SL_MORE`), не убрав расщепление `lookPlan` / `lookArbiter` / `smoothLookFilter` / `handTurn`. |
| **Отметки 2, 9, 12, 15 (нет гранат на выходе, 1 смок в Mirage A Split, лишние деньги, опасные лайнапы в обход, `NaN %`)** | `AD-08`, `AD-09`, `DEF-B04`, `DEF-D09`..`DEF-D12`: 9 контуров гранат, `naiPickAndAssign` без `npCanUse` сжигает смоки до выхода, `teamNadePlan` до оружия, `NADE_BUDGET_N=1` на кэш-хите, `luBehind` `z=0`, `luPathUnsafe` по прямой, `sectorCoverageEval` с `|| true`, `DEFAULT_TAC_TEMPO` без `mid`/`late`. | Подключили `nades.ai` поверх старых `decide.js`/`lineups.js`/`economy.js` без единого `UtilityCoordinator`. |
| **Отметка 13 (однообразный постплант, нет перестроений)** | `AD-07`, `DEF-C09`, `DEF-D13`: одноразовый кэш `ppProGroup`, жадная близость к бомбе, `dfGo === "all"` на каждого дефуза, `bomb.js:351` ломает `remT` и `tDefuseGo`. | Нет сценарной модели постпланта и динамического распределения анти-дефуза. |
| **Отметка 14 (обстрел `T1` со стороны игрока 8 без реакции, не понимает уязвимость позиции)** | `AD-02`, `AD-03`, `AD-05`, `DEF-A02`, `DEF-A03`, `DEF-C06`, `DEF-C07`: 8-тиковый сдвиг `hurtReactTick` + блокировка по `b._fc`, отключение `exposedShiftTick` при ранении, блокировка `H.gap`, потеря `z` в `lkpSet`/`beliefObserve`, при этом нелегальный сброс истинных координат в `_hurtFrom`/`_shoulderShot`. | Реакция размазана по 4 местам (`hurtReactTick`, `exposedShiftTick`, `look-arbiter`, `fightCycleTick`) в перевёрнутом тике. |
| **Отметки 7, 8, 19 (звуки CS2 пропали на `8081`, странные звуки старта, `"draw"/"jump"/"reload"`)** | `AD-10`, `DEF-B01`, `DEF-B03`, `DEF-E06`, `DEF-E09`: `SHOW_Q.length = 0` до `mkPack` в Worker (`snapshot.js:209→220→223`) убивает 100% звуков; `"draw"/"jump"/"reload"` нет в `sndBody`; `build.py` ≠ `mkpub.py` прячет баг от CI. | Тесты гонялись без Worker (`build.py`), релиз шёл в Worker (`mkpub.py`). |
| **Отметка 20 (моргает иконка C4 у игрока 3 `T3`)** | `AD-10`, `DEF-B02`: `bomb` отсутствует в `hot` в `src/snapshot.js:200` → на дельтах рвётся ссылочное равенство `bomb.carrier === bot` в 3 файлах HUD/радара. | Worker дельта-протокол оперировал ссылками на пересоздаваемые объекты ботов. |
| **Отметка 18 и ТЗ по прострелам/дыму/флешу/слуху/Killfeed** | `AD-06`, `AD-09`, `AD-10`, `DEF-B05`, `DEF-C08`, `DEF-C11`, `DEF-C12`, `DEF-E05`: `map-cover.js` рисует `wbList()`, `bulletVictim` с `skip=null` отключает проверку `lz` и шлёт `sh.z`, `m3TraceSolids` склеивает слои, `b._spam` проигрывает `contact`, `wbShots` = 0 из-за отсутствия `simEvIn`, писк бомбы глушит слух, `clearAll` чистит через дым, посмертный колл мёртв. | VPK-геометрию подключили к `wbTraceRay`, не доведя её до `map-cover.js`, `bulletVictim`, `look-arbiter` и телеметрии `simEvIn`. |
| **Межраундовая деградация (раунд 2 наследует раунд 1) и утечки FoW в ТЗ 1–4** | `AD-03`, `AD-10`, `DEF-A01`..`DEF-A10`, `DEF-E06`, `DEF-E09`: `178` незачищенных полей ботов + `65` `soundPings`; `10` каналов утечек FoW (`decide.js:211-217`, `_hurtFrom`, `_shoulderShot`, `teamHeardDied`, `bomb`, `heDodgeTick`, `smoke.js:306`, `items`, `physicalDetour`, `aggrObs`), невидимых для `truth_reads.js` и `meta_know.js` (`EXIT 0`). | Отсутствует физический `DecisionWorldView`, единый `BotRoundState` и обязательное падение CI на утечках. |
