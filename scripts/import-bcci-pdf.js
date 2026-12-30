// Converts the official BCCI "TATA IPL 2026 Auction List" PDF into data/players/ipl2026-official.json.
// Usage: node scripts/import-bcci-pdf.js <path-to-pdf> [out.json]   (needs: npm i pdf-parse@1.1.1 somewhere resolvable)
// Only fields printed in the PDF are used. Nothing is guessed; the demo `tier` is derived from the reserve price.
const fs = require('fs'), path = require('path');
const pdf = require(process.env.PDF_PARSE || 'pdf-parse');
const [, , src, outArg] = process.argv;
const OUT = outArg || path.join(__dirname, '..', 'data', 'players', 'ipl2026-official.json');
const COUNTRIES = ['South Africa', 'New Zealand', 'West Indies', 'Sri Lanka', 'Afghanistan', 'Bangladesh', 'Australia', 'Zimbabwe', 'Ireland', 'England', 'Scotland', 'Netherlands', 'Nepal', 'India', 'USA', 'UAE', 'Canada', 'Namibia', 'Italy', 'Oman'];
const CC = { 'South Africa': 'RSA', 'New Zealand': 'NZL', 'West Indies': 'WIN', 'Sri Lanka': 'SRL', Afghanistan: 'AFG', Bangladesh: 'BAN', Australia: 'AUS', Zimbabwe: 'ZIM', Ireland: 'IRE', England: 'ENG', Scotland: 'SCO', Netherlands: 'NED', Nepal: 'NEP', India: 'IND', USA: 'USA', UAE: 'UAE', Canada: 'CAN', Namibia: 'NAM', Italy: 'ITA', Oman: 'OMA' };
const ROLE = { BATTER: 'BAT', 'ALL-ROUNDER': 'AR', WICKETKEEPER: 'WK', BOWLER: 'BOWL' };
const BOWL = { 'RIGHT ARM Fast': 'RF', 'RIGHT ARM Fast Medium': 'RFM', 'RIGHT ARM Medium': 'RM', 'RIGHT ARM Medium Fast': 'RFM', 'RIGHT ARM Off Spin': 'OB', 'RIGHT ARM Leg Spin': 'LB', 'LEFT ARM Fast': 'LF', 'LEFT ARM Fast Medium': 'LFM', 'LEFT ARM Medium': 'LM', 'LEFT ARM Slow Orthodox': 'SLA', 'LEFT ARM Slow Unorthodox': 'SLU', 'LEFT ARM Wrist Spin': 'LWS' };
const TEAMS = 'CSK|MI|RCB|KKR|SRH|RR|DC|PBKS|GT|LSG';

(async () => {
  const text = (await pdf(fs.readFileSync(src))).text;
  const lines = text.split('\n');
  const starts = []; let n = 1;
  for (let i = 0; i < lines.length && n <= 400; i++) {
    const l = lines[i];
    const joined = l + (lines[i + 1] || '') + (lines[i + 2] || ''); // a few rows wrap right after the serial number
    if (l.startsWith(String(n)) && /^\d{1,2}[A-Z]{2,3}\d{1,2}[A-Z]/.test(joined.slice(String(n).length))) { starts.push(i); n++; }
  }
  const players = [], problems = [];
  starts.forEach((s, k) => {
    const end = k + 1 < starts.length ? starts[k + 1] : lines.length;
    let seg = lines.slice(s, end).join('').split('TA TA')[0].replace(/\s+$/, ''); // cut the page header that follows a page's last row
    const sr = k + 1; seg = seg.slice(String(sr).length);
    const head = seg.match(/^(\d{1,2})([A-Z]{2,3}\d{1,2})(.*)$/s); if (!head) return problems.push([sr, 'head']);
    const setNo = +head[1], setCode = head[2]; seg = head[3];
    const d = seg.match(/(\d{1,2}\/\d{1,2}\/\d{4})(\d{2})(BATTER|ALL-ROUNDER|WICKETKEEPER|BOWLER)(RHB|LHB)(.*)$/s); if (!d) return problems.push([sr, 'dob/role', seg.slice(0, 80)]);
    let prefix = seg.slice(0, d.index), rest = d[5];
    const country = COUNTRIES.find(c => prefix.includes(c)); if (!country) return problems.push([sr, 'country', prefix]);
    const ci = prefix.indexOf(country); const nameConcat = prefix.slice(0, ci).trim(), state = prefix.slice(ci + country.length).trim() || null;
    const tail = rest.match(/(Capped|Uncapped)(\d+)\s*(.*)$/s); if (!tail) return problems.push([sr, 'status', rest.slice(-60)]);
    const status = tail[1], price = +tail[2]; const surname = tail[3].trim().replace(/\d+$/, '').trim();
    const mid = rest.slice(0, tail.index);
    const bs = mid.match(/^((?:RIGHT|LEFT) ARM [A-Za-z ]+?)(?=\d|(?:${TEAMS})\d|$)/.source ? new RegExp('^((?:RIGHT|LEFT) ARM [A-Za-z ]+?)(?=\\d|(?:' + TEAMS + ')\\d|$)') : null);
    const bowlRaw = bs ? bs[1].trim().replace(/\s+/g, ' ') : null; const bowl = bowlRaw ? (BOWL[bowlRaw] || bowlRaw) : null;
    if (bowlRaw && !BOWL[bowlRaw]) problems.push([sr, 'bowl-style', bowlRaw]);
    const tm = mid.match(new RegExp('(' + TEAMS + ')(\\d+)\\s*$'));
    let first = nameConcat; if (surname && nameConcat.toLowerCase().endsWith(surname.toLowerCase())) first = nameConcat.slice(0, nameConcat.length - surname.length).trim();
    const name = (first + ' ' + surname).replace(/\s+/g, ' ').trim();
    const [dd, mm, yy] = d[1].split('/');
    const tier = price >= 200 ? (tm ? 5 : 4) : price >= 150 ? 4 : price >= 100 ? 3 : price >= 50 ? 2 : 1;
    players.push({
      id: 'B' + String(sr).padStart(3, '0'), name, country, cc: CC[country], flag: '', overseas: country !== 'India', role: ROLE[d[3]], batting: d[4] === 'RHB' ? 'Right-hand bat' : 'Left-hand bat', bowling: bowl,
      age: +d[2], dob: `${yy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`, capped: status === 'Capped', base: price, tier,
      iplTeams: tm ? [tm[1]] : null, iplExperience: tm ? `${tm[2]} matches in IPL 2025 (${tm[1]})` : null,
      stats: tm ? { 'IPL 2025 team': tm[1], 'IPL 2025 matches': +tm[2] } : null, stateAssociation: state, photo: null,
      category: status, auctionSet: setCode, available: true,
    });
  });
  const counts = {}; players.forEach(p => { counts[p.base] = (counts[p.base] || 0) + 1; });
  const out = {
    id: 'ipl2026-official', name: 'IPL 2026 auction list (BCCI, 8 Dec 2025)', verified: true, source: 'BCCI "TATA IPL 2026 - Auction List - 8.12.25" PDF',
    disclaimer: 'Name, country, state association, DOB/age, specialism, batting/bowling style, capped status, 2025 IPL team/matches and reserve price are parsed from the BCCI PDF. The 1-5 `tier` is NOT official: a game heuristic derived from reserve price (5 = 2 Cr reserve and played IPL 2025). Photos and career stats beyond IPL 2025 matches are not included.',
    players,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log('parsed', players.length, 'of', starts.length, 'starts; problems', problems.length); console.log(problems.slice(0, 20));
  console.log('base-price histogram', counts); console.log('capped', players.filter(p => p.capped).length, 'overseas', players.filter(p => p.overseas).length);
})();
