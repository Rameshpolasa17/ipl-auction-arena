// After an auction, the host plays the season: 74 matches, champion, stats; replay must reproduce the stored scorecard.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const TStats = require('../public/tstats.js');
const PORT = 3115, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(900);
  const ws = new WebSocket(`ws://localhost:${PORT}/ws`); let S = null, T = null, R = null; await new Promise(r => ws.on('open', r));
  ws.on('message', d => { const m = JSON.parse(d); if (m.t !== 'state' && m.t !== 'catalog') console.log('  msg', m.t, (m.msg || '').slice(0, 80)); if (m.t === 'state') S = m.s; else if (m.t === 'tournament') T = m.data; else if (m.t === 'error') console.log('  server error:', m.msg); else if (m.t === 'replay') R = m.data; });
  const send = o => ws.send(JSON.stringify(o)); send({ t: 'hello', token: crypto.randomBytes(16).toString('hex') });
  send({ t: 'create', name: 'H', roomName: 't', seasonId: 'top40', mode: 'friends_vs_ai' }); await sleep(500);
  send({ t: 'claim', teamId: 'CSK' }); send({ t: 'settings', settings: { introSeconds: 1, soldSeconds: 1, goingSeconds: 1, bidSeconds: 6, resetSeconds: 3, aiSpeed: 6, mystery: 0 } }); await sleep(300);
  let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  send({ t: 'tournament' }); await sleep(300); check(!S.hasTournament, 'tournament refused before the auction finishes');
  send({ t: 'start' }); const t0 = Date.now();
  while (S.phase !== 'finished' && Date.now() - t0 < 300000) { if (S.phase === 'bidding' && !S.lot.passed.includes('CSK') && S.lot.bidder !== 'CSK') send({ t: 'pass' }); await sleep(120); }
  check(S.phase === 'finished', 'auction finished');
  send({ t: 'tournament' }); await sleep(4000); console.log('  phase', S.phase, 'has', S.hasTournament, 'host', S.me && S.me.isHost); check(S.hasTournament, 'season played (hasTournament)');
  send({ t: 'getTournament' }); await sleep(600); check(!!T && T.matches.length === 74, `74 matches (${T && T.matches.length}), champion ${T && T.champion}`);
  check(T.matches.slice(0, 70).every(m => m.stage === 'League') && T.matches[73].stage === 'Final', 'league then playoffs then final');
  check(T.table.every(r => r.P === 14), 'every team played 14 league matches');
  const agg = TStats.aggregate(T.matches, T.lineups), A = TStats.awards(agg, T.matches, T.lineups);
  console.log(`  orange ${A.orange.name} ${A.orange.runs} | purple ${A.purple.name} ${A.purple.wk} | mvp ${A.mvp.name}`);
  check(A.orange.runs > 300 && A.purple.wk > 10, 'cap values plausible');
  const m = T.matches[10]; send({ t: 'replay', no: m.no }); await sleep(600);
  check(R && R.same && R.balls[0].length > 100, `replay of match ${m.no} reproduces the stored scorecard (${R && R.balls[0].length} deliveries in innings 1)`);
  const fin = R && R.balls[0].filter(b => b.k !== 'wd' && b.k !== 'nb').length; check(fin === m.innings[0].balls, 'replay legal balls match scorecard');
  send({ t: 'restart' }); await sleep(500); check(S.phase === 'lobby' && !S.hasTournament, 'restart clears the season');
  srv.kill(); process.exit(ok ? 0 : 1);
})();
