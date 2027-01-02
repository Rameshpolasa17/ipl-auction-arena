// Season played by hand: fixtures + table, and the live match screen. Like a cricket game: the bowler picks length, line and pace, the captain sets the field,
// the batter sees the ball and picks a shot, a direction and how hard to hit it.
const M_LENGTHS = [['yorker', 'Yorker', 'at the toes'], ['full', 'Full', 'driving length'], ['good', 'Good length', 'hard to score off'], ['short', 'Short', 'bouncer / pull length']];
const M_LINES = [['wide', 'Wide', 'outside off'], ['off', 'Off', 'off stump'], ['stump', 'Stumps', 'middle'], ['leg', 'Leg', 'leg stump']];
const M_SHOTS = { defend: ['🛡', 'Defend', 'Block it. Safe, few runs', 'any front area'], drive: ['🏏', 'Drive', 'Best on full balls', 'cover to mid-on'], cut: ['✂️', 'Cut', 'Best on short & wide balls', 'point / third man / cover'], pull: ['💪', 'Pull', 'Best on short balls at you', 'leg side'],
  flick: ['🌀', 'Flick', 'Best on leg-stump line', 'leg side'], sweep: ['🧹', 'Sweep', 'Good against spin', 'leg side, or third man'], loft: ['🚀', 'Loft', 'Over the top for six', 'cover to mid-on'] };
const M_DIRS = { defend: [2, 3, 4, 5], drive: [2, 3, 4, 5], cut: [0, 1, 2], pull: [5, 6, 7], flick: [5, 6, 7], sweep: [5, 6, 7, 0], loft: [2, 3, 4, 5] };
const M_SECT = ['Third man', 'Point', 'Cover', 'Long off', 'Long on', 'Midwicket', 'Square leg', 'Fine leg'];
const M_POWER = [['safe', '🐢 Safe', 'Along the ground, good timing'], ['normal', '⚖️ Normal', 'Balanced'], ['power', '💥 Power', 'Hit it hard - more runs, more risk']];
const M_PRESETS = { attacking: { inner: [1, 1, 2, 0, 0, 1, 1, 0], deep: [0, 0, 0, 1, 1, 0, 0, 1] }, balanced: { inner: [0, 1, 1, 0, 0, 1, 1, 0], deep: [1, 0, 1, 1, 1, 0, 0, 1] }, defensive: { inner: [0, 0, 1, 0, 0, 0, 1, 0], deep: [1, 1, 1, 1, 1, 1, 0, 1] } };
// same fit tables as the server, so a swipe can pick the best shot for the ball
const M_LEN_FIT = { defend: { yorker: 0.9, full: 0.9, good: 0.85, short: 0.6 }, drive: { yorker: 0.3, full: 1, good: 0.65, short: 0.1 }, cut: { yorker: 0.05, full: 0.15, good: 0.5, short: 1 }, pull: { yorker: 0.02, full: 0.1, good: 0.3, short: 1 }, flick: { yorker: 0.45, full: 0.95, good: 0.8, short: 0.4 }, sweep: { yorker: 0.15, full: 0.7, good: 0.85, short: 0.3 }, loft: { yorker: 0.2, full: 0.85, good: 0.85, short: 0.45 } };
const M_LINE_FIT = { defend: { wide: 0.3, off: 0.85, stump: 0.95, leg: 0.8 }, drive: { wide: 0.5, off: 1, stump: 0.85, leg: 0.55 }, cut: { wide: 1, off: 0.7, stump: 0.12, leg: 0.02 }, pull: { wide: 0.08, off: 0.4, stump: 0.9, leg: 1 }, flick: { wide: 0.03, off: 0.3, stump: 0.85, leg: 1 }, sweep: { wide: 0.1, off: 0.55, stump: 0.9, leg: 0.85 }, loft: { wide: 0.4, off: 0.85, stump: 1, leg: 0.7 } };
const M_BASE = { defend: 0.14, drive: 0.82, cut: 0.85, pull: 1.0, flick: 0.74, sweep: 0.82, loft: 1.12 }, M_AIR = { pull: 1, sweep: 1, loft: 1 }, M_ANG = [157.5, 112.5, 67.5, 22.5, 337.5, 292.5, 247.5, 202.5];
const Manual = {
  lastKey: '', seen: '', tick: 0, sel: {}, selFor: '', fieldDraft: null, fieldFor: '', overs: 10,
  build(root) {
    root.innerHTML = `<div class="mseason"><div class="mhead"><div><h1 class="gold" style="font-size:clamp(22px,4.5vw,36px)">🎮 HAND-PLAYED SEASON</h1><div class="mut" id="mSub"></div></div><div class="row wrap" id="mHost"></div></div>
      <div id="mLive"></div><div class="mcols"><div><h3 style="margin:10px 0 6px">📅 Fixtures</h3><div id="mFix"></div></div><div><h3 style="margin:10px 0 6px">🏆 Points table</h3><div id="mTab"></div></div></div></div>`;
    clearInterval(this.tick); this.tick = setInterval(() => this.clock(), 200); this.lastKey = ''; this.seen = '';
  },
  update() {
    const S = App.s && App.s.manual; if (!S || !$('#mLive')) return; const me = App.s.me, M = S.match, next = S.fixtures.find(f => f.status === 'pending'), live = S.fixtures.find(f => f.status === 'live');
    $('#mSub').textContent = `${S.played} of ${S.fixtures.length}${S.format === 'ipl' && S.stage === 'league' ? '+ playoffs' : ''} matches played · ${({ series: 'first to 4 wins', final: 'league + final', ipl: 'league + IPL playoffs' })[S.format]}`;
    const host = $('#mHost'); host.innerHTML = me.isHost ? (M ? '<button class="btn sm red" id="mAbort">⏹ Stop this match</button>' : next ? `<span class="mut" style="font-size:12px">Play ${next.a} v ${next.b}:</span>${[5, 10, 20].map(o => `<button class="btn ${o === 10 ? 'gold' : ''}" data-play="${o}">🎮 ${o} overs</button>`).join('')}<button class="btn" id="mAuto">⚡ Auto-sim it</button><button class="btn" id="mRest">⏩ Auto-sim the rest</button>` : '') : '';
    const ab = $('#mAbort'); if (ab) ab.onclick = () => { if (confirm('Stop the match? It will be replayed from the start.')) App.send({ t: 'manualCtl', action: 'abort' }); };
    $$('[data-play]', host).forEach(b => b.onclick = () => App.send({ t: 'manualCtl', action: 'play', mode: 'manual', overs: +b.dataset.play })); const au = $('#mAuto'); if (au) au.onclick = () => App.send({ t: 'manualCtl', action: 'play', mode: 'auto' });
    const re = $('#mRest'); if (re) re.onclick = () => { if (confirm('Auto-simulate every remaining match?')) App.send({ t: 'manualCtl', action: 'rest' }); };
    const box = $('#mLive');
    if (M) {
      const sk = M.no + ':' + M.k + ':' + M.over + ':' + M.balls + ':' + M.phase; if (sk !== this.selFor) { this.selFor = sk; this.sel = {}; } if (M.phase === 'bowler' && this.fieldFor !== M.no + ':' + M.k + ':' + M.over) { this.fieldFor = M.no + ':' + M.k + ':' + M.over; this.fieldDraft = null; }
      const key = JSON.stringify([M.phase, M.balls, M.runs, M.wkts, M.committed, M.over, M.k, M.role, M.bowlerNow && M.bowlerNow.i, M.delivery, this.sel, this.fieldDraft, M.bowlerOptions && M.bowlerOptions.length, M.last && M.last.txt]); if (key !== this.lastKey) { this.lastKey = key; box.innerHTML = this.matchHtml(M); this.bindMatch(M); this.effects(M); }
    } else { this.lastKey = ''; const f = next || live, mine = me.teamId && f && (f.a === me.teamId || f.b === me.teamId); box.innerHTML = f ? `<div class="card mnext"><div class="mut">NEXT MATCH · ${esc(f.stage)}</div><div class="mvs"><div>${Art.logo(TM[f.a], 54)}<b>${f.a}</b></div><span>VS</span><div>${Art.logo(TM[f.b], 54)}<b>${f.b}</b></div></div><div class="mut" style="text-align:center">${mine ? '🎮 You are playing this one! ' : ''}${me.isHost ? 'Choose how long the match is - or auto-simulate it.' : 'Waiting for the host to start the match…'}</div></div>` : '<div class="card">Season complete!</div>'; }
    this.lists(S);
  },
  lists(S) {
    const done = S.fixtures.filter(f => f.status !== 'pending'), next = S.fixtures.filter(f => f.status === 'pending').slice(0, 6);
    $('#mFix').innerHTML = done.slice().reverse().map(f => `<div class="mfx done"><span class="chip">#${f.no} ${esc(f.stage)}</span><span class="grow">${f.status === 'live' ? '<b class="gold">● LIVE</b> ' : ''}${esc(f.sum || f.a + ' v ' + f.b)}</span>${f.status === 'done' ? `<button class="btn sm" data-card="${f.no}">Scorecard</button>` : ''}${f.manual ? '<span class="chip good">🎮</span>' : ''}</div>`).join('') + next.map(f => `<div class="mfx"><span class="chip">#${f.no} ${esc(f.stage)}</span><span class="grow">${f.a} v ${f.b}</span></div>`).join('') + (S.fixtures.filter(f => f.status === 'pending').length > 6 ? '<div class="mut" style="font-size:12px">…and more to come</div>' : '');
    $$('[data-card]').forEach(b => b.onclick = () => { this.want = +b.dataset.card; App.send({ t: 'getManual' }); });
    const me = App.s.me.teamId; $('#mTab').innerHTML = `<table class="tbl"><tr><th>#</th><th>Team</th><th class="r">P</th><th class="r">W</th><th class="r">L</th><th class="r">NRR</th><th class="r">Pts</th></tr>${S.table.map((r, i) => `<tr style="${r.teamId === me ? 'background:#f5c54218' : ''}"><td>${i + 1}</td><td><span class="row">${Art.logo(TM[r.teamId], 20)}<b>${r.teamId}</b></span></td><td class="r">${r.P}</td><td class="r">${r.W}</td><td class="r">${r.L}</td><td class="r">${r.nrr > 0 ? '+' : ''}${r.nrr}</td><td class="r gold"><b>${r.pts}</b></td></tr>`).join('')}</table>`;
  },
  onData(d) { const m = d.matches.find(x => x.no === this.want); if (!m) return; App.tour = d; modal(`<div class="row sp wrap"><h3>Match ${m.no} · ${esc(m.stage)}</h3><div class="row"><button class="btn sm" id="mcRp">▶ Ball-by-ball replay</button><button class="btn sm" onclick="closeModal()">✕ Close</button></div></div><div class="mut" style="font-size:12.5px">${Tourney.resultText(m)}</div>${Tourney.scorecard(m)}`); const r = $('#mcRp'); if (r) r.onclick = () => { closeModal(); Replay.open(m.no); }; },
  // ------------------------------------------------------------------ pictures
  // top-down ground: 8 areas, fielders as dots (inside the ring / on the boundary), optional highlighted areas and a chosen direction
  fieldSvg(f, o = {}) {
    const P = (a, r) => { const t = a * Math.PI / 180; return [100 + r * Math.sin(t), 100 - r * Math.cos(t)]; }, ang = [157.5, 112.5, 67.5, 22.5, 337.5, 292.5, 247.5, 202.5];
    const wedge = (i) => { const a0 = ang[i] - 22.5, a1 = ang[i] + 22.5, [x0, y0] = P(a0, 92), [x1, y1] = P(a1, 92); return `M100 100 L${x0.toFixed(1)} ${y0.toFixed(1)} A92 92 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)} Z`; };
    let s = `<svg viewBox="0 0 200 200" class="mfield-svg"><circle cx="100" cy="100" r="92" fill="#1d6b3a" stroke="#fff" stroke-width="1.5"/><circle cx="100" cy="100" r="46" fill="none" stroke="#ffffff88" stroke-dasharray="3 3"/>`;
    for (let i = 0; i < 8; i++) { const hi = o.allowed && o.allowed.includes(i), sel = o.dir === i; s += `<path d="${wedge(i)}" data-dir="${i}" class="wg ${hi ? 'hi' : ''} ${sel ? 'sel' : ''}" fill="${sel ? '#f5c54299' : hi ? '#ffffff30' : 'transparent'}" stroke="#ffffff33"/>`; const [tx, ty] = P(ang[i], 76); if (!o.mini) s += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" font-size="7" fill="#fff" text-anchor="middle" pointer-events="none" opacity=".8">${M_SECT[i]}</text>`; }
    s += '<rect x="96" y="90" width="8" height="20" fill="#c9a36b" rx="1"/><text x="100" y="125" font-size="7" fill="#fff" text-anchor="middle">batter</text><text x="100" y="12" font-size="7" fill="#fff" text-anchor="middle">bowler ↓</text>';
    if (f) for (let i = 0; i < 8; i++) for (const [arr, r] of [[f.inner, 32], [f.deep, 78]]) for (let k = 0; k < arr[i]; k++) { const [x, y] = P(ang[i] + (k - (arr[i] - 1) / 2) * 11, r + (r > 60 ? 8 : 0)); s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="${r > 60 ? '#ffd75e' : '#ff5d73'}" stroke="#000" stroke-width=".8" pointer-events="none"/>`; }
    return s + '<circle cx="100" cy="112" r="3" fill="#ffd75e" stroke="#000" stroke-width=".6"/></svg>';
  },
  pitchMap(sel, fixed) { // length (rows: yorker near the batter ... short far away) x line (columns)
    return `<div class="pmap ${fixed ? 'fixed' : ''}"><div class="pm-end">🏏 batter</div>${M_LENGTHS.map(([l, n, d]) => `<div class="pm-row"><span class="pm-l">${n}</span>${M_LINES.map(([k]) => `<button class="pm-c ${sel && sel.length === l && sel.line === k ? 'on' : ''}" ${fixed ? 'disabled' : `data-cell="${l}:${k}"`}></button>`).join('')}</div>`).join('')}<div class="pm-cols"><span></span>${M_LINES.map(([k, n, d]) => `<span>${n}<small>${d}</small></span>`).join('')}</div></div>`;
  },
  // ------------------------------------------------------------------ the live match
  matchHtml(M) {
    const T0 = M.teams[0];
    const head = `<div class="mscore"><div class="mtm">${Art.logo(TM[M.bat || T0], 40)}<div><b style="font-size:13px">${M.bat || T0} batting</b><div class="mut" style="font-size:11px">${esc(M.stage)} · ${M.overs} overs · ${esc(M.venue)}</div></div></div><div class="mbig">${M.runs !== undefined ? M.runs + '/' + M.wkts : '-'}<small>${M.ovStr || '0.0'} / ${M.overs} ov</small></div><div class="mtarget">${M.target ? `Target <b>${M.target}</b><br>need <b class="gold">${Math.max(0, M.need)}</b> from <b>${M.ballsLeft}</b> balls<br><span class="mut">RRR ${M.rrr}</span>` : M.runs !== undefined ? `<span class="mut">CRR ${M.crr}</span>${M.powerplay ? '<br><span class="chip warn">POWERPLAY</span>' : ''}` : ''}${M.freeHit ? '<br><span class="chip bad">FREE HIT</span>' : ''}</div></div>`;
    let body = '', sc = { batterName: M.striker ? M.striker.name : '', bowlerName: M.bowlerNow ? M.bowlerNow.name : '' }, cls = '';
    const mineBat = M.role === 'bat' && M.phase === 'bat', mineBowl = M.role === 'bowl' && M.phase === 'bowl';
    if (M.phase === 'bowler' && M.role === 'bowl') sc.field = this.fieldDraft || (this.fieldDraft = { inner: M.field.inner.slice(), deep: M.field.deep.slice(), name: M.field.name });
    if (mineBowl) { sc.pick = true; sc.sel = this.sel; cls = 'pick'; } else if (M.phase === 'bat') { sc.delivery = M.delivery; if (mineBat) cls = 'swipe'; } else if (M.phase === 'reveal' && M.last) sc.hiDir = M.last.play.dir;
    if (M.phase === 'toss') body = M.role === 'toss' ? `<div class="mturn">🪙 You won the toss - choose:</div><div class="mbtns"><button class="mb" data-toss="bat"><span>🏏</span><b>Bat first</b></button><button class="mb" data-toss="field"><span>🥎</span><b>Bowl first</b></button></div>` : `<div class="mwait">🪙 ${M.tossWinner} won the toss and is choosing…</div>`;
    else if (M.phase === 'bowler') body = M.role === 'bowl' ? this.bowlerPick(M) : `<div class="mwait">⏳ ${M.bowl} is choosing the bowler and setting the field…</div>`;
    else if (M.phase === 'bowl') body = M.role === 'bowl' ? this.deliverPick(M) : `<div class="mwait">⚾ ${esc(M.bowlerNow ? M.bowlerNow.name : M.bowl)} is running in…${M.role === 'bat' ? ' get ready!' : ''}</div>`;
    else if (M.phase === 'bat') body = M.role === 'bat' ? this.shotPick(M) : `<div class="mwait">🏏 ${esc(M.striker.name)} is choosing a shot…</div>`;
    else if (M.phase === 'reveal') body = this.revealHtml(M);
    else if (M.phase === 'break') body = `<div class="mwait">☕ Innings break - ${M.innings[0].team} made ${M.innings[0].total}/${M.innings[0].wkts}. The chase starts shortly…</div>`;
    else if (M.phase === 'done' && M.result) body = `<div class="mres">🏆 <b>${M.result.winner}</b> won by ${M.result.margin}${M.result.superOver ? `<div class="mut" style="font-size:13px">${esc(M.result.superOver.note)}</div>` : ''}</div>`;
    const bl = M.bowlerNow, hud = M.striker ? `<div class="hud"><div class="hb"><b>${M.bat} ${M.runs}/${M.wkts}</b><small>OVERS ${M.ovStr} (${M.overs})</small><small>${M.target ? `TARGET ${M.target} · NEED ${Math.max(0, M.need)} · RRR ${M.rrr}` : `CRR ${M.crr}`}${M.powerplay ? ' · POWERPLAY' : ''}</small></div><div class="hb r"><b>${bl ? esc(bl.name) : M.bowl}</b><small>${bl ? (bl.spin ? 'SPIN' : 'FAST') + ' · ' + Math.floor(bl.b / 6) + '.' + bl.b % 6 + '-' + bl.r + '-' + bl.w : ''}</small><small>${esc(M.striker.name)} ${M.striker.r} (${M.striker.b})</small></div></div><div class="hudo">${(M.thisOver || []).map(x => `<i class="ob ob-${x}">${x === 'wd' ? 'Wd' : x === 'nb' ? 'Nb' : x}</i>`).join('')}${M.freeHit ? '<span class="chip bad">FREE HIT</span>' : ''}</div>` : '';
    const mini = `<div class="minimap">${this.fieldSvg(sc.field || M.field, { dir: M.phase === 'reveal' && M.last ? M.last.play.dir : this.sel && this.sel.dir, mini: true })}</div>`;
    const scene = `<div id="mSwipe" class="mscene ${cls}">${Scene.html(M, sc)}${hud}${mini}<div class="sw-tip" style="display:none"></div></div>`;
    const strip = M.striker ? `<div class="mplayers"><div><span class="mut">🏏 on strike</span><b>${esc(M.striker.name)}</b> ${M.striker.r} <small>(${M.striker.b})</small></div><div><span class="mut">non-striker</span>${esc(M.non.name)} ${M.non.r} <small>(${M.non.b})</small></div><div><span class="mut">⚾ bowling</span>${M.bowlerNow ? `<b>${esc(M.bowlerNow.name)}</b> ${Math.floor(M.bowlerNow.b / 6)}.${M.bowlerNow.b % 6}-${M.bowlerNow.r}-${M.bowlerNow.w}` : '-'}</div></div><div class="mover"><span class="mut">This over</span>${(M.thisOver || []).map(x => `<i class="ob ob-${x}">${x === 'wd' ? 'Wd' : x === 'nb' ? 'Nb' : x}</i>`).join('') || '<span class="mut">-</span>'}</div>` : '';
    const card = M.batters ? `<details class="mcard"><summary>📋 Scorecard</summary><table class="tbl">${M.batters.map(b => `<tr><td>${b.on === 2 ? '🏏 ' : ''}<b>${esc(b.name)}</b>${b.out ? ' <span class="mut">out</span>' : b.on ? '*' : ''}</td><td class="r">${b.r}</td><td class="r mut">${b.b}b · ${b.f}×4 · ${b.s}×6</td></tr>`).join('')}</table><table class="tbl" style="margin-top:6px">${M.bowlers.map(b => `<tr><td><b>${esc(b.name)}</b></td><td class="r">${Math.floor(b.b / 6)}.${b.b % 6}-${b.r}-${b.w}</td></tr>`).join('')}</table></details>` : '';
    const log = `<div class="mlog">${(M.log || []).slice().reverse().map(l => `<div class="ml ml-${l.k || ''}"><span class="mut">${l.at || ''}</span> ${esc(l.txt)}</div>`).join('')}</div>`;
    const who = M.role === 'watch' ? '<span class="chip">👀 You are watching</span>' : `<span class="chip good">🎮 You are ${M.role === 'bat' ? 'BATTING' : M.role === 'bowl' ? 'BOWLING' : 'the toss winner'}</span>`;
    return `<div class="card mmatch" style="--p:${M.bat ? TM[M.bat].primary : '#f5c542'}"><div class="row sp wrap"><b>Match ${M.no}</b>${who}</div><div class="mtimer"><i id="mBar"></i><span id="mSec"></span></div>${scene}<div class="mbody">${body}</div>${card}${log}</div>`;
  },
  bowlerPick(M) {
    const f = this.fieldDraft || (this.fieldDraft = { inner: M.field.inner.slice(), deep: M.field.deep.slice(), name: M.field.name }), deep = f.deep.reduce((a, b) => a + b, 0), tot = deep + f.inner.reduce((a, b) => a + b, 0), max = M.powerplay ? 2 : 5, valid = tot === 9 && deep <= max;
    return `<div class="mturn">⚾ Over ${M.over + 1}: set your field and pick the bowler</div>
      <div class="mleg" style="text-align:center"><i style="background:#ff5d73"></i> inside the circle <i style="background:#ffd75e"></i> on the boundary - the ground above shows your field live</div>
      <div><div class="row wrap" style="gap:6px;margin-bottom:6px">${['attacking', 'balanced', 'defensive'].map(n => `<button class="btn sm" data-preset="${n}">${({ attacking: '🔥 Attacking', balanced: '⚖️ Balanced', defensive: '🛡 Defensive' })[n]}</button>`).join('')}<span class="chip ${valid ? 'good' : 'bad'}">${tot}/9 fielders · ${deep}/${max} deep ${M.powerplay ? '(powerplay)' : ''}</span></div>
      <table class="tbl mfed">${M_SECT.map((n, i) => `<tr><td>${n}</td><td><span class="ctr"><button data-fi="${i}:-1">−</button><b style="color:#ff98a5">${f.inner[i]}</b><button data-fi="${i}:1">+</button></span> in</td><td><span class="ctr"><button data-fd="${i}:-1">−</button><b style="color:#ffd75e">${f.deep[i]}</b><button data-fd="${i}:1">+</button></span> deep</td></tr>`).join('')}</table></div>
      <div class="mut" style="margin:8px 0 4px">Now tap a bowler (max ${M.maxOv} overs each, not two in a row):</div><div class="mbowl">${(M.bowlerOptions || []).map(o => `<button class="mbo" data-bowler="${o.i}" ${o.ok && valid ? '' : 'disabled'}><b>${esc(o.name)}</b><small>${o.role === 'BOWL' ? (o.pace ? 'pace' : o.spin ? 'spin' : 'bowler') : 'all-rounder'} · ${Math.floor(o.balls / 6)}.${o.balls % 6}-${o.runs}-${o.wkts}</small>${o.ok ? '' : `<em>${esc(o.why)}</em>`}</button>`).join('')}</div>`;
  },
  deliverPick(M) {
    const s = this.sel, spin = M.bowlerNow && M.bowlerNow.spin, vars = [['quick', spin ? '⚡ Fast & flat' : '⚡ Quick', 'Harder to hit, may stray'], ['normal', spin ? '🎯 Stock' : '🎯 Normal', 'Standard delivery'], ['slower', spin ? '🌙 Flighted' : '🐢 Slower ball', 'Fools big hitters']];
    return `<div class="mturn">⚾ ${esc(M.bowlerNow ? M.bowlerNow.name : '')}: touch the pitch where you want the ball to land</div>
      <div class="mbtns" style="margin-top:8px">${vars.map(([k, n, d]) => `<button class="mb ${s.var === k ? 'on' : ''}" data-var="${k}"><b>${n}</b><small>${d}</small></button>`).join('')}</div>
      <button class="btn gold mgo" id="mBowl" ${s.length && s.line ? '' : 'disabled'}>${s.length && s.line ? `🎯 Bowl: ${s.length} · ${s.line} · ${s.var || 'normal'}` : 'Touch or drag on the pitch to aim'}</button>
      <div class="mut mhint">Tip: yorkers at the death, short balls to pullers, wide balls tempt the cut - but a loose ball is easy to hit.</div>`;
  },
  shotPick(M) {
    const s = this.sel, d = M.delivery || {}; const L = (M_LENGTHS.find(x => x[0] === d.length) || [])[1], N = (M_LINES.find(x => x[0] === d.line) || [])[1];
    return `<div class="mturn">🏏 ${esc(M.striker.name)}: ${esc(M.bowlerNow ? M.bowlerNow.name : '')} bowls <b>${L}</b> on the <b>${N}</b> line (red dot). Swipe to play!</div>
      <div class="mleg" style="text-align:center">👆 <b>Swipe on the ground</b>: direction = where, length = power. Or pick a shot + power below, tap the ground, then play.</div>
      <div class="mshots">${Object.entries(M_SHOTS).map(([k, [i, n, h, w]]) => `<button class="msh ${s.shot === k ? 'on' : ''}" data-shot="${k}"><span>${i}</span><b>${n}</b><small>${h}</small></button>`).join('')}</div>
      <div class="mbtns" style="margin-top:8px">${M_POWER.map(([k, n, h]) => `<button class="mb ${s.power === k ? 'on' : ''}" data-power="${k}"><b>${n}</b><small>${h}</small></button>`).join('')}</div>
      <button class="btn gold mgo" id="mPlayShot" ${s.shot && s.dir !== undefined && s.power ? '' : 'disabled'}>${s.shot && s.dir !== undefined && s.power ? `🏏 ${M_SHOTS[s.shot][1]} to ${M_SECT[s.dir]} (${s.power})` : 'Choose shot, area and power'}</button>${M.freeHit ? '<div class="chip bad" style="margin-top:6px">FREE HIT - you cannot be out (except run out)!</div>' : ''}`;
  },
  revealHtml(M) {
    const r = M.last; if (!r) return ''; const big = ({ 6: 'SIX!', 4: 'FOUR!', W: 'OUT!', wd: 'WIDE', nb: 'NO BALL' })[r.k] || (r.k === '0' ? 'DOT' : r.k + (r.k === '1' ? ' RUN' : ' RUNS'));
    const L = (M_LENGTHS.find(x => x[0] === r.del.length) || [])[1], N = (M_LINES.find(x => x[0] === r.del.line) || [])[1];
    return `<div class="mreveal r-${r.k}"><div class="rbig">${big}</div><div>${esc(r.txt)}</div><div class="mut" style="font-size:12.5px;margin-top:4px">⚾ ${esc(r.bowler)}: ${L} on ${N}, ${r.del.var} · 🏏 ${esc(r.bat)}: ${M_SHOTS[r.play.shot][1]} to ${M_SECT[r.play.dir]} (${r.play.power})${r.fh ? ' · free hit' : ''}</div></div>`;
  },
  // the best shot for this ball, aimed at this area, hit this hard (used when you swipe without choosing a shot)
  autoShot(dir, d, power) {
    let best = 'drive', bv = -1; for (const k in M_DIRS) { if (!M_DIRS[k].includes(dir)) continue; const fit = Math.sqrt(M_LEN_FIT[k][d.length] * M_LINE_FIT[k][d.line]); let v = fit * (k === 'defend' ? (power === 'safe' ? 0.9 : 0.25) : M_BASE[k]); if (power === 'power' && M_AIR[k]) v *= 1.3; if (power === 'normal' && M_AIR[k]) v *= 0.85; if (power === 'safe' && M_AIR[k]) v *= 0.7; if (v > bv) { bv = v; best = k; } } return best;
  },
  // touch: swipe on the field to play the shot - the direction of the swipe is where it goes, the length is how hard
  swipe(M) {
    const box = $('#mSwipe'); if (!box || !box.classList.contains('swipe')) return; const svg = box.querySelector('#scene'), ln = svg.querySelector('.sw-line'), tip = box.querySelector('.sw-tip'); let st = null;
    const vb = (e) => { const r = svg.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * Scene.VW, y: (e.clientY - r.top) / r.height * Scene.VH }; };
    const info = (e) => { const p = vb(e), dx = p.x - st.x, dy = p.y - st.y, len = Math.hypot(dx, dy), dir = Scene.sectorOf(dx, dy), f = len / Scene.R.x, power = f < 0.3 ? 'safe' : f < 0.6 ? 'normal' : 'power'; const shot = this.sel.shot && M_DIRS[this.sel.shot].includes(dir) ? this.sel.shot : this.autoShot(dir, M.delivery || {}, power); return { p, len, dir, power, shot }; };
    box.onpointerdown = (e) => { if (e.button > 0) return; st = vb(e); try { box.setPointerCapture(e.pointerId); } catch { /* ignore */ } };
    box.onpointermove = (e) => { if (!st) return; const i = info(e); if (i.len < 8) { ln.style.display = 'none'; tip.style.display = 'none'; return; } ln.style.display = ''; ln.setAttribute('x1', st.x); ln.setAttribute('y1', st.y); ln.setAttribute('x2', i.p.x); ln.setAttribute('y2', i.p.y); ln.setAttribute('stroke', i.power === 'power' ? '#ff5d73' : i.power === 'normal' ? '#f5c542' : '#7be0a5'); tip.style.display = ''; tip.textContent = `${M_SHOTS[i.shot][1]} → ${M_SECT[i.dir]} · ${i.power}`; };
    const end = (e, cancel) => { if (!st) return; const i = info(e); st = null; ln.style.display = 'none'; tip.style.display = 'none'; if (cancel) return;
      if (i.len < 9) { // a tap: aim at that part of the ground, then press play
        const p = i.p, dir = Scene.sectorOf(p.x - Scene.BAT.x, p.y - Scene.BAT.y), shot = this.sel.shot && M_DIRS[this.sel.shot].includes(dir) ? this.sel.shot : this.autoShot(dir, M.delivery || {}, this.sel.power || 'normal'); this.sel.shot = shot; this.sel.dir = dir; this.sel.power = this.sel.power || 'normal'; this.lastKey = ''; this.update(); return; }
      Sound.init(); App.send({ t: 'mact', a: { k: 'play', shot: i.shot, dir: i.dir, power: i.power } }); };
    box.onpointerup = (e) => end(e, false); box.onpointercancel = (e) => end(e, true);
  },
  // touch: drag a finger over the pitch to aim where the ball lands
  pitchDrag() {
    const box = $('#mSwipe'); if (!box || !box.classList.contains('pick')) return; let down = false;
    const pick = (e) => { const el = document.elementFromPoint(e.clientX, e.clientY), c = el && el.closest && el.closest('[data-cell]'); if (!c) return; const [l, n] = c.dataset.cell.split(':'); this.sel.length = l; this.sel.line = n; this.sel.var = this.sel.var || 'normal'; $$('.scell', box).forEach(x => x.classList.toggle('on', x === c)); };
    box.onpointerdown = (e) => { down = true; pick(e); try { box.setPointerCapture(e.pointerId); } catch { /* ignore */ } }; box.onpointermove = (e) => { if (down) pick(e); }; box.onpointerup = () => { if (down) { down = false; this.lastKey = ''; this.update(); } }; box.onpointercancel = () => { down = false; };
  },
  bindMatch(M) {
    this.swipe(M); this.pitchDrag();
    const redo = () => { this.lastKey = ''; this.update(); };
    $$('[data-toss]').forEach(b => b.onclick = () => App.send({ t: 'mact', a: { k: 'toss', v: b.dataset.toss } }));
    // bowler + field
    const f = this.fieldDraft, adj = (arr, i, dv, ring) => { const max = M.powerplay && ring === 'deep' ? 2 : 5; const n = arr[i] + dv; if (n < 0 || n > 6) return; arr[i] = n; f.name = 'custom'; redo(); };
    $$('[data-fi]').forEach(b => b.onclick = () => { const [i, dv] = b.dataset.fi.split(':').map(Number); adj(f.inner, i, dv, 'inner'); }); $$('[data-fd]').forEach(b => b.onclick = () => { const [i, dv] = b.dataset.fd.split(':').map(Number); adj(f.deep, i, dv, 'deep'); });
    $$('[data-preset]').forEach(b => b.onclick = () => { const p = M_PRESETS[b.dataset.preset]; f.inner = p.inner.slice(); f.deep = p.deep.slice(); f.name = b.dataset.preset; let deep = f.deep.reduce((a, c) => a + c, 0); const max = M.powerplay ? 2 : 5; for (let s = 0; deep > max && s < 80; s++) { const i = s % 8; if (f.deep[i] > 0) { f.deep[i]--; f.inner[i]++; deep--; } } redo(); });
    $$('[data-bowler]').forEach(b => b.onclick = () => App.send({ t: 'mact', a: { k: 'bowler', i: +b.dataset.bowler, field: { inner: f.inner, deep: f.deep, name: f.name || 'custom' } } }));
    // delivery
    $$('[data-var]').forEach(b => b.onclick = () => { this.sel.var = b.dataset.var; redo(); });
    const bw = $('#mBowl'); if (bw) bw.onclick = () => { Sound.init(); App.send({ t: 'mact', a: { k: 'deliver', length: this.sel.length, line: this.sel.line, var: this.sel.var || 'normal' } }); };
    // shot
    $$('[data-shot]').forEach(b => b.onclick = () => { const k = b.dataset.shot; this.sel.shot = k; if (!M_DIRS[k].includes(this.sel.dir)) this.sel.dir = undefined; this.sel.power = this.sel.power || 'normal'; redo(); });
    $$('[data-power]').forEach(b => b.onclick = () => { this.sel.power = b.dataset.power; redo(); });
    const ps = $('#mPlayShot'); if (ps) ps.onclick = () => { Sound.init(); App.send({ t: 'mact', a: { k: 'play', shot: this.sel.shot, dir: this.sel.dir, power: this.sel.power } }); };
  },
  effects(M) {
    if (M.phase === 'reveal') setTimeout(() => Scene.play(M), 30);
    if (M.phase !== 'reveal' || !M.last) { if (M.phase === 'done' && this.seen !== 'done' + M.no) { this.seen = 'done' + M.no; Sound.fx.celebrate(); } return; }
    const k = M.last.over + ':' + M.last.ball + ':' + M.last.runs + ':' + M.last.wkts + ':' + M.k; if (k === this.seen) return; this.seen = k; const r = M.last.k;
    if (r === '6') Sound.fx.cheer(); else if (r === '4') Sound.fx.clap(); else if (r === 'W') Sound.fx.drum(); else if (r === 'wd' || r === 'nb') Sound.fx.pop(); else Sound.fx.bid();
  },
  clock() {
    const M = App.s && App.s.manual && App.s.manual.match, bar = $('#mBar'); if (!M || !bar) return; const now = Date.now() + App.offset, total = M.phase === 'bowler' ? 40000 : M.phase === 'toss' ? 25000 : 15000;
    const left = ['toss', 'bowler', 'bowl', 'bat'].includes(M.phase) ? M.deadline - now : 0; bar.style.width = Math.max(0, Math.min(100, left / total * 100)) + '%'; bar.parentElement.classList.toggle('low', left < 5000 && left > 0); const s = $('#mSec'); if (s) s.textContent = left > 0 ? Math.ceil(left / 1000) + 's' : '';
  },
};
