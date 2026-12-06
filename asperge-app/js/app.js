'use strict';
/* =====================================================================
   APP : coque, routeur, splash, notifications, démarrage
   ===================================================================== */
const NAV = [['home', 'Accueil', 'home'], ['saisie', 'Saisie', 'pen'], ['carte', 'Cartes', 'map'], ['suivi', 'Météo & Brix', 'cloud'], ['analyse', 'Analyse', 'chart'], ['rappels', 'Rappels', 'bell'], ['params', 'Paramètres', 'gear']];

function buildShell() {
  $('#side').innerHTML = `<div class="brand"><div class="logo"><svg viewBox="0 0 48 48" width="28" height="28"><rect x="10" y="20" width="6" height="20" rx="3" fill="#7cc06a"/><ellipse cx="13" cy="19" rx="4" ry="7" fill="#b890ee"/><rect x="21" y="12" width="6" height="28" rx="3" fill="#7cc06a"/><ellipse cx="24" cy="11" rx="4.5" ry="8" fill="#b890ee"/><rect x="32" y="22" width="6" height="18" rx="3" fill="#7cc06a"/><ellipse cx="35" cy="21" rx="4" ry="6.5" fill="#b890ee"/></svg></div><div><b>Asperge</b><small>Pilotage cultural</small></div></div>
  <nav class="nav">${NAV.map(([id, l, ic]) => `<a href="#${id}" data-nav="${id}">${ico(ic)}<span>${l}</span>${id === 'rappels' ? '<span class="badge" hidden></span>' : ''}</a>`).join('')}</nav>
  <div class="foot"><b id="foot-farm"></b><br><span id="foot-area"></span></div>`;
  $('#tabbar').innerHTML = NAV.map(([id, l, ic]) => `<a href="#${id}" data-nav="${id}">${ico(ic)}<span>${l.split(' ')[0]}</span>${id === 'rappels' ? '<span class="badge" hidden></span>' : ''}</a>`).join('');
}
function updateBadge() {
  const n = S.parcels.length ? computeAlerts().filter(a => a.lv === 'danger' || a.lv === 'warn').length : 0;
  $$('[data-nav="rappels"] .badge').forEach(b => { b.hidden = !n; b.textContent = n; });
  const f = $('#foot-farm'); if (f) { f.textContent = S.settings.farm; $('#foot-area').textContent = `${nf(totalArea(), 1)} ha · ${S.parcels.length} parcelles · ${totalVannes()} vannes`; }
}
function render() {
  const y = window.scrollY; const pg = PAGES[UI.page];
  $('#view').innerHTML = pg.render(); if (pg.mount) pg.mount();
  $$('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === UI.page));
  updateBadge(); window.scrollTo(0, y);
}
function route() {
  const [pg, ...a] = (location.hash.slice(1) || 'home').split(':');
  if (!PAGES[pg]) { location.hash = '#home'; return; }
  UI.page = pg;
  if (pg === 'carte' && a[0] && LAYERS.some(l => l.id === a[0])) {
    UI.map.layer = a[0]; UI.map.match = '';
    if (a[0] === 'since') { UI.map.stype = a[1] || 'traitement'; UI.map.smatch = decodeURIComponent(a[2] || ''); }
    if (['since', 'dar'].includes(a[0])) UI.range = { from: addDays(today(), -6), to: today() };
  }
  if (pg === 'saisie' && a[0] && TYPES[a[0]]) { UI.type = a[0]; UI.vals = defaultVals(a[0]); UI.editId = null; UI.date = today(); }
  if (pg === 'suivi' && ['meteo', 'racines'].includes(a[0])) UI.suivi.tab = a[0];
  render(); window.scrollTo(0, 0);
}

/* ---------- notifications ---------- */
async function notify(title, body, hash = '#home') {
  try { const reg = navigator.serviceWorker && await navigator.serviceWorker.getRegistration(); if (reg) { await reg.showNotification(title, { body, icon: 'icons/icon.svg', badge: 'icons/icon.svg', tag: 'asperge-' + title, data: { hash } }); return; } } catch (e) { }
  try { new Notification(title, { body, icon: 'icons/icon.svg' }); } catch (e) { }
}
function tick() {
  if (!S.settings.notif || !('Notification' in window) || Notification.permission !== 'granted' || !S.parcels.length) return;
  const t = today(), now = new Date().toTimeString().slice(0, 5); let dirty = false;
  if (now >= S.settings.remindTime && !S.notified[t + 'r'] && !S.records.some(r => r.date === t)) { notify('Journal du jour vide', 'Pense à saisir traitements, irrigation, fertigation et météo.', '#saisie'); S.notified[t + 'r'] = 1; dirty = true; }
  if (now >= S.settings.morningTime && !S.notified[t + 'm']) {
    const al = computeAlerts().filter(a => a.lv === 'danger' || a.lv === 'warn');
    if (al.length) notify(`${al.length} point(s) à traiter aujourd’hui`, al.slice(0, 3).map(a => a.t).join(' • '), '#rappels');
    S.notified[t + 'm'] = 1; dirty = true;
  }
  if (dirty) { Object.keys(S.notified).filter(k => k.slice(0, 10) < addDays(t, -10)).forEach(k => delete S.notified[k]); save(); }
}

/* ---------- splash ---------- */
function buildSplash() {
  const el = $('#splash'); let seen = false; try { seen = sessionStorage.getItem('asperge-splash'); sessionStorage.setItem('asperge-splash', '1'); } catch (e) { }
  if (seen) { el.remove(); return; }
  const VX = 200, VY = 112; let g = '';
  g += `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a2018"/><stop offset=".55" stop-color="#1f5a47"/><stop offset=".85" stop-color="#d9a76a"/><stop offset="1" stop-color="#f7dba2"/></linearGradient><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3322"/><stop offset="1" stop-color="#1a110b"/></linearGradient><radialGradient id="sn"><stop offset="0" stop-color="#fff2c9"/><stop offset="1" stop-color="#ffd58a" stop-opacity="0"/></radialGradient></defs>`;
  g += `<rect width="400" height="300" fill="url(#sk)"/><circle class="sunrise" cx="${VX}" cy="${VY}" r="70" fill="url(#sn)"/><circle class="sunrise" cx="${VX}" cy="${VY}" r="22" fill="#fff1c4"/>`;
  g += `<rect y="${VY}" width="400" height="${300 - VY}" fill="url(#gr)"/>`;
  const rows = []; for (let k = -7; k <= 7; k++) rows.push(k);
  rows.forEach(k => { const bx = VX + k * 82; g += `<polygon points="${VX - 1},${VY} ${VX + 1},${VY} ${bx + 30},300 ${bx - 30},300" fill="#6b4a30" opacity=".75"/>`; });
  const sp = [];
  rows.forEach(k => { const bx = VX + k * 82; for (let i = 0; i < 9; i++) { const t = .1 + i * .105; sp.push({ t, k, x: VX + (bx - VX) * t, y: VY + (300 - VY) * t }); } });
  sp.sort((a, b) => a.t - b.t).forEach(s => {
    const h = 5 + 54 * Math.pow(s.t, 1.7), w = 1.6 + 9.5 * Math.pow(s.t, 1.45), d = ((1 - s.t) * 1.1 + (s.k + 7) * 0.035).toFixed(2);
    g += `<g transform="translate(${s.x.toFixed(1)} ${s.y.toFixed(1)})"><g class="spear" style="--d:${d}s"><rect x="${(-w / 2).toFixed(2)}" y="${(-h).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${(w / 2).toFixed(2)}" fill="#6bbf59"/><ellipse cx="0" cy="${(-h).toFixed(2)}" rx="${(w * .66).toFixed(2)}" ry="${(w * 1.25).toFixed(2)}" fill="#8e5bd1"/></g></g>`;
  });
  el.innerHTML = `<svg class="scene" viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice">${g}</svg>
  <div class="txt"><div class="kick">Méthode de pilotage cultural</div><h1>Asper<em>ge</em></h1><div class="sub">Journal · Cartes par vanne · Météo & Brix · Rappels</div></div>
  <button class="enter">Entrer dans l’exploitation</button>`;
  const hide = () => { el.classList.add('off'); setTimeout(() => el.remove(), 800); };
  el.onclick = hide; setTimeout(hide, 4800);
}

/* ---------- démarrage ---------- */
load();
buildShell();
buildSplash();
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const f = ACT[a.dataset.act]; if (f) { e.preventDefault(); f(a, e); }
});
window.addEventListener('hashchange', route);
route();
setInterval(tick, 60000); document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); updateBadge(); } }); setTimeout(tick, 3000);
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => { });
  navigator.serviceWorker.addEventListener('message', e => { if (e.data && e.data.goto) location.hash = e.data.goto; });
}
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
