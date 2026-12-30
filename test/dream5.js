// Dream Five smoke test: one human passes on everything, AI franchises run the auction; checks squads, prices and leaderboard.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3113, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(900);
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); let S = null, cat = null; await new Promise(r => ws.on('open', r));
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'state') S = m.s; else if (m.t === 'catalog') cat = Object.fromEntries(m.players.map(p => [p.id, p])); });
  const send = o => ws.send(JSON.stringify(o)); send({ t: 'hello', token: crypto.randomBytes(16).toString('hex') });
  send({ t: 'create', name: 'H', roomName: 't', seasonId: process.env.SEASON || 'dream5', mode: 'friends_vs_ai' }); await sleep(500);
  send({ t: 'claim', teamId: 'CSK' }); send({ t: 'settings', settings: { introSeconds: 1, soldSeconds: 1, goingSeconds: 1, bidSeconds: 8, resetSeconds: 4 } }); await sleep(300);
  let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  check(S.rules.purse === 12500, `Dream Five rules: squad ${S.rules.minSquad}-${S.rules.maxSquad}, purse ${S.rules.purse}L, pool ${S.settings.poolSize} best`);
  send({ t: 'start' }); const t0 = Date.now();
  while (S.phase !== 'finished' && Date.now() - t0 < 400000) { if (S.phase === 'bidding' && !S.lot.passed.includes('CSK') && S.lot.bidder !== 'CSK') send({ t: 'pass' }); await sleep(120); }
  check(S.phase === 'finished', `finished in ${Math.round((Date.now() - t0) / 1000)}s`);
  const prices = S.sales.map(x => x.price).sort((a, b) => a - b), cr = l => (l / 100).toFixed(1);
  console.log(`  sales ${S.sales.length}, unsold ${S.unsold.length}; price Cr: min ${cr(prices[0])} median ${cr(prices[prices.length >> 1])} p90 ${cr(prices[Math.floor(prices.length * .9)])} max ${cr(prices[prices.length - 1])}`);
  console.log('  top buys:', S.sales.slice().sort((a, b) => b.price - a.price).slice(0, 5).map(x => `${cat[x.pid].name} ${x.teamId} ${cr(x.price)}Cr`).join(', '));
  check(S.teams.every(t => t.squad.length <= S.rules.maxSquad), 'no squad above max');
  console.log('  squads:', S.teams.map(t => `${t.id}:${t.squad.length}/${cr(t.purse)}Cr/r${t.score.rating}`).join(' '));
  const R = S.results; check(R && Object.values(R.teams).every(t => t.rating >= 0 && t.rating <= 100), 'ratings in 0-100');
  console.log('  ratings:', Object.values(R.teams).sort((a, b) => b.rating - a.rating).map(t => `${t.teamId} ${t.rating} (S${t.strength} B${t.balance})`).join(' | '));
  srv.kill(); process.exit(ok ? 0 : 1);
})();
