import json
from pathlib import Path

SAVE = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")
db = json.loads((SAVE / "database.normalized.json").read_text(encoding="utf-8"))
smp = json.loads((SAVE / "verification_sample.json").read_text(encoding="utf-8"))

for it in smp["items"]:
    lu = db["lineups"][it["id"]]
    vt = lu.get("video_timing")
    if vt:
        print(f"{lu['id']} | tech={lu['technique']} | move={lu['mechanics']['movement']} | runup_u={lu['runup_world_units']}")
        print("  markers:", vt.get("video_markers"))
        print("  holds:", (vt.get("video_input") or {}).get("holds"))
