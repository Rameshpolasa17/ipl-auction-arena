// Projected playing XI during the auction: 11 players per active franchise in batting order, auction signings marked.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3124, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); let S = null, X = null; await new Promise(r => ws.on('open', r));
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') S = m.s; else if (m.t === 'xis') X = m; });
  const send = o => ws.send(JSON.stringify(o)); send({ t: 'hello', token: crypto.randomBytes(16).toString('hex') });
  send({ t: 'create', name: 'H', roomName: 't', seasonId: 'top100' }); await sleep(500); send({ t: 'claim', teamId: 'CSK' });
  send({ t: 'settings', settings: { mystery: 0, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 6, resetSeconds: 3 } }); await sleep(300);
  let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  send({ t: 'xis' }); await sleep(300); check(!X, 'no XI data in the lobby');
  send({ t: 'start' }); await sleep(1200); send({ t: 'xis' }); await sleep(500);
  const act = S.teams.filter(t => t.active).map(t => t.id); check(S.progress.total === 100 && S.rules.maxSquad === 5, 'Top 100 pool: ' + S.progress.total + ' lots, squads ' + S.rules.minSquad + '-' + S.rules.maxSquad);
  check(X && act.every(id => X.data[id] && X.data[id].xi.length === 11), `XI of 11 for all ${act.length} franchises`);
  const L = X.data.CSK; check(L.xi.every((p, i) => i === 0 || L.xi[i - 1].pos <= p.pos), 'XI is in batting order (by usual slot)');
  check(L.xi.some(p => p.role === 'WK') && L.xi.filter(p => p.canBowl).length >= 4, 'XI has a keeper and bowling options');
  const dh = Object.values(X.data).flatMap(l => l.xi).find(p => p.name === 'MS Dhoni'); if (dh) check(dh.pos >= 6, 'Dhoni is a middle-order/finisher slot (' + dh.pos + ')');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
