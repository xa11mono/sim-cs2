# Этап 3 — бенчмарк четырёх реализаций вычислительного ядра (24.11.2026)

Один и тот же вход, четыре реализации, один протокол проверки:

| реализация | что это | файлы |
|---|---|---|
| **JS (реальный код)** | функции движка `035_map3d.js` (лучи, ход кубика) и `385_nades_flight.js` (полёт) без изменений | `tools/run_js_real.js` |
| **JS (оптимизированный)** | те же алгоритмы на плоских типизированных массивах, без объектов на луч | `jsopt/kernels.js` |
| **Rust Native** | перенос тех же алгоритмов, `--release`, один поток + замер потоков | `rust/src/*.rs` |
| **Rust WASM** | тот же Rust, цель `wasm32-unknown-unknown`, вызовы через границу | `rust/target/wasm32-unknown-unknown/release/stage3.wasm` |

## Ядра

| ядро | что считает | объём входа |
|---|---|---|
| `sight` | `m3Cast` — есть ли преграда между глазами и точкой (лучи взгляда/пуль) | 1200 лучей |
| `nadeTrace` | `m3NadeTrace` — ход кубика ±2 ед. за один тик полёта | 900 ходов |
| `throwFlight` | `nadeLaunch` + `nadeStep` до разрыва (запал, отскоки, покой) | 48 бросков |
| `nav` | цикл релаксации Дейкстры по графу навмеша (050:436–461) | 400 маршрутов |

Данные — реальная карта (`data/maps/<карта>/map3d.json`, `navmesh.json`, `cover.json`), распакованные
в один бинарный набор `data/<карта>/bundle.bin` (формат `BND3`, little-endian, раскладка — `tools/gen_data.js`).
Пакеты лучей и бросков детерминированы (mulberry32, зерно `0x5EED3`).

## Команды воспроизведения

```powershell
# 1. входные данные (нужен только node; данные карты уже в репозитории)
node bench/stage3/tools/gen_data.js all

# 2. замеры
node bench/stage3/tools/run_js_real.js ancient 3
node bench/stage3/tools/run_jsopt.js ancient 5
bench\stage3\rust\target\release\stage3_bench.exe ancient 5
node bench/stage3/tools/run_wasm.js ancient 3

# 3. сверка «движок против переноса» (не сумма, а каждый элемент)
node bench/stage3/tools/verify_engine_vs_opt.js ancient
node bench/stage3/tools/verify_engine_vs_opt.js mirage

# 4. кадр страницы (Chromium, 20 с игры)
node bench/stage3/tools/frame_probe.js ancient
```

Сборка Rust (тулчейн ставится в `C:\rust\sdk`, см. `docs/reports/stage3_2026-11-24/BENCHMARKS.md`):

```powershell
$env:PATH = 'C:\rust\sdk\bin;' + $env:PATH
Push-Location bench\stage3\rust
cargo build --release
cargo build --target wasm32-unknown-unknown --release --lib
Pop-Location
```

## Контрольные суммы

`CHECKSUMS.sha256` в `data/<карта>/` — sha256 исходных данных карты **и** собранного `bundle.bin`:
пересборка должна дать тот же файл. Суммы результатов — FNV-1a 32 по каноническому буферу
(целые поля — как есть; вещественные — с точностью 1e-4, см. «Точность»).

Совпадение сумм на 24.11.2026 (обе карты, все реализации):

| ядро | Ancient | Mirage |
|---|---|---|
| sight | 2990439988 | 3693710293 |
| nadeTrace | 844880817 | 2166651689 |
| throwFlight | 3433185160 | 3194284988 |
| nav | 2779542220 | 2050809855 |

У WASM те же числа приходят как `i32` (отрицательные) — сравнивать `>>> 0`.

## Точность

* `sight`: 1200/1200 лучей совпали с движком (Ancient), 1195/1200 (Mirage — расхождение только там,
  где работает сплошной блок Triple Box, см. `docs/reports/stage3_2026-11-24/BENCHMARKS.md`).
* `nadeTrace`: 900/900, максимум |Δf| = 1e-14 (Ancient) / 2e-15 (Mirage).
* `throwFlight`: 48/48 бросков, максимум |Δ позиции| = 1.2e-12 ед.
* `nav`: расстояния и пути совпадают между JS-opt/Rust/WASM; сверка с движком невозможна —
  Дейкстра в движке не вынесена в отдельный модуль, перенос повторяет её цикл (050:436–461).

## Что лежит рядом

* `results/*.json` — все замеры (время, память, контрольные суммы, потоки).
* `data/*/gen_meta.json` — состав пакетов и команды.
* `rust/src/bin/*.rs`, `tools/dbg_*.js` — отладочные сверки, которыми доводился перенос
  (сравнение по тикам, по вызовам трассировки, по буферам).
* Отчёт этапа: `docs/reports/stage3_2026-11-24/`.
