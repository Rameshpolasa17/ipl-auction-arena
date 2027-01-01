// Two friends finish an auction, then trade players; validation and ratings update.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3120, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() { const c = { token: crypto.randomBytes(16).toString('hex'), err: [] }; c.connect = () => new Promise(res => { c.ws = new WebSocket(`ws://localhost:${PORT}/ws`); c.ws.on('open', () => { c.send({ t: 'hello', token: c.token }); res(); }); c.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') c.s = m.s; else if (m.t === 'error') c.err.push(m.msg); }); }); c.send = o => c.ws.send(JSON.stringify(o)); return c; }
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const a = client(), b = client(); await a.connect(); await b.connect(); let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  a.send({ t: 'create', name: 'Asha', roomName: 'x', seasonId: 'top40' }); await sleep(600); b.send({ t: 'join', code: a.s.code, name: 'Bala' }); await sleep(500);
  a.send({ t: 'claim', teamId: 'CSK' }); b.send({ t: 'claim', teamId: 'MI' }); await sleep(300);
  a.send({ t: 'settings', settings: { mystery: 0, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 5, resetSeconds: 3 } }); b.send({ t: 'ready', ready: true }); await sleep(400); a.send({ t: 'start' }); await sleep(800);
  const full = (c, id) => c.s.teams.find(t => t.id === id).squad.length >= c.s.rules.maxSquad;
  const loop = setInterval(() => { for (const [c, id, other] of [[a, 'CSK', 'MI'], [b, 'MI', 'CSK']]) { const s = c.s; if (!s || s.phase !== 'bidding') continue; const l = s.lot; if (l.bidder === id || l.passed.includes(id)) continue; const me = s.teams.find(t => t.id === id);
    const want = !full(c, id) && l.next <= me.maxBid && (id === 'CSK' ? (!l.bidder || Math.random() < 0.3) : (l.bidder === other ? Math.random() < 0.5 : full(c, other) || Math.random() < 0.3)); if (want) c.send({ t: 'bid', lot: l.no, amount: l.next }); else c.send({ t: 'pass' }); } }, 400);
  const t0 = Date.now(); while (a.s.phase !== 'finished' && Date.now() - t0 < 200000) await sleep(300); clearInterval(loop);
  check(a.s.phase === 'finished', 'auction finished');
  const sq = (c, id) => c.s.teams.find(t => t.id === id).squad.map(x => x.pid), pa = sq(a, 'CSK'), pb = sq(a, 'MI'); const purse = (c, id) => c.s.teams.find(t => t.id === id).purse; const pA0 = purse(a, 'CSK'), pB0 = purse(a, 'MI');
  a.send({ t: 'trade', to: 'MI', give: [pa[0]], get: [pb[0]], cash: 500 }); await sleep(500); const off = a.s.trades[a.s.trades.length - 1];
  check(off && off.status === 'open' && off.impact, 'offer created with a rating impact preview ' + JSON.stringify(off && off.impact));
  a.send({ t: 'trade', to: 'MI', give: [pb[1]], get: [], cash: 0 }); await sleep(300); check(a.err.some(e => /no longer in that squad/.test(e)), 'cannot offer a player you do not own');
  a.send({ t: 'tradeRespond', id: off.id, accept: true }); await sleep(300); check(a.s.trades.find(t => t.id === off.id).status === 'open', 'proposer cannot accept own offer');
  b.send({ t: 'tradeRespond', id: off.id, accept: true }); await sleep(500);
  check(sq(a, 'CSK').includes(pb[0]) && !sq(a, 'CSK').includes(pa[0]) && sq(a, 'MI').includes(pa[0]), 'players swapped between squads');
  check(purse(a, 'CSK') === pA0 - 500 && purse(a, 'MI') === pB0 + 500, 'cash moved from CSK to MI');
  check(a.s.results.teams.CSK.squad.some(x => x.pid === pb[0]), 'results recomputed after the trade');
  a.send({ t: 'tournament' }); await sleep(2500); a.send({ t: 'trade', to: 'MI', give: [sq(a, 'CSK')[0]], get: [], cash: 0 }); await sleep(300); check(a.err.some(e => /before the season/.test(e)), 'trades close once the season starts');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
