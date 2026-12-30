// When every human passes, the AI franchises must settle the lot instantly.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3112, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'ignore' }); await sleep(900);
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); let S = null, evs = []; await new Promise(r => ws.on('open', r));
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') { S = m.s; evs.push(...m.ev); } });
  const send = o => ws.send(JSON.stringify(o)); send({ t: 'hello', token: crypto.randomBytes(16).toString('hex') });
  send({ t: 'create', name: 'H', roomName: 't', seasonId: 'ipl2026-official', mode: 'practice' }); await sleep(400);
  send({ t: 'claim', teamId: 'CSK' }); send({ t: 'settings', settings: { mode: 'practice', introSeconds: 1, soldSeconds: 1, aiSpeed: 1 } }); await sleep(300); send({ t: 'start' });
  let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  for (let lot = 0; lot < 3; lot++) {
    const until = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(40); } return false; };
    await until(() => S.phase === 'bidding' && S.lot.no === lot + 1, 15000);
    const t0 = Date.now(); evs = []; send({ t: 'pass' });
    const done = await until(() => S.phase === 'sold' || S.phase === 'unsold', 3000);
    const sold = evs.find(e => e.e === 'sold');
    check(done && Date.now() - t0 < 1500, `lot ${lot + 1}: settled ${Date.now() - t0}ms after pass -> ${sold ? sold.teamId + ' for ' + sold.price + 'L (base ' + S.lot.base + 'L, ' + sold.bids + ' bids)' : 'unsold'}`);
    if (sold) check(sold.teamId !== 'CSK' && sold.price >= S.lot.base, 'winner is an AI team and price >= base');
  }
  srv.kill(); process.exit(ok ? 0 : 1);
})();
