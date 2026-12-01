import { LAND_Y } from '../config.js';
import { addSeat } from './seats.js';
import { signMesh } from './textures.js';
import { hallFront, litPane } from './siteLights.js';
import { MOODS, roomLamps, roomLamp, exitSign, deskLamp, screenSpill, counterGlow } from './interiorLights.js';

/**
 * AORVIS: a two-storey geophysical-survey company office on the city block at x 39..69, z 153..183 (east of the HQ tower).
 * The storeys are tall (5.2 m ceilings, 11.6 m to the roof) and the rooms are large; every interior dimension below is real geometry.
 *
 *  ground floor (z grows away from the street):
 *    lobby z155.6..160 (whole width) - meeting room (x41.6..49.6, z160..169) - monitoring room (x41.6..49.6, z169..180.2)
 *    office room x49.6..62.4, z160..180.2 (12.8 x 20.2 m) with the seven desks, the almirah and the steel box - the stair hall x62.4..66.4
 *  first floor: the Director's office (RJD), reached by the stair, with a 5.2 m ceiling.
 * Every coordinate the gameplay needs is exported here so the building and the game rules agree.
 */
const Y = LAND_Y;
const F = 5.6, CEIL = 5.2, UP = 5.2, TOP = F + UP + 0.8;           // first-floor level, ground ceiling, upper ceiling height, roof
const X0 = 41.6, X1 = 66.4, Z0 = 155.6, Z1 = 180.2, XW = 49.6, XO = 62.4; // outer box; west rooms end at XW, the stair hall starts at XO
const AISLE = 56;                                                    // the walkway between the two columns of desks
export const AV = {
  x0: X0, x1: X1, z0: Z0, z1: Z1, cx: (X0 + X1) / 2, cz: (Z0 + Z1) / 2, F, CEIL, TOP, Y, aisle: AISLE,
  door: { x: 54, z: Z0, w: 3.8, h: 3.6 },
  officeDoor: { x: AISLE, z: 160, w: 3.0 }, meetingDoor: { x: 45.6, z: 160, w: 2.4 }, monitorDoor: { x: XW, z: 175, w: 2.4 },
  block: { cx: 54, cz: 168 },
  street: { x: 54, z: 150.4 }, front: { x: 54, z: 154.2 }, entry: { x: 54, z: 158.2 },            // the way in from the pavement
  officeIn: { x: AISLE, z: 162.4 },
  /** seven desks: table centre, the spot to stand at (south of the table, facing north), and the chair (north of the table) */
  desks: [[53, 164.2], [59, 164.2], [53, 168.6], [59, 168.6], [53, 173], [59, 173], [AISLE, 177.4]].map(([x, z]) => ({ x, z, stand: { x, z: z - 1.5 }, seat: { x, z: z + 0.95 } })),
  almirah: { x: 50.2, z: 165.5, stand: { x: 51.7, z: 165.5 } },
  box: { x: 61.3, z: 179.1, stand: { x: 60.1, z: 177.7 } },
  gather: { x: AISLE, z: 161.6 },
  rjd: { desk: { x: 52, z: 176.6 }, seat: { x: 52, z: 178.0 }, stand: { x: 52, z: 173.7 }, floor: Y + F },
  visitors: [[50.4, 174.6], [53.6, 174.6]],
  monitorSeats: [[43.6, 178.2], [46.0, 178.2], [48.2, 178.2], [43.6, 174.4]], patrol: { x0: 43.2, x1: 48.4, z: 171.4 },
  roomOf(x, z, y = 0) {
    if (x < X0 || x > X1 || z < Z0 || z > Z1) return null;
    if (y > Y + 3.5) return 'director';
    if (z < 160) return 'lobby'; if (x >= XO) return 'stairs'; if (x >= XW) return 'office'; return z < 169 ? 'meeting' : 'monitoring';
  },
  inside: (x, z, pad = 0) => x > X0 + pad && x < X1 - pad && z > Z0 + pad && z < Z1 - pad,
  /** wall screens the game paints: [x, y, z, w, h, yaw, kind] */
  screens: [[43.4, Y + 3.0, 179.98, 2.2, 1.3, Math.PI, 'map'], [45.9, Y + 3.0, 179.98, 2.2, 1.3, Math.PI, 'dash'], [48.4, Y + 3.0, 179.98, 2.2, 1.3, Math.PI, 'geo'], [X0 + 0.25, Y + 2.9, 173, 3.4, 1.9, Math.PI / 2, 'map2']],
};

export function buildAorvis(ctx) {
  const { col, scene } = ctx, B = ctx.b.city, G = ctx.glow, A = AV;
  const WALL = 0xdfe3e6, DARK = 0x1e252c, STEEL = 0x8b95a0, BLUE = 0x1d5f9a, CYAN = 0x62d9ff, WOOD = 0x8a6a45, FLOOR = 0x59616a, TRIM = 0x394552;
  const wall = (x0, z0, x1, z1, y0 = 0, y1 = CEIL, t = 0.3, color = WALL) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.max(t, x1 - x0), d = Math.max(t, z1 - z0); B.box(cx, Y + (y0 + y1) / 2, cz, w, y1 - y0, d, color); col.addBox(cx, cz, w / 2, d / 2, 0, Y + y0 - 0.2, Y + y1); };
  const hwall = (xa, xb, z, gaps, y0 = 0, y1 = CEIL, t = 0.3, lintel = 3.0) => { let x = xa; for (const [c, w] of gaps) { if (c - w / 2 > x) wall(x, z - t / 2, c - w / 2, z + t / 2, y0, y1, t); wall(c - w / 2, z - t / 2, c + w / 2, z + t / 2, lintel, y1, t); x = c + w / 2; } if (xb > x) wall(x, z - t / 2, xb, z + t / 2, y0, y1, t); };
  const vwall = (x, za, zb, gaps, y0 = 0, y1 = CEIL, t = 0.3, lintel = 3.0) => { let z = za; for (const [c, w] of gaps) { if (c - w / 2 > z) wall(x - t / 2, z, x + t / 2, c - w / 2, y0, y1, t); wall(x - t / 2, c - w / 2, x + t / 2, c + w / 2, lintel, y1, t); z = c + w / 2; } if (zb > z) wall(x - t / 2, z, x + t / 2, zb, y0, y1, t); };
  const W = X1 - X0, D = Z1 - Z0;
  // ---- shell: four tall walls (the south one has the main door), plinth, two storeys of glazing
  hwall(X0, X1, Z0, [[A.door.x, A.door.w]], 0, TOP, 0.4, A.door.h);
  wall(X0, Z1 - 0.2, X1, Z1 + 0.2, 0, TOP, 0.4); wall(X0 - 0.2, Z0, X0 + 0.2, Z1, 0, TOP, 0.4); wall(X1 - 0.2, Z0, X1 + 0.2, Z1, 0, TOP, 0.4);
  B.box(A.cx, Y + 0.25, Z0 - 0.3, W + 0.8, 0.5, 0.3, TRIM);
  for (const [x, z, w, d] of [[A.cx, Z0 - 0.32, W + 0.9, 0.24], [A.cx, Z1 + 0.32, W + 0.9, 0.24], [X0 - 0.32, A.cz, 0.24, D + 0.5], [X1 + 0.32, A.cz, 0.24, D + 0.5]]) B.box(x, Y + F - 0.15, z, w, 0.5, d, TRIM);   // band round the outside between the storeys (a thin ring: it used to be a slab that fought the carpet)
  col.addBox(A.cx, A.cz, (W + 0.6) / 2, (D + 0.6) / 2, 0, Y + TOP - 0.8, Y + TOP + 0.4);   // the roof is solid: a slab 1.2 m deep (down to the ceiling), so nothing can drop or be pushed through it
  B.box(A.cx, Y + TOP + 0.2, A.cz, W + 0.6, 0.4, D + 0.6, 0x6e7378); for (const [x, z, w, d] of [[A.cx, Z0 - 0.1, W + 0.8, 0.4], [A.cx, Z1 + 0.1, W + 0.8, 0.4], [X0 - 0.1, A.cz, 0.4, D + 0.6], [X1 + 0.1, A.cz, 0.4, D + 0.6]]) B.box(x, Y + TOP + 0.8, z, w, 1.0, d, TRIM);
  hallFront(ctx, { x: A.door.x, z: Z0, Y, w: A.door.w, h: A.door.h, color: 0xdff4ff });                       // lit entrance: door lamps + a pool on the pavement (night only)
  for (const x of [44.5, 48.5, 59.5, 63.5]) litPane(ctx, x, Y + 2.6, Z0 - 0.26, 2.7, 3.0, 0.03);          // lit lobby panes (dark glass by day)
  G.box(A.cx, Y + F - 0.55, Z0 - 0.25, W, 0.12, 0.06, CYAN); G.box(A.cx, Y + TOP - 0.5, Z0 - 0.25, W, 0.12, 0.06, CYAN);
  for (const x of [44.5, 48.5, 59.5, 63.5]) G.box(x, Y + 2.6, Z0 - 0.23, 3.2, 3.6, 0.05, 0x2b6f88);                 // lobby glazing
  for (let k = 0; k < 7; k++) { G.box(43.4 + k * 3.3, Y + F + 2.8, Z0 - 0.23, 2.5, 3.0, 0.05, 0x2b6f88); G.box(43.4 + k * 3.3, Y + F + 2.8, Z1 + 0.23, 2.5, 3.0, 0.05, 0x24627a); }
  for (let k = 0; k < 5; k++) for (const x of [X0 - 0.23, X1 + 0.23]) { G.box(x, Y + F + 2.8, 158.5 + k * 5, 0.05, 3.0, 3.0, 0x2b6f88); if (k > 0 && k < 4) G.box(x, Y + 2.8, 158.5 + k * 5, 0.05, 2.8, 3.0, 0x24627a); }
  B.box(58, Y + TOP + 2.0, 172, 5, 2.4, 4, 0xb5b8bb); B.cyl(46, Y + TOP + 1.8, 171, 0.1, 0.12, 2.8, STEEL, 6); B.cone(46, Y + TOP + 3.4, 171, 1.2, 0.8, 0xdfe4e8, 10, 0, 2.5, 0);
  // canopy and the AORVIS sign
  B.box(A.door.x, Y + 4.1, Z0 - 1.6, 7.6, 0.24, 3.2, BLUE); for (const sx of [-1, 1]) B.box(A.door.x + sx * 3.5, Y + 2.05, Z0 - 3.0, 0.24, 4.1, 0.24, STEEL);
  const sign = signMesh([{ text: 'AORVIS', size: 200, color: '#ffffff' }, { text: 'GEOPHYSICAL EXPLORATION & TECHNOLOGY', size: 52, color: '#62d9ff' }], 12, 3.2, { w: 1024, h: 273 });
  sign.position.set(A.door.x, Y + 7.4, Z0 - 0.4); sign.rotation.y = Math.PI; scene.add(sign); B.box(A.door.x, Y + 7.4, Z0 - 0.3, 12.6, 3.5, 0.1, 0x16222d);
  // ---- floors, ceilings, the first-floor slab (with the stairwell opening) and the landing
  B.box(A.cx, Y + 0.05, A.cz, W - 0.8, 0.02, D - 0.8, FLOOR); B.box(A.cx, Y + 0.07, 157.8, W - 2, 0.01, 3.6, 0x8a8f96);
  const slabX = (X0 + XO) / 2, slabW = XO - X0;
  B.box(slabX, Y + F - 0.15, A.cz, slabW, 0.3, D, 0xe6e9ec); B.box((XO + X1) / 2, Y + F - 0.15, 178.4, X1 - XO, 0.3, 3.6, 0xe6e9ec);
  col.addDeck({ x: slabX, z: A.cz, ux: 1, uz: 0, hl: slabW / 2, hw: D / 2, hA: Y + F, hB: Y + F }); col.addDeck({ x: (XO + X1) / 2, z: 178.4, ux: 1, uz: 0, hl: (X1 - XO) / 2, hw: 1.8, hA: Y + F, hB: Y + F });
  B.box(slabX, Y + F + 0.05, A.cz, slabW - 0.8, 0.02, D - 0.8, 0x6b5d4a);                  // first-floor carpet
  // ---- the stair: a gentle flight in the stair hall, from the lobby up to the landing
  const N = 30, zs0 = 158, zs1 = 176.6, SX = (XO + X1) / 2;
  for (let k = 0; k < N; k++) { const z = zs0 + ((k + 0.5) / N) * (zs1 - zs0), y = ((k + 1) / N) * F; B.box(SX, Y + y / 2, z, X1 - XO - 0.4, y, (zs1 - zs0) / N, k % 2 ? 0x9aa0a7 : 0xaab0b6); }
  col.addDeck({ x: SX, z: (zs0 + zs1) / 2, ux: 0, uz: 1, hl: (zs1 - zs0) / 2, hw: (X1 - XO - 0.4) / 2, hA: Y + 0.04, hB: Y + F });
  // ---- partitions (ground floor), the x=62.4 wall (full height, with a door to the director's office)
  hwall(X0, XO, 160, [[A.meetingDoor.x, A.meetingDoor.w], [A.officeDoor.x, A.officeDoor.w]]);
  vwall(XW, 160, Z1, [[A.monitorDoor.z, A.monitorDoor.w]]); hwall(X0, XW, 169, []);
  wall(XO - 0.15, 160, XO + 0.15, Z1, 0, F); wall(XO - 0.15, 160, XO + 0.15, 177.2, F, TOP); wall(XO - 0.15, 179.2, XO + 0.15, Z1, F, TOP); wall(XO - 0.15, 177.2, XO + 0.15, 179.2, F + 3.2, TOP);
  // ---- LOBBY: reception, seating, the logo wall
  B.box(50, Y + 0.55, 158.2, 5.5, 1.1, 0.9, WOOD); B.box(50, Y + 1.12, 158.2, 5.7, 0.07, 1.1, 0x2b333b); col.addBox(50, 158.2, 2.85, 0.55, 0, Y - 0.2, Y + 1.2); G.box(50, Y + 0.8, 157.73, 3, 0.4, 0.03, CYAN);
  for (const x of [58.5, 61]) { B.box(x, Y + 0.25, 158, 1.8, 0.5, 0.8, BLUE); B.box(x, Y + 0.65, 158.35, 1.8, 0.5, 0.2, BLUE); }
  for (const [x, z] of [[43.2, 157.2], [60.6, 159.3]]) { B.cyl(x, Y + 0.35, z, 0.3, 0.22, 0.7, 0x6b4a2b, 8); B.sph(x, Y + 1.1, z, 0.55, 0x3d7a3f); }
  const logo = signMesh([{ text: 'AORVIS', size: 220, color: '#ffffff' }], 6, 1.5, { w: 1024, h: 256 }); logo.position.set(50, Y + 3.6, 159.75); scene.add(logo);
  // ---- MEETING ROOM
  B.box(45.6, Y + 0.76, 164.5, 5.4, 0.08, 2.0, 0x6b4a2b); for (const x of [43.6, 47.6]) B.box(x, Y + 0.38, 164.5, 0.2, 0.76, 1.6, 0x3b3b3b); col.addBox(45.6, 164.5, 2.7, 1.0, 0, Y - 0.2, Y + 0.8);
  for (let k = 0; k < 4; k++) for (const s of [-1, 1]) { addSeat(43.9 + k * 1.3, 164.5 + s * 1.5, Y, s > 0 ? Math.PI : 0, 0.45); B.box(43.9 + k * 1.3, Y + 0.45, 164.5 + s * 1.5, 0.5, 0.06, 0.5, 0x2c3e50); B.box(43.9 + k * 1.3, Y + 0.8, 164.5 + s * 1.74, 0.5, 0.7, 0.06, 0x2c3e50); }
  B.box(X0 + 0.2, Y + 2.2, 164.5, 0.08, 1.5, 3.6, 0xf2f4f6); G.box(XW - 0.2, Y + 2.6, 164.5, 0.04, 1.7, 3.0, 0x2a7fa8);
  // ---- MONITORING ROOM: desks with two screens each, the big wall displays (painted by the game)
  for (const [x, z] of A.monitorSeats) { addSeat(x, z, Y, 0, 0.48); B.box(x, Y + 0.72, z + 0.95, 2.0, 0.07, 0.9, 0x3a444e); B.box(x, Y + 0.36, z + 0.95, 1.9, 0.7, 0.05, 0x2b333b); for (const s of [-0.45, 0.45]) { B.box(x + s, Y + 1.2, z + 1.15, 0.8, 0.5, 0.05, DARK); G.box(x + s, Y + 1.2, z + 1.12, 0.74, 0.44, 0.02, 0x2a7fa8); } B.box(x, Y + 0.45, z, 0.5, 0.06, 0.5, 0x2c3e50); B.box(x, Y + 0.8, z - 0.22, 0.5, 0.6, 0.06, 0x2c3e50); col.addBox(x, z + 0.95, 1.0, 0.45, 0, Y - 0.2, Y + 0.8); }
  for (const [x, y, z, w, h] of A.screens) { const rot = x < X0 + 1; B.box(rot ? x - 0.05 : x, y, rot ? z : z + 0.1, rot ? 0.12 : w + 0.2, h + 0.2, rot ? w + 0.2 : 0.12, DARK); }
  // ---- OFFICE ROOM: seven desks with placards, chairs and screens
  const labels = ['CHIEF SURVEYOR', 'DATA PROCESSING', 'DATA QA/QC', 'ADMIN', 'AI ENGINEER', 'SDE', 'ACCOUNTANT'];
  A.desks.forEach((d, i) => {
    B.box(d.x, Y + 0.74, d.z, 2.0, 0.07, 0.95, 0xa07a52); B.box(d.x, Y + 0.38, d.z - 0.42, 1.9, 0.74, 0.05, 0x3b3b3b); for (const s of [-1, 1]) B.box(d.x + s * 0.9, Y + 0.37, d.z, 0.06, 0.74, 0.9, 0x3b3b3b); col.addBox(d.x, d.z, 1.0, 0.5, 0, Y - 0.2, Y + 0.8);
    B.box(d.x, Y + 1.15, d.z + 0.25, 0.9, 0.5, 0.05, DARK); G.box(d.x, Y + 1.15, d.z + 0.22, 0.84, 0.44, 0.02, i === 0 ? 0x3a9a5a : 0x2a7fa8); B.box(d.x, Y + 0.85, d.z + 0.2, 0.12, 0.2, 0.1, DARK); B.box(d.x - 0.5, Y + 0.79, d.z - 0.15, 0.7, 0.03, 0.25, 0xb7bec6);
    addSeat(d.x, d.seat.z, Y, Math.PI, 0.48); B.box(d.x, Y + 0.48, d.seat.z, 0.55, 0.06, 0.55, 0x2c3e50); B.box(d.x, Y + 0.85, d.seat.z + 0.24, 0.55, 0.7, 0.06, 0x2c3e50); B.cyl(d.x, Y + 0.24, d.seat.z, 0.05, 0.05, 0.48, STEEL, 5);
    const pl = signMesh([{ text: labels[i], size: 112, color: '#ffffff' }], 1.5, 0.36, { w: 1024, h: 246, bg: '#16222d' }); pl.position.set(d.x, Y + 0.98, d.z - 0.48); pl.rotation.y = Math.PI; scene.add(pl); B.box(d.x, Y + 0.98, d.z - 0.46, 1.58, 0.42, 0.03, 0x16222d);
  });
  // almirah (the safety-gear cupboard, west wall) and the steel storage box (north-east corner); their doors / lid are animated by the game
  B.box(A.almirah.x - 0.1, Y + 1.2, A.almirah.z, 0.7, 2.4, 1.9, 0x5f6b73); col.addBox(A.almirah.x - 0.1, A.almirah.z, 0.4, 0.98, 0, Y - 0.2, Y + 2.4);
  B.box(A.box.x + 0.05, Y + 0.45, A.box.z, 1.5, 0.9, 1.1, 0x5a6670); col.addBox(A.box.x + 0.05, A.box.z, 0.78, 0.58, 0, Y - 0.2, Y + 0.95);
  for (const [x, z] of [[58.4, 161.4], [XO - 0.7, 160.8], [50.6, 179.4]]) { B.cyl(x, Y + 0.3, z, 0.3, 0.24, 0.6, 0x6b4a2b, 8); B.sph(x, Y + 1.0, z, 0.5, 0x3d7a3f); }
  // ---- FIRST FLOOR: the Director's office (5.2 m ceiling)
  const f = Y + F, R = A.rjd;
  B.box(R.desk.x, f + 0.76, R.desk.z, 3.6, 0.09, 1.5, 0x4a3420); B.box(R.desk.x, f + 0.38, R.desk.z + 0.55, 3.4, 0.72, 0.06, 0x3a2818); for (const s of [-1, 1]) B.box(R.desk.x + s * 1.65, f + 0.38, R.desk.z, 0.08, 0.72, 1.4, 0x3a2818); col.addBox(R.desk.x, R.desk.z, 1.85, 0.8, 0, f - 0.2, f + 0.8);
  B.box(R.desk.x, f + 1.2, R.desk.z + 0.4, 1.0, 0.55, 0.05, DARK); G.box(R.desk.x, f + 1.2, R.desk.z + 0.37, 0.94, 0.49, 0.02, 0x2a7fa8); B.box(R.desk.x - 1.2, f + 0.83, R.desk.z - 0.1, 0.5, 0.05, 0.35, 0xf2f2f2);
  addSeat(R.seat.x, R.seat.z, f, Math.PI, 0.55); B.box(R.seat.x, f + 0.55, R.seat.z, 0.7, 0.08, 0.7, 0x1a1a1a); B.box(R.seat.x, f + 1.1, R.seat.z + 0.33, 0.7, 1.0, 0.1, 0x1a1a1a);
  for (const [x, z] of A.visitors) { addSeat(x, z, f, 0, 0.45); B.box(x, f + 0.45, z, 0.6, 0.06, 0.6, 0x2c3e50); B.box(x, f + 0.8, z - 0.27, 0.6, 0.7, 0.06, 0x2c3e50); }
  for (let k = 0; k < 5; k++) { B.box(43.6 + k * 2.4, f + 1.4, 179.5, 2.2, 2.8, 0.4, 0x6b4a2b); for (let r = 0; r < 5; r++) B.box(43.6 + k * 2.4, f + 0.5 + r * 0.55, 179.28, 2.0, 0.3, 0.1, [0xb5483a, 0x3a6fb5, 0xd9bf68, 0x5f8f5f][(k + r) % 4]); }
  B.box(46, f + 0.4, 162.4, 3.4, 0.8, 1.1, 0x59636d); B.box(46, f + 1.0, 162.0, 3.4, 0.7, 0.2, 0x59636d);                  // sofa
  B.box(XO - 0.9, f + 1.9, 168, 0.1, 2.6, 3.8, 0x16222d); G.box(XO - 0.95, f + 1.9, 168, 0.04, 2.4, 3.6, 0x2a7fa8);       // wall display
  for (const [x, z] of [[52, 176], [46, 167], [56, 167], [46, 159], [56, 159]]) G.box(x, f + UP - 0.15, z, 5, 0.05, 1.0, MOODS.aorvis.panel);
  const dir = signMesh([{ text: 'DIRECTOR', size: 100, color: '#62d9ff' }, { text: 'RJD', size: 150, color: '#ffffff' }], 3.4, 1.1, { w: 1024, h: 341 }); dir.position.set(R.desk.x, f + 3.4, 179.98); dir.rotation.y = Math.PI; scene.add(dir);
  // ground-floor lighting panels
  for (const [x, z] of [[46, 158], [54, 158], [60, 158], [45.6, 164.5], [45.6, 174.5], [56, 165], [56, 171], [56, 177]]) G.box(x, Y + CEIL - 0.1, z, 2.6, 0.05, 0.6, MOODS.aorvis.panel);
  // ---- interior lights (cool white; lit day and night through the lamp pool, see interiorLights.js)
  roomLamps(ctx, 'aorvis', Y + CEIL - 0.6, [[50, 158], [58, 158], [45.6, 164.5], [45.6, 174.5, 0.85], [56, 164], [56, 171], [56, 177], [64.4, 164], [64.4, 174]]);
  roomLamps(ctx, 'aorvis', f + UP - 0.6, [[52, 176], [46, 167], [56, 167], [50, 160]]);
  for (const [x, y, z] of [[46, Y + 2.6, 178.6], [X0 + 1.4, Y + 2.8, 173]]) screenSpill(ctx, 'aorvis', x, y, z);          // monitoring wall + the map display
  screenSpill(ctx, 'aorvis', XO - 2.0, f + 1.9, 168, { k: 0.4 });                                                       // the director's wall display
  deskLamp(ctx, R.desk.x - 1.2, f + 0.95, R.desk.z - 0.1, { k: 0.4, color: 0xdfeeff });
  counterGlow(ctx, 'aorvis', 50, Y + 1.02, 157.65, 5.4);
  for (const [x, y, z, r] of [[A.door.x, Y + 3.9, Z0 + 0.3, 0], [AISLE, Y + 3.35, 160.2, 0], [XO - 0.4, Y + 3.9, 178, Math.PI / 2]]) exitSign(ctx, x, y, z, r);
  for (const [x, z, t] of [[A.meetingDoor.x, 159.7, 'MEETING ROOM'], [A.officeDoor.x, 159.7, 'OFFICE ROOM']]) { const s = signMesh([{ text: t, size: 120, color: '#ffffff' }], 2.4, 0.55, { w: 1024, h: 235, bg: '#16222d' }); s.position.set(x, Y + 3.5, 160.2); scene.add(s); }
  { const s = signMesh([{ text: 'MONITORING ROOM', size: 120, color: '#ffffff' }], 2.4, 0.55, { w: 1024, h: 235, bg: '#16222d' }); s.position.set(XW + 0.2, Y + 3.5, 172.6); s.rotation.y = Math.PI / 2; scene.add(s); }
}
