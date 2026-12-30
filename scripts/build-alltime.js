// All-Time IPL Legends (top 40, 2008-now). THIS SELECTION AND THE RATINGS ARE SUBJECTIVE (general knowledge: titles, runs/wickets, impact);
// they are not computed from a stats database. Name/country/role/style only; no stats are claimed.
const fs = require('fs'), path = require('path');
// name | country | cc | role | batting | bowling | rating(game, 0-100)
const RAW = `
Virat Kohli|India|IND|BAT|R|RM|97
MS Dhoni|India|IND|WK|R||95
AB de Villiers|South Africa|RSA|WK|R||95
Rohit Sharma|India|IND|BAT|R|OB|94
Jasprit Bumrah|India|IND|BOWL|R|RF|96
Rashid Khan|Afghanistan|AFG|BOWL|R|LB|94
Chris Gayle|West Indies|WIN|BAT|L|OB|92
Andre Russell|West Indies|WIN|AR|R|RF|93
Sunil Narine|West Indies|WIN|AR|L|OB|92
Lasith Malinga|Sri Lanka|SRL|BOWL|R|RF|93
Ravindra Jadeja|India|IND|AR|L|SLA|91
David Warner|Australia|AUS|BAT|L||90
Jos Buttler|England|ENG|WK|R||90
Suryakumar Yadav|India|IND|BAT|R||90
Hardik Pandya|India|IND|AR|R|RFM|90
Shubman Gill|India|IND|BAT|R||89
KL Rahul|India|IND|WK|R||88
Rishabh Pant|India|IND|WK|L||88
Heinrich Klaasen|South Africa|RSA|WK|R||88
Yuzvendra Chahal|India|IND|BOWL|R|LB|88
Kagiso Rabada|South Africa|RSA|BOWL|R|RF|87
Pat Cummins|Australia|AUS|AR|R|RF|87
Sanju Samson|India|IND|WK|R||86
Suresh Raina|India|IND|BAT|L|OB|86
Kieron Pollard|West Indies|WIN|AR|R|RM|86
Dwayne Bravo|West Indies|WIN|AR|R|RM|86
Trent Boult|New Zealand|NZL|BOWL|R|LF|86
Shane Watson|Australia|AUS|AR|R|RM|85
Glenn Maxwell|Australia|AUS|AR|R|OB|85
Bhuvneshwar Kumar|India|IND|BOWL|R|RFM|85
Mohammed Shami|India|IND|BOWL|R|RFM|85
Shikhar Dhawan|India|IND|BAT|L||84
Faf du Plessis|South Africa|RSA|BAT|R||84
Ravichandran Ashwin|India|IND|BOWL|R|OB|84
Kuldeep Yadav|India|IND|BOWL|L|LWS|84
Virender Sehwag|India|IND|BAT|R|OB|82
Gautam Gambhir|India|IND|BAT|L||80
Harbhajan Singh|India|IND|BOWL|R|OB|80
Amit Mishra|India|IND|BOWL|R|LB|78
Piyush Chawla|India|IND|BOWL|R|LB|76
`;
const players = RAW.trim().split('\n').map((l, i) => { const [name, country, cc, role, bat, bowl, rating] = l.split('|'); const r = +rating, tier = r >= 90 ? 5 : 4;
  return { id: 'L' + String(i + 1).padStart(2, '0'), name, country, cc, flag: '', overseas: country !== 'India', role, batting: bat === 'L' ? 'Left-hand bat' : 'Right-hand bat', bowling: bowl || null, age: null, capped: true, base: 200, tier, rating: r,
    iplTeams: null, iplExperience: null, stats: null, photo: null, category: 'All-time IPL legend', available: true, verified: false, source: 'Claude selection from general knowledge (subjective)' }; });
fs.writeFileSync(path.join(__dirname, '..', 'data', 'players', 'alltime-top40.json'), JSON.stringify({ id: 'alltime-top40', name: 'All-Time IPL Legends (top 40)', verified: false,
  disclaimer: 'A subjective top-40 of IPL players 2008-now chosen from general knowledge (titles, volume of runs/wickets, impact). It is NOT derived from a statistics database; ratings are unofficial game values and no career statistics are shown.', players }, null, 1));
console.log(players.length, 'players;', players.filter(p => p.overseas).length, 'overseas');
