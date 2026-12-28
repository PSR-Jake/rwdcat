# Ridder X-ray reference audit, 2026-12-24

The comparison uses [arXiv:2303.01438v1, Table 3 on page 8](https://arxiv.org/pdf/2303.01438v1#page=8) and [Table 4 on page 9](https://arxiv.org/pdf/2303.01438v1#page=9). The reviewed PDF has SHA-256 `fc5f24eb2cf3ef459e828ea47b76fbb0f7b303a61270edc0061e949775075787`. The [cell crosswalk](../scripts/ridder_xray.csv) includes both columns of every printed row. Row numbers start at 1 in each table, counting continuation lines. Printed precision and error signs are retained using Unicode exponents and inline asymmetric errors.

| Table | Systems | Printed rows | Rows with new flux | 1–10 keV | 0.1–10 keV | With errors | Starred |
|---|---:|---:|---:|---:|---:|---:|---:|
| 3, magnetic | 28 | 32 | 29 | 29 | 24 | 36 | 9 |
| 4, non-magnetic | 19 | 27 | 20 | 20 | 17 | 33 | 19 |

## How to interpret the exports

Join [fluxes](../data/gaia-dr4/xray_fluxes.csv) and [ledger](../data/gaia-dr4/measurements.csv) by measurement_id. The following fields apply to the 90 matching fluxes.

* `original_reference_key` is the input paper or catalogue article identified by `ridder_xray_ref` in the Table 3 note. Table 4 uses the same numbering. `compilation_reference_key` identifies Ridder+23. The comparison-band flux belongs to the compilation even where the input publication reports different bands. `catalogue_reference_key` optionally identifies an associated source record. That match alone cannot establish the exact input used by Ridder.
* The semicolon-separated keys follow this same order, paired with ledger reference_ids. The review filled 27 missing original links and added Evans+20 to both CM Phe entries while keeping the dedicated 2SXPS key. It removed the radio-only Hewitt+20 reference from both V5662 Sgr X-ray records. Thirty previously reordered lists were checked by ID. All 90 now agree in order.
* `check=compilation` counts 89. EF Eri M00413 already records the same 0.1–10 keV value from Schwope et al. (2007). It retains `check=paper` and links to both publications. There is only one measurement.
* `ridder_starred=true` marks the authors' 10% uncertainty floor. The printed errors can differ from exactly 10% after rounding. Preserve all 69 printed error pairs, including asymmetric EU UMa and the second SS Cyg point. Leave 21 unquoted errors empty. All 90 populated cells are flux values in erg cm⁻² s⁻¹. No X-ray inequalities appear in either table. Z Cam's stars refer to the uncertainty rule. The UI uses `ridder_printed_cell` and labels the provenance, with source links in both the flux table and ledger.
* The 20 `repeat` cells come from ten radio-only continuation lines. Eight `unavailable` broad-band cells concern EU UMa, AR Sco, V2400 Oph, AM Her, AE Aqr, QS Vir and both SS Cyg entries. These slots have no measurement ID. Other observations are kept separate.
* RXJ0502.8+1624 is Tau 4 on a named row. SU Uma maps to SU UMa. AR UMa's second pair inherits [21]. Its low/high-state association remains tentative. SS Cyg's second entry inherits [16]. [Figure 5](https://arxiv.org/pdf/2303.01438v1#page=6) identifies simultaneous X-ray and radio measurements at two distinct peaks. Exact Swift fit details remain unspecified.

## Link and regression checks

The 19 original keys and Ridder+23 were checked against article titles, scans and available DOI metadata. The two corrected journal identifiers are [Ramsay et al. 2004a](https://doi.org/10.1111/j.1365-2966.2004.07242.x) and [Still & Mukai 2001](https://doi.org/10.1086/338103). The [Eracleous et al. scan](https://articles.adsabs.harvard.edu/pdf/1991ApJ...382..290E) supplies the active link. Historical original_doi and original_* URLs in the references export retain the imported strings for provenance. Use public_reference_url or the [website link map](../data/gaia-dr4/reference_links.json) for current links.

| VizieR table | Verified source identifiers |
|---|---|
| IX/65/xmm4d11s | BM CrB 203008705010008, IX Vel 201119710010001, V1323 Her 205012301010001 |
| IX/58/2sxps | CM Phe 151324, V347 Pup 142122 |
| J/A+A/588/A103/cat2rxs | IM Eri J042440.8-200714, IX Vel J081518.7-491317 |

Each query returned the identified record. IX Vel's 2RXS entry is separate from its Ridder XMM pair. These checks cover published values, references and source identity. They do not reproduce spectral fits, absorption corrections or PIMMS conversions.

## Verification history and display conventions

* At the X-ray reference revision `258aa65`, the ledger contained 5,420 entries. The pre-edit PDF transcription and catalogue snapshot were checked against all 90 printed cells, including uncertainties, bands, stars and ordered links. Two builds produced identical bytes across 85 DR4 outputs.
* Subsequent DR4 audit remediation brought the ledger to 5,467 entries (following 5,422 at radio revision `73c74ac`). The interface provides all 261 X-ray fluxes across 58 X-ray-flagged systems (out of 59 total systems, defaulting to key representative rows for dense >4-flux systems with a one-click toggle to reveal all records), including the 90 Ridder cells and their 28 stars. There are 58 X-ray flags and 78 numerical luminosity records (out of 83 total rows including 5 unavailable placeholders) after expanding grouped luminosities. Published and adopted-distance estimates share a row when both exist, with verbose error conventions tucked inside each row's expandable record details.
* Follow the [offline and Chrome checks](XRAY_AUDIT.md#repeat-the-checks). Run `node scripts/check_site.mjs` for class membership, reference-distance plots, observation grouping and table assertions. The radio and X-ray browser checks exercise the same source sheets.

### Reading counts

Record counts cover all radio products or all numerical X-ray fluxes and luminosities. The raw ledger, the 151 conservative radio representatives and the luminosity display groups have different scopes. None gives a count of independent exposures.

Expand the count summary to see the mapped record IDs. Within a source, numbered visits, LOFAR IDs, XMM ObsIDs and Einstein sequences identify visits. Other dated epochs or survey passes are reported separately. An epoch may span several exposures. Calendar/MJD conflicts, semester-only descriptions and unresolved stacks do not supply extra visits. Separate arrays may observe on the same day. These display counts do not change exported data.

* GLEAM-X J0704−37 has two fluxes and eight luminosity records from one XMM epoch. Two burst windows, model choices and distance evaluations share that epoch.
* QS Vir has an XMM epoch and three dated Swift epochs. M06344 and M06345 refer to those three Swift visits together. Survey and catalogue summaries do not add resolved visits.
* YZ Cnc has Einstein IPC sequence 3354 and an XMM epoch. M06052 and M06053 share the XMM observation. Unresolved catalogue entries remain outside the count.
* The J1912 eRASS1–4 stack maps to four passes. Repeated bands add no passes. The V1084 Her radio summary maps to both constituent dates. TT Ari has two explicitly distinguished visits on the same day.
