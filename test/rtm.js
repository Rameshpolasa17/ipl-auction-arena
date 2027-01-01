// Retentions before the auction and Right-to-Match during it.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3121, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() { const c = { token: crypto.randomBytes(16).toString('hex'), err: [], ev: [] }; c.connect = () => new Promise(res => { c.ws = new WebSocket(`ws://localhost:${PORT}/ws`); c.ws.on('open', () => { c.send({ t: 'hello', token: c.token }); res(); }); c.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') { c.s = m.s; c.ev.push(...m.ev); } else if (m.t === 'error') c.err.push(m.msg); else if (m.t === 'catalog') c.cat = Object.fromEntries(m.players.map(p => [p.id, p])); }); }); c.send = o => c.ws.send(JSON.stringify(o)); return c; }
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const a = client(), b = client(); await a.connect(); await b.connect(); let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  a.send({ t: 'create', name: 'Asha', roomName: 'x', seasonId: 'top40' }); await sleep(600); b.send({ t: 'join', code: a.s.code, name: 'Bala' }); await sleep(500);
  a.send({ t: 'claim', teamId: 'CSK' }); b.send({ t: 'claim', teamId: 'MI' }); await sleep(300);
  a.send({ t: 'settings', settings: { retentions: 1, rtm: 1, rtmSeconds: 6, mystery: 0, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 5, resetSeconds: 3 } }); await sleep(300);
  const cat = a.cat, of = (id) => Object.values(cat).filter(p => (p.iplTeams || [])[0] === id);
  const csk = of('CSK').find(p => p.name === 'Ruturaj Gaikwad'), mi = of('MI').find(p => p.name === 'Jasprit Bumrah'); check(csk && mi, 'found retention candidates');
  a.send({ t: 'retain', pids: [mi.id] }); await sleep(300); check(a.err.some(e => /did not play for CSK/.test(e)), 'cannot retain another franchise\'s player');
  a.send({ t: 'retain', pids: [csk.id, of('CSK')[1].id] }); await sleep(300); check(a.err.some(e => /at most 1/.test(e)), 'retention limit enforced');
  a.send({ t: 'retain', pids: [csk.id] }); b.send({ t: 'retain', pids: [mi.id] }); await sleep(300); b.send({ t: 'ready', ready: true }); await sleep(300); a.send({ t: 'start' }); await sleep(900);
  const slab = a.s.retSlabs[0], T = (c, id) => c.s.teams.find(t => t.id === id);
  check(T(a, 'CSK').squad.some(x => x.pid === csk.id && x.price === slab && x.retained) && T(a, 'CSK').purse === a.s.rules.purse - slab, `retained player in squad at slab ${slab}L, purse reduced`);
  check(T(a, 'CSK').rtm === 1 && T(a, 'MI').rtm === 1, 'each friend has 1 RTM card');
  // bots: each team bids only on players the OTHER franchise had in 2025, so the other can use RTM
  let used = null; const t0 = Date.now();
  const loop = setInterval(() => { for (const [c, id, other] of [[a, 'CSK', 'MI'], [b, 'MI', 'CSK']]) { const s = c.s; if (!s) continue;
    if (s.phase === 'rtm' && s.lot.rtm.team === id) { c.send({ t: 'rtm', use: !used }); if (!used) used = { team: id, price: s.lot.rtm.price, pid: s.lot.pid }; continue; }
    if (s.phase !== 'bidding') continue; const l = s.lot, p = c.cat[l.pid]; if (l.bidder === id || l.passed.includes(id)) continue; const me = T(c, id), full = me.squad.length >= s.rules.maxSquad;
    if (!full && p && (p.iplTeams || [])[0] === other && !l.bidder && l.next <= me.maxBid) c.send({ t: 'bid', lot: l.no, amount: l.next }); else c.send({ t: 'pass' }); } }, 300);
  while (!used && Date.now() - t0 < 120000) await sleep(300); await sleep(1500); clearInterval(loop);
  check(!!used, 'a Right-to-Match decision came up for ' + (used && used.team));
  if (used) { const sale = a.s.sales.find(x => x.pid === used.pid); check(sale && sale.teamId === used.team && sale.rtm && sale.price === used.price, `player signed by the RTM team at the winning price (${sale && sale.teamId} ${sale && sale.price})`); check(T(a, used.team).rtm === 0, 'RTM card consumed'); }
  srv.kill(); process.exit(ok ? 0 : 1);
})();
