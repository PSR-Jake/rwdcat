// Slide-over Source Sheet drawer: fast overview, measurements, external lookups, and collapsible provenance.

import { loadSourceDetail } from './data.js';
import { formatRA, formatDec, formatCoordPairAscii } from './coords.js';
import {
  esc, present, numOrNull, splitList, formatSci, formatCompactNumber,
  formatUnit, prettyLabel, symbolMarkup, classTagsHtml,
  formatSubclassStatus, formatSpectralModel,
} from './format.js';

const COPY_SVG = `<svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M6 3a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1v-1.5H6a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v1H13V5a2 2 0 0 0-2-2H6Zm3 4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H9Zm-.5 2a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-.5.5H9a.5.5 0 0 1-.5-.5V9Z"/></svg>`;

function refUrl(key, refLinks, globalRefs, refObj) {
  const pref = refLinks?.[key]?.url;
  if (pref && /^https?:\/\//i.test(pref)) return pref;
  const g = globalRefs?.[key];
  if (g && /^https?:\/\//i.test(g)) return g;
  const pub = refObj?.public_reference_url || refObj?.stable_link;
  if (pub && /^https?:\/\//i.test(pub)) return pub;
  if (refObj?.ads_bibcode) return `https://ui.adsabs.harvard.edu/abs/${encodeURIComponent(refObj.ads_bibcode)}/abstract`;
  return null;
}

function renderRefLink(key, refLinks, globalRefs) {
  if (!present(key)) return '—';
  const url = refUrl(key, refLinks, globalRefs);
  return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(key)}</a>` : esc(key);
}

function formatRadioFlux(r) {
  const im = r.image;
  const prefix = r.censoring === 'upper_limit' ? '&lt; ' : r.censoring === 'lower_limit' ? '&gt; ' : '';
  if (im && Object.keys(im).length) {
    const v = im.image_limit_ujy_beam || im.image_value_ujy_beam ||
      (present(im.image_range_low_ujy_beam) && present(im.image_range_high_ujy_beam)
        ? `${formatCompactNumber(im.image_range_low_ujy_beam)}–${formatCompactNumber(im.image_range_high_ujy_beam)}` : null);
    if (v) return `${prefix}${typeof v === 'string' && v.includes('–') ? v : formatCompactNumber(v)} ${esc(formatUnit(im.image_unit || 'µJy beam⁻¹'))}`;
  }
  const val = r.limit_value || r.value || r.flux_limit_ujy || r.flux_value_ujy;
  if (present(val)) {
    const unit = r.unit ? formatUnit(r.unit) : 'µJy';
    return `${prefix}${formatCompactNumber(val)} ${esc(unit)}`;
  }
  if (present(r.range_low) && present(r.range_high)) {
    return `${formatCompactNumber(r.range_low)}–${formatCompactNumber(r.range_high)} ${esc(formatUnit(r.unit || 'µJy'))}`;
  }
  return '—';
}

function formatRadioLnu(r) {
  const prefix = r.censoring === 'upper_limit' ? '&lt; ' : r.censoring === 'lower_limit' ? '&gt; ' : '';
  if (present(r.lnu_limit_erg_s_hz)) return `${prefix}${formatSci(r.lnu_limit_erg_s_hz)}`;
  if (present(r.lnu_value_erg_s_hz)) return formatSci(r.lnu_value_erg_s_hz);
  if (present(r.lnu_range_low_erg_s_hz) && present(r.lnu_range_high_erg_s_hz)) {
    return `${formatSci(r.lnu_range_low_erg_s_hz)}–${formatSci(r.lnu_range_high_erg_s_hz)}`;
  }
  if (present(r.lnu_value_at_1kpc_erg_s_hz) || present(r.lnu_limit_at_1kpc_erg_s_hz)) {
    const v = r.lnu_limit_at_1kpc_erg_s_hz || r.lnu_value_at_1kpc_erg_s_hz;
    return `${prefix}${formatSci(v)}<span class="sub-val">at 1 kpc</span>`;
  }
  return '—';
}

function pubSubLabel(r) {
  const dist = present(r.published_distance_pc)
    ? `at ${formatCompactNumber(r.published_distance_pc)} pc (published)`
    : 'published';
  if (r.original_representation === 'log10' && present(r.original_value)) {
    return `${dist} · log₁₀ ${r.original_value}`;
  }
  return dist;
}

export function formatXrayLum(r) {
  if (r.availability === 'unavailable') return 'Unavailable';
  const prefix = r.censoring === 'upper_limit' ? '&lt; ' : r.censoring === 'lower_limit' ? '&gt; ' : '';
  if (present(r.at_adopted_value_erg_s)) return `${prefix}${formatSci(r.at_adopted_value_erg_s)}`;
  if (present(r.at_adopted_limit_erg_s)) return `&lt; ${formatSci(r.at_adopted_limit_erg_s)}`;
  if (present(r.at_adopted_range_low_erg_s) && present(r.at_adopted_range_high_erg_s)) {
    return `${formatSci(r.at_adopted_range_low_erg_s)}–${formatSci(r.at_adopted_range_high_erg_s)}`;
  }
  if (present(r.at_adopted_model_limit_low_erg_s) || present(r.at_adopted_model_limit_high_erg_s)) {
    return [r.at_adopted_model_limit_low_erg_s, r.at_adopted_model_limit_high_erg_s]
      .filter(present)
      .map((v) => `&lt; ${formatSci(v)}`)
      .join(' / ');
  }
  const sub = pubSubLabel(r);
  if (present(r.value)) {
    return `${prefix}${formatSci(r.value)}<span class="sub-val">${esc(sub)}</span>`;
  }
  if (present(r.limit_value)) {
    return `&lt; ${formatSci(r.limit_value)}<span class="sub-val">${esc(sub)}</span>`;
  }
  if (present(r.range_low) && present(r.range_high)) {
    return `${formatSci(r.range_low)}–${formatSci(r.range_high)}<span class="sub-val">${esc(sub)}</span>`;
  }
  if (present(r.original_value)) {
    const unit = present(r.original_unit) ? ` ${esc(formatUnit(r.original_unit))}` : '';
    return `${prefix}${esc(r.original_value)}${unit}<span class="sub-val">${esc(sub)}</span>`;
  }
  return esc(r.original_text || '—');
}

function buildExternalLinks(sys) {
  const ra = sys.raJ2000 ?? sys.raIcrs;
  const dec = sys.decJ2000 ?? sys.decIcrs;
  const links = [];

  // SIMBAD (by coordinate or identifier)
  if (ra !== null && dec !== null) {
    const coordStr = `${ra.toFixed(5)} ${dec >= 0 ? '+' : ''}${dec.toFixed(5)}`;
    links.push({
      label: 'SIMBAD ↗',
      href: `https://simbad.cds.unistra.fr/simbad/sim-coo?Coord=${encodeURIComponent(coordStr)}&Radius=1&Radius.unit=arcmin`,
      title: 'Search SIMBAD within 1′ of J2000 position',
    });
  } else {
    links.push({
      label: 'SIMBAD ↗',
      href: `https://simbad.cds.unistra.fr/simbad/sim-id?Ident=${encodeURIComponent(sys.source_name)}`,
    });
  }

  if (present(sys.gaia.id)) {
    links.push({
      label: 'Gaia DR4 (ESA CSV) ↗',
      href: `https://gea.esac.esa.int/tap-server/tap/sync?REQUEST=doQuery&LANG=ADQL&FORMAT=csv&QUERY=${encodeURIComponent('SELECT * FROM gaiadr4.gaia_source WHERE source_id=' + sys.gaia.id)}`,
    });
  }

  if (ra !== null && dec !== null) {
    links.push({
      label: 'Aladin Sky ↗',
      href: `https://aladin.cds.unistra.fr/AladinLite/?target=${encodeURIComponent(`${ra.toFixed(5)} ${dec.toFixed(5)}`)}&fov=0.15`,
      title: 'Open interactive sky cutout in Aladin Lite',
    });
  }

  links.push({
    label: 'NASA ADS ↗',
    href: `https://ui.adsabs.harvard.edu/search/q=${encodeURIComponent(`object:"${sys.source_name}"`)}`,
    title: 'Search NASA ADS for papers about this object',
  });

  return links.map((l) => `<a class="ext-pill" href="${esc(l.href)}" target="_blank" rel="noopener"${l.title ? ` title="${esc(l.title)}"` : ''}>${esc(l.label)}</a>`).join('');
}

function buildPhysicalParams(sys, summary = {}) {
  const items = [];
  const add = (label, val, note = '') => {
    if (!present(val)) return;
    items.push(`<div class="param-item"><div class="param-label">${esc(label)}</div><div class="param-val">${val}</div>${note ? `<div class="param-note">${esc(note)}</div>` : ''}</div>`);
  };

  if (sys.distancePc !== null) {
    const lo = numOrNull(sys.distance_lower_pc);
    const hi = numOrNull(sys.distance_upper_pc);
    const bounds = lo !== null && hi !== null ? `${formatCompactNumber(lo)}–${formatCompactNumber(hi)} pc` : '';
    const note = [bounds, prettyLabel(sys.distance_display_method || sys.distance_kind)].filter(Boolean).join(' · ');
    add('Adopted distance', `${formatCompactNumber(sys.distancePc)} pc`, note);
  }

  if (sys.porbH !== null) {
    const porbParts = [`${(sys.porbH * 60).toFixed(1)} min`];
    if (sys.orbital_period_provenance === 'inferred_from_spin_synchronism') porbParts.push('inferred from spin synchronism');
    else if (sys.orbital_period_provenance === 'adopted_after_reanalysis') porbParts.push('TESS preferred; spin/beat under review');
    add('Orbital period (P_orb)', `${formatCompactNumber(sys.porbH)} h`, porbParts.join(' · '));
  }
  if (sys.pspinS !== null) {
    const spinParts = sys.pspinS >= 120 ? [`${(sys.pspinS / 60).toFixed(2)} min`] : [];
    if (sys.wd_spin_period_provenance === 'inferred_from_orbit_synchronism') spinParts.push('inferred from orbit synchronism');
    add('WD spin period (P_spin)', `${formatCompactNumber(sys.pspinS)} s`, spinParts.join(' · '));
  }
  if (sys.precS !== null) {
    const recParts = sys.precS >= 120 ? [`${(sys.precS / 60).toFixed(2)} min`] : [];
    if (sys.source_name === 'ILT J1101+5521') recParts.push('barycentric (Rodriguez+26)');
    add('Radio recurrence (P_rec)', `${formatCompactNumber(sys.precS)} s`, recParts.join(' · '));
  }
  if (sys.pbeatS !== null) add('Spin–orbit beat period', `${formatCompactNumber(sys.pbeatS)} s`);

  if (present(summary.preferred_wd_mass_msun)) add('WD mass', `${formatCompactNumber(summary.preferred_wd_mass_msun)} M☉`);
  if (present(summary.preferred_wd_photospheric_teff_k)) add('WD photospheric T_eff', `${formatCompactNumber(summary.preferred_wd_photospheric_teff_k)} K`);
  if (present(sys.preferred_wd_polar_field_mg)) add('WD polar B-field', `${formatCompactNumber(sys.preferred_wd_polar_field_mg)} MG`);
  if (present(sys.preferred_wd_mean_photospheric_field_mg)) add('WD photospheric B-field', `${formatCompactNumber(sys.preferred_wd_mean_photospheric_field_mg)} MG`);
  if (present(sys.preferred_wd_local_emission_region_field_mg)) add('WD local emission B-field', `${formatCompactNumber(sys.preferred_wd_local_emission_region_field_mg)} MG`);
  if (present(sys.preferred_radio_emission_region_field_gauss)) add('Radio emission B-field', `${formatCompactNumber(sys.preferred_radio_emission_region_field_gauss)} G`);

  if (present(summary.preferred_companion_spectral_type)) add('Companion spectral type', esc(summary.preferred_companion_spectral_type));
  if (present(summary.preferred_companion_mass_msun)) add('Companion mass', `${formatCompactNumber(summary.preferred_companion_mass_msun)} M☉`);
  if (present(summary.preferred_companion_teff_k)) add('Companion T_eff', `${formatCompactNumber(summary.preferred_companion_teff_k)} K`);
  const g = sys.gaia;
  if (g.id) {
    add('Gaia DR4 ID', esc(g.id), g.match === 'reviewed' ? 'Reviewed identification' : 'Probable match');
    add(`DR4 ICRS J${g.ref_epoch} (deg)`, `${Number(g.ra).toFixed(9)}, ${Number(g.dec).toFixed(9)}`);
    if (g.parallax) {
      const measurement = k => `${Number(g[k]).toFixed(3)} ± ${Number(g[k + '_error']).toFixed(3)}`;
      add('DR4 parallax (mas)', measurement('parallax'), g.nss_solution ? `NSS ${g.nss_solution} · uncorrected` : 'Uncorrected');
      add('DR4 μα* / μδ (mas/yr)', `${measurement('pmra')} / ${measurement('pmdec')}`);
    }
    if (g.nss_solution && !g.ruwe) add('DR4 NSS solution', esc(g.nss_solution));
    if (g.ruwe) add('DR4 RUWE', Number(g.ruwe).toFixed(3));
    add('DR4 G / BP / RP (mag)', ['phot_g_mean_mag', 'phot_bp_mean_mag', 'phot_rp_mean_mag']
      .map(k => g[k] ? Number(g[k]).toFixed(3) : '—').join(' / '));
  }
  if (g.caution) add('Gaia DR4 note', esc(g.caution));
  if (sys.distance_qualification && sys.distance_qualification !== g.caution) add('Distance note', esc(sys.distance_qualification));

  return items.length ? `<div class="param-grid">${items.join('')}</div>` : '<p class="muted-sm">No adopted physical parameters listed.</p>';
}

const OPTICAL_POL_IDS = new Set([
  'M07049', 'M07050', 'M05436', 'M07151', 'M00562', 'M00563', 'M04066', 'M04067', 'M05771',
]);

function polWaveband(r) {
  if (r.waveband === 'optical') return 'Optical';
  if (r.waveband === 'radio') return 'Radio';
  if (OPTICAL_POL_IDS.has(r.record_id) || /\boptical\b|^min$|^cycles day-1$/i.test(r.original_unit || '')) {
    return 'Optical';
  }
  return 'Radio';
}

function formatPolError(r, scale) {
  if (!present(r.error_minus) || !present(r.error_plus)) return '';
  const em = Number(r.error_minus) * scale;
  const ep = Number(r.error_plus) * scale;
  if (!Number.isFinite(em) || !Number.isFinite(ep)) return '';
  if (Math.abs(em - ep) <= 1e-12) return ` ± ${formatCompactNumber(ep)}`;
  return ` +${formatCompactNumber(ep)}/−${formatCompactNumber(em)}`;
}

function formatPolValue(r) {
  const prefix = r.censoring === 'upper_limit' ? '&lt; ' : r.censoring === 'lower_limit' ? '&gt; ' : '';
  const v = present(r.limit_value) ? r.limit_value : present(r.value) ? r.value : null;
  const sigma = present(r.limit_sigma) ? ` (${formatCompactNumber(r.limit_sigma)}σ)` : '';
  if (r.unit === '1') {
    if (v !== null) {
      const main = `${prefix}${formatCompactNumber(Number(v) * 100)}%${formatPolError(r, 100)}${esc(sigma)}`;
      const note = r.record_id === 'M07050' && present(r.original_text)
        ? `<span class="sub-val">${esc(r.original_text)}</span>`
        : '';
      return `${main}${note}`;
    }
    if (present(r.range_low) && present(r.range_high)) {
      return `${formatCompactNumber(Number(r.range_low) * 100)}–${formatCompactNumber(Number(r.range_high) * 100)}%`;
    }
  }
  if (v !== null) {
    const unit = present(r.unit) ? ` ${esc(formatUnit(r.unit))}` : '';
    return `${prefix}${formatCompactNumber(v)}${formatPolError(r, 1)}${unit}${esc(sigma)}`;
  }
  if (present(r.range_low) && present(r.range_high)) {
    const unit = present(r.unit) ? ` ${esc(formatUnit(r.unit))}` : '';
    return `${formatCompactNumber(r.range_low)}–${formatCompactNumber(r.range_high)}${unit}`;
  }
  if (present(r.original_text)) {
    const rawUnit = r.original_unit === 'percent' ? '%' : formatUnit(r.original_unit);
    const hasUnitHint = rawUnit && (
      r.original_text.toLowerCase().includes(rawUnit.toLowerCase()) ||
      (rawUnit === '%' && /\bpercent\b|%/i.test(r.original_text)) ||
      (/\boptical polarization percent\b/i.test(r.original_unit || '') && /\bpercent\b|%/i.test(r.original_text))
    );
    const unitSuffix = rawUnit && !hasUnitHint && !/search outcome|qualitative variability/i.test(rawUnit)
      ? ` (${rawUnit})`
      : '';
    return `${esc(r.original_text)}${esc(unitSuffix)}`;
  }
  if (['min', 'cycles day-1'].includes(r.original_unit) && present(r.original_value)) {
    const err = present(r.original_error_plus) ? ` ± ${r.original_error_plus}` : '';
    return `${esc(r.original_value)}${esc(err)} ${esc(r.original_unit)} <span class="sub-val">modulation clock</span>`;
  }
  if (present(r.original_unit)) return esc(formatUnit(r.original_unit));
  return '—';
}

export function shouldDefaultShowAllRadio(records) {
  const cons = records.filter((r) => r.recommended_group_representative === 'True');
  if (!cons.length || cons.length === records.length) return false;
  const consAllUL = cons.every((r) => r.censoring === 'upper_limit');
  const hiddenHasDet = records.some((r) =>
    r.recommended_group_representative !== 'True' && (
      r.publication_detection_status === 'detection' ||
      ['reported detection; significance not harmonized', 'secure reported detection']
        .includes((r.rawdog_evidence_class || '').toLowerCase())
    )
  );
  return consAllUL && hiddenHasDet;
}

export function renderRadioTable(records, refLinks, globalRefs, showAll = false) {
  if (!records.length) return '<p class="muted-sm">No normalized radio records available.</p>';
  const cons = records.filter((r) => r.recommended_group_representative === 'True');
  const shown = showAll || !cons.length ? records : cons;

  const rows = shown.map((r) => {
    const fStr = present(r.frequency_ghz)
      ? `${formatCompactNumber(r.frequency_ghz)} GHz`
      : present(r.frequency_low_ghz) && present(r.frequency_high_ghz)
        ? `${formatCompactNumber(r.frequency_low_ghz)}–${formatCompactNumber(r.frequency_high_ghz)} GHz`
        : present(r.frequency_original_text)
          ? esc(r.frequency_original_text)
          : '—';
    const refKey = r.primary_reference_key || splitList(r.reference_keys)[0];
    const ep = r.time_iso || r.epoch_text || r.original_epoch_or_state || '—';

    return `<tr id="science-radio-${esc(r.radio_record_id)}" tabindex="-1">
      <td class="mono">${fStr}</td>
      <td class="mono">${formatRadioFlux(r)}</td>
      <td>${esc(prettyLabel(r.publication_detection_status || 'unknown'))}</td>
      <td>${esc(r.rawdog_evidence_class || 'Unclassified')}</td>
      <td>${esc(prettyLabel(r.censoring || 'unknown'))}</td>
      <td class="mono">${formatRadioLnu(r)}</td>
      <td>${esc(ep.length > 42 ? ep.slice(0, 41) + '…' : ep)}</td>
      <td>${renderRefLink(refKey, refLinks, globalRefs)}</td>
    </tr>`;
  }).join('');

  return `<div class="mini-table-wrap"><table class="mini-table">
    <thead><tr><th>Freq</th><th>Flux / Peak</th><th>Publication status</th><th>Catalog evidence</th><th>Bound</th><th>Lν (erg s⁻¹ Hz⁻¹)</th><th>Epoch / State</th><th>Ref</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

export function renderPolTable(records, refLinks, globalRefs, record) {
  const valid = records.filter((r) => r.availability !== 'unavailable');
  if (!valid.length) return '<p class="muted-sm">No polarization measurements recorded.</p>';
  const expanded = valid.slice(25).some((r) => record === `science-pol-${r.record_id}`);
  const rows = (expanded ? valid : valid.slice(0, 25)).map((r) => {
    const wb = polWaveband(r);
    const valStr = formatPolValue(r);
    const comp = r.polarization_component && r.polarization_component !== 'unspecified' ? r.polarization_component : '';
    const kind = [prettyLabel(r.observable), comp, r.stokes_or_correlation].filter(Boolean).join(' · ');
    const fStr = present(r.frequency_reference_ghz)
      ? `${formatCompactNumber(r.frequency_reference_ghz)} GHz`
      : present(r.frequency_low_ghz) && present(r.frequency_high_ghz)
        ? `${formatCompactNumber(r.frequency_low_ghz)}–${formatCompactNumber(r.frequency_high_ghz)} GHz`
        : present(r.frequency_original_text)
          ? esc(r.frequency_original_text)
          : '—';
    const signHand = r.handedness
      ? r.handedness
      : (r.sign_representation && r.sign_representation !== 'unspecified' ? prettyLabel(r.sign_representation) : '—');
    const refKey = splitList(r.reference_keys)[0];
    return `<tr id="science-pol-${esc(r.record_id)}" tabindex="-1">
      <td><span class="mini-pill ${wb === 'Optical' ? 'pill-ul' : 'pill-muted'}">${wb}</span></td>
      <td>${esc(kind)}</td>
      <td class="mono">${valStr}</td>
      <td class="mono">${fStr}</td>
      <td>${esc(signHand)}</td>
      <td>${renderRefLink(refKey, refLinks, globalRefs)}</td>
    </tr>`;
  }).join('');
  const extra = !expanded && valid.length > 25 ? `<p class="muted-sm">Showing 25 of ${valid.length} polarization records. Download full polarization CSV in Data &amp; Guide.</p>` : '';
  return `<div class="mini-table-wrap"><table class="mini-table">
    <thead><tr><th>Band</th><th>Observable</th><th>Value</th><th>Freq</th><th>Sign / Hand</th><th>Ref</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>${extra}`;
}

export function renderXrayTable(records, refLinks, globalRefs, record) {
  const valid = records.filter((r) => r.availability !== 'unavailable' || record === `science-xray-${r.measurement_id}`);
  if (!valid.length) return '<p class="muted-sm">No X-ray luminosity records available.</p>';
  const rows = valid.map((r) => {
    const band = present(r.energy_low_kev) && present(r.energy_high_kev)
      ? `${formatCompactNumber(r.energy_low_kev)}–${formatCompactNumber(r.energy_high_kev)} keV`
      : prettyLabel(r.energy_type);
    const refKey = splitList(r.reference_keys)[0];
    const model = [formatSpectralModel(r.spectral_model), prettyLabel(r.absorption_convention)]
      .filter((x) => x && x !== 'Unknown' && x !== '—')
      .join(' · ') || '—';
    return `<tr id="science-xray-${esc(r.measurement_id)}" tabindex="-1">
      <td class="mono">${formatXrayLum(r)}</td>
      <td class="mono">${esc(band)}</td>
      <td>${esc(model)}</td>
      <td>${renderRefLink(refKey, refLinks, globalRefs)}</td>
    </tr>`;
  }).join('');
  return `<div class="mini-table-wrap"><table class="mini-table">
    <thead><tr><th>L_X (erg s⁻¹)</th><th>Band</th><th>Model / Abs.</th><th>Ref</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

export function formatCoordsBar(sys) {
  const j2000Display = `${formatRA(sys.raJ2000, 2)} ${formatDec(sys.decJ2000, 1)}`;
  const j2000Dec = sys.raJ2000 !== null && sys.decJ2000 !== null
    ? `(${sys.raJ2000.toFixed(4)}°, ${sys.decJ2000.toFixed(4)}°)`
    : '';
  const posEpoch = sys.coordMeta?.position_epoch || '';
  let tableEpochNote = '';
  if (posEpoch.includes('J2017.5')) tableEpochNote = ' · ep. J2017.5';
  else if (posEpoch.toLowerCase().includes('no astrometric reference epoch')) tableEpochNote = ' · ep. unspecified';

  let nativeHtml = '';
  if (sys.raIcrs !== null && sys.decIcrs !== null) {
    let nativeLabel = 'Native';
    if (sys.coordinate_frame === 'ICRS') {
      nativeLabel = present(sys.coordinate_epoch) ? `Gaia DR4 ICRS ${sys.coordinate_epoch}` : 'ICRS';
    } else if (sys.coordinate_frame === 'published_radio_frame_unspecified') {
      nativeLabel = 'Published radio (epoch unspecified)';
    } else if (present(sys.coordinate_frame)) {
      nativeLabel = `${prettyLabel(sys.coordinate_frame)}${present(sys.coordinate_epoch) ? ` ${sys.coordinate_epoch}` : ''}`;
    }
    nativeHtml = `<span class="mono muted-sm" style="margin:0" title="Native catalog position (${esc(nativeLabel)})">${esc(nativeLabel)}: ${sys.raIcrs.toFixed(4)}°, ${sys.decIcrs.toFixed(4)}°</span>`;
  }

  const glgb = sys.gl !== null && sys.gb !== null ? `l=${sys.gl.toFixed(2)}°, b=${sys.gb.toFixed(2)}°` : '';
  return `
    <span class="mono" title="FK5 J2000 equatorial position">J2000${esc(tableEpochNote)}: <strong>${esc(j2000Display)}</strong>${j2000Dec ? ` <span class="muted-sm">${esc(j2000Dec)}</span>` : ''}</span>
    <button type="button" class="copy-mini" id="drawer-copy-j2000" title="Copy J2000 coordinates" aria-label="Copy J2000 coordinates">${COPY_SVG}</button>
    ${nativeHtml}
    ${glgb ? `<span class="mono muted-sm" style="margin:0">${esc(glgb)}</span>` : ''}
  `;
}

export function groupReferences(refs, refLinks, globalRefs) {
  const groups = [];
  const byIdentity = new Map();
  for (const r of refs) {
    const doi = (r.doi || '').trim().toLowerCase();
    const bib = (r.ads_bibcode || '').trim();
    const shortCitation = (r.short_citation || r.full_citation || '').trim();
    const url = refUrl(r.key, refLinks, globalRefs, r);

    let group = null;
    if (doi) {
      const existing = byIdentity.get(`doi:${doi}`);
      if (existing && (!bib || !existing.bib || existing.bib === bib)) {
        group = existing;
      }
    }
    if (group) {
      if (!group.keys.includes(r.key)) group.keys.push(r.key);
      if (!group.bib && bib) group.bib = bib;
      if (!group.url && url) group.url = url;
    } else {
      group = {
        primary: r,
        keys: [r.key],
        bib,
        doi: (r.doi || '').trim(),
        url,
        shortCitation,
        disambiguator: '',
      };
      groups.push(group);
      if (doi && !byIdentity.has(`doi:${doi}`)) byIdentity.set(`doi:${doi}`, group);
    }
  }

  const citationCounts = new Map();
  for (const g of groups) {
    if (g.shortCitation) {
      citationCounts.set(g.shortCitation, (citationCounts.get(g.shortCitation) || 0) + 1);
    }
  }
  for (const g of groups) {
    if (g.shortCitation && citationCounts.get(g.shortCitation) > 1) {
      g.disambiguator = g.bib || (g.doi ? `doi:${g.doi}` : g.primary.key);
    }
  }
  return groups;
}

function renderXrayEvidence(records, refLinks, globalRefs) {
  const rows = records.map(r => {
    const errors = !present(r.error_minus) || !present(r.error_plus) ? ''
      : r.error_minus === r.error_plus ? ` ± ${formatSci(r.error_plus)}`
        : ` <span>+${formatSci(r.error_plus)} / −${formatSci(r.error_minus)}</span>`;
    return `<tr id="science-xray-${esc(r.measurement_id)}" tabindex="-1">
      <td>${esc(r.quantity)}<span class="sub-val">${esc(r.instrument)} · ${esc(r.epoch)}</span></td>
      <td class="mono">${r.normalization_distance_pc ? '≈ ' : ''}${formatSci(r.value)}${errors}<span class="sub-val">${esc(r.unit)}</span></td>
      <td>${esc(r.energy_band)}</td>
      <td>${esc([r.context, r.absorption].filter(Boolean).join(' · '))}</td>
      <td>${renderRefLink(r.reference_key, refLinks, globalRefs)}<span class="sub-val">${esc(r.evidence_location)}</span></td>
    </tr>`;
  }).join('');
  return `<p class="muted-sm">The XMM-Newton model fluxes fit one spectrum. The paper does not specify their integration band. The 1 kpc luminosity is a published normalization.</p>
    <div class="mini-table-wrap"><table class="mini-table">
      <thead><tr><th>Measurement</th><th>Value</th><th>Band</th><th>Context</th><th>Ref</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}

export function createDrawer({ globalRefs, onCopy, onClose }) {
  const backdrop = document.getElementById('drawer-backdrop');
  const drawer = document.getElementById('source-drawer');
  const titleEl = document.getElementById('drawer-title');
  const badgesEl = document.getElementById('drawer-badges');
  const coordsEl = document.getElementById('drawer-coords-bar');
  const extEl = document.getElementById('drawer-external-links');
  const bodyEl = document.getElementById('drawer-body');
  const closeBtn = document.getElementById('drawer-close-btn');
  const shareBtn = document.getElementById('drawer-share-btn');

  let activeSystem = null;
  let openSeq = 0;

  function close() {
    if (drawer.hidden) return;
    drawer.hidden = true;
    backdrop.hidden = true;
    document.body.classList.remove('drawer-open');
    ++openSeq;
    activeSystem = null;
    if (onClose) onClose();
  }

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', close);
  shareBtn.addEventListener('click', () => {
    if (!activeSystem) return;
    const url = new URL(location.href);
    if (!url.hash.startsWith('#source=')) url.hash = 'source=' + encodeURIComponent(activeSystem.source_id);
    onCopy(url.href, 'Direct link copied');
  });

  async function open(sys, record = null) {
    const seq = ++openSeq;
    activeSystem = sys;
    drawer.hidden = false;
    backdrop.hidden = false;
    document.body.classList.add('drawer-open');

    titleEl.innerHTML = `${symbolMarkup(sys)} ${esc(sys.source_name)}`;
    const hostLabel = sys.white_dwarf_host_confidence === 'established' ? 'Established WD' : 'Inferred / proposed WD';
    const hostClass = sys.white_dwarf_host_confidence === 'established' ? 'pill-det' : 'pill-ul';
    badgesEl.innerHTML = `${classTagsHtml(sys)}<span class="mini-pill ${hostClass}">${esc(hostLabel)}</span>`;

    const j2000Ascii = formatCoordPairAscii(sys.raJ2000, sys.decJ2000, 2, 1);
    coordsEl.innerHTML = formatCoordsBar(sys);
    document.getElementById('drawer-copy-j2000')?.addEventListener('click', () => onCopy(j2000Ascii, 'J2000 coordinates copied'));

    extEl.innerHTML = buildExternalLinks(sys);
    bodyEl.innerHTML = '<p class="muted-sm">Loading measurements and references…</p>';
    closeBtn.focus();

    try {
      const { science, evidence, refLinks } = await loadSourceDetail(sys);
      if (seq !== openSeq) return;

      const aliases = (sys.aliases || []).filter((a) => a && a !== sys.source_name);
      const radioRecords = (science.radio || []).map((row) => ({
        ...science.radio_normalized?.[row.radio_record_id],
        ...row,
        image: science.image?.[row.radio_record_id],
      }));
      const consCount = radioRecords.filter((r) => r.recommended_group_representative === 'True').length;
      const hasExtraRadio = consCount > 0 && consCount < radioRecords.length;
      const polRecords = science.polarization || [];
      const xrayRecords = science.xray || [];
      const xrayEvidence = science.xray_evidence || [];
      const refs = evidence.references || [];
      const publicationCorrections = science.publication_corrections || [];
      const superseded = new Set(publicationCorrections.flatMap(correction =>
        correction.notes.flatMap(note => note.superseded_record_ids || [])));
      const publicationCorrectionsHtml = publicationCorrections.map(correction => `
        <div class="issue-card">
          <strong><a href="${esc(correction.url)}" target="_blank" rel="noopener">${esc(correction.citation)} ↗</a></strong>
          <p>${esc(correction.date)} · ${esc(correction.summary)}</p>
          <details class="compact-details">
            <summary>Impact on catalog records</summary>
            <ul>${correction.notes.map(note =>
              `<li><b>${esc(note.label)}.</b> ${esc(note.text)}</li>`).join('')}</ul>
          </details>
        </div>`).join('');
      const issues = evidence.issues || [];
      const measurements = evidence.measurements || [];
      const altDist = science.alternatives || [];
      const supplementalEvidence = science.supplemental_evidence || [];
      const supplementalHtml = supplementalEvidence.length
        ? `<section class="drawer-section">
            <h3>Curated Notes &amp; Supplemental Evidence (${supplementalEvidence.length})</h3>
            ${supplementalEvidence.map((item) => `
              <div class="issue-card">
                <strong>${esc(item.category)}: ${esc(item.title)}</strong>
                <p>${esc(item.summary)}</p>
                ${item.citation ? `<p class="muted-sm" style="margin:.25rem 0 0">${item.url && /^https?:\/\//i.test(item.url)
                  ? `<a href="${esc(item.url)}" target="_blank" rel="noopener">${esc(item.citation)} ↗</a>`
                  : esc(item.citation)}</p>` : ''}
              </div>`).join('')}
          </section>`
        : '';

      const groupedRefs = groupReferences(refs, refLinks, globalRefs);
      const refsHtml = groupedRefs.length
        ? `<ol class="ref-list">${groupedRefs.map((g) => {
            const r = g.primary;
            const keyLink = g.url ? `<a href="${esc(g.url)}" target="_blank" rel="noopener">${esc(r.key)} ↗</a>` : esc(r.key);
            const alsoKeys = g.keys.length > 1
              ? ` <span class="ref-meta">(also: ${g.keys.slice(1).map((k) => esc(k)).join(', ')})</span>`
              : '';
            const arx = refLinks?.[r.key]?.arxiv_id ? ` · arXiv:${refLinks[r.key].arxiv_id}` : '';
            const disambig = g.disambiguator ? `<span class="ref-meta"> · ${esc(g.disambiguator)}</span>` : '';
            return `<li><span class="ref-key">${keyLink}</span>${alsoKeys}${g.shortCitation ? ` — ${esc(g.shortCitation)}` : ''}${disambig}${arx ? `<span class="ref-meta">${esc(arx)}</span>` : ''}</li>`;
          }).join('')}</ol>`
        : '<p class="muted-sm">No reference list bundled for this source.</p>';

      const issuesHtml = issues.length
        ? `<div><h4>Review notes &amp; open questions (${issues.length})</h4>${issues.map((iss) => `
            <div class="issue-card">
              <strong>${esc(iss.parameter || iss.issue_id)}</strong>
              ${iss.competing_evidence ? `<p>${esc(iss.competing_evidence)}</p>` : ''}
              ${iss.why_it_matters ? `<p><em>Impact:</em> ${esc(iss.why_it_matters)}</p>` : ''}
            </div>`).join('')}</div>`
        : '';

      const ledgerPreview = measurements.length
        ? `<details class="compact-details"><summary>Raw measurement ledger (${measurements.length} entries)</summary>
            <div class="mini-table-wrap" style="margin-top:.5rem"><table class="mini-table">
              <thead><tr><th>ID</th><th>Parameter</th><th>Value</th><th>Ref</th></tr></thead>
              <tbody>${measurements.slice(0, 40).map((m) => `<tr>
                <td class="mono">${esc(m.measurement_id)}</td>
                <td>${esc(m.parameter)}</td>
                <td class="mono">${esc(m.value_numeric || m.value_text || '—')} ${esc(m.unit || '')}${superseded.has(m.measurement_id) ? '<span class="sub-val">Superseded by author correction</span>' : ''}</td>
                <td>${renderRefLink(m.reference_key, refLinks, globalRefs)}</td>
              </tr>`).join('')}</tbody>
            </table></div>
            ${measurements.length > 40 ? `<p class="muted-sm">Showing first 40 of ${measurements.length}. Download the source JSON below for the full ledger.</p>` : ''}
          </details>`
        : '';

      let showingAllRadio = shouldDefaultShowAllRadio(radioRecords);
      const radioToggleLabel = (all) => (all
        ? `Show ${consCount} conservative record${consCount === 1 ? '' : 's'}`
        : `Show all ${radioRecords.length} records (showing ${consCount} conservative)`);

      bodyEl.innerHTML = `
        ${aliases.length ? `<p class="aliases-line"><strong>Also known as:</strong> ${esc(aliases.join(' · '))}</p>` : ''}

        <section class="drawer-section">
          <h3>Key Physical Parameters</h3>
          ${sys.magnetic_subclass_or_status ? `<p class="muted-sm">${esc(formatSubclassStatus(sys.magnetic_subclass_or_status))}</p>` : ''}
          ${buildPhysicalParams(sys, evidence.summary || {})}
        </section>

        <section class="drawer-section">
          <h3>
            <span>Radio Measurements (${radioRecords.length})</span>
            ${hasExtraRadio ? `<button type="button" class="link-btn" id="toggle-all-radio">${radioToggleLabel(showingAllRadio)}</button>` : ''}
          </h3>
          <div id="drawer-radio-wrap">${renderRadioTable(radioRecords, refLinks, globalRefs, showingAllRadio)}</div>
        </section>

        <section class="drawer-section">
          <h3>X-ray Measurements (${xrayRecords.filter((r) => r.availability !== 'unavailable').length + xrayEvidence.length})</h3>
          ${xrayEvidence.length ? renderXrayEvidence(xrayEvidence, refLinks, globalRefs) : ''}
          ${xrayEvidence.length && !xrayRecords.length ? '' : renderXrayTable(xrayRecords, refLinks, globalRefs, record)}
        </section>

        <section class="drawer-section">
          <h3>Polarization (${polRecords.filter((r) => r.availability !== 'unavailable').length})</h3>
          ${renderPolTable(polRecords, refLinks, globalRefs, record)}
        </section>

        ${supplementalHtml}

        <section class="drawer-section">
          <h3>References (${groupedRefs.length + publicationCorrections.length})</h3>
          ${publicationCorrectionsHtml}
          ${refsHtml}
        </section>

        <details class="provenance-details">
          <summary>Deep provenance, review notes &amp; raw JSON (${measurements.length} ledger rows${issues.length ? ` · ${issues.length} notes` : ''})</summary>
          <div class="provenance-body">
            ${sys.coordMeta?.qualification ? `<p class="muted-sm"><strong>Coordinates:</strong> ${esc(sys.coordMeta.qualification)}</p>` : ''}
            ${altDist.length ? `<p class="muted-sm"><strong>Alternative distances recorded:</strong> ${altDist.length} record(s) in raw JSON.</p>` : ''}
            ${issuesHtml}
            ${ledgerPreview}
            <div style="display:flex;gap:.6rem;flex-wrap:wrap;align-items:center">
              <button type="button" class="btn btn-secondary btn-sm" id="download-source-json">Download source JSON</button>
              <a class="quiet-link" style="font-size:.8rem" href="https://github.com/PSR-Jake/rwdcat/issues/new?template=correction.yml&title=${encodeURIComponent(`Correction: ${sys.source_name}`)}" target="_blank" rel="noopener">Report an issue with this entry ↗</a>
            </div>
          </div>
        </details>
      `;

      const toggleRadioBtn = document.getElementById('toggle-all-radio');
      toggleRadioBtn?.addEventListener('click', () => {
        showingAllRadio = !showingAllRadio;
        document.getElementById('drawer-radio-wrap').innerHTML = renderRadioTable(radioRecords, refLinks, globalRefs, showingAllRadio);
        toggleRadioBtn.textContent = radioToggleLabel(showingAllRadio);
      });

      if (record) {
        if (!document.getElementById(record) && radioRecords.some(r => record === `science-radio-${r.radio_record_id}`)) toggleRadioBtn?.click();
        const row = document.getElementById(record);
        if (row && bodyEl.contains(row) && row.matches('tr[id^="science-"]')) {
          row.classList.add('record-target');
          row.focus({ preventScroll: true });
          row.scrollIntoView({ block: 'center' });
        } else {
          bodyEl.insertAdjacentHTML('afterbegin', `<p role="status">Record not found in this source sheet: ${esc(record)}.</p>`);
        }
      }

      document.getElementById('download-source-json')?.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify({ system: sys, science, evidence }, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `RWDCat-${sys.source_name.replace(/[^a-zA-Z0-9._-]+/g, '_')}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      });
    } catch (err) {
      if (seq !== openSeq) return;
      bodyEl.innerHTML = `<p class="muted-sm">Could not load detailed records (${esc(err.message)}).</p>`;
    }
  }

  return {
    open,
    close,
    isOpen: () => !drawer.hidden,
    currentId: () => activeSystem?.source_id || null,
  };
}
