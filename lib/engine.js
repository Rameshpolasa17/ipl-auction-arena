// Server-authoritative auction room. All money is in lakh (1 crore = 100 lakh).
// Node is single-threaded and every command runs to completion, so bid handling is atomic:
// the first valid bid for a given (lot, amount) wins, later ones are rejected as stale.
const crypto = require('crypto');
const { TEAMS } = require('./teams');
const AI = require('./ai');
const Tour = require('./tournament');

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
    this.settings = Object.assign({ useAI: 'auto', poolBest: false, mode: 'friends_vs_ai', poolSize: 0, bidSeconds: 30, resetSeconds: 20, goingSeconds: 3.5, introSeconds: 6, soldSeconds: 6, aiSpeed: 1, humanOnly: false }, o.season.settings || {}, o.settings || {});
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

  // ----- settings -----
  setSettings(hostId, s) {
    if (hostId !== this.hostId) return 'Only the host can change settings';
    if (this.phase !== 'lobby') return 'Settings are locked after start';
    const n = (v, lo, hi, d) => { v = +v; return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
    const st = this.settings;
    if (s.mode && MODES[s.mode]) st.mode = s.mode;
    if (s.poolBest !== undefined) st.poolBest = !!s.poolBest;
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
    for (const t of Object.values(this.teams)) { t.purse = this.rules.purse; t.squad = []; t.autoMax = 0; t.active = !!t.memberId || this.useAI; if (personas[t.id]) t.persona = personas[t.id]; }
    // Build pool
    let list = this.allPlayers.filter(p => p.available !== false);
    this.byId = {}; for (const p of this.allPlayers) this.byId[p.id] = p;
    if (this.settings.poolSize && this.settings.poolSize < list.length) {
      // keep the best of each tier proportionally: sort by tier desc then take, preserves star power
      if (this.settings.poolBest) list = list.map(x => [AI.marketScore(x) + rng() * 0.06, x]).sort((a, b) => b[0] - a[0]).map(x => x[1]).slice(0, this.settings.poolSize); // best of the best
      else list = list.map(x => [rng(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]).slice(0, this.settings.poolSize);
    }
    this.pool = list;
    this.order = buildOrder(list, rng).map(p => p.id);
    this.round = 1; this.idx = -1; this.sales = []; this.unsold = []; this.finalUnsold = []; this.bidLog = []; this.wars = []; this.results = null; this.seq = 0;
    this.phase = 'intro'; this.paused = false;
    this.emit({ e: 'start' });
    this.nextLot(Date.now(), true);
    return null;
  }
  pause(hostId) {
    if (hostId !== this.hostId) return 'Only the host can pause';
    if (this.paused || !['intro', 'bidding', 'sold', 'unsold'].includes(this.phase)) return 'Nothing to pause';
    this.paused = true; this.pauseAt = Date.now(); this.emit({ e: 'pause' }); return null;
  }
  resume(hostId) {
    if (hostId !== this.hostId) return 'Only the host can resume';
    if (!this.paused) return 'Not paused';
    const d = Date.now() - this.pauseAt; this.paused = false;
    if (this.lot) { for (const k of ['endsAt', 'phaseUntil']) if (this.lot[k]) this.lot[k] += d; for (const q of this.lot.aiQueue) q.at += d; if (this.lot.autoAt) this.lot.autoAt += d; }
    this.emit({ e: 'resume' }); return null;
  }
  restart(hostId) {
    if (hostId !== this.hostId) return 'Only the host can restart';
    this.phase = 'lobby'; this.paused = false; this.lot = null; this.results = null; this.tournament = null; this.sales = []; this.unsold = []; this.finalUnsold = []; this.bidLog = []; this.wars = []; this.idx = -1;
    for (const t of Object.values(this.teams)) { t.purse = 0; t.squad = []; t.autoMax = 0; }
    for (const m of Object.values(this.members)) m.ready = false;
    this.rngSeed = hashSeed(this.code + Date.now()); this._r = null;
    this.emit({ e: 'restart' }); return null;
  }
  endNow(hostId) {
    if (hostId !== this.hostId) return 'Only the host can end the auction';
    if (!['intro', 'bidding', 'sold', 'unsold'].includes(this.phase)) return 'Not running';
    this.finish(); return null;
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
      } else return this.finish();
    }
    // End when every team's squad is full
    if (Object.values(this.teams).filter(t => t.active !== false).every(t => t.squad.length >= this.rules.maxSquad)) return this.finish();
    const pid = this.order[this.idx], p = this.byId[pid];
    this.lot = { pid, base: p.base, current: 0, bidder: null, bids: [], endsAt: 0, phaseUntil: now + this.settings.introSeconds * 1000, passed: [], aiQueue: [], aiMax: {}, auto: null, autoAt: 0, shortened: false, going: 0, hype: (this.rules.hypeMin || 0) + (1 - (this.rules.hypeMin || 0)) * Math.pow(this.rng(), 3), no: this.idx + 1, round: this.round };
    this.phase = 'intro';
    this.emit({ e: 'intro', pid, round: this.round });
  }
  startBidding(now) {
    this.phase = 'bidding';
    const l = this.lot; l.endsAt = now + this.settings.bidSeconds * 1000; l.phaseUntil = 0;
    this.emit({ e: 'open', pid: l.pid });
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
      this.emit({ e: 'bid', teamId: l.bidder, amount: l.current, prev, pid: l.pid, auto: true });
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
    l.endsAt = now + this.settings.resetSeconds * 1000; l.shortened = false; l.going = 0; l.warned = false; l.lastBidAt = now;
    this.emit({ e: 'bid', teamId, amount, prev, pid: l.pid, auto: !!viaAuto });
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
    } else if ((this.phase === 'sold' || this.phase === 'unsold') && now >= l.phaseUntil) { this.nextLot(now); changed = true; }
    return changed;
  }

  closeLot(now) {
    const l = this.lot, p = this.byId[l.pid];
    if (l.bidder) {
      const t = this.teams[l.bidder];
      t.purse -= l.current; t.squad.push({ pid: p.id, price: l.current, round: l.round });
      for (const o of Object.values(this.teams)) if (o.autoMax > o.purse) o.autoMax = o.purse;
      const sale = { pid: p.id, teamId: l.bidder, price: l.current, base: p.base, round: l.round, bids: l.bids.length, lot: l.no, teams: [...new Set(l.bids.map(b => b.teamId))] };
      this.sales.push(sale);
      if (l.bids.length >= 4) this.wars.push({ pid: p.id, bids: l.bids.length, teams: sale.teams, price: l.current, teamId: l.bidder });
      this.phase = 'sold'; l.phaseUntil = now + this.settings.soldSeconds * 1000 * (l.current >= 1500 ? 1.4 : 1);
      this.emit({ e: 'sold', pid: p.id, teamId: l.bidder, price: l.current, big: l.current >= 1500, bids: l.bids.length, losers: sale.teams.filter(x => x !== l.bidder) });
      const pr = l.current >= 100 ? '₹' + +(l.current / 100).toFixed(2) + ' Cr' : '₹' + l.current + ' L'; this.sysChat(`🔨 SOLD! ${p.name} → ${l.bidder} for ${pr}${l.current >= 1500 ? ' 🔥 BIG BUY' : ''}${l.bids.length >= 20 ? ` after a ${l.bids.length}-bid war` : ''}`);
    } else {
      this.phase = 'unsold'; l.phaseUntil = now + this.settings.soldSeconds * 650;
      if (l.round === 2 || !this.rules.acceleratedRound) (this.finalUnsold = this.finalUnsold || []).push(p.id); else this.unsold.push(p.id);
      this.emit({ e: 'unsold', pid: p.id, round: l.round }); this.sysChat(`❌ UNSOLD: ${p.name}`);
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
  teamScore(teamId) {
    const r = this.rules, pl = this.teams[teamId].squad.map(x => this.byId[x.pid]).filter(Boolean);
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
  startTournament(hostId) {
    if (hostId !== this.hostId) return 'Only the host can start the tournament';
    if (this.phase !== 'finished') return 'Finish the auction first';
    if (this.tournament) return 'The tournament has already been played';
    const squads = {}; for (const t of TEAMS) if (this.teams[t.id].active !== false) squads[t.id] = this.teams[t.id].squad.map(s => s.pid);
    if (Object.keys(squads).length < 2) return 'The season needs at least two franchises';
    const seed = (this.rngSeed ^ 0x5bd1e995) >>> 0, lineups = Tour.buildLineups(squads, this.allPlayers, seed), out = Tour.playSeason(lineups, seed);
    this.tournament = { seed, lineups, ...out, at: Date.now() }; this.emit({ e: 'tournament', champion: out.champion }); this.sysChat(`🏆 The season is done - ${out.champion} are the champions!`); return null;
  }
  replay(no) { return this.tournament ? Tour.replayMatch(this.tournament, +no) : null; }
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
      rules: this.rules, presetRules: this.presetRules, customDiffs: this.customRules(), settings: this.settings, modes: Object.fromEntries(Object.entries(MODES).map(([k, v]) => [k, v.label])),
      members: Object.values(this.members).map(m => ({ id: m.id, name: m.name, teamId: m.teamId, ready: m.ready, connected: m.connected, muted: !!this.muted[m.id] })),
      teams: Object.values(this.teams).map(t => ({ active: t.active !== false, score: (() => { const x = this.teamScore(t.id); return { rating: x.rating, strength: x.strength, balance: x.balance }; })(), id: t.id, memberId: t.memberId, persona: t.memberId ? null : t.persona, purse: t.purse, squad: t.squad, maxBid: this.phase === 'lobby' ? 0 : Math.max(0, this.maxBid(t.id)), autoMax: t.memberId === memberId ? t.autoMax : undefined })),
      lot: l && { no: l.no, pid: l.pid, base: l.base, current: l.current, bidder: l.bidder, next: this.nextBidAmount(), bids: l.bids.slice(-6), bidCount: l.bids.length, passed: l.passed, going: l.going, round: l.round, endsAt: this.paused ? now + Math.max(0, (l.endsAt || 0) - this.pauseAt) : l.endsAt, phaseUntil: l.phaseUntil ? (this.paused ? now + Math.max(0, l.phaseUntil - this.pauseAt) : l.phaseUntil) : 0 },
      useAI: this.useAI !== false, hasTournament: !!this.tournament, champion: this.tournament ? this.tournament.champion : null, upcoming: this.phase === 'lobby' ? [] : this.order.slice(this.idx + 1, this.idx + 25), progress: { idx: this.idx + 1, total: this.order.length, round: this.round },
      sales: this.sales, unsold: this.finalUnsoldIds(), wars: this.wars.slice().sort((a, b) => b.bids - a.bids).slice(0, 5),
      bidLog: this.bidLog.length, results: this.results, now,
      me: me ? { id: me.id, teamId: me.teamId, isHost: me.id === this.hostId } : null,
    };
  }
  finalUnsoldIds() { return [...this.unsold, ...(this.finalUnsold || [])]; }

  toJSON() {
    const o = {};
    for (const k of ['code', 'name', 'password', 'isPublic', 'hostId', 'createdAt', 'seasonId', 'seasonName', 'verification', 'unofficialPreset', 'presetRules', 'rules', 'playersVerified', 'allPlayers', 'settings', 'members', 'teams', 'phase', 'paused', 'pauseAt', 'pool', 'order', 'idx', 'round', 'lot', 'sales', 'unsold', 'finalUnsold', 'bidLog', 'wars', 'results', 'rngSeed', 'importLabel', 'tournament', 'chat', 'chatSeq', 'muted']) o[k] = this[k];
    return o;
  }
  static fromJSON(o) {
    const r = Object.create(Room.prototype);
    Object.assign(r, o);
    r.byId = {}; for (const p of r.allPlayers) r.byId[p.id] = p;
    r.events = []; r._pending = []; r._chatPending = []; r.chat = r.chat || []; r.chatSeq = r.chatSeq || 0; r.muted = r.muted || {}; r.seq = 0;
    for (const m of Object.values(r.members)) m.connected = false;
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
