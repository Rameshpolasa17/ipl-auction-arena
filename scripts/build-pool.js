// Builds data/players/ipl-allstars.json = BCCI 2026 list (verified fields) + well-known CURRENT IPL players who are not on that list
// (retained by franchises). "Current" = played IPL 2025 or is on the 2026 list; retired / non-IPL players are dropped.
// Added players carry an IPL 2025 team and a game `rating` taken from general knowledge - both UNVERIFIED.
const fs = require('fs'), path = require('path');
const D = path.join(__dirname, '..', 'data', 'players');
const off = JSON.parse(fs.readFileSync(path.join(D, 'ipl2026-official.json'), 'utf8'));
const demo = JSON.parse(fs.readFileSync(path.join(D, 'demo-players.json'), 'utf8'));
// IPL 2025 franchise of each added player (general knowledge). Anyone not listed here is treated as not currently playing and dropped.
const T25 = {
  'Virat Kohli': 'RCB', 'Rohit Sharma': 'MI', 'Jasprit Bumrah': 'MI', 'Rishabh Pant': 'LSG', 'Hardik Pandya': 'MI', 'Shubman Gill': 'GT', 'Suryakumar Yadav': 'MI', 'Ravindra Jadeja': 'CSK', 'KL Rahul': 'DC', 'Shreyas Iyer': 'PBKS',
  'Yashasvi Jaiswal': 'RR', 'Sanju Samson': 'RR', 'Mohammed Shami': 'SRH', 'Mohammed Siraj': 'GT', 'Arshdeep Singh': 'PBKS', 'Kuldeep Yadav': 'DC', 'Yuzvendra Chahal': 'PBKS', 'Axar Patel': 'DC', 'Washington Sundar': 'GT', 'Ishan Kishan': 'SRH',
  'Ruturaj Gaikwad': 'CSK', 'Tilak Varma': 'MI', 'Rinku Singh': 'KKR', 'Varun Chakravarthy': 'KKR', 'Bhuvneshwar Kumar': 'RCB', 'Deepak Chahar': 'MI', 'T Natarajan': 'DC', 'Prasidh Krishna': 'GT', 'Avesh Khan': 'LSG', 'Harshit Rana': 'KKR',
  'Nitish Kumar Reddy': 'SRH', 'Abhishek Sharma': 'SRH', 'Shivam Dube': 'CSK', 'Venkatesh Iyer': 'KKR', 'Dhruv Jurel': 'RR', 'Jitesh Sharma': 'RCB', 'Rajat Patidar': 'RCB', 'Devdutt Padikkal': 'RCB', 'Sai Sudharsan': 'GT', 'Shashank Singh': 'PBKS',
  'Nehal Wadhera': 'PBKS', 'Riyan Parag': 'RR', 'Ayush Badoni': 'LSG', 'Ravi Bishnoi': 'LSG', 'Mayank Yadav': 'LSG', 'Umran Malik': 'KKR', 'Mukesh Kumar': 'DC', 'Khaleel Ahmed': 'CSK', 'Harshal Patel': 'SRH', 'Shardul Thakur': 'LSG',
  'Krunal Pandya': 'RCB', 'Rahul Tewatia': 'GT', 'Vaibhav Suryavanshi': 'RR', 'Ayush Mhatre': 'CSK', 'Priyansh Arya': 'PBKS', 'Prabhsimran Singh': 'PBKS', 'Angkrish Raghuvanshi': 'KKR', 'Naman Dhir': 'MI', 'Vipraj Nigam': 'DC', 'Digvesh Rathi': 'LSG',
  'Yash Dayal': 'RCB', 'Vijaykumar Vyshak': 'PBKS', 'Mohsin Khan': 'LSG', 'Sandeep Sharma': 'RR', 'Tushar Deshpande': 'RR', 'Rahul Chahar': 'SRH', 'Mayank Markande': 'KKR', 'Karn Sharma': 'MI', 'Manish Pandey': 'KKR', 'Ajinkya Rahane': 'KKR',
  'Karun Nair': 'DC', 'Abdul Samad': 'LSG', 'Anuj Rawat': 'GT', 'Robin Minz': 'MI', 'Kumar Kushagra': 'GT', 'Ashutosh Sharma': 'DC', 'Harpreet Brar': 'PBKS', 'Nitish Rana': 'RR', 'Sameer Rizvi': 'DC', 'Ramandeep Singh': 'KKR',
  'Suyash Sharma': 'RCB', 'Vaibhav Arora': 'KKR', 'Mohit Sharma': 'DC', 'Umesh Yadav': 'GT', 'Shahbaz Ahmed': 'LSG',
  'Jos Buttler': 'GT', 'Phil Salt': 'RCB', 'Jofra Archer': 'RR', 'Liam Livingstone': 'RCB', 'Sam Curran': 'CSK', 'Moeen Ali': 'KKR', 'Will Jacks': 'MI', 'Jacob Bethell': 'RCB', 'Mark Wood': 'LSG', 'Pat Cummins': 'SRH',
  'Mitchell Starc': 'DC', 'Josh Hazlewood': 'RCB', 'Travis Head': 'SRH', 'Glenn Maxwell': 'PBKS', 'Marcus Stoinis': 'PBKS', 'Tim David': 'RCB', 'Mitchell Marsh': 'LSG', 'Jake Fraser-McGurk': 'DC', 'Nathan Ellis': 'CSK', 'Josh Inglis': 'PBKS',
  'Kagiso Rabada': 'GT', 'Heinrich Klaasen': 'SRH', 'David Miller': 'LSG', 'Quinton de Kock': 'KKR', 'Aiden Markram': 'LSG', 'Marco Jansen': 'PBKS', 'Tristan Stubbs': 'DC', 'Dewald Brevis': 'CSK', 'Ryan Rickelton': 'MI',
  'Trent Boult': 'MI', 'Mitchell Santner': 'MI', 'Glenn Phillips': 'GT', 'Lockie Ferguson': 'PBKS', 'Nicholas Pooran': 'LSG', 'Andre Russell': 'KKR', 'Sunil Narine': 'KKR', 'Shimron Hetmyer': 'RR', 'Rovman Powell': 'KKR', 'Romario Shepherd': 'RCB',
  'Rashid Khan': 'GT', 'Noor Ahmad': 'CSK', 'Azmatullah Omarzai': 'PBKS', 'Dushmantha Chameera': 'KKR', 'Moeen Ali ': 'KKR',
};
const EXTRA_MANUAL = [{ name: 'MS Dhoni', country: 'India', cc: 'IND', role: 'WK', batting: 'Right-hand bat', bowling: null, tier: 5, team: 'CSK' }];
const first = (n) => n.toLowerCase().replace(/[^a-z ]/g, ' ').trim().split(/\s+/)[0], last = (n) => { const t = n.toLowerCase().replace(/[^a-z\- ]/g, '').trim().split(/\s+/); return t[t.length - 1].replace(/[^a-z]/g, ''); };
const same = (a, b) => a.cc === b.cc && last(a.name) === last(b.name) && (first(a.name).startsWith(first(b.name)) || first(b.name).startsWith(first(a.name)) || first(a.name)[0] === first(b.name)[0] && Math.min(first(a.name).length, first(b.name).length) <= 2);
const RATING = { 5: 94, 4: 80, 3: 64, 2: 46, 1: 32 };
const cands = demo.players.map(p => ({ ...p, team: T25[p.name] })).concat(EXTRA_MANUAL.map((p, i) => ({ id: 'M' + i, flag: '', overseas: false, capped: true, base: 200, age: null, stats: null, photo: null, category: 'Marquee', available: true, ...p })));
const dropped = [], extra = [];
for (const p of cands) {
  if (off.players.some(o => same(o, p))) continue;        // already on the BCCI list
  if (!p.team) { dropped.push(p.name); continue; }        // not a current IPL player
  extra.push({ ...p, id: 'X' + String(extra.length + 1).padStart(3, '0'), flag: '', rating: RATING[p.tier], verified: false, source: 'general knowledge (unverified)', category: 'Retained star (unverified)', stats: null, iplTeams: [p.team], iplExperience: `IPL 2025: ${p.team} (unverified)`, team: undefined });
}
const players = off.players.map(p => ({ ...p, verified: true, source: 'BCCI auction list 8 Dec 2025' })).concat(extra);
fs.writeFileSync(path.join(D, 'ipl-allstars.json'), JSON.stringify({ id: 'ipl-allstars', name: 'Current IPL players pool', verified: false, source: 'BCCI list + retained stars',
  disclaimer: `${off.players.length} players come from the BCCI 2026 auction list (verified fields). ${extra.length} current IPL players retained by their franchises (not on that list) were added from general knowledge: role/style, IPL 2025 team, rating and base price are unofficial. Retired and non-IPL players are excluded.`, players }, null, 1));
console.log('official', off.players.length, 'added', extra.length, 'dropped (not current):', dropped.length, '->', players.length); console.log('dropped:', dropped.join(', '));
