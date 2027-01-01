// Tournament Center: auto-played IPL-style season (70 league matches + playoffs), live cap race, awards, scorecards, ball-by-ball replay.
const Tourney = {
  n: 0, tab: 'home', timer: null, speed: 3200, auto: false, expanded: null, filterTeam: '', agg: null,
  data() { return App.tour; },
  build(root) {
    root.innerHTML = `<div class="results tourney"><div class="row sp wrap"><div><h1 style="font-size:clamp(24px,5vw,40px)" class="gold">🏏 THE SEASON</h1><div class="mut" id="tSub"></div></div>
      <div class="row wrap"><button class="btn" id="tBack">← Auction results</button></div></div>
    <div class="card" style="margin-top:10px" id="tCtl"></div><div id="tLatest"></div>
    <div class="tabs" id="tTabs" style="margin-top:10px;border:1px solid var(--line);border-radius:12px">${[['home', 'Overview'], ['matches', 'Matches'], ['table', 'Points table'], ['caps', 'Orange & Purple'], ['awards', 'Awards'], ['teams', 'Teams & XI'], ['players', 'All stats']].map(([k, v]) => `<button data-t="${k}">${v}</button>`).join('')}</div>
    <div id="tBody" style="margin-top:12px"></div></div>`;
    $('#tBack').onclick = () => { this.stop(); App.showTourney = false; render(); };
    $$('#tTabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.t; this.paint(); });
    this.n = this.n || 0; this.control(); this.paint();
  },
  update(events) {
    if (!App.tour) { $('#tBody') && ($('#tBody').innerHTML = '<div class="card mut">Loading the season…</div>'); return; }
    const lv = App.s.live; if (lv && lv.n !== this.n) { this.n = lv.n; this.agg = null; }
    for (const e of (events || [])) { if (e.e === 'liveStart' && this.watch !== false && lv && lv.current) { toast('📺 Live: match ' + e.no + ' is starting!'); Replay.open(e.no, lv.current); } else if (e.e === 'liveEnd') { const m = App.tour.matches[e.no - 1]; if (m) this.announce(m); } }
    this.control(); this.paint(); if (this.n >= this.total() && this.total() && typeof Trophy !== 'undefined') Trophy.fromSeason();
  },
  liveControl() {
    const lv = App.s.live, el = $('#tCtl'), host = App.s.me.isHost, done = lv.n >= lv.total, cur = lv.current;
    $('#tSub').textContent = App.s.name + ' · live season · ' + lv.total + ' matches';
    el.innerHTML = `<div class="row wrap"><div class="grow"><b>📺 LIVE SEASON · ${done ? 'complete' : cur ? 'Match ' + cur.no + ' is on now' : 'Match ' + (lv.n + 1) + ' of ' + lv.total + ' is next'}</b><div class="pbar" style="height:8px;margin-top:6px"><i style="width:${lv.n / lv.total * 100}%"></i></div></div>
      ${cur ? '<button class="btn gold" id="lvWatch">📺 Watch live</button>' : ''}
      ${host && !done ? `<button class="btn ${cur ? '' : 'gold'}" id="lvNext" ${cur ? 'disabled' : ''}>▶ Start next match</button><button class="btn" id="lvAuto">${lv.auto ? '⏸ Stop auto' : '⏵ Auto-play every'}</button><select id="lvGap" style="width:auto">${[60, 120, 180, 300].map(g => '<option value="' + g + '" ' + (lv.gapSec === g ? 'selected' : '') + '>' + g / 60 + ' min</option>').join('')}</select><button class="btn" id="lvSkip">⏭ Skip to end</button>` : (!done ? '<span class="mut">The host starts each match.</span>' : '')}
      <label class="row" style="font-size:12px"><input type="checkbox" id="lvAW" style="width:auto" ${this.watch !== false ? 'checked' : ''}> auto-open live matches</label></div>`;
    const on = (id, f) => { const b = $(id); if (b) b.onclick = f; };
    on('#lvNext', () => App.send({ t: 'live', action: 'next' })); on('#lvAuto', () => App.send({ t: 'live', action: 'auto', gapSec: +$('#lvGap').value })); on('#lvSkip', () => { if (confirm('Reveal the rest of the season now?')) App.send({ t: 'live', action: 'skip' }); });
    on('#lvWatch', () => Replay.open(lv.current.no, lv.current)); const aw = $('#lvAW'); if (aw) aw.onchange = () => { this.watch = aw.checked; };
  },
  total() { return App.tour ? App.tour.matches.length : 0; },
  revealed() { return App.tour ? App.tour.matches.slice(0, this.n) : []; },
  stop() { this.auto = false; clearInterval(this.timer); this.timer = null; },
  start() { this.auto = true; clearInterval(this.timer); this.timer = setInterval(() => this.step(), this.speed); this.control(); },
  step(announce = true) { if (this.n >= this.total()) { this.stop(); this.control(); return; } this.n++; this.agg = null; const m = App.tour.matches[this.n - 1]; if (announce) this.announce(m); this.control(); this.paint(true); if (this.n >= this.total()) { this.stop(); this.finish(); } },
  announce(m) {
    const T = TM[m.result.winner], isF = m.stage === 'Final'; const pl = this.pl(m.potm.team, m.potm.i, m);
    Sound.fx.bell(); setTimeout(() => (isF ? (Sound.fx.cheer(), Sound.fx.sold(true)) : Sound.fx.celebrate()), 250);
    Sound.speak(`${m.stage === 'League' ? 'Match ' + m.no : m.stage}. ${T.name} won ${m.result.tie ? 'the super over' : 'by ' + m.result.margin.replace(/\(.*\)/, '')}. Player of the match, ${pl.name}.`, 'bid');
  },
  finish() { Sound.fx.cheer(); Sound.fx.sold(true); const t = App.tour; toast(`🏆 ${TM[t.champion].name} are the champions!`); if (typeof Trophy !== 'undefined') Trophy.fromSeason(); },
  skip() { this.stop(); this.n = this.total(); this.agg = null; this.control(); this.paint(true); this.finish(); },
  reset() { this.stop(); this.n = 0; this.agg = null; this.control(); this.paint(true); },
  xi(m, team) { return (m && m.xis && m.xis[team]) || App.tour.lineups[team].xi; },
  pl(team, i, m) { return this.xi(m, team)[i]; },
  aggregate() { if (!this.agg) this.agg = TStats.aggregate(this.revealed(), App.tour.lineups); return this.agg; },

  control() {
    if (App.s.live) return this.liveControl();
    const el = $('#tCtl'); if (!el) return; const t = App.tour, tot = this.total(), done = this.n >= tot;
    $('#tSub').textContent = t ? `${App.s.name} · ${t.teamIds.length} franchises · ${t.format === 'series' ? 'first to 4 wins' : t.leagueCount + ' league matches + ' + (t.format === 'ipl' ? 'playoffs' : 'final')} · XIs completed with each franchise's IPL 2025 players` : '';
    el.innerHTML = `<div class="row wrap"><div class="grow"><b>${done ? 'Season complete' : this.n === 0 ? 'Ready for the first ball?' : `Match ${this.n} of ${tot}`}</b>
      <div class="pbar" style="height:8px;margin-top:6px"><i style="width:${tot ? this.n / tot * 100 : 0}%"></i></div></div>
      ${done ? '' : `<button class="btn gold" id="tPlay">${this.auto ? '⏸ Pause' : this.n ? '▶ Resume auto-play' : '▶ Auto-play season'}</button><button class="btn" id="tNext">Next match ▶|</button><button class="btn" id="tSkip">⏭ Skip to end</button>
      <select id="tSpeed" style="width:auto"><option value="5000">Slow</option><option value="3200">Normal</option><option value="1500">Fast</option><option value="600">Turbo</option></select>`}
      ${this.n ? '<button class="btn sm" id="tReset">↺ Restart</button>' : ''}</div>`;
    if (!done) { $('#tPlay').onclick = () => this.auto ? (this.stop(), this.control()) : this.start(); $('#tNext').onclick = () => { this.stop(); this.step(); }; $('#tSkip').onclick = () => this.skip(); const sp = $('#tSpeed'); sp.value = String(this.speed); sp.onchange = () => { this.speed = +sp.value; if (this.auto) this.start(); }; }
    if (this.n) $('#tReset').onclick = () => this.reset();
  },

  line(m, sideIdx) { const inn = m.innings[sideIdx]; return `${inn.total}/${inn.wkts} <span class="mut">(${inn.overs})</span>`; },
  potmLine(m) {
    const { team, i } = m.potm; const bat = m.innings.find(x => x.team === team).batting.find(b => b.p === i); const oppInn = m.innings.find(x => x.team !== team); const bowl = oppInn.bowling.find(b => b.p === i);
    const parts = []; if (bat && (bat.r >= 15 || !bowl)) parts.push(`${bat.r}${bat.out ? '' : '*'} (${bat.b})`); if (bowl && (bowl.w > 0 || !bat)) parts.push(`${bowl.w}/${bowl.r}`); if (!parts.length && bat) parts.push(`${bat.r} (${bat.b})`); return parts.join(' & ');
  },
  resultText(m) { return m.result.tie ? `Match tied - ${TM[m.result.winner].name} won the Super Over` : `${TM[m.result.winner].name} won by ${m.result.margin}`; },
  matchCard(m, open) {
    const a = m.teams[0], b = m.teams[1], Ta = TM[a], Tb = TM[b], W = TM[m.result.winner], pl = this.pl(m.potm.team, m.potm.i);
    return `<div class="card mcard" data-m="${m.no}" style="border-left:4px solid ${W.primary}"><div class="row sp wrap"><span class="chip ${m.stage === 'Final' ? 'warn' : ''}">${m.stage === 'League' ? 'Match ' + m.no : m.stage.toUpperCase()}</span>${m.weather ? `<span class="chip" title="Rain shortened this match">🌧 ${m.overs} overs</span>` : ''}${Object.values(m.xis || {}).some(x => x.some(p => p.sub)) ? '<span class="chip" title="An injured player was replaced">🩹 injury sub</span>' : ''}<span class="mut" style="font-size:11.5px">${esc(m.venue)}</span></div>
      <div class="row sp" style="margin:8px 0"><div class="row">${Art.logo(Ta, 30)}<b>${a}</b></div><div style="text-align:right">${this.line(m, 0)}</div></div>
      <div class="row sp" style="margin:8px 0"><div class="row">${Art.logo(Tb, 30)}<b>${b}</b></div><div style="text-align:right">${this.line(m, 1)}</div></div>
      <div style="color:${W.accent};font-weight:800">${esc(this.resultText(m))}</div>
      <div class="mut" style="font-size:12px;margin-top:3px">⭐ Player of the match: <b style="color:var(--txt)">${esc(pl.name)}</b> (${m.potm.team}) · ${this.potmLine(m)}</div>
      <div class="mut" style="font-size:11.5px">🪙 ${m.toss.winner} won the toss and chose to ${m.toss.decision === 'bat' ? 'bat' : 'bowl'} first</div>
      <div class="row wrap" style="margin-top:8px"><button class="btn sm" data-card="${m.no}">${open ? 'Hide scorecard' : 'Scorecard'}</button><button class="btn sm gold" data-replay="${m.no}">▶ Watch ball-by-ball</button></div>${open ? this.scorecard(m) : ''}</div>`;
  },
  scorecard(m) {
    const t = App.tour;
    return m.innings.map((inn, k) => { const bowlTeam = m.teams.find(x => x !== inn.team), X = this.xi(m, inn.team), Y = this.xi(m, bowlTeam);
      const outTxt = (b) => { if (!b.out) return 'not out'; const bw = b.by != null ? Y[b.by].name : ''; const f = b.fld != null ? Y[b.fld].name : ''; return ({ b: `b ${bw}`, c: b.fld === b.by ? `c & b ${bw}` : `c ${f} b ${bw}`, lbw: `lbw b ${bw}`, st: `st ${f} b ${bw}`, ro: `run out (${f})` })[b.out] || b.out; };
      return `<div style="margin-top:12px"><div class="row sp"><b>${TM[inn.team].name}</b><b>${inn.total}/${inn.wkts} <span class="mut">(${inn.overs} ov)</span></b></div>
      <table class="tbl"><tr><th>Batter</th><th></th><th class="r">R</th><th class="r">B</th><th class="r">4s</th><th class="r">6s</th><th class="r">SR</th></tr>${inn.batting.map(b => `<tr><td><b>${esc(X[b.p].name)}</b>${X[b.p].cap ? ' <span class="gold" title="Captain">(c)</span>' : ''}${X[b.p].sub ? ` <span class="mut" style="font-size:10px">🩹 for ${esc(X[b.p].out || '')}</span>` : ''}</td><td class="mut" style="font-size:11px">${esc(outTxt(b))}</td><td class="r"><b>${b.r}</b></td><td class="r">${b.b}</td><td class="r">${b.f}</td><td class="r">${b.s}</td><td class="r">${b.b ? (b.r / b.b * 100).toFixed(1) : '-'}</td></tr>`).join('')}</table>
      <div class="mut" style="font-size:12px">Extras ${inn.extrasTotal} (w ${inn.extras.w}, nb ${inn.extras.nb}) · Did not bat: ${inn.dnb.map(i => esc(X[i].name)).join(', ') || '-'}</div>
      <div class="mut" style="font-size:12px">Fall of wickets: ${inn.fow.map(f => `${f.s}-${f.w} (${esc(X[f.i].name)}, ${f.o})`).join(', ') || '-'}</div>
      <table class="tbl" style="margin-top:6px"><tr><th>Bowler</th><th class="r">O</th><th class="r">M</th><th class="r">R</th><th class="r">W</th><th class="r">Econ</th></tr>${m.innings[1 - k].bowling.map(w => `<tr><td><b>${esc(Y[w.p].name)}</b></td><td class="r">${Math.floor(w.b / 6)}${w.b % 6 ? '.' + w.b % 6 : ''}</td><td class="r">${w.m}</td><td class="r">${w.r}</td><td class="r"><b>${w.w}</b></td><td class="r">${(w.r / (w.b / 6)).toFixed(2)}</td></tr>`).join('')}</table></div>`; }).join('');
  },
  table() {
    const L = this.revealed().filter(m => m.no <= App.tour.leagueCount); const T = Object.fromEntries(App.tour.teamIds.map(id => [id, { id, P: 0, W: 0, L: 0, pts: 0, rf: 0, bf: 0, ra: 0, ba: 0, form: [] }]));
    for (const m of L) m.teams.forEach((tid, k) => { const r = T[tid], inn = m.innings[k], opp = m.innings[1 - k]; r.P++; r.rf += inn.total; r.bf += inn.allOut ? (m.overs || 20) * 6 : inn.balls; r.ra += opp.total; r.ba += opp.allOut ? (m.overs || 20) * 6 : opp.balls; const w = m.result.winner === tid; if (w) { r.W++; r.pts += 2; } else r.L++; r.form.push(w); });
    return Object.values(T).map(r => ({ ...r, nrr: r.P ? (r.rf / (r.bf / 6)) - (r.ra / (r.ba / 6)) : 0 })).sort((a, b) => b.pts - a.pts || b.nrr - a.nrr);
  },
  tableHtml() {
    const rows = this.table(), leagueDone = this.revealed().length >= App.tour.leagueCount, qn = App.tour.format === 'ipl' ? 4 : 2, mem = App.s.members, owner = (id) => { const t = App.s.teams.find(x => x.id === id); return t && t.memberId ? (mem.find(m => m.id === t.memberId) || {}).name : ''; };
    return `<table class="tbl"><tr><th>#</th><th>Team</th><th class="r">P</th><th class="r">W</th><th class="r">L</th><th class="r">NRR</th><th class="r">Pts</th><th>Form</th></tr>${rows.map((r, i) => `<tr style="${i < qn && leagueDone && App.tour.format !== 'series' ? 'background:#2ecc7114' : ''}"><td>${i + 1}</td><td><span class="row">${Art.logo(TM[r.id], 24)}<b>${r.id}</b><span class="mut" style="font-size:11px">${esc(owner(r.id) || '')}</span></span></td><td class="r">${r.P}</td><td class="r">${r.W}</td><td class="r">${r.L}</td><td class="r">${r.nrr >= 0 ? '+' : ''}${r.nrr.toFixed(3)}</td><td class="r"><b class="gold">${r.pts}</b></td><td>${r.form.slice(-5).map(w => `<span style="color:${w ? '#2ecc71' : '#ff4d5e'}">●</span>`).join('')}</td></tr>`).join('')}</table>${leagueDone ? '<div class="mut" style="font-size:12px;margin-top:4px">Highlighted teams qualified for the playoffs.</div>' : ''}`;
  },
  leaders(list, f, fmtv, n = 10) { return `<table class="tbl">${list.slice(0, n).map((p, i) => `<tr><td>${i + 1}</td><td><b>${esc(p.name)}</b> <span class="mut">${p.team}${p.support ? (p.src === '2025' ? ' · 2025 squad' : ' · support') : ''}</span></td><td class="r gold"><b>${fmtv(p)}</b></td></tr>`).join('') || '<tr><td class="mut">No data yet</td></tr>'}</table>`; },
  predLeague() {
    const s = App.s, t = App.tour, P = s.predictions || {}; if (!Object.keys(P).length) return ''; const agg = this.aggregate(), A = TStats.awards(agg, this.revealed(), t.lineups), lc = (x) => String(x || '').toLowerCase();
    const rows = Object.entries(P).map(([mid, p]) => { const m = s.members.find(x => x.id === mid) || {}; let pts = 0; const hit = []; if (p.champion === t.champion) { pts += 50; hit.push('champion'); } if (A.orange && p.orange && lc(A.orange.name) === lc(p.orange)) { pts += 30; hit.push('orange'); } if (A.purple && p.purple && lc(A.purple.name) === lc(p.purple)) { pts += 30; hit.push('purple'); } return { name: m.name, p, pts, hit }; }).sort((a, b) => b.pts - a.pts);
    return `<div class="card" style="margin:10px 0"><h3 style="font-size:15px">🔮 Prediction league</h3><table class="tbl"><tr><th>Friend</th><th>Champion</th><th>Orange</th><th>Purple</th><th class="r">Pts</th></tr>${rows.map(r => `<tr><td><b>${esc(r.name || '?')}</b></td><td>${r.p.champion || '-'}${r.hit.includes('champion') ? ' ✅' : ''}</td><td>${esc(r.p.orange || '-')}${r.hit.includes('orange') ? ' ✅' : ''}</td><td>${esc(r.p.purple || '-')}${r.hit.includes('purple') ? ' ✅' : ''}</td><td class="r gold"><b>${r.pts}</b></td></tr>`).join('')}</table></div>`;
  },
  awardCard(icon, title, p, line) { if (!p) return ''; const T = TM[p.team]; return `<div class="award" style="border-color:${T.primary}"><div style="font-size:30px">${icon}</div><div><div class="mut" style="font-size:11px">${title.toUpperCase()}</div><b>${esc(p.name)}</b> <span class="chip" style="background:${T.primary};color:${T.ink}">${p.team}</span><div class="mut" style="font-size:12px">${line}</div></div></div>`; },

  paint(newResult) {
    const body = $('#tBody'); if (!body || !App.tour) return; $$('#tTabs button').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const t = App.tour, ms = this.revealed(), done = this.n >= this.total(), agg = this.aggregate(), P = Object.values(agg.players);
    // latest result banner
    const last = ms[ms.length - 1], lat = $('#tLatest');
    lat.innerHTML = last ? `<div class="showcase" style="${teamVars(TM[last.result.winner])};margin-top:10px;padding:14px"><div class="mut" style="font-size:11px;letter-spacing:1.5px">${done ? 'FINAL RESULT' : 'LATEST RESULT'} · ${last.stage === 'League' ? 'MATCH ' + last.no : last.stage.toUpperCase()}</div>
      <div class="row sp wrap" style="margin-top:6px"><div class="row">${Art.logo(TM[last.teams[0]], 44)}<b style="font-size:18px">${last.teams[0]} ${this.line(last, 0)}</b></div><div class="mut">vs</div><div class="row"><b style="font-size:18px">${last.teams[1]} ${this.line(last, 1)}</b>${Art.logo(TM[last.teams[1]], 44)}</div></div>
      <div style="font:900 clamp(16px,3.2vw,24px) 'Arial Black';margin-top:6px;color:${TM[last.result.winner].accent}">${esc(this.resultText(last))}</div><div class="mut">⭐ ${esc(this.pl(last.potm.team, last.potm.i, last).name)} - ${this.potmLine(last)}</div></div>` : '';
    if (this.tab === 'home') {
      const orange = P.filter(p => p.runs).sort((a, b) => b.runs - a.runs)[0], purple = P.filter(p => p.wk).sort((a, b) => b.wk - a.wk || a.econ - b.econ)[0], mvp = P.slice().sort((a, b) => b.mvp - a.mvp)[0];
      const next = !done ? t.matches[this.n] : null;
      const fin = t.matches.find(m => m.stage === 'Final'); const finalIn = ms.includes(fin);
      const pos = {}; if (finalIn) { pos[t.champion] = '🏆 Champions'; pos[t.runnerUp] = '🥈 Runners-up'; const q2 = t.matches.find(m => m.stage === 'Qualifier 2'), el = t.matches.find(m => m.stage === 'Eliminator'); if (q2) pos[q2.teams.find(x => x !== q2.result.winner)] = '🥉 Third place'; if (el) pos[el.teams.find(x => x !== el.result.winner)] = 'Eliminated in the Eliminator'; }
      const rank = t.table.map(r => r.teamId); const humans = App.s.teams.filter(x => x.memberId).map(x => ({ id: x.id, name: (App.s.members.find(m => m.id === x.memberId) || {}).name || '?' }));
      body.innerHTML = `${finalIn ? `<div class="showcase" style="${teamVars(TM[t.champion])};text-align:center"><div style="font-size:54px">🏆</div><h1 class="gold">${esc(TM[t.champion].name)}</h1><div class="mut">IPL season champions · beat ${esc(TM[t.runnerUp].name)} in the final</div><div class="row wrap" style="justify-content:center;margin-top:10px"><button class="btn gold" id="shChamp">📤 Share result card</button><button class="btn" id="shTrophy">🏆 Trophy room</button></div></div>${this.predLeague()}` : ''}
      ${next ? `<div class="card" style="margin-bottom:10px"><div class="mut" style="font-size:11px">UP NEXT · ${next.stage === 'League' ? 'MATCH ' + next.no : next.stage.toUpperCase()}</div><div class="row" style="margin-top:6px;gap:14px">${Art.logo(TM[next.teams[0]], 36)}<b>${TM[next.teams[0]].name}</b> vs <b>${TM[next.teams[1]].name}</b>${Art.logo(TM[next.teams[1]], 36)}</div><div class="mut" style="font-size:12px">${esc(next.venue)}</div></div>` : ''}
      <div class="grid2"><div class="card"><h3 style="font-size:15px">🟠 Orange Cap${done ? '' : ' race'}</h3>${this.leaders(P.filter(p => p.runs).sort((a, b) => b.runs - a.runs), 0, p => p.runs + ' runs', 5)}</div>
      <div class="card"><h3 style="font-size:15px">🟣 Purple Cap${done ? '' : ' race'}</h3>${this.leaders(P.filter(p => p.wk).sort((a, b) => b.wk - a.wk || a.econ - b.econ), 0, p => p.wk + ' wkts', 5)}</div></div>
      <div class="grid2" style="margin-top:10px"><div class="card"><h3 style="font-size:15px">Points table</h3>${this.tableHtml()}</div>
      <div class="card"><h3 style="font-size:15px">🤝 Friends' season</h3>${humans.map(h => { const rk = rank.indexOf(h.id) + 1; const T = TM[h.id]; return `<div class="hist">${Art.logo(T, 26)}<b>${esc(h.name)}</b><span class="mut">${h.id}</span><span class="grow"></span><span>${finalIn ? (pos[h.id] || `League #${rk}`) : `League #${(this.table().findIndex(r => r.id === h.id)) + 1}`}</span></div>`; }).join('') || '<div class="mut">No human teams.</div>'}
      ${orange ? `<div class="mut" style="font-size:12px;margin-top:8px">MVP so far: <b>${esc(mvp.name)}</b> (${mvp.mvp} pts)</div>` : ''}</div></div>`;
    } else if (this.tab === 'matches') {
      const filt = this.filterTeam; const list = ms.slice().reverse().filter(m => !filt || m.teams.includes(filt));
      body.innerHTML = `<div class="row wrap" style="margin-bottom:8px"><select id="tFilt" style="width:auto"><option value="">All teams</option>${App.tour.teamIds.map(id => `<option value="${id}" ${filt === id ? 'selected' : ''}>${TM[id].name}</option>`).join('')}</select><span class="mut">${list.length} match${list.length === 1 ? '' : 'es'}</span></div><div class="mgrid">${list.map(m => this.matchCard(m, this.expanded === m.no)).join('') || '<div class="card mut">No matches played yet - press Auto-play season.</div>'}</div>`;
      $('#tFilt').onchange = (e) => { this.filterTeam = e.target.value; this.paint(); };
    } else if (this.tab === 'table') body.innerHTML = `<div class="card">${this.tableHtml()}</div>`;
    else if (this.tab === 'caps') {
      const L = (title, list, f, g) => `<div class="card"><h3 style="font-size:15px">${title}</h3>${this.leaders(list, 0, g, 10)}</div>`;
      body.innerHTML = `<div class="grid2">${L('🟠 Orange Cap - most runs', P.filter(p => p.runs).sort((a, b) => b.runs - a.runs), 0, p => `${p.runs} <span class="mut">(${p.inns} inns, avg ${p.avg}, SR ${p.sr})</span>`)}${L('🟣 Purple Cap - most wickets', P.filter(p => p.wk).sort((a, b) => b.wk - a.wk || a.econ - b.econ), 0, p => `${p.wk} <span class="mut">(best ${p.bestW}/${p.bestR}, econ ${p.econ})</span>`)}
      ${L('💥 Most sixes', P.filter(p => p.s).sort((a, b) => b.s - a.s), 0, p => p.s)}${L('⚡ Best strike rate (min 60 balls)', P.filter(p => p.balls >= 60).sort((a, b) => b.sr - a.sr), 0, p => p.sr)}
      ${L('🏏 Most fours', P.filter(p => p.f).sort((a, b) => b.f - a.f), 0, p => p.f)}${L('🌟 Most Valuable Player', P.slice().sort((a, b) => b.mvp - a.mvp), 0, p => p.mvp)}
      ${L('🧤 Most catches + stumpings', P.filter(p => p.ct + p.st).sort((a, b) => b.ct + b.st - a.ct - a.st), 0, p => p.ct + p.st)}${L('🎯 Best economy (min 8 overs)', P.filter(p => p.bBalls >= 48).sort((a, b) => a.econ - b.econ), 0, p => p.econ)}</div>`;
    } else if (this.tab === 'awards') {
      if (!done) { body.innerHTML = `<div class="card">The awards are handed out at the end of the season. Current leaders are in <b>Orange &amp; Purple</b>. Press <b>Skip to end</b> to jump to the awards.</div>`; }
      else {
        const A = TStats.awards(agg, ms, t.lineups), f = (x) => x;
        body.innerHTML = `<div class="awards">${this.awardCard('🟠', 'Orange Cap', A.orange, `${A.orange && A.orange.runs} runs · SR ${A.orange && A.orange.sr}`)}${this.awardCard('🟣', 'Purple Cap', A.purple, `${A.purple && A.purple.wk} wickets · econ ${A.purple && A.purple.econ}`)}${this.awardCard('🌟', 'Most Valuable Player', A.mvp, `${A.mvp && A.mvp.mvp} points`)}${this.awardCard('🌱', 'Emerging Player', A.emerging, A.emerging ? `${A.emerging.mvp} pts · uncapped` : '')}
        ${this.awardCard('⚡', 'Super Striker', A.superStriker, `SR ${A.superStriker && A.superStriker.sr}`)}${this.awardCard('💥', 'Most Sixes', A.sixes, `${A.sixes && A.sixes.s} sixes`)}${this.awardCard('🏏', 'Most Fours', A.fours, `${A.fours && A.fours.f} fours`)}${this.awardCard('⏱️', 'Fastest Fifty (est. balls)', A.fastest50, `~${A.fastest50 && A.fastest50.fast50} balls`)}
        ${this.awardCard('💯', 'Highest Score', A.highScore, `${A.highScore && A.highScore.hs}${A.highScore && A.highScore.hsNo ? '*' : ''}`)}${this.awardCard('🎯', 'Best Bowling', A.bestBowling, `${A.bestBowling && A.bestBowling.bestW}/${A.bestBowling && A.bestBowling.bestR}`)}${this.awardCard('🧊', 'Best Economy', A.economy, `${A.economy && A.economy.econ} runs/over`)}${this.awardCard('🧤', 'Catch of the Season (most dismissals)', A.catches, `${A.catches && (A.catches.ct + A.catches.st)} catches/stumpings`)}</div>
        ${t.progress && t.progress.length ? `<div class="card" style="margin-top:12px"><h3 style="font-size:15px">📈 Player progression (carries into the next season's auction)</h3><div class="grid2"><div><b style="color:#2ecc71">Risers</b>${t.progress.filter(p => p.d > 0).sort((a, b) => b.d - a.d).slice(0, 6).map(p => `<div class="hist"><span class="grow">${esc(p.name)} <span class="mut">${p.team}</span></span><b style="color:#2ecc71">▲ +${(p.d * 100).toFixed(1)}</b></div>`).join('') || '<div class="mut">-</div>'}</div><div><b style="color:#ff4d5e">Fallers</b>${t.progress.filter(p => p.d < 0).sort((a, b) => a.d - b.d).slice(0, 6).map(p => `<div class="hist"><span class="grow">${esc(p.name)} <span class="mut">${p.team}</span></span><b style="color:#ff4d5e">▼ ${(p.d * 100).toFixed(1)}</b></div>`).join('') || '<div class="mut">-</div>'}</div></div></div>` : ''}
        <div class="grid2" style="margin-top:12px"><div class="card"><h3 style="font-size:15px">⭐ Player of the Final</h3>${A.finalPotm ? `<b>${esc(this.pl(A.finalPotm.team, A.finalPotm.i, ms.find(x => x.stage === 'Final')).name)}</b> (${A.finalPotm.team})` : '-'}<h3 style="font-size:15px;margin-top:12px">🤝 Fair Play team</h3>${A.fairPlay ? `<b>${TM[A.fairPlay.teamId].name}</b> <span class="mut">(${A.fairPlay.extrasConceded} extras conceded)</span>` : '-'}
          <h3 style="font-size:15px;margin-top:12px">📜 Records</h3><div class="mut" style="font-size:13px;line-height:1.7">Highest total: <b>${A.highestTotal.total}/${A.highestTotal.wkts}</b> (${A.highestTotal.team}, match ${A.highestTotal.no})<br>Lowest total: <b>${A.lowestTotal ? A.lowestTotal.total : '-'}</b> ${A.lowestTotal ? '(' + A.lowestTotal.team + ')' : ''}<br>Biggest win: <b>${A.biggestWin ? A.biggestWin.runs + ' runs' : '-'}</b> ${A.biggestWin ? '(' + A.biggestWin.winner + ')' : ''}<br>Closest finish: <b>${A.closest ? esc(A.closest.text) : '-'}</b> ${A.closest ? '(' + A.closest.winner + ')' : ''}</div></div>
          <div class="card"><h3 style="font-size:15px">🏅 Team of the Tournament</h3>${A.teamOfTournament.map(p => `<div class="hist"><span style="color:${ROLE_COL[p.role]}">●</span><b class="grow">${esc(p.name)}</b><span class="chip" style="background:${TM[p.team].primary};color:${TM[p.team].ink}">${p.team}</span><span class="mut">${ROLE[p.role]}</span></div>`).join('')}</div></div>`;
      }
    } else if (this.tab === 'teams') {
      body.innerHTML = `<div class="rank">${t.table.map((r, i) => { const T = TM[r.teamId], L = t.lineups[r.teamId], G = ms.filter(mm => mm.teams.includes(r.teamId)).length, st = App.s.teams.find(x => x.id === r.teamId); const who = st.memberId ? (App.s.members.find(m => m.id === st.memberId) || {}).name : 'AI';
        return `<div class="card" style="border-top:3px solid ${T.primary}"><div class="row sp">${Art.logo(T, 34)}<b>${T.name}</b></div><div class="mut" style="font-size:12px;margin:2px 0 6px">${esc(who)} · team strength ${L.strength}</div>${(L.inj || []).length ? `<div class="mut" style="font-size:11.5px">🩹 ${L.inj.map(i => esc(i.name) + ' (games ' + i.from + '-' + i.to + ')').join(' · ')}</div>` : ''}<div class="mut" style="font-size:11.5px">Plan: <b>${L.strategy || 'balanced'}</b></div>${L.xi.map(p => `<div style="font-size:12.5px"><span style="color:${ROLE_COL[p.role]}">●</span> ${esc(p.name)}${p.pid === L.captain ? ' <span class="gold">(c)</span>' : ''} <span style="color:${TStats.form(p.pid, G) > 0.02 ? '#2ecc71' : TStats.form(p.pid, G) < -0.02 ? '#ff4d5e' : '#888'}" title="Current form">${TStats.form(p.pid, G) > 0.02 ? '▲' : TStats.form(p.pid, G) < -0.02 ? '▼' : '●'}</span> ${p.support ? `<span class="mut">(${p.src === '2025' ? 'IPL 2025 squad' : 'support'})</span>` : '<b class="gold">★ auction</b>'}</div>`).join('')}</div>`; }).join('')}</div>`;
    } else if (this.tab === 'players') {
      const q = (this.q || '').toLowerCase(); const rows = P.filter(p => !q || p.name.toLowerCase().includes(q)).sort((a, b) => b.mvp - a.mvp).slice(0, 120);
      body.innerHTML = `<input id="tQ" placeholder="Search player…" value="${esc(this.q || '')}" style="margin-bottom:8px"><div style="overflow:auto"><table class="tbl"><tr><th>Player</th><th class="r">M</th><th class="r">Runs</th><th class="r">HS</th><th class="r">Avg</th><th class="r">SR</th><th class="r">4s</th><th class="r">6s</th><th class="r">Wkts</th><th class="r">Best</th><th class="r">Econ</th><th class="r">Ct</th><th class="r">MVP</th></tr>${rows.map(p => `<tr><td><b>${esc(p.name)}</b> <span class="mut">${p.team}</span></td><td class="r">${p.m}</td><td class="r">${p.runs}</td><td class="r">${p.hs}${p.hsNo ? '*' : ''}</td><td class="r">${p.avg}</td><td class="r">${p.sr}</td><td class="r">${p.f}</td><td class="r">${p.s}</td><td class="r">${p.wk}</td><td class="r">${p.bestW ? p.bestW + '/' + p.bestR : '-'}</td><td class="r">${p.econ || '-'}</td><td class="r">${p.ct + p.st}</td><td class="r gold">${p.mvp}</td></tr>`).join('')}</table></div>`;
      $('#tQ').oninput = (e) => { this.q = e.target.value; this.paint(); setTimeout(() => { const i = $('#tQ'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }); };
    }
    { const sc = $('#shChamp'); if (sc) sc.onclick = () => Share.champion(); const st = $('#shTrophy'); if (st) st.onclick = () => Trophy.open(); }
    $$('[data-card]').forEach(b => b.onclick = () => { this.expanded = this.expanded === +b.dataset.card ? null : +b.dataset.card; this.paint(); });
    $$('[data-replay]').forEach(b => b.onclick = () => Replay.open(+b.dataset.replay));
    void newResult;
  },
};

// ---------------------------------------------------------------- ball-by-ball replay
const Replay = {
  open(no, live) { this.live = live || null; this.no = no; this.pending = true; modal('<div class="mut">Loading ball-by-ball…</div>', () => this.close()); App.send({ t: 'replay', no }); },
  close() { clearInterval(this.timer); this.timer = null; },
  load(d) {
    if (!this.pending || d.no !== this.no) return; this.pending = false; this.d = d; this.done = false; this.inn = 0; this.i = 0; this.speed = this.live ? this.live.ballMs : 700; this.lines = []; this.reset();
    const m = App.tour.matches.find(x => x.no === d.no); this.m = m;
    $('#modal .box').innerHTML = `<div class="row sp wrap"><h2>Match ${d.no} · ${m.stage}</h2><button class="btn sm" id="rpClose">Close</button></div><div class="mut" style="font-size:12px">${esc(m.venue)}${m.weather ? ' · 🌧 rain-shortened to ' + m.overs + ' overs' : ''}${this.live ? ' · <b class="gold">LIVE with your friends</b>' : ''} · <label style="cursor:pointer"><input type="checkbox" id="rpVoice" style="width:auto"> 🎙 commentary voice</label></div>
      <div id="rpScore" class="showcase" style="margin:10px 0;padding:12px"></div><div class="row wrap"><button class="btn gold" id="rpPlay">⏸ Pause</button><button class="btn" id="rpSkipOver">+ Over</button><button class="btn" id="rpEnd">Skip innings ⏭</button>
      <select id="rpSpd" style="width:auto"><option value="1200">Slow</option><option value="700" selected>Normal</option><option value="250">Fast</option><option value="60">Turbo</option></select></div>
      <div id="rpOver" style="margin:10px 0"></div><div class="grid2"><div><b>Batting</b><div id="rpBat"></div><b style="display:block;margin-top:8px">Bowling</b><div id="rpBowl"></div></div><div><b>Commentary</b><div id="rpComm" style="max-height:300px;overflow:auto;font-size:13px"></div></div></div>`;
    $('#rpClose').onclick = () => closeModal(); $('#rpSpd').onchange = (e) => { this.speed = +e.target.value; this.run(); }; $('#rpPlay').onclick = () => { if (this.timer) { this.close(); $('#rpPlay').textContent = '▶ Play'; } else { this.run(); $('#rpPlay').textContent = '⏸ Pause'; } };
    $('#rpSkipOver').onclick = () => { const o = this.cur(); const target = o === null ? 0 : o; let n = 0; while (this.i < this.balls().length && (n === 0 || this.curOver() === target)) { this.tick(true); n++; if (this.balls()[this.i - 1] && this.ballEndsOver()) break; } this.draw(); };
    $('#rpEnd').onclick = () => { while (this.i < this.balls().length) this.tick(true); this.draw(); };
    $('#rpVoice').onchange = (e) => { this.voice = e.target.checked; Sound.init(); };
    if (this.live) { ['#rpSpd', '#rpSkipOver', '#rpEnd', '#rpPlay'].forEach(i => { const b = $(i); if (b) b.style.display = 'none'; }); const el = Date.now() + App.offset - this.live.startAt; this.draw(); if (el >= 0) { let k = Math.floor(el / this.live.ballMs); while (k-- > 0 && !this.done) this.tick(true); this.draw(); this.run(); } else setTimeout(() => { if (this.d === d) { this.draw(); this.run(); } }, -el); }
    else { this.draw(); this.run(); }
  },
  balls() { return this.d.balls[this.inn]; }, cur() { const b = this.balls()[this.i - 1]; return b ? b.o : null; }, curOver() { const b = this.balls()[this.i]; return b ? b.o : null; },
  ballEndsOver() { const b = this.balls()[this.i], p = this.balls()[this.i - 1]; return !b || (p && b.o !== p.o); },
  reset() { this.st = { runs: 0, wk: 0, legal: 0, bat: {}, bowl: {}, overBalls: [], striker: null, lastOver: -1 }; },
  names() { const bt = this.d.teams[this.inn], wt = this.d.teams[1 - this.inn]; return { bat: this.d.xis[bt], bowl: this.d.xis[wt], bt, wt }; },
  tick(silent) {
    const B = this.balls(); if (this.i >= B.length) { this.nextInnings(); return; } const e = B[this.i++], st = this.st, N = this.names();
    if (e.o !== st.lastOver) { st.lastOver = e.o; st.overBalls = []; }
    const bat = N.bat[e.bat].name, bow = N.bowl[e.bow].name; const bb = st.bat[e.bat] || (st.bat[e.bat] = { r: 0, b: 0, f: 0, s: 0, out: false }), bo = st.bowl[e.bow] || (st.bowl[e.bow] = { b: 0, r: 0, w: 0 });
    let txt, tag = '';
    if (e.k === 'wd') { st.runs++; bo.r++; st.overBalls.push('Wd'); txt = `${bow} to ${bat}, WIDE. Extra run.`; }
    else if (e.k === 'nb') { st.runs++; bo.r++; st.overBalls.push('Nb'); txt = `${bow} to ${bat}, NO BALL! Free hit coming…`; }
    else if (e.k === 'W') {
      st.legal++; bb.b++; bo.b++; bo.w += e.wk === 'ro' ? 0 : 1; st.wk++; st.overBalls.push('W'); const out = N.bat[e.out].name; if (st.bat[e.out]) st.bat[e.out].out = true; else st.bat[e.out] = { r: 0, b: 0, f: 0, s: 0, out: true }; const f = e.fld != null ? N.bowl[e.fld].name : '';
      txt = ({ b: `BOWLED! ${bow} crashes through ${out}'s defences!`, c: `OUT! ${out} holes out - caught by ${f}${e.fld === e.bow ? ' (c&b)' : ''} off ${bow}.`, lbw: `LBW! ${bow} traps ${out} in front. Finger goes up!`, st: `STUMPED! ${f} whips off the bails, ${out} is gone!`, ro: `RUN OUT! ${f} with a direct hit, ${out} has to go!` })[e.wk]; tag = 'wk';
    } else {
      const r = e.r; st.legal++; bb.b++; bb.r += r; bo.b++; bo.r += r; st.runs += r; if (r === 4) bb.f++; if (r === 6) bb.s++; st.overBalls.push(String(r));
      const pick = (arr) => arr[(e.o * 7 + this.i * 3) % arr.length];
      txt = r === 0 ? `${bow} to ${bat}, ${pick(['no run, dot ball', 'defended solidly', 'beaten outside off!', 'pushed to the fielder', 'good length, left alone'])}.`
        : r === 1 ? `${bow} to ${bat}, ${pick(['a quick single', 'worked into the gap for one', 'nudged for a single'])}.`
        : r === 2 ? `${bow} to ${bat}, two runs, good running.` : r === 3 ? `${bow} to ${bat}, three! Great running between the wickets.`
        : r === 4 ? `FOUR! ${bat} ${pick(['drives it through the covers', 'pulls it to the fence', 'cuts hard past point', 'sweeps beautifully', 'flicks it off the pads'])} off ${bow}.`
        : `SIX! ${bat} ${pick(['launches it over long-on', 'smashes it into the stands', 'clears the ropes with ease', 'lofts it over midwicket'])} off ${bow}!`;
      if (r >= 4) tag = 'bd'; if (bb.r >= 50 && bb.r - r < 50) { txt += ` ★ FIFTY for ${bat}! (${bb.r} off ${bb.b})`; tag = 'ms'; } if (bb.r >= 100 && bb.r - r < 100) { txt += ` ★★ HUNDRED for ${bat}! What an innings!`; tag = 'ms'; }
    }
    if (e.k !== 'wd' && e.k !== 'nb' && ((st.legal % 6) === 0)) { txt += `  — End of over ${e.o + 1}: ${st.runs}/${st.wk}.`; }
    this.lines.unshift({ t: `${Math.floor((st.legal - (e.k === 'wd' || e.k === 'nb' ? 0 : 0)) / 6)}.${st.legal % 6}`, txt, tag }); if (this.lines.length > 60) this.lines.pop();
    if (!silent && this.voice && (tag || e.r >= 4 || e.k === 'W')) Sound.speak(txt.replace(/[★—]/g, '').replace(/\s+/g, ' ').slice(0, 140), 'bid');
    if (!silent) { if (e.r === 6) Sound.fx.cheer(); else if (e.k === 'W') Sound.fx.hammer(); else if (e.r === 4) Sound.fx.bid(); this.draw(); }
  },
  nextInnings() { if (this.inn === 0) { this.inn = 1; this.i = 0; this.target = this.st.runs + 1; this.firstTotal = this.st.runs; this.reset(); this.lines.unshift({ t: '', txt: `— Innings break. ${TM[this.d.teams[1]].name} need ${this.target} to win —`, tag: 'ms' }); this.draw(); } else { this.close(); const m = this.m; this.lines.unshift({ t: '', txt: `RESULT: ${Tourney.resultText(m)}`, tag: 'ms' }); this.done = true; this.draw(); Sound.fx.sold(true); $('#rpPlay') && ($('#rpPlay').textContent = '✔ Finished'); } },
  run() { this.close(); this.timer = setInterval(() => this.tick(), this.speed); },
  draw() {
    if (!$('#rpScore')) return; const N = this.names(), st = this.st, T = TM[N.bt], ov = `${Math.floor(st.legal / 6)}.${st.legal % 6}`;
    $('#rpScore').style.cssText = teamVars(T) + ';margin:10px 0;padding:12px';
    $('#rpScore').innerHTML = `<div class="row sp wrap"><div class="row">${Art.logo(T, 46)}<div><div class="mut" style="font-size:11px">${this.inn === 0 ? '1ST' : '2ND'} INNINGS</div><b style="font-size:16px">${T.name}</b></div></div><div style="text-align:right"><div class="score" style="font-size:44px">${st.runs}/${st.wk}</div><div class="mut">${ov} overs</div></div></div>
      ${this.inn === 1 ? `<div style="margin-top:6px;color:var(--gold)">${this.done ? esc(Tourney.resultText(this.m)) : `Need ${Math.max(0, this.target - st.runs)} from ${this.d.overs * 6 - st.legal} balls · RRR ${(Math.max(0, this.target - st.runs) / Math.max(1, this.d.overs * 6 - st.legal) * 6).toFixed(2)}`}</div>` : `<div class="mut" style="margin-top:6px">CRR ${(st.runs / Math.max(1, st.legal) * 6).toFixed(2)} · projected ${Math.round(st.runs / Math.max(1, st.legal) * this.d.overs * 6)}</div>`}`;
    $('#rpOver').innerHTML = `<div class="row" style="gap:6px">${st.overBalls.map(b => `<span class="ball b${b}">${b}</span>`).join('')}</div>`;
    $('#rpBat').innerHTML = `<table class="tbl">${Object.entries(st.bat).map(([i, b]) => `<tr><td>${esc(N.bat[i].name)}${b.out ? '' : ' *'}</td><td class="r"><b>${b.r}</b> (${b.b})</td><td class="r mut">${b.f}×4 ${b.s}×6</td></tr>`).join('')}</table>`;
    $('#rpBowl').innerHTML = `<table class="tbl">${Object.entries(st.bowl).map(([i, b]) => `<tr><td>${esc(N.bowl[i].name)}</td><td class="r">${Math.floor(b.b / 6)}.${b.b % 6}</td><td class="r">${b.r}</td><td class="r"><b>${b.w}</b></td></tr>`).join('')}</table>`;
    $('#rpComm').innerHTML = this.lines.map(l => `<div class="cm ${l.tag}"><span class="mut">${l.t}</span> ${esc(l.txt)}</div>`).join('');
  },
};
