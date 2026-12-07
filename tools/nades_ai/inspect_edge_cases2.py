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
    radar_diffs = {"origin": [], "destination": [], "stand": []}
    clock_conflict_diffs = []
    pos_keys_sample = None

    for k, rec in lineups.items():
        f = rec.get("fields", {})
        mr = rec.get("missing_reasons", {})
        pid = f.get("provider_id")
        if pid:
            provider_to_key[pid] = k

        obs_dicts = [val for sid, lm in rec.get("observations", {}).items() for loc, val in lm.items() if isinstance(val, dict)]
        if pos_keys_sample is None and obs_dicts and isinstance(obs_dicts[0].get("positions"), dict):
            pos_keys_sample = obs_dicts[0]["positions"]

        for rk in ("origin", "destination", "stand"):
            fk = f"{rk}_radar"
            if mr.get(fk) == "conflicting_observations":
                pts = []
                for v in obs_dicts:
                    rad = (v.get("provider_payload") or {}).get("radar") or {}
                    p = rad.get(rk)
                    if isinstance(p, dict) and p.get("x") is not None and p.get("y") is not None:
                        pts.append((float(p["x"]), float(p["y"])))
                if len(pts) >= 2:
                    d = max(math.hypot(a[0]-b[0], a[1]-b[1]) for a in pts for b in pts)
                    radar_diffs[rk].append(d)

        if mr.get("usualClockSeconds") == "conflicting_observations":
            vals = []
            for v in obs_dicts:
                uc = v.get("usualClockSeconds")
                if uc is not None:
                    vals.append(json.dumps(uc, sort_keys=True))
            clock_conflict_diffs.append(len(set(vals)))

    radar_stats = {}
    for rk, ds in radar_diffs.items():
        radar_stats[rk] = {
            "count": len(ds),
            "exact_0": sum(1 for d in ds if d == 0.0),
            "le_0.15": sum(1 for d in ds if 0 < d <= 0.15),
            "le_1.0": sum(1 for d in ds if 0.15 < d <= 1.0),
            "le_5.0": sum(1 for d in ds if 1.0 < d <= 5.0),
            "gt_5.0": sum(1 for d in ds if d > 5.0),
            "max": round(max(ds), 4) if ds else 0,
        }

    # RSC + JSON raw_only
    prog = json.loads((OUT / "progress.json").read_text(encoding="utf-8"))
    resp = prog["responses"]
    inbox = OUT / "browser-inbox"

    rsc_video_files = 0
    rsc_known_lids = set()
    rsc_unknown_lids = set()
    rsc_video_sample = None

    plans_by_subj = Counter()
    heats_keys = Counter()
    extra_cards_paths = {"de_ancient": [], "de_mirage": []}
    seen_extra = set()

    for h, meta in resp.items():
        if not isinstance(meta, dict) or meta.get("status") != "raw_only":
            continue
        rf = inbox / f"{h}.rsc"
        if rf.exists():
            txt = rf.read_text(encoding="utf-8", errors="ignore")
            if "videoMarkers" in txt or "videoInput" in txt:
                rsc_video_files += 1
                lids = set(re.findall(r'"lineupId":"([a-f0-9]{24})"', txt))
                if not lids:
                    lids = set(re.findall(r'\\"lineupId\\":\\"([a-f0-9]{24})\\"', txt))
                for lid in lids:
                    if lid in provider_to_key:
                        rsc_known_lids.add(lid)
                    else:
                        rsc_unknown_lids.add(lid)
                if rsc_video_sample is None:
                    idx = txt.find("videoMarkers")
                    rsc_video_sample = {"hash": h, "lids": list(lids)[:5], "snippet": txt[max(0, idx-180):idx+320]}
            continue

        jf = inbox / f"{h}.json"
        if jf.exists():
            doc = json.loads(jf.read_bytes())
            data = doc.get("data")
            if not isinstance(data, dict):
                continue
            if "plans" in data:
                subj = data.get("subject") or {}
                flt = data.get("filter") or {}
                plans_by_subj[f"map={subj.get('map') or flt.get('map')}|side={subj.get('side') or flt.get('side')}|plan={data.get('plan')}"] += 1
            if "cells" in data:
                heats_keys[",".join(sorted(data.keys()))] += 1
            for lst_name in ("related", "thrownWith", "items"):
                lst = data.get(lst_name)
                if not isinstance(lst, list):
                    continue
                for it in lst:
                    card = it.get("card") if isinstance(it, dict) and "card" in it else it
                    if isinstance(card, dict) and card.get("lineupId"):
                        lid = card["lineupId"]
                        if lid not in provider_to_key and lid not in seen_extra:
                            seen_extra.add(lid)
                            mp = card.get("canonicalMapKey") or "other"
                            if mp in extra_cards_paths and len(extra_cards_paths[mp]) < 10:
                                extra_cards_paths[mp].append(card.get("canonicalPath") or card.get("path"))

    summary = {
        "radar_stats": radar_stats,
        "pos_keys_sample": pos_keys_sample,
        "clock_conflict_count": len(clock_conflict_diffs),
        "clock_distinct_sets_hist": dict(Counter(clock_conflict_diffs)),
        "rsc_video_files": rsc_video_files,
        "rsc_known_lids": len(rsc_known_lids),
        "rsc_unknown_lids": len(rsc_unknown_lids),
        "rsc_video_sample": rsc_video_sample,
        "plans_by_subj": dict(plans_by_subj),
        "heats_keys": dict(heats_keys),
        "extra_cards_sample_paths": extra_cards_paths,
    }
    (SAVE / "edge_cases_audit2.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(summary, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
