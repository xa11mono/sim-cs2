# Сборка Rust без rustup (24.11.2026)

rustup-init не смог писать в профиль (`os error 5` при копировании себя в `~/.cargo/bin` даже с
правами на каталог). Поставлено напрямую из дистрибутивов Rust:

```
https://static.rust-lang.org/dist/2026-11-12/rust-1.100.0-x86_64-pc-windows-gnu.tar.xz
https://static.rust-lang.org/dist/2026-11-12/rust-std-1.100.0-wasm32-unknown-unknown.tar.xz
https://static.rust-lang.org/dist/2026-11-12/rust-mingw-1.100.0-x86_64-pc-windows-gnu.tar.xz
```

Распаковка: `tar` в Windows не умеет xz — распаковано Python (`tarfile.open(..., "r:xz")`).
Компоненты слиты в один sysroot:

```
C:\rust\sdk\
  bin\        rustc.exe, cargo.exe, rustdoc.exe (+dll)
  lib\rustlib\x86_64-pc-windows-gnu\   (std + self-contained gcc/ld из rust-mingw)
  lib\rustlib\wasm32-unknown-unknown\  (std для wasm)
```

Использование:

```powershell
$env:PATH = 'C:\rust\sdk\bin;' + $env:PATH
$env:CARGO_HOME = 'C:\rust\cargo'      # пустой; зависимостей нет, сеть не нужна
rustc --version                         # rustc 1.100.0
```

Сборка бенчмарка:

```powershell
Push-Location bench\stage3\rust
cargo build --release                                     # native
cargo build --target wasm32-unknown-unknown --release --lib  # wasm (91 КБ)
Pop-Location
```

Проверено: native `stage3_bench.exe` и `stage3.wasm` дают одинаковые контрольные суммы.
