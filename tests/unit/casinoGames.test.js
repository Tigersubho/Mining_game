import { describe, it, expect } from 'vitest';
import {
  roulette as R, blackjack as BJ, slots as SL, poker as PK, makeRng, makePurse, lossCheck, GAMES, TABLE_TIERS, newDeck,
} from '../../src/engine/gameplay/casino/index.js';
import { defaultRng } from '../../src/engine/gameplay/casino/rng.js';

// card helper: c('As') -> index. Ranks A,2-9,T,J,Q,K; suits C,D,H,S
const RK = 'A23456789TJQK', SU = 'CDHS';
const c = (s) => SU.indexOf(s[1]) * 13 + RK.indexOf(s[0]);
const hand = (s) => s.split(' ').map(c);
const mkWallet = (n) => { const w = { n, balance: () => w.n, debit: (x) => (x <= w.n ? ((w.n -= x), true) : false), credit: (x) => { w.n += x; } }; return w; };

describe('rng', () => {
  it('seeded is deterministic, int is in range, shuffle permutes', () => {
    const a = makeRng(7), b = makeRng(7);
    expect([a.int(1000), a.int(1000)]).toEqual([b.int(1000), b.int(1000)]);
    const r = makeRng(1);
    for (let i = 0; i < 1000; i++) { const x = r.int(37); expect(x >= 0 && x < 37).toBe(true); }
    const sh = r.shuffle([...Array(52).keys()]);
    expect([...sh].sort((x, y) => x - y)).toEqual([...Array(52).keys()]);
    expect(() => r.int(0)).toThrow();
  });
  it('default rng works', () => { const x = defaultRng.int(6); expect(x >= 0 && x < 6).toBe(true); expect(makeRng()).toBe(defaultRng); });
  it('int is unbiased (chi-square sanity)', () => {
    const r = makeRng(3), n = 6, N = 60000, k = Array(n).fill(0);
    for (let i = 0; i < N; i++) k[r.int(n)]++;
    const chi = k.reduce((s, o) => s + (o - N / n) ** 2 / (N / n), 0);
    expect(chi).toBeLessThan(20.5); // df=5, p=0.001
  });
});

describe('chips and limits', () => {
  it('cash in/out converts 1:1, persists, tracks net', () => {
    const w = mkWallet(1000), p = makePurse(w);
    expect(p.cashIn(2000)).toBe(false);
    expect(p.cashIn(400)).toBe(true);
    expect(w.n).toBe(600); expect(p.chips).toBe(400);
    expect(p.bet(150)).toBe(true); expect(p.bet(999)).toBe(false);
    expect(p.ledger.net).toBe(-150);
    p.win(50);
    expect(p.cashOut()).toBe(300); expect(w.n).toBe(900); expect(p.ledger.net).toBe(-100);
    p.cashIn(100);
    const saved = JSON.parse(JSON.stringify(p.serialize()));
    const p2 = makePurse(w, saved); expect(p2.chips).toBe(100); expect(p2.ledger.net).toBe(0);
  });
  it('lossCheck warns once per threshold, no hard stop', () => {
    const w = mkWallet(100000), p = makePurse(w);
    p.cashIn(10000);
    expect(lossCheck(p.ledger)).toBeNull();
    p.bet(400); expect(lossCheck(p.ledger)).toBeNull();
    p.bet(100); const a = lossCheck(p.ledger); expect(a.level).toBe(1); expect(a.message).toBeTruthy();
    expect(lossCheck(p.ledger)).toBeNull();
    p.bet(1600); expect(lossCheck(p.ledger).level).toBe(2);
    p.bet(3000); expect(lossCheck(p.ledger).level).toBe(3);
    expect(lossCheck(p.ledger)).toBeNull();
    const q = makePurse(mkWallet(1000)); q.cashIn(200); q.bet(100);
    expect(lossCheck(q.ledger).id).toBe('pct'); // lost half of the cash-in
  });
  it('tiers and catalogue', () => {
    expect(TABLE_TIERS.highLimit.minBet).toBeGreaterThan(TABLE_TIERS.standard.maxBet / 10);
    expect(Object.keys(GAMES).sort()).toEqual(['blackjack', 'holdem', 'roulette', 'slots3', 'slots5', 'threeCardPoker']);
  });
});

describe('roulette', () => {
  it('wheel and colours', () => {
    expect(R.POCKETS.length).toBe(37); expect(new Set(R.POCKETS).size).toBe(37);
    expect(R.colourOf(0)).toBe('green'); expect(R.colourOf(1)).toBe('red'); expect(R.colourOf(2)).toBe('black');
    const reds = R.POCKETS.filter((n) => R.colourOf(n) === 'red'); expect(reds.length).toBe(18);
  });
  const ALL = [
    ['straight', 17, 35], ['split', [17, 18], 17], ['split', [0, 2], 17], ['street', 13, 11], ['corner', 17, 8], ['sixline', 13, 5],
    ['dozen', 2, 2], ['column', 3, 2], ['red', null, 1], ['black', null, 1], ['odd', null, 1], ['even', null, 1], ['low', null, 1], ['high', null, 1],
  ];
  it('payout ratios and exact 1/37 house edge for every bet type (all 37 outcomes)', () => {
    for (const [type, arg, ratio] of ALL) {
      expect(R.BET_TYPES[type].ratio).toBe(ratio);
      expect(R.houseEdge(type, arg)).toBeCloseTo(1 / 37, 12);
    }
    // every straight / dozen / column / street / corner instance too
    for (let n = 0; n <= 36; n++) expect(R.houseEdge('straight', n)).toBeCloseTo(1 / 37, 12);
    for (let s = 1; s <= 34; s += 3) { expect(R.houseEdge('street', s)).toBeCloseTo(1 / 37, 12); }
    for (let n = 1; n <= 32; n++) if (n % 3) expect(R.houseEdge('corner', n)).toBeCloseTo(1 / 37, 12);
  });
  it('coverage validity', () => {
    expect(R.coverage('split', [1, 5])).toBeNull(); expect(R.coverage('split', [3, 4])).toBeNull();
    expect(R.coverage('split', [3, 6])).toEqual([3, 6]); expect(R.coverage('corner', [3])).toBeNull();
    expect(R.coverage('corner', 3)).toBeNull(); expect(R.coverage('corner', 1)).toEqual([1, 2, 4, 5]);
    expect(R.coverage('street', 2)).toBeNull(); expect(R.coverage('dozen', 4)).toBeNull();
    expect(R.coverage('column', 1).slice(0, 3)).toEqual([1, 4, 7]); expect(R.coverage('dozen', 3)).toHaveLength(12);
    expect(R.coverage('straight', 37)).toBeNull(); expect(R.coverage('bogus')).toBeNull();
  });
  it('bet limits, locking, stacking, purse', () => {
    const p = makePurse(mkWallet(5000)); p.cashIn(5000);
    const s = R.makeRoulette({ minBet: 5, maxBet: 100, maxExposure: 300, purse: p });
    expect(R.placeBet(s, { type: 'red', amount: 4 }).ok).toBe(false);
    expect(R.placeBet(s, { type: 'red', amount: 101 }).ok).toBe(false);
    expect(R.placeBet(s, { type: 'red', amount: 100 }).ok).toBe(true);
    expect(R.placeBet(s, { type: 'red', amount: 5 }).ok).toBe(false); // stacked past max
    expect(R.placeBet(s, { type: 'black', amount: 100 }).ok).toBe(true);
    expect(R.placeBet(s, { type: 'odd', amount: 100 }).ok).toBe(true);
    expect(R.placeBet(s, { type: 'even', amount: 5 }).ok).toBe(false); // exposure 300
    expect(R.placeBet(s, { type: 'straight', arg: 40, amount: 5 }).ok).toBe(false);
    expect(p.chips).toBe(4700);
    R.lock(s); expect(R.placeBet(s, { type: 'low', amount: 5 }).ok).toBe(false); expect(R.clearBets(s)).toBe(false);
    s.locked = false;
    const r = R.spin(s, makeRng(5));
    expect(r.staked).toBe(300); expect(r.net).toBe(r.returned - 300);
    expect(p.chips).toBe(4700 + r.returned);
    expect(s.history[0]).toBe(r.number); expect(s.bets).toEqual([]);
    for (let i = 0; i < 30; i++) R.spin(s, makeRng(i));
    expect(s.history.length).toBe(20);
  });
  it('spin pays straight 35:1 (stake included) and refunds on clear', () => {
    const s = R.makeRoulette();
    R.placeBet(s, { type: 'straight', arg: 7, amount: 10 });
    const fake = { int: () => 7 };
    const r = R.spin(s, fake); expect(r.returned).toBe(360); expect(r.net).toBe(350); expect(r.colour).toBe('red');
    R.placeBet(s, { type: 'straight', arg: 7, amount: 10 });
    const r0 = R.spin(s, { int: () => 0 }); expect(r0.returned).toBe(0);
  });
  it('simulated RTP near 97.3%', () => {
    const rng = makeRng(11); let st = 0, ret = 0;
    const s = R.makeRoulette({ maxExposure: 1e9, maxBet: 1e9 });
    for (let i = 0; i < 40000; i++) { R.placeBet(s, { type: 'straight', arg: rng.int(37), amount: 10 }); const r = R.spin(s, rng); st += r.staked; ret += r.returned; }
    expect(ret / st).toBeGreaterThan(0.9); expect(ret / st).toBeLessThan(1.05);
  });
});

describe('blackjack', () => {
  it('hand values', () => {
    expect(BJ.handValue(hand('AS KH'))).toEqual({ total: 21, soft: true, bust: false });
    expect(BJ.handValue(hand('AS AH 9C'))).toEqual({ total: 21, soft: true, bust: false });
    expect(BJ.handValue(hand('AS AH KC 9D'))).toEqual({ total: 21, soft: false, bust: false });
    expect(BJ.handValue(hand('KS QH 5C')).bust).toBe(true);
    expect(BJ.handValue(hand('AS 6H')).soft).toBe(true);
    expect(BJ.isBlackjack(hand('AS KH'))).toBe(true); expect(BJ.isBlackjack(hand('7S 7H 7C'))).toBe(false);
  });
  // scripted table: shoe order p1,d1,p2,d2, then draws
  const table = (cards, chips = 1000) => {
    const p = makePurse(mkWallet(chips)); p.cashIn(chips);
    const s = BJ.makeBlackjack({ purse: p, rng: makeRng(1) });
    s.shoe = hand(cards); s.pos = 0; s.cut = 1e9; return s;
  };
  const round = (s, bet = 10) => { BJ.placeBet(s, bet); BJ.deal(s); return s; };
  it('shoe: 6 decks, cut at 75%, built by the rng', () => {
    const a = BJ.makeBlackjack({ rng: makeRng(1) }), b = BJ.makeBlackjack({ rng: makeRng(1) }), d = BJ.makeBlackjack({ rng: makeRng(2) });
    expect(a.shoe.length).toBe(312); expect(a.cut).toBe(234);
    expect(a.shoe).toEqual(b.shoe); expect(a.shoe).not.toEqual(d.shoe);
    expect([...a.shoe].sort((x, y) => x - y)).toEqual([...newDeck(6)].sort((x, y) => x - y));
  });
  it('reshuffles after the cut card', () => {
    const s = BJ.makeBlackjack({ rng: makeRng(1) }); const first = s.shoe.slice();
    s.pos = s.cut; BJ.placeBet(s, 10); BJ.deal(s);
    expect(s.shoe).not.toEqual(first); expect(s.pos).toBeLessThan(10);
  });
  it('blackjack pays 3:2 immediately; hole card hidden until dealer turn', () => {
    const s = round(table('AS 7D KH 9C')); // player AS KH, dealer 7D 9C
    expect(s.phase).toBe('settle'); expect(s.results.returned).toBe(25); expect(s.purse.chips).toBe(1015);
    const t = table('9S 7D 8H 9C'); round(t);
    expect(BJ.view(t).dealer[1]).toBeNull(); expect(t.phase).toBe('playerTurn');
    expect(BJ.legalActions(t)).toEqual(['hit', 'stand', 'double']);
    BJ.act(t, 'stand'); expect(BJ.view(t).dealer[1]).not.toBeNull();
  });
  it('dealer stands on soft 17, hits 16, busts', () => {
    let s = table('TS AD 8H 6C 5H'); round(s); BJ.act(s, 'decline'); BJ.act(s, 'stand'); // dealer A+6 = soft 17 -> stands
    BJ.dealerPlay(s); expect(s.dealer.length).toBe(2); expect(s.results.hands[0].result).toBe('win'); // 18 > 17
    s = table('TS TD 8H 6C 9H'); round(s); BJ.act(s, 'stand'); BJ.dealerPlay(s); // 16 -> draws 9 -> 25 bust
    expect(s.dealer.length).toBe(3); expect(s.results.hands[0].result).toBe('win'); expect(s.purse.chips).toBe(1010);
  });
  it('player bust loses and the dealer does not draw; push on equal totals', () => {
    let s = table('TS 9D 6H 7C KH'); round(s); BJ.act(s, 'hit');
    expect(s.phase).toBe('settle'); expect(s.results.hands[0].result).toBe('bust'); expect(s.dealer.length).toBe(2); expect(s.purse.chips).toBe(990);
    s = table('TS 9D 9H 9C'); round(s); BJ.act(s, 'stand'); BJ.dealerPlay(s); // 19 v 18? p=T+9=19,d=18
    expect(s.results.hands[0].result).toBe('win');
    s = table('TS 9D 8H TC'); round(s); BJ.act(s, 'stand'); BJ.dealerPlay(s); // 18 v 19
    expect(s.results.hands[0].result).toBe('lose');
    s = table('TS TD 8H 8C'); round(s); BJ.act(s, 'stand'); BJ.dealerPlay(s);
    expect(s.results.hands[0].result).toBe('push'); expect(s.purse.chips).toBe(1000);
  });
  it('double: stakes twice, one card, done', () => {
    const s = table('5S 9D 6H 8C TH'); round(s); expect(BJ.legalActions(s)).toContain('double');
    BJ.act(s, 'double'); expect(s.hands[0].bet).toBe(20); expect(s.hands[0].cards.length).toBe(3);
    BJ.dealerPlay(s); expect(s.results.staked).toBe(20); expect(s.results.hands[0].result).toBe('win'); // 21 v 17
    expect(s.purse.chips).toBe(1020);
    const t = table('5S 9D 6H 8C 2H'); round(t); BJ.act(t, 'hit'); expect(BJ.legalActions(t)).not.toContain('double');
  });
  it('split once, split aces get one card, extra stake bookkept', () => {
    let s = table('8S 6D 8H TC 3H 2H TS 9C'); round(s); expect(BJ.legalActions(s)).toContain('split');
    BJ.act(s, 'split'); expect(s.hands.length).toBe(2); expect(s.purse.chips).toBe(980);
    expect(s.hands[0].cards).toEqual(hand('8S 3H')); expect(s.hands[1].cards).toEqual(hand('8H 2H'));
    expect(BJ.legalActions(s)).not.toContain('split');
    BJ.act(s, 'stand'); BJ.act(s, 'stand'); BJ.dealerPlay(s); // 11 and 10 vs dealer 6+T=16 draws TS=26? shoe: next TS
    expect(s.results.staked).toBe(20); expect(s.results.hands.map((h) => h.result)).toEqual(['win', 'win']); // dealer busts
    s = table('AS 6D AH TC 9H KH 9C'); round(s); BJ.act(s, 'split');
    expect(s.hands.every((h) => h.done && h.cards.length === 2)).toBe(true); // 21 isn't blackjack after split
    expect(s.phase).toBe('dealerTurn'); BJ.dealerPlay(s);
    expect(s.results.hands[0].result).not.toBe('blackjack');
  });
  it('insurance 2:1 and dealer blackjack', () => {
    let s = table('9S AD 8H KC'); round(s); expect(BJ.legalActions(s)).toEqual(['insurance', 'decline']);
    BJ.act(s, 'insurance'); expect(s.phase).toBe('settle'); // dealer BJ: insurance returns 15, main bet lost
    expect(s.results.returned).toBe(15); expect(s.purse.chips).toBe(1000 - 10 - 5 + 15);
    s = table('9S AD 8H 6C TH'); round(s); BJ.act(s, 'insurance'); expect(s.phase).toBe('playerTurn'); expect(s.purse.chips).toBe(985);
    s = table('AS AD KH KC'); round(s); BJ.act(s, 'decline'); expect(s.results.hands[0].result).toBe('push');
  });
  it('bet validation', () => {
    const s = table('9S 9D 9H 9C');
    expect(BJ.placeBet(s, 3).ok).toBe(false); expect(BJ.placeBet(s, 4).ok).toBe(false); expect(BJ.placeBet(s, 1000).ok).toBe(false);
    expect(BJ.placeBet(s, 10).ok).toBe(true); expect(() => BJ.act(s, 'hit')).toThrow();
  });
  // basic strategy bot (no surrender; double hard 9-11 / soft 13-18 vs weak; split A,8)
  function strategy(s) {
    const h = s.hands[s.active], v = BJ.handValue(h.cards), up = BJ.cardValue(s.dealer[0]), A = BJ.legalActions(s);
    if (A.includes('split') && (h.cards[0] % 13 === 0 || BJ.cardValue(h.cards[0]) === 8)) return 'split';
    const dbl = A.includes('double');
    if (!v.soft) {
      if (dbl && (v.total === 11 || (v.total === 10 && up < 10) || (v.total === 9 && up >= 3 && up <= 6))) return 'double';
      if (v.total >= 17) return 'stand';
      if (v.total >= 13) return up >= 2 && up <= 6 ? 'stand' : 'hit';
      if (v.total === 12) return up >= 4 && up <= 6 ? 'stand' : 'hit';
      return 'hit';
    }
    if (dbl && v.total >= 15 && v.total <= 18 && up >= 4 && up <= 6) return 'double';
    if (v.total >= 19) return 'stand';
    if (v.total === 18) return up >= 9 || up === 11 ? 'hit' : 'stand';
    return 'hit';
  }
  it('Monte Carlo basic strategy RTP in a sane band (fixed seed)', () => {
    const s = BJ.makeBlackjack({ rng: makeRng(2024), minBet: 2 }); let staked = 0, ret = 0;
    for (let i = 0; i < 60000; i++) {
      BJ.placeBet(s, 2); BJ.deal(s);
      if (s.insuranceOpen) BJ.act(s, 'decline');
      while (s.phase === 'playerTurn') BJ.act(s, strategy(s));
      if (s.phase === 'dealerTurn') BJ.dealerPlay(s);
      staked += s.results.staked; ret += s.results.returned; BJ.nextRound(s);
    }
    const rtp = ret / staked;
    expect(rtp).toBeGreaterThan(0.98); expect(rtp).toBeLessThan(1.0);
  });
});

describe('slots', () => {
  it('exact RTP in 92-96% by full enumeration', () => {
    const a = SL.exactRtp(SL.MACHINES.slots3), b = SL.exactRtp(SL.MACHINES.slots5);
    expect(a.combos).toBe(8000); expect(a.rtp).toBeGreaterThan(0.92); expect(a.rtp).toBeLessThan(0.96);
    expect(b.combos).toBe(248832); expect(b.rtp).toBeGreaterThan(0.92); expect(b.rtp).toBeLessThan(0.96);
  });
  it('line evaluation: wild substitutes, scatter pays anywhere', () => {
    const m = SL.MACHINES.slots3;
    const mk = (a, b, c3) => ({ ...m, strips: [[a, 'lemon', 'lemon'], [b, 'lemon', 'lemon'], [c3, 'lemon', 'lemon']] });
    // stop 0 -> window rows [x, lemon, lemon]; centre row is lemon,lemon,lemon
    expect(SL.evaluate(mk('bar', 'bar', 'bar'), [0, 0, 0], 1).total).toBe(7);
    const w = { ...m, strips: [['x', 'seven', 'x'], ['x', 'wild', 'x'], ['x', 'seven', 'x']] };
    expect(SL.evaluate(w, [0, 0, 0], 2).total).toBe(100); // seven wild seven = 50x on bet 2
    const m5 = SL.MACHINES.slots5; const sc = { ...m5, strips: m5.strips.map(() => ['scatter', 'x', 'x']) };
    const r = SL.evaluate(sc, [0, 0, 0, 0, 0], 10); expect(r.wins.find((x) => x.symbol === 'scatter').pay).toBe(500); // 5 scatters = 50x total bet
  });
  it('spin returns stops, wins consistent with window; near-miss uses the real stops', () => {
    const m = SL.MACHINES.slots5, rng = makeRng(9); let tot = 0;
    for (let i = 0; i < 2000; i++) {
      const r = SL.spin(m, rng, 10);
      expect(r.stops.length).toBe(5); expect(r.total).toBe(r.wins.reduce((a, w) => a + w.pay, 0));
      expect(SL.evaluate(m, r.stops, 10).total).toBe(r.total); tot += r.total;
    }
    expect(tot / 20000).toBeGreaterThan(0.6); expect(tot / 20000).toBeLessThan(1.3);
    expect(() => SL.spin(m, rng, 15)).toThrow();
    const m3 = SL.MACHINES.slots3, near = { ...m3, strips: [['seven', 'x', 'x'], ['seven', 'x', 'x'], ['lemon', 'x', 'x']] };
    expect(SL.nearMiss({ ...near, lines: [[0, 0, 0]] }, [0, 0, 0])).toEqual({ symbol: 'seven', line: 0 });
    expect(SL.paytableRows(m3).find((x) => x.symbol === 'seven').pays[3]).toBe(50);
  });
});

describe('poker: three card', () => {
  it('ranks: SF > trips > straight > flush > pair > high', () => {
    const v = (s) => PK.eval3(hand(s));
    const order = [v('AS 2D 9H'), v('AS 3D 9H'), v('2S 2D 9H'), v('5S 9S KS'), v('4S 5D 6H'), v('7S 7D 7H'), v('4S 5S 6S')];
    // not sorted by index; check sort by cmp
    const names = order.slice().sort((a, b) => PK.cmp(a.score, b.score)).map((h) => h.name);
    expect(names).toEqual(['high', 'high', 'pair', 'flush', 'straight', 'threeKind', 'straightFlush']);
    expect(v('AS 2D 3H').name).toBe('straight'); expect(v('QS KD AH').name).toBe('straight');
    expect(PK.cmp(v('QS KD AH').score, v('AS 2D 3H').score)).toBeGreaterThan(0);
    expect(PK.cmp(v('2S 3D 4H').score, v('AS 2D 3H').score)).toBeGreaterThan(0); // A-2-3 lowest
    expect(v('KS QS 2H').name).toBe('high'); expect(v('KS QS 2S').name).toBe('flush');
  });
  it('kickers and ties', () => {
    const v = (s) => PK.eval3(hand(s)).score;
    expect(PK.cmp(v('9S 9D 2H'), v('9C 9H 3D'))).toBeLessThan(0);
    expect(PK.cmp(v('KS 3D 2H'), v('KC 4H 2D'))).toBeLessThan(0);
    expect(PK.cmp(v('KS 4D 2H'), v('KC 4H 2D'))).toBe(0);
    expect(PK.cmp(v('3S 9D 9H'), v('9C 3H 9D'))).toBe(0);
  });
  it('dealer qualification and payouts', () => {
    const S = (p, d, o) => PK.settleThreeCard(hand(p), hand(d), o);
    // dealer J-high doesn't qualify: ante 1:1, play push
    let r = S('2S 5D 9H', 'JS 5H 3D', { ante: 10, played: true }); expect(r.net).toBe(10); expect(r.parts.outcome).toBe('dealerNoQualify');
    // dealer Q-high qualifies, player lower -> lose both
    r = S('2S 5D 9H', 'QS 5H 3D', { ante: 10, played: true }); expect(r.net).toBe(-20);
    r = S('KS 5D 9H', 'QS 5H 3D', { ante: 10, played: true }); expect(r.net).toBe(20);
    r = S('QS 5D 3H', 'QC 5H 3D', { ante: 10, played: true }); expect(r.net).toBe(0); // tie
    // ante bonus even when dealer wins: straight 1:1
    r = S('4S 5D 6H', 'AS AD AH', { ante: 10, played: true }); expect(r.net).toBe(-20 + 10);
    r = S('4S 5S 6S', 'JS 5H 3D', { ante: 10, played: true }); expect(r.net).toBe(10 + 0 + 50); // dealer no qualify: ante 10, play push, SF bonus 50
    r = S('7S 7D 7H', 'AS AD 3H', { ante: 10, played: true }); expect(r.net).toBe(20 + 40);
    // fold loses ante only; pair plus still pays
    r = S('7S 7D 2H', 'AS AD 3H', { ante: 10, pairPlus: 10, played: false }); expect(r.net).toBe(-10 + 10);
    expect(S('4S 5S 6S', 'AS AD 3H', { ante: 5, pairPlus: 5, played: false }).parts.pairPlus).toBe(205);
    expect(PK.tcShouldPlay(hand('QS 6D 4H'))).toBe(true); expect(PK.tcShouldPlay(hand('QS 6D 3H'))).toBe(false);
  });
  it('Pair Plus house edge exact over all 22100 hands (2.32%)', () => {
    const cards = [...Array(52).keys()]; let ret = 0, n = 0;
    for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) for (let d = b + 1; d < 52; d++) {
      const h = PK.eval3([a, b, d]); n++; ret += PK.PAIR_PLUS[h.name] ? PK.PAIR_PLUS[h.name] + 1 : 0;
    }
    expect(n).toBe(22100); expect(1 - ret / n).toBeCloseTo(0.0232, 3);
    expect(cards.length).toBe(52);
  });
  it('Ante/Play Monte Carlo with textbook strategy: edge ~3.4% of the ante', () => {
    const p = makePurse(mkWallet(1e9)); p.cashIn(1e9);
    const s = PK.makeThreeCard({ purse: p, rng: makeRng(31), maxBet: 1000 }); let ante = 0, net = 0;
    for (let i = 0; i < 80000; i++) {
      PK.tcBet(s, 10); PK.tcDeal(s); const r = PK.tcDecide(s, PK.tcShouldPlay(s.player)).result;
      ante += 10; net += r.net; PK.tcNext(s);
    }
    expect(net / ante).toBeGreaterThan(-0.07); expect(net / ante).toBeLessThan(0.0); // true value about -0.0337
    expect(p.ledger.net).toBe(net);
  });
  it('limits', () => {
    const s = PK.makeThreeCard({ rng: makeRng(1) });
    expect(PK.tcBet(s, 1).ok).toBe(false); expect(PK.tcBet(s, 10, 2000).ok).toBe(false); expect(PK.tcBet(s, 10, 10).ok).toBe(true);
  });
});

describe('poker: holdem', () => {
  const sc = (s) => PK.best5(hand(s));
  it('hand rankings', () => {
    const order = ['2S 5D 7H 9C JD', '2S 2D 7H 9C JD', '2S 2D 7H 7C JD', '2S 2D 2H 7C JD', '2S 3D 4H 5C 6D', '2S 5S 7S 9S JS',
      '2S 2D 2H 7C 7D', '2S 2D 2H 2C 7D', '2S 3S 4S 5S 6S'];
    for (let i = 1; i < order.length; i++) expect(PK.cmp(sc(order[i]), sc(order[i - 1]))).toBeGreaterThan(0);
    expect(PK.handName(sc('AS KS QS JS TS'))).toBe('straightFlush');
    expect(PK.cmp(sc('AS 2D 3H 4C 5D'), sc('2S 3D 4H 5C 6D'))).toBeLessThan(0); // wheel is the lowest straight
  });
  it('kickers, ties, best of seven', () => {
    expect(PK.cmp(sc('AS AD KH 7C 2D 3H 4S'), sc('AC AH QH 7D 2S 3C 4D'))).toBeGreaterThan(0); // kicker K > Q
    expect(PK.cmp(sc('AS KD QH JC 9D 2H 3S'), sc('AC KH QD JS 9C 2D 3C'))).toBe(0);
    expect(PK.handName(sc('2S 2D 2H 9C 9D 9H KS'))).toBe('fullHouse');
    expect(sc('2S 2D 2H 9C 9D 9H KS')[1]).toBe(9); // 999 22 beats 222 99
    expect(PK.handName(sc('AS KS 3S 9S 2S AD AH'))).toBe('flush');
    expect(PK.handName(sc('5S 6D 7H 8C 9D 9H 9S'))).toBe('straight');
    expect(PK.handName(sc('2S 2D 3H 3C 4D 4H AS'))).toBe('twoPair'); expect(sc('2S 2D 3H 3C 4D 4H AS')).toEqual([2, 4, 3, 14]);
  });
  // seat0 player, seat1 npc; deck order: h0a h1a h0b h1b board...
  const T = (deckStr, o = {}) => {
    const p = makePurse(mkWallet(5000)); p.cashIn(5000);
    const s = PK.makeHoldem({ purse: p, rng: makeRng(1), ...o }); PK.sit(s, 1000); s.button = 1; // first hand: button = seat 0
    PK.startHand(s, hand(deckStr)); return s;
  };
  const total = (s) => s.stacks[0] + s.stacks[1] + s.pot + s.bets[0] + s.bets[1];
  it('blinds, betting rounds, showdown pays the winner', () => {
    // player AS AD, npc KS KD ; board 2C 7H 9D 3S JC
    const s = T('AS KS AD KD 2C 7H 9D 3S JC');
    expect(s.button).toBe(0); expect(s.toAct).toBe(0); expect(s.bets).toEqual([5, 10]);
    expect(total(s)).toBe(2000);
    const L = PK.legal(s); expect(L.call).toBe(5); expect(L.check).toBe(false); expect(L.raise).toEqual({ min: 20, max: 1000 });
    expect(() => PK.apply(s, { type: 'check' })).toThrow(); expect(() => PK.apply(s, { type: 'raise', to: 15 })).toThrow();
    PK.apply(s, { type: 'call' }); expect(s.phase).toBe('preflop'); expect(s.toAct).toBe(1); // BB option
    PK.apply(s, { type: 'check' }); expect(s.phase).toBe('flop'); expect(s.board).toEqual(hand('2C 7H 9D')); expect(s.toAct).toBe(1);
    PK.apply(s, { type: 'raise', to: 20 }); PK.apply(s, { type: 'call' });
    expect(s.phase).toBe('turn'); PK.apply(s, { type: 'check' }); PK.apply(s, { type: 'check' });
    expect(s.phase).toBe('river'); PK.apply(s, { type: 'check' }); PK.apply(s, { type: 'check' });
    expect(s.phase).toBe('done'); expect(s.result.winner).toBe(0); expect(s.result.names).toEqual(['pair', 'pair']);
    expect(s.stacks[0]).toBe(1030); expect(s.result.delta).toBe(30); expect(total(s)).toBe(2000);
    expect(PK.leave(s)).toBe(1030);
  });
  it('fold ends the hand; split pot on tie; all-in with uncalled refund', () => {
    let s = T('AS KS AD KD 2C 7H 9D 3S JC'); PK.apply(s, { type: 'fold' });
    expect(s.result.winner).toBe(1); expect(s.stacks[0]).toBe(995); expect(s.stacks[1]).toBe(1005);
    s = T('AS KS 2D 3D QC QH 9D 5S JC'); // both play the board? player A2 npc K3, board QQ9 5 J -> both QQ + A... A beats K
    PK.apply(s, { type: 'raise', to: 1000 }); expect(PK.legal(s).raise).toBeNull(); PK.apply(s, { type: 'call' });
    expect(s.phase).toBe('done'); expect(s.result.reason).toBe('showdown'); expect(s.stacks[0]).toBe(2000);
    s = T('AS AH 2D 3D 8C 8H 9D 5S JC', { npcBuyIn: 300 }); // npc has only 300
    PK.apply(s, { type: 'raise', to: 1000 }); PK.apply(s, { type: 'call' });
    expect(s.pot === 0 && s.phase === 'done').toBe(true); expect(s.stacks[0] + s.stacks[1]).toBe(1300); // 700 uncalled returned
    s = T('AS AH AD AC 2C 7H 9D 3S JC'); // both play board? ties: A2.. player AS AD, npc AH AC: same pair rank
    PK.apply(s, { type: 'call' }); PK.apply(s, { type: 'check' });
    for (let i = 0; i < 6; i++) PK.apply(s, { type: 'check' });
    expect(s.result.winner).toBe(-1); expect(s.stacks[0]).toBe(1000);
  });
  it('NPC never makes an illegal move; chips are conserved; stacks never negative', () => {
    const rng = makeRng(77), p = makePurse(mkWallet(1e9)); p.cashIn(1e9);
    const s = PK.makeHoldem({ purse: p, rng, npcBuyIn: 800 }); PK.sit(s, 1000);
    let hands = 0, folds = 0, raises = 0;
    for (let h = 0; h < 600; h++) {
      if (s.stacks[0] < 20) PK.sit(s, 1000 - s.stacks[0]);
      const before = s.stacks[0];
      PK.startHand(s, null); hands++;
      let guard = 0;
      while (s.phase !== 'done') {
        expect(++guard).toBeLessThan(60);
        expect(total(s)).toBe(before + 800);
        if (s.toAct === 1) { const a = PK.npcAction(s, rng); if (a.type === 'fold') folds++; if (a.type === 'raise') raises++; PK.apply(s, a); }
        else { // random but legal player
          const L = PK.legal(s), r = rng.next();
          if (L.raise && r < 0.25) PK.apply(s, { type: 'raise', to: L.raise.min + rng.int(L.raise.max - L.raise.min + 1) });
          else if (L.check) PK.apply(s, { type: 'check' });
          else if (r < 0.8) PK.apply(s, { type: 'call' }); else PK.apply(s, { type: 'fold' });
        }
        expect(s.stacks[0]).toBeGreaterThanOrEqual(0); expect(s.stacks[1]).toBeGreaterThanOrEqual(0);
      }
      expect(s.stacks[0] + s.stacks[1]).toBe(before + 800);
    }
    expect(hands).toBe(600); expect(folds).toBeGreaterThan(0); expect(raises).toBeGreaterThan(0);
  });
});
