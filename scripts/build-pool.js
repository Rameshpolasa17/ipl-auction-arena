// Builds data/players/ipl-allstars.json = BCCI 2026 list (verified) + well-known IPL players who are NOT in that list
// (retained / not registered), taken from the older general-knowledge list. Added players are flagged verified:false.
// `rating` (0-100) is an UNOFFICIAL game rating given only to the added players (reputation); verified players use the proxy in lib/ai.js.
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..', 'data', 'players');
const off = JSON.parse(fs.readFileSync(path.join(D, 'ipl2026-official.json'), 'utf8'));
const demo = JSON.parse(fs.readFileSync(path.join(D, 'demo-players.json'), 'utf8'));
const key = (p) => { const t = p.name.toLowerCase().replace(/[^a-z \-]/g, '').trim().split(/\s+/); return p.cc + ':' + t[0][0] + ':' + t[t.length - 1].replace(/[^a-z]/g, ''); };
const have = new Set(off.players.map(key));
const RATING = { 5: 94, 4: 80, 3: 64, 2: 46, 1: 32 };
const extra = demo.players.filter(p => !have.has(key(p))).map((p, i) => ({ ...p, id: 'X' + String(i + 1).padStart(3, '0'), flag: '', rating: RATING[p.tier], verified: false, source: 'general knowledge (unverified)', category: 'Added star (unverified)', stats: null, iplTeams: null }));
const players = off.players.map(p => ({ ...p, verified: true, source: 'BCCI auction list 8 Dec 2025' })).concat(extra);
fs.writeFileSync(path.join(D, 'ipl-allstars.json'), JSON.stringify({ id: 'ipl-allstars', name: 'IPL all-stars pool', verified: false, source: 'BCCI list + added stars',
  disclaimer: `${off.players.length} players come from the BCCI 2026 auction list (verified fields). ${extra.length} well-known IPL players not on that list were added from general knowledge (role/style only; base price, rating and capped flag are unofficial game values). Replace by importing an official list.`, players }, null, 1));
console.log('official', off.players.length, 'added', extra.length, '->', players.length); console.log(extra.map(p => p.name).join(', '));
