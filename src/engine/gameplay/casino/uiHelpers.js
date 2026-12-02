// Pure helpers for the roulette and slot panels (no React / DOM).
import { POCKETS, clearBets, placeBet, totalStake } from './roulette.js';
import { MACHINES, spin as spinSlots, windowOf } from './slots.js';
import { TABLE_TIERS } from './limits.js';

/** the drink drawer is over a game: that game's keys are off */
export const drawerOpen = () => !!globalThis.document?.querySelector('.cas-drawer');
export const tierFor = (ref) => (String(ref ?? '').startsWith('hl-') ? TABLE_TIERS.highLimit : TABLE_TIERS.standard);
export const chipValues = (tier) => (tier.id === 'highLimit' ? [100, 500, 1000, 5000] : [5, 25, 100, 500]);
export const betKey = (type, arg) => type + ':' + JSON.stringify(arg ?? null);

// ---- roulette layout: 12 columns x 3 rows, top row = 3,6..36 ----
export const numberAt = (col, row) => 3 * col + 3 - row;
export const cellOf = (n) => ({ col: Math.ceil(n / 3) - 1, row: 2 - ((n - 1) % 3) });

/** Hit zones on the borders of the number grid; x, y are fractions of the grid. */
export function insideSpots() {
  const out = [];
  const add = (type, arg, x, y) => out.push({ type, arg, x, y });
  for (let c = 0; c < 12; c++) {
    for (let r = 0; r < 3; r++) {
      const n = numberAt(c, r), y = (r + 0.5) / 3;
      if (c === 0) add('split', [0, n], 0, y);
      if (c < 11) add('split', [n, n + 3], (c + 1) / 12, y);
      if (r < 2) add('split', [n - 1, n], (c + 0.5) / 12, (r + 1) / 3);
      if (r < 2 && c < 11) add('corner', n - 1, (c + 1) / 12, (r + 1) / 3);
    }
    add('street', 3 * c + 1, (c + 0.5) / 12, 1);
    if (c < 11) add('sixline', 3 * c + 1, (c + 1) / 12, 1);
  }
  return out;
}

export function betLabel(type, arg) {
  if (type === 'straight') return `Number ${arg}`;
  if (type === 'split') return `Split ${arg.join(' and ')}`;
  if (type === 'street') return `Street ${arg} to ${arg + 2}`;
  if (type === 'corner') return `Corner ${[arg, arg + 1, arg + 3, arg + 4].join(', ')}`;
  if (type === 'sixline') return `Six line ${arg} to ${arg + 5}`;
  if (type === 'dozen') return `Dozen ${arg}`;
  if (type === 'column') return `Column ${arg}`;
  return { red: 'Red', black: 'Black', odd: 'Odd', even: 'Even', low: '1 to 18', high: '19 to 36' }[type];
}

export const shortChips = (n) => (n >= 1000 ? `${+(n / 1000).toFixed(1)}k` : String(n));

/** Replace the current bets with last spin's. All or nothing: restores the current bets if that fails. */
export function repeatBets(s) {
  if (s.locked || !s.lastBets.length) return { ok: false, error: 'nothing to repeat' };
  const before = s.bets.map((b) => ({ ...b }));
  clearBets(s);
  for (const b of s.lastBets) {
    const r = placeBet(s, { ...b });
    if (!r.ok) { clearBets(s); before.forEach((x) => placeBet(s, x)); return r; }
  }
  return { ok: true, staked: totalStake(s) };
}

export const POCKET_STEP = 360 / POCKETS.length;
export const mod360 = (a) => ((a % 360) + 360) % 360;
/** Next wheel rotation (deg, clockwise, always forward) that puts number n under the top pointer. */
export function wheelRotation(n, prev = 0, turns = 5) {
  const target = mod360(-POCKETS.indexOf(n) * POCKET_STEP);
  return prev + turns * 360 + mod360(target - prev);
}

// ---- slots ----
export const SYMBOL_VIEW = {
  cherry: { glyph: '\u{1F352}', name: 'Cherry' }, lemon: { glyph: '\u{1F34B}', name: 'Lemon' },
  bar: { glyph: 'BAR', name: 'Bar' }, bell: { glyph: '\u{1F514}', name: 'Bell' },
  seven: { glyph: '7', name: 'Seven' }, diamond: { glyph: '\u{1F48E}', name: 'Diamond' },
  wild: { glyph: 'WILD', name: 'Wild' }, scatter: { glyph: '★', name: 'Scatter' },
};

/** every third machine (slot-2, slot-5, ...) is five-reel */
export const machineFor = (ref) => {
  const n = Number(String(ref ?? '').split('-').pop());
  return Number.isInteger(n) && n % 3 === 2 ? MACHINES.slots5 : MACHINES.slots3;
};
export const slotBets = (m) => (m.id === 'slots5' ? [10, 20, 50, 100, 200] : [5, 10, 25, 50, 100]);

/** Stake, draw and pay at once (nothing is left open if the panel closes mid-animation). null = not enough chips. */
export function slotRound(m, rng, purse, bet) {
  if (!purse.bet(bet)) return null;
  const r = spinSlots(m, rng, bet);
  purse.win(r.total);
  return r;
}

/** Set of "reel,row" cells that take part in any of the wins. */
export function winCells(m, stops, wins) {
  const win = windowOf(m, stops), out = new Set();
  for (const w of wins) {
    if (w.line < 0) { win.forEach((col, r) => col.forEach((x, row) => { if (x === 'scatter') out.add(`${r},${row}`); })); continue; }
    const syms = m.lines[w.line].map((row, r) => win[r][row]);
    const run = (sym) => { let n = 0; while (n < syms.length && (syms[n] === sym || syms[n] === 'wild')) n++; return n; };
    const n = m.paytable[w.symbol]?.[run(w.symbol)] === w.mult ? run(w.symbol) : run('wild');
    for (let r = 0; r < n; r++) out.add(`${r},${m.lines[w.line][r]}`);
  }
  return out;
}
