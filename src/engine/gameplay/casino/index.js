// Casino games: pure logic, no engine/DOM imports. Each module takes an rng (rng.js) and an optional ChipPurse (chips.js).
export * as roulette from './roulette.js';
export * as blackjack from './blackjack.js';
export * as slots from './slots.js';
export * as poker from './poker.js';
export * from './chips.js';
export * from './rng.js';
export * from './limits.js';
export { newDeck, cardName, rankOf, suitOf } from './cards.js';

/** Default limits come from TABLE_TIERS.standard; a table is created with the tier's minBet/maxBet(/maxExposure). */
export const GAMES = {
  roulette: { id: 'roulette', name: 'European Roulette', minBet: 5, maxBet: 500, maxExposure: 2000,
    rules: 'Single zero (0-36). Straight 35:1, split 17:1, street 11:1, corner 8:1, six line 5:1, dozen/column 2:1, even money bets 1:1. House edge 2.70% on every bet. Bets lock when the wheel spins.' },
  blackjack: { id: 'blackjack', name: 'Blackjack', minBet: 5, maxBet: 500, maxExposure: 500,
    rules: 'Six decks, cut card at 75%. Dealer stands on all 17s. Blackjack pays 3:2. Double on any two cards, split pairs once (split aces get one card), insurance pays 2:1, no surrender. Bets must be even numbers.' },
  slots3: { id: 'slots3', name: 'Classic Three Reel', minBet: 5, maxBet: 100, maxExposure: 100,
    rules: 'One payline. Wild substitutes for any symbol. Return to player 94.1%.' },
  slots5: { id: 'slots5', name: 'Gold Rush Five Reel', minBet: 10, maxBet: 200, maxExposure: 200,
    rules: 'Ten fixed paylines, bet must be a multiple of 10. Wild substitutes except scatter; 3+ scatters pay anywhere. Return to player 93.1%.' },
  threeCardPoker: { id: 'threeCardPoker', name: 'Three Card Poker', minBet: 5, maxBet: 500, maxExposure: 1500,
    rules: 'Ante then Play (equal to the ante) or fold. Dealer needs Queen-high to qualify. Ante bonus: straight 1:1, three of a kind 4:1, straight flush 5:1. Optional Pair Plus: pair 1:1, flush 4:1, straight 6:1, trips 30:1, straight flush 40:1.' },
  holdem: { id: 'holdem', name: "Texas Hold'em (heads-up)", minBet: 10, maxBet: 10000, maxExposure: 10000,
    rules: 'No-limit heads-up against the house player. Blinds 5/10 (min bet = big blind), buy in from your chips, no rake. Best five of seven cards.' },
};
