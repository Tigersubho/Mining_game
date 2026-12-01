import * as THREE from 'three';
import { Batch, Flats } from './batch.js';
import { mulberry32 } from '../noise.js';
import { Puppet, COSTUMES } from '../agents/puppet.js';
import { createFlames, railLit } from './railLights.js';
import { vcModel } from './vcModels.js';
import { MAP2, VILLAGES2, AIR_GATE, height2, riverAt, RIVER2 } from './map2Terrain.js';

/**
 * The two villages of the Highlands (Map 2). HAFLONG: a hill village of bamboo stilt houses with thatch roofs, terraced fields above it, a shrine, a well and a banyan tree.
 * JATINGA: a river village of plank houses with tin roofs, a market stall, a community hall, a wooden jetty with fishing boats and drying nets on the Kopili.
 * Houses are solid (colliders); a few windows and lamps glow (ctx.glow); each village has 5 villagers (Puppets) who stroll a small graph of waypoints and work
 * (hoe, fish, sit, wave). Added from map2Features.js; the villagers move only while Map 2 is the visible map and the player is within 260 m.
 */
Object.assign(COSTUMES, {
  hl_farmer: { shirt: 0xb5533a, pants: 0x4a4a52, boots: 0x6a5a40, hat: { kind: 'safari', color: 0xd9bf68 }, hair: 0x2a1d14 },
  hl_elder: { shirt: 0xe8e0c8, pants: 0x5a4a3a, boots: 0x5a4a3a, hat: { kind: 'pillbox', color: 0x8a2f2f }, hair: 0xdddddd, scarf: 0x8a2f2f },
  hl_woman: { shirt: 0xc0392b, pants: 0x2f5f8a, skirt: 0x2f5f8a, boots: 0x6a5a40, hair: 0x1a1410, scarf: 0xf2c230 },
  hl_weaver: { shirt: 0x3f8f7a, pants: 0x5a4a3a, skirt: 0x7a3f6a, boots: 0x6a5a40, hair: 0x1a1410, scarf: 0xe8e0c8 },
  hl_kid: { shirt: 0xf2c230, pants: 0x2f5f8a, boots: 0x6a5a40, hair: 0x1a1410 },
  jt_fisher: { shirt: 0x7a8f8a, pants: 0x3f4a3a, boots: 0x2a2a22, vest: 0x5a4a30, hat: { kind: 'bucket', color: 0xc8b888 }, rod: true },
  jt_boatman: { shirt: 0x2f5f8a, pants: 0x4a3f33, boots: 0x2a2a22, hat: { kind: 'cap', color: 0x2f3a46 }, hair: 0x2a1d14 },
  jt_net: { shirt: 0x8a6a3a, pants: 0x3a3f4a, boots: 0x3a3228, hat: { kind: 'safari', color: 0xb8a070 }, hair: 0x3a2a1c },
  jt_trader: { shirt: 0xe8e0c8, pants: 0x2f3a4a, apron: 0x2f6f4a, boots: 0x3a3228, hair: 0x2a1d14, glasses: true },
  jt_kid: { shirt: 0x3f8f9a, pants: 0x8a4a3a, boots: 0x6a5a40, hair: 0x1a1410 },
});

const CX = MAP2.cx, TAU = Math.PI * 2;
const gy = (x, z) => height2(x, z);
const lloc = (x, z) => riverAt(x - CX, z);
/** a point in a frame at (x, z) turned by yaw ry: u along its local x, v along its local z (the front) */
const frame = (x, z, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return (u, v) => [x + c * u + s * v, z - s * u + c * v]; };
/** a triangular roof prism (ridge along local x, base on y = 0) */
function prism(w, d, h) {
  const x = w / 2, z = d / 2, A = [-x, 0, -z], B = [x, 0, -z], C = [x, 0, z], D = [-x, 0, z], E = [-x, h, 0], F = [x, h, 0], p = [];
  for (const t of [[D, C, F], [D, F, E], [B, A, E], [B, E, F], [C, B, F], [A, D, E]]) for (const v of t) p.push(...v);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
}
const pyramid = (w, d, h) => { const g = new THREE.ConeGeometry(1, h, 4, 1); g.rotateY(Math.PI / 4); g.scale(w / 1.4142, 1, d / 1.4142); return g; };

const THATCH = [0xc9a85a, 0xb08f4a, 0x9c7d3c, 0xd2b86a], BAMBOO = [0xc9b070, 0xb59a5a, 0xd2bd82, 0xe6dcc0], PLANK = [0x8a6a4a, 0x7b8a8f, 0xa07f55, 0x6f7f6a, 0x9a7a5a], TIN = [0x8a9094, 0xa8553a, 0x4a6a5a, 0x7a8a96], WOOD = 0x6a4a2a;

/** one house at (x, z) facing ry (front = local +z); kind 'stilt' (bamboo, raised, thatch) or 'plank' (plank walls, tin roof, veranda) */
function house(V, x, z, ry, kind, w, d, k) {
  const { b, G, col } = V, P = frame(x, z, ry), corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => { const [px, pz] = P(u, v); return gy(px, pz); });
  const g0 = Math.min(...corners), g1 = Math.max(...corners), at = (u, v, y) => { const [px, pz] = P(u, v); return [px, y, pz]; };
  const bx = (u, v, y, ww, hh, dd, c, r = 0) => { const q = at(u, v, y); b.box(q[0], q[1], q[2], ww, hh, dd, c, ry + r); };
  const stilt = kind === 'stilt', lift = stilt ? 1.5 + k.r * 0.5 : 0.45, fy = g1 + lift, wh = stilt ? 2.4 : 2.6, wall = stilt ? BAMBOO[k.i % 4] : PLANK[k.i % 5], roofC = stilt ? THATCH[k.i % 4] : TIN[k.i % 4];
  if (stilt) { for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]]) { const [px, pz] = P(u * (w / 2 - 0.2), v * (d / 2 - 0.2)); b.cyl(px, (g0 + fy) / 2, pz, 0.11, 0.14, fy - g0, 0xb39a5b, 5); } bx(0, 0, fy, w + 0.3, 0.16, d + 0.3, 0x8b6b3d); }
  else bx(0, 0, (g0 + fy) / 2 - 0.1, w + 0.3, fy - g0 + 0.2, d + 0.3, 0x8a8478);
  bx(0, 0, fy + wh / 2, w, wh, d, wall);                                                   // the walls
  for (const s of [-1, 1]) { bx(s * (w / 2 - 1.3), d / 2 + 0.03, fy + 1.5, 0.9, 0.8, 0.06, 0x2a2a2a); G.box(...at(s * (w / 2 - 1.3), d / 2 + 0.07, fy + 1.5), 0.62, 0.5, 0.04, 0xffd98a); }   // two lit windows (dark glass by day: V.G is the lit-window batch)
  { const q = at(0.9, d / 2 + 0.3, fy + 2.3); G.box(q[0], q[1], q[2], 0.22, 0.26, 0.22, 0xffc070); warm(V, q[0], q[1], q[2], { color: 0xffc27a, intensity: 14, range: 8, size: 1.9, prio: 2.2, onAt: 0.1, flick: 0.06 }); }   // the porch lamp / the glow from the windows
  bx(0, d / 2 + 0.03, fy + 1.0, 1.0, 2.0, 0.08, 0x4a3320);                                  // the door
  if (stilt) { const roof = prism(w + 1.4, d + 1.6, 1.9 + k.r * 0.4); b.geo(roof, ...at(0, 0, fy + wh), roofC, ry); }
  else { const roof = prism(w + 1.0, d + 1.4, 1.5 + k.r * 0.5); b.geo(roof, ...at(0, 0, fy + wh), roofC, ry); }
  { // roof and wall texture in geometry: thatch bands + a ridge cap (stilt), corrugation ribs (tin), bamboo slats / planking on the walls that have no window
    const hR = stilt ? 1.9 + k.r * 0.4 : 1.5 + k.r * 0.5, Dh = (stilt ? d + 1.6 : d + 1.4) / 2, rw = (stilt ? w + 1.4 : w + 1.0), sl = Math.hypot(Dh, hR), al = Math.atan2(hR, Dh), dark = new THREE.Color(roofC).multiplyScalar(0.78).getHex(), light = new THREE.Color(roofC).multiplyScalar(1.12).getHex();
    const put = (u, v, y, ww, hh, dd, c, rx = 0) => { const q = at(u, v, y); b.box(q[0], q[1], q[2], ww, hh, dd, c, ry, rx); };
    for (const s of [-1, 1]) {
      if (stilt) for (const f of [0.2, 0.5, 0.8]) put(0, s * Dh * (1 - f), fy + wh + hR * f + 0.06, rw + 0.04, 0.09, sl * 0.2, f === 0.5 ? light : dark, s * al);                        // thatch layers
      else for (let u = -rw / 2 + 0.3; u < rw / 2; u += 0.55) put(u, s * Dh / 2, fy + wh + hR / 2 + 0.05, 0.07, 0.05, sl, dark, s * al);                                           // corrugation ribs
    }
    put(0, 0, fy + wh + hR + 0.04, rw + 0.1, 0.13, 0.22, dark);                                                                                                                      // the ridge cap
    const wc = new THREE.Color(wall).multiplyScalar(0.8).getHex();
    for (const sd of [-1, 1]) for (let v = -d / 2 + 0.3; v < d / 2 - 0.2; v += stilt ? 0.5 : 0.42) put(sd * (w / 2 + 0.02), v, fy + wh / 2, 0.05, wh, 0.05, wc);                      // slats / plank seams on the two side walls
    for (let u = -w / 2 + 0.3; u < w / 2 - 0.2; u += stilt ? 0.5 : 0.42) put(u, -d / 2 - 0.02, fy + wh / 2, 0.05, wh, 0.05, wc);                                                      // and the back wall
  }
  if (k.veranda) {                                                                         // a veranda on the front: floor, two posts, rail
    bx(0, d / 2 + 1.0, fy + 0.02, w * 0.8, 0.14, 2.0, 0x8b6b3d); for (const s of [-1, 1]) { const q = at(s * w * 0.38, d / 2 + 1.9, fy + 1.3); b.cyl(q[0], q[1], q[2], 0.07, 0.07, 2.6, 0x7a5a30, 5); }
    bx(0, d / 2 + 1.95, fy + 0.6, w * 0.8, 0.07, 0.07, 0x7a5a30); bx(0, d / 2 + 1.0, fy + wh - 0.05, w * 0.8 + 0.3, 0.1, 2.3, roofC, 0);
  }
  if (stilt) { const l = at(w * 0.3, d / 2 + 1.6, (g0 + fy) / 2 + 0.1); b.box(l[0], l[1], l[2], 0.7, Math.hypot(fy - g0, 1.2), 0.07, 0xa08a52, ry, -0.8, 0); }
  else { const q = at(w / 2 - 0.5, -d / 4, fy + wh + 1.8); b.cyl(q[0], q[1], q[2], 0.22, 0.22, 1.2, 0x8a6a5a, 6); }   // a chimney
  const top = fy + wh + 2.2; col.addBox(x, z, w / 2 + 0.1, d / 2 + 0.1, -ry, g0 - 0.5, top);
  if (stilt) for (const [u, v] of [[-1, -1], [1, 1]]) { const [px, pz] = P(u * (w / 2), v * (d / 2)); col.addCircle(px, pz, 0.2, g0 - 0.5, fy); }
  if (stilt && k.under) { const [px, pz] = P(-w * 0.25, 0); b.box(px, g0 + 0.4, pz, 1.2, 0.8, 0.5, 0x6a4a2a, ry); for (let t = 0; t < 4; t++) b.cyl(px + 0.3 * t, g0 + 0.95, pz, 0.13, 0.13, 1.0, 0x7a5a32, 5, 0, 0, Math.PI / 2); }   // firewood
  return { x, z, ry, w, d, y: fy };
}

function well(V, x, z) { const { b, col } = V, y = gy(x, z); const wm = vcModel('village_well'); if (wm) { b.addVc(wm.body, x, y, z, (x * 7 + z * 3) % 6.28); col.addCircle(x, z, 1.05, y - 1, y + 1.3); return; } b.cyl(x, y + 0.45, z, 0.95, 1.05, 0.9, 0x8a8a84, 10); b.cyl(x, y + 0.5, z, 0.65, 0.65, 0.92, 0x1a2a30, 10); for (const s of [-1, 1]) b.cyl(x + s * 1.0, y + 1.4, z, 0.07, 0.07, 2.8, 0x6a4a2a, 5); b.box(x, y + 2.75, z, 2.4, 0.1, 0.2, 0x6a4a2a); b.geo(prism(2.8, 1.6, 0.9), x, y + 2.8, z, 0xa8553a, Math.PI / 2); col.addCircle(x, z, 1.05, y - 1, y + 1); }
function shrine(V, x, z, ry) { const { b, G, col } = V, y = gy(x, z), P = frame(x, z, ry); b.box(x, y + 0.25, z, 4.4, 0.5, 4.4, 0x9a9a92, ry); for (const [u, v] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) { const [px, pz] = P(u, v); b.cyl(px, y + 1.9, pz, 0.12, 0.12, 2.8, 0xa83a2a, 6); } b.geo(pyramid(5.2, 5.2, 1.6), x, y + 3.9, z, 0xb83a2a, ry); b.box(x, y + 1.0, z, 0.9, 1.0, 0.9, 0x777770, ry); G.box(x, y + 1.7, z, 0.35, 0.35, 0.35, 0xffb347); warm(V, x, y + 1.9, z, { color: 0xffb347, intensity: 26, range: 10, size: 2.4, prio: 1.5, flick: 0.15 }); col.addBox(x, z, 2.2, 2.2, -ry, y - 0.5, y + 0.55); for (let k = 0; k < 6; k++) { const [px, pz] = P(-3.2 + k * 1.3, 3.4); b.box(px, y + 3.0 - Math.abs(k - 2.5) * 0.15, pz, 0.9, 0.5, 0.03, [0xe8c23a, 0xc0392b, 0x3a7fbf, 0xffffff, 0x3f9f4a, 0xc0392b][k], ry); } }
function hall(V, x, z, ry) { const { b, G, col } = V, P = frame(x, z, ry), y = Math.max(gy(x, z), gy(...P(6, 4)), gy(...P(-6, -4))); b.box(x, y + 0.2, z, 13.4, 0.6, 9.4, 0x8a8478, ry); b.box(x, y + 2.3, z, 12, 3.6, 8, 0xd9cfb0, ry); b.geo(pyramid(14.4, 10.4, 3.2), x, y + 4.1 + 1.6, z, 0xa8402f, ry); for (let k = -2; k <= 2; k++) { const [px, pz] = P(k * 2.3, 4.05); b.box(px, y + 2.6, pz, 0.8, 0.9, 0.06, 0x2a2a2a, ry); G.box(px, y + 2.6, pz + 0.0, 0.55, 0.6, 0.05, 0xffd98a, ry); }
  for (const s of [-1, 1]) { const [lx, lz] = P(s * 4.6, 4.5); G.box(lx, y + 3.3, lz, 0.25, 0.3, 0.25, 0xffc070); warm(V, lx, y + 3.3, lz, { intensity: 34, range: 12, size: 2.6, prio: 1.4, onAt: 0.06 }); } const [dx, dz] = P(0, 4.06); b.box(dx, y + 1.5, dz, 1.6, 2.4, 0.1, 0x4a3320, ry); const [fx, fz] = P(7.5, 5); b.cyl(fx, y + 4, fz, 0.07, 0.07, 8, 0xdddddd, 5); b.box(fx + 0.6, y + 7.2, fz, 1.2, 0.8, 0.04, 0xe8742a, ry); col.addBox(x, z, 6.8, 4.8, -ry, y - 0.5, y + 6); }
function banyan(V, x, z) { const { b, col } = V, y = gy(x, z); b.cyl(x, y + 2.6, z, 0.8, 1.2, 5.2, 0x5a4636, 8); for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, r = 2.6 + (k % 2) * 1.3; b.cyl(x + Math.cos(a) * r, y + 4, z + Math.sin(a) * r, 0.06, 0.1, 6.5, 0x6a5440, 4); } for (const [dx, dz, dy, r] of [[0, 0, 9.2, 6.2], [4.5, 1.5, 8, 4.4], [-4, -1.5, 8.2, 4.6], [1, -4.6, 7.6, 4], [-1, 4.6, 7.8, 4.2]]) b.sph(x + dx, y + dy, z + dz, r, [0x2f6f2a, 0x2a6425, 0x387f30][(dx | 0) & 1 ? 1 : 0] ?? 0x2f6f2a, 1, 0.7, 1, 1); for (let k = 0; k < 4; k++) { const a = (k / 4) * TAU + 0.4, bx = x + Math.cos(a) * 2.6, bz = z + Math.sin(a) * 2.6; b.box(bx, y + 0.3, bz, 1.6, 0.12, 0.5, 0x7a5a32, -a); } col.addCircle(x, z, 1.3, y - 1, y + 6); }
function hay(V, x, z, s = 1) { const { b, col } = V, y = gy(x, z); b.cyl(x, y + 0.9 * s, z, 0.95 * s, 1.25 * s, 1.8 * s, 0xc9a85a, 8); b.cone(x, y + 2.3 * s, z, 1.4 * s, 1.5 * s, 0xb89548, 8); col.addCircle(x, z, 1.2 * s, y - 1, y + 3); }
function plot(V, x, z, ry, w, d, crop = 0) { const { b } = V, P = frame(x, z, ry), y = Math.max(gy(x, z), gy(...P(w / 2, d / 2)), gy(...P(-w / 2, -d / 2))); b.box(x, y + 0.05, z, w, 0.2, d, 0x6b4a2e, ry); const cc = [0x4f8f3a, 0x7fb046, 0x5aa03a, 0xc0b040][crop % 4]; for (let k = 0; k < Math.floor(d / 1.1); k++) { const [px, pz] = P(0, -d / 2 + 0.7 + k * 1.1); b.box(px, y + 0.4, pz, w - 0.6, 0.38, 0.5, cc, ry); } }
function banana(V, x, z, s = 1) { const { b } = V, y = gy(x, z); b.cyl(x, y + 1.2 * s, z, 0.1 * s, 0.16 * s, 2.4 * s, 0x6a7a3a, 5); for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; b.box(x + Math.cos(a) * 0.9 * s, y + 2.6 * s, z + Math.sin(a) * 0.9 * s, 2.2 * s, 0.05, 0.6 * s, 0x4a9a3a, -a, 0, -0.35); } }
function bamboo(V, x, z, n = 8, s = 1) { const { b } = V, y = gy(x, z); for (let k = 0; k < n; k++) { const a = (k / n) * TAU, r = 0.3 + (k % 3) * 0.35, h = (6 + (k % 4) * 1.2) * s, ex = Math.cos(a) * 0.12, ez = Math.sin(a) * 0.12; b.cyl(x + Math.cos(a) * r + ex * h * 0.3, y + h / 2, z + Math.sin(a) * r + ez * h * 0.3, 0.05, 0.08, h, k % 2 ? 0x8fa84a : 0x7a9a40, 5, 0, ez, -ex); b.sph(x + Math.cos(a) * r + ex * h * 0.55, y + h - 0.5, z + Math.sin(a) * r + ez * h * 0.55, 0.9 * s, 0x5f9a3a, 1, 0.6, 1, 0); } }
function fence(V, x0, z0, x1, z1, c = 0x8a6a3a) { const { b } = V, L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(L / 2.2)), ry = Math.atan2(x1 - x0, z1 - z0) - Math.PI / 2; for (let k = 0; k <= n; k++) { const x = x0 + ((x1 - x0) * k) / n, z = z0 + ((z1 - z0) * k) / n, y = gy(x, z); b.cyl(x, y + 0.55, z, 0.05, 0.06, 1.1, c, 4); } const my = gy((x0 + x1) / 2, (z0 + z1) / 2); for (const h of [0.45, 0.85]) b.box((x0 + x1) / 2, my + h, (z0 + z1) / 2, L, 0.06, 0.05, c, ry); }
/** a warm pooled lamp (the shared pool of Map 1 reaches here through ctx.lamps; absent in a bare ctx, e.g. tests): glow sprite + a real light when it is among the nearest */
function warm(V, x, y, z, o = {}) { return V.ctx.lamps?.add({ x, y, z, color: 0xffd9a0, intensity: 24, range: 10, onAt: 0.08, size: 2.2, prio: 2, ...o }); }
function lamp(V, x, z) { const { b, G } = V, y = gy(x, z); b.cyl(x, y + 1.7, z, 0.06, 0.08, 3.4, 0x4a3a2a, 5); G.box(x, y + 3.5, z, 0.32, 0.4, 0.32, 0xffd070); warm(V, x, y + 3.4, z, { intensity: 60, range: 15, size: 3, prio: 1, onAt: 0.05 }); }
/** a fire pit on the green: ring of stones, crossed logs, flame cones that flicker (updated in addMap2Villages) and a flickering pooled light that warms whoever sits by it */
function firePit(V, x, z, ph) {
  const { b } = V, y = gy(x, z);
  for (let k = 0; k < 9; k++) { const a = (k / 9) * TAU; b.box(x + Math.cos(a) * 1.0, y + 0.2, z + Math.sin(a) * 1.0, 0.42, 0.36, 0.42, 0x7a7770, a); }
  b.box(x, y + 0.14, z, 1.2, 0.26, 0.26, 0x4a2f1b, 0.6); b.box(x, y + 0.14, z, 1.2, 0.26, 0.26, 0x4a2f1b, -0.6); b.box(x, y + 0.03, z, 1.7, 0.06, 1.7, 0x2a1a10);
  const f = createFlames(x, y, z, ph); V.ctx.scene.add(f.group); V.flames.push(f);
  for (let k = 0; k < 4; k++) { const a = k * 1.57 + 0.5, lx = x + Math.cos(a) * 2.1, lz = z + Math.sin(a) * 2.1; b.box(lx, gy(lx, lz) + 0.22, lz, 1.5, 0.4, 0.4, 0x6b4a2b, -a + 1.57); }   // log seats
  warm(V, x, y + 1.0, z, { color: 0xff8a2a, intensity: 110, range: 22, onAt: 0.02, size: 6, prio: 0.7, flick: 0.28, ph });
}
function net(V, x, z, ry) { const { b } = V, P = frame(x, z, ry), y = gy(x, z); for (const s of [-1, 1]) { const [px, pz] = P(s * 1.6, 0); b.cyl(px, y + 1.0, pz, 0.06, 0.08, 2.0, 0x6a4a2a, 5); } b.box(x, y + 2.0, z, 3.4, 0.06, 0.06, 0x6a4a2a, ry); b.box(x, y + 1.3, z, 3.0, 1.2, 0.03, 0x8a9a7a, ry); for (let k = -3; k <= 3; k++) { const [px, pz] = P(k * 0.4, 0.03); b.box(px, y + 1.3, pz, 0.025, 1.2, 0.02, 0x4a5a3a, ry); } }
function stall(V, x, z, ry) { const { b, G, col } = V, P = frame(x, z, ry), y = gy(x, z); for (const [u, v] of [[-1.8, -1.2], [1.8, -1.2], [1.8, 1.2], [-1.8, 1.2]]) { const [px, pz] = P(u, v); b.cyl(px, y + 1.3, pz, 0.07, 0.07, 2.6, 0x6a4a2a, 5); } for (let k = 0; k < 6; k++) { const [px, pz] = P(-1.5 + k * 0.6, 0); b.box(px, y + 2.7, pz, 0.6, 0.06, 3.0, k % 2 ? 0xffffff : 0xc0392b, ry, -0.12); } const [cx, cz] = P(0, 0.6); b.box(cx, y + 0.5, cz, 3.2, 1.0, 0.9, 0x8a6a3a, ry); for (let k = 0; k < 5; k++) { const [px, pz] = P(-1.2 + k * 0.6, 0.6); b.sph(px, y + 1.15, pz, 0.22, [0xe8a030, 0xc0392b, 0x5aa03a, 0xe8d040, 0x8a3a6a][k], 1, 0.8, 1, 0); } G.box(...[P(1.8, 1.2)[0], y + 2.5, P(1.8, 1.2)[1]], 0.25, 0.3, 0.25, 0xffd070); warm(V, P(1.8, 1.2)[0], y + 2.5, P(1.8, 1.2)[1], { intensity: 30, range: 10, size: 2.4, prio: 1.5, flick: 0.1 }); col.addBox(cx, cz, 1.6, 0.5, -ry, y, y + 1.1); }
function boat(w) { const b = new Batch(), hull = w.c; b.box(0, 0.25, 0, 1.3, 0.5, 4.4, hull); b.box(0, 0.5, 0, 1.0, 0.1, 4.0, 0xc9a66a); b.box(0, 0.38, 2.45, 0.9, 0.5, 0.9, hull, 0, 0.5); b.box(0, 0.38, -2.4, 1.0, 0.5, 0.5, hull); b.box(0.9, 0.7, 0.3, 0.06, 0.06, 2.4, 0x6a4a2a, 0, 0, 0.3); if (w.canopy) b.box(0, 1.35, -0.6, 1.5, 0.08, 2.0, 0xd9cfb0, 0, 0, 0); if (w.canopy) for (const s of [-1, 1]) b.cyl(s * 0.65, 0.95, -0.6, 0.04, 0.04, 0.9, 0x6a4a2a, 4); return b; }

/** the villagers: a graph of waypoints and a routine each (wander along it, stop, work) */
function villagers(V, def, list) {
  const out = [], rng = mulberry32(def.seed); (V.nodes ??= {})[def.id] = def.nodes;
  for (const s of list) {
    const pu = new Puppet(s.costume, V.ctx.propMat, s.seed, { female: !!s.female }); if (s.kid) pu.root.scale.setScalar(0.66); V.ctx.scene.add(pu.root);
    const n0 = def.nodes[s.start]; out.push({ name: s.name, role: s.role, village: def.id, puppet: pu, node: s.start, to: s.start, x: n0.x, z: n0.z, h: rng() * TAU, wait: rng() * 3, route: s.route, speed: s.speed ?? 1.2, anim: n0.act ?? 'idle', walking: false });
  }
  const obs = () => V.ctx.game?.player?.pos;
  V.ctx.updaters.push((dt) => {
    if (!V.ctx.scene.visible) return; const ob = obs();
    for (const v of out) {
      const near = !ob || (v.x - ob.x) ** 2 + (v.z - ob.z) ** 2 < 260 * 260; v.puppet.root.visible = near; if (!near) continue;
      const nd = def.nodes[v.to];
      if (v.walking) {
        const dx = nd.x - v.x, dz = nd.z - v.z, d = Math.hypot(dx, dz), st = v.speed * dt; let dh = Math.atan2(dx, dz) - v.h; while (dh > Math.PI) dh -= TAU; while (dh < -Math.PI) dh += TAU; v.h += dh * Math.min(1, dt * 7);
        if (d <= st) { v.x = nd.x; v.z = nd.z; v.node = v.to; v.walking = false; v.anim = nd.act ?? 'idle'; v.wait = (nd.stay?.[0] ?? 3) + Math.random() * ((nd.stay?.[1] ?? 8) - (nd.stay?.[0] ?? 3)); if (nd.face !== undefined) v.h = nd.face; }
        else { v.x += (dx / d) * st; v.z += (dz / d) * st; }
      } else if ((v.wait -= dt) <= 0) { const r = v.route, cur = r.indexOf(v.node); let nx = r[Math.floor(Math.random() * r.length)]; if (nx === v.node) nx = r[(cur + 1) % r.length]; v.to = nx; v.walking = true; v.anim = 'walk'; }
      const sit = !v.walking && v.anim === 'sit', y = def.walkY(v.x, v.z);
      v.puppet.animate(dt, v.walking ? 'walk' : v.anim, v.speed); v.puppet.place(v.x, y + (sit ? -0.25 : 0), v.z, v.h);
    }
  });
  return out;
}

/** loose rows of houses along a lane (a polyline of world points), on alternating sides; `ok(x, z, r)` rejects bad spots; `placed` lists the footprints so far */
function rowsAlong(V, lane, opts, placed, rng, ok) {
  const out = []; let want = opts.count;
  for (let t = opts.from; t < opts.to && want > 0; t += opts.gap * (0.85 + rng() * 0.4)) {
    const idx = Math.min(lane.length - 2, Math.floor((t / opts.len) * (lane.length - 1))), a = lane[idx], c = lane[idx + 1], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, fx = (c[0] - a[0]) / l, fz = (c[1] - a[1]) / l, nx = -fz, nz = fx, f = (t / opts.len) * (lane.length - 1) - idx;
    for (const side of [1, -1]) {
      if (want <= 0) break; const off = 13 + rng() * 7, w = 5 + rng() * 2.6, d = 4.2 + rng() * 1.8, x = a[0] + (c[0] - a[0]) * f + nx * side * off + fx * (rng() - 0.5) * 6, z = a[1] + (c[1] - a[1]) * f + nz * side * off + fz * (rng() - 0.5) * 6, r = Math.hypot(w, d) / 2 + 3.5;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r) || !ok(x, z, r)) continue;
      const ry = Math.atan2(-nx * side, -nz * side) + (rng() - 0.5) * 0.25, k = { i: Math.floor(rng() * 8), r: rng(), veranda: rng() < 0.45, under: rng() < 0.5 };
      const hh = house(V, x, z, ry, opts.kind, w, d, k); placed.push({ x, z, r }); out.push({ ...hh, side, k }); want--;
    }
  }
  return out;
}
const lane = (cx, cz, fx, fz, a0, a1, n = 12) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [cx + fx * a, cz + fz * a]; });
const stripLane = (F, pts, w, c, lift) => { for (let i = 0; i < pts.length - 1; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / l) * w / 2, nz = ((x1 - x0) / l) * w / 2, P = (x, z, s) => [x + nx * s, gy(x + nx * s, z + nz * s) + lift, z + nz * s]; F.quad(P(x0, z0, -1), P(x1, z1, -1), P(x1, z1, 1), P(x0, z0, 1), c); } };

export function addMap2Villages(ctx) {
  const V = { ctx, b: new Batch(), G: ctx.shop ?? ctx.glow, col: ctx.col, flames: [] }, F = new Flats(), api = { villages: [], villagers: [] }, rnd = mulberry32(5150);
  const gate = [CX + AIR_GATE.x, AIR_GATE.z];
  // ============================================================== HAFLONG: hill village (stilt houses, bamboo, shrine, well, banyan)
  {
    const v = VILLAGES2[0], cx = CX + v.x, cz = v.z, L = Math.hypot(gate[0] - cx, gate[1] - cz), fx = (gate[0] - cx) / L, fz = (gate[1] - cz) / L, nx = -fz, nz = fx, up = [-0.8, 0.6];
    const main = lane(cx, cz, fx, fz, -110, 135), side = lane(cx, cz, up[0], up[1], 0, 115, 8), placed = [{ x: cx, z: cz, r: 15 }], P = (a, bb) => [cx + fx * a + nx * bb, cz + fz * a + nz * bb];
    const clearOfLanes = (x, z, r) => { const [a1, b1] = [(x - cx) * fx + (z - cz) * fz, (x - cx) * nx + (z - cz) * nz]; if (Math.abs(b1) < 8 + r * 0.6 && a1 > -120) return false; const t = (x - cx) * up[0] + (z - cz) * up[1], pp = Math.abs((x - cx) * -up[1] + (z - cz) * up[0]); if (t > -5 && t < 125 && pp < 8 + r * 0.6) return false; return Math.hypot(x - cx, z - cz) < v.r + 15; };
    stripLane(F, main, 4.2, 0x9b7f57, 0.12); stripLane(F, side, 3, 0x8f7550, 0.12);
    const hs = [...rowsAlong(V, main, { len: 245, from: 25, to: 245, gap: 27, count: 9, kind: 'stilt' }, placed, rnd, (x, z, r) => clearOfLanes(x, z, r)), ...rowsAlong(V, side, { len: 115, from: 18, to: 115, gap: 30, count: 4, kind: 'stilt' }, placed, rnd, (x, z, r) => clearOfLanes(x, z, r))];
    const sp = P(-118, 8), wl = P(-8, 8), bn = P(14, -11), hl = P(-78, -50);
    shrine(V, sp[0], sp[1], Math.atan2(fx, fz)); well(V, wl[0], wl[1]); banyan(V, bn[0], bn[1]); hall(V, hl[0], hl[1], Math.atan2(nx, nz) * 1 + 0);
    for (const h of hs) { const Q = frame(h.x, h.z, h.ry); const back = Q(0, -h.d / 2 - 5), side2 = Q(h.w / 2 + 3.5, -1); if (rnd() < 0.5) plot(V, back[0], back[1], h.ry, 5, 4, Math.floor(rnd() * 4)); else hay(V, back[0], back[1], 0.9 + rnd() * 0.3); banana(V, side2[0], side2[1], 0.8 + rnd() * 0.5); if (rnd() < 0.5) { const a = Q(-h.w / 2 - 1, h.d / 2 + 2.5), c2 = Q(-h.w / 2 - 1, -h.d / 2 - 4); fence(V, a[0], a[1], c2[0], c2[1]); } }
    for (let k = 0; k < 7; k++) { const a = rnd() * TAU, r = 105 + rnd() * 35, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r; if (Math.abs((x - cx) * nx + (z - cz) * nz) > 12) bamboo(V, x, z, 8, 0.9 + rnd() * 0.4); }
    for (const [a, bb] of [[-60, 6], [-30, -6], [30, 6], [60, -6], [95, 6]]) { const p = P(a, bb); lamp(V, p[0], p[1]); }
    { const fp = P(5, 13); firePit(V, fp[0], fp[1], 0.4); }                                  // the fire on the green
    const farm = [0, 1, 2].map((k) => { const p = [cx + up[0] * (40 + k * 28) + (-up[1]) * (22 + (k % 2) * 6), cz + up[1] * (40 + k * 28) + up[0] * (22 + (k % 2) * 6)]; plot(V, p[0], p[1], Math.atan2(up[0], up[1]), 9, 6, k); return p; });
    const nodes = {
      green: { x: bn[0] + 4, z: bn[1] + 3, act: 'idle', stay: [4, 10] }, wellN: { x: wl[0] + 2.2, z: wl[1], act: 'idle', stay: [3, 7] }, shrineN: { x: sp[0] + 4, z: sp[1] - 2, act: 'coffee', stay: [5, 12], face: Math.atan2(-fx, -fz) },
      lane1: { x: P(40, 0)[0], z: P(40, 0)[1], act: 'idle', stay: [2, 5] }, lane2: { x: P(-50, 0)[0], z: P(-50, 0)[1], act: 'idle', stay: [2, 5] }, gateN: { x: P(105, 0)[0], z: P(105, 0)[1], act: 'wave', stay: [4, 8] },
      plotA: { x: farm[0][0] + 6, z: farm[0][1], act: 'hoe', stay: [20, 40] }, plotB: { x: farm[1][0] + 6, z: farm[1][1], act: 'hoe', stay: [20, 40] }, plotC: { x: farm[2][0] + 6, z: farm[2][1], act: 'hoe', stay: [20, 40] },
      bench: { x: bn[0] - 3.8, z: bn[1] + 0.5, act: 'sit', stay: [10, 25], face: Math.atan2(1, 0) },
    };
    const sitH = hs[1] ?? hs[0], weaver = { x: sitH.x, z: sitH.z, ry: sitH.ry }, Qw = frame(weaver.x, weaver.z, weaver.ry), wv = Qw(-1, sitH.d / 2 + 2.6); nodes.porch = { x: wv[0], z: wv[1], act: 'sit', stay: [20, 60], face: weaver.ry };
    const def = { id: 'haflong', seed: 1, nodes, walkY: (x, z) => gy(x, z) };
    api.villagers.push(...villagers(V, def, [
      { name: 'Biren Hajong', role: 'farmer (terraced fields)', costume: 'hl_farmer', seed: 11, start: 'plotA', route: ['plotA', 'plotB', 'plotC', 'wellN'], speed: 1.1 },
      { name: 'Ruhi Daimary', role: 'water carrier', costume: 'hl_woman', female: true, seed: 12, start: 'wellN', route: ['wellN', 'lane1', 'lane2', 'green', 'wellN'], speed: 1.15 },
      { name: 'Elder Thangkhiew', role: 'village elder', costume: 'hl_elder', seed: 13, start: 'bench', route: ['bench', 'shrineN', 'green', 'bench'], speed: 0.9 },
      { name: 'Lalnu', role: 'basket weaver', costume: 'hl_weaver', female: true, seed: 14, start: 'porch', route: ['porch', 'porch', 'lane2', 'wellN'], speed: 1.0 },
      { name: 'Bimal', role: 'child', costume: 'hl_kid', seed: 15, kid: true, start: 'green', route: ['green', 'gateN', 'lane1', 'shrineN', 'lane2'], speed: 1.9 },
    ]));
    api.villages.push({ id: 'haflong', houses: hs.length + 1, centre: [cx, cz] });
  }
  // ============================================================== JATINGA: river village (plank houses, tin roofs, jetty, boats, nets)
  {
    const v = VILLAGES2[1], cx = CX + v.x, cz = v.z, L = Math.hypot(gate[0] - cx, gate[1] - cz), fx = (gate[0] - cx) / L, fz = (gate[1] - cz) / L, nx = -fz, nz = fx;
    let best = null; for (let a = 0; a < 360; a += 3) for (let r = 60; r < 420; r += 6) { const x = cx + Math.cos((a * Math.PI) / 180) * r, z = cz + Math.sin((a * Math.PI) / 180) * r, q = lloc(x, z); if (q && q.d < q.hw + 0.5 && (!best || r < best.r)) best = { x, z, r, a, y: q.y, hw: q.hw }; }
    const rx = best.x - cx, rz = best.z - cz, rl = Math.hypot(rx, rz), ux = rx / rl, uz = rz / rl;                          // from the village to the river
    const bank = rl - best.hw - 5.5, main = lane(cx, cz, fx, fz, -100, 135), toRiver = lane(cx, cz, ux, uz, 0, bank, 16), placed = [{ x: cx, z: cz, r: 16 }];
    stripLane(F, main, 4.6, 0x8f8a78, 0.12); stripLane(F, toRiver, 4, 0x93897a, 0.12);
    const clear = (x, z, r) => { const a = (x - cx) * fx + (z - cz) * fz, bb = Math.abs((x - cx) * nx + (z - cz) * nz), t = (x - cx) * ux + (z - cz) * uz, pp = Math.abs((x - cx) * -uz + (z - cz) * ux); if (bb < 8 + r * 0.6 && a > -105 && a < 140) return false; if (t > -5 && t < bank && pp < 8 + r * 0.6) return false; const q = lloc(x, z); if (q && q.d < q.hw + 18) return false; return Math.hypot(x - cx, z - cz) < v.r + 12; };
    const hs = [...rowsAlong(V, main, { len: 235, from: 20, to: 235, gap: 27, count: 8, kind: 'plank' }, placed, rnd, clear), ...rowsAlong(V, toRiver, { len: bank, from: 28, to: Math.min(bank, 130), gap: 30, count: 5, kind: 'plank' }, placed, rnd, clear)];
    const P = (a, bb) => [cx + fx * a + nx * bb, cz + fz * a + nz * bb], R = (t, pp) => [cx + ux * t - uz * pp, cz + uz * t + ux * pp];
    const hl = P(-38, -48), st = R(46, 10), wl = P(10, 9), bn = P(-6, -10), sp = P(70, 14);
    hall(V, hl[0], hl[1], Math.atan2(nx, nz) + Math.PI); stall(V, st[0], st[1], Math.atan2(-uz, ux) + Math.PI / 2 - Math.PI / 2); well(V, wl[0], wl[1]); banyan(V, bn[0], bn[1]); shrine(V, sp[0], sp[1], Math.atan2(fx, fz));
    for (const h of hs) { const Q = frame(h.x, h.z, h.ry), back = Q(0, -h.d / 2 - 4.5), sd = Q(h.w / 2 + 3, -1); if (rnd() < 0.5) plot(V, back[0], back[1], h.ry, 5, 3.6, Math.floor(rnd() * 4)); else net(V, back[0], back[1], h.ry); banana(V, sd[0], sd[1], 0.8 + rnd() * 0.4); if (rnd() < 0.4) { const a = Q(-h.w / 2 - 1, h.d / 2 + 2.5), c2 = Q(-h.w / 2 - 1, -h.d / 2 - 4); fence(V, a[0], a[1], c2[0], c2[1], 0x8a7a5a); } }
    for (const [a, bb] of [[-60, 6], [-25, -6], [40, 6], [75, -6], [105, 6]]) { const p = P(a, bb); lamp(V, p[0], p[1]); }
    { const fp = P(-4, 13); firePit(V, fp[0], fp[1], 2.2); }                                 // the fire by the well
    // the jetty: a plank deck from the bank out over the water, on posts, with boats beside it, nets drying on frames on the bank
    const deckY = best.y + 1.85, j0 = rl - best.hw - 5, j1 = rl - best.hw + 9, jl = j1 - j0, jc = R((j0 + j1) / 2, 0), jry = Math.atan2(ux, uz) - Math.PI / 2, jP = frame(jc[0], jc[1], jry);
    V.b.box(jc[0], deckY - 0.1, jc[1], jl, 0.2, 2.6, 0x8a6a42, jry); for (let k = 0; k <= 5; k++) for (const s of [-1, 1]) { const [px, pz] = jP(-jl / 2 + 0.4 + (k * (jl - 0.8)) / 5, s * 1.1); V.b.cyl(px, deckY - 2.2, pz, 0.17, 0.2, 4.6, 0x5a4026, 6); } for (const s of [-1, 1]) { const [rx0, rz0] = jP(0, s * 1.25); V.b.box(rx0, deckY + 0.55, rz0, jl, 0.07, 0.07, 0x7a5a30, jry); for (let k = 0; k <= 4; k++) { const [px, pz] = jP(-jl / 2 + 0.4 + (k * (jl - 0.8)) / 4, s * 1.25); V.b.cyl(px, deckY + 0.3, pz, 0.05, 0.05, 0.6, 0x7a5a30, 4); } }
    V.G.box(...[jP(jl / 2 - 0.4, 1.25)[0], deckY + 1.0, jP(jl / 2 - 0.4, 1.25)[1]], 0.3, 0.3, 0.3, 0xffd070); warm(V, jP(jl / 2 - 0.4, 1.25)[0], deckY + 1.0, jP(jl / 2 - 0.4, 1.25)[1], { intensity: 32, range: 11, size: 2.4, prio: 1.4, flick: 0.1 });
    ctx.col.addBox(jc[0], jc[1], jl / 2, 1.3, -jry, deckY - 0.45, deckY);
    const boats = [], boatSpec = [{ c: 0x2f5f8a, canopy: true, t: 0.35, s: 5 }, { c: 0xb8503a, canopy: false, t: 0.7, s: -5.5 }];
    for (const bs of boatSpec) { const q = R(rl - best.hw + 1.5 + bs.t * 4, bs.s * 1.0), bm = boat(bs).build(ctx.propMat); bm.position.set(q[0], best.y - 0.15, q[1]); bm.rotation.y = Math.atan2(-uz, ux) * 0 + Math.atan2(ux, uz) + Math.PI / 2 + (bs.t - 0.5) * 0.3; ctx.scene.add(bm); boats.push({ m: bm, y: best.y - 0.15, ph: bs.t * 9 }); }
    { const q = R(bank - 3, 9), bm = boat({ c: 0x6a4a2a, canopy: false }).build(ctx.propMat); bm.position.set(q[0], gy(q[0], q[1]) + 0.1, q[1]); bm.rotation.y = Math.atan2(ux, uz) - 0.4; bm.rotation.z = 0.08; ctx.scene.add(bm); }   // one pulled up on the bank
    for (const s of [-1, 1]) { const q = R(bank - 14, s * 12); net(V, q[0], q[1], Math.atan2(ux, uz)); }
    ctx.updaters.push((dt, time) => { if (!ctx.scene.visible) return; for (const bo of boats) { bo.m.position.y = bo.y + Math.sin(time * 1.3 + bo.ph) * 0.06; bo.m.rotation.x = Math.sin(time * 0.9 + bo.ph) * 0.02; } });
    const nodes = {
      jettyEnd: { x: jP(jl / 2 - 1.2, 0)[0], z: jP(jl / 2 - 1.2, 0)[1], act: 'fish', stay: [30, 70], face: Math.atan2(ux, uz) }, jettyMid: { x: jP(0, 0)[0], z: jP(0, 0)[1], act: 'idle', stay: [3, 6] },
      bankN: { x: R(bank - 6, 0)[0], z: R(bank - 6, 0)[1], act: 'idle', stay: [2, 5] }, netN: { x: R(bank - 14, 2)[0], z: R(bank - 14, 2)[1], act: 'sit', stay: [30, 60], face: Math.atan2(ux, uz) },
      stallN: { x: R(46, 10)[0] + ux * 2.5, z: R(46, 10)[1] + uz * 2.5, act: 'wave', stay: [10, 25], face: Math.atan2(-ux, -uz) + Math.PI }, mid: { x: R(70, -2)[0], z: R(70, -2)[1], act: 'idle', stay: [2, 6] },
      green: { x: bn[0] + 4, z: bn[1] + 3, act: 'idle', stay: [3, 8] }, wellN: { x: wl[0] + 2.2, z: wl[1], act: 'idle', stay: [3, 7] }, road: { x: P(60, 0)[0], z: P(60, 0)[1], act: 'idle', stay: [2, 5] },
    };
    nodes.stallN.face = Math.atan2(-ux, -uz);
    const jetWalk = (x, z) => { const dx = x - jc[0], dz = z - jc[1], U = dx * Math.cos(jry) - dz * Math.sin(jry), W = dx * Math.sin(jry) + dz * Math.cos(jry); return Math.abs(U) < jl / 2 && Math.abs(W) < 1.3 ? deckY : gy(x, z); };
    const def = { id: 'jatinga', seed: 2, nodes, walkY: jetWalk };
    api.villagers.push(...villagers(V, def, [
      { name: 'Sanjib Das', role: 'fisherman', costume: 'jt_fisher', seed: 21, start: 'jettyEnd', route: ['jettyEnd', 'jettyMid', 'jettyEnd', 'bankN'], speed: 0.9 },
      { name: 'Raju', role: 'boatman', costume: 'jt_boatman', seed: 22, start: 'bankN', route: ['bankN', 'jettyMid', 'mid', 'bankN'], speed: 1.25 },
      { name: 'Hemo', role: 'net mender', costume: 'jt_net', seed: 23, start: 'netN', route: ['netN', 'bankN', 'netN', 'wellN'], speed: 1.0 },
      { name: 'Anita Roy', role: 'shopkeeper', costume: 'jt_trader', female: true, seed: 24, start: 'stallN', route: ['stallN', 'stallN', 'mid', 'wellN'], speed: 1.1 },
      { name: 'Pintu', role: 'child', costume: 'jt_kid', seed: 25, kid: true, start: 'green', route: ['green', 'mid', 'bankN', 'jettyMid', 'road'], speed: 2.0 },
    ]));
    api.villages.push({ id: 'jatinga', houses: hs.length + 2, centre: [cx, cz], jetty: [jc[0], jc[1]] });
  }
  ctx.updaters.push((dt, time) => { if (!ctx.scene.visible) return; const k = railLit(ctx.lamps?.night ?? 0); for (const f of V.flames) f.update(time, k); });   // (the flames flicker; small embers by day)
  const m = V.b.build(ctx.propMat); if (m) { m.castShadow = true; ctx.scene.add(m); }
  const flat = F.build(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); if (flat) { flat.receiveShadow = true; ctx.scene.add(flat); }
  api.nodes = V.nodes; ctx.villages = api; return api;
}
void RIVER2;
