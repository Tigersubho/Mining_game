import { nearestSeat } from '../world/seats.js';

/**
 * Sitting: walk up to any chair, bench, sofa or stool that nobody is sitting on and press 1 to sit; press 1 again to stand up (a prompt shows
 * which). A seat counts as taken when a person (NPC) is on it. Standing up puts you on the free side of the seat, never inside a wall.
 */
export function createSit({ player, store, col, occupants = () => [] }) {
  const A = { seat: null, near: null };
  const busy = () => { const s = store.get(); return !!(player.car || player.drone || player.swimming || s.surveyMenu || s.surveyMap || s.talk || s.shms?.open || s.aorvis?.open || s.ats?.panel || s.ats?.jail); };
  const taken = (seat, list) => list.some((o) => Math.hypot(o.x - seat.x, o.z - seat.z) < 0.55 && Math.abs((o.y ?? seat.floor) - seat.floor) < 1.3);
  /** a spot to stand on beside / behind the seat: the first of back, left, right, front with a clear 0.9 m */
  function standSpot(s) {
    const fx = Math.sin(s.h), fz = Math.cos(s.h), rx = Math.cos(s.h), rz = -Math.sin(s.h);
    for (const [dx, dz] of [[-fx, -fz], [rx, rz], [-rx, -rz], [fx, fz]]) {
      const y = s.floor + 0.6; if (col?.cast && col.cast(s.x, y, s.z, dx, 0, dz, 1.0) !== null) continue;
      return { x: s.x + dx * 0.9, z: s.z + dz * 0.9 };
    }
    return { x: s.x - fx * 0.9, z: s.z - fz * 0.9 };
  }
  /** can the 1 key be used for sitting right now? (seated, or a free seat within reach) */
  A.wants = () => !!(A.seat || (!busy() && A.near));
  A.toggle = () => {
    if (A.seat) { const s = A.seat, p = standSpot(s); A.seat = null; player.standUp(p.x, p.z, s.h, s.floor); store.set({ sit: null }); return true; }
    if (!A.near || busy()) return false;
    A.seat = A.near; A.near = null; player.sitDown(A.seat); store.set({ sit: { text: 'STAND UP', seated: true } }); return true;
  };
  A.update = () => {
    if (A.seat && (player.seat !== A.seat)) { A.seat = null; store.set({ sit: null }); }              // (teleported away, respawned...)
    if (A.seat) return;
    let near = null;
    if (!busy() && !player.seat) { const any = nearestSeat(player.pos.x, player.pos.z, player.pos.y, 1.5, () => true); if (any) { const list = occupants(); near = nearestSeat(player.pos.x, player.pos.z, player.pos.y, 1.5, (s) => !taken(s, list)); } }   // (the occupant lists are built only when a seat is within reach)
    A.near = near;
    const want = near ? { text: 'SIT', seated: false } : null, cur = store.get().sit;
    if ((want?.text ?? null) !== (cur?.text ?? null)) store.set({ sit: want });
  };
  return A;
}
