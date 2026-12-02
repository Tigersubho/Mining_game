// Card = integer 0..51. rank index c%13 (0=Ace,1..8=2..9,9..12=10,J,Q,K), suit c/13|0.
export const SUITS = ['C', 'D', 'H', 'S'];
export const rankOf = (c) => { const r = c % 13; return r === 0 ? 14 : r + 1; }; // 2..14, ace high
export const suitOf = (c) => (c / 13) | 0;
const R = '23456789TJQKA';
export const cardName = (c) => R[rankOf(c) - 2] + SUITS[suitOf(c)];
export const newDeck = (n = 1) => Array.from({ length: 52 * n }, (_, i) => i % 52);
