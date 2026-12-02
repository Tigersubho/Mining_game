'use client';
import { useEffect, useState } from 'react';
import { makeBlackjack, placeBet, deal, act, dealerStep, dealerPlay, nextRound, view, handValue } from '../../engine/gameplay/casino/blackjack.js';
import { makeRng } from '../../engine/gameplay/casino/rng.js';
import { Act, Hand, useKeys, useTable, tierFor, signed } from './Cards.jsx';

const DEALER_MS = 650;
const ACTIONS = { hit: ['H', 'Hit'], stand: ['S', 'Stand'], double: ['X', 'Double'], split: ['P', 'Split'], insurance: ['I', 'Insurance'], decline: ['N', 'No insurance'] };
const RESULT = { blackjack: 'Blackjack!', win: 'Win', push: 'Push', lose: 'Lose', bust: 'Bust' };

const resolved = (s, api) => { if (s.phase === 'settle') { api.result?.({ net: s.results.net }); api.settle(); } };
export function bjDeal(s, api, amount) {
  if (s.phase === 'settle') nextRound(s);
  const r = placeBet(s, amount);
  if (r.ok) { deal(s); resolved(s, api); }
  return r;
}
export function bjAct(s, api, a) { act(s, a); resolved(s, api); }
export function bjDealerStep(s, api) { dealerStep(s); resolved(s, api); }
/** Leaving the table: with decisions pending, the debited bets (and insurance) are forfeited; once only the dealer is left to draw, the round is paid out. */
export function bjLeave(s, api) {
  if (s.phase === 'dealerTurn') dealerPlay(s);
  else if (s.phase === 'playerTurn') { s.phase = 'betting'; s.bet = 0; s.hands = []; s.dealer = []; s.insuranceOpen = false; }
  else return;
  api.settle();
}

export default function Blackjack({ casino, api }) {
  const tier = tierFor(casino.ref), hl = tier.id === 'highLimit', min = tier.minBet + (tier.minBet % 2);
  const [s, draw, tick] = useTable(() => makeBlackjack({ minBet: tier.minBet, maxBet: tier.maxBet, purse: api.purse, rng: makeRng() }), api, bjLeave);
  const [bet, setBet] = useState(min), [error, setError] = useState('');
  const root = useKeys();
  useEffect(() => {
    if (s.phase !== 'dealerTurn') return undefined;
    const t = setTimeout(() => { if (s.phase === 'dealerTurn') { bjDealerStep(s, api); draw(); } }, DEALER_MS);
    return () => clearTimeout(t);
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const v = s.phase === 'betting' ? null : view(s), idle = s.phase === 'betting' || s.phase === 'settle';
  const go = () => { const r = bjDeal(s, api, bet); setError(r.ok ? '' : r.error); draw(); };
  const play = (a) => { if (view(s).actions.includes(a)) { bjAct(s, api, a); draw(); } };

  return (
    <div className="cas-bj-table" ref={root}>
      <p className="casino-money"><span>{tier.name}: {tier.minBet}-{tier.maxBet}</span><span>Chips <b>{casino.chips.toLocaleString('en-US')}</b></span><span>Shoe {s.shoe.length - s.pos} cards{s.pos >= s.cut ? ' (shuffle next deal)' : ''}</span></p>
      {v && <>
        <Hand title="Dealer" cards={v.dealer} note={v.dealerTotal} />
        <div className="cas-bj-hands">
          {v.hands.map((h, i) => <Hand key={i} title={v.hands.length > 1 ? `Hand ${i + 1}` : 'You'} cards={h.cards} active={v.phase === 'playerTurn' && v.hands.length > 1 && i === v.active}
            note={`${handValue(h.cards).total} · bet ${h.bet}${h.result ? ` · ${RESULT[h.result]}` : ''}`} />)}
        </div>
      </>}
      <p className="cas-bj-banner" role="status">
        {v?.results ? `${v.results.net > 0 ? 'You win' : v.results.net < 0 ? 'House wins' : 'Push'} ${signed(v.results.net)}${v.results.insuranceReturned ? ` (insurance paid ${v.results.insuranceReturned})` : ''}`
          : v?.insuranceOpen ? 'Dealer shows an Ace. Insurance?' : s.phase === 'dealerTurn' ? 'Dealer draws...' : ''}
      </p>
      {idle ? <>
        <div className="casino-row" role="group" aria-label="Bet chips">
          {(hl ? [100, 500, 1000, 5000] : [2, 10, 50, 100]).map((n) => <button key={n} type="button" className="btn" disabled={bet + n > tier.maxBet} onClick={() => setBet(bet + n)}>+{n}</button>)}
          <Act k="C" onClick={() => setBet(0)}>Clear</Act>
        </div>
        <Act k="D" primary disabled={bet < min || bet > casino.chips} onClick={go}>Deal {bet}</Act>
        {bet > casino.chips && <p className="casino-ledger">Not enough chips for this bet.</p>}
      </> : <div className="casino-row">{v.actions.map((a) => <Act key={a} k={ACTIONS[a][0]} onClick={() => play(a)}>{ACTIONS[a][1]}</Act>)}</div>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
