import * as THREE from 'three';
import { Batch } from './batch.js';
import { addAirbase } from './map2Airbase.js';
import { mulberry32, fbm } from '../noise.js';
import { addMap2Water } from './map2Water.js';
import { makeMap2Foliage, buildSeaGeometry, createSeaMaterial } from './map2Look.js';
import { planMap2Roads, resample as resampleRoad } from './map2Roads.js';
import { addMap2Villages } from './map2Villages.js';
import { addBeachSettlement } from './map2Beach.js';
import { addOilRig } from './map2Rig.js';
import { height2, MAP2, SEA, BEACH2, AIR, ROAD2, AIR_GATE, VILLAGES2, FALL_S, seaDist, riverAt, gorgeAt, gorgeLine, riverStations } from './map2Terrain.js';

/**
 * What stands on the Highlands (Map 2): jungle on the hills, the airbase at the end of the road, the sea on the far side and the oil rig out in it. There is no city.
 * Everything is added to ctx.scene (the Map 2 root, hidden while you are in Map 1). Called once, from buildMap2, after the terrain exists.
 */
const tick = () => new Promise((r) => setTimeout(r, 0));
const AX = MAP2.cx + AIR.x, AZ = MAP2.cz + AIR.z, Y = MAP2.baseY;

const segD = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz))); return Math.hypot(px - ax - dx * t, pz - az - dz * t); };
/** the village and base-ring roads (world coords, a point every 6 m, with half-width): trees keep clear of them like they do of the highway */
let ROAD_PTS = null;
const onRoadPlan = (x, z) => {
  ROAD_PTS ??= planMap2Roads().routes.filter((r) => r.mesh).flatMap((r) => resampleRoad(r.pts, 6).map((p) => [p[0], p[1], r.width / 2 + 3]));
  return ROAD_PTS.some(([a, b, r]) => Math.abs(a - x) < r && Math.abs(b - z) < r && Math.hypot(a - x, b - z) < r);
};
/** is (x, z) clear for a tree? (not on the pad, the road, the beach, the high rock, a steep slope, the river and its banks, the canyon walls, a village or the roads between them) */
export function treeSpot(x, z) {
  const lx = x - MAP2.cx, lz = z - MAP2.cz;
  if (Math.abs(lx - AIR.x) < AIR.hx + 60 && Math.abs(lz - AIR.z) < AIR.hz + 60) return null;
  if (Math.abs(lx) < 30 && z > ROAD2.z1 - 100 && z < ROAD2.z0 + 90) return null;     // (the road)
  for (const v of VILLAGES2) { if (Math.hypot(lx - v.x, lz - v.z) < v.r + 28 || segD(lx, lz, v.x, v.z, AIR_GATE.x, AIR_GATE.z) < 16) return null; }
  if (Math.hypot(lx - BEACH2.x, lz - BEACH2.z) < BEACH2.r + 20) return null;       // (the beach settlement)
  if (onRoadPlan(x, z)) return null;
  const y = height2(x, z);
  if (y < SEA.y + 3 || y > 230) return null;
  if (Math.abs(height2(x + 3, z) - y) > 2.6 || Math.abs(height2(x, z + 3) - y) > 2.6) return null;
  const q = riverAt(lx, lz), g = gorgeAt(lx, lz);
  if (q && (q.d < q.hw + 9 || (q.canyon > 0.25 && q.d < q.reach + 6))) return null;
  if (g && g.canyon > 0.25 && g.d < g.reach + 12) return null;
  return y;
}

function tree(b, col, x, y, z, s, kind) {
  if (kind === 'palm') {                                              // a leaning palm on the beach
    const lean = (s * 0.5) * (x % 2 > 1 ? 1 : -1);
    b.cyl(x + lean * 0.5, y + 3.2 * s, z, 0.14 * s, 0.24 * s, 6.4 * s, 0x8a6a45, 5, 0, 0, lean * 0.12);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.box(x + lean + Math.cos(a) * 1.6 * s, y + 6.3 * s, z + Math.sin(a) * 1.6 * s, 3.4 * s, 0.1, 0.7 * s, 0x3e9a3c, -a); }
    return;
  }
  if (kind === 'pine') {                                              // a dark conifer on the dry ridges
    b.cyl(x, y + 2 * s, z, 0.15 * s, 0.3 * s, 4 * s, 0x5a3f27, 5);
    for (let k = 0; k < 4; k++) b.cone(x, y + (3.2 + k * 2.2) * s, z, (2.6 - k * 0.5) * s, 3.4 * s, k % 2 ? 0x2a5a30 : 0x24502c, 6);
    if (col) col.addCircle(x, z, 0.4 * s, y - 2, y + 5);
    return;
  }
  if (kind === 'fern') { for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; b.box(x + Math.cos(a) * 0.7 * s, y + 0.55 * s, z + Math.sin(a) * 0.7 * s, 1.6 * s, 0.05, 0.4 * s, k % 2 ? 0x3f8f3a : 0x4aa044, -a, 0, 0.55); } return; }
  if (kind === 'bush') { b.sph(x, y + 0.6 * s, z, 0.9 * s, 0x2f6a2a, 1, 0.75, 1, 0); b.sph(x + 0.6 * s, y + 0.45 * s, z + 0.3 * s, 0.6 * s, 0x3a7a30, 1, 0.75, 1, 0); return; }
  if (kind === 'bamboo') {
    for (let k = 0; k < 7; k++) { const a = (k / 7) * Math.PI * 2, r = 0.35 + (k % 3) * 0.3, h = (7 + (k % 4) * 1.3) * s, ex = Math.cos(a) * 0.1, ez = Math.sin(a) * 0.1; b.cyl(x + Math.cos(a) * r, y + h / 2, z + Math.sin(a) * r, 0.05, 0.08, h, k % 2 ? 0x8fa84a : 0x7a9a40, 4, 0, ez, -ex); b.sph(x + Math.cos(a) * r + ex * h * 0.6, y + h - 0.6, z + Math.sin(a) * r + ez * h * 0.6, 1.0 * s, 0x5f9a3a, 1, 0.6, 1, 0); }
    return;
  }
  const big = kind === 'big';                                           // the great trees of the wet valleys: thicker, taller, with buttress roots
  if (big) for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + x; b.box(x + Math.cos(a) * 0.5 * s, y + 0.8 * s, z + Math.sin(a) * 0.5 * s, 0.25 * s, 1.6 * s, 1.1 * s, 0x5a3f27, -a); }
  b.cyl(x, y + 3.4 * s, z, 0.22 * s * (big ? 1.5 : 1), 0.4 * s * (big ? 1.5 : 1), 6.8 * s, 0x5a3f27, 5);
  const c1 = kind === 'dry' ? 0x4a6a2c : 0x1f5a28, c2 = kind === 'dry' ? 0x587a32 : 0x2a7330, c3 = kind === 'dry' ? 0x6a8a3a : 0x338038;
  b.sph(x, y + 7.2 * s, z, 3.2 * s, c1, 1, 0.85, 1, 1); b.sph(x + 1.4 * s, y + 8.8 * s, z - 0.8 * s, 2.4 * s, c2, 1, 0.85, 1, 1); b.sph(x - 1.2 * s, y + 9.6 * s, z + 1.0 * s, 2.0 * s, c3, 1, 0.85, 1, 1);
  if (col) col.addCircle(x, z, 0.45 * s * (big ? 1.5 : 1), y - 2, y + 6);
}
const rock = (b, x, y, z, s, c, rnd) => b.sph(x, y + 0.3 * s, z, s, c, 0.8 + rnd() * 0.5, 0.55 + rnd() * 0.3, 0.8 + rnd() * 0.5, 0);
const ROCKS = [0x77705f, 0x8a8478, 0x6a6558, 0x8d7a60];
function log(b, x, y, z, len, ry) { b.cyl(x, y + 0.4, z, 0.36, 0.42, len, 0x5a4332, 6, ry, 0, Math.PI / 2); b.cyl(x, y + 0.65, z, 0.22, 0.26, len * 0.6, 0x4a3828, 5, ry + 0.3, 0, Math.PI / 2); }

/** props along the river (reeds, bank rocks, driftwood; big boulders in the canyon) and the dry gorge (red boulders, dry scrub) that fall in this tile */
function scenery(ctx, b, st, gl, x0, z0, T, rnd, budget) {
  const inT = (p) => { const x = MAP2.cx + p.x, z = MAP2.cz + p.z; return x >= x0 && x < x0 + T && z >= z0 && z < z0 + T; };
  for (let i = 1; i < st.length - 1; i++) {
    const p = st[i]; if (!inT(p)) continue;
    const a = st[i - 1], c = st[i + 1], l = Math.hypot(c.x - a.x, c.z - a.z) || 1, nx = -(c.z - a.z) / l, nz = (c.x - a.x) / l;
    for (const side of [1, -1]) {
      if (rnd() < 0.55) { const d = p.hw + 1.8 + rnd() * 2.5, x = MAP2.cx + p.x + nx * side * d, z = MAP2.cz + p.z + nz * side * d, y = height2(x, z); if (p.cw < 0.4 && y > p.y + 0.3) for (let k = 0; k < 4; k++) b.cyl(x + (rnd() - 0.5) * 1.4, y + 0.8, z + (rnd() - 0.5) * 1.4, 0.015, 0.03, 1.7 + rnd() * 0.5, 0x8fae4f, 3); }
      if (rnd() < (p.cw > 0.3 ? 0.55 : 0.25)) {
        const d = p.hw - 2 + rnd() * 8, x = MAP2.cx + p.x + nx * side * d, z = MAP2.cz + p.z + nz * side * d, big = p.cw > 0.3 ? 1.2 + rnd() * 2.2 : 0.4 + rnd() * 0.9, y = Math.max(height2(x, z), p.y - 0.4);
        rock(b, x, y, z, big, ROCKS[Math.floor(rnd() * 4)], rnd);
        if (big > 1.7 && budget.n > 0 && Math.abs(p.s - FALL_S) > 8) { ctx.col.addCircle(x, z, big * 0.8, y - 1, y + big * 0.9); budget.n--; }
      }
      if (rnd() < 0.05 && p.cw < 0.3) { const d = p.hw + 4 + rnd() * 4, x = MAP2.cx + p.x + nx * side * d, z = MAP2.cz + p.z + nz * side * d; log(b, x, height2(x, z), z, 4 + rnd() * 3, Math.atan2(c.x - a.x, c.z - a.z) + (rnd() - 0.5)); }
    }
  }
  for (let i = 0; i < gl.length; i++) {
    const p = gl[i]; if (!inT(p) || p.cw < 0.3) continue;
    for (let k = 0; k < 2; k++) {
      const x = MAP2.cx + p.x + (rnd() - 0.5) * 36, z = MAP2.cz + p.z + (rnd() - 0.5) * 36, y = height2(x, z), r = rnd();
      if (Math.abs(y - p.floor) > 4) continue;
      if (r < 0.5) { const s = 0.5 + rnd() * 2.2; rock(b, x, y, z, s, [0xa8472c, 0xb5602f, 0x8f3b26, 0xc99a6a][Math.floor(rnd() * 4)], rnd); if (s > 1.7 && budget.n > 0) { ctx.col.addCircle(x, z, s * 0.8, y - 1, y + s); budget.n--; } }
      else if (r < 0.8) { b.sph(x, y + 0.4, z, 0.7, 0x8a8a4a, 1, 0.6, 1, 0); b.sph(x + 0.5, y + 0.3, z + 0.2, 0.5, 0x9a9a52, 1, 0.6, 1, 0); }
      else if (r < 0.9) { b.cyl(x, y + 1.6, z, 0.12, 0.2, 3.2, 0x5a4a3a, 5); b.cyl(x + 0.5, y + 2.6, z, 0.05, 0.08, 1.4, 0x5a4a3a, 4, 0, 0, 0.9); }
    }
  }
}

/** the jungle: trees in 1 km tiles (one mesh each, so the ones you cannot see are not drawn). Tall dark jungle trees in the wet valleys, thin pale pines on the dry ridges, ferns and bushes below, bamboo clumps by the river, palms on the beach */
async function jungle(ctx, onProgress = () => {}) {
  const foliage = makeMap2Foliage(ctx.propMat);                      // (the shared foliage grade + wind, for every tree tile: one extra material, no extra draw calls)
  const TILE = 1000, n = MAP2.size / TILE, rnd = mulberry32(7021), st = riverStations().filter((p) => seaDist(p.x, p.z) < -30), gl = gorgeLine(), budget = { n: 70 };
  for (let tj = 0; tj < n; tj++) {
    for (let ti = 0; ti < n; ti++) {
      const b = new Batch(), x0 = MAP2.cx - MAP2.half + ti * TILE, z0 = MAP2.cz - MAP2.half + tj * TILE; let count = 0;
      scenery(ctx, b, st, gl, x0, z0, TILE, rnd, budget);
      for (let z = z0; z < z0 + TILE; z += 22) for (let x = x0; x < x0 + TILE; x += 22) {
        const px = x + (rnd() - 0.5) * 22, pz = z + (rnd() - 0.5) * 22, lx = px - MAP2.cx, lz = pz - MAP2.cz;
        if (Math.abs(lx) > MAP2.half - 300 || Math.abs(lz) > MAP2.half - 300) continue;
        const q = riverAt(lx, lz), wet = q && q.canyon < 0.2 && q.d < q.reach ? 1 - q.d / q.reach : 0;           // 0..1 how deep in a river valley we are
        const dens = 0.25 + 0.75 * fbm(lx * 0.004 + 20, lz * 0.004 + 20, 3, 71) + 0.35 * wet;
        if (rnd() > dens * 0.55) { if (rnd() < 0.35) { const y = treeSpot(px, pz); if (y !== null && y < 200) tree(b, null, px, y, pz, 0.7 + rnd() * 0.7, rnd() < 0.5 ? 'fern' : 'bush'); } continue; }
        const y = treeSpot(px, pz); if (y === null) continue;
        const beach = lz < SEA.coast + 950 && seaDist(lx, lz) > -260;           // palms near the sea, jungle trees inland
        if (beach && y > SEA.y + 14) continue;
        const near = Math.abs(lx) < 320 && lz > AIR.z - 100;           // solid trunks beside the road you drive in on; far trees are for looking at
        const kind = beach ? 'palm' : y > 140 + 40 * rnd() ? (rnd() < 0.55 ? 'pine' : 'dry') : q && q.d < q.hw + 45 && rnd() < 0.3 ? 'bamboo' : wet > 0.3 && rnd() < 0.5 ? 'big' : 'jungle';
        tree(b, near ? ctx.col : null, px, y, pz, (kind === 'big' ? 1.1 : 0.8) + rnd() * 0.7, kind); if (++count > 3200) break;
      }
      const m = b.build(foliage); if (m) { m.matrixAutoUpdate = false; m.castShadow = false; ctx.scene.add(m); }   // (1 km tiles of far trees: they never cast into the 56 m shadow map)
    }
    onProgress(0.95 + 0.05 * ((tj + 1) / n), 'Planting the jungle'); await tick();
  }
}

/**
 * THE OPEN SEA. The 5 km grid ends at the south edge, but the ocean does not: a translucent water plane runs 9 km past the edge (to the horizon: the fog, FogExp2, swallows everything
 * beyond ~900 m, in the colour of the sky's horizon), an opaque sea-bed plane (the colour of the bed seen through the water) closes the void beyond the grid, and the player
 * is stopped by INVISIBLE walls (colliders) 40 m inside the grid edge on the south, east and west - no mountains. water2 (waterLevelAt) is the sea level anywhere in the south.
 */
const OCEAN = 9000;
function sea(ctx) {
  const x0 = MAP2.cx - MAP2.half - OCEAN, x1 = MAP2.cx + MAP2.half + OCEAN, zN = MAP2.cz + SEA.coast + 500, zS = MAP2.cz - MAP2.half - OCEAN, edgeZ = MAP2.cz - MAP2.half;
  // the water surface: a gridded shader plane (fine around the coast so the shore foam follows the real beach, coarse out to the horizon), look-driven in map2Look.js
  const half = MAP2.half, N = ctx.N, hs = ctx.heights;
  const ground = hs ? (x, z) => { const u = (x - (MAP2.cx - half)) / MAP2.cell, v = (z - (MAP2.cz - half)) / MAP2.cell; if (u < 0 || v < 0 || u > N - 1 || v > N - 1) return SEA.floor; const i = Math.min(N - 2, Math.floor(u)), j = Math.min(N - 2, Math.floor(v)), fu = u - i, fv = v - j, k = j * N + i; return (hs[k] * (1 - fu) + hs[k + 1] * fu) * (1 - fv) + (hs[k + N] * (1 - fu) + hs[k + N + 1] * fu) * fv; } : height2;
  const sg = buildSeaGeometry({ x0, x1, z0: zS, z1: zN, fx0: MAP2.cx - half, fx1: MAP2.cx + half, fz0: MAP2.cz + SEA.coast - 700, fz1: zN, step: 12, y: 0 }, (x, z) => SEA.y - ground(x, z));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(sg.positions, 3)); g.setAttribute('aDepth', new THREE.BufferAttribute(sg.depths, 1)); g.setIndex(new THREE.BufferAttribute(sg.index, 1)); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, createSeaMaterial({ x: MAP2.cx, z: MAP2.cz })); m.position.y = SEA.y; m.renderOrder = 2; m.receiveShadow = false; m.castShadow = false; m.frustumCulled = false; m.name = 'open sea'; ctx.scene.add(m);
  const bedMat = new THREE.MeshStandardMaterial({ color: 0x6f8f93, roughness: 1, metalness: 0 });
  const strip = (xa, xb, za, zb) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(xb - xa, zb - za), bedMat); p.rotation.x = -Math.PI / 2; p.position.set((xa + xb) / 2, SEA.floor - 0.05, (za + zb) / 2); p.receiveShadow = false; ctx.scene.add(p); };
  strip(x0, x1, zS, edgeZ); strip(x0, MAP2.cx - MAP2.half, edgeZ, zN); strip(MAP2.cx + MAP2.half, x1, edgeZ, zN);
  const lim = MAP2.half - 40, y0 = SEA.floor - 20, y1 = SEA.y + 300, zTop = MAP2.cz + SEA.coast + 600;
  ctx.col.addBox(MAP2.cx, MAP2.cz - lim - 5, lim + 10, 5, 0, y0, y1);
  for (const sx of [-1, 1]) ctx.col.addBox(MAP2.cx + sx * (lim + 5), (MAP2.cz - lim + zTop) / 2, 5, (zTop - (MAP2.cz - lim)) / 2 + 5, 0, y0, y1);
}

export async function addMap2Features(ctx, onProgress = () => {}) {
  onProgress(0.9, 'Building the airbase'); addAirbase(ctx); await tick();
  onProgress(0.93, 'Filling the sea'); sea(ctx); addBeachSettlement(ctx); ctx.rig = addOilRig(ctx); await tick();
  onProgress(0.94, 'Running the river'); addMap2Water(ctx); await tick();
  onProgress(0.945, 'Building the villages'); addMap2Villages(ctx); await tick();
  onProgress(0.95, 'Planting the jungle'); await jungle(ctx, onProgress);
}
