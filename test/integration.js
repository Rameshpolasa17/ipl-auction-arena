// End-to-end test: spawns the real server, connects 3 human WebSocket clients, runs a whole auction.
const { spawn } = require('child_process');
const WebSocket = require('ws');
const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3111;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-'));
let failures = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failures++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function client(name) {
  const token = crypto.randomBytes(16).toString('hex');
  const c = { name, token, state: null, catalog: null, events: [], errors: [], toasts: [] };
  c.connect = () => new Promise((res) => {
    c.ws = new WebSocket(`ws://localhost:${PORT}/ws`);
    c.ws.on('open', () => { c.send({ t: 'hello', token: c.token }); res(); });
    c.ws.on('message', (d) => { const m = JSON.parse(d); if (m.t === 'state') { c.state = m.s; c.events.push(...m.ev); } else if (m.t === 'catalog') c.catalog = m.players; else if (m.t === 'error') c.errors.push(m.msg); else if (m.t === 'toast') c.toasts.push(m.msg); else if (m.t === 'joined') c.code = m.code; });
  });
  c.send = (o) => c.ws.send(JSON.stringify(o));
  return c;
}
async function until(fn, ms, label) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(50); } console.log('  timeout waiting for', label); return false; }

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: ['ignore', 'ignore', 'inherit'] });
  await sleep(1500);
  const host = client('Host'), f1 = client('Friend1'), f2 = client('Friend2');
  await Promise.all([host.connect(), f1.connect(), f2.connect()]);
  console.log('Room creation / join');
  host.send({ t: 'create', name: 'Host', roomName: 'Test', password: 'pw1', seasonId: 'ipl2026-official', mode: 'friends_vs_ai' });
  await until(() => host.code, 2000, 'create');
  ok(!!host.code && /^[A-Z0-9]{6}$/.test(host.code), 'room code generated: ' + host.code);
  f1.send({ t: 'join', code: host.code, name: 'Friend1', password: 'bad' }); await sleep(300);
  ok(f1.errors.includes('Wrong room password'), 'wrong password rejected');
  f1.send({ t: 'join', code: host.code, name: 'Friend1', password: 'pw1' });
  f2.send({ t: 'join', code: host.code, name: 'Friend2', password: 'pw1' });
  await until(() => f1.code && f2.code && host.state && host.state.members.length === 3, 2000, 'join');
  ok(host.state.members.length === 3, 'three members in lobby');
  ok(host.catalog && host.catalog.length > 100, 'player catalogue delivered: ' + (host.catalog || []).length);

  console.log('Team assignment');
  host.send({ t: 'claim', teamId: 'CSK' }); f1.send({ t: 'claim', teamId: 'MI' }); f2.send({ t: 'claim', teamId: 'MI' });
  await sleep(400);
  ok(f2.errors.includes('Team already taken'), 'duplicate franchise claim rejected');
  host.send({ t: 'assign', memberId: f2.state.me.id, teamId: 'RCB' }); await sleep(300);
  ok(host.state.teams.find(t => t.id === 'RCB').memberId === f2.state.me.id, 'host assigned RCB to Friend2');
  f1.send({ t: 'settings', settings: { mode: 'custom' } }); await sleep(200);
  ok(f1.errors.includes('Only the host can change settings'), 'non-host cannot change settings');
  host.send({ t: 'settings', settings: { mode: 'custom', poolSize: 10, useAI: true, mystery: 0, bidSeconds: 6, resetSeconds: 3, introSeconds: 1, soldSeconds: 1, goingSeconds: 0.5, aiSpeed: 8, purseCr: 60, minSquad: 3, maxSquad: 6, maxOverseas: 3 } }); await sleep(300);
  ok(host.state.customDiffs.includes('purse'), 'custom rules flagged unofficial: ' + host.state.customDiffs.join(','));
  f1.send({ t: 'start' }); await sleep(200);
  ok(f1.errors.includes('Only the host can start'), 'non-host cannot start');
  host.send({ t: 'start' }); await sleep(300);
  ok(host.errors.some(e => /not ready/.test(e)), 'start blocked until friends ready');
  f1.send({ t: 'ready', ready: true }); f2.send({ t: 'ready', ready: true }); await sleep(300);
  host.send({ t: 'start' });
  await until(() => host.state.phase !== 'lobby', 2000, 'start');
  ok(host.state.phase !== 'lobby', 'auction started');

  console.log('Simultaneous bid test');
  const clients = [host, f1, f2];
  await until(() => host.state.phase === 'bidding' && host.state.lot.bidder === null, 8000, 'open bidding w/o bid');
  // find a lot where nobody has bid yet and race two humans on the same amount
  const lot = host.state.lot;
  host.send({ t: 'bid', lot: lot.no, amount: lot.next }); f1.send({ t: 'bid', lot: lot.no, amount: lot.next }); f2.send({ t: 'bid', lot: lot.no, amount: lot.next });
  await sleep(500);
  const bidEvs = host.events.filter(e => e.e === 'bid' && e.pid === lot.pid && e.amount === lot.next);
  ok(bidEvs.length === 1, `exactly one of three simultaneous equal bids accepted (got ${bidEvs.length})`);
  ok(host.toasts.length + f1.toasts.length + f2.toasts.length >= 2, 'losers were told they were outbid');

  console.log('Reconnection');
  const old = f1.state.me.id; f1.ws.close(); await sleep(500);
  ok(host.state.members.find(m => m.id === old).connected === false, 'disconnect visible to host');
  await f1.connect(); f1.send({ t: 'join', code: host.code, password: 'pw1', name: 'Friend1' });
  await until(() => f1.state && f1.state.me && f1.state.me.id === old && f1.state.me.teamId === 'MI', 2000, 'rejoin');
  ok(f1.state.me.teamId === 'MI' && f1.state.phase !== 'lobby', 'reconnected mid-auction with same franchise');

  console.log('Pause / resume (host only)');
  f1.send({ t: 'pause' }); await sleep(200); ok(f1.errors.includes('Only the host can pause'), 'non-host pause rejected');
  host.send({ t: 'pause' }); await sleep(300);
  const pausedNo = host.state.progress.idx; const endsAt1 = host.state.lot.endsAt;
  await sleep(1200); ok(host.state.paused && host.state.progress.idx === pausedNo, 'auction frozen while paused');
  host.send({ t: 'resume' }); await sleep(300); ok(!host.state.paused, 'resumed');

  console.log('Running full auction (humans bid opportunistically, AI plays)');
  let illegalAccepted = 0;
  const humanLoop = setInterval(() => {
    for (const c of clients) {
      const s = c.state; if (!s || s.phase !== 'bidding' || s.paused) continue;
      const me = s.teams.find(t => t.id === s.me.teamId); const l = s.lot;
      if (l.bidder === me.id || Math.random() > 0.2) continue;
      const p = c.catalog.find(x => x.id === l.pid);
      if (l.next <= Math.min(me.maxBid, p.base * 2.5)) c.send({ t: 'bid', lot: l.no, amount: l.next });
    }
  }, 300);
  const done = await until(() => host.state.phase === 'finished', 300000, 'finish');
  if (!done) console.log('  state:', host.state.phase, 'lot', host.state.progress.idx + '/' + host.state.progress.total, 'round', host.state.progress.round, JSON.stringify(host.state.lot && { cur: host.state.lot.current, by: host.state.lot.bidder, going: host.state.lot.going }), 'paused', host.state.paused);
  clearInterval(humanLoop);
  ok(done, 'auction finished');
  const S = host.state, cat = Object.fromEntries(host.catalog.map(p => [p.id, p])), R = S.rules;
  const sold = S.sales.map(x => x.pid);
  ok(new Set(sold).size === sold.length, `no player sold twice (${sold.length} sales)`);
  let purseOk = true, limitsOk = true, minOk = true;
  for (const t of S.teams) {
    const spent = t.squad.reduce((a, x) => a + x.price, 0);
    if (spent + t.purse !== R.purse || t.purse < 0) purseOk = false;
    const os = t.squad.filter(x => cat[x.pid].overseas).length;
    if (t.squad.length > R.maxSquad || os > R.maxOverseas) limitsOk = false;
    const need = Math.max(0, R.minSquad - t.squad.length);
    if (t.purse < 0) minOk = false;
  }
  ok(purseOk, 'purse + spend == starting purse for all 10 teams; none negative');
  ok(limitsOk, 'squad & overseas limits respected by humans and AI');
  const sums = S.teams.map(t => `${t.id}:${t.squad.length}p/${(t.purse / 100).toFixed(1)}Cr`).join(' ');
  console.log('  ', sums);
  ok(S.sales.every(x => x.price >= x.base), 'every sale >= base price');
  ok(S.sales.every(x => { const t = S.teams.find(t => t.id === x.teamId); return t.squad.some(q => q.pid === x.pid && q.price === x.price); }), 'sales ledger matches squads');
  ok(S.results && Object.keys(S.results.teams).length === 10 && S.results.awards.king, 'results + awards computed');
  host.send({ t: 'history' }); let hist = null; host.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'history') hist = m.bids; }); await until(() => hist, 2000, 'history');
  ok(hist && hist.length >= S.sales.length, `bid history available (${hist && hist.length} bids)`);
  const aiBids = host.events.filter(e => e.e === 'bid' && !['CSK', 'MI', 'RCB'].includes(e.teamId)).length;
  ok(aiBids >= 1, `AI teams placed bids (${aiBids})`);
  const personas = new Set(S.teams.filter(t => t.persona).map(t => t.persona)); ok(personas.size >= 5, 'AI teams have distinct personalities: ' + [...personas].join(','));

  console.log('Persistence'); await sleep(800);
  await new Promise(r => { srv.once('exit', r); srv.kill(); }); await sleep(300);
  const srv2 = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: ['ignore', 'ignore', 'inherit'] });
  await sleep(3500);
  const again = client('Host'); again.token = host.token; await again.connect(); again.send({ t: 'join', code: host.code, password: 'pw1' });
  await until(() => again.state, 2000, 'restore');
  ok(again.state && again.state.phase === 'finished' && again.state.sales.length === S.sales.length, 'room state restored from disk after server restart');
  srv2.kill();
  console.log(failures ? `\n${failures} FAILED` : '\nALL PASSED'); process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
