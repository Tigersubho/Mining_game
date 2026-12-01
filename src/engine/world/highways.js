import { heightAt, waterLevelAt } from './terrain.js';
import { CORRIDORS, HILLS } from '../config.js';
import { HWY4, EXP6 } from './roadSpecs.js';

/**
 * THE MAJOR ROADS (pure plan, no three.js). Two divided roads, each with a concrete median barrier that is real physics:
 *   HWY4  the 4-lane highway between City 1 and Guwahati (2 lanes each way, 1.5 m median)
 *   EXP6  the 6-lane expressway down the WEST side of the map, north - south (3 lanes each way, 2.0 m median), graded like a real road: cut and fill
 *         with grade limits, raised on embankment over ponds. It ends, in the north, in a twin-bore tunnel through a hill.
 * The branch road from City 1 joins the expressway (see world/layout.js). world/roadDress.js draws all of this (lane lines, median, barriers, lamps, tunnel).
 *
 * Lateral layout from the centre line: median half-width `m`, then `lanes` lanes of `laneW`, then a paved shoulder `sh`. Right-hand traffic.
 */
export { HWY4, EXP6 };

const DS = 6, MAX_GRADE = 0.04, TUNNEL_LEN = 150;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// the line the expressway follows (chosen over the real terrain: dry land, gentle ground), south to north. The last stretch is dead straight: the tunnel.
const EXP_X = -820, EXP_H = 2.6;                              // ruler-straight, north - south, on a perfectly level plain
const WAY = [[EXP_X, -1150], [EXP_X, 700]];                    // (it starts at the edge of the terrain, far beyond the island's mountain rim: it comes in from outside the map)
const TUNNEL_Z0 = 540;                                       // the mouth: the line is straight (x = -830) from here on

function catmull(W) {
  const cr = (p0, p1, p2, p3, t) => p1.map((_, k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t ** 3));
  const raw = [];
  for (let i = 0; i < W.length - 1; i++) { const p0 = W[Math.max(0, i - 1)], p1 = W[i], p2 = W[i + 1], p3 = W[Math.min(W.length - 1, i + 2)], n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2); for (let k = 0; k < n; k++) raw.push(cr(p0, p1, p2, p3, k / n)); }
  raw.push(W.at(-1));
  const out = [raw[0]]; let carry = 0;
  for (let i = 1; i < raw.length; i++) { let a = raw[i - 1]; const b = raw[i]; let seg = Math.hypot(b[0] - a[0], b[1] - a[1]); while (carry + seg >= DS) { const t = (DS - carry) / seg; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(a); seg = Math.hypot(b[0] - a[0], b[1] - a[1]); carry = 0; } carry += seg; }
  out.push(W.at(-1)); return out;
}

/**
 * The ground over a tunnel cannot just be a surface (a surface across the mouth would be a wall): the terrain has a HOLE over the tunnel's footprint (mesh and
 * collision), and the tunnel builds its own solid mass of hill (roof, and a box up to the top of the ridge) in its place. `held(x, z)` says if a terrain cell centred
 * there is cut out; `zone` is the bounding rectangle (for the physics trimesh).
 */
export function tunnelHole(T, half) {
  const nx = -T.uz, nz = T.ux, hw = half + 1.5, a0 = -0.6, a1 = T.L + 1.4;
  const corners = [[a0, -hw], [a0, hw], [a1, -hw], [a1, hw]].map(([a, l]) => [T.ax + T.ux * a + nx * l, T.az + T.uz * a + nz * l]), pad = 6;
  return { zone: { x0: Math.min(...corners.map((c) => c[0])) - pad, x1: Math.max(...corners.map((c) => c[0])) + pad, z0: Math.min(...corners.map((c) => c[1])) - pad, z1: Math.max(...corners.map((c) => c[1])) + pad },
    held: (x, z) => { const dx = x - T.ax, dz = z - T.az, a = dx * T.ux + dz * T.uz, l = dx * nx + dz * nz; return a > a0 && a < a1 && Math.abs(l) < hw; }, floorY: T.y };
}

/** the expressway: samples every 6 m, the height of the road at each, where the tunnel is, and the registered terrain grading */
export const EXPRESSWAY = (() => {
  const P = catmull(WAY), n = P.length, ground = P.map(([x, z]) => heightAt(x, z));
  const iT = P.findIndex((p) => p[1] >= TUNNEL_Z0 - 0.01), iEnd = n - 1, W = 14;
  // the road is dead level: one height from end to end (the land is cut and filled to it: see the corridors below)
  const h = P.map(() => EXP_H);
  for (let i = iT; i <= iEnd; i++) h[i] = h[iT];                      // the tunnel is level
  const dir = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  const A = P[iT], B = P[iEnd], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const tunnel = { i0: iT, i1: iEnd, ax: A[0], az: A[1], ux: (B[0] - A[0]) / L, uz: (B[1] - A[1]) / L, L: Math.min(L, TUNNEL_LEN), y: h[iT], full: L };
  // ---- grade the land: flat across the road and shoulders, blending out over 24 m (in short pieces so each is a tight box); a ridge over the tunnel
  const R = EXP6.half + 30, BL = 60, CH = 12;                         // a plain 30 m wide either side of the road, then the land blends back over 60 m
  for (let a = 0; a < iT; a += CH) {
    const c = []; for (let i = a; i <= Math.min(iT, a + CH); i++) c.push([P[i][0], P[i][1], h[i]]); if (c.length < 2) continue;
    const m = R + BL + 2;
    CORRIDORS.push({ pts: c, r: R, blend: BL, x0: Math.min(...c.map((p) => p[0])) - m, x1: Math.max(...c.map((p) => p[0])) + m, z0: Math.min(...c.map((p) => p[1])) - m, z1: Math.max(...c.map((p) => p[1])) + m });
  }
  tunnel.y = heightAt(A[0], A[1]);                                    // the floor of the tunnel is exactly the road bed at the mouth (the graded land there)
  {
    const w = EXP6.half + 7, blend = 34, ramp = 1.2, m = w + blend + ramp + 4, prof = []; for (let k = 0; k <= 1; k++) prof.push(tunnel.y);
    HILLS.push({ ax: A[0] + tunnel.ux * 0.2, az: A[1] + tunnel.uz * 0.2, ux: tunnel.ux, uz: tunnel.uz, nx: -tunnel.uz, nz: tunnel.ux, L: tunnel.L + 10, h0: tunnel.y, h1: tunnel.y, prof, ds: tunnel.L, height: 24, w, blend, ramp, x0: Math.min(A[0], B[0]) - m, x1: Math.max(A[0], B[0]) + m, z0: Math.min(A[1], B[1]) - m, z1: Math.max(A[1], B[1]) + m });
  }
  tunnel.hole = tunnelHole(tunnel, EXP6.half);
  return { pts: P, h, n, DS, iT, iEnd, dir, tunnel, ground, spec: EXP6, open: P.slice(0, iT + 1), at: (i) => ({ x: P[i][0], z: P[i][1], y: h[i], ux: dir(i)[0], uz: dir(i)[1] }) };
})();
