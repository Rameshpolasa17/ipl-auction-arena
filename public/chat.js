// Room chat + emoji interactions: text chat, one-tap sound pads, reactions that pop up at the sender's franchise owner, taunts aimed at a franchise.
const EMOJIS = ['🔥', '😱', '😂', '👏', '😡', '🤑', '🥶', '💀', '🎉', '🙌', '😎', '🤔', '😭', '🤝', '💪', '🏏', '🏆', '🚀', '🤯', '😴', '👀', '🐐', '🤡', '💸', '👑', '🫡', '😏', '🥳', '🙈', '😤', '👎', '❤️'];
const QUICK = ['🔥', '😱', '😂', '👏', '🤑', '💀', '🎉', '😎'];
const PHRASES = ['Too expensive! 😱', 'Bid bid bid! 🔥', 'Nice pick! 👏', "Don't do it! 🙅", 'Bluffing? 😏', 'Steal of the day! 🤑', "I'm all in! 💸", 'My purse is crying 😭', 'GG! 🤝', 'Who bid that?? 👀', 'Unbelievable! 🤯', 'Sit down, I got this 😎'];
const SFX = [['cheer', '📣', 'Cheer'], ['clap', '👏', 'Clap'], ['laugh', '😂', 'Laugh'], ['boo', '👎', 'Boo'], ['airhorn', '📯', 'Horn'], ['drum', '🥁', 'Drum']];
const EMO_STATE = { '😱': 'outbid', '🤯': 'outbid', '🙈': 'outbid', '😡': 'sad', '💀': 'sad', '😭': 'sad', '👎': 'sad', '🥶': 'sad', '🤡': 'sad', '😴': 'sad' };
// every emoji has its own sound, so a reaction is always heard (names are keys of Sound.fx)
const EMO_SFX = { '🔥': 'cheer', '🎉': 'celebrate', '🥳': 'celebrate', '🏆': 'celebrate', '🚀': 'cheer', '🐐': 'cheer', '👑': 'cheer', '💪': 'cheer', '🙌': 'clap', '👏': 'clap', '🫡': 'clap', '🤝': 'clap', '😂': 'laugh', '🤡': 'laugh', '😏': 'laugh', '🙈': 'laugh', '😎': 'pop', '😡': 'boo', '👎': 'boo', '😤': 'boo', '🥶': 'boo', '😴': 'boo', '💀': 'unsold', '😭': 'unsold', '😱': 'drum', '🤯': 'drum', '👀': 'drum', '🤔': 'drum', '🤑': 'bell', '💸': 'bell', '🏏': 'hammer', '❤️': 'pop' };
const BURST = { '🎉': 'confetti', '🥳': 'confetti', '🏆': 'confetti', '👑': 'confetti', '🐐': 'confetti', '🔥': 'rain', '🚀': 'rain', '💸': 'rain', '🤑': 'rain', '😂': 'rain', '💀': 'rain' };
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const emojiOnly = (t) => /^(?:\p{Extended_Pictographic}|\uFE0F|\u200D|\s){1,8}$/u.test(t) && /\p{Extended_Pictographic}/u.test(t);

const Chat = {
  msgs: [], unread: 0, open: false, fxOff: localStorage.getItem('ipl-chatfx') === 'off', people: false, tools: false, toolTab: 'emoji', last: {}, lastSnd: 0, coolUntil: 0,
  init() {
    const d = document.createElement('div'); d.id = 'chatRoot'; d.className = 'hidden';
    d.innerHTML = `<button id="chatFab" title="Chat &amp; reactions"><span>💬</span><span id="chatBadge" class="hidden"></span></button>
    <div id="reactStrip">${QUICK.slice(0, 6).map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
    <div id="chatPanel" class="hidden" role="dialog" aria-label="Room chat">
      <div class="chead"><div class="ctitle"><b>Room chat</b><small id="cOnline"></small></div><div id="cStack"></div><span class="grow"></span>
        <button id="cPpl" title="Who is here">👥</button><button id="cFx" title=""></button><button id="cClose" title="Close">✕</button></div>
      <div id="cPeople" class="hidden"></div>
      <div id="cList"></div>
      <button id="cUnlock" class="hidden">🔈 Your browser is blocking sound - tap here to turn it on</button>
      <div id="cPads"><span class="clbl">SOUNDS</span>${SFX.map(([k, i, n]) => `<button class="pad pad-${k}" data-sfx="${k}" title="Play ${n} for everyone"><span>${i}</span><b>${n}</b></button>`).join('')}</div>
      <div id="cQuick"><span class="clbl">REACT</span>${QUICK.map(e => `<button data-qe="${e}">${e}</button>`).join('')}<span class="grow"></span><select id="cTo" title="Aim your message at a franchise"></select></div>
      <div id="cTools" class="hidden">
        <div class="ctabs"><button data-tt="emoji" class="on">😊 All emoji</button><button data-tt="phr">⚡ Quick lines</button></div>
        <div class="cpane" id="cpEmoji">${EMOJIS.map(e => `<button data-ins="${e}">${e}</button>`).join('')}</div>
        <div class="cpane hidden" id="cpPhr">${PHRASES.map(p => `<button data-ph>${p}</button>`).join('')}</div>
      </div>
      <form id="cForm" autocomplete="off"><button type="button" id="cPlus" title="More emoji and quick lines">＋</button><input id="cIn" maxlength="240" placeholder="Message everyone…  (@name to mention)"><button class="send" title="Send">➤</button></form>
    </div>
    <div id="fxLayer"></div>`;
    document.body.appendChild(d);
    $('#chatFab').onclick = () => this.toggle(); $('#cClose').onclick = () => this.toggle(false);
    $('#cFx').onclick = () => { this.fxOff = !this.fxOff; localStorage.setItem('ipl-chatfx', this.fxOff ? 'off' : 'on'); this.fxBtn(); toast(this.fxOff ? '🔕 Reaction effects & sounds muted for you' : '🔔 Reaction effects & sounds on'); };
    $('#cPpl').onclick = () => { this.people = !this.people; this.drawPeople(); };
    $('#cPlus').onclick = () => { this.tools = !this.tools; $('#cTools').classList.toggle('hidden', !this.tools); $('#cPlus').classList.toggle('on', this.tools); this.scroll(true); };
    $$('#cTools .ctabs button').forEach(b => b.onclick = () => { this.toolTab = b.dataset.tt; $$('#cTools .ctabs button').forEach(x => x.classList.toggle('on', x === b)); $('#cpEmoji').classList.toggle('hidden', b.dataset.tt !== 'emoji'); $('#cpPhr').classList.toggle('hidden', b.dataset.tt !== 'phr'); });
    $('#cForm').onsubmit = (e) => { e.preventDefault(); this.send($('#cIn').value); $('#cIn').value = ''; $('#cIn').focus(); };
    $$('#cpEmoji button').forEach(b => b.onclick = () => { const i = $('#cIn'); i.value += b.dataset.ins; i.focus(); });
    $$('#cpPhr button').forEach(b => b.onclick = () => this.send(b.textContent));
    $$('#cPads [data-sfx]').forEach(b => b.onclick = () => this.pad(b));
    $$('#cQuick [data-qe]').forEach(b => b.onclick = () => this.emoji(b.dataset.qe));
    $$('#reactStrip button').forEach(b => b.onclick = () => this.emoji(b.dataset.e));
    $('#cUnlock').onclick = () => { Sound.init(); setTimeout(() => { Sound.fx.pop(); this.unlockBar(); }, 120); };
    document.addEventListener('click', (e) => { const m = $('#tMenu'); if (m && !m.contains(e.target)) m.remove(); });
    // keep the message box above the on-screen keyboard on phones
    if (window.visualViewport) { const fit = () => { const vv = visualViewport, p = $('#chatPanel'); if (!p || !this.open || innerWidth > 1000) { if (p) { p.style.bottom = ''; p.style.height = ''; } return; } p.style.bottom = Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'; p.style.height = Math.min(vv.height - 12, innerHeight * 0.72) + 'px'; this.scroll(true); }; visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); this.fit = fit; }
    this.fxBtn();
  },
  fxBtn() { const b = $('#cFx'); if (b) { b.textContent = this.fxOff ? '🔕' : '🔔'; b.title = this.fxOff ? 'Reaction effects & sounds are OFF (click to enable)' : 'Reaction effects & sounds are ON (click to mute)'; } },
  // A small chip on every screen while the browser is still blocking sound: one tap turns it on.
  sndChip() { let c = $('#sndChip'); const need = App.s && App.s.me && typeof Sound !== 'undefined' && Sound.state !== 'running' && !this.fxOff; if (!need) { if (c) c.remove(); return; } if (!c) { c = document.createElement('button'); c.id = 'sndChip'; c.textContent = '🔈 Tap to turn sound on'; c.onclick = () => { Sound.init(); setTimeout(() => { Sound.fx.pop(); this.sndChip(); }, 150); }; document.body.appendChild(c); } },
  unlockBar() { const u = $('#cUnlock'); if (u) u.classList.toggle('hidden', typeof Sound === 'undefined' || Sound.state === 'running' || !this.open); },
  // one-tap sound pads: the sound plays for everybody in the room (and you hear it at once)
  pad(b) {
    const now = Date.now(); Sound.init(); if (now < this.coolUntil) return toast('⏳ One sound per second, friend!', 'warn');
    this.coolUntil = now + 1000; $$('#cPads .pad').forEach(x => x.classList.add('cool')); setTimeout(() => $$('#cPads .pad').forEach(x => x.classList.remove('cool')), 1000);
    App.send({ t: 'sfx', kind: b.dataset.sfx });
  },
  emoji(e, target) { Sound.init(); App.send({ t: 'react', emoji: e, target: target || undefined }); },
  sync() { // show the dock only inside a room
    const root = $('#chatRoot'); if (!root) return; const inRoom = !!(App.s && App.s.me); root.classList.toggle('hidden', !inRoom); if (!inRoom) { this.msgs = []; this.unread = 0; this.last = {}; this.toggle(false); return; }
    const to = $('#cTo'); const opts = '<option value="">To everyone</option>' + TEAMS.filter(t => (App.s.teams.find(x => x.id === t.id) || {}).active !== false).map(t => `<option value="${t.id}">To ${t.id}</option>`).join(''); const sig = App.s.teams.filter(x => x.active !== false).length; if (to.dataset.built !== String(sig)) { to.innerHTML = opts; to.dataset.built = String(sig); }
    const on = App.s.members.filter(m => m.connected); $('#cOnline').textContent = `${on.length} online`;
    $('#cStack').innerHTML = on.slice(0, 6).map(m => { const T = m.teamId && TM[m.teamId]; return `<span class="cst" title="${esc(m.name)}${m.teamId ? ' · ' + m.teamId : ''}">${T ? Art.logo(T, 24) : esc((m.name || '?')[0].toUpperCase())}</span>`; }).join('');
    if (this.open && this.people) this.drawPeople(); this.unlockBar(); this.sndChip();
  },
  toggle(v) { this.open = v === undefined ? !this.open : v; const p = $('#chatPanel'); if (!p) return; p.classList.toggle('hidden', !this.open); $('#chatFab').classList.toggle('away', this.open); document.body.classList.toggle('chat-open', this.open); if (this.open) { this.unread = 0; this.badge(); this.draw(true); this.unlockBar(); setTimeout(() => { $('#cIn') && $('#cIn').focus({ preventScroll: true }); if (this.fit) this.fit(); }, 60); } else { p.style.bottom = ''; p.style.height = ''; } },
  badge() { const b = $('#chatBadge'); if (!b) return; b.textContent = this.unread > 9 ? '9+' : this.unread; b.classList.toggle('hidden', !this.unread); },
  send(text) { text = (text || '').trim(); if (!text) return; Sound.init(); App.send({ t: 'chat', text, to: $('#cTo').value || null }); },
  setHist(msgs) { this.msgs = msgs || []; this.draw(true); },
  add(m) {
    this.msgs.push(m); if (this.msgs.length > 200) this.msgs.shift(); const me = App.s && App.s.me, mine = me && m.from === me.id, myName = me && ((App.s.members.find(x => x.id === me.id) || {}).name || '');
    const mention = m.k === 'msg' && !mine && myName && new RegExp('@' + reEsc(myName), 'i').test(m.text);
    if (this.open) { this.draw(); if (m.k === 'msg' && !mine && !this.fxOff) Sound.fx.pop(); } else if (m.k === 'msg' && !mine) { this.unread++; this.badge(); if (!this.fxOff) Sound.fx.pop(); }
    if (mention) { toast(`💬 ${m.name} mentioned you: ${m.text.slice(0, 60)}`); if (!this.fxOff) Sound.fx.bell(); }
    // an emoji-only message also pops up over the sender's franchise owner
    if (m.k === 'msg' && emojiOnly(m.text) && !this.fxOff && m.teamId) this.bubble(m.teamId, m.text.trim().slice(0, 8), m.name, null);
  },
  scroll(force) { const l = $('#cList'); if (l && (force || l.scrollHeight - l.scrollTop - l.clientHeight < 90)) l.scrollTop = l.scrollHeight; },
  avatar(m) { const T = m.teamId && TM[m.teamId]; return T ? `<span class="cav">${Art.logo(T, 30)}</span>` : `<span class="cav plain">${esc((m.name || '?')[0].toUpperCase())}</span>`; },
  draw(force) {
    const l = $('#cList'); if (!l) return; const me = App.s && App.s.me && App.s.me.id, myName = App.s ? ((App.s.members.find(x => x.id === me) || {}).name || '') : '';
    const wasBottom = l.scrollHeight - l.scrollTop - l.clientHeight < 90; let lastFrom = null;
    l.innerHTML = this.msgs.map(m => {
      if (m.k === 'sys') { lastFrom = null; return `<div class="csys">${esc(m.text)}</div>`; }
      const T = m.teamId && TM[m.teamId], mine = m.from === me, first = lastFrom !== m.from; lastFrom = m.from;
      const ment = myName && !mine && new RegExp('@' + reEsc(myName), 'i').test(m.text), big = emojiOnly(m.text);
      const txt = esc(m.text).replace(/@([\w]+)/g, '<b class="cment">@$1</b>'), time = new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `<div class="crow ${mine ? 'mine' : ''}">${mine ? '' : (first ? this.avatar(m) : '<span class="cav ghost"></span>')}<div class="cbub ${ment ? 'ment' : ''} ${big ? 'big' : ''}" ${mine && T ? `style="--bc:${T.primary}"` : ''}>${first && !mine ? `<div class="cmeta"><b style="${T ? `color:${T.accent}` : ''}">${esc(m.name)}</b>${T ? `<span class="ctm">${m.teamId}</span>` : ''}${m.to ? `<span class="cto">→ ${m.to}</span>` : ''}</div>` : (m.to ? `<div class="cmeta"><span class="cto">→ ${m.to}</span></div>` : '')}<div class="cbody">${txt}</div><div class="ctime">${time}</div></div></div>`;
    }).join('') || '<div class="cempty"><div style="font-size:40px">💬</div>No messages yet.<br>Say hi, hit a <b>sound pad</b>, or tap an owner in the hall to send them an emoji!</div>';
    if (force || wasBottom) l.scrollTop = l.scrollHeight;
  },
  drawPeople() {
    const box = $('#cPeople'); if (!box) return; box.classList.toggle('hidden', !this.people); if (!this.people || !App.s) return; const s = App.s, host = s.me.isHost;
    box.innerHTML = s.members.map(m => { const T = m.teamId && TM[m.teamId], r = this.last[m.id]; return `<div class="prow"><span class="pdot" style="background:${m.connected ? '#2ecc71' : '#666'}"></span>${T ? Art.logo(T, 20) : ''}<b>${esc(m.name)}</b>${m.id === s.hostId ? '<span class="chip warn">HOST</span>' : ''}<span class="mut" style="font-size:11px">${m.teamId || 'no team'}</span>${r && Date.now() - r.at < 90000 ? `<span class="plast" title="their latest reaction">${r.e}</span>` : ''}${m.muted ? '<span class="chip bad">muted</span>' : ''}<span class="grow"></span>${host && m.id !== s.me.id ? `<button class="btn sm" data-mute="${m.id}" data-on="${m.muted ? 0 : 1}">${m.muted ? '🔊 Unmute' : '🔇 Mute'}</button>` : ''}</div>`; }).join('');
    $$('[data-mute]', box).forEach(b => b.onclick = () => App.send({ t: 'mute', memberId: b.dataset.mute, on: b.dataset.on === '1' }));
  },

  // ---- incoming reactions ----
  // Where the sender's franchise owner sits on screen (auction hall only).
  anchor(teamId) {
    const st = teamId && App.view === 'auction' ? $('#st-' + teamId) : null; if (!st) return null; const r = st.getBoundingClientRect();
    // off screen (phone hall scrolled, or covered by the side panel): no anchor, the reaction is shown in the top banner instead
    return r.width && r.bottom > 40 && r.top < innerHeight - 40 && r.right > 0 && r.left < innerWidth ? { st, r } : null;
  },
  // A big bubble over the sender's owner (drawn in a fixed top layer, so no panel can clip it), a glow on the owner, and a badge that stays for a few seconds.
  bubble(teamId, icon, label, anim) {
    const layer = $('#fxLayer'); if (!layer) return; const T = teamId && TM[teamId], a = this.anchor(teamId), b = document.createElement('div'); b.className = 'ebub2' + (a ? '' : ' free');
    b.innerHTML = `<div class="eb-e">${esc(icon)}</div><div class="eb-n">${T ? Art.logo(T, 16) : ''}<span>${esc(label)}</span></div>`;
    if (a) { const below = a.r.top < 120; b.style.left = Math.max(60, Math.min(innerWidth - 60, a.r.left + a.r.width / 2)) + 'px'; b.style.top = (below ? a.r.top + a.r.height * 0.55 : a.r.top + 6) + 'px'; b.classList.toggle('below', below); }
    layer.appendChild(b); setTimeout(() => b.remove(), 2800);
    // phones: the owners are tiny and often under the chat sheet, so every reaction also shows as a clear pill at the top of the screen
    if (innerWidth <= 1000 || !a) { const old = $('#rpill'); if (old) old.remove(); const p = document.createElement('div'); p.id = 'rpill'; p.innerHTML = `<span>${esc(icon)}</span><b>${esc(label)}</b>${T ? `<i>${esc(teamId)}</i>` : ''}`; layer.appendChild(p); setTimeout(() => p.remove(), 2600); b.classList.add('small'); }
    if (a) {
      const st = a.st; st.classList.add('reacting'); setTimeout(() => st.classList.remove('reacting'), 1800);
      const old = st.querySelector('.rbadge'); if (old) old.remove(); const rb = document.createElement('div'); rb.className = 'rbadge'; rb.textContent = icon; st.appendChild(rb); setTimeout(() => rb.remove(), 6000);
      if (anim && typeof Hall !== 'undefined') Hall.setAnim(teamId, anim, 2000);
    }
  },
  // Every emoji has a sound; throttled so a flood of reactions is not deafening.
  playFor(emoji) { const now = Date.now(); if (now - this.lastSnd < 250) return; this.lastSnd = now; Sound.init(); const f = Sound.fx[EMO_SFX[emoji] || 'pop'] || Sound.fx.pop; f(); },
  burst(kind, emoji) {
    const layer = $('#fxLayer'); if (!layer) return; const n = kind === 'confetti' ? 34 : 10, cols = ['#ffd75e', '#ff5d73', '#4da3ff', '#2ecc71', '#b57bff', '#fff'];
    for (let i = 0; i < n; i++) { const d = document.createElement('div'); d.className = kind === 'confetti' ? 'conf' : 'fxr'; if (kind === 'confetti') d.style.background = cols[i % cols.length]; else d.textContent = emoji; d.style.left = (Math.random() * 100) + '%'; d.style.animationDelay = (Math.random() * 0.5) + 's'; d.style.setProperty('--r', (Math.random() * 720 - 360) + 'deg'); layer.appendChild(d); setTimeout(() => d.remove(), 3600); }
  },
  react(p) {
    this.last[p.from] = { e: p.sfx ? ((SFX.find(x => x[0] === p.sfx) || [])[1] || '🔊') : p.emoji, at: Date.now() }; if (this.open && this.people) this.drawPeople();
    if (p.sfx) {
      const k = SFX.find(x => x[0] === p.sfx), icon = k ? k[1] : '🔊'; toast(`${icon} ${p.name}: ${k ? k[2] : p.sfx}!`); if (this.fxOff) return;
      this.float(icon, p, null); this.bubble(p.teamId, icon, p.name + ' · ' + (k ? k[2] : p.sfx), p.sfx === 'boo' ? 'outbid' : 'celebrate'); Sound.init(); (Sound.fx[p.sfx] || Sound.fx.cheer)();
      if (p.sfx === 'airhorn') { document.body.classList.add('shake'); setTimeout(() => document.body.classList.remove('shake'), 600); } if (p.sfx === 'cheer' || p.sfx === 'clap') this.burst('confetti');
      return;
    }
    if (this.fxOff) return; const mineT = App.s && App.s.me && App.s.teams.find(t => t.id === p.target && t.memberId === App.s.me.id);
    this.float(p.emoji, p, p.target);
    // a reaction aimed at a franchise pops up over that owner; otherwise over the sender's own owner
    const at = p.target || p.teamId; this.bubble(at, p.emoji, p.target ? `${p.name} → ${p.target}` : p.name, EMO_STATE[p.emoji] || 'celebrate');
    this.playFor(p.emoji); if (BURST[p.emoji]) this.burst(BURST[p.emoji], p.emoji);
    if (mineT) toast(`${p.emoji} ${p.name} sent you a reaction`);
  },
  float(emoji, p, target) {
    const layer = $('#fxLayer'); if (!layer) return; const n = document.createElement('div'); n.className = 'fxe'; n.innerHTML = `${emoji}<small>${esc(p.name)}</small>`;
    const a = this.anchor(target || p.teamId); let x, y;
    if (a) { x = a.r.left + a.r.width / 2 + (Math.random() - 0.5) * 30; y = a.r.top + a.r.height / 2; } else { x = 40 + Math.random() * Math.min(260, innerWidth - 120); y = innerHeight - 160; }
    n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px'); layer.appendChild(n); setTimeout(() => n.remove(), 3200);
  },
  // Tap a franchise owner in the hall to aim an emoji (or a message) at them.
  targetMenu(teamId, el) {
    const old = $('#tMenu'); if (old) old.remove(); const T = TM[teamId], t = App.s.teams.find(x => x.id === teamId), who = t.memberId ? (App.s.members.find(m => m.id === t.memberId) || {}).name : 'AI owner';
    const m = document.createElement('div'); m.id = 'tMenu'; const r = el.getBoundingClientRect();
    m.innerHTML = `<div class="tmh" style="border-color:${T.primary}"><b>${T.id}</b> · ${esc(who)}</div><div class="tme">${['🔥', '😱', '😂', '👏', '😡', '🤑', '💀', '🤡', '🥶', '🙌', '👎', '😏'].map(e => `<button data-e="${e}">${e}</button>`).join('')}</div><button class="btn sm" id="tmMsg" style="width:100%;margin-top:4px">💬 Message ${esc(who)}</button>`;
    m.style.left = Math.max(6, Math.min(innerWidth - 230, r.left + r.width / 2 - 110)) + 'px'; m.style.top = Math.max(60, Math.min(innerHeight - 150, r.top - 6)) + 'px'; document.body.appendChild(m);
    $$('button[data-e]', m).forEach(b => b.onclick = (ev) => { ev.stopPropagation(); this.emoji(b.dataset.e, teamId); });
    $('#tmMsg').onclick = (ev) => { ev.stopPropagation(); m.remove(); this.toggle(true); $('#cTo').value = teamId; const i = $('#cIn'); i.value = t.memberId ? `@${who} ` : ''; i.focus(); };
  },
};
Chat.init();
