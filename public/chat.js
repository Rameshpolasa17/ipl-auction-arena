// Room chat + emoji interactions: text chat, quick phrases, floating emoji reactions, taunts/cheers aimed at a franchise owner, sound effects.
const EMOJIS = ['🔥', '😱', '😂', '👏', '😡', '🤑', '🥶', '💀', '🎉', '🙌', '😎', '🤔', '😭', '🤝', '💪', '🏏', '🏆', '🚀', '🤯', '😴', '👀', '🐐', '🤡', '💸', '👑', '🫡', '😏', '🥳', '🙈', '😤', '👎', '❤️'];
const QUICK = ['🔥', '😱', '😂', '👏', '🤑', '💀'];
const PHRASES = ['Too expensive! 😱', 'Bid bid bid! 🔥', 'Nice pick! 👏', "Don't do it! 🙅", 'Bluffing? 😏', 'Steal of the day! 🤑', "I'm all in! 💸", 'My purse is crying 😭', 'GG! 🤝', 'Who bid that?? 👀', 'Unbelievable! 🤯', 'Sit down, I got this 😎'];
const SFX = [['cheer', '📣', 'Cheer'], ['clap', '👏', 'Clap'], ['laugh', '😂', 'Laugh'], ['boo', '👎', 'Boo'], ['airhorn', '📯', 'Airhorn'], ['drum', '🥁', 'Drumroll']];
const EMO_STATE = { '😱': 'outbid', '🤯': 'outbid', '😡': 'sad', '💀': 'sad', '😭': 'sad', '👎': 'sad', '🥶': 'sad', '🤡': 'sad', '😴': 'sad', '🙈': 'outbid' };
const reEsc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const Chat = {
  msgs: [], unread: 0, open: false, fxOff: localStorage.getItem('ipl-chatfx') === 'off', people: false, tools: false, toolTab: 'emoji',
  init() {
    const d = document.createElement('div'); d.id = 'chatRoot'; d.className = 'hidden';
    d.innerHTML = `<button id="chatFab" title="Chat &amp; reactions"><span>💬</span><span id="chatBadge" class="hidden"></span></button>
    <div id="reactStrip">${QUICK.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
    <div id="chatPanel" class="hidden" role="dialog" aria-label="Room chat">
      <div class="chead"><div class="ctitle"><b>Room chat</b><small id="cOnline"></small></div><span class="grow"></span>
        <button id="cPpl" title="Who is here">👥</button><button id="cFx" title=""></button><button id="cClose" title="Close">✕</button></div>
      <div id="cPeople" class="hidden"></div>
      <div id="cList"></div>
      <div id="cTools" class="hidden">
        <div class="ctabs"><button data-tt="emoji" class="on">😊 Emoji</button><button data-tt="sfx">🔊 Sounds</button><button data-tt="phr">⚡ Quick lines</button></div>
        <div class="cpane" id="cpEmoji">${EMOJIS.map(e => `<button data-ins="${e}">${e}</button>`).join('')}</div>
        <div class="cpane hidden" id="cpSfx">${SFX.map(([k, i, n]) => `<button data-sfx="${k}"><span>${i}</span>${n}</button>`).join('')}</div>
        <div class="cpane hidden" id="cpPhr">${PHRASES.map(p => `<button data-ph>${p}</button>`).join('')}</div>
      </div>
      <div id="cQuick">${QUICK.map(e => `<button data-qe="${e}">${e}</button>`).join('')}<span class="grow"></span><select id="cTo" title="Aim your message at a franchise"></select></div>
      <form id="cForm" autocomplete="off"><button type="button" id="cPlus" title="Emoji, sounds, quick lines">＋</button><input id="cIn" maxlength="240" placeholder="Message everyone…  (@name to mention)"><button class="send" title="Send">➤</button></form>
    </div>
    <div id="fxLayer"></div>`;
    document.body.appendChild(d);
    $('#chatFab').onclick = () => this.toggle(); $('#cClose').onclick = () => this.toggle(false);
    $('#cFx').onclick = () => { this.fxOff = !this.fxOff; localStorage.setItem('ipl-chatfx', this.fxOff ? 'off' : 'on'); this.fxBtn(); };
    $('#cPpl').onclick = () => { this.people = !this.people; this.drawPeople(); };
    $('#cPlus').onclick = () => { this.tools = !this.tools; $('#cTools').classList.toggle('hidden', !this.tools); $('#cPlus').classList.toggle('on', this.tools); this.scroll(true); };
    $$('#cTools .ctabs button').forEach(b => b.onclick = () => { this.toolTab = b.dataset.tt; $$('#cTools .ctabs button').forEach(x => x.classList.toggle('on', x === b)); $('#cpEmoji').classList.toggle('hidden', b.dataset.tt !== 'emoji'); $('#cpSfx').classList.toggle('hidden', b.dataset.tt !== 'sfx'); $('#cpPhr').classList.toggle('hidden', b.dataset.tt !== 'phr'); });
    $('#cForm').onsubmit = (e) => { e.preventDefault(); this.send($('#cIn').value); $('#cIn').value = ''; $('#cIn').focus(); };
    $$('#cpEmoji button').forEach(b => b.onclick = () => { const i = $('#cIn'); i.value += b.dataset.ins; i.focus(); });
    $$('#cpPhr button').forEach(b => b.onclick = () => this.send(b.textContent));
    $$('#cpSfx button').forEach(b => b.onclick = () => App.send({ t: 'sfx', kind: b.dataset.sfx }));
    $$('#cQuick [data-qe]').forEach(b => b.onclick = () => App.send({ t: 'react', emoji: b.dataset.qe }));
    $$('#reactStrip button').forEach(b => b.onclick = () => App.send({ t: 'react', emoji: b.dataset.e }));
    document.addEventListener('click', (e) => { const m = $('#tMenu'); if (m && !m.contains(e.target)) m.remove(); });
    // keep the message box above the on-screen keyboard on phones
    if (window.visualViewport) { const fit = () => { const vv = visualViewport, p = $('#chatPanel'); if (!p || !this.open || innerWidth > 1000) { if (p) { p.style.bottom = ''; p.style.height = ''; } return; } p.style.bottom = Math.max(0, innerHeight - vv.height - vv.offsetTop) + 'px'; p.style.height = Math.min(vv.height - 12, innerHeight * 0.72) + 'px'; this.scroll(true); }; visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); this.fit = fit; }
    this.fxBtn();
  },
  fxBtn() { const b = $('#cFx'); if (b) { b.textContent = this.fxOff ? '🔕' : '🔔'; b.title = this.fxOff ? 'Floating emoji & sounds are OFF (click to enable)' : 'Floating emoji & sounds are ON (click to mute)'; } },
  sync() { // show the dock only inside a room
    const root = $('#chatRoot'); if (!root) return; const inRoom = !!(App.s && App.s.me); root.classList.toggle('hidden', !inRoom); if (!inRoom) { this.msgs = []; this.unread = 0; this.toggle(false); return; }
    const to = $('#cTo'); const opts = '<option value="">To everyone</option>' + TEAMS.filter(t => (App.s.teams.find(x => x.id === t.id) || {}).active !== false).map(t => `<option value="${t.id}">To ${t.id}</option>`).join(''); const sig = App.s.teams.filter(x => x.active !== false).length; if (to.dataset.built !== String(sig)) { to.innerHTML = opts; to.dataset.built = String(sig); }
    $('#cOnline').textContent = `${App.s.members.filter(m => m.connected).length} online`; if (this.open && this.people) this.drawPeople();
  },
  toggle(v) { this.open = v === undefined ? !this.open : v; const p = $('#chatPanel'); if (!p) return; p.classList.toggle('hidden', !this.open); $('#chatFab').classList.toggle('away', this.open); document.body.classList.toggle('chat-open', this.open); if (this.open) { this.unread = 0; this.badge(); this.draw(true); setTimeout(() => { $('#cIn') && $('#cIn').focus({ preventScroll: true }); if (this.fit) this.fit(); }, 60); } else { p.style.bottom = ''; p.style.height = ''; } },
  badge() { const b = $('#chatBadge'); if (!b) return; b.textContent = this.unread > 9 ? '9+' : this.unread; b.classList.toggle('hidden', !this.unread); },
  send(text) { text = (text || '').trim(); if (!text) return; App.send({ t: 'chat', text, to: $('#cTo').value || null }); },
  setHist(msgs) { this.msgs = msgs || []; this.draw(true); },
  add(m) {
    this.msgs.push(m); if (this.msgs.length > 200) this.msgs.shift(); const me = App.s && App.s.me, mine = me && m.from === me.id, myName = me && ((App.s.members.find(x => x.id === me.id) || {}).name || '');
    const mention = m.k === 'msg' && !mine && myName && new RegExp('@' + reEsc(myName), 'i').test(m.text);
    if (this.open) { this.draw(); if (m.k === 'msg' && !mine && !this.fxOff) Sound.fx.pop(); } else if (m.k === 'msg' && !mine) { this.unread++; this.badge(); if (!this.fxOff) Sound.fx.pop(); }
    if (mention) { toast(`💬 ${m.name} mentioned you: ${m.text.slice(0, 60)}`); if (!this.fxOff) Sound.fx.bell(); }
  },
  scroll(force) { const l = $('#cList'); if (l && (force || l.scrollHeight - l.scrollTop - l.clientHeight < 90)) l.scrollTop = l.scrollHeight; },
  avatar(m) { const T = m.teamId && TM[m.teamId]; return T ? `<span class="cav">${Art.logo(T, 30)}</span>` : `<span class="cav plain">${esc((m.name || '?')[0].toUpperCase())}</span>`; },
  draw(force) {
    const l = $('#cList'); if (!l) return; const me = App.s && App.s.me && App.s.me.id, myName = App.s ? ((App.s.members.find(x => x.id === me) || {}).name || '') : '';
    const wasBottom = l.scrollHeight - l.scrollTop - l.clientHeight < 90; let lastFrom = null;
    l.innerHTML = this.msgs.map(m => {
      if (m.k === 'sys') { lastFrom = null; return `<div class="csys">${esc(m.text)}</div>`; }
      const T = m.teamId && TM[m.teamId], mine = m.from === me, first = lastFrom !== m.from; lastFrom = m.from;
      const ment = myName && !mine && new RegExp('@' + reEsc(myName), 'i').test(m.text);
      const txt = esc(m.text).replace(/@([\w]+)/g, '<b class="cment">@$1</b>'), time = new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `<div class="crow ${mine ? 'mine' : ''}">${mine ? '' : (first ? this.avatar(m) : '<span class="cav ghost"></span>')}<div class="cbub ${ment ? 'ment' : ''}" ${mine && T ? `style="--bc:${T.primary}"` : ''}>${first && !mine ? `<div class="cmeta"><b style="${T ? `color:${T.accent}` : ''}">${esc(m.name)}</b>${T ? `<span class="ctm">${m.teamId}</span>` : ''}${m.to ? `<span class="cto">→ ${m.to}</span>` : ''}</div>` : (m.to ? `<div class="cmeta"><span class="cto">→ ${m.to}</span></div>` : '')}<div class="cbody">${txt}</div><div class="ctime">${time}</div></div></div>`;
    }).join('') || '<div class="cempty"><div style="font-size:40px">💬</div>No messages yet.<br>Say hi, or tap an owner in the hall to send them an emoji!</div>';
    if (force || wasBottom) l.scrollTop = l.scrollHeight;
  },
  drawPeople() {
    const box = $('#cPeople'); if (!box) return; box.classList.toggle('hidden', !this.people); if (!this.people || !App.s) return; const s = App.s, host = s.me.isHost;
    box.innerHTML = s.members.map(m => `<div class="prow"><span class="pdot" style="background:${m.connected ? '#2ecc71' : '#666'}"></span><b>${esc(m.name)}</b>${m.id === s.hostId ? '<span class="chip warn">HOST</span>' : ''}<span class="mut" style="font-size:11px">${m.teamId || ''}</span>${m.muted ? '<span class="chip bad">muted</span>' : ''}<span class="grow"></span>${host && m.id !== s.me.id ? `<button class="btn sm" data-mute="${m.id}" data-on="${m.muted ? 0 : 1}">${m.muted ? '🔊 Unmute' : '🔇 Mute'}</button>` : ''}</div>`).join('');
    $$('[data-mute]', box).forEach(b => b.onclick = () => App.send({ t: 'mute', memberId: b.dataset.mute, on: b.dataset.on === '1' }));
  },

  // ---- incoming reactions ----
  // A speech-bubble above a franchise owner's head (their "profile" in the hall) plus a matching owner animation.
  bubble(teamId, icon, label, ms, anim) {
    const st = teamId && $('#st-' + teamId); if (!st) return; const b = document.createElement('div'); b.className = 'ebubble'; b.innerHTML = `<span>${icon}</span><small>${esc(label)}</small>`; st.appendChild(b); setTimeout(() => b.remove(), ms || 2400);
    if (anim && App.view === 'auction' && typeof Hall !== 'undefined') Hall.setAnim(teamId, anim, 1800);
  },
  react(p) {
    if (p.sfx) { const k = SFX.find(x => x[0] === p.sfx), icon = k ? k[1] : '🔊'; if (!this.fxOff) { this.float(icon, p, null); this.bubble(p.teamId, icon, p.name + ' · ' + (k ? k[2] : p.sfx), 2600, p.sfx === 'boo' ? 'outbid' : 'celebrate'); Sound.init(); (Sound.fx[p.sfx] || Sound.fx.cheer)(); } toast(`${icon} ${p.name}: ${k ? k[2] : p.sfx}!`); return; }
    if (this.fxOff) return; this.float(p.emoji, p, p.target); if (!p.target) { Sound.fx.pop(); this.bubble(p.teamId, p.emoji, p.name, 2200, EMO_STATE[p.emoji] || 'celebrate'); }
    if (p.target) {
      Sound.fx.pop(); const st = $('#st-' + p.target);
      if (st) { const b = document.createElement('div'); b.className = 'ebubble'; b.innerHTML = `<span>${p.emoji}</span><small>${esc(p.name)}</small>`; st.appendChild(b); setTimeout(() => b.remove(), 2400); }
      if (App.view === 'auction' && typeof Hall !== 'undefined') Hall.setAnim(p.target, EMO_STATE[p.emoji] || 'celebrate', 1800);
      if (App.s && App.s.me && App.s.teams.find(t => t.id === p.target && t.memberId === App.s.me.id)) toast(`${p.emoji} ${p.name} sent you a reaction`);
    }
  },
  float(emoji, p, target) {
    const layer = $('#fxLayer'); if (!layer) return; const n = document.createElement('div'); n.className = 'fxe'; n.innerHTML = `${emoji}<small>${esc(p.name)}</small>`;
    const src = $('#st-' + (target || p.teamId)); let x, y;
    if (src) { const r = src.getBoundingClientRect(); x = r.left + r.width / 2 + (Math.random() - 0.5) * 30; y = r.top + r.height / 2; } else { x = 40 + Math.random() * Math.min(260, innerWidth - 120); y = innerHeight - 160; }
    n.style.left = x + 'px'; n.style.top = y + 'px'; n.style.setProperty('--dx', (Math.random() * 80 - 40) + 'px'); layer.appendChild(n); setTimeout(() => n.remove(), 3200);
  },
  // Tap a franchise owner in the hall to aim an emoji (or a message) at them.
  targetMenu(teamId, el) {
    const old = $('#tMenu'); if (old) old.remove(); const T = TM[teamId], t = App.s.teams.find(x => x.id === teamId), who = t.memberId ? (App.s.members.find(m => m.id === t.memberId) || {}).name : 'AI owner';
    const m = document.createElement('div'); m.id = 'tMenu'; const r = el.getBoundingClientRect();
    m.innerHTML = `<div class="tmh" style="border-color:${T.primary}"><b>${T.id}</b> · ${esc(who)}</div><div class="tme">${['🔥', '😱', '😂', '👏', '😡', '🤑', '💀', '🤡', '🥶', '🙌', '👎', '😏'].map(e => `<button data-e="${e}">${e}</button>`).join('')}</div><button class="btn sm" id="tmMsg" style="width:100%;margin-top:4px">💬 Message ${esc(who)}</button>`;
    m.style.left = Math.max(6, Math.min(innerWidth - 230, r.left + r.width / 2 - 110)) + 'px'; m.style.top = Math.max(60, Math.min(innerHeight - 150, r.top - 6)) + 'px'; document.body.appendChild(m);
    $$('button[data-e]', m).forEach(b => b.onclick = (ev) => { ev.stopPropagation(); App.send({ t: 'react', emoji: b.dataset.e, target: teamId }); });
    $('#tmMsg').onclick = (ev) => { ev.stopPropagation(); m.remove(); this.toggle(true); $('#cTo').value = teamId; const i = $('#cIn'); i.value = t.memberId ? `@${who} ` : ''; i.focus(); };
  },
};
Chat.init();
