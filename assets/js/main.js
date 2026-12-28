// RWDCat main frontend controller: tabs, smart search + cone search, filters, table, CSV export, drawer & figures.

import { loadCatalog } from './data.js';
import {
  parseCoordinateQuery, angularSeparationArcmin, formatCoordPair,
  formatCoordPairAscii, formatSeparation,
} from './coords.js';
import {
  esc, present, numOrNull, normalizeSearch, symbolMarkup, classTagsHtml,
  matchesClassFilter, formatCompactNumber, formatNumber, formatSci, formatMagneticField, selectedCSV,
} from './format.js';
import { createDrawer } from './drawer.js';
import { createLuminosityPlot } from './luminosity.js';
import { createFiguresController } from './figures.js';

const COPY_SVG = `<svg viewBox="0 0 20 20" width="13" height="13" aria-hidden="true"><path fill="currentColor" d="M6 3a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h1v-1.5H6a.5.5 0 0 1-.5-.5V5a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v1H13V5a2 2 0 0 0-2-2H6Zm3 4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2H9Zm-.5 2a.5.5 0 0 1 .5-.5h5a.5.5 0 0 1 .5.5v6a.5.5 0 0 1-.5.5H9a.5.5 0 0 1-.5-.5V9Z"/></svg>`;

const OPTIONAL_COLUMNS = [
  { key: 'galactic', label: 'Galactic l, b (deg)' },
  { key: 'pbeat', label: 'Beat period (s)' },
  { key: 'bfield', label: 'Magnetic field' },
  { key: 'dr4', label: 'Gaia DR4 ID' },
  { key: 'parallax', label: 'DR4 parallax (mas)' },
  { key: 'gmag', label: 'DR4 G (mag)' },
  { key: 'lnu', label: 'Radio Lν (erg s⁻¹ Hz⁻¹)' },
  { key: 'lx', label: 'X-ray L_X (erg s⁻¹)' },
];

const state = {
  tab: 'catalog',
  query: '',
  cone: null,
  coneRadiusArcmin: 5,
  classFilter: '',
  toggles: { established: false, radioDet: false, xray: false, pol: false },
  advanced: { host: '', dmin: '', dmax: '', period: '', bfield: '', ul: '' },
  sortKey: 'source_name',
  sortAsc: true,
  optionalCols: new Set(),
};

let catalog = null;
let filteredRows = [];
let drawer = null;
let figures = null;
let toastTimer = null;

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2000);
}

async function copyText(text, label = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch (_) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast(label);
  }
}

function setupThemeToggle() {
  const btn = document.getElementById('theme-toggle');
  btn?.addEventListener('click', () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    const next = dark ? 'light' : 'dark';
    if (next === 'dark') document.documentElement.dataset.theme = 'dark';
    else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('rwdcat-theme', next); } catch (_) {}
  });
}

function switchTab(nextTab, { updateHash = true, scrollTarget = null } = {}) {
  const valid = ['catalog', 'figures', 'data'].includes(nextTab) ? nextTab : 'catalog';
  state.tab = valid;
  for (const name of ['catalog', 'figures', 'data']) {
    const panel = document.getElementById(`view-${name}`);
    if (panel) panel.hidden = name !== valid;
  }
  for (const link of document.querySelectorAll('.nav-tab[data-tab]')) {
    if (link.dataset.tab === valid) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (valid === 'figures') {
    figures?.renderScatter();
    figures?.syncSvgPlots();
  }
  if (updateHash) {
    const targetHash = scrollTarget ? `#${scrollTarget}` : `#${valid}`;
    if (location.hash !== targetHash) history.replaceState(null, '', targetHash);
  }
  if (scrollTarget) {
    requestAnimationFrame(() => document.getElementById(scrollTarget)?.scrollIntoView({ behavior: 'smooth' }));
  } else {
    window.scrollTo({ top: 0 });
  }
}

function getColumns() {
  const cols = [
    { key: 'source_name', label: 'System', sortable: true },
    { key: 'class', label: 'Class', sortable: true },
    { key: 'coords', label: 'RA / Dec (J2000)', sortable: true },
    { key: 'distance', label: 'Dist (pc)', sortable: true, numeric: true },
    { key: 'porb', label: 'P_orb (h)', sortable: true, numeric: true },
    { key: 'fast', label: 'P_spin / P_rec (s)', sortable: true, numeric: true },
    { key: 'radio', label: 'Radio', sortable: true },
    { key: 'flags', label: 'X-ray / Pol', sortable: false },
  ];
  if (state.optionalCols.has('galactic')) cols.push({ key: 'galactic', label: 'Gl / Gb (deg)', sortable: true, numeric: true });
  if (state.optionalCols.has('pbeat')) cols.push({ key: 'pbeat', label: 'P_beat (s)', sortable: true, numeric: true });
  if (state.optionalCols.has('bfield')) cols.push({ key: 'bfield', label: 'B-field', sortable: false });
  for (const col of OPTIONAL_COLUMNS.filter(c => ['dr4', 'parallax', 'gmag'].includes(c.key))) {
    if (state.optionalCols.has(col.key)) cols.push({ ...col, sortable: true, numeric: col.key !== 'dr4' });
  }
  if (state.optionalCols.has('lnu')) cols.push({ key: 'lnu', label: 'Radio Lν', sortable: true, numeric: true });
  if (state.optionalCols.has('lx')) cols.push({ key: 'lx', label: 'X-ray L_X', sortable: true, numeric: true });
  return cols;
}

function sortValue(item, key) {
  const s = item.sys;
  switch (key) {
    case 'source_name': return s.source_name;
    case 'class': return s.classes.join(',');
    case 'coords': return s.raJ2000;
    case 'distance': return s.distancePc;
    case 'porb': return s.porbH;
    case 'fast': return s.fastPeriod?.value ?? null;
    case 'radio': return s.radioSummary.recordCount;
    case 'galactic': return s.gl;
    case 'pbeat': return s.pbeatS;
    case 'dr4': return s.gaia.id || null;
    case 'parallax': return numOrNull(s.gaia.parallax);
    case 'gmag': return numOrNull(s.gaia.phot_g_mean_mag);
    case 'lnu': return s.radioSummary.repLnu;
    case 'lx': return s.xraySummary.repLx;
    default: return s.source_name;
  }
}

function applyFilters() {
  if (!catalog) return;
  const cone = parseCoordinateQuery(state.query);
  state.cone = cone;

  const coneBar = document.getElementById('cone-bar');
  if (cone) {
    coneBar.hidden = false;
    document.getElementById('cone-parsed').textContent = `${formatCoordPair(cone.raDeg, cone.decDeg, 2, 1)} (${cone.raDeg.toFixed(4)}°, ${cone.decDeg.toFixed(4)}°)`;
  } else {
    coneBar.hidden = true;
  }

  const qNorm = normalizeSearch(state.query);
  const qCompact = qNorm.replace(/\s+/g, '');
  const dmin = numOrNull(state.advanced.dmin);
  const dmax = numOrNull(state.advanced.dmax);

  const matched = [];
  for (const sys of catalog.systems) {
    let sepArcmin = null;
    if (cone) {
      if (sys.raJ2000 === null || sys.decJ2000 === null) continue;
      sepArcmin = angularSeparationArcmin(cone.raDeg, cone.decDeg, sys.raJ2000, sys.decJ2000);
      if (sepArcmin > state.coneRadiusArcmin) continue;
    } else if (qNorm) {
      if (!sys.searchText.includes(qNorm) && !sys.searchCompact.includes(qCompact)) continue;
    }

    if (state.classFilter && !matchesClassFilter(sys, state.classFilter)) continue;
    if (state.toggles.established && sys.white_dwarf_host_confidence !== 'established') continue;
    if (state.toggles.radioDet && !sys.radioSummary.hasDetection) continue;
    if (state.toggles.xray && !sys.hasXray) continue;
    if (state.toggles.pol && !sys.hasPol) continue;

    if (state.advanced.host && sys.white_dwarf_host_confidence !== state.advanced.host) continue;
    if (dmin !== null && (sys.distancePc === null || sys.distancePc < dmin)) continue;
    if (dmax !== null && (sys.distancePc === null || sys.distancePc > dmax)) continue;

    if (state.advanced.period) {
      const pMap = { orbital: sys.porbH, spin: sys.pspinS, recurrence: sys.precS, beat: sys.pbeatS };
      if (pMap[state.advanced.period] === null) continue;
    }

    if (state.advanced.bfield === 'yes' && !sys.hasBField) continue;
    if (state.advanced.bfield === 'no' && sys.hasBField) continue;

    if (state.advanced.ul === 'only' && !sys.radioSummary.upperLimitsOnly) continue;
    if (state.advanced.ul === 'has' && !sys.radioSummary.hasUpperLimit) continue;
    if (state.advanced.ul === 'none' && sys.radioSummary.hasUpperLimit) continue;

    matched.push({ sys, sepArcmin });
  }

  // Sort: if cone search is active, always sort nearest-first unless user explicitly sorts elsewhere
  if (cone) {
    matched.sort((a, b) => a.sepArcmin - b.sepArcmin);
  } else {
    const dir = state.sortAsc ? 1 : -1;
    matched.sort((a, b) => {
      const av = sortValue(a, state.sortKey);
      const bv = sortValue(b, state.sortKey);
      if (av === null && bv === null) return a.sys.source_name.localeCompare(b.sys.source_name);
      if (av === null) return 1;
      if (bv === null) return -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        if (av !== bv) return dir * (av - bv);
      } else {
        const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
        if (cmp !== 0) return dir * cmp;
      }
      return a.sys.source_name.localeCompare(b.sys.source_name);
    });
  }

  filteredRows = matched;
  renderTable();
  renderMeta();
  figures?.updateFilteredTokens(new Set(filteredRows.map((r) => r.sys.token)));
}

function renderRadioCell(sys) {
  const rs = sys.radioSummary;
  const obsLabel = `${rs.recordCount} rec`;
  const pill = rs.upperLimitsOnly
    ? '<span class="mini-pill pill-ul" title="Upper limits only">UL</span>'
    : rs.hasMarginal && !rs.hasDetection
      ? '<span class="mini-pill pill-ul" title="Marginal signal">Marg.</span>'
      : '';
  return `<div class="radio-summary" title="Radio measurement records, including limits. See details for distinct epochs."><span class="radio-bands">${esc(rs.bandsText)}</span>${pill}<span class="mini-pill pill-muted">${esc(obsLabel)}</span></div>`;
}

function renderFlagsCell(sys) {
  const pills = [];
  if (sys.hasXray) pills.push(`<span class="mini-pill pill-det" title="X-ray records including limits · ${Number(sys.available_xray_flux_record_count)} flux · ${Number(sys.available_xray_luminosity_record_count)} luminosity · not independent observation counts. See details for distinct epochs.">X</span>`);
  if (sys.hasPol) pills.push(`<span class="mini-pill pill-muted" title="${sys.polCount} polarization record${sys.polCount === 1 ? '' : 's'}">Pol</span>`);
  return pills.length ? `<div class="flag-pills">${pills.join('')}</div>` : '<span class="muted-sm">—</span>';
}

function renderCell(item, colKey) {
  const s = item.sys;
  switch (colKey) {
    case 'source_name': {
      const sep = item.sepArcmin !== null ? `<span class="sep-pill">${esc(formatSeparation(item.sepArcmin))}</span>` : '';
      return `<td><div class="sys-cell">${symbolMarkup(s)}<button type="button" class="sys-name" data-open-source="${esc(s.source_id)}">${esc(s.source_name)}</button>${sep}</div></td>`;
    }
    case 'class':
      return `<td>${classTagsHtml(s)}</td>`;
    case 'coords': {
      const disp = formatCoordPair(s.raJ2000, s.decJ2000, 1, 0);
      const copyVal = formatCoordPairAscii(s.raJ2000, s.decJ2000, 2, 1);
      const tip = s.raIcrs !== null ? `${s.gaia.id ? 'Gaia DR4 ICRS J2017.5' : 'Published radio'}: ${s.raIcrs.toFixed(5)}°, ${s.decIcrs.toFixed(5)}°` : '';
      const epoch = s.coordMeta?.position_epoch === 'J2017.5' ? '<span class="sub-val">ep. J2017.5</span>' : '';
      return `<td title="${esc(tip)}"><span class="coord-cell">${esc(disp)}${epoch}<button type="button" class="copy-mini" data-copy-coord="${esc(copyVal)}" title="Copy J2000 coordinates" aria-label="Copy coordinates for ${esc(s.source_name)}">${COPY_SVG}</button></span></td>`;
    }
    case 'distance': {
      const bounds = s.distance_lower_pc && s.distance_upper_pc
        ? `${formatCompactNumber(s.distance_lower_pc)}–${formatCompactNumber(s.distance_upper_pc)} pc` : '';
      const tip = [s.distance_method, bounds, s.distance_qualification].filter(Boolean).join(' · ');
      return `<td class="num" title="${esc(tip)}">${s.distancePc !== null ? formatCompactNumber(s.distancePc) : '—'}</td>`;
    }
    case 'porb':
      return `<td class="num">${s.porbH !== null ? formatCompactNumber(s.porbH) : '—'}</td>`;
    case 'fast':
      return `<td class="num">${s.fastPeriod ? `${formatCompactNumber(s.fastPeriod.value)}<span class="clock-tag" title="${s.fastPeriod.kind === 'spin' ? 'WD spin period' : 'Radio recurrence period'}">${s.fastPeriod.kind}</span>` : '—'}</td>`;
    case 'radio':
      return `<td>${renderRadioCell(s)}</td>`;
    case 'flags':
      return `<td>${renderFlagsCell(s)}</td>`;
    case 'galactic':
      return `<td class="num">${s.gl !== null && s.gb !== null ? `${formatNumber(s.gl, 2)}, ${formatNumber(s.gb, 2)}` : '—'}</td>`;
    case 'pbeat':
      return `<td class="num">${s.pbeatS !== null ? formatCompactNumber(s.pbeatS) : '—'}</td>`;
    case 'bfield':
      return `<td>${esc(formatMagneticField(s))}</td>`;
    case 'dr4':
      return `<td class="mono">${esc(s.gaia.id || '—')}${s.gaia.match === 'reviewed' ? ' <abbr title="Reviewed match. See the DR4 identification notes.">†</abbr>' : ''}</td>`;
    case 'parallax':
      return `<td class="num">${s.gaia.parallax ? formatNumber(s.gaia.parallax, 3) + ' ± ' + formatNumber(s.gaia.parallax_error, 3) : '—'}</td>`;
    case 'gmag':
      return `<td class="num">${s.gaia.phot_g_mean_mag ? formatNumber(s.gaia.phot_g_mean_mag, 3) : '—'}</td>`;
    case 'lnu':
      return `<td class="num">${s.radioSummary.repLnu !== null ? `${s.radioSummary.repLnuIsUL ? '&lt; ' : ''}${formatSci(s.radioSummary.repLnu)}` : '—'}</td>`;
    case 'lx':
      return `<td class="num">${s.xraySummary.repLx !== null ? `${s.xraySummary.repLxIsUL ? '&lt; ' : ''}${formatSci(s.xraySummary.repLx)}` : '—'}</td>`;
    default:
      return '<td>—</td>';
  }
}

function renderTable() {
  const table = document.getElementById('catalog-table');
  const cols = getColumns();
  const activeId = drawer?.currentId();

  table.tHead.innerHTML = `<tr>${cols.map((c) => {
    const sorted = !state.cone && state.sortKey === c.key;
    const ariaSort = sorted ? ` aria-sort="${state.sortAsc ? 'ascending' : 'descending'}"` : '';
    const arrow = sorted ? (state.sortAsc ? '↑' : '↓') : '↕';
    const cls = c.numeric ? ' class="num"' : '';
    const inner = c.sortable
      ? `<button type="button" class="sort-btn" data-sort-col="${c.key}">${esc(c.label)}<span class="sort-ind" aria-hidden="true">${arrow}</span></button>`
      : esc(c.label);
    return `<th scope="col"${cls}${ariaSort}>${inner}</th>`;
  }).join('')}</tr>`;

  table.tBodies[0].innerHTML = filteredRows.map((item) => {
    const sel = activeId === item.sys.source_id ? ' class="is-selected"' : '';
    return `<tr data-row-id="${esc(item.sys.source_id)}"${sel}>${cols.map((c) => renderCell(item, c.key)).join('')}</tr>`;
  }).join('');

  const emptyEl = document.getElementById('empty-state');
  emptyEl.hidden = filteredRows.length > 0;
  if (filteredRows.length === 0) {
    document.getElementById('empty-title').textContent = state.cone
      ? `No systems within ${formatSeparation(state.coneRadiusArcmin)} of that position. Try increasing the cone radius.`
      : 'No systems match your current search or filters.';
  }
}

function renderMeta() {
  const total = catalog.systems.length;
  document.getElementById('result-count').textContent = state.cone
    ? `${filteredRows.length} match${filteredRows.length === 1 ? '' : 'es'} within ${formatSeparation(state.coneRadiusArcmin)}`
    : `Showing ${filteredRows.length} of ${total} systems`;

  const exportBtn = document.getElementById('export-csv-btn');
  exportBtn.disabled = filteredRows.length === 0;
  exportBtn.textContent = filteredRows.length === total ? 'Export CSV' : `Export CSV (${filteredRows.length})`;

  // Advanced filter badge count
  const advCount = Object.values(state.advanced).filter(present).length;
  const advBadge = document.getElementById('advanced-badge');
  advBadge.textContent = String(advCount);
  advBadge.hidden = advCount === 0;

  // Active chips
  const chips = [];
  if (state.query) chips.push({ id: 'query', label: state.cone ? `Cone ${formatSeparation(state.coneRadiusArcmin)}` : `“${state.query}”` });
  if (state.classFilter) {
    const classLabel = { cataclysmic_variable: 'All CVs', magnetic_cv: 'mCVs', other_cv: 'Other CVs' }[state.classFilter]
      || state.classFilter.replaceAll('_', ' ');
    chips.push({ id: 'class', label: classLabel });
  }
  if (state.toggles.established) chips.push({ id: 'toggle:established', label: 'Established WD' });
  if (state.toggles.radioDet) chips.push({ id: 'toggle:radioDet', label: 'Radio detection' });
  if (state.toggles.xray) chips.push({ id: 'toggle:xray', label: 'X-ray' });
  if (state.toggles.pol) chips.push({ id: 'toggle:pol', label: 'Polarization' });
  for (const [k, v] of Object.entries(state.advanced)) {
    if (present(v)) chips.push({ id: `adv:${k}`, label: `${k}: ${v}` });
  }

  document.getElementById('active-chips').innerHTML = chips
    .map((c) => `<button type="button" class="chip" data-clear-chip="${esc(c.id)}">${esc(c.label)} <span aria-hidden="true">×</span></button>`)
    .join('');
}

function resetAllFilters() {
  figures?.resetRadioOptions();
  state.query = '';
  state.cone = null;
  state.classFilter = '';
  state.toggles = { established: false, radioDet: false, xray: false, pol: false };
  state.advanced = { host: '', dmin: '', dmax: '', period: '', bfield: '', ul: '' };

  const searchInput = document.getElementById('search-input');
  searchInput.value = '';
  document.getElementById('search-clear').hidden = true;
  syncControlsFromState();
  applyFilters();
}

function syncControlsFromState() {
  document.querySelectorAll('[data-class-filter]').forEach((b) => {
    b.classList.toggle('is-active', b.dataset.classFilter === state.classFilter);
  });
  document.querySelectorAll('[data-toggle-filter]').forEach((b) => {
    b.classList.toggle('is-active', Boolean(state.toggles[b.dataset.toggleFilter]));
  });
  document.getElementById('filter-host').value = state.advanced.host;
  document.getElementById('filter-dmin').value = state.advanced.dmin;
  document.getElementById('filter-dmax').value = state.advanced.dmax;
  document.getElementById('filter-period').value = state.advanced.period;
  document.getElementById('filter-bfield').value = state.advanced.bfield;
  document.getElementById('filter-ul').value = state.advanced.ul;
}

function openSourceById(sourceId, { pushHash = true, record = null } = {}) {
  const sys = catalog?.byId.get(sourceId);
  if (!sys) return;
  drawer.open(sys, record);
  renderTable();
  if (pushHash) {
    const h = `#source=${encodeURIComponent(sys.source_id)}`;
    if (location.hash !== h) history.replaceState(null, '', h);
  }
}

async function exportFilteredCSV() {
  const btn = document.getElementById('export-csv-btn');
  btn.disabled = true;
  try {
    const res = await fetch('data/gaia-dr4/systems.csv');
    if (!res.ok) throw new Error('CSV unavailable');
    const text = await res.text();
    const keys = filteredRows.map((r) => r.sys.source_id);
    const out = selectedCSV(text, 'source_id', keys);
    const url = URL.createObjectURL(new Blob([out], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `RWDCat-DR4-systems-${keys.length}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`Exported ${keys.length} systems to CSV`);
  } catch (err) {
    showToast(`Export failed: ${err.message}`);
  } finally {
    btn.disabled = filteredRows.length === 0;
  }
}

function handleHashRoute() {
  const raw = location.hash.replace(/^#/, '');
  if (!raw || raw === 'catalog') {
    drawer?.close();
    switchTab('catalog', { updateHash: false });
    return;
  }
  if (raw.startsWith('source=')) {
    const params = new URLSearchParams(raw.replaceAll('+', '%2B'));
    openSourceById(params.get('source'), { pushHash: false, record: params.get('record') });
    return;
  }
  if (raw === 'figures') {
    drawer?.close();
    switchTab('figures', { updateHash: false });
    return;
  }
  if (raw === 'data' || raw === 'data-cite') {
    drawer?.close();
    switchTab('data', { updateHash: false, scrollTarget: raw === 'data-cite' ? 'data-cite' : null });
    return;
  }
  const legacy = { downloads: 'tables-heading', cite: 'data-cite', 'radio-explorer': 'download-radio', 'xray-explorer': 'download-xray' };
  drawer?.close();
  if (Object.hasOwn(legacy, raw)) {
    switchTab('data', { updateHash: false, scrollTarget: legacy[raw] });
  } else {
    switchTab('catalog', { updateHash: false });
  }
}

function bindEvents() {
  // Navigation tabs & tab links
  document.querySelectorAll('[data-tab], [data-tab-link]').forEach((el) => {
    el.addEventListener('click', (ev) => {
      ev.preventDefault();
      const target = el.dataset.tab || el.dataset.tabLink;
      switchTab(target, { scrollTarget: el.dataset.scrollTarget || null });
    });
  });

  // Search input & clear
  const searchInput = document.getElementById('search-input');
  const searchClear = document.getElementById('search-clear');
  searchInput.addEventListener('input', () => {
    state.query = searchInput.value;
    searchClear.hidden = !state.query;
    applyFilters();
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    searchClear.hidden = true;
    applyFilters();
    searchInput.focus();
  });

  // Cone radius selector
  document.getElementById('cone-radius').addEventListener('change', (ev) => {
    state.coneRadiusArcmin = Number(ev.target.value) || 5;
    applyFilters();
  });

  // Class pills
  document.querySelectorAll('[data-class-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.classFilter = btn.dataset.classFilter;
      syncControlsFromState();
      applyFilters();
    });
  });

  // Toggle pills
  document.querySelectorAll('[data-toggle-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.toggleFilter;
      state.toggles[k] = !state.toggles[k];
      syncControlsFromState();
      applyFilters();
    });
  });

  // More filters panel
  const moreBtn = document.getElementById('more-filters-btn');
  const advPanel = document.getElementById('advanced-filters');
  moreBtn.addEventListener('click', () => {
    const open = advPanel.hidden;
    advPanel.hidden = !open;
    moreBtn.setAttribute('aria-expanded', String(open));
  });

  for (const [id, key] of [
    ['filter-host', 'host'], ['filter-dmin', 'dmin'], ['filter-dmax', 'dmax'],
    ['filter-period', 'period'], ['filter-bfield', 'bfield'], ['filter-ul', 'ul'],
  ]) {
    document.getElementById(id).addEventListener('input', (ev) => {
      state.advanced[key] = ev.target.value;
      applyFilters();
    });
  }

  // Columns popover
  const colsBtn = document.getElementById('columns-btn');
  const colsMenu = document.getElementById('columns-menu');
  const colsList = document.getElementById('columns-list');
  colsList.innerHTML = OPTIONAL_COLUMNS.map((c) => `<label><input type="checkbox" value="${c.key}"> ${esc(c.label)}</label>`).join('');
  colsBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    const open = colsMenu.hidden;
    colsMenu.hidden = !open;
    colsBtn.setAttribute('aria-expanded', String(open));
  });
  colsList.addEventListener('change', (ev) => {
    if (ev.target.checked) state.optionalCols.add(ev.target.value);
    else state.optionalCols.delete(ev.target.value);
    renderTable();
  });
  document.getElementById('columns-reset').addEventListener('click', () => {
    state.optionalCols.clear();
    colsList.querySelectorAll('input').forEach((i) => { i.checked = false; });
    renderTable();
  });
  document.addEventListener('click', (ev) => {
    if (!colsMenu.hidden && !colsMenu.contains(ev.target) && ev.target !== colsBtn) {
      colsMenu.hidden = true;
      colsBtn.setAttribute('aria-expanded', 'false');
    }
  });

  // Active chips clear
  document.getElementById('active-chips').addEventListener('click', (ev) => {
    const btn = ev.target.closest('[data-clear-chip]');
    if (!btn) return;
    const id = btn.dataset.clearChip;
    if (id === 'query') {
      state.query = '';
      searchInput.value = '';
      searchClear.hidden = true;
    } else if (id === 'class') {
      state.classFilter = '';
    } else if (id.startsWith('toggle:')) {
      state.toggles[id.slice(7)] = false;
    } else if (id.startsWith('adv:')) {
      state.advanced[id.slice(4)] = '';
    }
    syncControlsFromState();
    applyFilters();
  });

  document.getElementById('reset-all-btn').addEventListener('click', resetAllFilters);
  document.getElementById('export-csv-btn').addEventListener('click', exportFilteredCSV);

  // Table clicks: sort, copy coord, or open Source Sheet
  document.getElementById('catalog-table').addEventListener('click', (ev) => {
    const sortBtn = ev.target.closest('[data-sort-col]');
    if (sortBtn) {
      const col = sortBtn.dataset.sortCol;
      if (state.sortKey === col) state.sortAsc = !state.sortAsc;
      else { state.sortKey = col; state.sortAsc = true; }
      applyFilters();
      return;
    }
    const copyBtn = ev.target.closest('[data-copy-coord]');
    if (copyBtn) {
      ev.stopPropagation();
      copyText(copyBtn.dataset.copyCoord, 'J2000 coordinates copied');
      return;
    }
    if (ev.target.closest('[data-stop-row]')) return;
    const row = ev.target.closest('tr[data-row-id]');
    if (row) openSourceById(row.dataset.rowId);
  });

  // Copy buttons in Data & Guide
  document.querySelectorAll('.copy-code-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.copyTarget);
      if (target) copyText(target.textContent, btn.textContent.includes('BibTeX') ? 'BibTeX copied' : 'Python snippet copied');
    });
  });

  // Keyboard shortcuts: '/' focuses search, 'Escape' closes drawer or popover
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      if (drawer?.isOpen()) drawer.close();
      if (!colsMenu.hidden) { colsMenu.hidden = true; colsBtn.setAttribute('aria-expanded', 'false'); }
    } else if (ev.key === '/' && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      const tag = document.activeElement?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && state.tab === 'catalog') {
        ev.preventDefault();
        searchInput.focus();
      }
    }
  });

  window.addEventListener('hashchange', handleHashRoute);
}

async function init() {
  setupThemeToggle();
  bindEvents();
  try {
    catalog = await loadCatalog();
    document.getElementById('header-stat').textContent = `${catalog.systems.length} systems`;

    for (const button of document.querySelectorAll('[data-class-filter]')) {
      const total = catalog.systems.filter(s => matchesClassFilter(s, button.dataset.classFilter)).length;
      button.append(` (${total})`);
      button.title = [button.title, 'Total before other filters'].filter(Boolean).join(' · ');
    }
    const withDistance = catalog.systems.filter((s) => s.distancePc !== null).length;
    document.getElementById('distance-count').textContent = `${catalog.systems.length} systems · ${withDistance} adopted distances`;

    drawer = createDrawer({
      globalRefs: catalog.references,
      onCopy: copyText,
      onClose: () => {
        renderTable();
        if (location.hash.startsWith('#source=')) {
          history.replaceState(null, '', `#${state.tab}`);
        }
      },
    });

    figures = createFiguresController({
      luminosity: createLuminosityPlot(),
      systems: catalog.systems,
      mukaiIps: catalog.mukaiIps,
      onCopy: copyText,
      onSelectSource: (id) => openSourceById(id),
    });

    applyFilters();
    handleHashRoute();
  } catch (err) {
    document.getElementById('result-count').textContent = `Could not load catalog data (${err.message}).`;
  }
}

init();
