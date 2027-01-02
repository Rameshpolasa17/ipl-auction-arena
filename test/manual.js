// Season played by hand: two owners play match 1 ball by ball (toss, bowler choice, shot / delivery each ball), the rest is auto-simulated.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3126, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() { const c = { token: crypto.randomBytes(16).toString('hex'), err: [], ev: [] }; c.connect = () => new Promise(res => { c.ws = new WebSocket(`ws://localhost:${PORT}/ws`); c.ws.on('open', () => { c.send({ t: 'hello', token: c.token }); res(); }); c.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') { c.s = m.s; c.ev.push(...m.ev); } else if (m.t === 'error') c.err.push(m.msg); else if (m.t === 'replay') c.replay = m.data; else if (m.t === 'planOpts') c.opts = m; else if (m.t === 'tournament') c.T = m.data; }); }); c.send = o => c.ws.send(JSON.stringify(o)); return c; }
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(1500);
  const a = client(), b = client(); await a.connect(); await b.connect(); let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  a.send({ t: 'create', name: 'Asha', roomName: 'x', seasonId: 'dream5' }); await sleep(600); b.send({ t: 'join', code: a.s.code, name: 'Bala' }); await sleep(500);
  a.send({ t: 'claim', teamId: 'CSK' }); b.send({ t: 'claim', teamId: 'MI' }); await sleep(300);
  a.send({ t: 'settings', settings: { mystery: 0, liveBallMs: 5, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, bidSeconds: 5, resetSeconds: 3, aiSpeed: 6 } }); b.send({ t: 'ready', ready: true }); await sleep(400); a.send({ t: 'start' }); await sleep(800);
  const full = (c, id) => c.s.teams.find(t => t.id === id).squad.length >= c.s.rules.maxSquad;
  const loop = setInterval(() => { for (const [c, id, other] of [[a, 'CSK', 'MI'], [b, 'MI', 'CSK']]) { const s = c.s; if (!s || s.phase !== 'bidding') continue; const l = s.lot; if (l.bidder === id || l.passed.includes(id)) continue; const me = s.teams.find(t => t.id === id);
    const want = !full(c, id) && l.next <= me.maxBid && (id === 'CSK' ? (!l.bidder || Math.random() < 0.3) : (l.bidder === other ? Math.random() < 0.5 : full(c, other) || Math.random() < 0.3)); if (want) c.send({ t: 'bid', lot: l.no, amount: l.next }); else c.send({ t: 'pass' }); } }, 400);
  const t0 = Date.now(); while (a.s.phase !== 'finished' && Date.now() - t0 < 200000) await sleep(300); clearInterval(loop); check(a.s.phase === 'finished', 'auction finished');
  b.send({ t: 'manualStart' }); await sleep(300); check(b.err.some(e => /Only the host/.test(e)), 'only the host can start a hand-played season');
  a.send({ t: 'manualStart' }); await sleep(500); check(a.s.manual && a.s.manual.fixtures.length > 0 && !a.s.hasTournament, `hand-played season created (${a.s.manual && a.s.manual.fixtures.length} fixtures)`);
  b.send({ t: 'manualCtl', action: 'play', mode: 'manual' }); await sleep(300); check(b.err.some(e => /Only the host/.test(e)), 'only the host starts matches');
  a.send({ t: 'manualCtl', action: 'play', mode: 'manual', overs: 5 }); await sleep(500); check(a.s.manual.match && a.s.manual.match.phase === 'toss', 'match 1 started at the toss');
  const SH = { defend: [2, 3, 4, 5], drive: [2, 3, 4, 5], cut: [0, 1, 2], pull: [5, 6, 7], flick: [5, 6, 7], sweep: [5, 6, 7, 0], loft: [2, 3, 4, 5] }; let batSawVar = false, batSawDel = false;
  const bot = (c, id) => { const M = c.s && c.s.manual && c.s.manual.match; if (!M) return; if (M.phase === 'toss' && M.role === 'toss') c.send({ t: 'mact', a: { k: 'toss', v: 'bat' } });
    if (M.phase === 'bowler' && M.bowlerOptions) { const o = M.bowlerOptions.filter(x => x.ok).sort((p, q) => q.skill - p.skill)[0]; c.send({ t: 'mact', a: { k: 'bowler', i: o.i, field: Math.random() < 0.5 ? 'balanced' : { inner: [0, 1, 1, 0, 0, 1, 1, 0], deep: [1, 0, 1, 1, 1, 0, 0, 1] } } }); }
    if (M.phase === 'bowl' && M.role === 'bowl' && !M.committed.bowl) c.send({ t: 'mact', a: { k: 'deliver', length: ['yorker', 'full', 'good', 'short'][Math.floor(Math.random() * 4)], line: ['wide', 'off', 'stump', 'leg'][Math.floor(Math.random() * 4)], var: ['quick', 'normal', 'slower'][Math.floor(Math.random() * 3)] } });
    if (M.phase === 'bat' && M.role === 'bat' && !M.committed.bat) { if (M.delivery) { batSawDel = true; if (M.delivery.var !== undefined) batSawVar = true; } const shot = Object.keys(SH)[Math.floor(Math.random() * 7)], d = SH[shot]; c.send({ t: 'mact', a: { k: 'play', shot, dir: d[Math.floor(Math.random() * d.length)], power: ['safe', 'normal', 'power'][Math.floor(Math.random() * 3)] } }); } };
  const loop2 = setInterval(() => { bot(a, 'CSK'); bot(b, 'MI'); }, 120); let sawBowlerOpts = false;
  const t1 = Date.now(); while (a.s.manual && a.s.manual.match && Date.now() - t1 < 170000) { const M = a.s.manual.match; if (M.bowlerOptions) sawBowlerOpts = true; await sleep(250); } clearInterval(loop2);
  check(a.s.manual && !a.s.manual.match && a.s.manual.played === 1, `match 1 finished (${a.s.manual && a.s.manual.played} played)`); const fx = a.s.manual.fixtures[0]; check(fx.status === 'done' && /won/.test(fx.sum) && fx.manual, 'result recorded: ' + fx.sum);
  check(sawBowlerOpts, 'bowler list offered to the bowling captain'); check(batSawDel && !batSawVar, 'the batter sees length and line of the ball but not the pace variation');
  const tb = a.s.manual.table.reduce((x, r) => x + r.P, 0); check(tb === 2, 'table updated for both teams');
  a.send({ t: 'manualCtl', action: 'rest' }); await sleep(2500); check(a.s.hasTournament && !a.s.manual, 'rest of the season auto-simulated; season complete'); a.send({ t: 'getTournament' }); await sleep(800);
  check(a.T && a.T.matches[0].manual && a.T.matches.length > 1 && a.T.champion, `tournament object complete (${a.T && a.T.matches.length} matches, champion ${a.T && a.T.champion})`);
  a.send({ t: 'replay', no: 1 }); await sleep(600); check(a.replay && a.replay.balls && a.replay.balls[0].length > 10, 'hand-played match can be replayed ball by ball');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
