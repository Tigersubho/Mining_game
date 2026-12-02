'use client';
import { useGame } from '../../ui/store';
import { VALET_FEE } from '../../engine/gameplay/casino/valet';

export default function Valet({ casino, api }) {
  const v = useGame('casinoValet');
  if (!v) return null;
  const busy = v.state === 'parking' || v.state === 'returning';
  return (
    <>
      <p className="cas-valet-line" aria-live="polite">Valet: &ldquo;{v.line}&rdquo;</p>
      {v.state === 'stored' || v.state === 'returning'
        ? <button type="button" className="btn primary cas-valet-btn" disabled={busy} onClick={() => api.valet.bringBack()}>Bring my car</button>
        : <button type="button" className="btn primary cas-valet-btn" disabled={busy || !v.ready || casino.chips < VALET_FEE} onClick={() => { if (api.valet.handOver()) api.settle(); }}>Hand over your car key ({VALET_FEE} chips)</button>}
      {v.state === 'idle' && !v.ready && <p className="casino-ledger">Bring your own car (U menu) up to the entrance, get out and come back.</p>}
      {v.state === 'stored' && <p className="casino-ledger">Your car is in the underground car park. You can also walk down and take it with K.</p>}
    </>
  );
}
