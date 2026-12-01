import { EXCAVATOR_KMH } from './model.js';

/**
 * The excavation run as a pure TIMELINE: where the machine is and what it is doing at any second of the operation. Because the pose is a
 * function of time alone, a saved game only has to remember how many seconds have passed - the machine, the deposits already dug and the
 * countdown all come back exactly (and the Skip button simply jumps to the end).
 *
 * Travel is at EXCAVATOR_KMH (40 km/h) with a one-second ramp up and down; the machine follows a route found round water, steep ground and
 * every solid thing in the way (findRoute), stops STAND metres short of each deposit, digs, and goes on to the next. The whole run is fitted to
 * the estimate CAT gave: the dig time per deposit takes up what the driving leaves over, and what is left at the end is the drive home.
 */
export const V = EXCAVATOR_KMH / 3.6;          // m/s
const RAMP = 1.0, ACC = V / RAMP;              // m/s^2
export const STAND = 6.2;                      // how far from the dig point the machine parks (same as the call-an-excavator machine)
export const MIN_DIG = 3, MAX_DIG = 12;

export const legTime = (len) => (len <= 0 ? 0 : len >= V * RAMP ? len / V + RAMP : 2 * Math.sqrt(len / ACC));
/** distance covered `t` seconds into a leg of length `len` (trapezoid speed profile, never faster than V) */
export function legDist(len, t) {
  const T = legTime(len); if (t <= 0) return 0; if (t >= T) return len;
  if (len >= V * RAMP) { if (t < RAMP) return 0.5 * ACC * t * t; if (t > T - RAMP) { const u = T - t; return len - 0.5 * ACC * u * u; } return 0.5 * ACC * RAMP * RAMP + V * (t - RAMP); }
  const h = T / 2; return t < h ? 0.5 * ACC * t * t : len - 0.5 * ACC * (T - t) * (T - t);
}
export const legSpeed = (len, t) => Math.max(0, (legDist(len, t + 0.05) - legDist(len, t - 0.05)) / 0.1);

export const pathLen = (pts) => { let s = 0; for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return s; };
/** the point `s` metres along a polyline, and the direction of travel there */
export function pointAt(pts, s) {
  let rest = Math.max(0, s);
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dz = pts[i][1] - pts[i - 1][1], l = Math.hypot(dx, dz);
    if (rest <= l || i === pts.length - 1) { const k = l ? Math.min(1, rest / l) : 0; return { x: pts[i - 1][0] + dx * k, z: pts[i - 1][1] + dz * k, h: Math.atan2(dx, dz) }; }
    rest -= l;
  }
  return { x: pts[0][0], z: pts[0][1], h: 0 };
}
const trimStart = (pts, s) => { if (s <= 0) return pts; let rest = s; for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (rest < l) { const k = rest / l; return [[pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k], ...pts.slice(i)]; } rest -= l; } return pts.slice(-2); };

// ------------------------------------------------------------------ routing
/**
 * A route from a to b (as [[x, z], ...]) across ground for which blocked(x, z) is false: A* on a grid, pulled straight where the way is clear,
 * with the sharp corners cut. Falls back to the straight line (ok: false) if there is no way through.
 */
export function findRoute(a, b, blocked, { cell = 6, pad = 140, limit = 840, cx = 0, cz = 0 } = {}) {   // (cx, cz: the centre of the map the route is in; Map 2 is centred on x = 20 000)
  const x0 = Math.max(cx - limit, Math.min(a.x, b.x) - pad), x1 = Math.min(cx + limit, Math.max(a.x, b.x) + pad), z0 = Math.max(cz - limit, Math.min(a.z, b.z) - pad), z1 = Math.min(cz + limit, Math.max(a.z, b.z) + pad);
  const W = Math.ceil((x1 - x0) / cell) + 1, H = Math.ceil((z1 - z0) / cell) + 1, memo = new Map();
  const wx = (i) => x0 + i * cell, wz = (j) => z0 + j * cell, id = (i, j) => j * W + i;
  const bl = (i, j) => { const k = id(i, j); let v = memo.get(k); if (v === undefined) { v = blocked(wx(i), wz(j)); memo.set(k, v); } return v; };
  const clear = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), n = Math.max(1, Math.ceil(d / (cell * 0.5))); for (let k = 1; k < n; k++) if (blocked(p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n)) return false; return true; };
  const straight = [[a.x, a.z], [b.x, b.z]];
  if (clear(straight[0], straight[1])) return { pts: straight, len: pathLen(straight), ok: true };
  const si = Math.round((a.x - x0) / cell), sj = Math.round((a.z - z0) / cell), gi = Math.round((b.x - x0) / cell), gj = Math.round((b.z - z0) / cell);
  const g = new Map([[id(si, sj), 0]]), from = new Map(), open = [[0, si, sj]], done = new Set();
  const hh = (i, j) => { const dx = Math.abs(i - gi), dj = Math.abs(j - gj); return (dx + dj + (Math.SQRT2 - 2) * Math.min(dx, dj)) * cell; };
  let n = 0, found = false;
  while (open.length && n++ < 60000) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (open[k][0] < open[bi][0]) bi = k;
    const [, i, j] = open.splice(bi, 1)[0], k0 = id(i, j); if (done.has(k0)) continue; done.add(k0);
    if (Math.abs(i - gi) <= 1 && Math.abs(j - gj) <= 1) { from.set(id(gi, gj), k0); found = true; break; }
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue; const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      if (bl(ni, nj) || (di && dj && (bl(i + di, j) || bl(i, j + dj)))) continue;
      const nk = id(ni, nj), ng = g.get(k0) + (di && dj ? Math.SQRT2 : 1) * cell; if (ng < (g.get(nk) ?? Infinity)) { g.set(nk, ng); from.set(nk, k0); open.push([ng + hh(ni, nj), ni, nj]); }
    }
  }
  if (!found) return { pts: straight, len: pathLen(straight), ok: false };
  const cells = []; for (let k = id(gi, gj); k !== undefined; k = from.get(k)) { cells.push([wx(k % W), wz(Math.floor(k / W))]); if (k === id(si, sj)) break; }
  cells.reverse(); cells[0] = [a.x, a.z]; cells.push([b.x, b.z]);
  const pulled = [cells[0]]; let at = 0;                                    // string pulling: from each point, the farthest one still in clear sight
  while (at < cells.length - 1) { let far = at + 1; for (let k = cells.length - 1; k > at + 1; k--) if (clear(cells[at], cells[k])) { far = k; break; } pulled.push(cells[far]); at = far; }
  const out = [pulled[0]];                                                   // cut the corners: a short chamfer at each bend, where the chord is clear
  for (let k = 1; k < pulled.length - 1; k++) {
    const p = pulled[k - 1], c = pulled[k], q = pulled[k + 1], l1 = Math.hypot(c[0] - p[0], c[1] - p[1]), l2 = Math.hypot(q[0] - c[0], q[1] - c[1]), r = Math.min(7, l1 / 3, l2 / 3);
    const A = [c[0] + ((p[0] - c[0]) / l1) * r, c[1] + ((p[1] - c[1]) / l1) * r], B = [c[0] + ((q[0] - c[0]) / l2) * r, c[1] + ((q[1] - c[1]) / l2) * r];
    if (clear(A, B)) out.push(A, B); else out.push(c);
  }
  out.push(pulled[pulled.length - 1]);
  return { pts: out, len: pathLen(out), ok: true };
}

// ------------------------------------------------------------------ the timeline
/** visiting order: always the nearest deposit next */
export function orderStops(start, stops) {
  const left = stops.slice(), out = []; let p = { x: start.x, z: start.z };
  while (left.length) { let bi = 0; for (let k = 1; k < left.length; k++) if (Math.hypot(left[k].x - p.x, left[k].z - p.z) < Math.hypot(left[bi].x - p.x, left[bi].z - p.z)) bi = k; const s = left.splice(bi, 1)[0]; out.push(s); p = s; }
  return out;
}
/**
 * stops: [{ id, x, z }] (deposits), start / home: { x, z }, route(a, b): [[x, z], ...], estimateSec: the stored estimate.
 * Returns { events, total, estimateSec, transported, overrun, home } where events are
 *   { type: 'leg', pts, len, t0, t1, hidden }   drive along pts (`hidden` metres at the start are covered on the low-loader: only on the first leg)
 *   { type: 'dig', id, x, z, h, t0, t1 }         parked at (x, z) facing the deposit
 *   { type: 'home', pts, len, t0, t1 }           the drive back to the yard (cut off if the countdown ends first)
 */
export function buildPlan({ start, home = start, stops, estimateSec, route, standFn = null }) {
  const ordered = orderStops(start, stops), n = ordered.length, legs = []; let prev = { x: start.x, z: start.z };
  for (const s of ordered) {
    const dx = s.x - prev.x, dz = s.z - prev.z, d = Math.hypot(dx, dz) || 1, st = standFn?.(prev, s) ?? { x: s.x - (dx / d) * STAND, z: s.z - (dz / d) * STAND };
    const r = route(prev, st); legs.push({ stop: s, stand: st, pts: r.pts, len: r.len, hidden: 0 }); prev = st;
  }
  const travel = () => legs.reduce((t, l) => t + legTime(l.len - l.hidden), 0);
  let hidden = 0, overrun = 0;
  if (n && travel() + n * MIN_DIG > estimateSec) {                       // too far to drive in the time: the first stretch goes by low-loader
    const need = travel() + n * MIN_DIG - estimateSec, cut = Math.min(Math.max(0, legs[0].len - 8), need * V);
    legs[0].hidden = cut; hidden = cut;
    overrun = Math.max(0, travel() + n * MIN_DIG - estimateSec);
  }
  const dig = n ? Math.max(MIN_DIG, Math.min(MAX_DIG, (estimateSec - travel()) / n)) : 0;
  const events = []; let t = 0;
  for (const l of legs) {
    const pts = trimStart(l.pts, l.hidden), len = l.len - l.hidden, T = legTime(len);
    events.push({ type: 'leg', pts, len, t0: t, t1: t + T, hidden: l.hidden }); t += T;
    events.push({ type: 'dig', id: l.stop.id, x: l.stand.x, z: l.stand.z, sx: l.stop.x, sz: l.stop.z, h: Math.atan2(l.stop.x - l.stand.x, l.stop.z - l.stand.z), t0: t, t1: t + dig }); t += dig;
  }
  if (n && t < estimateSec) { const r = route(prev, home), len = r.len; events.push({ type: 'home', pts: r.pts, len, t0: t, t1: t + legTime(len) }); }
  return { events, total: estimateSec, end: t, transported: hidden, overrun, home: { x: home.x, z: home.z }, start: { x: start.x, z: start.z }, dig };
}
/** the machine at second `t`: { x, z, h, mode: 'drive'|'dig'|'home'|'idle', speed (m/s), dig: { id, t, dur } | null, done: number of deposits finished } */
export function stateAt(plan, t) {
  let done = 0, ev = null;
  for (const e of plan.events) { if (e.type === 'dig' && t >= e.t1) done++; if (t >= e.t0 && t < e.t1) ev = e; }
  if (!ev) { const last = plan.events.filter((e) => e.type !== 'home').at(-1), p = plan.events.find((e) => e.type === 'home'); const end = p && t >= p.t1 ? pointAt(p.pts, p.len) : last?.type === 'dig' ? { x: last.x, z: last.z, h: last.h } : { x: plan.start.x, z: plan.start.z, h: 0 }; return { ...end, mode: 'idle', speed: 0, dig: null, done }; }
  if (ev.type === 'dig') return { x: ev.x, z: ev.z, h: ev.h, mode: 'dig', speed: 0, dig: { id: ev.id, t: t - ev.t0, dur: ev.t1 - ev.t0 }, done };
  const q = pointAt(ev.pts, legDist(ev.len, t - ev.t0));
  return { ...q, mode: ev.type === 'home' ? 'home' : 'drive', speed: legSpeed(ev.len, t - ev.t0), dig: null, done, hiddenLeg: ev.hidden > 0 && t - ev.t0 < 0.05 };
}
