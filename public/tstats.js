// Shared (browser + Node) season statistics: per-player aggregates, MVP points, IPL-style awards and records.
// Input = matches from lib/tournament.js (scorecards reference players by lineup index) + lineups.
(function (root) {
  function inningsPoints(inn) { // returns {'bat:i'|'bowl:i': pts}; 'bowl' side also holds fielding credit
    const pts = {}; const add = (k, v) => { pts[k] = (pts[k] || 0) + v; };
    for (const b of inn.batting) {
      const sr = b.b ? b.r / b.b * 100 : 0; let v = b.r + b.s * 1.5 + b.f * 0.5;
      if (b.b >= 8) v += (sr - 130) * 0.06 * Math.min(1, b.b / 25);
      if (b.r >= 50) v += 8; if (b.r >= 100) v += 14; if (b.r === 0 && b.out) v -= 3; add('bat:' + b.p, v);
    }
    for (const w of inn.bowling) {
      const ov = w.b / 6, econ = ov ? w.r / ov : 0; let v = w.w * 24 + w.d * 0.8 + w.m * 6 + (ov >= 2 ? (8.5 - econ) * 2.2 * ov / 4 : 0);
      if (w.w >= 3) v += 8; if (w.w >= 5) v += 16; add('bowl:' + w.p, v);
    }
    for (const b of inn.batting) {
      if (b.out === 'c' && b.fld != null) add('bowl:' + b.fld, 9); if (b.out === 'st' && b.fld != null) add('bowl:' + b.fld, 11); if (b.out === 'ro' && b.fld != null) add('bowl:' + b.fld, 9);
    }
    return pts;
  }

  // Form: a smooth, repeatable up/down swing per player over his team's games (same on server and client). Returns about -0.06..+0.06.
  function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  function form(pid, g) { const a = hash(pid) * 6.283, b = hash(pid + 'x') * 6.283; return +(0.04 * Math.sin(g * 0.55 + a) + 0.025 * Math.sin(g * 1.35 + b)).toFixed(4); }
  function aggregate(matches, lineups) {
    const P = {}, T = {};
    let CUR = null; const get = (team, i) => { const pl = (CUR && CUR.xis && CUR.xis[team] ? CUR.xis[team] : lineups[team].xi)[i]; const k = pl.pid; if (!P[k]) P[k] = { pid: k, name: pl.name, team, role: pl.role, capped: pl.capped, support: !!pl.support, cc: pl.cc, m: 0, inns: 0, runs: 0, balls: 0, f: 0, s: 0, no: 0, hs: 0, hsNo: false, h50: 0, h100: 0, ducks: 0, fast50: null, bBalls: 0, bRuns: 0, wk: 0, bestW: 0, bestR: 999, d: 0, w3: 0, w5: 0, mdn: 0, ct: 0, st: 0, ro: 0, mvp: 0, potm: 0 }; return P[k]; };
    const team = (id) => T[id] || (T[id] = { teamId: id, extrasConceded: 0, s6: 0, s4: 0, hi: 0, lo: 999, bigWin: null });
    for (const m of matches) {
      CUR = m; const seen = new Set();
      m.innings.forEach((inn, k) => {
        const batTeam = inn.team, bowlTeam = m.teams.find(x => x !== inn.team);
        const bt = team(batTeam), wt = team(bowlTeam); bt.hi = Math.max(bt.hi, inn.total); if (inn.allOut) bt.lo = Math.min(bt.lo, inn.total); wt.extrasConceded += inn.extrasTotal;
        for (const b of inn.batting) {
          const p = get(batTeam, b.p); seen.add(p.pid); p.inns++; p.runs += b.r; p.balls += b.b; p.f += b.f; p.s += b.s; bt.s6 += b.s; bt.s4 += b.f;
          if (!b.out) p.no++; if (b.r > p.hs || (b.r === p.hs && !b.out && !p.hsNo)) { p.hs = b.r; p.hsNo = !b.out; }
          if (b.r >= 100) p.h100++; else if (b.r >= 50) p.h50++; if (b.r === 0 && b.out) p.ducks++;
          if (b.r >= 50 && (p.fast50 === null || b.b < p.fast50)) { /* balls to reach 50 approximated by innings balls scaled */ p.fast50 = Math.round(b.b * 50 / b.r); }
          if (b.out === 'c' && b.fld != null) get(bowlTeam, b.fld).ct++; if (b.out === 'st' && b.fld != null) get(bowlTeam, b.fld).st++; if (b.out === 'ro' && b.fld != null) get(bowlTeam, b.fld).ro++;
        }
        for (const w of inn.bowling) {
          const p = get(bowlTeam, w.p); seen.add(p.pid); p.bBalls += w.b; p.bRuns += w.r; p.wk += w.w; p.d += w.d; p.mdn += w.m; if (w.w >= 3) p.w3++; if (w.w >= 5) p.w5++;
          if (w.w > p.bestW || (w.w === p.bestW && w.r < p.bestR)) { p.bestW = w.w; p.bestR = w.r; }
        }
        const pts = inningsPoints(inn);
        for (const key in pts) { const [side, i] = key.split(':'); const tm = side === 'bat' ? batTeam : bowlTeam; get(tm, +i).mvp += pts[key]; }
      });
      const f = get(m.potm.team, m.potm.i); f.potm++;
      for (const pid of seen) P[pid].m++;
      // fielders who did not bat/bowl still played: count their match
      const winner = m.result.winner; const a = m.innings[0], b = m.innings[1];
      if (!m.result.tie) { const w = winner === a.team ? a : b, l = winner === a.team ? b : a; const byRuns = w === a ? a.total - b.total : null; const t = team(winner); const mag = byRuns !== null ? byRuns : (120 - b.balls) * 2 + (10 - b.wkts) * 5; if (!t.bigWin || mag > t.bigWin.mag) t.bigWin = { mag, no: m.no, text: m.result.margin, vs: l.team }; }
    }
    // everyone who was in a match XI counts a match even without a bat/bowl entry
    for (const m of matches) for (const tId of m.teams) { CUR = m; (m.xis && m.xis[tId] ? m.xis[tId] : lineups[tId].xi).forEach((pl, i) => { const p = get(tId, i); if (!p._mm) p._mm = new Set(); p._mm.add(m.no); }); }
    for (const k in P) { P[k].m = P[k]._mm ? P[k]._mm.size : P[k].m; delete P[k]._mm; }
    for (const k in P) { const p = P[k]; const outs = p.inns - p.no; p.avg = outs ? +(p.runs / outs).toFixed(2) : (p.runs ? p.runs : 0); p.sr = p.balls ? +(p.runs / p.balls * 100).toFixed(2) : 0; p.econ = p.bBalls ? +(p.bRuns / (p.bBalls / 6)).toFixed(2) : 0; p.bavg = p.wk ? +(p.bRuns / p.wk).toFixed(2) : 0; p.bsr = p.wk ? +(p.bBalls / p.wk).toFixed(1) : 0; p.mvp = +p.mvp.toFixed(1); p.ov = `${Math.floor(p.bBalls / 6)}.${p.bBalls % 6}`; }
    return { players: P, teams: T };
  }

  const top = (arr, f, n = 10, dir = -1) => arr.slice().sort((a, b) => dir * (f(a) - f(b))).slice(0, n);
  function awards(agg, matches, lineups) {
    const L = Object.values(agg.players); if (!L.length) return {};
    const A = {};
    const by = (list, f, dir = -1) => list.length ? list.slice().sort((a, b) => dir * (f(a) - f(b)))[0] : null;
    A.orange = by(L.filter(p => p.runs > 0), p => p.runs * 1000 + p.sr / 10);
    A.purple = by(L.filter(p => p.wk > 0), p => p.wk * 1000 - p.econ);
    A.mvp = by(L, p => p.mvp);
    A.emerging = by(L.filter(p => !p.capped && p.m >= 3), p => p.mvp);
    A.superStriker = by(L.filter(p => p.balls >= 60), p => p.sr);
    A.sixes = by(L.filter(p => p.s > 0), p => p.s * 1000 + p.runs);
    A.fours = by(L.filter(p => p.f > 0), p => p.f * 1000 + p.runs);
    A.fastest50 = by(L.filter(p => p.fast50 !== null), p => p.fast50, 1);
    A.highScore = by(L.filter(p => p.hs > 0), p => p.hs);
    A.bestBowling = by(L.filter(p => p.bestW > 0), p => p.bestW * 1000 - p.bestR);
    A.economy = by(L.filter(p => p.bBalls >= 48), p => p.econ, 1);
    A.catches = by(L.filter(p => p.ct + p.st > 0), p => p.ct + p.st);
    const fin = matches.find(m => m.stage === 'Final'); if (fin) A.finalPotm = fin.potm;
    // Team of the tournament
    const pool = L.filter(p => p.m >= 3).sort((a, b) => b.mvp - a.mvp), pick = [], has = (p) => pick.some(x => x.pid === p.pid);
    const take = (pred, n) => { for (const p of pool) { if (n <= 0) break; if (!has(p) && pred(p)) { pick.push(p); n--; } } };
    take(p => p.role === 'WK', 1); take(p => p.role === 'BAT', 3); take(p => p.role === 'AR', 2); take(p => p.role === 'BOWL', 4); take(() => true, 11 - pick.length);
    A.teamOfTournament = pick.slice(0, 11);
    const teams = Object.values(agg.teams);
    A.fairPlay = teams.length ? by(teams, t => t.extrasConceded, 1) : null;
    A.highestTotal = matches.flatMap(m => m.innings.map(i => ({ team: i.team, total: i.total, wkts: i.wkts, no: m.no }))).sort((a, b) => b.total - a.total)[0];
    A.lowestTotal = matches.flatMap(m => m.innings.filter(i => i.allOut).map(i => ({ team: i.team, total: i.total, no: m.no }))).sort((a, b) => a.total - b.total)[0];
    A.closest = matches.filter(m => !m.result.tie).map(m => { const a = m.innings[0], b = m.innings[1]; const d = b.total > a.total ? ((m.overs || 20) * 6 - b.balls) : (a.total - b.total) * 6; return { no: m.no, text: m.result.margin, winner: m.result.winner, d }; }).sort((x, y) => x.d - y.d)[0];
    A.biggestWin = matches.filter(m => m.innings[0].total > m.innings[1].total).map(m => ({ no: m.no, winner: m.result.winner, runs: m.innings[0].total - m.innings[1].total })).sort((a, b) => b.runs - a.runs)[0];
    return A;
  }
  const API = { inningsPoints, aggregate, awards, top, form, hash };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.TStats = API;
})(typeof window !== 'undefined' ? window : globalThis);
