import { LAND_Y } from '../config.js';
import { addSeat } from './seats.js';
import { signMesh } from './textures.js';
import { hallFront, litPane } from './siteLights.js';
import { MOODS, roomLamps, roomLamp, exitSign, deskLamp, screenSpill, counterGlow } from './interiorLights.js';

/**
 * ATS MINING: a three-storey mining company on the city block x 75..105, z 153..183 (east of AORVIS). Every interior dimension is real geometry.
 *
 *  ground floor - "basement operations": reception (z155.6..160) and the operations room (x77.6..94.8, z160..180.2): six desks, the plan table
 *  first floor  - the mine operations floor: workstations, the scale model of the pit, the control console under the big wall displays
 *  top floor    - CAT's office: the executive desk, visitor chairs, the conference table, and Harshit's desk by the door
 *  the stair hall (x94.8..102.4) holds two flights side by side: A (x95.2..98.4) climbs ground -> first floor going north, lands at the north
 *  landing; B (x98.8..102.0) climbs first -> top floor going south and lands at the south landing.
 * z grows away from the street (the main door is in the south wall, z = 155.6).
 */
const Y = LAND_Y;
const F1 = 4.8, F2 = 9.6, ROOF = 14.4, TOP = ROOF + 1.0, SLAB = 0.3;
const X0 = 77.6, X1 = 102.4, Z0 = 155.6, Z1 = 180.2, XO = 94.8;                 // outer box; the stair hall starts at XO
const AISLE = 86.4, XL = 81.4, XR = 91.4;                                         // the central aisle and the two columns of desks
const FL = [Y, Y + F1, Y + F2];

/** a desk: table centre (x, z); `dir` -1: the person sits north of the table facing south (faces the visitor), +1: south of it facing north */
const mk = (id, level, x, z, label, dir = -1, w = 2.2) => ({ id, level, x, z, w, label, dir, y: FL[level], stand: { x, z: dir < 0 ? z - 1.5 : z + 1.5 }, seat: { x, z: z - dir * 0.95 }, face: dir < 0 ? Math.PI : 0 });

export const ATS = {
  x0: X0, x1: X1, z0: Z0, z1: Z1, cx: (X0 + X1) / 2, cz: (Z0 + Z1) / 2, Y, F1, F2, ROOF, TOP, XO, aisle: AISLE, floors: FL,
  block: { cx: 90, cz: 168 },
  door: { x: 89, z: Z0, w: 3.8, h: 3.4 },
  street: { x: 89, z: 150.4 }, front: { x: 89, z: 154.2 }, entry: { x: 89, z: 158.2 },
  officeDoor: { x: AISLE, z: 160, w: 3.0 },
  desks: [
    mk('geo', 0, XL, 164.6, 'GEOLOGIST'), mk('eng', 0, XR, 164.6, 'MINING ENGINEER'), mk('disp', 0, XL, 169.4, 'DISPATCH'), mk('acct', 0, XR, 169.4, 'ACCOUNTS'), mk('hot1', 0, XL, 174.2, 'SURVEY DESK'), mk('hot2', 0, XR, 174.2, 'SAFETY DESK'),
    mk('plan', 1, XL, 164.6, 'MINE PLANNING'), mk('geot', 1, XR, 164.6, 'GEOTECHNICAL'), mk('ops', 1, XL, 169.4, 'OPERATIONS MANAGER'), mk('prod', 1, XR, 169.4, 'PRODUCTION'),
    mk('con1', 1, 84.4, 178.4, 'CONTROL 1', 1), mk('con2', 1, 88.4, 178.4, 'CONTROL 2', 1),
    mk('harshit', 2, 90.6, 161.6, 'ASSISTANT TO CAT', -1, 2.8),
  ],
  reception: { x: 82.2, z: 158.2, w: 5.5, stand: { x: 82.2, z: 159.3 }, level: 0 },
  cat: { desk: { x: AISLE, z: 176.2, w: 4.2 }, seat: { x: AISLE, z: 177.5 }, stand: { x: AISLE, z: 174.3 }, y: FL[2] },
  harshitWait: { x: 89.9, z: 175.0 },
  planTable: { x: AISLE, z: 178.0, hx: 1.6, hz: 0.8 },
  model: { x: AISLE, z: 172.0, hx: 1.6, hz: 1.2 },
  stairs: { A: { x: 96.8, z0: 158.6, z1: 176.2, hw: 1.6 }, B: { x: 100.4, z0: 176.2, z1: 159.0, hw: 1.6 } },
  landing: { north: { x0: XO, x1: X1, z0: 176.2, z1: Z1 }, south: { x0: XO, x1: X1, z0: Z0, z1: 159.0 } },
  doors: { f1: { x: XO, z: 178.2, w: 2.8 }, f2: { x: XO, z: 157.4, w: 2.6 } },
  /** the way a person walks between floors: from the ground lobby up flight A, across the north landing, through the first-floor door ... */
  route: {
    up0: [[96.8, 157.4], [96.8, 176.6], [96.8, 178.2]],
    f1door: [[XO - 1.6, 178.2]],
  },
  levelAt: (y) => (y < Y + F1 - 1.2 ? 0 : y < Y + F2 - 1.2 ? 1 : 2),
  floorY: (l) => FL[l],
  inside: (x, z, pad = 0) => x > X0 + pad && x < X1 - pad && z > Z0 + pad && z < Z1 - pad,
  /** wall screens the game paints: [x, y, z, w, h, yaw, kind] */
  screens: [
    [83.2, Y + 3.2, Z1 - 0.12, 2.6, 1.4, Math.PI, 'prod'], [86.4, Y + 3.2, Z1 - 0.12, 2.6, 1.4, Math.PI, 'fleet'], [89.6, Y + 3.2, Z1 - 0.12, 2.6, 1.4, Math.PI, 'safe'],
    [82.6, Y + F1 + 3.0, Z1 - 0.12, 4.4, 2.0, Math.PI, 'pit'], [88.2, Y + F1 + 3.0, Z1 - 0.12, 4.4, 2.0, Math.PI, 'fleet'],
    [X0 + 0.12, Y + F1 + 2.6, 170, 5.4, 2.6, Math.PI / 2, 'geo'], [X0 + 0.12, Y + 2.5, 168, 5.0, 2.4, Math.PI / 2, 'geo'],
    [AISLE, Y + F2 + 3.5, Z1 - 0.12, 5.2, 1.7, Math.PI, 'minemap'],
  ],
  roomOf(x, z, y = 0) {
    if (x < X0 || x > X1 || z < Z0 || z > Z1) return null;
    const l = this.levelAt(y);
    if (x >= XO) return 'stairs';
    return l === 0 ? (z < 160 ? 'lobby' : 'basement') : l === 1 ? 'operations' : 'executive';
  },
};

export function buildAts(ctx) {
  const { col, scene } = ctx, B = ctx.b.city, G = ctx.glow, A = ATS;
  const WALL = 0xd6dadd, CONC = 0x4b5058, DARK = 0x1c2128, STEEL = 0x8b95a0, ORANGE = 0xff7a1a, GRAPH = 0x2f3640, TRIM = 0x252b33, WOOD = 0x6b4a2b, GOLD = 0xd4af37, GLASS = 0x2b6f88;
  const wall = (x0, z0, x1, z1, y0 = 0, y1 = F1 - SLAB, t = 0.3, color = WALL) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.max(t, x1 - x0), d = Math.max(t, z1 - z0); B.box(cx, Y + (y0 + y1) / 2, cz, w, y1 - y0, d, color); col.addBox(cx, cz, w / 2, d / 2, 0, Y + y0 - 0.1, Y + y1); };
  const hwall = (xa, xb, z, gaps, y0, y1, t = 0.3, lintel = 3.0, color = WALL) => { let x = xa; for (const [c, w] of gaps) { if (c - w / 2 > x) wall(x, z - t / 2, c - w / 2, z + t / 2, y0, y1, t, color); wall(c - w / 2, z - t / 2, c + w / 2, z + t / 2, y0 + lintel, y1, t, color); x = c + w / 2; } if (xb > x) wall(x, z - t / 2, xb, z + t / 2, y0, y1, t, color); };
  const vwall = (x, za, zb, gaps, y0, y1, t = 0.3, lintel = 3.0, color = WALL) => { let z = za; for (const [c, w] of gaps) { if (c - w / 2 > z) wall(x - t / 2, z, x + t / 2, c - w / 2, y0, y1, t, color); wall(x - t / 2, c - w / 2, x + t / 2, c + w / 2, y0 + lintel, y1, t, color); z = c + w / 2; } if (zb > z) wall(x - t / 2, z, x + t / 2, zb, y0, y1, t, color); };
  const W = X1 - X0, D = Z1 - Z0;
  const flat = (x0, z0, x1, z1, y) => col.addDeck({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, ux: 1, uz: 0, hl: (x1 - x0) / 2, hw: (z1 - z0) / 2, hA: y, hB: y });

  // ---- shell: charcoal walls with orange bands, glazing on every storey, the main door in the south wall
  hwall(X0, X1, Z0, [[A.door.x, A.door.w]], 0, TOP, 0.4, A.door.h, GRAPH);
  wall(X0, Z1 - 0.2, X1, Z1 + 0.2, 0, TOP, 0.4, GRAPH); wall(X0 - 0.2, Z0, X0 + 0.2, Z1, 0, TOP, 0.4, GRAPH); wall(X1 - 0.2, Z0, X1 + 0.2, Z1, 0, TOP, 0.4, GRAPH);
  for (const y of [F1 - 0.2, F2 - 0.2]) for (const [x, z, w, d] of [[A.cx, Z0 - 0.32, W + 0.9, 0.24], [A.cx, Z1 + 0.32, W + 0.9, 0.24], [X0 - 0.32, A.cz, 0.24, D + 0.5], [X1 + 0.32, A.cz, 0.24, D + 0.5]]) B.box(x, Y + y, z, w, 0.5, d, ORANGE);   // orange band round the outside, between the storeys
  col.addBox(A.cx, A.cz, (W + 0.7) / 2, (D + 0.7) / 2, 0, Y + ROOF - SLAB, Y + ROOF + 0.4);   // the roof is solid: the ceiling slab and the roof as one deep slab
  B.box(A.cx, Y + ROOF + 0.2, A.cz, W + 0.7, 0.4, D + 0.7, 0x6e7378);
  for (const [x, z, w, d] of [[A.cx, Z0 - 0.1, W + 0.8, 0.4], [A.cx, Z1 + 0.1, W + 0.8, 0.4], [X0 - 0.1, A.cz, 0.4, D + 0.6], [X1 + 0.1, A.cz, 0.4, D + 0.6]]) B.box(x, Y + ROOF + 0.8, z, w, 1.0, d, TRIM);
  for (let i = 0; i < 12; i++) { const x = X0 + 1 + i * (W - 2) / 11; B.box(x, Y + 0.45, Z0 - 0.22, 1.4, 0.9, 0.05, i % 2 ? 0xf2c230 : 0x1a1a1a); }   // hazard stripes along the plinth
  for (const [lv, hs] of [[0, 2.6], [1, 2.8], [2, 2.8]]) for (let k = 0; k < 6; k++) { if (!lv && k === 2) continue; G.box(80.2 + k * 4.2, Y + (lv ? FL[lv] - Y : 0) + hs, Z0 - 0.23, 2.8, lv ? 2.6 : 2.2, 0.05, GLASS); if (k < 5 && lv) G.box(80.2 + k * 4.2, Y + FL[lv] - Y + hs, Z1 + 0.23, 2.8, 2.6, 0.05, 0x24627a); }
  for (const x of [X0 - 0.23, X1 + 0.23]) for (let k = 0; k < 5; k++) for (const lv of [1, 2]) G.box(x, FL[lv] + 2.8, 158.5 + k * 5, 0.05, 2.6, 3.0, GLASS);
  hallFront(ctx, { x: A.door.x, z: Z0, Y, w: A.door.w, h: 3.3, signY: Y + 7.3, color: 0xffd9b0 });             // lit entrance under the canopy, a lamp on the big sign
  for (let k = 0; k < 6; k++) if (k !== 2) litPane(ctx, 80.2 + k * 4.2, Y + 2.6, Z0 - 0.27, 2.4, 1.8, 0.03);   // lit ground-floor panes
  G.box(A.cx, Y + F1 - 0.55, Z0 - 0.26, W, 0.1, 0.06, 0xffb36b); G.box(A.cx, Y + F2 - 0.55, Z0 - 0.26, W, 0.1, 0.06, 0xffb36b);
  B.box(86, Y + ROOF + 1.8, 170, 5, 2.4, 4, 0xb5b8bb); B.cyl(94, Y + ROOF + 1.8, 166, 0.15, 0.18, 3.0, STEEL, 6);
  // canopy, the big sign over the door, the rooftop board
  B.box(A.door.x, Y + 4.0, Z0 - 1.6, 7.4, 0.24, 3.2, ORANGE); for (const sx of [-1, 1]) B.box(A.door.x + sx * 3.4, Y + 2.0, Z0 - 3.0, 0.24, 4.0, 0.24, STEEL);
  const sign = signMesh([{ text: 'ATS MINING', size: 190, color: '#ffffff' }, { text: 'MINERAL EXTRACTION & EXCAVATION', size: 50, color: '#ff9a3c' }], 12, 3.2, { w: 1024, h: 273, bg: '#20262d' });
  sign.position.set(A.door.x, Y + 7.3, Z0 - 0.4); sign.rotation.y = Math.PI; scene.add(sign); B.box(A.door.x, Y + 7.3, Z0 - 0.3, 12.6, 3.5, 0.1, 0x14181d);
  { const s = signMesh([{ text: 'ATS', size: 300, color: '#ff7a1a' }, { text: 'MINING', size: 130, color: '#ffffff' }], 8, 4.4, { w: 1024, h: 563, bg: '#20262d' }); s.position.set(A.cx, Y + ROOF + 3.4, Z0 + 0.5); s.rotation.y = Math.PI; scene.add(s); B.box(A.cx, Y + ROOF + 3.4, Z0 + 0.62, 8.4, 4.8, 0.2, 0x14181d); for (const sx of [-3.6, 3.6]) B.box(A.cx + sx, Y + ROOF + 1.6, Z0 + 0.7, 0.2, 3.2, 0.2, STEEL); }

  // ---- floors and ceilings: concrete ground floor, the first-floor slab, the carpeted top floor, the roof
  B.box(A.cx, Y + 0.05, A.cz, W - 0.8, 0.02, D - 0.8, CONC); B.box(82, Y + 0.07, 157.8, 9, 0.01, 3.4, 0x8a8f96);
  B.box((X0 + XO) / 2, Y + F1 - SLAB / 2, A.cz, XO - X0, SLAB, D, 0x9aa0a6); flat(X0, Z0, XO, Z1, Y + F1);
  B.box((XO + X1) / 2, Y + F1 - SLAB / 2, 178.2, X1 - XO, SLAB, Z1 - 176.2, 0x9aa0a6); flat(XO, 176.2, X1, Z1, Y + F1);
  B.box((X0 + XO) / 2, Y + F2 - SLAB / 2, A.cz, XO - X0, SLAB, D, 0x9aa0a6); flat(X0, Z0, XO, Z1, Y + F2);
  B.box((XO + X1) / 2, Y + F2 - SLAB / 2, 157.3, X1 - XO, SLAB, 159.0 - Z0, 0x9aa0a6); flat(XO, Z0, X1, 159.0, Y + F2);
  B.box(A.cx, Y + ROOF - SLAB / 2, A.cz, W, SLAB, D, 0x6e7378);
  B.box((X0 + XO) / 2, Y + F1 + 0.04, A.cz, XO - X0 - 0.8, 0.02, D - 0.8, 0x3f5a73);              // first floor: blue-grey carpet tiles
  B.box((X0 + XO) / 2, Y + F2 + 0.04, A.cz, XO - X0 - 0.8, 0.02, D - 0.8, 0x6a1f2b);              // top floor: deep red carpet
  // the top floor also covers the stairwell over flight A (the stairs run underneath): no hole next to the south landing
  B.box(96.7, Y + F2 - SLAB / 2, (159.0 + Z1) / 2, 3.8, SLAB, Z1 - 159.0, 0x9aa0a6); flat(XO, 159.0, 98.6, Z1, Y + F2); B.box(96.7, Y + F2 + 0.04, (159.0 + Z1) / 2, 3.4, 0.02, Z1 - 159.4, 0x6a1f2b);
  wall(98.5, 175.8, 98.7, Z1 - 0.2, F2 - SLAB, F2 + 1.1, 0.2, 0x8a9096);                                          // the rail above the landing (head height up there: the walkway below stays open)
  for (const z of [162.5, 172.5]) { for (const dx of [-0.8, 0.8]) addSeat(96.7 + dx, z, Y + F2, Math.PI, 0.4); B.box(96.7, Y + F2 + 0.3, z, 2.8, 0.1, 0.7, 0x2a1a0e); B.box(96.7, Y + F2 + 0.65, z + 0.3, 2.8, 0.7, 0.1, 0x2a1a0e); B.box(96.7 - 1.2, Y + F2 + 0.15, z, 0.1, 0.3, 0.6, 0x14181d); B.box(96.7 + 1.2, Y + F2 + 0.15, z, 0.1, 0.3, 0.6, 0x14181d); }   // waiting benches
  { B.cyl(96.7, Y + F2 + 0.3, 167.5, 0.34, 0.26, 0.6, GOLD, 8); B.sph(96.7, Y + F2 + 1.05, 167.5, 0.55, 0x3d7a3f); const ws = signMesh([{ text: 'EXECUTIVE WAITING AREA', size: 90, color: '#d4af37' }], 3.0, 0.5, { w: 1024, h: 171, bg: '#14181d' }); ws.position.set(96.7, Y + F2 + 2.6, Z1 - 0.12); ws.rotation.y = Math.PI; scene.add(ws); }
  B.box((XO + X1) / 2, Y + F1 + 0.04, 178.2, X1 - XO - 0.4, 0.02, 3.6, 0x3f5a73); B.box((XO + X1) / 2, Y + F2 + 0.04, 157.3, X1 - XO - 0.4, 0.02, 2.8, 0x6a1f2b);

  // ---- the two stair flights: side by side in the stair hall, A going north (ground -> first), B going south (first -> top)
  { const sa = A.stairs.A, sb = A.stairs.B, N = 28;
    for (let k = 0; k < N; k++) { const z = sa.z0 + ((k + 0.5) / N) * (sa.z1 - sa.z0), y = ((k + 1) / N) * F1; B.box(sa.x, Y + y / 2, z, sa.hw * 2, y, (sa.z1 - sa.z0) / N, k % 2 ? 0x9aa0a7 : 0xaab0b6); }
    col.addDeck({ x: sa.x, z: (sa.z0 + sa.z1) / 2, ux: 0, uz: 1, hl: (sa.z1 - sa.z0) / 2, hw: sa.hw, hA: Y + 0.04, hB: Y + F1 });
    for (let k = 0; k < N; k++) { const z = sb.z0 + ((k + 0.5) / N) * (sb.z1 - sb.z0), y = F1 + ((k + 1) / N) * (F2 - F1); B.box(sb.x, Y + y - 0.17, z, sb.hw * 2, 0.34, Math.abs(sb.z1 - sb.z0) / N, k % 2 ? 0x9aa0a7 : 0xaab0b6); }
    B.box(sb.x, Y + F1 + (F2 - F1) / 2 - 0.55, (sb.z0 + sb.z1) / 2, sb.hw * 2, 0.5, Math.hypot(sb.z0 - sb.z1, F2 - F1) + 0.2, 0x7a8087, 0, Math.atan2(F2 - F1, sb.z0 - sb.z1), 0);   // the sloped soffit under flight B
    col.addDeck({ x: sb.x, z: (sb.z0 + sb.z1) / 2, ux: 0, uz: -1, hl: (sb.z0 - sb.z1) / 2, hw: sb.hw, hA: Y + F1, hB: Y + F2 });
    wall(98.5, 159.4, 98.7, 175.8, 0, F2 + 1.1, 0.2, 0x8a9096);                                    // the wall between the two flights
    wall(98.8, 159.8, X1 - 0.2, 160.2, 0, F2 - 0.6, 0.4, GRAPH);                                  // closes the dead space under flight B
  }
  // ---- walls between the rooms: ground-floor partition (door to the operations room), the stair-hall wall on every level (doors at the landings)
  hwall(X0, XO, 160, [[A.officeDoor.x, A.officeDoor.w]], 0, F1 - SLAB);
  vwall(XO, 160, Z1, [], 0, F1 - SLAB);
  vwall(XO, Z0, Z1, [[A.doors.f1.z, A.doors.f1.w]], F1, F2 - SLAB, 0.3, 3.0);
  vwall(XO, Z0, Z1, [[A.doors.f2.z, A.doors.f2.w]], F2, ROOF - SLAB, 0.3, 3.0);
  // ---- GROUND FLOOR: reception, then the basement operations room
  { const R = A.reception;
    B.box(R.x, Y + 0.55, R.z, R.w, 1.1, 1.1, WOOD); B.box(R.x, Y + 1.12, R.z, R.w + 0.2, 0.07, 1.3, 0x2b333b); col.addBox(R.x, R.z, R.w / 2, 0.65, 0, Y - 0.2, Y + 1.2); G.box(R.x, Y + 0.8, R.z - 0.57, 3, 0.4, 0.03, ORANGE);
    for (const x of [91.6, 93.2]) { B.box(x, Y + 0.25, 157.0, 1.1, 0.5, 0.9, 0xc2531b); B.box(x, Y + 0.65, 156.62, 1.1, 0.5, 0.2, 0xc2531b); }
    for (const [x, z] of [[78.6, 157.0], [93.4, 159.1]]) { B.cyl(x, Y + 0.35, z, 0.3, 0.22, 0.7, WOOD, 8); B.sph(x, Y + 1.1, z, 0.55, 0x3d7a3f); }
    const logo = signMesh([{ text: 'ATS MINING', size: 190, color: '#ffffff' }, { text: 'SAFETY FIRST - EVERY SHIFT', size: 56, color: '#ff9a3c' }], 7, 1.7, { w: 1024, h: 249, bg: '#20262d' }); logo.position.set(82.2, Y + 3.4, 159.78); scene.add(logo);
    for (let k = 0; k < 4; k++) { B.box(79 + k * 1.6, Y + 2.2, 155.9, 1.3, 0.9, 0.04, 0xf2f2ee); G.box(79 + k * 1.6, Y + 2.2, 155.95, 1.15, 0.78, 0.02, [0x6a5a48, 0x3a5a78, 0x8a5a2b, 0x4a6a4a][k]); }   // framed photographs of pits and haul trucks
  }
  { const lbl = signMesh([{ text: 'BASEMENT OPERATIONS', size: 120, color: '#ffffff' }], 3.6, 0.6, { w: 1024, h: 171, bg: '#16222d' }); lbl.position.set(A.officeDoor.x, Y + 3.6, 160.2); scene.add(lbl); }
  B.box(A.cx - 8, Y + F1 - 0.55, A.cz, 0.5, 0.5, 20, 0x6a7077); B.box(A.cx - 3, Y + F1 - 0.5, A.cz, 0.35, 0.35, 20, 0x2e6da4); B.box(A.cx + 3, Y + F1 - 0.5, A.cz, 0.5, 0.5, 20, 0x6a7077); // exposed ducts and a blue water pipe: it is a basement
  for (const d of A.desks.filter((q) => q.level === 0)) deskFurniture(d);
  B.box(A.planTable.x, Y + 0.78, A.planTable.z, 3.2, 0.1, 1.6, 0xd9d2c0); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(A.planTable.x + sx * 1.4, Y + 0.38, A.planTable.z + sz * 0.6, 0.12, 0.76, 0.12, 0x3b3b3b); col.addBox(A.planTable.x, A.planTable.z, 1.6, 0.8, 0, Y - 0.2, Y + 0.85);
  for (const x of [80.6, 92.2]) { B.box(x, Y + 1.0, 179.6, 2.2, 2.0, 0.6, 0x5a626b); col.addBox(x, 179.6, 1.1, 0.3, 0, Y - 0.2, Y + 2.0); }        // steel core-sample cabinets
  B.box(78.2, Y + 0.6, 176.0, 0.6, 1.2, 2.6, 0x8a6a45); col.addBox(78.2, 176.0, 0.3, 1.3, 0, Y - 0.2, Y + 1.2);                                    // rock-sample shelf
  for (let k = 0; k < 5; k++) B.box(78.3, Y + 0.3 + k * 0.28, 176.0, 0.5, 0.2, 2.4, [0xb4623f, 0x8a8f96, 0xe3b72a, 0x3a3a40, 0xc7783a][k]);
  for (const [x, z] of [[93.4, 162.2], [78.4, 161.8]]) { B.cyl(x, Y + 0.3, z, 0.3, 0.24, 0.6, WOOD, 8); B.sph(x, Y + 1.0, z, 0.5, 0x3d7a3f); }
  // ---- FIRST FLOOR: the mine operations floor
  { const y = FL[1];
    for (const d of A.desks.filter((q) => q.level === 1)) deskFurniture(d);
    const m = A.model; B.box(m.x, y + 0.8, m.z, m.hx * 2, 0.2, m.hz * 2, 0x3a2f24); col.addBox(m.x, m.z, m.hx, m.hz, 0, y - 0.2, y + 1.0);            // the scale model of the pit on its table
    for (let k = 0; k < 6; k++) B.cone(m.x - 1.0 + (k % 3) * 0.9, y + 1.1, m.z - 0.5 + Math.floor(k / 3) * 0.9, 0.5 - k * 0.03, 0.4, 0x8a7a5a, 8);
    B.cyl(m.x, y + 1.0, m.z, 0.8, 0.5, 0.18, 0x2a2018, 14); B.cyl(m.x, y + 1.12, m.z, 0.6, 0.3, 0.1, 0x1c1c20, 14);
    for (const x of [80.4, 92.4]) { B.box(x, y + 1.0, 179.7, 2.4, 2.0, 0.5, 0x5a626b); col.addBox(x, 179.7, 1.2, 0.25, 0, y - 0.2, y + 2.0); }
    B.box(78.4, y + 0.6, 162.4, 0.6, 1.2, 3.0, 0xb7bec6); col.addBox(78.4, 162.4, 0.3, 1.5, 0, y - 0.2, y + 1.2);                                  // map drawers
    for (const [x, z] of [[93.4, 161.0], [78.4, 178.4]]) { B.cyl(x, y + 0.3, z, 0.3, 0.24, 0.6, WOOD, 8); B.sph(x, y + 1.0, z, 0.5, 0x3d7a3f); }
    for (const [x, z] of [[XL, 161.2], [XR, 161.2]]) G.box(x, y + F1 - 0.45, z, 4, 0.05, 1.0, 0xf4fbff);
    const lbl = signMesh([{ text: 'MINE OPERATIONS', size: 130, color: '#ffffff' }], 3.4, 0.6, { w: 1024, h: 181, bg: '#16222d' }); lbl.position.set(XO - 0.2, y + 3.6, 164); lbl.rotation.y = -Math.PI / 2; scene.add(lbl);
  }
  // ---- TOP FLOOR: CAT's office
  { const y = FL[2], C = A.cat, hd = A.desks.find((q) => q.id === 'harshit'), WAL = 0x4a2f1b, BRASS = 0xc9a24a, LEATHER = 0x1a1411;
    // the rug under the executive desk: dark red with a gold border
    B.box(AISLE, y + 0.07, 172.4, 8.0, 0.02, 7.2, 0x5a1624); for (const [x, z, w, d] of [[AISLE, 168.9, 7.6, 0.12], [AISLE, 175.9, 7.6, 0.12], [AISLE - 3.8, 172.4, 0.12, 7.0], [AISLE + 3.8, 172.4, 0.12, 7.0]]) B.box(x, y + 0.085, z, w, 0.012, d, BRASS);
    // the executive desk: walnut, leather inlay, gold trim, a pedestal of drawers each end, the knee-hole panel with the company badge
    B.box(C.desk.x, y + 0.77, C.desk.z, C.desk.w, 0.1, 1.7, WAL); B.box(C.desk.x, y + 0.83, C.desk.z, C.desk.w - 0.8, 0.02, 1.1, LEATHER); for (const k of [-1, 1]) { B.box(C.desk.x, y + 0.83, C.desk.z + k * 0.6, C.desk.w - 0.7, 0.02, 0.025, BRASS); }
    for (const k of [-1, 1]) { const px = C.desk.x + k * (C.desk.w / 2 - 0.55); B.box(px, y + 0.38, C.desk.z, 1.0, 0.72, 1.5, 0x35210f); for (let r = 0; r < 3; r++) { B.box(px, y + 0.15 + r * 0.22, C.desk.z - 0.76, 0.9, 0.19, 0.02, 0x5a3a20); B.box(px, y + 0.15 + r * 0.22, C.desk.z - 0.78, 0.3, 0.03, 0.02, BRASS); } }
    B.box(C.desk.x, y + 0.45, C.desk.z + 0.7, C.desk.w - 2.3, 0.9, 0.05, 0x2a1a0e);
    col.addBox(C.desk.x, C.desk.z, C.desk.w / 2, 0.85, 0, y - 0.2, y + 0.9);
    for (const k of [-1, 1]) { const mx = C.desk.x + k * 0.7, ry = Math.PI + k * 0.18; B.box(mx, y + 0.9, C.desk.z + 0.1, 0.16, 0.12, 0.16, DARK); B.box(mx, y + 1.3, C.desk.z + 0.1, 1.0, 0.6, 0.05, DARK, ry); G.box(mx + Math.sin(ry) * 0.03, y + 1.3, C.desk.z + 0.1 + Math.cos(ry) * 0.03, 0.94, 0.54, 0.012, k > 0 ? 0x2a7fa8 : 0x3a9a5a, ry); }
    B.box(C.desk.x - 1.4, y + 0.86, C.desk.z - 0.2, 0.5, 0.025, 0.36, 0x9aa0a6); B.box(C.desk.x - 1.4, y + 0.97, C.desk.z - 0.04, 0.5, 0.2, 0.025, 0x20242a);         // laptop
    B.box(C.desk.x + 1.4, y + 0.88, C.desk.z - 0.3, 0.16, 0.06, 0.2, 0x14181d); B.cyl(C.desk.x + 1.0, y + 0.98, C.desk.z - 0.35, 0.05, 0.05, 0.22, BRASS, 8); B.sph(C.desk.x + 1.0, y + 1.14, C.desk.z - 0.35, 0.07, 0xb23a2e);   // phone, pen holder, desk globe-ball
    B.cyl(C.desk.x - 1.9, y + 0.86, C.desk.z + 0.1, 0.12, 0.12, 0.03, BRASS, 10); B.cyl(C.desk.x - 1.9, y + 1.02, C.desk.z + 0.1, 0.012, 0.012, 0.3, BRASS, 4); B.cone(C.desk.x - 1.9, y + 1.24, C.desk.z + 0.1, 0.18, 0.16, 0x2f7a4a, 10);   // banker's lamp
    chair(C.seat.x, C.seat.z, y, 1, true);
    for (const x of [AISLE - 1.7, AISLE + 1.7]) { addSeat(x, 172.4, y, 0, 0.5); B.box(x, y + 0.46, 172.4, 0.8, 0.14, 0.8, LEATHER); B.box(x, y + 0.9, 172.1, 0.8, 0.9, 0.12, LEATHER); for (const k of [-1, 1]) B.box(x + k * 0.42, y + 0.65, 172.4, 0.08, 0.34, 0.7, 0x120c08); for (const k of [-1, 1]) B.box(x + k * 0.3, y + 0.2, 172.4, 0.08, 0.4, 0.08, BRASS); }   // visitor chairs
    // the lounge in the west: a leather sofa against the wall, two armchairs, a glass coffee table, a floor lamp
    B.box(79.0, y + 0.3, 168.0, 1.0, 0.6, 3.2, LEATHER); B.box(78.62, y + 0.85, 168.0, 0.26, 0.9, 3.2, LEATHER); for (const k of [-1, 1]) B.box(79.0, y + 0.55, 168.0 + k * 1.7, 1.0, 0.7, 0.24, 0x120c08); for (let k = -1; k <= 1; k++) B.box(79.25, y + 0.66, 168.0 + k * 1.0, 0.7, 0.14, 0.9, 0x2a211b);
    col.addBox(79.0, 168.0, 0.55, 1.7, 0, y - 0.2, y + 0.9); for (const dz of [-0.9, 0.9]) addSeat(79.2, 168 + dz, y, Math.PI / 2, 0.5); addSeat(81.4, 164.7, y, 0, 0.5); addSeat(81.4, 171.3, y, Math.PI, 0.5);   // the sofa and two armchairs
    for (const z of [164.7, 171.3]) { B.box(81.4, y + 0.28, z, 1.0, 0.56, 0.9, LEATHER); B.box(81.4, y + 0.7, z + (z < 168 ? -0.4 : 0.4), 1.0, 0.8, 0.14, LEATHER); col.addBox(81.4, z, 0.55, 0.5, 0, y - 0.2, y + 0.8); }
    B.box(81.2, y + 0.4, 168.0, 1.1, 0.04, 1.9, 0x2a3a40); G.box(81.2, y + 0.43, 168.0, 1.0, 0.01, 1.8, 0x5a7f8a); for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.box(81.2 + sx * 0.5, y + 0.2, 168.0 + sz * 0.85, 0.06, 0.4, 0.06, BRASS); col.addBox(81.2, 168.0, 0.6, 1.0, 0, y - 0.2, y + 0.45);
    B.cyl(79.2, y + 0.04, 172.3, 0.2, 0.2, 0.06, BRASS, 10); B.cyl(79.2, y + 0.9, 172.3, 0.02, 0.02, 1.7, BRASS, 4); B.cone(79.2, y + 1.85, 172.3, 0.3, 0.3, 0xf4e6c0, 10);
    // the bookcases on the north wall, with a credenza of drinks in front of the middle ones, a trophy cabinet on the east wall
    for (let k = 0; k < 5; k++) { B.box(79.4 + k * 2.4, y + 1.4, 179.55, 2.2, 2.8, 0.5, WAL); for (let r = 0; r < 5; r++) B.box(79.4 + k * 2.4, y + 0.5 + r * 0.55, 179.32, 2.0, 0.3, 0.1, [0xb5483a, 0x3a6fb5, 0xd9bf68, 0x5f8f5f][(k + r) % 4]); B.box(79.4 + k * 2.4, y + 0.28, 179.3, 2.0, 0.04, 0.45, BRASS); }
    col.addBox(83.6, 179.55, 5.3, 0.3, 0, y - 0.2, y + 2.8);
    B.box(94.25, y + 1.0, 168.0, 0.6, 2.0, 3.0, 0x2a1a0e); G.box(94.0, y + 1.1, 168.0, 0.04, 1.7, 2.7, 0x24404a); for (let r = 0; r < 3; r++) for (let k = 0; k < 4; k++) { B.cyl(94.0, y + 0.55 + r * 0.55, 166.9 + k * 0.7, 0.1, 0.12, 0.2, [BRASS, 0xc0c4c8, BRASS, 0xb08040][k], 8); }
    col.addBox(94.25, 168.0, 0.3, 1.5, 0, y - 0.2, y + 2.0);
    // walls: wood panelling with gold bands, the framed mine map behind CAT, windows in the west wall, sconces and pendants
    B.box(78.0, y + 2.0, 168, 0.2, 4.0, 14, WAL); B.box(93.9, y + 2.0, 168, 0.2, 4.0, 14, WAL); for (const yy of [0.9, 3.6]) { B.box(78.12, y + yy, 168, 0.06, 0.06, 14, BRASS); B.box(93.78, y + yy, 168, 0.06, 0.06, 14, BRASS); }
    B.box(AISLE, y + 3.5, 180.0, 5.6, 1.9, 0.1, 0x14181d);
    for (const z of [163.2, 172.8]) { B.box(78.2, y + 2.4, z, 0.08, 1.9, 2.6, 0x14181d); G.box(78.25, y + 2.4, z, 0.03, 1.7, 2.4, 0x6aa6c8); B.box(78.22, y + 2.4, z, 0.04, 0.05, 2.6, BRASS); B.box(78.22, y + 2.4, z, 0.04, 1.9, 0.05, BRASS); }
    for (const [x, z] of [[78.6, 177.6], [93.2, 178.6], [93.2, 174]]) { B.cyl(x, y + 0.3, z, 0.34, 0.26, 0.6, BRASS, 8); B.sph(x, y + 1.05, z, 0.55, 0x3d7a3f); }
    B.cyl(80.0, y + 0.55, 176.2, 0.35, 0.35, 0.18, BRASS, 14); B.sph(80.0, y + 1.0, 176.2, 0.45, 0x2b5f8f);                                                                         // a globe on its stand
    const cr = signMesh([{ text: 'ATS', size: 200, color: '#d4af37' }, { text: 'CHIEF EXECUTIVE', size: 60, color: '#ffffff' }], 3.6, 1.3, { w: 1024, h: 370, bg: '#14181d' }); cr.position.set(78.18, y + 3.0, 172.5); cr.rotation.y = Math.PI / 2; scene.add(cr);
    for (const [x, z] of [[AISLE - 3, 168], [AISLE + 3, 168], [AISLE, 165], [AISLE, 172.4]]) { G.box(x, y + F1 - 0.45, z, 2.4, 0.05, 2.4, 0xfff1d6); B.box(x, y + F1 - 0.4, z, 2.6, 0.1, 2.6, BRASS); }      // brass-framed ceiling lights
    G.box(hd.x, y + 1.2, hd.z + 0.45, 0.7, 0.4, 0.03, 0x2a7fa8);
    const nm = signMesh([{ text: 'CAT', size: 220, color: '#ffffff' }, { text: 'CHIEF EXECUTIVE OFFICER', size: 56, color: '#d4af37' }], 1.9, 0.5, { w: 1024, h: 270, bg: '#14181d', border: '#d4af37' }); nm.position.set(C.desk.x, y + 0.42, C.desk.z - 0.86); nm.rotation.y = Math.PI; scene.add(nm);
    // Harshit's reception: a deep walnut desk with a front panel and the badge, a waiting bench, a printer stand, a coat stand
    const front = signMesh([{ text: 'ASSISTANT TO CAT', size: 84, color: '#ffffff' }, { text: 'PLEASE WAIT TO BE CALLED', size: 44, color: '#d4af37' }], 2.2, 0.5, { w: 1024, h: 233, bg: '#2a1a0e', border: '#d4af37' }); front.position.set(hd.x, y + 0.95, hd.z - 0.49); front.rotation.y = Math.PI; scene.add(front);
    B.box(hd.x, y + 0.9, hd.z - 0.47, hd.w - 0.2, 0.35, 0.06, 0x2a1a0e);
    B.box(88.0, y + 0.3, 156.4, 2.6, 0.12, 0.7, LEATHER); B.box(88.0, y + 0.68, 156.1, 2.6, 0.7, 0.1, LEATHER); for (const k of [-1, 1]) B.box(88.0 + k * 1.2, y + 0.15, 156.4, 0.08, 0.3, 0.6, BRASS);
    B.box(87.2, y + 0.45, 162.6, 1.0, 0.9, 0.7, 0x3a3f46); col.addBox(87.2, 162.6, 0.5, 0.35, 0, y - 0.2, y + 0.9); B.box(87.2, y + 1.0, 162.6, 0.5, 0.18, 0.4, 0xe8e4d8); G.box(87.2, y + 0.92, 162.38, 0.2, 0.04, 0.02, 0x4fd36b);
    B.cyl(93.6, y + 0.9, 160.4, 0.03, 0.03, 1.8, 0x14181d, 5); for (let k = 0; k < 4; k++) B.box(93.6 + Math.cos(k * 1.57) * 0.15, y + 1.7, 160.4 + Math.sin(k * 1.57) * 0.15, 0.2, 0.04, 0.04, 0x14181d);
    B.box(88.0, y + 1.7, 155.9, 1.5, 0.9, 0.04, 0xf2f2ee); G.box(88.0, y + 1.7, 155.95, 1.35, 0.78, 0.02, 0x6a5a48);
  }
  // ---- door signs on the landings
  for (const [t, y, z, ry] of [['MINE OPERATIONS - FIRST FLOOR', F1 + 3.6, 178.2, Math.PI / 2], ['EXECUTIVE OFFICE - CAT', F2 + 3.6, 157.4, Math.PI / 2]]) { const s = signMesh([{ text: t, size: 80, color: '#ffffff' }], 3.2, 0.5, { w: 1024, h: 160, bg: '#16222d' }); s.position.set(XO + 0.2, Y + y, z); s.rotation.y = ry; scene.add(s); }

  /** a chair: star base, seat, back with arms and a headrest; `s` is the side its back is on (+1 north), `exec` makes it the tall leather kind */
  function chair(x, z, y, s, exec = false) {
    addSeat(x, z, y, s > 0 ? Math.PI : 0, exec ? 0.55 : 0.5);
    const c = exec ? 0x120c08 : 0x2c3e50, hi = exec ? 0x1b1410 : 0x34495e;
    B.cyl(x, y + 0.04, z, 0.3, 0.3, 0.05, 0x14181d, 5); B.cyl(x, y + 0.24, z, 0.05, 0.05, 0.42, STEEL, 6); B.cyl(x, y + 0.46, z, 0.1, 0.1, 0.06, 0x14181d, 6);
    B.box(x, y + 0.5, z, exec ? 0.7 : 0.56, 0.1, exec ? 0.7 : 0.56, c); B.box(x, y + (exec ? 0.95 : 0.85), z + (exec ? 0.3 : 0.25) * s, exec ? 0.68 : 0.54, exec ? 0.92 : 0.66, 0.1, c);
    B.box(x, y + (exec ? 1.5 : 1.25), z + (exec ? 0.3 : 0.25) * s, 0.3, 0.2, 0.1, hi);
    for (const k of [-1, 1]) { B.box(x + k * (exec ? 0.38 : 0.31), y + 0.68, z, 0.05, 0.05, exec ? 0.5 : 0.4, 0x14181d); B.box(x + k * (exec ? 0.38 : 0.31), y + 0.6, z + 0.12 * s, 0.04, 0.16, 0.05, 0x14181d); }
    if (exec) for (const k of [-1, 1]) B.box(x + k * 0.38, y + 0.7, z - 0.2 * s, 0.07, 0.04, 0.2, GOLD);
  }
  /** table, two screens, keyboard, drawers, lamp, chair and the small things of one workstation (the same at every level) */
  function deskFurniture(d) {
    const y = d.y, s = -d.dir, w = d.w, boss = d.id === 'harshit', wood = boss ? 0x4a2f1b : 0xa57d50, dk = boss ? 0x2a1a0e : 0x3a3f46, lite = boss ? 0x6a4528 : 0xc29a68;
    B.box(d.x, y + 0.745, d.z, w, 0.05, 0.95, wood); B.box(d.x, y + 0.775, d.z, w - 0.12, 0.012, 0.8, boss ? 0x1d2a22 : 0x2c3238);                  // top, with a desk pad
    B.box(d.x, y + 0.4, d.z - 0.44 * s, w - 0.62, 0.68, 0.04, dk);                                                                                  // modesty panel (visitor side)
    const px = d.x + (w / 2 - 0.34), lx = d.x - (w / 2 - 0.03);
    B.box(px, y + 0.36, d.z, 0.6, 0.7, 0.9, dk); for (let k = 0; k < 3; k++) { B.box(px, y + 0.13 + k * 0.22, d.z - 0.455 * s, 0.54, 0.19, 0.02, lite); B.box(px, y + 0.13 + k * 0.22, d.z - 0.475 * s, 0.18, 0.025, 0.02, GOLD); }   // the drawer pedestal
    B.box(lx, y + 0.36, d.z, 0.06, 0.7, 0.9, dk);
    col.addBox(d.x, d.z, w / 2, 0.5, 0, y - 0.2, y + 0.8);
    for (const k of [-1, 1]) {                                                                                                                      // two screens on the far side, angled to the person
      const mx = d.x + k * 0.52, mz = d.z - 0.17 * s, ry = k * 0.16 * (s > 0 ? 1 : -1) + (s > 0 ? 0 : Math.PI);
      B.box(mx, y + 0.8, mz, 0.1, 0.1, 0.1, DARK); B.box(mx, y + 0.84, mz, 0.04, 0.16, 0.04, DARK);
      B.box(mx, y + 1.16, mz, 0.84, 0.5, 0.04, DARK, ry); G.box(mx + Math.sin(ry) * 0.03, y + 1.16, mz + Math.cos(ry) * 0.03, 0.78, 0.44, 0.012, k > 0 ? 0x2a7fa8 : 0x2f8f6a, ry);
    }
    B.box(d.x - 0.05, y + 0.79, d.z + 0.14 * s, 0.62, 0.025, 0.2, 0x20242a); B.box(d.x + 0.48, y + 0.79, d.z + 0.14 * s, 0.07, 0.025, 0.1, 0x20242a);        // keyboard, mouse
    B.box(lx + 0.28, y + 0.79, d.z - 0.28 * s, 0.2, 0.03, 0.2, 0x14181d); B.cyl(lx + 0.28, y + 0.96, d.z - 0.28 * s, 0.015, 0.015, 0.3, 0x14181d, 4); B.cone(lx + 0.28, y + 1.14, d.z - 0.28 * s, 0.12, 0.1, boss ? 0x2f7a4a : ORANGE, 8);   // desk lamp
    B.box(d.x + 0.9, y + 0.8, d.z + 0.1 * s, 0.32, 0.04, 0.24, 0xf2f2ee); B.box(d.x + 0.9, y + 0.835, d.z + 0.1 * s, 0.3, 0.03, 0.22, 0xe8e4d8);           // papers
    B.box(d.x + 0.3, y + 0.8, d.z - 0.3 * s, 0.14, 0.06, 0.2, 0x14181d); B.cyl(d.x - 0.6, y + 0.83, d.z - 0.3 * s, 0.05, 0.05, 0.12, 0xb23a2e, 8);         // phone, mug
    chair(d.x, d.seat.z, y, s);
    const pl = signMesh([{ text: d.label, size: 96, color: '#ffffff' }], 1.5, 0.3, { w: 1024, h: 205, bg: '#16222d', border: '#ff7a1a' }); pl.position.set(d.x - 0.1, y + 0.42, d.z - 0.466 * s); pl.rotation.y = s > 0 ? Math.PI : 0; scene.add(pl);
  }
  // ---- lighting panels
  for (const [x, z] of [[82, 158], [88, 158], [93, 158], [AISLE, 165], [AISLE, 171], [AISLE, 177]]) G.box(x, Y + F1 - SLAB - 0.1, z, 2.8, 0.05, 0.6, MOODS.ats.panel);
  for (const [x, z] of [[AISLE, 163], [AISLE, 170]]) G.box(x, FL[1] + F1 - SLAB - 0.1, z, 2.8, 0.05, 0.6, MOODS.ats.panel);
  // ---- interior lights: warm amber, lit day and night through the lamp pool (see interiorLights.js)
  const ceil = (l) => FL[l] + F1 - SLAB - 0.6;
  roomLamps(ctx, 'ats', ceil(0), [[82, 158], [92, 158], [AISLE, 165], [AISLE, 171], [AISLE, 177], [XL, 172], [XR, 172], [98, 165], [98, 172]]);
  roomLamps(ctx, 'ats', ceil(1), [[AISLE - 3, 168], [AISLE + 3, 168], [AISLE, 165], [AISLE, 172.4], [AISLE, 178], [XL, 161.2], [XR, 161.2], [98, 168]]);
  roomLamps(ctx, 'ats', ceil(2), [[AISLE - 3, 166], [AISLE + 3, 166], [AISLE, 172], [AISLE, 177], [82, 160, 0.9], [98, 165, 0.7]]);
  for (const [x, y, z] of [[86.4, Y + 2.6, Z1 - 1.5], [X0 + 1.6, Y + 2.5, 168], [86, FL[1] + 2.8, Z1 - 1.5], [X0 + 1.6, FL[1] + 2.6, 170], [AISLE, FL[2] + 3.3, Z1 - 1.5]]) screenSpill(ctx, 'ats', x, y, z, { k: 0.5 });
  deskLamp(ctx, A.cat.desk.x - 1.6, A.cat.y + 0.95, A.cat.desk.z, { k: 0.5, color: 0xffcf8a });            // CAT's desk
  deskLamp(ctx, 90.6 - 1.0, FL[2] + 0.95, 161.6, { k: 0.4, color: 0xffcf8a });                              // Harshit's desk
  roomLamp(ctx, 'ats', AISLE, FL[1] + 1.4, 172, { k: 0.45, range: 6, color: 0xffc27a, prio: 1.3 });           // the scale model of the pit
  counterGlow(ctx, 'ats', A.reception.x, Y + 1.0, A.reception.z - 0.62, 5.2);
  for (const [x, y, z, r] of [[A.door.x, Y + 3.7, Z0 + 0.3, 0], [XO - 0.3, FL[1] + 3.5, 178.2, Math.PI / 2], [XO - 0.3, FL[2] + 3.5, 157.4, Math.PI / 2]]) exitSign(ctx, x, y, z, r);
}
