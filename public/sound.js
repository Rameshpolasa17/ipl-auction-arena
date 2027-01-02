// Synthesised sound (WebAudio) - no audio files needed, so nothing to license.
const Sound = (() => {
  let ctx = null, master, sfxG, musicG, crowdG, crowdFilter, noiseBuf, musicTimer = null, step = 0, tension = 0;
  const vol = Object.assign({ master: 0.8, sfx: 0.9, music: 0.35, crowd: 0.4, voice: 1 }, JSON.parse(localStorage.getItem('ipl-vol') || '{}'));
  let enabled = localStorage.getItem('ipl-sound') !== 'off', musicOn = localStorage.getItem('ipl-music') !== 'off', voiceOn = localStorage.getItem('ipl-voice') !== 'off';

  // iPhone: WebAudio is muted by the ringer switch unless the page plays 'media'. A silent looping <audio> (started inside a tap) and audioSession=playback make the sounds audible.
  let silent = null;
  function mediaMode() { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; if (!silent) { silent = document.createElement('audio'); silent.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA'; silent.loop = true; silent.setAttribute('playsinline', ''); silent.volume = 0.02; } if (silent.paused) silent.play().catch(() => {}); } catch { /* ignore */ } }
  function init() {
    mediaMode();
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination);
    sfxG = ctx.createGain(); sfxG.connect(master);
    musicG = ctx.createGain(); musicG.connect(master);
    crowdG = ctx.createGain(); crowdG.connect(master);
    const len = ctx.sampleRate * 2; noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); let b0 = 0; for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b0 = 0.97 * b0 + 0.03 * w; d[i] = b0 * 6; }
    applyVol(); startCrowd(); if (musicOn && enabled) startMusic();
  }
  function applyVol() {
    if (!ctx) return; const on = enabled ? 1 : 0;
    master.gain.value = vol.master * on; sfxG.gain.value = vol.sfx; musicG.gain.value = musicOn ? vol.music : 0; crowdG.gain.value = vol.crowd * 0.5;
  }
  function startCrowd() {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    crowdFilter = ctx.createBiquadFilter(); crowdFilter.type = 'bandpass'; crowdFilter.frequency.value = 600; crowdFilter.Q.value = 0.6;
    const g = ctx.createGain(); g.gain.value = 0.25; src.connect(crowdFilter); crowdFilter.connect(g); g.connect(crowdG); src.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.15; const lg = ctx.createGain(); lg.gain.value = 0.1; lfo.connect(lg); lg.connect(g.gain); lfo.start();
  }
  function env(g, t, a, peak, d) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function tone(f, t, dur, type = 'sine', peak = 0.3, dest = sfxG, slide) {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    env(g, t, 0.01, peak, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(t, dur, f, peak = 0.4, type = 'lowpass', dest = sfxG) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; const g = ctx.createGain();
    env(g, t, 0.005, peak, dur); s.connect(fl); fl.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  const ok = () => ctx && enabled && ctx.state !== 'suspended';
  function swell(amount, secs) { if (!ctx) return; const t = ctx.currentTime; crowdFilter.frequency.cancelScheduledValues(t); crowdFilter.frequency.setValueAtTime(crowdFilter.frequency.value, t); crowdFilter.frequency.linearRampToValueAtTime(600 + amount * 900, t + 0.2); crowdFilter.frequency.linearRampToValueAtTime(600, t + secs); crowdG.gain.cancelScheduledValues(t); crowdG.gain.setValueAtTime(crowdG.gain.value, t); crowdG.gain.linearRampToValueAtTime(vol.crowd * (0.5 + amount * 0.7), t + 0.2); crowdG.gain.linearRampToValueAtTime(vol.crowd * 0.5, t + secs); }

  const fx = {
    bid() { if (!ok()) return; const t = ctx.currentTime; noise(t, 0.08, 2500, 0.25, 'highpass'); tone(880, t, 0.12, 'triangle', 0.18, sfxG, 1320); },
    bell() { if (!ok()) return; const t = ctx.currentTime; [1, 2.4, 3.9].forEach((m, i) => tone(660 * m, t, 1.4 - i * 0.3, 'sine', 0.25 / (i + 1))); },
    intro() { if (!ok()) return; const t = ctx.currentTime; tone(220, t, 0.9, 'sawtooth', 0.12, sfxG, 440); tone(330, t + 0.2, 0.7, 'triangle', 0.15); swell(0.4, 2.5); },
    tick() { if (!ok()) return; const t = ctx.currentTime; tone(1200, t, 0.05, 'square', 0.08); },
    final() { if (!ok()) return; const t = ctx.currentTime; tone(520, t, 0.25, 'sawtooth', 0.12); tension = 1; },
    hammer() { if (!ok()) return; const t = ctx.currentTime; noise(t, 0.18, 400, 0.9); tone(110, t, 0.3, 'sine', 0.8, sfxG, 45); noise(t + 0.22, 0.12, 500, 0.5); tone(120, t + 0.22, 0.2, 'sine', 0.5, sfxG, 50); },
    sold(big) { if (!ok()) return; const t = ctx.currentTime; const notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047]; notes.forEach((f, i) => { tone(f, t + 0.35 + i * 0.1, 0.5, 'triangle', 0.22); tone(f / 2, t + 0.35 + i * 0.1, 0.6, 'sawtooth', 0.07); }); swell(big ? 1 : 0.7, big ? 6 : 3.5); if (big) cheer(); },
    unsold() { if (!ok()) return; const t = ctx.currentTime; tone(300, t, 0.5, 'sawtooth', 0.15, sfxG, 150); tone(220, t + 0.25, 0.6, 'sawtooth', 0.12, sfxG, 100); },
    cheer, celebrate() { if (!ok()) return; const t = ctx.currentTime; [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.07, 0.3, 'triangle', 0.15)); },
    pop() { if (!ok()) return; const t = ctx.currentTime; tone(520, t, 0.08, 'sine', 0.12, sfxG, 900); },
    clap() { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 7; i++) noise(t + i * 0.09 + Math.random() * 0.03, 0.06, 1800 + Math.random() * 1200, 0.4, 'bandpass'); swell(0.5, 1.6); },
    boo() { if (!ok()) return; const t = ctx.currentTime; tone(190, t, 1.3, 'sawtooth', 0.22, sfxG, 120); tone(150, t + 0.05, 1.3, 'sawtooth', 0.16, sfxG, 95); noise(t, 1.2, 500, 0.25, 'lowpass', crowdG); },
    laugh() { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 6; i++) tone(520 - i * 28 + (i % 2) * 40, t + i * 0.13, 0.11, 'square', 0.1, sfxG, 420 - i * 20); },
    airhorn() { if (!ok()) return; const t = ctx.currentTime; [0, 0.32, 0.64].forEach((d, i) => { [415, 523, 622].forEach(f => tone(f, t + d, i === 2 ? 0.9 : 0.25, 'sawtooth', 0.13, sfxG)); }); swell(0.8, 2.5); },
    drum() { if (!ok()) return; const t = ctx.currentTime; for (let i = 0; i < 16; i++) { noise(t + i * 0.07, 0.06, 260, 0.35 + i * 0.02); } tone(90, t + 1.12, 0.5, 'sine', 0.7, sfxG, 50); noise(t + 1.12, 0.3, 2000, 0.5, 'bandpass'); },
    pass() { if (!ok()) return; const t = ctx.currentTime; tone(240, t, 0.12, 'triangle', 0.08); },
  };
  function cheer() { if (!ok()) return; const t = ctx.currentTime; noise(t, 2.5, 1800, 0.35, 'bandpass', crowdG); swell(1, 3); }

  // ambient auction-hall music: slow pad + soft pulse. Tension raises tempo/pitch in the final seconds.
  const CH = [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [7, 10, 14, 17]];
  function startMusic() {
    if (musicTimer || !ctx) return;
    musicTimer = setInterval(() => {
      if (!ok() || !musicOn) return; const t = ctx.currentTime + 0.05, root = 55 * Math.pow(2, 2 / 12); const ch = CH[Math.floor(step / 8) % CH.length];
      const n = (s) => root * Math.pow(2, s / 12);
      if (step % 8 === 0) ch.forEach((s, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = n(s) * (i ? 2 : 1); f.type = 'lowpass'; f.frequency.value = 700; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06, t + 0.8); g.gain.linearRampToValueAtTime(0.0001, t + 3.6); o.connect(f); f.connect(g); g.connect(musicG); o.start(t); o.stop(t + 3.8); });
      tone(n(ch[step % 4] + 24), t, 0.25, 'triangle', 0.06 + tension * 0.05, musicG);
      if (step % 2 === 0) tone(n(ch[0] - 12), t, 0.3, 'sine', 0.12, musicG);
      step++; tension = Math.max(0, tension - 0.04);
    }, 450);
  }
  // Auctioneer voice: prefers an Indian/UK/Australian English voice, interrupts itself so calls never queue up behind the bidding.
  let voice = null; const pickVoice = () => { const vs = speechSynthesis.getVoices(); const pri = [/en[-_]IN/i, /India/i, /en[-_]GB/i, /en[-_]AU/i, /^en/i]; for (const r of pri) { const c = vs.filter(v => r.test(v.lang) || r.test(v.name)); if (c.length) { voice = c.find(v => /natural|online|google|male|ravi|prabhat/i.test(v.name)) || c[0]; return; } } };
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  // style: 'bid' = quick crisp call, 'going' = slow & dramatic, 'sold' = loud celebratory
  function speak(text, style = 'bid') {
    if (!enabled || !voiceOn || !('speechSynthesis' in window)) return;
    try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); if (voice) { u.voice = voice; u.lang = voice.lang; } const S = { bid: [1.08, 1.0], going: [0.82, 0.85], sold: [0.9, 1.15], intro: [0.95, 0.95] }[style] || [1, 1]; u.rate = S[0]; u.pitch = S[1]; u.volume = Math.min(1, vol.voice * vol.master); speechSynthesis.speak(u); } catch { /* ignore */ }
  }
  // Browsers suspend audio until/after a tap (and again when the tab sleeps): resume first, then play, so remote reactions are heard.
  for (const k of Object.keys(fx)) { const f = fx[k]; fx[k] = (...a) => { if (!ctx) init(); if (ctx && ctx.state === 'suspended') { ctx.resume().then(() => f(...a)).catch(() => {}); return; } return f(...a); }; }
  return {
    init, fx, speak, vol,
    get state() { return ctx ? ctx.state : 'none'; },
    get enabled() { return enabled; }, get music() { return musicOn; }, get voice() { return voiceOn; },
    setEnabled(v) { enabled = v; localStorage.setItem('ipl-sound', v ? 'on' : 'off'); if (v) { init(); if (musicOn) startMusic(); } else if ('speechSynthesis' in window) speechSynthesis.cancel(); applyVol(); },
    setMusic(v) { musicOn = v; localStorage.setItem('ipl-music', v ? 'on' : 'off'); if (v) { init(); startMusic(); } applyVol(); },
    setVoice(v) { voiceOn = v; localStorage.setItem('ipl-voice', v ? 'on' : 'off'); },
    setVol(k, v) { vol[k] = v; localStorage.setItem('ipl-vol', JSON.stringify(vol)); applyVol(); },
  };
})();
