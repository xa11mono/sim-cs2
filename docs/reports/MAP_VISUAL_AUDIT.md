# Аудит 3D-геометрии, HUD и визуального качества карт Mirage и Ancient (Этап D6)

Дата проверки: `2026-12-08`  
Ветка: `v652-x20` (`C:\Projects\sim-cs2-v647a\scratch\v651-perf`)  
Артефакты сборки: `dist/sim-mirage.html`, `dist/sim-ancient.html`

---

## 1. Бинарные 3D-ассеты и отчёты генератора мешей

Данные получены прямым разбором 44-байтовых заголовков `world_visual.bin` / `world_finish.bin` и файлов `data/maps/<map>/{_visual_report.json, _finish_report.json, zones.json, walls.json, navmesh.json, map3d.json}`:

| Карта | Файл | Размер, байт | Magic / Ver | Чанки | Вершины | Треугольники | Примечания генератора (`_visual_report` / `_finish_report`) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Mirage** | `world_visual.bin` | `25 215 930` | `0x31443356` / v1 | `81` | `1 427 844` | `1 344 665` | `lod0Tris=630 616`, `lod1Tris=359 877`, `lod2Tris=178 836`, `shadowTris=175 336`, `grew0..2=0`, `skinny0..2=0`, `clippedOutOfMap=0` |
| **Mirage** | `world_finish.bin` | `952 864` | `0x31463356` / v1 | `22` | `52 238` | `53 842` | `style="urban_flat"`, `trisByLayer: walls=14 178, roofs=9 954, base=2 788`, `drawsMain=63`, `drawsShadow=63`, `playableOverlapCells=0` |
| **Ancient** | `world_visual.bin` | `101 377 398` | `0x31443356` / v2 | `165` | `5 920 060` | `5 051 267` | `lod0Tris=2 376 648`, `lod1Tris=1 159 838`, `lod2Tris=775 054`, `shadowTris=739 727`, `grew0..2=0`, `skinny0..2=0` |
| **Ancient** | `world_finish.bin` | `1 392 796` | `0x31463356` / v1 | `37` | `78 812` | `73 820` | `style="ancient_ruins"`, `trisByLayer: walls=22 598, roofs=9 598, env=4 300, base=2 564`, `skybox_meshes_recovered=35`, `drawsMain=98`, `drawsShadow=65`, `playableOverlapCells=0` |

### Наличие геометрии и зонирования движка

- **Mirage** (`data/maps/mirage/`): `71` именованная зона в `zones.json`, `57` полигонов стен в `walls.json`, `2544` nav-областей в `navmesh.json`, полные 3D-матрицы `map3d.json` (`mats`, `sight`, `nade`, `sky`, `sky_z`, `floors`, `prims`). Подтверждено присутствие всех ключевых позиций плана:
  - A-сайд и подходы: `A Site`, `A Default`, `Firebox`, `Triple Box`, `Ninja`, `Balcony`, `Palace`, `Palace Entry`, `Palace Exit`, `Ticket`, `Jungle`, `Stairs`, `Sandwich`, `Tetris`, `T Ramp`, `Ramp`, `CT`.
  - B-сайд и подходы: `B Site`, `B Default`, `Van`, `B Apartments`, `B Short`, `B Plat`, `B Boost`, `Bench`, `Kitchen`, `Doors`, `B Window`.
  - Центр и спавны: `Mid`, `Top Mid`, `Mid Boxes`, `Window`, `Under Window`, `Connector`, `Short`, `Catwalk`, `Underpath`, `Chair`, `Hole`, `T Spawn`, `CT Spawn`.
- **Ancient** (`data/maps/ancient/`): `58` именованных зон в `zones.json`, `33` полигона стен в `walls.json`, `1970` nav-областей в `navmesh.json`, полные 3D-матрицы `map3d.json`. Подтверждено присутствие ключевых позиций плана:
  - A-сайд: `A Site`, `A Main`, `A Hall`, `A Stairs`, `Main Hall / Candle`, `Triple Box`, `Temple`, `Boost`, `Plat`, `Back Site`, `CT Lane`.
  - B-сайд: `B Site` / `Site B`, `Cave / House`, `Bonger / Wood / Ninja`, `First Lane`, `Second Lane`, `Chamber Lane`, `Dark`, `Dark Box`, `Long`, `Short`, `Water`, `Ruins`, `T Ramp`.
  - Центр и спавны: `Mid`, `Top Mid`, `Lower Mid / Start Mid`, `Donut`, `Connector / Red Room / Red`, `Sniper Nest`, `Jungle / Pit`, `Alley`, `T Spawn`, `CT Spawn`.

---

## 2. Визуальная проверка в реальном Chromium (`playwright-cli.cmd`, 1600×900)

Проверены собранные страницы [dist/sim-mirage.html](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/dist/sim-mirage.html) и [dist/sim-ancient.html](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/dist/sim-ancient.html) с визуальным осмотром всех 7 скриншотов через `read_file`:

| Карта и режим | Файл скриншота | Консольные ошибки / 404 | Состояние 3D и HUD (фактическое) |
| --- | --- | --- | --- |
| **Mirage 2D Standard + меню «Графика» + PiP** | [mirage_2d_std_perf.png](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d6_visual/mirage_2d_std_perf.png) | `0 errors` | `#perfHud` под `#miniMap`, `#pipBox` (`arena_cam`) слева от `#voice`; `overlaps: []` между видимыми панелями HUD |
| **Mirage 2D BLAST + PerfHUD + PiP** | [mirage_2d_blast.png](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d6_visual/mirage_2d_blast.png) | `0 errors` | `html[data-hud="blast"]`: `#perfHud` слева под `#blastAdL`, `#pipBox` справа над `#plCT`; `overlaps: []` (игроки T/CT не перекрыты) |
| **Mirage 3D Overview** | [mirage_3d_overview.png](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d6_visual/mirage_3d_overview.png) | `0 errors` | `D3.visualState="ready"`, `D3.finishState="ready"`, `chunksTotal=81`; здания, проёмы, тени и модели игроков отображаются корректно |
| **Mirage 3D FP (`#v3Fp`)** | [mirage_3d_fp.png](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d6_visual/mirage_3d_fp.png) | `0 errors` | `D3.cam="fp"`, `D3.noTags=true` (надписи не мешают прицеливанию), видна детальная геометрия A Palace/Apartments |
| **Ancient 2D Standard + PiP `tactical`** | [ancient_2d_std.png](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d6_visual/ancient_2d_std.png) | `0 errors` | Мини-радар в `#pipBox` рендерит тактическую карту Ancient; `#perfHud` под `#miniMap` без пересечений |
| **Ancient 3D Overview** | [ancient_3d_overview.png](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d6_visual/ancient_3d_overview.png) | `0 errors` | `D3.visualState="ready"`, `D3.finishState="ready"`, `chunksTotal=165`, `drawCalls=443`, `trisDrawn=766 771` |
| **Ancient 3D FP (`#v3Fp`)** | [ancient_3d_fp.png](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/perf-audit/d6_visual/ancient_3d_fp.png) | `0 errors` | `D3.cam="fp"`, `D3.noTags=true`, `drawCalls=139`; ступени/листва/стены Ancient отрендерены чисто |

Дополнительная проверка доступности и моушна: `page.emulateMedia({ reducedMotion: "reduce" })` подтвердила `matchMedia('(prefers-reduced-motion: reduce)').matches === true` и `transitionDuration === "0.001s"` у `#pipBox`.

---

## 3. Найденные и исправленные в ходе D6 визуальные/инфраструктурные дефекты

1. **Ранний `TypeError` в `perfSyncQual` при инициализации страницы**: при первом открытии `dist/sim-mirage.html` вызов `qSet()` в [view/view3d-frame.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/view3d-frame.js) срабатывал до инициализации `PERF_CFG` в [view/app.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/app.js). Исправлено защитой `if(!PERF_CFG) return;` в `perfSyncQual` и финальной синхронизацией в `perfBindUi()`.
2. **404 при загрузке `world_visual.bin` / `world_finish.bin` из подпапки `/dist/`**: относительный fetch `"data/maps/<map>/world_visual.bin"` давал `404` для страниц внутри `dist/`. Исправлено через `d3AssetUrl(rel)` в [view/view3d.js](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/view3d.js#L996-L999), после чего обе карты стабильно достигают `D3.visualState === "ready"` и `D3.finishState === "ready"`.
3. **Наезд `#perfHud` на `#scoreboard` и `#pipBox` на `#plCT` в BLAST HUD**: обнаружено первым замером `getBoundingClientRect()` и на скриншотах. Исправлено в [view/page/style.html](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/view/page/style.html#L663-L680): в Standard `#perfHud` перенесён под `#miniMap`, а для BLAST (`html[data-hud=blast]`) `#perfHud` размещён под `#blastAdL` слева, `#pipBox` — справа над `#plCT`. Последующий прогон подтвердил `overlaps: []` в обоих режимах.

---

## 4. Ограничения и непокрытые внешние проверки

- **Внешнее сравнение с живым клиентом CS2 (`reference-design` vs Valve CS2 live screenshots)**: **UNKNOWN / не проводилось** — в локальной среде отсутствуют эталонные скриншоты живого клиента CS2 для Mirage и Ancient. Все геометрические проверки выполнены внутри движка симулятора (`world_visual.bin` + `world_finish.bin` + `map3d` + `navmesh` + `zones`) и по реальным скриншотам Chromium.
- Автоматическая проверка в `tools/tests/v652_d6_visual_hud_perf.test.js` дополнительно валидирует `freshMatch`, `resize` (`1280×720` и `1600×900`) и повторный переход `2D ↔ 3D` на обеих картах.
