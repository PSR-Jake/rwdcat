// Automated verification for the RWDCat web catalog.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseCoordinateQuery,
  angularSeparationArcmin,
  formatRA,
  formatDec,
  formatSeparation,
} from '../assets/js/coords.js';
import {
  csvRows, selectedCSV, displayClasses, matchesClassFilter, formatSci,
  formatSubclassStatus, classTagsHtml,
} from '../assets/js/format.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// 1. Coordinate parser & cone search tests
const p1 = parseCoordinateQuery('16:21:47.3 -22:53:11');
assert.ok(p1, 'Should parse colon sexagesimal');
assert.ok(Math.abs(p1.raDeg - 245.44708) < 0.002);
assert.ok(Math.abs(p1.decDeg - (-22.88639)) < 0.002);

const p2 = parseCoordinateQuery('16h21m47.3s -22d53m11s');
assert.ok(p2 && Math.abs(p2.raDeg - p1.raDeg) < 1e-4 && Math.abs(p2.decDeg - p1.decDeg) < 1e-4);

const p3 = parseCoordinateQuery('16 21 47.3 -22 53 11');
assert.ok(p3 && Math.abs(p3.raDeg - p1.raDeg) < 1e-4);

const p4 = parseCoordinateQuery('245.447, -22.886');
assert.ok(p4 && Math.abs(p4.raDeg - 245.447) < 1e-6 && Math.abs(p4.decDeg - (-22.886)) < 1e-6);

// Non-coordinates must return null
for (const bad of ['AR Sco', '6050296829033196032', 'J1912-4410', '12 34', 'AE Aqr', '400.0 -10.0', '10.0 -95.0']) {
  assert.equal(parseCoordinateQuery(bad), null, `Should not parse "${bad}" as coordinates`);
}

// Angular separation sanity
assert.ok(Math.abs(angularSeparationArcmin(0, 0, 0, 1) - 60) < 1e-6);
assert.ok(Math.abs(angularSeparationArcmin(0, 0, 180, 0) - 10800) < 1e-4);
assert.equal(formatRA(245.44708, 1), '16:21:47.3');
assert.equal(formatDec(-22.88639, 0), '−22:53:11');
assert.equal(formatSeparation(0.5), '30.0″');
assert.equal(formatSeparation(5), '5.00′');
assert.equal(formatSeparation(120), '2.00°');

// 2. Class display deduplication & formatting
assert.deepEqual(displayClasses('cataclysmic_variable; magnetic_cv'), ['magnetic_cv']);
assert.deepEqual(displayClasses('long_period_transient; long_period_radio_transient'), ['long_period_radio_transient']);
assert.ok(formatSci(4.9e30).includes('10<sup>30</sup>'));

// 3. Verify all 59 systems & JSON/CSV integrity
const index = JSON.parse(fs.readFileSync(path.join(root, 'data/gaia-dr4/index.json'), 'utf8'));
const coords = JSON.parse(fs.readFileSync(path.join(root, 'data/gaia-dr4/coordinates.json'), 'utf8'));
assert.equal(index.systems.length, 59);
assert.equal(coords.systems.length, 59);

// Verify cone search finds AR Sco near its J2000 coordinates
const arScoCoord = coords.systems.find((s) => s.source_name === 'AR Sco');
assert.ok(arScoCoord);
const sepArSco = angularSeparationArcmin(p1.raDeg, p1.decDeg, arScoCoord.ra_deg, arScoCoord.dec_deg);
assert.ok(sepArSco < 0.2, `Expected AR Sco within 0.2', got ${sepArSco}'`);

// Verify every per-source JSON exists
for (const s of index.systems) {
  const sciPath = path.join(root, 'data/gaia-dr4/sources', `${s.token}.json`);
  assert.ok(fs.existsSync(sciPath), `Missing ${sciPath}`);
  assert.ok(JSON.parse(fs.readFileSync(sciPath)).evidence.references.length);
}

// Verify CSV export works cleanly against the DR4 master table
const coreCsv = fs.readFileSync(path.join(root, 'data/gaia-dr4/systems.csv'), 'utf8');
const subsetIds = index.systems.slice(0, 5).map((s) => s.source_id);
const exported = selectedCSV(coreCsv, 'source_id', subsetIds);
const lines = exported.trim().split('\r\n');
assert.equal(lines.length, 6, 'Header + 5 selected rows');

// 4. Verify all local href/src/data assets in index.html exist
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const refs = [...html.matchAll(/\b(?:href|src|data)="([^"#][^"]*)"/g)].map((m) => m[1]);
for (const ref of refs) {
  if (/^https?:\/\//i.test(ref)) continue;
  const clean = ref.split('?')[0].split('#')[0];
  const full = path.join(root, clean);
  assert.ok(fs.existsSync(full), `Broken local asset in index.html: ${ref}`);
}

// 5. Verify RWDCat branding in user-facing text (allow frozen v1.0.x-v1.1.0 filenames & localStorage fallback)
const visibleText = html
  .replace(/<script[\s\S]*?<\/script>/g, '')
  .replace(/\b(?:href|src|data)="[^"]*"/g, '')
  .replace(/rawdog_systems_core\.csv/g, '');
assert.equal(/rawdog/i.test(visibleText), false, 'Found stray RAWDOG branding in visible HTML text');
const cff = fs.readFileSync(path.join(root, 'CITATION.cff'), 'utf8');
assert.equal(/rawdog/i.test(cff), false, 'Found stray RAWDOG branding in CITATION.cff');


// Exercise the same normalized records used by the source drawer.
const {
  renderRadioTable, formatXrayLum, renderXrayTable, renderXrayFlux, selectKeyXrayRecords, selectKeyXrayFluxes, renderPolTable,
  shouldDefaultShowAllRadio, formatCoordsBar, groupReferences, formatLedgerValue,
} = await import('../assets/js/drawer.js');
const { summarizeRadio, observationSummary } = await import('../assets/js/data.js');
const checkedRows = new Map();
const byToken = new Map();
for (const sys of index.systems) {
  const bundle = JSON.parse(fs.readFileSync(path.join(root, 'data/gaia-dr4/sources', sys.token + '.json')));
  byToken.set(sys.token, bundle);
  for (const row of bundle.radio) {
    const id = row.radio_record_id;
    checkedRows.set(id, { ...bundle.radio_normalized[id], ...row, image: bundle.image[id] });
  }
}
for (const [id, patterns] of [
  ['M03003', [/3,000–5,000 µJy/, /Unknown/, /Unclassified/, /Uncensored/]],
  ['M06850', [/1,100 µJy/, /8\.5 GHz/, /Detection/, /Uncensored/]],
  ['M04481', [/&lt; 30(?:\.00)? µJy beam⁻¹/, /Upper limit/]],
  ['R0002', [/Marginal reported signal/, /Detection/]],
  ['R0044', [/Secure reported detection/, /Detection/]],
  ['R0028', [/20\.06–22\.108 GHz/, /Center 21\.084 GHz/]],
]) {
  const html = renderRadioTable([checkedRows.get(id)], {}, {});
  for (const pattern of patterns) assert.match(html, pattern);
}
assert.equal(summarizeRadio([], ['Reported flux; significance not harmonized']).hasDetection, false);
assert.equal(summarizeRadio([checkedRows.get('R0002')]).hasDetection, true);

// N01: X-ray fallback uses normalized erg/s values and preserves scale/log provenance
const j1912Sys = index.systems.find((s) => s.source_name === 'J191213.72-441045.1');
const v341Sys = index.systems.find((s) => s.source_name === 'V341 Ara');
const j1912Xray = byToken.get(j1912Sys.token).xray.find((r) => r.measurement_id === 'M07159');
const v341Xray = byToken.get(v341Sys.token).xray.find((r) => r.measurement_id === 'M06586');
assert.ok(j1912Xray.at_adopted_value_erg_s, 'J1912 X-ray should now have adopted-distance luminosity');
const j1912Fallback = formatXrayLum({ ...j1912Xray, at_adopted_value_erg_s: '' });
assert.match(j1912Fallback, /1\.4 × 10<sup>30<\/sup>/);
assert.match(j1912Fallback, /237(?:\.0)? pc/);
const v341LumHtml = formatXrayLum(v341Xray);
assert.match(v341LumHtml, /7\.9 × 10<sup>32<\/sup>/);
assert.match(v341LumHtml, /log₁₀ 32\.9/);
const unnormFallback = formatXrayLum({ original_value: '1.4', original_unit: '10^30 erg s-1', censoring: 'none' });
assert.match(unnormFallback, /1\.4 10\^30 erg s⁻¹/);

// A10-01 & A10-02: No raw enum leakage for subclass status or X-ray spectral models
assert.equal(formatSubclassStatus('non_magnetic_cv'), 'Non-magnetic CV');
const ixVelSys = index.systems.find((s) => s.source_name === 'IX Vel');
const qsVirSys = index.systems.find((s) => s.source_name === 'QS Vir');
const ixTags = classTagsHtml(ixVelSys);
assert.match(ixTags, /Non-magnetic CV/);
assert.doesNotMatch(ixTags, /non_magnetic_cv/);
const arScoSys = index.systems.find((s) => s.source_name === 'AR Sco');
const arScoXrayHtml = renderXrayTable(byToken.get(arScoSys.token).xray, {}, {});
assert.doesNotMatch(arScoXrayHtml, /power_law/);

// A01-01, A01-02, A10-03, N06: Polarization waveband, %, uncertainties, bands, and clean enums
const arScoPolRows = byToken.get(arScoSys.token).polarization;
const arScoM07050 = arScoPolRows.find((r) => r.record_id === 'M07050');
assert.equal(arScoM07050.observable, 'polarization_context');
assert.equal(arScoM07050.availability, 'text_only');
assert.equal(arScoM07050.waveband, 'optical');
assert.ok(!arScoM07050.limit_value);
const arScoPolHtml = renderPolTable(arScoPolRows, {}, {});
assert.match(arScoPolHtml, /Optical/);
assert.match(arScoPolHtml, /Radio/);
assert.match(arScoPolHtml, /40\.00%/);
assert.match(arScoPolHtml, /&lt; 1\.00%/);
assert.match(arScoPolHtml, /a few percent at most/);
assert.doesNotMatch(arScoPolHtml, /&lt; 3\.00%/);
assert.match(arScoPolHtml, /0 to approximately -30; strongest near orbital phase 0\.8 \(%\)/);
assert.doesNotMatch(arScoPolHtml, /signed_as_reported/);
assert.doesNotMatch(arScoPolHtml, />unspecified</i);
const twoEndPolHtml = renderPolTable([{
  record_id: 'TEST_POL_BAND',
  observable: 'polarization_fraction',
  polarization_component: 'circular',
  stokes_or_correlation: 'V',
  censoring: 'none',
  value: '0.12',
  error_minus: '0.02',
  error_plus: '0.02',
  unit: '1',
  frequency_low_ghz: '4.5',
  frequency_high_ghz: '6.5',
  sign_representation: 'signed_as_reported',
  reference_keys: 'Test+26',
}], {}, {});
assert.match(twoEndPolHtml, /12\.00% ± 2\.00/);
assert.match(twoEndPolHtml, /4\.50–6\.50 GHz/);
assert.match(twoEndPolHtml, /Signed/);

// A04-02: GLEAM-X defaults to showing all radio records so pulse detection is visible
const gleamSys = index.systems.find((s) => s.source_name === 'GLEAM-X J0704-37');
assert.equal(shouldDefaultShowAllRadio(byToken.get(gleamSys.token).radio), true);
assert.equal(shouldDefaultShowAllRadio(byToken.get(qsVirSys.token).radio), false);

// A13-05 & A13-06: Deduplicate identical DOI/bibcode refs and disambiguate colliding short citations
const her1Sys = index.systems.find((s) => s.source_name === 'Her 1');
const her1Ev = JSON.parse(fs.readFileSync(path.join(root, 'data/gaia-dr4/sources', her1Sys.token + '.json'), 'utf8'));
const her1Grouped = groupReferences(her1Ev.evidence.references, {}, index.references);
const barrett20Groups = her1Grouped.filter((g) => g.keys.some((k) => k.startsWith('Barrett+20')));
assert.equal(barrett20Groups.length, 1);
assert.deepEqual(barrett20Groups[0].keys.sort(), ['Barrett+20', 'Barrett+20_Her1']);
const j1912Ev = JSON.parse(fs.readFileSync(path.join(root, 'data/gaia-dr4/sources', j1912Sys.token + '.json'), 'utf8'));
const j1912Grouped = groupReferences(j1912Ev.evidence.references, {}, index.references);
const pelisoliGroups = j1912Grouped.filter((g) => g.shortCitation === 'Pelisoli et al. (2023)');
assert.equal(pelisoliGroups.length, 2);
assert.notEqual(pelisoliGroups[0].disambiguator, pelisoliGroups[1].disambiguator);

const { limitMarker, PRESETS, scatterShapeMarkup } = await import('../assets/js/figures.js');
assert.match(scatterShapeMarkup('magnetic_cv', 'var(--c-mcv)', 'var(--c-mcv)'), /^<circle /);
assert.match(scatterShapeMarkup('cataclysmic_variable', 'var(--c-cv)', 'var(--c-cv)'), /^<rect /);
assert.match(scatterShapeMarkup('white_dwarf_pulsar', 'var(--c-wdp)', 'var(--c-wdp)'), /^<polygon /);
assert.match(scatterShapeMarkup('long_period_radio_transient', 'var(--c-lpt)', 'var(--c-lpt)'), /^<polygon /);

// A09-01: Verify figures.js binds both skyObj and cmdObj on init and checks [data-source] before marking bound
const figuresSrc = fs.readFileSync(path.join(root, 'assets/js/figures.js'), 'utf8');
assert.match(figuresSrc, /bindSvgObject\(skyObj\);\s*bindSvgObject\(cmdObj\);/);
assert.match(figuresSrc, /const targets = doc\.querySelectorAll\('\[data-source\]'\);\s*if \(!targets\.length\) return;/);

for (const [x, y, axes] of [[false, false, ''], [true, false, 'x'], [false, true, 'y'], [true, true, 'xy']]) {
  const marker = limitMarker(x, y);
  assert.equal(marker.axes, axes);
  assert.equal(marker.path.includes('H-11'), x);
  assert.equal(marker.path.includes('V11'), y);
}
const luminosityPoint = PRESETS['lrad-lx'].getPoint({
  radioSummary: {repLnu: 1e19, repLnuIsUL: false},
  xraySummary: {repLx: 1e30, repLxIsUL: true},
});
assert.ok(luminosityPoint.xUL && !luminosityPoint.yUL);

// Check provenance against the full source bundles behind each plotted luminosity, plus A12-01 & A19-01 & Batch 2 policy checks.
const { loadCatalog } = await import('../assets/js/data.js');
const nativeFetch = globalThis.fetch;
try {
  globalThis.fetch = async (file) => {
    assert.notEqual(file, 'assets/catalog.json', 'Startup must not fetch legacy assets/catalog.json');
    return { ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, file))) };
  };
  const catalog = await loadCatalog();
  const { parseBackground, backgroundMarkup, LAYERS } = await import('../assets/js/figure9.js');
  const bg = parseBackground(fs.readFileSync(path.join(root, 'data/figure9_background.csv'), 'utf8'));
  assert.throws(()=>parseBackground(''));
  assert.equal(bg.length, 1704);
  assert.deepEqual(['x','y','xy'].map(limit=>bg.filter(p=>p.limit===limit).length),[14,7,1]);
  assert.deepEqual(Object.fromEntries(Object.keys(LAYERS).map(k => [k,bg.filter(p => p.group === k).length])),
    {stars:1222, pulsars:51, bh:333, ns:40, amxp:38, magnetars:11, lpt:9});
  const noLimits = bg.filter(p => !p.limit);
  assert.equal(noLimits.length, 1682);
  assert.equal(bg.filter(p => p.limit === 'xy').length, 1);
  assert.equal(bg.find(p => p.name === 'ASKAP J1832-0911' && !p.limit).pseudo, 2246.76);
  assert.ok(Math.abs(bg[0].pseudo - 0.22973255236488435 / (4*Math.PI)) < 1e-12);
  assert.throws(() => parseBackground('header\nstars,invalid,0,1e30,'));
  const bgMarkup = rows => backgroundMarkup(rows,Math.log10,Math.log10,false);
  assert.equal(bgMarkup([]),'');
  const full = bgMarkup(bg);
  assert.equal((full.match(/data-bg-index=/g) || []).length, bg.length);
  assert.match(full, /stroke-dasharray/);
  assert.doesNotMatch(bgMarkup(noLimits), /stroke-dasharray/);

  // Zoom about an off-center WD, pan in screen fractions, and bound the view.
  const { ridderFluxes, luminosityPairs, projectPairs, pairsCSV, zoomView, panView, logTicks } = await import('../assets/js/luminosity.js');
  const home = {k:1,x:0,y:0};
  const zoom = zoomView(home,4,.25,.75);
  assert.equal(zoom.x+.25/zoom.k,.25);
  assert.equal(zoom.y+.75/zoom.k,.75);
  assert.deepEqual(panView(zoom,.25,-.25),{k:4,x:.125,y:.625});
  assert.deepEqual(panView(zoom,5,-5),{k:4,x:0,y:.75});
  assert.deepEqual(zoomView(zoom,.1),home);
  assert.equal(zoomView(zoom,100).k,64);
  for (const width of [185,254,927]) {
    for (const span of [10,2.4,1.1,.6,.45,.15625,.0375]) {
      const ticks = logTicks(-3.15,-3.15+span,width);
      assert.ok(ticks.length>=2 && ticks.every(({pos},i)=>pos>=-3.15 && pos<=-3.15+span && (!i || pos>ticks[i-1].pos)));
    }
  }
  const cropped = backgroundMarkup(bg,Math.log10,Math.log10,false,{left:-1,right:1,top:31,bottom:33});
  const visible = bg.flatMap(({pseudo,lx},i)=>pseudo>=.1 && pseudo<=10 && lx>=1e31 && lx<=1e33 ? [i] : []);
  assert.deepEqual(Array.from(cropped.matchAll(/data-bg-index="(\d+)"/g),m=>Number(m[1])),visible);

  // Paired comparison uses actual record IDs, with separate choices for reference distances and windows.
  const fluxIndex = ridderFluxes(fs.readFileSync(path.join(root, 'data/gaia-dr4/xray_fluxes.csv'), 'utf8'));
  assert.throws(()=>ridderFluxes(''));
  assert.equal(fluxIndex.size,41);
  const pairs = luminosityPairs(catalog.systems, fluxIndex);
  const native = projectPairs(pairs).points;
  assert.equal(native.length, 61);
  assert.equal(new Set(native.map(p => p.sys.source_id)).size, 51);
  assert.ok(native.every(p => !p.reference && !p.window && p.lnu === p.native && p.lx > 0));
  const cv = projectPairs(pairs, {sample:'ridder'}).points;
  assert.equal(cv.length, 50);
  assert.equal(new Set(cv.map(p => p.sys.source_id)).size, 40);
  assert.equal(new Set(cv.map(p => p.xray.measurement_id)).size, 41);
  assert.equal(cv.filter(p => p.xUL).length, 7);
  for (const p of cv) {
    assert.equal(p.sys.source_id, p.xray.source_id);
    assert.equal(p.xray.band, '0.1-10');
    assert.equal(p.xray.ridder_table, p.radio.ridder_table);
    assert.ok([0,1].includes(p.radio.ridder_row - p.xray.ridder_row));
    assert.ok(Math.abs(p.lx / (4*Math.PI*(p.distance*3.085677581491367e18)**2*p.xray.value) - 1) < 1e-12);
    assert.ok(Math.abs(p.pseudo / ((p.radio.flux_value_ujy || p.radio.flux_limit_ujy)*p.distance**2*1e-9) - 1) < 1e-8);
  }
  assert.deepEqual(cv.filter(p => p.sys.source_name === 'AR UMa').map(p => p.xray.measurement_id), ['M01462','M01464']);
  assert.equal(Number(cv.find(p => p.radio.radio_record_id === 'R0061').radio.flux_value_ujy), 82);
  const scaled = projectPairs(pairs, {sample:'ridder',alpha:-1});
  assert.equal(scaled.skipped, 13);
  assert.equal(scaled.points.length, 37);
  assert.ok(scaled.points.every(p => Math.abs(p.lnu/p.native - p.freq/1.4) < 1e-12));
  const extended = projectPairs(pairs, {ref:true,burst:true}).points;
  assert.equal(extended.length, 65);
  assert.equal(new Set(extended.map(p=>p.key)).size,65);
  assert.equal(projectPairs(pairs,{limits:false}).points.length,52);
  // Recompute from the original flux or distance normalization in the full CSV.
  const [xNames,...xRows] = csvRows(fs.readFileSync(path.join(root,'data/gaia-dr4/xray_luminosities.csv'),'utf8'));
  const originalXray = new Map(xRows.map(row=>[row[xNames.indexOf('measurement_id')],
    Object.fromEntries(xNames.map((name,i)=>[name,row[i]]))]));
  for (const p of extended) {
    const r = p.radio, x = p.ridder ? p.xray : originalXray.get(p.xray.measurement_id);
    assert.equal(p.sys.source_id,r.source_id);
    assert.equal(p.sys.source_id,x.source_id);
    const ujy = p.range ? Math.sqrt(r.flux_range_low_ujy*r.flux_range_high_ujy)
      : Number(p.xUL ? r.flux_limit_ujy : r.flux_value_ujy);
    assert.ok(Math.abs(p.pseudo/(ujy*p.distance**2*1e-9)-1)<1e-8,p.key);
    if (p.ridder) continue;
    const original = Number(x.value || x.limit_value || x.normalization_limit_low);
    const d0 = Number(x.original_evaluation_distance_pc || x.published_distance_pc);
    const expected = x.rescaling_method==='direct_4pi_d_squared_flux'
      ? 4*Math.PI*(p.distance*3.085677581491367e18)**2*x.flux_value_erg_cm2_s
      : original*(p.distance/d0)**2;
    assert.ok(Math.abs(p.lx/expected-1)<1e-8,p.key);
  }
  assert.deepEqual(extended.filter(p => p.reference).map(p => p.distance), [1000,3600]);
  assert.deepEqual(extended.filter(p => p.window).map(p => p.xray.measurement_id), ['M04495','M04498']);
  assert.ok(extended.filter(p => p.window).every(p => p.xUL && p.yUL && p.radio.radio_record_id === 'M04481'));
  assert.ok(projectPairs(pairs,{limits:false,ref:true,burst:true}).points.every(p => !p.xUL && !p.yUL));
  const model = projectPairs(pairs, {regime:'mean'}).points;
  assert.equal(model.length, 1);
  assert.ok(model[0].model && Math.abs(model[0].pseudo - 0.2*(model[0].distance/1000)**2) < 1e-14);
  assert.ok(native.every(p => !p.model));
  const exported = csvRows(pairsCSV(extended));
  assert.equal(exported.length, extended.length + 1);
  assert.ok(exported.every(r => r.length === exported[0].length));

  const dr4Csv = fs.readFileSync(path.join(root, 'data/gaia-dr4/systems.csv'), 'utf8');
  const [header, ...rows] = csvRows(dr4Csv);
  assert.doesNotMatch(dr4Csv, /dr3/i);
  assert.equal(catalog.systems.filter(s => s.cmd.included === 'true').length, 55);
  assert.equal(catalog.systems.filter(s => s.gaia.id).length, 58);
  assert.equal(rows.length, 59);
  assert.equal(catalog.systems.filter(s => s.gaia.match === 'reviewed').length, 4);
  assert.equal(catalog.systems.filter(s => s.gaia.parallax).length, 57);
  for (const row of rows) {
    const sys = catalog.byId.get(row[0]);
    assert.equal(row.length, header.length);
    for (const [key, value] of Object.entries(sys.gaia)) {
      assert.equal(row[header.indexOf('gaia_dr4_' + key)], value);
    }
    if (sys.gaia.id) assert.ok(sys.searchText.includes('gaia dr4 ' + sys.gaia.id));
  }
  assert.deepEqual(csvRows(selectedCSV(dr4Csv, 'source_id', subsetIds)).slice(1),
    subsetIds.map(id => rows.find(r => r[0] === id)));
  const arScoCat = catalog.byId.get(arScoSys.source_id);
  const j1448Sys = catalog.systems.find((s) => s.source_name === 'ASKAP J144834-685644');
  const arCoordsHtml = formatCoordsBar(arScoCat);
  assert.match(arCoordsHtml, /ICRS J2017\.5/);
  assert.match(arCoordsHtml, new RegExp(arScoCat.raJ2000.toFixed(4).replace('.', '\\.')));
  const j1448CoordsHtml = formatCoordsBar(j1448Sys);
  assert.match(j1448CoordsHtml, /Published radio \(epoch unspecified\)/);
  assert.doesNotMatch(j1448CoordsHtml, /J2017\.5/);

  // Batch 2 P01-P06 invariants in loaded catalog
  assert.equal(catalog.systems.filter((s) => s.distancePc !== null).length, 56);
  const j1745 = catalog.systems.find((s) => s.source_name === 'ASKAP J174508.9-505149');
  assert.ok(j1745.classes.includes('cataclysmic_variable') && j1745.classes.includes('long_period_radio_transient'));
  assert.equal(catalog.systems.filter((s) => matchesClassFilter(s, 'cataclysmic_variable')).length, 54);
  assert.equal(catalog.systems.filter((s) => matchesClassFilter(s, 'other_cv')).length, 20);
  assert.equal(catalog.systems.filter((s) => matchesClassFilter(s, 'magnetic_cv')).length, 34);
  assert.equal(matchesClassFilter(j1745, 'other_cv'), false);
  assert.equal(matchesClassFilter(j1745, 'magnetic_cv'), true);
  assert.equal(matchesClassFilter(catalog.systems.find((s) => s.source_name === 'CM Phe'), 'cataclysmic_variable'), true);
  const qsVirCat = catalog.byId.get(qsVirSys.source_id);
  assert.match(classTagsHtml(qsVirCat), /Detached PCEB/);
  assert.equal(catalog.systems.find((s) => s.source_name === 'V1323 Her').porbH, 4.84584);
  assert.ok(catalog.systems.find((s) => s.source_name === 'VV Pup').porbH > 1.6);
  assert.equal(catalog.systems.find((s) => s.source_name === 'ILT J1101+5521').precS, 7531.1699);
  assert.equal(catalog.systems.find((s) => s.source_name === 'V2400 Oph').porbH, null);
  const eqCet = catalog.systems.find((s) => s.source_name === 'EQ Cet');
  assert.equal(PRESETS['spin-orb'].getPoint(eqCet).syncInferred, true);
  assert.ok(!arScoCat.preferred_wd_polar_field_mg);
  assert.ok(!catalog.systems.find((s) => s.source_name === 'BM CrB').preferred_radio_emission_region_field_gauss);
  assert.equal(byToken.get(ixVelSys.token).radio.find((r) => r.radio_record_id === 'R0056').primary_reference_key, 'Hewitt+20');
  assert.ok(byToken.get(ixVelSys.token).supplemental_evidence.some((e) => e.url.includes('2611.07448')));
  const gleamR79 = byToken.get(gleamSys.token).radio.find((r) => r.radio_record_id === 'R0079');
  assert.equal(gleamR79.emission_category, 'pulse');
  assert.equal(gleamR79.publication_detection_status, 'detection');

  for (const sys of catalog.systems) {
    const bundle = JSON.parse(fs.readFileSync(path.join(root, 'data/gaia-dr4/sources', sys.token + '.json')));
    for (const [kind, summary, value, field] of [
      ['radio', sys.radioSummary, sys.radioSummary.repLnu, 'radio_record_id'],
      ['xray', sys.xraySummary, sys.xraySummary.repLx, 'measurement_id'],
    ]) {
      if (value === null) continue;
      assert.ok(bundle[kind].some(r => r[field] === summary.representative.id), sys.source_name + ' ' + kind);
    }
  }
  const ilt = catalog.systems.find(sys => sys.source_name === 'ILT J1101+5521');
  const point = PRESETS['lrad-lx'].getPoint(ilt);
  assert.ok(point.xUL && !point.yUL);
  const contPoint = PRESETS['lrad-lx'].getPoint(ilt, 'continuum');
  assert.equal(contPoint, null, 'ILT only has pulse radio rows, so continuum filter should return null');

  for (const [regime, standard, expanded] of [['all', 32, 34], ['continuum', 27, 28], ['pulse', 2, 4]]) {
    const count = (include) => catalog.systems.filter(s => PRESETS['lrad-lx'].getPoint(s, regime, include)).length;
    assert.equal(count(undefined), standard);
    assert.equal(count(true), expanded);
  }
  // All 5 LPTs appear on lrad-lx (including ASKAP J1448 at fiducial 1 kpc and GPM J0715 at 3.6 kpc YMW16 ref)
  const lpts = catalog.systems.filter(sys => sys.classes.includes('long_period_radio_transient') || sys.classes.includes('long_period_transient'));
  assert.equal(lpts.length, 5);
  const plottedLpts = lpts.map(sys => [sys.source_name, PRESETS['lrad-lx'].getPoint(sys, 'all', true)]).filter(([, p]) => p && p.x > 0 && p.y > 0);
  assert.equal(plottedLpts.length, 5, 'All 5 LPTs should plot on Radio Lnu vs X-ray Lx');
  const j1448Pt = PRESETS['lrad-lx'].getPoint(j1448Sys, 'all', true);
  assert.equal(j1448Pt.refDistancePc, 1000);
  assert.equal(j1448Pt.x, 3e30);
  assert.equal(j1448Pt.xUL, false);
  assert.equal(j1448Pt.yUL, false);
  assert.equal(PRESETS['dist-lrad'].getPoint(j1448Sys), null, 'Reference-distance LPT must remain excluded from adopted-distance dist-lrad');
  const gpmSys = catalog.systems.find(sys => sys.source_name === 'GPM J071507-114153');
  assert.equal(gpmSys.hasXray, true);
  assert.equal(gpmSys.distancePc, null);
  const gpmPt = PRESETS['lrad-lx'].getPoint(gpmSys, 'all', true);
  assert.equal(gpmPt.refDistancePc, 3600);
  assert.equal(gpmPt.x, 4.6e31);
  assert.equal(gpmPt.xUL, true);
  assert.equal(gpmPt.yUL, false);
  assert.ok(gpmPt.y > 2.4e22 && gpmPt.y < 2.5e22);
  assert.equal(PRESETS['lrad-lx'].getPoint(gpmSys, 'continuum', true), null, 'GPM J0715 only has pulse radio rows');
  const gpmXrayHtml = renderXrayTable(byToken.get(gpmSys.token).xray, {}, {});
  assert.match(gpmXrayHtml, /4\.6 × 10<sup>31<\/sup>/);
  assert.match(gpmXrayHtml, /3,600 pc \(published\)/);
  assert.match(gpmXrayHtml, /0\.5–10 keV/);
  assert.match(gpmXrayHtml, /EP FXT/);
  assert.match(gpmXrayHtml, /2025-04-17.*2025-04-20.*2025-04-27/);
  assert.match(gpmXrayHtml, /Absorbed power law/);

  // Standardized X-ray luminosity & flux tables across all sources (unified columns, clean bands, key-row grouping)
  const j1448XrayHtml = renderXrayTable(byToken.get(j1448Sys.token).xray, {}, {});
  assert.match(j1448XrayHtml, /<th>L_X \(erg s⁻¹\)<\/th><th>Band<\/th><th>Instrument \/ State<\/th><th>Ref<\/th>/);
  assert.match(j1448XrayHtml, /≈ 3 × 10<sup>30<\/sup>/);
  assert.match(j1448XrayHtml, /2024-07-31/);
  assert.match(j1448XrayHtml, /Unabsorbed/);
  const j1912XrayHtml = renderXrayTable(byToken.get(j1912Sys.token).xray, {}, {});
  assert.match(j1912XrayHtml, /2022-09-17\/18/);
  assert.doesNotMatch(j1912XrayHtml, /2022-09-17,\s*\/18/);
  const gleamKeyXray = selectKeyXrayRecords(byToken.get(gleamSys.token).xray, 'M04491');
  assert.equal(gleamKeyXray.length, 3, 'GLEAM-X 8 X-ray rows should collapse to 3 key observation groups by default');
  assert.ok(gleamKeyXray.some((r) => r.measurement_id === 'M04491'));
  const gleamFluxHtml = renderXrayFlux(byToken.get(gleamSys.token).xray_flux, {}, {});
  assert.match(gleamFluxHtml, /<th>F_X \(erg cm⁻² s⁻¹\)<\/th><th>Band<\/th><th>Instrument \/ State<\/th><th>Ref<\/th>/);
  assert.match(gleamFluxHtml, /Power law \(Γ=2\)/);
  assert.match(gleamFluxHtml, /Blackbody \(0\.3 keV\)/);
  const ssCygSys = catalog.systems.find((s) => s.source_name === 'SS Cyg');
  const ssCygXrayHtml = renderXrayTable(byToken.get(ssCygSys.token).xray, {}, {});
  assert.match(ssCygXrayHtml, /2–10 keV/);
  assert.match(ssCygXrayHtml, /2024 May quiescence/);
  assert.match(ssCygXrayHtml, /2024 June outburst/);
  const bundleFor = name => byToken.get(catalog.systems.find(s => s.source_name === name).token);
  for (const [name, radio, xray] of [
    ['GLEAM-X J0704-37', 1, 1], ['QS Vir', 5, 4], ['YZ Cnc', 3, 2],
    ['ASKAP J144834-685644', 6, 1], ['V1084 Her', 2, 1], ['TT Ari', 2, null], ['Z Cam', 3, 1], ['J191213.72-441045.1', 2, 5],
  ]) {
    const b = bundleFor(name);
    assert.equal(observationSummary(b.radio, 'radio').visits.size, radio, name);
    const rows = [...b.xray.filter(r => r.availability !== 'unavailable'), ...b.xray_flux];
    if (xray !== null) assert.equal(observationSummary(rows, 'xray').visits.size, xray, name);
  }
  const qs = bundleFor('QS Vir');
  const swift = observationSummary([...qs.xray, ...qs.xray_flux], 'xray');
  assert.equal([...swift.visits.values()].filter(ids => ids.includes('M06345')).length, 3);
  assert.equal(observationSummary(bundleFor('YZ Cnc').xray, 'xray').identified, 1);
  assert.equal(observationSummary(bundleFor('GLEAM-X J0704-37').xray, 'xray').identified, 0);
  assert.equal(observationSummary(bundleFor('V1084 Her').radio, 'radio').identified, 0);
  for (const b of byToken.values()) {
    const rendered = renderXrayFlux(b.xray_flux, {}, {});
    assert.equal((rendered.match(/id="science-flux-/g) || []).length, b.xray_flux.length);
  }
  assert.equal(selectKeyXrayFluxes(bundleFor('ASKAP J144834-685644').xray_flux).length, 3);
  assert.equal(selectKeyXrayFluxes(bundleFor('J191213.72-441045.1').xray_flux).length, 4);
  assert.equal(selectKeyXrayFluxes(bundleFor('V1323 Her').xray_flux).length, 2);
  assert.doesNotMatch(renderRadioTable(bundleFor('J191213.72-441045.1').radio, {}, {}), /Ridder \(2023\) \/ Notes/);
  assert.match(renderRadioTable(bundleFor('V603 Aql').radio, {}, {}), /Ridder \(2023\) \/ Notes/);
  assert.match(renderXrayTable(bundleFor('ILT J1101+5521').xray, {}, {}), /1.0–1.6.*d\/504 pc/);
  assert.match(renderXrayTable(bundleFor('SU UMa').xray, {}, {}), /260 pc.*[\s\S]*Gaia DR4/);
  assert.equal((renderXrayFlux(bundleFor('AR UMa').xray_flux, {}, {}).match(/Likely Szkody/g) || []).length, 4);
  const arScoBundle = bundleFor('AR Sco');
  const arScoXrayTable = renderXrayTable(arScoBundle.xray, {}, {});
  assert.match(arScoXrayTable, /0\.15–12 keV/);
  assert.match(arScoXrayTable, /Takata\+18_/);
  const arScoRadioTable = renderRadioTable(arScoBundle.radio, {}, {});
  assert.match(arScoRadioTable, /219\.609 GHz/);
  assert.match(arScoRadioTable, /VLA \/ FIRST/);
  assert.match(arScoRadioTable, /1\.4 GHz/);

  // Review-fix assertions: ASKAP J1745 unsigned circular polarization fraction (all 62 rows)
  const j1745Bundle = bundleFor('ASKAP J174508.9-505149');
  const roseCpRows = j1745Bundle.polarization.filter(
    (r) => r.reference_keys === 'Rose+26_data' && r.parameter === 'pulse_fractional_circular_polarization_unsigned',
  );
  assert.equal(roseCpRows.length, 62);
  for (let i = 0; i < roseCpRows.length; i += 1) {
    const html = renderPolTable([roseCpRows[i]], {}, {});
    assert.match(html, /<td>Unsigned<\/td>/, roseCpRows[i].record_id);
    assert.doesNotMatch(html, /<td>Signed<\/td>/, roseCpRows[i].record_id);
  }

  // Review-fix assertions: formatLedgerValue handles all 43 lower-limit rows cleanly
  const [mNames, ...mRows] = csvRows(fs.readFileSync(path.join(root, 'data/gaia-dr4/measurements.csv'), 'utf8'));
  const lowerRows = mRows
    .map((row) => Object.fromEntries(mNames.map((name, idx) => [name, row[idx]])))
    .filter((m) => /lower/i.test(m.limit_type || ''));
  assert.equal(lowerRows.length, 43);
  const renderedLowers = new Map();
  for (const m of lowerRows) {
    const out = formatLedgerValue(m);
    renderedLowers.set(m.measurement_id, out);
    assert.match(out, /[>≥]|>=/, `Missing comparator on ${m.measurement_id}: ${out}`);
    assert.doesNotMatch(out, /^—(?:\s|$)/, `Blank lower limit on ${m.measurement_id}: ${out}`);
  }
  assert.match(renderedLowers.get('M04763'), /\(conditional\)/);
  assert.equal(renderedLowers.get('M00192'), 'B >= 33 MG');
  assert.equal(renderedLowers.get('M01651'), 'Thomas+00 quotes lower bound M2≥0.38 Msun.');
  assert.equal(renderedLowers.get('M00957'), '≥ 35 MG');
  assert.equal(renderedLowers.get('M04762'), '> 1e12 K');
  assert.equal(renderedLowers.get('M06898'), '> 20 mJy');
  assert.equal(renderedLowers.get('M00022'), 'd > 240 pc');
  assert.equal(renderedLowers.get('M05527'), '> 3.7 dimensionless');
  assert.equal(renderedLowers.get('M06853'), '> 5400000.0 K');
  assert.equal(renderedLowers.get('M06900'), '> 2e+33 erg');

  // Review-fix assertions: GPM J0715 X-ray unretrieved notice, Barrett+17 single-channel labels, LW Cam M00783
  const gpmBundle = bundleFor('GPM J071507-114153');
  assert.match(renderXrayFlux(gpmBundle.xray_flux, {}, {}), /Full text not retrieved in 2026-12-28 audit/);
  assert.match(renderXrayTable(gpmBundle.xray, {}, {}), /Full text not retrieved in 2026-12-28 audit/);
  const uzRadioHtml = renderRadioTable(bundleFor('UZ For').radio, {}, {}, true);
  assert.match(uzRadioHtml, /LCP only · Stokes I unconfirmed/);
  const v1323RadioHtml = renderRadioTable(bundleFor('V1323 Her').radio, {}, {}, true);
  assert.match(v1323RadioHtml, /LCP only · Stokes I unconfirmed/);
  assert.match(v1323RadioHtml, /RCP only · Stokes I unconfirmed/);
  const lwRadioHtml = renderRadioTable(bundleFor('LW Cam').radio, {}, {}, true);
  assert.match(lwRadioHtml, /&lt; 140/);
  assert.match(lwRadioHtml, /4σ/);
  assert.match(lwRadioHtml, /8\.436 GHz/);

  // Second-round review assertions: Her 1 AJ 154:252 records, V1323 Her ineligible background sensitivities,
  // and 2026-12-28 audit_date propagation across all 108 unretrieved rows & non-2026-12-28 historical dates.
  const her1Bundle = bundleFor('Her 1');
  const her1RadioHtml = renderRadioTable(her1Bundle.radio, {}, {}, true);
  assert.match(her1RadioHtml, /90 ± 31 µJy/);
  assert.match(her1RadioHtml, /21\.1 GHz/);
  assert.match(her1RadioHtml, /RCP only · Stokes I unconfirmed/);
  const her1PolHtml = renderPolTable(her1Bundle.polarization, {}, {});
  assert.match(her1PolHtml, /96\.00% ± 31/);
  assert.match(her1PolHtml, /<td>RCP<\/td>/);

  for (const [bgId, val] of [['M02506', '63'], ['M02507', '33']]) {
    const bgHtml = renderRadioTable([checkedRows.get(bgId)], {}, {}, true);
    assert.match(bgHtml, new RegExp(`>${val} µJy<`));
    assert.doesNotMatch(bgHtml, /&lt;\s*(?:63|33)/);
    assert.match(bgHtml, /Background sensitivity/);
    assert.doesNotMatch(bgHtml, /<span class="sub-val">Upper limit<\/span>/);
  }

  const allMeasObjs = mRows.map((row) => Object.fromEntries(mNames.map((name, idx) => [name, row[idx]])));
  const unretMeas = allMeasObjs.filter((m) => m.verification_status === 'full_text_not_retrieved_in_audit');
  assert.equal(unretMeas.length, 108);
  for (const m of unretMeas) assert.equal(m.audit_date, '2026-12-28', m.measurement_id);

  const hsBundle = bundleFor('HS0922+1333');
  assert.match(renderXrayFlux(hsBundle.xray_flux, {}, {}), /Full text not retrieved in 2026-12-28 audit/);
  assert.doesNotMatch(renderXrayFlux(hsBundle.xray_flux, {}, {}), /Full text not retrieved in 2026-12-23 audit/);
  assert.match(renderXrayTable(hsBundle.xray, {}, {}), /Full text not retrieved in 2026-12-28 audit/);
  const ssFluxHtml = renderXrayFlux(bundleFor('SS Cyg').xray_flux, {}, {});
  assert.match(ssFluxHtml, /Full text not retrieved in 2026-12-28 audit/);
  assert.doesNotMatch(ssFluxHtml, /Full text not retrieved in 2026-09-25 audit/);
  const ssLumHtml = renderXrayTable(bundleFor('SS Cyg').xray, {}, {});
  assert.match(ssLumHtml, /Full text not retrieved in 2026-12-28 audit/);

  // Third-round review assertions: summarizeRadio ignores background-sensitivity & image-noise records
  for (const args of [
    [checkedRows.get('M02506')],
    [checkedRows.get('M02507')],
    [checkedRows.get('M02506'), checkedRows.get('M02507')],
    [checkedRows.get('M00557')],
  ]) {
    const s = summarizeRadio(args);
    assert.equal(s.hasUpperLimit, false);
    assert.equal(s.upperLimitsOnly, false);
    assert.equal(s.hasDetection, false);
    assert.equal(s.hasMarginal, false);
  }
  const v1323All = bundleFor('V1323 Her').radio.map((r) => checkedRows.get(r.radio_record_id));
  const v1323NoBg = v1323All.filter((r) => r.observable !== 'background_region_sensitivity');
  for (const subset of [v1323All, v1323NoBg]) {
    const s = summarizeRadio(subset);
    assert.equal(s.hasUpperLimit, true);
    assert.equal(s.upperLimitsOnly, false);
    assert.equal(s.hasDetection, true);
    assert.equal(s.representative.id, 'R0030');
  }
} finally {
  globalThis.fetch = nativeFetch;
}

console.log(`PASS: coords, cone search, formatting, 59 source bundles, luminosity plot, CSV export, RWDCat branding, and ${refs.filter((r) => !/^https?:/.test(r)).length} local HTML asset links verified.`);
