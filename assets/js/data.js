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
  let refLnu1kpc = null;
  let refLnuIsUL = false;
  let refRepresentative = null;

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

    if (
      r.observable === 'background_region_sensitivity' ||
      r.publication_detection_status === 'background_sensitivity' ||
      r.eligibility_reason === 'background_region_sensitivity_not_source_upper_limit' ||
      r.eligibility_reason === 'image_noise_statistic_not_source_flux'
    ) {
      continue;
    }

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

  // Reference-distance (1 kpc) representative for systems without an adopted distance
  const refUncensored = pool.filter((r) => r.censoring === 'none' && numOrNull(r.lnu_value_at_1kpc_erg_s_hz) !== null);
  const refUncensoredAll = records.filter((r) => r.censoring === 'none' && numOrNull(r.lnu_value_at_1kpc_erg_s_hz) !== null);
  const refDetSource = refUncensored.length ? refUncensored : refUncensoredAll;
  if (refDetSource.length) {
    const sorted = [...refDetSource].sort((a, b) => Number(a.lnu_value_at_1kpc_erg_s_hz) - Number(b.lnu_value_at_1kpc_erg_s_hz));
    const pick = sorted[Math.floor(sorted.length / 2)];
    refRepresentative = { id: pick.radio_record_id, method: "Middle ranked uncensored value scaled to the reference distance" };
    refLnu1kpc = Number(pick.lnu_value_at_1kpc_erg_s_hz);
    refLnuIsUL = false;
  } else {
    const refRanges = records.filter((r) => r.censoring === 'none' && numOrNull(r.lnu_range_low_at_1kpc_erg_s_hz) !== null && numOrNull(r.lnu_range_high_at_1kpc_erg_s_hz) !== null);
    if (refRanges.length) {
      const r = refRanges[0];
      refRepresentative = { id: r.radio_record_id, method: "Geometric midpoint of the first available range scaled to the reference distance" };
      refLnu1kpc = Math.sqrt(Number(r.lnu_range_low_at_1kpc_erg_s_hz) * Number(r.lnu_range_high_at_1kpc_erg_s_hz));
      refLnuIsUL = false;
    } else {
      const refUls = records.filter((r) => r.censoring === 'upper_limit' && numOrNull(r.lnu_limit_at_1kpc_erg_s_hz) !== null);
      if (refUls.length) {
        const sorted = [...refUls].sort((a, b) => Number(a.lnu_limit_at_1kpc_erg_s_hz) - Number(b.lnu_limit_at_1kpc_erg_s_hz));
        refRepresentative = { id: sorted[0].radio_record_id, method: "Tightest upper limit scaled to the reference distance" };
        refLnu1kpc = Number(sorted[0].lnu_limit_at_1kpc_erg_s_hz);
        refLnuIsUL = true;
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
    refRepresentative,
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
    refLnu1kpc,
    refLnuIsUL,
  };
}

// Per source, resolve visits from explicit IDs or identifiable epochs only.
// Record IDs, luminosity groups and radio semester labels are not visit IDs.
function radioVisits(r) {
  const key = (r.observation_group_id || '').split('/').pop();
  const epoch = r.epoch_text || '';
  // Keep contradictory calendar/MJD entries in the table, outside the dated tally.
  if (r.quality_flags?.includes('calendar_mjd_disagreement') || r.radio_record_id === 'M06891') return [];
  if (r.radio_record_id === 'R0077') return ['2022-06-22', '2022-06-26'];
  if (r.radio_record_id === 'v1084-vla-summary') return ['2014-03-22', '2014-03-31'];
  if (['M04002-a', 'M04002-b'].includes(r.radio_record_id)) return ['2014-03-13', '2014-03-15'];
  if (key === '2014-04-02' && r.source_name === 'TT Ari') {
    const visit = epoch.match(/obs(?:ervation)? (1|2)/i)?.[1];
    const number = visit || ({ R0049: 1, R0050: 2 })[r.radio_record_id];
    return number ? [key + ' obs ' + number] : [];
  }
  if (r.source_name === 'Z Cam' && /^mjd5698[678]\./.test(key)) return ['obs' + (Number(key.slice(3, 8)) - 56985)]; // Z Cam bins
  // Several arrays observed SS Cyg on the same day. Collapse bins within an array.
  if (r.source_name === 'SS Cyg' && /^(?:mjd\d+|\d{4}-\d{2}-\d{2})/.test(key)) {
    return [r.telescope + ' ' + key.split('.')[0]];
  }
  if (/^(?:L\d+|obs\d+|\d{4}-\d{2}-\d{2})$/.test(key)) return [key];
  return [];
}

function xrayVisits(r) {
  const epoch = r.original_epoch_or_state || r.epoch_or_state || '';
  const inst = (r.instrument || '').replace(/^XMM-Newton.*/, 'XMM').replace(/^4XMM.*/, 'XMM');
  if (!inst) return [];
  // Same event seen in and out of eclipse, and three co-added Swift visits.
  if (r.measurement_id === 'M06333') return ['XMM 2006-01-25'];
  if (['M06344', 'M06345'].includes(r.measurement_id)) return ['2022-12-11', '2022-12-31', '2023-01-19'].map(day => 'Swift XRT ' + day);
  if (r.measurement_id === 'M07152') return [1, 2, 3, 4].map(n => 'eROSITA eRASS' + n);
  const sequence = epoch.match(/sequence (\d+)/i);
  if (sequence) return [inst + ' sequence ' + sequence[1]];
  const obs = epoch.match(/ObsIDs? (\d{10})(?: and (\d{10}))?/i);
  if (obs) return obs.slice(1).filter(Boolean).map(id => inst + ' ' + id);
  if (inst === 'XMM' && /^M072(?:59|6\d|70)$/.test(r.measurement_id) && epoch.includes('2024-07-31')) return ['XMM 0953011101'];
  if (inst === 'XMM' && /^M044(?:8[89]|9\d)$/.test(r.measurement_id) && /^2023-11-(16|17)/.test(epoch)) return ['XMM 2023-11-16/17'];
  if (/^eRASS[1-4]$/.test(epoch)) return ['eROSITA ' + epoch];
  if (/combined|stack|aggregate| through | to |burst window/i.test(epoch)) return [];
  const dates = epoch.match(/\b(?:19|20)\d\d-\d\d-\d\d\b/g) || [];
  return dates.map(date => inst + ' ' + date);
}

export function observationSummary(rows, band) {
  const visits = new Map();
  const unresolved = [];
  for (const row of rows) {
    const keys = band === 'radio' ? radioVisits(row) : xrayVisits(row);
    const id = row.radio_record_id || row.measurement_id;
    if (!keys.length) unresolved.push(id);
    for (const key of keys) {
      if (!visits.has(key)) visits.set(key, []);
      visits.get(key).push(id);
    }
  }
  const identified = [...visits.keys()].filter(k => /^(?:L\d+|obs\d+|XMM \d{10}|.+ sequence \d+|.+ obs \d+)$/.test(k)).length;
  return { visits, identified, unresolved };
}

function summarizeXray(records) {
  let repLx = null;
  let representative = null;
  let repLxIsUL = false;
  let refLx = null;
  let refLxIsUL = false;
  let refDistancePc = null;
  let refRepresentative = null;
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

  if (repLx === null) {
    const refPool = available.filter(
      (r) => r.withheld_reason === 'no_adopted_distance' && (numOrNull(r.normalization_distance_pc) ?? 0) > 0,
    );
    const refDet = refPool.filter((r) => r.censoring === 'none' && numOrNull(r.value) !== null);
    if (refDet.length) {
      const sorted = [...refDet].sort((a, b) => Number(a.value) - Number(b.value));
      const pick = sorted[Math.floor(sorted.length / 2)];
      refLx = Number(pick.value);
      refLxIsUL = false;
      refDistancePc = Number(pick.normalization_distance_pc);
      refRepresentative = { id: pick.measurement_id, method: "Published luminosity at reference distance" };
    } else {
      const refUls = refPool.filter((r) => numOrNull(r.limit_value) !== null);
      if (refUls.length) {
        const sorted = [...refUls].sort((a, b) => Number(a.limit_value) - Number(b.limit_value));
        const pick = sorted[0];
        refLx = Number(pick.limit_value);
        refLxIsUL = true;
        refDistancePc = Number(pick.normalization_distance_pc);
        refRepresentative = { id: pick.measurement_id, method: "Published upper limit at reference distance" };
      }
    }
  }

  return {
    representative,
    refRepresentative,
    count: records.filter((r) => r.availability !== 'unavailable').length,
    totalRecords: records.length,
    repLx,
    repLxIsUL,
    refLx,
    refLxIsUL,
    refDistancePc,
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
          hasRadio: s.has_radio_data === 'True' || rRows.length > 0,
          hasXray: s.has_xray_data === 'True' || xraySummary.count > 0,
          hasPol: polCount > 0,
          polCount,
          hasBField,
          radioRows: rRows,
          xrayRows: xRows,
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
