// European single-zero roulette. Pure logic. Optional state.purse (chips.js) is debited on placeBet and credited on spin.
export const POCKETS = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26]; // wheel order, clockwise
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colourOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

const rng36 = (f) => { const a = []; for (let n = 1; n <= 36; n++) if (f(n)) a.push(n); return a; };
const inRange = (a, lo, hi) => Number.isInteger(a) && a >= lo && a <= hi;

/** Bet types: ratio = profit multiple. arg meaning: straight n(0-36); split [a,b]; street first number of row (1,4,..,34);
 *  corner lowest number of the 2x2 block; sixline first number of the first street; dozen/column 1..3; outside bets no arg. */
export const BET_TYPES = {
  straight: { ratio: 35, cover: (n) => (inRange(n, 0, 36) ? [n] : null) },
  split: { ratio: 17, cover: (p) => {
    if (!Array.isArray(p) || p.length !== 2) return null;
    const [a, b] = [...p].sort((x, y) => x - y);
    if (!inRange(a, 0, 36) || !inRange(b, 0, 36) || a === b) return null;
    if (a === 0) return b <= 3 ? [0, b] : null;
    return (b - a === 3) || (b - a === 1 && a % 3 !== 0) ? [a, b] : null;
  } },
  street: { ratio: 11, cover: (s) => (inRange(s, 1, 34) && s % 3 === 1 ? [s, s + 1, s + 2] : null) },
  corner: { ratio: 8, cover: (n) => (inRange(n, 1, 32) && n % 3 !== 0 ? [n, n + 1, n + 3, n + 4] : null) },
  sixline: { ratio: 5, cover: (s) => (inRange(s, 1, 31) && s % 3 === 1 ? [s, s + 1, s + 2, s + 3, s + 4, s + 5] : null) },
  dozen: { ratio: 2, cover: (d) => (inRange(d, 1, 3) ? rng36((n) => Math.ceil(n / 12) === d) : null) },
  column: { ratio: 2, cover: (c) => (inRange(c, 1, 3) ? rng36((n) => (n - 1) % 3 === c - 1) : null) },
  red: { ratio: 1, cover: () => rng36((n) => RED.has(n)) },
  black: { ratio: 1, cover: () => rng36((n) => !RED.has(n)) },
  odd: { ratio: 1, cover: () => rng36((n) => n % 2 === 1) },
  even: { ratio: 1, cover: () => rng36((n) => n % 2 === 0) },
  low: { ratio: 1, cover: () => rng36((n) => n <= 18) },
  high: { ratio: 1, cover: () => rng36((n) => n >= 19) },
};

/** Numbers a bet covers, or null if the bet is invalid. */
export const coverage = (type, arg) => (BET_TYPES[type] ? BET_TYPES[type].cover(arg) : null);

const key = (b) => b.type + ':' + JSON.stringify(b.arg ?? null);

/** state: { minBet, maxBet, maxExposure (max total stake per spin), purse?, bets, locked, history (newest first, max 20) } */
export function makeRoulette({ minBet = 5, maxBet = 500, maxExposure = 2000, purse = null } = {}) {
  return { minBet, maxBet, maxExposure, purse, bets: [], locked: false, history: [], lastBets: [] };
}

export const totalStake = (s) => s.bets.reduce((a, b) => a + b.amount, 0);

/** bet = { type, arg?, amount }. Same type+arg stacks. Returns { ok } or { ok:false, error }. */
export function placeBet(s, bet) {
  if (s.locked) return { ok: false, error: 'locked' };
  const cov = coverage(bet.type, bet.arg);
  if (!cov) return { ok: false, error: 'invalid bet' };
  const amt = bet.amount;
  if (!Number.isInteger(amt) || amt < 1) return { ok: false, error: 'invalid amount' };
  const ex = s.bets.find((b) => key(b) === key(bet));
  const total = (ex ? ex.amount : 0) + amt;
  if (total < s.minBet) return { ok: false, error: 'below table minimum' };
  if (total > s.maxBet) return { ok: false, error: 'above table maximum' };
  if (totalStake(s) + amt > s.maxExposure) return { ok: false, error: 'above table exposure limit' };
  if (s.purse && !s.purse.bet(amt)) return { ok: false, error: 'not enough chips' };
  if (ex) ex.amount = total; else s.bets.push({ type: bet.type, arg: bet.arg, amount: amt });
  return { ok: true };
}

/** Remove all bets (refunds the purse). Not allowed once locked. */
export function clearBets(s) {
  if (s.locked) return false;
  if (s.purse && s.bets.length) s.purse.refund(totalStake(s));
  s.bets = [];
  return true;
}

export const lock = (s) => { s.locked = true; };

/** Spin: locks bets, draws a number, pays, unlocks for the next round. Result: { number, colour, payouts, staked, returned, net }.
 *  payouts[i] = { bet, win, returned } with returned = amount*(ratio+1) on a win (stake included). */
export function spin(s, rng) {
  s.locked = true;
  const number = rng.int(37);
  const payouts = s.bets.map((b) => {
    const win = coverage(b.type, b.arg).includes(number);
    return { bet: b, win, returned: win ? b.amount * (BET_TYPES[b.type].ratio + 1) : 0 };
  });
  const staked = totalStake(s);
  const returned = payouts.reduce((a, p) => a + p.returned, 0);
  if (s.purse) s.purse.win(returned);
  s.history.unshift(number); if (s.history.length > 20) s.history.pop();
  s.lastBets = s.bets; s.bets = []; s.locked = false;
  return { number, colour: colourOf(number), payouts, staked, returned, net: returned - staked };
}

/** Exact house edge of a bet by enumerating all 37 pockets. */
export function houseEdge(type, arg) {
  const cov = coverage(type, arg);
  let ret = 0;
  for (let n = 0; n <= 36; n++) if (cov.includes(n)) ret += BET_TYPES[type].ratio + 1;
  return 1 - ret / 37;
}
