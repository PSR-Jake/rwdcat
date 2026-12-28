// Slide-over Source Sheet drawer: fast overview, measurements, external lookups, and collapsible provenance.

import { loadSourceDetail, observationSummary } from './data.js';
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
  const label = esc(key).replaceAll('_', '_<wbr>');
  return url ? `<a href="${esc(url)}" target="_blank" rel="noopener">${label}</a>` : label;
}

function radioNumber(value) {
  const n = numOrNull(value);
  if (n === null) return '—';
  if (Number.isInteger(n)) return n.toLocaleString('en-US');
  if (Math.abs(n) >= 1000) return n.toLocaleString('en-US', { maximumFractionDigits: 3 });
  return String(n);
}

function formatRadioFlux(r) {
  const unit = r.image?.image_unit || r.unit || 'uJy';
  const suffix = /beam/i.test(unit) ? 'µJy beam⁻¹' : 'µJy';
  const prefix = r.limit_operator === '≤' ? '≤ ' : r.censoring === 'upper_limit' ? '&lt; ' : r.censoring === 'lower_limit' ? '&gt; ' : '';
  const value = [r.flux_limit_ujy, r.flux_value_ujy, r.image?.image_limit_ujy_beam,
    r.image?.image_value_ujy_beam, r.limit_value, r.value].find(present);
  let text;
  if (present(value)) {
    text = prefix + radioNumber(value);
    if (r.flux_uncertainty_representation === 'reported_range') {
      text += ` +${radioNumber(r.reported_offset_plus_ujy)} / −${radioNumber(r.reported_offset_minus_ujy)} (range)`;
    } else if (!prefix) {
      const lo = numOrNull(r.flux_error_minus_ujy || r.standardized_error_minus);
      const hi = numOrNull(r.flux_error_plus_ujy || r.standardized_error_plus);
      if (lo !== null && hi === lo) text += ` ± ${radioNumber(lo)}`;
      else if (lo !== null || hi !== null) text += ` +${radioNumber(hi)} / −${radioNumber(lo)}`;
    }
  } else {
    const lo = r.flux_range_low_ujy || r.range_low;
    const hi = r.flux_range_high_ujy || r.range_high;
    if (!present(lo) || !present(hi)) return '—';
    const endpoint = (v, e) => radioNumber(v) + (present(e) ? ` ± ${radioNumber(e)}` : '');
    text = endpoint(lo, r.range_low_error_ujy) + '–' + endpoint(hi, r.range_high_error_ujy);
  }
  return `${text} ${suffix}`;
}

function radioNativeUnits(r) {
  if (!/^mJy/.test(r.original_unit || '') || r.value_provenance === 'compilation') return '';
  const value = numOrNull(r.original_value);
  const scaled = numOrNull(r.flux_value_ujy || r.value);
  if (value === null || scaled === null || r.censoring !== 'none' || Math.abs(value * 1000 - scaled) > 1e-8) return '';
  const error = r.original_error_minus && r.original_error_minus === r.original_error_plus
    ? ' ± ' + r.original_error_minus : '';
  return r.original_value + error + (/beam/.test(r.original_unit) ? ' mJy beam⁻¹' : ' mJy');
}

function radioBand(r) {
  const range = present(r.frequency_low_ghz) && present(r.frequency_high_ghz);
  const center = present(r.frequency_ghz);
  const lines = [];
  if (range) lines.push(`${Number(r.frequency_low_ghz)}–${Number(r.frequency_high_ghz)} GHz`);
  if (center) lines.push(`${range ? 'Center ' : ''}${Number(r.frequency_ghz)} GHz`);
  return lines.length ? lines.join('<br>') : esc(r.band_description || r.frequency_original_text || '—');
}

function radioReferences(r, links, refs) {
  const group = (role, title, key) => `<div data-ref-role="${role}"><span class="sub-val">${title}</span>${renderRefLink(key, links, refs)}</div>`;
  const original = r.original_reference_key || r.primary_reference_key;
  return group('original', 'Original reference', original)
    + (r.compilation_reference_key ? group('compilation', 'Compilation reference', r.compilation_reference_key) : '')
    + splitList(r.reference_keys).filter(k => k !== original && k !== r.compilation_reference_key)
      .map(k => group('related', 'Related reference', k)).join('');
}

function radioCompilation(r, links, refs) {
  const note = r.radio_note ? `<span class="sub-val">${esc(r.radio_note)}</span>` : '';
  if (!r.ridder_table) return note || '—';
  const ref = r.ridder_printed_key !== r.original_reference_key
    ? renderRefLink(r.ridder_printed_key, links, refs) : esc(r.ridder_printed_key);
  return `<b>${esc(r.ridder_printed_cell)} µJy</b><br>${esc(r.ridder_band_ghz.replace('-', '–'))} GHz
    <span class="sub-val">Table ${esc(r.ridder_table)}, row ${esc(r.ridder_row)} · printed [${esc(r.ridder_radio_ref)}] ${ref}</span>
    ${r.ridder_starred === 'True' ? '<span class="sub-val">* Ridder 10% error floor</span>' : ''}${note}`;
}

function formatRadioLnu(r) {
  const prefix = r.limit_operator === '≤' ? '≤ ' : r.censoring === 'upper_limit' ? '&lt; ' : r.censoring === 'lower_limit' ? '&gt; ' : '';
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

function formatDistPc(val) {
  const n = numOrNull(val);
  if (n === null) return String(val);
  if (n >= 100) return Math.round(n).toLocaleString('en-US');
  if (Number.isInteger(n)) return n.toLocaleString('en-US');
  return formatCompactNumber(n);
}

function pubSubLabel(r) {
  const dist = present(r.published_distance_pc)
    ? `at ${formatDistPc(r.published_distance_pc)} pc (published)`
    : 'published';
  if (r.original_representation === 'log10' && present(r.original_value)) {
    return `${dist} · log₁₀ ${r.original_value}`;
  }
  return dist;
}

export function formatXrayLum(r, digits = 2) {
  const fmt = (value) => formatSci(value, digits);
  if (r.availability === 'unavailable') return 'Unavailable';
  const approx = String(r.approximate || '').toLowerCase() === 'true';
  const prefix = r.censoring === 'upper_limit'
    ? '&lt; '
    : r.censoring === 'lower_limit'
      ? '&gt; '
      : approx
        ? '≈ '
        : '';
  if (present(r.at_adopted_value_erg_s)) return `${prefix}${fmt(r.at_adopted_value_erg_s)}`;
  if (present(r.at_adopted_limit_erg_s)) return `${r.censoring === 'lower_limit' ? '&gt;' : '&lt;'} ${fmt(r.at_adopted_limit_erg_s)}`;
  if (present(r.at_adopted_range_low_erg_s) && present(r.at_adopted_range_high_erg_s)) {
    return `${fmt(r.at_adopted_range_low_erg_s)}–${fmt(r.at_adopted_range_high_erg_s)}`;
  }
  if (present(r.at_adopted_model_limit_low_erg_s) || present(r.at_adopted_model_limit_high_erg_s)) {
    return [r.at_adopted_model_limit_low_erg_s, r.at_adopted_model_limit_high_erg_s]
      .filter(present)
      .map((v) => `&lt; ${fmt(v)}`)
      .join(' / ');
  }
  const sub = pubSubLabel(r);
  if (present(r.value)) {
    return `${prefix}${fmt(r.value)}<span class="sub-val">${esc(sub)}</span>`;
  }
  if (present(r.limit_value)) {
    return `${r.censoring === 'lower_limit' ? '&gt;' : '&lt;'} ${fmt(r.limit_value)}<span class="sub-val">${esc(sub)}</span>`;
  }
  if (present(r.range_low) && present(r.range_high)) {
    return `${fmt(r.range_low)}–${fmt(r.range_high)}<span class="sub-val">${esc(sub)}</span>`;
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
  const hasComparison = shown.some((r) => r.ridder_table || r.radio_note);

  const rows = shown.map((r) => {
    const sub = text => present(text) ? `<span class="sub-val">${esc(text)}</span>` : '';
    const kind = prettyLabel((r.measurement_type || r.observable || '').replace(/^radio_/, ''));
    const epoch = r.time_iso || r.epoch_text || r.original_epoch_or_state || '—';
    const rms = present(r.image_rms_ujy_beam) ? `RMS ${radioNumber(r.image_rms_ujy_beam)} µJy beam⁻¹` : '';
    const confidence = present(r.limit_sigma) ? `${r.limit_sigma}σ` : '';
    const status = r.publication_detection_status === 'compiled_value' ? 'Compilation only'
      : r.publication_detection_status === 'reported_value' ? 'Reported value'
      : prettyLabel(r.publication_detection_status || 'unknown');
    const missing = r.availability === 'unavailable' ? prettyLabel(r.missing_reason) : '';
    const association = r.independence_status === 'dependent_subset' ? 'Dependent subset' : '';
    const relation = association || (r.relationship_role !== 'measurement' ? prettyLabel(r.relationship_role) : '');
    const singleCh = r.total_intensity_status === 'single_circular_polarization_channel_stokes_i_unconfirmed'
      ? `${r.polarization_channel || 'Single-channel'} only · Stokes I unconfirmed`
      : '';
    const uncConv = String(r.flux_uncertainty_convention || r.uncertainty_convention || '').trim();
    const shortUnc = uncConv && uncConv.length <= 28 && !/not\s+(?:stated|specified|applicable)/i.test(uncConv) ? uncConv : '';
    const fluxTitle = uncConv && !shortUnc ? ` title="${esc(uncConv)}"` : '';
    return `<tr id="science-radio-${esc(r.radio_record_id)}" tabindex="-1">
      <td data-radio="flux"><strong${fluxTitle}>${formatRadioFlux(r)}</strong>
        ${sub(radioNativeUnits(r))}${sub(r.value_provenance === 'compilation' ? 'Compiled value' : '')}
        ${sub([confidence, rms, shortUnc].filter(Boolean).join(' · '))}${sub(missing)}
        <span class="sub-val">Lν (erg s⁻¹ Hz⁻¹)</span>${formatRadioLnu(r)}</td>
      <td data-radio="setup"><b>${esc(r.telescope || '—')}</b><br>${radioBand(r)}${sub(epoch)}</td>
      <td data-radio="status">${esc(kind)}${sub(status)}${sub(prettyLabel(r.censoring))}
        ${sub(r.rawdog_evidence_class || 'Unclassified')}${sub(singleCh)}${sub(relation)}</td>
      <td data-radio="refs">${radioReferences(r, refLinks, globalRefs)}</td>
      ${hasComparison ? `<td data-radio="comparison">${radioCompilation(r, refLinks, globalRefs)}</td>` : ''}
    </tr>`;
  }).join('');

  return `<div class="mini-table-wrap"><table class="mini-table radio-measures${hasComparison ? '' : ' no-comparison'}">
    <thead><tr><th>Flux / Peak</th><th>Instrument · GHz · Epoch</th><th>Measurement / Status</th><th>References</th>${hasComparison ? '<th>Ridder (2023) / Notes</th>' : ''}</tr></thead>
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

function formatBandEdge(v) {
  const n = numOrNull(v);
  return n === null ? String(v) : String(Number(n.toPrecision(3)));
}

function formatXrayBand(r) {
  const main = present(r.energy_low_kev) && present(r.energy_high_kev)
    ? `${formatBandEdge(r.energy_low_kev)}–${formatBandEdge(r.energy_high_kev)} keV`
    : r.energy_type === 'bolometric'
      ? 'Bolometric'
      : '—';
  const abs = r.absorption_convention === 'unabsorbed'
    ? 'Unabsorbed'
    : r.absorption_convention === 'absorbed_observed' || r.absorption_convention === 'observed'
      ? 'Observed'
      : '';
  return `${esc(main)}${abs ? `<span class="sub-val">${esc(abs)}</span>` : ''}`;
}

function formatFluxBand(r) {
  const raw = String(r.band || '').trim();
  const main = !raw || /^unspecified$/i.test(raw)
    ? '—'
    : /^bolometric$/i.test(raw)
      ? 'Bolometric'
      : /^<?[\d.]+(-[\d.]+)?$/.test(raw)
        ? raw.replace('-', '–') + ' keV'
        : raw;
  const abs = r.absorption === 'unabsorbed'
    ? 'Unabsorbed'
    : r.absorption === 'observed' || r.absorption === 'absorbed_observed'
      ? 'Observed'
      : '';
  return `${esc(main)}${abs ? `<span class="sub-val">${esc(abs)}</span>` : ''}`;
}

function cleanXrayEpoch(rawText, instrument = '') {
  let raw = String(rawText || '').trim().replace(/\.$/, '');
  if (!raw) return '';
  if (
    /^(?:non-simultaneous|catalog|archival|compiled|single detection|4xmm source|x-ray catalog|maximum-(?:x-ray|radio) point|rass(?: bsc| epoch|;)|rosat survey|erosita dr1; exact epoch)/i.test(raw) &&
    !/\b(?:19|20)\d{2}(?:[-–]\d{2,4})?\b/.test(raw.replace(/with (?:19|20)\d{2}[A-Z]? radio/i, '').replace(/Voges et al\. \(1999\)/i, ''))
  ) {
    if (/maximum-x-ray/i.test(raw)) return 'Max X-ray catalog point';
    if (/maximum-radio/i.test(raw)) return 'Max radio catalog point';
    return 'Archival catalog';
  }
  raw = raw
    .replace(/^2025-04-17,\s*2025-04-20,\s*2025-04-27\s*\(Einstein Probe FXT[^)]*\)$/i, '2025-04-17–27')
    .replace(/^2025-04-17\s*\([^)]*\),\s*2025-04-20\s*\([^)]*\),\s*2025-04-27\s*\([^)]*\)$/i, '2025-04-17–27 (~9.5 ks)')
    .replace(/^(\d{4}-\d{2}-\d{2})\s*\(XMM-Newton[^)]*\)$/i, '$1')
    .replace(/^XMM-Newton EPIC-PN (\d{4}-\d{2}-\d{2})\/\d{4}-\d{2}-\d{2}$/i, '$1')
    .replace(/^XMM-Newton observation starting (\d{4}-\d{2}-\d{2})(?:;.*)?$/i, '$1')
    .replace(/^XMM ObsID \S+;\s*(\d{4}-\d{2}-\d{2})$/i, '$1')
    .replace(/^ObsID \S+,\s*(.+)$/i, '$1')
    .replace(/^XMM-Newton (\d{4}-\d{2}-\d{2}(?:\/\d{2})?)(?:,\s*(.+))?$/i, (_, d, rest) => (rest ? `${d}, ${rest}` : d))
    .replace(/^XMM-Newton (.+)$/i, '$1')
    .replace(/^(\d{4}-\d{2}-\d{2}), (\d{4}-\d{2}-\d{2})$/, '$1 / $2')
    .replace(/^Rana et al\. observation set;\s*(?:[\d.–-]+\s*keV\s*)?(?:average(?:\s+phase row)?)$/i, 'Observation average')
    .replace(/^(\d{4}-\d{2}-\d{2});\s*optical outburst onset\/X-ray quiescence$/i, '$1 (X-ray quiescence)')
    .replace(/^Einstein Slew outburst (\d{4}-\d{2}-\d{2});.*$/i, '$1 outburst (high state)')
    .replace(/^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2}),\s*low state.*$/i, '$1–$2 (low state)')
    .replace(/^(\d{4}-\d{2}-\d{2}) high state;.*$/i, '$1 (high state)')
    .replace(/^Likely Szkody\+99 (?:RXTE )?(high|low) state;.*$/i, 'Szkody+99 ($1 state?)')
    .replace(/^(?:Aggregate )?(?:Swift )?2SXPS(?: catalog source data;)?\s*(?:20\d{2}[-–]20\d{2})?.*$/i, (m) => {
      const yr = m.match(/20\d{2}[-–]20\d{2}/);
      return yr ? `${yr[0]} (multi-epoch)` : 'Multi-epoch catalog';
    })
    .replace(/^Non-simultaneous;\s*Swift catalog (20\d{2}[-–]20\d{2})$/i, '$1 (catalog)')
    .replace(/;\s*non-simultaneous with.*$/i, '')
    .replace(/;\s*different epoch from.*$/i, '')
    .replace(/;\s*table itself does not repeat epoch$/i, '')
    .replace(/^Input Saitou\+12 Suzaku (\d{4}-\d{2}-\d{2})$/i, '$1 (Suzaku)')
    .replace(/^1994 ASCA high-state spectrum, later compilation$/i, '1994 high state')
    .replace(/^eRASS1 first six survey months, completed June 2020$/i, 'eRASS1 (2020)')
    .replace(/^4XMM-DR11 catalogue detections span (MJD [\d.–-]+);.*$/i, '$1')
    .replace(/^4XMM-DR11 source \d+;\s*(MJD [\d.–-]+)$/i, '$1')
    .replace(/^Swift archival data obtained (.+)$/i, '$1')
    .replace(/;\s*[\d.–-]+\s*keV$/i, '')
    .replace(/^combined$/i, 'Combined epochs')
    .replace(/^sequence (\d+)$/i, 'Sequence $1');
  if (instrument) {
    const instPrefix = new RegExp(`^${instrument.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s:,-]+`, 'i');
    raw = raw.replace(instPrefix, '');
  }
  return raw.length > 40 ? `${raw.slice(0, 39)}…` : raw;
}

function extractFluxModelTag(r) {
  const m = String(r.method || '');
  const n = String(r.note || '');
  const xspec = m.match(/XSPEC\s+([^;]+);\s*(free|fixed)\s+NH/i);
  if (xspec) return `${xspec[1].trim()} (${xspec[2].toLowerCase()} NH)`;
  const text = `${n} ${m}`;
  if (/blackbody/i.test(text) && /power\s*law/i.test(text)) return '';
  if (/blackbody\s*kT\s*=\s*0\.3\s*keV/i.test(text)) return 'Blackbody (0.3 keV)';
  if (/power\s*law\s*(?:Γ|Gamma)\s*=\s*2/i.test(text)) return 'Power law (Γ=2)';
  return '';
}

function formatXrayContext(r) {
  const inst = (r.instrument || '').trim();
  const epoch = cleanXrayEpoch(r.original_epoch_or_state || r.time_iso || r.emission_state || '', inst);
  const model = formatSpectralModel(r.spectral_model);
  const subParts = [epoch, model].filter(Boolean);
  if (inst) {
    return `${esc(inst)}${subParts.length ? `<span class="sub-val">${esc(subParts.join(' · '))}</span>` : ''}`;
  }
  return subParts.length ? esc(subParts.join(' · ')) : '—';
}

function formatFluxContext(r) {
  const inst = (r.instrument || '').trim();
  const epoch = cleanXrayEpoch(r.epoch_or_state || '', inst);
  const modelTag = extractFluxModelTag(r);
  const subParts = [epoch, modelTag].filter(Boolean);
  if (inst) {
    return `${esc(inst)}${subParts.length ? `<span class="sub-val">${esc(subParts.join(' · '))}</span>` : ''}`;
  }
  return subParts.length ? esc(subParts.join(' · ')) : '—';
}

function observationNote(rows, band) {
  if (!rows.length) return '';
  const { visits, identified, unresolved } = observationSummary(rows, band);
  const label = [
    identified && `${identified} identified visit${identified === 1 ? '' : 's'}`,
    visits.size > identified && `${visits.size - identified} distinct epoch${visits.size - identified === 1 ? '' : 's'} without visit IDs`,
  ].filter(Boolean).join(' · ') || 'No resolved visit IDs or epochs';
  const evidence = [...visits].map(([key, ids]) => `<div>${esc(key)} · ${esc(ids.join(', '))}</div>`).join('');
  return `<details class="xray-details observation-count" data-band="${band}">
    <summary>${rows.length} ${band === 'radio' ? 'radio' : 'X-ray'} measurement record${rows.length === 1 ? '' : 's'} · ${label} · independent total uncertain</summary>
    <div>Across all ${band === 'radio' ? 'radio records' : 'X-ray fluxes and luminosities'}. Identified visits or epochs only. Same-day visits may share an epoch. Different arrays can report separate epochs. Survey passes can contain multiple exposures. Models, sub-bands, time bins and stacks do not establish extra visits.</div>
    ${evidence}
    ${unresolved.length ? `<div>Excluded from the count (unresolved, conflicting or aggregate records) · ${esc(unresolved.join(', '))}</div>` : ''}
  </details>`;
}

export function selectKeyXrayRecords(records, preferredId = null) {
  if (records.length <= 4) return records;
  const groups = new Map();
  for (const r of records) {
    const key = present(r.observation_group_id) ? r.observation_group_id : r.measurement_id;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  if (groups.size >= records.length) return records;
  const picks = [];
  for (const grp of groups.values()) {
    const pick =
      grp.find((r) => preferredId && r.measurement_id === preferredId) ||
      grp.find((r) => present(r.at_adopted_value_erg_s)) ||
      [...grp]
        .filter((r) => present(r.at_adopted_limit_erg_s))
        .sort((a, b) => Number(a.at_adopted_limit_erg_s) - Number(b.at_adopted_limit_erg_s))[0] ||
      grp.find((r) => present(r.at_adopted_range_low_erg_s) || present(r.at_adopted_model_limit_low_erg_s)) ||
      grp[0];
    picks.push(pick);
  }
  return picks;
}

function instFamily(inst) {
  const s = String(inst || '').toLowerCase();
  if (s.includes('xmm') || s.includes('4xmm')) return 'xmm';
  if (s.includes('swift') || s.includes('2sxps')) return 'swift';
  if (s.includes('erosita')) return 'erosita';
  if (s.includes('einstein')) return 'einstein';
  if (s.includes('rosat')) return 'rosat';
  if (s.includes('rxte')) return 'rxte';
  if (s.includes('asca')) return 'asca';
  return s || 'other';
}

function fluxBandScore(band) {
  const b = String(band || '').toLowerCase();
  if (b === '0.2-12' || b === '0.2-10' || b === '0.3-10' || b === '0.5-10') return 4;
  if (b === '0.1-10' || b === '1-10' || b === '2-10' || b === '0.2-2.3' || b === '0.1-3.5') return 3;
  if (b === 'bolometric' || b === '0.01-100') return 2;
  return 1;
}

export function selectKeyXrayFluxes(records) {
  if (records.length <= 4) return records;
  const primary = records.filter((r) => r.check !== 'compilation');
  const primaryFams = new Set(primary.map((r) => instFamily(r.instrument)));
  let pool = primary.length
    ? [...primary, ...records.filter((r) => r.check === 'compilation' && !/compilation/i.test(r.instrument || '') && !primaryFams.has(instFamily(r.instrument)))]
    : [...records];

  const hasErositaStack = pool.some((r) => instFamily(r.instrument) === 'erosita' && /stack/i.test(r.epoch_or_state || ''));
  if (hasErositaStack) {
    pool = pool.filter((r) => instFamily(r.instrument) !== 'erosita' || /stack/i.test(r.epoch_or_state || ''));
  }

  const xmmCatGroups = new Map();
  for (const r of pool) {
    if (/^4xmm/i.test(r.instrument || '')) {
      const k = `${r.instrument}|${cleanXrayEpoch(r.epoch_or_state, r.instrument)}`;
      if (!xmmCatGroups.has(k)) xmmCatGroups.set(k, []);
      xmmCatGroups.get(k).push(r);
    }
  }
  const keepXmmCat = new Set();
  for (const grp of xmmCatGroups.values()) {
    const best = [...grp].sort((a, b) => fluxBandScore(b.band) - fluxBandScore(a.band))[0];
    keepXmmCat.add(best.measurement_id);
  }
  pool = pool.filter((r) => !/^4xmm/i.test(r.instrument || '') || keepXmmCat.has(r.measurement_id));

  const byVariant = new Map();
  for (const r of pool) {
    const modelBase = (String(r.method || '').match(/XSPEC\s+([^;]+)/i)?.[1] || '').trim().toLowerCase();
    const epKey = cleanXrayEpoch(r.epoch_or_state, r.instrument).toLowerCase();
    const key = `${r.instrument}|${r.band}|${epKey}|${modelBase}`;
    if (!byVariant.has(key)) byVariant.set(key, []);
    byVariant.get(key).push(r);
  }
  let deduped = [];
  for (const grp of byVariant.values()) {
    const pick =
      grp.find((r) => r.absorption === 'unabsorbed' && !/discrepancy|warning|printed corrected/i.test(r.note || '') && !/fixed NH/i.test(r.method || '')) ||
      grp.find((r) => r.absorption === 'unabsorbed' && !/discrepancy|warning|printed corrected/i.test(r.note || '')) ||
      grp.find((r) => r.absorption === 'observed') ||
      grp[0];
    deduped.push(pick);
  }

  if (deduped.length > 4) {
    const byInstBand = new Map();
    for (const r of deduped) {
      const stateTag = (cleanXrayEpoch(r.epoch_or_state, r.instrument).match(/\b(quiescence|outburst|high state|low state|bright|faint|eclipse|intermediate)\b/i)?.[1] || '').toLowerCase();
      const modelBase = (String(r.method || '').match(/XSPEC\s+([^;]+)/i)?.[1] || '').trim().toLowerCase();
      const key = `${r.instrument}|${r.band}|${stateTag}|${modelBase}`;
      if (!byInstBand.has(key)) byInstBand.set(key, []);
      byInstBand.get(key).push(r);
    }
    deduped = [...byInstBand.values()].map((grp) => {
      if (grp.length === 1) return grp[0];
      const sorted = [...grp].sort((a, b) => (numOrNull(a.value) ?? numOrNull(a.upper) ?? 0) - (numOrNull(b.value) ?? numOrNull(b.upper) ?? 0));
      return sorted[Math.floor(sorted.length / 2)];
    });
  }

  return deduped.length && deduped.length < records.length ? deduped : records;
}

function xrayErrors(minus, plus, digits = 2) {
  if (!present(minus) && !present(plus)) return '';
  const m = numOrNull(minus);
  const p = numOrNull(plus);
  const fmt = (v) => formatSci(v, digits);
  if (m !== null && p !== null && Math.abs(m - p) <= Math.max(m, p) * 1e-9) {
    return `<span class="sub-val">± ${fmt(m)}</span>`;
  }
  const error = [p !== null && `+${fmt(p)}`, m !== null && `−${fmt(m)}`].filter(Boolean).join(' / ');
  return error ? `<span class="sub-val">${error}</span>` : '';
}

function shortLimitTag(r) {
  const conv = String(r.uncertainty_convention || '');
  const cl = conv.match(/\b(\d{2}%\s*(?:CL|confidence))\b/i);
  if (cl) return cl[1].replace(/confidence/i, 'CL');
  const sig = conv.match(/\b(\d(?:\.\d)?\s*σ|\d(?:\.\d)?-?sigma)\b/i);
  if (sig) return `${sig[1].replace(/-?sigma/i, 'σ')} limit`;
  return '';
}

function xrayRefs(r, links, refs) {
  if (r.compilation_reference_key) {
    const group = (role, label, keys) => `<div data-ref-role="${role}">
      <span class="sub-val">${esc(label)}</span>${splitList(keys).map(key => renderRefLink(key, links, refs)).join('<br>')}</div>`;
    return group('original', `Original reference [${r.ridder_xray_ref}]`, r.original_reference_key)
      + group('compilation', 'Compilation reference', r.compilation_reference_key)
      + (r.catalogue_reference_key ? group('catalogue', 'Catalogue record', r.catalogue_reference_key) : '');
  }
  return splitList(r.reference_key || r.reference_keys)
    .map((key) => renderRefLink(key, links, refs)).join('<br>');
}

function auditNotice(r) {
  const s = r.audit_access_status || '';
  const dt = r.audit_date || '2026-12-28';
  if (s === 'full_text_not_retrieved_in_audit') {
    return `<span class="sub-val">Full text not retrieved in ${esc(dt)} audit</span>`;
  }
  if (s === 'abstract_or_preview_only_in_audit') {
    return `<span class="sub-val">Abstract only; full text not verified</span>`;
  }
  if (s === 'electronic_table_unarchived_in_audit') {
    return `<span class="sub-val">Electronic table unarchived in audit</span>`;
  }
  if (s === 'secondary_checked_primary_unarchived_in_audit') {
    return `<span class="sub-val">Secondary source checked; primary unarchived</span>`;
  }
  if (s === 'mixed_or_partial_access_in_audit') {
    return `<span class="sub-val">Partial full-text access in ${esc(dt)} audit</span>`;
  }
  return '';
}

function ledgerAuditBadge(m) {
  const s = m.verification_status || '';
  const dt = m.audit_date || '2026-12-28';
  if (s === 'full_text_not_retrieved_in_audit') {
    return `<span class="sub-val">Full text not retrieved in ${esc(dt)} audit</span>`;
  }
  if (s === 'abstract_only_unverified') {
    return `<span class="sub-val">Abstract only; full text not verified in ${esc(dt)} audit</span>`;
  }
  if (s === 'electronic_table_unarchived') {
    return `<span class="sub-val">Electronic table unarchived in ${esc(dt)} audit</span>`;
  }
  if (s === 'secondary_checked_primary_unarchived') {
    return `<span class="sub-val">Secondary source checked; primary unarchived</span>`;
  }
  if (s === 'not_reported_in_source') {
    return `<span class="sub-val">Not reported in cited source</span>`;
  }
  return '';
}

export function formatLedgerValue(m) {
  const lt = String(m.limit_type || '').toLowerCase();
  const unit = String(m.unit || '').trim();
  const hasUnitIn = (txt) => {
    if (!unit) return true;
    const escUnit = unit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[\\s\\d≥>=<])${escUnit}(?:\\b|[.,;)]|$)`, 'i').test(txt);
  };
  const withUnit = (txt) => (unit && !hasUnitIn(txt) ? `${txt} ${unit}` : txt);

  if (lt === 'range') {
    return withUnit(`${m.lower_bound}–${m.upper_bound}`);
  }
  if (m.upper_bound && /upper/.test(lt)) {
    return withUnit(`< ${m.upper_bound}`);
  }
  if (/lower/.test(lt)) {
    const cond = /conditional/.test(lt) ? ' (conditional)' : '';
    const rawText = String(m.value_text || '').trim();
    if (rawText && /[>≥]|>=/.test(rawText)) {
      return `${withUnit(rawText)}${cond}`;
    }
    const val = present(m.lower_bound) ? String(m.lower_bound).trim()
      : present(m.value_numeric) ? String(m.value_numeric).trim()
      : '';
    if (val) {
      const meta = `${m.uncertainty_convention || ''} ${m.assumption || ''}`;
      const valEsc = val.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const isNonStrict = new RegExp(`(?:≥|>=)\\s*${valEsc}(?:\\b|\\s|$)`).test(meta);
      const op = isNonStrict ? '≥' : '>';
      return `${withUnit(`${op} ${val}`)}${cond}`;
    }
    if (rawText) return `${withUnit(rawText)}${cond}`;
    return withUnit('—') + cond;
  }
  const main = m.value_numeric || m.value_text || '—';
  return withUnit(main);
}

function xrayNotes(r, extraLines = []) {
  const lines = [
    ...extraLines,
    r.location || r.evidence_location,
    r.note,
    r.review_note,
    r.method || r.original_method,
    r.assumption || r.original_assumption,
    r.uncertainty_convention,
    r.audit_access_status && `Verification: ${r.audit_access_status.replaceAll('_', ' ')}${r.audit_date ? ` (${r.audit_date})` : ''}`,
    r.withheld_reason && `Withheld: ${r.withheld_reason.replaceAll('_', ' ')}`,
    r.native_field && `Catalog field: ${r.native_field}`,
    r.input_flux_measurement_id && `From flux ${r.input_flux_measurement_id}`,
  ].filter(Boolean);
  const uniq = [...new Set(lines.map((l) => String(l).trim()))].filter(Boolean);
  if (!uniq.length) return '';
  const body = uniq.map((line) => `<div>${esc(line)}</div>`).join('');
  return `<details class="xray-details"><summary>${esc(r.measurement_id)}</summary>${body}</details>`;
}

export function renderXrayFlux(records, links, refs, { showAll = true } = {}) {
  if (!records.length) return '<p class="muted-sm">No numerical X-ray flux recorded.</p>';
  const keyRows = selectKeyXrayFluxes(records);
  const shown = showAll || keyRows.length === records.length ? records : keyRows;
  const rows = shown.map((r) => {
    const fmt = (v) => formatSci(v, 3);
    const value = r.kind === 'upper_limit' ? `&lt; ${fmt(r.upper)}`
      : r.kind === 'range' ? `${fmt(r.lower)}–${fmt(r.upper)}`
        : `${r.check === 'approximation' ? '≈ ' : ''}${fmt(r.value)}`;
    const errHtml = xrayErrors(r.error_minus, r.error_plus, 2);
    const limTag = r.kind === 'upper_limit' ? shortLimitTag(r) : '';
    const printed = r.ridder_printed_cell;
    const star = r.ridder_starred === 'true'
      ? '<sup class="ridder-star" title="Ridder et al. raised the uncertainty to the 10% minimum">*</sup>' : '';
    const display = printed ? esc(printed.replace(/\*$/, '')) + star : value + errHtml;
    const origin = printed ? `<span class="sub-val">${r.check === 'paper' ? 'Also in' : 'Compiled ·'} Ridder Table ${esc(r.ridder_table)}, row ${esc(r.ridder_row)}</span>` : '';
    const extra = r.epoch_or_state && r.epoch_or_state !== cleanXrayEpoch(r.epoch_or_state, r.instrument)
      ? [`Epoch/state: ${r.epoch_or_state}`] : [];
    return `<tr id="science-flux-${esc(r.measurement_id)}" tabindex="-1">
      <td class="mono">${display}${origin}${limTag ? `<span class="sub-val">${esc(limTag)}</span>` : ''}</td>
      <td class="mono">${formatFluxBand(r)}</td>
      <td>${formatFluxContext(r)}${auditNotice(r)}${xrayNotes(r, extra)}</td>
      <td>${xrayRefs(r, links, refs)}</td></tr>`;
  }).join('');
  return `<div class="mini-table-wrap"><table class="mini-table xray-table">
    <thead><tr><th>F_X (erg cm⁻² s⁻¹)</th><th>Band</th><th>Instrument / State</th><th>Ref</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

function luminosityValues(r) {
  const derived = r.check === 'derived';
  const hasAdopted = Object.keys(r).some((k) => k.startsWith('at_adopted_') && present(r[k]));
  const limTag = r.censoring === 'upper_limit' ? shortLimitTag(r) : '';
  const published = {
    ...r,
    published_distance_pc: r.published_distance_pc || r.normalization_distance_pc,
    value: r.value || r.normalization_value,
    limit_value: r.limit_value || r.normalization_limit_value,
  };
  for (const k of Object.keys(published)) if (k.startsWith('at_adopted_')) delete published[k];

  if (hasAdopted) {
    const basis = r.distance_basis === 'geometric_posterior' ? 'Gaia DR4' : 'adopted SED';
    const method = r.rescaling_status === 'rescaled' ? 'd² scaling' : '4πd²F';
    const distStr = present(r.preferred_distance_pc) ? ` · ${formatDistPc(r.preferred_distance_pc)} pc` : '';
    let pubLine = '';
    if (!derived) {
      const pubDist = present(published.published_distance_pc) ? ` (${formatDistPc(published.published_distance_pc)} pc)` : '';
      const pubVal = present(r.normalization_limit_low)
        ? `&lt; ${formatSci(r.normalization_limit_low, 2)} / &lt; ${formatSci(r.normalization_limit_high, 2)}`
        : formatXrayLum({ ...published, published_distance_pc: '', original_representation: '' }, 2).replace(/<span class="sub-val">[\s\S]*?<\/span>/g, '');
      pubLine = `<span class="sub-val">Published: ${pubVal}${esc(pubDist)}</span>`;
    }
    const errHtml = derived
      ? xrayErrors(r.error_minus, r.error_plus, 2)
      : present(r.flux_only_error_minus_erg_s)
        ? xrayErrors(r.flux_only_error_minus_erg_s, r.flux_only_error_plus_erg_s, 2)
        : '';
    return `${pubLine}<div class="xray-adopted"><strong>${formatXrayLum(r, 2)}</strong>${errHtml}<span class="sub-val">Derived · ${esc(`${basis}${distStr} (${method})${limTag ? ` · ${limTag}` : ''}`)}</span></div>`;
  }

  const qualifier = r.approximate === 'true' && r.censoring !== 'none' ? ' · approx.' : '';
  const main = present(r.normalization_limit_low)
    ? `<strong>&lt; ${formatSci(r.normalization_limit_low, 2)} / &lt; ${formatSci(r.normalization_limit_high, 2)}</strong><span class="sub-val">Published${esc(qualifier)} · ${esc(pubSubLabel(published))} · BB / PL${limTag ? ` · ${esc(limTag)}` : ''}</span>`
    : (() => {
      const html = formatXrayLum(published, 2);
      const splitIdx = html.indexOf('<span class="sub-val">');
      if (splitIdx !== -1) {
        const valPart = html.slice(0, splitIdx);
        const subPart = html.slice(splitIdx)
          .replace('<span class="sub-val">', `<span class="sub-val">Published${esc(qualifier)} · `)
          .replace('</span>', `${limTag ? ` · ${esc(limTag)}` : ''}</span>`);
        return `<strong>${valPart}</strong>${subPart}`;
      }
      const extra = `${qualifier}${limTag ? ` · ${limTag}` : ''}`;
      return `<strong>${html}</strong><span class="sub-val">Published${esc(extra)}</span>`;
    })();
  const errHtml = xrayErrors(r.error_minus, r.error_plus, 2);
  return `${main}${errHtml}`;
}

export function renderXrayTable(records, refLinks, globalRefs, record = null, { showAll = true, preferredId = null } = {}) {
  const valid = records.filter((r) => r.availability !== 'unavailable');
  if (!valid.length) return '<p class="muted-sm">No X-ray luminosity records available.</p>';
  const keyRows = selectKeyXrayRecords(valid, preferredId);
  const shown = showAll || keyRows.length === valid.length ? valid : keyRows;
  const rows = shown.map((r) => {
    const rawEp = (r.original_epoch_or_state || '').trim();
    const extra = [
      rawEp && rawEp !== cleanXrayEpoch(rawEp, r.instrument) ? `Epoch/state: ${rawEp}` : '',
      r.original_text,
      r.distance_uncertainty_convention,
    ].filter(Boolean);
    return `<tr id="science-xray-${esc(r.measurement_id)}" tabindex="-1">
      <td class="mono">${luminosityValues(r)}</td>
      <td class="mono">${formatXrayBand(r)}</td>
      <td>${formatXrayContext(r)}${auditNotice(r)}${xrayNotes(r, extra)}</td>
      <td>${xrayRefs(r, refLinks, globalRefs)}</td>
    </tr>`;
  }).join('');
  return `<div class="mini-table-wrap"><table class="mini-table xray-table">
    <thead><tr><th>L_X (erg s⁻¹)</th><th>Band</th><th>Instrument / State</th><th>Ref</th></tr></thead>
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

function renderXrayEvidenceDetails(records, refLinks, globalRefs) {
  const rows = records.map(r => {
    const errors = !present(r.error_minus) || !present(r.error_plus) ? ''
      : r.error_minus === r.error_plus ? ` ± ${formatSci(r.error_plus)}`
        : ` <span>+${formatSci(r.error_plus)} / −${formatSci(r.error_minus)}</span>`;
    return `<tr>
      <td>${esc(r.quantity)}<span class="sub-val">${esc(r.instrument)} · ${esc(r.epoch)}</span></td>
      <td class="mono">${r.normalization_distance_pc ? '≈ ' : ''}${formatSci(r.value)}${errors}<span class="sub-val">${esc(r.unit)}</span></td>
      <td>${esc(r.energy_band)}</td>
      <td>${esc([r.context, r.absorption].filter(Boolean).join(' · '))}</td>
      <td>${renderRefLink(r.reference_key, refLinks, globalRefs)}<span class="sub-val">${esc(r.evidence_location)}</span></td>
    </tr>`;
  }).join('');
  return `<details class="compact-details"><summary>X-ray count rates (${records.length} entries)</summary>
    <p class="muted-sm" style="margin:.4rem 0">Published count rates, separate from model fluxes.</p>
    <div class="mini-table-wrap"><table class="mini-table">
      <thead><tr><th>Measurement</th><th>Value</th><th>Band</th><th>Context</th><th>Ref</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </details>`;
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
      const xrayFlux = science.xray_flux || [];
      const xrayEvidence = (science.xray_evidence || []).filter((r) => r.quantity === 'Count rate');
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
              <tbody>${measurements.map((m) => `<tr>
                <td class="mono">${esc(m.measurement_id)}</td>
                <td>${esc(m.parameter)}</td>
                <td class="mono">${esc(formatLedgerValue(m))}${ledgerAuditBadge(m)}${superseded.has(m.measurement_id) ? '<span class="sub-val">Superseded by author correction</span>' : ''}</td>
                <td>${m.ridder_radio_ref ? radioReferences(m, refLinks, globalRefs) : xrayRefs(m, refLinks, globalRefs)}</td>
              </tr>`).join('')}</tbody>
            </table></div>
          </details>`
        : '';

      let showingAllRadio = shouldDefaultShowAllRadio(radioRecords);
      const radioToggleLabel = (all) => (all
        ? `Show ${consCount} conservative record${consCount === 1 ? '' : 's'}`
        : `Show all ${radioRecords.length} records (showing ${consCount} conservative)`);

      const preferredXrayId = sys.xraySummary?.representative?.id || sys.xraySummary?.refRepresentative?.id || null;
      const availXrayRecords = xrayRecords.filter((r) => r.availability !== 'unavailable');
      const keyXrayRecords = selectKeyXrayRecords(availXrayRecords, preferredXrayId);
      const hasExtraXray = keyXrayRecords.length > 0 && keyXrayRecords.length < availXrayRecords.length;
      let showingAllXray = !hasExtraXray;
      const xrayToggleLabel = (all) => (all
        ? `Show ${keyXrayRecords.length} key record${keyXrayRecords.length === 1 ? '' : 's'}`
        : `Show all ${availXrayRecords.length} records (showing ${keyXrayRecords.length} key)`);

      const keyXrayFlux = selectKeyXrayFluxes(xrayFlux);
      const hasExtraFlux = keyXrayFlux.length > 0 && keyXrayFlux.length < xrayFlux.length;
      let showingAllFlux = !hasExtraFlux;
      const fluxToggleLabel = (all) => (all
        ? `Show ${keyXrayFlux.length} key record${keyXrayFlux.length === 1 ? '' : 's'}`
        : `Show all ${xrayFlux.length} records (showing ${keyXrayFlux.length} key)`);

      const xrayLumBlock = `
        <section class="drawer-section">
          <h3>
            <span>X-ray Luminosities (${availXrayRecords.length})</span>
            ${hasExtraXray ? `<button type="button" class="link-btn" id="toggle-all-xray">${xrayToggleLabel(showingAllXray)}</button>` : ''}
          </h3>
          <div id="drawer-xray-wrap">${availXrayRecords.length
            ? renderXrayTable(xrayRecords, refLinks, globalRefs, record, { showAll: showingAllXray, preferredId: preferredXrayId })
            : `<p class="muted-sm">${xrayFlux.length ? 'No published X-ray luminosity in catalog (flux-only).' : 'No X-ray luminosity records available.'}</p>`}</div>
        </section>`;

      const xrayFluxBlock = `
        <section class="drawer-section">
          <h3>
            <span>X-ray Fluxes (${xrayFlux.length})</span>
            ${hasExtraFlux ? `<button type="button" class="link-btn" id="toggle-all-flux">${fluxToggleLabel(showingAllFlux)}</button>` : ''}
          </h3>
          ${xrayFlux.some(r => r.ridder_starred === 'true') ? '<p class="muted-sm">* Ridder et al. raised the uncertainty to a 10% minimum. Values retain the printed rounding.</p>' : ''}
          <div id="drawer-flux-wrap">${renderXrayFlux(xrayFlux, refLinks, globalRefs, { showAll: showingAllFlux })}</div>
        </section>`;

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
          ${observationNote(radioRecords, 'radio')}
          <div id="drawer-radio-wrap">${renderRadioTable(radioRecords, refLinks, globalRefs, showingAllRadio)}</div>
        </section>

        ${observationNote([...availXrayRecords, ...xrayFlux], 'xray')}
        ${xrayFlux.length || availXrayRecords.length ? '<p class="xray-scroll-hint muted-sm">Swipe tables horizontally for references.</p>' : ''}
        ${availXrayRecords.length ? `${xrayLumBlock}${xrayFluxBlock}` : `${xrayFluxBlock}${xrayLumBlock}`}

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
            ${xrayEvidence.length ? renderXrayEvidenceDetails(xrayEvidence, refLinks, globalRefs) : ''}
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

      const toggleXrayBtn = document.getElementById('toggle-all-xray');
      toggleXrayBtn?.addEventListener('click', () => {
        showingAllXray = !showingAllXray;
        document.getElementById('drawer-xray-wrap').innerHTML = renderXrayTable(xrayRecords, refLinks, globalRefs, record, { showAll: showingAllXray, preferredId: preferredXrayId });
        toggleXrayBtn.textContent = xrayToggleLabel(showingAllXray);
      });

      const toggleFluxBtn = document.getElementById('toggle-all-flux');
      toggleFluxBtn?.addEventListener('click', () => {
        showingAllFlux = !showingAllFlux;
        document.getElementById('drawer-flux-wrap').innerHTML = renderXrayFlux(xrayFlux, refLinks, globalRefs, { showAll: showingAllFlux });
        toggleFluxBtn.textContent = fluxToggleLabel(showingAllFlux);
      });

      if (record) {
        if (!document.getElementById(record) && radioRecords.some(r => record === `science-radio-${r.radio_record_id}`)) toggleRadioBtn?.click();
        if (!document.getElementById(record) && xrayRecords.some(r => record === `science-xray-${r.measurement_id}`)) toggleXrayBtn?.click();
        if (!document.getElementById(record) && xrayFlux.some(r => record === `science-flux-${r.measurement_id}`)) toggleFluxBtn?.click();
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
