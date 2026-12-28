"""Standalone black-box regression tests for the RWDCat Gaia DR4 data audit."""

import csv
import json
import math
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data/gaia-dr4"
V104 = ROOT / "data/v1.0.4"


def read_csv(path):
    with path.open(encoding="utf8", newline="") as stream:
        return list(csv.DictReader(stream))


def keyed(rows, field):
    out = {row[field]: row for row in rows}
    assert len(out) == len(rows) and "" not in out, field
    return out


class DR4AuditRegressions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.measurements = read_csv(OUT / "measurements.csv")
        cls.meas = keyed(cls.measurements, "measurement_id")
        cls.radio = keyed(read_csv(OUT / "radio_luminosities.csv"), "radio_record_id")
        cls.sample = keyed(read_csv(OUT / "radio_analysis_sample.csv"), "radio_record_id")
        cls.pol_rows = read_csv(OUT / "polarization_measurements.csv")
        cls.pol_by_rec = keyed(cls.pol_rows, "record_id")
        cls.pol_by_mid = {row["measurement_id"]: row for row in cls.pol_rows}
        cls.xray_flux = keyed(read_csv(OUT / "xray_fluxes.csv"), "measurement_id")
        cls.xray_lum = keyed(read_csv(OUT / "xray_luminosities.csv"), "measurement_id")
        cls.systems = keyed(read_csv(OUT / "systems.csv"), "source_id")
        cls.sys_by_name = keyed(list(cls.systems.values()), "source_name")
        cls.refs = keyed(read_csv(OUT / "references.csv"), "key")
        cls.index_json = json.loads((OUT / "index.json").read_text(encoding="utf8"))
        cls.ref_links = json.loads((OUT / "reference_links.json").read_text(encoding="utf8"))["references"]
        cls.bundles = {
            s["source_name"]: json.loads((OUT / "sources" / f"{s['token']}.json").read_text(encoding="utf8"))
            for s in cls.index_json["systems"]
        }

    def assertClose(self, actual, expected, rel_tol=1e-7, msg=None):
        self.assertTrue(
            math.isclose(float(actual), float(expected), rel_tol=rel_tol, abs_tol=1e-18),
            msg or f"{actual} != {expected}",
        )

    def test_01_hard_invariants_no_dr3_and_frozen_assets_untouched(self):
        # Zero case-insensitive 'dr3' substring in any file under data/gaia-dr4/
        offenders = []
        for path in sorted(OUT.rglob("*")):
            if path.is_file():
                text = path.read_text(encoding="utf8", errors="ignore")
                if "dr3" in text.lower():
                    offenders.append(path.relative_to(ROOT).as_posix())
        self.assertEqual(offenders, [], f"Found forbidden 'dr3' substring in: {offenders}")

        # Frozen directories and legacy scripts remain untouched
        frozen_prefixes = (
            "data/v1.0.4/",
            "data/phase-b-v1/",
            "data/phase-c-v1/",
            "assets/phase-d-v1/",
            "assets/sources/",
            "assets/reference_links.json",
            "scripts/test_phase_b.py",
            "scripts/test_phase_c.py",
            "scripts/test_phase_d.py",
        )
        for rel in frozen_prefixes:
            self.assertTrue((ROOT / rel.rstrip("/")).exists(), rel)
        git_dir = ROOT / ".git"
        if git_dir.exists():
            proc = subprocess.run(
                ["git", "diff", "--name-only"],
                cwd=ROOT,
                check=True,
                capture_output=True,
                text=True,
            )
            changed = proc.stdout.splitlines()
            touched_frozen = [p for p in changed if p.startswith(frozen_prefixes)]
            self.assertEqual(touched_frozen, [], f"Frozen files modified: {touched_frozen}")

    def test_02_critical_value_unit_and_classification_fixes(self):
        # M04224 (V603 Aql): no 1.31±0.06 or V603 Aql flare claim; accurate Coppejans+15 non-detection
        m4224 = self.meas["M04224"]
        self.assertEqual(m4224["source_name"], "V603 Aql")
        low_text = m4224["value_text"].lower()
        self.assertNotIn("1.31", low_text)
        self.assertNotIn("100% cp flare from v603", low_text)
        if "8-min" in low_text or "100% cp" in low_text:
            self.assertIn("only tt ari showed", low_text)
        self.assertIn("no circular polarization detected in v603 aql", low_text)
        self.assertIn("coppejans+15", low_text)
        self.assertIn("§4.2", m4224["location"])
        self.assertIn("tables 3–4", m4224["location"].lower())

        # M04631 & M04632 (ASKAP J174508.9-505149): deg RA and arcsec uncertainty
        self.assertClose(self.meas["M04631"]["value_numeric"], 266.28720417, rel_tol=1e-9)
        self.assertEqual(self.meas["M04631"]["unit"], "deg")
        self.assertClose(self.meas["M04632"]["value_numeric"], 0.06)
        self.assertEqual(self.meas["M04632"]["unit"], "arcsec")

        # ILT J1101+5521 (deRuiter+25): durations, 123±7 mJy/beam peak, ObsIDs, R0078:pulse7 unwithheld
        self.assertIn("31199 s", self.meas["M04346"]["value_text"])
        for mid in ("M04347", "M04348", "M04349", "M04350"):
            self.assertIn("28799 s", self.meas[mid]["value_text"], mid)
        self.assertIn("123±7", self.meas["M04350"]["value_text"])
        for mid, obsid in [
            ("M04351", "L2030101"),
            ("M04352", "L2031002"),
            ("M04353", "L2031009"),
            ("M04354", "L2031018"),
        ]:
            self.assertEqual(self.meas[mid]["epoch_or_state"], obsid)
            self.assertIn("14400 s", self.meas[mid]["value_text"])
        pulse7 = self.radio["R0078:pulse7"]
        self.assertEqual(pulse7["eligibility_status"], "eligible")
        self.assertClose(pulse7["flux_value_ujy"], 123000.0)
        self.assertClose(pulse7["flux_error_minus_ujy"], 7000.0)
        self.assertClose(pulse7["flux_error_plus_ujy"], 7000.0)
        self.assertTrue(pulse7["lnu_value_erg_s_hz"])
        self.assertTrue(pulse7["nu_lnu_value_erg_s"])

        # Barrett+20 Table 2 all 7 luminosity records
        barrett20_expected = {
            "M02258": 1281,
            "M00794": 175,
            "M02906": 233,
            "M02375": 87,
            "M02527": 1163,
            "M02717": 38,
            "M01209": 4,
        }
        for mid, expected_val in barrett20_expected.items():
            row = self.meas[mid]
            self.assertClose(row["value_numeric"], expected_val, msg=mid)
            self.assertEqual(row["unit"], "10^21 erg s-1", mid)
            self.assertEqual(row["is_derived"], "no", mid)
            self.assertIn("10^24", row["assumption"], mid)
            self.assertIn("10^21", row["assumption"], mid)

        # M01855 & M01796 (BM CrB)
        self.assertNotEqual(self.meas["M01855"]["parameter"], "mass_ratio")
        self.assertEqual(self.meas["M01855"]["parameter"], "mass_ratio_counterfactual_exclusion_test")
        self.assertIn("NOT an adopted system mass ratio", self.meas["M01855"]["assumption"])
        self.assertIn("11%", self.meas["M01796"]["value_text"])
        self.assertIn("Szkody+05", self.meas["M01796"]["value_text"])
        self.assertIn("§3.3", self.meas["M01796"]["location"])

        # ipc-2255-obs (RX And) asymmetric X-ray flux error
        self.assertClose(self.meas["ipc-2255-obs"]["error_minus"], 9e-13)
        self.assertClose(self.meas["ipc-2255-obs"]["error_plus"], 5e-13)
        self.assertClose(self.xray_flux["ipc-2255-obs"]["error_minus"], 9e-13)
        self.assertClose(self.xray_flux["ipc-2255-obs"]["error_plus"], 5e-13)

        # M01283 & M01284 (ST LMi)
        self.assertClose(self.meas["M01283"]["value_numeric"], 2800)
        self.assertClose(self.meas["M01283"]["error_minus"], 200)
        self.assertClose(self.meas["M01283"]["error_plus"], 200)
        self.assertIn("Howell+00_STLMi", self.meas["M01284"]["reference_key"])
        self.assertIn("2600–3100 K", self.meas["M01284"]["value_text"])
        self.assertIn("Howell+00", self.meas["M01284"]["value_text"])

        # M00374 (EF Eri)
        self.assertEqual(self.meas["M00374"]["value_text"], "0.55–0.63")
        self.assertEqual(self.meas["M00374"]["reference_key"], "Filor+25_EFEri")

        # M06850 & M06898 (SS Cyg)
        m6850 = self.meas["M06850"]
        self.assertEqual(m6850["limit_type"], "")
        self.assertEqual(m6850["lower_bound"], "")
        self.assertClose(m6850["value_numeric"], 1.1)
        r6850 = self.radio["M06850"]
        self.assertEqual(r6850["eligibility_status"], "eligible")
        self.assertEqual(r6850["censoring"], "none")
        self.assertEqual(r6850["publication_detection_status"], "detection")
        self.assertClose(r6850["flux_value_ujy"], 1100.0)
        self.assertClose(r6850["frequency_ghz"], 8.5)
        self.assertTrue(r6850["lnu_value_erg_s_hz"])
        self.assertTrue(r6850["nu_lnu_value_erg_s"])
        r6898 = self.radio["M06898"]
        self.assertEqual(r6898["censoring"], "lower_limit")
        self.assertEqual(r6898["limit_operator"], ">")

        # M01301 (ST LMi) & M01360 (AR UMa)
        self.assertClose(self.meas["M01301"]["value_numeric"], -38)
        self.assertIn("§3.3", self.meas["M01301"]["location"])
        p1301 = self.pol_by_mid["M01301"]
        self.assertClose(p1301["value"], -0.38)
        self.assertEqual(p1301["handedness"], "LCP")
        self.assertIn("§3.3", p1301["evidence_location"])
        self.assertClose(self.meas["M01360"]["value_numeric"], 88)
        self.assertClose(self.meas["M01360"]["error_minus"], 18)
        self.assertClose(self.meas["M01360"]["error_plus"], 18)

        # M00554 (UZ For), M00783 (LW Cam), M00130 (Cas 1), Rose+26_data 62 rows
        self.assertIn("Barrett+17", self.meas["M00554"]["reference_key"])
        self.assertIn("table34", self.meas["M00554"]["location"])
        self.assertEqual(self.pol_by_mid["M00554"]["handedness"], "LCP")
        self.assertIn("table34", self.pol_by_mid["M00554"]["evidence_location"])
        self.assertIn("MasonGray+07", self.meas["M00783"]["reference_key"])
        self.assertEqual(self.radio["M00783"]["original_reference_key"], "MasonGray+07")
        self.assertEqual(self.meas["M00130"]["reference_key"], "Barrett+20")
        self.assertIn("Table 2", self.meas["M00130"]["location"])
        self.assertClose(self.meas["M00130"]["error_minus"], 365)
        self.assertClose(self.meas["M00130"]["error_plus"], 365)
        rose_cp = [
            m
            for m in self.measurements
            if m["reference_key"] == "Rose+26_data" and "circular_polarization" in m["parameter"]
        ]
        self.assertEqual(len(rose_cp), 62)
        self.assertTrue(all(m["parameter"] == "pulse_fractional_circular_polarization_unsigned" for m in rose_cp))

        # eligible_radio_group_count exact across all 59 systems
        for sid, s in self.systems.items():
            expected_groups = {
                r["observation_group_id"]
                for r in self.radio.values()
                if r["source_id"] == sid and r["eligibility_status"] == "eligible"
            }
            self.assertEqual(int(s["eligible_radio_group_count"]), len(expected_groups), s["source_name"])
        self.assertEqual(int(self.sys_by_name["J191213.72-441045.1"]["eligible_radio_group_count"]), 1)
        self.assertEqual(int(self.sys_by_name["V1084 Her"]["eligible_radio_group_count"]), 3)

        # sources/*.json radio_normalized 100% synchronized with radio_luminosities.csv (all 390 records)
        self.assertEqual(len(self.radio), 390)
        seen_rn = set()
        for name, bundle in self.bundles.items():
            rn = bundle["radio_normalized"]
            sid = self.sys_by_name[name]["source_id"]
            expected_rids = {r["radio_record_id"] for r in self.radio.values() if r["source_id"] == sid}
            self.assertEqual(set(rn.keys()), expected_rids, name)
            for rid, item in rn.items():
                seen_rn.add(rid)
                csv_row = self.radio[rid]
                self.assertEqual(item["censoring"], csv_row["censoring"], rid)
                for jkey, ckey in [
                    ("frequency_reference_ghz", "frequency_ghz"),
                    ("frequency_low_ghz", "frequency_low_ghz"),
                    ("frequency_high_ghz", "frequency_high_ghz"),
                ]:
                    if csv_row[ckey]:
                        self.assertClose(item[jkey], csv_row[ckey], msg=(rid, jkey))
                    else:
                        self.assertEqual(item[jkey], "", (rid, jkey))
                if csv_row["eligibility_status"] == "eligible":
                    for jkey, ckey in [
                        ("value", "flux_value_ujy"),
                        ("limit_value", "flux_limit_ujy"),
                        ("standardized_error_minus", "flux_error_minus_ujy"),
                        ("standardized_error_plus", "flux_error_plus_ujy"),
                    ]:
                        if csv_row[ckey]:
                            self.assertClose(item[jkey], csv_row[ckey], msg=(rid, jkey))
                        else:
                            self.assertEqual(item[jkey], "", (rid, jkey))
        self.assertEqual(seen_rn, set(self.radio.keys()))
        self.assertIn("M04481", seen_rn)

    def test_03_milestone2_ridder26_frequencies_and_polarization(self):
        # Ridder+26_Broadband UZ For (M07340-M07351) & MR Ser (M07352-M07363): 3 radio + 9 pol each
        for src, mids_rad, mids_pol in [
            ("UZ For", ["M07340", "M07341", "M07342"], [f"M0{i}" for i in range(7343, 7352)]),
            ("MR Ser", ["M07352", "M07353", "M07354"], [f"M0{i}" for i in range(7355, 7364)]),
        ]:
            bundle = self.bundles[src]
            bundle_rad = {r["radio_record_id"]: r for r in bundle["radio"]}
            bundle_pol = {p["record_id"]: p for p in bundle["polarization"]}
            bundle_meas = {m["measurement_id"]: m for m in bundle["evidence"]["measurements"]}
            for rid in mids_rad:
                self.assertIn(rid, self.meas)
                self.assertIn(rid, self.radio)
                self.assertIn(rid, bundle_rad)
                self.assertIn(rid, bundle_meas)
                self.assertEqual(self.radio[rid]["source_name"], src)
                self.assertEqual(self.radio[rid]["original_reference_key"], "Ridder+26_Broadband")
            for pid in mids_pol:
                self.assertIn(pid, self.meas)
                self.assertIn(pid, self.pol_by_rec)
                self.assertIn(pid, bundle_pol)
                self.assertIn(pid, bundle_meas)

        # Spot-check exact values and bands for UZ For & MR Ser
        self.assertClose(self.radio["M07340"]["flux_value_ujy"], 30)
        self.assertClose(self.radio["M07340"]["frequency_low_ghz"], 8.0)
        self.assertClose(self.radio["M07340"]["frequency_high_ghz"], 12.0)
        self.assertClose(self.radio["M07341"]["flux_value_ujy"], 35)
        self.assertClose(self.radio["M07342"]["flux_limit_ujy"], 39)
        self.assertClose(self.radio["M07342"]["frequency_low_ghz"], 2.0)
        self.assertClose(self.radio["M07342"]["frequency_high_ghz"], 4.0)
        self.assertClose(self.radio["M07352"]["flux_value_ujy"], 42)
        self.assertClose(self.radio["M07353"]["flux_value_ujy"], 308)
        self.assertClose(self.radio["M07354"]["flux_value_ujy"], 87)
        self.assertClose(self.pol_by_rec["M07358"]["value"], 256)
        self.assertEqual(self.pol_by_rec["M07358"]["handedness"], "RCP")
        self.assertClose(self.pol_by_rec["M07359"]["value"], 0.83)
        self.assertClose(self.pol_by_rec["M07359"]["error_minus"], 0.05)
        self.assertEqual(self.pol_by_rec["M07359"]["handedness"], "RCP")
        self.assertClose(self.pol_by_rec["M07361"]["value"], 59)
        self.assertClose(self.pol_by_rec["M07362"]["value"], 0.67)
        self.assertClose(self.pol_by_rec["M07362"]["error_minus"], 0.14)
        self.assertEqual(self.pol_by_rec["M07362"]["handedness"], "RCP")

        # Numeric frequency & nu_lnu populated for point-frequency radio records (and band bounds for broadband)
        point_freq_rids = [
            "R0028", "M04481", "M01439", "M01441", "M01443", "M01445", "M01447", "M01437",
            "M02601", "M02602", "M02605", "M02606", "M03147", "M06326", "M06850",
            "M00551", "M00552", "M00553", "M00556", "M00783", "M02247", "M07364", "M02363", "M02367",
            "M02497", "M02501", "M02505", "M02508", "M02509", "M02510", "M02511",
        ]
        for rid in point_freq_rids:
            row = self.radio[rid]
            self.assertEqual(row["eligibility_status"], "eligible", rid)
            self.assertTrue(row["frequency_ghz"], rid)
            if row["distance_pc"]:
                has_nu = bool(row["nu_lnu_value_erg_s"] or row["nu_lnu_limit_erg_s"])
            else:
                has_nu = bool(row["nu_lnu_value_at_1kpc_erg_s"] or row["nu_lnu_limit_at_1kpc_erg_s"])
            self.assertTrue(has_nu, rid)

        for rid, lo, hi in [("M03243", 8.0, 12.0), ("M03244", 8.0, 12.0), ("M03252", 2.0, 4.0), ("M03255", 2.0, 4.0)]:
            row = self.radio[rid]
            self.assertClose(row["frequency_low_ghz"], lo, msg=rid)
            self.assertClose(row["frequency_high_ghz"], hi, msg=rid)

        # Only the 5 unverified/paywalled eligible radio records lack both center frequency and band bounds
        no_freq_eligible = {
            r["radio_record_id"]
            for r in self.radio.values()
            if r["eligibility_status"] == "eligible" and not r["frequency_ghz"] and not r["frequency_low_ghz"]
        }
        self.assertEqual(no_freq_eligible, {"M03709", "M01311", "M06685", "M06686", "M06687"})

        # Polarization fixes
        for mid in ("M00124", "M00125", "M00126"):
            p = self.pol_by_mid[mid]
            self.assertTrue(p["original_error_minus"], mid)
            self.assertTrue(p["error_minus"], mid)
            self.assertEqual(p["error_minus"], p["error_plus"], mid)

        self.assertClose(self.pol_by_mid["M02512"]["value"], -0.87)
        self.assertClose(self.pol_by_mid["M02512"]["error_minus"], 0.35)
        self.assertEqual(self.pol_by_mid["M02512"]["handedness"], "LCP")
        self.assertClose(self.pol_by_mid["M02512"]["frequency_reference_ghz"], 8.7)
        self.assertClose(self.pol_by_mid["M02513"]["value"], 0.57)
        self.assertClose(self.pol_by_mid["M02513"]["error_minus"], 0.18)
        self.assertEqual(self.pol_by_mid["M02513"]["handedness"], "RCP")
        self.assertClose(self.pol_by_mid["M02513"]["frequency_reference_ghz"], 5.4)
        self.assertClose(self.pol_by_mid["M02366"]["value"], 1.0)
        self.assertEqual(self.pol_by_mid["M02366"]["handedness"], "RCP")
        self.assertClose(self.pol_by_mid["M02366"]["frequency_reference_ghz"], 8.7)

        rose_event_pol = [r for r in self.pol_rows if r["reference_keys"] == "Rose+26_data"]
        self.assertEqual(len(rose_event_pol), 372)
        self.assertTrue(all(r["time_mjd"] for r in rose_event_pol))

        self.assertEqual(self.pol_by_mid["M04248"]["availability"], "numerical")
        self.assertClose(self.pol_by_mid["M04248"]["value"], 0.33)
        self.assertClose(self.pol_by_mid["M04248"]["error_minus"], 0.12)
        self.assertEqual(self.pol_by_mid["M04248"]["handedness"], "RCP")
        self.assertEqual(self.pol_by_mid["M04251"]["availability"], "numerical")
        self.assertEqual(self.pol_by_mid["M04251"]["censoring"], "upper_limit")
        self.assertClose(self.pol_by_mid["M04251"]["limit_value"], 0.25)

        rw_pol_ids = [r["record_id"] for r in self.bundles["RW Sex"]["polarization"] if r["measurement_id"] in {"M03994", "M03995", "M03996", "M03997"}]
        self.assertEqual(set(rw_pol_ids), {"M03994", "M03995", "M03996", "M03997"})
        for mid in ("M03994", "M03995", "M03996", "M03997"):
            self.assertIn(mid, self.pol_by_mid)

        self.assertEqual(self.pol_by_mid["M04250"]["censoring"], "upper_limit")
        self.assertClose(self.pol_by_mid["M04250"]["limit_value"], 18)
        self.assertEqual(self.pol_by_mid["M04250"]["value"], "")
        self.assertClose(self.meas["M04250"]["upper_bound"], 18)
        self.assertEqual(self.meas["M04250"]["lower_bound"], "")

        for mid, val in [("M06300", -0.14), ("M06312", -0.33), ("M06327", -0.91)]:
            self.assertClose(self.pol_by_mid[mid]["value"], val, msg=mid)
            self.assertEqual(self.pol_by_mid[mid]["handedness"], "LCP", mid)
            self.assertClose(self.meas[mid]["value_numeric"], val * 100, msg=mid)

        # TT Ari Stokes V sub-bands ineligible
        for rid in ("M03486", "M03487", "M03488", "M03489"):
            self.assertEqual(self.radio[rid]["eligibility_status"], "ineligible", rid)
            self.assertEqual(self.radio[rid]["eligibility_reason"], "not_total_intensity", rid)

        # ASKAP J1448 MJD 60669 date fix (2024-12-25)
        for mid in ("M07224", "M07225", "M07226", "M07227", "M07228", "M07229"):
            self.assertIn("2024-12-25", self.meas[mid]["epoch_or_state"], mid)
            self.assertNotIn("2025-12-25", self.meas[mid]["epoch_or_state"], mid)

        # Symmetric error fills in measurements.csv (excluding paywalled M05516)
        sym_ids = [
            "M00100", "M00101", "M00103", "M00104", "M00107", "M00110",
            "M00123", "M00124", "M00125", "M00126", "M00127", "M00130",
            "M05512", "M05513", "M05514", "M05515", "M05523",
            "M03283", "M03284", "M05953", "M05954",
        ]
        for mid in sym_ids:
            m = self.meas[mid]
            self.assertTrue(m["error_minus"] and m["error_plus"], mid)
            self.assertClose(m["error_minus"], m["error_plus"], msg=mid)

    def test_04_milestone3_references_restorations_and_honest_statuses(self):
        # Restored active references + Gaia DR4 + MasonGray+07 + SIMBAD_SUUMa bibcode
        restored_refs = [
            "HernandezDiaz+25_LWCam",
            "SIMBAD_BMCrB",
            "SIMBAD_J1912",
            "SIMBAD_V3885Sgr",
            "SIMBAD_V5662Sgr",
            "Gaia DR4",
            "MasonGray+07",
        ]
        for key in restored_refs:
            self.assertIn(key, self.refs, key)
            self.assertIn(key, self.ref_links, key)
            self.assertIn(key, self.index_json["references"], key)
            self.assertTrue(self.ref_links[key]["url"].startswith("http"), key)
        self.assertEqual(self.refs["SIMBAD_SUUMa"]["ads_bibcode"], "2000A&AS..143....9W")

        # All measurements.csv reference_key values resolve in references.csv, reference_links.json, and index.json
        for m in self.measurements:
            keys = [k.strip() for k in m["reference_key"].split(";") if k.strip()]
            self.assertTrue(keys, m["measurement_id"])
            for k in keys:
                self.assertIn(k, self.refs, (m["measurement_id"], k))
                self.assertIn(k, self.ref_links, (m["measurement_id"], k))
                self.assertIn(k, self.index_json["references"], (m["measurement_id"], k))

        # Restored 16 non-DR3-derived v1.0.4 rows present; 7 DR3-distance-derived rows & old Gaia DR3 rows absent
        restored_v104 = {
            "M00807", "M00808", "M00809", "M01063", "M01780", "M01845",
            "M02566", "M02568", "M03101", "M03102", "M03124", "M03144",
            "M03944", "M04010", "M06575", "M06692",
        }
        excluded_dr3_derived = {"M01321", "M01779", "M03597", "M03714", "M04011", "M05650", "M05781"}
        self.assertTrue(restored_v104 <= set(self.meas.keys()))
        self.assertTrue(excluded_dr3_derived.isdisjoint(self.meas.keys()))
        v104_rows = read_csv(V104 / "rawdog_measurements.csv")
        old_gaia_v104_ids = {
            r["measurement_id"]
            for r in v104_rows
            if r["reference_key"] in ("GaiaDR3+22", "BailerJones+21")
        }
        self.assertTrue(old_gaia_v104_ids.isdisjoint(self.meas.keys()))

        # M06353 (QS Vir) marked not_reported_in_source
        self.assertEqual(self.meas["M06353"]["verification_status"], "not_reported_in_source")
        self.assertIn("Not reported in cited source", self.meas["M06353"]["value_text"])

        # Paywalled / unarchived refs carry honest status (no false full_text_verified)
        paywalled_refs = [
            "McSweeney+26_GPMJ0715", "Ishida+26_SSCyg", "Sharp+26_SSCyg", "Vogel+11_HS0922",
            "Schwope+03_HUAqr", "Schwope+11_HUAqr", "Koerding+11_V3885Sgr", "Koerding+11_IXVel",
            "Denisenko+06_BSTri", "Borisov+15_BSTri", "ZenginCamurdan+23_V388Peg",
            "GilmozziSelvelli+24_V3885Sgr", "Sanad+15_EUUMa", "Rinkoski+25_STLMi", "Harrison+18",
        ]
        for key in paywalled_refs:
            r = self.refs[key]
            self.assertEqual(r["verification_status"], "full_text_not_retrieved_in_audit", key)
            self.assertNotIn("full_text_checked", r["verification_status"])

        for key in ("Campbell+08_EQCet", "Schwope+95_EUUMa", "RawlsAAS211_CMPhe"):
            self.assertEqual(self.refs[key]["verification_status"], "abstract_only_unverified", key)
        for key in ("Schwope+24_eROSITA", "Petrik+15_V1323Her", "RoseCode_ASKAP174508"):
            self.assertEqual(self.refs[key]["verification_status"], "electronic_table_unarchived", key)

        # TAP-verified recoveries (Evans+20, Boller+16, Schwope+24_eROSITA, SIMBAD, BailerJones+18_Her1)
        self.assertClose(self.meas["M02230"]["value_numeric"], 1151.5018)
        self.assertEqual(self.meas["M02230"]["verification_status"], "verified_live_tap_query")
        self.assertClose(self.meas["M06776"]["value_numeric"], 90.55916724)
        self.assertClose(self.meas["M06777"]["value_numeric"], -7.11058867)
        for mid in ("M01756", "M01762", "M00659", "M00660", "M01773", "M01778", "M03893", "M03905"):
            self.assertEqual(self.meas[mid]["verification_status"], "verified_live_tap_query", mid)

    def test_05_gate2_polarization_sync_summary_and_paywalled_integrity(self):
        # 1. M04224 (V603 Aql) in polarization_measurements.csv & sources/afe9832200b5.json
        p4224 = self.pol_by_mid["M04224"]
        b_v603 = json.loads((OUT / "sources/afe9832200b5.json").read_text(encoding="utf8"))
        b_p4224 = next(p for p in b_v603["polarization"] if p["measurement_id"] == "M04224")
        for row in (p4224, b_p4224):
            self.assertEqual(row["original_text"], self.meas["M04224"]["value_text"])
            self.assertNotIn("1.31", row["original_text"])
            self.assertIn("no circular polarization detected in v603 aql", row["original_text"].lower())
            self.assertEqual(row["original_unit"], "")
            self.assertEqual(row["evidence_location"], "§4.2 and Tables 3–4")

        # 2. M07225, M07226, M07228, M07229 (ASKAP J144834-685644) in polarization_measurements.csv & sources/71817c95247b.json
        b_askap = json.loads((OUT / "sources/71817c95247b.json").read_text(encoding="utf8"))
        b_askap_pol = {p["measurement_id"]: p for p in b_askap["polarization"]}
        for mid in ("M07225", "M07226", "M07228", "M07229"):
            for row in (self.pol_by_mid[mid], b_askap_pol[mid]):
                self.assertEqual(row["time_iso"], "2024-12-25", mid)
                for fld in ("time_iso", "time_original_text", "original_epoch_or_state"):
                    self.assertNotIn("2025-12-25", row[fld], (mid, fld))
                self.assertIn("Table B1", row["original_assumption"], mid)
                self.assertIn("2024-12-25", row["original_assumption"], mid)

        # 3. evidence_location sync for M03243-M03246 and M01302-M01305
        for rid, expected_loc in [("M03243", "Table 3"), ("M03244", "Table 3"), ("M01302", "Table 5 (p. 6)")]:
            self.assertEqual(self.radio[rid]["evidence_location"], expected_loc, rid)
            self.assertEqual(self.meas[rid]["location"], expected_loc, rid)
        for mid, expected_loc in [
            ("M03245", "Table 3"),
            ("M03246", "Table 3"),
            ("M01303", "Table 5 (p. 6)"),
            ("M01304", "Table 5 (p. 6) and §3.3"),
            ("M01305", "Table 6 (p. 6)"),
        ]:
            self.assertEqual(self.pol_by_mid[mid]["evidence_location"], expected_loc, mid)
            self.assertEqual(self.meas[mid]["location"], expected_loc, mid)

        # 4. systems.csv & index.json summary counts/flags across all 59 systems
        idx_by_id = {s["source_id"]: s for s in self.index_json["systems"]}
        for sid, s in self.systems.items():
            ix = idx_by_id[sid]
            actual_pol = sum(1 for r in self.pol_rows if r["source_id"] == sid)
            self.assertEqual(int(s["polarization_record_count"]), actual_pol, s["source_name"])
            self.assertEqual(int(ix["polarization_record_count"]), actual_pol, s["source_name"])

            has_ul = any(r["source_id"] == sid and r["censoring"] == "upper_limit" for r in self.radio.values())
            has_el_ul = any(
                r["source_id"] == sid and r["censoring"] == "upper_limit" and r["eligibility_status"] == "eligible"
                for r in self.radio.values()
            )
            self.assertEqual(s["has_radio_upper_limit"], str(has_ul), s["source_name"])
            self.assertEqual(str(ix["has_radio_upper_limit"]), str(has_ul), s["source_name"])
            self.assertEqual(s["has_eligible_radio_upper_limit"], str(has_el_ul), s["source_name"])
            self.assertEqual(str(ix["has_eligible_radio_upper_limit"]), str(has_el_ul), s["source_name"])

        self.assertEqual(int(self.sys_by_name["UZ For"]["polarization_record_count"]), 16)
        self.assertEqual(int(self.sys_by_name["MR Ser"]["polarization_record_count"]), 11)
        self.assertEqual(int(self.sys_by_name["RW Sex"]["polarization_record_count"]), 5)
        self.assertEqual(self.sys_by_name["Z Cam"]["has_radio_upper_limit"], "True")
        self.assertEqual(self.sys_by_name["Z Cam"]["has_eligible_radio_upper_limit"], "True")

        # 5. Unretrieved integrity: zero numeric changes vs v1.0.4 + M05516/M00250/M00297 checks
        v104_by_id = keyed(read_csv(V104 / "rawdog_measurements.csv"), "measurement_id")
        for m in self.measurements:
            if m["verification_status"] == "full_text_not_retrieved_in_audit" and m["measurement_id"] in v104_by_id:
                v = v104_by_id[m["measurement_id"]]
                for fld in ("value_numeric", "error_minus", "error_plus", "lower_bound", "upper_bound"):
                    self.assertEqual(m[fld], v[fld], (m["measurement_id"], fld))
        self.assertEqual(self.meas["M05516"]["error_plus"], "")
        self.assertEqual(self.meas["M00250"]["verification_status"], "mixed_local_checked_and_Denisenko06_full_text_not_retrieved")
        self.assertEqual(self.meas["M00297"]["verification_status"], "mixed_local_checked_and_Denisenko06_full_text_not_retrieved")

    def test_06_review_remediations_2026_12_28(self):
        # 1. Rose+26_data: 62 circular polarization fraction rows are unsigned across CSV, JSON, and bundle
        pol_json = json.loads((OUT / "polarization.json").read_text(encoding="utf8"))
        rose_pol_csv = [r for r in self.pol_rows if r["reference_keys"] == "Rose+26_data" and "circular_polarization" in r["parameter"]]
        rose_pol_json = [r for r in pol_json if r.get("reference_keys") == "Rose+26_data" and "circular_polarization" in r.get("parameter", "")]
        rose_bundle = [r for r in self.bundles["ASKAP J174508.9-505149"]["polarization"] if r["reference_keys"] == "Rose+26_data" and "circular_polarization" in r["parameter"]]
        for group in (rose_pol_csv, rose_pol_json, rose_bundle):
            self.assertEqual(len(group), 62)
            self.assertTrue(all(r["parameter"] == "pulse_fractional_circular_polarization_unsigned" for r in group))
            self.assertTrue(all(r["sign_representation"] == "unsigned" for r in group))
            self.assertTrue(all(float(r["value"]) >= 0 for r in group))
        # Signed Stokes V preserved untouched (33 negative events)
        rose_v = [r for r in self.pol_rows if r["reference_keys"] == "Rose+26_data" and r["parameter"] == "pulse_peak_stokes_V"]
        self.assertEqual(len(rose_v), 62)
        self.assertEqual(sum(float(r["value"]) < 0 for r in rose_v), 33)

        # 2. M04224 parameter semantic rename
        self.assertEqual(self.meas["M04224"]["parameter"], "radio_circular_polarization_non_detection")
        self.assertEqual(self.pol_by_mid["M04224"]["parameter"], "radio_circular_polarization_non_detection")

        # 3. Mason & Gray (2007): LW Cam M00783 (<140 uJy Table 1) and AR UMa M01435-M01438
        m783 = self.radio["M00783"]
        self.assertClose(m783["flux_limit_ujy"], 140.0)
        self.assertClose(m783["lnu_limit_erg_s_hz"], 4.588075654949685e16, rel_tol=1e-4)
        self.assertClose(m783["nu_lnu_limit_erg_s"], 3.870500622515554e26, rel_tol=1e-4)
        self.assertEqual(m783["limit_sigma"], "4")
        self.assertEqual(m783["value_provenance"], "original")
        self.assertEqual(m783["original_reference_key"], "MasonGray+07")
        self.assertEqual(m783["compilation_reference_key"], "")
        self.assertIn("M00783", self.sample)
        self.assertClose(self.meas["M00783"]["upper_bound"], 140.0)
        self.assertIn("Table 1 (p. 664)", self.meas["M00783"]["location"])
        for mid in ("M01435", "M01436"):
            self.assertIn("Table 1 (p. 664)", self.meas[mid]["location"], mid)
            self.assertEqual(self.radio[mid]["value_provenance"], "original", mid)
        self.assertIn("Table 2 (p. 665)", self.meas["M01437"]["location"])
        self.assertEqual(self.radio["M01437"]["parent_record_id"], "M01436")
        self.assertEqual(self.radio["M01437"]["independence_status"], "dependent_subset")
        self.assertNotIn("M01437", self.sample)
        self.assertEqual(self.radio["M01438"]["independence_status"], "dependent_summary")
        for key in ("MasonGray+07", "MasonGray+07_ARUMa"):
            self.assertNotIn("not accessible", self.refs[key]["note"].lower())
            self.assertEqual(self.refs[key]["verification_status"], "original_full_text_checked_local_pdf")

        # 4. Barrett+17 single-channel detections & V1323 Her Obs-ID grouping & M02510/M02511 stale reasons
        self.assertEqual(len(self.sample), 151)
        for rid, ch in [
            ("M00551", "LCP"), ("M02247", "RCP"), ("M02363", "RCP"), ("M02497", "LCP"), ("M02501", "RCP"),
            ("M00552", "LCP"), ("M00553", "LCP"), ("M02365", "RCP"), ("M02510", "LCP"), ("M02511", "RCP"),
        ]:
            r = self.radio[rid]
            self.assertEqual(r["polarization_channel"], ch, rid)
            self.assertEqual(r["total_intensity_status"], "single_circular_polarization_channel_stokes_i_unconfirmed", rid)
            self.assertEqual(r["eligibility_status"], "eligible", rid)
            self.assertNotIn(rid, self.sample, rid)
        for rid in ("M02510", "M02511"):
            self.assertNotIn("no error in electronic row", self.meas[rid]["adoption_reason"].lower())
        self.assertEqual(self.radio["M02497"]["observation_group_id"], self.radio["M02505"]["observation_group_id"])
        self.assertEqual(self.radio["M02501"]["observation_group_id"], self.radio["M02508"]["observation_group_id"])
        self.assertNotEqual(self.radio["M02505"]["observation_group_id"], self.radio["M02508"]["observation_group_id"])
        self.assertIn("M02505", self.sample)
        self.assertIn("M02508", self.sample)

        # 5. X-ray verification propagation & 12 non-contradictory reference notes
        for mid in ("hs0922-bright-fx", "hs0922-bright-bol", "hs0922-faint-fx", "hs0922-faint-bol", "M06904", "M06905", "M03122", "M07337"):
            self.assertEqual(self.xray_flux[mid]["audit_access_status"], "full_text_not_retrieved_in_audit", mid)
        for mid in ("hs0922-bright-lx", "hs0922-faint-lx", "M06906", "M06907", "M03123", "M07338"):
            self.assertEqual(self.xray_lum[mid]["audit_access_status"], "full_text_not_retrieved_in_audit", mid)
        for key in (
            "Vogel+11_HS0922", "Koerding+11_IXVel", "Koerding+11_V3885Sgr",
            "Schwope+03_HUAqr", "Schwope+11_HUAqr", "Denisenko+06_BSTri",
            "GilmozziSelvelli+24_V3885Sgr", "Ishida+26_SSCyg", "Sharp+26_SSCyg",
            "Sanad+15_EUUMa", "Schwope+24_eROSITA", "McSweeney+26_GPMJ0715",
        ):
            self.assertIn("2026-12-28 audit:", self.refs[key]["note"], key)

        # 6. recorded_radio_observation_count and R0098-R0101 full precision
        self.assertEqual(self.sys_by_name["AR Sco"]["recorded_radio_observation_count"], "2")
        self.assertEqual(self.sys_by_name["IX Vel"]["recorded_radio_observation_count"], "2")
        self.assertEqual(self.sys_by_name["MR Ser"]["recorded_radio_observation_count"], "5")
        self.assertEqual(self.sys_by_name["UZ For"]["recorded_radio_observation_count"], "4")
        self.assertEqual(self.sys_by_name["V1084 Her"]["recorded_radio_observation_count"], "2")
        self.assertEqual(self.sys_by_name["GPM J071507-114153"]["recorded_radio_observation_count"], "4")
        self.assertClose(self.radio["R0098"]["flux_value_ujy"], 1561216.619447534, rel_tol=1e-12)

    def test_07_followup_review_2026_12_28(self):
        # 1. Her 1 published AJ 154:252 records (M07364 flux & M07365 circular polarization) + M00554 Table 4
        r7364 = self.radio["M07364"]
        self.assertEqual(r7364["source_name"], "Her 1")
        self.assertClose(r7364["flux_value_ujy"], 90.0)
        self.assertClose(r7364["flux_error_minus_ujy"], 31.0)
        self.assertClose(r7364["frequency_ghz"], 21.1)
        self.assertEqual(r7364["polarization_channel"], "RCP")
        self.assertEqual(r7364["total_intensity_status"], "single_circular_polarization_channel_stokes_i_unconfirmed")
        self.assertEqual(r7364["eligibility_status"], "eligible")
        self.assertNotIn("M07364", self.sample)
        self.assertEqual(r7364["parent_record_id"], "M02247")
        self.assertEqual(r7364["observation_group_id"], self.radio["M02247"]["observation_group_id"])
        p7365 = self.pol_by_rec["M07365"]
        self.assertClose(p7365["value"], 0.96)
        self.assertClose(p7365["error_minus"], 0.31)
        self.assertEqual(p7365["handedness"], "RCP")
        self.assertClose(p7365["frequency_reference_ghz"], 21.1)
        self.assertIn("AJ 154:252 Table 4", self.meas["M00554"]["location"])
        self.assertIn("AJ 154:252 Table 4", self.pol_by_mid["M00554"]["evidence_location"])
        self.assertClose(self.meas["M00554"]["value_numeric"], 13)
        self.assertEqual(self.pol_by_mid["M00554"]["handedness"], "LCP")

        # Barrett+17 reference notes distinguish preprint vs published AJ/VizieR (no false journal-vs-electronic conflict)
        for key in (
            "Barrett+17_UZFor", "VizieR_Barrett17_UZFor", "Barrett+17_Her1",
            "Barrett+17_V1007Her", "Barrett17_CDS_V1007Her", "Barrett+17_V1323Her",
            "VizieRBarrett17_V1323Her",
        ):
            note = self.refs[key]["note"]
            self.assertIn("AJ 154:252", note, key)
            self.assertIn("arXiv", note, key)

        # 2. V1323 Her Table 5 background-region sensitivities (M02506 & M02507) are ineligible, no source L_nu upper limit
        rad_json = {r["radio_record_id"]: r for r in json.loads((OUT / "radio.json").read_text(encoding="utf8"))}
        for mid, sens in [("M02506", 63.0), ("M02507", 33.0)]:
            r = self.radio[mid]
            m = self.meas[mid]
            rj = rad_json[mid]
            self.assertEqual(r["eligibility_status"], "ineligible", mid)
            self.assertEqual(r["eligibility_reason"], "background_region_sensitivity_not_source_upper_limit", mid)
            self.assertEqual(r["censoring"], "none", mid)
            self.assertEqual(r["flux_limit_ujy"], "", mid)
            self.assertEqual(r["lnu_limit_erg_s_hz"], "", mid)
            self.assertEqual(r["nu_lnu_limit_erg_s"], "", mid)
            self.assertClose(r["background_sensitivity_3sigma_ujy"], sens, msg=mid)
            self.assertEqual(m["limit_type"], "", mid)
            self.assertEqual(m["upper_bound"], "", mid)
            self.assertClose(m["value_numeric"], sens, msg=mid)
            self.assertIn("background_region_sensitivity_not_source_non_detection", rj["quality_flags"], mid)
            self.assertClose(rj["background_sensitivity_3sigma_ujy"], sens, msg=mid)

        # 3. audit_date == 2026-12-28 across all 108 unretrieved rows, historical research_date preserved, strict classifier
        unret = [m for m in self.measurements if m["verification_status"] == "full_text_not_retrieved_in_audit"]
        self.assertEqual(len(unret), 108)
        self.assertTrue(all(m["audit_date"] == "2026-12-28" for m in unret))
        self.assertEqual(self.meas["hs0922-bright-fx"]["research_date"], "2026-12-23")
        self.assertEqual(self.meas["M06904"]["research_date"], "2026-09-25")
        self.assertEqual(self.xray_flux["hs0922-bright-fx"]["audit_date"], "2026-12-28")
        self.assertEqual(self.xray_flux["M06904"]["audit_date"], "2026-12-28")
        self.assertEqual(self.xray_lum["hs0922-bright-lx"]["audit_date"], "2026-12-28")
        self.assertEqual(self.xray_lum["M06906"]["audit_date"], "2026-12-28")
        statuses = {m["audit_access_status"] for m in self.measurements}
        self.assertNotIn("unclassified_verification_status", statuses)
        self.assertNotIn("verified_in_audit", statuses)

        # 4. Zero stale descriptions in sources/*.json radio_normalized
        for name, bundle in self.bundles.items():
            for rid, q in bundle["radio_normalized"].items():
                if rid in ("M01439", "M01441", "M01443", "M01445", "M01447"):
                    continue
                for fld in ("qualification", "original_assumption", "original_method"):
                    txt = (q.get(fld) or "").lower()
                    for bad in (
                        "not retrieved",
                        "unavailable in this audit",
                        "not accessible",
                        "no original time series",
                        "survey-reported approximate",
                        "uncertainty not supplied",
                    ):
                        self.assertNotIn(bad, txt, (name, rid, fld, txt))

    def test_08_round3_review_2026_12_28(self):
        # 1. Zero research_date drift across all inherited rows vs baseline 03221fd7; audit_date == 2026-12-28 on all rows
        self.assertEqual(len(self.measurements), 5467)
        self.assertTrue(all(m["audit_date"] == "2026-12-28" for m in self.measurements))
        for mid, expected_rd in [
            ("M07337", "2026-12-23"), ("M07338", "2026-12-23"), ("M07339", "2026-12-23"),
            ("M02506", "2026-09-24"), ("M02507", "2026-09-24"),
            ("M00783", "2026-09-23"), ("M04224", "2026-09-25"), ("M06353", "2026-09-25"),
        ]:
            self.assertEqual(self.meas[mid]["research_date"], expected_rd, mid)
        if (ROOT / ".git").exists():
            import io
            proc = subprocess.run(
                ["git", "show", "03221fd74614703130c491f51fdbb3399a5e5bc0:data/gaia-dr4/measurements.csv"],
                cwd=ROOT,
                check=True,
                capture_output=True,
                text=True,
            )
            base_meas = keyed(list(csv.DictReader(io.StringIO(proc.stdout))), "measurement_id")
            drifts = [
                (mid, base_meas[mid]["research_date"], self.meas[mid]["research_date"])
                for mid in sorted(base_meas.keys() & self.meas.keys())
                if base_meas[mid]["research_date"] != self.meas[mid]["research_date"]
            ]
            self.assertEqual(drifts, [], f"Unexpected research_date drift vs 03221fd7: {drifts}")

        # 2. VizieR_Barrett17_UZFor status synchronized in references.csv and UZ For bundle
        self.assertNotEqual(self.refs["VizieR_Barrett17_UZFor"]["status"], "catalog_query_conflict_with_article_table")
        self.assertEqual(self.refs["VizieR_Barrett17_UZFor"]["status"], "exact_catalog_query_plus_original_full_text")
        uz_refs = {r["key"]: r for r in self.bundles["UZ For"]["evidence"]["references"]}
        self.assertEqual(uz_refs["VizieR_Barrett17_UZFor"]["status"], "exact_catalog_query_plus_original_full_text")

        # 3. M02506 & M02507 cite AJ 154:252 Table 5 & arXiv:1702.07631v1 Table 4 (never preprint Table 5)
        for mid, rms in [("M02506", "21"), ("M02507", "11")]:
            loc = self.meas[mid]["location"]
            eloc = self.radio[mid]["evidence_location"]
            for s in (loc, eloc):
                self.assertIn("AJ 154:252", s, mid)
                self.assertIn("Table 5", s, mid)
                self.assertIn("arXiv:1702.07631v1 Table 4", s, mid)
                self.assertIn(f"3×{rms}", s, mid)
                self.assertNotIn("arXiv:1702.07631v1 §3 & Table 5", s, mid)

        # 4. Zero unsubstantiated 'paywall' wording in measurements.csv; all 33 mixed rows classified cleanly
        paywall_hits = [
            m["measurement_id"]
            for m in self.measurements
            if "paywall" in (
                m["verification_status"] + " " + m["location"] + " " + m["assumption"] + " " + m["adoption_reason"]
            ).lower()
        ]
        self.assertEqual(paywall_hits, [], f"Unexpected paywall wording in measurements.csv: {paywall_hits}")
        statuses = {m["audit_access_status"] for m in self.measurements}
        self.assertNotIn("unclassified_verification_status", statuses)
        self.assertEqual(sum(m["audit_access_status"] == "mixed_or_partial_access_in_audit" for m in self.measurements), 57)


def main():
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(DR4AuditRegressions)
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if result.wasSuccessful() else 1)


if __name__ == "__main__":
    main()
