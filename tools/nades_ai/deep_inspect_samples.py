"""Deep inspection of the 4185 raw_only responses in progress.json,
all unique JSON/RSC payload types, replay/round hints, and extra lineups/combos/metrics."""
import json
import re
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043")
OUT = ROOT / "output"
SAVE_DIR = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")


def main():
    prog = json.loads((OUT / "progress.json").read_text(encoding="utf-8"))
    responses = prog["responses"]
    status_cnt = Counter()
    url_patterns = defaultdict(Counter)  # status -> endpoint pattern -> count
    raw_only_hashes = []
    processed_hashes = []

    for h, meta in responses.items():
        st = meta.get("status") if isinstance(meta, dict) else str(meta)
        status_cnt[st] += 1
        url = meta.get("url", "") if isinstance(meta, dict) else ""
        p = urlsplit(url)
        # normalize path segments that look like ids/hashes
        norm_segs = []
        for seg in p.path.strip("/").split("/"):
            if re.fullmatch(r"[0-9a-f]{16,}|[0-9a-f-]{20,}|\d+", seg, re.I):
                norm_segs.append("<ID>")
            else:
                norm_segs.append(seg)
        ep = f"{p.netloc}/{'/'.join(norm_segs)}"
        url_patterns[st][ep] += 1
        if st == "raw_only":
            raw_only_hashes.append((h, url, meta))
        elif st == "processed":
            processed_hashes.append((h, url, meta))

    print("=== progress.json response statuses ===", status_cnt)
    for st, cnts in url_patterns.items():
        print(f"\nTop URL patterns for status={st}:")
        for ep, c in cnts.most_common(25):
            print(f"  {c:5d} | {ep}")

    # Load existing IDs from combos, instas, and database keys / lineups
    combos = json.loads((OUT / "combos.json").read_text(encoding="utf-8"))
    instas = json.loads((OUT / "instas.json").read_text(encoding="utf-8"))
    known_combo_ids = set(combos.keys()) if isinstance(combos, dict) else set()
    known_insta_ids = set(instas.keys()) if isinstance(instas, dict) else set()
    print(f"\ncombos.json top type={type(combos).__name__} len={len(combos)} | sample keys={list(combos.keys())[:3] if isinstance(combos, dict) else ''}")
    print(f"instas.json top type={type(instas).__name__} len={len(instas)} | sample keys={list(instas.keys())[:3] if isinstance(instas, dict) else ''}")

    # Scan ALL raw_only files in browser-inbox to see what data types exist inside raw_only specifically
    inbox = OUT / "browser-inbox"
    raw_only_kinds = Counter()
    raw_only_json_shapes = Counter()
    raw_only_examples = {}
    found_extra_lineup_ids = set()
    found_extra_combo_ids = set()
    known_lineup_hashes = set()

    # Quickly extract known lineupId strings from coverage/errors or sample lineups.json?
    # Better: check if progress/inbox processed items vs raw_only share lineupIds
    # Also scan examples/seed-rsc for NRRP
    other_nrrp = []
    for sub in ("examples", "example-output", "seed", "seed-rsc", "catalog"):
        sp = ROOT / sub
        if sp.exists():
            for fp in sp.rglob("*"):
                if fp.is_file():
                    try:
                        b = fp.read_bytes()
                        if b.startswith(b"NRRP"):
                            other_nrrp.append(str(fp))
                    except Exception:
                        pass
    print("NRRP files in NadesImporter-v043 subfolders:", other_nrrp)

    # Check raw-only 10 json from output/raw not in inbox
    raw_dir = OUT / "raw"
    inbox_stems = {p.stem for p in inbox.iterdir()}
    extra_raw_samples = []
    for fp in raw_dir.iterdir():
        if fp.stem not in inbox_stems:
            raw_b = fp.read_bytes()
            if raw_b.lstrip().startswith((b"{", b"[")) and len(extra_raw_samples) < 5:
                try:
                    d = json.loads(raw_b)
                    extra_raw_samples.append((fp.name, list(d.keys())[:10] if isinstance(d, dict) else type(d).__name__, str(d)[:250]))
                except Exception:
                    pass
    print("\nSample raw files not in browser-inbox:", len(extra_raw_samples))
    for ex in extra_raw_samples:
        print(" ", ex)

    # Deep inspect 1 example of each distinct json_obj data shape + 3 interesting RSC files
    shapes_seen = {}
    rsc_samples = {}
    for h, url, meta in raw_only_hashes:
        jf = inbox / f"{h}.json"
        rf = inbox / f"{h}.rsc"
        if jf.exists():
            raw_only_kinds["json"] += 1
            try:
                doc = json.loads(jf.read_bytes())
                data = doc.get("data", doc)
                sig = tuple(sorted(data.keys())[:15]) if isinstance(data, dict) else (type(data).__name__,)
                raw_only_json_shapes[sig] += 1
                if sig not in shapes_seen:
                    shapes_seen[sig] = {"hash": h, "url": url, "doc_preview": _trim(doc)}
            except Exception as e:
                raw_only_kinds["json_err"] += 1
        elif rf.exists():
            raw_only_kinds["rsc"] += 1
            txt = rf.read_text(encoding="utf-8", errors="replace")
            for tag in ("videoMarkers", "releasePosition", "releaseCue", "heatmap", "matchMapId", "realRounds", "throwPositions"):
                if tag in txt and tag not in rsc_samples:
                    idx = txt.find(tag)
                    rsc_samples[tag] = {"hash": h, "url": url, "snippet": txt[max(0, idx - 120):idx + 380]}
        else:
            raw_only_kinds["missing_file"] += 1

    print("\n=== RAW_ONLY (4185) breakdown ===")
    print("kinds:", raw_only_kinds)
    for sig, c in raw_only_json_shapes.most_common(25):
        print(f"  {c:5d} | {sig}")

    report = {
        "status_counts": dict(status_cnt),
        "url_patterns": {st: dict(cnts.most_common(50)) for st, cnts in url_patterns.items()},
        "raw_only_kinds": dict(raw_only_kinds),
        "raw_only_json_shapes": [{"count": c, "keys": list(sig), "sample": shapes_seen[sig]} for sig, c in raw_only_json_shapes.most_common(30)],
        "rsc_tag_samples": rsc_samples,
        "other_nrrp": other_nrrp,
    }
    (SAVE_DIR / "raw_deep_samples.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print("\nSaved", SAVE_DIR / "raw_deep_samples.json")


def _trim(obj, depth=0):
    if depth > 3:
        return f"<{type(obj).__name__}>"
    if isinstance(obj, dict):
        out = {}
        for i, (k, v) in enumerate(obj.items()):
            if i >= 20:
                out["__more_keys__"] = len(obj) - 20
                break
            out[k] = _trim(v, depth + 1)
        return out
    if isinstance(obj, list):
        res = [_trim(x, depth + 1) for x in obj[:2]]
        if len(obj) > 2:
            res.append(f"...(+{len(obj)-2} items)")
        return res
    if isinstance(obj, str) and len(obj) > 160:
        return obj[:160] + "..."
    return obj


if __name__ == "__main__":
    main()
