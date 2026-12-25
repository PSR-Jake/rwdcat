# RWDCat v2.0.0-rc.1 · Gaia DR4

[Systems](../data/gaia-dr4/systems.csv) · [Distances](../data/gaia-dr4/adopted_distances.csv) · [Radio](../data/gaia-dr4/radio_luminosities.csv) · [X-rays](../data/gaia-dr4/xray_luminosities.csv) · [Sky](../figures/gaia-dr4/sky.pdf) · [CMD](../figures/gaia-dr4/cmd.pdf)

All current tables use `source_id` with the prefix `gaia-dr4:` or a name key for the one radio-only identification. Old source URLs and joins based on previous release keys are incompatible. Read `gaia_dr4_id` as a string. Blank cells indicate unavailable, withheld or inapplicable quantities.

## Identification and coordinates

The [reviewed targets](../data/gaia-dr4/targets.csv) select 58 sources in [ESA Gaia DR4](https://gea.esac.esa.int/archive/documentation/GDR4/Gaia_archive/chap_datamodel/sec_dm_main_source_catalogue/ssec_dm_gaia_source.html), queried on 2026-12-12. Of these, 54 have the ESA probable-match flag. FL Cet, Her 1, RX And and V388 Peg (†) have one candidate each and a false flag. We accepted them after checking propagated positional offsets below 0.11 mas and proper motion differences below 0.2 mas/yr per component. Their absolute G differences are 0.40–0.65 mag. All four are flagged variable. Filter on `gaia_dr4_match == "probable"` for the automatic sample. The nearest DR4 source to ASKAP J144834−685644 is 0.98″ from the MeerKAT position. We leave it unassigned.

Native RA and Dec are ICRS degrees at J2017.5. The sky map uses these positions, with approximate ICRS alignment for the published radio localization. The [main-table coordinates](../data/gaia-dr4/table_coordinates.csv) and cone search use FK5, equinox J2000. We apply the tangent-plane displacement from μα* and μδ over −17.5 yr before transforming the frame. Radial motion, NSS acceleration and covariance propagation are omitted. GPM J071507−114153 retains position epoch J2017.5 without proper motion. The MeerKAT coordinates are retained numerically with unspecified frame and epoch. Use the native astrometry and a suitable motion model for precision work.

Fields prefixed with `gaia_dr4_` follow the archive names. Position errors, parallax, bias and parallax error are in mas. Proper motions and their errors are in mas/yr. Errors are formal standard errors. RUWE is dimensionless. G, BP, RP and BP−RP are observed magnitudes or colours. ST LMi uses the NSS JerkColour solution for parallax, proper motion, their errors and RUWE. V341 Ara uses a variability-induced mover solution. We flag RUWE above 1.4 for review. This heuristic does not automatically exclude unresolved binaries.

## Distances

The archive parallax remains uncorrected in the source table. We subtract [ESA's tentative parallax bias](https://www.cosmos.esa.int/web/gaia/dr4-parallax-bias-correction) for distance inference. For 57 sources the distance table gives posterior quantiles from the likelihood of the corrected parallax p in mas with formal error σ. For distance r in pc we use

    P(r | p) ∝ r² exp(−r/L) exp[−(p − 1000/r)²/(2σ²)].

We integrate in log r over 1–100,000 pc including the Jacobian. The [exponentially decreasing space density prior](https://www2.mpia-hd.mpg.de/homes/bailer-jones/tgas_distances/parallax3.pdf) uses L = 1,350 pc. These are RWDCat estimates. A fixed scale length is a modelling choice and does not describe a fitted spatial distribution of radio white dwarfs. Formal p16/p50/p84 intervals omit zero-point uncertainty, correlations, excess noise and unmodelled binary motion. Distances of high-RUWE systems require caution.

- **54 geometric distances** use the median and p16/p84 bounds. CM Phe and V347 Pup now have RUWE below 1.4 and well-constrained DR4 parallaxes.
- **Two published SED fits** remain preferred. GLEAM-X J0704−37 has a weak parallax and uses 380 ± 10 pc (Rodriguez et al., M04418). ASKAP J174508.9−505149 has a neighbour at 0.91″ and uses 322 pc with reported bounds 261–392 pc (Knigge et al., M04669). These are model-dependent. The reported intervals have their original conventions. The distance table includes the DR4-only estimates for comparison.
- **Three distances withheld.** As a sensitivity test we also use L = 300 pc. Outside the two SED cases we withhold a preferred value if the median shifts by more than 25%. This catalog choice affects Her 1 (3.54 to 2.27 kpc). GPM J071507−114153 lacks parallax and ASKAP J144834−685644 lacks a counterpart.

## Luminosities and CMD

The [382 radio records](../data/gaia-dr4/radio_luminosities.csv) retain observation grouping, limits, flux errors and frequency qualifications (see [radio & Ridder audit](RIDDER_RADIO.md)). For eligible flux density S in μJy, Lν = 4π(d in cm)² S × 10⁻²⁹ erg s⁻¹ Hz⁻¹. Multiply by frequency in Hz for νLν. There are 308 adopted-distance evaluations, 26 coefficients at 1 kpc only, and 48 ineligible entries. J191213.72−441045.1 (`R0077`) adopts the unresolved point-source peak-brightness envelope (2–15 mJy beam⁻¹) numerically as its pulse flux-density range. Flux and distance effects are separate. Keep limits censored. The [analysis subset](../data/gaia-dr4/radio_analysis_sample.csv) retains the 143 conservative representatives.

The [X-ray audit](XRAY_AUDIT.md) covers 260 [flux records](../data/gaia-dr4/xray_fluxes.csv) for 58 systems and 77 numerical luminosity records for 39 systems. The luminosity file includes five additional unavailable rows. Of the numerical rows, 54 permit distance-squared scaling, two retain SED evaluations, five use 4πd²F and 16 retain only the published value. Use `at_adopted_*` for adopted-distance results. Three [direct flux routes](../data/gaia-dr4/xray_direct_flux_view.csv) are additional evaluations of existing observations. Compare matched bands, states, models and absorption conventions.

The [CMD input](../data/gaia-dr4/cmd_plot_input.csv) uses the same adopted distances and includes 55 systems. Exclude the three without distance and ASKAP J174508.9−505149 because of potentially contaminated BP/RP. M_G = G + 5 − 5 log₁₀(d/pc), with no extinction correction. Vertical segments transform distance endpoints at fixed G. Horizontal segments combine formal BP and RP errors in quadrature using 2.5/(ln 10 × flux S/N), ignoring covariance and variability. The [DR4 background query](../data/gaia-dr4/background.json) aggregates all qualifying Gaia DR4 stars within 100 pc (bias-corrected parallax ≥ 10 mas, `parallax_over_error >= 10`, `0 < ruwe < 1.4`, `unreliable_astrometry = false`, `unreliable_g_photometry = false`, `blended = 0`, G S/N ≥ 20, BP and RP S/N ≥ 10, and BP+RP flux excess `(phot_bp_mean_flux + phot_rp_mean_flux) / phot_g_mean_flux < 1.5 + 0.08 (BP−RP)²`) via deterministic server-side 2D binning across BP−RP [−1, 4.5] and M_G [−5, 18], yielding 220,450 stars across 7,412 populated bins to clearly trace the main sequence and white dwarf cooling track. Counts use inverse bias-corrected parallax for these high-S/N nearby stars only. This is an illustrative density background with no completeness interpretation.

## Reproduction

Install the packages in `requirements.txt`. From the repository root run

    python scripts/gaia_dr4.py
    python scripts/check_dr4.py
    npm run check

Default builds use the selected DR4 extracts and saved density grid. The build reads prior catalog files for non-Gaia measurements, classifications, published SED fits, references and grouping rules. It does not perform an old-release cross-match. Use `--refresh` for the target query, `--background` to replace the field density, and `--mukai` to refresh the [Mukai confirmed IP background](../data/gaia-dr4/mukai_ips.json) used by the interactive `P_spin / P_rec vs P_orb` scatter plot (64 confirmed intermediate polars from [Koji Mukai's IP catalog](https://asd.gsfc.nasa.gov/Koji.Mukai/iphome/catalog/omegaomega.html), 61 outside RWDCat). All three flags need curl and network access.

This work uses data from the ESA mission [Gaia](https://www.cosmos.esa.int/web/gaia), processed by the Gaia Data Processing and Analysis Consortium (DPAC). Funding for DPAC has been provided by national institutions, in particular the institutions participating in the Gaia Multilateral Agreement. See [Gaia credits](https://www.cosmos.esa.int/web/gaia/credits).
