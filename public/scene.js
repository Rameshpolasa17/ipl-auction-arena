// The cricket ground for hand-played matches, seen from behind the batter like a cricket video game: the pitch runs away from you in perspective,
// your batter stands beside the stumps, the bowler runs in from the far end, the crowd fills the stands. The bowler aims by touching the pitch,
// the batter swipes anywhere on the screen. A small radar shows the whole field (fielders behind the batter are only visible there).
// Original artwork: simple cartoon players in the real team colours.
const Scene = {
  VW: 420, VH: 470, HZ: 188, F: 190, CAM: 3.2, CH: 2.6, R: { x: 150, y: 150 }, BAT: { x: 175, y: 318 },
  ANG: [157.5, 112.5, 67.5, 22.5, 337.5, 292.5, 247.5, 202.5],
  ROWS: { yorker: [314, 342], full: [282, 314], good: [250, 282], short: [218, 250] }, COLF: { leg: [0, 0.32], stump: [0.32, 0.56], off: [0.56, 0.8], wide: [0.8, 1.05] },
  P(X, Z, h = 0) { const d = Z + this.CAM, s = this.F / d; return { x: 210 + X * s, y: this.HZ + (this.CH - h) * s, s }; },
  sAt(y) { return (y - this.HZ) / this.CH; },
  edge(y, f) { const s = this.sAt(y); return 210 - 1.52 * s + 3.04 * s * f; }, // x at fraction f across the pitch at screen row y
  land(d) { const [y0, y1] = this.ROWS[d.length], [f0, f1] = this.COLF[d.line], y = (y0 + y1) / 2; return { x: this.edge(y, (f0 + f1) / 2), y }; },
  fpos(sector, ring, k, n) { const a = (this.ANG[sector] + (k - (n - 1) / 2) * 9) * Math.PI / 180, r = ring === 'deep' ? 62 : 28, X = r * Math.sin(a), Z = 10 + r * Math.cos(a); return { X, Z }; },
  person(x, y, s, jersey, trim, o = {}) {
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s.toFixed(3)})"${o.id ? ` id="${o.id}"` : ''}><ellipse cx="0" cy="1" rx="8" ry="2.6" fill="#0006"/><rect x="-4.6" y="-9" width="3.6" height="10" rx="1.4" fill="${o.pants || '#f3f3f3'}"/><rect x="1" y="-9" width="3.6" height="10" rx="1.4" fill="${o.pants || '#f3f3f3'}"/>
      <rect x="-6" y="-21" width="12" height="13" rx="4" fill="${jersey}" stroke="${trim}" stroke-width="1"/><rect x="-9" y="-20" width="3.5" height="10" rx="1.6" fill="${jersey}"/><rect x="5.5" y="-20" width="3.5" height="10" rx="1.6" fill="${jersey}"/>
      <circle cx="0" cy="-26" r="4.6" fill="#c68a5a"/><path d="M-5 -27 A5 5 0 0 1 5 -27 Z" fill="${trim}"/>${o.hi ? '<circle cx="0" cy="-12" r="14" fill="none" stroke="#ffd75e" stroke-width="2"/>' : ''}</g>`;
  },
  batter(x, y, k, jersey, trim) { // seen from behind, in a batting stance, with helmet, pads and bat
    return `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="0" cy="2" rx="20" ry="5" fill="#0007"/>
      <rect x="-13" y="-30" width="9" height="32" rx="3.5" fill="#f5f5f5" stroke="#bbb"/><rect x="4" y="-30" width="9" height="32" rx="3.5" fill="#f5f5f5" stroke="#bbb"/><rect x="-11" y="-38" width="22" height="12" rx="4" fill="#ddd"/>
      <rect x="-16" y="-68" width="32" height="34" rx="10" fill="${jersey}" stroke="${trim}" stroke-width="2"/><rect x="-23" y="-64" width="9" height="24" rx="4.5" fill="${jersey}"/><rect x="14" y="-64" width="9" height="24" rx="4.5" fill="${jersey}"/>
      <circle cx="0" cy="-78" r="11" fill="#c68a5a"/><path d="M-12 -79 A12 12 0 0 1 12 -79 L12 -73 L-12 -73 Z" fill="${trim}" stroke="#0005"/><rect x="-12" y="-75" width="24" height="3" fill="#0004"/>
      <g transform="translate(20 -44)"><g class="sbat"><rect x="-2.4" y="-8" width="4.8" height="18" rx="2" fill="#7a5230"/><rect x="-6.5" y="8" width="13" height="44" rx="3.5" fill="#e8c88a" stroke="#a6803e"/></g></g></g>`;
  },
  // the scene. o: { field, delivery (red dot where the ball pitched), pick (bowler aims), sel, batterName, bowlerName, hiDir }
  html(M, o = {}) {
    const bt = TM[M.bat || M.teams[0]], wt = TM[M.bowl || M.teams[1]], f = o.field || M.field || { inner: [0, 0, 0, 0, 0, 0, 0, 0], deep: [0, 0, 0, 0, 0, 0, 0, 0] }, HZ = this.HZ, P = (X, Z, h) => this.P(X, Z, h); let s = '';
    s += `<svg id="scene" viewBox="0 0 ${this.VW} ${this.VH}" class="scene-svg"><defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#160f3d"/><stop offset=".6" stop-color="#3b1f6b"/><stop offset="1" stop-color="#1d6a8a"/></linearGradient>
      <linearGradient id="gr2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f9a4a"/><stop offset="1" stop-color="#1d7c36"/></linearGradient><linearGradient id="pt2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cdb483"/><stop offset="1" stop-color="#e2cc9a"/></linearGradient><radialGradient id="fl"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>`;
    s += `<rect width="${this.VW}" height="${HZ}" fill="url(#sky)"/>`;
    for (const x of [40, 150, 270, 380]) s += `<rect x="${x - 2}" y="70" width="4" height="60" fill="#56607a"/><rect x="${x - 22}" y="56" width="44" height="16" rx="3" fill="#2b3350"/><circle cx="${x}" cy="64" r="34" fill="url(#fl)"/>${[-15, -5, 5, 15].map(d => `<circle cx="${x + d}" cy="64" r="3" fill="#fff"/>`).join('')}`;
    // the stands: tiers of crowd, a roof, and advertising boards along the boundary
    s += `<path d="M0 ${HZ - 104} L${this.VW} ${HZ - 104} L${this.VW} ${HZ - 20} L0 ${HZ - 20} Z" fill="#231a4d"/><path d="M0 ${HZ - 104} Q210 ${HZ - 130} 420 ${HZ - 104} L420 ${HZ - 96} Q210 ${HZ - 122} 0 ${HZ - 96} Z" fill="#8a94b8"/>`;
    for (let r = 0; r < 5; r++) for (let i = 0; i < 46; i++) { const x = 4 + i * 9.1 + (r % 2) * 4, y = HZ - 92 + r * 14 + ((i * 7 + r * 3) % 3); s += `<circle cx="${x.toFixed(1)}" cy="${y}" r="3.2" fill="${['#ff5d73', '#f5c542', '#4da3ff', '#fff', '#2ecc71', '#b57bff', '#ff9a3c'][(i * 5 + r * 3) % 7]}" opacity=".85"/>`; }
    s += `<rect x="0" y="${HZ - 22}" width="${this.VW}" height="20" fill="#0d1226"/>${Array.from({ length: 10 }, (_, i) => `<rect x="${i * 42 + 2}" y="${HZ - 20}" width="38" height="16" rx="2" fill="${[bt.primary, wt.primary, '#f5c542', '#2ecc71'][i % 4]}"/><text x="${i * 42 + 21}" y="${HZ - 9}" font-size="7" font-weight="800" fill="#fff" text-anchor="middle">${['IPL', bt.id, 'ARENA', wt.id][i % 4]}</text>`).join('')}`;
    // grass with mowing stripes that widen towards you
    s += `<rect x="0" y="${HZ - 2}" width="${this.VW}" height="${this.VH - HZ + 2}" fill="url(#gr2)"/>`;
    for (let z = 70, i = 0; z > -4; z -= 7, i++) { const a = P(0, z), b = P(0, z - 7); if (i % 2 === 0 && a.y > b.y) s += `<rect x="0" y="${b.y.toFixed(1)}" width="${this.VW}" height="${(a.y - b.y).toFixed(1)}" fill="#ffffff12"/>`; }
    // pitch
    const pl = P(-1.52, -1.4), pr = P(1.52, -1.4), tl = P(-1.52, 21.4), tr = P(1.52, 21.4);
    s += `<polygon points="${pl.x.toFixed(1)},${pl.y.toFixed(1)} ${pr.x.toFixed(1)},${pr.y.toFixed(1)} ${tr.x.toFixed(1)},${tr.y.toFixed(1)} ${tl.x.toFixed(1)},${tl.y.toFixed(1)}" fill="url(#pt2)" stroke="#b39a62" stroke-width="1"/>`;
    const line = (Z, w, wd) => { const a = P(-w, Z), b = P(w, Z); return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="#fff" stroke-width="${wd}"/>`; };
    s += line(1.22, 1.52, 2.4) + line(20.1 - 1.22, 1.52, 1.2) + line(20.1, 1.52, 1) + [-1.32, 1.32].map(x => { const a = P(x, 1.22), b = P(x, 21.4); return `<line x1="${a.x.toFixed(1)}" y1="${a.y.toFixed(1)}" x2="${b.x.toFixed(1)}" y2="${b.y.toFixed(1)}" stroke="#ffffff99" stroke-width="1"/>`; }).join('');
    const stumps = (Z, cls) => { const b = P(0, Z), k = b.s; let t = ''; for (const dx of [-0.11, 0, 0.11]) { const p = P(dx, Z); t += `<rect class="${cls}" x="${(p.x - 0.018 * k).toFixed(1)}" y="${(p.y - 0.71 * k).toFixed(1)}" width="${(0.036 * k).toFixed(1)}" height="${(0.71 * k).toFixed(1)}" fill="#f3ead0" stroke="#7a6a3a" stroke-width=".4"/>`; } return t + `<rect x="${(b.x - 0.13 * k).toFixed(1)}" y="${(b.y - 0.735 * k).toFixed(1)}" width="${(0.26 * k).toFixed(1)}" height="${(0.025 * k + 0.6).toFixed(1)}" fill="#c0392b"/>`; };
    s += stumps(20.1, 'fstump');
    // the bowler's end: umpire, bowler, far fielders
    const um = P(1.7, 21.6); s += this.person(um.x, um.y, 0.058 * um.s, '#f1f1f1', '#888'); const bo = P(0.3, 20.7); s += this.person(bo.x, bo.y, 0.058 * bo.s * 1.05, wt.primary, wt.secondary, { id: 'sbowler' });
    const F = []; for (let i = 0; i < 8; i++) for (const [arr, ring] of [[f.inner, 'inner'], [f.deep, 'deep']]) for (let k = 0; k < arr[i]; k++) { const w = this.fpos(i, ring, k, arr[i]); if (w.Z < 1.5) continue; const p = P(w.X, w.Z); F.push({ x: Math.max(16, Math.min(this.VW - 16, p.x)), y: p.y, s: p.s, i }); }
    F.sort((a, b) => a.y - b.y).forEach(p => { s += this.person(p.x, p.y, Math.max(0.3, Math.min(1.5, 0.058 * p.s)), wt.primary, wt.secondary, { hi: o.hiDir === p.i }); });
    if (o.delivery || (o.sel && o.sel.length)) { const L = this.land(o.delivery || o.sel), big = Math.max(3, this.sAt(L.y) * 0.1); s += `<circle cx="${L.x.toFixed(1)}" cy="${L.y.toFixed(1)}" r="${big.toFixed(1)}" fill="#e3242b" stroke="#fff" stroke-width="1.6" pointer-events="none">${o.delivery ? `<animate attributeName="r" values="${big};${big * 1.6};${big}" dur="1s" repeatCount="indefinite"/>` : ''}</circle>`; }
    if (o.pick) for (const [l, [y0, y1]] of Object.entries(this.ROWS)) for (const [n, [f0, f1]] of Object.entries(this.COLF)) { const on = o.sel && o.sel.length === l && o.sel.line === n; s += `<polygon data-cell="${l}:${n}" class="scell ${on ? 'on' : ''}" points="${this.edge(y0, f0).toFixed(1)},${y0} ${this.edge(y0, f1).toFixed(1)},${y0} ${this.edge(y1, f1).toFixed(1)},${y1} ${this.edge(y1, f0).toFixed(1)},${y1}"/>`; }
    if (o.pick) s += `<g pointer-events="none" font-size="8" fill="#fff" font-weight="800" text-anchor="end" stroke="#0008" stroke-width="2" paint-order="stroke"><text x="${this.edge(328, 0) - 4}" y="331">YORKER</text><text x="${this.edge(298, 0) - 4}" y="301">FULL</text><text x="${this.edge(266, 0) - 4}" y="269">GOOD</text><text x="${this.edge(234, 0) - 4}" y="237">SHORT</text></g>`;
    // the batter's end: stumps beside the batter (the batter stands on the leg side, so on the left)
    s += stumps(0, 'nstump'); const bp = P(-0.85, 0); s += this.batter(bp.x.toFixed(1), (bp.y + 2).toFixed(1), (1.85 * bp.s / 88).toFixed(3), bt.primary, bt.secondary);
    s += `<g id="sballg" style="display:none"><ellipse id="sbsh" rx="4" ry="1.6" fill="#0008"/><circle id="sball" r="4" fill="#fff" stroke="#c0392b" stroke-width="1.2"/></g><line class="sw-line" stroke-width="6" stroke-linecap="round" style="display:none"/></svg>`;
    return s;
  },
  sectorOf(dx, dy) { let a = Math.atan2(dx, -dy) * 180 / Math.PI; if (a < 0) a += 360; let best = 0, bd = 999; this.ANG.forEach((c, i) => { let d = Math.abs(a - c); d = Math.min(d, 360 - d); if (d < bd) { bd = d; best = i; } }); return best; },
  // one ball, in order: the bowler runs in, the ball pitches, the bat swings, the ball flies away (or the stumps fly)
  play(M) {
    const svg = $('#scene'); if (!svg || !M.last) return; const key = M.last.over + ':' + M.last.ball + ':' + M.last.runs + ':' + M.last.wkts + ':' + M.k; if (svg._played === key) return; svg._played = key;
    const r = M.last, ball = svg.querySelector('#sball'), sh = svg.querySelector('#sbsh'), g = svg.querySelector('#sballg'), bat = svg.querySelector('.sbat'), bowler = svg.querySelector('#sbowler'), stumps = [...svg.querySelectorAll('.nstump')]; if (!ball) return;
    const k = r.k, L = this.land(r.del), rel = this.P(0.35, 19.4, 2.0), c = { x: this.BAT.x + 30, y: this.BAT.y - 8 }, th = this.ANG[r.play.dir] * Math.PI / 180, txt = r.txt || '';
    const air = k === '6' || (r.play.power === 'power' && ['loft', 'pull', 'sweep'].includes(r.play.shot)) || (k === 'W' && /\bc\b/.test(txt) && !/bowled|lbw/i.test(txt));
    const rr = ({ 0: 0.1, 1: 0.32, 2: 0.5, 3: 0.66, 4: 0.95, 6: 1.25 })[k] !== undefined ? ({ 0: 0.1, 1: 0.32, 2: 0.5, 3: 0.66, 4: 0.95, 6: 1.25 })[k] : 0.5, isB = k === 'W' && /bowled/i.test(txt), isL = k === 'W' && /lbw/i.test(txt);
    let dest = { x: c.x + Math.sin(th) * 330 * rr, y: c.y - Math.cos(th) * 250 * rr }, peak = k === '6' ? 120 : air ? 70 : 0;
    if (k === 'wd' || k === 'nb') { dest = { x: 210 + (k === 'wd' ? 70 : 0), y: 470 }; peak = 0; } if (isB) dest = { x: 210, y: 330 }; if (isL) dest = { x: c.x - 20, y: c.y + 20 };
    const bowlerHome = bowler ? bowler.getAttribute('transform') : '', run0 = this.P(0.3, 27), run1 = this.P(0.3, 20.7), T0 = 650, T1 = 450, T2 = 140, T3 = 1000, ease = (u) => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    g.style.display = 'none'; const start = performance.now(); let swung = false, popped = false; const radius = (y, sc = 1) => Math.max(2.4, this.sAt(y) * 0.075) * sc;
    const place = (x, y, h, sc) => { ball.setAttribute('cx', x); ball.setAttribute('cy', y - h); ball.setAttribute('r', radius(y, sc)); sh.setAttribute('cx', x); sh.setAttribute('cy', y + 1); sh.setAttribute('rx', radius(y, sc)); };
    const frame = (now) => {
      const t = now - start; if (!document.body.contains(svg)) return;
      if (t < T0) { const u = t / T0; if (bowler) { const x = run0.x + (run1.x - run0.x) * u, y = run0.y + (run1.y - run0.y) * u, sc = 0.058 * (run0.s + (run1.s - run0.s) * u) * 1.05; bowler.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${sc.toFixed(3)})`); } }
      else if (t < T0 + T1) { g.style.display = ''; const u = (t - T0) / T1, x = rel.x + (L.x - rel.x) * u, y = rel.y + (L.y - rel.y) * u; place(x, y, Math.sin(u * Math.PI) * 10 + (1 - u) * 6, 1); }
      else if (t < T0 + T1 + T2) { const u = (t - T0 - T1) / T2, x = L.x + (c.x - L.x) * u, y = L.y + (c.y - L.y) * u; place(x, y, Math.sin(u * Math.PI) * 14, 1.2); if (!swung && u > 0.5 && bat) { swung = true; const dir = Math.sin(th) >= 0 ? 1 : -1; bat.animate([{ transform: 'rotate(-40deg)' }, { transform: `rotate(${dir * 100}deg)` }], { duration: 240, fill: 'forwards', easing: 'ease-out' }); } }
      else if (t < T0 + T1 + T2 + T3) {
        const u = (t - T0 - T1 - T2) / T3, e = ease(u); let x = c.x + (dest.x - c.x) * e, y = c.y + (dest.y - c.y) * e, h = peak ? Math.sin(u * Math.PI) * peak : 0;
        if (isB) { x = L.x + (dest.x - L.x) * u; y = L.y + (dest.y - L.y) * u; h = 0; if (!popped && u > 0.75) { popped = true; stumps.forEach((s2, i) => s2.animate([{ transform: 'rotate(0)' }, { transform: `rotate(${(i - 1) * 55 + 25}deg) translateY(-14px)` }], { duration: 420, fill: 'forwards', easing: 'ease-out' })); } }
        place(x, y, h, k === '6' ? 1 + u * 0.3 : 1); if (x < -30 || x > 450) g.style.display = 'none';
      } else { if (k !== '4' && k !== '6') g.style.display = 'none'; if (bowler && bowlerHome) bowler.setAttribute('transform', bowlerHome); return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const label = ({ W: 'OUT!', 6: 'SIX!', 4: 'FOUR!' })[k] || (k === 'wd' ? 'WIDE' : k === 'nb' ? 'NO BALL' : null);
    if (label) { const pop = document.createElement('div'); pop.className = 'scene-pop p-' + k; pop.textContent = label; svg.parentElement.appendChild(pop); setTimeout(() => pop.remove(), 1700); }
  },
};
