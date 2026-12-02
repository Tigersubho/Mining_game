// The casino's two money stores: the real cash (ATS Mining's account, saved by ats) and the chips (saved here).
export const CHIPS_KEY = 'mining-haven:casino';

/** the wallet adapter chips.js expects, over the game's real cash. cashOut uses ats.receive: your own money back is not taxable income. */
export const atsWallet = (ats) => ({
  balance: () => ats.cash(),
  debit: (n) => Number.isInteger(n) && n > 0 && ats.spend(n, 'Casino chips bought', 'CASINO'),
  credit: (n) => { ats.receive(n, 'Casino chips cashed out', 'CASINO'); },
});

export function loadChips() { try { return JSON.parse(localStorage.getItem(CHIPS_KEY)); } catch { return null; } }
export function saveChips(data) { try { localStorage.setItem(CHIPS_KEY, JSON.stringify(data)); } catch { /* private window / quota */ } }
