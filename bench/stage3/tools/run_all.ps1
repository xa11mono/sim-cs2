# Этап 3 — полный прогон бенчмарка (Windows). Требует: node 24+, Rust 1.100 (C:\rust\sdk, см. docs/reports/stage3_2026-11-24/RUST_TOOLCHAIN.md).
# Запуск из корня репозитория:  pwsh -File bench/stage3/tools/run_all.ps1
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..\..").Path
Set-Location $root
$env:PATH = 'C:\rust\sdk\bin;' + $env:PATH
$env:CARGO_HOME = 'C:\rust\cargo'

Write-Host '== 1/7 входные данные ==' -ForegroundColor Cyan
node bench/stage3/tools/gen_data.js all

Write-Host '== 2/7 сверка движок против переноса ==' -ForegroundColor Cyan
node bench/stage3/tools/verify_engine_vs_opt.js ancient
node bench/stage3/tools/verify_engine_vs_opt.js mirage

Write-Host '== 3/7 сборка Rust (native + wasm) ==' -ForegroundColor Cyan
Push-Location bench/stage3/rust
try {
  cargo build --release
  cargo build --target wasm32-unknown-unknown --release --lib
} finally { Pop-Location }

Write-Host '== 4/7 JS движка ==' -ForegroundColor Cyan
node bench/stage3/tools/run_js_real.js ancient 3
node bench/stage3/tools/run_js_real.js mirage 3

Write-Host '== 5/7 оптимизированный JS ==' -ForegroundColor Cyan
node bench/stage3/tools/run_jsopt.js ancient 5
node bench/stage3/tools/run_jsopt.js mirage 5

Write-Host '== 6/7 Rust native ==' -ForegroundColor Cyan
& bench/stage3/rust/target/release/stage3_bench.exe ancient 5
& bench/stage3/rust/target/release/stage3_bench.exe mirage 5

Write-Host '== 7/7 Rust WASM + кадр страницы ==' -ForegroundColor Cyan
node bench/stage3/tools/run_wasm.js ancient 3
node bench/stage3/tools/run_wasm.js mirage 3
node bench/stage3/tools/frame_probe.js ancient
node bench/stage3/tools/frame_probe.js mirage

Write-Host 'Готово. Результаты: bench/stage3/results/*.json' -ForegroundColor Green
Write-Host 'Суммы должны совпасть с bench/stage3/README.md (у wasm они приходят как i32 — сравнивать >>> 0).'
