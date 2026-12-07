"""Accurate deep audit of NadesImporter output/ using actual schema:
{observations, fields, missing_reasons, status, maps}.
Diagnoses EVERY conflict reason across lineups, combos, instas, effects,
and classifies all extra items inside 4185 raw_only responses.
"""
import json
import re
from collections import Counter, defaultdict
from pathlib import Path

OUT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
SAVE = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")


def load_sources_map():
    """Extract source SHA -> metadata from database.json or progress.json."""
    prog = json.loads((OUT / "progress.json").read_text(encoding="utf-8"))
    # Also check database.json sources without keeping entire 412MB twice
    return prog.get("responses", {})


def short_val(v):
    if isinstance(v, dict):
        return {k: short_val(val) for i, (k, val) in enumerate(v.items()) if i < 10}
    if isinstance(v, list):
        return v[:4] if len(v) <= 4 else f"list[{len(v)}]: {v[:2]}"
    return v


def main():
    resp_meta = load_sources_map()
    combos = json.loads((OUT / "combos.json").read_text(encoding="utf-8"))
    instas = json.loads((OUT / "instas.json").read_text(encoding="utf-8"))
    rels = json.loads((OUT / "relations.json").read_text(encoding="utf-8"))
    effects = json.loads((OUT / "utility_effects.json").read_text(encoding="utf-8"))

    # Inspect database.json top-level keys only
    print("Reading database.json sources metadata...")
    db = json.loads((OUT / "database.json").read_text(encoding="utf-8"))
    print("database.json top keys:", {k: len(v) if isinstance(v, (dict, list)) else v for k, v in db.items()})
    sources_meta = db.get("sources", {})
    lineups = db["lineups"]
    del db

    # Classify provenance sources by kind/name/url
    src_summary = Counter()
    for sid, sm in sources_meta.items():
        nm = sm.get("name") or sm.get("url") or sm.get("kind") or "unknown"
        src_summary[f"{sm.get('kind')}:{nm[:40]}"] += 1

    # Helper to describe source
    def src_desc(sid):
        sm = sources_meta.get(sid, {})
        rm = resp_meta.get(sid, {}) if isinstance(resp_meta, dict) else {}
        return {
            "kind": sm.get("kind"),
            "name": sm.get("name"),
            "url": sm.get("url") or (rm.get("url") if isinstance(rm, dict) else None),
        }

    # --- 1. AUDIT LINEUPS ---
    lu_report = {
        "total": len(lineups),
        "by_map": Counter(),
        "by_side": Counter(),
        "by_family": Counter(),
        "by_subtype": Counter(),
        "by_technique": Counter(),
        "by_status": Counter(),
        "fields_non_null": Counter(),
        "missing_reasons": Counter(),
        "molotov_vs_incendiary_side": Counter(),
        "angle_outliers": [],
        "setup_origin_diff": [],
        "bounce_path_stats": {"present": 0, "empty": 0, "min_pts": 999, "max_pts": 0},
        "conflict_diagnostics": defaultdict(list),
    }

    known_lineup_provider_ids = set()
    known_lineup_keys = set(lineups.keys())

    for k, rec in lineups.items():
        f = rec.get("fields", {})
        mr = rec.get("missing_reasons", {})
        mp = (rec.get("maps") or [f.get("map")])[0]
        sd = f.get("side")
        fm = f.get("family")
        tech = f.get("technique")
        lu_report["by_map"][str(mp)] += 1
        lu_report["by_side"][str(sd)] += 1
        lu_report["by_family"][str(fm)] += 1
        lu_report["by_technique"][str(tech)] += 1
        lu_report["by_status"][str(rec.get("status"))] += 1
        if f.get("provider_id"):
            known_lineup_provider_ids.add(f["provider_id"])

        for fk, fv in f.items():
            if fv is not None:
                lu_report["fields_non_null"][fk] += 1
        for mk, mv in mr.items():
            lu_report["missing_reasons"][f"{mk}:{mv}"] += 1

        # Inspect physical subtype / molotov vs incendiary across observations
        subtypes = set()
        obs_by_field = defaultdict(list)
        for sid, loc_map in rec.get("observations", {}).items():
            for loc, val in loc_map.items():
                if not isinstance(val, dict):
                    continue
                pp = val.get("provider_payload") if isinstance(val.get("provider_payload"), dict) else {}
                sub = val.get("canonicalPhysicalSubtype") or pp.get("canonicalPhysicalSubtype") or val.get("grenadeType")
                if sub:
                    subtypes.add(str(sub))
                for cf in ("origin_radar", "destination_radar", "stand_radar", "aim_radar",
                           "usage", "metrics", "evidence", "usualClockSeconds", "detail_level",
                           "world_origin_xyz", "setup_world_xyz", "aim_angles", "commonness"):
                    if cf in val and val[cf] is not None:
                        ctx = {}
                        for ck in ("timeframe", "window", "scope", "filter", "roundSide", "dimension", "throwCoverage"):
                            if ck in val:
                                ctx[ck] = val[ck]
                            elif ck in pp:
                                ctx[ck] = pp[ck]
                        # Check filter inside evidence/usage/provider_payload
                        if isinstance(val.get("evidence"), dict) and "window" in val["evidence"]:
                            ctx["ev_window"] = val["evidence"]["window"]
                        obs_by_field[cf].append((sid, loc, val[cf], ctx))
        lu_report["by_subtype"][",".join(sorted(subtypes)) or "none"] += 1
        if fm in ("molotov", "incendiary") or any("inc" in s.lower() or "mol" in s.lower() for s in subtypes):
            lu_report["molotov_vs_incendiary_side"][f"family={fm}|side={sd}|sub={','.join(sorted(subtypes))}"] += 1

        # Check geometry consistency
        wo = f.get("world_origin_xyz")
        sw = f.get("setup_world_xyz")
        ang = f.get("aim_angles")
        bp = f.get("bounce_path")
        if isinstance(ang, dict):
            p, y = ang.get("pitch"), ang.get("yaw")
            if p is None or y is None or not (-90 <= p <= 90) or not (-360 <= y <= 360):
                lu_report["angle_outliers"].append((k, ang))
        if isinstance(wo, dict) and isinstance(sw, dict):
            d = ((wo.get("x",0)-sw.get("x",0))**2 + (wo.get("y",0)-sw.get("y",0))**2 + (wo.get("z",0)-sw.get("z",0))**2)**0.5
            if d > 150:
                lu_report["setup_origin_diff"].append((k, mp, fm, round(d, 1), wo, sw))
        if bp:
            lu_report["bounce_path_stats"]["present"] += 1
            lu_report["bounce_path_stats"]["min_pts"] = min(lu_report["bounce_path_stats"]["min_pts"], len(bp))
            lu_report["bounce_path_stats"]["max_pts"] = max(lu_report["bounce_path_stats"]["max_pts"], len(bp))
        else:
            lu_report["bounce_path_stats"]["empty"] += 1

        # Diagnose conflicts when present in missing_reasons
        for cf in mr:
            if mr[cf] == "conflicting_observations" and len(lu_report["conflict_diagnostics"][cf]) < 3:
                samples = []
                for sid, loc, val, ctx in obs_by_field.get(cf, [])[:6]:
                    sd_info = src_desc(sid)
                    samples.append({
                        "src_name": sd_info.get("name"),
                        "src_kind": sd_info.get("kind"),
                        "loc": loc,
                        "ctx": ctx,
                        "val": val,
                    })
                lu_report["conflict_diagnostics"][cf].append({"lineup": k, "map": mp, "samples": samples})

    # Also quantify radar conflict magnitudes (e.g. origin_radar / destination_radar / stand_radar diffs!)
    radar_conflict_stats = {k: {"count": 0, "max_diff": 0.0, "gt_5px": 0, "gt_20px": 0, "sources": Counter()} for k in ("origin_radar", "destination_radar", "stand_radar")}
    for k, rec in lineups.items():
        mr = rec.get("missing_reasons", {})
        for rk in ("origin_radar", "destination_radar", "stand_radar"):
            if mr.get(rk) == "conflicting_observations":
                pts = []
                for sid, loc_map in rec.get("observations", {}).items():
                    for loc, val in loc_map.items():
                        if isinstance(val, dict) and isinstance(val.get(rk), dict):
                            pt = val[rk]
                            if pt.get("x") is not None and pt.get("y") is not None:
                                pts.append((float(pt["x"]), float(pt["y"]), src_desc(sid).get("name"), loc))
                if len(pts) >= 2:
                    radar_conflict_stats[rk]["count"] += 1
                    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
                    md = ((max(xs)-min(xs))**2 + (max(ys)-min(ys))**2)**0.5
                    radar_conflict_stats[rk]["max_diff"] = max(radar_conflict_stats[rk]["max_diff"], round(md, 2))
                    if md > 5: radar_conflict_stats[rk]["gt_5px"] += 1
                    if md > 20: radar_conflict_stats[rk]["gt_20px"] += 1
                    for p in pts:
                        radar_conflict_stats[rk]["sources"][str(p[2])[:30]] += 1

    del lineups

    # --- 2. AUDIT COMBOS CONFLICTS ---
    combo_report = {
        "total": len(combos),
        "by_map": Counter(),
        "by_side": Counter(),
        "fields_non_null": Counter(),
        "missing_reasons": Counter(),
        "conflict_diagnostics": defaultdict(list),
    }
    for k, rec in combos.items():
        f = rec.get("fields", {})
        mr = rec.get("missing_reasons", {})
        mp = (rec.get("maps") or [None])[0]
        combo_report["by_map"][str(mp)] += 1
        combo_report["by_side"][str(f.get("side"))] += 1
        for fk, fv in f.items():
            if fv is not None:
                combo_report["fields_non_null"][fk] += 1
        for mk, mv in mr.items():
            combo_report["missing_reasons"][f"{mk}:{mv}"] += 1
        for cf in ("slots", "roles", "rounds", "winShare", "breakdown"):
            if mr.get(cf) == "conflicting_observations" and len(combo_report["conflict_diagnostics"][cf]) < 3:
                samples = []
                for sid, loc_map in rec.get("observations", {}).items():
                    for loc, val in loc_map.items():
                        if isinstance(val, dict) and cf in val:
                            samples.append({
                                "src": src_desc(sid).get("name"),
                                "loc": loc,
                                "kind": val.get("kind"),
                                "title": val.get("title"),
                                "val": short_val(val.get(cf)),
                                "allTime_rounds": (val.get("allTime") or {}).get("rounds") if isinstance(val.get("allTime"), dict) else None,
                            })
                combo_report["conflict_diagnostics"][cf].append({"combo": k, "map": mp, "samples": samples})

    # --- 3. AUDIT INSTAS CONFLICTS ---
    insta_report = {
        "total": len(instas),
        "by_map": Counter(),
        "by_side": Counter(),
        "by_technique": Counter(),
        "missing_reasons": Counter(),
        "unique_spawns_per_insta": Counter(),
        "conflict_diagnostics": [],
    }
    for k, rec in instas.items():
        f = rec.get("fields", {})
        mr = rec.get("missing_reasons", {})
        mp = (rec.get("maps") or [None])[0]
        insta_report["by_map"][str(mp)] += 1
        insta_report["by_technique"][str(f.get("technique"))] += 1
        for mk, mv in mr.items():
            insta_report["missing_reasons"][f"{mk}:{mv}"] += 1
        spawns = set()
        sides = set()
        for sid, loc_map in rec.get("observations", {}).items():
            for loc, val in loc_map.items():
                if isinstance(val, dict):
                    sides.add(val.get("side"))
                    sp = val.get("spawn")
                    if isinstance(sp, dict):
                        spawns.add((sp.get("side"), sp.get("index")))
        insta_report["by_side"][",".join(sorted(str(s) for s in sides))] += 1
        insta_report["unique_spawns_per_insta"][len(spawns)] += 1
        if mr.get("usage_by_spawn") == "conflicting_observations" and len(insta_report["conflict_diagnostics"]) < 2:
            samp = []
            for sid, loc_map in list(rec.get("observations", {}).items())[:5]:
                for loc, val in loc_map.items():
                    samp.append({"src": src_desc(sid).get("name"), "loc": loc, "spawn": val.get("spawn"), "usage_by_spawn": val.get("usage_by_spawn")})
            insta_report["conflict_diagnostics"].append({"insta": k, "samples": samp})

    # --- 4. INSPECT EXTRA LINEUP IDS IN RAW_ONLY (1148) ---
    inbox = OUT / "browser-inbox"
    extra_cards = {}
    for h, meta in resp_meta.items():
        if not isinstance(meta, dict) or meta.get("status") != "raw_only":
            continue
        jf = inbox / f"{h}.json"
        if not jf.exists():
            continue
        doc = json.loads(jf.read_bytes())
        data = doc.get("data")
        if not isinstance(data, dict):
            continue
        for lst_name in ("related", "thrownWith", "items"):
            lst = data.get(lst_name)
            if not isinstance(lst, list):
                continue
            for it in lst:
                card = it.get("card") if isinstance(it, dict) and "card" in it else it
                if isinstance(card, dict) and card.get("lineupId"):
                    lid = card["lineupId"]
                    if lid not in known_lineup_provider_ids and lid not in extra_cards:
                        extra_cards[lid] = card

    extra_by_map = Counter()
    extra_with_world = 0
    extra_keys = Counter()
    for lid, c in extra_cards.items():
        mp = c.get("canonicalMapKey") or c.get("mapSlug") or (c.get("path") or "").split("/")[1] if "/" in str(c.get("path", "")) else "unknown"
        extra_by_map[str(mp)] += 1
        if c.get("worldOrigin") or c.get("world_origin_xyz") or c.get("aimAngles") or c.get("aim_angles"):
            extra_with_world += 1
        for ck in c.keys():
            extra_keys[ck] += 1

    # Also check how many lineupIds in RSC have worldOrigin/aimAngles AND weren't in 1083
    rsc_extra_lids = {}
    rsc_video_only_for_known = 0
    for h, meta in resp_meta.items():
        if not isinstance(meta, dict) or meta.get("status") != "raw_only":
            continue
        rf = inbox / f"{h}.rsc"
        if not rf.exists():
            continue
        txt = rf.read_text(encoding="utf-8", errors="replace")
        for m in re.finditer(r'"lineupId":"([0-9a-f]{24})"', txt):
            lid = m.group(1)
            if lid in known_lineup_provider_ids:
                if '"videoMarkers"' in txt:
                    rsc_video_only_for_known += 1
            elif lid not in extra_cards and lid not in rsc_extra_lids:
                rsc_extra_lids[lid] = txt[max(0, m.start() - 100):m.end() + 200]

    # Convert Counters cleanly
    out_data = {
        "sources_summary": dict(src_summary),
        "lineups": {
            k: (dict(v) if isinstance(v, Counter) else v)
            for k, v in lu_report.items()
        },
        "radar_conflict_stats": {
            k: {**v, "sources": dict(v["sources"])} for k, v in radar_conflict_stats.items()
        },
        "combos": {
            k: (dict(v) if isinstance(v, Counter) else v)
            for k, v in combo_report.items()
        },
        "instas": {
            k: (dict(v) if isinstance(v, Counter) else v)
            for k, v in insta_report.items()
        },
        "extra_lineups_in_raw_json": {
            "count": len(extra_cards),
            "by_map": dict(extra_by_map),
            "with_world_or_angles": extra_with_world,
            "keys_present": dict(extra_keys.most_common(30)),
            "sample_card": short_val(next(iter(extra_cards.values()))) if extra_cards else None,
        },
        "extra_lineup_ids_only_in_rsc": len(rsc_extra_lids),
        "rsc_video_marker_files_for_known": rsc_video_only_for_known,
    }
    (SAVE / "audit_phase2.json").write_text(json.dumps(out_data, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Saved", SAVE / "audit_phase2.json")
    print("\n=== KEY METRICS ===")
    print("Lineups map:", dict(lu_report["by_map"]))
    print("Lineups side:", dict(lu_report["by_side"]))
    print("Lineups family:", dict(lu_report["by_family"]))
    print("Molotov vs Incendiary:", dict(lu_report["molotov_vs_incendiary_side"]))
    print("Lineups technique:", dict(lu_report["by_technique"]))
    print("Radar conflicts:", {k: {kk: vv for kk, vv in d.items() if kk != 'sources'} for k, d in radar_conflict_stats.items()})
    print("Combos map:", dict(combo_report["by_map"]), "side:", dict(combo_report["by_side"]))
    print("Instas map:", dict(insta_report["by_map"]), "side:", dict(insta_report["by_side"]), "spawns_per_insta:", dict(insta_report["unique_spawns_per_insta"]))
    print("Extra JSON cards not in 1083:", len(extra_cards), "by_map:", dict(extra_by_map), "with_world_or_angles:", extra_with_world)


if __name__ == "__main__":
    main()
