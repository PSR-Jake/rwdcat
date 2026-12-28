"""Build the non-WD background of Rea et al. (2026) Fig. 9 from a pinned local checkout.

Usage: python scripts/figure9_background.py /path/to/LPT_Review_2026
The upstream project is https://github.com/nandarea/LPT_Review_2026 (CC0-1.0).
Coordinates use the conventions in plot_sources.py and radio_xray_phase_space.ipynb.
"""
import argparse
import csv
import math
from pathlib import Path
import subprocess

from astropy import units as u
from astropy.table import Table

REVISION = "06351511c146739fb006b37a193d25038d14aa87"
FIGURE = "Figure9_Xray_Radio_phasespace"
OUTPUT = Path(__file__).resolve().parents[1] / "data" / "figure9_background.csv"
AREA_KPC = 4 * math.pi * u.kpc.to(u.cm) ** 2


def build(root):
    data = root / FIGURE / "data"
    rows = []

    def emit(group, name, x, y, limit, origin, row):
        # Apply the notebook's visible bounds before any frontend rescaling.
        if 1e-5 <= x <= 1e5 and 1e27 <= y <= 1e39:
            rows.append((group, name, float(x), float(y), limit, origin, row))

    for i, r in enumerate(Table.read(data / "stars.ecsv"), 1):
        emit("stars", r["Name"], r["radio"] / (4 * math.pi), r["xray"], "", "stars.ecsv", i)

    for i, r in enumerate(Table.read(data / "pulsars.ecsv"), 1):
        if r["upp_lim"] != 1:
            emit("pulsars", r["Name"], r["Lradio"], r["Lxray"] * 4 * math.pi, "", "pulsars.ecsv", i)

    for kind, group in [("BH", "bh"), ("NS", "ns"), ("AMXP", "amxp")]:
        filename = f"xrbs/lrlx_data_{kind}s.csv"
        for i, r in enumerate(Table.read(data / filename), 1):
            upper = "Lr" in r["uplim"]
            if upper and kind != "AMXP":
                continue
            # 5 GHz nu Lnu in erg/s. The authors assume a flat radio spectrum.
            x = r["Lr"] / 5e9 / (AREA_KPC * 1e-26)
            emit(group, r["Name"], x, r["Lx"], "x" if upper else "", filename, i)

    for i, r in enumerate(Table.read(data / "magnetars.txt", format="ascii"), 1):
        emit("magnetars", r["Name"], r["Fradio"] * r["d"]**2,
             AREA_KPC * r["Fxray"] * r["d"]**2, "x" if r["upp"] else "", "magnetars.txt", i)

    for filename, name in [
        ("J0901-4046.txt", "PSR J0901-4046"),
        ("J1745.txt", "GCRT J1745-3009"),
        ("GLEAM1627.txt", "GLEAM-X J1627-5235"),
        ("GPMJ1839.txt", "GPM J1839-10"),
        ("J1935+2148.txt", "ASKAP J1935+2148"),
    ]:
        psr = filename == "J0901-4046.txt"
        for i, r in enumerate(Table.read(data / filename, format="ascii"), 1):
            emit("pulsars" if psr else "lpt", name, r["radio"] * r["d"]**2,
                 AREA_KPC * r["xray"] * r["d"]**2, "" if psr else "y", filename, i)

    # The remaining points are literals in the pinned plotting routine and notebook.
    emit("lpt", "CHIME J0630+25", 0.6 / 0.0095 * 0.17**2,
         AREA_KPC * 4.5e-14 * 0.17**2, "y", "plot_sources.py", 599)
    emit("lpt", "GLEAM-X J1627-5235", 0.083, 1e29, "xy", "plot_sources.py", 678)
    for s, lx, limit in [(100, 1.1e33, ""), (1.43, 1.1e31, "y")]:
        emit("lpt", "ASKAP J1832-0911", s * 4.74**2, lx, limit, "radio_xray_phase_space.ipynb", 2)
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
    root = parser.parse_args().checkout.resolve()
    git = ["git", "-C", str(root)]
    if subprocess.check_output(git + ["rev-parse", "HEAD"], text=True).strip() != REVISION:
        parser.error(f"Expected upstream commit {REVISION}")
    subprocess.run(git + ["diff", "--exit-code", "HEAD", "--", FIGURE], check=True)
    result = build(root)
    with OUTPUT.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(["group", "name", "Snu_d2_mJy_kpc2", "Lx_erg_s", "limit_axes", "origin", "row"])
        writer.writerows(result)
    print(f"Wrote {len(result)} background points to {OUTPUT}")
