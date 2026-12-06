// ═════════ Plus : export Excel (global / semaine), images, sauvegarde, réglages, rappels calendrier ═════════
function viewPlus() {
  const lw = addDays(monday(today()), -7), comp = S.cfg.comp, w1 = `2026-${S.cfg.r1[0]}`, w1e = `2026-${S.cfg.r1[1]}`, w2 = `2026-${S.cfg.r2[0]}`, w2e = `2026-${S.cfg.r2[1]}`;
  $('#v-plus').innerHTML = `
  <div class="card"><h3>📆 Export de la semaine</h3><label>Semaine commençant le (lundi)</label><input type="date" id="wk" value="${lw}">
    <div class="chips" style="margin:8px 0"><button class="chip sm" id="wkThis">Cette semaine</button><button class="chip sm" id="wkLast">Semaine dernière</button></div>
    <button class="btn" id="wkXl" style="width:100%;margin-bottom:6px">📗 Excel de la semaine</button>
    <button class="btn sec" id="wkPng" style="width:100%">🖼️ Images de la semaine (traitements, irrigation, fertigation)</button>
    <p class="muted">L'Excel ne contient que ce qui a été saisi du lundi au dimanche ; les images montrent les vannes concernées cette semaine.</p></div>
  <div class="card"><h3>📗 Export complet (Excel)</h3><p class="muted">Tout : parcelles, récoltes, synthèse (campagnes jusqu'en 2029/2030), Brix, yeux/turions, stades, traitements, irrigation, fertigation, zones, humidité du sol, météo.</p><button class="btn" id="xl" style="width:100%">Exporter tout en Excel</button></div>
  <div class="card"><h3>💾 Sauvegarde du téléphone</h3><p class="muted">Vos saisies sont gardées dans ce téléphone seulement. Faites une sauvegarde régulièrement et gardez-la ailleurs (WhatsApp, e-mail, Drive). Si le téléphone est perdu ou le navigateur vidé, les saisies non sauvegardées sont perdues.</p>
  <button class="btn sec" id="bk" style="width:100%">Sauvegarder mes saisies (.json)</button><label>Restaurer / fusionner une sauvegarde</label><input type="file" id="rs" accept=".json,application/json"></div>
  <div class="card"><h3>🔔 Rappels</h3><p class="muted">Dans l'application, la cloche 🔔 en haut vous prévient à l'ouverture. Pour être prévenu <b>même application fermée</b>, ajoutez les rappels au calendrier du téléphone : saisie quotidienne, export du lundi, périodes de récolte et traitements prévus.</p>
  <label>Heure du rappel quotidien de saisie</label><input type="time" id="rh" value="${S.cfg.hour}"><button class="btn" id="ics" style="width:100%;margin-top:8px">📅 Ajouter les rappels au calendrier (.ics)</button>
  <p class="muted">Après un nouveau traitement « prévu », régénérez le fichier pour l'ajouter.</p></div>
  <div class="card"><h3>⚙️ Réglages</h3>
  <b>Vannes</b><p class="muted">Nombre de vannes par parcelle (6 par défaut ; à confirmer pour ASP2). La surface d'une vanne = surface de la parcelle ÷ nombre de vannes. Sur la carte, le découpage est <b>schématique</b> (parts égales), pas les limites réelles.</p>
  <label>Sens du découpage</label><select id="vdir"><option value="across">Tranches en travers (coupes perpendiculaires à la longueur)</option><option value="along">Bandes dans le sens de la longueur</option></select>
  <div class="tw" style="max-height:230px;margin-top:8px"><table><tr><th>Parcelle</th><th>Nb vannes</th><th>Numéroter depuis l'autre bout</th></tr>${P.map(p => `<tr><td><b>${p.code}</b> <span class="muted">${p.secteur}</span></td><td><input type="number" min="1" max="12" data-vn="${p.code}" value="${nV(p.code)}" style="width:70px"></td><td><input type="checkbox" data-vr="${p.code}" ${S.cfg.rev[p.code] ? 'checked' : ''}></td></tr>`).join('')}</table></div>
  <button class="btn sec" id="vsave" style="width:100%;margin-top:8px">Appliquer les vannes</button>
  <b style="display:block;margin-top:14px">Périodes de récolte</b><div class="row2"><div><label>Récolte 1 : début</label><input type="date" id="r1a" value="${w1}"></div><div><label>fin</label><input type="date" id="r1b" value="${w1e}"></div><div><label>Récolte 2 : début</label><input type="date" id="r2a" value="${w2}"></div><div><label>fin</label><input type="date" id="r2b" value="${w2e}"></div></div>
  <button class="btn sec" id="rsave" style="width:100%;margin-top:8px">Enregistrer les périodes</button><p class="muted">Valeurs de départ d'après vos indications (fin février → fin avril ; mi-août → mi-octobre) : à ajuster.</p>
  <b style="display:block;margin-top:14px">Catégories de zones</b><div id="zcs">${S.cfg.zc.map((z, i) => `<div class="vrow"><input type="color" value="${z.c}" data-zc="${i}" style="width:44px;padding:2px"><span style="flex:1">${esc(z.n)}</span><button class="del" data-zd="${i}">🗑</button></div>`).join('')}</div>
  <div class="vrow"><input id="znew" placeholder="Nouvelle catégorie" style="flex:1"><input type="color" id="zcol" value="#3b82f6" style="width:44px;padding:2px"><button class="btn sec" id="zadd">Ajouter</button></div>
  <b style="display:block;margin-top:14px">Teneur des engrais (% N, P₂O₅, K₂O)</b><p class="muted">À remplir d'après les fiches produit (rien n'est supposé). Sert à calculer les unités fertilisantes dans l'Excel.</p>
  <div class="tw" style="max-height:230px"><table><tr><th>Engrais</th><th>N %</th><th>P₂O₅ %</th><th>K₂O %</th></tr>${ENGRAIS.slice(0, -1).map(e => `<tr><td>${esc(e)}</td>${['N', 'P', 'K'].map((k, j) => `<td><input style="width:62px" inputmode="decimal" data-ec="${esc(e)}|${j}" value="${comp[e] && comp[e][j] != null ? comp[e][j] : ''}"></td>`).join('')}</tr>`).join('')}</table></div>
  <button class="btn sec" id="esave" style="width:100%;margin-top:8px">Enregistrer les teneurs</button></div>
  <div class="card"><h3>À propos</h3><p class="muted">Historique intégré : Brix, yeux, turions et récoltes issus de vos classeurs (lecture seule, ${HIST.brix.length + HIST.ty.length} mesures et ${HIST.rec.length} jours de récolte). Surfaces : déclarées par l'exploitation. Imagerie satellite Esri et météo Open-Meteo : Internet requis.</p></div>`;
  $('#vdir').value = S.cfg.dir;
  $('#xl').onclick = () => exportXlsx(); $('#wkXl').onclick = () => { const m = $('#wk').value; exportXlsx(m, addDays(m, 6)); };
  $('#wkThis').onclick = () => $('#wk').value = monday(today()); $('#wkLast').onclick = () => $('#wk').value = lw; $('#wkPng').onclick = weekImages;
  $('#bk').onclick = () => { download(new Blob([JSON.stringify({ app: 'asperges360', version: 2, date: new Date().toISOString(), saisies: S })], { type: 'application/json' }), `asperges360_sauvegarde_${today()}.json`); localStorage.setItem(KEY_X, Date.now()); header(); reminderBadge(); toast('Sauvegarde créée'); };
  $('#rs').onchange = restore; $('#ics').onclick = () => { S.cfg.hour = $('#rh').value || '17:00'; save(); download(new Blob([icsText()], { type: 'text/calendar' }), 'asperges360_rappels.ics'); toast('Ouvrez le fichier pour l\'ajouter au calendrier'); };
  $('#vsave').onclick = () => { const used = S.trt.length + S.irr.length + S.fert.length;
    if (used && !confirm('Des traitements / irrigations / fertigations sont déjà saisis par numéro de vanne. Changer le nombre ou le sens des vannes peut les déplacer. Continuer ?')) return;
    $$('[data-vn]').forEach(i => { const n = Math.max(1, Math.min(12, parseInt(i.value) || 6)); if (n === 6) delete S.cfg.n[i.dataset.vn]; else S.cfg.n[i.dataset.vn] = n; });
    $$('[data-vr]').forEach(i => { if (i.checked) S.cfg.rev[i.dataset.vr] = true; else delete S.cfg.rev[i.dataset.vr]; }); S.cfg.dir = $('#vdir').value;
    save(); buildVannes(); buildMap(); colorize(); toast('Vannes mises à jour'); };
  $('#rsave').onclick = () => { const f = id => $('#' + id).value.slice(5); if (![f('r1a'), f('r1b'), f('r2a'), f('r2b')].every(x => /^\d\d-\d\d$/.test(x))) return toast('Dates invalides'); S.cfg.r1 = [f('r1a'), f('r1b')]; S.cfg.r2 = [f('r2a'), f('r2b')]; save(); toast('Périodes enregistrées'); };
  $$('[data-zc]').forEach(i => i.onchange = () => { S.cfg.zc[+i.dataset.zc].c = i.value; save(); });
  $$('[data-zd]').forEach(b => b.onclick = () => { if (confirm('Retirer cette catégorie ? (les anciennes saisies restent enregistrées mais ne s\'affichent plus)')) { S.cfg.zc.splice(+b.dataset.zd, 1); save(); viewPlus(); } });
  $('#zadd').onclick = () => { const n = $('#znew').value.trim(); if (!n) return; if (S.cfg.zc.some(z => z.n === n)) return toast('Cette catégorie existe déjà'); S.cfg.zc.push({ n, c: $('#zcol').value }); save(); viewPlus(); };
  $('#esave').onclick = () => { const c = {}; let bad = false; $$('[data-ec]').forEach(i => { const [e, j] = i.dataset.ec.split('|'), v = num(i.value); if (isNaN(v) || (v !== null && (v < 0 || v > 100))) bad = true; if (v !== null) (c[e] = c[e] || [null, null, null])[+j] = v; }); if (bad) return toast('Teneurs entre 0 et 100 %'); S.cfg.comp = c; save(); toast('Teneurs enregistrées'); };
}
async function restore(e) {
  const f = e.target.files[0]; if (!f) return;
  try { const j = JSON.parse(await f.text()); if (j.app !== 'asperges360' || !j.saisies) throw new Error('fichier non reconnu'); let n = 0;
    KINDS.forEach(k => { const ids = new Set(S[k].map(x => x.id)); (j.saisies[k] || []).forEach(x => { if (x && x.id && !ids.has(x.id)) { S[k].push(x); n++; } }); });
    if (j.saisies.cfg && confirm('Appliquer aussi les réglages (vannes, zones, périodes) de la sauvegarde ?')) { S.cfg = Object.assign(DEF_CFG(), j.saisies.cfg); buildVannes(); buildMap(); }
    loadWX(); save(); toast(`${n} saisie(s) ajoutée(s)`); viewPlus(); } catch (err) { toast('Sauvegarde illisible : ' + err.message); }
}
function weekImages() {
  const m = $('#wk').value, e = addDays(m, 6); let n = 0; const old = [$('#lay').value, $('#layOpt').value];
  ['trt', 'irr', 'fert'].forEach(k => { if (!S[k].some(x => x.d >= m && x.d <= e)) return; $('#lay').value = k; fillOpt(); $('#layOpt').value = 'W:' + m; if ($('#layOpt').value !== 'W:' + m) { const o = document.createElement('option'); o.value = 'W:' + m; o.textContent = 'Semaine'; $('#layOpt').appendChild(o); $('#layOpt').value = 'W:' + m; }
    colorize(); renderPng().toBlob(b => download(b, `asperges360_${k}_semaine_${m}.png`)); n++; });
  $('#lay').value = old[0]; fillOpt(); $('#layOpt').value = old[1]; colorize(); toast(n ? `${n} image(s) créée(s)` : 'Rien de saisi cette semaine pour les traitements, l\'irrigation ou la fertigation');
}

// ── Excel ─────────────────────────────────────────────────────────
function exportXlsx(from, to) {
  const inR = d => (!from || d >= from) && (!to || d <= to), per = from ? ` · période ${from} → ${to}` : '';
  const wb = XLSX.utils.book_new(), add = (name, rows, w) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = (w || rows[0].map(() => 14)).map(x => ({ wch: x })); XLSX.utils.book_append_sheet(wb, ws, name); };
  const sec = c => PB[c]?.secteur || '', byD = (a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0, vs = it => 'V' + it.v.join(',V');
  const evRows = (k, f) => S[k].filter(x => inR(x.d)).sort(byD).flatMap(x => x.items.map(it => f(x, it)));
  add('Lisez-moi', [['ASPERGES 360 – export du ' + today() + per], ['Variété UC157-F1 · ' + P.length + ' parcelles · ' + fmt(TOTAL_HA) + ' ha déclarés · vannes : surface parcelle ÷ nombre de vannes'],
    ['Source = historique (classeurs d\'origine, lecture seule) ou saisie (faite dans l\'application).'], ['CAT 1 = récolte nette commerciale (kg) ; CAT 2 = déchets champs / déclassé (kg).'], ['2ème récolte = à partir de juillet. Campagne = octobre à septembre.'],
    ['Valeurs corrigées à l\'import : ' + (HIST.corrections.join(' ; ') || 'aucune')], ['Yeux/turions possiblement inversés (non modifiés) : ' + (HIST.inversions.join(' ; ') || 'aucun')], ['Brix racinaire sauf mention (blanc / turion).'],
    ['Météo : modèle Open-Meteo, remplacé par les mesures saisies quand elles existent.']], [120]);
  const T = S.trt.filter(x => inR(x.d) && x.statut !== 'prevu'), I = S.irr.filter(x => inR(x.d)), F = S.fert.filter(x => inR(x.d)), ha = a => sum(a.flatMap(x => x.items.map(itemHa)));
  add('Récap période', [['Indicateur', 'Valeur'], ['Traitements faits (nombre)', T.length], ['Surface traitée cumulée (ha, vannes comptées à chaque passage)', +ha(T).toFixed(2)], ['Traitements prévus (nombre)', S.trt.filter(x => inR(x.d) && x.statut === 'prevu').length],
    ['Irrigations (nombre)', I.length], ['Surface irriguée cumulée (ha)', +ha(I).toFixed(2)], ['Fertigations (nombre)', F.length], ['Engrais apporté (kg)', +sum(F.map(x => x.kg)).toFixed(1)],
    ['Jours de récolte saisis', rec().filter(r => inR(r.d)).length], ['Récolte nette CAT 1 (t)', +(sum(rec().filter(r => inR(r.d)).map(r => r.c1)) / 1000).toFixed(2)]], [60, 14]);
  add('Parcelles', [['Parcelle', 'Alias', 'Secteur', 'Surface déclarée (ha)', 'Surface carte (ha, approx.)', 'Nb vannes', 'Surface vanne (ha)']].concat(P.map(p => [p.code, p.alias || '', p.secteur, p.declaree, +p.carte.toFixed(2), nV(p.code), +haV(p.code).toFixed(3)])), [10, 10, 9, 20, 24, 10, 16]);
  add('Récoltes', [['Source', 'Campagne', 'N° récolte', 'Date', 'Parcelle', 'Secteur', 'CAT 1 kg', 'CAT 2 kg', 'Brut kg']].concat(rec().filter(r => inR(r.d)).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : a.p < b.p ? -1 : 1).map(r => [r.src, r.camp, r.n, r.d, r.p, sec(r.p), r.c1, r.c2, r.c1 + r.c2])), [11, 10, 10, 12, 9, 8, 10, 10, 10]);
  const cs = [...new Set(campagnes().concat(Array.from({ length: 8 }, (_, i) => `${2022 + i}/${2023 + i}`)))].sort(), hd = ['Parcelle', 'Surface ha']; cs.forEach(c => hd.push(c + ' 1ère t/ha', c + ' 2ème t/ha'));
  add('Synthèse récolte', [hd].concat(P.map(p => { const r = [p.code, p.declaree]; cs.forEach(c => { const a = rendement(p.code, c, 1), b = rendement(p.code, c, 2); r.push(a == null ? '' : +a.toFixed(3), b == null ? '' : +b.toFixed(3)); }); return r; }))
    .concat([['TOTAL net t', ''].concat(cs.flatMap(c => [1, 2].map(n => { const t = rec().filter(r => r.camp === c && r.n === n).reduce((a, r) => a + r.c1, 0) / 1000; return t ? +t.toFixed(1) : ''; })))]), hd.map(() => 14));
  add('Brix', [['Source', 'Date', 'Parcelle', 'Secteur', 'Type', '°Brix']].concat(brix().filter(x => inR(x.d)).sort(byD).map(x => [x.src, x.d, x.p, sec(x.p), x.t, x.v])), [11, 12, 9, 8, 11, 8]);
  add('Yeux_Turions', [['Source', 'Date', 'Parcelle', 'Secteur', 'Yeux (total bloc)', 'Turions (total bloc)', 'Nb couronnes']].concat(ty().filter(x => inR(x.d)).sort(byD).map(x => [x.src, x.d, x.p, sec(x.p), x.y ?? '', x.t ?? '', x.c ?? ''])), [11, 12, 9, 8, 16, 18, 14]);
  add('Stades', [['Date', 'Parcelle', 'Secteur', 'Stade']].concat(stades().filter(x => inR(x.d)).sort(byD).map(x => [x.d, x.p, sec(x.p), STN[x.s][1]])), [12, 9, 8, 30]);
  add('Traitements', [['Date', 'Statut', 'Type', 'Produit', 'Dose / remarque', 'Parcelle', 'Secteur', 'Vannes', 'Nb vannes', 'Surface traitée (ha)', '% de la parcelle']].concat(evRows('trt', (x, i) => [x.d, x.statut === 'prevu' ? 'prévu' : 'fait', x.type, x.produit, x.dose, i.p, sec(i.p), vs(i), i.v.length, +itemHa(i).toFixed(3), +(i.v.length / nV(i.p) * 100).toFixed(0)])), [12, 8, 24, 20, 20, 9, 8, 16, 10, 18, 14]);
  add('Irrigation', [['Date', 'Régime', 'Durée (h)', 'Volume (m³)', 'Parcelle', 'Secteur', 'Vannes', 'Nb vannes', 'Surface irriguée (ha)']].concat(evRows('irr', (x, i) => [x.d, x.regime, x.duree ?? '', x.volume ?? '', i.p, sec(i.p), vs(i), i.v.length, +itemHa(i).toFixed(3)])), [12, 9, 10, 12, 9, 8, 16, 10, 18]);
  add('Fertigation', [['Date', 'Engrais', 'Quantité totale (kg)', 'Parcelle', 'Secteur', 'Vannes', 'Surface (ha)', 'kg répartis (prorata surface)', 'N (kg)', 'P2O5 (kg)', 'K2O (kg)']].concat(S.fert.filter(x => inR(x.d)).sort(byD).flatMap(x => { const tot = sum(x.items.map(itemHa)), c = S.cfg.comp[x.engrais];
    return x.items.map(i => { const kg = x.kg * itemHa(i) / tot, u = j => c && c[j] != null ? +(kg * c[j] / 100).toFixed(2) : ''; return [x.d, x.engrais, x.kg, i.p, sec(i.p), vs(i), +itemHa(i).toFixed(3), +kg.toFixed(2), u(0), u(1), u(2)]; }); })), [12, 22, 18, 9, 8, 16, 12, 26, 9, 10, 10]);
  add('Zones', [['Date', 'Parcelle', 'Secteur'].concat(S.cfg.zc.map(z => z.n + ' (%)'))].concat(S.zone.filter(x => inR(x.d)).sort(byD).map(x => [x.d, x.p, sec(x.p)].concat(S.cfg.zc.map(z => x.vals[z.n] ?? '')))), [12, 9, 8].concat(S.cfg.zc.map(() => 18)));
  add('Humidité sol', [['Date', 'Parcelle', 'Secteur', '20 cm (%)', '40 cm (%)']].concat(S.hum.filter(x => inR(x.d)).sort(byD).map(x => [x.d, x.p, sec(x.p), x.h20 ?? '', x.h40 ?? ''])), [12, 9, 8, 11, 11]);
  const wd = Object.keys(WX).sort().filter(inR); if (wd.length) add('Météo', [['Date', 'Tmax °C', 'Tmin °C', 'Humidité air %', 'Pluie mm', 'ET0 mm', 'Source']].concat(wd.map(d => WX[d].concat([S.meteo.some(m => m.d === d) ? 'saisie / modèle' : 'modèle'])).map((r, i) => [wd[i]].concat(r))), [12, 9, 9, 14, 9, 9, 16]);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  download(new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `asperges360_${from ? 'semaine_' + from : today()}.xlsx`); localStorage.setItem(KEY_X, Date.now()); header(); reminderBadge(); toast('Excel exporté');
}

// ── Rappels calendrier (.ics) ─────────────────────────────────────
function icsText() {
  const z = n => String(n).padStart(2, '0'), ymd = d => d.replace(/-/g, ''), now = new Date(), stamp = `${now.getUTCFullYear()}${z(now.getUTCMonth() + 1)}${z(now.getUTCDate())}T${z(now.getUTCHours())}${z(now.getUTCMinutes())}00Z`;
  const [hh, mm] = (S.cfg.hour || '17:00').split(':'), t = today(), L = [], e = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const ev = (id, sum_, lines, alarm) => { L.push('BEGIN:VEVENT', `UID:${id}@asperges360`, `DTSTAMP:${stamp}`, ...lines, `SUMMARY:${e(sum_)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${e(sum_)}`, alarm || 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT'); };
  ev('saisie-quotidienne', '🌱 Asperges 360 : saisie du jour', [`DTSTART:${ymd(t)}T${hh}${mm}00`, `DTEND:${ymd(t)}T${hh}${z(+mm + 10 > 59 ? 59 : +mm + 10)}00`, 'RRULE:FREQ=DAILY;COUNT=365']);
  ev('export-hebdo', '🌱 Asperges 360 : exporter la semaine', [`DTSTART:${ymd(addDays(monday(t), 7))}T080000`, `DTEND:${ymd(addDays(monday(t), 7))}T081500`, 'RRULE:FREQ=WEEKLY;BYDAY=MO;COUNT=52']);
  for (let y = +t.slice(0, 4); y <= +t.slice(0, 4) + 3; y++) [[S.cfg.r1, 1], [S.cfg.r2, 2]].forEach(([w, n]) => {
    const a = `${y}-${w[0]}`, b = addDays(`${y}-${w[1]}`, 1); if (b > t) ev(`recolte${n}-${y}`, `🌱 Récolte n° ${n} : début de période`, [`DTSTART;VALUE=DATE:${ymd(a)}`, `DTEND;VALUE=DATE:${ymd(b)}`], 'TRIGGER;RELATED=START:PT8H'); });
  S.trt.filter(x => x.statut === 'prevu' && x.d >= t).forEach(x => ev('trt-' + x.id, `🌱 Traitement prévu : ${x.produit || x.type} (${x.items.map(i => i.p).join(', ')})`, [`DTSTART:${ymd(x.d)}T070000`, `DTEND:${ymd(x.d)}T073000`]));
  const fold = l => { const o = []; while (l.length > 70) { o.push(l.slice(0, 70)); l = ' ' + l.slice(70); } o.push(l); return o.join('\r\n'); };
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Asperges360//FR', 'CALSCALE:GREGORIAN', ...L, 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
