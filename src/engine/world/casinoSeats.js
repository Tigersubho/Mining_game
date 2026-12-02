import { SEATS } from './seats.js';
import { TABLES, SLOTS, BAR, BOOTHS, LOUNGE, RESTAURANT, SEAT, world, floorY } from './casinoLayout.js';

const LABEL = { roulette: 'Sit at the roulette table', blackjack: 'Sit at the blackjack table', poker: 'Sit at the poker table' };

/** every seat of the casino in the shape seats.js uses ({id, x, z, floor, h, seatH}) plus kind / label / venue / ref / ti (index within the ref).
 *  "Taken by an NPC" is worked out by gameplay/sit.js from positions, so no flag is stored here. */
export function casinoSeats() {
  const out = [];
  const add = (a, level, kind, label, ref, extra = {}) => {
    const w = world(a);
    out.push({ id: out.length, x: w.x, z: w.z, floor: floorY(level), h: w.h, seatH: SEAT.h, kind, label, venue: 'casino', ref, ...extra });
  };
  for (const t of TABLES) t.seats.forEach((s, i) => add(s, t.level, 'table', LABEL[t.kind], t.id, { game: t.kind, ti: i }));
  for (const s of SLOTS) add(s.stool, s.level, 'stool', 'Play this slot machine', s.id, { game: 'slot' });
  for (const s of BAR.stools) add(s, BAR.level, 'stool', 'Sit at the bar', s.id, { game: 'bar' });
  for (const b of BOOTHS) b.seats.forEach((s, i) => add(s, b.level, 'sofa', 'Sit in the booth', b.id, { game: 'booth', ti: i }));
  for (const s of LOUNGE.seats) add(s, LOUNGE.level, 'sofa', 'Sit in the lounge', s.id, { game: 'lounge' });
  for (const t of RESTAURANT.tables) t.seats.forEach((s, i) => add(s, RESTAURANT.level, 'chair', 'Sit in the restaurant', t.id, { game: 'restaurant', ti: i }));
  return out;
}

/** push the casino seats into the shared seat list (default: seats.js SEATS); a seat already there (same spot and floor) is skipped. Returns the seats now in the list. */
export function addCasinoSeats(list = SEATS) {
  const added = [];
  for (const s of casinoSeats()) {
    const dup = list.find((q) => Math.abs(q.x - s.x) < 0.25 && Math.abs(q.z - s.z) < 0.25 && Math.abs(q.floor - s.floor) < 0.5);
    if (dup) { added.push(dup); continue; }
    s.id = list.length; list.push(s); added.push(s);
  }
  return added;
}
