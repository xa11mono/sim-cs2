"""Normalizer & extractor for nades.ai Mirage & Ancient database -> sim-cs2.
Writes compact normalized database, mapping tables, combo links, and enrichment
artifacts strictly inside C:\\Projects\\sim-cs2-v647a\\data\\nades_ai\\.
Does NOT modify engine, map data, or importer files.
"""
import hashlib
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

OUT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
CAT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\catalog")
SIM = Path(r"C:\Projects\sim-cs2-v647a")
SAVE = SIM / "data" / "nades_ai"

SCHEMA_VERSION = "nades-ai-normalized-v1.0"

MAP_CONFIGS = {
    "mirage": {
        "map_key": "de_mirage",
        "status": "active",
        "cs2_pos_x": -3230.0,
        "cs2_pos_y": 1713.0,
        "nades_ai_radar_size": 1024,
        "nades_ai_scale": 5.0,
        "sim_radar_size": 2048,
        "sim_px_units": 2.5,
        "radar_to_sim_scale": 2.0,
    },
    "ancient": {
        "map_key": "de_ancient",
        "status": "active",
        "cs2_pos_x": -2953.0,
        "cs2_pos_y": 2164.0,
        "nades_ai_radar_size": 1024,
        "nades_ai_scale": 5.0,
        "sim_radar_size": 2048,
        "sim_px_units": 2.5,
        "radar_to_sim_scale": 2.0,
    },
    # Extensible slots for future maps (verified schema, coords filled on map integration)
    "nuke": {"map_key": "de_nuke", "status": "planned", "nades_ai_radar_size": 1024, "sim_radar_size": 2048, "sim_px_units": 2.5, "radar_to_sim_scale": 2.0},
    "anubis": {"map_key": "de_anubis", "status": "planned", "nades_ai_radar_size": 1024, "sim_radar_size": 2048, "sim_px_units": 2.5, "radar_to_sim_scale": 2.0},
    "inferno": {"map_key": "de_inferno", "status": "planned", "nades_ai_radar_size": 1024, "sim_radar_size": 2048, "sim_px_units": 2.5, "radar_to_sim_scale": 2.0},
    "cache": {"map_key": "de_cache", "status": "planned", "nades_ai_radar_size": 1024, "sim_radar_size": 2048, "sim_px_units": 2.5, "radar_to_sim_scale": 2.0},
    "dust2": {"map_key": "de_dust2", "status": "planned", "nades_ai_radar_size": 1024, "sim_radar_size": 2048, "sim_px_units": 2.5, "radar_to_sim_scale": 2.0},
}

GRENADE_ECONOMY = {
    "smoke": {"sim_type": "smoke", "cs2_weapon": "weapon_smokegrenade", "cost_usd": 300, "side_exclusive": None},
    "flash": {"sim_type": "flash", "cs2_weapon": "weapon_flashbang", "cost_usd": 200, "side_exclusive": None},
    "he": {"sim_type": "he", "cs2_weapon": "weapon_hegrenade", "cost_usd": 300, "side_exclusive": None},
    "molotov": {"sim_type": "molly", "cs2_weapon": "weapon_molotov", "cost_usd": 400, "side_exclusive": "T"},
    "incendiary": {"sim_type": "inc", "cs2_weapon": "weapon_incgrenade", "cost_usd": 500, "side_exclusive": "CT"},
}


def world_to_sim(mp, wx, wy):
    cfg = MAP_CONFIGS[mp]
    return round((wx - cfg["cs2_pos_x"]) / cfg["sim_px_units"], 2), round((cfg["cs2_pos_y"] - wy) / cfg["sim_px_units"], 2)


def radar_to_sim(pt):
    if not isinstance(pt, dict) or pt.get("x") is None or pt.get("y") is None:
        return None
    out = {"x": round(float(pt["x"]) * 2.0, 2), "y": round(float(pt["y"]) * 2.0, 2)}
    if pt.get("z") is not None:
        out["z"] = round(float(pt["z"]), 3)
    if "anchor" in pt:
        out["anchor"] = pt["anchor"]
    return out


def sim_to_world(mp, sx, sy, z=None):
    cfg = MAP_CONFIGS[mp]
    wx = round(cfg["cs2_pos_x"] + sx * cfg["sim_px_units"], 3)
    wy = round(cfg["cs2_pos_y"] - sy * cfg["sim_px_units"], 3)
    out = {"x": wx, "y": wy}
    if z is not None:
        out["z"] = round(float(z), 3)
    return out


def obs_list(rec):
    out = []
    for sid, lm in (rec.get("observations") or {}).items():
        if not isinstance(lm, dict):
            continue
        for loc, val in lm.items():
            if isinstance(val, dict):
                out.append((sid, loc, val))
    return out


import os as _os


def _parse_flight_stream(txt):
    """Parse Next.js App Router Flight chunks (<hex>:<json> and <hex>:T<hexlen>,<text>)."""
    rows = {}
    i = 0
    n = len(txt)
    hdr_re = re.compile(r"([0-9a-f]+):")
    t_re = re.compile(r"T([0-9a-f]+),")
    while i < n:
        m = hdr_re.match(txt, i)
        if not m:
            nxt = txt.find("\n", i)
            if nxt < 0:
                break
            i = nxt + 1
            continue
        cid = m.group(1)
        pos = m.end()
        if pos < n and txt[pos] == "T":
            mt = t_re.match(txt, pos)
            if mt:
                byte_len = int(mt.group(1), 16)
                start = mt.end()
                chunk_bytes = txt[start:start + max(byte_len * 4, 16)].encode("utf-8", errors="replace")
                if len(chunk_bytes) >= byte_len:
                    s_val = chunk_bytes[:byte_len].decode("utf-8", errors="replace")
                    rows[cid] = s_val
                    i = start + len(s_val)
                    if i < n and txt[i] == "\n":
                        i += 1
                    continue
        nxt = txt.find("\n", pos)
        body = txt[pos:] if nxt < 0 else txt[pos:nxt]
        i = n if nxt < 0 else nxt + 1
        if body.startswith(("I[", "HL[", "E{", "D{", "N", "M[")):
            continue
        try:
            rows[cid] = json.loads(body)
        except Exception:
            rows[cid] = body
    return rows


def _resolve_flight_ref(val, rows, depth=0):
    if depth > 8 or not rows:
        return val
    if isinstance(val, str) and len(val) >= 2 and val[0] == "$" and not val.startswith(("$S", "$L", "$F", "$@", "$Q", "$W")):
        ref_id = val[1:]
        if ref_id in rows:
            return _resolve_flight_ref(rows[ref_id], rows, depth + 1)
    elif isinstance(val, dict):
        return {k: _resolve_flight_ref(v, rows, depth + 1) for k, v in val.items()}
    elif isinstance(val, list):
        return [_resolve_flight_ref(v, rows, depth + 1) for v in val]
    return val


def extract_rsc_videos(provider_ids):
    prog = json.loads((OUT / "progress.json").read_text(encoding="utf-8"))
    resp = prog["responses"]
    inbox = OUT / "browser-inbox"
    raw_dir = OUT / "raw"
    videos = {}
    dec = json.JSONDecoder()

    # Collect all unique raw blobs across output/raw and output/browser-inbox (regardless of progress status)
    blobs = {}
    if raw_dir.is_dir():
        for e in _os.scandir(raw_dir):
            if e.is_file():
                blobs[e.name] = Path(e.path)
    if inbox.is_dir():
        for e in _os.scandir(inbox):
            if e.is_file():
                h = e.name.rsplit(".", 1)[0]
                blobs.setdefault(h, Path(e.path))

    def record_hit(lid, vm, vi, rc, loc, h):
        if lid not in provider_ids:
            return
        if not (vm or (isinstance(vi, dict) and vi.get("holds")) or rc or loc):
            return
        prev = videos.get(lid) or {}
        prev_vi = prev.get("video_input")
        new_vi = vi if (isinstance(vi, dict) and vi.get("holds")) else None
        best_vi = prev_vi
        if new_vi and (not prev_vi or len(new_vi["holds"]) >= len(prev_vi.get("holds") or [])):
            best_vi = new_vi
        prev_vm = prev.get("video_markers")
        best_vm = prev_vm
        if isinstance(vm, dict) and any(vm.get(k) is not None for k in ("releaseMs", "detonationMs", "arrivalMs")):
            best_vm = vm
        elif isinstance(vm, dict) and not prev_vm:
            best_vm = vm
        best_rc = rc if rc is not None else prev.get("release_cue")
        best_loc = loc if isinstance(loc, dict) else prev.get("locator")
        videos[lid] = {
            "video_markers": best_vm,
            "video_input": best_vi,
            "release_cue": best_rc,
            "locator": best_loc,
            "source_rsc": h if (best_vi or best_vm) else prev.get("source_rsc", h),
        }

    def inspect_obj(obj, rows, h):
        if isinstance(obj, dict):
            lid = obj.get("lineupId")
            if isinstance(lid, str) and lid in provider_ids and any(k in obj for k in ("videoInput", "videoMarkers", "releaseCue", "locator")):
                vm = _resolve_flight_ref(obj.get("videoMarkers"), rows)
                vi = _resolve_flight_ref(obj.get("videoInput"), rows)
                rc = _resolve_flight_ref(obj.get("releaseCue"), rows)
                loc = _resolve_flight_ref(obj.get("locator"), rows)
                record_hit(lid, vm, vi, rc, loc, h)
            for v in obj.values():
                if isinstance(v, (dict, list)):
                    inspect_obj(v, rows, h)
        elif isinstance(obj, list):
            for v in obj:
                if isinstance(v, (dict, list)):
                    inspect_obj(v, rows, h)

    for h, p in blobs.items():
        b = p.read_bytes()
        if b"lineupId" not in b:
            continue
        if b"videoInput" not in b and b"videoMarkers" not in b and b"locator" not in b:
            continue
        txt = b.decode("utf-8", errors="ignore")
        if b.lstrip().startswith((b"{", b"[")):
            try:
                doc = json.loads(txt)
                inspect_obj(doc, {}, h)
                continue
            except Exception:
                pass
        if re.search(r"^[0-9a-f]+:", txt, re.M):
            rows = _parse_flight_stream(txt)
            for val in rows.values():
                if isinstance(val, (dict, list)):
                    inspect_obj(val, rows, h)
        elif "__next_f" in txt:
            chunks = []
            for m in re.finditer(r"(?:self\.)?__next_f\.push\(\s*", txt):
                try:
                    row, _ = dec.raw_decode(txt[m.end():])
                    if isinstance(row, list) and len(row) > 1 and isinstance(row[1], str):
                        chunks.append(row[1])
                except Exception:
                    pass
            if chunks:
                rows = _parse_flight_stream("".join(chunks))
                for val in rows.values():
                    if isinstance(val, (dict, list)):
                        inspect_obj(val, rows, h)
    return videos, resp


def extract_raw_json_enrichment(resp, provider_ids):
    inbox = OUT / "browser-inbox"
    extra_cards = {}
    plans_agg = []
    match_series = {}
    combo_breakdown_extra = {}

    for h, meta in resp.items():
        if not isinstance(meta, dict) or meta.get("status") != "raw_only":
            continue
        jf = inbox / f"{h}.json"
        if not jf.exists():
            continue
        try:
            doc = json.loads(jf.read_bytes())
        except Exception:
            continue
        data = doc.get("data")
        if not isinstance(data, dict):
            continue

        if "plans" in data:
            subj = data.get("subject") or {}
            plans_agg.append({
                "hash": h[:12],
                "side": subj.get("side"),
                "subject_id": subj.get("id") or subj.get("comboId") or subj.get("lineupId"),
                "plan_selected": data.get("plan"),
                "rounds_total": data.get("roundsTotal"),
                "rounds_measured": data.get("roundsMeasured"),
                "plans": data.get("plans"),
                "lanes_count": len(data.get("lanes") or []),
                "plants_count": len(data.get("plants") or []),
                "has_example": bool(data.get("example")),
            })

        for lst_name in ("related", "thrownWith", "items"):
            lst = data.get(lst_name)
            if not isinstance(lst, list):
                continue
            for it in lst:
                if isinstance(it, dict) and it.get("seriesId"):
                    sid = it["seriesId"]
                    match_series[sid] = {
                        "series_id": sid,
                        "played_at": it.get("playedAt"),
                        "format": it.get("format"),
                        "tournament": (it.get("tournament") or {}).get("name") if isinstance(it.get("tournament"), dict) else it.get("tournament"),
                        "team_a": (it.get("teamA") or {}).get("name") if isinstance(it.get("teamA"), dict) else it.get("teamA"),
                        "team_b": (it.get("teamB") or {}).get("name") if isinstance(it.get("teamB"), dict) else it.get("teamB"),
                        "score": it.get("score"),
                        "maps_count": len(it.get("maps") or []),
                    }
                card = it.get("card") if isinstance(it, dict) and "card" in it else it
                if isinstance(card, dict) and card.get("lineupId"):
                    lid = card["lineupId"]
                    if lid not in provider_ids and lid not in extra_cards:
                        extra_cards[lid] = {
                            "provider_id": lid,
                            "canonical_path": card.get("canonicalPath") or card.get("path"),
                            "map_key": card.get("canonicalMapKey") or card.get("mapSlug"),
                            "side": card.get("side"),
                            "family": card.get("publicFamily"),
                            "physical_subtype": card.get("canonicalPhysicalSubtype"),
                            "technique": card.get("technique"),
                            "rounds_thrown_in": card.get("roundsThrownIn"),
                            "has_world_origin": False,
                            "source_hash": h[:12],
                        }
    return {
        "extra_lineup_stubs": list(extra_cards.values()),
        "plans_summary_count": len(plans_agg),
        "plans_sample": plans_agg[:25],
        "match_series": list(match_series.values()),
    }


def resolve_radar_point(obs_vals, rk, fallback_pt):
    """Select highest-precision radar point and record provenance."""
    exact_pts = []
    for sid, loc, v in obs_vals:
        pp = v.get("provider_payload") or {}
        r = (pp.get("radar") or {}).get(rk)
        if isinstance(r, dict) and r.get("x") is not None and r.get("y") is not None:
            exact_pts.append((float(r["x"]), float(r["y"]), r.get("z"), r.get("anchor"), sid[:10]))
    if exact_pts:
        # Check max pairwise diff among high precision payload coords
        max_d = max(math.hypot(a[0]-b[0], a[1]-b[1]) for a in exact_pts for b in exact_pts)
        # Prefer one with longest float repr / anchor
        best = max(exact_pts, key=lambda t: (t[2] is not None, len(str(t[0])) + len(str(t[1]))))
        pt = {"x": best[0], "y": best[1]}
        if best[2] is not None:
            pt["z"] = best[2]
        if best[3] is not None:
            pt["anchor"] = best[3]
        prov = {
            "status": "exact_match" if max_d <= 0.001 else "precision_selected",
            "obs_count": len(exact_pts),
            "max_diff_nades_px": round(max_d, 4),
            "max_diff_sim_px": round(max_d * 2.0, 4),
            "source_ids": sorted(set(t[4] for t in exact_pts))[:5],
        }
        return pt, prov
    if isinstance(fallback_pt, dict) and fallback_pt.get("x") is not None:
        return fallback_pt, {"status": "fields_direct", "obs_count": 1, "max_diff_nades_px": 0.0, "max_diff_sim_px": 0.0}
    return None, {"status": "missing"}


def normalize_lineups(raw_lus, rsc_videos):
    norm_lus = {}
    id_by_key = {}
    conflict_stats = Counter()
    dedup_geo = defaultdict(list)

    for k, rec in raw_lus.items():
        f = rec.get("fields", {})
        mr = rec.get("missing_reasons", {})
        mp = (rec.get("maps") or ["?"])[0]
        pid = f["provider_id"]
        ov = obs_list(rec)

        side_raw = str(f.get("side") or "").lower()
        side = {"t": "T", "ct": "CT", "both": "BOTH"}.get(side_raw, side_raw.upper())

        fam = str(f.get("family") or "").lower()
        subtypes = set()
        canon_path = None
        title = None
        for _, _, v in ov:
            s = v.get("canonicalPhysicalSubtype") or (v.get("provider_payload") or {}).get("canonicalPhysicalSubtype")
            if s:
                subtypes.add(str(s).lower())
            if not canon_path:
                canon_path = v.get("path") or (v.get("provider_payload") or {}).get("canonicalPath")
            if not title:
                title = v.get("title")

        if fam == "molotov":
            if "incendiary" in subtypes and "molotov" not in subtypes:
                gtype = "incendiary"
            elif "molotov" in subtypes and "incendiary" not in subtypes:
                gtype = "molotov"
            elif side == "CT":
                gtype = "incendiary"
            else:
                gtype = "molotov"
        else:
            gtype = fam  # smoke, flash, he

        econ = GRENADE_ECONOMY[gtype]
        cross_side = (gtype == "molotov" and side != "T") or (gtype == "incendiary" and side != "CT")

        wo = f["world_origin_xyz"]
        sw = f["setup_world_xyz"]
        ang = f["aim_angles"]
        sx_setup, sy_setup = world_to_sim(mp, wo["x"], wo["y"])

        orig_r, orig_prov = resolve_radar_point(ov, "origin", f.get("origin_radar"))
        dest_r, dest_prov = resolve_radar_point(ov, "destination", f.get("destination_radar"))
        stand_r, stand_prov = resolve_radar_point(ov, "stand", f.get("stand_radar"))
        aim_r, aim_prov = resolve_radar_point(ov, "aim", f.get("aim_radar"))

        rel_sim = radar_to_sim(orig_r)
        dest_sim = radar_to_sim(dest_r)
        stand_sim = radar_to_sim(stand_r)
        aim_sim = radar_to_sim(aim_r)
        rel_world = sim_to_world(mp, rel_sim["x"], rel_sim["y"], rel_sim.get("z")) if rel_sim else None
        dest_world = sim_to_world(mp, dest_sim["x"], dest_sim["y"], dest_sim.get("z")) if dest_sim else None

        runup_sim_px = round(math.hypot(rel_sim["x"] - sx_setup, rel_sim["y"] - sy_setup), 2) if rel_sim else 0.0
        runup_units = round(runup_sim_px * MAP_CONFIGS[mp]["sim_px_units"], 2)

        # Bounce path -> both sim_radar_2048 & world_xyz
        bp_raw = f.get("bounce_path") or []
        bp_sim = []
        bp_world = []
        for pt in bp_raw:
            if isinstance(pt, dict) and pt.get("x") is not None and pt.get("y") is not None:
                bsx, bsy = round(float(pt["x"]) * 2.0, 2), round(float(pt["y"]) * 2.0, 2)
                bz = round(float(pt["z"]), 3) if pt.get("z") is not None else None
                bp_sim.append({"x": bsx, "y": bsy, "z": bz})
                bp_world.append(sim_to_world(mp, bsx, bsy, bz))

        # Stratify stats & clock snapshots without blind averaging
        stat_snaps = {}
        clock_snaps = {}
        top_teams = []
        last_seen = None
        for sid, _, v in ov:
            ar = v.get("analysedRounds")
            u = v.get("usage")
            m = v.get("metrics") or {}
            if isinstance(u, dict) or ar is not None:
                snap_key = f"ar={ar}|r={v.get('roundsThrownIn')}|w3m={v.get('usage3m')}"
                if snap_key not in stat_snaps:
                    stat_snaps[snap_key] = {
                        "analysed_rounds": ar,
                        "rounds_thrown_in": v.get("roundsThrownIn"),
                        "usage_3m": v.get("usage3m"),
                        "map_rounds_3m": v.get("mapRounds3m"),
                        "usage_by_context": u,
                        "win_rate": m.get("winRate"),
                        "avg_health_damage": m.get("averageHealthDamage"),
                        "avg_enemy_blind_s": m.get("averageEnemyBlindSeconds"),
                        "avg_team_blind_s": m.get("averageTeamBlindSeconds"),
                        "avg_air_time_s": m.get("averageAirTimeSeconds"),
                        "source_id": sid[:10],
                    }
            uc = v.get("usualClockSeconds")
            if isinstance(uc, dict):
                ck = json.dumps(uc, sort_keys=True)
                if ck not in clock_snaps:
                    clock_snaps[ck] = uc
            ev = v.get("evidence") or {}
            if isinstance(ev, dict):
                if ev.get("lastSeenAt") and (not last_seen or ev["lastSeenAt"] > last_seen):
                    last_seen = ev["lastSeenAt"]
                if ev.get("topTeams") and not top_teams:
                    top_teams = [t.get("name") for t in ev["topTeams"][:5] if isinstance(t, dict) and t.get("name")]

        snaps_sorted = sorted(stat_snaps.values(), key=lambda x: ((x.get("analysed_rounds") or 0), (x.get("rounds_thrown_in") or 0)), reverse=True)
        canon_stats = snaps_sorted[0] if snaps_sorted else None
        clock_list = list(clock_snaps.values())
        canon_clock = f.get("usualClockSeconds") or (clock_list[0] if clock_list else None)

        vid_info = rsc_videos.get(pid)
        if not vid_info and (f.get("videoMarkers") or f.get("videoInput")):
            vid_info = {"video_markers": f.get("videoMarkers"), "video_input": f.get("videoInput"), "release_cue": f.get("releaseCue"), "locator": f.get("locator"), "source_rsc": "fields"}
        elif vid_info:
            if not vid_info.get("video_input") and f.get("videoInput"):
                vid_info = dict(vid_info, video_input=f.get("videoInput"))
            if not vid_info.get("video_markers") and f.get("videoMarkers"):
                vid_info = dict(vid_info, video_markers=f.get("videoMarkers"))
        has_holds_flag = bool(((vid_info or {}).get("video_input") or {}).get("holds"))

        mech = f.get("mechanics") or {}
        lu_id = f"nai:{mp}:{side.lower()}:{gtype}:{pid}"
        id_by_key[k] = lu_id

        # Provenance per field group
        provenance = {
            "setup_world_xyz": "confirmed_single",
            "aim_angles": "confirmed_single",
            "mechanics": "confirmed_single",
            "origin_radar": orig_prov,
            "destination_radar": dest_prov,
            "stand_radar": stand_prov,
            "bounce_path": "confirmed_present" if bp_sim else "absent_direct_or_unrecorded",
            "video_timing": f"extracted_rsc:{vid_info['source_rsc'][:10]}" if vid_info else "absent",
            "stats": f"stratified_{len(snaps_sorted)}_snapshots" if mr.get("metrics") or mr.get("usage") else "confirmed_single",
            "usual_clock": f"stratified_{len(clock_list)}_snapshots" if mr.get("usualClockSeconds") else ("confirmed_single" if canon_clock else "absent"),
        }
        for pk, pv in provenance.items():
            st = pv["status"] if isinstance(pv, dict) else pv
            conflict_stats[f"{pk}:{st}"] += 1

        compat_flags = []
        if cross_side:
            compat_flags.append("cross_side_fire_pickup")
        if runup_sim_px > 200:
            compat_flags.append("long_runup_gt200px")
        if mech.get("movement") in ("run", "walk") and not has_holds_flag:
            compat_flags.append("moving_throw_without_video_holds")
        if not bp_sim:
            compat_flags.append("no_bounce_path")

        norm_lus[lu_id] = {
            "id": lu_id,
            "source_key": k,
            "provider_id": pid,
            "map": mp,
            "canonical_path": canon_path,
            "title": title,
            "side": side,
            "grenade_type": gtype,
            "sim_nade_type": econ["sim_type"],
            "cs2_weapon": econ["cs2_weapon"],
            "cost_usd": econ["cost_usd"],
            "cross_side_pickup_flag": cross_side,
            "origin_callout": (f.get("originCallout") or {}).get("name"),
            "destination_callout": (f.get("destinationCallout") or {}).get("name"),
            "technique": f.get("technique"),
            "mechanics": {
                "stance": mech.get("stance"),
                "movement": mech.get("movement"),
                "throw_strength": mech.get("throwStrength"),
                "jump_throw": bool(mech.get("jumpThrow")),
            },
            "setup_world_xyz": wo,
            "setup_sim_radar": {"x": sx_setup, "y": sy_setup, "z": round(wo["z"], 3)},
            "release_sim_radar": rel_sim,
            "release_world_xyz": rel_world,
            "stand_sim_radar": stand_sim,
            "aim_sim_radar": aim_sim,
            "destination_sim_radar": dest_sim,
            "destination_world_xyz": dest_world,
            "aim_angles": {"pitch": round(ang["pitch"], 4), "yaw": round(ang["yaw"], 4)},
            "runup_sim_px": runup_sim_px,
            "runup_world_units": runup_units,
            "bounce_path_sim": bp_sim,
            "bounce_path_world": bp_world,
            "video_timing": vid_info,
            "usual_clock_seconds": canon_clock,
            "usual_clock_variants": clock_list if len(clock_list) > 1 else None,
            "commonness": f.get("commonness"),
            "stats_canonical": canon_stats,
            "stats_snapshots": snaps_sorted[:6],
            "top_teams": top_teams,
            "last_seen_at": last_seen,
            "compatibility_flags": compat_flags,
            "provenance": provenance,
        }
        geo_sig = (mp, side, gtype, f.get("technique"), round(wo["x"], 1), round(wo["y"], 1), round(ang["pitch"], 2), round(ang["yaw"], 2))
        dedup_geo[geo_sig].append(lu_id)

    geo_dups = [v for v in dedup_geo.values() if len(v) > 1]
    return norm_lus, id_by_key, conflict_stats, geo_dups


def classify_combo(c_obs_main, slots_resolved, mp):
    title = (c_obs_main.get("title") or "").lower()
    path = (c_obs_main.get("path") or "").lower()
    side = str(c_obs_main.get("side") or "").upper()
    kind = str(c_obs_main.get("kind") or "")
    clocks = [s["usual_clock_seconds"] for s in slots_resolved if s.get("usual_clock_seconds") is not None]
    min_clk = min(clocks) if clocks else None
    max_clk = max(clocks) if clocks else None

    # Determine site / direction
    site = "Mid"
    if re.search(r'\ba[-_\s]|a\s+pop|a\s+exec|a\s+split|a\s+take|a\s+fake|a\s+retake|a\s+default|a\s+defense|a\s+rush', title) or "/a-" in path or "-a-" in path or "palace" in title or "tetris" in title or "jungle" in title or "stairs" in title or "donut" in title:
        if re.search(r'\bb[-_\s]|b\s+pop|b\s+exec|b\s+split', title) and "split" in title:
            site = "Split"
        else:
            site = "A"
    if re.search(r'\bb[-_\s]|b\s+pop|b\s+exec|b\s+split|b\s+take|b\s+fake|b\s+retake|b\s+defense|b\s+rush|cave|apartments|apps|market|bench|pillar|ramp', title) or "/b-" in path:
        if site == "A" and "split" in title:
            site = "Split"
        elif site != "A":
            site = "B"
    if "mid" in title or "window" in title or "red room" in title or "connector" in title or "top mid" in title:
        if site not in ("A", "B") or "mid take" in title or "mid control" in title:
            site = "Mid"
    # Breakdown fallback
    bd = c_obs_main.get("breakdown") or {}
    if site == "Mid" and bd.get("plan") in ("a", "b") and ("exec" in title or "pop" in title or "split" in title or "hit" in title):
        site = bd["plan"].upper()

    tags = []
    if any(w in title for w in ("insta", "spawn")):
        tags.append("round_start")
    elif min_clk is not None and min_clk <= 6:
        tags.append("round_start")

    if side == "T":
        if "fake" in title:
            tags.append("fake")
        # Detect split if explicit or targets span Mid + A/B sites simultaneously
        dest_txt = " ".join((s.get("destination_callout") or "").lower() for s in slots_resolved)
        has_mid = any(w in dest_txt for w in ("window", "connector", "short", "catwalk", "red room", "donut", "jaguar"))
        has_site = any(w in dest_txt for w in ("stairs", "jungle", "ct", "temple", "market", "b plat", "pillar", "cave", "bench"))
        if "split" in title or (has_mid and has_site and site in ("A", "B")):
            tags.append("split")
        if "pop" in title or "rush" in title or "fast" in title or (bd.get("entryAfterSec") is not None and bd["entryAfterSec"] <= 12 and ("pop" in title or "hit" in title)):
            tags.append("fast_hit")
        if "exec" in title or "pop" in title or ("take" in title and site in ("A", "B")):
            tags.append("execute")
        if "take" in title or "control" in title or "deny" in title or "contest" in title:
            if site == "Mid":
                tags.append("map_control")
            else:
                tags.append("space_take")
        if "post" in title or "after plant" in title or "delay" in title:
            tags.append("postplant")
        if not tags:
            tags.append("space_take" if (min_clk is not None and min_clk < 20) else "execute")
    else:  # CT
        has_stop_util = any(s.get("grenade_type") in ("molotov", "incendiary", "he") for s in slots_resolved)
        if "retake" in title or "re-take" in title:
            tags.append("retake")
        elif "counter" in title or "deny" in title or "stop" in title or "delay" in title or "anti" in title or "push" in title or "aggro" in title or ("hold" in title and has_stop_util):
            tags.append("counter_utility")
            if "defense" not in tags:
                tags.append("defense")
        else:
            tags.append("defense")
        if "control" in title or "take" in title or "mid" in title or "insta" in title:
            tags.append("map_control")

    if any(s.get("is_insta") for s in slots_resolved) and "round_start" not in tags:
        tags.append("round_start")

    return site, sorted(set(tags)), kind


def link_combo_to_tactics(combo_id, mp, side, site, tags, title, dest_callouts, tactics_data, cat_reviews, path):
    t_links = []
    ct_links = []
    rev = cat_reviews.get(path or "", {})
    rev_ids = {t["id"]: t for t in rev.get("tactics", []) if isinstance(t, dict) and t.get("id")}

    title_l = (title or "").lower()
    dests_l = " ".join(d.lower() for d in dest_callouts if d)

    if side == "T":
        for tac in tactics_data.get("tTactics", []):
            tid = tac["id"]
            style = tac.get("style")
            tsite = tac.get("site")
            tname = (tac.get("name") or "").lower()
            via_str = " ".join(" ".join(g.get("via", []) + [g.get("stage", ""), g.get("look", "")]) for g in tac.get("groups", [])).lower()

            score = 0
            reasons = []
            if tid in rev_ids:
                score += 4
                reasons.append("catalog_review_match")
            if site in ("A", "B") and tsite == site:
                score += 2
                reasons.append(f"same_site:{site}")
            elif site == "Mid":
                if "mid" in via_str or "cross" in tid or "short" in tid or "donut" in tid or "mid" in tname or style in ("default", "split"):
                    score += 1
                    reasons.append("mid_control_precursor")
            if "split" in tags and style == "split":
                score += 2
                reasons.append("style_split")
            if ("execute" in tags or "fast_hit" in tags) and style in ("exec", "fast", "rush", "split"):
                score += 1
                reasons.append("style_execute")
            if "fake" in tags and style == "fake":
                score += 3
                reasons.append("style_fake")
            # Callout/zone match
            for kw in ("palace", "tetris", "ramp", "apps", "apartments", "short", "connector", "cave", "donut", "mid"):
                if (kw in title_l or kw in dests_l) and (kw in via_str or kw in tname or kw in tid.lower()):
                    score += 2
                    reasons.append(f"zone:{kw}")
            if score >= 2 or (score >= 1 and site == "Mid"):
                t_links.append({"tactic_id": tid, "score": score, "reasons": sorted(set(reasons))})
        t_links.sort(key=lambda x: (-x["score"], x["tactic_id"]))
    else:  # CT
        for cs in tactics_data.get("ctSetups", []):
            cid = cs["id"]
            cname = (cs.get("name") or "").lower()
            roles_str = json.dumps(cs.get("roles", {}), ensure_ascii=False).lower()
            score = 0
            reasons = []
            if site in ("A", "B") and (site.lower() in cname or site.lower() in cid.lower()):
                score += 2
                reasons.append(f"site_focus:{site}")
            if "retake" in tags and "retake" in cid.lower():
                score += 3
                reasons.append("retake_setup")
            if "map_control" in tags and any(w in cname or w in cid.lower() for w in ("mid", "aggro", "push", "red", "cave", "chamber", "donut")):
                score += 2
                reasons.append("aggro_control_setup")
            for kw in ("mid", "cave", "donut", "ramp", "main", "short", "window", "red room", "chamber", "dark"):
                if (kw in title_l or kw in dests_l) and (kw in cname or kw in roles_str):
                    score += 2
                    reasons.append(f"zone:{kw}")
            if "std" in cid.lower() or "212" in cid or "221" in cid or "131" in cid:
                score += 1
                reasons.append("standard_setup_compatible")
            if score >= 1:
                ct_links.append({"ct_setup_id": cid, "score": score, "reasons": sorted(set(reasons))})
        ct_links.sort(key=lambda x: (-x["score"], x["ct_setup_id"]))

    return t_links[:8], ct_links[:8]


def normalize_combos(raw_combos, norm_lus, lu_id_by_key, insta_keys, sim_tactics, cat_reviews):
    norm_combos = {}
    combo_id_by_key = {}
    links_rows = []

    for k, rec in raw_combos.items():
        mp = (rec.get("maps") or ["?"])[0]
        f = rec.get("fields", {})
        ov = obs_list(rec)
        main_v = ov[0][2] if ov else {}
        pid = f.get("provider_id") or main_v.get("provider_id") or hashlib.sha1(k.encode()).hexdigest()[:24]
        side = str(f.get("side") or main_v.get("side") or "t").upper()
        title = next((v.get("title") for _, _, v in ov if v.get("title")), None)
        path = next((v.get("path") or (v.get("provider_payload") or {}).get("canonicalPath") for _, _, v in ov if v.get("path") or (v.get("provider_payload") or {}).get("canonicalPath")), None)

        # Merge slots across observations; prefer richest list
        best_slots_obs = max([v.get("slots") or [] for _, _, v in ov if isinstance(v.get("slots"), list)], key=len, default=[])
        # Track slot composition variants if any
        slot_variants = set()
        for _, _, v in ov:
            sl = v.get("slots") or []
            slot_variants.add(tuple(s.get("lineup") for s in sl))

        slots_resolved = []
        req_nades = Counter()
        dest_callouts = []
        raw_clocks = []
        for idx, s in enumerate(best_slots_obs):
            lk = s.get("lineup")
            lu_id = lu_id_by_key.get(lk)
            lu_obj = norm_lus.get(lu_id) if lu_id else None
            gtype = lu_obj["grenade_type"] if lu_obj else ("incendiary" if side == "CT" and s.get("family") == "molotov" else (s.get("family") or "smoke"))
            req_nades[gtype] += 1
            clk = lu_obj.get("usual_clock_seconds") if lu_obj else None
            if clk is not None and isinstance(clk, dict):
                clk_val = clk.get("all") or clk.get("3m") or next(iter(clk.values()), None)
            else:
                clk_val = clk
            if isinstance(clk_val, (int, float)):
                raw_clocks.append(clk_val)
            dc = lu_obj.get("destination_callout") if lu_obj else None
            if dc:
                dest_callouts.append(dc)
            slots_resolved.append({
                "slot_index": idx,
                "slot_key": s.get("slotKey"),
                "lineup_id": lu_id,
                "lineup_key": lk,
                "grenade_type": gtype,
                "sim_nade_type": GRENADE_ECONOMY.get(gtype, {}).get("sim_type", gtype),
                "origin_callout": lu_obj.get("origin_callout") if lu_obj else None,
                "destination_callout": dc,
                "setup_sim_radar": lu_obj.get("setup_sim_radar") if lu_obj else None,
                "destination_sim_radar": lu_obj.get("destination_sim_radar") if lu_obj else None,
                "usual_clock_seconds": clk_val,
                "from_previous_seconds": s.get("fromPrevious") if isinstance(s.get("fromPrevious"), (int, float, dict)) else None,
                "is_insta": lk in insta_keys,
            })

        # Stratify rounds / teams / winShare / breakdown / roles variants
        stat_snaps = {}
        role_variants = {}
        breakdown_snaps = {}
        for sid, _, v in ov:
            r_cnt = v.get("rounds")
            at = v.get("allTime") or {}
            sk = f"r={r_cnt}|t={v.get('teams')}|at_r={at.get('rounds')}"
            if sk not in stat_snaps:
                stat_snaps[sk] = {
                    "window_rounds": r_cnt,
                    "window_teams": v.get("teams"),
                    "window_win_share": v.get("winShare"),
                    "all_time_rounds": at.get("rounds"),
                    "all_time_teams": at.get("teams"),
                    "all_time_win_share": at.get("winShare"),
                    "last_seen_at": v.get("lastSeenAt"),
                }
            rl = v.get("roles")
            if isinstance(rl, dict) and rl.get("groups"):
                rk = json.dumps([g.get("slots") for g in rl["groups"]], sort_keys=True)
                if rk not in role_variants:
                    role_variants[rk] = {"groups": rl["groups"], "share": rl.get("share"), "rounds": rl.get("rounds")}
            bd = v.get("breakdown")
            if isinstance(bd, dict):
                bk = json.dumps(bd, sort_keys=True)
                if bk not in breakdown_snaps:
                    breakdown_snaps[bk] = bd

        if not title:
            title = " + ".join(f"{s.get('destination_callout') or '?'} {s.get('grenade_type')}" for s in slots_resolved) or (path or k)
        main_v_eff = dict(main_v, title=title, path=path)
        site, tags, kind = classify_combo(main_v_eff, slots_resolved, mp)

        total_cost = sum(GRENADE_ECONOMY.get(gt, {}).get("cost_usd", 300) * cnt for gt, cnt in req_nades.items())
        # Min executors in CS2 (4 slots max; at most 1 smoke/molly/he, up to 2 flashes per player; also role groups)
        non_flash_max = max([req_nades.get("smoke", 0), req_nades.get("molotov", 0) + req_nades.get("incendiary", 0), req_nades.get("he", 0), 0])
        flash_need = math.ceil(req_nades.get("flash", 0) / 2.0)
        total_nades = sum(req_nades.values())
        slot_cap_need = math.ceil(total_nades / 4.0)
        rv_list = sorted(role_variants.values(), key=lambda x: -(x.get("rounds") or 0))
        top_role_execs = len(rv_list[0]["groups"]) if rv_list else 1
        min_executors = max(1, non_flash_max, flash_need, slot_cap_need, top_role_execs if kind != "solo" else 1)

        if total_cost >= 1100 or min_executors >= 3 and total_cost >= 800:
            buy_tier = "full"
        elif total_cost >= 500:
            buy_tier = "force"
        elif total_cost >= 300:
            buy_tier = "eco"
        else:
            buy_tier = "pistol"

        # Sequence & intervals
        timed_slots = sorted(
            slots_resolved,
            key=lambda x: (x["usual_clock_seconds"] if isinstance(x.get("usual_clock_seconds"), (int, float)) else 999.0, x["slot_index"]),
        )
        seq = []
        prev_t = None
        for order_i, s in enumerate(timed_slots):
            t_cur = s.get("usual_clock_seconds")
            gap = round(t_cur - prev_t, 2) if (isinstance(t_cur, (int, float)) and isinstance(prev_t, (int, float))) else None
            seq.append({
                "order": order_i + 1,
                "slot_index": s["slot_index"],
                "lineup_id": s["lineup_id"],
                "grenade_type": s["grenade_type"],
                "clock_sec": t_cur,
                "interval_from_prev_sec": gap,
                "from_previous_raw": s["from_previous_seconds"],
                "origin_sim_radar": s["setup_sim_radar"],
            })
            if isinstance(t_cur, (int, float)):
                prev_t = t_cur

        combo_id = f"nai_combo:{mp}:{side.lower()}:{pid}"
        combo_id_by_key[k] = combo_id

        t_links, ct_links = link_combo_to_tactics(combo_id, mp, side, site, tags, title, dest_callouts, sim_tactics[mp], cat_reviews, path)

        norm_combos[combo_id] = {
            "id": combo_id,
            "source_key": k,
            "provider_id": pid,
            "map": mp,
            "canonical_path": path,
            "title": title,
            "side": side,
            "kind": kind,
            "site_focus": site,
            "tactical_tags": tags,
            "required_nades": dict(req_nades),
            "total_cost_usd": total_cost,
            "min_buy_tier": buy_tier,
            "min_executors": min_executors,
            "slots": slots_resolved,
            "throw_sequence": seq,
            "role_variants": rv_list,
            "breakdown_canonical": max(breakdown_snaps.values(), key=lambda b: b.get("rounds") or 0) if breakdown_snaps else None,
            "stats_snapshots": sorted(stat_snaps.values(), key=lambda x: -(x.get("all_time_rounds") or x.get("window_rounds") or 0)),
            "off_site": main_v.get("offSite"),
            "slot_composition_conflict": len(slot_variants) > 1,
            "tactic_links": t_links,
            "ct_setup_links": ct_links,
        }
        links_rows.append({
            "combo_id": combo_id,
            "map": mp,
            "side": side,
            "title": title,
            "site_focus": site,
            "tactical_tags": tags,
            "tTactics_links": t_links,
            "ctSetups_links": ct_links,
        })

    return norm_combos, combo_id_by_key, links_rows


def normalize_instas(raw_instas, norm_lus, lu_id_by_key):
    sim_spawns = {}
    for mp in ("mirage", "ancient"):
        mj = json.loads((SIM / "data" / "maps" / mp / "map.json").read_text(encoding="utf-8"))
        sim_spawns[mp] = mj["spawnSpots"]

    norm_instas = {}
    for k, rec in raw_instas.items():
        mp = (rec.get("maps") or ["?"])[0]
        f = rec.get("fields", {})
        ov = obs_list(rec)
        lu_id = lu_id_by_key[k]
        lu = norm_lus[lu_id]
        side = lu["side"]

        # Spawn match against sim-cs2 spawnSpots
        sx, sy = lu["setup_sim_radar"]["x"], lu["setup_sim_radar"]["y"]
        cands = sim_spawns[mp].get(side, [])
        dists = sorted([(i, round(math.hypot(sx - p[0], sy - p[1]), 2), p) for i, p in enumerate(cands)], key=lambda x: x[1])
        nearest = dists[0] if dists else None
        second = dists[1] if len(dists) > 1 else None

        usage_snaps = {}
        for sid, _, v in ov:
            ubs = v.get("usage_by_spawn")
            if isinstance(ubs, dict):
                uk = json.dumps(ubs, sort_keys=True)
                if uk not in usage_snaps:
                    usage_snaps[uk] = ubs
        snaps = sorted(usage_snaps.values(), key=lambda u: -(u.get("eligible") or 0))

        insta_id = f"nai_insta:{mp}:{side.lower()}:sp{f.get('spawn_index')}:{lu['provider_id'][:10]}"
        norm_instas[insta_id] = {
            "id": insta_id,
            "source_key": k,
            "lineup_id": lu_id,
            "map": mp,
            "side": side,
            "grenade_type": lu["grenade_type"],
            "spawn_index_nades_ai": f.get("spawn_index"),
            "technique": f.get("technique"),
            "spawn_world_xyz": lu["setup_world_xyz"],
            "spawn_sim_radar": lu["setup_sim_radar"],
            "nearest_sim_spawn_idx": nearest[0] if nearest else None,
            "nearest_sim_spawn_dist_px": nearest[1] if nearest else None,
            "second_sim_spawn_dist_px": second[1] if second else None,
            "usage_by_spawn_canonical": snaps[0] if snaps else None,
            "usage_by_spawn_snapshots": snaps,
        }
    return norm_instas


def build_old_vs_new_mapping(norm_lus):
    mapping = []
    summary = Counter()

    sim_lus_by_map = {}
    for mp in ("mirage", "ancient"):
        lj = json.loads((SIM / "data" / "maps" / mp / "lineups.json").read_text(encoding="utf-8"))
        combined = []
        for bucket in ("pro", "proExtra", "baked"):
            for it in lj.get(bucket, []):
                it_c = dict(it)
                it_c["_bucket"] = bucket
                combined.append(it_c)
        sim_lus_by_map[mp] = combined

    for lu_id, lu in norm_lus.items():
        mp = lu["map"]
        side = lu["side"]
        stype = lu["sim_nade_type"]
        fx, fy = lu["setup_sim_radar"]["x"], lu["setup_sim_radar"]["y"]
        tx = (lu["destination_sim_radar"] or {}).get("x")
        ty = (lu["destination_sim_radar"] or {}).get("y")

        cands = []
        for sim_l in sim_lus_by_map[mp]:
            if side != "BOTH" and sim_l.get("team") != side:
                continue
            lt = sim_l.get("type")
            # Match fire group or exact type
            if stype in ("molly", "inc") and lt in ("molly", "inc"):
                type_match = True
            elif lt == stype:
                type_match = True
            else:
                type_match = False
            if not type_match:
                continue
            df = math.hypot(fx - sim_l["from"]["x"], fy - sim_l["from"]["y"])
            dt = math.hypot(tx - sim_l["to"]["x"], ty - sim_l["to"]["y"]) if tx is not None else 9999.0
            cands.append((max(df, dt), df, dt, sim_l))

        cands.sort(key=lambda x: x[0])
        best = cands[0] if cands else None

        incompat = bool(lu["compatibility_flags"])
        if best and best[1] <= 80.0 and best[2] <= 80.0:
            cat = "matched_duplicate"
        elif best and best[2] <= 80.0:
            cat = "same_target_new_from"
        elif "long_runup_gt200px" in lu["compatibility_flags"] or "cross_side_fire_pickup" in lu["compatibility_flags"]:
            cat = "potentially_incompatible"
        else:
            cat = "unique_new"

        if incompat and cat == "matched_duplicate":
            summary["matched_duplicate_with_flags"] += 1
        summary[f"{mp}:{cat}"] += 1
        summary[f"total:{cat}"] += 1

        mapping.append({
            "nades_ai_id": lu_id,
            "map": mp,
            "side": side,
            "grenade_type": lu["grenade_type"],
            "destination_callout": lu["destination_callout"],
            "category": cat,
            "compatibility_flags": lu["compatibility_flags"],
            "best_sim_id": best[3]["id"] if best else None,
            "best_sim_bucket": best[3]["_bucket"] if best else None,
            "best_sim_name": best[3].get("name") if best else None,
            "from_dist_px": round(best[1], 1) if best else None,
            "to_dist_px": round(best[2], 1) if best else None,
        })

    return mapping, dict(summary)


def main():
    SAVE.mkdir(parents=True, exist_ok=True)
    print("Loading raw JSON tables...")
    raw_lus = json.loads((OUT / "lineups.json").read_text(encoding="utf-8"))
    raw_combos = json.loads((OUT / "combos.json").read_text(encoding="utf-8"))
    raw_instas = json.loads((OUT / "instas.json").read_text(encoding="utf-8"))
    raw_rels = json.loads((OUT / "relations.json").read_text(encoding="utf-8"))
    raw_eff = json.loads((OUT / "utility_effects.json").read_text(encoding="utf-8"))

    provider_ids = {rec["fields"]["provider_id"] for rec in raw_lus.values()}
    print("Extracting videoMarkers/videoInput from RSC files...")
    rsc_videos, resp = extract_rsc_videos(provider_ids)
    print(f"Extracted RSC video timing for {len(rsc_videos)} unique lineups.")

    print("Extracting raw_only JSON enrichment...")
    raw_enrichment = extract_raw_json_enrichment(resp, provider_ids)

    print("Normalizing 1083 lineups...")
    norm_lus, lu_id_by_key, lu_prov_counts, geo_dups = normalize_lineups(raw_lus, rsc_videos)

    sim_tactics = {mp: json.loads((SIM / "data" / "maps" / mp / "tactics.json").read_text(encoding="utf-8")) for mp in ("mirage", "ancient")}
    cat_reviews = json.loads((CAT / "tactic-reviews.json").read_text(encoding="utf-8")).get("reviews", {})

    print("Normalizing 261 combos & M:N tactic links...")
    norm_combos, combo_id_by_key, tactic_combo_links = normalize_combos(
        raw_combos, norm_lus, lu_id_by_key, set(raw_instas.keys()), sim_tactics, cat_reviews
    )

    print("Normalizing 111 instas...")
    norm_instas = normalize_instas(raw_instas, norm_lus, lu_id_by_key)

    print("Normalizing 5673 relations...")
    norm_rels = []
    rel_seen = set()
    for rk, rec in (raw_rels.items() if isinstance(raw_rels, dict) else enumerate(raw_rels)):
        ov = obs_list(rec) if isinstance(rec, dict) and "observations" in rec else [(str(rk), "direct", rec)]
        v0 = ov[0][2] if ov else {}
        src_k = v0.get("from")
        dst_k = v0.get("to")
        rkind = v0.get("kind") or rec.get("relation_type")
        src_id = lu_id_by_key.get(src_k) or combo_id_by_key.get(src_k) or src_k
        dst_id = lu_id_by_key.get(dst_k) or combo_id_by_key.get(dst_k) or dst_k
        sig = (rkind, src_id, dst_id)
        if sig in rel_seen:
            continue
        rel_seen.add(sig)
        norm_rels.append({
            "id": f"nai_rel:{len(norm_rels)+1}",
            "kind": rkind,
            "from_id": src_id,
            "to_id": dst_id,
            "evidence_status": v0.get("evidence_status"),
            "metrics": v0.get("metrics"),
        })

    print("Normalizing 1770 utility effects...")
    norm_eff = {}
    for ek, rec in raw_eff.items():
        ov = obs_list(rec)
        # Key looks like nades.ai:lineup:<pid>:<kind>
        parts = ek.split(":")
        lu_key = ":".join(parts[:3]) if len(parts) >= 4 else ek
        lu_id = lu_id_by_key.get(lu_key)
        basis = parts[3] if len(parts) >= 4 else rec.get("fields", {}).get("basis")
        geom = None
        metrics_snaps = {}
        for _, _, v in ov:
            if not geom and isinstance(v.get("geometry"), dict):
                geom = v["geometry"]
            m = v.get("metrics")
            if isinstance(m, dict):
                ss = None
                for dv in m.values():
                    if isinstance(dv, dict) and "sampleSize" in dv:
                        ss = dv["sampleSize"]
                        break
                mk = f"ss={ss}|w={m.get('windowUsage')}"
                if mk not in metrics_snaps:
                    metrics_snaps[mk] = m
        eid = f"nai_eff:{len(norm_eff)+1}"
        norm_eff[eid] = {
            "id": eid,
            "source_key": ek,
            "lineup_id": lu_id,
            "basis": basis,
            "geometry": geom,
            "metrics_canonical": max(metrics_snaps.values(), key=lambda m: next((dv.get("sampleSize", 0) for dv in m.values() if isinstance(dv, dict)), 0)) if metrics_snaps else None,
            "metrics_snapshots": list(metrics_snaps.values())[:4],
        }

    print("Building old vs new lineup mapping...")
    lineup_mapping, mapping_summary = build_old_vs_new_mapping(norm_lus)

    db_norm = {
        "schema_version": SCHEMA_VERSION,
        "generated_at": "2026-12-01",
        "sources": ["nades.ai Mirage & Ancient importer output", "browser-inbox RSC video timings"],
        "map_configs": MAP_CONFIGS,
        "grenade_economy": GRENADE_ECONOMY,
        "counts": {
            "lineups": len(norm_lus),
            "combos": len(norm_combos),
            "instas": len(norm_instas),
            "relations": len(norm_rels),
            "utility_effects": len(norm_eff),
            "rsc_videos_attached": sum(1 for x in norm_lus.values() if x.get("video_timing")),
            "geo_exact_duplicates": len(geo_dups),
        },
        "lineups": norm_lus,
        "combos": norm_combos,
        "instas": norm_instas,
        "relations": norm_rels,
        "utility_effects": norm_eff,
    }

    (SAVE / "database.normalized.json").write_text(json.dumps(db_norm, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    (SAVE / "lineup_mapping.json").write_text(json.dumps({"summary": mapping_summary, "items": lineup_mapping}, indent=2, ensure_ascii=False), encoding="utf-8")
    (SAVE / "tactic_combo_links.json").write_text(json.dumps(tactic_combo_links, indent=2, ensure_ascii=False), encoding="utf-8")
    (SAVE / "raw_enrichment.json").write_text(json.dumps(raw_enrichment, indent=2, ensure_ascii=False), encoding="utf-8")

    norm_stats = {
        "counts": db_norm["counts"],
        "provenance_counts": dict(lu_prov_counts),
        "geo_dups": geo_dups,
        "mapping_summary": mapping_summary,
        "combos_by_side": dict(Counter(c["side"] for c in norm_combos.values())),
        "combos_by_site": dict(Counter(c["site_focus"] for c in norm_combos.values())),
        "combos_by_tag": dict(Counter(t for c in norm_combos.values() for t in c["tactical_tags"])),
        "combos_linked_to_tTactics": sum(1 for l in tactic_combo_links if l["tTactics_links"]),
        "combos_linked_to_ctSetups": sum(1 for l in tactic_combo_links if l["ctSetups_links"]),
        "unlinked_combos": [(l["combo_id"], l["side"], l["title"]) for l in tactic_combo_links if not l["tTactics_links"] and not l["ctSetups_links"]],
        "db_size_mb": round((SAVE / "database.normalized.json").stat().st_size / (1024 * 1024), 2),
    }
    (SAVE / "normalization_summary.json").write_text(json.dumps(norm_stats, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(norm_stats, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
