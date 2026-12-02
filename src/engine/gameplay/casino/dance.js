// A private dance at a booth: idle -> booked (she comes over) -> dancing (timed) -> done (tip) -> idle.
// Leaving the booth: full refund while she is still on her way (booked); no refund once the dance has started.
export const TIERS = [
  { id: 'short', name: 'One song', price: 100, secs: 30 },
  { id: 'long', name: 'Two songs', price: 250, secs: 60 },
  { id: 'vip', name: 'VIP show', price: 500, secs: 90 },
];
export const TIPS = [20, 50, 100];
export const ARRIVE_S = 3, DONE_S = 20;

export function createDance({ purse, player, npcs, publish = () => {} }) {
  let state = 'idle', tier = null, seat = null, t = 0, dancer = null, tipped = 0, line = 'Pick a dancer and a show.', key = '';
  const names = () => npcs.dancers.map((n) => n.name);
  const view = () => ({ state, dancers: names(), dancer: dancer === null ? null : names()[dancer], progress: state === 'dancing' ? Math.round((t / tier.secs) * 100) / 100 : state === 'done' ? 1 : 0, tipped, line });
  const emit = () => { const v = view(), k = JSON.stringify(v); if (k !== key) { key = k; publish(v); } };
  const reset = (text) => { if (state !== 'idle') npcs.returnDancer(); state = 'idle'; tier = seat = dancer = null; t = tipped = 0; line = text; };

  const api = {
    view,
    book(i, tierId) {
      const q = TIERS.find((x) => x.id === tierId), s = player.seat;
      if (state !== 'idle' || !q || s?.game !== 'booth' || !npcs.dancers[i]) return false;
      if (!purse.bet(q.price)) { line = 'Not enough chips. The cashier is downstairs.'; emit(); return false; }
      state = 'booked'; tier = q; seat = s; dancer = i; t = 0; line = `${names()[i]} is on her way over.`;
      emit(); return true;
    },
    tip(n) {
      if ((state !== 'dancing' && state !== 'done') || !TIPS.includes(n) || !purse.bet(n)) return false;
      tipped += n; line = `${names()[dancer]} smiles: thank you.`; emit(); return true;
    },
    finish() { if (state !== 'done') return false; reset('Pick a dancer and a show.'); emit(); return true; },
    update(dt) {
      if (state !== 'idle') {
        if (player.seat !== seat) {
          if (state === 'booked') { purse.refund(tier.price); reset('You left before the show: refunded in full.'); }
          else reset(state === 'dancing' ? 'You left during the show: no refund.' : 'Pick a dancer and a show.');
        } else {
          t += dt;
          if (state === 'booked' && t >= ARRIVE_S) {
            const who = names()[dancer];
            if (npcs.sendDancer(dancer, seat.ref)) { state = 'dancing'; t = 0; line = `${who} is dancing for you.`; }
            else { purse.refund(tier.price); reset('She cannot come over: refunded.'); }
          } else if (state === 'dancing' && t >= tier.secs) { state = 'done'; t = 0; npcs.returnDancer(); line = 'Show over. Leave a tip?'; }
          else if (state === 'done' && t >= DONE_S) reset('Pick a dancer and a show.');
        }
      }
      emit();
    },
  };
  return api;
}
