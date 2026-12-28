# Using RWDCat v2.0.0-rc.1

## Find a system and inspect its measurements

Search the [catalog](https://psr-jake.github.io/rwdcat/) by name, alias, Gaia DR4 ID or coordinates. A coordinate query searches the displayed J2000 positions and orders matches by separation. For cross-matching, inspect the coordinate frame and epoch in the core table. Import Gaia identifiers as strings. The catalog CSV export contains one row per matching system.

Open a system to inspect its measurements. The radio table initially shows conservative representatives where available. Use **Show all** to include repeat representations. Read publication detection status, catalog evidence and censoring separately. A published detection can carry a marginal catalog assessment. The system-level **Radio detection** filter accepts explicit publication detections and secure or reported catalog detections. A reported flux alone is insufficient. Flux density and image peak brightness have distinct units. An upper or lower bound qualifies the measured quantity; an empty cell indicates missing information.

## Compare X-ray and radio luminosities

Open **Figures → X-ray vs radio luminosity**. The top axis gives Lν = 4πd²Sν in erg s⁻¹ Hz⁻¹. The lower axis gives Sνd² in mJy kpc². Dashed diagonals show (1.4 GHz) Lν / Lₓ at a fixed nominal frequency. Select a marker or use **Inspect a point** to see both measurements, follow record links, or select a nearby point. The list shows each source once. For sources with multiple pairs, use the numbered point buttons below the list. The RWDCat CSV reflects the foreground selection. **Sync with catalog filters** also applies catalog selections.

Scroll over the plot to zoom around the pointer (1×–64×), then drag to pan. The **+** button zooms around the selected point when visible. Choosing an off-screen point in **Inspect a point** brings it into view. **Reset view** restores the full axes for the current sample and layers while keeping the selected point. Zooming and panning leave the counts and CSV unchanged.

The default sample combines 50 [Ridder](RIDDER_XRAY.md) entries from 40 systems with 11 additional systems. The [radio crosswalk](RIDDER_RADIO.md) preserves multiple bands or epochs and uses the original measurement where a compilation differs. Each Ridder row uses its paired 0.1–10 keV flux, including repeats on continuation rows, scaled by 4πd² at the adopted distance. Do not count these as independent, simultaneous observations. Additional systems use Quick Scatter representatives with FIRST for AR Sco, the ASKAP image average for J1448, and the full-exposure power-law upper limit for J0704. J0704 burst windows use the same off-pulse radio upper bound, with separate 100 s X-ray limits. Reference distances add J1448 at an assumed 1 kpc and GPM J0715 at the YMW16 estimate of 3.6 kpc. Both coordinates scale as d².

**Scale to 1.4 GHz** multiplies each native Lν by (1.4 GHz / ν)ᵅ. It omits rows lacking a catalogued reference frequency. The default α = −1 follows the convention of [Rea et al. (2026), Fig. 9](https://arxiv.org/pdf/2601.10393#page=12). Native measurements remain unchanged. J1912 uses the geometric midpoint of its observed peak range. **J1912 mean (model)** isolates the [review estimate](https://github.com/nandarea/LPT_Review_2026/blob/06351511c146739fb006b37a193d25038d14aa87/Figure9_Xray_Radio_phasespace/data/J1912.txt) of 4 mJy × 0.05 at the catalog distance. The observation ID provides context for the peak range only. Optional frequency scaling of this model assumes the same 1.5 GHz reference as the peak measurement.

### Figure 9 background layers

Select a class to hide or restore its points. **Hide all** returns to the tighter RWDCat axes. **Show all** restores the seven comparison layers. Hover over a background point to see its name and coordinates. The upper-limit switch affects both samples. All other catalog controls, including optional radio scaling, affect only the foreground. **Reset all** restores all layers and the default plot settings.

The [background CSV](../data/figure9_background.csv) contains 1,704 plotted entries, including multiple observations of some sources. The [Figure 9 inputs](https://github.com/nandarea/LPT_Review_2026/tree/06351511c146739fb006b37a193d25038d14aa87/Figure9_Xray_Radio_phasespace) come from [Rea, Hurley-Walker & Caleb (2026)](https://arxiv.org/pdf/2601.10393#page=12), adapted from [Anumarlapudi et al. (2025)](https://ui.adsabs.harvard.edu/abs/2025MNRAS.542.1208A/abstract) and [Wang et al. (2025)](https://ui.adsabs.harvard.edu/abs/2025Natur.642..583W/abstract). The review's frequency conventions, distances and upper limits remain in effect for these points. The dashed connection between the two ASKAP J1832−0911 states follows the published figure.

| Layer | Entries | Selection and conversion |
|---|---:|---|
| Stars | 1,222 | Divide the radio column by 4π |
| Pulsars | 51 | Exclude flagged limits, multiply the X-ray column by 4π and include PSR J0901−4046 |
| Black hole X-ray binaries | 333 | Exclude radio limits, divide radio power by 5 GHz to obtain Lν |
| Neutron star X-ray binaries | 40 | Same treatment as black hole binaries |
| Accreting millisecond X-ray pulsars | 38 | Same radio conversion, keeping 12 radio limits |
| Magnetars | 11 | Use Sνd² and 4πd²Fₓ, keeping two radio limits |
| Other LPTs and GCRTs | 9 | Include the source-specific estimates and limits in the Python module and notebook |

The import keeps only markers inside the paper's axes, 10⁻⁵–10⁵ mJy kpc² and 10²⁷–10³⁹ erg s⁻¹. It omits the review's WD groups to avoid duplicating RWDCat. The background CSV records the input filename and one-based data row. For literals, the row denotes the Python line or the zero-based notebook cell. The limit column uses x for radio, y for X-rays and xy for both. To regenerate, check out the upstream repository at `06351511c146739fb006b37a193d25038d14aa87` and run `python scripts/figure9_background.py /path/to/LPT_Review_2026` from the RWDCat root. No external requests are required to display the plot.

## Quick Scatter Explorer

Open [Figures](https://psr-jake.github.io/rwdcat/#figures) and select a point in Quick Scatter Explorer. The luminosity presets link each plotted value to its input record. A left arrow marks an upper limit on X and a down arrow marks one on Y. Fill describes WD host confidence. The radio and X-ray measurements may come from different epochs, emission states and bands. For a system with several uncensored scalar values the plot selects the middle ranked value (upper middle for an even number); radio prefers conservative representatives. Fallbacks are the geometric midpoint of a reported range and the tightest available upper limit. The X-ray selection can use the lower endpoint of a model-dependent upper limit. A luminosity coefficient at 1 kpc scales as (d / 1 kpc)²; the scatter uses values at adopted distances.

## Download and filter individual measurements

[Data & Guide](https://psr-jake.github.io/rwdcat/#downloads) provides complete CSVs. The old [radio](https://psr-jake.github.io/rwdcat/#radio-explorer) and [X-ray](https://psr-jake.github.io/rwdcat/#xray-explorer) bookmarks open their download cards. Use the following examples independently with pandas.

### Radio continuum with measured flux density at 4–10 GHz

```python
import pandas as pd

base = "https://psr-jake.github.io/rwdcat/data/gaia-dr4"
radio = pd.read_csv(f"{base}/radio_luminosities.csv")
selection = radio.loc[
    radio["recommended_group_representative"]
    & radio["emission_category"].eq("continuum")
    & radio["observable"].eq("flux_density")
    & radio["frequency_ghz"].between(4, 10)
    & radio["censoring"].eq("none")
    & radio["flux_value_ujy"].notna()
]
print(selection[["source_id", "product_id", "frequency_ghz", "flux_value_ujy",
                 "publication_detection_status", "reference_keys"]].to_string(index=False))
```

Each row is a selected radio evaluation. This example uses the reference frequency, excludes limits, and permits unknown publication detection status. To study upper limits, select upper_limit in the censoring column and read flux_limit_ujy. Join systems on source_id and track product_id and observation_group_id when comparing repeated measurements.

### X-ray luminosities at adopted distances, with bounds kept separate

```python
import pandas as pd

base = "https://psr-jake.github.io/rwdcat/data/gaia-dr4"
xray = pd.read_csv(f"{base}/xray_luminosities.csv")
band = xray.loc[
    xray["availability"].eq("available")
    & xray["energy_low_kev"].le(1)
    & xray["energy_high_kev"].ge(1)
]
values = band.loc[band["censoring"].eq("none") & band["at_adopted_value_erg_s"].notna()]
limits = band.loc[band["censoring"].eq("upper_limit")]
print(values[["source_id", "measurement_id", "at_adopted_value_erg_s", "absorption_convention"]])
print(limits[["measurement_id", "at_adopted_limit_erg_s",
              "at_adopted_model_limit_low_erg_s", "at_adopted_model_limit_high_erg_s"]])
```

Each row is one luminosity record. The passbands include 1 keV and can have different endpoints. Compare compatible bands, absorption conventions, models and epochs before combining values. Use source_id for system joins and measurement_id for provenance. Separate direct-flux routes can share an exposure. [Phase C dictionary](PHASE_C_DATA_DICTIONARY.md) · [Phase B dictionary](PHASE_B_DATA_DICTIONARY.md)

## Reuse and cite

RWDCat is literature-selected. Survey sensitivities and parent target lists are incomplete, so its system counts cannot establish an intrinsic detection fraction. See [DR4 distance and luminosity conventions](GAIA_DR4.md) before using the tables.

Cite Zhao, J. (2026), *RWDCat: Radio White Dwarf Catalog*, v2.0.0-rc.1, Gaia DR4 and the original publications. Join on `source_id` and read `gaia_dr4_id` as a string. See the [reference manifest](../data/gaia-dr4/references.csv) and [adopted distances](../data/gaia-dr4/adopted_distances.csv).
