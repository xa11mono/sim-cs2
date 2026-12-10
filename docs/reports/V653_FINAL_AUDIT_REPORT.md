# Итоговый пострелизный аудит и исправление системных механик (`v653`)

**Статус:** Все 4 волны (Wave 0–4) реализованы, проверены и закоммичены в изолированной ветке `v653-intelligence-audit`.
**Рабочая копия:** `C:\Projects\sim-cs2-v647a\scratch\v653-intelligence-audit`
**Тестовый сервер:** `http://127.0.0.1:8081` (`/mirage-radar.html`, `/ancient-radar.html`, `/dist/sim-mirage.html`, `/dist/sim-ancient.html`)
**Изоляция:** Стабильная ветка `v652-x20` (сервер `8080`) и ветка `main` **не затронуты**; слияние отложено до ручной приёмки пользователя.

---

## 1. История коммитов аудита `v653`

| Коммит | Волна | Основные изменения |
| --- | --- | --- |
| `1295dd3` | Wave 0–1 | Бейзлайн `v652`, физика crouch-jump CS2 (`DUCK_LIFT`), навигация `Hole`/`Vent`/`ROUTE_ETA`/`evalTravel`/`knowEnemySpots`, удаление синтетики звука (только реальный CS2-банк, `108` звуков), многоэтажный слух и LOS |
| `b10b7b3` | Wave 2 | VPK 3D-прострелы (`m3TraceSolids`, `wbWeaponData`, `wbVpkMat`, 3D `wbTraceRay`) и 2-точечная проба в UI, 3D-дымы по Z, флешки (3D-угол, уворот `lookFace`, частичный блайнд), 3D-слух (`GUN_HEAR_OPEN`, `GUN_HEAR_WALL`, `zoom`/`bounce`/`drop`/`he`/`hurt`, C4-писк), полные CS2-флаги киллфида |
| `a013505` | Wave 3A | Аудит приоритетов взгляда (`setupLook`, 3D `bzPortals`/`portalWatched`, белые vs жёлтые линии в `lookDbgDraw`, снятие ложного игнора при `hit`, `SL_MORE`, `throwUntil` при `slUrg >= 2`), самоуязвимость `hurtReactTick` + голосовой обстрел `hit`, единый `dlogOf` |
| `9148cba` | Wave 3B | Закупка при тире `>= 5` и на пистолетке, `buyNades` и `execStart` при раше, `naiTacticalTickT`/`naiTacticalTickCT`, `luPathUnsafe`, чистый переколл `tSetSite`, `siteAssess` (`empty+allyTook`), анти-соло C4, подтверждённый `bombConf` CT, защита единственного анкора (`<= 340 px`, `CPk.i = -1`), пост-плант память `RMEM` и 5-аргументный 3D `hasLOS` |

---

## 2. Покрытие всех 14 пользовательских отметок и 4 блоков ТЗ

| Отметка / Блок ТЗ | Первопричина в `v652` | Системное исправление | Проверка на Mirage & Ancient |
| --- | --- | --- | --- |
| Отметки 1–2 (маршрут `CT0`, `Hole`/`Vent`, `ROUTE_ETA`) | Ложные стены `holeWall`/`ventWall`, устаревшие штрафы и грубый ETA без учёта прыжков/лестниц | Исправлены переходы и nav-узлы в данных карт и `engine/map/nav.js`, унифицированы оценки через `evalTravel` | `ct0PathLen`: `2401 -> 952 px`, путь `CT Spawn → Hole → Window → Mid → Underpath` за `7.83s` |
| Отметки 3–4 (прыжки, разбег, лестницы, `nade` vs шаг) | Отсутствие корректной механики crouch-jump (`DUCK_LIFT`) и блокировка step-jump задачей гранаты | Физика приседа в прыжке, корректировка лестниц, снята блокировка step-jump во время задачи гранаты | Лестницы Mirage `18/57 -> 49/57`, Ancient `1/4 -> 4/4`; разбег `0/16 -> 16/16`, шаг `0/16 -> 16/16` |
| Отметка 5 (закупка, `tLeftoverMoney`) | Слишком ранняя остановка `buyFullKit` и `buyNades`, отсутствие трат остатков на пистолетке | Исправлены `engine/team/economy.js`, `engine/nades/smoke.js`, сброс `_tnp` в `engine/match/round.js` | Остатки T на `t=1416`: `["T0:$500","T1:$600",...]` → `["T0:$0","T1:$100",...]`; гранат до `t=1672`: `3 -> 19` |
| Отметка 6 (синтетика звука, ранние шаги при спавне) | Процедурные звуки и спам событий приземления при спавне на первых тиках раунда | Удалена звуковая синтетика, оставлен чистый банк CS2 (`108` звуков), исправлен спавн по Z и задержка приземлений | `earlyLandSounds`: `19 -> 0`, `totalLandSounds`: `130 -> 54` |
| Отметки 7–9 (3D-дымы, флешки, 3D-слух, VPK-прострелы, киллфид) | Плоская 2D-проверка дыма, завышенная слепота без 3D pitch/уворота, игнор Z в слухе, 2D-прострелы | VPK 3D `wbTraceRay` (`engine/combat/wallbang.js`), 3D z-срез дымов, 3D-углы флешек, 3D-слух, полные флаги `feedKill` | `tools/tests/v653_wave2_combat_physics.test.js` PASS на обеих картах; Пара 6 `tools/tests/v653_wave4_causal_chain.test.js` PASS |
| Отметки 10–11 (взгляд, белые vs жёлтые линии, игнор обстрела, DLOG) | Клемп на старый взгляд, `ignoredShooter` блокировал `hit`, `throwUntil` не перебивался угрозой `slUrg >= 2` | Переработаны `setupLook`, 3D `portalWatched`, `lookDbgDraw`, снятие игнора при `hit`, `hurtReactTick` + голос `hit`, `dlogOf` | `tools/tests/v653_wave3a_gaze_self_dlog.test.js` и Пары 1–2 `tools/tests/v653_wave4_causal_chain.test.js` PASS |
| Отметки 12–14 (`nades.ai`, координация, переколл, CT-оборона, C4) | Нулевая интеграция `nades.ai` в живом раунде, устаревшие таймеры, потеря анкоров CT и старых задач при `tSetSite` | `naiTacticalTickT`/`naiTacticalTickCT`, `luPathUnsafe`, `tSetSite` с полным сбросом и переназначением `lurkerBrain`, `siteAssess` (`empty+allyTook`), анти-соло C4, `bombConf` CT, якорение анкоров `<= 340 px`, пост-плант `RMEM` | `tools/tests/v653_wave3b_eco_nades_coord.test.js` и Пары 3–5 `tools/tests/v653_wave4_causal_chain.test.js` PASS; `naiUsed`: Mirage `0 -> 67`, Ancient `0 -> 59` |

---

## 3. Количественные метрики: `v652 baseline` → `Wave 3B/4`

Данные из `rebuild/perf-audit/v653_baseline/v652_baseline_metrics.json` и `rebuild/perf-audit/v653_baseline/v653_wave3b_metrics.json`:

| Метрика | `v652 baseline` | `Wave 3B/4` | Изменение |
| --- | --- | --- | --- |
| Mirage: лестницы (`laddersOk / total`) | `18 / 57` | `49 / 57` | `+31` успешный проход |
| Mirage: прыжки с разбега (`gapRunOk`) | `0 / 16` | `16 / 16` | `100%` |
| Mirage: прыжки с шага (`gapWalkOk`) | `0 / 16` | `16 / 16` | `100%` |
| Mirage: `holeWall` / `ventWall` | `true / true` | `false / false` | Проходы открыты |
| Блокировка step-jump гранатой (`Mirage` & `Ancient`) | `true` | `false` | Исправлено |
| Ancient: лестницы (`laddersOk / total`) | `1 / 4` | `4 / 4` | `100%` |
| Mirage Match 1: ранние звуки приземления (`earlyLandSounds`) | `19` | `0` | Устранено |
| Mirage Match 1: всего звуков приземления (`totalLandSounds`) | `130` | `54` | `-58.5%` |
| Mirage Match 1: длина стартового пути `CT0` | `2401 px` (`14` зон) | `952 px` (`5` зон) | Короткий маршрут через `Hole → Window` (`7.83s`) |
| Mirage Match 1: `tLeftoverMoney` на `t=1416` | `T0:$500, T1:$600, T2:$600` | `T0:$0, T1:$100, T2:$100` | Деньги тратятся на гранаты |
| Mirage Match 1: гранат брошено T до `t=1672` | `3` | `19` | `×6.3` |
| Mirage (3 раунда): гранаты `nades.ai` (`naiUsed / total`) | `0 / 41` | `67 / 256` | `0% -> 26.2%` |
| Ancient (3 раунда): гранаты `nades.ai` (`naiUsed / total`) | `0 / 31` | `59 / 109` | `0% -> 54.1%` |

---

## 4. Эталонный сценарий `Mirage A Split` (`seed=19`, раунд 4, `splitA_tetris`)

Файлы сравнения: `rebuild/perf-audit/v653_baseline/mirage_a_split_BEFORE.mp4` (`1 638 877` байт) + `rebuild/perf-audit/v653_baseline/mirage_a_split_before.json` против `rebuild/perf-audit/v653_baseline/mirage_a_split_AFTER.mp4` (`1 691 394` байт, `650` кадров) + `rebuild/perf-audit/v653_baseline/mirage_a_split_after.json`.

| Показатель | `BEFORE` (`v652`) | `AFTER` (`Wave 3B/4`) |
| --- | --- | --- |
| Финальная фаза тактики T (`lastPhT`) | `setup` (не вышли в атаку) | `execute` |
| Тик начала выхода (`execTickActual`) | `null` | `18398` (`18.48s` от старта `17215`) |
| Закупка дымов T (`tLoadout`) | `4` дыма (`T0` без дыма) | `5 / 5` дымов у всей пятёрки T |
| Закупка `CT0` с `FAMAS` | `M4S` (`$100`), неполная экономика тира 5 | `FAMAS` (`$300`) + `1 smoke + 2 flash + 1 he` |
| Гранаты `nades.ai` у T (`uniqNaiT`) | `0` | `1` (`4.03s` инста-смок `T Spawn 7 → Top Mid`) |
| Гранаты `nades.ai` у CT (`uniqNaiCT`) | `0` | `4` (`Ticket Booth → Catwalk`, `CT Spawn → Palace`) |
| Уникальные броски CT | `4` | `11` (добавлены инфо-флешки и задержка входа A молотовым) |
| Поведение T при огне под выходом | Статический докид | Реактивное тушение молотова дымом (`19.59s T0 smoke`) |
| Финальный колл CT (`lastCtCall`) | `logged: 1, site: "A", count: 1` (без `bombSeen`) | `logged: 2, site: "A", count: 2, bombSeen: true` |

---

## 5. Парные причинные тесты 8 звеньев цепи (ТЗ 4)

Файл: `tools/tests/v653_wave4_causal_chain.test.js` — проверяет контрфактические пары (условие А vs условие Б) на обеих картах Mirage & Ancient:

1. **Пара 1 (Восприятие → Исполнение взгляда):** `hit` сбрасывает `ignoredShooter`, поднимает `urgent = 2` в `SL_MORE` и вызывает реальный разворот `b.facing` к стрелку даже при активном `throwUntil`, фиксируясь в `dlog`.
2. **Пара 2 (Повреждение → Укрытие + Голосовой колл):** без ранения `repos:hurt` не вызывается; при `applyDamage` + слухе `hit` ставится пост `repos:hurt` с маршрутом `evalTravel <= 3.5s` (`DETOUR_MAX.hurt`) и отправляется `voice.pending` со звуком `hit`.
3. **Пара 3 (Память и оценка угроз → Решение по гранатам):** на чистом пути `luPathUnsafe` разрешает лайнап; наличие угрозы в `kvLast` или вражеского дыма блокирует опасный маршрут.
4. **Пара 4 (Знание союзников → Переколл и сброс задач):** без союзника сайт оценивается `held`; при присутствии союзника без врагов `siteAssess` возвращает `empty` с `allyTook: true`, а `tSetSite` сбрасывает устаревшие задачи и фазовые посты.
5. **Пара 5 (Подтверждение C4 у CT):** вероятностный трек `carrierTo` не выставляет `bombSeen`, тогда как слышимый плант/видимая бомба выставляют `bombSeen: true`.
6. **Пара 6 (3D-физика дымов, флешек и прострелов):** `smokeBlocks` изолирован по Z; разворот спиной к флешке снижает `flashDirK` более чем в 2.5 раза; VPK 3D-прострел `wbTraceRay` в `vpk3d` для `AK` пробивает сильнее `GLOCK` по `mult` и `penDmg`.

---

## 6. Финальная приёмочная батарея

| Проверка | Область | Результат |
| --- | --- | --- |
| `node --test` на 4 наборах `v653_wave*` | `tools/tests/v653_wave2_combat_physics.test.js`, `tools/tests/v653_wave3a_gaze_self_dlog.test.js`, `tools/tests/v653_wave3b_eco_nades_coord.test.js`, `tools/tests/v653_wave4_causal_chain.test.js` | **4 / 4 PASS** (`fail 0`) |
| `node tools/measure/inv_run.js dist/sim-mirage.html --ticks=15000 --strict` | Инварианты симуляции Mirage (15000 тиков) | **EXIT 0** (`I-01/04/06/09/11/12/14/16/17/18/19/20/21/28 = 0`) |
| `node tools/measure/inv_run.js dist/sim-ancient.html --ticks=15000 --strict` | Инварианты симуляции Ancient (15000 тиков) | **EXIT 0** (`I-01/04/06/09/11/12/14/16/17/18/19/20/21/28 = 0`) |
| `node tools/rebuild/meta_know.js` (`dist/core-mirage.js` & `dist/core-ancient.js`, `--match=3 --ticks=640`) | Метаморфный FoW-аудит (`c4move`, `c4show`, `hp`, `blind`, `slot`, плюс `--at=plant`) | **EXIT 0**, `0` утечек тумана войны (`hp`/`blind`/`slot` — чистые различия только после законного входа) |
| `python tools/dev/verify_fast.py --no-cache` | `check` (`6.95s`), `l0` (`15.47s`), `diag_tests` (`0.14s`), `v650_unit_tests` (`91.55s`, `33/33 PASS`), `build_dist` (`11.89s`), `aim_tests` (`52.88s`) | **6 / 6 PASS** (`verify_fast OK`) |
| Live Playwright (`http://127.0.0.1:8081/mirage-radar.html` и `/ancient-radar.html`) | Живой браузерный рендер на порту `8081` | **HTTP 200**, `canvasN: 6`, `btnPause: true`, `0` ошибок консоли и `pageerror` |

---

## 7. Честные остаточные замечания

- В `tools/rebuild/meta_know.js` на сиде `--match=3` семейства `c4move` и `c4show` (как при `--at=3000`, так и при `--at=plant`) вернули статус `пара не годится: изменение невозможно в этой точке` (при активной установленной/задействованной бомбе перестановка не применима); при этом остальные три семейства (`hp`, `blind`, `slot`) прошли активную инъекционную проверку на обеих картах без утечек FoW.
- В 3-раундовой выборке `v653_wave3b_metrics.json` счётчик случайных прострелов в живых раундах `wbShots` равен `0`; корректность 3D VPK-пробития подтверждена детерминированными тестами (`v653_wave2_combat_physics.test.js` и `v653_wave4_causal_chain.test.js`).
- В `v653_wave3b_metrics.json` метрика `r2BEmptyTicks` (`687`) в конкретном сиде суммирует стартовый подход `CT3` к B и период после его ротации на плант C4 на точке A (по трассе Wave 3B `CT3` непрерывно удерживал точку B `5477` тиков от прихода до момента планта на A).
- Поле `gitHead` внутри `v653_wave3b_metrics.json` содержит `a013505`, поскольку замер выполнялся на финальном коде Wave 3B непосредственно перед фиксацией коммита `9148cba`.

---

## 8. Финальная приёмка Фазы 7 и повторный аудит (2026-12-10)

После рефакторинга Варианта B (Фазы 0–6B) и устранения замечаний повторного визуального аудита (синхронный `exuScan`, `activeOnly` в `smokeCovered`, защита `nadeQueue`, фикс 3D-слоёв `[35, 38]` в `navPlayerWall`, тыловое позиционирование носителя C4 в `setup` и fallback `nType = n.type || it.type` в `exuLanded`) выполнены финальные проверки на финальной пересборке:

- `python -u tools/dev/verify_fast.py --no-cache`: **8 / 8 PASS** (`check`, `l0`, `diag_tests`, `v650_unit_tests`, `build_dist`, `build_pub`, `aim_tests`, `v653_tests` 16/16 файлов);
- `tools/tests/v653_phase5_utility_economy.test.js`: **6 / 6 PASS**;
- `tools/tests/v653_phase7_e2e_acceptance.test.js`: **4 / 4 PASS** (`rebuild/perf-audit/v653_phase7/e2e_match_metrics.json`);
- `tools/tests/v653_tactical_execution_lifecycle.test.js`: **5 / 5 PASS**;
- `tools/tests/v653_phase6b_arch_coverage.test.js`: **7 / 7 PASS** (вкл. `12/12` `meta_know --strict-applicable`);
- `node tools/measure/inv_run.js --strict --ticks=6000` (Mirage & Ancient): **EXIT 0**;
- `node tools/rebuild/doc_links.js`: `документов 140, битых ссылок / путей 0`;
- `L2 preserve`: **29 / 29 PASS** (`rebuild/perf-audit/v653_phase7/l2_summary.txt`);
- Живая проверка `8081` (`mirage-radar.html`, `ancient-radar.html`): **PASS** (`rebuild/perf-audit/v653_phase7/live_8081_verify.json`);
- Полный визуальный отчёт и 11-пунктные хронологии (`AFTER_mirage_seed19_r4`, `NATURAL_mirage`, `NATURAL_ancient`): `docs/reports/V653_VISUAL_REACCEPTANCE_REPORT.md` (вердикт повторного аудита: **CLEAN**).
