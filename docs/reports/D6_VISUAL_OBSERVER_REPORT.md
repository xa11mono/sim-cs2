# Отчёт по этапу D6 — визуальная система, обсервер-режиссёр, настройки FPS и аудит HUD/3D (`v652-x20`)

Дата: `2026-12-08`  
Ветка: `v652-x20` (`C:\Projects\sim-cs2-v647a\scratch\v651-perf`)  
Основание: `SIM-CS2_ULTRA_X20_MASTER_PLAN.md` (раздел 8 + §8.7).

---

## 1. Реализованные изменения и дизайн-приёмка (§8.1–8.7)

1. **Меню «Графика», FPS-лимитер и независимость от 64 Гц ядра (`view/page/markup.html`, `view/page/style.html`, `view/app.js`):**
   - Добавлено меню `<details class="dd" id="ddPerf">` («Графика») в верхней панели: `#selFpsCap` (`auto`, `0`, `30`, `60`, `90`, `120`, `144`, `165`, `200`, `240`, `custom`), `#inpFpsCustom` (`24..360`), `#selQual` (`performance` / `balanced` / `high`), `#selDprCap` (`auto`, `1`, `1.25`, `1.5`, `2`), переключатели `#chkPerfHud` и `#chkPip`, `#selPipSrc`, `#perfCapNote` (оценка герцовки дисплея `~Hz` + `sim 64 Hz`) и кнопка сброса `#btnPerfReset`.
   - Персистентность профиля в `localStorage["sim-perf-v1"]` (`perfCfgLoad`/`perfCfgSave` с безопасным фоллбэком на `PERF_DEF` при битом JSON).
   - В `frameBody(ts)` планировщик `perfShouldRender(ts)` отделяет частоту перерисовки от тикрейта `64 Гц` (`stepTick()` / Worker всегда выполняют одинаковую последовательность тиков, в `perfShouldRender` есть защита пробуждения после скрытия вкладки `el > 250 ms`).
   - Все D6-контролы добавлены в `WK_VIEW`, поэтому не прерывают работу Worker-режима.
   - Устранена ошибка инициализации `TypeError` в `perfSyncQual` при раннем вызове `qSet()` из `view3d-frame.js` до объявления `PERF_CFG`.

2. **Телеметрия FPS и режиссуры `#perfHud`, PiP-окно `#pipBox` (`view/observer.js`, `view/page/style.html`):**
   - `#perfHud`: отображение текущих `FPS`, `1% low`, времени кадра в миллисекундах (`tabular-nums`), статуса `sim 64 Hz` и объяснимой причины режиссёра `OBS_DIR.reason` (плюс кнопка `#btnBlastPerf` в `#blastCtrl`).
   - Обсервер-режиссёр `OBS_DIR` (`mode`, `target`, `reason`, `candidates`, `rejected`, `history`, `lastSwitchTick`): добавлена защита `midShot` (`tick - lastShotTick < 24`) от резкого обрыва кадра во время активной стрельбы, если нет `decisive` триггера.
   - Вторичный кадр `#pipBox` (`PIP` / `pipRender(ts)` на ~15 Гц): 3 источника (`tactical` — тактический мини-радар, `arena_cam` — счёт/живые/бомба арены, `player_cam` — фокус на игроке), бейдж `LIVE` / `REPLAY` и автоприглушение `.pip-dim` во время активной FP-дуэли.
   - Настроена вёрстка `#perfHud` и `#pipBox` для обоих режимов HUD: в Standard `#perfHud` под `#miniMap`, `#pipBox` слева от `#voice`; в BLAST (`html[data-hud=blast]`) `#perfHud` слева под `#blastAdL`, `#pipBox` справа над `#plCT`.
   - Применены принципы `ui-motion` / `impeccable`: `140ms` быстрый срез `.v3-cut` при длинном переключении 3D-камеры (`jumpCut`) вместо пролёта сквозь стены, и `@media (prefers-reduced-motion: reduce)` (`animation: none`, `transition: none`).

3. **Загрузка 3D-геометрии из `/dist/` (`view/view3d.js`):**
   - Добавлен `d3AssetUrl(rel)` в `d3LoadFinish()`, `d3LoadVisual()` и `d3EnsureWire()` (`../data/maps/...` при открытии HTML из `/dist/`), устранены 404 на `world_visual.bin` и `world_finish.bin`.
   - Зарегистрированы новые UI-состояния в [rebuild/state_classes.json](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/rebuild/state_classes.json) (`g:PERF_CFG`, `g:PERF_ST`, `g:PERF_KEY`, `g:PERF_DEF`, `g:OBS_DIR`, `g:PIP`).

---

## 2. Визуальная проверка и аудит карт

- Подробный бинарный и визуальный отчёт по геометрии и зонам Mirage/Ancient: [MAP_VISUAL_AUDIT.md](file:///C:/Projects/sim-cs2-v647a/scratch/v651-perf/docs/reports/MAP_VISUAL_AUDIT.md).
- Скриншоты реального браузера (`playwright-cli.cmd`, 1600×900) осмотрены через `read_file`:
  - Mirage: `mirage_2d_std_perf.png`, `mirage_2d_blast.png`, `mirage_3d_overview.png`, `mirage_3d_fp.png` (`overlaps: []` в Standard и BLAST, `Console: 0 errors`, `D3.visualState="ready"`, `finishState="ready"`, `chunksTotal=81`, `cam="fp"`, `noTags=true`, `reducedMotion transitionDuration="0.001s"`).
  - Ancient: `ancient_2d_std.png`, `ancient_3d_overview.png`, `ancient_3d_fp.png` (`Console: 0 errors`, `D3.visualState="ready"`, `finishState="ready"`, `chunksTotal=165`, `drawCalls=443 -> 139`, `trisDrawn=766 771`, `cam="fp"`, `noTags=true`).
- Ограничение: внешнее сравнение со скриншотами живого клиента CS2 не выполнялось (`UNKNOWN`, так как эталоны живого клиента не приложены).

---

## 3. Автоматическая верификация (после всех правок)

1. **`node --test tools/tests/v652_d6_visual_hud_perf.test.js`** — **4/4 PASS** (`47.25s`), подключён к `tools/dev/verify_fast.py` (`v650_unit_tests`):
   - Побитовый детерминизм 64 Гц симуляции при `fpsCap` `30` / `200` / `auto` и переключении `OBS` / `PIP`.
   - Персистентность `localStorage["sim-perf-v1"]`, фоллбэк битого JSON, `#btnPerfReset`, `WK_VIEW` для 11 D6-контролов.
   - `OBS_DIR` + anti-`midShot` + `PIP` + `.pip-dim`.
   - Живой прогон Mirage и Ancient (Standard/BLAST overlaps `[]`, resize `1280×720 ↔ 1600×900`, `3D ready`, `FP noTags`, toggle `3D↔2D↔3D`, `freshMatch`, `0` HTTP 404, `0` `pageerror`).
2. **`python tools/dev/verify_fast.py --no-cache`** — **6/6 PASS**:
   - `check`: `7.19s` (`0` новых ошибок/писателей/границ, `tsc 0 errors`)
   - `l0`: `15.9s`
   - `diag_tests`: `0.14s`
   - `v650_unit_tests`: `85.19s` (включая D1–D6 тесты)
   - `build_dist`: `12.04s` (`dist/sim-mirage.html`, `dist/sim-ancient.html`)
   - `aim_tests`: `51.68s` (`10/10 PASS`)
3. **`inv_run.js --strict` (15 000 тиков)**:
   - Mirage (`dist/sim-mirage.html`): **EXIT 0** (`I-01: 0, I-04: 0, I-14: 0, I-21: 0`)
   - Ancient (`dist/sim-ancient.html`): **EXIT 0** (`I-01: 0, I-04: 0, I-14: 0, I-21: 0`)
