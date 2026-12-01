import * as THREE from 'three';
import { MAP2, ROAD2, AIR, AIR_GATE, VILLAGES2, RIVER2, height2, water2 } from './map2Terrain.js';
import { EXP6, AIRROAD } from './roadSpecs.js';
import { installMap2Traffic } from '../agents/trafficMap2.js';
import { createNightLights, streetLamp, lampK } from './map2NightLights.js';
import { getRoadMaterial, setRoadAttrs, CELL as RCELL } from './roadAtlas.js';

/**
 * MAP 2 ROADS (the Highlands): the routes the traffic drives on, and the road meshes that are not part of the highway.
 *
 *   highway   x = 0, z 1900 -> 850 (local): built by map2.js (EXP6, 6 lanes); here only its route (the lane centres are EXP6.laneCentre(k))
 *   gate      the end of the highway through AIR_GATE (0, 1030) down to the base ring
 *   ring      the perimeter road inside the airbase (a closed rounded rectangle on the flat pad, north of the apron), 9 m wide, two lanes
 *   haflong   two-lane road from the highway (just north of the airbase) to HAFLONG (west), draped on the terrain
 *   jatinga   the same to JATINGA (south-east)
 * The village roads are found by a small A* over height2 / water2 (never through water, away from the river, as gentle as the land allows: it tries a 12 % grade
 * first and only then 16 / 20 / 30 %), smoothed, and draped on the terrain mesh (y = the terrain mesh + 0.12, so they never sink into the 5 m cells).
 * They are asphalt next to the highway, gravel in the middle and pale brown dirt for the village part, and end in a small turn-around circle at the village centre.
 *
 * Everything is in WORLD coordinates ([x, z], x about 20000). `planMap2Roads()` is pure (heights and water only) and cached; `addMap2Roads(ctx)` adds the meshes to
 * ctx.scene and starts the traffic (agents/trafficMap2.js).
 */
const L2W = (lx, lz) => [MAP2.cx + lx, MAP2.cz + lz];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** the base ring (local coordinates): a rounded rectangle on the flat pad, north of the apron and the parked aeroplanes. Change here if the airbase layout moves. */
export const BASE_RING = { x0: -340, x1: 340, z0: 944, z1: 996, corner: 16, lane: 3.0 };   // (north of the terminal canopy (z 931) and the hangars (z 934), and inside the car park rows, which sit at z 951..985; the pad ends at z 1000)
/** where the village roads leave the highway: the first z (local) that gives a usable road is taken (the junction sits on the highway's west / east edge) */
export const JUNCTION_Z = [1125, 1175, 1235];
/** the village road turn-around circle radius at the village centre (m) */
export const TURN_R = 9;
/** local z where the 6-lane expressway becomes the two-lane base access road (south of the village junctions at 1125+, north of the gate at 1030) */
export const AIR_NARROW = 1105;
export const ROAD_WIDTH = { highway: EXP6.width, apron: 9, gravel: 7.2, dirt: 6.4 };
/** slope limits tried in order by the road finder (rise / run) */
export const SLOPE_CAPS = [0.12, 0.16, 0.2, 0.3];

// ---------------------------------------------------------------- A*
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(f, v) { const a = this.a; a.push([f, v]); let i = a.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) { a[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && a[l][0] < a[m][0]) m = l; if (r < a.length && a[r][0] < a[m][0]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; i = m; } }
    return top[1];
  }
}

const segDist = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)); return Math.hypot(a[0] + dx * t - px, a[1] + dz * t - pz); };
const riverWorld = RIVER2.pts.map(([x, z]) => L2W(x, z));
/** distance from (x, z) to the river's centre line (world) */
export const riverDist = (x, z) => { let d = 1e9; for (let i = 1; i < riverWorld.length; i++) d = Math.min(d, segDist(x, z, riverWorld[i - 1], riverWorld[i])); return d; };

/** local (x, z) the roads must never enter: the airbase pad and its apron fence (the highway corridor is kept free of side roads except at the junction), the tunnel hill, the mountain rim */
export function forbidden(x, z) {
  const lx = x - MAP2.cx, lz = z - MAP2.cz;
  if (Math.abs(lx) < AIR.hx + 60 && lz > AIR.z - AIR.hz - 60 && lz < AIR.z + AIR.hz + 60) return true;
  if (Math.abs(lx) < 30 && lz > ROAD2.z1 - 20 && lz < ROAD2.z0 + 40) return true;
  if (lz > TUNNEL_STOP || Math.abs(lx) > MAP2.half - 420 || Math.abs(lz) > MAP2.half - 420) return true;
  return false;
}
const TUNNEL_STOP = ROAD2.z0 - 120 - MAP2.cz;

const latticeCaches = new WeakMap();
function latticeOf(height, water, cell) {
  let byWater = latticeCaches.get(height); if (!byWater) latticeCaches.set(height, byWater = new WeakMap());
  let byCell = byWater.get(water); if (!byCell) byWater.set(water, byCell = new Map());
  let L = byCell.get(cell);
  if (!L) {
    const H = new Map(), WET = new Map();
    L = { H, WET, h: (i, j) => { const k = i * 65536 + j; let v = H.get(k); if (v === undefined) H.set(k, v = height(i * cell, j * cell)); return v; }, wet: (i, j) => { const k = i * 65536 + j; let v = WET.get(k); if (v === undefined) WET.set(k, v = water(i * cell, j * cell) > L.h(i, j) - 0.6 ? 1 : 0); return v; } };
    byCell.set(cell, L);
  }
  return L;
}

/** Ramer-Douglas-Peucker */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  let mx = 0, mi = 0; const a = pts[0], b = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i][0], pts[i][1], a, b); if (d > mx) { mx = d; mi = i; } }
  if (mx <= tol) return [a, b];
  return [...simplify(pts.slice(0, mi + 1), tol).slice(0, -1), ...simplify(pts.slice(mi), tol)];
}
/** round every corner of an open polyline with a quadratic curve that starts and ends at most `r` metres from it (never more than half an edge) */
const roundOpen = (pts, r, steps = 8) => {
  if (!r || pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], p = pts[i], b = pts[i + 1], la = dist(a, p), lb = dist(b, p), c = Math.min(r, la / 2, lb / 2);
    const s = [p[0] + ((a[0] - p[0]) / la) * c, p[1] + ((a[1] - p[1]) / la) * c], e = [p[0] + ((b[0] - p[0]) / lb) * c, p[1] + ((b[1] - p[1]) / lb) * c];
    for (let k = 0; k <= steps; k++) { const t = k / steps, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  }
  out.push(pts[pts.length - 1]); return out;
};
/** a polyline resampled every `step` metres (the first and last points are kept) */
export function resample(pts, step) {
  const out = [pts[0]]; let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = dist(a, b); if (l < 1e-9) continue;
    let d = step - carry;
    while (d < l) { out.push([a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l]); d += step; }
    carry = l - (d - step);
  }
  const last = pts[pts.length - 1]; if (dist(out[out.length - 1], last) > step * 0.3) out.push(last); else out[out.length - 1] = last;
  return out;
}
/** how steep and how wet a polyline is: { len, maxSlope, over12 (fraction of samples steeper than 12 %), wet (samples in or within 0.5 m of water) } */
export function roadStats(pts, { height = height2, water = water2, step = 6 } = {}) {
  let len = 0, maxSlope = 0, over = 0, n = 0, wet = 0;
  const r = resample(pts, step);
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i], d = dist(a, b) || 1, s = Math.abs(height(b[0], b[1]) - height(a[0], a[1])) / d;
    len += d; maxSlope = Math.max(maxSlope, s); if (s > 0.12) over++; n++;
  }
  for (const p of r) if (water(p[0], p[1]) > height(p[0], p[1]) - 0.5) wet++;
  return { len, maxSlope, over12: n ? over / n : 0, wet };
}

/**
 * Find a road from `start` to `goal` (world [x, z]) over the terrain: A* on a 10 m lattice (8 neighbours, cost = distance * (1 + (slope / 8 %)^2), never through water or
 * within 10 m of it, never within `riverClear` of the river, never in `forbidden()` ground, never steeper than the current cap), then simplified and smoothed.
 * Returns { pts, cap, ...roadStats } or null. `caps` are tried in order (the gentlest first).
 */
export function findRoadPath(start, goal, { height = height2, water = water2, cell = 10, margin = 450, caps = SLOPE_CAPS, riverClear = 36, avoid = forbidden, free = 3 } = {}) {
  const lat = latticeOf(height, water, cell);
  const i0 = Math.floor((Math.min(start[0], goal[0]) - margin) / cell), i1 = Math.ceil((Math.max(start[0], goal[0]) + margin) / cell);
  const j0 = Math.floor((Math.min(start[1], goal[1]) - margin) / cell), j1 = Math.ceil((Math.max(start[1], goal[1]) + margin) / cell);
  const W = i1 - i0 + 1, Hh = j1 - j0 + 1, N = W * Hh, si = Math.round(start[0] / cell), sj = Math.round(start[1] / cell), gi = Math.round(goal[0] / cell), gj = Math.round(goal[1] / cell);
  const nodeBlocked = new Int8Array(N);                                   // 0 unknown, 1 free, 2 blocked
  const nearEnds = (i, j) => (Math.abs(i - si) <= free && Math.abs(j - sj) <= free) || (Math.abs(i - gi) <= free && Math.abs(j - gj) <= free);
  const blocked = (i, j) => {
    const k = (j - j0) * W + (i - i0); if (nodeBlocked[k]) return nodeBlocked[k] === 2;
    let b = false; const x = i * cell, z = j * cell;
    if (!nearEnds(i, j)) b = lat.wet(i, j) || lat.wet(i + 1, j) || lat.wet(i - 1, j) || lat.wet(i, j + 1) || lat.wet(i, j - 1) || riverDist(x, z) < riverClear || avoid(x, z);
    nodeBlocked[k] = b ? 2 : 1; return b;
  };
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const cap of caps) {
    const g = new Float32Array(N).fill(1e30), from = new Int32Array(N).fill(-1), done = new Uint8Array(N), open = new Heap(), idx = (i, j) => (j - j0) * W + (i - i0);
    if (si < i0 || si > i1 || sj < j0 || sj > j1 || gi < i0 || gi > i1 || gj < j0 || gj > j1) return null;
    g[idx(si, sj)] = 0; open.push(0, idx(si, sj));
    let found = false;
    while (open.size) {
      const k = open.pop(); if (done[k]) continue; done[k] = 1;
      const ci = (k % W) + i0, cj = ((k / W) | 0) + j0;
      if (ci === gi && cj === gj) { found = true; break; }
      for (const [di, dj] of N8) {
        const ni = ci + di, nj = cj + dj; if (ni < i0 || ni > i1 || nj < j0 || nj > j1) continue;
        const nk = idx(ni, nj); if (done[nk] || blocked(ni, nj)) continue;
        const d = Math.hypot(di, dj) * cell, sl = Math.abs(lat.h(ni, nj) - lat.h(ci, cj)) / d; if (sl > cap) continue;
        const c = g[k] + d * (1 + (sl / 0.08) ** 2);
        if (c < g[nk]) { g[nk] = c; from[nk] = k; open.push(c + Math.hypot(ni - gi, nj - gj) * cell, nk); }
      }
    }
    if (!found) continue;
    const raw = []; for (let k = idx(gi, gj); k >= 0; k = from[k]) raw.push([((k % W) + i0) * cell, (((k / W) | 0) + j0) * cell]);
    raw.reverse(); raw[0] = start; raw[raw.length - 1] = goal;
    let best = null;
    for (const [tol, r] of [[cell * 0.8, 45], [cell * 0.6, 28], [cell * 0.4, 14], [0, 0]]) {   // the smoothest version that is still dry (and not much steeper than the lattice path)
      const pts = resample(roundOpen(tol ? simplify(raw, tol) : raw, r), 6), st = roadStats(pts, { height, water });
      if (st.wet === 0 && (!best || st.maxSlope <= cap * 1.35)) { best = { pts, cap, ...st }; if (st.maxSlope <= cap * 1.35) break; }
    }
    if (best) return best;
  }
  return null;
}

// ---------------------------------------------------------------- the plan (routes)
let PLAN = null;
const hwPts = (z0, z1, step = 25) => { const n = Math.max(1, Math.round(Math.abs(z1 - z0) / step)); return Array.from({ length: n + 1 }, (_, k) => [MAP2.cx, MAP2.cz + z0 + ((z1 - z0) * k) / n]); };
function ringCentre() {
  const { x0, x1, z0, z1, corner: r } = BASE_RING, cs = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => L2W(x, z)), n = cs.length, out = [];
  for (let i = 0; i < n; i++) {                                                    // (a rounded rectangle, one quadratic corner per vertex)
    const p = cs[i], a = cs[(i + n - 1) % n], b = cs[(i + 1) % n], la = dist(a, p), lb = dist(b, p), c = Math.min(r, la / 2, lb / 2);
    const s = [p[0] + ((a[0] - p[0]) / la) * c, p[1] + ((a[1] - p[1]) / la) * c], e = [p[0] + ((b[0] - p[0]) / lb) * c, p[1] + ((b[1] - p[1]) / lb) * c];
    for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]); }
  }
  return out;
}
const pathLen = (pts) => { let l = 0; for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]); return l; };

/**
 * The road plan: { routes, villages, stats }. Each route: { id, type: 'highway' | 'apron' | 'gravel' | 'dirt', zone: 'highway' | 'apron' | 'village', pts: [[x, z], ...] (the centre line, world),
 * closed, width, mesh (true when addMap2Roads draws it), flat (true on the pad), dirtFrom (village roads: metres from the highway where the dirt starts) }.
 * Cached; pure (it only reads height2 / water2).
 */
export function planMap2Roads(opts = {}) {
  if (PLAN && !opts.fresh) return PLAN;
  const routes = [];
  routes.push({ id: 'highway', type: 'highway', zone: 'highway', pts: hwPts(ROAD2.z0 - MAP2.cz, ROAD2.z1 - MAP2.cz), closed: false, width: ROAD_WIDTH.highway, mesh: false, flat: true });
  routes.push({ id: 'gate', type: 'apron', zone: 'apron', pts: hwPts(AIR_GATE.z + 45, BASE_RING.z1 + 16, 15), closed: false, width: ROAD_WIDTH.apron, mesh: false, flat: true });
  routes.push({ id: 'ring', type: 'apron', zone: 'apron', pts: ringCentre(), closed: true, width: ROAD_WIDTH.apron, mesh: true, flat: true });
  const villages = [], stats = {};
  for (const v of VILLAGES2) {
    const goal = L2W(v.x, v.z), side = v.x < 0 ? -1 : 1;
    let best = null;
    for (const jz of JUNCTION_Z) {
      const start = L2W(side * (EXP6.half + 0.5), jz), r = findRoadPath(start, goal, opts.find);
      if (r && (!best || r.cap < best.cap || (r.cap === best.cap && r.len < best.len - 150))) best = r;
    }
    stats[v.id] = best ? { cap: best.cap, len: Math.round(best.len), maxSlope: +best.maxSlope.toFixed(3), over12: +best.over12.toFixed(3), wet: best.wet } : null;
    villages.push({ id: v.id, name: v.name, x: goal[0], z: goal[1], r: v.r, turn: { x: goal[0], z: goal[1], R: TURN_R } });
    if (!best) continue;
    const len = pathLen(best.pts);
    routes.push({ id: `${v.id}-road`, type: 'dirt', zone: 'village', village: v.id, pts: best.pts, closed: false, width: ROAD_WIDTH.dirt, mesh: true, flat: false, dirtFrom: len * 0.3, gravelFrom: len * 0.12, length: len });
  }
  PLAN = { routes, villages, stats, baseRing: BASE_RING };
  return PLAN;
}
/** the routes for the traffic: [{ id, type, zone, pts: [[x, z], ...], closed, width }] (world coordinates) */
export const getMap2Routes = () => planMap2Roads().routes;

// ---------------------------------------------------------------- meshes
const CELL = MAP2.cell, HALF = MAP2.half, hCache = new Map();
const gh = (i, j) => { const k = i * 4096 + j; let v = hCache.get(k); if (v === undefined) hCache.set(k, v = height2(MAP2.cx - HALF + i * CELL, MAP2.cz - HALF + j * CELL)); return v; };
/** the height of the terrain MESH (its 5 m cells are split along the b-c diagonal, as in map2.js) at world (x, z): a road laid on it never sinks into a cell */
export function meshHeight(x, z) {
  const u = (x - MAP2.cx + HALF) / CELL, v = (z - MAP2.cz + HALF) / CELL, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const a = gh(i, j), b = gh(i + 1, j), c = gh(i, j + 1), d = gh(i + 1, j + 1);
  return fu + fv <= 1 ? a + fu * (b - a) + fv * (c - a) : d + (1 - fu) * (c - d) + (1 - fv) * (b - d);
}
const col = (hex) => new THREE.Color(hex);
const ASPHALT = col(0x3a3c40), GRAVEL = col(0x8f8a7d), DIRT = col(0xb59a74), RUT = col(0x9c8460), MARK = col(0xe9e3c8), YELLOW = col(0xd9b72b);

/** a ribbon along `pts` (every `step` m), `width` wide with 3 vertices across, draped by yFn(x, z) + lift; colourFn(s) gives the colour at distance s */
function ribbon(pts, width, { closed = false, step = 4, yFn, lift = 0.12, colour, from = 0, to = Infinity, offset = 0, cell = RCELL.NONE }) {   // cell: the road-atlas cell, or fn(arc length) -> cell
  const P = resample(closed ? [...pts, pts[0]] : pts, step), pos = [], clr = [], idx = [], cl = [];
  const total = pathLen(P), n = P.length; let s = 0;
  for (let i = 0; i < n; i++) {
    if (i) s += dist(P[i - 1], P[i]);
    if (s < from - step) continue; if (s > to + step) break;
    const p = P[i], q0 = P[Math.max(0, i - 1)], q1 = P[Math.min(n - 1, i + 1)], l = dist(q0, q1) || 1, tx = (q1[0] - q0[0]) / l, tz = (q1[1] - q0[1]) / l, nx = -tz, nz = tx, c = colour(s / (total || 1), s), ce = typeof cell === 'function' ? cell(s) : cell;
    for (const w of [-width / 2, 0, width / 2]) { const x = p[0] + nx * (w + offset), z = p[1] + nz * (w + offset); pos.push(x, yFn(x, z) + lift, z); clr.push(c.r, c.g, c.b); cl.push(ce); }
    if (pos.length > 9) { const k = pos.length / 3 - 6; idx.push(k, k + 3, k + 1, k + 1, k + 3, k + 4, k + 1, k + 4, k + 2, k + 2, k + 4, k + 5); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nrm = g.attributes.normal; for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
  g.setAttribute('aCell', new THREE.Float32BufferAttribute(cl, 1));   // (merge() below adds the world-metre uv)
  return g;
}
const merge = (geos) => {
  const pos = [], clr = [], idx = [], cl = []; let off = 0;
  for (const g of geos) { const p = g.attributes.position, c = g.attributes.color, a = g.attributes.aCell; for (let i = 0; i < p.count; i++) { pos.push(p.getX(i), p.getY(i), p.getZ(i)); clr.push(c.getX(i), c.getY(i), c.getZ(i)); cl.push(a.getX(i)); } for (const k of g.index.array) idx.push(k + off); off += p.count; g.dispose(); }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(clr, 3)); g.setIndex(idx); g.computeVertexNormals();
  const nrm = g.attributes.normal; for (let i = 0; i < nrm.count; i++) if (nrm.getY(i) < 0) nrm.setXYZ(i, -nrm.getX(i), -nrm.getY(i), -nrm.getZ(i));
  setRoadAttrs(g, (i) => cl[i]); g.computeBoundingSphere(); return g;
};
const roadMaterial = (offset) => getRoadMaterial({ offset, side: THREE.DoubleSide });   // (double-sided: a ribbon laid toward -z has its face turned away)
const lerpC = (a, b, t) => new THREE.Color().copy(a).lerp(b, Math.max(0, Math.min(1, t)));
const padY = () => MAP2.baseY + 0.2;

/** the meshes of the plan (a THREE.Group): the ring road on the pad, the village roads on the land, turn-around circles, centre-line marks */
export function buildRoadMeshes(plan = planMap2Roads()) {
  const root = new THREE.Group(); root.name = 'map2 roads';
  const flat = [], draped = [], marksFlat = [], marksDraped = [];
  for (const r of plan.routes) {
    if (!r.mesh) continue;
    const yFn = r.flat ? padY : meshHeight, wrapY = r.flat ? () => padY() : meshHeight, total = r.length ?? pathLen(r.pts);
    if (r.zone === 'apron') {
      flat.push(ribbon(r.pts, r.width, { closed: r.closed, step: 6, yFn: wrapY, lift: 0, colour: () => ASPHALT, cell: RCELL.ASPHALT }));
      marksFlat.push(...dashes(r.pts, r.closed, wrapY, 0.03, MARK, 3, 5, 0.2));
    } else {                                                                       // a village road: asphalt by the highway, gravel, then dirt
      const colourOf = (s) => (s < r.gravelFrom ? ASPHALT : s < r.dirtFrom ? lerpC(ASPHALT, GRAVEL, (s - r.gravelFrom) / Math.max(1, r.dirtFrom * 0.5 - r.gravelFrom)) : lerpC(GRAVEL, DIRT, (s - r.dirtFrom) / Math.max(1, total * 0.25)));
      draped.push(ribbon(r.pts, r.width, { step: 4, yFn, lift: 0.12, colour: (_t, s) => colourOf(s), cell: (s) => (s < r.gravelFrom ? RCELL.ASPHALT : s < r.dirtFrom ? RCELL.GRAVEL : RCELL.DIRT) }));
      for (const o of [-1.1, 1.1]) draped.push(ribbon(r.pts, 0.5, { step: 4, yFn, lift: 0.15, offset: o, from: r.dirtFrom, colour: () => RUT, cell: RCELL.DIRT }));   // (two wheel ruts on the dirt part)
      marksDraped.push(...dashes(r.pts, false, yFn, 0.18, YELLOW, 2.5, 5, 0.18, 0, r.gravelFrom * 1.5));
    }
  }
  for (const v of plan.villages) {                                                  // the turn-around circle at the village centre (a ring road 6.4 m wide)
    const { x, z, R } = v.turn, ring = Array.from({ length: 28 }, (_, k) => [x + Math.cos((k / 28) * 6.2832) * R, z + Math.sin((k / 28) * 6.2832) * R]);
    draped.push(ribbon(ring, 6.4, { closed: true, step: 3, yFn: meshHeight, lift: 0.13, colour: () => DIRT, cell: RCELL.DIRT }));
  }
  const add = (geos, offset, name) => { const g = merge(geos); if (!g) return; const m = new THREE.Mesh(g, roadMaterial(offset)); m.name = name; m.receiveShadow = true; m.frustumCulled = true; root.add(m); };
  add(flat, -6, 'base ring'); add(marksFlat, -8, 'base ring marks'); add(draped, -3, 'village roads'); add(marksDraped, -5, 'village road marks');
  return root;
}
/** dashed centre line (white / yellow dashes `dash` long every `dash + gap`) along pts */
function dashes(pts, closed, yFn, lift, colour, dash, gap, width, from = 0, to = Infinity) {
  const P = resample(closed ? [...pts, pts[0]] : pts, 1), total = P.length - 1, out = [];
  for (let s = from; s < Math.min(total, to) - dash; s += dash + gap) out.push(ribbon(P.slice(Math.floor(s), Math.ceil(s + dash) + 1), width, { step: 1.5, yFn, lift, colour: () => colour }));
  return out;
}

/** where the pooled highway lamps and the edge posts stand (local z, every `LAMP_STEP` m from the tunnel end), exported for the tests */
export const NIGHT_ROAD = { lampStep: 32, lampFrom: 130, lampArm: 2.4, lampH: 10, postStep: 40, ringStep: 50, ringOff: 7 };
export function highwayLampZs() { const out = []; for (let a = 14 + 32 * Math.ceil((NIGHT_ROAD.lampFrom - 14) / 32); ROAD2.z0 - a > ROAD2.z1; a += NIGHT_ROAD.lampStep) out.push(ROAD2.z0 - a); return out; }

/**
 * The night look of the Map 2 roads: the highway's double-arm median lamps join the shared lamp pool (their glowing heads are built by roadDress.js), reflective edge posts
 * along the highway, lamp posts along the base ring road. Everything stays dark by day (lampK(night) = 0).
 */
export function addMap2RoadLights(ctx) {
  const NL = createNightLights(ctx, { name: 'road lights' }), Y = MAP2.baseY;
  // highway: pooled lamps at the arm tips (same spacing as the dressing: 14 + 32 k from the tunnel end, both arms)
  for (const z of highwayLampZs()) for (const sg of [-1, 1]) { NL.pool(MAP2.cx + sg * 6, Y + 0.25, z, 10, 0xb89a5c, 15); NL.lamp({ x: MAP2.cx + sg * NIGHT_ROAD.lampArm, y: Y + NIGHT_ROAD.lampH - 0.2, z, intensity: 230, range: 30, size: 3.4, prio: 1.1 }); }   // (+ a soft pool of light on the carriageway under each arm)
  // reflective edge posts on both outer edges (white), not under the airbase gate canopy
  const P = NL.group('road posts', { base: 0.45, gain: 1.6, k: (n) => 0.25 + 0.75 * lampK(n), fade: [90, 190] }), gateZ = MAP2.cz + AIR_GATE.z;
  for (let z = ROAD2.z0 - NIGHT_ROAD.lampFrom; z > ROAD2.z1; z -= NIGHT_ROAD.postStep) {
    if (Math.abs(z - gateZ) < 16) continue;
    for (const sg of [-1, 1]) { const x = MAP2.cx + sg * ((z > MAP2.cz + AIR_NARROW ? EXP6 : AIRROAD).half + 1.0); NL.posts.box(x, Y + 0.45, z, 0.1, 0.9, 0.1, 0xe8e8e0); P.box(x, Y + 0.8, z, 0.12, 0.2, 0.12, 0xfff4d8, 0.9); }
  }
  // the base ring road: lamp posts on both long sides (north side outside the ring, south side inside), not on the gate road
  const R = BASE_RING, G = NL.group('ring lamp heads', { base: 0.1, gain: 1.5, k: lampK, fade: [200, 480] }), yy = padY();
  for (let lx = R.x0 + 40; lx <= R.x1 - 40; lx += NIGHT_ROAD.ringStep) {
    if (Math.abs(lx) < 12) continue;
    for (const zz of [R.z0, R.z1]) NL.pool(MAP2.cx + lx, yy + 0.2, MAP2.cz + zz - NIGHT_ROAD.ringOff + 1.8, 13, 0xb89a5c, 9);
    streetLamp(NL, G, MAP2.cx + lx, yy, MAP2.cz + R.z0 - NIGHT_ROAD.ringOff, { h: 8, arm: 1.8, ry: 0, intensity: 150, range: 26 });
    streetLamp(NL, G, MAP2.cx + lx, yy, MAP2.cz + R.z1 - NIGHT_ROAD.ringOff, { h: 8, arm: 1.8, ry: 0, intensity: 150, range: 26 });
  }
  return NL.finish();
}

/**
 * Add Map 2's side roads (the base ring, the village roads, the turn-around circles) to ctx.scene and start the Map 2 traffic.
 * ctx = the Map 2 build context { scene, col, propMat, game: { fleet, player, store, world }, updaters }. Returns { plan, group, traffic }.
 */
export function addMap2Roads(ctx) {
  const plan = planMap2Roads(), group = buildRoadMeshes(plan);
  ctx.scene.add(group);
  const traffic = installMap2Traffic(ctx, plan);
  const lights = addMap2RoadLights(ctx);
  return { plan, group, traffic, lights };
}
