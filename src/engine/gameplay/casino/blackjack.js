// Blackjack: 6 decks, cut card ~75%, dealer stands on all 17, BJ 3:2, DAS, split once (same rank, split aces one card),
// insurance 2:1, no surrender, dealer peeks. Bets must be even integers (so 3:2 and insurance stay whole chips).
// Phases: betting -> dealing -> playerTurn -> dealerTurn -> settle -> (nextRound) betting.
import { newDeck } from './cards.js';

export const cardValue = (c) => { const r = c % 13; return r === 0 ? 11 : r >= 9 ? 10 : r + 1; };

/** { total, soft (an ace still counts 11), bust } */
export function handValue(cards) {
  let t = 0, aces = 0;
  for (const c of cards) { t += cardValue(c); if (c % 13 === 0) aces++; }
  while (t > 21 && aces) { t -= 10; aces--; }
  return { total: t, soft: aces > 0, bust: t > 21 };
}
export const isBlackjack = (cards) => cards.length === 2 && handValue(cards).total === 21;

export function makeBlackjack({ minBet = 5, maxBet = 500, decks = 6, penetration = 0.75, purse = null, rng } = {}) {
  const s = { minBet, maxBet, decks, penetration, purse, rng, shoe: [], pos: 0, cut: 0, phase: 'betting',
    bet: 0, hands: [], active: 0, dealer: [], insurance: 0, insuranceOpen: false, results: null };
  shuffleShoe(s);
  return s;
}

export function shuffleShoe(s) {
  s.shoe = s.rng.shuffle(newDeck(s.decks)); s.pos = 0; s.cut = Math.floor(s.shoe.length * s.penetration);
}
const draw = (s) => { if (s.pos >= s.shoe.length) shuffleShoe(s); return s.shoe[s.pos++]; };
const chips = (s) => (s.purse ? s.purse.chips : Infinity);

export function placeBet(s, amount) {
  if (s.phase !== 'betting') return { ok: false, error: 'not betting phase' };
  if (!Number.isInteger(amount) || amount % 2) return { ok: false, error: 'bet must be an even whole number' };
  if (amount < s.minBet) return { ok: false, error: 'below table minimum' };
  if (amount > s.maxBet) return { ok: false, error: 'above table maximum' };
  if (s.purse && !s.purse.bet(amount)) return { ok: false, error: 'not enough chips' };
  s.bet = amount; // replaces any earlier bet this round
  return { ok: true };
}

const newHand = (cards, bet, split = false) => ({ cards, bet, split, doubled: false, done: false, result: null });

/** Deals 4 cards (player, dealer up, player, dealer hole) and moves on to playerTurn or straight to settle. */
export function deal(s) {
  if (s.phase !== 'betting' || !s.bet) throw new Error('place a bet first');
  s.phase = 'dealing';
  if (s.pos >= s.cut) shuffleShoe(s); // cut card reached: reshuffle between rounds
  const p1 = draw(s), d1 = draw(s), p2 = draw(s), d2 = draw(s);
  s.hands = [newHand([p1, p2], s.bet)]; s.dealer = [d1, d2]; s.active = 0; s.insurance = 0; s.results = null;
  if (s.dealer[0] % 13 === 0) { s.insuranceOpen = true; s.phase = 'playerTurn'; return s; }
  s.phase = 'playerTurn';
  return peekAndContinue(s);
}

function peekAndContinue(s) {
  s.insuranceOpen = false;
  if (isBlackjack(s.dealer) || isBlackjack(s.hands[0].cards)) return settle(s); // dealer peeks 10/A; player BJ ends round
  return s;
}

/** Legal actions now: subset of insurance, decline, hit, stand, double, split. */
export function legalActions(s) {
  if (s.phase !== 'playerTurn') return [];
  if (s.insuranceOpen) return chips(s) >= s.bet / 2 ? ['insurance', 'decline'] : ['decline'];
  const h = s.hands[s.active];
  const a = ['hit', 'stand'];
  if (h.cards.length === 2 && chips(s) >= h.bet) a.push('double');
  if (s.hands.length === 1 && h.cards.length === 2 && h.cards[0] % 13 === h.cards[1] % 13 && chips(s) >= h.bet) a.push('split');
  return a;
}

export function act(s, action) {
  if (!legalActions(s).includes(action)) throw new Error('illegal action: ' + action);
  if (action === 'insurance' || action === 'decline') {
    if (action === 'insurance') { s.insurance = s.bet / 2; if (s.purse) s.purse.bet(s.insurance); }
    return peekAndContinue(s);
  }
  const h = s.hands[s.active];
  if (action === 'stand') h.done = true;
  else if (action === 'hit') { h.cards.push(draw(s)); if (handValue(h.cards).total >= 21) h.done = true; }
  else if (action === 'double') {
    if (s.purse) s.purse.bet(h.bet);
    h.bet *= 2; h.doubled = true; h.cards.push(draw(s)); h.done = true;
  } else if (action === 'split') {
    if (s.purse) s.purse.bet(h.bet);
    const second = newHand([h.cards.pop()], h.bet, true);
    h.split = true;
    h.cards.push(draw(s)); second.cards.push(draw(s));
    s.hands.push(second);
    const aces = h.cards[0] % 13 === 0;
    for (const x of s.hands) if (aces || handValue(x.cards).total === 21) x.done = true; // split aces: one card only
  }
  return advance(s);
}

function advance(s) {
  while (s.active < s.hands.length && s.hands[s.active].done) s.active++;
  if (s.active < s.hands.length) return s;
  if (s.hands.every((h) => handValue(h.cards).bust)) return settle(s); // dealer need not draw
  s.phase = 'dealerTurn';
  return s;
}

/** One dealer step (UI animation). Returns the drawn card or null when the dealer stands (then phase = settle). */
export function dealerStep(s) {
  if (s.phase !== 'dealerTurn') throw new Error('not dealer turn');
  if (handValue(s.dealer).total < 17) { const c = draw(s); s.dealer.push(c); return c; }
  settle(s);
  return null;
}
export function dealerPlay(s) { while (s.phase === 'dealerTurn') dealerStep(s); return s; }

function settle(s) {
  s.phase = 'settle';
  const dBJ = isBlackjack(s.dealer), dv = handValue(s.dealer);
  let staked = s.insurance, returned = dBJ ? s.insurance * 3 : 0; // insurance pays 2:1 (+ stake back)
  const hands = s.hands.map((h) => {
    const v = handValue(h.cards), bj = !h.split && isBlackjack(h.cards);
    let r, ret;
    if (bj && dBJ) [r, ret] = ['push', h.bet];
    else if (bj) [r, ret] = ['blackjack', h.bet * 2.5];
    else if (dBJ) [r, ret] = ['lose', 0];
    else if (v.bust) [r, ret] = ['bust', 0];
    else if (dv.bust || v.total > dv.total) [r, ret] = ['win', h.bet * 2];
    else if (v.total === dv.total) [r, ret] = ['push', h.bet];
    else [r, ret] = ['lose', 0];
    h.result = r; staked += h.bet; returned += ret;
    return { result: r, bet: h.bet, returned: ret };
  });
  if (s.purse) s.purse.win(returned);
  s.results = { hands, insuranceReturned: dBJ ? s.insurance * 3 : 0, staked, returned, net: returned - staked };
  return s;
}

/** Start a new round (only from settle). The same bet is not carried over. */
export function nextRound(s) {
  if (s.phase !== 'settle') throw new Error('round not finished');
  s.phase = 'betting'; s.bet = 0; s.hands = []; s.dealer = []; s.insurance = 0; s.insuranceOpen = false; s.results = null; s.active = 0;
  return s;
}

/** UI-safe view: the hole card is null until dealerTurn/settle. */
export function view(s) {
  const hidden = s.phase === 'dealing' || s.phase === 'playerTurn';
  return { phase: s.phase, bet: s.bet, hands: s.hands, active: s.active, insuranceOpen: s.insuranceOpen,
    dealer: hidden ? [s.dealer[0], null] : s.dealer, dealerTotal: hidden ? null : handValue(s.dealer).total,
    actions: legalActions(s), results: s.results, shoeLeft: s.shoe.length - s.pos };
}
