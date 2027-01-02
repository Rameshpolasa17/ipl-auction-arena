const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const { Room, normalizePlayers } = require('./lib/engine');
const { TEAMS } = require('./lib/teams');

const PORT = +process.env.PORT || 3000;
const ROOT = __dirname, PUB = path.join(ROOT, 'public'), DATA = path.join(ROOT, 'data');
const SAVE_FILE = path.join(process.env.IPL_DATA_DIR || DATA, 'rooms.json');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

// ---------- season / player files (read on demand => no rebuild needed to add seasons) ----------
function listSeasons() {
  const dir = path.join(DATA, 'seasons');
  return fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}
function loadSeason(id) {
  const s = listSeasons().find(x => x.id === id); if (!s) return null;
  const pf = JSON.parse(fs.readFileSync(path.join(DATA, 'players', s.playersFile), 'utf8'));
  const norm = normalizePlayers(pf.players.map(p => ({ ...p, basePriceLakh: p.base })));
  // keep rich demo fields
  const players = norm.players.map((p, i) => ({ ...pf.players[i], ...p, id: pf.players[i].id || p.id }));
  return { season: s, players, source: pf };
}

// ---------- rooms ----------
const rooms = new Map();
const conns = new Map(); // ws -> { token, memberId, room, bucket }
function loadRooms() {
  try {
    const o = JSON.parse(fs.readFileSync(SAVE_FILE, 'utf8'));
    for (const j of o) { const r = Room.fromJSON(j); rooms.set(r.code, r); }
    console.log(`Restored ${rooms.size} room(s) from disk (running auctions come back paused)`);
  } catch { /* first run */ }
}
try { fs.mkdirSync(path.dirname(SAVE_FILE), { recursive: true }); } catch { /* read-only fs: saving will just log */ }
let saveTimer = null;
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    saveNow();
  }, 400);
}
function saveNow() {
  const data = JSON.stringify([...rooms.values()].map(r => r.toJSON()));
  try { fs.writeFileSync(SAVE_FILE + '.tmp', data); fs.renameSync(SAVE_FILE + '.tmp', SAVE_FILE); }
  catch (e) { try { fs.writeFileSync(SAVE_FILE, data); } catch (e2) { console.error('save failed', e2.message); } }
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { saveNow(); process.exit(0); });
const EMOJI = new Set(['🔥', '😱', '😂', '👏', '😡', '🤑', '🥶', '💀', '🎉', '🙌', '😎', '🤔', '😭', '🤝', '💪', '🏏', '🏆', '🚀', '🤯', '😴', '👀', '🐐', '🤡', '💸', '👑', '🫡', '😏', '🥳', '🙈', '😤', '👎', '❤️']);
const SFX = new Set(['cheer', 'boo', 'laugh', 'airhorn', 'drum', 'clap']);
const CODE_CH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() { let c; do { c = Array.from({ length: 6 }, () => CODE_CH[crypto.randomInt(CODE_CH.length)]).join(''); } while (rooms.has(c)); return c; }
const memberIdFor = (token) => crypto.createHash('sha256').update('m' + token).digest('hex').slice(0, 8);

// ---------- http ----------
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' }); res.end(body); };
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS' }); return res.end(); }
  try {
    if (url.pathname === '/api/seasons') return send(200, JSON.stringify(listSeasons().map(s => ({ id: s.id, name: s.name, unofficial: !!s.unofficial, rules: s.rules, verification: s.verification, playersVerified: s.playersVerified }))));
    if (url.pathname.startsWith('/api/season/')) { const d = loadSeason(url.pathname.split('/').pop()); return d ? send(200, JSON.stringify({ season: d.season, players: d.players, disclaimer: d.source.disclaimer })) : send(404, '{"error":"no such season"}'); }
    if (url.pathname === '/api/rooms/public') return send(200, JSON.stringify([...rooms.values()].filter(r => r.isPublic && r.phase === 'lobby').map(r => ({ code: r.code, name: r.name, season: r.seasonName, humans: r.humanTeamIds().length, members: Object.keys(r.members).length, hasPassword: !!r.password }))));
    if (url.pathname === '/api/room-exists') { const r = rooms.get((url.searchParams.get('code') || '').toUpperCase()); return send(200, JSON.stringify(r ? { exists: true, name: r.name, hasPassword: !!r.password, phase: r.phase } : { exists: false })); }
    if (url.pathname === '/healthz') return send(200, 'ok', 'text/plain');
    let p = decodeURIComponent(url.pathname);
    if (p === '/' || /^\/room\/[A-Za-z0-9]+\/?$/.test(p)) p = '/index.html';
    const f = path.normalize(path.join(PUB, p));
    if (!f.startsWith(PUB)) return send(403, 'no', 'text/plain');
    fs.readFile(f, (e, buf) => e ? send(404, 'Not found', 'text/plain') : send(200, buf, MIME[path.extname(f)] || 'application/octet-stream'));
  } catch (e) { send(500, JSON.stringify({ error: e.message })); }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4 * 1024 * 1024 });
const out = (ws, o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
const err = (ws, m, extra) => out(ws, { t: 'error', msg: m, ...extra });

function broadcast(room, extraEvents) {
  const events = room.drain().concat(extraEvents || []);
  const now = Date.now();
  const chats = room.drainChat();
  for (const [ws, c] of conns) if (c.room === room.code) { out(ws, { t: 'state', s: room.snapshot(c.memberId, now), ev: events }); for (const m of chats) out(ws, { t: 'chatmsg', m }); }
  saveSoon();
}
function sendCatalog(ws, room) { out(ws, { t: 'catalog', players: room.allPlayers }); }

wss.on('connection', (ws) => {
  const c = { token: null, memberId: null, room: null, tokens: 40, last: Date.now() };
  conns.set(ws, c);
  ws.on('close', () => {
    conns.delete(ws);
    const r = c.room && rooms.get(c.room);
    if (r && r.members[c.memberId]) {
      const still = [...conns.values()].some(x => x !== c && x.room === r.code && x.memberId === c.memberId);
      if (!still) { r.members[c.memberId].connected = false; broadcast(r); }
    }
  });
  ws.on('message', (raw) => {
    const now = Date.now(); c.tokens = Math.min(40, c.tokens + (now - c.last) / 1000 * 15); c.last = now;
    if (--c.tokens < 0) return err(ws, 'Slow down - too many requests');
    let m; try { m = JSON.parse(raw); } catch { return; }
    try { handle(ws, c, m); } catch (e) { console.error(e); err(ws, 'Server error: ' + e.message); }
  });
});

function attach(ws, c, room, memberId) {
  c.room = room.code; c.memberId = memberId;
  const m = room.members[memberId]; m.connected = true;
  out(ws, { t: 'joined', code: room.code, memberId }); out(ws, { t: 'chathist', msgs: room.chat.slice(-80) });
  sendCatalog(ws, room);
  broadcast(room);
}

function handle(ws, c, m) {
  switch (m.t) {
    case 'hello': { if (typeof m.token !== 'string' || m.token.length < 16) return err(ws, 'bad token'); c.token = m.token; return out(ws, { t: 'hello', memberId: memberIdFor(m.token) }); }
    case 'create': {
      if (!c.token) return err(ws, 'say hello first');
      const d = loadSeason(m.seasonId || 'top100'); if (!d) return err(ws, 'Unknown season');
      const code = newCode(), mid = memberIdFor(c.token);
      const mode = m.mode || 'friends_vs_ai';
      const room = new Room({ code, name: String(m.roomName || 'IPL Auction').slice(0, 40), password: String(m.password || '').slice(0, 30), isPublic: !!m.isPublic, hostId: mid, season: d.season, players: d.players, settings: { mode } });
      applyModePreset(room, mode);
      room.addMember(m.name, mid); room.sysChat(`🏏 ${room.members[mid].name} created the room. Share the link and pick your franchises!`);
      rooms.set(code, room); attach(ws, c, room, mid); return;
    }
    case 'join': {
      if (!c.token) return err(ws, 'say hello first');
      const room = rooms.get(String(m.code || '').toUpperCase()); if (!room) return err(ws, 'Room not found', { fatal: true });
      const mid = memberIdFor(c.token);
      if (room.password && room.hostId !== mid && !room.members[mid] && room.password !== String(m.password || '')) return err(ws, 'Wrong room password', { needPassword: true });
      if (!room.members[mid]) {
        if (room.phase !== 'lobby') return err(ws, 'Auction already started - only existing players can reconnect', { fatal: true });
        if (Object.keys(room.members).length >= 30) return err(ws, 'Room is full', { fatal: true });
        room.addMember(m.name, mid); room.sysChat(`👋 ${room.members[mid].name} joined the room`);
      } else if (m.name && room.phase === 'lobby') room.members[mid].name = String(m.name).slice(0, 20);
      return attach(ws, c, room, mid);
    }
    case 'publicRooms': return;
  }
  const room = c.room && rooms.get(c.room); if (!room) return err(ws, 'Not in a room');
  const mid = c.memberId; const me = room.members[mid];
  let e = null; const T = me && me.teamId;
  switch (m.t) {
    case 'name': if (me) me.name = String(m.name || 'Guest').slice(0, 20); break;
    case 'claim': e = room.claimTeam(mid, m.teamId || null); break;
    case 'assign': e = room.assign(mid, m.memberId, m.teamId || null); break;
    case 'randomAssign': e = room.randomAssign(mid); break;
    case 'ready': if (room.phase === 'lobby' && me) { if (!me.teamId) e = 'Pick a franchise first'; else me.ready = !!m.ready; } break;
    case 'settings': e = room.setSettings(mid, m.settings || {}); if (!e && m.settings && m.settings.mode) applyModePreset(room, m.settings.mode, m.settings); break;
    case 'importPlayers': { const rows = m.rows; e = room.setPlayers(mid, rows, m.label); if (!e) { for (const [w, x] of conns) if (x.room === room.code) sendCatalog(w, room); } break; }
    case 'resetPlayers': { if (mid !== room.hostId) { e = 'Host only'; break; } if (room.phase !== 'lobby') { e = 'Locked'; break; } const d = loadSeason(room.seasonId); if (d) { room.allPlayers = d.players; room.importLabel = null; room.playersVerified = !!d.season.playersVerified; for (const [w, x] of conns) if (x.room === room.code) sendCatalog(w, room); } break; }
    case 'kick': { if (mid !== room.hostId) { e = 'Host only'; break; } if (m.memberId === room.hostId) break; if (room.phase !== 'lobby') { e = 'Locked'; break; } for (const [w, x] of conns) if (x.room === room.code && x.memberId === m.memberId) { out(w, { t: 'kicked' }); x.room = null; } room.removeMember(m.memberId); break; }
    case 'makeHost': if (mid !== room.hostId) e = 'Host only'; else if (room.members[m.memberId]) room.hostId = m.memberId; break;
    case 'start': e = room.start(mid); break;
    case 'pause': e = room.pause(mid); break;
    case 'resume': e = room.resume(mid); break;
    case 'restart': e = room.restart(mid); break;
    case 'end': e = room.endNow(mid); break;
    case 'skip': e = room.skipLot(mid); break;
    case 'manualStart': e = room.manualStart(mid); break;
    case 'manualCtl': e = room.manualCtl(mid, m); break;
    case 'mact': e = room.manualAct(mid, m.a); break;
    case 'getManual': { const d = room.manualData(); return d ? out(ws, { t: 'manualData', data: d }) : undefined; }
    case 'skipPlayers': e = room.skipPlayers(mid, m.pids); break;
    case 'bid': if (!T) e = 'You do not own a franchise'; else e = room.placeBid(T, +m.lot, +m.amount, Date.now()); if (e && /Outbid|Stale/.test(e)) { out(ws, { t: 'toast', msg: e, kind: 'warn' }); e = null; } break;
    case 'trade': e = room.offerTrade(mid, m); break;
    case 'tradeRespond': e = room.respondTrade(mid, m.id, !!m.accept); break;
    case 'retain': e = room.retain(mid, m.pids); break;
    case 'rtm': e = room.rtmDecide(mid, !!m.use); break;
    case 'bluff': if (!T) e = 'You do not own a franchise'; else e = room.bluff(T); break;
    case 'pass': if (!T) e = 'You do not own a franchise'; else e = room.pass(T); break;
    case 'auto': if (!T) e = 'You do not own a franchise'; else e = room.setAuto(T, m.max); break;
    case 'tournament': e = room.startTournament(mid, m.mode); break;
    case 'live': e = room.liveCtl(mid, m.action, m.gapSec); break;
    case 'xis': return room.phase === 'lobby' ? undefined : out(ws, { t: 'xis', data: room.projectedXIs(), sales: room.sales.length });
    case 'plan': e = room.setPlan(mid, m); break;
    case 'getPlan': { const o = room.planOptions(mid); return o ? out(ws, { t: 'planOpts', ...o }) : undefined; }
    case 'predict': e = room.predict(mid, m); break;
    case 'chat': e = room.sendChat(mid, m.text, m.to); break;
    case 'mute': e = room.mute(mid, m.memberId, !!m.on); break;
    case 'react': case 'sfx': {
      const now = Date.now(); if (!me) return; if (room.muted[mid]) return err(ws, 'The host has muted you');
      const lim = m.t === 'sfx' ? 900 : 120; if (me._lastReact && now - me._lastReact[m.t] < lim) return; me._lastReact = me._lastReact || {}; me._lastReact[m.t] = now;
      const payload = { t: 'react', from: mid, name: me.name, teamId: me.teamId || null };
      if (m.t === 'sfx') { if (!SFX.has(m.kind)) return; payload.sfx = m.kind; } else { if (!EMOJI.has(m.emoji)) return; payload.emoji = m.emoji; if (m.target && room.teams[m.target]) payload.target = m.target; }
      for (const [w, x] of conns) if (x.room === room.code) out(w, payload); return;
    }
    case 'getTournament': return room.tournament ? out(ws, { t: 'tournament', data: room.tournament }) : undefined;
    case 'replay': { const r = room.replay(m.no); return r ? out(ws, { t: 'replay', data: r }) : undefined; }
    case 'history': return out(ws, { t: 'history', bids: room.bidLog });
    case 'leave': { const was = c.room; c.room = null; room.removeMember(mid); if (room.phase === 'lobby' && !Object.keys(room.members).length) rooms.delete(was); else if (room.hostId === mid) { const n = Object.keys(room.members)[0]; if (n) room.hostId = n; } broadcast(room); return out(ws, { t: 'left' }); }
    default: return;
  }
  if (e) return err(ws, e);
  broadcast(room);
}

function applyModePreset(room, mode, s) {
  // Practice: auto 1 human; all_friends: all ten human teams expected; pool sizes for mini.
  if (room.phase !== 'lobby') return;
  if (mode === 'mini' && !s) { room.settings.poolSize = 70; Object.assign(room.rules, { purse: 6000, minSquad: 8, maxSquad: 14, maxOverseas: 5 }); }
  if (mode === 'full' && !(s && s.poolSize)) room.settings.poolSize = 0;
}

// ---------- tick loop ----------
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    if (r.phase === 'finished') { let ch = false; try { ch = r.tickLive(now); ch = r.tickManual(now) || ch; } catch (e) { console.error('live tick error', e); } if (ch || r._pending.length) broadcast(r); continue; }
    if (r.phase === 'lobby') continue;
    let changed = false;
    try { changed = r.tick(now); } catch (e) { console.error('tick error', e); }
    if (changed || r._pending.length) broadcast(r);
  }
}, 150);
// housekeeping: drop abandoned lobbies
setInterval(() => {
  const cutoff = Date.now() - 1000 * 60 * 60 * 24 * 3;
  for (const [k, r] of rooms) if (r.createdAt < cutoff && ![...conns.values()].some(c => c.room === k)) rooms.delete(k);
  saveSoon();
}, 3600e3);

loadRooms();
if (require.main === module) server.listen(PORT, () => console.log(`IPL Auction Arena on http://localhost:${PORT}`));
module.exports = { server, rooms };
