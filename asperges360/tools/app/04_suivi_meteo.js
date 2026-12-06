// ═════════ Suivi par parcelle, graphiques, météo et relations météo ↔ Brix / yeux / turions ═════════
function chart(series, ytitle, opt = {}) {
  const all = series.flatMap(s => s.pts); if (!all.length) return '<p class="muted">Aucune mesure.</p>';
  const t = d => new Date(d).getTime(); let x0 = Infinity, x1 = -Infinity, y0 = opt.zero === false ? Infinity : 0, y1 = -Infinity;
  all.forEach(a => { x0 = Math.min(x0, t(a[0])); x1 = Math.max(x1, t(a[0])); y1 = Math.max(y1, a[1]); if (opt.zero === false) y0 = Math.min(y0, a[1]); }); if (x1 === x0) x1 = x0 + 864e5; if (y1 <= y0) y1 = y0 + 1;
  const W = 340, H = 170, l = 34, r = 8, tp = 8, b = 22, X = v => l + (v - x0) / (x1 - x0) * (W - l - r), Y = v => H - b - (v - y0) / (y1 - y0) * (H - b - tp);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(ytitle)}">`;
  for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4; s += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e3e8e3"/><text x="${l - 4}" y="${Y(v) + 3}" font-size="9" text-anchor="end" fill="#667">${fmt(v, y1 > 20 ? 0 : 1)}</text>`; }
  const dl = ms => new Date(ms).toLocaleDateString('fr-FR', { month: 'short', year: '2-digit' });
  s += `<text x="${l}" y="${H - 6}" font-size="9" fill="#667">${dl(x0)}</text><text x="${W - r}" y="${H - 6}" font-size="9" text-anchor="end" fill="#667">${dl(x1)}</text>`;
  series.forEach(se => { const pp = se.pts.map(a => [X(t(a[0])), Y(a[1])]); s += `<polyline fill="none" stroke="${se.c}" stroke-width="1.6" points="${pp.map(q => q.join(',')).join(' ')}"/>` + (pp.length < 400 ? pp.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="2.2" fill="${se.c}"/>`).join('') : ''); });
  return s + '</svg><div class="muted">' + series.map(se => `<span style="color:${se.c}">●</span> ${se.n}`).join(' &nbsp; ') + ` · ${esc(ytitle)}</div>`;
}
function scatter(pts, line, xl, yl) {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), W = 340, H = 210, l = 40, b = 28, tp = 8, r = 8;
  const X = v => l + (v - x0) / ((x1 - x0) || 1) * (W - l - r), Y = v => H - b - (v - y0) / ((y1 - y0) || 1) * (H - b - tp);
  let s = `<svg viewBox="0 0 ${W} ${H}" width="100%">`; for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4, u = x0 + (x1 - x0) * i / 4;
    s += `<line x1="${l}" x2="${W - r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#e3e8e3"/><text x="${l - 4}" y="${Y(v) + 3}" font-size="9" text-anchor="end" fill="#667">${fmt(v, 1)}</text><text x="${X(u)}" y="${H - 14}" font-size="9" text-anchor="middle" fill="#667">${fmt(u, 1)}</text>`; }
  s += pts.map(p => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="3" fill="#2b7a3a" fill-opacity=".55"/>`).join('');
  if (line) s += `<line x1="${X(x0)}" y1="${Y(line.a + line.b * x0)}" x2="${X(x1)}" y2="${Y(line.a + line.b * x1)}" stroke="#d64545" stroke-width="2"/>`;
  return s + `<text x="${W / 2}" y="${H - 2}" font-size="10" text-anchor="middle" fill="#333">${esc(xl)}</text><text x="8" y="12" font-size="10" fill="#333">${esc(yl)}</text></svg>`;
}

// ── Suivi ─────────────────────────────────────────────────────────
function viewSuivi() {
  const cc = campagnes(), cur_ = cc[cc.length - 1];
  let h = `<div class="card"><h3>Toutes les parcelles</h3><div class="tw"><table><tr><th>Parcelle</th><th>Stade</th><th class="n">Brix</th><th class="n">Yeux / turions</th><th class="n">t/ha ${cur_ || ''}</th></tr>` +
    P.map(p => { const s = lastOf(stades(), p.code), b = lastOf(brix(), p.code, x => x.t === 'racinaire'), y = lastOf(ty(), p.code), r = cur_ ? rendement(p.code, cur_) : null;
      return `<tr class="p" data-c="${p.code}" ${p.code === sel ? 'style="background:#eaf4ea"' : ''}><td><b>${p.code}</b></td><td>${s ? `<span class="tag" style="background:${STN[s.s][2]}">${STN[s.s][1].slice(0, 14)}</span>` : '—'}</td><td class="n">${b ? fmt(b.v, 1) : '—'}</td><td class="n">${y ? `${y.y ?? '—'} / ${y.t ?? '—'}` : '—'}</td><td class="n">${fmt(r, 2)}</td></tr>`; }).join('') + `</table></div></div>`;
  const p = PB[sel], bx = brix().filter(x => x.p === sel && x.t === 'racinaire').sort((a, b) => a.d < b.d ? -1 : 1), yy = ty().filter(x => x.p === sel).sort((a, b) => a.d < b.d ? -1 : 1);
  const evs = k => S[k].filter(t => t.items.some(i => i.p === sel)).sort((a, b) => a.d < b.d ? 1 : -1).slice(0, 6).map(t => { const i = t.items.find(i => i.p === sel); return `${t.d} : ${esc(evKey(k, t))} (V${i.v.join(',V')} · ${fmt(itemHa(i))} ha)${t.statut === 'prevu' ? ' ⏳' : ''}`; }).join('<br>') || 'Aucun';
  const z = lastOf(S.zone, sel), hm = lastOf(S.hum, sel);
  h += `<div class="card" id="det"><h3>${p.code} ${p.alias ? '(' + p.alias + ')' : ''} · ${p.secteur} · ${fmt(p.declaree)} ha · ${nV(sel)} vannes</h3>
    <b>Brix racinaire</b>${chart([{ n: 'Brix', c: '#2b7a3a', pts: bx.map(x => [x.d, x.v]) }], '°Brix')}
    <b>Yeux et turions (total bloc)</b>${chart([{ n: 'Yeux', c: '#c0572b', pts: yy.filter(x => x.y != null).map(x => [x.d, x.y]) }, { n: 'Turions', c: '#2c7fb8', pts: yy.filter(x => x.t != null).map(x => [x.d, x.t]) }], 'nombre')}
    <b>Récoltes par campagne</b><table><tr><th>Campagne</th><th class="n">1ère t/ha</th><th class="n">2ème t/ha</th><th class="n">Net t</th></tr>${cc.map(c => { const kg = rec().filter(r => r.p === sel && r.camp === c).reduce((a, r) => a + r.c1, 0); return `<tr><td>${c}</td><td class="n">${fmt(rendement(sel, c, 1), 2)}</td><td class="n">${fmt(rendement(sel, c, 2), 2)}</td><td class="n">${fmt(kg / 1000, 1)}</td></tr>`; }).join('')}</table>
    <b>Stades saisis</b><div class="muted">${stades().filter(x => x.p === sel).sort((a, b) => a.d < b.d ? 1 : -1).slice(0, 6).map(x => `${x.d} : ${STN[x.s][1]}`).join('<br>') || 'Aucun'}</div>
    <b>Zones</b><div class="muted">${z ? `${z.d} : ` + Object.entries(z.vals).map(([a, b]) => `${esc(a)} ${b} %`).join(' · ') : 'Aucune'}</div>
    <b>Humidité du sol</b><div class="muted">${hm ? `${hm.d} : 20 cm ${hm.h20 ?? '—'} % · 40 cm ${hm.h40 ?? '—'} %` : 'Aucune'}</div>
    <b>Traitements</b><div class="muted">${evs('trt')}</div><b>Irrigation</b><div class="muted">${evs('irr')}</div><b>Fertigation</b><div class="muted">${evs('fert')}</div></div>`;
  h += `<div class="card"><h3>Récoltes par campagne (exploitation)</h3><table><tr><th>Campagne</th><th class="n">1ère récolte</th><th class="n">2ème récolte</th><th class="n">Net t</th><th class="n">t/ha</th></tr>` + cc.map(c => { const n = k => rec().filter(r => r.camp === c && r.n === k).reduce((a, r) => a + r.c1, 0) / 1000; return `<tr><td>${c}</td><td class="n">${fmt(n(1), 1)} t</td><td class="n">${fmt(n(2), 1)} t</td><td class="n">${fmt(n(1) + n(2), 1)}</td><td class="n">${fmt((n(1) + n(2)) / TOTAL_HA, 2)}</td></tr>`; }).join('') +
    `</table><p class="muted">Net = CAT 1. t/ha = sur ${fmt(TOTAL_HA)} ha déclarés. 2ème récolte = récolte à partir de juillet. Une campagne peut être incomplète.</p></div>`;
  if (HIST.corrections.length || HIST.inversions.length) h += `<div class="card"><h3>Données à vérifier (historique)</h3>${HIST.corrections.length ? `<div class="warn"><b>Corrigées à l'import (virgule probable) :</b><br>${HIST.corrections.map(esc).join('<br>')}</div>` : ''}${HIST.inversions.length ? `<div class="warn"><b>Yeux/turions possiblement inversés entre deux blocs (non modifiés) :</b><br>${HIST.inversions.map(esc).join('<br>')}</div>` : ''}<p class="muted">À confirmer sur les feuilles d'origine. Trois poids négatifs du classeur de récolte (S04 28/04/2023, N04 et K02 30/04/2023) ne sont pas repris.</p></div>`;
  $('#v-suivi').innerHTML = h; $$('#v-suivi tr.p').forEach(tr => tr.onclick = () => { sel = tr.dataset.c; viewSuivi(); $('#det').scrollIntoView(); });
}

// ── Météo : données du modèle Open-Meteo (cache local) + mesures saisies ──
const CEN = [bounds.getCenter().lat, bounds.getCenter().lng];
let WX = {};   // date → [tmax, tmin, humidité moy., pluie, ET0]
function loadWX() {
  const w = JSON.parse(localStorage.getItem(KEY_W) || 'null'); WX = {}; if (w) Object.entries(w.days).forEach(([d, v]) => WX[d] = v.slice());
  S.meteo.forEach(m => { const o = WX[m.d] || [null, null, null, null, null]; WX[m.d] = [m.tx ?? o[0], m.tn ?? o[1], m.hr ?? o[2], m.pl ?? o[3], o[4]]; });
}
loadWX();
async function getJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
function dailyFrom(j) {
  const rh = {}, out = {}; j.hourly.time.forEach((t, i) => { const v = j.hourly.relative_humidity_2m[i]; if (v != null) (rh[t.slice(0, 10)] = rh[t.slice(0, 10)] || []).push(v); });
  j.daily.time.forEach((d, i) => out[d] = [j.daily.temperature_2m_max[i], j.daily.temperature_2m_min[i], rh[d] ? Math.round(sum(rh[d]) / rh[d].length * 10) / 10 : null, j.daily.precipitation_sum[i], j.daily.et0_fao_evapotranspiration[i]]);
  return out;
}
async function fetchWx(progress) {
  const first = [...HIST.brix.map(r => r[1]), ...HIST.ty.map(r => r[1])].sort()[0] || '2021-09-01', old = JSON.parse(localStorage.getItem(KEY_W) || 'null'), t = today();
  const start = old && Object.keys(old.days).some(d => d <= addDays(first, 3)) ? addDays(t, -60) : first, endArc = addDays(t, -7), days = old ? old.days : {};
  const base = `latitude=${CEN[0].toFixed(3)}&longitude=${CEN[1].toFixed(3)}&timezone=auto`, dv = 'temperature_2m_max,temperature_2m_min,precipitation_sum,et0_fao_evapotranspiration';
  for (let y = +start.slice(0, 4); y <= +endArc.slice(0, 4); y++) {
    const s = y === +start.slice(0, 4) ? start : `${y}-01-01`, e = y === +endArc.slice(0, 4) ? endArc : `${y}-12-31`; progress(`Historique ${y}…`);
    Object.assign(days, dailyFrom(await getJSON(`https://archive-api.open-meteo.com/v1/archive?${base}&start_date=${s}&end_date=${e}&daily=${dv}&hourly=relative_humidity_2m`)));
  }
  progress('Derniers jours et prévisions…');
  Object.assign(days, dailyFrom(await getJSON(`https://api.open-meteo.com/v1/forecast?${base}&daily=${dv}&hourly=relative_humidity_2m&past_days=14&forecast_days=7`)));
  localStorage.setItem(KEY_W, JSON.stringify({ at: Date.now(), days })); loadWX(); reminderBadge();
}
const WVARS = [['Température max (°C)', 0], ['Température min (°C)', 1], ['Humidité de l\'air (%)', 2], ['Pluie (mm)', 3], ['ET0 (mm)', 4]];
let corr = { y: 'b', w: 0, n: 7, mode: 'niveau', sc: 'all' };
function wmean(idx, end, N) { let s = 0, c = 0; for (let i = 0; i < N; i++) { const v = WX[addDays(end, -i)]?.[idx]; if (v != null) { s += v; c++; } } return c >= Math.ceil(N * .7) ? s / c : null; }
function wrange(idx, d1, d2) { let s = 0, c = 0, n = 0; for (let d = addDays(d1, 1); d <= d2; d = addDays(d, 1)) { n++; const v = WX[d]?.[idx]; if (v != null) { s += v; c++; } } return n && c >= Math.ceil(n * .7) ? s / c : null; }
function corrPoints() {
  const rows = corr.y === 'b' ? brix().filter(x => x.t === 'racinaire').map(x => ({ p: x.p, d: x.d, v: x.v })) : ty().map(x => ({ p: x.p, d: x.d, v: corr.y === 'y' ? x.y : x.t })).filter(x => x.v != null);
  const sc = rows.filter(x => corr.sc === 'all' || x.p === corr.sc), pts = [];
  if (corr.mode === 'niveau') sc.forEach(x => { const w = wmean(corr.w, x.d, corr.n); if (w != null) pts.push([w, x.v]); });
  else { const by = {}; sc.forEach(x => (by[x.p] = by[x.p] || []).push(x)); Object.values(by).forEach(a => { a.sort((u, v) => u.d < v.d ? -1 : 1); for (let i = 1; i < a.length; i++) { const gap = (new Date(a[i].d) - new Date(a[i - 1].d)) / 864e5; if (gap < 3 || gap > 45) continue; const w = wrange(corr.w, a[i - 1].d, a[i].d); if (w != null) pts.push([w, a[i].v - a[i - 1].v]); } }); }
  return pts;
}
function pearson(pts) { const n = pts.length, mx = sum(pts.map(p => p[0])) / n, my = sum(pts.map(p => p[1])) / n; let sxy = 0, sxx = 0, syy = 0; pts.forEach(p => { sxy += (p[0] - mx) * (p[1] - my); sxx += (p[0] - mx) ** 2; syy += (p[1] - my) ** 2; });
  return sxx && syy ? { r: sxy / Math.sqrt(sxx * syy), b: sxy / sxx, a: my - sxy / sxx * mx, n } : null; }
function corrHtml() {
  const pts = corrPoints(), st = pts.length >= 8 ? pearson(pts) : null, yl = { b: '°Brix racinaire', y: 'Yeux', t: 'Turions' }[corr.y], wl = WVARS[corr.w][0], N = corr.mode === 'niveau' ? `moyenne des ${corr.n} jours avant la mesure` : 'moyenne entre deux mesures';
  let out = `<div class="row2"><div><label>Mesure</label><select id="cy"><option value="b">Brix racinaire</option><option value="y">Yeux</option><option value="t">Turions</option></select></div>
    <div><label>Météo</label><select id="cw">${WVARS.map(v => `<option value="${v[1]}">${v[0]}</option>`).join('')}</select></div>
    <div><label>Comparer</label><select id="cm"><option value="niveau">Valeur ↔ météo avant la mesure</option><option value="variation">Hausse/baisse entre 2 mesures ↔ météo entre elles</option></select></div>
    <div><label>Fenêtre (jours)</label><select id="cn">${[3, 7, 14, 30].map(n => `<option>${n}</option>`).join('')}</select></div></div>
    <label>Parcelles</label><select id="cs"><option value="all">Toutes (regroupées)</option>${P.map(p => `<option>${p.code}</option>`).join('')}</select>`;
  if (!Object.keys(WX).length) return out + '<div class="warn">Pas de données météo : appuyez sur « Actualiser / charger l\'historique » (Internet requis).</div>';
  if (!st) return out + `<div class="warn">Pas assez de points pour conclure (${pts.length} trouvé(s), minimum 8). Essayez « Toutes » ou une autre fenêtre.</div>`;
  const seuil = 2 / Math.sqrt(st.n), force = Math.abs(st.r) < seuil ? 'indiscernable du hasard' : Math.abs(st.r) < .3 ? 'faible' : Math.abs(st.r) < .6 ? 'moyenne' : 'forte';
  out += `<div class="${Math.abs(st.r) >= seuil ? 'ok' : 'warn'}" style="margin-top:8px"><b>r = ${fmt(st.r, 2)}</b> sur ${st.n} points → relation <b>${force}</b>${Math.abs(st.r) >= seuil ? (st.r > 0 ? ' (monte ensemble)' : ' (sens inverse)') : ''}.<br>
    Pente : ${fmt(st.b, 3)} ${corr.mode === 'niveau' ? yl : 'd\'écart de ' + yl} par unité de « ${esc(wl)} ». Seuil de hasard ≈ ±${fmt(seuil, 2)}.</div>`;
  return out + scatter(pts, st, `${wl} — ${N}`, corr.mode === 'niveau' ? yl : 'Δ ' + yl) +
    `<p class="muted">Une corrélation ne prouve pas une cause : Brix, yeux et turions dépendent aussi du stade, de la parcelle et de la saison. Données météo = modèle Open-Meteo (pas de station sur la parcelle).</p>`;
}
function viewMeteo() {
  const v = $('#v-meteo'), t = today(), w = JSON.parse(localStorage.getItem(KEY_W) || 'null'), dys = Object.keys(WX).sort(), past = dys.filter(d => d < t && d >= addDays(t, -7)), sm = i => sum(past.map(d => WX[d][i] || 0));
  v.innerHTML = `<div class="card"><button class="btn" id="mreload" style="width:100%">🔄 Actualiser / charger l'historique</button><div id="mmsg" class="muted" style="margin-top:6px">${w ? `Dernière mise à jour : ${new Date(w.at).toLocaleString('fr-FR')} · ${dys.length} jours en mémoire (${dys[0]} → ${dys[dys.length - 1]})` : 'Pas encore de données : connectez-vous à Internet et appuyez sur le bouton (le premier chargement prend un peu de temps).'}</div></div>` +
    (dys.length ? `<div class="card"><h3>7 derniers jours</h3><div class="row2"><div>🌧️ Pluie cumulée<br><b style="font-size:20px">${fmt(sm(3), 1)} mm</b></div><div>💧 ET0 cumulée<br><b style="font-size:20px">${fmt(sm(4), 1)} mm</b></div></div></div>
    <div class="card"><div class="tw"><table><tr><th>Jour</th><th class="n">Tmax</th><th class="n">Tmin</th><th class="n">HR %</th><th class="n">Pluie</th><th class="n">ET0</th></tr>${dys.filter(d => d >= addDays(t, -7) && d <= addDays(t, 7)).map(d => `<tr ${d === t ? 'style="background:#eaf4ea;font-weight:700"' : ''}><td>${new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' })}${d > t ? ' ⏩' : ''}${S.meteo.some(m => m.d === d) ? ' ✍️' : ''}</td>${[0, 1, 2, 3, 4].map(i => `<td class="n">${fmt(WX[d][i], 1)}</td>`).join('')}</tr>`).join('')}</table></div>
    <p class="muted">⏩ prévision · ✍️ jour avec une mesure saisie. Modèle Open-Meteo pour le centre de l'exploitation, pas une station sur la parcelle.</p></div>` : '') +
    `<div class="card"><h3>🔗 Relations météo ↔ Brix / yeux / turions</h3><div id="corr">${corrHtml()}</div></div>
    ${dys.length ? `<div class="card"><h3>Courbes</h3><b>${esc(WVARS[corr.w][0])}</b>${chart([{ n: WVARS[corr.w][0], c: '#2c7fb8', pts: dys.filter(d => d <= t && WX[d][corr.w] != null).map(d => [d, WX[d][corr.w]]) }], WVARS[corr.w][0], { zero: false })}</div>` : ''}`;
  const bindC = () => { [['cy', 'y'], ['cw', 'w'], ['cm', 'mode'], ['cn', 'n'], ['cs', 'sc']].forEach(([id, k]) => { const e = $('#' + id); e.value = corr[k]; e.onchange = () => { corr[k] = ['w', 'n'].includes(k) ? +e.value : e.value; $('#corr').innerHTML = corrHtml(); bindC(); }; }); }; bindC();
  $('#mreload').onclick = async () => { const m = $('#mmsg'); try { await fetchWx(x => m.textContent = x); viewMeteo(); toast('Météo à jour'); } catch (e) { m.innerHTML = `<div class="warn">Impossible de récupérer la météo (${esc(e.message)}). Vérifiez la connexion Internet.</div>`; } };
}
