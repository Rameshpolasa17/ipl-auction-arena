// Server-authoritative auction room. All money is in lakh (1 crore = 100 lakh).
// Node is single-threaded and every command runs to completion, so bid handling is atomic:
// the first valid bid for a given (lot, amount) wins, later ones are rejected as stale.
const crypto = require('crypto');
const { TEAMS } = require('./teams');
const AI = require('./ai');
const Tour = require('./tournament');
const Manual = require('./manual');
const TStats = require('../public/tstats.js');

function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function hashSeed(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const MODES = {
  full: { label: 'Full IPL Auction', ai: null },
  mini: { label: 'Mini Auction', ai: null },
  custom: { label: 'Custom Auction', ai: null },
  friends_vs_ai: { label: 'Friends vs AI', ai: null },
  all_friends: { label: 'All Friends Mode', ai: null },
  practice: { label: 'Practice Mode', ai: null },
};

function incrementFor(rules, current) {
  for (const b of rules.incrementBrackets) if (current < b.below) return b.step;
  return rules.incrementBrackets[rules.incrementBrackets.length - 1].step;
}

class Room {
  constructor(o) {
    this.code = o.code;
    this.name = o.name || 'IPL Auction';
    this.password = o.password || '';
    this.isPublic = !!o.isPublic;
    this.hostId = o.hostId;
    this.createdAt = Date.now();
    this.seasonId = o.season.id;
    this.seasonName = o.season.name;
    this.verification = o.season.verification || {};
    this.unofficialPreset = !!o.season.unofficial;
    this.presetRules = JSON.parse(JSON.stringify(o.season.rules));
    this.rules = JSON.parse(JSON.stringify(o.season.rules));
    this.playersVerified = !!o.season.playersVerified;
    this.allPlayers = o.players;                       // full catalogue for this room
    this.settings = Object.assign({ retentions: 0, rtm: 0, rtmSeconds: 10, pressure: true, mystery: 2, useAI: 'auto', poolBest: false, mode: 'friends_vs_ai', poolSize: 0, bidSeconds: 30, resetSeconds: 20, goingSeconds: 3.5, introSeconds: 6, soldSeconds: 6, aiSpeed: 1, humanOnly: false }, o.season.settings || {}, o.settings || {});
    this.members = {};                                // memberId -> {id,name,teamId,ready,connected,joinedAt}
    this.teams = {};
    for (const t of TEAMS) this.teams[t.id] = { id: t.id, memberId: null, persona: 'balanced', purse: 0, squad: [], autoMax: 0 };
    this.phase = 'lobby';                             // lobby | intro | bidding | sold | unsold | finished
    this.paused = false; this.pauseAt = 0;
    this.pool = []; this.byId = {}; this.order = []; this.idx = -1; this.round = 1;
    this.lot = null;
    this.sales = []; this.unsold = []; this.finalUnsold = []; this.bidLog = []; this.events = []; this.wars = [];
    this.results = null;
    this.chat = []; this._chatPending = []; this.chatSeq = 0; this.muted = {};
    this.seq = 0;
    this.rngSeed = hashSeed(this.code + Date.now());
    this._pending = [];                               // events emitted since last broadcast
  }

  rng() { this._r = this._r || mulberry(this.rngSeed); return this._r(); }

  // ----- members -----
  addMember(name, id) {
    id = id || crypto.randomBytes(4).toString('hex');
    const m = { id, name: String(name || 'Guest').slice(0, 20), teamId: null, ready: false, connected: true, joinedAt: Date.now() };
    this.members[id] = m; return m;
  }
  humanTeamIds() { return Object.values(this.teams).filter(t => t.memberId).map(t => t.id); }
  aiTeamIds() { return TEAMS.map(t => t.id).filter(id => !this.teams[id].memberId); }

  claimTeam(memberId, teamId) {
    if (this.phase !== 'lobby') return 'Teams are locked once the auction starts';
    const m = this.members[memberId]; if (!m) return 'Unknown member';
    if (teamId === null) { if (m.teamId) { this.teams[m.teamId].memberId = null; m.teamId = null; m.ready = false; } return null; }
    const t = this.teams[teamId]; if (!t) return 'Unknown team';
    if (t.memberId && t.memberId !== memberId) return 'Team already taken';
    if (m.teamId) this.teams[m.teamId].memberId = null;
    t.memberId = memberId; m.teamId = teamId; return null;
  }
  assign(hostId, memberId, teamId) {
    if (hostId !== this.hostId) return 'Only the host can assign teams';
    if (this.phase !== 'lobby') return 'Teams are locked';
    const m = this.members[memberId]; if (!m) return 'Unknown member';
    if (teamId) { const t = this.teams[teamId]; if (!t) return 'Unknown team'; if (t.memberId && t.memberId !== memberId) { const o = this.members[t.memberId]; if (o) o.teamId = null; } }
    if (m.teamId) this.teams[m.teamId].memberId = null;
    m.teamId = teamId || null; m.ready = false;
    if (teamId) this.teams[teamId].memberId = memberId;
    return null;
  }
  randomAssign(hostId) {
    if (hostId !== this.hostId) return 'Only the host can assign teams';
    if (this.phase !== 'lobby') return 'Teams are locked';
    const ms = Object.values(this.members).filter(m => m.connected !== false || true);
    for (const t of Object.values(this.teams)) t.memberId = null;
    for (const m of ms) { m.teamId = null; m.ready = false; }
    const ids = TEAMS.map(t => t.id).sort(() => Math.random() - 0.5);
    ms.slice(0, 10).forEach((m, i) => { m.teamId = ids[i]; this.teams[ids[i]].memberId = m.id; });
    return null;
  }
  removeMember(memberId) {
    const m = this.members[memberId]; if (!m) return;
    if (m.teamId && this.phase === 'lobby') this.teams[m.teamId].memberId = null;
    if (this.phase === 'lobby') delete this.members[memberId];
    else { m.connected = false; }
  }

  // The last 20% of lots run on a faster clock (pressure).
  clock() { return this.settings.pressure && this.order.length && this.idx / this.order.length >= 0.8 ? 0.65 : 1; }
  bluff(teamId) {
    const l = this.lot, t = this.teams[teamId]; if (!t || !l || this.phase !== 'bidding' || this.paused) return 'Not now';
    if ((t.bluffs || 0) >= 3) return 'No bluffs left (3 per auction)'; l.bluffed = l.bluffed || []; if (l.bluffed.includes(teamId)) return 'One bluff per player';
    l.bluffed.push(teamId); t.bluffs = (t.bluffs || 0) + 1; this.emit({ e: 'bluff', teamId, ms: 4500 }); return null;
  }
  // ----- trades between friends (after the auction, before the season) -----
  tradeOpen() { return this.phase === 'finished' && !this.tournament && !this.manual; }
  tradeCheck(o) {
    const A = this.teams[o.from], B = this.teams[o.to], R = this.rules; if (!A || !B || A.active === false || B.active === false || !A.memberId || !B.memberId || o.from === o.to) return 'Pick another friend to trade with';
    if (!o.give.length && !o.get.length) return 'Offer at least one player';
    if (!o.give.every(p => A.squad.some(s => s.pid === p)) || !o.get.every(p => B.squad.some(s => s.pid === p))) return 'A player in the offer is no longer in that squad';
    const newA = A.squad.filter(s => !o.give.includes(s.pid)).concat(B.squad.filter(s => o.get.includes(s.pid))), newB = B.squad.filter(s => !o.get.includes(s.pid)).concat(A.squad.filter(s => o.give.includes(s.pid)));
    const os = (sq) => sq.filter(s => (this.byId[s.pid] || {}).overseas).length;
    if (newA.length > R.maxSquad || newB.length > R.maxSquad) return 'That would exceed the squad limit'; if (os(newA) > R.maxOverseas || os(newB) > R.maxOverseas) return 'That would exceed the overseas limit';
    if (A.purse - o.cash < 0 || B.purse + o.cash < 0) return 'Not enough purse for the cash part';
    return { newA, newB };
  }
  tradeImpact(o) { const c = this.tradeCheck(o); if (typeof c === 'string') return null; return { from: [this.teamScore(o.from).rating, this.teamScore(o.from, c.newA).rating], to: [this.teamScore(o.to).rating, this.teamScore(o.to, c.newB).rating] }; }
  offerTrade(memberId, d) {
    if (!this.tradeOpen()) return 'Trades are open after the auction and before the season'; const m = this.members[memberId]; if (!m || !m.teamId) return 'You need a franchise to trade';
    const o = { id: (this.tradeSeq = (this.tradeSeq || 0) + 1), from: m.teamId, to: String(d.to || ''), give: [...new Set((d.give || []).map(String))], get: [...new Set((d.get || []).map(String))], cash: Math.round(+d.cash || 0), status: 'open', at: Date.now() };
    const c = this.tradeCheck(o); if (typeof c === 'string') return c;
    if ((this.trades || []).filter(t => t.status === 'open' && t.from === o.from).length >= 3) return 'You already have 3 open offers';
    o.impact = this.tradeImpact(o); (this.trades = this.trades || []).push(o); if (this.trades.length > 40) this.trades.shift();
    this.sysChat('🔁 ' + o.from + ' offered a trade to ' + o.to); return null;
  }
  respondTrade(memberId, id, accept) {
    const o = (this.trades || []).find(t => t.id === +id && t.status === 'open'); if (!o) return 'That offer is no longer open'; const m = this.members[memberId]; if (!m) return 'Join first';
    if (m.teamId !== o.to && m.teamId !== o.from) return 'Not your offer';
    if (!accept) { o.status = m.teamId === o.from ? 'cancelled' : 'declined'; return null; }
    if (m.teamId !== o.to) return 'Only the other friend can accept'; if (!this.tradeOpen()) return 'Trades are closed';
    const c = this.tradeCheck(o); if (typeof c === 'string') { o.status = 'void'; return c; }
    const A = this.teams[o.from], B = this.teams[o.to]; A.squad = c.newA; B.squad = c.newB; A.purse -= o.cash; B.purse += o.cash; o.status = 'accepted';
    for (const x of this.trades) if (x.status === 'open' && (x.give.some(p => o.give.includes(p) || o.get.includes(p)) || x.get.some(p => o.give.includes(p) || o.get.includes(p)))) x.status = 'void';
    this.results = this.computeResults();
    const nm = (ids) => ids.map(p => (this.byId[p] || {}).name).join(', ') || 'nobody';
    this.sysChat('🔁 TRADE DONE: ' + o.from + ' gets ' + nm(o.get) + ' · ' + o.to + ' gets ' + nm(o.give) + (o.cash ? ' · cash ₹' + Math.abs(o.cash) / 100 + ' Cr ' + (o.cash > 0 ? o.from + '→' + o.to : o.to + '→' + o.from) : '')); return null;
  }
  // ----- chat (text, system lines; reactions/sfx are relayed by the server and not stored) -----
  addChat(msg) { msg.id = ++this.chatSeq; msg.at = Date.now(); this.chat.push(msg); if (this.chat.length > 150) this.chat.shift(); this._chatPending.push(msg); return msg; }
  sysChat(text) { this.addChat({ k: 'sys', text: String(text).slice(0, 220) }); }
  sendChat(memberId, text, to) {
    const m = this.members[memberId]; if (!m) return 'Join the room first';
    if (this.muted[memberId]) return 'The host has muted you';
    text = String(text || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 240); if (!text) return null;
    const now = Date.now(); if (m._lastChat && now - m._lastChat < 700) return 'Slow down a little';
    m._lastChat = now;
    this.addChat({ k: 'msg', from: memberId, name: m.name, teamId: m.teamId || null, text, to: to && this.teams[to] ? to : null }); return null;
  }
  mute(hostId, memberId, on) { if (hostId !== this.hostId) return 'Only the host can mute'; if (memberId === this.hostId) return null; if (on) this.muted[memberId] = true; else delete this.muted[memberId]; this.sysChat(`${(this.members[memberId] || {}).name || 'A player'} was ${on ? 'muted' : 'unmuted'} by the host`); return null; }
  drainChat() { const p = this._chatPending; this._chatPending = []; return p; }

  // ----- retentions (pick before the auction among your franchise's 2025 players) -----
  retSlabs() { const k = this.rules.purse / 12500; return [1800, 1400, 1100].map(x => Math.round(x * k / 5) * 5); }
  retain(memberId, pids) {
    if (this.phase !== 'lobby') return 'Retentions are picked in the lobby'; const m = this.members[memberId]; if (!m || !m.teamId) return 'Pick a franchise first'; const t = this.teams[m.teamId], R = this.rules;
    const max = Math.min(this.settings.retentions, R.maxSquad - 1); pids = [...new Set((pids || []).map(String))]; if (pids.length > max) return 'You can retain at most ' + max;
    const taken = new Set(Object.values(this.teams).filter(x => x.id !== t.id).flatMap(x => x.retainPicks || []));
    for (const id of pids) { const p = this.allPlayers.find(x => x.id === id); if (!p) return 'Unknown player'; if ((p.iplTeams || [])[0] !== t.id) return p.name + ' did not play for ' + t.id + ' in IPL 2025'; if (taken.has(id)) return p.name + ' is already retained'; }
    if (pids.filter(id => this.allPlayers.find(x => x.id === id).overseas).length > R.maxOverseas) return 'Too many overseas retentions';
    t.retainPicks = pids; m.ready = false; return null;
  }
  // ----- settings -----
  setSettings(hostId, s) {
    if (hostId !== this.hostId) return 'Only the host can change settings';
    if (this.phase !== 'lobby') return 'Settings are locked after start';
    const n = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    const st = this.settings;
    if (s.mode && MODES[s.mode]) st.mode = s.mode;
    if (s.poolBest !== undefined) st.poolBest = !!s.poolBest;
    if (s.liveBallMs !== undefined) st.liveBallMs = Math.round(n(s.liveBallMs, 5, 2000, st.liveBallMs || 450));
    if (s.retentions !== undefined) st.retentions = Math.round(n(s.retentions, 0, 3, st.retentions));
    if (s.rtm !== undefined) st.rtm = Math.round(n(s.rtm, 0, 3, st.rtm));
    if (s.pressure !== undefined) st.pressure = !!s.pressure;
    if (s.mystery !== undefined) st.mystery = Math.round(n(s.mystery, 0, 6, st.mystery));
    if (s.useAI !== undefined) st.useAI = s.useAI === 'auto' ? 'auto' : !!s.useAI;
    st.poolSize = Math.round(n(s.poolSize, 0, 2000, st.poolSize));
    st.bidSeconds = n(s.bidSeconds, 5, 60, st.bidSeconds);
    st.resetSeconds = n(s.resetSeconds, 3, 40, st.resetSeconds);
    st.introSeconds = n(s.introSeconds, 1, 10, st.introSeconds);
    st.goingSeconds = n(s.goingSeconds, 0.4, 8, st.goingSeconds);
    st.soldSeconds = n(s.soldSeconds, 1, 12, st.soldSeconds);
    st.aiSpeed = n(s.aiSpeed, 0.3, 4, st.aiSpeed);
    const r = this.rules;
    if (s.purseCr !== undefined) r.purse = Math.round(n(s.purseCr, 5, 2000, r.purse / 100) * 100);
    if (s.minSquad !== undefined) r.minSquad = Math.round(n(s.minSquad, 1, 40, r.minSquad));
    if (s.maxSquad !== undefined) r.maxSquad = Math.round(n(s.maxSquad, r.minSquad, 60, r.maxSquad));
    if (r.maxSquad < r.minSquad) r.maxSquad = r.minSquad;
    if (s.maxOverseas !== undefined) r.maxOverseas = Math.round(n(s.maxOverseas, 0, 25, r.maxOverseas));
    if (s.acceleratedRound !== undefined) r.acceleratedRound = !!s.acceleratedRound;
    return null;
  }
  customRules() {
    const a = this.rules, b = this.presetRules, diffs = [];
    for (const k of ['purse', 'minSquad', 'maxSquad', 'maxOverseas', 'acceleratedRound']) if (a[k] !== b[k]) diffs.push(k);
    return diffs;
  }
  setPlayers(hostId, players, label) {
    if (hostId !== this.hostId) return 'Only the host can import players';
    if (this.phase !== 'lobby') return 'Locked after start';
    const clean = normalizePlayers(players);
    if (clean.error) return clean.error;
    this.allPlayers = clean.players; this.playersVerified = false; this.importLabel = label || 'Imported list';
    return null;
  }

  // ----- lifecycle -----
  start(hostId) {
    if (hostId !== this.hostId) return 'Only the host can start';
    if (this.phase !== 'lobby') return 'Already started';
    const humans = this.humanTeamIds();
    if (!humans.length) return 'Assign at least one human team (or play Practice mode)';
    for (const id of humans) { const m = this.members[this.teams[id].memberId]; if (m && m.id !== this.hostId && !m.ready) return `${m.name} is not ready`; }
    const rng = mulberry(this.rngSeed);
    // Only the franchises friends picked take part. AI franchises join the auction only when fewer than 2 friends play (or the host adds them).
    this.useAI = this.settings.useAI === 'auto' || this.settings.useAI === undefined ? humans.length < 2 : !!this.settings.useAI;
    const personas = AI.assignPersonas(this.aiTeamIds(), rng);
    for (const t of Object.values(this.teams)) { t.purse = this.rules.purse; t.squad = []; t.autoMax = 0; t.bluffs = 0; t.rtm = this.settings.rtm || 0; t.active = !!t.memberId || this.useAI; if (personas[t.id]) t.persona = personas[t.id]; }
    // Build pool
    let list = this.allPlayers.filter(p => p.available !== false);
    this.byId = {}; for (const p of this.allPlayers) { p.adj = (this.prog || {})[p.name] || 0; this.byId[p.id] = p; }
    if (this.settings.poolSize && this.settings.poolSize < list.length) {
      // keep the best of each tier proportionally: sort by tier desc then take, preserves star power
      if (this.settings.poolBest) list = list.map(x => [AI.marketScore(x) + rng() * 0.06, x]).sort((a, b) => b[0] - a[0]).map(x => x[1]).slice(0, this.settings.poolSize); // best of the best
      else list = list.map(x => [rng(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, this.settings.poolSize);
    }
    // retained players go straight into their squads at the slab prices and leave the pool
    const slabs = this.retSlabs(), retained = new Set();
    for (const t of Object.values(this.teams)) { if (!t.active || !t.memberId) { t.retainPicks = []; continue; } (t.retainPicks || []).slice(0, this.settings.retentions).forEach((pid, i) => { const p = this.byId[pid]; if (!p) return; t.squad.push({ pid, price: slabs[i], round: 0, retained: true }); t.purse -= slabs[i]; retained.add(pid); }); }
    list = list.filter(p => !retained.has(p.id));
    this.pool = list;
    this.order = buildOrder(list, rng).map(p => p.id);
    const mcount = Math.min(this.settings.mystery || 0, Math.max(0, this.order.length - 2)); this.mysterySet = new Set(); while (this.mysterySet.size < mcount) this.mysterySet.add(this.order[1 + Math.floor(this.rng() * (this.order.length - 1))]);
    this.round = 1; this.idx = -1; this.sales = []; this.unsold = []; this.finalUnsold = []; this.bidLog = []; this.wars = []; this.results = null; this.seq = 0;
    this.phase = 'intro'; this.paused = false;
    this.emit({ e: 'start' });
    this.nextLot(Date.now(), true);
    return null;
  }
  pause(hostId) {
    if (hostId !== this.hostId) return 'Only the host can pause';
    if (this.paused || !['intro', 'bidding', 'sold', 'unsold', 'rtm'].includes(this.phase)) return 'Nothing to pause';
    this.paused = true; this.pauseAt = Date.now(); this.emit({ e: 'pause' }); return null;
  }
  resume(hostId) {
    if (hostId !== this.hostId) return 'Only the host can resume';
    if (!this.paused) return 'Not paused';
    const d = Date.now() - this.pauseAt; this.paused = false;
    if (this.lot) { if (this.lot.rtm) this.lot.rtm.until += d; for (const k of ['endsAt', 'phaseUntil']) if (this.lot[k]) this.lot[k] += d; for (const q of this.lot.aiQueue) q.at += d; if (this.lot.autoAt) this.lot.autoAt += d; }
    this.emit({ e: 'resume' }); return null;
  }
  restart(hostId) {
    if (hostId !== this.hostId) return 'Only the host can restart';
    this.phase = 'lobby'; this.paused = false; this.lot = null; this.results = null; this.tournament = null; this.manual = null; this._mm = null; this.trades = []; this.plans = {}; this.predictions = {}; this.seasonNo = (this.seasonNo || 1) + 1; this.sales = []; this.unsold = []; this.finalUnsold = []; this.bidLog = []; this.wars = []; this.idx = -1;
    for (const t of Object.values(this.teams)) { t.purse = 0; t.squad = []; t.autoMax = 0; t.retainPicks = []; }
    for (const m of Object.values(this.members)) m.ready = false;
    this.rngSeed = hashSeed(this.code + Date.now()); this._r = null;
    this.emit({ e: 'restart' }); return null;
  }
  endNow(hostId) {
    if (hostId !== this.hostId) return 'Only the host can end the auction';
    if (!['intro', 'bidding', 'sold', 'unsold', 'rtm'].includes(this.phase)) return 'Not running';
    this.finish(); return null;
  }
  // Host: drop several upcoming players from the queue at once (they count as unsold and are not re-offered).
  skipPlayers(hostId, pids) {
    if (hostId !== this.hostId) return 'Only the host can skip players';
    if (!['intro', 'bidding', 'sold', 'unsold', 'rtm'].includes(this.phase)) return 'Not running';
    const want = new Set((pids || []).map(String)), tail = this.order.slice(this.idx + 1), hidden = (id) => this.round === 1 && this.mysterySet && this.mysterySet.has(id);
    const cut = tail.filter(id => want.has(id) && !hidden(id)); if (!cut.length) return 'Select some upcoming players first';
    const cs = new Set(cut); this.order = this.order.slice(0, this.idx + 1).concat(tail.filter(id => !cs.has(id)));
    (this.finalUnsold = this.finalUnsold || []).push(...cut); this.sysChat('⏭ Host skipped ' + cut.length + ' player' + (cut.length === 1 ? '' : 's') + ' without bidding'); return null;
  }
  skipLot(hostId) {
    if (hostId !== this.hostId) return 'Only the host can skip';
    if (this.phase !== 'bidding' || this.paused) return 'Cannot skip now';
    if (this.lot.bidder) return 'A bid is already placed; let it finish';
    this.closeLot(Date.now()); return null;
  }

  // ----- helpers for rules -----
  squadInfo(teamId) {
    const t = this.teams[teamId]; const c = AI.counts(t.squad, this.byId);
    return { n: c.n, overseas: c.overseas, role: c };
  }
  // Highest single bid a team may place right now without making the legal minimum squad impossible.
  maxBid(teamId) {
    const t = this.teams[teamId], n = t.squad.length, r = this.rules;
    const mustAfter = Math.max(0, r.minSquad - (n + 1));
    return t.purse - mustAfter * r.minBase;
  }
  canBid(teamId, player, amount) {
    const t = this.teams[teamId], r = this.rules; if (!t) return 'Unknown team';
    if (t.active === false) return 'Not in this auction';
    if (t.squad.length >= r.maxSquad) return 'Squad is full';
    if (player.overseas && this.squadInfo(teamId).overseas >= r.maxOverseas) return 'Overseas limit reached';
    if (amount > t.purse) return 'Not enough purse';
    if (amount > this.maxBid(teamId)) return 'Would make minimum squad impossible';
    return null;
  }
  isAi(teamId) { return !this.teams[teamId].memberId; }
  nextBidAmount() { const l = this.lot; if (!l) return 0; return l.bidder ? l.current + incrementFor(this.rules, l.current) : l.base; }

  emit(ev) { ev.seq = ++this.seq; ev.at = Date.now(); this._pending.push(ev); this.events.push(ev); if (this.events.length > 80) this.events.shift(); }
  drain() { const p = this._pending; this._pending = []; return p; }

  // ----- lots -----
  nextLot(now, first) {
    this.idx++;
    if (this.idx >= this.order.length) {
      if (this.round === 1 && this.rules.acceleratedRound && this.unsold.length) {
        this.round = 2; this.order = this.unsold.slice(); this.unsold = []; this.idx = 0; this.emit({ e: 'round2', n: this.order.length });
      } else { this.flushSkips(); return this.finish(); }
    }
    // End when every team's squad is full
    if (Object.values(this.teams).filter(t => t.active !== false).every(t => t.squad.length >= this.rules.maxSquad)) return this.finish();
    const pid = this.order[this.idx], p = this.byId[pid];
    // Nobody can legally sign him at base price (overseas slots, squads or purses full): straight to unsold, no time wasted.
    if (!this.biddable(p)) { (this.finalUnsold = this.finalUnsold || []).push(pid); /* unsignable now means unsignable later: not re-offered in round 2 */ this._skip = this._skip || { n: 0, os: 0 }; this._skip.n++; if (p.overseas) this._skip.os++; return this.nextLot(now); }
    this.flushSkips();
    this.lot = { pid, base: p.base, current: 0, bidder: null, bids: [], endsAt: 0, phaseUntil: now + this.settings.introSeconds * 1000, passed: [], aiQueue: [], aiMax: {}, auto: null, autoAt: 0, shortened: false, going: 0, mystery: !!(this.mysterySet && this.mysterySet.has(pid)) && this.round === 1, hype: (this.rules.hypeMin || 0) + (1 - (this.rules.hypeMin || 0)) * Math.pow(this.rng(), 3), no: this.idx + 1, round: this.round };
    this.phase = 'intro';
    this.emit({ e: 'intro', pid: this.lot.mystery ? null : pid, mystery: this.lot.mystery, round: this.round });
  }
  biddable(p) { return Object.values(this.teams).some(t => t.active !== false && !this.canBid(t.id, p, p.base)); }
  flushSkips() { const k = this._skip; if (!k || !k.n) return; this._skip = null; this.emit({ e: 'autoskip', n: k.n, os: k.os }); if (this._skipSaid && k.n < 5) return; this._skipSaid = true; this.sysChat(`⏭ ${k.n} player${k.n === 1 ? '' : 's'} went straight to unsold${k.os ? ` (${k.os} overseas: every franchise's overseas slots are full)` : ''} - nobody can sign them.`); }
  startBidding(now) {
    this.phase = 'bidding';
    const l = this.lot; l.endsAt = now + this.settings.bidSeconds * 1000 * this.clock(); l.phaseUntil = 0;
    if (this.clock() < 1 && !this._pressureSaid) { this._pressureSaid = true; this.emit({ e: 'pressure' }); this.sysChat('⏱️ Final lots: the clock is faster now!'); }
    this.emit({ e: 'open', pid: l.mystery ? null : l.pid, mystery: l.mystery });
    this.scheduleAi(now, null);
    this.checkNoContenders(now);
  }

  // Teams that could still raise the current bid
  contenders() {
    const l = this.lot, p = this.byId[l.pid], amt = this.nextBidAmount(), out = [];
    for (const id of Object.keys(this.teams)) {
      if (id === l.bidder || l.passed.includes(id)) continue;
      if (this.canBid(id, p, amt)) continue;
      out.push(id);
    }
    return out;
  }
  // When every human has passed (or cannot bid) and no human holds the bid, the AI franchises settle the lot instantly.
  fastResolve(now) {
    const l = this.lot, p = this.byId[l.pid];
    const live = this.contenders().filter(id => this.isAi(id));
    const val = (id) => { if (l.aiMax[id] === undefined) l.aiMax[id] = AI.valuation({ persona: this.teams[id].persona, player: p, team: this.teams[id], rules: this.rules, byId: this.byId, maxLegal: this.maxBid(id), hype: l.hype, round: l.round }, () => this.rng()); return l.aiMax[id]; };
    const next = this.nextBidAmount();
    const cands = live.map(id => ({ id, v: val(id) })).filter(c => c.v >= next).sort((a, b) => b.v - a.v || this.rng() - 0.5);
    this.emit({ e: 'fast' });
    if (cands.length) {
      const win = cands[0], second = cands[1];
      // classic auction outcome: winner pays one step above the runner-up's limit (or the opening price if unopposed)
      let target = second ? Math.min(win.v, second.v + incrementFor(this.rules, second.v)) : next;
      let amt = next, who = win.id, other = second ? second.id : null, last = null;
      while (true) {
        const nxt = amt + incrementFor(this.rules, amt);
        const bidder = who;
        l.bids.push({ teamId: bidder, amount: amt, t: now }); this.bidLog.push({ lot: l.no, round: l.round, pid: l.pid, teamId: bidder, amount: amt, t: now });
        last = { teamId: bidder, amount: amt };
        if (nxt > target || !other) break;
        amt = nxt; who = who === win.id ? other : win.id;
      }
      // make sure the winner holds the final bid
      if (last.teamId !== win.id) { amt = last.amount + incrementFor(this.rules, last.amount); if (amt <= win.v) { l.bids.push({ teamId: win.id, amount: amt, t: now }); this.bidLog.push({ lot: l.no, round: l.round, pid: l.pid, teamId: win.id, amount: amt, t: now }); last = { teamId: win.id, amount: amt }; } else last = { teamId: last.teamId, amount: last.amount }; }
      const prev = l.bidder; l.bidder = last.teamId; l.current = last.amount;
      this.emit({ e: 'bid', teamId: l.bidder, amount: l.current, prev, pid: l.mystery ? null : l.pid, auto: true });
    }
    l.shortened = true; this.closeLot(now);
  }
  humansLive() { const l = this.lot; return this.contenders().some(id => !this.isAi(id)) || (l.bidder && !this.isAi(l.bidder)); }
  checkNoContenders(now) {
    const l = this.lot; if (this.phase !== 'bidding' || l.shortened) return;
    if (!this.humansLive()) return this.fastResolve(now);
    const live = this.contenders().filter(id => !this.isAi(id) || (l.aiMax[id] === undefined || l.aiMax[id] >= this.nextBidAmount()));
    // Humans are always live until they pass; AIs are live while their valuation covers the next bid.
    const hasHuman = live.some(id => !this.isAi(id));
    const hasAiPending = live.some(id => this.isAi(id));
    if (!hasHuman && !hasAiPending) { l.shortened = true; l.endsAt = Math.min(l.endsAt, now + 1500); }
  }

  placeBid(teamId, lotNo, amount, now, viaAuto, jump) {
    const l = this.lot;
    if (this.phase !== 'bidding' || this.paused || !l) return 'Bidding is not open';
    if (lotNo !== l.no || lotNo === undefined) return 'Stale lot';
    if (l.bidder === teamId) return 'You already hold the highest bid';
    if (l.passed.includes(teamId)) return 'You passed on this player';
    const need = this.nextBidAmount();
    if (jump ? amount < need : amount !== need) return `Outbid - next bid is now ${need}`;
    const p = this.byId[l.pid];
    const bad = this.canBid(teamId, p, amount); if (bad) return bad;
    const prev = l.bidder;
    l.current = amount; l.bidder = teamId; l.bids.push({ teamId, amount, t: now });
    this.bidLog.push({ lot: l.no, round: l.round, pid: l.pid, teamId, amount, t: now });
    l.endsAt = now + this.settings.resetSeconds * 1000 * this.clock(); l.shortened = false; l.going = 0; l.warned = false; l.lastBidAt = now;
    this.emit({ e: 'bid', teamId, amount, prev, pid: l.mystery ? null : l.pid, auto: !!viaAuto });
    this.scheduleAi(now, teamId);
    this.scheduleAuto(now);
    this.checkNoContenders(now);
    return null;
  }
  pass(teamId) {
    const l = this.lot;
    if (this.phase !== 'bidding' || !l || this.paused) return 'Not bidding';
    if (l.bidder === teamId) return 'You hold the highest bid';
    if (!l.passed.includes(teamId)) { l.passed.push(teamId); this.emit({ e: 'pass', teamId }); }
    this.checkNoContenders(Date.now());
    return null;
  }
  setAuto(teamId, max) {
    const t = this.teams[teamId]; if (!t) return 'No team';
    t.autoMax = Math.max(0, Math.min(Math.round(+max || 0), t.purse));
    if (this.phase === 'bidding') this.scheduleAuto(Date.now());
    return null;
  }
  scheduleAuto(now) {
    const l = this.lot; if (!l || this.phase !== 'bidding') return;
    const amt = this.nextBidAmount(), p = this.byId[l.pid];
    const cands = Object.values(this.teams).filter(t => t.memberId && t.autoMax >= amt && t.id !== l.bidder && !l.passed.includes(t.id) && !this.canBid(t.id, p, amt));
    if (!cands.length) { l.autoAt = 0; return; }
    l.autoAt = now + 500 + Math.random() * 500;
    l.autoTeams = cands.map(t => t.id);
  }

  scheduleAi(now, exceptTeam) {
    const l = this.lot, p = this.byId[l.pid], amt = this.nextBidAmount(); l.aiQueue = [];
    for (const id of Object.keys(this.teams)) {
      if (this.teams[id].active === false || !this.isAi(id) || id === l.bidder || id === exceptTeam || l.passed.includes(id)) continue;
      if (this.canBid(id, p, amt)) { if (!l.passed.includes(id)) l.passed.push(id); continue; }
      if (l.aiMax[id] === undefined) {
        l.aiMax[id] = AI.valuation({ persona: this.teams[id].persona, player: p, team: this.teams[id], rules: this.rules, byId: this.byId, maxLegal: this.maxBid(id), hype: l.hype, round: l.round }, () => this.rng());
      }
      const close = l.aiMax[id] ? amt / l.aiMax[id] : 2;
      if (close > 1) { l.passed.push(id); this.emit({ e: 'pass', teamId: id }); continue; }
      // Pace like a real room: a new paddle goes up no sooner than ~4s after the previous one.
      const gap = 6000 / Math.max(0.3, this.settings.aiSpeed);
      l.aiQueue.push({ teamId: id, at: Math.max(now + AI.thinkDelay(this.teams[id].persona, close, this.settings.aiSpeed, () => this.rng()), (l.lastBidAt || now) + gap) });
    }
    l.aiQueue.sort((a, b) => a.at - b.at);
  }

  tick(now) {
    if (this.paused || !this.lot) return false;
    const l = this.lot; let changed = false;
    if (this.phase === 'intro' && now >= l.phaseUntil) { this.startBidding(now); return true; }
    if (this.phase === 'bidding') {
      if (l.autoAt && now >= l.autoAt) {
        l.autoAt = 0; const ids = (l.autoTeams || []).filter(id => id !== l.bidder);
        if (ids.length) {
          const id = ids[Math.floor(Math.random() * ids.length)]; const amt = this.nextBidAmount();
          if (this.teams[id].autoMax >= amt) { this.placeBid(id, l.no, amt, now, true); changed = true; }
        }
      }
      while (l.aiQueue.length && l.aiQueue[0].at <= now && this.phase === 'bidding') {
        const q = l.aiQueue.shift(), id = q.teamId, amt = this.nextBidAmount();
        if (id === l.bidder || l.passed.includes(id)) continue;
        const max = l.aiMax[id] || 0, close = max ? amt / max : 2;
        if (amt > max || this.canBid(id, this.byId[l.pid], amt)) { l.passed.push(id); this.emit({ e: 'pass', teamId: id }); this.checkNoContenders(now); changed = true; continue; }
        if (AI.hesitates(this.teams[id].persona, close, () => this.rng()) && l.endsAt - now > 2500) { l.aiQueue.push({ teamId: id, at: now + 1500 + this.rng() * 2000 }); l.aiQueue.sort((a, b) => a.at - b.at); continue; }
        // far from its limit a franchise sometimes jumps the paddle by 2-4 steps, as in a real room (keeps big lots from dragging)
        let bidAmt = amt;
        if (close < 0.55 && this.rng() < 0.55) { const k = 1 + Math.floor(this.rng() * 3); for (let j = 0; j < k; j++) { const n2 = bidAmt + incrementFor(this.rules, bidAmt); if (n2 <= max) bidAmt = n2; } }
        this.placeBid(id, l.no, bidAmt, now, false, bidAmt !== amt); changed = true;
      }
      if (this.phase === 'bidding' && now >= l.endsAt) {
        // Auctioneer ritual: going once -> going twice -> SOLD. Any new bid resets it.
        if (l.bidder && l.going < 2) { l.going++; l.endsAt = now + this.settings.goingSeconds * 1000; this.emit({ e: 'going', n: l.going, amount: l.current, teamId: l.bidder }); }
        else this.closeLot(now);
        changed = true;
      }
      else if (this.phase === 'bidding' && l.endsAt - now < 3000 && !l.warned && !l.going) { l.warned = true; this.emit({ e: 'final' }); changed = true; }
    } else if (this.phase === 'rtm' && l.rtm && now >= l.rtm.until) { this.finalizeSale(now, l.rtm.winner, false); changed = true; }
    else if ((this.phase === 'sold' || this.phase === 'unsold') && now >= l.phaseUntil) { this.nextLot(now); changed = true; }
    return changed;
  }

  closeLot(now) {
    const l = this.lot, p = this.byId[l.pid];
    if (l.bidder) {
      // Right to Match: a friend whose franchise had this player in 2025 may snatch him at the winning price
      const rt = this.rtmCandidate(l, p); if (rt) { this.phase = 'rtm'; l.rtm = { team: rt, price: l.current, winner: l.bidder, until: now + (this.settings.rtmSeconds || 10) * 1000 }; l.endsAt = 0; this.emit({ e: 'rtm', teamId: rt, winner: l.bidder, price: l.current, pid: p.id }); this.sysChat(`🃏 ${rt} may use Right to Match on ${p.name} at ${l.current >= 100 ? '₹' + +(l.current / 100).toFixed(2) + ' Cr' : '₹' + l.current + ' L'}`); return; }
      this.finalizeSale(now, l.bidder, false);
    } else {
      this.phase = 'unsold'; l.phaseUntil = now + this.settings.soldSeconds * 650;
      if (l.round === 2 || !this.rules.acceleratedRound) (this.finalUnsold = this.finalUnsold || []).push(p.id); else this.unsold.push(p.id);
      this.emit({ e: 'unsold', pid: p.id, round: l.round });
    }
    l.endsAt = 0;
  }
  rtmCandidate(l, p) {
    if (!this.settings.rtm) return null; const home = (p.iplTeams || [])[0]; const t = home && this.teams[home]; if (!t || t.active === false || !t.memberId || home === l.bidder || (t.rtm || 0) < 1) return null;
    if (t.squad.length >= this.rules.maxSquad || l.current > t.purse || l.current > this.maxBid(home) || (p.overseas && this.squadInfo(home).overseas >= this.rules.maxOverseas)) return null; return home;
  }
  rtmDecide(memberId, use) {
    const l = this.lot; if (this.phase !== 'rtm' || !l || !l.rtm || this.paused) return 'No Right to Match pending'; const m = this.members[memberId]; if (!m || m.teamId !== l.rtm.team) return 'Not your decision';
    const now = Date.now(); if (use) { this.teams[l.rtm.team].rtm--; this.finalizeSale(now, l.rtm.team, true); } else this.finalizeSale(now, l.rtm.winner, false); return null;
  }
  finalizeSale(now, teamId, viaRtm) {
    const l = this.lot, p = this.byId[l.pid]; const price = l.rtm ? l.rtm.price : l.current; const winner = l.rtm ? l.rtm.winner : l.bidder; if (viaRtm) l.bidder = teamId; l.current = price;
    {
      const t = this.teams[teamId];
      t.purse -= l.current; t.squad.push({ pid: p.id, price: l.current, round: l.round });
      for (const o of Object.values(this.teams)) if (o.autoMax > o.purse) o.autoMax = o.purse;
      const sale = { pid: p.id, teamId, price: l.current, base: p.base, round: l.round, bids: l.bids.length, lot: l.no, rtm: !!viaRtm, teams: [...new Set(l.bids.map(b => b.teamId))] };
      this.sales.push(sale);
      if (l.bids.length >= 4) this.wars.push({ pid: p.id, bids: l.bids.length, teams: sale.teams, price: l.current, teamId });
      this.phase = 'sold'; l.phaseUntil = now + this.settings.soldSeconds * 1000 * (l.current >= 1500 ? 1.4 : 1);
      this.emit({ e: 'sold', pid: p.id, teamId, price: l.current, big: l.current >= 1500, bids: l.bids.length, rtm: !!viaRtm, losers: sale.teams.filter(x => x !== teamId) });
      const pr = l.current >= 100 ? '₹' + +(l.current / 100).toFixed(2) + ' Cr' : '₹' + l.current + ' L'; this.sysChat(`${viaRtm ? '🃏 RTM! ' : ''}🔨 SOLD! ${p.name} → ${teamId} for ${pr}${l.current >= 1500 ? ' 🔥 BIG BUY' : ''}${l.bids.length >= 20 ? ` after a ${l.bids.length}-bid war` : ''}`);
    }
    l.endsAt = 0;
  }

  finish() {
    this.phase = 'finished'; this.paused = false;
    this.results = this.computeResults();
    this.emit({ e: 'finished' });
  }

  // ----- evaluation -----
  expectedPrice(p) { return p.base * (1 + (AI.TIER_MEAN[p.tier] - 1) * AI.slotScale(this.rules)); }
  // Squad rating used for the live friends leaderboard and the final results (game rating, not official).
  // strength = average "pts" of the best XI (or whole squad if smaller); balance = role coverage; both 0-100.
  pts(p) { return 35 + 65 * Math.min(1, AI.marketScore(p) / 0.97); }
  teamScore(teamId, squadOverride) {
    const r = this.rules, pl = (squadOverride || this.teams[teamId].squad).map(x => this.byId[x.pid]).filter(Boolean);
    const roles = { BAT: 0, BOWL: 0, AR: 0, WK: 0 }; pl.forEach(p => roles[p.role]++);
    const take = Math.min(11, r.minSquad), best = pl.map(p => this.pts(p)).sort((a, b) => b - a).slice(0, take);
    const strength = best.length ? best.reduce((a, b) => a + b, 0) / best.length : 0;
    let balance;
    if (r.maxSquad <= 8) {                                              // short squad: reward covering every discipline
      const pace = pl.filter(p => p.role === 'BOWL' && /F|M/.test(p.bowling || '')).length, bowlers = roles.BOWL + (pl.filter(p => p.role === 'AR' && p.bowling).length ? 0.5 : 0);
      balance = 100; if (!roles.BAT && !roles.WK) balance -= 30; if (!roles.WK) balance -= 8; if (!roles.AR) balance -= 14; if (roles.BOWL === 0) balance -= 30; else if (roles.BOWL === 1) balance -= 10; if (!pace) balance -= 10; if (roles.BOWL + roles.AR < 2) balance -= 15; void bowlers;
      balance = Math.max(0, balance - Math.max(0, r.minSquad - pl.length) * 12);
    } else {
      const share = (k) => pl.length ? roles[k] / pl.length : 0; let dev = 0; for (const k of Object.keys(AI.ROLE_SHARE)) dev += Math.abs(share(k) - AI.ROLE_SHARE[k]);
      balance = Math.max(0, Math.round(100 - dev * 120)); if (pl.length < r.minSquad) balance = Math.max(0, balance - (r.minSquad - pl.length) * 6);
    }
    const fill = Math.min(1, pl.length / Math.max(1, take));
    const sumFn = (rs) => { const g = pl.filter(p => rs.includes(p.role)).map(p => this.pts(p)).sort((a, b) => b - a).slice(0, 5); return Math.round(g.reduce((a, b) => a + b, 0) / 5); };
    return { rating: Math.round((strength * 0.72 + balance * 0.28) * fill), strength: Math.round(strength), balance: Math.round(balance), roles, sum: sumFn };
  }
  // ----- tournament (auto-played after the auction) -----
  squadsNow() { const squads = {}; for (const t of TEAMS) if (this.teams[t.id].active !== false) squads[t.id] = this.teams[t.id].squad.map(s => s.pid); return squads; }
  // Projected playing XIs of every participating franchise from the squads bought so far (batting order included).
  projectedXIs() {
    const seed = (this.rngSeed ^ 0x5bd1e995) >>> 0, L = Tour.buildLineups(this.squadsNow(), this.allPlayers, seed, this.plans, this.prog), out = {};
    for (const [id, l] of Object.entries(L)) out[id] = { captain: l.captain, strategy: l.strategy, strength: l.strength, xi: l.xi.map(p => ({ pid: p.pid, name: p.name, role: p.role, cc: p.cc, overseas: p.overseas, pos: p.pos, support: !!p.support, src: p.src || null, canBowl: !!p.canBowl, pace: !!p.pace, spin: !!p.spin, bat: p.bat, bowl: p.bowl })) };
    return out;
  }
  planOptions(memberId) { const m = this.members[memberId]; if (!m || !m.teamId) return null; return { teamId: m.teamId, cands: Tour.candidates(m.teamId, this.squadsNow(), this.allPlayers, this.prog), plan: (this.plans || {})[m.teamId] || null }; }
  setPlan(memberId, d) {
    if (!this.tradeOpen()) return 'Game plans are set after the auction and before the season'; const m = this.members[memberId]; if (!m || !m.teamId) return 'You need a franchise';
    const cands = Tour.candidates(m.teamId, this.squadsNow(), this.allPlayers, this.prog), by = new Map(cands.map(c => [c.pid, c])); const xi = [...new Set((d.xi || []).map(String))];
    if (xi.length !== 11 || !xi.every(id => by.has(id))) return 'Pick exactly 11 different players from the list'; const sel = xi.map(id => by.get(id));
    if (!sel.some(p => p.role === 'WK')) return 'Your XI needs a wicketkeeper'; if (sel.filter(p => p.canBowl).length < 5) return 'Your XI needs at least 5 bowling options (bowlers or all-rounders)';
    if (sel.filter(p => p.overseas).length > 4) return 'Max 4 overseas players in the XI';
    (this.plans = this.plans || {})[m.teamId] = { xi, captain: xi.includes(d.captain) ? d.captain : xi[0], strategy: ['attack', 'balanced', 'defend'].includes(d.strategy) ? d.strategy : 'balanced' }; return null;
  }
  predict(memberId, d) {
    if (this.phase !== 'finished' || this.tournament || this.manual) return 'Predictions close when the season starts'; const m = this.members[memberId]; if (!m || !m.teamId) return 'You need a franchise';
    const clean = (x) => String(x || '').slice(0, 50); (this.predictions = this.predictions || {})[memberId] = { champion: this.teams[d.champion] && this.teams[d.champion].active !== false ? d.champion : null, orange: clean(d.orange), purple: clean(d.purple) }; return null;
  }
  startTournament(hostId, mode) {
    if (hostId !== this.hostId) return 'Only the host can start the tournament';
    if (this.phase !== 'finished') return 'Finish the auction first';
    if (this.tournament) return 'The tournament has already been played';
    if (this.manual) return 'The season is being played by hand'; const squads = this.squadsNow(); if (Object.keys(squads).length < 2) return 'The season needs at least two franchises';
    const seed = (this.rngSeed ^ 0x5bd1e995) >>> 0, lineups = Tour.buildLineups(squads, this.allPlayers, seed, this.plans, this.prog), out = Tour.playSeason(lineups, seed);
    this.tournament = { seed, lineups, ...out, at: Date.now() };
    const agg = TStats.aggregate(out.matches, lineups); this.tournament.progress = Tour.progression(agg).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 40);
    this.prog = this.prog || {}; for (const p of Tour.progression(agg)) this.prog[p.name] = Math.max(-0.12, Math.min(0.12, +((this.prog[p.name] || 0) + p.d).toFixed(4)));
    if (mode === 'live') this.tournament.live = { n: 0, auto: false, gapSec: 120, current: null, nextAt: 0 };
    this.emit({ e: 'tournament', champion: out.champion, live: mode === 'live' }); this.sysChat(mode === 'live' ? '🏏 The season begins - matches will be played live!' : `🏆 The season is done - ${out.champion} are the champions!`); return null;
  }
  // Live season: the host starts each match (or puts it on auto); everyone watches the same ball-by-ball and the result is revealed when it ends.
  liveCtl(hostId, action, gapSec) {
    if (hostId !== this.hostId) return 'Only the host controls the live season'; const t = this.tournament, L = t && t.live; if (!L) return 'Not a live season'; const now = Date.now();
    if (action === 'skip') { L.n = t.matches.length; L.current = null; L.auto = false; this.emit({ e: 'liveEnd', no: L.n }); return null; }
    if (action === 'auto') { L.auto = !L.auto; if (gapSec) L.gapSec = Math.max(20, Math.min(900, +gapSec)); if (L.auto && !L.current) L.nextAt = now; return null; }
    if (action === 'next') { if (L.current || L.n >= t.matches.length) return 'A match is already on'; this.liveStart(now); return null; }
    return 'Unknown action';
  }
  liveStart(now) { const t = this.tournament, L = t.live, m = t.matches[L.n]; const balls = m.innings.reduce((a, i) => a + (i.deliveries || 130), 0); const bm = this.settings.liveBallMs || 450; L.current = { no: m.no, startAt: now + Math.min(4000, bm * 8), durMs: balls * bm + Math.min(7000, bm * 16), ballMs: bm }; this.emit({ e: 'liveStart', no: m.no }); }
  tickLive(now) {
    const t = this.tournament, L = t && t.live; if (!L) return false;
    if (L.current && now >= L.current.startAt + L.current.durMs) { L.n++; const no = L.current.no; L.current = null; L.nextAt = now + L.gapSec * 1000; this.emit({ e: 'liveEnd', no }); if (L.n >= t.matches.length) { L.auto = false; this.sysChat(`🏆 The season is done - ${t.champion} are the champions!`); } return true; }
    if (!L.current && L.auto && L.n < t.matches.length && now >= L.nextAt) { this.liveStart(now); return true; }
    return false;
  }
  // ---- a season played by hand: every match is played ball by ball by the two owners (or auto-simulated), one at a time ----
  manualStart(hostId) {
    if (hostId !== this.hostId) return 'Only the host can start the season'; if (this.phase !== 'finished') return 'Finish the auction first'; if (this.tournament || this.manual) return 'The season has already started';
    const squads = this.squadsNow(); if (Object.keys(squads).length < 2) return 'You need at least two franchises'; if (Object.keys(squads).some(id => !this.teams[id].memberId)) return 'Playing by hand needs friends on every franchise (no AI teams)';
    const seed = (this.rngSeed ^ 0x5bd1e995) >>> 0, lineups = Tour.buildLineups(squads, this.allPlayers, seed, this.plans, this.prog); this.manual = Manual.newSeason(lineups, seed); this._mm = null;
    this.emit({ e: 'manualStart' }); this.sysChat('🎮 The season will be played by hand - the host starts each match!'); return null;
  }
  manualCtl(hostId, m) {
    if (hostId !== this.hostId) return 'Only the host controls the season'; const S = this.manual; if (!S) return 'No hand-played season'; const act = m && m.action;
    if (act === 'play') {
      if (this._mm) return 'A match is already on'; const fx = Manual.nextFixture(S); if (!fx) return 'Nothing left to play';
      if (m.mode === 'auto') { Manual.playAuto(S, fx); this.afterManual(); return null; }
      this._mm = Manual.newMatch(S, fx, Date.now(), +m.overs || 20); this._mm.revealMs = Math.max(250, Math.min(2000, (this.settings.liveBallMs || 450) * 4.5)); fx.status = 'live'; this.emit({ e: 'manualMatch', no: fx.no }); this.sysChat('🎮 Match ' + fx.no + ': ' + fx.a + ' vs ' + fx.b + ' - owners, take your places!'); return null;
    }
    if (act === 'abort') { if (!this._mm) return 'No match is on'; const fx = S.fixtures.find(f => f.no === this._mm.no); if (fx) fx.status = 'pending'; this._mm = null; this.sysChat('The match was stopped by the host.'); return null; }
    if (act === 'rest') { if (this._mm) return 'Finish or stop the current match first'; let g = 0; while (!S.done && g++ < 200) { const fx = Manual.nextFixture(S); if (!fx) break; Manual.playAuto(S, fx); } this.afterManual(); return null; }
    return 'Unknown action';
  }
  manualAct(memberId, a) { const mm = this._mm; if (!mm) return 'No match is being played'; const me = this.members[memberId]; if (!me || !me.teamId) return 'Only the two owners can play'; return mm.act(me.teamId, a, Date.now()); }
  tickManual(now) {
    const S = this.manual, mm = this._mm; if (!S || !mm) return false;
    const present = {}; for (const t of mm.ids) { const m = Object.values(this.members).find(x => x.teamId === t); present[t] = !!(m && m.connected); }
    let ch = mm.tick(now, present);
    if (mm.phase === 'done') { const fx = S.fixtures.find(f => f.no === mm.no); Manual.complete(S, fx, mm.stored, mm.balls); this._mm = null; this.afterManual(); ch = true; }
    return ch;
  }
  afterManual() {
    const S = this.manual; if (!S || !S.done) return;
    const out = Manual.tournamentOf(S), lineups = S.lineups; this.tournament = { ...out, at: Date.now() };
    const agg = TStats.aggregate(out.matches, lineups); this.tournament.progress = Tour.progression(agg).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 40);
    this.prog = this.prog || {}; for (const p of Tour.progression(agg)) this.prog[p.name] = Math.max(-0.12, Math.min(0.12, +((this.prog[p.name] || 0) + p.d).toFixed(4)));
    this.manual = null; this._mm = null; this.emit({ e: 'tournament', champion: out.champion, live: false }); this.sysChat('🏆 The season is done - ' + out.champion + ' are the champions!');
  }
  manualData() { return this.manual ? Manual.tournamentOf(this.manual) : null; }
  replay(no) { const t = this.tournament || (this.manual ? Manual.tournamentOf(this.manual) : null); return t ? Tour.replayMatch(t, +no) : null; }
  computeResults() {
    const r = this.rules, out = { teams: {}, awards: {} };
    for (const t of TEAMS.filter(x => this.teams[x.id].active !== false)) {
      const team = this.teams[t.id]; const pl = team.squad.map(s => ({ ...s, p: this.byId[s.pid] })).filter(x => x.p);
      const spent = pl.reduce((a, x) => a + x.price, 0);
      const sorted = pl.slice().sort((a, b) => b.p.tier - a.p.tier);
      const sc = this.teamScore(t.id), roleCount = sc.roles, balance = sc.balance, rating = sc.rating, sum = sc.sum;
      const star = sorted[0] ? sorted.slice().sort((a, b) => b.price - a.price)[0] : null;
      let best = null; for (const x of pl) { const v = this.expectedPrice(x.p) - x.price; if (!best || v > best.v) best = { ...x, v }; }
      out.teams[t.id] = { teamId: t.id, count: pl.length, spent, remaining: team.purse, overseas: pl.filter(x => x.p.overseas).length, rating, strength: sc.strength, balance, star: star && { pid: star.pid, price: star.price }, bestValue: best && { pid: best.pid, price: best.price, saved: Math.round(best.v) }, batting: sum(['BAT', 'WK']), bowling: sum(['BOWL']), allround: sum(['AR']), roles: roleCount, young: pl.filter(x => !x.p.capped).reduce((a, x) => a + x.p.tier, 0), youngCount: pl.filter(x => !x.p.capped).length, squad: pl.map(x => ({ pid: x.pid, price: x.price })) };
    }
    const T = Object.values(out.teams);
    const by = (fn, filt) => T.filter(filt || (() => true)).sort((a, b) => fn(b) - fn(a))[0];
    const k = by(t => t.rating, t => t.count > 0); if (k) out.awards.king = { teamId: k.teamId, note: `Squad rating ${k.rating}` };
    const bigSale = this.sales.slice().sort((a, b) => b.price - a.price)[0]; if (bigSale) out.awards.biggest = { teamId: bigSale.teamId, pid: bigSale.pid, price: bigSale.price };
    let bar = null; for (const s of this.sales) { const v = this.expectedPrice(this.byId[s.pid]) - s.price; if (!bar || v > bar.v) bar = { ...s, v }; } if (bar) out.awards.bargain = { teamId: bar.teamId, pid: bar.pid, price: bar.price, saved: Math.round(bar.v) };
    const bm = by(t => t.rating / Math.max(1, t.spent), t => t.count >= Math.min(r.minSquad, 11)); if (bm) out.awards.budget = { teamId: bm.teamId, note: `${bm.rating} rating for ${bm.spent}L` };
    const bb = by(t => t.balance, t => t.count > 0); if (bb) out.awards.balanced = { teamId: bb.teamId, note: `Balance ${bb.balance}/100` };
    const yt = by(t => t.young, t => t.youngCount > 0); if (yt) out.awards.young = { teamId: yt.teamId, note: `${yt.youngCount} uncapped signings` };
    return out;
  }

  // ----- snapshots -----
  snapshot(memberId, now) {
    const l = this.lot;
    const me = this.members[memberId];
    return {
      code: this.code, name: this.name, phase: this.phase, paused: this.paused, hostId: this.hostId, isPublic: this.isPublic, hasPassword: !!this.password,
      season: { id: this.seasonId, name: this.seasonName, unofficial: this.unofficialPreset, verification: this.verification, playersVerified: this.playersVerified, importLabel: this.importLabel || null },
      rules: this.rules, presetRules: this.presetRules, customDiffs: this.customRules(), settings: this.settings, retSlabs: this.retSlabs(), modes: Object.fromEntries(Object.entries(MODES).map(([k, v]) => [k, v.label])),
      members: Object.values(this.members).map(m => ({ id: m.id, name: m.name, teamId: m.teamId, ready: m.ready, connected: m.connected, muted: !!this.muted[m.id] })),
      teams: Object.values(this.teams).map(t => ({ rtm: t.rtm || 0, retainPicks: this.phase === 'lobby' ? (t.retainPicks || []) : undefined, bluffs: t.bluffs || 0, active: t.active !== false, score: (() => { const x = this.teamScore(t.id); return { rating: x.rating, strength: x.strength, balance: x.balance }; })(), id: t.id, memberId: t.memberId, persona: t.memberId ? null : t.persona, purse: t.purse, squad: t.squad, maxBid: this.phase === 'lobby' ? 0 : Math.max(0, this.maxBid(t.id)), autoMax: t.memberId === memberId ? t.autoMax : undefined })),
      lot: l && { mystery: !!(l.mystery && ['intro', 'bidding'].includes(this.phase)), hint: l.mystery ? (() => { const p = this.byId[l.pid]; return { role: p.role, country: p.country, cc: p.cc, overseas: p.overseas, capped: p.capped }; })() : null, rtm: l.rtm ? { team: l.rtm.team, winner: l.rtm.winner, price: l.rtm.price, until: this.paused ? now + Math.max(0, l.rtm.until - this.pauseAt) : l.rtm.until } : null, no: l.no, pid: l.mystery && ['intro', 'bidding'].includes(this.phase) ? null : l.pid, base: l.base, current: l.current, bidder: l.bidder, next: this.nextBidAmount(), bids: l.bids.slice(-6), bidCount: l.bids.length, passed: l.passed, going: l.going, round: l.round, endsAt: this.paused ? now + Math.max(0, (l.endsAt || 0) - this.pauseAt) : l.endsAt, phaseUntil: l.phaseUntil ? (this.paused ? now + Math.max(0, l.phaseUntil - this.pauseAt) : l.phaseUntil) : 0 },
      manual: this.manual ? { ...Manual.seasonView(this.manual), match: this._mm ? this._mm.view(me && me.teamId) : null, matchNo: this._mm ? this._mm.no : null } : undefined,
      trades: (this.trades || []).slice(-15), seasonNo: this.seasonNo || 1, myPlan: (this.plans || {})[(me || {}).teamId] ? true : false, predictions: this.tournament ? this.predictions || {} : undefined, myPrediction: (this.predictions || {})[memberId] || null, live: this.tournament && this.tournament.live ? { n: this.tournament.live.n, auto: this.tournament.live.auto, gapSec: this.tournament.live.gapSec, current: this.tournament.live.current, total: this.tournament.matches.length } : null, useAI: this.useAI !== false, hasTournament: !!this.tournament, champion: this.tournament ? this.tournament.champion : null, queue: memberId && memberId === this.hostId && this.phase !== 'lobby' && this.phase !== 'finished' ? this.order.slice(this.idx + 1).map(id => this.mysterySet && this.mysterySet.has(id) && this.round === 1 ? null : id) : undefined, upcoming: this.phase === 'lobby' ? [] : this.order.slice(this.idx + 1, this.idx + 25).map(id => this.mysterySet && this.mysterySet.has(id) && this.round === 1 ? null : id), progress: { idx: this.idx + 1, total: this.order.length, round: this.round },
      sales: this.sales, unsold: this.finalUnsoldIds(), wars: this.wars.slice().sort((a, b) => b.bids - a.bids).slice(0, 5),
      bidLog: this.bidLog.length, results: this.results, now,
      me: me ? { id: me.id, teamId: me.teamId, isHost: me.id === this.hostId } : null,
    };
  }
  finalUnsoldIds() { return [...this.unsold, ...(this.finalUnsold || [])]; }

  toJSON() {
    const o = {};
    for (const k of ['manual', 'code', 'name', 'password', 'isPublic', 'hostId', 'createdAt', 'seasonId', 'seasonName', 'verification', 'unofficialPreset', 'presetRules', 'rules', 'playersVerified', 'allPlayers', 'settings', 'members', 'teams', 'phase', 'paused', 'pauseAt', 'pool', 'order', 'idx', 'round', 'lot', 'sales', 'unsold', 'finalUnsold', 'bidLog', 'wars', 'results', 'rngSeed', 'importLabel', 'tournament', 'chat', 'chatSeq', 'muted', 'mysterySet', 'trades', 'tradeSeq', 'plans', 'predictions', 'prog', 'seasonNo']) o[k] = this[k];
    o.mysterySet = [...(this.mysterySet || [])];
    return o;
  }
  static fromJSON(o) {
    const r = Object.create(Room.prototype);
    Object.assign(r, o);
    r.byId = {}; for (const p of r.allPlayers) r.byId[p.id] = p;
    r.mysterySet = new Set(r.mysterySet || []); r.events = []; r._pending = []; r._chatPending = []; r.chat = r.chat || []; r.chatSeq = r.chatSeq || 0; r.muted = r.muted || {}; r.seq = 0;
    for (const m of Object.values(r.members)) m.connected = false; r._mm = null; if (r.manual) for (const f of r.manual.fixtures) if (f.status === 'live') f.status = 'pending';
    if (['intro', 'bidding', 'sold', 'unsold'].includes(r.phase) && !r.paused) { r.paused = true; r.pauseAt = Date.now(); }
    return r;
  }
}

function buildOrder(list, rng) {
  const sets = [['Marquee', p => p.tier === 5], ['Wicketkeepers', p => p.role === 'WK'], ['Batters', p => p.role === 'BAT'], ['All-rounders', p => p.role === 'AR'], ['Fast bowlers', p => p.role === 'BOWL' && /F|M/.test(p.bowling || '')], ['Spinners', p => p.role === 'BOWL'], ['Uncapped', () => true]];
  const used = new Set(), out = [];
  // uncapped lots go last as their own set
  const rest = list.filter(p => !p.capped && p.tier < 5);
  const restIds = new Set(rest.map(p => p.id));
  for (const [, f] of sets.slice(0, 6)) {
    const g = list.filter(p => !used.has(p.id) && !restIds.has(p.id) && f(p));
    g.forEach(p => used.add(p.id));
    g.sort((a, b) => b.tier - a.tier + (rng() - 0.5) * 0.9);
    out.push(...g);
  }
  rest.sort((a, b) => b.tier - a.tier + (rng() - 0.5) * 0.9); out.push(...rest);
  for (const p of list) if (!out.includes(p)) out.push(p);
  return out;
}

const ROLE_MAP = { BAT: 'BAT', BATTER: 'BAT', BATSMAN: 'BAT', BOWL: 'BOWL', BOWLER: 'BOWL', AR: 'AR', ALLROUNDER: 'AR', 'ALL-ROUNDER': 'AR', 'ALL ROUNDER': 'AR', WK: 'WK', WICKETKEEPER: 'WK', 'WICKET-KEEPER': 'WK', 'WK-BATTER': 'WK', 'WICKETKEEPER BATTER': 'WK' };
// Accepts rows from JSON/CSV and normalises them. basePriceLakh or basePriceCr are both understood.
function normalizePlayers(rows) {
  if (!Array.isArray(rows) || !rows.length) return { error: 'No players found in the file' };
  if (rows.length > 2000) return { error: 'Too many players (max 2000)' };
  const out = [], seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {}; const name = String(r.name || r.Name || r.full_name || '').trim().slice(0, 60);
    if (!name) return { error: `Row ${i + 1}: missing name` };
    const role = ROLE_MAP[String(r.role || r.Role || '').trim().toUpperCase()];
    if (!role) return { error: `Row ${i + 1} (${name}): role must be BAT, BOWL, AR or WK` };
    const country = String(r.country || r.nationality || r.Country || 'India').trim().slice(0, 30);
    const overseas = r.overseas !== undefined && r.overseas !== '' ? /^(1|true|yes|y)$/i.test(String(r.overseas)) : !/^india$/i.test(country);
    let base = r.basePriceLakh !== undefined ? +r.basePriceLakh : r.basePriceCr !== undefined ? +r.basePriceCr * 100 : r.base !== undefined ? +r.base : NaN;
    if (!Number.isFinite(base) || base <= 0) return { error: `Row ${i + 1} (${name}): missing/invalid base price (use basePriceLakh or basePriceCr)` };
    let tier = Math.round(+r.tier || 0); if (!(tier >= 1 && tier <= 5)) tier = base >= 200 ? 5 : base >= 150 ? 4 : base >= 100 ? 3 : base >= 50 ? 2 : 1;
    const id = String(r.id || ('I' + String(i + 1).padStart(4, '0'))); if (seen.has(id)) return { error: `Duplicate id ${id}` }; seen.add(id);
    const capped = r.capped !== undefined ? /^(1|true|yes|y|capped)$/i.test(String(r.capped)) : true;
    out.push({ id, name, country, cc: String(r.cc || country.slice(0, 3)).toUpperCase().slice(0, 3), flag: r.flag || '', overseas, role, batting: r.batting || r.battingStyle || null, bowling: r.bowling || r.bowlingStyle || null, age: r.age ? +r.age : null, capped, base: Math.round(base), tier, iplTeams: r.iplTeams || null, iplExperience: r.iplExperience || null, stats: r.stats || null, photo: typeof r.photo === 'string' && /^https:\/\//.test(r.photo) ? r.photo : null, category: r.category || (capped ? 'Capped' : 'Uncapped'), available: r.available === undefined ? true : !/^(0|false|no)$/i.test(String(r.available)) });
  }
  return { players: out };
}

module.exports = { Room, MODES, normalizePlayers, incrementFor };
