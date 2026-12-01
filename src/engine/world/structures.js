import * as THREE from 'three';
import { CELL } from './roadAtlas.js';
import { rampRise } from './bridgeProfile.js';

/** vertical profile prism: solid from y0 up to a sloped top line hA -> hB, along +X (0..L), centred on Z */
export function wedgeGeo(L, W, y0, hA, hB) {
  const s = new THREE.Shape();
  s.moveTo(0, y0); s.lineTo(L, y0); s.lineTo(L, hB); s.lineTo(0, hA); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false });
  g.translate(0, 0, -W / 2);
  return g;
}

/** thin sloped slab (road surface) */
export function slabGeo(L, W, yA, yB, th) {
  const s = new THREE.Shape();
  s.moveTo(0, yA); s.lineTo(L, yB); s.lineTo(L, yB + th); s.lineTo(0, yA + th); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: W, bevelEnabled: false });
  g.translate(0, 0, -W / 2);
  return g;
}

/**
 * Solid ramp / embankment from (x,z) along (dx,dz), surface height hA -> hB.
 * Adds visuals, side walls (collision) and a walkable deck.
 */
export function makeRamp(b, col, o) {
  const { x, z, dx, dz, L, W, hA, hB } = o;
  const y0 = o.y0 ?? -8;
  const body = o.color ?? 0x9b988f;
  const top = o.top ?? 0x3b3d42;
  const th = 0.08;
  const ry = Math.atan2(-dz, dx);
  const phi = Math.atan2(dz, dx);
  b.geo(wedgeGeo(L, W, y0, hA - th, hB - th), x, 0, z, body, ry);
  const R = o.road;   // optional road-material batch: the driving surface (asphalt) and the barriers (concrete) are textured
  if (R) R.cell = CELL.ASPHALT;
  (R ?? b).geo(slabGeo(L, W - 1.2, hA - th, hB - th, th + 0.01), x, 0, z, top, ry);

  col.addDeck({ x: x + (dx * L) / 2, z: z + (dz * L) / 2, ux: dx, uz: dz, hl: L / 2, hw: W / 2 - 0.2, hA, hB });

  if (o.walls !== false) {
    const slope = Math.atan2(hB - hA, L);
    const len = Math.hypot(L, hB - hA);
    const hMax = Math.max(hA, hB);
    // close the solid under the high end (you could otherwise walk into the embankment from below)
    const hi = hA > hB ? 0 : 1;
    col.addBox(x + dx * L * hi, z + dz * L * hi, 0.2, W / 2, phi, -10, hMax - 0.35);
    for (const side of [-1, 1]) {
      const off = side * (W / 2 - 0.3);
      const px = x + (dx * L) / 2 + -dz * off, pz = z + (dz * L) / 2 + dx * off;
      // visual barrier
      if (R) R.cell = CELL.CONCRETE;
      (R ?? b).box(px, (hA + hB) / 2 + 0.55, pz, len, 1.1, 0.5, 0xbdb9ae, ry, 0, slope);
      // solid collision wall (keeps people off the embankment sides)
      col.addBox(px, pz, L / 2, 0.3, phi, -10, hMax + 0.9);
    }
  }
}

/**
 * A long, gentle approach ramp on PIERS (an open viaduct, not a fill: streets and the ring road pass underneath). From (x,z) along (dx,dz) for L metres the deck
 * comes down from `hHigh` (surface height at the start) to `hLow` (the ground at the far end), with the profile of bridgeProfile.js (constant grade, vertical curves
 * at both ends). `piers`: distances along the ramp where a pier stands (a pier is skipped where the deck is less than 1.4 m above `ground`).
 * Visuals in the road-material batch `road` (concrete body + parapets, asphalt surface), colliders: a thin sloped deck and a parapet wall per piece, a circle per pier.
 */
export function makeViaduct(b, col, o) {
  const { x, z, dx, dz, L, W, hHigh, hLow } = o;
  const R = o.road ?? b, ground = o.ground ?? hLow, phi = Math.atan2(dz, dx), ry = -phi, px = -dz, pz = dx;
  const yAt = (u) => hLow + rampRise(L - u, L, hHigh - hLow);   // u: 0 at the high end .. L at the ground
  const stops = [0]; for (let k = 1; k <= Math.ceil(L / 3); k++) stops.push((L * k) / Math.ceil(L / 3));
  for (let k = 1; k < stops.length; k++) {
    const u0 = stops[k - 1], u1 = stops[k], len = u1 - u0, h0 = yAt(u0), h1 = yAt(u1), um = (u0 + u1) / 2;
    const cx = x + dx * um, cz = z + dz * um, sx = x + dx * u0, sz = z + dz * u0, slope = Math.atan2(h1 - h0, len), rl = Math.hypot(len, h1 - h0) + 0.08;
    R.cell = CELL.CONCRETE; R.geo(slabGeo(len, W, h0 - 1.18, h1 - 1.18, 1.1), sx, 0, sz, o.body ?? 0xa09e95, ry);
    R.cell = CELL.ASPHALT; R.geo(slabGeo(len, W - 1.4, h0 - 0.08, h1 - 0.08, 0.08), sx, 0, sz, o.top ?? 0x3b3d42, ry);
    col.addDeck({ x: cx, z: cz, ux: dx, uz: dz, hl: len / 2, hw: W / 2 - 0.2, hA: h0, hB: h1 });
    for (const side of [-1, 1]) {
      const off = side * (W / 2 - 0.2), mx = cx + px * off, mz = cz + pz * off;
      R.cell = CELL.CONCRETE;
      R.box(mx, (h0 + h1) / 2 + 0.55, mz, rl, 1.1, 0.4, 0xbdb9ae, ry, 0, slope);
      R.box(mx, (h0 + h1) / 2 + 1.1, mz, rl, 0.08, 0.5, 0x8e8b82, ry, 0, slope);
      col.addBox(mx, mz, len / 2 + 0.05, 0.22, phi, Math.min(h0, h1) - 0.4, Math.max(h0, h1) + 1.1);
    }
  }
  for (const u of o.piers ?? []) {
    const hh = yAt(u), cx = x + dx * u, cz = z + dz * u;
    if (hh - ground < 1.4) continue;
    R.cell = CELL.CONCRETE;
    R.box(cx, (hh - 1.1 + ground) / 2, cz, 1.7, hh - 1.1 - ground, 1.7, 0xa09e95, ry);
    R.box(cx, hh - 1.3, cz, 2.4, 0.8, W - 2.5, 0xa09e95, ry);
    col.addCircle(cx, cz, 1.15, -5, hh - 1.0);
  }
}
