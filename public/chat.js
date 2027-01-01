// Room chat + emoji interactions: text chat, quick phrases, floating emoji reactions, taunts/cheers aimed at a franchise owner, sound effects.
const EMOJIS = ['🔥', '😱', '😂', '👏', '😡', '🤑', '🥶', '💀', '🎉', '🙌', '😎', '🤔', '😭', '🤝', '💪', '🏏', '🏆', '🚀', '🤯', '😴', '👀', '🐐', '🤡', '💸', '👑', '🫡', '😏', '🥳', '🙈', '😤', '👎', '❤️'];
const QUICK = ['🔥', '😱', '😂', '👏', '🤑', '💀'];
const PHRASES = ['Too expensive! 😱', 'Bid bid bid! 🔥', 'Nice pick! 👏', "Don't do it! 🙅", 'Bluffing? 😏', 'Steal of the day! 🤑', "I'm all in! 💸", 'My purse is crying 😭', 'GG! 🤝', 'Who bid that?? 👀', 'Unbelievable! 🤯', 'Sit down, I got this 😎'];
const SFX = [['cheer', '📣', 'Cheer'], ['clap', '👏', 'Clap'], ['laugh', '😂', 'Laugh'], ['boo', '👎', 'Boo'], ['airhorn', '📯', 'Airhorn'], ['drum', '🥁', 'Drumroll']];
const EMO_STATE = { '😱': 'outbid', '🤯': 'outbid', '😡': 'sad', '💀': 'sad', '😭': 'sad', '👎': 'sad', '🥶': 'sad', '🤡': 'sad', '😴': 'sad', '🙈': 'outbid' };

const Chat = {
  msgs: [], unread: 0, open: false, fxOff: localStorage.getItem('ipl-chatfx') === 'off', people: false, emoOpen: false,
  init() {
    const d = document.createElement('div'); d.id = 'chatRoot'; d.className = 'hidden';
    d.innerHTML = `<button id="chatFab" title="Chat &amp; reactions">💬<span id="chatBadge" class="hidden"></span></button>
    <div id="reactStrip">${QUICK.map(e => `<button data-e="${e}">${e}</button>`).join('')}</div>
    <div id="chatPanel" class="hidden"><div class="chead"><b>💬 Room chat</b><span class="grow"></span><button id="cPpl" title="Players">👥</button><button id="cFx" title="Floating emoji &amp; sounds on/off"></button><button id="cClose">✕</button></div>
      <div id="cPeople" class="hidden"></div><div id="cList"></div>
      <div id="cSfx">${QUICK.map(e => `<button data-qe="${e}">${e}</button>`).join('')}<span class="mut" style="align-self:center">|</span>${SFX.map(([k, i, n]) => `<button data-sfx="${k}" title="${n}">${i}<small>${n}</small></button>`).join('')}</div>
      <div id="cPhr">${PHRASES.map(p => `<button>${p}</button>`).join('')}</div>
      <div id="cEmo" class="hidden">${EMOJIS.map(e => `<button data-ins="${e}">${e}</button>`).join('')}</div>
      <form id="cForm" autocomplete="off"><select id="cTo" title="Aim at a franchise"></select><button type="button" id="cEmoBtn" title="Emoji">😊</button><input id="cIn" maxlength="240" placeholder="Say something… (@name to mention)"><button class="send">➤</button></form></div>
    <div id="fxLayer"></div>`;
    document.body.appendChild(d);
    $('#chatFab').onclick = () => this.toggle(); $('#cClose').onclick = () => this.toggle(false);
    $('#cFx').onclick = () => { this.fxOff = !this.fxOff; localStorage.setItem('ipl-chatfx', this.fxOff ? 'off' : 'on'); this.fxBtn(); };
    $('#cPpl').onclick = () => { this.people = !this.people; this.drawPeople(); };
    $('#cEmoBtn').onclick = () => $('#cEmo').classList.toggle('hidden');
    $('#cForm').onsubmit = (e) => { e.preventDefault(); this.send($('#cIn').value); $('#cIn').value = ''; };
    $$('#cEmo button').forEach(b => b.onclick = () => { const i = $('#cIn'); i.value += b.dataset.ins; i.focus(); });
    $$('#cPhr button').forEach(b => b.onclick = () => this.send(b.textContent));
    $$('#cSfx button[data-sfx]').forEach(b => b.onclick = () => App.send({ t: 'sfx', kind: b.dataset.sfx }));
    $$('#cSfx [data-qe]').forEach(b => b.onclick = () => App.send({ t: 'react', emoji: b.dataset.qe }));
    $$('#reactStrip button').forEach(b => b.onclick = () => App.send({ t: 'react', emoji: b.dataset.e }));
    document.addEventListener('click', (e) => { const m = $('#tMenu'); if (m && !m.contains(e.target)) m.remove(); });
    this.fxBtn();
  },
  fxBtn() { const b = $('#cFx'); if (b) { b.textContent = this.fxOff ? '🔕' : '🔔'; b.title = this.fxOff ? 'Reactions & sounds muted (click to enable)' : 'Reactions & sounds on (click to mute)'; } },
  sync() { // show the dock only inside a room
    const root = $('#chatRoot'); if (!root) return; const inRoom = !!(App.s && App.s.me); root.classList.toggle('hidden', !inRoom); if (!inRoom) { this.msgs = []; this.unread = 0; this.toggle(false); return; }
    const to = $('#cTo'); const opts = '<option value="">→ everyone</option>' + TEAMS.filter(t => (App.s.teams.find(x => x.id === t.id) || {}).active !== false).map(t => `<option value="${t.id}">→ ${t.id}</option>`).join(''); const sig = App.s.teams.filter(x => x.active !== false).length; if (to.dataset.built !== String(sig)) { to.innerHTML = opts; to.dataset.built = String(sig); }
    if (this.open) { this.drawPeople(); }
  },
  toggle(v) { this.open = v === undefined ? !this.open : v; const p = $('#chatPanel'); if (!p) return; p.classList.toggle('hidden', !this.open); if (this.open) { this.unread = 0; this.badge(); this.draw(); setTimeout(() => $('#cIn') && $('#cIn').focus(), 50); } },
  badge() { const b = $('#chatBadge'); if (!b) return; b.textContent = this.unread > 9 ? '9+' : this.unread; b.classList.toggle('hidden', !this.unread); },
  send(text) { text = (text || '').trim(); if (!text) return; App.send({ t: 'chat', text, to: $('#cTo').value || null }); },
  setHist(msgs) { this.msgs = msgs || []; this.draw(); },
  add(m) {
    this.msgs.push(m); if (this.msgs.length > 200) this.msgs.shift(); const me = App.s && App.s.me, mine = me && m.from === me.id;
    const mention = m.k === 'msg' && !mine && App.s && new RegExp('@' + (((App.s.members.find(x => x.id === me.id) || {}).name || '§')).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(m.text);
    if (this.open) this.draw(); else if (m.k === 'msg' && !mine) { this.unread++; this.badge(); if (!this.fxOff) Sound.fx.pop(); }
    if (mention) { toast(`💬 ${m.name} mentioned you: ${m.text.slice(0, 60)}`); if (!this.fxOff) Sound.fx.bell(); }
    if (m.k === 'msg' && !this.fxOff && this.open && !mine) Sound.fx.pop();
  },
  draw() {
    const l = $('#cList'); if (!l) return; const me = App.s && App.s.me && App.s.me.id, myName = App.s && ((App.s.members.find(x => x.id === me) || {}).name || '');
    const atBottom = l.scrollHeight - l.scrollTop - l.clientHeight < 60;
    l.innerHTML = this.msgs.map(m => {
      if (m.k === 'sys') return `<div class="csys">${esc(m.text)}</div>`;
      const T = m.teamId && TM[m.teamId], mine = m.from === me, ment = myName && !mine && new RegExp('@' + myName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(m.text);
      const txt = esc(m.text).replace(/@([\w]+)/g, '<b class="cment">@$1</b>'), time = new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `<div class="cmsg ${mine ? 'mine' : ''} ${ment ? 'ment' : ''}"><div class="cmeta"><span class="cname" style="${T ? `background:${T.primary};color:${T.ink}` : ''}">${esc(m.name)}${T ? ' · ' + m.teamId : ''}</span>${m.to ? `<span class="mut">→ ${m.to}</span>` : ''}<span class="mut">${time}</span></div><div class="cbody">${txt}</div></div>`;
    }).join('') || '<div class="mut" style="padding:10px">No messages yet. Say hi, or tap an owner in the hall to send them an emoji!</div>';
    if (atBottom || this.justOpened !== this.open) l.scrollTop = l.scrollHeight; this.justOpened = this.open;
  },
  drawPeople() {
    const box = $('#cPeople'); if (!box) return; box.classList.toggle('hidden', !this.people); if (!this.people || !App.s) return; const s = App.s, host = s.me.isHost;
    box.innerHTML = s.members.map(m => `<div class="row sp" style="padding:3px 0"><span><span style="color:${m.connected ? '#2ecc71' : '#777'}">●</span> <b>${esc(m.name)}</b> ${m.id === s.hostId ? '<span class="chip warn">HOST</span>' : ''}<span class="mut" style="font-size:11px"> ${m.teamId || ''}</span>${m.muted ? ' <span class="chip bad">muted</span>' : ''}</span>${host && m.id !== s.me.id ? `<button class="btn sm" data-mute="${m.id}" data-on="${m.muted ? 0 : 1}">${m.muted ? '🔊 Unmute' : '🔇 Mute'}</button>` : ''}</div>`).join('');
    $$('[data-mute]', box).forEach(b => b.onclick = () => App.send({ t: 'mute', memberId: b.dataset.mute, on: b.dataset.on === '1' }));
  },

  // ---- incoming reactions ----
  react(p) {
    if (p.sfx) { const k = SFX.find(x => x[0] === p.sfx); if (!this.fxOff) { this.float(k ? k[1] : '🔊', p, null); Sound.init(); (Sound.fx[p.sfx] || Sound.fx.cheer)(); } toast(`${k ? k[1] : '🔊'} ${p.name}: ${k ? k[2] : p.sfx}!`); return; }
    if (this.fxOff) return; this.float(p.emoji, p, p.target); if (!p.target) Sound.fx.pop();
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
