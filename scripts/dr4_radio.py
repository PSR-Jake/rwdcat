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
    # Fix deRuiter+25 Extended Data Table 1 OCR digit drops (M04346-M04354).
    deruiter_fixes = {
        "M04346": {"3199 s": "31199 s"},
        "M04347": {"2799 s": "28799 s"},
        "M04348": {"2799 s": "28799 s"},
        "M04349": {"2799 s": "28799 s"},
        "M04350": {"2799 s": "28799 s", "13±7": "123±7"},
        "M04351": {"L030101": "L2030101", "1400 s": "14400 s"},
        "M04352": {"L030102": "L2031002", "1400 s": "14400 s"},
        "M04353": {"L030109": "L2031009", "1400 s": "14400 s"},
        "M04354": {"L030108": "L2031018", "1400 s": "14400 s"},
    }
    for mid, changes in deruiter_fixes.items():
        if mid in by_id:
            replace_text(by_id[mid], changes)
    # Fix LW Cam M00783 per Mason & Gray (2007) Table 1 (p. 664): <0.14 mJy (<140 uJy), 4x image RMS.
    if "M00783" in by_id:
        mg_key = "MasonGray+07" if "MasonGray+07" in ids else "MasonGray+07_ARUMa"
        by_id["M00783"].update(
            reference_key=f"{mg_key};Barrett+17_LWCam",
            reference_ids=f"{ids[mg_key]}; {ids['Barrett+17_LWCam']}",
            value_numeric="",
            upper_bound="140",
            limit_type="upper",
            public_limit_label="Upper limit or upper bound",
            location="Mason & Gray (2007) Table 1 (p. 664); typical survey limit quoted in Barrett+17 §1 (p. 2)",
            epoch_or_state="2003-10-16 13:29 UT (30.0 min, 8.436 GHz VLA)",
            uncertainty_convention="4× image RMS upper limit (Mason & Gray 2007 Table 1 footnote a)",
            public_uncertainty_label="4× image RMS upper limit (Mason & Gray 2007 Table 1 footnote a)",
            adoption_reason="Mason & Gray (2007) Table 1 (p. 664) reports <0.14 mJy (<140 uJy; 4× image RMS) for LW Cam on 2003 Oct 16 at 8.436 GHz. The ~0.12 mJy (~120 uJy) quoted in Abstract/§3.1 and Barrett+17 §1 (p. 2) is the typical survey 4σ limit.",
        )
    # Fix M06850 SS Cyg measured peak vs lower-limit label.
    if "M06850" in by_id:
        by_id["M06850"].update(
            lower_bound="",
            limit_type="",
            public_limit_label="No limit flag",
            location="§2 p. 2",
        )
    # Fix Anumarlapudi+25 Table B1 2025-12-25 misprint for MJD 60669 (2024-12-25).
    for mid in ("M07224", "M07227"):
        if mid in by_id:
            replace_text(by_id[mid], {"2025-12-25": "2024-12-25"})
    # Populate VizieR J/AJ/154/252/table34 1-sigma uncertainties and fix pol ledger entries.
    for mid, err in (("M00552", "101"), ("M02510", "11"), ("M02511", "21"), ("M02512", "35"), ("M02513", "18")):
        if mid in by_id:
            by_id[mid].update(
                error_minus=err,
                error_plus=err,
                uncertainty_convention="1 sigma uncertainty from VizieR J/AJ/154/252/table34",
                public_uncertainty_label="1 sigma uncertainty from VizieR J/AJ/154/252/table34",
            )
    if "M00554" in by_id:
        by_id["M00554"].update(
            reference_key="VizieR_Barrett17_UZFor",
            reference_ids=ids["VizieR_Barrett17_UZFor"],
            location="AJ 154:252 Table 4 (p. 8) & VizieR J/AJ/154/252/table34 (Obs-ID 15A-03A)",
            epoch_or_state="2015-05-04, semester 15A-03A",
            method="CDS/VizieR-served Barrett et al. (2017) C-band (5.4 GHz) fractional circular polarization (LCP)",
        )
    for mid, err in (("M00124", "33"), ("M00125", "32"), ("M00126", "39")):
        if mid in by_id:
            by_id[mid]["error_minus"] = err
    if "M01301" in by_id:
        by_id["M01301"].update(value_numeric="-38", location="§3.3")
    if "M04248" in by_id:
        by_id["M04248"].update(value_numeric="33", error_minus="12", error_plus="12")
    if "M04250" in by_id:
        by_id["M04250"].update(
            value_numeric="",
            lower_bound="",
            upper_bound="18",
            limit_type="upper",
            value_text="< |18|",
        )
    if "M04251" in by_id:
        by_id["M04251"].update(
            upper_bound="25",
            limit_type="upper",
            public_limit_label="Upper limit or upper bound",
        )
    for mid, val in (("M06300", "-14"), ("M06312", "-33"), ("M06327", "-91")):
        if mid in by_id:
            by_id[mid]["value_numeric"] = val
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

    if "M00551" in by_id and "M07340" not in by_id:
        uz_tpl = {**dict.fromkeys(rows[0], ""), "source_id": by_id["M00551"]["source_id"], "source_name": by_id["M00551"]["source_name"], "component": "system", "reference_key": "Ridder+26_Broadband", "reference_ids": ids["Ridder+26_Broadband"], "verification_status": "original_full_text_checked_local_pdf", "research_date": "2026-12-28", "is_derived": "no", "source_membership": "Member", "evidence_label": "Original source text checked"}
        for mid, param, val, err, ub, ltype, unit, vtext, epoch, loc, method, pgroup, plim, punc in [
            ("M07340", "radio_flux_density", "30", "5", "", "", "uJy", "30 ± 5 uJy (8-12 GHz)", "2017-10-17; 8–12 GHz", "Table 3", "VLA X-band Stokes I continuum", "Radio flux density or pulse brightness", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 3)"),
            ("M07341", "radio_flux_density", "35", "5", "", "", "uJy", "35 ± 5 uJy (8-12 GHz)", "2017-10-19; 8–12 GHz", "Table 3", "VLA X-band Stokes I continuum", "Radio flux density or pulse brightness", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 3)"),
            ("M07342", "radio_flux_density_upper_limit", "", "", "39", "upper", "uJy", "< 39 uJy (2-4 GHz)", "2025-03-22; 2–4 GHz", "Table 5", "VLA S-band Stokes I continuum 3xRMS upper limit", "Radio flux density or pulse brightness", "Upper limit or upper bound", "3xRMS upper limit (Ridder+26 Table 5)"),
            ("M07343", "radio_stokes_v_upper_limit", "", "", "15", "upper", "uJy", "< |15| uJy (8-12 GHz)", "2017-10-17; 8–12 GHz", "Table 3", "VLA X-band Stokes V forced fit upper limit", "Radio polarization", "Upper limit or upper bound", "Absolute value upper limit (Ridder+26 Table 3)"),
            ("M07344", "radio_circular_polarization_fraction_upper_limit", "", "", "50", "upper", "percent", "< |50|% (8-12 GHz)", "2017-10-17; 8–12 GHz", "Table 3", "VLA X-band circular polarization fraction upper limit", "Radio polarization", "Upper limit or upper bound", "Absolute value upper limit (Ridder+26 Table 3)"),
            ("M07345", "radio_linear_polarization_upper_limit", "", "", "24", "upper", "uJy", "< 24 uJy (< 80%; 8-12 GHz)", "2017-10-17; 8–12 GHz", "Table 4", "VLA X-band linear polarization 3xRMS upper limit", "Radio polarization", "Upper limit or upper bound", "3xRMS upper limit (Ridder+26 Table 4)"),
            ("M07346", "radio_stokes_v_upper_limit", "", "", "15", "upper", "uJy", "< |15| uJy (8-12 GHz)", "2017-10-19; 8–12 GHz", "Table 3", "VLA X-band Stokes V forced fit upper limit", "Radio polarization", "Upper limit or upper bound", "Absolute value upper limit (Ridder+26 Table 3)"),
            ("M07347", "radio_circular_polarization_fraction_upper_limit", "", "", "43", "upper", "percent", "< |43|% (8-12 GHz)", "2017-10-19; 8–12 GHz", "Table 3", "VLA X-band circular polarization fraction upper limit", "Radio polarization", "Upper limit or upper bound", "Absolute value upper limit (Ridder+26 Table 3)"),
            ("M07348", "radio_linear_polarization_upper_limit", "", "", "22", "upper", "uJy", "< 22 uJy (< 63%; 8-12 GHz)", "2017-10-19; 8–12 GHz", "Table 4", "VLA X-band linear polarization 3xRMS upper limit", "Radio polarization", "Upper limit or upper bound", "3xRMS upper limit (Ridder+26 Table 4)"),
            ("M07349", "radio_stokes_v_upper_limit", "", "", "21", "upper", "uJy", "< |21| uJy (2-4 GHz)", "2025-03-22; 2–4 GHz", "Table 5", "VLA S-band Stokes V 3xRMS upper limit", "Radio polarization", "Upper limit or upper bound", "3xRMS absolute value upper limit (Ridder+26 Table 5)"),
            ("M07350", "radio_circular_polarization_fraction_upper_limit", "", "", "54", "upper", "percent", "< |54|% (2-4 GHz)", "2025-03-22; 2–4 GHz", "Table 5", "VLA S-band circular polarization fraction upper limit", "Radio polarization", "Upper limit or upper bound", "Absolute value upper limit (Ridder+26 Table 5)"),
            ("M07351", "radio_linear_polarization_upper_limit", "", "", "30", "upper", "uJy", "< 30 uJy (< 77%; 2-4 GHz)", "2025-03-22; 2–4 GHz", "Table 6", "VLA S-band linear polarization 3xRMS upper limit", "Radio polarization", "Upper limit or upper bound", "3xRMS upper limit (Ridder+26 Table 6)"),
        ]:
            rows.append({**uz_tpl, "measurement_id": mid, "parameter": param, "value_numeric": val, "error_minus": err, "error_plus": err, "upper_bound": ub, "limit_type": ltype, "unit": unit, "value_text": vtext, "epoch_or_state": epoch, "location": loc, "method": method, "public_property_group": pgroup, "public_limit_label": plim, "uncertainty_convention": punc, "public_uncertainty_label": punc})
    if ("M01978" in by_id or "M02003" in by_id) and "M07352" not in by_id:
        mr_ref = by_id.get("M01978") or by_id["M02003"]
        mr_tpl = {**dict.fromkeys(rows[0], ""), "source_id": mr_ref["source_id"], "source_name": mr_ref["source_name"], "component": "system", "reference_key": "Ridder+26_Broadband", "reference_ids": ids["Ridder+26_Broadband"], "verification_status": "original_full_text_checked_local_pdf", "research_date": "2026-12-28", "is_derived": "no", "source_membership": "Member", "evidence_label": "Original source text checked"}
        for mid, param, val, err, ub, ltype, unit, vtext, epoch, loc, method, pgroup, plim, punc in [
            ("M07352", "radio_flux_density", "42", "6", "", "", "uJy", "42 ± 6 uJy (8-12 GHz)", "2017-10-11; 8–12 GHz", "Table 3", "VLA X-band Stokes I continuum", "Radio flux density or pulse brightness", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 3)"),
            ("M07353", "radio_flux_density", "308", "8", "", "", "uJy", "308 ± 8 uJy (8-12 GHz)", "2017-11-25; 8–12 GHz", "Table 3", "VLA X-band Stokes I continuum (with flare)", "Radio flux density or pulse brightness", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 3)"),
            ("M07354", "radio_flux_density", "87", "16", "", "", "uJy", "87 ± 16 uJy (2-4 GHz)", "2025-04-05; 2–4 GHz", "Table 5", "VLA S-band Stokes I continuum (with flare)", "Radio flux density or pulse brightness", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 5)"),
            ("M07355", "radio_stokes_v_upper_limit", "", "", "18", "upper", "uJy", "< |18| uJy (8-12 GHz)", "2017-10-11; 8–12 GHz", "Table 3", "VLA X-band Stokes V forced fit upper limit", "Radio polarization", "Upper limit or upper bound", "Absolute value upper limit (Ridder+26 Table 3)"),
            ("M07356", "radio_circular_polarization_fraction_upper_limit", "", "", "43", "upper", "percent", "< |43|% (8-12 GHz)", "2017-10-11; 8–12 GHz", "Table 3", "VLA X-band circular polarization fraction upper limit", "Radio polarization", "Upper limit or upper bound", "Absolute value upper limit (Ridder+26 Table 3)"),
            ("M07357", "radio_linear_polarization_upper_limit", "", "", "25", "upper", "uJy", "< 25 uJy (< 60%; 8-12 GHz)", "2017-10-11; 8–12 GHz", "Table 4", "VLA X-band linear polarization 3xRMS upper limit", "Radio polarization", "Upper limit or upper bound", "3xRMS upper limit (Ridder+26 Table 4)"),
            ("M07358", "radio_stokes_v", "256", "8", "", "", "uJy", "256 ± 8 uJy (8-12 GHz)", "2017-11-25; 8–12 GHz", "Table 3", "VLA X-band Stokes V forced fit (positive is RCP)", "Radio polarization", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 3)"),
            ("M07359", "radio_circular_polarization_fraction", "83", "5", "", "", "percent", "83 ± 5* % RCP (8-12 GHz)", "2017-11-25; 8–12 GHz", "Table 3", "VLA X-band circular polarization fraction (RCP)", "Radio polarization", "No limit flag", "Uncertainty raised to 5% lower limit due to absence of leakage calibrator (Table 3 footnote *)"),
            ("M07360", "radio_linear_polarization_upper_limit", "", "", "26", "upper", "uJy", "< 26 uJy (< 8%; 8-12 GHz)", "2017-11-25; 8–12 GHz", "Table 4", "VLA X-band linear polarization 3xRMS upper limit", "Radio polarization", "Upper limit or upper bound", "3xRMS upper limit (Ridder+26 Table 4)"),
            ("M07361", "radio_stokes_v", "59", "5", "", "", "uJy", "59 ± 5 uJy (2-4 GHz)", "2025-04-05; 2–4 GHz", "Table 5", "VLA S-band Stokes V forced fit (positive is RCP)", "Radio polarization", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 5)"),
            ("M07362", "radio_circular_polarization_fraction", "67", "14", "", "", "percent", "67 ± 14 % RCP (2-4 GHz)", "2025-04-05; 2–4 GHz", "Table 5", "VLA S-band circular polarization fraction (RCP)", "Radio polarization", "No limit flag", "1 sigma uncertainty (Ridder+26 Table 5)"),
            ("M07363", "radio_linear_polarization_upper_limit", "", "", "31", "upper", "uJy", "< 31 uJy (< 36%; 2-4 GHz)", "2025-04-05; 2–4 GHz", "Table 6", "VLA S-band linear polarization 3xRMS upper limit", "Radio polarization", "Upper limit or upper bound", "3xRMS upper limit (Ridder+26 Table 6)"),
        ]:
            rows.append({**mr_tpl, "measurement_id": mid, "parameter": param, "value_numeric": val, "error_minus": err, "error_plus": err, "upper_bound": ub, "limit_type": ltype, "unit": unit, "value_text": vtext, "epoch_or_state": epoch, "location": loc, "method": method, "public_property_group": pgroup, "public_limit_label": plim, "uncertainty_convention": punc, "public_uncertainty_label": punc})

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


def _ridder26_radio_row(template, mid, iso, low, high, loc, val="", err="", lim="", rep="True"):
    row = dict.fromkeys(template, "")
    is_ul = bool(lim)
    row.update(
        product_id="RAD:" + mid,
        record_id=mid,
        radio_record_id=mid,
        source_id=template["source_id"],
        source_name=template["source_name"],
        primary_measurement_id=mid,
        input_measurement_ids=mid,
        observation_id=mid,
        equivalence_group_id="EQ:" + mid,
        observation_context=iso,
        observation_group_id=f"OBS:{template['source_id']}/Ridder+26_Broadband/{iso}",
        relationship_role="measurement",
        independence_status="observation_context_identified",
        rows_per_observation_group="1",
        primary_reference_key="Ridder+26_Broadband",
        reference_keys="Ridder+26_Broadband",
        evidence_location=loc,
        observable="flux_density",
        statistic="unspecified",
        scope="continuum_image",
        rawdog_evidence_class="Upper limit" if is_ul else "Secure reported detection",
        publication_detection_status="non_detection" if is_ul else "detection",
        censoring="upper_limit" if is_ul else "none",
        limit_sigma="3" if is_ul else "",
        conditional_limit="True" if is_ul else "False",
        eligibility_status="eligible",
        frequency_low_ghz=low,
        frequency_high_ghz=high,
        frequency_bounds_type="reported_range_unspecified_coverage",
        frequency_evidence_location=loc,
        emission_category="continuum",
        epoch_text=f"{iso}; {int(float(low))}–{int(float(high))} GHz",
        time_iso=iso,
        flux_value_ujy=val,
        flux_limit_ujy=lim,
        flux_error_minus_ujy=err,
        flux_error_plus_ujy=err,
        reported_offset_minus_ujy=err,
        reported_offset_plus_ujy=err,
        flux_uncertainty_basis="" if is_ul else "original_convention",
        flux_uncertainty_convention=(
            "3×RMS upper limit (Ridder+26 Table 5)" if is_ul else f"Quoted 1σ uncertainty (Ridder+26 {loc})"
        ),
        flux_uncertainty_representation="upper_limit" if is_ul else "symmetric_error",
        flux_origin="standardized_flux_density",
        frequency_scaled_status="reference_frequency_unavailable",
        method="isotropic_equivalent_4pi_d_squared_snu",
        recommended_group_representative=rep,
    )
    return row


BARRETT17_SINGLE_CHANNEL = {
    "M00551": ("LCP", "arXiv:1702.07631v1 Table 3 fn b"),
    "M02247": ("RCP", "arXiv:1702.07631v1 Table 3 fn b"),
    "M02363": ("RCP", "arXiv:1702.07631v1 Table 3 fn b"),
    "M02497": ("LCP", "arXiv:1702.07631v1 Table 3 fn b"),
    "M02501": ("RCP", "arXiv:1702.07631v1 Table 3 fn b"),
    "M00552": ("LCP", "AJ 154:252 Tables 3–4 & VizieR table34"),
    "M07364": ("RCP", "AJ 154:252 Tables 3–4 & VizieR table34"),
    "M00553": ("LCP", "Khangale+20 §4.4 quoting AJ 154:252 Table 3 (Table 4 fn b LCP)"),
    "M02365": ("RCP", "AJ 154:252 Tables 3–4 & VizieR table34"),
    "M02510": ("LCP", "AJ 154:252 Tables 3–4 & VizieR table34"),
    "M02511": ("RCP", "AJ 154:252 Tables 3–4 & VizieR table34"),
}
V1323_HER_BARRETT17_GROUPS = {
    "M02505": ("2015-03-09", "15A-25A", "True", "2015-03-09 (Obs-ID 15A-25A, C band)"),
    "M02506": ("2015-03-09", "15A-25A", "False", "2015-03-09 (Obs-ID 15A-25A, X band background region)"),
    "M02510": ("2015-03-09", "15A-25A", "False", "2015-03-09 (Obs-ID 15A-25A, X band VizieR table34)"),
    "M02507": ("2015-03-10", "15A-25B", "False", "2015-03-10 (Obs-ID 15A-25B, C band background region)"),
    "M02508": ("2015-03-10", "15A-25B", "True", "2015-03-10 (Obs-ID 15A-25B, X band)"),
    "M02509": ("2015-03-10", "15A-25B", "False", "2015-03-10 (Obs-ID 15A-25B, K band)"),
    "M02511": ("2015-03-10", "15A-25B", "False", "2015-03-10 (Obs-ID 15A-25B, C band VizieR table34)"),
}


def _append_unique_flag(row, flag):
    flags = [f.strip() for f in (row.get("quality_flags") or "").split(";") if f.strip()]
    if flag not in flags:
        flags.append(flag)
    row["quality_flags"] = "; ".join(flags)


def expanded(rows):
    """Promote the separate ATCA limit, add a dependent VLA summary, resolve AR Sco epochs, add FIRST 1.4 GHz, and add Ridder+26 UZ For / MR Ser."""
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
        if key == "M00783":
            r = dict(
                r,
                primary_reference_key="MasonGray+07",
                time_iso="2003-10-16",
                observation_context="2003-10-16",
                observation_group_id=f"OBS:{r['source_id']}/MasonGray+07/2003-10-16",
                independence_status="observation_context_identified",
                recommended_group_representative="True",
            )
        elif key == "M01437":
            r = dict(
                r,
                observation_context="2004-09-04",
                observation_group_id=f"OBS:{r['source_id']}/MasonGray+07_ARUMa/2004-09-04",
                parent_record_id="M01436",
                relationship_role="subsample_or_aggregate",
                independence_status="dependent_subset",
                scope="time_bin",
                recommended_group_representative="False",
            )
        elif key == "M01438":
            r = dict(
                r,
                relationship_role="aggregate",
                independence_status="dependent_summary",
                recommended_group_representative="False",
            )
        elif key in V1323_HER_BARRETT17_GROUPS:
            iso, _obsid, rep, ep_text = V1323_HER_BARRETT17_GROUPS[key]
            updates = dict(
                time_iso=iso,
                epoch_text=ep_text,
                observation_context=iso,
                observation_group_id=f"OBS:{r['source_id']}/Barrett+17_V1323Her/{iso}",
                independence_status="observation_context_identified",
                recommended_group_representative=rep,
            )
            if key == "M02510":
                updates.update(
                    parent_record_id="M02497",
                    equivalence_group_id="EQ:M02497",
                    relationship_role="repeated_representation",
                    independence_status="shared_input",
                )
            elif key == "M02511":
                updates.update(
                    parent_record_id="M02501",
                    equivalence_group_id="EQ:M02501",
                    relationship_role="repeated_representation",
                    independence_status="shared_input",
                )
            r = dict(r, **updates)
        if key in BARRETT17_SINGLE_CHANNEL:
            r = dict(r, recommended_group_representative="False")
        if key in ("M07224", "M07227"):
            r = dict(r)
            replace_text(r, {"2025-12-25": "2024-12-25"})
            flags = [f for f in r.get("quality_flags", "").split("; ") if f and f != "calendar_mjd_disagreement"]
            r.update(
                time_iso="2024-12-25",
                time_qualification="",
                quality_flags="; ".join(flags),
                recommended_group_representative="True" if key == "M07224" else "False",
            )
        yield r
        if key == "M02247":
            her1 = dict.fromkeys(r, "")
            her1.update(
                product_id="RAD:M07364",
                record_id="M07364",
                radio_record_id="M07364",
                source_id=r["source_id"],
                source_name=r["source_name"],
                primary_measurement_id="M07364",
                input_measurement_ids="M07364",
                observation_id="",
                parent_record_id="M02247",
                equivalence_group_id="EQ:M02247",
                observation_context="2015-05-07",
                observation_group_id=f"OBS:{r['source_id']}/Barrett+17_Her1/2015-05-07",
                relationship_role="repeated_representation",
                independence_status="shared_input",
                rows_per_observation_group="2",
                primary_reference_key="Barrett+17_Her1",
                reference_keys="Barrett+17_Her1",
                evidence_location="AJ 154:252 Table 3 (p. 7) & VizieR J/AJ/154/252/table34 (Obs-ID 15A-24A)",
                observable="flux_density",
                statistic="unspecified",
                scope="continuum_image",
                rawdog_evidence_class="Secure reported detection",
                publication_detection_status="detection",
                censoring="none",
                conditional_limit="False",
                eligibility_status="eligible",
                frequency_ghz="21.1",
                frequency_reference_type="stated_observing_frequency",
                frequency_reference_source="Barrett+17_Her1",
                frequency_evidence_location="Barrett+17 Abstract (C=5.4, X=8.7, K=21.1 GHz) & AJ 154:252 Table 3",
                frequency_scaled_status="available",
                emission_category="continuum",
                epoch_text="2015-05-07 UT; Obs-ID 15A-24A; 303 s integration (AJ 154:252 Table 3)",
                time_iso="2015-05-07",
                integration_s="303",
                flux_value_ujy="90.0",
                flux_error_minus_ujy="31.0",
                flux_error_plus_ujy="31.0",
                reported_offset_minus_ujy="31.0",
                reported_offset_plus_ujy="31.0",
                flux_uncertainty_basis="original_convention",
                flux_uncertainty_convention="Published 1σ uncertainty (AJ 154:252 Table 3 & VizieR table34)",
                flux_uncertainty_representation="symmetric_error",
                flux_origin="standardized_flux_density",
                method="isotropic_equivalent_4pi_d_squared_snu",
                recommended_group_representative="False",
            )
            yield her1
            continue
        if key == "M00551":
            yield _ridder26_radio_row(r, "M07340", "2017-10-17", "8.0", "12.0", "Table 3", val="30.0", err="5.0")
            yield _ridder26_radio_row(r, "M07341", "2017-10-19", "8.0", "12.0", "Table 3", val="35.0", err="5.0")
            yield _ridder26_radio_row(r, "M07342", "2025-03-22", "2.0", "4.0", "Table 5", lim="39.0")
            continue
        if key == "R0024":
            yield _ridder26_radio_row(r, "M07352", "2017-10-11", "8.0", "12.0", "Table 3", val="42.0", err="6.0")
            yield _ridder26_radio_row(r, "M07353", "2017-11-25", "8.0", "12.0", "Table 3", val="308.0", err="8.0")
            yield _ridder26_radio_row(r, "M07354", "2025-04-05", "2.0", "4.0", "Table 5", val="87.0", err="16.0")
            continue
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
    "K band": "M01541 M01547 M02247 M07364 M02251 M02252 M02509",
    "S band, feature at 3.2 GHz": "M06326",
    "UHF": "M04481",
    "1.365 GHz, usable bandwidth 144 MHz": "M04791",
    "4.9 GHz": "M02601 M02602",
    "1.4 GHz": "M02605",
    "15 GHz": "M02606",
    "5.5 GHz nominal": "M01439 M01441",
    "9 GHz nominal": "M01443 M01445",
    "21 GHz nominal": "M01447",
    "C/X/K survey, no per-band limit": "",
    "8.436 GHz (Mason & Gray 2007 Table 1)": "M00783",
    "4.8 and 4.9 GHz, 128 MHz total": "M06685",
    "1.284 GHz center": "M06550",
    "8.5 GHz (detection text)": "M06850",
    "5.5 GHz": "M06686",
    "9 GHz": "M06687",
    "X band": "M01539 M01545 M02363 M02365 M02367 M02506 M02508 M02510 M03147 M03243 M03244 M07340 M07341 M07352 M07353",
    "S band": "M03252 M03255 M07342 M07354",
}
SETUP = {key: label for label, records in BAND_LABELS.items() for key in records.split()}

BARRETT17_FREQ = {
    **{k: 5.4 for k in "M00551 M00552 M00553 M00556 M00557 M01537 M01543 M02505 M02507 M02511".split()},
    **{k: 8.7 for k in "M01539 M01545 M02363 M02365 M02367 M02506 M02508 M02510".split()},
    **{k: 21.1 for k in "M01541 M01547 M02247 M07364 M02509".split()},
}
MASON24_FREQ = {
    "M01439": 5.5,
    "M01441": 5.5,
    "M01443": 9.0,
    "M01445": 9.0,
    "M01447": 21.0,
}
DULK83_FREQ = {
    "M02601": (4.9, "§1 p. 250 & Table 1"),
    "M02602": (4.9, "§1 p. 250 & Table 1"),
    "M02605": (1.4, "Table 1"),
    "M02606": (15.0, "Table 1"),
}
VIZIER_BARRETT17_ERR = {"M00552": 101.0, "M02510": 11.0, "M02511": 21.0}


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
        polarization_channel="",
        total_intensity_status="",
        background_sensitivity_3sigma_ujy="",
    )
    if i == "M06850":
        row.update(
            publication_detection_status="detection",
            censoring="none",
            conditional_limit="False",
            flux_value_ujy=1100.0,
            flux_limit_ujy=None,
            limit_operator="",
            frequency_ghz=8.5,
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="Koerding+08_SSCyg",
            frequency_evidence_location="§2 p. 2",
            frequency_scaled_status="available",
            rawdog_evidence_class="Secure reported detection",
            evidence_location="§2 p. 2",
            radio_note="Measured peak radio flux density of 1.1 mJy at 8.5 GHz (§2 p. 2; setup text also mentions 8.6 GHz).",
        )
    if i == "M06898":
        row["limit_operator"] = ">"
    if i == "M00783":
        row.update(
            original_reference_key="MasonGray+07",
            compilation_reference_key="",
            reference_keys="MasonGray+07;Barrett+17_LWCam",
            value_provenance="original",
            flux_limit_ujy=140.0,
            limit_sigma="4",
            integration_s="1800",
            flux_uncertainty_convention="4× image RMS upper limit (Mason & Gray 2007 Table 1 footnote a)",
            frequency_ghz=8.436,
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="MasonGray+07",
            frequency_evidence_location="Mason & Gray (2007) Abstract (8.436 GHz), §3.1, and Table 1 (p. 664)",
            frequency_scaled_status="available",
            time_iso="2003-10-16",
            epoch_text="2003-10-16 13:29 UT (30.0 min; Mason & Gray 2007 Table 1)",
            evidence_location="Mason & Gray (2007) Table 1 (p. 664)",
            radio_note="Mason & Gray (2007) Table 1 (p. 664) reports <0.14 mJy (<140 µJy; 4× image RMS) for LW Cam on 2003 Oct 16 at 8.436 GHz. The ~120 µJy cited in Abstract/§3.1 and Barrett+17 §1 (p. 2) is the typical survey 4σ limit, not LW Cam's table entry.",
        )
    if i == "R0078:pulse7":
        row.update(
            eligibility_status="eligible",
            eligibility_reason="",
            flux_value_ujy=123000.0,
            flux_error_minus_ujy=7000.0,
            flux_error_plus_ujy=7000.0,
            reported_offset_minus_ujy="7000.0",
            reported_offset_plus_ujy="7000.0",
            flux_uncertainty_basis="original_convention",
            flux_uncertainty_convention="1σ image peak uncertainty (deRuiter+25 Extended Data Table 1)",
            flux_uncertainty_representation="reported_offsets",
            flux_origin="image_peak_point_source_interpretation",
            quality_flags="point_source_approximation",
            frequency_scaled_status="available",
            method="isotropic_equivalent_4pi_d_squared_snu",
            recommended_group_representative="False",
            radio_note="Corrected OCR digit drop in M04350 (13±7 -> 123±7 mJy/beam, duration 28799 s) per deRuiter+25 Extended Data Table 1.",
        )
    if i in ("M03486", "M03487", "M03488", "M03489"):
        row.update(
            eligibility_status="ineligible",
            eligibility_reason="not_total_intensity",
            flux_value_ujy=None,
            flux_error_minus_ujy=None,
            flux_error_plus_ujy=None,
            flux_origin="",
            frequency_scaled_status="ineligible",
            method="",
            recommended_group_representative="False",
            radio_note="Circularly polarized Stokes V subband, not Stokes I total intensity.",
        )
    if i in ("M07224", "M07227"):
        replace_text(row, {"2025-12-25": "2024-12-25"})
        flags = [f for f in row.get("quality_flags", "").split("; ") if f and f != "calendar_mjd_disagreement"]
        row.update(
            time_iso="2024-12-25",
            time_qualification="",
            quality_flags="; ".join(flags),
            recommended_group_representative="True" if i == "M07224" else "False",
            radio_note="Table B1 misprints 2025-12-25 for MJD 60669; corrected to 2024-12-25 per Table 1 and §2.1.1.",
        )
    if i == "M03035":
        row["radio_note"] = "Abada-Simon+93 Table 1 prints 48.6 ± 1.6* mJy (statistical error) while §3.1 text states 48.6 ± 8.8 mJy (5.5σ RMS uncertainty)."
    if i == "M07341":
        row["radio_note"] = "2017-10-19 light curve suggests factor-of-2 variation with marginal circular polarization (§3.2)."
    if i == "M07353":
        row["radio_note"] = "Strong flare peaking at 21:47 UTC (90 ± 5% RCP at peak; §3.4, Table 3)."
    if i == "M07354":
        row["radio_note"] = "S-band polarized flare at 17:30 UTC centered near 2.4 GHz (FWHM ~0.5 GHz; §3.4, Table 5)."
    if i == "M01311":
        row["radio_note"] = "Abstract only. Instrument, frequency and precise epoch unverified."
    if i == "M01435":
        row.update(
            value_provenance="original",
            compilation_reference_key="Mason+24_ARUMa",
            evidence_location="Mason & Gray (2007) Table 1 (p. 664); Mason+24 §1.3.2",
            epoch_text="2003-10-16 14:08 UT (30.0 min; Mason & Gray 2007 Table 1)",
            integration_s="1800",
            radio_note="Mason & Gray (2007) Table 1 (p. 664) full observation mean (0.422 ± 0.060 mJy); recounted in Mason+24 §1.3.2.",
        )
    if i == "M01436":
        row.update(
            value_provenance="original",
            compilation_reference_key="Mason+24_ARUMa",
            evidence_location="Mason & Gray (2007) Table 1 (p. 664); Mason+24 §1.3.2",
            epoch_text="2004-09-04 15:33 UT (139.8 min average; Mason & Gray 2007 Table 1)",
            integration_s="8388",
            related_radio_records="M01437",
            radio_note="Mason & Gray (2007) Table 1 (p. 664) full observation mean (0.734 ± 0.095 mJy); phase-resolved bin M01437 is a dependent subset.",
        )
    if i == "M01437":
        row.update(
            value_provenance="original",
            compilation_reference_key="Mason+24_ARUMa",
            frequency_ghz=8.436,
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="MasonGray+07_ARUMa",
            frequency_evidence_location="Mason & Gray (2007) Abstract (8.436 GHz) & Table 2 (p. 665)",
            frequency_scaled_status="available",
            time_iso="2004-09-04T14:48:50Z",
            epoch_text="2004-09-04 14:48:50 UT (15 min bin, HJD 2453253.1126, phase 0.16; Mason & Gray 2007 Table 2)",
            evidence_location="Mason & Gray (2007) Table 2 (p. 665); Mason+24 §1.3.2",
            integration_s="900",
            time_resolution_s=900.0,
            related_radio_records="M01436",
            radio_note="Dependent 15-min phase-resolved peak bin (1.122 ± 0.195 mJy) from the 2004-09-04 observation (M01436); Mason & Gray (2007) Table 2 (p. 665).",
        )
        _append_unique_flag(row, "dependent_subset")
    if i == "M01438":
        row.update(
            value_provenance="compilation",
            compilation_reference_key="Mason+24_ARUMa",
            evidence_location="Mason+24 §1.3.2 (retrospective average of Mason & Gray 2007 Table 1)",
            related_radio_records="M01435; M01436",
            radio_note="Retrospective ~600 µJy summary reported in Mason+24 §1.3.2 summarizing Mason & Gray (2007) Table 1 observations (M01435, M01436); not an independent epoch.",
        )
    if i == "R0028":
        row.update(
            frequency_low_ghz="20.060",
            frequency_high_ghz="22.108",
            frequency_ghz=21.084,
            frequency_reference_type="nominal_receiver_center_from_reported_symmetric_edges",
            frequency_reference_source="Barrett+20",
            frequency_evidence_location="§3.1 semester receiver setup",
            frequency_bounds_type="reported_observing_band",
            frequency_scaled_status="available",
        )
    if i in ("M02251", "M02252"):
        row.update(
            frequency_low_ghz="20.060",
            frequency_high_ghz="22.108",
            frequency_bounds_type="reported_observing_band",
            frequency_evidence_location="Barrett+20 §3.1",
        )
    if i == "M04481":
        row.update(
            frequency_low_ghz="0.550",
            frequency_high_ghz="1.050",
            frequency_ghz=0.800,
            frequency_reference_type="nominal_band_center_from_reported_edges",
            frequency_reference_source="Hurley-Walker+24",
            frequency_evidence_location="§2.2 MeerKAT UHF (550–1050 MHz)",
            frequency_bounds_type="reported_observing_band",
            frequency_scaled_status="available",
        )
    if i == "M01302":
        row["evidence_location"] = "Table 5 (p. 6)"
    if i in ("M03243", "M03244"):
        row.update(
            evidence_location="Table 3",
            frequency_low_ghz="8.0",
            frequency_high_ghz="12.0",
            frequency_bounds_type="reported_range_unspecified_coverage",
            frequency_evidence_location="Table 2 (X-band 8–12 GHz)",
        )
    if i in ("M03252", "M03255"):
        row.update(
            frequency_low_ghz="2.0",
            frequency_high_ghz="4.0",
            frequency_bounds_type="reported_range_unspecified_coverage",
            frequency_evidence_location="Table 5 (S-band 2–4 GHz)",
        )
    if i in MASON24_FREQ:
        row.update(
            frequency_ghz=MASON24_FREQ[i],
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="Mason+24_ARUMa",
            frequency_evidence_location="§1.3.2",
            frequency_scaled_status="available",
        )
    if i in DULK83_FREQ:
        freq, loc = DULK83_FREQ[i]
        row.update(
            frequency_ghz=freq,
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="Dulk+83_AMHer",
            frequency_evidence_location=loc,
            frequency_scaled_status="available",
        )
    if i == "M06326":
        row.update(
            frequency_ghz=3.2,
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="Ridder+25_QSVir",
            frequency_evidence_location="Figs. 5–6 & Conclusion",
            frequency_scaled_status="available",
        )
    if i in BARRETT17_FREQ:
        row.update(
            frequency_ghz=BARRETT17_FREQ[i],
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source=row["primary_reference_key"],
            frequency_evidence_location="Barrett+17 Abstract (C=5.4, X=8.7, K=21.1 GHz) & VizieR J/AJ/154/252",
        )
        if row["eligibility_status"] == "eligible":
            row["frequency_scaled_status"] = "available"
    if i in VIZIER_BARRETT17_ERR:
        err = VIZIER_BARRETT17_ERR[i]
        row.update(
            flux_error_minus_ujy=err,
            flux_error_plus_ujy=err,
            reported_offset_minus_ujy=str(err),
            reported_offset_plus_ujy=str(err),
            flux_uncertainty_basis="original_convention",
            flux_uncertainty_convention="1σ flux density uncertainty from VizieR J/AJ/154/252/table34",
            flux_uncertainty_representation="symmetric_error",
        )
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
        pass  # handled explicitly above with primary Table 1 / Table 2 provenance and subset links
    if i in ("M00553", "M03147"):
        row.update(
            compilation_reference_key=row["primary_reference_key"],
            original_reference_key="Barrett+17_UZFor" if i == "M00553" else "Barrett+20",
            value_provenance="compilation",
            radio_note="Secondary quotation of a VLA observation.",
        )
        if i == "M03147":
            row.update(
                frequency_low_ghz="7.928",
                frequency_high_ghz="12.024",
                frequency_ghz=9.976,
                frequency_reference_type="nominal_receiver_center_from_reported_symmetric_edges",
                frequency_reference_source="Barrett+20",
                frequency_evidence_location="§3.1 semester receiver setup",
                frequency_bounds_type="reported_observing_band",
                frequency_scaled_status="available",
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
    barrett17_version_links = {
        "M00551": ("M00552", "arXiv:1702.07631v1 preprint Table 3 (p. 14)", "Published AJ 154:252 Table 3 & VizieR table34 revise this detection to 315 ± 101 µJy (M00552)."),
        "M00552": ("M00551", "AJ 154:252 Table 3 (p. 7) & VizieR J/AJ/154/252/table34 (Obs 15A-03A)", "Published AJ 154:252 Table 3 & VizieR table34 agree on 315 ± 101 µJy, revising arXiv v1 M00551 (252 ± 24 µJy)."),
        "M00553": ("M00552", "Khangale+20 §4.4 (quoting AJ 154:252 Table 3)", "Secondary quotation of published AJ 154:252 Table 3 (M00552, 315 µJy)."),
        "M02247": ("M07364", "arXiv:1702.07631v1 Tables 1 and 3 (p. 14)", "Published AJ 154:252 Table 3 & VizieR table34 revise this detection to 90 ± 31 µJy (M07364)."),
        "M07364": ("M02247", "AJ 154:252 Table 3 (p. 7) & VizieR J/AJ/154/252/table34 (Obs-ID 15A-24A)", "Published AJ 154:252 Table 3 & VizieR table34 agree on 90 ± 31 µJy, revising arXiv v1 M02247 (218 ± 22 µJy)."),
        "M02363": ("M02365", "arXiv:1702.07631v1 Tables 1 and 3 (p. 14)", "Published AJ 154:252 Table 3 & VizieR table34 revise this detection to 24 ± 4 µJy (M02365)."),
        "M02365": ("M02363", "AJ 154:252 Table 3 (p. 7) & VizieR J/AJ/154/252/table34 (Obs 15A-25A)", "Published AJ 154:252 Table 3 & VizieR table34 agree on 24 ± 4 µJy, revising arXiv v1 M02363 (165 ± 25 µJy)."),
        "M02497": ("M02510", "arXiv:1702.07631v1 preprint Table 3 (p. 14, 15A-25A X)", "Published AJ 154:252 Table 3 & VizieR table34 revise this detection to 45 ± 11 µJy (M02510)."),
        "M02510": ("M02497", "AJ 154:252 Table 3 (p. 7) & VizieR J/AJ/154/252/table34 (15A-25A X)", "Published AJ 154:252 Table 3 & VizieR table34 agree on 45 ± 11 µJy, revising arXiv v1 M02497 (147 ± 23 µJy)."),
        "M02501": ("M02511", "arXiv:1702.07631v1 preprint Table 3 (p. 14, 15A-25B C)", "Published AJ 154:252 Table 3 & VizieR table34 revise this detection to 108 ± 21 µJy (M02511)."),
        "M02511": ("M02501", "AJ 154:252 Table 3 (p. 7) & VizieR J/AJ/154/252/table34 (15A-25B C)", "Published AJ 154:252 Table 3 & VizieR table34 agree on 108 ± 21 µJy, revising arXiv v1 M02501 (121 ± 20 µJy)."),
    }
    if i in barrett17_version_links:
        rel_id, loc, vnote = barrett17_version_links[i]
        row.update(
            related_radio_records=rel_id,
            evidence_location=loc,
            radio_note=(vnote + " " + row["radio_note"]).strip(),
        )
        if i == "M07364":
            row["value_provenance"] = "original"
    if i in BARRETT17_SINGLE_CHANNEL:
        chan, src_note = BARRETT17_SINGLE_CHANNEL[i]
        row.update(
            polarization_channel=chan,
            total_intensity_status="single_circular_polarization_channel_stokes_i_unconfirmed",
            recommended_group_representative="False",
        )
        _append_unique_flag(row, "single_polarization_channel_stokes_i_unconfirmed")
        sc_note = (
            f"Detected only in a single circular polarization channel ({chan}; {src_note}). "
            "Published flux retained without halving; Stokes I total intensity unconfirmed, excluded from conservative total-intensity sample."
        )
        row["radio_note"] = (row["radio_note"] + " " + sc_note).strip()
    if i in V1323_HER_BARRETT17_GROUPS:
        iso, obsid, _rep, ep_text = V1323_HER_BARRETT17_GROUPS[i]
        row.update(
            time_iso=iso,
            epoch_text=ep_text,
            observation_context=iso,
            observation_group_id=f"OBS:{row['source_id']}/Barrett+17_V1323Her/{iso}",
        )
        if i in ("M02506", "M02507"):
            sens = "63.0" if i == "M02506" else "33.0"
            band_tag = "X" if i == "M02506" else "C"
            preprint_rms = "21" if i == "M02506" else "11"
            row.update(
                eligibility_status="ineligible",
                eligibility_reason="background_region_sensitivity_not_source_upper_limit",
                observable="background_region_sensitivity",
                measurement_type="radio_background_region_sensitivity",
                publication_detection_status="background_sensitivity",
                rawdog_evidence_class="Background sensitivity (not source upper limit)",
                censoring="none",
                conditional_limit="False",
                flux_limit_ujy=None,
                flux_value_ujy=None,
                flux_origin="",
                method="",
                frequency_scaled_status="ineligible",
                background_sensitivity_3sigma_ujy=sens,
                evidence_location=f"AJ 154:252 §3 (p. 7) & Table 5 ({obsid} {band_tag}); cross-checked with arXiv:1702.07631v1 Table 4 (3×{preprint_rms} µJy/beam)",
                recommended_group_representative="False",
            )
            _append_unique_flag(row, "background_region_sensitivity_not_source_non_detection")
            bg_note = (
                f"Per Barrett+17 §3 (p. 7), Table 5 measures a nearby blank background region when {obsid} contains a detection in this band; "
                "retained as 3σ image sensitivity only and excluded from source luminosity upper limits."
            )
            row["radio_note"] = (row["radio_note"] + " " + bg_note).strip()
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
    ledger_by_id = {
        m["measurement_id"]: m
        for m in bundle.get("evidence", {}).get("measurements", [])
    }
    sync_desc_ids = {
        "M00783", "M01435", "M01436", "M01437", "M01438",
        "M00551", "M00552", "M00553", "M02247", "M07364",
        "M02363", "M02365", "M02497", "M02501",
        "M02505", "M02506", "M02507", "M02508", "M02509",
        "M02510", "M02511", "M03243", "M03244",
    }
    if "image" in bundle and "R0078:pulse7" in bundle["image"]:
        bundle["image"]["R0078:pulse7"].update(
            conversion_status="eligible",
            image_value_ujy_beam="123000.0",
            flux_value_ujy="123000.0",
            reported_error_minus="7000.0",
            reported_error_plus="7000.0",
            assumption=(
                "Point-like LOFAR snapshot counterpart; deRuiter+25 Extended Data Table 1 "
                "(ObsID L801380) reports 123 ± 7 mJy/beam in an 8 s snapshot."
            ),
            resolution_note=(
                "Unresolved point source in LOFAR beam (123 ± 7 mJy/beam, duration 28799 s); "
                "OCR digit drop (13±7 / 2799 s) corrected against Extended Data Table 1."
            ),
            conversion_method="unresolved_point_source_peak_numeric_equivalence",
            withheld_reason="",
        )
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
        elif i == "M03473":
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
        elif i == FIRST_ARSCO:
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
        elif i in SUBSETS:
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
        elif i not in normalized:
            is_img = r["observable"] == "image_peak_brightness"
            normalized[i] = dict(
                record_id=i,
                source_id=r["source_id"],
                source_name=r["source_name"],
                measurement_ids=r["input_measurement_ids"],
                availability="available",
                unit="uJy beam-1" if (is_img or r["image_rms_ujy_beam"]) else "uJy",
                original_unit="uJy beam-1" if is_img else "uJy",
                original_epoch_or_state=r["epoch_text"],
                time_original_text=r["epoch_text"],
                time_iso=r["time_iso"],
                time_precision="calendar_date" if r["time_iso"] else "",
                time_role="reported_epoch" if r["time_iso"] else "",
                time_reference_keys=r["primary_reference_key"] if r["time_iso"] else "",
            )
            if i == "M04481":
                normalized[i].update(
                    original_upper_bound="30",
                    original_text="<30",
                    image_rms_ujy_per_beam="10",
                    uncertainty_convention=r["flux_uncertainty_convention"],
                )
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
                q["frequency_original_text"] = "219.609"
        if i in ("M07224", "M07227"):
            replace_text(q, {"2025-12-25": "2024-12-25"})
            q["time_iso"] = "2024-12-25"
        if i.startswith("R0078:pulse"):
            replace_text(q, {"3199 s": "31199 s", "2799 s": "28799 s", "13±7": "123±7"})
            if i == "R0078:pulse7":
                q["qualification"] = ""
        if i == "M06850":
            q.update(
                original_lower_bound="",
                original_limit_type="",
                rawdog_evidence_class=r["rawdog_evidence_class"],
            )
        if i == "M00783":
            q.update(
                original_upper_bound="140",
                original_text="<140",
                limit_sigma="4",
                uncertainty_convention=r["flux_uncertainty_convention"],
                original_epoch_or_state=r["epoch_text"],
                time_original_text=r["epoch_text"],
                time_iso=r["time_iso"],
                evidence_location=r["evidence_location"],
            )
        if i in ("M01435", "M01436", "M01437", "M01438"):
            q.update(
                original_epoch_or_state=r["epoch_text"],
                time_original_text=r["epoch_text"],
                time_iso=r["time_iso"],
                evidence_location=r["evidence_location"],
            )
        if i in V1323_HER_BARRETT17_GROUPS:
            q.update(
                original_epoch_or_state=r["epoch_text"],
                time_original_text=r["epoch_text"],
                time_iso=r["time_iso"],
            )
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
        for key in (
            "source_id",
            "source_name",
            "reference_keys",
            "publication_detection_status",
            "frequency_low_ghz",
            "frequency_high_ghz",
            "frequency_bounds_type",
            "frequency_reference_type",
            "frequency_reference_source",
            "frequency_evidence_location",
            "censoring",
            "limit_sigma",
            "observable",
            "original_reference_key",
            "compilation_reference_key",
        ):
            q[key] = r[key]
        q["frequency_reference_ghz"] = r["frequency_ghz"]
        if r["eligibility_status"] == "eligible":
            q.update(
                availability="available",
                missing_reason="",
                value=r["flux_value_ujy"],
                limit_value=r["flux_limit_ujy"],
                range_low=r["flux_range_low_ujy"],
                range_high=r["flux_range_high_ujy"],
                standardized_error_minus=r["flux_error_minus_ujy"],
                standardized_error_plus=r["flux_error_plus_ujy"],
            )
        if i == "M07364":
            q.update(
                unit="uJy",
                value=r["flux_value_ujy"],
                standardized_error_minus=r["flux_error_minus_ujy"],
                standardized_error_plus=r["flux_error_plus_ujy"],
                original_unit="uJy",
                original_value="90",
                original_error_minus="31",
                original_error_plus="31",
                original_text="90 ± 31 uJy",
                uncertainty_convention=r["flux_uncertainty_convention"],
                availability="available",
            )
        if i in ("M02506", "M02507"):
            m_row = ledger_by_id.get(i, {})
            sens = "63.0" if i == "M02506" else "33.0"
            sens_orig = "63" if i == "M02506" else "33"
            q.update(
                parameter="radio_background_region_3sigma_sensitivity",
                observable="background_region_sensitivity",
                unit="uJy",
                value=sens,
                limit_value="",
                censoring="none",
                original_value=sens_orig,
                original_upper_bound="",
                original_limit_type="",
                original_text=m_row.get("value_text", f"{sens_orig} uJy (3σ nearby background region sensitivity; Table 5)"),
                original_method=m_row.get("method", ""),
                original_assumption=m_row.get("assumption", ""),
                qualification=m_row.get("assumption", ""),
                evidence_location=m_row.get("location", r["evidence_location"]),
                publication_detection_status="background_sensitivity",
                availability="available",
            )
        if i in sync_desc_ids and i in ledger_by_id:
            m_row = ledger_by_id[i]
            if m_row.get("method"):
                q["original_method"] = m_row["method"]
            if m_row.get("assumption"):
                q["original_assumption"] = m_row["assumption"]
            if m_row.get("location"):
                q["evidence_location"] = m_row["location"]
            if m_row.get("epoch_or_state"):
                q["original_epoch_or_state"] = m_row["epoch_or_state"]
            if i in ("M00783", "M01435", "M01436", "M01437", "M01438"):
                q["qualification"] = m_row.get("assumption") or r.get("radio_note", "")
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


def _pol_row(template, sid, mid, param, obs, comp, stokes, unit, epoch, iso, low, high, loc, *,
             val="", err="", lim="", sigma="", orig_val="", orig_unit="", orig_err="", orig_ub="",
             orig_ltype="", orig_text="", unc_conv="", method="", assumption="", hand="", sign="unspecified",
             ref="Ridder+26_Broadband", f_orig=None):
    row = dict.fromkeys(template, "")
    row.update(
        source_id=sid,
        measurement_id=mid,
        record_id=mid,
        parameter=param,
        component="system",
        original_value=orig_val,
        original_unit=orig_unit,
        original_error_minus=orig_err,
        original_error_plus=orig_err,
        original_upper_bound=orig_ub,
        original_limit_type=orig_ltype,
        original_text=orig_text,
        uncertainty_convention=unc_conv,
        reference_keys=ref,
        evidence_location=loc,
        original_method=method,
        original_assumption=assumption,
        original_epoch_or_state=epoch,
        original_is_derived="no",
        frequency_low_ghz=low,
        frequency_high_ghz=high,
        frequency_bounds_type="reported_observing_band" if ref == "Coppejans+15" else "reported_range_unspecified_coverage",
        frequency_bounds_source=ref,
        frequency_evidence_location="Table 2" if ref == "Coppejans+15" else loc,
        frequency_original_text=f_orig or f"{low}-{high}",
        time_original_text=epoch,
        time_iso=iso,
        time_precision="calendar_date",
        time_role="reported_epoch",
        time_reference_keys=ref,
        time_evidence_location=loc,
        observable=obs,
        waveband="radio",
        polarization_component=comp,
        stokes_or_correlation=stokes,
        handedness=hand,
        sign_representation=sign,
        unit=unit,
        value=val,
        limit_value=lim,
        censoring="upper_limit" if lim else "none",
        error_minus=err,
        error_plus=err,
        availability="numerical",
        limit_sigma=sigma,
    )
    return row


def review_polarization(rows, ledger_by_id=None, distances=None):
    """Apply DR4 polarization fixes and append audited RW Sex, UZ For, and MR Ser records."""
    by_id = index(rows, "record_id")
    template = rows[0]

    if "M00554" in by_id:
        by_id["M00554"].update(
            reference_keys="VizieR_Barrett17_UZFor",
            evidence_location="AJ 154:252 Table 4 (p. 8) & VizieR J/AJ/154/252/table34 (Obs-ID 15A-03A)",
            original_method="CDS/VizieR-served Barrett et al. (2017) C-band fractional circular polarization (Obs-ID 15A-03A)",
            original_epoch_or_state="2015-05-04, semester 15A-03A",
            time_original_text="2015-05-04, semester 15A-03A",
            time_iso="2015-05-04",
            time_precision="calendar_date",
            time_role="reported_epoch",
            time_reference_keys="VizieR_Barrett17_UZFor",
            time_evidence_location="Barrett+17 Table 1",
            handedness="LCP",
            frequency_reference_ghz="5.4",
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="VizieR_Barrett17_UZFor",
            frequency_evidence_location="J/AJ/154/252/table34 (C-band 5.4 GHz)",
            frequency_original_text="5.4",
        )

    for mid, orig_err, std_err in (("M00124", "33", "33"), ("M00125", "32", "32"), ("M00126", "39", "0.39")):
        if mid in by_id:
            by_id[mid].update(original_error_minus=orig_err, error_minus=std_err)

    if "M02512" in by_id:
        by_id["M02512"].update(
            original_error_minus="35",
            original_error_plus="35",
            error_minus="0.35",
            error_plus="0.35",
            uncertainty_convention="1 sigma uncertainty from VizieR J/AJ/154/252/table34",
            handedness="LCP",
            sign_representation="signed_as_reported",
        )
    if "M02513" in by_id:
        by_id["M02513"].update(
            original_error_minus="18",
            original_error_plus="18",
            error_minus="0.18",
            error_plus="0.18",
            uncertainty_convention="1 sigma uncertainty from VizieR J/AJ/154/252/table34",
            handedness="RCP",
            sign_representation="signed_as_reported",
        )
    if "M02366" in by_id:
        by_id["M02366"].update(
            handedness="RCP",
            sign_representation="signed_as_reported",
        )

    for mid, freq_ghz in (
        ("M00555", "5.4"),
        ("M02364", "8.7"),
        ("M02366", "8.7"),
        ("M02499", "8.7"),
        ("M02503", "5.4"),
        ("M02512", "8.7"),
        ("M02513", "5.4"),
    ):
        if mid in by_id:
            r = by_id[mid]
            r.update(
                frequency_reference_ghz=freq_ghz,
                frequency_reference_type="stated_observing_frequency",
                frequency_reference_source=r["reference_keys"],
                frequency_evidence_location=f"Barrett+17 Abstract / VizieR J/AJ/154/252 ({freq_ghz} GHz)",
                frequency_original_text=freq_ghz,
            )

    if "M01449" in by_id:
        by_id["M01449"].update(
            frequency_reference_ghz="21.0",
            frequency_reference_type="stated_observing_frequency",
            frequency_reference_source="Mason+24_ARUMa",
            frequency_evidence_location="Mason+24 §1.3.2 (K-band 21.0 GHz)",
            frequency_original_text="21.0",
        )

    if "M01301" in by_id:
        by_id["M01301"].update(
            original_value="-38",
            value="-0.38",
            handedness="LCP",
            sign_representation="signed_as_reported",
            evidence_location="§3.3",
            time_evidence_location="§3.3",
            frequency_low_ghz="8",
            frequency_high_ghz="12",
            frequency_bounds_type="reported_range_unspecified_coverage",
            frequency_bounds_source="Ridder+26_Broadband",
            frequency_evidence_location="§3.3",
            frequency_original_text="8-12",
        )

    if "M04224" in by_id:
        by_id["M04224"].update(
            parameter="radio_circular_polarization_non_detection",
            original_text=(
                "No circular polarization detected in V603 Aql in Coppejans+15 "
                "(§4.2 and Table 4: only TT Ari showed the ~8-min 100% CP flare; "
                "Table 3 gives V603 Aql 3σ CP upper limits)."
            ),
            original_unit="",
            evidence_location="§4.2 and Tables 3–4",
            original_assumption="Corrected cross-source misattribution (the ~8-min 100% CP flare belongs to TT Ari, not V603 Aql).",
        )

    for mid in ("M07225", "M07226", "M07228", "M07229"):
        if mid in by_id:
            r = by_id[mid]
            for field in ("time_iso", "time_original_text", "original_epoch_or_state"):
                if r.get(field):
                    r[field] = r[field].replace("2025-12-25", "2024-12-25")
            note = "Table B1 misprints 2025-12-25 for MJD 60669; Table 1 and §2.1.1 establish 2024-12-25."
            if note not in r.get("original_assumption", ""):
                r["original_assumption"] = (r.get("original_assumption", "") + " " + note).strip()

    for mid, loc, stale in (
        ("M03245", "Table 3", "Table 2"),
        ("M03246", "Table 3", "Table 2"),
        ("M01303", "Table 5 (p. 6)", "Table 3"),
        ("M01304", "Table 5 (p. 6) and §3.3", "Table 3"),
        ("M01305", "Table 6 (p. 6)", "Table 3"),
    ):
        if mid in by_id:
            r = by_id[mid]
            r["evidence_location"] = loc
            for field in ("time_evidence_location", "frequency_evidence_location"):
                if stale in r.get(field, ""):
                    r[field] = loc

    for mid, orig_val, std_val in (("M06300", "-14", "-0.14"), ("M06312", "-33", "-0.33"), ("M06327", "-91", "-0.91")):
        if mid in by_id:
            by_id[mid].update(
                original_value=orig_val,
                value=std_val,
                handedness="LCP",
                sign_representation="signed_as_reported",
            )

    for mid in ("M04247", "M04248", "M04250", "M04251"):
        if mid in by_id:
            by_id[mid].update(
                frequency_low_ghz="8",
                frequency_high_ghz="12",
                frequency_bounds_type="reported_range_unspecified_coverage",
                frequency_bounds_source="Ridder+26_Broadband",
                frequency_original_text="8-12",
            )
    if "M04248" in by_id:
        by_id["M04248"].update(
            availability="numerical",
            original_value="33",
            original_error_minus="12",
            original_error_plus="12",
            value="0.33",
            error_minus="0.12",
            error_plus="0.12",
            handedness="RCP",
            sign_representation="signed_as_reported",
        )
    if "M04250" in by_id:
        by_id["M04250"].update(
            original_value="",
            original_lower_bound="",
            original_upper_bound="18",
            original_limit_type="absolute_upper_limit",
            original_text="< |18|",
            original_assumption="Absolute value 3σ limit; V sign not measured",
            limit_value="18",
            censoring="upper_limit",
            limit_sigma="3",
            availability="numerical",
        )
    if "M04251" in by_id:
        by_id["M04251"].update(
            availability="numerical",
            original_upper_bound="25",
            original_limit_type="absolute_upper_limit",
            limit_value="0.25",
            censoring="upper_limit",
        )

    for row in rows:
        if row.get("reference_keys") == "Rose+26_data":
            if not row.get("time_mjd"):
                m = re.search(r"\bMJD=([0-9]+(?:\.[0-9]+)?)", row.get("original_epoch_or_state", ""))
                if m:
                    row["time_mjd"] = m[1]
                    row["time_role"] = row["time_role"] or "reported_epoch"
                    row["time_reference_keys"] = row["time_reference_keys"] or "Rose+26_data"
            if row.get("parameter") == "pulse_fractional_circular_polarization_signed":
                row["parameter"] = "pulse_fractional_circular_polarization_unsigned"
                row["sign_representation"] = "unsigned"
                note = "Rose+26 Supplementary Table 1 reports unsigned magnitude f_C [%] = |S_V|/S_I * 100; signed circular polarization is preserved in pulse_peak_stokes_V."
                if note not in row.get("original_assumption", ""):
                    row["original_assumption"] = (row.get("original_assumption", "") + " " + note).strip()

    rw_sid = next((r["source_id"] for r in rows if r["record_id"] == "M04013"), "gaia-dr4:3769067109159364608")
    uz_sid = next((r["source_id"] for r in rows if r["record_id"] == "M00554"), "gaia-dr4:5084805635638179584")
    mr_sid = next((r["source_id"] for r in rows if r["record_id"] == "M01981"), "gaia-dr4:1203639265875666304")

    additions = [
        _pol_row(
            template, rw_sid, "M03994", "radio_cp_flux_density_upper_limit", "stokes_brightness", "circular", "V",
            "uJy beam-1", "Obs. 1, 2014-03-13", "2014-03-13", "4.226", "8.096",
            "Table 3, RW Sex Obs. 1, CP column and footnote d",
            lim="13.8", sigma="3", orig_val="13.8", orig_unit="uJy beam-1", orig_ub="13.8",
            orig_ltype="upper", unc_conv="3 sigma, explicitly stated in Table 3 footnote",
            method="Stokes V circular-polarized flux upper limit",
            assumption="Absolute polarized flux density, not percent.", ref="Coppejans+15",
        ),
        _pol_row(
            template, rw_sid, "M03995", "radio_cp_flux_density_upper_limit", "stokes_brightness", "circular", "V",
            "uJy beam-1", "Obs. 2, 2014-03-15", "2014-03-15", "4.226", "8.096",
            "Table 3, RW Sex Obs. 2, CP column and footnote d",
            lim="12.9", sigma="3", orig_val="12.9", orig_unit="uJy beam-1", orig_ub="12.9",
            orig_ltype="upper", unc_conv="3 sigma, explicitly stated in Table 3 footnote",
            method="Stokes V circular-polarized flux upper limit",
            assumption="Absolute polarized flux density, not percent.", ref="Coppejans+15",
        ),
        _pol_row(
            template, rw_sid, "M03996", "radio_lp_flux_density_upper_limit", "polarized_brightness", "linear", "",
            "uJy beam-1", "Obs. 1, 2014-03-13", "2014-03-13", "4.226", "8.096",
            "Table 3, RW Sex Obs. 1, LP column and footnote d",
            lim="7.2", sigma="3", orig_val="7.2", orig_unit="uJy beam-1", orig_ub="7.2",
            orig_ltype="upper", unc_conv="3 sigma, explicitly stated in Table 3 footnote",
            method="Linear-polarized flux upper limit",
            assumption="Absolute polarized flux density, not percent.", ref="Coppejans+15",
        ),
        _pol_row(
            template, rw_sid, "M03997", "radio_lp_flux_density_upper_limit", "polarized_brightness", "linear", "",
            "uJy beam-1", "Obs. 2, 2014-03-15", "2014-03-15", "4.226", "8.096",
            "Table 3, RW Sex Obs. 2, LP column and footnote d",
            lim="8.4", sigma="3", orig_val="8.4", orig_unit="uJy beam-1", orig_ub="8.4",
            orig_ltype="upper", unc_conv="3 sigma, explicitly stated in Table 3 footnote",
            method="Linear-polarized flux upper limit",
            assumption="Absolute polarized flux density, not percent.", ref="Coppejans+15",
        ),
        _pol_row(
            template, uz_sid, "M07343", "radio_stokes_v_upper_limit", "stokes_flux_density", "unspecified", "V",
            "uJy", "2017-10-17; 8–12 GHz", "2017-10-17", "8", "12", "Table 3",
            lim="15", orig_unit="microJy", orig_ub="15", orig_ltype="absolute_upper_limit", orig_text="< |15|",
            method="VLA X-band Stokes V forced fit upper limit", assumption="Absolute value limit; V sign not measured",
        ),
        _pol_row(
            template, uz_sid, "M07344", "radio_circular_polarization_fraction_upper_limit", "polarization_fraction", "circular", "",
            "1", "2017-10-17; 8–12 GHz", "2017-10-17", "8", "12", "Table 3",
            lim="0.50", orig_unit="percent", orig_ub="50", orig_ltype="absolute_upper_limit", orig_text="< |50|%",
            method="VLA X-band circular polarization fraction upper limit",
        ),
        _pol_row(
            template, uz_sid, "M07345", "radio_linear_polarization_upper_limit", "polarized_flux_density", "linear", "",
            "uJy", "2017-10-17; 8–12 GHz", "2017-10-17", "8", "12", "Table 4",
            lim="24", sigma="3", orig_unit="microJy", orig_ub="24", orig_ltype="upper_limit_3sigma",
            orig_text="<24 uJy (<80%)", method="VLA X-band linear polarization 3xRMS upper limit",
        ),
        _pol_row(
            template, uz_sid, "M07346", "radio_stokes_v_upper_limit", "stokes_flux_density", "unspecified", "V",
            "uJy", "2017-10-19; 8–12 GHz", "2017-10-19", "8", "12", "Table 3",
            lim="15", orig_unit="microJy", orig_ub="15", orig_ltype="absolute_upper_limit", orig_text="< |15|",
            method="VLA X-band Stokes V forced fit upper limit", assumption="Absolute value limit; V sign not measured",
        ),
        _pol_row(
            template, uz_sid, "M07347", "radio_circular_polarization_fraction_upper_limit", "polarization_fraction", "circular", "",
            "1", "2017-10-19; 8–12 GHz", "2017-10-19", "8", "12", "Table 3",
            lim="0.43", orig_unit="percent", orig_ub="43", orig_ltype="absolute_upper_limit", orig_text="< |43|%",
            method="VLA X-band circular polarization fraction upper limit",
        ),
        _pol_row(
            template, uz_sid, "M07348", "radio_linear_polarization_upper_limit", "polarized_flux_density", "linear", "",
            "uJy", "2017-10-19; 8–12 GHz", "2017-10-19", "8", "12", "Table 4",
            lim="22", sigma="3", orig_unit="microJy", orig_ub="22", orig_ltype="upper_limit_3sigma",
            orig_text="<22 uJy (<63%)", method="VLA X-band linear polarization 3xRMS upper limit",
        ),
        _pol_row(
            template, uz_sid, "M07349", "radio_stokes_v_upper_limit", "stokes_flux_density", "unspecified", "V",
            "uJy", "2025-03-22; 2–4 GHz", "2025-03-22", "2", "4", "Table 5",
            lim="21", sigma="3", orig_unit="microJy", orig_ub="21", orig_ltype="absolute_upper_limit", orig_text="< |21|",
            method="VLA S-band Stokes V 3xRMS upper limit", assumption="Absolute value limit; V sign not measured",
        ),
        _pol_row(
            template, uz_sid, "M07350", "radio_circular_polarization_fraction_upper_limit", "polarization_fraction", "circular", "",
            "1", "2025-03-22; 2–4 GHz", "2025-03-22", "2", "4", "Table 5",
            lim="0.54", orig_unit="percent", orig_ub="54", orig_ltype="absolute_upper_limit", orig_text="< |54|%",
            method="VLA S-band circular polarization fraction upper limit",
        ),
        _pol_row(
            template, uz_sid, "M07351", "radio_linear_polarization_upper_limit", "polarized_flux_density", "linear", "",
            "uJy", "2025-03-22; 2–4 GHz", "2025-03-22", "2", "4", "Table 6",
            lim="30", sigma="3", orig_unit="microJy", orig_ub="30", orig_ltype="upper_limit_3sigma",
            orig_text="<30 uJy (<77%)", method="VLA S-band linear polarization 3xRMS upper limit",
        ),
        _pol_row(
            template, mr_sid, "M07355", "radio_stokes_v_upper_limit", "stokes_flux_density", "unspecified", "V",
            "uJy", "2017-10-11; 8–12 GHz", "2017-10-11", "8", "12", "Table 3",
            lim="18", orig_unit="microJy", orig_ub="18", orig_ltype="absolute_upper_limit", orig_text="< |18|",
            method="VLA X-band Stokes V forced fit upper limit", assumption="Absolute value limit; V sign not measured",
        ),
        _pol_row(
            template, mr_sid, "M07356", "radio_circular_polarization_fraction_upper_limit", "polarization_fraction", "circular", "",
            "1", "2017-10-11; 8–12 GHz", "2017-10-11", "8", "12", "Table 3",
            lim="0.43", orig_unit="percent", orig_ub="43", orig_ltype="absolute_upper_limit", orig_text="< |43|%",
            method="VLA X-band circular polarization fraction upper limit",
        ),
        _pol_row(
            template, mr_sid, "M07357", "radio_linear_polarization_upper_limit", "polarized_flux_density", "linear", "",
            "uJy", "2017-10-11; 8–12 GHz", "2017-10-11", "8", "12", "Table 4",
            lim="25", sigma="3", orig_unit="microJy", orig_ub="25", orig_ltype="upper_limit_3sigma",
            orig_text="<25 uJy (<60%)", method="VLA X-band linear polarization 3xRMS upper limit",
        ),
        _pol_row(
            template, mr_sid, "M07358", "radio_stokes_v", "stokes_flux_density", "unspecified", "V",
            "uJy", "2017-11-25; 8–12 GHz", "2017-11-25", "8", "12", "Table 3",
            val="256", err="8", orig_val="256", orig_unit="microJy", orig_err="8",
            unc_conv="1 sigma uncertainty (Ridder+26 Table 3)",
            method="VLA X-band Stokes V forced fit; positive is RCP",
            hand="RCP", sign="signed_as_reported",
        ),
        _pol_row(
            template, mr_sid, "M07359", "radio_circular_polarization_fraction", "polarization_fraction", "circular", "",
            "1", "2017-11-25; 8–12 GHz", "2017-11-25", "8", "12", "Table 3",
            val="0.83", err="0.05", orig_val="83", orig_unit="percent", orig_err="5", orig_text="83 ± 5* RCP",
            unc_conv="Uncertainty raised to 5% lower limit due to absence of leakage calibrator (Table 3 footnote *)",
            method="VLA X-band Stokes V / Stokes I fraction",
            hand="RCP", sign="signed_as_reported",
        ),
        _pol_row(
            template, mr_sid, "M07360", "radio_linear_polarization_upper_limit", "polarized_flux_density", "linear", "",
            "uJy", "2017-11-25; 8–12 GHz", "2017-11-25", "8", "12", "Table 4",
            lim="26", sigma="3", orig_unit="microJy", orig_ub="26", orig_ltype="upper_limit_3sigma",
            orig_text="<26 uJy (<8%)", method="VLA X-band linear polarization 3xRMS upper limit",
        ),
        _pol_row(
            template, mr_sid, "M07361", "radio_stokes_v", "stokes_flux_density", "unspecified", "V",
            "uJy", "2025-04-05; 2–4 GHz", "2025-04-05", "2", "4", "Table 5",
            val="59", err="5", orig_val="59", orig_unit="microJy", orig_err="5",
            unc_conv="1 sigma uncertainty (Ridder+26 Table 5)",
            method="VLA S-band Stokes V forced fit; positive is RCP",
            hand="RCP", sign="signed_as_reported",
        ),
        _pol_row(
            template, mr_sid, "M07362", "radio_circular_polarization_fraction", "polarization_fraction", "circular", "",
            "1", "2025-04-05; 2–4 GHz", "2025-04-05", "2", "4", "Table 5",
            val="0.67", err="0.14", orig_val="67", orig_unit="percent", orig_err="14", orig_text="67 ± 14 RCP",
            unc_conv="1 sigma uncertainty (Ridder+26 Table 5)",
            method="VLA S-band Stokes V / Stokes I fraction",
            hand="RCP", sign="signed_as_reported",
        ),
        _pol_row(
            template, mr_sid, "M07363", "radio_linear_polarization_upper_limit", "polarized_flux_density", "linear", "",
            "uJy", "2025-04-05; 2–4 GHz", "2025-04-05", "2", "4", "Table 6",
            lim="31", sigma="3", orig_unit="microJy", orig_ub="31", orig_ltype="upper_limit_3sigma",
            orig_text="<31 uJy (<36%)", method="VLA S-band linear polarization 3xRMS upper limit",
        ),
    ]
    her1_sid = next((r["source_id"] for r in rows if r["record_id"] == "M02253"), "gaia-dr4:1325655193647771008")
    her1_pol = _pol_row(
        template, her1_sid, "M07365", "radio_circular_polarization_fraction", "polarization_fraction", "circular", "",
        "1", "2015-05-07 UT; Obs-ID 15A-24A", "2015-05-07", "", "",
        "AJ 154:252 Table 4 (p. 8) & VizieR J/AJ/154/252/table34 (Obs-ID 15A-24A)",
        val="0.96", err="0.31", orig_val="96", orig_unit="percent", orig_err="31", orig_text="+96 ± 31% RCP",
        unc_conv="Published 1-sigma circular polarization uncertainty (AJ 154:252 Table 4 & VizieR table34)",
        method="VLA K-band (21.1 GHz) fractional circular polarization (AJ 154:252 Table 4; RCP-only)",
        assumption="AJ 154:252 Table 4 fn b: detected only in RCP channel; distinct from Barrett+20 M02253 (+100 +/- 45%).",
        hand="RCP", sign="signed_as_reported", ref="Barrett+17_Her1",
    )
    her1_pol.update(
        frequency_reference_ghz="21.1",
        frequency_reference_type="stated_observing_frequency",
        frequency_reference_source="Barrett+17_Her1",
        frequency_evidence_location="AJ 154:252 Table 4 & Abstract (K-band 21.1 GHz)",
        frequency_original_text="21.1",
        frequency_bounds_type="",
        frequency_bounds_source="",
    )
    additions.append(her1_pol)
    for item in additions:
        if item["record_id"] not in by_id:
            rows.append(item)
            by_id[item["record_id"]] = item
    return rows
