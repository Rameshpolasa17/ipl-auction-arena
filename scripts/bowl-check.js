// Diagnostic: who bowls in simulated matches (share of overs by role, and how many overs main bowlers get).
const T = require('../lib/tournament'); const cat = require('../data/players/top100-current.json').players;
const mulberry = T.mulberry; let seedN = +process.argv[2] || 7; const rng = mulberry(seedN);
const ids = ['CSK', 'MI', 'RCB', 'KKR']; const roleOvers = { BAT: 0, WK: 0, AR: 0, BOWL: 0 }, mainOv = []; let matches = 0, partTimerMatches = 0;
for (let r = 0; r < 60; r++) {
  const pool = cat.slice().sort(() => rng() - 0.5), sq = {}; ids.forEach(t => sq[t] = pool.splice(0, 5).map(p => p.id));
  const L = T.buildLineups(sq, cat, 1000 + r, {}, {});
  for (let m = 0; m < 6; m++) {
    const a = ids[m % 4], b = ids[(m + 1) % 4], res = T.simulateMatch(L[a], L[b], 5000 + r * 10 + m, { no: m + 1, stage: 'League', venue: ['X', 1], gA: 1, gB: 1, ss: 1, bv: 2 }, false);
    matches++; for (const inn of res.innings) { const bowlXI = res.xis[inn.team === a ? b : a]; let pt = false; for (const w of inn.bowling) { const p = bowlXI[w.p]; roleOvers[p.role] += w.b / 6; if (p.role === 'BOWL') mainOv.push(w.b / 6); if ((p.role === 'BAT' || p.role === 'WK') && w.b >= 6) pt = true; } if (pt) partTimerMatches++; }
  }
}
const tot = Object.values(roleOvers).reduce((a, b) => a + b, 0);
console.log('matches', matches, 'overs share', Object.fromEntries(Object.entries(roleOvers).map(([k, v]) => [k, (v / tot * 100).toFixed(1) + '%'])), 'avg overs per BOWL who bowled', (mainOv.reduce((a, b) => a + b, 0) / mainOv.length).toFixed(2), 'innings where a BAT/WK bowled 1+ over', partTimerMatches);
