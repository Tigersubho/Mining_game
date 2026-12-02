'use client';
import { useEffect, useRef, useState } from 'react';
import { rankOf, suitOf } from '../../engine/gameplay/casino/cards.js';
import { TABLE_TIERS } from '../../engine/gameplay/casino/limits.js';
import { drawerOpen } from '../../engine/gameplay/casino/uiHelpers.js';

const SUIT = [['♣', 'Clubs'], ['♦', 'Diamonds'], ['♥', 'Hearts'], ['♠', 'Spades']];
const SHORT = { 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }, LONG = { 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace' };

/** card int -> { rank, suit (symbol), red, label (spoken) } */
export function cardFace(c) {
  const r = rankOf(c), [suit, name] = SUIT[suitOf(c)];
  return { rank: SHORT[r] || String(r), suit, red: suitOf(c) === 1 || suitOf(c) === 2, label: `${LONG[r] || r} of ${name}` };
}

export function Card({ c }) {
  if (c == null) return <span className="cas-card-face cas-card-back" role="img" aria-label="Face-down card" />;
  const f = cardFace(c);
  return <span className={`cas-card-face${f.red ? ' cas-card-red' : ''}`} role="img" aria-label={f.label}><b>{f.rank}</b><i>{f.suit}</i></span>;
}

export function Hand({ title, cards, note, active }) {
  return (
    <div className={`cas-card-hand${active ? ' cas-card-active' : ''}`} role="group" aria-label={title}>
      <h4>{title}{note !== '' && note != null ? <span> {note}</span> : null}</h4>
      <div className="cas-card-row">{cards.map((c, i) => <Card key={i} c={c} />)}</div>
    </div>
  );
}

/** Action button with a keyboard shortcut; useKeys() clicks it, so a disabled button ignores its key too. */
export function Act({ k, children, primary, ...p }) {
  return <button type="button" className={`btn${primary ? ' primary' : ''}`} aria-keyshortcuts={k} {...p}>{children} <kbd>{k}</kbd></button>;
}

export function useKeys() {
  const root = useRef(null);
  useEffect(() => {
    const f = (e) => {
      if (drawerOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || (e.target.tagName === 'INPUT' && e.target.type !== 'range')) return;
      const b = root.current?.querySelector(`button[aria-keyshortcuts="${e.key.toUpperCase()}"]`);
      if (b && !b.disabled) { e.preventDefault(); e.stopPropagation(); b.click(); }
    };
    window.addEventListener('keydown', f, true); // capture: a used key must not also reach the HUD (H toggles help)
    return () => window.removeEventListener('keydown', f, true);
  }, []);
  return root;
}

/** One engine table per mount; leaveFn(state, api) runs on unmount and must be safe to call twice (StrictMode). */
export function useTable(make, api, leaveFn) {
  const [s] = useState(make), [tick, set] = useState(0);
  useEffect(() => () => leaveFn(s, api), [s, api, leaveFn]);
  return [s, () => set((n) => n + 1), tick];
}

export const tierFor = (ref) => (String(ref ?? '').startsWith('hl-') ? TABLE_TIERS.highLimit : TABLE_TIERS.standard);
export const signed = (n) => (n > 0 ? '+' : '') + n.toLocaleString('en-US');
