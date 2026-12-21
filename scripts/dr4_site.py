"""Publish DR4 tables in the lightweight JSON format consumed by RWDCat."""
import json
import re

from phase_b.common import ROOT, read_csv, read_json, index
from build_phase_d import group_by, project, quantities, RADIO_FIELDS, POL_FIELDS, XRAY_FIELDS

OLD_GAIA = re.compile(r'(?:GaiaGSPPhot|e?dr3\b|gaia[_ -]?dr3|bailer[- ]?jones\+21|i/35[25]/)', re.I)


def website(out, web, core, cmd, coords, rekey, write):
    def save(name, content):
        (out / name).write_text(json.dumps(content, ensure_ascii=False, separators=(',', ':'))+'\n')

    def current(rows):
        return [r for r in rows if not OLD_GAIA.search(json.dumps(r, ensure_ascii=False))]

    def references(rows):
        # A paper may discuss an obsolete Gaia association and still supply radio data.
        return [{k: '' if OLD_GAIA.search(v) else v for k,v in r.items()}
                for r in rows if not OLD_GAIA.search(r['key'])]

    (out / 'sources').mkdir(exist_ok=True)
    old = read_json(web / 'index.json')
    metadata = index(old['systems'], 'source_name')
    grouped = {key:group_by(read_csv(out / (filename+'.csv')), 'source_id') for key,filename in (
        ('radio','radio_luminosities'), ('xray','xray_luminosities'),
        ('direct','xray_direct_flux_view'), ('polarization','polarization_measurements'))}
    compact = {k:[] for k in ('radio','xray','polarization')}
    systems, ledger = [], []
    distances = index(read_csv(out / 'adopted_distances.csv'), 'source_id')
    ref_ids = {r['key']:r['id'] for r in read_csv(ROOT / 'data/v1.0.4/rawdog_references.csv')}
    for original, point in zip(core, cmd, strict=True):
        s = {k: '' if v is None else str(v) for k,v in original.items()}
        sid = s['source_id']
        assert sid == point['source_id']
        meta = metadata[s['source_name']]
        token = meta['token']
        old_bundle = rekey(read_json(web / 'sources' / (token+'.json')))
        evidence = rekey(read_json(ROOT / 'assets/sources' / (token+'.json')))
        summary = project(evidence['summary'], '''preferred_wd_mass_msun preferred_wd_photospheric_teff_k
            preferred_companion_mass_msun preferred_companion_teff_k preferred_companion_spectral_type''')
        # Keep the observational evidence. The current Gaia fields live in the system record.
        # Preserve original astrophysical observations even if a paper mentions older astrometry.
        xrays = index(grouped['xray'].get(sid, []), 'measurement_id')
        for m in evidence['measurements']:
            mid = m['measurement_id']
            if mid not in xrays:
                continue
            x = xrays[mid]
            if mid == 'M01001':
                m['adoption_reason'] = 'Published band/model-derived luminosity.'
            if mid in ('M06336','M06339','M06342','M06345'):
                m['public_uncertainty_label'] = m['uncertainty_convention'] = x['uncertainty_convention']
            if mid in ('M01319','M06054','M06053'):
                m['reference_key'] = x['reference_keys']
                m['reference_ids'] = '; '.join(ref_ids[k] for k in m['reference_key'].split(';'))
            if mid == 'M06053':
                m.update(value_numeric=x['at_adopted_value_erg_s'], location=x['evidence_location'],
                         research_date='2026-12-12', assumption='Isotropic emission at adopted distance',
                         derived_from='M06051 and '+x['preferred_distance_measurement_id'],
                         uncertainty_convention=x['uncertainty_basis'], public_uncertainty_label=x['uncertainty_basis'])
        ev = {k:current(evidence[k]) for k in ('issues','measurements')}
        ev['measurements'] = [m for m in ev['measurements'] if 'J2016' not in json.dumps(m)]
        assert xrays.keys() <= {m['measurement_id'] for m in ev['measurements']}
        ev['references'] = references(evidence['references'])
        ev['summary'] = summary
        ledger.extend(ev['measurements'])
        s['ledger_measurement_count'] = str(len(ev['measurements']))
        original['ledger_measurement_count'] = s['ledger_measurement_count']
        refs = '; '.join(r['key'] for r in ev['references'])
        systems.append(dict(s, token=point['token'], aliases=current(meta['aliases']),
                            radio_labels=meta['radio_labels'], sky=dict(display_group=point['display_group']),
                            cmd=dict(included=point['included']), legacy_reference_keys=refs,
                            distance_display_method=s['distance_kind']))
        bundle = {k:old_bundle[k] for k in ('radio_normalized','image','publication_corrections',
                  'supplemental_evidence','xray_evidence','survey','polarization_links') if k in old_bundle}
        if 'supplemental_evidence' in bundle:
            bundle['supplemental_evidence'] = current(bundle['supplemental_evidence'])
        if 'image' in bundle and 'R0077' in bundle['image']:
            bundle['image']['R0077'] = {
                **bundle['image']['R0077'],
                'conversion_status': 'eligible',
                'flux_range_low_ujy': '2000.0',
                'flux_range_high_ujy': '15000.0',
                'conversion_method': 'unresolved_point_source_peak_numeric_equivalence',
                'resolution_note': 'Unresolved white dwarf pulsar point source in MeerKAT L-band beam; peak brightness range (2–15 mJy beam⁻¹) adopted numerically as pulse flux-density envelope.',
                'withheld_reason': '',
            }
        for key, group in grouped.items():
            bundle[key] = group.get(sid, [])
        bundle.update(adopted_distance=distances[sid], evidence=ev)
        save('sources/'+point['token']+'.json',bundle)
        for r in bundle['radio']:
            compact['radio'].append({**project(r,RADIO_FIELDS),**quantities(r,('lnu_','nu_lnu_'))})
        for r in bundle['xray']:
            compact['xray'].append({**project(r,XRAY_FIELDS),**quantities(r,('at_adopted_',))})
        compact['polarization'].extend(project(r,POL_FIELDS) for r in bundle['polarization'])
    for key, rows in compact.items():
        save(key+'.json',rows)
    refs = references(read_csv(ROOT / 'data/v1.0.4/rawdog_references.csv'))
    write('references.csv',refs)
    write('measurements.csv',ledger)
    urls = read_json(ROOT / 'assets/reference_links.json')['references']
    links = {k:v for k,v in urls.items() if not OLD_GAIA.search(k + json.dumps(v))}
    save('reference_links.json',dict(references=links))
    save('index.json',dict(systems=systems, references={k:v['url'] for k,v in links.items()}))
    save('coordinates.json',dict(systems=coords))
