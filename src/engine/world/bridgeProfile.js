/**
 * Vertical profile of a bridge approach (pure maths, no three.js): a straight ramp of constant grade with a parabolic vertical curve (a few metres)
 * at each end, so the deck never kinks where it leaves the ground or meets the level span. The slope rises smoothly 0 -> g over `c` metres,
 * stays at g, and falls smoothly g -> 0 over the last `c` metres. Peak grade g = rise / (R - c).
 */
export const GRADE = { road: 0.075, foot: 0.12, footMax: 0.15 };   // design grades: vehicle bridges 7.5 % (limit 8 %: 1 m in 12.5 m), footbridge ramps 12 % where the ground allows, never more than 15 %
export const VCURVE = 5;                           // vertical curve length at each end of a ramp (m)

/** curve length used for a ramp of horizontal length R (short ramps get a shorter curve) */
export const curveLen = (R) => Math.min(VCURVE, R / 3);

/** height above the ground end after `s` metres of a ramp of horizontal length R that climbs `delta` (signed) */
export function rampRise(s, R, delta) {
  if (R <= 0) return delta;
  if (s <= 0) return 0;
  if (s >= R) return delta;
  const c = curveLen(R), g = delta / (R - c);
  if (s < c) return (g * s * s) / (2 * c);
  if (s <= R - c) return g * (c / 2 + (s - c));
  const e = R - s;
  return delta - (g * e * e) / (2 * c);
}

/** peak slope of that ramp (unsigned) */
export const rampGrade = (R, delta) => (R > 0 ? Math.abs(delta) / (R - curveLen(R)) : Infinity);

/** shortest whole-metre ramp whose peak grade is <= maxGrade for a rise of `delta` (never shorter than `min`) */
export function fitRamp(delta, maxGrade, min = 6) {
  const d = Math.abs(delta), r = d / maxGrade + VCURVE;
  return Math.max(min, Math.ceil(r >= 3 * VCURVE ? r : (1.5 * d) / maxGrade));
}

/**
 * Deck surface height at distance u (0 .. L) from the A end of a bridge: ground hA -> deck h over rampA, level, then h -> ground hB over rampB.
 * `p` = { length, h, hA, hB, rampA, rampB }
 */
export function surfaceAt(p, u) {
  const L = p.length;
  if (u <= p.rampA) return p.hA + rampRise(u, p.rampA, p.h - p.hA);
  if (u >= L - p.rampB) return p.hB + rampRise(L - u, p.rampB, p.h - p.hB);
  return p.h;
}

/** the u values (0 .. L) at which a bridge is cut into straight segments: every `step` m on the ramps, one piece for the level span */
export function segmentStops(p, step = 3) {
  const L = p.length, a = Math.min(p.rampA, L), b = Math.max(a, L - p.rampB), s = [0];
  const split = (u0, u1, max) => { if (u1 - u0 < 1e-6) return; const n = Math.max(1, Math.ceil((u1 - u0) / max)); for (let k = 1; k <= n; k++) s.push(u0 + ((u1 - u0) * k) / n); };
  split(0, a, step); split(a, b, 12); split(b, L, step);   // (the level span: pieces of at most 12 m)
  return s;
}
