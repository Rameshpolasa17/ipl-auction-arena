// Original SVG art: fictional owner characters, franchise-inspired logo marks, jerseys, auctioneer.
// None of this depicts a real person or reproduces an official logo.
const Art = (() => {
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function logo(t, size = 40) {
    const id = 'lg' + t.id + size;
    const motif = {
      CSK: '<path d="M20 9l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z" fill="SEC"/>', MI: '<circle cx="20" cy="20" r="9" fill="none" stroke="SEC" stroke-width="3"/><path d="M14 20h12M20 14v12" stroke="SEC" stroke-width="2"/>',
      RCB: '<path d="M10 28l5-14 5 8 5-8 5 14z" fill="SEC"/>', KKR: '<path d="M20 8l9 6v9l-9 8-9-8v-9z" fill="SEC"/>',
      SRH: '<circle cx="20" cy="22" r="7" fill="SEC"/><path d="M20 8v5M9 22h4M27 22h4M12 14l3 3M28 14l-3 3" stroke="SEC" stroke-width="2"/>', RR: '<path d="M12 12l8 16 8-16-8 5z" fill="SEC"/>',
      DC: '<path d="M10 28V14l10 6 10-6v14l-10-6z" fill="SEC"/>', PBKS: '<path d="M12 30l8-20 8 20-8-6z" fill="SEC"/>',
      GT: '<path d="M20 8l10 5v8c0 5-4 8-10 11-6-3-10-6-10-11v-8z" fill="SEC" opacity=".9"/>', LSG: '<path d="M10 26l6-14 4 8 4-8 6 14-10-4z" fill="SEC"/>',
    }[t.id] || '';
    return `<svg class="logo" viewBox="0 0 40 40" width="${size}" height="${size}" aria-label="${esc(t.name)} mark"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.primary}"/><stop offset="1" stop-color="${t.secondary}"/></linearGradient></defs><path d="M20 2l16 6v12c0 9-7 15-16 18C11 35 4 29 4 20V8z" fill="url(#${id})" stroke="${t.accent}" stroke-width="1.5"/>${motif.replace(/SEC/g, t.ink === '#ffffff' ? t.accent : t.secondary)}<text x="20" y="34" text-anchor="middle" font-family="Arial Black,Impact,sans-serif" font-weight="900" font-size="${t.id.length > 3 ? 7 : 8.5}" fill="${t.ink}" stroke="rgba(0,0,0,.45)" stroke-width=".6" paint-order="stroke">${t.id}</text></svg>`;
  }

  // Owner at a table. States are driven from CSS via [data-state] on .owner.
  function owner(t) {
    const o = t.owner, P = t.primary, S = t.secondary, ink = t.ink;
    const hair = {
      short: `<path d="M34 42c0-12 8-17 16-17s16 5 16 17c-4-6-10-8-16-8s-12 2-16 8z" fill="${o.hair}"/>`,
      long: `<path d="M33 46c-2-16 6-22 17-22s19 6 17 22c0 8 1 14 3 18-6 1-8-4-8-12-3-6-8-8-12-8s-9 2-12 8c0 8-2 13-8 12 2-4 3-10 3-18z" fill="${o.hair}"/>`,
      spiky: `<path d="M34 42l-2-12 7 4 3-10 6 8 6-8 3 10 7-4-2 12c-4-6-10-8-16-8s-12 2-12 8z" fill="${o.hair}"/>`,
      bun: `<circle cx="50" cy="22" r="7" fill="${o.hair}"/><path d="M34 42c0-12 8-17 16-17s16 5 16 17c-4-6-10-8-16-8s-12 2-16 8z" fill="${o.hair}"/>`,
      bald: `<path d="M35 40c3-9 9-12 15-12s12 3 15 12c-4-3-9-4-15-4s-11 1-15 4z" fill="${o.hair}" opacity=".35"/>`,
    }[o.hairStyle];
    const cap = o.cap ? `<path d="M32 40c1-14 9-18 18-18s17 4 18 18z" fill="${S}"/><path d="M60 40h14c0 3-7 5-14 4z" fill="${S}"/><text x="50" y="36" text-anchor="middle" font-size="7" font-weight="900" fill="${ink}" font-family="Arial Black,sans-serif">${t.id.slice(0, 2)}</text>` : '';
    const glasses = o.glasses ? `<g fill="none" stroke="#111" stroke-width="1.4"><circle cx="43" cy="49" r="5"/><circle cx="57" cy="49" r="5"/><path d="M48 49h4"/></g>` : '';
    const beard = o.beard ? `<path d="M36 52c0 14 6 18 14 18s14-4 14-18c-2 6-6 9-14 9s-12-3-14-9z" fill="${o.hair}"/>` : '';
    return `<svg class="owner-svg" viewBox="0 0 120 120" role="img" aria-label="Fictional owner of ${esc(t.name)}">
  <g class="asst"><circle cx="100" cy="66" r="8" fill="#c9966b"/><path d="M88 100l2-22q10-8 20 0l2 22z" fill="${S}"/><path d="M93 62q7-8 14 0" fill="#222"/></g>
  <g class="bubble-dots"><rect x="78" y="40" rx="6" width="30" height="14" fill="#fff"/><circle cx="87" cy="47" r="2" fill="#333"/><circle cx="93" cy="47" r="2" fill="#333"/><circle cx="99" cy="47" r="2" fill="#333"/></g>
  <g class="body">
    <path d="M18 120l3-34q8-12 29-12t29 12l3 34z" fill="${P}"/><path d="M36 76l14 14 14-14" fill="none" stroke="${S}" stroke-width="5"/><path d="M21 96l58 0" stroke="${S}" stroke-width="3" opacity=".7"/>
    <text x="50" y="108" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="9" fill="${ink}" opacity=".85">${t.id}</text>
    <g class="arm-l"><path d="M26 82q-8 10-6 24" stroke="${P}" stroke-width="10" stroke-linecap="round" fill="none"/><circle cx="20" cy="107" r="5" fill="${o.skin}"/></g>
    <g class="arm-r"><path d="M74 82q8 10 6 24" stroke="${P}" stroke-width="10" stroke-linecap="round" fill="none"/><circle cx="80" cy="107" r="5" fill="${o.skin}"/>
      <g class="paddle"><rect x="77" y="76" width="4" height="30" fill="#6b4a2a" rx="1"/><circle cx="79" cy="68" r="13" fill="#fff" stroke="${P}" stroke-width="3"/><text x="79" y="72" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="10" fill="${P}">${t.id.slice(0, 3)}</text></g></g>
  </g>
  <g class="head">
    <rect x="45" y="64" width="10" height="9" fill="${o.skin}"/>
    <ellipse cx="50" cy="50" rx="15" ry="17" fill="${o.skin}"/>
    ${hair}${beard}${cap}
    <g class="eyes"><circle cx="43.5" cy="49" r="1.9" fill="#111"/><circle cx="56.5" cy="49" r="1.9" fill="#111"/></g>${glasses}
    <g class="brows" stroke="#222" stroke-width="1.6" stroke-linecap="round"><path class="brow-l" d="M39 43l8-1"/><path class="brow-r" d="M53 42l8 1"/></g>
    <path class="m m-neutral" d="M44 59q6 2 12 0" stroke="#5b2a20" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <path class="m m-smile" d="M43 58q7 7 14 0" stroke="#5b2a20" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <ellipse class="m m-open" cx="50" cy="60" rx="5" ry="4.5" fill="#5b1a14"/>
    <path class="m m-frown" d="M44 62q6-5 12 0" stroke="#5b2a20" stroke-width="1.8" fill="none" stroke-linecap="round"/>
    <path class="sweat" d="M66 40q3 5 0 8q-3-3 0-8z" fill="#7fd4ff"/>
  </g>
</svg>`;
  }

  function jersey(t, name, size = 120) {
    const last = (name || '').split(' ').slice(-1)[0].toUpperCase().slice(0, 11);
    const P = t ? t.primary : '#3a3f4b', S = t ? t.secondary : '#59606e', ink = t ? t.ink : '#fff';
    return `<svg viewBox="0 0 120 130" width="${size}" height="${size * 130 / 120}" class="jersey"><path d="M38 8l-30 16 12 22 14-7v78h72V39l14 7 12-22L82 8c-4 8-10 12-22 12S42 16 38 8z" transform="translate(-0,0) scale(.9) translate(7,4)" fill="${P}" stroke="rgba(255,255,255,.25)" stroke-width="2"/><path d="M45 14c4 6 9 9 15 9s11-3 15-9" fill="none" stroke="${S}" stroke-width="5" transform="scale(.9) translate(7,4)"/><path d="M20 42l14-7M100 42l-14-7" stroke="${S}" stroke-width="6" transform="scale(.9) translate(7,4)"/><text x="60" y="62" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="${last.length > 8 ? 9 : 11}" fill="${ink}">${esc(last)}</text><text x="60" y="95" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="34" fill="${ink}" opacity=".9">${t ? t.id.slice(0, 1) : '?'}</text></svg>`;
  }

  function auctioneer() {
    return `<svg class="auct-svg" viewBox="0 0 140 150" aria-label="Auctioneer">
  <rect x="10" y="118" width="120" height="30" rx="4" fill="#2a1d12" stroke="#d4af37" stroke-width="2"/><text x="70" y="138" text-anchor="middle" font-family="Arial Black,sans-serif" font-size="11" fill="#d4af37">AUCTIONEER</text>
  <path d="M30 118l4-34q16-12 36-12t36 12l4 34z" fill="#111827"/><path d="M58 76l12 22 12-22" fill="#fff"/><path d="M66 78l4 6 4-6-4-3z" fill="#c1121f"/>
  <g class="a-head"><ellipse cx="70" cy="48" rx="17" ry="19" fill="#c68a5a"/><path d="M52 44c0-14 8-20 18-20s18 6 18 20c-4-6-10-9-18-9s-14 3-18 9z" fill="#222"/><circle cx="63" cy="49" r="2" fill="#111"/><circle cx="77" cy="49" r="2" fill="#111"/><path class="a-mouth" d="M62 59q8 5 16 0" stroke="#5b2a20" stroke-width="2" fill="none" stroke-linecap="round"/><g fill="none" stroke="#111" stroke-width="1.5"><circle cx="63" cy="49" r="6"/><circle cx="77" cy="49" r="6"/><path d="M69 49h2"/></g></g>
  <g class="a-arm"><path d="M104 88q12 8 12 -10" stroke="#111827" stroke-width="11" stroke-linecap="round" fill="none"/><g class="gavel"><rect x="112" y="40" width="5" height="40" rx="2" fill="#7a5230"/><rect x="104" y="34" width="21" height="13" rx="3" fill="#a87b45" stroke="#5a3b1c"/></g></g>
  <rect x="96" y="108" width="34" height="6" rx="3" fill="#7a5230"/><circle cx="113" cy="108" r="8" fill="#a87b45"/>
</svg>`;
  }
  return { logo, owner, jersey, auctioneer, esc };
})();
