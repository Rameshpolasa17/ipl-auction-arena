// Offline sanity check of AI pricing (round 1, empty squads, 10 AI teams). node scripts/price-sim.js [runs]
const AI = require('../lib/ai'); const { incrementFor } = require('../lib/engine');
const season = require('../data/seasons/ipl2026-official.json'); const players = require('../data/players/ipl2026-official.json').players;
const R = season.rules, byId = Object.fromEntries(players.map(p => [p.id, p])); const ids = ['CSK','MI','RCB','KKR','SRH','RR','DC','PBKS','GT','LSG'];
const runs = +process.argv[2] || 20; const groups = {}; let sold = 0, total = 0, big = 0, over10 = 0, top = []; const wins = {};
for (let r = 0; r < runs; r++) {
  const per = AI.assignPersonas(ids, Math.random);
  for (const p of players) {
    total++; const hype = Math.pow(Math.random(), 3); const g = (groups[p.base] = groups[p.base] || { n: 0, sold: [], });
    g.n++;
    const vals = ids.map(id => ({ id, v: AI.valuation({ persona: per[id], player: p, team: { squad: [] }, rules: R, byId, maxLegal: R.purse - 17 * R.minBase, hype, round: 1 }, Math.random) })).filter(x => x.v >= p.base).sort((a, b) => b.v - a.v);
    if (!vals.length) continue;
    const price = vals[1] ? Math.min(vals[0].v, vals[1].v + incrementFor(R, vals[1].v)) : p.base;
    sold++; g.sold.push(price); wins[vals[0].id] = (wins[vals[0].id] || 0) + 1; if (price >= 1500) big++; if (price >= 1000) over10++; top.push([price, p.name]);
  }
}
const q = (a, f) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * f))] : 0; const cr = l => (l / 100).toFixed(2) + 'Cr';
for (const b of Object.keys(groups).map(Number).sort((a, b) => a - b)) { const g = groups[b], s = g.sold.sort((x, y) => x - y); console.log(`base ${String(b).padStart(3)}L: n=${g.n / runs} sold ${(100 * s.length / g.n).toFixed(0)}%  median ${cr(q(s, .5))}  p90 ${cr(q(s, .9))}  max ${cr(s[s.length - 1] || 0)}  at-base ${(100 * s.filter(x => x === b).length / Math.max(1, s.length)).toFixed(0)}%`); }
console.log(`overall sold ${(100 * sold / total).toFixed(0)}% | per auction: >=10Cr ${(over10 / runs).toFixed(1)}, >=15Cr ${(big / runs).toFixed(1)}`);
console.log('winners', JSON.stringify(wins));
