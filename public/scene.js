// The cricket ground for hand-played matches: stadium, pitch with stumps, batter, bowler, keeper, umpire and fielders in their team colours,
// the ball flying to the pitch and away from the bat. Drawn as SVG; the pitch itself is the bowler's target and the ground is the batter's swipe area.
const Scene = {
  VW: 420, VH: 470, C: { x: 210, y: 236 }, R: { x: 198, y: 212 }, BAT: { x: 210, y: 336 }, BOWL: { x: 210, y: 158 }, KEEP: { x: 210, y: 386 },
  ANG: [157.5, 112.5, 67.5, 22.5, 337.5, 292.5, 247.5, 202.5],
  LEN_Y: { yorker: 326, full: 298, good: 262, short: 214 }, LINE_X: { wide: 258, off: 234, stump: 210, leg: 186 },
  ROWS: { yorker: [312, 346], full: [280, 312], good: [238, 280], short: [170, 238] }, COLS: { leg: [174, 198], stump: [198, 222], off: [222, 246], wide: [246, 274] },
  fpos(sector, ring, k, n) { const a = this.ANG[sector] + (k - (n - 1) / 2) * 13, t = a * Math.PI / 180, rr = ring === 'deep' ? 0.9 : 0.5; return { x: this.C.x + Math.sin(t) * this.R.x * rr, y: this.C.y - Math.cos(t) * this.R.y * rr }; },
  land(d) { return { x: this.LINE_X[d.line], y: this.LEN_Y[d.length] }; },
  person(x, y, s, jersey, trim, o = {}) { // a small fielder: shadow, legs, shirt, head, (cap)
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${s})"${o.id ? ` id="${o.id}"` : ''}><ellipse cx="0" cy="1" rx="7" ry="2.4" fill="#0006"/><rect x="-4.6" y="-9" width="3.6" height="10" rx="1.4" fill="${o.pants || '#f3f3f3'}"/><rect x="1" y="-9" width="3.6" height="10" rx="1.4" fill="${o.pants || '#f3f3f3'}"/>
      <rect x="-6" y="-21" width="12" height="13" rx="4" fill="${jersey}" stroke="${trim}" stroke-width="1"/><rect x="-9" y="-20" width="3.5" height="10" rx="1.6" fill="${jersey}"/><rect x="5.5" y="-20" width="3.5" height="10" rx="1.6" fill="${jersey}"/>
      <circle cx="0" cy="-26" r="4.6" fill="#c68a5a"/><path d="M-5 -27 A5 5 0 0 1 5 -27 Z" fill="${trim}"/>${o.hi ? '<circle cx="0" cy="-12" r="13" fill="none" stroke="#ffd75e" stroke-width="1.6"/>' : ''}</g>`;
  },
  batter(x, y, jersey, trim) { // seen from behind, big, with pads, helmet and the bat
    return `<g transform="translate(${x} ${y})"><ellipse cx="0" cy="2" rx="17" ry="5" fill="#0007"/>
      <rect x="-11" y="-22" width="8" height="24" rx="3" fill="#f5f5f5" stroke="#bbb"/><rect x="3" y="-22" width="8" height="24" rx="3" fill="#f5f5f5" stroke="#bbb"/><rect x="-9" y="-30" width="18" height="10" rx="3" fill="#eee"/>
      <rect x="-14" y="-58" width="28" height="32" rx="9" fill="${jersey}" stroke="${trim}" stroke-width="2"/><rect x="-20" y="-55" width="8" height="20" rx="4" fill="${jersey}"/><rect x="12" y="-55" width="8" height="20" rx="4" fill="${jersey}"/>
      <circle cx="0" cy="-67" r="10" fill="#c68a5a"/><path d="M-11 -68 A11 11 0 0 1 11 -68 L11 -63 L-11 -63 Z" fill="${trim}" stroke="#0005"/><rect x="-11" y="-64" width="22" height="3" fill="#0004"/>
      <g transform="translate(17 -38)"><g class="sbat"><rect x="-2.2" y="-6" width="4.4" height="16" rx="2" fill="#7a5230"/><rect x="-6" y="8" width="12" height="38" rx="3" fill="#e8c88a" stroke="#a6803e"/></g></g></g>`;
  },
  // the whole scene. o: { field (fielders), delivery (ball landing marker), pick (bowler aims: clickable cells), sel ({length,line}), names }
  html(M, o = {}) {
    const bt = TM[M.bat || M.teams[0]], wt = TM[M.bowl || M.teams[1]], f = o.field || M.field || { inner: [0, 0, 0, 0, 0, 0, 0, 0], deep: [0, 0, 0, 0, 0, 0, 0, 0] }, C = this.C, R = this.R; let s = '';
    s += `<svg id="scene" viewBox="0 0 ${this.VW} ${this.VH}" class="scene-svg"><defs><radialGradient id="gr" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#2f9e4f"/><stop offset="1" stop-color="#1b6b35"/></radialGradient><linearGradient id="pt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9b07a"/><stop offset="1" stop-color="#dcc590"/></linearGradient><clipPath id="gc"><ellipse cx="${C.x}" cy="${C.y}" rx="${R.x}" ry="${R.y}"/></clipPath><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1330"/><stop offset="1" stop-color="#1a2a55"/></linearGradient></defs>`;
    s += `<rect width="${this.VW}" height="${this.VH}" fill="url(#sky)"/>`;
    // crowd in the stands around the ground
    for (let i = 0; i < 190; i++) { const t = i / 190 * 6.2832, rr = 1.08 + ((i * 37) % 9) / 70, x = C.x + Math.cos(t) * R.x * rr, y = C.y + Math.sin(t) * R.y * rr; s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${['#ff5d73', '#f5c542', '#4da3ff', '#fff', '#2ecc71', '#b57bff'][(i * 7) % 6]}" opacity=".75"/>`; }
    s += `<ellipse cx="${C.x}" cy="${C.y}" rx="${R.x + 6}" ry="${R.y + 6}" fill="#263a6b"/><ellipse cx="${C.x}" cy="${C.y}" rx="${R.x}" ry="${R.y}" fill="url(#gr)" stroke="#fff" stroke-width="3"/>`;
    s += `<g clip-path="url(#gc)">${Array.from({ length: 8 }, (_, i) => `<rect x="${i * 53}" y="0" width="26" height="${this.VH}" fill="#ffffff0d"/>`).join('')}</g>`;
    s += `<ellipse cx="${C.x}" cy="${C.y}" rx="${R.x * 0.56}" ry="${R.y * 0.56}" fill="none" stroke="#ffffff99" stroke-width="1.6" stroke-dasharray="5 5"/>`;
    // pitch: a strip narrowing towards the bowler, with creases
    s += `<polygon points="${C.x - 42},170 ${C.x + 42},170 ${C.x + 58},352 ${C.x - 58},352" fill="url(#pt)" stroke="#b39a62"/><line x1="${C.x - 52}" y1="334" x2="${C.x + 52}" y2="334" stroke="#fff" stroke-width="2"/><line x1="${C.x - 42}" y1="182" x2="${C.x + 42}" y2="182" stroke="#fff" stroke-width="1.6"/>`;
    const stumps = (y, k) => [-7, 0, 7].map(dx => `<rect x="${C.x + dx * k - 1.2}" y="${y - 20 * k}" width="2.4" height="${20 * k}" fill="#f3ead0" stroke="#7a6a3a" stroke-width=".4" class="stump"/>`).join('') + `<rect x="${C.x - 8 * k}" y="${y - 21 * k}" width="${16 * k}" height="1.8" fill="#c0392b"/>`;
    s += stumps(352, 1.3) + stumps(170, 0.95);
    if (o.pick) { for (const [l, [y0, y1]] of Object.entries(this.ROWS)) for (const [n, [x0, x1]] of Object.entries(this.COLS)) { const on = o.sel && o.sel.length === l && o.sel.line === n; s += `<rect data-cell="${l}:${n}" class="scell ${on ? 'on' : ''}" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" rx="3"/>`; } s += `<g class="slabels" pointer-events="none" font-size="8" fill="#fff" text-anchor="middle"><text x="${C.x - 70}" y="329">YORKER</text><text x="${C.x - 70}" y="300">FULL</text><text x="${C.x - 70}" y="262">GOOD</text><text x="${C.x - 70}" y="208">SHORT</text><text x="186" y="366">LEG</text><text x="210" y="366">STUMPS</text><text x="234" y="366">OFF</text><text x="260" y="366">WIDE</text></g>`; }
    if (o.delivery) { const L = this.land(o.delivery); s += `<circle cx="${L.x}" cy="${L.y}" r="5.5" fill="#e3242b" stroke="#fff" stroke-width="1.6"><animate attributeName="r" values="5.5;8;5.5" dur="1s" repeatCount="indefinite"/></circle>`; }
    else if (o.sel && o.sel.length) { const L = this.land(o.sel); s += `<circle cx="${L.x}" cy="${L.y}" r="6" fill="#e3242b" stroke="#fff" stroke-width="1.6" pointer-events="none"/>`; }
    // fielders (back ones first so the near ones overlap them), keeper, umpire
    const F = []; for (let i = 0; i < 8; i++) for (const [arr, ring] of [[f.inner, 'inner'], [f.deep, 'deep']]) for (let k = 0; k < arr[i]; k++) F.push({ ...this.fpos(i, ring, k, arr[i]), i, ring });
    F.sort((a, b) => a.y - b.y).forEach(p => { s += this.person(p.x, p.y, p.ring === 'deep' ? 0.95 : 1.05, wt.primary, wt.secondary, { hi: o.hiDir === p.i }); });
    s += this.person(this.KEEP.x, this.KEEP.y, 1.25, wt.primary, wt.secondary, { pants: '#222' }) + this.person(C.x + 30, 176, 0.85, '#f1f1f1', '#888') + this.person(this.BOWL.x, this.BOWL.y, 1.15, wt.primary, wt.secondary, { id: 'sbowler' });
    s += this.batter(this.BAT.x, this.BAT.y, bt.primary, bt.secondary);
    s += `<text x="${this.BOWL.x}" y="${this.BOWL.y - 42}" font-size="10" font-weight="800" fill="#fff" text-anchor="middle" stroke="#0008" stroke-width="2.4" paint-order="stroke">${esc(o.bowlerName || '')}</text><text x="${this.BAT.x}" y="${this.BAT.y + 22}" font-size="10" font-weight="800" fill="#ffd75e" text-anchor="middle" stroke="#0008" stroke-width="2.4" paint-order="stroke">${esc(o.batterName || '')}</text>`;
    s += `<g id="sballg" style="display:none"><ellipse id="sbsh" rx="4" ry="1.6" fill="#0008"/><circle id="sball" r="4" fill="#fff" stroke="#c0392b" stroke-width="1.2"/></g><line class="sw-line" stroke-width="6" stroke-linecap="round" style="display:none"/></svg>`;
    return s;
  },
  // which of the 8 areas is the point (x, y) in, seen from the batter? (used for taps and swipes)
  sectorOf(dx, dy) { let a = Math.atan2(dx, -dy) * 180 / Math.PI; if (a < 0) a += 360; let best = 0, bd = 999; this.ANG.forEach((c, i) => { let d = Math.abs(a - c); d = Math.min(d, 360 - d); if (d < bd) { bd = d; best = i; } }); return best; },
  // animation of one ball: delivery, bounce, shot, flight. Called right after a result is revealed.
  play(M) {
    const svg = $('#scene'); if (!svg || !M.last || svg._played === M.last.over + ':' + M.last.ball + ':' + M.last.runs + ':' + M.last.wkts + ':' + M.k) return; svg._played = M.last.over + ':' + M.last.ball + ':' + M.last.runs + ':' + M.last.wkts + ':' + M.k;
    const r = M.last, ball = svg.querySelector('#sball'), sh = svg.querySelector('#sbsh'), g = svg.querySelector('#sballg'), bat = svg.querySelector('.sbat'), stumps = [...svg.querySelectorAll('.stump')].slice(0, 3); if (!ball) return;
    const hand = { x: this.BOWL.x + 6, y: this.BOWL.y - 24 }, L = this.land(r.del), hit = { x: this.BAT.x + 8, y: this.BAT.y - 14 }, th = this.ANG[r.play.dir] * Math.PI / 180, ux = Math.sin(th), uy = -Math.cos(th), k = r.k;
    const air = r.play.power === 'power' && (r.play.shot === 'loft' || r.play.shot === 'pull' || r.play.shot === 'sweep') || k === '6' || /caught|c /i.test(r.txt) && k === 'W';
    const rr = ({ 0: 0.14, 1: 0.36, 2: 0.56, 3: 0.72, 4: 1.0, 6: 1.2 })[k] !== undefined ? ({ 0: 0.14, 1: 0.36, 2: 0.56, 3: 0.72, 4: 1.0, 6: 1.2 })[k] : k === 'W' ? 0.55 : 0.1;
    let dest = { x: this.BAT.x + ux * this.R.x * rr, y: this.BAT.y + uy * this.R.y * rr * 0.95 }, peak = k === '6' ? 90 : air ? 55 : 0, T1 = 420, T2 = 520, T3 = 1150; const txt = r.txt || '';
    const isBowled = k === 'W' && /bowled/i.test(txt), isLbw = k === 'W' && /lbw/i.test(txt);
    if (k === 'wd' || k === 'nb') { dest = { x: this.KEEP.x + (k === 'wd' ? 24 : 0), y: this.KEEP.y - 16 }; peak = 0; }
    if (isBowled) dest = { x: this.C.x, y: 346 }; if (isLbw) dest = { x: this.BAT.x - 2, y: this.BAT.y - 10 };
    if (k === 'W' && !isBowled && !isLbw) { const sec = r.play.dir, ring = M.field.deep[sec] > 0 ? 'deep' : 'inner', p = this.fpos(sec, ring, 0, M.field[ring][sec] || 1); dest = { x: p.x, y: p.y - 12 }; peak = 50; }
    const ease = (u) => u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2; g.style.display = '';
    const start = performance.now(); let swung = false, popped = false;
    const place = (x, y, h, sc) => { ball.setAttribute('cx', x); ball.setAttribute('cy', y - h); ball.setAttribute('r', 3.6 * sc); sh.setAttribute('cx', x); sh.setAttribute('cy', y + 1); sh.setAttribute('rx', 3.6 * sc); };
    const frame = (now) => {
      const t = now - start; if (!document.body.contains(svg)) return;
      if (t < T1) { const u = t / T1; place(hand.x + (L.x - hand.x) * u, hand.y + (L.y - hand.y) * u, Math.sin(u * Math.PI) * 12, 1); }
      else if (t < T1 + T2) { const u = (t - T1) / T2; const x = L.x + (hit.x - L.x) * u, y = L.y + (hit.y - L.y) * u; place(x, y, Math.sin(u * Math.PI) * 10, 1.1); if (!swung && u > 0.55 && bat) { swung = true; const dir = Math.sin(th) >= 0 ? 1 : -1; bat.animate([{ transform: 'rotate(-55deg)' }, { transform: `rotate(${dir * 110}deg)` }], { duration: 260, fill: 'forwards', easing: 'ease-out' }); } }
      else if (t < T1 + T2 + T3) {
        const u = (t - T1 - T2) / T3, e = ease(Math.min(1, u)); let x = hit.x + (dest.x - hit.x) * e, y = hit.y + (dest.y - hit.y) * e, h = peak ? Math.sin(Math.min(1, u) * Math.PI) * peak : 0;
        if (isBowled) { x = L.x + (dest.x - L.x) * u; y = this.BAT.y + 8 + (dest.y - this.BAT.y - 8) * u; h = 6; if (!popped && u > 0.7) { popped = true; stumps.forEach((s2, i) => s2.animate([{ transform: 'rotate(0)' }, { transform: `rotate(${(i - 1) * 50 + 20}deg) translateY(-8px)` }], { duration: 400, fill: 'forwards', easing: 'ease-out' })); } }
        place(x, y, h, 1 + (peak ? Math.sin(Math.min(1, u) * Math.PI) * 0.6 : 0));
      } else { if (k === '4' || k === '6') { /* ball stays at the rope */ } else g.style.display = 'none'; return; }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    if (k === '4' || k === '6' || k === 'W') { const pop = document.createElement('div'); pop.className = 'scene-pop p-' + k; pop.textContent = k === 'W' ? 'OUT!' : k === '6' ? 'SIX!' : 'FOUR!'; const box = svg.parentElement; box.appendChild(pop); setTimeout(() => pop.remove(), 1600); }
  },
};
