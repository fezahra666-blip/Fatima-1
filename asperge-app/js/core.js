'use strict';
/* =====================================================================
   CORE : utilitaires, état, stockage, calculs, couches de carte, alertes
   ===================================================================== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => ymd(new Date());
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
const diffDays = (a, b) => Math.round((parseD(a) - parseD(b)) / 86400000);
const fmtD = s => s ? s.slice(8) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '—';
const fmtDM = s => s.slice(8) + '/' + s.slice(5, 7);
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MONTHS_L = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];
const DAYS_L = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const dow = s => (parseD(s).getDay() + 6) % 7;
const weekStart = s => addDays(s, -dow(s));
function isoWeek(s) {
  const d = parseD(s); d.setHours(12);
  const t = new Date(d); t.setDate(t.getDate() + 3 - ((t.getDay() + 6) % 7));
  const w1 = new Date(t.getFullYear(), 0, 4);
  return { w: 1 + Math.round(((t - w1) / 86400000 - 3 + ((w1.getDay() + 6) % 7)) / 7), y: t.getFullYear() };
}
const nf = (v, d = 2) => (v === null || v === undefined || isNaN(v)) ? '—' : Number(v).toLocaleString('fr-FR', { maximumFractionDigits: d, minimumFractionDigits: 0 });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s;
const sum = a => a.reduce((x, y) => x + y, 0);
const mean = a => a.length ? sum(a) / a.length : null;
const num = v => (v === '' || v === null || v === undefined || isNaN(+v)) ? null : +v;

/* ---------- icônes ---------- */
const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  cloud: '<path d="M7 18a4 4 0 0 1-.5-7.97A6 6 0 0 1 18 9a4.5 4.5 0 0 1 0 9z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/>',
  bell: '<path d="M18 16V11a6 6 0 0 0-12 0v5l-2 2h16z"/><path d="M10 21a2 2 0 0 0 4 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4A2 2 0 0 0 19 18l-5-9V3"/><path d="M7.5 15h9"/>',
  fert: '<path d="M12 21v-9"/><path d="M12 12c0-4 3-6 7-6 0 4-3 6-7 6z"/><path d="M12 14c0-3-2.5-5-6-5 0 3.500 2.500 5 6 5z"/>',
  bag: '<path d="M6 8h12l1 12H5z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  hoe: '<path d="M5 21L15 7"/><path d="M13 5c3-2 6-1 7 1-3 0-5 1-7 4z"/>',
  spear: '<path d="M12 21V9"/><path d="M12 3c2.200 1.500 2.500 4 0 6-2.500-2-2.200-4.500 0-6z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  tool: '<path d="M14.700 6.300a4 4 0 0 0-5.400 5.400L3 18l3 3 6.300-6.300a4 4 0 0 0 5.400-5.400l-2.600 2.600-2.400-.6-.6-2.400z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M4 20h16"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevL: '<path d="M15 5l-7 7 7 7"/>',
  chevR: '<path d="M9 5l7 7-7 7"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.600"/><path d="M21 16l-5-5-9 9"/>',
  print: '<path d="M6 9V3h12v6M6 18H4v-7h16v7h-2M7 14h10v7H7z"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.500v.01"/>',
  temp: '<path d="M14 14.800V5a2 2 0 0 0-4 0v9.800a4 4 0 1 0 4 0z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  refresh: '<path d="M20 11a8 8 0 1 0-2.300 5.700M20 4v7h-7"/>'
};
const ico = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${ICONS[n] || ''}</svg>`;

/* ---------- configuration métier ---------- */
const TYPES = {
  traitement: { label: 'Traitement', color: '#7c4dbd', icon: 'flask' },
  irrigation: { label: 'Irrigation', color: '#1e88c9', icon: 'drop' },
  fertigation: { label: 'Fertigation', color: '#00a38c', icon: 'fert' },
  engrais: { label: 'Engrais (fond)', color: '#c98a1b', icon: 'bag' },
  desherbage: { label: 'Désherbage', color: '#7d8f2a', icon: 'hoe' },
  recolte: { label: 'Récolte', color: '#2f8f4e', icon: 'spear' },
  observation: { label: 'Observation', color: '#d1495b', icon: 'eye' },
  travaux: { label: 'Travaux / fanage', color: '#5d7a8c', icon: 'tool' }
};
const FAMILLES = ['Fongicide', 'Insecticide', 'Herbicide', 'Acaricide', 'Biostimulant', 'Autre'];
const OBS = {
  vigueur: {
    label: 'Vigueur / zones', value: 'Mesure (ex. nb de turions)', levels: [
      ['faible', 'Zone faible', '#e4572e'], ['moyenne', 'Zone moyenne', '#f2a541'], ['normale', 'Zone normale', '#7cb342'], ['forte', 'Zone forte', '#1f7a3a']]
  },
  adventices: {
    label: 'Mauvaises herbes', value: 'Recouvrement (%)', levels: [
      ['aucune', 'Propre', '#7cb342'], ['faible', 'Faible', '#f2d04b'], ['moyenne', 'Moyenne', '#f2a541'], ['forte', 'Forte', '#c0392b']]
  },
  sanitaire: {
    label: 'Maladies & ravageurs', value: 'Plants touchés (%)', levels: [
      ['absent', 'Absent', '#7cb342'], ['faible', 'Faible', '#f2d04b'], ['moyen', 'Moyen', '#f2a541'], ['fort', 'Fort', '#c0392b']]
  }
};
const FIELDS = {
  traitement: [
    { k: 'produit', l: 'Produit', t: 'text', list: 'produits', req: 1 },
    { k: 'famille', l: 'Famille', t: 'select', o: FAMILLES },
    { k: 'dose', l: 'Dose', t: 'number' },
    { k: 'unite', l: 'Unité', t: 'select', o: ['L/ha', 'kg/ha', 'mL/hl', 'g/hl'] },
    { k: 'bouillie', l: 'Bouillie (L/ha)', t: 'number' },
    { k: 'dar', l: 'DAR (jours)', t: 'number' },
    { k: 'cible', l: 'Cible (maladie / ravageur)', t: 'text', list: 'cibles' }],
  irrigation: [
    { k: 'heures', l: 'Durée par vanne (h)', t: 'number', req: 1 },
    { k: 'volume', l: 'Volume par vanne (m³)', t: 'number' }],
  fertigation: [
    { k: 'produit', l: 'Engrais', t: 'text', list: 'produits', req: 1 },
    { k: 'kgha', l: 'Dose (kg/ha)', t: 'number', req: 1 },
    { k: 'n', l: 'N (%)', t: 'number' }, { k: 'p', l: 'P₂O₅ (%)', t: 'number' }, { k: 'kk', l: 'K₂O (%)', t: 'number' },
    { k: 'ec', l: 'CE (mS/cm)', t: 'number' }, { k: 'ph', l: 'pH', t: 'number' }],
  engrais: [
    { k: 'produit', l: 'Engrais / amendement', t: 'text', list: 'produits', req: 1 },
    { k: 'kgha', l: 'Dose (kg/ha)', t: 'number', req: 1 },
    { k: 'n', l: 'N (%)', t: 'number' }, { k: 'p', l: 'P₂O₅ (%)', t: 'number' }, { k: 'kk', l: 'K₂O (%)', t: 'number' }],
  desherbage: [
    { k: 'methode', l: 'Méthode', t: 'select', o: ['Manuel', 'Mécanique', 'Chimique', 'Thermique'] },
    { k: 'ouvriers', l: 'Ouvriers', t: 'number' }, { k: 'heures', l: 'Heures totales', t: 'number' }],
  recolte: [
    { k: 'kg', l: 'Poids récolté (kg)', t: 'number', req: 1 },
    { k: 'ouvriers', l: 'Ouvriers', t: 'number' }, { k: 'heures', l: 'Heures totales', t: 'number' }],
  observation: [
    { k: 'cat', l: 'Type d’observation', t: 'select', o: Object.keys(OBS).map(k => [k, OBS[k].label]), req: 1 },
    { k: 'niveau', l: 'Niveau', t: 'level', req: 1 },
    { k: 'valeur', l: 'Mesure', t: 'number' },
    { k: 'detail', l: 'Précision (espèce, organisme…)', t: 'text', list: 'cibles' }],
  travaux: [
    { k: 'travail', l: 'Travail', t: 'text', list: 'travaux', req: 1 },
    { k: 'ouvriers', l: 'Ouvriers', t: 'number' }, { k: 'heures', l: 'Heures totales', t: 'number' }]
};
const SUGGEST = {
  cibles: ['Stemphylium', 'Rouille', 'Fusariose', 'Criocère', 'Mouche de l’asperge', 'Thrips', 'Noctuelles', 'Pourriture des griffes', 'Chénopode', 'Liseron', 'Chiendent'],
  travaux: ['Fanage / coupe des fougères', 'Nettoyage des parcelles', 'Buttage', 'Épandage compost', 'Réparation réseau', 'Entretien des vannes']
};
const PALETTE = ['#7c4dbd', '#e4572e', '#1e88c9', '#f2a541', '#00a38c', '#d1495b', '#5d7a8c', '#a3b836', '#c75fa0', '#3b5bdb', '#8d6e63', '#26a69a'];

function defaultStages() {
  return [
    { id: 'r1', name: 'Récolte 1', from: '02-20', to: '04-30', kind: 'recolte', color: '#2f8f4e' },
    { id: 'f1', name: 'Végétation / reconstitution', from: '05-01', to: '08-14', kind: 'veg', color: '#8bbf5a' },
    { id: 'r2', name: 'Récolte 2', from: '08-15', to: '10-10', kind: 'recolte', color: '#1f7a5a' },
    { id: 'f2', name: 'Fougère / mise en réserve', from: '10-11', to: '11-30', kind: 'veg', color: '#c9a227' },
    { id: 'z', name: 'Repos végétatif', from: '12-01', to: '02-19', kind: 'repos', color: '#6c8ea4' }
  ];
}

/* ---------- état + stockage ---------- */
const KEY = 'asperge-pilotage-v1';
let S;
let storageOK = true;
function defaultState() {
  return {
    v: 1,
    settings: {
      target: 95.6, farm: 'Asperge', lat: '', lon: '', remindTime: '18:00', morningTime: '07:30', notif: false,
      frost: 2, heat: 38, humRisk: 85, brixEvery: 30, stages: defaultStages()
    },
    sites: [], parcels: [], records: [], meteo: {}, roots: [], programs: [], notified: {}
  };
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { storageOK = false; }
  let st = null; try { st = raw ? JSON.parse(raw) : null; } catch (e) { st = null; }
  const d = defaultState();
  if (!st) st = d; else {
    st.settings = { ...d.settings, ...(st.settings || {}) };
    for (const k of ['sites', 'parcels', 'records', 'roots', 'programs']) st[k] = st[k] || [];
    st.meteo = st.meteo || {}; st.notified = st.notified || {};
  }
  S = st;
}
let saveT;
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 120); }
function saveNow() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); storageOK = true; }
  catch (e) { storageOK = false; toast('Sauvegarde impossible : stockage bloqué ou plein. Exporte une copie (Paramètres).', 'err'); }
}
window.addEventListener('beforeunload', saveNow);

/* ---------- toasts / modales ---------- */
function toast(msg, kind = '') {
  let box = $('#toasts'); if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg; box.appendChild(t);
  setTimeout(() => { t.style.opacity = 0; t.style.transition = '.4s'; setTimeout(() => t.remove(), 400); }, 3600);
}
function modal({ title, body, actions }) {
  return new Promise(res => {
    const ov = document.createElement('div'); ov.className = 'ov';
    ov.innerHTML = `<div class="md" role="dialog"><h3>${title || ''}</h3><div class="mb">${body || ''}</div><div class="acts"></div></div>`;
    const acts = $('.acts', ov);
    const close = v => { ov.remove(); res(v); };
    (actions || [{ label: 'OK', cls: '', v: true }]).forEach(a => {
      const b = document.createElement('button'); b.className = 'btn ' + (a.cls || ''); b.innerHTML = a.label;
      b.onclick = () => { if (a.fn) { const r = a.fn(ov); if (r === false) return; close(r ?? a.v); } else close(a.v); };
      acts.appendChild(b);
    });
    ov.addEventListener('mousedown', e => { if (e.target === ov) close(null); });
    document.body.appendChild(ov);
    const f = $('input,select', ov); if (f && !f.disabled) f.focus();
  });
}
const confirmBox = (msg, ok = 'Confirmer', danger = true) => modal({ title: 'Confirmation', body: `<p>${msg}</p>`, actions: [{ label: 'Annuler', cls: 'sec', v: false }, { label: ok, cls: danger ? 'danger' : '', v: true }] });

/* ---------- structure ---------- */
const P = id => S.parcels.find(p => p.id === id);
const SITE = id => S.sites.find(s => s.id === id);
const vArea = p => p.area / p.nv;
const vkey = (p, i) => p.id + ':' + i;
const totalArea = () => sum(S.parcels.map(p => +p.area || 0));
const totalVannes = () => sum(S.parcels.map(p => +p.nv || 0));
function parcelLabel(p) { const s = SITE(p.siteId); return (s ? s.name + ' · ' : '') + p.name; }
function allVannes() { const o = []; for (const p of S.parcels) for (let i = 0; i < p.nv; i++) o.push({ p, i, key: vkey(p, i), a: vArea(p) }); return o; }

function targetsOf(r) {
  const o = [];
  for (const [pid, arr] of Object.entries(r.t || {})) { const p = P(pid); if (!p) continue; for (const i of arr) if (i < p.nv) o.push({ p, i, key: vkey(p, i), a: vArea(p) }); }
  return o;
}
const recArea = r => sum(targetsOf(r).map(t => t.a));
const recs = (from, to, type) => S.records.filter(r => r.date >= from && r.date <= to && (!type || r.type === type));
function recSummary(r) {
  const d = r.d || {};
  switch (r.type) {
    case 'traitement': return `${d.produit || '?'}${d.dose ? ' · ' + nf(d.dose) + ' ' + (d.unite || '') : ''}${d.cible ? ' · ' + d.cible : ''}`;
    case 'irrigation': return `${nf(d.heures)} h / vanne${d.volume ? ' · ' + nf(d.volume) + ' m³' : ''}`;
    case 'fertigation': case 'engrais': return `${d.produit || '?'} · ${nf(d.kgha)} kg/ha`;
    case 'desherbage': return `${d.methode || ''}${d.ouvriers ? ' · ' + d.ouvriers + ' ouvr.' : ''}`;
    case 'recolte': return `${nf(d.kg)} kg${d.ouvriers ? ' · ' + d.ouvriers + ' ouvr.' : ''}`;
    case 'observation': { const o = OBS[d.cat]; const lv = o && o.levels.find(l => l[0] === d.niveau); return `${o ? o.label : ''} : ${lv ? lv[1] : d.niveau}${d.valeur != null && d.valeur !== '' ? ' (' + nf(d.valeur) + ')' : ''}${d.detail ? ' · ' + d.detail : ''}`; }
    case 'travaux': return `${d.travail || ''}${d.ouvriers ? ' · ' + d.ouvriers + ' ouvr.' : ''}`;
  }
  return '';
}
function targetsLabel(r) {
  const parts = [];
  for (const [pid, arr] of Object.entries(r.t || {})) {
    const p = P(pid); if (!p || !arr.length) continue;
    parts.push(arr.length === p.nv ? p.name : `${p.name} (V${arr.map(i => i + 1).join(',')})`);
  }
  return parts.join(' · ');
}
function knownProducts(types = ['traitement', 'fertigation', 'engrais']) {
  const m = new Map();
  [...S.records].sort((a, b) => a.date < b.date ? -1 : 1).forEach(r => { if (types.includes(r.type) && r.d.produit) m.set(r.d.produit, r); });
  return m;
}
const matchRec = (r, m) => {
  if (!m) return true;
  const d = r.d || {};
  return [d.produit, d.famille, d.travail, d.methode, d.cible].join(' ').toLowerCase().includes(m.toLowerCase());
};

/* ---------- calendrier cultural ---------- */
function inStage(st, md) { return st.from <= st.to ? (md >= st.from && md <= st.to) : (md >= st.from || md <= st.to); }
function stageOn(date) { const md = date.slice(5); return S.settings.stages.find(st => inStage(st, md)) || null; }
function nextStage(date) {
  let best = null; const y = +date.slice(0, 4);
  for (const st of S.settings.stages) {
    for (const yy of [y, y + 1]) {
      const c = `${yy}-${st.from}`;
      if (c > date) { if (!best || c < best.date) best = { st, date: c, days: diffDays(c, date) }; break; }
    }
  }
  return best;
}
function stageBands(fromY, toY) {
  const out = [];
  for (let y = fromY - 1; y <= toY; y++) for (const st of S.settings.stages) {
    if (st.from <= st.to) out.push({ from: `${y}-${st.from}`, to: `${y}-${st.to}`, color: st.color, name: st.name, kind: st.kind });
    else out.push({ from: `${y}-${st.from}`, to: `${y + 1}-${st.to}`, color: st.color, name: st.name, kind: st.kind });
  }
  return out;
}
const inHarvest = date => { const st = stageOn(date); return !!(st && st.kind === 'recolte'); };

/* ---------- météo / racines ---------- */
const metDay = d => S.meteo[d] || null;
const tmoy = m => (m && m.tmax != null && m.tmin != null) ? (m.tmax + m.tmin) / 2 : null;

/* ---------- DAR ---------- */
function darMap(asOf) {
  const m = {};
  for (const r of S.records) {
    if (r.type !== 'traitement' || !(+r.d.dar > 0) || r.date > asOf) continue;
    const until = addDays(r.date, +r.d.dar);
    if (until > asOf) for (const t of targetsOf(r)) { if (!m[t.key] || m[t.key].until < until) m[t.key] = { until, produit: r.d.produit }; }
  }
  return m;
}

/* ---------- couleurs ---------- */
const hex2rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const rgb2hex = a => '#' + a.map(v => pad(Math.round(v).toString(16))).join('');
const mix = (a, b, t) => { const A = hex2rgb(a), B = hex2rgb(b); return rgb2hex(A.map((v, i) => v + (B[i] - v) * t)); };
const lum = h => { const [r, g, b] = hex2rgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
const txtOn = h => lum(h) > 0.62 ? '#14241b' : '#ffffff';
const EMPTY_C = '#e8e5d8';

/* ---------- couches de carte ---------- */
const LAYERS = [
  { id: 'traitement', label: 'Traitements', color: TYPES.traitement.color },
  { id: 'irrigation', label: 'Irrigation (heures)', color: TYPES.irrigation.color },
  { id: 'fertigation', label: 'Fertigation (kg/ha)', color: TYPES.fertigation.color },
  { id: 'engrais', label: 'Engrais de fond (kg/ha)', color: TYPES.engrais.color },
  { id: 'desherbage', label: 'Désherbage (passages)', color: TYPES.desherbage.color },
  { id: 'recolte', label: 'Récolte (kg)', color: TYPES.recolte.color },
  { id: 'vigueur', label: 'Zones de vigueur', color: '#7cb342' },
  { id: 'adventices', label: 'Mauvaises herbes', color: '#f2a541' },
  { id: 'sanitaire', label: 'Maladies & ravageurs', color: '#c0392b' },
  { id: 'since', label: 'Jours depuis dernier passage', color: '#5d7a8c' },
  { id: 'dar', label: 'Délai avant récolte (DAR)', color: '#c8412f' }
];
function productColor(name) {
  const names = [...new Set([...S.records].filter(r => r.type === 'traitement').sort((a, b) => a.date < b.date ? -1 : 1).map(r => r.d.produit))];
  const i = names.indexOf(name); return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
}
function seqLegend(max, c0, c1, unit) {
  return [0, .25, .5, .75, 1].map(t => ({ c: mix(c0, c1, t), t: nf(max * t, max < 10 ? 1 : 0) + ' ' + unit }));
}
function computeLayer(id, from, to, o = {}) {
  const cells = {}; const legend = []; let note = '';
  const V = allVannes();
  const R = S.records.filter(r => r.date >= from && r.date <= to);
  const touched = () => Object.values(cells).filter(c => c.on);
  const sumArea = () => sum(V.filter(v => cells[v.key] && cells[v.key].on).map(v => v.a));
  if (id === 'traitement') {
    const rs = R.filter(r => r.type === 'traitement' && matchRec(r, o.match)).sort((a, b) => a.date < b.date ? -1 : 1);
    const per = {};
    rs.forEach(r => targetsOf(r).forEach(t => { (per[t.key] = per[t.key] || []).push(r); }));
    const byProd = {};
    for (const v of V) {
      const l = per[v.key];
      if (!l) { cells[v.key] = { c: EMPTY_C, l: '—', s: '', on: false }; continue; }
      const last = l[l.length - 1];
      cells[v.key] = { c: productColor(last.d.produit), l: trunc(last.d.produit || '?', 13) + (l.length > 1 ? ` ×${l.length}` : ''), s: fmtDM(last.date) + (last.d.dose ? ' · ' + nf(last.d.dose) + (last.d.unite ? last.d.unite.replace('/ha', '') : '') : ''), on: true };
      const k = last.d.produit; byProd[k] = byProd[k] || { n: 0, a: 0 }; byProd[k].n++; byProd[k].a += v.a;
    }
    Object.entries(byProd).forEach(([k, v]) => legend.push({ c: productColor(k), t: `${k} — ${nf(v.a, 1)} ha (${v.n} v.)` }));
    legend.push({ c: EMPTY_C, t: 'Non traité sur la période' });
  } else if (['irrigation', 'fertigation', 'engrais', 'desherbage', 'recolte'].includes(id)) {
    const rs = R.filter(r => r.type === id); const val = {};
    for (const r of rs) {
      const T = targetsOf(r); const A = sum(T.map(t => t.a));
      for (const t of T) {
        let x = 0;
        if (id === 'irrigation') x = +r.d.heures || 0;
        else if (id === 'fertigation' || id === 'engrais') x = +r.d.kgha || 0;
        else if (id === 'desherbage') x = 1;
        else if (id === 'recolte') x = A ? (+r.d.kg || 0) * t.a / A : 0;
        val[t.key] = (val[t.key] || 0) + x;
      }
    }
    const max = Math.max(0, ...Object.values(val));
    const c1 = { irrigation: '#1558a8', fertigation: '#00796b', engrais: '#a8650a', desherbage: '#59691a', recolte: '#1b6b36' }[id];
    const c0 = mix(c1, '#ffffff', .86); const unit = { irrigation: 'h', fertigation: 'kg/ha', engrais: 'kg/ha', desherbage: 'passage(s)', recolte: 'kg' }[id];
    for (const v of V) {
      const x = val[v.key];
      if (x == null) { cells[v.key] = { c: EMPTY_C, l: '—', s: '', on: false }; continue; }
      cells[v.key] = { c: mix(c0, c1, max ? Math.min(1, x / max) : 0), l: nf(x, 1) + ' ' + (id === 'desherbage' ? '×' : unit === 'passage(s)' ? '' : unit), s: id === 'recolte' ? nf(x / v.a, 0) + ' kg/ha' : '', on: true };
      if (id === 'desherbage') cells[v.key].l = '×' + nf(x, 0);
    }
    seqLegend(max, c0, c1, unit).forEach(x => legend.push(x)); legend.push({ c: EMPTY_C, t: 'Aucune saisie' });
    const tot = sum(Object.values(val));
    if (id === 'recolte') note = `Récolte totale sur la période : ${nf(tot, 0)} kg · ${nf(sumArea() ? tot / sumArea() : 0, 0)} kg/ha sur surface récoltée`;
  } else if (OBS[id]) {
    const rs = R.filter(r => r.type === 'observation' && r.d.cat === id).sort((a, b) => a.date < b.date ? -1 : 1);
    const last = {};
    rs.forEach(r => targetsOf(r).forEach(t => { last[t.key] = r; }));
    const stat = {};
    for (const v of V) {
      const r = last[v.key];
      if (!r) { cells[v.key] = { c: EMPTY_C, l: 'non saisi', s: '', on: false }; continue; }
      const lv = OBS[id].levels.find(l => l[0] === r.d.niveau) || [0, r.d.niveau, '#999'];
      cells[v.key] = { c: lv[2], l: lv[1].replace('Zone ', ''), s: (r.d.valeur !== '' && r.d.valeur != null ? nf(r.d.valeur) + ' · ' : '') + fmtDM(r.date), on: true };
      stat[lv[0]] = stat[lv[0]] || { n: 0, a: 0 }; stat[lv[0]].n++; stat[lv[0]].a += v.a;
    }
    OBS[id].levels.forEach(l => legend.push({ c: l[2], t: `${l[1]}${stat[l[0]] ? ' — ' + nf(stat[l[0]].a, 1) + ' ha (' + stat[l[0]].n + ' v.)' : ''}` }));
    legend.push({ c: EMPTY_C, t: 'Non saisi' });
  } else if (id === 'since') {
    const type = o.type || 'traitement'; const last = {};
    S.records.filter(r => r.type === type && r.date <= to && matchRec(r, o.match)).sort((a, b) => a.date < b.date ? -1 : 1).forEach(r => targetsOf(r).forEach(t => { last[t.key] = r.date; }));
    const bins = [[7, '#2f8f4e', '0–7 j'], [14, '#8bbf5a', '8–14 j'], [21, '#f2d04b', '15–21 j'], [30, '#f2a541', '22–30 j'], [9999, '#c8412f', '> 30 j']];
    const cnt = {};
    for (const v of V) {
      const d = last[v.key];
      if (!d) { cells[v.key] = { c: '#7a7f86', l: 'jamais', s: '', on: true }; cnt.never = (cnt.never || 0) + v.a; continue; }
      const n = diffDays(to, d); const b = bins.find(b => n <= b[0]);
      cells[v.key] = { c: b[1], l: n + ' j', s: fmtDM(d), on: true }; cnt[b[2]] = (cnt[b[2]] || 0) + v.a;
    }
    bins.forEach(b => legend.push({ c: b[1], t: `${b[2]}${cnt[b[2]] ? ' — ' + nf(cnt[b[2]], 1) + ' ha' : ''}` }));
    legend.push({ c: '#7a7f86', t: `Jamais${cnt.never ? ' — ' + nf(cnt.never, 1) + ' ha' : ''}` });
    note = `${TYPES[type].label}${o.match ? ' « ' + o.match + ' »' : ''} — situation au ${fmtD(to)}`;
  } else if (id === 'dar') {
    const dm = darMap(to); let n = 0, a = 0;
    for (const v of V) {
      const d = dm[v.key];
      if (d) { cells[v.key] = { c: '#c8412f', l: 'DAR', s: 'jusqu’au ' + fmtDM(d.until), on: true }; n++; a += v.a; }
      else cells[v.key] = { c: '#8bbf5a', l: 'OK', s: '', on: false };
    }
    legend.push({ c: '#c8412f', t: `Sous DAR — ${nf(a, 1)} ha (${n} v.)` }, { c: '#8bbf5a', t: 'Récolte autorisée' });
    note = `Situation au ${fmtD(to)}`;
  }
  const on = V.filter(v => cells[v.key] && cells[v.key].on);
  return { cells, legend, note, nOn: on.length, aOn: sum(on.map(v => v.a)) };
}

/* ---------- rendu SVG de la carte ---------- */
const FONT = '-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif';
function buildMapSVG(o) {
  const L = computeLayer(o.layer, o.from, o.to, o.opts || {});
  const meta = LAYERS.find(l => l.id === o.layer);
  const cols = o.cols || 4, CW = 84, CH = 48, G = 3, PX = 8, HEAD = 28, GAP = 16, M = 26;
  const vcOf = p => p.nv > 6 ? 3 : 2;
  const dims = p => { const vc = vcOf(p), rows = Math.ceil(p.nv / vc); return { w: vc * CW + (vc - 1) * G + PX * 2, h: HEAD + rows * CH + (rows - 1) * G + PX }; };
  const maxW = Math.max(180, ...S.parcels.map(p => dims(p).w)), maxH = Math.max(100, ...S.parcels.map(p => dims(p).h));
  const W = M * 2 + cols * maxW + (cols - 1) * GAP;
  let y = M; const out = [];
  // en-tête
  const farm = S.settings.farm || 'Asperge';
  out.push(`<text x="${M}" y="${y + 22}" font-size="24" font-weight="700" fill="#14241b">${esc(farm)} — ${esc(meta.label)}</text>`);
  const period = o.from === o.to ? `Date : ${fmtD(o.from)}` : `Période : ${fmtD(o.from)} → ${fmtD(o.to)}`;
  out.push(`<text x="${M}" y="${y + 44}" font-size="13" fill="#5f6f65">${esc(period)}${L.note ? ' · ' + esc(L.note) : ''}</text>`);
  out.push(`<text x="${W - M}" y="${y + 22}" font-size="13" text-anchor="end" fill="#5f6f65">${nf(L.aOn, 1)} ha concernés · ${L.nOn} vannes</text>`);
  out.push(`<text x="${W - M}" y="${y + 44}" font-size="11" text-anchor="end" fill="#8a978f">édité le ${fmtD(today())}</text>`);
  y += 64;
  if (!S.parcels.length) { out.push(`<text x="${W / 2}" y="${y + 60}" text-anchor="middle" font-size="16" fill="#6a7a70">Aucune parcelle : crée la structure dans Paramètres.</text>`); y += 120; }
  for (const s of S.sites) {
    const ps = S.parcels.filter(p => p.siteId === s.id); if (!ps.length) continue;
    const sa = sum(ps.map(p => p.area));
    out.push(`<rect x="${M}" y="${y}" width="${W - M * 2}" height="30" rx="8" fill="#143b2b"/>`);
    out.push(`<text x="${M + 14}" y="${y + 20}" font-size="15" font-weight="700" fill="#fff">${esc(s.name)}</text>`);
    out.push(`<text x="${W - M - 14}" y="${y + 20}" font-size="12" text-anchor="end" fill="#b8d6bf">${nf(sa, 1)} ha · ${ps.length} parcelles · ${sum(ps.map(p => p.nv))} vannes</text>`);
    y += 42;
    ps.forEach((p, idx) => {
      const col = idx % cols, row = Math.floor(idx / cols);
      const px = M + col * (maxW + GAP), py = y + row * (maxH + GAP);
      const vc = vcOf(p); const d = dims(p);
      const ox = px + (maxW - d.w) / 2;
      const on = Array.from({ length: p.nv }, (_, i) => L.cells[vkey(p, i)] && L.cells[vkey(p, i)].on).filter(Boolean).length;
      out.push(`<rect x="${ox}" y="${py}" width="${d.w}" height="${d.h}" rx="12" fill="#faf9f3" stroke="#d5d1bf" stroke-width="1.2"/>`);
      out.push(`<text x="${ox + PX + 2}" y="${py + 19}" font-size="14" font-weight="700" fill="#14241b">${esc(p.name)}</text>`);
      out.push(`<text x="${ox + d.w - PX - 2}" y="${py + 19}" font-size="11" text-anchor="end" fill="#6a7a70">${nf(p.area, 2)} ha · ${on}/${p.nv}</text>`);
      for (let i = 0; i < p.nv; i++) {
        const c = L.cells[vkey(p, i)] || { c: EMPTY_C, l: '', s: '' };
        const cx = ox + PX + (i % vc) * (CW + G), cy = py + HEAD + Math.floor(i / vc) * (CH + G);
        const tc = txtOn(c.c);
        out.push(`<rect x="${cx}" y="${cy}" width="${CW}" height="${CH}" rx="7" fill="${c.c}" stroke="#fff" stroke-width="1"/>`);
        out.push(`<text x="${cx + 6}" y="${cy + 12}" font-size="9" font-weight="700" fill="${tc}" opacity=".7">V${i + 1} · ${nf(vArea(p), 2)} ha</text>`);
        out.push(`<text x="${cx + CW / 2}" y="${cy + 29}" font-size="${c.l.length > 12 ? 9.5 : 11}" font-weight="700" text-anchor="middle" fill="${tc}">${esc(c.l)}</text>`);
        if (c.s) out.push(`<text x="${cx + CW / 2}" y="${cy + 42}" font-size="9" text-anchor="middle" fill="${tc}" opacity=".85">${esc(c.s)}</text>`);
      }
    });
    const rowsN = Math.ceil(ps.length / cols); y += rowsN * (maxH + GAP) + 6;
  }
  // légende
  y += 4;
  out.push(`<line x1="${M}" x2="${W - M}" y1="${y}" y2="${y + 0}" stroke="#d5d1bf"/>`);
  y += 22; let lx = M, ly = y;
  L.legend.forEach(it => {
    const w = 30 + it.t.length * 6.6;
    if (lx + w > W - M) { lx = M; ly += 24; }
    out.push(`<rect x="${lx}" y="${ly - 11}" width="14" height="14" rx="4" fill="${it.c}"/>`);
    out.push(`<text x="${lx + 21}" y="${ly}" font-size="12" fill="#2b3a31">${esc(it.t)}</text>`);
    lx += w + 12;
  });
  const H = ly + M;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="${FONT}"><rect width="${W}" height="${H}" fill="#ffffff"/>${out.join('')}</svg>`;
  return { svg, W, H, L };
}
function svgToPng(svg, W, H, scale = 2) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = W * scale; c.height = H * scale;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? res(b) : rej(new Error('png')), 'image/png');
    };
    img.onerror = () => rej(new Error('svg'));
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}
function download(name, blobOrText, type = 'text/plain') {
  const b = blobOrText instanceof Blob ? blobOrText : new Blob([blobOrText], { type });
  const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function csv(rows) { return '﻿' + rows.map(r => r.map(c => { c = c ?? ''; c = String(c); return /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c; }).join(';')).join('\r\n'); }
const csvNum = v => (v === null || v === undefined || v === '') ? '' : String(v).replace('.', ',');

/* ---------- alertes ---------- */
function lastPassMap(type, match, asOf) {
  const last = {};
  S.records.filter(r => r.type === type && r.date <= asOf && matchRec(r, match)).sort((a, b) => a.date < b.date ? -1 : 1).forEach(r => targetsOf(r).forEach(t => { last[t.key] = r.date; }));
  return last;
}
function programStatus(pg, asOf = today()) {
  const md = asOf.slice(5);
  if (pg.from && pg.to && !(pg.from <= pg.to ? (md >= pg.from && md <= pg.to) : (md >= pg.from || md <= pg.to))) return null;
  const y = +asOf.slice(0, 4);
  let winStart = pg.from ? `${y}-${pg.from}` : '0000-00-00'; if (pg.from && winStart > asOf) winStart = `${y - 1}-${pg.from}`;
  const base = [winStart, pg.created || '0000-00-00'].sort().pop();
  const last = lastPassMap(pg.type, pg.match, asOf);
  const late = [];
  for (const v of allVannes()) {
    const ref = [last[v.key] || '0000-00-00', base].sort().pop();
    const days = diffDays(asOf, ref);
    if (days >= pg.every) late.push({ ...v, days, never: !last[v.key] });
  }
  return { late, area: sum(late.map(v => v.a)), total: S.parcels.length ? allVannes().length : 0, maxDays: Math.max(0, ...late.map(v => v.days)) };
}
function computeAlerts() {
  const A = []; const t = today(); const st = S.settings;
  if (!S.parcels.length) { A.push({ lv: 'info', t: 'Structure à créer', x: 'Définis tes exploitations, parcelles et vannes pour commencer la saisie.', go: '#params', gl: 'Ouvrir Paramètres' }); return A; }
  const tr = totalArea();
  if (Math.abs(tr - st.target) > 0.05) A.push({ lv: 'warn', t: `Surface saisie ≠ objectif (${nf(tr, 2)} ha vs ${nf(st.target, 2)} ha)`, x: 'Vérifie les surfaces des parcelles.', go: '#params', gl: 'Corriger' });
  const todays = S.records.filter(r => r.date === t);
  const nowH = new Date().toTimeString().slice(0, 5);
  if (!todays.length) A.push({ lv: nowH >= st.remindTime ? 'danger' : 'warn', t: 'Aucune saisie aujourd’hui', x: 'Le journal du jour est vide.', go: '#saisie', gl: 'Saisir maintenant' });
  const lastRec = S.records.length ? S.records.map(r => r.date).sort().pop() : null;
  if (lastRec && diffDays(t, lastRec) >= 3 && todays.length === 0) A.push({ lv: 'warn', t: `Dernière saisie il y a ${diffDays(t, lastRec)} jours`, x: `Dernier enregistrement : ${fmtD(lastRec)}.`, go: '#saisie', gl: 'Rattraper' });
  // DAR
  const dm = darMap(t); const nd = Object.keys(dm).length;
  if (nd) {
    const maxU = Object.values(dm).map(d => d.until).sort().pop();
    A.push({ lv: inHarvest(t) ? 'danger' : 'info', t: `${nd} vannes sous DAR`, x: `Pas de récolte avant le ${fmtD(maxU)} au plus tard.`, go: '#carte:dar', gl: 'Voir la carte DAR' });
  }
  // programmes
  for (const pg of S.programs.filter(p => p.on !== false)) {
    const s = programStatus(pg, t); if (!s || !s.late.length) continue;
    A.push({ lv: s.maxDays > pg.every * 1.5 ? 'danger' : 'warn', t: `${pg.label} : ${s.late.length} vannes en retard`, x: `${nf(s.area, 1)} ha · intervalle ${pg.every} j · retard max ${s.maxDays} j.`, go: `#carte:since:${pg.type}:${encodeURIComponent(pg.match || '')}`, gl: 'Voir sur la carte', go2: `#saisie:${pg.type}`, gl2: 'Saisir' });
  }
  // météo
  const mt = metDay(t);
  if (Object.keys(S.meteo).length && !mt) A.push({ lv: 'info', t: 'Météo du jour non saisie', x: 'Renseigne T° max/min et humidité (ou importe-les).', go: '#suivi', gl: 'Météo' });
  const fut = [0, 1, 2, 3].map(i => addDays(t, i)).map(d => ({ d, m: metDay(d) })).filter(x => x.m);
  const fr = fut.filter(x => x.m.tmin != null && x.m.tmin <= st.frost);
  if (fr.length) A.push({ lv: 'danger', t: `Risque de gel : ${nf(Math.min(...fr.map(x => x.m.tmin)), 1)} °C`, x: `Dates : ${fr.map(x => fmtDM(x.d)).join(', ')}.`, go: '#suivi', gl: 'Météo' });
  const ht = fut.filter(x => x.m.tmax != null && x.m.tmax >= st.heat);
  if (ht.length) A.push({ lv: 'warn', t: `Forte chaleur : ${nf(Math.max(...ht.map(x => x.m.tmax)), 1)} °C`, x: `Dates : ${ht.map(x => fmtDM(x.d)).join(', ')} — adapter l’irrigation.`, go: '#suivi', gl: 'Météo' });
  const last2 = [addDays(t, -1), t].map(metDay);
  if (last2.every(m => m && m.hum != null && m.hum >= st.humRisk && tmoy(m) != null && tmoy(m) >= 12 && tmoy(m) <= 28))
    A.push({ lv: 'warn', t: 'Humidité élevée 2 jours de suite', x: `HR ≥ ${st.humRisk} % avec températures douces : conditions favorables aux maladies foliaires.`, go: '#saisie:traitement', gl: 'Planifier traitement' });
  // brix
  if (st.brixEvery > 0 && S.roots.length) {
    const lr = S.roots.map(r => r.date).sort().pop(); const dd = diffDays(t, lr);
    if (dd >= st.brixEvery) A.push({ lv: 'info', t: `Mesure Brix / yeux : dernière il y a ${dd} j`, x: 'Programme une nouvelle mesure de réserves.', go: '#suivi:racines', gl: 'Saisir Brix' });
  }
  // changement de stade
  const ns = nextStage(t);
  if (ns && ns.days <= 10) A.push({ lv: 'info', t: `${ns.st.name} dans ${ns.days} jour${ns.days > 1 ? 's' : ''}`, x: `Début le ${fmtD(ns.date)}.`, go: '#params', gl: 'Calendrier' });
  const rk = { danger: 0, warn: 1, info: 2, ok: 3 }; A.sort((a, b) => rk[a.lv] - rk[b.lv]);
  return A;
}
