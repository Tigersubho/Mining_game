import { PODIUM, BUILDING, CANOPY, FLOOR, DOORS, HOLES, local } from '../world/casinoLayout.js';
import { clamp } from '../math.js';

// The casino's chase camera: like caveCamera.js, a pure rule on top of the physics ray, for what the ray cannot see.
const INDOOR_DIST = 5.5, SEAT_DIST = 3.2, SEAT_PITCH = 0.5, SEAT_SHOULDER = 0.55;
const ROOM = 2.2;       // less free distance than this and the head fills the view: look from higher up instead
const MIN = 0.5;        // never forced further out than this: pushing on would put the lens through the wall
const inside = (l, r, m = 0) => l.x > r.x0 - m && l.x < r.x1 + m && l.z > r.z0 - m && l.z < r.z1 + m;
const FRAMES = DOORS.filter((d) => d.z === BUILDING.z1 && d.level === 'ground');
const underCanopy = (l, m = 0) => Math.abs(l.x - CANOPY.x) < CANOPY.w / 2 + m && Math.abs(l.z - CANOPY.z) < CANOPY.d / 2 + m;

/** the ceiling (world y) over a look target at world point t, or null under open sky (or a stair opening in the car park roof) */
export function casinoCeiling(t) {
  const l = local(t.x, t.z);
  const open = (level) => HOLES.some((h) => h.level === level && inside(l, h, 0.5));
  if (t.y < FLOOR.ground - 0.1) return inside(l, PODIUM) && !open('ground') ? FLOOR.ground - 0.6 : null;
  if (inside(l, BUILDING)) return t.y < FLOOR.first - 0.1 && !open('first') ? FLOOR.first - 0.55 : t.y < FLOOR.roof ? FLOOR.roof - 0.55 : null;
  return underCanopy(l) && t.y < FLOOR.ground + CANOPY.h ? FLOOR.ground + CANOPY.h : null;
}

/** places with no collider the lens must still not enter: the porte-cochere roof and the gilt frames of the front doors */
export function casinoBlocked(p) {
  const l = local(p.x, p.z), y = p.y - FLOOR.ground;
  if (underCanopy(l, 0.5) && y > CANOPY.h - 0.4 && y < CANOPY.h + 1.2) return true;
  if (Math.abs(l.z - (BUILDING.z1 + 0.1)) > 0.55) return false;
  return FRAMES.some((d) => { const dx = Math.abs(l.x - d.x); return y > 0 && y < d.h + 0.6 && dx < d.w / 2 + 0.55 && (dx > d.w / 2 - 0.25 || y > d.h - 0.25); });
}

/**
 * pos = player, t = look target, cast(dir, max) = distance to the first collider or null.
 * Returns null away from the casino, else { pitch, shoulder, free(pitch) -> usable camera distance }.
 */
export function casinoRig({ pos, t, yaw, pitch, dist, seated = false, cast }) {
  if (!inside(local(pos.x, pos.z), PODIUM, 4) || pos.y > FLOOR.roof) return null;
  const ceil = casinoCeiling(t);
  const far = Math.min(dist, seated ? SEAT_DIST : ceil === null ? dist : INDOOR_DIST);
  const top = ceil === null ? 1.4 : clamp(Math.asin(clamp((ceil - 0.45 - t.y) / far, -1, 1)), 0.1, 1.4);
  const base = Math.min(seated ? Math.max(pitch, SEAT_PITCH) : pitch, top);
  const free = (p) => {
    const cp = Math.cos(p), d = { x: Math.sin(yaw) * cp, y: Math.sin(p), z: Math.cos(yaw) * cp };
    const hit = cast(d, far + 0.4), reach = hit === null ? far : Math.min(far, hit - 0.35);
    for (let s = 0.2; s < reach + 0.2; s += 0.2) {
      const k = Math.min(s, reach);
      if (casinoBlocked({ x: t.x + d.x * k, y: t.y + d.y * k, z: t.z + d.z * k })) return Math.max(Math.min(MIN, s - 0.2), s - 0.35);   // never past the last clear sample
    }
    return Math.max(MIN, reach);
  };
  let best = base, room = free(base);
  const tryPitch = (p) => { const f = free(p); if (f > room + 0.2) { best = p; room = f; } }, enough = Math.min(ROOM, far);
  for (let p = base; room < enough && p < top - 1e-6;) { p = Math.min(top, p + 0.2); tryPitch(p); }   // higher first, then lower (a lintel overhead)
  for (let p = base; room < enough && p > 0.1 + 1e-6;) { p = Math.max(0.1, p - 0.2); tryPitch(p); }
  return { pitch: best, shoulder: seated ? SEAT_SHOULDER : 0, free };
}
