// Figures view: interactive Quick Scatter Explorer + synced Sky Map & Gaia CMD SVGs.

import { CLASS_META, primaryGroup, formatSciPlain, formatCompactNumber, esc, splitList } from './format.js';

import { loadSourceDetail } from './data.js';

const PC_CM = 3.085677581491367e18;
const SUP_DIGITS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const toSup = (n) => String(n).replace('-', '−').replace(/\d/g, (d) => SUP_DIGITS[Number(d)]);
const SYNC_POLAR_NAMES = new Set([
  'AM Her', 'AP CrB', 'AR UMa', 'BM CrB', 'BS Tri', 'EF Eri', 'EU UMa',
  'FL Cet', 'HU Aqr', 'Hya 1', 'J1503-2207', 'MQ Dra', 'MR Ser', 'QQ Vul',
  'RXJ0502.8+1624 (Tau 4)', 'ST LMi', 'V1007 Her', 'V1043 Cen', 'V388 Peg',
  'VV Pup', 'WX LMi',
]);

export const PRESETS = {
  'spin-orb': {
    xLabel: 'Orbital period P_orb (h)',
    yLabel: 'WD spin or radio recurrence period (s)',
    xLabelSvg: 'Orbital period P<tspan dy="3" font-size="9">orb</tspan><tspan dy="-3"> (h)</tspan>',
    yLabelSvg: 'WD spin or recurrence period P<tspan dy="3" font-size="9">spin</tspan><tspan dy="-3"> / P</tspan><tspan dy="3" font-size="9">rec</tspan><tspan dy="-3"> (s)</tspan>',
    getPoint: (s, includeSyncPolars = false) => {
      if (s.porbH === null) return null;
      if (s.fastPeriod) {
        const syncInferred = (s.orbital_period_provenance || '').startsWith('inferred_from_') ||
          (s.wd_spin_period_provenance || '').startsWith('inferred_from_');
        return {
          x: s.porbH,
          y: s.fastPeriod.value,
          xUL: false, yUL: false,
          syncInferred,
          xFmt: `${formatCompactNumber(s.porbH)} h`,
          yFmt: `${formatCompactNumber(s.fastPeriod.value)} s (${s.fastPeriod.kind}${syncInferred ? ', sync-inferred' : ''})`,
        };
      }
      if (includeSyncPolars && SYNC_POLAR_NAMES.has(s.source_name)) {
        const assumedS = s.porbH * 3600;
        return {
          x: s.porbH,
          y: assumedS,
          xUL: false, yUL: false,
          syncInferred: true,
          assumedPolar: true,
          xFmt: `${formatCompactNumber(s.porbH)} h`,
          yFmt: `${formatCompactNumber(assumedS)} s (assumed P_spin = P_orb, polar)`,
        };
      }
      return null;
    },
  },
  'lrad-lx': {
    xLabel: 'X-ray luminosity L_X (erg s⁻¹)',
    yLabel: 'Radio spectral luminosity Lν (erg s⁻¹ Hz⁻¹)',
    xLabelSvg: 'X-ray luminosity L<tspan dy="3" font-size="9">X</tspan><tspan dy="-3"> (erg s⁻¹)</tspan>',
    yLabelSvg: 'Radio spectral luminosity L<tspan dy="3" font-size="9">ν</tspan><tspan dy="-3"> (erg s⁻¹ Hz⁻¹)</tspan>',
    getPoint: (s, regime = 'all', includeReference = false) => {
      const lx = s.xraySummary?.repLx;
      const rSum = s.radioSummaries?.[regime] || s.radioSummary;
      const lnu = rSum?.repLnu;
      if (Number.isFinite(lx) && Number.isFinite(lnu) && lx > 0 && lnu > 0) {
        return {
          x: lx,
          y: lnu,
          xUL: s.xraySummary.repLxIsUL, yUL: rSum.repLnuIsUL,
          xFmt: `${s.xraySummary.repLxIsUL ? '< ' : ''}${formatSciPlain(lx)} erg/s`,
          yFmt: `${rSum.repLnuIsUL ? '< ' : ''}${formatSciPlain(lnu)} erg/s/Hz`,
        };
      }
      const dRef = s.xraySummary?.refDistancePc;
      const refLx = s.xraySummary?.refLx;
      const refLnu1kpc = rSum?.refLnu1kpc;
      if (includeReference && s.distancePc === null && dRef > 0 && refLx > 0 && refLnu1kpc > 0) {
        const refLnu = refLnu1kpc * (dRef / 1000) ** 2;
        const refNote = referenceBasis(s, dRef);
        if (!refNote) return null;
        return {
          x: refLx,
          y: refLnu,
          xUL: s.xraySummary.refLxIsUL, yUL: rSum.refLnuIsUL,
          refDistancePc: dRef,
          xFmt: `${s.xraySummary.refLxIsUL ? '< ' : ''}${formatSciPlain(refLx)} erg/s (${refNote})`,
          yFmt: `${rSum.refLnuIsUL ? '< ' : ''}${formatSciPlain(refLnu)} erg/s/Hz (${refNote})`,
        };
      }
      return null;
    },
  },
  'dist-orb': {
    xLabel: 'Adopted distance (pc)',
    yLabel: 'Orbital period P_orb (h)',
    xLabelSvg: 'Adopted distance d (pc)',
    yLabelSvg: 'Orbital period P<tspan dy="3" font-size="9">orb</tspan><tspan dy="-3"> (h)</tspan>',
    getPoint: (s) => {
      if (s.distancePc === null || s.porbH === null) return null;
      return {
        x: s.distancePc,
        y: s.porbH,
        xUL: false, yUL: false,
        xFmt: `${formatCompactNumber(s.distancePc)} pc`,
        yFmt: `${formatCompactNumber(s.porbH)} h`,
      };
    },
  },
  'dist-lrad': {
    xLabel: 'Adopted distance (pc)',
    yLabel: 'Radio spectral luminosity Lν (erg s⁻¹ Hz⁻¹)',
    xLabelSvg: 'Adopted distance d (pc)',
    yLabelSvg: 'Radio spectral luminosity L<tspan dy="3" font-size="9">ν</tspan><tspan dy="-3"> (erg s⁻¹ Hz⁻¹)</tspan>',
    getPoint: (s, regime = 'all') => {
      const rSum = s.radioSummaries?.[regime] || s.radioSummary;
      const lnu = rSum.repLnu;
      if (s.distancePc === null || lnu === null || lnu <= 0) return null;
      return {
        x: s.distancePc,
        y: lnu,
        xUL: false, yUL: rSum.repLnuIsUL,
        xFmt: `${formatCompactNumber(s.distancePc)} pc`,
        yFmt: `${rSum.repLnuIsUL ? '< ' : ''}${formatSciPlain(lnu)} erg/s/Hz`,
      };
    },
  },
};

function computeLogAxis(values, { hasUL = false, minSpan = 1.15 } = {}) {
  const logs = values.map((v) => Math.log10(v));
  const dataMin = Math.min(...logs);
  const dataMax = Math.max(...logs);
  const rawSpan = Math.max(0.25, dataMax - dataMin);
  let lo = dataMin - Math.max(hasUL ? 0.26 : 0.16, rawSpan * 0.08);
  let hi = dataMax + Math.max(0.16, rawSpan * 0.08);
  if (hi - lo < minSpan) {
    const mid = (lo + hi) / 2;
    lo = mid - minSpan / 2;
    hi = mid + minSpan / 2;
  }
  const span = hi - lo;
  const eStart = Math.floor(lo);
  const eEnd = Math.ceil(hi);
  const mults = span <= 1.6 ? [1, 2, 3, 5] : span <= 2.5 ? [1, 2, 5] : [1];
  const step = span > 6.5 ? 2 : 1;

  const major = [];
  for (let e = eStart; e <= eEnd; e += step) {
    for (const m of mults) {
      const val = m * Math.pow(10, e);
      const lv = Math.log10(val);
      if (lv >= lo - 1e-9 && lv <= hi + 1e-9) {
        major.push({ value: val, log: lv, mult: m, exp: e, decadeOnly: mults.length === 1 });
      }
    }
  }
  if (!major.length) {
    const e = Math.round((lo + hi) / 2);
    major.push({ value: Math.pow(10, e), log: e, mult: 1, exp: e, decadeOnly: true });
  }

  const minor = [];
  if (span <= 6.5) {
    for (let e = eStart; e <= eEnd; e++) {
      for (let m = 2; m <= 9; m++) {
        const lv = e + Math.log10(m);
        if (lv >= lo && lv <= hi && !major.some((t) => Math.abs(t.log - lv) < 1e-4)) {
          minor.push(lv);
        }
      }
    }
  } else {
    for (let e = eStart; e <= eEnd; e++) {
      if (e >= lo && e <= hi && !major.some((t) => Math.abs(t.log - e) < 1e-4)) {
        minor.push(e);
      }
    }
  }
  return { min: lo, max: hi, span, major, minor };
}

function formatTickLabel(tick) {
  const { value, mult, exp, decadeOnly } = tick;
  if (!decadeOnly && value >= 0.1 && value <= 5000) {
    return value < 1 ? value.toFixed(1) : String(Math.round(value));
  }
  if (mult === 1) {
    if (exp === 0) return '1';
    if (exp === 1) return '10';
    if (exp === 2) return '100';
    if (exp === -1) return '0.1';
    return `10${toSup(exp)}`;
  }
  return `${mult}×10${toSup(exp)}`;
}

export function clipLogLine(slope, intercept, xMin, xMax, yMin, yMax) {
  const pts = [];
  const push = (lx, ly) => {
    if (lx >= xMin - 1e-9 && lx <= xMax + 1e-9 && ly >= yMin - 1e-9 && ly <= yMax + 1e-9) {
      if (!pts.some((p) => Math.abs(p[0] - lx) < 1e-6 && Math.abs(p[1] - ly) < 1e-6)) {
        pts.push([lx, ly]);
      }
    }
  };
  push(xMin, slope * xMin + intercept);
  push(xMax, slope * xMax + intercept);
  if (Math.abs(slope) > 1e-9) {
    push((yMin - intercept) / slope, yMin);
    push((yMax - intercept) / slope, yMax);
  }
  if (pts.length < 2) return null;
  pts.sort((a, b) => a[0] - b[0]);
  return [pts[0], pts[pts.length - 1]];
}

function renderReferenceGuides(presetKey, xAxis, yAxis, mapX, mapY, pad, pw, ph) {
  const toScreen = (lx, ly) => [mapX(Math.pow(10, lx)), mapY(Math.pow(10, ly))];
  const drawDiag = ({ slope, intercept, label, dash = '6,4', opacity = 0.52, width = 1.25, t = 0.72, dy = -7, anchor = 'middle' }) => {
    const seg = clipLogLine(slope, intercept, xAxis.min, xAxis.max, yAxis.min, yAxis.max);
    if (!seg) return '';
    const [x1, y1] = toScreen(seg[0][0], seg[0][1]);
    const [x2, y2] = toScreen(seg[1][0], seg[1][1]);
    const len = Math.hypot(x2 - x1, y2 - y1);
    let out = `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--muted)" stroke-opacity="${opacity}" stroke-width="${width}" stroke-dasharray="${dash}"/>`;
    if (label && len > 80) {
      const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
      const rad = (ang * Math.PI) / 180;
      const lx = x1 + (x2 - x1) * t - Math.sin(rad) * dy;
      const ly = y1 + (y2 - y1) * t + Math.cos(rad) * dy;
      out += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" fill="var(--muted)" font-size="10.5" font-style="italic" transform="rotate(${ang.toFixed(1)} ${lx.toFixed(1)} ${ly.toFixed(1)})">${label}</text>`;
    }
    return out;
  };

  let inner = '';
  if (presetKey === 'spin-orb') {
    const xLeft = Math.max(pad.left, mapX(2.15));
    const xRight = Math.min(pad.left + pw, mapX(3.18));
    if (xRight > xLeft) {
      const cxGap = ((xLeft + xRight) / 2).toFixed(1);
      inner += `<rect x="${xLeft.toFixed(1)}" y="${pad.top}" width="${(xRight - xLeft).toFixed(1)}" height="${ph}" fill="var(--muted)" fill-opacity="0.09"/>`;
      inner += `<line x1="${xLeft.toFixed(1)}" y1="${pad.top}" x2="${xLeft.toFixed(1)}" y2="${pad.top + ph}" stroke="var(--muted)" stroke-opacity="0.4" stroke-dasharray="4,4" stroke-width="1"/>`;
      inner += `<line x1="${xRight.toFixed(1)}" y1="${pad.top}" x2="${xRight.toFixed(1)}" y2="${pad.top + ph}" stroke="var(--muted)" stroke-opacity="0.4" stroke-dasharray="4,4" stroke-width="1"/>`;
      inner += `<text x="${cxGap}" y="${(pad.top + ph - 22).toFixed(1)}" text-anchor="middle" fill="var(--muted)" font-size="10" font-style="italic">CV period gap</text>`;
      inner += `<text x="${cxGap}" y="${(pad.top + ph - 9).toFixed(1)}" text-anchor="middle" fill="var(--muted)" font-size="9.5" font-style="italic">2.15–3.18 h</text>`;
    }
    inner += drawDiag({
      slope: 1,
      intercept: Math.log10(3600),
      label: 'P<tspan dy="2" font-size="8">spin</tspan><tspan dy="-2"> = P</tspan><tspan dy="2" font-size="8">orb</tspan><tspan dy="-2"> (synchronous)</tspan>',
      dash: '6,4',
      opacity: 0.55,
      width: 1.25,
      t: 0.62,
      dy: 22,
    });
    inner += drawDiag({
      slope: 1,
      intercept: Math.log10(360),
      label: '0.1 P<tspan dy="2" font-size="8">orb</tspan><tspan dy="-2"></tspan>',
      dash: '4,4',
      opacity: 0.42,
      width: 1.0,
      t: 0.85,
      dy: -8,
    });
    inner += drawDiag({
      slope: 1,
      intercept: Math.log10(36),
      label: '0.01 P<tspan dy="2" font-size="8">orb</tspan><tspan dy="-2"></tspan>',
      dash: '5,3,1.5,3',
      opacity: 0.38,
      width: 1.0,
      t: 0.80,
      dy: -8,
    });
    inner += drawDiag({
      slope: 1,
      intercept: Math.log10(3.6),
      label: '0.001 P<tspan dy="2" font-size="8">orb</tspan><tspan dy="-2"></tspan>',
      dash: '2,3.5',
      opacity: 0.38,
      width: 1.0,
      t: 0.72,
      dy: 14,
    });
  } else if (presetKey === 'lrad-lx') {
    inner += drawDiag({
      slope: 1,
      intercept: -15.5,
      label: 'Güdel–Benz (L<tspan dy="2" font-size="8">X</tspan><tspan dy="-2"> / L</tspan><tspan dy="2" font-size="8">ν</tspan><tspan dy="-2"> = 10¹⁵·⁵ Hz)</tspan>',
      dash: '6,4',
      opacity: 0.55,
      width: 1.25,
      t: 0.38,
      dy: -9,
    });
  } else if (presetKey === 'dist-orb') {
    const yTop = Math.max(pad.top, mapY(3.18));
    const yBot = Math.min(pad.top + ph, mapY(2.15));
    if (yBot > yTop) {
      inner += `<rect x="${pad.left}" y="${yTop.toFixed(1)}" width="${pw}" height="${(yBot - yTop).toFixed(1)}" fill="var(--muted)" fill-opacity="0.09"/>`;
      inner += `<line x1="${pad.left}" y1="${yTop.toFixed(1)}" x2="${pad.left + pw}" y2="${yTop.toFixed(1)}" stroke="var(--muted)" stroke-opacity="0.4" stroke-dasharray="4,4" stroke-width="1"/>`;
      inner += `<line x1="${pad.left}" y1="${yBot.toFixed(1)}" x2="${pad.left + pw}" y2="${yBot.toFixed(1)}" stroke="var(--muted)" stroke-opacity="0.4" stroke-dasharray="4,4" stroke-width="1"/>`;
      inner += `<text x="${pad.left + pw - 10}" y="${(yTop + 14).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="10.5" font-style="italic">CV period gap (2.15–3.18 h)</text>`;
    }
  } else if (presetKey === 'dist-lrad') {
    for (const [sUjy, lbl, tPos] of [
      [10, '10 µJy', 0.80],
      [100, '100 µJy', 0.80],
      [1000, '1 mJy', 0.80],
      [10000, '10 mJy', 0.85],
    ]) {
      const intercept = Math.log10(4 * Math.PI * PC_CM * PC_CM * sUjy * 1e-29);
      inner += drawDiag({
        slope: 2,
        intercept,
        label: lbl,
        dash: '4,4',
        opacity: 0.36,
        width: 1.0,
        t: tPos,
        dy: -6,
      });
    }
  }
  return inner ? `<g clip-path="url(#scatter-plot-clip)">${inner}</g>` : '';
}

export function scatterShapeMarkup(group, fill, color, dashed = false) {
  const isFilled = fill === color;
  const stroke = isFilled ? 'var(--surface)' : color;
  const sw = isFilled ? '1.5' : '2';
  const fillVal = isFilled ? fill : 'var(--surface)';
  const halo = dashed
    ? `<circle r="9.2" fill="none" stroke="${color}" stroke-width="1.35" stroke-dasharray="2.6,2" opacity="0.88"/>`
    : '';
  switch (group) {
    case 'cataclysmic_variable':
      return `<rect x="-5" y="-5" width="10" height="10" rx="1" fill="${fillVal}" stroke="${stroke}" stroke-width="${sw}"/>${halo}`;
    case 'white_dwarf_pulsar':
      return `<polygon points="0,-6.8 6.8,0 0,6.8 -6.8,0" fill="${fillVal}" stroke="${stroke}" stroke-width="${sw}"/>${halo}`;
    case 'long_period_radio_transient':
    case 'long_period_transient':
      return `<polygon points="0,-6.6 6.2,4.8 -6.2,4.8" fill="${fillVal}" stroke="${stroke}" stroke-width="${sw}"/>${halo}`;
    case 'magnetic_cv':
    default:
      return `<circle r="5.6" fill="${fillVal}" stroke="${stroke}" stroke-width="${sw}"/>${halo}`;
  }
}

export function limitMarker(xUL, yUL) {
  const xPath = 'M0 0H-11h-6m0 0 4.5 -3.2m-4.5 3.2 4.5 3.2';
  const yPath = 'M0 0V11v6m0 0 -3.2 -4.5m3.2 4.5 3.2 -4.5';
  if (xUL && yUL) return { axes: 'xy', path: `${xPath} ${yPath}` };
  if (xUL) return { axes: 'x', path: xPath };
  if (yUL) return { axes: 'y', path: yPath };
  return { axes: '', path: '' };
}

export function referenceBasis(sys, pc) {
  if (sys.source_name === 'ASKAP J144834-685644' && pc === 1000) return 'assumed 1 kpc';
  if (sys.source_name === 'GPM J071507-114153' && pc === 3600) return 'YMW16 3.6 kpc';
  return '';
}

function measurementNote(sys, kind, science, value, refLinks, regime = 'all', refDistancePc = null) {
  const radio = kind === 'radio';
  const sum = radio ? (sys.radioSummaries?.[regime] || sys.radioSummary) : sys.xraySummary;
  const pick = refDistancePc ? (sum.refRepresentative || sum.representative) : sum.representative;
  if (!pick) return '<p>Measurement record unavailable.</p>';
  const row = science[kind].find(r => (radio ? r.radio_record_id : r.measurement_id) === pick.id);
  if (!row) return '<p>Measurement record unavailable.</p>';
  const band = radio
    ? (row.frequency_ghz ? row.frequency_ghz + ' GHz' : row.frequency_low_ghz && row.frequency_high_ghz ? row.frequency_low_ghz + '–' + row.frequency_high_ghz + ' GHz' : (row.frequency_original_text || ''))
    : (row.energy_low_kev && row.energy_high_kev ? row.energy_low_kev + '–' + row.energy_high_kev + ' keV' : row.energy_type) + (row.energy_type === 'bolometric' ? ' (bolometric)' : '');
  const epoch = row.time_iso || row.epoch_text || row.original_epoch_or_state;
  const link = '#source=' + encodeURIComponent(sys.source_id) + '&record=' + encodeURIComponent('science-' + kind + '-' + pick.id);
  const refs = splitList(row.reference_keys || row.primary_reference_key).map(key => {
    const url = refLinks[key]?.url;
    return url && /^https?:\/\//i.test(url) ? `<a href="${esc(url)}" target="_blank" rel="noopener">${esc(key)}</a>` : esc(key);
  });
  const distNote = refDistancePc
    ? `Reference distance: ${referenceBasis(sys, refDistancePc)} (no adopted Gaia distance; L ∝ d²)`
    : '';
  const metaParts = [
    pick.method,
    distNote,
    !radio && row.instrument ? `Instrument: ${row.instrument}` : '',
    `${radio ? 'Frequency' : 'Energy band'}: ${band || 'Not reported'}`,
    epoch ? `Epoch: ${epoch}` : '',
    row.emission_state ? `State: ${row.emission_state}` : '',
  ].filter(Boolean);
  return `<p><strong>${radio ? 'Radio Lν' : 'X-ray L_X'}</strong> ${esc(value)} · <a href="${link}">${esc(pick.id)}</a><br>
    ${metaParts.map((m) => esc(m)).join(' · ')} · References: ${refs.join(', ') || 'Not reported'}</p>`;
}

export function createFiguresController({ systems, luminosity, mukaiIps = [], onSelectSource, onCopy }) {
  const svg = document.getElementById('quick-scatter-svg');
  const tooltip = document.getElementById('scatter-tooltip');
  const summaryEl = document.getElementById('scatter-summary');
  const presetSelect = document.getElementById('scatter-preset');
  const refWrap = document.getElementById('scatter-ref-wrap');
  const refCheckbox = document.getElementById('scatter-ref');
  const regimeWrap = document.getElementById('scatter-regime-wrap');
  const regimeSelect = document.getElementById('scatter-regime');
  const syncPolarsWrap = document.getElementById('scatter-sync-polars-wrap');
  const syncPolarsCheckbox = document.getElementById('scatter-sync-polars');
  const syncCheckbox = document.getElementById('figure-sync-filter');
  const syncCountEl = document.getElementById('figure-sync-count');
  const skyObj = document.getElementById('sky-plot');
  const cmdObj = document.getElementById('cmd-plot');
  const skyCountEl = document.getElementById('sky-count');
  const cmdCountEl = document.getElementById('cmd-count');

  const detail = document.getElementById('scatter-detail');
  const legendSyncItem = document.getElementById('legend-sync-item');
  const legendSyncLabel = document.getElementById('legend-sync-label');
  const legendMukaiItem = document.getElementById('legend-mukai-item');
  const legendLimitItem = document.getElementById('legend-limit-item');
  let detailRequest = 0;
  let filteredTokens = new Set(systems.map((s) => s.token));

  function activeSystems() {
    if (!syncCheckbox.checked) return systems;
    return systems.filter((s) => filteredTokens.has(s.token));
  }

  function clearSelection() {
    ++detailRequest;
    detail.hidden = true;
    svg.querySelectorAll('.scatter-pt.is-selected').forEach((n) => n.classList.remove('is-selected'));
  }

  function renderScatter() {
    clearSelection();
    const presetKey = presetSelect.value;
    const isRadioPreset = presetKey === 'lrad-lx' || presetKey === 'dist-lrad';
    const canUseReference = presetKey === 'lrad-lx';
    refWrap.hidden = !canUseReference;
    if (regimeWrap) regimeWrap.hidden = !isRadioPreset;
    if (syncPolarsWrap) syncPolarsWrap.hidden = presetKey !== 'spin-orb';
    const regime = isRadioPreset && regimeSelect ? regimeSelect.value : 'all';
    const includeSyncPolars = Boolean(syncPolarsCheckbox?.checked);
    const presetArg = presetKey === 'spin-orb' ? includeSyncPolars : regime;
    const preset = PRESETS[presetKey] || PRESETS['spin-orb'];
    const pool = activeSystems();
    if (!document.getElementById('view-figures').hidden) luminosity.update(pool);
    const pts = [];
    for (const s of pool) {
      const p = preset.getPoint(s, presetArg, canUseReference && refCheckbox.checked);
      if (p && p.x > 0 && p.y > 0) pts.push({ sys: s, ...p });
    }
    const bgPts = presetKey === 'spin-orb' ? mukaiIps : [];

    const hasSyncInferred = pts.some((p) => p.syncInferred);
    const hasRefDist = pts.some((p) => p.refDistancePc);
    if (legendSyncItem) {
      legendSyncItem.hidden = !(hasSyncInferred || hasRefDist);
      if (legendSyncLabel) {
        legendSyncLabel.textContent = hasRefDist ? 'Reference distance (both axes ∝ d²)' : 'Sync-inferred';
      }
    }
    if (legendMukaiItem) legendMukaiItem.hidden = !bgPts.length;
    const hasXUL = pts.some((p) => p.xUL);
    const hasYUL = pts.some((p) => p.yUL);
    if (legendLimitItem) {
      legendLimitItem.hidden = !(hasXUL || hasYUL);
      legendLimitItem.textContent = hasXUL && hasYUL
        ? '← X upper limit · ↓ Y upper limit'
        : hasXUL ? '← X upper limit' : '↓ Y upper limit';
    }

    const W = 960, H = 440;
    const pad = { top: 20, right: 26, bottom: 54, left: 78 };
    const pw = W - pad.left - pad.right;
    const ph = H - pad.top - pad.bottom;

    if (!pts.length && !bgPts.length) {
      svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="var(--muted)" font-size="14">No systems in the current selection have both axes available.</text>`;
      summaryEl.textContent = '0 systems plotted';
      return;
    }

    const xs = [...pts.map((p) => p.x), ...bgPts.map((ip) => ip.porb_h)];
    const ys = [...pts.map((p) => p.y), ...bgPts.map((ip) => ip.pspin_s)];
    const xAxis = computeLogAxis(xs, { hasUL: pts.some((p) => p.xUL) });
    const yAxis = computeLogAxis(ys, { hasUL: pts.some((p) => p.yUL) });

    const mapX = (v) => pad.left + ((Math.log10(v) - xAxis.min) / xAxis.span) * pw;
    const mapY = (v) => pad.top + ph - ((Math.log10(v) - yAxis.min) / yAxis.span) * ph;

    let markup = `<defs><clipPath id="scatter-plot-clip"><rect x="${pad.left}" y="${pad.top}" width="${pw}" height="${ph}"/></clipPath></defs>`;

    // Plot surface
    markup += `<rect x="${pad.left}" y="${pad.top}" width="${pw}" height="${ph}" fill="var(--surface)"/>`;

    // Major gridlines
    for (const t of xAxis.major) {
      const x = pad.left + ((t.log - xAxis.min) / xAxis.span) * pw;
      markup += `<line x1="${x.toFixed(1)}" y1="${pad.top}" x2="${x.toFixed(1)}" y2="${pad.top + ph}" stroke="var(--line)" stroke-opacity="0.7" stroke-width="0.9"/>`;
    }
    for (const t of yAxis.major) {
      const y = pad.top + ph - ((t.log - yAxis.min) / yAxis.span) * ph;
      markup += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${pad.left + pw}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-opacity="0.7" stroke-width="0.9"/>`;
    }

    // Astrophysical reference guides (clipped inside plot box)
    markup += renderReferenceGuides(presetKey, xAxis, yAxis, mapX, mapY, pad, pw, ph);

    // Minor and major inward ticks
    for (const lv of xAxis.minor) {
      const x = pad.left + ((lv - xAxis.min) / xAxis.span) * pw;
      markup += `<line x1="${x.toFixed(1)}" y1="${pad.top + ph}" x2="${x.toFixed(1)}" y2="${pad.top + ph - 3.5}" stroke="var(--line-strong)" stroke-width="0.9"/>`;
    }
    for (const lv of yAxis.minor) {
      const y = pad.top + ph - ((lv - yAxis.min) / yAxis.span) * ph;
      markup += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${pad.left + 3.5}" y2="${y.toFixed(1)}" stroke="var(--line-strong)" stroke-width="0.9"/>`;
    }
    for (const t of xAxis.major) {
      const x = pad.left + ((t.log - xAxis.min) / xAxis.span) * pw;
      markup += `<line x1="${x.toFixed(1)}" y1="${pad.top + ph}" x2="${x.toFixed(1)}" y2="${pad.top + ph - 6}" stroke="var(--ink-secondary)" stroke-opacity="0.55" stroke-width="1"/>`;
      markup += `<text x="${x.toFixed(1)}" y="${pad.top + ph + 19}" text-anchor="middle" fill="var(--muted)" font-size="11.5" font-family="var(--font-mono)">${formatTickLabel(t)}</text>`;
    }
    for (const t of yAxis.major) {
      const y = pad.top + ph - ((t.log - yAxis.min) / yAxis.span) * ph;
      markup += `<line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${pad.left + 6}" y2="${y.toFixed(1)}" stroke="var(--ink-secondary)" stroke-opacity="0.55" stroke-width="1"/>`;
      markup += `<text x="${pad.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="var(--muted)" font-size="11.5" font-family="var(--font-mono)">${formatTickLabel(t)}</text>`;
    }

    // Axes frame & titles
    markup += `<rect x="${pad.left}" y="${pad.top}" width="${pw}" height="${ph}" fill="none" stroke="var(--line-strong)" stroke-width="1.1"/>`;
    markup += `<text x="${pad.left + pw / 2}" y="${H - 13}" text-anchor="middle" fill="var(--ink-secondary)" font-size="12.5" font-weight="600">${preset.xLabelSvg || esc(preset.xLabel)}</text>`;
    markup += `<text x="20" y="${pad.top + ph / 2}" text-anchor="middle" fill="var(--ink-secondary)" font-size="12.5" font-weight="600" transform="rotate(-90 20 ${pad.top + ph / 2})">${preset.yLabelSvg || esc(preset.yLabel)}</text>`;

    // Background reference dots (e.g. Mukai confirmed IPs)
    bgPts.forEach((ip, i) => {
      const cx = mapX(ip.porb_h);
      const cy = mapY(ip.pspin_s);
      markup += `<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})" class="scatter-bg-pt" data-bg="${i}">
        <circle r="7" fill="transparent"/>
        <circle class="bg-dot" r="3.4" fill="var(--muted)" fill-opacity="0.48" stroke="var(--surface)" stroke-width="0.6"/>
      </g>`;
    });

    // Data points (upper-limit arrows behind markers so stems emerge cleanly)
    pts.forEach((p, i) => {
      const cx = mapX(p.x);
      const cy = mapY(p.y);
      const grp = primaryGroup(p.sys);
      const color = (CLASS_META[grp] || CLASS_META.cataclysmic_variable).colorVar;
      const established = p.sys.white_dwarf_host_confidence === 'established';
      const fill = established ? color : 'var(--surface)';

      const marker = limitMarker(p.xUL, p.yUL);
      markup += `<g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})" class="scatter-pt" data-limit="${marker.axes}" data-pt="${i}" tabindex="0" role="button" aria-label="${esc(p.sys.source_name)}" style="cursor:pointer">
        <circle r="11" fill="transparent"/>
        <circle class="pt-focus" r="10.5" fill="none" stroke="${color}" stroke-width="1.6" stroke-opacity="0.55"/>
        ${marker.path ? `<path d="${marker.path}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
        ${scatterShapeMarkup(grp, fill, color, Boolean(p.syncInferred || p.refDistancePc))}
      </g>`;
    });

    svg.innerHTML = markup;
    const assumedCount = presetKey === 'spin-orb' ? pts.filter((p) => p.assumedPolar).length : 0;
    const refDistCount = presetKey === 'lrad-lx' ? pts.filter((p) => p.refDistancePc).length : 0;
    const bgSuffix = bgPts.length ? ` · ${bgPts.length} Mukai IPs in background` : '';
    summaryEl.textContent = (assumedCount > 0
      ? `${pts.length} of ${pool.length} systems plotted (${assumedCount} polar P_spin = P_orb assumed)`
      : refDistCount > 0
        ? `${pts.length} of ${pool.length} systems plotted (${refDistCount} at reference distance) · ${pts.filter(p => p.refDistancePc).map(p => p.sys.source_name + ' ' + referenceBasis(p.sys, p.refDistancePc)).join(' · ')}`
        : `${pts.length} of ${pool.length} systems ${pts.length === 1 ? 'has' : 'have'} both axes`) + bgSuffix;

    const positionTip = (el) => {
      tooltip.hidden = false;
      const stageRect = svg.parentElement.getBoundingClientRect();
      const ptRect = el.getBoundingClientRect();
      const tipW = tooltip.offsetWidth || 220;
      const tipH = tooltip.offsetHeight || 48;
      const px = ptRect.left - stageRect.left + ptRect.width / 2;
      const py = ptRect.top - stageRect.top + ptRect.height / 2;
      const gap = 14;
      let left = px + gap;
      if (left + tipW + 8 > stageRect.width) left = px - tipW - gap;
      left = Math.min(Math.max(8, left), Math.max(8, stageRect.width - tipW - 8));
      let top = py - tipH - 10;
      if (top < 8) top = py + 14;
      top = Math.min(Math.max(8, top), Math.max(8, stageRect.height - tipH - 8));
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    };

    const showTip = (el) => {
      const p = pts[Number(el.dataset.pt)];
      if (!p) return;
      const grp = CLASS_META[primaryGroup(p.sys)]?.short || '';
      tooltip.innerHTML = `<strong>${esc(p.sys.source_name)}</strong> <span style="opacity:.8">(${esc(grp)})</span><br>${esc(p.xFmt)} · ${esc(p.yFmt)}`;
      positionTip(el);
    };

    svg.querySelectorAll('.scatter-bg-pt').forEach((el) => {
      el.addEventListener('mouseenter', () => {
        const ip = bgPts[Number(el.dataset.bg)];
        if (!ip) return;
        tooltip.innerHTML = `<strong>${esc(ip.name)}</strong> <span style="opacity:.8">(Mukai confirmed IP)</span><br>${formatCompactNumber(ip.porb_h)} h · ${formatCompactNumber(ip.pspin_s)} s`;
        positionTip(el);
      });
      el.addEventListener('mouseleave', () => { tooltip.hidden = true; });
    });

    svg.querySelectorAll('.scatter-pt').forEach((el) => {
      el.addEventListener('mouseenter', () => showTip(el));
      el.addEventListener('focus', () => showTip(el));
      el.addEventListener('mouseleave', () => { tooltip.hidden = true; });
      el.addEventListener('blur', () => { tooltip.hidden = true; });
      async function selectPoint() {
        const p = pts[Number(el.dataset.pt)];
        const request = ++detailRequest;
        svg.querySelectorAll('.scatter-pt.is-selected').forEach((n) => n.classList.remove('is-selected'));
        el.classList.add('is-selected');
        detail.hidden = false;
        const source = `<a href="#source=${encodeURIComponent(p.sys.source_id)}">${esc(p.sys.source_name)}</a>`;
        detail.innerHTML = `<div class="scatter-detail-head"><strong>${source}</strong><button type="button" class="scatter-detail-close" aria-label="Dismiss selection" title="Dismiss">×</button></div><p>${esc(preset.xLabel)}: ${esc(p.xFmt)} · ${esc(preset.yLabel)}: ${esc(p.yFmt)}</p>`;
        detail.querySelector('.scatter-detail-close')?.addEventListener('click', clearSelection);
        if (presetKey !== 'lrad-lx' && presetKey !== 'dist-lrad') return;
        try {
          const { science, refLinks } = await loadSourceDetail(p.sys);
          if (request !== detailRequest) return;
          detail.insertAdjacentHTML('beforeend', measurementNote(p.sys, 'radio', science, p.yFmt, refLinks, regime, p.refDistancePc));
          if (presetKey === 'lrad-lx') detail.insertAdjacentHTML('beforeend', measurementNote(p.sys, 'xray', science, p.xFmt, refLinks, regime, p.refDistancePc));
          const copy = document.createElement('button');
          copy.className = 'btn btn-secondary btn-sm';
          copy.textContent = 'Copy measurement details';
          const notes = detail.innerText + '\n' + [...detail.querySelectorAll('a[href*="&record="]')].map(a => a.href).join('\n');
          copy.addEventListener('click', () => onCopy(notes, 'Measurement details copied'));
          detail.append(copy);
        } catch {
          if (request === detailRequest) detail.insertAdjacentHTML('beforeend', '<p>Could not load measurement provenance.</p>');
        }
      }
      el.addEventListener('click', selectPoint);
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectPoint();
        }
      });
    });
  }

  function bindSvgObject(obj, syncVisibility = true) {
    const doc = obj?.contentDocument;
    if (!doc || !doc.documentElement || doc.documentElement.dataset.rwdcatBound) return;
    const targets = doc.querySelectorAll('[data-source]');
    if (!targets.length) return;
    doc.documentElement.dataset.rwdcatBound = '1';
    for (const el of targets) {
      el.style.cursor = 'pointer';
      el.addEventListener('click', (ev) => {
        ev.preventDefault();
        onSelectSource(el.getAttribute('data-source'));
      });
      el.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          onSelectSource(el.getAttribute('data-source'));
        }
      });
    }
    if (syncVisibility) syncSvgPlots();
  }

  function syncSvgPlots() {
    bindSvgObject(skyObj, false);
    bindSvgObject(cmdObj, false);
    const synced = syncCheckbox.checked;
    for (const [obj, isCmd, countEl] of [
      [skyObj, false, skyCountEl],
      [cmdObj, true, cmdCountEl],
    ]) {
      const doc = obj?.contentDocument;
      if (doc) {
        for (const p of doc.querySelectorAll('[data-token]')) {
          p.style.display = !synced || filteredTokens.has(p.getAttribute('data-token')) ? '' : 'none';
        }
      }
      const eligible = systems.filter((s) => !isCmd || s.cmd?.included === 'true');
      const matched = eligible.filter((s) => filteredTokens.has(s.token)).length;
      if (countEl) {
        countEl.textContent = `${synced ? matched : eligible.length} plotted / ${eligible.length} eligible${synced ? ' · filtered' : ''}${isCmd ? ` · ${systems.length - eligible.length} excluded` : ''}`;
      }
    }
  }

  skyObj?.addEventListener('load', () => bindSvgObject(skyObj));
  cmdObj?.addEventListener('load', () => bindSvgObject(cmdObj));
  presetSelect?.addEventListener('change', renderScatter);
  function resetRadioOptions() {
    refCheckbox.checked = false;
    regimeSelect.value = 'all';
  }
  refCheckbox.addEventListener('change', renderScatter);
  regimeSelect?.addEventListener('change', renderScatter);
  syncPolarsCheckbox?.addEventListener('change', renderScatter);
  syncCheckbox?.addEventListener('change', () => {
    renderScatter();
    syncSvgPlots();
  });

  function updateFilteredTokens(tokens) {
    filteredTokens = tokens;
    syncCountEl.textContent = `${tokens.size}/${systems.length}`;
    renderScatter();
    syncSvgPlots();
  }

  // Try binding in case either SVG already loaded before JS ran
  bindSvgObject(skyObj);
  bindSvgObject(cmdObj);
  renderScatter();

  return { resetRadioOptions, updateFilteredTokens, renderScatter, syncSvgPlots };
}
