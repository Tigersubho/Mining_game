import { beforeEach, describe, expect, it } from 'vitest';
import { atsWallet, CHIPS_KEY } from '../../src/engine/gameplay/casino/wallet.js';
import { createCasino, pointFor } from '../../src/engine/gameplay/casino/core.js';
import { CASHIER, VALET, world, floorY } from '../../src/engine/world/casinoLayout.js';
import { casinoSeats } from '../../src/engine/world/casinoSeats.js';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const fakeAts = (cash) => ({ w: cash, cash() { return this.w; }, spend(n) { if (this.w < n) return false; this.w -= n; return true; }, receive(n) { this.w += n; } });
const fakeStore = () => { let s = {}; return { get: () => s, set: (p) => { s = { ...s, ...p }; } }; };
const at = (a) => { const w = world(a); return { x: w.x, y: floorY('ground'), z: w.z }; };
const make = (cash = 1000) => { const ats = fakeAts(cash), store = fakeStore(), player = { pos: at(CASHIER.customers[1]), seat: null }, c = createCasino({ store, player, ats }); c.update(); return { ats, store, player, c }; };
beforeEach(() => mem.clear());

describe('casino wallet', () => {
  it('never goes negative or spends twice', () => {
    const ats = fakeAts(100), w = atsWallet(ats);
    expect(w.debit(-5)).toBe(false); expect(w.debit(1.5)).toBe(false);
    expect(w.debit(100)).toBe(true); expect(w.debit(100)).toBe(false); expect(ats.w).toBe(0);
  });
  it('round trips cash and chips and restores chips', () => {
    const { ats, c, store } = make(1000);
    expect(c.actions.cashIn(2000)).toBe(false);
    expect(c.actions.cashIn(600)).toBe(true); expect(ats.w).toBe(400); expect(store.get().casino.chips).toBe(600);
    expect(c.purse.bet(700)).toBe(false); expect(c.purse.bet(100)).toBe(true);
    expect(make(0).c.purse.chips).toBe(500);
    expect(c.actions.cashOut()).toBe(500); expect(c.actions.cashOut()).toBe(0); expect(ats.w).toBe(900);
    expect(JSON.parse(mem.get(CHIPS_KEY)).chips).toBe(0);
  });
  it('survives a corrupt save', () => { mem.set(CHIPS_KEY, '{nope'); expect(make().c.purse.chips).toBe(0); });
});

describe('casino interaction', () => {
  it('chooses the prompt by position and seat', () => {
    const p = (pos, seat = null) => pointFor({ pos, seat });
    expect(p(at(CASHIER.customers[0]))).toMatchObject({ panel: 'cashier', text: '[I] Cash in at the cashier' });
    expect(p(at(VALET.valetSpot)).panel).toBe('valet');
    expect(p({ x: 0, y: 0, z: 0 })).toBe(null);
    expect(p({ ...at(CASHIER.customers[0]), y: floorY('first') })).toBe(null);
    const seats = casinoSeats(), panels = { roulette: 'roulette', blackjack: 'blackjack', poker: 'poker', slot: 'slots', bar: 'bar', booth: 'dance' };
    for (const [game, panel] of Object.entries(panels)) { const s = seats.find((q) => q.game === game); expect(p({ x: s.x, y: s.floor, z: s.z }, s)).toMatchObject({ panel, ref: s.ref }); }
    const l = seats.find((q) => q.game === 'lounge'); expect(p({ x: l.x, y: l.floor, z: l.z }, l)).toBe(null);
  });
  it('opens and closes panels', () => {
    const { c, store, player } = make();
    expect(store.get().casino.prompt.panel).toBe('cashier');
    expect(c.interact()).toBe(true); expect(store.get().casino).toMatchObject({ panel: 'cashier', prompt: null });
    c.close(); expect(store.get().casino.panel).toBe(null);
    expect(c.open('nope')).toBe(false);
    const s = casinoSeats().find((q) => q.game === 'blackjack'); player.pos = { x: s.x, y: s.floor, z: s.z }; player.seat = s; c.update(); c.interact();
    expect(store.get().casino).toMatchObject({ panel: 'blackjack', ref: s.ref, ti: s.ti });
    player.seat = null; c.update(); expect(store.get().casino.panel).toBe(null);
    player.pos = { x: 0, y: 0, z: 0 }; c.update(); expect(c.interact()).toBe(false);
  });
  it('warns about losses only when settled', () => {
    const { c, store } = make();
    c.actions.cashIn(1000); c.purse.bet(600); expect(store.get().casino.warning).toBe(null);
    c.settle(); expect(store.get().casino.warning.message).toBeTruthy();
    c.dismissWarning(); c.settle(); expect(store.get().casino.warning).toBe(null);
  });
});
