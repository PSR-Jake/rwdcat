"""Offline cross-check of DR4 X-ray exports. No generation code imported."""

import csv
import json
import math
from decimal import Decimal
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
assert len(systems) == 59 and len(flux) == 261 and len(lum) == 83
assert review.keys() <= flux.keys() and not flux.keys() & lum.keys()
assert ledger["M02733"]["parameter"] == "total_accretion_luminosity"
assert not {"M02733", "M00239"} & lum.keys()
assert Counter(r["kind"] for r in flux.values()) == dict(value=251, upper_limit=6, range=4)
assert Counter(r["rescaling_status"] for r in lum.values()) == dict(
    rescaled=54, recomputed=6, existing_retained=2, withheld=16, unavailable=5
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
    "takata18-xmm-fx": 3.2e-12,
}.items():
    close(flux[mid]["value"], v)
assert flux["takata18-xmm-fx"]["band"] == "0.15-12" and flux["takata18-xmm-fx"]["absorption"] == "unabsorbed"
assert lum["M07053"]["energy_type"] == "unspecified"
assert (
    lum["takata18-xmm-lx"]["energy_type"] == "band_limited"
    and lum["takata18-xmm-lx"]["energy_low_kev"] == "0.15"
    and lum["takata18-xmm-lx"]["energy_high_kev"] == "12.0"
    and lum["takata18-xmm-lx"]["absorption_convention"] == "unabsorbed"
    and lum["takata18-xmm-lx"]["instrument"] == "XMM-Newton EPIC"
    and lum["takata18-xmm-lx"]["rescaling_status"] == "recomputed"
)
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

# Ridder et al. arXiv:2303.01438v1 pp. 8–9. Check the printed transcription
# separately from the catalogue numbers and the human-readable detail string.

with (ROOT / "scripts/ridder_xray.csv").open() as stream:
    cells = list(csv.DictReader(stream))
papers = table("references", "id")
links = json.loads((DATA / "reference_links.json").read_text())["references"]
assert len(cells) == 118
assert Counter(c["status"] for c in cells) == dict(value=90, repeat=20, unavailable=8)
assert {c["measurement_id"] for c in cells if c["starred"] == "True"} == set(
    """
M01317 M01671 M01672 M03237 M02360 M02455 M02456 M02626 M03067
M05662 M03367 M05932 M05933 M06055 M06056 M03721 M03722 M03872 M03873
M04015 M06348 M04105 M04106 M04256 M06703 M06704 M06856 M06857""".split()
)
for t, n, narrow, broad in [("3", 28, 29, 24), ("4", 19, 20, 17)]:
    group = [c for c in cells if c["table"] == t]
    assert len({c["source_name"] for c in group}) == n
    assert Counter(c["band"] for c in group if c["measurement_id"]) == {"1-10": narrow, "0.1-10": broad}
    for i, c in enumerate(group):
        assert int(c["row"]) == i // 2 + 1 and c["band"] == ("1-10", "0.1-10")[i % 2]
        if c["continuation"] == "True":
            assert all(c[k] == group[i - 2][k] for k in ("source_name", "xray_ref"))
            if c["measurement_id"]:
                assert c["source_name"] in ("AR UMa", "SS Cyg")
        if c["status"] != "value":
            assert not c["measurement_id"] and c["printed_cell"] == "..."
            continue
        mid = c["measurement_id"]
        f, m = flux[mid], ledger[mid]
        assert f["band"] == c["band"] and f["source_name"] == c["source_name"] and f["kind"] == "value"
        for field in ("value", "error_minus", "error_plus"):
            assert (Decimal(f[field]) if f[field] else "") == (Decimal(c[field]) if c[field] else ""), mid
        assert f["ridder_printed_cell"] == c["printed_cell"] and f["ridder_starred"] == c["starred"].lower()
        # Read the typography used by the browser independently of the numeric columns.
        mantissa, power = c["printed_cell"].rstrip("*").split(" × ")
        exponent = int(power.translate(str.maketrans("⁻⁰¹²³⁴⁵⁶⁷⁸⁹", "-0123456789"))[2:])
        printed = [Decimal(x).scaleb(exponent) for x in re.findall(r"\d+(?:\.\d+)?", mantissa)]
        errors = [Decimal(f["error_plus"]), Decimal(f["error_minus"])] if f["error_plus"] else []
        if "±" in mantissa:
            assert errors[0] == errors[1]
            errors = errors[:1]
        assert printed == [Decimal(f["value"]), *errors], mid
        assert c["printed_cell"].endswith("*") == (c["starred"] == "True")
        assert (
            f["ridder_row"] == c["row"] and f["ridder_table"] == t and f["ridder_xray_ref"] == c["xray_ref"]
        )
        assert f["original_reference_key"] == papers[c["xray_ref"]]["key"] == c["original_reference_key"]
        assert f["compilation_reference_key"] == "Ridder+23"
        keys = [f["original_reference_key"], "Ridder+23"]
        if f["catalogue_reference_key"]:
            keys.append(f["catalogue_reference_key"])
        assert keys == [papers[k.strip()]["key"] for k in m["reference_ids"].split(";")]
        assert ";".join(keys) == m["reference_key"] == f["reference_key"] and "Hewitt+20" not in keys
        assert all(links[k]["url"] == index["references"][k] for k in keys)
assert {k for k, r in flux.items() if r["compilation_reference_key"]} == {
    k for k, r in flux.items() if r["check"] == "compilation"
} | {"M00413"}
assert papers["14"]["doi"] == "10.1111/j.1365-2966.2004.07242.x" and papers["20"]["doi"] == "10.1086/338103"
for key, fragment in {
    "2RXS_IXVel": "J/A%2BA/588/A103/cat2rxs&-c=123.82884",
    "2RXS_IMEri": "J/A%2BA/588/A103/cat2rxs",
    "4XMMDR11_IXVel": "IX/65/xmm4d11s&Source=201119710010001",
    "XMM4XMMDR11_V1323Her": "IX/65/xmm4d11s&Source=205012301010001",
    "4XMMDR11_BMCrB": "IX/65/xmm4d11s&Source=203008705010008",
    "2SXPS_CMPhe": "IX/58/2sxps&2SXPS=151324",
    "2SXPS_V347Pup": "IX/58/2sxps&2SXPS=142122",
}.items():
    assert fragment in links[key]["url"]
print("Ridder Tables 3 and 4 verified: 90 cells, 28 stars and 28 ellipses.")
