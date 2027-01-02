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
  bat = 0.4 + 0.42 * bat; if (bowl >= 0.1) bowl = 0.44 + 0.3 * bowl;
  const canBowl = p.role === 'BOWL' || p.role === 'AR';   // only bowlers and all-rounders bowl
  return { canBowl, pid: p.id, name: p.name, role: p.role, cc: p.cc, overseas: !!p.overseas, capped: !!p.capped, age: p.age || null, bat: +bat.toFixed(3), bowl: +bowl.toFixed(3), pace, spin: !!p.bowling && !pace, a: +a.toFixed(3) };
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
// All-rounders by how much they really bowl: front-line bowling all-rounders share the 4-over quotas, batting all-rounders are part-timers (2 overs at most).
const STRONG_AR = new Set(['Hardik Pandya', 'Ravindra Jadeja', 'Axar Patel', 'Sunil Narine', 'Andre Russell', 'Washington Sundar', 'Krunal Pandya', 'Mitchell Santner', 'Marco Jansen', 'Sam Curran', 'Marcus Stoinis', 'Shardul Thakur', 'Wanindu Hasaranga', 'Rachin Ravindra', 'Rahul Tewatia', 'Moeen Ali', 'Azmatullah Omarzai', 'Shahbaz Ahmed', 'Harpreet Brar', 'Romario Shepherd', 'Jason Holder']);
const PART_TIME = new Set(['Tim David', 'Riyan Parag', 'Naman Dhir', 'Abhishek Sharma', 'Liam Livingstone', 'Glenn Maxwell', 'Shivam Dube', 'Venkatesh Iyer', 'Shashank Singh', 'Glenn Phillips', 'Will Jacks', 'Mitchell Marsh', 'Nitish Kumar Reddy', 'Vijay Shankar', 'Deepak Hooda', 'Ramandeep Singh', 'Jacob Bethell', 'Dewald Brevis']);
function buildLineups(squadsByTeam, catalog, seed, plans, prog) {
  plans = plans || {}; prog = prog || {};
  const rng = mulberry(seed ^ 0x9e3779b9), ids = Object.keys(squadsByTeam), used = new Set(Object.values(squadsByTeam).flat());
  const usedNames = new Set(catalog.filter(p => used.has(p.id)).map(p => p.name.toLowerCase()));
  const seen = new Set(); const all = catalog.concat(supportPlayers()).filter(p => { const k = p.name.toLowerCase(); if (usedNames.has(k) || seen.has(k) || p.available === false) return false; seen.add(k); return true; });
  const pool = all.map(p => ({ ...skills({ ...p, adj: (p.adj || 0) + (prog[p.name] || 0) }), team: (p.iplTeams || [])[0] || null })), pool0 = pool.slice();
  const take = (list, n) => { const out = []; while (out.length < n && list.length) { const i = Math.floor(rng() * list.length); out.push(list.splice(i, 1)[0]); } out.forEach(o => pool.splice(pool.findIndex(x => x.pid === o.pid), 1)); return out; };
  const out = {};
  for (const tid of ids) {
    let squad = (squadsByTeam[tid] || []).map(id => catalog.find(p => p.id === id)).filter(Boolean).map(p => skills({ ...p, adj: (p.adj || 0) + (prog[p.name] || 0) }));
    squad.sort((x, y) => overall(y) - overall(x));
    let xi = squad.slice(0, 11).map(s => ({ ...s, support: false }));
    if (squad.length > 11) { // enforce a keeper and 5 bowling options if available
      const need = (cond, n) => { while (xi.filter(cond).length < n) { const cand = squad.slice(11).find(s => cond(s) && !xi.some(x => x.pid === s.pid)); if (!cand) break; const drop = xi.filter(x => !cond(x)).sort((a, b) => overall(a) - overall(b))[0]; if (!drop) break; xi[xi.indexOf(drop)] = { ...cand, support: false }; } };
      need(s => s.role === 'WK', 1); need(s => s.canBowl, 5);
    }
    // 1) complete the XI with this franchise's own IPL 2025 players (best available that fit what the side lacks)
    const home = pool.filter(p => p.team === tid).sort((x, y) => overall(y) - overall(x));
    const fullOS = () => xi.filter(x => x.overseas).length >= 4;   // at most 4 overseas in the XI
    while (xi.length < 11 && home.length) {
      const hasWK = xi.some(s => s.role === 'WK'), nb = xi.filter(s => s.canBowl).length, H = fullOS() ? home.filter(p => !p.overseas) : home; if (!H.length) break;
      const pick = (!hasWK && H.find(p => p.role === 'WK')) || (nb < 5 && H.find(p => p.canBowl && p.role !== 'WK')) || H[0];
      home.splice(home.indexOf(pick), 1); pool.splice(pool.findIndex(x => x.pid === pick.pid), 1); xi.push({ ...pick, support: true, src: '2025' });
    }
    // 2) still short (few 2025 players on record): top up from other unsold players
    const cheap = () => pool.filter(s => s.a <= 0.62 && !(s.overseas && fullOS()));
    const add = (list) => list.forEach(s => { if (xi.length < 11) xi.push({ ...s, support: true, src: 'other' }); });
    if (!xi.some(s => s.role === 'WK')) add(take(cheap().filter(s => s.role === 'WK'), 1));
    const bowlers = xi.filter(s => s.canBowl).length; if (bowlers < 5 && xi.length < 11) add(take(cheap().filter(s => s.canBowl && s.role !== 'WK'), Math.min(5 - bowlers, 11 - xi.length)));
    if (xi.length < 11) add(take(cheap().filter(s => s.role === 'BAT'), Math.min(4, 11 - xi.length)));
    if (xi.length < 11) add(take(cheap(), 11 - xi.length));
    for (let k = 1; xi.length < 11; k++) xi.push({ pid: 'G' + tid + k, name: `Club Player ${k}`, role: k % 3 === 0 ? 'BOWL' : 'AR', cc: 'IND', overseas: false, capped: false, age: null, bat: 0.4, bowl: 0.4, pace: k % 2 === 0, spin: k % 2 === 1, a: 0.2, support: true, src: 'other' });
    // every side fields at least 5 bowling options (bowlers / all-rounders): swap the weakest non-bowler for the best available one
    for (let g = 0; g < 5 && xi.filter(s => s.canBowl).length < 5; g++) {
      const drop = xi.filter(x => !x.canBowl && x.role !== 'WK').sort((a, b) => overall(a) - overall(b))[0]; if (!drop) break;
      const osLeft = xi.filter(x => x.overseas && x !== drop).length, inXi = (s) => xi.some(x => x.pid === s.pid);
      const opts5 = [...squad.filter(s => s.canBowl && !inXi(s)).map(s => ({ ...s, support: false })), ...pool.filter(s => s.team === tid && s.canBowl && !inXi(s)).sort((a, b) => overall(b) - overall(a)).map(s => ({ ...s, support: true, src: '2025' })), ...pool.filter(s => s.canBowl && s.role === 'BOWL' && s.a <= 0.7 && !inXi(s)).sort((a, b) => overall(b) - overall(a)).map(s => ({ ...s, support: true, src: 'other' }))];
      const pick = opts5.find(s => !(s.overseas && osLeft >= 4)); if (!pick) break; xi[xi.indexOf(drop)] = pick; const pi = pool.findIndex(x => x.pid === pick.pid); if (pi >= 0) pool.splice(pi, 1);
    }
    // a friend's own game plan (chosen XI, captain, strategy) replaces the automatic XI when it is valid
    const plan = plans[tid]; let strategy = 'balanced', captain = null;
    if (plan) {
      const cand = new Map([...squad.map(s => [s.pid, { ...s, support: false }]), ...pool0.filter(p => p.team === tid).map(p => [p.pid, { ...p, support: true, src: '2025' }])]);
      const px = (plan.xi || []).map(id => cand.get(id)).filter(Boolean);
      if (px.length === 11 && new Set(plan.xi).size === 11 && px.some(p => p.role === 'WK') && px.filter(p => p.canBowl).length >= 5) { xi = px; captain = plan.captain && px.some(p => p.pid === plan.captain) ? plan.captain : null; }
      if (['attack', 'balanced', 'defend'].includes(plan.strategy)) strategy = plan.strategy;
    }
    xi.forEach(s => { s.pos = +(defaultPos(s) + (POS[s.name] === undefined ? (rng() - 0.5) * 0.4 : 0)).toFixed(2); });
    xi.sort((x, y) => x.pos - y.pos);                                  // batting order follows the usual slot, not the rating
    if (!captain) captain = xi.slice().sort((x, y) => overall(y) - overall(x))[0].pid;
    // bench (injury cover): best remaining players of this franchise's 2025 squad, topped up from the rest
    const inXi = new Set(xi.map(p => p.pid)), benchC = pool.filter(p => p.team === tid && !inXi.has(p.pid)).sort((x, y) => overall(y) - overall(x)).slice(0, 4);
    for (const p of benchC) pool.splice(pool.findIndex(x => x.pid === p.pid), 1);
    const bench = benchC.map(p => ({ ...p, support: true, src: '2025' })); while (bench.length < 4) { const c = take(cheap(), 1)[0]; if (!c) break; bench.push({ ...c, support: true, src: 'other' }); }
    out[tid] = { teamId: tid, xi, bench, captain, strategy, inj: [], strength: Math.round(xi.reduce((acc, s) => acc + overall(s), 0) / 11 * 100) };
  }
  return out;
}

// ---------- ball model ----------
const BASE = { 0: 0.30, 1: 0.32, 2: 0.075, 3: 0.006, 4: 0.118, 6: 0.066, W: 0.045 };
function ballWeights(bat, bowl, over, wkts, chase, pitch, setBalls, ov, strat) {
  const ppOvers = Math.min(6, Math.round(ov * 0.3)), deathFrom = ov - 4;
  const e = (bat.bat - bowl.bowl) * 0.9 + (pitch - 1) * 1.0 - (bowl.spin && over >= ppOvers && over < deathFrom ? 0.05 : 0);
  const sc = Math.exp(0.85 * e);
  const phaseB = over < ppOvers ? 1.1 : over < deathFrom ? 0.93 : 1.38, phaseW = over < ppOvers ? 0.95 : over < deathFrom ? 0.9 : 1.35;
  const sb = strat === 'attack' ? 1.08 : strat === 'defend' ? 0.93 : 1, sw = strat === 'attack' ? 1.1 : strat === 'defend' ? 0.88 : 1; // the batting side's game plan
  let agg = 1; if (chase) { const rrr = chase.need / Math.max(1, chase.ballsLeft) * 6; agg = clamp(Math.pow(rrr / 9.4, 0.7), 0.6, 1.9); }
  const settle = setBalls < 6 ? 0.82 : setBalls > 18 ? 1.06 : 1, tail = wkts >= 7 ? 0.9 : 1;
  const wv = { ...BASE };
  wv[0] = BASE[0] * Math.pow(sc, -0.9) / Math.pow(agg * phaseB, 0.35);
  wv[1] = BASE[1] * Math.pow(sc, 0.35);
  wv[2] = BASE[2] * Math.pow(sc, 0.5);
  wv[3] = BASE[3];
  wv[4] = BASE[4] * Math.pow(sc, 1.4) * phaseB * Math.pow(agg, 0.7) * settle * tail * sb;
  wv[6] = BASE[6] * Math.pow(sc, 1.7) * phaseB * Math.pow(agg, 0.7) * settle * tail * sb;
  wv.W = BASE.W * Math.exp(-0.7 * e) * phaseW * Math.pow(agg, 0.9) * (setBalls < 4 ? 1.12 : 1) * sw;
  return wv;
}
function sample(w, rng) { let t = 0; for (const k in w) t += w[k]; let r = rng() * t; for (const k in w) { r -= w[k]; if (r <= 0) return k; } return '0'; }
const oversStr = (b) => `${Math.floor(b / 6)}.${b % 6}`;

function simulateInnings(batXI, bowlXI, rng, target, pitch, balls, inningsNo, maxOvers, strat, vary, real) {
  maxOvers = maxOvers || 20; const maxBalls = maxOvers * 6, bLim = Math.ceil(maxOvers / 5) * 6, ppO = Math.min(6, Math.round(maxOvers * 0.3)); let deliv = 0;
  // v2 seasons: every player has a good or bad day, and the captain rotates bowlers unpredictably
  const dayBat = batXI.map(() => vary ? (rng() - 0.5) * 0.55 : 0), dayBowl = bowlXI.map(() => vary ? (rng() - 0.5) * 0.55 : 0), plan = bowlXI.map(() => vary ? 0.55 + rng() * 0.9 : 1);
  const batters = batXI.map((s, i) => ({ i, r: 0, b: 0, f: 0, s: 0, out: null, by: null, fld: null, kind: null }));
  let striker = 0, non = 1, next = 2, wk = 0, runs = 0, legal = 0, extras = { w: 0, nb: 0, lb: 0, b: 0 };
  const bw = bowlXI.map((s, i) => ({ i, b: 0, r: 0, w: 0, d: 0, m: 0, cur: 0 })), fow = [];
  // Bowling options: genuine bowlers first (4 overs each), all-rounders who bowl share the rest (3 overs), part-timers only if the
  // side still lacks overs. Batters and keepers never bowl unless the XI is short of bowling.
  const can = (s) => s.canBowl !== undefined ? s.canBowl : (s.role === 'BOWL' || s.bowl >= 0.3);
  const aLim = Math.max(6, bLim - 6);
  let opts = bowlXI.map((s, i) => ({ i, w: s.bowl, lim: s.role === 'BOWL' ? bLim : aLim, prio: s.role === 'BOWL' ? 1 : 0.6 })).filter(o => can(bowlXI[o.i]));
  let cap = opts.reduce((a, o) => a + o.lim, 0);
  if (real) { // v3: specialists and all-rounders who bowl share the overs (4 each); batters only bowl a single forced over when the side truly has no other option
    opts = bowlXI.map((s, i) => { const k = s.role === 'BOWL' ? 0 : PART_TIME.has(s.name) ? 2 : STRONG_AR.has(s.name) ? 1 : 1.5; return { i, w: s.bowl, lim: bLim, soft: k === 0 || k === 1 ? bLim : k === 2 ? Math.ceil(bLim / 2) : aLim, prio: [1, 0.8, 0.35][k === 1.5 ? 1 : k] * (k === 1.5 ? 0.65 : 1), tier: s.role === 'BOWL' ? 0 : 1 }; }).filter(o => can(bowlXI[o.i]));
    opts = opts.concat(bowlXI.map((s, i) => ({ i, w: Math.max(s.bowl, 0.15), lim: 6, soft: 6, prio: 0.15, tier: 2 })).filter(o => !opts.some(x => x.i === o.i) && bowlXI[o.i].role !== 'WK').sort((a, b) => b.w - a.w));
  } else if (cap < maxOvers * 6 + 6) { const extra = bowlXI.map((s, i) => ({ i, w: Math.max(s.bowl, 0.15), lim: 12, prio: 0.15 })).filter(o => !opts.some(x => x.i === o.i) && bowlXI[o.i].role !== 'WK').sort((a, b) => b.w - a.w); for (const o of extra) { if (cap >= maxOvers * 6 + 6) break; opts.push(o); cap += o.lim; } }
  // v4: the captain picks a fixed attack - the best bowlers bowl their full 4 overs, all-rounders only fill what is left. Nobody else bowls.
  const attackMode = real >= 2;
  if (attackMode) {
    const grade = (s) => s.role === 'BOWL' ? 0 : !s.canBowl ? 9 : STRONG_AR.has(s.name) ? 1 : PART_TIME.has(s.name) ? 3 : 2;
    const ranked = bowlXI.map((s, i) => ({ i, g: grade(s), sc: s.bowl + dayBowl[i] })).filter(o => o.g < 9 && bowlXI[o.i].role !== 'WK').sort((a, b) => a.g - b.g || b.sc - a.sc);
    let left = maxOvers; const atk = [];
    for (const o of ranked) { if (left <= 0) break; const q = Math.min(bLim / 6, left); atk.push({ i: o.i, w: bowlXI[o.i].bowl, lim: q * 6, soft: q * 6, prio: 1, tier: 0 }); left -= q; }
    if (left > 0) for (const s of bowlXI.map((x, i) => ({ x, i })).filter(o => o.x.role !== 'WK' && !atk.some(a => a.i === o.i)).sort((a, b) => b.x.bowl - a.x.bowl)) { if (left <= 0) break; atk.push({ i: s.i, w: Math.max(s.x.bowl, 0.15), lim: 6, soft: 6, prio: 0.15, tier: 0 }); left -= 1; }
    opts = atk;
  }
  const feas = (c, over) => { // can the remaining overs still be shared out so that nobody bowls two in a row?
    const R = maxOvers - over - 1; let mx = 0, rc = 0; for (const o of opts) { const r = Math.ceil((o.lim - bw[o.i].b) / 6) - (o === c ? 1 : 0); if (r > mx) mx = r; if (o === c) rc = r; }
    return R <= 0 ? true : mx <= Math.ceil(R / 2) && rc <= Math.floor(R / 2);
  };
  let lastB = -1; const wkIdx = bowlXI.findIndex(s => s.role === 'WK');
  const setB = {}; // balls faced at crease per batter
  let over = 0, done = false;
  for (; over < maxOvers && !done; over++) {
    const capGood = real ? opts.filter(o => o.tier < 2).reduce((a, o) => a + (o.lim - bw[o.i].b), 0) : 0, allowPart = !real || capGood < (maxOvers - over) * 6;
    const cand = opts.filter(o => o.i !== lastB && bw[o.i].b < o.lim && (attackMode ? feas(o, over) : (allowPart || o.tier < 2))).map(o => ({ ...o, wt: (real && o.tier === 0 ? 3.2 : 1) * (real && bw[o.i].b >= o.soft ? 0.06 : 1) * o.prio * plan[o.i] * (bw[o.i].b === 0 ? 1.8 : 1) * (1 + (o.lim - bw[o.i].b) / 6) * Math.pow(o.w, vary ? 0.7 : 1.3) * (over >= maxOvers - 4 ? 1 + o.w * 1.2 : 1) * (over < ppO && bowlXI[o.i].pace ? 1.4 : 1) * (over >= ppO && over < maxOvers - 4 && bowlXI[o.i].spin ? 1.4 : 1) }));
    const pickFrom = cand.length ? cand : (real && opts.filter(o => o.tier < 2 && bw[o.i].b < o.lim).length ? opts.filter(o => o.tier < 2 && bw[o.i].b < o.lim) : real && opts.filter(o => bw[o.i].b < o.lim).length ? opts.filter(o => bw[o.i].b < o.lim) : opts.filter(o => bw[o.i].b < o.lim).length ? opts.filter(o => bw[o.i].b < o.lim) : opts);
    let tot = pickFrom.reduce((a, o) => a + (o.wt || 1), 0), r = rng() * tot, bi = pickFrom[0].i;
    for (const o of pickFrom) { r -= (o.wt || 1); if (r <= 0) { bi = o.i; break; } }
    lastB = bi; const B = bw[bi], bowler = bowlXI[bi]; let legalInOver = 0, runsOver = 0;
    while (legalInOver < 6 && !done) {
      const bat = batXI[striker], bs = batters[striker];
      const chase = target ? { need: target - runs, ballsLeft: maxBalls - legal } : null;
      // extras
      const xr = rng();
      if (xr < 0.026) { runs++; deliv++; extras.w++; B.r++; runsOver++; balls && balls.push({ o: over, k: 'wd', bat: striker, bow: bi, r: 1 }); if (target && runs >= target) done = true; continue; }
      if (xr < 0.031) { runs++; deliv++; extras.nb++; B.r++; runsOver++; balls && balls.push({ o: over, k: 'nb', bat: striker, bow: bi, r: 1 }); if (target && runs >= target) done = true; continue; }
      const out = sample(ballWeights({ ...bat, bat: bat.bat + dayBat[striker] }, { ...bowler, bowl: bowler.bowl + dayBowl[bi] }, over, wk, chase, pitch, bs.b, maxOvers, strat), rng);
      legal++; deliv++; legalInOver++; B.b++; bs.b++;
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
      if (legal >= maxBalls) break;
    }
    if (!done && legalInOver === 6) { B.m += runsOver === 0 ? 1 : 0; const t = striker; striker = non; non = t; }
    if (legal >= maxBalls || wk >= 10) break;
  }
  void setB;
  const faced = batters.filter(b => b.b > 0 || b.out);
  return { deliveries: deliv, total: runs, wkts: wk, balls: legal, overs: oversStr(legal), extras, extrasTotal: extras.w + extras.nb + extras.lb + extras.b,
    batting: faced.map(b => ({ p: b.i, r: b.r, b: b.b, f: b.f, s: b.s, out: b.out, by: b.by, fld: b.fld })), dnb: batters.filter(b => !(b.b > 0 || b.out)).map(b => b.i),
    bowling: bw.filter(b => b.b > 0).map(b => ({ p: b.i, b: b.b, r: b.r, w: b.w, d: b.d, m: b.m })), fow, allOut: wk >= 10 };
}

// The XI that actually takes the field in a team's g-th game: injured players are replaced from the bench, form and the captain's boost are applied.
// Each player's own season: most are around their rating, some break out, some slump. Different every season, same within a season.
function seasonBoost(pid, ss) {
  if (ss === undefined) return 0; const u1 = TStats.hash(pid + 'a' + ss) || 1e-6, u2 = TStats.hash(pid + 'b' + ss), u3 = TStats.hash(pid + 'c' + ss);
  let b = Math.sqrt(-2 * Math.log(u1)) * Math.cos(6.283 * u2) * 0.085; if (u3 < 0.1) b += 0.16; else if (u3 > 0.92) b -= 0.14; return clamp(b, -0.2, 0.2);
}
function sideFor(L, g, seed, ss) {
  const busy = (L.inj || []).filter(i => g >= i.from && g <= i.to).map(i => i.pid), used = new Set(L.xi.map(p => p.pid)), bench = (L.bench || []).slice();
  const xi = L.xi.map(p => {
    let q = p, sub = false;
    if (busy.includes(p.pid)) { const k = bench.findIndex(x => x.role === p.role && !used.has(x.pid)); const ix = k >= 0 ? k : bench.findIndex(x => !used.has(x.pid)); if (ix >= 0) { q = bench[ix]; used.add(q.pid); sub = true; } }
    const f = TStats.form(q.pid, g || 0) + seasonBoost(q.pid, ss), cap = q.pid === L.captain ? 0.04 : 0;
    return { ...q, bat: clamp(q.bat + f + cap, 0.05, 1), bowl: q.bowl >= 0.1 ? clamp(q.bowl + f + cap, 0.1, 1) : q.bowl, sub, out: sub ? L.xi.find(x => x.pid === p.pid).name : undefined, cap: q.pid === L.captain, form: f };
  });
  if (ss !== undefined) { const o = TStats.hash(L.teamId + ':' + g + ':open:' + ss); if (o < 0.16) { const t = xi[1]; xi[1] = xi[2]; xi[2] = t; } else if (o < 0.24) { const t = xi[0]; xi[0] = xi[2]; xi[2] = t; } } // occasionally a different opening pair
  if (ss !== undefined) for (let k = 2; k < 8; k++) if (TStats.hash(L.teamId + ':' + g + ':' + k + ':' + ss) < 0.28) { const t = xi[k]; xi[k] = xi[k + 1]; xi[k + 1] = t; k++; } // tactical promotions and demotions
  return { teamId: L.teamId, xi, strength: L.strength, strategy: L.strategy || 'balanced' };
}
function simulateMatch(A0, B0, seed, meta, wantBalls) {
  const rng = mulberry(seed), A = sideFor(A0, meta.gA, seed, meta.ss), B = sideFor(B0, meta.gB, seed, meta.ss);
  const venue = meta.venue || NEUTRAL; const pitch = venue[1] * (0.97 + rng() * 0.06);
  const tossWinner = rng() < 0.5 ? A : B, other = tossWinner === A ? B : A;
  const bats = (pitch > 1.02 ? rng() < 0.62 : rng() < 0.38); // pitch-based decision: bat first / field first
  const rain = rng() < 0.08, overs = rain ? 10 + Math.floor(rng() * 9) : 20;     // rain-shortened match: same overs for both sides
  const first = bats ? tossWinner : other, second = bats ? other : tossWinner;
  const balls1 = wantBalls ? [] : null, balls2 = wantBalls ? [] : null;
  const vary = meta.ss !== undefined;
  const i1 = simulateInnings(first.xi, second.xi, rng, null, pitch, balls1, 1, overs, first.strategy, vary, meta.bv || 0);
  const i2 = simulateInnings(second.xi, first.xi, rng, i1.total + 1, pitch, balls2, 2, overs, second.strategy, vary, meta.bv || 0);
  let winner, margin, tie = false, superOver = null;
  if (i2.total > i1.total) { winner = second.teamId; margin = `${10 - i2.wkts} wicket${10 - i2.wkts === 1 ? '' : 's'} (${overs * 6 - i2.balls} balls left)`; }
  else if (i1.total > i2.total) { winner = first.teamId; margin = `${i1.total - i2.total} run${i1.total - i2.total === 1 ? '' : 's'}`; }
  else { tie = true; const pa = first.strength / (first.strength + second.strength); winner = rng() < pa ? first.teamId : second.teamId; margin = 'Super Over'; superOver = { winner, note: `${winner} won the Super Over` }; }
  const slim = (side) => side.xi.map(p => ({ pid: p.pid, name: p.name, role: p.role, cc: p.cc, capped: p.capped, support: !!p.support, src: p.src, cap: !!p.cap, sub: !!p.sub, out: p.out, form: p.form }));
  const res = { no: meta.no, stage: meta.stage, venue: venue[0], overs, weather: rain ? 'rain' : null, toss: { winner: tossWinner.teamId, decision: bats ? 'bat' : 'field' }, home: meta.home || null,
    teams: [first.teamId, second.teamId], innings: [{ team: first.teamId, ...i1 }, { team: second.teamId, ...i2 }], result: { winner, margin, tie, superOver }, xis: { [A.teamId]: slim(A), [B.teamId]: slim(B) } };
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
  const games = Object.fromEntries(ids.map(id => [id, 0]));
  const play = (a, b, stage, home, venue) => { no++; const gA = ++games[a], gB = ++games[b]; const m = simulateMatch(lineups[a], lineups[b], seed * 1000 + no, { no, stage, home, venue: venue || (home ? VENUES[home] : NEUTRAL), gA, gB, ss: seed, bv: 2 }, false); m.ab = [a, b]; m.g = [gA, gB]; m.venueF = (venue || (home ? VENUES[home] : NEUTRAL))[1]; matches.push(m); return m; };
  const record = (m) => { const [t1, t2] = m.teams; for (const [t, inn, opp] of [[t1, m.innings[0], m.innings[1]], [t2, m.innings[1], m.innings[0]]]) { const row = table[t]; row.P++; row.rf += inn.total; row.bf += inn.allOut ? m.overs * 6 : inn.balls; row.ra += opp.total; row.ba += opp.allOut ? m.overs * 6 : opp.balls; if (m.result.winner === t) { row.W++; row.pts += 2; } else row.L++; } };
  const standings = () => Object.values(table).map(r => ({ ...r, nrr: r.P ? +((r.rf / (r.bf / 6)) - (r.ra / (r.ba / 6))).toFixed(3) : 0 })).sort((x, y) => y.pts - x.pts || y.nrr - x.nrr);
  if (n === 2) { // series: first to four wins
    const [a, b] = ids; let wa = 0, wb = 0, g = 0;
    while (wa < 4 && wb < 4) { g++; const home = g % 2 ? a : b; const m = play(a, b, 'Game ' + g, home); record(m); if (m.result.winner === a) wa++; else wb++; }
    const st = standings(); matches[matches.length - 1].stage = 'Final'; return { v: 4, teamIds: ids, format: 'series', leagueCount: matches.length, matches, table: st, champion: wa === 4 ? a : b, runnerUp: wa === 4 ? b : a, playoffTeams: [a, b] };
  }
  const target = n === 3 ? 8 : n >= 8 ? 14 : 12; const cyc = circle(ids), perCycle = cyc.length; let rounds = [];
  const cycles = n % 2 ? Math.ceil(target / (n - 1)) : 0, totalRounds = n % 2 ? cycles * perCycle : Math.max(n - 1, target);
  for (let r = 0; r < totalRounds; r++) { const cycle = Math.floor(r / perCycle), flip = cycle % 2 === 1; rounds.push(cyc[r % perCycle].map(([a, b]) => (flip ? [b, a] : [a, b]))); }
  if (n >= 4) { const gpt = Math.max(4, Math.round(rounds.reduce((a, rd) => a + rd.length * 2, 0) / n)); for (const id of ids) { const L = lineups[id]; L.inj = []; for (const p of L.xi) { if (L.inj.length < 2 && p.pid !== L.captain && rng() < 0.06) { const from = 3 + Math.floor(rng() * Math.max(1, gpt - 6)), len = 2 + Math.floor(rng() * 3); L.inj.push({ pid: p.pid, name: p.name, from, to: Math.min(gpt, from + len - 1) }); } } } }
  for (const round of rounds) for (const [x, y] of round) { const home = rng() < 0.5 ? x : y; record(play(x, y, 'League', home)); }
  const leagueCount = matches.length, st = standings();
  if (n === 3) { const fin = play(st[0].teamId, st[1].teamId, 'Final', null, NEUTRAL); return { v: 4, teamIds: ids, format: 'final', leagueCount, matches, table: st, champion: fin.result.winner, runnerUp: fin.teams.find(t => t !== fin.result.winner), playoffTeams: [st[0].teamId, st[1].teamId] }; }
  const top = st.slice(0, 4).map(r => r.teamId);
  const q1 = play(top[0], top[1], 'Qualifier 1', null, NEUTRAL), el = play(top[2], top[3], 'Eliminator', null, NEUTRAL);
  const q1Loser = q1.teams.find(t => t !== q1.result.winner), elWinner = el.result.winner;
  const q2 = play(q1Loser, elWinner, 'Qualifier 2', null, ['Eden Gardens, Kolkata', 1.04]);
  const fin = play(q1.result.winner, q2.result.winner, 'Final', null, NEUTRAL);
  return { v: 4, teamIds: ids, format: 'ipl', leagueCount, matches, table: st, champion: fin.result.winner, runnerUp: fin.teams.find(t => t !== fin.result.winner), playoffTeams: top };
}

// Players a friend may pick from for the XI: the auction squad plus that franchise's own IPL 2025 players nobody bought.
function candidates(tid, squadsByTeam, catalog, prog) {
  prog = prog || {}; const used = new Set(Object.values(squadsByTeam).flat()), usedNames = new Set(catalog.filter(p => used.has(p.id)).map(p => p.name.toLowerCase()));
  const mine = (squadsByTeam[tid] || []).map(id => catalog.find(p => p.id === id)).filter(Boolean).map(p => ({ ...skills({ ...p, adj: (p.adj || 0) + (prog[p.name] || 0) }), src: 'auction' }));
  const seen = new Set(mine.map(p => p.name.toLowerCase())), home = []; for (const p of catalog.concat(supportPlayers())) { const k = p.name.toLowerCase(); if ((p.iplTeams || [])[0] !== tid || usedNames.has(k) || seen.has(k) || p.available === false) continue; seen.add(k); home.push({ ...skills({ ...p, adj: (p.adj || 0) + (prog[p.name] || 0) }), src: '2025' }); }
  return mine.concat(home.sort((a, b) => overall(b) - overall(a)).slice(0, 22)).map(s => ({ pid: s.pid, name: s.name, role: s.role, cc: s.cc, overseas: s.overseas, canBowl: s.canBowl, bat: s.bat, bowl: s.bowl, src: s.src, pos: defaultPos(s), ovr: Math.round(overall(s) * 100) }));
}
// Season-long progression: good seasons raise a player's rating for the next auction, poor ones (and age) lower it.
function progression(agg) { const out = []; for (const p of Object.values(agg.players)) { if (p.m < 3) continue; let d = Math.max(-0.03, Math.min(0.04, (p.mvp / p.m - 38) / 1200)); if (!p.capped && d > -0.01) d += 0.012; out.push({ name: p.name, team: p.team, d: +d.toFixed(4) }); } return out; }
function replayMatch(t, no) { // regenerate the ball-by-ball for a stored match (identical to the original run)
  const m = t.matches.find(x => x.no === no); if (!m) return null;
  if (m.manual) { const b = (t.manualBalls || {})[no]; return b ? { no, overs: m.overs, xis: m.xis, teams: m.teams, balls: b, innings: m.innings.map(i => ({ team: i.team, total: i.total, wkts: i.wkts })), result: m.result, same: true } : null; }
  const r = simulateMatch(t.lineups[m.ab[0]], t.lineups[m.ab[1]], t.seed * 1000 + no, { no, stage: m.stage, home: m.home, venue: [m.venue, m.venueF], gA: m.g[0], gB: m.g[1], ss: t.v >= 2 ? t.seed : undefined, bv: t.v >= 4 ? 2 : t.v >= 3 ? 1 : 0 }, true);
  return { no, overs: r.overs, xis: r.xis, teams: r.teams, balls: r.balls, innings: r.innings.map(i => ({ team: i.team, total: i.total, wkts: i.wkts })), result: r.result, same: r.innings[0].total === m.innings[0].total && r.innings[1].total === m.innings[1].total };
}
module.exports = { candidates, progression, replayMatch, buildLineups, playSeason, simulateMatch, skills, VENUES, mulberry, ballWeights, sample, sideFor, pickPotm, simulateInnings, NEUTRAL, circle, clamp, oversStr };
