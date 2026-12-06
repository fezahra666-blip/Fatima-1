// ═════════ Saisie : stade, Brix, yeux/turions, récolte, zones, météo, humidité, traitements, irrigation, fertigation ═════════
let sType = 'stade', selV = {}, saisieDate = today(), lastP = P[0].code, sel = P[0].code;
const TYPES = [['stade', '🌿 Stade'], ['trt', '💧 Traitement'], ['brix', '🍬 Brix'], ['ty', '🔢 Yeux/turions'], ['rec', '🧺 Récolte'], ['zone', '🎯 Zones'],
  ['irr', '🚿 Irrigation'], ['fert', '🧪 Fertigation'], ['hum', '🌡️ Humidité sol'], ['meteo', '⛅ Météo']];
const VTYPES = ['trt', 'irr', 'fert'];
const pOpts = s => P.map(p => `<option value="${p.code}" ${p.code === s ? 'selected' : ''}>${p.code} – ${p.secteur} (${fmt(p.declaree)} ha)</option>`).join('');
const inp = (id, label, ph = '') => `<div><label>${label}</label><input id="${id}" inputmode="decimal" placeholder="${ph}"></div>`;

function pickerHtml(withV) {
  return `<div class="chips" style="margin-bottom:6px"><button class="chip" data-q="all">Toutes</button><button class="chip" data-q="ASP1">ASP1</button><button class="chip" data-q="ASP2">ASP2</button><button class="chip" data-q="none">Aucune</button></div>
  <div class="chips">${P.map(p => `<button class="chip ${selV[p.code] ? 'on' : ''}" data-p="${p.code}">${p.code}</button>`).join('')}</div>${withV ? '<div id="vrows"></div>' : ''}`;
}
function renderVrows() {
  const e = $('#vrows'); if (!e) return; const cs = Object.keys(selV).sort();
  e.innerHTML = cs.length ? `<p class="muted" style="margin:8px 0 0">Touchez les vannes concernées (chaque parcelle a ${nV(cs[0])} vannes ; 1 vanne ≈ ${fmt(haV(cs[0]))} ha).</p>` +
    cs.map(c => `<div class="vrow"><b>${c}</b>${VAN[c].map(v => `<button class="chip sm ${selV[c].has(v.k) ? 'on' : ''}" data-vc="${c}" data-vk="${v.k}">V${v.k}</button>`).join('')}<button class="chip sm" data-all="${c}">tout</button></div>`).join('') +
    `<div class="ok" id="vtot"></div>` : '<p class="muted">Choisissez au moins une parcelle.</p>';
  const tot = () => { const n = sum(cs.map(c => selV[c].size)), ha = sum(cs.map(c => selV[c].size * haV(c))); const t = $('#vtot'); if (t) t.textContent = `${n} vanne(s) · ${fmt(ha)} ha`; }; tot();
  $$('[data-vk]').forEach(b => b.onclick = () => { const s = selV[b.dataset.vc], k = +b.dataset.vk; s.has(k) ? s.delete(k) : s.add(k); b.classList.toggle('on'); tot(); });
  $$('[data-all]').forEach(b => b.onclick = () => { const c = b.dataset.all; selV[c] = new Set(VAN[c].map(v => v.k)); renderVrows(); });
}
function viewSaisie() {
  const v = $('#v-saisie');
  v.innerHTML = `<div class="seg">${TYPES.map(t => `<button class="chip ${t[0] === sType ? 'on' : ''}" data-t="${t[0]}">${t[1]}</button>`).join('')}</div>
  <div class="card"><label>Date</label><input type="date" id="fd" value="${saisieDate}">${formHtml()}<div style="margin-top:12px"><button class="btn" id="fsave" style="width:100%">Enregistrer</button></div><div id="fmsg"></div></div>
  <div class="card"><h3>Mes dernières saisies</h3><div id="mylist"></div></div>`;
  $$('[data-t]').forEach(b => b.onclick = () => { sType = b.dataset.t; saisieDate = $('#fd').value; viewSaisie(); });
  $('#fd').onchange = () => { saisieDate = $('#fd').value; info(); };
  $$('[data-q]').forEach(b => b.onclick = () => { const q = b.dataset.q; selV = {}; P.filter(p => q === 'all' || (q !== 'none' && p.secteur === q)).forEach(p => selV[p.code] = new Set(VAN[p.code].map(x => x.k))); viewSaisie(); });
  $$('[data-p]').forEach(b => b.onclick = () => { const c = b.dataset.p; if (selV[c]) delete selV[c]; else selV[c] = new Set(VAN[c].map(x => x.k)); b.classList.toggle('on'); renderVrows(); });
  renderVrows(); info(); $('#fsave').onclick = saveForm; listMine();
}
function info() { const e = $('#recinfo'); if (e) e.textContent = `Campagne ${camp($('#fd').value)} · récolte n° ${numero($('#fd').value)}`; }
function formHtml() {
  const sel1 = `<label>Parcelle</label><select id="fp">${pOpts(lastP)}</select>`;
  switch (sType) {
    case 'stade': return `<label>Stade</label><select id="f1">${STADES.map(s => `<option value="${s[0]}">${s[1]}</option>`).join('')}</select><label>Parcelles concernées</label>${pickerHtml(false)}`;
    case 'trt': return `<label>Type</label><select id="f1">${TRT_TYPES.map(t => `<option>${t}</option>`).join('')}</select><label>Produit (facultatif)</label><input id="f2" maxlength="80">
      <label>Dose / remarque (facultatif)</label><input id="f3" maxlength="120"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="fprevu"> Prévu (pas encore fait) — me le rappeler</label>
      <label>Parcelles et vannes traitées</label>${pickerHtml(true)}`;
    case 'irr': return `<div class="row2"><div><label>Régime</label><select id="f1">${REGIMES.map(t => `<option>${t}</option>`).join('')}</select></div>${inp('f2', 'Durée (h)')}</div>${inp('f3', 'Volume (m³, facultatif)')}<label>Parcelles et vannes irriguées</label>${pickerHtml(true)}`;
    case 'fert': return `<div class="row2"><div><label>Engrais</label><select id="f1">${ENGRAIS.map(t => `<option>${t}</option>`).join('')}</select></div>${inp('f2', 'Quantité (kg)')}</div><label>Précision si « Autre » (facultatif)</label><input id="f3" maxlength="60"><label>Parcelles et vannes fertigées</label>${pickerHtml(true)}`;
    case 'brix': return sel1 + `<div class="row2"><div><label>Type</label><select id="f1"><option value="racinaire">Racinaire</option><option value="turion">Turion</option><option value="blanc">Blanche</option></select></div>${inp('f2', '°Brix')}</div>`;
    case 'ty': return sel1 + `<div class="row2">${inp('f1', 'Yeux (total bloc)')}${inp('f2', 'Turions (total bloc)')}</div>${inp('f3', 'Nb couronnes (facultatif)')}`;
    case 'rec': return sel1 + `<div class="muted" id="recinfo" style="margin-top:6px"></div><div class="row2">${inp('f1', 'CAT 1 – net commercial (kg)')}${inp('f2', 'CAT 2 – déchets champs (kg)', '0')}</div>`;
    case 'zone': return sel1 + `<p class="muted">Part de la parcelle (%) pour chaque catégorie. Laissez vide ce que vous n'avez pas observé.</p><div class="row2">${S.cfg.zc.map((z, i) => `<div><label>${esc(z.n)} (%)</label><input data-z="${i}" inputmode="decimal"></div>`).join('')}</div><p class="muted">Ajouter ou modifier les catégories : Plus → Réglages.</p>`;
    case 'hum': return sel1 + `<div class="row2">${inp('f1', 'Humidité à 20 cm (%)')}${inp('f2', 'Humidité à 40 cm (%)')}</div>`;
    case 'meteo': return `<p class="muted">Mesure faite sur place (remplace la valeur du modèle pour ce jour).</p><div class="row2">${inp('f1', 'Tmax (°C)')}${inp('f2', 'Tmin (°C)')}${inp('f3', 'Humidité air moy. (%)')}${inp('f4', 'Pluie (mm)')}</div>`;
  }
}
function saveForm() {
  const d = $('#fd').value, msg = m => $('#fmsg').innerHTML = `<div class="warn">${m}</div>`; saisieDate = d;
  const prevu = sType === 'trt' && $('#fprevu').checked;
  if (!d) return msg('Date manquante.'); if (d > today() && !prevu) return msg('Date dans le futur (cochez « Prévu » pour un traitement à venir).');
  const base = { id: uid(), d, at: Date.now() }, ok = m => { toast(m); save(); viewSaisie(); };
  if (sType === 'stade') { const cs = Object.keys(selV); if (!cs.length) return msg('Choisissez au moins une parcelle.'); cs.forEach(p => S.stade.push({ ...base, id: uid(), p, s: $('#f1').value })); selV = {}; return ok(`Stade enregistré pour ${cs.length} parcelle(s)`); }
  if (VTYPES.includes(sType)) {
    const items = Object.keys(selV).sort().map(p => ({ p, v: [...selV[p]].sort((a, b) => a - b) })).filter(i => i.v.length);
    if (!items.length) return msg('Choisissez au moins une vanne.'); const ha = sum(items.map(itemHa)), ev = { ...base, items };
    if (sType === 'trt') S.trt.push({ ...ev, statut: prevu ? 'prevu' : 'fait', type: $('#f1').value, produit: $('#f2').value.trim(), dose: $('#f3').value.trim() });
    else if (sType === 'irr') { const du = num($('#f2').value), vo = num($('#f3').value); if ([du, vo].some(x => isNaN(x) || (x !== null && x < 0))) return msg('Durée / volume invalides.'); S.irr.push({ ...ev, regime: $('#f1').value, duree: du, volume: vo }); }
    else { const kg = num($('#f2').value); if (kg === null || isNaN(kg) || kg <= 0) return msg('Quantité d\'engrais invalide (kg).'); const e = $('#f1').value; S.fert.push({ ...ev, engrais: e === 'Autre' && $('#f3').value.trim() ? $('#f3').value.trim() : e, kg }); }
    selV = {}; return ok(`${EVN[sType]} enregistré${prevu ? ' (prévu)' : ''} : ${fmt(ha)} ha`);
  }
  if (sType === 'meteo') { const v = [1, 2, 3, 4].map(i => num($('#f' + i).value)); if (v.every(x => x === null) || v.some(x => isNaN(x))) return msg('Indiquez au moins une valeur numérique.');
    if (v[2] !== null && (v[2] < 0 || v[2] > 100)) return msg('Humidité entre 0 et 100 %.'); if (v[3] !== null && v[3] < 0) return msg('Pluie négative.');
    S.meteo = S.meteo.filter(x => x.d !== d); S.meteo.push({ ...base, tx: v[0], tn: v[1], hr: v[2], pl: v[3] }); loadWX(); return ok('Météo du jour enregistrée'); }
  const p = $('#fp').value; lastP = p;
  if (sType === 'brix') { const v = num($('#f2').value); if (v === null || isNaN(v) || v < 0 || v > 100) return msg('Valeur de Brix invalide.');
    if (brix().some(x => x.p === p && x.d === d && x.t === $('#f1').value) && !confirm('Une mesure existe déjà pour cette parcelle, cette date et ce type. Ajouter quand même ?')) return; S.brix.push({ ...base, p, t: $('#f1').value, v }); }
  else if (sType === 'ty') { const y = num($('#f1').value), t = num($('#f2').value), c = num($('#f3').value);
    if ([y, t, c].some(x => isNaN(x) || (x !== null && x < 0)) || (y === null && t === null)) return msg('Indiquez les yeux et/ou les turions (nombres positifs).');
    if (ty().some(x => x.p === p && x.d === d) && !confirm('Des yeux/turions existent déjà pour cette parcelle et cette date. Ajouter quand même ?')) return; S.ty.push({ ...base, p, y, t, c }); }
  else if (sType === 'rec') { const c1 = num($('#f1').value), c2 = num($('#f2').value) ?? 0; if (c1 === null || isNaN(c1) || c1 < 0 || isNaN(c2) || c2 < 0) return msg('CAT 1 invalide (nombre positif, en kg).');
    if (rec().some(x => x.p === p && x.d === d) && !confirm('Une récolte existe déjà pour cette parcelle et cette date. Ajouter quand même ?')) return; S.rec.push({ ...base, p, camp: camp(d), n: numero(d), c1, c2 }); }
  else if (sType === 'zone') { const vals = {}; let tot = 0; for (const i of $$('[data-z]')) { const x = num(i.value); if (x === null) continue; if (isNaN(x) || x < 0 || x > 100) return msg('Chaque pourcentage doit être entre 0 et 100.'); vals[S.cfg.zc[+i.dataset.z].n] = x; tot += x; }
    if (!Object.keys(vals).length) return msg('Indiquez au moins un pourcentage.'); S.zone.push({ ...base, p, vals }); if (tot > 100.5) toast('⚠️ Le total dépasse 100 % (enregistré quand même)'); }
  else if (sType === 'hum') { const a = num($('#f1').value), b = num($('#f2').value); if ((a === null && b === null) || [a, b].some(x => isNaN(x) || (x !== null && (x < 0 || x > 100)))) return msg('Humidité : valeurs entre 0 et 100 %.'); S.hum.push({ ...base, p, h20: a, h40: b }); }
  const i = P.findIndex(x => x.code === p); lastP = P[(i + 1) % P.length].code; ok('Enregistré ✓');
}
const itemsTxt = x => x.items.map(it => `${it.p} V${it.v.join(',V')}`).join(' ; ');
function descr(k, x) {
  switch (k) {
    case 'stade': return `${x.p} · ${esc(STN[x.s]?.[1])}`; case 'brix': return `${x.p} · Brix ${x.t} ${fmt(x.v, 1)}`; case 'ty': return `${x.p} · yeux ${x.y ?? '—'} / turions ${x.t ?? '—'}`;
    case 'rec': return `${x.p} · CAT1 ${fmt(x.c1, 1)} kg, CAT2 ${fmt(x.c2, 1)} kg`; case 'zone': return `${x.p} · ` + Object.entries(x.vals).map(([a, b]) => `${esc(a)} ${b} %`).join(', ');
    case 'meteo': return `Météo · Tmax ${x.tx ?? '—'} / Tmin ${x.tn ?? '—'} / HR ${x.hr ?? '—'} % / pluie ${x.pl ?? '—'} mm`; case 'hum': return `${x.p} · humidité 20 cm ${x.h20 ?? '—'} % / 40 cm ${x.h40 ?? '—'} %`;
    case 'trt': return `${x.statut === 'prevu' ? '⏳ prévu · ' : ''}${esc(x.produit || x.type)} · ${esc(itemsTxt(x))}`; case 'irr': return `Irrigation ${esc(x.regime)} · ${esc(itemsTxt(x))}`; case 'fert': return `${esc(x.engrais)} ${x.kg} kg · ${esc(itemsTxt(x))}`;
  }
}
function listMine() {
  const all = KINDS.flatMap(k => S[k].map(x => [k, x])).sort((a, b) => b[1].at - a[1].at).slice(0, 25);
  $('#mylist').innerHTML = all.length ? all.map(([k, x]) => `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #eef;padding:4px 0"><span><b>${x.d}</b> · ${descr(k, x)}</span><span>${k === 'trt' && x.statut === 'prevu' ? `<button class="del" style="color:#2e9d4a" data-ok="${x.id}">✔</button>` : ''}<button class="del" data-k="${k}" data-i="${x.id}">🗑</button></span></div>`).join('') : '<p class="muted">Rien de saisi pour le moment.</p>';
  $$('.del[data-k]').forEach(b => b.onclick = () => { if (!confirm('Supprimer cette saisie ?')) return; S[b.dataset.k] = S[b.dataset.k].filter(x => x.id !== b.dataset.i); if (b.dataset.k === 'meteo') loadWX(); save(); viewSaisie(); });
  $$('[data-ok]').forEach(b => b.onclick = () => { S.trt.find(x => x.id === b.dataset.ok).statut = 'fait'; save(); viewSaisie(); toast('Marqué comme fait'); });
}
