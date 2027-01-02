// Results-page extras: trade desk, season plan, predictions (rendered into #rExtras by Results.update), plus trophy room and share cards.
const Extras = {
  draft: { to: '', give: [], get: [], cash: 0 }, sig: '',
  render() {
    const box = $('#rExtras'); if (!box || !App.s) return; const s = App.s;
    const key = JSON.stringify([s.trades, s.teams.map(t => t.squad.map(x => x.pid).join() + t.purse), s.hasTournament, this.draft, s.myPlan, s.myPrediction, typeof Plan !== 'undefined' ? [Plan.open, Plan.sel, Plan.cap, Plan.strat, !!Plan.loaded] : 0]);
    if (box.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return; if (key === this.sig) return; this.sig = key;
    box.innerHTML = [this.tradeCard(), typeof Plan !== 'undefined' ? Plan.card() : ''].join(''); this.bindAll ? this.bindAll() : this.bindTrade();
  },
  pname(pid) { const p = App.byId[pid]; return p ? esc(p.name) : '?'; },
  tradeCard() {
    const s = App.s, me = s.teams.find(t => t.id === s.me.teamId); if (!me || s.hasTournament) return '';
    const mates = s.teams.filter(t => t.active !== false && t.memberId && t.id !== me.id); if (!mates.length) return '';
    const d = this.draft; if (!mates.some(t => t.id === d.to)) { d.to = mates[0].id; d.give = []; d.get = []; }
    const other = s.teams.find(t => t.id === d.to), nm = (t) => (s.members.find(m => m.id === t.memberId) || {}).name || t.id;
    const list = (t, sel, k) => t.squad.map(x => { const p = App.byId[x.pid]; return p ? `<label class="trow"><input type="checkbox" data-${k}="${p.id}" ${sel.includes(p.id) ? 'checked' : ''}><span style="color:${ROLE_COL[p.role]}">●</span> <b>${esc(p.name)}</b> <span class="mut">${esc(p.cc)} · ${fmt(x.price)}</span></label>` : ''; }).join('') || '<div class="mut">No players</div>';
    const offers = (s.trades || []).slice().reverse();
    const line = (o) => `${o.from} gives <b>${o.give.map(x => this.pname(x)).join(', ') || 'nobody'}</b> · ${o.to} gives <b>${o.get.map(x => this.pname(x)).join(', ') || 'nobody'}</b>${o.cash ? ` · cash ${fmt(Math.abs(o.cash))} ${o.cash > 0 ? o.from + '→' + o.to : o.to + '→' + o.from}` : ''}`;
    const imp = (o) => o.impact ? `<div class="mut" style="font-size:12px">Squad rating: ${o.from} ${o.impact.from[0]}→<b>${o.impact.from[1]}</b> · ${o.to} ${o.impact.to[0]}→<b>${o.impact.to[1]}</b></div>` : '';
    return `<div class="card" style="margin:14px 0"><h3>🔁 Trade desk <span class="mut" style="font-size:12px;font-family:inherit">- swap players with a friend before the season</span></h3>
      <div class="row wrap" style="margin:8px 0"><label class="f" style="margin:0">Trade with</label><select id="trTo" style="width:auto">${mates.map(t => `<option value="${t.id}" ${t.id === d.to ? 'selected' : ''}>${t.id} · ${esc(nm(t))}</option>`).join('')}</select></div>
      <div class="grid2"><div><b>You give (${me.id})</b>${list(me, d.give, 'give')}</div><div><b>You get (${other.id})</b>${list(other, d.get, 'get')}</div></div>
      <div class="row wrap" style="margin-top:8px"><label class="f" style="margin:0">Cash ₹ Cr</label><input id="trCash" type="number" step="0.25" value="${d.cash}" style="width:110px" title="Positive: you pay them. Negative: they pay you."><span class="mut" style="font-size:12px">(+ you pay · − they pay)</span><span class="grow"></span><button class="btn gold" id="trGo">Send offer</button></div>
      ${offers.length ? '<h4 style="margin:12px 0 4px">Offers</h4>' + offers.map(o => { const mine = o.from === me.id, inc = o.to === me.id; return `<div class="hist" style="align-items:flex-start;flex-wrap:wrap"><div class="grow">${line(o)}${imp(o)}</div>${o.status === 'open' ? (inc ? `<button class="btn sm gold" data-acc="${o.id}">Accept</button><button class="btn sm" data-dec="${o.id}">Decline</button>` : mine ? `<button class="btn sm" data-dec="${o.id}">Cancel</button>` : '<span class="chip">open</span>') : `<span class="chip ${o.status === 'accepted' ? 'good' : 'bad'}">${o.status}</span>`}</div>`; }).join('') : ''}</div>`;
  },
  bindTrade() {
    const d = this.draft, sel = (k) => (e) => { const a = d[k], i = a.indexOf(e.target.dataset[k]); if (e.target.checked && i < 0) a.push(e.target.dataset[k]); if (!e.target.checked && i >= 0) a.splice(i, 1); this.sig = ''; };
    $$('[data-give]').forEach(x => x.onchange = sel('give')); $$('[data-get]').forEach(x => x.onchange = sel('get'));
    const to = $('#trTo'); if (to) to.onchange = () => { d.to = to.value; d.give = []; d.get = []; this.sig = ''; this.render(); };
    const cash = $('#trCash'); if (cash) cash.onchange = () => { d.cash = +cash.value || 0; };
    const go = $('#trGo'); if (go) go.onclick = () => { d.cash = +$('#trCash').value || 0; App.send({ t: 'trade', to: d.to, give: d.give, get: d.get, cash: Math.round(d.cash * 100) }); d.give = []; d.get = []; d.cash = 0; this.sig = ''; toast('Offer sent'); };
    $$('[data-acc]').forEach(b => b.onclick = () => App.send({ t: 'tradeRespond', id: +b.dataset.acc, accept: true })); $$('[data-dec]').forEach(b => b.onclick = () => App.send({ t: 'tradeRespond', id: +b.dataset.dec, accept: false }));
  },
};

// ---------------------------------------------------------------- game plan + predictions (before the season)
const Plan = {
  open: false, sel: [], cap: null, strat: 'balanced', loaded: null,
  card() {
    const s = App.s, me = s.teams.find(t => t.id === s.me.teamId); if (!me || s.hasTournament) return '';
    return this.planCard(s, me) + this.predictCard(s, me);
  },
  planCard(s, me) {
    if (!this.open) return `<div class="card" style="margin:14px 0"><h3>🎯 Game plan - ${me.id}</h3><div class="mut" style="margin:4px 0">Choose your playing XI (from your auction squad plus your franchise's 2025 players), your captain and a strategy. ${s.myPlan ? '<b class="gold">Plan saved ✓</b>' : 'Without a plan the best XI is picked for you.'}</div><button class="btn" id="planOpen">${s.myPlan ? 'Edit plan' : 'Set game plan'}</button></div>`;
    const o = this.loaded; if (!o) return '<div class="card mut" style="margin:14px 0">Loading squad options…</div>';
    const sel = this.sel, by = Object.fromEntries(o.cands.map(c => [c.pid, c])), chosen = sel.map(id => by[id]).filter(Boolean);
    const wk = chosen.some(c => c.role === 'WK'), bw = chosen.filter(c => c.canBowl).length, os = chosen.filter(c => c.overseas).length, valid = chosen.length === 11 && wk && bw >= 4 && os <= 4;
    const row = (c) => `<label class="trow"><input type="checkbox" data-xi="${c.pid}" ${sel.includes(c.pid) ? 'checked' : ''}><span style="color:${ROLE_COL[c.role]}">●</span> <b>${esc(c.name)}</b> <span class="mut">${ROLE[c.role]} · ${esc(c.cc)}${c.overseas ? ' ✈' : ''} · ${c.src === 'auction' ? '<b class="gold">★ auction</b>' : '2025 squad'} · rating ${c.ovr}</span>${sel.includes(c.pid) ? `<span class="grow"></span><label style="font-size:12px;cursor:pointer"><input type="radio" name="capt" data-cap="${c.pid}" ${this.cap === c.pid ? 'checked' : ''} style="width:auto"> captain</label>` : ''}</label>`;
    return `<div class="card" style="margin:14px 0;border-color:var(--gold)"><h3>🎯 Game plan - ${me.id}</h3>
      <div class="row wrap" style="margin:6px 0"><span class="chip ${chosen.length === 11 ? 'good' : 'warn'}">${chosen.length}/11 picked</span><span class="chip ${wk ? 'good' : 'bad'}">keeper ${wk ? '✓' : '✗'}</span><span class="chip ${bw >= 4 ? 'good' : 'bad'}">bowlers ${bw}/4+</span><span class="chip ${os <= 4 ? 'good' : 'bad'}">overseas ${os}/4</span>
        <span class="grow"></span><label class="f" style="margin:0">Strategy</label><select id="planStrat" style="width:auto"><option value="attack" ${this.strat === 'attack' ? 'selected' : ''}>⚔ Attack (more sixes, more wickets lost)</option><option value="balanced" ${this.strat === 'balanced' ? 'selected' : ''}>⚖ Balanced</option><option value="defend" ${this.strat === 'defend' ? 'selected' : ''}>🛡 Defend (safer, fewer runs)</option></select></div>
      <div class="mut" style="font-size:12px">Batting order follows each player's usual slot. The captain gets a small boost. Injuries may force a bench player in during the season.</div>
      <div style="max-height:300px;overflow:auto;margin-top:6px">${o.cands.map(row).join('')}</div>
      <div class="row" style="margin-top:8px"><button class="btn gold" id="planSave" ${valid ? '' : 'disabled'}>Save plan</button><button class="btn" id="planAuto">Pick best XI for me</button><button class="btn" id="planClose">Close</button></div></div>`;
  },
  predictCard(s, me) {
    const mine = s.myPrediction || {}, teams = s.teams.filter(t => t.active !== false), names = App.catalog.slice().sort((a, b) => Market.marketScore(b) - Market.marketScore(a)).slice(0, 160).map(p => p.name);
    return `<div class="card" style="margin:14px 0"><h3>🔮 Season predictions <span class="mut" style="font-size:12px;font-family:inherit">- champion +50, Orange Cap +30, Purple Cap +30</span></h3>
      <div class="grid2" style="margin-top:6px"><div><label class="f">Champion</label><select id="prChamp">${teams.map(t => `<option value="${t.id}" ${mine.champion === t.id ? 'selected' : ''}>${t.id}</option>`).join('')}</select></div><div></div>
      <div><label class="f">Orange Cap (most runs)</label><input id="prOrange" list="prNames" value="${esc(mine.orange || '')}" placeholder="player name"></div><div><label class="f">Purple Cap (most wickets)</label><input id="prPurple" list="prNames" value="${esc(mine.purple || '')}" placeholder="player name"></div></div>
      <datalist id="prNames">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist><button class="btn sm gold" id="prSave" style="margin-top:8px">Save predictions</button> ${s.myPrediction ? '<span class="chip good">saved ✓</span>' : ''}</div>`;
  },
  bind() {
    const o = $('#planOpen'); if (o) o.onclick = () => { this.open = true; this.loaded = null; App.send({ t: 'getPlan' }); Extras.sig = ''; Extras.render(); };
    $$('[data-xi]').forEach(c => c.onchange = () => { const id = c.dataset.xi, i = this.sel.indexOf(id); if (c.checked) { if (this.sel.length >= 11) { c.checked = false; return toast('11 players already picked', 'warn'); } this.sel.push(id); if (!this.cap) this.cap = id; } else if (i >= 0) { this.sel.splice(i, 1); if (this.cap === id) this.cap = this.sel[0] || null; } Extras.sig = ''; Extras.render(); });
    $$('[data-cap]').forEach(c => c.onchange = () => { this.cap = c.dataset.cap; });
    const st = $('#planStrat'); if (st) st.onchange = () => { this.strat = st.value; };
    const sv = $('#planSave'); if (sv) sv.onclick = () => { App.send({ t: 'plan', xi: this.sel, captain: this.cap, strategy: this.strat }); this.open = false; Extras.sig = ''; toast('Game plan saved'); };
    const au = $('#planAuto'); if (au) au.onclick = () => { const c = this.loaded.cands.slice().sort((a, b) => b.ovr - a.ovr); const pick = []; const add = (x) => { if (x && !pick.includes(x.pid) && pick.length < 11) pick.push(x.pid); }; add(c.find(x => x.role === 'WK')); c.filter(x => x.bowl >= 0.3 && x.role !== 'WK').slice(0, 5).forEach(add); c.forEach(x => { if (pick.length < 11 && !(x.overseas && pick.filter(id => this.loaded.cands.find(q => q.pid === id).overseas).length >= 4)) add(x); }); this.sel = pick; this.cap = c.find(x => pick.includes(x.pid)).pid; Extras.sig = ''; Extras.render(); };
    const cl = $('#planClose'); if (cl) cl.onclick = () => { this.open = false; Extras.sig = ''; Extras.render(); };
    const ps = $('#prSave'); if (ps) ps.onclick = () => { App.send({ t: 'predict', champion: $('#prChamp').value, orange: $('#prOrange').value, purple: $('#prPurple').value }); toast('Predictions saved'); };
  },
  got(m) { this.loaded = m; this.sel = (m.plan && m.plan.xi) ? m.plan.xi.slice() : []; this.cap = m.plan ? m.plan.captain : null; this.strat = m.plan ? m.plan.strategy : 'balanced'; if (!this.sel.length) { this.loaded = m; } Extras.sig = ''; Extras.render(); },
};
Extras.bindAll = function () { this.bindTrade(); Plan.bind(); };

// ---------------------------------------------------------------- trophy room (kept in this browser) and share cards
const Trophy = {
  key: 'ipl-trophies',
  all() { try { return JSON.parse(localStorage.getItem(this.key) || '[]'); } catch { return []; } },
  record(summary) { const list = this.all(); if (list.some(x => x.id === summary.id)) return; list.unshift(summary); localStorage.setItem(this.key, JSON.stringify(list.slice(0, 120))); },
  open() {
    const list = this.all(), by = {};
    for (const s of list) for (const f of s.friends) { const k = f.name.trim().toLowerCase(), r = by[k] || (by[k] = { name: f.name, titles: 0, finals: 0, seasons: 0, best: 99, teams: {} }); r.seasons++; if (f.pos === 1) r.titles++; if (f.pos <= 2) r.finals++; r.best = Math.min(r.best, f.pos); r.teams[f.team] = (r.teams[f.team] || 0) + 1; }
    const rows = Object.values(by).sort((a, b) => b.titles - a.titles || b.finals - a.finals || b.seasons - a.seasons), fav = (r) => Object.entries(r.teams).sort((a, b) => b[1] - a[1])[0][0];
    const pod = rows.slice(0, 3), order = [1, 0, 2].filter(i => pod[i]);
    modal(`<div class="row sp wrap"><h2>🏆 Trophy room</h2><button class="btn sm" onclick="closeModal()">✕ Close</button></div>
      <div class="mut" style="font-size:12.5px;margin-bottom:10px">Every season your friends finish is saved here automatically (on this device). Friends are matched by name.</div>
      ${rows.length ? `<div class="trhero"><div class="trcrown">👑</div><div><div class="mut" style="font-size:12px">GREATEST OF ALL TIME</div><div class="trname">${esc(rows[0].name)}</div><div class="mut">${rows[0].titles} title${rows[0].titles === 1 ? '' : 's'} · ${rows[0].finals} final${rows[0].finals === 1 ? '' : 's'} · ${rows[0].seasons} season${rows[0].seasons === 1 ? '' : 's'} · favourite team ${esc(fav(rows[0]))}</div></div></div>
        <div class="podium">${order.map(i => { const r = pod[i], T = TM[fav(r)]; return `<div class="pod p${i + 1}"><div class="pav">${T ? Art.logo(T, 40) : ''}</div><b>${esc(r.name)}</b><div class="mut" style="font-size:11px">${r.titles} 🏆 · ${r.finals} finals</div><div class="pbase">${['🥇', '🥈', '🥉'][i]}</div></div>`; }).join('')}</div>
        <h3 style="margin:14px 0 6px">Hall of fame</h3><table class="tbl"><tr><th>#</th><th>Friend</th><th class="r">Titles</th><th class="r">Finals</th><th class="r">Seasons</th><th>Win rate</th></tr>${rows.map((r, i) => `<tr><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td><b>${esc(r.name)}</b></td><td class="r gold"><b>${r.titles}</b></td><td class="r">${r.finals}</td><td class="r">${r.seasons}</td><td style="min-width:70px"><div class="wbar"><i style="width:${Math.round(r.titles / r.seasons * 100)}%"></i></div></td></tr>`).join('')}</table>` : `<div class="card trempty"><div style="font-size:46px">🏆</div><h3>No seasons in the trophy room yet</h3><div class="mut" style="margin:6px 0">Run an auction, then play the season. When the champion is crowned, the result is saved here with everyone's finishing position.</div><div class="hhow"><div><b>1</b><span>Auction</span></div><div><b>2</b><span>Play the season</span></div><div><b>3</b><span>Trophy is saved</span></div></div></div>`}
      ${list.length ? `<h3 style="margin:16px 0 6px">Season history</h3>${list.map(s => `<div class="card" style="margin-bottom:8px;border-left:4px solid ${TM[s.champion] ? TM[s.champion].primary : '#888'}"><div class="row sp wrap"><b>${esc(s.room)} · season ${s.season}</b><span class="mut" style="font-size:12px">${new Date(s.at).toLocaleDateString()}</span></div>
        <div>🏆 <b>${esc(TM[s.champion] ? TM[s.champion].name : s.champion)}</b> · runners-up ${esc(s.runnerUp)}</div><div class="mut" style="font-size:12.5px">${s.friends.map(f => `${f.pos === 1 ? '🏆 ' : ''}${esc(f.name)} (${f.team}: ${esc(f.label)})`).join(' · ')}</div>
        <div class="mut" style="font-size:12.5px">🟠 ${esc(s.orange || '-')} · 🟣 ${esc(s.purple || '-')} · 🌟 ${esc(s.mvp || '-')}</div></div>`).join('')}` : ''}`);
  },
  // Called once a finished season is fully revealed.
  fromSeason() {
    const s = App.s, t = App.tour; if (!s || !t) return; const id = s.code + ':' + (s.seasonNo || 1); if (this.all().some(x => x.id === id)) return;
    const ms = t.matches, agg = TStats.aggregate(ms, t.lineups), A = TStats.awards(agg, ms, t.lineups), order = {}; t.table.forEach((r, i) => order[r.teamId] = i + 1);
    const pos = {}; const fin = ms.find(m => m.stage === 'Final'); pos[t.champion] = 1; pos[t.runnerUp] = 2; const q2 = ms.find(m => m.stage === 'Qualifier 2'), el = ms.find(m => m.stage === 'Eliminator'); if (q2) pos[q2.teams.find(x => x !== q2.result.winner)] = 3; if (el) pos[el.teams.find(x => x !== el.result.winner)] = 4;
    const label = (id) => pos[id] === 1 ? 'champions' : pos[id] === 2 ? 'runners-up' : pos[id] === 3 ? 'third' : pos[id] === 4 ? 'out in the Eliminator' : 'league #' + order[id];
    const friends = s.teams.filter(x => x.memberId && t.teamIds.includes(x.id)).map(x => ({ name: (s.members.find(m => m.id === x.memberId) || {}).name || '?', team: x.id, pos: pos[x.id] || 4 + order[x.id], label: label(x.id) }));
    this.record({ id, at: Date.now(), room: s.name, season: s.seasonNo || 1, champion: t.champion, runnerUp: t.runnerUp, friends, orange: A.orange && `${A.orange.name} (${A.orange.runs})`, purple: A.purple && `${A.purple.name} (${A.purple.wk})`, mvp: A.mvp && A.mvp.name });
    void fin;
  },
};
const Share = {
  esc: (x) => String(x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
  async png(svg, name) {
    const img = new Image(); await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg); });
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; c.getContext('2d').drawImage(img, 0, 0, 1080, 1350);
    const blob = await new Promise(r => c.toBlob(r, 'image/png')); const file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'IPL Auction Arena' }); return; } catch { /* cancelled */ } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast('Card saved - share it anywhere!');
  },
  frame(T, title, sub, body) {
    const e = this.esc; return `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350"><defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${T.primary}"/><stop offset=".55" stop-color="#0a0f22"/><stop offset="1" stop-color="#05070f"/></linearGradient></defs>
      <rect width="1080" height="1350" fill="url(#bg)"/><rect x="24" y="24" width="1032" height="1302" rx="36" fill="none" stroke="${T.accent}" stroke-width="3" opacity=".6"/>
      <g transform="translate(70,80)">${Art.logo(T, 150)}</g><text x="250" y="140" font-family="Arial Black,Arial" font-size="30" fill="#ffffffb0" letter-spacing="4">IPL AUCTION ARENA</text><text x="250" y="200" font-family="Arial Black,Arial" font-size="56" fill="#fff">${e(title)}</text><text x="250" y="244" font-family="Arial" font-size="28" fill="${T.accent}">${e(sub)}</text>${body}
      <text x="540" y="1300" text-anchor="middle" font-family="Arial" font-size="24" fill="#ffffff80">Made with friends · unofficial fan game</text></svg>`;
  },
  champion() {
    const s = App.s, t = App.tour, T = TM[t.champion], e = this.esc, ms = t.matches, agg = TStats.aggregate(ms, t.lineups), A = TStats.awards(agg, ms, t.lineups), owner = s.teams.find(x => x.id === t.champion), who = owner && owner.memberId ? (s.members.find(m => m.id === owner.memberId) || {}).name : 'AI';
    const line = (y, k, v) => `<text x="90" y="${y}" font-family="Arial" font-size="30" fill="#ffffff90">${e(k)}</text><text x="990" y="${y}" text-anchor="end" font-family="Arial Black,Arial" font-size="34" fill="#fff">${e(v)}</text>`;
    const top = t.table.slice(0, 5).map((r, i) => line(830 + i * 56, `${i + 1}. ${TM[r.teamId].name}`, `${r.W}-${r.L}  ${r.pts} pts`)).join('');
    const body = `<text x="540" y="430" text-anchor="middle" font-size="150">🏆</text><text x="540" y="560" text-anchor="middle" font-family="Arial Black,Arial" font-size="76" fill="#fff">${e(T.name.toUpperCase())}</text><text x="540" y="620" text-anchor="middle" font-family="Arial" font-size="36" fill="${T.accent}">SEASON CHAMPIONS · ${e(who)}</text>
      ${line(700, '🟠 Orange Cap', A.orange ? `${A.orange.name} · ${A.orange.runs}` : '-')}${line(756, '🟣 Purple Cap', A.purple ? `${A.purple.name} · ${A.purple.wk}` : '-')}<text x="90" y="810" font-family="Arial Black,Arial" font-size="28" fill="${T.accent}">POINTS TABLE</text>${top}`;
    return this.png(this.frame(T, 'Season result', `${s.name} · season ${s.seasonNo || 1}`, body), 'ipl-champions.png');
  },
  squad() {
    const s = App.s, me = s.teams.find(x => x.id === s.me.teamId), T = TM[me.id], e = this.esc, sc = me.score || {}, sq = me.squad.map(x => ({ p: App.byId[x.pid], price: x.price })).filter(x => x.p).sort((a, b) => b.price - a.price);
    const rows = sq.slice(0, 11).map((x, i) => `<text x="90" y="${400 + i * 66}" font-family="Arial Black,Arial" font-size="34" fill="#fff">${e(x.p.name)}</text><text x="560" y="${400 + i * 66}" font-family="Arial" font-size="26" fill="${T.accent}">${e(ROLE[x.p.role])} · ${e(x.p.cc)}</text><text x="990" y="${400 + i * 66}" text-anchor="end" font-family="Arial Black,Arial" font-size="34" fill="#ffd75e">${e(fmt(x.price))}</text>`).join('');
    const body = `<text x="90" y="330" font-family="Arial Black,Arial" font-size="34" fill="${T.accent}">MY SQUAD</text><text x="990" y="330" text-anchor="end" font-family="Arial Black,Arial" font-size="60" fill="#ffd75e">${sc.rating || 0}</text><text x="990" y="360" text-anchor="end" font-family="Arial" font-size="22" fill="#ffffff90">squad rating</text>${rows}
      <text x="90" y="1190" font-family="Arial" font-size="30" fill="#ffffffb0">Spent ${e(fmt(s.rules.purse - me.purse))} · ${e(fmt(me.purse))} left</text>`;
    const nm = (s.members.find(m => m.id === s.me.id) || {}).name || '';
    return this.png(this.frame(T, T.name, `${nm} · ${s.name}`, body), 'ipl-my-squad.png');
  },
};
