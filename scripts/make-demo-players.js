// Generates data/players/demo-players.json.
// DEMO DATA: real player names with roles/styles from general cricket knowledge. The `tier`
// (1-5) is a DEMO game rating used for AI valuation and base price - it is NOT an official
// ranking, and no career statistics are included (stats stay null until you import verified data).
// Capped flags and ages are not verified. Replace with official IPL auction list via import.
const fs = require('fs'), path = require('path');
const FLAG = { IND:'🇮🇳', ENG:'🏴', AUS:'🇦🇺', RSA:'🇿🇦', NZL:'🇳🇿', WIN:'🌴', AFG:'🇦🇫', SRL:'🇱🇰', BAN:'🇧🇩' };
// Name|Role(BAT,BOWL,AR,WK)|Bat(R/L)|Bowl|Tier|Capped(1/0)
const RAW = `
@IND
Virat Kohli|BAT|R|RM|5|1
Rohit Sharma|BAT|R|OB|5|1
Jasprit Bumrah|BOWL|R|RF|5|1
Rishabh Pant|WK|L||5|1
Hardik Pandya|AR|R|RFM|5|1
Shubman Gill|BAT|R||5|1
Suryakumar Yadav|BAT|R||5|1
Ravindra Jadeja|AR|L|SLA|5|1
KL Rahul|WK|R||4|1
Shreyas Iyer|BAT|R||4|1
Yashasvi Jaiswal|BAT|L||4|1
Sanju Samson|WK|R||4|1
Mohammed Shami|BOWL|R|RFM|4|1
Mohammed Siraj|BOWL|R|RF|4|1
Arshdeep Singh|BOWL|L|LFM|4|1
Kuldeep Yadav|BOWL|L|LWS|4|1
Yuzvendra Chahal|BOWL|R|LB|4|1
Axar Patel|AR|L|SLA|4|1
Washington Sundar|AR|L|OB|3|1
Ishan Kishan|WK|L||4|1
Ruturaj Gaikwad|BAT|R||4|1
Tilak Varma|BAT|L|OB|4|1
Rinku Singh|BAT|L||4|1
Varun Chakravarthy|BOWL|R|MYS|4|1
Ravichandran Ashwin|BOWL|R|OB|4|1
Bhuvneshwar Kumar|BOWL|R|RFM|4|1
Deepak Chahar|BOWL|R|RFM|3|1
T Natarajan|BOWL|L|LFM|3|1
Prasidh Krishna|BOWL|R|RF|3|1
Avesh Khan|BOWL|R|RFM|3|1
Harshit Rana|BOWL|R|RFM|3|1
Nitish Kumar Reddy|AR|R|RM|3|1
Abhishek Sharma|AR|L|SLA|4|1
Shivam Dube|AR|L|RM|3|1
Venkatesh Iyer|AR|L|RM|3|1
Dhruv Jurel|WK|R||3|1
Jitesh Sharma|WK|R||3|1
Rajat Patidar|BAT|R||3|1
Devdutt Padikkal|BAT|L||3|1
Prithvi Shaw|BAT|R||2|1
Sai Sudharsan|BAT|L||3|1
Shashank Singh|AR|R|RM|3|0
Nehal Wadhera|BAT|L||2|0
Riyan Parag|AR|R|OB|3|1
Ayush Badoni|BAT|R||2|0
Ravi Bishnoi|BOWL|R|LB|3|1
Mayank Yadav|BOWL|R|RF|3|1
Umran Malik|BOWL|R|RF|2|1
Mukesh Kumar|BOWL|R|RFM|2|1
Khaleel Ahmed|BOWL|L|LFM|3|1
Harshal Patel|BOWL|R|RFM|3|1
Shardul Thakur|AR|R|RFM|3|1
Krunal Pandya|AR|L|SLA|3|1
Rahul Tewatia|AR|L|LB|2|1
Vaibhav Suryavanshi|BAT|L||2|0
Ayush Mhatre|BAT|R||2|0
Priyansh Arya|BAT|L||2|0
Prabhsimran Singh|WK|R||2|0
Angkrish Raghuvanshi|BAT|R||2|0
Naman Dhir|AR|R|OB|2|0
Vipraj Nigam|AR|R|LB|1|0
Digvesh Rathi|BOWL|R|LB|1|0
Yash Dayal|BOWL|L|LFM|3|0
Vijaykumar Vyshak|BOWL|R|RFM|2|0
Mohsin Khan|BOWL|L|LFM|2|0
Akash Madhwal|BOWL|R|RFM|2|0
Sandeep Sharma|BOWL|R|RFM|2|1
Tushar Deshpande|BOWL|R|RFM|2|0
Rahul Chahar|BOWL|R|LB|2|1
Mayank Markande|BOWL|R|LB|2|1
Karn Sharma|BOWL|R|LB|1|1
Piyush Chawla|BOWL|R|LB|1|1
Manish Pandey|BAT|R||1|1
Ajinkya Rahane|BAT|R||2|1
Karun Nair|BAT|R||2|1
Sarfaraz Khan|BAT|R||2|1
Abdul Samad|BAT|R|LB|2|1
Anuj Rawat|WK|L||1|0
Robin Minz|WK|L||1|0
Kumar Kushagra|WK|R||1|0
Ashutosh Sharma|BAT|R||2|0
Harpreet Brar|AR|L|SLA|2|0
Nitish Rana|BAT|L|OB|2|1
Sameer Rizvi|BAT|R||2|0
Ramandeep Singh|AR|R|RM|2|0
Suyash Sharma|BOWL|R|LB|2|0
Vaibhav Arora|BOWL|R|RFM|2|0
Mohit Sharma|BOWL|R|RFM|2|1
Umesh Yadav|BOWL|R|RF|2|1
Shahbaz Ahmed|AR|L|SLA|2|1
Arshad Khan|AR|L|LFM|1|0
@ENG
Jos Buttler|WK|R||5|1
Phil Salt|WK|R||4|1
Jofra Archer|BOWL|R|RF|4|1
Liam Livingstone|AR|R|LB|4|1
Sam Curran|AR|L|LFM|4|1
Jonny Bairstow|WK|R||3|1
Harry Brook|BAT|R||3|1
Ben Stokes|AR|L|RFM|4|1
Moeen Ali|AR|L|OB|3|1
Will Jacks|AR|R|OB|3|1
Jacob Bethell|AR|L|SLA|2|1
Mark Wood|BOWL|R|RF|3|1
@AUS
Pat Cummins|BOWL|R|RF|5|1
Mitchell Starc|BOWL|L|LF|4|1
Josh Hazlewood|BOWL|R|RF|4|1
Travis Head|BAT|L|OB|4|1
Glenn Maxwell|AR|R|OB|4|1
Marcus Stoinis|AR|R|RFM|3|1
David Warner|BAT|L||3|1
Tim David|AR|R|OB|3|1
Mitchell Marsh|AR|R|RM|3|1
Cameron Green|AR|R|RFM|4|1
Jake Fraser-McGurk|BAT|R||2|1
Adam Zampa|BOWL|R|LB|3|1
Nathan Ellis|BOWL|R|RFM|2|1
Josh Inglis|WK|R||3|1
Spencer Johnson|BOWL|L|LF|2|1
Matthew Short|AR|R|OB|2|1
Steve Smith|BAT|R|LB|2|1
@RSA
Kagiso Rabada|BOWL|R|RF|4|1
Heinrich Klaasen|WK|R||4|1
David Miller|BAT|L||3|1
Quinton de Kock|WK|L||4|1
Aiden Markram|BAT|R|OB|3|1
Marco Jansen|AR|L|LF|3|1
Anrich Nortje|BOWL|R|RF|3|1
Tristan Stubbs|BAT|R|OB|3|1
Lungi Ngidi|BOWL|R|RF|2|1
Dewald Brevis|BAT|R|LB|2|1
Ryan Rickelton|WK|L||3|1
Keshav Maharaj|BOWL|L|SLA|2|1
Gerald Coetzee|BOWL|R|RF|2|1
@NZL
Trent Boult|BOWL|L|LF|4|1
Rachin Ravindra|AR|L|SLA|3|1
Daryl Mitchell|AR|R|RM|3|1
Kane Williamson|BAT|R|OB|3|1
Devon Conway|WK|L||3|1
Mitchell Santner|AR|L|SLA|3|1
Glenn Phillips|AR|R|OB|3|1
Lockie Ferguson|BOWL|R|RF|3|1
Finn Allen|BAT|R||2|1
@WIN
Nicholas Pooran|WK|L||4|1
Andre Russell|AR|R|RF|4|1
Sunil Narine|AR|L|OB|4|1
Shimron Hetmyer|BAT|L||3|1
Rovman Powell|BAT|R|RM|2|1
Shai Hope|WK|R||2|1
Alzarri Joseph|BOWL|R|RF|2|1
Romario Shepherd|AR|R|RFM|2|1
Jason Holder|AR|R|RFM|2|1
Akeal Hosein|BOWL|L|SLA|2|1
@AFG
Rashid Khan|BOWL|R|LB|5|1
Noor Ahmad|BOWL|L|LWS|3|1
Mujeeb Ur Rahman|BOWL|R|OB|2|1
Rahmanullah Gurbaz|WK|R||2|1
Fazalhaq Farooqi|BOWL|L|LFM|2|1
Azmatullah Omarzai|AR|R|RFM|2|1
@SRL
Wanindu Hasaranga|AR|R|LB|3|1
Maheesh Theekshana|BOWL|R|OB|2|1
Matheesha Pathirana|BOWL|R|RF|3|1
Kusal Mendis|WK|R||2|1
Pathum Nissanka|BAT|R||2|1
Dushmantha Chameera|BOWL|R|RF|2|1
@BAN
Mustafizur Rahman|BOWL|L|LFM|3|1
`;
const NAT = { IND:'India', ENG:'England', AUS:'Australia', RSA:'South Africa', NZL:'New Zealand', WIN:'West Indies', AFG:'Afghanistan', SRL:'Sri Lanka', BAN:'Bangladesh' };
const BASE = { 5: 200, 4: 150, 3: 100, 2: 50, 1: 30 };
const players = []; let cc = null; let n = 0;
for (const line of RAW.split('\n')) {
  const l = line.trim(); if (!l) continue;
  if (l[0] === '@') { cc = l.slice(1); continue; }
  const [name, role, bat, bowl, tier, capped] = l.split('|');
  const t = +tier, isCapped = capped === '1';
  players.push({
    id: 'P' + String(++n).padStart(3, '0'), name, country: NAT[cc], cc, flag: FLAG[cc], overseas: cc !== 'IND',
    role, batting: bat === 'L' ? 'Left-hand bat' : 'Right-hand bat', bowling: bowl || null,
    age: null, capped: isCapped, base: isCapped ? BASE[t] : Math.min(BASE[t], 40), tier: t,
    iplTeams: null, iplExperience: null, stats: null, photo: null,
    category: t === 5 ? 'Marquee' : (isCapped ? 'Capped' : 'Uncapped'), available: true,
  });
}
const out = { id: 'demo-players', name: 'DEMO player pool (unverified)', verified: false, source: 'demo',
  disclaimer: 'Demo data for testing only. Names/roles are from general knowledge; tier is a demo game rating; base prices are derived from tier; capped flags, ages, teams and stats are unverified/absent. Import the official auction list to replace it.',
  players };
fs.writeFileSync(path.join(__dirname, '..', 'data', 'players', 'demo-players.json'), JSON.stringify(out, null, 1));
console.log('wrote', players.length, 'players;', players.filter(p => p.overseas).length, 'overseas');
