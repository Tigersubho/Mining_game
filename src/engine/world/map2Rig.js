import * as THREE from 'three';
import { Batch } from './batch.js';
import { Puppet, COSTUMES } from '../agents/puppet.js';
import { MAP2, SEA, height2 } from './map2Terrain.js';
import { createFlames, railLit } from './railLights.js';
import { createPoolLayer } from './siteLights.js';

/**
 * THE OIL RIG of the Highlands (Map 2) and the PIER to it.
 *
 * Rig-local frame (rx, rz) = metres from the rig centre (ox, oz); +rz is north (towards the beach), the pier arrives on the north side.
 *   main deck 84 x 84 m (rx, rz in -42..42), top surface at RIG.deck (one solid slab: you can walk anywhere on it), railed all round except
 *     - the gap (|rx| < 4.2) where the access ramp lands on the north edge, and
 *     - the gap (rz -8..28) on the west edge where the HELIDECK (36 x 36 m, x -78..-42, FLUSH with the deck: no step, no stairs needed) is joined on.
 *   the pier: a flat walkway (8 m wide, top at PIER.top) from the beach to the foot of the ACCESS RAMP; the ramp climbs 1:4.4 (13 deg) to the deck over 66 m, railed on both sides.
 *   on the deck: the derrick, the two-storey quarters, three portacabin offices, shipping containers, pipe racks, mud tanks, a generator hut, a crane, two lifeboats, the flare stack,
 *   lamp posts, painted yellow walkways between everything; all furniture leaves >= 3 m walkways. Five workers (Puppets) stand, walk and work on the deck.
 * Everything with a collider is axis aligned; the only sloped colliders are the ramp's deck and the rail pieces on it.
 */
const CX = MAP2.cx, CZ = MAP2.cz, TAU = Math.PI * 2;
export const RIG = (() => { const W = SEA.y + 18, ox = CX + SEA.oil.x, oz = CZ + SEA.oil.z; return { ox, oz, W, deck: W + 1.5, half: 42, helideck: { x: -60, z: 10, half: 18 }, ramp: 66 }; })();
export const PIER = { top: SEA.y + 4.4, half: 4 };

const wrapAngle = (a) => { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; };
const steel = 0x7a8189, white = 0xe9ecef, yellow = 0xf2c200, rust = 0xa8553a, orange = 0xe8641a, dark = 0x333a40;

/** the pier: where the beach ends (north end, world z) - walk north from the ramp foot until the ground comes up to the deck level */
export function pierHead() {
  let z = RIG.oz + RIG.half + RIG.ramp; const zMax = CZ - 1000;
  while (z < zMax && height2(RIG.ox, z) < PIER.top - 0.3) z += 2;
  return z;
}

export function addOilRig(ctx) {
  const b = new Batch(), G = ctx.glow, col = ctx.col, { ox, oz, W, deck: TD } = RIG, H = RIG.half, floorY = SEA.floor;
  const px = (x) => ox + x, pz = (z) => oz + z;
  const box = (x, y, z, w, h, d, c, ry = 0, rx = 0, rz = 0) => b.box(px(x), y, pz(z), w, h, d, c, ry, rx, rz);
  const cyl = (x, y, z, rt, rb, h, c, seg = 8, ry = 0, rx = 0, rz = 0) => b.cyl(px(x), y, pz(z), rt, rb, h, c, seg, ry, rx, rz);
  const solid = (x, z, hx, hz, y0, y1) => col.addBox(px(x), pz(z), hx, hz, 0, y0, y1);
  const lamps = [];
  const S = ctx.shop ?? G;                                                                                              // lit windows (dark by day: the shared window material of Map 1)
  const L = createSiteLights(ctx, { blink: true }), N = L.N, B = L.B;                                                  // N: night lamps (scaled by the time of day), B: red obstruction lights (blink), L.beacon: the marine beacon
  const DP = createPoolLayer(ctx);                                                                                       // soft light pools on the deck (additive, off by day, ~a third on at evening)
  const pool = (x, y, z, o) => ctx.lamps?.add({ x: px(x), y, z: pz(z), ...o });                                         // a pooled lamp (glow sprite + a real light when near), rig-local x z

  // ---------------------------------------------------------------- the jacket: legs on the sea bed, braces, the slab
  for (const sx of [-1, 0, 1]) for (const sz of [-1, 0, 1]) {
    if (!sx && !sz) continue; const lx = sx * 34, lz = sz * 34, big = sx && sz;
    cyl(lx, (floorY + W) / 2, lz, big ? 2.7 : 1.7, big ? 3.1 : 2.0, W - floorY, steel, 12); cyl(lx, SEA.y + 3, lz, big ? 3.3 : 2.2, big ? 3.3 : 2.2, 2, yellow, 12);
    col.addCircle(px(lx), pz(lz), big ? 3.1 : 2.0, floorY, W);
  }
  for (const face of [-1, 1]) for (const [y0, y1] of [[floorY + 6, SEA.y - 2], [SEA.y - 2, W - 2]]) {                    // X-braces on the four faces
    const L = Math.hypot(68, y1 - y0), a = Math.atan2(y1 - y0, 68);
    box(0, (y0 + y1) / 2, face * 34, L, 0.7, 0.7, steel, 0, 0, a); box(0, (y0 + y1) / 2, face * 34, L, 0.7, 0.7, steel, 0, 0, -a);
    b.box(px(face * 34), (y0 + y1) / 2, oz, 0.7, 0.7, L, steel, 0, a, 0); b.box(px(face * 34), (y0 + y1) / 2, oz, 0.7, 0.7, L, steel, 0, -a, 0);
    box(0, y1, face * 34, 68, 0.9, 0.9, steel); b.box(px(face * 34), y1, oz, 0.9, 0.9, 68, steel);
  }
  box(0, W, 0, 84, 3, 84, 0x9aa1a8); solid(0, 0, 42, 42, W - 1.5, TD);                                                   // the main deck (solid: you can stand anywhere on it)
  box(0, W - 2.2, 0, 80, 1.4, 80, 0x7d848b);                                                                          // the underside beams
  // ---------------------------------------------------------------- the helideck, flush with the deck on the west side
  const hp = RIG.helideck, hx = hp.x, hz = hp.z, hh = hp.half;
  box(hx, TD - 0.7, hz, hh * 2, 1.4, hh * 2, 0x8e949a); solid(hx, hz, hh, hh, TD - 1.4, TD);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const lx = hx + sx * (hh - 3), lz = hz + sz * (hh - 3); cyl(lx, (floorY + TD - 1.4) / 2, lz, 0.9, 1.1, TD - 1.4 - floorY, steel, 8); col.addCircle(px(lx), pz(lz), 1.1, floorY, TD - 1.4); }
  cyl(hx, TD + 0.05, hz, 14.8, 14.8, 0.1, white, 32); cyl(hx, TD + 0.1, hz, 13.8, 13.8, 0.12, 0x2f6b3a, 32);
  box(hx, TD + 0.18, hz, 1.3, 0.06, 9, white); box(hx, TD + 0.18, hz, 6.6, 0.06, 1.3, white);                              // the H
  for (let k = 0; k < 24; k++) { const a = (k / 24) * TAU; N.box(px(hx + Math.cos(a) * 14.3), TD + 0.16, pz(hz + Math.sin(a) * 14.3), 0.4, 0.14, 0.4, k % 2 ? 0xfff3b0 : 0x8affc0); }   // the perimeter lights (yellow / green)
  N.box(px(hx), TD + 0.22, pz(hz), 1.1, 0.04, 8.6, 0xf4f8ff); N.box(px(hx), TD + 0.22, pz(hz), 6.2, 0.04, 1.1, 0xf4f8ff);                  // the lit H
  for (const [sx, sz] of [[1, 1], [-1, -1]]) {                                                                                               // two floodlight poles on the helideck
    const fx = hx + sx * 15, fz = hz + sz * 15; cyl(fx, TD + 2.5, fz, 0.07, 0.1, 5, 0x6f767d, 6); box(fx, TD + 5.05, fz, 0.9, 0.12, 0.5, 0x6f767d); N.box(px(fx), TD + 4.95, pz(fz), 0.8, 0.1, 0.4, 0xfff1c4);
    pool(fx, TD + 4.8, fz, { color: 0xfff1d0, intensity: 120, range: 30, onAt: 0.05, size: 3.2, prio: 1.1 });
  }
  cyl(hx - 15, TD + 3.4, hz + 15, 0.08, 0.1, 6.8, 0xdddddd, 6); b.cone(px(hx - 15) + 1.2, TD + 6.2, pz(hz + 15), 0.5, 2.4, orange, 8, 0, 0, -Math.PI / 2);   // the windsock
  box(hx + 14, TD + 0.7, hz - 15.5, 2.4, 1.4, 1.2, 0xc0392b); solid(hx + 14, hz - 15.5, 1.2, 0.6, TD, TD + 1.4);           // the fire locker

  // ---------------------------------------------------------------- railings
  const postY = TD + 0.55;
  const rail = (x0, z0, x1, z1) => {                                                                                    // axis-aligned rail, bars at 0.55 and 1.1 m, posts every 3 m, one collider
    const len = Math.hypot(x1 - x0, z1 - z0), alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, n = Math.max(1, Math.round(len / 3));
    for (let i = 0; i <= n; i++) cyl(x0 + ((x1 - x0) * i) / n, postY, z0 + ((z1 - z0) * i) / n, 0.05, 0.05, 1.1, yellow, 5);
    for (const hy of [TD + 0.55, TD + 1.1]) alongX ? box(cx, hy, cz, len, 0.07, 0.07, yellow) : box(cx, hy, cz, 0.07, 0.07, len, yellow);
    box(cx, TD + 0.08, cz, alongX ? len : 0.1, 0.16, alongX ? 0.1 : len, 0xd9d4c4);                                      // the toe board
    N.box(px(cx), TD + 0.2, pz(cz), alongX ? len : 0.05, 0.03, alongX ? 0.05 : len, 0xe6c87a);                           // the strip light along the rail
    solid(cx, cz, alongX ? len / 2 : 0.12, alongX ? 0.12 : len / 2, TD - 0.2, TD + 1.25);
  };
  const e = H - 0.4;
  rail(-e, e, -4.2, e); rail(4.2, e, e, e); rail(e, -e, e, e); rail(-e, -e, e, -e); rail(-e, -e, -e, -8); rail(-e, 28, -e, e);   // the main deck: the north gap is the ramp, the west gap the helideck
  const pe = hh - 0.4; rail(hx - hh + 0.4, hz + pe, hx + hh - 0.4 + 0.4, hz + pe); rail(hx - hh + 0.4, hz - pe, hx + hh - 0.4 + 0.4, hz - pe); rail(hx - pe, hz - pe, hx - pe, hz + pe);

  // ---------------------------------------------------------------- the access ramp and the pier
  const rampLen = RIG.ramp, rise = TD - PIER.top, slopeLen = Math.hypot(rampLen, rise), ang = Math.atan2(rise, rampLen), ryRamp = 0;
  const slab = (w, h, len, a) => { const g = new THREE.BoxGeometry(w, h, len); g.rotateX(a); return g; };
  b.geo(slab(PIER.half * 2, 0.5, slopeLen, ang), ox, (PIER.top + TD) / 2 - 0.25 / Math.cos(ang), oz + H + rampLen / 2, 0x8d8f91, ryRamp);
  col.addDeck({ x: ox, z: oz + H + rampLen / 2, ux: 0, uz: -1, hl: rampLen / 2, hw: PIER.half, hA: PIER.top, hB: TD });
  for (let z = 0; z < rampLen; z += 2.2) b.box(ox, PIER.top + (rampLen - z - 1.1) / rampLen * rise + 0.02, oz + H + z + 1.1, 7.6, 0.03, 0.35, 0xf2c200, 0, ang, 0);     // cross stripes (grip)
  for (const sg of [-1, 1]) {
    b.geo(slab(0.08, 0.08, slopeLen, ang), ox + sg * (PIER.half - 0.1), (PIER.top + TD) / 2 + 1.1 - 0.05, oz + H + rampLen / 2, yellow, 0); b.geo(slab(0.08, 0.08, slopeLen, ang), ox + sg * (PIER.half - 0.1), (PIER.top + TD) / 2 + 0.55, oz + H + rampLen / 2, yellow, 0);
    for (let z = 0; z <= rampLen; z += 3) { const y = TD - (z / rampLen) * rise; b.cyl(ox + sg * (PIER.half - 0.1), y + 0.55, oz + H + z, 0.05, 0.05, 1.1, yellow, 5); }
    for (let z = 0; z < rampLen; z += 3) { const y0 = TD - ((z + 3) / rampLen) * rise, y1 = TD - (z / rampLen) * rise; col.addBox(ox + sg * (PIER.half - 0.1), oz + H + z + 1.5, 0.1, 1.6, 0, y0 - 0.2, y1 + 1.25); }
  }
  for (const sg of [-1, 1]) N.geo(slab(0.06, 0.05, slopeLen, ang), ox + sg * (PIER.half - 0.35), (PIER.top + TD) / 2 + 0.06, oz + H + rampLen / 2, 0xe6c87a, 0);   // strip lights along both ramp edges
  for (const z of [8, 23, 38, 53]) {                                                                                  // ramp lamp posts, alternating sides (~15 m apart)
    const sg = (z / 15) % 2 < 1 ? 1 : -1, y = TD - (z / rampLen) * rise, lx = ox + sg * (PIER.half - 0.1);
    b.cyl(lx, y + 1.5, oz + H + z, 0.06, 0.08, 3, 0x6f767d, 5); N.box(lx, y + 3.05, oz + H + z, 0.5, 0.1, 0.3, 0xfff2cc);
    ctx.lamps?.add({ x: lx, y: y + 2.9, z: oz + H + z, color: 0xffe2a8, intensity: 45, range: 14, onAt: 0.05, size: 2.2, prio: 1.2 });
  }
  for (let z = 6; z < rampLen; z += 12) { const y = TD - (z / rampLen) * rise; for (const sg of [-1, 1]) b.cyl(ox + sg * 3, (floorY + y) / 2, oz + H + z, 0.6, 0.8, y - floorY - 0.5, 0x5d6368, 8); }
  // the pier proper
  const zHead = pierHead(), zFoot = oz + H + rampLen, top = PIER.top, ph = PIER.half;
  for (let z = zFoot; z < zHead + 10; z += 24) {
    const len = Math.min(24, zHead + 10 - z), cz = z + len / 2;
    b.box(ox, top - 0.5, cz, ph * 2, 1, len, 0x8d8f91); col.addBox(ox, cz, ph, len / 2, 0, top - 1.2, top);                                // (flat deck, overlapping the ramp foot and the beach)
    b.box(ox, top + 0.02, cz, 0.15, 0.03, len, 0xf2f2ee);                                                                                 // the centre line
    for (const sg of [-1, 1]) {
      b.box(ox + sg * (ph - 0.1), top + 0.55, cz, 0.12, 0.08, len, yellow); b.box(ox + sg * (ph - 0.1), top + 1.1, cz, 0.12, 0.08, len, yellow); col.addBox(ox + sg * (ph - 0.1), cz, 0.1, len / 2, 0, top, top + 1.25);
      for (let k = 0; k <= len; k += 3) b.cyl(ox + sg * (ph - 0.1), top + 0.55, z + k, 0.05, 0.05, 1.1, yellow, 5);
    }
    for (const dz of [6, 18]) if (z + dz < zHead) for (const sg of [-1, 1]) b.cyl(ox + sg * 3, (floorY + top) / 2, z + dz, 0.7, 0.9, top - floorY, 0x5d6368, 8);
    N.box(ox - ph, top + 3.2, cz, 0.5, 0.3, 0.5, 0xfff2cc); b.cyl(ox - ph, top + 1.6, cz, 0.06, 0.08, 3.2, 0x6f767d, 5);
    ctx.lamps?.add({ x: ox - ph, y: top + 3.1, z: cz, color: 0xffe2a8, intensity: 55, range: 16, onAt: 0.05, size: 2.4, prio: 1.2 });
    if (z + 0.5 < zHead) { const ez = z + 0.5; N.box(ox + ph, top + 3.2, ez, 0.5, 0.3, 0.5, 0xfff2cc); b.cyl(ox + ph, top + 1.6, ez, 0.06, 0.08, 3.2, 0x6f767d, 5); ctx.lamps?.add({ x: ox + ph, y: top + 3.1, z: ez, color: 0xffe2a8, intensity: 55, range: 16, onAt: 0.05, size: 2.4, prio: 1.2 }); }   // (the east side: a lamp every ~12 m in all)
    for (let k = 1.5; k < len; k += 6) for (const sg of [-1, 1]) N.box(ox + sg * (ph - 0.35), top + 0.1, z + k, 0.18, 0.1, 0.18, 0xffb74a);   // edge lights
  }

  // ---------------------------------------------------------------- furniture of the deck (all with colliders; 3 m+ walkways between)
  // the derrick (north-east is the quarters, the derrick stands south-east)
  { const dx = 24, dz = -24, dh = 52; solid(dx, dz, 5, 5, TD, TD + 6);
    box(dx, TD + 2, dz, 9.6, 4, 9.6, 0x4a5058); box(dx, TD + 4.3, dz, 11, 0.6, 11, 0x6f757c);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(dx + sx * 3.6 * 0.4, TD + 4 + dh / 2, dz + sz * 3.6 * 0.4, 0.2, 0.55, dh, yellow, 6, 0, sz * 0.05, -sx * 0.05);
    for (let k = 1; k < 10; k++) { const w = 4.2 - k * 0.35; box(dx, TD + 4 + k * 5, dz, w + 0.4, 0.3, 0.3, steel); b.box(px(dx), TD + 4 + k * 5, pz(dz), 0.3, 0.3, w + 0.4, steel); }
    box(dx, TD + 4 + dh + 0.8, dz, 3, 1.4, 3, dark); B.box(px(dx), TD + 4 + dh + 2.1, pz(dz), 1.0, 1.0, 1.0, 0xff3b30); B.box(px(dx + 2.2), TD + 4 + 26, pz(dz + 2.2), 0.8, 0.8, 0.8, 0xff3b30);   // aviation obstruction lights: the derrick top and a middle one
    box(dx, TD + 9, dz, 3, 0.4, 3, 0x8a929a); lamps.push([dx + 5, dz + 5]); }
  // the quarters: two storeys, windows, a roof helideck-less top with antennae
  { const qx = 26, qz = 20, w = 22, d = 12, h = 7.4; box(qx, TD + h / 2, qz, w, h, d, white); box(qx, TD + h + 0.2, qz, w + 0.6, 0.4, d + 0.6, 0x8f979d); solid(qx, qz, w / 2 + 0.2, d / 2 + 0.2, TD - 0.2, TD + h + 0.5);
    for (let k = 0; k < 6; k++) for (const lv of [0, 1]) for (const sg of [-1, 1]) { const u = -9 + k * 3.6; box(qx + u, TD + 1.7 + lv * 3.2, qz + sg * (d / 2 + 0.03), 1.4, 1.0, 0.06, 0x2a2f36); S.box(px(qx + u), TD + 1.7 + lv * 3.2, pz(qz + sg * (d / 2 + 0.07)), 1.2, 0.8, 0.04, 0xffe0a0); }
    for (const sg of [-1, 1]) for (const u of [-5, 5]) pool(qx + u, TD + 3.4, qz + sg * (d / 2 + 1.2), { color: 0xffd9a0, intensity: 40, range: 14, onAt: 0.1, size: 3.4, prio: 1.4 });   // the glow of the lit windows
    N.box(px(qx - w / 2 - 0.12), TD + 2.5, pz(qz - 2), 0.18, 0.2, 0.3, 0xfff0c0); pool(qx - w / 2 - 0.3, TD + 2.5, qz - 2, { color: 0xffe2a8, intensity: 24, range: 9, onAt: 0.1, size: 1.8, prio: 2 });   // the door lamp
    S.box(px(qx - w / 2 - 0.1), TD + 3.5, pz(qz + 3), 0.04, 0.7, 1.2, 0xcfe8ff);                                                                       // the lit sign
    L.beacon.box(px(qx - 6), TD + h + 4.9, pz(qz + 2), 0.7, 0.7, 0.7, 0xffffff);                                                                        // the marine beacon (a white flash every 5 s)
    box(qx - w / 2 - 0.05, TD + 1.1, qz - 2, 0.1, 2.2, 1.2, 0x5a3a22); box(qx - w / 2 - 1.2, TD + 0.25, qz - 2, 2.2, 0.5, 2.4, 0x8a8478); solid(qx - w / 2 - 1.2, qz - 2, 1.1, 1.2, TD, TD + 0.5);
    box(qx - w / 2 - 0.05, TD + 3.5, qz + 3, 0.12, 0.9, 1.4, 0x2f6f9f);
    cyl(qx + 7, TD + h + 4, qz, 0.08, 0.12, 8, 0xdddddd, 5); cyl(qx - 6, TD + h + 2.4, qz + 2, 0.06, 0.1, 4.4, 0xdddddd, 5); B.box(px(qx + 7), TD + h + 8.2, pz(qz), 0.6, 0.6, 0.6, 0xff3b30); }
  // the three portacabins (temporary offices): ribbed boxes on skids with a door, steps, a veranda roof, lit windows and an air-conditioner
  const cabin = (cx, cz, w, d, wall, band) => {
    const h = 2.8, y0 = TD + 0.25;
    box(cx, TD + 0.12, cz, w + 0.2, 0.25, d + 0.2, 0x4a4f55); box(cx, y0 + h / 2, cz, w, h, d, wall); box(cx, y0 + h + 0.08, cz, w + 0.3, 0.16, d + 0.3, 0xcfd3d6);
    for (let k = -w / 2 + 0.6; k < w / 2; k += 0.9) box(cx + k, y0 + h / 2, cz - d / 2 - 0.02, 0.07, h - 0.3, 0.04, 0xb8bcc0);                     // ribs on the back
    box(cx, y0 + 1.9, cz + d / 2 + 0.02, w - 0.4, 0.3, 0.04, band);                                                                              // the company band
    for (const k of [-1, 1]) { box(cx + k * w * 0.28, y0 + 1.4, cz + d / 2 + 0.03, 1.3, 0.9, 0.05, 0x2a2f36); S.box(px(cx + k * w * 0.28), y0 + 1.4, pz(cz + d / 2 + 0.06), 1.1, 0.7, 0.03, 0xffe6a0); }
    N.box(px(cx + w / 2 + 0.1), y0 + 2.4, pz(cz + 1.0), 0.16, 0.2, 0.3, 0xfff0c0); pool(cx + w / 2 + 0.5, y0 + 2.3, cz + 1.0, { color: 0xffe2a8, intensity: 22, range: 9, onAt: 0.1, size: 1.8, prio: 2.1 });   // the door lamp
    box(cx + w / 2 + 0.03, y0 + 1.05, cz, 0.06, 2.0, 1.0, 0x5a3a22);                                                                             // the door, on the east end
    box(cx + w / 2 + 0.9, TD + 0.25, cz, 1.5, 0.5, 1.8, 0x8a8478); solid(cx + w / 2 + 0.9, cz, 0.75, 0.9, TD, TD + 0.5);                          // the step
    box(cx + w / 2 + 0.9, y0 + h + 0.05, cz, 1.6, 0.1, 2.2, 0xcfd3d6);
    box(cx - 1, y0 + h + 0.55, cz, 1.2, 0.8, 0.8, 0xc9cdd1);
    solid(cx, cz, w / 2 + 0.15, d / 2 + 0.15, TD - 0.2, TD + 0.25 + h + 0.3);
  };
  cabin(-31, -34, 9, 3.4, 0xe3e0d4, 0x2f6f9f); cabin(-31, -27, 9, 3.4, 0xd9d4c2, 0xd9a21b); cabin(-14, -34, 9, 3.4, 0xe8e5da, 0xb03a2e);
  // shipping containers (one stacked), pipe racks, mud tanks, generator hut
  const container = (x, z, c, len = 12.2, lv = 0) => { box(x, TD + 1.3 + lv * 2.6, z, len, 2.6, 2.44, c); for (let k = -len / 2 + 0.6; k < len / 2; k += 0.8) box(x + k, TD + 1.3 + lv * 2.6, z + 1.23, 0.06, 2.4, 0.03, 0x222222); };
  container(0, -37, 0x2f6f9f); container(0, -37, 0xb03a2e, 12.2, 1); solid(0, -37, 6.2, 1.3, TD, TD + 5.3); container(16, -38, 0x6a8a3a, 6.1); solid(16, -38, 3.1, 1.3, TD, TD + 2.7);
  { const rk = (x, z, len) => { box(x, TD + 0.35, z, len, 0.3, 2.2, 0x555b61); for (let k = 0; k < 3; k++) for (let m = -len / 2 + 0.7; m < len / 2; m += 1.1) cyl(x + m, TD + 0.9 + k * 0.5, z + (k - 1) * 0.55, 0.22, 0.22, 1.1, k % 2 ? 0x9aa1a8 : 0x6f757c, 8, 0, 0, 0); solid(x, z, len / 2, 1.1, TD, TD + 1.8); };
    rk(-6, -14, 14); rk(8, -8, 10); }
  for (const tx of [10, 16]) { cyl(tx, TD + 2.3, 0, 2.4, 2.4, 4.6, 0xd9d4c4, 14); cyl(tx, TD + 4.7, 0, 2.5, 1.2, 0.3, 0x8f979d, 14); solid(tx, 0, 2.5, 2.5, TD, TD + 4.8); }
  box(38, TD + 1.6, -6, 5, 3.2, 3.4, 0x6f8a52); box(38, TD + 3.35, -6, 5.4, 0.3, 3.8, 0x4a5058); S.box(px(36), TD + 2.2, pz(-6) + 1.72, 0.9, 0.5, 0.04, 0xffe0a0); pool(38, TD + 3.0, -3.8, { color: 0xffe2a8, intensity: 18, range: 8, onAt: 0.1, size: 1.6, prio: 2.2 }); cyl(38, TD + 5.2, -6, 0.3, 0.3, 3, steel, 6); solid(38, -6, 2.8, 1.9, TD, TD + 3.6);
  // the crane (north-east corner): a pedestal, a cab and a boom swung out over the sea
  { const cx = 36, cz = 36; cyl(cx, TD + 1.5, cz, 1.6, 2.0, 3, 0x4a5058, 10); box(cx, TD + 4.2, cz, 3.4, 2.4, 3.4, yellow); box(cx + 1.0, TD + 4.6, cz + 1.75, 1.8, 1.2, 0.05, 0x1d2730);
    box(cx + 14, TD + 11.5, cz, 30, 0.8, 0.8, yellow, 0, 0, 0.32); box(cx - 1, TD + 6.2, cz, 0.7, 4.4, 0.7, steel); box(cx + 27, TD + 10, cz, 0.12, 6, 0.12, 0x333a40); b.box(px(cx + 28.3), TD + 5.5, pz(cz), 0.8, 0.8, 0.8, 0xdd3333); col.addCircle(px(cx), pz(cz), 2.2, TD - 0.2, TD + 6);
    S.box(px(cx + 1.0), TD + 4.6, pz(cz + 1.79), 1.7, 1.1, 0.03, 0xffe6a0); pool(cx + 1.0, TD + 4.6, cz + 2.4, { color: 0xffe2a8, intensity: 20, range: 9, onAt: 0.1, size: 1.8, prio: 2 });   // the lit crane cab
    B.box(px(cx + 28.2), TD + 16.5, pz(cz), 0.9, 0.9, 0.9, 0xff3b30); }                                                                              // the red light at the crane tip
  // two lifeboats on davits (south edge) and the flare stack (south-east corner)
  for (const lx of [-10, 10]) { b.sph(px(lx), TD + 2.1, pz(-38.6), 1.3, orange, 2.0, 0.9, 1.0, 1); box(lx, TD + 2.9, -38.6, 4.5, 0.2, 0.2, white); for (const sx of [-1, 1]) box(lx + sx * 2.2, TD + 1.8, -38.6, 0.25, 3.6, 0.25, steel); solid(lx, -38.6, 2.8, 1.5, TD, TD + 3.4); N.box(px(lx), TD + 3.15, pz(-38.6), 0.4, 0.2, 0.4, 0xd8f0ff); N.box(px(lx), TD + 1.2, pz(-37.6), 0.4, 0.2, 0.2, 0xff6a3a); }   // lifeboat lights
  cyl(38.8, TD + 21, -38.8, 0.35, 0.6, 42, steel, 6); B.box(px(39.6), TD + 36, pz(-38.8), 0.7, 0.7, 0.7, 0xff3b30); L.flare(px(38.8), TD + 42.2, pz(-38.8));      // the flare stack: a flickering flame (small by day), an obstruction light
  pool(38.8, TD + 32, -38.8, { color: 0xff8a2a, intensity: 750, range: 70, onAt: 0, size: 8, prio: 0.6, flick: 0.3, ph: 2.4 });   // the flare's pooled light, flickering over the deck
  for (const [nx, nz, c] of [[-41.6, 41.6, 0xff3030], [-41.6, -41.6, 0xff3030], [41.6, 41.6, 0xf4f8ff], [41.6, -41.6, 0xf4f8ff]]) N.box(px(nx), TD + 1.4, pz(nz), 0.45, 0.45, 0.45, c);   // red / white nav lights at the corners
  for (const dd of [-1, 1]) box(38.8 + dd * 1.2, TD + 10, -38.8, 0.15, 21, 0.15, steel, 0, 0, dd * 0.06); col.addCircle(px(38.8), pz(-38.8), 1.0, TD - 0.2, TD + 40);
  lamps.push([-38, 38], [38, 38], [-38, -4], [0, -4], [38, -38], [-38, -38]);
  for (const [lx, lz] of lamps) { cyl(lx, TD + 3, lz, 0.1, 0.14, 6, 0x6f767d, 6); box(lx, TD + 6.1, lz, 1.3, 0.14, 0.5, 0x6f767d); N.box(px(lx), TD + 6.0, pz(lz), 1.1, 0.1, 0.4, 0xfff1c4); pool(lx, TD + 5.8, lz, { color: 0xfff1d0, intensity: 150, range: 44, onAt: 0.05, size: 5, prio: 1 }); DP.geo.pool(px(lx), pz(lz), 15, [1, 0.9, 0.64], 0.42, { rings: 4, seg: 20, y: TD, lift: 0.1 }); col.addCircle(px(lx), pz(lz), 0.2, TD - 0.2, TD + 6); }
  // painted yellow walkways: from the ramp landing to the helideck, to the offices, to the quarters and the derrick
  const line = (x0, z0, x1, z1, w = 1.6) => { const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0); box((x0 + x1) / 2, TD + 0.03, (z0 + z1) / 2, alongX ? Math.abs(x1 - x0) : w, 0.04, alongX ? w : Math.abs(z1 - z0), 0xd9a21b); };
  line(0, 41, 0, 10, 2.4); line(-42, 10, 0, 10, 2.4); line(0, 10, 12, 10, 2.4); line(-16, -20, -16, 10, 1.6); line(0, -20, 0, 10, 1.6); line(0, -20, -20, -20, 1.6);
  box(-6, TD + 0.03, 22, 20, 0.04, 14, 0x7d848b); box(0, TD + 0.03, 29, 14, 0.04, 0.3, 0xffffff);

  // work-light fill: a dim warm wash over the whole deck, pools at the doors / containers / racks / derrick / crane, and lit walkway strips (no new real lights)
  DP.geo.pool(ox, oz, 52, [0.9, 0.82, 0.62], 0.13, { rings: 5, seg: 28, y: TD, lift: 0.06 });
  for (const [x, z, r] of [[-31, -30, 9], [-14, -31, 7], [0, -34, 10], [16, -35, 7], [-6, -11, 9], [24, -24, 11], [26, 20, 12], [13, 0, 8], [36, 34, 8], [0, 30, 9], [-30, 10, 10], [hx, hz, 16]]) DP.geo.pool(px(x), pz(z), r, [1, 0.88, 0.6], 0.3, { rings: 3, seg: 18, y: TD, lift: 0.08 });
  for (const [x0, z0, x1, z1, w] of [[0, 41, 0, 10, 2.4], [-42, 10, 0, 10, 2.4], [0, 10, 12, 10, 2.4], [-16, -20, -16, 10, 1.6], [0, -20, 0, 10, 1.6], [0, -20, -20, -20, 1.6]]) {   // the painted walkways glow faintly
    const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0); N.box(px((x0 + x1) / 2), TD + 0.07, pz((z0 + z1) / 2), alongX ? Math.abs(x1 - x0) : w, 0.02, alongX ? w : Math.abs(z1 - z0), 0x6e5314);
  }
  for (const [x, z] of [[-6, 10], [-26, 10], [0, -8], [0, 26]]) pool(x, TD + 3, z, { color: 0xffe6b8, intensity: 70, range: 26, onAt: 0.05, size: 3.4, prio: 1.3 });   // bollard-height work lamps along the walkways
  DP.finish();

  const m = b.build(ctx.propMat); if (m) ctx.scene.add(m);
  const workers = addWorkers(ctx, L);
  L.finish();
  return { workers, pierHead: zHead };
}

// ------------------------------------------------------------------------------------------------------------------------------------ night lights (shared by the rig and the beach)
/** 0..1: how lit the site lamps are (0 by day, ~0.25 at evening, 1 at night) */
export const siteLit = railLit;
/** a red aviation obstruction light: 1.5 s period, on 60 % (one shared function, so every light blinks together) */
export const obstructionBlink = (t) => { const p = (((t % 1.5) + 1.5) % 1.5) / 1.5; return p < 0.4 ? 1 : p < 0.5 ? (0.5 - p) * 10 : 0.04; };
/** the marine beacon: two short white flashes every 5 s */
export const beaconFlash = (t) => { const p = ((t % 5) + 5) % 5; return p < 0.3 || (p > 0.8 && p < 1.1) ? 1 : 0.03; };
/** the rig flare: 0.3 by day (small flame), 1 at night; the group scale of the flame */
export const flareLevel = (night) => 0.3 + 0.7 * railLit(night);
export const flameScale = (night) => 4 + 4 * railLit(night);

/**
 * a few emissive batches for one site, built into ONE mesh each and driven every frame by uniform-free material colours (no allocation):
 *   .N night lamps (windows' door lamps, strips, lamp heads: scaled by siteLit)  .B red obstruction lights (blink, only lit from evening)
 *   .beacon white marine beacon  .flare(x, y, z) / .fire(x, y, z, ph, scale) animated flames   .each(fn(dt, t, k, night))  per-frame callbacks   .finish() builds + registers
 */
export function createSiteLights(ctx, { blink = false } = {}) {
  const mk = () => new THREE.MeshBasicMaterial({ vertexColors: true });
  const L = { N: new Batch(), B: blink ? new Batch() : null, beacon: blink ? new Batch() : null, flames: [], cbs: [], mats: { N: mk(), B: mk(), beacon: mk() }, meshes: {}, t: 0 };
  L.flare = (x, y, z) => { const f = createFlames(x, y, z, 0.5); f.group.scale.setScalar(3); ctx.scene.add(f.group); L.flames.push({ f, big: true }); return f; };
  L.fire = (x, y, z, ph = 0, s = 1) => { const f = createFlames(x, y, z, ph); f.group.scale.setScalar(s); ctx.scene.add(f.group); L.flames.push({ f, big: false }); return f; };
  L.each = (fn) => { L.cbs.push(fn); };
  L.finish = () => {
    for (const key of ['N', 'B', 'beacon']) {
      const bt = L[key]; if (!bt) continue;
      const mesh = bt.build(L.mats[key], { castShadow: false, receiveShadow: false }); if (mesh) { ctx.scene.add(mesh); L.meshes[key] = mesh; }
    }
    ctx.updaters?.push((dt, time) => {
      if (!ctx.scene.visible) return;
      L.t = time ?? (L.t + dt);
      const night = ctx.lamps?.night ?? 0, k = railLit(night), on = Math.min(1, k * 4);
      L.mats.N.color.setScalar(k); if (L.meshes.N) L.meshes.N.visible = k > 0.002;
      L.mats.B.color.setScalar(1.6 * on * obstructionBlink(L.t)); if (L.meshes.B) L.meshes.B.visible = on > 0.01;
      L.mats.beacon.color.setScalar(1.8 * on * beaconFlash(L.t)); if (L.meshes.beacon) L.meshes.beacon.visible = on > 0.01;
      for (const e of L.flames) { e.f.update(L.t, k); if (e.big) e.f.group.scale.setScalar(flameScale(night)); }
      for (const cb of L.cbs) cb(dt, L.t, k, night);
    });
    return L;
  };
  return L;
}

// ------------------------------------------------------------------------------------------------------------------------------------ the crew
function addWorkers(ctx, lights) {
  const { ox, oz, deck: TD } = RIG, mat = ctx.propMat, root = ctx.scene;
  const base = { pants: 0x2a3a52, vest: 0xd8e04a, boots: 0x222222, hair: 0x2a1d14 };
  COSTUMES.rigRoughneck ??= { ...base, shirt: 0xe8641a, hat: { kind: 'hard', color: 0xffffff } };
  COSTUMES.rigDriller ??= { ...base, shirt: 0xf2c200, pants: 0x3a3f4a, hat: { kind: 'hard', color: 0xf2c200 } };
  COSTUMES.rigEngineer ??= { ...base, shirt: 0xf2f4f6, vest: 0xe8641a, hat: { kind: 'hard', color: 0xffffff }, glasses: true, hold: { kind: 'clipboard', color: 0x3a3f4a } };
  COSTUMES.rigRoust ??= { ...base, shirt: 0x3a5a78, hat: { kind: 'hard', color: 0xc0392b } };
  COSTUMES.rigClerk ??= { shirt: 0xdde3e8, pants: 0x27303c, boots: 0x161616, hair: 0x3a2a1f, tie: 0x2f6f9f, badge: true, hold: { kind: 'cup', color: 0xf2f2ee }, hat: { kind: 'hard', color: 0xffffff } };
  const make = (type, seed, x, z, h, female = false) => { const p = new Puppet(type, mat, seed, { female }); root.add(p.root); p.place(ox + x, TD, oz + z, h); return p; };
  const PI = Math.PI;
  const crew = [
    { p: make('rigRoughneck', 1, 0, 30, PI), walk: true, speed: 1.3, stops: [{ x: 0, z: 30, wait: 6, anim: 'idle' }, { x: 0, z: 10 }, { x: -28, z: 10, wait: 8, anim: 'hand', face: PI }, { x: -50, z: 10, wait: 6, anim: 'idle', face: -PI / 2 }, { x: -28, z: 10 }, { x: 6, z: 10 }, { x: 6, z: -16, wait: 7, anim: 'hand', face: PI / 2 }, { x: 0, z: -16 }, { x: 0, z: 10 }] },
    { p: make('rigDriller', 2, 16, -17, PI / 2), anim: 'hand', face: PI * 0.75 },               // signals to the crane / driller's cabin
    { p: make('rigEngineer', 3, -2, -12, PI * 0.5), anim: 'read', face: PI * 0.5 },               // reads her clipboard at the pipe racks
    { p: make('rigRoust', 4, 39, 6, PI / 2), anim: 'smoke', face: PI / 2 },                       // a smoke break at the east rail
    { p: make('rigClerk', 0, -22, -29.8, PI / 2, true), anim: 'coffee', face: PI / 2, female: true },  // a coffee outside the office
  ];
  // each worker carries a headlamp / hand lantern: the walker's is a `moving` pooled lamp (moved every frame, no sprite), the others stand still (glow sprite + light when near)
  crew.forEach((c, i) => {
    const w = c.stops ? c.stops[0] : c, lx = ox + (w.x ?? 0), lz = oz + (w.z ?? 0), hp = c.p.root.position;
    c.lamp = ctx.lamps?.add({ x: hp.x || lx, y: TD + 1.95, z: hp.z || lz, color: 0xfff0c8, intensity: 14, range: 9, onAt: 0.1, size: 1.1, prio: 1.7, moving: !!c.walk, ph: i * 1.3 });
  });
  lights?.each(() => { for (const c of crew) if (c.lamp && c.walk) { const p = c.p.root.position; c.lamp.x = p.x; c.lamp.z = p.z; } });
  const near = () => { const pp = ctx.game?.player?.pos; return !pp || Math.hypot(pp.x - ox, pp.z - oz) < 320; };
  const walkers = crew.map((c) => ({ ...c, x: c.stops ? c.stops[0].x : 0, z: c.stops ? c.stops[0].z : 0, i: 0, h: c.p.root.rotation.y, wait: c.stops?.[0].wait ?? 0 }));
  ctx.updaters.push((dt) => {
    if (!ctx.scene.visible || !near()) return;
    for (const w of walkers) {
      if (!w.walk) { w.p.animate(dt, w.anim, 0); continue; }
      const s = w.stops[w.i];
      if (w.wait > 0) { w.wait -= dt; w.p.animate(dt, s.anim ?? 'idle', 0); if (s.face != null) w.h += wrapAngle(s.face - w.h) * Math.min(1, dt * 4); w.p.place(ox + w.x, TD, oz + w.z, w.h); continue; }
      const n = w.stops[(w.i + 1) % w.stops.length], dx = n.x - w.x, dz = n.z - w.z, d = Math.hypot(dx, dz), st = w.speed * dt;
      if (d <= st) { w.i = (w.i + 1) % w.stops.length; w.x = n.x; w.z = n.z; w.wait = n.wait ?? 0; } else { w.x += (dx / d) * st; w.z += (dz / d) * st; w.h += wrapAngle(Math.atan2(dx, dz) - w.h) * Math.min(1, dt * 6); }
      w.p.animate(dt, 'walk', w.speed); w.p.place(ox + w.x, TD, oz + w.z, w.h);
    }
  });
  return crew.map((c) => c.p);
}
