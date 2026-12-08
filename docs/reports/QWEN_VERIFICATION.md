# QWEN_VERIFICATION — независимая проверка работы Qwen и baseline D1

**Дата:** 08.12.2026  
**База сравнения:** `v650` (`5ba8d85`, worktree `scratch/v649-unified`), `v651` Qwen (`5853796`), наш кандидат `v652-x20` (`scratch/v651-perf`).  
**Окружение:** Windows 10, AMD Ryzen 7 7800X3D, 15.6 ГБ RAM, NVIDIA GeForce RTX 3070 (`ANGLE D3D11`), Node.js v24.21.0, Python 3.10.6, Microsoft Edge (WebGL2).  
**Сырые артефакты замеров:** `rebuild/perf-audit/d1_baseline/`.

---

## 1. Инвентаризация веток, грязных файлов и хэшей (Q-01)

| Расположение | Ветка / SHA | Состояние | Примечание |
|---|---|---|---|
| `C:\Projects\sim-cs2-v647a` (корень) | `v649` / `c102a20` (сборка `613761d`) | Dirty (4 файла + `%W%/`) | Порт `8080` остановлен; нетронутые правки: `DESIGN.md` (BLAST HUD), черновой дубль `planWarmTick` в `tick-step.js`/`sites-spots.js`, машиноспецифичный `MESHOPT_PATH` в `tools/map3d/vpk_visual_worker.js`, пустой каталог `%W%/`. |
| `scratch/v649-unified` | `v650` / `5ba8d85` | Clean | Полный кандидат T0–T6; `dist/sim-{mirage,ancient}.html` устарели относительно финальных коммитов (`07.12 01:51`). |
| `scratch/v650a-diagnostics` | `v650a` / `cdc4108` | Clean | Уже интегрирован в `v650` (`8c63d71`); отличие только `HANDOFF.md`. |
| `scratch/v651-perf` | `v651` / `5853796` → `v652-x20` | Рабочий worktree | 3 коммита Qwen поверх `v650`: `0f8fc88` (реорганизация), `c2953a3` (`H-1`), `5853796` (`C-5` + `У-18`). |

Контрольные SHA-256 ресурсов 3D в `v652-x20`:
- `data/maps/mirage/world_visual.bin`: `3CBD4A64B132C2D590B8D05F47BCE3F7DA16D123EDD5EF051EA72AE6C6D1FAD3` (25.2 МБ)
- `data/maps/mirage/world_finish.bin`: `F2F5CF6E5E5BEBB4513351265D62624D382EC3CEEF3F88A1FE4F4D975C9FD244` (0.95 МБ)
- `data/maps/ancient/world_visual.bin`: `498518410784F9113637103ED00D77C8455C44DC5EBF2A377289BCC62B8A575E` (101.4 МБ)
- `data/maps/ancient/world_finish.bin`: `F7E6AE5249066B4FFE1BA736C8B70D10725568939290CE0083BD5C19573EAD52` (1.39 МБ)

---

## 2. Сводная матрица независимой проверки Qwen (Q-02, Q-06, Q-07, Q-08)

| Заявлено Qwen | Коммит | Независимый тест | Измерено (`v650` → `v651` → `v652-x20`) | Статус | Дальнейшее действие |
|---|---|---|---|---|---|
| Реорганизация репозитория, перенос отчётов/шрифтов/`tools/nades_ai`/`ancient world_finish.bin`, исправный `guess_bake.py` | `0f8fc88` | `sim.js check`, `gen_maps --check`, `frame_contract --check`, `map_contract.py`, `doc_links.js` | `0` ошибок границ/ссылок/контрактов; `tools/nades/guess_bake.py` целый; `ancient/world_finish.bin` отдаётся по HTTP 200 | **PASS** | Принято; не дублировать старые отчёты. |
| `H-1` `planWarmTick` в `tactics.js`: прогрев кэшей перед 1-м live-тиком (`127 → 94 мс`, бит-в-бит паритет) | `c2953a3` | Node-бенчмарк `probe_qwen.js` (Mirage & Ancient, match 3, r1..r5) | **Баг в `v651`:** `if(!W.t0) W.t0=performance.now()` не сбрасывался: `warmBefore={ct:34..50, t:23..25}`, Mirage r1 `65.0 → 68.2 мс`, Ancient r1 `77.9 → 72.8 мс`. **После фикса `v652-x20`:** `warmBefore={ct:0, t:0, spots:2}` во всех раундах 1..5; Mirage r1 `56.03 мс`, Ancient r1 `56.45 мс`, `max` Ancient `296 → 197 мс`, паритет `hash9000` `3044987035`/`1798967314` сохранён | **FIXED** (был **FAIL** в `v651`) | Добить остаток 1-го live-тика (`38–56 мс`, `pickSpots` / `ct-early`) в D2. |
| `У-18` сохранение магазина дропнутого/поднятого оружия | `5853796` | `probe_qwen.js u18` + `v652_d1_qwen_fixes.test.js` | **Баг в `v651`:** `reloadSetAmmoFor(b, null)` в `items.js:274` заставлял `assist.js:145` сбросить магазин `7 → 30` на 1-м же тике; смерть с пистолетом в руках роняла патроны пистолета (`17`) вместо `11`. **После фикса `v652-x20`:** `7 → 7 → 7` через 5 тиков; дроп с пистолетом = `11` | **FIXED** (был **FAIL** в `v651`) | Регрессия закрыта unit-тестом. |
| `C-5` знаниевые цели молотова выхода (`kvLast > habit > anchor`) и фейк-контроль по центру сайта | `5853796` | Аудит `decide.js:138-158`, `belief.js:60` + `v652_d1_qwen_fixes.test.js` | Читает только `kvLast("T")` (очищается при смерти в киллфиде `belief.js:60`); без знания не подсматривает скрытого CT; при наличии `kvLast` бьёт по виденному CT | **PASS** | Остальные синтетические `GEO.anchor` (смоки/кросс) перенести в D3/D4. |
| `C-4` опровержение расхождения `r7`/TS по `ctx.avoid` | `5853796` | Проверка `engine/nav/path-search.js:4-6` | `zoneDijkstra` вызывает `zoneDijkstraTS` при `ctx.avoid` (`!ctx \|\| !ctx.avoid` уходит в `r7`) | **PASS** | Закрыто. |
| `C-9` удаление мёртвых `MAP.pro.look` и `MCM` | `—` (`v650`) | `git grep -n -E "pro\.look\|\bMCM\b"` | `0` совпадений в `engine/ src/ view/ tools/` | **PASS** | Закрыто. |
| `H-4` мемо `m3Cast`, `C-3` событийный `lookKnowPath` (отвергнуты Qwen) | Откат | Анализ `IMPLEMENT_LOG.md` + `path-search.js` | `m3Cast` (1.6 мкс) дешевле строкового мемо; `lookKnowPath` TTL 32 ограничивает свежесть конца пути (в D2 пересматривать только с бакетом позиции в ключе) | **PASS** | Не возвращать наивно; в D2 профилировать реальный топ. |
| `v650` `aim_tests` (`10/10`) как зелёная база `v651` | `verify_fast.py` | Свежая сборка `dist/sim-{mirage,ancient}.html` + `aim_tests` | **Дефект методики `v650`:** в `scratch/v649-unified/dist/` лежали HTML от `07.12 01:51` (до коммитов `T5-P2`/`53f4f0d`). На свежем `dist/` как `v650`, так и `v651`/`v652-x20` дают `9/10`: `M1 Mirage MAGIXX` падает (`badYaw=112`), совпадая с `mir_magixx_bshort` | **FAIL** (методика `verify_fast` **FIXED**) | В `verify_fast.py` добавлен шаг `build_dist`. Эталон `M1` не подгонять до решения в D3. |

---

## 3. Аудит методологии Qwen и новые находки (Q-03, Q-04, Q-05)

1. **Проблема устаревшего `dist/` (исправлено в `verify_fast.py`):** `verify_fast.py` запускал `aim_tests` по `dist/sim-{mirage,ancient}.html` без зависимости на их пересборку — поэтому регрессия сценария `M1 Mirage MAGIXX` после `T4-P2b` (`v650`) не выявлялась.
2. **Аппаратный рендер 3D подтверждён:** в Edge (`headless: false`) `WEBGL_debug_renderer_info` = `ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11)`, `drawCalls avg` = `219` (Mirage) / `316` (Ancient), `framesWithDc === totalFrames` (100% кадров с реальным 3D, не пустой 2D-режим).
3. **КРИТИЧЕСКАЯ НАХОДКА D1 → приоритет D2 (`GET /_api/marks` = `313.6 МБ`):**
   - `tools/marks/serve.py` при каждом `GET /_api/marks` считывает все 10 файлов из `tools/marks/saved/` целиком и возвращает JSON длиной **`313 596 964` байт (~`2.8–2.95` с)** с двойным дублированием (`doc` + `raw`)!
   - На каждой загрузке страницы `src/marks.js` запрашивает `/_api/marks`, что вызывает скачок `usedJSHeapSize` до **`2505–3727 МБ`** на пустом месте и тормозит старт.
   - Кроме того, `serve.py` выставляет `Cache-Control: no-store` на все файлы, включая `world_visual.bin` (`25 / 101 МБ`), что отключает HTTP-кэш браузера при повторных открытиях.
4. **Парные замеры `v650` vs `v651` vs `v652-x20` (Edge live 3D, `1600×900`, RTX 3070):**
   - **Mirage (45с `v650` / 45с `v651` / 10с smoke `v652-x20`):**
     - `v650` (`8091`): `avgFps=198.9, low1=128.9 FPS, p50=5.0, p99=5.1, p999=10.0, max=50.0 мс`, `>16.7=8, >33.3=3`, `tickRate=64.05`, `dc=216`, `lt=0`.
     - `v651` (`8090`): `avgFps=199.2, low1=138.9 FPS, p50=5.0, p99=5.1, p999=5.2, max=35.0 мс`, `>16.7=8, >33.3=2`, `tickRate=63.99`, `dc=219`, `lt=0`.
     - `v652-x20` (`8090`, 10с): `avgFps=199.4, low1=151.9 FPS, max=20.0 мс`, `>16.7=1, >33.3=0`, `tickRate=64.85`, `dc=256`.
   - **Ancient (45с `v650` / 45с `v651` / 10с smoke `v652-x20`):**
     - `v650` (`8091`): `avgFps=198.3, low1=105.6 FPS, p50=5.0, p99=5.1, p999=10.0, max=115.1 мс`, `>16.7=7, >33.3=5, >100=1`, `lt=1 (61ms)`, `tickRate=63.86`, `dc=293` (404 на `world_finish.bin`).
     - `v651` (`8090`): `avgFps=199.4, low1=150.3 FPS, p50=5.0, p99=5.1, p999=5.1, max=55.0 мс`, `>16.7=4, >33.3=3, >50=1`, `lt=0`, `tickRate=64.01`, `dc=316`.
     - `v652-x20` (`8090`, 10с): `avgFps=200.0, low1=196.1 FPS, max=5.1 мс`, `>16.7=0`, `dc=318`, `lt=0`.
5. **Функциональный smoke-test обеих карт (Q-05) на `v652-x20` (`8090`):**
   - Worker 2D rate (`64–65 t/s`), 3D (`dc>0`), FP (`fpOn=true, dc>0`), `freshMatch` сохраняет 3D (`btn3dActive=true`), `pauseWorks=true`, `back10Works=true`, `/_api/marks` (`GET`/`POST`/`DELETE`) = `ok`, `pageErrors=[]`.
   - Примечание: в консоли присутствуют 1–2 ошибки `404` (проверить в D2 — вероятнее всего `favicon.ico` или отсутствующий ресурс).

---

## 4. Разбор спорных сцен `mir_magixx_bshort` и `mir_stuck_window`

- **`mir_magixx_bshort` / `M1 Mirage MAGIXX` (FAIL, унаследовано от `v650 T4-P2b`):**
  - В `core-v650-mirage.js` (`5ba8d85`) и `core-v651-mirage.js` (`5853796`) поведение идентично (`FIRST DIFF: NONE` на тиках `11188..11750`).
  - `T3` легально слышит шаги `CT0` (`t=11456`) и `CT4` (`t=11472, 11527` у `(885..905, 525..555)`), без всеведения. В окне `t=11480..11655` `lookPlan` (`key: 7`) переключает взгляд на другой край сектора `B Short` `(582, 594)` (`deg = 148.2°`), а на `t=11656` возвращает `deg = 72.3°` (`key: "known"` `(800, 567)`).
  - **Вывод:** утечки нет; причина изменения — сдвиг тайминга `CT4` из `T4-P2b` (`evalTravel`) + выбор дальней точки зоны в `lookPlan`. Эталон теста не меняем до разбора `lookPlan` в D3.
- **`mir_stuck_window` (FAIL, pre-existing на адаптированном снимке v1):**
  - Снимок формата v1 открывается переходником `MK_SNAP_UP[1]`. За `640` тиков после `62402`: `CT1` выбирается из Under наверх (`z = -368 → -80`, `(853, 439)`), но горизонтальный сдвиг `121 px < 200`; `CT3` остаётся в Under (`(903, 526, -368)`, `dist = 1 px`, `post = retakeEntry`).

---

## 5. Инварианты и сводка проверок `v652-x20`

- `node tools/sim.js check`: **PASS** (0 ошибок границ, 0 новых `truth_reads`, 0 новых писателей, `typecheck .ts` 0 ошибок, `doc_links` 0 битых ссылок).
- `node tools/sim.js l0`: **PASS** (`8/8`, `15.8 с`).
- `python tools/dev/verify_fast.py --no-cache`: `check` PASS (`7.13s`), `l0` PASS (`15.29s`), `diag_tests` PASS (`0.14s`), `v650_unit_tests` PASS (`61.61s`, включая новый `tools/tests/v652_d1_qwen_fixes.test.js`), `build_dist` PASS (`11.54s`), `aim_tests` **9/10** (единственный FAIL — `M1 Mirage MAGIXX`).
- `node tools/measure/inv_run.js --strict` (`15 000` тиков, матч 3):
  - Mirage: `EXIT=0` (`I-01 = I-04 = I-14 = I-21 = 0`, `evErrs = []`, `I-13 = 13`).
  - Ancient: `EXIT=0` (`I-01 = I-04 = I-14 = I-21 = 0`, `evErrs = []`, `I-13 = 12`).

---

## 6. Приоритетные узкие места для этапа D2

1. **`GET /_api/marks` (`313.6 МБ`, `2.9 с`, пик RAM `2.5–3.7 ГБ`):** возвращать метаданные списка без полных снимков, загружать снимок точечно по ID (`/_api/marks/<id>`), разделить `Cache-Control` для `.bin` и `/_api/`.
2. **Остаток 1-го live-тика раунда (`38–56 мс` в Node; `72 мс` в Chromium с профилем, `I-13`):** профилировать `pickSpots` / `ct-early` / `igl` в тике `961` и разнести безопасную подготовку.
3. **Узкие места в live 3D (без Worker, как в `STRESS_TEST_MATRIX`, и в Worker-режиме):**
   - Worker `mkUnpack` (`8.8% self`, `290 КБ/кадр`) — delta-протокол с ресинхронизацией и проверкой `freshMatch`/replay.
   - `nadeSolve` спайки (`max = 197..519 мс` в Node) — аудит кэша, бюджета и bake-пайплайна.
   - Устранить `404` при загрузке страниц и проверить плавность интерполяции/дёргания бегущих ботов.
