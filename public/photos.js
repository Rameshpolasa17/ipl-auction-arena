// Player photos from Wikipedia (free, CORS-enabled). The match is accepted only when the page describes a cricketer, so common names
// never pull in a stranger's picture. Results (including misses) are cached in localStorage; initials are the fallback.
const Photos = {
  cache: JSON.parse(localStorage.getItem('ipl-ph3') || '{}'), pending: {}, saveT: null, fails: 0,
  url(p) { return p.photo || (this.cache[p.name] || null); },
  save() { clearTimeout(this.saveT); this.saveT = setTimeout(() => { try { localStorage.setItem('ipl-ph3', JSON.stringify(this.cache)); } catch { /* quota */ } }, 800); },
  async fetchOne(title) {
    const r = await fetch('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_')) + '?redirect=true', { headers: { 'Api-User-Agent': 'ipl-auction-arena-friends-game' } });
    if (!r.ok) return null; const j = await r.json(); if (j.type === 'disambiguation') return null;
    if (!/cricket/i.test((j.description || '') + ' ' + (j.extract || '').slice(0, 220))) return null;
    return (j.thumbnail && j.thumbnail.source) || null;
  },
  load(p) {
    if (p.photo) return Promise.resolve(p.photo); const k = p.name;
    if (k in this.cache) return Promise.resolve(this.cache[k] || null);
    if (this.pending[k]) return this.pending[k];
    this.pending[k] = (async () => {
      let u = null; try { u = await this.fetchOne(k) || await this.fetchOne(k + ' (cricketer)'); this.fails = 0; } catch { this.fails++; if (this.fails < 3) { delete this.pending[k]; return null; } }
      this.cache[k] = u || 0; this.save(); delete this.pending[k]; return u;
    })();
    return this.pending[k];
  },
  preload(list) { list.filter(Boolean).slice(0, 12).forEach((p, i) => setTimeout(() => this.load(p), i * 250)); },
  // Swap the initials for the photo everywhere this player is shown as a .pic avatar
  hydrate(p) { this.load(p).then(u => { if (!u) return; $$('.pic[data-pid="' + p.id + '"]').forEach(el => { if (el.querySelector('img')) return; el.innerHTML = `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer">`; }); }); },
  html(p, ini) { const u = this.url(p); return u ? `<img src="${esc(u)}" alt="" referrerpolicy="no-referrer">` : `<span>${ini}</span>`; },
};
