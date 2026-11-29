"""Both maps and published pages must be identical in LF and CRLF checkouts.

Uses a disposable committed worktree; never rewrites the developer's files.
Run after committing: python3 tools/tests/build_line_endings_test.py
"""
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2]


def run(args, cwd):
    r = subprocess.run(args, cwd=cwd, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(" ".join(map(str, args)) + "\n" + r.stdout[-3000:] + r.stderr[-3000:])
    return r.stdout


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


with tempfile.TemporaryDirectory(prefix="sim-eol-") as tmp:
    work = Path(tmp) / "src"
    run(["git", "-c", "core.autocrlf=false", "worktree", "add", "--quiet", "--detach", str(work), "HEAD"], ROOT)
    try:
        run(["node", "-e", "require('fs').symlinkSync(process.argv[1], process.argv[2], 'junction')",
             str(ROOT / "tools/rebuild/node_modules"), str(work / "tools/rebuild/node_modules")], ROOT)

        def build():
            run([sys.executable, "src/build.py", "--map-output", "mirage", "dist/mirage.html",
                 "--map-output", "ancient", "dist/ancient.html"], work)
            paths = ["dist/mirage.html", "dist/ancient.html"]
            for name in ("mirage", "ancient"):
                run([sys.executable, "src/mkpub.py", "--map", name], work)
                paths.append(name + "-radar.html")
            for path in paths:
                text = (work / path).read_text(encoding="utf-8")
                assert "btnLab" in text and "labInit" in text, "Scenario Lab missing: " + path
            return {p: digest(work / p) for p in paths}

        before = build()
        count = 0
        for name in run(["git", "ls-files", "-z"], work).split("\0"):
            path = work / name
            if not name or not path.is_file() or path.suffix not in {".js", ".ts", ".html", ".json", ".py", ".css", ".md"}:
                continue
            raw = path.read_bytes()
            if b"\0" not in raw and b"\n" in raw:
                path.write_bytes(raw.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n"))
                count += 1
        after = build()
        for name in before:
            assert before[name] == after[name], "LF / CRLF differ: " + name
            print(name, before[name], "LF = CRLF")
        print("PASS: LF and CRLF,", count, "source files; Scenario Lab embedded in all four pages")
    finally:
        run(["git", "worktree", "remove", "--force", str(work)], ROOT)
