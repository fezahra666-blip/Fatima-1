'use strict';
/* =====================================================================
   GRAPHIQUES (SVG maison, sans dépendance) + statistiques
   ===================================================================== */
function niceScale(min, max, n = 5) {
  if (!isFinite(min) || !isFinite(max)) { min = 0; max = 1; }
  if (min === max) { max = min + 1; }
  const span = max - min, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0))), nm = step0 / mag;
  const step = (nm < 1.5 ? 1 : nm < 3 ? 2 : nm < 7 ? 5 : 10) * mag;
  return { lo: Math.floor(min / step + 1e-9) * step, hi: Math.ceil(max / step - 1e-9) * step, step };
}
function ticksOf(sc) { const t = []; for (let v = sc.lo; v <= sc.hi + sc.step / 2; v += sc.step) t.push(+v.toFixed(6)); return t; }

/* ---------- séries disponibles pour l'analyse ---------- */
const SERIES = {
  tmax: { label: 'T° max', unit: '°C', color: '#e4572e', kind: 'daily' },
  tmin: { label: 'T° min', unit: '°C', color: '#2a7cc0', kind: 'daily' },
  tmoy: { label: 'T° moyenne', unit: '°C', color: '#f2a541', kind: 'daily' },
  hum: { label: 'Humidité (HR)', unit: '%', color: '#00a38c', kind: 'daily' },
  rain: { label: 'Pluie', unit: 'mm', color: '#5aa9e6', kind: 'daily', bar: 1 },
  et0: { label: 'ET0', unit: 'mm', color: '#8d6e63', kind: 'daily' },
  brix: { label: 'Brix', unit: '°Bx', color: '#7c4dbd', kind: 'point' },
  yeux: { label: 'Nombre d’yeux', unit: 'yeux', color: '#d1495b', kind: 'point' },
  irrig: { label: 'Irrigation (h/vanne)', unit: 'h', color: '#1e88c9', kind: 'daily' },
  recolte: { label: 'Récolte', unit: 'kg', color: '#2f8f4e', kind: 'daily', bar: 1 },
  uf_n: { label: 'Azote apporté (UF N/ha)', unit: 'kg N/ha', color: '#00796b', kind: 'daily', bar: 1 }
};
function seriesData(id, from, to) {
  const out = [];
  if (['tmax', 'tmin', 'tmoy', 'hum', 'rain', 'et0'].includes(id)) {
    for (const d of Object.keys(S.meteo).sort()) {
      if (d < from || d > to) continue; const m = S.meteo[d];
      const v = id === 'tmoy' ? tmoy(m) : m[id]; if (v != null) out.push([d, v]);
    }
  } else if (id === 'brix' || id === 'yeux') {
    const g = {};
    S.roots.forEach(r => { if (r.date >= from && r.date <= to && r[id] != null && r[id] !== '') (g[r.date] = g[r.date] || []).push(+r[id]); });
    Object.keys(g).sort().forEach(d => out.push([d, mean(g[d])]));
  } else if (id === 'irrig') {
    const g = {};
    S.records.filter(r => r.type === 'irrigation' && r.date >= from && r.date <= to && +r.d.heures > 0).forEach(r => { const n = targetsOf(r).length || 1; g[r.date] = g[r.date] || [0, 0]; g[r.date][0] += r.d.heures * n; g[r.date][1] += n; });
    Object.keys(g).sort().forEach(d => out.push([d, g[d][0] / g[d][1]]));
  } else if (id === 'recolte') {
    const g = {}; S.records.filter(r => r.type === 'recolte' && r.date >= from && r.date <= to).forEach(r => { g[r.date] = (g[r.date] || 0) + (+r.d.kg || 0); });
    Object.keys(g).sort().forEach(d => out.push([d, g[d]]));
  } else if (id === 'uf_n') {
    const g = {};
    S.records.filter(r => (r.type === 'fertigation' || r.type === 'engrais') && r.date >= from && r.date <= to && +r.d.n > 0).forEach(r => { g[r.date] = (g[r.date] || 0) + (+r.d.kgha || 0) * (+r.d.n) / 100; });
    Object.keys(g).sort().forEach(d => out.push([d, g[d]]));
  }
  return out;
}

/* ---------- corrélation ---------- */
function pearson(pairs) {
  const n = pairs.length; if (n < 3) return null;
  const mx = mean(pairs.map(p => p[0])), my = mean(pairs.map(p => p[1]));
  let sxy = 0, sxx = 0, syy = 0;
  pairs.forEach(([x, y]) => { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; });
  if (!sxx || !syy) return null;
  const r = sxy / Math.sqrt(sxx * syy);
  const slope = sxy / sxx, icpt = my - slope * mx;
  return { r, n, slope, icpt };
}
function corrPairs(aId, bId, from, to, win = 7) {
  const A = seriesData(aId, addDays(from, -win), to), B = seriesData(bId, addDays(from, -win), to);
  const pointA = A.length <= B.length;
  const anchor = pointA ? A : B, other = pointA ? B : A, oId = pointA ? bId : aId;
  const oMap = Object.fromEntries(other);
  const pairs = [];
  for (const [d, v] of anchor) {
    if (d < from) continue;
    let ov = null;
    if (SERIES[oId].kind === 'daily') {
      const vals = []; for (let i = 0; i < win; i++) { const x = oMap[addDays(d, -i)]; if (x != null) vals.push(x); }
      if (vals.length >= Math.max(1, Math.ceil(win / 2))) ov = mean(vals);
    } else {
      const vals = []; for (let i = -3; i <= 3; i++) { const x = oMap[addDays(d, i)]; if (x != null) vals.push(x); }
      if (vals.length) ov = mean(vals);
    }
    if (ov != null) pairs.push(pointA ? [v, ov] : [ov, v]);
  }
  return pairs;
}
function rWords(r, n) {
  if (r == null) return 'Pas assez de points communs (min. 3).';
  const a = Math.abs(r), s = a >= .7 ? 'forte' : a >= .4 ? 'moyenne' : a >= .2 ? 'faible' : 'quasi nulle';
  return `Corrélation ${s}${a >= .2 ? (r > 0 ? ' positive (les deux montent ensemble)' : ' négative (l’un monte quand l’autre baisse)') : ''}${n < 8 ? ' — ⚠ peu de points (' + n + '), à confirmer avec plus de mesures' : ''}.`;
}

/* ---------- graphique temporel ---------- */
function drawChart(el, o) {
  const { series, from, to, bands = [] } = o;
  const W = 900, H = o.h || 320, ml = 50, mr = series.some(s => s.axis === 1) ? 52 : 18, mt = 26, mb = 36;
  const days = Math.max(1, diffDays(to, from));
  const X = d => ml + (diffDays(d, from) / days) * (W - ml - mr);
  const sc = [0, 1].map(ax => {
    const vs = series.filter(s => (s.axis || 0) === ax).flatMap(s => s.data.filter(p => p[0] >= from && p[0] <= to).map(p => p[1]));
    if (!vs.length) return null;
    let mn = Math.min(...vs), mx = Math.max(...vs); if (series.some(s => (s.axis || 0) === ax && s.bar)) mn = Math.min(mn, 0);
    return niceScale(mn, mx);
  });
  const Y = (v, ax) => { const s = sc[ax] || { lo: 0, hi: 1 }; return mt + (1 - (v - s.lo) / (s.hi - s.lo)) * (H - mt - mb); };
  let g = '';
  bands.forEach(b => {
    const f = b.from < from ? from : b.from, t = b.to > to ? to : b.to; if (f > t) return;
    const x1 = X(f), x2 = X(t);
    g += `<rect x="${x1}" y="${mt}" width="${Math.max(1, x2 - x1)}" height="${H - mt - mb}" fill="${b.color}" opacity=".13"/>`;
    if (x2 - x1 > 70) g += `<text x="${(x1 + x2) / 2}" y="${mt - 8}" font-size="10.5" text-anchor="middle" fill="${b.color}" font-weight="700">${esc(b.name)}</text>`;
  });
  if (sc[0]) ticksOf(sc[0]).forEach(v => { const y = Y(v, 0); g += `<line x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}" stroke="#e9e6d9"/><text x="${ml - 8}" y="${y + 4}" font-size="11" fill="#6a7a70" text-anchor="end">${nf(v, 1)}</text>`; });
  if (sc[1]) ticksOf(sc[1]).forEach(v => { const y = Y(v, 1); g += `<text x="${W - mr + 8}" y="${y + 4}" font-size="11" fill="#6a7a70">${nf(v, 1)}</text>`; });
  // axe X
  const step = days <= 45 ? 7 : days <= 130 ? 14 : 0;
  if (step) { for (let i = 0; i <= days; i += step) { const d = addDays(from, i); g += `<text x="${X(d)}" y="${H - 14}" font-size="11" fill="#6a7a70" text-anchor="middle">${fmtDM(d)}</text>`; } }
  else {
    let d = parseD(from); d = new Date(d.getFullYear(), d.getMonth() + 1, 1); const every = days > 500 ? 3 : days > 260 ? 2 : 1;
    let k = 0; while (ymd(d) <= to) { if (k % every === 0) g += `<line x1="${X(ymd(d))}" x2="${X(ymd(d))}" y1="${mt}" y2="${H - mb}" stroke="#eeebdf"/><text x="${X(ymd(d))}" y="${H - 14}" font-size="11" fill="#6a7a70" text-anchor="middle">${MONTHS[d.getMonth()]}${d.getMonth() === 0 ? ' ' + d.getFullYear() : ''}</text>`; d = new Date(d.getFullYear(), d.getMonth() + 1, 1); k++; }
  }
  const td = today(); if (td >= from && td <= to) g += `<line x1="${X(td)}" x2="${X(td)}" y1="${mt}" y2="${H - mb}" stroke="#6b3fa0" stroke-dasharray="4 3"/><text x="${X(td)}" y="${H - mb + 24}" font-size="10" fill="#6b3fa0" text-anchor="middle" font-weight="700"></text>`;
  series.forEach(s => {
    const ax = s.axis || 0; const pts = s.data.filter(p => p[0] >= from && p[0] <= to); if (!pts.length) return;
    if (s.bar) {
      const bw = Math.max(2, Math.min(18, (W - ml - mr) / days * 0.7));
      pts.forEach(p => { const y = Y(p[1], ax), y0 = Y(0, ax); g += `<rect x="${X(p[0]) - bw / 2}" y="${Math.min(y, y0)}" width="${bw}" height="${Math.abs(y0 - y)}" rx="2" fill="${s.color}" opacity=".78"/>`; });
    } else if (s.dots) {
      if (pts.length > 1) g += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1], ax).toFixed(1)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2" stroke-dasharray="5 4" opacity=".6"/>`;
      pts.forEach(p => { g += `<circle cx="${X(p[0])}" cy="${Y(p[1], ax)}" r="5.5" fill="${s.color}" stroke="#fff" stroke-width="2"/>`; });
    } else {
      g += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1], ax).toFixed(1)).join(' ')}" fill="none" stroke="${s.color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
      if (pts.length < 60) pts.forEach(p => { g += `<circle cx="${X(p[0])}" cy="${Y(p[1], ax)}" r="3" fill="#fff" stroke="${s.color}" stroke-width="2"/>`; });
    }
  });
  if (!sc[0] && !sc[1]) g += `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#8a978f" font-size="14">Aucune donnée sur cette période</text>`;
  const leg = series.map(s => `<span><i style="background:${s.color}"></i>${esc(s.name)}${s.unit ? ' (' + esc(s.unit) + ')' : ''}${s.axis === 1 ? ' — axe droit' : ''}</span>`).join('');
  el.classList.add('chart');
  el.innerHTML = `<div class="legend" style="margin-bottom:8px">${leg}</div><svg viewBox="0 0 ${W} ${H}" font-family="${FONT}">${g}<line class="gl" x1="0" x2="0" y1="${mt}" y2="${H - mb}" stroke="#14241b" stroke-opacity=".35" style="display:none"/><rect class="hit" x="${ml}" y="${mt}" width="${W - ml - mr}" height="${H - mt - mb}" fill="transparent"/></svg><div class="tip"></div>`;
  const svg = $('svg', el), tip = $('.tip', el), gl = $('.gl', el);
  const maps = series.map(s => ({ s, m: Object.fromEntries(s.data) }));
  const move = e => {
    const r = svg.getBoundingClientRect(); const cx = (e.touches ? e.touches[0].clientX : e.clientX);
    const xs = (cx - r.left) / r.width * W; const di = Math.round((xs - ml) / (W - ml - mr) * days);
    if (di < 0 || di > days) { tip.style.display = 'none'; gl.style.display = 'none'; return; }
    const d = addDays(from, di);
    const rows = maps.map(({ s, m }) => { let v = m[d]; if (v == null && s.dots) for (let k = 1; k <= 2 && v == null; k++) v = m[addDays(d, k)] ?? m[addDays(d, -k)]; return v == null ? '' : `<div><i style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${s.color};margin-right:6px"></i>${esc(s.name)} : <b>${nf(v, 1)}</b> ${esc(s.unit || '')}</div>`; }).join('');
    gl.setAttribute('x1', X(d)); gl.setAttribute('x2', X(d)); gl.style.display = '';
    const st = stageOn(d);
    tip.innerHTML = `<b>${fmtD(d)}</b>${st ? ' · ' + esc(st.name) : ''}${rows || '<div style="opacity:.7">—</div>'}`;
    tip.style.display = 'block'; tip.style.left = Math.min(Math.max(80, cx - el.getBoundingClientRect().left), el.clientWidth - 80) + 'px'; tip.style.top = (e.touches ? 40 : (e.clientY - el.getBoundingClientRect().top - 12)) + 'px';
  };
  const hit = $('.hit', el); hit.addEventListener('mousemove', move); hit.addEventListener('touchmove', move, { passive: true }); hit.addEventListener('touchstart', move, { passive: true });
  hit.addEventListener('mouseleave', () => { tip.style.display = 'none'; gl.style.display = 'none'; });
}

/* ---------- nuage de points ---------- */
function drawScatter(el, pairs, xl, yl, color = '#7c4dbd') {
  const W = 460, H = 320, ml = 52, mr = 18, mt = 16, mb = 44;
  if (pairs.length < 2) { el.innerHTML = '<div class="empty">Pas assez de points communs pour tracer le nuage.</div>'; return; }
  const xs = pairs.map(p => p[0]), ys = pairs.map(p => p[1]);
  const sx = niceScale(Math.min(...xs), Math.max(...xs)), sy = niceScale(Math.min(...ys), Math.max(...ys));
  const X = v => ml + (v - sx.lo) / (sx.hi - sx.lo) * (W - ml - mr), Y = v => mt + (1 - (v - sy.lo) / (sy.hi - sy.lo)) * (H - mt - mb);
  let g = '';
  ticksOf(sy).forEach(v => g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e9e6d9"/><text x="${ml - 8}" y="${Y(v) + 4}" font-size="11" fill="#6a7a70" text-anchor="end">${nf(v, 1)}</text>`);
  ticksOf(sx).forEach(v => g += `<text x="${X(v)}" y="${H - mb + 16}" font-size="11" fill="#6a7a70" text-anchor="middle">${nf(v, 1)}</text>`);
  const pr = pearson(pairs);
  if (pr) g += `<line x1="${X(sx.lo)}" y1="${Y(pr.icpt + pr.slope * sx.lo)}" x2="${X(sx.hi)}" y2="${Y(pr.icpt + pr.slope * sx.hi)}" stroke="${color}" stroke-width="2" stroke-dasharray="6 4" opacity=".7"/>`;
  pairs.forEach(p => g += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="6" fill="${color}" fill-opacity=".75" stroke="#fff" stroke-width="2"/>`);
  g += `<text x="${(ml + W - mr) / 2}" y="${H - 6}" font-size="12" fill="#2b3a31" text-anchor="middle" font-weight="600">${esc(xl)}</text>`;
  g += `<text transform="translate(14 ${(mt + H - mb) / 2}) rotate(-90)" font-size="12" fill="#2b3a31" text-anchor="middle" font-weight="600">${esc(yl)}</text>`;
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" font-family="${FONT}" style="width:100%;height:auto">${g}</svg>`;
}

/* ---------- barres groupées ---------- */
function drawBars(el, groups, unit = '') {
  const W = 700, H = 280, ml = 50, mr = 10, mt = 14, mb = 40;
  const all = groups.flatMap(g => g.bars.map(b => b.v)); if (!all.length || Math.max(...all) <= 0) { el.innerHTML = '<div class="empty">Aucune donnée.</div>'; return; }
  const sc = niceScale(0, Math.max(...all)); const Y = v => mt + (1 - (v - sc.lo) / (sc.hi - sc.lo)) * (H - mt - mb);
  const gw = (W - ml - mr) / groups.length; let g = '';
  ticksOf(sc).forEach(v => g += `<line x1="${ml}" x2="${W - mr}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e9e6d9"/><text x="${ml - 8}" y="${Y(v) + 4}" font-size="11" fill="#6a7a70" text-anchor="end">${nf(v, 0)}</text>`);
  groups.forEach((gr, i) => {
    const bw = Math.min(46, gw / (gr.bars.length + 1)); const x0 = ml + i * gw + (gw - bw * gr.bars.length) / 2;
    gr.bars.forEach((b, j) => { g += `<rect x="${x0 + j * bw + 2}" y="${Y(b.v)}" width="${bw - 4}" height="${Math.max(0, Y(0) - Y(b.v))}" rx="5" fill="${b.color}"/>`; if (b.v > 0) g += `<text x="${x0 + j * bw + bw / 2}" y="${Y(b.v) - 5}" font-size="10.5" text-anchor="middle" fill="#2b3a31" font-weight="700">${nf(b.v, 0)}</text>`; });
    g += `<text x="${ml + i * gw + gw / 2}" y="${H - 18}" font-size="12.5" text-anchor="middle" fill="#2b3a31" font-weight="700">${esc(gr.label)}</text>`;
  });
  const names = [...new Map(groups.flatMap(g => g.bars).map(b => [b.name, b.color]))];
  el.innerHTML = `<div class="legend" style="margin-bottom:6px">${names.map(([n, c]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join('')}<span>(${esc(unit)})</span></div><svg viewBox="0 0 ${W} ${H}" font-family="${FONT}" style="width:100%;height:auto">${g}</svg>`;
}

/* ---------- frise annuelle des stades ---------- */
function yearTimeline(date) {
  const y = +date.slice(0, 4), W = 1000, H = 92, ml = 6, mr = 6;
  const days = (new Date(y + 1, 0, 1) - new Date(y, 0, 1)) / 86400000;
  const X = d => ml + (diffDays(d, `${y}-01-01`) / days) * (W - ml - mr);
  let g = '';
  const bands = stageBands(y, y).filter(b => b.to >= `${y}-01-01` && b.from <= `${y}-12-31`);
  bands.forEach(b => {
    const f = b.from < `${y}-01-01` ? `${y}-01-01` : b.from, t = b.to > `${y}-12-31` ? `${y}-12-31` : b.to;
    const x1 = X(f), x2 = X(addDays(t, 1));
    g += `<rect x="${x1}" y="30" width="${Math.max(1, x2 - x1 - 2)}" height="34" rx="9" fill="${b.color}"/>`;
    if (x2 - x1 > 60) g += `<text x="${(x1 + x2) / 2}" y="51" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${esc(trunc(b.name, Math.floor((x2 - x1) / 7.2)))}</text>`;
  });
  for (let m = 0; m < 12; m++) { const d = `${y}-${pad(m + 1)}-01`; g += `<text x="${X(d) + 3}" y="82" font-size="11" fill="#6a7a70">${MONTHS[m]}</text><line x1="${X(d)}" x2="${X(d)}" y1="66" y2="72" stroke="#c9c6b4"/>`; }
  const tx = X(date);
  g += `<line x1="${tx}" x2="${tx}" y1="22" y2="68" stroke="#6b3fa0" stroke-width="2.5"/><path d="M${tx - 7} 14 L${tx + 7} 14 L${tx} 24 Z" fill="#6b3fa0"/><text x="${Math.min(W - 60, Math.max(60, tx))}" y="10" font-size="11" font-weight="700" fill="#6b3fa0" text-anchor="middle">Aujourd’hui</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" font-family="${FONT}">${g}</svg>`;
}
