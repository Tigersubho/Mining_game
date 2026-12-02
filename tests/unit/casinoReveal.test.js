import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createCasino } from '../../src/engine/gameplay/casino/core.js';
import { createBar } from '../../src/engine/gameplay/casino/bar.js';
import { CHIPS_KEY } from '../../src/engine/gameplay/casino/wallet.js';
import { blackjack as BJ, poker as PK, roulette as RL, makeRng } from '../../src/engine/gameplay/casino/index.js';
import { bjDeal, bjAct, bjDealerStep } from '../../src/components/casino/Blackjack.jsx';
import { tcStart, tcPlay } from '../../src/components/casino/Poker.jsx';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
const make = () => {
  let s = {}; const store = { get: () => s, set: (p) => { s = { ...s, ...p }; } };
  const ats = { w: 5000, cash() { return this.w; }, spend(n) { this.w -= n; return true; }, receive(n) { this.w += n; } };
  const player = { pos: { x: 0, y: 0, z: 0 }, seat: { game: 'blackjack', h: 0 }, char: { drink() {} }, vx: 0, vz: 0 };
  const c = createCasino({ store, player, ats });
  c.actions.cashIn(1000);
  return { c, player, view: () => s.casino };
};
const saved = () => JSON.parse(mem.get(CHIPS_KEY)).chips;
beforeEach(() => mem.clear());

describe('reveal hold', () => {
  it('saves the win at once but publishes it only on release', () => {
    const { c, view } = make(), release = c.hold();
    c.purse.bet(600); c.purse.win(1200);
    expect([c.purse.chips, saved()]).toEqual([1600, 1600]);
    expect(view()).toMatchObject({ chips: 400, ledger: { chips: 400, won: 0, net: -600 } });
    c.settle(); expect(view().warning).toBe(null);
    release(); release();
    expect(view()).toMatchObject({ chips: 1600, ledger: { won: 1200, net: 600 } });
  });
  it('a refund undoes the wager and is not winnings', () => {
    const { c } = make(), s = RL.makeRoulette({ purse: c.purse });
    RL.placeBet(s, { type: 'red', amount: 50 }); RL.clearBets(s);
    expect(c.purse.ledger).toMatchObject({ chips: 1000, wagered: 0, won: 0, net: 0 });
  });
});

describe('ordering a drink at a table', () => {
  it('leaves the open stake alone, charges once and sends the waitress', () => {
    const { c, player } = make(), s = BJ.makeBlackjack({ purse: c.purse, rng: makeRng(3) });
    let arrived = false;
    const npcs = { sendWaitress: vi.fn(() => true), waitressArrived: () => arrived, releaseWaitress: vi.fn() };
    const bar = createBar({ purse: c.purse, player, npcs });
    expect(BJ.placeBet(s, 100).ok).toBe(true);
    expect(bar.buy('beer')).toBe(true); expect(bar.buy('beer')).toBe(false);
    arrived = true; bar.update(0.1); bar.update(0.1);
    expect([c.purse.chips, s.bet, npcs.sendWaitress.mock.calls.length]).toEqual([885, 100, 1]);
    expect(bar.view().holding.name).toBe('Draught beer');
  });
});

describe('result events', () => {
  it('blackjack and three card poker report each resolved hand once', () => {
    const { c } = make(), api = { purse: c.purse, settle() {}, result: vi.fn() }, s = BJ.makeBlackjack({ purse: c.purse, rng: makeRng(5) });
    bjDeal(s, api, 10);
    while (s.phase === 'playerTurn') { const a = BJ.legalActions(s); bjAct(s, api, a.includes('stand') ? 'stand' : 'decline'); }
    while (s.phase === 'dealerTurn') bjDealerStep(s, api);
    expect(api.result.mock.calls).toEqual([[{ net: s.results.net }]]);
    const t = PK.makeThreeCard({ purse: c.purse, rng: makeRng(2) });
    tcStart(t, 10, 0); tcPlay(t, api, false); tcPlay(t, api, false);
    expect(api.result.mock.calls.slice(1)).toEqual([[{ net: -10 }]]);
  });
});

vi.mock('../../src/ui/store', () => ({ useGame: (k) => (k === 'casino' ? { panel: globalThis.PANEL, ref: 't-1', chips: 500 } : null) }));
vi.mock('../../src/ui/engine', () => ({ engine: { current: { casino: { purse: { chips: 500 } } } } }));
describe('casino shell', () => {
  it('offers a drink at game panels only', async () => {
    const { default: Casino } = await import('../../src/components/Casino.jsx');
    const html = (panel) => { globalThis.PANEL = panel; return renderToStaticMarkup(createElement(Casino)); };
    for (const p of ['roulette', 'slots', 'blackjack', 'poker']) expect(html(p)).toContain('ORDER A DRINK');
    expect(html('bar')).not.toContain('ORDER A DRINK');
  });
});
