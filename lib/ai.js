// AI franchise management: personalities + valuation. Pure functions; engine supplies legality.
const PERSONAS = {
  aggressive: { label: 'Aggressive Buyer', blurb: 'Fights hard for star players', mult: 1.22, tier: { 5: 1.3, 4: 1.2, 3: 1, 2: 0.8, 1: 0.7 }, capFrac: 0.62, risk: 0.85, role: {}, overseas: 1.05, uncapped: 0.9 },
  budget: { label: 'Budget Strategist', blurb: 'Hunts for value purchases', mult: 0.86, tier: { 5: 0.8, 4: 0.9, 3: 1.1, 2: 1.2, 1: 1.1 }, capFrac: 0.3, risk: 0.35, role: {}, overseas: 0.9, uncapped: 1.1 },
  star: { label: 'Star Collector', blurb: 'Spends heavily on famous names', mult: 1.15, tier: { 5: 1.5, 4: 1.25, 3: 0.9, 2: 0.6, 1: 0.5 }, capFrac: 0.68, risk: 0.9, role: {}, overseas: 1.15, uncapped: 0.6 },
  bowling: { label: 'Bowling Specialist', blurb: 'Pace and spin first', mult: 1.0, tier: { 5: 1, 4: 1, 3: 1, 2: 1, 1: 1 }, capFrac: 0.45, risk: 0.6, role: { BOWL: 1.4, AR: 1.05, BAT: 0.8, WK: 0.8 }, overseas: 1.0, uncapped: 1.0 },
  batting: { label: 'Batting Specialist', blurb: 'Top-order and finishers', mult: 1.0, tier: { 5: 1, 4: 1, 3: 1, 2: 1, 1: 1 }, capFrac: 0.45, risk: 0.6, role: { BAT: 1.4, WK: 1.2, AR: 1.0, BOWL: 0.8 }, overseas: 1.0, uncapped: 1.0 },
  balanced: { label: 'Balanced Manager', blurb: 'Builds a rounded squad', mult: 1.0, tier: { 5: 1, 4: 1, 3: 1, 2: 1, 1: 1 }, capFrac: 0.42, risk: 0.5, role: {}, overseas: 1.0, uncapped: 1.0 },
  youth: { label: 'Young Talent Hunter', blurb: 'Targets uncapped & emerging', mult: 0.95, tier: { 5: 0.8, 4: 0.9, 3: 1, 2: 1.2, 1: 1.2 }, capFrac: 0.4, risk: 0.55, role: {}, overseas: 0.8, uncapped: 1.6 },
};
const PERSONA_ORDER = ['aggressive', 'budget', 'star', 'bowling', 'batting', 'balanced', 'youth'];
const TIER_VALUE = { 5: 700, 4: 450, 3: 250, 2: 100, 1: 40 }; // lakh at reference scale (125cr / 18 slots)
const ROLE_SHARE = { BAT: 0.3, BOWL: 0.33, AR: 0.25, WK: 0.12 };

function assignPersonas(teamIds, rng) {
  const order = PERSONA_ORDER.slice(); for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  const out = {}; teamIds.forEach((id, i) => { out[id] = order[i % order.length]; });
  return out;
}

function counts(squad, byId) {
  const c = { BAT: 0, BOWL: 0, AR: 0, WK: 0, overseas: 0, n: squad.length };
  for (const s of squad) { const p = byId[s.pid]; if (!p) continue; c[p.role]++; if (p.overseas) c.overseas++; }
  return c;
}

const TIER_MEAN = { 5: 3.0, 4: 2.0, 3: 1.5, 2: 1.2, 1: 1.0 }; // rough "typical price / base" per tier, used only for bargain/value awards

// Market score 0..1 from fields that exist in the official BCCI list. There are NO T20 performance stats in that list, so this is a
// proxy for reputation (reserve price = board's valuation of his standing), recent usage (IPL 2025 matches), role scarcity and age.
// If an imported file supplies p.rating (0-100, e.g. from a stats feed) it replaces the proxy.
function marketScore(p) {
  if (typeof p.rating === 'number') return Math.max(0, Math.min(1, p.rating / 100));
  const rep = Math.min(1, p.base / 200);
  const m = p.stats && +p.stats['IPL 2025 matches']; const usage = m ? Math.min(1, m / 14) : 0;
  const pace = /F|M/.test(p.bowling || '');
  const role = p.role === 'WK' ? 0.85 : p.role === 'AR' ? (pace ? 0.95 : 0.8) : p.role === 'BOWL' ? (pace ? 0.75 : 0.6) : 0.55;
  const a = p.age || 28, age = (a <= 22 && !p.capped) ? 0.8 : a <= 31 ? 1 : a <= 34 ? 0.75 : 0.45;
  return 0.5 * rep + 0.22 * usage + 0.18 * role + 0.1 * age;
}
// Expected clearing price as a multiple of base: most players clear at/near base or go unsold; only high-score players
// with real "buzz" (hype, random per lot) become 5-10x lots, and a very rare few exceed 10x (the 15 Cr+ headline buys).
function marketMultiple(D, hype) {
  const star = D > 0.62 && hype > 0.6 ? 1 + (hype - 0.6) * 2.5 * (D - 0.62) / 0.38 * 1.8 : 1;
  return 1 + 4.4 * Math.pow(D, 3.2) * (0.12 + 1.45 * hype) * star;
}

// Returns the most the AI team is willing to pay for this player (lakh), clamped to what is legal & prudent.
// ctx.hype (0..1, one random draw per lot shared by all teams) is the lot's buzz; each franchise then adds its own view,
// need-for-role and personality, and may simply not be interested.
// Budget per squad slot relative to a full 25-man IPL squad: in small-squad games every slot is worth far more.
const slotScale = (rules) => Math.max(0.5, (rules.purse / rules.maxSquad) / (12500 / 21.5));
function valuation(ctx, rng) {
  const { persona, player: p, team, rules, byId, maxLegal, hype = 0.2, round = 1 } = ctx;
  const per = PERSONAS[persona], c = counts(team.squad, byId);
  const D = marketScore(p), M = marketMultiple(D, hype);
  // ~1 in 5 lots is simply cold (age, form, fit): almost no franchise bids, whoever the player is.
  const cold = hype < 0.012 && rules.coldLots !== false ? 0.1 : 1;
  const interest = Math.max(0.01, Math.min(0.95, (0.01 + 0.95 * Math.pow(D, 2.3) + 0.12 * hype) * cold));
  const target = Math.ceil(rules.minSquad * ROLE_SHARE[p.role]), need = target - c[p.role];
  let pi = interest * (need > 0 ? 1.15 : need <= -2 ? 0.55 : 1) * (p.overseas && c.overseas >= rules.maxOverseas - 1 && p.tier < 4 ? 0.5 : 1);
  pi *= 1 + ((per.role[p.role] || 1) - 1) * 0.5 + (!p.capped ? (per.uncapped - 1) * 0.3 : 0) + ((per.tier[p.tier] || 1) - 1) * 0.2;
  const mustLeft = Math.max(0, rules.minSquad - c.n);
  let v;
  if (rng() > pi) v = p.base * (0.5 + rng() * 0.45);                       // not interested: below base, will not open
  else {
    const spread = 0.9 - 0.5 * Math.min(1, D / 0.9);                      // stars: franchises agree more, so more of them stay in the bidding
    let f = (1 - spread / 2) + rng() * spread;                            // this team's own view
    f *= 1 + (per.mult - 1) * 0.3;
    if (need > 0) f *= 1 + Math.min(0.2, 0.07 * need);
    if (p.role === 'WK' && c.WK >= 3) f *= 0.5;
    v = p.base * (1 + (M - 1) * f * Math.pow(slotScale(rules), 0.7));
  }
  // Squad-completion pressure: in the accelerated round, teams short of the minimum squad will take players at base.
  if (round === 2 && mustLeft > 0 && rng() < 0.85) v = Math.max(v, p.base);
  const prudent = Math.max(maxLegal, 0) * Math.min(1, per.capFrac + (mustLeft <= 1 ? 0.35 : 0));
  v = Math.min(v, prudent, rules.purse * Math.max(0.2, 1.2 / rules.maxSquad));
  v *= 0.93 + rng() * 0.07;                                               // break ties between franchises that hit the same cap
  return Math.max(0, Math.min(Math.round(v), maxLegal));
}

// Delay (ms) before an AI team reacts to a bid.
function thinkDelay(persona, closeness, speed, rng) {
  const per = PERSONAS[persona];
  const fast = 1; // no persona gets to react faster: fairness between franchises
  const d = (1300 + rng() * 2600 + Math.max(0, closeness) * 1800) * fast;
  return Math.round(d / Math.max(0.3, speed));
}

function hesitates(persona, closeness, rng) {
  const per = PERSONAS[persona];
  return rng() < 0.05 + closeness * 0.22 * (1 - per.risk * 0.6);
}

module.exports = { slotScale, marketScore, marketMultiple, PERSONAS, PERSONA_ORDER, TIER_VALUE, TIER_MEAN, ROLE_SHARE, assignPersonas, valuation, thinkDelay, hesitates, counts };
