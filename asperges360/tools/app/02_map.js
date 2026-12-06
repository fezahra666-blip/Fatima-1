// ═════════ Carte : vannes colorées par couche, légende, image PNG ═════════
function show(v) {
  $$('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  $$('.view').forEach(s => s.classList.toggle('on', s.id === 'v-' + v));
  if (v === 'carte') setTimeout(() => { map.invalidateSize(); fillOpt(true); colorize(); }, 50);
  if (v === 'saisie') viewSaisie(); if (v === 'suivi') viewSuivi(); if (v === 'meteo') viewMeteo(); if (v === 'plus') viewPlus();
}
$$('nav button').forEach(b => b.onclick = () => show(b.dataset.v));

const map = L.map('map');
L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Imagerie © Esri' }).addTo(map);
const gV = L.layerGroup().addTo(map), gP = L.layerGroup().addTo(map);
let vPoly = {}, pLine = {};
const bounds = L.latLngBounds(P.flatMap(p => p.geometry.coordinates.flatMap(poly => poly[0].map(q => [q[1], q[0]]))));
map.fitBounds(bounds, { padding: [10, 10] });
function buildMap() {
  gV.clearLayers(); gP.clearLayers(); vPoly = {}; pLine = {};
  P.forEach(p => {
    vPoly[p.code] = VAN[p.code].map(v => {
      const l = L.polygon(v.ring.map(q => [q[1], q[0]]), { color: '#fff', weight: 1, fillOpacity: .62 }).addTo(gV);
      l.bindTooltip('', { permanent: true, direction: 'center', className: 'lbl vl' }); l.bindPopup(() => vpopup(p.code, v.k)); return l;
    });
    const o = L.geoJSON({ type: 'Feature', geometry: p.geometry }, { style: { color: '#222', weight: 2.5, fill: false, interactive: false } }).addTo(gP);
    o.bindTooltip(p.code, { permanent: true, direction: 'center', className: 'lbl pl' }); pLine[p.code] = o;
  });
}
buildMap();
const zoomCls = () => map.getContainer().classList.toggle('zhi', map.getZoom() >= 16);
map.on('zoomend', zoomCls); zoomCls();

const LAYERS = [['stade', 'Stade phénologique'], ['brix', 'Dernier Brix racinaire'], ['rend', 'Rendement récolte'], ['zone', 'Zones (faible / moyenne / normale…)'],
  ['hum', 'Humidité du sol'], ['trt', 'Traitements (par vanne)'], ['irr', 'Irrigation (par vanne)'], ['fert', 'Fertigation (par vanne)']];
$('#lay').innerHTML = LAYERS.map(o => `<option value="${o[0]}">${o[1]}</option>`).join('');
$('#lay').onchange = () => { fillOpt(); colorize(); }; $('#layOpt').onchange = colorize;
function evOptions(kind) {
  const arr = S[kind].slice().sort((a, b) => a.d < b.d ? 1 : -1), mons = []; let m = monday(today());
  for (let i = 0; i < 10; i++) { mons.push(m); m = addDays(m, -7); }
  return '<option value="">Dernier évènement</option>' + mons.map(m => `<option value="W:${m}">Semaine du ${dfr(m)} au ${dfr(addDays(m, 6))}</option>`).join('') +
    arr.slice(0, 20).map(x => `<option value="E:${x.id}">${x.d} · ${esc(evKey(kind, x))}${x.statut === 'prevu' ? ' ⏳' : ''}</option>`).join('');
}
function fillOpt(keep) {
  const m = $('#lay').value, o = $('#layOpt'), old = o.value; o.style.display = ['rend', 'zone', 'hum', 'trt', 'irr', 'fert'].includes(m) ? '' : 'none';
  if (m === 'rend') { const c = campagnes(); o.innerHTML = c.map(x => `<option>${x}</option>`).join(''); o.value = keep && c.includes(old) ? old : c[c.length - 1]; return; }
  if (m === 'zone') o.innerHTML = '<option value="">Catégorie dominante</option>' + S.cfg.zc.map((z, i) => `<option value="${i}">${esc(z.n)} (%)</option>`).join('');
  else if (m === 'hum') o.innerHTML = '<option value="20">À 20 cm</option><option value="40">À 40 cm</option>';
  else if (['trt', 'irr', 'fert'].includes(m)) o.innerHTML = evOptions(m);
  if (keep && [...o.options].some(x => x.value === old)) o.value = old;
}
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, k) => { const x = hex(a), y = hex(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * k)).join(',')})`; };
const ramp = (v, lo, hi) => mix('#f4e7a0', '#2b7a3a', hi > lo ? (v - lo) / (hi - lo) : 1);
const GREY = '#9aa5a0';
let cur = { title: '', cv: {}, pl: {}, vm: false, items: [], notes: [] };

function colorize() {
  const m = $('#lay').value, o = $('#layOpt').value, cv = {}, pl = {}; let title = '', items = [], notes = [], vm = false;
  const whole = (code, c, l, i) => { cv[code] = VAN[code].map(() => ({ c, l: '', i })); pl[code] = l; };
  const gradItem = (a, b, t) => ({ g: `linear-gradient(90deg,${a},${b})`, t });
  if (m === 'stade') {
    title = 'Stade phénologique'; const used = new Set();
    P.forEach(p => { const s = lastOf(stades(), p.code); if (s) { used.add(s.s); whole(p.code, STN[s.s][2], p.code, `Stade : <b>${STN[s.s][1]}</b> (depuis le ${s.d})`); } else whole(p.code, GREY, p.code, 'Stade : non saisi'); });
    items = STADES.filter(s => used.has(s[0])).map(s => ({ c: s[2], t: s[1] })).concat([{ c: GREY, t: 'non saisi' }]);
  } else if (m === 'brix' || m === 'rend' || m === 'hum') {
    const v = {}; let unit = '';
    if (m === 'brix') { title = 'Dernier Brix racinaire (°Brix)'; unit = '°Brix'; P.forEach(p => { const b = lastOf(brix(), p.code, x => x.t === 'racinaire'); if (b) v[p.code] = [b.v, b.d]; }); }
    if (m === 'rend') { title = `Rendement net CAT 1 – campagne ${o} (t/ha)`; unit = 't/ha'; P.forEach(p => { const r = rendement(p.code, o); if (r != null) v[p.code] = [r, o]; }); }
    if (m === 'hum') { title = `Humidité du sol à ${o} cm (%)`; unit = '%'; P.forEach(p => { const h = lastOf(S.hum, p.code, x => x['h' + o] != null); if (h) v[p.code] = [h['h' + o], h.d]; }); }
    const vs = Object.values(v).map(x => x[0]), lo = Math.min(...vs), hi = Math.max(...vs);
    P.forEach(p => { const x = v[p.code]; x ? whole(p.code, ramp(x[0], lo, hi), `${p.code}<br>${fmt(x[0], m === 'rend' ? 1 : 1)}`, `${title} : <b>${fmt(x[0], 2)} ${unit}</b> (${x[1]})`) : whole(p.code, GREY, p.code, 'Pas de donnée'); });
    if (vs.length) items = [gradItem('#f4e7a0', '#2b7a3a', `${fmt(lo, 1)} → ${fmt(hi, 1)} ${unit} (échelle relative à cette carte)`)];
  } else if (m === 'zone') {
    const cats = S.cfg.zc, ci = o === '' ? null : +o; title = ci === null ? 'Zones : catégorie dominante par parcelle' : `${cats[ci].n} (% de la parcelle)`;
    P.forEach(p => { const z = lastOf(S.zone, p.code); if (!z) return whole(p.code, GREY, p.code, 'Zones : non saisi');
      const ent = cats.map((c, i) => [c, z.vals[c.n]]).filter(e => e[1] != null), all = ent.map(e => `${esc(e[0].n)} : ${fmt(e[1], 0)} % (${fmt(e[1] / 100 * p.declaree)} ha)`).join('<br>') + `<br><span class="muted">saisie du ${z.d}</span>`;
      if (ci === null) { const top = ent.sort((a, b) => b[1] - a[1])[0]; top ? whole(p.code, top[0].c, `${p.code}<br>${esc(top[0].n.replace('Zone ', ''))} ${fmt(top[1], 0)}%`, all) : whole(p.code, GREY, p.code, all); }
      else { const val = z.vals[cats[ci].n]; val == null ? whole(p.code, GREY, p.code, all) : whole(p.code, mix('#f2f2f2', cats[ci].c, .2 + .8 * Math.min(1, val / 100)), `${p.code}<br>${fmt(val, 0)}%`, all); } });
    items = ci === null ? cats.map(c => ({ c: c.c, t: c.n })).concat([{ c: GREY, t: 'non saisi' }]) : [gradItem('#f2f2f2', cats[ci].c, '0 % → 100 % de la parcelle')];
  } else {
    const kind = m; vm = true; const arr = S[kind].slice().sort((a, b) => a.d < b.d ? -1 : 1); let evs, tt = EVN[kind];
    if (o.startsWith('W:')) { evs = arr.filter(x => x.d >= o.slice(2) && x.d <= addDays(o.slice(2), 6)); title = `${tt} – semaine du ${dfr(o.slice(2))} au ${dfr(addDays(o.slice(2), 6))}`; }
    else if (o.startsWith('E:')) { evs = arr.filter(x => x.id === o.slice(2)); title = `${tt} du ${evs[0] ? evs[0].d : ''}`; }
    else { const done = arr.filter(x => x.statut !== 'prevu'); evs = (done.length ? done : arr).slice(-1); title = evs[0] ? `${tt} – dernier : ${evs[0].d}` : `${tt} : aucun saisi`; }
    const keys = [...new Set(evs.map(x => evKey(kind, x)))], col = k => PAL[keys.indexOf(k) % PAL.length], used = {};
    P.forEach(p => { let n = 0; cv[p.code] = VAN[p.code].map(v => {
      const hit = evs.filter(x => x.items.some(it => it.p === p.code && it.v.includes(v.k))); if (!hit.length) return { c: GREY, l: '', i: 'Non concerné' };
      n++; const k = evKey(kind, hit[hit.length - 1]); (used[k] = used[k] || new Set()).add(vname(p.code, v.k));
      return { c: col(k), l: k.slice(0, 12), i: hit.map(x => `${x.d} · <b>${esc(evKey(kind, x))}</b>${x.dose ? ' (' + esc(x.dose) + ')' : ''}${x.statut === 'prevu' ? ' ⏳ prévu' : ''}`).join('<br>') }; });
      pl[p.code] = `${p.code}<br>${n}/${nV(p.code)}`; });
    items = keys.map(k => { const s = used[k] ? used[k].size : 0, ha = [...(used[k] || [])].reduce((a, id) => a + haV(id.split('-')[0]), 0); return { c: col(k), t: `${k} : ${s} vanne(s), ${fmt(ha)} ha` }; }).concat([{ c: GREY, t: 'non concerné' }]);
    notes = evs.map(x => `${x.d} · ${evKey(kind, x)}${x.dose ? ' (' + x.dose + ')' : ''} : ` + x.items.map(it => `${it.p} V${it.v.join(',V')}`).join(' ; ') + (x.statut === 'prevu' ? ' [prévu]' : ''));
  }
  P.forEach(p => { VAN[p.code].forEach((v, i) => { const c = cv[p.code][i], l = vPoly[p.code][i]; l.setStyle({ fillColor: c.c, fillOpacity: .62, color: '#fff' }); l.setTooltipContent(c.l ? `${vname(p.code, v.k)}<br>${esc(c.l)}` : vname(p.code, v.k)); }); pLine[p.code].setTooltipContent(pl[p.code] || p.code); });
  map.getContainer().classList.toggle('vm', vm); cur = { title, cv, pl, vm, items, notes };
  $('#legend').innerHTML = items.map(i => `<span>${i.g ? `<i class="grad" style="background:${i.g}"></i>` : `<i class="sw" style="background:${i.c}"></i>`}${esc(i.t)}</span>`).join('') || '&nbsp;';
}
function vpopup(code, k) {
  const p = PB[code], c = (cur.cv[code] || [])[k - 1];
  return `<b>${code} · V${k}</b> (${fmt(haV(code))} ha) · ${p.secteur}<br>${c ? c.i : ''}<br><a href="#" onclick="openParcelle('${code}');return false">Voir le suivi →</a>`;
}
window.openParcelle = code => { map.closePopup(); sel = code; show('suivi'); };

// Image de la carte : vannes + parcelles + étiquettes + légende + détail, dessinés sans tuiles satellite
function renderPng() {
  const W = 2000, pad = 70, MH = 1500, top = 150, all = P.flatMap(p => VAN[p.code].flatMap(v => v.ring));
  const lon0 = Math.min(...all.map(a => a[0])), lon1 = Math.max(...all.map(a => a[0])), lat0 = Math.min(...all.map(a => a[1])), lat1 = Math.max(...all.map(a => a[1]));
  const k = Math.cos((lat0 + lat1) / 2 * Math.PI / 180), w = (lon1 - lon0) * k, h = lat1 - lat0, sc = Math.min((W - 2 * pad) / w, MH / h), mw = w * sc, mh = h * sc;
  const wrap = (s, n) => { const o = []; while (s.length > n) { let i = s.lastIndexOf(' ', n); if (i < 20) i = n; o.push(s.slice(0, i)); s = '   ' + s.slice(i).trim(); } o.push(s); return o; };
  const noteLines = cur.notes.flatMap(t => wrap(t, 130)), rows = cur.items.length + noteLines.length + (noteLines.length ? 1 : 0);
  const cv = document.createElement('canvas'); cv.width = Math.round(Math.max(W, mw + 2 * pad)); cv.height = Math.round(top + mh + 40 + rows * 36 + 80); const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  const ox = (cv.width - mw) / 2, X = lo => ox + (lo - lon0) * k * sc, Y = la => top + (lat1 - la) * sc;
  g.fillStyle = '#2f6b3a'; g.fillRect(0, 0, cv.width, 90); g.fillStyle = '#fff'; g.font = 'bold 40px sans-serif'; g.fillText('Asperges 360', pad, 60);
  g.fillStyle = '#1f2a1f'; g.font = 'bold 34px sans-serif'; g.fillText(cur.title, pad, 132);
  const path = ring => { g.beginPath(); ring.forEach((q, i) => i ? g.lineTo(X(q[0]), Y(q[1])) : g.moveTo(X(q[0]), Y(q[1]))); g.closePath(); };
  const cen = ring => [X(sum(ring.map(q => q[0])) / ring.length), Y(sum(ring.map(q => q[1])) / ring.length)];
  const text = (lines, cx, cy, size) => { g.textAlign = 'center'; g.font = `bold ${size}px sans-serif`; g.lineJoin = 'round';
    lines.forEach((t, i) => { const y = cy + i * (size + 4) - (lines.length - 1) * (size + 4) / 2 + size / 3; g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,.92)'; g.strokeText(t, cx, y); g.fillStyle = '#000'; g.fillText(t, cx, y); }); g.textAlign = 'left'; };
  P.forEach(p => VAN[p.code].forEach((v, i) => { path(v.ring); g.fillStyle = cur.cv[p.code][i].c; g.fill(); g.strokeStyle = '#666'; g.lineWidth = 1.2; g.stroke(); }));
  P.forEach(p => p.geometry.coordinates.forEach(poly => { path(poly[0]); g.strokeStyle = '#111'; g.lineWidth = 4; g.stroke(); }));
  if (cur.vm) P.forEach(p => VAN[p.code].forEach((v, i) => { const c = cur.cv[p.code][i], [cx, cy] = cen(v.ring); text([vname(p.code, v.k)].concat(c.l ? [c.l] : []), cx, cy, 15); }));
  else P.forEach(p => { const ring = p.geometry.coordinates[0][0], [cx, cy] = cen(ring); text((cur.pl[p.code] || p.code).split('<br>'), cx, cy, 28); });
  let y = top + mh + 50; g.font = '28px sans-serif';
  cur.items.forEach(it => { if (it.g) { const gr = g.createLinearGradient(pad, 0, pad + 120, 0), m = it.g.match(/#[0-9a-f]{6}/gi); gr.addColorStop(0, m[0]); gr.addColorStop(1, m[1]); g.fillStyle = gr; } else g.fillStyle = it.c; g.fillRect(pad, y - 22, it.g ? 120 : 30, 26); g.fillStyle = '#222'; g.fillText(it.t, pad + (it.g ? 135 : 42), y); y += 36; });
  if (noteLines.length) { y += 6; g.font = 'bold 24px sans-serif'; g.fillStyle = '#222'; g.fillText('Détail', pad, y); y += 36; g.font = '23px sans-serif'; noteLines.forEach(t => { g.fillText(t, pad, y); y += 32; }); }
  g.font = '22px sans-serif'; g.fillStyle = '#777'; g.fillText(`Carte du ${today()} · surfaces déclarées par l'exploitation · vannes : découpage schématique en parts égales`, pad, cv.height - 26);
  return cv;
}
async function shareCanvas(cv, name, title) {
  const b = await new Promise(r => cv.toBlob(r, 'image/png')), f = new File([b], name, { type: 'image/png' });
  try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title }); return; } } catch (e) { if (e.name === 'AbortError') return; }
  download(b, name); toast('Image enregistrée');
}
$('#png').onclick = () => shareCanvas(renderPng(), `asperges360_carte_${$('#lay').value}_${today()}.png`, cur.title);
