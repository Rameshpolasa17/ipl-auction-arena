// Auction hall (live bidding UI), side panels and the final results presentation.
const spoken = (l) => l >= 100 ? `${Math.floor(l / 100)} crore${l % 100 ? ' ' + (l % 100) + ' lakh' : ''}` : `${l} lakh`;
const playerFx = (p) => p.tier === 5 ? ['marquee', 'MARQUEE PLAYER'] : (p.overseas && p.tier >= 4) ? ['star', 'INTERNATIONAL STAR'] : !p.capped ? ['young', 'UNCAPPED TALENT'] : p.role === 'AR' ? ['ar', 'ALL-ROUNDER'] : p.role === 'WK' ? ['wk', 'WICKETKEEPER'] : (p.role === 'BOWL' && /F|M/.test(p.bowling || '')) ? ['pace', 'PACE ATTACK'] : p.role === 'BOWL' ? ['spin', 'SPIN WIZARD'] : ['std', ''];
const initials = (n) => n.split(' ').filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase();
const stars = (t) => '★'.repeat(t) + '☆'.repeat(5 - t);
function download(name, rows) {
  const csv = rows.map(r => r.map(v => { v = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const teamSquad = (t) => t.squad.map(x => ({ ...x, p: App.byId[x.pid] })).filter(x => x.p);
function teamStats(t) {
  const sq = teamSquad(t), spent = sq.reduce((a, x) => a + x.price, 0), c = { BAT: 0, BOWL: 0, AR: 0, WK: 0 }; sq.forEach(x => c[x.p.role]++);
  const os = sq.filter(x => x.p.overseas).length, top = sq.slice().sort((a, b) => b.price - a.price)[0];
  const pts = sq.map(x => 40 + x.p.tier * 12).sort((a, b) => b - a).slice(0, 11), strength = pts.length ? Math.round(pts.reduce((a, b) => a + b, 0) / pts.length * Math.min(1, sq.length / 11)) : 0;
  return { sq, spent, c, os, top, n: sq.length, avg: sq.length ? Math.round(spent / sq.length) : 0, strength };
}

// Every participating franchise's squad, side by side (used in the hall panel and on the results page).
const Squads = {
  html() {
    const s = App.s, R = s.rules, rows = s.teams.filter(t => t.active !== false).map(t => ({ t, st: teamStats(t) })).sort((a, b) => b.t.score.rating - a.t.score.rating || b.st.spent - a.st.spent);
    return rows.map(({ t, st }) => { const T = TM[t.id], who = t.memberId ? (s.members.find(m => m.id === t.memberId) || {}).name : 'AI ' + (PERSONA[t.persona] || ''); const mine = t.id === s.me.teamId;
      return `<div class="card" style="margin-bottom:10px;border-left:4px solid ${T.primary};${mine ? 'box-shadow:0 0 0 1px var(--gold)' : ''}"><div class="row sp"><div class="row">${Art.logo(T, 32)}<div><b>${esc(T.name)}</b>${mine ? ' <span class="chip warn">YOU</span>' : ''}<div class="mut" style="font-size:12px">${esc(who)}</div></div></div><div style="text-align:right"><b class="gold" style="font-size:20px">${t.score.rating}</b><div class="mut" style="font-size:10px">RATING</div></div></div>
        <div class="mut" style="font-size:12px;margin:4px 0">${fmt(t.purse)} left · ${st.n}/${R.maxSquad} players · overseas ${st.os}/${R.maxOverseas}${t.rtm ? ' · 🃏 RTM ×' + t.rtm : ''}</div>
        ${st.sq.slice().sort((a, b) => b.price - a.price).map(x => `<div class="pcard"><span style="color:${ROLE_COL[x.p.role]}">●</span><div class="grow"><b>${esc(x.p.name)}</b> <span class="mut">${ROLE[x.p.role]} · ${esc(x.p.cc)}${x.p.overseas ? ' ✈' : ''}</span>${x.retained ? ' <span class="chip">🔒 retained</span>' : ''}</div><b class="gold">${fmt(x.price)}</b></div>`).join('') || '<div class="mut" style="font-size:13px">No players yet</div>'}</div>`; }).join('');
  },
};
const Hall = {
  anim: {}, tab: 'team', viewTeam: null, ledKey: '', ovKey: '', lastSec: -1, ticker: [], raf: 0, lastEvSeq: 0,
  reset() { this.anim = {}; this.ledKey = ''; this.ovKey = ''; this.ticker = []; this.viewTeam = null; },
  build(root) {
    root.innerHTML = `<div class="auction"><div class="main">
      <div class="topbar"><b style="font-family:Arial Black">IPL AUCTION ARENA</b><span class="code" id="tCode"></span><span class="chip" id="tProg"></span><span class="chip" id="tPhase"></span><span id="tUnoff"></span><div class="grow"></div>
        <button class="btn sm gold" id="bHub" title="Trade, retentions, playing XI, trophy room and more">🧰 Tools<i class="hdot hidden"></i></button><button class="btn sm" id="bSnd" title="Sound effects">🔊</button><button class="btn sm" id="bMus" title="Music">🎵</button><span class="hostbar" id="hostbar"></span><button class="btn sm sheetbtn" id="bSheet">☰ Panels</button></div>
      <div class="hall" id="hall"><div class="crowd"></div><div class="srow" id="rowTop"></div>
        <div class="stage"><div class="auct" id="auct">${Art.auctioneer()}<div class="say" id="say">Welcome to the auction</div></div><div class="led" id="led"><div id="ledInfo"></div><div class="ticker" id="ticker"></div></div></div>
        <div class="srow" id="rowBot"></div><div class="flashbang" id="flash"></div></div>
      <div class="bidbar" id="bidbar"><div class="myline" id="myline"></div><button class="bidbtn" id="bidBtn" disabled>BID</button><button class="btn" id="passBtn">Pass</button><button class="btn" id="autoBtn">Auto-bid</button><button class="btn" id="bluffBtn" title="Look out of the bidding for a few seconds (3 per auction)">🎭 Bluff</button></div>
    </div><aside class="side" id="side"><div class="tabs" id="tabs">${[['team', 'My Team'], ['xi', 'Playing XI'], ['squads', 'Squads'], ['next', 'Up next'], ['board', 'Leaderboard'], ['hist', 'History'], ['pool', 'Players'], ['rules', 'Rules'], ['snd', 'Sound']].map(([k, v]) => `<button data-tab="${k}">${v}</button>`).join('')}</div><div class="pane" id="pane"></div></aside></div>`;
    const mk = (t) => { const d = document.createElement('div'); d.className = 'station'; d.id = 'st-' + t.id; d.style.cssText = teamVars(t); d.innerHTML = `<div class="bidtag"></div><div class="owner" data-state="idle">${Art.owner(t)}</div><div class="table"><div class="tn">${Art.logo(t, 20)}<b>${t.id}</b><span class="pv" style="margin-left:auto"></span></div><div class="pbar"><i></i></div><div class="tmeta"><span class="cnt"></span><span class="ovs"></span></div></div>`; return d; };
    const mk0 = mk; const mk2 = (t) => { const d = mk0(t); d.style.cursor = 'pointer'; d.onclick = (e) => { e.stopPropagation(); if (typeof Chat !== 'undefined') Chat.targetMenu(t.id, d); }; return d; };
    // only the franchises that take part are seated (friends' teams; AI teams only when fewer than 2 friends play)
    const act = TEAMS.filter(t => (App.s.teams.find(x => x.id === t.id) || {}).active !== false), k = act.length <= 5 ? act.length : Math.ceil(act.length / 2);
    const top = act.slice(0, k), bot = act.slice(k); $('#rowTop').style.setProperty('--cols', Math.max(1, top.length)); $('#rowBot').style.setProperty('--cols', Math.max(1, bot.length)); $('#rowBot').style.display = bot.length ? '' : 'none';
    top.forEach(t => $('#rowTop').appendChild(mk2(t))); bot.forEach(t => $('#rowBot').appendChild(mk2(t)));
    $$('#tabs button').forEach(b => b.onclick = () => { this.tab = b.dataset.tab; this.paneKey = ''; $('#side').classList.add('open'); this.panel(); });
    $('#bSheet').onclick = () => { $('#side').classList.toggle('open'); this.paneKey = ''; this.panel(); };
    $('#bHub').onclick = () => Hub.open(); $('#bSnd').onclick = () => { Sound.setEnabled(!Sound.enabled); this.snd(); }; $('#bMus').onclick = () => { Sound.setMusic(!Sound.music); this.snd(); };
    $('#bidBtn').onclick = () => this.bid(); $('#passBtn').onclick = () => App.send({ t: 'pass' }); $('#autoBtn').onclick = () => this.autoPop(); $('#bluffBtn').onclick = () => App.send({ t: 'bluff' });
    $('#hall').onclick = (e) => { if (window.innerWidth <= 1000) $('#side').classList.remove('open'); };
    document.onkeydown = (e) => { if (App.view !== 'auction' || /INPUT|SELECT|TEXTAREA/.test((e.target || {}).tagName || '')) return; if (e.code === 'Space' || e.key === 'b') { e.preventDefault(); this.bid(); } };
    this.snd(); this.paneKey = ''; cancelAnimationFrame(this.raf); const loop = () => { this.frame(); this.raf = requestAnimationFrame(loop); }; loop();
    Sound.init();
  },
  snd() { $('#bSnd').textContent = Sound.enabled ? '🔊' : '🔇'; $('#bMus').style.opacity = Sound.music ? 1 : .45; },

  // --- legality as shown to the player (server re-validates everything) ---
  bidStatus() {
    const s = App.s, l = s.lot, me = s.me, T = s.teams.find(t => t.id === me.teamId);
    if (!T) return { can: false, why: 'Spectating - no franchise' };
    if (s.paused) return { can: false, why: 'Auction paused' };
    if (s.phase !== 'bidding') return { can: false, why: s.phase === 'intro' ? 'Player entering…' : s.phase === 'rtm' ? '🃏 Right-to-Match decision…' : 'Next player coming…' };
    if (l.bidder === T.id) return { can: false, why: 'You hold the highest bid' };
    if (l.passed.includes(T.id)) return { can: false, why: 'You passed on this player' };
    const p = l.pid ? App.byId[l.pid] : l.hint, st = teamStats(T), R = s.rules;
    if (st.n >= R.maxSquad) return { can: false, why: 'Squad is full' };
    if (p.overseas && st.os >= R.maxOverseas) return { can: false, why: `Overseas limit (${R.maxOverseas}) reached` };
    if (l.next > T.purse) return { can: false, why: 'Not enough purse' };
    if (l.next > T.maxBid) return { can: false, why: `Max ${fmt(T.maxBid)} to keep squad completable` };
    return { can: true, amount: l.next, team: T };
  },
  bid() { const st = this.bidStatus(); if (!st.can) return toast(st.why, 'warn'); App.send({ t: 'bid', lot: App.s.lot.no, amount: st.amount }); },
  autoPop() {
    const T = App.s.teams.find(t => t.id === App.s.me.teamId); if (!T) return;
    const old = $('#autoPop'); if (old) return old.remove();
    const d = document.createElement('div'); d.className = 'auto-pop'; d.id = 'autoPop';
    d.innerHTML = `<b>Auto-bid up to</b><div class="mut" style="font-size:12px;margin:4px 0">The server keeps bidding for you until this limit. Applies to every player until cleared.</div><div class="row"><input id="autoMax" type="number" step="0.25" min="0" placeholder="₹ Cr" value="${T.autoMax ? T.autoMax / 100 : ''}"><button class="btn sm gold" id="autoSet">Set</button><button class="btn sm" id="autoClr">Clear</button></div>`;
    $('#bidbar').appendChild(d);
    $('#autoSet').onclick = () => { App.send({ t: 'auto', max: Math.round(parseFloat($('#autoMax').value || 0) * 100) }); d.remove(); };
    $('#autoClr').onclick = () => { App.send({ t: 'auto', max: 0 }); d.remove(); };
  },

  update(events) {
    const s = App.s, l = s.lot, me = s.me, mt = me.teamId && TM[me.teamId];
    document.body.style.setProperty('--p', mt ? mt.primary : '#f5c542');
    $('#tCode').textContent = s.code; $('#tProg').textContent = `Lot ${s.progress.idx}/${s.progress.total}${s.progress.round === 2 ? ' · accelerated' : ''}`;
    $('#tPhase').textContent = s.paused ? '⏸ PAUSED' : s.phase.toUpperCase(); $('#tPhase').className = 'chip ' + (s.paused ? 'warn' : s.phase === 'bidding' ? 'good' : '');
    $('#tUnoff').innerHTML = s.customDiffs.length || s.season.unofficial ? '<span class="chip warn">UNOFFICIAL RULES</span>' : (s.season.playersVerified ? '' : '<span class="chip warn">DEMO PLAYER DATA</span>');
    const hb = $('#hostbar'); if (me.isHost) { hb.innerHTML = `<button class="btn sm" id="hPause">${s.paused ? '▶ Resume' : '⏸ Pause'}</button><button class="btn sm" id="hSkip" ${s.phase === 'bidding' && !l.bidder ? '' : 'disabled'}>⏭ Skip</button><button class="btn sm red" id="hEnd">End</button>`; $('#hPause').onclick = () => App.send({ t: s.paused ? 'resume' : 'pause' }); $('#hSkip').onclick = () => App.send({ t: 'skip' }); $('#hEnd').onclick = () => { if (confirm('End the auction now and show results?')) App.send({ t: 'end' }); }; } else hb.innerHTML = '';
    this.stations();
    const key = l.no + ':' + l.round + ':' + (l.mystery ? 1 : 0); if (key !== this.ledKey) { this.ledKey = key; this.renderPlayer(); }
    this.processEvents(events);
    this.overlays();
    this.bidbar();
    this.panel();
  },

  stations() {
    const s = App.s, l = s.lot, R = s.rules;
    for (const t of s.teams) {
      const el = $('#st-' + t.id); if (!el) continue; const st = teamStats(t), T = TM[t.id];
      el.querySelector('.pv').textContent = fmt(t.purse); el.querySelector('.pbar i').style.width = Math.max(0, t.purse / R.purse * 100) + '%';
      el.querySelector('.pbar').classList.toggle('low', t.purse < R.purse * 0.15);
      el.querySelector('.cnt').textContent = `${st.n}/${R.maxSquad}`; el.querySelector('.ovs').textContent = `✈${st.os}/${R.maxOverseas}`;
      el.classList.toggle('me', t.id === s.me.teamId); el.classList.toggle('top-bid', s.phase === 'bidding' && l.bidder === t.id);
      el.title = `${T.name}${t.memberId ? ' - ' + (s.members.find(m => m.id === t.memberId) || {}).name : ' - AI ' + (PERSONA[t.persona] || '')}`;
      el.querySelector('.owner').dataset.state = this.stateOf(t, st);
    }
  },
  stateOf(t, st) {
    const a = this.anim[t.id]; if (a && a.until > Date.now()) return a.state;
    const s = App.s, l = s.lot, R = s.rules;
    if (s.phase === 'bidding' && l.passed.includes(t.id) && l.bidder !== t.id) return 'out';
    const mustLeft = Math.max(0, R.minSquad - st.n);
    if (t.purse < R.purse * 0.1 && mustLeft > 0 || (mustLeft > 0 && t.purse < mustLeft * R.minBase * 2.2)) return 'nervous';
    return 'idle';
  },
  setAnim(id, state, ms) { this.anim[id] = { state, until: Date.now() + ms }; const el = $('#st-' + id); if (el) el.querySelector('.owner').dataset.state = state; setTimeout(() => { if (App.view === 'auction' && App.s) this.stations(); }, ms + 30); },

  renderPlayer() {
    const s = App.s, l = s.lot; if (l.mystery) return this.renderMystery(); const p = App.byId[l.pid]; if (!p) return;
    const [fx, label] = playerFx(p);
    const stats = p.stats ? Object.entries(p.stats).map(([k, v]) => `${esc(k)}: <b>${esc(v)}</b>`).join(' · ') : `<span title="Only the fields printed in the BCCI list are shown; career statistics are not in it">${p.verified === false ? 'Stats: not in dataset (added player)' : 'IPL 2025: did not play'}</span>`;
    $('#ledInfo').className = 'fx-' + fx;
    $('#ledInfo').innerHTML = `<div class="pl"><div class="pic" data-pid="${p.id}">${Photos.html(p, initials(p.name))}</div>
      <div style="min-width:0"><div class="row wrap" style="gap:6px;margin-bottom:3px">${label ? `<span class="chip" style="color:var(--fx);border-color:var(--fx)">${label}</span>` : ''}<span class="chip">Lot ${l.no}${l.round === 2 ? ' · 2nd round' : ''}</span></div><h2>${esc(p.name)}</h2>
      <div class="sub"><span class="chip">${p.flag || ''} ${esc(p.country)}</span><span class="chip" style="color:${ROLE_COL[p.role]}">${ROLE[p.role]}</span><span class="chip ${p.capped ? '' : 'good'}">${p.capped ? 'Capped' : 'Uncapped'}</span>${p.overseas ? '<span class="chip warn">Overseas</span>' : ''}${p.verified === false ? '<span class="chip warn" title="Added from general knowledge, not on the BCCI list">Unverified data</span>' : ''}</div>
      <div class="stats">${esc(p.batting || '')}${p.bowling ? ' · bowls ' + esc(p.bowling) : ''} · Base <b class="gold">${fmt(l.base)}</b> · <span title="Game rating derived from reserve price - not an official ranking">${stars(p.tier)}</span><br>${stats}</div></div>
      <div class="cur"><div class="lbl" id="curLbl">Base price</div><div class="amt" id="curAmt">${fmt(l.base)}</div><div class="holder" id="holder"></div><div class="fairtag" id="fairTag"></div></div></div>
      <div class="timer" id="timer"><i></i></div><div class="tnum" id="tnum"></div><div class="goingtag" id="going"></div>`;
    this.lastAmt = null; Photos.hydrate(p);
    // warm the cache for the next few lots
    Photos.preload((s.upcoming || []).slice(0, 5).map(id => App.byId[id]));
  },
  // Steal / overpay badge: compares the price with what this room would typically pay for the player (estimate, not advice).
  fair() {
    const s = App.s, l = s.lot, p = l && l.pid && App.byId[l.pid], el = $('#fairTag'); if (!el || !p || typeof Market === 'undefined') return;
    const fp = Market.fairPrice(p, s.rules), cur = l.bidder ? l.current : 0; let badge = '';
    if (l.bidder && cur < fp * 0.6) badge = '<span class="fbadge steal">🔥 STEAL</span>'; else if (l.bidder && cur > fp * 1.4) badge = '<span class="fbadge over">💸 OVERPAY</span>'; else if (l.bidder && cur >= fp * 0.6) badge = '<span class="fbadge fair">✅ Fair</span>';
    el.innerHTML = `${badge}<span class="mut" style="font-size:11px">Fair value ≈ ${fmt(fp)}</span>`;
  },
  renderMystery() {
    const l = App.s.lot, h = l.hint || {};
    $('#ledInfo').className = 'fx-marquee';
    $('#ledInfo').innerHTML = `<div class="pl"><div class="pic"><span>?</span></div><div style="min-width:0"><div class="row wrap" style="gap:6px;margin-bottom:3px"><span class="chip" style="color:var(--fx);border-color:var(--fx)">🎭 MYSTERY PLAYER</span><span class="chip">Lot ${l.no}</span></div><h2>??? ??? ???</h2><div class="sub"><span class="chip">${esc(h.country || '')}</span><span class="chip" style="color:${ROLE_COL[h.role]}">${ROLE[h.role] || ''}</span><span class="chip ${h.capped ? '' : 'good'}">${h.capped ? 'Capped' : 'Uncapped'}</span>${h.overseas ? '<span class="chip warn">Overseas</span>' : ''}</div><div class="stats">Name, photo and stats are revealed when the hammer falls · Base <b class="gold">${fmt(l.base)}</b></div></div><div class="cur"><div class="lbl" id="curLbl">Base price</div><div class="amt" id="curAmt">${fmt(l.base)}</div><div class="holder" id="holder"></div></div></div><div class="timer" id="timer"><i></i></div><div class="tnum" id="tnum"></div><div class="goingtag" id="going"></div>`;
    this.lastAmt = null;
  },
  frame() {
    { const rc = $('#rtmClock'); if (rc && App.s.lot && App.s.lot.rtm) rc.textContent = `${Math.max(0, Math.ceil((App.s.lot.rtm.until - (Date.now() + App.offset)) / 1000))}s to decide`; }
    if (App.view !== 'auction' || !App.s || !App.s.lot) return; const s = App.s, l = s.lot; const timer = $('#timer'); if (!timer) return;
    const now = Date.now() + App.offset; let rem = 0, total = 1;
    if (s.phase === 'bidding') { rem = (s.paused ? l.endsAt - s.now : l.endsAt - now); total = Math.max(s.settings.bidSeconds, s.settings.resetSeconds) * 1000; }
    const ratio = Math.max(0, Math.min(1, rem / total)); timer.firstChild.style.transform = `scaleX(${ratio})`; timer.classList.toggle('final', s.phase === 'bidding' && rem < 3000 && !s.paused);
    const gt = $('#going'); if (gt) { const g = s.phase === 'bidding' ? l.going : 0; const txt = g === 1 ? 'GOING ONCE…' : g === 2 ? 'GOING TWICE…' : ''; if (gt.textContent !== txt) { gt.textContent = txt; gt.className = 'goingtag' + (g ? ' on g' + g : ''); } }
    const sec = Math.ceil(rem / 1000); const tn = $('#tnum'); if (tn) tn.textContent = s.phase === 'bidding' ? (s.paused ? '⏸' : Math.max(0, sec)) : '';
    if (s.phase === 'bidding' && !s.paused && sec !== this.lastSec) { if (sec <= 3 && sec > 0) Sound.fx.tick(); } this.lastSec = sec;
    // current bid display
    const amt = $('#curAmt'); if (amt && this.lastAmt !== l.current) { amt.textContent = fmt(l.bidder ? l.current : l.base); $('#curLbl').textContent = l.bidder ? 'Current bid' : 'Base price'; if (this.lastAmt !== null) { amt.classList.remove('bump'); void amt.offsetWidth; amt.classList.add('bump'); } this.lastAmt = l.current; this.fair(); const h = $('#holder'); if (h) { const T = l.bidder && TM[l.bidder]; h.innerHTML = T ? `${Art.logo(T, 30)}<span style="color:${T.accent}">${esc(T.name)}</span>` : '<span class="mut">No bids yet</span>'; } }
  },

  overlays() {
    const s = App.s, l = s.lot, led = $('#led'), p = l.pid ? App.byId[l.pid] : null; const k = s.phase + ':' + l.no + ':' + l.round; if (k === this.ovKey) return; this.ovKey = k;
    $$('.intro-cover,.sold-cover,.dim', $('#hall')).forEach(e => e.remove());
    const [fx] = p ? playerFx(p) : ['marquee'];
    if (s.phase === 'intro' && !p) {
      const h = l.hint || {}, d = document.createElement('div'); d.className = 'intro-cover fx-marquee'; d.innerHTML = `<div class="pl" style="display:block"><div class="pic" style="margin:0 auto 8px"><span>?</span></div></div><div class="chip" style="color:var(--fx);border-color:var(--fx)">🎭 MYSTERY PLAYER</div><div class="big">??? ???</div><div style="margin-top:6px;font-size:18px">${esc(h.country || '')} · ${ROLE[h.role] || ''}</div><div class="gold" style="font:900 22px Arial Black;margin-top:6px">Base ${fmt(l.base)}</div>`;
      led.appendChild(d); const dim = document.createElement('div'); dim.className = 'dim'; $('#hall').appendChild(dim); dim.style.zIndex = 1;
    } else if (s.phase === 'intro') {
      const d = document.createElement('div'); d.className = 'intro-cover fx-' + fx; d.innerHTML = `<div class="pl" style="display:block"><div class="pic" data-pid="${p.id}" style="margin:0 auto 8px">${Photos.html(p, initials(p.name))}</div></div><div class="chip" style="color:var(--fx);border-color:var(--fx)">${playerFx(p)[1] || 'NEXT UP'}</div><div class="big">${esc(p.name)}</div><div style="margin-top:6px;font-size:18px">${p.flag || ''} ${esc(p.country)} · ${ROLE[p.role]}</div><div class="gold" style="font:900 22px Arial Black;margin-top:6px">Base ${fmt(l.base)}</div>`;
      led.appendChild(d); Photos.hydrate(p); const dim = document.createElement('div'); dim.className = 'dim'; $('#hall').appendChild(dim); $('#hall').insertBefore(dim, $('#hall').firstChild.nextSibling); dim.style.zIndex = 1;
    } else if (s.phase === 'rtm') {
      const T = TM[l.rtm.team], W = TM[l.rtm.winner], mine = s.me.teamId === l.rtm.team, d = document.createElement('div'); d.className = 'intro-cover fx-marquee'; d.style.cssText = teamVars(T);
      d.innerHTML = `<div class="chip" style="color:var(--gold);border-color:var(--gold)">🃏 RIGHT TO MATCH</div><div class="big" style="font-size:clamp(20px,4vw,40px)">${esc(p.name)}</div><div style="margin:6px 0">${W.id} won the bid at <b class="gold">${fmt(l.rtm.price)}</b></div><div class="row" style="justify-content:center">${Art.logo(T, 44)}<b>${T.name} may match it</b></div><div class="mut" id="rtmClock" style="margin-top:6px"></div>${mine ? `<div class="row" style="justify-content:center;margin-top:10px"><button class="btn gold" id="rtmUse">Use RTM - sign him for ${fmt(l.rtm.price)}</button><button class="btn" id="rtmNo">Let him go</button></div>` : ''}`;
      led.appendChild(d); if (mine) { $('#rtmUse').onclick = () => App.send({ t: 'rtm', use: true }); $('#rtmNo').onclick = () => App.send({ t: 'rtm', use: false }); }
    } else if (s.phase === 'sold') {
      const sale = s.sales[s.sales.length - 1], T = TM[l.bidder];
      const d = document.createElement('div'); d.className = 'sold-cover'; d.style.cssText = teamVars(T);
      d.innerHTML = `<div>${Art.jersey(T, p.name, 130)}<div style="font-weight:800;margin-top:4px">${esc(p.name)}</div></div><div><div class="stamp">SOLD!</div>${sale && sale.rtm ? '<div class="chip warn">🃏 via Right to Match</div>' : ''}<div class="row" style="justify-content:center;margin-top:6px">${Art.logo(T, 52)}<div style="text-align:left"><div style="font:900 20px Arial Black">${esc(T.name)}</div><div class="gold" style="font:900 30px Arial Black">${fmt(l.current)}</div><div class="mut" style="font-size:12px">${l.bids.length ? s.lot.bidCount : 0} bids · base ${fmt(l.base)}</div></div></div></div>`;
      led.appendChild(d); void sale; for (let i = 0; i < 46; i++) { const c = document.createElement('i'); c.className = 'conf'; c.style.cssText = `left:${Math.random() * 100}%;background:${[T.primary, T.secondary, T.accent, '#fff'][i % 4]};animation-duration:${1.6 + Math.random() * 1.8}s;animation-delay:${Math.random() * .5}s`; d.appendChild(c); }
    } else if (s.phase === 'unsold') {
      const d = document.createElement('div'); d.className = 'sold-cover unsold'; d.innerHTML = `<div><div class="stamp">UNSOLD</div><div class="mut" style="margin-top:6px">${esc(p.name)} - no franchise bid at ${fmt(l.base)}${s.rules.acceleratedRound && l.round === 1 ? '. May return in the accelerated round.' : ''}</div></div>`; led.appendChild(d);
    }
  },

  processEvents(events) {
    const s = App.s;
    for (const e of events) {
      const p = e.pid && App.byId[e.pid], T = e.teamId && TM[e.teamId];
      if (e.e === 'intro') { Sound.fx.intro(); if (!p) { this.say('A mystery player!'); Sound.speak('A mystery player enters the hall. Who could it be?', 'intro'); } else { this.say(`Next up: ${p.name}`); const pp = p; Sound.speak(`Next up. ${pp.name}, from ${pp.country}. ${ROLE[pp.role]}. Base price ${spoken(pp.base)}.`, 'intro'); } Object.keys(this.anim).forEach(k => delete this.anim[k]); TEAMS.forEach((t, i) => { if (Math.random() < .5) setTimeout(() => this.setAnim(t.id, 'think', 1300), 300 + i * 120); }); this.ticker = []; this.drawTicker(); }
      else if (e.e === 'open') { Sound.fx.bell(); this.say('Bidding is open!'); Sound.speak(`Bidding opens at ${spoken(s.lot.base)}. Do I have a bid?`, 'bid'); }
      else if (e.e === 'bid') {
        Sound.fx.bid(); this.setAnim(e.teamId, 'bid', 1500); if (e.prev && e.prev !== e.teamId) this.setAnim(e.prev, 'outbid', 1700);
        const el = $('#st-' + e.teamId); if (el) { const tag = el.querySelector('.bidtag'); tag.textContent = fmt(e.amount); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop', 'hot'); setTimeout(() => el.classList.remove('hot'), 1300); this.beam(el); }
        this.ticker.unshift(`<span style="border:1px solid ${T.primary}">${e.teamId} ${fmt(e.amount)}${e.auto ? ' (auto)' : ''}</span>`); this.ticker = this.ticker.slice(0, 8); this.drawTicker();
        if (s.me.teamId && e.teamId !== s.me.teamId && e.prev === s.me.teamId) { toast(`${T.name} outbid you - ${fmt(e.amount)}`, 'warn'); }
        TEAMS.forEach((t, i) => { if (t.id !== e.teamId && t.id !== e.prev && !s.lot.passed.includes(t.id) && Math.random() < .3) setTimeout(() => this.setAnim(t.id, 'think', 1000), 200 + i * 90); });
        this.say(`${fmt(e.amount)} to ${T.name}`); Sound.speak(`${spoken(e.amount)}, ${T.name}.`, 'bid');
        if (e.amount >= 1000) Sound.fx.cheer();
      }
      else if (e.e === 'rtm') { Sound.fx.bell(); this.say(`${e.teamId} may use Right to Match!`); Sound.speak(`Right to match. ${TM[e.teamId].name} can match the bid.`, 'going'); }
      else if (e.e === 'pass') { Sound.fx.pass(); }
      else if (e.e === 'autoskip') toast(`⏭ ${e.n} player${e.n === 1 ? '' : 's'} skipped straight to unsold${e.os ? ' (overseas slots are full)' : ''}`, 'warn');
      else if (e.e === 'pressure') toast('⏱️ Final lots - the clock is faster now!', 'warn');
      else if (e.e === 'bluff') { if (e.teamId === s.me.teamId) toast('🎭 Bluff on: rivals see you as out for a few seconds', 'warn'); else this.setAnim(e.teamId, 'out', e.ms || 4000); }
      else if (e.e === 'fast') { toast('All friends passed - the AI franchises settle this lot instantly', 'warn'); }
      else if (e.e === 'going') { const w = e.n === 1 ? 'Going once' : 'Going twice'; this.say(w + '!'); Sound.fx.tick(); Sound.speak(`${spoken(e.amount)}, ${TM[e.teamId].name}. ${w}.`, 'going'); }
      else if (e.e === 'final') { Sound.fx.final(); }
      else if (e.e === 'sold') {
        const a = $('#auct'); a.classList.remove('hit'); void a.offsetWidth; a.classList.add('hit'); Sound.fx.hammer(); Sound.fx.sold(e.big);
        const f = $('#flash'); f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
        this.setAnim(e.teamId, 'celebrate', e.big ? 6000 : 4300); e.losers.forEach((id, i) => setTimeout(() => this.setAnim(id, 'sad', 2800), 400 + i * 150)); setTimeout(() => Sound.fx.celebrate(), 600);
        this.say(`SOLD! ${T.name} for ${fmt(e.price)}`); Sound.speak(`Sold! To ${T.name}, for ${spoken(e.price)}.`, 'sold');
        this.ticker.unshift(`<span style="background:${T.primary};color:${T.ink}">SOLD ${p.name} → ${e.teamId} ${fmt(e.price)}</span>`); this.drawTicker();
        if (e.teamId === s.me.teamId) toast(`You signed ${p.name} for ${fmt(e.price)}! 🎉`);
      }
      else if (e.e === 'unsold') { Sound.fx.hammer(); Sound.fx.unsold(); this.say('UNSOLD'); Sound.speak('Unsold.'); }
      else if (e.e === 'round2') { toast(`Accelerated round: ${e.n} unsold players return`, 'warn'); Sound.speak('Accelerated round. Unsold players return to the floor.'); }
      else if (e.e === 'pause') toast('Auction paused by host', 'warn'); else if (e.e === 'resume') toast('Auction resumed');
    }
  },
  say(t) { const e = $('#say'); if (!e) return; e.textContent = t; const a = $('#auct'); a.classList.add('talk'); clearTimeout(this._tk); this._tk = setTimeout(() => a.classList.remove('talk'), 900); },
  drawTicker() { const e = $('#ticker'); if (e) e.innerHTML = this.ticker.join(''); },
  beam(from) {
    const hall = $('#hall').getBoundingClientRect(), a = from.getBoundingClientRect(), b = $('#led').getBoundingClientRect(); if (!hall.width) return;
    const x1 = a.left + a.width / 2 - hall.left, y1 = a.top + a.height / 2 - hall.top, x2 = b.left + b.width / 2 - hall.left, y2 = b.top + b.height / 2 - hall.top;
    const d = document.createElement('div'); d.className = 'beam'; d.style.cssText = `left:${x1}px;top:${y1}px;width:${Math.hypot(x2 - x1, y2 - y1)}px;transform:rotate(${Math.atan2(y2 - y1, x2 - x1)}rad);--p:${from.style.getPropertyValue('--p')}`;
    $('#hall').appendChild(d); setTimeout(() => d.remove(), 950);
  },

  bidbar() {
    const s = App.s, st = this.bidStatus(), T = s.teams.find(t => t.id === s.me.teamId), b = $('#bidBtn'), l = s.lot;
    b.disabled = !st.can; b.innerHTML = st.can ? `BID ${fmt(st.amount)}<small>${T.id} · purse ${fmt(T.purse)}</small>` : `${st.why}`;
    $('#passBtn').disabled = !T || s.phase !== 'bidding' || s.paused || l.bidder === T.id || l.passed.includes(T.id);
    $('#autoBtn').style.display = T ? '' : 'none'; { const bb = $('#bluffBtn'); bb.style.display = T ? '' : 'none'; if (T) { bb.disabled = s.phase !== 'bidding' || s.paused || (T.bluffs || 0) >= 3; bb.textContent = `🎭 Bluff (${3 - (T.bluffs || 0)})`; } } $('#passBtn').style.display = T ? '' : 'none'; $('#autoBtn').textContent = T && T.autoMax ? `Auto ≤ ${fmt(T.autoMax)}` : 'Auto-bid';
    if (T) { const stt = teamStats(T), R = s.rules, must = Math.max(0, R.minSquad - stt.n); $('#myline').innerHTML = `<b style="color:${TM[T.id].primary}">${TM[T.id].name}</b> · squad ${stt.n}/${R.maxSquad} (min ${R.minSquad}) · overseas ${stt.os}/${R.maxOverseas}${T.rtm ? ` · 🃏 RTM ×${T.rtm}` : ''} · max bid now <b>${fmt(Math.max(0, T.maxBid))}</b>${must > 0 && T.maxBid < T.purse ? ` <span class="chip warn">Reserving ${fmt(T.purse - T.maxBid)} for ${must - 1} mandatory slot(s)</span>` : ''}`; } else $('#myline').textContent = 'You are spectating this auction.';
  },

  // ----------------------------------------------------------- side panels
  panel() {
    const s = App.s; $$('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === this.tab));
    const pane = $('#pane'); if (!pane) return;
    // inputs must keep focus: skip rebuild for tabs with controls when the user is typing
    if (pane.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) { if (this.tab === 'pool') this.poolList(); return; }
    const key = this.tab + ':' + s.sales.length + ':' + s.unsold.length + ':' + s.lot.bidder + ':' + s.lot.current + ':' + s.phase + ':' + (this.viewTeam || '') + ':' + s.progress.idx + ':' + s.progress.total + ':' + s.teams.map(t => t.purse + ':' + t.score.rating).join();
    if (key === this.paneKey && this.tab !== 'snd') return; this.paneKey = key;
    ({ team: () => this.tabTeam(pane), squads: () => { pane.innerHTML = Squads.html(); }, xi: () => this.tabXI(pane), next: () => this.tabNext(pane), board: () => this.tabBoard(pane), hist: () => this.tabHist(pane), pool: () => this.tabPool(pane), rules: () => { pane.innerHTML = Rules.html(s.rules, s.season, null); }, snd: () => this.tabSnd(pane) })[this.tab]();
  },
  tabTeam(pane) {
    const s = App.s, id = this.viewTeam || s.me.teamId || 'CSK', t = s.teams.find(x => x.id === id), T = TM[id], R = s.rules, st = teamStats(t);
    const must = Math.max(0, R.minSquad - st.n);
    pane.innerHTML = `<div class="row sp"><div class="row">${Art.logo(T, 40)}<h3 style="font-size:16px">${esc(T.name)}</h3></div><select id="vt" style="width:auto">${TEAMS.filter(x => s.teams.find(q => q.id === x.id).active !== false).map(x => `<option value="${x.id}" ${x.id === id ? 'selected' : ''}>${x.id}</option>`).join('')}</select></div>
    <div class="mut" style="font-size:12px;margin:4px 0">${t.memberId ? 'Owner: ' + esc((s.members.find(m => m.id === t.memberId) || {}).name || '') : 'AI owner · ' + (PERSONA[t.persona] || '')}</div>
    <div class="card" style="padding:10px;margin:8px 0"><b>${T.id}</b> Budget: ${fmt(R.purse)} · Spent: ${fmt(st.spent)} · Remaining: <b class="gold">${fmt(t.purse)}</b> · Players: ${st.n}/${R.maxSquad} · Overseas: ${st.os}/${R.maxOverseas}
      <div class="bigbar" style="margin-top:8px;--p:${T.primary};--s:${T.secondary}"><i style="width:${t.purse / R.purse * 100}%"></i></div></div>
    ${must > 0 ? `<div class="disclaimer">Needs ${must} more to reach the minimum squad of ${R.minSquad}. Max single bid is limited to ${fmt(Math.max(0, t.maxBid))}.</div>` : ''}
    ${(() => { const N = this.needs(id); return `<div class="card" style="padding:10px;margin:8px 0;border-color:var(--gold)"><b>💡 Balance suggestions</b>${N.tips.map(x => `<div style="font-size:13px;margin-top:3px">• ${esc(x)}</div>`).join('')}</div>`; })()}
    <div class="stat"><div><b>${st.n}</b><span>Players</span></div><div><b>${st.n - st.os} / ${st.os}</b><span>Indian / Overseas</span></div><div><b>${Math.max(0, R.maxSquad - st.n)}</b><span>Slots left</span></div><div><b>${st.n ? fmt(st.avg) : '-'}</b><span>Avg price</span></div><div><b>${st.top ? fmt(st.top.price) : '-'}</b><span>Top signing</span></div><div><b>${st.strength}</b><span>Strength</span></div></div>
    <div class="rolebar">${Object.entries(st.c).map(([r, n]) => `<i style="flex:${n || 0.001};background:${ROLE_COL[r]}" title="${ROLE[r]} ${n}"></i>`).join('')}</div>
    <div class="mut" style="font-size:12px">${Object.entries(st.c).map(([r, n]) => `<span style="color:${ROLE_COL[r]}">●</span> ${ROLE[r]} ${n}`).join(' &nbsp; ')}</div>
    <div style="margin-top:10px">${st.sq.length ? st.sq.slice().sort((a, b) => b.price - a.price).map(x => `<div class="pcard"><span style="color:${ROLE_COL[x.p.role]}">●</span><div class="grow"><b>${esc(x.p.name)}</b> <span class="mut">${x.p.flag || ''} ${esc(x.p.cc)}</span></div><b class="gold">${fmt(x.price)}</b></div>`).join('') : '<div class="mut">No signings yet.</div>'}</div>`;
    $('#vt').onchange = (e) => { this.viewTeam = e.target.value; this.paneKey = ''; this.panel(); };
  },
  // What does this franchise still need? (works for 4-5 player squads and full 18-25 squads)
  needs(teamId) {
    const s = App.s, R = s.rules, t = s.teams.find(x => x.id === teamId), st = teamStats(t), sq = st.sq.map(x => x.p), tips = [], want = [];
    const slotsLeft = Math.max(0, R.maxSquad - st.n), must = Math.max(0, R.minSquad - st.n);
    const cnt = { WK: sq.filter(p => p.role === 'WK').length, BAT: sq.filter(p => p.role === 'BAT').length, AR: sq.filter(p => p.role === 'AR').length, pace: sq.filter(p => p.role === 'BOWL' && /F|M/.test(p.bowling || '')).length, spin: sq.filter(p => p.role === 'BOWL' && !/F|M/.test(p.bowling || '')).length, BOWL: sq.filter(p => p.role === 'BOWL').length };
    if (R.maxSquad <= 8) {
      if (!cnt.BAT && !cnt.WK) { tips.push('No top-order batter yet - get a batter or keeper.'); want.push('BAT', 'WK'); }
      if (!cnt.WK) { tips.push('No wicketkeeper in the squad.'); want.push('WK'); }
      if (!cnt.AR) { tips.push('An all-rounder adds balance with bat and ball.'); want.push('AR'); }
      if (cnt.BOWL + cnt.AR < 2) { tips.push('You need at least two bowling options.'); want.push('BOWL'); }
      if (!cnt.pace) { tips.push('No pace bowler for the powerplay and death overs.'); want.push('PACE'); }
      if (!cnt.spin) { tips.push('A spinner would control the middle overs.'); want.push('SPIN'); }
    } else {
      const share = { BAT: .3, BOWL: .33, AR: .25, WK: .12 }; for (const r of Object.keys(share)) { const target = Math.ceil(R.minSquad * share[r]), have = r === 'BOWL' ? cnt.BOWL : r === 'AR' ? cnt.AR : r === 'WK' ? cnt.WK : cnt.BAT; if (have < target) { tips.push(`Need ${target - have} more ${ROLE[r].toLowerCase()}${target - have > 1 ? 's' : ''} (target ${target}).`); want.push(r); } }
      if (!cnt.pace) { tips.push('No pace bowler yet.'); want.push('PACE'); } if (!cnt.spin) { tips.push('No spinner yet.'); want.push('SPIN'); }
    }
    const osLeft = R.maxOverseas - st.os; if (osLeft <= 1 && slotsLeft > 1) tips.push(`Only ${osLeft} overseas slot${osLeft === 1 ? '' : 's'} left - spend it on a star.`);
    const perSlot = slotsLeft ? Math.max(0, t.purse - Math.max(0, must - 1) * R.minBase) / Math.max(1, slotsLeft) : 0;
    if (slotsLeft) tips.push(`Budget: about ${fmt(Math.round(perSlot))} per remaining slot (${slotsLeft} slot${slotsLeft === 1 ? '' : 's'}, ${fmt(t.purse)} left).`);
    if (!tips.length) tips.push('Squad looks balanced. Spend smart - look for bargains.');
    return { tips, want: [...new Set(want)], perSlot, slotsLeft };
  },
  fits(p, want) { const pace = p.role === 'BOWL' && /F|M/.test(p.bowling || ''), spin = p.role === 'BOWL' && !pace; const hit = []; if (want.includes(p.role)) hit.push(ROLE[p.role]); if (want.includes('PACE') && (pace || (p.role === 'AR' && /F|M/.test(p.bowling || '')))) hit.push('pace'); if (want.includes('SPIN') && (spin || (p.role === 'AR' && p.bowling && !/F|M/.test(p.bowling)))) hit.push('spin'); return hit; },
  // Projected playing XI in batting order: squad bought so far, completed with each franchise's own IPL 2025 players.
  onXis(m) { this.xiData = m.data; this.xiSales = m.sales; this.xiPending = false; this.paneKey = ''; if (App.view === 'auction' && this.tab === 'xi') this.panel(); },
  slotName(i) { return i < 2 ? 'Opener' : i < 4 ? 'Top order' : i < 6 ? 'Middle order' : i === 6 ? 'Finisher' : i < 9 ? 'Lower order' : 'Tail'; },
  tabXI(pane) {
    const s = App.s; if (!this.xiData || this.xiSales !== s.sales.length) { if (!this.xiPending) { this.xiPending = true; App.send({ t: 'xis' }); } if (!this.xiData) { pane.innerHTML = '<div class="mut">Building the playing XIs…</div>'; return; } }
    const act = s.teams.filter(t => t.active !== false), id = this.xiTeam && this.xiData[this.xiTeam] ? this.xiTeam : (s.me.teamId && this.xiData[s.me.teamId] ? s.me.teamId : act[0].id), L = this.xiData[id]; this.xiTeam = id; if (!L) { pane.innerHTML = '<div class="mut">No XI yet.</div>'; return; }
    const T = TM[id], t = s.teams.find(x => x.id === id), auc = L.xi.filter(p => !p.support).length, os = L.xi.filter(p => p.overseas).length, bowl = L.xi.filter(p => p.canBowl).length, wk = L.xi.some(p => p.role === 'WK');
    const warn = []; if (!wk) warn.push('No wicketkeeper'); if (bowl < 5) warn.push('Only ' + bowl + ' bowling options'); if (os > 4) warn.push('More than 4 overseas in the XI'); if (auc < 2) warn.push('Few auction signings so far');
    pane.innerHTML = `<div class="row sp"><div class="row">${Art.logo(T, 34)}<div><b>${esc(T.name)}</b><div class="mut" style="font-size:12px">${t && t.memberId ? esc((s.members.find(m => m.id === t.memberId) || {}).name || '') : 'AI'} · XI strength ${L.strength}</div></div></div><select id="xiSel" style="width:auto">${act.map(x => '<option value="' + x.id + '" ' + (x.id === id ? 'selected' : '') + '>' + x.id + (x.id === s.me.teamId ? ' (you)' : '') + '</option>').join('')}</select></div>
      <div class="row wrap" style="margin:8px 0"><span class="chip good">★ ${auc} auction</span><span class="chip">${L.xi.length - auc} from IPL 2025 squad</span><span class="chip ${os > 4 ? 'bad' : ''}">✈ ${os}/4 overseas</span><span class="chip ${bowl < 5 ? 'warn' : 'good'}">${bowl} bowlers</span><span class="chip ${wk ? 'good' : 'bad'}">keeper ${wk ? '✓' : '✗'}</span></div>
      ${warn.length ? '<div class="disclaimer" style="margin-bottom:8px">' + warn.map(esc).join(' · ') + '</div>' : ''}
      ${L.xi.map((p, i) => `<div class="pcard" style="align-items:center"><span class="chip" style="min-width:26px;text-align:center">${i + 1}</span><span style="color:${ROLE_COL[p.role]}">●</span><div class="grow"><b>${esc(p.name)}</b>${p.pid === L.captain ? ' <span class="gold" title="Captain">(c)</span>' : ''} <span class="mut" style="font-size:11.5px">${ROLE[p.role]} · ${esc(p.cc)}${p.overseas ? ' ✈' : ''}${p.canBowl ? ' · ' + (p.pace ? 'pace' : p.spin ? 'spin' : 'bowls') : ''}</span></div><div style="text-align:right;font-size:11.5px"><div class="mut">${this.slotName(i)}</div>${p.support ? '<span class="mut">2025 squad</span>' : '<b class="gold">★ auction</b>'}</div></div>`).join('')}
      <div class="mut" style="font-size:11.5px;margin-top:6px">Batting order follows each player's usual slot. It updates as squads change; your game plan after the auction can override it.</div>`;
    $('#xiSel').onchange = (ev) => { this.xiTeam = ev.target.value; this.paneKey = ''; this.panel(); };
  },
  skipSel: new Set(),
  // Host only: tick any upcoming players and drop them from the auction in one tap (no waiting).
  tabSkip(pane) {
    const s = App.s, q = s.queue || [], by = (id) => App.byId[id], sel = this.skipSel; for (const id of [...sel]) if (!q.includes(id)) sel.delete(id);
    const kinds = [['all', 'All'], ['os', '✈ Overseas'], ['BAT', 'Batters'], ['BOWL', 'Bowlers'], ['AR', 'All-rounders'], ['WK', 'Keepers'], ['cap', 'Uncapped'], ['none', 'Clear']];
    pane.innerHTML = `<h3 style="font-size:15px">⏭ Skip players <span class="chip warn">HOST</span></h3><div class="mut" style="font-size:12px;margin:2px 0 6px">Tick the players nobody wants and skip them all at once - they go straight to unsold, no bidding, no waiting.</div>
      <div class="skipbar"><div class="row wrap" style="gap:4px">${kinds.map(([k, n]) => `<button class="btn sm" data-ksel="${k}">${n}</button>`).join('')}</div><button class="btn red" id="skipGo" style="width:100%;margin-top:6px"></button></div>
      ${q.map((id, i) => { const p = id && by(id); if (!p) return `<div class="hist" style="opacity:.5"><span class="mut">${s.progress.idx + 1 + i}</span><span class="grow"><b>🎭 Mystery player</b> <span class="mut">can't be skipped</span></span></div>`; return `<label class="hist skrow"><input type="checkbox" data-sk="${id}" ${sel.has(id) ? 'checked' : ''} style="width:auto"><span class="mut">${s.progress.idx + 1 + i}</span><span class="grow"><b>${esc(p.name)}</b> <span style="color:${ROLE_COL[p.role]}">${ROLE[p.role]}</span> <span class="mut">${esc(p.cc)}${p.overseas ? ' ✈' : ''}${p.capped ? '' : ' · uncapped'}</span></span><span class="mut">${fmt(p.base)}</span></label>`; }).join('') || '<div class="mut">No more players in the queue.</div>'}`;
    const upd = () => { const b = $('#skipGo'); if (b) { b.textContent = sel.size ? `⏭ Skip ${sel.size} selected player${sel.size === 1 ? '' : 's'}` : 'Tick players to skip them'; b.disabled = !sel.size; } };
    $$('[data-sk]', pane).forEach(c => c.onchange = () => { c.checked ? sel.add(c.dataset.sk) : sel.delete(c.dataset.sk); upd(); });
    $$('[data-ksel]', pane).forEach(b => b.onclick = () => { const k = b.dataset.ksel; sel.clear(); if (k !== 'none') q.forEach(id => { const p = id && by(id); if (p && (k === 'all' || (k === 'os' && p.overseas) || (k === 'cap' && !p.capped) || p.role === k)) sel.add(id); }); this.paneKey = ''; this.panel(); });
    $('#skipGo').onclick = () => { if (!sel.size) return; if (sel.size > 10 && !confirm(`Skip ${sel.size} players without bidding?`)) return; App.send({ t: 'skipPlayers', pids: [...sel] }); sel.clear(); this.paneKey = ''; };
    upd();
  },
  tabNext(pane) {
    if (App.s.me.isHost && App.s.queue) return this.tabSkip(pane);
    const s = App.s, me = s.teams.find(x => x.id === s.me.teamId), N = me ? this.needs(me.id) : { want: [], tips: [] };
    const cur = s.lot && App.byId[s.lot.pid];
    pane.innerHTML = `<h3 style="font-size:15px">⏭ Up next (${s.upcoming.length} of ${Math.max(0, s.progress.total - s.progress.idx)} to go)</h3>${me ? '<div class="mut" style="font-size:12px;margin-bottom:6px">★ = fills a gap in your squad: ' + (N.want.length ? N.want.join(', ') : 'nothing urgent') + '</div>' : ''}
      ${cur ? '<div class="hist"><b class="gold">NOW</b><span class="grow"><b>' + esc(cur.name) + '</b> <span class="mut">' + ROLE[cur.role] + ' · ' + esc(cur.cc) + '</span></span><span class="mut">' + fmt(s.lot.base) + '</span></div>' : ''}
      ${s.upcoming.map((id, i) => { const p = App.byId[id]; if (!p) return '<div class="hist"><span class="mut">' + (s.progress.idx + 1 + i) + '</span><span class="grow"><b>🎭 Mystery player</b> <span class="mut">revealed at the hammer</span></span></div>'; const hit = me ? this.fits(p, N.want) : []; return '<div class="hist"><span class="mut">' + (s.progress.idx + 1 + i) + '</span><span class="grow"><b>' + esc(p.name) + '</b> <span style="color:' + ROLE_COL[p.role] + '">' + ROLE[p.role] + '</span> <span class="mut">' + esc(p.cc) + (p.overseas ? ' ✈' : '') + '</span>' + (hit.length ? ' <span class="chip good">★ ' + hit.join('/') + '</span>' : '') + '</span><span class="mut">' + fmt(p.base) + '</span></div>'; }).join('') || '<div class="mut">No more lots - this is the last one.</div>'}`;
  },
  tabBoard(pane) {
    const s = App.s, nm = (t) => (s.members.find(m => m.id === t.memberId) || {}).name || '';
    const ranked = s.teams.filter(t => t.active !== false).map(t => ({ t, st: teamStats(t) })).sort((a, b) => b.t.score.rating - a.t.score.rating || b.t.purse - a.t.purse);
    const rows = (list, withName) => list.map(({ t, st }, i) => { const T = TM[t.id], pos = ranked.findIndex(x => x.t.id === t.id) + 1; const medal = ['🥇', '🥈', '🥉'][i] || (i + 1) + '.'; return `<tr style="${t.id === s.me.teamId ? 'background:#f5c54218' : ''}"><td style="font-size:15px">${withName ? medal : pos}</td><td><span class="row">${Art.logo(T, 22)}<b>${t.id}</b>${withName ? ' · ' + esc(nm(t)) : ''}</span><div class="mut" style="font-size:10.5px">Top: ${st.top ? esc(st.top.p.name) + ' ' + fmt(st.top.price) : '-'} · B${st.c.BAT} Bo${st.c.BOWL} AR${st.c.AR} WK${st.c.WK}</div></td><td class="r"><b class="gold" style="font-size:16px">${t.score.rating}</b><div class="mut" style="font-size:10px">S${t.score.strength} · B${t.score.balance}</div></td><td class="r">${st.n}/${s.rules.maxSquad}<div class="mut" style="font-size:10.5px">${fmt(t.purse)} left</div></td></tr>`; }).join('');
    const humans = ranked.filter(x => x.t.memberId), ai = ranked.filter(x => !x.t.memberId);
    const lead = humans[0];
    pane.innerHTML = `<h3 style="font-size:15px">🏆 Friends leaderboard</h3>
    ${lead && lead.t.score.rating > 0 ? `<div class="card" style="padding:8px 10px;margin:6px 0;border-color:${TM[lead.t.id].primary}">Leading: <b>${esc(nm(lead.t))}</b> (${lead.t.id}) with rating <b class="gold">${lead.t.score.rating}</b></div>` : '<div class="mut" style="margin:6px 0">Buy players to get on the board.</div>'}
    <table class="tbl"><tr><th>#</th><th>Friend / team</th><th class="r">Rating</th><th class="r">Squad</th></tr>${rows(humans, true) || '<tr><td colspan=4 class="mut">No human teams</td></tr>'}</table>
    <div class="mut" style="font-size:11.5px;margin:6px 0">Rating = 72% squad strength (best players, game market scores) + 28% balance (batters, keeper, all-rounder, pace &amp; spin). Unofficial game rating - ties go to the bigger remaining purse.</div>
    <h3 style="font-size:14px;margin:14px 0 4px">All franchises (incl. AI)</h3><table class="tbl">${rows(ranked, false)}</table>
    <h3 style="font-size:14px;margin:14px 0 4px">Biggest purchases</h3>${s.sales.slice().sort((a, b) => b.price - a.price).slice(0, 5).map(x => `<div class="hist"><b class="gold">${fmt(x.price)}</b><span class="grow">${esc(App.byId[x.pid].name)}</span><span class="chip" style="background:${TM[x.teamId].primary};color:${TM[x.teamId].ink}">${x.teamId}</span></div>`).join('') || '<div class="mut">None yet.</div>'}
    <h3 style="font-size:14px;margin:14px 0 4px">Biggest bidding wars</h3>${s.wars.map(w => `<div class="hist"><b>${w.bids} bids</b><span class="grow">${esc(App.byId[w.pid].name)} <span class="mut">${w.teams.join(' vs ')}</span></span><b class="gold">${fmt(w.price)}</b></div>`).join('') || '<div class="mut">None yet.</div>'}`;
  },
  tabHist(pane) {
    const s = App.s;
    pane.innerHTML = `<div class="row wrap"><button class="btn sm" id="dlSales">⬇ Sales CSV</button><button class="btn sm" id="dlBids">⬇ All bids CSV</button></div>
    <h3 style="font-size:14px;margin:10px 0 2px">Sold (${s.sales.length})</h3>${s.sales.slice().reverse().map(x => `<div class="hist"><span class="mut">#${x.lot}</span><span class="grow"><b>${esc(App.byId[x.pid].name)}</b><div class="mut" style="font-size:11px">${x.bids} bids · base ${fmt(x.base)}${x.round === 2 ? ' · round 2' : ''}</div></span><b class="gold">${fmt(x.price)}</b><span class="chip" style="background:${TM[x.teamId].primary};color:${TM[x.teamId].ink}">${x.teamId}</span></div>`).join('') || '<div class="mut">Nothing sold yet.</div>'}
    <h3 style="font-size:14px;margin:12px 0 2px">Unsold (${s.unsold.length})</h3>${s.unsold.map(id => `<div class="hist"><span class="grow">${esc(App.byId[id].name)}</span><span class="mut">${fmt(App.byId[id].base)}</span></div>`).join('') || '<div class="mut">None.</div>'}`;
    $('#dlSales').onclick = () => exportSales(); $('#dlBids').onclick = () => { App.history = null; Hall.onHistory = () => exportBids(); App.send({ t: 'history' }); };
  },
  tabPool(pane) {
    pane.innerHTML = `<div class="filters"><input id="pq" placeholder="Search…" value="${esc(this.pf.q)}"><select id="pr"><option value="">Role</option>${Object.entries(ROLE).map(([k, v]) => `<option value="${k}" ${this.pf.r === k ? 'selected' : ''}>${v}</option>`).join('')}</select><select id="pn"><option value="">All</option><option value="in" ${this.pf.n === 'in' ? 'selected' : ''}>Indian</option><option value="os" ${this.pf.n === 'os' ? 'selected' : ''}>Overseas</option></select><select id="ps"><option value="">Status</option><option value="up" ${this.pf.s === 'up' ? 'selected' : ''}>Upcoming</option><option value="sold" ${this.pf.s === 'sold' ? 'selected' : ''}>Sold</option><option value="un" ${this.pf.s === 'un' ? 'selected' : ''}>Unsold</option></select></div><div id="plist"></div>`;
    ['pq', 'pr', 'pn', 'ps'].forEach(i => $('#' + i).oninput = () => { this.pf = { q: $('#pq').value, r: $('#pr').value, n: $('#pn').value, s: $('#ps').value }; this.poolList(); }); this.poolList();
  },
  pf: { q: '', r: '', n: '', s: '' },
  poolList() {
    const s = App.s, f = this.pf, sold = Object.fromEntries(s.sales.map(x => [x.pid, x])), un = new Set(s.unsold), el = $('#plist'); if (!el) return;
    const rows = App.catalog.filter(p => (!f.q || p.name.toLowerCase().includes(f.q.toLowerCase())) && (!f.r || p.role === f.r) && (!f.n || (f.n === 'os') === p.overseas) && (!f.s || (f.s === 'sold' ? sold[p.id] : f.s === 'un' ? un.has(p.id) : (!sold[p.id] && !un.has(p.id)))));
    el.innerHTML = rows.slice(0, 120).map(p => `<div class="pcard"><span style="color:${ROLE_COL[p.role]}">●</span><div class="grow"><b>${esc(p.name)}</b> <span class="mut">${p.flag || ''} ${esc(p.cc)} · ${ROLE[p.role]}</span></div>${sold[p.id] ? `<span class="chip" style="background:${TM[sold[p.id].teamId].primary};color:${TM[sold[p.id].teamId].ink}">${sold[p.id].teamId} ${fmt(sold[p.id].price)}</span>` : un.has(p.id) ? '<span class="chip bad">Unsold</span>' : `<span class="mut">${fmt(p.base)}</span>`}</div>`).join('') + `<div class="mut" style="margin-top:6px">${rows.length} players</div>`;
  },
  tabSnd(pane) {
    const v = Sound.vol;
    pane.innerHTML = `<h3 style="font-size:14px">Sound &amp; atmosphere</h3><label class="row" style="margin:8px 0"><input type="checkbox" id="cE" style="width:auto" ${Sound.enabled ? 'checked' : ''}> Sound effects on</label><label class="row" style="margin:8px 0"><input type="checkbox" id="cM" style="width:auto" ${Sound.music ? 'checked' : ''}> Background music</label><label class="row" style="margin:8px 0"><input type="checkbox" id="cV" style="width:auto" ${Sound.voice ? 'checked' : ''}> Auctioneer voice (browser speech)</label>
    ${[['master', 'Master'], ['sfx', 'Effects'], ['music', 'Music'], ['crowd', 'Crowd'], ['voice', 'Voice']].map(([k, n]) => `<div class="volrow"><span>${n}</span><input type="range" min="0" max="1" step="0.05" value="${v[k]}" data-v="${k}"></div>`).join('')}<button class="btn sm" id="tSnd">Test hammer</button><p class="mut" style="font-size:12px">All sounds are generated live in your browser.</p>`;
    $('#cE').onchange = (e) => { Sound.setEnabled(e.target.checked); this.snd(); }; $('#cM').onchange = (e) => { Sound.setMusic(e.target.checked); this.snd(); }; $('#cV').onchange = (e) => Sound.setVoice(e.target.checked);
    $$('[data-v]').forEach(i => i.oninput = () => Sound.setVol(i.dataset.v, +i.value)); $('#tSnd').onclick = () => { Sound.init(); Sound.fx.hammer(); Sound.fx.sold(false); };
  },
};
function exportSales() {
  const s = App.s, rows = [['Lot', 'Round', 'Player', 'Country', 'Role', 'Team', 'Base (lakh)', 'Sold price (lakh)', 'Bids', 'Status']];
  s.sales.forEach(x => { const p = App.byId[x.pid]; rows.push([x.lot, x.round, p.name, p.country, ROLE[p.role], TM[x.teamId].name, x.base, x.price, x.bids, 'SOLD']); });
  s.unsold.forEach(id => { const p = App.byId[id]; rows.push(['', '', p.name, p.country, ROLE[p.role], '', p.base, '', 0, 'UNSOLD']); });
  rows.push([]); rows.push(['Team', 'Players', 'Spent (lakh)', 'Remaining purse (lakh)']); s.teams.forEach(t => rows.push([TM[t.id].name, t.squad.length, t.squad.reduce((a, x) => a + x.price, 0), t.purse]));
  download(`ipl-auction-${s.code}-results.csv`, rows);
}
function exportBids() {
  const rows = [['Lot', 'Round', 'Player', 'Team', 'Bid (lakh)', 'Time']]; (App.history || []).forEach(b => rows.push([b.lot, b.round, (App.byId[b.pid] || {}).name, TM[b.teamId].name, b.amount, new Date(b.t).toISOString()]));
  download(`ipl-auction-${App.s.code}-all-bids.csv`, rows);
}

// ====================================================================== RESULTS
const Results = {
  i: 0, auto: true, timer: null,
  build(root) {
    root.innerHTML = `<div class="results"><div class="row sp wrap"><div><h1 style="font-size:clamp(26px,5vw,44px)" class="gold">AUCTION COMPLETE</h1><div class="mut" id="rSub"></div></div><div class="row wrap"><button class="btn" id="rCsv">⬇ Results CSV</button><button class="btn" id="rBids">⬇ All bids CSV</button><button class="btn" id="rPdf">🖨 Save as PDF</button><button class="btn gold" id="rTour">🏏 Play the IPL season</button><button class="btn" id="rTourLive">📺 Live season</button><button class="btn gold" id="rManual" title="The friends play every match themselves, ball by ball">🎮 Play matches by hand</button><button class="btn" id="rShare">📤 Share my squad</button><button class="btn red" id="rLobby" style="display:none">Next season (keeps progress)</button><button class="btn" id="rLeave">Leave</button></div></div>
    <div id="rShow" style="margin-top:14px"></div><div class="row wrap" style="margin:10px 0;justify-content:center"><button class="btn sm" id="rPrev">◀ Prev</button><button class="btn sm" id="rAuto">⏸ Auto-play</button><button class="btn sm" id="rNext">Next ▶</button></div>
    <div id="rFriends"></div><div id="rTourBanner"></div><div id="rExtras"></div><div id="rSquads"></div><h2 style="margin:18px 0 8px">Awards</h2><div class="awards" id="rAwards"></div><h2 style="margin:18px 0 8px">All ten franchises</h2><div class="rank" id="rRank"></div></div>`;
    $('#rCsv').onclick = exportSales; $('#rBids').onclick = () => { Hall.onHistory = () => exportBids(); App.send({ t: 'history' }); }; $('#rPdf').onclick = () => window.print();
    $('#rLeave').onclick = () => App.send({ t: 'leave' }); $('#rLobby').onclick = () => { if (confirm('Start the next season? You return to the lobby; player progression carries over.')) App.send({ t: 'restart' }); };
    $('#rPrev').onclick = () => { this.auto = false; this.go(this.i - 1); }; $('#rNext').onclick = () => { this.auto = false; this.go(this.i + 1); };
    $('#rAuto').onclick = () => { this.auto = !this.auto; $('#rAuto').textContent = this.auto ? '⏸ Auto-play' : '▶ Auto-play'; };
    this.i = 0; this.auto = true; clearInterval(this.timer); this.timer = setInterval(() => { if (this.auto && App.view === 'results') this.go(this.i + 1); }, 7500);
    Sound.fx.cheer(); Sound.fx.sold(true);
    this.order = null; this.shown = '';
  },
  update() {
    const s = App.s, R = s.results; if (!R) return;
    $('#rLobby').style.display = s.me.isHost ? '' : 'none';
    { const sq = $('#rSquads'), html = '<h2 style="margin:18px 0 8px">👀 All squads</h2><div class="mgrid">' + Squads.html() + '</div>'; if (sq && sq.dataset.h !== html) { sq.dataset.h = html; sq.innerHTML = html; } }
    if (typeof Extras !== 'undefined') Extras.render();
    const tb = $('#rTour'); tb.textContent = s.hasTournament ? '🏏 Open the season (tournament)' : s.me.isHost ? '🏏 Play the IPL season' : '🏏 Waiting for host to start the season'; tb.disabled = !s.hasTournament && !s.me.isHost;
    { const rm = $('#rManual'); if (rm) { rm.style.display = !s.hasTournament && !s.manual && s.me.isHost ? '' : 'none'; rm.onclick = () => { if (confirm('Play every match yourselves, ball by ball? You choose each shot and each delivery. Needs a friend on every franchise (no AI teams).')) App.send({ t: 'manualStart' }); }; } }
    const tl = $('#rTourLive'); tl.style.display = !s.hasTournament && s.me.isHost ? '' : 'none'; tl.onclick = () => { App.wantTourney = true; App.send({ t: 'tournament', mode: 'live' }); toast('Starting the live season…'); };
    const sh = $('#rShare'); sh.style.display = s.me.teamId ? '' : 'none'; sh.onclick = () => Share.squad();
    tb.onclick = () => { if (s.hasTournament) { App.showTourney = true; if (!App.tour) App.send({ t: 'getTournament' }); App.tour ? render() : (App.wantTourney = true); } else { App.wantTourney = true; App.send({ t: 'tournament' }); toast('Simulating the season…'); } };
    $('#rTourBanner').innerHTML = `<div class="card" style="margin:14px 0;border-color:var(--gold)"><h3>🏏 What happens next?</h3><div class="mut" style="margin-top:4px">Your franchises (friends only) play a season: a league, then playoffs and a Final (2 friends play a first-to-4 series). Each XI is completed with that franchise's own IPL 2025 players. Every match has a scorecard, player of the match and ball-by-ball replay, plus Orange Cap, Purple Cap, MVP, Emerging Player and more. ${s.hasTournament ? '<b>The season has been played - open it!</b>' : (s.me.isHost ? 'Press <b>Play the IPL season</b> above.' : 'The host starts it.')}</div></div>`;
    $('#rSub').textContent = `${s.name} · ${s.sales.length} players sold · ${s.unsold.length} unsold · ${s.season.name}`;
    if (!this.order) this.order = Object.values(R.teams).sort((a, b) => b.rating - a.rating).map(t => t.teamId).reverse();
    const key = JSON.stringify(Object.values(R.teams)[0] || {}) + s.sales.length; if (key !== this.shown) { this.shown = key; this.go(this.i, true); this.awards(R); this.rank(R); this.friends(R); this.list(); }
  },
  go(i, force) {
    const n = this.order.length; i = (i + n) % n; if (i === this.i && !force && $('#rShow').firstChild) return; this.i = i;
    const s = App.s, r = s.results.teams[this.order[i]], T = TM[r.teamId], t = s.teams.find(x => x.id === r.teamId);
    document.body.style.setProperty('--p', T.primary);
    const pn = (x) => x ? esc(App.byId[x.pid].name) + ' · ' + fmt(x.price) : '-';
    const bar = (v) => `<div class="bigbar" style="--p:${T.primary};--s:${T.secondary}"><i style="width:${Math.min(100, v)}%"></i></div>`;
    const rankPos = Object.values(s.results.teams).sort((a, b) => b.rating - a.rating).findIndex(x => x.teamId === r.teamId) + 1;
    $('#rShow').innerHTML = `<div class="showcase" style="${teamVars(T)}"><div class="row wrap sp"><div class="row">${Art.logo(T, 64)}<div><h2>${esc(T.name)}</h2><div class="mut">${t.memberId ? 'Owner: ' + esc((s.members.find(m => m.id === t.memberId) || {}).name || '') : 'AI · ' + (PERSONA[t.persona] || '')} · ranked #${rankPos}</div></div></div><div style="text-align:right"><div class="score">${r.rating}</div><div class="mut" style="font-size:11px">SQUAD RATING (demo scale)</div></div></div>
      <div class="cols" style="grid-template-columns:140px 1fr 1fr;align-items:start;margin-top:10px"><div class="owner" data-state="celebrate" style="height:150px">${Art.owner(T)}</div>
      <div><div class="stat"><div><b>${fmt(r.spent)}</b><span>Spent</span></div><div><b>${fmt(r.remaining)}</b><span>Remaining</span></div><div><b>${r.count}</b><span>Players</span></div></div>
        <div class="mut" style="font-size:12px">⭐ Star signing</div><b>${pn(r.star)}</b><div class="mut" style="font-size:12px;margin-top:6px">💎 Best value</div><b>${r.bestValue ? pn(r.bestValue) + ' <span class="mut">(≈' + fmt(Math.max(0, r.bestValue.saved)) + ' under market)</span>' : '-'}</b><div class="mut" style="font-size:12px;margin-top:6px">Overseas</div><b>${r.overseas}/${s.rules.maxOverseas}</b>
        <div style="margin-top:10px"><div class="row sp"><span>Batting</span><b>${r.batting}</b></div>${bar(r.batting)}<div class="row sp"><span>Bowling</span><b>${r.bowling}</b></div>${bar(r.bowling)}<div class="row sp"><span>All-rounders</span><b>${r.allround}</b></div>${bar(r.allround)}<div class="row sp"><span>Balance score</span><b>${r.balance}</b></div>${bar(r.balance)}</div></div>
      <div style="max-height:360px;overflow:auto">${r.squad.slice().sort((a, b) => b.price - a.price).map(x => { const p = App.byId[x.pid]; return `<div class="pcard"><span style="color:${ROLE_COL[p.role]}">●</span><div class="grow"><b>${esc(p.name)}</b> <span class="mut">${p.flag || ''} ${ROLE[p.role]}</span></div><b class="gold">${fmt(x.price)}</b></div>`; }).join('') || '<div class="mut">No players bought.</div>'}</div></div></div>`;
    if (!force) Sound.fx.celebrate();
  },
  list(f) {
    const s = App.s; if (!$('#rList')) { const d = document.createElement('div'); d.id = 'rList'; d.innerHTML = '<h2 style="margin:18px 0 8px">📋 Full player list after the auction</h2><div class="filters"><input id="lq" placeholder="Search…"><select id="lst"><option value="">Sold + unsold</option><option value="sold">Sold</option><option value="un">Unsold</option></select><select id="ltm"><option value="">All teams</option>' + TEAMS.map(t => '<option value="' + t.id + '">' + t.id + '</option>').join('') + '</select><select id="lr"><option value="">All roles</option>' + Object.entries(ROLE).map(([k, v]) => '<option value="' + k + '">' + v + '</option>').join('') + '</select></div><div class="card" style="overflow:auto"><div id="lrows"></div></div>'; $('.results').appendChild(d); ['lq', 'lst', 'ltm', 'lr'].forEach(i => $('#' + i).oninput = () => this.list()); }
    const q = $('#lq').value.toLowerCase(), st = $('#lst').value, tm = $('#ltm').value, rl = $('#lr').value, sold = Object.fromEntries(s.sales.map(x => [x.pid, x])), un = new Set(s.unsold);
    const rows = App.catalog.filter(p => (sold[p.id] || un.has(p.id)) && (!q || p.name.toLowerCase().includes(q)) && (!rl || p.role === rl) && (!st || (st === 'sold' ? sold[p.id] : un.has(p.id))) && (!tm || (sold[p.id] && sold[p.id].teamId === tm))).sort((a, b) => ((sold[b.id] || {}).price || 0) - ((sold[a.id] || {}).price || 0));
    $('#lrows').innerHTML = '<table class="tbl"><tr><th>Player</th><th>Role</th><th>Country</th><th class="r">Base</th><th>Result</th><th class="r">Price</th></tr>' + rows.slice(0, 300).map(p => { const x = sold[p.id]; return '<tr><td><b>' + esc(p.name) + '</b></td><td>' + ROLE[p.role] + '</td><td>' + esc(p.cc) + '</td><td class="r">' + fmt(p.base) + '</td><td>' + (x ? '<span class="chip" style="background:' + TM[x.teamId].primary + ';color:' + TM[x.teamId].ink + '">' + x.teamId + '</span>' : '<span class="chip bad">Unsold</span>') + '</td><td class="r gold">' + (x ? fmt(x.price) : '-') + '</td></tr>'; }).join('') + '</table><div class="mut" style="margin-top:6px">' + rows.length + ' players</div>';
  },
  friends(R) {
    const s = App.s, hum = s.teams.filter(t => t.memberId).map(t => ({ t, r: R.teams[t.id], name: (s.members.find(m => m.id === t.memberId) || {}).name || '?' })).sort((a, b) => b.r.rating - a.r.rating || b.r.remaining - a.r.remaining);
    if (!hum.length) { $('#rFriends').innerHTML = ''; return; }
    const w = hum[0], T = TM[w.t.id];
    $('#rFriends').innerHTML = `<h2 style="margin:18px 0 8px">🏆 Friends leaderboard</h2><div class="card" style="border-color:${T.primary};background:linear-gradient(120deg,color-mix(in srgb,${T.primary} 35%,#0f1424),#0f1424)"><div class="row wrap"><div style="font-size:42px">👑</div><div class="grow"><div class="mut" style="font-size:12px">CHAMPION OF THE ROOM</div><h2>${esc(w.name)} <span class="mut" style="font-size:15px">with ${esc(T.name)}</span></h2></div><div class="score">${w.r.rating}</div></div>
      <table class="tbl" style="margin-top:10px"><tr><th>#</th><th>Friend</th><th>Franchise</th><th class="r">Rating</th><th class="r">Strength</th><th class="r">Balance</th><th class="r">Spent</th><th class="r">Left</th></tr>${hum.map((x, i) => `<tr><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td><b>${esc(x.name)}</b></td><td>${x.t.id}</td><td class="r gold"><b>${x.r.rating}</b></td><td class="r">${x.r.strength}</td><td class="r">${x.r.balance}</td><td class="r">${fmt(x.r.spent)}</td><td class="r">${fmt(x.r.remaining)}</td></tr>`).join('')}</table></div>`;
  },
  awards(R) {
    const A = R.awards, s = App.s;
    const items = [['👑', 'Auction King', A.king, (a) => a.note], ['💰', 'Biggest Purchase', A.biggest, (a) => `${esc(App.byId[a.pid].name)} · ${fmt(a.price)}`], ['🏷️', 'Best Bargain', A.bargain, (a) => `${esc(App.byId[a.pid].name)} · ${fmt(a.price)}`], ['📊', 'Best Budget Management', A.budget, (a) => a.note.replace(/(\d+)L/, (_, n) => fmt(+n))], ['⚖️', 'Best Balanced Squad', A.balanced, (a) => a.note], ['🌱', 'Best Young Talent Selection', A.young, (a) => a.note]];
    $('#rAwards').innerHTML = items.filter(i => i[2]).map(([ic, n, a, f]) => { const T = TM[a.teamId]; return `<div class="award" style="border-color:${T.primary}">${Art.logo(T, 40)}<div><div class="mut" style="font-size:11px">${ic} ${n.toUpperCase()}</div><b>${esc(T.name)}</b><div class="mut" style="font-size:12px">${f(a)}</div></div></div>`; }).join(''); void s;
  },
  rank(R) {
    const rows = Object.values(R.teams).sort((a, b) => b.rating - a.rating);
    $('#rRank').innerHTML = rows.map((r, i) => { const T = TM[r.teamId]; return `<div class="tcard" style="${teamVars(T)}" data-go="${r.teamId}"><div class="row sp">${Art.logo(T, 34)}<span class="score" style="font-size:26px">${r.rating}</span></div><h3>#${i + 1} ${esc(T.name)}</h3><div class="mut" style="font-size:12px">${r.count} players · ${fmt(r.spent)} spent<br>Left ${fmt(r.remaining)} · ✈ ${r.overseas}</div></div>`; }).join('');
    $$('[data-go]').forEach(e => e.onclick = () => { this.auto = false; this.go(this.order.indexOf(e.dataset.go)); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  },
};
