'use client';
import { useEffect } from 'react';
import { useGame } from '../../ui/store';
import { DRINKS } from '../../engine/gameplay/casino/bar';

export default function Bar({ casino, api, inGame = false }) {
  const v = useGame('casinoBar');
  useEffect(() => { api.bar?.greet(); }, [api]);
  if (!v) return null;
  const buy = (id) => { if (api.bar.buy(id) && !inGame) api.settle(); }; // over a game, open stakes would read as losses
  return (
    <>
      <p className="cas-bar-line" aria-live="polite">Bartender: &ldquo;{v.line}&rdquo;</p>
      <p className="casino-money"><span>Chips <b>{casino.chips.toLocaleString('en-US')}</b></span>{v.holding && <span>{v.holding.name}: {v.holding.sips} sips left</span>}</p>
      <div className="cas-bar-menu">
        {DRINKS.map((d) => <button key={d.id} type="button" className="btn" disabled={!!v.ordered || d.price > casino.chips} onClick={() => buy(d.id)}><span>{d.name}</span><b>{d.price}</b></button>)}
      </div>
      <p className="casino-ledger">Drinks are paid in chips. Close the menu and stay still to enjoy it; walking puts it down.</p>
    </>
  );
}
