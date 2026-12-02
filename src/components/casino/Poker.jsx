'use client';
import { useEffect, useState } from 'react';
import { PAIR_PLUS, ANTE_BONUS, makeThreeCard, tcBet, tcDeal, tcDecide, tcNext, tcShouldPlay, eval3,
  makeHoldem, sit, leave, startHand, legal, apply, npcAction, best5, handName } from '../../engine/gameplay/casino/poker.js';
import { makeRng } from '../../engine/gameplay/casino/rng.js';
import { Act, Hand, useKeys, useTable, tierFor, signed } from './Cards.jsx';

const NPC = 'Lounge Crooner', THINK_MS = 900;
const NAMES = { high: 'High card', highCard: 'High card', pair: 'Pair', twoPair: 'Two pair', flush: 'Flush', straight: 'Straight', threeKind: 'Three of a kind', fullHouse: 'Full house', fourKind: 'Four of a kind', straightFlush: 'Straight flush' };
const OUTCOME = { win: 'You beat the dealer', lose: 'Dealer wins', push: 'Push', dealerNoQualify: 'Dealer does not qualify', fold: 'You folded' };
const LINES = {
  fold: ['Not my song tonight.', 'I will sit this verse out.'], check: ['Take it slow, friend.', 'I am just humming along.'],
  call: ['I will stay for the chorus.', 'Sure, I am listening.'], raise: ['Let us turn up the volume.', 'This one is a showstopper.'],
};
const SAYS = { fold: 'Folds', check: 'Checks', call: 'Calls', raise: 'Raises to' };

// ---- Three Card Poker helpers
export function tcStart(s, ante, pairPlus) {
  if (s.phase === 'settle') tcNext(s);
  const r = tcBet(s, ante, pairPlus);
  if (r.ok) tcDeal(s);
  return r;
}
export function tcPlay(s, api, play) {
  if (s.phase !== 'decision') return { ok: false, error: 'not decision phase' };
  const r = tcDecide(s, play);
  if (r.ok) { api.result?.({ net: s.result.net }); api.settle(); }
  return r;
}
/** Leaving mid-hand folds: the ante is lost, a Pair Plus bet is still resolved. */
export const tcLeave = (s, api) => { tcPlay(s, api, false); };

// ---- Hold'em helpers. api.settle() only runs once the table stack is back in the purse (or is gone), else it would read as lost.
const live = (s) => s.phase !== 'waiting' && s.phase !== 'done';
const over = (s, api) => { if (s.phase !== 'done') return; api.result?.({ net: s.result.delta }); if (!s.stacks[0]) api.settle(); };
export function heDeal(s, api) { startHand(s); over(s, api); }
export function heAct(s, api, a) { apply(s, a); over(s, api); }
/** One NPC move (runNpc one step at a time, so each can be shown); null when it is not the NPC's turn. */
export function heNpc(s, api, rng) {
  if (!live(s) || s.toAct !== 1) return null;
  const a = npcAction(s, rng); heAct(s, api, a); return a;
}
/** Leaving the table: chips already in an unfinished pot are forfeited, the stack behind goes back to the purse. */
export function heLeave(s, api) {
  if (live(s)) { s.pot = 0; s.bets = [0, 0]; s.phase = 'done'; if (!s.stacks[0]) api.settle(); }
  const n = leave(s);
  if (n) api.settle();
  s.hole = [[], []]; s.board = []; s.result = null;
  return n;
}

function Paytables() {
  return (
    <div className="cas-pk-pay">
      {[['Pair Plus', PAIR_PLUS], ['Ante bonus', ANTE_BONUS]].map(([title, t]) => (
        <table key={title}><caption>{title}</caption><tbody>{Object.entries(t).map(([k, v]) => <tr key={k}><th scope="row">{NAMES[k]}</th><td>{v}:1</td></tr>)}</tbody></table>
      ))}
    </div>
  );
}

function Amount({ label, value, set, min, max }) {
  return <label className="cas-pk-amount">{label}<input type="number" inputMode="numeric" min={min} max={max} step="1" value={value} onChange={(e) => set(e.target.value)} /></label>;
}

function ThreeCard({ casino, api, onBusy }) {
  const tier = tierFor(casino.ref);
  const [s, draw] = useTable(() => makeThreeCard({ minBet: tier.minBet, maxBet: tier.maxBet, purse: api.purse, rng: makeRng() }), api, tcLeave);
  const [ante, setAnte] = useState(String(tier.minBet)), [pp, setPp] = useState('0');
  const [pay, setPay] = useState(false), [hint, setHint] = useState(false), [error, setError] = useState('');
  const root = useKeys(), deciding = s.phase === 'decision', res = s.result;
  const run = (r) => { setError(r.ok ? '' : r.error); onBusy(s.phase === 'decision'); draw(); };

  return (
    <div className="cas-pk-table" ref={root}>
      <p className="casino-money"><span>{tier.name}: {tier.minBet}-{tier.maxBet}</span><span>Chips <b>{casino.chips.toLocaleString('en-US')}</b></span></p>
      {s.player.length > 0 && <>
        <Hand title="Dealer" cards={res ? s.dealer : [null, null, null]} note={res ? NAMES[res.dealer.name] : ''} />
        <Hand title="You" cards={s.player} note={`${NAMES[eval3(s.player).name]} · ante ${s.ante}${s.pairPlus ? ` · pair plus ${s.pairPlus}` : ''}`} />
      </>}
      <p className="cas-pk-banner" role="status">
        {res ? `${OUTCOME[res.parts.outcome]}: ${signed(res.net)}${res.parts.bonus ? ` · ante bonus ${res.parts.bonus}` : ''}${res.parts.pairPlus ? ` · pair plus paid ${res.parts.pairPlus}` : ''}`
          : deciding && hint ? `Hint: ${tcShouldPlay(s.player) ? 'play' : 'fold'} (play Q-6-4 or better)` : ''}
      </p>
      {deciding ? <div className="casino-row">
        <Act k="P" primary disabled={casino.chips < s.ante} onClick={() => run(tcPlay(s, api, true))}>Play {s.ante}</Act>
        <Act k="F" onClick={() => run(tcPlay(s, api, false))}>Fold</Act>
      </div> : <div className="casino-row">
        <Amount label="Ante" value={ante} set={setAnte} min={tier.minBet} max={tier.maxBet} />
        <Amount label="Pair Plus (0 = none)" value={pp} set={setPp} min={0} max={tier.maxBet} />
        <Act k="D" primary onClick={() => run(tcStart(s, Number(ante), Number(pp)))}>Deal</Act>
      </div>}
      <div className="casino-row">
        <Act k="T" aria-pressed={pay} onClick={() => setPay(!pay)}>Paytables</Act>
        <Act k="Q" aria-pressed={hint} onClick={() => setHint(!hint)}>Hint {hint ? 'on' : 'off'}</Act>
      </div>
      {pay && <Paytables />}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

function Holdem({ casino, api, onBusy }) {
  const bb = tierFor(casino.ref).id === 'highLimit' ? 100 : 10, minBuy = bb * 10, maxBuy = bb * 100;
  const [s, draw, tick] = useTable(() => makeHoldem({ sb: bb / 2, bb, npcBuyIn: maxBuy, purse: api.purse, rng: makeRng() }), api, heLeave);
  const [buyIn, setBuyIn] = useState(String(bb * 50)), [raiseTo, setRaiseTo] = useState(0);
  const [line, setLine] = useState('Pull up a chair.'), [error, setError] = useState('');
  const root = useKeys(), playing = live(s), L = playing && s.toAct === 0 ? legal(s) : null;
  const refresh = () => { onBusy(live(s)); draw(); };

  useEffect(() => {
    if (!live(s) || s.toAct !== 1) return undefined;
    const t = setTimeout(() => {
      const a = heNpc(s, api, s.rng);
      if (!a) return;
      setLine(`${SAYS[a.type]}${a.to ? ` ${a.to}` : ''}. "${LINES[a.type][s.rng.int(2)]}"`);
      setRaiseTo(0); refresh();
    }, THINK_MS);
    return () => clearTimeout(t);
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps

  const doSit = () => {
    const n = Number(buyIn);
    if (!Number.isInteger(n) || n < minBuy || n > maxBuy) { setError(`Buy-in must be ${minBuy}-${maxBuy}`); return; }
    if (!sit(s, n)) { setError('Not enough chips'); return; }
    setError(''); refresh();
  };
  const move = (a) => { if (live(s) && s.toAct === 0) { heAct(s, api, a); setRaiseTo(0); refresh(); } };
  const res = s.result, show = res?.reason === 'showdown';
  const to = L?.raise ? Math.min(L.raise.max, Math.max(L.raise.min, raiseTo)) : 0;
  const name = (i) => (show ? NAMES[res.names[i]] : i === 0 && s.board.length >= 3 ? NAMES[handName(best5([...s.hole[0], ...s.board]))] : '');
  const seated = playing || s.stacks[0] > 0;

  return (
    <div className="cas-pk-table" ref={root}>
      <p className="casino-money"><span>Blinds {bb / 2}/{bb}</span><span>Chips <b>{casino.chips.toLocaleString('en-US')}</b></span><span>Table stack <b>{s.stacks[0]}</b></span></p>
      {s.hole[0].length > 0 && <>
        <Hand title={NPC} cards={show ? s.hole[1] : [null, null]} note={[`stack ${s.stacks[1]}`, s.bets[1] ? `bet ${s.bets[1]}` : '', show ? name(1) : '', s.button === 1 ? 'dealer button' : ''].filter(Boolean).join(' · ')} />
        <Hand title="Board" cards={s.board} note={`pot ${res ? res.pot : s.pot + s.bets[0] + s.bets[1]}`} />
        <Hand title="You" cards={s.hole[0]} active={!!L} note={[s.bets[0] ? `bet ${s.bets[0]}` : '', name(0), s.button === 0 ? 'dealer button' : ''].filter(Boolean).join(' · ')} />
      </>}
      <p className="cas-pk-quip" aria-live="polite"><b>{NPC}:</b> {playing && s.toAct === 1 ? `thinking... (last: ${line})` : line}</p>
      <p className="cas-pk-banner" role="status">{res ? `${res.winner === 0 ? 'You win the pot' : res.winner === 1 ? `${NPC} wins the pot` : 'Split pot'} of ${res.pot}${show ? ` (you: ${NAMES[res.names[0]]}, ${NPC}: ${NAMES[res.names[1]]})` : ' (fold)'}: ${signed(res.delta)}` : ''}</p>
      {L && <>
        <div className="casino-row">
          <Act k="F" disabled={!L.fold} onClick={() => move({ type: 'fold' })}>Fold</Act>
          {L.check ? <Act k="C" onClick={() => move({ type: 'check' })}>Check</Act> : <Act k="C" onClick={() => move({ type: 'call' })}>Call {L.call}</Act>}
          {L.raise && <Act k="R" primary onClick={() => move({ type: 'raise', to })}>{to === L.raise.max ? 'All in' : 'Raise to'} {to}</Act>}
        </div>
        {L.raise && L.raise.max > L.raise.min && <input className="cas-pk-slider" type="range" aria-label="Raise to" min={L.raise.min} max={L.raise.max} step="1" value={to} onChange={(e) => setRaiseTo(Number(e.target.value))} />}
      </>}
      {!playing && <div className="casino-row">
        {seated ? <>
          <Act k="D" primary onClick={() => { heDeal(s, api); refresh(); }}>Deal hand</Act>
          <Act k="L" onClick={() => { heLeave(s, api); refresh(); }}>Leave table</Act>
        </> : <>
          <Amount label={`Buy-in (${minBuy}-${maxBuy})`} value={buyIn} set={setBuyIn} min={minBuy} max={maxBuy} />
          <Act k="B" primary onClick={doSit}>Sit down</Act>
        </>}
      </div>}
      <p className="casino-ledger">Leaving or closing mid-hand forfeits the chips in the pot; your remaining stack is returned.</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}

const TABS = [['three', 'Three Card Poker', ThreeCard], ['holdem', "Hold'em vs the Crooner", Holdem]];

export default function Poker({ casino, api }) {
  const [tab, setTab] = useState('three'), [busy, setBusy] = useState(false);
  const Body = TABS.find((t) => t[0] === tab)[2];
  return (
    <>
      <div className="casino-row" role="tablist" aria-label="Poker game">
        {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} className={`btn${tab === id ? ' primary' : ''}`} disabled={busy && tab !== id} onClick={() => setTab(id)}>{label}</button>)}
      </div>
      <div role="tabpanel"><Body casino={casino} api={api} onBusy={setBusy} /></div>
    </>
  );
}
