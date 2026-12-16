# Using RWDCat v2.0.0-rc.1

## Find a system and inspect its measurements

Search the [catalog](https://psr-jake.github.io/rwdcat/) by name, alias, Gaia DR4 ID or coordinates. A coordinate query searches the displayed J2000 positions and orders matches by separation. For cross-matching, inspect the coordinate frame and epoch in the core table. Import Gaia identifiers as strings. The catalog CSV export contains one row per matching system.

Open a system to inspect its measurements. The radio table initially shows conservative representatives where available. Use **Show all** to include repeat representations. Read publication detection status, catalog evidence and censoring separately. A published detection can carry a marginal catalog assessment. The system-level **Radio detection** filter accepts explicit publication detections and secure or reported catalog detections. A reported flux alone is insufficient. Flux density and image peak brightness have distinct units. An upper or lower bound qualifies the measured quantity; an empty cell indicates missing information.

Open [Figures](https://psr-jake.github.io/rwdcat/#figures) and select a point. The luminosity presets link each plotted value to its input record. A left arrow marks an upper limit on X and a down arrow marks one on Y. Fill describes WD host confidence. The radio and X-ray measurements may come from different epochs, emission states and bands. For a system with several uncensored scalar values the plot selects the middle ranked value (upper middle for an even number); radio prefers conservative representatives. Fallbacks are the geometric midpoint of a reported range and the tightest available upper limit. The X-ray selection can use the lower endpoint of a model-dependent upper limit. A luminosity coefficient at 1 kpc scales as (d / 1 kpc)²; the scatter uses values at adopted distances.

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
