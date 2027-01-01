// Top 40 CURRENT IPL stars: a subjective selection (general knowledge) from the current-players pool. Not a statistics ranking.
const fs = require('fs'), path = require('path'); const D = path.join(__dirname, '..', 'data', 'players');
const pool = JSON.parse(fs.readFileSync(path.join(D, 'ipl-allstars.json'), 'utf8')).players;
const NAMES = ['Virat Kohli', 'Rohit Sharma', 'Jasprit Bumrah', 'Rishabh Pant', 'Hardik Pandya', 'Shubman Gill', 'Suryakumar Yadav', 'Ravindra Jadeja', 'Jos Buttler', 'Pat Cummins', 'Rashid Khan', 'MS Dhoni', 'KL Rahul', 'Shreyas Iyer', 'Yashasvi Jaiswal', 'Sanju Samson',
  'Mohammed Shami', 'Mohammed Siraj', 'Arshdeep Singh', 'Kuldeep Yadav', 'Yuzvendra Chahal', 'Axar Patel', 'Ishan Kishan', 'Ruturaj Gaikwad', 'Tilak Varma', 'Varun Chakravarthy', 'Bhuvneshwar Kumar', 'Abhishek Sharma', 'Jofra Archer', 'Liam Livingstone',
  'Mitchell Starc', 'Josh Hazlewood', 'Travis Head', 'Glenn Maxwell', 'Kagiso Rabada', 'Heinrich Klaasen', 'Trent Boult', 'Nicholas Pooran', 'Andre Russell', 'Sunil Narine'];
const players = NAMES.map((n, i) => { const p = pool.find(x => x.name === n); if (!p) throw new Error('missing ' + n); return { ...p, id: 'T' + String(i + 1).padStart(2, '0'), base: 200, tier: 5, rating: Math.max(p.rating || 0, 88), category: 'Top-40 current IPL star' }; });
fs.writeFileSync(path.join(D, 'top40-current.json'), JSON.stringify({ id: 'top40-current', name: 'Top 40 current IPL stars', verified: false, disclaimer: 'A subjective top 40 of players currently playing in the IPL, chosen from general knowledge. Ratings/base price are unofficial game values; no statistics are shown.', players }, null, 1));
console.log(players.length, 'players,', players.filter(p => p.overseas).length, 'overseas');
