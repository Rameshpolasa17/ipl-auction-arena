// Shared by the server (AI pricing) and the browser (steal alert): a proxy market score and expected price for a player.
(function (root) {
const TIER_MEAN = { 5: 3.0, 4: 2.0, 3: 1.5, 2: 1.2, 1: 1.0 }; // rough "typical price / base" per tier, used only for bargain/value awards

// Market score 0..1 from fields that exist in the official BCCI list. There are NO T20 performance stats in that list, so this is a
// proxy for reputation (reserve price = board's valuation of his standing), recent usage (IPL 2025 matches), role scarcity and age.
// If an imported file supplies p.rating (0-100, e.g. from a stats feed) it replaces the proxy.
function marketScore(p) {
  if (typeof p.rating === 'number') return Math.max(0, Math.min(1, p.rating / 100 + (p.adj || 0)));
  const rep = Math.min(1, p.base / 200);
  const m = p.stats && +p.stats['IPL 2025 matches']; const usage = m ? Math.min(1, m / 14) : 0;
  const pace = /F|M/.test(p.bowling || '');
  const role = p.role === 'WK' ? 0.85 : p.role === 'AR' ? (pace ? 0.95 : 0.8) : p.role === 'BOWL' ? (pace ? 0.75 : 0.6) : 0.55;
  const a = p.age || 28, age = (a <= 22 && !p.capped) ? 0.8 : a <= 31 ? 1 : a <= 34 ? 0.75 : 0.45;
  return 0.5 * rep + 0.22 * usage + 0.18 * role + 0.1 * age + (p.adj || 0);
}
// Expected clearing price as a multiple of base: most players clear at/near base or go unsold; only high-score players
// with real "buzz" (hype, random per lot) become 5-10x lots, and a very rare few exceed 10x (the 15 Cr+ headline buys).
function marketMultiple(D, hype) {
  const star = D > 0.62 && hype > 0.6 ? 1 + (hype - 0.6) * 2.5 * (D - 0.62) / 0.38 * 1.8 : 1;
  return 1 + 4.4 * Math.pow(D, 3.2) * (0.12 + 1.45 * hype) * star;
}


// Budget per squad slot relative to a full 25-man IPL squad: in small-squad games every slot is worth far more.
const slotScale = (rules) => Math.max(0.5, (rules.purse / rules.maxSquad) / (12500 / 21.5));

  // Rough price the room should pay (lakh): the AI's typical clearing price. Used for the steal / overpay badge.
  function fairPrice(p, rules) { const D = marketScore(p), M = marketMultiple(D, 0.2); return Math.round(p.base * (1 + (M - 1) * Math.pow(slotScale(rules), 0.7))); }
  const API = { TIER_MEAN, marketScore, marketMultiple, slotScale, fairPrice };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.Market = API;
})(typeof window !== 'undefined' ? window : globalThis);
