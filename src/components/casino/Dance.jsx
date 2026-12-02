'use client';
import { useState } from 'react';
import { useGame } from '../../ui/store';
import { TIERS, TIPS } from '../../engine/gameplay/casino/dance';

export default function Dance({ casino, api }) {
  const v = useGame('casinoDance'), [who, setWho] = useState(0);
  if (!v) return null;
  const pay = (f) => { if (f()) api.settle(); };
  return (
    <>
      <p className="cas-dance-line" aria-live="polite">{v.line}</p>
      <p className="casino-money"><span>Chips <b>{casino.chips.toLocaleString('en-US')}</b></span>{v.tipped > 0 && <span>Tipped {v.tipped}</span>}</p>
      <button type="button" className="btn" onClick={() => api.open('bar', casino.ref, casino.ti)}>Order a drink to the booth</button>
      {v.state === 'idle' && (
        <>
          <div className="casino-row" role="group" aria-label="Choose a dancer">{v.dancers.map((n, i) => <button key={n} type="button" className={`btn${i === who ? ' primary' : ''}`} aria-pressed={i === who} onClick={() => setWho(i)}>{n}</button>)}</div>
          <div className="casino-row">{TIERS.map((t) => <button key={t.id} type="button" className="btn" disabled={t.price > casino.chips} onClick={() => pay(() => api.dance.book(who, t.id))}>{t.name}: {t.price} chips ({t.secs} s)</button>)}</div>
          <p className="casino-ledger">Full refund if you leave before the dance starts; none after.</p>
        </>
      )}
      {(v.state === 'dancing' || v.state === 'done') && (
        <>
          <progress className="cas-dance-bar" max="1" value={v.progress} aria-label="Show progress" />
          <div className="casino-row">
            {TIPS.map((n) => <button key={n} type="button" className="btn" disabled={n > casino.chips} onClick={() => pay(() => api.dance.tip(n))}>Tip {n}</button>)}
            {v.state === 'done' && <button type="button" className="btn primary" onClick={() => api.dance.finish()}>Done</button>}
          </div>
        </>
      )}
    </>
  );
}
