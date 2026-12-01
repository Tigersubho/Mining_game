/**
 * Every seat in the world a person can sit on (chairs, benches, sofas, log seats, stools). The world builders register them as they build:
 *   addSeat(x, z, floor, h, seatH)   floor = the ground / floor level under it, h = the way a person sitting there faces, seatH = height of the seat surface above the floor
 * A seat is free when nobody (no NPC) is sitting on it; the player sits with the 1 key (gameplay/sit.js).
 */
export const SEATS = [];

export function addSeat(x, z, floor, h, seatH = 0.5) {
  if (SEATS.some((q) => Math.abs(q.x - x) < 0.25 && Math.abs(q.z - z) < 0.25 && Math.abs(q.floor - floor) < 0.5)) return null;   // (a world built twice does not duplicate its seats)
  const s = { id: SEATS.length, x, z, floor, h, seatH }; SEATS.push(s); return s;
}
/** a bench or sofa: `n` places side by side along its length (axis angle `ry` as in the box builders), all facing `h` */
export function addRow(x, z, floor, h, seatH, axisX, axisZ, offsets) { for (const o of offsets) addSeat(x + axisX * o, z + axisZ * o, floor, h, seatH); }

/** the nearest seat within `reach` metres of (x, z) at about the same level */
export function nearestSeat(x, z, y, reach = 1.5, free = () => true) {
  let best = null, bd = reach;
  for (const s of SEATS) { if (Math.abs(s.floor - y) > 1.2) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < bd && free(s)) { bd = d; best = s; } }
  return best;
}
