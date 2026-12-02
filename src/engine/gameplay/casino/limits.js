// Table tiers and the soft responsible-play notice. No hard limit anywhere.
export const TABLE_TIERS = {
  standard: { id: 'standard', name: 'Main Floor', minBet: 5, maxBet: 500, maxExposure: 2000 },
  highLimit: { id: 'highLimit', name: 'High-Limit Room', minBet: 100, maxBet: 10000, maxExposure: 40000 },
};

export const LOSS_THRESHOLDS = [500, 2000, 5000]; // chips lost this visit
export const LOSS_FRACTION = 0.5;                  // or this share of cash-in
export const LOSS_FRACTION_MIN_CASHIN = 100;       // ignore the % rule on tiny buy-ins

/**
 * Cosmetic notice, once per threshold per ledger (mutates ledger.warned).
 * ledger = purse.ledger. Returns null or { id, level: 1..3, message }.
 */
export function lossCheck(ledger) {
  const loss = -ledger.net;
  if (loss <= 0) return null;
  const warned = ledger.warned || (ledger.warned = []);
  const hits = [];
  LOSS_THRESHOLDS.forEach((t, i) => { if (loss >= t) hits.push({ id: 'abs' + t, level: i + 1, t }); });
  if (ledger.cashedIn >= LOSS_FRACTION_MIN_CASHIN && loss >= ledger.cashedIn * LOSS_FRACTION)
    hits.push({ id: 'pct', level: 2 });
  const fresh = hits.filter((h) => !warned.includes(h.id));
  if (!fresh.length) return null;
  fresh.forEach((h) => warned.push(h.id)); // mark all crossed so none repeats
  const top = fresh.reduce((a, b) => (b.level > a.level ? b : a));
  const message = top.id === 'pct'
    ? `You have lost over half of what you brought in (${loss} chips). Remember it is only a game; take a break any time.`
    : `You are down ${loss} chips this visit. The house always has the edge: play for fun and take a break any time.`;
  return { id: top.id, level: top.level, message };
}
