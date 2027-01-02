// Host can skip many upcoming players at once; non-hosts cannot; skipped players end up unsold and are never offered.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3125, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const mk = async () => { const ws = new WebSocket(`ws://localhost:${PORT}/ws`), o = { ws, S: null, errs: [] }; await new Promise(r => ws.on('open', r)); ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') o.S = m.s; else if (m.t === 'error') o.errs.push(m.msg); }); o.send = x => ws.send(JSON.stringify(x)); o.send({ t: 'hello', token: crypto.randomBytes(16).toString('hex') }); return o; };
  const H = await mk(), G = await mk(); let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  H.send({ t: 'create', name: 'H', roomName: 't', seasonId: 'top40' }); await sleep(500); H.send({ t: 'claim', teamId: 'CSK' });
  G.send({ t: 'join', code: H.S.code, name: 'G' }); await sleep(400); G.send({ t: 'claim', teamId: 'MI' });
  H.send({ t: 'settings', settings: { mystery: 0, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 5, resetSeconds: 3 } }); await sleep(300); G.send({ t: 'ready', ready: true }); await sleep(400); H.send({ t: 'start' }); await sleep(400);
  const t0 = Date.now(); while (!(H.S.queue && H.S.queue.length) && Date.now() - t0 < 20000) await sleep(200);
  check(H.S.queue && H.S.queue.length > 10, 'host receives the full upcoming queue'); check(G.S.queue === undefined, 'other players do not get the queue');
  const total0 = H.S.progress.total, pick = H.S.queue.slice(2, 12); G.send({ t: 'skipPlayers', pids: pick }); await sleep(300); check(G.errs.length > 0 && H.S.progress.total === total0, 'a non-host cannot skip players');
  H.send({ t: 'skipPlayers', pids: pick }); await sleep(400);
  check(H.S.progress.total === total0 - pick.length, `queue shrank by ${pick.length}`); check(pick.every(id => H.S.unsold.includes(id)), 'skipped players are listed as unsold'); check(pick.every(id => !H.S.queue.includes(id)), 'and are gone from the queue');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
