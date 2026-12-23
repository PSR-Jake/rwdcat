"""Offline cross-check of DR4 X-ray exports. No generation code imported."""

import csv
import json
import math
import re
from collections import Counter
from pathlib import Path
from statistics import median

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/gaia-dr4"


def table(name, key="measurement_id", folder=DATA):
    with (folder / (name + ".csv")).open(encoding="utf8") as src:
        rows = list(csv.DictReader(src))
    result = {row[key]: row for row in rows}
    assert len(rows) == len(result), name
    return result


def close(a, b, tol=1e-8):
    assert math.isclose(float(a), float(b), rel_tol=tol), (a, b)


ledger = table("measurements")
systems = table("systems", "source_id")
review = table("xray_flux_review", folder=ROOT / "scripts")
flux = table("xray_fluxes")
lum = table("xray_luminosities")
assert len(systems) == 59 and len(flux) == 260 and len(lum) == 82
assert review.keys() <= flux.keys() and not flux.keys() & lum.keys()
assert ledger["M02733"]["parameter"] == "total_accretion_luminosity"
assert not {"M02733", "M00239"} & lum.keys()
assert Counter(r["kind"] for r in flux.values()) == dict(value=250, upper_limit=6, range=4)
assert Counter(r["rescaling_status"] for r in lum.values()) == dict(
    rescaled=54, recomputed=5, existing_retained=2, withheld=16, unavailable=5
)
html = (ROOT / "index.html").read_text()
assert f"{len(systems)} rows · {len(next(iter(systems.values())))} cols" in html
n_lum = sum(r["availability"] == "available" for r in lum.values())
assert f"{len(flux)} fluxes · {n_lum} luminosities" in html
index = json.loads((DATA / "index.json").read_text())
for row, full in zip(json.loads((DATA / "xray.json").read_text()), lum.values(), strict=True):
    assert all(v == full[k] for k, v in row.items())
    assert row["alternative_evaluation"] == full["alternative_evaluation"]
for s in index["systems"]:
    sid = s["source_id"]
    data = json.loads((DATA / "sources" / (s["token"] + ".json")).read_text())
    refs = {r["key"] for r in data["evidence"]["references"]}
    assert len(data["evidence"]["measurements"]) == int(s["ledger_measurement_count"])
    for field, rows in [("xray_flux", flux), ("xray", lum)]:
        selected = [r for r in rows.values() if r["source_id"] == sid]
        for detail, full in zip(data[field], selected, strict=True):
            assert {k: str(v) for k, v in detail.items() if v != ""} == {
                k: v for k, v in full.items() if v != ""
            }, (field, sid)
        for r in selected:
            assert ledger[r["measurement_id"]]["source_id"] == sid
            if r.get("availability") == "unavailable":
                continue
            assert r["instrument"] and (r.get("location") or r["evidence_location"])
            keys = {k.strip() for k in (r.get("reference_key") or r["reference_keys"]).split(";")}
            assert keys <= refs and all(index["references"][k].startswith("http") for k in keys), keys
    f = data["xray_flux"]
    available = [r for r in data["xray"] if r["availability"] == "available"]
    flags = dict(
        has_xray_data=bool(f or available),
        has_xray_flux=bool(f),
        has_xray_luminosity_evidence=bool(available),
        available_xray_flux_record_count=len(f),
        available_xray_luminosity_record_count=len(available),
        has_xray_luminosity_at_adopted_distance=any(r["rescaling_status"] != "withheld" for r in available),
        xray_observation_group_count=len({r["observation_group_id"] for r in available}),
    )
    for k, v in flags.items():
        assert s[k] == systems[sid][k] == str(v), (sid, k)
    assert bool(f) == (s["source_name"] != "Her 1")

# Check the ledger independently of display labels, including upper-bound-only rows.
for mid, raw in ledger.items():
    if (
        "xray" in raw["parameter"]
        and "erg" in raw["unit"]
        and any(raw[k] for k in ("value_numeric", "upper_bound", "lower_bound"))
    ):
        assert mid in flux or mid in lum, mid
close(flux["M05800"]["upper"], 1e-11)
native = 0
for mid, r in flux.items():
    raw = ledger[mid]
    factor = re.match(r"(?:10\^|1e)(-\d+) ", raw["unit"])
    scale = 10 ** int(factor[1]) if factor else 1
    close(r["scale"], scale)
    assert r["unit"] == "erg cm-2 s-1" and r["band"] and r["absorption"]
    for key, src in dict(
        value="value_numeric",
        upper="upper_bound",
        lower="lower_bound",
        error_minus="error_minus",
        error_plus="error_plus",
    ).items():
        if key == "value" and r["kind"] != "value":
            assert not r[key]
            continue
        assert bool(r[key]) == bool(raw[src]), (mid, key)
        if r[key]:
            close(r[key], scale * float(raw[src]))
    if r["check"] == "catalogue":
        native += 1
        for k, col in [
            ("value", "native_value"),
            ("error_minus", "native_minus"),
            ("error_plus", "native_plus"),
        ]:
            if review[mid][col]:
                close(r[k], review[mid][col], 0.002)
assert native == 32

# Literal transcription checks independent of the unit parser and the ledger.
for mid, v in {
    "M00319": 1.7e-12,
    "M00235": 1.1e-12,
    "M07158": 1.23e-12,
    "M02909": 1.7e-11,
    "M03119": 5.5e-13,
    "M03120": 1.1e-12,
    "M03122": 3.6e-12,
    "M01453": 4.59e-10,
    "hs0922-bright-fx": 5.8e-14,
    "hs0922-faint-bol": 3.3e-14,
    "ipc-2255-obs": 6.4e-12,
    "ipc-1749-obs": 7.5e-12,
    "ipc-10113-obs": 2.19e-11,
    "M06205": median([1.7, 1.9, 1.8, 1.8, 1.9, 1.8, 2.3]) * 1e-11,
    "M06207": median([2.8, 3.2, 3, 3.1, 3.2, 3, 3.9]) * 1e-11,
}.items():
    close(flux[mid]["value"], v)
assert lum["M03871"]["energy_low_kev"] == "2" and lum["M03871"]["energy_high_kev"] == "10"
assert lum["M04373"]["absorption_convention"] == "unabsorbed"
assert {mid for mid, r in lum.items() if r["alternative_evaluation"] == "true"} == {
    "M04492",
    "M04493",
    "M06053",
    "M06345",
}
for mid, r in lum.items():
    if r["original_representation"] == "log10":
        close(r["value"], 10 ** float(r["original_value"]))
    if r["rescaling_status"] in ("recomputed", "existing_retained"):
        parent = flux[r["input_flux_measurement_id"]]
        assert parent["source_id"] == r["source_id"]
        factor = 4 * math.pi * (float(r["preferred_distance_pc"]) * 3.085677581491367e18) ** 2
        close(
            r["at_adopted_value_erg_s"] or r["at_adopted_limit_erg_s"],
            factor * float(parent["value"] or parent["upper"]),
        )
        for sign in ["minus", "plus"]:
            if parent["error_" + sign]:
                close(r["flux_only_error_" + sign + "_erg_s"], factor * float(parent["error_" + sign]))
close(lum["M07338"]["limit_value"], 4.6e31)
close(4 * math.pi * (3600 * 3.085677581491367e18) ** 2 * float(flux["M07337"]["upper"]), 4.96e31, 0.001)
close(lum["mo26-xray-1kpc"]["original_value"], 3e30)
print(
    f"Verified {len(systems)} systems, {len(flux)} fluxes ({native} native catalogue), {len(lum)} luminosity rows including placeholders."
)
