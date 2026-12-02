// Poker: Three Card Poker (Ante/Play + Pair Plus) vs the dealer, and heads-up Texas Holdem vs an NPC.
// Optional state.purse (chips.js): stakes are debited when placed, returns credited at settle.
import { newDeck, rankOf, suitOf } from './cards.js';

export const cmp = (a, b) => { // lexicographic compare of score arrays
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; }
  return 0;
};

// ---------------------------------------------------------------- Three Card Poker
export const TCP_CATS = ['high', 'pair', 'flush', 'straight', 'threeKind', 'straightFlush']; // low -> high
export const PAIR_PLUS = { straightFlush: 40, threeKind: 30, straight: 6, flush: 4, pair: 1 }; // pays N:1
export const ANTE_BONUS = { straightFlush: 5, threeKind: 4, straight: 1 };                      // pays N:1 on ante

/** 3-card hand -> { cat, name, score }. A-2-3 is the lowest straight, Q-K-A the highest. */
export function eval3(cards) {
  const r = cards.map(rankOf).sort((a, b) => b - a);
  const flush = new Set(cards.map(suitOf)).size === 1;
  let straight = r[0] - r[1] === 1 && r[1] - r[2] === 1, hi = r[0];
  if (r[0] === 14 && r[1] === 3 && r[2] === 2) { straight = true; hi = 3; }
  let cat;
  if (straight && flush) cat = 5; else if (r[0] === r[2]) cat = 4; else if (straight) cat = 3; else if (flush) cat = 2;
  else if (r[0] === r[1] || r[1] === r[2]) cat = 1; else cat = 0;
  let tb = r;
  if (straight) tb = [hi]; else if (cat === 1) tb = r[0] === r[1] ? [r[0], r[2]] : [r[1], r[0]];
  return { cat, name: TCP_CATS[cat], score: [cat, ...tb] };
}
export const dealerQualifies = (h) => h.cat >= 1 || h.score[1] >= 12; // Q-high or better

/** Pure settlement. played=false means the player folded (ante lost). Returns { returned, staked, net, parts }. */
export function settleThreeCard(player, dealer, { ante, pairPlus = 0, played }) {
  const p = eval3(player), d = eval3(dealer);
  const parts = {};
  if (played) {
    if (!dealerQualifies(d)) { parts.ante = ante * 2; parts.play = ante; parts.outcome = 'dealerNoQualify'; }
    else {
      const c = cmp(p.score, d.score);
      parts.outcome = c > 0 ? 'win' : c < 0 ? 'lose' : 'push';
      parts.ante = c > 0 ? ante * 2 : c === 0 ? ante : 0; parts.play = parts.ante;
    }
    parts.bonus = ANTE_BONUS[p.name] ? ante * ANTE_BONUS[p.name] : 0; // paid even if the dealer wins
  } else { parts.ante = 0; parts.play = 0; parts.bonus = 0; parts.outcome = 'fold'; }
  parts.pairPlus = pairPlus && PAIR_PLUS[p.name] ? pairPlus * (PAIR_PLUS[p.name] + 1) : 0; // pays even after a fold
  const returned = parts.ante + parts.play + parts.bonus + parts.pairPlus;
  const staked = ante + (played ? ante : 0) + pairPlus;
  return { player: p, dealer: d, returned, staked, net: returned - staked, parts };
}

/** Phases: betting -> decision -> settle. */
export function makeThreeCard({ minBet = 5, maxBet = 500, purse = null, rng } = {}) {
  return { minBet, maxBet, purse, rng, phase: 'betting', ante: 0, pairPlus: 0, player: [], dealer: [], result: null };
}
export function tcBet(s, ante, pairPlus = 0) {
  if (s.phase !== 'betting') return { ok: false, error: 'not betting phase' };
  const ok = (n) => Number.isInteger(n) && n >= s.minBet && n <= s.maxBet;
  if (!ok(ante)) return { ok: false, error: 'ante outside table limits' };
  if (pairPlus && !ok(pairPlus)) return { ok: false, error: 'pair plus outside table limits' };
  if (s.purse && !s.purse.bet(ante + pairPlus)) return { ok: false, error: 'not enough chips' };
  s.ante = ante; s.pairPlus = pairPlus; return { ok: true };
}
export function tcDeal(s) {
  if (s.phase !== 'betting' || !s.ante) throw new Error('place the ante first');
  const d = s.rng.shuffle(newDeck());
  s.player = d.slice(0, 3); s.dealer = d.slice(3, 6); s.phase = 'decision'; return s;
}
/** play=true raises a Play bet equal to the ante; false folds. Settles immediately. */
export function tcDecide(s, play) {
  if (s.phase !== 'decision') throw new Error('not decision phase');
  if (play && s.purse && !s.purse.bet(s.ante)) return { ok: false, error: 'not enough chips for the play bet' };
  s.result = settleThreeCard(s.player, s.dealer, { ante: s.ante, pairPlus: s.pairPlus, played: play });
  if (s.purse) s.purse.win(s.result.returned);
  s.phase = 'settle'; return { ok: true, result: s.result };
}
export function tcNext(s) { s.phase = 'betting'; s.ante = 0; s.pairPlus = 0; s.player = []; s.dealer = []; s.result = null; return s; }
/** Textbook strategy: play with Q-6-4 or better. */
export function tcShouldPlay(cards) {
  const h = eval3(cards);
  if (h.cat >= 1) return true;
  const [, a, b, c] = h.score;
  return a > 12 || (a === 12 && (b > 6 || (b === 6 && c >= 4)));
}

// ---------------------------------------------------------------- Texas Holdem
export const HE_CATS = ['highCard', 'pair', 'twoPair', 'threeKind', 'straight', 'flush', 'fullHouse', 'fourKind', 'straightFlush'];

/** 5 cards -> score array [cat, tiebreakers...] (compare with cmp). */
export function eval5(cs) {
  const r = cs.map(rankOf).sort((a, b) => b - a);
  const flush = new Set(cs.map(suitOf)).size === 1;
  let straight = new Set(r).size === 5 && r[0] - r[4] === 4, hi = r[0];
  if (r[0] === 14 && r[1] === 5 && r[2] === 4 && r[3] === 3 && r[4] === 2) { straight = true; hi = 5; }
  const cnt = {}; r.forEach((x) => { cnt[x] = (cnt[x] || 0) + 1; });
  const g = Object.entries(cnt).map(([k, v]) => [v, +k]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  const shape = g.map((x) => x[0]).join(''), ranks = g.map((x) => x[1]);
  if (straight && flush) return [8, hi];
  if (shape === '41') return [7, ...ranks];
  if (shape === '32') return [6, ...ranks];
  if (flush) return [5, ...r];
  if (straight) return [4, hi];
  if (shape === '311') return [3, ...ranks];
  if (shape === '221') return [2, ...ranks];
  if (shape === '2111') return [1, ...ranks];
  return [0, ...r];
}
/** Best 5 of 5-7 cards. */
export function best5(cards) {
  let best = null; const n = cards.length;
  for (let a = 0; a < n - 4; a++) for (let b = a + 1; b < n - 3; b++) for (let c = b + 1; c < n - 2; c++)
    for (let d = c + 1; d < n - 1; d++) for (let e = d + 1; e < n; e++) {
      const sc = eval5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
      if (!best || cmp(sc, best) > 0) best = sc;
    }
  return best;
}
export const handName = (sc) => HE_CATS[sc[0]];

/**
 * Heads-up no-limit cash game. Seat 0 = player, 1 = NPC (stack reset to npcBuyIn every hand, no rake).
 * state: { stacks, bets (this street), pot (earlier streets), hole[2][2], board, button, toAct, phase, minRaise, acted, result }
 * phase: waiting -> preflop -> flop -> turn -> river -> done. Button posts the small blind and acts first preflop;
 * the other seat acts first after the flop. Deck order (for scripted tests): hole0a, hole1a, hole0b, hole1b, then board (no burns).
 */
export function makeHoldem({ sb = 5, bb = 10, npcBuyIn = 1000, purse = null, rng } = {}) {
  return { sb, bb, npcBuyIn, purse, rng, stacks: [0, 0], bets: [0, 0], pot: 0, hole: [[], []], board: [], deck: [], deckPos: 0,
    button: 1, toAct: 0, phase: 'waiting', minRaise: bb, acted: [false, false], result: null, start: 0 };
}
/** Player buys in from the purse. */
export function sit(s, buyIn) {
  if (s.phase !== 'waiting' && s.phase !== 'done') return false;
  if (s.purse && !s.purse.bet(buyIn)) return false;
  s.stacks[0] += buyIn; return true;
}
/** Player leaves: the stack goes back to the purse. */
export function leave(s) {
  if (s.phase !== 'waiting' && s.phase !== 'done') return 0;
  const n = s.stacks[0]; if (s.purse && n) s.purse.win(n); s.stacks[0] = 0; return n;
}
const post = (s, p, amt) => { const a = Math.min(amt, s.stacks[p]); s.stacks[p] -= a; s.bets[p] += a; };

export function startHand(s, deck) {
  if (s.phase !== 'waiting' && s.phase !== 'done') throw new Error('hand in progress');
  if (s.stacks[0] <= 0) throw new Error('player has no chips at the table');
  s.stacks[1] = s.npcBuyIn; s.button = 1 - s.button; s.start = s.stacks[0];
  s.deck = deck ? deck.slice() : s.rng.shuffle(newDeck());
  const d = s.deck;
  s.hole = [[d[0], d[2]], [d[1], d[3]]]; s.deckPos = 4; s.board = []; s.pot = 0; s.bets = [0, 0]; s.result = null;
  post(s, s.button, s.sb); post(s, 1 - s.button, s.bb);
  s.toAct = s.button; s.minRaise = s.bb; s.acted = [false, false]; s.phase = 'preflop';
  if (s.stacks[0] === 0 || s.stacks[1] === 0) runOut(s);
  return s;
}

/** Legal moves for the seat to act: { seat, fold, check, call (chips), raise: {min,max} (raise-to totals) | null }. */
export function legal(s) {
  if (s.phase === 'waiting' || s.phase === 'done') return null;
  const p = s.toAct, o = 1 - p, top = Math.max(s.bets[0], s.bets[1]), toCall = top - s.bets[p];
  const maxTo = s.bets[p] + s.stacks[p];
  let raise = null;
  if (s.stacks[p] > toCall && s.stacks[o] > 0) raise = { min: Math.min(top + s.minRaise, maxTo), max: maxTo };
  return { seat: p, fold: toCall > 0, check: toCall === 0, call: toCall > 0 ? Math.min(toCall, s.stacks[p]) : 0, raise };
}

/** act = { type: 'fold'|'check'|'call'|'raise', to? } (raise-to total for this street). Throws on illegal moves. */
export function apply(s, act) {
  const L = legal(s); if (!L) throw new Error('no hand in progress');
  const p = s.toAct, o = 1 - p, top = Math.max(s.bets[0], s.bets[1]);
  if (act.type === 'fold') { if (!L.fold) throw new Error('illegal fold'); return finish(s, o, 'fold'); }
  if (act.type === 'check') { if (!L.check) throw new Error('illegal check'); s.acted[p] = true; if (s.acted[o]) return endStreet(s); }
  else if (act.type === 'call') {
    if (!L.call) throw new Error('illegal call');
    post(s, p, L.call); s.acted[p] = true;
    if (s.acted[o] || s.stacks[p] === 0) return endStreet(s);
  } else if (act.type === 'raise') {
    const r = L.raise;
    if (!r || !Number.isInteger(act.to) || act.to < r.min || act.to > r.max) throw new Error('illegal raise');
    if (act.to - top >= s.minRaise) s.minRaise = act.to - top; // short all-in raises don't reopen the size
    post(s, p, act.to - s.bets[p]); s.acted[p] = true; s.acted[o] = false;
  } else throw new Error('unknown action');
  s.toAct = o; return s;
}

function endStreet(s) {
  const [a, b] = s.bets;
  if (a !== b) { const big = a > b ? 0 : 1; s.stacks[big] += Math.abs(a - b); s.bets[big] -= Math.abs(a - b); } // uncalled part returns
  s.pot += s.bets[0] + s.bets[1]; s.bets = [0, 0];
  if (s.phase === 'river') return showdown(s);
  if (s.stacks[0] === 0 || s.stacks[1] === 0) return runOut(s);
  nextStreet(s); s.toAct = 1 - s.button; s.acted = [false, false]; s.minRaise = s.bb; return s;
}
function nextStreet(s) {
  const n = s.phase === 'preflop' ? 3 : 1;
  for (let i = 0; i < n; i++) s.board.push(s.deck[s.deckPos++]);
  s.phase = s.phase === 'preflop' ? 'flop' : s.phase === 'flop' ? 'turn' : 'river';
}
function runOut(s) { // someone is all-in: deal the rest
  const [a, b] = s.bets;
  if (a !== b) { const big = a > b ? 0 : 1; s.stacks[big] += Math.abs(a - b); s.bets[big] -= Math.abs(a - b); }
  s.pot += s.bets[0] + s.bets[1]; s.bets = [0, 0];
  while (s.phase !== 'river') nextStreet(s);
  return showdown(s);
}
function showdown(s) {
  const sc = [best5([...s.hole[0], ...s.board]), best5([...s.hole[1], ...s.board])];
  const c = cmp(sc[0], sc[1]);
  return finish(s, c > 0 ? 0 : c < 0 ? 1 : -1, 'showdown', sc);
}
function finish(s, winner, reason, scores) {
  s.pot += s.bets[0] + s.bets[1]; s.bets = [0, 0];
  if (winner >= 0) s.stacks[winner] += s.pot;
  else { const h = Math.floor(s.pot / 2); s.stacks[0] += s.pot - h; s.stacks[1] += h; } // odd chip to the player
  s.result = { winner, reason, pot: s.pot, delta: s.stacks[0] - s.start, scores: scores || null,
    names: scores ? scores.map(handName) : null };
  s.pot = 0; s.phase = 'done'; return s;
}

// ---- NPC (seat 1). Small on purpose: hand strength 0..1 vs pot odds, a little randomness.
export function strength(s, p = 1) {
  const h = s.hole[p];
  if (!s.board.length) {
    const [a, b] = h.map(rankOf).sort((x, y) => y - x);
    let v = a === b ? 0.5 + ((a - 2) / 12) * 0.45 : 0.12 + ((a - 2) / 12) * 0.25 + ((b - 2) / 12) * 0.15;
    if (suitOf(h[0]) === suitOf(h[1])) v += 0.04;
    if (a - b <= 2 && a !== b) v += 0.03;
    return Math.min(v, 1);
  }
  const sc = best5([...h, ...s.board]);
  const base = [0.15, 0.35 + ((sc[1] - 2) / 12) * 0.2, 0.7, 0.78, 0.88, 0.92, 0.96, 0.99, 1][sc[0]];
  const suits = [0, 0, 0, 0]; [...h, ...s.board].forEach((c) => suits[suitOf(c)]++);
  const draw = s.phase !== 'river' && sc[0] < 4 && suits.some((n) => n === 4) ? 0.12 : 0;
  return Math.min(base + draw, 1);
}
/** Returns a legal action for the NPC (seat 1) to apply(). */
export function npcAction(s, rng) {
  const L = legal(s), st = strength(s), total = s.pot + s.bets[0] + s.bets[1];
  const to = (frac) => Math.max(L.raise.min, Math.min(L.raise.max, Math.round(Math.max(...s.bets) + total * frac)));
  if (L.check) {
    if (L.raise && st > 0.6 && rng.next() < 0.7) return { type: 'raise', to: to(0.6) };
    if (L.raise && st > 0.3 && rng.next() < 0.25) return { type: 'raise', to: to(0.5) };
    if (L.raise && rng.next() < 0.08) return { type: 'raise', to: to(0.7) }; // occasional bluff
    return { type: 'check' };
  }
  const odds = L.call / (total + L.call);
  if (L.raise && st > 0.8 && rng.next() < 0.6) return { type: 'raise', to: to(0.75) };
  if (st >= odds + 0.05 || rng.next() < 0.06) return { type: 'call' };
  return { type: 'fold' };
}
/** Plays the NPC's turns until it is the player's turn or the hand ends. */
export function runNpc(s, rng) {
  while (s.phase !== 'done' && s.phase !== 'waiting' && s.toAct === 1) apply(s, npcAction(s, rng));
  return s;
}
