import { LAND_Y, CITY2 } from '../config.js';
import { heightAt } from './terrain.js';
import { addSeat } from './seats.js';
import { signMesh } from './textures.js';
import { hallFront, litPane } from './siteLights.js';
import { MOODS, roomLamp, exitSign, deskLamp, screenSpill, counterGlow } from './interiorLights.js';
import { BUILDINGS2 } from './city2Grid.js';

/**
 * The four BUSINESSMEN'S COMPANIES: Mehta Metals and D'Souza Industries in City 1 (the block south of the main row, east and west of the avenue), Iyer & Sons
 * Trading and Khan Resources in Guwahati (they stand where the metro post office and the riverside residency were). Each is one walk-in building with
 * its own reception, the businessman's office, an open staff office and the ACCOUNTS DEPARTMENT (the accountant's desk is where you are paid).
 * Everything is real geometry: solid walls, and a 0.9 m thick concrete roof (collider and all) that nothing can pass through.
 * Local frame (as the Town Halls): u across the front, v from the street door inwards; the interior coordinates the game needs are exported in WORLD space by bizOf().
 */
const H = 4.6, T = 0.4, ROOF = 0.9, CORR = 6.0;
const ROOMS = [{ id: 'office', f: 0.38, label: 'DIRECTOR' }, { id: 'staff', f: 0.26, label: 'STAFF OFFICE' }, { id: 'accounts', f: 0.36, label: 'ACCOUNTS DEPARTMENT' }];

const STYLE = {
  mehta: { wall: 0xd9d2c0, trim: 0x8a7a5a, accent: 0xb0262e, floor: 0xc8bfa6, glass: 0x2b6f88 },
  dsouza: { wall: 0xc9d3d8, trim: 0x4a5160, accent: 0x2f6f9f, floor: 0xb9c2c8, glass: 0x2b6f88 },
  iyer: { wall: 0xe0d3b8, trim: 0x6b5a3a, accent: 0x2c5a3a, floor: 0xcfc3a6, glass: 0x3a8aa8 },
  khan: { wall: 0xcfd6dc, trim: 0x2a2f38, accent: 0xd4af37, floor: 0xbcc4cb, glass: 0x3a8aa8 },
  nhidcl: { wall: 0xd9d6c8, trim: 0x2f4a3a, accent: 0x1f5f3f, floor: 0xc4c2b4, glass: 0x2b6f88 },   // NHIDCL (a government road agency): same building, not one of the four companies (BIZ_KEYS)
};
export const BIZ_KEYS = ['mehta', 'dsouza', 'iyer', 'khan'];
const NAMES = { mehta: ['MEHTA METALS', 'MINERALS  -  ALLOYS  -  SUPPLY'], dsouza: ['D’SOUZA INDUSTRIES', 'HEAVY INDUSTRY  -  MINING SUPPLY'], iyer: ['IYER & SONS TRADING', 'ORE TRADERS SINCE 1962'], khan: ['KHAN RESOURCES', 'EXPLORATION  -  EXTRACTION'], nhidcl: ['NHIDCL', 'NATIONAL HIGHWAYS & INFRA DEVELOPMENT'] };
/** where each company stands: City 1's two on the block row south of the boulevard, City 2's two on their own lots (from the city plan) */
const CITY1 = { mehta: { x: -19.5, z: 191.6 }, dsouza: { x: 19.5, z: 191.6 }, nhidcl: { x: 54, z: 123.6 } };   // (NHIDCL: the block east of the avenue, just south of the boulevard)

const frameOf = (ry, origin) => {
  const ux = Math.cos(ry), uz = -Math.sin(ry), vx = Math.sin(ry), vz = Math.cos(ry);
  return { ux, uz, vx, vz, P: (u, v) => ({ x: origin.x + u * ux + v * vx, z: origin.z + u * uz + v * vz }), dir: (du, dv) => Math.atan2(du * ux + dv * vx, du * uz + dv * vz) };
};
function specOf(key) {
  if (CITY1[key]) return { key, city: 'city1', W: 22, D: 16, ry: 0, origin: CITY1[key], Y: LAND_Y };
  const s = BUILDINGS2.find((b) => b.id === `biz_${key}`); if (!s) return null;
  const Vx = -s.n[0], Vz = -s.n[1], D = s.d, ry = Math.atan2(Vx, Vz);
  return { key, city: 'city2', W: Math.max(18, s.w), D, ry, origin: { x: s.cx - Vx * D / 2, z: s.cz - Vz * D / 2 }, Y: heightAt(CITY2.x, CITY2.z) };
}

const CACHE = {};
/** the world-space facts of one company's building (null if it is not on the map) */
export function bizOf(key) {
  if (CACHE[key] !== undefined) return CACHE[key];
  const sp = specOf(key); if (!sp) return (CACHE[key] = null);
  const F = frameOf(sp.ry, sp.origin), { W, D } = sp, iw = W - 2 * T; let u = -iw / 2;
  const rooms = ROOMS.map((r) => { const w = iw * r.f, q = { ...r, label: key === 'nhidcl' && r.id === 'office' ? 'DGM OFFICE' : r.label, u0: u, u1: u + w, uc: u + w / 2 }; u += w; return q; });
  const [office, staff, accounts] = rooms, dv = D - 3.0, face = F.dir(0, -1);
  const pt = (uu, vv) => ({ ...F.P(uu, vv), h: face });
  const b = {
    key, sp, F, W, D, Y: sp.Y, rooms, city: sp.city,
    door: { ...F.P(0, 0), w: 3.4 }, front: F.P(0, -2.6), entry: F.P(0, 2.4),
    boss: { seat: pt(office.uc, dv + 0.5), stand: F.P(office.uc, dv - 1.5) },
    acct: { seat: pt(accounts.uc, dv + 0.5), stand: F.P(accounts.uc, dv - 1.5) },
    recept: pt(-W / 4, 3.7),
    staff: [pt(staff.uc - 1.3, D - 2.2), pt(staff.uc + 1.3, D - 2.2)],
    toLocal: (x, z) => { const dx = x - sp.origin.x, dz = z - sp.origin.z; return { u: dx * F.ux + dz * F.uz, v: dx * F.vx + dz * F.vz }; },
    inside: (x, z, pad = 0) => { const dx = x - sp.origin.x, dz = z - sp.origin.z, u2 = dx * F.ux + dz * F.uz, v2 = dx * F.vx + dz * F.vz; return Math.abs(u2) < W / 2 - pad && v2 > pad && v2 < D - pad; },
  };
  return (CACHE[key] = b);
}
export const allBiz = () => BIZ_KEYS.map(bizOf).filter(Boolean);

export function buildBiz(ctx, key) {
  const h = bizOf(key); if (!h) return null;
  const { col, scene } = ctx, B = ctx.b[h.city === 'city2' ? 'city2' : 'city'], G = ctx.glow, F = h.F, Y = h.Y, sp = h.sp, ry = sp.ry, W = h.W, D = h.D, S = STYLE[key];
  const STEEL = 0x8b95a0, WOOD = 0x6b4a2b, DARK = 0x2a2f38, [title, sub] = NAMES[key];
  const bx = (u, v, y, w, hh, d, color, r = 0) => { const p = F.P(u, v); B.box(p.x, Y + y, p.z, w, hh, d, color, ry + r); };
  const cb = (u, v, hw, hd, y0, y1) => { const p = F.P(u, v); col.addBox(p.x, p.z, hw, hd, -ry, Y + y0, Y + y1); };
  const gl = (u, v, y, w, hh, d, color) => { const p = F.P(u, v); G.box(p.x, Y + y, p.z, w, hh, d, color, ry); };
  const solid = (u, v, y, w, hh, d, color) => { bx(u, v, y, w, hh, d, color); cb(u, v, w / 2, d / 2, y - hh / 2, y + hh / 2); };
  const wall = (u0, v0, u1, v1, y0 = 0, y1 = H, color = S.wall, t = T) => { const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, w = Math.max(t, Math.abs(u1 - u0)), d = Math.max(t, Math.abs(v1 - v0)); bx(cu, cv, (y0 + y1) / 2, w, y1 - y0, d, color); cb(cu, cv, w / 2, d / 2, y0 - 0.2, y1); };
  const sign = (lines, w, hh, u, v, y, facing, opts) => { const m = signMesh(lines, w, hh, opts); const p = F.P(u, v); m.position.set(p.x, Y + y, p.z); m.rotation.y = ry + (facing > 0 ? 0 : Math.PI); scene.add(m); };
  const chair = (u, v, du, dv, color = 0x2c3e50, hs = 0.5) => { bx(u, v, hs - 0.05, 0.55, 0.08, 0.55, color); bx(u - du * 0.26, v - dv * 0.26, hs + 0.3, du ? 0.08 : 0.55, 0.6, dv ? 0.08 : 0.55, color); bx(u, v, 0.25, 0.08, 0.5, 0.08, STEEL); const p = F.P(u, v); addSeat(p.x, p.z, Y, F.dir(du, dv), hs); };
  const desk = (u, v, w = 1.8, d = 0.9, color = 0xa57d50) => { solid(u, v, 0.74, w, 0.06, d, color); bx(u, v, 0.37, w - 0.15, 0.7, d - 0.15, 0x3a3f46); cb(u, v, w / 2, d / 2, 0, 0.8); };
  const monitor = (u, v, dv = 1, color = 0x2a7fa8) => { bx(u, v, 1.15, 0.7, 0.45, 0.05, DARK); gl(u, v - dv * 0.03, 1.15, 0.64, 0.4, 0.02, color); bx(u, v + dv * 0.02, 0.92, 0.1, 0.18, 0.1, DARK); };
  const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;

  // ---- floor, the shell with the door in the front wall, and a thick solid roof (a parapet round it, a collider as deep as the slab)
  bx(0, D / 2, 0.06, W + 0.8, 0.12, D + 0.8, 0x9a968c); bx(0, D / 2, 0.13, W - 0.4, 0.02, D - 0.4, S.floor);
  const dw = h.door.w;
  wall(-W / 2, 0, -dw / 2, 0); wall(dw / 2, 0, W / 2, 0); wall(-dw / 2, 0, dw / 2, 0, 3.3, H);
  wall(-W / 2, D, W / 2, D); wall(-W / 2, 0, -W / 2, D); wall(W / 2, 0, W / 2, D);
  bx(0, D / 2, H + ROOF / 2, W + 0.9, ROOF, D + 0.9, 0x6e7378); cb(0, D / 2, W / 2 + 0.45, D / 2 + 0.45, H - 0.1, H + ROOF);
  for (const [u, v, w, d] of [[0, -0.45, W + 1.1, 0.25], [0, D + 0.45, W + 1.1, 0.25], [-W / 2 - 0.45, D / 2, 0.25, D + 0.9], [W / 2 + 0.45, D / 2, 0.25, D + 0.9]]) bx(u, v, H + ROOF + 0.35, w, 0.7, d, S.trim);
  bx(0, D / 2, H + ROOF + 0.9, 3.2, 1.0, 2.4, 0xb5b8bb);                                          // a plant room on the roof
  { const o = F.P(0, 0), q = F.P(0, -1); hallFront(ctx, { x: o.x, z: o.z, Y, nx: q.x - o.x, nz: q.z - o.z, w: h.door.w, h: 3.3, signY: Y + H }); }          // lit entrance
  for (let k = 0; k < 4; k++) { const u = -W / 2 + 2.6 + k * (W - 5.2) / 3, p = F.P(u, -0.25); litPane(ctx, p.x, Y + 2.6, p.z, 1.3, 1.5, 0.03, ry); }   // lit panes (dark glass by day)
  for (let k = 0; k < 4; k++) { const u = -W / 2 + 2.6 + k * (W - 5.2) / 3; gl(u, -0.21, 2.6, 1.7, 1.9, 0.05, S.glass); gl(u, D + 0.21, 2.6, 1.7, 1.9, 0.05, S.glass); }
  for (let k = 0; k < 2; k++) { const v = 8 + k * 4.5; if (v < D - 1) { gl(-W / 2 - 0.21, v, 2.6, 0.05, 1.9, 1.5, S.glass); gl(W / 2 + 0.21, v, 2.6, 0.05, 1.9, 1.5, S.glass); } }
  // ---- the front: the company sign over the door, a canopy, and the steps
  bx(0, -1.6, 3.7, dw + 3.0, 0.22, 3.0, S.accent); for (const s of [-1, 1]) { bx(s * (dw / 2 + 1.3), -2.9, 1.85, 0.22, 3.7, 0.22, STEEL); cb(s * (dw / 2 + 1.3), -2.9, 0.15, 0.15, 0, 3.7); }
  bx(0, -1.3, 0.1, dw + 2.4, 0.2, 2.4, 0xc9c2b0);
  bx(0, -0.14, H - 0.1, W - 2, 1.5, 0.3, S.trim);
  sign([{ text: title, size: 130, color: '#ffffff' }, { text: sub, size: 44, color: key === 'khan' ? '#f0d9a0' : '#cfe3ee' }], W - 4, 1.4, 0, -0.32, H - 0.1, -1, { w: 1024, h: 150, bg: hex(S.accent === 0xd4af37 ? 0x2a2f38 : S.accent), border: '#e8e0c8' });

  // ---- reception and waiting hall (v 0 .. CORR)
  solid(-W / 4, 2.7, 0.55, 4.4, 1.1, 0.9, 0x5a3a20); bx(-W / 4, 2.7, 1.12, 4.6, 0.07, 1.1, 0x2b333b); monitor(-W / 4 + 1.0, 3.0, -1);
  sign([{ text: 'RECEPTION', size: 120, color: '#ffffff' }, { text: 'VISITORS PLEASE REGISTER', size: 40, color: '#f0d9a0' }], 3.4, 0.9, -W / 4, CORR - 0.2, 3.5, -1, { w: 1024, h: 270, bg: hex(S.accent === 0xd4af37 ? 0x2a2f38 : S.accent), border: '#e8e0c8' });
  for (const s of [-1, 1]) { solid(s * (W / 2 - 1.0), 3.6, 0.3, 0.8, 0.12, 2.0, WOOD); bx(s * (W / 2 - 0.55), 3.6, 0.7, 0.08, 0.7, 2.0, WOOD); for (const dz of [-0.5, 0.5]) { const p = F.P(s * (W / 2 - 1.0), 3.6 + dz); addSeat(p.x, p.z, Y, F.dir(-s, 0), 0.42); } }
  bx(W / 4 + 1.0, 1.4, 0.6, 0.9, 1.2, 0.9, 0x3a6a3a);
  // ---- the corridor wall (v = CORR) with a door into each room, and the partitions
  for (const r of h.rooms) {
    const dc = r.uc, gap = 1.6;
    wall(r.u0, CORR, dc - gap / 2, CORR, 0, H, S.wall, 0.25); wall(dc + gap / 2, CORR, r.u1, CORR, 0, H, S.wall, 0.25); wall(dc - gap / 2, CORR, dc + gap / 2, CORR, 2.5, H, S.wall, 0.25);
    if (r.u0 > -W / 2 + T + 0.1) wall(r.u0, CORR, r.u0, D - T, 0, H, S.wall, 0.25);
    sign([{ text: r.label, size: 74, color: '#ffffff' }], 2.2, 0.36, dc, CORR - 0.16, 3.1, -1, { w: 640, h: 118, bg: hex(S.trim) });
  }
  const [office, staff, accounts] = h.rooms, dv = D - 3.0;
  // the Director's office: executive desk, his leather chair, two visitor chairs, a map and the company shelf
  solid(office.uc, dv, 0.76, 2.4, 0.08, 1.1, 0x4a2f1b); bx(office.uc, dv, 0.38, 2.1, 0.7, 0.9, 0x2a1a0e); cb(office.uc, dv, 1.2, 0.55, 0, 0.8); monitor(office.uc + 0.6, dv + 0.2, -1);
  bx(office.uc - 0.5, dv - 0.05, 0.81, 0.5, 0.03, 0.35, 0xf2f2ee); bx(office.uc, dv + 0.55, 0.5, 0.7, 0.1, 0.7, 0x120c08); bx(office.uc, dv + 1.0, 1.0, 0.7, 1.0, 0.1, 0x120c08);
  for (const k of [-1, 1]) chair(office.uc + k * 0.8, dv - 1.9, 0, 1, 0x3a2a1c, 0.48);
  solid(office.u1 - 0.5, D - 1.6, 1.0, 0.5, 2.0, 2.4, 0x5a4a38); for (let k = 0; k < 4; k++) bx(office.u1 - 0.8, D - 1.6, 0.5 + k * 0.45, 0.06, 0.3, 2.1, [0xb5483a, 0x2a7fa8, 0xd9a441, 0x4a8a5a][k]);
  sign([{ text: key === 'nhidcl' ? 'LIDAR SURVEYS' : 'SURVEY WORK ORDERS', size: 70, color: '#1c2c4a' }, { text: key === 'nhidcl' ? 'ROAD CORRIDORS  -  REPORTS' : 'MINERAL AREAS  -  REPORTS  -  PAYMENTS', size: 34, color: '#444444' }], 2.6, 1.5, office.u0 + 0.3, dv, 2.2, 1, { w: 800, h: 470, bg: '#e8e2cc', border: hex(S.trim) });
  sign([{ text: title, size: 90, color: '#ffffff' }, { text: key === 'nhidcl' ? 'DGM' : 'DIRECTOR', size: 56, color: '#f0d9a0' }], 2.6, 0.7, office.uc, D - 0.24, 2.7, -1, { w: 640, h: 180, bg: hex(S.accent === 0xd4af37 ? 0x2a2f38 : S.accent), border: '#d4af37' });
  // the staff office: two workstations, a printer, filing
  for (const s of [-1, 1]) { desk(staff.uc + s * 1.3, D - 2.6, 1.7, 0.8); monitor(staff.uc + s * 1.3, D - 2.75, 1); chair(staff.uc + s * 1.3, D - 2.0, 0, -1); }
  solid(staff.uc, CORR + 1.2, 0.5, 0.8, 1.0, 0.6, 0x7a838c); solid(staff.u0 + 0.5, D - 3.4, 1.0, 0.5, 2.0, 1.4, 0x6a737d);
  // the accounts department: the accountant's desk with a cash box and a ledger, a safe, filing cabinets; the player stands in front and is paid
  solid(accounts.uc, dv, 0.76, 2.6, 0.08, 1.1, 0x6f5538); bx(accounts.uc, dv, 0.38, 2.3, 0.7, 0.9, 0x3a2a1c); cb(accounts.uc, dv, 1.3, 0.55, 0, 0.8); monitor(accounts.uc + 0.7, dv + 0.2, -1, 0x3a9a5a);
  bx(accounts.uc - 0.7, dv - 0.1, 0.85, 0.5, 0.09, 0.4, 0x2b333b); bx(accounts.uc - 0.1, dv - 0.15, 0.81, 0.4, 0.04, 0.3, 0xf2f2ee);
  chair(accounts.uc, dv + 1.0, 0, -1, 0x2c3e50);
  solid(accounts.u1 - 0.6, D - 1.0, 0.7, 1.0, 1.4, 0.8, 0x4a5a68); bx(accounts.u1 - 0.6, D - 1.42, 0.8, 0.5, 0.5, 0.04, 0xd4af37);
  for (let k = 0; k < 2; k++) solid(accounts.u0 + 0.5, D - 1.6 - k * 1.6, 0.9, 0.6, 1.8, 0.9, 0x6a737d);
  sign([{ text: 'ACCOUNTS', size: 100, color: '#ffffff' }, { text: 'PAYMENTS  -  INVOICES', size: 40, color: '#f0d9a0' }], 2.6, 0.8, accounts.uc, D - 0.24, 2.7, -1, { w: 640, h: 200, bg: '#1d3a2a', border: '#d4af37' });
  for (const [lu, lv] of [[-6, 3], [0, 3], [6, 3], [office.uc, 10], [staff.uc, 10], [accounts.uc, 10]]) if (lv < D - 0.5) gl(lu, lv, H - 0.1, 2.8, 0.05, 0.7, MOODS.biz.panel);
  // ---- interior lights: warm office white with the company's accent on the reception, lit day and night through the lamp pool
  const lampAt = (u, v, y, o) => { const p = F.P(u, v); return roomLamp(ctx, 'biz', p.x, Y + y, p.z, o); };
  for (const [lu, lv, k] of [[-5, 3, 1], [3, 3, 1], [office.uc, 10, 1], [staff.uc, 10, 0.9], [accounts.uc, 10, 1]]) if (lv < D - 0.5) lampAt(lu, lv, H - 0.6, { k });
  { const d = F.P(office.uc - 1.0, dv - 0.1); deskLamp(ctx, d.x, Y + 0.95, d.z, { k: 0.4, color: 0xffd9a0 }); }
  { const p = F.P(-W / 4, 3.0); ctx.glow.box(p.x, Y + 1.0, p.z, 2.4, 0.06, 0.05, S.accent, ry); const e = F.P(0, 0.35); exitSign(ctx, e.x, Y + 3.5, e.z, ry); }
  return h;
}
