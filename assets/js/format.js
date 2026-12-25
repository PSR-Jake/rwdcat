// Formatting, classification labels, and CSV serialization utilities.

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const present = (v) => v !== null && v !== undefined && String(v).trim() !== '';

export const numOrNull = (v) => {
  if (!present(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const splitList = (v) =>
  String(v ?? '').split(';').map((s) => s.trim()).filter(Boolean);

export const normalizeSearch = (v) =>
  String(v ?? '').normalize('NFKC').toLowerCase().replace(/[−‐‑‒–—]/g, '-').replace(/\s+/g, ' ').trim();

export const CLASS_META = {
  magnetic_cv: { short: 'mCV', full: 'Magnetic CV', tagClass: 't-mcv', colorVar: 'var(--c-mcv)', filled: '●', open: '○' },
  cataclysmic_variable: { short: 'CV', full: 'Cataclysmic variable', tagClass: 't-cv', colorVar: 'var(--c-cv)', filled: '■', open: '□' },
  white_dwarf_pulsar: { short: 'WD Pulsar', full: 'White-dwarf pulsar', tagClass: 't-wdp', colorVar: 'var(--c-wdp)', filled: '◆', open: '◇' },
  long_period_radio_transient: { short: 'LPT', full: 'Long-period radio transient', tagClass: 't-lpt', colorVar: 'var(--c-lpt)', filled: '▲', open: '△' },
  long_period_transient: { short: 'LPT', full: 'Long-period transient', tagClass: 't-lpt', colorVar: 'var(--c-lpt)', filled: '▲', open: '△' },
};

export function displayClasses(classificationLabels) {
  const raw = [...new Set(splitList(classificationLabels))];
  // Omit redundant generic CV when mCV is present, and merge duplicate LPT tag
  return raw.filter((c) => {
    if (c === 'long_period_transient' && raw.includes('long_period_radio_transient')) return false;
    if (c === 'cataclysmic_variable' && raw.includes('magnetic_cv')) return false;
    return true;
  });
}

export function matchesClassFilter(sys, filter) {
  if (!filter) return true;
  const classes = Array.isArray(sys?.classes) ? sys.classes : splitList(sys?.classification_labels);
  if (filter === 'other_cv') {
    return classes.includes('cataclysmic_variable') && !classes.includes('magnetic_cv');
  }
  return classes.includes(filter);
}

export function primaryGroup(sys) {
  if (sys.sky?.display_group && CLASS_META[sys.sky.display_group]) return sys.sky.display_group;
  const codes = splitList(sys.classification_labels);
  for (const key of ['white_dwarf_pulsar', 'long_period_radio_transient', 'long_period_transient', 'magnetic_cv', 'cataclysmic_variable']) {
    if (codes.includes(key)) return key;
  }
  return 'cataclysmic_variable';
}

export function symbolMarkup(sys) {
  const grp = primaryGroup(sys);
  const meta = CLASS_META[grp] || CLASS_META.cataclysmic_variable;
  const established = sys.white_dwarf_host_confidence === 'established';
  const ch = established ? meta.filled : meta.open;
  const title = `${meta.full} · ${established ? 'Established WD host' : 'Inferred or proposed WD host'}`;
  return `<span class="sys-sym" style="color:${meta.colorVar}" title="${esc(title)}" aria-label="${esc(title)}">${ch}</span>`;
}

export function formatSubclassStatus(val) {
  if (!present(val)) return '';
  const map = {
    non_magnetic_cv: 'Non-magnetic CV',
    magnetic_cv: 'Magnetic CV',
  };
  return map[val] || String(val);
}

export function formatSpectralModel(model) {
  if (!present(model)) return '';
  const map = {
    power_law: 'Power law',
    absorbed_power_law: 'Absorbed power law',
    'absorbed power law': 'Absorbed power law',
    blackbody: 'Blackbody',
    'power law (Gamma=2)': 'Power law (Γ=2)',
    'blackbody (kT=0.3 keV)': 'Blackbody (0.3 keV)',
    'blackbody (kT=0.3 keV) or power law (Gamma=2)': 'Blackbody / power law',
    'thermal plasma plus power law': 'Thermal plasma + power law',
    'three-temperature plasma': '3T plasma',
    'two-temperature MEKAL': '2T MEKAL',
  };
  return map[model] || String(model);
}

export function classTagsHtml(sys) {
  const codes = displayClasses(sys.classification_labels);
  const statusText = formatSubclassStatus(sys.magnetic_subclass_or_status);
  const tip = statusText ? ` title="${esc(statusText)}"` : '';
  const tags = codes.map((c) => {
    const m = CLASS_META[c] || { short: c.replaceAll('_', ' '), tagClass: '' };
    return `<span class="class-tag ${m.tagClass}">${esc(m.short)}</span>`;
  });
  if (String(sys.magnetic_subclass_or_status || '').startsWith('Detached WD+M')) {
    tags.push('<span class="class-tag t-detached">Detached PCEB</span>');
  }
  return `<div class="class-tags"${tip}>${tags.join('')}</div>`;
}

export function formatSci(val, digits = 2) {
  const n = numOrNull(val);
  if (n === null) return '—';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e4 || abs < 1e-2) {
    const [m, exp] = n.toExponential(digits - 1).split('e');
    const expNum = Number(exp);
    const expStr = expNum < 0 ? `−${Math.abs(expNum)}` : String(expNum);
    return `${Number(m).toString().replace('-', '−')} × 10<sup>${expStr}</sup>`;
  }
  return String(Number(n.toPrecision(Math.max(digits, 3)))).replace('-', '−');
}

export function formatSciPlain(val, digits = 2) {
  const n = numOrNull(val);
  if (n === null) return '—';
  if (n === 0) return '0';
  const abs = Math.abs(n);
  if (abs >= 1e4 || abs < 1e-2) {
    const [m, exp] = n.toExponential(digits - 1).split('e');
    return `${Number(m)}e${Number(exp)}`;
  }
  return String(Number(n.toPrecision(Math.max(digits, 3))));
}

export function formatNumber(val, decimals = 2) {
  const n = numOrNull(val);
  if (n === null) return '—';
  return n.toFixed(decimals).replace('-', '−');
}

export function formatCompactNumber(val) {
  const n = numOrNull(val);
  if (n === null) return '—';
  const abs = Math.abs(n);
  if (abs >= 1000) return Math.round(n).toLocaleString('en-US');
  if (abs >= 100) return n.toFixed(1);
  if (abs >= 1) return n.toFixed(2);
  return Number(n.toPrecision(3)).toString();
}

export function formatUnit(u) {
  return String(u || '')
    .replaceAll('uJy', 'µJy')
    .replaceAll('beam-1', 'beam⁻¹')
    .replaceAll('s-1', 's⁻¹')
    .replaceAll('cm-2', 'cm⁻²')
    .replaceAll('Hz-1', 'Hz⁻¹');
}

export function formatMagneticField(sys) {
  const parts = [];
  if (present(sys.preferred_wd_polar_field_mg)) parts.push(`${formatCompactNumber(sys.preferred_wd_polar_field_mg)} MG (polar)`);
  if (present(sys.preferred_wd_mean_photospheric_field_mg)) parts.push(`${formatCompactNumber(sys.preferred_wd_mean_photospheric_field_mg)} MG (phot.)`);
  if (present(sys.preferred_wd_local_emission_region_field_mg)) parts.push(`${formatCompactNumber(sys.preferred_wd_local_emission_region_field_mg)} MG (local)`);
  if (present(sys.preferred_radio_emission_region_field_gauss)) parts.push(`${formatCompactNumber(sys.preferred_radio_emission_region_field_gauss)} G (radio)`);
  return parts.length ? parts.join(' · ') : '—';
}

export function prettyLabel(key) {
  const map = {
    established: 'Established WD',
    inferred_or_proposed: 'Inferred / proposed WD',
    unresolved: 'Unresolved',
    detection: 'Detection',
    non_detection: 'Non-detection',
    upper_limit: 'Upper limit',
    lower_limit: 'Lower limit',
    none: 'Uncensored',
    flux_density: 'Flux density',
    image_peak_brightness: 'Image peak',
    continuum: 'Continuum',
    burst: 'Burst',
    pulse: 'Pulse',
    maximum_pulse: 'Max pulse',
    absorbed_observed: 'Absorbed',
    unabsorbed: 'Unabsorbed',
    bolometric: 'Bolometric',
    band_limited: 'Band-limited',
    posterior_inferred: 'Gaia geometric posterior',
    geometric_posterior: 'Gaia geometric posterior',
    model_dependent_sed: 'Model-dependent SED',
    model_dependent: 'Model-dependent',
    unknown: 'Unknown',
    unspecified: 'Unspecified',
    signed_as_reported: 'Signed',
    unsigned: 'Unsigned',
    power_law: 'Power law',
    blackbody: 'Blackbody',
    polarization_fraction: 'Polarization fraction',
    stokes_flux_density: 'Stokes flux',
    polarized_flux_density: 'Polarized flux',
    stokes_brightness: 'Stokes brightness',
    polarized_brightness: 'Polarized brightness',
    polarization_context: 'Polarization context',
    handedness: 'Handedness',
    published_radio_frame_unspecified: 'Published radio frame',
  };
  return map[key] || String(key || '—').replaceAll('_', ' ');
}

export function csvRows(text) {
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (quoted || value === '') {
        quoted = !quoted;
      } else {
        throw new Error('Unexpected quotation in CSV');
      }
    } else if (!quoted && (ch === ',' || ch === '\n' || ch === '\r')) {
      row.push(value);
      value = '';
      if (ch !== ',') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        rows.push(row);
        row = [];
      }
    } else {
      value += ch;
    }
  }
  if (quoted) throw new Error('Unclosed CSV field');
  if (row.length || value !== '') {
    row.push(value);
    rows.push(row);
  }
  return rows;
}

export function selectedCSV(text, keyColumn, orderedKeys) {
  const [header, ...rows] = csvRows(text);
  const idx = header.indexOf(keyColumn);
  if (idx < 0) throw new Error(`Missing key column: ${keyColumn}`);
  const byKey = new Map(rows.map((r) => [r[idx], r]));
  const quote = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const picked = orderedKeys.map((k) => byKey.get(k)).filter(Boolean);
  return [header, ...picked].map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';
}
