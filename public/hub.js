// Tools hub: one obvious place for Trade desk, Retentions, Right-to-Match, Playing XI / game plan, Predictions, Trophy room and the auction info panels.
// Every tool is shown with a plain-English description and a live status (open now / opens later / closed), in every screen of a room.
const Hub = {
  tool: null, isOpen: false, sig: '', seenOffers: null, lastPhase: null, ret: null, hintShown: false,
  phaseOf(s) { return s.phase === 'lobby' ? 'lobby' : s.phase === 'finished' ? (s.hasTournament || s.manual ? 'season' : 'post') : 'auction'; },
  ctx() {
    const s = App.s, me = s.teams.find(t => t.id === s.me.teamId) || null, ph = this.phaseOf(s), mates = me ? s.teams.filter(t => t.active !== false && t.memberId && t.id !== me.id) : [];
    const incoming = me ? (s.trades || []).filter(o => o.status === 'open' && o.to === me.id) : [];
    return { s, me, ph, mates, incoming };
  },
  items(c) {
    const { s, me, ph, mates, incoming } = c, picks = me ? (me.retainPicks || []) : [], N = s.settings.retentions || 0, rtmN = s.settings.rtm || 0;
    const O = (label) => ({ c: 'open', label }), W = (label) => ({ c: 'soon', label }), D = (label) => ({ c: 'done', label }), X = (label) => ({ c: 'off', label });
    const auc = ph === 'auction' || ph === 'post';
    return [
      { g: '💰 Deals & squad building', list: [
        { k: 'trade', icon: '🔁', name: 'Trade desk', desc: 'Swap players (and cash) with a friend once the auction is over.', st: !me ? X('Needs a franchise') : ph === 'post' ? (mates.length ? (incoming.length ? { c: 'hot', label: incoming.length + ' offer' + (incoming.length > 1 ? 's' : '') + ' waiting!' } : O('Open now')) : X('Needs 2+ friends')) : ph === 'season' ? D('Closed - season started') : W('Opens after the auction') },
        { k: 'retain', icon: '🔒', name: 'Retentions', desc: 'Keep your best players from last season before the auction starts.', st: !N ? X('Off in this room') : !me ? X('Needs a franchise') : ph === 'lobby' ? (picks.length ? O(picks.length + '/' + N + ' kept - edit') : O('Pick now')) : D(picks.length + ' retained') },
        { k: 'rtm', icon: '🃏', name: 'Right to Match', desc: 'If a rival wins one of your old players you can match the price and keep him.', st: !rtmN ? X('Off in this room') : !me ? X('Needs a franchise') : ph === 'lobby' ? W(rtmN + ' card' + (rtmN > 1 ? 's' : '') + ' at start') : ph === 'auction' ? O((me.rtm || 0) + ' card' + ((me.rtm || 0) === 1 ? '' : 's') + ' left') : D('Auction over') },
      ] },
      { g: '📋 Team selection', list: [
        { k: 'plan', icon: '🎯', name: 'Playing XI & captain', desc: 'Choose your 11, your captain and an attack / balanced / defend plan for the season.', st: !me ? X('Needs a franchise') : ph === 'post' ? (s.myPlan ? D('Plan saved ✓ - edit') : { c: 'hot', label: 'Not set yet!' }) : ph === 'season' ? D('Locked - season started') : W('Opens after the auction') },
        { k: 'xi', icon: '📊', name: 'Projected XI', desc: 'Every franchise\'s likely XI in batting order, updating as squads fill up.', st: ph === 'auction' ? O('Live') : ph === 'post' ? W('Use 🎯 Playing XI above') : W('When the auction starts'), tab: 'xi' },
        { k: 'tips', icon: '💡', name: 'Balance tips', desc: 'What your squad still needs: keeper, pace, spin, budget per slot.', st: ph === 'auction' ? O('Live') : W('During the auction'), tab: 'team' },
      ] },
      { g: '🎉 Fun & bragging rights', list: [
        { k: 'predict', icon: '🔮', name: 'Season predictions', desc: 'Call the champion, Orange Cap and Purple Cap for bonus points.', st: !me ? X('Needs a franchise') : ph === 'post' ? (s.myPrediction ? D('Saved ✓ - edit') : O('Make your picks')) : ph === 'season' ? D('Closed') : W('Opens after the auction') },
        { k: 'trophy', icon: '🏆', name: 'Trophy room', desc: 'Titles, finals and season history of your friend group (saved on this device).', st: O('Always open') },
        { k: 'share', icon: '📤', name: 'Share my squad', desc: 'Make a picture card of your squad to post on WhatsApp.', st: me && ph === 'post' ? O('Ready') : me && auc ? W('Best after the auction') : X('After the auction') },
      ] },
      { g: '📚 Auction info', list: [
        { k: 'board', icon: '🥇', name: 'Leaderboard', desc: 'Friends ranked by squad rating, biggest buys and bidding wars.', st: ph === 'auction' ? O('Live') : X('During the auction'), tab: 'board' },
        { k: 'squads', icon: '👀', name: 'All squads', desc: 'Peek at every franchise\'s squad and purse.', st: ph === 'auction' ? O('Live') : X('During the auction'), tab: 'squads' },
        { k: 'next', icon: '⏭', name: 'Up next', desc: 'The next lots, with ★ on players who fill a gap in your squad.', st: ph === 'auction' ? O('Live') : X('During the auction'), tab: 'next' },
        { k: 'pool', icon: '🔎', name: 'Player pool', desc: 'Search every player and see who is sold, unsold or still to come.', st: O('Always open'), tab: 'pool' },
      ] },
    ];
  },
  // ------------------------------------------------------------------ open / close
  open(tool) {
    this.tool = tool || null; if (!App.s || !App.s.me) return; localStorage.setItem('ipl-hub-seen', '1'); this.clearHint();
    if (!this.isOpen) { this.isOpen = true; modal('<div id="hubRoot"></div>', () => { this.isOpen = false; this.tool = null; }); $('#modal .box').classList.add('hubbox'); }
    this.sig = ''; this.ret = null; this.paint(true);
  },
  close() { if (this.isOpen) closeModal(); },
  goTab(tab) {
    this.close(); if (App.view === 'auction') { Hall.tab = tab; Hall.paneKey = ''; $('#side').classList.add('open'); Hall.panel(); } else if (tab === 'pool') Browse.open(); else toast('That panel is available during the auction');
  },
  // ------------------------------------------------------------------ rendering
  refresh() { if (this.isOpen) this.paint(false); },
  paint(force) {
    const root = $('#hubRoot'); if (!root || !App.s || !App.s.me) return; const c = this.ctx(), s = c.s;
    const key = JSON.stringify([this.tool, c.ph, s.trades, s.teams.map(t => t.purse + ':' + t.rtm + ':' + (t.retainPicks || []).join() + ':' + t.squad.length), s.myPlan, s.myPrediction, s.sales.length, Extras.draft, typeof Plan !== 'undefined' ? [Plan.open, Plan.sel, Plan.cap, Plan.strat, !!Plan.loaded] : 0, this.ret]);
    if (!force && root.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return; if (!force && key === this.sig) return; this.sig = key;
    const top = root.closest('.box'), st = top ? top.scrollTop : 0;
    root.innerHTML = this.tool ? this.toolView(c) : this.menuView(c); this.bind(c); if (top && !force) top.scrollTop = st;
  },
  chip(st) { return `<span class="hs ${st.c}">${esc(st.label)}</span>`; },
  menuView(c) {
    const { s, ph } = c, phase = { lobby: 'Lobby - get set', auction: 'Auction is live', post: 'Auction finished - before the season', season: 'Season in progress' }[ph];
    return `<div class="hhead"><div><h2>🧰 Tools</h2><div class="mut" style="font-size:12.5px">${esc(phase)} · everything you can do in this room, in one place</div></div><button class="btn sm" data-hclose>✕ Close</button></div>
      ${ph === 'post' ? `<div class="hnow">🎯 <b>Do now:</b> trade with friends, set your playing XI &amp; captain, make predictions, then start the season.</div>` : ph === 'auction' ? `<div class="hnow">🔁 <b>Trades</b> and 🎯 <b>Playing XI selection</b> open the moment the auction ends. The live 📊 Projected XI is available right now.</div>` : ph === 'lobby' && s.settings.retentions ? `<div class="hnow">🔒 <b>Retentions</b> must be picked here in the lobby, before the host starts the auction.</div>` : ''}
      ${this.items(c).map(g => `<h4 class="hg">${g.g}</h4><div class="hgrid">${g.list.map(i => `<button class="htile ${i.st.c}" data-hk="${i.k}" ${i.tab ? `data-tab="${i.tab}"` : ''}><span class="hi">${i.icon}</span><span class="hb"><b>${i.name}</b><small>${i.desc}</small>${this.chip(i.st)}</span></button>`).join('')}</div>`).join('')}`;
  },
  back(title, sub) { return `<div class="hhead"><div class="row"><button class="btn sm" data-hback>← Tools</button><div><h2>${title}</h2>${sub ? `<div class="mut" style="font-size:12.5px">${sub}</div>` : ''}</div></div><button class="btn sm" data-hclose>✕</button></div>`; },
  how(steps) { return `<div class="hhow">${steps.map((t, i) => `<div><b>${i + 1}</b><span>${t}</span></div>`).join('')}</div>`; },
  locked(icon, title, text, extra) { return `<div class="card hlock"><div style="font-size:40px">${icon}</div><h3>${title}</h3><div class="mut" style="margin:4px 0 10px">${text}</div>${extra || ''}</div>`; },
  toolView(c) {
    const { s, me, ph } = c, k = this.tool; const nop = !me ? this.locked('🪑', 'You need a franchise', 'Claim a franchise in the lobby to use this tool.') : '';
    if (k === 'trade') {
      const body = !me ? nop : ph === 'post' ? (c.mates.length ? Extras.tradeCard() : this.locked('🤝', 'No one to trade with', 'Trades are between friends. You need at least one other human franchise.')) : ph === 'season' ? this.locked('🔒', 'Trades are closed', 'The season has started, so squads are locked.') : this.locked('⏳', 'Trades open after the auction', 'When the last player is sold you can swap players and cash with a friend. The other friend accepts or declines.');
      return this.back('🔁 Trade desk', 'Swap players with a friend before the season') + this.how(['Pick a friend to trade with', 'Tick the players each side gives', 'Add cash if needed, then send', 'They accept or decline - squads update instantly']) + body;
    }
    if (k === 'plan') {
      const body = !me ? nop : ph === 'post' ? Plan.planCard(s, me) : ph === 'season' ? this.locked('🔒', 'Plans are locked', 'The season has started.') : this.locked('⏳', 'Opens after the auction', 'Right now you can watch the 📊 Projected XI update as squads fill. When the auction ends you lock in your real XI, captain and strategy here.', '<button class="btn gold" data-hgo="xi">📊 See projected XI</button>');
      return this.back('🎯 Playing XI & captain', 'Your XI, captain and strategy for the season') + this.how(['Tick exactly 11 players (keeper + 5 bowlers/all-rounders, max 4 overseas)', 'Mark your captain', 'Choose attack, balanced or defend', 'Save - or tap "Pick best XI for me"']) + body;
    }
    if (k === 'predict') return this.back('🔮 Season predictions', 'Bonus points for calling it right') + (!me ? nop : ph === 'post' ? Plan.predictCard(s, me) : this.locked(ph === 'season' ? '🔒' : '⏳', ph === 'season' ? 'Predictions are closed' : 'Opens after the auction', ph === 'season' ? 'The season has started.' : 'Once the auction ends, predict the champion, Orange Cap and Purple Cap.'));
    if (k === 'retain') return this.retainView(c); if (k === 'rtm') return this.rtmView(c);
    if (k === 'share') return this.back('📤 Share my squad') + (me ? '<div class="card"><div class="mut" style="margin-bottom:8px">Creates a picture of your squad to post on WhatsApp or Instagram.</div><button class="btn gold" id="hShare">📤 Create my squad card</button></div>' : nop);
    return this.menuView(c);
  },
  retainView(c) {
    const { s, me, ph } = c, N = s.settings.retentions || 0, sl = s.retSlabs || [];
    if (!N) return this.back('🔒 Retentions') + this.locked('🚫', 'Retentions are off', 'The host can turn them on in the lobby settings (Retentions per friend).');
    if (!me) return this.back('🔒 Retentions') + this.locked('🪑', 'You need a franchise', 'Claim a franchise in the lobby first.');
    const how = this.how(['Pick up to ' + N + ' of your franchise\'s 2025 players', 'Their price comes out of your purse before the auction', 'They join your squad instantly and skip the auction', 'Press Save, then "I am ready" again']);
    if (ph !== 'lobby') {
      const kept = me.squad.filter(x => x.retained).map(x => ({ p: App.byId[x.pid], price: x.price })).filter(x => x.p);
      return this.back('🔒 Retentions', 'Locked - the auction has started') + how + `<div class="card"><h3>Your retained players</h3>${kept.map(x => `<div class="pcard"><span style="color:${ROLE_COL[x.p.role]}">●</span><div class="grow"><b>${esc(x.p.name)}</b> <span class="mut">${ROLE[x.p.role]} · ${esc(x.p.cc)}</span></div><b class="gold">${fmt(x.price)}</b></div>`).join('') || '<div class="mut">You did not retain anyone.</div>'}</div>`;
    }
    const cands = App.catalog.filter(p => (p.iplTeams || [])[0] === me.id && p.available !== false).sort((a, b) => Market.marketScore(b) - Market.marketScore(a)).slice(0, 24);
    if (!this.ret) this.ret = (me.retainPicks || []).slice();
    const pk = this.ret, cost = pk.reduce((a, _, i) => a + (sl[i] || 0), 0);
    return this.back('🔒 Retentions for ' + me.id, 'Up to ' + N + ' players · prices ' + sl.slice(0, N).map(fmt).join(' / ') + ' in pick order') + how + `<div class="card" style="border-color:var(--gold)">
      <div class="row wrap sp"><span class="chip ${pk.length ? 'good' : ''}">${pk.length}/${N} picked</span><span>Purse after retentions: <b class="gold">${fmt(me.purse + (me.retainPicks || []).reduce((a, _, i) => a + (sl[i] || 0), 0) - cost)}</b></span></div>
      <div class="rtgrid">${cands.map(p => { const i = pk.indexOf(p.id), on = i >= 0; return `<label class="rt ${on ? 'on' : ''}"><input type="checkbox" data-ret="${p.id}" ${on ? 'checked' : ''}><span class="rtn"><b>${esc(p.name)}</b><small style="color:${ROLE_COL[p.role]}">${ROLE[p.role]} · ${esc(p.cc)}${p.overseas ? ' ✈' : ''}</small></span>${on ? `<span class="rtp">${fmt(sl[i])}</span>` : ''}</label>`; }).join('') || '<div class="mut">No players of yours from IPL 2025 in this pool.</div>'}</div>
      <div class="row" style="margin-top:10px"><button class="btn gold" id="retSave2">Save retentions</button><span class="mut" style="font-size:12px">Saving un-readies you - press "I am ready" again.</span></div></div>`;
  },
  rtmView(c) {
    const { s, me, ph } = c, n = s.settings.rtm || 0; if (!n) return this.back('🃏 Right to Match') + this.locked('🚫', 'Right to Match is off', 'The host can turn it on in the lobby settings.');
    if (!me) return this.back('🃏 Right to Match') + this.locked('🪑', 'You need a franchise', 'Claim a franchise in the lobby first.');
    const sold = Object.fromEntries(s.sales.map(x => [x.pid, x])), un = new Set(s.unsold), kept = new Set((me.retainPicks || []));
    const old = App.catalog.filter(p => (p.iplTeams || [])[0] === me.id && p.available !== false).sort((a, b) => Market.marketScore(b) - Market.marketScore(a)).slice(0, 14);
    const status = (p) => kept.has(p.id) ? '<span class="chip good">🔒 retained</span>' : sold[p.id] ? (sold[p.id].teamId === me.id ? '<span class="chip good">bought by you' + (sold[p.id].rtm ? ' (RTM)' : '') + '</span>' : `<span class="chip warn">sold to ${sold[p.id].teamId} ${fmt(sold[p.id].price)}</span>`) : un.has(p.id) ? '<span class="chip bad">unsold</span>' : '<span class="chip">upcoming</span>';
    return this.back('🃏 Right to Match', 'Get your old players back at the winning price') + this.how(['Someone wins a player who played for you in 2025', 'You get a few seconds to decide - a pop-up appears in the hall', 'Use RTM and you take the player at exactly that price', 'Each card works once - you have ' + n + ' at the start']) +
      `<div class="card"><div class="row sp"><h3>Your cards</h3><span class="chip ${me.rtm ? 'good' : 'bad'}" style="font-size:14px">🃏 × ${ph === 'lobby' ? n : me.rtm || 0}</span></div><div class="mut" style="font-size:12.5px;margin:4px 0 8px">Your 2025 players to watch (${me.id}):</div>${old.map(p => `<div class="pcard"><span style="color:${ROLE_COL[p.role]}">●</span><div class="grow"><b>${esc(p.name)}</b> <span class="mut">${ROLE[p.role]} · ${esc(p.cc)}</span></div>${status(p)}</div>`).join('') || '<div class="mut">No 2025 players of yours in this pool.</div>'}</div>`;
  },
  // ------------------------------------------------------------------ events
  bind(c) {
    const r = $('#hubRoot'); if (!r) return; $$('[data-hclose]', r).forEach(b => b.onclick = () => this.close()); $$('[data-hback]', r).forEach(b => b.onclick = () => { this.tool = null; this.sig = ''; this.paint(true); });
    $$('[data-hgo]', r).forEach(b => b.onclick = () => this.goTab(b.dataset.hgo));
    $$('[data-hk]', r).forEach(b => b.onclick = () => {
      const k = b.dataset.hk; if (k === 'trophy') { this.close(); return Trophy.open(); } if (b.dataset.tab) { if (App.view === 'auction' || k === 'pool') return this.goTab(b.dataset.tab); return toast(b.querySelector('.hs').textContent + ' - ' + b.querySelector('small').textContent, 'warn'); }
      this.tool = k; this.sig = ''; this.paint(true);
    });
    if (this.tool === 'trade') Extras.bindTrade(); if (this.tool === 'plan' || this.tool === 'predict') Plan.bind();
    const sh = $('#hShare'); if (sh) sh.onclick = () => Share.squad();
    $$('[data-ret]', r).forEach(x => x.onchange = () => { const id = x.dataset.ret, N = App.s.settings.retentions; if (x.checked) { if (this.ret.length >= N) { x.checked = false; return toast('You can retain at most ' + N, 'warn'); } this.ret.push(id); } else this.ret = this.ret.filter(q => q !== id); this.sig = ''; this.paint(true); });
    const sv = $('#retSave2'); if (sv) sv.onclick = () => { App.send({ t: 'retain', pids: this.ret }); toast('Retentions saved - press "I am ready" again'); this.close(); };
  },
  // ------------------------------------------------------------------ always-visible entry points
  fab() {
    let f = $('#hubFab'); if (!f) { f = document.createElement('button'); f.id = 'hubFab'; f.innerHTML = '🧰 <span>Tools</span><i class="hdot hidden"></i>'; f.title = 'Trade, retentions, playing XI, trophy room and more'; f.onclick = () => this.open(); document.body.appendChild(f); }
    return f;
  },
  actionToast(msg, fn) { const d = document.createElement('div'); d.className = 'toast act'; d.textContent = msg; d.onclick = () => { d.remove(); fn(); }; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 9000); },
  clearHint() { const h = $('#hubHint'); if (h) h.remove(); },
  hint() {
    if (this.hintShown || localStorage.getItem('ipl-hub-seen')) return; this.hintShown = true;
    setTimeout(() => { if (!App.s || !App.s.me || $('#hubHint')) return; const h = document.createElement('div'); h.id = 'hubHint'; h.innerHTML = '<b>New here?</b> Trade, retentions, playing XI &amp; trophy room all live in <b>🧰 Tools</b> <span>(tap)</span>'; h.onclick = () => this.open(); document.body.appendChild(h); setTimeout(() => this.clearHint(), 14000); }, 2500);
  },
  sync() {
    const f = this.fab(), inRoom = !!(App.s && App.s.me); f.classList.toggle('hidden', !inRoom || App.view === 'auction'); document.body.classList.toggle('hub-in-room', inRoom);
    if (!inRoom) { this.seenOffers = null; this.lastPhase = null; this.hintShown = false; if (this.isOpen) this.close(); return; }
    const c = this.ctx(), s = c.s;
    // notifications: a trade offer for me, and "the auction just ended"
    const ids = new Set((s.trades || []).filter(o => o.status === 'open' && o.to === (c.me || {}).id).map(o => o.id));
    if (this.seenOffers) for (const id of ids) if (!this.seenOffers.has(id)) { const o = s.trades.find(x => x.id === id); this.actionToast(`🔁 ${o.from} sent you a trade offer - tap to review`, () => this.open('trade')); Sound.fx.bell(); }
    this.seenOffers = ids;
    // my own offers: tell me when a friend answers
    const mine = {}; for (const o of (s.trades || [])) if (c.me && o.from === c.me.id) mine[o.id] = o.status; if (this.myStatus) for (const id in mine) if (this.myStatus[id] === 'open' && mine[id] !== 'open') { const o = s.trades.find(x => x.id === +id); this.actionToast((mine[id] === 'accepted' ? '✅ ' : '❌ ') + o.to + ' ' + mine[id] + ' your trade offer', () => this.open('trade')); } this.myStatus = mine;
    if (c.me && c.ph === 'post') this.postPopup(c); this.lastPhase = c.ph; this.banner(c); if (c.me && c.ph === 'auction') this.guide();
    const hot = (c.ph === 'post' && c.me && (!s.myPlan || c.incoming.length)) || (c.ph === 'lobby' && c.me && s.settings.retentions && !(c.me.retainPicks || []).length);
    $$('.hdot').forEach(d => d.classList.toggle('hidden', !hot)); this.hint(); this.refresh();
  },
  // One popup when the auction ends: what to do before the season (once per room and season).
  postPopup(c) {
    const key = 'ipl-post:' + c.s.code + ':' + (c.s.seasonNo || 1); if (localStorage.getItem(key) || this.isOpen || !$('#modal').classList.contains('hidden')) return; localStorage.setItem(key, '1');
    const s = c.s, inc = c.incoming.length;
    modal(`<div class="postpop"><div style="font-size:46px">🏁</div><h2>Auction complete!</h2><div class="mut" style="margin:2px 0 12px">Squads are set. Before the season starts you can:</div>
      <div class="ppl"><div><b>🔁 Trade with friends</b><span>Swap players and cash. Offers you receive show up as a banner at the top of the screen.</span></div><div><b>🎯 Pick your Playing XI &amp; captain</b><span>Choose 11, a captain and a strategy. Skip it and the best XI is picked for you.</span></div><div><b>🔮 Predict the season</b><span>Champion, Orange Cap and Purple Cap for bonus points.</span></div>${s.settings.retentions ? '<div><b>🔒 Retentions</b><span>Keep your best players next season - you pick them in the next lobby.</span></div>' : ''}</div>
      <div class="row wrap" style="justify-content:center;margin-top:14px"><button class="btn gold" id="ppPlan">🎯 Set my Playing XI</button>${c.mates.length ? '<button class="btn" id="ppTrade">🔁 Open Trade desk</button>' : ''}<button class="btn" id="ppLater">Later</button></div><div class="mut" style="font-size:12px;text-align:center;margin-top:8px">Everything stays in <b>🧰 Tools</b> at the top right.</div></div>`);
    const go = (t) => { closeModal(); setTimeout(() => this.open(t), 50); }; $('#ppPlan').onclick = () => go('plan'); const pt = $('#ppTrade'); if (pt) pt.onclick = () => go('trade'); $('#ppLater').onclick = () => closeModal();
  },
  // Banner under the top edge: trade offers waiting for me, or a reminder to set the XI.
  banner(c) {
    let b = $('#hubBanner'); const s = c.s; const show = c.me && c.ph === 'post';
    let html = '', sig = '';
    if (show && c.incoming.length) { const o = c.incoming[0], names = (ids) => ids.map(x => Extras.pname(x)).join(', ') || 'nobody'; sig = 'o' + o.id + c.incoming.length; html = `<span class="bn-i">🔁</span><div class="bn-t"><b>${esc(o.from)} sent you a trade offer${c.incoming.length > 1 ? ' (+' + (c.incoming.length - 1) + ' more)' : ''}</b><small>they give ${names(o.give)} · you give ${names(o.get)}${o.cash ? ' · cash ' + fmt(Math.abs(o.cash)) : ''}</small></div><button class="btn sm gold" data-bn="trade">Review</button><button class="btn sm" data-bn="decline" data-id="${o.id}">Decline</button>`; }
    else if (show && !s.myPlan) { sig = 'plan'; html = '<span class="bn-i">🎯</span><div class="bn-t"><b>Set your Playing XI &amp; captain</b><small>Otherwise the best XI is picked for you when the season starts</small></div><button class="btn sm gold" data-bn="plan">Set XI</button>' + (c.mates.length ? '<button class="btn sm" data-bn="trade">🔁 Trade</button>' : ''); }
    if (!html || this.bannerOff === sig) { if (b) b.remove(); document.body.classList.remove('bn-on'); return; } document.body.classList.add('bn-on');
    if (!b) { b = document.createElement('div'); b.id = 'hubBanner'; document.body.appendChild(b); } if (b.dataset.sig === sig + html.length) return; b.dataset.sig = sig + html.length;
    b.innerHTML = html + '<button class="bn-x" title="Dismiss">✕</button>'; b.querySelector('.bn-x').onclick = () => { this.bannerOff = sig; b.remove(); };
    $$('[data-bn]', b).forEach(x => x.onclick = () => { const k = x.dataset.bn; if (k === 'decline') { App.send({ t: 'tradeRespond', id: +x.dataset.id, accept: false }); toast('Offer declined'); } else this.open(k); });
  },
  // First auction on this device: a 30-second how-it-works card.
  guide() {
    if (localStorage.getItem('ipl-guide') || !$('#modal').classList.contains('hidden')) return; localStorage.setItem('ipl-guide', '1');
    modal(`<div class="postpop"><div style="font-size:42px">🏏</div><h2>How the auction works</h2><div class="ppl"><div><b>💰 Bid</b><span>Press the big BID button (or Space). Each bid raises the price; the last bidder when the clock ends wins.</span></div><div><b>🙅 Pass / Auto-bid</b><span>Pass sits a player out. Auto-bid keeps bidding for you up to your limit.</span></div><div><b>🎭 Bluff</b><span>Look out of the bidding for a few seconds, then jump back in.</span></div><div><b>😂 React</b><span>Tap a franchise owner or use 💬 chat for emojis and sound pads.</span></div><div><b>🧰 Tools</b><span>Up-next list, your squad, leaderboard and more - open the side panel (☰ Panels on phones).</span></div></div><div class="row" style="justify-content:center;margin-top:14px"><button class="btn gold" onclick="closeModal()">Got it - let's bid!</button></div></div>`);
  },
  // checklist shown on the results page
  steps() {
    const box = $('#rExtras'); if (!box || !App.s) return; const c = this.ctx(), s = c.s, me = c.me; if (!me || c.ph !== 'post') { if (box.innerHTML) box.innerHTML = ''; return; }
    const html = `<div class="card hsteps"><h3>✅ Before the season starts</h3><div class="hst">
      <button data-hk2="trade"><span>1</span><b>🔁 Trade with friends</b><small>${c.incoming.length ? c.incoming.length + ' offer(s) waiting!' : c.mates.length ? 'optional' : 'needs 2+ friends'}</small></button>
      <button data-hk2="plan" class="${s.myPlan ? 'done' : 'todo'}"><span>2</span><b>🎯 Playing XI &amp; captain</b><small>${s.myPlan ? 'saved ✓' : 'not set - auto XI otherwise'}</small></button>
      <button data-hk2="predict" class="${s.myPrediction ? 'done' : ''}"><span>3</span><b>🔮 Predictions</b><small>${s.myPrediction ? 'saved ✓' : 'optional bonus'}</small></button>
      <button data-hk2="trophy"><span>4</span><b>🏆 Trophy room</b><small>past seasons</small></button></div>
      <div class="mut" style="font-size:12px;margin-top:6px">Everything lives in <b>🧰 Tools</b> (top-right) - open it any time.</div></div>`;
    if (box.dataset.h !== html) { box.dataset.h = html; box.innerHTML = html; $$('[data-hk2]', box).forEach(b => b.onclick = () => b.dataset.hk2 === 'trophy' ? Trophy.open() : this.open(b.dataset.hk2)); }
  },
};
// The results page used to render the trade desk / plan inline: now it shows the checklist and the tools open from the hub.
Extras.render = function () { Hub.steps(); Hub.refresh(); };
Extras.bindAll = function () { this.bindTrade(); Plan.bind(); };
