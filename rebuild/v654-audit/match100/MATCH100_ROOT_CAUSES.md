# Мастер-отчёт первопричин матча №100 и M0-аудит (`bfd1434`)

**Базовая точка:** ветка `v654-team-intel-v6`, коммит `bfd1434fb6638a62c096f042aee81a79bec83d98`  
**Карта и прогон:** `Mirage`, `matchNum = 100`, `30500` тиков (`5` завершённых раундов, счёт `CT 2 : T 3` + freeze/начало R6)  
**Паритет и стабильность:** `parityOk = true`, хеш `SIM_SHOW=true` vs `SIM_SHOW=false` на `t=2000` и в конце идентичен (`bce93a8b3fbd8ce5`), `errs = 0`, `pageErrors = 0`, `heDamages = []`.  
**Источники:** `MATCH100_BASELINE_TRACE.json`, `MATCH100_EVENTS_LOG.json`, `shots/visual_meta.json`, `rebuild/architecture-unification-audit/CONFLICT_REGISTRY.json`.

---

## 1. Сводка ключевых метрик базового прогона

| Показатель | Значение | Комментарий |
|---|---:|---|
| `ticksTotal` / раундов | `30500` / `5 + R6` | Завершены R1–R5 (`CT 2 : T 3`) |
| Голосовые реплики (`voices`) | `437` | `52+` инстансов утечки ников врагов по 6 шаблонам |
| Убийства (`kills`) | `36` | Вкл. `1` тимкилл `T2 -> T3` сквозь смок на `t=22395` |
| EXU-события (`exuEvents`) / броски (`throws`) / детонации (`dets`) | `85` / `324` / `37` | Зафиксированы срыв `t=10179` и утечка `EXU.items` во freeze |
| Прыжки/лестницы (`stairsJumpsCount`) | `329` | Выборка `80`: `79` прыжков (`CT2=37, T1=36, T0=6`), `1` climb (`T3`) |
| Нарушения арбитра (`dlogTotalViols`) | `79` | `70` последовательных (`conflicting=false`), `9` конфликтных (`conflicting=true`) |
| Сбросы/передачи C4 (`c4Drops`) | `13` | `2` тактических (`t=7139`, `t=15016`), остальные плант/смерть/отдача low-HP |

---

## 2. Сводная таблица эпизодов матча №100

| Эпизод / Окно | Тик / R | Боты | Наблюдаемый симптом | Первопричина и код | Целевой блок |
|---|---|---|---|---|---|
| `EP01_stairs` | `1210..1710` (`1480`), R1 | `T0, T3, CT2, T1` | Серийные прыжки на ступенях и ровном полу (`329` эпизодов, 3 прыжка `T0` на `z=-48`) | `AUD-014`, пороги `needStepJump` / `planPhysicalJump` (`levels.js`, `move.js`) | `7.6` |
| `EP02_air2005` | `2005`, R1 | `T3` | Торможение/«висение» у ступеней B Apps (`z=-186.8`), переключения `fight <-> route-blocked <-> physical-step-up` | `engine/nav/levels.js:575-740`, `engine/core/tick-step.js:420-653` | `7.6` |
| `EP03_climb4024` | `4024`, R1 | `T3, CT2` | `T3` застрял в `repos:hurt` (отказ `postplant:pro/hold`); `CT2` у решётки B; на `3881` утечка `"меня снял TeSeS"` | `task.js:245-310`, `intel.js:297` | `7.2`, `7.3` |
| `EP04_pickup4600` | `4620`, R1 | `CT1, CT2, CT4` | Подбор оружия `pickup` в концовке + конфликт `t=4394` (`repos:rlcover -> retake -> repos:rlcover`) | `items.js:140-420`, `task.js`, `AUD-009/010` | `7.2` |
| `EP10_11_nades` | `7139`, R2 | `T3, T2, T4` | Тактический сброс C4 на `T Spawn` (`t=7139`), затем смена плана на `Сплит B` (`t=8547`) | `bomb.js`, `igl.js` (контроль согласованности с раскидкой) | `7.5` |
| `EP12_15_swap_idle` | `8357, 8560`, R2 | `T0..T4` | В «Раскидка» `0/0` (нет комбо), на `8560` утечка ника `"у них закуп — у ..."` | `killfeed.js:180-335`, `engine/nades/self.js:36` | `7.3`, `7.5` |
| `EP16_fetch_flash` | `10179`, R2 | `T3` | Ложный «Срыв» при `"замена на альтернативный лайнап"` + `conflicting=true` на `10178` | `throw-checks.js:738-741` (`nadeTaskEnd` до `assignNade`), `exec-sync.js:476` | `7.5` |
| `EP17_22_postplant` | `12393`, R2 | `T0, T3` | `T0` в `repos:hurt` отклоняет `clearB`; конфликты `9328` и `12132` (`plantspot->utilWait->bombWait`) | `task.js`, `AUD-010` (`clearPost -> setPost`) | `7.2` |
| `EP23_26_look_molly` | `13021, 13494`, R2 | `CT2, T0, T3` | `CT2` (`hp=13`) в `repos:hurt` -> конфликт `13051`; дисбаланс весов зон взгляда (`Van 2.10`) | `task.js`, `look.js:1-200`, `voice.js` | `7.4` |
| `EP24_wall15354` | `15354`, R3 | `T3, T0` | Взгляд в парапет `T Roof` при `weakPlan (0.004)`: `S.pt=null`, но `LD.reasonFinal='look'`; утечка `EXU` R2 в R3 freeze (`13800`) | `look.js:650-658`, `turn.ts:175-179`, `round.js:244-322` | `7.4`, `7.5` |
| `EP18_19_splitA` | `16086`, R3 | `CT0..CT4` | Массовый `rotateSpotsA` после смерти `CT4`, переколы IGL `t=17451` (`A->B`) и `t=19245` (`B->A`) | `brain-ct-players.js:184-203`, `igl.js:330-525` | `7.2` |
| `EP27_endhunt_pick` | `20216`, R4 freeze | Все 10 | Артефакты `_ld (NaN)`, `_ldPlan`, `_ldZones` и `EXU.items` перетекают из R3 в R4 freeze | `engine/match/round.js:293-294` | `7.4`, `7.5` |
| `EP05_28_save_he` | `22330..22691`, R4 | `T2, T3, T0, T1, CT3` | `T2` теряет HP от `CT3` USP (`33->9`), тимкилл `T2->T3` сквозь смок (`22395`), сброс/передача C4 и конфликты `22538/22545`; `HE=0` | `damage.js`, `bomb.js`, `task.js` (`AUD-010`) | `7.2` |
| `EP20_25_mid_conn` | `27482`, R5 | `CT0..CT4, T1..T4` | Спам `rotateSpotsA` (261 вариант каждые ~8 тиков), отказ `stageA:T Ramp` у `T3`, смена взгляда у `T4` | `brain-ct-players.js:184-203`, `task.js` | `7.2`, `7.4` |
| `EP06_box28184` | `28184`, R5 | `T2, T3` | `T2` на ящике (`overV=0.93->1.0`), жёлтый луч `1 CT · 0.068` при `"цели нет"`; `T3` срывает `lineup:exec` | `look-debug.js:238-242`, `look.js:650-658`, `levels.js:611-621` | `7.4`, `7.6` |
| `EP07_stuck29168` | `29168`, R5 | `T1, T0, T2, T3` | `T1` на лестнице A (`z=-159`, `post=null`, `climb.t0=29167`), остальные берут `pickup` в `ending` | `levels.js:175-430`, `items.js` | `7.6`, `7.2` |

---

## 3. Каузальный граф взаимосвязей

```text
[1. Отсутствие полного сброса в resetRound() (round.js)]
   ├──► Не сбрасывает _ld / _ldPlan / _ldZones ──► Устаревшие NaN-метки во freeze (t=20216)
   └──► Не сбрасывает глобальный EXU ──► Отображение чужих гранат R2/R3/R5 в новом раунде (13800, 19809, 29486)

[2. Разрыв между решением взгляда и отладкой]
   look.js (weakPlan < 0.015 => S.pt=null)
     ──► turn.ts (LD.final=null, но LD.reasonFinal='look')
     ──► look-debug.js (не проверяет L.final перед рисованием луча) ──► Ложный жёлтый луч (t=28184) и взгляд в стену (t=15354)

[3. Нарушение порядка замены лайнапа]
   throw-checks.js:738-739 (nadeTaskEnd ДО assignNade)
     ──► exec-sync.js (exuNoteEnd => exuFail при пустой замене)
     ──► Ложный «Срыв» EXU (t=10179) + MULTI_TASK_WRITE_CONFLICTING (t=10178)

[4. Конкуренция арбитра задач + обходы clearPost->setPost (AUD-009/010)]
   clearPost() стирает историю/уровень задачи + паритет уровней (fetch=8 == lineup:exec=8, repos:hurt=6 блокирует релевантные задачи)
     ──► 9 конфликтов в тик (conflicting=true) + частые отказы по уровню + спам rotateSpotsA

[5. Прямые утечки FoW в голосовых вызовах]
   6 шаблонов подставляют .id врага (intel.js:72,110,297,441; endgame.js:218; assist.js:89; self.js:36)
     ──► 52+ реплики с раскрытием ника живого/мёртвого врага игрокам

[6. 2D/3D несогласованность на перепадах высоты (AUD-014)]
   navAt с допуском 64u + FLOOR_HEAD=72 в floorCover + физические зацепы
     ──► 329 прыжков на лестницах, переходы climb/step-up, белая рамка overV на ящиках (t=28184)
```

---

## 4. Итоги повторного аудита M0 (`AUD-001..023`) на коммите `bfd1434`

Источник сравнения: `rebuild/architecture-unification-audit/CONFLICT_REGISTRY.json` и фактическая проверка исходников + трассы `MATCH100`.

| ID | Приоритет | Статус до 7.1 | Фактический статус на `bfd1434` (M0) | Обоснование и связь с Матчем №100 | Целевой блок |
|---|---|---|---|---|---|
| `AUD-001` | `P0` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `knowKill()` (`events.js:276-295`) по-прежнему удаляет kill-сигнал при `saw=true` в тот же тик | `7.3` |
| `AUD-002` | `P0` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `intelDeath()` (`intel.js:311-328`) пушит точные `victim.x/y` в команду убийцы до проверки `kSawVic` | `7.3` |
| `AUD-003` | `P0` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `knowKill()` (`events.js:282-315`) приравнивает командный килл к прямой видимости (`foeDied`, сброс звуков `<=180px`) | `7.3` |
| `AUD-004` | `P0` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `ctUpdateHypotheses()` и `rememberRound()` (`brain-ct.js`, `ct-setup.js`) закрепляют гипотезы `fake_pattern` как истину | `7.3` |
| `AUD-005` | `P0` | `CLOSED_IN_BLOCK7` | **ЧАСТИЧНО РЕШЁН (расширен)** | Межматчевая изоляция (`REG-014`) закрыта в Блоке 7; **новая межраундовая утечка** в `resetRound()` (`EXU`, `_ld`, `_ldPlan`, `_ldZones`) подтверждена на `13800/19809/20216/29486` | `7.4`, `7.5` |
| `AUD-006` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | Смоки создаются с `.born`, а `igl.js:351,419` проверяют `s.tick \|\| tick`, что всегда даёт возраст `0 < 960` | `7.2`, `7.5` |
| `AUD-007` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | 2D-вызовы `zoneIdAt(x,y)` / `lkpSet` без `z` в `intel.js`, `belief.js`, `reach.js`, `lurker.js` | `7.3`, `7.6` |
| `AUD-008` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `beliefWorldSig()` (`belief.js:179-184`) включает координаты невидимых врагов в ключ кэша `zoneState`/`threatIntentHypotheses` | `7.3`, `7.7` |
| `AUD-009` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | 6 точечных проверок `b._task.t0 === tick` размазаны по 5 файлам вместо арбитра в `task.js` | `7.2` |
| `AUD-010` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | Вызовы `clearPost` + `setPost` обходят арбитр; в Матче №100 породили `9` `conflicting=true` записей | `7.2` |
| `AUD-011` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | 8 функций оценки знаний с несовместимыми окнами `4s..40s` | `7.3` |
| `AUD-012` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `knowSetupRead()` останавливается после `40s` и обновляет `setupRead` только при строгом росте `SRd.n` | `7.3` |
| `AUD-013` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | Двойной канал передачи инфы команде (`teamIntel.pend` vs голосовой `teamChannel`) | `7.3` |
| `AUD-014` | `P1` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `navAt` (64u Z-допуск) + 2D `computePortal`; подтверждён `329` прыжками/лестницами и `28184`/`29168` | `7.6` |
| `AUD-015` | `P2` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | Проверка `zsPre.state === "lost"` в `brain-ct-players.js:229,342` при отсутствии поля `.state` у `zoneState()` | `7.2` |
| `AUD-016` | `P2` | `OBSOLETE` | **ПОДТВЕРЖДЁН (`OBSOLETE`)** | `tSiteHist` / `RMEM.rush` не имеют читателей | `7.8` |
| `AUD-017` | `P2` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | 12+ перекрывающихся структур памяти в `tactics.js`, `ct-setup.js`, `belief.js`, `intel.js` | `7.3`, `7.8` |
| `AUD-018` | `P2` | `INTENTIONAL` | **ПОДТВЕРЖДЁН (`INTENTIONAL`)** | Поведение `rpHold()` / `rpWorldWith()` в `view/replay.js` является штатным UI-механизмом | `—` |
| `AUD-019` | `P2` | `CONFIRMED_STATIC` | **РАЗДЕЛЁН (`REFUTED` в части + `CONFIRMED`)** | Утверждение про всегда ложный `keepLineupPost` в `decide.js:424-429` **опровергнуто** (`nadeQueueNext` может переназначить `nadeTask`); требование рефакторинга 20 файлов `> 600` строк **подтверждено** | `7.8` |
| `AUD-020` | `P2` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | Жёсткая привязка к 2 сайтам `["A","B"]`, сетке `2048x2048` и Ancient-константам | `7.8` |
| `AUD-021` | `P2` | `NEEDS_RUNTIME_VALIDATION` | **ПОДТВЕРЖДЁН (подлежит профилированию)** | Горячие перерасчёты (`rotateSpotsA` × 261 каждые 8 тиков в `EP20_25`, `bots.filter`, `zoneState`) | `7.7` |
| `AUD-022` | `P3` | `SAFE` | **ПОДТВЕРЖДЁН (`SAFE`)** | `economy.js` (`ECO_KNOW`) использует только публичные события | `—` |
| `AUD-023` | `P2` | `CONFIRMED_STATIC` | **ПОДТВЕРЖДЁН** | `faceWrite()` централизован в `turn.ts`, но проблема расхождения UI/3D/weakPlan остаётся в `look.js`/`look-debug.js`/`view3d-frame.js` | `7.4` |
