"""Reviewed radio corrections applied only to the current DR4 release."""

import re
from pathlib import Path

from phase_b.common import index, read_csv

ADS_PDFS = {
    "Abada-Simon+93": "1993ApJ...406..692A",
    "Dulk+83_AMHer": "1983ApJ...273..249D",
    "Bastian+88_AEAqr": "1988ApJ...324..431B",
    "BookbinderLamb+87_AEAqr": "1987ApJ...323L.131B",
    "Pavelin+94_STLMi": "1994MNRAS.269..779P",
}
VIZIER = "https://vizier.cfa.harvard.edu/viz-bin/"
REFERENCE_URLS = {key: "https://articles.adsabs.harvard.edu/pdf/" + bib for key, bib in ADS_PDFS.items()}
REFERENCE_URLS.update(
    {
        "Barrett17_CDS_V1007Her": VIZIER + "asu-tsv?-source=J/AJ/154/252/table34&GCVS=V1007%20Her",
        "VizieRBarrett17_V1323Her": VIZIER + "VizieR?-source=J/AJ/154/252",
        "VizieR_Barrett17_UZFor": VIZIER + "VizieR?-source=J/AJ/154/252",
    }
)


def review_reference(row):
    key = row["key"]
    if key in REFERENCE_URLS:
        row.update(
            public_reference_url=REFERENCE_URLS[key],
            public_reference_link_role="article_pdf" if key in ADS_PDFS else "catalogue",
            public_reference_link_status="checked",
            release_link_repair_note="Verified article scan or CDS catalogue mirror.",
        )
    if key == "Hewitt+20":
        row["note"] = row["note"].replace("0.43-2.1 GHz", "0.856–1.712 GHz (nominal, §3)")


CELLS = index(read_csv(Path(__file__).with_name("ridder_radio.csv")), "radio_record_id")
COMPILED = {"R0076", "M03042"}
REPEATS = {"M01987": "R0024", "M02802": "R0038"}
STACK = "v1084-vla-summary"
SECOND = "v1084-vla-obs2"
FIRST_ARSCO = "marsh16-first-1p4ghz"
FIRST_ARSCO_EPOCH = "Archival FIRST survey (epoch unspecified in Marsh+16)"
FIRST_ARSCO_NOTE = (
    "Printed as FIRST 1.4 GHz (8.0 ± 0.3 mJy) in Marsh+16 Extended Data Table 3 without an epoch; "
    "Stanway+18 §2 notes archival 1.4 GHz NVSS flux is blended with a 3.49 ± 0.08 mJy neighbor 14.3″ away."
)
ARSCO_EPOCHS = {
    "M07033": ("2016-10-20", "Marcote+17_ARSco", "True"),
    "M07034": ("2016-10-20", "Marcote+17_ARSco", "False"),
    "M07037": ("2022-04-09", "BarrettGurwell+25_ARSco", "True"),
    "M07040": ("2022-05-16", "BarrettGurwell+25_ARSco", "True"),
}
IX_TIME = "2018-10-31T00:44:37.1Z"
IX_EPOCH = "2018-10-31 00:44:37.1 UTC; 6246 s on source"
PAIR = "2014-03-22 and 2014-03-31"
STACK_NOTE = (
    "Two-epoch summary reported in the abstract. Imaging combination procedure unspecified. "
    "Shares both observations. Excluded from the independent sample."
)
EXACT_X = {"R0047", "R0048", "R0059", "R0060", "R0082", "R0087", "M06021", "M05917", "M05918"}


def replace_text(row, changes):
    for field, value in row.items():
        if isinstance(value, str):
            for old, new in changes.items():
                value = value.replace(old, new)
            row[field] = value


def correct_epoch_and_band(row):
    key = row.get("measurement_id") or row.get("record_id")
    if key in (
        "M05946",
        "M06019",
        "M06020",
        "M06021",
        "M06022",
        "M06023",
        "M06024",
        "M06025",
        "M06026",
        "R0054",
        "R0055",
    ):
        replace_text(
            row,
            {
                "2015-03-08": "2014-11-23",
                "2015-03-09": "2014-11-24",
                "2015 superoutburst": "2014 superoutburst",
                "12.024": "12.022",
            },
        )
    if row.get("measurement_id") in ("M01290", "M01291", "M01292", "M01293", "M01294") or row.get(
        "record_id"
    ) in ("M01291", "M01292", "M01293"):
        replace_text(row, {"2015A": "2013B"})


def ledger(rows, ids):
    by_id = index(rows, "measurement_id")
    for mid in ("M06164", "M06165", "M06212"):
        if mid in by_id:
            replace_text(
                by_id[mid],
                {"2015-12-02": "2015-01-05", "2015-12-03": "2015-01-06", "2015-12-04": "2015-01-07"},
            )
    for row in rows:
        correct_epoch_and_band(row)
        if row["measurement_id"] in ("M03590", "M03711", "M06435", "M06545"):
            row.update(
                value_text="0.856–1.712",
                method="Nominal MeerKAT setup from 1.284 GHz ± 0.428 GHz",
                assumption="856 MHz total bandwidth in §3. The subband discussion says 865 MHz. "
                "The 0.43–2.1 GHz label is from Ridder Table 4.",
                location="§3 and Table 3",
                uncertainty_convention="Nominal receiver band, not measured usable coverage",
            )
            if row["measurement_id"] == "M06435":
                row["assumption"] += " Subband centers at 1.070 and 1.498 GHz."
        if row["measurement_id"] == "M05644":
            row["assumption"] = "Compilation band only. Use the Hewitt §3 setup for the measurement."
        if row["measurement_id"] in ("M03355", "M03356"):
            row.update(
                assumption="Table 4 lists RX And observation 2 during the flare. "
                "The note mentions combining observations for SNR, not combining different sources.",
                adoption_reason="Dependent spectral fit data for RX And only.",
            )
        if row["measurement_id"] in ("M04002", "M04216", "M04222"):
            values = [v for v in SUBSETS.values() if v["ledger_id"] == row["measurement_id"]]
            row["value_text"] = "; ".join(
                f"{v['low_ghz']}–{v['high_ghz']} GHz: {v['value_ujy']} (RMS {v['rms_ujy_beam']})"
                for v in values
            )
            row["uncertainty_convention"] = "Image RMS, not fitted errors"
    for mid in ("M03338", "M03339", "M03832", "M03836", "M03840", "M06021"):
        if mid in by_id:
            replace_text(by_id[mid], {"7.976–12.024": "7.976–12.022", "7.976-12.024": "7.976-12.022"})
    if "M04095" in by_id:
        for mid, limit, epoch, location, note in [
            (
                SECOND,
                "11.4",
                "2014-03-31 14:20:34 UT; exposure 2126 s",
                "Tables 2–3, observation 2",
                "3 × 3.8 µJy/beam. RMS in M04100.",
            ),
            (STACK, "7.8", PAIR, "Abstract and Tables 2–3", STACK_NOTE),
        ]:
            rows.append(
                dict(
                    by_id["M04095"],
                    measurement_id=mid,
                    upper_bound=limit,
                    epoch_or_state=epoch,
                    location=location,
                    assumption=note,
                    adoption_reason=note,
                    verification_status="original_full_text_checked",
                    research_date="2026-12-24",
                )
            )
    if "M07023" in by_id:
        rows.append(
            {
                **dict.fromkeys(rows[0], ""),
                "source_id": by_id["M07023"]["source_id"],
                "source_name": by_id["M07023"]["source_name"],
                "parameter": "radio_flux_density",
                "component": "system",
                "value_numeric": "8.0",
                "unit": "mJy",
                "error_minus": "0.3",
                "error_plus": "0.3",
                "uncertainty_convention": "Reported archival survey uncertainty in Marsh+16 Extended Data Table 3",
                "method": "Archival FIRST 1.4-GHz (21 cm) survey flux quoted in Marsh+16",
                "assumption": FIRST_ARSCO_NOTE,
                "epoch_or_state": FIRST_ARSCO_EPOCH,
                "reference_key": "Marsh+16",
                "reference_ids": ids["Marsh+16"],
                "location": "Extended Data Table 3 and Methods",
                "verification_status": "original_full_text_checked",
                "research_date": "2026-12-25",
                "is_derived": "false",
                "adoption_reason": "Archival 1.4 GHz detection from Marsh+16 Extended Data Table 3.",
                "measurement_id": FIRST_ARSCO,
                "source_membership": "Member",
                "public_property_group": "Radio flux density or pulse brightness",
                "evidence_label": "Original source text checked",
                "public_limit_label": "No limit flag",
                "public_uncertainty_label": "Reported archival survey uncertainty in Marsh+16 Extended Data Table 3",
            }
        )

    for cell in CELLS.values():
        m = by_id.get(cell["measurement_id"])
        if not m:
            continue
        refs = list(dict.fromkeys([cell["original_key"], "Ridder+23"]))
        m.update(
            original_reference_key=refs[0],
            compilation_reference_key="Ridder+23",
            reference_key=";".join(refs),
            reference_ids="; ".join(ids[k] for k in refs),
            ridder_radio_ref=cell["radio_ref"],
            ridder_table=cell["table"],
            ridder_row=cell["row"],
            ridder_starred=cell["starred"].lower(),
            ridder_printed_cell=cell["printed_cell"],
        )


def expanded(rows):
    """Promote the separate ATCA limit, add a dependent VLA summary, resolve AR Sco epochs, and add FIRST 1.4 GHz."""
    for r in rows:
        key = r["radio_record_id"]
        if key in ARSCO_EPOCHS:
            iso, ref, rep = ARSCO_EPOCHS[key]
            r = dict(
                r,
                time_iso=iso,
                observation_context=iso,
                observation_group_id=f"OBS:{r['source_id']}/{ref}/{iso}",
                independence_status="observation_context_identified",
                recommended_group_representative=rep,
            )
        yield r
        if key == "R0076":
            row = dict.fromkeys(r, "")
            row.update(
                product_id="RAD:" + FIRST_ARSCO,
                record_id=FIRST_ARSCO,
                radio_record_id=FIRST_ARSCO,
                source_id=r["source_id"],
                source_name=r["source_name"],
                primary_measurement_id=FIRST_ARSCO,
                input_measurement_ids=FIRST_ARSCO,
                observation_id=FIRST_ARSCO,
                equivalence_group_id="EQ:" + FIRST_ARSCO,
                observation_context="FIRST-archival",
                observation_group_id=f"OBS:{r['source_id']}/Marsh+16/FIRST",
                relationship_role="measurement",
                independence_status="observation_context_identified",
                rows_per_observation_group="1",
                primary_reference_key="Marsh+16",
                reference_keys="Marsh+16",
                evidence_location="Extended Data Table 3 and Methods",
                observable="flux_density",
                statistic="unspecified",
                scope="continuum_image",
                rawdog_evidence_class="Secure reported detection",
                publication_detection_status="detection",
                censoring="none",
                conditional_limit="False",
                eligibility_status="eligible",
                frequency_ghz="1.4",
                frequency_reference_type="stated_observing_frequency",
                frequency_reference_source="Marsh+16",
                frequency_evidence_location="Extended Data Table 3",
                emission_category="continuum",
                epoch_text=FIRST_ARSCO_EPOCH,
                flux_value_ujy="8000.0",
                flux_error_minus_ujy="300.0",
                flux_error_plus_ujy="300.0",
                flux_uncertainty_basis="original_convention",
                flux_uncertainty_convention="Reported archival survey uncertainty in Marsh+16 Extended Data Table 3",
                flux_uncertainty_representation="reported_offsets",
                flux_origin="standardized_flux_density",
                frequency_scaled_status="available",
                method="isotropic_equivalent_4pi_d_squared_snu",
                recommended_group_representative="True",
            )
            yield row
            continue
        if key not in ("R0056", "R0065"):
            continue
        ix = key == "R0056"
        mid = "M03709" if ix else STACK
        ref = "Koerding+11_IXVel" if ix else "Coppejans+15"
        context = "2008" if ix else "2014-03-pair"
        # Do not inherit single-epoch RMS, dates, confidence or frequency from the template.
        row = dict.fromkeys(r, "")
        row.update(
            product_id="RAD:" + mid,
            record_id=mid,
            radio_record_id=mid,
            source_id=r["source_id"],
            source_name=r["source_name"],
            primary_measurement_id=mid,
            input_measurement_ids=mid,
            observation_id=mid,
            equivalence_group_id="EQ:" + mid,
            observation_context=context,
            observation_group_id=f"OBS:{r['source_id']}/{ref}/{context}",
            relationship_role="measurement" if ix else "aggregate",
            independence_status="observation_context_identified" if ix else "dependent_summary",
            rows_per_observation_group="1",
            primary_reference_key=ref,
            reference_keys=ref,
            evidence_location="§2.3" if ix else "Abstract and Tables 2–3",
            epoch_text="2008; nearby confusing source" if ix else PAIR,
            flux_limit_ujy="600" if ix else "7.8",
            limit_sigma="" if ix else "3",
            flux_uncertainty_convention="Confidence unspecified" if ix else "3σ imaging upper limit",
            quality_flags="confusion_limited" if ix else "point_source_approximation; dependent_summary",
            frequency_scaled_status="reference_frequency_unavailable",
            recommended_group_representative="False",
        )
        for field in (
            "observable",
            "statistic",
            "scope",
            "publication_detection_status",
            "censoring",
            "emission_category",
            "rawdog_evidence_class",
            "eligibility_status",
            "flux_origin",
            "method",
            "flux_uncertainty_representation",
        ):
            row[field] = r[field]
        if not ix:
            for field in (
                "frequency_low_ghz",
                "frequency_high_ghz",
                "frequency_bounds_type",
                "frequency_evidence_location",
                "frequency_reference_source",
            ):
                row[field] = r[field]
        yield row


def telescope(row, method):
    if row["radio_record_id"] == FIRST_ARSCO:
        return "VLA / FIRST"
    key = row["primary_reference_key"]
    if key.startswith(
        (
            "Barrett+",
            "Barrett17_",
            "VizieRBarrett",
            "VizieR_Barrett",
            "Coppejans+",
            "Ridder+26",
            "Mason+",
            "MasonGray+",
            "Bastian+",
            "Bookbinder",
            "Dulk+",
        )
    ):
        return "VLA"
    if key in ("Pavelin+94_STLMi", "Fender+19_SSCyg", "Rose+26"):
        return {"Pavelin+94_STLMi": "Jodrell Bank BBI", "Fender+19_SSCyg": "AMI-LA", "Rose+26": "ASKAP"}[key]
    if key == "Abada-Simon+93":
        return {87.7: "IRAM PdBI", 240: "CSO"}.get(row["frequency_ghz"], "VLA")
    if key == "Ridder+23":
        return {"R0076": "ATCA", "M03042": "VLA", "M01987": "VLA", "M02802": "VLA"}.get(
            row["radio_record_id"], "VLA / VLASS"
        )
    if key in ("Hewitt+20", "CastroSegura+20_V341Ara", "Madzime+21_AEAqr", "Pelisoli+23"):
        return "MeerKAT"
    if key.startswith("Koerding+11"):
        return "ATCA"
    if key == "deRuiter+25":
        return "LOFAR"
    match = re.search(
        r"\b(MeerKAT|ASKAP|ATCA|VLBA|WSRT|EVN|MWA|VLA|SMA|LOFAR|LBA)\b", method + " " + row["epoch_text"]
    )
    return match[1] if match else ""


# Textual setup evidence does not assign a luminosity reference frequency.
BAND_LABELS = {
    "C band": "M00551 M00552 M00553 M00556 M00557 M01537 M01543 M02505 M02507 M02511",
    "X band": "M01539 M01545 M02363 M02365 M02367 M02506 M02508 M02510 M03147 M03243 M03244",
    "K band": "M01541 M01547 M02247 M02251 M02252 M02509",
    "S band": "M03252 M03255",
    "S band, feature at 3.2 GHz": "M06326",
    "UHF": "M04481",
    "1.365 GHz, usable bandwidth 144 MHz": "M04791",
    "4.9 GHz": "M02601 M02602",
    "1.4 GHz": "M02605",
    "15 GHz": "M02606",
    "5.5 GHz nominal": "M01439 M01441",
    "9 GHz nominal": "M01443 M01445",
    "21 GHz nominal": "M01447",
    "C/X/K survey, no per-band limit": "M00783",
    "4.8 and 4.9 GHz, 128 MHz total": "M06685",
    "1.284 GHz center": "M06550",
    "8.5 GHz (detection text)": "M06850",
    "5.5 GHz": "M06686",
    "9 GHz": "M06687",
}
SETUP = {key: label for label, records in BAND_LABELS.items() for key in records.split()}


def review(row, evidence, normalized):
    i = row["radio_record_id"]
    if i in ("R0054", "R0055"):
        correct_epoch_and_band(row)
    if i == "M06891":
        row["epoch_text"] = "2012-10-30 as printed. MJD 56231.10 ± 0.11 corresponds to 2012-10-31."
        row["time_iso"] = ""
    cell = CELLS.get(i)
    row.update(
        original_reference_key=row["primary_reference_key"],
        compilation_reference_key="",
        related_radio_records="",
        radio_note="",
        value_provenance="catalogue_record",
    )
    if i == "M06850":
        row["radio_note"] = "The paper quotes a rise to 1.1 mJy at 8.5 GHz. Setup text says 8.6 GHz. Lower-bound interpretation retained from the catalogue."
    if i == "M01311":
        row["radio_note"] = "Abstract only. Instrument, frequency and precise epoch unverified."
    if i == "M01437":
        row["radio_note"] = "No secure band assignment for the flare peak."
    if cell:
        assert (row["source_name"], row["primary_measurement_id"]) == (
            cell["source_name"],
            cell["measurement_id"],
        )
        row.update(
            original_reference_key=cell["original_key"],
            compilation_reference_key="Ridder+23",
            radio_note=cell["note"],
            value_provenance="compilation" if i in COMPILED else "original",
        )
        for field in (
            "table",
            "row",
            "printed_cell",
            "band_ghz",
            "value_ujy",
            "error_minus_ujy",
            "error_plus_ujy",
            "upper_limit",
            "starred",
            "radio_ref",
            "printed_key",
        ):
            row["ridder_" + field] = cell[field]
        if row["publication_detection_status"] == "unknown":
            row["publication_detection_status"] = "compiled_value" if i in COMPILED else "detection"
    if i in ("M01435", "M01436", "M01437", "M01438"):
        row.update(
            compilation_reference_key="Mason+24_ARUMa",
            value_provenance="compilation",
            radio_note="Mason 2024 retrospective account of Mason & Gray 2007. " + row["radio_note"],
        )
    if i in ("M00553", "M03147"):
        row.update(
            compilation_reference_key=row["primary_reference_key"],
            original_reference_key="Barrett+17_UZFor" if i == "M00553" else "Barrett+20",
            value_provenance="compilation",
            radio_note="Secondary quotation of a VLA observation.",
        )
    if i in REPEATS:
        row.update(
            original_reference_key="Barrett+20",
            compilation_reference_key="Ridder+23",
            related_radio_records=REPEATS[i],
            value_provenance="compilation",
            radio_note="Repeated compilation of the same VLA measurement with a raised error.",
        )
    if i in ("R0049", "R0050", "R0062", "R0063", "R0068", "R0069"):
        row.update(flux_uncertainty_convention="Image RMS used as the uncertainty (Table 3).")
    if i == "R0016":
        replace_text(row, {"2015A": "2013B", "semester15A": "semester13B"})
    if i == "R0056":
        row.update(
            input_measurement_ids="M03710",
            epoch_text=IX_EPOCH,
            time_iso=IX_TIME,
            flux_uncertainty_convention="3σ upper limit, image RMS 14 µJy/beam",
            flux_uncertainty_basis="image_rms",
            integration_s="6246",
        )
    if i == "M03709":
        row.update(radio_note="ATCA <0.6 mJy. Frequency and confidence unspecified. Confusion limited.")
    if i == "R0083":
        row.update(primary_measurement_id=SECOND, input_measurement_ids=SECOND + "; M04100")
    if i == STACK:
        row.update(related_radio_records="R0065; R0083", radio_note=STACK_NOTE)
    if i in ("R0065", "R0083"):
        row["related_radio_records"] = STACK
    if i == "R0072":
        row["reference_keys"] = "Hewitt+20; Ridder+23"
    if i == "M03042":
        row.update(
            frequency_ghz=4.9,
            frequency_reference_type="reported",
            frequency_reference_source="Ridder+23",
            frequency_scaled_status="available",
        )
    if i == "M07037":
        row.update(
            frequency_ghz=219.609,
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="BarrettGurwell+25_ARSco",
            frequency_evidence_location="Table 1 and §3.1 (M07039)",
            frequency_scaled_status="available",
        )
    if i == FIRST_ARSCO:
        row.update(
            value_provenance="original",
            radio_note=FIRST_ARSCO_NOTE,
        )
    if row["primary_reference_key"] in ("Coppejans+15", "Coppejans+16") and not row["frequency_low_ghz"]:
        info = " ".join(evidence.get(k, "") for k in ("method", "value_text", "epoch_or_state", "location"))
        band = re.search(r"(\d{4,5}|\d+\.\d+)–(\d{4,5}|\d+\.\d+) (MHz|GHz)", info)
        if band:
            scale = 1000 if band[3] == "MHz" else 1
            row.update(
                frequency_low_ghz=str(float(band[1]) / scale),
                frequency_high_ghz=str(float(band[2]) / scale),
                frequency_bounds_type="reported_subband",
                frequency_evidence_location="Table 4",
            )
        elif row["primary_reference_key"] == "Coppejans+15":
            row.update(
                frequency_low_ghz="4.226",
                frequency_high_ghz="8.096",
                frequency_bounds_type="reported_observing_band",
                frequency_evidence_location="Table 2",
            )
    if i in EXACT_X or (
        row["primary_reference_key"] == "Coppejans+16"
        and not row["frequency_low_ghz"]
        and ("time" in evidence.get("parameter", "") or i in ("M06030", "M06031"))
    ):
        row.update(
            frequency_low_ghz="7.976",
            frequency_high_ghz="12.022",
            frequency_bounds_type="reported_observing_band",
            frequency_evidence_location="Coppejans+16 Table 2",
        )
    if i in ("M03241", "M06286", "R0045"):
        row.update(
            frequency_low_ghz="2.0",
            frequency_high_ghz="4.0",
            frequency_ghz=3.0,
            frequency_reference_type="nominal_center",
            frequency_scaled_status="available",
            frequency_bounds_type="nominal_band",
            frequency_evidence_location="Ridder+23 §2 and Table 2",
        )
    row["band_description"] = SETUP.get(i, "")
    row["telescope"] = telescope(row, evidence.get("method", ""))
    row["measurement_type"] = normalized.get("parameter") or evidence.get("parameter") or row["observable"]
    row["image_rms_ujy_beam"] = {"R0056": "14", "R0083": "3.8", STACK: "", "M03709": ""}.get(
        i, normalized.get("image_rms_ujy_per_beam", "")
    )

    if row["primary_reference_key"] == "Barrett+20" and not row["frequency_low_ghz"]:
        # RR/LL components of the same Table 1 integrations as their Stokes I entries.
        bands = {
            "4.464-6.512": (1418, 1979, 2515),
            "20.060-22.108": (1430, 2898),
            "7.964-10.012": (1424, 1884, 1984, 2369, 2521),
            "7.928-12.024": (890, 1087, 1749, 2073, 2799),
        }
        for band, starts in bands.items():
            if any(i in (f"M{j:05}", f"M{j + 1:05}") for j in starts):
                low, high = band.split("-")
                row.update(
                    frequency_low_ghz=low,
                    frequency_high_ghz=high,
                    frequency_bounds_type="reported_observing_band",
                    frequency_evidence_location="Barrett+20 §3.1",
                )
    if i in ("M03241", "M06286"):
        row.update(limit_operator="≤", publication_detection_status="non_detection")
    if i in ("M05917", "M05918", "M03340"):
        row.update(publication_detection_status="non_detection")
    if i == "M03473":
        row.update(
            related_radio_records="R0050",
            measurement_type="radio_time_bin_range",
            radio_note="Time-bin extrema of observation 2, not additional epochs.",
        )
    if i in SUBSETS:
        item = SUBSETS[i]
        row.update(
            related_radio_records=item["parents"],
            image_rms_ujy_beam=item["rms_ujy_beam"],
            measurement_type="radio_time_bin" if item["table"] == "A1" else "radio_subband",
            radio_note="Dependent slice of the published observations. Excluded from the independent sample.",
        )
        if i == "M04222-a":
            row["radio_note"] += " First interval overlaps the second as printed in Table 4."
    if i.startswith("M0348") or i in ("M03490", "M03491", "M03492", "M03493"):
        rms = re.search(r"local rms ([0-9.]+)", evidence.get("assumption", ""))
        if rms:
            row.update(image_rms_ujy_beam=rms[1], measurement_type=evidence["component"] + " subband")
    if i in ("M01987", "M02802"):
        parent = CELLS[REPEATS[i]]
        low, high = parent["native_ghz"].split("-")
        row.update(
            frequency_low_ghz=low,
            frequency_high_ghz=high,
            frequency_bounds_type="reported_observing_band",
            frequency_evidence_location="Barrett+20 §3.1",
        )


def sync(bundle):
    """Keep the drawer's auxiliary normalized/image records aligned with the CSV."""
    normalized = bundle["radio_normalized"]
    for r in bundle["radio"]:
        i = r["radio_record_id"]
        if i in (STACK, "M03709"):
            unit = "uJy beam-1" if i == STACK else "uJy"
            normalized[i] = dict(
                record_id=i,
                source_id=r["source_id"],
                source_name=r["source_name"],
                measurement_ids=i,
                unit=unit,
                limit_value=r["flux_limit_ujy"],
                original_unit=unit if i == STACK else "mJy",
                original_upper_bound="7.8" if i == STACK else "0.6",
                original_epoch_or_state=r["epoch_text"],
                availability="available",
            )
        if i == "M03473":
            normalized[i] = dict(
                record_id=i,
                source_id=r["source_id"],
                source_name=r["source_name"],
                measurement_ids=i,
                availability="available",
                unit="uJy beam-1",
                range_low="201.8",
                range_high="251.9",
            )
        if i == FIRST_ARSCO:
            normalized[i] = dict(
                record_id=i,
                source_id=r["source_id"],
                source_name=r["source_name"],
                measurement_ids=i,
                availability="available",
                unit="uJy",
                value=r["flux_value_ujy"],
                standardized_error_minus=r["flux_error_minus_ujy"],
                standardized_error_plus=r["flux_error_plus_ujy"],
                original_unit="mJy",
                original_value="8.0",
                original_error_minus="0.3",
                original_error_plus="0.3",
                original_epoch_or_state=r["epoch_text"],
                frequency_reference_ghz="1.4",
                frequency_reference_type="stated_observing_frequency",
                frequency_reference_source="Marsh+16",
                frequency_evidence_location="Extended Data Table 3",
                frequency_original_text="1.4",
                reference_keys="Marsh+16",
                publication_detection_status="detection",
                censoring="none",
                observable="flux_density",
                original_reference_key="Marsh+16",
                compilation_reference_key="",
            )
        if i in SUBSETS:
            normalized[i] = dict(
                record_id=i,
                source_id=r["source_id"],
                source_name=r["source_name"],
                measurement_ids=r["input_measurement_ids"],
                availability="available",
                unit="uJy beam-1" if r["image_rms_ujy_beam"] else "uJy",
                value=r["flux_value_ujy"],
                limit_value=r["flux_limit_ujy"],
                standardized_error_minus=r["flux_error_minus_ujy"],
                standardized_error_plus=r["flux_error_plus_ujy"],
                image_rms_ujy_per_beam=r["image_rms_ujy_beam"],
            )
        if i not in normalized:
            continue
        q = normalized[i]
        if i in ("R0054", "R0055"):
            correct_epoch_and_band(q)
        if i == "M06891":
            q.update(time_iso="", time_original_text=r["epoch_text"])
        if i == "M03042":
            q.update(frequency_original_text="4.9", frequency_reference_type="reported")
        if i in ARSCO_EPOCHS:
            q.update(
                time_iso=r["time_iso"],
                time_precision="calendar_date",
                time_role="reported_epoch",
                time_reference_keys=r["primary_reference_key"],
            )
            if i == "M07037":
                q.update(
                    frequency_reference_ghz="219.609",
                    frequency_reference_type="stated_observing_frequency",
                    frequency_reference_source="BarrettGurwell+25_ARSco",
                    frequency_evidence_location="Table 1 and §3.1 (M07039)",
                    frequency_original_text="219.609",
                )
        if i in ("M03241", "M06286", "R0045"):
            q.update(frequency_reference_type="nominal_center")
        if i == "R0016":
            replace_text(q, {"2015A": "2013B"})
        if i == "R0056":
            q.update(
                measurement_ids="M03710",
                legacy_measurement_ids="M03710",
                original_unit="uJy",
                original_upper_bound="42",
                original_text="<42",
                original_epoch_or_state=IX_EPOCH,
                time_original_text=IX_EPOCH,
                time_iso=IX_TIME,
                time_reference_keys="Hewitt+20",
                image_rms_measurement_id="M03712",
                image_rms_ujy_per_beam="14",
                uncertainty_convention=r["flux_uncertainty_convention"],
            )
        if i == "R0083":
            q.update(
                qualification="Table 3 observation 2. Image RMS in M04100.",
                measurement_ids=r["input_measurement_ids"],
                legacy_measurement_ids="M04100",
                measurement_link_kind="linked_evidence",
                original_upper_bound="11.4",
                original_epoch_or_state=r["epoch_text"],
                original_text="<11.4",
            )
            bundle["image"][i]["input_measurement_ids"] = r["input_measurement_ids"]
        if i in EXACT_X:
            replace_text(q, {"12.024": "12.022"})
            q["frequency_original_text"] = "7.976-12.022"
        if (
            i in CELLS
            or i in SUBSETS
            or r["compilation_reference_key"]
            or i in (STACK, "M03709", "M03241", "M06286")
            or r["primary_reference_key"] in ("Coppejans+15", "Coppejans+16", "Barrett+20")
        ):
            for key in (
                "reference_keys",
                "publication_detection_status",
                "frequency_low_ghz",
                "frequency_high_ghz",
                "frequency_bounds_type",
                "frequency_evidence_location",
                "censoring",
                "limit_sigma",
                "observable",
                "original_reference_key",
                "compilation_reference_key",
            ):
                q[key] = r[key]
            q["frequency_reference_ghz"] = r["frequency_ghz"]
            if i in CELLS:
                q["compilation_evidence_location"] = f"Table {r['ridder_table']}, row {r['ridder_row']}"
                q["compilation_floor_fraction"] = "0.10" if r["ridder_starred"] == "True" else ""


SUBSETS = index(read_csv(Path(__file__).with_name("radio_subsets.csv")), "id")


def subsets(rows):
    """Related slices retain the parent epoch, never enter the independent sample."""
    parents = index(rows, "radio_record_id")
    source = parents["R0050"]
    row = dict.fromkeys(source, "")
    for field in (
        "source_id",
        "source_name",
        "observation_id",
        "observation_group_id",
        "observation_context",
        "primary_reference_key",
        "reference_keys",
        "flux_origin",
        "method",
        "eligibility_status",
        "observable",
        "statistic",
        "frequency_low_ghz",
        "frequency_high_ghz",
        "frequency_bounds_type",
        "frequency_scaled_status",
        "emission_category",
    ):
        row[field] = source[field]
    row.update(
        product_id="RAD:M03473",
        record_id="M03473",
        radio_record_id="M03473",
        primary_measurement_id="M03473",
        input_measurement_ids="M03473",
        parent_record_id="R0050",
        relationship_role="subsample_or_aggregate",
        independence_status="dependent_subset",
        equivalence_group_id="EQ:M03473",
        recommended_group_representative="False",
        scope="time_bins",
        evidence_location="§4.3 and Fig. 2",
        epoch_text="2014-04-02, observation 2",
        flux_range_low_ujy="201.8",
        flux_range_high_ujy="251.9",
        range_low_error_ujy="9.8",
        range_high_error_ujy="9.4",
        censoring="none",
        publication_detection_status="reported_value",
        quality_flags="dependent_subset; point_source_approximation",
    )
    yield row
    for key, item in SUBSETS.items():
        parent = item["parents"].split(";")[0]
        source = parents[parent]
        row = dict.fromkeys(source, "")
        for field in (
            "source_id",
            "source_name",
            "observation_id",
            "observation_group_id",
            "observation_context",
            "primary_reference_key",
            "reference_keys",
            "flux_origin",
            "method",
            "eligibility_status",
            "observable",
            "statistic",
        ):
            row[field] = source[field]
        image = bool(item["rms_ujy_beam"])
        limit = item["value_ujy"].startswith("<")
        midpoint = item["epoch"] if item["table"] == "A1" else ""
        row.update(
            product_id="RAD:" + key,
            record_id=key,
            radio_record_id=key,
            primary_measurement_id=item["ledger_id"],
            input_measurement_ids=item["ledger_id"],
            parent_record_id=parent if ";" not in item["parents"] else "",
            relationship_role="subsample_or_aggregate",
            independence_status="dependent_subset",
            equivalence_group_id="EQ:" + key,
            recommended_group_representative="False",
            scope="time_bin" if midpoint else "subband",
            emission_category="continuum",
            evidence_location="Table " + item["table"],
            frequency_low_ghz=item["low_ghz"],
            frequency_high_ghz=item["high_ghz"],
            frequency_bounds_type="reported_observing_band",
            frequency_evidence_location="Table 2" if midpoint else "Table 4",
            frequency_scaled_status="reference_frequency_unavailable",
            epoch_text="MJD " + midpoint + " (midpoint)" if midpoint else item["epoch"],
            time_mjd=midpoint,
            time_qualification="midpoint" if midpoint else "",
            flux_error_minus_ujy=item["error_ujy"],
            flux_error_plus_ujy=item["error_ujy"],
            flux_uncertainty_convention="Map RMS listed separately" if image else "As printed",
            quality_flags="dependent_subset" + ("; point_source_approximation" if image else ""),
            censoring="upper_limit" if limit else "none",
            publication_detection_status="non_detection" if limit else "reported_value",
            rawdog_evidence_class="Upper limit" if limit else "Reported flux",
        )
        row["flux_limit_ujy" if limit else "flux_value_ujy"] = item["value_ujy"].lstrip("<")
        yield row
