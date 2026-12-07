# G — Данные карты, про-статистика, их потребители (map/*, data/**, tools-пайплайны)

## Подтверждённые дефекты (сверка данных с кодом — скрипт `_data_check.js` в этой директории)

1. **D/P1 — расхождение покрытия данных Mirage vs Ancient (одинаковый код, разные права):**
   | Что | Mirage | Ancient | Последствие на Ancient |
   |---|---|---|---|
   | `tactics.ctSetups[].roles` (5 ролей) | 8/8 | 0/25 | `ctSeatRoles` не работает вовсе (D/4) |
   | `tactics.tTactics[].weight` (про-частоты) | есть (4.07…) | нет | `tactics.js:245` про-частота тактик мертва (равные априоры) |
   | `tactics.playerRoles`, `geoMid` | есть | нет | закрепление ролик за ником и geo-мид — не применяются |
   | `tactics.plays.stageSplit/midTake/awpSite/midHold/rotatorHot` | только ctFlank | есть | (обратно: на Mirage bStageFix — no-op; это перенос ancient-фичи) |
   | `pro.awpBy / jumps / boosts` | есть | нет | доля AWP по амплуа и прыжки/подсадки молчат (В142 «почему подсадки нет» — на Ancient жив) |
   | `zones.centers` (внутризонная середина, v319) | есть | нет | `zone-danger.js:16` → среднее углов: у изогнутых зон центр вне зоны (Ladder Room→Underpass) — таблица опасности roam на Ancient искажена |
   | `zones.sites` (граница сайта по плантам про, v321) | есть | нет | `sites-spots.js:63` — откат к «зоне с ролью сайта» |
   | `zones.navZone` (этажность зон A5) | есть | нет | `knowledge.js:149` — NAV_ZONE пуст, «зона каждого участка по этажам» не работает |
   | `map.sightSolid` | есть | нет | and other geometry differences |
   | `demorounds.json` | есть | нет | режим DEMOV/warm различается |
   | `pro.prior` | 85 демок | **12 матчей** | heatmap-приор CT/T-стожек Ancient построен на 7× меньшем корпусе, чем остальной Ancient-набор (92 демки) — устаревший bake |
2. **D/P2 — `MAP.pro.look` мёртв**: таблица про-углов (cell 48, n 42, слои) пека в обе карты, потребителей в engine/view/src/tools нет (grep пусто) — остаток исправленной proLook; ~40 КБ на карту в каждой сборке.
3. **D/P2 — `doubleMid`**: в `ancient/ctSetups` есть, в `ctshare.by` нет → `ctShareW` = CT_SHARE_MIN 0.01 — сетап теоретически выбираем, практически никогда (устаревшая запись без предупреждения).
4. **B/P2 — про-числа живут в трёх местах одновременно**: baked MAP-данные (правильно), хардкод в движке (`TAC_TEMPO`, `PLANT_MED`, `FORCE_SHARE`, `PRO_PISTOL`, `LURK_ROUND_P`, `STACK_K`) и tools-скрипты. Числа в движке — с пометками источников, но не пересобираются пайплайном и не различаются по картам (D-риск дрейфа; «пока не посчитаны на ПК» с v444).
5. **B/P3 — доли как прямой выбор**: `proPick` (имя позиции ∝ время про в зоне, детерминированный seed) — вариативность допустима, но контекст (закуп/фаза/численность) не входит; `posTable/pro.spots` слои "CT|pre" и т.п. — ок.
6. **Подтверждено положительное**: `zonesByName` резолвит callout-имена через `zones.names/synonyms` (претензия агента о нерезолвимых zoneprops/self-check — ложная); `zoneprops.tShare/occ` гейтятся (CT_PRO_ZONE 0.3%); `postplant.json` — про-зоны с фильтрацией пустых; nadeguess `v` совпадает с текущим кодом (данные актуальны по подбору, `vp` — сломан, см. INFRA ниже).
7. **INFRA/P1 — bake-цепочка nadeguess в главном дереве разорвана** (проверено экспериментом сборки): `src/mapset.py nade_cache_current` (mapset.py:105) требует полей `v, vp, pre`; `tools/nades/guess_bake.py` (главное дерево) пишет только `{v, g}` — и сам файл baker входит в `nade_pre_hash` (:50-57). Итог: в этом дереве nadeguess никогда не пройдёт проверку → `core_build/build --map` падают (или играют без предрасчёта при NADEGUESS_BAKING=1). Актуальный baker с `pre/vp` — только в `scratch/v649-worktree/tools/nades/guess_bake.py`; интеграция 21:28 не донесла его в main. Обход для аудита: сборка с `NADEGUESS_BAKING=1` (значения подбора считаются в процессе, «те же, что игра посчитала бы сама» — src/mapset.py комментарий). Риск: страница 8080 собрана на машине с новым baker — проверить, каким nadeguess.json она пользуется (vp=6bd1cc23eac15bc5 mirage не совпадает с local-вычислением d036…/86fd… — см. AUDIT_PROGRESS).

## Что читает что (масштаб)
`MAP.pro.positions` → knowledge/look (кандидаты угляд), `pro.plants` → ctBombPos/sites-spots, `pro.prior` → pro-positions/position (PP слои), `tactics.*` → team/*, `ctshare` → chooseCtSetup+эко-цели, `zoneprops` → ctProZones, `postplant` → ppProGroup, `lineups/luaim/nadelanes/nadeplan` → nades, `spawnearly` → ранние выходы, `turnmodel` → turn.ts, `demorounds` → DEMOV.
