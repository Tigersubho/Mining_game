'use client';
import { useState } from 'react';
import { useGame } from '../ui/store';
import { engine } from '../ui/engine';
import Roulette from './casino/Roulette';
import Slots from './casino/Slots';
import Blackjack from './casino/Blackjack';
import Poker from './casino/Poker';
import Bar from './casino/Bar';
import Dance from './casino/Dance';
import Valet from './casino/Valet';

const PRESETS = [100, 500, 1000, 5000];
const TITLES = { cashier: 'CASHIER', roulette: 'ROULETTE', blackjack: 'BLACKJACK', slots: 'SLOTS', poker: 'POKER', bar: 'BAR', dance: 'PRIVATE DANCE', valet: 'VALET' };
const fmt = (n) => Math.round(n).toLocaleString('en-US');

function Cashier({ casino, api }) {
  const [custom, setCustom] = useState('');
  const { chips, cash, ledger } = casino, n = Number(custom), ok = Number.isInteger(n) && n > 0 && n <= cash;
  return (
    <>
      <p className="casino-money"><span>Cash <b>${fmt(cash)}</b></span><span>Chips <b>{fmt(chips)}</b></span></p>
      <div className="casino-row">{PRESETS.map((p) => <button key={p} type="button" className="btn" disabled={p > cash} onClick={() => api.actions.cashIn(p)}>${fmt(p)}</button>)}</div>
      <form className="casino-row" onSubmit={(e) => { e.preventDefault(); if (ok && api.actions.cashIn(n)) setCustom(''); }}>
        <input type="number" min="1" step="1" inputMode="numeric" aria-label="Custom amount to cash in" placeholder="Custom amount" value={custom} onChange={(e) => setCustom(e.target.value)} />
        <button type="submit" className="btn" disabled={!ok}>CASH IN</button>
      </form>
      <button type="button" className="btn primary" disabled={!chips} onClick={() => api.actions.cashOut()}>CASH OUT ALL</button>
      <p className="casino-ledger">This visit: brought in {fmt(ledger.cashedIn)}, cashed out {fmt(ledger.cashedOut)}, net <b>{ledger.net > 0 ? '+' : ''}{fmt(ledger.net)}</b></p>
    </>
  );
}

export const PANELS = { cashier: Cashier, roulette: Roulette, slots: Slots, blackjack: Blackjack, poker: Poker, bar: Bar, dance: Dance, valet: Valet };
// game panels: one line each below (contract in engine/gameplay/casino/core.js), e.g. import Roulette from './casino/Roulette'; PANELS.roulette = Roulette;

const GAMES = ['roulette', 'blackjack', 'slots', 'poker'];

// the game stays mounted under the drink drawer, so open stakes and cards are kept
function Panel({ casino, api, close }) {
  const [drink, setDrink] = useState(false);
  const { panel } = casino, Body = PANELS[panel];
  return (
    <div className="casino-panel" role="dialog" aria-modal="true" aria-label={TITLES[panel]} tabIndex={-1} ref={(el) => { if (el && !el.contains(document.activeElement)) el.focus(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); if (drink) setDrink(false); else close(); } }}>
      <header><h3>{TITLES[panel]}</h3>
        {GAMES.includes(panel) && <button type="button" className="btn cas-order" aria-expanded={drink} onClick={() => setDrink(!drink)}>ORDER A DRINK</button>}
        <button type="button" className="btn" onClick={close}>CLOSE (ESC)</button></header>
      {Body ? <Body casino={casino} api={api} close={close} /> : <p>Coming soon.</p>}
      {drink && <section className="cas-drawer" aria-label="Order a drink">
        <Bar casino={casino} api={api} inGame />
        <button type="button" className="btn" autoFocus onClick={() => setDrink(false)}>BACK TO THE GAME</button>
      </section>}
    </div>
  );
}

export default function Casino() {
  const casino = useGame('casino');
  if (!casino) return null;
  const api = engine.current?.casino, { panel, prompt, warning } = casino, close = () => api?.close();
  return (
    <>
      {prompt && !panel && <button type="button" className="shms-prompt casino-prompt" onClick={() => api?.interact()}><kbd>I</kbd> {prompt.text.replace(/^\[I\] /, '')}</button>}
      {panel && <Panel key={panel} casino={casino} api={api} close={close} />}
      {warning && <div className="casino-warning" role="alert"><p>{warning.message}</p><button type="button" className="btn" onClick={() => api?.dismissWarning()}>OK</button></div>}
    </>
  );
}
