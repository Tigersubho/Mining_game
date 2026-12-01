import * as THREE from 'three';

/**
 * Time of day: DAY, MIDDAY, NIGHT, or an AUTO cycle (a full day in 24 real minutes). Every look is a key on the 24-hour clock; the lighting is
 * interpolated between keys and eased toward the target, so switching modes fades instead of jumping.
 *   sun / sky / ground / horizon / zenith / cloud  colours;  sunI hemiI env  intensities;  exp  exposure;  night 0..1 (stars, moon, lit windows, headlights)
 * The sun's direction keeps its azimuth and takes its height from the hour; the moon is a second light opposite it.
 */
const C = (h) => new THREE.Color(h);
const NIGHT = { el: -25, sun: C(0x8fa6ff), sunI: 0, sky: C(0x1b2a4a), gnd: C(0x0b0f18), hemiI: 0.42, env: 0.12, hor: C(0x0b1226), zen: C(0x02050e), exp: 1.2, night: 1, cloud: C(0x202c44), moonI: 0.75 };
const KEYS = [
  { h: 0, ...NIGHT }, { h: 5, ...NIGHT },
  { h: 6.5, el: 5, sun: C(0xffa060), sunI: 1.5, sky: C(0x8aa0c0), gnd: C(0x4a3a2a), hemiI: 0.7, env: 0.25, hor: C(0xf0b890), zen: C(0x5a78b0), exp: 1.0, night: 0.25, cloud: C(0xffc8a0), moonI: 0.1 },
  { h: 9.5, el: 46, sun: C(0xfff0d6), sunI: 2.8, sky: C(0xc4d8ea), gnd: C(0x6b5a3d), hemiI: 1.0, env: 0.4, hor: C(0xcfe4f2), zen: C(0x3f86d6), exp: 1.0, night: 0, cloud: C(0xffffff), moonI: 0 },
  { h: 12, el: 82, sun: C(0xffffff), sunI: 3.4, sky: C(0xdbe8f6), gnd: C(0x7a6a4a), hemiI: 1.12, env: 0.46, hor: C(0xdcebf6), zen: C(0x2a72cc), exp: 1.06, night: 0, cloud: C(0xffffff), moonI: 0 },
  { h: 15.5, el: 52, sun: C(0xfff2dc), sunI: 3.0, sky: C(0xc8daec), gnd: C(0x6b5a3d), hemiI: 1.05, env: 0.42, hor: C(0xd2e4f2), zen: C(0x3a7fd0), exp: 1.0, night: 0, cloud: C(0xffffff), moonI: 0 },
  { h: 17, el: 17, sun: C(0xffc078), sunI: 2.3, sky: C(0xb4b8c4), gnd: C(0x55432e), hemiI: 0.85, env: 0.34, hor: C(0xf4c090), zen: C(0x4a68a8), exp: 1.0, night: 0.08, cloud: C(0xffcfa0), moonI: 0.05 },
  { h: 18, el: 7, sun: C(0xff9a50), sunI: 1.7, sky: C(0x9aa0b8), gnd: C(0x4a3a2a), hemiI: 0.75, env: 0.28, hor: C(0xf2b080), zen: C(0x46598c), exp: 1.0, night: 0.2, cloud: C(0xffb888), moonI: 0.1 },
  { h: 19.5, el: 0, sun: C(0xc06a5a), sunI: 0.35, sky: C(0x3a4468), gnd: C(0x1a1822), hemiI: 0.5, env: 0.18, hor: C(0x5a4a6a), zen: C(0x14183a), exp: 1.1, night: 0.65, cloud: C(0x6a5a78), moonI: 0.4 },
  { h: 21, ...NIGHT }, { h: 24, ...NIGHT },
];
// the three looks: DAY (bright, high sun), EVENING (low orange sun, long shadows, lamps and windows coming on), NIGHT (moon, stars, everything lit by hand)
export const MODE_HOURS = { day: 11, evening: 17.9, night: 23 };
export const MODES = ['day', 'evening', 'night', 'auto'];
export const MODE_LABEL = { day: 'DAY', evening: 'EVENING', night: 'NIGHT', auto: 'AUTO CYCLE' };
/** an old saved setting ('midday') becomes DAY */
export const normMode = (m) => (m === 'midday' ? 'day' : MODES.includes(m) ? m : 'day');
const COLOURS = ['sun', 'sky', 'gnd', 'hor', 'zen', 'cloud'], NUMS = ['el', 'sunI', 'hemiI', 'env', 'exp', 'night', 'moonI'];

const fresh = () => { const o = {}; for (const k of NUMS) o[k] = 0; for (const k of COLOURS) o[k] = new THREE.Color(); return o; };
/** blend two looks into `out` (which may be `a`): no new objects, so the per-frame update does not feed the garbage collector */
const blendInto = (out, a, b, t) => { for (const k of NUMS) out[k] = a[k] + (b[k] - a[k]) * t; for (const k of COLOURS) out[k].copy(a[k]).lerp(b[k], t); return out; };
const blend = (a, b, t) => blendInto(fresh(), a, b, t);
/** the look at an hour of the day (interpolated between the keys) */
export function lookAt(hour, out = null) {
  const h = ((hour % 24) + 24) % 24; let i = 0; while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = Math.min(1, Math.max(0, (h - a.h) / (b.h - a.h || 1))); return blendInto(out ?? fresh(), a, b, t * t * (3 - 2 * t));
}

export function createTimeOfDay({ azimuth }) {
  const az = new THREE.Vector2(azimuth.x, azimuth.z).normalize();
  const tmp = fresh(), S = { mode: 'day', hour: MODE_HOURS.day, cur: lookAt(MODE_HOURS.day), sunDir: new THREE.Vector3(), moonDir: new THREE.Vector3(0, 1, 0) };
  const dirs = () => { const e = (S.cur.el * Math.PI) / 180, c = Math.cos(e); S.sunDir.set(az.x * c, Math.sin(e), az.y * c).normalize(); const me = Math.max(0.35, -e + 0.35); S.moonDir.set(-az.x * Math.cos(me), Math.sin(me), -az.y * Math.cos(me)).normalize(); };
  dirs();
  S.update = (dt, mode) => {
    if (mode !== S.mode) { S.mode = mode; if (mode !== 'auto') S.hour = MODE_HOURS[mode] ?? S.hour; }
    if (S.mode === 'auto') S.hour = (S.hour + dt / 60) % 24;                              // one hour of the day per real minute
    const target = lookAt(S.hour, tmp), k = 1 - Math.exp(-3 * Math.max(dt, 0));
    blendInto(S.cur, S.cur, target, k); dirs(); return S;
  };
  S.snap = (mode = S.mode) => { S.mode = mode; if (mode !== 'auto') S.hour = MODE_HOURS[mode] ?? S.hour; S.cur = lookAt(S.hour); dirs(); return S; };   // (no easing: tests and a fresh start)
  return S;
}
