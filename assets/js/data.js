// Loads and joins RWDCat DR4 static JSON datasets into a single fast in-memory catalog.

import { numOrNull, present, splitList, normalizeSearch } from './format.js';

const fetchJson = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url} (${res.status})`);
  return res.json();
};

let catalogPromise = null;
let refLinksPromise = null;
const detailCache = new Map();

function catalogDetection(label) {
  return ['reported detection; significance not harmonized', 'secure reported detection'].includes(label);
}

export function summarizeRadio(records, radioLabels = []) {
  const freqs = [];
  let hasDetection = false;
  let hasUpperLimit = false;
  let hasMarginal = false;
  let repLnu = null;
  let repLnuIsUL = false;
  let repLnuFreq = null;
  let repNuLnu = null;
  let representative = null;

  // Prefer conservative representatives first, then all records
  const preferred = records.filter((r) => r.recommended_group_representative === 'True');
  const pool = preferred.length ? preferred : records;

  for (const r of records) {
    const f = numOrNull(r.frequency_ghz);
    if (f !== null) freqs.push(f);
    const fl = numOrNull(r.frequency_low_ghz);
    const fh = numOrNull(r.frequency_high_ghz);
    if (fl !== null) freqs.push(fl);
    if (fh !== null) freqs.push(fh);

    const ev = (r.rawdog_evidence_class || '').toLowerCase();
    if (r.censoring === 'upper_limit' || ev.includes('upper limit')) {
      hasUpperLimit = true;
    } else if (ev.includes('marginal')) {
      hasMarginal = true;
    }
    if (r.publication_detection_status === 'detection' || catalogDetection(ev)) {
      hasDetection = true;
    }
  }

  // Fallback to v1.0.4 radio_labels if needed
  for (const lbl of radioLabels) {
    const l = lbl.toLowerCase();
    if (l.includes('upper limit')) hasUpperLimit = true;
    else if (l.includes('marginal')) hasMarginal = true;
    else if (catalogDetection(l)) hasDetection = true;
  }

  // Pick a representative uncensored L_nu (preferring highest-confidence / middle-band / max uncensored)
  const uncensored = pool.filter((r) => r.censoring === 'none' && numOrNull(r.lnu_value_erg_s_hz) !== null);
  const uncensoredAll = records.filter((r) => r.censoring === 'none' && numOrNull(r.lnu_value_erg_s_hz) !== null);
  const detSource = uncensored.length ? uncensored : uncensoredAll;

  if (detSource.length) {
    // Pick median by L_nu so quick comparisons aren't skewed by a single extreme outlier
    const sorted = [...detSource].sort((a, b) => Number(a.lnu_value_erg_s_hz) - Number(b.lnu_value_erg_s_hz));
    const pick = sorted[Math.floor(sorted.length / 2)];
    representative = { id: pick.radio_record_id, method: "Middle ranked uncensored value (upper middle for even counts)" };
    repLnu = Number(pick.lnu_value_erg_s_hz);
    repLnuFreq = numOrNull(pick.frequency_ghz);
    repNuLnu = numOrNull(pick.nu_lnu_value_erg_s);
    repLnuIsUL = false;
  } else {
    // Try range midpoint or upper limit
    const ranges = records.filter((r) => r.censoring === 'none' && numOrNull(r.lnu_range_low_erg_s_hz) !== null && numOrNull(r.lnu_range_high_erg_s_hz) !== null);
    if (ranges.length) {
      const r = ranges[0];
      representative = { id: r.radio_record_id, method: "Geometric midpoint of the first available range" };
      repLnu = Math.sqrt(Number(r.lnu_range_low_erg_s_hz) * Number(r.lnu_range_high_erg_s_hz));
      repLnuFreq = numOrNull(r.frequency_ghz);
      repLnuIsUL = false;
    } else {
      const uls = records.filter((r) => r.censoring === 'upper_limit' && numOrNull(r.lnu_limit_erg_s_hz) !== null);
      if (uls.length) {
        const sorted = [...uls].sort((a, b) => Number(a.lnu_limit_erg_s_hz) - Number(b.lnu_limit_erg_s_hz));
        representative = { id: sorted[0].radio_record_id, method: "Tightest upper limit" };
        repLnu = Number(sorted[0].lnu_limit_erg_s_hz);
        repLnuFreq = numOrNull(sorted[0].frequency_ghz);
        repLnuIsUL = true;
      }
    }
  }

  let bandsText = '—';
  if (freqs.length) {
    const fMin = Math.min(...freqs);
    const fMax = Math.max(...freqs);
    const fmt = (x) => (x < 1 ? x.toFixed(2) : x < 10 ? x.toFixed(1) : Math.round(x).toString());
    bandsText = Math.abs(fMax - fMin) / Math.max(fMin, 0.01) < 0.08
      ? `${fmt(fMin)} GHz`
      : `${fmt(fMin)}–${fmt(fMax)} GHz`;
  }

  return {
    representative,
    recordCount: records.length,
    conservativeCount: preferred.length,
    bandsText,
    hasDetection,
    hasUpperLimit,
    hasMarginal,
    upperLimitsOnly: hasUpperLimit && !hasDetection && !hasMarginal,
    repLnu,
    repLnuIsUL,
    repLnuFreq,
    repNuLnu,
  };
}

function summarizeXray(records) {
  let repLx = null;
  let representative = null;
  let repLxIsUL = false;
  const available = records.filter((r) => r.availability !== 'unavailable' && r.alternative_evaluation !== 'true');

  const uncensored = available.filter((r) => r.censoring === 'none' && numOrNull(r.at_adopted_value_erg_s) !== null);
  if (uncensored.length) {
    const sorted = [...uncensored].sort((a, b) => Number(a.at_adopted_value_erg_s) - Number(b.at_adopted_value_erg_s));
    const pick = sorted[Math.floor(sorted.length / 2)];
    representative = { id: pick.measurement_id, method: "Middle ranked uncensored value (upper middle for even counts)" };
    repLx = Number(pick.at_adopted_value_erg_s);
    repLxIsUL = false;
  } else {
    const ranges = available.filter((r) => r.censoring === 'none' && numOrNull(r.at_adopted_range_low_erg_s) !== null && numOrNull(r.at_adopted_range_high_erg_s) !== null);
    if (ranges.length) {
      representative = { id: ranges[0].measurement_id, method: "Geometric midpoint of the first available range" };
      repLx = Math.sqrt(Number(ranges[0].at_adopted_range_low_erg_s) * Number(ranges[0].at_adopted_range_high_erg_s));
    } else {
      const uls = available.filter((r) => numOrNull(r.at_adopted_limit_erg_s) !== null || numOrNull(r.at_adopted_model_limit_low_erg_s) !== null);
      if (uls.length) {
        const vals = uls.map((r) => numOrNull(r.at_adopted_limit_erg_s) ?? numOrNull(r.at_adopted_model_limit_low_erg_s)).filter((v) => v !== null);
        if (vals.length) {
          repLx = Math.min(...vals);
          const pick = uls.find(r => (numOrNull(r.at_adopted_limit_erg_s) ?? numOrNull(r.at_adopted_model_limit_low_erg_s)) === repLx);
          representative = { id: pick.measurement_id, method: present(pick.at_adopted_limit_erg_s) ? "Tightest upper limit" : "Tightest upper limit (lower model endpoint)" };
          repLxIsUL = true;
        }
      }
    }
  }

  return {
    representative,
    count: available.length,
    totalRecords: records.length,
    repLx,
    repLxIsUL,
  };
}

export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = Promise.all([
      fetchJson('data/gaia-dr4/index.json'),
      fetchJson('data/gaia-dr4/coordinates.json'),
      fetchJson('data/gaia-dr4/radio.json'),
      fetchJson('data/gaia-dr4/xray.json'),
      fetchJson('data/gaia-dr4/polarization.json'),
      fetchJson('data/gaia-dr4/mukai_ips.json'),
    ]).then(([index, coordsFile, radioRows, xrayRows, polRows, mukaiFile]) => {
      const coordById = new Map((coordsFile.systems || []).map((c) => [c.source_id, c]));

      const radioById = new Map();
      for (const r of radioRows) {
        if (!radioById.has(r.source_id)) radioById.set(r.source_id, []);
        radioById.get(r.source_id).push(r);
      }

      const xrayById = new Map();
      for (const r of xrayRows) {
        if (!xrayById.has(r.source_id)) xrayById.set(r.source_id, []);
        xrayById.get(r.source_id).push(r);
      }

      const polById = new Map();
      for (const r of polRows) {
        if (r.availability === 'unavailable') continue;
        polById.set(r.source_id, (polById.get(r.source_id) || 0) + 1);
      }

      const systems = index.systems.map((s) => {
        const gaia = Object.fromEntries(Object.entries(s)
          .filter(([key]) => key.startsWith('gaia_dr4_'))
          .map(([key, value]) => [key.slice('gaia_dr4_'.length), value]));
        const coord = coordById.get(s.source_id) || {};
        const rRows = radioById.get(s.source_id) || [];
        const xRows = xrayById.get(s.source_id) || [];
        const polCount = polById.get(s.source_id) || 0;
        const radioLabels = s.radio_labels || [];
        const radioSummary = summarizeRadio(rRows, radioLabels);
        const radioSummaries = {
          all: radioSummary,
          continuum: summarizeRadio(rRows.filter((r) => r.emission_category === 'continuum'), []),
          pulse: summarizeRadio(
            rRows.filter((r) => ['pulse', 'burst', 'maximum_pulse'].includes(r.emission_category)),
            [],
          ),
        };
        const xraySummary = summarizeXray(xRows);

        const refKeys = new Set([
          ...splitList(s.legacy_reference_keys),
          ...rRows.flatMap((r) => splitList(r.reference_keys)),
          ...xRows.flatMap((r) => splitList(r.reference_keys)),
        ]);

        const hasBField = [
          s.preferred_wd_polar_field_mg,
          s.preferred_wd_mean_photospheric_field_mg,
          s.preferred_wd_local_emission_region_field_mg,
          s.preferred_radio_emission_region_field_gauss,
        ].some(present);

        const searchTokens = [
          s.source_name,
          s.source_id,
          gaia.id && `Gaia DR4 ${gaia.id}`,
          ...(s.aliases || []),
          s.magnetic_subclass_or_status || '',
          ...refKeys,
        ]
          .filter(Boolean)
          .map(normalizeSearch);

        // Distinct primary fast clock for compact table & scatter (explicitly tagged)
        const spinS = numOrNull(s.preferred_wd_spin_period_s);
        const recS = numOrNull(s.preferred_radio_recurrence_period_s);
        const fastPeriod = spinS !== null
          ? { value: spinS, kind: 'spin' }
          : recS !== null
            ? { value: recS, kind: 'rec' }
            : null;

        return {
          ...s,
          gaia,
          classes: splitList(s.classification_labels),
          raJ2000: numOrNull(coord.ra_deg) ?? numOrNull(s.ra_deg),
          decJ2000: numOrNull(coord.dec_deg) ?? numOrNull(s.dec_deg),
          raIcrs: numOrNull(s.ra_deg),
          decIcrs: numOrNull(s.dec_deg),
          gl: numOrNull(coord.galactic_l_deg),
          gb: numOrNull(coord.galactic_b_deg),
          coordMeta: coord,
          distancePc: numOrNull(s.preferred_distance_pc),
          porbH: numOrNull(s.preferred_orbital_period_h),
          pspinS: spinS,
          precS: recS,
          pbeatS: numOrNull(s.preferred_spin_orbit_beat_period_s) ?? numOrNull(s.preferred_ip_beat_period_s),
          fastPeriod,
          obsCount: numOrNull(s.recorded_radio_observation_count) || 0,
          hasRadio: s.has_radio_data === 'True' || rRows.length > 0,
          hasXray: s.has_xray_data === 'True' || xraySummary.count > 0,
          hasPol: polCount > 0,
          polCount,
          hasBField,
          radioSummary,
          radioSummaries,
          xraySummary,
          sky: s.sky || null,
          cmd: s.cmd || null,
          searchText: searchTokens.join(' | '),
          searchCompact: searchTokens.map((t) => t.replace(/\s+/g, '')).join('|'),
        };
      });

      const byId = new Map(systems.map((s) => [s.source_id, s]));
      return {
        systems,
        byId,
        references: index.references || {},
        statistics: index.statistics || {},
        mukaiIps: (mukaiFile.systems || []).filter((ip) => !ip.in_rwdcat && ip.porb_h > 0 && ip.pspin_s > 0),
      };
    });
  }
  return catalogPromise;
}

export function loadReferenceLinks() {
  if (!refLinksPromise) {
    refLinksPromise = fetchJson('data/gaia-dr4/reference_links.json')
      .then((data) => data.references || {})
      .catch(() => ({}));
  }
  return refLinksPromise;
}

export async function loadSourceDetail(sys) {
  if (detailCache.has(sys.source_id)) return detailCache.get(sys.source_id);
  const [detail, refLinks] = await Promise.all([
    fetchJson(`data/gaia-dr4/sources/${sys.token}.json`),
    loadReferenceLinks(),
  ]);
  const { evidence, ...science } = detail;
  const bundle = { science, evidence, refLinks };
  detailCache.set(sys.source_id, bundle);
  return bundle;
}
