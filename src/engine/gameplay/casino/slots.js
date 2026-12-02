// Slot machines: 3x3 (1 payline) and 5x3 (10 fixed paylines). Pure logic.
// Window = 3 consecutive strip positions per reel (rows 0 top..2 bottom), the stop index is the TOP row.
// Lines pay left to right; wild (W) substitutes for everything except scatter (X). Scatter pays anywhere x TOTAL bet.
// paytable[symbol][count] = multiple of the LINE bet (scatter: of the total bet). Best of (target run, pure-wild run) per line.
export const SYMBOLS = ['cherry', 'lemon', 'bar', 'bell', 'seven', 'diamond', 'wild', 'scatter'];
const S = { C: 'cherry', L: 'lemon', B: 'bar', N: 'bell', 7: 'seven', D: 'diamond', W: 'wild', X: 'scatter' };
const strip = (s) => s.split('').map((c) => S[c]);

export const MACHINES = {
  slots3: {
    id: 'slots3', name: 'Classic Three Reel', reels: 3, rows: 3,
    lines: [[1, 1, 1]], // centre row only
    strips: [strip('CLCBNLCW7CLBCNLCBD7L'), strip('CLBCNLCLB7CLCWNCLBDC'), strip('LCBCNCL7CBLCWLNCBDLC')],
    paytable: { cherry: { 2: 2, 3: 4 }, lemon: { 3: 7 }, bar: { 3: 12 }, bell: { 3: 20 }, seven: { 3: 50 }, diamond: { 3: 120 }, wild: { 3: 250 } },
  },
  slots5: {
    id: 'slots5', name: 'Gold Rush Five Reel', reels: 5, rows: 3,
    lines: [[1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
      [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 1, 1, 1, 0]],
    strips: [strip('CLBNCLX7CLBD'), strip('LCBNLCW7BLCX'), strip('CLNBLCW7CLBD'), strip('LCBNCLXD7LCB'), strip('CLBNLCX7CLBW')],
    paytable: { cherry: { 3: 3, 4: 9, 5: 30 }, lemon: { 3: 4, 4: 12, 5: 40 }, bar: { 3: 8, 4: 24, 5: 80 },
      bell: { 3: 12, 4: 48, 5: 144 }, seven: { 3: 40, 4: 120, 5: 500 }, diamond: { 3: 60, 4: 300, 5: 1200 },
      wild: { 3: 100, 4: 500, 5: 2000 }, scatter: { 3: 2, 4: 10, 5: 50 } },
  },
};

const at = (m, reel, stop, row) => { const st = m.strips[reel]; return st[(stop + row) % st.length]; };
export const windowOf = (m, stops) => stops.map((s, r) => Array.from({ length: m.rows }, (_, row) => at(m, r, s, row)));

function lineMult(m, syms) {
  const pt = m.paytable;
  let target = null;
  for (const x of syms) { if (x !== 'wild') { target = x; break; } }
  let best = 0;
  const run = (sym) => { let n = 0; while (n < syms.length && (syms[n] === sym || syms[n] === 'wild')) n++; return n; };
  if (target && target !== 'scatter') best = (pt[target] && pt[target][run(target)]) || 0;
  let w = 0; while (w < syms.length && syms[w] === 'wild') w++;
  return Math.max(best, (pt.wild && pt.wild[w]) || 0);
}

/** Score a stop set. Returns { wins:[{line,symbol,count,mult,pay}], scatter, totalMult } with pays per unit LINE bet; scatter per TOTAL bet. */
export function evaluate(m, stops, bet = m.lines.length) {
  const win = windowOf(m, stops), lb = bet / m.lines.length;
  const wins = [];
  m.lines.forEach((ln, i) => {
    const syms = ln.map((row, r) => win[r][row]);
    const mult = lineMult(m, syms);
    if (mult) wins.push({ line: i, symbol: syms.find((x) => x !== 'wild') || 'wild', mult, pay: mult * lb });
  });
  let sc = 0;
  for (const col of win) for (const x of col) if (x === 'scatter') sc++;
  const sm = (m.paytable.scatter && m.paytable.scatter[sc]) || 0;
  if (sm) wins.push({ line: -1, symbol: 'scatter', count: sc, mult: sm, pay: sm * bet });
  return { wins, total: wins.reduce((a, w) => a + w.pay, 0) };
}

/** Bet must be a positive integer multiple of the number of lines. rng is the shared rng. */
export function spin(m, rng, bet) {
  if (!Number.isInteger(bet) || bet < m.lines.length || bet % m.lines.length) throw new RangeError('bet must be a multiple of ' + m.lines.length);
  const stops = m.strips.map((st) => rng.int(st.length));
  const r = evaluate(m, stops, bet);
  return { stops, window: windowOf(m, stops), wins: r.wins, total: r.total, nearMiss: nearMiss(m, stops) };
}

/** Near miss from the real stops: a pay line with one symbol short of a top-two prize, or 2 scatters. */
export function nearMiss(m, stops) {
  const win = windowOf(m, stops);
  const top = ['seven', 'diamond'];
  const last = m.reels - 1;
  for (const ln of m.lines) {
    const syms = ln.map((row, r) => win[r][row]);
    const head = syms.slice(0, last);
    for (const t of top) if (head.every((x) => x === t || x === 'wild') && syms[last] !== t && syms[last] !== 'wild') return { symbol: t, line: m.lines.indexOf(ln) };
  }
  let sc = 0; for (const col of win) for (const x of col) if (x === 'scatter') sc++;
  return sc === 2 ? { symbol: 'scatter', line: -1 } : null;
}

/** Exact RTP by enumerating every stop combination (returned / total bet). */
export function exactRtp(m) {
  const lens = m.strips.map((s) => s.length);
  const stops = lens.map(() => 0);
  let sum = 0, n = 0;
  for (;;) {
    sum += evaluate(m, stops).total / m.lines.length; n++;
    let i = 0;
    while (i < stops.length && ++stops[i] === lens[i]) stops[i++] = 0;
    if (i === stops.length) break;
  }
  return { rtp: sum / n, combos: n };
}

/** Paytable rows for the UI: [{ symbol, pays: {count: mult} }]. */
export const paytableRows = (m) => Object.entries(m.paytable).map(([symbol, pays]) => ({ symbol, pays }));
