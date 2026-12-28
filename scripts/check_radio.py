"""Verify current radio products against the transcribed tables and the observation ledger."""

import csv
import json
from collections import Counter
from math import isclose
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT = HERE.parent / "data/gaia-dr4"


def read(path):
    with path.open(newline="") as stream:
        return list(csv.DictReader(stream))


def keyed(path, field):
    rows = read(path)
    index = {r[field]: r for r in rows}
    assert len(index) == len(rows) and "" not in index
    return index


def number(a, b):
    assert bool(a) == bool(b) and (not a or isclose(float(a), float(b), rel_tol=1e-12)), (a, b)


products = keyed(OUT / "radio_luminosities.csv", "radio_record_id")
sample = keyed(OUT / "radio_analysis_sample.csv", "radio_record_id")
ledger = keyed(OUT / "measurements.csv", "measurement_id")
references = keyed(OUT / "references.csv", "id")
cells = read(HERE / "ridder_radio.csv")
keys = dict(
    zip(
        "1 2 6 7 10 11 16 25".split(),
        "Abada-Simon+93 Barrett+20 Coppejans+15 Coppejans+16 Hewitt+20 Marsh+16 Russell+16 Ridder+23".split(),
    )
)
assert len(products) == 390 and len(sample) == 151
assert sample == {i: r for i, r in products.items() if r["recommended_group_representative"] == "True"}
assert len(ledger) == 5467
assert {m["measurement_id"] for m in ledger.values() if m["ridder_radio_ref"]} == {
    c["measurement_id"] for c in cells
}
assert {i for i, r in products.items() if r["ridder_table"]} == {c["radio_record_id"] for c in cells}
assert Counter(c["table"] for c in cells) == {"3": 32, "4": 27}
assert len({c["source_name"] for c in cells}) == 47
assert sum(c["continuation"] == "True" for c in cells) == 12
assert sum(c["band_cell"] == "." for c in cells) == 7
assert sum(c["ref_cell"] == "." for c in cells) == 10
assert {c["radio_record_id"] for c in cells if c["starred"] == "True"} == set(
    "R0008 R0016 R0017 R0019 R0024 R0038 M03042 R0050 R0058 R0072 R0074 R0075".split()
)
assert sum(c["upper_limit"] == "True" for c in cells) == 7
previous = None
differences = []
for c in cells:
    i = c["radio_record_id"]
    r = products[i]
    m = ledger[c["measurement_id"]]
    assert r["source_name"] == c["source_name"] == m["source_name"]
    assert r["primary_measurement_id"] == m["measurement_id"]
    assert r["publication_detection_status"] != "unknown"
    for field, resolved in [("band_cell", "band_ghz"), ("ref_cell", "radio_ref")]:
        if c[field] == ".":
            assert previous["source_name"] == c["source_name"] and previous[resolved] == c[resolved]
        else:
            assert c[field] == c[resolved]
    previous = c
    for field in (
        "table",
        "row",
        "radio_ref",
        "printed_cell",
        "starred",
        "upper_limit",
        "value_ujy",
        "error_minus_ujy",
        "error_plus_ujy",
        "band_ghz",
        "printed_key",
    ):
        assert r["ridder_" + field] == c[field], (i, field)
    assert r["ridder_printed_key"] == keys[c["radio_ref"]]
    actual = {"R0063": "6", "R0070": "2"}.get(i, c["radio_ref"])
    assert r["original_reference_key"] == m["original_reference_key"] == keys[actual]
    assert r["compilation_reference_key"] == m["compilation_reference_key"] == "Ridder+23"
    assert m["reference_key"].split(";") == [
        references[k.strip()]["key"] for k in m["reference_ids"].split(";")
    ]
    value = r["flux_limit_ujy"] or r["flux_value_ujy"]
    assert (r["censoring"] == "upper_limit") == (c["upper_limit"] == "True")
    if float(value) != float(c["value_ujy"]):
        differences.append(i)
    if c["native_ujy"] == "?":
        assert i in ("M03042", "R0076") and i not in sample and r["value_provenance"] == "compilation"
        number(value, c["value_ujy"])
    else:
        val, *err = c["native_ujy"].lstrip("<").split(":")
        number(value, val)
        assert isclose(
            float(m["upper_bound"] or m["value_numeric"]) * (1000 if m["unit"] == "mJy" else 1), float(val)
        )
        for side in ("minus", "plus"):
            number(r["flux_error_" + side + "_ujy"], err[0] if err else "")
    band = c["native_ghz"].split("-")
    if len(band) == 1:
        number(r["frequency_ghz"], band[0])
    else:
        number(r["frequency_low_ghz"], band[0])
        number(r["frequency_high_ghz"], band[1])
assert differences == ["R0050", "R0061"]
assert products["R0056"]["input_measurement_ids"] == "M03710" and products["R0056"]["time_iso"].startswith(
    "2018-10-31"
)
number(products["M03709"]["flux_limit_ujy"], "600")
assert not products["M03709"]["frequency_ghz"] and "2008" in products["M03709"]["epoch_text"]
assert "13B" in products["R0016"]["observation_group_id"]
assert (
    "2015-01-07" in ledger["M06164"]["epoch_or_state"] and "2015-01-06" in ledger["M06165"]["epoch_or_state"]
)
assert "Koerding" not in products["R0072"]["reference_keys"]
assert products["R0076"]["flux_uncertainty_representation"] == "reported_range"
assert not products["R0076"]["flux_error_minus_ujy"]
for k, v in [("R0065", "10.2"), ("R0083", "11.4"), ("v1084-vla-summary", "7.8")]:
    number(products[k]["flux_limit_ujy"], v)
    assert products[k]["limit_sigma"] == "3"
assert products["v1084-vla-summary"]["related_radio_records"] == "R0065; R0083"
assert not {"v1084-vla-summary", "M03473", "M03709"} & sample.keys()
# AR Sco epoch resolution, 219.609 GHz SMA frequency, and archival FIRST 1.4 GHz detection.
for rid, iso, in_sample in [
    ("M07033", "2016-10-20", True),
    ("M07034", "2016-10-20", False),
    ("M07037", "2022-04-09", True),
    ("M07040", "2022-05-16", True),
]:
    assert products[rid]["time_iso"] == iso and products[rid]["independence_status"] == "observation_context_identified"
    assert (rid in sample) == in_sample
assert products["M07033"]["observation_group_id"] == products["M07034"]["observation_group_id"]
assert products["M07037"]["observation_group_id"] != products["M07040"]["observation_group_id"]
number(products["M07037"]["frequency_ghz"], "219.609")
assert products["M07037"]["frequency_scaled_status"] == "available" and products["M07037"]["nu_lnu_value_erg_s"]
assert "marsh16-first-1p4ghz" in sample and products["marsh16-first-1p4ghz"]["telescope"] == "VLA / FIRST"
number(products["marsh16-first-1p4ghz"]["flux_value_ujy"], "8000")
number(products["marsh16-first-1p4ghz"]["flux_error_minus_ujy"], "300")
number(products["marsh16-first-1p4ghz"]["frequency_ghz"], "1.4")
# Mason & Gray (2007) Table 1 (LW Cam M00783) and Table 2 (AR UMa M01437 subset).
m783 = products["M00783"]
number(m783["flux_limit_ujy"], "140")
assert m783["limit_sigma"] == "4" and m783["value_provenance"] == "original"
assert m783["original_reference_key"] == "MasonGray+07" and not m783["compilation_reference_key"]
assert m783["time_iso"] == "2003-10-16" and "M00783" in sample
assert products["M01437"]["parent_record_id"] == "M01436"
assert products["M01437"]["independence_status"] == "dependent_subset" and "M01437" not in sample
assert products["M01438"]["independence_status"] == "dependent_summary" and "M01438" not in sample

# Single-circular-polarization-channel Barrett+17 rows and V1323 Her Obs-ID grouping.
for rid, ch in [
    ("M00551", "LCP"), ("M02247", "RCP"), ("M07364", "RCP"), ("M02363", "RCP"), ("M02497", "LCP"), ("M02501", "RCP"),
    ("M00552", "LCP"), ("M00553", "LCP"), ("M02365", "RCP"), ("M02510", "LCP"), ("M02511", "RCP"),
]:
    r = products[rid]
    assert r["polarization_channel"] == ch, rid
    assert r["total_intensity_status"] == "single_circular_polarization_channel_stokes_i_unconfirmed", rid
    assert "single_polarization_channel_stokes_i_unconfirmed" in r["quality_flags"], rid
    assert r["eligibility_status"] == "eligible" and rid not in sample, rid
assert products["M07364"]["parent_record_id"] == "M02247" and products["M07364"]["related_radio_records"] == "M02247"
number(products["M07364"]["flux_value_ujy"], "90")
number(products["M07364"]["flux_error_minus_ujy"], "31")
number(products["M07364"]["frequency_ghz"], "21.1")
for rid in ("M02497", "M02505", "M02506", "M02510"):
    assert products[rid]["observation_group_id"].endswith("/Barrett+17_V1323Her/2015-03-09"), rid
for rid in ("M02501", "M02507", "M02508", "M02509", "M02511"):
    assert products[rid]["observation_group_id"].endswith("/Barrett+17_V1323Her/2015-03-10"), rid
assert "M02505" in sample and "M02508" in sample
assert not {"M02506", "M02507", "M02509", "M02510", "M02511"} & sample.keys()
for rid, sens in [("M02506", "63"), ("M02507", "33")]:
    bg = products[rid]
    assert bg["eligibility_status"] == "ineligible", rid
    assert bg["eligibility_reason"] == "background_region_sensitivity_not_source_upper_limit", rid
    assert bg["censoring"] == "none" and not bg["flux_limit_ujy"] and not bg["flux_value_ujy"], rid
    assert not bg["lnu_limit_erg_s_hz"] and not bg["nu_lnu_limit_erg_s"], rid
    number(bg["background_sensitivity_3sigma_ujy"], sens)
    assert "background_region_sensitivity_not_source_non_detection" in bg["quality_flags"], rid

for item in read(HERE / "radio_subsets.csv"):
    r = products[item["id"]]
    assert item["id"] not in sample and r["related_radio_records"] == item["parents"]
    assert r["primary_measurement_id"] in ledger
    number(r["flux_value_ujy"] or r["flux_limit_ujy"], item["value_ujy"].lstrip("<"))
    number(r["flux_error_minus_ujy"], item["error_ujy"])
    number(r["image_rms_ujy_beam"], item["rms_ujy_beam"])
groups = Counter(r["observation_group_id"] for r in products.values())
site = json.loads((OUT / "index.json").read_text())
seen = set()
for system in site["systems"]:
    bundle = json.loads((OUT / "sources" / (system["token"] + ".json")).read_text())
    for r in bundle["radio"]:
        rid = r["radio_record_id"]
        assert rid not in seen and r == products[rid]
        assert int(r["rows_per_observation_group"]) == groups[r["observation_group_id"]]
        assert r["original_reference_key"] in site["references"]
        if r["compilation_reference_key"]:
            assert r["compilation_reference_key"] in site["references"]
        seen.add(rid)
assert seen == products.keys()
print(
    "PASS: 59 radio rows, 12 stars, 7 limits, 57 native numeric checks, 2 compilation-only values,",
    len(products),
    "products and",
    len(sample),
    "representatives.",
)
