// Who actually bowls? Prints, for simulated seasons, overs bowled by role and how often a genuine bowler bowls fewer than 2 overs.
const T = require('../lib/tournament.js');
const cat = require('../data/players/ipl-allstars.json').players, top = require('../data/players/top40-current.json').players, all = cat.concat(top);
const teams = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR'], sq = {}; teams.forEach((t, i) => sq[t] = top.slice(i * 6, i * 6 + 6).map(p => p.id));
const byOvers = { BOWL: 0, AR: 0, BAT: 0, WK: 0 }; let shortChanged = 0, bowlerShort = 0, bowlerTotal = 0, batBowl = 0, inn = 0;
for (let seed = 1; seed <= 3; seed++) { const L = T.buildLineups(sq, all, seed), o = T.playSeason(L, seed);
  for (const m of o.matches) for (const i of m.innings) { inn++; const bt = m.teams.find(x => x !== i.team), X = m.xis[bt]; for (const w of i.bowling) { const p = X[w.p]; byOvers[p.role] += w.b / 6; if (p.role === 'BAT' || p.role === 'WK') batBowl++; }
    for (const p of X) { if (p.role === 'BOWL') { bowlerTotal++; const w = i.bowling.find(b => X[b.p] === p); if (!w || w.b < 12) bowlerShort++; } } } }
const tot = Object.values(byOvers).reduce((a, b) => a + b, 0);
console.log('share of overs by role:', Object.entries(byOvers).map(([k, v]) => `${k} ${(100 * v / tot).toFixed(0)}%`).join('  '));
console.log(`genuine bowlers bowling <2 overs in an innings: ${(100 * bowlerShort / bowlerTotal).toFixed(0)}%   bat/keeper bowling spells: ${batBowl} of ${inn} innings`);
