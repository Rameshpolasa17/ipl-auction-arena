// IPL Auction Arena - client core: connection, home, lobby. The server is the single source of truth.
const TEAMS = [
  { id: 'CSK', name: 'Chennai Super Kings', primary: '#f8c60b', secondary: '#1a4a8a', accent: '#ffe27a', ink: '#1b1b1b', owner: { name: 'Kalyan', title: 'Chairman', skin: '#c68a5a', hair: '#2a2a2a', hairStyle: 'short', glasses: true, beard: false, cap: false } },
  { id: 'MI', name: 'Mumbai Indians', primary: '#0a4ea3', secondary: '#d1ab3e', accent: '#6fb1ff', ink: '#ffffff', owner: { name: 'Nandini', title: 'Owner', skin: '#d9a273', hair: '#1c1410', hairStyle: 'long', glasses: false, beard: false, cap: false } },
  { id: 'RCB', name: 'Royal Challengers Bengaluru', primary: '#d1001c', secondary: '#15151a', accent: '#d4af37', ink: '#ffffff', owner: { name: 'Vikrant', title: 'Owner', skin: '#b9794c', hair: '#141414', hairStyle: 'spiky', glasses: false, beard: true, cap: false } },
  { id: 'KKR', name: 'Kolkata Knight Riders', primary: '#3a225d', secondary: '#d4b43a', accent: '#a98be0', ink: '#ffffff', owner: { name: 'Devraj', title: 'Co-owner', skin: '#cf9566', hair: '#3b3b3b', hairStyle: 'bald', glasses: true, beard: true, cap: false } },
  { id: 'SRH', name: 'Sunrisers Hyderabad', primary: '#f7821b', secondary: '#16161a', accent: '#ffb869', ink: '#111111', owner: { name: 'Meera', title: 'CEO', skin: '#c88a5e', hair: '#17110d', hairStyle: 'bun', glasses: true, beard: false, cap: false } },
  { id: 'RR', name: 'Rajasthan Royals', primary: '#ea1a85', secondary: '#254aa5', accent: '#ff7ac0', ink: '#ffffff', owner: { name: 'Anand', title: 'Owner', skin: '#d6a074', hair: '#222', hairStyle: 'short', glasses: false, beard: true, cap: true } },
  { id: 'DC', name: 'Delhi Capitals', primary: '#17449b', secondary: '#ef1b23', accent: '#79a3ff', ink: '#ffffff', owner: { name: 'Tara', title: 'Director', skin: '#e0b088', hair: '#4a2a18', hairStyle: 'long', glasses: false, beard: false, cap: false } },
  { id: 'PBKS', name: 'Punjab Kings', primary: '#d71920', secondary: '#c9ccd1', accent: '#ffffff', ink: '#ffffff', owner: { name: 'Gurjot', title: 'Owner', skin: '#c58a5c', hair: '#202020', hairStyle: 'spiky', glasses: false, beard: true, cap: false } },
  { id: 'GT', name: 'Gujarat Titans', primary: '#1c2c5b', secondary: '#c8a24a', accent: '#6c86d6', ink: '#ffffff', owner: { name: 'Hemant', title: 'Chairman', skin: '#bd8458', hair: '#555', hairStyle: 'short', glasses: true, beard: false, cap: false } },
  { id: 'LSG', name: 'Lucknow Super Giants', primary: '#1d6fd1', secondary: '#ff8a1f', accent: '#7bc0ff', ink: '#ffffff', owner: { name: 'Ishaan', title: 'Owner', skin: '#d19a6c', hair: '#191919', hairStyle: 'short', glasses: false, beard: false, cap: false } },
];
const TM = Object.fromEntries(TEAMS.map(t => [t.id, t]));
const PERSONA = { aggressive: 'Aggressive Buyer', budget: 'Budget Strategist', star: 'Star Collector', bowling: 'Bowling Specialist', batting: 'Batting Specialist', balanced: 'Balanced Manager', youth: 'Young Talent Hunter' };
const ROLE = { BAT: 'Batter', BOWL: 'Bowler', AR: 'All-rounder', WK: 'Wicketkeeper' };
const ROLE_COL = { BAT: '#4da3ff', BOWL: '#ff6a5e', AR: '#b57bff', WK: '#2dd4bf' };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = Art.esc;
const fmt = (l) => l >= 100 ? '₹' + (+(l / 100).toFixed(2)) + ' Cr' : '₹' + l + ' L';
const teamVars = (t) => `--p:${t.primary};--s:${t.secondary};--ink:${t.ink}`;
function toast(msg, kind = '') { const d = document.createElement('div'); d.className = 'toast ' + kind; d.textContent = msg; $('#toasts').appendChild(d); setTimeout(() => d.remove(), kind === 'err' ? 4500 : 2600); }
function modal(html, onclose) { const m = $('#modal'); m.innerHTML = `<div class="box">${html}</div>`; m.classList.remove('hidden'); m.onclick = (e) => { if (e.target === m) closeModal(); }; m._onclose = onclose; }
function closeModal() { const m = $('#modal'); m.classList.add('hidden'); m.innerHTML = ''; if (m._onclose) m._onclose(); m._onclose = null; }

// Set window.IPL_SERVER in config.js when the page is hosted separately from the game server (e.g. Netlify + Render).
const SERVER = (window.IPL_SERVER || '').replace(/\/$/, '');
const App = {
  ws: null, token: localStorage.getItem('ipl-token') || (() => { const t = crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, ''); localStorage.setItem('ipl-token', t); return t; })(),
  s: null, catalog: [], byId: {}, offset: 0, session: JSON.parse(localStorage.getItem('ipl-session') || 'null'), name: localStorage.getItem('ipl-name') || '', online: false, history: null,
  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); else toast('Reconnecting… try again in a moment', 'warn'); },
};

function connect() {
  const ws = new WebSocket(SERVER ? SERVER.replace(/^http/, 'ws') + '/ws' : (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  App.ws = ws;
  ws.onopen = () => {
    App.online = true; ws.send(JSON.stringify({ t: 'hello', token: App.token }));
    const r = routeCode();
    if (App.session && (App.session.code === r || !r)) ws.send(JSON.stringify({ t: 'join', code: App.session.code, password: App.session.password || '', name: App.name }));
    else render();
    $('#offline')?.remove();
  };
  ws.onclose = () => {
    App.online = false; if (!$('#offline')) { const d = document.createElement('div'); d.id = 'offline'; d.className = 'toast err'; d.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);z-index:300'; d.textContent = 'Connection lost - reconnecting…'; document.body.appendChild(d); }
    setTimeout(connect, 1200);
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'catalog') { App.catalog = m.players; App.byId = Object.fromEntries(m.players.map(p => [p.id, p])); }
    else if (m.t === 'joined') { App.session = { code: m.code, password: App.pendingPw || (App.session && App.session.password) || '' }; localStorage.setItem('ipl-session', JSON.stringify(App.session)); history.replaceState(null, '', '/room/' + m.code); }
    else if (m.t === 'state') { App.offset = m.s.now - Date.now(); const first = !App.s; App.s = m.s; if (first) Hall.reset(); route(m.ev || []); }
    else if (m.t === 'error') { toast(m.msg, 'err'); if (m.fatal) { App.session = null; localStorage.removeItem('ipl-session'); App.s = null; history.replaceState(null, '', '/'); render(); } else if (m.needPassword) { App.needPw = true; render(); } }
    else if (m.t === 'tournament') { App.tour = m.data; Tourney.agg = null; if (App.wantTourney) { App.wantTourney = false; App.showTourney = true; render(); } else if (App.view === 'tourney') Tourney.update(); }
    else if (m.t === 'replay') Replay.load(m.data);
    else if (m.t === 'manualData') Manual.onData(m.data);
    else if (m.t === 'planOpts') Plan.got(m);
    else if (m.t === 'xis') Hall.onXis(m);
    else if (m.t === 'chathist') Chat.setHist(m.msgs); else if (m.t === 'chatmsg') Chat.add(m.m); else if (m.t === 'react') Chat.react(m);
    else if (m.t === 'toast') toast(m.msg, m.kind);
    else if (m.t === 'history') { App.history = m.bids; Hall.onHistory && Hall.onHistory(); }
    else if (m.t === 'kicked' || m.t === 'left') { App.s = null; App.session = null; localStorage.removeItem('ipl-session'); history.replaceState(null, '', '/'); render(); }
  };
}
const routeCode = () => { const m = location.pathname.match(/^\/room\/([A-Za-z0-9]+)/); return m ? m[1].toUpperCase() : null; };

function route(events) {
  const s = App.s; if (!s) return render();
  const want = s.phase === 'lobby' ? 'lobby' : s.phase === 'finished' ? (s.manual ? 'manual' : App.showTourney && s.hasTournament ? 'tourney' : 'results') : 'auction';
  if (s.phase === 'lobby') { App.tour = null; App.showTourney = false; App.tourAsked = false; App.tourAsked0 = false; App.wantTourney = false; }
  if (s.hasTournament && !App.tour && !App.tourAsked) { App.tourAsked = true; App.send({ t: 'getTournament' }); }
  if (App.view === 'manual' && want !== 'manual' && s.hasTournament && !App.tourAsked0) { App.tourAsked0 = true; App.wantTourney = true; App.tour = null; App.send({ t: 'getTournament' }); }
  if (App.view !== want) { App.view = want; if (want === 'auction') Hall.reset(); buildView(); }
  if (typeof Chat !== 'undefined') Chat.sync(); if (typeof Hub !== 'undefined') Hub.sync();
  if (want === 'lobby') Lobby.update(); else if (want === 'auction') Hall.update(events); else if (want === 'tourney') Tourney.update(events); else if (want === 'manual') Manual.update(events); else Results.update(events);
}
function render() { App.view = null; if (App.s) return route([]); App.view = 'home'; buildView(); if (typeof Chat !== 'undefined') Chat.sync(); if (typeof Hub !== 'undefined') Hub.sync(); }
function buildView() {
  const v = App.view, root = $('#app'); document.body.style.removeProperty('--p'); if (typeof Manual !== 'undefined' && v !== 'manual') clearInterval(Manual.tick);
  if (v === 'home') Home.build(root); else if (v === 'lobby') Lobby.build(root); else if (v === 'auction') Hall.build(root); else if (v === 'results') Results.build(root); else if (v === 'tourney') Tourney.build(root); else if (v === 'manual') Manual.build(root);
}
// Keep the audio engine unlocked: every tap / key press re-checks it (iOS and Chrome suspend audio until a gesture, and again in background tabs).
['pointerdown', 'touchstart', 'keydown', 'click'].forEach(ev => document.addEventListener(ev, () => Sound.init(), { passive: true }));

// ====================================================================== HOME
const Home = {
  seasons: [], pub: [],
  async build(root) {
    const code = routeCode();
    root.innerHTML = `<div class="home">
    <div class="hero"><h1>IPL AUCTION ARENA</h1><p>Create a private room, share the link, grab a franchise and bid for the squad of your dreams. Friends bid live from their own phones; AI franchise owners fill the rest of the hall.</p>
    <div class="logos">${TEAMS.map(t => Art.logo(t, 46)).join('')}</div></div>
    ${code ? `<div class="card" style="max-width:520px;margin:0 auto 16px;border-color:var(--gold)"><h3>Joining room <span class="gold">${code}</span></h3><div class="mut" style="margin:6px 0">${App.needPw ? 'This room is password-protected.' : 'Enter your name to take a seat.'}</div>
      <label class="f">Your name</label><input id="jname" maxlength="20" value="${esc(App.name)}" placeholder="e.g. Ravi">
      ${App.needPw ? '<label class="f" style="margin-top:8px">Room password</label><input id="jpw" type="password">' : ''}
      <div class="row" style="margin-top:12px"><button class="btn gold grow" id="joinGo">Join auction</button></div></div>` : ''}
    <div class="cols">
      <div class="card"><h3>Create private room</h3>
        <label class="f" style="margin-top:10px">Your name</label><input id="cname" maxlength="20" value="${esc(App.name)}" placeholder="Host name">
        <label class="f" style="margin-top:10px">Room name</label><input id="crname" maxlength="40" value="Friends IPL Auction">
        <div class="grid2" style="margin-top:10px"><div><label class="f">Season / rules preset</label><select id="cseason"></select></div>
        <div><label class="f">Game mode</label><select id="cmode"><option value="friends_vs_ai">Friends vs AI</option><option value="all_friends">All Friends (10 humans)</option><option value="practice">Practice (solo vs 9 AI)</option><option value="full">Full IPL Auction</option><option value="mini">Mini Auction</option><option value="custom">Custom Auction</option></select></div></div>
        <div class="grid2" style="margin-top:10px"><div><label class="f">Room password (optional)</label><input id="cpw" maxlength="30" placeholder="leave blank for none"></div>
        <div><label class="f">Visibility</label><select id="cpub"><option value="0">Private (link only)</option><option value="1">Public (listed)</option></select></div></div>
        <button class="btn gold" id="createGo" style="width:100%;margin-top:14px;padding:14px">Create Auction Room</button></div>
      <div class="card"><h3>Join with a code</h3>
        <label class="f" style="margin-top:10px">Room code</label><input id="jcode" maxlength="6" placeholder="ABC123" style="text-transform:uppercase;letter-spacing:4px;font-weight:900">
        <label class="f" style="margin-top:10px">Your name</label><input id="jname2" maxlength="20" value="${esc(App.name)}">
        <label class="f" style="margin-top:10px">Password (if any)</label><input id="jpw2" type="password">
        <button class="btn" id="join2" style="width:100%;margin-top:14px">Join room</button>
        <h3 style="margin-top:22px;font-size:14px">Public rooms</h3><div id="pubs" class="mut">Loading…</div>
        <div class="row wrap" style="margin-top:14px"><button class="btn sm" id="browse">Browse players &amp; rules</button><button class="btn sm" id="trophyBtn">🏆 Trophy room</button></div></div>
    </div>
    <p class="disclaimer" style="margin-top:16px">Franchise marks and owner characters are original, franchise-inspired artwork - not official logos or real people. The player pool is the official BCCI 2026 auction list plus well-known IPL stars added from general knowledge (flagged <b>unverified</b> on their cards). Ratings and prices are unofficial game values. Sound is synthesised in your browser.</p></div>`;
    try { this.seasons = await (await fetch(SERVER + '/api/seasons')).json(); } catch { /* offline */ }
    $('#cseason').innerHTML = this.seasons.map(s => `<option value="${s.id}">${esc(s.name)}${s.unofficial ? ' - UNOFFICIAL' : ''}</option>`).join('');
    if (this.seasons.some(x => x.id === 'top100')) $('#cseason').value = 'top100';
    $('#createGo').onclick = () => { const name = $('#cname').value.trim() || 'Host'; saveName(name); App.send({ t: 'create', name, roomName: $('#crname').value, seasonId: $('#cseason').value, mode: $('#cmode').value, password: $('#cpw').value, isPublic: $('#cpub').value === '1' }); App.pendingPw = $('#cpw').value; };
    $('#join2').onclick = () => { const c = $('#jcode').value.trim().toUpperCase(); if (!c) return toast('Enter a room code', 'err'); const name = $('#jname2').value.trim() || 'Guest'; saveName(name); App.pendingPw = $('#jpw2').value; App.send({ t: 'join', code: c, name, password: $('#jpw2').value }); };
    if ($('#joinGo')) $('#joinGo').onclick = () => { const name = $('#jname').value.trim() || 'Guest'; saveName(name); const pw = $('#jpw') ? $('#jpw').value : ''; App.pendingPw = pw; App.send({ t: 'join', code, name, password: pw }); };
    $('#browse').onclick = () => Browse.open(); $('#trophyBtn').onclick = () => Trophy.open();
    try { this.pub = await (await fetch(SERVER + '/api/rooms/public')).json(); } catch { this.pub = []; }
    $('#pubs').innerHTML = this.pub.length ? this.pub.map(r => `<div class="pubroom"><div><b>${esc(r.name)}</b><div class="mut" style="font-size:12px">${r.code} · ${r.members} joined · ${esc(r.season)} ${r.hasPassword ? '🔒' : ''}</div></div><button class="btn sm" data-code="${r.code}" data-pw="${r.hasPassword}">Join</button></div>`).join('') : 'No public lobbies right now.';
    $$('#pubs button').forEach(b => b.onclick = () => { $('#jcode').value = b.dataset.code; $('#jname2').focus(); if (b.dataset.pw === 'false') $('#join2').click(); else toast('Enter the password, then press Join'); });
  },
};
function saveName(n) { App.name = n; localStorage.setItem('ipl-name', n); }

// ====================================================================== BROWSE (rules + players)
const Browse = {
  async open() {
    const seasons = Home.seasons.length ? Home.seasons : await (await fetch(SERVER + '/api/seasons')).json();
    modal(`<div class="row sp wrap"><h2>Rules &amp; Player Database</h2><button class="btn sm" onclick="closeModal()">Close</button></div>
    <div class="row wrap" style="margin:10px 0"><select id="bseason" style="max-width:340px">${seasons.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('')}</select></div><div id="bbody" class="mut">Loading…</div>`);
    $('#bseason').onchange = () => this.load($('#bseason').value); this.load(seasons[0].id);
  },
  async load(id) {
    const d = await (await fetch(SERVER + '/api/season/' + id)).json(); this.d = d;
    $('#bbody').innerHTML = Rules.html(d.season.rules, d.season, d.disclaimer) + `<h3 style="margin:16px 0 8px">Players (${d.players.length})</h3>
    <div class="filters"><input id="bq" placeholder="Search name…"><select id="brole"><option value="">All roles</option><option value="BAT">Batters</option><option value="BOWL">Bowlers</option><option value="AR">All-rounders</option><option value="WK">Wicketkeepers</option></select><select id="bnat"><option value="">India + overseas</option><option value="in">Indian</option><option value="os">Overseas</option></select><select id="bcap"><option value="">Capped + uncapped</option><option value="1">Capped</option><option value="0">Uncapped</option></select></div><div id="blist"></div>`;
    ['bq', 'brole', 'bnat', 'bcap'].forEach(i => $('#' + i).oninput = () => this.list()); this.list();
  },
  list() {
    const q = $('#bq').value.toLowerCase(), r = $('#brole').value, n = $('#bnat').value, c = $('#bcap').value;
    const rows = this.d.players.filter(p => (!q || p.name.toLowerCase().includes(q)) && (!r || p.role === r) && (!n || (n === 'os') === p.overseas) && (!c || (c === '1') === p.capped));
    $('#blist').innerHTML = `<table class="tbl"><tr><th>Name</th><th>Country</th><th>Role</th><th>Style</th><th>Cap</th><th class="r">Base</th></tr>${rows.slice(0, 250).map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${p.flag || ''} ${esc(p.cc)}</td><td>${ROLE[p.role]}</td><td class="mut">${esc(p.batting || '')}${p.bowling ? ' · ' + esc(p.bowling) : ''}</td><td>${p.capped ? 'Capped' : 'Uncapped'}</td><td class="r">${fmt(p.base)}</td></tr>`).join('')}</table><div class="mut" style="margin-top:6px">${rows.length} players</div>`;
  },
};

const Rules = {
  html(r, season, disclaimer) {
    const v = season.verification || {};
    return `<div class="card" style="margin-bottom:10px"><div class="row wrap"><b>${esc(season.name)}</b>${season.unofficial ? '<span class="chip warn">UNOFFICIAL GAME PRESET</span>' : ''}<span class="chip ${v.rulesVerified === 'official' ? 'good' : 'warn'}">Rules: ${esc(v.rulesVerified || 'unverified')}</span><span class="chip ${season.playersVerified ? 'good' : 'warn'}">Players: ${season.playersVerified ? 'verified' : 'demo / unverified'}</span></div>
    <p class="mut" style="margin:8px 0 0;font-size:13px">${esc(v.notes || '')}</p>${disclaimer ? `<p class="disclaimer" style="margin-top:8px">${esc(disclaimer)}</p>` : ''}</div>
    <table class="tbl"><tr><td>Auction purse / salary cap</td><td class="r"><b>${fmt(r.purse)}</b></td></tr><tr><td>Squad size (min – max)</td><td class="r"><b>${r.minSquad} – ${r.maxSquad}</b></td></tr><tr><td>Max overseas in squad</td><td class="r"><b>${r.maxOverseas}</b></td></tr><tr><td>Max overseas in playing XI</td><td class="r"><b>${r.maxOverseasXI}</b> <span class="mut">(informational)</span></td></tr>
    <tr><td>Base price ladder</td><td class="r">${r.basePrices.map(fmt).join(' · ')}</td></tr>
    <tr><td>Bid increments</td><td class="r">${r.incrementBrackets.map((b, i) => `${i ? fmt(r.incrementBrackets[i - 1].below) : '₹0'}–${b.below >= 100000 ? '∞' : fmt(b.below)}: +${fmt(b.step)}`).join('<br>')}</td></tr>
    <tr><td>Minimum-squad reserve</td><td class="r">${fmt(r.minBase)} per unfilled mandatory slot</td></tr>
    <tr><td>Retention</td><td class="r">${r.retention.enabled ? 'On' : 'Off'} <span class="mut">- ${esc(r.retention.note || '')}</span></td></tr>
    <tr><td>Right to Match</td><td class="r">${r.rtm.enabled ? 'On' : 'Off'} <span class="mut">- ${esc(r.rtm.note || '')}</span></td></tr>
    <tr><td>Unsold / accelerated round</td><td class="r">${r.acceleratedRound ? 'On' : 'Off'} <span class="mut">- ${esc(r.acceleratedNote || '')}</span></td></tr></table>
    <p class="mut" style="font-size:12.5px">Enforced by the server: no bid above purse; no bid that leaves too little money to fill the minimum squad at ${fmt(r.minBase)} per slot; no bids past max squad or the overseas limit; only one winner per lot.</p>`;
  },
};

// ====================================================================== LOBBY
const Lobby = {
  build(root) {
    root.innerHTML = `<div class="lobby">
    <div class="row sp wrap"><div><div class="mut" style="font-size:12px">ROOM</div><h2 id="lname"></h2></div><div style="text-align:right"><div class="mut" style="font-size:12px">ROOM CODE</div><div class="codebox" id="lcode"></div></div></div>
    <div class="card" style="margin-top:12px"><div class="row wrap"><input id="llink" readonly style="flex:1;min-width:220px"><button class="btn gold" id="copy">Copy link</button><button class="btn" id="share">Share…</button><a class="btn" id="wa" target="_blank" rel="noopener">WhatsApp</a><a class="btn" id="tg" target="_blank" rel="noopener">Telegram</a></div>
      <div class="mut" style="font-size:12px;margin-top:6px">Friends open the link, type a name and pick a franchise. Instagram: paste the link in a DM. <span id="pwnote"></span></div></div>
    <div class="cols" style="grid-template-columns:2fr 1fr;align-items:start">
      <div><div class="row sp wrap"><h3>Franchises <span class="mut" id="cnt" style="font-size:13px;font-family:inherit"></span></h3><div class="row wrap" id="hostassign"></div></div><div class="teamgrid" id="lteams"></div></div>
      <div><div class="card"><h3 style="font-size:15px">In the room</h3><div id="lmembers" style="margin-top:8px"></div>
        <div class="row" style="margin-top:12px"><button class="btn grow" id="readyBtn">Ready</button><button class="btn red sm" id="leave">Leave</button></div></div>
        <div class="card" style="margin-top:12px" id="hostPanel"></div></div></div>
    <div class="card" style="margin-top:14px" id="lrules"></div></div>`;
    $('#copy').onclick = () => { navigator.clipboard.writeText($('#llink').value).then(() => toast('Link copied - paste it in WhatsApp / Telegram / Instagram')); };
    $('#share').onclick = () => { if (navigator.share) navigator.share({ title: 'Join my IPL auction', text: 'Join my IPL Auction Arena room ' + App.s.code, url: $('#llink').value }); else $('#copy').click(); };
    $('#leave').onclick = () => { App.send({ t: 'leave' }); };
    this.built = false;
  },
  update() {
    const s = App.s, me = s.me, host = me.isHost;
    $('#lname').textContent = s.name; $('#lcode').textContent = s.code;
    const link = location.origin + '/room/' + s.code; $('#llink').value = link;
    $('#wa').href = 'https://wa.me/?text=' + encodeURIComponent('Join my IPL Auction Arena room! ' + link + (s.hasPassword ? ' (password needed - ask me)' : ''));
    $('#tg').href = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('Join my IPL auction');
    $('#pwnote').textContent = s.hasPassword ? 'This room has a password - share it separately.' : '';
    const mem = Object.fromEntries(s.members.map(m => [m.id, m]));
    const humans = s.teams.filter(t => t.memberId).length;
    $('#cnt').textContent = `${humans} friend${humans === 1 ? '' : 's'} playing · unclaimed seats stay empty${s.settings.useAI === true || (s.settings.useAI === 'auto' && humans < 2) ? ' (AI fills them while fewer than 2 friends)' : ''}`;
    $('#lteams').innerHTML = s.teams.map(t => {
      const T = TM[t.id], m = t.memberId && mem[t.memberId], mine = t.memberId === me.id;
      const taken = !!t.memberId;
      return `<div class="tcard ${mine ? 'mine' : ''}" style="${teamVars(T)}"><div class="row sp"><div>${Art.logo(T, 34)}</div><span class="chip ${taken ? (m && m.ready ? 'good' : 'warn') : ''}">${taken ? (m && m.ready ? 'READY' : 'NOT READY') : 'OPEN'}</span></div>
        <div class="owner"><div class="owner" data-state="${taken ? 'idle' : 'think'}" style="height:110px">${Art.owner(T)}</div></div><h3>${esc(T.name)}</h3>
        <div class="who">${taken ? `<b>${esc(m ? m.name : '?')}</b>${m && !m.connected ? ' <span class="mut">(offline)</span>' : ''}` : `<span class="mut">Open seat · sits out</span>`}</div>
        <div class="row" style="margin-top:6px">${mine ? '<button class="btn sm" data-rel="1">Release</button>' : (!taken ? `<button class="btn sm gold" data-claim="${t.id}">${me.teamId ? 'Switch here' : 'Take this team'}</button>` : '')}${host && taken && !mine ? `<button class="btn sm" data-unassign="${t.memberId}">Remove</button>` : ''}</div></div>`;
    }).join('');
    $$('[data-claim]').forEach(b => b.onclick = () => App.send({ t: 'claim', teamId: b.dataset.claim }));
    $$('[data-rel]').forEach(b => b.onclick = () => App.send({ t: 'claim', teamId: null }));
    $$('[data-unassign]').forEach(b => b.onclick = () => App.send({ t: 'assign', memberId: b.dataset.unassign, teamId: null }));
    $('#lmembers').innerHTML = s.members.map(m => `<div class="row sp" style="padding:5px 0;border-top:1px solid var(--line)"><div><span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${m.connected ? '#2ecc71' : '#666'}"></span> <b>${esc(m.name)}</b> ${m.id === s.hostId ? '<span class="chip warn">HOST</span>' : ''}${m.connected ? '' : ' <span class="chip bad">offline / left</span>'}<div class="mut" style="font-size:12px">${m.teamId ? esc(TM[m.teamId].name) : 'No team yet'}</div></div>
      <div class="row">${host && m.id !== me.id ? `<select data-asg="${m.id}" style="width:auto;padding:4px 6px;font-size:12px"><option value="">assign…</option>${TEAMS.map(t => `<option value="${t.id}">${t.id}</option>`).join('')}</select><button class="btn sm red" data-kick="${m.id}" title="Remove ${esc(m.name)} from the room">🚫 Remove</button>` : ''}</div></div>`).join('');
    $$('[data-asg]').forEach(sel => sel.onchange = () => { if (sel.value) App.send({ t: 'assign', memberId: sel.dataset.asg, teamId: sel.value }); });
    $$('[data-kick]').forEach(b => b.onclick = () => { if (confirm('Remove this player from the room?')) App.send({ t: 'kick', memberId: b.dataset.kick }); });
    $('#hostassign').innerHTML = host ? '<button class="btn sm" id="rand">🎲 Random assign</button>' : '';
    if (host) $('#rand').onclick = () => App.send({ t: 'randomAssign' });
    const rb = $('#readyBtn'); const mm = mem[me.id]; rb.textContent = mm && mm.ready ? 'Ready ✓ (tap to unready)' : 'I am ready'; rb.className = 'btn grow ' + (mm && mm.ready ? '' : 'gold'); rb.disabled = !me.teamId; rb.onclick = () => App.send({ t: 'ready', ready: !(mm && mm.ready) });
    this.hostPanel(s, host, mem);
    const rs = $('#retSave'); if (rs) { rs.onclick = () => { App.send({ t: 'retain', pids: $$('[data-ret]:checked').map(x => x.dataset.ret) }); toast('Retentions saved'); }; $$('[data-ret]').forEach(c => c.onchange = () => { const n = $('[data-ret]:checked').length; $('#retNote').textContent = n + '/' + s.settings.retentions + ' picked'; if (n > s.settings.retentions) { c.checked = false; toast('Retention limit reached', 'warn'); } }); }
    $('#lrules').innerHTML = this.retentionCard(s) + `<h3 style="font-size:15px;margin:14px 0 8px">Rules for this auction</h3>${s.customDiffs.length ? `<div class="disclaimer" style="margin-bottom:8px">Custom settings active (${s.customDiffs.join(', ')}) - these differ from the preset and are <b>unofficial game settings</b>.</div>` : ''}${Rules.html(s.rules, s.season, null)}<div class="mut" style="font-size:12px;margin-top:6px">Players loaded: <b>${App.catalog.length}</b> ${s.season.importLabel ? '(imported: ' + esc(s.season.importLabel) + ')' : ''}${s.season.playersVerified ? '' : ' - <span class="gold">demo / unverified data</span>'}</div>`;
  },
  retentionCard(s) {
    const me = s.teams.find(t => t.id === s.me.teamId), N = s.settings.retentions; if (!N) return ''; if (!me) return '<div class="disclaimer">Retentions are on: claim a franchise to pick the players you keep.</div>';
    const sl = s.retSlabs, picks = me.retainPicks || [], cands = App.catalog.filter(p => (p.iplTeams || [])[0] === me.id && p.available !== false).sort((a, b) => Market.marketScore(b) - Market.marketScore(a)).slice(0, 24);
    return `<div class="card" style="border-color:var(--gold)"><h3 style="font-size:15px">🔒 Retain players for ${me.id} <span class="mut" style="font-size:12px;font-family:inherit">up to ${N} · prices ${sl.slice(0, N).map(fmt).join(' / ')} in pick order</span></h3>
      <div class="mut" style="font-size:12px;margin:4px 0">Retained players join your squad before the auction and their price leaves your purse. ${s.settings.rtm ? 'You also get ' + s.settings.rtm + ' Right-to-Match card(s) to grab any of your old players back at the winning price.' : ''}</div>
      <div style="max-height:220px;overflow:auto">${cands.map(p => `<label class="trow"><input type="checkbox" data-ret="${p.id}" ${picks.includes(p.id) ? 'checked' : ''}><span style="color:${ROLE_COL[p.role]}">●</span> <b>${esc(p.name)}</b> <span class="mut">${ROLE[p.role]} · ${esc(p.cc)}${picks.includes(p.id) ? ' · ' + fmt(sl[picks.indexOf(p.id)]) : ''}</span></label>`).join('') || '<div class="mut">No players of yours from IPL 2025 in this pool.</div>'}</div>
      <button class="btn gold sm" id="retSave" style="margin-top:8px">Save retentions</button> <span class="mut" id="retNote" style="font-size:12px">${picks.length}/${N} picked</span></div>`;
  },
  hostPanel(s, host, mem) {
    const box = $('#hostPanel'); if (!host) { box.innerHTML = `<h3 style="font-size:15px">Waiting for host</h3><p class="mut">The host sets the rules and starts the auction. Pick a franchise and press <b>I am ready</b>.</p><div class="row wrap"><span class="chip">${esc(s.modes[s.settings.mode])}</span></div>`; return; }
    if (box.contains(document.activeElement) && box.dataset.built) { this.startState(s, mem); return; }
    const st = s.settings, r = s.rules; box.dataset.built = '1';
    box.innerHTML = `<h3 style="font-size:15px">Host controls</h3><div class="grid2" style="margin-top:8px">
    <div><label class="f">Mode</label><select id="sMode">${Object.entries(s.modes).map(([k, v]) => `<option value="${k}" ${k === st.mode ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
    <div><label class="f">Players in pool (0 = all)</label><input id="sPool" type="number" min="0" value="${st.poolSize}"><label class="row" style="margin-top:4px;font-size:12px"><input type="checkbox" id="sBest" style="width:auto" ${st.poolBest ? 'checked' : ''}> best players only</label></div>
    <div><label class="f">Purse (₹ Cr)</label><input id="sPurse" type="number" min="5" value="${r.purse / 100}"></div>
    <div><label class="f">Squad min / max</label><div class="row"><input id="sMin" type="number" value="${r.minSquad}"><input id="sMax" type="number" value="${r.maxSquad}"></div></div>
    <div><label class="f">Max overseas</label><input id="sOs" type="number" value="${r.maxOverseas}"></div>
    <div><label class="f">Bid countdown (s)</label><input id="sBid" type="number" value="${st.bidSeconds}"></div>
    <div><label class="f">Reset after bid (s)</label><input id="sReset" type="number" value="${st.resetSeconds}"></div>
    <div><label class="f">Going once/twice gap (s)</label><input id="sGo" type="number" step="0.5" value="${st.goingSeconds}"></div><div><label class="f">AI speed × (lower = slower)</label><input id="sAi" type="number" step="0.25" value="${st.aiSpeed}"></div></div>
    <div style="margin-top:8px"><label class="f">AI franchises in the auction</label><select id="sAI"><option value="auto" ${st.useAI === 'auto' ? 'selected' : ''}>Auto - only if fewer than 2 friends play</option><option value="true" ${st.useAI === true ? 'selected' : ''}>Always add AI teams for open seats</option><option value="false" ${st.useAI === false ? 'selected' : ''}>Never - friends only</option></select></div>
    <div class="grid2" style="margin-top:8px"><div><label class="f">🔒 Retentions per friend</label><input id="sRet" type="number" min="0" max="3" value="${st.retentions}"></div><div><label class="f">🃏 Right-to-Match cards</label><input id="sRtm" type="number" min="0" max="3" value="${st.rtm}"></div></div>
    <div class="grid2" style="margin-top:8px"><div><label class="f">🎭 Mystery lots</label><input id="sMys" type="number" min="0" max="6" value="${st.mystery}"></div><div><label class="f">⏱ Faster clock, final lots</label><select id="sPre"><option value="true" ${st.pressure ? 'selected' : ''}>On</option><option value="false" ${!st.pressure ? 'selected' : ''}>Off</option></select></div></div>
    <label class="row" style="margin-top:8px"><input type="checkbox" id="sAcc" style="width:auto" ${r.acceleratedRound ? 'checked' : ''}> Accelerated round for unsold players</label>
    <div class="row wrap" style="margin-top:10px"><button class="btn sm" id="sSave">Apply settings</button><label class="btn sm" style="cursor:pointer">Import players…<input id="sFile" type="file" accept=".json,.csv" hidden></label><button class="btn sm" id="sReset2">Use bundled list</button></div>
    <div class="mut" style="font-size:11.5px;margin-top:4px">Import JSON or CSV: name, role (BAT/BOWL/AR/WK), country, basePriceCr (or basePriceLakh) [+ capped, overseas, tier 1-5, age, batting, bowling, photo].</div>
    <button class="btn gold" id="startBtn" style="width:100%;margin-top:12px;padding:14px;font-size:17px">▶ Start auction</button><div class="mut" id="startNote" style="font-size:12px;margin-top:6px"></div>`;
    $('#sSave').onclick = () => { App.send({ t: 'settings', settings: { mode: $('#sMode').value, poolSize: $('#sPool').value, poolBest: $('#sBest').checked, mystery: $('#sMys').value, retentions: $('#sRet').value, rtm: $('#sRtm').value, pressure: $('#sPre').value === 'true', useAI: $('#sAI').value === 'auto' ? 'auto' : $('#sAI').value === 'true', purseCr: $('#sPurse').value, minSquad: $('#sMin').value, maxSquad: $('#sMax').value, maxOverseas: $('#sOs').value, bidSeconds: $('#sBid').value, resetSeconds: $('#sReset').value, aiSpeed: $('#sAi').value, goingSeconds: $('#sGo').value, acceleratedRound: $('#sAcc').checked } }); toast('Settings applied'); };
    $('#sMode').onchange = () => { const m = $('#sMode').value; const P = s.presetRules || {}; if (m === 'mini') { $('#sPool').value = 70; $('#sPurse').value = 60; $('#sMin').value = 8; $('#sMax').value = 14; $('#sOs').value = 5; } else if (m === 'full') { $('#sPool').value = 0; $('#sPurse').value = P.purse / 100; $('#sMin').value = P.minSquad; $('#sMax').value = P.maxSquad; $('#sOs').value = P.maxOverseas; } if (m === 'practice') toast('Practice: claim one team, the other nine are AI'); if (m === 'all_friends') toast('All Friends: every franchise needs a human'); };
    $('#sReset2').onclick = () => App.send({ t: 'resetPlayers' });
    $('#sFile').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { const txt = await f.text(); const rows = f.name.endsWith('.csv') ? parseCSV(txt) : (() => { const j = JSON.parse(txt); return Array.isArray(j) ? j : j.players; })(); App.send({ t: 'importPlayers', rows, label: f.name }); toast('Importing ' + rows.length + ' players…'); } catch (err) { toast('Could not read file: ' + err.message, 'err'); } };
    $('#startBtn').onclick = () => { $('#sSave').click(); setTimeout(() => App.send({ t: 'start' }), 150); };
    this.startState(s, mem);
  },
  startState(s) {
    const n = $('#startNote'); if (!n) return; const humans = s.teams.filter(t => t.memberId).length;
    const mode = s.settings.mode; let note = `${humans} human team(s), ${10 - humans} AI team(s).`;
    note = humans < 2 ? 'Only one friend: AI franchises will join the auction so you have someone to bid against.' : `${humans} friends play. Only their franchises take part in the auction and the season.`;
    const wait = s.members.filter(m => m.teamId && m.id !== s.hostId && !m.ready); if (wait.length) note += '  ⏳ Not ready yet: ' + wait.map(m => m.name + (m.connected ? '' : ' (offline - you can remove them)')).join(', ') + '.'; else if (humans > 1) note += '  ✅ Everyone is ready.';
    n.textContent = note;
  },
};
function parseCSV(txt) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++) { const c = txt[i];
    if (q) { if (c === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && txt[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; } else cur += c; }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] || '').trim()])));
}

// Connect only after every script has run (a fast server reply must not arrive before hall.js / chat.js exist).
if (document.readyState === 'complete') connect(); else window.addEventListener('load', connect);
