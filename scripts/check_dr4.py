"""Independent checks of joins, numerical conventions, and interactive figure membership."""
import csv
from math import isclose, log10, pi
from pathlib import Path
from xml.etree import ElementTree

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'data/gaia-dr4'


def read(name):
    with (OUT / (name+'.csv')).open(newline='') as f:
        return list(csv.DictReader(f))


def check(value, expected, tol=1e-10):
    assert isclose(float(value), expected, rel_tol=tol, abs_tol=1e-12), (value,expected)


for path in OUT.rglob('*'):
    if path.is_file():
        assert 'dr3' not in path.read_text().lower(), path
refs = {r['key'] for r in read('references')}
for table in ('measurements','radio_luminosities','xray_luminosities','polarization_measurements'):
    for row in read(table):
        keys = row.get('reference_keys',row.get('reference_key',''))
        assert {k.strip() for k in keys.split(';') if k.strip()} <= refs, keys
systems = {s['source_id']:s for s in read('systems')}
distances = {d['source_id']:d for d in read('adopted_distances')}
assert len(systems) == 59 and systems.keys() == distances.keys()
assert len([s for s in systems if s.startswith('gaia-dr4:')]) == 58
for sid,s in systems.items():
    d = distances[sid]
    assert d['distance_pc'] == s['preferred_distance_pc']
    if not s['gaia_dr4_id']:
        assert not d['distance_pc']
        continue
    assert sid == 'gaia-dr4:' + s['gaia_dr4_id'] and s['coordinate_epoch'] == 'J2017.5'
    for k in ('ra','dec'):
        assert s[k+'_deg'] == s['gaia_dr4_'+k]
    if not s['gaia_dr4_parallax']:
        assert not d['distance_pc']
        continue
    p = float(s['gaia_dr4_parallax']) - float(s['gaia_dr4_tentative_parallax_bias'])
    check(d['corrected_parallax_mas'],p)
    sigma = float(s['gaia_dr4_parallax_error'])
    # Independent midpoint quadrature in linear distance, centred on the likelihood.
    r0 = 1000/p
    edge = np.linspace(max(1,r0*(1-15*sigma/p)), 100000 if p/sigma < 10 else r0*(1+35*sigma/p), 300001)
    r = (edge[:-1]+edge[1:])/2
    cdf = np.cumsum(r**2 * np.exp(-r/1350 - 0.5*((p-1000/r)/sigma)**2))
    for percentile in (16,50,84):
        check(d[f'dr4_p{percentile}_pc'],np.interp(percentile*.01*cdf[-1],cdf,edge[1:]),3e-5)
    if d['distance_kind']=='geometric_posterior':
        check(d['distance_pc'],float(d['dr4_p50_pc']))

pc = 3.085677581491367e18
for r in read('radio_luminosities'):
    d = distances[r['source_id']]['distance_pc']
    assert r['distance_pc']==d
    if r['eligibility_status'] != 'eligible':
        assert not any(v for k,v in r.items() if k.startswith('lnu_'))
        continue
    suffix = '' if d else '_at_1kpc'
    for shape in ('value','range_low','range_high','limit'):
        f = r[f'flux_{shape}_ujy']
        if f:
            lnu = 4*pi*(pc*float(d or 1000))**2 * float(f)*1e-29
            check(r[f'lnu_{shape}{suffix}_erg_s_hz'],lnu)
            if r['frequency_ghz']:
                check(r[f'nu_lnu_{shape}{suffix}_erg_s'],lnu*1e9*float(r['frequency_ghz']))
            if not d:
                assert not r[f'lnu_{shape}_erg_s_hz']

for r in read('xray_luminosities'):
    d = distances[r['source_id']]['distance_pc']
    assert r['preferred_distance_pc']==d
    adopted = {k[11:-6]:v for k,v in r.items() if k.startswith('at_adopted_') and v}
    if r['rescaling_status'] in ('unavailable','withheld'):
        assert not adopted
        continue
    assert adopted and d
    for k,v in adopted.items():
        if r['rescaling_status']=='recomputed':
            check(v,4*pi*(pc*float(d))**2*float(r['flux_value_erg_cm2_s']))
        else:
            key = {'limit':'limit_value','model_limit_low':'limit_low','model_limit_high':'limit_high'}.get(k,k)
            if r['normalization_distance_pc']:
                key = 'normalization_'+key
            check(v,float(r[key])*(float(d)/float(r['original_evaluation_distance_pc']))**2)
for r in read('xray_direct_flux_view'):
    d = float(distances[r['source_id']]['distance_pc'])
    k = 'limit' if r['flux_limit_erg_cm2_s'] else 'value'
    check(r[k+'_erg_s'],4*pi*(pc*d)**2*float(r['flux_'+k+'_erg_cm2_s']))

used = set()
for r in read('cmd_plot_input'):
    if r['included']=='true':
        sid = r['source_id']
        used.add(sid)
        s = systems[sid]
        check(r['M_G_observed_mag'],float(s['gaia_dr4_phot_g_mean_mag'])-5*log10(float(s['preferred_distance_pc'])/10))
        check(r['BP_RP_observed_mag'],float(s['gaia_dr4_bp_rp']),1e-3)
assert len(used)==55
for name,ids in [('sky',set(systems)),('cmd',used)]:
    svg = ElementTree.parse(ROOT/'figures/gaia-dr4'/(name+'.svg'))
    assert {e.get('data-source') for e in svg.iter() if e.get('id','').startswith('point-')}==ids
print('PASS: DR4 keys, posterior quantiles, radio and X-ray evaluations, CMD and sky membership')
