// Chat / reactions: relay to everyone, validation, rate limits, host mute, history on rejoin.
const { spawn } = require('child_process'); const WebSocket = require('ws'); const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const PORT = 3116, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ipl-')); const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() { const c = { token: crypto.randomBytes(16).toString('hex'), chat: [], react: [], errors: [], hist: null };
  c.connect = () => new Promise(res => { c.ws = new WebSocket(`ws://localhost:${PORT}/ws`); c.ws.on('open', () => { c.send({ t: 'hello', token: c.token }); res(); }); c.ws.on('message', d => { const m = JSON.parse(d); if (m.t === 'chatmsg') c.chat.push(m.m); else if (m.t === 'react') c.react.push(m); else if (m.t === 'error') c.errors.push(m.msg); else if (m.t === 'chathist') c.hist = m.msgs; else if (m.t === 'state') c.s = m.s; }); });
  c.send = o => c.ws.send(JSON.stringify(o)); return c; }
(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env: { ...process.env, PORT, IPL_DATA_DIR: tmp }, stdio: 'inherit' }); await sleep(900);
  const a = client(), b = client(); await a.connect(); await b.connect(); let ok = true; const check = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) ok = false; };
  a.send({ t: 'create', name: 'Asha', roomName: 'x', seasonId: 'alltime40' }); await sleep(500); const code = a.s.code;
  b.send({ t: 'join', code, name: 'Bala' }); await sleep(500);
  check(a.chat.some(m => m.k === 'sys' && /Bala joined/.test(m.text)), 'join announced in chat');
  a.send({ t: 'claim', teamId: 'CSK' }); b.send({ t: 'claim', teamId: 'MI' }); await sleep(300);
  a.send({ t: 'chat', text: 'Hello <b>friends</b> @Bala 🔥', to: 'MI' }); await sleep(300);
  const got = b.chat.find(m => m.k === 'msg'); check(got && got.name === 'Asha' && got.teamId === 'CSK' && got.to === 'MI' && got.text.includes('@Bala'), 'text chat relayed with sender, team and target');
  a.send({ t: 'chat', text: 'spam' }); a.send({ t: 'chat', text: 'spam2' }); await sleep(300); check(a.errors.includes('Slow down a little'), 'chat rate limit per player');
  a.send({ t: 'react', emoji: '🔥', target: 'MI' }); await sleep(200); check(b.react.some(r => r.emoji === '🔥' && r.target === 'MI' && r.name === 'Asha'), 'emoji reaction aimed at MI reaches everyone');
  b.send({ t: 'react', emoji: 'NOT-AN-EMOJI' }); await sleep(200); check(!a.react.some(r => r.emoji === 'NOT-AN-EMOJI'), 'non-whitelisted emoji rejected');
  a.send({ t: 'sfx', kind: 'airhorn' }); a.send({ t: 'sfx', kind: 'nope' }); await sleep(200); check(b.react.filter(r => r.sfx).length === 1 && b.react.find(r => r.sfx).sfx === 'airhorn', 'sound reaction relayed once, invalid kind dropped');
  b.send({ t: 'mute', memberId: a.s.me.id, on: true }); await sleep(200); check(b.chat.every(m => !/muted by the host/.test(m.text)), 'non-host cannot mute');
  a.send({ t: 'mute', memberId: b.s.me.id, on: true }); await sleep(300); b.send({ t: 'chat', text: 'can you hear me' }); await sleep(900); check(b.errors.includes('The host has muted you'), 'host mute blocks chat');
  b.send({ t: 'react', emoji: '😂' }); await sleep(300); check(!a.react.some(r => r.emoji === '😂'), 'muted player cannot send reactions either');
  a.send({ t: 'mute', memberId: b.s.me.id, on: false }); await sleep(300); b.send({ t: 'chat', text: 'back!' }); await sleep(300); check(a.chat.some(m => m.text === 'back!'), 'unmute restores chat');
  const c2 = client(); await c2.connect(); c2.token = b.token; c2.send({ t: 'hello', token: b.token }); c2.send({ t: 'join', code }); await sleep(600); check(c2.hist && c2.hist.length >= 3, `history sent on (re)join (${c2.hist && c2.hist.length} lines)`);
  srv.kill(); process.exit(ok ? 0 : 1);
})();
