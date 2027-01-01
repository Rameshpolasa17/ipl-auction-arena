const T = require('../lib/tournament.js'), S = require('../public/tstats.js');
const cat = require('../data/players/ipl-allstars.json').players, top = require('../data/players/top40-current.json').players, all = cat.concat(top);
const ALL = ['CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG'];
for (const n of [2, 3, 4, 7, 10]) {
  const teams = ALL.slice(0, n), sq = {}; teams.forEach((t, i) => sq[t] = top.slice(i * 4, i * 4 + 4).map(p => p.id));
  const L = T.buildLineups(sq, all, 777 + n), out = T.playSeason(L, 777 + n), m = out.matches;
  const tot = m.flatMap(x => x.innings.map(i => i.total)), agg = S.aggregate(m, L), A = S.awards(agg, m, L);
  console.log(`n=${n} format=${out.format} matches=${m.length} league=${out.leagueCount} avg=${(tot.reduce((a, b) => a + b, 0) / tot.length).toFixed(0)} champ=${out.champion} P/team=${out.table.map(r => r.P).join(',')} orange=${A.orange.name} ${A.orange.runs}`);
  if (n === 4) { console.log(teams[0], L[teams[0]].xi.map(s => `${s.name}${s.support ? (s.src === '2025' ? '(25)' : '(x)') : '*'}:${s.pos}`).join(', ')); console.log(teams[1], L[teams[1]].xi.map(s => `${s.name}${s.support ? (s.src === '2025' ? '(25)' : '(x)') : '*'}:${s.pos}`).join(', ')); }
}
