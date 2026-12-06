'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (n, d = 2) => (n == null || n === '' || isNaN(n)) ? '—' : Number(n).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const COULEURS = { ASP1: '#2e7d32', ASP2: '#1565c0' };
const couleur = s => COULEURS[s] || '#8e24aa';

let token = localStorage.getItem('a360_token');
let user = null;
let map = null;
const canEdit = () => user && ['admin', 'responsable_agro'].includes(user.role);

function toast(msg, bad = false) {
  const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : '');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.add('hidden'), 4500);
}

async function api(path, opts = {}) {
  const h = { ...(opts.headers || {}) };
  if (token) h.Authorization = 'Bearer ' + token;
  if (opts.json !== undefined) { h['Content-Type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
  const r = await fetch('/api' + path, { ...opts, headers: h });
  if (r.status === 401 && path !== '/auth/login') { logout(); throw new Error('Session expirée'); }
  if (!r.ok) {
    let d = r.statusText;
    try { const j = await r.json(); d = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail); } catch (_) { /* ignore */ }
    throw new Error(d);
  }
  return r.status === 204 ? null : r.json();
}

async function download(path, name) {
  const r = await fetch('/api' + path, { headers: { Authorization: 'Bearer ' + token } });
  if (!r.ok) return toast('Export impossible', true);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// ───────── Connexion ─────────
function logout() { token = null; user = null; localStorage.removeItem('a360_token'); location.hash = ''; boot(); }

$('#loginForm').addEventListener('submit', async e => {
  e.preventDefault(); $('#loginErr').textContent = '';
  const f = new FormData(e.target);
  try {
    const r = await api('/auth/login', { method: 'POST', json: { email: f.get('email'), password: f.get('password') } });
    token = r.token; localStorage.setItem('a360_token', token); boot();
  } catch (err) { $('#loginErr').textContent = err.message; }
});
$('#logoutBtn').onclick = logout;
$('#menuBtn').onclick = () => $('#nav').classList.toggle('open');

async function boot() {
  if (!token) { $('#app').classList.add('hidden'); $('#login').classList.remove('hidden'); return; }
  try { user = await api('/auth/me'); } catch (_) { return; }
  $('#login').classList.add('hidden'); $('#app').classList.remove('hidden');
  $('#userInfo').textContent = `${user.nom} · ${user.role}`;
  route();
}

// ───────── Routage ─────────
const VIEWS = { dashboard: viewDashboard, parcelles: viewParcelles, recoltes: viewRecoltes, import: viewImport };
window.addEventListener('hashchange', route);
function route() {
  if (!user) return;
  const v = (location.hash.replace('#/', '') || 'dashboard');
  const name = VIEWS[v] ? v : 'dashboard';
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.v === name));
  $('#nav').classList.remove('open');
  if (map) { map.stop(); map.off(); map.remove(); map = null; }
  $('#main').innerHTML = '<p class="muted">Chargement…</p>';
  VIEWS[name]().catch(e => { $('#main').innerHTML = `<div class="alert">${esc(e.message)}</div>`; });
}

// ───────── Tableau de bord ─────────
async function viewDashboard() {
  const [ex, ctl, fc] = await Promise.all([api('/exploitation'), api('/controle-surfaces'), api('/parcelles')]);
  const ps = fc.features.map(f => f.properties);
  const somDecl = Number(ctl.somme_declaree_ha || 0);
  const totDecl = Number(ex.surface_totale_ha || 0);
  const ecart = somDecl - totDecl, tol = totDecl * 0.01;
  const aConfirmer = ps.filter(p => (p.surface_note || '').startsWith('À confirmer')).length;
  const sect = {};
  ps.forEach(p => { const s = p.secteur || '—'; (sect[s] ||= { n: 0, d: 0, k: 0, g: 0 }); const o = sect[s]; o.n++; o.d += Number(p.surface_declaree_ha || 0); o.k += Number(p.surface_calculee_ha || 0); o.g += p.a_geometrie ? 1 : 0; });
  const max = Math.max(1, ...ps.map(p => Math.max(Number(p.surface_declaree_ha || 0), Number(p.surface_calculee_ha || 0))));
  const alerts = [];
  if (ps.length !== ex.nb_parcelles_attendu) alerts.push(`${ps.length} parcelle(s) enregistrée(s) pour ${ex.nb_parcelles_attendu} attendues.`);
  if (Math.abs(ecart) > tol) alerts.push(`La somme des surfaces déclarées (${fmt(somDecl)} ha) diffère de la surface de l'exploitation (${fmt(totDecl)} ha) de ${fmt(ecart)} ha.`);
  if (ctl.avec_geometrie < ps.length) alerts.push(`${ps.length - ctl.avec_geometrie} parcelle(s) sans limites cartographiques : importez le KML ou dessinez-les.`);
  if (aConfirmer) alerts.push(`${aConfirmer} surface(s) déclarée(s) à confirmer (écriture peu lisible sur la feuille source).`);
  $('#main').innerHTML = `
    <h2>Tableau de bord</h2>
    <div class="grid kpis">
      <div class="card kpi"><div class="l">Surface exploitation (déclarée)</div><div class="v">${fmt(totDecl)} ha</div></div>
      <div class="card kpi"><div class="l">Somme parcelles (déclarée)</div><div class="v">${fmt(somDecl)} ha</div></div>
      <div class="card kpi"><div class="l">Somme parcelles (polygones)</div><div class="v">${ctl.avec_geometrie ? fmt(ctl.somme_calculee_ha) + ' ha' : '—'}</div></div>
      <div class="card kpi"><div class="l">Parcelles</div><div class="v">${ps.length} / ${esc(ex.nb_parcelles_attendu ?? '?')}</div></div>
      <div class="card kpi"><div class="l">Avec limites carte</div><div class="v">${ctl.avec_geometrie} / ${ps.length}</div></div>
    </div>
    ${alerts.length ? alerts.map(a => `<div class="alert">⚠️ ${esc(a)}</div>`).join('') : '<div class="alert ok">✅ Surfaces cohérentes.</div>'}
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">
      <div class="card"><h3>Par secteur</h3><div class="tablewrap"><table>
        <tr><th>Secteur</th><th class="n">Parcelles</th><th class="n">Déclarée (ha)</th><th class="n">Polygones (ha)</th></tr>
        ${Object.entries(sect).map(([s, o]) => `<tr><td>${esc(s)}</td><td class="n">${o.n}</td><td class="n">${fmt(o.d)}</td><td class="n">${o.g ? fmt(o.k) : '—'}</td></tr>`).join('')}
      </table></div></div>
      <div class="card bars"><h3>Surface par parcelle (ha)</h3>
        ${ps.map(p => `<div class="row"><span>${esc(p.code)}</span><span>
          <div class="bar" style="width:${Number(p.surface_declaree_ha || 0) / max * 100}%;background:${couleur(p.secteur)}" title="déclarée"></div>
          ${p.a_geometrie ? `<div class="bar d" style="width:${Number(p.surface_calculee_ha || 0) / max * 100}%;margin-top:2px" title="polygone"></div>` : ''}
        </span><span class="muted">${fmt(p.surface_declaree_ha)}</span></div>`).join('')}
        <p class="muted" style="font-size:12px">Barre foncée : surface déclarée · barre claire : surface calculée sur la carte.</p></div>
    </div>
    <p class="muted">Autres indicateurs (production, Brix, état hydrique…) : modules à venir ; ils s'afficheront ici dès que des données seront saisies ou importées.</p>`;
}

// ───────── Parcelles & carte ─────────
let P = { fc: null, group: null, sel: null, drawing: null };

async function viewParcelles() {
  P.fc = await api('/parcelles'); P.sel = null;
  $('#main').innerHTML = `
    <div class="maprow">
      <div id="map"></div>
      <div class="side">
        <div class="card">
          <div class="actions">
            ${canEdit() ? '<button class="btn primary small" id="newP">+ Nouvelle parcelle</button>' : ''}
            <button class="btn small" id="exCsv">CSV</button><button class="btn small" id="exKml">KML</button><button class="btn small" id="exGj">GeoJSON</button>
          </div>
          <div class="tablewrap"><table id="plist"></table></div>
        </div>
        <div class="card hidden" id="detail"></div>
      </div>
    </div>`;
  map = L.map('map', { zoomControl: true }).setView([0, 0], 2);
  const sat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    { maxZoom: 19, attribution: 'Imagerie © Esri, Maxar, Earthstar Geographics' }).addTo(map);
  const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' });
  L.control.layers({ 'Satellite': sat, 'Plan': osm }).addTo(map);
  L.control.scale({ metric: true, imperial: false }).addTo(map);
  P.group = L.featureGroup().addTo(map);
  $('#exCsv').onclick = () => download('/export/parcelles.csv', 'parcelles.csv');
  $('#exKml').onclick = () => download('/export/parcelles.kml', 'parcelles.kml');
  $('#exGj').onclick = () => download('/export/parcelles.geojson', 'parcelles.geojson');
  if (canEdit()) $('#newP').onclick = () => showForm(null);
  map.on(L.Draw.Event.CREATED, onDrawn);
  drawAll(true);
}

function drawAll(fit) {
  P.group.clearLayers();
  P.fc.features.forEach(f => {
    if (!f.geometry) return;
    const l = L.geoJSON(f, { style: { color: couleur(f.properties.secteur), weight: 2, fillOpacity: .25 } });
    l.bindTooltip(f.properties.code, { permanent: true, direction: 'center', className: 'lbl' });
    l.on('click', () => select(f.id, false));
    l.fid = f.id; P.group.addLayer(l);
  });
  if (fit && P.group.getLayers().length) map.fitBounds(P.group.getBounds().pad(.1), { animate: false });
  renderList();
}

function renderList() {
  $('#plist').innerHTML = `<tr><th>Code</th><th>Secteur</th><th class="n">Déclarée</th><th class="n">Carte</th></tr>` +
    P.fc.features.map(f => { const p = f.properties; return `<tr class="click ${P.sel === f.id ? 'sel' : ''}" data-id="${esc(f.id)}">
      <td><b>${esc(p.code)}</b>${p.nom ? ` <span class="muted">${esc(p.nom)}</span>` : ''}</td><td>${esc(p.secteur || '')}</td>
      <td class="n">${fmt(p.surface_declaree_ha)}</td><td class="n">${p.a_geometrie ? fmt(p.surface_calculee_ha) : '<span class="badge warn">à dessiner</span>'}</td></tr>`; }).join('');
  document.querySelectorAll('#plist tr.click').forEach(tr => tr.onclick = () => select(tr.dataset.id, true));
}

function select(id, zoom) {
  P.sel = id; renderList();
  const f = P.fc.features.find(x => x.id === id);
  if (zoom) { const l = P.group.getLayers().find(x => x.fid === id); if (l) map.fitBounds(l.getBounds().pad(.3), { animate: false }); }
  showForm(f);
}

function showForm(f) {
  const p = f ? f.properties : {}, ro = canEdit() ? '' : 'disabled';
  const d = $('#detail'); d.classList.remove('hidden');
  const ecart = p.a_geometrie && p.surface_declaree_ha ? Number(p.surface_calculee_ha) - Number(p.surface_declaree_ha) : null;
  d.innerHTML = `<h3>${f ? 'Parcelle ' + esc(p.code) : 'Nouvelle parcelle'}</h3>
    <form class="form" id="pform">
      <div class="row2"><label>Code<input name="code" value="${esc(p.code)}" required ${ro}></label>
        <label>Alias<input name="nom" value="${esc(p.nom)}" ${ro}></label></div>
      <div class="row2"><label>Secteur<input name="secteur" value="${esc(p.secteur)}" ${ro}></label>
        <label>Surface déclarée (ha)<input name="surface_declaree_ha" type="number" step="0.01" min="0" value="${esc(p.surface_declaree_ha)}" ${ro}></label></div>
      <label>Note sur la surface<input name="surface_note" value="${esc(p.surface_note)}" ${ro}></label>
      ${f ? `<p class="muted">Surface calculée sur la carte : <b>${p.a_geometrie ? fmt(p.surface_calculee_ha, 4) + ' ha' : 'aucune limite'}</b>
        ${ecart != null ? ` · écart ${ecart >= 0 ? '+' : ''}${fmt(ecart, 3)} ha` : ''}</p>` : '<p class="muted">Renseignez les champs puis dessinez la parcelle sur la carte.</p>'}
      ${canEdit() ? `<div class="actions">
        ${f ? '<button class="btn primary" type="submit">Enregistrer</button>' : '<button class="btn primary" type="submit">Dessiner sur la carte ▸</button>'}
        ${f ? `<button class="btn" type="button" id="geomBtn">${p.a_geometrie ? 'Modifier les limites' : 'Dessiner les limites'}</button>` : ''}
        ${f && user.role === 'admin' ? '<button class="btn danger" type="button" id="delBtn">Supprimer</button>' : ''}
        <button class="btn" type="button" id="closeBtn">Fermer</button></div>` : '<div class="actions"><button class="btn" type="button" id="closeBtn">Fermer</button></div>'}
    </form>`;
  $('#closeBtn').onclick = () => { stopEdit(); d.classList.add('hidden'); P.sel = null; renderList(); };
  if (!canEdit()) return;
  $('#pform').onsubmit = async e => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    const body = { code: fd.code.trim(), nom: fd.nom || null, secteur: fd.secteur || null,
      surface_declaree_ha: fd.surface_declaree_ha === '' ? null : Number(fd.surface_declaree_ha), surface_note: fd.surface_note || null };
    if (!f) { startDraw({ type: 'new', body }); return; }
    try { await api('/parcelles/' + f.id, { method: 'PATCH', json: body }); toast('Parcelle enregistrée'); await reload(f.id); }
    catch (err) { toast(err.message, true); }
  };
  if (f) {
    $('#geomBtn').onclick = () => p.a_geometrie ? startEdit(f) : startDraw({ type: 'geom', id: f.id });
    if ($('#delBtn')) $('#delBtn').onclick = async () => {
      if (!confirm(`Supprimer la parcelle ${p.code} ? (suppression logique, l'historique est conservé)`)) return;
      try { await api('/parcelles/' + f.id, { method: 'DELETE' }); toast('Parcelle supprimée'); d.classList.add('hidden'); await reload(); }
      catch (err) { toast(err.message, true); }
    };
  }
}

async function reload(selId) {
  stopEdit(); P.fc = await api('/parcelles'); drawAll(false);
  if (selId) { P.sel = selId; renderList(); showForm(P.fc.features.find(x => x.id === selId)); }
}

function startDraw(ctx) {
  stopEdit(); P.drawing = ctx;
  toast('Cliquez les angles de la parcelle sur la carte ; double-clic (ou dernier point) pour terminer.');
  new L.Draw.Polygon(map, { shapeOptions: { color: '#ffeb3b' }, allowIntersection: false }).enable();
}

async function onDrawn(e) {
  const ctx = P.drawing; if (!ctx) return;
  const geometry = e.layer.toGeoJSON().geometry; P.drawing = null;
  try {
    if (ctx.type === 'new') { const r = await api('/parcelles', { method: 'POST', json: { ...ctx.body, geometry } }); toast('Parcelle créée'); await reload(r.id); }
    else { await api('/parcelles/' + ctx.id, { method: 'PATCH', json: { geometry } }); toast('Limites enregistrées'); await reload(ctx.id); }
  } catch (err) { toast(err.message, true); }
}

let editing = null;
function startEdit(f) {
  stopEdit();
  const l = P.group.getLayers().find(x => x.fid === f.id); if (!l) return;
  const poly = l.getLayers()[0]; poly.editing.enable(); editing = { poly, id: f.id };
  const bar = document.createElement('div'); bar.className = 'actions'; bar.id = 'editBar';
  bar.innerHTML = '<button class="btn primary small" id="eSave">Enregistrer les limites</button><button class="btn small" id="eCancel">Annuler</button>';
  $('#detail').append(bar);
  $('#eCancel').onclick = () => reload(f.id);
  $('#eSave').onclick = async () => {
    try { await api('/parcelles/' + f.id, { method: 'PATCH', json: { geometry: poly.toGeoJSON().geometry } }); toast('Limites enregistrées (anciennes limites conservées)'); await reload(f.id); }
    catch (err) { toast(err.message, true); }
  };
}
function stopEdit() { if (editing) { try { editing.poly.editing.disable(); } catch (_) { /* ignore */ } editing = null; } const b = $('#editBar'); if (b) b.remove(); }

// ───────── Récoltes ─────────
async function viewRecoltes() {
  const first = await api('/recoltes/synthese');
  if (!first.campagnes.length) { $('#main').innerHTML = '<h2>Récoltes</h2><div class="alert">Aucune récolte enregistrée. Importez le classeur de suivi de récolte (menu Imports).</div>'; return; }
  const codes = [...new Set(first.campagnes.map(c => c.campagne))];
  let camp = codes[codes.length - 1];
  async function draw() {
    const d = await api('/recoltes/synthese?campagne=' + encodeURIComponent(camp));
    const cs = d.campagnes.filter(c => c.campagne === camp);
    const tot = cs.reduce((a, c) => a + Number(c.production_t), 0), brut = cs.reduce((a, c) => a + Number(c.production_brute_t), 0);
    const maxw = Math.max(1, ...d.hebdo.map(h => Number(h.net_kg)));
    const campsAll = codes, cell = (p, c, n) => { const m = d.matrice.find(x => x.parcelle === p && x.campagne === c && x.numero === n); return m ? fmt(m.rendement_t_ha, 2) : '—'; };
    const parcs = [...new Map(d.matrice.map(m => [m.parcelle, m.secteur])).entries()];
    $('#main').innerHTML = `<h2>Récoltes</h2>
      <label style="max-width:240px">Campagne<select id="campSel">${codes.map(c => `<option ${c === camp ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <div class="grid kpis" style="margin-top:12px">
        <div class="card kpi"><div class="l">Production nette (CAT 1)</div><div class="v">${fmt(tot, 1)} t</div></div>
        <div class="card kpi"><div class="l">Production brute (CAT 1 + 2)</div><div class="v">${fmt(brut, 1)} t</div></div>
        ${cs.map(c => `<div class="card kpi"><div class="l">${c.numero === 1 ? '1ère' : '2ème'} récolte · rendement net</div><div class="v">${fmt(c.rendement_t_ha, 2)} t/ha</div><div class="muted" style="font-size:12px">${fmt(c.production_t, 1)} t · ${c.nb_jours} jours · ${esc(c.premiere)} → ${esc(c.derniere)}</div></div>`).join('')}
      </div>
      <div class="card" style="margin-top:12px"><h3>Production nette par semaine (t)</h3><div class="bars">
        ${d.hebdo.map(h => `<div class="row"><span>${esc(h.semaine.slice(5))}${h.numero === 2 ? ' ²' : ''}</span><span><div class="bar" style="width:${Number(h.net_kg) / maxw * 100}%"></div></span><span class="muted">${fmt(Number(h.net_kg) / 1000, 1)}</span></div>`).join('')}
        <p class="muted" style="font-size:12px">Semaines (début lundi). ² = deuxième récolte.</p></div></div>
      <div class="card" style="margin-top:12px"><h3>Rendement net par parcelle (t/ha)</h3><div class="tablewrap"><table>
        <tr><th>Parcelle</th>${campsAll.map(c => `<th class="n">${esc(c)}<br>1ère</th>`).join('')}${campsAll.map(c => `<th class="n">${esc(c)}<br>2ème</th>`).join('')}</tr>
        ${parcs.map(([p, s]) => `<tr><td><b>${esc(p)}</b> <span class="muted">${esc(s || '')}</span></td>${campsAll.map(c => `<td class="n">${cell(p, c, 1)}</td>`).join('')}${campsAll.map(c => `<td class="n">${cell(p, c, 2)}</td>`).join('')}</tr>`).join('')}
      </table></div>
      <p class="muted" style="font-size:12px">Rendement = CAT 1 ÷ surface de référence de la parcelle. 2ème récolte = récolte à partir de juillet (règle du classeur d'origine).</p></div>`;
    $('#campSel').onchange = e => { camp = e.target.value; draw(); };
  }
  await draw();
}

// ───────── Import KML / KMZ ─────────
async function viewImport() {
  const fc = await api('/parcelles');
  const parcelles = fc.features.map(f => f.properties);
  $('#main').innerHTML = `<h2>Import KML / KMZ (Google Earth)</h2>
    ${canEdit() ? '' : '<div class="alert">Droits insuffisants pour importer.</div>'}
    <div class="drop"><p>Choisissez un fichier .kml ou .kmz contenant les polygones des parcelles.</p>
      <input type="file" id="kmlFile" accept=".kml,.kmz" ${canEdit() ? '' : 'disabled'}></div>
    <p class="muted">Rien n'est enregistré avant votre validation. Les anciennes limites d'une parcelle remplacée sont conservées dans son historique.</p>
    <div id="preview"></div>
    <h2 style="margin-top:28px">Import Excel – suivi Brix, yeux, turions</h2>
    <div class="drop"><p>Classeur avec une feuille « Base » (une ligne = une date × un bloc).</p>
      <label style="max-width:420px;margin:0 auto 10px">Que représente la colonne « Brix » ?
        <select id="brixType" ${canEdit() ? '' : 'disabled'}>
          <option value="racinaire">Brix racinaire</option>
          <option value="a_preciser">À préciser (à confirmer plus tard)</option>
          <option value="turion">Brix des turions</option></select></label>
      <input type="file" id="xlsFile" accept=".xlsx" ${canEdit() ? '' : 'disabled'}></div>
    <p class="muted">Aperçu d'abord : rien n'est enregistré avant votre validation. Une mesure déjà en base n'est jamais écrasée (doublon ignoré, différence consignée en conflit).</p>
    <div id="xlsPreview"></div>
    <h2 style="margin-top:28px">Import Excel – suivi de récolte</h2>
    <div class="drop"><p>Classeur avec une feuille « Base » (campagne, date, parcelle, CAT 1, CAT 2).</p>
      <input type="file" id="recFile" accept=".xlsx" ${canEdit() ? '' : 'disabled'}></div>
    <p class="muted">CAT 1 = récolte nette commerciale ; CAT 2 = déchets champs / déclassé (kg). Aperçu d'abord, aucun écrasement.</p>
    <div id="recPreview"></div>`;
  $('#recFile').onchange = async () => {
    const file = $('#recFile').files[0]; if (!file) return;
    $('#recPreview').innerHTML = '<p class="muted">Analyse du classeur…</p>';
    try { renderRecolteReport(await postRecolte(file, false), file); }
    catch (err) { $('#recPreview').innerHTML = `<div class="alert">${esc(err.message)}</div>`; }
  };
  $('#brixType').onchange = () => { if ($('#xlsFile').files[0]) $('#xlsFile').onchange(); };
  $('#xlsFile').onchange = async () => {
    const file = $('#xlsFile').files[0]; if (!file) return;
    $('#xlsPreview').innerHTML = '<p class="muted">Analyse du classeur…</p>';
    try { renderBrixReport(await postBrix(file, false), file); }
    catch (err) { $('#xlsPreview').innerHTML = `<div class="alert">${esc(err.message)}</div>`; }
  };
  $('#kmlFile').onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    try {
      const r = await api('/import/kml', { method: 'POST', body: fd });
      renderPreview(r, parcelles);
    } catch (err) { $('#preview').innerHTML = `<div class="alert">${esc(err.message)}</div>`; }
  };
}

function postBrix(file, commit) {
  const fd = new FormData(); fd.append('file', file); fd.append('commit', commit ? 'true' : 'false');
  fd.append('brix_type', $('#brixType').value);
  return api('/import/brix-xlsx', { method: 'POST', body: fd });
}

function postRecolte(file, commit) {
  const fd = new FormData(); fd.append('file', file); fd.append('commit', commit ? 'true' : 'false');
  return api('/import/recolte-xlsx', { method: 'POST', body: fd });
}

function renderRecolteReport(r, file) {
  const o = r.operations, camps = Object.entries(r.par_campagne);
  $('#recPreview').innerHTML = `
    ${r.deja_importe_le ? '<div class="alert">⚠️ Ce fichier a déjà été importé : il ne peut pas l\'être une seconde fois.</div>' : ''}
    <div class="grid kpis">
      <div class="card kpi"><div class="l">Lignes lues</div><div class="v">${r.lignes_lues}</div></div>
      <div class="card kpi"><div class="l">Période</div><div class="v" style="font-size:16px">${esc(r.dates.min)} → ${esc(r.dates.max)}</div></div>
      <div class="card kpi"><div class="l">Jours de récolte</div><div class="v">${o.inserer}</div></div>
      <div class="card kpi"><div class="l">Sans récolte (ignorées)</div><div class="v">${r.lignes_sans_recolte}</div></div>
    </div>
    <div class="card"><h3>Par campagne</h3><div class="tablewrap"><table>
      <tr><th>Campagne</th><th class="n">Jours-parcelles</th><th class="n">CAT 1 (t)</th><th class="n">CAT 2 (t)</th><th>Du</th><th>Au</th></tr>
      ${camps.map(([k, c]) => `<tr><td>${esc(k)}${r.campagnes_a_creer.includes(k) ? ' <span class="badge">nouvelle</span>' : ''}</td><td class="n">${c.lignes}</td><td class="n">${fmt(c.cat1_kg / 1000, 1)}</td><td class="n">${fmt(c.cat2_kg / 1000, 1)}</td><td>${esc(c.premiere)}</td><td>${esc(c.derniere)}</td></tr>`).join('')}
    </table></div></div>
    ${r.corrections_appliquees.length ? `<div class="alert">✏️ ${r.corrections_appliquees.length} valeur(s) corrigée(s) à l'import (original conservé et noté) :<br>${r.corrections_appliquees.map(c => esc(`${c.parcelle} ${c.date} : ${c.champ.toUpperCase()} ${c.original} → ${c.corrige} kg — ${c.raison}`)).join('<br>')}</div>` : ''}
    ${r.lignes_invalides.length ? `<div class="alert">⚠️ ${r.lignes_invalides.length} ligne(s) non importée(s) :<br>${r.lignes_invalides.slice(0, 6).map(x => esc(`ligne ${x.ligne} (${x.parcelle} ${x.date}) : ${x.raison}`)).join('<br>')}</div>` : ''}
    ${Object.keys(r.ecarts_surface).length ? `<div class="alert">ℹ️ La « surface saisie » du classeur diffère de la surface de référence pour ${Object.values(r.ecarts_surface).reduce((a, b) => a + b, 0)} ligne(s) (${esc(Object.keys(r.ecarts_surface).join(', '))}). Elle n'est <b>pas</b> utilisée : les rendements se calculent sur la surface de référence de la parcelle.</div>` : ''}
    ${o.conflit ? `<div class="alert">⚠️ ${o.conflit} conflit(s) : la valeur existante est gardée.</div>` : ''}
    <div class="actions"><button class="btn primary" id="recCommit" ${o.inserer && !r.deja_importe_le && canEdit() ? '' : 'disabled'}>Importer ${o.inserer} jour(s) de récolte</button></div>`;
  $('#recCommit').onclick = async () => {
    $('#recCommit').disabled = true;
    try { const d = await postRecolte(file, true); toast(`Import terminé : ${d.lignes_inserees} jour(s) de récolte`); renderRecolteReport({ ...d, deja_importe_le: true }, file); }
    catch (err) { toast(err.message, true); $('#recCommit').disabled = false; }
  };
}

function renderBrixReport(r, file) {
  const o = r.operations, tot = k => ({ i: o[k].inserer, d: o[k].doublon, c: o[k].conflit });
  const lab = { brix: 'Brix', brix_blanc: 'Brix blanc', turions_yeux: 'Yeux / turions / couronnes' };
  const plage = Object.entries(r.hors_plage).map(([k, n]) => `${n} ${k.replace('_', ' ')}`).join(', ');
  const nInserer = Object.values(o).reduce((a, x) => a + x.inserer, 0);
  const ligne = (t, n) => `<tr><td>${esc(t)}</td><td class="n">${n}</td></tr>`;
  $('#xlsPreview').innerHTML = `
    ${r.deja_importe_le ? '<div class="alert">⚠️ Ce fichier a déjà été importé : il ne peut pas l\'être une seconde fois.</div>' : ''}
    <div class="grid kpis">
      <div class="card kpi"><div class="l">Lignes lues</div><div class="v">${r.lignes_lues}</div></div>
      <div class="card kpi"><div class="l">Période</div><div class="v" style="font-size:16px">${esc(r.dates.min)} → ${esc(r.dates.max)}</div></div>
      <div class="card kpi"><div class="l">Dates · parcelles</div><div class="v">${r.dates.nombre} · ${Object.keys(r.blocs).length}</div></div>
      <div class="card kpi"><div class="l">Mesures à enregistrer</div><div class="v">${nInserer}</div></div>
    </div>
    <div class="card"><h3>Mesures</h3><div class="tablewrap"><table>
      <tr><th>Type</th><th class="n">Nouvelles</th><th class="n">Déjà en base</th><th class="n">Conflits</th></tr>
      ${Object.keys(lab).map(k => { const t = tot(k); return `<tr><td>${lab[k]}</td><td class="n">${t.i}</td><td class="n">${t.d}</td><td class="n">${t.c}</td></tr>`; }).join('')}
    </table></div></div>
    ${Object.keys(r.blocs_inconnus).length ? `<div class="alert">⚠️ Blocs inconnus ignorés : ${esc(Object.entries(r.blocs_inconnus).map(([k, n]) => k + ' (' + n + ')').join(', '))}</div>` : ''}
    ${r.lignes_invalides.length ? `<div class="alert">⚠️ ${r.lignes_invalides.length}+ ligne(s) rejetée(s) : ${esc(r.lignes_invalides.slice(0, 5).map(x => 'ligne ' + x.ligne + ' (' + x.raison + ')').join(' ; '))}</div>` : ''}
    ${plage ? `<div class="alert">ℹ️ Valeurs hors des plages plausibles du classeur : ${esc(plage)}. Elles sont <b>conservées</b> et marquées « hors plage » (à vérifier) ; rien n'est supprimé.</div>` : ''}
    ${r.couronnes_supposees ? `<div class="alert">ℹ️ ${r.couronnes_supposees} ligne(s) dont le nombre de couronnes était « supposé » dans le classeur : ce nombre n'est pas importé (laissé vide).</div>` : ''}
    ${r.valeurs_non_entieres.length ? `<div class="alert">ℹ️ Valeurs décimales inhabituelles pour des yeux/turions (conservées telles quelles, à vérifier) : ${esc(r.valeurs_non_entieres.slice(0, 7).map(x => x.bloc + ' ' + x.date + ' ' + x.champ + '=' + x.valeur).join(' ; '))}</div>` : ''}
    ${(r.inversions_probables || []).length ? `<div class="alert">⚠️ ${r.inversions_probables.length} paire(s) de blocs avec yeux et turions inversés l'un par rapport à l'autre (à vérifier sur la source ; <b>non modifiées</b>) : ${esc(r.inversions_probables.map(x => x.date + ' ' + x.blocs.join('/')).join(' ; '))}</div>` : ''}
    ${r.exemples_conflits.length ? `<div class="alert">⚠️ ${o.brix.conflit + o.brix_blanc.conflit + o.turions_yeux.conflit} conflit(s) : la valeur existante est gardée, la valeur du fichier est consignée.</div>` : ''}
    <div class="actions"><button class="btn primary" id="xlsCommit" ${nInserer && !r.deja_importe_le && canEdit() ? '' : 'disabled'}>Importer ${nInserer} mesure(s)</button></div>`;
  $('#xlsCommit').onclick = async () => {
    $('#xlsCommit').disabled = true;
    try { const d = await postBrix(file, true); toast(`Import terminé : ${d.lignes_inserees} mesure(s) enregistrée(s)`); renderBrixReport({ ...d, deja_importe_le: true }, file); }
    catch (err) { toast(err.message, true); $('#xlsCommit').disabled = false; }
  };
}

function renderPreview(r, parcelles) {
  const ign = r.ignores, notes = [];
  if (ign.points) notes.push(`${ign.points} point(s) ignoré(s) (seuls les polygones sont importés)`);
  if (ign.lignes) notes.push(`${ign.lignes} ligne(s) ignorée(s)`);
  if (ign.polygones_invalides) notes.push(`${ign.polygones_invalides} polygone(s) illisible(s)`);
  const ok = r.items.filter(i => !i.erreur);
  const opts = sel => `<option value="skip">Ignorer</option><option value="create" ${sel === 'create' ? 'selected' : ''}>Créer une nouvelle parcelle</option>` +
    parcelles.map(p => `<option value="${esc(p.id)}" ${sel === p.id ? 'selected' : ''}>Associer à ${esc(p.code)}${p.nom ? ' (' + esc(p.nom) + ')' : ''}</option>`).join('');
  $('#preview').innerHTML = `
    ${r.deja_importe_le ? '<div class="alert">⚠️ Ce fichier a déjà été importé.</div>' : ''}
    ${notes.length ? `<div class="alert">ℹ️ ${esc(notes.join(' · '))}</div>` : ''}
    <div class="card"><h3>${ok.length} polygone(s) trouvé(s)</h3><div class="tablewrap"><table>
      <tr><th>Nom dans le fichier</th><th class="n">Surface (ha)</th><th class="n">Déclarée (ha)</th><th>Action</th><th>Code si création</th></tr>
      ${r.items.map((i, k) => i.erreur ? `<tr><td>${esc(i.name)}</td><td colspan="4"><span class="badge warn">${esc(i.erreur)}</span></td></tr>` : `
        <tr data-k="${k}"><td>${esc(i.name)}${i.valide_origine ? '' : ' <span class="badge warn" title="Polygone réparé automatiquement">réparé</span>'}</td>
        <td class="n">${fmt(i.surface_ha, 4)}</td><td class="n">${fmt(i.surface_declaree_ha)}</td>
        <td><select class="act">${opts(i.parcelle_id || 'create')}</select></td>
        <td><input class="code" value="${esc(i.name)}" ${i.parcelle_id ? 'disabled' : ''}></td></tr>`).join('')}
    </table></div>
    <div class="actions"><button class="btn primary" id="commit" ${ok.length ? '' : 'disabled'}>Valider l'import</button></div></div>`;
  document.querySelectorAll('#preview tr[data-k]').forEach(tr => {
    const s = tr.querySelector('.act'), c = tr.querySelector('.code');
    s.onchange = () => { c.disabled = s.value !== 'create'; };
  });
  $('#commit').onclick = async () => {
    const items = [];
    document.querySelectorAll('#preview tr[data-k]').forEach(tr => {
      const i = r.items[tr.dataset.k], v = tr.querySelector('.act').value;
      items.push(v === 'skip' ? { name: i.name, action: 'ignorer', geometry: i.geometry }
        : v === 'create' ? { name: i.name, action: 'creer', code: tr.querySelector('.code').value.trim(), geometry: i.geometry }
          : { name: i.name, action: 'associer', parcelle_id: v, geometry: i.geometry });
    });
    try {
      const d = await api('/import/kml/commit', { method: 'POST', json: { sha256: r.sha256, nom_fichier: r.nom_fichier || 'import.kml', items } });
      toast(`Import terminé : ${d.associees} associée(s), ${d.creees} créée(s), ${d.ignorees} ignorée(s)`);
      location.hash = '#/parcelles';
    } catch (err) { toast(err.message, true); }
  };
}

boot();
