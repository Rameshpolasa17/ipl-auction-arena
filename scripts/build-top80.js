// Top 80 CURRENT IPL stars: the 40 of build-top40.js plus 40 more, a subjective selection (general knowledge) from the current-players pool.
const fs = require('fs'), path = require('path'); const D = path.join(__dirname, '..', 'data', 'players');
const pool = JSON.parse(fs.readFileSync(path.join(D, 'ipl-allstars.json'), 'utf8')).players;
const first40 = JSON.parse(fs.readFileSync(path.join(D, 'top40-current.json'), 'utf8')).players.map(p => p.name);
const NEXT = ['Vaibhav Suryavanshi', 'Nitish Kumar Reddy', 'Rinku Singh', 'Shivam Dube', 'Washington Sundar', 'Riyan Parag', 'Dhruv Jurel', 'Rajat Patidar', 'Sai Sudharsan', 'Harshit Rana', 'Prasidh Krishna', 'Deepak Chahar', 'Harshal Patel', 'Ravi Bishnoi', 'Venkatesh Iyer', 'Devdutt Padikkal',
  'Jitesh Sharma', 'Shardul Thakur', 'Krunal Pandya', 'T Natarajan', 'Mayank Yadav', 'Ayush Mhatre', 'Priyansh Arya', 'Avesh Khan', 'Prabhsimran Singh', 'Shashank Singh', 'Phil Salt', 'Marcus Stoinis', 'Tim David', 'Mitchell Marsh', 'Aiden Markram', 'Marco Jansen', 'Tristan Stubbs',
  'Quinton de Kock', 'David Miller', 'Sam Curran', 'Will Jacks', 'Noor Ahmad', 'Mitchell Santner', 'Ryan Rickelton'];
const RATING = { 'Vaibhav Suryavanshi': 76, 'Nitish Kumar Reddy': 78, 'Sai Sudharsan': 82, 'Rinku Singh': 82, 'Riyan Parag': 78, 'Priyansh Arya': 74, 'Ayush Mhatre': 72 };
const players = first40.concat(NEXT).map((n, i) => { const p = pool.find(x => x.name.toLowerCase() === n.toLowerCase()); if (!p) throw new Error('missing ' + n);
  const top = i < 40; return { ...p, id: 'S' + String(i + 1).padStart(2, '0'), base: top ? 200 : 150, tier: top ? 5 : 4, rating: top ? Math.max(p.rating || 0, 88) : (RATING[n] || Math.max(p.rating || 0, 74)), category: top ? 'Top-40 current IPL star' : 'Top-80 current IPL star' }; });
if (new Set(players.map(p => p.name)).size !== players.length) throw new Error('duplicate names');
fs.writeFileSync(path.join(D, 'top80-current.json'), JSON.stringify({ id: 'top80-current', name: 'Top 80 current IPL stars', verified: false, disclaimer: 'A subjective top 80 of players currently playing in the IPL, chosen from general knowledge. Ratings/base prices are unofficial game values; no statistics are shown.', players }, null, 1));
console.log(players.length, 'players,', players.filter(p => p.overseas).length, 'overseas');
