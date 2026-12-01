import * as THREE from 'three';

/**
 * Pure "look" logic for Map 1's sky, ground grade, fog, fireflies and water. Everything here is allocation-free per frame (the caller owns the output objects)
 * and has no GL in it, so it is unit-tested (tests/unit/skyLook.test.js). The knobs are the constants at the top of each function / table.
 */
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** how "sunset / sunrise" the light is, 0..1: the sun is low (about 0..20 degrees) and still above the far horizon */
export const duskAmount = (el) => (1 - sstep(4, 24, el)) * sstep(-8, 3, el);

/** exp2 fog density of the open land for a look: warm haze at dusk, a little denser at night (KNOBS: 0.3 dusk, 0.2 night) */
export const FOG_BASE = 0.0024;
export const fogDensityFor = (dusk, night) => FOG_BASE * (1 + 0.3 * dusk + 0.2 * night);

/** target brightness of the fireflies: only at night (not by day), strongest in the jungle (jungleW 0..1), a few elsewhere */
export const fireflyTarget = (night, jungleW) => sstep(0.55, 0.95, night) * (0.12 + 0.88 * Math.min(1, Math.max(0, jungleW))) * 0.8;

/** shared uniform objects: foliage and terrain shaders read these by reference, updateGrade() mutates them in place */
export const GRADE_U = {
  uFTint: { value: new THREE.Color(1, 1, 1) }, uFRim: { value: new THREE.Color(0, 0, 0) },        // foliage: multiply + warm rim on the sun side
  uGTint: { value: new THREE.Color(1, 1, 1) }, uGRim: { value: new THREE.Color(0, 0, 0) },        // terrain: multiply + warm light on slopes facing the sun
  uSunW: { value: new THREE.Vector3(0, 1, 0) },
  uWet: { value: 0 },                                                                              // roads: 0 dry (day) .. ~0.7 (night): a bit darker and glossier (roadAtlas.js)
};
export const createGrade = () => ({ dusk: 0, night: 0, hemiWarm: 0, expMul: 1, fog: FOG_BASE });

const EVE_F = new THREE.Color(0.9, 0.86, 0.9), NIGHT_F = new THREE.Color(0.72, 0.86, 1.1), EVE_G = new THREE.Color(1.05, 0.97, 0.9), NIGHT_G = new THREE.Color(0.9, 0.98, 1.14);
const MOON_RIM = new THREE.Color(0.06, 0.1, 0.2), T = new THREE.Color();
/** E: timeOfDay `cur`; sunDir: world sun direction. Fills `g` and the shared GRADE_U colours. */
export function updateGrade(E, sunDir, g = createGrade()) {
  const dusk = duskAmount(E.el), night = E.night;
  g.dusk = dusk; g.night = night; g.hemiWarm = dusk * 0.18; g.expMul = 1 + 0.06 * dusk; g.fog = fogDensityFor(dusk, night);
  GRADE_U.uFTint.value.setRGB(1, 1, 1).lerp(EVE_F, dusk * 0.7).lerp(NIGHT_F, night);
  GRADE_U.uFRim.value.copy(E.sun).multiplyScalar(dusk * 0.5).add(T.copy(MOON_RIM).multiplyScalar(night * 0.5));
  GRADE_U.uGTint.value.setRGB(1, 1, 1).lerp(EVE_G, dusk * 0.8).lerp(NIGHT_G, night);
  GRADE_U.uGRim.value.copy(E.sun).multiplyScalar(dusk * 0.22);
  GRADE_U.uSunW.value.copy(sunDir);
  GRADE_U.uWet.value = Math.min(1, dusk * 0.3 + night * 0.7);
  return g;
}

/** GLSL for the ground / foliage tweak, inserted before the tone mapping (so it is lit, graded and fogged like the rest). `normal` is the view-space normal. */
export const GLSL_UNIFORMS = 'uniform vec3 uFTint, uFRim, uGTint, uGRim, uSunW;';
export const GLSL_FOLIAGE = /* glsl */ `
  { vec3 wn = inverseTransformDirection(normal, viewMatrix);
    float fr = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.5);
    gl_FragColor.rgb = gl_FragColor.rgb * uFTint + uFRim * fr * smoothstep(-0.2, 0.8, dot(wn, uSunW)); }`;
export const GLSL_TERRAIN = /* glsl */ `
  { vec3 wn = inverseTransformDirection(normal, viewMatrix);
    vec2 sh = normalize(uSunW.xz + vec2(1e-4));
    float slope = clamp((1.0 - wn.y) * 2.5, 0.0, 1.0), facing = max(dot(normalize(wn.xz + vec2(1e-4)), sh), 0.0);
    gl_FragColor.rgb = gl_FragColor.rgb * uGTint + uGRim * slope * facing; }`;

/** a seeded star field: n stars on the upper sky sphere of radius R; few bright ones (mag^6), a little colour variety, a twinkle phase each */
export function starField(n = 1800, seed = 7, R = 640) {
  let s = seed >>> 0; const rng = () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pos = new Float32Array(n * 3), mag = new Float32Array(n), phase = new Float32Array(n), tint = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const y = -0.05 + 1.05 * rng(), a = rng() * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - y * y));
    pos[i * 3] = Math.cos(a) * r * R; pos[i * 3 + 1] = y * R; pos[i * 3 + 2] = Math.sin(a) * r * R;
    mag[i] = Math.pow(rng(), 6); phase[i] = rng() * 6.283;
    const k = rng(); const c = k < 0.25 ? [0.7, 0.8, 1.0] : k < 0.8 ? [1, 1, 1] : [1.0, 0.88, 0.7];
    tint.set(c, i * 3);
  }
  return { pos, mag, phase, tint };
}

/** water: the sky colour it reflects, a light multiplier (the surface is unlit: it must dim at night / warm at dusk) and the glint strengths */
export function waterLook(E, dusk, out = { sky: new THREE.Color(), tint: new THREE.Color(), sunGlint: 0, moonGlint: 0 }) {
  out.sky.copy(E.hor).lerp(E.zen, 0.4);
  out.tint.setRGB(1, 1, 1).lerp(T.setRGB(1.0, 0.8, 0.66), dusk * 0.6).lerp(T.setRGB(0.2, 0.3, 0.52), E.night);
  out.sunGlint = (1 - E.night) * (0.9 + 0.8 * dusk); out.moonGlint = E.night * E.moonI * 1.1;
  return out;
}
