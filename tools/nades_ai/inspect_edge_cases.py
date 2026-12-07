import json
import math
import re
from collections import Counter
from pathlib import Path

OUT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
SAVE = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")


def main():
    lineups = json.loads((OUT / "lineups.json").read_text(encoding="utf-8"))
    provider_to_key = {}
    radar_samples = []
    radar_diffs = {"origin_radar": [], "destination_radar": [], "stand_radar": []}
    clock_diffs = []
    molo_edge = []

    for k, rec in lineups.items():
        f = rec.get("fields", {})
        mr = rec.get("missing_reasons", {})
        pid = f.get("provider_id")
        if pid:
            provider_to_key[pid] = k

        obs_dicts = []
        for sid, lm in rec.get("observations", {}).items():
            for loc, val in lm.items():
                if isinstance(val, dict):
                    obs_dicts.append((sid, loc, val))

        if mr.get("origin_radar") == "conflicting_observations":
            if not radar_samples and obs_dicts:
                radar_samples.append({
                    "key": k,
                    "obs_keys": [list(v.keys()) for _, _, v in obs_dicts],
                    "obs_vals": [v for _, _, v in obs_dicts[:3]],
                })
            # Check possible nested radar keys inside obs
            for rk in ("origin_radar", "destination_radar", "stand_radar"):
                # in observations look for x,y under nested dicts or normalized
                pts = []
                for sid, loc, v in obs_dicts:
                    if rk in v and isinstance(v[rk], dict):
                        pts.append((v[rk].get("x"), v[rk].get("y")))
                    elif rk == "origin_radar" and isinstance(v.get("origin"), dict) and "radar" in v["origin"]:
                        pts.append((v["origin"]["radar"].get("x"), v["origin"]["radar"].get("y")))
                    elif isinstance(v.get("from"), dict) and rk == "origin_radar":
                        pts.append((v["from"].get("x"), v["from"].get("y")))
                    elif isinstance(v.get("to"), dict) and rk == "destination_radar":
                        pts.append((v["to"].get("x"), v["to"].get("y")))
                    elif isinstance(v.get("stand"), dict) and rk == "stand_radar":
                        pts.append((v["stand"].get("x"), v["stand"].get("y")))
                pts = [(float(x), float(y)) for x, y in pts if x is not None and y is not None]
                if len(pts) >= 2:
                    d = max(math.hypot(a[0]-b[0], a[1]-b[1]) for a in pts for b in pts)
                    radar_diffs[rk].append(d)

        if mr.get("usualClockSeconds") == "conflicting_observations":
            vals = [v.get("usualClockSeconds") for _, _, v in obs_dicts if v.get("usualClockSeconds") is not None]
            if len(clock_diffs) < 2:
                clock_diffs.append({"key": k, "vals": vals[:4]})

        if f.get("family") == "molotov":
            subs = set()
            for _, _, v in obs_dicts:
                s = v.get("canonicalPhysicalSubtype") or (v.get("provider_payload") or {}).get("canonicalPhysicalSubtype")
                if s:
                    subs.add(s)
            sd = f.get("side")
            sub_s = ",".join(sorted(subs))
            if (sd == "ct" and "molotov" in sub_s) or (sd == "t" and "incendiary" in sub_s) or sd == "both":
                molo_edge.append({"key": k, "side": sd, "subtypes": list(subs), "label": f.get("destination_label"), "origin": f.get("origin_label"), "provider_id": pid})

    # Compute summary for radar diffs
    radar_stats = {}
    for rk, ds in radar_diffs.items():
        if ds:
            radar_stats[rk] = {
                "count": len(ds),
                "max": round(max(ds), 4),
                "le_0.15": sum(1 for d in ds if d <= 0.15),
                "le_1.0": sum(1 for d in ds if 0.15 < d <= 1.0),
                "le_5.0": sum(1 for d in ds if 1.0 < d <= 5.0),
                "gt_5.0": sum(1 for d in ds if d > 5.0),
            }
        else:
            radar_stats[rk] = {"count": 0}

    # Check utility effects metrics conflicts sample
    effects = json.loads((OUT / "utility_effects.json").read_text(encoding="utf-8"))
    eff_samples = []
    for k, rec in effects.items():
        if rec.get("missing_reasons", {}).get("metrics") == "conflicting_observations":
            vals = []
            for sid, lm in rec.get("observations", {}).items():
                for loc, val in lm.items():
                    if isinstance(val, dict):
                        vals.append((sid[:8], val.get("metrics"), {mk: val.get(mk) for mk in ("map", "side", "timeframe", "window", "analysedRounds") if mk in val}))
            eff_samples.append({"key": k, "vals": vals[:3]})
            if len(eff_samples) >= 3:
                break

    # Check RSC files and raw_only plans/heats URLs
    prog = json.loads((OUT / "progress.json").read_text(encoding="utf-8"))
    resp = prog["responses"]
    inbox = OUT / "browser-inbox"
    rsc_samples = []
    rsc_ids_matched = 0
    rsc_ids_unmatched = 0
    rsc_video_files = 0
    plan_urls = []
    heat_urls = []
    for h, meta in resp.items():
        if not isinstance(meta, dict) or meta.get("status") != "raw_only":
            continue
        url = meta.get("url") or ""
        if meta.get("kind") == "rsc":
            rf = inbox / f"{h}.rsc"
            if rf.exists():
                txt = rf.read_text(encoding="utf-8", errors="ignore")
                if "videoMarkers" in txt or "videoInput" in txt:
                    rsc_video_files += 1
                    # Find lineupId or 24-hex id in url or txt
                    m_url = re.search(r'([a-f0-9]{24})', url)
                    lids_txt = set(re.findall(r'([a-f0-9]{24})', txt))
                    matched = [x for x in lids_txt if x in provider_to_key]
                    if matched or (m_url and m_url.group(1) in provider_to_key):
                        rsc_ids_matched += 1
                    else:
                        rsc_ids_unmatched += 1
                    if len(rsc_samples) < 2:
                        idx = txt.find("videoMarkers")
                        rsc_samples.append({"url": url, "matched": matched[:3], "snippet": txt[max(0, idx-120):idx+350]})
        else:
            jf = inbox / f"{h}.json"
            if jf.exists():
                doc = json.loads(jf.read_bytes())
                data = doc.get("data")
                if isinstance(data, dict):
                    if any(x in data for x in ("plans", "lanes", "plants", "example")) and len(plan_urls) < 5:
                        plan_urls.append(url)
                    if "cells" in data and len(heat_urls) < 5:
                        heat_urls.append((url, list(data.keys())))

    out = {
        "radar_stats": radar_stats,
        "radar_sample_keys": radar_samples[0]["obs_keys"] if radar_samples else [],
        "radar_sample_obs": radar_samples[0]["obs_vals"] if radar_samples else [],
        "clock_diffs_samples": clock_diffs,
        "molo_edge_cases": molo_edge,
        "effects_metrics_samples": eff_samples,
        "rsc_video_files": rsc_video_files,
        "rsc_ids_matched": rsc_ids_matched,
        "rsc_ids_unmatched": rsc_ids_unmatched,
        "rsc_samples": rsc_samples,
        "plan_urls_sample": plan_urls,
        "heat_urls_sample": heat_urls,
    }
    (SAVE / "edge_cases_audit.json").write_text(json.dumps(out, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({
        "radar_stats": radar_stats,
        "molo_edge_cases": molo_edge,
        "rsc_video_files": rsc_video_files,
        "rsc_ids_matched": rsc_ids_matched,
        "rsc_ids_unmatched": rsc_ids_unmatched,
        "plan_urls_sample": plan_urls,
        "heat_urls_sample": heat_urls,
    }, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
