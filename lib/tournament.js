// Ball-by-ball T20 season simulator. Deterministic: every match is fully reproducible from (seed, match no, lineups),
// so the server stores only scorecards and can regenerate ball-by-ball replays on demand.
// Player strength comes from the game's market score (rating proxy) - NOT from real career statistics.
const AI = require('./ai');
const { TEAMS } = require('./teams');

function mulberry(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const VENUES = {
  CSK: ['M. A. Chidambaram Stadium, Chennai', 0.92], MI: ['Wankhede Stadium, Mumbai', 1.07], RCB: ['M. Chinnaswamy Stadium, Bengaluru', 1.10], KKR: ['Eden Gardens, Kolkata', 1.04],
  SRH: ['Rajiv Gandhi Intl Stadium, Hyderabad', 1.06], RR: ['Sawai Mansingh Stadium, Jaipur', 1.0], DC: ['Arun Jaitley Stadium, Delhi', 1.04], PBKS: ['IS Bindra Stadium, Mohali', 1.02],
  GT: ['Narendra Modi Stadium, Ahmedabad', 1.0], LSG: ['BRSABV Ekana Stadium, Lucknow', 0.95],
};
const NEUTRAL = ['Narendra Modi Stadium, Ahmedabad', 1.0];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

// ---------- player skills ----------
function skills(p) {
  const D = AI.marketScore(p), a = clamp((D - 0.15) / 0.82, 0, 1);
  const hasBowl = !!p.bowling, pace = /F|M/.test(p.bowling || '');
  let bat, bowl;
  if (p.role === 'BAT') { bat = a; bowl = 0.05; } else if (p.role === 'WK') { bat = a * 0.97; bowl = 0.03; }
  else if (p.role === 'AR') { bat = a * 0.85; bowl = hasBowl ? a * 0.82 : a * 0.4; } else { bat = a * 0.3 + 0.05; bowl = a; }
  // compress: even the weakest pro is not far below the best (T20 is a high-variance game)
  bat = 0.32 + 0.56 * bat; if (bowl >= 0.1) bowl = 0.32 + 0.56 * bowl;
  return { pid: p.id, name: p.name, role: p.role, cc: p.cc, overseas: !!p.overseas, capped: !!p.capped, age: p.age || null, bat: +bat.toFixed(3), bowl: +bowl.toFixed(3), pace, spin: !!p.bowling && !pace, a: +a.toFixed(3) };
}
const overall = (s) => Math.max(s.bat, s.bowl) * 0.7 + Math.min(s.bat, s.bowl) * 0.5;

// Build an XI for every franchise from its auction squad; pad with free "support cast" from unsold players when the squad is short.
let _support = null;
function supportPlayers() { if (!_support) { try { _support = require('../data/players/ipl-allstars.json').players; } catch { _support = []; } } return _support; }
const { POS } = require('./battingOrder');
// Usual batting slot: known players use their real slot; everyone else is placed from role and skill.
function defaultPos(s) {
  if (POS[s.name] !== undefined) return POS[s.name];
  if (s.role === 'BAT') return 2.5 + (1 - s.bat) * 3;          // better batters bat higher
  if (s.role === 'WK') return 3.5 + (1 - s.bat) * 3;
  if (s.role === 'AR') return 5.5 + (1 - s.bat) * 2.5;
  return 8.5 + (1 - s.bat) * 2;                                // bowlers at the end
}
function buildLineups(squadsByTeam, catalog, seed) {
  const rng = mulberry(seed ^ 0x9e3779b9), ids = Object.keys(squadsByTeam), used = new Set(Object.values(squadsByTeam).flat());
  const usedNames = new Set(catalog.filter(p => used.has(p.id)).map(p => p.name.toLowerCase()));
  const seen = new Set(); const all = catalog.concat(supportPlayers()).filter(p => { const k = p.name.toLowerCase(); if (usedNames.has(k) || seen.has(k) || p.available === false) return false; seen.add(k); return true; });
  const pool = all.map(p => ({ ...skills(p), team: (p.iplTeams || [])[0] || null }));
  const take = (list, n) => { const out = []; while (out.length < n && list.length) { const i = Math.floor(rng() * list.length); out.push(list.splice(i, 1)[0]); } out.forEach(o => pool.splice(pool.findIndex(x => x.pid === o.pid), 1)); return out; };
  const out = {};
  for (const tid of ids) {
    let squad = (squadsByTeam[tid] || []).map(id => catalog.find(p => p.id === id)).filter(Boolean).map(skills);
    squad.sort((x, y) => overall(y) - overall(x));
    let xi = squad.slice(0, 11).map(s => ({ ...s, support: false }));
    if (squad.length > 11) { // enforce a keeper and 5 bowling options if available
      const need = (cond, n) => { while (xi.filter(cond).length < n) { const cand = squad.slice(11).find(s => cond(s) && !xi.some(x => x.pid === s.pid)); if (!cand) break; const drop = xi.filter(x => !cond(x)).sort((a, b) => overall(a) - overall(b))[0]; if (!drop) break; xi[xi.indexOf(drop)] = { ...cand, support: false }; } };
      need(s => s.role === 'WK', 1); need(s => s.bowl >= 0.3, 5);
    }
    // 1) complete the XI with this franchise's own IPL 2025 players (best available that fit what the side lacks)
    const home = pool.filter(p => p.team === tid).sort((x, y) => overall(y) - overall(x));
    while (xi.length < 11 && home.length) {
      const hasWK = xi.some(s => s.role === 'WK'), nb = xi.filter(s => s.bowl >= 0.3).length;
      const pick = (!hasWK && home.find(p => p.role === 'WK')) || (nb < 5 && home.find(p => p.bowl >= 0.3 && p.role !== 'WK')) || home[0];
      home.splice(home.indexOf(pick), 1); pool.splice(pool.findIndex(x => x.pid === pick.pid), 1); xi.push({ ...pick, support: true, src: '2025' });
    }
    // 2) still short (few 2025 players on record): top up from other unsold players
    const cheap = () => pool.filter(s => s.a <= 0.62);
    const add = (list) => list.forEach(s => { if (xi.length < 11) xi.push({ ...s, support: true, src: 'other' }); });
    if (!xi.some(s => s.role === 'WK')) add(take(cheap().filter(s => s.role === 'WK'), 1));
    const bowlers = xi.filter(s => s.bowl >= 0.3).length; if (bowlers < 5 && xi.length < 11) add(take(cheap().filter(s => s.bowl >= 0.3 && s.role !== 'WK'), Math.min(5 - bowlers, 11 - xi.length)));
    if (xi.length < 11) add(take(cheap().filter(s => s.role === 'BAT'), Math.min(4, 11 - xi.length)));
    if (xi.length < 11) add(take(cheap(), 11 - xi.length));
    for (let k = 1; xi.length < 11; k++) xi.push({ pid: 'G' + tid + k, name: `Club Player ${k}`, role: k % 3 === 0 ? 'BOWL' : 'AR', cc: 'IND', overseas: false, capped: false, age: null, bat: 0.4, bowl: 0.4, pace: k % 2 === 0, spin: k % 2 === 1, a: 0.2, support: true, src: 'other' });
    xi.forEach(s => { s.pos = +(defaultPos(s) + (POS[s.name] === undefined ? (rng() - 0.5) * 0.4 : 0)).toFixed(2); });
    xi.sort((x, y) => x.pos - y.pos);                                  // batting order follows the usual slot, not the rating
    out[tid] = { teamId: tid, xi, strength: Math.round(xi.reduce((acc, s) => acc + overall(s), 0) / 11 * 100) };
  }
  return out;
}

// ---------- ball model ----------
const BASE = { 0: 0.30, 1: 0.32, 2: 0.075, 3: 0.006, 4: 0.118, 6: 0.066, W: 0.045 };
function ballWeights(bat, bowl, over, wkts, chase, pitch, setBalls) {
  const e = (bat.bat - bowl.bowl) * 0.9 + (pitch - 1) * 1.0 - (bowl.spin && over >= 6 && over <= 15 ? 0.05 : 0);
  const sc = Math.exp(0.85 * e);
  const phaseB = over < 6 ? 1.1 : over < 16 ? 0.93 : 1.38, phaseW = over < 6 ? 0.95 : over < 16 ? 0.9 : 1.35;
  let agg = 1; if (chase) { const rrr = chase.need / Math.max(1, chase.ballsLeft) * 6; agg = clamp(Math.pow(rrr / 9.4, 0.7), 0.6, 1.9); }
  const settle = setBalls < 6 ? 0.82 : setBalls > 18 ? 1.06 : 1, tail = wkts >= 7 ? 0.9 : 1;
  const wv = { ...BASE };
  wv[0] = BASE[0] * Math.pow(sc, -0.9) / Math.pow(agg * phaseB, 0.35);
  wv[1] = BASE[1] * Math.pow(sc, 0.35);
  wv[2] = BASE[2] * Math.pow(sc, 0.5);
  wv[3] = BASE[3];
  wv[4] = BASE[4] * Math.pow(sc, 1.4) * phaseB * Math.pow(agg, 0.7) * settle * tail;
  wv[6] = BASE[6] * Math.pow(sc, 1.7) * phaseB * Math.pow(agg, 0.7) * settle * tail;
  wv.W = BASE.W * Math.exp(-0.85 * e) * phaseW * Math.pow(agg, 0.9) * (setBalls < 4 ? 1.12 : 1);
  return wv;
}
function sample(w, rng) { let t = 0; for (const k in w) t += w[k]; let r = rng() * t; for (const k in w) { r -= w[k]; if (r <= 0) return k; } return '0'; }
const oversStr = (b) => `${Math.floor(b / 6)}.${b % 6}`;

function simulateInnings(batXI, bowlXI, rng, target, pitch, balls, inningsNo) {
  const batters = batXI.map((s, i) => ({ i, r: 0, b: 0, f: 0, s: 0, out: null, by: null, fld: null, kind: null }));
  let striker = 0, non = 1, next = 2, wk = 0, runs = 0, legal = 0, extras = { w: 0, nb: 0, lb: 0, b: 0 };
  const bw = bowlXI.map((s, i) => ({ i, b: 0, r: 0, w: 0, d: 0, m: 0, cur: 0 })), fow = [];
  // bowling options (max 4 overs each)
  let opts = bowlXI.map((s, i) => ({ i, w: s.bowl })).filter(o => o.w >= 0.3).sort((a, b) => b.w - a.w);
  if (opts.length < 5) { const extra = bowlXI.map((s, i) => ({ i, w: Math.max(s.bowl, 0.18) })).filter(o => !opts.some(x => x.i === o.i) && bowlXI[o.i].role !== 'WK').sort((a, b) => b.w - a.w); opts = opts.concat(extra.slice(0, 5 - opts.length)); }
  let lastB = -1; const wkIdx = bowlXI.findIndex(s => s.role === 'WK');
  const setB = {}; // balls faced at crease per batter
  let over = 0, done = false;
  for (; over < 20 && !done; over++) {
    const cand = opts.filter(o => o.i !== lastB && bw[o.i].b < 24).map(o => ({ ...o, wt: Math.pow(o.w, 2.2) * (over >= 16 ? 1 + o.w * 1.5 : 1) * (over < 6 && bowlXI[o.i].pace ? 1.4 : 1) * (over >= 6 && over < 16 && bowlXI[o.i].spin ? 1.4 : 1) }));
    const pickFrom = cand.length ? cand : opts.filter(o => bw[o.i].b < 24);
    let tot = pickFrom.reduce((a, o) => a + (o.wt || 1), 0), r = rng() * tot, bi = pickFrom[0].i;
    for (const o of pickFrom) { r -= (o.wt || 1); if (r <= 0) { bi = o.i; break; } }
    lastB = bi; const B = bw[bi], bowler = bowlXI[bi]; let legalInOver = 0, runsOver = 0;
    while (legalInOver < 6 && !done) {
      const bat = batXI[striker], bs = batters[striker];
      const chase = target ? { need: target - runs, ballsLeft: 120 - legal } : null;
      // extras
      const xr = rng();
      if (xr < 0.026) { runs++; extras.w++; B.r++; runsOver++; balls && balls.push({ o: over, k: 'wd', bat: striker, bow: bi, r: 1 }); if (target && runs >= target) done = true; continue; }
      if (xr < 0.031) { runs++; extras.nb++; B.r++; runsOver++; balls && balls.push({ o: over, k: 'nb', bat: striker, bow: bi, r: 1 }); if (target && runs >= target) done = true; continue; }
      const out = sample(ballWeights(bat, bowler, over, wk, chase, pitch, bs.b), rng);
      legal++; legalInOver++; B.b++; bs.b++;
      if (out === 'W') {
        const kr = rng(); let kind, fld = null, credited = true, outBat = striker;
        if (kr < 0.26) kind = 'b'; else if (kr < 0.76) { kind = 'c'; const pool = bowlXI.map((s, i) => i).filter(i => i !== bi); fld = pool[Math.floor(rng() * pool.length)]; if (rng() < 0.1) fld = bi; }
        else if (kr < 0.88) kind = 'lbw'; else if (kr < 0.94 && bowler.spin && wkIdx >= 0) { kind = 'st'; fld = wkIdx; } else if (kr < 0.97) { kind = 'ro'; credited = false; const pool = bowlXI.map((s, i) => i); fld = pool[Math.floor(rng() * pool.length)]; if (rng() < 0.4) outBat = non; } else kind = 'b';
        const ob = batters[outBat]; ob.out = kind; ob.by = credited ? bi : null; ob.fld = fld; ob.kind = kind;
        if (credited) B.w++; B.d++; wk++; fow.push({ s: runs, w: wk, i: outBat, o: oversStr(legal) });
        balls && balls.push({ o: over, k: 'W', bat: striker, bow: bi, r: 0, wk: kind, out: outBat, fld, tot: runs, wkt: wk });
        const nbI = next < 11 ? next++ : -1;
        if (wk >= 10 || nbI < 0) { done = true; break; }
        if (outBat === striker) striker = nbI; else non = nbI;
      } else {
        const rn = +out; bs.r += rn; runs += rn; B.r += rn; runsOver += rn; if (rn === 0) B.d++; if (rn === 4) bs.f++; if (rn === 6) bs.s++;
        balls && balls.push({ o: over, k: 'r', bat: striker, bow: bi, r: rn, tot: runs, wkt: wk });
        if (rn % 2 === 1) { const t = striker; striker = non; non = t; }
        if (target && runs >= target) done = true;
      }
      if (legal >= 120) break;
    }
    if (!done && legalInOver === 6) { B.m += runsOver === 0 ? 1 : 0; const t = striker; striker = non; non = t; }
    if (legal >= 120 || wk >= 10) break;
  }
  void setB;
  const faced = batters.filter(b => b.b > 0 || b.out);
  return { total: runs, wkts: wk, balls: legal, overs: oversStr(legal), extras, extrasTotal: extras.w + extras.nb + extras.lb + extras.b,
    batting: faced.map(b => ({ p: b.i, r: b.r, b: b.b, f: b.f, s: b.s, out: b.out, by: b.by, fld: b.fld })), dnb: batters.filter(b => !(b.b > 0 || b.out)).map(b => b.i),
    bowling: bw.filter(b => b.b > 0).map(b => ({ p: b.i, b: b.b, r: b.r, w: b.w, d: b.d, m: b.m })), fow, allOut: wk >= 10 };
}

function simulateMatch(A, B, seed, meta, wantBalls) {
  const rng = mulberry(seed);
  const venue = meta.venue || NEUTRAL; const pitch = venue[1] * (0.97 + rng() * 0.06);
  const tossWinner = rng() < 0.5 ? A : B, other = tossWinner === A ? B : A;
  const bats = (pitch > 1.02 ? rng() < 0.62 : rng() < 0.38); // pitch-based decision: bat first / field first
  const first = bats ? tossWinner : other, second = bats ? other : tossWinner;
  const balls1 = wantBalls ? [] : null, balls2 = wantBalls ? [] : null;
  const i1 = simulateInnings(first.xi, second.xi, rng, null, pitch, balls1, 1);
  const i2 = simulateInnings(second.xi, first.xi, rng, i1.total + 1, pitch, balls2, 2);
  let winner, margin, tie = false, superOver = null;
  if (i2.total > i1.total) { winner = second.teamId; margin = `${10 - i2.wkts} wicket${10 - i2.wkts === 1 ? '' : 's'} (${120 - i2.balls} balls left)`; }
  else if (i1.total > i2.total) { winner = first.teamId; margin = `${i1.total - i2.total} run${i1.total - i2.total === 1 ? '' : 's'}`; }
  else { tie = true; const pa = first.strength / (first.strength + second.strength); winner = rng() < pa ? first.teamId : second.teamId; margin = 'Super Over'; superOver = { winner, note: `${winner} won the Super Over` }; }
  const res = { no: meta.no, stage: meta.stage, venue: venue[0], toss: { winner: tossWinner.teamId, decision: bats ? 'bat' : 'field' }, home: meta.home || null,
    teams: [first.teamId, second.teamId], innings: [{ team: first.teamId, ...i1 }, { team: second.teamId, ...i2 }], result: { winner, margin, tie, superOver } };
  res.potm = pickPotm(res, first, second);
  if (wantBalls) res.balls = [balls1, balls2];
  return res;
}

const TStats = require('../public/tstats.js');
function pickPotm(res, first, second) {
  const cand = {}; const lineups = { [first.teamId]: first, [second.teamId]: second };
  res.innings.forEach((inn, k) => {
    const batTeam = inn.team, bowlTeam = k === 0 ? res.teams[1] : res.teams[0];
    const p = TStats.inningsPoints(inn);
    for (const key in p) { const [side, i] = key.split(':'); const team = side === 'bat' ? batTeam : bowlTeam; const id = team + ':' + i; cand[id] = (cand[id] || 0) + p[key]; }
  });
  let best = null; for (const id in cand) { const [team, i] = id.split(':'); if (team !== res.result.winner) continue; if (!best || cand[id] > best.v) best = { team, i: +i, v: cand[id] }; }
  if (!best) for (const id in cand) { const [team, i] = id.split(':'); if (!best || cand[id] > best.v) best = { team, i: +i, v: cand[id] }; }
  const pl = lineups[best.team].xi[best.i]; return { team: best.team, i: best.i, pid: pl.pid, pts: Math.round(best.v) };
}

// ---------- season ----------
function circle(ids) { // round-robin rounds (perfect matchings) via the circle method; odd counts get a bye
  const arr = ids.slice(); if (arr.length % 2) arr.push(null); const n = arr.length, rounds = [];
  for (let r = 0; r < n - 1; r++) { const m = []; for (let i = 0; i < n / 2; i++) { const a = arr[i], b = arr[n - 1 - i]; if (a && b) m.push([a, b]); } rounds.push(m); arr.splice(1, 0, arr.pop()); }
  return rounds;
}
// Format depends on how many franchises take part (only the friends' teams play):
//  2 teams: first to 4 wins in a series | 3 teams: league then a Final | 4+ teams: league then IPL playoffs (Q1, Eliminator, Q2, Final)
function playSeason(lineups, seed) {
  const ids = Object.keys(lineups), n = ids.length, rng = mulberry(seed ^ 0x51ed270b);
  const matches = []; let no = 0;
  const table = Object.fromEntries(ids.map(id => [id, { teamId: id, P: 0, W: 0, L: 0, T: 0, pts: 0, rf: 0, bf: 0, ra: 0, ba: 0, nrr: 0 }]));
  const play = (a, b, stage, home, venue) => { no++; const m = simulateMatch(lineups[a], lineups[b], seed * 1000 + no, { no, stage, home, venue: venue || (home ? VENUES[home] : NEUTRAL) }, false); m.ab = [a, b]; m.venueF = (venue || (home ? VENUES[home] : NEUTRAL))[1]; matches.push(m); return m; };
  const record = (m) => { const [t1, t2] = m.teams; for (const [t, inn, opp] of [[t1, m.innings[0], m.innings[1]], [t2, m.innings[1], m.innings[0]]]) { const row = table[t]; row.P++; row.rf += inn.total; row.bf += inn.allOut ? 120 : inn.balls; row.ra += opp.total; row.ba += opp.allOut ? 120 : opp.balls; if (m.result.winner === t) { row.W++; row.pts += 2; } else row.L++; } };
  const standings = () => Object.values(table).map(r => ({ ...r, nrr: r.P ? +((r.rf / (r.bf / 6)) - (r.ra / (r.ba / 6))).toFixed(3) : 0 })).sort((x, y) => y.pts - x.pts || y.nrr - x.nrr);
  if (n === 2) { // series: first to four wins
    const [a, b] = ids; let wa = 0, wb = 0, g = 0;
    while (wa < 4 && wb < 4) { g++; const home = g % 2 ? a : b; const m = play(a, b, 'Game ' + g, home); record(m); if (m.result.winner === a) wa++; else wb++; }
    const st = standings(); matches[matches.length - 1].stage = 'Final'; return { teamIds: ids, format: 'series', leagueCount: matches.length, matches, table: st, champion: wa === 4 ? a : b, runnerUp: wa === 4 ? b : a, playoffTeams: [a, b] };
  }
  const target = n === 3 ? 8 : n >= 8 ? 14 : 12; const cyc = circle(ids), perCycle = cyc.length; let rounds = [];
  const cycles = n % 2 ? Math.ceil(target / (n - 1)) : 0, totalRounds = n % 2 ? cycles * perCycle : Math.max(n - 1, target);
  for (let r = 0; r < totalRounds; r++) { const cycle = Math.floor(r / perCycle), flip = cycle % 2 === 1; rounds.push(cyc[r % perCycle].map(([a, b]) => (flip ? [b, a] : [a, b]))); }
  for (const round of rounds) for (const [x, y] of round) { const home = rng() < 0.5 ? x : y; record(play(x, y, 'League', home)); }
  const leagueCount = matches.length, st = standings();
  if (n === 3) { const fin = play(st[0].teamId, st[1].teamId, 'Final', null, NEUTRAL); return { teamIds: ids, format: 'final', leagueCount, matches, table: st, champion: fin.result.winner, runnerUp: fin.teams.find(t => t !== fin.result.winner), playoffTeams: [st[0].teamId, st[1].teamId] }; }
  const top = st.slice(0, 4).map(r => r.teamId);
  const q1 = play(top[0], top[1], 'Qualifier 1', null, NEUTRAL), el = play(top[2], top[3], 'Eliminator', null, NEUTRAL);
  const q1Loser = q1.teams.find(t => t !== q1.result.winner), elWinner = el.result.winner;
  const q2 = play(q1Loser, elWinner, 'Qualifier 2', null, ['Eden Gardens, Kolkata', 1.04]);
  const fin = play(q1.result.winner, q2.result.winner, 'Final', null, NEUTRAL);
  return { teamIds: ids, format: 'ipl', leagueCount, matches, table: st, champion: fin.result.winner, runnerUp: fin.teams.find(t => t !== fin.result.winner), playoffTeams: top };
}

function replayMatch(t, no) { // regenerate the ball-by-ball for a stored match (identical to the original run)
  const m = t.matches.find(x => x.no === no); if (!m) return null;
  const r = simulateMatch(t.lineups[m.ab[0]], t.lineups[m.ab[1]], t.seed * 1000 + no, { no, stage: m.stage, home: m.home, venue: [m.venue, m.venueF] }, true);
  return { no, teams: r.teams, balls: r.balls, innings: r.innings.map(i => ({ team: i.team, total: i.total, wkts: i.wkts })), result: r.result, same: r.innings[0].total === m.innings[0].total && r.innings[1].total === m.innings[1].total };
}
module.exports = { replayMatch, buildLineups, playSeason, simulateMatch, skills, VENUES, mulberry };
