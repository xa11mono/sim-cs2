#!/usr/bin/env python3
"""Update compact single-source-of-truth rebuild/gen/STATUS.json."""
import datetime
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "rebuild", "gen", "STATUS.json")


def _git(*args):
    try:
        return subprocess.check_output(
            ["git", *args], cwd=ROOT, text=True, stderr=subprocess.DEVNULL
        ).strip()
    except Exception:
        return ""


def main():
    existing = {}
    if os.path.isfile(OUT):
        try:
            with open(OUT, "r", encoding="utf-8") as fh:
                existing = json.load(fh)
        except Exception:
            existing = {}

    branch = _git("rev-parse", "--abbrev-ref", "HEAD") or existing.get("branch", "unknown")
    commit = _git("rev-parse", "HEAD") or existing.get("commit", "unknown")
    short_sha = commit[:7] if commit != "unknown" else "unknown"
    dirty_count = len([l for l in _git("status", "--porcelain").splitlines() if l.strip()])
    free_gb = round(shutil.disk_usage(ROOT).free / (1024 ** 3), 2)

    data = {
        "updatedAt": datetime.datetime.now().astimezone().isoformat(timespec="seconds"),
        "branch": branch,
        "commit": commit,
        "shortSha": short_sha,
        "dirtyFiles": dirty_count,
        "diskFreeGB": free_gb,
        "deployed8080": existing.get("deployed8080", {
            "version": "v649",
            "commit": "613761d3387726b1e5ba9b72b14c7cbbbe6eaa6a",
            "port": 8080,
            "frozenUntilOwnerAcceptance": True,
        }),
        "stage": existing.get("stage", "T1a"),
        "checks": existing.get("checks", {}),
        "qwenAudit": existing.get("qwenAudit", {
            "mechanicsRegistry": "rebuild/mechanics-audit/MECHANICS_REGISTRY.json",
            "perfAuditDir": "rebuild/perf-audit",
            "status": "active_or_pending_final_report",
        }),
        "openDefects": existing.get("openDefects", []),
        "nextAction": existing.get("nextAction", ""),
    }

    for arg in sys.argv[1:]:
        if arg.startswith("--stage="):
            data["stage"] = arg.split("=", 1)[1]
        elif arg.startswith("--next="):
            data["nextAction"] = arg.split("=", 1)[1]
        elif arg.startswith("--check="):
            k, v = arg.split("=", 1)[1].split(":", 1)
            data["checks"][k] = v

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print(f"STATUS.json updated: branch={branch} sha={short_sha} stage={data['stage']} free={free_gb}GB")


if __name__ == "__main__":
    main()
