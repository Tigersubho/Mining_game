import { heightAt, waterLevelAt } from './terrain.js';
import { CORRIDORS, HILLS } from '../config.js';
import { addKeepOut } from './keepout.js';

/**
 * THE RAILWAY (pure plan, no three.js): one line from the station just outside City 1, over the first river, to the Jungle Village
 * halt, round the outer edge of the island (through the construction sector's two tunnels and over the second river) and up to the
 * terminus at Guwahati. This file decides where the track is, how high, where it needs bridges and tunnels, and where the stations stand,
 * and it grades the terrain for it (corridors for the open line, ridges over the tunnels). world/railwayBuild.js draws it; agents/train.js runs on it.
 *
 *   s = metres along the line from the City 1 buffer stop; every sample is `DS` metres apart.
 */
export const WAYPOINTS = [
  [-219, 221], [-254, 166], [-274, 132], [-340, 70], [-450, -20], [-560, -100], [-650, -160], [-695, -210], [-690, -310], [-690, -400],
  [-650, -470], [-575, -500], [-440, -535], [-300, -560], [-150, -570], [-50, -575], [60, -575], [180, -575], [300, -565], [420, -555],
  [520, -535], [610, -480], [675, -380], [690, -280], [665, -200], [645, -135],
];
export const DS = 4;                                  // spacing of the samples
export const MAX_GRADE = 0.045;                       // steepest climb
export const STATION_HALF = 26;                       // half the platform length
const STATIONS_AT = [
  { id: 'city', name: 'CITY 1', s: 32, side: 1 },
  { id: 'village', name: 'JUNGLE VILLAGE', near: [-692, -262], side: 1 },
  { id: 'guwahati', name: 'GUWAHATI', fromEnd: 50, side: 1 },
];
const TUNNELS_AT = [{ near: [180, -575], L: 124 }, { near: [668, -388], L: 140 }];   // two ridges the line goes through
const BRIDGE_MIN = 10, BRIDGE_PAD = 8;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function catmull(W) {
  const cr = (p0, p1, p2, p3, t) => p1.map((_, k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t * t + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t ** 3));
  const raw = [];
  for (let i = 0; i < W.length - 1; i++) { const p0 = W[Math.max(0, i - 1)], p1 = W[i], p2 = W[i + 1], p3 = W[Math.min(W.length - 1, i + 2)], n = Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 2); for (let k = 0; k < n; k++) raw.push(cr(p0, p1, p2, p3, k / n)); }
  raw.push(W.at(-1));
  // resample at equal arc length
  const out = [raw[0]]; let carry = 0;
  for (let i = 1; i < raw.length; i++) { let a = raw[i - 1]; const b = raw[i]; let seg = Math.hypot(b[0] - a[0], b[1] - a[1]); while (carry + seg >= DS) { const t = (DS - carry) / seg; a = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(a); seg = Math.hypot(b[0] - a[0], b[1] - a[1]); carry = 0; } carry += seg; }
  out.push(W.at(-1)); return out;
}

const nearestIdx = (P, [x, z]) => { let b = 0, bd = Infinity; P.forEach((p, i) => { const d = Math.hypot(p[0] - x, p[1] - z); if (d < bd) { bd = d; b = i; } }); return b; };

function plan() {
  const P = catmull(WAYPOINTS), n = P.length, s = P.map((_, i) => i * DS);
  const ground = P.map(([x, z]) => heightAt(x, z)), wl = P.map(([x, z]) => waterLevelAt(x, z));
  // ---- bridges: every wet run of 10 m or more (shorter wet patches are culverted by raising the bed)
  const wet = ground.map((g, i) => g < wl[i] + 0.3), bridges = [];
  for (let i = 0; i < n;) { if (!wet[i]) { i++; continue; } let j = i; while (j < n && wet[j]) j++; if ((j - i) * DS >= BRIDGE_MIN) bridges.push({ i0: Math.max(0, i - BRIDGE_PAD / DS), i1: Math.min(n - 1, j + BRIDGE_PAD / DS) }); i = j; }
  for (let k = bridges.length - 1; k > 0; k--) if (bridges[k].i0 <= bridges[k - 1].i1) { bridges[k - 1].i1 = bridges[k].i1; bridges.splice(k, 1); }
  // ---- stations: the sample at each stopping point
  const stations = STATIONS_AT.map((q) => { let c = q.s != null ? q.s : q.fromEnd != null ? s[n - 1] - q.fromEnd : 0; if (q.near) c = s[nearestIdx(P, q.near)]; return { id: q.id, name: q.name, s: c, side: q.side }; });
  // ---- tunnels: arcs round the chosen points
  const tunnels = TUNNELS_AT.map((q) => { const ic = nearestIdx(P, q.near), h = Math.round(q.L / DS / 2); return { i0: ic - h, i1: ic + h }; });
  // ---- height profile: smoothed ground, lifted over water, level at the stations, grade-limited
  const W = 20, base = ground.map((_, i) => { let a = 0, c = 0; for (let k = Math.max(0, i - W); k <= Math.min(n - 1, i + W); k++) { a += ground[k]; c++; } return a / c; });
  const lower = ground.map((_, i) => wl[i] + 0.9);
  for (const b of bridges) for (let i = b.i0; i <= b.i1; i++) lower[i] = wl[i] + 3.2;
  const flats = stations.map((st) => { const c = Math.round(st.s / DS), r = Math.round((STATION_HALF + 14) / DS), a = Math.max(0, c - r), b = Math.min(n - 1, c + r); let m = 0; for (let i = a; i <= b; i++) m += base[i]; m = Math.max(m / (b - a + 1), ...lower.slice(a, b + 1)); return { a, b, h: m }; });
  const h = base.slice(), G = MAX_GRADE * DS;
  for (let i = 1; i < n; i++) h[i] = clamp(h[i], h[i - 1] - G, h[i - 1] + G);                 // cut and fill the smoothed ground to a gentle grade ...
  for (let i = n - 2; i >= 0; i--) h[i] = clamp(h[i], h[i + 1] - G, h[i + 1] + G);
  const raise = () => { for (let i = 1; i < n; i++) h[i] = Math.max(h[i], h[i - 1] - G); for (let i = n - 2; i >= 0; i--) h[i] = Math.max(h[i], h[i + 1] - G); };
  for (let pass = 0; pass < 8; pass++) {                                                      // ... then only ever RAISE: over the water, and to keep each station dead level
    for (let i = 0; i < n; i++) h[i] = Math.max(h[i], lower[i]);
    raise();
    for (const f of flats) { let m = -1e9; for (let i = f.a; i <= f.b; i++) m = Math.max(m, h[i]); for (let i = f.a; i <= f.b; i++) h[i] = m; f.h = m; }
  }
  raise(); for (const f of flats) { let m = -1e9; for (let i = f.a; i <= f.b; i++) m = Math.max(m, h[i]); f.h = m; }
  return { P, s, h, ground, wl, bridges, tunnels, stations, flats };
}

const PL = plan();
export const RAIL = (() => {
  const { P, s, h, bridges, tunnels, stations } = PL, n = P.length, len = s[n - 1];
  const dirAt = (i) => { const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  /** the track at distance `t` metres from the City 1 end: position, height of the rail bed, unit direction, and the slope */
  const sample = (t) => {
    const f = clamp(t / DS, 0, n - 1), i = Math.min(n - 2, Math.floor(f)), k = f - i, [ux, uz] = dirAt(Math.round(f));
    return { x: P[i][0] + (P[i + 1][0] - P[i][0]) * k, z: P[i][1] + (P[i + 1][1] - P[i][1]) * k, y: h[i] + (h[i + 1] - h[i]) * k, ux, uz, slope: (h[i + 1] - h[i]) / DS };
  };
  const st = stations.map((q) => { const p = sample(q.s); return { ...q, x: p.x, z: p.z, y: p.y, ux: p.ux, uz: p.uz, nx: -p.uz, nz: p.ux, half: STATION_HALF }; });
  const bz = bridges.map((b) => ({ s0: b.i0 * DS, s1: b.i1 * DS, i0: b.i0, i1: b.i1 }));
  const tn = tunnels.map((t) => ({ s0: t.i0 * DS, s1: t.i1 * DS, i0: t.i0, i1: t.i1, portalA: t.i0 * DS + 2.6, portalB: t.i1 * DS - 2.6 }));
  const inTunnel = (t) => tn.some((q) => t >= q.s0 && t <= q.s1), onBridge = (t) => bz.some((q) => t >= q.s0 && t <= q.s1);
  return { pts: P, h, s, len, n, DS, sample, stations: st, bridges: bz, tunnels: tn, inTunnel, onBridge };
})();

// ---- grade the land for it: corridors along the open line (in short pieces, so each one is a tight box), a ridge over each tunnel,
// and no trees on the track
(function register() {
  const { pts, h, n } = RAIL, skip = new Array(n).fill(false);
  for (const b of RAIL.bridges) for (let i = b.i0; i <= b.i1; i++) skip[i] = true;
  for (const t of RAIL.tunnels) for (let i = t.i0; i <= t.i1; i++) skip[i] = true;
  const R = 4.6, BL = 13, CH = 12;
  for (let a = 0; a < n - 1; a += CH) {
    const idx = []; for (let i = a; i <= Math.min(n - 1, a + CH); i++) if (!skip[i]) idx.push(i); if (idx.length < 2 || idx.some((v, k) => k && v !== idx[k - 1] + 1)) continue;
    const c = idx.map((i) => [pts[i][0], pts[i][1], h[i]]), m = R + BL + 2;
    CORRIDORS.push({ pts: c, r: R, blend: BL, x0: Math.min(...c.map((p) => p[0])) - m, x1: Math.max(...c.map((p) => p[0])) + m, z0: Math.min(...c.map((p) => p[1])) - m, z1: Math.max(...c.map((p) => p[1])) + m });
  }
  for (const t of RAIL.tunnels) {
    const A = pts[t.i0], B = pts[t.i1], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ux = (B[0] - A[0]) / L, uz = (B[1] - A[1]) / L, w = 11, blend = 24, ramp = 5, m = w + blend + ramp + 4;
    HILLS.push({ ax: A[0], az: A[1], ux, uz, nx: -uz, nz: ux, L, h0: h[t.i0], h1: h[t.i1], prof: h.slice(t.i0, t.i1 + 1), ds: Math.hypot(B[0] - A[0], B[1] - A[1]) / (t.i1 - t.i0), height: 13, w, blend, ramp, x0: Math.min(A[0], B[0]) - m, x1: Math.max(A[0], B[0]) + m, z0: Math.min(A[1], B[1]) - m, z1: Math.max(A[1], B[1]) + m });
  }
  for (let t = 0; t < RAIL.len; t += 16) { const p = RAIL.sample(t); addKeepOut(p.x, p.z, 9); }
  for (const s of RAIL.stations) addKeepOut(s.x, s.z, 40);
})();
