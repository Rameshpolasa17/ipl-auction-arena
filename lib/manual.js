'use strict';
// Matches played by hand, like a real cricket game: the bowling captain sets the field and picks line, length and pace for every ball;
// the batter SEES the ball, then chooses a shot, a direction and how hard to hit. Fielders in the chosen area stop runs or take catches.
// Rules covered: toss, 5 / 10 / 20 overs, powerplay (2 fielders outside the circle, then 5), wides, no-balls + free hit, bowler limit (1/5 of the overs),
// no bowler twice in a row, 10 wickets, chase ends at the target, run outs, stumpings, super over on a tie. All randomness is server side.
const T = require('./tournament');
const { mulberry, sideFor, pickPotm, simulateInnings, simulateMatch, NEUTRAL, circle, oversStr } = T;

const LENGTHS = ['yorker', 'full', 'good', 'short'], LINES = ['wide', 'off', 'stump', 'leg'], VARS = ['quick', 'normal', 'slower'], POWERS = ['safe', 'normal', 'power'];
const SECTORS = ['Third man', 'Point', 'Cover', 'Long off', 'Long on', 'Midwicket', 'Square leg', 'Fine leg'];
// each shot: the areas it can go to, how many runs it can make at best, and whether it is hit in the air when played hard
const SHOTS = { defend: { dirs: [2, 3, 4, 5], base: 0.14, air: false }, drive: { dirs: [2, 3, 4, 5], base: 0.82, air: false }, cut: { dirs: [0, 1, 2], base: 0.85, air: false }, pull: { dirs: [5, 6, 7], base: 1.0, air: true },
  flick: { dirs: [5, 6, 7], base: 0.74, air: false }, sweep: { dirs: [5, 6, 7, 0], base: 0.82, air: true }, loft: { dirs: [2, 3, 4, 5], base: 1.12, air: true } };
const LEN_FIT = { defend: { yorker: 0.9, full: 0.9, good: 0.85, short: 0.6 }, drive: { yorker: 0.3, full: 1, good: 0.65, short: 0.1 }, cut: { yorker: 0.05, full: 0.15, good: 0.5, short: 1 }, pull: { yorker: 0.02, full: 0.1, good: 0.3, short: 1 },
  flick: { yorker: 0.45, full: 0.95, good: 0.8, short: 0.4 }, sweep: { yorker: 0.15, full: 0.7, good: 0.85, short: 0.3 }, loft: { yorker: 0.2, full: 0.85, good: 0.85, short: 0.45 } };
const LINE_FIT = { defend: { wide: 0.3, off: 0.85, stump: 0.95, leg: 0.8 }, drive: { wide: 0.5, off: 1, stump: 0.85, leg: 0.55 }, cut: { wide: 1, off: 0.7, stump: 0.12, leg: 0.02 }, pull: { wide: 0.08, off: 0.4, stump: 0.9, leg: 1 },
  flick: { wide: 0.03, off: 0.3, stump: 0.85, leg: 1 }, sweep: { wide: 0.1, off: 0.55, stump: 0.9, leg: 0.85 }, loft: { wide: 0.4, off: 0.85, stump: 1, leg: 0.7 } };
const POWER_MULT = { safe: 0.78, normal: 1, power: 1.32 }, POWER_TIME = { safe: 0.08, normal: 0, power: -0.1 };
const PRESETS = { attacking: { inner: [1, 1, 2, 0, 0, 1, 1, 0], deep: [0, 0, 0, 1, 1, 0, 0, 1] }, balanced: { inner: [0, 1, 1, 0, 0, 1, 1, 0], deep: [1, 0, 1, 1, 1, 0, 0, 1] }, defensive: { inner: [0, 0, 1, 0, 0, 0, 1, 0], deep: [1, 1, 1, 1, 1, 1, 0, 1] } };
const TOSS_MS = 25000, BOWLER_MS = 40000, DELIVER_MS = 15000, PLAY_MS = 15000, BREAK_MS = 10000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), norm = (rng) => { let u = 0; for (let i = 0; i < 4; i++) u += rng(); return (u - 2) / 1.155; };
const sumArr = (a) => a.reduce((x, y) => x + y, 0);
const fieldOk = (f, pp) => f && Array.isArray(f.inner) && Array.isArray(f.deep) && f.inner.length === 8 && f.deep.length === 8 && [...f.inner, ...f.deep].every(n => Number.isInteger(n) && n >= 0 && n <= 6) && sumArr(f.inner) + sumArr(f.deep) === 9 && sumArr(f.deep) <= (pp ? 2 : 5);
const fitOf = (shot, length, line) => Math.sqrt(LEN_FIT[shot][length] * LINE_FIT[shot][line]);

class ManualMatch {
  constructor(o, now) {
    this.no = o.no; this.stage = o.stage; this.home = o.home || null; this.venue = o.venue || NEUTRAL; this.seed = o.seed; this.rng = mulberry(o.seed);
    const A = sideFor(o.A0, o.gA, o.seed, o.ss), B = sideFor(o.B0, o.gB, o.seed, o.ss); this.A = A; this.B = B; this.ids = [A.teamId, B.teamId]; this.sides = { [A.teamId]: A, [B.teamId]: B };
    this.pitch = this.venue[1] * (0.97 + this.rng() * 0.06); this.overs = [5, 10, 20].includes(o.overs) ? o.overs : 20; this.maxBalls = this.overs * 6; this.maxOv = Math.ceil(this.overs / 5); this.ppOvers = Math.min(6, Math.round(this.overs * 0.3));
    this.tossWinner = this.rng() < 0.5 ? A.teamId : B.teamId; this.tossDecision = null; this.first = null; this.second = null;
    this.revealMs = 2000; this.phase = 'toss'; this.deadline = now + TOSS_MS; this.until = 0; this.innings = []; this.cur = null; this.balls = [[], []]; this.log = []; this.last = null; this.stored = null;
  }
  other(t) { return this.ids[0] === t ? this.ids[1] : this.ids[0]; }
  decideToss(choice, now) {
    this.tossDecision = choice; const w = this.tossWinner, o = this.other(w); this.first = choice === 'bat' ? w : o; this.second = choice === 'bat' ? o : w;
    this.say(`${w} won the toss and chose to ${choice === 'bat' ? 'bat' : 'field'} first.`); this.startInnings(0, now);
  }
  startInnings(k, now) {
    const bat = k === 0 ? this.first : this.second, bowl = k === 0 ? this.second : this.first, batXI = this.sides[bat].xi, bowlXI = this.sides[bowl].xi;
    this.cur = { k, bat, bowl, batXI, bowlXI, batters: batXI.map((s, i) => ({ i, r: 0, b: 0, f: 0, s: 0, out: null, by: null, fld: null, kind: null })), bw: bowlXI.map((s, i) => ({ i, b: 0, r: 0, w: 0, d: 0, m: 0 })),
      striker: 0, non: 1, next: 2, wk: 0, runs: 0, legal: 0, deliv: 0, extras: { w: 0, nb: 0, lb: 0, b: 0 }, fow: [], over: 0, runsOver: 0, lastB: -1, bowler: -1, field: this.presetField('balanced', true), freeHit: false, prevCell: null, thisOver: [],
      target: k === 1 ? this.innings[0].total + 1 : null, del: null, play: null, ended: false, overDone: false };
    this.phase = 'bowler'; this.deadline = now + BOWLER_MS; this.say(`Innings ${k + 1}: ${bat} bat${k === 1 ? `, needing ${this.cur.target} to win` : ''}.`);
  }
  say(txt, extra) { this.log.push({ txt, at: this.cur ? `${this.cur.over}.${this.cur.legal % 6}` : '', ...extra }); if (this.log.length > 40) this.log.shift(); }
  // ---------------------------------------------------------------- bowler & field
  bowlerOptions() {
    const c = this.cur, lim = this.maxOv * 6, canAny = c.bowlXI.some((s, i) => s.canBowl && c.bw[i].b < lim && i !== c.lastB);
    return c.bowlXI.map((s, i) => { const done = c.bw[i].b; let ok = true, why = ''; if (!s.canBowl) { ok = false; why = 'not a bowler'; } else if (done >= lim) { ok = false; why = `bowled ${this.maxOv} overs`; } else if (i === c.lastB && canAny) { ok = false; why = 'bowled the last over'; }
      return { i, name: s.name, role: s.role, pace: !!s.pace, spin: !!s.spin, skill: +s.bowl.toFixed(2), balls: done, runs: c.bw[i].r, wkts: c.bw[i].w, ok, why }; });
  }
  rankedAttack() { const c = this.cur, r = c.bowlXI.map((s, i) => ({ i, g: s.role === 'BOWL' ? 0 : s.canBowl ? 1 : 9, sc: s.bowl })).filter(o => o.g < 9 && c.bowlXI[o.i].role !== 'WK').sort((a, b) => a.g - b.g || b.sc - a.sc); return r.slice(0, 5).map(o => o.i); }
  autoBowler() {
    const c = this.cur, opts = this.bowlerOptions().filter(o => o.ok), atk = this.rankedAttack(); let pool = opts.filter(o => atk.includes(o.i)); if (!pool.length) pool = opts; if (!pool.length) return c.bowlXI.findIndex(s => s.role !== 'WK');
    const w = pool.map(o => Math.pow(o.skill, 3) * (this.maxOv + 0.5 - o.balls / 6) * (c.over < this.ppOvers && o.pace ? 1.3 : 1) * (c.over >= this.ppOvers && c.over < this.overs - 4 && o.spin ? 1.3 : 1) * (c.over >= this.overs - 4 ? 1 + o.skill : 1)); let r = this.rng() * sumArr(w);
    for (let k = 0; k < pool.length; k++) { r -= w[k]; if (r <= 0) return pool[k].i; } return pool[0].i;
  }
  autoField() { const c = this.cur, pp = c.over < this.ppOvers; const n = pp ? (this.rng() < 0.6 ? 'attacking' : 'balanced') : c.over >= this.overs - 4 ? (this.rng() < 0.6 ? 'defensive' : 'balanced') : (this.rng() < 0.25 ? 'attacking' : 'balanced'); return this.presetField(n, pp); }
  presetField(name, pp) { const p = PRESETS[name] || PRESETS.balanced; let deep = sumArr(p.deep); const f = { inner: p.inner.slice(), deep: p.deep.slice(), name }; const max = pp ? 2 : 5; // powerplay: move the extra deep fielders into the ring
    for (let s = 0; deep > max && s < 80; s++) { const i = s % 8; if (f.deep[i] > 0 && deep > max) { f.deep[i]--; f.inner[i]++; deep--; } } return f; }
  pick(w) { let t = 0; for (const k in w) t += Math.max(0, w[k]); let r = this.rng() * t; for (const k in w) { r -= Math.max(0, w[k]); if (r <= 0) return k; } return Object.keys(w)[0]; }
  // ---------------------------------------------------------------- the computer's choices (used for absent players and for time-outs)
  autoDelivery() {
    const c = this.cur, death = c.over >= this.overs - 4, pp = c.over < this.ppOvers, lw = {}, nw = {};
    for (const l of LENGTHS) lw[l] = { yorker: death ? 3 : 0.4, full: pp ? 2.4 : 1.6, good: pp ? 3.4 : 3, short: death ? 1 : 1.3 }[l];
    for (const l of LINES) nw[l] = { wide: 0.5, off: pp ? 3.2 : 2.4, stump: death ? 3.4 : 2.4, leg: 1 }[l];
    let length, line, g = 0; do { length = this.pick(lw); line = this.pick(nw); g++; } while (c.prevCell === length + line && g < 4);
    return { length, line, var: this.pick({ quick: pp ? 1.2 : 0.7, normal: 3, slower: death ? 2.2 : 0.9 }) };
  }
  // best reply to a delivery: try every shot / direction / power, prefer good fits, open areas and the mood of the innings
  autoPlay(del) {
    const c = this.cur, f = c.field, left = this.maxBalls - c.legal, rrr = c.target ? (c.target - c.runs) / Math.max(1, left) * 6 : 0, aggr = clamp(0.5 + (c.over >= this.overs - 4 ? 0.3 : 0) + (c.over < this.ppOvers ? 0.15 : 0) + (rrr > 10 ? 0.4 : rrr > 8 ? 0.15 : 0) - (c.wk >= 6 ? 0.25 : 0) - (rrr && rrr < 6 ? 0.2 : 0), 0.1, 1.2);
    const opts = []; for (const shot in SHOTS) for (const dir of SHOTS[shot].dirs) for (const power of POWERS) {
      const s = fitOf(shot, del.length, del.line), around = f.inner[dir] * 1 + f.deep[dir] * 0.9 + 0.4 * (f.inner[(dir + 1) % 8] + f.inner[(dir + 7) % 8]), pm = POWER_MULT[power];
      const value = s * SHOTS[shot].base * pm * (1.25 - 0.3 * around) * (0.6 + aggr * (pm - 0.7)) - (1 - s) * 0.5 - (power === 'power' ? 0.12 * (1 - aggr) : 0); opts.push({ shot, dir, power, v: value });
    }
    opts.sort((a, b) => b.v - a.v); const top = opts.slice(0, 4), w = top.map((o, i) => Math.exp(o.v * 3) * (i === 0 ? 1.4 : 1)); let r = this.rng() * sumArr(w); for (let i = 0; i < top.length; i++) { r -= w[i]; if (r <= 0) return { shot: top[i].shot, dir: top[i].dir, power: top[i].power }; } return { shot: top[0].shot, dir: top[0].dir, power: top[0].power };
  }
  // ---------------------------------------------------------------- actions from the players
  act(team, a, now) {
    if (!a || typeof a !== 'object') return 'Bad action';
    if (this.phase === 'toss') { if (a.k !== 'toss' || team !== this.tossWinner) return 'Waiting for the toss winner'; if (!['bat', 'field'].includes(a.v)) return 'Bat or field?'; this.decideToss(a.v, now); return null; }
    const c = this.cur; if (!c) return 'Not started';
    if (this.phase === 'bowler') {
      if (a.k !== 'bowler' || team !== c.bowl) return 'The bowling captain picks the bowler and the field'; const o = this.bowlerOptions()[+a.i]; if (!o) return 'Unknown bowler'; if (!o.ok) return `${o.name} cannot bowl: ${o.why}`;
      const pp = c.over < this.ppOvers; let f = a.field; if (typeof f === 'string') f = this.presetField(f, pp); else if (!fieldOk(f, pp)) return pp ? 'Field needs 9 fielders, at most 2 outside the circle in the powerplay' : 'Field needs 9 fielders, at most 5 outside the circle';
      this.setBowler(+a.i, { inner: f.inner.slice(), deep: f.deep.slice(), name: f.name || 'custom' }, now); return null;
    }
    if (this.phase === 'bowl') {
      if (a.k !== 'deliver' || team !== c.bowl) return 'The bowler chooses the delivery'; if (!LENGTHS.includes(a.length) || !LINES.includes(a.line)) return 'Pick a length and a line'; c.del = { length: a.length, line: a.line, var: VARS.includes(a.var) ? a.var : 'normal' };
      this.phase = 'bat'; this.deadline = now + PLAY_MS; return null;
    }
    if (this.phase === 'bat') {
      if (a.k !== 'play' || team !== c.bat) return 'The batter chooses the shot'; const sh = SHOTS[a.shot]; if (!sh) return 'Unknown shot'; if (!sh.dirs.includes(+a.dir)) return `${a.shot} cannot go to ${SECTORS[+a.dir] || 'there'}`; if (!POWERS.includes(a.power)) return 'Pick safe, normal or power';
      c.play = { shot: a.shot, dir: +a.dir, power: a.power }; return null;
    }
    return 'Nothing to decide right now';
  }
  setBowler(i, field, now) { const c = this.cur; c.bowler = i; c.field = field; c.del = null; c.play = null; this.phase = 'bowl'; this.deadline = now + DELIVER_MS; this.say(`${c.bowlXI[i].name} comes on to bowl (${field.name} field).`); }
  // ---------------------------------------------------------------- the ball
  resolve(now) {
    const c = this.cur, rng = this.rng, bat = c.batXI[c.striker], bs = c.batters[c.striker], bi = c.bowler, bowler = c.bowlXI[bi], B = c.bw[bi], d = c.del, p = c.play, fh = c.freeHit, sh = SHOTS[p.shot], o = c.over, rec = (x) => this.balls[c.k].push(x); let ev;
    const wideP = 0.018 * (d.line === 'wide' ? 3.5 : d.line === 'leg' ? 1.6 : 1) * (d.var === 'quick' ? 1.35 : 1) * (1.25 - bowler.bowl * 0.5), nbP = 0.0045 * (d.var === 'quick' ? 2 : 1), xr = rng();
    c.deliv++; c.prevCell = d.length + d.line;
    if (xr < wideP) { c.runs++; c.extras.w++; B.r++; c.runsOver++; rec({ o, k: 'wd', bat: c.striker, bow: bi, r: 1 }); ev = { k: 'wd', r: 1, txt: `Wide! ${bowler.name} strays ${d.line === 'leg' ? 'down the leg side' : 'outside off'}.` }; c.thisOver.push('wd'); }
    else if (xr < wideP + nbP) { c.runs++; c.extras.nb++; B.r++; c.runsOver++; c.freeHit = true; rec({ o, k: 'nb', bat: c.striker, bow: bi, r: 1 }); ev = { k: 'nb', r: 1, txt: `No ball! ${bowler.name} oversteps - FREE HIT next ball.` }; c.thisOver.push('nb'); }
    else {
      c.legal++; B.b++; bs.b++; c.freeHit = false; const f = c.field, dir = p.dir, near = (arr) => arr[dir] + 0.5 * (arr[(dir + 1) % 8] + arr[(dir + 7) % 8]);
      // how well is this shot suited to the ball, and does the batter read a slower ball?
      let s = fitOf(p.shot, d.length, d.line); if (bowler.spin && p.shot === 'sweep') s = Math.min(1, s * 1.15); if (d.var === 'quick' && p.shot !== 'defend') s *= 0.9;
      const loose = clamp(0.1 - (bowler.bowl - 0.6) * 0.2, 0.02, 0.2); if (rng() < loose) s = Math.min(1, s + 0.3);
      let timing = POWER_TIME[p.power]; if (d.var === 'slower' && p.shot !== 'defend' && rng() > 0.25 + bat.bat * 0.3) timing -= p.power === 'power' || p.shot === 'loft' ? 0.2 : 0.1;
      const q = clamp(0.5 + (bat.bat - bowler.bowl) * 0.9 + (s - 0.5) * 0.85 + timing + (this.pitch - 1) * 0.2 + norm(rng) * 0.14, 0, 1);
      // wicket?
      const air = sh.air && p.power !== 'safe' || p.shot === 'loft'; let pw = 0.006 + Math.max(0, 0.45 - q) * 0.2 + Math.max(0, 0.35 - s) * 0.06 + (bowler.bowl - 0.6) * 0.04;
      if (p.shot === 'defend') pw *= 0.55; if (p.power === 'power') pw *= 1.25; if (air) pw *= 1.12; if (d.var === 'quick') pw *= 1.1; if (d.length === 'yorker' && p.shot !== 'defend' && s < 0.5) pw += 0.04; if (bs.b < 6) pw += 0.008; if (fh) pw = 0;
      const wk = c.bowlXI.findIndex(x => x.role === 'WK');
      if (rng() < pw) {
        let kind, fld = null, credited = true, outBat = c.striker; const nearF = near(f.inner) + near(f.deep);
        if (air && rng() < clamp(0.1 + nearF * 0.15, 0, 0.8) && nearF > 0) { kind = 'c'; const pool = c.bowlXI.map((x, i) => i).filter(i => i !== bi && i !== wk); fld = pool[Math.floor(rng() * pool.length)]; }
        else if ((d.line === 'wide' || d.line === 'off') && q < 0.45 && p.shot !== 'defend' && wk >= 0 && rng() < 0.6) { kind = 'c'; fld = wk; }
        else if (bowler.spin && wk >= 0 && (p.shot === 'loft' || p.shot === 'sweep') && rng() < 0.22) { kind = 'st'; fld = wk; }
        else if ((d.line === 'stump' || d.line === 'leg') && rng() < 0.4 && p.shot !== 'defend') kind = 'lbw'; else kind = rng() < 0.7 ? 'b' : 'c'; if (kind === 'c' && fld === null) { const pool = c.bowlXI.map((x, i) => i).filter(i => i !== bi); fld = pool[Math.floor(rng() * pool.length)]; }
        const ob = c.batters[outBat]; ob.out = kind; ob.by = credited ? bi : null; ob.fld = fld; ob.kind = kind; B.w++; B.d++; c.wk++; c.fow.push({ s: c.runs, w: c.wk, i: outBat, o: oversStr(c.legal) });
        rec({ o, k: 'W', bat: c.striker, bow: bi, r: 0, wk: kind, out: outBat, fld, tot: c.runs, wkt: c.wk }); const nm = c.batXI[outBat].name, fn = fld != null ? c.bowlXI[fld].name : '';
        ev = { k: 'W', r: 0, txt: `OUT! ${({ b: `${nm} is bowled by ${bowler.name}!`, c: `${nm} c ${fn} b ${bowler.name}`, lbw: `${nm} lbw b ${bowler.name}`, st: `${nm} st ${fn} b ${bowler.name}` })[kind]}` }; c.thisOver.push('W');
        const nbI = c.next < 11 ? c.next++ : -1; if (c.wk >= 10 || nbI < 0) c.ended = true; else c.striker = nbI;
      } else {
        const pot = q * sh.base * POWER_MULT[p.power], eff = pot + norm(rng) * 0.08 - near(f.inner) * 0.2; let rn = 0, note = '';
        if (eff < 0.36) rn = 0; else if (eff < 0.64) rn = 1; else if (eff < 0.8) rn = rng() < 0.1 ? 3 : 2;
        else { // a boundary is on - unless a fielder is out there
          const deep = near(f.deep); let sixy = air && p.power === 'power' && eff >= 0.98; rn = sixy ? 6 : 4;
          if (deep > 0 && rng() < Math.min(0.7, deep * 0.45)) { if (air && p.power === 'power' && rng() < 0.14) { // caught on the boundary
              const fl = c.bowlXI.map((x, i) => i).filter(i => i !== bi && i !== wk); const fld = fl[Math.floor(rng() * fl.length)], nm = bat.name, ob = c.batters[c.striker]; const kind = 'c';
              ob.out = kind; ob.by = bi; ob.fld = fld; ob.kind = kind; B.w++; B.d++; c.wk++; c.fow.push({ s: c.runs, w: c.wk, i: c.striker, o: oversStr(c.legal) }); rec({ o, k: 'W', bat: c.striker, bow: bi, r: 0, wk: kind, out: c.striker, fld, tot: c.runs, wkt: c.wk });
              ev = { k: 'W', r: 0, txt: `OUT! ${nm} c ${c.bowlXI[fld].name} b ${bowler.name} - caught at ${SECTORS[dir].toLowerCase()}!` }; c.thisOver.push('W'); const nbI = c.next < 11 ? c.next++ : -1; if (c.wk >= 10 || nbI < 0) c.ended = true; else c.striker = nbI; rn = -1;
            } else { rn = 2; note = ` ${SECTORS[dir]} cuts it off.`; } }
        }
        if (rn >= 0) {
          if (rn >= 2 && rn < 4 && near(f.inner) > 0.4 && rng() < 0.008) { // a risky second run
            const ob = c.batters[rng() < 0.5 ? c.striker : c.non], fl = c.bowlXI.map((x, i) => i).filter(i => i !== bi); const fld = fl[Math.floor(rng() * fl.length)], oi = ob.i; ob.out = 'ro'; ob.by = null; ob.fld = fld; ob.kind = 'ro'; B.d++; c.wk++; c.fow.push({ s: c.runs, w: c.wk, i: oi, o: oversStr(c.legal) });
            rec({ o, k: 'W', bat: c.striker, bow: bi, r: 0, wk: 'ro', out: oi, fld, tot: c.runs, wkt: c.wk }); ev = { k: 'W', r: 0, txt: `RUN OUT! ${c.batXI[oi].name} is short of the crease (${c.bowlXI[fld].name}).` }; c.thisOver.push('W');
            const nbI = c.next < 11 ? c.next++ : -1; if (c.wk >= 10 || nbI < 0) c.ended = true; else if (oi === c.striker) c.striker = nbI; else c.non = nbI;
          } else {
            bs.r += rn; c.runs += rn; B.r += rn; c.runsOver += rn; if (rn === 0) B.d++; if (rn === 4) bs.f++; if (rn === 6) bs.s++; rec({ o, k: 'r', bat: c.striker, bow: bi, r: rn, tot: c.runs, wkt: c.wk }); c.thisOver.push(String(rn));
            const nm = bat.name, shotName = ({ defend: 'defends', drive: 'drives', cut: 'cuts', pull: 'pulls', flick: 'flicks', sweep: 'sweeps', loft: 'lofts' })[p.shot], where = SECTORS[dir].toLowerCase();
            ev = { k: String(rn), r: rn, txt: rn === 6 ? `SIX! ${nm} ${shotName} it over ${where}!` : rn === 4 ? `FOUR! ${nm} ${shotName} it to ${where}.` : rn === 0 ? (q < 0.3 ? `${nm} is beaten - good ${d.length} ball outside ${d.line === 'leg' ? 'leg' : 'off'}.` : `${nm} ${shotName} to ${where}, no run${f.inner[dir] >= 1 ? ' - a fielder is waiting' : ''}.`) : `${rn} run${rn > 1 ? 's' : ''}: ${nm} ${shotName} to ${where}.${note}` };
            if (rn % 2 === 1) { const t = c.striker; c.striker = c.non; c.non = t; }
            if (c.target && c.runs >= c.target) c.ended = true;
          }
        }
      }
    }
    if (c.legal >= this.maxBalls) c.ended = true;
    const legalInOver = c.legal - c.over * 6; c.overDone = !c.ended && legalInOver >= 6;
    if (legalInOver >= 6) { B.m += c.runsOver === 0 ? 1 : 0; if (!c.ended) { const t = c.striker; c.striker = c.non; c.non = t; } }
    this.last = { ...ev, bat: bat.name, bowler: bowler.name, del: d, play: p, over: o, ball: (c.legal - 1) % 6 + 1, fh, runs: c.runs, wkts: c.wk }; this.say(ev.txt, { k: ev.k });
    this.phase = 'reveal'; this.until = now + (this.humans > 0 ? this.revealMs : Math.min(300, this.revealMs));
  }
  advance(now) {
    const c = this.cur; if (c.ended) return this.finishInnings(now);
    if (c.overDone) { c.lastB = c.bowler; c.over++; c.runsOver = 0; c.thisOver = []; c.bowler = -1; this.phase = 'bowler'; this.deadline = now + BOWLER_MS; return; }
    c.del = null; c.play = null; this.phase = 'bowl'; this.deadline = now + DELIVER_MS;
  }
  finishInnings(now) {
    const c = this.cur, faced = c.batters.filter(b => b.b > 0 || b.out);
    this.innings.push({ team: c.bat, deliveries: c.deliv, total: c.runs, wkts: c.wk, balls: c.legal, overs: oversStr(c.legal), extras: c.extras, extrasTotal: c.extras.w + c.extras.nb + c.extras.lb + c.extras.b,
      batting: faced.map(b => ({ p: b.i, r: b.r, b: b.b, f: b.f, s: b.s, out: b.out, by: b.by, fld: b.fld })), dnb: c.batters.filter(b => !(b.b > 0 || b.out)).map(b => b.i),
      bowling: c.bw.filter(b => b.b > 0).map(b => ({ p: b.i, b: b.b, r: b.r, w: b.w, d: b.d, m: b.m })), fow: c.fow, allOut: c.wk >= 10 });
    this.say(`End of innings: ${c.bat} ${c.runs}/${c.wk} (${oversStr(c.legal)} ov).`);
    if (c.k === 0) { this.phase = 'break'; this.until = now + Math.min(BREAK_MS, this.revealMs * 5); return; }
    this.finalize(now);
  }
  finalize() {
    const [i1, i2] = this.innings, first = this.sides[this.first], second = this.sides[this.second], rng = this.rng; let winner, margin, tie = false, superOver = null;
    if (i2.total > i1.total) { winner = this.second; margin = `${10 - i2.wkts} wicket${10 - i2.wkts === 1 ? '' : 's'} (${this.maxBalls - i2.balls} balls left)`; }
    else if (i1.total > i2.total) { winner = this.first; margin = `${i1.total - i2.total} run${i1.total - i2.total === 1 ? '' : 's'}`; }
    else {
      tie = true; let a = 0, b = 0;
      for (let r = 0; r < 3 && a === b; r++) { a = simulateInnings(second.xi, first.xi, rng, null, this.pitch, null, 1, 1, 'balanced', true, 2).total; b = simulateInnings(first.xi, second.xi, rng, a + 1, this.pitch, null, 2, 1, 'balanced', true, 2).total; }
      winner = a === b ? (rng() < first.strength / (first.strength + second.strength) ? this.first : this.second) : b > a ? this.first : this.second; margin = 'Super Over'; superOver = { winner, note: `${winner} won the Super Over (${this.second} ${a}, ${this.first} ${b})` };
    }
    const slim = (side) => side.xi.map(p => ({ pid: p.pid, name: p.name, role: p.role, cc: p.cc, capped: p.capped, support: !!p.support, src: p.src, cap: !!p.cap, sub: !!p.sub, out: p.out, form: p.form }));
    const res = { no: this.no, stage: this.stage, venue: this.venue[0], overs: this.overs, weather: null, toss: { winner: this.tossWinner, decision: this.tossDecision }, home: this.home, teams: [this.first, this.second],
      innings: this.innings, result: { winner, margin, tie, superOver }, xis: { [this.A.teamId]: slim(this.A), [this.B.teamId]: slim(this.B) }, manual: true };
    res.potm = pickPotm(res, first, second); this.stored = res; this.phase = 'done'; this.say(`${winner} won by ${margin}.`);
  }
  // ---------------------------------------------------------------- clock
  // present: { teamId: bool } - a side whose owner is not connected is played by the computer.
  tick(now, present) {
    const sig = () => this.phase + ':' + (this.cur ? this.cur.legal + ':' + this.cur.deliv + ':' + (this.cur.del ? 1 : 0) : ''), before = sig(); this.humans = this.ids.filter(t => present[t]).length;
    if (this.phase === 'toss') { if (now >= this.deadline || !present[this.tossWinner]) this.decideToss(this.pitch > 1.02 ? 'bat' : 'field', now); }
    else if (this.phase === 'bowler') { const c = this.cur; if (now >= this.deadline || !present[c.bowl]) this.setBowler(this.autoBowler(), this.autoField(), now); }
    else if (this.phase === 'bowl') { const c = this.cur; if (now >= this.deadline || !present[c.bowl]) { c.del = this.autoDelivery(); this.phase = 'bat'; this.deadline = now + PLAY_MS; } }
    else if (this.phase === 'bat') { const c = this.cur; if (now >= this.deadline || !present[c.bat]) c.play = this.autoPlay(c.del); if (c.play) this.resolve(now); }
    else if (this.phase === 'reveal') { if (now >= this.until) this.advance(now); }
    else if (this.phase === 'break') { if (now >= this.until) this.startInnings(1, now); }
    return before !== sig();
  }
  // ---------------------------------------------------------------- what a client may see
  view(team) {
    const c = this.cur, role = c ? (team === c.bat ? 'bat' : team === c.bowl ? 'bowl' : 'watch') : (team === this.tossWinner ? 'toss' : 'watch'), names = (t) => this.sides[t].xi.map(p => ({ name: p.name, role: p.role, pace: !!p.pace, spin: !!p.spin, canBowl: !!p.canBowl, cap: !!p.cap }));
    const v = { no: this.no, stage: this.stage, venue: this.venue[0], overs: this.overs, maxOv: this.maxOv, pp: this.ppOvers, phase: this.phase, teams: this.ids, tossWinner: this.tossWinner, tossDecision: this.tossDecision, deadline: this.deadline, until: this.until, role, xis: { [this.ids[0]]: names(this.ids[0]), [this.ids[1]]: names(this.ids[1]) },
      first: this.first, innings: this.innings.map(i => ({ team: i.team, total: i.total, wkts: i.wkts, overs: i.overs })), log: this.log.slice(-8), last: this.last, result: this.stored ? { ...this.stored.result, potm: this.stored.potm } : null };
    if (c) {
      const bl = c.bowler >= 0 ? c.bowlXI[c.bowler] : null, st = c.batters[c.striker], nn = c.batters[c.non], left = this.maxBalls - c.legal;
      Object.assign(v, { k: c.k, bat: c.bat, bowl: c.bowl, runs: c.runs, wkts: c.wk, balls: c.legal, ovStr: oversStr(c.legal), over: c.over, target: c.target, need: c.target ? c.target - c.runs : null, ballsLeft: left, crr: c.legal ? +(c.runs / c.legal * 6).toFixed(2) : 0, rrr: c.target ? +((c.target - c.runs) / Math.max(1, left) * 6).toFixed(2) : null,
        striker: { i: c.striker, name: c.batXI[c.striker].name, r: st.r, b: st.b }, non: { i: c.non, name: c.batXI[c.non].name, r: nn.r, b: nn.b }, bowlerNow: bl ? { i: c.bowler, name: bl.name, b: c.bw[c.bowler].b, r: c.bw[c.bowler].r, w: c.bw[c.bowler].w, pace: !!bl.pace, spin: !!bl.spin } : null,
        thisOver: c.thisOver, field: c.field, freeHit: c.freeHit, powerplay: c.over < this.ppOvers, extras: c.extras.w + c.extras.nb, fow: c.fow.slice(-4).map(f => `${f.s}-${f.w}`),
        batters: c.batters.filter(b => b.b > 0 || b.out || b.i === c.striker || b.i === c.non).map(b => ({ i: b.i, name: c.batXI[b.i].name, r: b.r, b: b.b, f: b.f, s: b.s, out: b.out, on: b.i === c.striker ? 2 : b.i === c.non ? 1 : 0 })),
        bowlers: c.bw.filter(b => b.b > 0).map(b => ({ i: b.i, name: c.bowlXI[b.i].name, b: b.b, r: b.r, w: b.w })) });
      // the batter sees the length and line of the ball (not the pace variation); the bowling side knows everything it chose
      if (c.del && (this.phase === 'bat' || this.phase === 'reveal')) v.delivery = role === 'bowl' || this.phase === 'reveal' ? c.del : { length: c.del.length, line: c.del.line };
      v.committed = { bowl: !!c.del, bat: !!c.play };
      if (this.phase === 'bowler' && team === c.bowl) v.bowlerOptions = this.bowlerOptions();
      if (this.phase === 'reveal' || this.phase === 'done') v.reveal = this.last;
    }
    return v;
  }
}

// ---------------------------------------------------------------- the season, one match at a time (plain data, so it can be saved)
function newSeason(lineups, seed) {
  const ids = Object.keys(lineups), n = ids.length, S = { v: 4, manual: true, seed, ids, n, format: n === 2 ? 'series' : n === 3 ? 'final' : 'ipl', lineups, fixtures: [], matches: [], manualBalls: {}, games: Object.fromEntries(ids.map(i => [i, 0])),
    table: Object.fromEntries(ids.map(id => [id, { teamId: id, P: 0, W: 0, L: 0, T: 0, pts: 0, rf: 0, bf: 0, ra: 0, ba: 0, nrr: 0 }])), stage: 'league', leagueCount: 0, done: false, champion: null, runnerUp: null, playoffTeams: null, wa: 0, wb: 0 };
  if (n === 2) { addFx(S, ids[0], ids[1], 'Game 1', ids[0], null); return S; }
  const rng = mulberry(seed ^ 0x51ed270b), target = n === 3 ? 8 : n >= 8 ? 14 : 12, cyc = circle(ids), perCycle = cyc.length, rounds = [];
  const cycles = n % 2 ? Math.ceil(target / (n - 1)) : 0, totalRounds = n % 2 ? cycles * perCycle : Math.max(n - 1, target);
  for (let r = 0; r < totalRounds; r++) { const cycle = Math.floor(r / perCycle), flip = cycle % 2 === 1; rounds.push(cyc[r % perCycle].map(([a, b]) => (flip ? [b, a] : [a, b]))); }
  for (const round of rounds) for (const [x, y] of round) addFx(S, x, y, 'League', rng() < 0.5 ? x : y, null);
  S.leagueCount = S.fixtures.length; return S;
}
function addFx(S, a, b, stage, home, venue) { const V = T.VENUES || {}; const ven = venue || (home ? V[home] : null) || NEUTRAL; S.fixtures.push({ no: S.fixtures.length + 1, a, b, stage, home: home || null, venue: ven, status: 'pending', winner: null, sum: '' }); }
const standings = (S) => Object.values(S.table).map(r => ({ ...r, nrr: r.P ? +((r.rf / (r.bf / 6)) - (r.ra / (r.ba / 6))).toFixed(3) : 0 })).sort((x, y) => y.pts - x.pts || y.nrr - x.nrr);
function record(S, m) { const [t1, t2] = m.teams; for (const [t, inn, opp] of [[t1, m.innings[0], m.innings[1]], [t2, m.innings[1], m.innings[0]]]) { const row = S.table[t]; row.P++; row.rf += inn.total; row.bf += inn.allOut ? m.overs * 6 : inn.balls; row.ra += opp.total; row.ba += opp.allOut ? m.overs * 6 : opp.balls; if (m.result.winner === t) { row.W++; row.pts += 2; } else row.L++; } }
const nextFixture = (S) => S.fixtures.find(f => f.status === 'pending') || null;
function complete(S, fx, m, balls) {
  m.ab = [fx.a, fx.b]; m.g = [++S.games[fx.a], ++S.games[fx.b]]; m.venueF = fx.venue[1]; m.home = fx.home; if (balls) S.manualBalls[fx.no] = balls;
  S.matches.push(m); record(S, m); fx.status = 'done'; fx.winner = m.result.winner; fx.manual = !!m.manual;
  const [x, y] = m.innings; fx.sum = `${m.teams[0]} ${x.total}/${x.wkts} · ${m.teams[1]} ${y.total}/${y.wkts} - ${m.result.winner} won${m.result.margin === 'Super Over' ? ' (Super Over)' : ' by ' + m.result.margin}`;
  advance(S);
}
function advance(S) {
  const done = (stage) => S.fixtures.find(f => f.stage === stage && f.status === 'done'), has = (stage) => S.fixtures.some(f => f.stage === stage), win = (f) => f.winner, lose = (f) => (f.a === f.winner ? f.b : f.a);
  if (S.format === 'series') {
    const last = S.fixtures[S.fixtures.length - 1]; if (last.status !== 'done') return; if (last.winner === S.ids[0]) S.wa++; else S.wb++;
    if (S.wa < 4 && S.wb < 4) { const g = S.fixtures.length + 1; addFx(S, S.ids[0], S.ids[1], 'Game ' + g, g % 2 ? S.ids[0] : S.ids[1], null); return; }
    last.stage = 'Final'; S.matches[S.matches.length - 1].stage = 'Final'; S.leagueCount = S.matches.length; S.champion = S.wa === 4 ? S.ids[0] : S.ids[1]; S.runnerUp = S.wa === 4 ? S.ids[1] : S.ids[0]; S.playoffTeams = S.ids.slice(); S.done = true; return;
  }
  const leagueDone = S.fixtures.filter(f => f.stage === 'League').every(f => f.status === 'done');
  if (S.stage === 'league' && leagueDone) {
    const st = standings(S); S.stage = 'playoffs';
    if (S.format === 'final') { S.playoffTeams = [st[0].teamId, st[1].teamId]; addFx(S, st[0].teamId, st[1].teamId, 'Final', null, NEUTRAL); }
    else { S.playoffTeams = st.slice(0, 4).map(r => r.teamId); const t = S.playoffTeams; addFx(S, t[0], t[1], 'Qualifier 1', null, NEUTRAL); addFx(S, t[2], t[3], 'Eliminator', null, NEUTRAL); }
    return;
  }
  if (S.format === 'ipl' && S.stage === 'playoffs') {
    const q1 = done('Qualifier 1'), el = done('Eliminator'), q2 = done('Qualifier 2'), fin = done('Final');
    if (q1 && el && !has('Qualifier 2')) { addFx(S, lose(q1), win(el), 'Qualifier 2', null, ['Eden Gardens, Kolkata', 1.04]); return; }
    if (q1 && q2 && !has('Final')) { addFx(S, win(q1), win(q2), 'Final', null, NEUTRAL); return; }
    if (fin) { S.champion = fin.winner; S.runnerUp = lose(fin); S.done = true; }
  } else if (S.format === 'final') { const fin = done('Final'); if (fin) { S.champion = fin.winner; S.runnerUp = lose(fin); S.done = true; } }
}
function playAuto(S, fx) {
  const m = simulateMatch(S.lineups[fx.a], S.lineups[fx.b], S.seed * 1000 + fx.no, { no: fx.no, stage: fx.stage, home: fx.home, venue: fx.venue, gA: S.games[fx.a] + 1, gB: S.games[fx.b] + 1, ss: S.seed, bv: 2 }, true);
  delete m.balls; complete(S, fx, m, null); return m;
}
function newMatch(S, fx, now, overs) { return new ManualMatch({ overs, A0: S.lineups[fx.a], B0: S.lineups[fx.b], no: fx.no, stage: fx.stage, home: fx.home, venue: fx.venue, seed: S.seed * 1000 + fx.no + 77, gA: S.games[fx.a] + 1, gB: S.games[fx.b] + 1, ss: S.seed }, now); }
const tournamentOf = (S) => ({ seed: S.seed, lineups: S.lineups, v: 4, manual: true, teamIds: S.ids, format: S.format, leagueCount: S.leagueCount || S.matches.length, matches: S.matches, table: standings(S), champion: S.champion, runnerUp: S.runnerUp, playoffTeams: S.playoffTeams, manualBalls: S.manualBalls });
const seasonView = (S) => ({ format: S.format, stage: S.stage, done: S.done, table: standings(S), fixtures: S.fixtures.map(f => ({ no: f.no, a: f.a, b: f.b, stage: f.stage, status: f.status, winner: f.winner, sum: f.sum, manual: !!f.manual, venue: f.venue[0] })), played: S.matches.length, n: S.n });

module.exports = { ManualMatch, newSeason, nextFixture, playAuto, complete, newMatch, tournamentOf, seasonView, standings, LENGTHS, LINES, VARS, POWERS, SECTORS, SHOTS, PRESETS };
