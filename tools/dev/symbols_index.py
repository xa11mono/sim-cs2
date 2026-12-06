#!/usr/bin/env python3
"""Build compact local symbol index rebuild/gen/symbols_index.json for fast targeted reads."""
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "rebuild", "gen", "symbols_index.json")
SCAN_DIRS = ("engine", "view", "src")

PATTERNS = (
    re.compile(r"^\s*(?:export\s+)?function\s+([A-Za-z_$][\w$]*)\s*\("),
    re.compile(r"^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)\b"),
    re.compile(r"^\s*(?:var|let|const)\s+([A-Z][A-Z0-9_]{2,})\s*="),
    re.compile(r"^\s*def\s+([A-Za-z_][\w]*)\s*\("),
)


def build_index():
    """Scan engine/, view/, src/ and map top-level symbol names to file:line."""
    symbols = {}
    files = {}
    for rel_dir in SCAN_DIRS:
        base = os.path.join(ROOT, rel_dir)
        if not os.path.isdir(base):
            continue
        for dp, _, fns in os.walk(base):
            for fn in sorted(fns):
                if not fn.endswith((".js", ".ts", ".py")):
                    continue
                full = os.path.join(dp, fn)
                rel = os.path.relpath(full, ROOT).replace("\\", "/")
                lines = 0
                try:
                    with open(full, "r", encoding="utf-8", errors="replace") as fh:
                        for lineno, line in enumerate(fh, 1):
                            lines = lineno
                            for pat in PATTERNS:
                                m = pat.match(line)
                                if m:
                                    name = m.group(1)
                                    symbols.setdefault(name, []).append(f"{rel}:{lineno}")
                                    break
                except OSError:
                    continue
                files[rel] = lines
    return {
        "filesCount": len(files),
        "symbolsCount": len(symbols),
        "files": files,
        "symbols": {k: symbols[k] for k in sorted(symbols)},
    }


def main():
    idx = build_index()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(idx, fh, ensure_ascii=False, separators=(",", ":"))
    print(
        f"symbols_index.json built: files={idx['filesCount']} "
        f"symbols={idx['symbolsCount']} bytes={os.path.getsize(OUT)}"
    )


if __name__ == "__main__":
    main()
