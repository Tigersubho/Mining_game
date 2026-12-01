/**
 * Collision between moving things (pure, no three.js): vehicles against vehicles, and the courtesy rule for people who are about to bump.
 * The fixed world (buildings, trees, rocks, walls) is the physics engine's: this file is for what moves.
 */

const WIDTH = { bike: 0.8, tuktuk: 1.6, pickup: 2.6, sitetruck: 3.0, tractor: 2.2, gmc: 2.1 };
export const widthOf = (v) => v.spec?.wid ?? WIDTH[v.kind] ?? 1.9;
/** can this vehicle block another one? (boats and helicopters in the air live in other layers) */
export const isSolid = (v) => !!v?.spec && !v.spec.flies && v.kind !== 'boat' && v.mesh?.visible !== false;

/** the oriented rectangle of a vehicle: centre, heading, half length, half width (`grow` adds a margin) */
export const box = (x, z, h, len, wid, grow = 0) => ({ x, z, h, hl: len / 2 + grow, hw: wid / 2 + grow });

/** do two oriented rectangles overlap? (separating axis test in the ground plane) */
export function overlaps(a, b) {
  const ax = [Math.sin(a.h), Math.cos(a.h)], az = [Math.cos(a.h), -Math.sin(a.h)], bx = [Math.sin(b.h), Math.cos(b.h)], bz = [Math.cos(b.h), -Math.sin(b.h)];
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const [u, ua] of [[ax, a], [az, a], [bx, b], [bz, b]]) {
    const dist = Math.abs(dx * u[0] + dz * u[1]);
    const ra = a.hl * Math.abs(ax[0] * u[0] + ax[1] * u[1]) + a.hw * Math.abs(az[0] * u[0] + az[1] * u[1]);
    const rb = b.hl * Math.abs(bx[0] * u[0] + bx[1] * u[1]) + b.hw * Math.abs(bz[0] * u[0] + bz[1] * u[1]);
    if (dist > ra + rb) return false; void ua;
  }
  return true;
}

/** the vehicle's own rectangle, optionally moved to (x, z, h) */
export const bodyOf = (v, x = v.x, z = v.z, h = v.h, grow = 0) => box(x, z, h, v.spec?.len ?? 4.6, widthOf(v), grow);

/** the nearest other solid vehicle whose body overlaps `b` (and is level with `y`), or null */
export function hitVehicle(vehicles, self, b, y) {
  let best = null, bd = 1e9;
  for (const o of vehicles) {
    if (o === self || !isSolid(o) || Math.abs(o.y - y) > 2.6) continue;
    const d = Math.hypot(o.x - b.x, o.z - b.z); if (d > (o.spec.len + b.hl * 2) * 0.8 + 3) continue;
    if (overlaps(b, bodyOf(o)) && d < bd) { bd = d; best = o; }
  }
  return best;
}

/** the box in front of a vehicle: `reach` metres ahead of its nose, shifted `lat` metres to its right */
export function boxAhead(v, reach, lat = 0, grow = 0.25) {
  const fx = Math.sin(v.h), fz = Math.cos(v.h), rx = Math.cos(v.h), rz = -Math.sin(v.h), c = v.spec.len / 2 + reach / 2;
  return { x: v.x + fx * c + rx * lat, z: v.z + fz * c + rz * lat, h: v.h, hl: reach / 2, hw: widthOf(v) / 2 + grow };
}

/**
 * Right of way between two vehicles that meet. The one that has it drives on; the other waits (and, when the way is blocked by something
 * that is NOT moving, the one with right of way goes round it). Whoever is steered by the player always keeps the way (the AI waits for you).
 */
export function mustYield(me, other, meIndex, otherIndex) {
  if (me.mode === 'driven') return false;
  if (other.mode === 'driven') return true;
  const moving = (o) => Math.abs(o.speed ?? 0) > 0.8 || (o.follower?.v ?? 0) > 0.8;
  if (!moving(other)) return false;          // something standing still is not a rival: go round it
  return otherIndex < meIndex;               // two that move: the lower number goes first
}

// ------------------------------------------------------------------ people
/**
 * Who stops and who steps aside. `people` = [{ id, index, x, z, h, moving }] (moving = walking), `extra` = further obstacles [{ x, z, moving: false }] (the player).
 * Returns Map id -> { hold, side }: hold = stand still this moment; side = -1 / 0 / +1 (metres to the right) to step round.
 * Two who walk at each other: the higher number stops, the other goes round, and the first walks on once they have passed.
 * Someone standing in the way (or the player) is simply walked round. `blocked(p, side)` may veto a side (a wall there).
 */
export function planAvoid(people, extra = [], blocked = () => false) {
  const out = new Map();
  const all = [...people, ...extra];
  for (const a of people) {
    let hold = false, side = 0; const fx = Math.sin(a.h), fz = Math.cos(a.h);
    if (!a.moving) { out.set(a.id, { hold: false, side: 0 }); continue; }
    for (const b of all) {
      if (b === a) continue; const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d > 1.5 || d < 1e-4) continue;
      if ((dx * fx + dz * fz) / d < 0.35) continue;                     // not in front of me
      const lat = dx * Math.cos(a.h) - dz * Math.sin(a.h), away = lat > 0 ? -1 : 1;
      const step = () => { if (!blocked(a, away)) side = away; else if (!blocked(a, -away)) side = -away; else hold = true; };
      if (b.moving) {
        const same = fx * Math.sin(b.h) + fz * Math.cos(b.h) > 0.3;
        if (same) { if (d < 1.0) hold = true; }                        // walking the same way: keep a step behind
        else if ((a.index ?? 0) > (b.index ?? 0)) hold = true;           // head-on: I stop, they go round me
        else step();
      } else step();                                                   // standing there: go round
    }
    out.set(a.id, { hold, side });
  }
  return out;
}
