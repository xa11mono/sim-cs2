# Отчёт по этапу D5 — Тайминги маршрутов, прострелы wallbang, аудит звука и совместная приёмка D4/D5

- **Дата:** 08.12.2026
- **Ветка и worktree:** `v652-x20` (`C:\Projects\sim-cs2-v647a\scratch\v651-perf`)
- **Основание:** `docs/plans/SIM-CS2_ULTRA_X20_MASTER_PLAN.md` § 7 (D5)
- **Связанный аудит звука:** [SOUND_AUDIT.md](SOUND_AUDIT.md)

---

## 1. Калибровка маршрутов ETA и окна контакта (§7.1, §7.4)

- **`engine/know/reach.js`:**
  - Добавлен кэш высот зон `ZONE_Z` (из `ZONEMAP.zones[].z`) и таблица калиброванных диапазонов достижения `ROUTE_ETA` (`routeEtaTable()`, `routeEtaBand(team, zoneId)`).
  - Учёт перепадов высоты между смежными зонами (`|dz| > 40` увеличивает вес ребра на `0.5 * dz`) внедрён в `bzDist()` и `reachStepOne()`, исключая ложное «просачивание» фронта достижимости сквозь этажи.
  - Диапазоны `[p10, p50, p90]` привязаны к калиброванным замерам `MAP.spawnearly[team]` (`source: "calibrated_spawnearly"`) при сопоставлении через `zonePoint`/`calloutName`, либо рассчитаны по графу геометрии (`source: "nav_geom"`).
  - Добавлена функция `routeContactWindow(bot, pt, foeTeam)`, оценивающая `ownSec` (`evalTravel`), `arriveAt = elapsed + ownSec`, `firstContactRisk` и `windowClosed` **без чтения скрытых позиций и спавнов соперника** (`cwSame === true` в контрфактическом тесте).
- **Интеграция в решения ботов:**
  - `engine/team/ct-early.js` (`ctEarlyPeek`): ранний агрессивный пик отменяется с записью причины в лог, если `windowClosed === true` или `arriveAt > foeP50 + 2.5`.
  - `engine/bot/brain-t.js`: при расстановке контроля мида `K.midOpt` учитывается `routeContactWindow` для выбора укрытия (`hideFrom: [GEO.ctMid]`) при закрытом/позднем окне контакта.

---

## 2. Внутриигровые прострелы (`wallbangs`, §7.2)

- **`engine/map/walls-heights-cover.js`:**
  - Реализована геометрическая трассировка `wbTraceRay(x1, y1, z1, x2, y2, z2, wkey)` поверх активных полигонов `wbList()` (`data/maps/{mirage,ancient}/wallbang.json`): проверка этажа (`|z1 - z2| <= 90`, иначе `"diff_floor"`), пересечения `wbSegHitsPoly()`, проверка отсутствия сплошной непробиваемой стены до/после прострела (`"solid_behind"`), расчёт остаточного урона через `wbAfter(wb.pen, w.dmg, mat, t)` (`penDmg >= 8`, иначе `"no_penetration"`), вычисление точки выхода `exit` за пределом полигона.
  - Добавлен тактический фильтр `wbCanShoot(b, targetPt)`: запрет при `hasLOS === true` (отделение wallbang от prefire: `"direct_los_prefire"`), проверка союзника на линии огня (`< 28 px`: `"ally_in_line"`), проверка магазина, дистанции и состояния бота.
- **`engine/match/items.js` & `engine/nades/smoke-react.js` & `engine/core/tick-step.js`:**
  - `bulletVictim()` и `bulletLineHit()` расширены поддержкой `{wallbang: true, dmgMul, wbExit}`: пуля после прохода простреливаемой поверхности поражает первого игрока по честному `hasLOS` от `wbExit` с физически уменьшенным уроном `wbAfter`.
  - `wallbangBullet()` и `wallbangTick()` (вызывается в `stepTick()`) стреляют короткими очередями **исключительно по свежему легальному знанию** (`b.heardSound`, `b.lastIntel`, `teamIntel[b.team].sig`) с cooldown `4*TICK_HZ` (`WB_CD`).

---

## 3. Независимый аудит звука (§7.5) и подключение §6.7

- Полная инвентаризация, сверка с CS2 и матрица проверок вынесены в [SOUND_AUDIT.md](SOUND_AUDIT.md).
- Ключевые исправления: 3D-учёт высоты `dz` в `emitSound` (`sound.js`) и `moveSoundEmit` (`tick.js`); устранение утечек точных координат в `knowHear` (`shoot.js:404`, `throw.js:378`, `bomb.js:148,158,295`) переводом на `hearPos` + учёт перекрытий; пауза и дедупликатор `sndDedup(E)` в `view/app.js`.
- В `engine/nades/throw-checks.js` (`assignNadeDo`) дополнительно подключены оценки §6.7 `mollyAreaEval().smokedOut` (запрет броска огня в активный смок) и `heAreaEval().allyRisk` (запрет HE при прямом риске для союзника).

---

## 4. Совместная матрица приёмки D4/D5 (§7.6)

Все 10 обязательных сценариев проверены на Mirage и Ancient (в `tools/tests/v652_d4_nades_tactics.test.js` и `tools/tests/v652_d5_timings_wb_sound.test.js`):

| # | Требование матрицы §7.6 | Проверка / Модуль | Статус |
|---|---|---|---|
| 1 | Два разных семейства защиты сайта без подглядывания | `DEF_POS_CATALOG`, `siteDefPositions` (`>=3` на сайт), `chooseCtSetup` + `OPP_MEM` | **PASS** |
| 2 | 30 наблюдений в `OPP_MEM` + смена привычки | Затухание `0.82`, дедупликация в раунде, без фейк-%, сброс при смене сторон | **PASS** |
| 3 | План атаки при разных инвентарях и спавнах | `execPlanBuild`: `full` vs `partial_*`, недостижимые отфильтрованы | **PASS** |
| 4 | Smoke с gap / истечением эффекта | `sectorCoverageEval`: уменьшение `residualRisk` под дымом, фиксация `expiring` | **PASS** |
| 5 | Flash yaw / укрытия / этажи без утечки ослепления к T | `flashTeammateRisk` + `assignNade` блок в бою; `meta_know.js blind` — 0 утечек | **PASS** |
| 6 | Molly: вышел / не вышел / не наблюдался | `mollyAreaEval` (`smokedOut`, `escapeRoutes`), `assignNadeDo` фильтр огня в дым | **PASS** |
| 7 | HE: разный скрытый HP после урона при одинаковых входах | `ctUpdateHypotheses` идентичен при `hp=95` и `hp=12` + `heAreaEval` | **PASS** |
| 8 | Первая/вторая волна, fake, split без чтения плана T | `cfEqual12=true`, `cfEqual13=true` (exec vs fake vs rush) + гистерезис `2s` | **PASS** |
| 9 | Убитый entry, отставшая бомба, отмена броска, переколл | `exuTick` очистка `comboId` (`leftoverA=0`), `execRoleReady` без вечного ожидания | **PASS** |
| 10 | Тайминг ETA и внутриигровой wallbang без истины мира | `routeContactWindow` (`cwSame=true`), `wbTraceRay` / `wbCanShoot` / `wallbangTick` | **PASS** |

---

## 5. Результаты приёмочных ворот и сравнение 12 000 тиков (D4 → D5)

| Проверка | Команда | Результат |
|---|---|---|
| Быстрый конвейер (`--no-cache`) | `python tools/dev/verify_fast.py --no-cache` | **PASS 6/6** (`check` 6.78s, `l0` 16.42s, `diag_tests` 0.15s, `v650_unit_tests` вкл. D4+D5 70.0s, `build_dist` 12.78s, `aim_tests` 53.02s **10/10**) |
| Физика гранат | `node tools/tests/nade_physics_test.js` | **PASS 58/58** (`Mirage 92.3% <=32u`, `Ancient 94.5% <=32u`) |
| Инварианты 15k (`--strict`) | `node tools/measure/inv_run.js dist/sim-{mirage,ancient}.html --match=3 --ticks=15000 --strict` | **EXIT 0** (`I-01 = I-04 = I-14 = I-21 = 0`) |
| Метаморфная изоляция знаний | `node tools/rebuild/meta_know.js dist/core-{mirage,ancient}.js` | **6/6 чисто** (`mirage hp/blind/slot/c4move-probe`, `ancient hp/blind`, `aa: A=A`, 0 утечек) |

### Контрольный прогон 12 000 тиков (`match=3`, `scratch/d5_work/after_d5.json` vs `scratch/d4_work/after_d4.json`)

| Карта | Время 12k (D4 → D5) | Раунды / Пленты | Kills / Shots / Hits / HS | `wbShots` / `wbHits` | `avgTtdTicks` | Гранаты T (`sm/fl/he/ml/inc`) | Гранаты CT (`sm/fl/he/inc`) | `nadeSolve` (`n`, p50 / p95 мс) | `prob.stall` / `stuckBotTicks` |
|---|---:|---:|---:|---:|---:|---|---|---|---:|
| **Mirage** | `32 023 → 33 692` мс | `2` / `2` (`T 2:0`) | `13` / `120` / `24` / `4` (`16.7%`) | `9` / `0` | `76.36` | `2 / 3 / 0 / 0 / 1` | `2 / 1 / 0 / 0` | `38` (`14.98 / 98.59`) | `3` / `0` |
| **Ancient** | `28 586 → 38 964` мс | `1` / `2` (`CT 1:0`) | `14` / `118` / `30` / `5` (`16.7%`) | `20` / `3` | `137.17` | `4 / 2 / 0 / 3 / 0` | `3 / 3 / 2 / 1` | `28` (`22.62 / 106.35`) | `0` / `0` |

- Боты на обеих картах применяют прострелы в реальном бою (`Mirage: 9`, `Ancient: 20`, `3` попадания сквозь фанеру/укрытия) без спама патронов и без единого застревания геометрии (`stuckBotTicks = 0`, `prob.nav = 0`).
