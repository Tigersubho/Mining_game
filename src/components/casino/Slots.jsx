'use client';
import { useEffect, useRef, useState } from 'react';
import { paytableRows, windowOf } from '../../engine/gameplay/casino/slots.js';
import { defaultRng } from '../../engine/gameplay/casino/rng.js';
import { SYMBOL_VIEW, drawerOpen, machineFor, slotBets, slotRound, winCells } from '../../engine/gameplay/casino/uiHelpers.js';

const TICK = 80, FIRST_STOP = 700, STOP_GAP = 300, AUTO_PAUSE = 900;
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const Sym = ({ id }) => <span className={`cas-sl-sym cas-sl-${id}`} role="img" aria-label={SYMBOL_VIEW[id].name}>{SYMBOL_VIEW[id].glyph}</span>;

export default function Slots({ casino, api }) {
  const m = machineFor(casino.ref), bets = slotBets(m);
  const [bet, setBet] = useState(bets[0]);
  const [stops, setStops] = useState(() => m.strips.map(() => 0));
  const [spinning, setSpinning] = useState(null); // { result, stopped, frame }
  const [result, setResult] = useState(null);
  const [session, setSession] = useState({ spins: 0, staked: 0, won: 0 });
  const [auto, setAuto] = useState(false);
  const [table, setTable] = useState(false);
  const [note, setNote] = useState('');
  const timer = useRef(null), busy = useRef(false), spinRef = useRef(null), release = useRef(null);

  // the round is paid when drawn, so leaving mid-animation only needs the settle
  useEffect(() => () => { clearInterval(timer.current); release.current?.(); api.settle(); }, [api]);

  const go = () => {
    if (busy.current) return;
    const done = api.hold?.(); // the win is paid now, shown when the last reel stops
    const r = slotRound(m, defaultRng, api.purse, bet);
    if (!r) { done?.(); setAuto(false); setNote('Not enough chips for this bet.'); return; }
    release.current = done; busy.current = true; setResult(null); setNote('');
    const quick = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const start = Date.now();
    let frame = 0, clunked = 0;
    setSpinning({ result: r, stopped: 0, frame });
    timer.current = setInterval(() => {
      const t = Date.now() - start, stopped = quick ? m.reels : Math.max(0, Math.min(m.reels, Math.floor((t - FIRST_STOP) / STOP_GAP) + 1));
      if (stopped > clunked) { clunked = stopped; api.cue?.('reelStop'); }
      if (stopped < m.reels) { setSpinning({ result: r, stopped, frame: ++frame }); return; }
      clearInterval(timer.current); busy.current = false; release.current?.();
      setStops(r.stops); setSpinning(null); setResult(r);
      setSession((s) => ({ spins: s.spins + 1, staked: s.staked + bet, won: s.won + r.total }));
      api.result?.({ net: r.total - bet, win: r.total > 0, lose: !r.total, amount: r.total });
      api.settle();
    }, TICK);
  };
  spinRef.current = go;

  useEffect(() => {
    if (!auto || spinning) return undefined;
    const id = setInterval(() => { if (!drawerOpen()) spinRef.current(); }, AUTO_PAUSE); // auto spin waits while ordering
    return () => clearInterval(id);
  }, [auto, spinning]);

  useEffect(() => {
    const key = (e) => {
      if (e.code !== 'Space' || drawerOpen() || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName)) return;
      e.preventDefault();
      if (e.type === 'keydown' && !e.repeat) spinRef.current();
    };
    window.addEventListener('keydown', key); window.addEventListener('keyup', key);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); };
  }, []);

  const shown = windowOf(m, m.strips.map((st, r) => {
    if (!spinning) return stops[r];
    return r < spinning.stopped ? spinning.result.stops[r] : (spinning.frame * 3 + r * 5) % st.length;
  }));
  const lit = result ? winCells(m, result.stops, result.wins) : new Set();
  const net = session.won - session.staked;

  return (
    <div className="cas-sl-root">
      <p className="casino-money"><span>Chips <b>{fmt(casino.chips)}</b></span><span>{m.name}</span><span className="casino-ledger">{m.lines.length} line{m.lines.length > 1 ? 's, all' : ','} played</span></p>
      <div className="cas-sl-reels" style={{ gridTemplateColumns: `repeat(${m.reels}, 1fr)` }}>
        {shown.map((col, r) => (
          <div key={r} className={`cas-sl-reel${spinning && r >= spinning.stopped ? ' cas-sl-spinning' : ''}`}>
            {col.map((id, row) => <div key={row} className={`cas-sl-cell${lit.has(`${r},${row}`) ? ' cas-sl-win' : ''}${m.lines.length === 1 && row === 1 ? ' cas-sl-line' : ''}`}><Sym id={id} /></div>)}
          </div>
        ))}
      </div>
      <p className="cas-sl-banner" role="status">
        {spinning ? 'Spinning...' : !result ? 'Press SPIN' : result.total ? `You win ${fmt(result.total)}: ${result.wins.map((w) => `${w.line < 0 ? 'scatter' : `line ${w.line + 1}`} ${SYMBOL_VIEW[w.symbol].name} ${fmt(w.pay)}`).join(', ')}` : 'No win'}
      </p>
      <div className="casino-row" role="group" aria-label="Bet per spin">
        {bets.map((v) => <button key={v} type="button" className={`btn${v === bet ? ' primary' : ''}`} aria-pressed={v === bet} disabled={!!spinning} onClick={() => { setBet(v); setNote(''); }}>{fmt(v)}</button>)}
      </div>
      <div className="casino-row">
        <button type="button" className="btn primary" disabled={!!spinning || casino.chips < bet} onClick={go}>SPIN (SPACE)</button>
        <button type="button" className="btn" aria-pressed={auto} disabled={!auto && casino.chips < bet} onClick={() => setAuto(!auto)}>{auto ? 'STOP AUTO' : 'AUTO SPIN'}</button>
        <button type="button" className="btn" aria-expanded={table} onClick={() => setTable(!table)}>PAYTABLE</button>
      </div>
      <p className="casino-ledger">This machine: {session.spins} spins, staked {fmt(session.staked)}, won {fmt(session.won)}, net <b>{net > 0 ? '+' : ''}{fmt(net)}</b></p>
      <p className="casino-ledger" role="alert">{note || (!spinning && casino.chips < bet ? 'Not enough chips for this bet. Lower it or visit the cashier.' : '')}</p>
      {table && (
        <table className="cas-sl-paytable">
          <caption>Pays at a bet of {fmt(bet)}. Lines pay left to right; Wild substitutes (not for Scatter); Scatter pays anywhere.</caption>
          <tbody>{paytableRows(m).map((row) => (
            <tr key={row.symbol}><th scope="row"><Sym id={row.symbol} /> {SYMBOL_VIEW[row.symbol].name}</th>
              {Object.entries(row.pays).map(([count, mult]) => <td key={count}>x{count}: {fmt(mult * (row.symbol === 'scatter' ? bet : bet / m.lines.length))}</td>)}</tr>
          ))}</tbody>
        </table>
      )}
    </div>
  );
}
