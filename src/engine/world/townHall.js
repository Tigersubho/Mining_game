import { LAND_Y, CITY2 } from '../config.js';
import { heightAt } from './terrain.js';
import { addSeat } from './seats.js';
import { signMesh } from './textures.js';
import { hallFront, litPane } from './siteLights.js';
import { MOODS, roomLamp, exitSign, deskLamp, screenSpill, counterGlow } from './interiorLights.js';
import { BUILDINGS2 } from './city2Grid.js';

/**
 * The two TOWN HALLS, one per municipality, built from one builder with two different designs:
 *   city1  - a classical stone hall with a columned portico, a pediment and a cupola, on City 1's west block (x -105..-75, z 153..183)
 *   city2  - a modern terracotta-and-glass civic centre with a timber canopy and a clock tower, replacing the old shell of Guwahati's town hall
 * Each is a walk-in building: a reception and waiting hall, and behind it five rooms off a corridor: Administration, Records, City Administration,
 * the Meeting Room and the Mayor's office. Everything the gameplay needs (the Mayor's desk and chair, the reception, the doors, `inside`) is exported
 * in WORLD coordinates in HALLS[id]; z/x orientation follows each hall's own frame (u across the front, v from the door inwards).
 */
const H = 5.0, T = 0.4;
const SPEC = {
  city1: {
    id: 'city1', name: 'TOWN HALL', sub: 'CITY 1 MUNICIPAL CORPORATION', W: 26, D: 20, ry: 0, origin: { x: -90, z: 153 }, Y: LAND_Y, style: 'classical',
    wall: 0xe3dccb, trim: 0xc9c0a8, roof: 0x6a7480, accent: 0x1c2c4a, gold: 0xd4af37, floor: 0xc8bfa6, glass: 0x2b6f88,
  },
  city2: { id: 'city2', name: 'TOWN HALL', sub: 'GUWAHATI MUNICIPAL CORPORATION', W: 28, D: 16, style: 'modern', wall: 0xb9694a, trim: 0xe9dcc2, roof: 0x3d4a55, accent: 0x14523c, gold: 0xe0b45a, floor: 0xd4c7a8, glass: 0x4aa3c8 },
};
const hallSpec2 = () => {
  const s = BUILDINGS2.find((b) => b.id === 'hall'), Vx = -s.n[0], Vz = -s.n[1], D = SPEC.city2.D, ry = Math.atan2(Vx, Vz);
  return { ...SPEC.city2, ry, origin: { x: s.cx - Vx * D / 2, z: s.cz - Vz * D / 2 }, Y: heightAt(CITY2.x, CITY2.z), front: s.front };
};
const specOf = (id) => (id === 'city2' ? hallSpec2() : SPEC.city1);

/** a hall's frame: u across the front (to the right), v inwards from the door, world positions of local points */
function frame(sp) {
  const ux = Math.cos(sp.ry), uz = -Math.sin(sp.ry), vx = Math.sin(sp.ry), vz = Math.cos(sp.ry);
  const P = (u, v) => ({ x: sp.origin.x + u * ux + v * vx, z: sp.origin.z + u * uz + v * vz });
  const dir = (du, dv) => Math.atan2(du * ux + dv * vx, du * uz + dv * vz);          // a local direction -> the heading a person facing it has
  return { P, dir, ux, uz, vx, vz };
}
// rooms behind the corridor, as fractions of the interior width
const ROOMS = [{ id: 'admin', f: 0.24, label: 'ADMINISTRATION' }, { id: 'records', f: 0.16, label: 'RECORDS' }, { id: 'cityadmin', f: 0.18, label: 'CITY ADMINISTRATION' }, { id: 'meeting', f: 0.18, label: 'MEETING ROOM' }, { id: 'mayor', f: 0.24, label: "MAYOR'S OFFICE" }];
const CORR = 8;                           // the lobby band is this deep; the rooms start behind it

export const HALLS = {};
/** compute (once) the world-space facts of a hall */
export function hallOf(id) {
  if (HALLS[id]) return HALLS[id];
  const sp = specOf(id), F = frame(sp), W = sp.W, D = sp.D, iw = W - 2 * T;
  let u = -iw / 2; const rooms = ROOMS.map((r) => { const w = iw * r.f, q = { ...r, u0: u, u1: u + w, uc: u + w / 2, v0: CORR, v1: D - T }; u += w; return q; });
  const mayor = rooms[4], deskV = D - 3.0;
  const h = {
    id, sp, F, rooms, W, D, Y: sp.Y,
    door: { ...F.P(0, 0), w: 3.4 }, front: F.P(0, -2.4), stand: F.P(0, 3.0),
    reception: { desk: F.P(-W / 4, 5.2), clerk: { ...F.P(-W / 4, 6.2), h: F.dir(0, -1) }, stand: F.P(-W / 4, 3.8) },
    mayor: { name: sp.id, seat: F.P(mayor.uc, deskV + 0.5), desk: F.P(mayor.uc, deskV), stand: F.P(mayor.uc, deskV - 1.6), h: F.dir(0, -1), face: F.dir(0, 1), room: mayor },
    staff: [{ key: 'clerk1', room: rooms[0], u: rooms[0].uc - 1.2, v: D - 2.6 }, { key: 'clerk2', room: rooms[2], u: rooms[2].uc, v: D - 2.6 }],
    toLocal: (x, z) => { const dx = x - sp.origin.x, dz = z - sp.origin.z; return { u: dx * F.ux + dz * F.uz, v: dx * F.vx + dz * F.vz }; },
    inside: (x, z, pad = 0) => { const dx = x - sp.origin.x, dz = z - sp.origin.z, u2 = dx * F.ux + dz * F.uz, v2 = dx * F.vx + dz * F.vz; return Math.abs(u2) < W / 2 - pad && v2 > pad && v2 < D - pad; },
  };
  h.staff = h.staff.map((s) => ({ ...s, ...F.P(s.u, s.v), seat: F.P(s.u, s.v + 0.45), h: F.dir(0, -1) }));
  return (HALLS[id] = h);
}

export function buildTownHall(ctx, id) {
  const h = hallOf(id), sp = h.sp, F = h.F, { col, scene } = ctx, B = ctx.b[id === 'city2' ? 'city2' : 'city'], G = ctx.glow, Y = sp.Y, ry = sp.ry, W = h.W, D = h.D;
  const STEEL = 0x8b95a0, WOOD = 0x6b4a2b, DARK = 0x2a2f38, LEATHER = 0x3a2a1c;
  const bx = (u, v, y, w, hh, d, color, r = 0) => { const p = F.P(u, v); B.box(p.x, Y + y, p.z, w, hh, d, color, ry + r); };
  const cb = (u, v, hw, hd, y0, y1) => { const p = F.P(u, v); col.addBox(p.x, p.z, hw, hd, -ry, Y + y0, Y + y1); };
  const gl = (u, v, y, w, hh, d, color) => { const p = F.P(u, v); G.box(p.x, Y + y, p.z, w, hh, d, color, ry); };
  const solid = (u, v, y, w, hh, d, color) => { bx(u, v, y, w, hh, d, color); cb(u, v, w / 2, d / 2, y - hh / 2, y + hh / 2); };
  const wall = (u0, v0, u1, v1, y0 = 0, y1 = H, color = sp.wall, t = T) => { const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2, w = Math.max(t, Math.abs(u1 - u0)), d = Math.max(t, Math.abs(v1 - v0)); bx(cu, cv, (y0 + y1) / 2, w, y1 - y0, d, color); cb(cu, cv, w / 2, d / 2, y0 - 0.2, y1); };
  const sign = (lines, w, hh, u, v, y, facing, opts) => { const m = signMesh(lines, w, hh, opts); const p = F.P(u, v); m.position.set(p.x, Y + y, p.z); m.rotation.y = ry + (facing > 0 ? 0 : Math.PI); scene.add(m); };
  const chair = (u, v, du, dv, color = 0x2c3e50, hSeat = 0.5) => { bx(u, v, hSeat - 0.05, 0.55, 0.08, 0.55, color); bx(u - du * 0.26, v - dv * 0.26, hSeat + 0.3, du ? 0.08 : 0.55, 0.6, dv ? 0.08 : 0.55, color); bx(u, v, 0.25, 0.08, 0.5, 0.08, STEEL); addSeat(F.P(u, v).x, F.P(u, v).z, Y, F.dir(du, dv), hSeat); };
  const desk = (u, v, w = 1.8, d = 0.9, color = 0xa57d50) => { solid(u, v, 0.74, w, 0.06, d, color); bx(u, v, 0.37, w - 0.15, 0.7, d - 0.15, 0x3a3f46); cb(u, v, w / 2, d / 2, 0, 0.8); };
  const monitor = (u, v, dv = 1, color = 0x2a7fa8) => { bx(u, v, 1.15, 0.7, 0.45, 0.05, DARK); gl(u, v - dv * 0.03, 1.15, 0.64, 0.4, 0.02, color); bx(u, v + dv * 0.02, 0.92, 0.1, 0.18, 0.1, DARK); };

  // ---- floor, roof, the shell and the door
  bx(0, D / 2, 0.06, W + 0.8, 0.12, D + 0.8, 0x9a968c); bx(0, D / 2, 0.13, W - 0.4, 0.02, D - 0.4, sp.floor);
  bx(0, D / 2, H + 0.3, W + 1.2, 0.6, D + 1.2, sp.roof); cb(0, D / 2, W / 2 + 0.6, D / 2 + 0.6, H, H + 0.6);
  const dw = h.door.w;
  wall(-W / 2, 0, -dw / 2, 0); wall(dw / 2, 0, W / 2, 0); wall(-dw / 2, 0, dw / 2, 0, 3.4, H);
  wall(-W / 2, D, W / 2, D); wall(-W / 2, 0, -W / 2, D); wall(W / 2, 0, W / 2, D);
  for (let k = 0; k < 6; k++) { const u = -W / 2 + 2.2 + k * (W - 4.4) / 5; gl(u, -0.21, 2.6, 1.5, 2.2, 0.05, sp.glass); gl(u, D + 0.21, 2.6, 1.5, 2.2, 0.05, sp.glass); }
  for (let k = 0; k < 3; k++) { const v = 4 + k * (D - 6) / 2; gl(-W / 2 - 0.21, v, 2.6, 0.05, 2.2, 1.5, sp.glass); gl(W / 2 + 0.21, v, 2.6, 0.05, 2.2, 1.5, sp.glass); }

  { const o = F.P(0, 0), q = F.P(0, -1); hallFront(ctx, { x: o.x, z: o.z, Y, nx: q.x - o.x, nz: q.z - o.z, w: h.door.w, h: 3.3, signY: Y + H }); }          // lit entrance
  for (let k = 0; k < 6; k++) { const u = -W / 2 + 2.2 + k * (W - 4.4) / 5, p = F.P(u, -0.25); litPane(ctx, p.x, Y + 2.6, p.z, 1.1, 1.8, 0.03, ry); }   // lit panes (dark glass by day)
  // ---- the two designs of the front
  if (sp.style === 'classical') {
    for (let k = 0; k < 6; k++) { const u = -W / 2 + 2.4 + k * (W - 4.8) / 5; bx(u, -1.8, H / 2, 0.9, H, 0.9, sp.trim); bx(u, -1.8, 0.3, 1.2, 0.6, 1.2, sp.wall); bx(u, -1.8, H + 0.1, 1.2, 0.3, 1.2, sp.wall); cb(u, -1.8, 0.5, 0.5, 0, H); }
    bx(0, -1.2, H + 0.5, W - 1.2, 0.7, 3.2, sp.trim); bx(0, -1.2, H + 1.0, W - 3, 0.5, 2.6, sp.wall);
    for (let k = 0; k < 5; k++) bx(0, -1.2, H + 1.45 + k * 0.45, (W - 3.4) * (1 - k / 5.4), 0.5, 2.4, sp.wall);        // the pediment: stacked slabs narrowing to a point
    for (let k = 0; k < 4; k++) { bx(0, -2.6 - k * 0.45, 0.1 + k * 0.1, dw + 3.2 + k * 0.5, 0.2, 0.6, 0xbdb5a0); }     // steps
    bx(0, D / 2, H + 1.0, 4.4, 1.6, 4.4, sp.trim); bx(0, D / 2, H + 2.4, 3.2, 1.4, 3.2, sp.wall); const cp = F.P(0, D / 2); B.cone(cp.x, Y + H + 4.2, cp.z, 2.0, 2.2, 0x4a7a6a, 8); B.cyl(cp.x, Y + H + 5.8, cp.z, 0.06, 0.06, 1.4, sp.gold, 5);   // the cupola
    sign([{ text: sp.name, size: 120, color: '#1c2c4a' }, { text: sp.sub, size: 40, color: '#7a6a30' }], 12, 1.4, 0, -1.1 - 2.0, H + 2.0 + 0.2, -1, { w: 1024, h: 120, bg: '#e9e1cc', border: '#c9b46a' });
    for (const s of [-1, 1]) { const fp = F.P(s * (dw / 2 + 4.6), -3.4); B.cyl(fp.x, Y + 4.0, fp.z, 0.07, 0.09, 8, STEEL, 6); B.box(fp.x + F.ux * 0.7, Y + 7.4, fp.z + F.uz * 0.7, 1.4, 0.9, 0.04, s < 0 ? 0xff9933 : 0x1f6f3a, ry); }
  } else {
    bx(0, -1.6, H + 0.25, W + 2, 0.3, 4.4, 0x8a6a45); for (const s of [-1, 1]) for (let k = 0; k < 3; k++) { bx(s * (W / 2 + 0.6 - k * 7.5), -3.2, 2.5, 0.35, 5, 0.35, 0x6a4a2b); cb(s * (W / 2 + 0.6 - k * 7.5), -3.2, 0.2, 0.2, 0, 5); }   // a timber canopy on posts
    gl(0, -0.2, 2.3, W - 7, 3.6, 0.08, sp.glass); for (let k = -4; k <= 4; k++) bx(k * (W - 7) / 8, -0.28, 2.3, 0.1, 3.7, 0.1, 0x2a2f38);                      // the glass front with mullions
    bx(W / 2 - 3.2, D / 2, 9, 4.2, 18, 4.2, sp.wall); cb(W / 2 - 3.2, D / 2, 2.1, 2.1, 0, 18); bx(W / 2 - 3.2, D / 2, 18.4, 5, 0.8, 5, sp.trim); { const cp = F.P(W / 2 - 3.2, D / 2); B.cone(cp.x, Y + 20.2, cp.z, 3.0, 3.2, sp.roof, 4, ry + Math.PI / 4); }
    for (const [fu, fv, fr] of [[W / 2 - 3.2, D / 2 - 2.18, 0], [W / 2 - 3.2, D / 2 + 2.18, Math.PI], [W / 2 - 5.38, D / 2, -Math.PI / 2], [W / 2 - 1.02, D / 2, Math.PI / 2]]) { const p = F.P(fu, fv), m = signMesh([{ text: '12', size: 150, color: '#222222' }], 2.6, 2.6, { w: 256, h: 256, bg: '#f4f0e4', border: '#2a2f38' }); m.position.set(p.x, Y + 15.4, p.z); m.rotation.y = ry + fr + (fv < D / 2 ? Math.PI : 0); scene.add(m); }   // four clock faces
    sign([{ text: sp.name, size: 130, color: '#ffffff' }, { text: sp.sub, size: 42, color: '#f0d9a0' }], 13, 1.5, -W / 4, -0.34, H - 0.7, -1, { w: 1024, h: 118, bg: '#14523c', border: '#e0b45a' });
    for (let k = 0; k < 3; k++) { bx(-W / 2 + 3 + k * 3.2, -3.3, 0.35, 1.6, 0.7, 1.6, 0x7a8f62); }                                                              // planters
  }

  // ---- the reception and waiting hall (v 0 .. 8)
  solid(-W / 4, 5.2, 0.55, 6.2, 1.1, 0.9, 0x5a3a20); bx(-W / 4, 5.2, 1.12, 6.4, 0.07, 1.1, 0x2b333b); bx(-W / 4, 5.9, 0.9, 2.6, 0.04, 0.5, 0x3b3b3b); monitor(-W / 4 + 1.2, 5.55, -1);
  sign([{ text: 'RECEPTION', size: 120, color: '#ffffff' }, { text: 'ENQUIRIES  -  PERMITS  -  APPOINTMENTS', size: 40, color: sp.style === 'classical' ? '#d4af37' : '#f0d9a0' }], 4.2, 1.1, -W / 4, 7.7, 3.6, -1, { w: 1024, h: 270, bg: `#${sp.accent.toString(16).padStart(6, '0')}`, border: '#e8e0c8' });
  for (const s of [-1, 1]) for (const v of [2.2, 4.6]) { solid(s * (W / 2 - 1.1), v, 0.3, 0.8, 0.12, 1.8, WOOD); bx(s * (W / 2 - 0.6), v, 0.7, 0.08, 0.7, 1.8, WOOD); for (const dz of [-0.45, 0.45]) addSeat(F.P(s * (W / 2 - 1.1), v + dz).x, F.P(s * (W / 2 - 1.1), v + dz).z, Y, F.dir(-s, 0), 0.42); }   // benches along both side walls
  for (const s of [-1, 1]) bx(s * 4, 1.6, 0.6, 0.9, 1.2, 0.9, 0x3a6a3a);
  bx(W / 4, 3, 0.9, 3.4, 1.8, 0.1, 0x6b4a2b); gl(W / 4, 2.94, 1.1, 3.1, 1.5, 0.02, 0xe8e0c8); sign([{ text: 'NOTICES', size: 100, color: '#14523c' }], 3, 0.4, W / 4, 2.9, 2.1, 1, { w: 512, h: 70, bg: '#f4f0e4' });

  // ---- the corridor wall (v = 8) with a door into each room, the partitions, and the rooms' furniture
  let prev = -W / 2 + T;
  for (const r of h.rooms) {
    const dc = r.uc, dgap = 1.5;
    wall(r.u0, CORR, dc - dgap / 2, CORR, 0, H, sp.wall, 0.25); wall(dc + dgap / 2, CORR, r.u1, CORR, 0, H, sp.wall, 0.25); wall(dc - dgap / 2, CORR, dc + dgap / 2, CORR, 2.5, H, sp.wall, 0.25);
    if (r.u0 > -W / 2 + T + 0.1) wall(r.u0, CORR, r.u0, D - T, 0, H, sp.wall, 0.25);
    sign([{ text: r.label, size: 74, color: '#ffffff' }], 1.9, 0.34, dc, CORR - 0.16, 3.1, -1, { w: 640, h: 118, bg: `#${sp.accent.toString(16).padStart(6, '0')}` });
    prev = r.u1;
  }
  void prev;
  const [rAdmin, rRec, rCity, rMeet, rMayor] = h.rooms;
  // administration: four workstations
  for (const [i, [du, dv]] of [[-1.6, 10.8], [1.6, 10.8], [-1.6, 13.6], [1.6, 13.6]].entries()) { if (!(dv < D - 1.2)) continue; desk(rAdmin.uc + du, dv, 1.5, 0.8); monitor(rAdmin.uc + du, dv - 0.15, 1); chair(rAdmin.uc + du, dv + 0.8, 0, -1); void i; }
  // records: shelving along the walls and the back, binders in colours, a filing cabinet
  for (const [u0, v0, w, d] of [[rRec.u0 + 0.45, 12, 0.7, 5], [rRec.u1 - 0.45, 12, 0.7, 5], [rRec.uc, D - 0.7, rRec.u1 - rRec.u0 - 2, 0.6]]) { solid(u0 === rRec.uc ? rRec.uc : u0, v0, 1.1, w, 2.2, d, 0x5a6b78); for (let k = 0; k < 6; k++) bx(u0, v0 + (k - 2.5) * (d > w ? d / 6 : 0), 1.0 + (k % 3) * 0.6, w * 0.8, 0.4, d > w ? d / 7 : 0.4, [0xb5483a, 0x2a7fa8, 0xd9a441, 0x4a8a5a][k % 4]); }
  solid(rRec.uc, 10.2, 0.7, 0.8, 1.4, 0.6, 0x7a838c); sign([{ text: 'MUNICIPAL RECORDS', size: 80, color: '#ffffff' }], 1.8, 0.3, rRec.uc, D - 0.4, 2.6, -1, { w: 640, h: 100, bg: '#3a4a58' });
  // city administration: two desks, a planning table with a model, a wall map
  desk(rCity.uc - 0.9, 12.4, 1.6, 0.85); monitor(rCity.uc - 0.9, 12.25, 1); chair(rCity.uc - 0.9, 13.3, 0, -1); desk(rCity.uc + 0.9, 14.4, 1.6, 0.85, 0xc29a68); monitor(rCity.uc + 0.9, 14.25, 1); chair(rCity.uc + 0.9, 15.3, 0, -1, 0x5a3a4a);
  sign([{ text: 'CITY PLAN', size: 90, color: '#14523c' }, { text: 'STREETS  -  BRIDGES  -  SERVICES', size: 36, color: '#444444' }], 2.6, 1.6, rCity.uc, D - 0.34, 2.2, -1, { w: 640, h: 400, bg: '#f4f0e4', border: '#14523c' });
  // meeting room: a long table with eight chairs, a screen
  solid(rMeet.uc, 12.8, 0.74, 2.0, 0.08, 3.4, 0x6a4a2b); bx(rMeet.uc, 12.8, 0.37, 1.7, 0.7, 3.1, 0x3a2a1c);
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) chair(rMeet.uc + s * 1.3, 11.6 + k * 1.2, -s, 0, 0x34495e);
  chair(rMeet.uc, 14.9, 0, -1, 0x34495e); gl(rMeet.uc, D - 0.28, 2.3, 2.6, 1.4, 0.05, 0x1d3550); sign([{ text: 'COUNCIL MEETING', size: 80, color: '#ffffff' }], 2.2, 0.4, rMeet.uc, D - 0.3, 3.2, -1, { w: 640, h: 110, bg: '#1d3550' });
  // the Mayor's office: executive desk, the Mayor's chair behind it, two visitor chairs in front, monitor, maps and bridge plans on the walls, documents, flag, shelf
  const mu = rMayor.uc, dv = D - 3.0;
  solid(mu, dv, 0.76, 2.6, 0.08, 1.2, 0x4a2f1b); bx(mu, dv, 0.38, 2.3, 0.7, 1.0, 0x2a1a0e); cb(mu, dv, 1.3, 0.6, 0, 0.8); monitor(mu + 0.7, dv + 0.2, -1, 0x2a7fa8); bx(mu - 0.6, dv - 0.1, 0.81, 0.5, 0.03, 0.35, 0xf2f2ee); bx(mu - 0.2, dv + 0.15, 0.82, 0.3, 0.05, 0.4, 0x14523c);   // monitor, papers, a folder
  bx(mu + 0.1, dv + 0.45, 0.5, 0.7, 0.1, 0.7, 0x120c08); bx(mu + 0.1, dv + 0.9, 1.0, 0.7, 1.0, 0.1, 0x120c08);                                         // the Mayor's tall leather chair
  for (const k of [-1, 1]) chair(mu + k * 0.8, dv - 1.8, 0, 1, 0x3a2a1c, 0.48);
  sign([{ text: 'CITY INFRASTRUCTURE MAP', size: 70, color: '#14523c' }, { text: 'ROADS  -  BRIDGES  -  RAIL', size: 40, color: '#444444' }], 2.8, 1.8, rMayor.u0 + 0.35, dv + 0.6, 2.0, 1, { w: 800, h: 514, bg: '#e8e2cc', border: '#14523c' });
  sign([{ text: 'BRIDGE PLANS', size: 80, color: '#1c2c4a' }, { text: 'STRUCTURAL HEALTH PROJECTS', size: 38, color: '#444444' }], 2.4, 1.6, rMayor.u1 - 0.35, dv + 0.6, 2.0, -1, { w: 800, h: 534, bg: '#dfe8ee', border: '#1c2c4a' });
  solid(rMayor.u1 - 0.7, D - 1.0, 1.0, 1.1, 2.0, 0.4, 0x4a3a2a); for (let k = 0; k < 4; k++) bx(rMayor.u1 - 0.7, D - 1.25, 0.5 + k * 0.45, 1.0, 0.3, 0.1, [0xb5483a, 0x2a7fa8, 0xd9a441, 0x4a8a5a][k]);
  { const fp = F.P(rMayor.u0 + 0.7, D - 0.9); B.cyl(fp.x, Y + 1.2, fp.z, 0.04, 0.05, 2.4, STEEL, 6); B.box(fp.x + F.ux * 0.4, Y + 2.1, fp.z + F.uz * 0.4, 0.8, 0.5, 0.03, sp.style === 'classical' ? 0x1c2c4a : 0x14523c, ry); }
  bx(mu, D - 0.2, 2.5, 2.6, 0.8, 0.06, sp.accent); sign([{ text: "MAYOR'S OFFICE", size: 90, color: '#ffffff' }, { text: id === 'city2' ? 'GUWAHATI' : 'CITY 1', size: 56, color: '#f0d9a0' }], 2.4, 0.7, mu, D - 0.24, 2.6, -1, { w: 640, h: 180, bg: `#${sp.accent.toString(16).padStart(6, '0')}`, border: '#d4af37' });
  for (const [lu, lv] of [[-6, 3], [0, 3], [6, 3], [-8, 11], [-3, 11], [3, 11], [8, 11], [-8, 15], [0, 15], [8, 15]]) if (lv < D - 0.5) gl(lu, lv, H - 0.1, 3, 0.05, 0.7, MOODS.town.panel);
  // ---- interior lights: warm civic white, lit day and night through the lamp pool (see interiorLights.js)
  const lampAt = (u, v, y, o) => { const p = F.P(u, v); return roomLamp(ctx, 'town', p.x, Y + y, p.z, o); };
  for (const [lu, lv, k] of [[-7, 3, 1], [0, 3, 1], [7, 3, 1], [-4, 8.5, 0.8], [4, 8.5, 0.8]]) lampAt(lu, lv, H - 0.6, { k });          // the reception and waiting hall
  for (const r of h.rooms) lampAt(r.uc, (CORR + D) / 2, H - 0.6, { k: r.id === 'mayor' ? 1.1 : 0.9, color: r.id === 'mayor' ? 0xffdca0 : undefined });
  { const d = h.mayor.desk, dd = F.P(rMayor.uc - 1.0, dv - 0.1); deskLamp(ctx, dd.x, Y + 0.95, dd.z, { k: 0.45 }); screenSpill(ctx, 'town', d.x, Y + 1.5, d.z, { k: 0.2, range: 4 }); }   // the Mayor's desk
  { const p = F.P(-W / 4, 5.0); counterGlow(ctx, 'town', p.x, Y + 1.0, p.z, 2.4, ry); const e = F.P(0, 0.35); exitSign(ctx, e.x, Y + 3.6, e.z, ry); }
  return h;
}

/**
 * A walk from one world point to another INSIDE a hall, through the doors: out of a room by its own door into the corridor (the lobby band), along it,
 * into the other room by its door. Returns the world waypoints after the start (the last one is `to`). Pure: no scene needed.
 */
export function hallRoute(h, from, to) {
  const a = h.toLocal(from.x, from.z), b = h.toLocal(to.x, to.z), roomOf = (p) => (p.v > CORR ? h.rooms.find((r) => p.u >= r.u0 && p.u <= r.u1) ?? null : null);
  const ra = roomOf(a), rb = roomOf(b), pts = [];
  if (ra && ra !== rb) { pts.push([ra.uc, CORR + 1.0], [ra.uc, CORR - 1.0]); }
  if (rb && rb !== ra) { pts.push([rb.uc, CORR - 1.0], [rb.uc, CORR + 1.0]); }
  pts.push([b.u, b.v]);
  return pts.map(([u, v]) => h.F.P(u, v));
}
