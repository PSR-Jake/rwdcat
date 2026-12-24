# Radio measurements and the Ridder comparison

The [crosswalk](../scripts/ridder_radio.csv) follows [Ridder et al. 2023, Table 3](https://arxiv.org/pdf/2303.01438#page=8) and [Table 4](https://arxiv.org/pdf/2303.01438#page=9), arXiv v1, SHA-256 fc5f24eb2cf3ef459e828ea47b76fbb0f7b303a61270edc0061e949775075787. Count rows starting at one within each table. A dot in band_cell or ref_cell continues the prior row of the same system. The resolved fields preserve the printed attribution even where it appears wrong.

| Table | Systems | Rows | Continuations | Upper limits | Stars | Native values checked |
|---|---:|---:|---:|---:|---:|---:|
| 3 | 28 | 32 | 4 | 0 | 7 | 30 |
| 4 | 19 | 27 | 8 | 7 | 5 | 27 |

## Data model

Join [radio products](../data/gaia-dr4/radio_luminosities.csv) to the crosswalk on radio_record_id and [evidence](../data/gaia-dr4/measurements.csv) on primary_measurement_id. The normalized source JSON and image records also retain measurements withheld from luminosity calculation. The compact radio.json feeds the overview. The drawer loads the full source JSON.

* The radio products use µJy for flux density. Point-source image peaks retain µJy/beam in the drawer. The point-source convention applies only to eligible image conversions. Original ledger entries can use mJy. One mJy equals 1000 µJy. Range endpoints, asymmetric offsets, local RMS and confidence levels have distinct meanings.
* original_reference_key identifies the observing paper or cited input. compilation_reference_key identifies a secondary source where one is recorded. For four VLASS points both roles are Ridder. The ridder_* fields identify the compilation row, printed frequency, value, errors, limit, star, reference number and key. The numbers after a colon in native_ujy are the quoted uncertainty or the image RMS in Coppejans 2015 Table 3. A question mark marks an unreproduced statistic. Use the original observing setup for the product. A receiver band, single observing frequency, subband and usable bandwidth are different quantities.
* The 12 radio stars mark the authors' 10% error floor. Preserve the published precision. The two SS Cyg stars include the unchanged 180 ± 20 entry. AR Sco has a reported range. The Ridder column never adds an observation. The two historical repeat IDs M01987 and M02802 remain linked to R0024 and R0038 and outside the representative sample.
* The 354 prior rows remain. [25 dependent slices](../scripts/radio_subsets.csv), the TT Ari time-bin range, the IX Vel ATCA limit and the V1084 Her summary bring the total to 382. All 28 additions are outside the 143-row [analysis sample](../data/gaia-dr4/radio_analysis_sample.csv). Keep slices and summaries with their parents when assessing independence. Counts in the drawer refer to records. An unknown publication status outside the review does not establish a nondetection.
* DR4 corrections live in [dr4_radio.py](../scripts/dr4_radio.py), called before luminosity computation and during source assembly. The legacy data releases remain unchanged. Only the reviewed frequency inputs can generate additional frequency-scaled luminosities. Descriptive band labels do not supply a missing reference frequency.

## Primary evidence and qualifications

* [Barrett 2020 §3.1, Table 1](https://arxiv.org/pdf/2004.11418) gives the semester-dependent VLA settings. ST LMi is 13B. Tau 4 maps to RXJ0502.8+1624. V603 Aql 22 ± 3 µJy is [2] despite printed [6].
* [Coppejans 2015 Tables 2–4](https://arxiv.org/pdf/1506.00003) give RW Sex 26.8 with RMS 3.3 µJy/beam in observation 2, corresponding to [6] despite printed [2]. TT Ari 239.1 with RMS 5.5 and the compiled 240 ± 24* are one observation. V1084 Her has individual 3σ limits of 10.2 and 11.4 with RMS 3.4 and 3.8. The abstract reports 7.8 µJy/beam for the campaign. The precise combination procedure is unspecified. The V603 Aql observation 2 overlapping first and second subbands are retained as printed. Table 4 peak RMS values remain distinct from fitted errors.
* [Coppejans 2016 Tables 2–4 and A1](https://arxiv.org/pdf/1608.06295) give the full 7.976–12.022 GHz setup. Certain subbands extend to 12.024 as printed. The observation logs place SU UMa in January 2015 and YZ Cnc in November 2014. The RX And flare spectrum belongs to RX And alone. The authors describe combining observations to improve sensitivity.
* [Hewitt 2020 §3 and Tables 2–3](https://arxiv.org/pdf/2006.07918) give RW Sex 82 ± 23 and V603 Aql 233 ± 36 µJy. Ridder prints the latter for both. Section 3 reports 856 MHz total at 1284 MHz, hence 0.856–1.712 GHz nominal. A later paragraph says 865 MHz. Retain the Ridder 0.43–2.1 label only in compilation context. IX Vel on 2018-10-31 has a 42 µJy limit. [Körding 2011 §2.3](https://academic.oup.com/mnrasl/article/418/1/L129/1021740) separately reports a confusion-limited 0.6 mJy bound in 2008 without a specific frequency or confidence.
* [Ridder Table 2](https://arxiv.org/pdf/2303.01438#page=3) distinguishes AM Her and V2400 Oph despite identical first-epoch fluxes. [Figure 5](https://arxiv.org/pdf/2303.01438#page=6) identifies separate simultaneous pairs for SS Cyg. [Russell 2016 Table 1](https://arxiv.org/pdf/1605.07136) gives 0.18 ± 0.02 and 0.81 ± 0.03 mJy at 4.599 GHz, excluding 1% systematic. Outside the comparison, Table 3 gives 2012 Oct 30 and MJD 56231.10 for the same VLBA entry. The displayed note flags the one-day inconsistency.
* [Marsh 2016](https://arxiv.org/pdf/1607.08265) supports the ATCA setup. [Abada-Simon 1993 Table 1](https://articles.adsabs.harvard.edu/pdf/1993ApJ...406..692A#page=3) contains daily VLA means. The exact derivation of the AR Sco range and AE Aqr 7.5 mJy summary remains unverified. Both are marked compilation only.
* Instrument labels also use [Pavelin 1994](https://articles.adsabs.harvard.edu/pdf/1994MNRAS.269..779P), [Dulk 1983](https://articles.adsabs.harvard.edu/pdf/1983ApJ...273..249D), [Fender 2019](https://arxiv.org/pdf/1909.07241) and the named observing methods in the ledger. No telescope is inferred for the abstract-only ST LMi entry M01311. No precise setup is assigned to that record, M03709 or M01437.

## Local verification

Run from the repository root with the project Python environment.

```sh
python -B scripts/gaia_dr4.py
python -B scripts/check_radio.py
python -B scripts/check_xray.py
python -B scripts/check_dr4.py
node scripts/check_site.mjs
python -B scripts/serve_preview.py --port 8794
```

After opening the preview in Chrome, run the page functions in [check_radio_browser.js](../scripts/check_radio_browser.js) and [check_xray_browser.js](../scripts/check_xray_browser.js) through Playwright. Check both default and expanded views. The browser tests compare link targets with the site index. External server availability requires a separate check.
