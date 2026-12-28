// Pass this function to playwright-cli run-code after opening the local preview.
async page => {
  const errors = [];
  page.on('response', r => {
    if (r.status() >= 400 && r.url().startsWith(new URL('./', page.url()).href)) errors.push(r.url());
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(new URL('./', page.url()).href);
  const expectedById = await page.evaluate(async () => {
    const index = await (await fetch('data/gaia-dr4/index.json')).json();
    return Object.fromEntries(index.systems.map(s => [s.source_id, [
      Number(s.available_xray_flux_record_count), Number(s.available_xray_luminosity_record_count)
    ]]));
  });
  const ridder = { cells: 0, stars: 0 };
  const sources = page.locator('[data-open-source]');
  await sources.first().waitFor();
  const ids = await sources.evaluateAll(nodes => nodes.map(n => n.dataset.openSource));
  const count = { sources: ids.length, flags: 0, flux: 0, luminosity: 0, ledger: 0, unretrievedXrayFlux: 0, unretrievedXrayLum: 0 };
  if (new Set(ids).size !== 59) throw Error('Expected 59 distinct systems');
  for (const id of ids) {
    const button = page.locator(`[data-open-source="${id}"]`);
    const flag = await button.locator('xpath=ancestor::tr').locator('[title^="X-ray records"]').count();
    await button.click();
    await page.locator('#drawer-flux-wrap').waitFor({ timeout: 6000 });
    const toggle = page.locator('#toggle-all-xray');
    if (await toggle.count()) await toggle.click();
    const fluxToggle = page.locator('#toggle-all-flux');
    if (await fluxToggle.count()) await fluxToggle.click();
    if (await page.locator('#drawer-flux-wrap tbody tr:visible').count() !== expectedById[id][0]) errors.push([id, 'hidden flux']);
    const result = await page.locator('#drawer-body').evaluate(body => {
      const flux = [...body.querySelectorAll('#drawer-flux-wrap tbody tr')];
      const lum = [...body.querySelectorAll('#drawer-xray-wrap tbody tr')];
      const rows = [...flux, ...lum];
      const ledger = [...body.querySelectorAll('details')].find(d => d.querySelector('summary')?.textContent.startsWith('Raw measurement ledger'));
      const ledgerCount = ledger.querySelectorAll('tbody tr').length;
      const bad = rows.filter(r => !r.cells[0].innerText.includes('×') || !r.querySelector('a[href^="http"]') ||
        /NaN|undefined|Infinity/.test(r.innerText) || !r.getClientRects().length).map(r => r.id);
      const expected = (label) => Number([...body.querySelectorAll('h3,summary')].find(n =>
        n.textContent.includes(label)).textContent.match(/\((\d+)/)[1]);
      if (expected('X-ray Fluxes') !== flux.length || expected('X-ray Luminosities') !== lum.length ||
          expected('Raw measurement ledger') !== ledgerCount) bad.push('counts');
      if (rows.length && !body.querySelector('[data-band="xray"]')) bad.push('missing observation summary');
      for (const r of lum) {
        if (!/Published|Derived/.test(r.cells[0].innerText)) bad.push(r.id);
      }
      const compiled = flux.filter(r => r.querySelector('[data-ref-role="compilation"]'));
      const stars = compiled.filter(r => r.querySelector('.ridder-star'));
      for (const row of compiled) {
        const original = row.querySelector('[data-ref-role="original"] a');
        const compilation = row.querySelector('[data-ref-role="compilation"] a');
        if (!original || !compilation || original.href === compilation.href ||
            compilation.textContent !== 'Ridder+23' || !row.innerText.includes('Original reference') ||
            !row.innerText.includes('Compilation reference')) bad.push(row.id);
      }
      const unretrievedFluxIds = new Set(['hs0922-bright-fx','hs0922-bright-bol','hs0922-faint-fx','hs0922-faint-bol','M06904','M06905','M03122','M07337']);
      const unretrievedLumIds = new Set(['hs0922-bright-lx','hs0922-faint-lx','M06906','M06907','M03123','M07338']);
      let unretrievedXrayFlux = 0, unretrievedXrayLum = 0;
      for (const r of flux) {
        const fid = r.id.replace(/^science-flux-/, '');
        if (unretrievedFluxIds.has(fid)) {
          unretrievedXrayFlux++;
          if (!r.innerText.includes('Full text not retrieved in 2026-12-28 audit')) bad.push(['audit-flux', fid]);
        }
      }
      for (const r of lum) {
        const lid = r.id.replace(/^science-xray-/, '');
        if (unretrievedLumIds.has(lid)) {
          unretrievedXrayLum++;
          if (!r.innerText.includes('Full text not retrieved in 2026-12-28 audit')) bad.push(['audit-lum', lid]);
        }
      }
      return {cells:compiled.length, stars:stars.length, flux:flux.length, luminosity:lum.length, ledger:ledgerCount, unretrievedXrayFlux, unretrievedXrayLum, bad};
    });
    const [nf, nl] = expectedById[id];
    if (result.flux !== nf || result.luminosity !== nl) errors.push([id, nf, nl, result]);
    if (!!flag !== !!(result.flux + result.luminosity) || result.bad.length) errors.push([id, result]);
    ridder.cells += result.cells;
    ridder.stars += result.stars;
    count.flags += flag;
    for (const k of ['flux','luminosity','ledger','unretrievedXrayFlux','unretrievedXrayLum']) count[k] += result[k];
    await page.locator('#drawer-close-btn').click();
  }
  await page.locator('[data-toggle-filter="xray"]').click();
  if (await sources.count() !== count.flags || errors.length) throw Error(JSON.stringify({count,errors}));
  if (count.flags !== 58 || count.flux !== 261 || count.luminosity !== 78 || count.ledger !== 5467)
    throw Error(JSON.stringify(count));
  if (count.unretrievedXrayFlux !== 8 || count.unretrievedXrayLum !== 6)
    throw Error(JSON.stringify(count));
  if (ridder.cells !== 90 || ridder.stars !== 28) throw Error(JSON.stringify(ridder));
  return { ...count, ridder };
}
