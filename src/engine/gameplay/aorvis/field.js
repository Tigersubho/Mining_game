import { footprint, MODES } from '../../survey/sensors.js';
import { findRoute, pathLen, pointAt } from '../ats/plan.js';
import { WORLD_R } from '../../config.js';

/**
 * The AORVIS field survey as a TIMELINE (pure: no three.js). SG, Nikhil and Soel drive out in the AORVIS pickup, set up at the survey area, survey it
 * with the contract's sensor and mount, pack up and drive back. The vehicle, the drone / rover and the sensor move at three times their normal speed
 * (SPEEDUP) so that a real area can be covered in minutes; the whole trip is a function of the elapsed seconds, so a saved game just stores that number.
 */
export const SPEEDUP = 3;
export const WALK = 1.4;                              // a person's walking pace (m/s): the survey modes multiply it (hand 1, rover 4.5, drone 7)
export const TRUCK = 32 / 3.6;                        // the pickup's normal top speed (m/s)
export const SETUP = 12, PACK = 10;                   // seconds to unload / load the kit
export const SURVEY_MIN = 45, SURVEY_MAX = 300;       // however large the area, the survey part stays within this
const ACC = 5;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** distance covered t seconds into a drive of `len` metres: a smooth start, cruise at `v`, a smooth stop */
export function trapDist(len, v, t) {
  if (t <= 0 || len <= 0) return 0; const ramp = v / ACC, rd = 0.5 * ACC * ramp * ramp;
  if (len < 2 * rd) { const T = 2 * Math.sqrt(len / ACC), h = T / 2; return t >= T ? len : t < h ? 0.5 * ACC * t * t : len - 0.5 * ACC * (T - t) ** 2; }
  const T = (len - 2 * rd) / v + 2 * ramp; if (t >= T) return len;
  if (t < ramp) return 0.5 * ACC * t * t; if (t > T - ramp) return len - 0.5 * ACC * (T - t) ** 2; return rd + v * (t - ramp);
}
export const trapTime = (len, v) => { const ramp = v / ACC, rd = 0.5 * ACC * ramp * ramp; return len <= 0 ? 0 : len < 2 * rd ? 2 * Math.sqrt(len / ACC) : (len - 2 * rd) / v + 2 * ramp; };

/** where the pickup parks: the point of the area (on dry, open ground) nearest to where it starts, pulled a little inside */
export function stagePoint(area, start, blocked) {
  const cx = (area.x0 + area.x1) / 2, cz = (area.z0 + area.z1) / 2;
  let x = clamp(start.x, area.x0, area.x1), z = clamp(start.z, area.z0, area.z1);
  for (let k = 0; k < 40; k++) { if (!blocked(x, z) && Math.hypot(x, z) < WORLD_R - 25) return { x, z }; x += (cx - x) * 0.12; z += (cz - z) * 0.12; }
  for (let r = 6; r < 400; r += 12) for (let a = 0; a < 6.28; a += 0.5) { const qx = cx + Math.cos(a) * r, qz = cz + Math.sin(a) * r; if (qx >= area.x0 && qx <= area.x1 && qz >= area.z0 && qz <= area.z1 && !blocked(qx, qz) && Math.hypot(qx, qz) < WORLD_R - 25) return { x: qx, z: qz }; }
  return { x: cx, z: cz };
}

/** the survey lines over the area (a lawnmower pattern along the longer side), dry ground inside the island only; `gaps` marks jumps over water / outside */
export function surveyTrack(area, swath, wet) {
  const W = area.x1 - area.x0, H = area.z1 - area.z0, alongX = W >= H, long = alongX ? W : H, short = alongX ? H : W;
  const spacing = Math.max(swath * 0.9, short / 34, 8), lines = Math.max(1, Math.ceil(short / spacing)), step = 8, pts = [];
  for (let i = 0; i < lines; i++) {
    const o = (i + 0.5) * (short / lines), n = Math.max(1, Math.ceil(long / step)), dir = i % 2 ? -1 : 1;
    for (let k = 0; k <= n; k++) {
      const u = (dir > 0 ? k : n - k) * (long / n), x = alongX ? area.x0 + u : area.x0 + o, z = alongX ? area.z0 + o : area.z0 + u;
      if (Math.hypot(x, z) > WORLD_R - 12 || wet(x, z)) continue; pts.push([x, z]);
    }
  }
  const cum = [0]; for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); cum.push(cum[i - 1] + (d > step * 2.2 ? 0 : d)); }   // a jump (water, the rim) takes no time
  return { pts, cum, length: cum[cum.length - 1] ?? 0 };
}
export function trackAt(tr, s) {
  const { pts, cum } = tr; if (!pts.length) return { x: 0, z: 0, h: 0 };
  s = clamp(s, 0, tr.length); let lo = 0, hi = cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
  const i = Math.max(1, lo), a = pts[i - 1], b = pts[i] ?? a, seg = cum[i] - cum[i - 1];
  if (seg <= 0) { const nx = pts[Math.min(pts.length - 1, i + 1)]; return { x: b[0], z: b[1], h: Math.atan2(nx[0] - b[0], nx[1] - b[1]) || 0 }; }
  const k = (s - cum[i - 1]) / seg; return { x: a[0] + (b[0] - a[0]) * k, z: a[1] + (b[1] - a[1]) * k, h: Math.atan2(b[0] - a[0], b[1] - a[1]) };
}

/**
 * The whole trip. `c` = the contract (area, sensor, mount), `start` = where the pickup leaves from, `blocked(x, z)` = ground the pickup cannot use,
 * `wet(x, z)` = water. Returns the plan: stateAt(plan, t) says where everyone is t seconds after leaving.
 */
export function planField(c, { start, blocked, wet }) {
  const area = c.area, stage = stagePoint(area, start, blocked);
  const out = findRoute(start, stage, blocked, { cell: 8, pad: 220, limit: WORLD_R }), back = { pts: out.pts.slice().reverse() };
  const v = TRUCK * SPEEDUP, len = pathLen(out.pts), drive = trapTime(len, v);
  const swath = 2 * footprint(c.sensor, c.mount, c.mount === 'drone' || MODES[c.mount].plane ? MODES[c.mount].height : 0), track = surveyTrack(area, swath, wet);
  const speed = WALK * MODES[c.mount].speedMul * SPEEDUP, raw = track.length / speed, survey = clamp(raw, SURVEY_MIN, SURVEY_MAX), pace = track.length / survey;
  const t1 = drive, t2 = t1 + SETUP, t3 = t2 + survey, t4 = t3 + PACK, total = t4 + drive;
  return { stage, out, back, len, v, drive, track, survey, pace, swath, speed, mount: c.mount, t1, t2, t3, t4, total, eta: Math.round(total / 10) * 10 };
}

/** everyone at time t: { phase, truck:{x,z,h,speed}, people:{sg,nikhil,soel}: {x,z,h,anim,inTruck}, machine:{x,z,h,kind}|null, progress, left } */
export function stateAt(plan, t) {
  const p = plan, st = { phase: 'drive', progress: 0, left: Math.max(0, p.total - t), machine: null };
  const park = { x: p.stage.x, z: p.stage.z, h: pointAt(p.out.pts, 1e9).h };
  const inTruck = (q) => ({ ...q, inTruck: true, anim: 'idle' });
  if (t < p.t1 || t >= p.t4) {                                    // on the road, out or back
    const back = t >= p.t4, along = trapDist(p.len, p.v, back ? t - p.t4 : t), s = back ? p.len - along : along, q = pointAt(p.out.pts, s);
    const speed = (trapDist(p.len, p.v, (back ? t - p.t4 : t) + 0.1) - along) / 0.1, h = back ? q.h + Math.PI : q.h;
    st.phase = back ? 'back' : 'drive'; st.truck = { x: q.x, z: q.z, h, speed };
    st.people = { sg: inTruck(q), nikhil: inTruck(q), soel: inTruck(q) };
    if (t >= p.total) st.phase = 'done';
    return st;
  }
  st.truck = { ...park, speed: 0 };
  const side = (dx, dz) => ({ x: park.x + Math.cos(park.h) * dx + Math.sin(park.h) * dz, z: park.z - Math.sin(park.h) * dx + Math.cos(park.h) * dz });
  const stand = (o, anim = 'idle', face = park.h + 0.6) => ({ ...o, h: face, anim, inTruck: false });
  if (t < p.t2) {                                                 // unloading: Nikhil and Soel carry the kit out, SG stands by the truck
    st.phase = 'setup'; const k = (t - p.t1) / SETUP;
    st.people = { sg: stand(side(2.6, -1.5), 'hand'), nikhil: stand(side(-2.4 - 2 * k, -2.4), 'walk'), soel: stand(side(-1.5 + 2 * k, -3.2 - k), 'walk') };
    return st;
  }
  if (t < p.t3) {                                                 // surveying
    st.phase = 'survey'; const s = (t - p.t2) * p.pace; st.progress = clamp(s / Math.max(1, p.track.length), 0, 1);
    const q = trackAt(p.track, s), behind = trackAt(p.track, Math.max(0, s - 5)), sgSpot = stand(side(2.6, -1.5), 'idle', park.h + 0.4);
    if (p.mount === 'hand') { st.people = { sg: sgSpot, nikhil: { x: q.x, z: q.z, h: q.h, anim: 'walk', inTruck: false }, soel: { x: behind.x, z: behind.z, h: behind.h, anim: 'walk', inTruck: false } }; }
    else if (p.mount === 'rover') { st.machine = { kind: 'rover', x: q.x, z: q.z, h: q.h }; st.people = { sg: sgSpot, nikhil: { x: behind.x, z: behind.z, h: behind.h, anim: 'walk', inTruck: false }, soel: stand(side(-2.4, -2.4), 'idle', q.h) }; }
    else { st.machine = { kind: 'drone', x: q.x, z: q.z, h: q.h }; st.people = { sg: sgSpot, nikhil: stand(side(-2.2, -2.6), 'idle', Math.atan2(q.x - park.x, q.z - park.z)), soel: stand(side(-1.0, -3.4), 'idle', Math.atan2(q.x - park.x, q.z - park.z)) }; }
    return st;
  }
  st.phase = 'pack'; const k = (t - p.t3) / PACK;                 // packing up: the kit goes back on the truck
  st.people = { sg: stand(side(2.6, -1.5), 'hand'), nikhil: stand(side(-4.4 + 2 * k, -2.4), 'walk'), soel: stand(side(-0.5 - 1 * k, -4.2 + k), 'walk') };
  return st;
}
