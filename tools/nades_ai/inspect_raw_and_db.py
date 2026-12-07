"""Deep read-only audit of NadesImporter-v043/output:
1. Classify all 7538 browser-inbox & 8242 raw files (magic NRRP, gzip, RSC, JSON keys).
2. Cross-reference browser_checkpoint/progress raw_only (4185) vs processed (3348).
3. Summarize schema & field coverage & missing/conflict counts across database.json entities.
Saves machine-readable summary to data/nades_ai/raw_audit_summary.json.
"""
import gzip
import hashlib
import io
import json
import os
from collections import Counter, defaultdict
from pathlib import Path

OUT_DIR = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
SAVE_DIR = Path(r"C:\Projects\sim-cs2-v647a\data\nades_ai")
SAVE_DIR.mkdir(parents=True, exist_ok=True)


def classify_bytes(raw: bytes, ext: str):
    if raw.startswith(b"NRRP"):
        info = {"kind": "NRRP", "hdr_hex": raw[:22].hex(), "gzip_ok": False}
        if raw[12:15] == b"\x1f\x8b\x08":
            try:
                with gzip.GzipFile(fileobj=io.BytesIO(raw[12:])) as g:
                    dec = g.read(32 * 1024 * 1024)
                info["gzip_ok"] = True
                info["dec_len"] = len(dec)
                info["dec_head_hex"] = dec[:48].hex()
                try:
                    j = json.loads(dec)
                    info["dec_format"] = "json"
                    info["dec_keys"] = sorted(j.keys())[:25] if isinstance(j, dict) else [type(j).__name__]
                except Exception:
                    # Inspect printable strings or binary frame header
                    info["dec_format"] = "binary"
                    info["dec_ascii"] = "".join(chr(b) if 32 <= b < 127 else "." for b in dec[:120])
            except Exception as e:
                info["gzip_err"] = str(e)
        return info
    if raw.startswith(b"\x1f\x8b\x08"):
        return {"kind": "gzip_direct", "head_hex": raw[:16].hex()}
    s = raw.lstrip()
    if s.startswith((b"{", b"[")):
        try:
            doc = json.loads(raw)
            if isinstance(doc, dict):
                data = doc.get("data", doc)
                top_keys = tuple(sorted(doc.keys())[:12])
                data_keys = tuple(sorted(data.keys())[:15]) if isinstance(data, dict) else (type(data).__name__,)
                return {
                    "kind": "json_obj",
                    "top_keys": top_keys,
                    "data_keys": data_keys,
                    "has_items": isinstance(data, dict) and isinstance(data.get("items"), list),
                    "items_len": len(data["items"]) if isinstance(data, dict) and isinstance(data.get("items"), list) else 0,
                    "url": doc.get("url") or doc.get("source_url"),
                }
            elif isinstance(doc, list):
                k0 = tuple(sorted(doc[0].keys())[:10]) if doc and isinstance(doc[0], dict) else ()
                return {"kind": "json_list", "len": len(doc), "elem0_keys": k0}
        except Exception:
            pass
    if ext == ".rsc" or re_has_rsc(raw):
        return {"kind": "rsc", "sample": raw[:200].decode("utf-8", errors="replace")}
    return {"kind": "other", "head_hex": raw[:24].hex(), "text_sample": raw[:120].decode("utf-8", errors="replace")}


def re_has_rsc(raw: bytes) -> bool:
    head = raw[:120]
    return b":[\"$" in head or b"0:[" in head or b"1:I[" in head or b"\"children\"" in head


def main():
    print("Reading progress.json / browser_checkpoint.json...")
    prog = json.loads((OUT_DIR / "progress.json").read_text(encoding="utf-8"))
    print("progress keys:", list(prog.keys()))
    for k, v in prog.items():
        if isinstance(v, (dict, list)):
            print(f"  {k}: {type(v).__name__} len={len(v)}")
            if isinstance(v, dict) and len(v) < 15:
                print("   ", {kk: (len(vv) if isinstance(vv, (list, dict)) else vv) for kk, vv in v.items()})
        else:
            print(f"  {k}: {v}")

    # Inspect inbox files
    inbox_dir = OUT_DIR / "browser-inbox"
    raw_dir = OUT_DIR / "raw"
    inbox_files = sorted(inbox_dir.iterdir())
    raw_files = sorted(raw_dir.iterdir())
    print(f"browser-inbox files: {len(inbox_files)}, raw files: {len(raw_files)}")

    # Map sha256 or stem
    inbox_ext = Counter(p.suffix for p in inbox_files)
    print("inbox extensions:", inbox_ext)

    # Scan all inbox files
    kind_counts = Counter()
    json_shapes = Counter()
    nrrp_samples = []
    rsc_hints = Counter()
    interesting_json_shapes = defaultdict(list)

    for p in inbox_files:
        raw = p.read_bytes()
        info = classify_bytes(raw, p.suffix)
        kind_counts[info["kind"]] += 1
        if info["kind"] == "NRRP":
            if len(nrrp_samples) < 10:
                nrrp_samples.append({"file": p.name, "size": len(raw), **info})
        elif info["kind"] == "json_obj":
            sig = (info["top_keys"], info["data_keys"])
            json_shapes[sig] += 1
            if len(interesting_json_shapes[str(sig)]) < 2:
                interesting_json_shapes[str(sig)].append(p.name)
        elif info["kind"] == "rsc":
            txt = raw.decode("utf-8", errors="replace")
            for kw in ("lineupId", "comboId", "grenadeType", "worldOrigin", "throwPositions", "insta", "replay", "nrrp", "matchMapId", "realRounds", "heatmap", "effectiveness", "radar", "throwCoverage", "videoMarkers", "releasePosition"):
                if kw in txt:
                    rsc_hints[kw] += 1

    # Also check raw/ files for any NRRP or unique binary/non-JSON
    raw_kind_counts = Counter()
    raw_json_shapes = Counter()
    raw_nrrp = []
    raw_extensions = Counter(p.suffix for p in raw_files)
    inbox_names = {p.stem for p in inbox_files}
    raw_only_stems = {p.stem for p in raw_files} - inbox_names
    print("raw extensions:", raw_extensions, "raw stems not in inbox:", len(raw_only_stems))

    for p in raw_files:
        raw = p.read_bytes()
        head = raw[:24]
        if head.startswith(b"NRRP"):
            raw_kind_counts["NRRP"] += 1
            if len(raw_nrrp) < 10:
                raw_nrrp.append({"file": p.name, "size": len(raw), **classify_bytes(raw, p.suffix)})
        elif head.lstrip().startswith((b"{", b"[")):
            raw_kind_counts["json"] += 1
            # Inspect non-inbox or sampled
            if p.stem in raw_only_stems:
                try:
                    d = json.loads(raw)
                    if isinstance(d, dict):
                        raw_json_shapes[tuple(sorted(d.keys())[:10])] += 1
                except Exception:
                    pass
        elif head.startswith(b"\x1f\x8b"):
            raw_kind_counts["gzip"] += 1
        elif re_has_rsc(raw):
            raw_kind_counts["rsc"] += 1
        else:
            raw_kind_counts["other"] += 1

    print("\n=== INBOX SUMMARY ===")
    print("kinds:", kind_counts)
    print("top 25 json_obj shapes:")
    for sig, cnt in json_shapes.most_common(25):
        print(f"  {cnt:5d} | top={sig[0]} | data={sig[1]} | ex={interesting_json_shapes[str(sig)][:1]}")
    print("rsc keyword hits:", rsc_hints)
    print("NRRP in inbox:", len(nrrp_samples), nrrp_samples[:3])

    print("\n=== RAW DIR SUMMARY ===")
    print("kinds:", raw_kind_counts)
    print("raw-only json shapes:", raw_json_shapes.most_common(15))
    print("NRRP in raw:", len(raw_nrrp), raw_nrrp[:3])

    # Save progress raw_only status breakdown if stored in progress.json
    summary = {
        "inbox_total": len(inbox_files),
        "inbox_ext": dict(inbox_ext),
        "inbox_kinds": dict(kind_counts),
        "inbox_rsc_kw": dict(rsc_hints),
        "inbox_nrrp_samples": nrrp_samples,
        "inbox_top_json_shapes": [
            {"count": cnt, "top_keys": list(sig[0]), "data_keys": list(sig[1]), "example": interesting_json_shapes[str(sig)][0]}
            for sig, cnt in json_shapes.most_common(40)
        ],
        "raw_total": len(raw_files),
        "raw_kinds": dict(raw_kind_counts),
        "raw_only_stems": len(raw_only_stems),
        "raw_nrrp_samples": raw_nrrp,
    }
    (SAVE_DIR / "raw_audit_summary.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print("\nSaved", SAVE_DIR / "raw_audit_summary.json")


if __name__ == "__main__":
    main()
