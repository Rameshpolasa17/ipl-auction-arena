// When nobody can sign a player (here: overseas limit 0), overseas lots are skipped straight to unsold.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3123, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); let S = null, evs = [], cat = null; await new Promise(r => ws.on('open', r));
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') { S = m.s; evs.push(...m.ev); } else if (m.t === 'catalog') cat = Object.fromEntries(m.players.map(p => [p.id, p])); });
  const send = o => ws.send(JSON.stringify(o)); send({ t: 'hello', token: crypto.randomBytes(16).toString('hex') });
  send({ t: 'create', name: 'H', roomName: 't', seasonId: 'top40' }); await sleep(500); send({ t: 'claim', teamId: 'CSK' });
  send({ t: 'settings', settings: { maxOverseas: 0, mystery: 0, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 5, resetSeconds: 3 } }); await sleep(300); send({ t: 'start' });
  let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  const seen = new Set(); let osSeen = 0; const t0 = Date.now();
  while (S.phase !== 'finished' && Date.now() - t0 < 200000) { if (S.lot && S.lot.pid && !seen.has(S.lot.pid)) { seen.add(S.lot.pid); if (cat[S.lot.pid].overseas) osSeen++; } if (S.phase === 'bidding' && !S.lot.passed.includes('CSK') && S.lot.bidder !== 'CSK') send({ t: 'pass' }); await sleep(100); }
  const osTotal = Object.values(cat).filter(p => p.overseas).length, skipEv = evs.filter(e => e.e === 'autoskip');
  check(S.phase === 'finished', 'auction finished'); check(osSeen === 0, `no overseas player was ever put up for bidding (${osTotal} in the pool)`);
  check(skipEv.reduce((a, e) => a + e.os, 0) === osTotal, `all ${osTotal} overseas players were skipped straight to unsold (${JSON.stringify(skipEv.map(e => [e.n, e.os]))})`);
  check(osTotal === 0 || S.unsold.filter(id => cat[id].overseas).length === osTotal, 'they appear in the unsold list');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
