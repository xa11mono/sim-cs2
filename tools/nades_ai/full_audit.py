"""Complete audit of structured output (lineups, combos, instas, relations, utility_effects, errors)
AND extraction inventory from all 4185 raw_only responses (1200 JSON + 2985 RSC).
Read-only against NadesImporter-v043; writes reports to C:\\Projects\\sim-cs2-v647a\\data\\nades_ai\\.
"""
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

OUT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
SAVE = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")
SAVE.mkdir(parents=True, exist_ok=True)


def extract_rsc_json_fragments(txt: str):
    """Safely locate balanced JSON objects containing key fields inside Next.js RSC stream text."""
    results = []
    # Find lineup objects or detail blocks starting near "\"lineupId\"" or "\"videoMarkers\""
    for marker in ('"videoMarkers":', '"lineupId":'):
        pos = 0
        while True:
            idx = txt.find(marker, pos)
            if idx == -1:
                break
            pos = idx + len(marker)
            # Walk backward to enclosing '{' cleanly (bounded)
            start = idx
            depth = 0
            in_str = False
            esc = False
            # Simple heuristic: scan backward up to 4000 chars for matching '{'
            # Better: look backward for ',{' or ':{' or '\n' prefix with '{'
            cand_starts = [m.start() for m in re.finditer(r'\{', txt[max(0, idx - 6000):idx])]
            base = max(0, idx - 6000)
            for s_rel in reversed(cand_starts):
                s = base + s_rel
                chunk = txt[s:min(len(txt), s + 30000)]
                try:
                    obj, _ = json.JSONDecoder().raw_decode(chunk)
                    if isinstance(obj, dict) and ("lineupId" in obj or "videoMarkers" in obj):
                        results.append(obj)
                        break
                except Exception:
                    continue
    return results


def audit_structured():
    print("Loading combos, instas, relations, utility_effects, errors...")
    combos = json.loads((OUT / "combos.json").read_text(encoding="utf-8"))
    instas = json.loads((OUT / "instas.json").read_text(encoding="utf-8"))
    rels = json.loads((OUT / "relations.json").read_text(encoding="utf-8"))
    effects = json.loads((OUT / "utility_effects.json").read_text(encoding="utf-8"))
    errs = json.loads((OUT / "errors.json").read_text(encoding="utf-8"))

    # Inspect missing/conflicts in errors.json
    conflict_counts = defaultdict(Counter)  # table -> field -> reason -> count
    conflict_by_table = Counter()
    for m in errs.get("missing", []):
        tbl = m.get("table", "unknown")
        conflict_by_table[tbl] += 1
        for fk, rv in (m.get("fields") or {}).items():
            conflict_counts[tbl][f"{fk}:{rv}"] += 1

    # Load lineups.json (332 MB) - note: check top structure first, extract resolved summary per lineup
    print("Loading lineups.json (332 MB)...")
    lineups = json.loads((OUT / "lineups.json").read_text(encoding="utf-8"))
    print(f"Loaded lineups: {type(lineups).__name__}, count={len(lineups)}")

    lu_stats = {
        "total": len(lineups),
        "by_map": Counter(),
        "by_side": Counter(),
        "by_family": Counter(),
        "by_subtype": Counter(),
        "by_technique": Counter(),
        "field_presence": Counter(),
        "obs_source_kinds": Counter(),
        "coord_issues": [],
        "angle_issues": [],
        "conflict_examples": defaultdict(list),
    }

    # Detailed check on every lineup's resolved fields AND its observations
    lineup_ids_bare = set()
    lineup_paths = {}
    multi_obs_conflicts = defaultdict(Counter)

    for k, rec in lineups.items():
        res = rec.get("resolved", {})
        mp = res.get("map")
        sd = res.get("side")
        fm = res.get("family")
        sub = res.get("canonicalPhysicalSubtype") or res.get("subtype") or (res.get("resolved_meta") or {}).get("subtype")
        tech = res.get("technique")
        lu_stats["by_map"][str(mp)] += 1
        lu_stats["by_side"][str(sd)] += 1
        lu_stats["by_family"][str(fm)] += 1
        lu_stats["by_subtype"][str(sub)] += 1
        lu_stats["by_technique"][str(tech)] += 1

        if res.get("provider_id"):
            lineup_ids_bare.add(res["provider_id"])
        if res.get("path"):
            lineup_paths[res["path"]] = k

        for fk, fv in res.items():
            if fv is not None and fv != [] and fv != {}:
                lu_stats["field_presence"][fk] += 1

        # Coordinate & angle checks
        wo = res.get("world_origin_xyz")
        sw = res.get("setup_world_xyz")
        ang = res.get("aim_angles")
        bp = res.get("bounce_path")
        if isinstance(ang, dict):
            p, y = ang.get("pitch"), ang.get("yaw")
            if p is None or y is None or not (-90 <= p <= 90) or not (-360 <= y <= 360):
                lu_stats["angle_issues"].append((k, ang))
        if isinstance(wo, dict) and isinstance(sw, dict):
            dx = (wo.get("x", 0) or 0) - (sw.get("x", 0) or 0)
            dy = (wo.get("y", 0) or 0) - (sw.get("y", 0) or 0)
            dz = (wo.get("z", 0) or 0) - (sw.get("z", 0) or 0)
            dist = (dx*dx + dy*dy + dz*dz) ** 0.5
            if dist > 450:
                lu_stats["coord_issues"].append((k, "origin_setup_far", round(dist, 1)))

        # Check raw observations inside rec["observations"] to diagnose WHY conflicts occur
        obs_dict = rec.get("observations", {})
        field_vals = defaultdict(list)  # field -> list of (source_id, val, context)
        for src_id, loc_map in obs_dict.items():
            for loc, val in loc_map.items():
                if not isinstance(val, dict):
                    continue
                for fk in ("usage", "metrics", "evidence", "origin_radar", "destination_radar", "stand_radar", "aim_radar", "usualClockSeconds", "setup_world_xyz", "world_origin_xyz", "aim_angles", "commonness", "family", "canonicalPhysicalSubtype", "videoMarkers", "videoInput", "bounce_path"):
                    if fk in val and val[fk] is not None:
                        field_vals[fk].append((src_id, loc, val[fk], val.get("filter") or val.get("timeframe") or val.get("window")))

        for fk, items in field_vals.items():
            # compare JSON canonical forms
            uniq = set(json.dumps(x[2], sort_keys=True) for x in items)
            if len(uniq) > 1:
                multi_obs_conflicts["lineups"][fk] += 1
                if len(lu_stats["conflict_examples"][f"lineups:{fk}"]) < 4:
                    lu_stats["conflict_examples"][f"lineups:{fk}"].append({
                        "id": k,
                        "samples": [{"src": x[0][:10], "loc": x[1], "ctx": x[3], "val": _short(x[2])} for x in items[:5]]
                    })

    # Also check combos, instas observations conflicts & distribution
    combo_stats = {"total": len(combos), "by_map": Counter(), "by_side": Counter(), "field_presence": Counter()}
    for k, rec in combos.items():
        res = rec.get("resolved", {})
        combo_stats["by_map"][str(res.get("map"))] += 1
        combo_stats["by_side"][str(res.get("side"))] += 1
        for fk, fv in res.items():
            if fv is not None and fv != [] and fv != {}:
                combo_stats["field_presence"][fk] += 1
        obs_dict = rec.get("observations", {})
        field_vals = defaultdict(list)
        for src_id, loc_map in obs_dict.items():
            for loc, val in loc_map.items():
                if isinstance(val, dict):
                    for fk in ("slots", "roles", "breakdown", "rounds", "teams", "winShare", "usage", "timing", "title"):
                        if fk in val and val[fk] is not None:
                            field_vals[fk].append((src_id, loc, val[fk]))
        for fk, items in field_vals.items():
            if len(set(json.dumps(x[2], sort_keys=True) for x in items)) > 1:
                multi_obs_conflicts["combos"][fk] += 1
                if len(lu_stats["conflict_examples"][f"combos:{fk}"]) < 4:
                    lu_stats["conflict_examples"][f"combos:{fk}"].append({
                        "id": k,
                        "samples": [{"src": x[0][:10], "loc": x[1], "val": _short(x[2])} for x in items[:4]]
                    })

    insta_stats = {"total": len(instas), "by_map": Counter(), "by_side": Counter(), "field_presence": Counter()}
    for k, rec in instas.items():
        res = rec.get("resolved", {})
        insta_stats["by_map"][str(res.get("map"))] += 1
        insta_stats["by_side"][str(res.get("side"))] += 1
        for fk, fv in res.items():
            if fv is not None and fv != [] and fv != {}:
                insta_stats["field_presence"][fk] += 1

    rel_stats = {"total": len(rels), "kinds": Counter(), "dangling": 0}
    all_entities = set(lineups.keys()) | set(combos.keys()) | set(instas.keys())
    for k, rec in rels.items():
        res = rec.get("resolved", {})
        rel_stats["kinds"][str(res.get("kind"))] += 1
        if res.get("from") not in all_entities or res.get("to") not in all_entities:
            rel_stats["dangling"] += 1

    eff_stats = {"total": len(effects), "basis": Counter(), "with_geometry": 0, "with_metrics": 0}
    for k, rec in effects.items():
        res = rec.get("resolved", {})
        eff_stats["basis"][str(res.get("basis"))] += 1
        if res.get("geometry"): eff_stats["with_geometry"] += 1
        if res.get("metrics"): eff_stats["with_metrics"] += 1

    # Free lineups 332 MB before scanning raw_only
    del lineups

    # Now scan all 4185 raw_only files in browser-inbox for additional data
    print("Scanning all 4185 raw_only responses for additional lineups/combos/plans/heats/series/videoMarkers...")
    prog = json.loads((OUT / "progress.json").read_text(encoding="utf-8"))
    inbox = OUT / "browser-inbox"

    extra_lineups_in_raw = {}   # id -> sample card
    extra_combos_in_raw = {}
    plans_data = defaultdict(list)
    heats_ids = set()
    series_found = {}
    callouts_maps = {}
    rsc_video_markers = {}  # lineupId -> videoMarkers/videoInput/releaseCue
    rsc_lineup_cards = {}
    rsc_combo_ids = set()

    for h, meta in prog["responses"].items():
        if not isinstance(meta, dict) or meta.get("status") != "raw_only":
            continue
        jf = inbox / f"{h}.json"
        rf = inbox / f"{h}.rsc"
        if jf.exists():
            doc = json.loads(jf.read_bytes())
            data = doc.get("data")
            if not isinstance(data, dict):
                continue
            # 1) heats
            if "heats" in data and isinstance(data["heats"], dict):
                heats_ids.update(data["heats"].keys())
            # 2) plans/lanes/plants
            if "plans" in data and "subject" in data:
                subj = data["subject"]
                sid = f"{subj.get('canonicalMapKey')}:{subj.get('side')}:{subj.get('kind')}:{subj.get('id')}"
                plans_data[sid].append({
                    "hash": h,
                    "filter": data.get("filter"),
                    "roundsTotal": data.get("roundsTotal"),
                    "plans_count": len(data.get("plans") or []),
                    "lanes_count": len(data.get("lanes") or []),
                    "plants_count": len(data.get("plants") or []),
                    "has_example": bool(data.get("example")),
                })
            # 3) related/thrownWith cards
            if "related" in data or "thrownWith" in data:
                for lst_name in ("related", "thrownWith"):
                    for item in (data.get(lst_name) or []):
                        card = item.get("card") if isinstance(item, dict) and "card" in item else item
                        if not isinstance(card, dict):
                            continue
                        lid = card.get("lineupId")
                        if lid and lid not in lineup_ids_bare:
                            extra_lineups_in_raw[lid] = _short(card)
            # 4) cursor/items match series or lineup search
            if "items" in data and isinstance(data["items"], list):
                for it in data["items"]:
                    if isinstance(it, dict):
                        if it.get("seriesId"):
                            series_found[it["seriesId"]] = it
                        lid = it.get("lineupId")
                        if lid and lid not in lineup_ids_bare:
                            extra_lineups_in_raw[lid] = _short(it)
            # 5) callouts/labels
            if "labels" in data and data.get("mapSlug"):
                callouts_maps[data["mapSlug"]] = len(data["labels"])
        elif rf.exists():
            txt = rf.read_text(encoding="utf-8", errors="replace")
            if '"videoMarkers"' in txt or '"lineupId"' in txt:
                for obj in extract_rsc_json_fragments(txt):
                    lid = obj.get("lineupId")
                    if lid:
                        if lid not in lineup_ids_bare and lid not in extra_lineups_in_raw:
                            extra_lineups_in_raw[lid] = _short(obj)
                        if obj.get("videoMarkers") or obj.get("videoInput"):
                            rsc_video_markers[lid] = {
                                "videoMarkers": obj.get("videoMarkers"),
                                "videoInput": obj.get("videoInput"),
                                "releaseCue": obj.get("releaseCue"),
                            }
            for cid in re.findall(r'"comboId"\s*:\s*"([0-9a-f]{24})"', txt):
                rsc_combo_ids.add(cid)

    # Also check how many lineupIds in database.json or instas vs bare ids match
    report = {
        "lineups_audit": {
            "total": lu_stats["total"],
            "by_map": dict(lu_stats["by_map"]),
            "by_side": dict(lu_stats["by_side"]),
            "by_family": dict(lu_stats["by_family"]),
            "by_subtype": dict(lu_stats["by_subtype"]),
            "by_technique": dict(lu_stats["by_technique"]),
            "field_presence": dict(lu_stats["field_presence"]),
            "angle_issues_count": len(lu_stats["angle_issues"]),
            "coord_issues_count": len(lu_stats["coord_issues"]),
            "coord_issues_sample": lu_stats["coord_issues"][:10],
        },
        "combos_audit": {
            "total": combo_stats["total"],
            "by_map": dict(combo_stats["by_map"]),
            "by_side": dict(combo_stats["by_side"]),
            "field_presence": dict(combo_stats["field_presence"]),
        },
        "instas_audit": {
            "total": insta_stats["total"],
            "by_map": dict(insta_stats["by_map"]),
            "by_side": dict(insta_stats["by_side"]),
            "field_presence": dict(insta_stats["field_presence"]),
        },
        "relations_audit": {
            "total": rel_stats["total"],
            "kinds": dict(rel_stats["kinds"]),
            "dangling": rel_stats["dangling"],
        },
        "effects_audit": {
            "total": eff_stats["total"],
            "basis": dict(eff_stats["basis"]),
            "with_geometry": eff_stats["with_geometry"],
            "with_metrics": eff_stats["with_metrics"],
        },
        "errors_json_conflicts": {
            "table_counts": dict(conflict_by_table),
            "field_reasons": {t: dict(c) for t, c in conflict_counts.items()},
        },
        "multi_obs_conflicts": {t: dict(c) for t, c in multi_obs_conflicts.items()},
        "conflict_examples": dict(lu_stats["conflict_examples"]),
        "raw_only_extractions": {
            "extra_lineup_ids_count": len(extra_lineups_in_raw),
            "extra_lineup_ids_sample": list(extra_lineups_in_raw.items())[:5],
            "heats_unique_lineup_ids": len(heats_ids),
            "plans_unique_subjects": len(plans_data),
            "plans_total_files": sum(len(v) for v in plans_data.values()),
            "series_found_count": len(series_found),
            "callouts_maps": callouts_maps,
            "rsc_video_markers_lineups": len(rsc_video_markers),
            "rsc_combo_ids": len(rsc_combo_ids),
        },
    }
    (SAVE / "full_audit_report.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Saved", SAVE / "full_audit_report.json")
    print(json.dumps({
        "lineups_by_map": report["lineups_audit"]["by_map"],
        "lineups_by_family": report["lineups_audit"]["by_family"],
        "lineups_by_subtype": report["lineups_audit"]["by_subtype"],
        "combos_by_map": report["combos_audit"]["by_map"],
        "instas_by_map": report["instas_audit"]["by_map"],
        "errors_conflicts": report["errors_json_conflicts"],
        "multi_obs_conflicts": report["multi_obs_conflicts"],
        "raw_only_extractions": {k: v for k, v in report["raw_only_extractions"].items() if k != "extra_lineup_ids_sample"},
    }, indent=2, ensure_ascii=False))


def _short(v):
    if isinstance(v, dict):
        return {k: ("<...>" if isinstance(vv, (dict, list)) and len(str(vv)) > 100 else vv) for i, (k, vv) in enumerate(v.items()) if i < 12}
    if isinstance(v, list):
        return f"list[{len(v)}]"
    return v


if __name__ == "__main__":
    audit_structured()
