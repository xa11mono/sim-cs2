"""Exact diagnosis of all 1083 lineups, all conflict causes across all tables,
and breakdown of the 1143 extra cards + 378 RSC videoMarkers in raw_only.
"""
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

OUT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
SAVE = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")


def dist2d(a, b):
    return math.hypot(float(a["x"]) - float(b["x"]), float(a["y"]) - float(b["y"]))


def main():
    prog = json.loads((OUT / "progress.json").read_text(encoding="utf-8"))
    resp = prog["responses"]
    combos = json.loads((OUT / "combos.json").read_text(encoding="utf-8"))
    instas = json.loads((OUT / "instas.json").read_text(encoding="utf-8"))
    effects = json.loads((OUT / "utility_effects.json").read_text(encoding="utf-8"))
    rels = json.loads((OUT / "relations.json").read_text(encoding="utf-8"))
    db = json.loads((OUT / "database.json").read_text(encoding="utf-8"))
    sources_meta = db.get("sources", {})
    del db
    lineups = json.loads((OUT / "lineups.json").read_text(encoding="utf-8"))

    # --- A. 1083 LINEUPS FULL STATS ---
    lu_summary = {
        "total": len(lineups),
        "by_map": Counter(),
        "by_side": Counter(),
        "by_family": Counter(),
        "by_subtype": Counter(),
        "molotov_incendiary_matrix": Counter(),
        "by_technique": Counter(),
        "mechanics_combos": Counter(),
        "fields_non_null": Counter(),
        "missing_reasons": Counter(),
        "angle_ranges": {"pitch_min": 999, "pitch_max": -999, "yaw_min": 999, "yaw_max": -999},
        "setup_vs_origin_dist": {"exact_0": 0, "lt_5u": 0, "5_to_50u": 0, "gt_50u": 0, "gt_200u": 0, "examples_gt_50u": []},
        "bounce_path": {"present": 0, "empty": 0, "min_len": 999, "max_len": 0},
    }

    provider_ids = set()
    for k, rec in lineups.items():
        f = rec.get("fields", {})
        mr = rec.get("missing_reasons", {})
        mp = (rec.get("maps") or ["?"])[0]
        sd = f.get("side")
        fm = f.get("family")
        tech = f.get("technique")
        mech = f.get("mechanics")
        if f.get("provider_id"):
            provider_ids.add(f["provider_id"])

        lu_summary["by_map"][str(mp)] += 1
        lu_summary["by_side"][str(sd)] += 1
        lu_summary["by_family"][str(fm)] += 1
        lu_summary["by_technique"][str(tech)] += 1
        if isinstance(mech, dict):
            lu_summary["mechanics_combos"][f"stance={mech.get('stance')}|move={mech.get('movement')}|str={mech.get('throwStrength')}|jump={mech.get('jumpThrow')}"] += 1
        for fk, fv in f.items():
            if fv is not None:
                lu_summary["fields_non_null"][fk] += 1
        for mk, mv in mr.items():
            lu_summary["missing_reasons"][f"{mk}:{mv}"] += 1

        # Subtype across observations
        subs = set()
        for sid, lm in rec.get("observations", {}).items():
            for loc, val in lm.items():
                if isinstance(val, dict):
                    s = val.get("canonicalPhysicalSubtype") or (val.get("provider_payload") or {}).get("canonicalPhysicalSubtype")
                    if s:
                        subs.add(s)
        sub_s = ",".join(sorted(subs)) or "none"
        lu_summary["by_subtype"][sub_s] += 1
        if fm in ("molotov", "incendiary") or "molotov" in sub_s or "incendiary" in sub_s:
            lu_summary["molotov_incendiary_matrix"][f"map={mp}|side={sd}|family={fm}|subtype={sub_s}"] += 1

        ang = f.get("aim_angles")
        if isinstance(ang, dict):
            p, y = ang.get("pitch"), ang.get("yaw")
            if p is not None:
                lu_summary["angle_ranges"]["pitch_min"] = min(lu_summary["angle_ranges"]["pitch_min"], p)
                lu_summary["angle_ranges"]["pitch_max"] = max(lu_summary["angle_ranges"]["pitch_max"], p)
            if y is not None:
                lu_summary["angle_ranges"]["yaw_min"] = min(lu_summary["angle_ranges"]["yaw_min"], y)
                lu_summary["angle_ranges"]["yaw_max"] = max(lu_summary["angle_ranges"]["yaw_max"], y)

        wo = f.get("world_origin_xyz")
        sw = f.get("setup_world_xyz")
        if isinstance(wo, dict) and isinstance(sw, dict):
            d = math.sqrt((wo["x"]-sw["x"])**2 + (wo["y"]-sw["y"])**2 + (wo["z"]-sw["z"])**2)
            if d == 0:
                lu_summary["setup_vs_origin_dist"]["exact_0"] += 1
            elif d < 5:
                lu_summary["setup_vs_origin_dist"]["lt_5u"] += 1
            elif d <= 50:
                lu_summary["setup_vs_origin_dist"]["5_to_50u"] += 1
            elif d <= 200:
                lu_summary["setup_vs_origin_dist"]["gt_50u"] += 1
            else:
                lu_summary["setup_vs_origin_dist"]["gt_200u"] += 1
            if d > 50 and len(lu_summary["setup_vs_origin_dist"]["examples_gt_50u"]) < 6:
                lu_summary["setup_vs_origin_dist"]["examples_gt_50u"].append((k, mp, tech, round(d, 1), wo, sw))

        bp = f.get("bounce_path")
        if isinstance(bp, list) and bp:
            lu_summary["bounce_path"]["present"] += 1
            lu_summary["bounce_path"]["min_len"] = min(lu_summary["bounce_path"]["min_len"], len(bp))
            lu_summary["bounce_path"]["max_len"] = max(lu_summary["bounce_path"]["max_len"], len(bp))
        else:
            lu_summary["bounce_path"]["empty"] += 1

    # --- B. DIAGNOSE RADAR, STATS, TIMING CONFLICTS IN LINEUPS ---
    radar_diag = {rk: Counter() for rk in ("origin_radar", "destination_radar", "stand_radar")}
    radar_max_diff = {rk: 0.0 for rk in ("origin_radar", "destination_radar", "stand_radar")}
    stats_conflict_causes = Counter()
    clock_diff_buckets = Counter()
    lineup_obs_contexts = Counter()

    for k, rec in lineups.items():
        mr = rec.get("missing_reasons", {})
        obs = rec.get("observations", {})

        # Inspect radar diffs across observations
        for rk in ("origin_radar", "destination_radar", "stand_radar"):
            if mr.get(rk) != "conflicting_observations":
                continue
            pts = []
            for sid, lm in obs.items():
                for loc, val in lm.items():
                    if not isinstance(val, dict):
                        continue
                    pt = val.get(rk)
                    if not pt and isinstance(val.get("positions"), dict):
                        pos_k = {"origin_radar": "origin", "destination_radar": "destination", "stand_radar": "stand"}[rk]
                        pt = val["positions"].get(pos_k)
                    if isinstance(pt, dict) and pt.get("x") is not None and pt.get("y") is not None:
                        pts.append((float(pt["x"]), float(pt["y"])))
            if len(pts) >= 2:
                max_d = max(dist2d({"x": a[0], "y": a[1]}, {"x": b[0], "y": b[1]}) for a in pts for b in pts)
                radar_max_diff[rk] = max(radar_max_diff[rk], round(max_d, 3))
                if max_d < 0.001:
                    radar_diag[rk]["exact_match_diff_z_or_key"] += 1
                elif max_d <= 0.15:
                    radar_diag[rk]["rounding_<=0.15px"] += 1
                elif max_d <= 1.0:
                    radar_diag[rk]["rounding_<=1.0px"] += 1
                elif max_d <= 5.0:
                    radar_diag[rk]["minor_<=5px"] += 1
                else:
                    radar_diag[rk]["major_>5px"] += 1
            else:
                radar_diag[rk][f"pts={len(pts)}"] += 1

        # Inspect usage / metrics / evidence / clock conflicts
        # Inspect source urls or timeframe/chips inside obs
        usages = []
        clocks = []
        src_urls = set()
        for sid, lm in obs.items():
            sm = sources_meta.get(sid, {})
            u = sm.get("url") or (resp.get(sid, {}) or {}).get("url") or sm.get("name") or ""
            for loc, val in lm.items():
                if not isinstance(val, dict):
                    continue
                if "usage" in val and isinstance(val["usage"], dict):
                    usages.append((val.get("usage3m"), val.get("analysedRounds"), val.get("roundsThrownIn"), val.get("mapRounds3m"), val["usage"], sid[:8]))
                if isinstance(val.get("usualClockSeconds"), dict):
                    clocks.append(val["usualClockSeconds"])
                ev = val.get("evidence")
                if isinstance(ev, dict):
                    lineup_obs_contexts[f"ev_keys:{','.join(sorted(ev.keys())[:6])}"] += 1

        if mr.get("usage") == "conflicting_observations" or mr.get("metrics") == "conflicting_observations":
            ar_vals = set(u[1] for u in usages if u[1] is not None)
            rt_vals = set(u[2] for u in usages if u[2] is not None)
            u3_vals = set(u[0] for u in usages if u[0] is not None)
            if len(ar_vals) > 1:
                stats_conflict_causes["different_analysedRounds_filters"] += 1
            elif len(rt_vals) > 1 or len(u3_vals) > 1:
                stats_conflict_causes["different_roundsThrownIn_or_usage3m_snapshots"] += 1
            else:
                stats_conflict_causes["other_usage_metrics_diff"] += 1

        if mr.get("usualClockSeconds") == "conflicting_observations" and len(clocks) >= 2:
            # Check median/mean spread
            meds = [c.get("median") for c in clocks if isinstance(c.get("median"), (int, float))]
            if len(meds) >= 2:
                sp = max(meds) - min(meds)
                if sp <= 0.5: clock_diff_buckets["<=0.5s"] += 1
                elif sp <= 2.0: clock_diff_buckets["0.5-2.0s"] += 1
                elif sp <= 5.0: clock_diff_buckets["2.0-5.0s"] += 1
                else: clock_diff_buckets[">5.0s"] += 1

    del lineups

    # --- C. COMBOS CONFLICTS DIAGNOSTICS ---
    combo_conflict_causes = defaultdict(Counter)
    for k, rec in combos.items():
        mr = rec.get("missing_reasons", {})
        obs_vals = []
        for sid, lm in rec.get("observations", {}).items():
            for loc, val in lm.items():
                if isinstance(val, dict):
                    obs_vals.append(val)
        if mr.get("slots") == "conflicting_observations":
            # Compare slotKeys sets vs slot details (fromPrevious / variants / positions)
            sk_sets = set(tuple(s.get("slotKey") for s in (v.get("slots") or [])) for v in obs_vals if v.get("slots"))
            lu_sets = set(tuple(s.get("lineup") for s in (v.get("slots") or [])) for v in obs_vals if v.get("slots"))
            if len(sk_sets) == 1 and len(lu_sets) == 1:
                combo_conflict_causes["slots"]["same_composition_diff_metrics_or_variants"] += 1
            else:
                combo_conflict_causes["slots"]["different_composition_or_order"] += 1
        if mr.get("roles") == "conflicting_observations":
            grp_sets = set(json.dumps([g.get("slots") for g in (v.get("roles") or {}).get("groups", [])]) for v in obs_vals if isinstance(v.get("roles"), dict))
            if len(grp_sets) <= 1:
                combo_conflict_causes["roles"]["same_slot_groups_diff_share_or_rounds"] += 1
            else:
                combo_conflict_causes["roles"]["different_role_groupings_alt_executions"] += 1
        if mr.get("rounds") == "conflicting_observations":
            rds = set(v.get("rounds") for v in obs_vals if v.get("rounds") is not None)
            all_rds = set((v.get("allTime") or {}).get("rounds") for v in obs_vals if isinstance(v.get("allTime"), dict))
            if len(all_rds) == 1 and len(rds) > 1:
                combo_conflict_causes["rounds"]["window_3m_vs_allTime_or_filter"] += 1
            else:
                combo_conflict_causes["rounds"]["multiple_snapshot_counts"] += 1

    # --- D. INSTAS CONFLICTS DIAGNOSTICS ---
    insta_conflict_causes = Counter()
    for k, rec in instas.items():
        mr = rec.get("missing_reasons", {})
        if mr.get("usage_by_spawn") == "conflicting_observations":
            vals = []
            for sid, lm in rec.get("observations", {}).items():
                for loc, val in lm.items():
                    if isinstance(val, dict) and val.get("usage_by_spawn"):
                        vals.append(val["usage_by_spawn"])
            elig = set(v.get("eligible") for v in vals)
            if len(elig) > 1:
                insta_conflict_causes["different_eligible_totals_timeframe_or_filter"] += 1
            else:
                insta_conflict_causes["same_eligible_other_diff"] += 1

    # --- D2. UTILITY EFFECTS CONFLICTS DIAGNOSTICS ---
    effects_conflict_causes = defaultdict(Counter)
    for k, rec in effects.items():
        mr = rec.get("missing_reasons", {})
        obs_vals = []
        for sid, lm in rec.get("observations", {}).items():
            for loc, val in lm.items():
                if isinstance(val, dict):
                    obs_vals.append(val)
        if mr.get("geometry") == "conflicting_observations":
            pts = []
            extra_diffs = set()
            for v in obs_vals:
                g = v.get("geometry")
                if isinstance(g, dict):
                    pts.append(json.dumps({"pos": g.get("position") or g.get("center"), "radius": g.get("radius")}, sort_keys=True))
                    extra_diffs.add(json.dumps(g, sort_keys=True))
            if len(set(pts)) <= 1:
                effects_conflict_causes["geometry"]["same_pos_radius_diff_subfields"] += 1
            else:
                effects_conflict_causes["geometry"]["different_pos_or_radius_or_shape"] += 1
        if mr.get("metrics") == "conflicting_observations":
            win_sets = set()
            for v in obs_vals:
                m = v.get("metrics")
                if isinstance(m, dict):
                    win_sets.add((m.get("rounds"), m.get("throws"), m.get("sampleSize"), m.get("window"), m.get("timeframe")))
            if len(win_sets) > 1:
                effects_conflict_causes["metrics"]["different_window_or_sample_size"] += 1
            else:
                effects_conflict_causes["metrics"]["other_metric_diff"] += 1

    # --- E. EXTRA CARDS IN RAW_ONLY (1143) & RSC VIDEOMARKERS COVERAGE ---
    inbox = OUT / "browser-inbox"
    extra_by_map = Counter()
    extra_with_world = Counter()
    extra_sample_mirage_ancient = []
    rsc_video_known = set()
    rsc_video_unknown = set()
    raw_plans_summary = {"files": 0, "by_map": Counter(), "by_side": Counter(), "with_examples": 0}
    raw_heats_summary = {"files": 0, "by_map": Counter()}
    raw_series_ids = set()

    seen_extra = set()
    for h, meta in resp.items():
        if not isinstance(meta, dict) or meta.get("status") != "raw_only":
            continue
        url = meta.get("url") or ""
        if meta.get("kind") == "rsc":
            rf = inbox / f"{h}.rsc"
            if rf.exists():
                txt = rf.read_text(encoding="utf-8", errors="ignore")
                if "videoMarkers" in txt or "videoInput" in txt:
                    for m_id in re.findall(r'"lineupId":"([a-f0-9]+)"', txt):
                        if m_id in provider_ids:
                            rsc_video_known.add(m_id)
                        else:
                            rsc_video_unknown.add(m_id)
            continue
        jf = inbox / f"{h}.json"
        if not jf.exists():
            continue
        doc = json.loads(jf.read_bytes())
        data = doc.get("data")
        if not isinstance(data, dict):
            continue
        if any(x in data for x in ("plans", "lanes", "plants", "example")):
            raw_plans_summary["files"] += 1
            mp_u = "ancient" if "ancient" in url else ("mirage" if "mirage" in url else "other")
            sd_u = "ct" if "/ct" in url or "side=ct" in url else ("t" if "/t" in url or "side=t" in url else "unknown")
            raw_plans_summary["by_map"][mp_u] += 1
            raw_plans_summary["by_side"][sd_u] += 1
            if "example" in data and data["example"]:
                raw_plans_summary["with_examples"] += 1
        if "cells" in data and ("blinds" in data or "throws" in data or "max" in data):
            raw_heats_summary["files"] += 1
            mp_u = "ancient" if "ancient" in url else ("mirage" if "mirage" in url else "other")
            raw_heats_summary["by_map"][mp_u] += 1
        for lst_name in ("related", "thrownWith", "items"):
            lst = data.get(lst_name)
            if not isinstance(lst, list):
                continue
            for it in lst:
                if isinstance(it, dict) and it.get("seriesId"):
                    raw_series_ids.add(it["seriesId"])
                card = it.get("card") if isinstance(it, dict) and "card" in it else it
                if isinstance(card, dict) and card.get("lineupId"):
                    lid = card["lineupId"]
                    if lid in provider_ids or lid in seen_extra:
                        continue
                    seen_extra.add(lid)
                    path = card.get("path") or card.get("canonicalPath") or ""
                    mp = card.get("canonicalMapKey") or card.get("mapSlug") or (path.strip("/").split("/")[0] if "/" in path else "unknown")
                    extra_by_map[str(mp)] += 1
                    has_w = bool(card.get("worldOrigin") or card.get("world_origin_xyz") or card.get("aimAngles") or card.get("aim_angles"))
                    if has_w:
                        extra_with_world[str(mp)] += 1
                    if "mirage" in str(mp).lower() or "ancient" in str(mp).lower():
                        if len(extra_sample_mirage_ancient) < 5:
                            extra_sample_mirage_ancient.append(card)

    res = {
        "lineups_summary": {k: (dict(v) if isinstance(v, Counter) else v) for k, v in lu_summary.items()},
        "radar_conflict_causes": {k: dict(v) for k, v in radar_diag.items()},
        "radar_max_diff_px": radar_max_diff,
        "stats_conflict_causes": dict(stats_conflict_causes),
        "clock_conflict_spreads": dict(clock_diff_buckets),
        "combo_conflict_causes": {k: dict(v) for k, v in combo_conflict_causes.items()},
        "insta_conflict_causes": dict(insta_conflict_causes),
        "effects_conflict_causes": {k: dict(v) for k, v in effects_conflict_causes.items()},
        "extra_cards_total": len(seen_extra),
        "extra_cards_by_map": dict(extra_by_map),
        "extra_cards_with_world_by_map": dict(extra_with_world),
        "extra_mirage_ancient_samples": extra_sample_mirage_ancient,
        "rsc_video_known_lids": len(rsc_video_known),
        "rsc_video_unknown_lids": len(rsc_video_unknown),
        "raw_plans_summary": {k: (dict(v) if isinstance(v, Counter) else v) for k, v in raw_plans_summary.items()},
        "raw_heats_summary": {k: (dict(v) if isinstance(v, Counter) else v) for k, v in raw_heats_summary.items()},
        "raw_series_ids_count": len(raw_series_ids),
    }
    (SAVE / "audit_conflicts_exact.json").write_text(json.dumps(res, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Saved", SAVE / "audit_conflicts_exact.json")
    print(json.dumps({
        "by_map": res["lineups_summary"]["by_map"],
        "by_side": res["lineups_summary"]["by_side"],
        "by_family": res["lineups_summary"]["by_family"],
        "molotov_incendiary_matrix": res["lineups_summary"]["molotov_incendiary_matrix"],
        "by_technique": res["lineups_summary"]["by_technique"],
        "mechanics_combos": res["lineups_summary"]["mechanics_combos"],
        "setup_vs_origin": {k: v for k, v in res["lineups_summary"]["setup_vs_origin_dist"].items() if k != "examples_gt_50u"},
        "bounce_path": res["lineups_summary"]["bounce_path"],
        "fields_non_null": res["lineups_summary"]["fields_non_null"],
        "missing_reasons": res["lineups_summary"]["missing_reasons"],
        "radar_conflict_causes": res["radar_conflict_causes"],
        "radar_max_diff_px": res["radar_max_diff_px"],
        "stats_conflict_causes": res["stats_conflict_causes"],
        "clock_conflict_spreads": res["clock_conflict_spreads"],
        "combo_conflict_causes": res["combo_conflict_causes"],
        "insta_conflict_causes": res["insta_conflict_causes"],
        "effects_conflict_causes": res["effects_conflict_causes"],
        "extra_cards_by_map": res["extra_cards_by_map"],
        "extra_cards_with_world_by_map": res["extra_cards_with_world_by_map"],
        "rsc_video_known_lids": res["rsc_video_known_lids"],
        "rsc_video_unknown_lids": res["rsc_video_unknown_lids"],
        "raw_plans_summary": res["raw_plans_summary"],
        "raw_heats_summary": res["raw_heats_summary"],
        "raw_series_ids_count": res["raw_series_ids_count"],
    }, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
