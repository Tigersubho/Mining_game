import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { blackjack as BJ, poker as PK, makeRng, makePurse } from '../../src/engine/gameplay/casino/index.js';
import { cardFace, tierFor } from '../../src/components/casino/Cards.jsx';
import Blackjack, { bjDeal, bjAct, bjDealerStep, bjLeave } from '../../src/components/casino/Blackjack.jsx';
import Poker, { tcStart, tcLeave, heDeal, heAct, heNpc, heLeave } from '../../src/components/casino/Poker.jsx';

const START = 100000;
const mkApi = () => {
  const purse = makePurse({ balance: () => 0, debit: () => true, credit: () => {} });
  purse.cashIn(START);
  return { purse, settle: vi.fn() };
};
// debits = credits + house take
const conserved = (p, take) => expect(p.ledger.wagered).toBe(p.ledger.won + take);
const bjTable = (api, seed) => BJ.makeBlackjack({ purse: api.purse, rng: makeRng(seed) });
const heTable = (api, seed) => PK.makeHoldem({ purse: api.purse, rng: makeRng(seed) });

describe('cards', () => {
  it('labels and colours', () => {
    expect(cardFace(0)).toEqual({ rank: 'A', suit: '♣', red: false, label: 'Ace of Clubs' });
    expect(cardFace(13 + 9)).toMatchObject({ rank: '10', red: true, label: '10 of Diamonds' });
    expect(cardFace(26 + 11)).toMatchObject({ rank: 'Q', suit: '♥', red: true });
    expect(cardFace(51)).toMatchObject({ rank: 'K', red: false, label: 'King of Spades' });
    expect([tierFor('hl-0').id, tierFor('t-3').id]).toEqual(['highLimit', 'standard']);
  });
  it('panels render', () => {
    for (const C of [Blackjack, Poker]) expect(renderToStaticMarkup(createElement(C, { casino: { ref: 't-1', chips: 500 }, api: mkApi() }))).toContain('Chips');
  });
});

describe('blackjack helpers', () => {
  it('full rounds conserve chips and settle once each', () => {
    const api = mkApi(), s = bjTable(api, 5);
    let take = 0;
    for (let i = 0; i < 40; i++) {
      expect(bjDeal(s, api, 10).ok).toBe(true);
      while (s.phase === 'playerTurn') { const a = BJ.legalActions(s); bjAct(s, api, ['insurance', 'split', 'double', 'stand', 'decline'].find((x) => a.includes(x))); }
      while (s.phase === 'dealerTurn') bjDealerStep(s, api);
      take -= s.results.net;
    }
    expect(api.settle).toHaveBeenCalledTimes(40);
    conserved(api.purse, take);
    expect(api.purse.chips).toBe(START - take);
  });
  it('leaving forfeits a pending hand, pays a finished one, and never charges twice', () => {
    let forfeited = false, paid = false;
    for (let seed = 1; seed < 200 && !(forfeited && paid); seed++) {
      const api = mkApi(), s = bjTable(api, seed);
      bjDeal(s, api, 10);
      if (s.phase !== 'playerTurn' || s.insuranceOpen) continue;
      if (!forfeited) { bjLeave(s, api); bjLeave(s, api); expect(api.purse.chips).toBe(START - 10); forfeited = true; }
      else {
        bjAct(s, api, 'stand'); bjLeave(s, api); bjLeave(s, api);
        expect(api.purse.chips).toBe(START + s.results.net); paid = true;
      }
      expect(api.settle).toHaveBeenCalledTimes(1);
    }
    expect(forfeited && paid).toBe(true);
  });
});

describe('poker helpers', () => {
  it('leaving three card mid-hand folds once', () => {
    const api = mkApi(), s = PK.makeThreeCard({ purse: api.purse, rng: makeRng(2) });
    expect(tcStart(s, 10, 5).ok).toBe(true);
    tcLeave(s, api); tcLeave(s, api);
    expect(api.settle).toHaveBeenCalledTimes(1);
    expect(s.result.parts.outcome).toBe('fold');
    conserved(api.purse, -s.result.net);
  });
  it("hold'em hands conserve chips and leaving returns the stack", () => {
    const api = mkApi(), s = heTable(api, 9), rng = makeRng(4);
    PK.sit(s, 500);
    for (let i = 0; i < 10 && s.stacks[0]; i++) {
      const before = s.stacks[0];
      heDeal(s, api);
      while (s.phase !== 'done') if (!heNpc(s, api, rng)) heAct(s, api, { type: PK.legal(s).check ? 'check' : 'call' });
      expect(s.stacks[0] + s.stacks[1]).toBe(before + s.npcBuyIn);
    }
    const stack = s.stacks[0];
    expect(heLeave(s, api)).toBe(stack);
    expect(heLeave(s, api)).toBe(0);
    expect(api.purse.chips).toBe(START - 500 + stack);
    conserved(api.purse, 500 - stack);
  });
  it("leaving hold'em mid-hand forfeits only the committed chips", () => {
    const api = mkApi(), s = heTable(api, 1);
    PK.sit(s, 500); heDeal(s, api);
    expect(s.stacks[0]).toBe(495); // player has the button: small blind posted
    heLeave(s, api); heLeave(s, api);
    expect(api.purse.chips).toBe(START - 5);
    expect(api.settle).toHaveBeenCalledTimes(1);
  });
});
