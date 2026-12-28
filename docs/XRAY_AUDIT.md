# X-ray data review for the local DR4 build

Reviewed 2026-12-23. The catalogue X flag means at least one numerical flux or luminosity, including limits, ranges and comparison estimates. It does not imply a secure detection. The old drawer selected luminosities only and shortened the raw ledger. All 28 formerly empty flagged systems have flux rows. Her 1 has no verified numerical entry in this review.

| Result | Systems | Records |
|---|---:|---:|
| [Flux](../data/gaia-dr4/xray_fluxes.csv) | 58 | 251 point estimates, 4 ranges, 6 upper limits |
| [Luminosity](../data/gaia-dr4/xray_luminosities.csv) | 39 | 78 numerical rows in 63 luminosity groups, 5 further placeholders |
| Adopted distance | 32 | 54 d² scalings, 6 flux conversions, 2 retained SED conversions |
| Flux only | 19 | No automatic conversion of heterogeneous measurements |

Sixteen luminosities lack an adopted evaluation. Distinct models, components, phases, combined spectra and individual visits can overlap. Group IDs describe luminosity records only. The group count does not measure independent exposures. Reference-only and adopted figures for one measurement share one row. The raw ledger includes non-X-ray quantities, non-numerical search outcomes and count rates.

The [Ridder follow-up audit](RIDDER_XRAY.md) accounts for 90 printed cells. These comprise 89 compilation records plus one existing EF Eri paper value. The source and compilation references are separately labelled.

## Reproducible evidence

Join on `measurement_id` to the [ledger](../data/gaia-dr4/measurements.csv). Resolve semicolon-separated keys in [references](../data/gaia-dr4/references.csv). Each numerical row gives a paper location or native field. The [review table](../scripts/xray_flux_review.csv) specifies instrument, band, absorption and evidence for 230 inherited fluxes. [Reviewed additions](../scripts/dr4_xray.py) supply 31 additional fluxes and original luminosities. The frozen release inputs remain unchanged.

* Evidence type (`check`), historical curation date (`research_date`), and 2026-12-28 audit retrieval status (`audit_access_status` and `audit_date = 2026-12-28`) are tracked separately. `audit_access_status` classifies every ledger row strictly (e.g., `primary_full_text_checked`, `catalog_or_data_record_checked`, `secondary_source_checked`, `locally_derived_from_published_inputs`, `literature_search_no_value`, `mixed_or_partial_access_in_audit`, `full_text_not_retrieved_in_audit`, `abstract_or_preview_only_in_audit`, `electronic_table_unarchived_in_audit`, `not_reported_in_source`) without defaulting unrecognized statuses to verified. Of the 137 fluxes with `check=paper`, 130 were checked in the 2026-12-28 audit while 7 (`Vogel+11_HS0922` `hs0922-bright-fx`, `hs0922-bright-bol`, `hs0922-faint-fx`, `hs0922-faint-bol`; `Ishida+26_SSCyg` `M06904`, `M06905`; `McSweeney+26_GPMJ0715` `M07337`) had `full_text_not_retrieved_in_audit` (HTTP 403 alone does not prove subscription/paywall status). The single `check=abstract` flux (`M03122`) is likewise flagged `full_text_not_retrieved_in_audit`. Two fluxes are reconstructed as medians and 89 comparison entries are checked against [Ridder et al. Tables 3–4](https://academic.oup.com/mnras/article/519/4/5922/6979836); their underlying fits were not reproduced. Unknown absorption stays unspecified. Among the 83 luminosity rows, 5 `check=paper` rows (`hs0922-bright-lx`, `hs0922-faint-lx`, `M06906`, `M06907`, `M07338`) and 1 `check=abstract` row (`M03123`) carry `full_text_not_retrieved_in_audit`.
* For the other 32, query the original catalogue identifiers in `native_field` using [VizieR](https://vizier.cds.unistra.fr/viz-bin/VizieR) or [HEASARC TAP](https://heasarc.gsfc.nasa.gov/xamin/vo/tap). Search around the system position within 30 arcsec and check the stored identifier. Compare source flux and catalogue errors to `native_value`, `native_minus`, `native_plus` in cgs. The offline check permits 0.2% for published rounding. The check validates the chosen entry and its transcription, without re-estimating counterpart probabilities.
* The native set comprises 14 XMM entries (IX/65/xmm4d11s and IX/59/xmm4dr9s, Flux and band-specific Flux fields), 14 Swift entries (IX/58/2sxps, FPO0 and FPU0), two eRASS1 entries (erass1main, b1_flux), one 2RXS (J/A+A/588/A103/cat2rxs, Fluxp) and one WGA (IX/31, Fx). The latter two have no adopted flux errors.
* For BS Tri, FL Cet, J1912 and QQ Vul, apply the ledger unit multiplier to the centre, both errors and bounds once. Normalized fluxes are in erg cm⁻² s⁻¹. Luminosities are in erg s⁻¹. A log value is converted as 10 to that power, with the original log shown. Quoted uncertainties and confidence levels apply to the reported quantity. The CSV separates distance-only endpoints from flux-only errors. No default confidence level or absorption correction was imposed.

The original 28 empty drawers were AM Her, AR UMa, BM CrB, BS Tri, Cas 1, CM Phe, EQ Cet, FL Cet, FR Lyn, IM Eri, J1503-2207, J1955+0045, LS IV -08 3, MR Ser, QQ Vul, RW Sex, RX And, RXJ0502.8+1624 (Tau 4), ST LMi, TT Ari, U Gem, V1043 Cen, V1323 Her, V2400 Oph, V347 Pup, V3885 Sgr, V5662 Sgr and V603 Aql. HS0922+1333 and V388 Peg also lacked flags locally.

## Decisions and remaining discrepancies

* [V347 Pup §II](https://doi.org/10.1086/168794) M05800 is a first-scan HEAO-1 LASS 3σ upper limit of approximately 10⁻¹¹. Only the upper-bound field is populated. Do not infer its energy band from the subsequent detection.

* [Eracleous et al. Tables 1–2](https://doi.org/10.1086/170716) provide 16 Einstein IPC sequences for nine members. The build reuses the six AE Aqr fluxes and its first two luminosities. For RX And sequence 2255 the printed corrected flux is 0.10 versus observed 0.64 in units of 10⁻¹¹. Preserve both with a warning. Scale only the reported observed luminosity. V603 Aql sequences 1749 and 10113 have observed fluxes 0.75 and 2.19 in the same units.
* [V388 Peg §2.1](https://www.mpe.mpg.de/~jcg/papers/rxj2157_apj537p927.pdf#page=2) gives 5.5×10⁻¹³ in 0.1–2.4 keV and 1.1×10⁻¹² bolometric. The 6.5×10²⁹ normalization at 100 pc matches the former. The [Swift abstract](https://www.sciencedirect.com/science/article/abs/pii/S1384107622001087) supports 3.6×10⁻¹² and log L = 32.3. Full fit, luminosity band and distance remain unverified. [AP CrB](https://doi.org/10.1051/0004-6361:20011434) uses the bolometric flux of 5×10⁻¹² for 6×10³⁰ at 100 pc.
* [HS0922+1333, p. 5](https://www.aanda.org/articles/aa/pdf/2011/06/aa15275-10.pdf#page=5) gives bright/faint unabsorbed fluxes of 5.8/2.6 in 0.1–5 keV and 7.7/3.3 bolometric, in 10⁻¹⁴. The 1.83/0.77 × 10²⁹ luminosities at 140 pc match the bolometric pair numerically. This band assignment is inferred. [FL Cet](https://doi.org/10.1086/426807) has an approximate 0.01–10 keV high-state luminosity of 2×10³¹ at 290 pc. The soft component is poorly constrained.
* [AR UMa, p. 288](https://ui.adsabs.harvard.edu/abs/1994ApJ...426..288R/abstract) has a high-state 0.1–3 keV flux of 4.59×10⁻¹⁰. The soft peak near 3×10³³ uses a 22 eV slab at about 88 pc. [ASCA and RXTE](https://doi.org/10.1086/307505) are marginal. Keep all three luminosities at the original distance. [V1432 Aql Table 4](https://doi.org/10.1086/429283) retains the X-ray components. M02733 is total accretion power. [Z Cam](https://doi.org/10.1093/pasj/64.4.88) uses 2–10 keV.
* [ILT J1101](https://doi.org/10.1038/s41550-025-02491-0) has two unabsorbed 3σ limits, BB and PL, at a 504 pc reference normalization. The [300 pc comparison](https://arxiv.org/abs/2604.18688) stays separate. [GLEAM-X J0704](https://doi.org/10.3847/2041-8213/ad890e) uses 1.5 kpc in the discovery paper. M04492/3 use the same fluxes at [380 pc](https://arxiv.org/abs/2501.03315). The BB limit gives 8.64×10²⁸ versus the rounded 8×10²⁸ in the later comparison. [YZ Cnc](https://doi.org/10.1051/0004-6361:20035843) M06052 uses a rounded 300 pc luminosity and M06053 uses M06051 directly. These alternative routes and the [QS Vir](https://arxiv.org/abs/2410.24157) combined spectrum do not add weight to the representative luminosity. QS Vir M06339 reports 4×10²⁹ versus 4.81×10²⁹ from its printed flux at 50.10 pc. [Matranga et al.](https://arxiv.org/abs/1201.2682) quote a historical RASS comparison without a clear band and distance.
* [ASKAP J1448, published version](https://doi.org/10.1093/mnras/stag2088) uses about 3×10³⁰ at 1 kpc. [Preprint v1](https://arxiv.org/pdf/2609.35980v1) gave about 10³⁰. Twelve model fluxes describe the same spectrum. [GPM J0715](https://www.nature.com/articles/s41550-026-03016-z) gives a 90% unabsorbed 0.5–10 keV flux limit of 3.2×10⁻¹⁴ and a luminosity limit of 4.6×10³¹ at 3.6 kpc. Isotropic conversion gives 4.96×10³¹. [J1955+0045 §4.3](https://arxiv.org/abs/1308.1230) gives 4.3×10³¹ at 100 pc versus 2.63×10³¹ calculated from 2.2×10⁻¹¹. Preserve the printed normalizations without rescaling.
* [J1912 eRASS1](https://arxiv.org/pdf/2306.09272#page=13) M07172 is another estimate of M07168. The stack M07152 overlaps four scans. [SU UMa Table 3](https://doi.org/10.1111/j.1365-2966.2009.16009.x) gives seven quiescent visits. M06205 and M06207 are catalogue medians of 1.8 and 3.1 in 10⁻¹¹. The check script includes all fourteen inputs.

## Repeat the checks

Run with Python 3.10+ and the project's scientific dependencies from the repository root.

```sh
python -B scripts/gaia_dr4.py
python -B scripts/check_dr4.py
python -B scripts/check_xray.py
npm run check
python -B scripts/serve_preview.py --port 8736
```

In a second shell with Playwright CLI and Chrome available, run the following commands.

```sh
playwright-cli open http://127.0.0.1:8736/
playwright-cli run-code "$(cat scripts/check_xray_browser.js)"
playwright-cli close
```

Expected browser totals are 59 drawers, 58 flags, 261 fluxes, 78 luminosities and 5,467 ledger rows. Offline checks test data consistency, independent formulae and selected numerical anchors. Literature review and survey lookups were manual or external. No spectra, PIMMS conversions or event data were reprocessed. The review covers the listed records and identified omissions. It cannot establish completeness over all publications.
