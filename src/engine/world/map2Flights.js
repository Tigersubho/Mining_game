/**
 * THE SCRIPTED FLIGHTS of the Highlands airbase (Map 2): pure data and maths, no three.js, so it can be unit-tested and read by the ATC voice.
 * Local coordinates (world x = MAP2.cx + lx, world z = MAP2.cz + lz); y is the height ABOVE THE PAD (0 on the ground).
 *
 * Layout used by the routes (see world/map2Airbase.js for the drawing):
 *   runway along x at lz = 640 (x -750..750); taxiway Alpha along x at lz = 745; links to the runway at x = -560, -250, 300, 560;
 *   the apron lies south of the taxiway (lz 755..878), stands in a row at lz = 822 (nose to the taxiway, heading PI), an apron lane at lz = 858.
 *   Departures use runway 27 (they roll towards -x, over the low ground), arrivals runway 09 (they land towards +x, coming from the -x side).
 *
 * A route is a CYCLE of legs: dwell at the stand -> pushback -> taxi -> hold short -> line up -> take-off roll -> climb -> loop round the map -> approach -> final
 * -> land -> roll out -> taxi to the stand -> dwell. Every leg is a polyline with a turn radius per corner (fillets), a height and a speed per point.
 * The state of a flight is a pure function of time (`stateAt`): no drift, any start offset, two flights keep their stagger for ever.
 * TODO (second airbase): add another base's table next to ROUTES with its own stand / runway coordinates and give each route a `base` id.
 */
const PI = Math.PI, TAU = PI * 2, G = 9.81;
const wrap = (a) => { while (a > PI) a -= TAU; while (a < -PI) a += TAU; return a; };

export const RWY = { z: 640, x0: -750, x1: 750, w: 46 };
export const TWY_Z = 745, STAND_Z = 822, LANE_Z = 858, HOLD_Z = 694;
export const LINKS = [-560, -250, 300, 560];
/** the apron stands: 1-3 are the flyable aircraft (fleet.spawnStatic), 4 and 5 belong to the scripted jet and airliner (nose toward the taxiway, heading PI) */
export const STANDS = [
  { n: 1, kind: 'plane2', x: -205, z: STAND_Z, h: PI },
  { n: 2, kind: 'plane6', x: -150, z: STAND_Z, h: PI },
  { n: 3, kind: 'cargoheli', x: -80, z: STAND_Z, h: PI },
  { n: 4, kind: 'jet', x: 25, z: STAND_Z, h: PI },
  { n: 5, kind: 'airliner', x: 135, z: STAND_Z, h: PI },
];
export const DEP_RWY = '27', ARR_RWY = '09';

/** The ground track of a polyline with a fillet radius `r` at each corner: samples (x, z, heading, curvature) by arc length, plus the (s, y, v) key values */
export function buildPath(pts, rev = false) {
  const n = pts.length, dir = [], len = [];
  for (let i = 0; i < n - 1; i++) { const dx = pts[i + 1].x - pts[i].x, dz = pts[i + 1].z - pts[i].z, l = Math.hypot(dx, dz) || 1e-6; dir.push([dx / l, dz / l]); len.push(l); }
  const S = [], X = [], Z = [], H = [], K = [], keyS = new Array(n).fill(0);
  let s = 0, cx = pts[0].x, cz = pts[0].z;
  const push = (x, z, h, k) => { S.push(s); X.push(x); Z.push(z); H.push(h); K.push(k); };
  push(cx, cz, Math.atan2(dir[0][0], dir[0][1]), 0);
  for (let i = 1; i < n - 1; i++) {
    const P = pts[i], d1 = dir[i - 1], d2 = dir[i], h1 = Math.atan2(d1[0], d1[1]), dh = wrap(Math.atan2(d2[0], d2[1]) - h1), th = Math.abs(dh);
    if (P.r > 0 && th > 0.02) {
      const tIn = i - 1 === 0 || !(pts[i - 1].r > 0) ? len[i - 1] : len[i - 1] * 0.5, tOut = i + 1 === n - 1 || !(pts[i + 1].r > 0) ? len[i] : len[i] * 0.5, tn = Math.tan(th / 2);
      const r = Math.min(P.r, Math.min(tIn, tOut) / tn), t = r * tn, sg = Math.sign(dh);
      const ax = P.x - d1[0] * t, az = P.z - d1[1] * t;
      s += Math.hypot(ax - cx, az - cz); push(ax, az, h1, 0);
      const lx = d1[1], lz = -d1[0], ccx = ax + sg * r * lx, ccz = az + sg * r * lz, m = Math.max(2, Math.ceil(th / 0.06)), s0 = s;
      for (let j = 1; j <= m; j++) { const h = h1 + (dh * j) / m; s = s0 + (r * th * j) / m; push(ccx - sg * r * Math.cos(h), ccz + sg * r * Math.sin(h), h, sg / r); }
      keyS[i] = s0 + (r * th) / 2; cx = P.x + d2[0] * t; cz = P.z + d2[1] * t;
    } else {
      s += Math.hypot(P.x - cx, P.z - cz); push(P.x, P.z, h1, 0); keyS[i] = s; cx = P.x; cz = P.z;
      if (th > 0.02) push(P.x, P.z, h1 + dh, 0);
    }
  }
  const last = pts[n - 1]; s += Math.hypot(last.x - cx, last.z - cz); push(last.x, last.z, Math.atan2(dir[n - 2][0], dir[n - 2][1]), 0); keyS[n - 1] = s;
  return { n: S.length, S: Float64Array.from(S), X: Float64Array.from(X), Z: Float64Array.from(Z), H: Float64Array.from(H), K: Float64Array.from(K), len: s, rev, keyS, keyY: pts.map((p) => p.y ?? 0), keyV: pts.map((p) => p.v ?? 5), keyPh: (() => { let c = null; return pts.map((p) => (c = p.ph ?? c)); })() };
}

function find(arr, n, v) { let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arr[m] <= v) lo = m; else hi = m; } return lo; }

/** write the ground track, height and speed of `path` at arc length s into `o` */
export function atS(path, s, o) {
  s = s < 0 ? 0 : s > path.len ? path.len : s;
  const i = find(path.S, path.n, s), j = Math.min(path.n - 1, i + 1), d = path.S[j] - path.S[i], u = d > 1e-9 ? (s - path.S[i]) / d : 0;
  o.x = path.X[i] + (path.X[j] - path.X[i]) * u; o.z = path.Z[i] + (path.Z[j] - path.Z[i]) * u; o.h = path.H[i] + wrap(path.H[j] - path.H[i]) * u; o.k = path.K[i];
  const ks = path.keyS, kn = ks.length; let a = 0; while (a < kn - 2 && ks[a + 1] <= s) a++;
  const kd = ks[a + 1] - ks[a], w = kd > 1e-9 ? Math.min(1, Math.max(0, (s - ks[a]) / kd)) : 0, v0 = path.keyV[a], v1 = path.keyV[a + 1];
  o.ka = a; o.y = path.keyY[a] + (path.keyY[a + 1] - path.keyY[a]) * w;
  o.v = Math.sqrt(Math.max(0.36, v0 * v0 + (v1 * v1 - v0 * v0) * w)); o.dy = kd > 1e-9 ? (path.keyY[a + 1] - path.keyY[a]) / kd : 0;   // (constant acceleration between the key points; dy = slope)
  return o;
}

/** a leg's time table: the time to reach each arc length (so the position is a pure function of time) */
function timeTable(path) {
  const N = Math.max(2, Math.ceil(path.len / 3)), tmp = {}, T = new Float64Array(N + 1), Sx = new Float64Array(N + 1); let t = 0, pv = 0;
  for (let k = 0; k <= N; k++) {
    const s = (k / N) * path.len; Sx[k] = s; atS(path, s, tmp);
    if (k) t += (s - Sx[k - 1]) * 0.5 * (1 / pv + 1 / tmp.v); T[k] = t; pv = tmp.v;
  }
  return { N, T, Sx, dur: t };
}

/**
 * spec: { id, callsign, spoken, kind, stand, cycle, t0, legs: [{ ph, pts, rev } | { ph, hold: seconds | 'fill' }] }; the last leg is normally { hold: 'fill' } (dwell at the stand):
 * it takes whatever is left of `cycle`, so the cycle length is the same for every flight and the stagger between them never drifts.
 */
export function createRoute(spec) {
  const segs = []; let t = 0, px = spec.stand.x, pz = spec.stand.z, ph = spec.stand.h, fixed = 0;
  const raw = spec.legs.map((l) => { if (!l.pts) return { ...l }; const path = buildPath(l.pts, !!l.rev), tt = timeTable(path); fixed += tt.dur; return { ph: l.ph, path, tt, rev: !!l.rev }; });
  for (const l of raw) if (!l.path && typeof l.hold === 'number') fixed += l.hold;
  const slack = spec.cycle - fixed;
  if (slack < 5) throw new Error(`route ${spec.id}: the legs take ${fixed.toFixed(0)} s, longer than the cycle ${spec.cycle} s`);
  for (const l of raw) {
    if (l.path) {
      segs.push({ ph: l.ph, path: l.path, tt: l.tt, t0: t, dur: l.tt.dur, rev: l.rev }); t += l.tt.dur; const o = atS(l.path, l.path.len, {}); px = o.x; pz = o.z; ph = o.h + (l.rev ? PI : 0);
    } else { const d = l.hold === 'fill' ? slack : l.hold; segs.push({ ph: l.ph, path: null, t0: t, dur: d, x: px, z: pz, h: ph }); t += d; }
  }
  return { id: spec.id, callsign: spec.callsign, spoken: spec.spoken, kind: spec.kind, standN: spec.standN, stand: spec.stand, cycle: spec.cycle, t0: spec.t0 ?? 0, segs, moving: fixed, slack };
}

/** the state of a route at `time` (seconds): x, z (local), y (above the pad), h (heading, 0 = +z), v, k (curvature, 1/m), dy (climb slope), ph, seg, segT, segDur, onGround */
export function stateAt(route, time, o = {}) {
  let tau = (time + route.t0) % route.cycle; if (tau < 0) tau += route.cycle;
  let si = 0; while (si < route.segs.length - 1 && route.segs[si + 1].t0 <= tau) si++;
  const sg = route.segs[si], lt = tau - sg.t0; o.ph = sg.ph; o.seg = si; o.segT = lt; o.segDur = sg.dur;
  if (!sg.path) { o.x = sg.x; o.z = sg.z; o.h = sg.h; o.y = 0; o.v = 0; o.k = 0; o.dy = 0; }
  else {
    const tt = sg.tt, k = find(tt.T, tt.N + 1, Math.min(lt, tt.dur - 1e-6)), k1 = Math.min(tt.N, k + 1), dt = tt.T[k1] - tt.T[k], u = dt > 1e-9 ? (Math.min(lt, tt.dur) - tt.T[k]) / dt : 0;
    atS(sg.path, tt.Sx[k] + (tt.Sx[k1] - tt.Sx[k]) * u, o); if (sg.path.keyPh[o.ka]) o.ph = sg.path.keyPh[o.ka]; if (sg.rev) { o.h += PI; o.v = -o.v; }
  }
  o.onGround = o.y < 0.4; return o;
}

/** bank angle (rad, + = left wing up... returned as the roll about the model's z: negative = left turn) for a turn of curvature k at speed v */
export const bankFor = (v, k, max = 0.7) => { const b = Math.atan((v * v * k) / G); return -Math.max(-max, Math.min(max, b)); };

// ------------------------------------------------------------------------------------------------------------------------------------ the two routes
const P = (x, z, y = 0, v = 5, r = 0) => ({ x, z, y, v, r });
/** the loop round the map (corners of a polygon well inside the rim: |x|, |z| < 2100): clockwise, west first. Fillet radii make it round. */
const RING = { w: -2000, e: 1900, s: -1600, n: 2000 };

/** the legs of one cycle for a stand at (sx, STAND_Z); `o` carries the performance of the aircraft. A leg's points may carry a `ph` (the phase from that point on) */
function legs(sx, o) {
  const { w, e, s, n } = RING, T = P, tw = o.taxi, ph = (p, name) => Object.assign(p, { ph: name });
  return [
    { ph: 'pushback', rev: true, pts: [T(sx, STAND_Z, 0, 1.2), T(sx, STAND_Z + 26, 0, 1.4)] },
    { ph: 'taxi-out', pts: [T(sx, STAND_Z + 26, 0, 2), T(sx, TWY_Z, 0, tw, 30), T(560, TWY_Z, 0, tw * 0.7, 40), T(560, HOLD_Z, 0, 2.5)] },
    { ph: 'hold', hold: o.hold },
    { ph: 'lineup', pts: [T(560, HOLD_Z, 0, 2.5), T(560, RWY.z, 0, 4, 35), T(500, RWY.z, 0, 3.5)] },
    { ph: 'ready', hold: 6 },
    { ph: 'takeoff', pts: [T(500, RWY.z, 0, 2), T(-300, RWY.z, 0, o.vRot)] },
    { ph: 'climb', pts: [ph(T(-300, RWY.z, 0, o.vRot), 'climb'), T(-600, RWY.z, o.agl * 0.3, o.vClimb), T(w, RWY.z, o.agl * 0.85, o.vTurn, o.rDep), ph(T(w, s, o.agl, o.vTurn, o.rRing), 'cruise'),
      T(e, s, o.agl, o.vTurn, o.rRing), T(e, n, o.agl, o.vTurn, o.rRing), ph(T(600, n, o.agl * 0.9, o.vCruise), 'approach'), T(-900, n, o.agl * 0.75, o.vApp + 5), T(w, n, o.agl * 0.62, o.vApp, o.rApp), T(w, RWY.z, o.agl * 0.36, o.vApp, o.rApp), T(-1300, RWY.z, 41, o.vApp)] },
    { ph: 'final', pts: [T(-1300, RWY.z, 41, o.vApp), T(-520, RWY.z, 0, o.vTd)] },
    { ph: 'rollout', pts: [T(-520, RWY.z, 0, o.vTd), T(300, RWY.z, 0, 12, 40), T(300, TWY_Z + 45, 0, 11)] },
    { ph: 'taxi-in', pts: [T(300, TWY_Z + 45, 0, 11), T(300, LANE_Z, 0, 7, 30), T(sx, LANE_Z, 0, 6, 30), T(sx, STAND_Z, 0, 1.2)] },
    { ph: 'stand', hold: 'fill' },
  ];
}
const CYCLE = 600;
const AIRLINER = { taxi: 9, hold: 16, vRot: 72, vClimb: 85, vTurn: 85, vCruise: 89, vApp: 66, vTd: 62, agl: 220, rDep: 1100, rRing: 1500, rApp: 680 };   // cruise 85-89 m/s = 3.1-3.2 x the helicopter's 27.8 m/s
const JET = { taxi: 10, hold: 14, vRot: 76, vClimb: 98, vTurn: 98, vCruise: 108, vApp: 68, vTd: 64, agl: 320, rDep: 1250, rRing: 1500, rApp: 680 };   // cruise 98-108 m/s = 3.5-3.9 x
const AIRLINER_STAND = STANDS[4], JET_STAND = STANDS[3];

/** the routes (data table: add a base here later). `t0` staggers them by half a cycle: one is on the ground while the other flies */
export const ROUTE_SPECS = [
  { id: 'airliner', kind: 'airliner', callsign: 'Airliner one-zero-one', spoken: 'Airliner one-zero-one', standN: 5, stand: AIRLINER_STAND, cycle: CYCLE, t0: 0, legs: legs(AIRLINER_STAND.x, AIRLINER) },
  { id: 'jet', kind: 'jet', callsign: 'Private jet Delta-Kilo', spoken: 'Private jet Delta-Kilo', standN: 4, stand: JET_STAND, cycle: CYCLE, t0: CYCLE / 2, legs: legs(JET_STAND.x, JET) },
];
export const makeRoutes = () => ROUTE_SPECS.map(createRoute);
