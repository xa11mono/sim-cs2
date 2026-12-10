#!/usr/bin/env python3
"""Генератор и валидатор единого манифеста сборок SIM-CS2 (v654, Раздел 20).

Запуск:
  python tools/dev/build_manifest.py [--check] [--save-audit] [--out=dist/build-manifest.json]
"""
import argparse
import datetime as dt
import hashlib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "src"))
from gamesrc import version_info  # noqa: E402

ARTIFACTS = [
    ("dist/core-mirage.js", "mirage", "core"),
    ("dist/core-ancient.js", "ancient", "core"),
    ("dist/sim-mirage.html", "mirage", "debug_html"),
    ("dist/sim-ancient.html", "ancient", "debug_html"),
    ("dist/sim.html", "mirage", "debug_default_html"),
    ("mirage-radar.html", "mirage", "public_html"),
    ("ancient-radar.html", "ancient", "public_html"),
]

DATA_INPUTS = [
    ("wasm", "tools/r7/kernels/wasm/sim_r7_kernels.wasm"),
    ("mirage_nades_ai", "data/maps/mirage/nades_ai_index.json"),
    ("ancient_nades_ai", "data/maps/ancient/nades_ai_index.json"),
    ("quarantine", "data/maps/lineup_quarantine.json"),
]


def file_sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            chunk = f.read(1 << 20)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def git_head():
    try:
        full = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
        short = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True).strip()
        branch = subprocess.check_output(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=ROOT, text=True).strip()
        return {"commit": full, "commitShort": short, "branch": branch}
    except Exception:
        return {"commit": None, "commitShort": None, "branch": None}


def inspect_artifact(rel_path, map_name, kind):
    full = os.path.join(ROOT, rel_path)
    if not os.path.exists(full):
        return {"path": rel_path, "map": map_name, "kind": kind, "exists": False}
    txt = open(full, "r", encoding="utf-8", errors="replace").read()
    m_build = re.search(r'MK_BUILD_SHA\s*=\s*["\']([0-9a-f]+)["\']', txt)
    m_dmath = re.search(r'MK_DMATH_SHA\s*=\s*["\']([0-9a-f]+)["\']', txt)
    map_shas = re.findall(r'__MAP_SHA\s*=\s*["\']([0-9a-f]+)["\']', txt)
    m_ver = re.search(r'id="simVersion"[^>]*>([^<]*)</div>', txt)
    m_core = re.search(r'<script([^>]+id=["\']simCore["\'][^>]*)>', txt)
    core_attrs = m_core.group(1) if m_core else ""
    return {
        "path": rel_path,
        "map": map_name,
        "kind": kind,
        "exists": True,
        "sizeBytes": os.path.getsize(full),
        "fileSha256": file_sha256(full),
        "MK_BUILD_SHA": m_build.group(1) if m_build else None,
        "MK_DMATH_SHA": m_dmath.group(1) if m_dmath else None,
        "MAP_SHA": map_shas[0] if map_shas else None,
        "mapShaCount": len(map_shas),
        "simVersion": m_ver.group(1).strip() if m_ver else None,
        "hasEvalLeak": "__ev" in txt,
        "hasSimCore": bool(m_core),
        "hasDataDefault": 'data-default="1"' in core_attrs,
        "hasDataPack": 'data-pack="1"' in core_attrs,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true", help="Проверить инварианты единства сборок")
    ap.add_argument("--save-audit", action="store_true", help="Сохранить копию в rebuild/v654-audit/V654_BUILD_MANIFEST.json")
    ap.add_argument("--out", default=os.path.join(ROOT, "dist", "build-manifest.json"))
    args = ap.parse_args()

    ver_num, ver_label = version_info()
    expected_ver_prefix = ("версия %s" % ver_num) if ver_num else "версия 654"

    manifest = {
        "schema": "v654-build-manifest-v1",
        "generatedAt": dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat(),
        "version": ver_num,
        "expectedVersionPrefix": expected_ver_prefix,
        "versionLabel": ver_label,
        "git": git_head(),
        "inputs": {},
        "artifacts": {},
    }

    for key, rel in DATA_INPUTS:
        full = os.path.join(ROOT, rel)
        manifest["inputs"][key] = {
            "path": rel,
            "exists": os.path.exists(full),
            "sizeBytes": os.path.getsize(full) if os.path.exists(full) else 0,
            "sha256": file_sha256(full) if os.path.exists(full) else None,
        }

    for rel, map_name, kind in ARTIFACTS:
        manifest["artifacts"][rel] = inspect_artifact(rel, map_name, kind)

    errors = []
    build_shas = set()
    dmath_shas = set()
    map_shas = {"mirage": set(), "ancient": set()}

    for rel, info in manifest["artifacts"].items():
        if not info.get("exists"):
            errors.append(f"missing artifact: {rel}")
            continue
        if not info.get("MK_BUILD_SHA"):
            errors.append(f"missing MK_BUILD_SHA: {rel}")
        else:
            build_shas.add(info["MK_BUILD_SHA"])
        if not info.get("MK_DMATH_SHA"):
            errors.append(f"missing MK_DMATH_SHA: {rel}")
        else:
            dmath_shas.add(info["MK_DMATH_SHA"])
        if not info.get("MAP_SHA"):
            errors.append(f"missing MAP_SHA: {rel}")
        else:
            map_shas[info["map"]].add(info["MAP_SHA"])

        if info["kind"] in ("debug_html", "debug_default_html", "public_html"):
            sv = info.get("simVersion") or ""
            if expected_ver_prefix not in sv:
                errors.append(f"stale simVersion in {rel}: {sv!r} (expected {expected_ver_prefix!r})")

        if info["kind"] == "public_html":
            if info.get("hasEvalLeak"):
                errors.append(f"__ev leak in public build: {rel}")
            if info.get("mapShaCount") != 1:
                errors.append(f"duplicate or missing MAP (__MAP_SHA count={info.get('mapShaCount')}) in {rel}")
            if not info.get("hasSimCore") or not info.get("hasDataDefault") or not info.get("hasDataPack"):
                errors.append(f"invalid #simCore pack flags in {rel}")

    if len(build_shas) != 1:
        errors.append(f"mismatch MK_BUILD_SHA across artifacts: {sorted(build_shas)}")
    if len(dmath_shas) != 1:
        errors.append(f"mismatch MK_DMATH_SHA across artifacts: {sorted(dmath_shas)}")
    for mname, shas in map_shas.items():
        if len(shas) != 1:
            errors.append(f"mismatch MAP_SHA for {mname}: {sorted(shas)}")

    manifest["status"] = "ok" if not errors else "failed"
    manifest["errors"] = errors

    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    text = json.dumps(manifest, ensure_ascii=False, indent=2) + "\n"
    open(args.out, "w", encoding="utf-8").write(text)
    if args.save_audit:
        audit_path = os.path.join(ROOT, "rebuild", "v654-audit", "V654_BUILD_MANIFEST.json")
        os.makedirs(os.path.dirname(audit_path), exist_ok=True)
        open(audit_path, "w", encoding="utf-8").write(text)

    summary = {
        "status": manifest["status"],
        "version": ver_num,
        "MK_BUILD_SHA": next(iter(build_shas), None),
        "MK_DMATH_SHA": next(iter(dmath_shas), None),
        "mirageMapSha": next(iter(map_shas["mirage"]), None),
        "ancientMapSha": next(iter(map_shas["ancient"]), None),
        "errors": errors,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=2))
    if args.check and errors:
        sys.exit(1)


if __name__ == "__main__":
    main()
