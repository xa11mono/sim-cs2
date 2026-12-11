#!/usr/bin/env python3
"""Cached, RAM-aware fast verification runner for sim-cs2 development."""
import ctypes
import hashlib
import json
import os
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PY = sys.executable


def node_env():
    """Ensure NODE_PATH includes rebuild deps and Windows global Playwright."""
    parts = [
        os.environ.get("NODE_PATH", ""),
        os.path.join(ROOT, "tools", "rebuild", "node_modules"),
        os.path.join(ROOT, "node_modules"),
    ]
    appdata = os.environ.get("APPDATA", "")
    if appdata:
        parts.append(os.path.join(appdata, "npm", "node_modules", "@playwright", "cli", "node_modules"))
        parts.append(os.path.join(appdata, "npm", "node_modules"))
    env = dict(os.environ)
    env["NODE_PATH"] = os.pathsep.join(p for p in parts if p)
    return env


class _MemStatus(ctypes.Structure):
    _fields_ = [
        ("dwLength", ctypes.c_ulong),
        ("dwMemoryLoad", ctypes.c_ulong),
        ("ullTotalPhys", ctypes.c_ulonglong),
        ("ullAvailPhys", ctypes.c_ulonglong),
        ("ullTotalPageFile", ctypes.c_ulonglong),
        ("ullAvailPageFile", ctypes.c_ulonglong),
        ("ullTotalVirtual", ctypes.c_ulonglong),
        ("ullAvailVirtual", ctypes.c_ulonglong),
        ("sullAvailExtendedVirtual", ctypes.c_ulonglong),
    ]


def avail_ram_mb():
    """Return available physical RAM in MB (Windows or fallback None)."""
    if os.name != "nt":
        return None
    st = _MemStatus()
    st.dwLength = ctypes.sizeof(_MemStatus)
    if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(st)):
        return int(st.ullAvailPhys // (1024 * 1024))
    return None


def cache_dir():
    try:
        g = subprocess.check_output(
            ["git", "rev-parse", "--git-common-dir"], cwd=ROOT, text=True
        ).strip()
        base = g if os.path.isabs(g) else os.path.join(ROOT, g)
    except Exception:
        base = os.path.join(ROOT, ".tmp")
    d = os.path.join(base, "sim-verify-cache")
    os.makedirs(d, exist_ok=True)
    return d


def tree_digest(prefixes):
    """Compute SHA-256 over relevant source prefixes so unchanged trees reuse cache."""
    h = hashlib.sha256()
    for pref in prefixes:
        p = os.path.join(ROOT, pref)
        if os.path.isfile(p):
            paths = [p]
        elif os.path.isdir(p):
            paths = []
            for dp, dns, fns in os.walk(p):
                dns[:] = [x for x in sorted(dns) if x != "node_modules"]
                for fn in sorted(fns):
                    paths.append(os.path.join(dp, fn))
        else:
            continue
        for fp in paths:
            rel = os.path.relpath(fp, ROOT).replace("\\", "/")
            h.update(rel.encode("utf-8"))
            try:
                with open(fp, "rb") as fh:
                    h.update(fh.read())
            except OSError:
                pass
    return h.hexdigest()[:16]


def run_step(name, cmd, key_prefixes, use_cache=True, heavy=False):
    if heavy:
        ram = avail_ram_mb()
        if ram is not None and ram < 2048:
            print(f"[SKIP] {name}: low RAM ({ram} MB < 2048 MB)")
            return 2
    cdir = cache_dir()
    digest = tree_digest(key_prefixes)
    cfile = os.path.join(cdir, f"{name}.json")
    if use_cache and os.path.isfile(cfile):
        try:
            rec = json.load(open(cfile, "r", encoding="utf-8"))
            if rec.get("digest") == digest and rec.get("code") == 0:
                print(f"[CACHE] {name}: PASS (sha={digest})")
                return 0
        except Exception:
            pass
    t0 = time.time()
    p = subprocess.run(cmd, cwd=ROOT, text=True, capture_output=True, env=node_env())
    dt = round(time.time() - t0, 2)
    tail = "\n".join((p.stdout + "\n" + p.stderr).strip().splitlines()[-8:])
    if p.returncode == 0:
        with open(cfile, "w", encoding="utf-8") as fh:
            json.dump({"digest": digest, "code": 0, "sec": dt}, fh)
        print(f"[PASS]  {name} ({dt}s, sha={digest})")
    else:
        print(f"[FAIL]  {name} ({dt}s, code={p.returncode}):\n{tail}")
    return p.returncode


def main():
    args = set(sys.argv[1:])
    use_cache = "--no-cache" not in args
    steps = [
        ("check", ["node", "tools/sim.js", "check"], ("engine", "view", "src", "rebuild", "docs"), False),
        ("l0", ["node", "tools/sim.js", "l0"], ("engine", "view", "src", "tools", "rebuild"), False),
        ("diag_tests", ["node", "--test", "tools/tests/diagnostics_regression.test.js"], ("engine/debug", "engine/core", "tools/rebuild/l2.js", "tools/measure", "tools/tests/diagnostics_regression.test.js"), False),
        ("v650_unit_tests", ["node", "--test", "--test-concurrency=4", "tools/tests/v649_p1_fixes.test.js", "tools/tests/isolation_p1.test.js", "tools/tests/roles_p2.test.js", "tools/tests/travel_p2b.test.js", "tools/tests/portability_p3.test.js", "tools/tests/contextual_t5p1.test.js", "tools/tests/mechanics_t5p2.test.js", "tools/tests/perf_t3.test.js", "tools/tests/v652_d1_qwen_fixes.test.js", "tools/tests/v652_d2_perf.test.js", "tools/tests/v652_d3_mechanics.test.js", "tools/tests/v652_d4_nades_tactics.test.js", "tools/tests/v652_d5_timings_wb_sound.test.js", "tools/tests/v652_d6_visual_hud_perf.test.js"], ("engine", "view", "src", "rebuild", "tools/tests", "tools/marks/serve.py", "data/maps"), False),
        ("build_dist", [PY, "-c", "import subprocess, sys; [subprocess.check_call([sys.executable, 'src/build.py', '--map', m, f'dist/sim-{m}.html']) for m in ('mirage', 'ancient')]; [subprocess.check_call([sys.executable, 'tools/node/core_build.py', '--map', m, f'dist/core-{m}.js']) for m in ('mirage', 'ancient')]"], ("engine", "view", "src", "data/maps", "tools/node/core_build.py"), False),
        ("build_pub", [PY, "-c", "import subprocess, sys; [subprocess.check_call([sys.executable, 'src/mkpub.py', '--map', m]) for m in ('mirage', 'ancient')]"], ("engine", "view", "src", "data/maps"), False),
        ("aim_tests", ["node", "--test", "tools/tests/aim_invariants_edge.test.js", "tools/tests/aim_regression.test.js"], ("engine", "view", "src", "data/maps", "tools/tests"), False),
        ("v653_tests", ["node", "--test", "--test-concurrency=4", "tools/tests/v653_phase0_transport_reset_ci.test.js", "tools/tests/v653_phase1a_fow_sound_belief.test.js", "tools/tests/v653_phase1b_tick_combat_threat.test.js", "tools/tests/v653_phase2a_physics_nav_3d.test.js", "tools/tests/v653_phase2b_wallbang_smoke3d_diag.test.js", "tools/tests/v653_phase3_gaze_system.test.js", "tools/tests/v653_phase4a_tasks_team_coord.test.js", "tools/tests/v653_phase4b_mapcontrol_postplant_retake.test.js", "tools/tests/v653_phase5_utility_economy.test.js", "tools/tests/v653_phase6a_contracts_risks.test.js", "tools/tests/v653_phase6b_arch_coverage.test.js", "tools/tests/v653_phase7_e2e_acceptance.test.js", "tools/tests/v653_wave2_combat_physics.test.js", "tools/tests/v653_wave3a_gaze_self_dlog.test.js", "tools/tests/v653_wave3b_eco_nades_coord.test.js", "tools/tests/v653_wave4_causal_chain.test.js"], ("engine", "view", "src", "rebuild", "data/maps", "tools/tests", "tools/rebuild"), False),
        ("v654_tests", ["node", "--test", "--test-concurrency=4", "tools/tests/v654_build_parity.test.js", "tools/tests/v654_v653_regression_guard.test.js", "tools/tests/v654_phaseA_nades_3d.test.js", "tools/tests/v654_phaseB_spatial_precision.test.js", "tools/tests/v654_phaseC_team_exec.test.js", "tools/tests/v654_phaseD_fow_perf_gateway.test.js", "tools/tests/v654_phaseE_ct_postplant_retake_save.test.js", "tools/tests/v654_phaseF_builds_replay.test.js", "tools/tests/v654_reaudit_acceptance.test.js"], ("engine", "view", "src", "rebuild", "data/maps", "tools/tests", "tools/rebuild"), False),
    ]
    if "--only-fast" in args:
        steps = steps[:4]
    for name, cmd, prefs, heavy in steps:
        rc = run_step(name, cmd, prefs, use_cache=use_cache, heavy=heavy)
        if rc != 0:
            sys.exit(rc)
    ram = avail_ram_mb()
    print(f"verify_fast OK (availRAM={ram}MB)")


if __name__ == "__main__":
    main()
