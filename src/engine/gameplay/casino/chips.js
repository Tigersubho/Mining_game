// Chips <-> in-game cash. Wallet adapter (injected by the game):
//   { balance(): number, debit(n): boolean /* false if insufficient, no partial */, credit(n): void }
// 1 chip = 1 cash. Amounts must be positive integers.
const okAmt = (n) => Number.isInteger(n) && n > 0;

export function makePurse(wallet, saved) {
  const p = { chips: 0, ledger: null };
  // Ledger per visit: net = chips + cashedOut - cashedIn (negative = losing).
  const fresh = () => ({ cashedIn: p.chips, cashedOut: 0, chips: p.chips, net: 0, wagered: 0, won: 0, warned: [] });
  const sync = () => { const l = p.ledger; l.chips = p.chips; l.net = p.chips + l.cashedOut - l.cashedIn; };
  p.ledger = fresh();
  /** Cashier: cash -> chips. Returns false if the wallet lacks the cash. */
  p.cashIn = (n) => { if (!okAmt(n) || !wallet.debit(n)) return false; p.chips += n; p.ledger.cashedIn += n; sync(); return true; };
  /** Cashier: chips -> cash (default: all). Returns amount paid out. */
  p.cashOut = (n = p.chips) => { if (!okAmt(n) || n > p.chips) return 0; p.chips -= n; wallet.credit(n); p.ledger.cashedOut += n; sync(); return n; };
  /** Stake chips on a game (false if not enough). */
  p.bet = (n) => { if (!okAmt(n) || n > p.chips) return false; p.chips -= n; p.ledger.wagered += n; sync(); return true; };
  /** Return chips from a game (stake back + winnings). */
  p.win = (n) => { if (n <= 0) return; p.chips += n; p.ledger.won += n; sync(); };
  /** Give back an unplayed stake or unused purchase: it undoes the wager, it is not winnings. */
  p.refund = (n) => { if (n <= 0) return; p.chips += n; p.ledger.wagered = Math.max(0, p.ledger.wagered - n); sync(); };
  /** Start a new visit: resets the ledger (and warnings), keeps chips. */
  p.newVisit = () => { p.ledger = fresh(); };
  p.serialize = () => ({ v: 1, chips: p.chips });
  p.restore = (d) => { if (d && d.v === 1 && Number.isInteger(d.chips) && d.chips >= 0) { p.chips = d.chips; p.newVisit(); } };
  if (saved) p.restore(saved);
  return p;
}
