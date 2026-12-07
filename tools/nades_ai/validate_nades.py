"""Automatic integrity & schema validator for normalized nades.ai database."""
import json
import math
import sys
from pathlib import Path

SIM = Path(r"C:\Projects\sim-cs2-v647a")
SAVE = SIM / "data" / "nades_ai"


def main():
    db_path = SAVE / "database.normalized.json"
    if not db_path.exists():
        print(f"ERROR: {db_path} does not exist")
        sys.exit(1)

    size_mb = db_path.stat().st_size / (1024 * 1024)
    db = json.loads(db_path.read_text(encoding="utf-8"))

    errors = []
    warnings = []

    # 1. Schema & metadata checks
    if db.get("schema_version") != "nades-ai-normalized-v1.0":
        errors.append(f"Unexpected schema_version: {db.get('schema_version')}")
    map_cfgs = db.get("map_configs") or {}
    for req_map in ("mirage", "ancient"):
        if req_map not in map_cfgs or map_cfgs[req_map].get("status") != "active":
            errors.append(f"Missing active map_config for {req_map}")
    for fut_map in ("nuke", "anubis", "inferno", "cache", "dust2"):
        if fut_map not in map_cfgs:
            warnings.append(f"Missing planned future map slot: {fut_map}")

    econ = db.get("grenade_economy") or {}
    if (econ.get("molotov") or {}).get("cost_usd") != 400 or (econ.get("molotov") or {}).get("cs2_weapon") != "weapon_molotov":
        errors.append("Invalid molotov economy/weapon spec")
    if (econ.get("incendiary") or {}).get("cost_usd") != 500 or (econ.get("incendiary") or {}).get("cs2_weapon") != "weapon_incgrenade":
        errors.append("Invalid incendiary economy/weapon spec")

    lus = db.get("lineups") or {}
    combos = db.get("combos") or {}
    instas = db.get("instas") or {}
    rels = db.get("relations") or []
    effs = db.get("utility_effects") or {}

    if len(lus) != 1083:
        errors.append(f"Expected 1083 lineups, got {len(lus)}")
    if len(combos) != 261:
        errors.append(f"Expected 261 combos, got {len(combos)}")
    if len(instas) != 111:
        errors.append(f"Expected 111 instas, got {len(instas)}")
    if len(rels) != 5673:
        errors.append(f"Expected 5673 relations, got {len(rels)}")
    if len(effs) != 1770:
        errors.append(f"Expected 1770 utility_effects, got {len(effs)}")

    # Load sim-cs2 tactics for reference validation
    sim_tactics_ids = {}
    sim_ct_ids = {}
    for mp in ("mirage", "ancient"):
        tj = json.loads((SIM / "data" / "maps" / mp / "tactics.json").read_text(encoding="utf-8"))
        sim_tactics_ids[mp] = {t["id"] for t in tj.get("tTactics", [])}
        sim_ct_ids[mp] = {c["id"] for c in tj.get("ctSetups", [])}

    # 2. Validate lineups
    seen_lu_pids = set()
    seen_lu_src = set()
    valid_gtypes = {"smoke", "flash", "he", "molotov", "incendiary"}
    for lu_id, lu in lus.items():
        if lu.get("id") != lu_id:
            errors.append(f"Lineup key/id mismatch: {lu_id}")
        if "observations" in lu or "provider_payload" in lu:
            errors.append(f"Raw bloat leaked into lineup {lu_id}")
        pid = lu.get("provider_id")
        sk = lu.get("source_key")
        if pid in seen_lu_pids:
            errors.append(f"Duplicate provider_id: {pid}")
        seen_lu_pids.add(pid)
        if sk in seen_lu_src:
            errors.append(f"Duplicate source_key: {sk}")
        seen_lu_src.add(sk)

        mp = lu.get("map")
        if mp not in ("mirage", "ancient"):
            errors.append(f"Invalid map {mp} in {lu_id}")
            continue
        cfg = map_cfgs[mp]
        gt = lu.get("grenade_type")
        if gt not in valid_gtypes:
            errors.append(f"Invalid grenade_type {gt} in {lu_id}")
        else:
            if lu.get("cost_usd") != econ[gt]["cost_usd"] or lu.get("cs2_weapon") != econ[gt]["cs2_weapon"]:
                errors.append(f"Economy/weapon mismatch for {gt} in {lu_id}")

        if lu.get("side") not in ("T", "CT", "BOTH"):
            errors.append(f"Invalid side {lu.get('side')} in {lu_id}")

        # Angles & world/radar bounds
        ang = lu.get("aim_angles") or {}
        if not (-90.0 <= ang.get("pitch", 999) <= 90.0):
            errors.append(f"Pitch out of range in {lu_id}: {ang.get('pitch')}")
        if not (-180.0 <= ang.get("yaw", 999) <= 180.0):
            errors.append(f"Yaw out of range in {lu_id}: {ang.get('yaw')}")

        wo = lu.get("setup_world_xyz") or {}
        sr = lu.get("setup_sim_radar") or {}
        dr = lu.get("destination_sim_radar") or {}
        for pt_name, pt in (("setup_sim_radar", sr), ("destination_sim_radar", dr)):
            if not (0 <= pt.get("x", -1) <= 2048 and 0 <= pt.get("y", -1) <= 2048):
                errors.append(f"{pt_name} out of 0..2048 bounds in {lu_id}: {pt}")

        # Coordinate math invariant check
        exp_sx = (wo["x"] - cfg["cs2_pos_x"]) / cfg["sim_px_units"]
        exp_sy = (cfg["cs2_pos_y"] - wo["y"]) / cfg["sim_px_units"]
        if math.hypot(exp_sx - sr["x"], exp_sy - sr["y"]) > 0.05:
            errors.append(f"world->sim coordinate mismatch in {lu_id}")

        if lu.get("cross_side_pickup_flag"):
            warnings.append(f"Cross-side fire grenade observed: {lu_id} (side={lu.get('side')}, type={gt})")

    # 3. Validate combos & tactic links
    seen_c_keys = set()
    for cid, c in combos.items():
        if c.get("id") != cid:
            errors.append(f"Combo key/id mismatch: {cid}")
        if c.get("source_key") in seen_c_keys:
            errors.append(f"Duplicate combo source_key: {c.get('source_key')}")
        seen_c_keys.add(c.get("source_key"))
        mp = c.get("map")
        for s in c.get("slots", []):
            if s.get("lineup_id") not in lus:
                errors.append(f"Combo {cid} references missing lineup_id {s.get('lineup_id')}")
        for tl in c.get("tactic_links", []):
            if tl["tactic_id"] not in sim_tactics_ids.get(mp, set()):
                errors.append(f"Combo {cid} references missing tTactic {tl['tactic_id']} on {mp}")
        for cl in c.get("ct_setup_links", []):
            if cl["ct_setup_id"] not in sim_ct_ids.get(mp, set()):
                errors.append(f"Combo {cid} references missing ctSetup {cl['ct_setup_id']} on {mp}")

    # 4. Validate instas
    for iid, inst in instas.items():
        if inst.get("lineup_id") not in lus:
            errors.append(f"Insta {iid} references missing lineup_id {inst.get('lineup_id')}")
        if not inst.get("spawn_world_xyz") or not inst.get("spawn_sim_radar"):
            errors.append(f"Insta {iid} missing spawn coordinates")

    # 5. Validate relations & utility effects
    all_entities = set(lus.keys()) | set(combos.keys())
    for r in rels:
        if r.get("from_id") not in all_entities or r.get("to_id") not in all_entities:
            errors.append(f"Dangling relation {r.get('id')}: {r.get('from_id')} -> {r.get('to_id')}")

    for eid, ef in effs.items():
        if ef.get("lineup_id") not in lus:
            errors.append(f"Effect {eid} references missing lineup_id {ef.get('lineup_id')}")

    if size_mb > 15.0:
        warnings.append(f"Normalized DB size {size_mb:.2f} MB exceeds 15 MB soft target")

    report = {
        "valid": len(errors) == 0,
        "schema_version": db.get("schema_version"),
        "db_size_mb": round(size_mb, 2),
        "counts": {
            "lineups": len(lus),
            "combos": len(combos),
            "instas": len(instas),
            "relations": len(rels),
            "utility_effects": len(effs),
        },
        "error_count": len(errors),
        "warning_count": len(warnings),
        "errors": errors[:50],
        "warnings": warnings[:50],
    }
    (SAVE / "validation_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    sys.exit(0 if len(errors) == 0 else 1)


if __name__ == "__main__":
    main()
