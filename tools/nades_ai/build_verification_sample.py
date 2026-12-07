"""Build a diverse 42-lineup representative verification sample across Mirage & Ancient
and run a full Z-height geometry check prep.
"""
import json
from collections import Counter
from pathlib import Path

SIM = Path(r"C:\Projects\sim-cs2-v647a")
SAVE = SIM / "data" / "nades_ai"


def main():
    db = json.loads((SAVE / "database.normalized.json").read_text(encoding="utf-8"))
    mp_data = json.loads((SAVE / "lineup_mapping.json").read_text(encoding="utf-8"))
    map_cats = {x["nades_ai_id"]: x["category"] for x in mp_data["items"]}
    lus = db["lineups"]
    instas_by_lu = {inst["lineup_id"]: inst for inst in db["instas"].values()}

    picked = {}

    def pick_one(label, pred):
        for lid, lu in lus.items():
            if lid in picked:
                continue
            if pred(lid, lu):
                picked[lid] = {"id": lid, "sample_role": label, "map": lu["map"], "side": lu["side"], "type": lu["grenade_type"], "technique": lu["technique"]}
                return True
        return False

    for mp in ("mirage", "ancient"):
        # 1. standing_throw (smoke + flash + he + molotov/incendiary)
        pick_one(f"{mp}:standing_smoke", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "standing_throw" and l["grenade_type"] == "smoke" and l["bounce_path_sim"])
        pick_one(f"{mp}:standing_flash", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "standing_throw" and l["grenade_type"] == "flash")
        pick_one(f"{mp}:standing_he", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "standing_throw" and l["grenade_type"] == "he")
        pick_one(f"{mp}:standing_molotov_T", lambda lid, l, m=mp: l["map"] == m and l["side"] == "T" and l["grenade_type"] == "molotov" and l["technique"] == "standing_throw")
        pick_one(f"{mp}:standing_incendiary_CT", lambda lid, l, m=mp: l["map"] == m and l["side"] == "CT" and l["grenade_type"] == "incendiary")

        # 2. jump_throw (with video & without video, multi-bounce)
        pick_one(f"{mp}:jump_smoke_video", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "jump_throw" and l["grenade_type"] == "smoke" and l.get("video_timing") and len(l["bounce_path_sim"]) >= 2)
        pick_one(f"{mp}:jump_smoke_novideo", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "jump_throw" and l["grenade_type"] == "smoke" and not l.get("video_timing") and l["bounce_path_sim"])
        pick_one(f"{mp}:jump_molotov", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "jump_throw" and l["grenade_type"] in ("molotov", "incendiary"))

        # 3. crouch_throw & crouch_jump_throw
        pick_one(f"{mp}:crouch_throw", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "crouch_throw")
        pick_one(f"{mp}:crouch_jump_throw", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "crouch_jump_throw")

        # 4. w_jump_throw & walk_jump_throw (with video)
        pick_one(f"{mp}:w_jump_video", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "w_jump_throw" and l.get("video_timing") and l["video_timing"].get("video_input"))
        pick_one(f"{mp}:walk_jump_video", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "walk_jump_throw" and l.get("video_timing") and l["video_timing"].get("video_input"))
        pick_one(f"{mp}:walk_throw", lambda lid, l, m=mp: l["map"] == m and l["technique"] in ("walk_throw", "w_throw"))

        # 5. run_throw & run_jump_throw (with video & without video)
        pick_one(f"{mp}:run_throw_video", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "run_throw" and l.get("video_timing") and l.get("video_timing", {}).get("video_input"))
        pick_one(f"{mp}:run_jump_video", lambda lid, l, m=mp: l["map"] == m and l["technique"] == "run_jump_throw" and l.get("video_timing") and l.get("video_timing", {}).get("video_input"))
        pick_one(f"{mp}:run_long_incompat", lambda lid, l, m=mp: l["map"] == m and map_cats.get(lid) == "potentially_incompatible" and l["runup_sim_px"] > 300)

        # 6. Instas (1 normal <=2px, 1 far >15px)
        pick_one(f"{mp}:insta_near", lambda lid, l, m=mp: l["map"] == m and lid in instas_by_lu and instas_by_lu[lid]["nearest_sim_spawn_dist_px"] <= 3.0)
        pick_one(f"{mp}:insta_far_gt15px", lambda lid, l, m=mp: l["map"] == m and lid in instas_by_lu and instas_by_lu[lid]["nearest_sim_spawn_dist_px"] > 15.0)

        # 7. Multi-bounce >= 4 bounces
        pick_one(f"{mp}:multi_bounce_ge4", lambda lid, l, m=mp: l["map"] == m and len(l["bounce_path_sim"]) >= 4 and l["technique"] in ("standing_throw", "jump_throw"))

    # 8. Also add 3 cross-side fire cases + 1 extreme 885px runup + 1 matched duplicate pro54
    for cid in (
        "nai:mirage:ct:molotov:6ac6dd20fd62fa3edd25e426",
        "nai:mirage:both:molotov:6a9f36785473d2c665af54e5",
        "nai:mirage:t:incendiary:6af27f8fb504d70e7575d72d",
        "nai:mirage:ct:flash:6a9f36445473d2c665af0328",  # 885.33 px runup
    ):
        if cid in lus and cid not in picked:
            lu = lus[cid]
            picked[cid] = {"id": cid, "sample_role": "special:" + ("cross_fire" if "cross_side_fire_pickup" in lu["compatibility_flags"] else "max_runup_885px"), "map": lu["map"], "side": lu["side"], "type": lu["grenade_type"], "technique": lu["technique"]}

    sample = list(picked.values())
    (SAVE / "verification_sample.json").write_text(json.dumps({"count": len(sample), "items": sample}, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Saved verification_sample.json:", len(sample), "items")
    print("By map:", dict(Counter(x["map"] for x in sample)))
    print("By type:", dict(Counter(x["type"] for x in sample)))
    print("By tech:", dict(Counter(x["technique"] for x in sample)))


if __name__ == "__main__":
    main()
