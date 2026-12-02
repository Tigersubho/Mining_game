import { describe, it, expect } from 'vitest';
import { makePurse } from '../../src/engine/gameplay/casino/chips.js';
import { makeRng } from '../../src/engine/gameplay/casino/rng.js';
import { POCKETS, coverage, makeRoulette, placeBet, clearBets, spin } from '../../src/engine/gameplay/casino/roulette.js';
import { MACHINES, SYMBOLS, evaluate } from '../../src/engine/gameplay/casino/slots.js';
import * as H from '../../src/engine/gameplay/casino/uiHelpers.js';

const purse = (n) => makePurse({ balance: () => 0, debit: () => true, credit: () => {} }, { v: 1, chips: n });

describe('roulette panel helpers', () => {
  it('maps the layout and builds only valid, unique hit zones', () => {
    expect([H.numberAt(0, 0), H.numberAt(0, 2), H.numberAt(11, 0)]).toEqual([3, 1, 36]);
    for (let n = 1; n <= 36; n++) { const c = H.cellOf(n); expect(H.numberAt(c.col, c.row)).toBe(n); }
    const spots = H.insideSpots();
    for (const s of spots) { expect(coverage(s.type, s.arg)).not.toBeNull(); expect(H.betLabel(s.type, s.arg)).toBeTruthy(); }
    expect(new Set(spots.map((s) => H.betKey(s.type, s.arg))).size).toBe(spots.length);
    const count = (t) => spots.filter((s) => s.type === t).length;
    expect([count('split'), count('corner'), count('street'), count('sixline')]).toEqual([60, 22, 12, 11]);
  });

  it('lands every number under the pointer, always turning forward', () => {
    let rot = 0;
    for (const n of POCKETS) {
      const next = H.wheelRotation(n, rot);
      expect(next - rot).toBeGreaterThanOrEqual(5 * 360);
      const off = H.mod360(POCKETS.indexOf(n) * H.POCKET_STEP + next);
      expect(Math.min(off, 360 - off)).toBeLessThan(1e-6);
      rot = next;
    }
  });

  it('picks tier and chip values from the table id', () => {
    expect(H.tierFor('hl-0').id).toBe('highLimit');
    expect(H.tierFor('t-3').id).toBe('standard');
    for (const ref of ['hl-0', 't-3']) expect(Math.min(...H.chipValues(H.tierFor(ref)))).toBe(H.tierFor(ref).minBet);
  });

  it('debits the stake, pays the spin, refunds on cancel and repeats all or nothing', () => {
    const p = purse(100), s = makeRoulette({ purse: p });
    placeBet(s, { type: 'red', amount: 25 });
    expect(p.chips).toBe(75);
    clearBets(s);
    expect(p.chips).toBe(100);
    placeBet(s, { type: 'straight', arg: 7, amount: 5 });
    const r = spin(s, { int: () => 7 });
    expect([r.returned, p.chips]).toEqual([180, 275]);
    expect(H.repeatBets(s).ok).toBe(true);
    expect(p.chips).toBe(270);
    clearBets(s);
    p.bet(273);
    expect(H.repeatBets(s).ok).toBe(false); // needs 5, has 2
    expect(p.chips).toBe(2);
  });
});

describe('slot panel helpers', () => {
  it('chooses the machine, offers legal bets and has a view for every symbol', () => {
    expect(['slot-0', 'slot-2', 'slot-3', 'slot-119'].map((r) => H.machineFor(r).id)).toEqual(['slots3', 'slots5', 'slots3', 'slots5']);
    for (const m of Object.values(MACHINES)) for (const b of H.slotBets(m)) expect(b % m.lines.length).toBe(0);
    for (const s of SYMBOLS) expect(H.SYMBOL_VIEW[s].glyph).toBeTruthy();
  });

  it('plays a round: stake out, payout in; refuses when short', () => {
    const p = purse(1000), rng = makeRng(3);
    for (let i = 0; i < 20; i++) {
      const before = p.chips, r = H.slotRound(MACHINES.slots5, rng, p, 10);
      expect(p.chips).toBe(before - 10 + r.total);
    }
    const poor = purse(4);
    expect(H.slotRound(MACHINES.slots3, rng, poor, 5)).toBeNull();
    expect(poor.chips).toBe(4);
  });

  it('highlights as many cells as the paid run', () => {
    for (const m of Object.values(MACHINES)) {
      const rng = makeRng(11);
      for (let i = 0; i < 3000; i++) {
        const stops = m.strips.map((st) => rng.int(st.length));
        for (const w of evaluate(m, stops).wins) {
          const n = H.winCells(m, stops, [w]).size;
          if (w.line < 0) expect(n).toBe(w.count);
          else expect([m.paytable[w.symbol]?.[n], m.paytable.wild?.[n]]).toContain(w.mult);
        }
      }
    }
  });
});
