// ---------------------------------------------------------------------------------------------------------------------------------
//  CASINO CORE: wallet / chips / cashier, the [I] interaction points, and which casino panel is open.
//
//  PANEL CONTRACT (for the game UIs)
//   Register: in components/Casino.jsx add one line under PANELS:   import Roulette from './casino/Roulette'; PANELS.roulette = Roulette;
//   Panel ids: cashier | roulette | blackjack | slots | poker | bar | dance | valet. The shell draws the frame, title, close button.
//   Props: { casino, api, close }
//     casino = store.casino = { panel, ref, ti, chips, cash, ledger, warning, prompt }
//       ref: table id ('t-3', 'hl-0' = high-limit tier) | slot id | stool id | booth id | cashier/valet spot id.  ti: seat index at a table/booth.
//     api    = engine.current.casino;  close() = api.close() (never stands the player up).
//   Money:  api.purse.bet(n) -> false if not enough chips;  api.purse.win(n) returns stake + winnings;
//     api.purse.refund(n) gives back an unplayed stake (not counted as winnings). Pass api.purse to the logic modules.
//     Every purse change is saved and published at once: never edit purse.chips directly. Cash <-> chips only at the cashier.
//     Call api.settle() when a round has RESOLVED (runs the loss notice; not run on bet(), mid-round chips look lost).
//     Chips staked in an unfinished round are gone on reload / close: block your own close or refund (purse.win) on unmount.
//     The panel unmounts without warning if the player leaves the seat or the casino (jail, respawn): clean up in a useEffect return.
//   Reveal: if a result is paid before the player can see it, const release = api.hold() before drawing, release() once shown (and on unmount).
//     The purse is credited and saved at once; only the published balance waits. api.settle() does nothing while held.
//     After the reveal call api.result({ net, win?, lose?, amount? }) for the win / lose sound; api.cue(name) plays one casinoSound effect.
//   While a panel is open: movement, the 1-6 / 0 keys, sitting and pointer lock are suspended; Escape and the close button close it.
//     For your own keys use a window 'keydown' listener in the component.
// ---------------------------------------------------------------------------------------------------------------------------------
import { makePurse } from './chips.js';
import { lossCheck } from './limits.js';
import { atsWallet, loadChips, saveChips } from './wallet.js';
import { BUILDING, CASHIER, VALET, local, world, floorY } from '../../world/casinoLayout.js';

export const PANEL_IDS = ['cashier', 'roulette', 'blackjack', 'slots', 'poker', 'bar', 'dance', 'valet'];
const SEATED = {
  roulette: ['roulette', 'Play roulette'], blackjack: ['blackjack', 'Play blackjack'], poker: ['poker', 'Play poker'],
  slot: ['slots', 'Play the slot machine'], bar: ['bar', 'Order at the bar'], booth: ['dance', 'Ask for a private dance'],
};
const SPOTS = [
  ...CASHIER.customers.map((a) => ({ ...world(a), level: CASHIER.level, r: 1.5, panel: 'cashier', text: 'Cash in at the cashier' })),
  { ...world(VALET.valetSpot), id: 'valet', level: VALET.level, r: 2.8, panel: 'valet', text: 'Talk to the valet' },
];

export function insideCasino(p) {
  const l = local(p.x, p.z);
  return l.x >= BUILDING.x0 && l.x <= BUILDING.x1 && l.z >= BUILDING.z0 && l.z <= BUILDING.z1 && p.y > floorY('ground') - 1 && p.y < floorY('roof');
}

/** the interaction point the player is at: { panel, ref, ti, text } or null */
export function pointFor(player) {
  if (player.car || player.drone || player.swimming || !insideCasino(player.pos)) return null;
  const s = player.seat;
  if (s) { const g = s.venue === 'casino' && SEATED[s.game]; return g ? { panel: g[0], ref: s.ref, ti: s.ti ?? null, text: `[I] ${g[1]}` } : null; }
  const a = SPOTS.find((q) => Math.hypot(q.x - player.pos.x, q.z - player.pos.z) < q.r && Math.abs(floorY(q.level) - player.pos.y) < 1.5);
  return a ? { panel: a.panel, ref: a.id, ti: null, text: `[I] ${a.text}` } : null;
}

export function createCasino({ store, player, ats }) {
  const wallet = atsWallet(ats), purse = makePurse(wallet, loadChips());
  const A = { purse };
  let panel = null, ref = null, ti = null, seat = null, warning = null, prompt = null, inside = false, last = '';
  let holds = 0, hidden = 0, seq = 0, result = null, cue = null;   // hidden: winnings paid but not yet shown

  const publish = () => {
    const l = purse.ledger, ledger = { ...l, chips: l.chips - hidden, won: l.won - hidden, net: l.net - hidden, warned: undefined };
    const next = { panel, ref, ti, chips: purse.chips - hidden, cash: wallet.balance(), ledger, warning, prompt, result, cue };
    const key = JSON.stringify(next); if (key !== last) { last = key; store.set({ casino: next }); }
  };
  for (const name of ['cashIn', 'cashOut', 'bet', 'win', 'refund']) {
    const f = purse[name];
    purse[name] = (...args) => { const r = f(...args); if (name === 'win' && holds && args[0] > 0) hidden += args[0]; saveChips(purse.serialize()); publish(); return r; };
  }
  const busy = () => { const s = store.get(); return !!(s.talk || s.surveyMenu || s.surveyMap || s.shms?.open || s.aorvis?.open || s.ats?.panel || s.ats?.jail); };

  /** keep new winnings off the display until the returned release() is called (safe to call twice) */
  A.hold = () => { let done = false; holds++; return () => { if (done) return; done = true; if (!--holds) hidden = 0; publish(); }; };
  A.result = ({ net = 0, win = net > 0, lose = net < 0, amount = net } = {}) => { result = { id: ++seq, win, lose, push: !win && !lose, net, amount }; publish(); };
  A.cue = (name) => { cue = { id: ++seq, name }; publish(); };
  A.settle = () => { if (holds) return; warning = lossCheck(purse.ledger) ?? warning; publish(); };
  A.dismissWarning = () => { warning = null; publish(); };
  A.open = (id, at = null, index = null) => { if (!PANEL_IDS.includes(id)) return false; panel = id; ref = at; ti = index; seat = player.seat ?? null; prompt = null; publish(); return true; };
  A.close = () => { if (!panel) return; panel = ref = ti = seat = null; publish(); setTimeout(() => A.settle(), 60); };   // (settle after the panel's unmount cleanup has refunded or paid its open stake)
  /** the [I] key: true if the casino used it */
  A.interact = () => { if (panel) return true; const p = busy() ? null : pointFor(player); return p ? A.open(p.panel, p.ref, p.ti) : false; };
  A.update = () => {
    const now = insideCasino(player.pos);
    if (now && !inside) { purse.newVisit(); warning = null; }
    if (panel && ((inside && !now) || (seat && player.seat !== seat) || store.get().ats?.jail)) A.close();
    inside = now;
    const p = panel || busy() ? null : pointFor(player);
    prompt = p;
    publish();
  };
  A.actions = { cashIn: (n) => purse.cashIn(n), cashOut: (n) => { const paid = purse.cashOut(n); if (paid) A.settle(); return paid; }, open: A.open, close: A.close, interact: A.interact };
  publish();
  return A;
}
