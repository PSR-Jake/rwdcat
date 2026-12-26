// Run with playwright-cli run-code on the local preview. Check the actual drawer, including hidden rows.
async page => {
  const errors = [];
  const counts = {sources: 0, records: 0, defaultRows: 0, toggles: 0, matched: 0, stars: 0, links: 0, ledger: 0};
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', r => { if (r.status() >= 400) errors.push(r.url()); });
  const root = new URL('./', page.url()).href;
  await page.goto(root);
  const index = await page.evaluate(async () => (await fetch('data/gaia-dr4/index.json')).json());
  for (const sys of index.systems) {
    await page.locator(`[data-open-source="${sys.source_id}"]`).click();
    const table = page.locator('#drawer-radio-wrap');
    await table.waitFor();
    const initial = await table.locator('tbody tr').count();
    const toggle = page.locator('#toggle-all-radio');
    const collapsed = await toggle.count() && /show all/i.test(await toggle.innerText());
    if (collapsed) { await toggle.click(); counts.toggles++; }
    counts.defaultRows += initial;
    const result = await page.evaluate(async ({token, refs}) => {
      const data = await (await fetch('data/gaia-dr4/sources/'+token+'.json')).json();
      const bad = [];
      let matched = 0, stars = 0, links = 0, ledger = 0;
      const rows = document.querySelectorAll('#drawer-radio-wrap tbody tr');
      if (rows.length !== data.radio.length) bad.push('record count');
      const has = (v) => v !== undefined && v !== null && v !== '';
      for (const r of data.radio) {
        const id = r.radio_record_id;
        const q = data.radio_normalized[id] || {};
        const tr = document.getElementById('science-radio-'+id);
        if (!tr || !tr.offsetHeight) { bad.push(id); continue; }
        const [flux,setup,status,ref,comparison] = [...tr.cells].map(c => c.innerText);
        const first = tr.querySelector('strong').innerText.replaceAll(',', '');
        const nums = first.match(/\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)?.map(Number) || [];
        const value = r.flux_limit_ujy || r.flux_value_ujy || q.value || q.limit_value;
        let expected;
        if (has(value)) {
          expected = [value];
          if (r.flux_uncertainty_representation === 'reported_range') expected.push(r.reported_offset_plus_ujy, r.reported_offset_minus_ujy);
          else if (r.censoring === 'none' && has(r.flux_error_minus_ujy || q.standardized_error_minus)) expected.push(r.flux_error_minus_ujy || q.standardized_error_minus);
        } else expected = [r.flux_range_low_ujy, r.range_low_error_ujy, r.flux_range_high_ujy, r.range_high_error_ujy].filter(has);
        if (JSON.stringify(nums) !== JSON.stringify(expected.map(Number))) bad.push([id,first,expected]);
        if (expected.length && (!first.includes('µJy') || first.includes('beam') !== /beam/i.test(data.image[id]?.image_unit || q.unit || ''))) bad.push([id,'unit']);
        if ((r.censoring==='upper_limit' && !/^[<≤]/.test(first)) || (r.censoring==='lower_limit' && !first.startsWith('>'))) bad.push([id,'bound']);
        for (const f of [r.frequency_low_ghz,r.frequency_high_ghz,r.frequency_ghz]) if (f && !setup.includes(String(Number(f)))) bad.push([id,'band']);
        if (!setup.includes(r.telescope) || !setup.includes(r.time_iso || r.epoch_text || '') || !status.trim()) bad.push([id,'setup']);
        for (const role of ['original','compilation']) {
          const key = r[role+'_reference_key'];
          const a = tr.querySelector('[data-ref-role="'+role+'"] a');
          if (key && (!a || a.textContent!==key || !ref.includes(role==='original'?'Original reference':'Compilation reference'))) bad.push([id,role]);
        }
        for (const a of tr.querySelectorAll('a')) {
          links++;
          if (!refs[a.textContent] || new URL(refs[a.textContent]).href !== a.href) bad.push([id,a.textContent,a.href]);
        }
        if (r.ridder_table) {
          matched++;
          stars += Number(comparison.includes('10% error floor'));
          if (!comparison.includes(r.ridder_printed_cell) || !comparison.includes(r.ridder_band_ghz.replace('-', '–')) ||
              !comparison.includes('['+r.ridder_radio_ref+'] '+r.ridder_printed_key) ||
              comparison.includes('10% error floor') !== (r.ridder_starred==='True') || status.includes('Unknown')) bad.push([id,'Ridder']);
        }
      }
      const details = [...document.querySelectorAll('#drawer-body details')].find(d => d.querySelector('summary')?.textContent.startsWith('Raw measurement ledger'));
      const byId = new Map([...details.querySelectorAll('tbody tr')].map(t => [t.cells[0].textContent,t.cells[3]]));
      for (const m of data.evidence.measurements) {
        if (!m.ridder_radio_ref && !['M03497','M06164','M06165','M06689'].includes(m.measurement_id)) continue;
        if (!byId.has(m.measurement_id)) {bad.push(["missing",m.measurement_id]);continue;}
        const anchors = [...byId.get(m.measurement_id).querySelectorAll('a')];
        if (m.reference_key.split(';').some(k => !anchors.some(a => a.textContent===k.trim() && a.href===new URL(refs[k.trim()]).href))) bad.push(m.measurement_id);
        ledger++;
      }
      return {records: rows.length, matched, stars, links, ledger, bad};
    }, {token:sys.token,refs:index.references});
    if (result.bad.length) errors.push([sys.source_name,result.bad]);
    for (const k of ['records','matched','stars','links','ledger']) counts[k] += result[k];
    if (collapsed) {
      await toggle.click();
      if (await table.locator('tbody tr').count() !== initial) errors.push(sys.source_name+' collapse');
    }
    await page.locator('#drawer-close-btn').click();
    counts.sources++;
  }
  if (errors.length || counts.sources!==59 || counts.records!==383 || counts.matched!==59 || counts.stars!==12 || counts.ledger!==63) throw Error(JSON.stringify({counts, errors}));
  return counts;
}
