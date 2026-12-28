// Figure 9-style view. Keep paired compilation rows separate from summary points.
import { CLASS_META, primaryGroup, esc, csvRows, formatSci, formatCompactNumber } from './format.js';
import { clipLogLine, scatterShapeMarkup, limitMarker, referenceBasis } from './figures.js';
import { LAYERS, backgroundControls, backgroundMarkup } from './figure9.js';

const AREA_PC = 4 * Math.PI * (3.085677581491367e18 ** 2);
const LNU_PER_MJY_KPC2 = AREA_PC * 1e-20;
const sup = n => String(n).replace('-', '⁻').replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);
const log = Math.log10;
const GB_LOG_HZ = 15.5;

export function ridderFluxes(csv) {
  const [header, ...rows] = csvRows(csv);
  const fluxes = new Map();
  for (const values of rows) {
    const r = Object.fromEntries(header.map((k,i) => [k, values[i]]));
    if (!r.ridder_table || r.band !== '0.1-10' || r.kind !== 'value' || !(r.value > 0)) continue;
    const key = [r.source_id, r.ridder_table, r.ridder_row].join('/');
    if (fluxes.has(key)) throw new Error('Duplicate Ridder flux row '+key);
    fluxes.set(key, r);
  }
  if (!fluxes.size) throw new Error('Missing Ridder fluxes');
  return fluxes;
}

function pair(sys, radio, xray, distance, reference, ridder) {
  const xUL = radio.censoring === 'upper_limit';
  const yUL = xray.censoring === 'upper_limit';
  const low = Number(radio.lnu_range_low_erg_s_hz);
  const high = Number(radio.lnu_range_high_erg_s_hz);
  const range = !radio.lnu_value_erg_s_hz && low > 0 && high > 0;
  const native = reference ? Number(xUL ? radio.lnu_limit_at_1kpc_erg_s_hz : radio.lnu_value_at_1kpc_erg_s_hz) * (distance / 1000) ** 2
    : range ? Math.sqrt(low * high) : Number(xUL ? radio.lnu_limit_erg_s_hz : radio.lnu_value_erg_s_hz);
  const lx = ridder ? AREA_PC * distance ** 2 * Number(xray.value)
    : reference ? Number(yUL ? xray.limit_value : xray.value)
    : Number(xray.at_adopted_value_erg_s || xray.at_adopted_limit_erg_s || xray.at_adopted_model_limit_low_erg_s);
  if (!(native > 0 && lx > 0 && distance > 0)) return null;
  const regime = ['pulse','burst','maximum_pulse'].includes(radio.emission_category)
    ? 'pulse' : radio.emission_category || 'unspecified';
  const window = xray.original_epoch_or_state?.match(/burst window \d+/i)?.[0] || '';
  return { sys, radio, xray, distance, reference, ridder, regime, window, xUL, yUL, native, lx,
    range, key: radio.radio_record_id + '/' + xray.measurement_id, freq: Number(radio.frequency_ghz) || null };
}

export function luminosityPairs(systems, fluxes) {
  const points = [];
  for (const s of systems) {
    // Only a repeated radio row in the same source/table can inherit the preceding flux.
    const rows = s.radioRows.filter(r => r.ridder_table).sort((a,b) => a.ridder_row - b.ridder_row);
    const start = points.length;
    for (const r of rows) {
      const key = [s.source_id, r.ridder_table].join('/');
      const fx = fluxes.get(key + '/' + r.ridder_row) || fluxes.get(key + '/' + (Number(r.ridder_row) - 1));
      if (!fx || !s.distancePc) continue;
      const p = pair(s, r, fx, s.distancePc, '', true);
      if (p) points.push(p);
    }
    if (points.length > start) continue;

    const ref = !s.distancePc;
    const distance = s.distancePc || s.xraySummary.refDistancePc;
    const reference = ref ? referenceBasis(s, distance) : '';
    if (ref && !reference) continue;
    const pick = ref ? 'refRepresentative' : 'representative';
    const rid = ({ 'AR Sco': 'marsh16-first-1p4ghz', 'ASKAP J144834-685644': 'R0097' })[s.source_name]
      || s.radioSummary[pick]?.id;
    const radio = s.radioRows.find(r => r.radio_record_id === rid);
    if (!radio) continue;
    // Use one spectral model across the full XMM exposure and both 100 s windows.
    const ids = s.source_name === 'GLEAM-X J0704-37' ? ['M04490','M04495','M04498'] : [s.xraySummary[pick]?.id];
    for (const x of s.xrayRows.filter(x => ids.includes(x.measurement_id))) {
      const p = pair(s, radio, x, distance, reference, false);
      if (p) points.push(p);
    }
  }
  return points;
}

export function projectPairs(pairs, {sample='all', regime='all', limits=true, burst=false, ref=false, alpha=null} = {}) {
  const points = [];
  let skipped = 0;
  for (const p of pairs) {
    if ((sample === 'ridder' && !p.ridder) || (sample === 'other' && p.ridder)) continue;
    if ((!limits && (p.xUL || p.yUL)) || (!burst && p.window) || (!ref && p.reference)) continue;
    const model = regime === 'mean' && p.radio.radio_record_id === 'R0077';
    if (regime !== 'all' && p.regime !== regime && !model) continue;
    if (alpha !== null && !p.freq) { skipped++; continue; }
    // Explicit opt-in for the review's estimate, never added as an observed record.
    const base = model ? LNU_PER_MJY_KPC2 * 4 * 0.05 * (p.distance / 1000) ** 2 : p.native;
    const scale = alpha === null ? 1 : (1.4 / p.freq) ** alpha;
    const lnu = base * scale;
    points.push({...p, model, base, lnu, scale, alpha, pseudo: lnu / LNU_PER_MJY_KPC2 });
  }
  return {points, skipped};
}

function nameOfPoint(p) {
  const id = p.window || (p.model ? 'model' : p.radio.radio_record_id);
  return p.sys.source_name + ' · ' + id;
}

function radioKind(p) {
  if (p.model) return 'Period mean · model';
  if (p.range) return 'Pulse peak range · geometric midpoint';
  if (p.regime === 'pulse') return 'Pulse peak';
  if (p.radio.statistic === 'time_frequency_average') return 'Time / frequency average';
  if (p.radio.radio_record_id === 'M04481') return 'Off-pulse continuum';
  return p.regime === 'continuum' ? 'Continuum / imaging' : 'Regime unspecified';
}

function radioBand(p) {
  const r = p.radio;
  if (p.freq) return p.freq + ' GHz';
  return r.frequency_low_ghz && r.frequency_high_ghz ? r.frequency_low_ghz + '–' + r.frequency_high_ghz + ' GHz' : 'Frequency unspecified';
}

function xBand(p) {
  const x = p.xray;
  if (p.ridder) return x.band + ' keV';
  return x.energy_low_kev && x.energy_high_kev ? x.energy_low_kev + '–' + x.energy_high_kev + ' keV'
    : x.energy_type === 'bolometric' ? 'Bolometric' : 'Band unspecified';
}

export function pairsCSV(points) {
  const rows = [['source','source_id','pair_basis','distance_pc','distance_basis','radio_id','radio_kind',
    'radio_band','radio_epoch','radio_ref','spectral_index','radio_scale','Lnu_before_scaling_erg_s_Hz',
    'Lnu_plotted_erg_s_Hz','Snu_d2_mJy_kpc2','radio_upper_limit','xray_id','xray_band','xray_epoch',
    'xray_ref','absorption','spectral_model','Lx_erg_s','xray_upper_limit','xray_window','model_limit_high_erg_s']];
  for (const p of points) {
    const r = p.radio, x = p.xray;
    rows.push([p.sys.source_name,p.sys.source_id,p.ridder ? 'Ridder T'+r.ridder_table+' row '+r.ridder_row : 'comparison',
      p.distance,p.reference || 'adopted',r.radio_record_id, p.model ? 'Review model 4 mJy × 5% (R0077 for context)' : radioKind(p),
      radioBand(p),p.model ? '' : r.epoch_text,p.model ? 'Rea+26 plotting inputs' : r.reference_keys,
      p.alpha,p.scale,p.base,p.lnu,p.pseudo,p.xUL,x.measurement_id,xBand(p),x.original_epoch_or_state || x.epoch_or_state,
      x.reference_keys || x.reference_key,x.absorption_convention || x.absorption,x.spectral_model,p.lx,p.yUL,
      p.window || (x.measurement_id === 'M04490' ? 'Full exposure' : ''),x.at_adopted_model_limit_high_erg_s]);
  }
  return rows.map(row => row.map(v => '"' + String(v ?? '').replaceAll('"','""') + '"').join(',')).join('\r\n')+'\r\n';
}

function inspector(p) {
  const r = p.radio, x = p.xray;
  const href = '#source=' + encodeURIComponent(p.sys.source_id);
  const record = (kind,id) => '<a href="' + href + '&record=' + encodeURIComponent('science-'+kind+'-'+id) + '">' + esc(id) + '</a>';
  const rlim = p.xUL ? '&lt; ' : '', xlim = p.yUL ? '&lt; ' : '';
  const modelHigh = x.at_adopted_model_limit_high_erg_s;
  const stat = p.model ? 'Review estimate · 4 mJy × 5% duty cycle. Peak data for context'
    : p.range ? r.flux_range_low_ujy/1000+'–'+r.flux_range_high_ujy/1000+' mJy/beam'
    : rlim + formatSci(r.flux_limit_ujy || r.flux_value_ujy,4) + (r.observable === 'image_peak_brightness' ? ' µJy/beam' : ' µJy');
  const tag = p.ridder ? 'Ridder T'+r.ridder_table+', row '+r.ridder_row : CLASS_META[primaryGroup(p.sys)].short;
  const xnote = [xBand(p), x.absorption_convention || x.absorption, x.spectral_model,
    p.window || (x.measurement_id === 'M04490' ? 'Full exposure' : '')].filter(v => v && v !== 'unknown').join(' · ').replaceAll('_',' ');
  return `<p>${esc(tag)} · ${esc(p.reference || formatCompactNumber(p.distance)+' pc')}</p>
    <section>Radio Lν · ${esc(radioKind(p))}
      <strong>${rlim}${formatSci(p.lnu,3)} erg s⁻¹ Hz⁻¹</strong>
      <p>${rlim}${formatSci(p.pseudo,3)} mJy kpc²${p.alpha === null ? '' : ' · at 1.4 GHz'}</p>
      <p>${stat} · ${esc(radioBand(p))}</p>
      ${p.alpha === null ? '' : '<p>α = '+p.alpha+' · scale × '+formatSci(p.scale,3)+'</p>'}
      ${p.model ? 'Rea+26 model' : esc(r.primary_reference_key)} · ${record('radio',r.radio_record_id)}
    </section>
    <section>X-ray L<sub>X</sub>${p.ridder ? ' · from flux' : ''}
      <strong>${xlim}${formatSci(p.lx,3)} erg s⁻¹</strong>
      <p>${esc(xnote)}</p>
      ${p.ridder ? '<p>F<sub>X</sub> = '+formatSci(x.value,3)+' erg cm⁻² s⁻¹</p>' : ''}
      ${modelHigh ? '<p>Lower model bound shown. Other limit &lt; '+formatSci(modelHigh,3)+' erg s⁻¹.</p>' : ''}
      ${p.window ? '<p>Paired with an off-pulse radio limit.</p>' : ''}
      ${esc(x.reference_keys || x.reference_key).replaceAll(';',' · ')} · ${record(p.ridder ? 'flux' : 'xray',x.measurement_id)}
    </section>
    <a class="btn btn-sm" href="${href}">Open Source Sheet →</a>`;
}

function bounds(values) {
  const lo = Math.min(...values.map(log)), hi = Math.max(...values.map(log));
  const pad = Math.max(.45, (2.4 - (hi-lo))/2);
  return [lo-pad, hi+pad];
}

// Normalized offsets from the top left of the full logarithmic plot.
const HOME = {k:1,x:0,y:0};
const MAX_ZOOM = 64;

function viewport(k,x,y) {
  const clamp = v => Math.min(1-1/k,Math.max(0,v));
  return {k,x:clamp(x),y:clamp(y)};
}

export function zoomView(view,factor,x=.5,y=.5) {
  const k = Math.max(1,Math.min(MAX_ZOOM,view.k*factor));
  if (k < 1+1e-10) return HOME;
  const delta = 1/view.k - 1/k;
  return viewport(k,view.x+x*delta,view.y+y*delta);
}

export function panView(view,dx,dy) {
  return viewport(view.k,view.x-dx/view.k,view.y-dy/view.k);
}

function plotRect(width,height) {
  const small = width < 560;
  return {left:small ? 65 : 84,right:width-(small ? 15 : 26),top:53,bottom:height-53};
}

// Use more divisions within a decade as the plot is magnified.
export function logTicks(lo,hi,pixels,vertical=false) {
  const span = hi-lo, ticks = [];
  function add(value) {
    const pos = log(value);
    if (pos < lo-1e-10 || pos > hi+1e-10) return;
    const [m,e] = value.toExponential(4).split('e').map(Number);
    const label = m===1 ? '10'+sup(e) : m+'×10'+sup(e);
    ticks.push({pos,label});
  }
  if (span < .55) {
    const min = 10**lo, max = 10**hi;
    const target = (max-min)/Math.max(2,pixels/(vertical ? 36 : 100));
    const unit = 10**Math.floor(log(target));
    const step = unit * [1,2,5,10].find(n => n*unit >= target);
    for (let i=Math.ceil(min/step); i*step<=max; i++) add(i*step);
  } else {
    const density = pixels/span;
    const gap = vertical ? 24 : 68;
    const factors = density >= gap*7 ? [1,1.5,2,3,5,7] : density >= gap*3.3 || span<1.5 ? [1,2,5] : [1];
    const step = Math.max(1,Math.ceil((vertical ? 20 : 40)/density));
    for (let e=Math.floor(lo); e<=hi; e+=step) {
      for (const m of factors) add(m * 10**e);
    }
  }
  // Even a narrow phone view needs two readable reference values.
  if (ticks.length<2) {
    ticks.length = 0;
    for (const f of [.18,.82]) add(Number((10**(lo+span*f)).toPrecision(3)));
  }
  return ticks;
}

function fullBounds(points,background) {
  // Keep the paper's frame stable while comparing layers. Expand for extreme RWDCat scalings.
  const [xmin,xmax] = background.length
    ? [Math.min(log(LNU_PER_MJY_KPC2)-5, ...points.map(p=>log(p.lnu)-.45)),
       Math.max(log(LNU_PER_MJY_KPC2)+5, ...points.map(p=>log(p.lnu)+.45))]
    : bounds(points.map(p => p.lnu));
  const [ymin,ymax] = background.length ? [27,39] : bounds(points.map(p => p.lx));
  return [xmin,xmax,ymin,ymax];
}

function axes(points,background,width,height,limits,view) {
  const small = width < 560;
  const rect = plotRect(width,height);
  const {left,right,top,bottom} = rect;
  const [x0,x1,y0,y1] = limits;
  const xmin = x0+view.x*(x1-x0), xmax = xmin+(x1-x0)/view.k;
  const ymax = y1-view.y*(y1-y0), ymin = ymax-(y1-y0)/view.k;
  const X = v => left + (v-xmin)/(xmax-xmin)*(right-left);
  const Y = v => bottom - (v-ymin)/(ymax-ymin)*(bottom-top);
  const midX = (left+right)/2, midY = (top+bottom)/2;
  let grid = '', guides = '';
  for (const upper of [true,false]) {
    const offset = upper ? 0 : log(LNU_PER_MJY_KPC2);
    for (const {pos,label} of logTicks(xmin-offset,xmax-offset,right-left)) {
      const x = X(pos+offset);
      if (upper) grid += `<path d="M${x} ${top}V${bottom}" stroke="var(--line)"/>`;
      const edge = upper ? top : bottom;
      grid += `<path d="M${x} ${edge}v${upper ? 5 : -5}" stroke="var(--muted)"/>
        <text x="${Math.min(width-32,x)}" y="${upper ? top-9 : bottom+18}" text-anchor="middle">${label}</text>`;
    }
  }
  for (const {pos,label} of logTicks(ymin,ymax,bottom-top,true)) {
    const y = Y(pos);
    grid += `<path d="M${left} ${y}H${right}" stroke="var(--line)"/>
      <text x="${left-7}" y="${y+4}" text-anchor="end" ${label.length>8 ? 'class="lum-fine"' : ''}>${label}</text>`;
  }
  for (let e=-14; e<=10; e+=3) {
    const seg = clipLogLine(1,log(1.4e9)-e,xmin,xmax,ymin,ymax);
    if (!seg) continue;
    const [[a,b],[c,d]] = seg;
    const x = X(a), y = Y(b), dx = X(c)-x, dy = Y(d)-y;
    const length = Math.hypot(dx,dy);
    if (length<65) continue;
    const angle = Math.atan2(dy,dx)*180/Math.PI;
    const t = Math.min(.52,48/length);
    guides += `<path d="M${x} ${y}l${dx} ${dy}" stroke="var(--muted)" stroke-opacity=".48" stroke-dasharray="5 4"/>
      <text class="lum-guide" text-anchor="middle" transform="translate(${x+t*dx} ${y+t*dy}) rotate(${angle})" y="3">10${sup(e)}</text>`;
  }
  const scaled = points[0]?.alpha != null;
  const label = scaled ? 'RWDCat scaled to 1.4 GHz' : 'Radio spectral luminosity';
  let gb = '';
  const segment = clipLogLine(1,GB_LOG_HZ,xmin,xmax,ymin,ymax);
  if (segment) {
    const [[a,b],[c,d]] = segment;
    const x = X(c), y = Y(d), dx = x-X(a), dy = y-Y(b);
    const angle = Math.atan2(dy,dx)*180/Math.PI;
    const offset = small || y<top+14 ? 14 : -6;
    gb = `<line x1="${X(a)}" y1="${Y(b)}" x2="${x}" y2="${y}" stroke="var(--gb)" stroke-width="1.6" stroke-dasharray="8 5" pointer-events="none"/>`;
    if (Math.hypot(dx,dy)>130) {
      gb += `<g class="lum-gb-label" transform="translate(${x} ${y}) rotate(${angle}) translate(-16 ${offset})"
                role="button" tabindex="0" aria-label="Güdel–Benz relation" aria-describedby="lum-tip">
        <rect x="-72" y="-16" width="78" height="24" fill="transparent"/>
        <text class="lum-guide" text-anchor="end">Güdel–Benz</text>
      </g>`;
    }
  }
  const backdrop = backgroundMarkup(background, x=>X(log(x*LNU_PER_MJY_KPC2)), y=>Y(log(y)), small, rect);
  const frame = `<defs><clipPath id="lum-viewport"><rect x="${left}" y="${top}" width="${right-left}" height="${bottom-top}"/></clipPath></defs>
    ${grid}<g clip-path="url(#lum-viewport)">${guides}${gb}${backdrop}</g>
    <rect x="${left}" y="${top}" width="${right-left}" height="${bottom-top}" fill="none" stroke="var(--line-strong)"/>
    <g text-anchor="middle">
      <text class="lum-axis" x="${midX}" y="20">${small ? (scaled ? 'RWDCat at 1.4 GHz' : 'Radio') : label} Lν (erg s⁻¹ Hz⁻¹)</text>
      <text class="lum-axis" x="${midX}" y="${height-10}">${small ? '' : 'Radio pseudo-luminosity '}Sν d² (mJy kpc²)</text>
      <text class="lum-axis" transform="translate(${small ? 13 : 20} ${midY}) rotate(-90)">X-ray luminosity Lₓ (erg s⁻¹)</text>
    </g>`;
  return {frame, X, Y, left, right, top, bottom};
}

function drawPlot(svg, points, background, limits, view) {
  const width = svg.clientWidth, height = svg.clientHeight;
  if (!width) return;
  const {frame,X,Y,left,right,top,bottom} = axes(points,background,width,height,limits,view);
  const coords = points.map(p => [X(log(p.lnu)),Y(log(p.lx))]);
  const labels = [];
  const crowded = width < 560 && background.length > 0 && view.k < 2;
  const markers = points.map((p,i) => {
    const [x,y] = coords[i];
    if (x<left || x>right || y<top || y>bottom) return '';
    const group = primaryGroup(p.sys), color = CLASS_META[group].colorVar;
    const fill = p.sys.white_dwarf_host_confidence === 'established' ? color : 'var(--surface)';
    const arrow = limitMarker(p.xUL,p.yUL);
    const title = nameOfPoint(p) + ' · ' + p.xray.measurement_id;
    if (!crowded && !p.ridder && !p.window && (group.includes('pulsar') || group.includes('transient') || p.reference)) {
      const text = p.sys.source_name.replace(/^J191213.*/, 'J1912−4410').replace(/^(GPM|ASKAP) (J\d{4}).*/, '$1 $2');
      const w = (width < 560 ? 6.1 : 7.3)*text.length;
      for (const [u,v] of [[x+12,y-8],[x-w-12,y-8],[x+12,y+19],[x-w-12,y+19]]) {
        if (u<left || u+w>right || v<top+13 || v>bottom-2) continue;
        if (coords.some(([a,b]) => a>=u-9 && a<=u+w+9 && Math.abs(b-v+5)<15)) continue;
        if (labels.some(l => Math.abs(l.v-v)<17 && u<l.u+l.w && u+w>l.u)) continue;
        labels.push({u,v,w,text});
        break;
      }
    }
    return `<g class="scatter-pt" role="button" tabindex="0" aria-label="${esc(title)}" data-point="${i}" data-limit="${arrow.axes}" transform="translate(${x} ${y})${crowded ? ' scale(.8)' : ''}">
      <circle r="8" fill="transparent"/>
      <circle class="pt-focus" r="11" fill="none" stroke="${color}" stroke-width="2"/>
      ${arrow.path ? `<path d="${arrow.path}" fill="none" stroke="${color}" stroke-width="1.7"/>` : ''}
      ${scatterShapeMarkup(group,fill,color,Boolean(p.reference))}
    </g>`;
  });
  svg.innerHTML = frame + '<g clip-path="url(#lum-viewport)">' + labels.map(l=>`<text x="${l.u}" y="${l.v}" class="lum-label">${esc(l.text)}</text>`).join('') + markers.join('') + '</g>';
}

function legend(points,background) {
  const groups = new Set(points.map(p => primaryGroup(p.sys)));
  const items = [...groups].map(g => {
    const m = CLASS_META[g];
    return `<b style="color:${m.colorVar}">${m.filled}</b> ${m.short}`;
  });
  if (points.some(p=>p.sys.white_dwarf_host_confidence !== 'established')) items.push('Open · inferred WD');
  if (points.some(p=>p.xUL) || background.some(p=>p.limit.includes('x'))) items.push('← Radio limit');
  if (points.some(p=>p.yUL) || background.some(p=>p.limit.includes('y'))) items.push('↓ X-ray limit');
  if (points.some(p=>p.reference)) items.push('Dashed ring · reference distance');
  items.push('╌ (1.4 GHz) Lν / Lₓ');
  return items.map(s=>'<span>'+s+'</span>').join('');
}

export function createLuminosityPlot() {
  const el = id => document.getElementById('lum-'+id);
  const svg = el('svg'), pick = el('pick'), tip = el('tip'), form = el('controls');
  let systems = [], pairs = [], fluxes, loading = false, points = [], current = '';
  const bySource = new Map();
  let background = [], limits = [], view = HOME, pending = 0, drag = null;
  let suppressClick = false;
  const layers = backgroundControls(el('background'),render);
  function highlight(i) {
    const selected = svg.querySelector(`[data-point="${i}"]`);
    const center = selected?.transform.baseVal[0].matrix;
    const nearby = [];
    svg.querySelectorAll('[data-point]').forEach(node => {
      node.classList.toggle('is-selected',node===selected);
      node.setAttribute('aria-pressed',String(node===selected));
      const m = node.transform.baseVal[0].matrix;
      const j = Number(node.dataset.point);
      if (center && points[j].sys.token!==points[i].sys.token && Math.hypot(center.e-m.e,center.f-m.f)<18) nearby.push(j);
    });
    const old = el('info').querySelector('.lum-nearby');
    if (old?.dataset.ids === nearby.join(',')) return;
    old?.remove();
    if (nearby.length) {
      const buttons = nearby.map(j => `<button class="btn btn-sm" type="button" data-neighbor="${j}">${esc(nameOfPoint(points[j]))}</button>`);
      el('info').insertAdjacentHTML('beforeend', `<section class="lum-nearby" data-ids="${nearby.join(',')}">Nearby points<br>${buttons.join(' ')}</section>`);
    }
  }
  function select(i,mode) {
    const p = points[i];
    if (!p) return;
    current = p.key;
    pick.value = p.sys.token;
    const indices = bySource.get(p.sys.token);
    const choices = indices.length<2 ? '' : indices.map((j,n)=>
      `<button type="button" class="btn btn-sm${i===j ? ' btn-primary' : ''}" aria-pressed="${i===j}" data-measurement="${j}">Point ${n+1}</button>`
    ).join(' ');
    el('info').innerHTML = choices + inspector(p);
    if (mode==='render') return draw();
    if (mode==='reveal' && view.k>1 && !svg.querySelector(`[data-point="${i}"]`)) {
      const [x0,x1,y0,y1] = limits;
      const x = (log(p.lnu)-x0)/(x1-x0), y = (y1-log(p.lx))/(y1-y0);
      moveTo(viewport(view.k,x-.5/view.k,y-.5/view.k));
    } else highlight(i);
  }
  el('info').addEventListener('click',ev=>{
    if (ev.target.hasAttribute('data-measurement')) {
      select(Number(ev.target.dataset.measurement),'reveal');
      el('info').querySelector('[data-measurement][aria-pressed="true"]').focus({preventScroll:true});
    }
    if (ev.target.hasAttribute('data-neighbor')) {
      select(Number(ev.target.dataset.neighbor));
      pick.focus({preventScroll:true});
    }
  });
  function draw() {
    tip.hidden = true;
    svg.classList.toggle('zoomed',view.k>1);
    el('scale').textContent = Number(view.k.toFixed(2))+'×';
    el('home').disabled = el('out').disabled = view.k===1;
    el('in').disabled = !limits.length || view.k===MAX_ZOOM;
    if (!limits.length || !svg.clientWidth) return;
    drawPlot(svg,points,background,limits,view);
    if (points.length) highlight(points.findIndex(p=>p.key===current));
  }
  function moveTo(next) {
    if (next.k===view.k && next.x===view.x && next.y===view.y) return;
    view = next;
    tip.hidden = true;
    if (!pending) pending = requestAnimationFrame(()=>{ pending=0; draw(); });
  }
  function position(ev) {
    const box = svg.getBoundingClientRect();
    const {left,right,top,bottom} = plotRect(box.width,box.height);
    const x = (ev.clientX-box.left-left)/(right-left);
    const y = (ev.clientY-box.top-top)/(bottom-top);
    if (limits.length && x>=0 && x<=1 && y>=0 && y<=1) return {x,y,width:right-left,height:bottom-top};
  }
  svg.addEventListener('wheel',ev=>{
    const at = position(ev);
    if (!at || !ev.deltaY || ev.ctrlKey || ev.metaKey) return;
    ev.preventDefault();
    if (drag) return;
    const pixels = ev.deltaY*(ev.deltaMode===1 ? 16 : ev.deltaMode===2 ? at.height : 1);
    moveTo(zoomView(view,Math.exp(-pixels*.002),at.x,at.y));
  },{passive:false});
  svg.addEventListener('pointerdown',ev=>{
    if (!ev.isPrimary || ev.button!==0) return;
    suppressClick = false;
    const at = position(ev);
    if (!at || view.k===1) return;
    drag = {id:ev.pointerId,x:ev.clientX,y:ev.clientY,at,view};
  });
  svg.addEventListener('pointermove',ev=>{
    if (ev.pointerId!==drag?.id) return;
    const dx = ev.clientX-drag.x, dy = ev.clientY-drag.y;
    if (!suppressClick) {
      if (Math.hypot(dx,dy)<4) return;
      suppressClick = true;
      svg.setPointerCapture(ev.pointerId);
      svg.classList.add('panning');
      tip.hidden = true;
    }
    moveTo(panView(drag.view,dx/drag.at.width,dy/drag.at.height));
  });
  function endDrag(ev) {
    if (ev.pointerId!==drag?.id || (ev.type==='lostpointercapture' && ev.target!==svg)) return;
    drag = null;
    svg.classList.remove('panning');
  }
  for (const type of ['pointerup','pointercancel','lostpointercapture']) svg.addEventListener(type,endDrag);
  svg.addEventListener('pointerleave',ev=>{ if (!svg.hasPointerCapture(ev.pointerId)) endDrag(ev); });
  el('home').addEventListener('click',()=>moveTo(HOME));
  el('out').addEventListener('click',()=>moveTo(zoomView(view,.5)));
  el('in').addEventListener('click',()=>{
    const center = svg.querySelector('.is-selected')?.transform.baseVal[0].matrix;
    if (!center) return moveTo(zoomView(view,2));
    const {left,right,top,bottom} = plotRect(svg.clientWidth,svg.clientHeight);
    moveTo(zoomView(view,2,(center.e-left)/(right-left),(center.f-top)/(bottom-top)));
  });
  function render() {
    const scaled = el('frequency').value === 'scaled';
    el('alpha-wrap').hidden = !scaled;
    el('alpha').disabled = !scaled;
    if (loading && !fluxes) return;
    const valid = !scaled || el('alpha').validity.valid;
    el('burst').disabled = !el('limits').checked || scaled || el('sample').value === 'ridder' || !['all','continuum'].includes(el('regime').value);
    el('ref').disabled = el('sample').value === 'ridder' || el('regime').value === 'mean';
    const result = valid ? projectPairs(pairs, {
      sample:el('sample').value, regime:el('regime').value, ref:el('ref').checked,
      limits:el('limits').checked, burst:!el('burst').disabled && el('burst').checked, alpha:scaled ? el('alpha').valueAsNumber : null
    }) : {points:[],skipped:0};
    const previousSource = pick.value;
    const changed = points.length!==result.points.length || points.some((p,i)=>
      p.key!==result.points[i].key || p.lnu!==result.points[i].lnu);
    points = result.points;
    background = layers.visible(el('limits').checked);
    bySource.clear();
    points.forEach(({sys},i)=>{
      if (!bySource.has(sys.token)) bySource.set(sys.token,[]);
      bySource.get(sys.token).push(i);
    });
    const n = bySource.size;
    const refs = points.filter(p=>p.reference).length;
    el('count').textContent = [n+' of '+systems.length+(systems.length === 1 ? ' system' : ' systems'), points.length+(points.length === 1 ? ' point' : ' points'),
      refs && refs+' at reference distances', result.skipped && result.skipped+' omitted without a reference frequency',
      'Epochs and X-ray bands may differ'].filter(Boolean).join(' · ');
    el('csv').disabled = pick.disabled = !points.length;
    el('legend').innerHTML = points.length || background.length ? legend(points,background) : '';
    pick.replaceChildren(...Array.from(bySource,([token,[i]])=>new Option(points[i].sys.source_name,token)));
    const nextLimits = points.length || background.length ? fullBounds(points,background) : [];
    if (nextLimits.length!==limits.length || nextLimits.some((v,i)=>v!==limits[i])) view = HOME;
    limits = nextLimits;
    if (!points.length) {
      draw();
      const msg = !fluxes ? 'Could not load X-ray fluxes. Use Reset all to retry.'
        : valid ? 'No matching pairs. Adjust filters.' : 'Enter a spectral index from −5 to 5.';
      if (!fluxes || !valid) el('count').textContent = msg;
      if (!background.length) svg.innerHTML = `<text x="50%" y="50%" text-anchor="middle">${msg}</text>`;
      el('info').textContent = msg;
      return;
    }
    const next = points.findIndex(p=>p.key===current);
    const i = next>=0 ? next : bySource.get(previousSource)?.[0] ?? Math.max(0,points.findIndex(p=>p.sys.source_name==='AR Sco'));
    // A new sample can fall entirely outside a zoomed view. Leave layer-only changes alone.
    if (changed && view.k>1) {
      const [x0,x1,y0,y1] = limits;
      const visible = points.some(p=>{
        const x = (log(p.lnu)-x0)/(x1-x0), y = (y1-log(p.lx))/(y1-y0);
        return x>=view.x && x<=view.x+1/view.k && y>=view.y && y<=view.y+1/view.k;
      });
      if (!visible) view = HOME;
    }
    select(i,'render');
  }
  async function loadFluxes() {
    if (fluxes) return;
    try {
      const res = await fetch('data/gaia-dr4/xray_fluxes.csv');
      if (!res.ok) throw new Error(res.status);
      fluxes = ridderFluxes(await res.text());
    } catch {
      // Keep the independent background usable and let Reset all retry.
      fluxes = null;
    }
  }
  async function update(pool) {
    systems = pool;
    if (loading) return;
    if (!fluxes || !layers.ready) {
      loading = true;
      try {
        await Promise.all([loadFluxes(),layers.load()]);
      } finally { loading = false; }
    }
    pairs = fluxes ? luminosityPairs(systems,fluxes) : [];
    render();
  }
  form.addEventListener('input',render);
  form.addEventListener('submit',ev=>ev.preventDefault());
  el('reset').addEventListener('click',()=>{ form.reset(); layers.reset(); view=HOME; current=''; pick.value=''; update(systems); });
  pick.addEventListener('change',()=>select(bySource.get(pick.value)[0],'reveal'));
  function pointEvent(ev) {
    if ((drag && suppressClick) || (ev.type==='click' && ev.detail && suppressClick)) return;
    const gb = ev.target.closest('.lum-gb-label');
    if (gb) {
      if (ev.type==='keydown') {
        if (ev.key==='Escape') { tip.hidden = true; return; }
        if (!['Enter',' '].includes(ev.key)) return;
        ev.preventDefault();
      }
      const label = gb.getBoundingClientRect(), box = svg.getBoundingClientRect();
      tip.innerHTML = `<strong>Lₓ / Lν ≈ 10<sup>${GB_LOG_HZ}</sup> Hz</strong><br>Stellar coronae · 5 GHz &amp; soft X-rays`;
      positionTip(label.left-box.left,label.top-box.top, label.height);
      return;
    }
    const dot = ev.target.closest('[data-bg-index]');
    if (dot && (ev.type === 'pointerover' || ev.type === 'click')) {
      const p = background[Number(dot.dataset.bgIndex)];
      tip.innerHTML = `<strong>${esc(p.name)}</strong> · ${LAYERS[p.group][0]}<br>Figure 9 background<br>
        Lν ${p.limit.includes('x')?'&lt;':''}${formatSci(p.pseudo*LNU_PER_MJY_KPC2,3)} erg s⁻¹ Hz⁻¹<br>
        Lₓ ${p.limit.includes('y')?'&lt;':''}${formatSci(p.lx,3)} erg s⁻¹`;
      const box = svg.getBoundingClientRect();
      positionTip(ev.clientX-box.left,ev.clientY-box.top);
      return;
    }
    const node = ev.target.closest('[data-point]');
    if (!node) return;
    const i = Number(node.dataset.point), p = points[i];
    if (ev.type === 'click' || ev.type === 'keydown') {
      if (ev.type === 'keydown' && !['Enter',' '].includes(ev.key)) return;
      ev.preventDefault();
      select(i);
      tip.hidden = true;
      if (ev.pointerType === 'touch') {
        const panel = el('inspector');
        if (panel.getBoundingClientRect().top > window.innerHeight - 160) panel.scrollIntoView({block:'center'});
      }
      return;
    }
    tip.innerHTML = `<strong>${esc(p.sys.source_name)}</strong> · ${esc(p.reference || radioKind(p))}<br>
      Lν ${p.xUL?'&lt;':''}${formatSci(p.lnu,3)} erg s⁻¹ Hz⁻¹<br>
      Lₓ ${p.yUL?'&lt;':''}${formatSci(p.lx,3)} erg s⁻¹`;
    const {e:x,f:y} = node.transform.baseVal[0].matrix;
    positionTip(x,y);
  }
  function positionTip(x,y,height=0) {
    tip.hidden = false;
    tip.style.left = Math.max(0,Math.min(svg.clientWidth-tip.offsetWidth,x+15))+'px';
    tip.style.top = (y>tip.offsetHeight+18 ? y-tip.offsetHeight-12 : y+height+12)+'px';
  }
  for (const type of ['click','keydown','focusin','pointerover']) svg.addEventListener(type,pointEvent);
  for (const type of ['focusout','pointerout']) svg.addEventListener(type,()=>{ tip.hidden = true; });
  new ResizeObserver(draw).observe(svg);
  el('csv').addEventListener('click',()=>{
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([pairsCSV(points)],{type:'text/csv;charset=utf-8'}));
    a.download = 'RWDCat-radio-xray-'+points.length+'.csv';
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  });
  return {update};
}
