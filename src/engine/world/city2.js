import * as THREE from 'three';
import { CELL as RCELL } from './roadAtlas.js';
import { addSeat } from './seats.js';
import { CITY2 } from '../config.js';
import { mulberry32 } from '../noise.js';
import { heightAt } from './terrain.js';
import { signMesh } from './textures.js';
import { buildTownHall } from './townHall.js';
import { buildBiz } from './bizHall.js';
import { lamp, treeSmall, bench, car, jersey, excavator, dumpTruck, container, cone, crate } from './props.js';
import { XS2, ZS2, STREET_W, AVENUE_W, RING, GATE2, BUILDINGS2, blockCentre, WORKS2, PLAZA2, NB, RING_R } from './city2Grid.js';
import { roadsidePlan } from './city2Plan.js';
import { HIGHWAY2 } from './layout.js';
import { shopPane, porchLight, PANE } from './cityLights.js';

const WALK = 0xc2bfb6, GRASS = 0x6aa357, LINE = 0xece8d8, YEL = 0xe8b92e, GRAVEL = 0x8c867a, WHITE = 0xf2f2ee, DARK = 0x22303c;
/** a point on a building's own frame: u along its wall, v out from its centre towards the street */
const at = (s, u, v) => [s.cx + u * Math.cos(s.ry) + v * Math.sin(s.ry), s.cz - u * Math.sin(s.ry) + v * Math.cos(s.ry)];
const THEME = {
  hotel: { bg: '#4a1d2b', fg: '#ffd9a0', border: '#d4af37' }, hospital: { bg: '#ffffff', fg: '#c42a1a', border: '#c42a1a' }, police: { bg: '#18284a', fg: '#ffffff', border: '#4a78c8' },
  fire: { bg: '#8a1f16', fg: '#ffffff', border: '#ffd23f' }, pharmacy: { bg: '#0f5a3a', fg: '#ffffff', border: '#8be0a8' }, bank: { bg: '#1c2a3a', fg: '#e8d28a', border: '#e8d28a' },
  hall: { bg: '#2a2f3a', fg: '#ffffff', border: '#c8c2b0' }, restaurant: { bg: '#4a1f14', fg: '#ffd9a0', border: '#ff9a4a' }, bakery: { bg: '#5a3a1c', fg: '#fff0c8', border: '#e0b060' },
  cafe: { bg: '#1d3a34', fg: '#e8fff0', border: '#7fd0b0' }, mall: { bg: '#1a2a4a', fg: '#ffffff', border: '#62d9ff' }, post: { bg: '#1b3a7a', fg: '#ffffff', border: '#e0c040' },
  garage: { bg: '#2a2a2e', fg: '#ffd23f', border: '#ffd23f' }, kiosk: { bg: '#5a2a40', fg: '#ffe0f0', border: '#ff90c0' }, tower: { bg: '#10202c', fg: '#bfe8ff', border: '#62d9ff' },
  apartment: { bg: '#2c2a24', fg: '#fff0d0', border: '#c8b080' }, diner: { bg: '#4a1f14', fg: '#ffe0a0', border: '#ff7a3a' }, shop: { bg: '#1d3a2c', fg: '#ffffff', border: '#7fd0a0' },
  motel: { bg: '#1c3040', fg: '#ffd23f', border: '#62d9ff' }, gas: { bg: '#8a1f16', fg: '#ffffff', border: '#ffd23f' },
};

/** a windowed shell: the same facade texture as City 1's buildings, turned to face its street */
function shell(ctx, rng, s, y, hOver = s.h, solid = true) {
  const g = new THREE.BoxGeometry(s.w, hOver, s.d), uv = g.attributes.uv, uo = Math.floor(rng() * 4) / 4;
  for (let v = 0; v < uv.count; v++) {
    const face = Math.floor(v / 4), u0 = uv.getX(v), v0 = uv.getY(v);
    if (face === 0 || face === 1) uv.setXY(v, u0 * (s.d / 12) + uo, v0 * (hOver / 14.4));
    else if (face === 4 || face === 5) uv.setXY(v, u0 * (s.w / 12) + uo, v0 * (hOver / 14.4));
    else uv.setXY(v, 0.004, 0.004);
  }
  const m = new THREE.Matrix4().makeRotationY(s.ry); m.setPosition(s.cx, y + hOver / 2, s.cz);
  ctx.buildings.add(g, m, s.color, 0.04);
  const top = y + hOver;
  ctx.b.city2.box(s.cx, top + 0.22, s.cz, s.w + 0.5, 0.44, s.d + 0.5, 0x8d8a82, s.ry);           // roof slab
  if (solid) ctx.col.addBox(s.cx, s.cz, s.w / 2, s.d / 2, -s.ry, -10, top);
  return top;
}

function sign(ctx, s, y, lines, w, h, kind, v = s.d / 2 + 0.1, u = 0) {
  const m = signMesh(lines, w, h, { w: 1024, h: Math.round(1024 * (h / w)), ...(THEME[kind] ?? {}) });
  const [x, z] = at(s, u, v); m.position.set(x, y, z); m.rotation.y = s.ry; ctx.scene.add(m);
  const th = THEME[kind], g0 = s.y0 ?? heightAt(CITY2.x, CITY2.z), nx = Math.sin(s.ry), nz = Math.cos(s.ry);
  porchLight(ctx, x + nx * 0.9, y, z + nz * 0.9, { color: th ? parseInt(th.fg.slice(1), 16) : 0xffe2a8, intensity: 24, range: 10, size: Math.min(7, w * 0.6), prio: 1.8, onAt: 0.08 });   // the sign's own glow
  if (!WALKIN && s.w >= 14 && LIT_FRONT.has(kind)) for (const sg of [-1, 1]) { const [px, pz] = at(s, sg * (s.w / 2 - 3.4), s.d / 2 + 0.08); shopPane(ctx, px, g0 + 1.6, pz, 3.6, 2.4, s.ry, PANE[(s.id.length + (sg > 0 ? 1 : 0)) % PANE.length]); }   // lit shop windows either side of the door
}
const LIT_FRONT = new Set(['restaurant', 'bakery', 'cafe', 'mall', 'pharmacy', 'bank', 'post', 'kiosk', 'apartment', 'hotel', 'diner', 'shop', 'motel', 'tower', 'cinema', 'hospital', 'clinic', 'police', 'gas']);

let WALKIN = false;   // while a walk-in building is dressed its doorway stays open: no door slab
function door(B, s, y, w = 2.2, h = 3.1, color = DARK, v = s.d / 2 + 0.03, u = 0) { if (WALKIN) return; const [x, z] = at(s, u, v); B.box(x, y + h / 2, z, w, h, 0.12, color, s.ry); B.lamps?.add({ x: x + Math.sin(s.ry) * 0.6, y: y + h + 0.5, z: z + Math.cos(s.ry) * 0.6, color: 0xffd9a0, intensity: 14, range: 8, onAt: 0.1, size: 2, prio: 2.2 }); }   // (a porch light over every door)
function awning(B, s, y, u, wd, color, v = s.d / 2 + 1.1, h = 3.3) {
  const [x, z] = at(s, u, v);
  B.box(x, y + h, z, wd, 0.12, 2.2, color, s.ry, 0.22);
  for (let k = -3; k <= 3; k += 2) { const [sx, sz] = at(s, u + (k * wd) / 8, v + 0.1); B.box(sx, y + h + 0.02, sz, wd / 8, 0.13, 2.2, WHITE, s.ry, 0.22); }
}
function table(B, x, z, y, rot = 0, umbrella = 0xe8b030) {
  B.cyl(x, y + 0.72, z, 0.45, 0.45, 0.06, 0xf0ece0, 8); B.cyl(x, y + 0.36, z, 0.05, 0.05, 0.72, 0x333333, 5);
  for (const [dx, dz] of [[0.75, 0], [-0.75, 0], [0, 0.75], [0, -0.75]]) { addSeat(x + dx, z + dz, y, Math.atan2(-dx, -dz), 0.45); B.box(x + dx, y + 0.42, z + dz, 0.4, 0.06, 0.4, 0x6b4a2b); } // chairs
  B.cyl(x, y + 1.3, z, 0.03, 0.03, 2.2, 0x555555, 5); B.cone(x, y + 2.45, z, 1.5, 0.45, umbrella, 8);
  void rot;
}
function terrace(B, s, y, lat = [-3, 3], colors = [0xe8b030, 0xc42a1a]) { lat.forEach((u, k) => { const [x, z] = at(s, u, s.d / 2 + 2.2); table(B, x, z, y, 0, colors[k % colors.length]); }); }
function roofUnits(B, rng, s, top, n = 2) { for (let k = 0; k < n; k++) { const [x, z] = at(s, (rng() - 0.5) * (s.w - 4), (rng() - 0.5) * (s.d - 4)); B.box(x, top + 1.1, z, 2.2, 1.3, 1.8, 0xb5b8bb, s.ry); } }
function fireTruck(B, col, x, z, ry, y) {
  B.box(x, y + 1.35, z, 2.5, 1.9, 7.2, 0xc42a1a, ry); B.box(x + Math.sin(ry) * 2.6, y + 2.45, z + Math.cos(ry) * 2.6, 2.4, 1.2, 2.0, 0xc42a1a, ry);
  B.box(x - Math.sin(ry) * 0.6, y + 2.5, z - Math.cos(ry) * 0.6, 0.5, 0.3, 6.2, 0xcfd3d6, ry); B.box(x, y + 0.55, z, 2.6, 0.3, 7.3, 0xeeeeee, ry);
  for (const sx of [-1.3, 1.3]) for (const sz of [-2.4, 2.4]) B.cyl(x + Math.cos(ry) * sx + Math.sin(ry) * sz, y + 0.55, z - Math.sin(ry) * sx + Math.cos(ry) * sz, 0.55, 0.55, 0.5, 0x1c1c1c, 10, ry, 0, Math.PI / 2);
  col.addBox(x, z, 1.4, 3.7, -ry, -5, y + 3, true);
}


// ================================================================== walk-in buildings (the public and commercial ones of the new districts)
const WALK_KINDS = new Set(['school', 'clinic', 'library', 'college', 'court', 'bank', 'post', 'bus', 'cinema', 'hospital', 'restaurant', 'bakery', 'cafe', 'pharmacy', 'mall']);
const CEIL = 4.6;
/**
 * A ground floor you can walk into: four walls with a doorway on the street side, a floor, a ceiling and the furniture of its kind (counters, desks, pews, shelves,
 * cinema seats, tables); the upper storeys are a solid block with the usual facade. Seats are registered (press 1 to sit).
 */
function walkInBuilding(ctx, rng, s, y) {
  const B = ctx.b.city2, G = ctx.glow, col = ctx.col, ry = s.ry, W = s.w, D = s.d, C = Math.min(CEIL, s.h - 0.5), gap = 3.2, T = 0.4;
  const P = (u, v) => at(s, u, v);
  const IN = ctx.interior(s.cx, s.cz, Math.hypot(W, D) / 2 + 55);                                  // furniture, floor and ceiling lights: a mesh of their own, drawn only near the building
  const bxS = (u, v, yc, w, h, d, color, rot = 0) => { const [x, z] = P(u, v); B.box(x, y + yc, z, w, h, d, color, ry + rot); };   // (the structure: part of the street's shared mesh)
  const bx = (u, v, yc, w, h, d, color, rot = 0) => { const [x, z] = P(u, v); IN.B.box(x, y + yc, z, w, h, d, color, ry + rot); };
  const cb = (u, v, hw, hd, y0, y1) => { const [x, z] = P(u, v); col.addBox(x, z, hw, hd, -ry, y + y0, y + y1); };
  const solid = (u, v, yc, w, h, d, color) => { bx(u, v, yc, w, h, d, color); cb(u, v, w / 2, d / 2, yc - h / 2, yc + h / 2); };
  const glowS = (u, v, yc, w, h, d) => { const [x, z] = P(u, v); (ctx.shop ?? G).box(x, y + yc, z, w, h, d, PANE[(Math.round(u * 3 + v * 5) & 7) % PANE.length], ry); };   // lit window panes: dark glass by day, a warm lit interior at night
  const glow = (u, v, yc, w, h, d, color) => { const [x, z] = P(u, v); IN.G.box(x, y + yc, z, w, h, d, color, ry); };
  const seat = (u, v, fu, fv, color = 0x2c3e50, hs = 0.46) => { const [x, z] = P(u, v), dx = fu * Math.cos(ry) + fv * Math.sin(ry), dz = -fu * Math.sin(ry) + fv * Math.cos(ry); addSeat(x, z, y, Math.atan2(dx, dz), hs); bx(u, v, hs - 0.04, 0.5, 0.08, 0.5, color); bx(u - fu * 0.24, v - fv * 0.24, hs + 0.28, fu ? 0.07 : 0.5, 0.55, fv ? 0.07 : 0.5, color); bx(u, v, 0.22, 0.07, 0.44, 0.07, 0x555a60); };
  const desk = (u, v, w = 1.4, d = 0.7, color = 0xa57d50) => solid(u, v, 0.74, w, 0.06, d, color);
  // ---- shell: floor, walls with the doorway in the front (street) wall, ceiling, solid upper block
  bx(0, 0, 0.06, W - 0.2, 0.12, D - 0.2, 0xcfc8b8);
  const wallC = (u, v, w, d, y0 = 0, y1 = C, color = s.color) => { bxS(u, v, (y0 + y1) / 2, w, y1 - y0, d, color); cb(u, v, w / 2, d / 2, y0 - 0.2, y1); };
  wallC(0, -D / 2 + T / 2, W, T); wallC(-W / 2 + T / 2, 0, T, D); wallC(W / 2 - T / 2, 0, T, D);
  wallC(-(W / 2 + gap / 2) / 2 - 0.0, D / 2 - T / 2, W / 2 - gap / 2, T); wallC((W / 2 + gap / 2) / 2, D / 2 - T / 2, W / 2 - gap / 2, T); wallC(0, D / 2 - T / 2, gap, T, 3.2, C);
  bxS(0, 0, C + 0.15, W, 0.3, D, 0xe9edf0); cb(0, 0, W / 2, D / 2, C, C + 0.3);                                     // the ceiling (and the floor of the solid block above)
  for (const u of [-W / 2 + 2.6, W / 2 - 2.6]) glowS(u, D / 2 + 0.03, 2.4, 1.8, 1.6, 0.05, 0x2b6f88);
  for (const v of [-D / 4, D / 4]) { glowS(-W / 2 - 0.03, v, 2.4, 0.05, 1.5, 1.8, 0x2b6f88); glowS(W / 2 + 0.03, v, 2.4, 0.05, 1.5, 1.8, 0x2b6f88); }
  for (const u of [-W / 4, W / 4]) glowS(u, -D / 2 - 0.03, 2.4, 1.8, 1.5, 0.05, 0x2b6f88);
  for (const [u, v] of [[-W / 4, -D / 4], [W / 4, -D / 4], [-W / 4, D / 5], [W / 4, D / 5]]) glow(u, v, C - 0.04, 2.6, 0.05, 0.6, 0xf4fbff);   // ceiling lights
  const top = shell(ctx, rng, s, y + C + 0.3, Math.max(0.5, s.h - C - 0.3), false); col.addBox(s.cx, s.cz, W / 2, D / 2, -ry, y + C + 0.3, top);
  // ---- the furniture of each kind (u across, v from the back wall (-D/2) to the front (+D/2); a person at the back faces +v)
  const back = -D / 2 + T, k = s.kind, rows = (n, f) => { for (let r = 0; r < n; r++) f(r); };
  const counter = (v = back + 1.6, w = Math.min(W - 5, 9)) => { solid(0, v, 0.55, w, 1.1, 0.8, 0x5a3a20); bx(0, v, 1.12, w + 0.2, 0.07, 1.0, 0x2b333b); };
  if (k === 'school' || k === 'college') {
    glow(0, back + 0.05, 1.9, Math.min(W - 6, 8), 1.2, 0.05, 0x1f4a34); desk(0, back + 1.4, 1.8, 0.8, 0x8a5a2b); seat(0, back + 2.1, 0, 1, 0x34495e);
    rows(3, (r) => { for (let c = -2; c <= 2; c++) { const u = c * 2.0, v = back + 3.6 + r * 1.9; if (Math.abs(u) < W / 2 - 1.2 && v < D / 2 - 3.5) { desk(u, v, 1.1, 0.6); seat(u, v + 0.7, 0, -1, 0x2c6e8a); } } });
  } else if (k === 'library') {
    for (const sx of [-1, 1]) { solid(sx * (W / 2 - 1.1), 0, 1.1, 0.5, 2.2, D - 5, 0x5a4a38); for (let b = 0; b < 8; b++) bx(sx * (W / 2 - 1.1 + (sx > 0 ? -0.26 : 0.26)), -D / 2 + 3 + b * ((D - 7) / 7), 1.0 + (b % 3) * 0.5, 0.05, 0.4, 0.5, [0xb5483a, 0x2a7fa8, 0xd9a441, 0x4a8a5a][b % 4]); }
    rows(2, (r) => { const v = back + 3.5 + r * 3.4; solid(0, v, 0.74, 3.0, 0.07, 1.1, 0x8a5a2b); for (const [u, f] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) seat(u, v + f * 0.95, 0, -f, 0x6b4a2b); });
    counter(D / 2 - 1.8, 4);
  } else if (k === 'court') {
    solid(0, back + 1.2, 0.3, W - 6, 0.6, 2.2, 0x7a5a38); solid(0, back + 1.4, 1.05, 4.5, 0.9, 1.1, 0x4a2f1b); seat(0, back + 0.8, 0, 1, 0x1a1a1c, 0.6);
    rows(4, (r) => { for (const sx of [-1, 1]) { const v = back + 4.2 + r * 1.6, u = sx * 3.2; solid(u, v, 0.3, 4.2, 0.1, 0.6, 0x6b4a2b); bx(u, v - 0.3, 0.7, 4.2, 0.7, 0.08, 0x6b4a2b); for (const d of [-1.3, 0, 1.3]) addSeat(P(u + d, v)[0], P(u + d, v)[1], y, Math.atan2(Math.sin(ry) * 1, Math.cos(ry) * 1) * 0 + Math.atan2(-Math.sin(ry), Math.cos(ry)) * 0 + Math.atan2(Math.sin(ry) * -1, Math.cos(ry) * -1) * 0 + Math.atan2(-(-Math.sin(ry)) * 0 + (Math.sin(ry)) * -1, (Math.cos(ry)) * -1), 0.42); } });
  } else if (k === 'cinema') {
    glow(0, back + 0.05, 2.3, W - 4, 2.6, 0.05, 0xdfe9f4);
    rows(5, (r) => { for (let c = -Math.floor((W - 5) / 2); c <= Math.floor((W - 5) / 2); c++) { const u = c * 1.0, v = back + 3.4 + r * 1.5; if (v < D / 2 - 2.8) seat(u, v, 0, -1, r % 2 ? 0x7a1f2b : 0x8a2a36, 0.46 + r * 0.04); } });
    solid(W / 2 - 1.6, D / 2 - 1.6, 0.55, 2.4, 1.1, 0.8, 0x2b333b);
  } else if (k === 'clinic' || k === 'hospital') {
    counter(back + 1.7, Math.min(W - 6, 8)); for (let c = -2; c <= 2; c++) seat(c * 1.4, D / 2 - 3.0, 0, -1, 0x3a7a8a); for (let c = -2; c <= 2; c++) seat(c * 1.4, D / 2 - 4.4, 0, 1, 0x3a7a8a);
    for (const sx of [-1, 1]) solid(sx * (W / 2 - 1.6), -D / 6, 0.6, 1.0, 0.5, 2.0, 0xf4f6f8);
  } else if (k === 'bus') {
    counter(back + 1.6, 6); glow(W / 2 - 0.5, 0, 2.0, 0.05, 1.2, 4, 0x1d3a5a);
    rows(3, (r) => { for (const sx of [-1, 1]) { const v = back + 3.8 + r * 2.0, u = sx * 4; solid(u, v, 0.3, 3.2, 0.1, 0.6, 0x6a7078); for (const d of [-1, 1]) addSeat(P(u + d, v)[0], P(u + d, v)[1], y, Math.atan2(-Math.sin(ry) * 0 + Math.sin(ry), Math.cos(ry)) * 0 + Math.atan2(Math.sin(ry), Math.cos(ry)), 0.42); } });
  } else if (k === 'restaurant' || k === 'cafe' || k === 'bakery') {
    counter(back + 1.5, Math.min(W - 4, 7)); bx(0, back + 0.5, 1.4, Math.min(W - 4, 7), 1.4, 0.4, 0x6a4a2b);
    const n = Math.max(2, Math.floor((W - 3) / 3.2)); rows(2, (r) => { for (let c = 0; c < n; c++) { const u = (c - (n - 1) / 2) * 3.2, v = back + 4.0 + r * 3.2; if (v < D / 2 - 2.2) { solid(u, v, 0.72, 0.9, 0.06, 0.9, 0xf0ece0); cb(u, v, 0.45, 0.45, 0, 0.8); for (const [du, dv, fu, fv] of [[0.8, 0, -1, 0], [-0.8, 0, 1, 0]]) seat(u + du, v + dv, fu, fv, 0x6b4a2b, 0.45); } } });
  } else if (k === 'mall') {
    rows(3, (r) => { const v = back + 3.2 + r * 3.4; for (const sx of [-1, 1]) { solid(sx * (W / 4), v, 0.9, W / 2 - 3, 1.8, 0.7, 0x7a838c); for (let b = 0; b < 6; b++) bx(sx * (W / 4), v + 0.4, 0.5 + (b % 3) * 0.55, W / 2 - 3.4, 0.35, 0.05, [0xe8b030, 0xc42a1a, 0x2f8a6a, 0x2a7fa8][b % 4]); } });
    for (const u of [-W / 4, W / 4]) solid(u, D / 2 - 2.0, 0.55, 3.2, 1.1, 0.8, 0x2b333b);
  } else { counter(back + 1.6); for (let c = -1; c <= 1; c++) seat(c * 1.6, D / 2 - 3.2, 0, -1); }   // bank, post office, pharmacy: a service counter and a waiting row
  return top;
}

/** the dressing of each kind of City 2 building (what makes a hospital look like one) */
const T = (s, d) => (s.id.startsWith('n_') ? s.name : d);   // the new buildings carry their own names on their signs
const DRESS = {
  hotel(ctx, s, y, top, rng) {
    const B = ctx.b.city2;
    { const [cx, cz] = at(s, 0, s.d / 2 + 2.2); B.box(cx, y + 3.8, cz, 14, 0.4, 4.6, 0xd4af37, s.ry); }                       // entrance canopy
    for (const u of [-6, 6]) { const [x, z] = at(s, u, s.d / 2 + 3.9); B.cyl(x, y + 1.9, z, 0.2, 0.2, 3.8, 0xe8e0c8, 8); }
    door(B, s, y, 4, 3.4, 0x2a2018); sign(ctx, s, y + 6.2, [{ text: T(s, 'GRAND HOTEL'), size: 150 }, { text: '5 STAR', size: 70 }], 12, 3.2, 'hotel');
    sign(ctx, s, top - 3, [{ text: T(s, 'GRAND HOTEL'), size: 150 }], 14, 2.6, 'hotel', s.d / 2 + 0.12);
    const [bx, bz] = s.block;                                                                      // pool garden on the far side of the block
    B.box(bx - 10, y + 0.06, bz, 11, 0.1, 14, 0xe4e0d4); B.box(bx - 10, y + 0.12, bz, 9, 0.06, 12, 0x3ab0e0);
    for (const dz of [-5, -2, 2, 5]) B.box(bx - 14.4, y + 0.3, bz + dz, 0.8, 0.12, 1.9, 0xf0f0f0);
    for (const [dx, dz] of [[-15.5, -8.5], [-15.5, 8.5], [-5, -9.5], [-5, 9.5]]) treeSmall(B, ctx.col, bx + dx, bz + dz, y, 1.1);
    ctx.flats.walk.rect(bx - 17, bz - 17, bx - 3, bz + 17, y + 0.045, GRASS);
  },
  hospital(ctx, s, y, top) {
    const B = ctx.b.city2;
    door(B, s, y, 6, 3.4, 0x6fa8c0); sign(ctx, s, y + 5.4, [{ text: T(s, 'ST. MARY HOSPITAL'), size: 130 }, { text: 'EMERGENCY 24h', size: 80 }], 14, 2.8, 'hospital');
    const [cx, cz] = at(s, 0, 0); B.box(cx, top + 0.7, cz, 1.2, 0.3, 4.6, 0xc42a1a, s.ry); B.box(cx, top + 0.7, cz, 4.6, 0.3, 1.2, 0xc42a1a, s.ry);   // roof cross
    const [hx, hz] = at(s, 9, -2); B.cyl(hx, top + 0.6, hz, 3.4, 3.4, 0.16, 0x3a3f46, 16); B.box(hx - 0.8, top + 0.72, hz, 0.4, 0.05, 2.6, WHITE, s.ry); B.box(hx + 0.8, top + 0.72, hz, 0.4, 0.05, 2.6, WHITE, s.ry); B.box(hx, top + 0.72, hz, 1.6, 0.05, 0.4, WHITE, s.ry);   // helipad
    const [ax, az] = at(s, -9, s.d / 2 + 4.6); B.box(ax, y + 1.3, az, 2.2, 2.0, 5.2, WHITE, s.ry + Math.PI / 2); B.box(ax, y + 1.9, az, 2.25, 0.35, 5.25, 0xc42a1a, s.ry + Math.PI / 2);   // ambulance
  },
  police(ctx, s, y) {
    const B = ctx.b.city2;
    door(B, s, y, 2.6); sign(ctx, s, y + 4.6, [{ text: T(s, 'POLICE'), size: 170 }], 6, 1.8, 'police'); B.box(s.cx, y + 7, s.cz, s.w + 0.2, 0.5, s.d + 0.2, 0x2a4a8a, s.ry);
    [-4, 4].forEach((u, k) => { const [x, z] = at(s, u, s.d / 2 + 5); car(B, ctx.col, x, z, s.ry + Math.PI, k ? 0xf2f2f2 : 0x1c3a7a, y); B.box(x, y + 1.75, z, 1.2, 0.18, 0.4, k ? 0xff3030 : 0x3060ff, s.ry); });
  },
  fire(ctx, s, y) {
    const B = ctx.b.city2;
    for (const u of [-3.2, 3.2]) door(B, s, y, 3.8, 4.2, 0xe8e0d0, s.d / 2 + 0.03, u);
    sign(ctx, s, y + 6.1, [{ text: T(s, 'FIRE STATION'), size: 140 }], 9, 1.8, 'fire'); const [x, z] = at(s, 0, s.d / 2 + 5.2); fireTruck(B, ctx.col, x, z, s.ry, y);
    const [tx, tz] = at(s, 5.2, -s.d / 2 + 2); B.box(tx, y + s.h + 2.5, tz, 2.2, 5, 2.2, 0xa83a2e, s.ry);   // hose tower
  },
  hall(ctx, s, y, top) {
    const B = ctx.b.city2;
    for (let k = -3; k <= 3; k++) { const [x, z] = at(s, k * 3.4, s.d / 2 + 1.5); B.cyl(x, y + 4, z, 0.45, 0.5, 8, 0xefe9da, 10); ctx.col.addCircle(x, z, 0.5, -5, y + 8); }
    const [px, pz] = at(s, 0, s.d / 2 + 1.5); B.box(px, y + 8.4, pz, 24, 1, 3.4, 0xe4dccb, s.ry); B.box(px, y + 0.3, pz + 0, 24, 0.6, 3.6, 0xd0c8b4, s.ry);
    door(B, s, y, 4, 4.4, 0x3a2a1c, s.d / 2 + 0.03); sign(ctx, s, y + 10.4, [{ text: T(s, 'TOWN HALL'), size: 160 }], 10, 2.2, 'hall', s.d / 2 + 0.12);
    const [fx, fz] = at(s, 14, s.d / 2 + 3); B.cyl(fx, y + 4.5, fz, 0.07, 0.1, 9, 0xd0d0d0, 6); B.box(fx + 0.7, y + 8.2, fz, 1.4, 0.9, 0.04, 0xe8742a, s.ry);
    const [cx, cz] = at(s, 0, 0); B.cone(cx, top + 2.1, cz, 3, 3.6, 0x6a7a8a, 8);
  },
  bank(ctx, s, y) {
    const B = ctx.b.city2;
    for (const u of [-3, 3]) { const [x, z] = at(s, u, s.d / 2 + 1.2); B.cyl(x, y + 3, z, 0.35, 0.4, 6, 0xeee8d8, 10); }
    door(B, s, y, 2.4); sign(ctx, s, y + 7.2, [{ text: T(s, 'CITY BANK'), size: 150 }], 7, 1.8, 'bank');
  },
  restaurant(ctx, s, y, top, rng) {
    const B = ctx.b.city2;
    door(B, s, y, 2.4); awning(B, s, y, 0, 10, 0xc42a1a); sign(ctx, s, y + 5.3, [{ text: T(s, 'SPICE GARDEN'), size: 150 }, { text: 'RESTAURANT', size: 80 }], 8, 2, 'restaurant');
    terrace(B, s, y, [-4, 0, 4]); const [kx, kz] = at(s, -4, -s.d / 2 - 0.4); B.cyl(kx, top + 2.4, kz, 0.4, 0.5, 3.6, 0x555555, 8); roofUnits(B, rng, s, top, 1);
  },
  bakery(ctx, s, y) {
    const B = ctx.b.city2;
    door(B, s, y, 2.2); awning(B, s, y, 0, 8, 0xe0a030); sign(ctx, s, y + 4.8, [{ text: T(s, 'GOLDEN CRUST'), size: 140 }, { text: 'BAKERY', size: 80 }], 7, 1.8, 'bakery');
    terrace(B, s, y, [-3, 3], [0xe0a030]); const [x, z] = at(s, 3.6, s.d / 2 + 0.7); B.box(x, y + 0.5, z, 2.4, 1, 0.8, 0xc8924a, s.ry);   // the bread counter
  },
  cafe(ctx, s, y) {
    const B = ctx.b.city2;
    door(B, s, y, 2.0); awning(B, s, y, 0, 8, 0x2f8a6a); sign(ctx, s, y + 4.3, [{ text: T(s, 'CAFE LUNA'), size: 160 }], 6, 1.6, 'cafe');
    terrace(B, s, y, [-2.6, 2.6], [0x2f8a6a, 0xe8e0c8]);
  },
  mall(ctx, s, y, top, rng) {
    const B = ctx.b.city2;
    { const [gx, gz] = at(s, 0, s.d / 2 + 0.2); B.box(gx, y + 2.4, gz, s.w - 3, 4.4, 0.3, 0x1a3550, s.ry); }                       // glass shop fronts
    for (const u of [-9, 0, 9]) awning(B, s, y, u, 8, [0xe8b030, 0xc42a1a, 0x2f8a6a][Math.round(u / 9) + 1], s.d / 2 + 1.1, 4.6);
    door(B, s, y, 4.4, 3.4, 0x0f2234); sign(ctx, s, y + 8, [{ text: T(s, 'HAVEN MARKET'), size: 150 }, { text: 'FOOD - FASHION - FRESH', size: 66 }], 14, 3.2, 'mall');
    roofUnits(B, rng, s, top, 3);
  },
  pharmacy(ctx, s, y) {
    const B = ctx.b.city2;
    door(B, s, y, 2.4, 3, 0x8fc8b0); sign(ctx, s, y + 4.4, [{ text: T(s, 'PHARMACY'), size: 150 }], 6, 1.6, 'pharmacy');
    const [x, z] = at(s, 4.2, s.d / 2 + 0.3); B.box(x, y + 5.4, z, 0.2, 1.8, 0.2, 0x1c9a5a, s.ry); B.box(x, y + 5.4, z, 1.8, 0.2, 0.2, 0x1c9a5a, s.ry);
  },
  tower(ctx, s, y, top) {
    const B = ctx.b.city2;
    door(B, s, y, 3.2, 3.6, 0x16222c); sign(ctx, s, y + 5.2, [{ text: s.name, size: 110 }], 8, 1.8, 'tower');
    B.box(s.cx, top + 1, s.cz, s.w - 3, 2, s.d - 3, 0x6e7378, s.ry); B.cyl(s.cx, top + 6, s.cz, 0.08, 0.14, 9, 0xcfcfcf, 5);
  },
  apartment(ctx, s, y, top, rng) {
    const B = ctx.b.city2;
    door(B, s, y, 2.6, 3.2, 0x2a2018); sign(ctx, s, y + 4.6, [{ text: T(s, 'HARBOUR VIEW'), size: 120 }, { text: 'APARTMENTS', size: 90 }], 7, 1.8, 'apartment');
    for (let f = 1; f < 8; f++) for (const u of [-4.5, 0, 4.5]) { const [x, z] = at(s, u, s.d / 2 + 0.6); B.box(x, y + f * 3.7 + 0.5, z, 2.6, 0.12, 1.2, 0xb8b0a0, s.ry); }   // balconies
    const [tx, tz] = at(s, 3, -2); B.cyl(tx, top + 2, tz, 1.3, 1.3, 2.6, 0x8a6a45, 10); B.cone(tx, top + 3.8, tz, 1.5, 1.0, 0x5d4630, 10); roofUnits(B, rng, s, top, 1);
  },
  garage(ctx, s, y) {
    const B = ctx.b.city2;
    for (const u of [-3.3, 3.3]) door(B, s, y, 4.6, 3.8, 0x4a4f56, s.d / 2 + 0.03, u);
    sign(ctx, s, y + 5.2, [{ text: T(s, 'CITY AUTO REPAIR'), size: 100 }], 9, 1.5, 'garage');
    const [x, z] = at(s, -3.3, s.d / 2 + 4); car(B, ctx.col, x, z, s.ry, 0xc0392b, y);
    for (let k = 0; k < 4; k++) { const [tx, tz] = at(s, 6 + (k % 2) * 0.1, s.d / 2 + 1.4 + k * 0.0); B.cyl(tx, y + 0.3 + k * 0.45, tz, 0.5, 0.5, 0.4, 0x1c1c1c, 10); }
  },
  post(ctx, s, y) {
    const B = ctx.b.city2;
    door(B, s, y, 3.4, 3.2, 0x1b2a4a); sign(ctx, s, y + 5, [{ text: T(s, 'POST OFFICE'), size: 140 }], 9, 1.8, 'post'); B.box(s.cx, y + s.h - 0.8, s.cz, s.w + 0.2, 0.7, s.d + 0.2, 0x2a4d8f, s.ry);
    const [x, z] = at(s, 8.5, s.d / 2 + 1.8); B.box(x, y + 0.9, z, 0.7, 1.4, 0.7, 0x1b3a7a, s.ry); B.cyl(x, y + 1.62, z, 0.35, 0.35, 0.7, 0x1b3a7a, 8, s.ry, 0, Math.PI / 2);
  },
  kiosk(ctx, s, y) {
    const B = ctx.b.city2;
    awning(B, s, y, 0, 6.4, 0xe8517a, s.d / 2 + 1.1, 2.8); sign(ctx, s, y + 3.2, [{ text: T(s, 'FLOWERS'), size: 150 }], 4.4, 1, 'kiosk');
    for (let k = -2; k <= 2; k++) { const [x, z] = at(s, k * 1.1, s.d / 2 + 1.0); B.cyl(x, y + 0.3, z, 0.3, 0.25, 0.6, 0x7a5a3a, 8); B.sph(x, y + 0.85, z, 0.32, [0xe8517a, 0xf2c230, 0xffffff, 0xb05ac8, 0xe8517a][k + 2], 1, 1, 1, 0); }
  },
};

Object.assign(THEME, {
  school: { bg: '#5a1f14', fg: '#ffe9b0', border: '#e3c46a' }, college: { bg: '#1c2c4a', fg: '#f0e6c8', border: '#c9b46a' }, library: { bg: '#2c3a2c', fg: '#f4f0dc', border: '#b8c89a' },
  court: { bg: '#2a2f3a', fg: '#ffffff', border: '#d4af37' }, warehouse: { bg: '#2a3138', fg: '#ffd23f', border: '#ffd23f' }, factory: { bg: '#3a2a22', fg: '#ffffff', border: '#ff9a3a' },
  bus: { bg: '#103a5a', fg: '#ffffff', border: '#62d9ff' }, cinema: { bg: '#2a1a3a', fg: '#ffe0f0', border: '#e86ad0' }, clinic: { bg: '#e8f0f4', fg: '#1c6a8a', border: '#1c6a8a' },
});
const BAY_COLOURS = [0x2471a3, 0xecf0f1, 0x27ae60, 0xc0392b, 0xf1c40f, 0x7f8c8d];
/** a parking area behind a building: asphalt, painted bays and some parked cars */
function parking(ctx, s, y, n = 4, v0 = -s.d / 2 - 5.2) {
  const B = ctx.b.city2, ew = Math.abs(s.n[0]) > Math.abs(s.n[1]);
  { const [x, z] = at(s, 0, v0); ctx.flats.walk.rect(x - (ew ? 3.4 : (n * 3.4) / 2 + 0.6), z - (ew ? (n * 3.4) / 2 + 0.6 : 3.4), x + (ew ? 3.4 : (n * 3.4) / 2 + 0.6), z + (ew ? (n * 3.4) / 2 + 0.6 : 3.4), y + 0.05, 0x55585c); }
  for (let k = 0; k <= n; k++) { const [x, z] = at(s, (k - n / 2) * 3.4, v0); ctx.flats.mark.rect(ew ? x - 2.6 : x - 0.06, ew ? z - 0.06 : z - 2.6, ew ? x + 2.6 : x + 0.06, ew ? z + 0.06 : z + 2.6, y + 0.09, 0xe8e8e0); }
  for (const sg of [-1, 1]) { const [lx, lz] = at(s, sg * ((n * 3.4) / 2 + 1.4), v0); lamp(B, ctx.glow, ctx.col, lx, lz, y, { h: 5.5, arm: 1.0, ry: Math.atan2(-s.n[0], -s.n[1]) }); }   // lot lamps at both ends
  for (let k = 0; k < n; k += 1) if ((k * 7 + s.id.length) % 5 < 2) { const [x, z] = at(s, (k - (n - 1) / 2) * 3.4, v0); car(B, ctx.col, x, z, s.ry + Math.PI / 2, BAY_COLOURS[(k + s.id.length) % BAY_COLOURS.length], y); }
}
Object.assign(DRESS, {
  school(ctx, s, y, top) {
    const B = ctx.b.city2;
    door(B, s, y, 4.4, 3.2, 0x8a3a2a); sign(ctx, s, y + 5.2, [{ text: T(s, 'SCHOOL'), size: 110 }, { text: 'LEARN  -  GROW  -  SUCCEED', size: 56 }], 12, 2.2, 'school');
    const [fx, fz] = at(s, -s.w / 2 + 1.5, s.d / 2 + 3); B.cyl(fx, y + 4.5, fz, 0.07, 0.1, 9, 0xd0d0d0, 6); B.box(fx + 0.7, y + 8.2, fz, 1.4, 0.9, 0.04, 0xff9933, s.ry);
    const [cx, cz] = at(s, 0, 0); B.box(cx, top + 1.4, cz, 3, 2.8, 3, 0xb9a98c, s.ry); B.cone(cx, top + 4.0, cz, 2.4, 2.2, 0x8a3a2a, 4, s.ry + Math.PI / 4);   // the bell tower
    const [px, pz] = at(s, 0, -s.d / 2 - 7);                                                                                          // a playground behind: slide, seesaw, climbing frame
    B.box(px - 4, y + 1.0, pz, 0.3, 2.0, 2.6, 0xe34a3a, s.ry); B.box(px - 4, y + 1.0, pz + 1.9, 0.3, 0.2, 2.6, 0xe8b030, s.ry, 0.5); ctx.col.addBox(px - 4, pz + 0.6, 0.3, 1.6, -s.ry, -5, y + 2);
    B.box(px, y + 0.5, pz, 3.2, 0.12, 0.35, 0x2f8a6a, s.ry, 0.0); B.box(px, y + 0.28, pz, 0.3, 0.5, 0.3, 0x555555, s.ry);
    for (const dx of [3, 5]) for (const dz of [-1, 1]) B.cyl(px + dx, y + 1.1, pz + dz, 0.08, 0.08, 2.2, 0x3a6ab0, 6);
    B.box(px + 4, y + 2.2, pz, 2.4, 0.1, 2.2, 0x3a6ab0, s.ry); ctx.col.addBox(px + 4, pz, 1.2, 1.1, 0, -5, y + 2.3);
    parking(ctx, s, y, 3, -s.d / 2 - 13);
  },
  college(ctx, s, y, top) {
    const B = ctx.b.city2;
    for (let k = -2; k <= 2; k++) { const [x, z] = at(s, k * 3.2, s.d / 2 + 1.7); B.cyl(x, y + 3.4, z, 0.5, 0.55, 6.8, 0xefe6d0, 10); ctx.col.addCircle(x, z, 0.55, -5, y + 7); }
    { const [x, z] = at(s, 0, s.d / 2 + 1.7); B.box(x, y + 7.2, z, 17, 0.8, 3, 0xe4dccb, s.ry); }
    door(B, s, y, 4.2, 4, 0x3a2a1c); sign(ctx, s, y + 9.2, [{ text: T(s, 'COLLEGE'), size: 120 }, { text: 'FOUNDED 1952', size: 56 }], 12, 2.2, 'college');
    const [cx, cz] = at(s, 0, 0); B.cyl(cx, top + 1.2, cz, 3.4, 3.6, 2.4, 0xd9cdb4, 12); B.cone(cx, top + 3.8, cz, 3.2, 2.8, 0x4a7a6a, 12);                      // a domed hall
    parking(ctx, s, y, 5);
  },
  library(ctx, s, y, top) {
    const B = ctx.b.city2;
    for (let k = -2; k <= 2; k++) { const [x, z] = at(s, k * 3.4, s.d / 2 + 1.5); B.cyl(x, y + 3.2, z, 0.4, 0.45, 6.4, 0xefe9da, 10); ctx.col.addCircle(x, z, 0.45, -5, y + 6.6); }
    { const [x, z] = at(s, 0, s.d / 2 + 1.5); B.box(x, y + 6.8, z, 18, 0.7, 3, 0xe0d8c4, s.ry); for (let st = 0; st < 3; st++) { const [qx, qz] = at(s, 0, s.d / 2 + 3.4 + st * 0.5); B.box(qx, y + 0.15 + st * 0.15, qz, 12, 0.3, 0.6, 0xbdb5a0, s.ry); } }
    door(B, s, y, 3.6, 3.6, 0x3a2a1c); sign(ctx, s, y + 8.4, [{ text: T(s, 'LIBRARY'), size: 140 }, { text: 'BOOKS  -  ARCHIVES  -  STUDY', size: 50 }], 12, 2.4, 'library');
    const [cx, cz] = at(s, 0, 0); B.cone(cx, top + 1.8, cz, 5, 3.4, 0x6a7a6a, 6);
  },
  court(ctx, s, y, top) {
    const B = ctx.b.city2;
    for (let k = -3; k <= 3; k++) { const [x, z] = at(s, k * 3.2, s.d / 2 + 1.7); B.cyl(x, y + 4, z, 0.5, 0.55, 8, 0xefe9da, 10); ctx.col.addCircle(x, z, 0.55, -5, y + 8); }
    { const [x, z] = at(s, 0, s.d / 2 + 1.7); B.box(x, y + 8.4, z, 24, 0.9, 3.4, 0xe4dccb, s.ry); B.box(x, y + 9.4, z, 12, 1.0, 2.6, 0xdad2bf, s.ry); }
    door(B, s, y, 4.4, 4.6, 0x2a1a0e); sign(ctx, s, y + 10.4, [{ text: T(s, 'DISTRICT COURT'), size: 120 }, { text: 'JUSTICE  -  TRUTH  -  LAW', size: 56 }], 13, 2.4, 'court');
    const [sx, sz] = at(s, 10.5, s.d / 2 + 4.2); B.cyl(sx, y + 3.1, sz, 0.07, 0.1, 6.2, 0xd0d0d0, 6); B.box(sx + 0.7, y + 6, sz, 1.4, 0.9, 0.04, 0x1f6f3a, s.ry);
    const [wx, wz] = at(s, -9.5, s.d / 2 + 3.8); B.box(wx, y + 0.9, wz, 1.4, 1.8, 1.4, 0xc9c2b0, s.ry); B.box(wx, y + 2.5, wz, 0.18, 1.4, 0.18, 0xd4af37, s.ry); B.box(wx, y + 3.2, wz, 1.6, 0.12, 0.12, 0xd4af37, s.ry);   // a plinth with the scales
  },
  warehouse(ctx, s, y, top, rng) {
    const B = ctx.b.city2, n = Math.max(2, Math.floor(s.w / 8));
    for (let k = 0; k < n; k++) { const u = (k - (n - 1) / 2) * 7.4; door(B, s, y, 4.6, 4.4, 0x6a7078, s.d / 2 + 0.03, u); const [x, z] = at(s, u, s.d / 2 + 1.0); B.box(x, y + 0.6, z, 4.8, 1.2, 1.6, 0x8a9096, s.ry); }   // roller doors and loading docks
    sign(ctx, s, y + s.h - 1.6, [{ text: T(s, 'WAREHOUSE'), size: 100 }], 12, 1.6, 'warehouse');
    const [cx, cz] = at(s, s.w / 2 + 3.4, 1); container(B, ctx.col, cx, cz, s.ry, [0x2e6da4, 0xb5483a, 0x2f8a6a][s.id.length % 3], y, 2); roofUnits(B, rng, s, top, 3); parking(ctx, s, y, 3, -s.d / 2 - 4.6);
  },
  factory(ctx, s, y, top) {
    const B = ctx.b.city2;
    for (const u of [-s.w / 2 + 4, -s.w / 2 + 8.5]) { const [x, z] = at(s, u, -2); B.cyl(x, top + 8, z, 1.2, 1.5, 16, 0x8a6a5a, 12); B.cyl(x, top + 16.4, z, 1.4, 1.4, 0.8, 0x3a2a22, 12); }
    { const [x, z] = at(s, s.w / 2 - 5, 0); B.cyl(x, top + 3, z, 3.2, 3.2, 6, 0xb9b3a4, 14); B.cyl(x, top + 6.4, z, 3.3, 3.3, 0.6, 0x7a7466, 14); }
    for (let k = 0; k < 3; k++) { const [x, z] = at(s, -s.w / 4 + k * 5.5, s.d / 2 + 0.5); B.box(x, y + 3, z, 1.2, 0.6, 1.0, 0x55595e, s.ry); B.cyl(x, y + 1.4, z, 0.25, 0.25, 2.8, 0x55595e, 6); }
    door(B, s, y, 5, 4.4, 0x4a4f56); sign(ctx, s, y + 6.2, [{ text: T(s, 'FACTORY'), size: 110 }, { text: 'NO ENTRY  -  AUTHORISED STAFF', size: 50 }], 12, 2.0, 'factory');
    parking(ctx, s, y, 4, -s.d / 2 - 5);
  },
  bus(ctx, s, y) {
    const B = ctx.b.city2;
    { const [x, z] = at(s, 0, s.d / 2 + 3.4); B.box(x, y + 4.4, z, s.w - 2, 0.4, 6.4, 0x2a5a8a, s.ry); for (const u of [-s.w / 2 + 2, 0, s.w / 2 - 2]) { const [px, pz] = at(s, u, s.d / 2 + 6); B.cyl(px, y + 2.2, pz, 0.15, 0.15, 4.4, 0x555a60, 6); ctx.col.addCircle(px, pz, 0.2, -5, y + 4.4); } }
    for (const [u, c] of [[-6, 0xf2b01e], [6, 0xd0412a]]) { const [x, z] = at(s, u, s.d / 2 + 3.6); B.box(x, y + 1.6, z, 3.0, 2.6, 10, c, s.ry + Math.PI / 2); B.box(x, y + 2.2, z, 3.05, 0.9, 9.4, 0x1a2a3a, s.ry + Math.PI / 2); ctx.col.addBox(x, z, 1.6, 5, -(s.ry + Math.PI / 2), -5, y + 3); }   // two parked buses
    door(B, s, y, 3.4, 3.2, 0x16222c); sign(ctx, s, y + 5.4, [{ text: T(s, 'BUS STATION'), size: 110 }, { text: 'INTERCITY  -  LOCAL', size: 56 }], 11, 2.0, 'bus');
  },
  cinema(ctx, s, y) {
    const B = ctx.b.city2;
    { const [x, z] = at(s, 0, s.d / 2 + 1.8); B.box(x, y + 4.6, z, 14, 0.4, 3.4, 0xe86ad0, s.ry); for (let k = -6; k <= 6; k++) { const [lx, lz] = at(s, k, s.d / 2 + 3.5); ctx.glow.box(lx, y + 4.6, lz, 0.3, 0.3, 0.3, 0xfff1a0); } }
    door(B, s, y, 5, 3.4, 0x2a1a3a); sign(ctx, s, y + 7.2, [{ text: T(s, 'CINEMA'), size: 150 }, { text: 'NOW SHOWING', size: 70 }], 12, 2.6, 'cinema');
    for (const u of [-6, 6]) { const [x, z] = at(s, u, s.d / 2 + 0.2); B.box(x, y + 2.4, z, 2.6, 3.4, 0.1, [0x3a6ab0, 0xb5483a][u > 0 ? 1 : 0], s.ry); }   // two posters
    parking(ctx, s, y, 4);
  },
});
DRESS.clinic = DRESS.hospital;

export function buildCity2(ctx) {
  const rng = mulberry32(2222), B = ctx.b.city2, Y = heightAt(CITY2.x, CITY2.z), flats = ctx.flats, col = ctx.col;
  if (ctx.lamps) B.lamps = ctx.lamps;                                  // (door() reaches the lamp pool through its batch)

  // ---- ground: a sidewalk slab under every block, lane markings, crosswalks
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) { const [bx, bz] = blockCentre(i, j); flats.walk.rect(bx - 17.2, bz - 17.2, bx + 17.2, bz + 17.2, Y + 0.03, WALK); }
  const nearX = (x) => XS2.some((q) => Math.abs(x - q) < AVENUE_W / 2 + 1.6), nearZ = (z) => ZS2.some((q) => Math.abs(z - q) < AVENUE_W / 2 + 1.6);
  XS2.forEach((x, i) => { for (let z = i === 2 ? CITY2.z - RING_R : ZS2[0]; z < (i === 2 ? CITY2.z + RING_R : ZS2.at(-1)); z += 6) if (!nearZ(z + 1.5)) flats.mark.rect(x - (i === 2 ? 0.14 : 0.1), z, x + (i === 2 ? 0.14 : 0.1), z + 3, Y + 0.1, i === 2 ? LINE : YEL); });
  for (const z of ZS2) for (let x = z === ZS2[2] ? GATE2.at[0] + 2 : XS2[0]; x < (z === ZS2[2] ? CITY2.x + RING_R : XS2.at(-1)); x += 6) if (!nearX(x + 1.5)) flats.mark.rect(x, z - (z === ZS2[2] ? 0.14 : 0.1), x + 3, z + (z === ZS2[2] ? 0.14 : 0.1), Y + 0.1, z === ZS2[2] ? LINE : YEL);
  const inner = Array.from({ length: XS2.length - 2 }, (_, k) => k + 1);
  for (const i of inner) for (const j of inner) {
    const hxi = (i === 2 ? AVENUE_W : STREET_W) / 2, hxj = (j === 2 ? AVENUE_W : STREET_W) / 2, x = XS2[i], z = ZS2[j];
    for (let k = -hxi + 0.6; k < hxi - 0.3; k += 1) for (const sg of [-1, 1]) flats.mark.rect(x + k, z + sg * (hxj + 1.8), x + k + 0.5, z + sg * (hxj + 0.4), Y + 0.1, LINE);
    for (let k = -hxj + 0.6; k < hxj - 0.3; k += 1) for (const sg of [-1, 1]) flats.mark.rect(x + sg * (hxi + 0.4), z + k, x + sg * (hxi + 1.8), z + k + 0.5, Y + 0.1, LINE);
  }

  // ---- the buildings
  const PARKED = new Set(['tower', 'hotel', 'restaurant', 'mall', 'bank', 'pharmacy', 'post', 'garage', 'hospital', 'clinic', 'police', 'fire', 'apartment', 'bakery', 'cafe']);
  BUILDINGS2.forEach((s) => { if (s.id === 'hall') { buildTownHall(ctx, 'city2'); return; } if (s.kind === 'biz') { buildBiz(ctx, s.id.replace('biz_', '')); return; } const walk = WALK_KINDS.has(s.kind); WALKIN = walk; const top = walk ? walkInBuilding(ctx, rng, s, Y) : shell(ctx, rng, s, Y); DRESS[s.kind]?.(ctx, s, Y, top, rng); WALKIN = false;
    if (!s.id.startsWith('n_')) return;
    for (const sg of [-1, 1]) { const [lx, lz] = at(s, sg * (s.w / 2 + 1.2), s.d / 2 + 1.6); lamp(B, ctx.glow, col, lx, lz, Y, { h: 8, arm: 1.2, ry: Math.atan2(s.n[0], s.n[1]) }); }
    { const [tx, tz] = at(s, -s.w / 2 - 2.6, s.d / 2 + 1.8); if (!BUILDINGS2.some((q) => q !== s && Math.abs(tx - q.cx) < q.hx + 1.5 && Math.abs(tz - q.cz) < q.hz + 1.5)) treeSmall(B, col, tx, tz, Y, 1.0); }
    { const [bx2, bz2] = at(s, Math.min(s.w / 2 - 1.5, 6), s.d / 2 + 1.9); bench(B, col, bx2, bz2, s.ry + Math.PI, Y); }
    if (PARKED.has(s.kind) && !['hotel', 'tower', 'apartment'].includes(s.kind)) parking(ctx, s, Y, s.kind === 'mall' ? 5 : 3);
  });   // (the Town Hall is a walk-in building with its own builder)

  // ---- the roundabout at the heart of the town: a planted island with the clock tower, and trees, lamps and benches on the four corners of the crossing
  {
    const { x, z } = PLAZA2;
    B.cyl(x, Y + 0.2, z, 2.9, 3.0, 0.4, 0x9aa3ab, 20); B.cyl(x, Y + 0.42, z, 2.5, 2.5, 0.1, 0x6f9a4f, 20);
    B.box(x, Y + 5, z, 1.8, 9, 1.8, 0xb9a98c); B.box(x, Y + 9.6, z, 2.4, 0.6, 2.4, 0x8a7a60); B.cone(x, Y + 11.2, z, 1.7, 2.6, 0x5a4a38, 4);
    for (const [dx, dz, ry] of [[0, 0.95, 0], [0, -0.95, 0], [0.95, 0, Math.PI / 2], [-0.95, 0, Math.PI / 2]]) { B.box(x + dx, Y + 8, z + dz, 1.5, 1.5, 0.1, WHITE, ry); B.box(x + dx * 1.04, Y + 8.1, z + dz * 1.04, 0.1, 0.6, 0.12, 0x222222, ry); }
    col.addCircle(x, z, 3.0, -5, Y + 0.5); col.addBox(x, z, 0.9, 0.9, 0, -5, Y + 10);
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      treeSmall(B, col, x + sx * 9.2, z + sz * 9.2, Y, 1.2); lamp(B, ctx.glow, col, x + sx * 6.2, z + sz * 6.2, Y, { h: 8, arm: 1.2, ry: Math.atan2(-sx, -sz) });
      bench(B, col, x + sx * 12, z + sz * 7.2, sx > 0 ? -Math.PI / 2 : Math.PI / 2, Y);
    }
  }

  // ---- street furniture: a lamp at the middle of every block edge, trees in the corners
  for (let i = 0; i < NB; i++) for (let j = 0; j < NB; j++) {
    const [bx, bz] = blockCentre(i, j);
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) lamp(B, ctx.glow, col, bx + nx * 18, bz + nz * 18, Y, { h: 8, arm: 1.3, ry: Math.atan2(nx, nz) });
    for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const x = bx + sx * 15.6, z = bz + sz * 15.6;
      if (!BUILDINGS2.some((s) => Math.abs(x - s.cx) < s.hx + 2 && Math.abs(z - s.cz) < s.hz + 2) && true) treeSmall(B, col, x, z, Y, 1.1);
    }
  }

  // ---- the road works yard outside the west wall, and the welcome arch over the gate street
  {
    const { x, z } = WORKS2;
    flats.walk.rect(x - 16, z - 11, x + 16, z + 11, Y + 0.04, GRAVEL);
    excavator(B, col, x - 6, z + 2, 0.5, Y); dumpTruck(B, col, x + 7, z - 3, -0.4, Y); container(B, col, x - 3, z - 8, 0, 0x2e6da4, Y, 1); crate(B, col, x + 11, z + 6, 0.3, 1, Y);
    for (let k = -2; k <= 2; k++) { jersey(B, col, x + k * 3.4, z + 12.2, Math.PI / 2, 0xcfcfc8, Y); cone(B, col, x + k * 3.4, z + 9.8, Y); }
    B.box(x + 12, Y + 1.5, z - 7.5, 5, 3, 3, 0xdad4c0); const s = signMesh([{ text: 'ROAD WORKS', size: 120 }, { text: 'KEEP CLEAR', size: 80, color: '#ffffff' }], 4.4, 1.5, { bg: '#c9570a', fg: '#ffffff', border: '#ffffff' }); s.position.set(x + 12, Y + 3.8, z - 5.9); ctx.scene.add(s);
    const [gx, gz] = [GATE2.at[0] + 30, GATE2.at[1]];
    for (const sg of [-1, 1]) { B.box(gx, Y + 4.5, gz + sg * 6.4, 0.9, 9, 0.9, 0xb9a98c); col.addCircle(gx, gz + sg * 6.4, 0.6, -5, Y + 9); }
    B.box(gx, Y + 9.2, gz, 1.2, 1.1, 14, 0xb9a98c);
    const arch = signMesh([{ text: 'WELCOME TO GUWAHATI', size: 120 }, { text: 'POP. 2,400 - DRIVE SAFELY', size: 66, color: '#ffffff' }], 10.5, 2.5, { bg: '#1d6b3a', fg: '#ffffff', border: '#ffffff' }, true);
    arch.position.set(gx - 0.7, Y + 9.2, gz); arch.rotation.y = -Math.PI / 2; ctx.scene.add(arch);
    for (const sg of [-1, 1]) lamp(B, ctx.glow, col, gx + 4, gz + sg * 5.2, Y, { h: 8, arm: 1.2, ry: Math.PI / 2 });
  }

  buildRoadside(ctx, rng);
}

// ================================================================== the roadside between the two cities
function buildRoadside(ctx, rng) {
  const B = ctx.b.city2, col = ctx.col, { items } = roadsidePlan();
  for (const s of items) {
    const y = s.y0, top = shell(ctx, rng, s, y);
    if (y - s.lo > 0.2) B.box(s.cx, (s.lo - 1 + y) / 2, s.cz, s.w + 0.6, y - s.lo + 1, s.d + 0.6, 0x8d8a82, s.ry);              // plinth down to the hillside
    const [ax, az] = at(s, 0, s.d / 2 + 3.2); { const R = ctx.b.bridgeRoad ?? B; R.cell = RCELL.PAVING; R.box(ax, y - 0.12, az, s.w + 3, 0.3, 6.4, 0xa8a59b, s.ry); }                         // concrete apron to the road
    const th = s.kind;
    if (th === 'gas') {
      B.box(s.cx, top - 0.3, s.cz, s.w, 0.5, s.d, 0xe8e4d8, s.ry);
      const [px, pz] = at(s, 0, s.d / 2 + 4.2); B.box(px, y + 4.6, pz, s.w - 1, 0.5, 6, 0xc42a1a, s.ry); B.box(px, y + 4.9, pz, s.w - 1, 0.15, 6.1, WHITE, s.ry);
      for (const u of [-s.w / 2 + 1.5, s.w / 2 - 1.5]) { const [x, z] = at(s, u, s.d / 2 + 4.2); B.cyl(x, y + 2.3, z, 0.22, 0.22, 4.6, 0xdadada, 8); col.addCircle(x, z, 0.3, -5, y + 4.6); }
      for (const u of [-3, 3]) { const [x, z] = at(s, u, s.d / 2 + 4.2); B.box(x, y + 0.9, z, 0.8, 1.8, 0.7, 0xc42a1a, s.ry); B.box(x, y + 1.4, z + 0.01, 0.6, 0.5, 0.72, 0x222222, s.ry); col.addBox(x, z, 0.45, 0.4, -s.ry, -5, y + 1.8, true); }
    } else if (th === 'motel') {
      for (let k = 0; k < 6; k++) { const u = -s.w / 2 + 3 + k * 4.8; door(B, s, y, 1.4, 2.4, 0x6a3a22, s.d / 2 + 0.03, u); const [x, z] = at(s, u + 1.5, s.d / 2 + 0.1); B.box(x, y + 1.6, z, 0.9, 0.8, 0.06, 0x62d9ff, s.ry); }
      B.box(s.cx, y + s.h + 0.7, s.cz, s.w + 1, 0.3, s.d + 1.6, 0x6a5a4a, s.ry, 0, 0.0);
    } else {
      door(B, s, y, th === 'hotel' ? 3 : 2.2, 3); awning(B, s, y, 0, Math.min(10, s.w - 3), th === 'diner' ? 0xc42a1a : th === 'hotel' ? 0x7a1f2b : 0x2f8a6a);
      if (th === 'diner') { const [x, z] = at(s, 0, s.d / 2 + 0.2); B.box(x, y + 2, z, s.w - 4, 1.4, 0.12, 0x8ad0d8, s.ry); }
    }
    sign(ctx, s, y + (th === 'gas' ? 3.6 : s.h - 0.4), [{ text: s.name, size: s.name.length > 14 ? 96 : 130 }], Math.min(13, s.w - 1.5), 1.7, th, s.d / 2 + 0.12);
    // a tall roadside sign, readable from the highway
    const [px, pz] = at(s, s.w / 2 + 1.5, s.d / 2 + 3.4);
    B.cyl(px, y + 3.4, pz, 0.14, 0.14, 6.8, 0x555a60, 6); col.addCircle(px, pz, 0.25, -5, y + 6.8);
    const pylon = signMesh([{ text: s.name, size: 92 }, { text: th === 'hotel' || th === 'motel' ? 'ROOMS - VACANCY' : th === 'gas' ? 'FUEL - SNACKS' : th === 'diner' ? 'OPEN 24 HOURS' : 'OPEN DAILY', size: 70, color: '#ffffff' }], 4.2, 2, { ...(THEME[th] ?? {}) }, true);
    pylon.position.set(px, y + 6.6, pz); pylon.rotation.y = s.ry + Math.PI / 2; ctx.scene.add(pylon);
    for (const u of [-s.w / 2 - 1.5, s.w / 2 + 1.5]) { const [x, z] = at(s, u, s.d / 2 + 2); treeSmall(B, col, x, z, y, 0.9); }
    if (th !== 'gas') { const [x, z] = at(s, -s.w * 0.25, s.d / 2 + 4.8); car(B, col, x, z, s.ry + Math.PI / 2 * ((rng() < 0.5) ? 1 : -1), [0x2471a3, 0xecf0f1, 0x27ae60, 0xc0392b][Math.floor(rng() * 4)], y); }
  }
  // the highway's welcome sign for travellers leaving City 1
  const hw = HIGHWAY2.a;
  if (hw && hw.pts.length > 8) {
    const p = hw.pts[7], q = hw.pts[8], tx = q[0] - p[0], tz = q[1] - p[1], l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l, y = heightAt(p[0] + nx * 6, p[1] + nz * 6);
    const x = p[0] + nx * 6.2, z = p[1] + nz * 6.2;
    B.cyl(x, y + 1.6, z, 0.12, 0.12, 3.2, 0x555a60, 6); const s = signMesh(['GUWAHATI', { text: '>>> 0.7 KM  -  HOTELS - FOOD - FUEL', size: 56, color: '#ffffff' }], 6.4, 1.9, { bg: '#1d6b3a', fg: '#ffffff', border: '#ffffff' }, true);
    s.position.set(x, y + 3.5, z); s.rotation.y = Math.atan2(tx, tz) + Math.PI / 2; ctx.scene.add(s);
  }
}
