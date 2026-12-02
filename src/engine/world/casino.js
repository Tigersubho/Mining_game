import * as THREE from 'three';
import { Batch } from './batch.js';
import { signMesh } from './textures.js';
import { rampRise } from './bridgeProfile.js';
import {
  CASINO, CASINO_LOOK as K, FLOOR, PODIUM, BUILDING, COLUMN_R, COLUMNS, PILLARS, STAIRS, HOLES, DOORS, CANOPY, FOUNTAIN, RAMP, PORTAL,
  PARKING, at, VALET, LIFT,
} from './casinoLayout.js';

const ROT = CASINO.h;
const RISE = 0.185;                                  // stair riser (m)
const RAIL_H = 1.1;                                  // stairwell railing height (m)
// shell colours: warm mid-tones inside (nothing near black), dark paving outside so the sun does not blow it out
const RED = 0x8e2230, CREAM = 0xd8c49c, CEIL = 0x9a7a62, CARPET = 0x7e1a2a, PAVE = 0x6e6058, JOINT = 0x51463f, PARK_FLOOR = 0x33353b, PARK_WALL = 0x8a8f99, PARK_CEIL = 0x5b6270, PAINT = 0xf2f2ee, YELLOW = 0xf2b705, HEDGE = 0x2f7a45;
/** 3x5 digits for the painted bay numbers (rows top to bottom) */
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001', '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

/** propMat plus a self-lit share of the vertex colour INSIDE the building and the car park, so interiors read by day and night without extra lamps */
function casinoMaterial(base) {
  const m = base.clone();
  const inside = (r, m_, y0, y1) => {
    const a = at(r.x0 + m_, r.z0 + m_), b = at(r.x1 - m_, r.z1 - m_);
    const v = (x, y, z) => `vec3(${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)})`;
    return `casIn(${v(Math.min(a.x, b.x), y0, Math.min(a.z, b.z))}, ${v(Math.max(a.x, b.x), y1, Math.max(a.z, b.z))})`;
  };
  m.onBeforeCompile = (s) => {
    s.vertexShader = 'varying vec3 vCas;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvCas = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = 'varying vec3 vCas;\nfloat casIn(vec3 lo, vec3 hi) { vec3 k = step(lo, vCas) * step(vCas, hi); return k.x * k.y * k.z; }\n' + s.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * (0.5 * ${inside(BUILDING, 0.25, FLOOR.ground - 0.05, FLOOR.roof - 0.2)} + 0.35 * ${inside(PODIUM, 0.38, CASINO.y - 0.1, FLOOR.ground - 0.55)});`);
  };
  m.customProgramCacheKey = () => 'casino-interior';
  return m;
}

/**
 * The casino SHELL (layout: casinoLayout.js): podium with a covered car park, the ground floor and first floor, facade, canopy, fountain,
 * the car ramp, stairs, doors, window glow, lights, signs and colliders. No fixtures yet (tables, slots, bar: the next wave puts them on the anchors).
 * Everything is placed in the LOCAL frame (x across, z out of the entrance); `ry` for meshes is always CASINO.h + local rotation.
 */
export function buildCasino(ctx) {
  const { col, scene } = ctx, B = ctx.b.casino, G = ctx.glow, S = ctx.shop, lamps = ctx.glow.lamps;
  const Y = CASINO.y, GR = FLOOR.ground, F1 = FLOOR.first, RF = FLOOR.roof, PT = FLOOR.parapet;
  const cx = CASINO.x - 30, cz = CASINO.z;
  const IN = ctx.interior(cx, cz, 135);               // ceiling panels and bay paint: drawn only when you are near the casino
  const lit = casinoMaterial(ctx.propMat);
  B.buildChunked = (_, o) => Batch.prototype.buildChunked.call(B, lit, o);          // (everything in the casino batch, fixtures included, gets the interior fill)
  const sign = (text, size, w, h, lx, lz, y, rl = 0, opts = {}) => {
    const o = { bg: K.signBg, fg: K.signFg, border: K.signBorder, ...opts };
    const m = signMesh([{ text, size, color: o.fg }], w, h, { w: 1024, h: Math.round((1024 * h) / w), ...o }); const p = at(lx, lz); m.position.set(p.x, y, p.z); m.rotation.y = ROT + rl; scene.add(m);
  };
  /** a box spanning local zA..zB whose top and bottom follow a slope: one smooth piece of ramp */
  const wedge = (lx, w, zA, zB, topA, topB, botA, botB, color) => {
    const g = new THREE.BoxGeometry(w, 1, Math.abs(zB - zA)), q = g.attributes.position, up = Math.sign(zB - zA);
    for (let i = 0; i < q.count; i++) { const atB = q.getZ(i) * up > 0; q.setY(i, q.getY(i) > 0 ? (atB ? topB : topA) : (atB ? botB : botA)); }
    g.computeVertexNormals();
    const p = at(lx, (zA + zB) / 2); B.geo(g, p.x, 0, p.z, color, ROT);
  };

  /** a box in local coords: centre (lx, lz), size w (local x) x d (local z), y0..y1; `solid` adds a collider, `rl` turns it (local) */
  const box = (lx, lz, w, d, y0, y1, color, { solid = true, rl = 0, mat = B } = {}) => {
    const p = at(lx, lz);
    mat.box(p.x, (y0 + y1) / 2, p.z, w, y1 - y0, d, color, ROT + rl);
    if (solid) col.addBox(p.x, p.z, w / 2, d / 2, -(ROT + rl), y0, y1);
  };
  const lamp = (lx, y, lz, color, intensity, range, o = {}) => { const p = at(lx, lz); lamps?.add({ x: p.x, y, z: p.z, color, intensity, range, onAt: o.day ? -1 : 0.05, size: o.size ?? 0, prio: o.prio ?? 1.6 }); };

  /** an axis-aligned wall from (a0, b0) to (a1, b1) with doorways {c, w, h}: c = centre along the wall */
  const wall = (a0, b0, a1, b1, y0, y1, t, color, gaps = [], o = {}) => {
    const alongX = b0 === b1, lo = alongX ? a0 : b0, hi = alongX ? a1 : b1, fixed = alongX ? b0 : a0;
    const seg = (s, e, ya, yb) => { if (e - s < 0.05 || yb - ya < 0.05) return; const m = (s + e) / 2, L = e - s; alongX ? box(m, fixed, L, t, ya, yb, color, o) : box(fixed, m, t, L, ya, yb, color, o); };
    let pos = lo;
    for (const g of [...gaps].sort((p, q) => p.c - q.c)) { seg(pos, g.c - g.w / 2, y0, y1); seg(g.c - g.w / 2, g.c + g.w / 2, y0 + g.h, y1); pos = g.c + g.w / 2; }
    seg(pos, hi, y0, y1);
  };
  /** a floor slab (top at `top`) with rectangular openings: split into pieces that avoid the holes */
  const slab = (x0, x1, z0, z1, top, thick, color, holes = [], o = {}) => {
    const zs = [z0, ...holes.flatMap((h) => [h.z0, h.z1]), z1].sort((p, q) => p - q);
    for (let i = 0; i < zs.length - 1; i++) {
      const a = zs[i], b = zs[i + 1]; if (b - a < 1e-6) continue;
      let x = x0;
      for (const h of holes.filter((q) => q.z0 <= a + 1e-6 && q.z1 >= b - 1e-6).sort((p, q) => p.x0 - q.x0)) { if (h.x0 > x) box((x + h.x0) / 2, (a + b) / 2, h.x0 - x, b - a, top - thick, top, color, o); x = h.x1; }
      if (x < x1) box((x + x1) / 2, (a + b) / 2, x1 - x, b - a, top - thick, top, color, o);
    }
  };
  const holesOf = (level) => HOLES.filter((h) => h.level === level);
  const gapsAt = (coord, axis, level) => DOORS.filter((d) => d.level === level && (axis === 'z' ? d.z === coord && (d.face === 0 || d.face === Math.PI) : d.x === coord && Math.abs(d.face) === Math.PI / 2)).map((d) => ({ c: axis === 'z' ? d.x : d.z, w: d.w, h: d.h }));

  // ================================================================ PODIUM + covered car park
  const T = 0.8, pw = PODIUM;
  const ramp = { x0: RAMP.x - RAMP.w / 2, x1: RAMP.x + RAMP.w / 2 };
  wall(pw.x0, pw.z0, pw.x1, pw.z0, Y, GR, T, K.concrete);                                                    // back
  wall(pw.x0, pw.z0, pw.x0, pw.z1, Y, GR, T, K.concrete);                                                    // west
  wall(pw.x1, pw.z0, pw.x1, pw.z1, Y, GR, T, K.concrete);                                                    // east
  wall(pw.x0, pw.z1, pw.x1, pw.z1, Y, GR, T, K.concrete, [{ c: PORTAL.x, w: PORTAL.w, h: PORTAL.h }, { c: RAMP.x, w: RAMP.w + 0.4, h: GR - Y }]);   // front: the car park portal and the ramp mouth
  slab(pw.x0, pw.x1, pw.z0, pw.z1, GR, 0.6, PAVE, holesOf('ground'));                                       // the deck: forecourt + ground floor + car park ceiling
  const vis = { solid: false };
  slab(pw.x0 + 0.45, pw.x1 - 0.45, pw.z0 + 0.45, pw.z1 - 0.45, GR - 0.6, 0.02, PARK_CEIL, holesOf('ground'), vis);
  for (const [y0, y1, t, c] of [[Y, GR - 0.62, 0.04, PARK_WALL], [Y + 0.9, Y + 1.25, 0.08, YELLOW]]) {     // car park walls: painted lining with a yellow band
    const [x0, x1, z0, z1] = [pw.x0 + 0.42, pw.x1 - 0.42, pw.z0 + 0.42, pw.z1 - 0.42];
    wall(x0, z0, x1, z0, y0, y1, t, c, [], vis); wall(x0, z0, x0, z1, y0, y1, t, c, [], vis); wall(x1, z0, x1, z1, y0, y1, t, c, [], vis);
    wall(x0, z1, x1, z1, y0, y1, t, c, [{ c: PORTAL.x, w: PORTAL.w, h: PORTAL.h }, { c: RAMP.x, w: RAMP.w + 0.4, h: GR - Y }], vis);
  }
  box(0, 0, pw.x1 - pw.x0 - 1.6, pw.z1 - pw.z0 - 1.6, Y, Y + 0.04, PARK_FLOOR, { solid: false });          // car park floor (visual; the terrain pad is the collider)
  for (const p of PILLARS) { box(p.x, p.z, 0.8, 0.8, Y, GR - 0.6, CREAM); box(p.x, p.z, 0.84, 0.84, Y + 0.2, Y + 1.0, YELLOW, vis); }
  // gold trim + parapet round the deck (open at the ramp mouth)
  const par = (a0, b0, a1, b1, gaps) => wall(a0, b0, a1, b1, GR, GR + 1.1, 0.4, K.gold, gaps);
  par(pw.x0, pw.z0, pw.x1, pw.z0); par(pw.x0, pw.z0, pw.x0, pw.z1); par(pw.x1, pw.z0, pw.x1, pw.z1);
  par(pw.x0, pw.z1, pw.x1, pw.z1, [{ c: RAMP.x, w: RAMP.w, h: 2 }]);
  // portal: an obviously open mouth: hazard-striped jambs, green edge lights, raised barrier arms and an OPEN sign
  box(PORTAL.x, pw.z1 + 0.25, PORTAL.w + 1, 0.3, Y + PORTAL.h, GR, K.gold, vis);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) box(PORTAL.x + s * (PORTAL.w / 2 + 0.25), pw.z1 + 0.35, 0.5, 0.5, Y + (i * PORTAL.h) / 6, Y + ((i + 1) * PORTAL.h) / 6, i % 2 ? 0x2a2a30 : YELLOW, vis);
    G.box(...pos(PORTAL.x + s * (PORTAL.w / 2 - 0.05), pw.z1 + 0.45, Y + PORTAL.h / 2), 0.1, PORTAL.h, 0.1, 0x3dff7a, ROT);
    box(PORTAL.x + s * (PORTAL.w / 2 - 0.5), pw.z1 + 0.7, 0.25, 0.25, Y, Y + 1.0, PAINT, vis);
    for (let i = 0; i < 6; i++) box(PORTAL.x + s * (PORTAL.w / 2 - 0.5), pw.z1 + 0.7, 0.12, 0.12, Y + 1 + i * 0.35, Y + 1.35 + i * 0.35, i % 2 ? PAINT : 0xc22a2a, vis);
  }
  sign('CAR PARK  -  OPEN', 110, 12, 1.4, PORTAL.x, pw.z1 + 0.45, Y + PORTAL.h + 0.75, 0, { bg: '#07140c', fg: '#3dff7a', border: '#3dff7a' });
  lamp(PORTAL.x, Y + 2.5, pw.z1 - 3, 0xfff4dd, 80, 16, { day: true, prio: 1.3 });
  // car park lighting: cold ceiling panels (near-only mesh) + a few pooled lamps
  for (let x = -70; x <= 70; x += 14) for (let z = -62; z <= 66; z += 12) { const p = at(x, z); IN.G.box(p.x, GR - 0.65, p.z, 2.4, 0.08, 0.5, 0xe8f0ff, ROT); }
  for (const [x, z] of [[-50, -40], [-20, -40], [10, -40], [40, -30], [46, 10], [46, 50], [-50, 0], [10, 20]]) lamp(x, GR - 1.2, z, 0xdde8ff, 70, 20, { day: true, prio: 1.2 });
  // paint: bay lines, bay numbers, lane arrows; hanging signs
  const paint = (lx, lz, w, d, color = PAINT, rl = 0) => { const p = at(lx, lz); IN.B.box(p.x, Y + 0.06, p.z, w, 0.01, d, color, ROT + rl); };
  for (const r of ROWS_OF(PARKING)) for (let k = 0; k <= 20; k++) paint(-70 + 2.7 * k, r.z, 0.1, 5.0);
  PARKING.lotSlots.forEach((slot, i) => {                                           // bay numbers at the aisle end, upright seen from the aisle
    const s = PARKING.aisles.some((a) => a.z > slot.z && a.z - slot.z < 7) ? 1 : -1;
    [...String(i + 1).padStart(2, '0')].forEach((ch, n) => [...DIGITS[ch]].forEach((on, q) => { if (on === '1') paint(slot.x + s * ((n - 0.5) * 0.55 + ((q % 3) - 1) * 0.13), slot.z + s * (2.15 + (Math.floor(q / 3) - 2) * 0.13), 0.12, 0.12, YELLOW); }));
  });
  const arrow = (lx, lz, h) => {                                                    // floor arrow pointing along local heading h
    const ux = Math.sin(h), uz = Math.cos(h);
    paint(lx, lz, 0.25, 2.2, PAINT, h);
    for (const k of [-1, 1]) paint(lx + ux * 0.7 + k * uz * 0.35, lz + uz * 0.7 - k * ux * 0.35, 0.25, 1.1, PAINT, h - (k * Math.PI) / 4);
  };
  for (let z = PARKING.lane.z0 - 8; z > PARKING.lane.z1 + 6; z -= 14) arrow(PARKING.lane.x - 2.5, z, Math.PI);
  for (const a of PARKING.aisles) for (let x = a.x1 - 6; x > a.x0 + 6; x -= 14) arrow(x, a.z, -Math.PI / 2);
  PARKING.aisles.forEach((a, i) => sign(`<  BAYS  AISLE ${'AB'[i]}`, 110, 5, 0.7, PARKING.lane.x - 5, a.z + 3.4, Y + 2.5, 0, { bg: '#10242e', fg: '#e0a526', border: '#e0a526' }));
  sign('EXIT', 170, 3, 0.7, PORTAL.x, 58, Y + 2.5, Math.PI, { bg: '#07140c', fg: '#3dff7a', border: '#3dff7a' });
  const sp = STAIRS.find((s) => s.id === 'stair-P'); sign('STAIRS UP TO CASINO', 90, 4.2, 0.55, sp.x, sp.zb - 0.3, Y + 2.65, Math.PI);

  // ================================================================ RAMP (open, 16 m wide, climbs from ground to the deck; grade 7.4 %)
  {
    const dy = GR - Y, h = (s) => Y + rampRise(s, RAMP.length, dy), zs = (s) => RAMP.zBottom - s;
    for (let i = 0; i < RAMP.length / 3; i++) {
      const s0 = i * 3, s1 = Math.min(RAMP.length, s0 + 3), p = at(RAMP.x, zs((s0 + s1) / 2));
      col.addDeck({ x: p.x, z: p.z, ux: 1, uz: 0, hl: (s1 - s0) / 2, hw: RAMP.w / 2, hA: h(s0), hB: h(s1) });
      wedge(RAMP.x, RAMP.w, zs(s0), zs(s1), h(s0) + 0.02, h(s1) + 0.02, Y - 0.3, Y - 0.3, K.asphalt);               // one smooth surface on the collider's own chords
      const line = (dx, color, b = s1) => wedge(RAMP.x + dx, 0.18, zs(s0), zs(b), h(s0) + 0.04, h(b) + 0.04, h(s0), h(b), color);
      line(0, YELLOW, s0 + 1.8);
      for (const s of [-1, 1]) {                                                    // edge lines + sloped kerb walls
        line(s * (RAMP.w / 2 - 0.35), PAINT);
        const x = RAMP.x + s * (RAMP.w / 2 + 0.3);
        wedge(x, 0.6, zs(s0), zs(s1), h(s0) + 0.85, h(s1) + 0.85, Y - 0.3, Y - 0.3, PARK_WALL);
        wedge(x, 0.68, zs(s0), zs(s1), h(s0) + 1, h(s1) + 1, h(s0) + 0.85, h(s1) + 0.85, K.gold);
      }
    }
    for (const s of [-1, 1]) {
      for (let i = 0; i < RAMP.length / 6; i++) {                                   // kerb colliders (1 m above the road)
        const m = i * 6 + 3, p = at(RAMP.x + s * (RAMP.w / 2 + 0.3), zs(m));
        col.addBox(p.x, p.z, 0.3, 3, -ROT, Y - 0.3, h(Math.min(RAMP.length, m + 3)) + 1);
      }
      box(RAMP.x + s * (RAMP.w / 2 + 0.3), RAMP.zBottom - 3, 0.35, 0.35, Y, Y + 6.4, K.gold, vis);
    }
    box(RAMP.x, RAMP.zBottom - 3, RAMP.w + 0.9, 0.3, Y + 5.2, Y + 6.4, K.gold, vis);                              // gantry over the foot of the ramp
    sign('CASINO ENTRANCE', 100, 12, 1.1, RAMP.x, RAMP.zBottom - 2.8, Y + 5.8);
  }

  // ================================================================ GROUND FLOOR + FIRST FLOOR SHELL
  const B0 = BUILDING, TH = 0.6;
  const outer = (y0, y1, withDoors) => {
    wall(B0.x0, B0.z1, B0.x1, B0.z1, y0, y1, TH, K.black, withDoors ? gapsAt(28, 'z', 'ground') : []);                  // front
    wall(B0.x0, B0.z0, B0.x1, B0.z0, y0, y1, TH, K.black);                                                              // back
    wall(B0.x0, B0.z0, B0.x0, B0.z1, y0, y1, TH, K.black, withDoors ? gapsAt(-70, 'x', 'ground') : []);               // west
    wall(B0.x1, B0.z0, B0.x1, B0.z1, y0, y1, TH, K.black, withDoors ? gapsAt(70, 'x', 'ground') : []);                // east
  };
  outer(GR, F1, true);
  slab(B0.x0, B0.x1, B0.z0, B0.z1, F1, 0.5, CEIL, holesOf('first'));                                                // first floor
  outer(F1, PT, false);
  slab(B0.x0, B0.x1, B0.z0, B0.z1, RF, 0.5, K.charcoal);                                                            // roof
  // carpets and ceilings (visual only)
  const sheet = (y, t, color, holes) => slab(B0.x0 + 0.3, B0.x1 - 0.3, B0.z0 + 0.3, B0.z1 - 0.3, y, t, color, holes, vis);
  sheet(GR + 0.03, 0.03, CARPET, holesOf('ground')); sheet(F1 + 0.03, 0.03, CARPET, holesOf('first'));
  sheet(F1 - 0.5, 0.02, CEIL, holesOf('first')); sheet(RF - 0.5, 0.02, CEIL, []);
  /** warm dressing on a wall: cream dado, gold rail and gold crown (visual) */
  const trim = (a0, b0, a1, b1, y0, y1, t, gaps) => {
    wall(a0, b0, a1, b1, y0, y0 + 1.1, t + 0.04, CREAM, gaps, vis); wall(a0, b0, a1, b1, y0 + 1.1, y0 + 1.2, t + 0.08, K.gold, gaps, vis);
    wall(a0, b0, a1, b1, y1 - 0.35, y1 - 0.2, t + 0.08, K.gold, gaps.filter((q) => q.h > y1 - 0.35 - y0), vis);
  };
  // red lining on the inside face of the outer walls (the outside stays black)
  for (const [y0, y1, doors] of [[GR, F1 - 0.5, true], [F1, RF - 0.5, false]]) {
    const [x0, x1, z0, z1] = [B0.x0 + 0.32, B0.x1 - 0.32, B0.z0 + 0.32, B0.z1 - 0.32], dg = (c, axis) => (doors ? gapsAt(c, axis, 'ground') : []);
    for (const [a0, b0, a1, b1, gaps] of [[x0, z1, x1, z1, dg(28, 'z')], [x0, z0, x1, z0, []], [x0, z0, x0, z1, dg(-70, 'x')], [x1, z0, x1, z1, dg(70, 'x')]]) { wall(a0, b0, a1, b1, y0, y1, 0.04, RED, gaps, vis); trim(a0, b0, a1, b1, y0, y1, 0.04, gaps); }
  }
  // interior partitions
  const P = 0.4, g = (coord, axis) => gapsAt(coord, axis, 'ground'), f = (coord, axis) => gapsAt(coord, axis, 'first');
  const room = (a0, b0, a1, b1, y0, y1, gaps) => { wall(a0, b0, a1, b1, y0, y1, P, RED, gaps); trim(a0, b0, a1, b1, y0, y1, P, gaps); };
  room(-22, 8, 22, 8, GR, F1 - 0.5, g(8, 'z').filter((d) => Math.abs(d.c) < 20));                                     // lobby / gaming
  room(-70, 8, -22, 8, GR, F1 - 0.5, [{ c: CASHIER_C, w: 12, h: 2.4 }]);                                              // cashier counter wall (the window is the gap; the counter fills its lower part)
  room(22, 8, 70, 8, GR, F1 - 0.5, g(8, 'z').filter((d) => d.c > 22));                                                // restaurant / gaming
  room(-22, 8, -22, 28, GR, F1 - 0.5, g(-22, 'x'));                                                                   // lobby / cashier
  room(22, 8, 22, 28, GR, F1 - 0.5, g(22, 'x'));                                                                      // lobby / restaurant
  box(CASHIER_C, 8.2, 12, 0.6, GR, GR + 1.1, K.gold);                                                                 // the cashier counter in the window
  sign('CASHIER', 170, 6, 1.2, CASHIER_C, 7.7, GR + 3.2, Math.PI);                                                    // faces the gaming floor
  room(20, -62, 20, 28, F1, RF - 0.5, f(20, 'x'));                                                                    // nightclub / right wing
  room(20, -22, 70, -22, F1, RF - 0.5, f(-22, 'z'));                                                                  // lounge / high-limit
  // door frames on the facade
  for (const d of DOORS.filter((q) => /^(front|exit)|^restaurant$/.test(q.id))) {
    const front = d.face === 0, hw = d.w / 2 + 0.15;
    for (const s of [-1, 1]) front ? box(d.x + s * hw, d.z + 0.1, 0.3, 0.8, GR, GR + d.h, K.gold, { solid: false }) : box(d.x + Math.sign(d.x) * 0.1, d.z + s * hw, 0.8, 0.3, GR, GR + d.h, K.gold, { solid: false });
    front ? box(d.x, d.z + 0.1, d.w + 0.6, 0.8, GR + d.h, GR + d.h + 0.3, K.gold, { solid: false }) : null;
  }
  // columns (ground + first floor), with a gold collar
  for (const c of COLUMNS) for (const [y0, y1] of [[GR, F1 - 0.5], [F1, RF - 0.5]]) {
    box(c.x, c.z, COLUMN_R * 2, COLUMN_R * 2, y0, y1, CREAM);
    for (const [a, b] of [[y0, y0 + 0.4], [y1 - 0.45, y1 - 0.2]]) box(c.x, c.z, COLUMN_R * 2.4, COLUMN_R * 2.4, a, b, K.gold, vis);
  }
  // stairs
  for (const st of STAIRS) {
    const base = FLOOR[st.from], top = FLOOR[st.to], n = Math.round((top - base) / RISE), rs = (top - base) / n, tread = Math.abs(st.zt - st.zb) / n;
    for (let i = 1; i <= n; i++) box(st.x, st.zb + st.dir * tread * (i - 0.5), st.w, tread, base, base + rs * i, i % 2 ? K.marble : K.gold);
  }
  // stairwell railings: both sides and the far end of every opening; the end where the stair arrives stays open
  for (const h of HOLES) {
    const st = STAIRS.find((s) => FLOOR[h.level] === Math.max(FLOOR[s.from], FLOOR[s.to]) && s.x > h.x0 && s.x < h.x1);
    const y = FLOOR[h.level], len = h.z1 - h.z0 + 0.16, zm = (h.z0 + h.z1) / 2 - st.dir * 0.08;
    const rail = (lx, lz, w, d) => {
      const p = at(lx, lz), along = w > d, L = Math.max(w, d), n = Math.round(L / 0.4);
      col.addBox(p.x, p.z, w / 2, d / 2, -ROT, y, y + RAIL_H);
      box(lx, lz, w + 0.06, d + 0.06, y + RAIL_H - 0.08, y + RAIL_H, K.gold, vis);
      box(lx, lz, w, d, y, y + 0.18, RED, vis);
      for (let i = 0; i <= n; i++) { const u = (L * i) / n - L / 2; box(lx + (along ? u : 0), lz + (along ? 0 : u), 0.06, 0.06, y, y + RAIL_H, K.gold, vis); }
    };
    rail(h.x0 - 0.08, zm, 0.1, len); rail(h.x1 + 0.08, zm, 0.1, len); rail((h.x0 + h.x1) / 2, st.dir < 0 ? h.z1 + 0.08 : h.z0 - 0.08, h.x1 - h.x0 + 0.26, 0.1);
  }
  // ceiling light panels (near-only mesh) + pooled lamps for the two floors
  for (const [y, z0, z1] of [[F1 - 0.55, -58, 24], [RF - 0.55, -58, 24]]) for (let x = -62; x <= 62; x += 12) for (let z = z0; z <= z1; z += 12) { const p = at(x, z); IN.G.box(p.x, y, p.z, 3, 0.1, 1.2, K.warm, ROT); }
  for (const [x, z] of [[-45, -45], [-15, -45], [15, -45], [45, -30], [-45, -15], [-15, -15], [15, -15], [45, -10], [0, 18], [-45, 18], [45, 18]]) lamp(x, F1 - 1.4, z, K.warm, 85, 17, { day: true, prio: 1.1 });
  for (const [x, z] of [[-45, -40], [-15, -40], [-30, 0], [40, -40], [45, 10], [-10, -5]]) lamp(x, RF - 1.4, z, 0xff4fc0, 70, 16, { day: true, prio: 1.2 });
  lamp(LIFT.x, F1 - 1.4, LIFT.z, K.warm, 40, 8, { day: true });

  // ================================================================ FACADE: windows, neon, sign
  {
    const winRow = (axis, fixed, y0, y1, along, skip) => {
      for (const a of along) {
        if (skip.some((d) => Math.abs(d - a) < 4.6)) continue;
        axis === 'z' ? box(a, fixed, 4.6, 0.12, y0, y1, 0xffd890, { solid: false, mat: S }) : box(fixed, a, 0.12, 4.6, y0, y1, 0xffd890, { solid: false, mat: S });
      }
    };
    const fx = [], fz = [];
    for (let x = -66; x <= 66; x += 8) fx.push(x);
    for (let z = -58; z <= 24; z += 8) fz.push(z);
    const doorX = DOORS.filter((d) => d.z === 28 && d.level === 'ground').map((d) => d.x);
    winRow('z', B0.z1 + 0.33, GR + 1.0, GR + 5.2, fx, doorX); winRow('z', B0.z1 + 0.33, F1 + 1.0, F1 + 5.4, fx, []);
    winRow('z', B0.z0 - 0.33, F1 + 1.0, F1 + 5.4, fx, []);
    winRow('x', B0.x0 - 0.33, F1 + 1.0, F1 + 5.4, fz, []); winRow('x', B0.x1 + 0.33, F1 + 1.0, F1 + 5.4, fz, []);
    winRow('x', B0.x0 - 0.33, GR + 1.0, GR + 5.2, fz, [-30]); winRow('x', B0.x1 + 0.33, GR + 1.0, GR + 5.2, fz, [-30]);
    // neon bands (magenta between the floors, cyan under the parapet) and a gold cornice
    const zc = (B0.z0 + B0.z1) / 2, depth = B0.z1 - B0.z0;
    for (const [y, c] of [[F1 + 0.15, K.neonMagenta], [RF + 0.5, K.neonCyan]]) {
      G.box(...pos(0, B0.z1 + 0.34, y), 140.2, 0.25, 0.1, c, ROT); G.box(...pos(0, B0.z0 - 0.34, y), 140.2, 0.25, 0.1, c, ROT);
      G.box(...pos(B0.x0 - 0.34, zc, y), 0.1, 0.25, depth + 0.2, c, ROT); G.box(...pos(B0.x1 + 0.34, zc, y), 0.1, 0.25, depth + 0.2, c, ROT);
    }
    box(0, B0.z1, 141, 1.0, PT, PT + 0.35, K.gold, { solid: false }); box(0, B0.z0, 141, 1.0, PT, PT + 0.35, K.gold, { solid: false });
    box(B0.x0, zc, 1.0, depth + 1, PT, PT + 0.35, K.gold, { solid: false }); box(B0.x1, zc, 1.0, depth + 1, PT, PT + 0.35, K.gold, { solid: false });
    // the big sign (first floor, centred on the front) + a gold frame + two spot lamps
    const sg = signMesh([{ text: CASINO.name, size: 150 }, { text: 'SLOTS  *  TABLES  *  NIGHTCLUB', size: 64, color: '#ff2fb0' }], 44, 8, { w: 2048, h: 372, bg: K.signBg, fg: K.signFg, border: K.signBorder });
    const sp = at(0, B0.z1 + 0.55); sg.position.set(sp.x, F1 + 3.2, sp.z); sg.rotation.y = ROT; scene.add(sg);
    box(0, B0.z1 + 0.3, 45, 0.3, F1 + -0.8, F1 + 7.2, K.gold, { solid: false });
    for (const x of [-18, 18]) lamp(x, F1 + 1.4, B0.z1 + 3, 0xfff1d0, 120, 24, { prio: 1.9, size: 2 });
  }

  /** a stone planter bed with a hedge and flowers (solid) */
  function planter(lx, lz, w) {
    box(lx, lz, w, 1.2, GR, GR + 0.5, 0x5a4a3e); box(lx, lz, w + 0.12, 1.32, GR + 0.5, GR + 0.56, K.gold, vis);
    const n = Math.round(w / 0.9);
    for (let i = 0; i < n; i++) { const p = at(lx - w / 2 + (i + 0.5) * (w / n), lz); B.sph(p.x, GR + 0.8, p.z, 0.42, i % 2 ? HEDGE : 0x4a9a3a, 1, 0.85, 1, 0); B.sph(p.x + 0.2, GR + 1.12, p.z + 0.15, 0.1, i % 3 ? 0xff5aa8 : 0xffd23f, 1, 1, 1, 0); }
  }

  // ================================================================ FORECOURT: porte-cochere, fountain, painted slots, landscaping
  {
    const C = CANOPY;
    box(C.x, C.z, C.w, C.d, GR + C.h, GR + C.h + 0.5, K.charcoal, { solid: false });
    box(C.x, C.z, C.w + 0.4, C.d + 0.4, GR + C.h + 0.5, GR + C.h + 0.8, K.gold, { solid: false });
    G.box(...pos(C.x, C.z, GR + C.h - 0.05), C.w - 2, 0.08, C.d - 2, K.neonMagenta, ROT);
    for (const [x, z] of C.columns) { const p = at(x, z); B.cyl(p.x, GR + C.h / 2, p.z, 0.45, 0.45, C.h, K.gold, 10); col.addCircle(p.x, p.z, 0.5, GR, GR + C.h); }
    for (const x of [-18, 0, 18]) lamp(x, GR + C.h - 0.8, C.z, K.warm, 110, 22, { prio: 1.4, size: 2.2 });
    const Fo = FOUNTAIN, fp = at(Fo.x, Fo.z);
    col.addCircle(fp.x, fp.z, Fo.r + 0.2, GR, GR + 0.8);
    B.geo(new THREE.CylinderGeometry(Fo.r, Fo.r + 0.2, 0.7, 24, 1, true), fp.x, GR + 0.35, fp.z, K.marble);         // an open basin with a rim, so the water shows
    B.geo(new THREE.TorusGeometry(Fo.r - 0.15, 0.18, 6, 32), fp.x, GR + 0.7, fp.z, K.marble, 0, Math.PI / 2);
    G.cyl(fp.x, GR + 0.55, fp.z, Fo.r - 0.1, Fo.r - 0.1, 0.06, 0x2fb8e6, 24);
    for (let i = 0; i < 8; i++) for (let k = 1; k <= 6; k++) { const a = (i / 8) * Math.PI * 2, t = k / 7, r = 3.6 - 2.6 * t; G.sph(fp.x + Math.cos(a) * r, GR + 0.6 + 2.2 * Math.sin(t * 2.2), fp.z + Math.sin(a) * r, 0.09, 0xcdf4ff, 1, 1, 1, 0); }   // jets
    B.cyl(fp.x, GR + 1.6, fp.z, 0.35, 0.5, 2.2, K.gold, 10); G.sph(fp.x, GR + 3.0, fp.z, 0.5, K.neonCyan, 1, 1.4, 1, 1);
    lamp(Fo.x, GR + 2.4, Fo.z, K.neonCyan, 70, 14, { size: 2.5 });
    for (const s of PARKING.forecourtSlots) for (const dx of [-1.5, 1.5]) box(s.x + dx, s.z, 0.1, 5, GR, GR + 0.03, 0xf2f2ee, { solid: false });
    for (let x = -72; x <= 72; x += 16) if (Math.abs(x - RAMP.x) > 12) { const p = at(x, 69.2); B.cyl(p.x, GR + 3, p.z, 0.15, 0.2, 6, 0x5a4a30, 6); B.sph(p.x, GR + 6.2, p.z, 1.8, 0x2f7a45, 1.3, 0.55, 1.3, 1); col.addCircle(p.x, p.z, 0.3, GR, GR + 3); }   // palms
    for (const [x, z, w] of [[-30, 29.2, 5], [-6, 29.2, 5], [6, 29.2, 5], [30, 29.2, 5], [-66, 36, 8], [-66, 66, 8], [-30, 37, 4], [30, 52, 6], [30, 66, 8], [68, 36, 8], [68, 66, 8], [50, 40, 10], [50, 62, 10]]) planter(x, z, w);   // planted beds, outside
    for (let x = -72; x <= 72; x += 8) box(x, (B0.z1 + PODIUM.z1) / 2, 0.08, PODIUM.z1 - B0.z1 - 1, GR, GR + 0.012, JOINT, vis);   // paving joints
    for (let z = B0.z1 + 6; z < PODIUM.z1 - 2; z += 8) box(0, z, PODIUM.x1 - PODIUM.x0 - 1, 0.08, GR, GR + 0.014, JOINT, vis);
    box(0, (B0.z1 + C.z) / 2, 4, C.z - B0.z1, GR, GR + 0.025, K.red, vis);                                              // red carpet from the drop-off to the middle door
    for (const s of [-1, 1]) box(s * 2.05, (B0.z1 + C.z) / 2, 0.12, C.z - B0.z1, GR, GR + 0.03, K.gold, vis);
    const vd = VALET.dropOff; lamp(vd.x, GR + 3, vd.z + 3, K.warm, 60, 12, { prio: 1.5 });
  }
  // the car park sign on the apron (a post with a lit board)
  {
    const sgn = signMesh([{ text: 'P  PARKING', size: 130 }, { text: 'ENTRANCE', size: 56, color: '#ffffff' }], 6, 1.8, { w: 1024, h: 307, bg: '#10242e', fg: '#e0a526', border: '#e0a526' });
    const sp = at(PORTAL.x + 13, 96); sgn.position.set(sp.x, Y + 3.6, sp.z); sgn.rotation.y = ROT; scene.add(sgn);
    B.box(sp.x, Y + 1.6, sp.z, 0.25, 3.2, 0.25, K.gold, ROT); col.addCircle(sp.x, sp.z, 0.2, Y, Y + 3.2);
    lamp(PORTAL.x + 13, Y + 4.8, 94, 0xfff1d0, 60, 12, { prio: 1.7, size: 1.5 });
    lamp(RAMP.x, Y + 4, RAMP.zBottom - 14, K.warm, 70, 16, { prio: 1.6, size: 1.5 });
  }
  function pos(lx, lz, y) { const p = at(lx, lz); return [p.x, y, p.z]; }
}

const CASHIER_C = -46;
const ROWS_OF = (P) => [...new Map(P.lotSlots.map((s) => [s.z, { z: s.z }])).values()];
