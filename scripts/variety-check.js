// How varied are the cap winners? Same squads, 20 different seasons. node scripts/variety-check.js
const T = require('../lib/tournament.js'), S = require('../public/tstats.js');
const cat = require('../data/players/ipl-allstars.json').players, top = require('../data/players/top40-current.json').players, all = cat.concat(top);
const teams = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS'];
const orange = {}, purple = {}, topRuns = [], topWk = [], in5r = {}, in5w = {}; const N = 20;
for (let seed = 100; seed < 100 + N; seed++) { const sh = top.slice().sort(() => Math.random() - 0.5), sq = {}; teams.forEach((t, i) => sq[t] = sh.slice(i * 5, i * 5 + 5).map(p => p.id)); const L = T.buildLineups(sq, all, seed), o = T.playSeason(L, seed), agg = S.aggregate(o.matches, L), P = Object.values(agg.players);
  const r = P.sort((a, b) => b.runs - a.runs), w = P.slice().sort((a, b) => b.wk - a.wk || a.econ - b.econ); orange[r[0].name] = (orange[r[0].name] || 0) + 1; purple[w[0].name] = (purple[w[0].name] || 0) + 1; topRuns.push(r[0].runs); topWk.push(w[0].wk);
  r.slice(0, 5).forEach(p => in5r[p.name] = (in5r[p.name] || 0) + 1); w.slice(0, 5).forEach(p => in5w[p.name] = (in5w[p.name] || 0) + 1); }
const fmt = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => `${k} ${v}/${N}`).join(', ');
console.log('distinct Orange Cap winners:', Object.keys(orange).length, '| most frequent:', fmt(orange));
console.log('distinct Purple Cap winners:', Object.keys(purple).length, '| most frequent:', fmt(purple));
console.log('in top-5 runs most often:', fmt(in5r)); console.log('in top-5 wickets most often:', fmt(in5w));
console.log('orange avg', Math.round(topRuns.reduce((a, b) => a + b, 0) / N), 'purple avg', (topWk.reduce((a, b) => a + b, 0) / N).toFixed(1));
