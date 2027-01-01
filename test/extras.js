// Mystery lots hide the player until sold; clock pressure; bluff limits.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3119, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); let S = null, evs = []; await new Promise(r => ws.on('open', r));
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') { S = m.s; evs.push(...m.ev); } });
  const send = o => ws.send(JSON.stringify(o)); send({ t: 'hello', token: crypto.randomBytes(16).toString('hex') });
  send({ t: 'create', name: 'H', roomName: 't', seasonId: 'top40' }); await sleep(500); send({ t: 'claim', teamId: 'CSK' });
  send({ t: 'settings', settings: { mystery: 3, pressure: true, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 5, resetSeconds: 3 } }); await sleep(300); send({ t: 'start' });
  let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  let leak = 0, mystery = 0, revealed = 0, bluffOK = 0, bluffDenied = 0, last = -1; const t0 = Date.now();
  while (S.phase !== 'finished' && Date.now() - t0 < 240000) {
    if (S.phase === 'bidding' && S.lot) { if (S.lot.no !== last) { last = S.lot.no; if (S.lot.mystery) { mystery++; if (S.lot.pid) leak++; if (!S.lot.hint) leak++; } const before = evs.length; send({ t: 'bluff' }); await sleep(150); if (evs.slice(before).some(e => e.e === 'bluff')) bluffOK++; else bluffDenied++; }
      if (!S.lot.passed.includes('CSK') && S.lot.bidder !== 'CSK') send({ t: 'pass' }); }
    if (S.phase === 'sold' && S.lot && S.lot.pid && !S.lot.mystery) revealed++;
    await sleep(120);
  }
  check(S.phase === 'finished', 'auction finished'); check(mystery >= 1 && leak === 0, `mystery lots hidden while bidding (${mystery} lots, ${leak} leaks)`);
  check(!S.upcoming.includes(undefined), 'upcoming list ok'); check(bluffOK === 3 && bluffDenied > 0, `bluff allowed ${bluffOK}x then refused (${bluffDenied} refusals)`);
  check(evs.some(e => e.e === 'pressure'), 'final-lots clock pressure announced');
  check(evs.filter(e => e.e === 'intro' || e.e === 'open').every(e => !e.mystery || e.pid === null), 'intro/open events do not leak the mystery player');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
