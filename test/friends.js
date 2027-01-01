// Two friends only: just their franchises take part in the auction; the season is friends-only, XIs use each franchise's IPL 2025 players,
// and the batting order follows real slots (e.g. Dhoni is never an opener).
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const { POS } = require('../lib/battingOrder');
const PORT = 3117, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() { const c = { token: crypto.randomBytes(16).toString('hex') };
  c.connect = () => new Promise(res => { c.ws = new WebSocket(`ws://localhost:${PORT}/ws`); c.ws.on('open', () => { c.send({ t: 'hello', token: c.token }); res(); }); c.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') c.s = m.s; else if (m.t === 'tournament') c.T = m.data; else if (m.t === 'catalog') c.cat = m.players; }); });
  c.send = o => c.ws.send(JSON.stringify(o)); return c; }
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1200);
  const a = client(), b = client(); await a.connect(); await b.connect(); let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  a.send({ t: 'create', name: 'Asha', roomName: 'x', seasonId: 'top40' }); await sleep(600); const code = a.s.code; b.send({ t: 'join', code, name: 'Bala' }); await sleep(500);
  a.send({ t: 'claim', teamId: 'CSK' }); b.send({ t: 'claim', teamId: 'MI' }); await sleep(300);
  a.send({ t: 'settings', settings: { introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 6, resetSeconds: 3 } }); b.send({ t: 'ready', ready: true }); await sleep(400); a.send({ t: 'start' }); await sleep(800);
  check(a.s.phase !== 'lobby', 'auction started'); check(a.s.teams.filter(t => t.active).map(t => t.id).sort().join() === 'CSK,MI', 'only the two friends\' franchises are active: ' + a.s.teams.filter(t => t.active).map(t => t.id));
  check(a.s.useAI === false, 'no AI franchises added');
  const bids = { CSK: 0, MI: 0 }; const t0 = Date.now();
  const full = (c, id) => c.s.teams.find(t => t.id === id).squad.length >= c.s.rules.maxSquad;
  const loop = setInterval(() => { for (const [c, id, other] of [[a, 'CSK', 'MI'], [b, 'MI', 'CSK']]) { const s = c.s; if (!s || s.phase !== 'bidding') continue; const l = s.lot; if (l.bidder === id || l.passed.includes(id)) continue; const me = s.teams.find(t => t.id === id);
    const want = !full(c, id) && l.next <= me.maxBid && (id === 'CSK' ? (!l.bidder || Math.random() < 0.3) : (l.bidder === other ? Math.random() < 0.5 : full(c, other) || Math.random() < 0.3));
    if (want) { c.send({ t: 'bid', lot: l.no, amount: l.next }); bids[id]++; } else c.send({ t: 'pass' }); } }, 400);
  while (a.s.phase !== 'finished' && Date.now() - t0 < 280000) await sleep(300); clearInterval(loop);
  check(a.s.phase === 'finished', `auction finished in ${Math.round((Date.now() - t0) / 1000)}s`);
  const idsBought = new Set(a.s.sales.map(x => x.teamId)); check([...idsBought].every(id => id === 'CSK' || id === 'MI'), 'every sale went to a friend (' + a.s.sales.length + ' sales)');
  check(Object.keys(a.s.results.teams).sort().join() === 'CSK,MI', 'results only list the friends');
  a.send({ t: 'tournament' }); await sleep(2500); a.send({ t: 'getTournament' }); await sleep(800); const T = a.T;
  check(T && T.teamIds.join() === 'CSK,MI' && T.format === 'series', `season is friends-only (${T && T.teamIds} , ${T && T.format}, ${T && T.matches.length} matches)`);
  const w = { CSK: 0, MI: 0 }; T.matches.forEach(m => w[m.result.winner]++); check(Math.max(w.CSK, w.MI) === 4 && T.champion && w[T.champion] === 4, `first to 4 wins (${w.CSK}-${w.MI}), champion ${T.champion}`);
  for (const id of ['CSK', 'MI']) {
    const xi = T.lineups[id].xi, home = xi.filter(p => p.src === '2025').length; const byId = Object.fromEntries((a.cat || []).map(p => [p.id, p]));
    check(xi.length === 11 && xi.every((p, i) => i === 0 || xi[i - 1].pos <= p.pos), `${id}: XI of 11 sorted by batting slot`);
    check(home >= 3, `${id}: ${home} players filled from the franchise's own IPL 2025 squad`);
    const wrong = xi.filter(p => p.src === '2025' && byId[p.pid] && (byId[p.pid].iplTeams || [])[0] && byId[p.pid].iplTeams[0] !== id); check(!wrong.length, `${id}: 2025 squad members really played for ${id}`);
    console.log('   ' + id + ' XI:', xi.map(p => `${p.name}${p.support ? (p.src === '2025' ? '(25)' : '(s)') : '*'}`).join(', '));
  }
  const dh = Object.values(T.lineups).flatMap(l => l.xi).find(p => p.name === 'MS Dhoni'); if (dh) check(dh.pos >= 6, 'Dhoni bats at ' + dh.pos + ', not as an opener'); check(POS['MS Dhoni'] === 7, 'Dhoni is a #7 in the slot table');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
