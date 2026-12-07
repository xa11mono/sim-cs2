import json
from collections import Counter
from pathlib import Path

SAVE = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")
db = json.loads((SAVE / "database.normalized.json").read_text(encoding="utf-8"))
mp = json.loads((SAVE / "lineup_mapping.json").read_text(encoding="utf-8"))
enr = json.loads((SAVE / "raw_enrichment.json").read_text(encoding="utf-8"))
lus = db["lineups"]
combos = db["combos"]
instas = db["instas"]

stats = {
    "grenade_types": dict(Counter(v["grenade_type"] for v in lus.values())),
    "by_map_side_type": {f"{m}|{s}|{g}": c for (m, s, g), c in Counter((v["map"], v["side"], v["grenade_type"]) for v in lus.values()).items()},
    "runup_sim_px": {
        "max": max(v["runup_sim_px"] for v in lus.values()),
        "gt_1px": sum(1 for v in lus.values() if v["runup_sim_px"] > 1),
        "gt_200px": sum(1 for v in lus.values() if v["runup_sim_px"] > 200),
    },
    "combo_buy_tier": dict(Counter(c["min_buy_tier"] for c in combos.values())),
    "combo_min_executors": dict(Counter(c["min_executors"] for c in combos.values())),
    "combo_avg_cost_usd": round(sum(c["total_cost_usd"] for c in combos.values()) / len(combos), 1),
    "combo_cost_min": min(c["total_cost_usd"] for c in combos.values()),
    "combo_cost_max": max(c["total_cost_usd"] for c in combos.values()),
    "insta_spawn_match": {},
    "extra_stubs": {
        "total": len(enr["extra_lineup_stubs"]),
        "by_map": dict(Counter(x["map_key"] for x in enr["extra_lineup_stubs"])),
    },
    "match_series_count": len(enr["match_series"]),
    "plans_agg_count": enr["plans_summary_count"],
    "mapping_samples": {},
    "combo_samples": [
        {
            "id": c["id"],
            "map": c["map"],
            "side": c["side"],
            "title": c["title"],
            "site_focus": c["site_focus"],
            "tactical_tags": c["tactical_tags"],
            "required_nades": c["required_nades"],
            "total_cost_usd": c["total_cost_usd"],
            "min_buy_tier": c["min_buy_tier"],
            "min_executors": c["min_executors"],
            "tactic_links": [t["tactic_id"] for t in c["tactic_links"][:3]],
            "ct_setup_links": [t["ct_setup_id"] for t in c["ct_setup_links"][:3]],
            "sequence": [{"order": s["order"], "type": s["grenade_type"], "clk": s["clock_sec"], "gap": s["interval_from_prev_sec"], "origin": s["origin_sim_radar"]} for s in c["throw_sequence"]],
        }
        for c in list(combos.values())[:6] + [c for c in combos.values() if c["side"] == "CT"][:3]
    ],
}

for m in ("mirage", "ancient"):
    ds = [i["nearest_sim_spawn_dist_px"] for i in instas.values() if i["map"] == m]
    stats["insta_spawn_match"][m] = {
        "N": len(ds),
        "le_2px": sum(1 for d in ds if d <= 2.0),
        "le_5px": sum(1 for d in ds if d <= 5.0),
        "le_15px": sum(1 for d in ds if d <= 15.0),
        "min_px": min(ds),
        "max_px": max(ds),
    }

for cat in ("matched_duplicate", "same_target_new_from", "unique_new", "potentially_incompatible"):
    exs = [x for x in mp["items"] if x["category"] == cat][:4]
    stats["mapping_samples"][cat] = exs

(SAVE / "report_metrics.json").write_text(json.dumps(stats, indent=2, ensure_ascii=False), encoding="utf-8")
print(json.dumps(stats, indent=2, ensure_ascii=False))
