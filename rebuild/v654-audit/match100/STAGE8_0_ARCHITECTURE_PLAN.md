# План архитектуры Этапа 8.0 — Единый арбитр намерений (`IntentProposal`, `STAGE8_0_ARCHITECTURE_PLAN.md`)

**Статус:** Read-only архитектурный проект (реализация отложена до Этапа 8.0 по утверждённой дорожной карте `MATCH100_IMPLEMENTATION_PLAN.md` и решению владельца).  
**База:** `v654-team-intel-v6` после Блока 7.8 (`BLOCK7_8_TASK_INVENTORY.md`, `DECISIONS.md` `АР-28`, `docs/rules/code.md`).

---

## 1. Цель Этапа 8.0

Заменить разрозненные вызовы прямой мутации каналов (`setPost`: 135 вызовов / 24 файла, `movePath`: 43 / 13, `assignNade`: 58 / 14, `fightState`: 3 / 2) и 10 унаследованных локальных таймеров-замков (`_locks` в `owners.json`) на **единый декларативный конвейер арбитража намерений (`IntentProposal` → матрица совместимости → единый исполнитель каналов)** с порядковой инвариантностью (order-invariance), строгой FoW-изоляцией и полной трассировкой решений (`IntentDecisionTrace`).

---

## 2. Контракт `IntentProposal`

Каждая подсистема (T/CT-мозги, IGL, бой, контакт, размен, подбор, гранаты, C4, эндгейм, лёркер) **не мутирует поля бота напрямую** и не вызывает `setPost`/`movePath`/`assignNade` в обход очереди, а публикует неизменяемое предложение в тиковый сборщик `intentPropose(bot, proposal)`:

```js
IntentProposal = {
  id: String,               // уникальный ключ источника ("contact:swing", "plantspot", "nade:exec:smokeA")
  channel: "post" | "look" | "nade" | "combat" | "c4" | "move",
  tag: String,              // свойство из TASK_PROP / LOOK_LEVEL / NADE_GOAL
  priority: Number,         // явный уровень важности (вместо порядка вызова функций в stepTick/teamBrains)
  subScore: Number,         // детерминированный tie-breaker внутри одного уровня приоритета
  epoch: Number|null,       // planEpoch командного плана T (или null для внеплановых задач)
  ttl: Number,              // срок удержания в тиках (заменяет разрозненные _*Until замки)
  minHold: Number,          // защищённое окно без джиттера (заменяет ручные _reposUntil / taskKeep)
  requires: Object|null,    // предусловия: alive, hasItem, sameSite, !planting, etc.
  payload: Object,          // { pt, look, walk, nadesSpec, c4Action, ... }
  reason: String,           // человекочитаемая причина для IntentDecisionTrace и HUD/UI
  source: String            // модуль-генератор ("tBrainPhases", "ctSetup", "fightState", "saveRetake", ...)
}
```

### Ключевые инварианты контракта
1. **Детерминированность:** арбитр сортирует предложения по кортежу `(-priority, -subScore, lexicalId)` **до** разрешения конфликтов — результат не зависит от порядка регистрации или порядка обхода модулей в тике.
2. **Единый владелец `epoch`:** любое предложение с `epoch !== null && epoch !== teamTac.T.planEpoch` отбрасывается арбитром на входе (исключает класс ошибок `staleEpochTasks`).
3. **Запрет скрытых обходов:** устаревшие параметры обхода (`skipTaskCheck`, `!opts.from`, отложенный `_blkSince >= 8`) удаляются; совместимость каналов задаётся единой декларативной матрицей.

---

## 3. Матрица совместимости каналов

Каналы бота группируются в 6 ортогональных доменов состояния:
- **`post`** (позиционная точка и стойка: `post`, `_task`, `crouching`)
- **`look`** (направление взгляда и прицел: `lookReason`, `lookTarget`, `facing` через `lookArbiterR` / `faceWrite`)
- **`nade`** (подготовка/бросок гранаты: `nadeTask`, `nadeQueue`, связь с `EXU`)
- **`combat`** (режим боя и укрытия: `state`, `holding`, `_fc`)
- **`c4`** (подбор/сброс/установка/обезвреживание C4: `bombAct`, `planting`, `defusing`)
- **`move`** (способ и скорость передвижения: `path`, `walking`, `curSpeed`, `detour`)

| Активный доминантный канал | Совместимость с `post` | Совместимость с `look` | Совместимость с `nade` | Совместимость с `combat` | Совместимость с `c4` | Совместимость с `move` |
|---|---|---|---|---|---|---|
| **`c4` (`planting` / `defusing` / `plantspot` / `fetch`)** | Владеет (если `noNadeTask`) | Разрешён (прикрытие/осмотр) | **Запрещён** (`TASK_PROP.noNadeTask`) | Ограничен (`defuse`/`plant` защита) | Эксклюзивен | Ведёт к точке C4 |
| **`combat` (прямой контакт / `_sawEnemy` / укрытие)** | Разрешён `repos:*` | Владеет (`LOOK_LEVEL.fight`) | Запрещён (кроме отхода/флешки контакта) | Эксклюзивен | Отмена `fetch` при контакте | Стрейф/уход за укрытие |
| **`nade` (бросок/разбег `lineup:exec` / `throwUntil`)** | Владеет (`lineup:*`) | Блокируется на время броска (`aim`) | Эксклюзивен (с `nadeQueue`) | Запрещён до конца броска | Запрещён (`noNadeTask` имеет приоритет) | Физический разбег/подход |
| **`post` (якорь / стейдж / дефолт / пост-плант)** | Эксклюзивен | По `lookArbiterR` (свободен) | Совместим вне `noNadeTask` | Перебивается при контакте | Перебивается `c4` | Идёт на пост / держит |
| **`move` (`detour` / `pickup` / `avoid`)** | Временное замещение | Свободен | По свойствам цели | Перебивается контактом | Подчиняется `plantspot` | Владеет маршрутом |

---

## 4. План снятия 10 унаследованных замков (`_locks` в `rebuild/owners.json`)

Базовый реестр замков зафиксирован в [BLOCK7_8_TASK_INVENTORY.md](BLOCK7_8_TASK_INVENTORY.md).

| № | Замок | Текущий владелец | Целевой механизм в Этапе 8.0 | Шаг удаления |
|---:|---|---|---|---|
| 1 | `_reposUntil` | `task.js` (`taskKeep`) | `IntentProposal.minHold` на канале `post` (`repos:*`) | `8.0.2` |
| 2 | `_tradeUntil` | `intel.js` (`tradeAlertSet`) | Приоритет/TTL предложения `tradeR` (без отдельного флага чтения в 6 файлах) | `8.0.2` |
| 3 | `_noPlantUntil` | `bomb.js` | TTL-предложение охлаждения `c4:plantCooldown` в арбитре C4 | `8.0.3` |
| 4 | `_stopPlantUntil` | `bomb.js` | Единый статус прерывания на канале `c4` (связан с `combat`/`sound` событиями) | `8.0.3` |
| 5 | `_ppWaitUntil` | `look-peek.js` | Условие ожидания готовности флеш-ассиста в канале `nade` / `post` (`requires`) | `8.0.3` |
| 6 | `_waitPopUntil` | `move.js` (`moveWaitPop`) | Барьер готовности хлопка внутри `EXU` + ограничение канала `move` | `8.0.3` |
| 7 | `_avoidPeekUntil` | `events.js` (`knowAvoidPeek`) | Пенальти/TTL кандидата в таблице `IntentProposal` канала `post`/`look` | `8.0.4` |
| 8 | `_roamSoundLockUntil` | `fov.js` | Подавление повторного события внутри детектора звука до генерации предложения | `8.0.4` |
| 9 | `_exposedUntil` | `shoot.js` | Локальное физико-боевое состояние окна выстрела (`combat`), скрытое за интерфейсом | `8.0.4` |
| 10 | `_drawUntil` | `items.js` | Внутреннее состояние анимации оружия (`items`/`shoot`), не участвующее в арбитраже задач | `8.0.4` |

---

## 5. Схема тестов инвариантности порядка вызовов (`Order-Invariance`)

После внедрения сборщика предложений порядок выполнения подсистем внутри тика перестаёт влиять на итог:
1. **Тест перестановки генераторов:** один и тот же снимок игрового тика запускается при прямом порядке вызова генераторов предложений (`[tBrain, nadeBrains, fightState, contactTick, assistTick, bombTick]`) и при обратном/случайно переставленном (детерминированные сиды перестановки).
2. **Ожидаемый инвариант:** итоговые решения по всем 6 каналам (`winner.id`, `winner.tag`, `winner.payload`, `rejectedReasons` для каждого бота) совпадают **100% побитово**, так как `intentArbiterResolve()` опирается только на `(priority, subScore, id)` и матрицу совместимости, а не на порядок `intentPropose()`.

---

## 6. Схема тестов изоляции знаний (`Knowledge-Isolation`)

1. **Единый запрет утечек на входе генераторов:** генераторы `IntentProposal` получают только read-only виды (`KnowledgeQuery`, `ecoKnowQuery`, `teamAgent(team)`, локальное восприятие бота `b._visible` / `ears`).
2. **Метаморфический FoW-тест (расширение `7.8.3a-4` и `v654_block7_3_fow_know.test.js`):**
   - Для произвольного среза живого раунда изменяются скрытые поля невидимых противников (`x`, `y`, `z`, `facing`, `money`, `primary`, `nades`, `teamTac[foe].site`, `teamTac[foe].execTick`).
   - Прогоняются все генераторы `IntentProposal` и `intentArbiterResolve()`.
   - Проверяется строгое равенство всех сгенерированных `IntentProposal[]`, победителей арбитра и выходов `IntentDecisionTrace`.

---

## 7. Формат трассировки решений `IntentDecisionTrace`

Лёгкий кольцевой буфер (аналог `DLOG.dec`, не включается в бинарный снимок состояния `__SNAP`, но доступен `LABREC`, `DIAG` и тестам):

```js
IntentDecisionTraceEntry = {
  tick: Number,
  round: Number,
  botId: String,
  epoch: Number|null,
  channel: "post" | "look" | "nade" | "combat" | "c4" | "move",
  winner: { id: String, priority: Number, subScore: Number, reason: String } | null,
  changed: Boolean,
  candidates: [
    { id: String, priority: Number, subScore: Number, source: String, accepted: Boolean, rejectWhy: String|null }
  ]
}
```

---

## 8. Пошаговая разбивка Этапа 8.0 (`8.0.1 .. 8.0.5`)

| Шаг | Содержание | Критерии приёмки |
|---|---|---|
| **`8.0.1`** | Каркас сборщика `IntentProposal`, матрица совместимости каналов и буфер `IntentDecisionTrace` (новый модуль `intent-arbiter` `<= 600` строк в `engine/bot/`) параллельно с существующими писателями (shadow-режим). | `sim.js check = 0`; zero `fpdiff` при shadow-трассировке; регистрация новых структур в `state_classes.json` и `files.json`. |
| **`8.0.2`** | Перевод каналов `post`, `look` и `nade` на `IntentProposal`; удаление `_reposUntil` и `_tradeUntil`. | `MULTI_TASK_WRITE_CONFLICTING = 0`, `taskOscABA = 0` на контрольной матрице; прохождение `v654_block7_2..7_8`. |
| **`8.0.3`** | Перевод `c4`, `move` (`movePath` из 13 файлов) и `combat` (`fightState`); удаление `_noPlantUntil`, `_stopPlantUntil`, `_ppWaitUntil`, `_waitPopUntil`. | Полное устранение прямых записей вне единых исполнителей; `0` конфликтов `fetch`/`plantspot` vs `nadeTask`. |
| **`8.0.4`** | Удаление оставшихся замков (`_avoidPeekUntil`, `_roamSoundLockUntil`, согласование `_exposedUntil`/`_drawUntil` через интерфейс), включение тестов Order-Invariance и Knowledge-Isolation. | Секция `_locks` в `owners.json` очищена от задачных замков; 100% прохождение тестов перестановки генераторов и метаморфического FoW. |
| **`8.0.5`** | Удаление legacy-прослоек `clearPost -> setPost`, финальная проверка производительности, паритета 2D/3D/Worker/Node и браузерная приёмка Этапа 8.0. | `sim.js check = 0`, `build_manifest --check ok`, `sim.js l0 8/8`, отсутствие деградации FPS/p99 и полный комплект регрессий `PASS`. |

---

## Связанные документы
- Инвентаризация каналов и 10 замков: `BLOCK7_8_TASK_INVENTORY.md`
- Реестр хардкодов карт для Этапа 8.1: `BLOCK7_8_MAP_HARDCODES_REGISTRY.md`
- Общая дорожная карта: `MATCH100_IMPLEMENTATION_PLAN.md`
- Архитектурные решения и правила кода: `../../../docs/architecture/DECISIONS.md`, `../../../docs/rules/code.md`
