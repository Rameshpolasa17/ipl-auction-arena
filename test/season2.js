// Game plan (XI/captain/strategy), predictions, live season control, progression and next season.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3122, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() { const c = { token: crypto.randomBytes(16).toString('hex'), err: [], ev: [] }; c.connect = () => new Promise(res => { c.ws = new WebSocket(`ws://localhost:${PORT}/ws`); c.ws.on('open', () => { c.send({ t: 'hello', token: c.token }); res(); }); c.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') { c.s = m.s; c.ev.push(...m.ev); } else if (m.t === 'error') c.err.push(m.msg); else if (m.t === 'planOpts') c.opts = m; else if (m.t === 'tournament') c.T = m.data; }); }); c.send = o => c.ws.send(JSON.stringify(o)); return c; }
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const a = client(), b = client(); await a.connect(); await b.connect(); let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  a.send({ t: 'create', name: 'Asha', roomName: 'x', seasonId: 'top40' }); await sleep(600); b.send({ t: 'join', code: a.s.code, name: 'Bala' }); await sleep(500);
  a.send({ t: 'claim', teamId: 'CSK' }); b.send({ t: 'claim', teamId: 'MI' }); await sleep(300);
  a.send({ t: 'settings', settings: { mystery: 0, liveBallMs: 5, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 5, resetSeconds: 3 } }); b.send({ t: 'ready', ready: true }); await sleep(400); a.send({ t: 'start' }); await sleep(800);
  const full = (c, id) => c.s.teams.find(t => t.id === id).squad.length >= c.s.rules.maxSquad;
  const loop = setInterval(() => { for (const [c, id, other] of [[a, 'CSK', 'MI'], [b, 'MI', 'CSK']]) { const s = c.s; if (!s || s.phase !== 'bidding') continue; const l = s.lot; if (l.bidder === id || l.passed.includes(id)) continue; const me = s.teams.find(t => t.id === id);
    const want = !full(c, id) && l.next <= me.maxBid && (id === 'CSK' ? (!l.bidder || Math.random() < 0.3) : (l.bidder === other ? Math.random() < 0.5 : full(c, other) || Math.random() < 0.3)); if (want) c.send({ t: 'bid', lot: l.no, amount: l.next }); else c.send({ t: 'pass' }); } }, 400);
  const t0 = Date.now(); while (a.s.phase !== 'finished' && Date.now() - t0 < 200000) await sleep(300); clearInterval(loop); check(a.s.phase === 'finished', 'auction finished');
  // game plan
  a.send({ t: 'getPlan' }); await sleep(400); const cands = a.opts.cands; check(cands.length >= 11 && cands.some(c => c.src === 'auction') && cands.some(c => c.src === '2025'), `plan options: ${cands.length} candidates (auction squad + 2025 players)`);
  a.send({ t: 'plan', xi: cands.slice(0, 5).map(c => c.pid), captain: cands[0].pid, strategy: 'attack' }); await sleep(300); check(a.err.some(e => /exactly 11/.test(e)), 'invalid XI rejected');
  const wk = cands.find(c => c.role === 'WK'), bowlers = cands.filter(c => c.bowl >= 0.3 && c.pid !== (wk && wk.pid)), rest = cands.filter(c => c !== wk && !bowlers.includes(c));
  const xi = []; let osn = 0; for (const c of [wk, ...bowlers.slice(0, 5), ...rest, ...bowlers.slice(5)].filter(Boolean)) { if (xi.length >= 11) break; if (c.overseas && osn >= 4) continue; if (c.overseas) osn++; xi.push(c.pid); } const capt = cands.find(c => c.src === 'auction').pid;
  a.send({ t: 'plan', xi, captain: capt, strategy: 'attack' }); await sleep(300); check(a.s.myPlan, 'valid game plan saved ' + a.err.slice(-2).join('/'));
  // predictions
  a.send({ t: 'predict', champion: 'CSK', orange: 'Virat Kohli', purple: 'Jasprit Bumrah' }); await sleep(300); check(a.s.myPrediction && a.s.myPrediction.champion === 'CSK', 'prediction saved');
  // live season
  b.send({ t: 'tournament', mode: 'live' }); await sleep(300); check(b.err.some(e => /Only the host/.test(e)), 'only the host can start the season');
  a.send({ t: 'tournament', mode: 'live' }); await sleep(3000); a.send({ t: 'getTournament' }); await sleep(800); const T = a.T;
  check(T && T.live && a.s.live && a.s.live.n === 0 && a.s.live.total === T.matches.length, `live season created (${T && T.matches.length} matches, n=0)`);
  check(T.lineups.CSK.strategy === 'attack' && T.lineups.CSK.xi.length === 11 && T.lineups.CSK.xi.some(p => p.pid === capt) && T.lineups.CSK.captain === capt, 'plan used: strategy, captain and chosen XI');
  check(a.s.predictions && a.s.predictions[Object.keys(a.s.predictions)[0]], 'predictions revealed once the season starts');
  b.send({ t: 'live', action: 'next' }); await sleep(200); check(b.err.some(e => /Only the host/.test(e)), 'only the host controls matches');
  a.send({ t: 'live', action: 'next' }); await sleep(300); check(a.s.live.current && a.s.live.current.no === 1, 'match 1 started live (shared start time)');
  const t1 = Date.now(); while (a.s.live.n < 1 && Date.now() - t1 < 20000) await sleep(200); check(a.s.live.n === 1 && !a.s.live.current, `result revealed when the match ends (n=${a.s.live.n})`);
  a.send({ t: 'live', action: 'skip' }); await sleep(400); check(a.s.live.n === a.s.live.total, 'skip reveals the whole season');
  check(T.progress && T.progress.length > 0, `progression computed (${T.progress && T.progress.length} players, e.g. ${T.progress[0].name} ${T.progress[0].d})`);
  a.send({ t: 'restart' }); await sleep(500); check(a.s.phase === 'lobby' && a.s.seasonNo === 2, 'next season: back to the lobby, season 2');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
