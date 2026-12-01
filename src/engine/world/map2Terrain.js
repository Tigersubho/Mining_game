import { fbm, noise2 } from '../noise.js';
import { clamp, lerp, smoothstep } from '../math.js';
import { hillAt } from './hills.js';
import { EXP6 } from './roadSpecs.js';

/**
 * Map 2 (THE HIGHLANDS): the pure terrain maths - heights and colours - with no scene, no physics and no heavy world modules, so that a WEB WORKER can compute the
 * whole 5 km x 5 km grid (a million heights and colours) while the page keeps drawing the loading screen. world/map2Worker.js runs `computeGrids`; world/map2.js
 * uses the same functions on the main thread when workers are not available (the tests, old browsers).
 * The landscape: rolling jungle hills with winding valleys, a river (KOPILI) that leaves the north-east mountains through a canyon and a waterfall, crosses a wide
 * green valley and reaches the sea; a dry red side canyon in the north-west; two village platforms with gentle ground; flat corridors to the airbase gate.
 */
export const MAP2 = { id: 2, name: 'THE HIGHLANDS', cx: 20000, cz: 0, size: 5000, cell: 5, chunk: 50, baseY: 60 };   // 5 km square, 5 m cells, 250 m chunks
MAP2.half = MAP2.size / 2; MAP2.seg = MAP2.size / MAP2.cell;

/** the tunnel back to Map 1: it runs north (+z) from its mouth to the PORTAL at the far end; the Highlands road leaves the mouth to the south */
export const TUNNEL2 = { ax: MAP2.cx, az: MAP2.cz + 1900, ux: 0, uz: 1, L: 150, y: MAP2.baseY };
export const ROAD2 = { x: MAP2.cx, z0: MAP2.cz + 1900, z1: MAP2.cz + 850 };   // the road runs from the tunnel down to the airbase
/** the sea on the far (south, -z) side; `coast` is the local z of the shore (it wanders), `y` the water level, `floor` the sea bed */
/** the airbase gate: the end of the highway, where the road meets the apron fence (local coordinates) */
export const AIR_GATE = { x: 0, z: 1030 };
export const SEA = { y: 30, coast: -1500, floor: -35, oil: { x: -250, z: -2000 } };   // the oil rig stands well inside the map (the rim starts at 2140 m); a pier from the beach reaches it (map2Features.js)
export const seaDist = (lx, lz) => SEA.coast + (fbm(lx * 0.0015 + 9, 5.5, 2, 51) - 0.5) * 520 - lz;   // > 0 out in the sea
/** the airbase: a levelled pad (local coordinates; the runway runs along x) at the end of the road */
/**
 * FIXED SITES OF THE HIGHLANDS (local coordinates, relative to the map centre MAP2.cx, MAP2.cz; +z is north-ish toward the tunnel). Several modules rely on these
 * numbers (terrain, villages, roads, airbase, traffic, the AORVIS map): change one only together with everything that uses it.
 *   tunnel (0, 1900) -> highway south along x = 0 -> airbase gate (0, 1030) -> airbase pad (|x| < 800, z 400..1000, runway along x at z = 640)
 *   villages: HAFLONG (west of the airbase) and JATINGA (south-east, on the airbase's bank of the river); sea and oil rig in the far south (z < -1500)
 *   river KOPILI: from the north-east mountains, through a canyon (with a waterfall), down a valley, past JATINGA to the sea. It never crosses the highway, the airbase pad, or the village roads.
 */
export const VILLAGES2 = [{ id: 'haflong', name: 'HAFLONG', x: -1300, z: 300, r: 130 }, { id: 'jatinga', name: 'JATINGA', x: 800, z: -450, r: 130 }];
export const RIVER2 = { name: 'KOPILI', width: 16, pts: [[1900, 1500], [1500, 1100], [1450, 500], [1350, -100], [1040, -480], [600, -1200], [260, -1800]], canyon: [[1500, 1100], [1450, 500]], waterfall: { x: 1450, z: 600, drop: 22 } };
/** the beach settlement (offices, worker camp, car park) on the shore towards the oil rig: a levelled platform at the height of the pier deck, so the pier meets it flush */
export const BEACH2 = { x: -300, z: -1360, r: 120, y: SEA.y + 4.4 };
export const AIR = { x: 0, z: 700, hx: 800, hz: 300, runwayLen: 1500, runwayW: 46 };
/** the ground height of each village platform (the terrain is levelled there; roads and houses can rely on it) */
export const VILLAGE_Y = { haflong: 67, jatinga: 58 };
/** a second, DRY canyon in the north-west (a winding gorge with red rock walls; its ends fade out into the hills) */
export const CANYON2 = { name: 'RED GORGE', pts: [[-2000, 1380], [-1650, 1560], [-1250, 1470], [-950, 1640], [-640, 1560], [-420, 1740]], floorHalf: 26, wall: 26 };
export const HILL2 = (() => {
  const w = EXP6.half + 7, blend = 34, ramp = 1.2, m = w + blend + ramp + 4;
  return { ax: TUNNEL2.ax + TUNNEL2.ux * 0.2, az: TUNNEL2.az + TUNNEL2.uz * 0.2, ux: TUNNEL2.ux, uz: TUNNEL2.uz, nx: -TUNNEL2.uz, nz: TUNNEL2.ux, L: TUNNEL2.L + 10, h0: TUNNEL2.y, h1: TUNNEL2.y, prof: [TUNNEL2.y, TUNNEL2.y], ds: TUNNEL2.L, height: 24, w, blend, ramp,
    x0: TUNNEL2.ax - m, x1: TUNNEL2.ax + m, z0: TUNNEL2.az - m, z1: TUNNEL2.az + TUNNEL2.L + m };
})();

/** extra water bodies: functions (x, z) -> water surface height or -1e3, pushed by modules that BOTH threads and the main thread import (rivers, lakes, pools) */
export const WATER_LEVELS = [];
/** the water surface at (x, z): the sea in the far south, or any river / lake from WATER_LEVELS, else -1000 (no water) */
export function water2(x, z) { let w = z - MAP2.cz < SEA.coast + 500 ? SEA.y : -1e3; for (const f of WATER_LEVELS) { const v = f(x, z); if (v > w) w = v; } return w; }

// ====================================================================================== paths (the river and the dry canyon)
const STEP = 12, GCELL = 100, GN = 52, GORG = -2600;   // path samples every 12 m; a 100 m bucket grid of the segments that could matter to a point
function densify(ctrl) {                                               // a Catmull-Rom curve through the control points
  const out = [];
  for (let k = 0; k < ctrl.length - 1; k++) {
    const p0 = ctrl[Math.max(0, k - 1)], p1 = ctrl[k], p2 = ctrl[k + 1], p3 = ctrl[Math.min(ctrl.length - 1, k + 2)];
    for (let j = 0; j < 40; j++) {
      const t = j / 40, t2 = t * t, t3 = t2 * t, c = (a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * t3);
      out.push([c(0), c(1)]);
    }
  }
  out.push([ctrl[ctrl.length - 1][0], ctrl[ctrl.length - 1][1]]);
  return out;
}
function resample(poly, step) {
  const cum = [0]; for (let i = 1; i < poly.length; i++) cum.push(cum[i - 1] + Math.hypot(poly[i][0] - poly[i - 1][0], poly[i][1] - poly[i - 1][1]));
  const total = cum[cum.length - 1], n = Math.max(2, Math.round(total / step)), res = []; let k = 0;
  for (let j = 0; j <= n; j++) {
    const s = (j * total) / n; while (k < cum.length - 2 && cum[k + 1] < s) k++;
    const t = (s - cum[k]) / (cum[k + 1] - cum[k] || 1); res.push([poly[k][0] + (poly[k + 1][0] - poly[k][0]) * t, poly[k][1] + (poly[k + 1][1] - poly[k][1]) * t]);
  }
  return res;
}
const arclen = (pts) => { const S = new Float32Array(pts.length); for (let i = 1; i < pts.length; i++) S[i] = S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return S; };
const projS = (pts, S, x, z) => { let b = 1e18, bs = 0; for (let i = 0; i < pts.length - 1; i++) { const dx = pts[i + 1][0] - pts[i][0], dz = pts[i + 1][1] - pts[i][1], t = clamp(((x - pts[i][0]) * dx + (z - pts[i][1]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - pts[i][0] - dx * t, z - pts[i][1] - dz * t); if (d < b) { b = d; bs = S[i] + t * (S[i + 1] - S[i]); } } return bs; };
function finishPath(pts, reach) {                                      // typed arrays + the bucket grid: for every 100 m cell, the segments within `reach` metres
  const n = pts.length, X = new Float32Array(n), Z = new Float32Array(n), S = arclen(pts), L2 = new Float32Array(n);
  for (let i = 0; i < n; i++) { X[i] = pts[i][0]; Z[i] = pts[i][1]; }
  for (let i = 0; i < n - 1; i++) L2[i] = (X[i + 1] - X[i]) ** 2 + (Z[i + 1] - Z[i]) ** 2;
  const grid = new Array(GN * GN), m = reach + STEP + GCELL * 0.71;
  for (let i = 0; i < n - 1; i++) {
    const mx = (X[i] + X[i + 1]) / 2, mz = (Z[i] + Z[i + 1]) / 2, g0 = Math.max(0, Math.floor((mx - m - GORG) / GCELL)), g1 = Math.min(GN - 1, Math.floor((mx + m - GORG) / GCELL)), h0 = Math.max(0, Math.floor((mz - m - GORG) / GCELL)), h1 = Math.min(GN - 1, Math.floor((mz + m - GORG) / GCELL));
    for (let gz = h0; gz <= h1; gz++) for (let gx = g0; gx <= g1; gx++) { const cx = GORG + (gx + 0.5) * GCELL, cz = GORG + (gz + 0.5) * GCELL; if (Math.hypot(cx - mx, cz - mz) <= m) (grid[gz * GN + gx] ||= []).push(i); }
  }
  return { n, X, Z, S, L2, grid, len: S[n - 1] };
}
const NEAR = { i: 0, t: 0, d: 0, side: 1 };
/** the nearest point of a path to (lx, lz): fills NEAR {i: segment, t: 0..1 along it, d: distance, side: +1 left / -1 right of the flow}; false when no segment is in reach */
function nearest(P, lx, lz) {
  const gx = Math.floor((lx - GORG) / GCELL), gz = Math.floor((lz - GORG) / GCELL); if (gx < 0 || gz < 0 || gx >= GN || gz >= GN) return false;
  const list = P.grid[gz * GN + gx]; if (!list) return false;
  let best = 1e18, bi = 0, bt = 0, bside = 1; const { X, Z, L2 } = P;
  for (let k = 0; k < list.length; k++) {
    const i = list[k], ax = X[i], az = Z[i], dx = X[i + 1] - ax, dz = Z[i + 1] - az; let t = ((lx - ax) * dx + (lz - az) * dz) / L2[i]; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = lx - ax - dx * t, ez = lz - az - dz * t, dd = ex * ex + ez * ez;
    if (dd < best) { best = dd; bi = i; bt = t; bside = dx * (lz - az) - dz * (lx - ax) >= 0 ? 1 : -1; }
  }
  NEAR.i = bi; NEAR.t = bt; NEAR.d = Math.sqrt(best); NEAR.side = bside; return true;
}
const tv = (a) => a[NEAR.i] + (a[NEAR.i + 1] - a[NEAR.i]) * NEAR.t;
const sstep = (x) => { const t = x < 0 ? 0 : x > 1 ? 1 : x; return t * t * (3 - 2 * t); };
const movavg = (arr, k) => { const out = new Float32Array(arr.length); for (let i = 0; i < arr.length; i++) { let s = 0, c = 0; for (let j = Math.max(0, i - k); j <= Math.min(arr.length - 1, i + k); j++) { s += arr[j]; c++; } out[i] = s / c; } return out; };

// ====================================================================================== the base relief: rolling hills, winding valleys, the north-east highlands, a red mesa, the Haflong hills
const segDist = (px, pz, ax, az, bx, bz) => { const dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(px - ax - dx * t, pz - az - dz * t); };
/** how far (m) a point is from the places that must stay gentle: the airbase pad, the highway, both villages and their roads to the gate */
function keepDist(lx, lz) {
  const dx = Math.max(0, Math.abs(lx - AIR.x) - AIR.hx), dz = Math.max(0, Math.abs(lz - AIR.z) - AIR.hz), K = 130;   // (a soft minimum, so the ground does not crease where two protected places are equally far)
  let sum = Math.exp(-Math.hypot(dx, dz) / K) + Math.exp(-segDist(lx, lz, 0, 850, 0, 1900) / K);
  sum += Math.exp(-Math.max(0, segDist(lx, lz, -2300, AIR.z, 2300, AIR.z) - 120) / K);   // the runway's approach and departure corridors (aircraft are low there)
  sum += Math.exp(-Math.max(0, Math.hypot(lx - BEACH2.x, lz - BEACH2.z) - 150) / K);
  for (const v of VILLAGES2) sum += Math.exp(-Math.max(0, Math.hypot(lx - v.x, lz - v.z) - 150) / K) + Math.exp(-Math.max(0, segDist(lx, lz, v.x, v.z, AIR_GATE.x, AIR_GATE.z) - 40) / K);
  return Math.max(0, -K * Math.log(sum + 1e-12));
}
const PART = { low: 0, det: 0 };
const ihash = (x, z, k) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(k | 0, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
/** rounded jungle knolls (sugar-loaf hills): one candidate per 600 m cell, 40% of them present, 90-190 m across, 30-70 m high */
function knolls(lx, lz) {
  const cx = Math.floor(lx / 600), cz = Math.floor(lz / 600); let sum = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const gx = cx + i, gz = cz + j; if (ihash(gx, gz, 1) > 0.42) continue;
    const r = 90 + ihash(gx, gz, 4) * 100, dx = lx - (gx + 0.2 + 0.6 * ihash(gx, gz, 2)) * 600, dz = lz - (gz + 0.2 + 0.6 * ihash(gx, gz, 3)) * 600, d2 = (dx * dx + dz * dz) / (r * r * 1.7);
    if (d2 < 1) { const t = 1 - d2; sum += (30 + ihash(gx, gz, 5) * 40) * t * t * (3 - 2 * t); }
  }
  return sum;
}
/** the base relief in two parts: `low` (the broad land: highlands, mesa, hills) and `det` (the rolling detail and the winding valleys on top); canyons flatten the detail round them */
function baseParts(lx, lz) {
  const kd = keepDist(lx, lz), calm = 0.12 + 0.88 * smoothstep(60, 900, kd), prot = smoothstep(70, 650, kd);   // gentle ground round the pad, the highway, the villages and their roads, wilder (and higher) further out
  const va = Math.abs(2 * fbm(lx * 0.0007 + 11, lz * 0.0007 + 5, 3, 91) - 1);   // ridged noise: va -> 0 along winding valley lines
  let up = 190 * (fbm(lx * 0.0009 + 3, lz * 0.0009 - 7, 4, 31) - 0.5);
  PART.det = (56 * (fbm(lx * 0.0036, lz * 0.0036, 3, 32) - 0.5) + 7 * (fbm(lx * 0.013, lz * 0.013, 2, 33) - 0.5) - 44 * (1 - smoothstep(0, 0.2, va)) + knolls(lx, lz) * smoothstep(250, 600, kd)) * calm;   // rolling hills and broad, gentle valleys
  up += 105 * smoothstep(800, 2300, lx * 0.85 + lz * 0.5);                             // the north-east highlands (the river rises there)
  up += 60 * smoothstep(1, 0.35, Math.hypot((lx + 1150) / 1000, (lz - 1560) / 620));    // the red mesa of the north-west (the dry gorge cuts through it)
  up += 80 * smoothstep(1, 0, Math.hypot((lx + 1750) / 560, (lz - 640) / 560));         // the hills behind Haflong (its terraces climb them)
  // varied relief: long winding ridge chains, flat-topped plateaus with cliff edges, broad hill swells (all faded out round the protected sites by `prot`)
  const rg = 1 - Math.abs(2 * fbm(lx * 0.0012 + 40, lz * 0.0012 - 20, 3, 101) - 1), ridge = 150 * rg * rg * rg * (0.4 + 0.6 * smoothstep(0.3, 0.7, fbm(lx * 0.0006 + 7, lz * 0.0006 + 2, 2, 103)));
  const pn = fbm(lx * 0.00075 - 15, lz * 0.00075 + 30, 3, 102), mesa = 85 * smoothstep(0.53, 0.575, pn) * (1 + 0.06 * (fbm(lx * 0.01, lz * 0.01, 2, 104) - 0.5));
  const swell = 70 * (fbm(lx * 0.0022 - 3, lz * 0.0022 + 9, 3, 105) - 0.5);
  up += (ridge + mesa + swell) * (1 - smoothstep(-300, 100, seaDist(lx, lz)));
  PART.low = MAP2.baseY + up * prot; return PART;
}
const baseLow = (lx, lz) => baseParts(lx, lz).low;
function baseHeight(lx, lz) {
  const rim = Math.max(Math.abs(lx), lz > 0 ? lz : 0), edge = smoothstep(MAP2.half - 360, MAP2.half - 60, rim), p = baseParts(lx, lz);
  let h = p.low + p.det; if (h > 130) h = 130 + 42 * Math.tanh((h - 130) / 42);   // (a soft ceiling near 172 m: the scheduled flights cruise above it)
  if (h < 46) h = 46 - (46 - h) * 0.3;                          // (no dry pits below the sea level inland)
  return h + edge * 520;                                                              // (the mountain rim closes the east, west and north sides; the south is open ocean: no rim there)
}
const baseDetail = (lx, lz) => baseParts(lx, lz).det;

// ====================================================================================== the river KOPILI
const RIVER = (() => {
  const base = resample(densify(RIVER2.pts), STEP), S0 = arclen(base);
  const sC0 = projS(base, S0, ...RIVER2.canyon[0]), sC1 = projS(base, S0, ...RIVER2.canyon[1]), sWF0 = projS(base, S0, RIVER2.waterfall.x, RIVER2.waterfall.z), sEnd0 = S0[S0.length - 1];
  const vj = VILLAGES2[1], sJ0 = projS(base, S0, vj.x, vj.z);
  // the meanders: none at the head and in the waterfall's throat, a little in the canyon, wide ones in the valley; the river is pulled toward JATINGA to pass its east side
  let pull = 0; { let b = 1e18; for (let i = 0; i < base.length; i++) { const d = Math.hypot(base[i][0] - vj.x, base[i][1] - vj.z); if (d < b) { b = d; const j = Math.min(base.length - 2, i), tx = base[j + 1][0] - base[j][0], tz = base[j + 1][1] - base[j][1]; pull = (tx * (vj.z - base[i][1]) - tz * (vj.x - base[i][0])) >= 0 ? 1 : -1; } } }
  const pts = base.map((p, i) => {
    const s = S0[i], a = Math.min(base.length - 2, Math.max(1, i)), tx = base[a + 1][0] - base[a - 1][0], tz = base[a + 1][1] - base[a - 1][1], l = Math.hypot(tx, tz) || 1, nx = -tz / l, nz = tx / l;
    const aUp = 16 * smoothstep(60, 200, s) * (1 - smoothstep(sC0 - 120, sC0, s));
    const aCan = 10 * smoothstep(sC0 - 40, sC0 + 60, s) * (1 - smoothstep(sC1 + 60, sC1 + 200, s)) * (1 - Math.exp(-(((s - sWF0) / 70) ** 2)));
    const aVal = 40 * smoothstep(sC1 + 120, sC1 + 450, s) * (1 - smoothstep(sEnd0 - 450, sEnd0 - 30, s));
    const off = aUp * Math.sin((s / 340) * Math.PI * 2 + 1) + aCan * Math.sin((s / 230) * Math.PI * 2 + 2) + aVal * Math.sin((s / 620) * Math.PI * 2 + 0.4) + pull * 0 * Math.exp(-(((s - sJ0) / 330) ** 2)) * smoothstep(0, 500, s) * smoothstep(0, 500, sEnd0 - s);
    return [p[0] + nx * off, p[1] + nz * off];
  });
  const P = finishPath(pts, 560), S = P.S, sA = { c0: projS(pts, S, ...RIVER2.canyon[0]), c1: projS(pts, S, ...RIVER2.canyon[1]), wf: projS(pts, S, RIVER2.waterfall.x, RIVER2.waterfall.z), j: projS(pts, S, vj.x, vj.z), v: projS(pts, S, 1350, -100), end: S[S.length - 1] };
  let sMouth = sA.end; for (let i = 0; i < P.n; i++) if (seaDist(P.X[i], P.Z[i]) > -2) { sMouth = P.S[i]; break; }   // where the river meets the sea
  // the water level along the river (before the waterfall's step): a steady fall from the mountains to the sea; the 22 m step is added analytically (so it is a true vertical drop)
  const DROP = RIVER2.waterfall.drop, ctl = [[0, 150], [sA.c0, 126], [sA.wf, 103], [sA.c1, 99], [sA.v, 86], [sA.j, 76], [sMouth, SEA.y + 0.3 + DROP]];
  const W0r = new Float32Array(P.n); for (let i = 0; i < P.n; i++) { let k = 0; while (k < ctl.length - 2 && S[i] > ctl[k + 1][0]) k++; const t = clamp((S[i] - ctl[k][0]) / (ctl[k + 1][0] - ctl[k][0]), 0, 1); W0r[i] = lerp(ctl[k][1], ctl[k + 1][1], t); }
  const W0 = movavg(movavg(W0r, 4), 4);
  const cw = new Float32Array(P.n), vw = new Float32Array(P.n), vs = new Float32Array(P.n), hw = new Float32Array(P.n), dep = new Float32Array(P.n), R = new Float32Array(P.n), Pn = new Float32Array(P.n), pool = new Float32Array(P.n);
  for (let i = 0; i < P.n; i++) {
    const s = S[i];
    cw[i] = sstep((s - (sA.c0 - 110)) / 170) * (1 - sstep((s - (sA.c1 + 30)) / 150));                       // the canyon weight: 1 from the canyon start to the waterfall's pool, fading out into the valley
    const mouth = sstep((s - sA.c1) / 500), plain = Math.exp(-(((s - sA.j) / 500) ** 2));
    vw[i] = lerp(22, 80, mouth) + 70 * plain; vs[i] = lerp(150, 300, mouth) + 40 * plain;
    pool[i] = Math.exp(-(((s - (sA.wf + 14)) / 20) ** 2)) * sstep((s - (sA.wf - 2)) / 5);
    hw[i] = RIVER2.width / 2 + 12 * pool[i] + 1.5 * (fbm(s * 0.01, 3, 2, 82) - 0.5); dep[i] = 2.5 + 3.5 * pool[i] + 0.6 * (fbm(s * 0.015, 7, 2, 83) - 0.5);
    const dc = (34 + 8 * (fbm(s * 0.004, 1, 3, 84) - 0.5)) - 12 * sstep((s - sA.wf) / (sA.c1 + 80 - sA.wf));   // the canyon rim above the (pre-step) water level, a little lower beyond the fall
    R[i] = W0[i] + dc;
    Pn[i] = 0;
  }
  const Pn0 = new Float32Array(P.n); for (let i = 0; i < P.n; i++) Pn0[i] = baseLow(P.X[i], P.Z[i]);
  Pn.set(movavg(Pn0, 14));
  const fx = RIVER2.waterfall.x, fz = RIVER2.waterfall.z;
  return { ...P, pts, a: sA, W0, cw, vw, vs, hw, dep, R, Pn, pool, drop: DROP, fall: { x: fx, z: fz, s: sA.wf } };
})();
/** the waterfall in local coordinates: the point on the river, the flow direction (ux, uz), the water level above (top) and below (bottom) the step */
export const FALL2 = (() => {
  const i = Math.min(RIVER.n - 2, Math.max(0, Math.round(RIVER.a.wf / (RIVER.len / (RIVER.n - 1))))), tx = RIVER.X[i + 1] - RIVER.X[i], tz = RIVER.Z[i + 1] - RIVER.Z[i], l = Math.hypot(tx, tz);
  return { x: RIVER.X[i], z: RIVER.Z[i], s: RIVER.a.wf, ux: tx / l, uz: tz / l, drop: RIVER.drop, top: RIVER.W0[i], bottom: RIVER.W0[i] - RIVER.drop, width: RIVER2.width };
})();
/** the river's centre line for the visuals: arrays of local x, z, arc length s, water level (with the step) and half width, every 12 m (plus `fallS`, the arc length of the step) */
export function riverStations() {
  const n = RIVER.n, out = [];
  for (let i = 0; i < n; i++) {
    if (seaDist(RIVER.X[i], RIVER.Z[i]) > -6) break;                                  // (the list ends at the mouth: the river flows on into the sea beyond this point)
    out.push({ x: RIVER.X[i], z: RIVER.Z[i], s: RIVER.S[i], y: riverLevel(RIVER.S[i], i), hw: RIVER.hw[i], cw: RIVER.cw[i], pool: RIVER.pool[i] });
  }
  return out;
}
const dropAt = (s) => RIVER.drop * sstep((s - RIVER.a.wf) / 6 + 0.5);
function riverLevel(s, i) { return RIVER.W0[i] - dropAt(s); }
export const FALL_S = RIVER.a.wf, RIVER_LEN = RIVER.len;
const RG = { s: 0, d: 0, dn: 0, W: 0, W0: 0, cw: 0, vw: 0, vs: 0, hw: 0, dep: 0, R: 0, Pn: 0, side: 1, F: 0, WW: 0 };
/** the river's geometry at a point (a shared object, valid until the next call), or null when the point is out of reach of the river's influence */
function riverGeom(lx, lz) {
  if (!nearest(RIVER, lx, lz)) return null;
  const d = NEAR.d, cw = tv(RIVER.cw), vw = tv(RIVER.vw), vs = tv(RIVER.vs); if (d > lerp(vw + vs, 560, cw)) return null;
  const F = lerp(vw, 25, cw), WW = lerp(vs, 24, cw), g = RG; g.d = d; g.cw = cw; g.F = F; g.WW = WW; g.hw = tv(RIVER.hw);
  g.dn = d + (d < F + WW ? (fbm(lx * 0.03 + 4, lz * 0.03 - 9, 2, 81) - 0.5) * 9 * (1 - smoothstep(F + WW * 0.6, F + WW, d)) : 0); if (g.dn < 0) g.dn = 0;
  g.s = RIVER.S[NEAR.i] + NEAR.t * (RIVER.S[NEAR.i + 1] - RIVER.S[NEAR.i]); g.W0 = tv(RIVER.W0); g.W = g.W0 - dropAt(g.s); g.vw = vw; g.vs = vs; g.dep = tv(RIVER.dep); g.R = tv(RIVER.R); g.Pn = tv(RIVER.Pn); g.side = NEAR.side;
  return g;
}
/** the river surface height at world (x, z): the water level inside the river (and its plunge pool) where it is on land, else -1000 */
export function riverWater(x, z) {
  const lx = x - MAP2.cx, lz = z - MAP2.cz;
  if (!nearest(RIVER, lx, lz) || NEAR.d > tv(RIVER.hw) + 9) return -1e3;
  const g = riverGeom(lx, lz); if (!g || g.dn >= g.hw) return -1e3;
  if (seaDist(lx, lz) > -2) return -1e3;                                             // (the sea itself is the sea's)
  return g.W;
}
WATER_LEVELS.push(riverWater);
/** the river's information at a local point for placing things (trees, props, villages): {d: distance to the centre line, s, y: water level, canyon: 0..1, hw: half width}; null when the river is far */
export function riverAt(lx, lz) { const g = riverGeom(lx, lz); return g ? { d: g.d, dn: g.dn, s: g.s, y: g.W, canyon: g.cw, hw: g.hw, reach: g.F + g.WW, side: g.side } : null; }

// ---- the dry canyon
const GORGE = (() => {
  const base = resample(densify(CANYON2.pts), STEP), S0 = arclen(base);
  const pts = base.map((p, i) => { const a = Math.min(base.length - 2, Math.max(1, i)), tx = base[a + 1][0] - base[a - 1][0], tz = base[a + 1][1] - base[a - 1][1], l = Math.hypot(tx, tz) || 1; const off = 20 * Math.sin((S0[i] / 300) * Math.PI * 2) * smoothstep(0, 200, S0[i]) * smoothstep(0, 200, S0[S0.length - 1] - S0[i]); return [p[0] - (tz / l) * off, p[1] + (tx / l) * off]; });
  const P = finishPath(pts, 540), cw = new Float32Array(P.n), dc = new Float32Array(P.n), Pn0 = new Float32Array(P.n);
  for (let i = 0; i < P.n; i++) { cw[i] = sstep(P.S[i] / 230) * sstep((P.len - P.S[i]) / 230); dc[i] = 32 + 12 * (fbm(P.S[i] * 0.0035, 2, 3, 85) - 0.5); Pn0[i] = baseLow(P.X[i], P.Z[i]); }
  return { ...P, cw, dc, Pn: movavg(Pn0, 16) };
})();
const GG = { d: 0, dn: 0, cw: 0, floor: 0, Pn: 0, s: 0, F: CANYON2.floorHalf, WW: CANYON2.wall };
function gorgeGeom(lx, lz) {
  if (!nearest(GORGE, lx, lz) || NEAR.d > 540) return null;
  const g = GG; g.d = NEAR.d; g.cw = tv(GORGE.cw); if (g.cw <= 0.001) return null;
  g.dn = g.d + (g.d < 90 ? (fbm(lx * 0.03 - 5, lz * 0.03 + 2, 2, 86) - 0.5) * 10 : 0); if (g.dn < 0) g.dn = 0;
  g.Pn = tv(GORGE.Pn); g.floor = g.Pn - tv(GORGE.dc); g.s = GORGE.S[NEAR.i] + NEAR.t * (GORGE.S[NEAR.i + 1] - GORGE.S[NEAR.i]); return g;
}

/** the dry gorge at a local point for placing things: {d: distance to its centre line, canyon: 0..1, floor: floor height}, or null when far */
export function gorgeAt(lx, lz) { const g = gorgeGeom(lx, lz); return g ? { d: g.d, canyon: g.cw, floor: g.floor, reach: g.F + g.WW } : null; }
/** the dry gorge's centre line every 12 m: [{x, z, floor, cw}] (local coordinates) */
export function gorgeLine() { const o = []; for (let i = 0; i < GORGE.n; i++) o.push({ x: GORGE.X[i], z: GORGE.Z[i], floor: GORGE.Pn[i] - GORGE.dc[i], cw: GORGE.cw[i] }); return o; }

/** height layers: (h, lx, lz, x, z) -> h, applied in order on top of the base relief */
export const HEIGHT_LAYERS = [
  // Haflong's terraces: stepped fields on the slopes round the hill village (flat treads with short risers)
  (h, lx, lz) => {
    const v = VILLAGES2[0], dist = Math.hypot(lx - v.x, lz - v.z); if (dist > 560 || dist < 150) return h;
    const m = smoothstep(180, 250, dist) * (1 - smoothstep(380, 560, dist)) * smoothstep(VILLAGE_Y.haflong + 4, VILLAGE_Y.haflong + 18, h), q = h / 3.6, f = q - Math.floor(q), t = (Math.floor(q) + smoothstep(0.62, 1, f)) * 3.6;   // (only on the uphill side)
    return lerp(h, t, m);
  },
  // both villages stand on a gentle platform; a flat-profile corridor leads from each to the airbase gate (the roads are laid on it)
  (h, lx, lz) => {
    for (const v of VILLAGES2) {
      const Hv = VILLAGE_Y[v.id], dist = Math.hypot(lx - v.x, lz - v.z), nz = (fbm(lx * 0.02, lz * 0.02, 2, 95) - 0.5) * 0.9;
      if (dist < 430) h = lerp(Hv + nz, h, smoothstep(150, 420, dist));
      const dx = AIR_GATE.x - v.x, dz = AIR_GATE.z - v.z, L2 = dx * dx + dz * dz, t = ((lx - v.x) * dx + (lz - v.z) * dz) / L2;
      if (t > -0.02 && t < 1.02) { const ex = lx - v.x - dx * t, ez = lz - v.z - dz * t, dp = Math.hypot(ex, ez); if (dp < 170) h = lerp(h, lerp(Hv, MAP2.baseY, smoothstep(0, 0.9, t)) + nz * 0.6, 1 - smoothstep(45, 170, dp)); }
    }
    return h;
  },
  // the dry red canyon: a mesa-top flattened round it, then a steep-walled gorge with a flat sandy floor
  (h, lx, lz) => {
    const g = gorgeGeom(lx, lz); if (!g) return h;
    const f = 1 - smoothstep(80, 420, g.d), hn = h - 0.75 * g.cw * f * baseDetail(lx, lz);
    const bed = g.floor - 1.1 * Math.max(0, 1 - (g.dn / 7) ** 2) + (fbm(lx * 0.05, lz * 0.05, 2, 87) - 0.5) * 0.7;
    const e = smoothstep(g.F, g.F + g.WW, g.dn), wall = 1 - (1 - e) ** 1.5;
    return lerp(h, lerp(bed, hn + (fbm(lx * 0.08, lz * 0.08, 2, 88) - 0.5) * 3 * e, wall), g.cw);
  },
  // the airbase pad: dead flat, the hills ramp up round it
  (h, lx, lz) => {
    const dx = Math.max(0, Math.abs(lx - AIR.x) - AIR.hx), dz = Math.max(0, Math.abs(lz - AIR.z) - AIR.hz);
    return dx + dz > 200 ? h : lerp(h, MAP2.baseY, 1 - smoothstep(0, 170, Math.hypot(dx, dz)));
  },
  // the south coast: the land eases down to a beach, then drops away into the sea; the mountain rim closes the sea at the map edge
  (h, lx, lz) => {
    if (lz > SEA.coast + 950) return h;
    const d = seaDist(lx, lz);
    if (d < -900) return h;
    h = lerp(h, SEA.y + 4 + (fbm(lx * 0.01, lz * 0.01, 2, 52) - 0.5) * 5, smoothstep(-900, -120, d));
    const w = smoothstep(-30, 320, d);
    h = lerp(h, SEA.floor + (fbm(lx * 0.004, lz * 0.004, 3, 53) - 0.5) * 14 * (1 - smoothstep(2000, 2400, -lz)), w);   // (the sea bed levels out toward the south edge, where the open ocean's bed continues)
    return h;
  },
  // the beach settlement's platform (flat, dry side only), at the height of the pier deck
  (h, lx, lz) => {
    const B = BEACH2, d = Math.hypot(lx - B.x, lz - B.z); if (d > B.r + 150) return h;
    const w = (1 - smoothstep(B.r, B.r + 140, d)) * (1 - smoothstep(-80, -35, seaDist(lx, lz)));
    return lerp(h, B.y + (fbm(lx * 0.03, lz * 0.03, 2, 96) - 0.5) * 0.3, w);
  },
  // the river bed and valley (after the coast, so that the lower river is cut into the beach plain): a trough round the river, a canyon with the waterfall, a bed below the water
  (h, lx, lz) => {
    const g = riverGeom(lx, lz); if (!g) return h;
    const { cw, F, WW, W, hw, dn, d } = g, sea = 1 - smoothstep(-6, 4, lz < SEA.coast + 700 ? seaDist(lx, lz) : -999);   // (the carve runs on to the shore, so the river meets the sea)
    if (sea <= 0) return h;
    const f = 1 - smoothstep(60, 300, d), hn = cw > 0.01 ? lerp(h, g.R + 0.3 * (h - g.Pn) + (fbm(lx * 0.01, lz * 0.01, 2, 92) - 0.5) * 6, cw * f) : h;   // the canyon plateau: both sides held at the designed rim height (a plateau cut by the river), the hills fading out beyond
    let floor;
    if (dn < hw) floor = W - g.dep * (1 - (dn / hw) ** 2) - 0.15;                                  // the bed (deepest in the plunge pool)
    else { const x = dn - hw, und = (fbm(lx * 0.04, lz * 0.04, 2, 89) - 0.5) * 1.1 * smoothstep(3, 14, x); floor = W + Math.max(0.1, Math.min(lerp(2.1, 1.3, cw), -0.15 + 0.7 * x) + und * (x > 2.5 ? 1 : 0)) + 0.004 * Math.max(0, dn - hw - 10); }
    const e = smoothstep(F, F + WW, dn), wall = cw > 0.05 ? 1 - (1 - e) ** lerp(1, 1.6, cw) : e;
    const ho = lerp(floor, hn + (fbm(lx * 0.07, lz * 0.07, 2, 90) - 0.5) * 3.5 * cw * e, wall);
    return lerp(h, ho, sea);
  },
];

// ====================================================================================== colours
const hex = (c) => [(((c >> 16) & 255) / 255) ** 2.2, (((c >> 8) & 255) / 255) ** 2.2, ((c & 255) / 255) ** 2.2];   // (sRGB -> linear, as THREE.Color does)
const GRASS = hex(0x5d8a3c), DRY = hex(0x8d8a4a), ROCK = hex(0x77705f), SNOWC = hex(0xf2f5f8);
const JUNGLE = hex(0x2c5f2a), JUNGLE_WET = hex(0x1f4f26), RIDGE = hex(0x8f9a50), LUSH = hex(0x3f9a34), GRAVEL = hex(0x8a8b80), SAND = hex(0xd8c58f), BED = hex(0x55503f), WETROCK = hex(0x4a4a42), MOSS = hex(0x3d5f30);
const STRATA = [0xb08a5c, 0x8f5f40, 0xc7a577, 0x7d5337, 0xd0b48a, 0x9c7a55].map(hex), REDS = [0xb5502f, 0x8f3b26, 0xc9693a, 0x773422, 0xd98a52, 0xa8472c].map(hex);
const PADDY = hex(0x7fb046), SOIL = hex(0x7a5a38), LAWN = hex(0x6f9d45), DIRT = hex(0x9a7c53), WASH = hex(0xd9b98a);
const mix = (o, c, t) => { if (t <= 0) return; o[0] += (c[0] - o[0]) * t; o[1] += (c[1] - o[1]) * t; o[2] += (c[2] - o[2]) * t; };
const tmp = [0, 0, 0];
const strata = (pal, h, lx, lz) => { const q = h * 0.30 + noise2(lx * 0.012, lz * 0.012, 5) * 2.5, i = Math.floor(q), f = q - i, c = pal[((i % pal.length) + pal.length) % pal.length], c2 = pal[(((i + 1) % pal.length) + pal.length) % pal.length]; tmp[0] = lerp(c[0], c2[0], smoothstep(0.8, 1, f)); tmp[1] = lerp(c[1], c2[1], smoothstep(0.8, 1, f)); tmp[2] = lerp(c[2], c2[2], smoothstep(0.8, 1, f)); const k = 0.85 + 0.3 * noise2(lx * 0.09, lz * 0.09, 6); tmp[0] *= k; tmp[1] *= k; tmp[2] *= k; return tmp; };
/** colour layers: (rgb [r, g, b], h, slope, lx, lz) -> void, applied in order after the base colour */
export const COLOR_LAYERS = [
  // the jungle: dark, wet green over the lowlands, lighter olive on the dry ridges (not on the pad, the beach or the high rock)
  (o, h, slope, lx, lz) => {
    if (h > 260) return;
    const dx = Math.max(0, Math.abs(lx - AIR.x) - AIR.hx), dz = Math.max(0, Math.abs(lz - AIR.z) - AIR.hz), pad = smoothstep(0, 220, Math.hypot(dx, dz));
    const t = 0.85 * pad * (1 - smoothstep(0.55, 1.0, slope)) * (1 - smoothstep(210, 260, h)) * (0.7 + 0.3 * fbm(lx * 0.01, lz * 0.01, 2, 61));
    mix(o, JUNGLE, t); mix(o, JUNGLE_WET, t * 0.55 * (1 - smoothstep(55, 85, h)) * (0.5 + fbm(lx * 0.006, lz * 0.006, 2, 62))); mix(o, RIDGE, 0.55 * smoothstep(105, 175, h) * (1 - smoothstep(0.5, 0.9, slope)) * (0.4 + 0.6 * fbm(lx * 0.008, lz * 0.008, 2, 63)));
  },
  // the airbase pad: pale gravel; the beach and the sea bed: sand (near the coast only)
  (o, h, slope, lx, lz) => {
    const dx = Math.max(0, Math.abs(lx - AIR.x) - AIR.hx), dz = Math.max(0, Math.abs(lz - AIR.z) - AIR.hz), p = 1 - smoothstep(0, 60, Math.hypot(dx, dz));
    mix(o, GRAVEL, p);
    if (lz < SEA.coast + 950) { const s = (1 - smoothstep(SEA.y + 3, SEA.y + 14, h)) * smoothstep(-260, -60, seaDist(lx, lz)); mix(o, SAND, s); }
  },
  // villages: a lawn trodden to dirt near the centre; Haflong's terraces: bright paddy on the treads, brown soil on the risers
  (o, h, slope, lx, lz) => {
    for (const v of VILLAGES2) {
      const dist = Math.hypot(lx - v.x, lz - v.z);
      if (dist < v.r + 60) { const w = 1 - smoothstep(v.r - 20, v.r + 60, dist), n = fbm(lx * 0.02, lz * 0.02, 2, 64); mix(o, LAWN, 0.6 * w); mix(o, DIRT, w * smoothstep(0.55, 0.8, n) * 0.5); }
    }
    const v = VILLAGES2[0], dist = Math.hypot(lx - v.x, lz - v.z);
    if (dist > 190 && dist < 560) {
      const m = smoothstep(180, 250, dist) * (1 - smoothstep(380, 560, dist)) * smoothstep(VILLAGE_Y.haflong + 6, VILLAGE_Y.haflong + 20, h), q = h / 3.6, f = Math.abs(q - Math.round(q));
      if (m > 0.02) { if (f < 0.05) mix(o, PADDY, m * 0.65); else mix(o, SOIL, m * 0.35 * smoothstep(0.15, 0.4, slope)); }
    }
  },
  // the river: sandy banks, a wet green valley floor, a dark bed, mossy wet rock in the waterfall's throat, banded rock walls in the canyon
  (o, h, slope, lx, lz) => {
    const g = riverGeom(lx, lz); if (!g) return;
    const { cw, hw, dn, F, WW } = g, sea = 1 - smoothstep(-110, -10, lz < SEA.coast + 700 ? seaDist(lx, lz) : -999);
    if (sea <= 0.01) return;
    const wallZone = smoothstep(F - 2, F + 6, dn) * (1 - smoothstep(F + WW * 0.7, F + WW + 40, dn));
    mix(o, LUSH, sea * (1 - cw) * (1 - smoothstep(g.vw, g.vw + g.vs * 0.8, dn)) * (1 - smoothstep(0.35, 0.8, slope)) * (0.55 + 0.45 * fbm(lx * 0.015, lz * 0.015, 2, 65)));   // the wet green valley floor
    if (cw > 0.05 && slope > 0.4) { const c = strata(STRATA, h, lx, lz); mix(o, c, sea * cw * smoothstep(0.4, 0.95, slope) * (0.95 - 0.35 * smoothstep(10, 28, h - g.W))); }   // rock bands on the canyon walls
    const wetRock = cw * Math.exp(-(((g.s - RIVER.a.wf) / 120) ** 2)) * (1 - smoothstep(F, F + WW + 30, dn));   // dark, mossy, wet rock round the waterfall
    mix(o, WETROCK, sea * wetRock * 0.7); mix(o, MOSS, sea * wetRock * 0.5 * (fbm(lx * 0.06, lz * 0.06, 2, 66) > 0.45 ? 1 : 0.2) * (1 - smoothstep(0.6, 1.1, slope)));
    mix(o, GRAVEL, sea * cw * (1 - smoothstep(hw + 2, F + 3, dn)) * 0.6);                    // gravel bars on the canyon floor
    mix(o, SAND, sea * (1 - smoothstep(hw + 1, hw + 7 + 6 * (1 - cw), dn)) * (1 - 0.5 * cw));   // the sandy bank
    mix(o, BED, sea * (1 - smoothstep(hw - 3, hw, dn)));                                     // under the water: a dark bed
  },
  // the dry canyon: banded red walls over a pale sandy wash; scrub green on the mesa top
  (o, h, slope, lx, lz) => {
    const g = gorgeGeom(lx, lz); if (!g) return;
    const wall = smoothstep(g.F - 4, g.F + 10, g.dn) * (1 - smoothstep(g.F + g.WW + 20, g.F + g.WW + 90, g.dn));
    mix(o, WASH, g.cw * (1 - smoothstep(g.F - 4, g.F + 2, g.dn)) * 0.9);
    const c = strata(REDS, h, lx, lz); mix(o, c, g.cw * wall * smoothstep(0.35, 0.8, slope));
    mix(o, DRY, g.cw * 0.4 * (1 - smoothstep(60, 260, g.d)) * smoothstep(0.3, 0.1, slope));
  },
  // any other steep rock face: pale and ochre bands
  (o, h, slope, lx, lz) => { if (slope > 0.75 && h < 330) { const c = strata(STRATA, h, lx, lz); mix(o, c, 0.7 * smoothstep(0.75, 1.3, slope)); } },
];

const ROAD_FLAT = (lx, lz, h) => {                                    // the road bed under the first stretch of the road: flat across it, blending into the hills
  const x = Math.abs(lx), z = lz + MAP2.cz;
  if (z > ROAD2.z0 + 60 || z < ROAD2.z1 - 90) return h;
  return lerp(h, MAP2.baseY, (1 - smoothstep(EXP6.half + 1.5, EXP6.half + 52, x)) * smoothstep(ROAD2.z1 - 90, ROAD2.z1, z));
};
/** the height of Map 2 at world (x, z) */
export function height2(x, z) {
  const lx = x - MAP2.cx, lz = z - MAP2.cz;
  let h = baseHeight(lx, lz);
  for (const f of HEIGHT_LAYERS) h = f(h, lx, lz, x, z);
  h = ROAD_FLAT(lx, lz, h);
  return hillAt(h, HILL2, x, z);
}

/** the colour of the ground (r, g, b written into `out`) */
export function colour2(out, h, slope, lx, lz) {
  const dry = clamp(fbm(lx * 0.004, lz * 0.004, 3, 41) * 1.6 - 0.35, 0, 1), k = 0.9 + fbm(lx * 0.02, lz * 0.02, 2, 42) * 0.2;
  out[0] = (GRASS[0] + (DRY[0] - GRASS[0]) * dry) * k; out[1] = (GRASS[1] + (DRY[1] - GRASS[1]) * dry) * k; out[2] = (GRASS[2] + (DRY[2] - GRASS[2]) * dry) * k;
  mix(out, ROCK, smoothstep(0.5, 1.1, slope)); mix(out, SNOWC, smoothstep(330, 420, h) * 0.9);
  for (const f of COLOR_LAYERS) f(out, h, slope, lx, lz);
}

/**
 * Compute the whole grid: heights (N x N, row = z) and colours (N x N x 3). `progress(p, label)` is called now and then; `yield_()` (when given) is awaited
 * between slabs of rows - the main-thread path uses it to let the page paint; the worker does not need it.
 */
export async function computeGrids(progress = () => {}, yield_ = null) {
  const N = MAP2.seg + 1, CELL = MAP2.cell, half = MAP2.half, heights = new Float32Array(N * N), colors = new Float32Array(N * N * 3), c = [0, 0, 0];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) heights[j * N + i] = height2(MAP2.cx - half + i * CELL, MAP2.cz - half + j * CELL);
    if (j % 25 === 0) { progress(0.5 * (j / N), 'Shaping the hills'); if (yield_) await yield_(); }
  }
  const H = (i, j) => heights[Math.min(N - 1, Math.max(0, j)) * N + Math.min(N - 1, Math.max(0, i))];
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const lx = -half + i * CELL, lz = -half + j * CELL, k = j * N + i, dx = (H(i + 1, j) - H(i - 1, j)) / (2 * CELL), dz = (H(i, j + 1) - H(i, j - 1)) / (2 * CELL);
      colour2(c, heights[k], Math.hypot(dx, dz), lx, lz); colors[k * 3] = c[0]; colors[k * 3 + 1] = c[1]; colors[k * 3 + 2] = c[2];
    }
    if (j % 50 === 0) { progress(0.5 + 0.2 * (j / N), 'Painting the land'); if (yield_) await yield_(); }
  }
  return { heights, colors, N };
}
