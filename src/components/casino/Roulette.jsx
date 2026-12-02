'use client';
import { useEffect, useRef, useState } from 'react';
import { POCKETS, colourOf, makeRoulette, placeBet, clearBets, spin, totalStake } from '../../engine/gameplay/casino/roulette.js';
import { defaultRng } from '../../engine/gameplay/casino/rng.js';
import { POCKET_STEP, betKey, betLabel, chipValues, drawerOpen, insideSpots, numberAt, repeatBets, shortChips, tierFor, wheelRotation } from '../../engine/gameplay/casino/uiHelpers.js';

const SPIN_MS = 4200;
const SPOTS = insideSpots();
const GRID = [0, 1, 2].flatMap((row) => Array.from({ length: 12 }, (_, col) => numberAt(col, row)));
const FILL = { red: '#b3202a', black: '#141414', green: '#0d7a3e' };
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const pt = (r, deg) => `${(r * Math.sin((deg * Math.PI) / 180)).toFixed(2)},${(-r * Math.cos((deg * Math.PI) / 180)).toFixed(2)}`;

function Wheel({ rotation, ball, ms }) {
  const turn = (deg) => ({ transform: `rotate(${deg}deg)`, transition: `transform ${ms}ms cubic-bezier(.15,.6,.15,1)` });
  return (
    <svg className="cas-rl-wheel" viewBox="-100 -100 200 200" aria-hidden="true">
      <circle r="99" fill="#4a2c12" stroke="#d4af37" strokeWidth="2" />
      <g style={turn(rotation)}>
        {POCKETS.map((n, i) => (
          <g key={n}>
            <path d={`M0,0 L${pt(90, (i - 0.5) * POCKET_STEP)} A90,90 0 0 1 ${pt(90, (i + 0.5) * POCKET_STEP)} Z`} fill={FILL[colourOf(n)]} stroke="#d4af37" strokeWidth=".5" />
            <text transform={`rotate(${i * POCKET_STEP}) translate(0,-78)`} textAnchor="middle" fontSize="8.5" fill="#fff">{n}</text>
          </g>
        ))}
        <circle r="52" fill="#2a1a0c" stroke="#d4af37" />
        <circle r="10" fill="#d4af37" />
      </g>
      <g style={turn(ball)}><circle cy="-64" r="4.5" fill="#f4f4f4" /></g>
      <path d="M-6,-99 L6,-99 L0,-87 Z" fill="#ffd95a" />
    </svg>
  );
}

export default function Roulette({ casino, api }) {
  const tier = tierFor(casino.ref), values = chipValues(tier);
  const table = useRef(null);
  if (!table.current) table.current = makeRoulette({ ...tier, purse: api.purse });
  const s = table.current;
  const [chip, setChip] = useState(values[0]);
  const [, setTick] = useState(0);
  const [wheel, setWheel] = useState({ rotation: 0, ball: 0, ms: SPIN_MS });
  const [spinning, setSpinning] = useState(null); // { placed } kept on the felt while the wheel turns
  const [result, setResult] = useState(null);
  const [note, setNote] = useState('');
  const timer = useRef(null), busy = useRef(false), spinRef = useRef(null), release = useRef(null);
  const redraw = () => setTick((t) => t + 1);

  // unspun bets are refunded; a spin already drawn is already paid
  useEffect(() => () => { clearTimeout(timer.current); release.current?.(); clearBets(table.current); api.settle(); }, [api]);

  const place = (type, arg) => {
    if (busy.current) return;
    const r = placeBet(s, { type, arg, amount: chip });
    setNote(r.ok ? '' : r.error); if (r.ok) setResult(null); redraw();
  };
  const clear = () => { if (busy.current) return; clearBets(s); setNote(''); redraw(); };
  const repeat = () => { if (busy.current) return; const r = repeatBets(s); setNote(r.ok ? '' : r.error); if (r.ok) setResult(null); redraw(); };
  const go = () => {
    if (busy.current || !s.bets.length) return;
    busy.current = true;
    release.current = api.hold?.(); // the win is paid now, shown when the wheel stops
    const placed = s.bets.map((b) => ({ ...b }));
    const r = spin(s, defaultRng);
    s.locked = true; // stays locked until the wheel has stopped
    const ms = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 300 : SPIN_MS;
    setSpinning({ placed }); setResult(null); setNote('');
    setWheel((w) => ({ rotation: wheelRotation(r.number, w.rotation), ball: w.ball - 8 * 360, ms }));
    if (ms === SPIN_MS) api.cue?.('rouletteBall');
    timer.current = setTimeout(() => { busy.current = false; s.locked = false; release.current?.(); setSpinning(null); setResult(r); api.result?.({ net: r.net }); api.settle(); }, ms + 100);
  };
  spinRef.current = go;

  useEffect(() => {
    const key = (e) => {
      if (e.code !== 'Space' || drawerOpen() || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target?.tagName)) return;
      e.preventDefault();
      if (e.type === 'keydown' && !e.repeat) spinRef.current();
    };
    window.addEventListener('keydown', key); window.addEventListener('keyup', key);
    return () => { window.removeEventListener('keydown', key); window.removeEventListener('keyup', key); };
  }, []);

  const bets = spinning ? spinning.placed : s.bets;
  const stakes = new Map(bets.map((b) => [betKey(b.type, b.arg), b.amount]));
  const stake = bets.reduce((a, b) => a + b.amount, 0);
  const history = spinning ? s.history.slice(1) : s.history;
  const btn = (type, arg, cls, content, style) => {
    const amt = stakes.get(betKey(type, arg)), label = betLabel(type, arg) + (amt ? `, ${amt} chips placed` : '');
    return (
      <button key={betKey(type, arg)} type="button" className={`${cls}${amt ? ' cas-rl-on' : ''}`} style={style} disabled={!!spinning} aria-label={label} title={label} onClick={() => place(type, arg)}>
        {content}{amt ? <span className="cas-rl-chip">{shortChips(amt)}</span> : null}
      </button>
    );
  };

  return (
    <div className="cas-rl-root">
      <p className="casino-money"><span>Chips <b>{fmt(casino.chips)}</b></span><span>On the table <b>{fmt(stake)}</b></span>
        <span className="casino-ledger">{tier.name}: min {fmt(tier.minBet)} / max {fmt(tier.maxBet)} per spot, {fmt(tier.maxExposure)} per spin</span></p>
      <div className="cas-rl-top">
        <Wheel {...wheel} />
        <div className="cas-rl-side">
          <p className="cas-rl-banner" role="status">
            {spinning ? 'No more bets...' : result ? <><b className={`cas-rl-num cas-rl-${result.colour}`}>{result.number}</b> {result.net > 0 ? `You win ${fmt(result.net)}` : result.net < 0 ? `You lose ${fmt(-result.net)}` : 'Break even'} (returned {fmt(result.returned)})</> : 'Place your bets'}
          </p>
          <div className="cas-rl-history" aria-label="Previous numbers, newest first">{history.map((n, i) => <span key={history.length - i} className={`cas-rl-num cas-rl-${colourOf(n)}`}>{n}</span>)}</div>
        </div>
      </div>
      <div className="cas-rl-scroll">
        <div className="cas-rl-table">
          {btn('straight', 0, 'cas-rl-cell cas-rl-green cas-rl-zero', 0)}
          <div className="cas-rl-grid">
            {GRID.map((n) => btn('straight', n, `cas-rl-cell cas-rl-${colourOf(n)}`, n))}
            {SPOTS.map((p) => btn(p.type, p.arg, 'cas-rl-spot', null, { left: `${p.x * 100}%`, top: `${p.y * 100}%` }))}
          </div>
          <div className="cas-rl-cols">{[3, 2, 1].map((c) => btn('column', c, 'cas-rl-cell', '2:1'))}</div>
          <div className="cas-rl-dozens">{[1, 2, 3].map((d) => btn('dozen', d, 'cas-rl-cell', ['1st 12', '2nd 12', '3rd 12'][d - 1]))}</div>
          <div className="cas-rl-outside">
            {[['low', '1-18'], ['even', 'EVEN'], ['red', 'RED'], ['black', 'BLACK'], ['odd', 'ODD'], ['high', '19-36']].map(([t, text]) => btn(t, undefined, `cas-rl-cell${t === 'red' || t === 'black' ? ` cas-rl-${t}` : ''}`, text))}
          </div>
        </div>
      </div>
      <div className="casino-row" role="group" aria-label="Chip value">
        {values.map((v) => <button key={v} type="button" className={`btn${v === chip ? ' primary' : ''}`} aria-pressed={v === chip} onClick={() => setChip(v)}>{fmt(v)}</button>)}
      </div>
      <div className="casino-row">
        <button type="button" className="btn" disabled={!!spinning || !s.bets.length} onClick={clear}>CLEAR</button>
        <button type="button" className="btn" disabled={!!spinning || !s.lastBets.length} onClick={repeat}>REPEAT LAST{s.lastBets.length ? ` (${fmt(totalStake({ bets: s.lastBets }))})` : ''}</button>
        <button type="button" className="btn primary" disabled={!!spinning || !s.bets.length} onClick={go}>SPIN (SPACE)</button>
      </div>
      <p className="casino-ledger" role="alert">{note}</p>
    </div>
  );
}
