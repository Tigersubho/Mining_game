import {
  BUILDING, COLUMNS, COLUMN_R, STAIRS, HOLES, DOORS, TABLES, SLOTS, SLOT, BAR, RESTAURANT, STAGE, BOOTHS, LOUNGE, HIGHLIMIT, VALET,
} from '../world/casinoLayout.js';

/** Where the casino's walkers may go: the fixtures as inflated rectangles in LOCAL coordinates, and A* on a half-metre grid over them. */
export const CLEAR = 0.9;                 // required distance to columns, tables, slots, counters, ropes and stairs
const LOW = 0.35;                         // chairs, stools, sofas, low tables
const WALL = 0.5;
const CELL = 0.5, PAD = 0.05;
export const OBSTACLES = { ground: [], first: [] };            // {x0, x1, z0, z1, m}
const rect = (level, x, z, w, d, m = CLEAR) => OBSTACLES[level]?.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2, m });
const span = (level, x0, x1, z0, z1, m) => rect(level, (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0, m);

for (const level of ['ground', 'first']) for (const c of COLUMNS) rect(level, c.x, c.z, COLUMN_R * 2, COLUMN_R * 2);
for (const s of STAIRS) if (s.from === 'ground') span('ground', s.x - s.w / 2, s.x + s.w / 2, Math.min(s.zb, s.zt), Math.max(s.zb, s.zt));
for (const h of HOLES) span(h.level, h.x0, h.x1, h.z0, h.z1);
for (const t of TABLES) { rect(t.level, t.x, t.z, t.w, t.d); for (const s of t.seats) rect(t.level, s.x, s.z, 0.4, 0.5, LOW); }
for (const s of SLOTS) { rect(s.level, s.x, s.z, SLOT.w, SLOT.d); rect(s.level, s.stool.x, s.stool.z, 0.44, 0.44, LOW); }
for (const c of BAR.counter) span(BAR.level, c.x - c.w / 2 - 0.15, c.x + c.w / 2, c.z0, c.z1);
span(BAR.level, BAR.backShelf.x - 0.45, BAR.backShelf.x + 0.45, BAR.backShelf.z0, BAR.backShelf.z1);
for (const s of BAR.stools) rect(BAR.level, s.x, s.z, 0.44, 0.44, LOW);
for (const t of RESTAURANT.tables) { rect(RESTAURANT.level, t.x, t.z, RESTAURANT.size, RESTAURANT.size); for (const s of t.seats) rect(RESTAURANT.level, s.x, s.z, 0.45, 0.4, LOW); }
rect(RESTAURANT.level, RESTAURANT.counter.x, RESTAURANT.counter.z, RESTAURANT.counter.w + 0.2, RESTAURANT.counter.d + 0.2);
for (const d of [VALET.desk, VALET.ticketDesk]) rect('ground', d.x, d.z, d.w, d.d);
rect('first', STAGE.x, STAGE.z, STAGE.w, STAGE.d);
rect('first', STAGE.djBooth.x, STAGE.djBooth.z, STAGE.djBooth.w, STAGE.djBooth.d);
for (const s of [-1, 1]) rect('first', STAGE.x + s * (STAGE.w / 2 + 2.2), STAGE.z + 1, 1.1, 1.0);          // speaker stacks (casinoClub.js)
for (const b of BOOTHS) {                                                                                  // sofa, table, rope (casinoClub.js)
  span('first', b.x - 0.1, b.x + 1.15, b.z - b.d / 2 - 0.55, b.z + b.d / 2 + 0.55, LOW);
  rect('first', b.x + 2.2, b.z, 0.8, 0.8, LOW); rect('first', b.x + 4.4, b.z, 0.2, 3.4, LOW);
}
for (const a of LOUNGE.seats) { span('first', a.x - 1.45, a.x + 1.45, a.z - 0.87, a.z + 0.55, LOW); rect('first', a.x, a.z + 1.6, 1.1, 0.7, LOW); }
for (const [a, b] of HIGHLIMIT.ropePosts) span('first', a.x - 0.18, b.x + 0.18, a.z - 0.18, a.z + 0.18);
// partitions, split at their doors
const wall = (level, axis, at, lo, hi) => {
  const along = axis === 'z' ? 'x' : 'z';
  const gaps = DOORS.filter((d) => d.level === level && d[axis] === at && d[along] > lo && d[along] < hi).sort((a, b) => a[along] - b[along]);
  let p = lo;
  for (const g of [...gaps, { [along]: hi, w: 0 }]) {
    const e = g[along] - g.w / 2;
    if (e > p) axis === 'z' ? span(level, p, e, at - 0.2, at + 0.2, WALL) : span(level, at - 0.2, at + 0.2, p, e, WALL);
    p = g[along] + g.w / 2;
  }
};
wall('ground', 'z', 8, -70, -22); wall('ground', 'z', 8, -22, 22); wall('ground', 'z', 8, 22, 70);
wall('ground', 'x', -22, 8, 28); wall('ground', 'x', 22, 8, 28);
wall('first', 'x', 20, -62, 28); wall('first', 'z', -22, 20, 70);

const NX = Math.round((BUILDING.x1 - BUILDING.x0 - 1) / CELL) + 1, NZ = Math.round((BUILDING.z1 - BUILDING.z0 - 1) / CELL) + 1;
const OX = BUILDING.x0 + 0.5, OZ = BUILDING.z0 + 0.5;
export function blocked(level, x, z) {
  if (x < OX || x > BUILDING.x1 - 0.5 || z < OZ || z > BUILDING.z1 - 0.5) return true;
  for (const r of OBSTACLES[level]) {
    const dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
    if (dx < r.m + PAD && dz < r.m + PAD && Math.hypot(dx, dz) < r.m + PAD) return true;
  }
  return false;
}
const grids = {};
const free = (level, i) => {
  const g = (grids[level] ??= new Int8Array(NX * NZ));
  if (!g[i]) g[i] = blocked(level, OX + (i % NX) * CELL, OZ + Math.floor(i / NX) * CELL) ? -1 : 1;
  return g[i] > 0;
};
const lineClear = (level, a, b) => {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
  for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (blocked(level, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false; }
  return true;
};
/** the free grid cell nearest to a point (searching rings outwards) */
function cellNear(level, p) {
  const ci = Math.round((p.x - OX) / CELL), cj = Math.round((p.z - OZ) / CELL);
  for (let r = 0; r < 24; r++) {
    let best = -1, bd = Infinity;
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || i < 0 || j < 0 || i >= NX || j >= NZ || !free(level, j * NX + i)) continue;
      const d = Math.hypot(OX + i * CELL - p.x, OZ + j * CELL - p.z); if (d < bd) { bd = d; best = j * NX + i; }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** A* from a to b: the waypoints after `a`, ending at `b` (an end point inside an inflated fixture, e.g. beside a chair, is the last short step). */
export function findPath(level, a, b) {
  if (!OBSTACLES[level]) return [{ x: b.x, z: b.z }];
  const s = cellNear(level, a), t = cellNear(level, b);
  if (s < 0 || t < 0) return [{ x: b.x, z: b.z }];
  const g = new Float32Array(NX * NZ).fill(Infinity), from = new Int32Array(NX * NZ).fill(-1), heap = [[0, s]];
  const h = (i) => Math.hypot((i % NX) - (t % NX), Math.floor(i / NX) - Math.floor(t / NX));
  const push = (e) => { let k = heap.push(e) - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= e[0]) break; heap[k] = heap[p]; k = p; } heap[k] = e; };
  const pop = () => {
    const top = heap[0], e = heap.pop();
    if (heap.length) { let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[c][0] >= e[0]) break; heap[k] = heap[c]; k = c; } heap[k] = e; }
    return top;
  };
  g[s] = 0;
  while (heap.length) {
    const [, i] = pop(); if (i === t) break;
    const x = i % NX, z = Math.floor(i / NX);
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const u = x + dx, v = z + dz; if ((!dx && !dz) || u < 0 || v < 0 || u >= NX || v >= NZ) continue;
      const j = v * NX + u, cost = g[i] + Math.hypot(dx, dz);
      if (cost < g[j] && free(level, j) && free(level, z * NX + u) && free(level, v * NX + x)) { g[j] = cost; from[j] = i; push([cost + h(j), j]); }
    }
  }
  if (t !== s && from[t] < 0) return [{ x: b.x, z: b.z }];
  const cells = [];
  for (let i = t; i >= 0; i = from[i]) cells.push({ x: OX + (i % NX) * CELL, z: OZ + Math.floor(i / NX) * CELL });
  cells.reverse();
  if (!blocked(level, a.x, a.z)) cells.unshift({ x: a.x, z: a.z });
  if (!blocked(level, b.x, b.z)) cells.push({ x: b.x, z: b.z });
  const out = [];
  for (let i = 0; i < cells.length - 1;) { let j = cells.length - 1; while (j > i + 1 && !lineClear(level, cells[i], cells[j])) j--; out.push(cells[j]); i = j; }
  if (blocked(level, a.x, a.z)) out.unshift(cells[0]);
  if (blocked(level, b.x, b.z)) out.push({ x: b.x, z: b.z });
  return out.length ? out : [{ x: b.x, z: b.z }];
}

/** a closed walking loop through `stops` ([x, z]): the dense waypoint list; `stop` marks the places where the walker pauses */
export function loopRoute(level, stops) {
  const pts = stops.map(([x, z]) => ({ x, z })), out = [];
  pts.forEach((a, i) => {
    const leg = findPath(level, a, pts[(i + 1) % pts.length]);
    out.push({ ...a, stop: true }, ...leg.slice(0, -1));
  });
  return out;
}
