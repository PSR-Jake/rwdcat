"""Build current RWDCat from a reviewed DR4 target list and non-Gaia observations."""
from collections import Counter
import argparse
import csv
import html as hmod
import io
import json
import math
import os
import re
import subprocess
from urllib.parse import urlencode

import numpy as np
from astropy import units as u
from astropy.coordinates import SkyCoord, FK5

from phase_b.common import ROOT, BASELINE, PHASE, read_csv, read_json, index
from phase_c import radio, xray
import dr4_radio
from phase_c.build import PHASE_C
from build_phase_d import direct_route
import build as plots

OUT = ROOT / 'data/gaia-dr4'
TAP = 'https://gea.esac.esa.int/tap-server/tap/sync'
MUKAI_URL = 'https://asd.gsfc.nasa.gov/Koji.Mukai/iphome/catalog/omegaomega.html'
BACKGROUND = (
    "SELECT ix, iy, COUNT(*) AS n FROM ("
    "SELECT FLOOR((bp_rp + 1.0) / 0.025) AS ix, "
    "FLOOR((phot_g_mean_mag + 5.0 * LOG10(parallax - tentative_parallax_bias) - 10.0 + 5.0) / 0.1) AS iy "
    "FROM gaiadr4.gaia_source "
    "WHERE parallax >= 9.9 AND (parallax - tentative_parallax_bias) >= 10.0 "
    "AND parallax_over_error >= 10 AND ruwe > 0 AND ruwe < 1.4 "
    "AND bp_rp IS NOT NULL AND tentative_parallax_bias IS NOT NULL "
    "AND unreliable_astrometry='false' AND unreliable_g_photometry='false' "
    "AND blended=0 "
    "AND phot_g_mean_flux_over_error >= 20 "
    "AND phot_bp_mean_flux_over_error >= 10 "
    "AND phot_rp_mean_flux_over_error >= 10 "
    "AND (phot_bp_mean_flux + phot_rp_mean_flux) / phot_g_mean_flux < 1.5 + 0.08 * POWER(bp_rp, 2) "
    "AND bp_rp >= -1.0 AND bp_rp < 4.5"
    ") AS t WHERE ix >= 0 AND ix < 220 AND iy >= 0 AND iy < 230 "
    "GROUP BY ix, iy"
)
SED = {'GLEAM-X J0704-37', 'ASKAP J174508.9-505149'}
B = PHASE / 'generated'
C = PHASE_C / 'generated'
WEB = ROOT / 'assets/phase-d-v1'


def write(name, rows):
    keys = dict.fromkeys(k for row in rows for k in row)
    with (OUT / name).open('w', newline='') as stream:
        writer = csv.DictWriter(stream, fieldnames=keys, lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def dump(name, data):
    (OUT / name).write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')


def query(sql):
    url = TAP + '?' + urlencode(dict(REQUEST='doQuery', LANG='ADQL', FORMAT='csv', MAXREC=1000000, QUERY=sql))
    raw = subprocess.check_output(['curl', '-fsS', '--retry', '2', '--max-time', '600', url], text=True)
    return list(csv.DictReader(io.StringIO(raw)))


def background(rows):
    x = np.linspace(-1, 4.5, 221)
    y = np.linspace(-5, 18, 231)
    assert len(rows) > 1000
    parsed = []
    for r in rows:
        i = int(float(r['ix']))
        j = int(float(r['iy']))
        c = int(float(r['n']))
        assert 0 <= i < 220 and 0 <= j < 230 and c > 0
        parsed.append((i, j, c))
    parsed.sort()
    out_rows = [
        dict(bp_rp_left=x[i], bp_rp_right=x[i + 1], M_G_lower=y[j], M_G_upper=y[j + 1], count=c)
        for i, j, c in parsed
    ]
    write('cmd_background_density.csv', out_rows)
    dump('background.json', dict(
        query=BACKGROUND,
        distance_limit_pc=100,
        bins=len(out_rows),
        plotted=sum(r['count'] for r in out_rows),
    ))


def refresh(targets):
    ids = [s['gaia_dr4_id'] for s in targets if s['gaia_dr4_id']]
    fields = ','.join(read_csv(OUT / 'gaia_source.csv')[0])
    rows = query(f"SELECT {fields} FROM gaiadr4.gaia_source WHERE source_id IN ({','.join(ids)})")
    assert sorted(g['source_id'] for g in rows) == sorted(ids)
    nss = query("SELECT source_id,solution_type,ra,dec,parallax,parallax_error,pmra,pmra_error,pmdec,pmdec_error,ruwe FROM gaiadr4.nss_acceleration_astro WHERE source_id=3996419759863758592")
    assert len(nss) == 1
    write('gaia_source.csv', sorted(rows, key=lambda r: r['source_id']))
    write('nss_acceleration_astro.csv', nss)


def counterpart(target, sources, nss):
    gid = target['gaia_dr4_id']
    row = dict(id=gid, match=target['match'], caution=target['caution'], nss_solution='')
    g = sources[gid].copy() if gid else dict.fromkeys(next(iter(sources.values())), '')
    del g['source_id']
    if gid:
        assert g['ref_epoch'] == '2017.5'
        if g['astrometry_origin'] == 'nss_acceleration_astro':
            assert nss['source_id'] == gid
            for k in ('parallax', 'parallax_error', 'pmra', 'pmdec', 'pmra_error', 'pmdec_error', 'ruwe'):
                assert not g[k]
                g[k] = nss[k]
            row['nss_solution'] = nss['solution_type']
        if g['astrometry_origin'] == 'nss_vim_fl':
            row['nss_solution'] = 'VIM'
        if g['ruwe'] and float(g['ruwe']) > 1.4:
            row['caution'] += ' RUWE > 1.4. Possible photocentre motion or unmodelled astrometric noise.'
        if row['nss_solution']:
            row['caution'] += ' Non-single-star solution. Linear epoch propagation is approximate.'
    row['caution'] = row['caution'].strip()
    return {**row, **g}


def posterior(p, sigma, length, size=240001):
    # Log-distance integration includes the dr/d(log r) Jacobian.
    log_r = np.linspace(0, np.log(100000.), size)
    r = np.exp(log_r)
    log_pdf = 3 * log_r - r / length - 0.5 * ((p - 1000 / r) / sigma)**2
    pdf = np.exp(log_pdf - log_pdf.max())
    cdf = np.cumsum((pdf[1:] + pdf[:-1]) / 2)
    return np.exp(np.interp([.16, .50, .84], cdf / cdf[-1], log_r[1:])).tolist()


def distance(s, g, sed):
    name = s['source_name']
    d = dict(source_id=s['source_id'], source_name=name, distance_pc=None,
             distance_lower_pc=None, distance_upper_pc=None, distance_status='withheld',
             distance_measurement_id='', distance_method='', distance_kind='',
             distance_uncertainty_representation='', distance_uncertainty_convention='',
             distance_reference_keys='', qualification=g['caution'])
    if not g['parallax']:
        return d
    assert g['unreliable_astrometry'] != 'true'
    p = float(g['parallax']) - float(g['tentative_parallax_bias'])
    sigma = float(g['parallax_error'])
    lo, med, hi = posterior(p, sigma, 1350)
    short = posterior(p, sigma, 300)[1]
    d.update(corrected_parallax_mas=p, parallax_snr=p/sigma, dr4_p16_pc=lo, dr4_p50_pc=med,
             dr4_p84_pc=hi, sensitivity_L300_median_pc=short)
    if name in SED:
        for k in ('distance_pc', 'distance_lower_pc', 'distance_upper_pc'):
            d[k] = float(sed[name][k])
        for k in ('distance_measurement_id', 'distance_method', 'distance_uncertainty_representation',
                  'distance_uncertainty_convention', 'distance_reference_keys'):
            d[k] = sed[name][k]
        d.update(distance_status='preferred', distance_kind='model_dependent')
        d['qualification'] += ' Published SED distance adopted. Weak parallax or nearby contaminant.'
    elif abs(short / med - 1) > .25:
        d['qualification'] += ' Prior-sensitive parallax. No preferred distance.'
    else:
        d.update(distance_pc=med, distance_lower_pc=lo, distance_upper_pc=hi,
                 distance_measurement_id='D:' + s['source_id'], distance_status='preferred',
                 distance_kind='geometric_posterior', distance_method='Gaia DR4 geometric posterior, EDSD L=1350 pc',
                 distance_uncertainty_representation='posterior_quantiles',
                 distance_uncertainty_convention='Median and p16/p84, formal parallax errors only',
                 distance_reference_keys='Gaia DR4')
    d['qualification'] = d['qualification'].strip()
    return d


def positions(s, g):
    if g['id']:
        s.update(ra_deg=g['ra'], dec_deg=g['dec'], coordinate_epoch='J'+g['ref_epoch'], coordinate_frame='ICRS')
    native = SkyCoord(float(s['ra_deg'])*u.deg, float(s['dec_deg'])*u.deg)
    gal = native.galactic
    base = {k: s[k] for k in ('source_id','source_name','gaia_dr4_id','classification_labels','white_dwarf_host_confidence')}
    base.update(token=plots.token(s['source_id']), display_group=plots.classification(
        dict(s, proposed_or_disputed_interpretation=''))[0])
    sky = dict(base, ra_deg=native.ra.deg, dec_deg=native.dec.deg, galactic_l_deg=gal.l.deg,
               galactic_b_deg=gal.b.deg, coordinate_frame=s['coordinate_frame'], coordinate_epoch=s['coordinate_epoch'],
               fallback_status='Gaia DR4' if g['id'] else 'literature radio position', coordinate_qualification=g['caution'])
    if g['id']:
        # Unit-sphere tangent displacement, no radial motion or NSS extrapolation.
        offset = native.spherical_offsets_by(-17.5 * float(g['pmra'] or 0)*u.mas,
                                             -17.5 * float(g['pmdec'] or 0)*u.mas)
        coord = offset.transform_to(FK5(equinox='J2000'))
        epoch = 'J2000.0' if g['pmra'] else 'J2017.5'
    else:
        coord, epoch = native, 'no astrometric reference epoch'
    table_gal = coord.galactic
    table = dict(base, ra_deg=coord.ra.deg, dec_deg=coord.dec.deg, galactic_l_deg=table_gal.l.deg,
                 galactic_b_deg=table_gal.b.deg, position_epoch=epoch, assumed_alignment=not g['id'],
                 coordinate_frame='FK5' if g['id'] else s['coordinate_frame'], qualification=g['caution'])
    return base, sky, table


def cmd_row(base, d, g):
    reason = d['qualification'] if not d['distance_pc'] else ''
    if base['source_name'] == 'ASKAP J174508.9-505149':
        reason = g['caution']
    row = dict(base, included='false' if reason else 'true', exclusion_reason=reason,
               qualifications=d['qualification'], distance_method=d['distance_method'],
               distance_pc=d['distance_pc'], distance_lower_pc=d['distance_lower_pc'],
               distance_upper_pc=d['distance_upper_pc'])
    if g['id']:
        for band in ('g','bp','rp'):
            row[band.upper()+'_observed_mag'] = float(g[f'phot_{band}_mean_mag'])
            snr = float(g[f'phot_{band}_mean_flux_over_error'])
            row[band.upper()+'_error_mag'] = 2.5 / (math.log(10) * snr)
        row['BP_RP_observed_mag'] = row['BP_observed_mag'] - row['RP_observed_mag']
        row['BP_RP_error_approx_mag'] = math.hypot(row['BP_error_mag'], row['RP_error_mag'])
    if not reason:
        mag = row['G_observed_mag']
        row.update(M_G_observed_mag=plots.absolute(mag,d['distance_pc']),
                   M_G_lower_from_distance_upper=plots.absolute(mag,d['distance_upper_pc']),
                   M_G_upper_from_distance_lower=plots.absolute(mag,d['distance_lower_pc']))
    return row


def luminosities(distances):
    # Use the reviewed flux shapes, grouping and censoring from the observation catalog.
    radios = []
    ledger = index(read_csv(BASELINE / 'rawdog_measurements.csv'), 'measurement_id')
    normalized = index(read_csv(B / 'radio_measurements.csv'), 'record_id')
    inputs = read_csv(C / 'radio_luminosities.csv')
    rows = [*dr4_radio.expanded(inputs), *dr4_radio.subsets(inputs)]
    groups = Counter(r['observation_group_id'] for r in rows)
    for row in rows:
        row['rows_per_observation_group'] = str(groups[row['observation_group_id']])
        base = {k:v for k,v in row.items() if not k.startswith(('lnu_', 'nu_lnu_'))}
        for key in ('frequency_ghz', 'flux_error_minus_ujy', 'flux_error_plus_ujy',
                    *(f'flux_{shape}_ujy' for shape in radio.SHAPES)):
            base[key] = radio.field(base[key])
        d = distances[row['source_id']]
        dr4_radio.review(base, ledger.get(base['primary_measurement_id'], {}),
                         normalized.get(base['radio_record_id'], {}))
        if base['radio_record_id'] == 'R0077':
            base.update(
                eligibility_status='eligible',
                eligibility_reason='',
                flux_range_low_ujy=2000.0,
                flux_range_high_ujy=15000.0,
                flux_origin='image_peak_point_source_interpretation',
                frequency_scaled_status='available',
                method='isotropic_equivalent_4pi_d_squared_snu',
                quality_flags='point_source_approximation; approximate_as_reported',
                recommended_group_representative='True',
            )
        if d['qualification']:
            base['quality_flags'] = '; '.join(filter(None, [base['quality_flags'], 'see_distance_qualification']))
        radios.append(radio.luminosity(base, d, 'preferred'))
    # Recompute group row counts after review() may adjust observation_group_id.
    groups = Counter(r['observation_group_id'] for r in radios)
    for r in radios:
        r['rows_per_observation_group'] = str(groups[r['observation_group_id']])

    policy = read_json(PHASE_C / 'xray_policy.json')
    xrays = xray.products(read_csv(B / 'xray_measurements.csv'), distances, ledger, policy)
    # Recover flux-based luminosities from the underlying, epoch-matched fluxes.
    flux_pairs = {'M06053':'M06051', 'M06336':'M06335', 'M06339':'M06338',
                  'M06342':'M06341', 'M06345':'M06344'}
    for row in xrays:
        mid = row['measurement_id']
        if mid in ('M01319','M06054'):
            # Search-only records have no evaluated luminosity or distance input.
            row['reference_keys'] = ';'.join(k for k in row['reference_keys'].split(';') if not k.startswith('BailerJones'))
        if mid not in flux_pairs:
            continue
        flux = ledger[flux_pairs[mid]]
        assert flux['source_id'] == row['source_id'] and flux['unit'] in ('erg cm-2 s-1','erg s-1 cm-2')
        if mid == 'M06053':
            for key in list(row):
                if key.startswith(('original_', 'existing_distance_input_')):
                    row[key] = ''
            row.update(value='', original_epoch_or_state=flux['epoch_or_state'],
                       uncertainty_basis='Flux-only errors and distance-only endpoints reported separately',
                       reference_keys=flux['reference_key'], evidence_location=flux['location'],
                       review_note='Illustrative bolometric calculation. Absorption convention unknown.',
                       uncertainty_convention=flux['uncertainty_convention'])
        else:
            assert flux['epoch_or_state'] == row['original_epoch_or_state'] and flux['component'] == row['component']
            row.update(uncertainty_convention='90% confidence limits on published luminosity',
                       uncertainty_basis='90% confidence limits', spectral_model='absorbed power law')
        row.update(distance_role='preferred', related_flux_measurement_id=flux['measurement_id'],
                   input_flux_measurement_id=flux['measurement_id'], rescaling_status='recomputed',
                   rescaling_method='direct_4pi_d_squared_flux', withheld_reason='',
                   flux_value_erg_cm2_s=flux['value_numeric'], flux_uncertainty_convention=flux['uncertainty_convention'],
                   uncertainty_status='separate_flux_and_distance_only')
        for distance_key, key in [('preferred_distance_pc','at_adopted_value_erg_s'),
                                  ('distance_lower_pc','value_distance_only_lower_erg_s'),
                                  ('distance_upper_pc','value_distance_only_upper_erg_s')]:
            row[key] = 4 * math.pi * (row[distance_key] * radio.PC_CM)**2 * float(flux['value_numeric'])
        for side in ('minus','plus'):
            row[f'flux_only_error_{side}_erg_s'] = row['at_adopted_value_erg_s'] * float(flux['error_'+side]) / float(flux['value_numeric'])
    # Append audited reference-normalized X-ray records for distance-less LPTs.
    template = dict.fromkeys(xrays[0], '')
    gpm_old_sid = next(k for k, v in distances.items() if v['source_name'] == 'GPM J071507-114153')
    askap1448_old_sid = next(k for k, v in distances.items() if v['source_name'] == 'ASKAP J144834-685644')
    xrays.append({
        **template,
        'source_id': gpm_old_sid,
        'measurement_id': 'M07338',
        'parameter': 'xray_luminosity_upper_limit_0p5_10',
        'component': 'system',
        'original_value': '4.6e31',
        'original_unit': 'erg s-1',
        'original_upper_bound': '4.6e31',
        'original_limit_type': 'upper',
        'original_text': 'L_X < 4.6e31 (d / 3.6 kpc)^2 erg s-1',
        'uncertainty_convention': '90% confidence level upper limit',
        'reference_keys': 'McSweeney+26_GPMJ0715',
        'evidence_location': 'Main text (p. 4) and Methods (X-ray observations, p. 7)',
        'original_method': 'Einstein Probe FXT (merged FXTA + FXTB across three observations totaling ~9.5 ks); absorbed power law NH = 7e21 cm-2, Gamma = 1.5',
        'original_assumption': 'Unabsorbed 0.5-10 keV flux upper limit < 3.2e-14 erg cm-2 s-1 (90% CL) evaluated at YMW16 DM distance 3.6 kpc',
        'original_epoch_or_state': '2025-04-17, 2025-04-20, 2025-04-27 (Einstein Probe FXT, ~9.5 ks merged)',
        'time_original_text': '2025-04-17 to 2025-04-27',
        'record_kind': 'luminosity',
        'availability': 'available',
        'original_representation': 'linear',
        'unit': 'erg s-1',
        'limit_value': 4.6e31,
        'censoring': 'upper_limit',
        'uncertainty_representation': 'upper_limit',
        'uncertainty_basis': '90% confidence level',
        'confidence_percent': '90',
        'energy_type': 'band',
        'energy_low_kev': '0.5',
        'energy_high_kev': '10',
        'spectral_model': 'absorbed power law',
        'absorption_convention': 'unabsorbed',
        'distance_role': 'reference_normalization_only',
        'published_distance_pc': '3600',
        'normalization_distance_pc': '3600',
        'normalization_exponent': '2',
        'normalization_limit_value': 4.6e31,
        'derivation_route': 'published_flux_limit_at_ymw16_distance',
        'input_flux_measurement_id': 'M07337',
        'review_note': 'Einstein Probe FXT non-detection (90% CL); luminosity evaluated at YMW16 DM distance 3.6 kpc (consistent with optical 3.4 +/- 1.2 kpc).',
        'product_id': 'XRAY:M07338',
        'observation_group_id': 'XOBS:GPMJ0715/McSweeney+26/2025-04-EP-FXT',
        'rescaling_status': 'withheld',
        'withheld_reason': 'no_adopted_distance',
        'related_flux_measurement_id': 'M07337',
        'uncertainty_status': 'not_evaluated',
    })
    xrays.append({
        **template,
        'source_id': askap1448_old_sid,
        'measurement_id': 'mo26-xray-1kpc',
        'parameter': 'xray_luminosity_at_1kpc',
        'component': 'system',
        'original_value': '3e30',
        'original_unit': 'erg s-1',
        'original_text': 'L_X ≈ 3e30 (d / 1 kpc)^2 erg s-1',
        'uncertainty_convention': 'Approximate isotropic-equivalent luminosity from XMM-Newton EPIC-pn Table 4 unabsorbed model fluxes',
        'reference_keys': 'Mo+26_ASKAPJ1448;Anumarlapudi+25',
        'evidence_location': 'Mo+26 §4.1; Anumarlapudi+25 Table 4',
        'original_method': 'XMM-Newton EPIC-pn (ObsID 0953011101, 9.7 ks net exposure); unabsorbed spectral model fluxes scaled to fiducial 1 kpc',
        'original_assumption': 'Isotropic emission at fiducial distance d = 1 kpc; Table 4 flux integration band unspecified (0.2-12 keV EPIC-pn detection)',
        'original_epoch_or_state': '2024-07-31 (XMM-Newton EPIC-pn, ObsID 0953011101)',
        'time_original_text': '2024-07-31',
        'time_iso': '2024-07-31',
        'record_kind': 'luminosity',
        'availability': 'available',
        'original_representation': 'linear',
        'unit': 'erg s-1',
        'value': 3e30,
        'censoring': 'none',
        'approximate': 'true',
        'energy_type': 'unspecified',
        'absorption_convention': 'unabsorbed',
        'distance_role': 'reference_normalization_only',
        'published_distance_pc': '1000',
        'normalization_distance_pc': '1000',
        'normalization_exponent': '2',
        'normalization_value': 3e30,
        'derivation_route': 'published_reference_normalization',
        'review_note': 'Published 1 kpc reference normalization from XMM-Newton unabsorbed model fluxes; source has no Gaia parallax.',
        'product_id': 'XRAY:mo26-xray-1kpc',
        'observation_group_id': 'XOBS:ASKAPJ1448/Mo+26/2024-07-31-XMM',
        'rescaling_status': 'withheld',
        'withheld_reason': 'no_adopted_distance',
        'uncertainty_status': 'not_evaluated',
    })
    direct = [direct_route(r) for r in xray.direct_flux_routes(xrays, ledger, distances)]
    return radios, xrays, direct


def build():
    targets = index(read_csv(OUT / 'targets.csv'), 'source_name')
    sources = index(read_csv(OUT / 'gaia_source.csv'), 'source_id')
    assert set(sources) == {t['gaia_dr4_id'] for t in targets.values() if t['gaia_dr4_id']}
    nss, = read_csv(OUT / 'nss_acceleration_astro.csv')
    sed = index([d for d in read_csv(C / 'adopted_distances.csv') if d['source_name'] in SED], 'source_name')
    core = read_csv(C / 'rawdog_systems_core.csv')
    distances, gaia, keys = {}, {}, {}
    sky, cmd, coords = [], [], []
    for s in core:
        old = s['source_id']
        g = counterpart(targets[s['source_name']], sources, nss)
        sid = 'gaia-dr4:' + g['id'] if g['id'] else 'name:askap-j144834-685644'
        keys[old] = sid
        gaia[sid] = g
        del s['gaia_dr3_id']
        s.update(source_id=sid, **{'gaia_dr4_'+k:v for k,v in g.items()})
        d = distances[old] = distance(s,g,sed)
        s.update(preferred_distance_pc=d['distance_pc'], distance_qualification=d['qualification'],
                 **{k:v for k,v in d.items() if k.startswith('distance_') and k!='distance_pc'})
        base, native, table = positions(s,g)
        sky.append(native)
        coords.append(table)
        cmd.append(cmd_row(base,d,g))
    assert len(keys) == len(gaia) == len(core) == len(targets) == 59
    radios, xrays, direct = luminosities(distances)
    # Re-key all linked observation identifiers, including compound group keys.
    pattern = re.compile('|'.join(map(re.escape, keys)))

    def rekey(obj):
        return json.loads(pattern.sub(lambda m: keys[m[0]], json.dumps(obj, ensure_ascii=False)))

    radios, xrays, direct = rekey([radios, xrays, direct])
    pol = rekey(read_csv(B / 'polarization_measurements.csv'))
    for row in pol:
        dr4_radio.correct_epoch_and_band(row)
    pol = dr4_radio.review_polarization(
        pol,
        rekey(index(read_csv(BASELINE / 'rawdog_measurements.csv'), 'measurement_id')),
        rekey(distances),
    )
    DR4_ADDED_RADIO_OBS_IDS = {
        'M03709', 'marsh16-first-1p4ghz',
        'M07340', 'M07341', 'M07342',
        'M07352', 'M07353', 'M07354',
    }
    for s in core:
        sid = s['source_id']
        added_obs = {
            r['observation_id']
            for r in radios
            if r['source_id'] == sid and r['observation_id'] in DR4_ADDED_RADIO_OBS_IDS
        }
        if added_obs:
            base_count = int(s['recorded_radio_observation_count']) if s.get('recorded_radio_observation_count') else 0
            s['recorded_radio_observation_count'] = str(base_count + len(added_obs))
        eligible = [r for r in radios if r['source_id']==sid and r['eligibility_status']=='eligible']
        s.update(eligible_radio_group_count=str(len({r['observation_group_id'] for r in eligible})),
                 eligible_radio_luminosity_record_count=str(len(eligible)),
                 recommended_radio_representative_count=str(sum(
                     r['recommended_group_representative'] in (True, 'True') for r in eligible
                 )),
                 polarization_record_count=str(sum(r['source_id'] == sid for r in pol)),
                 has_radio_upper_limit=any(r['source_id'] == sid and r['censoring'] == 'upper_limit' for r in radios),
                 has_eligible_radio_upper_limit=any(r['censoring'] == 'upper_limit' for r in eligible),
                 has_absolute_radio_luminosity=any(r['distance_role']=='preferred' for r in eligible),
                 has_reference_normalized_radio_luminosity=any(r['normalization_distance_pc'] for r in eligible))
    write('adopted_distances.csv',list(distances.values()))
    write('table_coordinates.csv',coords)
    write('sky_plot_input.csv',sky)
    write('cmd_plot_input.csv',cmd)
    write('radio_luminosities.csv',radios)
    write('radio_analysis_sample.csv',[r for r in radios if r['recommended_group_representative']=='True'])
    write('xray_direct_flux_view.csv',direct)
    write('polarization_measurements.csv',pol)
    askap_xray = rekey(read_csv(WEB / 'askap_j1448_xray_measurements.csv'))
    for row in askap_xray:
        if row['measurement_id'] == 'mo26-xray-1kpc':
            row['evidence_location'] = 'Published discussion at 1 kpc (doi:10.1093/mnras/stag2088)'
    write('askap_j1448_xray_measurements.csv', askap_xray)
    from dr4_site import website
    website(OUT, WEB, core, cmd, coords, rekey, write, xrays)
    write('systems.csv',core)
    # Stable export metadata for repeated builds from the same release inputs.
    os.environ.setdefault('SOURCE_DATE_EPOCH', '1797033600')
    plots.plt.rcParams['svg.hashsalt'] = 'rwdcat-dr4'
    plots.DATA = OUT
    plots.FIG = ROOT / 'figures/gaia-dr4'
    plots.plots(sky,cmd,host_only=True,dr4=True)
    print('Adopted:',sum(bool(d['distance_pc']) for d in distances.values()),
          'CMD:',sum(r['included']=='true' for r in cmd))


def mukai():
    raw = subprocess.check_output(['curl', '-fsSL', '--retry', '2', '--max-time', '60', MUKAI_URL])
    text = raw.decode('latin1')
    norm = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())
    idx = read_json(OUT / 'index.json')['systems']
    rwd_names = set()
    for s in idx:
        rwd_names.add(norm(s['source_name']))
        for alias in s.get('aliases') or []:
            rwd_names.add(norm(alias))
    systems = []
    for table in re.findall(r'<TABLE.*?</TABLE>', text, re.S | re.I):
        rows = re.findall(r'<TR.*?</TR>', table, re.S | re.I)
        if len(rows) <= 10:
            continue
        for r in rows[1:]:
            cells = [
                hmod.unescape(re.sub(r'<.*?>', '', c)).strip().replace('\xa0', '')
                for c in re.findall(r'<T[HD][^>]*>(.*?)</T[HD]>', r, re.S | re.I)
            ]
            if len(cells) < 5:
                continue
            name, porb, pspin = cells[1], float(cells[3]), float(cells[4])
            assert porb > 0 and pspin > 0, (name, porb, pspin)
            systems.append(dict(
                name=name,
                porb_h=porb,
                pspin_s=pspin,
                in_rwdcat=norm(name) in rwd_names,
            ))
        break
    assert len(systems) >= 60, len(systems)
    overlaps = {s['name'] for s in systems if s['in_rwdcat']}
    assert {'AE Aqr', 'V1323 Her', 'V2400 Oph'} <= overlaps, overlaps
    bg_count = sum(not s['in_rwdcat'] for s in systems)
    assert bg_count == 61, (len(systems), bg_count, overlaps)
    dump('mukai_ips.json', dict(
        source="Koji Mukai's Intermediate Polar Home Page (NASA GSFC) — IPs by Orbit/Spin Ratio",
        url=MUKAI_URL,
        fetched_date='2026-12-19',
        count=len(systems),
        background_count=bg_count,
        systems=systems,
    ))
    print(f'Mukai IPs: {len(systems)} total, {bg_count} background (overlapping RWDCat: {sorted(overlaps)})')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--refresh', action='store_true', help='refresh selected DR4 records via ESA TAP')
    parser.add_argument('--background', action='store_true', help='re-query the DR4 field-star sample')
    parser.add_argument('--mukai', action='store_true', help='refresh Koji Mukai confirmed IP background table')
    args = parser.parse_args()
    if args.refresh:
        refresh(read_csv(OUT / 'targets.csv'))
    if args.background:
        background(query(BACKGROUND))
    if args.mukai:
        mukai()
        if not (args.refresh or args.background):
            raise SystemExit(0)
    build()
