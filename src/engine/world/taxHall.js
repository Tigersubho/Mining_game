import * as THREE from 'three';
import { LAND_Y } from '../config.js';
import { addSeat } from './seats.js';
import { signMesh } from './textures.js';
import { hallFront, litPane } from './siteLights.js';
import { MOODS, roomLamps, roomLamp, exitSign, deskLamp, screenSpill, counterGlow } from './interiorLights.js';

/**
 * The INCOME TAX DEPARTMENT: a government building on the city block x -33..-6, z 153..183 (between the SHMS control room and the HQ tower).
 * A public lobby with benches, the long service counter with the tax officer behind it, the staff offices at the back, and the holding cell
 * (barred, in the south-east corner of the lobby) where the player is held when the tax deadline passes. z grows away from the street.
 */
const Y = LAND_Y, H = 5.0, ROOF = 5.6;
const X0 = -31.2, X1 = -7.8, Z0 = 156, Z1 = 180;
export const TAX = {
  x0: X0, x1: X1, z0: Z0, z1: Z1, Y, H, block: { cx: -19.5, cz: 168 },
  door: { x: -19.5, z: Z0, w: 3.6 },
  front: { x: -19.5, z: 152.6 }, release: { x: -19.5, z: 153.6 },
  stand: { x: -19.5, z: 168.5 }, officer: { x: -19.5, z: 172.2, h: Math.PI },
  counter: { z: 170.4, hz: 0.6 },
  cell: { x: -10.9, z: 160.0, x0: -14.0, x1: X1, z0: Z0, z1: 164.0 },
  inside: (x, z, pad = 0) => x > X0 + pad && x < X1 - pad && z > Z0 + pad && z < Z1 - pad,
  /** the cell's gate (in the lobby-side bars): shut while a prisoner is held, it lifts when the time is up. Filled in by buildTaxHall. */
  gate: { z0: 160.6, z1: 162.6, group: null, collider: null, open: false, lift: 0 },
};
/** shut (false) or open (true) the cell gate: the collider goes / comes back, the bars lift out of the way */
export function setTaxGate(col, open) {
  const g = TAX.gate; if (!g.group || g.open === open) return; g.open = open;
  if (open) { if (g.collider) { try { col.world.removeCollider(g.collider, true); } catch { /* gone */ } g.collider = null; } }
  else { g.lift = 0; g.group.position.y = TAX.Y; g.group.visible = true; g.collider = col.addBox(TAX.cell.x0, (g.z0 + g.z1) / 2, 0.08, (g.z1 - g.z0) / 2, 0, TAX.Y - 0.1, TAX.Y + 3.2); }
}
/** per frame: the opened gate rises out of the way */
export function stepTaxGate(dt) { const g = TAX.gate; if (!g.group || !g.open || g.lift >= 1) return; g.lift = Math.min(1, g.lift + dt * 1.5); g.group.position.y = TAX.Y + g.lift * 3.2; if (g.lift >= 1) g.group.visible = false; }

export function buildTaxHall(ctx) {
  const { col, scene } = ctx, B = ctx.b.city, G = ctx.glow, T = TAX;
  const STONE = 0xd9d2c0, DARK = 0x2a2f38, NAVY = 0x1c2c4a, WOOD = 0x6b4a2b, GOLD = 0xd4af37, STEEL = 0x8b95a0;
  const wall = (x0, z0, x1, z1, y0 = 0, y1 = H, t = 0.4, color = STONE) => { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = Math.max(t, x1 - x0), d = Math.max(t, z1 - z0); B.box(cx, Y + (y0 + y1) / 2, cz, w, y1 - y0, d, color); col.addBox(cx, cz, w / 2, d / 2, 0, Y + y0 - 0.1, Y + y1); };
  const W = X1 - X0, D = Z1 - Z0, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2;
  // shell with the door in the south wall
  wall(X0, Z0 - 0.2, T.door.x - T.door.w / 2, Z0 + 0.2); wall(T.door.x + T.door.w / 2, Z0 - 0.2, X1, Z0 + 0.2); wall(T.door.x - T.door.w / 2, Z0 - 0.2, T.door.x + T.door.w / 2, Z0 + 0.2, 3.3, H);
  wall(X0, Z1 - 0.2, X1, Z1 + 0.2); wall(X0 - 0.2, Z0, X0 + 0.2, Z1); wall(X1 - 0.2, Z0, X1 + 0.2, Z1);
  col.addBox(cx, cz, (W + 0.8) / 2, (D + 0.8) / 2, 0, Y + H - 0.1, Y + ROOF);   // the roof is solid (from the wall tops to the top of the slab)
  B.box(cx, Y + ROOF - 0.3, cz, W + 0.8, 0.6, D + 0.8, 0x8d8a82); B.box(cx, Y + 0.12, cz, W + 0.7, 0.24, D + 0.7, 0x9a968c);
  B.box(cx, Y + 0.05, cz, W - 0.8, 0.02, D - 0.8, 0xb9b3a4);                                          // lobby floor
  for (let i = 0; i < 6; i++) { const x = X0 + 1.2 + i * (W - 2.4) / 5; B.box(x, Y + H / 2, Z0 - 0.7, 0.7, H, 0.7, 0xf0ebe0); B.box(x, Y + 0.3, Z0 - 0.7, 1.0, 0.6, 1.0, 0xc9c2b0); B.box(x, Y + H, Z0 - 0.7, 1.0, 0.3, 1.0, 0xc9c2b0); }   // the columns of the portico
  B.box(cx, Y + H + 0.3, Z0 - 0.7, W + 0.4, 0.5, 1.4, 0xe4ddca);
  B.box(cx, Y + H + 1.2, Z0 - 0.2, W - 6, 1.6, 0.4, NAVY);
  const sign = signMesh([{ text: 'INCOME TAX DEPARTMENT', size: 120, color: '#ffffff' }, { text: 'GOVERNMENT OF THE REPUBLIC  -  TAXPAYER SERVICES', size: 44, color: '#d4af37' }], 17, 1.5, { w: 1024, h: 90, bg: '#1c2c4a' }); sign.position.set(cx, Y + H + 1.2, Z0 - 0.42); sign.rotation.y = Math.PI; scene.add(sign);
  hallFront(ctx, { x: T.door.x, z: Z0, Y, w: T.door.w, h: 3.3, signY: Y + H + 1.2, color: 0xffe6b8 });
  for (let k = 0; k < 8; k++) litPane(ctx, X0 + 2.0 + k * 2.8, Y + 2.4, Z0 - 0.25, 1.3, 1.9, 0.03);
  for (let k = 0; k < 8; k++) { G.box(X0 + 2.0 + k * 2.8, Y + 2.4, Z0 - 0.23, 1.6, 2.2, 0.05, 0x2b6f88); G.box(X0 + 2.0 + k * 2.8, Y + 2.4, Z1 + 0.23, 1.6, 2.2, 0.05, 0x24627a); }
  // the flag: saffron, white, green, on a pole by the steps
  for (const fx of [T.door.x - 3.6, T.door.x + 3.6]) { B.cyl(fx, Y + 4.0, Z0 - 2.6, 0.06, 0.08, 8, STEEL, 6); B.box(fx + 0.7, Y + 7.3, Z0 - 2.6, 1.4, 0.3, 0.03, 0xff9933); B.box(fx + 0.7, Y + 7.0, Z0 - 2.6, 1.4, 0.3, 0.03, 0xf4f4f4); B.box(fx + 0.7, Y + 6.7, Z0 - 2.6, 1.4, 0.3, 0.03, 0x138808); }
  B.box(cx, Y + 0.15, Z0 - 2.2, 6, 0.3, 2.2, 0xc9c2b0);                                               // the steps
  // lobby: benches along the walls, a token machine, notice boards, the queue rail
  for (const [bx, bz] of [[X0 + 1.2, 160], [X0 + 1.2, 164], [-27.2, 158.2], [-15.7, 161.6]]) { for (const dz of [-0.8, 0.8]) addSeat(bx, bz + dz, Y, Math.PI / 2, 0.42); B.box(bx, Y + 0.3, bz, 0.8, 0.12, 2.6, WOOD); B.box(bx, Y + 0.15, bz, 0.7, 0.3, 2.4, 0x3a2a1c); B.box(bx - 0.35, Y + 0.7, bz, 0.1, 0.7, 2.6, WOOD); }
  B.box(-24.5, Y + 0.9, 160.5, 0.8, 1.8, 0.6, DARK); G.box(-24.5, Y + 1.3, 160.18, 0.5, 0.4, 0.03, 0x4fd36b); col.addBox(-24.5, 160.5, 0.4, 0.3, 0, Y - 0.1, Y + 1.8);
  for (let k = 0; k < 3; k++) { B.box(X0 + 0.3, Y + 2.4, 163 + k * 2.4, 0.06, 1.2, 1.8, 0xe8e0c8); G.box(X0 + 0.35, Y + 2.4, 163 + k * 2.4, 0.03, 1.0, 1.6, [0xd9a441, 0x6aa6c8, 0xb5483a][k]); }
  // the service counter: wood front, a granite top, glass screens with three windows, the officer behind it
  const cz0 = T.counter.z; wall(X0, cz0 - 0.6, X1, cz0 + 0.6, 0, 1.1, 0.4, WOOD); B.box(cx, Y + 1.15, cz0, W, 0.1, 1.5, 0x2c2f36);
  for (const [i, wx] of [[0, -27.5], [1, -19.5], [2, -11.5]]) { G.box(wx - 2.6, Y + 1.95, cz0 + 0.1, 0.05, 1.6, 0.05, 0x9ac5d8); B.box(wx - 2.6, Y + 1.95, cz0 + 0.1, 0.1, 1.6, 0.1, STEEL); const n = signMesh([{ text: `WINDOW ${i + 1}`, size: 100, color: '#ffffff' }, { text: i === 1 ? 'TAX RETURNS & PAYMENTS' : i === 0 ? 'ENQUIRIES' : 'REFUNDS', size: 44, color: '#d4af37' }], 2.8, 0.7, { w: 1024, h: 256, bg: '#1c2c4a' }); n.position.set(wx, Y + 3.4, cz0 - 0.62); n.rotation.y = Math.PI; scene.add(n); B.box(wx, Y + 3.4, cz0 - 0.58, 2.9, 0.8, 0.04, 0x0f1a30); }
  for (let k = 0; k <= 8; k++) B.box(X0 + (W * k) / 8, Y + 1.95, cz0 + 0.1, 0.1, 1.7, 0.1, STEEL);                  // glass screen: just the frame, so the officer can be seen
  B.box(cx, Y + 2.85, cz0 + 0.1, W, 0.1, 0.1, STEEL); B.box(cx, Y + 1.2, cz0 + 0.1, W, 0.1, 0.1, STEEL);
  col.addBox(cx, cz0, W / 2, 0.7, 0, Y + 1.0, Y + 2.8);
  // behind the counter: the officer's desk, filing cabinets, staff desks, a big seal on the wall
  B.box(T.officer.x, Y + 0.74, 173.6, 2.6, 0.06, 1.1, 0x4a2f1b); for (const k of [-1, 1]) B.box(T.officer.x + k * 1.2, Y + 0.37, 173.6, 0.1, 0.74, 1.0, 0x2a1a0e); B.box(T.officer.x, Y + 1.1, 173.9, 0.9, 0.5, 0.05, DARK); G.box(T.officer.x, Y + 1.1, 173.86, 0.84, 0.44, 0.02, 0x2a7fa8);
  B.box(T.officer.x, Y + 0.45, T.officer.z + 0.2, 0.55, 0.1, 0.55, 0x2c3e50); B.box(T.officer.x, Y + 0.85, T.officer.z + 0.45, 0.55, 0.7, 0.08, 0x2c3e50);
  for (let k = 0; k < 6; k++) { B.box(X0 + 2.2 + k * 2.2, Y + 1.0, Z1 - 0.7, 1.4, 2.0, 0.6, 0x6a737d); for (let r = 0; r < 3; r++) B.box(X0 + 2.2 + k * 2.2, Y + 0.5 + r * 0.6, Z1 - 1.02, 1.3, 0.5, 0.03, 0x8a949f); }
  for (const [sx, sz] of [[-27, 175], [-12, 175], [-27, 177.5], [-12, 177.5]]) { B.box(sx, Y + 0.74, sz, 2.0, 0.06, 0.9, 0x6f5538); B.box(sx, Y + 1.1, sz + 0.2, 0.8, 0.5, 0.05, DARK); G.box(sx, Y + 1.1, sz + 0.17, 0.74, 0.44, 0.02, 0x2a7fa8); }
  const seal = signMesh([{ text: 'INCOME TAX', size: 130, color: '#d4af37' }, { text: 'PAY YOUR TAX  -  BUILD THE NATION', size: 50, color: '#ffffff' }], 6, 1.8, { w: 1024, h: 307, bg: '#1c2c4a', border: '#d4af37' }); seal.position.set(cx, Y + 3.7, Z1 - 0.12); seal.rotation.y = Math.PI; scene.add(seal);
  // the holding cell: bars on two sides (a solid collider along each), a bunk, a toilet, a sign
  const C = T.cell;
  const bars = (x0, z0, x1, z1) => { const n = Math.max(2, Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.3)); for (let i = 0; i <= n; i++) B.box(x0 + ((x1 - x0) * i) / n, Y + 1.4, z0 + ((z1 - z0) * i) / n, 0.07, 2.8, 0.07, 0x30343a); B.box((x0 + x1) / 2, Y + 2.8, (z0 + z1) / 2, Math.max(0.12, x1 - x0), 0.12, Math.max(0.12, z1 - z0), 0x30343a); B.box((x0 + x1) / 2, Y + 0.1, (z0 + z1) / 2, Math.max(0.12, x1 - x0), 0.12, Math.max(0.12, z1 - z0), 0x30343a); col.addBox((x0 + x1) / 2, (z0 + z1) / 2, Math.max(0.06, (x1 - x0) / 2), Math.max(0.06, (z1 - z0) / 2), 0, Y - 0.1, Y + 3.2); };
  bars(C.x0, Z0 + 0.2, C.x0, T.gate.z0); bars(C.x0, T.gate.z1, C.x0, C.z1); bars(C.x0, C.z1, X1 - 0.2, C.z1);
  { // the gate: its own bars in a group (so it can lift), with a collider of its own
    const g = T.gate, grp = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0x30343a, roughness: 0.6, metalness: 0.4 }), zc = (g.z0 + g.z1) / 2, len = g.z1 - g.z0;
    const add = (x, y, z, w, hh, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat); m.position.set(x, y, z); m.castShadow = true; grp.add(m); };
    for (let i = 0; i <= 6; i++) add(C.x0, 1.4, g.z0 + (len * i) / 6, 0.07, 2.8, 0.07);
    add(C.x0, 2.8, zc, 0.12, 0.12, len); add(C.x0, 0.1, zc, 0.12, 0.12, len); add(C.x0, 1.4, zc, 0.1, 0.1, len);
    grp.position.y = Y; scene.add(grp); g.group = grp; g.collider = col.addBox(C.x0, zc, 0.08, len / 2, 0, Y - 0.1, Y + 3.2); g.open = false; g.lift = 0;
  }
  B.box(C.x0 + 0.4, Y + 0.45, 157.3, 0.9, 0.12, 2.0, 0x6a6a72); B.box(C.x0 + 0.4, Y + 0.9, 157.3, 0.9, 0.12, 2.0, 0x6a6a72); for (const z of [156.4, 158.2]) B.box(C.x0 + 0.4, Y + 0.45, z, 0.06, 0.9, 0.06, STEEL); B.box(C.x0 + 0.4, Y + 0.56, 157.3, 0.8, 0.12, 1.8, 0x4a5a78);
  B.box(X1 - 0.8, Y + 0.3, 157, 0.5, 0.6, 0.7, 0xdfe3e6); B.cyl(X1 - 0.8, Y + 0.8, 157, 0.25, 0.25, 0.4, 0xdfe3e6, 8); col.addBox(X1 - 0.8, 157, 0.3, 0.4, 0, Y - 0.1, Y + 0.9);
  const hs = signMesh([{ text: 'HOLDING CELL', size: 120, color: '#ffffff' }, { text: 'AUTHORISED PERSONS ONLY', size: 50, color: '#e5484d' }], 3.6, 0.9, { w: 1024, h: 256, bg: '#2a1b0a' }); hs.position.set(C.x0 + 0.3, Y + 3.5, 162.0); hs.rotation.y = -Math.PI / 2; scene.add(hs);
  for (const [lx, lz] of [[-24, 163], [-15.5, 163], [-24, 167], [-15.5, 167], [-19.5, 176], [-26, 176], [-13, 176]]) G.box(lx, Y + H - 0.1, lz, 3, 0.05, 0.7, MOODS.tax.panel);
  roomLamps(ctx, 'tax', Y + H - 0.7, [[-24, 163], [-15.5, 167], [-19.5, 172], [-26, 176], [-13, 176], [-27, 159], [-11, 168, 0.7]]);   // greenish-white fluorescent tubes, lit day and night
  roomLamp(ctx, 'tax', -11, Y + 2.8, 160.5, { k: 0.6, range: 7, color: 0xffe7b0 });                                     // the holding cell: one caged bulb
  roomLamp(ctx, 'tax', T.officer.x, Y + 1.7, 173.0, { k: 0.4, range: 6, color: 0xffe4b0, prio: 1.3 });                 // the officer's desk
  counterGlow(ctx, 'tax', -19.5, Y + 1.0, 169.75, 10); exitSign(ctx, T.door.x, Y + 3.7, T.z0 + 0.3, 0);
}
