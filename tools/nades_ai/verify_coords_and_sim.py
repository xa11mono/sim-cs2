import json
import math
from pathlib import Path

OUT = Path(r"c:\Users\Mono\Desktop\NadesImporter-v043\output")
SIM = Path(r"C:\Projects\sim-cs2-v647a")
SAVE = SIM / "data" / "nades_ai"


def read_map3d_meta(map_name):
    p = SIM / "data" / "maps" / map_name / "map3d.json"
    d = json.loads(p.read_text(encoding="utf-8", errors="ignore"))
    return {
        "W": float(d["W"]),
        "cell": float(d["cell"]),
        "unit": float(d["unit"]),
        "X0": float(d["pos_x"]),
        "Y0": float(d["pos_y"]),
    }


def main():
    m3_meta = {m: read_map3d_meta(m) for m in ("mirage", "ancient")}
    print("map3d meta:", json.dumps(m3_meta, indent=2))

    lineups = json.loads((OUT / "lineups.json").read_text(encoding="utf-8"))
    instas = json.loads((OUT / "instas.json").read_text(encoding="utf-8"))

    # Verify relationship between world_origin_xyz, origin_radar, and m3Game/m3Radar
    # Test: nades.ai radar_xy * 2 vs sim_radar = [(wx - X0)*cell/unit, (Y0 - wy)*cell/unit]
    errs = {"mirage": [], "ancient": []}
    fit_data = {"mirage": [], "ancient": []}
    for k, rec in lineups.items():
        mp = (rec.get("maps") or ["?"])[0]
        f = rec.get("fields", {})
        wo = f.get("world_origin_xyz")
        # take highest precision origin_radar from provider_payload.radar if missing in fields
        ordr = f.get("origin_radar")
        if not ordr:
            for sid, lm in rec.get("observations", {}).items():
                for loc, val in lm.items():
                    if isinstance(val, dict):
                        r = ((val.get("provider_payload") or {}).get("radar") or {}).get("origin")
                        if isinstance(r, dict) and r.get("x") is not None:
                            ordr = r
                            break
                if ordr:
                    break
        if mp in m3_meta and wo and ordr and "X0" in m3_meta[mp]:
            M = m3_meta[mp]
            sx = (wo["x"] - M["X0"]) * M["cell"] / M["unit"]
            sy = (M["Y0"] - wo["y"]) * M["cell"] / M["unit"]
            dx = sx - ordr["x"] * 2.0
            dy = sy - ordr["y"] * 2.0
            errs[mp].append((dx, dy, math.hypot(dx, dy)))
            fit_data[mp].append((wo["x"], wo["y"], ordr["x"], ordr["y"], sx, sy))

    for mp, lst in errs.items():
        if lst:
            dxs = [e[0] for e in lst]
            dys = [e[1] for e in lst]
            hs = [e[2] for e in lst]
            print(f"{mp}: N={len(lst)} avg_dx={sum(dxs)/len(dxs):.4f} avg_dy={sum(dys)/len(dys):.4f} min_h={min(hs):.4f} max_h={max(hs):.4f}")
            # Fit linear regression wx = a + b * ox, wy = c + d * oy
            fd = fit_data[mp]
            oxs = [x[2] for x in fd]
            oys = [x[3] for x in fd]
            wxs = [x[0] for x in fd]
            wys = [x[1] for x in fd]
            # simple slope via covariance
            mx, my = sum(oxs)/len(oxs), sum(wxs)/len(wxs)
            bx = sum((a-mx)*(b-my) for a,b in zip(oxs, wxs)) / sum((a-mx)**2 for a in oxs)
            ax = my - bx * mx
            mx2, my2 = sum(oys)/len(oys), sum(wys)/len(wys)
            by = sum((a-mx2)*(b-my2) for a,b in zip(oys, wys)) / sum((a-mx2)**2 for a in oys)
            ay = my2 - by * mx2
            max_fit_err = max(math.hypot(wx - (ax + bx*ox), wy - (ay + by*oy)) for wx, wy, ox, oy, _, _ in fd)
            print(f"  {mp} nades.ai radar->world linear fit: wx = {ax:.4f} + {bx:.6f}*ox, wy = {ay:.4f} + {by:.6f}*oy (max_err={max_fit_err:.4f} units)")

    # Check instas spawn points vs sim-cs2 spawnSpots in map.json
    for mp in ("mirage", "ancient"):
        mj = json.loads((SIM / "data" / "maps" / mp / "map.json").read_text(encoding="utf-8"))
        M = m3_meta[mp]
        print(f"{mp} sim spawnSpots counts: CT={len(mj['spawnSpots']['CT'])}, T={len(mj['spawnSpots']['T'])}, spawnFix={mj.get('spawnFix')}")
        insta_pts = []
        for ik, irec in instas.items():
            if (irec.get("maps") or ["?"])[0] == mp:
                f = irec.get("fields", {})
                lu_wo = lineups[ik]["fields"]["world_origin_xyz"] if ik in lineups else None
                lu_sd = lineups[ik]["fields"]["side"] if ik in lineups else None
                insta_pts.append((ik, lu_sd, f.get("spawn_index"), lu_wo))
        print(f"  {mp} instas count={len(insta_pts)}, first 3:", insta_pts[:3])

    # Inspect sim-cs2 existing lineups, tactics, ctSetups counts
    for mp in ("mirage", "ancient"):
        lj = json.loads((SIM / "data" / "maps" / mp / "lineups.json").read_text(encoding="utf-8"))
        tj = json.loads((SIM / "data" / "maps" / mp / "tactics.json").read_text(encoding="utf-8"))
        print(f"{mp} sim existing: lineups pro={len(lj.get('pro',[]))}, proExtra={len(lj.get('proExtra',[]))}, baked={len(lj.get('baked',[]))}; tTactics={len(tj.get('tTactics',[]))}, ctSetups={len(tj.get('ctSetups',[]))}")


if __name__ == "__main__":
    main()
