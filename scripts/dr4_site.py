"""Publish DR4 tables in the lightweight JSON format consumed by RWDCat."""
import json
import re
import dr4_xray as xr
import dr4_radio

from phase_b.common import ROOT, read_csv, read_json, index
from build_phase_d import group_by, project, quantities, RADIO_FIELDS, POL_FIELDS, XRAY_FIELDS
from dr4_audit_overrides import (
    GAIA_DR4_REF,
    MASONGRAY07_REF,
    REF_LINK_URLS,
    RESTORE_V104_IDS,
    apply_measurement_overrides,
    barrett17_her1_journal_rows,
    clean_reference_row,
    ridder26_broadband_rows,
    sanitize_dr3_text,
)

OLD_GAIA = re.compile(r'(?:GaiaGSPPhot|e?dr3\b|gaia[_ -]?dr3|bailer[- ]?jones\+21|i/35[25]/)', re.I)


def website(out, web, core, cmd, coords, rekey, write, xray_inputs):
    def save(name, content):
        (out / name).write_text(json.dumps(content, ensure_ascii=False, separators=(',', ':'))+'\n')

    def current(rows):
        return [r for r in rows if not OLD_GAIA.search(json.dumps(r, ensure_ascii=False))]

    def current_measurements(rows):
        kept = []
        for r in rows:
            if r.get('measurement_id') in RESTORE_V104_IDS:
                restored = {
                    k: sanitize_dr3_text(v) if isinstance(v, str) else v
                    for k, v in r.items()
                }
                kept.append(restored)
            elif not OLD_GAIA.search(json.dumps(r, ensure_ascii=False)):
                kept.append(r)
        return kept

    def references(rows):
        # Preserve active references and rich audit metadata while stripping obsolete DR3-era URLs/clauses.
        kept = []
        for r in rows:
            if OLD_GAIA.search(r['key']):
                continue
            row = dict(r)
            clean_reference_row(row)
            kept.append(row)
        return kept

    (out / 'sources').mkdir(exist_ok=True)
    old = read_json(web / 'index.json')
    metadata = index(old['systems'], 'source_name')
    grouped = {key:group_by(read_csv(out / (filename+'.csv')), 'source_id') for key,filename in (
        ('radio','radio_luminosities'),
        ('direct','xray_direct_flux_view'), ('polarization','polarization_measurements'))}
    grouped['xray'] = group_by([{k:'' if v is None else str(v) for k,v in row.items()}
                                for row in xray_inputs], 'source_id')
    askap = index(read_csv(out / 'askap_j1448_xray_measurements.csv'), 'measurement_id')
    fluxes, luminosities = [], []
    compact = {k:[] for k in ('radio','xray','polarization')}
    systems, ledger = [], []
    distances = index(read_csv(out / 'adopted_distances.csv'), 'source_id')
    reference_rows = references(read_csv(ROOT / 'data/v1.0.4/rawdog_references.csv'))
    xr.extend_references(reference_rows)
    ref_template = dict.fromkeys(reference_rows[0], '')
    for extra_ref in (GAIA_DR4_REF, MASONGRAY07_REF):
        if not any(r['key'] == extra_ref['key'] for r in reference_rows):
            reference_rows.append({**ref_template, **extra_ref})
    for ref in reference_rows:
        xr.review_reference(ref)
        dr4_radio.review_reference(ref)
        clean_reference_row(ref)
    by_key = index(reference_rows, 'key')
    ref_ids = {r['key']:r['id'] for r in reference_rows}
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
        ev = {
            'issues': current(evidence['issues']),
            'measurements': current_measurements(evidence['measurements']),
        }
        ev['measurements'] = [m for m in ev['measurements'] if 'J2016' not in json.dumps(m)]
        if s['source_name'] == 'GPM J071507-114153':
            m_tpl = dict.fromkeys(ev['measurements'][0], '')
            gpm_rid = ref_ids['McSweeney+26_GPMJ0715']
            ev['measurements'].extend([
                {**m_tpl, 'source_id': sid, 'source_name': s['source_name'], 'measurement_id': 'M07337',
                 'parameter': 'xray_flux_upper_limit_0p5_10', 'component': 'system',
                 'value_numeric': '3.2e-14', 'value_text': '< 3.2e-14 erg cm-2 s-1 (90% CL)',
                 'unit': 'erg cm-2 s-1', 'upper_bound': '3.2e-14', 'limit_type': 'upper',
                 'uncertainty_convention': '90% confidence level upper limit',
                 'public_uncertainty_label': '90% confidence level upper limit',
                 'public_limit_label': 'Upper limit or upper bound',
                 'method': 'Einstein Probe FXT merged FXTA+FXTB (~9.5 ks across 3 obs); absorbed power law NH = 7e21 cm-2, Gamma = 1.5',
                 'assumption': 'Unabsorbed 0.5-10 keV flux limit assuming NH = 7e21 cm-2 and Gamma = 1.5',
                 'epoch_or_state': '2025-04-17 (~2.1 ks), 2025-04-20 (~5.3 ks), 2025-04-27 (~2.1 ks)',
                 'reference_key': 'McSweeney+26_GPMJ0715', 'reference_ids': gpm_rid,
                 'location': 'Methods (X-ray observations, p. 7)',
                 'verification_status': 'full_text_not_retrieved_in_audit', 'research_date': '2026-12-23',
                 'is_derived': 'no', 'source_membership': 'Member',
                 'public_property_group': 'X-ray flux or luminosity',
                 'evidence_label': 'Full text not retrieved in 2026-12-28 audit; verification limited'},
                {**m_tpl, 'source_id': sid, 'source_name': s['source_name'], 'measurement_id': 'M07338',
                 'parameter': 'xray_luminosity_upper_limit_0p5_10', 'component': 'system',
                 'value_numeric': '4.6e31', 'value_text': 'L_X < 4.6e31 (d / 3.6 kpc)^2 erg s-1',
                 'unit': 'erg s-1', 'upper_bound': '4.6e31', 'limit_type': 'upper',
                 'uncertainty_convention': '90% confidence level upper limit',
                 'public_uncertainty_label': '90% confidence level upper limit',
                 'public_limit_label': 'Upper limit or upper bound',
                 'method': 'Einstein Probe FXT upper limit scaled to YMW16 DM distance 3.6 kpc',
                 'assumption': 'Isotropic emission, unabsorbed 0.5-10 keV power law (NH = 7e21 cm-2, Gamma = 1.5) at d = 3.6 kpc',
                 'epoch_or_state': '2025-04-17 to 2025-04-27 (Einstein Probe FXT, ~9.5 ks merged)',
                 'reference_key': 'McSweeney+26_GPMJ0715', 'reference_ids': gpm_rid,
                 'location': 'Main text (p. 4) and Methods (X-ray observations, p. 7)',
                 'verification_status': 'full_text_not_retrieved_in_audit', 'research_date': '2026-12-23',
                 'is_derived': 'yes', 'derived_from': 'M07337 and M07324', 'source_membership': 'Member',
                 'public_property_group': 'X-ray flux or luminosity',
                 'evidence_label': 'Full text not retrieved in 2026-12-28 audit; verification limited'},
                {**m_tpl, 'source_id': sid, 'source_name': s['source_name'], 'measurement_id': 'M07339',
                 'parameter': 'distance_optical_keck_gaia', 'component': 'system',
                 'value_numeric': '3400', 'value_text': '3.4 +/- 1.2 kpc',
                 'unit': 'pc', 'error_minus': '1200', 'error_plus': '1200',
                 'uncertainty_convention': 'Published optical distance modulus uncertainty',
                 'public_uncertainty_label': 'Published optical distance modulus uncertainty',
                 'public_limit_label': 'No limit flag',
                 'method': 'Keck LRIS G-star Teff (5200-5800 K) + Gaia photometry converted to V with AV = 4.0 +/- 0.5',
                 'assumption': 'Main-sequence G-type companion',
                 'reference_key': 'McSweeney+26_GPMJ0715', 'reference_ids': gpm_rid,
                 'location': 'Main text (p. 2) and Methods (Distance, p. 7)',
                 'verification_status': 'full_text_not_retrieved_in_audit', 'research_date': '2026-12-23',
                 'is_derived': 'yes', 'source_membership': 'Member',
                 'public_property_group': 'Distance or parallax',
                 'evidence_label': 'Full text not retrieved in 2026-12-28 audit; verification limited'},
            ])
        if s['source_name'] in ('UZ For', 'MR Ser'):
            ev['measurements'].extend(
                ridder26_broadband_rows(s['source_name'], sid, ev['measurements'][0], ref_ids)
            )
        if s['source_name'] == 'Her 1':
            ev['measurements'].extend(
                barrett17_her1_journal_rows(sid, ev['measurements'][0], ref_ids)
            )
        if s['source_name'] == 'ASKAP J144834-685644':
            m_tpl = dict.fromkeys(ev['measurements'][0], '')
            ev['measurements'].append({
                **m_tpl, 'source_id': sid, 'source_name': s['source_name'], 'measurement_id': 'mo26-xray-1kpc',
                'parameter': 'xray_luminosity_at_1kpc', 'component': 'system',
                'value_numeric': '3e30', 'value_text': 'L_X ≈ 3e30 (d / 1 kpc)^2 erg s-1',
                'unit': 'erg s-1',
                'uncertainty_convention': 'Approximate isotropic-equivalent luminosity from XMM-Newton unabsorbed model fluxes',
                'public_uncertainty_label': 'Approximate reference normalization at 1 kpc',
                'public_limit_label': 'No limit flag',
                'method': 'XMM-Newton EPIC-pn unabsorbed model fluxes scaled as (d / 1 kpc)^2',
                'assumption': 'Fiducial distance d = 1 kpc; Table 4 flux integration band unspecified',
                'epoch_or_state': '2024-07-31 (XMM-Newton EPIC-pn, ObsID 0953011101)',
                'reference_key': 'Mo+26_ASKAPJ1448;Anumarlapudi+25',
                'reference_ids': f"{ref_ids['Mo+26_ASKAPJ1448']}; {ref_ids['Anumarlapudi+25']}",
                'location': 'Mo+26 §4.1; Anumarlapudi+25 Table 4',
                'verification_status': 'original_full_text_checked_local_pdf', 'research_date': '2026-12-23',
                'is_derived': 'yes', 'source_membership': 'Member',
                'public_property_group': 'X-ray flux or luminosity', 'evidence_label': 'Original source text checked',
            })
        assert xrays.keys() <= {m['measurement_id'] for m in ev['measurements']}
        dr4_radio.ledger(ev['measurements'], ref_ids)
        extra = xr.extend_ledger(ev['measurements'], ref_ids)
        apply_measurement_overrides(ev['measurements'], ref_ids)
        flux = list(xr.flux_rows(ev['measurements'], extra))
        lum = xr.luminosities(list(xrays.values()), ev['measurements'], extra, distances[sid])
        lum = [{k:'' if v is None else str(v) for k,v in r.items()} for r in lum]
        fluxes.extend(flux)
        luminosities.extend(lum)
        available = [r for r in lum if r['availability']=='available']
        flags = dict(has_xray_data=str(bool(flux or available)), has_xray_flux=str(bool(flux)),
                     available_xray_flux_record_count=str(len(flux)),
                     has_xray_luminosity_evidence=str(bool(available)),
                     available_xray_luminosity_record_count=str(len(available)),
                     xray_observation_group_count=str(len({r['observation_group_id'] for r in available})),
                     has_xray_luminosity_at_adopted_distance=str(any(
                         r['rescaling_status'] in ('existing_retained','recomputed','rescaled') for r in available)))
        original.update(flags)
        s.update(flags)
        keys = [r['key'] for r in references(evidence['references'])]
        for m in ev['measurements']:
            for field in ('reference_key', 'original_reference_key', 'compilation_reference_key'):
                for key in m.get(field, '').split(';'):
                    key = key.strip()
                    if key and key in by_key and key not in keys:
                        keys.append(key)
        for item in extra.values():
            if item['reference'] not in keys:
                keys.append(item['reference'])
        for row in flux:
            for key in row['reference_key'].split(';'):
                if key.strip() not in keys:
                    keys.append(key.strip())
        for radio in grouped['radio'].get(sid, []):
            for field in ('original_reference_key', 'compilation_reference_key', 'ridder_printed_key'):
                key = radio[field]
                if key and key not in keys:
                    keys.append(key)
        for pol in grouped['polarization'].get(sid, []):
            for key in pol.get('reference_keys', '').split(';'):
                key = key.strip()
                if key and key in by_key and key not in keys:
                    keys.append(key)
        ev['references'] = [by_key[k] for k in keys]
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
        for entry in bundle.get('xray_evidence', []):
            if entry['measurement_id'] in askap:
                entry['evidence_location'] = askap[entry['measurement_id']]['evidence_location']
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
        bundle.update(xray_flux=flux, xray=lum, adopted_distance=distances[sid], evidence=ev)
        dr4_radio.sync(bundle)
        save('sources/'+point['token']+'.json',bundle)
        for r in bundle['radio']:
            compact['radio'].append({**project(r,RADIO_FIELDS + ' original_reference_key compilation_reference_key related_radio_records telescope ridder_table ridder_row polarization_channel total_intensity_status quality_flags radio_note background_sensitivity_3sigma_ujy'),**quantities(r,('lnu_','nu_lnu_'))})
        for r in bundle['xray']:
            compact['xray'].append({**project(r,XRAY_FIELDS+" alternative_evaluation observation_group_id ledger_verification_status audit_access_status audit_date"),**quantities(r,('at_adopted_',))})
        compact['polarization'].extend(project(r,POL_FIELDS + ' parameter') for r in bundle['polarization'])
    for key, rows in compact.items():
        save(key+'.json',rows)
    assert xr.FLUX_REVIEW.keys() <= {r['measurement_id'] for r in fluxes}
    write('xray_fluxes.csv',fluxes)
    write('xray_luminosities.csv',luminosities)
    write('references.csv', reference_rows)
    write('measurements.csv', ledger)
    urls = read_json(ROOT / 'assets/reference_links.json')['references']
    links = {k: v for k, v in urls.items() if not OLD_GAIA.search(k)}
    for key, url in REF_LINK_URLS.items():
        links[key] = {'url': url, 'arxiv_id': links.get(key, {}).get('arxiv_id', '')}
    links[xr.MO] = {'url': xr.MO_URL}
    links.update({key: {'url': url} for key, url in xr.REFERENCE_URLS.items()})
    links.update({key: {'url': url} for key, url in dr4_radio.REFERENCE_URLS.items()})
    save('reference_links.json', dict(references=links))
    save('index.json',dict(systems=systems, references={k:v['url'] for k,v in links.items()}))
    save('coordinates.json',dict(systems=coords))
