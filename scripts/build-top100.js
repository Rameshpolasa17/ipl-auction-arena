// Top 100 CURRENT IPL stars = the top 80 (build-top80.js) plus 20 more. Subjective selection from general knowledge, not a stats ranking.
const fs = require('fs'), path = require('path'); const D = path.join(__dirname, '..', 'data', 'players');
const pool = JSON.parse(fs.readFileSync(path.join(D, 'ipl-allstars.json'), 'utf8')).players;
const first80 = JSON.parse(fs.readFileSync(path.join(D, 'top80-current.json'), 'utf8')).players;
const NEXT = ['Khaleel Ahmed', 'Yash Dayal', 'Naman Dhir', 'Nehal Wadhera', 'Ayush Badoni', 'Rahul Tewatia', 'Angkrish Raghuvanshi', 'Ashutosh Sharma', 'Matheesha Pathirana', 'Wanindu Hasaranga', 'Rachin Ravindra', 'Devon Conway', 'Jake Fraser-McGurk', 'Josh Inglis', 'Mustafizur Rahman', 'Anrich Nortje', 'Mujeeb Rahman', 'Maheesh Theekshana', 'Cameron Green', 'Glenn Phillips'];
const extra = NEXT.map((n, i) => { const p = pool.find(x => x.name.toLowerCase() === n.toLowerCase()); if (!p) throw new Error('missing ' + n); return { ...p, id: 'S' + String(81 + i).padStart(2, '0'), base: 100, tier: 3, rating: Math.max(p.rating || 0, 66), category: 'Top-100 current IPL star' }; });
const players = first80.concat(extra); if (new Set(players.map(p => p.name)).size !== players.length) throw new Error('duplicate names');
fs.writeFileSync(path.join(D, 'top100-current.json'), JSON.stringify({ id: 'top100-current', name: 'Top 100 current IPL stars', verified: false, disclaimer: 'A subjective top 100 of players currently playing in the IPL, chosen from general knowledge. Ratings/base prices are unofficial game values; no statistics are shown.', players }, null, 1));
console.log(players.length, 'players,', players.filter(p => p.overseas).length, 'overseas');
