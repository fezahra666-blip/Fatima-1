'use strict';
/* =====================================================================
   PAGES + ACTIONS
   ===================================================================== */
const UI = {
  page: 'home', date: today(), type: 'traitement', sel: {}, editId: null, vals: {}, repeatTo: '', note: '', jfilter: '',
  range: { from: weekStart(today()), to: addDays(weekStart(today()), 6) },
  map: { layer: 'traitement', match: '', stype: 'traitement', smatch: '' },
  home: { type: 'traitement', win: 14 },
  suivi: { tab: 'meteo', md: '', rid: '' },
  an: { a: 'tmax', b: 'brix', win: 7, period: '365', year: new Date().getFullYear() },
  year: new Date().getFullYear()
};
const ACT = {};
const PAGES = {};
const topbar = (t, sub, tools = '') => `<div class="top"><div><h2>${t}</h2><p>${sub || ''}</p></div><div class="tools">${tools}</div></div>`;
const kpi = (l, v, s, c = '#e4f1de') => `<div class="kpi" style="--k:${c}"><small>${l}</small><b class="num">${v}</b><span>${s || '&nbsp;'}</span></div>`;
const typePill = t => `<span class="ptag" style="--tc:${TYPES[t].color}">${ico(TYPES[t].icon)} ${TYPES[t].label}</span>`;
const optList = (arr, sel) => arr.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(l)}</option>`; }).join('');
const datalists = () => {
  const prods = [...knownProducts().keys()];
  return `<datalist id="dl-produits">${prods.map(p => `<option value="${esc(p)}">`).join('')}</datalist>` +
    Object.entries(SUGGEST).map(([k, a]) => `<datalist id="dl-${k}">${a.map(x => `<option value="${esc(x)}">`).join('')}</datalist>`).join('');
};
const years = () => {
  const s = new Set([new Date().getFullYear(), new Date().getFullYear() + 1]);
  S.records.forEach(r => s.add(+r.date.slice(0, 4))); S.roots.forEach(r => s.add(+r.date.slice(0, 4))); Object.keys(S.meteo).forEach(d => s.add(+d.slice(0, 4)));
  return [...s].sort();
};

/* ---------- barre de période partagée ---------- */
function rangeBar() {
  const r = UI.range, w = isoWeek(r.from), t = today();
  const isWeek = dow(r.from) === 0 && r.to === addDays(r.from, 6);
  return `<div class="row" style="gap:8px">
    <button class="btn sm sec" data-act="rshift" data-a="-7" title="Semaine précédente">${ico('chevL')}</button>
    <span class="chip num" style="background:#fff">${isWeek ? 'Semaine ' + w.w + ' · ' : ''}${fmtDM(r.from)} → ${fmtD(r.to)}</span>
    <button class="btn sm sec" data-act="rshift" data-a="7" title="Semaine suivante">${ico('chevR')}</button>
    <div class="seg">
      <button data-act="rpre" data-a="today">Aujourd’hui</button><button data-act="rpre" data-a="week">Cette semaine</button><button data-act="rpre" data-a="30">30 j</button><button data-act="rpre" data-a="year">Année ${UI.year}</button>
    </div>
    <input class="inp" type="date" style="width:auto" data-r="from" value="${r.from}"><span class="muted">→</span><input class="inp" type="date" style="width:auto" data-r="to" value="${r.to}">
  </div>`;
}
ACT.rshift = el => { const n = +el.dataset.a; UI.range = { from: addDays(UI.range.from, n), to: addDays(UI.range.to, n) }; render(); };
ACT.rpre = el => {
  const t = today(), a = el.dataset.a;
  if (a === 'today') UI.range = { from: t, to: t };
  else if (a === 'week') UI.range = { from: weekStart(t), to: addDays(weekStart(t), 6) };
  else if (a === '30') UI.range = { from: addDays(t, -29), to: t };
  else UI.range = { from: `${UI.year}-01-01`, to: `${UI.year}-12-31` };
  render();
};
document.addEventListener('change', e => {
  const r = e.target.dataset && e.target.dataset.r; if (!r) return;
  UI.range[r] = e.target.value || UI.range[r]; if (UI.range.from > UI.range.to) { if (r === 'from') UI.range.to = UI.range.from; else UI.range.from = UI.range.to; } render();
});

/* =====================================================================
   ACCUEIL
   ===================================================================== */
function heroDeco() {
  let g = ''; const xs = [40, 95, 150, 215, 270, 330, 385];
  xs.forEach((x, i) => { const h = 60 + ((i * 53) % 90); g += `<rect x="${x}" y="${230 - h}" width="22" height="${h}" rx="11" fill="#5fae6b" opacity="${.5 + (i % 3) * .15}"/><ellipse cx="${x + 11}" cy="${230 - h - 4}" rx="12" ry="${22 + (i % 2) * 6}" fill="#9a6be0"/>`; });
  return `<svg class="deco" viewBox="0 0 430 240" preserveAspectRatio="xMaxYMax slice"><rect x="0" y="228" width="430" height="12" fill="#c9a27a" opacity=".5"/>${g}</svg>`;
}
PAGES.home = {
  render() {
    const t = today(), st = stageOn(t), ns = nextStage(t);
    const d = parseD(t);
    if (!S.parcels.length) return `<div class="hero"><div class="k">Bienvenue</div><h2>Ton exploitation, <em>sous contrôle</em></h2><p>Commence par créer tes exploitations, parcelles et vannes : le reste (saisie, cartes, météo, rappels) se construit dessus.</p><div class="chips"><span>Objectif ${nf(S.settings.target, 1)} ha</span></div><div style="margin-top:20px"><button class="btn" style="background:#fff;color:var(--g800)" data-act="nav" data-a="#params">${ico('gear')} Créer la structure</button></div>${heroDeco()}</div>`;
    const todays = S.records.filter(r => r.date === t), wk = S.records.filter(r => r.date >= weekStart(t) && r.date <= addDays(weekStart(t), 6));
    const yr = S.records.filter(r => r.type === 'recolte' && r.date.startsWith(String(UI.year)));
    const kg = sum(yr.map(r => +r.d.kg || 0));
    const irr = S.records.filter(r => r.type === 'irrigation' && r.date > addDays(t, -7) && r.date <= t);
    const irrH = sum(irr.map(r => (+r.d.heures || 0) * targetsOf(r).length)) / (totalVannes() || 1);
    const rb = seriesData('brix', addDays(t, -400), t), lb = rb[rb.length - 1], pb = rb[rb.length - 2];
    const mt = metDay(t);
    const al = computeAlerts();
    const win = UI.home.win, ty = UI.home.type;
    const from = addDays(t, -win + 1), seen = new Set();
    S.records.filter(r => r.type === ty && r.date >= from && r.date <= t).forEach(r => targetsOf(r).forEach(x => seen.add(x.key)));
    const cov = S.sites.map(s => { const ps = S.parcels.filter(p => p.siteId === s.id); const A = sum(ps.map(p => p.area)); const a = sum(allVannes().filter(v => v.p.siteId === s.id && seen.has(v.key)).map(v => v.a)); return { s, A, a, pct: A ? a / A * 100 : 0 }; });
    const totC = allVannes().filter(v => seen.has(v.key)).reduce((x, v) => x + v.a, 0);
    const mini = buildMapSVG({ layer: 'since', from: t, to: t, opts: { type: ty }, cols: 4 });
    const rec = [...S.records].sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || 0) - (a.ts || 0)).slice(0, 7);
    const checklist = [
      ['Journal du jour', todays.length > 0, todays.length ? todays.length + ' saisie(s)' : 'à saisir', '#saisie'],
      ['Météo du jour', !!mt, mt ? `${nf(mt.tmax, 0)}° / ${nf(mt.tmin, 0)}°` : 'à saisir', '#suivi']
    ];
    return `${topbar(`${DAYS_L[dow(t)][0].toUpperCase() + DAYS_L[dow(t)].slice(1)} ${d.getDate()} ${MONTHS_L[d.getMonth()]}`, 'Vue d’ensemble de l’exploitation', `<div class="seg">${years().slice(-4).map(y => `<button class="${y === UI.year ? 'on' : ''}" data-act="year" data-a="${y}">${y}</button>`).join('')}</div>`)}
    <div class="hero"><div class="k">Phase actuelle</div><h2>${st ? esc(st.name) : '—'}</h2>
      <p>${ns ? `Prochaine étape : <b>${esc(ns.st.name)}</b> dans ${ns.days} jour${ns.days > 1 ? 's' : ''} (${fmtD(ns.date)})` : ''}</p>
      <div class="chips"><span>${nf(totalArea(), 1)} ha</span><span>${S.parcels.length} parcelles</span><span>${totalVannes()} vannes</span><span>Semaine ${isoWeek(t).w}</span></div>${heroDeco()}</div>
    <div class="card mt"><div class="row"><h3>Cycle cultural</h3><span class="sp"></span><button class="btn sm ghost" data-act="nav" data-a="#params">Modifier le calendrier</button></div>${yearTimeline(t)}</div>
    <div class="kpis mt">
      ${kpi('Saisies du jour', todays.length, `${wk.length} cette semaine`, '#e4f1de')}
      ${kpi('Récolte ' + UI.year, nf(kg, 0) + ' kg', kg ? nf(kg / totalArea(), 0) + ' kg/ha' : 'aucune récolte saisie', '#dcf0e0')}
      ${kpi('Irrigation 7 j', nf(irrH, 1) + ' h', 'par vanne en moyenne', '#d9ecf8')}
      ${kpi('Brix (dernière mesure)', lb ? nf(lb[1], 1) + ' °Bx' : '—', lb ? fmtD(lb[0]) + (pb ? (lb[1] >= pb[1] ? ' · ▲ ' : ' · ▼ ') + nf(Math.abs(lb[1] - pb[1]), 1) : '') : 'pas encore de mesure', '#efe5fa')}
      ${kpi('Météo du jour', mt && mt.tmax != null ? nf(mt.tmax, 0) + '° / ' + nf(mt.tmin, 0) + '°' : '—', mt ? 'HR ' + nf(mt.hum, 0) + ' % · pluie ' + nf(mt.rain, 1) + ' mm' : 'non saisie', '#fbe9d5')}
    </div>
    <div class="grid g-main mt">
      <div class="card"><div class="row"><h3>Alertes & à faire</h3><span class="sp"></span><button class="btn sm ghost" data-act="nav" data-a="#rappels">Tout voir</button></div><div class="hint">Calculées en direct à partir de tes saisies</div>
        ${al.length ? al.slice(0, 6).map(alertHTML).join('') : `<div class="al ok"><span class="ic">${ico('check')}</span><div><b>Tout est à jour</b><span>Aucune alerte en cours.</span></div></div>`}</div>
      <div class="card"><h3>Aujourd’hui</h3><div class="hint">Check-list de saisie</div>
        ${checklist.map(c => `<a href="${c[3]}" class="al ${c[1] ? 'ok' : 'warn'}" style="text-decoration:none;color:inherit;display:flex"><span class="ic">${ico(c[1] ? 'check' : 'warn')}</span><div><b>${c[0]}</b><span>${c[2]}</span></div></a>`).join('')}
        <hr class="s"><h3 style="font-size:16px">Dernières saisies</h3>
        ${rec.length ? rec.map(r => `<div class="row" style="padding:7px 0;border-bottom:1px solid var(--line)"><span class="small muted num" style="width:48px">${fmtDM(r.date)}</span>${typePill(r.type)}<span class="small" style="flex:1;min-width:0">${esc(trunc(recSummary(r), 34))}</span></div>`).join('') : '<div class="empty small">Aucune saisie pour l’instant.</div>'}</div>
    </div>
    <div class="card mt"><div class="row"><h3>Couverture & dernier passage</h3><span class="sp"></span>
      <select class="inp" style="width:auto" data-h="type">${optList(['traitement', 'irrigation', 'fertigation', 'engrais', 'desherbage'].map(k => [k, TYPES[k].label]), ty)}</select>
      <select class="inp" style="width:auto" data-h="win">${optList([[7, '7 derniers jours'], [14, '14 derniers jours'], [30, '30 derniers jours']], win)}</select></div>
      <div class="hint">Part de la surface ayant reçu au moins un passage de « ${TYPES[ty].label} » sur la fenêtre choisie.</div>
      ${cov.map(c => `<div style="margin:10px 0"><div class="row"><b>${esc(c.s.name)}</b><span class="sp"></span><span class="num small">${nf(c.a, 1)} / ${nf(c.A, 1)} ha · <b>${nf(c.pct, 0)} %</b></span></div><div class="bar mt2"><i style="width:${c.pct}%"></i></div></div>`).join('')}
      <div class="small muted">Total : ${nf(totC, 1)} ha couverts sur ${nf(totalArea(), 1)} ha (${nf(totalArea() ? totC / totalArea() * 100 : 0, 0)} %)</div>
      <div class="mapwrap mt" style="box-shadow:none;border:1px solid var(--line);cursor:pointer" data-act="nav" data-a="#carte">${mini.svg}</div>
      <div class="small muted mt2">Carte « jours depuis le dernier passage » — clique pour ouvrir les cartes détaillées.</div></div>`;
  },
  mount() {
    $$('[data-h]').forEach(el => el.onchange = () => { UI.home[el.dataset.h] = el.dataset.h === 'win' ? +el.value : el.value; render(); });
  }
};
ACT.year = el => { UI.year = +el.dataset.a; UI.an.year = UI.year; render(); };
function alertHTML(a) {
  const ic = { danger: 'warn', warn: 'warn', info: 'info', ok: 'check' }[a.lv];
  return `<div class="al ${a.lv}"><span class="ic">${ico(ic)}</span><div><b>${esc(a.t)}</b><span>${esc(a.x || '')}</span>${a.go ? `<div class="acts"><button class="btn sm sec" data-act="nav" data-a="${a.go}">${esc(a.gl)}</button>${a.go2 ? `<button class="btn sm" data-act="nav" data-a="${a.go2}">${esc(a.gl2)}</button>` : ''}</div>` : ''}</div></div>`;
}

/* =====================================================================
   SAISIE
   ===================================================================== */
function defaultVals(type) { return type === 'traitement' ? { unite: 'L/ha' } : {}; }
function fieldsHTML() {
  const v = UI.vals;
  return FIELDS[UI.type].map(f => {
    const val = v[f.k] ?? ''; const req = f.req ? ' *' : '';
    if (f.t === 'select') return `<label class="f">${f.l}${req}<select data-f="${f.k}"><option value="">—</option>${optList(f.o, val)}</select></label>`;
    if (f.t === 'level') { const o = OBS[v.cat]; return `<label class="f">${f.l}${req}<select data-f="niveau" ${o ? '' : 'disabled'}><option value="">—</option>${o ? o.levels.map(l => `<option value="${l[0]}" ${l[0] === val ? 'selected' : ''}>${l[1]}</option>`).join('') : ''}</select></label>`; }
    const lab = (UI.type === 'observation' && f.k === 'valeur' && OBS[v.cat]) ? OBS[v.cat].value : f.l;
    if (f.t === 'number') return `<label class="f">${lab}${req}<input type="number" step="any" inputmode="decimal" data-f="${f.k}" value="${esc(val)}"></label>`;
    return `<label class="f">${f.l}${req}<input type="text" ${f.list ? `list="dl-${f.list}"` : ''} data-f="${f.k}" value="${esc(val)}" autocomplete="off"></label>`;
  }).join('');
}
function pickerHTML() {
  const col = TYPES[UI.type].color; let h = '';
  for (const s of S.sites) {
    const ps = S.parcels.filter(p => p.siteId === s.id); if (!ps.length) continue;
    h += `<div class="site-h">${esc(s.name)} <small>${nf(sum(ps.map(p => p.area)), 1)} ha · ${ps.length} parcelles</small><span class="sp"></span><button class="btn sm ghost" data-act="sall" data-a="${s.id}">Tout / rien</button></div><div class="parcels">`;
    ps.forEach(p => {
      h += `<div class="pc" data-pc="${p.id}" style="--pcol:${col}"><div class="pc-h"><div><b>${esc(p.name)}</b> <small>${nf(p.area, 2)} ha</small></div><button data-act="pall" data-p="${p.id}">Tout</button></div><div class="vg">`;
      for (let i = 0; i < p.nv; i++) h += `<button class="v" data-act="v" data-p="${p.id}" data-i="${i}">${i + 1}<small>${nf(vArea(p), 2)}</small></button>`;
      h += `</div></div>`;
    });
    h += `</div>`;
  }
  return h || `<div class="empty">Aucune parcelle. <a href="#params">Crée la structure</a>.</div>`;
}
function selCount() { let n = 0, a = 0, np = 0; for (const [pid, arr] of Object.entries(UI.sel)) { const p = P(pid); if (!p || !arr.length) continue; np++; n += arr.length; a += arr.length * vArea(p); } return { n, a, np }; }
function refreshSel() {
  const dar = UI.type === 'recolte' ? darMap(UI.date) : {}; let bad = 0;
  $$('.pc').forEach(pc => {
    const p = P(pc.dataset.pc), arr = UI.sel[p.id] || []; pc.classList.toggle('has', arr.length > 0);
    $$('.v', pc).forEach(b => { const i = +b.dataset.i; b.classList.toggle('on', arr.includes(i)); const d = dar[vkey(p, i)]; b.classList.toggle('bad', !!d); b.title = d ? `DAR jusqu’au ${fmtD(d.until)} (${d.produit})` : ''; if (d && arr.includes(i)) bad++; });
  });
  const c = selCount();
  const sb = $('#sumbar'); if (sb) sb.innerHTML = `<div><small>Parcelles</small><b>${c.np}</b></div><div><small>Vannes</small><b>${c.n}</b></div><div><small>Surface</small><b>${nf(c.a, 2)} ha</b></div>${bad ? `<div style="color:#ffb3a7"><small>⚠ DAR</small><b>${bad} vanne(s)</b></div>` : ''}<span class="sp"></span><button class="btn sm sec" data-act="clearsel">Vider</button><button class="btn" style="background:var(--g400);color:var(--g950)" data-act="save-rec">${ico('check')} ${UI.editId ? 'Mettre à jour' : 'Enregistrer'}</button>`;
}
function weekStripHTML() {
  const ws = weekStart(UI.date), t = today(); let h = `<button class="wk-nav" data-act="wk" data-a="-7" title="Semaine précédente">${ico('chevL')}</button>`;
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i), types = [...new Set(S.records.filter(r => r.date === d).map(r => r.type))].slice(0, 5);
    h += `<button class="wd ${d === UI.date ? 'on' : ''} ${d === t ? 'today' : ''}" data-act="day" data-a="${d}">${DAYS[i]}<b>${+d.slice(8)}</b><div class="dots">${types.map(x => `<i style="background:${TYPES[x].color}"></i>`).join('')}</div></button>`;
  }
  return h + `<button class="wk-nav" data-act="wk" data-a="7" title="Semaine suivante">${ico('chevR')}</button>`;
}
function journalRows() {
  const { from, to } = UI.range;
  return S.records.filter(r => r.date >= from && r.date <= to && (!UI.jfilter || r.type === UI.jfilter)).sort((a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (b.ts || 0) - (a.ts || 0));
}
PAGES.saisie = {
  render() {
    const col = TYPES[UI.type].color, ws = weekStart(UI.date), w = isoWeek(UI.date);
    const rows = journalRows();
    const byType = {}; rows.forEach(r => { byType[r.type] = (byType[r.type] || 0) + 1; });
    return `${topbar('Saisie du journal', `Semaine ${w.w} · ${DAYS_L[dow(UI.date)]} ${fmtD(UI.date)}`, `<button class="btn sec" data-act="nav" data-a="#carte">${ico('map')} Voir la carte</button>`)}
    ${datalists()}
    <div class="card">
      <div class="week" id="wk">${weekStripHTML()}</div>
      <div class="row" style="margin-bottom:14px"><label class="f" style="width:170px">Date<input type="date" data-f0="date" value="${UI.date}"></label>
        ${UI.editId ? `<span class="chip on" style="background:var(--vio)">${ico('edit')} Modification en cours</span><button class="btn sm sec" data-act="cancel-edit">Annuler</button>` : ''}</div>
      <div class="row" style="gap:8px;margin-bottom:16px">${Object.entries(TYPES).map(([k, t]) => `<button class="chip ${UI.type === k ? 'on' : ''}" style="${UI.type === k ? `background:${t.color}` : ''}" data-act="type" data-a="${k}" ${UI.editId ? 'disabled' : ''}>${ico(t.icon)} ${t.label}</button>`).join('')}</div>
      <div class="fields" id="ffields">${fieldsHTML()}</div>
      <div class="fields mt2"><label class="f">Note (facultatif)<input type="text" data-f0="note" value="${esc(UI.note)}"></label>
        ${UI.editId ? '' : `<label class="f">Répéter chaque jour jusqu’au (facultatif)<input type="date" data-f0="repeatTo" value="${UI.repeatTo}" min="${UI.date}"></label>`}</div>
      <div class="hint mt2" style="margin-bottom:0">Choisis les vannes concernées ci-dessous — chaque vanne = parcelle ÷ nombre de vannes.</div>
      <div id="picker">${pickerHTML()}</div>
      <div class="sumbar" id="sumbar"></div>
    </div>
    <div class="card mt"><div class="row"><h3>Journal</h3><span class="sp"></span>
        <select class="inp" style="width:auto" data-jf>${optList([['', 'Tous les types'], ...Object.entries(TYPES).map(([k, t]) => [k, t.label])], UI.jfilter)}</select></div>
      <div class="mt2">${rangeBar()}</div>
      <div class="row mt2 small muted">${Object.entries(byType).map(([k, n]) => `${typePill(k)} ${n}`).join(' &nbsp; ') || 'Aucune saisie sur la période.'}</div>
      <div class="row mt2"><button class="btn sm sec" data-act="exp-journal">${ico('download')} Journal (Excel/CSV)</button><button class="btn sm sec" data-act="exp-vannes">${ico('download')} Détail par vanne (CSV)</button><button class="btn sm vio" data-act="report">${ico('print')} Rapport imprimable / PDF</button></div>
      <div class="scroll mt2">${rows.length ? `<table class="t"><thead><tr><th>Date</th><th>Type</th><th>Détail</th><th>Parcelles / vannes</th><th>Surface</th><th></th></tr></thead><tbody>
        ${rows.map(r => `<tr><td class="num" style="white-space:nowrap">${fmtD(r.date)}</td><td>${typePill(r.type)}</td><td>${esc(recSummary(r))}${r.note ? `<div class="small muted">${esc(r.note)}</div>` : ''}</td><td class="small">${esc(targetsLabel(r))}</td><td class="num">${nf(recArea(r), 2)} ha</td>
        <td style="white-space:nowrap"><button class="btn sm ghost" data-act="edit-rec" data-a="${r.id}" title="Modifier">${ico('edit')}</button><button class="btn sm ghost" data-act="dup-rec" data-a="${r.id}" title="Dupliquer">${ico('copy')}</button><button class="btn sm ghost" data-act="del-rec" data-a="${r.id}" title="Supprimer">${ico('trash')}</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Rien à afficher pour cette période.</div>'}</div>
    </div>`;
  },
  mount() {
    refreshSel();
    $$('[data-jf]').forEach(el => el.onchange = () => { UI.jfilter = el.value; render(); });
    $$('[data-f0]').forEach(el => el.onchange = () => {
      const k = el.dataset.f0; UI[k] = el.value;
      if (k === 'date') { if (!UI.date) UI.date = today(); render(); }
    });
  }
};
document.addEventListener('input', e => {
  const k = e.target.dataset && e.target.dataset.f; if (!k || UI.page !== 'saisie') return;
  UI.vals[k] = e.target.value;
});
document.addEventListener('change', e => {
  const k = e.target.dataset && e.target.dataset.f; if (!k || UI.page !== 'saisie') return;
  UI.vals[k] = e.target.value;
  if (k === 'cat') { UI.vals.niveau = ''; $('#ffields').innerHTML = fieldsHTML(); }
  if (k === 'produit') {
    const known = knownProducts().get(e.target.value.trim());
    if (known) { const keys = ['famille', 'dose', 'unite', 'dar', 'bouillie', 'cible', 'kgha', 'n', 'p', 'kk', 'ec', 'ph']; let filled = false; keys.forEach(x => { if (known.d[x] != null && (UI.vals[x] === undefined || UI.vals[x] === '' || x === 'unite') && FIELDS[UI.type].some(f => f.k === x)) { UI.vals[x] = String(known.d[x]); filled = true; } }); if (filled) { $('#ffields').innerHTML = fieldsHTML(); toast('Valeurs habituelles du produit reprises', 'ok'); } }
  }
});
ACT.day = el => { UI.date = el.dataset.a; if (UI.repeatTo && UI.repeatTo < UI.date) UI.repeatTo = ''; render(); };
ACT.wk = el => { UI.date = addDays(UI.date, +el.dataset.a); render(); };
ACT.type = el => { UI.type = el.dataset.a; UI.vals = defaultVals(UI.type); render(); };
ACT.v = el => {
  const pid = el.dataset.p, i = +el.dataset.i; const a = UI.sel[pid] = UI.sel[pid] || [];
  const k = a.indexOf(i); if (k >= 0) a.splice(k, 1); else a.push(i); refreshSel();
};
ACT.pall = el => { const p = P(el.dataset.p), a = UI.sel[p.id] || []; UI.sel[p.id] = a.length === p.nv ? [] : Array.from({ length: p.nv }, (_, i) => i); refreshSel(); };
ACT.sall = el => {
  const ps = S.parcels.filter(p => p.siteId === el.dataset.a); const all = ps.every(p => (UI.sel[p.id] || []).length === p.nv);
  ps.forEach(p => UI.sel[p.id] = all ? [] : Array.from({ length: p.nv }, (_, i) => i)); refreshSel();
};
ACT.clearsel = () => { UI.sel = {}; refreshSel(); };
ACT['cancel-edit'] = () => { UI.editId = null; UI.vals = defaultVals(UI.type); UI.sel = {}; UI.note = ''; render(); };
ACT['save-rec'] = async () => {
  const type = UI.type, d = {};
  for (const f of FIELDS[type]) {
    let v = UI.vals[f.k]; v = f.t === 'number' ? num(v) : (v || '').toString().trim();
    if (f.req && (v === null || v === '')) { toast(`Champ requis : ${f.l}`, 'err'); return; }
    if (v !== null && v !== '') d[f.k] = v;
  }
  const t = {}; for (const [pid, arr] of Object.entries(UI.sel)) if (arr.length) t[pid] = [...arr].sort((a, b) => a - b);
  if (!Object.keys(t).length) { toast('Sélectionne au moins une vanne', 'err'); return; }
  if (type === 'recolte') {
    const dm = darMap(UI.date); const bad = targetsOf({ t }).filter(x => dm[x.key]);
    if (bad.length && !(await confirmBox(`⚠ ${bad.length} vanne(s) sont sous délai avant récolte (DAR) à cette date. Enregistrer quand même ?`, 'Enregistrer quand même'))) return;
  }
  if (UI.editId) {
    const r = S.records.find(x => x.id === UI.editId); Object.assign(r, { date: UI.date, d, t, note: UI.note });
    UI.editId = null; toast('Saisie mise à jour', 'ok');
  } else {
    const dates = [UI.date]; if (UI.repeatTo && UI.repeatTo > UI.date) { let x = UI.date; while (x < UI.repeatTo && dates.length < 92) { x = addDays(x, 1); dates.push(x); } }
    dates.forEach((dt, k) => S.records.push({ id: uid(), date: dt, type, d: { ...d }, t: JSON.parse(JSON.stringify(t)), note: UI.note, ts: Date.now() + k }));
    toast(dates.length > 1 ? `${dates.length} saisies enregistrées` : 'Saisie enregistrée', 'ok'); UI.repeatTo = '';
  }
  save(); UI.sel = {}; UI.note = ''; render(); updateBadge();
};
ACT['edit-rec'] = el => {
  const r = S.records.find(x => x.id === el.dataset.a); if (!r) return;
  UI.editId = r.id; UI.type = r.type; UI.date = r.date; UI.note = r.note || ''; UI.vals = {}; Object.entries(r.d).forEach(([k, v]) => UI.vals[k] = String(v));
  UI.sel = JSON.parse(JSON.stringify(r.t)); render(); scrollTo({ top: 0, behavior: 'smooth' });
};
ACT['dup-rec'] = el => {
  const r = S.records.find(x => x.id === el.dataset.a); if (!r) return;
  UI.editId = null; UI.type = r.type; UI.date = today(); UI.note = r.note || ''; UI.vals = {}; Object.entries(r.d).forEach(([k, v]) => UI.vals[k] = String(v));
  UI.sel = JSON.parse(JSON.stringify(r.t)); render(); scrollTo({ top: 0, behavior: 'smooth' }); toast('Copie chargée : ajuste la date puis enregistre', 'ok');
};
ACT['del-rec'] = async el => { if (await confirmBox('Supprimer cette saisie ?', 'Supprimer')) { S.records = S.records.filter(x => x.id !== el.dataset.a); save(); render(); updateBadge(); toast('Supprimée'); } };

/* ----- exports journal ----- */
function recDetailCols(r) {
  const d = r.d || {};
  return [d.produit || d.travail || d.methode || (d.cat ? OBS[d.cat].label : ''), d.famille || '', csvNum(d.dose ?? d.kgha ?? ''), d.unite || (d.kgha != null ? 'kg/ha' : ''), d.cible || d.detail || '', csvNum(d.dar), csvNum(d.heures), csvNum(d.volume), csvNum(d.kg), csvNum(d.n), csvNum(d.p), csvNum(d.kk), csvNum(d.ouvriers), d.niveau || '', csvNum(d.valeur)];
}
ACT['exp-journal'] = () => {
  const { from, to } = UI.range; const rows = [['Date', 'Semaine', 'Type', 'Produit / travail', 'Famille', 'Dose', 'Unité', 'Cible / précision', 'DAR (j)', 'Heures', 'Volume m3', 'Récolte kg', 'N %', 'P2O5 %', 'K2O %', 'Ouvriers', 'Niveau', 'Mesure', 'Parcelles / vannes', 'Nb vannes', 'Surface ha', 'Note']];
  recs(from, to).sort((a, b) => a.date < b.date ? -1 : 1).forEach(r => rows.push([fmtD(r.date), 'S' + isoWeek(r.date).w, TYPES[r.type].label, ...recDetailCols(r), targetsLabel(r), targetsOf(r).length, csvNum(+recArea(r).toFixed(3)), r.note || '']));
  download(`journal_${from}_${to}.csv`, csv(rows), 'text/csv;charset=utf-8'); toast('Journal exporté', 'ok');
};
ACT['exp-vannes'] = () => {
  const { from, to } = UI.range; const rows = [['Date', 'Semaine', 'Type', 'Produit / travail', 'Exploitation', 'Parcelle', 'Vanne', 'Surface vanne ha', 'Valeur', 'Unité']];
  recs(from, to).sort((a, b) => a.date < b.date ? -1 : 1).forEach(r => {
    const T = targetsOf(r), A = sum(T.map(t => t.a)), d = r.d;
    T.forEach(t => {
      let val = '', un = '';
      if (r.type === 'irrigation') { val = d.heures; un = 'h'; } else if (r.type === 'recolte') { val = A ? +(d.kg * t.a / A).toFixed(2) : ''; un = 'kg'; } else if (d.dose != null) { val = d.dose; un = d.unite || ''; } else if (d.kgha != null) { val = d.kgha; un = 'kg/ha'; } else if (d.niveau) { val = d.niveau; }
      rows.push([fmtD(r.date), 'S' + isoWeek(r.date).w, TYPES[r.type].label, d.produit || d.travail || d.methode || (d.cat ? OBS[d.cat].label : ''), SITE(t.p.siteId)?.name || '', t.p.name, t.i + 1, csvNum(+t.a.toFixed(4)), csvNum(val), un]);
    });
  });
  download(`detail_vannes_${from}_${to}.csv`, csv(rows), 'text/csv;charset=utf-8'); toast('Détail par vanne exporté', 'ok');
};
ACT.report = () => {
  const { from, to } = UI.range, R = $('#report'); const rs = recs(from, to).sort((a, b) => a.date < b.date ? -1 : 1);
  const wk = (dow(from) === 0 && to === addDays(from, 6)) ? ` — Semaine ${isoWeek(from).w}` : '';
  let h = `<h1>${esc(S.settings.farm)} — Rapport d’activité${wk}</h1><div class="muted">Période ${fmtD(from)} → ${fmtD(to)} · édité le ${fmtD(today())} · ${nf(totalArea(), 1)} ha, ${S.parcels.length} parcelles, ${totalVannes()} vannes</div>`;
  h += `<h2>Synthèse</h2><table><thead><tr><th>Type</th><th>Saisies</th><th>Vannes-passages</th><th>Surface cumulée (ha)</th></tr></thead><tbody>${Object.entries(TYPES).map(([k, t]) => { const l = rs.filter(r => r.type === k); if (!l.length) return ''; return `<tr><td>${t.label}</td><td>${l.length}</td><td>${sum(l.map(r => targetsOf(r).length))}</td><td>${nf(sum(l.map(recArea)), 2)}</td></tr>`; }).join('')}</tbody></table>`;
  const kg = sum(rs.filter(r => r.type === 'recolte').map(r => +r.d.kg || 0)); if (kg) h += `<p><b>Récolte :</b> ${nf(kg, 0)} kg</p>`;
  h += `<h2>Journal détaillé</h2><table><thead><tr><th>Date</th><th>Type</th><th>Détail</th><th>Parcelles / vannes</th><th>Surface</th></tr></thead><tbody>${rs.map(r => `<tr><td>${fmtD(r.date)}</td><td>${TYPES[r.type].label}</td><td>${esc(recSummary(r))}</td><td>${esc(targetsLabel(r))}</td><td>${nf(recArea(r), 2)} ha</td></tr>`).join('') || '<tr><td colspan="5">Aucune saisie</td></tr>'}</tbody></table>`;
  ['traitement', 'irrigation', 'fertigation', 'engrais', 'vigueur', 'adventices', 'sanitaire', 'recolte'].forEach(id => { const m = buildMapSVG({ layer: id, from, to, cols: 4 }); if (m.L.nOn) h += `<div style="page-break-before:always"></div><h2>${LAYERS.find(l => l.id === id).label}</h2>${m.svg}`; });
  const md = Object.keys(S.meteo).filter(d => d >= from && d <= to).sort(); if (md.length) h += `<h2>Météo</h2><table><thead><tr><th>Date</th><th>T° max</th><th>T° min</th><th>HR %</th><th>Pluie mm</th><th>ET0 mm</th></tr></thead><tbody>${md.map(d => { const m = S.meteo[d]; return `<tr><td>${fmtD(d)}</td><td>${nf(m.tmax, 1)}</td><td>${nf(m.tmin, 1)}</td><td>${nf(m.hum, 0)}</td><td>${nf(m.rain, 1)}</td><td>${nf(m.et0, 1)}</td></tr>`; }).join('')}</tbody></table>`;
  const ro = S.roots.filter(r => r.date >= from && r.date <= to); if (ro.length) h += `<h2>Brix & yeux</h2><table><thead><tr><th>Date</th><th>Parcelle</th><th>Brix</th><th>Yeux</th></tr></thead><tbody>${ro.map(r => `<tr><td>${fmtD(r.date)}</td><td>${esc(r.pid ? (P(r.pid)?.name || '') : 'Toutes')}</td><td>${nf(r.brix, 1)}</td><td>${nf(r.yeux, 0)}</td></tr>`).join('')}</tbody></table>`;
  R.innerHTML = h; setTimeout(() => { window.print(); }, 250);
};
window.addEventListener('afterprint', () => { const R = $('#report'); if (R) R.innerHTML = ''; });

/* =====================================================================
   CARTES
   ===================================================================== */
function mapOpts() { const m = UI.map; return m.layer === 'since' ? { type: m.stype, match: m.smatch } : m.layer === 'traitement' ? { match: m.match } : {}; }
PAGES.carte = {
  render() {
    const m = UI.map, prods = [...new Set(S.records.filter(r => r.type === 'traitement').map(r => r.d.produit))].filter(Boolean);
    const out = buildMapSVG({ layer: m.layer, from: UI.range.from, to: UI.range.to, opts: mapOpts(), cols: 4 });
    const noRange = ['since', 'dar'].includes(m.layer);
    return `${topbar('Cartes de l’exploitation', 'Chaque vanne colorée selon la donnée choisie — export image prêt à partager', `<button class="btn" data-act="exp-png">${ico('image')} Exporter l’image (PNG)</button>`)}
    <div class="card">
      <div class="row" style="align-items:flex-end">
        <label class="f" style="min-width:240px">Couche<select data-m="layer">${LAYERS.map(l => `<option value="${l.id}" ${l.id === m.layer ? 'selected' : ''}>${l.label}</option>`).join('')}</select></label>
        ${m.layer === 'traitement' ? `<label class="f" style="min-width:200px">Produit<select data-m="match"><option value="">Tous les produits</option>${prods.map(p => `<option ${p === m.match ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select></label>` : ''}
        ${m.layer === 'since' ? `<label class="f">Type de passage<select data-m="stype">${optList(['traitement', 'irrigation', 'fertigation', 'engrais', 'desherbage'].map(k => [k, TYPES[k].label]), m.stype)}</select></label><label class="f">Filtre (ex. fongicide)<input type="text" data-m="smatch" value="${esc(m.smatch)}"></label>` : ''}
      </div>
      <div class="mt2">${rangeBar()}</div>
      ${noRange ? `<div class="small muted mt2">Cette couche est calculée « à la date de fin » de la période (${fmtD(UI.range.to)}).</div>` : ''}
    </div>
    <div class="mapwrap mt">${out.svg}</div>
    <div class="small muted mt2">Astuce : saisis toute ta semaine dans « Saisie », puis choisis la semaine ici et exporte l’image de la couche voulue (traitements, zones faibles/normales, mauvaises herbes…).</div>`;
  },
  mount() {
    $$('[data-m]').forEach(el => el.onchange = () => { UI.map[el.dataset.m] = el.value; if (el.dataset.m === 'layer') UI.map.match = ''; render(); });
  }
};
ACT['exp-png'] = async () => {
  try {
    const m = buildMapSVG({ layer: UI.map.layer, from: UI.range.from, to: UI.range.to, opts: mapOpts(), cols: 4 });
    const blob = await svgToPng(m.svg, m.W, m.H, 2);
    download(`carte_${UI.map.layer}_${UI.range.from}_${UI.range.to}.png`, blob); toast('Image exportée', 'ok');
  } catch (e) { toast('Export image impossible sur ce navigateur', 'err'); }
};

/* =====================================================================
   SUIVI : MÉTÉO + RACINES (BRIX / YEUX)
   ===================================================================== */
PAGES.suivi = {
  render() {
    const tab = UI.suivi.tab;
    return `${topbar('Météo & réserves racinaires', 'Températures, humidité, Brix et nombre d’yeux — la base des corrélations', `<div class="seg"><button class="${tab === 'meteo' ? 'on' : ''}" data-act="stab" data-a="meteo">${ico('cloud')} Météo</button><button class="${tab === 'racines' ? 'on' : ''}" data-act="stab" data-a="racines">${ico('spear')} Brix & yeux</button></div>`)}
    ${tab === 'meteo' ? meteoHTML() : racinesHTML()}`;
  },
  mount() {
    if (UI.suivi.tab === 'meteo') {
      const t = today(), from = addDays(t, -30), to = addDays(t, 7);
      drawChart($('#ch-met'), { from, to, bands: stageBands(+from.slice(0, 4), +to.slice(0, 4)), series: [{ name: 'T° max', unit: '°C', color: SERIES.tmax.color, data: seriesData('tmax', from, to) }, { name: 'T° min', unit: '°C', color: SERIES.tmin.color, data: seriesData('tmin', from, to) }, { name: 'Humidité', unit: '%', color: SERIES.hum.color, axis: 1, data: seriesData('hum', from, to) }] });
    } else {
      const t = today(), from = addDays(t, -365), to = t;
      drawChart($('#ch-rac'), { from, to, bands: stageBands(+from.slice(0, 4), +to.slice(0, 4)), series: [{ name: 'Brix', unit: '°Bx', color: SERIES.brix.color, dots: 1, data: seriesData('brix', from, to) }, { name: 'Yeux', unit: '', color: SERIES.yeux.color, dots: 1, axis: 1, data: seriesData('yeux', from, to) }] });
    }
  }
};
ACT.stab = el => { UI.suivi.tab = el.dataset.a; render(); };
function meteoHTML() {
  const t = today(), rows = Object.keys(S.meteo).sort().reverse().slice(0, 60), m = S.meteo[UI.suivi.md] || {};
  return `<div class="card"><h3>${UI.suivi.md ? 'Modifier le ' + fmtD(UI.suivi.md) : 'Saisir une journée'}</h3><div class="hint">Saisie manuelle, ou import automatique des 30 derniers jours + 7 jours de prévision (nécessite internet et les coordonnées GPS dans Paramètres).</div>
    <div class="fields"><label class="f">Date<input type="date" id="m-date" value="${UI.suivi.md || t}"></label>
      <label class="f">T° max (°C)<input type="number" step="any" id="m-tmax" value="${m.tmax ?? ''}"></label><label class="f">T° min (°C)<input type="number" step="any" id="m-tmin" value="${m.tmin ?? ''}"></label>
      <label class="f">Humidité moy. (%)<input type="number" step="any" id="m-hum" value="${m.hum ?? ''}"></label><label class="f">Pluie (mm)<input type="number" step="any" id="m-rain" value="${m.rain ?? ''}"></label><label class="f">ET0 (mm)<input type="number" step="any" id="m-et0" value="${m.et0 ?? ''}"></label></div>
    <div class="row mt2"><button class="btn" data-act="met-save">${ico('check')} Enregistrer</button>${UI.suivi.md ? `<button class="btn sec" data-act="met-cancel">Annuler</button>` : ''}<span class="sp"></span><button class="btn vio" data-act="met-import">${ico('refresh')} Importer la météo automatiquement</button><button class="btn sm sec" data-act="exp-met">${ico('download')} CSV</button></div></div>
  <div class="card mt"><h3>30 derniers jours et prévision</h3><div id="ch-met"></div></div>
  <div class="card mt"><h3>Historique</h3><div class="scroll">${rows.length ? `<table class="t"><thead><tr><th>Date</th><th>T° max</th><th>T° min</th><th>T° moy</th><th>HR %</th><th>Pluie</th><th>ET0</th><th>Source</th><th></th></tr></thead><tbody>${rows.map(d => { const x = S.meteo[d]; return `<tr><td class="num">${fmtD(d)}${d > t ? ' <span class="pill" style="background:#e5eefa;color:#2a7cc0">prévision</span>' : ''}</td><td class="num">${nf(x.tmax, 1)}</td><td class="num">${nf(x.tmin, 1)}</td><td class="num">${nf(tmoy(x), 1)}</td><td class="num">${nf(x.hum, 0)}</td><td class="num">${nf(x.rain, 1)}</td><td class="num">${nf(x.et0, 1)}</td><td class="small muted">${x.src === 'auto' ? 'auto' : 'manuel'}</td><td style="white-space:nowrap"><button class="btn sm ghost" data-act="met-edit" data-a="${d}">${ico('edit')}</button><button class="btn sm ghost" data-act="met-del" data-a="${d}">${ico('trash')}</button></td></tr>`; }).join('')}</tbody></table>` : '<div class="empty">Aucune donnée météo.</div>'}</div></div>`;
}
ACT['met-save'] = () => {
  const d = $('#m-date').value; if (!d) { toast('Date requise', 'err'); return; }
  const x = { tmax: num($('#m-tmax').value), tmin: num($('#m-tmin').value), hum: num($('#m-hum').value), rain: num($('#m-rain').value), et0: num($('#m-et0').value), src: 'manual' };
  if (x.tmax != null && x.tmin != null && x.tmin > x.tmax) { toast('T° min supérieure à T° max ?', 'err'); return; }
  if (Object.values(x).every(v => v === null || v === 'manual')) { toast('Renseigne au moins une valeur', 'err'); return; }
  S.meteo[d] = x; UI.suivi.md = ''; save(); render(); updateBadge(); toast('Météo enregistrée', 'ok');
};
ACT['met-cancel'] = () => { UI.suivi.md = ''; render(); };
ACT['met-edit'] = el => { UI.suivi.md = el.dataset.a; render(); scrollTo({ top: 0, behavior: 'smooth' }); };
ACT['met-del'] = async el => { if (await confirmBox('Supprimer cette journée météo ?', 'Supprimer')) { delete S.meteo[el.dataset.a]; save(); render(); } };
ACT['exp-met'] = () => { const rows = [['Date', 'Tmax', 'Tmin', 'HR %', 'Pluie mm', 'ET0 mm']]; Object.keys(S.meteo).sort().forEach(d => { const m = S.meteo[d]; rows.push([fmtD(d), csvNum(m.tmax), csvNum(m.tmin), csvNum(m.hum), csvNum(m.rain), csvNum(m.et0)]); }); download('meteo.csv', csv(rows), 'text/csv;charset=utf-8'); };
ACT['met-import'] = async () => {
  const la = num(S.settings.lat), lo = num(S.settings.lon);
  if (la == null || lo == null) { await modal({ title: 'Coordonnées manquantes', body: '<p>Renseigne la latitude et la longitude de l’exploitation dans <b>Paramètres → Localisation</b> pour activer l’import météo automatique.</p>', actions: [{ label: 'OK', v: true }] }); return; }
  toast('Import météo en cours…');
  try {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&daily=temperature_2m_max,temperature_2m_min,relative_humidity_2m_mean,precipitation_sum,et0_fao_evapotranspiration&past_days=30&forecast_days=7&timezone=auto`;
    const j = await (await fetch(u)).json(); const D = j.daily; if (!D || !D.time) throw new Error('format');
    let n = 0;
    D.time.forEach((d, i) => {
      const old = S.meteo[d]; if (old && old.src === 'manual') return;
      S.meteo[d] = { tmax: D.temperature_2m_max[i], tmin: D.temperature_2m_min[i], hum: D.relative_humidity_2m_mean ? D.relative_humidity_2m_mean[i] : null, rain: D.precipitation_sum[i], et0: D.et0_fao_evapotranspiration[i], src: 'auto' }; n++;
    });
    save(); render(); updateBadge(); toast(`${n} jours importés (tes saisies manuelles sont conservées)`, 'ok');
  } catch (e) { toast('Import impossible : pas d’internet ou service indisponible. Saisie manuelle possible.', 'err'); }
};
function racinesHTML() {
  const rows = [...S.roots].sort((a, b) => a.date < b.date ? 1 : -1).slice(0, 80);
  const lastBy = S.parcels.map(p => { const l = S.roots.filter(r => r.pid === p.id).sort((a, b) => a.date < b.date ? 1 : -1)[0]; return { p, l }; });
  return `<div class="card"><h3>Saisir une mesure</h3><div class="hint">Brix des racines/griffes et nombre d’yeux. Choisis une parcelle précise, ou « Toutes » pour une moyenne exploitation.</div>
    <div class="fields"><label class="f">Date<input type="date" id="r-date" value="${today()}"></label>
      <label class="f">Parcelle<select id="r-pid"><option value="">Toutes (moyenne)</option>${S.parcels.map(p => `<option value="${p.id}">${esc(parcelLabel(p))}</option>`).join('')}</select></label>
      <label class="f">Brix (°Bx)<input type="number" step="any" id="r-brix"></label><label class="f">Nombre d’yeux<input type="number" step="any" id="r-yeux"></label><label class="f">Note<input type="text" id="r-note"></label></div>
    <div class="row mt2"><button class="btn" data-act="rac-save">${ico('check')} Enregistrer</button><span class="sp"></span><button class="btn sm sec" data-act="exp-rac">${ico('download')} CSV</button></div></div>
  <div class="card mt"><h3>Évolution sur 12 mois</h3><div class="hint">Les bandes colorées sont les stades de ton calendrier cultural.</div><div id="ch-rac"></div></div>
  <div class="grid g2 mt"><div class="card"><h3>Dernière mesure par parcelle</h3><div class="scroll"><table class="t"><thead><tr><th>Parcelle</th><th>Date</th><th>Brix</th><th>Yeux</th></tr></thead><tbody>${lastBy.map(({ p, l }) => `<tr><td>${esc(parcelLabel(p))}</td><td class="num">${l ? fmtD(l.date) : '—'}</td><td class="num">${l ? nf(l.brix, 1) : '—'}</td><td class="num">${l ? nf(l.yeux, 0) : '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">Aucune parcelle</td></tr>'}</tbody></table></div></div>
  <div class="card"><h3>Historique</h3><div class="scroll" style="max-height:380px">${rows.length ? `<table class="t"><thead><tr><th>Date</th><th>Parcelle</th><th>Brix</th><th>Yeux</th><th></th></tr></thead><tbody>${rows.map(r => `<tr><td class="num">${fmtD(r.date)}</td><td>${esc(r.pid ? (P(r.pid)?.name || '?') : 'Toutes')}</td><td class="num">${nf(r.brix, 1)}</td><td class="num">${nf(r.yeux, 0)}</td><td><button class="btn sm ghost" data-act="rac-del" data-a="${r.id}">${ico('trash')}</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">Aucune mesure.</div>'}</div></div></div>`;
}
ACT['rac-save'] = () => {
  const x = { id: uid(), date: $('#r-date').value, pid: $('#r-pid').value, brix: num($('#r-brix').value), yeux: num($('#r-yeux').value), note: $('#r-note').value.trim() };
  if (!x.date) { toast('Date requise', 'err'); return; } if (x.brix == null && x.yeux == null) { toast('Renseigne le Brix et/ou les yeux', 'err'); return; }
  S.roots.push(x); save(); render(); toast('Mesure enregistrée', 'ok');
};
ACT['rac-del'] = async el => { if (await confirmBox('Supprimer cette mesure ?', 'Supprimer')) { S.roots = S.roots.filter(r => r.id !== el.dataset.a); save(); render(); } };
ACT['exp-rac'] = () => { const rows = [['Date', 'Parcelle', 'Brix', 'Yeux', 'Note']]; [...S.roots].sort((a, b) => a.date < b.date ? -1 : 1).forEach(r => rows.push([fmtD(r.date), r.pid ? (P(r.pid)?.name || '') : 'Toutes', csvNum(r.brix), csvNum(r.yeux), r.note])); download('brix_yeux.csv', csv(rows), 'text/csv;charset=utf-8'); };

/* =====================================================================
   ANALYSE : corrélations + comparaison d'années
   ===================================================================== */
function anRange() {
  const p = UI.an.period, t = today();
  if (p === 'all') { const ds = [...S.records.map(r => r.date), ...S.roots.map(r => r.date), ...Object.keys(S.meteo)].sort(); return { from: ds[0] || addDays(t, -365), to: ds.length ? (ds[ds.length - 1] > t ? ds[ds.length - 1] : t) : t }; }
  if (p === 'year') return { from: `${UI.an.year}-01-01`, to: `${UI.an.year}-12-31` };
  return { from: addDays(t, -(+p)), to: t };
}
PAGES.analyse = {
  render() {
    const a = UI.an, ks = Object.keys(SERIES), { from, to } = anRange();
    const pairs = corrPairs(a.a, a.b, from, to, a.win), pr = pearson(pairs);
    return `${topbar('Analyse & corrélations', 'Relie météo, Brix, yeux, irrigation, fertilisation et récolte', '')}
    <div class="card"><div class="row" style="align-items:flex-end">
      <label class="f" style="min-width:200px">Courbe 1 (axe gauche)<select data-an="a">${ks.map(k => `<option value="${k}" ${a.a === k ? 'selected' : ''}>${SERIES[k].label}</option>`).join('')}</select></label>
      <label class="f" style="min-width:200px">Courbe 2 (axe droit)<select data-an="b">${ks.map(k => `<option value="${k}" ${a.b === k ? 'selected' : ''}>${SERIES[k].label}</option>`).join('')}</select></label>
      <label class="f">Période<select data-an="period">${optList([['90', '90 derniers jours'], ['180', '6 mois'], ['365', '12 mois'], ['year', 'Année choisie'], ['all', 'Tout l’historique']], a.period)}</select></label>
      ${a.period === 'year' ? `<label class="f">Année<select data-an="year">${optList(years(), a.year)}</select></label>` : ''}
      <label class="f">Moyenne météo avant la mesure<select data-an="win">${optList([[1, 'Jour même'], [3, '3 jours'], [7, '7 jours'], [14, '14 jours']], a.win)}</select></label></div></div>
    <div class="card mt"><h3>${SERIES[a.a].label} & ${SERIES[a.b].label}</h3><div class="hint">Les bandes colorées = stades de culture. Survole la courbe pour lire les valeurs.</div><div id="ch-an"></div></div>
    <div class="grid g2 mt"><div class="card"><h3>Lien statistique</h3>
      ${pr ? `<div class="row" style="align-items:baseline"><b style="font-family:var(--serif);font-size:44px;color:${pr.r >= 0 ? 'var(--g600)' : 'var(--danger)'}">${nf(pr.r, 2)}</b><span class="muted">coefficient r · ${pr.n} points communs</span></div>` : ''}
      <p class="small" style="margin:6px 0 12px">${rWords(pr && pr.r, pr ? pr.n : 0)}</p>
      <div class="small muted">Lecture : r proche de +1 → les deux évoluent dans le même sens ; proche de −1 → sens opposé ; proche de 0 → pas de lien net. Une corrélation n’est pas une preuve de cause : elle sert à repérer des pistes.</div><div id="sc-an" class="mt"></div></div>
    <div class="card"><h3>Matrice de corrélation</h3><div class="hint">Facteurs (lignes) vs résultats (colonnes) sur la période choisie.</div><div id="mx-an" class="scroll"></div></div></div>
    <div class="card mt"><h3>Comparaison des campagnes</h3><div class="hint">Récoltes cumulées par année et par phase de récolte (selon ton calendrier). Les années à venir apparaissent automatiquement.</div><div id="yr-an"></div><div id="yr-tb" class="scroll mt2"></div></div>`;
  },
  mount() {
    $$('[data-an]').forEach(el => el.onchange = () => { UI.an[el.dataset.an] = ['win', 'year'].includes(el.dataset.an) ? +el.value : el.value; render(); });
    const a = UI.an, { from, to } = anRange(), A = SERIES[a.a], B = SERIES[a.b];
    drawChart($('#ch-an'), { from, to, bands: stageBands(+from.slice(0, 4), +to.slice(0, 4)), series: [{ name: A.label, unit: A.unit, color: A.color, bar: A.bar, dots: A.kind === 'point', data: seriesData(a.a, from, to) }, { name: B.label, unit: B.unit, color: B.color, bar: B.bar, dots: B.kind === 'point', axis: 1, data: seriesData(a.b, from, to) }] });
    drawScatter($('#sc-an'), corrPairs(a.a, a.b, from, to, a.win), `${A.label} (${A.unit})`, `${B.label} (${B.unit})`, B.color);
    const rowsK = ['tmax', 'tmin', 'tmoy', 'hum', 'rain', 'et0', 'irrig', 'uf_n'], colsK = ['brix', 'yeux', 'recolte'];
    $('#mx-an').innerHTML = `<table class="t"><thead><tr><th></th>${colsK.map(c => `<th>${SERIES[c].label}</th>`).join('')}</tr></thead><tbody>${rowsK.map(r => `<tr><td><b>${SERIES[r].label}</b></td>${colsK.map(c => { const p = pearson(corrPairs(r, c, from, to, a.win)); if (!p) return '<td class="muted small">n/a</td>'; const t = Math.min(1, Math.abs(p.r)); const bg = p.r >= 0 ? mix('#f4f2e8', '#3f9a5f', t) : mix('#f4f2e8', '#c8412f', t); return `<td style="background:${bg};color:${t > .55 ? '#fff' : '#14241b'};text-align:center;font-weight:700;border-radius:6px" class="num">${nf(p.r, 2)}<div style="font-size:10px;font-weight:500;opacity:.8">n=${p.n}</div></td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
    // années
    const rk = S.settings.stages.filter(s => s.kind === 'recolte'); const ys = years().filter(y => S.records.some(r => r.type === 'recolte' && r.date.startsWith(String(y))) || y === new Date().getFullYear());
    const groups = ys.map(y => ({ label: String(y), bars: rk.map(s => ({ name: s.name, color: s.color, v: sum(S.records.filter(r => r.type === 'recolte' && r.date.startsWith(String(y)) && (stageOn(r.date) || {}).id === s.id).map(r => +r.d.kg || 0)) })) }));
    drawBars($('#yr-an'), groups, 'kg');
    $('#yr-tb').innerHTML = `<table class="t"><thead><tr><th>Année</th><th>Phase</th><th>Récolte (kg)</th><th>kg/ha</th><th>Jours de récolte</th><th>Brix moyen</th></tr></thead><tbody>${ys.map(y => rk.map(s => { const l = S.records.filter(r => r.type === 'recolte' && r.date.startsWith(String(y)) && (stageOn(r.date) || {}).id === s.id); const kg = sum(l.map(r => +r.d.kg || 0)); const bx = S.roots.filter(r => r.date.startsWith(String(y)) && r.brix != null); return `<tr><td><b>${y}</b></td><td>${esc(s.name)}</td><td class="num">${nf(kg, 0)}</td><td class="num">${totalArea() ? nf(kg / totalArea(), 0) : '—'}</td><td class="num">${new Set(l.map(r => r.date)).size}</td><td class="num">${bx.length ? nf(mean(bx.map(r => +r.brix)), 1) : '—'}</td></tr>`; }).join('')).join('')}</tbody></table>`;
  }
};

/* =====================================================================
   RAPPELS : alertes, programmes, notifications, calendrier
   ===================================================================== */
PAGES.rappels = {
  render() {
    const al = computeAlerts(), st = S.settings, perm = ('Notification' in window) ? Notification.permission : 'unsupported';
    return `${topbar('Rappels & alertes', 'Pour ne plus jamais oublier un passage ni une saisie', '')}
    <div class="grid g-main">
      <div class="card"><h3>Alertes en cours</h3><div class="hint">Mises à jour à chaque saisie</div>${al.length ? al.map(alertHTML).join('') : `<div class="al ok"><span class="ic">${ico('check')}</span><div><b>Tout est à jour</b><span>Aucune alerte.</span></div></div>`}</div>
      <div class="card"><h3>Notifications</h3>
        <div class="hint">Statut : <b>${perm === 'granted' ? 'activées ✔' : perm === 'denied' ? 'bloquées (autorise-les dans le navigateur)' : perm === 'unsupported' ? 'non supportées ici' : 'non activées'}</b></div>
        <div class="fields"><label class="f">Rappel de saisie à<input type="time" data-s="remindTime" value="${st.remindTime}"></label><label class="f">Résumé du matin à<input type="time" data-s="morningTime" value="${st.morningTime}"></label></div>
        <div class="row mt2"><button class="btn" data-act="notif-on">${ico('bell')} Activer les notifications</button><button class="btn sec" data-act="notif-test">Tester</button></div>
        <div class="small muted mt2">Les notifications s’affichent quand l’application est ouverte ou installée et active. Pour être alerté même téléphone verrouillé, exporte aussi le <b>calendrier</b> ci-dessous : ton téléphone sonnera tout seul.</div>
        <button class="btn vio mt2" data-act="ics">${ico('cal')} Exporter les rappels vers mon calendrier (.ics)</button></div>
    </div>
    <div class="card mt"><h3>Programmes de passage</h3><div class="hint">Définis la fréquence voulue ; l’app te dit quelles vannes sont en retard, avec la carte correspondante.</div>
      ${S.programs.length ? `<div class="scroll"><table class="t"><thead><tr><th>Programme</th><th>Type</th><th>Filtre</th><th>Tous les</th><th>Fenêtre</th><th>Statut</th><th></th></tr></thead><tbody>${S.programs.map(pg => { const s = programStatus(pg); return `<tr><td><b>${esc(pg.label)}</b></td><td>${typePill(pg.type)}</td><td>${esc(pg.match || '—')}</td><td class="num">${pg.every} j</td><td class="small">${pg.from ? mdFmt(pg.from) + ' → ' + mdFmt(pg.to) : 'toute l’année'}</td><td>${pg.on === false ? '<span class="pill" style="background:#eee">en pause</span>' : !s ? '<span class="pill" style="background:#eee">hors fenêtre</span>' : s.late.length ? `<span class="pill" style="background:#fde3de;color:var(--danger)">${s.late.length} v. en retard</span>` : '<span class="pill" style="background:#e1f3e5;color:var(--ok)">à jour</span>'}</td><td style="white-space:nowrap"><button class="btn sm ghost" data-act="pg-toggle" data-a="${pg.id}">${pg.on === false ? 'Reprendre' : 'Pause'}</button><button class="btn sm ghost" data-act="pg-del" data-a="${pg.id}">${ico('trash')}</button></td></tr>`; }).join('')}</tbody></table></div>` : '<div class="empty">Aucun programme. Exemples : « Fongicide » tous les 14 jours · « Irrigation » tous les 2 jours · « Fertigation » tous les 7 jours.</div>'}
      <hr class="s"><h3 style="font-size:16px">Nouveau programme</h3>
      <div class="fields"><label class="f">Nom<input type="text" id="pg-label" placeholder="ex. Fongicide préventif"></label>
        <label class="f">Type de passage<select id="pg-type">${optList(['traitement', 'irrigation', 'fertigation', 'engrais', 'desherbage', 'travaux'].map(k => [k, TYPES[k].label]), 'traitement')}</select></label>
        <label class="f">Filtre produit / famille (facultatif)<input type="text" id="pg-match" placeholder="ex. fongicide"></label>
        <label class="f">Intervalle (jours)<input type="number" min="1" id="pg-every" value="14"></label>
        <label class="f">Actif du (facultatif)<input type="date" id="pg-from" value=""></label><label class="f">au<input type="date" id="pg-to" value=""></label></div>
      <div class="row mt2"><button class="btn" data-act="pg-add">${ico('plus')} Ajouter le programme</button></div></div>
    <div class="card mt"><h3>Seuils d’alerte météo</h3><div class="fields">
      <label class="f">Gel si T° min ≤ (°C)<input type="number" step="any" data-s="frost" value="${st.frost}"></label><label class="f">Chaleur si T° max ≥ (°C)<input type="number" step="any" data-s="heat" value="${st.heat}"></label>
      <label class="f">Humidité à risque ≥ (%)<input type="number" step="any" data-s="humRisk" value="${st.humRisk}"></label><label class="f">Rappel Brix tous les (j, 0 = off)<input type="number" data-s="brixEvery" value="${st.brixEvery}"></label></div></div>`;
  },
  mount() { bindSettings(); }
};
const mdFmt = md => md.slice(3) + '/' + md.slice(0, 2);
function bindSettings() {
  $$('[data-s]').forEach(el => el.onchange = () => { const k = el.dataset.s; const v = el.type === 'number' ? num(el.value) : el.value; S.settings[k] = (el.type === 'number' && v === null) ? '' : v; save(); if (['frost', 'heat', 'humRisk', 'brixEvery'].includes(k)) updateBadge(); toast('Enregistré', 'ok'); });
}
ACT['pg-add'] = () => {
  const label = $('#pg-label').value.trim(), every = num($('#pg-every').value); if (!label || !every || every < 1) { toast('Nom et intervalle requis', 'err'); return; }
  const f = $('#pg-from').value, t = $('#pg-to').value;
  S.programs.push({ id: uid(), label, type: $('#pg-type').value, match: $('#pg-match').value.trim(), every, from: f ? f.slice(5) : '', to: t ? t.slice(5) : '', on: true, created: today() });
  save(); render(); updateBadge(); toast('Programme ajouté', 'ok');
};
ACT['pg-toggle'] = el => { const p = S.programs.find(x => x.id === el.dataset.a); p.on = p.on === false; save(); render(); updateBadge(); };
ACT['pg-del'] = async el => { if (await confirmBox('Supprimer ce programme ?', 'Supprimer')) { S.programs = S.programs.filter(x => x.id !== el.dataset.a); save(); render(); updateBadge(); } };
ACT['notif-on'] = async () => {
  if (!('Notification' in window)) { toast('Notifications non supportées sur cet appareil', 'err'); return; }
  const r = await Notification.requestPermission(); S.settings.notif = r === 'granted'; save(); render();
  if (r === 'granted') { notify('Notifications activées', 'Tu seras averti des saisies manquantes et des retards.', '#home'); }
};
ACT['notif-test'] = () => { if (!('Notification' in window) || Notification.permission !== 'granted') { toast('Active d’abord les notifications', 'err'); return; } notify('Test — Asperge', 'Si tu vois ceci, les rappels fonctionnent.', '#rappels'); };
ACT.ics = () => {
  const st = S.settings, t = today(), stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', d8 = s => s.replace(/-/g, '');
  const ev = [];
  const hm = st.remindTime.replace(':', '') + '00';
  ev.push(['Saisir le journal Asperge', `${d8(t)}T${hm}`, 'RRULE:FREQ=DAILY', 'PT0M', 'Pense à saisir traitements, irrigation, fertigation et météo du jour.']);
  S.programs.filter(p => p.on !== false).forEach(pg => {
    const s = programStatus(pg, t); let next = t;
    if (!s) { const y = +t.slice(0, 4); next = pg.from ? (`${y}-${pg.from}` > t ? `${y}-${pg.from}` : `${y + 1}-${pg.from}`) : t; }
    else if (!s.late.length) { const last = Object.values(lastPassMap(pg.type, pg.match, t)); const mn = last.length ? last.sort()[0] : t; next = addDays(mn, pg.every); if (next < t) next = t; }
    ev.push([`Programme : ${pg.label}`, `${d8(next)}T${hm}`, `RRULE:FREQ=DAILY;INTERVAL=${pg.every}`, 'PT0M', `Passage prévu (${TYPES[pg.type].label}${pg.match ? ' — ' + pg.match : ''}) tous les ${pg.every} jours.`]);
  });
  st.stages.forEach(s => { const y = +t.slice(0, 4); const c = `${y}-${s.from}` >= t ? `${y}-${s.from}` : `${y + 1}-${s.from}`; ev.push([`Début : ${s.name}`, d8(c), 'RRULE:FREQ=YEARLY', '-P7D', `Début de la phase « ${s.name} » dans 7 jours.`, true]); });
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Asperge Pilotage//FR', 'CALSCALE:GREGORIAN'];
  ev.forEach((e, i) => { L.push('BEGIN:VEVENT', `UID:asperge-${i}-${stamp}@pilotage`, `DTSTAMP:${stamp}`, e[5] ? `DTSTART;VALUE=DATE:${e[1]}` : `DTSTART:${e[1]}`, `SUMMARY:${e[0]}`, `DESCRIPTION:${e[4]}`, e[2], 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e[0]}`, `TRIGGER:${e[3]}`, 'END:VALARM', 'END:VEVENT'); });
  L.push('END:VCALENDAR'); download('rappels_asperge.ics', L.join('\r\n'), 'text/calendar;charset=utf-8'); toast('Calendrier exporté : ouvre le fichier pour l’ajouter', 'ok');
};

/* =====================================================================
   PARAMÈTRES
   ===================================================================== */
const toDateVal = md => '2000-' + md, fromDateVal = v => v ? v.slice(5) : '';
PAGES.params = {
  render() {
    const st = S.settings, tot = totalArea(), diff = tot - st.target;
    return `${topbar('Paramètres', 'Structure de l’exploitation, calendrier cultural, sauvegardes', '')}
    <div class="card"><div class="row"><h3>Exploitation</h3><span class="sp"></span><span class="pill" style="background:${Math.abs(diff) < 0.05 ? '#e1f3e5' : '#fdf1d8'};color:${Math.abs(diff) < 0.05 ? 'var(--ok)' : 'var(--warn)'}">${nf(tot, 2)} ha saisis / objectif ${nf(st.target, 2)} ha</span></div>
      <div class="fields mt2"><label class="f">Nom de l’exploitation<input type="text" data-s="farm" value="${esc(st.farm)}"></label><label class="f">Surface totale visée (ha)<input type="number" step="any" data-s="target" value="${st.target}"></label>
        <label class="f">Latitude (météo auto)<input type="number" step="any" data-s="lat" value="${st.lat}" placeholder="ex. 30.4"></label><label class="f">Longitude<input type="number" step="any" data-s="lon" value="${st.lon}" placeholder="ex. -9.6"></label></div></div>
    <div class="card mt"><h3>Générateur rapide de parcelles</h3><div class="hint">Crée d’un coup toutes les parcelles d’une exploitation (ex. Asperge 1 : N parcelles de 6,5 ha, 6 vannes chacune). Tu pourras ensuite ajuster chaque parcelle (ex. 6,6 ha).</div>
      <div class="fields"><label class="f">Exploitation<input type="text" id="g-site" placeholder="Asperge 1"></label><label class="f">Nb de parcelles<input type="number" min="1" id="g-n" value="8"></label><label class="f">Surface / parcelle (ha)<input type="number" step="any" id="g-a" value="6.5"></label><label class="f">Vannes / parcelle<input type="number" min="1" id="g-v" value="6"></label><label class="f">Préfixe des noms<input type="text" id="g-p" value="P"></label></div>
      <div class="row mt2"><button class="btn" data-act="gen">${ico('plus')} Ajouter ces parcelles</button><span class="small muted" id="g-prev"></span></div></div>
    <div class="card mt"><div class="row"><h3>Parcelles & vannes</h3><span class="sp"></span><button class="btn sm sec" data-act="addp">${ico('plus')} Ajouter une parcelle</button></div>
      ${S.sites.map(s => { const ps = S.parcels.filter(p => p.siteId === s.id); return `<div class="site-h"><input class="inp" style="max-width:260px;font-weight:700" data-site="${s.id}" value="${esc(s.name)}"><small>${nf(sum(ps.map(p => p.area)), 2)} ha · ${ps.length} parcelles</small><span class="sp"></span><button class="btn sm ghost" data-act="del-site" data-a="${s.id}">${ico('trash')} Supprimer l’exploitation</button></div>
        <div class="scroll"><table class="t"><thead><tr><th>Nom</th><th>Surface (ha)</th><th>Vannes</th><th>Surface / vanne</th><th>Exploitation</th><th></th></tr></thead><tbody>${ps.map(p => `<tr><td><input class="inp" style="width:120px" data-pp="${p.id}" data-k="name" value="${esc(p.name)}"></td><td><input class="inp" type="number" step="any" style="width:110px" data-pp="${p.id}" data-k="area" value="${p.area}"></td><td><input class="inp" type="number" min="1" style="width:90px" data-pp="${p.id}" data-k="nv" value="${p.nv}"></td><td class="num">${nf(vArea(p), 4)} ha</td><td><select class="inp" style="width:auto" data-pp="${p.id}" data-k="siteId">${S.sites.map(x => `<option value="${x.id}" ${x.id === p.siteId ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></td><td><button class="btn sm ghost" data-act="del-p" data-a="${p.id}">${ico('trash')}</button></td></tr>`).join('')}</tbody></table></div>`; }).join('') || '<div class="empty">Aucune parcelle. Utilise le générateur ci-dessus.</div>'}
    </div>
    <div class="card mt"><h3>Calendrier cultural</h3><div class="hint">Les stades se répètent chaque année automatiquement (années suivantes incluses). Adapte les dates à ta conduite : récolte 1, végétation, récolte 2, repos…</div>
      <div class="scroll"><table class="t"><thead><tr><th>Stade</th><th>Du</th><th>Au</th><th>Nature</th><th>Couleur</th><th></th></tr></thead><tbody>${st.stages.map(s => `<tr><td><input class="inp" style="min-width:200px" data-st="${s.id}" data-k="name" value="${esc(s.name)}"></td><td><input class="inp" type="date" style="width:auto" data-st="${s.id}" data-k="from" value="${toDateVal(s.from)}"></td><td><input class="inp" type="date" style="width:auto" data-st="${s.id}" data-k="to" value="${toDateVal(s.to)}"></td><td><select class="inp" style="width:auto" data-st="${s.id}" data-k="kind">${optList([['recolte', 'Récolte'], ['veg', 'Végétation'], ['repos', 'Repos']], s.kind)}</select></td><td><input type="color" data-st="${s.id}" data-k="color" value="${s.color}" style="width:44px;height:36px;border:0;background:none"></td><td><button class="btn sm ghost" data-act="del-stage" data-a="${s.id}">${ico('trash')}</button></td></tr>`).join('')}</tbody></table></div>
      <div class="row mt2"><button class="btn sm sec" data-act="add-stage">${ico('plus')} Ajouter un stade</button></div><div class="mt2">${yearTimeline(today())}</div></div>
    <div class="card mt"><h3>Sauvegarde & données</h3><div class="hint">Les données sont stockées sur cet appareil. Fais une copie régulière (et avant de changer de téléphone).</div>
      <div class="row"><button class="btn" data-act="backup">${ico('download')} Télécharger la sauvegarde (.json)</button><label class="btn sec" style="cursor:pointer">${ico('upload')} Restaurer une sauvegarde<input type="file" accept=".json,application/json" id="restore" hidden></label><button class="btn sec" data-act="exp-all">${ico('download')} Tout le journal (CSV)</button><span class="sp"></span><button class="btn danger sm" data-act="reset">Tout effacer</button></div>
      <div class="small muted mt2">${S.records.length} saisies · ${Object.keys(S.meteo).length} jours météo · ${S.roots.length} mesures Brix/yeux${storageOK ? '' : ' · ⚠ stockage local indisponible'}</div></div>`;
  },
  mount() {
    bindSettings();
    const prev = () => { const n = num($('#g-n').value) || 0, a = num($('#g-a').value) || 0; $('#g-prev').textContent = `= ${nf(n * a, 2)} ha ajoutés (total après ajout : ${nf(totalArea() + n * a, 2)} ha sur ${nf(S.settings.target, 1)})`; };
    ['g-n', 'g-a'].forEach(i => $('#' + i).oninput = prev); prev();
    $$('[data-pp]').forEach(el => el.onchange = () => { const p = P(el.dataset.pp), k = el.dataset.k; if (k === 'area') p.area = Math.max(0, num(el.value) || 0); else if (k === 'nv') p.nv = Math.max(1, Math.round(num(el.value) || 1)); else p[k] = el.value; save(); render(); updateBadge(); });
    $$('[data-site]').forEach(el => el.onchange = () => { SITE(el.dataset.site).name = el.value.trim() || 'Exploitation'; save(); render(); });
    $$('[data-st]').forEach(el => el.onchange = () => { const s = S.settings.stages.find(x => x.id === el.dataset.st), k = el.dataset.k; s[k] = (k === 'from' || k === 'to') ? (fromDateVal(el.value) || s[k]) : el.value; save(); render(); });
    $('#restore').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try { const j = JSON.parse(await f.text()); if (!j.parcels || !j.settings) throw 0; if (!(await confirmBox('Remplacer toutes les données actuelles par cette sauvegarde ?', 'Restaurer'))) return; S = j; load2(); save(); render(); toast('Sauvegarde restaurée', 'ok'); } catch (err) { toast('Fichier de sauvegarde invalide', 'err'); }
    };
  }
};
function load2() { const d = defaultState(); S.settings = { ...d.settings, ...S.settings }; for (const k of ['sites', 'parcels', 'records', 'roots', 'programs']) S[k] = S[k] || []; S.meteo = S.meteo || {}; S.notified = S.notified || {}; }
ACT.gen = () => {
  const name = $('#g-site').value.trim(), n = Math.round(num($('#g-n').value) || 0), a = num($('#g-a').value), v = Math.round(num($('#g-v').value) || 0), pre = $('#g-p').value.trim();
  if (!name || n < 1 || !a || v < 1) { toast('Renseigne exploitation, nombre, surface et vannes', 'err'); return; }
  let s = S.sites.find(x => x.name.toLowerCase() === name.toLowerCase()); if (!s) { s = { id: uid(), name }; S.sites.push(s); }
  const start = S.parcels.filter(p => p.siteId === s.id).length;
  for (let i = 1; i <= n; i++) S.parcels.push({ id: uid(), siteId: s.id, name: `${pre}${start + i}`, area: a, nv: v });
  save(); render(); updateBadge(); toast(`${n} parcelles ajoutées à « ${s.name} »`, 'ok');
};
ACT.addp = async () => {
  if (!S.sites.length) { toast('Crée d’abord une exploitation avec le générateur', 'err'); return; }
  S.parcels.push({ id: uid(), siteId: S.sites[0].id, name: 'P' + (S.parcels.length + 1), area: 6.5, nv: 6 }); save(); render();
};
ACT['del-p'] = async el => {
  const p = P(el.dataset.a), n = S.records.filter(r => r.t[p.id]).length;
  if (await confirmBox(`Supprimer la parcelle ${esc(p.name)} ?${n ? ` ${n} saisie(s) y font référence : elles resteront dans le journal mais ne seront plus cartographiées.` : ''}`, 'Supprimer')) { S.parcels = S.parcels.filter(x => x.id !== p.id); save(); render(); updateBadge(); }
};
ACT['del-site'] = async el => {
  const s = SITE(el.dataset.a), n = S.parcels.filter(p => p.siteId === s.id).length;
  if (await confirmBox(`Supprimer l’exploitation « ${esc(s.name)} » et ses ${n} parcelle(s) ?`, 'Supprimer')) { S.parcels = S.parcels.filter(p => p.siteId !== s.id); S.sites = S.sites.filter(x => x.id !== s.id); save(); render(); updateBadge(); }
};
ACT['add-stage'] = () => { S.settings.stages.push({ id: uid(), name: 'Nouveau stade', from: '01-01', to: '01-31', kind: 'veg', color: '#8bbf5a' }); save(); render(); };
ACT['del-stage'] = async el => { if (await confirmBox('Supprimer ce stade ?', 'Supprimer')) { S.settings.stages = S.settings.stages.filter(s => s.id !== el.dataset.a); save(); render(); } };
ACT.backup = () => { download(`sauvegarde_asperge_${today()}.json`, JSON.stringify(S, null, 1), 'application/json'); toast('Sauvegarde téléchargée', 'ok'); };
ACT['exp-all'] = () => { UI.range = { from: '2000-01-01', to: '2099-12-31' }; ACT['exp-journal'](); UI.range = { from: weekStart(today()), to: addDays(weekStart(today()), 6) }; };
ACT.reset = async () => {
  const r = await modal({ title: 'Tout effacer ?', body: '<p>Cette action supprime <b>toutes</b> les données (structure, saisies, météo, mesures). Pense à télécharger une sauvegarde avant.</p><label class="f mt2">Tape EFFACER pour confirmer<input type="text" id="rs-in"></label>', actions: [{ label: 'Annuler', cls: 'sec', v: false }, { label: 'Tout effacer', cls: 'danger', fn: ov => $('#rs-in', ov).value.trim().toUpperCase() === 'EFFACER' ? true : (toast('Tape EFFACER', 'err'), false) }] });
  if (r) { S = defaultState(); save(); render(); updateBadge(); toast('Données effacées'); }
};
ACT.nav = el => { location.hash = el.dataset.a; };
