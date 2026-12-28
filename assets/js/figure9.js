// Separate from the catalog. All coordinates already use the review's conventions.
import { csvRows } from './format.js';

export const LAYERS = {
  stars: ['Stars', 'Stars', '●'],
  pulsars: ['Pulsars', 'Pulsars', '●'],
  bh: ['BH XRBs', 'Black hole X-ray binaries', '●'],
  ns: ['NS XRBs', 'Neutron star X-ray binaries', '●'],
  amxp: ['AMXPs', 'Accreting millisecond X-ray pulsars', '●'],
  magnetars: ['Magnetars', 'Magnetars', '★'],
  lpt: ['Other LPTs', 'Other long-period transients and GCRTs', '✖'],
};

export function parseBackground(csv) {
  const [, ...rows] = csvRows(csv);
  if (!rows.length) throw new Error('Missing Figure 9 background');
  return rows.map(([group, name, x, y, limit]) => {
    const pseudo = Number(x), lx = Number(y);
    if (!name || !Object.hasOwn(LAYERS, group) || !(pseudo >= 1e-5 && pseudo <= 1e5 && lx >= 1e27 && lx <= 1e39)
        || !['','x','y','xy'].includes(limit)) throw new Error('Invalid Figure 9 entry');
    return {group, name, pseudo, lx, limit};
  });
}

export function backgroundControls(container, onChange) {
  const master = container.querySelector('button');
  const status = container.querySelector('output');
  const buttons = Object.entries(LAYERS).map(([key,[label,title,symbol]])=>{
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.layer = key;
    button.title = title;
    button.innerHTML = `<span aria-hidden="true">${symbol}</span> ${label}`;
    button.setAttribute('aria-pressed','true');
    container.insertBefore(button, status);
    return button;
  });
  let data;
  function setAll(enabled) {
    for (const b of buttons) b.setAttribute('aria-pressed',String(enabled));
  }
  const enabled = b => b.getAttribute('aria-pressed') === 'true';
  master.addEventListener('click',()=>{
    setAll(!buttons.some(enabled));
    onChange();
  });
  for (const b of buttons) b.addEventListener('click',()=>{
    b.setAttribute('aria-pressed',String(!enabled(b)));
    onChange();
  });

  return {
    reset() { setAll(true); },
    get ready() { return Boolean(data); },
    async load() {
      if (data) return;
      try {
        const response = await fetch('data/figure9_background.csv');
        if (!response.ok) throw new Error(response.status);
        data = parseBackground(await response.text());
        master.disabled = false;
        for (const b of buttons) b.disabled = false;
      } catch {
        status.textContent = 'Background unavailable. Use Reset all to retry.';
        for (const b of [master,...buttons]) b.disabled = true;
      }
    },
    visible(limits) {
      if (!data) return [];
      const groups = new Set(buttons.filter(enabled).map(b=>b.dataset.layer));
      const shown = data.filter(p=>groups.has(p.group) && (limits || !p.limit));
      status.textContent = shown.length.toLocaleString('en-US')+' background points';
      master.textContent = groups.size ? 'Hide all' : 'Show all';
      return shown;
    },
  };
}

export function backgroundMarkup(rows, mapX, mapY, small, frame) {
  if (!rows.length) return '';
  const scale = small ? .74 : 1;
  const xy = p => [mapX(p.pseudo).toFixed(2),mapY(p.lx).toFixed(2)];
  const states = rows.filter(p => p.name === 'ASKAP J1832-0911');
  const track = states.length === 2
    ? `<path data-layer="lpt" d="M${xy(states[0])}L${xy(states[1])}" stroke="var(--layer)" stroke-width="1.5" stroke-dasharray="4 3" fill="none" opacity=".8"/>` : '';
  const dots = rows.map((p,i)=>{
    const px = mapX(p.pseudo), py = mapY(p.lx);
    if (frame && (px < frame.left || px > frame.right || py < frame.top || py > frame.bottom)) return '';
    const x = px.toFixed(2), y = py.toFixed(2);
    const attrs = `data-layer="${p.group}" data-bg-index="${i}"`;
    if (!p.limit && p.group !== 'magnetars' && p.group !== 'lpt') {
      return `<circle ${attrs} cx="${x}" cy="${y}" r="${(p.group==='stars'?2.85:3.45)*scale}"/>`;
    }
    let symbol = '<circle r="3.45"/>';
    if (p.group==='magnetars') symbol = '<path d="M0 -6 1.5 -1.9 5.8 -1.9 2.4 .8 3.6 5 0 2.5 -3.6 5 -2.4 .8 -5.8 -1.9 -1.5 -1.9Z"/>';
    if (p.group==='lpt') symbol = '<path d="M-5 -1.6H-1.6V-5H1.6V-1.6H5V1.6H1.6V5H-1.6V1.6H-5Z" transform="rotate(45)"/>';
    const arrow = (p.limit.includes('x') ? 'M0 0H-12l3 -2m-3 2 3 2' : '') +
                  (p.limit.includes('y') ? 'M0 0V12l-2 -3m2 3 2 -3' : '');
    return `<g ${attrs} transform="translate(${x} ${y}) scale(${scale})">
      ${arrow ? `<path d="${arrow}" stroke="var(--layer)" stroke-width="1.3" fill="none"/>` : ''}${symbol}</g>`;
  });
  return `<g class="lum-background">${track}${dots.join('')}</g>`;
}
