"""Reviewed additions to the DR4 export. Legacy releases remain immutable."""

from math import isclose, pi
from phase_b.common import ROOT, read_csv, index
from phase_c.radio import PC_CM
from phase_c.xray import products
from dr4_audit_overrides import audit_access_status

FLUX_REVIEW = index(read_csv(ROOT / "scripts/xray_flux_review.csv"), "measurement_id")
MO = "Mo+26_ASKAPJ1448"
MO_DOI = "10.1093/mnras/stag2088"
MO_URL = "https://doi.org/" + MO_DOI

# Table positions include radio-only continuation lines. Only new X-ray cells get IDs.
RIDDER = index(
    [r for r in read_csv(ROOT / "scripts/ridder_xray.csv") if r["measurement_id"]], "measurement_id"
)
CATALOGUE_ROWS = {
    "2RXS_IXVel": "J/A%2BA/588/A103/cat2rxs&-c=123.82884%20-49.22283&-c.rs=30",
    "2RXS_IMEri": "J/A%2BA/588/A103/cat2rxs&-c=66.17033%20-20.12056&-c.rs=5",
    "4XMMDR11_BMCrB": "IX/65/xmm4d11s&Source=203008705010008",
    "4XMMDR11_IXVel": "IX/65/xmm4d11s&Source=201119710010001",
    "XMM4XMMDR11_V1323Her": "IX/65/xmm4d11s&Source=205012301010001",
    "2SXPS_CMPhe": "IX/58/2sxps&2SXPS=151324",
    "2SXPS_V347Pup": "IX/58/2sxps&2SXPS=142122",
}
REFERENCE_URLS = {
    key: "https://vizier.cfa.harvard.edu/viz-bin/VizieR-4?-source=" + query + "&-out.all"
    for key, query in CATALOGUE_ROWS.items()
}
REFERENCE_URLS["Eracleous+91"] = "https://articles.adsabs.harvard.edu/pdf/1991ApJ...382..290E"
TAKATA18 = "Takata+18_ARSco"
TAKATA18_DOI = "10.3847/1538-4357/aaa23d"
TAKATA18_URL = "https://doi.org/" + TAKATA18_DOI
REFERENCE_URLS[TAKATA18] = TAKATA18_URL
CORRECTED_DOIS = {"Still+01": "10.1086/338103", "Ramsay+04": "10.1111/j.1365-2966.2004.07242.x"}
RIDDER_FIELDS = (
    "original_reference_key",
    "compilation_reference_key",
    "catalogue_reference_key",
    "ridder_table",
    "ridder_row",
    "ridder_xray_ref",
    "ridder_starred",
    "ridder_printed_cell",
)


def apply_ridder(r, ids):
    mid = r["measurement_id"]
    cell = RIDDER[mid]
    assert cell["source_name"] == r["source_name"] and cell["band"] == FLUX_REVIEW[mid]["band"]
    original = cell["original_reference_key"]
    assert str(ids[original]) == cell["xray_ref"]
    catalogue = [k.strip() for k in r["reference_key"].split(";") if k.strip() in CATALOGUE_ROWS]
    keys = [original, "Ridder+23", *catalogue]
    label = "Ridder et al. (2023), Table {table}, row {row}, X-ray ref. [{xray_ref}]".format(**cell)
    if cell["starred"] == "True":
        convention = "Ridder * marks an error raised to the 10% minimum. Printed rounding retained."
    elif cell["error_minus"]:
        convention = "Unstarred uncertainty as printed by Ridder et al."
    else:
        convention = "No uncertainty printed by Ridder et al."
    r.update(
        original_reference_key=original,
        compilation_reference_key="Ridder+23",
        catalogue_reference_key=";".join(catalogue),
        ridder_table=cell["table"],
        ridder_row=cell["row"],
        ridder_xray_ref=cell["xray_ref"],
        ridder_starred=cell["starred"].lower(),
        ridder_printed_cell=cell["printed_cell"],
        reference_key=";".join(keys),
        reference_ids="; ".join(ids[k] for k in keys),
        uncertainty_convention=convention,
        public_uncertainty_label=convention,
    )
    if mid in ("M00667", "M00668"):
        r["location"] = "RXJ0502.8+1624 (Tau 4), named row and §3.2"
    if mid in ("M06856", "M06857"):
        peak = "X-ray" if mid == "M06856" else "radio"
        r.update(
            epoch_or_state=f"Simultaneous radio and X-ray data at maximum {peak} luminosity",
            assumption="Ridder Figure 5 identifies two simultaneous pairs. Swift ObsID and conversion parameters unspecified.",
            adoption_reason="Keep the two distinct simultaneous points in Figure 5.",
        )
    r["location"] = label + ". " + r["location"]


# Eracleous et al. 1991, Tables 1 and 2. IPC observed F, model-corrected F
# (10^-11 cgs), observed L (10^31 cgs). Errors are minus, plus.
IPC = [
    ("RX And", 200, 2255, (0.64, 0.09, 0.05), 0.10, (3, 0.4, 0.3)),
    ("V603 Aql", 380, 1749, (0.75, 0.12, 0.07), 1.13, (13, 2.1, 1.2)),
    ("V603 Aql", 380, 10113, (2.19, 0.09, 0.03), 2.95, (37.7, 1.5, 0.5)),
    ("AE Aqr", 80, 3247, (0.59, 0.03, 0.03), 0.81, (0.45, 0.03, 0.02)),
    ("AE Aqr", 80, 8415, (0.68, 0.02, 0.02), 0.85, (0.52, 0.01, 0.01)),
    ("AE Aqr", 80, 10624, (0.67, 0.04, 0.03), 1.08, (0.52, 0.03, 0.03)),
    ("TT Ari", 125, 3187, (1.3, 0.2, 0.1), 2.5, (2.4, 0.3, 0.2)),
    ("TT Ari", 125, 7614, (1.74, 0.05, 0.06), 3.36, (3.3, 0.1, 0.1)),
    ("YZ Cnc", 130, 3354, (0.12, 0.03, 0.03), 0.29, (0.24, 0.06, 0.05)),
    ("U Gem", 75, 948, (0.27, 0.04, 0.03), 0.33, (0.18, 0.03, 0.02)),
    ("U Gem", 75, 3179, (0.26, 0.05, 0.02), 0.35, (0.18, 0.03, 0.01)),
    ("RW Sex", 150, 3186, (0.23, 0.07, 0.02), 0.27, (0.6, 0.2, 0.1)),
    ("V3885 Sgr", 140, 3185, (0.16, 0.03, 0.03), 0.22, (0.38, 0.06, 0.07)),
    ("SU UMa", 140, 3355, (1.3, 0.1, 0.1), 1.4, (3.1, 0.3, 0.2)),
    ("SU UMa", 140, 8018, (1.26, 0.06, 0.05), 1.57, (2.9, 0.1, 0.1)),
    ("SU UMa", 140, 8357, (1.41, 0.02, 0.02), 1.94, (3.30, 0.05, 0.05)),
]


def additions(name):
    """Return original literature quantities only. Scaling is a separate step."""
    for source, pc, seq, f, corrected, lum in IPC:
        if name != source:
            continue
        common = dict(
            reference="Eracleous+91",
            instrument="Einstein IPC",
            band="0.1-3.5",
            epoch=f"sequence {seq}",
            location="Tables 1–2, IPC sequence " + str(seq),
        )
        prefix = f"ipc-{seq}-"
        if name != "AE Aqr":
            yield dict(
                common,
                mid=prefix + "obs",
                kind="flux",
                absorption="observed",
                value=f[0] * 1e-11,
                minus=f[1] * 1e-11,
                plus=f[2] * 1e-11,
            )
            # The printed RX And corrected flux is smaller than the observed one.
            yield dict(
                common,
                mid=prefix + "unabs",
                kind="flux",
                absorption="unabsorbed",
                value=corrected * 1e-11,
                note="Printed value below observed flux. Do not use for conversion."
                if seq == 2255
                else "Best-fit absorption correction.",
            )
        if seq not in (3247, 8415):
            yield dict(
                common,
                mid=prefix + "lx",
                kind="luminosity",
                absorption="observed",
                value=lum[0] * 1e31,
                minus=lum[1] * 1e31,
                plus=lum[2] * 1e31,
                distance=pc,
                parent="M03064" if name == "AE Aqr" else prefix + "obs",
            )
    if name == "HS0922+1333":
        for phase, fx, bol, lx in [
            ("bright", 5.8, 7.7, 1.83),
            ("faint", 2.6, 3.3, 0.77),
        ]:
            common = dict(
                reference="Vogel+11_HS0922",
                instrument="XMM-Newton EPIC",
                epoch="2008-11-04 " + phase + " phase",
                absorption="unabsorbed",
                location="p. 5, phase-resolved spectral fits",
                note="Two-temperature MEKAL fit.",
            )
            prefix = "hs0922-" + phase + "-"
            yield dict(common, mid=prefix + "fx", kind="flux", value=fx * 1e-14, band="0.1-5")
            yield dict(
                common,
                mid=prefix + "bol",
                kind="flux",
                value=bol * 1e-14,
                band="bolometric",
            )
            yield dict(
                common,
                mid=prefix + "lx",
                kind="luminosity",
                value=lx * 1e29,
                band="bolometric",
                distance=140,
                parent=prefix + "bol",
                note="Tabulated L matches bolometric flux at 140 pc.",
            )
    if name == "FL Cet":
        yield dict(
            mid="flcet-high-lx",
            kind="luminosity",
            value=2e31,
            distance=290,
            reference="Schmidt+05_FLCet",
            location="Distance discussion, D ≈ 290 pc",
            instrument="XMM-Newton EPIC",
            band="0.01-10",
            absorption="unknown",
            epoch="2003-07-04 high state",
            approx=True,
            note="Approximate distance (at least 25% uncertainty). Soft component poorly constrained.",
        )
    if name == "J1955+0045":
        yield dict(
            mid="igr1955-bol-lx",
            kind="luminosity",
            value=4.3e31,
            distance=100,
            reference="Bernardini+13_IGRJ19552",
            location="Sect. 4.3, IGR J1955",
            instrument="XMM-Newton",
            band="bolometric",
            absorption="unknown",
            epoch="CEMEKL fit",
            note="Published normalization. The 2.2e-11 bolometric flux gives 2.63e31 at 100 pc under isotropy. Conversion unresolved.",
        )
    if name == "QS Vir":
        yield dict(
            mid="qsvir-rass-lx",
            kind="luminosity",
            value=4.9e29,
            minus=7e28,
            plus=7e28,
            distance="",
            reference="Matranga+12_QSVir",
            location="Discussion, RASS comparison",
            instrument="ROSAT",
            band="unspecified",
            absorption="unknown",
            epoch="RASS",
            note="Historical comparison quoted by Matranga et al. Band and distance not specified there.",
        )
    if name == "AR UMa":
        yield dict(
            mid="aruma-peak-lx",
            kind="luminosity",
            value=3e33,
            distance=88,
            reference="Remillard+94_ARUMa",
            location="Abstract, Sect. 1, and §6 (p. 292)",
            instrument="Einstein IPC",
            band="bolometric",
            absorption="unabsorbed",
            epoch="1980-05-10 peak",
            approx=True,
            note="Soft component only. Model-dependent 22 eV blackbody integrated bolometrically over all photon energies assuming a π sr slab solid angle (§6, p. 292).",
        )
        for inst, state, value, parent in [
            ("ASCA", "1996 April low", 1.8e29, "M01457"),
            ("RXTE", "1996 December high", 9.4e29, "M01459"),
        ]:
            yield dict(
                mid="aruma-" + inst.lower() + "-lx",
                kind="luminosity",
                value=value,
                distance=88,
                reference="Szkody+99",
                location="Hard X-ray analysis at 88 pc",
                instrument=inst,
                band="2-10",
                absorption="unknown",
                epoch=state + " state",
                parent=parent,
                note="Marginal signal. Authors discuss non-detection and upper limits.",
            )
    if name == "AR Sco":
        common = dict(
            reference=TAKATA18,
            instrument="XMM-Newton EPIC",
            band="0.15-12",
            absorption="unabsorbed",
            epoch="2016-09-19 (XMM-Newton ObsID 0783940101)",
            location="arXiv:1712.06341v1 Table 2 & §2.2.1 (published Table 1 & §3.2) (3VMEKAL phase-averaged fit)",
            time_iso="2016-09-19",
        )
        yield dict(
            common,
            mid="takata18-xmm-fx",
            kind="flux",
            value=3.2e-12,
            minus=1e-13,
            plus=1e-13,
            error_convention="arXiv:1712.06341v1 Table 2 (published Table 1) spectral-fit uncertainty (confidence level unspecified)",
            note="Three-temperature VMEKAL phase-averaged EPIC fit (NH = 3.4e20 cm^-2, kT = 8.0, 1.7, 0.6 keV); 2VMEKAL gives 3.2 ± 0.07 × 10^-12 erg cm^-2 s^-1.",
        )
        yield dict(
            common,
            mid="takata18-xmm-lx",
            kind="luminosity",
            value=None,
            distance="",
            parent="takata18-xmm-fx",
            spectral_model="three-temperature VMEKAL",
            energy_low="0.15",
            energy_high="12.0",
            direct_flux=True,
            note="Direct 4pi d^2 F_X isotropic luminosity from Takata+18 3VMEKAL unabsorbed 0.15–12 keV flux at Gaia DR4 distance; paper quotes approximate ~4e30 erg s^-1 at 110 pc.",
        )


def extend_references(rows):
    if any(r["key"] == TAKATA18 for r in rows):
        return
    rows.append(
        {
            **dict.fromkeys(rows[0], ""),
            "id": "673",
            "key": TAKATA18,
            "short_citation": "Takata et al. (2018)",
            "doi": TAKATA18_DOI,
            "download_url": "https://arxiv.org/abs/1712.06341",
            "status": "original_full_text_checked_local_pdf",
            "note": "XMM-Newton EPIC (ObsID 0783940101, 2016-09-19, ~39 ks) spectral analysis checked in arXiv:1712.06341v1 Table 2 & §2.2.1 (published Table 1 & §3.2). Phase-averaged 3VMEKAL unabsorbed 0.15–12 keV flux 3.2 ± 0.1 × 10^-12 erg cm^-2 s^-1.",
            "full_citation": "Takata, J., Hu, C.-P., Lin, L. C. C., Tam, P. H. T., Pal, P. S., Hui, C. Y., Kong, A. K. H., & Cheng, K. S. 2018, A Non-thermal Pulsed X-Ray Emission of AR Scorpii, ApJ, 853, 106.",
            "ads_bibcode": "2018ApJ...853..106T",
            "stable_link": TAKATA18_URL,
            "verification_status": "original_text_checked",
            "research_date": "2026-12-25",
            "original_download_url": "https://arxiv.org/abs/1712.06341",
            "original_stable_link": TAKATA18_URL,
            "original_doi": TAKATA18_DOI,
            "public_reference_url": TAKATA18_URL,
            "public_reference_link_role": "stable link",
            "public_reference_link_status": "Checked 2026-12-25",
        }
    )


def review_reference(row):
    key = row["key"]
    if key in CORRECTED_DOIS:
        doi = CORRECTED_DOIS[key]
        row.update(
            doi=doi,
            stable_link="https://doi.org/" + doi,
            public_reference_url="https://doi.org/" + doi,
            release_link_repair_note="DOI corrected against journal title, volume and page.",
        )
    if key in REFERENCE_URLS and key != TAKATA18:
        url = REFERENCE_URLS[key]
        row.update(
            download_url=url,
            public_reference_url=url,
            public_reference_link_role="catalogue record" if key in CATALOGUE_ROWS else "ADS scan",
            public_reference_link_status="Checked 2026-12-24",
        )
        if key in CATALOGUE_ROWS:
            row["stable_link"] = url
    checks = {
        "Remillard+94_ARUMa": "Original scan, p. 288. Einstein high-state band flux and model soft peak checked.",
        "Szkody+99": "ASCA and RXTE marginal fluxes and luminosities checked in the original hard X-ray analysis.",
    }
    if row["key"] in checks:
        row.update(
            note=checks[row["key"]],
            status="Original X-ray text checked",
            verification_status="original_text_checked",
            research_date="2026-12-23",
        )
    if row["key"] == MO:
        updates = dict(
            doi=MO_DOI,
            stable_link=MO_URL,
            public_reference_url=MO_URL,
            download_url=MO_URL,
            status="Published version. Reference luminosity checked in journal text.",
            verification_status="published_text_checked",
            research_date="2026-12-23",
            note="Preprint v1 quotes a different normalization. Use the journal version.",
            full_citation="Mo et al. 2026, The long period radio transient ASKAP J1448−68 is a cataclysmic variable, MNRAS 553, stag2088.",
        )
        row.update({k: v for k, v in updates.items() if k in row})


def number(v):
    return "" if v is None else format(v, ".12g")


def extend_ledger(rows, ids):
    name, sid = rows[0]["source_name"], rows[0]["source_id"]
    extra = {}
    for item in additions(name):
        mid, kind, ref = item["mid"], item["kind"], item["reference"]
        extra[mid] = item
        error = item.get(
            "error_convention",
            "Fit and counting errors, excluding calibration and distance" if "minus" in item else "",
        )
        if mid == "qsvir-rass-lx":
            error = "Quoted uncertainty, confidence unspecified"
        if item.get("direct_flux"):
            error = "Flux-only errors and distance-only endpoints reported separately"
        rows.append(
            {
                **dict.fromkeys(rows[0], ""),
                "source_name": name,
                "source_id": sid,
                "measurement_id": mid,
                "parameter": "xray_" + kind,
                "component": "system",
                "unit": "erg s-1" if kind == "luminosity" else "erg cm-2 s-1",
                "value_numeric": number(item["value"]),
                "error_minus": number(item.get("minus")),
                "error_plus": number(item.get("plus")),
                "uncertainty_convention": error,
                "public_uncertainty_label": error,
                "reference_key": ref,
                "reference_ids": ids[ref],
                "location": item["location"],
                "epoch_or_state": item["epoch"],
                "method": item["instrument"]
                + " / "
                + item["band"]
                + (" keV" if item["band"] not in ("bolometric", "unspecified") else "")
                + " / "
                + item["absorption"],
                "assumption": item.get("note", "")
                + (" Published at %s pc." % item["distance"] if item.get("distance") else ""),
                "verification_status": "original_table_or_text_checked",
                "research_date": "2026-12-25" if ref == TAKATA18 else "2026-12-23",
                "source_membership": "Member",
                "is_derived": "yes" if item.get("direct_flux") else "no",
                "derived_from": (item["parent"] + " and D:" + sid) if item.get("direct_flux") else "",
                "public_property_group": "X-ray " + kind,
                "evidence_label": "Original source text checked",
                "public_limit_label": "No limit flag",
            }
        )
    for r in rows:
        mid = r["measurement_id"]
        if mid == "M04493":
            r["reference_key"] += ";Rodriguez+26"
            r["reference_ids"] += ";" + ids["Rodriguez+26"]
            r["location"] += ". Compare Rodriguez+26 §4.2."
        if mid == "M07152":
            r.update(
                location="Schwope+23 §2.1",
                epoch_or_state="eRASS1–4 stack",
                adoption_reason="Combines the four scans M07168–M07171.",
            )
        if mid in ("M07168", "M07169", "M07170", "M07171"):
            r.update(location="Schwope+23 §2.1", assumption="Observed 0.2–2.3 keV scan flux.")
        if mid == "M07172":
            r.update(
                reference_key="Schwope+23;Pelisoli+23",
                reference_ids=ids["Schwope+23"] + ";" + ids["Pelisoli+23"],
                location="Schwope+23 abstract and Pelisoli+23 p. 13",
                assumption="Same scan as M07168.",
                adoption_reason="Alternative eRASS1 estimate.",
                uncertainty_convention="Pelisoli+23 eRASS1",
                public_uncertainty_label="Pelisoli+23 eRASS1",
            )
        if mid in ("M06205", "M06207"):
            r.update(
                parameter=r["parameter"].replace("mean", "median"),
                value_text="Median of seven quiescent visits",
                assumption="Catalogue median from Collins+10 Table 3.",
                is_derived="yes",
                derived_from="Collins+10 Table 3",
            )
        if mid in ("M01456", "M01457", "M01459"):
            r["location"] = "Szkody+99 §3 and §4.1, p. 844"
        if mid == "M06332":
            r.update(
                error_minus="4e28",
                error_plus="4e28",
                location="Matranga+12 §3.1 and discussion",
            )
        if mid in (
            "M04371",
            "M04372",
            "M04373",
            "M04488",
            "M04489",
            "M04490",
            "M04491",
            "M04495",
            "M04496",
            "M04498",
            "M04499",
            "M04108",
            "M04109",
            "M04778",
            "M04779",
            "M06332",
        ):
            label = (
                "1σ"
                if mid.startswith("M041")
                else "90% confidence"
                if mid.startswith("M047")
                else "Quoted uncertainty, confidence unspecified"
                if mid == "M06332"
                else "3σ limit"
            )
            r.update(uncertainty_convention=label, public_uncertainty_label=label)
        if mid in ("M00237", "M04110"):
            lo, hi = ("0.6", "26") if mid == "M00237" else ("1.2e-12", "2.1e-12")
            r.update(
                lower_bound=lo,
                upper_bound=hi,
                limit_type="range",
                public_limit_label="Range",
            )
            if mid == "M04110":
                r.update(
                    location="V1084 Her Swift analysis, Figure 3 and Appendix A",
                    assumption="Model-dependent conversion from six Swift count rates.",
                )
        if mid in ("M04492", "M04493"):
            r.update(
                limit_type="upper",
                upper_bound=r["value_numeric"],
                public_limit_label="Upper limit",
            )
        if mid in FLUX_REVIEW:
            r["public_property_group"] = "X-ray flux"
            info = FLUX_REVIEW[mid]
            if info["native_minus"] and not r["error_minus"]:
                r.update(
                    error_minus=info["native_minus"],
                    error_plus=info["native_plus"],
                    uncertainty_convention="Catalogue errors, " + info["native_field"],
                    public_uncertainty_label="Catalogue errors, " + info["native_field"],
                )
        if mid in ("M03121", "M03123", "M07338", "mo26-xray-1kpc"):
            r["public_property_group"] = "X-ray luminosity"
        if mid == "M05354":
            r["assumption"] = "Main text specifies observed 0.5–10 keV flux."
        if mid == "M04777":
            r.update(
                value_text="Intermediate FXT flux not tabulated here. No interpolation from Figure 3.",
                location="Rose Methods and Imbrogno Figure 3",
                method="See observation log and flux evolution.",
            )
        if mid == "M01085":
            r.update(
                value_text="XMM-Newton phase-resolved fits. See bright and faint flux and luminosity entries.",
                method="Two-temperature MEKAL fit",
                evidence_label="Original source text checked",
                assumption="Two-temperature plasma.",
                location="p. 5, phase-resolved spectral fits",
                verification_status="original_table_checked",
                adoption_reason="See HS0922 phase-resolved rows.",
            )
        if mid == "M02733":
            r.update(
                parameter="total_accretion_luminosity",
                public_property_group="Accretion luminosity",
                adoption_reason="Energy-balance estimate. Excluded from X-ray luminosities.",
            )
        if mid in ("M03056", "M03061"):
            r.update(
                error_minus="3e29" if mid == "M03056" else "1e29",
                error_plus="2e29" if mid == "M03056" else "1e29",
                uncertainty_convention="Table 2 flux errors, excluding distance and calibration.",
            )
        if mid == "M07338":
            r["assumption"] += " Printed flux limit gives 4.96e31 erg/s at 3.6 kpc. Retain published 4.6e31."
        if mid == "mo26-xray-1kpc":
            r.update(
                location="Mo et al., published discussion at 1 kpc. Anumarlapudi Table 4.",
                verification_status="published_text_checked",
            )
    for r in rows:
        if r["measurement_id"] in RIDDER:
            apply_ridder(r, ids)
    return extra


def flux_rows(rows, extra):
    for r in rows:
        mid = r["measurement_id"]
        if r["public_property_group"] != "X-ray flux" or not any(
            r[k] for k in ("value_numeric", "upper_bound", "lower_bound")
        ):
            continue
        if mid in extra:
            info = dict(extra[mid], check="paper")
        else:
            info = FLUX_REVIEW[mid]
            assert info["source_name"] == r["source_name"]
        unit = r["unit"].replace("−", "-").replace("^", "")
        scale = {
            "erg cm-2 s-1": 1,
            "erg s-1 cm-2": 1,
            "1e-11 erg cm-2 s-1": 1e-11,
            "1e-12 erg cm-2 s-1": 1e-12,
            "10-12 erg cm-2 s-1": 1e-12,
            "10-13 erg cm-2 s-1": 1e-13,
        }[unit]

        def scaled(field):
            return number(float(r[field]) * scale) if r[field] else ""

        if mid in RIDDER:
            # The detail view keeps the paper's printed precision. Fail on stale inputs.
            for key, field in (
                ("value", "value_numeric"),
                ("error_minus", "error_minus"),
                ("error_plus", "error_plus"),
            ):
                expected = RIDDER[mid][key]
                assert scaled(field) == (number(float(expected)) if expected else ""), (mid, key)
        if info.get("native_value"):
            assert isclose(
                float(scaled("value_numeric")),
                float(info["native_value"]),
                rel_tol=0.002,
            )
        kind = {
            "": "value",
            "upper": "upper_limit",
            "unabsorbed flux upper limit": "upper_limit",
            "range": "range",
        }[r["limit_type"]]
        yield {
            **{
                k: r[k]
                for k in (
                    "source_id",
                    "source_name",
                    "measurement_id",
                    "component",
                    "epoch_or_state",
                    "method",
                    "assumption",
                    "uncertainty_convention",
                    "reference_key",
                    "location",
                )
            },
            **{key: r[key] for key in RIDDER_FIELDS if key in r},
            "instrument": info["instrument"],
            "band": info["band"],
            "absorption": info["absorption"],
            "unit": "erg cm-2 s-1",
            "kind": kind,
            "value": scaled("value_numeric") if kind == "value" else "",
            "lower": scaled("lower_bound"),
            "upper": scaled("upper_bound"),
            "error_minus": scaled("error_minus"),
            "error_plus": scaled("error_plus"),
            "original_unit": r["unit"],
            "scale": scale,
            "check": info["check"],
            "ledger_verification_status": r.get("verification_status", ""),
            "audit_access_status": audit_access_status(r.get("verification_status", "")),
            "audit_date": r.get("audit_date") or "2026-12-28",
            "note": info.get("note", ""),
            "native_field": info.get("native_field", ""),
        }


INSTRUMENT = {
    "Einstein IPC": "03056 03061",
    "ROSAT": "00772 01001 01002 02188 02358 03121",
    "Swift XRT": "03123 04373 04374 06336 06339 06342 06345 06580 06586 07053",
    "XMM-Newton": "00421 00571 01195 01524 01525 02093 02726 02727 02728 04490 04491 04492 04493 04495 04496 04498 04499 04779 05355 05356 05581 05582 05587 06052 06053 06332 06333 07159",
    "Suzaku": "03871",
    "eROSITA": "03725",
    "XMM-Newton EPIC": "04109",
    "RXTE PCA": "06209 06210",
    "XRISM Resolve": "06906 06907",
    "EP FXT": "07338",
}
INSTRUMENT_BY_ID = {"M" + i: k for k, v in INSTRUMENT.items() for i in v.split()}
INSTRUMENT_BY_ID["mo26-xray-1kpc"] = "XMM-Newton pn"


def luminosities(old, rows, extra, distance):
    ledger = index(rows, "measurement_id")
    sid = rows[0]["source_id"]
    result = []
    for x in old:
        mid = x["measurement_id"]
        if mid in ("M02733", "M00239"):
            continue  # total accretion power and historical FL Cet placeholder
        if x["availability"] == "unavailable":
            result.append(x)
            continue
        x["instrument"] = INSTRUMENT_BY_ID[mid]
        x["check"] = "paper"
        if mid in (
            "M04373",
            "M04490",
            "M04491",
            "M04492",
            "M04493",
            "M04495",
            "M04496",
            "M04498",
            "M04499",
        ):
            x["limit_sigma"] = "3"
            if mid in ("M04492", "M04493"):
                x.update(
                    original_limit_type="upper",
                    original_upper_bound=ledger[mid]["upper_bound"],
                )
        if mid == "M02093":
            x.update(
                energy_type="band_limited",
                energy_low_kev="0.2",
                energy_high_kev="10",
                absorption_convention="unabsorbed",
                input_flux_measurement_id="M02089",
            )
        if mid == "M00421":
            x["approximate"] = "true"
        if mid in (
            "M04109",
            "M04779",
            "M04373",
            "M04490",
            "M04491",
            "M04495",
            "M04496",
            "M04498",
            "M04499",
        ):
            x["uncertainty_convention"] = ledger[mid]["uncertainty_convention"]
        if mid in ("M03056", "M03061", "M06332"):
            x["evidence_location"] = ledger[mid]["location"]
            for key in ("error_minus", "error_plus"):
                x["original_" + key] = x[key] = ledger[mid][key]
            x["uncertainty_convention"] = ledger[mid]["uncertainty_convention"]
        if mid in (
            "M02726",
            "M02727",
            "M02728",
            "M04373",
            "M01524",
            "M01525",
            "M02358",
            "M04495",
            "M04496",
            "M04498",
            "M04499",
        ):
            x["absorption_convention"] = "unabsorbed"
        if mid in ("M03871", "M02358", "M06209", "M06210", "M00421"):
            lo, hi = {
                "M03871": ("2", "10"),
                "M02358": ("0.1", "2.4"),
                "M00421": ("0.1", "10"),
            }.get(mid, ("0.01", "100"))
            x.update(energy_low_kev=lo, energy_high_kev=hi, energy_type="band_limited")
        if mid in (
            "M01001",
            "M01002",
            "M03725",
            "M06336",
            "M06339",
            "M06342",
            "M06345",
        ):
            x["published_distance_pc"] = (
                "437" if mid.startswith("M01") else "90.31" if mid == "M03725" else "50.10"
            )
            if x["rescaling_status"] == "withheld":
                x["withheld_reason"] = (
                    "Published model or survey estimate retained without a new distance conversion."
                )
        if mid == "M02188":
            x.update(
                absorption_convention="unabsorbed",
                review_note="Alternative fit with 25 eV blackbody.",
            )
        if mid == "M04109":
            x["absorption_convention"] = "absorbed_observed"
        if mid == "M05356":
            x["published_distance_pc"] = "137"
            x["withheld_reason"] = "Bolometric model component retained at the paper distance."
        if mid == "M06333":
            x["published_distance_pc"] = "48"
            x["withheld_reason"] = "Eclipse component retained at the paper distance."
        if mid in ("M04492", "M04493", "M06053"):
            parent = {"M04492": "M04488", "M04493": "M04489", "M06053": "M06051"}[mid]
            x.update(
                check="derived",
                related_flux_measurement_id=parent,
                input_flux_measurement_id=parent,
                review_note="Alternative evaluation of the same observation from " + parent + ".",
            )
        if mid == "M06339":
            x["review_note"] = "Reported 4e29 at 50.10 pc. The printed flux gives 4.81e29 at that distance."
        if mid in ("M06580", "M06586"):
            x["review_note"] += " Paper system distance 156 ± 2 pc (§3.3). Application to this fit unclear."
            x["withheld_reason"] = "Distance used for this model is not explicit."
        if mid == "M04493":
            x["review_note"] += " Rodriguez et al. (2026) §4.2 quote <8e28 at 380 pc for the same limit."
            x["reference_keys"] = ledger[mid]["reference_key"]
        if mid == "M06345":
            x["review_note"] = "Combined Swift spectrum of the three listed epochs."
        if mid == "M07338":
            x.update(energy_type="band_limited", review_note=ledger[mid]["assumption"])
        if mid == "mo26-xray-1kpc":
            x["evidence_location"] = ledger[mid]["location"]
        result.append(x)
    d = dict(distance)
    for key in ("distance_pc", "distance_lower_pc", "distance_upper_pc"):
        d[key] = float(d[key]) if d[key] else None
    for mid in [*extra, "M03121", "M03123"]:
        if mid not in ledger or (mid in extra and extra[mid]["kind"] != "luminosity"):
            continue
        m = ledger[mid]
        item = extra.get(mid)
        if not item:
            rosat = mid == "M03121"
            item = dict(
                instrument="ROSAT" if rosat else "Swift XRT",
                band="0.1-2.4" if rosat else "unspecified",
                distance=100 if rosat else "",
                absorption="unabsorbed" if rosat else "unknown",
                note="Low-count ROSAT fit. Scaling matches the band flux at 100 pc."
                if rosat
                else "Publisher abstract. No independently established distance for rescaling.",
            )
        band = item["band"]
        lo, hi = band.split("-") if "-" in band else ("", "")
        lo = item.get("energy_low", lo)
        hi = item.get("energy_high", hi)
        unit_log = m["unit"].startswith("log10")
        value = number(10 ** float(m["value_numeric"])) if (unit_log and m["value_numeric"]) else m["value_numeric"]
        raw = dict.fromkeys(
            (
                "existing_distance_input_pc",
                "existing_distance_input_measurement_id",
                "normalization_distance_pc",
                "normalization_exponent",
                "normalization_value",
                "normalization_limit_value",
                "normalization_limit_low",
                "normalization_limit_high",
                "range_low",
                "range_high",
                "limit_value",
            ),
            "",
        )
        raw.update(
            source_id=sid,
            measurement_id=mid,
            parameter=m["parameter"],
            component=m["component"],
            original_value=m["value_numeric"],
            original_unit=m["unit"],
            original_method=m["method"],
            original_assumption=m["assumption"],
            original_epoch_or_state=m["epoch_or_state"],
            original_error_minus=m["error_minus"],
            original_error_plus=m["error_plus"],
            original_representation="log10" if unit_log else "linear",
            original_is_derived=m["is_derived"],
            reference_keys=m["reference_key"],
            evidence_location=m["location"],
            instrument=item["instrument"],
            published_distance_pc=str(item["distance"]),
            unit="erg s-1",
            value=value,
            censoring="none",
            error_minus=m["error_minus"],
            error_plus=m["error_plus"],
            uncertainty_convention=m["uncertainty_convention"],
            energy_type="band_limited" if lo else band,
            energy_low_kev=lo,
            energy_high_kev=hi,
            absorption_convention="absorbed_observed"
            if item["absorption"] == "observed"
            else item["absorption"],
            record_kind="scalar",
            availability="available",
            approximate=str(item.get("approx", False)).lower(),
            input_flux_measurement_id=item.get("parent", ""),
            review_note=item.get("note", ""),
            check="derived" if item.get("direct_flux") else ("abstract" if mid == "M03123" else "paper"),
        )
        if item.get("direct_flux"):
            raw.update(
                time_original_text=m["epoch_or_state"],
                time_iso=item.get("time_iso", ""),
                spectral_model=item.get("spectral_model", ""),
            )
        # No automatic evaluation for marginal detections or unverified normalizations.
        policy = dict(
            distance_square_compatible=[mid],
            shared_with={},
            existing_flux_inputs={},
            withheld={},
        )
        if mid.startswith("aruma-") or mid in ("igr1955-bol-lx", "qsvir-rass-lx"):
            policy["withheld"][mid] = item["note"]
        if mid == "M03121":
            raw.update(
                input_flux_measurement_id="M03119",
                normalization_value=value,
                normalization_exponent="2",
                normalization_distance_pc="100",
                record_kind="distance_normalization",
            )
        produced = products([raw], {sid: d}, ledger, policy)
        if item.get("direct_flux"):
            flux = ledger[item["parent"]]
            fval = float(flux["value_numeric"])
            out = produced[0]
            for key in list(out):
                if key.startswith(("original_", "existing_distance_input_")) and key not in (
                    "original_epoch_or_state",
                    "original_method",
                    "original_assumption",
                ):
                    out[key] = ""
            out.update(
                value="",
                published_distance_pc="",
                distance_role="preferred",
                derivation_route="direct_4pi_d_squared_flux",
                related_flux_measurement_id=flux["measurement_id"],
                input_flux_measurement_id=flux["measurement_id"],
                rescaling_status="recomputed",
                rescaling_method="direct_4pi_d_squared_flux",
                rescaling_factor="",
                withheld_reason="",
                flux_value_erg_cm2_s=flux["value_numeric"],
                flux_uncertainty_convention=flux["uncertainty_convention"],
                uncertainty_basis="Flux-only errors and distance-only endpoints reported separately",
                uncertainty_status="separate_flux_and_distance_only",
            )
            for distance_key, key in [
                ("preferred_distance_pc", "at_adopted_value_erg_s"),
                ("distance_lower_pc", "value_distance_only_lower_erg_s"),
                ("distance_upper_pc", "value_distance_only_upper_erg_s"),
            ]:
                out[key] = 4 * pi * (out[distance_key] * PC_CM) ** 2 * fval
            for side in ("minus", "plus"):
                err = out["at_adopted_value_erg_s"] * float(flux["error_" + side]) / fval
                out[f"flux_only_error_{side}_erg_s"] = err
                out[f"error_{side}"] = err
                m[f"error_{side}"] = number(err)
            m["value_numeric"] = number(out["at_adopted_value_erg_s"])
        result.extend(produced)
    for x in result:
        x["distance_basis"] = distance["distance_kind"]
        x["alternative_evaluation"] = str(
            x["measurement_id"] in ("M04492", "M04493", "M06053", "M06345")
        ).lower()
        m = ledger.get(x["measurement_id"], {})
        x["ledger_verification_status"] = m.get("verification_status", "")
        x["audit_access_status"] = audit_access_status(m.get("verification_status", ""))
        x["audit_date"] = m.get("audit_date") or "2026-12-28"
    return result
