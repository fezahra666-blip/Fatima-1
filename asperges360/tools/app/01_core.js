// ═════════ Noyau : utilitaires, stockage, configuration, données, vannes, rappels ═════════
const SECT = { ASP1: '#e8a317', ASP2: '#2a9d8f' };
const STADES = [['DORMANCE', 'Dormance', '#7f8c8d'], ['EMERGENCE', 'Émergence', '#a3d977'], ['TURIONS', 'Développement des turions', '#4caf50'],
  ['RECOLTE', 'Récolte', '#1b7f3b'], ['VEGETATIF', 'Développement végétatif', '#00a6a6'], ['FEUILLAGE', 'Développement du feuillage', '#2c7fb8'],
  ['SENESCENCE', 'Sénescence', '#e6a23c'], ['RESERVES', 'Reconstitution des réserves', '#8e5ea2'], ['REPOS', 'Repos végétatif', '#b0bec5']];
const STN = Object.fromEntries(STADES.map(s => [s[0], s]));
const TRT_TYPES = ['Traitement phytosanitaire', 'Fertigation / engrais', 'Désherbage', 'Autre'];
const REGIMES = ['X', '2X', 'X/2', 'Autre'];
const ENGRAIS = ['Ammonitrate', "Sulfate d'ammoniaque", 'MAP', 'Sulfate de potassium', 'Nitrate de potassium', 'Chélates de fer', 'Acide nitrique', 'Oligoéléments', 'Autre'];
const PAL = ['#2e9d4a', '#2c7fb8', '#e6a23c', '#8e5ea2', '#d64545', '#00a6a6', '#a0522d', '#6c757d'];
const KEY = 'asperges360_v2', KEY_OLD = 'asperges360_v1', KEY_W = 'asperges360_wx', KEY_X = 'asperges360_export', KEY_N = 'asperges360_notif';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, d = 2) => (x === null || x === undefined || isNaN(x)) ? '—' : Number(x).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const sum = a => a.reduce((x, y) => x + y, 0);
const today = () => new Date().toLocaleDateString('sv');
const addDays = (d, n) => { const t = new Date(d + 'T12:00:00'); t.setDate(t.getDate() + n); return t.toLocaleDateString('sv'); };
const monday = d => addDays(d, -((new Date(d + 'T12:00:00').getDay() + 6) % 7));
const dfr = d => d.slice(8, 10) + '/' + d.slice(5, 7);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const num = v => { const t = String(v ?? '').trim().replace(',', '.'); if (t === '') return null; const x = Number(t); return isFinite(x) ? x : NaN; };
const PB = Object.fromEntries(P.map(p => [p.code, p]));
const KINDS = ['brix', 'ty', 'rec', 'stade', 'trt', 'zone', 'meteo', 'irr', 'hum', 'fert'];

// ── Stockage local ────────────────────────────────────────────────
const DEF_CFG = () => ({ n: {}, rev: {}, dir: 'across', r1: ['02-25', '04-30'], r2: ['08-15', '10-15'], hour: '17:00', comp: {},
  zc: [{ n: 'Zone faible', c: '#d64545' }, { n: 'Zone moyenne', c: '#f0a030' }, { n: 'Zone normale', c: '#2e9d4a' }, { n: 'Mauvaises herbes', c: '#8e5ea2' }] });
let canSave = true;
function emptyS() { const o = { cfg: DEF_CFG() }; KINDS.forEach(k => o[k] = []); return o; }
function load() {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) || localStorage.getItem(KEY_OLD) || '{}'), o = emptyS();
    KINDS.forEach(k => { if (Array.isArray(j[k])) o[k] = j[k]; }); o.cfg = Object.assign(DEF_CFG(), j.cfg || {}); return o;
  } catch (e) { canSave = false; return emptyS(); }
}
let S = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); canSave = true; } catch (e) { canSave = false; toast('⚠️ Enregistrement impossible sur cet appareil'); } header(); reminderBadge(); }
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => t.style.display = 'none', 2800); }
const nSaisies = () => sum(KINDS.map(k => S[k].length));
function header() {
  const lx = localStorage.getItem(KEY_X); let s = `${nSaisies()} saisie(s)`;
  if (nSaisies()) s += lx ? ` · sauvegarde il y a ${Math.floor((Date.now() - +lx) / 864e5)} j` : ' · jamais sauvegardé !';
  $('#hdr').innerHTML = esc(s) + (canSave ? '' : '<br>⚠️ stockage indisponible');
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }

// ── Données unifiées (historique intégré + saisies) ───────────────
const camp = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m >= 10 ? `${y}/${y + 1}` : `${y - 1}/${y}`; };
const numero = d => +d.slice(5, 7) >= 7 ? 2 : 1;
const brix = () => HIST.brix.map(r => ({ p: r[0], d: r[1], t: r[2], v: r[3], src: 'historique' })).concat(S.brix.map(x => ({ ...x, src: 'saisie' })));
const ty = () => HIST.ty.map(r => ({ p: r[0], d: r[1], y: r[2], t: r[3], c: r[4], src: 'historique' })).concat(S.ty.map(x => ({ ...x, src: 'saisie' })));
const rec = () => HIST.rec.map(r => ({ p: r[0], d: r[1], camp: r[2], n: r[3], c1: r[4], c2: r[5], src: 'historique' })).concat(S.rec.map(x => ({ ...x, src: 'saisie' })));
const stades = () => S.stade.map(x => ({ ...x, src: 'saisie' }));
const lastOf = (arr, p, f = () => true) => arr.filter(x => x.p === p && f(x)).sort((a, b) => a.d < b.d ? 1 : -1)[0];
const campagnes = () => [...new Set(rec().map(r => r.camp))].sort();
function areaLL(r) { const R = 6378137, rad = Math.PI / 180; let s = 0; for (let i = 0; i < r.length - 1; i++) s += (r[i + 1][0] - r[i][0]) * rad * (2 + Math.sin(r[i][1] * rad) + Math.sin(r[i + 1][1] * rad)); return Math.abs(s * R * R / 2) / 1e4; }
P.forEach(p => p.carte = p.geometry.coordinates.reduce((t, poly) => t + areaLL(poly[0]) - poly.slice(1).reduce((a, h) => a + areaLL(h), 0), 0));
const TOTAL_HA = sum(P.map(p => p.declaree));
function rendement(p, c, n) {
  const kg = rec().filter(r => r.p === p && r.camp === c && (!n || r.n === n)).reduce((a, r) => a + r.c1, 0);
  return kg ? kg / 1000 / PB[p].declaree : null;
}
const nV = code => Math.max(1, Math.min(12, S.cfg.n[code] || 6));
const haV = code => PB[code].declaree / nV(code);   // surface d'une vanne = surface de la parcelle ÷ nombre de vannes
const itemHa = it => it.v.length * haV(it.p);
const evKey = (kind, x) => kind === 'trt' ? (x.produit || x.type) : kind === 'irr' ? 'Régime ' + x.regime : x.engrais;
const EVN = { trt: 'Traitement', irr: 'Irrigation', fert: 'Fertigation' };

// ── Vannes : découpage schématique de chaque parcelle en n tranches de même surface ──
// ATTENTION : les limites réelles des vannes ne sont pas connues ; le découpage est géométrique (équi-surface).
let VAN = {};
function sliceParcel(ring, n, dir, rev) {
  const lat0 = ring.reduce((a, q) => a + q[1], 0) / ring.length, lon0 = ring[0][0], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
  let xy = ring.map(q => [(q[0] - lon0) * kx, (q[1] - lat0) * ky]);
  if (xy.length > 1 && xy[0][0] === xy[xy.length - 1][0] && xy[0][1] === xy[xy.length - 1][1]) xy.pop();
  const cx = sum(xy.map(q => q[0])) / xy.length, cy = sum(xy.map(q => q[1])) / xy.length;
  const sxx = sum(xy.map(q => (q[0] - cx) ** 2)), syy = sum(xy.map(q => (q[1] - cy) ** 2)), sxy = sum(xy.map(q => (q[0] - cx) * (q[1] - cy)));
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy); let ux = Math.cos(th), uy = Math.sin(th);
  if (dir === 'along') [ux, uy] = [-uy, ux];
  if (uy < -1e-9 || (Math.abs(uy) <= 1e-9 && ux < 0)) { ux = -ux; uy = -uy; }
  const t = q => q[0] * ux + q[1] * uy;
  const area = pl => { let s = 0; for (let i = 0; i < pl.length; i++) { const a = pl[i], b = pl[(i + 1) % pl.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
  const clip = (pl, c, le) => { const out = [], f = q => le ? t(q) - c : c - t(q);
    for (let i = 0; i < pl.length; i++) { const a = pl[i], b = pl[(i + 1) % pl.length], fa = f(a), fb = f(b);
      if (fa <= 0) out.push(a); if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const s = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]); } }
    return out; };
  const ts = xy.map(t), lo = Math.min(...ts), hi = Math.max(...ts), total = area(xy), cuts = [lo];
  for (let k = 1; k < n; k++) { let a = lo, b = hi; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; area(clip(xy, m, true)) < total * k / n ? a = m : b = m; } cuts.push((a + b) / 2); }
  cuts.push(hi);
  let pcs = []; for (let i = 0; i < n; i++) pcs.push(clip(clip(xy, cuts[i], false), cuts[i + 1], true));
  if (rev) pcs.reverse();
  return pcs.map((r, i) => ({ k: i + 1, ring: r.map(q => [lon0 + q[0] / kx, lat0 + q[1] / ky]) }));
}
function buildVannes() {
  VAN = {};
  P.forEach(p => { let best = null, ba = -1; p.geometry.coordinates.forEach(poly => { const a = areaLL(poly[0]); if (a > ba) { ba = a; best = poly[0]; } });
    VAN[p.code] = sliceParcel(best, nV(p.code), S.cfg.dir, !!S.cfg.rev[p.code]); });
}
buildVannes();
const vname = (code, k) => `${code}-V${k}`;

// ── Récolte : fenêtres ────────────────────────────────────────────
function harvestWindow(d) {
  const md = d.slice(5), inw = w => md >= w[0] && md <= w[1];
  return inw(S.cfg.r1) ? 1 : inw(S.cfg.r2) ? 2 : 0;
}
function nextWindowStart(d) { // jours avant le prochain début de récolte
  const y = +d.slice(0, 4), c = [];
  for (const yy of [y, y + 1]) [S.cfg.r1, S.cfg.r2].forEach((w, i) => c.push([`${yy}-${w[0]}`, i + 1]));
  const f = c.filter(x => x[0] > d).sort()[0]; return f ? [Math.round((new Date(f[0]) - new Date(d)) / 864e5), f[1]] : null;
}

// ── Rappels ───────────────────────────────────────────────────────
function reminders() {
  const t = today(), out = [], has = k => S[k].some(x => x.d === t);
  if (!KINDS.some(has)) out.push({ k: 'saisie', t: "Aucune saisie aujourd'hui.", a: 'Saisir', f: () => { closeRem(); show('saisie'); } });
  S.trt.filter(x => x.statut === 'prevu' && x.d <= t).forEach(x => out.push({ k: 'trt' + x.id, t: `Traitement prévu${x.d < t ? ' (en retard : ' + dfr(x.d) + ')' : " aujourd'hui"} : ${esc(x.produit || x.type)} — ${x.items.length} parcelle(s).`, a: 'Marquer fait', f: () => { x.statut = 'fait'; save(); closeRem(); toast('Traitement marqué comme fait'); } }));
  S.trt.filter(x => x.statut === 'prevu' && x.d > t && x.d <= addDays(t, 3)).forEach(x => out.push({ k: 'trtp' + x.id, t: `Traitement prévu le ${dfr(x.d)} : ${esc(x.produit || x.type)}.` }));
  const hw = harvestWindow(t);
  if (hw && !rec().some(r => r.d === t || r.d === addDays(t, -1))) out.push({ k: 'rec', t: `Période de récolte n° ${hw} : aucune récolte saisie hier ni aujourd'hui.`, a: 'Saisir', f: () => { closeRem(); sType = 'rec'; show('saisie'); } });
  const nw = nextWindowStart(t); if (!hw && nw && nw[0] <= 14) out.push({ k: 'rw', t: `La récolte n° ${nw[1]} commence dans ${nw[0]} jour(s).` });
  if (nSaisies() && (!localStorage.getItem(KEY_X) || Date.now() - +localStorage.getItem(KEY_X) > 7 * 864e5)) out.push({ k: 'bk', t: 'Pas de sauvegarde depuis plus de 7 jours.', a: 'Sauvegarder', f: () => { closeRem(); show('plus'); } });
  const w = JSON.parse(localStorage.getItem(KEY_W) || 'null'); if (!w || Date.now() - w.at > 3 * 864e5) out.push({ k: 'wx', t: 'La météo n\'a pas été actualisée depuis plus de 3 jours.', a: 'Météo', f: () => { closeRem(); show('meteo'); } });
  if (new Date().getDay() === 1) out.push({ k: 'wk', t: 'Lundi : pensez à exporter la semaine passée (Plus → Export de la semaine).', a: 'Exporter', f: () => { closeRem(); show('plus'); } });
  return out;
}
function reminderBadge() { const n = reminders().length, b = $('#bn'); if (b) { b.textContent = n; b.style.display = n ? 'block' : 'none'; } }
function closeRem() { $('#rem').style.display = 'none'; reminderBadge(); }
function openRem() {
  const r = reminders(), perm = 'Notification' in window ? Notification.permission : 'indisponible';
  $('#rem').innerHTML = `<div class="card"><h3>🔔 Rappels</h3>${r.length ? r.map((x, i) => `<div style="display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #eee"><span>${x.t}</span>${x.a ? `<button class="btn sec" data-r="${i}">${x.a}</button>` : ''}</div>`).join('') : '<p class="ok">Rien à signaler ✓</p>'}
    <p class="muted" style="margin-top:10px">Ces rappels s'affichent à l'ouverture de l'application. Pour être prévenu <b>même application fermée</b>, ajoutez les rappels au calendrier du téléphone (Plus → Rappels).</p>
    ${perm === 'default' ? '<button class="btn sec" id="notifOn" style="width:100%;margin-bottom:6px">Autoriser les notifications (application ouverte)</button>' : ''}
    <button class="btn" id="remClose" style="width:100%">Fermer</button></div>`;
  $('#rem').style.display = 'block'; $('#remClose').onclick = closeRem;
  $$('[data-r]').forEach(b => b.onclick = () => { r[+b.dataset.r].f(); }); const n = $('#notifOn'); if (n) n.onclick = async () => { await Notification.requestPermission(); openRem(); };
}
$('#bell').onclick = openRem;
function notifyOnce() {
  if (!('Notification' in window) || Notification.permission !== 'granted') return; const r = reminders(), t = today();
  if (r.length && localStorage.getItem(KEY_N) !== t) { localStorage.setItem(KEY_N, t); try { new Notification('Asperges 360', { body: r.map(x => x.t.replace(/<[^>]+>/g, '')).slice(0, 3).join('\n') }); } catch (e) { } }
}
