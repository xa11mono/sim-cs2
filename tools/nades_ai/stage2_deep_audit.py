"""Stage 2 Step 1 & 2 Audit:
- Coordinate & Z-height verification, pitch/yaw orientation check
- Setup vs release divergence up to 885.33 px
- All 40 potentially_incompatible lineups
- All 7 Instas >15 px from sim-cs2 spawnSpots
- 372 videoInput/videoMarkers vs 711 without them
- Deep check of 3 cross-side fire grenade cases
"""
import json
import math
from collections import Counter, defaultdict
from pathlib import Path

OUT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
SIM = Path(r"C:\Projects\sim-cs2-v647a")
SAVE = SIM / "data" / "nades_ai"


def main():
    db = json.loads((SAVE / "database.normalized.json").read_text(encoding="utf-8"))
    mp_data = json.loads((SAVE / "lineup_mapping.json").read_text(encoding="utf-8"))
    raw_lus = json.loads((OUT / "lineups.json").read_text(encoding="utf-8"))
    lus = db["lineups"]
    instas = db["instas"]

    # 1. Setup vs Release divergence breakdown
    runup_by_tech = defaultdict(list)
    max_runup_cases = []
    for lid, lu in lus.items():
        d = lu["runup_sim_px"]
        runup_by_tech[lu["technique"]].append(d)
        if d > 150:
            max_runup_cases.append((d, lid, lu["map"], lu["side"], lu["technique"], lu["origin_callout"], lu["destination_callout"], bool(lu.get("video_timing"))))
    max_runup_cases.sort(reverse=True)
    runup_summary = {
        tech: {
            "count": len(ds),
            "gt_1px": sum(1 for x in ds if x > 1.0),
            "gt_15px": sum(1 for x in ds if x > 15.0),
            "gt_200px": sum(1 for x in ds if x > 200.0),
            "median_px": round(sorted(ds)[len(ds) // 2], 2),
            "max_px": round(max(ds), 2),
        }
        for tech, ds in sorted(runup_by_tech.items())
    }

    # 2. All 40 potentially_incompatible lineups
    incompat_items = [x for x in mp_data["items"] if x["category"] == "potentially_incompatible"]
    incompat_detailed = []
    incompat_reasons = Counter()
    for it in incompat_items:
        lu = lus[it["nades_ai_id"]]
        for fl in it["compatibility_flags"]:
            incompat_reasons[fl] += 1
        incompat_detailed.append({
            "id": it["nades_ai_id"],
            "map": lu["map"],
            "side": lu["side"],
            "type": lu["grenade_type"],
            "technique": lu["technique"],
            "origin": lu["origin_callout"],
            "dest": lu["destination_callout"],
            "runup_px": lu["runup_sim_px"],
            "has_video": bool(lu.get("video_timing")),
            "has_bounce": bool(lu.get("bounce_path_sim")),
            "flags": it["compatibility_flags"],
        })

    # 3. 7 Instas > 15 px from sim-cs2 spawnSpots
    sim_spawns = {}
    for m in ("mirage", "ancient"):
        mj = json.loads((SIM / "data" / "maps" / m / "map.json").read_text(encoding="utf-8"))
        sim_spawns[m] = mj["spawnSpots"]
    far_instas = []
    for iid, inst in instas.items():
        if inst["nearest_sim_spawn_dist_px"] > 15.0:
            lu = lus[inst["lineup_id"]]
            far_instas.append({
                "insta_id": iid,
                "lineup_id": inst["lineup_id"],
                "map": inst["map"],
                "side": inst["side"],
                "spawn_index_nades_ai": inst["spawn_index_nades_ai"],
                "nearest_sim_idx": inst["nearest_sim_spawn_idx"],
                "nearest_sim_dist_px": inst["nearest_sim_spawn_dist_px"],
                "second_sim_dist_px": inst["second_sim_spawn_dist_px"],
                "spawn_sim_radar": inst["spawn_sim_radar"],
                "spawn_world_xyz": inst["spawn_world_xyz"],
                "technique": inst["technique"],
                "dest": lu["destination_callout"],
                "usage": inst.get("usage_by_spawn_canonical"),
            })

    # 4. Yaw/Pitch convention check vs vector (dest - release)
    ang_checks = {"yaw_diff_lt_25deg": 0, "yaw_diff_examples_gt_60deg": [], "pitch_min": 999, "pitch_max": -999}
    for lid, lu in lus.items():
        p, y = lu["aim_angles"]["pitch"], lu["aim_angles"]["yaw"]
        ang_checks["pitch_min"] = min(ang_checks["pitch_min"], p)
        ang_checks["pitch_max"] = max(ang_checks["pitch_max"], p)
        rw = lu["release_world_xyz"] or lu["setup_world_xyz"]
        dw = lu["destination_world_xyz"]
        if rw and dw:
            vec_yaw = math.degrees(math.atan2(dw["y"] - rw["y"], dw["x"] - rw["x"]))
            dyaw = abs((y - vec_yaw + 180) % 360 - 180)
            if dyaw < 25:
                ang_checks["yaw_diff_lt_25deg"] += 1
            elif dyaw > 60 and len(ang_checks["yaw_diff_examples_gt_60deg"]) < 5:
                ang_checks["yaw_diff_examples_gt_60deg"].append((lid, round(y, 1), round(vec_yaw, 1), round(dyaw, 1), lu["origin_callout"], lu["destination_callout"]))

    # 5. Technique split: 372 with video vs 711 without video
    tech_372 = Counter()
    tech_711 = Counter()
    hold_keys_372 = Counter()
    hold_missing_input_in_372 = 0
    for lid, lu in lus.items():
        vt = lu.get("video_timing")
        tkey = f"{lu['technique']}|{lu['mechanics']['movement']}|jump={lu['mechanics']['jump_throw']}|str={lu['mechanics']['throw_strength']}|stance={lu['mechanics']['stance']}"
        if vt:
            tech_372[tkey] += 1
            vi = vt.get("video_input") or {}
            holds = vi.get("holds") or []
            if not holds:
                hold_missing_input_in_372 += 1
            for h in holds:
                hold_keys_372[h.get("key")] += 1
        else:
            tech_711[tkey] += 1

    # 6. Deep check on 3 cross-side fire grenade cases
    cross_ids = [
        "nai:mirage:ct:molotov:6ac6dd20fd62fa3edd25e426",
        "nai:mirage:both:molotov:6a9f36785473d2c665af54e5",
        "nai:mirage:t:incendiary:6af27f8fb504d70e7575d72d",
    ]
    cross_details = []
    for cid in cross_ids:
        lu = lus[cid]
        raw_rec = raw_lus[lu["source_key"]]
        obs_info = []
        for sid, lm in raw_rec["observations"].items():
            for loc, v in lm.items():
                if isinstance(v, dict):
                    pp = v.get("provider_payload") or {}
                    obs_info.append({
                        "title": v.get("title"),
                        "side": v.get("side"),
                        "family": v.get("family"),
                        "publicFamily": pp.get("publicFamily"),
                        "canonicalPhysicalSubtype": v.get("canonicalPhysicalSubtype") or pp.get("canonicalPhysicalSubtype"),
                        "usage": v.get("usage"),
                        "metrics_usage": (v.get("metrics") or {}).get("usage"),
                        "roundsThrownIn": v.get("roundsThrownIn"),
                        "evidence": v.get("evidence"),
                        "path": v.get("path") or pp.get("canonicalPath"),
                    })
        cross_details.append({"id": cid, "lu_side": lu["side"], "lu_gtype": lu["grenade_type"], "obs": obs_info})

    out = {
        "runup_summary_by_technique": runup_summary,
        "top_10_runups": max_runup_cases[:10],
        "incompat_40_reasons": dict(incompat_reasons),
        "incompat_40_list": incompat_detailed,
        "far_7_instas": far_instas,
        "angle_convention_check": ang_checks,
        "video_372_summary": {
            "total": sum(tech_372.values()),
            "missing_holds_only_markers": hold_missing_input_in_372,
            "hold_keys_counts": dict(hold_keys_372),
            "by_technique_top": dict(tech_372.most_common(15)),
        },
        "no_video_711_summary": {
            "total": sum(tech_711.values()),
            "stationary_reproducible_count": sum(v for k, v in tech_711.items() if "|none|" in k),
            "moving_without_holds_count": sum(v for k, v in tech_711.items() if "|none|" not in k),
            "by_technique_top": dict(tech_711.most_common(15)),
        },
        "cross_side_fire_3_details": cross_details,
    }
    (SAVE / "stage2_audit_coords_tech.json").write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({
        "runup_summary_by_technique": runup_summary,
        "incompat_40_count": len(incompat_detailed),
        "incompat_40_reasons": dict(incompat_reasons),
        "far_7_instas_count": len(far_instas),
        "far_7_instas": [(x["insta_id"], x["map"], x["side"], x["spawn_index_nades_ai"], x["nearest_sim_idx"], x["nearest_sim_dist_px"], x["technique"], x["dest"]) for x in far_instas],
        "angle_convention_check": ang_checks,
        "video_372_summary": out["video_372_summary"],
        "no_video_711_summary": out["no_video_711_summary"],
    }, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
